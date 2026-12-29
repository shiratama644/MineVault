import { buildZip } from "@/adapters/zipExport"
import type { InstanceSession } from "./session/InstanceSession"
import { PathGuard } from "./vfs/PathGuard"
import type { ProgressCb } from "./vfs/types"

/** 選択したファイル群を ZIP Worker でまとめてダウンロード用 Blob にする */
export async function buildDownloadZip(
  s: InstanceSession,
  paths: string[],
  onProgress?: ProgressCb,
): Promise<Blob> {
  const entries = []
  for (const p of paths)
    entries.push({
      name: PathGuard.basename(PathGuard.normalizeSafePath(p)),
      blob: await s.vfs.readBlob(p),
    })
  return buildZip(entries, onProgress)
}
