import { detectLoader, fetchLoaderVersions } from "@shared/core/fabric/meta"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { CATEGORIES, type InstanceRecord } from "@shared/types"

/** 起動から解析完了までの段階的パイプライン（Stage 1〜3） */
// ── Stage 1: 即時・軽量なディレクトリ列挙
export async function start(session: InstanceSession): Promise<void> {
  void fetchLoaderVersions().then((l) => {
    session.state.loaderVersions = l.versions
    session.state.loaderSource = l.source
    session.touch("loaderVersions", "loaderSource")
    session.settle()
  })
  session.state.rootEntries = await session.vfs.list("")
  for (const cat of CATEGORIES) await session.scanDir(cat, cat)
  session.state.stage = 1
  session.touch("rootEntries", "nodes", "stage")
  session.flush()
  void session.stage2()
}

// ── Stage 2 / 3: バックグラウンド解析
export async function stage2(session: InstanceSession) {
  try {
    const det = await detectLoader(session.vfs)
    const rec = session.state.record
    const patch: Partial<InstanceRecord> = {
      detectedLoader: det.loader ?? rec.detectedLoader,
      detectedMc: det.mc ?? rec.detectedMc,
    }
    if (rec.loaderMode === "detected") patch.loaderVersion = patch.detectedLoader ?? null
    await session.saveRecord(patch)
  } catch {
    /* 検出失敗は無視（ユーザー選択へフォールバック） */
  }
  await session.loadOverrides()
  for (const n of Object.values(session.state.nodes)) session.enqueue(n)
  session.settle()
}

/** 解析キューの静止を待って診断・照合を進める（多重起動を抑止） */
export function settle(session: InstanceSession) {
  if (session.settleTimer) clearTimeout(session.settleTimer)
  session.settleTimer = setTimeout(() => void session.runSettle(), 250)
}

export async function runSettle(session: InstanceSession) {
  if (session.disposed) return
  if (session.settling) {
    session.settleAgain = true
    return
  }
  session.settling = true
  try {
    await session.queue.whenIdle("meta")
    if (session.state.stage < 2) session.state.stage = 2
    session.touch("stage")
    await session.recomputeDiagnostics()
    await session.queue.whenIdle("hash")
    await session.identify()
    await session.checkUpdates()
    session.state.stage = 3
    session.touch("stage")
    await session.recomputeDiagnostics()
  } catch {
    /* 個別エラーは各処理内で状態へ反映済み */
  } finally {
    session.settling = false
    if (session.settleAgain) {
      session.settleAgain = false
      session.settle()
    }
  }
}
