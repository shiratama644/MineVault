import { importMrpack } from "@shared/core/mrpack/mrpack"
import type { InstanceMetaDoc } from "@shared/core/session/InstanceSession"
import { FsaVfs, OpfsVfs } from "@shared/infra/adapters/HandleVfs"
import { storage } from "@shared/infra/storage/db"
import { type DirHandleLike, removeAppPath } from "@shared/infra/storage/opfs"
import type { OverlayState } from "@shared/infra/vfs/vfs-engine"
import { runTask } from "@shared/infra/workers/pool"
import type { ExtractResult } from "@shared/infra/workers/tasks/zip"
import { formatBytes, uid } from "@shared/lib/format"
import { type InstanceRecord, MC_VERSION } from "@shared/types"
import type { InstanceVfs, ProgressCb } from "@shared/types/vfs"

export interface OpenResult {
  record: InstanceRecord
  base: InstanceVfs
  /** .mrpack インポート直後のみ: APPLY_MRPACK_META で適用するメタ情報 */
  mrpackMeta?: InstanceMetaDoc
  quarantined?: string[]
  notes?: string[]
}

export const fsaSupported = () => FsaVfs.supported()

export async function listInstances(): Promise<InstanceRecord[]> {
  return (await storage.listPrefix<InstanceRecord>("instances", ""))
    .map((r) => r.value)
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)
}

async function touch(record: InstanceRecord): Promise<InstanceRecord> {
  const r = { ...record, lastOpenedAt: Date.now() }
  await storage.set("instances", r.id, r)
  return r
}

const MARKERS = ["mods", "config", "saves", "options.txt", "resourcepacks", "versions"]

/** showDirectoryPicker({ mode: 'readwrite' }) で .minecraft を直接マウントし、ハンドルを idb に保存する */
export async function mountFolder(): Promise<OpenResult> {
  const handle = await FsaVfs.pick()
  const id = uid("inst-")
  const base = new FsaVfs(id, handle)
  const root = await base.list("")
  const notes: string[] = []
  if (!root.some((e) => MARKERS.includes(e.name)))
    notes.push(
      "選択したフォルダに mods/ や options.txt が見つかりません。.minecraft（またはインスタンス）フォルダを選択しているか確認してください。",
    )
  await storage.set("kv", `handle:${id}`, handle)
  const now = Date.now()
  const record: InstanceRecord = {
    id,
    name: handle.name || ".minecraft",
    backend: "fsa",
    origin: "folder",
    createdAt: now,
    lastOpenedAt: now,
    loaderVersion: null,
    loaderMode: "detected",
    javaVersion: 21,
  }
  await storage.set("instances", id, record)
  return { record, base, notes }
}

/** 保存済みインスタンスを再オープン。FSA は queryPermission / requestPermission フローを通す */
export async function reopenInstance(
  record: InstanceRecord,
  requestPermission: boolean,
): Promise<OpenResult | "permission" | "missing"> {
  if (record.backend === "fsa") {
    const handle = await storage.get<DirHandleLike>("kv", `handle:${record.id}`)
    if (!handle) return "missing"
    const perm = await FsaVfs.permission(handle, requestPermission)
    if (perm !== "granted") return "permission"
    return { record: await touch(record), base: new FsaVfs(record.id, handle) }
  }
  const base = await OpfsVfs.open(record.id, `instances/${record.id}`)
  if (!(await base.list("")).length && (await OpfsVfs.storageKind()) === "memory") return "missing"
  return { record: await touch(record), base }
}

function friendly(e: unknown): Error {
  const msg = (e as Error)?.message ?? String(e)
  const m = /^STORAGE_FULL\|(\d+)\|(-?\d+)/.exec(msg)
  if (m)
    return new Error(
      `ブラウザの保存領域が不足しています（必要: ${formatBytes(Number(m[1]))} / 空き: ${formatBytes(Math.max(0, Number(m[2])))}）。不要なインスタンスを削除するか、端末の空き容量を確保してから再度お試しください。`,
    )
  return e instanceof Error ? e : new Error(msg)
}

/** .minecraft ZIP / .mrpack を Worker 内で OPFS へストリーミング展開して作業インスタンスを作る */
export async function importArchive(file: File, onProgress?: ProgressCb): Promise<OpenResult> {
  try {
    let isMrpack = /\.mrpack$/i.test(file.name)
    if (!isMrpack) {
      const names = await runTask<{ name: string }[]>("zip", "zip:list", { blob: file })
      isMrpack = names.some((n) => n.name === "modrinth.index.json")
    }
    if (isMrpack) {
      const r = await importMrpack(file, file.name, onProgress)
      await storage.set("kv", `overlay:${r.record.id}`, r.overlay satisfies OverlayState)
      await storage.set("instances", r.record.id, r.record)
      const notes: string[] = []
      if (!r.index.dependencies["fabric-loader"])
        notes.push(
          "この .mrpack には fabric-loader の指定がありません。Fabric Loader バージョンを選択してください。",
        )
      if (r.index.dependencies.minecraft && r.index.dependencies.minecraft !== MC_VERSION)
        notes.push(
          `この .mrpack は Minecraft ${r.index.dependencies.minecraft} 向けです。「${MC_VERSION} 移行ウィザード」で一括移行できます。`,
        )
      return {
        record: r.record,
        base: r.base,
        mrpackMeta: r.meta,
        quarantined: r.quarantined,
        notes,
      }
    }
    const id = uid("inst-")
    const base = await OpfsVfs.open(id, `instances/${id}`)
    const storageKind = await OpfsVfs.storageKind()
    const res = await runTask<ExtractResult>(
      "zip",
      "zip:extract",
      { blob: file, dir: base.root, mode: "instance", checkQuota: storageKind === "opfs" },
      { onProgress: onProgress as (p: unknown) => void },
    )
    const now = Date.now()
    const record: InstanceRecord = {
      id,
      name: file.name.replace(/\.zip$/i, ""),
      backend: "opfs",
      origin: "zip",
      createdAt: now,
      lastOpenedAt: now,
      loaderVersion: null,
      loaderMode: "detected",
      javaVersion: 21,
      storageKind,
    }
    await storage.set("instances", id, record)
    const notes: string[] = []
    if (res.root)
      notes.push(
        `ZIP 内のルートフォルダ「${res.root.replace(/\/$/, "")}」を自動検出して正規化しました。`,
      )
    return { record, base, quarantined: res.quarantined, notes }
  } catch (e) {
    throw friendly(e)
  }
}

export async function deleteInstance(record: InstanceRecord): Promise<void> {
  const id = record.id
  await Promise.all([
    storage.del("instances", id),
    storage.del("kv", `handle:${id}`),
    storage.del("kv", `overlay:${id}`),
    storage.del("kv", `meta:${id}`),
    storage.del("kv", `journal:${id}`),
    storage.delPrefix("events", `${id}|`),
    storage.delPrefix("snapshots", `${id}|`),
    storage.delPrefix("analysis", `${id}|`),
  ])
  for (const p of [
    `instances/${id}`,
    `overlays/${id}`,
    `snapshots/${id}`,
    `rollback/${id}`,
    `undo/${id}`,
  ])
    await removeAppPath(p)
}

export async function cleanupStaging(): Promise<void> {
  await removeAppPath("staging")
}

export async function clearApiCache(): Promise<void> {
  await storage.clear("api")
}
