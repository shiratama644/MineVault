import { storage } from "@shared/infra/storage/db"
import type { VfsCommandBus } from "@shared/infra/vfs/vfs-commands"
import { uid } from "@shared/lib/format"
import { collectFiles, type InstanceVfs } from "@shared/types/vfs"

export type SnapshotReason = "bulk-update" | "migration" | "sync" | "delete" | "manual"

export interface SnapshotMeta {
  id: string
  instanceId: string
  ts: number
  label: string
  reason: SnapshotReason
  /** 作成時点の EventLog 位置（タイムライン復元の基準） */
  eventSeq: number
  scopeDirs: string[]
  files: { path: string; size: number; lastModified: number; backup: boolean }[]
  bytes: number
}

const MAX_SNAPSHOT_FILE = 512 * 1024 * 1024

/**
 * 自動スナップショット。一括更新・1.21.11 移行・実フォルダ同期・削除の前に、
 * 対象フォルダのマニフェスト（idb）と変更対象ファイルの実体（OPFS 退避）を保存する。
 */
export class SnapshotManager {
  constructor(
    private instanceId: string,
    private vfs: InstanceVfs,
    private store: InstanceVfs,
  ) {}

  async create(
    label: string,
    reason: SnapshotReason,
    paths: string[],
    scopeDirs: string[],
    eventSeq: number,
  ): Promise<SnapshotMeta> {
    const id = uid("snap-")
    const targets = new Set(paths)
    const files: SnapshotMeta["files"] = []
    let bytes = 0
    const seen = new Set<string>()
    for (const dir of scopeDirs) {
      for (const f of await collectFiles(this.vfs, dir, (e) => !!e.remote)) {
        if (seen.has(f.path)) continue
        seen.add(f.path)
        const backup = targets.has(f.path) && f.size <= MAX_SNAPSHOT_FILE
        if (backup) {
          await this.store.writeStream(
            `${id}/${f.path}`,
            (await this.vfs.readBlob(f.path)).stream() as ReadableStream<Uint8Array>,
          )
          bytes += f.size
        }
        files.push({ path: f.path, size: f.size, lastModified: f.lastModified, backup })
      }
    }
    for (const p of paths) {
      if (seen.has(p) || !(await this.vfs.exists(p))) continue
      const st = await this.vfs.stat(p)
      if (st.kind !== "file" || st.size > MAX_SNAPSHOT_FILE) continue
      await this.store.writeStream(
        `${id}/${p}`,
        (await this.vfs.readBlob(p)).stream() as ReadableStream<Uint8Array>,
      )
      bytes += st.size
      files.push({ path: p, size: st.size, lastModified: st.lastModified, backup: true })
    }
    const meta: SnapshotMeta = {
      id,
      instanceId: this.instanceId,
      ts: Date.now(),
      label,
      reason,
      eventSeq,
      scopeDirs,
      files,
      bytes,
    }
    await storage.set("snapshots", `${this.instanceId}|${id}`, meta)
    return meta
  }

  async list(): Promise<SnapshotMeta[]> {
    return (await storage.listPrefix<SnapshotMeta>("snapshots", `${this.instanceId}|`))
      .map((r) => r.value)
      .sort((a, b) => b.ts - a.ts)
  }

  /** 物理スナップショットからの復元（1 つの BATCH イベントとして記録され、それ自体も Undo 可能） */
  async restore(
    snap: SnapshotMeta,
    bus: VfsCommandBus,
  ): Promise<{ restored: number; removed: number }> {
    let restored = 0
    let removed = 0
    const known = new Set(snap.files.map((f) => f.path))
    await bus.batch(
      "BATCH",
      `スナップショット復元: ${snap.label}`,
      async (tx) => {
        for (const dir of snap.scopeDirs) {
          for (const f of await collectFiles(this.vfs, dir)) {
            if (!known.has(f.path)) {
              await tx.remove(f.path)
              removed++
            }
          }
        }
        for (const f of snap.files) {
          if (!f.backup) continue
          let same = false
          try {
            const st = await this.vfs.stat(f.path)
            same = st.kind === "file" && st.size === f.size && st.lastModified === f.lastModified
          } catch {
            same = false
          }
          if (same) continue
          await tx.write(f.path, await this.store.readBlob(`${snap.id}/${f.path}`))
          restored++
        }
      },
      { allowIrreversible: true },
    )
    return { restored, removed }
  }

  async remove(id: string): Promise<void> {
    await storage.del("snapshots", `${this.instanceId}|${id}`)
    await this.store.remove(id, { recursive: true }).catch(() => undefined)
  }
}
