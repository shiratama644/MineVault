import { hashBlob } from "@shared/core/modrinth/download"
import {
  DEFAULT_EXCLUDES,
  emptyMeta,
  type InstanceMetaDoc,
  type InstanceSession,
} from "@shared/core/session/InstanceSession"
import { OpfsVfs } from "@shared/infra/adapters/HandleVfs"
import { buildZip, type ZipBuildEntry } from "@shared/infra/adapters/zipExport"
import { PathGuard } from "@shared/infra/security/path-guard"
import { emptyOverlayState, type OverlayState } from "@shared/infra/vfs/vfs-engine"
import { runTask } from "@shared/infra/workers/pool"
import type { ExtractResult } from "@shared/infra/workers/tasks/zip"
import { uid } from "@shared/lib/format"
import {
  MrpackFormatError,
  type MrpackIndex,
  parseMrpackIndex,
} from "@shared/lib/parsers/mrpackIndex"
import {
  categoryOfPath,
  type InstanceRecord,
  MC_VERSION,
  MRPACK_SIDE_DIR,
  type OverrideScope,
} from "@shared/types"
import { type InstanceVfs, type ProgressCb, walkFiles } from "@shared/types/vfs"

export interface MrpackImportResult {
  record: InstanceRecord
  base: InstanceVfs
  overlay: OverlayState
  meta: InstanceMetaDoc
  quarantined: string[]
  index: MrpackIndex
}

/**
 * .mrpack 厳格インポート:
 *  modrinth.index.json を zod で検証 → Fabric 専用ガード → files[] 全パスを PathGuard 検証 →
 *  overrides / client-overrides / server-overrides の 3 層を overrideScope 付きで OPFS へ展開。
 *  files[] は実体を取得せず参照ノード（remote）として保持する。
 */
export async function importMrpack(
  file: Blob,
  fileName: string,
  onProgress?: ProgressCb,
): Promise<MrpackImportResult> {
  const got = await runTask<Record<string, Uint8Array>>("zip", "zip:read", {
    blob: file,
    names: ["modrinth.index.json"],
  })
  const raw = got["modrinth.index.json"]
  if (!raw)
    throw new MrpackFormatError(
      "ルートに modrinth.index.json がありません（.mrpack ではない可能性があります）",
    )
  const index = parseMrpackIndex(new TextDecoder().decode(raw))
  const quarantined: string[] = []
  const overlay = emptyOverlayState()
  const meta = emptyMeta()
  for (const f of index.files) {
    const p = PathGuard.safeOrQuarantine(f.path, "mrpack-index")
    if (p === null || p.startsWith(`${MRPACK_SIDE_DIR}/`)) {
      quarantined.push(f.path)
      continue
    }
    overlay.remotes[p] = {
      downloads: f.downloads,
      size: f.fileSize ?? 0,
      sha1: f.hashes.sha1.toLowerCase(),
      sha512: f.hashes.sha512.toLowerCase(),
    }
    meta.mrpackFiles[p] = { env: f.env, downloads: f.downloads, fileSize: f.fileSize }
  }
  const id = uid("inst-")
  const base = await OpfsVfs.open(id, `instances/${id}`)
  const storageKind = await OpfsVfs.storageKind()
  const res = await runTask<ExtractResult>(
    "zip",
    "zip:extract",
    { blob: file, dir: base.root, mode: "mrpack", checkQuota: storageKind === "opfs" },
    { onProgress: onProgress as (p: unknown) => void },
  )
  quarantined.push(...res.quarantined)
  meta.scopes = res.scopes
  for (const [p, scope] of Object.entries(res.scopes))
    if (meta.mrpackFiles[p]) meta.mrpackFiles[p].overrideScope = scope
  const loader = index.dependencies["fabric-loader"]
  const mc = index.dependencies.minecraft
  const now = Date.now()
  const record: InstanceRecord = {
    id,
    name: index.name || fileName.replace(/\.mrpack$/i, ""),
    backend: "opfs",
    origin: "mrpack",
    createdAt: now,
    lastOpenedAt: now,
    loaderVersion: loader ?? null,
    loaderMode: "detected",
    detectedLoader: loader,
    detectedMc: mc,
    javaVersion: 21,
    storageKind,
    mrpack: { name: index.name, versionId: index.versionId, summary: index.summary, sourceMc: mc },
  }
  return { record, base, overlay, meta, quarantined, index }
}

