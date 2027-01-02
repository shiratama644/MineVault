import {
  applyOverrides,
  buildProviders,
  countMcMismatch,
  diagnose,
  type EngineInput,
  type EngineMod,
  reverseDependents,
} from "@shared/lib/deps/engine"
import type { ParsedMod } from "@shared/types"
import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import { engineModFactory, parsedModFactory } from "../../support/factories"

/** 版番号は既定で 1.0.0。期待値に現れるため、テストごとに変える場合は明示する */
const mod = (over: Partial<ParsedMod> & { id: string }): ParsedMod =>
  parsedModFactory.build({ version: "1.0.0", ...over })
const em = (path: string, m: ParsedMod, enabled = true): EngineMod =>
  engineModFactory.build({ path, fileName: path.split("/").pop(), enabled, mod: m })

const input = (mods: EngineMod[], extra: Partial<EngineInput> = {}): EngineInput => ({
  mods,
  loaderVersion: "0.18.2",
  javaVersion: 21,
  mcVersion: "1.21.11",
  ...extra,
})

const kinds = (d: { kind: string }[]) => d.map((x) => x.kind)

describe("applyOverrides（依存の上書き）", () => {
  const base = mod({
    id: "a",
    depends: { fabricloader: [">=0.1"], java: [">=17"] },
    breaks: { x: ["1"] },
  })

  it("該当する overrides が無ければ元のモジュールをそのまま返す", () => {
    expect(applyOverrides(base, null)).toBe(base)
    expect(applyOverrides(base, { overrides: { other: {} } })).toBe(base)
  })

  it("キー（depends など）の値を全面的に置き換える", () => {
    const out = applyOverrides(base, {
      overrides: { a: { depends: { fabricloader: ">=0.2" } } },
    })
    expect(out.depends).toEqual({ fabricloader: [">=0.2"] })
    expect(out.breaks).toEqual({ x: ["1"] })
  })

  it("+キー で追加、-キー で削除する", () => {
    const added = applyOverrides(base, {
      overrides: { a: { "+depends": { mod_b: "*" } } },
    })
    expect(added.depends).toEqual({ fabricloader: [">=0.1"], java: [">=17"], mod_b: ["*"] })
    const removed = applyOverrides(base, {
      overrides: { a: { "-depends": { java: "" } } },
    })
    expect(removed.depends).toEqual({ fabricloader: [">=0.1"] })
  })

  it("文字列・文字列配列以外の上書き値は無視する", () => {
    const out = applyOverrides(base, {
      overrides: { a: { "+depends": { bad: 5 as unknown as string } } },
    })
    expect(out.depends).not.toHaveProperty("bad")
  })

  it("上書きの適用で元のモジュールを書き換えない", () => {
    applyOverrides(base, { overrides: { a: { depends: {} } } })
    expect(base.depends.fabricloader).toEqual([">=0.1"])
  })
})

describe("buildProviders（供給元の列挙）", () => {
  it("minecraft・java・ローダーを組み込みの供給元として登録する", () => {
    const { providers } = buildProviders(input([]))
    expect(providers.get("minecraft")?.[0].version).toBe("1.21.11")
    expect(providers.get("java")?.[0].version).toBe("21")
    expect(providers.get("fabricloader")?.[0].version).toBe("0.18.2")
    expect(providers.get("fabric-loader")?.[0].version).toBe("0.18.2")
  })

  it("ローダー未指定なら fabricloader の供給元を登録しない", () => {
    const { providers } = buildProviders(input([], { loaderVersion: null }))
    expect(providers.has("fabricloader")).toBe(false)
  })

  it("有効な MOD と provides・入れ子の MOD を登録し、無効な MOD は除外する", () => {
    const inner = mod({ id: "inner", version: "3.0.0" })
    const outer = mod({ id: "outer", provides: ["alias"], nested: [inner] })
    const { providers, all } = buildProviders(
      input([em("mods/outer.jar", outer), em("mods/off.jar", mod({ id: "off" }), false)]),
    )
    expect(providers.get("alias")?.[0].owner).toBe("outer")
    expect(providers.get("inner")?.[0]).toMatchObject({ nested: true, path: "mods/outer.jar" })
    expect(providers.has("off")).toBe(false)
    expect(all.map((x) => x.mod.id)).toEqual(["outer", "inner"])
  })
})

