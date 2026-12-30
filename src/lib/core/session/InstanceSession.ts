import { OpfsVfs } from "@/lib/adapters/HandleVfs"
import { buildZip, type ZipBuildEntry } from "@/lib/adapters/zipExport"
import { AnalysisQueue, type QueueProgress } from "@/lib/core/analysis/AnalysisQueue"
import {
  countMcMismatch,
  type DependencyOverrides,
  type EngineInput,
  type EngineMod,
  reverseDependents,
} from "@/lib/core/deps/engine"
import { detectLoader, fetchLoaderVersions } from "@/lib/core/fabric/meta"
import { errMsg } from "@/lib/core/format"
import {
  bestVersion,
  type MrVersion,
  modrinth,
  type ProjectLite,
  toBinding,
  toUpdateInfo,
} from "@/lib/core/modrinth/api"
import { downloadVerified, hashBlob, ManualDownloadError } from "@/lib/core/modrinth/download"
import {
  type DryRunReport,
  type InstalledRef,
  modrinthDependents,
  type PlanItem,
  type PlanRoot,
  resolvePlan,
} from "@/lib/core/modrinth/resolver"
import {
  rollbackJournal,
  type SyncCallbacks,
  type SyncPlan,
  type SyncReport,
  SyncTransactionManager,
} from "@/lib/core/sync/SyncTransactionManager"
import { PathGuard } from "@/lib/security/path-guard"
import { storage } from "@/lib/storage/db"
import { EventLog, type LogEvent } from "@/lib/vfs/event-log"
import { SnapshotManager, type SnapshotMeta, type SnapshotReason } from "@/lib/vfs/snapshot-manager"
import { type ChangeSet, type VfsCommand, VfsCommandBus } from "@/lib/vfs/vfs-commands"
import { emptyOverlayState, type OverlayState, OverlayVfs } from "@/lib/vfs/vfs-engine"
import { POOL_SIZE, runTask } from "@/lib/workers/pool"
import type { JarResult } from "@/lib/workers/tasks/analysis"
import {
  CATEGORIES,
  CATEGORY_LOADERS,
  type ContentCategory,
  categoryOfPath,
  type Diagnostic,
  type InstanceRecord,
  isContentFile,
  type LoaderMatrix,
  type LoaderVersion,
  type ManualDownload,
  MC_VERSION,
  type ModrinthBinding,
  MRPACK_SIDE_DIR,
  type MrpackFileMeta,
  type OverrideScope,
  type PackMeta,
  type ParsedMod,
  type UnknownState,
  type UpdateInfo,
  type VersionType,
  type VfsNode,
} from "@/types"
import {
  type InstanceVfs,
  isNotFound,
  type ProgressCb,
  type VfsEntry,
  walkFiles,
} from "@/types/vfs"

export interface InstanceMetaDoc {
  bindings: Record<string, ModrinthBinding>
  unknown: Record<string, UnknownState>
  mrpackFiles: Record<string, MrpackFileMeta>
  scopes: Record<string, OverrideScope>
}
export const emptyMeta = (): InstanceMetaDoc => ({
  bindings: {},
  unknown: {},
  mrpackFiles: {},
  scopes: {},
})

export interface SessionState {
  record: InstanceRecord
  nodes: Record<string, VfsNode>
  rootEntries: VfsEntry[]
  modMeta: Record<string, ParsedMod>
  packMeta: Record<string, PackMeta>
  updates: Record<string, UpdateInfo>
  diagnostics: Diagnostic[]
  matrix: LoaderMatrix | null
  loaderVersions: LoaderVersion[]
  loaderSource: "network" | "cache" | "none"
  pendingCount: number
  stage: 0 | 1 | 2 | 3
  identifyState: "idle" | "running" | "done" | "offline"
  mcMismatch: number
  events: LogEvent[]
}

interface MetaRecord {
  mod?: ParsedMod | null
  pack?: PackMeta
  icon?: Uint8Array
  loaderHint?: "forge" | "neoforge" | "quilt"
}

export interface ApplyResult {
  ok: string[]
  failed: { title: string; error: string }[]
  manual: ManualDownload[]
}

export const DEFAULT_EXCLUDES = [
  "saves",
  "logs",
  "crash-reports",
  "screenshots",
  ".fabric",
  "cache",
]

const under = (k: string, p: string) => k === p || k.startsWith(`${p}/`)
function rekey<T>(rec: Record<string, T>, from: string, to: string) {
  for (const k of Object.keys(rec)) {
    if (under(k, from)) {
      rec[to + k.slice(from.length)] = rec[k]
      delete rec[k]
    }
  }
}
function dropKeys<T>(rec: Record<string, T>, p: string) {
  for (const k of Object.keys(rec)) if (under(k, p)) delete rec[k]
}

/** 1 インスタンス分の実行時セッション（VFS・コマンドバス・解析パイプライン・Modrinth 連携を束ねる） */
export class InstanceSession {
  readonly id: string
  vfs!: OverlayVfs
  bus!: VfsCommandBus
  log!: EventLog
  snapshots!: SnapshotManager
  readonly queue: AnalysisQueue
  meta: InstanceMetaDoc = emptyMeta()
  state: SessionState
  allowedTypes: VersionType[] = ["release", "beta", "alpha"]

  private dirty = new Set<keyof SessionState>()
  private flushTimer: ReturnType<typeof setTimeout> | null = null
  private baseline = new Map<string, { size: number; lastModified: number }>()
  private scanned = new Set<string>([""])
  private knownHashes = new Map<string, { sha1: string; sha512: string }>()
  private loaderHints: Record<string, string> = {}
  private depOverrides: DependencyOverrides | null = null
  private settling = false
  private settleAgain = false
  private settleTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false
  private rollbackStore!: InstanceVfs

