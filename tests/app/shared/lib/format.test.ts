import {
  DIFFICULTIES,
  errMsg,
  formatBytes,
  formatCount,
  formatDate,
  formatDateTime,
  formatRelative,
  GAME_TYPES,
  uid,
} from "@shared/lib/format"
import { cn } from "@shared/lib/utils"
import * as fc from "fast-check"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

describe("formatBytes", () => {
  it("未定義と非有限値は長音記号を返す", () => {
    expect(formatBytes(undefined)).toBe("—")
    expect(formatBytes(Number.NaN)).toBe("—")
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe("—")
  })

  it("1024 未満はバイト単位のまま表示する", () => {
    expect(formatBytes(0)).toBe("0 B")
    expect(formatBytes(1023)).toBe("1023 B")
  })

  it("単位を繰り上げ、1 桁は小数点 1 位、100 以上は整数で表示する", () => {
    expect(formatBytes(1024)).toBe("1.0 KB")
    expect(formatBytes(1536)).toBe("1.5 KB")
    expect(formatBytes(100 * 1024)).toBe("100 KB")
    expect(formatBytes(1024 ** 3)).toBe("1.0 GB")
    expect(formatBytes(1024 ** 4)).toBe("1.0 TB")
  })

  it("最大単位（TB）を超えても TB のまま数値を増やす", () => {
    expect(formatBytes(1024 ** 5)).toBe("1024 TB")
  })
})

describe("formatCount", () => {
  it("1 万未満はロケール区切りで表示する", () => {
    expect(formatCount(999)).toBe("999")
    expect(formatCount(1234)).toBe("1,234")
  })

  it("1 万以上は万、1 億以上は億の単位にする", () => {
    expect(formatCount(12345)).toBe("1.2万")
    expect(formatCount(1.5e6)).toBe("150万")
    expect(formatCount(2.5e8)).toBe("2.5億")
  })
})

describe("日時の整形", () => {
  it("空・無効な入力は長音記号を返す", () => {
    expect(formatDateTime(undefined)).toBe("—")
    expect(formatDateTime(0)).toBe("—")
    expect(formatDateTime("not a date")).toBe("—")
    expect(formatDate(undefined)).toBe("—")
    expect(formatDate("not a date")).toBe("—")
  })

  it("日時と日付をそれぞれ ja-JP 形式で返す", () => {
    const ts = new Date(2026, 11, 29, 9, 5).getTime()
    expect(formatDateTime(ts)).toMatch(/2026\/12\/29 09:05/)
    expect(formatDate(ts)).toMatch(/2026\/12\/29/)
    expect(formatDate(ts)).not.toMatch(/09:05/)
  })
})

describe("formatRelative", () => {
  const NOW = new Date(2026, 11, 29, 12, 0, 0).getTime()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it("空・無効な入力は長音記号を返す", () => {
    expect(formatRelative(undefined)).toBe("—")
    expect(formatRelative("garbage")).toBe("—")
  })

  it("経過時間を段階ごとの単位で返す", () => {
    expect(formatRelative(NOW - 10 * 1000)).toBe("たった今")
    expect(formatRelative(NOW - 5 * 60 * 1000)).toBe("5分前")
    expect(formatRelative(NOW - 3 * 3600 * 1000)).toBe("3時間前")
    expect(formatRelative(NOW - 4 * 86400 * 1000)).toBe("4日前")
    expect(formatRelative(NOW - 65 * 86400 * 1000)).toBe("2か月前")
    expect(formatRelative(NOW - 800 * 86400 * 1000)).toBe("2年前")
  })

  it("未来の時刻（負の経過）は「たった今」に丸める", () => {
    expect(formatRelative(NOW + 60 * 1000)).toBe("たった今")
  })
})

describe("uid", () => {
  it("接頭辞を付け、呼び出しごとに異なる値を返す", () => {
    const a = uid("mod-")
    const b = uid("mod-")
    expect(a.startsWith("mod-")).toBe(true)
    expect(a).not.toBe(b)
  })

  it("接頭辞を省略するとランダム部分だけを返す", () => {
    expect(uid()).toMatch(/^[0-9a-z]+$/)
  })

  it("crypto が使えない環境でも Math.random で値を生成する", () => {
    const original = globalThis.crypto
    vi.stubGlobal("crypto", undefined)
    try {
      expect(uid("x-")).toMatch(/^x-[0-9a-z]+$/)
    } finally {
      vi.stubGlobal("crypto", original)
    }
  })
})

describe("errMsg", () => {
  it("Error はメッセージ、文字列はそのまま、その他は JSON で返す", () => {
    expect(errMsg(new Error("boom"))).toBe("boom")
    expect(errMsg("plain")).toBe("plain")
    expect(errMsg({ code: 7 })).toBe('{"code":7}')
  })
})

describe("定数", () => {
  it("ゲームモードと難易度の選択肢を仕様どおりの順で持つ", () => {
    expect(GAME_TYPES).toEqual(["サバイバル", "クリエイティブ", "アドベンチャー", "スペクテイター"])
    expect(DIFFICULTIES).toEqual(["ピースフル", "イージー", "ノーマル", "ハード"])
  })
})

describe("cn（クラス名の結合と Tailwind の競合解消）", () => {
  it("条件付きクラスを除外し、後勝ちで Tailwind の競合を解消する", () => {
    expect(cn("p-2", false, null, "text-sm", undefined)).toBe("p-2 text-sm")
    expect(cn("p-2", "p-4")).toBe("p-4")
    expect(cn({ hidden: true, flex: false })).toBe("hidden")
  })
})

describe("formatBytes（性質）", () => {
  it("有限な非負の値は常に「数値 + 単位」の形になり、1024 未満はバイト表記のまま", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), (n) => {
        const out = formatBytes(n)
        expect(out).toMatch(/^\d+(\.\d)? (B|KB|MB|GB|TB)$/)
        if (n < 1024) expect(out).toBe(`${n} B`)
      }),
    )
  })
})
