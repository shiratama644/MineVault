export interface QueueJob {
  key: string
  group: string
  /** 0 = 高（ユーザー操作）/ 1 = 中（Stage 2）/ 2 = 低（Stage 3・アイドル時） */
  priority: number
  bytes: number
  run(signal: AbortSignal): Promise<void>
}

export interface QueueProgress {
  state: "running" | "paused" | "idle"
  done: number
  total: number
  bytesDone: number
  bytesTotal: number
  current?: string
}

const idle = (fn: () => void) => {
  const ric = (
    globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
  ).requestIdleCallback
  if (ric) ric(fn, { timeout: 600 })
  else setTimeout(fn, 24)
}

/** 優先度付きバックグラウンド解析キュー（一時停止・キャンセル・Priority Boost 対応） */
export class AnalysisQueue {
  private jobs: QueueJob[] = []
  private keys = new Set<string>()
  private running = 0
  private paused = false
  private ac = new AbortController()
  private done = 0
  private total = 0
  private bytesDone = 0
  private bytesTotal = 0
  private groupCount = new Map<string, number>()
  private waiters: { group: string | null; resolve: () => void }[] = []

  constructor(
    private concurrency: number,
    private onProgress: (p: QueueProgress) => void,
  ) {}

  add(job: QueueJob): void {
    if (this.keys.has(job.key)) return
    this.keys.add(job.key)
    this.jobs.push(job)
    this.total++
    this.bytesTotal += job.bytes
    this.groupCount.set(job.group, (this.groupCount.get(job.group) ?? 0) + 1)
    this.emit()
    this.pump()
  }

  /** 対象ジョブをキュー先頭へ昇格させる */
  boost(pred: (job: QueueJob) => boolean): void {
    let hit = false
    for (const j of this.jobs) {
      if (pred(j) && j.priority > 0) {
        j.priority = 0
        hit = true
      }
    }
    if (hit) this.pump()
  }

  pause(): void {
    this.paused = true
    this.emit()
  }
  resume(): void {
    this.paused = false
    this.emit()
    this.pump()
  }
  get isPaused() {
    return this.paused
  }

  cancel(): void {
    this.ac.abort()
    this.ac = new AbortController()
    for (const j of this.jobs) this.finish(j, true)
    this.jobs = []
    this.paused = false
    this.check()
  }

  whenIdle(group: string | null = null): Promise<void> {
    if (group ? !this.groupCount.get(group) : !this.running && !this.jobs.length)
      return Promise.resolve()
    return new Promise((resolve) => this.waiters.push({ group, resolve }))
  }

  private finish(job: QueueJob, skipped = false) {
    this.keys.delete(job.key)
    this.done++
    this.bytesDone += job.bytes
    const c = (this.groupCount.get(job.group) ?? 1) - 1
    if (c <= 0) this.groupCount.delete(job.group)
    else this.groupCount.set(job.group, c)
    if (!skipped) this.emit(job.key)
  }

  private check() {
    this.waiters = this.waiters.filter((w) => {
      const ready = w.group ? !this.groupCount.get(w.group) : !this.running && !this.jobs.length
      if (ready) w.resolve()
      return !ready
    })
    if (!this.running && !this.jobs.length) {
      this.done = this.total = this.bytesDone = this.bytesTotal = 0
      this.onProgress({ state: "idle", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 })
    }
  }

  private emit(current?: string) {
    if (!this.total) return
    this.onProgress({
      state: this.paused ? "paused" : "running",
      done: this.done,
      total: this.total,
      bytesDone: this.bytesDone,
      bytesTotal: this.bytesTotal,
      current,
    })
  }

  private pump() {
    if (this.paused) return
    while (this.running < this.concurrency && this.jobs.length) {
      let best = 0
      for (let i = 1; i < this.jobs.length; i++)
        if (this.jobs[i].priority < this.jobs[best].priority) best = i
      const [job] = this.jobs.splice(best, 1)
      this.running++
      const signal = this.ac.signal
      const start = () => {
        ;(signal.aborted ? Promise.resolve() : job.run(signal))
          .catch(() => undefined)
          .finally(() => {
            this.running--
            this.finish(job)
            this.check()
            this.pump()
          })
      }
      if (job.priority >= 2) idle(start)
      else start()
    }
  }
}