  private constructor(
    record: InstanceRecord,
    readonly base: InstanceVfs,
    private listener: (patch: Partial<SessionState>) => void,
    onTask: (p: QueueProgress) => void,
  ) {
    this.id = record.id
    this.queue = new AnalysisQueue(POOL_SIZE, onTask)
    this.state = {
      record,
      nodes: {},
      rootEntries: [],
      modMeta: {},
      packMeta: {},
      updates: {},
      diagnostics: [],
      matrix: null,
      loaderVersions: [],
      loaderSource: "none",
      pendingCount: 0,
      stage: 0,
      identifyState: "idle",
      mcMismatch: 0,
      events: [],
    }
  }

  static async open(
    record: InstanceRecord,
    base: InstanceVfs,
    listener: (patch: Partial<SessionState>) => void,
    onTask: (p: QueueProgress) => void,
  ): Promise<InstanceSession> {
    const s = new InstanceSession(record, base, listener, onTask)
    const id = s.id
    const store = await OpfsVfs.open(`${id}:overlay`, `overlays/${id}`)
    const ovState = (await storage.get<OverlayState>("kv", `overlay:${id}`)) ?? emptyOverlayState()
    let t: ReturnType<typeof setTimeout> | undefined
    s.vfs = new OverlayVfs(
      base,
      store,
      base.backend === "fsa",
      { ...emptyOverlayState(), ...ovState },
      (st) => {
        clearTimeout(t)
        t = setTimeout(() => void storage.set("kv", `overlay:${id}`, st), 120)
        s.touch("pendingCount")
      },
    )
    await s.vfs.init()
    s.vfs.materializer = async (path, ref) =>
      (await downloadVerified(ref.downloads, ref, path)).blob
    s.meta = { ...emptyMeta(), ...((await storage.get<InstanceMetaDoc>("kv", `meta:${id}`)) ?? {}) }
    s.log = new EventLog(id)
    await s.log.load()
    s.bus = new VfsCommandBus(s.vfs, s.log, await OpfsVfs.open("undo", "undo"), {
      getMeta: () => s.meta,
      setMeta: async (m) => {
        s.meta = { ...emptyMeta(), ...(m as InstanceMetaDoc) }
        await s.saveMeta()
        for (const p of Object.keys(s.state.nodes)) s.refreshNodeMeta(p)
      },
      onChange: (c) => s.onChange(c),
    })
    s.snapshots = new SnapshotManager(id, s.vfs, await OpfsVfs.open("snap", `snapshots/${id}`))
    s.rollbackStore = await OpfsVfs.open("rollback", `rollback/${id}`)
    s.state.events = [...s.log.list()]
    s.state.pendingCount = s.vfs.pendingCount()
    return s
  }

  dispose() {
    this.disposed = true
    this.queue.cancel()
    if (this.flushTimer) clearTimeout(this.flushTimer)
    if (this.settleTimer) clearTimeout(this.settleTimer)
  }

  // ── 状態反映（一定時間ごとのバッチ単位でストアへ反映し、不要な再描画を防ぐ）
  touch(...keys: (keyof SessionState)[]) {
    for (const k of keys) this.dirty.add(k)
    if (this.flushTimer || this.disposed) return
    this.flushTimer = setTimeout(() => this.flush(), 120)
  }
  private flush() {
    this.flushTimer = null
    if (this.disposed) return
    this.state.pendingCount = this.vfs.pendingCount()
    const patch: Record<string, unknown> = {}
    for (const k of this.dirty) {
      const v = this.state[k]
      patch[k] = Array.isArray(v) ? [...v] : v && typeof v === "object" ? { ...v } : v
    }
    this.dirty.clear()
    this.listener(patch as Partial<SessionState>)
  }

  async saveMeta() {
    await storage.set("kv", `meta:${this.id}`, this.meta)
  }
  async saveRecord(patch: Partial<InstanceRecord> = {}) {
    this.state.record = { ...this.state.record, ...patch }
    await storage.set("instances", this.id, this.state.record)
    this.touch("record")
  }

  // ── Stage 1: 即時・軽量なディレクトリ列挙
  async start(): Promise<void> {
    void fetchLoaderVersions().then((l) => {
      this.state.loaderVersions = l.versions
      this.state.loaderSource = l.source
      this.touch("loaderVersions", "loaderSource")
      this.settle()
    })
    this.state.rootEntries = await this.vfs.list("")
    for (const cat of CATEGORIES) await this.scanDir(cat, cat)
    this.state.stage = 1
    this.touch("rootEntries", "nodes", "stage")
    this.flush()
    void this.stage2()
  }

  private makeNode(e: VfsEntry, category: ContentCategory, worldId?: string): VfsNode {
    const prev = this.state.nodes[e.path]
    const same =
      prev && prev.fingerprint.size === e.size && prev.fingerprint.lastModified === e.lastModified
    const ref = this.vfs.remoteRef(e.path)
    const known = this.knownHashes.get(e.path)
    const dirty = this.vfs.dirtyStateOf(e.path)
    const rec = this.state.record
    const inDisabledDir = /\/datapacks\.disabled\//.test(e.path)
    return {
      id: e.path,
      path: e.path,
      name: e.name,
      kind: e.kind,
      childrenLoaded: false,
      dirtyState: dirty,
      originalPath: this.vfs.originalPathOf(e.path),
      isDisabledMod: e.name.endsWith(".disabled") || inDisabledDir,
      sourceType: ref
        ? "remote"
        : dirty !== "clean" && this.vfs.staged
          ? "opfs"
          : rec.backend === "fsa"
            ? "fsa"
            : rec.storageKind === "memory"
              ? "memory"
              : rec.origin === "mrpack"
                ? "mrpack"
                : rec.origin === "zip"
                  ? "zip"
                  : "opfs",
      fingerprint: {
        size: e.size,
        lastModified: e.lastModified,
        sha1: ref?.sha1 ?? known?.sha1 ?? (same ? prev.fingerprint.sha1 : undefined),
        sha512: ref?.sha512 ?? known?.sha512 ?? (same ? prev.fingerprint.sha512 : undefined),
      },
      modrinth: this.meta.bindings[e.path],
      mrpackMeta: this.meta.mrpackFiles[e.path],
      unknownState: this.meta.unknown[e.path],
      overrideScope: this.meta.scopes[e.path],
      category,
      worldId,
    }
  }

