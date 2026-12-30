import { downloadVerified, ManualDownloadError } from "@shared/core/modrinth/download"
import {
  type DryRunReport,
  type PlanItem,
  type PlanRoot,
  resolvePlan,
} from "@shared/core/modrinth/resolver"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import type { ApplyResult } from "@shared/core/session/types"
import { PathGuard } from "@shared/infra/security/path-guard"
import { runTask } from "@shared/infra/workers/pool"
import type { JarResult } from "@shared/infra/workers/tasks/analysis"
import { errMsg } from "@shared/lib/format"
import type { Diagnostic, LoaderMatrix } from "@shared/types"

/** 導入・更新のドライランと一括適用 */
/** 追加・一括更新前のドライラン（BFS 再帰解決） */
export function planInstall(
  session: InstanceSession,
  roots: PlanRoot[],
  signal?: AbortSignal,
): Promise<DryRunReport> {
  return resolvePlan(roots, session.installedRefs(), session.allowedTypes, signal)
}

export function planUpdates(session: InstanceSession, paths?: string[]): PlanRoot[] {
  return Object.entries(session.state.updates)
    .filter(([p]) => !paths || paths.includes(p))
    .map(([p, u]) => ({
      projectId: u.projectId,
      versionId: u.versionId,
      category: session.state.nodes[p]?.category ?? "mods",
      worldId: session.state.nodes[p]?.worldId,
      replacePath: p,
    }))
}

/**
 * ドライランの第2段: 導入予定 JAR を取得・解析し、ローカル依存エンジンで
 * 「適用後の状態」を仮想評価する（fabricloader 要求・breaks・conflicts・ローダー更新提案）。
 */
export async function simulatePlan(
  session: InstanceSession,
  items: PlanItem[],
): Promise<{ newIssues: Diagnostic[]; loaderAdvice: string | null }> {
  const before = new Set(session.state.diagnostics.map((d) => d.id))
  const mods = session.engineMods().filter((m) => !items.some((i) => i.replacePath === m.path))
  for (const it of items) {
    if (it.category !== "mods" || !it.selected) continue
    try {
      const dl = await downloadVerified([it.file.url], it.file.hashes, it.file.filename)
      try {
        const r = await runTask<JarResult>(
          "analysis",
          "jar:parse",
          { blob: dl.blob },
          { urgent: true },
        )
        if (r.mod)
          mods.push({
            path: `mods/${it.file.filename}`,
            fileName: it.file.filename,
            enabled: !it.replacePath?.endsWith(".disabled"),
            mod: r.mod,
          })
      } finally {
        await dl.dispose()
      }
    } catch {
      /* 取得不可のものは Modrinth メタのみで判断 */
    }
  }
  const res = await runTask<{ diagnostics: Diagnostic[]; matrix: LoaderMatrix }>(
    "analysis",
    "deps:diagnose",
    { input: session.engineInput(mods), loaders: session.state.loaderVersions },
    { urgent: true },
  )
  const newIssues = res.diagnostics.filter((d) => d.severity !== "info" && !before.has(d.id))
  let loaderAdvice: string | null = null
  const cur = session.state.record.loaderVersion
  if (cur && res.matrix.blockedByCurrent.length) {
    const b = res.matrix.blockedByCurrent[0]
    loaderAdvice = res.matrix.recommended
      ? `この変更には Fabric Loader ${b.requirement} が必要です（「${b.name}」の要求）。現在は ${cur} のため、対応する安定版 ${res.matrix.recommended} への更新を推奨します。`
      : `この変更後は、全MODを同時に満たす Fabric Loader が存在しません（「${b.name}」が ${b.requirement} を要求）。`
  }
  return { newIssues, loaderAdvice }
}

export async function applyPlan(
  session: InstanceSession,
  items: PlanItem[],
  label: string,
  onProgress?: (done: number, total: number, title: string) => void,
): Promise<ApplyResult> {
  const sel = items.filter((i) => i.selected)
  const result: ApplyResult = { ok: [], failed: [], manual: [] }
  const replace = sel.map((i) => i.replacePath).filter((p): p is string => !!p)
  if (replace.length)
    await session.snapshot(label, "bulk-update", replace, [
      ...new Set(replace.map((p) => PathGuard.dirname(p))),
    ])
  const group = `plan-${Date.now()}`
  let done = 0
  for (const it of sel) {
    onProgress?.(done, sel.length, it.title)
    try {
      await session.installVersion(
        { id: it.projectId, title: it.title, slug: it.slug, icon_url: it.iconUrl },
        it.version,
        it.file,
        it.category,
        { worldId: it.worldId, replacePath: it.replacePath, group },
      )
      result.ok.push(it.title)
    } catch (e) {
      if (e instanceof ManualDownloadError) result.manual.push(e.item)
      else result.failed.push({ title: it.title, error: errMsg(e) })
    }
    done++
  }
  onProgress?.(done, sel.length, "")
  return result
}
