import { PathGuard } from "@shared/infra/security/path-guard"
import type { DirtyState } from "@shared/types"
import {
  collectFiles,
  type InstanceVfs,
  isNotFound,
  type ProgressCb,
  type VfsEntry,
  VfsNotFoundError,
  type VfsStat,
} from "@shared/types/vfs"

export interface RemoteRef {
  downloads: string[]
  size: number
  sha1?: string
  sha512?: string
}

export interface OverlayState {
  whiteouts: string[]
  renames: Record<string, string>
  remotes: Record<string, RemoteRef>
  mkdirs: string[]
  baseFp: Record<string, { size: number; lastModified: number }>
  touched: Record<string, "added" | "modified">
}

export const emptyOverlayState = (): OverlayState => ({
  whiteouts: [],
  renames: {},
  remotes: {},
  mkdirs: [],
  baseFp: {},
  touched: {},
})

export type SyncOp =
  | { kind: "mkdir"; path: string }
  | { kind: "rename"; from: string; path: string; overwrite: boolean }
  | { kind: "create" | "update"; path: string; size: number; remote?: RemoteRef }
  | { kind: "delete"; path: string; isDir: boolean }

const DIR: VfsStat = { kind: "directory", size: 0, lastModified: 0 }
const n = (p: string, root = false) => PathGuard.normalizeSafePath(p, { allowRoot: root })
const under = (k: string, p: string) => k === p || k.startsWith(`${p}/`)

/**
 * 作業オーバーレイVFS。
 *  - staged=true（FSA）: 変更は OPFS ステージングと差分テーブル（whiteout/rename）に保持し、
 *    SyncTransactionManager が実フォルダへ 2 フェーズ同期する。
 *  - staged=false（OPFS）: 書き込みはベースへ直接反映し、参照ノード（remote）と dirty 追跡のみ担う。
 */
export class OverlayVfs implements InstanceVfs {
  readonly id: string
  readonly backend: "fsa" | "opfs" | "zip-readonly"
  private wh: Set<string>
  private mk: Set<string>
  private storeFiles = new Set<string>()
  materializer?: (path: string, ref: RemoteRef) => Promise<Blob>

  constructor(
    readonly base: InstanceVfs,
    private store: InstanceVfs,
    readonly staged: boolean,
    private state: OverlayState,
    private persist: (s: OverlayState) => void,
  ) {
    this.id = base.id
    this.backend = base.backend
    this.wh = new Set(state.whiteouts)
    this.mk = new Set(state.mkdirs)
  }

  async init(): Promise<void> {
    if (!this.staged) return
    for (const f of await collectFiles(this.store, "")) this.storeFiles.add(f.path)
  }

  private save() {
    this.state.whiteouts = [...this.wh]
    this.state.mkdirs = [...this.mk]
    this.persist(this.state)
  }

  private hidden(p: string): boolean {
    if (!this.wh.size) return false
    let cur = p
    for (;;) {
      if (this.wh.has(cur)) return true
      const i = cur.lastIndexOf("/")
      if (i < 0) return false
      cur = cur.slice(0, i)
    }
  }

  private virtualKeys(): string[] {
    return [...Object.keys(this.state.remotes), ...Object.keys(this.state.renames), ...this.mk]
  }
  private hasVirtualChildren(p: string): boolean {
    const pre = `${p}/`
    return this.virtualKeys().some((k) => k.startsWith(pre))
  }
  private async baseStat(p: string): Promise<VfsStat | null> {
    try {
      return await this.base.stat(p)
    } catch (e) {
      if (isNotFound(e)) return null
      throw e
    }
  }
  private async noteBase(p: string) {
    if (this.state.baseFp[p]) return
    const st = await this.baseStat(p)
    if (st?.kind === "file") this.state.baseFp[p] = { size: st.size, lastModified: st.lastModified }
  }
  private dropPrefix<T>(rec: Record<string, T>, p: string) {
    for (const k of Object.keys(rec)) if (under(k, p)) delete rec[k]
  }
  private rekeyPrefix<T>(rec: Record<string, T>, from: string, to: string) {
    for (const k of Object.keys(rec)) {
      if (under(k, from)) {
        rec[to + k.slice(from.length)] = rec[k]
        delete rec[k]
      }
    }
  }