  private refreshNodeMeta(path: string) {
    const n = this.state.nodes[path]
    if (!n) return
    this.state.nodes[path] = {
      ...n,
      modrinth: this.meta.bindings[path],
      mrpackMeta: this.meta.mrpackFiles[path],
      unknownState: this.meta.unknown[path],
      overrideScope: this.meta.scopes[path],
      dirtyState: this.vfs.dirtyStateOf(path),
      originalPath: this.vfs.originalPathOf(path),
    }
    this.touch("nodes")
  }

  async scanDir(dir: string, category: ContentCategory, worldId?: string): Promise<VfsNode[]> {
    let entries: VfsEntry[] = []
    try {
      entries = await this.vfs.list(dir)
    } catch (e) {
      if (!isNotFound(e)) throw e
    }
    this.scanned.add(dir)
    const keep = new Set<string>()
    const out: VfsNode[] = []
    for (const e of entries) {
      if (!isContentFile(category, e.name, e.kind)) continue
      keep.add(e.path)
      const node = this.makeNode(e, category, worldId)
      this.state.nodes[e.path] = node
      out.push(node)
      if (!e.remote && e.kind === "file" && this.vfs.dirtyStateOf(e.path) === "clean")
        this.baseline.set(e.path, { size: e.size, lastModified: e.lastModified })
    }
    for (const p of Object.keys(this.state.nodes))
      if (PathGuard.dirname(p) === dir && !keep.has(p)) delete this.state.nodes[p]
    this.touch("nodes")
    return out
  }

  markScanned(dir: string) {
    this.scanned.add(dir)
  }

  async rescan(): Promise<void> {
    this.state.rootEntries = await this.vfs.list("")
    for (const dir of [...this.scanned]) {
      const c = categoryOfPath(`${dir}/x`)
      if (c) for (const n of await this.scanDir(dir, c.category, c.worldId)) this.enqueue(n)
    }
    this.touch("rootEntries")
    this.settle()
  }

  // ── Stage 2 / 3: バックグラウンド解析
  private async stage2() {
    try {
      const det = await detectLoader(this.vfs)
      const rec = this.state.record
      const patch: Partial<InstanceRecord> = {
        detectedLoader: det.loader ?? rec.detectedLoader,
        detectedMc: det.mc ?? rec.detectedMc,
      }
      if (rec.loaderMode === "detected") patch.loaderVersion = patch.detectedLoader ?? null
      await this.saveRecord(patch)
    } catch {
      /* 検出失敗は無視（ユーザー選択へフォールバック） */
    }
    await this.loadOverrides()
    for (const n of Object.values(this.state.nodes)) this.enqueue(n)
    this.settle()
  }

  private async loadOverrides() {
    try {
      this.depOverrides = JSON.parse(
        await this.vfs.readText("config/fabric_loader_dependencies.json"),
      ) as DependencyOverrides
    } catch {
      this.depOverrides = null
    }
  }

  private cacheKey(kind: "m" | "h", n: VfsNode) {
    return `${this.id}|${kind}|${n.path}|${n.fingerprint.size}|${n.fingerprint.lastModified ?? 0}`
  }

  private applyMeta(path: string, rec: MetaRecord) {
    if (rec.mod) this.state.modMeta[path] = rec.mod
    else delete this.state.modMeta[path]
    if (rec.pack) this.state.packMeta[path] = rec.pack
    if (rec.loaderHint) this.loaderHints[path] = rec.loaderHint
    else delete this.loaderHints[path]
    this.touch("modMeta", "packMeta")
  }

  /** インクリメンタルキャッシュ (instanceId, path, size, lastModified) を参照し、未変更ファイルの再解析をスキップ */
  enqueue(node: VfsNode, priority?: number) {
    if (this.vfs.isRemote(node.path)) return
    if (node.kind === "directory") {
      if (node.category !== "mods") {
        void this.vfs
          .readText(`${node.path}/pack.mcmeta`)
          .then(async (t) => {
            const { parsePackMcmeta } = await import("@/lib/workers/tasks/analysis")
            this.state.packMeta[node.path] = {
              ...parsePackMcmeta(t),
              hasIcon: await this.vfs.exists(`${node.path}/pack.png`),
            }
            this.touch("packMeta")
          })
          .catch(() => undefined)
      }
      return
    }
    const path = node.path
    if (!this.state.modMeta[path] && !this.state.packMeta[path]) {
      this.queue.add({
        key: `meta:${path}`,
        group: "meta",
        priority: priority ?? 1,
        bytes: 0,
        run: async (signal) => {
          const key = this.cacheKey("m", node)
          let rec = await storage.get<MetaRecord>("analysis", key)
          if (!rec) {
            const blob = await this.vfs.readBlob(path)
            if (node.category === "mods") {
              const r = await runTask<JarResult>("analysis", "jar:parse", { blob }, { signal })
              rec = { mod: r.mod, icon: r.icon, loaderHint: r.loaderHint }
            } else {
              const r = await runTask<{ pack: PackMeta; icon?: Uint8Array }>(
                "analysis",
                "pack:parse",
                { blob },
                { signal },
              )
              rec = { pack: r.pack, icon: r.icon }
            }
            await storage.set("analysis", key, rec)
          }
          if (this.state.nodes[path]) this.applyMeta(path, rec)
        },
      })
    }
    if (!node.fingerprint.sha512) {
      this.queue.add({
        key: `hash:${path}`,
        group: "hash",
        priority: priority ?? 2,
        bytes: node.fingerprint.size,
        run: async (signal) => {
          const key = this.cacheKey("h", node)
          let h = await storage.get<{ sha1: string; sha512: string }>("analysis", key)
          if (!h) {
            const r = await hashBlob(await this.vfs.readBlob(path), { signal })
            h = { sha1: r.sha1, sha512: r.sha512 }
            await storage.set("analysis", key, h)
          }
          const cur = this.state.nodes[path]
          if (cur) {
            this.state.nodes[path] = { ...cur, fingerprint: { ...cur.fingerprint, ...h } }
            this.touch("nodes")
          }
        },
      })
    }
  }

