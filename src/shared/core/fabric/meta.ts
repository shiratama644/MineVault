import { cacheGet, cacheSet } from "@shared/infra/storage/db"
import { type LoaderVersion, MC_VERSION } from "@shared/types"
import { type InstanceVfs, isNotFound } from "@shared/types/vfs"
import { z } from "zod"

const META_URL = `https://meta.fabricmc.net/v2/versions/loader/${MC_VERSION}`
const schema = z.array(
  z.object({
    loader: z.object({
      version: z.string(),
      stable: z.boolean().default(false),
      build: z.number().optional(),
    }),
  }),
)

export interface LoaderList {
  versions: LoaderVersion[]
  source: "network" | "cache" | "none"
  fetchedAt?: number
}

/**
 * Fabric Meta API から 1.21.11 対応ローダー一覧を動的取得して idb にキャッシュする。
 * オフライン・API障害時はキャッシュ済み一覧へフォールバックする（バージョンのハードコードなし）。
 */
export async function fetchLoaderVersions(force = false): Promise<LoaderList> {
  const key = `fabric-meta:loader:${MC_VERSION}`
  const hit = await cacheGet<LoaderVersion[]>(key)
  if (hit?.fresh && !force) return { versions: hit.v, source: "cache", fetchedAt: hit.at }
  try {
    const res = await fetch(META_URL)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const versions = schema
      .parse(await res.json())
      .map((x) => ({ version: x.loader.version, stable: x.loader.stable, build: x.loader.build }))
    await cacheSet(key, versions, 12 * 60 * 60_000)
    return { versions, source: "network", fetchedAt: Date.now() }
  } catch {
    if (hit) return { versions: hit.v, source: "cache", fetchedAt: hit.at }
    return { versions: [], source: "none" }
  }
}

export interface LoaderDetection {
  loader?: string
  mc?: string
  evidence: string[]
}

const VERSION_ID = /fabric-loader-([0-9][\w.+-]*?)-(\d+\.\d+(?:\.\d+)?[\w.-]*)$/

async function readJson(vfs: InstanceVfs, path: string): Promise<any | null> {
  try {
    return JSON.parse(await vfs.readText(path))
  } catch {
    return null
  }
}

async function safeList(vfs: InstanceVfs, dir: string) {
  try {
    return await vfs.list(dir)
  } catch (e) {
    if (isNotFound(e)) return []
    return []
  }
}

/** versions/・libraries/・ランチャープロファイルJSON から現在の Fabric Loader / MC バージョンを自動検出する */
export async function detectLoader(vfs: InstanceVfs): Promise<LoaderDetection> {
  const out: LoaderDetection = { evidence: [] }
  const set = (loader: string | undefined, mc: string | undefined, why: string) => {
    if (loader && !out.loader) out.loader = loader
    if (mc && !out.mc) out.mc = mc
    if (loader || mc) out.evidence.push(why)
  }

  const profiles = await readJson(vfs, "launcher_profiles.json")
  if (profiles?.profiles) {
    const list = Object.values(
      profiles.profiles as Record<string, { lastVersionId?: string; lastUsed?: string }>,
    ).sort((a, b) => String(b.lastUsed ?? "").localeCompare(String(a.lastUsed ?? "")))
    for (const p of list) {
      const m = VERSION_ID.exec(p.lastVersionId ?? "")
      if (m) {
        set(m[1], m[2], `launcher_profiles.json (${p.lastVersionId})`)
        break
      }
    }
  }

  const mmc = await readJson(vfs, "mmc-pack.json")
  if (Array.isArray(mmc?.components)) {
    const comp = (uid: string) =>
      (mmc.components as { uid?: string; version?: string }[]).find((c) => c.uid === uid)?.version
    set(comp("net.fabricmc.fabric-loader"), comp("net.minecraft"), "mmc-pack.json")
    for (const bad of ["net.minecraftforge", "net.neoforged", "org.quiltmc.quilt-loader"])
      if (comp(bad)) out.evidence.push(`非Fabricローダー検出: ${bad}`)
  }

  for (const file of ["profile.json", "instance.json"]) {
    const j = await readJson(vfs, file)
    if (j && (j.loader === "fabric" || j.metadata?.loader === "fabric"))
      set(
        j.loader_version?.id ?? j.loader_version ?? j.metadata?.loader_version?.id,
        j.game_version ?? j.metadata?.game_version,
        file,
      )
  }

  const cf = await readJson(vfs, "minecraftinstance.json")
  const cfm = /^fabric-([0-9][\w.+-]*?)-(\d+\.\d+(?:\.\d+)?)$/.exec(cf?.baseModLoader?.name ?? "")
  if (cfm) set(cfm[1], cfm[2], "minecraftinstance.json")

  if (!out.loader) {
    for (const dir of await safeList(vfs, "versions")) {
      if (dir.kind !== "directory") continue
      const m = VERSION_ID.exec(dir.name)
      if (m) {
        set(m[1], m[2], `versions/${dir.name}`)
        continue
      }
      const j = await readJson(vfs, `versions/${dir.name}/${dir.name}.json`)
      const lib = (j?.libraries as { name?: string }[] | undefined)?.find((l) =>
        l.name?.startsWith("net.fabricmc:fabric-loader:"),
      )
      if (lib?.name)
        set(
          lib.name.split(":")[2],
          typeof j.inheritsFrom === "string" ? j.inheritsFrom : undefined,
          `versions/${dir.name}/${dir.name}.json`,
        )
    }
  }

  if (!out.loader) {
    const libs = (await safeList(vfs, "libraries/net/fabricmc/fabric-loader"))
      .filter((e) => e.kind === "directory")
      .map((e) => e.name)
    if (libs.length) {
      const { compareVersions } = await import("@shared/lib/deps/fabricVersion")
      set(
        libs.sort((a, b) => compareVersions(b, a))[0],
        undefined,
        "libraries/net/fabricmc/fabric-loader/",
      )
    }
  }
  return out
}
