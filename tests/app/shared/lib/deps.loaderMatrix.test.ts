import type { EngineInput, EngineMod } from "@shared/lib/deps/engine"
import { computeLoaderMatrix } from "@shared/lib/deps/loaderMatrix"
import type { LoaderVersion, ParsedMod } from "@shared/types"
import { describe, expect, it } from "vitest"
import { engineModFactory, parsedModFactory } from "../../support/factories"

const mod = (over: Partial<ParsedMod> & { id: string }): ParsedMod =>
  parsedModFactory.build({ version: "1.0.0", ...over })
const em = (path: string, m: ParsedMod, enabled = true): EngineMod =>
  engineModFactory.build({ path, fileName: path, enabled, mod: m })
const input = (mods: EngineMod[], loaderVersion: string | null = null): EngineInput => ({
  mods,
  loaderVersion,
  javaVersion: 21,
  mcVersion: "1.21.11",
})
const loaders: LoaderVersion[] = [
  { version: "0.18.2", stable: true },
  { version: "0.18.0", stable: true },
  { version: "0.17.0", stable: false },
]

describe("computeLoaderMatrix", () => {
  it("制約が無ければ全ローダーが互換で、新しい順かつ推奨は安定版の先頭", () => {
    const m = computeLoaderMatrix(input([]), loaders)
    expect(m.loaderVersions.map((v) => v.version)).toEqual(["0.18.2", "0.18.0", "0.17.0"])
    expect(m.compatible).toEqual(["0.18.2", "0.18.0", "0.17.0"])
    expect(m.recommended).toBe("0.18.2")
    expect(m.minRequired).toBe("0.17.0")
    expect(m.contradictions).toEqual([])
  })

  it("depends の下限で互換範囲が絞られ、制約ごとの ok 配列を持つ", () => {
    const a = em(
      "mods/a.jar",
      mod({ id: "a", name: "Alpha", depends: { fabricloader: [">=0.18.0"] } }),
    )
    const m = computeLoaderMatrix(input([a]), loaders)
    expect(m.compatible).toEqual(["0.18.2", "0.18.0"])
    expect(m.minRequired).toBe("0.18.0")
    expect(m.constraints).toEqual([
      expect.objectContaining({
        path: "mods/a.jar",
        modId: "a",
        name: "Alpha",
        depends: [">=0.18.0"],
        breaks: [],
        okCount: 2,
      }),
    ])
  })

  it("breaks に一致したローダーは互換から除外する", () => {
    const b = em("mods/b.jar", mod({ id: "b", breaks: { fabricloader: ["0.18.0"] } }))
    const m = computeLoaderMatrix(input([b]), loaders)
    expect(m.compatible).toEqual(["0.18.2", "0.17.0"])
  })

  it("無効な MOD と制約の無い MOD は行列に含めない", () => {
    const off = em("mods/off.jar", mod({ id: "off", depends: { fabricloader: [">=0.99"] } }), false)
    const plain = em("mods/p.jar", mod({ id: "p" }))
    const m = computeLoaderMatrix(input([off, plain]), loaders)
    expect(m.constraints).toEqual([])
    expect(m.compatible).toHaveLength(3)
  })

  it("入れ子の MOD の制約も評価する", () => {
    const inner = mod({ id: "inner", depends: { fabricloader: [">=0.18.2"] } })
    const outer = em("mods/o.jar", mod({ id: "o", nested: [inner] }))
    const m = computeLoaderMatrix(input([outer]), loaders)
    expect(m.constraints.map((c) => c.modId)).toEqual(["inner"])
    expect(m.compatible).toEqual(["0.18.2"])
  })

  it("現在のローダーが制約に反するなら blockedByCurrent に理由を載せる", () => {
    const a = em(
      "mods/a.jar",
      mod({
        id: "a",
        depends: { fabricloader: [">=0.18.0"] },
        breaks: { "fabric-loader": ["0.17.0"] },
      }),
    )
    const m = computeLoaderMatrix(input([a], "0.17.0"), loaders)
    expect(m.blockedByCurrent).toEqual([
      expect.objectContaining({ modId: "a", kind: "depends", requirement: ">=0.18.0" }),
      expect.objectContaining({ modId: "a", kind: "breaks", requirement: "0.17.0" }),
    ])
    expect(m.current).toBe("0.17.0")
  })

  it("どのローダーも満たせない制約は、個別の矛盾として報告する", () => {
    const a = em(
      "mods/a.jar",
      mod({ id: "a", name: "Alpha", depends: { fabricloader: [">=9.0.0"] } }),
    )
    const m = computeLoaderMatrix(input([a]), loaders)
    expect(m.compatible).toEqual([])
    expect(m.recommended).toBeNull()
    expect(m.minRequired).toBeNull()
    expect(m.contradictions).toEqual([
      expect.objectContaining({ a: "Alpha", aReq: "depends >=9.0.0" }),
    ])
    expect(m.contradictions[0].message).toContain("存在しません")
  })

  it("2 つの制約が同時に成立しない組は、組ごとの矛盾として報告する", () => {
    const a = em("mods/a.jar", mod({ id: "a", depends: { fabricloader: ["=0.18.0"] } }))
    const b = em("mods/b.jar", mod({ id: "b", depends: { fabricloader: ["=0.18.2"] } }))
    const m = computeLoaderMatrix(input([a, b]), loaders)
    expect(m.compatible).toEqual([])
    expect(m.contradictions).toHaveLength(1)
    expect(m.contradictions[0]).toMatchObject({ a: "a", b: "b" })
    expect(m.contradictions[0].message).toContain("同時に成立しません")
  })

  it("ペアは成立するが 3 つ全体では成立しない場合、総合の矛盾を 1 件追加する", () => {
    const a = em("mods/a.jar", mod({ id: "a", depends: { fabricloader: [">=0.18.0"] } }))
    const b = em("mods/b.jar", mod({ id: "b", depends: { fabricloader: ["<0.18.2"] } }))
    const c = em("mods/c.jar", mod({ id: "c", depends: { fabricloader: ["=0.17.0", "=0.18.2"] } }))
    const m = computeLoaderMatrix(input([a, b, c]), loaders)
    expect(m.compatible).toEqual([])
    expect(m.contradictions.map((x) => x.a)).toEqual(["複数MOD"])
  })

  it("ローダー一覧が空なら矛盾は報告しない", () => {
    const a = em("mods/a.jar", mod({ id: "a", depends: { fabricloader: [">=9"] } }))
    const m = computeLoaderMatrix(input([a]), [])
    expect(m.contradictions).toEqual([])
    expect(m.recommended).toBeNull()
  })
})
