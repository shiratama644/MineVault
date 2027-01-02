import { exportZipFromVfs } from "@shared/infra/adapters/zipExport"
import { PathGuard } from "@shared/infra/security/path-guard"
import {
  appDir,
  appRoot,
  type DirHandleLike,
  type FileHandleLike,
  writeToHandle,
} from "@shared/infra/storage/opfs"
import {
  type InstanceVfs,
  isNotFound,
  type ProgressCb,
  type VfsEntry,
  type VfsStat,
} from "@shared/types/vfs"

const n = (p: string, root = false) => PathGuard.normalizeSafePath(p, { allowRoot: root })

/** FileSystemDirectoryHandle 互換ハンドル上で動く共通VFS実装（FSA / OPFS / メモリ） */
export class HandleVfs implements InstanceVfs {
  private dirCache = new Map<string, DirHandleLike>()
  constructor(
    readonly id: string,
    readonly backend: "fsa" | "opfs",
    readonly root: DirHandleLike,
  ) {}

  private async dir(path: string, create = false): Promise<DirHandleLike> {
    if (!path) return this.root
    const hit = this.dirCache.get(path)
    if (hit) return hit
    const parent = await this.dir(PathGuard.dirname(path), create)
    const h = await parent.getDirectoryHandle(PathGuard.basename(path), { create })
    this.dirCache.set(path, h)
    return h
  }

  private dropCache(path: string) {
    for (const k of [...this.dirCache.keys()])
      if (PathGuard.isUnder(k, path)) this.dirCache.delete(k)
  }

  private async fileHandle(path: string, create = false): Promise<FileHandleLike> {
    const p = n(path)
    const parent = await this.dir(PathGuard.dirname(p), create)
    return parent.getFileHandle(PathGuard.basename(p), { create })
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
    if (p === "") return { kind: "directory", size: 0, lastModified: 0 }
    const parent = await this.dir(PathGuard.dirname(p))
    const name = PathGuard.basename(p)
    try {
      const f = await (await parent.getFileHandle(name)).getFile()
      return { kind: "file", size: f.size, lastModified: f.lastModified }
    } catch (e) {
      if (!isNotFound(e)) throw e
    }
    await parent.getDirectoryHandle(name)
    return { kind: "directory", size: 0, lastModified: 0 }
  }

  async list(dirPath: string): Promise<VfsEntry[]> {
    const p = n(dirPath, true)
    const d = await this.dir(p)
    const handles: [string, DirHandleLike | FileHandleLike][] = []
    for await (const ent of d.entries()) handles.push(ent)
    const out: VfsEntry[] = new Array(handles.length)
    let i = 0
    const worker = async () => {
      while (i < handles.length) {
        const idx = i++
        const [name, h] = handles[idx]
        const path = p ? `${p}/${name}` : name
        if (h.kind === "file") {
          try {
            const f = await h.getFile()
            out[idx] = { name, path, kind: "file", size: f.size, lastModified: f.lastModified }
          } catch {
            out[idx] = { name, path, kind: "file", size: 0, lastModified: 0 }
          }
        } else out[idx] = { name, path, kind: "directory", size: 0, lastModified: 0 }
      }
    }
    await Promise.all(Array.from({ length: Math.min(12, handles.length) }, worker))
    return out.sort((a, b) =>
      a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "directory" ? -1 : 1,
    )
  }

  async readBlob(path: string): Promise<Blob> {
    return (await this.fileHandle(path)).getFile()
  }
  async readBytes(path: string): Promise<Uint8Array> {
    return new Uint8Array(await (await this.readBlob(path)).arrayBuffer())
  }
  async readText(path: string): Promise<string> {
    return (await this.readBlob(path)).text()
  }

  async writeBytes(path: string, data: Uint8Array): Promise<void> {
    await writeToHandle(await this.fileHandle(path, true), data as unknown as BufferSource)
  }
  async writeText(path: string, text: string): Promise<void> {
    await writeToHandle(await this.fileHandle(path, true), text)
  }
  async writeStream(path: string, stream: ReadableStream<Uint8Array>): Promise<void> {
    await writeToHandle(await this.fileHandle(path, true), stream)
  }

