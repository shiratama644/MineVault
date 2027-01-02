import {
  bestVersion,
  categoryOfProjectType,
  type MrFile,
  type MrProject,
  type MrVersion,
  modrinth,
  pickFile,
} from "@shared/core/modrinth/api"
import {
  type ContentCategory,
  MC_VERSION,
  type ModrinthBinding,
  type VersionType,
} from "@shared/types"

export interface InstalledRef {
  path: string
  enabled: boolean
  binding: ModrinthBinding
}

export interface PlanRoot {
  projectId: string
  versionId?: string
  category: ContentCategory
  worldId?: string
  replacePath?: string
}

export interface PlanItem {
  projectId: string
  title: string
  slug: string
  iconUrl?: string | null
  category: ContentCategory
  worldId?: string
  version: MrVersion
  file: MrFile
  action: "install" | "update"
  reason: "requested" | "dependency"
  replacePath?: string
  requiredBy: string[]
  selected: boolean
}

export interface DryRunReport {
  items: PlanItem[]
  /** 必須依存だが 1.21.11 + Fabric 対応版が無い / 取得できない */
  unresolved: { projectId: string; title: string; requiredBy: string; reason: string }[]
  /** 無効化中のため有効化が必要な必須依存 */
  needEnable: { path: string; title: string; requiredBy: string }[]
  /** 導入済み（有効）または同時導入予定の incompatible ペア */
  incompatible: { title: string; with: string }[]
  optional: { projectId: string; title: string; requiredBy: string }[]
  embedded: { title: string; requiredBy: string }[]
  versionNotes: string[]
}

const supports = (v: MrVersion, category: ContentCategory) =>
  v.game_versions.includes(MC_VERSION) && (category !== "mods" || v.loaders.includes("fabric"))

/**
 * Modrinth メタデータの dependencies（required / optional / incompatible / embedded）を
 * 循環参照ガード付き BFS で再帰照合し、ドライラン結果を返す。
 */