export interface MrpackExportOptions {
  name: string
  versionId: string
  summary?: string
  loaderVersion: string
  /** 除外するトップレベルフォルダ（既定: saves / logs / crash-reports / screenshots / .fabric / cache） */
  excludes: string[]
  disabledJars: "exclude" | "overrides"
}

export interface MrpackExportPlan {
  index: MrpackIndex
  overrides: { scope: OverrideScope; dest: string; src: string; size: number }[]
  skipped: { path: string; reason: string }[]
  warnings: string[]
}

export const EXCLUDE_PRESET = DEFAULT_EXCLUDES
const ALLOWED_HOSTS = ["cdn.modrinth.com", "github.com", "raw.githubusercontent.com", "gitlab.com"]
const hostOk = (url: string) => {
  try {
    return ALLOWED_HOSTS.includes(new URL(url).hostname)
  } catch {
    return false
  }
}

/** エクスポート計画: Modrinth 特定済みは files[]（sha1+sha512 必須）、それ以外は 3 層 overrides へ振り分ける */
export async function planMrpackExport(
  s: InstanceSession,
  opts: MrpackExportOptions,
): Promise<MrpackExportPlan> {
  const files: MrpackIndex["files"] = []
  const overrides: MrpackExportPlan["overrides"] = []
  const skipped: MrpackExportPlan["skipped"] = []
  const warnings: string[] = []
  const excludes = new Set(opts.excludes)

  for await (const f of walkFiles(
    s.vfs,
    "",
    (e) => excludes.has(e.path) || /^\.mcide-sync-tmp/.test(e.path),
  )) {
    const p = PathGuard.normalizeSafePath(f.path)
    if (p.startsWith(`${MRPACK_SIDE_DIR}/server-overrides/`)) {
      overrides.push({
        scope: "server-overrides",
        dest: `server-overrides/${p.slice(MRPACK_SIDE_DIR.length + 18)}`,
        src: p,
        size: f.size,
      })
      continue
    }
    if (p.startsWith(`${MRPACK_SIDE_DIR}/shadowed-overrides/`)) {
      overrides.push({
        scope: "overrides",
        dest: `overrides/${p.slice(MRPACK_SIDE_DIR.length + 20)}`,
        src: p,
        size: f.size,
      })
      continue
    }
    if (p.startsWith(`${MRPACK_SIDE_DIR}/`)) continue
    const node = s.state.nodes[p]
    const cat = categoryOfPath(p)
    const disabled = p.endsWith(".disabled") || /\/datapacks\.disabled\//.test(p)
    if (cat && disabled && opts.disabledJars === "exclude") {
      skipped.push({ path: p, reason: "無効化中のため除外" })
      continue
    }
    if (node?.unknownState === "delete") {
      skipped.push({ path: p, reason: "Unknown 整理で「削除」を選択済み" })
      continue
    }
    const ref = s.vfs.remoteRef(p)
    const mm = s.meta.mrpackFiles[p]
    if (ref && !disabled && ref.sha1 && ref.sha512 && ref.downloads.every(hostOk)) {
      files.push({
        path: p,
        hashes: { sha1: ref.sha1, sha512: ref.sha512 },
        env: mm?.env,
        downloads: ref.downloads,
        fileSize: ref.size || undefined,
      })
      continue
    }
    const b = node?.modrinth
    if (cat && b && !disabled && hostOk(b.downloadUrl)) {
      let { sha1, sha512 } = node.fingerprint
      if (!sha1 || !sha512)
        ({ sha1, sha512 } = await hashBlob(await s.vfs.readBlob(p), { urgent: true }))
      files.push({
        path: p,
        hashes: { sha1, sha512 },
        env: mm?.env,
        downloads: [b.downloadUrl],
        fileSize: f.size,
      })
      continue
    }
    if (node?.unknownState === "pending")
      warnings.push(`${p}: Modrinth 未登録（未整理）のため overrides に同梱します`)
    const scope = s.meta.scopes[p] ?? "overrides"
    overrides.push({ scope, dest: `${scope}/${p}`, src: p, size: f.size })
  }
  files.sort((a, b) => a.path.localeCompare(b.path))
  const index: MrpackIndex = {
    formatVersion: 1,
    game: "minecraft",
    versionId: opts.versionId,
    name: opts.name,
    ...(opts.summary ? { summary: opts.summary } : {}),
    files: files.map((f) =>
      f.env ? f : { path: f.path, hashes: f.hashes, downloads: f.downloads, fileSize: f.fileSize },
    ) as MrpackIndex["files"],
    dependencies: { minecraft: MC_VERSION, "fabric-loader": opts.loaderVersion },
  }
  return { index, overrides, skipped, warnings }
}

