import { PathGuard } from "@shared/infra/security/path-guard"
import { type DirHandleLike, getDirDeep } from "@shared/infra/storage/opfs"
import { abortError, type HandlerMap } from "@shared/infra/workers/protocol"
import { MRPACK_SIDE_DIR, type OverrideScope } from "@shared/types"
import {
  BlobReader,
  BlobWriter,
  configure,
  type FileEntry,
  TextReader,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
} from "@zip.js/zip.js"

try {
  // 既に Worker 内で動くため zip.js 自身の入れ子 Worker は使わない（CompressionStream ネイティブ実装を利用）
  configure({ useWebWorkers: false })
} catch {
  /* noop */
}

// zip.js 側の一括拒否ではなく、PathGuard によるエントリ単位の拒否・隔離を行う
const READER_OPTS = { filenameValidation: "tolerant" } as never
const MARKERS = new Set([
  "mods",
  "config",
  "saves",
  "resourcepacks",
  "shaderpacks",
  "datapacks",
  "options.txt",
  "servers.dat",
  "versions",
  "logs",
  "screenshots",
  "crash-reports",
])
const LAUNCHER_META =
  /^(mmc-pack\.json|instance\.cfg|instance\.json|profile\.json|minecraftinstance\.json|launcher_profiles\.json)$/
const STORED = /\.(jar|zip|png|jpg|jpeg|webp|gz|ogg|mrpack|mca|mcr)$/i

/** ZIP 先頭の単一ルートフォルダ（例: instance/.minecraft/...）を自動検出する */
export function detectRoot(names: string[]): string {
  let prefix = ""
  for (let depth = 0; depth < 6; depth++) {
    const tops = new Set<string>()
    const dirs = new Set<string>()
    for (const name of names) {
      if (!name.startsWith(prefix)) continue
      const rest = name.slice(prefix.length)
      if (!rest) continue
      const i = rest.indexOf("/")
      tops.add(i < 0 ? rest : rest.slice(0, i))
      if (i >= 0) dirs.add(rest.slice(0, i))
    }
    if ([...tops].some((t) => MARKERS.has(t))) return prefix
    const mc = [".minecraft", "minecraft"].find((t) => dirs.has(t))
    if (mc) {
      prefix += `${mc}/`
      continue
    }
    if (tops.size === 1 && dirs.size === 1) {
      prefix += `${[...dirs][0]}/`
      continue
    }
    return prefix
  }
  return prefix
}

export interface ExtractPayload {
  blob: Blob
  dir: DirHandleLike
  mode: "instance" | "mrpack"
  checkQuota?: boolean
}
export interface ExtractResult {
  files: number
  bytes: number
  quarantined: string[]
  root: string
  scopes: Record<string, OverrideScope>
}

async function writeEntry(dir: DirHandleLike, dest: string, entry: FileEntry): Promise<void> {
  const parent = await getDirDeep(dir, PathGuard.dirname(dest), true)
  const fh = await parent.getFileHandle(PathGuard.basename(dest), { create: true })
  const w = await fh.createWritable()
  let chain: Promise<void> = Promise.resolve()
  try {
    await entry.getData(
      new WritableStream<Uint8Array>({
        write(chunk) {
          // zip.js が再利用するバッファを保持しないようコピーして書き込む
          const copy = chunk.slice()
          chain = chain.then(() => w.write(copy as unknown as BufferSource))
          return chain
        },
      }),
    )
    await chain
    await w.close()
  } catch (e) {
    await w.abort?.().catch(() => undefined)
    throw e
  }
}

