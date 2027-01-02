// Node 上のコア結合テスト用: Worker プールをインライン実行へ差し替える
import { handlers as analysis } from "@shared/infra/workers/tasks/analysis"
import { handlers as hash } from "@shared/infra/workers/tasks/hash"
import { handlers as zip } from "@shared/infra/workers/tasks/zip"

export const POOL_SIZE = 2
const all = { ...analysis, ...hash, ...zip }

export function runTask<T>(
  _kind: string,
  type: string,
  payload: unknown,
  opts: { onProgress?: (p: unknown) => void; signal?: AbortSignal } = {},
): Promise<T> {
  return all[type](payload, {
    progress: (p) => opts.onProgress?.(p),
    cancelled: () => !!opts.signal?.aborted,
  }) as Promise<T>
}
