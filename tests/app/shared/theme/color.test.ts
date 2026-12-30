import {
  applyTheme,
  DEFAULT_SEED,
  DEFAULT_THEME,
  isDark,
  loadTheme,
  SEED_PRESETS,
  saveTheme,
  type ThemeSettings,
} from "@shared/theme/color"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type Store = Map<string, string>

/** applyTheme が触る DOM の最小スタブ（documentElement・head・meta） */
function fakeDocument() {
  const props = new Map<string, string>()
  const meta: { name?: string; content?: string } & Record<string, unknown> = {}
  const head = { appended: [] as unknown[], appendChild: vi.fn((n: unknown) => n) }
  const root = {
    style: {
      colorScheme: "",
      setProperty: vi.fn((k: string, v: string) => props.set(k, v)),
    },
    dataset: {} as Record<string, string>,
  }
  const doc = {
    documentElement: root,
    head,
    querySelector: vi.fn(() => null as unknown),
    createElement: vi.fn(() => ({ ...meta })),
  }
  return { doc, props, root, head }
}

const HEX = /^#[0-9a-f]{6}$/i

describe("isDark", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("dark は常に真、light は常に偽", () => {
    expect(isDark({ ...DEFAULT_THEME, mode: "dark" })).toBe(true)
    expect(isDark({ ...DEFAULT_THEME, mode: "light" })).toBe(false)
  })

  it("system は端末の配色設定に従い、matchMedia が無ければライトとみなす", () => {
    const sys: ThemeSettings = { ...DEFAULT_THEME, mode: "system" }
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("dark") }))
    expect(isDark(sys)).toBe(true)
    vi.stubGlobal("matchMedia", () => ({ matches: false }))
    expect(isDark(sys)).toBe(false)
    vi.unstubAllGlobals()
    expect(isDark(sys)).toBe(false)
  })
})

describe("applyTheme", () => {
  let env: ReturnType<typeof fakeDocument>

  beforeEach(() => {
    env = fakeDocument()
    vi.stubGlobal("document", env.doc)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("M3 のロール色を CSS 変数として 16 進数で書き込む", () => {
    applyTheme({ ...DEFAULT_THEME, mode: "dark" })
    const primary = env.props.get("--md-sys-color-primary")
    expect(primary).toMatch(HEX)
    expect(env.props.get("--md-sys-color-on-primary-container")).toMatch(HEX)
    expect(env.props.get("--md-sys-color-surface-container-highest")).toMatch(HEX)
  })

  it("ダーク・ライトで data-theme と color-scheme を切り替え、ステータス色を書き込む", () => {
    applyTheme({ ...DEFAULT_THEME, mode: "light" })
    expect(env.root.dataset.theme).toBe("light")
    expect(env.root.style.colorScheme).toBe("light")
    const lightPrimary = env.props.get("--md-sys-color-primary")
    expect(env.props.get("--app-color-success")).toMatch(HEX)
    expect(env.props.get("--app-color-warning-container")).toMatch(HEX)
    expect(env.props.get("--app-color-on-info")).toMatch(HEX)

    applyTheme({ ...DEFAULT_THEME, mode: "dark" })
    expect(env.root.dataset.theme).toBe("dark")
    expect(env.root.style.colorScheme).toBe("dark")
    expect(env.props.get("--md-sys-color-primary")).not.toBe(lightPrimary)
  })

  it("シードが不正な形式なら既定のシードへ戻す（例外にしない）", () => {
    applyTheme({ ...DEFAULT_THEME, seed: "not-a-color" })
    const fallback = env.props.get("--md-sys-color-primary")
    applyTheme({ ...DEFAULT_THEME, seed: DEFAULT_SEED })
    expect(env.props.get("--md-sys-color-primary")).toBe(fallback)
  })

  it("全バリアント（tonalSpot・expressive・vibrant・fidelity）で配色を生成する", () => {
    for (const variant of ["tonalSpot", "expressive", "vibrant", "fidelity"] as const) {
      applyTheme({ ...DEFAULT_THEME, variant })
      expect(env.props.get("--md-sys-color-primary")).toMatch(HEX)
    }
  })

  it("theme-color の meta を作成し、既存があれば再利用する", () => {
    applyTheme(DEFAULT_THEME)
    expect(env.doc.createElement).toHaveBeenCalledWith("meta")
    expect(env.head.appended).toEqual([])
    expect(env.head.appendChild).toHaveBeenCalledTimes(1)

    const existing = { content: "" }
    env.doc.querySelector.mockReturnValueOnce(existing as unknown)
    applyTheme(DEFAULT_THEME)
    expect(existing.content).toMatch(HEX)
    expect(env.head.appendChild).toHaveBeenCalledTimes(1)
  })

  it("DOM の操作が失敗しても例外を外へ出さず、警告を出す", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    env.root.style.setProperty = vi.fn(() => {
      throw new Error("boom")
    })
    expect(() => applyTheme(DEFAULT_THEME)).not.toThrow()
    expect(warn).toHaveBeenCalled()
  })
})

describe("seedFromImage", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("画像を読めない場合も object URL を必ず解放して失敗を伝える", async () => {
    const created = "blob:test"
    const revoke = vi.fn()
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => created), revokeObjectURL: revoke })
    vi.stubGlobal(
      "Image",
      class {
        src = ""
        decode() {
          return Promise.reject(new Error("decode failed"))
        }
      },
    )
    const { seedFromImage } = await import("@shared/theme/color")
    await expect(seedFromImage(new Blob(["x"]))).rejects.toThrow("decode failed")
    expect(revoke).toHaveBeenCalledWith(created)
  })
})

describe("テーマの保存と読み込み（localStorage）", () => {
  let store: Store

  beforeEach(() => {
    store = new Map()
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("保存が無ければ既定値、保存があれば既定値に上書きして返す", () => {
    expect(loadTheme()).toEqual(DEFAULT_THEME)
    store.set("mcide.theme", JSON.stringify({ mode: "light", variant: "vibrant" }))
    expect(loadTheme()).toEqual({ ...DEFAULT_THEME, mode: "light", variant: "vibrant" })
  })

  it("壊れた JSON は既定値へフォールバックする", () => {
    store.set("mcide.theme", "{broken")
    expect(loadTheme()).toEqual(DEFAULT_THEME)
  })

  it("保存した設定は読み込みで同じ値に戻る", () => {
    const t: ThemeSettings = {
      seed: "#2f7dd1",
      mode: "system",
      variant: "expressive",
      source: "custom",
    }
    saveTheme(t)
    expect(loadTheme()).toEqual(t)
  })

  it("保存に失敗しても例外にしない（ストレージ満杯など）", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota")
      },
    })
    expect(() => saveTheme(DEFAULT_THEME)).not.toThrow()
  })

  it("読み込みに失敗しても既定値を返す", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied")
      },
    })
    expect(loadTheme()).toEqual(DEFAULT_THEME)
  })
})

describe("定数", () => {
  it("既定のシードは選択肢に含まれる", () => {
    expect(SEED_PRESETS).toContain(DEFAULT_SEED)
    expect(DEFAULT_THEME.seed).toBe(DEFAULT_SEED)
  })
})
