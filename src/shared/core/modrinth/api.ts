import { type CacheEntry, cacheGet, cacheSet, storage } from "@shared/infra/storage/db"
import {
  CATEGORY_LOADERS,
  type ContentCategory,
  MC_VERSION,
  type ModrinthBinding,
  PROJECT_TYPE,
  type UpdateInfo,
  type VersionType,
} from "@shared/types"
import { z } from "zod"

const API = "https://api.modrinth.com/v2"
const MIN = 60_000
export const TTL = {
  project: 60 * MIN,
  versions: 20 * MIN,
  tags: 24 * 60 * MIN,
  hashHit: 6 * 60 * MIN,
  hashMiss: 30 * MIN,
}

const fileSchema = z.object({
  hashes: z.object({ sha1: z.string(), sha512: z.string() }),
  url: z.string(),
  filename: z.string(),
  primary: z.boolean().default(false),
  size: z.number().default(0),
})
const dependencySchema = z.object({
  version_id: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  project_id: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  file_name: z.string().nullish(),
  dependency_type: z.enum(["required", "optional", "incompatible", "embedded"]),
})
export const versionSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  name: z.string().default(""),
  version_number: z.string(),
  changelog: z.string().nullish(),
  dependencies: z.array(dependencySchema).default([]),
  game_versions: z.array(z.string()).default([]),
  version_type: z.enum(["release", "beta", "alpha"]),
  loaders: z.array(z.string()).default([]),
  date_published: z.string(),
  downloads: z.number().default(0),
  files: z.array(fileSchema).default([]),
})
export type MrVersion = z.infer<typeof versionSchema>
export type MrFile = z.infer<typeof fileSchema>

const hitSchema = z.object({
  project_id: z.string(),
  project_type: z.string(),
  slug: z.string(),
  author: z.string().default(""),
  title: z.string(),
  description: z.string().default(""),
  categories: z.array(z.string()).default([]),
  display_categories: z.array(z.string()).default([]),
  versions: z.array(z.string()).default([]),
  downloads: z.number().default(0),
  follows: z.number().default(0),
  icon_url: z.string().nullish(),
  date_modified: z.string().nullish(),
  license: z.string().nullish(),
  environment: z.array(z.string()).default([]),
})
export type MrHit = z.infer<typeof hitSchema>
const searchSchema = z.object({
  hits: z.array(hitSchema),
  offset: z.number(),
  limit: z.number(),
  total_hits: z.number(),
})
export type MrSearchResult = z.infer<typeof searchSchema>

const projectSchema = z.object({
  id: z.string(),
  slug: z.string(),
  project_type: z.string(),
  title: z.string(),
  description: z.string().default(""),
  body: z.string().default(""),
  categories: z.array(z.string()).default([]),
  additional_categories: z.array(z.string()).default([]),
  loaders: z.array(z.string()).default([]),
  game_versions: z.array(z.string()).default([]),
  icon_url: z.string().nullish(),
  downloads: z.number().default(0),
  followers: z.number().default(0),
  license: z
    .object({ id: z.string(), name: z.string().nullish(), url: z.string().nullish() })
    .nullish(),
  source_url: z.string().nullish(),
  wiki_url: z.string().nullish(),
  issues_url: z.string().nullish(),
  discord_url: z.string().nullish(),
  team: z.string().nullish(),
  updated: z.string().nullish(),
  published: z.string().nullish(),
  gallery: z
    .array(
      z.object({
        url: z.string(),
        raw_url: z.string().nullish(),
        featured: z.boolean().default(false),
        title: z.string().nullish(),
        description: z.string().nullish(),
        ordering: z.number().default(0),
      }),
    )
    .default([]),
})
export type MrProject = z.infer<typeof projectSchema>

const categorySchema = z.object({
  icon: z.string().default(""),
  name: z.string(),
  project_type: z.string(),
  header: z.string(),
})
export type MrCategory = z.infer<typeof categorySchema>

export class ModrinthError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly offline = false,
  ) {
    super(message)
    this.name = "ModrinthError"
  }
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener("abort", () => {
      clearTimeout(t)
      reject(new DOMException("Aborted", "AbortError"))
    })
  })

/** レート制限（300 req/min）に配慮した並列数制限＋スライディングウィンドウ */
const limiter = {
  active: 0,
  waiters: [] as (() => void)[],
  stamps: [] as number[],
  async acquire() {
    while (this.active >= 4) await new Promise<void>((r) => this.waiters.push(r))
    this.active++
    for (;;) {
      const now = Date.now()
      this.stamps = this.stamps.filter((t) => now - t < MIN)
      if (this.stamps.length < 240) break
      await sleep(MIN - (now - this.stamps[0]) + 50)
    }
    this.stamps.push(Date.now())
  },
  release() {
    this.active--
    this.waiters.shift()?.()
  },
}

