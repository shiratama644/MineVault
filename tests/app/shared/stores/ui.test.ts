import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const hoisted = vi.hoisted(() => {
  const store = new Map<string, string>()
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
  })
  return { store }
})

import { guard, useUi } from "@shared/stores/ui"
import { DEFAULT_THEME } from "@shared/theme/color"

const initial = useUi.getState()

function fakeDocument() {
  const props = new Map<string, string>()
  return {
    props,
    doc: {
      documentElement: {
        dataset: {} as Record<string, string>,
        style: { colorScheme: "", setProperty: (k: string, v: string) => props.set(k, v) },
      },
      head: { appendChild: (n: unknown) => n },
      querySelector: () => ({ content: "" }),
      createElement: () => ({}),
    },
  }
}

beforeEach(() => {
  hoisted.store.clear()
  useUi.setState({ ...initial, snack: null, confirm: null, lightbox: null, detail: null })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("タブとサブ画面", () => {
  it("タブを切り替え、サブ画面は開くと対象タブへ移り、閉じると null に戻る", () => {
    useUi.getState().setTab("settings")
    expect(useUi.getState().tab).toBe("settings")

    useUi.getState().openSub("content", "dryrun")
    expect(useUi.getState().tab).toBe("content")
    expect(useUi.getState().sub.content).toBe("dryrun")
    expect(useUi.getState().sub.settings).toBeNull()

    useUi.getState().closeSub("content")
    expect(useUi.getState().sub.content).toBeNull()
  })
})

describe("スナックバー（トースト）", () => {
  it("既定は info で、呼び出しごとに新しい id を振る", () => {
    useUi.getState().toast("保存しました")
    const a = useUi.getState().snack
    expect(a).toMatchObject({ message: "保存しました", tone: "info" })

    useUi.getState().toast("失敗", "error", { label: "再試行", run: () => {} })
    const b = useUi.getState().snack
    expect(b?.tone).toBe("error")
    expect(b?.action?.label).toBe("再試行")
    expect(b?.id).toBeGreaterThan(a?.id ?? 0)
  })

  it("閉じると表示を消す", () => {
    useUi.getState().toast("x")
    useUi.getState().dismissSnack()
    expect(useUi.getState().snack).toBeNull()
  })
})

describe("確認ダイアログ（ask / answer）", () => {
  it("ask は要求を保持し、answer の値で解決する", async () => {
    const p = useUi.getState().ask({ title: "削除しますか？", danger: true })
    expect(useUi.getState().confirm?.title).toBe("削除しますか？")
    useUi.getState().answer(true)
    await expect(p).resolves.toBe(true)
    expect(useUi.getState().confirm).toBeNull()
  })

  it("新しい確認が来たら前の確認は「いいえ」で解決される", async () => {
    const first = useUi.getState().ask({ title: "一つ目" })
    const second = useUi.getState().ask({ title: "二つ目" })
    await expect(first).resolves.toBe(false)
    useUi.getState().answer(false)
    await expect(second).resolves.toBe(false)
  })

  it("確認が無いときの answer は何もしない", () => {
    expect(() => useUi.getState().answer(true)).not.toThrow()
    expect(useUi.getState().confirm).toBeNull()
  })
})

describe("ライトボックス・詳細・検索対象", () => {
  it("ライトボックスは既定で先頭を開き、閉じると消える", () => {
    useUi.getState().openLightbox([{ src: "a" }, { src: "b" }])
    expect(useUi.getState().lightbox?.index).toBe(0)
    useUi.getState().openLightbox([{ src: "c" }], 1)
    expect(useUi.getState().lightbox?.index).toBe(1)
    useUi.getState().closeLightbox()
    expect(useUi.getState().lightbox).toBeNull()
  })

  it("プロジェクト詳細は開く・閉じるで状態を保持・解除する", () => {
    useUi.getState().openDetail("sodium", "mods", "w1")
    expect(useUi.getState().detail).toEqual({ idOrSlug: "sodium", category: "mods", worldId: "w1" })
    useUi.getState().closeDetail()
    expect(useUi.getState().detail).toBeNull()
  })

  it("検索対象を差し替える", () => {
    useUi.getState().setSearchTarget({ category: "shaderpacks" })
    expect(useUi.getState().searchTarget).toEqual({ category: "shaderpacks" })
  })
})

describe("テーマ設定", () => {
  it("部分更新を反映し、DOM へ適用して保存する", () => {
    const env = fakeDocument()
    vi.stubGlobal("document", env.doc)
    useUi.getState().setTheme({ mode: "light" })
    expect(useUi.getState().theme).toEqual({ ...DEFAULT_THEME, mode: "light" })
    expect(env.doc.documentElement.dataset.theme).toBe("light")
    expect(hoisted.store.get("mcide.theme")).toContain('"mode":"light"')
  })
})

describe("guard（非同期操作の共通ガード）", () => {
  it("成功時は戻り値を返し、指定があれば成功のトーストを出す", async () => {
    await expect(guard(async () => 7, "完了")).resolves.toBe(7)
    expect(useUi.getState().snack).toMatchObject({ message: "完了", tone: "success" })
  })

  it("成功メッセージが無ければトーストを出さない", async () => {
    useUi.getState().dismissSnack()
    await guard(async () => 1)
    expect(useUi.getState().snack).toBeNull()
  })

  it("中断（AbortError）は無視して undefined を返す", async () => {
    const err = Object.assign(new Error("aborted"), { name: "AbortError" })
    await expect(guard(() => Promise.reject(err))).resolves.toBeUndefined()
    expect(useUi.getState().snack).toBeNull()
  })

  it("Error は例外のメッセージを、それ以外は文字列化した値をエラーのトーストにする", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    await expect(guard(() => Promise.reject(new Error("壊れた")))).resolves.toBeUndefined()
    expect(useUi.getState().snack).toMatchObject({ message: "壊れた", tone: "error" })
    await guard(() => Promise.reject("plain"))
    expect(useUi.getState().snack?.message).toBe("plain")
    expect(spy).toHaveBeenCalled()
  })
})
