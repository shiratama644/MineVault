import { applyOverrides, type EngineInput, LOADER_IDS } from "@shared/lib/deps/engine"
import { compareVersions, describePredicates, satisfiesAny } from "@shared/lib/deps/fabricVersion"
import type { LoaderConstraint, LoaderMatrix, LoaderVersion } from "@shared/types"

/**
 * Fabric Loader 互換マトリクス。
 * 1.21.11 対応の全ローダー（Fabric Meta API 由来）× 全有効MOD の
 * depends.fabricloader / breaks.fabricloader を一括評価する。
 */
export function computeLoaderMatrix(input: EngineInput, loaders: LoaderVersion[]): LoaderMatrix {
  const versions = [...loaders].sort((a, b) => compareVersions(b.version, a.version))
  const constraints: (LoaderConstraint & { ok: boolean[] })[] = []

  for (const em of input.mods) {
    if (!em.enabled) continue
    const stack = [em.mod]
    while (stack.length) {
      const m = applyOverrides(stack.pop()!, input.overrides)
      stack.push(...m.nested)
      const depends = LOADER_IDS.flatMap((id) => (m.depends[id] ? [m.depends[id]] : []))
      const breaks = LOADER_IDS.flatMap((id) => (m.breaks[id] ? [m.breaks[id]] : []))
      if (!depends.length && !breaks.length) continue
      const okFor = (v: string) =>
        depends.every((p) => satisfiesAny(v, p)) && !breaks.some((p) => satisfiesAny(v, p))
      const ok = versions.map((v) => okFor(v.version))
      constraints.push({
        path: em.path,
        modId: m.id,
        name: m.name ?? m.id,
        depends: depends.map(describePredicates),
        breaks: breaks.map(describePredicates),
        okCount: ok.filter(Boolean).length,
        ok,
      })
    }
  }

  const compatible = versions
    .filter((_, i) => constraints.every((c) => c.ok[i]))
    .map((v) => v.version)
  const stableSet = new Set(versions.filter((v) => v.stable).map((v) => v.version))
  const recommended = compatible.find((v) => stableSet.has(v)) ?? compatible[0] ?? null
  const minRequired = compatible.length ? compatible[compatible.length - 1] : null

  const req = (c: LoaderConstraint) =>
    [
      c.depends.length ? `depends ${c.depends.join(" かつ ")}` : "",
      c.breaks.length ? `breaks ${c.breaks.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(" / ")

  const blockedByCurrent: LoaderMatrix["blockedByCurrent"] = []
  if (input.loaderVersion) {
    const cur = input.loaderVersion
    for (const em of input.mods) {
      if (!em.enabled) continue
      const stack = [em.mod]
      while (stack.length) {
        const m = applyOverrides(stack.pop()!, input.overrides)
        stack.push(...m.nested)
        for (const id of LOADER_IDS) {
          if (m.depends[id] && !satisfiesAny(cur, m.depends[id]))
            blockedByCurrent.push({
              path: em.path,
              modId: m.id,
              name: m.name ?? m.id,
              requirement: describePredicates(m.depends[id]),
              kind: "depends",
            })
          if (m.breaks[id] && satisfiesAny(cur, m.breaks[id]))
            blockedByCurrent.push({
              path: em.path,
              modId: m.id,
              name: m.name ?? m.id,
              requirement: describePredicates(m.breaks[id]),
              kind: "breaks",
            })
        }
      }
    }
  }

  const contradictions: LoaderMatrix["contradictions"] = []
  if (versions.length && !compatible.length) {
    for (const c of constraints) {
      if (c.okCount === 0)
        contradictions.push({
          a: c.name,
          aReq: req(c),
          message: `「${c.name}」の要求（${req(c)}）を満たす 1.21.11 対応 Fabric Loader が存在しません`,
        })
    }
    const live = constraints.filter((c) => c.okCount > 0)
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i]
        const b = live[j]
        if (!a.ok.some((x, k) => x && b.ok[k])) {
          contradictions.push({
            a: a.name,
            aReq: req(a),
            b: b.name,
            bReq: req(b),
            message: `「${a.name}」（${req(a)}）と「${b.name}」（${req(b)}）は、どの Fabric Loader でも同時に成立しません`,
          })
        }
      }
    }
    if (!contradictions.length)
      contradictions.push({
        a: "複数MOD",
        aReq: "",
        message:
          "3 つ以上のMODの要求が組み合わさり、全MODを同時に満たす Fabric Loader が存在しません",
      })
  }

  return {
    loaderVersions: versions,
    current: input.loaderVersion,
    compatible,
    minRequired,
    recommended,
    blockedByCurrent,
    constraints: constraints.map(({ ok: _ok, ...c }) => c),
    contradictions,
  }
}