/** 指数バックオフ（ジッター付き）リトライ付きリクエスト */
async function request(
  path: string,
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    await limiter.acquire()
    let res: Response | null = null
    try {
      res = await fetch(API + path, {
        method: init.method ?? "GET",
        headers: init.body ? { "Content-Type": "application/json" } : undefined,
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: init.signal,
      })
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e
    } finally {
      limiter.release()
    }
    if (res?.ok) return res.json()
    if (res?.status === 404) throw new ModrinthError("Modrinth に該当データが見つかりません", 404)
    const retryable = !res || res.status === 429 || res.status >= 500
    if (!retryable || attempt >= 3) {
      if (!res)
        throw new ModrinthError(
          "Modrinth に接続できません（オフライン、または通信エラー）",
          undefined,
          true,
        )
      throw new ModrinthError(
        res.status === 429
          ? "Modrinth のレート制限に達しました。しばらく待ってから再試行してください"
          : `Modrinth API エラー（HTTP ${res.status}）`,
        res.status,
      )
    }
    const retryAfter = Number(res?.headers.get("retry-after") ?? 0)
    const base = res?.status === 429 ? 2500 : 600
    await sleep(
      (retryAfter > 0 ? retryAfter * 1000 : Math.min(10_000, base * 2 ** attempt)) +
        Math.random() * 500,
      init.signal,
    )
  }
}

const inflight = new Map<string, Promise<unknown>>()
async function cached<T>(key: string, ttl: number, fetcher: () => Promise<T>): Promise<T> {
  const hit = await cacheGet<T>(key)
  if (hit?.fresh) return hit.v
  const running = inflight.get(key)
  if (running) return running as Promise<T>
  const p = (async () => {
    try {
      const v = await fetcher()
      await cacheSet(key, v, ttl)
      return v
    } catch (e) {
      // オフライン・API障害時は期限切れキャッシュへフォールバック
      if (hit && e instanceof ModrinthError && (e.offline || (e.status ?? 0) >= 429)) return hit.v
      throw e
    } finally {
      inflight.delete(key)
    }
  })()
  inflight.set(key, p)
  return p
}

export type SortIndex = "relevance" | "downloads" | "follows" | "updated" | "newest"
export interface SearchParams {
  query: string
  category: ContentCategory
  sort: SortIndex
  offset: number
  limit: number
  environment: string | null
  openSource: boolean
  categoriesAnd: string[]
  categoriesOr: string[]
  licenses: string[]
}

export function buildFacets(p: SearchParams): string[][] {
  const facets: string[][] = [
    [`project_type:${PROJECT_TYPE[p.category]}`],
    [`versions:${MC_VERSION}`],
  ]
  if (p.category === "mods") facets.push(["categories:fabric"])
  for (const c of p.categoriesAnd) facets.push([`categories:${c}`])
  if (p.categoriesOr.length) facets.push(p.categoriesOr.map((c) => `categories:${c}`))
  if (p.environment) facets.push([`environment:${p.environment}`])
  if (p.openSource) facets.push(["open_source:true"])
  if (p.licenses.length) facets.push(p.licenses.map((l) => `license:${l}`))
  return facets
}

const chunk = <T>(arr: T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))

