/**
 * UI（React コンポーネント）の DOM テスト用ヘルパー。
 * DOM を使うテストは先頭に `// @vitest-environment jsdom` を置き、このファイルを import する。
 * 振る舞いは getByRole / getByLabelText / getByText で確かめ、操作は userEvent で行う。
 */
import "@testing-library/jest-dom/vitest"
import { useDryRun } from "@shared/stores/dryrun"
import { useInstance } from "@shared/stores/instance"
import { useUi } from "@shared/stores/ui"
import { OverlayRootContext } from "@shared/ui/OverlayRoot"
import {
  cleanup,
  type RenderOptions,
  type RenderResult,
  render,
  waitFor,
} from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { afterEach, beforeEach, expect, vi } from "vitest"

/**
 * jsdom に無いブラウザ API の最小スタブ（描画の大きさや可視判定は行わない）。
 * 外部通信ではなく、コンポーネントが参照しても例外にならないための環境補完。
 */
class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = NoopObserver as unknown as typeof ResizeObserver
}
if (typeof globalThis.IntersectionObserver === "undefined") {
  globalThis.IntersectionObserver = NoopObserver as unknown as typeof IntersectionObserver
}

// スクロール位置の変更は見た目だけの処理なので、jsdom では何もしない（例外を避けるための補完）
if (typeof Element.prototype.scrollTo !== "function") {
  Element.prototype.scrollTo = () => {}
}

let overlayRoot: HTMLElement | null = null

/** Dialog / BottomSheet が描画先を持てるよう、アプリフレームと同じくオーバーレイ用の要素を用意する */
function Providers({ children }: { children: ReactNode }) {
  return <OverlayRootContext.Provider value={overlayRoot}>{children}</OverlayRootContext.Provider>
}

export function renderUi(ui: ReactElement, options?: Omit<RenderOptions, "wrapper">): RenderResult {
  overlayRoot = document.createElement("div")
  document.body.append(overlayRoot)
  return render(ui, { ...options, wrapper: Providers })
}

afterEach(() => {
  cleanup()
  overlayRoot?.remove()
  overlayRoot = null
})

/** 各テストの開始時点のストア状態（関数を含む）。テスト間で状態が漏れないよう復元に使う */
const initialInstance = useInstance.getState()
const initialUi = useUi.getState()
const initialDryRun = useDryRun.getState()

/**
 * ストアを初期状態へ戻す（DOM テストに自動適用）。
 * セッション・一覧・通知・確認ダイアログなどがテストをまたいで残らないようにする。
 */
afterEach(() => {
  useInstance.setState(initialInstance, true)
  useUi.setState(initialUi, true)
  useDryRun.setState(initialDryRun, true)
  vi.restoreAllMocks()
})

/**
 * 仮想リスト（useVirtualizer）は表示領域の高さが 0 だと項目を描画しない。
 * jsdom にはレイアウトが無いため、テストの間だけ要素の高さを与える（見た目の検証はしない）。
 * 呼び出したテストブロック（describe）の beforeEach / afterEach で設定と復元を行う。
 */
export function stubLayoutHeight(px = 800): void {
  const targets = ["offsetHeight", "clientHeight"] as const
  const saved = new Map<string, PropertyDescriptor | undefined>()
  beforeEach(() => {
    for (const key of targets) {
      saved.set(key, Object.getOwnPropertyDescriptor(HTMLElement.prototype, key))
      Object.defineProperty(HTMLElement.prototype, key, { configurable: true, get: () => px })
    }
  })
  afterEach(() => {
    for (const key of targets) {
      const original = saved.get(key)
      if (original) Object.defineProperty(HTMLElement.prototype, key, original)
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[key]
    }
    saved.clear()
  })
}

type Observed = { callback: IntersectionObserverCallback; target: Element | null }

/**
 * IntersectionObserver を記録用に差し替える（describe 単位で有効）。
 * 無限読み込みのように「末尾が見えた」時の挙動を、テストから手動で発火して確かめる。
 * 発火は実際の交差判定を模したものではなく、コールバックを直接呼ぶ。
 */
export function recordIntersections() {
  const live: Observed[] = []
  let previous: typeof IntersectionObserver | undefined
  class Recording {
    private readonly entry: Observed
    constructor(callback: IntersectionObserverCallback) {
      this.entry = { callback, target: null }
      live.push(this.entry)
    }
    observe(target: Element) {
      this.entry.target = target
    }
    unobserve() {}
    disconnect() {
      const i = live.indexOf(this.entry)
      if (i >= 0) live.splice(i, 1)
    }
  }
  beforeEach(() => {
    previous = globalThis.IntersectionObserver
    globalThis.IntersectionObserver = Recording as unknown as typeof IntersectionObserver
  })
  afterEach(() => {
    if (previous) globalThis.IntersectionObserver = previous
    live.length = 0
  })
  return {
    /** 監視中（未 disconnect）の対象が「見えた」ことを通知する */
    intersectVisible(): void {
      for (const o of [...live]) {
        if (o.target)
          o.callback(
            [{ isIntersecting: true, target: o.target } as IntersectionObserverEntry],
            {} as IntersectionObserver,
          )
      }
    },
    /** 監視中の対象数 */
    get active(): number {
      return live.length
    },
  }
}

/**
 * 確認ダイアログ（useUi.ask）への応答。
 * 表示は AppShell 内の ConfirmHost が担うため、ここでは ask 要求の内容を返し、選んだ答えを返す。
 */
export async function answerConfirm(ok: boolean) {
  await waitFor(() => expect(useUi.getState().confirm).not.toBeNull())
  const request = useUi.getState().confirm
  useUi.getState().answer(ok)
  return request
}

export { screen, waitFor, within } from "@testing-library/react"
export { default as userEvent } from "@testing-library/user-event"
