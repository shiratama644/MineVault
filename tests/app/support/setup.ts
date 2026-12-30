/**
 * 全テスト共通の決定論的設定（vite.config.ts の test.setupFiles）。
 * 乱数の種を固定し、失敗を毎回同じ入力で再現できるようにする。
 * 乱数を使うときは必ずこの種を前提にし、Math.random や Date.now に依存する検証を書かない。
 */
import { faker } from "@faker-js/faker"
import { configureGlobal } from "fast-check"
import { beforeEach } from "vitest"

export const TEST_SEED = 20261229

configureGlobal({ seed: TEST_SEED, numRuns: 100 })

beforeEach(() => {
  faker.seed(TEST_SEED)
})
