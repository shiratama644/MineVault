import { describePredicates, satisfiesAny } from "@shared/lib/deps/fabricVersion"
import type { DepMap, Diagnostic, ParsedMod } from "@shared/types"

export interface EngineMod {
  path: string
  fileName: string
  enabled: boolean
  mod: ParsedMod
}

/** config/fabric_loader_dependencies.json（Dependency Overrides, Loader 0.11.1+） */
export interface DependencyOverrides {
  version?: number
  overrides?: Record<string, Record<string, Record<string, unknown>>>
}

export interface EngineInput {
  mods: EngineMod[]
  loaderVersion: string | null
  javaVersion: number
  mcVersion: string
  overrides?: DependencyOverrides | null
}

const DEP_KEYS = ["depends", "recommends", "suggests", "conflicts", "breaks"] as const
export const LOADER_IDS = ["fabricloader", "fabric-loader"]

const norm = (v: unknown): string[] | null =>
  typeof v === "string"
    ? [v]
    : Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string")
      : null

export function applyOverrides(mod: ParsedMod, overrides?: DependencyOverrides | null): ParsedMod {
  const o = overrides?.overrides?.[mod.id]
  if (!o) return mod
  const out: ParsedMod = { ...mod }
  for (const key of DEP_KEYS) {
    let map: DepMap = { ...mod[key] }
    if (o[key]) {
      map = {}
      for (const [k, v] of Object.entries(o[key])) {
        const n = norm(v)
        if (n) map[k] = n
      }
    }
    for (const [k, v] of Object.entries(o[`+${key}`] ?? {})) {
      const n = norm(v)
      if (n) map[k] = n
    }
    for (const k of Object.keys(o[`-${key}`] ?? {})) delete map[k]
    out[key] = map
  }
  return out
}

interface Provider {
  version: string
  path: string | null
  owner: string
  nested: boolean
}

function collect(
  mod: ParsedMod,
  path: string,
  nested: boolean,
  into: Map<string, Provider[]>,
  all: { mod: ParsedMod; path: string; nested: boolean }[],
  overrides?: DependencyOverrides | null,
) {
  const m = applyOverrides(mod, overrides)
  all.push({ mod: m, path, nested })
  for (const id of [m.id, ...m.provides]) {
    const list = into.get(id) ?? []
    list.push({ version: m.version, path, owner: m.id, nested })
    into.set(id, list)
  }
  for (const n of m.nested) collect(n, path, true, into, all, overrides)
}

export function buildProviders(input: EngineInput) {
  const providers = new Map<string, Provider[]>()
  const all: { mod: ParsedMod; path: string; nested: boolean }[] = []
  providers.set("minecraft", [
    { version: input.mcVersion, path: null, owner: "minecraft", nested: false },
  ])
  providers.set("java", [
    { version: String(input.javaVersion), path: null, owner: "java", nested: false },
  ])
  if (input.loaderVersion)
    for (const id of LOADER_IDS)
      providers.set(id, [
        { version: input.loaderVersion, path: null, owner: "fabricloader", nested: false },
      ])
  for (const em of input.mods)
    if (em.enabled) collect(em.mod, em.path, false, providers, all, input.overrides)
  return { providers, all }
}

const label = (m: ParsedMod) => m.name ?? m.id
const targetLabel = (id: string) =>
  LOADER_IDS.includes(id)
    ? "Fabric Loader"
    : id === "minecraft"
      ? "Minecraft"
      : id === "java"
        ? "Java"
        : id