  isRemote(path: string): boolean {
    return !!this.state.remotes[path]
  }
  remoteRef(path: string): RemoteRef | undefined {
    return this.state.remotes[path]
  }
  remotePaths(): string[] {
    return Object.keys(this.state.remotes)
  }
  setRemote(path: string, ref: RemoteRef) {
    const p = n(path)
    this.state.remotes[p] = ref
    this.state.touched[p] ??= "added"
    this.save()
  }
  baseFingerprint(path: string) {
    return this.state.baseFp[path]
  }
  dirtyStateOf(path: string): DirtyState {
    if (this.state.renames[path]) return "modified"
    return this.state.touched[path] ?? "clean"
  }
  originalPathOf(path: string): string | undefined {
    return this.state.renames[path]
  }
  /** バッジ用の保留変更数（概算・同期プランの件数と一致） */
  pendingCount(): number {
    if (!this.staged) return 0
    const live = new Set([
      ...Object.keys(this.state.renames),
      ...this.storeFiles,
      ...Object.keys(this.state.remotes),
    ])
    const sources = new Set(Object.values(this.state.renames))
    let deletes = 0
    for (const w of this.wh) if (!live.has(w) && !sources.has(w)) deletes++
    return live.size + deletes + this.mk.size
  }

  async exists(path: string): Promise<boolean> {
    try {
      await this.stat(path)
      return true
    } catch (e) {
      if (isNotFound(e)) return false
      throw e
    }
  }

  async stat(path: string): Promise<VfsStat> {
    const p = n(path, true)
    if (p === "") return DIR
    const ref = this.state.remotes[p]
    if (ref) return { kind: "file", size: ref.size, lastModified: 0 }
    if (this.staged) {
      if (this.storeFiles.has(p)) return this.store.stat(p)
      const src = this.state.renames[p]
      if (src) return this.base.stat(src)
      if (this.mk.has(p)) return DIR
      if (this.hidden(p)) {
        if (this.hasVirtualChildren(p) || [...this.storeFiles].some((f) => f.startsWith(`${p}/`)))
          return DIR
        throw new VfsNotFoundError(p)
      }
    }
    const st = await this.baseStat(p)
    if (st) return st
    if (this.hasVirtualChildren(p) || [...this.storeFiles].some((f) => f.startsWith(`${p}/`)))
      return DIR
    throw new VfsNotFoundError(p)
  }

  async list(dirPath: string): Promise<VfsEntry[]> {
    const p = n(dirPath, true)
    const pre = p ? `${p}/` : ""
    const map = new Map<string, VfsEntry>()
    let found = p === ""
    if (!this.staged || !this.hidden(p)) {
      try {
        for (const e of await this.base.list(p)) {
          if (this.staged && this.wh.has(e.path)) continue
          map.set(e.name, e)
        }
        found = true
      } catch (e) {
        if (!isNotFound(e)) throw e
      }
    }
    const implied = (key: string) => {
      if (!key.startsWith(pre)) return false
      const rest = key.slice(pre.length)
      const i = rest.indexOf("/")
      if (i < 0) return true
      const seg = rest.slice(0, i)
      if (!map.has(seg)) map.set(seg, { ...DIR, name: seg, path: pre + seg })
      found = true
      return false
    }
    if (this.staged) {
      for (const f of this.storeFiles) {
        if (implied(f)) {
          const st = await this.store.stat(f)
          map.set(PathGuard.basename(f), { ...st, name: PathGuard.basename(f), path: f })
          found = true
        }
      }
      for (const [to, from] of Object.entries(this.state.renames)) {
        if (implied(to)) {
          const st = await this.baseStat(from)
          if (st) map.set(PathGuard.basename(to), { ...st, name: PathGuard.basename(to), path: to })
          found = true
        }
      }
      for (const m of this.mk) {
        if (m === p) found = true
        else if (implied(m)) {
          if (!map.has(PathGuard.basename(m)))
            map.set(PathGuard.basename(m), { ...DIR, name: PathGuard.basename(m), path: m })
          found = true
        }
      }
    }
    for (const [k, ref] of Object.entries(this.state.remotes)) {
      if (implied(k)) {
        map.set(PathGuard.basename(k), {
          kind: "file",
          size: ref.size,
          lastModified: 0,
          name: PathGuard.basename(k),
          path: k,
          remote: true,
        })
        found = true
      }
    }
    if (!found) throw new VfsNotFoundError(p)
    return [...map.values()].sort((a, b) =>
      a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "directory" ? -1 : 1,
    )
  }

