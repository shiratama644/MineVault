import {
  abortError,
  type HandlerMap,
  type WorkerKind,
  type WorkerResponse,
} from "@shared/infra/workers/protocol"
import AnalysisWorker from "./analysis.worker.ts?worker&inline"
import HashWorker from "./hash.worker.ts?worker&inline"
import ZipWorker from "./zip.worker.ts?worker&inline"

/** 専用 Web Worker プール。同時実行数は min(hardwareConcurrency || 2, 4) を上限とする */
export const POOL_SIZE = Math.min(
  (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2,
  4,
)

interface Job {
  id: number
  kind: WorkerKind
  type: string
  payload: unknown
  resolve: (v: unknown) => void
  reject: (e: unknown) => void
  onProgress?: (p: unknown) => void
  signal?: AbortSignal
  transfer?: Transferable[]
}

const ctors: Record<WorkerKind, new () => Worker> = {
  analysis: AnalysisWorker,
  hash: HashWorker,
  zip: ZipWorker,
}
const idle: Record<WorkerKind, Worker[]> = { analysis: [], hash: [], zip: [] }
const queue: Job[] = []
let active = 0
let seq = 1
let workersBroken = false

class WorkerUnavailable extends Error {}

function runOnWorker(w: Worker, job: Job): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let gotMessage = false
    let settled = false
    const cleanup = () => {
      w.onmessage = null
      w.onerror = null
      job.signal?.removeEventListener("abort", onAbort)
    }
    const onAbort = () => {
      if (settled) return
      settled = true
      cleanup()
      w.terminate()
      reject(abortError())
    }
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const m = e.data
      if (m.id !== job.id) return
      gotMessage = true
      if (m.progress !== undefined) {
        job.onProgress?.(m.progress)
        return
      }
      if (!m.done || settled) return
      settled = true
      cleanup()
      idle[job.kind].push(w)
      if (m.error) {
        const err = new Error(m.error.message)
        err.name = m.error.name
        reject(err)
      } else resolve(m.result)
    }
    w.onerror = (ev) => {
      if (settled) return
      settled = true
      cleanup()
      w.terminate()
      reject(
        gotMessage
          ? new Error(ev.message || "Worker でエラーが発生しました")
          : new WorkerUnavailable(ev.message),
      )
    }
    job.signal?.addEventListener("abort", onAbort)
    try {
      w.postMessage({ id: job.id, type: job.type, payload: job.payload }, job.transfer ?? [])
    } catch (e) {
      settled = true
      cleanup()
      idle[job.kind].push(w)
      reject(new WorkerUnavailable(String(e)))
    }
  })
}

const inlineHandlers: Partial<Record<WorkerKind, Promise<HandlerMap>>> = {}
function loadInline(kind: WorkerKind): Promise<HandlerMap> {
  inlineHandlers[kind] ??= (
    kind === "hash"
      ? import("@shared/infra/workers/tasks/hash")
      : kind === "zip"
        ? import("@shared/infra/workers/tasks/zip")
        : import("@shared/infra/workers/tasks/analysis")
  ).then((m) => m.handlers)
  return inlineHandlers[kind]!
}

/** Worker が使えない環境（CSP・クローン不可ハンドル）向けのメインスレッドフォールバック */
async function runInline(job: Job): Promise<unknown> {
  const handlers = await loadInline(job.kind)
  const h = handlers[job.type]
  if (!h) throw new Error(`未知のタスク: ${job.type}`)
  return h(job.payload, {
    progress: (p) => job.onProgress?.(p),
    cancelled: () => !!job.signal?.aborted,
  })
}

async function start(job: Job): Promise<unknown> {
  if (job.signal?.aborted) throw abortError()
  if (!workersBroken) {
    let w: Worker | undefined
    try {
      w = idle[job.kind].pop() ?? new ctors[job.kind]()
    } catch {
      workersBroken = true
    }
    if (w) {
      try {
        return await runOnWorker(w, job)
      } catch (e) {
        if (!(e instanceof WorkerUnavailable)) throw e
      }
    }
  }
  return runInline(job)
}

function pump() {
  while (active < POOL_SIZE && queue.length) {
    const job = queue.shift()!
    active++
    start(job)
      .then(job.resolve, job.reject)
      .finally(() => {
        active--
        pump()
      })
  }
}

export interface RunOptions {
  signal?: AbortSignal
  onProgress?: (p: unknown) => void
  transfer?: Transferable[]
  /** true でキュー先頭へ割り込み（Priority Boost） */
  urgent?: boolean
}

export function runTask<T>(
  kind: WorkerKind,
  type: string,
  payload: unknown,
  opts: RunOptions = {},
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const job: Job = {
      id: seq++,
      kind,
      type,
      payload,
      resolve: resolve as (v: unknown) => void,
      reject,
      onProgress: opts.onProgress,
      signal: opts.signal,
      transfer: opts.transfer,
    }
    if (opts.urgent) queue.unshift(job)
    else queue.push(job)
    pump()
  })
}
