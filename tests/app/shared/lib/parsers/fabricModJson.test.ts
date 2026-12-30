import { normalizeDeps, parseFabricModJson } from "@shared/lib/parsers/fabricModJson"
import { describe, expect, it } from "vitest"

const minimal = { id: "demo", version: "1.0.0" }
const withJson = (extra: object) => JSON.stringify({ ...minimal, ...extra })

describe("parseFabricModJson", () => {
  it("必須の id と version だけでも ParsedMod を組み立てる", () => {
    const { mod, jars } = parseFabricModJson(JSON.stringify(minimal))
    expect(mod).toMatchObject({ id: "demo", version: "1.0.0", provides: [], nested: [] })
    expect(mod.depends).toEqual({})
    expect(jars).toEqual([])
  })

  it("id が空、または欠けている場合はスキーマ違反として例外にする", () => {
    expect(() => parseFabricModJson(JSON.stringify({ id: "", version: "1" }))).toThrow()
    expect(() => parseFabricModJson(JSON.stringify({ version: "1" }))).toThrow()
    expect(() => parseFabricModJson(JSON.stringify({ id: "a" }))).toThrow()
  })

  it("icon が文字列なら先頭の ./ や / を除いて返す", () => {
    expect(parseFabricModJson(withJson({ icon: "./assets/icon.png" })).mod.iconPath).toBe(
      "assets/icon.png",
    )
    expect(parseFabricModJson(withJson({ icon: "/icon.png" })).mod.iconPath).toBe("icon.png")
  })

  it("icon がサイズ別の対応表なら最大サイズのアイコンを選ぶ", () => {
    const icon = { "16": "a16.png", "128": "a128.png", "64": "a64.png" }
    expect(parseFabricModJson(withJson({ icon })).mod.iconPath).toBe("a128.png")
  })

  it("authors は文字列と {name} の両方を受け、名前の無い要素は除く", () => {
    const authors = ["Alice", { name: "Bob" }, { contact: "x" }, 42]
    expect(parseFabricModJson(withJson({ authors })).mod.authors).toEqual(["Alice", "Bob"])
  })

  it("license が配列なら ', ' で連結する", () => {
    expect(parseFabricModJson(withJson({ license: ["MIT", "CC0"] })).mod.license).toBe("MIT, CC0")
    expect(parseFabricModJson(withJson({ license: "Apache-2.0" })).mod.license).toBe("Apache-2.0")
  })

  it("依存関係のマップを正規化して ParsedMod に載せる", () => {
    const { mod } = parseFabricModJson(
      withJson({
        depends: { fabricloader: ">=0.14.0", java: [">=17", 5] },
        breaks: { sodium: "<0.5" },
        conflicts: { foo: ["1.x"] },
        recommends: { bar: "*" },
        suggests: { baz: "*" },
        provides: ["demo-alias"],
      }),
    )
    expect(mod.depends).toEqual({ fabricloader: [">=0.14.0"], java: [">=17"] })
    expect(mod.breaks).toEqual({ sodium: ["<0.5"] })
    expect(mod.conflicts).toEqual({ foo: ["1.x"] })
    expect(mod.recommends).toEqual({ bar: ["*"] })
    expect(mod.suggests).toEqual({ baz: ["*"] })
    expect(mod.provides).toEqual(["demo-alias"])
  })

  it("jars のパスは先頭の ./ や / を除いて返す", () => {
    const { jars } = parseFabricModJson(
      withJson({ jars: [{ file: "./META-INF/jars/a.jar" }, { file: "/b.jar" }] }),
    )
    expect(jars).toEqual(["META-INF/jars/a.jar", "b.jar"])
  })

  it("BOM 付き・コメント付き・末尾カンマ付きの実在する fabric.mod.json を救済して読む", () => {
    const bom = `\uFEFF${JSON.stringify(minimal)}`
    expect(parseFabricModJson(bom).mod.id).toBe("demo")
    const json5 = `{
      // コメント
      id: "demo", version: "1.0.0",
    }`
    expect(parseFabricModJson(json5).mod.version).toBe("1.0.0")
  })

  it("文字列内の生の改行（仕様外の制御文字）を空白に置き換えて読む", () => {
    const text = '{"id":"demo","version":"1.0.0","description":"line1\nline2"}'
    const { mod } = parseFabricModJson(text)
    expect(mod.description).toBe("line1 line2")
  })

  it("どの形式としても壊れていれば例外にする", () => {
    expect(() => parseFabricModJson("{ not json at all")).toThrow()
  })
})

describe("normalizeDeps", () => {
  it("未定義は空、文字列は配列へ、配列は文字列要素だけを残す", () => {
    expect(normalizeDeps(undefined)).toEqual({})
    expect(normalizeDeps({ a: "1", b: ["2", 3, null, "4"], c: 5 })).toEqual({
      a: ["1"],
      b: ["2", "4"],
    })
  })
})