  async readBlob(path: string): Promise<Blob> {
    const p = n(path)
    const ref = this.state.remotes[p]
    if (ref) {
      if (!this.materializer) throw new Error(`未取得の参照ファイルです: ${p}`)
      const blob = await this.materializer(p, ref)
      if (this.staged) {
        await this.store.writeStream(p, blob.stream() as ReadableStream<Uint8Array>)
        this.storeFiles.add(p)
      } else await this.base.writeStream(p, blob.stream() as ReadableStream<Uint8Array>)
      delete this.state.remotes[p]
      this.save()
    }
    if (this.staged) {
      if (this.storeFiles.has(p)) return this.store.readBlob(p)
      const src = this.state.renames[p]
      if (src) return this.base.readBlob(src)
      if (this.hidden(p)) throw new VfsNotFoundError(p)
    }
    return this.base.readBlob(p)
  }
  async readBytes(path: string): Promise<Uint8Array> {
    return new Uint8Array(await (await this.readBlob(path)).arrayBuffer())
  }
  async readText(path: string): Promise<string> {
    return (await this.readBlob(path)).text()
  }

  async writeStream(path: string, stream: ReadableStream<Uint8Array>): Promise<void> {
    const p = n(path)
    const existed = await this.exists(p)
    if (!this.staged) {
      await this.base.writeStream(p, stream)
    } else {
      await this.noteBase(p)
      await this.store.writeStream(p, stream)
      this.storeFiles.add(p)
      delete this.state.renames[p]
    }
    delete this.state.remotes[p]
    this.state.touched[p] ??= existed ? "modified" : "added"
    this.save()
  }
  writeBytes(path: string, data: Uint8Array): Promise<void> {
    return this.writeStream(
      path,
      new Blob([data as BlobPart]).stream() as ReadableStream<Uint8Array>,
    )
  }
  writeText(path: string, text: string): Promise<void> {
    return this.writeStream(path, new Blob([text]).stream() as ReadableStream<Uint8Array>)
  }

  async mkdir(dirPath: string): Promise<void> {
    const p = n(dirPath)
    if (!this.staged) return this.base.mkdir(p)
    if (await this.exists(p)) return
    this.mk.add(p)
    this.save()
  }

  async remove(path: string, options?: { recursive?: boolean }): Promise<void> {
    const p = n(path)
    if (!this.staged) {
      const wasRemote = Object.keys(this.state.remotes).some((k) => under(k, p))
      this.dropPrefix(this.state.remotes, p)
      this.dropPrefix(this.state.touched, p)
      if (!wasRemote || (await this.base.exists(p))) await this.base.remove(p, options)
      this.save()
      return
    }
    const st = await this.stat(p)
    if (st.kind === "directory" && !options?.recursive && (await this.list(p)).length)
      throw new Error(`フォルダが空ではありません: ${p}`)
    for (const f of [...this.storeFiles]) if (under(f, p)) this.storeFiles.delete(f)
    if (await this.store.exists(p)) await this.store.remove(p, { recursive: true })
    this.dropPrefix(this.state.renames, p)
    this.dropPrefix(this.state.remotes, p)
    this.dropPrefix(this.state.touched, p)
    for (const m of [...this.mk]) if (under(m, p)) this.mk.delete(m)
    if (!this.hidden(p)) {
      const bst = await this.baseStat(p)
      if (bst) {
        if (bst.kind === "file") await this.noteBase(p)
        this.wh.add(p)
      }
    }
    this.save()
  }

  /** ベースにのみ存在するパスを whiteout だけで削除（データ非破壊・即 Undo 可能）。不可なら false */
  async softRemove(path: string): Promise<boolean> {
    if (!this.staged) return false
    const p = n(path)
    if (
      [...this.storeFiles].some((f) => under(f, p)) ||
      this.virtualKeys().some((k) => under(k, p)) ||
      this.hidden(p)
    )
      return false
    const bst = await this.baseStat(p)
    if (!bst) return false
    if (bst.kind === "file") await this.noteBase(p)
    this.wh.add(p)
    this.save()
    return true
  }
  undoSoftRemove(path: string) {
    this.wh.delete(path)
    this.save()
  }

