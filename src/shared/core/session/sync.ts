import { hashBlob } from "@shared/core/modrinth/download"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import {
  rollbackJournal,
  type SyncCallbacks,
  type SyncPlan,
  type SyncReport,
  SyncTransactionManager,
} from "@shared/core/sync/SyncTransactionManager"
import { storage } from "@shared/infra/storage/db"

/** 実フォルダへの 2 フェーズ同期とロールバック */
// ── 2 フェーズ同期（FSA）
export function syncManager(session: InstanceSession) {
  return new SyncTransactionManager(session.vfs, session.base, {
    instanceId: session.id,
    rollbackStore: session.rollbackStore,
    hash: (blob) => hashBlob(blob, { urgent: true }),
    expectedHashes: (path) => {
      const n = session.state.nodes[path]
      const k = session.knownHashes.get(path)
      return n?.modrinth && k ? k : session.vfs.remoteRef(path)
    },
    baseline: (path) => session.baseline.get(path),
    isScanned: (dir) => session.scanned.has(dir),
  })
}

export function buildSyncPlan(session: InstanceSession): Promise<SyncPlan> {
  return session.syncManager().plan()
}

export async function runSync(
  session: InstanceSession,
  plan: SyncPlan,
  cb: SyncCallbacks,
): Promise<SyncReport> {
  const report = await session.syncManager().run(plan, cb)
  if (report.ok) {
    await session.vfs.reset()
    session.baseline.clear()
    await session.bus.mark("SYNC", `実フォルダへ同期（${report.committed} 件）`, undefined, false)
    session.state.events = [...session.log.list()]
    await session.rescan()
  }
  if (report.rolledBack) {
    // ロールバックで書き戻したファイルは更新日時が変わるため、基準の指紋を取り直す
    await session.vfs.refreshBaseFingerprints()
    session.baseline.clear()
  }
  session.touch("pendingCount", "events", "nodes")
  return report
}

export async function discardPending(session: InstanceSession): Promise<void> {
  await session.vfs.reset()
  await session.rescan()
  session.touch("pendingCount")
}

export function lastJournal(session: InstanceSession) {
  return SyncTransactionManager.loadJournal(session.id)
}

/** 直前の同期（または中断された同期）を RollbackJournal から巻き戻す */
export async function revertLastSync(session: InstanceSession): Promise<string[]> {
  const j = await session.lastJournal()
  if (!j || j.status === "rolled-back") return ["取り消せる同期がありません"]
  const wasCommitted = j.status === "committed"
  const errors = await rollbackJournal(j, session.base, session.rollbackStore)
  await storage.set("kv", `journal:${session.id}`, j)
  if (wasCommitted && !errors.length) {
    // 同期ごと巻き戻したので、その同期に含まれていた操作を「取り消し済み」として履歴と実状態を一致させる
    const evs = session.log.list()
    let i = evs.length - 1
    while (i >= 0 && !(evs[i].type === "SYNC" && !evs[i].undone)) i--
    for (let k = i; k >= 0; k--) {
      const e = evs[k]
      if (k !== i && e.type === "SYNC" && !e.undone) break
      if (!e.undone) {
        e.undone = true
        await session.log.update(e)
      }
    }
    session.state.events = [...evs]
    session.touch("events")
  }
  session.baseline.clear()
  await session.rescan()
  return errors
}