export const modrinth = {
  async search(p: SearchParams, signal?: AbortSignal): Promise<MrSearchResult> {
    const qs = new URLSearchParams({
      query: p.query,
      facets: JSON.stringify(buildFacets(p)),
      index: p.sort,
      offset: String(p.offset),
      limit: String(p.limit),
    })
    return searchSchema.parse(await request(`/search?${qs}`, { signal }))
  },

  getProject(idOrSlug: string, signal?: AbortSignal): Promise<MrProject> {
    return cached(`project:${idOrSlug}`, TTL.project, async () =>
      projectSchema.parse(await request(`/project/${encodeURIComponent(idOrSlug)}`, { signal })),
    )
  },

  async getProjects(ids: string[], signal?: AbortSignal): Promise<Record<string, MrProject>> {
    const out: Record<string, MrProject> = {}
    const missing: string[] = []
    const hits = await storage.getMany<CacheEntry<MrProject>>(
      "api",
      ids.map((id) => `project:${id}`),
    )
    ids.forEach((id, i) => {
      const h = hits[i]
      if (h && h.exp > Date.now()) out[id] = h.v
      else missing.push(id)
    })
    for (const part of chunk(missing, 60)) {
      const raw = (await request(`/projects?ids=${encodeURIComponent(JSON.stringify(part))}`, {
        signal,
      })) as unknown[]
      const entries: [string, unknown][] = []
      for (const r of raw) {
        const pr = projectSchema.safeParse(r)
        if (!pr.success) continue
        out[pr.data.id] = pr.data
        entries.push([
          `project:${pr.data.id}`,
          { v: pr.data, exp: Date.now() + TTL.project, at: Date.now() },
        ])
      }
      await storage.setMany("api", entries)
    }
    return out
  },

  /** バージョン一覧（種別に応じて loaders / game_versions を調整） */
  getProjectVersions(
    idOrSlug: string,
    category: ContentCategory,
    opts: { anyGameVersion?: boolean; signal?: AbortSignal } = {},
  ): Promise<MrVersion[]> {
    const qs = new URLSearchParams()
    if (!opts.anyGameVersion) qs.set("game_versions", JSON.stringify([MC_VERSION]))
    const loaders = CATEGORY_LOADERS[category]
    if (loaders) qs.set("loaders", JSON.stringify(loaders))
    return cached(
      `versions:${idOrSlug}:${category}:${opts.anyGameVersion ? "any" : MC_VERSION}`,
      TTL.versions,
      async () =>
        z.array(versionSchema).parse(
          await request(`/project/${encodeURIComponent(idOrSlug)}/version?${qs}`, {
            signal: opts.signal,
          }),
        ),
    )
  },

  getVersion(id: string, signal?: AbortSignal): Promise<MrVersion> {
    return cached(`version:${id}`, TTL.project, async () =>
      versionSchema.parse(await request(`/version/${encodeURIComponent(id)}`, { signal })),
    )
  },

  /** プロジェクトの作者（チームメンバー）名。詳細モーダルを開いた時だけ取得する */
  getAuthors(idOrSlug: string, signal?: AbortSignal): Promise<string[]> {
    return cached(`members:${idOrSlug}`, TTL.project, async () => {
      const raw = (await request(`/project/${encodeURIComponent(idOrSlug)}/members`, {
        signal,
      })) as { user?: { username?: string }; role?: string }[]
      return raw
        .sort((a, b) => (a.role === "Owner" ? -1 : b.role === "Owner" ? 1 : 0))
        .map((m) => m.user?.username)
        .filter((x): x is string => !!x)
    })
  },

  getCategories(signal?: AbortSignal): Promise<MrCategory[]> {
    return cached("tags:category", TTL.tags, async () =>
      z.array(categorySchema).parse(await request("/tag/category", { signal })),
    )
  },

  /** POST /version_files（100件単位）: ハッシュ → バージョンの一括照会。結果はハッシュ単位で idb にキャッシュ */
  async versionFiles(
    hashes: string[],
    algorithm: "sha1" | "sha512",
    signal?: AbortSignal,
  ): Promise<Record<string, MrVersion>> {
    const out: Record<string, MrVersion> = {}
    const uniq = [...new Set(hashes)]
    const cachedHits = await storage.getMany<CacheEntry<MrVersion | null>>(
      "api",
      uniq.map((h) => `vf:${h}`),
    )
    const missing: string[] = []
    uniq.forEach((h, i) => {
      const c = cachedHits[i]
      if (c && c.exp > Date.now()) {
        if (c.v) out[h] = c.v
      } else missing.push(h)
    })
    for (const part of chunk(missing, 100)) {
      const raw = (await request("/version_files", {
        method: "POST",
        body: { hashes: part, algorithm },
        signal,
      })) as Record<string, unknown>
      const entries: [string, unknown][] = []
      for (const h of part) {
        const v = raw[h] ? versionSchema.safeParse(raw[h]) : null
        if (v?.success) out[h] = v.data
        entries.push([
          `vf:${h}`,
          {
            v: v?.success ? v.data : null,
            exp: Date.now() + (v?.success ? TTL.hashHit : TTL.hashMiss),
            at: Date.now(),
          },
        ])
      }
      await storage.setMany("api", entries)
    }
    return out
  },

  /** POST /version_files/update（100件単位）: 指定 loaders / game_versions での最新版を一括照会 */
  async versionFilesUpdate(
    hashes: string[],
    algorithm: "sha1" | "sha512",
    loaders: string[] | null,
    gameVersions: string[],
    signal?: AbortSignal,
  ): Promise<Record<string, MrVersion>> {
    const out: Record<string, MrVersion> = {}
    for (const part of chunk([...new Set(hashes)], 100)) {
      const body: Record<string, unknown> = { hashes: part, algorithm, game_versions: gameVersions }
      if (loaders) body.loaders = loaders
      const raw = (await request("/version_files/update", {
        method: "POST",
        body,
        signal,
      })) as Record<string, unknown>
      for (const h of part) {
        const v = raw[h] ? versionSchema.safeParse(raw[h]) : null
        if (v?.success) out[h] = v.data
      }
    }
    return out
  },
}