describe("diagnose（依存診断）", () => {
  it("同じ MOD が複数有効なら duplicate の警告にする", () => {
    const d = diagnose(
      input([em("mods/a1.jar", mod({ id: "a" })), em("mods/a2.jar", mod({ id: "a" }))]),
    )
    expect(d).toHaveLength(1)
    expect(d[0]).toMatchObject({ severity: "warning", kind: "duplicate", modId: "a" })
    expect(d[0].found).toBe("a1.jar (1.0.0) / a2.jar (1.0.0)")
  })

  it("必須の前提 MOD が無ければ missing-required のエラーにし、表示名を使う", () => {
    const d = diagnose(
      input([em("mods/x.jar", mod({ id: "x", name: "Xmod", depends: { missing: ["*"] } }))]),
    )
    expect(d).toEqual([
      expect.objectContaining({
        severity: "error",
        kind: "missing-required",
        modId: "x",
        modName: "Xmod",
        targetId: "missing",
        required: "*",
      }),
    ])
    expect(d[0].message).toContain("Xmod")
  })

  it("前提 MOD の版が合わなければ version-mismatch になる", () => {
    const d = diagnose(
      input([
        em("mods/b.jar", mod({ id: "b", version: "1.0.0" })),
        em("mods/a.jar", mod({ id: "a", depends: { b: [">=2.0.0"] } })),
      ]),
    )
    expect(kinds(d)).toEqual(["version-mismatch"])
    expect(d[0].found).toBe("1.0.0")
  })

  it("ローダー・Minecraft・Java の版不一致はそれぞれ専用の種別にする", () => {
    const d = diagnose(
      input([
        em(
          "mods/a.jar",
          mod({
            id: "a",
            depends: { fabricloader: [">=0.99"], minecraft: ["<1.21"], java: [">=25"] },
          }),
        ),
      ]),
    )
    expect(kinds(d).sort()).toEqual(["java-mismatch", "loader-mismatch", "mc-mismatch"])
  })

  it("ローダー未指定のとき fabricloader の前提は診断しない（マトリクス側で評価）", () => {
    const d = diagnose(
      input([em("mods/a.jar", mod({ id: "a", depends: { fabricloader: [">=9"] } }))], {
        loaderVersion: null,
      }),
    )
    expect(d).toEqual([])
  })

  it("breaks は他 MOD の版と組み込みの供給元（Minecraft 等）の両方を検査する", () => {
    const other = em("mods/b.jar", mod({ id: "b", version: "1.0.0" }))
    const breakOther = diagnose(
      input([other, em("mods/a.jar", mod({ id: "a", breaks: { b: ["1.x"] } }))]),
    )
    expect(kinds(breakOther)).toEqual(["breaks"])
    expect(breakOther[0].found).toBe("1.0.0")

    const breakBuiltin = diagnose(
      input([em("mods/a.jar", mod({ id: "a", name: "Aname", breaks: { minecraft: [">=1.21"] } }))]),
    )
    expect(breakBuiltin[0]).toMatchObject({ kind: "breaks", found: "1.21.11", modName: "Aname" })
    expect(breakBuiltin[0].message).toContain("Minecraft")
  })

  it("自分自身への breaks は報告しない", () => {
    const d = diagnose(input([em("mods/a.jar", mod({ id: "a", breaks: { a: ["*"] } }))]))
    expect(d).toEqual([])
  })

  it("conflicts は警告、recommends は入れ子以外の未導入だけを情報として出す", () => {
    const other = em("mods/b.jar", mod({ id: "b", version: "2.0.0" }))
    const d = diagnose(
      input([
        other,
        em("mods/a.jar", mod({ id: "a", conflicts: { b: ["2.x"] }, recommends: { c: ["*"] } })),
      ]),
    )
    expect(d.map((x) => [x.severity, x.kind])).toEqual([
      ["warning", "conflicts"],
      ["info", "missing-recommended"],
    ])
  })

  it("入れ子の MOD では recommends を診断しない", () => {
    const inner = mod({ id: "inner", recommends: { c: ["*"] } })
    const d = diagnose(input([em("mods/a.jar", mod({ id: "a", nested: [inner] }))]))
    expect(d).toEqual([])
  })

  it("無効な MOD は診断の対象外で、重大度はエラー・警告・情報の順に並ぶ", () => {
    const d = diagnose(
      input([
        em("mods/off.jar", mod({ id: "off", depends: { nope: ["*"] } }), false),
        em("mods/a.jar", mod({ id: "a", recommends: { c: ["*"] }, depends: { nope2: ["*"] } })),
      ]),
    )
    expect(d.map((x) => x.severity)).toEqual(["error", "info"])
    expect(d.some((x) => x.modId === "off")).toBe(false)
  })
})

describe("reverseDependents（無効化・削除の影響）", () => {
  it("対象が唯一の供給元である依存 MOD を列挙する", () => {
    const lib = em("mods/lib.jar", mod({ id: "lib", provides: ["lib-api"] }))
    const user = em(
      "mods/user.jar",
      mod({ id: "user", name: "User", depends: { "lib-api": ["*"] } }),
    )
    expect(reverseDependents(input([lib, user]), "mods/lib.jar")).toEqual([
      { path: "mods/user.jar", modId: "user", name: "User", via: "lib-api" },
    ])
  })

  it("別の供給元が残っていれば列挙しない", () => {
    const lib = em("mods/lib.jar", mod({ id: "lib" }))
    const backup = em("mods/lib2.jar", mod({ id: "lib", version: "2.0.0" }))
    const user = em("mods/user.jar", mod({ id: "user", depends: { lib: ["*"] } }))
    expect(reverseDependents(input([lib, backup, user]), "mods/lib.jar")).toEqual([])
  })

  it("存在しないパスは空、入れ子の MOD は対象に含めない", () => {
    expect(reverseDependents(input([]), "mods/none.jar")).toEqual([])
    const inner = mod({ id: "inner", depends: { lib: ["*"] } })
    const outer = em("mods/outer.jar", mod({ id: "outer", nested: [inner] }))
    const lib = em("mods/lib.jar", mod({ id: "lib" }))
    expect(reverseDependents(input([lib, outer]), "mods/lib.jar")).toEqual([])
  })
})

describe("countMcMismatch（移行ウィザードの判定）", () => {
  it("有効で Minecraft の版に合わない MOD だけを数える", () => {
    const mods = [
      em("a", mod({ id: "a", depends: { minecraft: ["<1.21"] } })),
      em("b", mod({ id: "b", depends: { minecraft: ["<1.21"] } }), false),
      em("c", mod({ id: "c", depends: { minecraft: ["1.21.x"] } })),
      em("d", mod({ id: "d" })),
    ]
    expect(countMcMismatch(mods, "1.21.11")).toBe(1)
  })
})

describe("性質（fast-check）", () => {
  it("無効な MOD だけの入力は、必須依存が欠けていても診断を出さない", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), (n) => {
        const mods = Array.from({ length: n }, (_, i) =>
          em(`mods/off${i}.jar`, mod({ id: `off${i}`, depends: { missing: ["*"] } }), false),
        )
        expect(diagnose(input(mods))).toEqual([])
      }),
    )
  })
})
