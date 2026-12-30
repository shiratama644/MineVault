/** 共通 InstanceVfs インターフェース（VFS & Storage Layer の抽象ポート） */

export interface VfsStat {
  kind: "file" | "directory"
  size: number
  lastModified: number
}

export interface VfsEntry extends VfsStat {
  name: string
  path: string
  /** 実体未取得の参照ノード（.mrpack の files[] など） */
  remote?: boolean
}

export interface ProgressInfo {
  done: number
  total: number
  bytesDone?: number
  bytesTotal?: number
  current?: string
}
export type ProgressCb = (p: ProgressInfo) => void

export interface InstanceVfs {
  readonly id: string
  readonly backend: "fsa" | "opfs" | "zip-readonly"
  exists(path: string): Promise<boolean>
  stat(path: string): Promise<VfsStat>
  list(dirPath: string): Promise<VfsEntry[]>
  readBytes(path: string): Promise<Uint8Array>
  readText(path: string): Promise<string>
  readBlob(path: string): Promise<Blob>
  writeBytes(path: string, data: Uint8Array): Promise<void>
  writeText(path: string, text: string): Promise<void>
  writeStream(path: string, stream: ReadableStream<Uint8Array>): Promise<void>
  mkdir(dirPath: string): Promise<void>
  remove(path: string, options?: { recursive?: boolean }): Promise<void>
  move(fromPath: string, toPath: string): Promise<void>
  exportZip(subPath?: string, onProgress?: ProgressCb): Promise<Blob>
}

export class VfsNotFoundError extends Error {
  constructor(path: string) {
    super(`ファイルが見つかりません: ${path}`)
    this.name = "NotFoundError"
  }
}

export class VfsReadOnlyError extends Error {
  constructor() {
    super("読み取り専用のVFSには書き込めません")
    this.name = "VfsReadOnlyError"
  }
}

export function isNotFound(e: unknown): boolean {
  const name = (e as { name?: string } | null)?.name
  return name === "NotFoundError" || name === "TypeMismatchError"
}

export async function* walkFiles(
  vfs: InstanceVfs,
  dir: string,
  skip?: (e: VfsEntry) => boolean,
): AsyncGenerator<VfsEntry> {
  let entries: VfsEntry[]
  try {
    entries = await vfs.list(dir)
  } catch (e) {
    if (isNotFound(e)) return
    throw e
  }
  for (const e of entries) {
    if (skip?.(e)) continue
    if (e.kind === "directory") yield* walkFiles(vfs, e.path, skip)
    else yield e
  }
}

export async function collectFiles(
  vfs: InstanceVfs,
  dir: string,
  skip?: (e: VfsEntry) => boolean,
  limit = Infinity,
): Promise<VfsEntry[]> {
  const out: VfsEntry[] = []
  for await (const e of walkFiles(vfs, dir, skip)) {
    out.push(e)
    if (out.length >= limit) break
  }
  return out
}