/** Modrinth URL / Slug / ID 入力からプロジェクト参照を取り出す */
export function parseProjectRef(input: string): string | null {
  const s = input.trim()
  if (!s) return null
  const m =
    /modrinth\.com\/(?:mod|plugin|datapack|resourcepack|shader|modpack|project)\/([^/?#\s]+)/i.exec(
      s,
    )
  if (m) return decodeURIComponent(m[1])
  return /^[\w!@$()`.+,"\-']{2,64}$/.test(s) ? s : null
}

export function pickFile(v: MrVersion): MrFile | undefined {
  return v.files.find((f) => f.primary) ?? v.files[0]
}

export function bestVersion(versions: MrVersion[], allowed: VersionType[]): MrVersion | undefined {
  const sorted = [...versions]
    .filter((v) => v.files.length)
    .sort((a, b) => b.date_published.localeCompare(a.date_published))
  return sorted.find((v) => allowed.includes(v.version_type)) ?? sorted[0]
}

export function categoryOfProjectType(t: string): ContentCategory {
  return t === "resourcepack"
    ? "resourcepacks"
    : t === "shader"
      ? "shaderpacks"
      : t === "datapack"
        ? "datapacks"
        : "mods"
}

export interface ProjectLite {
  id: string
  title: string
  slug: string
  icon_url?: string | null
}

export function toBinding(
  p: ProjectLite,
  v: MrVersion,
  category: ContentCategory,
  pinned = false,
): ModrinthBinding {
  const f = pickFile(v)
  return {
    projectId: p.id,
    versionId: v.id,
    versionNumber: v.version_number,
    title: p.title,
    slug: p.slug,
    iconUrl: p.icon_url ?? undefined,
    category,
    loaders: v.loaders,
    gameVersions: v.game_versions,
    versionType: v.version_type,
    dependencies: v.dependencies.map((d) => ({
      project_id: d.project_id,
      version_id: d.version_id,
      file_name: d.file_name ?? null,
      dependency_type: d.dependency_type,
    })),
    downloadUrl: f?.url ?? "",
    fileName: f?.filename ?? "",
    pinned,
    datePublished: v.date_published,
  }
}

export function toUpdateInfo(v: MrVersion): UpdateInfo | null {
  const f = pickFile(v)
  if (!f) return null
  return {
    projectId: v.project_id,
    versionId: v.id,
    versionNumber: v.version_number,
    versionType: v.version_type,
    fileName: f.filename,
    url: f.url,
    sha1: f.hashes.sha1,
    sha512: f.hashes.sha512,
    size: f.size,
    datePublished: v.date_published,
    dependencies: v.dependencies.map((d) => ({
      project_id: d.project_id,
      version_id: d.version_id,
      file_name: d.file_name ?? null,
      dependency_type: d.dependency_type,
    })),
    gameVersions: v.game_versions,
    loaders: v.loaders,
  }
}

export const ENVIRONMENTS: { value: string; label: string; short: string }[] = [
  { value: "client_and_server", label: "クライアント＋サーバー", short: "両方" },
  { value: "client_only", label: "クライアントのみ", short: "クライアント" },
  { value: "server_only", label: "サーバーのみ", short: "サーバー" },
  { value: "singleplayer_only", label: "シングルプレイのみ", short: "シングル" },
  {
    value: "client_only_server_optional",
    label: "クライアント（サーバー任意）",
    short: "クライアント+",
  },
  {
    value: "server_only_client_optional",
    label: "サーバー（クライアント任意）",
    short: "サーバー+",
  },
  { value: "dedicated_server_only", label: "専用サーバーのみ", short: "専用サーバー" },
  { value: "client_or_server", label: "クライアントまたはサーバー", short: "どちらか" },
  { value: "client_or_server_prefers_both", label: "どちらか（両方推奨）", short: "両方推奨" },
]

export const LICENSES = [
  "MIT",
  "Apache-2.0",
  "LGPL-3.0-only",
  "LGPL-3.0-or-later",
  "GPL-3.0-only",
  "GPL-3.0-or-later",
  "MPL-2.0",
  "BSD-3-Clause",
  "CC0-1.0",
  "LicenseRef-All-Rights-Reserved",
]
