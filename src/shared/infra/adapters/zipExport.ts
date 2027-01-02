import { PathGuard } from "@shared/infra/security/path-guard"
import { runTask } from "@shared/infra/workers/pool"
import { type InstanceVfs, type ProgressCb, type VfsEntry, walkFiles } from "@shared/types/vfs"

export interface ZipBuildEntry {
  name: string
  blob?: Blob
  text?: string
  bytes?: Uint8Array
}

/** ZIP Worker（@zip.js/zip.js・ZIP64対応）でエントリ群をストリーミング圧縮する。全パスを PathGuard で再検証。 */
export async function buildZip(
  entries: ZipBuildEntry[],
  onProgress?: ProgressCb,
  signal?: AbortSignal,
): Promise<Blob> {
  for (const e of entries) PathGuard.normalizeSafePath(e.name)
  return runTask<Blob>(
    "zip",
    "zip:build",
    { entries },
    { onProgress: onProgress as (p: unknown) => void, signal },
  )
}

export async function exportZipFromVfs(
  vfs: InstanceVfs,
  subPath: string,
  onProgress?: ProgressCb,
  skip?: (e: VfsEntry) => boolean,
): Promise<Blob> {
  const base = PathGuard.normalizeSafePath(subPath, { allowRoot: true })
  const rootName = base ? PathGuard.basename(base) : ""
  const entries: ZipBuildEntry[] = []
  for await (const f of walkFiles(vfs, base, skip)) {
    const rel = base ? f.path.slice(base.length + 1) : f.path
    entries.push({ name: rootName ? `${rootName}/${rel}` : rel, blob: await vfs.readBlob(f.path) })
  }
  return buildZip(entries, onProgress)
}
