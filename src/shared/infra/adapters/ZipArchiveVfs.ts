import { PathGuard } from "@shared/infra/security/path-guard"
import {
  type InstanceVfs,
  type VfsEntry,
  VfsNotFoundError,
  VfsReadOnlyError,
  type VfsStat,
} from "@shared/types/vfs"
import { BlobReader, type FileEntry, Uint8ArrayWriter, ZipReader } from "@zip.js/zip.js"
import { unzipSync } from "fflate"

const SMALL_LIMIT = 48 * 1024 * 1024

interface Rec {
  name: string
  size: number
  dir: boolean
  entry?: FileEntry
}

/**
 * 展開せずに ZIP 内部（MOD JAR / データパック / リソースパック / バックアップ）を読む読み取り専用VFS。
 * 小規模は fflate（同期・高速）、大規模は @zip.js/zip.js（BlobReader・ZIP64・ランダムアクセス）。
 */
export class ZipArchiveVfs implements InstanceVfs {
  readonly backend = "zip-readonly" as const
  private recs: Map<string, Rec> | null = null
  private buf: Uint8Array | null = null
  private reader: ZipReader<Blob> | null = null
  readonly quarantined: string[] = []

  constructor(
    readonly id: string,
    private blob: Blob,
  ) {}

  private get small() {
    return this.blob.size <= SMALL_LIMIT
  }

  private async index(): Promise<Map<string, Rec>> {
    if (this.recs) return this.recs
    const recs = new Map<string, Rec>()
    const add = (raw: string, size: number, isDir: boolean, entry?: FileEntry) => {
      const name = PathGuard.safeOrQuarantine(raw, `zip:${this.id}`, { allowTrailingSlash: true })
      if (name === null) {
        this.quarantined.push(raw)
        return
      }
      recs.set(name, { name, size, dir: isDir || raw.endsWith("/"), entry })
      let d = PathGuard.dirname(name)
      while (d && !recs.has(d)) {
        recs.set(d, { name: d, size: 0, dir: true })
        d = PathGuard.dirname(d)
      }
    }
    if (this.small) {
      this.buf = new Uint8Array(await this.blob.arrayBuffer())
      unzipSync(this.buf, {
        filter: (f) => {
          add(f.name, f.originalSize, false)
          return false
        },
      })
    } else {
      this.reader = new ZipReader(new BlobReader(this.blob), {
        filenameValidation: "tolerant",
      } as never)
      for (const e of await this.reader.getEntries())
        add(e.filename, e.uncompressedSize, e.directory, e.directory ? undefined : (e as FileEntry))
    }
    this.recs = recs
    return recs
  }

  async entries(): Promise<VfsEntry[]> {
    return [...(await this.index()).values()].map((r) => ({
      name: PathGuard.basename(r.name),
      path: r.name,
      kind: r.dir ? "directory" : "file",
      size: r.size,
      lastModified: 0,
    }))
  }

  async exists(path: string): Promise<boolean> {
    return path === "" || (await this.index()).has(path)
  }

  async stat(path: string): Promise<VfsStat> {
    if (path === "") return { kind: "directory", size: 0, lastModified: 0 }
    const r = (await this.index()).get(path)
    if (!r) throw new VfsNotFoundError(path)
    return { kind: r.dir ? "directory" : "file", size: r.size, lastModified: 0 }
  }

  async list(dirPath: string): Promise<VfsEntry[]> {
    const out: VfsEntry[] = []
    for (const r of (await this.index()).values()) {
      if (PathGuard.dirname(r.name) === dirPath)
        out.push({
          name: PathGuard.basename(r.name),
          path: r.name,
          kind: r.dir ? "directory" : "file",
          size: r.size,
          lastModified: 0,
        })
    }
    return out
  }

  async readBytes(path: string): Promise<Uint8Array> {
    const r = (await this.index()).get(path)
    if (!r || r.dir) throw new VfsNotFoundError(path)
    if (this.small && this.buf) {
      let raw: string | null = null
      const res = unzipSync(this.buf, {
        filter: (f) => {
          if (raw !== null) return false
          let name: string
          try {
            name = PathGuard.normalizeSafePath(f.name, { allowTrailingSlash: true })
          } catch {
            return false
          }
          if (name === path && !f.name.endsWith("/")) {
            raw = f.name
            return true
          }
          return false
        },
      })
      if (raw === null) throw new VfsNotFoundError(path)
      return res[raw]
    }
    return (await r.entry!.getData(new Uint8ArrayWriter())) as Uint8Array
  }

  async readText(path: string): Promise<string> {
    return new TextDecoder().decode(await this.readBytes(path))
  }
  async readBlob(path: string): Promise<Blob> {
    return new Blob([(await this.readBytes(path)) as BlobPart])
  }

  /** 大容量エントリを RAM に載せずストリームで取り出す */
  async pipeEntry(path: string, sink: (chunk: Uint8Array) => Promise<void>): Promise<void> {
    const r = (await this.index()).get(path)
    if (!r || r.dir) throw new VfsNotFoundError(path)
    if (!r.entry) {
      await sink(await this.readBytes(path))
      return
    }
    let chain: Promise<void> = Promise.resolve()
    await r.entry.getData(
      new WritableStream<Uint8Array>({
        write(chunk) {
          chain = chain.then(() => sink(chunk))
          return chain
        },
      }),
    )
    await chain
  }

  async close(): Promise<void> {
    await this.reader?.close()
    this.buf = null
    this.recs = null
  }

  async writeBytes(): Promise<void> {
    throw new VfsReadOnlyError()
  }
  async writeText(): Promise<void> {
    throw new VfsReadOnlyError()
  }
  async writeStream(): Promise<void> {
    throw new VfsReadOnlyError()
  }
  async mkdir(): Promise<void> {
    throw new VfsReadOnlyError()
  }
  async remove(): Promise<void> {
    throw new VfsReadOnlyError()
  }
  async move(): Promise<void> {
    throw new VfsReadOnlyError()
  }
  async exportZip(): Promise<Blob> {
    return this.blob
  }
}
