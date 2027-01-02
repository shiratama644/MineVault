import {
  applyKvEdits,
  detectFormat,
  formatConfig,
  hasComments,
  isTreeFormat,
  parseKvLines,
  parseTree,
  serializeTree,
  validateConfig,
} from "@shared/lib/parsers/configFormats"
import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import { alnumArb, configKeyArb } from "../../support/arbitraries"

describe("detectFormat", () => {
  it("拡張子（大文字小文字を問わない）から形式を判定する", () => {
    expect(detectFormat("config/A.JSON5")).toBe("json5")
    expect(detectFormat("config/a.json")).toBe("json")
    expect(detectFormat("pack.mcmeta")).toBe("json")
    expect(detectFormat("a.toml")).toBe("toml")
    expect(detectFormat("server.properties")).toBe("properties")
    expect(detectFormat("mod.cfg")).toBe("cfg")
  })

  it("対象外の拡張子は null を返す", () => {
    expect(detectFormat("readme.txt")).toBeNull()
    expect(detectFormat("noext")).toBeNull()
  })
})

describe("validateConfig", () => {
  it("正しい JSON・JSON5（コメント付き JSON を含む）・TOML を受理する", () => {
    expect(validateConfig("json", '{"a":1}')).toEqual({ ok: true })
    expect(validateConfig("json", '{ // comment\n "a": 1 }').ok).toBe(true)
    expect(validateConfig("json5", "{a: 1, b: 'x'}").ok).toBe(true)
    expect(validateConfig("toml", "a = 1\n[s]\nb = 2").ok).toBe(true)
  })

  it("壊れた JSON・TOML は ok=false とメッセージを返す", () => {
    const j = validateConfig("json", '{"a":')
    expect(j.ok).toBe(false)
    expect(j.message).toEqual(expect.any(String))
    const t = validateConfig("toml", "a = ")
    expect(t.ok).toBe(false)
    expect(t.message).toEqual(expect.any(String))
  })

  it("JSON5 の構文エラーも ok=false になる", () => {
    expect(validateConfig("json5", "{a: }").ok).toBe(false)
  })

  it("properties と cfg は構文検査をしない（常に ok）", () => {
    expect(validateConfig("properties", "@@@ not structured")).toEqual({ ok: true })
    expect(validateConfig("cfg", "x")).toEqual({ ok: true })
  })
})

describe("parseKvLines", () => {
  it("キーと値を行番号付きで取り出し、コメント行は無視する", () => {
    const lines = parseKvLines("a=1\n# comment\nb: two\n")
    expect(lines).toEqual([
      { line: 0, key: "a", value: "1", section: undefined },
      { line: 2, key: "b", value: "two", section: undefined },
    ])
  })

  it("[section] と name { ... } のブロック内では section を付け、} で解除する", () => {
    const lines = parseKvLines("top=1\n[sec]\nk = v\n}\nafter=2\nblk {\ninner=3\n}\n")
    expect(lines.map((l) => [l.key, l.section])).toEqual([
      ["top", undefined],
      ["k", "sec"],
      ["after", undefined],
      ["inner", "blk"],
    ])
  })

  it("空行と CRLF を扱う", () => {
    const lines = parseKvLines("x=1\r\n\r\ny=2")
    expect(lines.map((l) => [l.line, l.key, l.value])).toEqual([
      [0, "x", "1"],
      [2, "y", "2"],
    ])
  })
})

describe("applyKvEdits", () => {
  it("指定行の値だけを差し替え、他の行・インデントを保つ", () => {
    const out = applyKvEdits("a=1\n  b = 2\nc=3", new Map([[1, "9"]]))
    expect(out).toBe("a=1\n  b = 9\nc=3")
  })

  it("改行コードが CRLF なら CRLF で結合する", () => {
    expect(applyKvEdits("a=1\r\nb=2", new Map([[0, "5"]]))).toBe("a=5\r\nb=2")
  })

  it("キーと値に当たらない行は編集指定があっても変えない", () => {
    expect(applyKvEdits("# only comment", new Map([[0, "x"]]))).toBe("# only comment")
  })
})

