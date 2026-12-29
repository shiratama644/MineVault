/** コアデータモデル（Application Layer / UI 非依存） */

export const MC_VERSION = "1.21.11"
export const DEFAULT_JAVA = 21
export const MRPACK_SIDE_DIR = ".mcide-mrpack"

export type ContentCategory = "mods" | "resourcepacks" | "shaderpacks" | "datapacks"
export const CATEGORIES: ContentCategory[] = ["mods", "resourcepacks", "shaderpacks", "datapacks"]
export type OverrideScope = "overrides" | "client-overrides" | "server-overrides"
export const OVERRIDE_SCOPES: OverrideScope[] = [
  "overrides",
  "client-overrides",
  "server-overrides",
]

export interface FileFingerprint {
  size: number
  lastModified?: number
  sha1?: string
  sha512?: string
}

export type EnvSupport = "required" | "optional" | "unsupported"
export type VersionType = "release" | "beta" | "alpha"
export type DependencyType = "required" | "optional" | "incompatible" | "embedded"

export interface ModrinthDependency {
  project_id: string | null
  version_id: string | null
  file_name?: string | null
  dependency_type: DependencyType
}

export interface ModrinthBinding {
  projectId: string
  versionId: string
  versionNumber: string
  title: string
  slug: string
  iconUrl?: string
  category: ContentCategory
  loaders: string[]
  gameVersions: string[]
  versionType: VersionType
  dependencies: ModrinthDependency[]
  downloadUrl: string
  fileName: string
  /** true は自動更新から除外 */
  pinned: boolean
  datePublished?: string
}

export interface MrpackFileMeta {
  env?: { client?: EnvSupport; server?: EnvSupport }
  downloads: string[]
  fileSize?: number
  overrideScope?: OverrideScope
}

export type DirtyState = "clean" | "added" | "modified" | "deleted"
export type SourceType = "fsa" | "opfs" | "zip" | "mrpack" | "remote" | "memory"
export type UnknownState = "pending" | "keep" | "delete"

/** 実バイト列は保持せず、参照（パス＋指紋）のみを持つノード */
export interface VfsNode {
  id: string
  path: string
  name: string
  kind: "file" | "directory"
  childrenLoaded: boolean
  dirtyState: DirtyState
  originalPath?: string
  isDisabledMod: boolean
  sourceType: SourceType
  fingerprint: FileFingerprint
  modrinth?: ModrinthBinding
  mrpackMeta?: MrpackFileMeta
  unknownState?: UnknownState
  overrideScope?: OverrideScope
  category?: ContentCategory
  worldId?: string
}

/** 正規化済み依存マップ（配列は OR 条件） */
export type DepMap = Record<string, string[]>

export interface ParsedMod {
  id: string
  version: string
  name?: string
  description?: string
  environment?: string
  authors?: string[]
  license?: string
  depends: DepMap
  recommends: DepMap
  suggests: DepMap
  breaks: DepMap
  conflicts: DepMap
  provides: string[]
  nested: ParsedMod[]
  iconPath?: string
}

export interface PackMeta {
  description?: string
  packFormat?: number
  hasIcon?: boolean
  loaderHint?: "forge" | "neoforge" | "quilt"
}

export interface UpdateInfo {
  projectId: string
  versionId: string
  versionNumber: string
  versionType: VersionType
  fileName: string
  url: string
  sha1?: string
  sha512?: string
  size: number
  datePublished: string
  dependencies: ModrinthDependency[]
  gameVersions: string[]
  loaders: string[]
}

export interface LoaderVersion {
  version: string
  stable: boolean
  build?: number
}

export interface InstanceRecord {
  id: string
  name: string
  backend: "fsa" | "opfs"
  origin: "folder" | "zip" | "mrpack" | "sample"
  createdAt: number
  lastOpenedAt: number
  /** null = 未指定（全MOD共通の互換ローダー範囲を自動算出） */
  loaderVersion: string | null
  /** detected = 自動検出値に追従 / manual = ユーザー選択 / auto = 未指定（互換範囲を自動算出） */
  loaderMode: "detected" | "manual" | "auto"
  detectedLoader?: string
  detectedMc?: string
  javaVersion: number
  storageKind?: "opfs" | "memory"
  mrpack?: { name: string; versionId: string; summary?: string; sourceMc?: string }
}