  async move(fromPath: string, toPath: string): Promise<void> {
    const f = n(fromPath)
    const t = n(toPath)
    if (f === t) return
    if (!this.staged) {
      if (this.state.remotes[f]) {
        this.state.remotes[t] = this.state.remotes[f]
        delete this.state.remotes[f]
      } else {
        await this.base.move(f, t)
        this.rekeyPrefix(this.state.remotes, f, t)
      }
      this.rekeyPrefix(this.state.touched, f, t)
      this.state.touched[t] ??= "modified"
      this.save()
      return
    }
    const st = await this.stat(f)
    if (await this.exists(t)) throw new Error(`移動先が既に存在します: ${t}`)
    if (st.kind === "directory") {
      const children = await this.list(f)
      this.mk.add(t)
      for (const e of children) await this.move(e.path, `${t}/${e.name}`)
      await this.remove(f, { recursive: true })
      this.save()
      return
    }
    const prevTouched = this.state.touched[f]
    delete this.state.touched[f]
    if (this.state.remotes[f]) {
      this.state.remotes[t] = this.state.remotes[f]
      delete this.state.remotes[f]
      this.state.touched[t] = prevTouched ?? "added"
    } else if (this.storeFiles.has(f)) {
      await this.store.move(f, t)
      this.storeFiles.delete(f)
      this.storeFiles.add(t)
      if (!this.hidden(f) && (await this.baseStat(f))) {
        await this.noteBase(f)
        this.wh.add(f)
      }
      this.state.touched[t] = prevTouched ?? "added"
    } else if (this.state.renames[f]) {
      const src = this.state.renames[f]
      delete this.state.renames[f]
      if (src === t) {
        this.wh.delete(t)
        delete this.state.touched[t]
      } else {
        this.state.renames[t] = src
        this.state.touched[t] = "modified"
      }
    } else {
      await this.noteBase(f)
      this.state.renames[t] = f
      this.wh.add(f)
      this.state.touched[t] = "modified"
    }
    this.save()
  }

  /** 自身のロールバックで書き戻したファイルの指紋を取り直す（次回同期での外部変更の誤検知を防ぐ） */
  async refreshBaseFingerprints(): Promise<void> {
    for (const p of Object.keys(this.state.baseFp)) {
      const st = await this.baseStat(p)
      if (st?.kind === "file")
        this.state.baseFp[p] = { size: st.size, lastModified: st.lastModified }
      else delete this.state.baseFp[p]
    }
    this.save()
  }

  /** フェーズ1: ベースとの差分（create / update / rename / delete / mkdir）を集計する */
  async diff(): Promise<SyncOp[]> {
    if (!this.staged) return []
    const ops: SyncOp[] = []
    for (const m of [...this.mk].sort())
      if (!(await this.baseStat(m))) ops.push({ kind: "mkdir", path: m })
    for (const [to, from] of Object.entries(this.state.renames))
      ops.push({ kind: "rename", from, path: to, overwrite: !!(await this.baseStat(to)) })
    for (const f of [...this.storeFiles].sort()) {
      const st = await this.store.stat(f)
      ops.push({ kind: (await this.baseStat(f)) ? "update" : "create", path: f, size: st.size })
    }
    for (const [p, ref] of Object.entries(this.state.remotes))
      ops.push({
        kind: (await this.baseStat(p)) ? "update" : "create",
        path: p,
        size: ref.size,
        remote: ref,
      })
    const live = new Set([
      ...Object.keys(this.state.renames),
      ...this.storeFiles,
      ...Object.keys(this.state.remotes),
    ])
    const sources = new Set(Object.values(this.state.renames))
    const delDirs: string[] = []
    for (const w of [...this.wh].sort()) {
      if (live.has(w) || sources.has(w) || delDirs.some((d) => under(w, d))) continue
      const st = await this.baseStat(w)
      if (!st) continue
      if (st.kind === "directory") delDirs.push(w)
      ops.push({ kind: "delete", path: w, isDir: st.kind === "directory" })
    }
    return ops
  }

  /** 同期完了または破棄: ステージングと差分テーブルを初期化する */
  async reset(): Promise<void> {
    if (this.staged) {
      for (const e of await this.store.list("").catch(() => [] as VfsEntry[]))
        await this.store.remove(e.path, { recursive: true })
      this.storeFiles.clear()
      this.wh.clear()
      this.mk.clear()
      this.state.renames = {}
      this.state.baseFp = {}
      this.state.touched = {}
      this.state.remotes = {}
    }
    this.save()
  }

  async exportZip(subPath?: string, onProgress?: ProgressCb): Promise<Blob> {
    const { exportZipFromVfs } = await import("@shared/infra/adapters/zipExport")
    return exportZipFromVfs(this, subPath ?? "", onProgress)
  }
}
