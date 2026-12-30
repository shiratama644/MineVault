export type WorkerKind = "analysis" | "hash" | "zip"

export interface TaskCtx {
  progress(p: unknown): void
  cancelled(): boolean
}
export type TaskHandler = (payload: any, ctx: TaskCtx) => Promise<unknown>
export type HandlerMap = Record<string, TaskHandler>

export interface WorkerRequest {
  id: number
  type?: string
  payload?: unknown
  cancel?: boolean
}
export interface WorkerResponse {
  id: number
  progress?: unknown
  result?: unknown
  error?: { message: string; name: string }
  done?: boolean
}

/** Worker 側の共通ディスパッチャ */
export function serve(handlers: HandlerMap): void {
  const cancelled = new Set<number>()
  const scope = self as unknown as {
    onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null
    postMessage(m: WorkerResponse): void
  }
  scope.onmessage = async (e) => {
    const { id, type, payload, cancel } = e.data
    if (cancel) {
      cancelled.add(id)
      return
    }
    const handler = type ? handlers[type] : undefined
    if (!handler) {
      scope.postMessage({
        id,
        done: true,
        error: { message: `未知のタスク: ${type}`, name: "Error" },
      })
      return
    }
    try {
      const result = await handler(payload, {
        progress: (p) => scope.postMessage({ id, progress: p }),
        cancelled: () => cancelled.has(id),
      })
      scope.postMessage({ id, done: true, result })
    } catch (err) {
      const er = err as Error
      scope.postMessage({
        id,
        done: true,
        error: { message: er?.message ?? String(err), name: er?.name ?? "Error" },
      })
    } finally {
      cancelled.delete(id)
    }
  }
}

export function abortError(): Error {
  const e = new Error("キャンセルされました")
  e.name = "AbortError"
  return e
}
