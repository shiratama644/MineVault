import { type MrVersion, modrinth } from "@shared/core/modrinth/api"
import type { PlanRoot } from "@shared/core/modrinth/resolver"
import type { ApplyResult, InstanceSession } from "@shared/core/session/InstanceSession"
import { PathGuard } from "@shared/infra/security/path-guard"
import { errMsg } from "@shared/lib/format"
import { CATEGORIES, CATEGORY_LOADERS, type ContentCategory, MC_VERSION } from "@shared/types"

export type MigrationGroup = "migratable" | "ok" | "unsupported" | "unknown"
export type MigrationChoice = "update" | "disable" | "delete" | "keep"

export interface MigrationItem {
  path: string
  name: string
  title: string
  category: ContentCategory
  group: MigrationGroup
  currentVersion?: string
  currentGameVersions?: string[]
  target?: MrVersion
  disabled: boolean
  remote: boolean
  choice: MigrationChoice
}

/**
 * 1.21.11 移行計画: 全対象ファイルを minecraft "1.21.11" ＋ Fabric 条件で
 * /v2/version_files/update へ一括照会し、移行可能 / 未対応 / Unknown に分類する。
 */
export async function buildMigrationPlan(
  s: InstanceSession,
  onStatus?: (msg: string) => void,
): Promise<MigrationItem[]> {
  onStatus?.("ファイルのハッシュ計算を優先実行しています…")
  s.boost("all")
  await s.queue.whenIdle("hash")
  onStatus?.("Modrinth と照合しています…")
  await s.identify()
  const nodes = Object.values(s.state.nodes).filter((n) => n.category)
  const items: MigrationItem[] = []
  for (const cat of CATEGORIES) {
    const list = nodes.filter((n) => n.category === cat)
    const hashed = list.filter((n) => n.fingerprint.sha512)
    onStatus?.(`${MC_VERSION} 対応版を照会しています（${cat}）…`)
    const res = hashed.length
      ? await modrinth.versionFilesUpdate(
          hashed.map((n) => n.fingerprint.sha512!),
          "sha512",
          CATEGORY_LOADERS[cat],
          [MC_VERSION],
        )
      : {}
    for (const n of list) {
      const b = n.modrinth
      const target = n.fingerprint.sha512 ? res[n.fingerprint.sha512] : undefined
      const supported =
        !!b?.gameVersions.includes(MC_VERSION) && (cat !== "mods" || b.loaders.includes("fabric"))
      let group: MigrationGroup
      if (b && supported) group = "ok"
      else if (target && target.id !== b?.versionId) group = "migratable"
      else if (target) group = "ok"
      else if (b) group = "unsupported"
      else group = "unknown"
      items.push({
        path: n.path,
        name: n.name,
        title: b?.title ?? s.state.modMeta[n.path]?.name ?? n.name,
        category: cat,
        group,
        currentVersion: b?.versionNumber ?? s.state.modMeta[n.path]?.version,
        currentGameVersions: b?.gameVersions,
        target: group === "migratable" ? target : undefined,
        disabled: n.isDisabledMod,
        remote: n.sourceType === "remote",
        choice:
          group === "migratable"
            ? "update"
            : group === "unsupported"
              ? n.isDisabledMod
                ? "keep"
                : "disable"
              : "keep",
      })
    }
  }
  return items
}

export interface MigrationResult extends ApplyResult {
  disabled: number
  deleted: number
}

export function migrationRoots(items: MigrationItem[], s: InstanceSession): PlanRoot[] {
  return items
    .filter((i) => i.group === "migratable" && i.choice === "update" && i.target)
    .map((i) => ({
      projectId: i.target!.project_id,
      versionId: i.target!.id,
      category: i.category,
      worldId: s.state.nodes[i.path]?.worldId,
      replacePath: i.path,
    }))
}

/** 移行の適用: 自動スナップショット → 一括アップデート（依存解決込み）→ 未対応 / Unknown の処置 */
export async function applyMigration(
  s: InstanceSession,
  items: MigrationItem[],
  onProgress?: (done: number, total: number, title: string) => void,
): Promise<MigrationResult> {
  const result: MigrationResult = { ok: [], failed: [], manual: [], disabled: 0, deleted: 0 }
  const touched = items.filter((i) => i.choice !== "keep" && !i.remote).map((i) => i.path)
  if (touched.length)
    await s.snapshot(`${MC_VERSION} 移行前`, "migration", touched, [
      ...new Set(touched.map((p) => PathGuard.dirname(p))),
    ])
  const roots = migrationRoots(items, s)
  if (roots.length) {
    const plan = await s.planInstall(roots)
    for (const u of plan.unresolved) result.failed.push({ title: u.title, error: u.reason })
    const r = await s.applyPlan(plan.items, `${MC_VERSION} 移行`, onProgress)
    result.ok.push(...r.ok)
    result.failed.push(...r.failed)
    result.manual.push(...r.manual)
  }
  for (const i of items) {
    if (i.group === "migratable" && i.choice === "update") continue
    try {
      if (!s.state.nodes[i.path]) continue
      if (i.choice === "disable" && !i.disabled) {
        await s.toggle(i.path)
        result.disabled++
      } else if (i.choice === "delete") {
        await s.exec({ type: "DELETE_FILE", path: i.path })
        result.deleted++
      }
    } catch (e) {
      result.failed.push({ title: i.title, error: errMsg(e) })
    }
  }
  await s.saveRecord({
    detectedMc: MC_VERSION,
    mrpack: s.state.record.mrpack ? { ...s.state.record.mrpack, sourceMc: MC_VERSION } : undefined,
  })
  return result
}