  async mkdir(dirPath: string): Promise<void> {
    await this.dir(n(dirPath), true)
  }

  async remove(path: string, options?: { recursive?: boolean }): Promise<void> {
    const p = n(path)
    const parent = await this.dir(PathGuard.dirname(p))
    await parent.removeEntry(PathGuard.basename(p), { recursive: !!options?.recursive })
    this.dropCache(p)
  }

  async move(fromPath: string, toPath: string): Promise<void> {
    const from = n(fromPath)
    const to = n(toPath)
    if (from === to) return
    const st = await this.stat(from)
    if (st.kind === "file") {
      const fh = await this.fileHandle(from)
      if (typeof fh.move === "function") {
        try {
          if (PathGuard.dirname(from) === PathGuard.dirname(to))
            await fh.move(PathGuard.basename(to))
          else await fh.move(await this.dir(PathGuard.dirname(to), true), PathGuard.basename(to))
          return
        } catch {
          /* move() 非対応（実フォルダ等）→ コピー＋削除へフォールバック */
        }
      }
      const file = await fh.getFile()
      await this.writeStream(to, file.stream() as ReadableStream<Uint8Array>)
      await this.remove(from)
      return
    }
    await this.mkdir(to)
    for (const e of await this.list(from)) await this.move(e.path, `${to}/${e.name}`)
    await this.remove(from, { recursive: true })
  }

  exportZip(subPath?: string, onProgress?: ProgressCb): Promise<Blob> {
    return exportZipFromVfs(this, subPath ?? "", onProgress)
  }
}

export class FsaAccessError extends Error {
  constructor(
    message: string,
    readonly guide: boolean,
  ) {
    super(message)
    this.name = "FsaAccessError"
  }
}

export const FSA_GUIDE =
  "OSのセキュリティ制限により選択できないフォルダです。共有ストレージ側の作業用フォルダを選択するか、ZIP / .mrpack インポートをご利用ください"

type PickerWindow = Window & {
  showDirectoryPicker?: (o: { mode: "readwrite"; id?: string }) => Promise<DirHandleLike>
}

/** File System Access API による実フォルダ直接マウント */
export class FsaVfs extends HandleVfs {
  constructor(id: string, handle: DirHandleLike) {
    super(id, "fsa", handle)
  }

  static supported(): boolean {
    return (
      typeof window !== "undefined" &&
      typeof (window as PickerWindow).showDirectoryPicker === "function"
    )
  }

  /** Android/data 等の保護ディレクトリ選択時の SecurityError / AbortError をガイド付きエラーへ変換する */
  static async pick(): Promise<DirHandleLike> {
    if (!FsaVfs.supported())
      throw new FsaAccessError(
        "このブラウザはフォルダの直接マウント（File System Access API）に対応していません。ZIP / .mrpack インポートをご利用ください。",
        false,
      )
    try {
      return await (window as PickerWindow).showDirectoryPicker!({
        mode: "readwrite",
        id: "mcide-instance",
      })
    } catch (e) {
      const name = (e as { name?: string }).name
      if (name === "SecurityError" || name === "AbortError" || name === "NotAllowedError")
        throw new FsaAccessError(FSA_GUIDE, true)
      throw e
    }
  }

  static async permission(handle: DirHandleLike, request: boolean): Promise<PermissionState> {
    try {
      const q = (await handle.queryPermission?.({ mode: "readwrite" })) ?? "granted"
      if (q === "granted" || !request) return q
      return (await handle.requestPermission?.({ mode: "readwrite" })) ?? "denied"
    } catch {
      return "denied"
    }
  }
}

/** OPFS 上の作業ストレージ（ZIP / .mrpack 展開先・ステージング・退避スロット） */
export class OpfsVfs extends HandleVfs {
  static async open(id: string, appPath: string): Promise<OpfsVfs> {
    return new OpfsVfs(id, "opfs", await appDir(appPath, true))
  }
  static async storageKind(): Promise<"opfs" | "memory"> {
    return (await appRoot()).kind
  }
}
