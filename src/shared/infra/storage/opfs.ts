/**
 * OPFS（Origin Private File System）アクセスと、非対応環境向けのメモリ互換ハンドル。
 * FSA / OPFS / メモリのいずれも DirHandleLike として同一に扱う。
 */
export interface WritableLike {
  write(data: BufferSource | Blob | string): Promise<void>
  close(): Promise<void>
  abort?(): Promise<void>
}
export interface FileHandleLike {
  readonly kind: "file"
  readonly name: string
  getFile(): Promise<File>
  createWritable(opts?: { keepExistingData?: boolean }): Promise<WritableLike>
  move?(a: unknown, b?: unknown): Promise<void>
}
export interface DirHandleLike {
  readonly kind: "directory"
  readonly name: string
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandleLike>
  getFileHandle(name: string, o?: { create?: boolean }): Promise<FileHandleLike>
  removeEntry(name: string, o?: { recursive?: boolean }): Promise<void>
  entries(): AsyncIterable<[string, DirHandleLike | FileHandleLike]>
  queryPermission?(o: { mode: "read" | "readwrite" }): Promise<PermissionState>
  requestPermission?(o: { mode: "read" | "readwrite" }): Promise<PermissionState>
}

const domErr = (name: string, msg: string) => {
  try {
    return new DOMException(msg, name)
  } catch {
    const e = new Error(msg)
    e.name = name
    return e
  }
}

class MemFile implements FileHandleLike {
  readonly kind = "file" as const
  data: Blob = new Blob([])
  mtime = Date.now()
  constructor(readonly name: string) {}
  async getFile(): Promise<File> {
    return new File([this.data], this.name, { lastModified: this.mtime })
  }
  async createWritable(): Promise<WritableLike> {
    const parts: Blob[] = []
    return {
      write: async (d) => {
        parts.push(d instanceof Blob ? d : new Blob([d as BlobPart]))
      },
      close: async () => {
        this.data = new Blob(parts)
        this.mtime = Date.now()
      },
      abort: async () => {},
    }
  }
}

export class MemDir implements DirHandleLike {
  readonly kind = "directory" as const
  private children = new Map<string, MemDir | MemFile>()
  constructor(readonly name: string) {}
  async getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandleLike> {
    const c = this.children.get(name)
    if (c) {
      if (c.kind !== "directory") throw domErr("TypeMismatchError", `${name} はファイルです`)
      return c
    }
    if (!o?.create) throw domErr("NotFoundError", `${name} が見つかりません`)
    const d = new MemDir(name)
    this.children.set(name, d)
    return d
  }
  async getFileHandle(name: string, o?: { create?: boolean }): Promise<FileHandleLike> {
    const c = this.children.get(name)
    if (c) {
      if (c.kind !== "file") throw domErr("TypeMismatchError", `${name} はフォルダです`)
      return c
    }
    if (!o?.create) throw domErr("NotFoundError", `${name} が見つかりません`)
    const f = new MemFile(name)
    this.children.set(name, f)
    return f
  }
  async removeEntry(name: string, o?: { recursive?: boolean }): Promise<void> {
    const c = this.children.get(name)
    if (!c) throw domErr("NotFoundError", `${name} が見つかりません`)
    if (c.kind === "directory" && !o?.recursive && c.children.size)
      throw domErr("InvalidModificationError", "フォルダが空ではありません")
    this.children.delete(name)
  }
  async *entries(): AsyncGenerator<[string, DirHandleLike | FileHandleLike]> {
    for (const [k, v] of [...this.children]) yield [k, v]
  }
}

export type StorageKind = "opfs" | "memory"
let rootP: Promise<{ root: DirHandleLike; kind: StorageKind }> | null = null

/** アプリ専用ルート（OPFS の mcide/、不可ならメモリ） */
export function appRoot(): Promise<{ root: DirHandleLike; kind: StorageKind }> {
  if (!rootP) {
    rootP = (async () => {
      try {
        const r = await navigator.storage.getDirectory()
        const d = (await r.getDirectoryHandle("mcide", {
          create: true,
        })) as unknown as DirHandleLike
        const probe = await d.getFileHandle(".probe", { create: true })
        const w = await probe.createWritable()
        await w.write("1")
        await w.close()
        return { root: d, kind: "opfs" as const }
      } catch {
        return { root: new MemDir("mcide") as DirHandleLike, kind: "memory" as const }
      }
    })()
  }
  return rootP
}

export async function getDirDeep(
  root: DirHandleLike,
  path: string,
  create = false,
): Promise<DirHandleLike> {
  let cur = root
  if (!path) return cur
  for (const seg of path.split("/")) cur = await cur.getDirectoryHandle(seg, { create })
  return cur
}

export async function appDir(path: string, create = true): Promise<DirHandleLike> {
  const { root } = await appRoot()
  return getDirDeep(root, path, create)
}

export async function removeAppPath(path: string): Promise<void> {
  const { root } = await appRoot()
  const i = path.lastIndexOf("/")
  try {
    const parent = await getDirDeep(root, i < 0 ? "" : path.slice(0, i), false)
    await parent.removeEntry(i < 0 ? path : path.slice(i + 1), { recursive: true })
  } catch {
    /* 存在しない場合は無視 */
  }
}

export async function writeToHandle(
  fh: FileHandleLike,
  data: Blob | BufferSource | string | ReadableStream<Uint8Array>,
): Promise<void> {
  const w = await fh.createWritable()
  try {
    if (typeof ReadableStream !== "undefined" && data instanceof ReadableStream) {
      const reader = data.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) await w.write(value as unknown as BufferSource)
      }
    } else {
      await w.write(data as Blob | BufferSource | string)
    }
    await w.close()
  } catch (e) {
    try {
      await w.abort?.()
    } catch {
      /* noop */
    }
    throw e
  }
}

export async function estimateStorage(): Promise<{
  usage: number
  quota: number
  free: number
} | null> {
  try {
    const e = await navigator.storage.estimate()
    const usage = e.usage ?? 0
    const quota = e.quota ?? 0
    return { usage, quota, free: Math.max(0, quota - usage) }
  } catch {
    return null
  }
}

export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage.persist?.()) ?? false
  } catch {
    return false
  }
}
