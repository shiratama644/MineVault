import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { ZipArchiveVfs } from "@shared/infra/adapters/ZipArchiveVfs"
import { PathGuard } from "@shared/infra/security/path-guard"
import { runTask } from "@shared/infra/workers/pool"
import { type ConfigFormat, detectFormat } from "@shared/lib/parsers/configFormats"
import type { ServerEntry, WorldSummary } from "@shared/types"
import { isNotFound, type ProgressCb, type VfsEntry } from "@shared/types/vfs"

async function safeList(s: InstanceSession, dir: string): Promise<VfsEntry[]> {
  try {
    const out = await s.vfs.list(dir)
    s.markScanned(dir)
    return out
  } catch (e) {
    if (isNotFound(e)) return []
    throw e
  }
}

// ── セーブデータ（saves/）
type LevelDto = Omit<WorldSummary, "id" | "path" | "hasIcon" | "error">

export async function listWorlds(s: InstanceSession): Promise<WorldSummary[]> {
  const dirs = (await safeList(s, "saves")).filter((e) => e.kind === "directory")
  const out = await Promise.all(
    dirs.map(async (d): Promise<WorldSummary> => {
      const blank: WorldSummary = {
        id: d.name,
        path: d.path,
        name: d.name,
        gameType: 0,
        hardcore: false,
        lastPlayed: 0,
        hasIcon: false,
        enabledPacks: [],
        disabledPacks: [],
      }
      try {
        const files = await safeList(s, d.path)
        blank.hasIcon = files.some((f) => f.name === "icon.png")
        if (!files.some((f) => f.name === "level.dat"))
          return { ...blank, error: "level.dat がありません" }
        const bytes = await s.vfs.readBytes(`${d.path}/level.dat`)
        const dto = await runTask<LevelDto>("analysis", "nbt:level", { bytes })
        return { ...blank, ...dto, name: dto.name || d.name }
      } catch (e) {
        return { ...blank, error: `level.dat を解析できません: ${(e as Error).message}` }
      }
    }),
  )
  return out.sort((a, b) => b.lastPlayed - a.lastPlayed)
}

export async function readImage(s: InstanceSession, path: string): Promise<Blob | null> {
  try {
    return await s.vfs.readBlob(path)
  } catch {
    return null
  }
}

export async function scanWorldDatapacks(s: InstanceSession, worldId: string): Promise<void> {
  for (const dir of [`saves/${worldId}/datapacks`, `saves/${worldId}/datapacks.disabled`]) {
    for (const n of await s.scanDir(dir, "datapacks", worldId)) s.enqueue(n, 0)
  }
  s.settle()
}

export function backupWorld(
  s: InstanceSession,
  worldId: string,
  onProgress?: ProgressCb,
): Promise<Blob> {
  return s.vfs.exportZip(`saves/${worldId}`, onProgress)
}

export async function saveBackupInInstance(
  s: InstanceSession,
  worldId: string,
  blob: Blob,
): Promise<string> {
  const ts = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19)
  const path = PathGuard.normalizeSafePath(`backups/${ts}_${worldId}.zip`)
  await s.exec({ type: "CREATE_FILE", path, data: blob, label: `ワールドバックアップ: ${worldId}` })
  return path
}