export const handlers: HandlerMap = {
  /** BlobReader で ZIP / .mrpack を OPFS へストリーミング展開（全エントリを PathGuard で検証） */
  "zip:extract": async (p: ExtractPayload, ctx): Promise<ExtractResult> => {
    const reader = new ZipReader(new BlobReader(p.blob), READER_OPTS)
    try {
      const entries = await reader.getEntries()
      const quarantined: string[] = []
      const items: { entry: FileEntry; name: string }[] = []
      for (const e of entries) {
        if (e.directory) continue
        const name = PathGuard.safeOrQuarantine(e.filename, "zip-import")
        if (name === null) quarantined.push(e.filename)
        else items.push({ entry: e as FileEntry, name })
      }
      const plan: { entry: FileEntry; dest: string; scope?: OverrideScope }[] = []
      let root = ""
      if (p.mode === "mrpack") {
        const clientPaths = new Set(
          items
            .filter((i) => i.name.startsWith("client-overrides/"))
            .map((i) => i.name.slice("client-overrides/".length)),
        )
        for (const it of items) {
          if (it.name.startsWith("overrides/")) {
            const rel = it.name.slice("overrides/".length)
            // client-overrides と同一パスの overrides は往復保証のためサイドフォルダへ保持する
            plan.push({
              entry: it.entry,
              dest: clientPaths.has(rel) ? `${MRPACK_SIDE_DIR}/shadowed-overrides/${rel}` : rel,
              scope: "overrides",
            })
          } else if (it.name.startsWith("client-overrides/"))
            plan.push({
              entry: it.entry,
              dest: it.name.slice("client-overrides/".length),
              scope: "client-overrides",
            })
          else if (it.name.startsWith("server-overrides/"))
            plan.push({
              entry: it.entry,
              dest: `${MRPACK_SIDE_DIR}/server-overrides/${it.name.slice("server-overrides/".length)}`,
              scope: "server-overrides",
            })
        }
      } else {
        root = detectRoot(items.map((i) => i.name))
        for (const it of items) {
          if (it.name.startsWith(root))
            plan.push({ entry: it.entry, dest: it.name.slice(root.length) })
          else if (root && LAUNCHER_META.test(PathGuard.basename(it.name)))
            plan.push({ entry: it.entry, dest: PathGuard.basename(it.name) })
        }
      }
      const total = plan.reduce((s, x) => s + x.entry.uncompressedSize, 0)
      if (p.checkQuota) {
        try {
          const est = await navigator.storage.estimate()
          const free = (est.quota ?? 0) - (est.usage ?? 0)
          if (est.quota && free < total + 8 * 1024 * 1024)
            throw new Error(`STORAGE_FULL|${total}|${free}`)
        } catch (e) {
          if ((e as Error).message.startsWith("STORAGE_FULL")) throw e
        }
      }
      const scopes: Record<string, OverrideScope> = {}
      let bytes = 0
      let files = 0
      for (const item of plan) {
        if (ctx.cancelled()) throw abortError()
        const dest = PathGuard.normalizeSafePath(item.dest)
        await writeEntry(p.dir, dest, item.entry)
        if (item.scope) scopes[dest] = item.scope
        bytes += item.entry.uncompressedSize
        files++
        if (files % 8 === 0 || files === plan.length)
          ctx.progress({
            done: files,
            total: plan.length,
            bytesDone: bytes,
            bytesTotal: total,
            current: dest,
          })
      }
      return { files, bytes, quarantined, root, scopes }
    } finally {
      await reader.close()
    }
  },

  /** ZIP64 対応のストリーミング圧縮。全エントリ名を PathGuard で再検証する */
  "zip:build": async (
    p: { entries: { name: string; blob?: Blob; text?: string; bytes?: Uint8Array }[] },
    ctx,
  ): Promise<Blob> => {
    const zw = new ZipWriter(new BlobWriter("application/zip"), { bufferedWrite: false })
    const total = p.entries.reduce(
      (s, e) => s + (e.blob?.size ?? e.bytes?.length ?? e.text?.length ?? 0),
      0,
    )
    let bytes = 0
    let done = 0
    const seen = new Set<string>()
    for (const e of p.entries) {
      if (ctx.cancelled()) throw abortError()
      const name = PathGuard.normalizeSafePath(e.name)
      if (seen.has(name)) continue
      seen.add(name)
      const reader = e.blob
        ? new BlobReader(e.blob)
        : e.bytes
          ? new Uint8ArrayReader(e.bytes)
          : new TextReader(e.text ?? "")
      await zw.add(name, reader, { level: STORED.test(name) ? 0 : 6 })
      bytes += e.blob?.size ?? e.bytes?.length ?? e.text?.length ?? 0
      done++
      if (done % 8 === 0 || done === p.entries.length)
        ctx.progress({
          done,
          total: p.entries.length,
          bytesDone: bytes,
          bytesTotal: total,
          current: name,
        })
    }
    return zw.close()
  },

  "zip:list": async (p: { blob: Blob }) => {
    const reader = new ZipReader(new BlobReader(p.blob), READER_OPTS)
    try {
      return (await reader.getEntries()).map((e) => ({
        name: e.filename,
        size: e.uncompressedSize,
        directory: e.directory,
      }))
    } finally {
      await reader.close()
    }
  },

  "zip:read": async (p: { blob: Blob; names: string[] }) => {
    const reader = new ZipReader(new BlobReader(p.blob), READER_OPTS)
    try {
      const out: Record<string, Uint8Array> = {}
      for (const e of await reader.getEntries()) {
        if (!e.directory && p.names.includes(e.filename))
          out[e.filename] = await (e as FileEntry).getData(new Uint8ArrayWriter())
      }
      return out
    } finally {
      await reader.close()
    }
  },
}