export type Severity = "error" | "warning" | "info"
export interface Diagnostic {
  id: string
  severity: Severity
  kind:
    | "missing-required"
    | "version-mismatch"
    | "loader-mismatch"
    | "mc-mismatch"
    | "java-mismatch"
    | "breaks"
    | "conflicts"
    | "duplicate"
    | "missing-recommended"
    | "incompatible-pair"
    | "non-fabric"
  modId?: string
  modName?: string
  path?: string
  targetId?: string
  required?: string
  found?: string
  message: string
}

export interface LoaderConstraint {
  path: string
  modId: string
  name: string
  depends: string[]
  breaks: string[]
  okCount: number
}

export interface LoaderMatrix {
  loaderVersions: LoaderVersion[]
  current: string | null
  compatible: string[]
  minRequired: string | null
  recommended: string | null
  blockedByCurrent: {
    path: string
    modId: string
    name: string
    requirement: string
    kind: "depends" | "breaks"
  }[]
  constraints: LoaderConstraint[]
  contradictions: { a: string; aReq: string; b?: string; bReq?: string; message: string }[]
}

export interface TaskProgress {
  id: string
  label: string
  state: "running" | "paused" | "done" | "error" | "cancelled"
  done: number
  total: number
  bytesDone: number
  bytesTotal: number
  detail?: string
}

export interface WorldSummary {
  id: string
  path: string
  name: string
  gameType: number
  hardcore: boolean
  lastPlayed: number
  versionName?: string
  dataVersion?: number
  difficulty?: number
  allowCommands?: boolean
  seed?: string
  hasIcon: boolean
  enabledPacks: string[]
  disabledPacks: string[]
  error?: string
}

export interface ServerEntry {
  key: string
  origIndex?: number
  name: string
  ip: string
  icon?: string
  acceptTextures?: boolean | null
  hidden?: boolean
}

export interface ManualDownload {
  path: string
  url: string
  sha512?: string
  sha1?: string
  reason: string
}

export const PROJECT_TYPE: Record<ContentCategory, string> = {
  mods: "mod",
  resourcepacks: "resourcepack",
  shaderpacks: "shader",
  datapacks: "datapack",
}

export const CATEGORY_LABEL: Record<ContentCategory, string> = {
  mods: "MOD",
  resourcepacks: "リソースパック",
  shaderpacks: "シェーダー",
  datapacks: "データパック",
}

export const CATEGORY_SHORT: Record<ContentCategory, string> = {
  mods: "MOD",
  resourcepacks: "リソース",
  shaderpacks: "シェーダー",
  datapacks: "データ",
}

/** Modrinth の loaders 条件（種別ごと） */
export const CATEGORY_LOADERS: Record<ContentCategory, string[] | null> = {
  mods: ["fabric"],
  resourcepacks: ["minecraft"],
  shaderpacks: null,
  datapacks: ["datapack"],
}

export function categoryOfPath(
  path: string,
): { category: ContentCategory; worldId?: string } | null {
  const m = /^saves\/([^/]+)\/datapacks(?:\.disabled)?\/[^/]+$/.exec(path)
  if (m) return { category: "datapacks", worldId: m[1] }
  const seg = path.split("/")
  if (seg.length === 2 && (CATEGORIES as string[]).includes(seg[0]))
    return { category: seg[0] as ContentCategory }
  return null
}

export function isContentFile(
  category: ContentCategory,
  name: string,
  kind: "file" | "directory",
): boolean {
  const n = name.replace(/\.disabled$/, "").toLowerCase()
  if (category === "mods") return kind === "file" && n.endsWith(".jar")
  if (kind === "directory") return !n.startsWith(".")
  return n.endsWith(".zip") || (category === "datapacks" && n.endsWith(".jar"))
}
