/**
 * UI（React コンポーネント）の DOM テスト用ヘルパー。
 * DOM を使うテストは先頭に `// @vitest-environment jsdom` を置き、このファイルを import する。
 * 振る舞いは getByRole / getByLabelText / getByText で確かめ、操作は userEvent で行う。
 */
import "@testing-library/jest-dom/vitest"
import { OverlayRootContext } from "@shared/ui/OverlayRoot"
import { cleanup, type RenderOptions, type RenderResult, render } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { afterEach } from "vitest"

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

export { screen, waitFor, within } from "@testing-library/react"
export { default as userEvent } from "@testing-library/user-event"
