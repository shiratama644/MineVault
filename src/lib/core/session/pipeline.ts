import { detectLoader, fetchLoaderVersions } from "@/lib/core/fabric/meta"
import { CATEGORIES, type InstanceRecord } from "@/types"
import type { InstanceSession } from "./InstanceSession"

/** 起動から解析完了までの段階的パイプライン（Stage 1〜3） */
// ── Stage 1: 即時・軽量なディレクトリ列挙
export async function start(s: InstanceSession): Promise<void> {
  void fetchLoaderVersions().then((l) => {
    s.state.loaderVersions = l.versions
    s.state.loaderSource = l.source
    s.touch("loaderVersions", "loaderSource")
    s.settle()
  })
  s.state.rootEntries = await s.vfs.list("")
  for (const cat of CATEGORIES) await s.scanDir(cat, cat)
  s.state.stage = 1
  s.touch("rootEntries", "nodes", "stage")
  s.flush()
  void s.stage2()
}

// ── Stage 2 / 3: バックグラウンド解析
export async function stage2(s: InstanceSession) {
  try {
    const det = await detectLoader(s.vfs)
    const rec = s.state.record
    const patch: Partial<InstanceRecord> = {
      detectedLoader: det.loader ?? rec.detectedLoader,
      detectedMc: det.mc ?? rec.detectedMc,
    }
    if (rec.loaderMode === "detected") patch.loaderVersion = patch.detectedLoader ?? null
    await s.saveRecord(patch)
  } catch {
    /* 検出失敗は無視（ユーザー選択へフォールバック） */
  }
  await s.loadOverrides()
  for (const n of Object.values(s.state.nodes)) s.enqueue(n)
  s.settle()
}

/** 解析キューの静止を待って診断・照合を進める（多重起動を抑止） */
export function settle(s: InstanceSession) {
  if (s.settleTimer) clearTimeout(s.settleTimer)
  s.settleTimer = setTimeout(() => void s.runSettle(), 250)
}

export async function runSettle(s: InstanceSession) {
  if (s.disposed) return
  if (s.settling) {
    s.settleAgain = true
    return
  }
  s.settling = true
  try {
    await s.queue.whenIdle("meta")
    if (s.state.stage < 2) s.state.stage = 2
    s.touch("stage")
    await s.recomputeDiagnostics()
    await s.queue.whenIdle("hash")
    await s.identify()
    await s.checkUpdates()
    s.state.stage = 3
    s.touch("stage")
    await s.recomputeDiagnostics()
  } catch {
    /* 個別エラーは各処理内で状態へ反映済み */
  } finally {
    s.settling = false
    if (s.settleAgain) {
      s.settleAgain = false
      s.settle()
    }
  }
}