/** ワールド ZIP から復元。既存と衝突しない新規フォルダへ展開し、1 つの BATCH イベントとして記録する */
export async function restoreWorld(
  s: InstanceSession,
  file: Blob,
  fallbackName: string,
  onProgress?: (done: number, total: number) => void,
): Promise<string> {
  const zip = new ZipArchiveVfs("world-restore", file)
  try {
    const files = (await zip.entries()).filter((e) => e.kind === "file")
    const level = files
      .filter((e) => e.name === "level.dat")
      .sort((a, b) => a.path.split("/").length - b.path.split("/").length)[0]
    if (!level)
      throw new Error(
        "ZIP 内に level.dat が見つかりません（ワールドのバックアップではない可能性があります）",
      )
    const prefix = PathGuard.dirname(level.path)
    const baseName =
      (prefix ? PathGuard.basename(prefix) : fallbackName.replace(/\.zip$/i, "")).replace(
        /[\\/:*?"<>|]/g,
        "_",
      ) || "world"
    const existing = new Set((await safeList(s, "saves")).map((e) => e.name))
    let name = baseName
    for (let i = 1; existing.has(name); i++) name = `${baseName} (復元${i > 1 ? ` ${i}` : ""})`
    const target = `saves/${name}`
    const list = files.filter((e) => !prefix || e.path.startsWith(`${prefix}/`))
    let done = 0
    await s.bus.batch(
      "BATCH",
      `ワールド復元: ${name}（${list.length} ファイル）`,
      async (tx) => {
        for (const e of list) {
          const rel = prefix ? e.path.slice(prefix.length + 1) : e.path
          await tx.write(PathGuard.resolveWithin(target, rel), await zip.readBytes(e.path))
          if (++done % 10 === 0) onProgress?.(done, list.length)
        }
      },
      { allowIrreversible: true },
    )
    return name
  } finally {
    await zip.close()
  }
}

// ── servers.dat
export async function readServers(s: InstanceSession): Promise<ServerEntry[]> {
  if (!(await s.vfs.exists("servers.dat"))) return []
  return runTask<ServerEntry[]>("analysis", "nbt:servers:read", {
    bytes: await s.vfs.readBytes("servers.dat"),
  })
}

export async function saveServers(
  s: InstanceSession,
  entries: ServerEntry[],
  summary: string,
): Promise<void> {
  const original = (await s.vfs.exists("servers.dat")) ? await s.vfs.readBytes("servers.dat") : null
  const data = await runTask<Uint8Array>("analysis", "nbt:servers:write", { original, entries })
  await s.exec({ type: "EDIT_SERVERS_DAT", path: "servers.dat", data, summary })
}

// ── ログ・クラッシュレポート
export interface LogFile {
  path: string
  name: string
  size: number
  lastModified: number
  kind: "log" | "crash"
}

export async function listLogs(s: InstanceSession): Promise<LogFile[]> {
  const logs = (await safeList(s, "logs")).filter(
    (e) => e.kind === "file" && /\.(log|txt|log\.gz)$/i.test(e.name),
  )
  const crashes = (await safeList(s, "crash-reports")).filter(
    (e) => e.kind === "file" && /\.txt$/i.test(e.name),
  )
  return [
    ...logs.map((e) => ({ ...e, kind: "log" as const })),
    ...crashes.map((e) => ({ ...e, kind: "crash" as const })),
  ]
    .map(({ path, name, size, lastModified, kind }) => ({ path, name, size, lastModified, kind }))
    .sort((a, b) =>
      a.name === "latest.log"
        ? -1
        : b.name === "latest.log"
          ? 1
          : b.lastModified - a.lastModified || b.name.localeCompare(a.name),
    )
}

export async function readLog(
  s: InstanceSession,
  path: string,
): Promise<{ lines: string[]; levels: Uint8Array }> {
  const blob = await s.vfs.readBlob(path)
  return runTask("analysis", "log:read", { blob, gz: /\.gz$/i.test(path) }, { urgent: true })
}

// ── スクリーンショット
export async function listScreenshots(s: InstanceSession): Promise<VfsEntry[]> {
  return (await safeList(s, "screenshots"))
    .filter((e) => e.kind === "file" && /\.(png|jpe?g|webp)$/i.test(e.name))
    .sort((a, b) => b.lastModified - a.lastModified || b.name.localeCompare(a.name))
}

// ── 設定ファイル
export interface ConfigEntry {
  path: string
  name: string
  depth: number
  kind: "file" | "directory"
  size: number
  format: ConfigFormat | null
}

/** config/ 配下を再帰走査して形式を判別（本文は選択時に Lazy Read） */
export async function listConfigTree(s: InstanceSession, limit = 5000): Promise<ConfigEntry[]> {
  const out: ConfigEntry[] = []
  const walk = async (dir: string, depth: number) => {
    for (const e of await safeList(s, dir)) {
      if (out.length >= limit) return
      out.push({
        path: e.path,
        name: e.name,
        depth,
        kind: e.kind,
        size: e.size,
        format: e.kind === "file" ? detectFormat(e.name) : null,
      })
      if (e.kind === "directory") await walk(e.path, depth + 1)
    }
  }
  await walk("config", 0)
  return out
}

export async function readTextFile(s: InstanceSession, path: string): Promise<string | null> {
  try {
    return await s.vfs.readText(path)
  } catch (e) {
    if (isNotFound(e)) return null
    throw e
  }
}

export async function saveConfig(s: InstanceSession, path: string, text: string): Promise<void> {
  await s.exec({ type: "EDIT_CONFIG", path, text })
}

export async function listResourcePackEntries(s: InstanceSession): Promise<string[]> {
  return (await safeList(s, "resourcepacks"))
    .filter(
      (e) => !e.name.endsWith(".disabled") && (e.kind === "directory" || /\.zip$/i.test(e.name)),
    )
    .map((e) => `file/${e.name}`)
}
