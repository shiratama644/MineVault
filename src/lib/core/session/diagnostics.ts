import { countMcMismatch, type EngineInput, type EngineMod } from "@/lib/core/deps/engine"
import type { InstalledRef } from "@/lib/core/modrinth/resolver"
import { PathGuard } from "@/lib/security/path-guard"
import { runTask } from "@/lib/workers/pool"
import { type Diagnostic, type LoaderMatrix, MC_VERSION } from "@/types"
import type { InstanceSession } from "./InstanceSession"

/** 依存エンジンへの入力組み立てと診断結果の再計算 */
export function engineMods(s: InstanceSession): EngineMod[] {
  return Object.values(s.state.nodes)
    .filter((n) => n.category === "mods" && s.state.modMeta[n.path])
    .map((n) => ({
      path: n.path,
      fileName: n.name,
      enabled: !n.isDisabledMod,
      mod: s.state.modMeta[n.path],
    }))
}

export function engineInput(s: InstanceSession, mods = s.engineMods()): EngineInput {
  const r = s.state.record
  return {
    mods,
    loaderVersion: r.loaderVersion,
    javaVersion: r.javaVersion,
    mcVersion: MC_VERSION,
    overrides: s.depOverrides,
  }
}

export function installedRefs(s: InstanceSession): InstalledRef[] {
  return Object.values(s.state.nodes)
    .filter((n) => n.modrinth)
    .map((n) => ({ path: n.path, enabled: !n.isDisabledMod, binding: n.modrinth! }))
}

export async function recomputeDiagnostics(s: InstanceSession): Promise<void> {
  const mods = s.engineMods()
  let diagnostics: Diagnostic[] = []
  try {
    const res = await runTask<{ diagnostics: Diagnostic[]; matrix: LoaderMatrix }>(
      "analysis",
      "deps:diagnose",
      { input: s.engineInput(mods), loaders: s.state.loaderVersions },
      { urgent: true },
    )
    diagnostics = res.diagnostics
    s.state.matrix = res.matrix
  } catch {
    /* noop */
  }
  // Modrinth メタデータ側の常時診断（重複 projectId / 欠落 required / 有効な incompatible ペア）
  const refs = s.installedRefs().filter((r) => r.enabled && r.binding.category === "mods")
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
        !s.installedRefs().some((x) => x.binding.projectId === dep.project_id) &&
        !localMissing &&
        s.state.identifyState === "done"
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
  for (const [path, hint] of Object.entries(s.loaderHints)) {
    const n = s.state.nodes[path]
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
  s.state.diagnostics = diagnostics
  s.state.mcMismatch = countMcMismatch(mods, MC_VERSION)
  s.touch("diagnostics", "matrix", "mcMismatch")
}