  /** Priority Boost: 指定グループ / パスのジョブを先頭へ昇格 */
  boost(target: "meta" | "hash" | "all" | { path: string }) {
    this.queue.boost((j) =>
      typeof target === "string"
        ? target === "all" || j.group === target
        : j.key.endsWith(`:${target.path}`),
    )
  }

  async localIcon(path: string): Promise<Blob | null> {
    const n = this.state.nodes[path]
    if (!n) return null
    if (n.kind === "directory") {
      try {
        return await this.vfs.readBlob(`${path}/pack.png`)
      } catch {
        return null
      }
    }
    const rec = await storage.get<MetaRecord>("analysis", this.cacheKey("m", n))
    return rec?.icon ? new Blob([rec.icon as BlobPart]) : null
  }

  /** 解析キューの静止を待って診断・照合を進める（多重起動を抑止） */
  settle() {
    if (this.settleTimer) clearTimeout(this.settleTimer)
    this.settleTimer = setTimeout(() => void this.runSettle(), 250)
  }
  private async runSettle() {
    if (this.disposed) return
    if (this.settling) {
      this.settleAgain = true
      return
    }
    this.settling = true
    try {
      await this.queue.whenIdle("meta")
      if (this.state.stage < 2) this.state.stage = 2
      this.touch("stage")
      await this.recomputeDiagnostics()
      await this.queue.whenIdle("hash")
      await this.identify()
      await this.checkUpdates()
      this.state.stage = 3
      this.touch("stage")
      await this.recomputeDiagnostics()
    } catch {
      /* 個別エラーは各処理内で状態へ反映済み */
    } finally {
      this.settling = false
      if (this.settleAgain) {
        this.settleAgain = false
        this.settle()
      }
    }
  }

  engineMods(): EngineMod[] {
    return Object.values(this.state.nodes)
      .filter((n) => n.category === "mods" && this.state.modMeta[n.path])
      .map((n) => ({
        path: n.path,
        fileName: n.name,
        enabled: !n.isDisabledMod,
        mod: this.state.modMeta[n.path],
      }))
  }
  engineInput(mods = this.engineMods()): EngineInput {
    const r = this.state.record
    return {
      mods,
      loaderVersion: r.loaderVersion,
      javaVersion: r.javaVersion,
      mcVersion: MC_VERSION,
      overrides: this.depOverrides,
    }
  }
  installedRefs(): InstalledRef[] {
    return Object.values(this.state.nodes)
      .filter((n) => n.modrinth)
      .map((n) => ({ path: n.path, enabled: !n.isDisabledMod, binding: n.modrinth! }))
  }

  async recomputeDiagnostics(): Promise<void> {
    const mods = this.engineMods()
    let diagnostics: Diagnostic[] = []
    try {
      const res = await runTask<{ diagnostics: Diagnostic[]; matrix: LoaderMatrix }>(
        "analysis",
        "deps:diagnose",
        { input: this.engineInput(mods), loaders: this.state.loaderVersions },
        { urgent: true },
      )
      diagnostics = res.diagnostics
      this.state.matrix = res.matrix
    } catch {
      /* noop */
    }
    // Modrinth メタデータ側の常時診断（重複 projectId / 欠落 required / 有効な incompatible ペア）
    const refs = this.installedRefs().filter((r) => r.enabled && r.binding.category === "mods")
    const byProject = new Map<string, InstalledRef[]>()
    for (const r of refs)
      byProject.set(r.binding.projectId, [...(byProject.get(r.binding.projectId) ?? []), r])
    const localDup = new Set(diagnostics.filter((d) => d.kind === "duplicate").map((d) => d.path))
    for (const [pid, list] of byProject) {
      if (list.length > 1 && !list.some((l) => localDup.has(l.path)))
        diagnostics.push({
          id: `dup-project|${pid}`,
          severity: "warning",
          kind: "duplicate",
          path: list[0].path,
          modName: list[0].binding.title,
          found: list.map((l) => PathGuard.basename(l.path)).join(" / "),
          message: `「${list[0].binding.title}」（同一 Modrinth プロジェクト）が ${list.length} 個重複して有効になっています`,
        })
    }
    const localMissing = diagnostics.some((d) => d.kind === "missing-required")
    for (const r of refs) {
      for (const dep of r.binding.dependencies) {
        if (!dep.project_id) continue
        if (dep.dependency_type === "incompatible" && byProject.has(dep.project_id)) {
          diagnostics.push({
            id: `incompat|${r.binding.projectId}|${dep.project_id}`,
            severity: "error",
            kind: "incompatible-pair",
            path: r.path,
            modName: r.binding.title,
            targetId: dep.project_id,
            message: `「${r.binding.title}」と「${byProject.get(dep.project_id)![0].binding.title}」は Modrinth 上で非互換（incompatible）と宣言されています`,
          })
        }
        if (
          dep.dependency_type === "required" &&
          !this.installedRefs().some((x) => x.binding.projectId === dep.project_id) &&
          !localMissing &&
          this.state.identifyState === "done"
        ) {
          diagnostics.push({
            id: `mr-missing|${r.binding.projectId}|${dep.project_id}`,
            severity: "warning",
            kind: "missing-required",
            path: r.path,
            modName: r.binding.title,
            targetId: dep.project_id,
            message: `「${r.binding.title}」が必須とする Modrinth プロジェクト（${dep.project_id}）が未導入の可能性があります`,
          })
        }
      }
    }
    for (const [path, hint] of Object.entries(this.loaderHints)) {
      const n = this.state.nodes[path]
      if (n && !n.isDisabledMod)
        diagnostics.push({
          id: `nonfabric|${path}`,
          severity: "error",
          kind: "non-fabric",
          path,
          modName: n.name,
          message: `「${n.name}」は ${hint} 向けMODです。本アプリ・本インスタンスは Fabric 専用のため非対応です`,
        })
    }
    this.state.diagnostics = diagnostics
    this.state.mcMismatch = countMcMismatch(mods, MC_VERSION)
    this.touch("diagnostics", "matrix", "mcMismatch")
  }

