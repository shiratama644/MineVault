import { ZipArchiveVfs } from "@shared/infra/adapters/ZipArchiveVfs"
import type { HandlerMap } from "@shared/infra/workers/protocol"
import { diagnose, type EngineInput } from "@shared/lib/deps/engine"
import { computeLoaderMatrix } from "@shared/lib/deps/loaderMatrix"
import { parseFabricModJson } from "@shared/lib/parsers/fabricModJson"
import type { LoaderVersion, PackMeta, ParsedMod, ServerEntry } from "@shared/types"
import { gunzipSync } from "fflate"
import { Int8, Int32, read, write } from "nbtify"

const ICON_LIMIT = 384 * 1024

export interface JarResult {
  mod: ParsedMod | null
  icon?: Uint8Array
  loaderHint?: "forge" | "neoforge" | "quilt"
  error?: string
}

/** fabric.mod.json と Jar-in-Jar（jars フィールド）を再帰抽出する */
async function parseJar(blob: Blob, depth: number): Promise<JarResult> {
  const zip = new ZipArchiveVfs("jar", blob)
  try {
    if (!(await zip.exists("fabric.mod.json"))) {
      const hint = (await zip.exists("META-INF/neoforge.mods.toml"))
        ? "neoforge"
        : (await zip.exists("META-INF/mods.toml"))
          ? "forge"
          : (await zip.exists("quilt.mod.json"))
            ? "quilt"
            : undefined
      return { mod: null, loaderHint: hint }
    }
    const parsed = parseFabricModJson(await zip.readText("fabric.mod.json"))
    const mod = parsed.mod
    if (depth < 6) {
      for (const file of parsed.jars) {
        try {
          const nested = await parseJar(
            new Blob([(await zip.readBytes(file)) as BlobPart]),
            depth + 1,
          )
          if (nested.mod) mod.nested.push(nested.mod)
        } catch {
          /* 壊れたネストJARは無視 */
        }
      }
    }
    let icon: Uint8Array | undefined
    if (depth === 0 && mod.iconPath && (await zip.exists(mod.iconPath))) {
      const st = await zip.stat(mod.iconPath)
      if (st.size <= ICON_LIMIT) icon = await zip.readBytes(mod.iconPath)
    }
    return { mod, icon }
  } catch (e) {
    return { mod: null, error: (e as Error).message }
  } finally {
    await zip.close()
  }
}

function flattenText(v: unknown): string {
  if (typeof v === "string") return v
  if (Array.isArray(v)) return v.map(flattenText).join("")
  if (v && typeof v === "object") {
    const o = v as { text?: unknown; translate?: unknown; extra?: unknown }
    return `${flattenText(o.text ?? o.translate ?? "")}${flattenText(o.extra ?? "")}`
  }
  return ""
}

export function parsePackMcmeta(text: string): PackMeta {
  try {
    const j = JSON.parse(text) as { pack?: { description?: unknown; pack_format?: number } }
    return {
      description: flattenText(j.pack?.description).replace(/§./g, "").trim() || undefined,
      packFormat: typeof j.pack?.pack_format === "number" ? j.pack.pack_format : undefined,
    }
  } catch {
    return {}
  }
}

const num = (v: unknown): number =>
  typeof v === "bigint"
    ? Number(v)
    : Number((v as { valueOf?: () => unknown } | null)?.valueOf?.() ?? v ?? 0)
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined)

const LOG_RE = /\[(?:[^\]\n]*\/)?(FATAL|ERROR|WARN|INFO|DEBUG|TRACE)\]/