export interface RoundTripResult {
  ok: boolean
  issues: string[]
  files: number
  overrides: number
}

/** 生成物を本アプリのインポート検証器（zod + PathGuard）へ通し、計画と同一状態が再構築できることを確認する */
export async function verifyRoundTrip(
  blob: Blob,
  plan: MrpackExportPlan,
): Promise<RoundTripResult> {
  const issues: string[] = []
  const list = await runTask<{ name: string; size: number; directory: boolean }[]>(
    "zip",
    "zip:list",
    { blob },
  )
  const got = await runTask<Record<string, Uint8Array>>("zip", "zip:read", {
    blob,
    names: ["modrinth.index.json"],
  })
  let index: MrpackIndex | null = null
  try {
    index = parseMrpackIndex(new TextDecoder().decode(got["modrinth.index.json"]))
  } catch (e) {
    issues.push(`index 検証失敗: ${(e as Error).message}`)
  }
  if (index) {
    const want = new Map(plan.index.files.map((f) => [f.path, f]))
    for (const f of index.files) {
      if (!PathGuard.isSafe(f.path)) issues.push(`不正パス: ${f.path}`)
      const w = want.get(f.path)
      if (
        !w ||
        w.hashes.sha512 !== f.hashes.sha512 ||
        w.hashes.sha1 !== f.hashes.sha1 ||
        JSON.stringify(w.env ?? null) !== JSON.stringify(f.env ?? null)
      )
        issues.push(`files[] 不一致: ${f.path}`)
      want.delete(f.path)
    }
    for (const p of want.keys()) issues.push(`files[] 欠落: ${p}`)
    if (index.dependencies.minecraft !== MC_VERSION || !index.dependencies["fabric-loader"])
      issues.push("dependencies が不正です")
  }
  const entries = new Map(list.filter((e) => !e.directory).map((e) => [e.name, e.size]))
  entries.delete("modrinth.index.json")
  for (const o of plan.overrides) {
    if (!entries.has(o.dest)) issues.push(`overrides 欠落: ${o.dest}`)
    else if (entries.get(o.dest) !== o.size) issues.push(`サイズ不一致: ${o.dest}`)
    entries.delete(o.dest)
  }
  for (const name of entries.keys()) issues.push(`想定外エントリ: ${name}`)
  for (const e of list)
    if (!PathGuard.isSafe(e.name.replace(/\/$/, ""))) issues.push(`不正パス: ${e.name}`)
  return {
    ok: issues.length === 0,
    issues,
    files: plan.index.files.length,
    overrides: plan.overrides.length,
  }
}

export async function buildMrpack(
  s: InstanceSession,
  plan: MrpackExportPlan,
  onProgress?: ProgressCb,
): Promise<{ blob: Blob; verify: RoundTripResult }> {
  const entries: ZipBuildEntry[] = [
    { name: "modrinth.index.json", text: JSON.stringify(plan.index, null, 2) },
  ]
  for (const o of plan.overrides) {
    PathGuard.normalizeSafePath(o.dest)
    entries.push({ name: o.dest, blob: await s.vfs.readBlob(o.src) })
  }
  const blob = await buildZip(entries, onProgress)
  const out = new Blob([blob], { type: "application/x-modrinth-modpack+zip" })
  return { blob: out, verify: await verifyRoundTrip(out, plan) }
}
