import { z } from "zod"

const env = z.enum(["required", "optional", "unsupported"])

/** modrinth.index.json の厳格スキーマ（formatVersion === 1 / game === "minecraft"） */
export const mrpackIndexSchema = z.object({
  formatVersion: z.literal(1),
  game: z.literal("minecraft"),
  versionId: z.string(),
  name: z.string(),
  summary: z.string().optional(),
  files: z.array(
    z.object({
      path: z.string().min(1),
      hashes: z.object({
        sha1: z.string().regex(/^[0-9a-fA-F]{40}$/),
        sha512: z.string().regex(/^[0-9a-fA-F]{128}$/),
      }),
      env: z.object({ client: env.optional(), server: env.optional() }).optional(),
      downloads: z.array(z.string().url()).min(1),
      fileSize: z.number().int().nonnegative().optional(),
    }),
  ),
  dependencies: z.record(z.string(), z.string()),
})

export type MrpackIndex = z.infer<typeof mrpackIndexSchema>

export const UNSUPPORTED_LOADERS = ["forge", "neoforge", "quilt-loader"] as const

export class MrpackFormatError extends Error {
  constructor(
    message: string,
    readonly issues: string[] = [],
  ) {
    super(message)
    this.name = "MrpackFormatError"
  }
}

export class NonFabricError extends Error {
  constructor(readonly loaders: string[]) {
    super(
      `この .mrpack は ${loaders.join(" / ")} 向けです。本アプリは Fabric 専用のため非対応です。`,
    )
    this.name = "NonFabricError"
  }
}

export function parseMrpackIndex(text: string): MrpackIndex {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    throw new MrpackFormatError(
      `modrinth.index.json を JSON として解釈できません: ${(e as Error).message}`,
    )
  }
  const res = mrpackIndexSchema.safeParse(raw)
  if (!res.success) {
    const issues = res.error.issues
      .slice(0, 12)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    throw new MrpackFormatError(
      'modrinth.index.json が仕様（formatVersion 1 / game "minecraft"）に適合しません',
      issues,
    )
  }
  const bad = UNSUPPORTED_LOADERS.filter((l) => l in res.data.dependencies)
  if (bad.length) throw new NonFabricError(bad)
  return res.data
}