export const handlers: HandlerMap = {
  "jar:parse": async (p: { blob: Blob }) => parseJar(p.blob, 0),

  "pack:parse": async (p: { blob: Blob }) => {
    const zip = new ZipArchiveVfs("pack", p.blob)
    try {
      let pack: PackMeta = {}
      if (await zip.exists("pack.mcmeta")) pack = parsePackMcmeta(await zip.readText("pack.mcmeta"))
      let icon: Uint8Array | undefined
      if (await zip.exists("pack.png")) {
        const st = await zip.stat("pack.png")
        if (st.size <= ICON_LIMIT) icon = await zip.readBytes("pack.png")
        pack.hasIcon = true
      }
      return { pack, icon }
    } catch (e) {
      return { pack: {}, error: (e as Error).message }
    } finally {
      await zip.close()
    }
  },

  "nbt:level": async (p: { bytes: Uint8Array }) => {
    const nbt = await read(p.bytes)
    const d = ((nbt.data as Record<string, unknown>).Data ?? {}) as Record<string, any>
    const packs = (d.DataPacks ?? {}) as { Enabled?: unknown[]; Disabled?: unknown[] }
    const seed = d.WorldGenSettings?.seed ?? d.RandomSeed
    return {
      name: str(d.LevelName) ?? "",
      gameType: num(d.GameType),
      hardcore: !!num(d.hardcore),
      lastPlayed: num(d.LastPlayed),
      versionName: str(d.Version?.Name),
      dataVersion: d.DataVersion !== undefined ? num(d.DataVersion) : undefined,
      difficulty: d.Difficulty !== undefined ? num(d.Difficulty) : undefined,
      allowCommands: d.allowCommands !== undefined ? !!num(d.allowCommands) : undefined,
      seed: seed !== undefined ? String(typeof seed === "bigint" ? seed : num(seed)) : undefined,
      enabledPacks: (packs.Enabled ?? []).filter((x): x is string => typeof x === "string"),
      disabledPacks: (packs.Disabled ?? []).filter((x): x is string => typeof x === "string"),
    }
  },

  "nbt:level:encode": async (p: {
    name: string
    gameType: number
    lastPlayed: number
    versionName: string
    dataVersion: number
    seed: string
  }) =>
    write(
      {
        Data: {
          LevelName: p.name,
          GameType: new Int32(p.gameType),
          LastPlayed: BigInt(p.lastPlayed),
          DataVersion: new Int32(p.dataVersion),
          Version: { Name: p.versionName, Id: new Int32(p.dataVersion), Snapshot: false },
          hardcore: false,
          allowCommands: true,
          Difficulty: new Int8(2),
          DataPacks: { Enabled: ["vanilla", "fabric"], Disabled: [] as string[] },
          WorldGenSettings: { seed: BigInt(p.seed) },
        },
      },
      { rootName: "", endian: "big", compression: "gzip" },
    ),

  "nbt:servers:read": async (p: { bytes: Uint8Array }): Promise<ServerEntry[]> => {
    const nbt = await read(p.bytes)
    const list = (nbt.data as { servers?: Record<string, unknown>[] }).servers ?? []
    return list.map((s, i) => ({
      key: `s${i}`,
      origIndex: i,
      name: str(s.name) ?? "",
      ip: str(s.ip) ?? "",
      icon: str(s.icon),
      acceptTextures: s.acceptTextures === undefined ? null : !!num(s.acceptTextures),
      hidden: !!num(s.hidden),
    }))
  },

  "nbt:servers:write": async (p: { original: Uint8Array | null; entries: ServerEntry[] }) => {
    const root = (p.original ? ((await read(p.original)).data as Record<string, unknown>) : {}) as {
      servers?: Record<string, unknown>[]
    } & Record<string, unknown>
    const orig = Array.isArray(root.servers) ? root.servers : []
    const servers = p.entries.map((e) => {
      const o: Record<string, unknown> =
        e.origIndex !== undefined && orig[e.origIndex] ? { ...orig[e.origIndex] } : {}
      o.name = e.name
      o.ip = e.ip
      if (e.icon) o.icon = e.icon
      else delete o.icon
      if (e.acceptTextures === null || e.acceptTextures === undefined) delete o.acceptTextures
      else o.acceptTextures = new Int8(e.acceptTextures ? 1 : 0)
      if (e.hidden) o.hidden = new Int8(1)
      else delete o.hidden
      return o
    })
    return write({ ...root, servers } as never, { rootName: "", endian: "big", compression: null })
  },

  /** .log.gz は DecompressionStream('gzip') を第一選択、非対応時のみ fflate へフォールバック */
  "log:read": async (p: { blob: Blob; gz: boolean }) => {
    let text: string
    if (p.gz) {
      try {
        if (typeof DecompressionStream === "undefined") throw new Error("unsupported")
        text = await new Response(
          p.blob
            .stream()
            .pipeThrough(
              new DecompressionStream("gzip") as unknown as ReadableWritablePair<
                Uint8Array,
                Uint8Array
              >,
            ),
        ).text()
      } catch {
        text = new TextDecoder().decode(gunzipSync(new Uint8Array(await p.blob.arrayBuffer())))
      }
    } else text = await p.blob.text()
    const lines = text.split(/\r?\n/)
    if (lines.length && lines[lines.length - 1] === "") lines.pop()
    const levels = new Uint8Array(lines.length)
    let prev = 0
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      const m = LOG_RE.exec(l)
      if (m)
        prev =
          m[1] === "WARN" ? 1 : m[1] === "ERROR" || m[1] === "FATAL" ? 2 : m[1] === "INFO" ? 0 : 3
      else if (/^\s|^Caused by|^\tat /.test(l)) {
        /* 継続行は直前のレベルを引き継ぐ */
      } else if (/Exception|Error:|---- Minecraft Crash Report ----/.test(l)) prev = 2
      else if (!/^\s*$/.test(l) && prev === 3) prev = 0
      levels[i] = prev
    }
    return { lines, levels }
  },

  "deps:diagnose": async (p: { input: EngineInput; loaders: LoaderVersion[] }) => {
    const matrix = computeLoaderMatrix(p.input, p.loaders)
    const effective = p.input.loaderVersion ?? matrix.recommended
    return { diagnostics: diagnose({ ...p.input, loaderVersion: effective }), matrix }
  },
}