  /** ハッシュ → Modrinth バージョンの一括照会。未登録は unknownState: 'pending' として整理対象にする */
  async identify(force = false): Promise<void> {
    const targets = Object.values(this.state.nodes).filter(
      (n) =>
        n.kind === "file" &&
        n.fingerprint.sha512 &&
        (force || (!n.modrinth && n.unknownState === undefined)),
    )
    if (!targets.length) {
      if (this.state.identifyState === "idle") this.state.identifyState = "done"
      this.touch("identifyState")
      return
    }
    this.state.identifyState = "running"
    this.touch("identifyState")
    try {
      const hits = await modrinth.versionFiles(
        targets.map((n) => n.fingerprint.sha512!),
        "sha512",
      )
      const projects = await modrinth.getProjects([
        ...new Set(Object.values(hits).map((v) => v.project_id)),
      ])
      for (const n of targets) {
        const v = hits[n.fingerprint.sha512!]
        const p = v && projects[v.project_id]
        if (v && p) {
          this.meta.bindings[n.path] = toBinding(
            p,
            v,
            n.category!,
            this.meta.bindings[n.path]?.pinned ?? false,
          )
          delete this.meta.unknown[n.path]
        } else if (!v) {
          delete this.meta.bindings[n.path]
          this.meta.unknown[n.path] ??= "pending"
        }
        this.refreshNodeMeta(n.path)
      }
      await this.saveMeta()
      this.state.identifyState = "done"
    } catch {
      this.state.identifyState = "offline"
    }
    this.touch("identifyState")
  }

  /** POST /version_files/update による更新確認（pinned は除外、.jar.disabled も対象） */
  async checkUpdates(): Promise<number> {
    const nodes = Object.values(this.state.nodes).filter(
      (n) => n.modrinth && !n.modrinth.pinned && n.fingerprint.sha512,
    )
    const updates: Record<string, UpdateInfo> = {}
    try {
      for (const cat of CATEGORIES) {
        const list = nodes.filter((n) => n.category === cat)
        if (!list.length) continue
        const res = await modrinth.versionFilesUpdate(
          list.map((n) => n.fingerprint.sha512!),
          "sha512",
          CATEGORY_LOADERS[cat],
          [MC_VERSION],
        )
        for (const n of list) {
          let v: MrVersion | undefined = res[n.fingerprint.sha512!]
          const cur = n.modrinth!
          if (!v || v.id === cur.versionId) continue
          if (!this.allowedTypes.includes(v.version_type)) {
            try {
              v = bestVersion(
                (await modrinth.getProjectVersions(cur.projectId, cat)).filter((x) =>
                  this.allowedTypes.includes(x.version_type),
                ),
                this.allowedTypes,
              )
            } catch {
              v = undefined
            }
            if (!v || v.id === cur.versionId) continue
          }
          if (
            cur.gameVersions.includes(MC_VERSION) &&
            cur.datePublished &&
            v.date_published <= cur.datePublished
          )
            continue
          const info = toUpdateInfo(v)
          if (info) updates[n.path] = info
        }
      }
      this.state.updates = updates
      this.touch("updates")
    } catch {
      /* オフライン時は前回結果を維持 */
    }
    return Object.keys(this.state.updates).length
  }

  // ── コマンド実行と変更追従
  private async onChange(c: ChangeSet): Promise<void> {
    const st = this.state
    for (const [f, t] of c.moved) {
      for (const rec of [
        this.meta.bindings,
        this.meta.unknown,
        this.meta.mrpackFiles,
        this.meta.scopes,
      ] as Record<string, unknown>[])
        rekey(rec, f, t)
      rekey(st.modMeta, f, t)
      rekey(st.packMeta, f, t)
      rekey(st.updates, f, t)
      rekey(this.loaderHints, f, t)
      const old = st.nodes[f]
      if (old?.fingerprint.sha512)
        this.knownHashes.set(t, { sha1: old.fingerprint.sha1!, sha512: old.fingerprint.sha512 })
      dropKeys(st.nodes, f)
    }
    for (const p of c.removed) {
      dropKeys(st.nodes, p)
      dropKeys(st.modMeta, p)
      dropKeys(st.packMeta, p)
      dropKeys(st.updates, p)
      dropKeys(this.loaderHints, p)
    }
    for (const p of [...c.written, ...c.moved.map((m) => m[1])]) {
      if (p === "config/fabric_loader_dependencies.json") await this.loadOverrides()
      const cat = categoryOfPath(p)
      if (!cat) continue
      try {
        const s = await this.vfs.stat(p)
        const name = PathGuard.basename(p)
        if (!isContentFile(cat.category, name, s.kind)) continue
        if (!c.moved.some((m) => m[1] === p)) {
          delete st.modMeta[p]
          delete st.packMeta[p]
        }
        const node = this.makeNode(
          { ...s, name, path: p, remote: this.vfs.isRemote(p) },
          cat.category,
          cat.worldId,
        )
        st.nodes[p] = node
        this.enqueue(node, 0)
      } catch {
        delete st.nodes[p]
      }
    }
    await this.saveMeta()
    st.events = [...this.log.list()]
    this.touch("nodes", "modMeta", "packMeta", "updates", "events", "pendingCount")
    this.settle()
  }