export async function resolvePlan(
  roots: PlanRoot[],
  installed: InstalledRef[],
  allowed: VersionType[],
  signal?: AbortSignal,
): Promise<DryRunReport> {
  const report: DryRunReport = {
    items: [],
    unresolved: [],
    needEnable: [],
    incompatible: [],
    optional: [],
    embedded: [],
    versionNotes: [],
  }
  const byProject = new Map(installed.map((i) => [i.binding.projectId, i]))
  const visited = new Set<string>()
  const titles = new Map<string, MrProject>()
  const title = (id: string) => titles.get(id)?.title ?? byProject.get(id)?.binding.title ?? id

  const fetchProjects = async (ids: string[]) => {
    const need = ids.filter((id) => !titles.has(id))
    if (!need.length) return
    try {
      const got = await modrinth.getProjects(need, signal)
      for (const [id, p] of Object.entries(got)) titles.set(id, p)
    } catch {
      /* タイトル取得失敗は ID 表示で継続 */
    }
  }

  interface QItem extends PlanRoot {
    reason: "requested" | "dependency"
    requiredBy?: string
  }
  const queue: QItem[] = roots.map((r) => ({ ...r, reason: "requested" }))
  const deferred: {
    type: "optional" | "incompatible" | "embedded"
    projectId: string
    by: string
  }[] = []

  while (queue.length) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError")
    const q = queue.shift()!
    if (visited.has(q.projectId)) {
      const ex = report.items.find((i) => i.projectId === q.projectId)
      if (ex && q.requiredBy && !ex.requiredBy.includes(q.requiredBy))
        ex.requiredBy.push(q.requiredBy)
      continue
    }
    visited.add(q.projectId)
    await fetchProjects([q.projectId])
    const project = titles.get(q.projectId)
    const category =
      q.reason === "dependency" && project
        ? categoryOfProjectType(project.project_type)
        : q.category

    let version: MrVersion | undefined
    try {
      if (q.versionId) {
        const v = await modrinth.getVersion(q.versionId, signal)
        if (q.reason === "requested" || supports(v, category)) version = v
        else
          report.versionNotes.push(
            `「${title(q.projectId)}」の指定バージョン ${v.version_number} は ${MC_VERSION} 非対応のため、対応する最新版を選択しました`,
          )
      }
      if (!version)
        version = bestVersion(
          await modrinth.getProjectVersions(q.projectId, category, { signal }),
          allowed,
        )
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e
    }
    const file = version ? pickFile(version) : undefined
    if (!version || !file) {
      report.unresolved.push({
        projectId: q.projectId,
        title: title(q.projectId),
        requiredBy: q.requiredBy ?? "",
        reason: `Minecraft ${MC_VERSION}${category === "mods" ? "（Fabric）" : ""} 対応版が公開されていません`,
      })
      continue
    }
    if (q.reason === "requested" && !supports(version, category))
      report.versionNotes.push(
        `「${title(q.projectId)}」${version.version_number} は ${MC_VERSION}${category === "mods" ? " / Fabric" : ""} を対応バージョンに含んでいません`,
      )

    const existing = q.replacePath
      ? installed.find((i) => i.path === q.replacePath)
      : byProject.get(q.projectId)
    const sameScope =
      existing &&
      (category !== "datapacks" || !q.worldId || existing.path.startsWith(`saves/${q.worldId}/`))
    report.items.push({
      projectId: q.projectId,
      title: title(q.projectId),
      slug: project?.slug ?? q.projectId,
      iconUrl: project?.icon_url,
      category,
      worldId: q.worldId,
      version,
      file,
      action: sameScope ? "update" : "install",
      reason: q.reason,
      replacePath: sameScope ? existing!.path : undefined,
      requiredBy: q.requiredBy ? [q.requiredBy] : [],
      selected: true,
    })

    const depIds: string[] = []
    const deps: { projectId: string; versionId: string | null; type: string }[] = []
    for (const d of version.dependencies) {
      let pid = d.project_id
      if (!pid && d.version_id) {
        try {
          pid = (await modrinth.getVersion(d.version_id, signal)).project_id
        } catch {
          pid = null
        }
      }
      if (!pid) continue
      deps.push({ projectId: pid, versionId: d.version_id, type: d.dependency_type })
      depIds.push(pid)
    }
    await fetchProjects(depIds)
    for (const d of deps) {
      const by = title(q.projectId)
      if (d.type === "required") {
        const inst = byProject.get(d.projectId)
        if (inst?.enabled) continue
        if (inst && !inst.enabled) {
          report.needEnable.push({ path: inst.path, title: inst.binding.title, requiredBy: by })
          continue
        }
        queue.push({
          projectId: d.projectId,
          versionId: d.versionId ?? undefined,
          category: "mods",
          worldId: undefined,
          reason: "dependency",
          requiredBy: by,
        })
      } else if (d.type === "optional" || d.type === "incompatible" || d.type === "embedded")
        deferred.push({ type: d.type, projectId: d.projectId, by })
    }
  }

  const planned = new Set(report.items.map((i) => i.projectId))
  for (const d of deferred) {
    if (d.type === "optional") {
      if (
        !byProject.has(d.projectId) &&
        !planned.has(d.projectId) &&
        !report.optional.some((o) => o.projectId === d.projectId)
      )
        report.optional.push({
          projectId: d.projectId,
          title: title(d.projectId),
          requiredBy: d.by,
        })
    } else if (d.type === "incompatible") {
      if (byProject.get(d.projectId)?.enabled || planned.has(d.projectId))
        report.incompatible.push({ title: d.by, with: title(d.projectId) })
    } else report.embedded.push({ title: title(d.projectId), requiredBy: d.by })
  }
  // 既存の導入済み側が、今回導入するものを incompatible 指定しているケース
  for (const inst of installed) {
    if (!inst.enabled) continue
    for (const dep of inst.binding.dependencies) {
      if (
        dep.dependency_type === "incompatible" &&
        dep.project_id &&
        planned.has(dep.project_id) &&
        !byProject.has(dep.project_id)
      )
        report.incompatible.push({ title: inst.binding.title, with: title(dep.project_id) })
    }
  }
  return report
}

/** Modrinth メタデータ上の逆依存（target を required としている導入済み・有効プロジェクト） */
export function modrinthDependents(
  targetProjectId: string,
  installed: InstalledRef[],
): InstalledRef[] {
  return installed.filter(
    (i) =>
      i.enabled &&
      i.binding.projectId !== targetProjectId &&
      i.binding.dependencies.some(
        (d) => d.dependency_type === "required" && d.project_id === targetProjectId,
      ),
  )
}
