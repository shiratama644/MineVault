import type { DepMap, ParsedMod } from "@shared/types"
import JSON5 from "json5"
import { z } from "zod"

const depMap = z.record(z.string(), z.unknown()).optional()

export const fabricModSchema = z.object({
  schemaVersion: z.number().optional(),
  id: z.string().min(1),
  version: z.string().min(1),
  name: z.string().optional(),
  description: z.string().optional(),
  environment: z.string().optional(),
  icon: z.union([z.string(), z.record(z.string(), z.string())]).optional(),
  authors: z.array(z.unknown()).optional(),
  license: z.union([z.string(), z.array(z.string())]).optional(),
  depends: depMap,
  recommends: depMap,
  suggests: depMap,
  breaks: depMap,
  conflicts: depMap,
  provides: z.array(z.string()).optional(),
  jars: z.array(z.object({ file: z.string() })).optional(),
})

export function normalizeDeps(m: Record<string, unknown> | undefined): DepMap {
  const out: DepMap = {}
  if (!m) return out
  for (const [k, v] of Object.entries(m)) {
    if (typeof v === "string") out[k] = [v]
    else if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === "string")
  }
  return out
}

function lenientParse(text: string): unknown {
  const t = text.replace(/^\uFEFF/, "")
  try {
    return JSON.parse(t)
  } catch {
    try {
      return JSON5.parse(t)
    } catch {
      // 文字列内の生改行など、仕様外だが実在する fabric.mod.json を救済する
      // eslint-disable-next-line no-control-regex
      return JSON5.parse(t.replace(/[\u0000-\u001f]+/g, " "))
    }
  }
}

export function parseFabricModJson(text: string): { mod: ParsedMod; jars: string[] } {
  const j = fabricModSchema.parse(lenientParse(text))
  let iconPath: string | undefined
  if (typeof j.icon === "string") iconPath = j.icon
  else if (j.icon) {
    const sizes = Object.keys(j.icon).sort((a, b) => Number(b) - Number(a))
    iconPath = j.icon[sizes[0]]
  }
  const mod: ParsedMod = {
    id: j.id,
    version: j.version,
    name: j.name,
    description: j.description,
    environment: j.environment,
    authors: j.authors
      ?.map((a) => (typeof a === "string" ? a : ((a as { name?: string })?.name ?? "")))
      .filter(Boolean),
    license: Array.isArray(j.license) ? j.license.join(", ") : j.license,
    depends: normalizeDeps(j.depends),
    recommends: normalizeDeps(j.recommends),
    suggests: normalizeDeps(j.suggests),
    breaks: normalizeDeps(j.breaks),
    conflicts: normalizeDeps(j.conflicts),
    provides: j.provides ?? [],
    nested: [],
    iconPath: iconPath?.replace(/^\.?\//, ""),
  }
  return { mod, jars: (j.jars ?? []).map((x) => x.file.replace(/^\.?\//, "")) }
}
