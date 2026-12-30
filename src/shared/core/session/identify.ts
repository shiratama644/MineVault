import {
  bestVersion,
  type MrVersion,
  modrinth,
  toBinding,
  toUpdateInfo,
} from "@shared/core/modrinth/api"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { CATEGORIES, CATEGORY_LOADERS, MC_VERSION, type UpdateInfo } from "@shared/types"

/** Modrinth によるハッシュ照合と更新確認 */
/** ハッシュ → Modrinth バージョンの一括照会。未登録は unknownState: 'pending' として整理対象にする */
export async function identify(session: InstanceSession, force = false): Promise<void> {
  const targets = Object.values(session.state.nodes).filter(
    (n) =>
      n.kind === "file" &&
      n.fingerprint.sha512 &&
      (force || (!n.modrinth && n.unknownState === undefined)),
  )
  if (!targets.length) {
    if (session.state.identifyState === "idle") session.state.identifyState = "done"
    session.touch("identifyState")
    return
  }
  session.state.identifyState = "running"
  session.touch("identifyState")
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
        session.meta.bindings[n.path] = toBinding(
          p,
          v,
          n.category!,
          session.meta.bindings[n.path]?.pinned ?? false,
        )
        delete session.meta.unknown[n.path]
      } else if (!v) {
        delete session.meta.bindings[n.path]
        session.meta.unknown[n.path] ??= "pending"
      }
      session.refreshNodeMeta(n.path)
    }
    await session.saveMeta()
    session.state.identifyState = "done"
  } catch {
    session.state.identifyState = "offline"
  }
  session.touch("identifyState")
}

/** POST /version_files/update による更新確認（pinned は除外、.jar.disabled も対象） */
export async function checkUpdates(session: InstanceSession): Promise<number> {
  const nodes = Object.values(session.state.nodes).filter(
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
        if (!session.allowedTypes.includes(v.version_type)) {
          try {
            v = bestVersion(
              (await modrinth.getProjectVersions(cur.projectId, cat)).filter((x) =>
                session.allowedTypes.includes(x.version_type),
              ),
              session.allowedTypes,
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
    session.state.updates = updates
    session.touch("updates")
  } catch {
    /* オフライン時は前回結果を維持 */
  }
  return Object.keys(session.state.updates).length
}