/** ローカル JAR 解析結果（fabric.mod.json）に基づく依存・互換性の厳密評価 */
export function diagnose(input: EngineInput): Diagnostic[] {
  const { providers, all } = buildProviders(input)
  const out: Diagnostic[] = []
  const seen = new Set<string>()
  const push = (d: Omit<Diagnostic, "id">) => {
    const id = `${d.kind}|${d.modId}|${d.targetId}|${d.path}`
    if (seen.has(id)) return
    seen.add(id)
    out.push({ ...d, id })
  }

  const top = new Map<string, EngineMod[]>()
  for (const em of input.mods) {
    if (!em.enabled) continue
    const l = top.get(em.mod.id) ?? []
    l.push(em)
    top.set(em.mod.id, l)
  }
  for (const [id, list] of top) {
    if (list.length > 1) {
      push({
        severity: "warning",
        kind: "duplicate",
        modId: id,
        modName: label(list[0].mod),
        path: list[0].path,
        targetId: id,
        found: list.map((x) => `${x.fileName} (${x.mod.version})`).join(" / "),
        message: `MOD「${label(list[0].mod)}」(${id}) が ${list.length} 個重複して有効になっています`,
      })
    }
  }

  for (const { mod, path, nested } of all) {
    for (const [id, preds] of Object.entries(mod.depends)) {
      const cands = providers.get(id)
      const isLoader = LOADER_IDS.includes(id)
      if (!cands?.length) {
        if (isLoader) continue // ローダー未指定（自動算出モード）ではマトリクス側で評価する
        push({
          severity: "error",
          kind: "missing-required",
          modId: mod.id,
          modName: label(mod),
          path,
          targetId: id,
          required: describePredicates(preds),
          message: `「${label(mod)}」に必要な前提MOD「${id}」(${describePredicates(preds)}) が導入されていません`,
        })
        continue
      }
      if (!cands.some((c) => satisfiesAny(c.version, preds))) {
        const found = cands.map((c) => c.version).join(", ")
        const kind = isLoader
          ? "loader-mismatch"
          : id === "minecraft"
            ? "mc-mismatch"
            : id === "java"
              ? "java-mismatch"
              : "version-mismatch"
        push({
          severity: "error",
          kind,
          modId: mod.id,
          modName: label(mod),
          path,
          targetId: id,
          required: describePredicates(preds),
          found,
          message: `「${label(mod)}」は ${targetLabel(id)} ${describePredicates(preds)} を要求していますが、現在は ${found} です`,
        })
      }
    }
    for (const [id, preds] of Object.entries(mod.breaks)) {
      const hit = providers.get(id)?.find((c) => satisfiesAny(c.version, preds) && c.path !== path)
      const builtin = providers
        .get(id)
        ?.find((c) => c.path === null && satisfiesAny(c.version, preds))
      const h = hit ?? builtin
      if (h)
        push({
          severity: "error",
          kind: "breaks",
          modId: mod.id,
          modName: label(mod),
          path,
          targetId: id,
          required: describePredicates(preds),
          found: h.version,
          message: `「${label(mod)}」は ${targetLabel(id)} ${h.version} と互換性がありません（breaks: ${describePredicates(preds)}）`,
        })
    }
    for (const [id, preds] of Object.entries(mod.conflicts)) {
      const h = providers.get(id)?.find((c) => satisfiesAny(c.version, preds) && c.path !== path)
      if (h)
        push({
          severity: "warning",
          kind: "conflicts",
          modId: mod.id,
          modName: label(mod),
          path,
          targetId: id,
          required: describePredicates(preds),
          found: h.version,
          message: `「${label(mod)}」は ${targetLabel(id)} ${h.version} と競合する可能性があります（conflicts）`,
        })
    }
    if (!nested) {
      for (const [id, preds] of Object.entries(mod.recommends)) {
        const cands = providers.get(id)
        if (!cands?.length || !cands.some((c) => satisfiesAny(c.version, preds))) {
          push({
            severity: "info",
            kind: "missing-recommended",
            modId: mod.id,
            modName: label(mod),
            path,
            targetId: id,
            required: describePredicates(preds),
            message: `「${label(mod)}」は「${id}」(${describePredicates(preds)}) の導入を推奨しています`,
          })
        }
      }
    }
  }
  const order = { error: 0, warning: 1, info: 2 }
  return out.sort((a, b) => order[a.severity] - order[b.severity])
}

/** 無効化・削除時の逆依存: target が提供する ID に依存し、他に供給元がない有効 MOD を列挙する */
export function reverseDependents(
  input: EngineInput,
  targetPath: string,
): { path: string; modId: string; name: string; via: string }[] {
  const target = input.mods.find((m) => m.path === targetPath)
  if (!target) return []
  const without = buildProviders({
    ...input,
    mods: input.mods.filter((m) => m.path !== targetPath),
  })
  const ids = new Set<string>()
  const gather = (m: ParsedMod) => {
    ids.add(m.id)
    m.provides.forEach((p) => ids.add(p))
    m.nested.forEach(gather)
  }
  gather(target.mod)
  const out: { path: string; modId: string; name: string; via: string }[] = []
  for (const { mod, path, nested } of without.all) {
    if (nested) continue
    for (const [id, preds] of Object.entries(mod.depends)) {
      if (!ids.has(id)) continue
      const still = without.providers.get(id)?.some((c) => satisfiesAny(c.version, preds))
      if (!still) out.push({ path, modId: mod.id, name: label(mod), via: id })
    }
  }
  return out
}

/** 既存MOD群から 1.21.11 以外を対象にしている疑いのある MOD を数える（移行ウィザード起動判定） */
export function countMcMismatch(mods: EngineMod[], mcVersion: string): number {
  let n = 0
  for (const m of mods) {
    const preds = m.mod.depends.minecraft
    if (m.enabled && preds && !satisfiesAny(mcVersion, preds)) n++
  }
  return n
}