describe("木構造形式（JSON / JSON5 / TOML）", () => {
  it("isTreeFormat は木構造で扱える形式だけ true", () => {
    expect(isTreeFormat("json")).toBe(true)
    expect(isTreeFormat("json5")).toBe(true)
    expect(isTreeFormat("toml")).toBe(true)
    expect(isTreeFormat("properties")).toBe(false)
    expect(isTreeFormat("cfg")).toBe(false)
  })

  it("parseTree は JSON が壊れていても JSON5 として読める", () => {
    expect(parseTree("json", "{a:1}")).toEqual({ a: 1 })
    expect(parseTree("json", '{"a":1}')).toEqual({ a: 1 })
    expect(parseTree("json5", "{a:'x'}")).toEqual({ a: "x" })
    expect(parseTree("toml", "a = 1")).toEqual({ a: 1 })
  })

  it("serializeTree は元のインデントと末尾改行を再現する", () => {
    expect(serializeTree("json", { a: 1 }, '{\n  "x":1\n}\n')).toBe('{\n  "a": 1\n}\n')
    expect(serializeTree("json", { a: 1 }, '{\n\t"x":1}')).toBe('{\n\t"a": 1\n}')
    expect(serializeTree("json", { a: 1 }, "{}")).toBe('{\n  "a": 1\n}')
  })

  it("serializeTree は TOML と JSON5 も出力する", () => {
    expect(serializeTree("toml", { a: 1 }, "x")).toContain("a = 1")
    expect(serializeTree("json5", { a: 1 }, "{}\n").endsWith("\n")).toBe(true)
  })

  it("hasComments はコメントの有無を形式ごとに判定する", () => {
    expect(hasComments("toml", "# c\na = 1")).toBe(true)
    expect(hasComments("toml", "a = 1 # c")).toBe(true)
    expect(hasComments("toml", "a = 1")).toBe(false)
    expect(hasComments("json5", "// x\n{}")).toBe(true)
    expect(hasComments("json", "/* x */ {}")).toBe(true)
    expect(hasComments("json", "{}")).toBe(false)
    expect(hasComments("properties", "# x")).toBe(false)
  })

  it("formatConfig は木構造形式だけを整形し、それ以外は原文を返す", () => {
    expect(formatConfig("json", '{"a":1,"b":[2,3]}')).toBe(
      JSON.stringify({ a: 1, b: [2, 3] }, null, 2),
    )
    expect(formatConfig("properties", "a=1")).toBe("a=1")
  })
})

describe("設定ファイルの編集（性質）", () => {
  it("編集が無ければ、行単位の書き戻しは入力をそのまま返す", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ maxLength: 30 }).filter((s) => !/[\r\n]/.test(s))),
        (lines) => {
          const text = lines.join("\n")
          expect(applyKvEdits(text, new Map())).toBe(text)
        },
      ),
    )
  })

  it("指定した行の値だけが変わり、キーと他の行は保たれる", () => {
    const entry = fc.record({ key: configKeyArb, value: alnumArb })
    fc.assert(
      fc.property(
        fc.array(entry, { minLength: 1, maxLength: 6 }),
        alnumArb,
        (entries, newValue) => {
          const text = entries.map((e) => `${e.key}=${e.value}`).join("\n")
          const target = entries.length - 1
          const out = applyKvEdits(text, new Map([[target, newValue]]))
          const parsed = parseKvLines(out)
          expect(parsed).toHaveLength(entries.length)
          parsed.forEach((line, i) => {
            expect(line.key).toBe(entries[i].key)
            expect(line.value).toBe(i === target ? newValue : entries[i].value)
          })
        },
      ),
    )
  })
})
