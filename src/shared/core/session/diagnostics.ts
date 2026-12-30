import type { InstalledRef } from "@shared/core/modrinth/resolver"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { PathGuard } from "@shared/infra/security/path-guard"
import { runTask } from "@shared/infra/workers/pool"
import { countMcMismatch, type EngineInput, type EngineMod } from "@shared/lib/deps/engine"
import { type Diagnostic, type LoaderMatrix, MC_VERSION } from "@shared/types"

/** 依存エンジンへの入力組み立てと診断結果の再計算 */
export function engineMods(session: InstanceSession): EngineMod[] {
  return Object.values(session.state.nodes)
    .filter((n) => n.category === "mods" && session.state.modMeta[n.path])
    .map((n) => ({
      path: n.path,
      fileName: n.name,
      enabled: !n.isDisabledMod,
      mod: session.state.modMeta[n.path],
    }))
}

export function engineInput(session: InstanceSession, mods = session.engineMods()): EngineInput {
  const r = session.state.record
  return {
    mods,
    loaderVersion: r.loaderVersion,
    javaVersion: r.javaVersion,
    mcVersion: MC_VERSION,
    overrides: session.depOverrides,
  }
}

export function installedRefs(session: InstanceSession): InstalledRef[] {
  return Object.values(session.state.nodes)
    .filter((n) => n.modrinth)
    .map((n) => ({ path: n.path, enabled: !n.isDisabledMod, binding: n.modrinth! }))
}

export async function recomputeDiagnostics(session: InstanceSession): Promise<void> {
  const mods = session.engineMods()
  let diagnostics: Diagnostic[] = []
  try {
    const res = await runTask<{ diagnostics: Diagnostic[]; matrix: LoaderMatrix }>(
      "analysis",
      "deps:diagnose",
      { input: session.engineInput(mods), loaders: session.state.loaderVersions },
      { urgent: true },
    )
    diagnostics = res.diagnostics
    session.state.matrix = res.matrix
  } catch {
    /* noop */
  }
  // Modrinth メタデータ側の常時診断（重複 projectId / 欠落 required / 有効な incompatible ペア）
  const refs = session.installedRefs().filter((r) => r.enabled && r.binding.category === "mods")
  const byProject = new Map<string, InstalledRef[]>()
  for (const r of refs)
    byProject.set(r.binding.projectId, [...(byProject.get(r.binding.projectId) ?? []), r])
  const localDup = new Set(diagnostics.filter((d) => d.kind === "duplicate").map((d) => d.path))
  for (const [pid, list] of byProject) {
    if (list.length > 1 && !list.some((l) => localDup.has(l.path)))
      diagnostics.push({
        id: `dup-project|${pid}`,
        severity: "warning",
        kind: "duplicate",
        path: list[0].path,
        modName: list[0].binding.title,
        found: list.map((l) => PathGuard.basename(l.path)).join(" / "),
        message: `「${list[0].binding.title}」（同一 Modrinth プロジェクト）が ${list.length} 個重複して有効になっています`,
      })
  }
  const localMissing = diagnostics.some((d) => d.kind === "missing-required")
  for (const r of refs) {
    for (const dep of r.binding.dependencies) {
      if (!dep.project_id) continue
      if (dep.dependency_type === "incompatible" && byProject.has(dep.project_id)) {
        diagnostics.push({
          id: `incompat|${r.binding.projectId}|${dep.project_id}`,
          severity: "error",
          kind: "incompatible-pair",
          path: r.path,
          modName: r.binding.title,
          targetId: dep.project_id,
          message: `「${r.binding.title}」と「${byProject.get(dep.project_id)![0].binding.title}」は Modrinth 上で非互換（incompatible）と宣言されています`,
        })
      }
      if (
        dep.dependency_type === "required" &&
        !session.installedRefs().some((x) => x.binding.projectId === dep.project_id) &&
        !localMissing &&
        session.state.identifyState === "done"
      ) {
        diagnostics.push({
          id: `mr-missing|${r.binding.projectId}|${dep.project_id}`,
          severity: "warning",
          kind: "missing-required",
          path: r.path,
          modName: r.binding.title,
          targetId: dep.project_id,
          message: `「${r.binding.title}」が必須とする Modrinth プロジェクト（${dep.project_id}）が未導入の可能性があります`,
        })
      }
    }
  }
  for (const [path, hint] of Object.entries(session.loaderHints)) {
    const n = session.state.nodes[path]
    if (n && !n.isDisabledMod)
      diagnostics.push({
        id: `nonfabric|${path}`,
        severity: "error",
        kind: "non-fabric",
        path,
        modName: n.name,
        message: `「${n.name}」は ${hint} 向けMODです。本アプリ・本インスタンスは Fabric 専用のため非対応です`,
      })
  }
  session.state.diagnostics = diagnostics
  session.state.mcMismatch = countMcMismatch(mods, MC_VERSION)
  session.touch("diagnostics", "matrix", "mcMismatch")
}
