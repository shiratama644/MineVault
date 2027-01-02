/**
 * HTTP のモック（msw）。外部通信は一切行わず、登録されていない URL へのリクエストは
 * 例外として即座に失敗させる（テストが実ネットワークへ出ないことを保証する）。
 */

import { setupServer } from "msw/node"
import { afterAll, afterEach, beforeAll } from "vitest"

export const server = setupServer()

/** そのテストファイルで msw を有効にする。ファイル先頭で 1 回呼ぶ */
export function setupMockServer(): void {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: "error" })
  })
  afterEach(() => {
    server.resetHandlers()
  })
  afterAll(() => {
    server.close()
  })
}
