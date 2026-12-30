import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { buildZip } from "@shared/infra/adapters/zipExport"
import { PathGuard } from "@shared/infra/security/path-guard"
import type { ProgressCb } from "@shared/types/vfs"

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
