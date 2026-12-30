import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { DEFAULT_EXCLUDES } from "@shared/core/session/types"
import { buildZip, type ZipBuildEntry } from "@shared/infra/adapters/zipExport"
import { MRPACK_SIDE_DIR } from "@shared/types"
import { type ProgressCb, type VfsEntry, walkFiles } from "@shared/types/vfs"

/** ZIP 書き出し（軽量パック・フルバックアップ） */
/** 通常ZIPエクスポート（軽量パックモード = 除外プリセット適用 / フルバックアップ） */
export async function exportZip(
  session: InstanceSession,
  mode: "light" | "full",
  onProgress?: ProgressCb,
): Promise<Blob> {
  const entries: ZipBuildEntry[] = []
  const skip = (e: VfsEntry) =>
    e.path === MRPACK_SIDE_DIR || (mode === "light" && DEFAULT_EXCLUDES.includes(e.path))
  for await (const f of walkFiles(session.vfs, "", skip))
    entries.push({ name: f.path, blob: await session.vfs.readBlob(f.path) })
  return buildZip(entries, onProgress)
}