  exec(cmd: VfsCommand, opts?: { allowIrreversible?: boolean; group?: string }): Promise<LogEvent> {
    return this.bus.execute(cmd, opts)
  }

  async undo(): Promise<LogEvent | null> {
    const ev = await this.bus.undoLast()
    this.state.events = [...this.log.list()]
    this.touch("events")
    return ev
  }

  async restoreTo(seq: number): Promise<number> {
    const n = await this.bus.restoreTo(seq)
    this.state.events = [...this.log.list()]
    this.touch("events")
    return n
  }

  async snapshot(
    label: string,
    reason: SnapshotReason,
    paths: string[],
    scopeDirs: string[],
  ): Promise<SnapshotMeta> {
    const snap = await this.snapshots.create(
      label,
      reason,
      paths.filter((p) => !this.vfs.isRemote(p)),
      scopeDirs,
      this.log.nextSeq() - 1,
    )
    await this.bus.mark("SNAPSHOT", `自動スナップショット: ${label}`, snap.id)
    this.state.events = [...this.log.list()]
    this.touch("events")
    return snap
  }

  async restoreSnapshot(snap: SnapshotMeta) {
    const r = await this.snapshots.restore(snap, this.bus)
    await this.rescan()
    return r
  }

  /** 有効 / 無効切替（.jar ⇄ .jar.disabled、フォルダ型データパックは datapacks.disabled/ へ退避） */
  async toggle(path: string): Promise<void> {
    const n = this.state.nodes[path]
    if (!n) return
    if (n.kind === "directory" && n.category === "datapacks") {
      const dir = PathGuard.dirname(path)
      const to = dir.endsWith(".disabled")
        ? `${dir.replace(/\.disabled$/, "")}/${n.name}`
        : `${dir}.disabled/${n.name}`
      this.scanned.add(PathGuard.dirname(to))
      await this.exec({
        type: "MOVE_FILE",
        from: path,
        to,
        label: `${n.isDisabledMod ? "有効化" : "無効化"}: ${n.name}`,
      })
      return
    }
    await this.exec(
      n.name.endsWith(".disabled") ? { type: "ENABLE_MOD", path } : { type: "DISABLE_MOD", path },
    )
  }

  /** 削除（事前に自動スナップショットを作成） */
  async removeContent(paths: string[], label: string): Promise<void> {
    const files = paths.filter((p) => this.state.nodes[p]?.kind === "file")
    if (files.length)
      await this.snapshot(label, "delete", files, [
        ...new Set(files.map((p) => PathGuard.dirname(p))),
      ])
    for (const p of paths) await this.exec({ type: "DELETE_FILE", path: p })
  }

  async setPinned(path: string, pinned: boolean) {
    const b = this.meta.bindings[path]
    if (!b) return
    this.meta.bindings[path] = { ...b, pinned }
    if (pinned) delete this.state.updates[path]
    await this.saveMeta()
    this.refreshNodeMeta(path)
    this.touch("updates")
    if (!pinned) void this.checkUpdates()
  }

  async setUnknownState(paths: string[], state: UnknownState) {
    for (const p of paths) {
      this.meta.unknown[p] = state
      this.refreshNodeMeta(p)
    }
    await this.saveMeta()
  }

  async setLoader(version: string | null, mode: InstanceRecord["loaderMode"]) {
    await this.saveRecord({
      loaderVersion: mode === "detected" ? (this.state.record.detectedLoader ?? null) : version,
      loaderMode: mode,
    })
    await this.recomputeDiagnostics()
  }

  async setJava(javaVersion: number) {
    await this.saveRecord({ javaVersion })
    await this.recomputeDiagnostics()
  }

  findByProject(
    projectId: string,
    category: ContentCategory,
    worldId?: string,
  ): VfsNode | undefined {
    return Object.values(this.state.nodes).find(
      (n) =>
        n.modrinth?.projectId === projectId &&
        n.category === category &&
        (category !== "datapacks" || n.worldId === worldId),
    )
  }

  destDir(category: ContentCategory, worldId?: string): string {
    return category === "datapacks"
      ? worldId
        ? `saves/${worldId}/datapacks`
        : "datapacks"
      : category
  }

  /** CDN から取得 → SHA-512/SHA-1 検証 → コマンドバス経由で配置 */
  async installVersion(
    project: ProjectLite,
    version: MrVersion,
    file: { url: string; filename: string; hashes: { sha1: string; sha512: string } },
    category: ContentCategory,
    opts: { worldId?: string; replacePath?: string; group?: string; manualBlob?: Blob } = {},
  ): Promise<string> {
    const dir = this.destDir(category, opts.worldId)
    const existing =
      opts.replacePath ?? this.findByProject(project.id, category, opts.worldId)?.path
    const disabled = !!existing?.endsWith(".disabled")
    const fileName = PathGuard.basename(PathGuard.normalizeSafePath(file.filename))
    const newPath = PathGuard.resolveWithin(dir, `${fileName}${disabled ? ".disabled" : ""}`)
    const dl = opts.manualBlob
      ? { blob: opts.manualBlob, dispose: async () => undefined }
      : await downloadVerified([file.url], file.hashes, newPath)
    try {
      const prev = existing ? this.meta.bindings[existing] : undefined
      this.meta.bindings[newPath] = toBinding(project, version, category, prev?.pinned ?? false)
      delete this.meta.unknown[newPath]
      this.knownHashes.set(newPath, { sha1: file.hashes.sha1, sha512: file.hashes.sha512 })
      this.scanned.add(dir)
      if (existing) {
        await this.exec(
          {
            type: "UPDATE_MOD",
            oldPath: existing,
            newPath,
            data: dl.blob,
            label: `更新: ${project.title} → ${version.version_number}`,
          },
          { group: opts.group },
        )
        if (existing !== newPath) {
          delete this.meta.bindings[existing]
          delete this.meta.unknown[existing]
        }
        delete this.state.updates[existing]
        delete this.state.updates[newPath]
      } else
        await this.exec(
          {
            type: "ADD_MOD",
            path: newPath,
            data: dl.blob,
            label: `追加: ${project.title} ${version.version_number}`,
          },
          { group: opts.group },
        )
      await this.saveMeta()
      this.refreshNodeMeta(newPath)
      this.touch("updates")
      return newPath
    } finally {
      await dl.dispose()
    }
  }

