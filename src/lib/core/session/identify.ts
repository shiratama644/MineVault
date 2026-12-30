import {
  bestVersion,
  type MrVersion,
  modrinth,
  toBinding,
  toUpdateInfo,
} from "@/lib/core/modrinth/api"
import { CATEGORIES, CATEGORY_LOADERS, MC_VERSION, type UpdateInfo } from "@/types"
import type { InstanceSession } from "./InstanceSession"

/** Modrinth によるハッシュ照合と更新確認 */
/** ハッシュ → Modrinth バージョンの一括照会。未登録は unknownState: 'pending' として整理対象にする */
export async function identify(s: InstanceSession, force = false): Promise<void> {
  const targets = Object.values(s.state.nodes).filter(
    (n) =>
      n.kind === "file" &&
      n.fingerprint.sha512 &&
      (force || (!n.modrinth && n.unknownState === undefined)),
  )
  if (!targets.length) {
    if (s.state.identifyState === "idle") s.state.identifyState = "done"
    s.touch("identifyState")
    return
  }
  s.state.identifyState = "running"
  s.touch("identifyState")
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
        s.meta.bindings[n.path] = toBinding(
          p,
          v,
          n.category!,
          s.meta.bindings[n.path]?.pinned ?? false,
        )
        delete s.meta.unknown[n.path]
      } else if (!v) {
        delete s.meta.bindings[n.path]
        s.meta.unknown[n.path] ??= "pending"
      }
      s.refreshNodeMeta(n.path)
    }
    await s.saveMeta()
    s.state.identifyState = "done"
  } catch {
    s.state.identifyState = "offline"
  }
  s.touch("identifyState")
}

/** POST /version_files/update による更新確認（pinned は除外、.jar.disabled も対象） */
export async function checkUpdates(s: InstanceSession): Promise<number> {
  const nodes = Object.values(s.state.nodes).filter(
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
        if (!s.allowedTypes.includes(v.version_type)) {
          try {
            v = bestVersion(
              (await modrinth.getProjectVersions(cur.projectId, cat)).filter((x) =>
                s.allowedTypes.includes(x.version_type),
              ),
              s.allowedTypes,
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
    s.state.updates = updates
    s.touch("updates")
  } catch {
    /* オフライン時は前回結果を維持 */
  }
  return Object.keys(s.state.updates).length
}