  /** 追加・一括更新前のドライラン（BFS 再帰解決） */
  planInstall(roots: PlanRoot[], signal?: AbortSignal): Promise<DryRunReport> {
    return resolvePlan(roots, this.installedRefs(), this.allowedTypes, signal)
  }

  planUpdates(paths?: string[]): PlanRoot[] {
    return Object.entries(this.state.updates)
      .filter(([p]) => !paths || paths.includes(p))
      .map(([p, u]) => ({
        projectId: u.projectId,
        versionId: u.versionId,
        category: this.state.nodes[p]?.category ?? "mods",
        worldId: this.state.nodes[p]?.worldId,
        replacePath: p,
      }))
  }

  /**
   * ドライランの第2段: 導入予定 JAR を取得・解析し、ローカル依存エンジンで
   * 「適用後の状態」を仮想評価する（fabricloader 要求・breaks・conflicts・ローダー更新提案）。
   */
  async simulatePlan(
    items: PlanItem[],
  ): Promise<{ newIssues: Diagnostic[]; loaderAdvice: string | null }> {
    const before = new Set(this.state.diagnostics.map((d) => d.id))
    const mods = this.engineMods().filter((m) => !items.some((i) => i.replacePath === m.path))
    for (const it of items) {
      if (it.category !== "mods" || !it.selected) continue
      try {
        const dl = await downloadVerified([it.file.url], it.file.hashes, it.file.filename)
        try {
          const r = await runTask<JarResult>(
            "analysis",
            "jar:parse",
            { blob: dl.blob },
            { urgent: true },
          )
          if (r.mod)
            mods.push({
              path: `mods/${it.file.filename}`,
              fileName: it.file.filename,
              enabled: !it.replacePath?.endsWith(".disabled"),
              mod: r.mod,
            })
        } finally {
          await dl.dispose()
        }
      } catch {
        /* 取得不可のものは Modrinth メタのみで判断 */
      }
    }
    const res = await runTask<{ diagnostics: Diagnostic[]; matrix: LoaderMatrix }>(
      "analysis",
      "deps:diagnose",
      { input: this.engineInput(mods), loaders: this.state.loaderVersions },
      { urgent: true },
    )
    const newIssues = res.diagnostics.filter((d) => d.severity !== "info" && !before.has(d.id))
    let loaderAdvice: string | null = null
    const cur = this.state.record.loaderVersion
    if (cur && res.matrix.blockedByCurrent.length) {
      const b = res.matrix.blockedByCurrent[0]
      loaderAdvice = res.matrix.recommended
        ? `この変更には Fabric Loader ${b.requirement} が必要です（「${b.name}」の要求）。現在は ${cur} のため、対応する安定版 ${res.matrix.recommended} への更新を推奨します。`
        : `この変更後は、全MODを同時に満たす Fabric Loader が存在しません（「${b.name}」が ${b.requirement} を要求）。`
    }
    return { newIssues, loaderAdvice }
  }

  async applyPlan(
    items: PlanItem[],
    label: string,
    onProgress?: (done: number, total: number, title: string) => void,
  ): Promise<ApplyResult> {
    const sel = items.filter((i) => i.selected)
    const result: ApplyResult = { ok: [], failed: [], manual: [] }
    const replace = sel.map((i) => i.replacePath).filter((p): p is string => !!p)
    if (replace.length)
      await this.snapshot(label, "bulk-update", replace, [
        ...new Set(replace.map((p) => PathGuard.dirname(p))),
      ])
    const group = `plan-${Date.now()}`
    let done = 0
    for (const it of sel) {
      onProgress?.(done, sel.length, it.title)
      try {
        await this.installVersion(
          { id: it.projectId, title: it.title, slug: it.slug, icon_url: it.iconUrl },
          it.version,
          it.file,
          it.category,
          { worldId: it.worldId, replacePath: it.replacePath, group },
        )
        result.ok.push(it.title)
      } catch (e) {
        if (e instanceof ManualDownloadError) result.manual.push(e.item)
        else result.failed.push({ title: it.title, error: errMsg(e) })
      }
      done++
    }
    onProgress?.(done, sel.length, "")
    return result
  }

  /** ローカルファイル取り込み（ハッシュ照合 → Modrinth 紐付け＋依存チェック） */
  async importLocalFiles(
    files: File[],
    category: ContentCategory,
    worldId?: string,
  ): Promise<{ added: string[]; identified: string[]; unknown: string[]; missing: PlanRoot[] }> {
    const out = {
      added: [] as string[],
      identified: [] as string[],
      unknown: [] as string[],
      missing: [] as PlanRoot[],
    }
    const dir = this.destDir(category, worldId)
    this.scanned.add(dir)
    const hashed = await Promise.all(
      files.map(async (f) => ({ f, h: await hashBlob(f, { urgent: true }) })),
    )
    let hits: Record<string, MrVersion> = {}
    try {
      hits = await modrinth.versionFiles(
        hashed.map((x) => x.h.sha512),
        "sha512",
      )
    } catch {
      /* オフライン時は Unknown として取り込み、後で照合 */
    }
    const projects = Object.keys(hits).length
      ? await modrinth
          .getProjects([...new Set(Object.values(hits).map((v) => v.project_id))])
          .catch(() => ({}))
      : {}
    const installed = new Set(this.installedRefs().map((r) => r.binding.projectId))
    for (const { f, h } of hashed) {
      const name = PathGuard.basename(PathGuard.normalizeSafePath(f.name))
      const path = PathGuard.resolveWithin(dir, name)
      const v = hits[h.sha512]
      const p = v && (projects as Record<string, ProjectLite>)[v.project_id]
      if (v && p) {
        this.meta.bindings[path] = toBinding(p, v, category)
        delete this.meta.unknown[path]
        out.identified.push(p.title)
        installed.add(v.project_id)
        for (const d of v.dependencies)
          if (d.dependency_type === "required" && d.project_id && !installed.has(d.project_id))
            out.missing.push({ projectId: d.project_id, versionId: undefined, category: "mods" })
      } else out.unknown.push(name)
      this.knownHashes.set(path, { sha1: h.sha1, sha512: h.sha512 })
      await this.exec({ type: "ADD_MOD", path, data: f, label: `ローカル取り込み: ${name}` })
      out.added.push(path)
    }
    out.missing = out.missing.filter(
      (m, i, a) =>
        !installed.has(m.projectId) && a.findIndex((x) => x.projectId === m.projectId) === i,
    )
    await this.saveMeta()
    return out
  }

  /** 無効化・削除時の逆依存による影響範囲（ローカル解析＋Modrinth メタの両面） */
  impactOf(path: string): {
    local: { path: string; name: string; via: string }[]
    remote: { path: string; name: string }[]
  } {
    const local = reverseDependents(this.engineInput(), path)
    const b = this.state.nodes[path]?.modrinth
    const remote = b
      ? modrinthDependents(b.projectId, this.installedRefs()).map((r) => ({
          path: r.path,
          name: r.binding.title,
        }))
      : []
    return { local, remote: remote.filter((r) => !local.some((l) => l.path === r.path)) }
  }

  // ── 2 フェーズ同期（FSA）
  private syncManager() {
    return new SyncTransactionManager(this.vfs, this.base, {
      instanceId: this.id,
      rollbackStore: this.rollbackStore,
      hash: (blob) => hashBlob(blob, { urgent: true }),
      expectedHashes: (path) => {
        const n = this.state.nodes[path]
        const k = this.knownHashes.get(path)
        return n?.modrinth && k ? k : this.vfs.remoteRef(path)
      },
      baseline: (path) => this.baseline.get(path),
      isScanned: (dir) => this.scanned.has(dir),
    })
  }
  buildSyncPlan(): Promise<SyncPlan> {
    return this.syncManager().plan()
  }
  async runSync(plan: SyncPlan, cb: SyncCallbacks): Promise<SyncReport> {
    const report = await this.syncManager().run(plan, cb)
    if (report.ok) {
      await this.vfs.reset()
      this.baseline.clear()
      await this.bus.mark("SYNC", `実フォルダへ同期（${report.committed} 件）`, undefined, false)
      this.state.events = [...this.log.list()]
      await this.rescan()
    }
    if (report.rolledBack) {
      // ロールバックで書き戻したファイルは更新日時が変わるため、基準の指紋を取り直す
      await this.vfs.refreshBaseFingerprints()
      this.baseline.clear()
    }
    this.touch("pendingCount", "events", "nodes")
    return report
  }
  async discardPending(): Promise<void> {
    await this.vfs.reset()
    await this.rescan()
    this.touch("pendingCount")
  }
  lastJournal() {
    return SyncTransactionManager.loadJournal(this.id)
  }
  /** 直前の同期（または中断された同期）を RollbackJournal から巻き戻す */
  async revertLastSync(): Promise<string[]> {
    const j = await this.lastJournal()
    if (!j || j.status === "rolled-back") return ["取り消せる同期がありません"]
    const wasCommitted = j.status === "committed"
    const errors = await rollbackJournal(j, this.base, this.rollbackStore)
    await storage.set("kv", `journal:${this.id}`, j)
    if (wasCommitted && !errors.length) {
      // 同期ごと巻き戻したので、その同期に含まれていた操作を「取り消し済み」として履歴と実状態を一致させる
      const evs = this.log.list()
      let i = evs.length - 1
      while (i >= 0 && !(evs[i].type === "SYNC" && !evs[i].undone)) i--
      for (let k = i; k >= 0; k--) {
        const e = evs[k]
        if (k !== i && e.type === "SYNC" && !e.undone) break
        if (!e.undone) {
          e.undone = true
          await this.log.update(e)
        }
      }
      this.state.events = [...evs]
      this.touch("events")
    }
    this.baseline.clear()
    await this.rescan()
    return errors
  }

  /** 通常ZIPエクスポート（軽量パックモード = 除外プリセット適用 / フルバックアップ） */
  async exportZip(mode: "light" | "full", onProgress?: ProgressCb): Promise<Blob> {
    const entries: ZipBuildEntry[] = []
    const skip = (e: VfsEntry) =>
      e.path === MRPACK_SIDE_DIR || (mode === "light" && DEFAULT_EXCLUDES.includes(e.path))
    for await (const f of walkFiles(this.vfs, "", skip))
      entries.push({ name: f.path, blob: await this.vfs.readBlob(f.path) })
    return buildZip(entries, onProgress)
  }
}
