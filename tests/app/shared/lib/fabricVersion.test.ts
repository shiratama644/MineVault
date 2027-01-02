import {
  compareSemVer,
  compareVersions,
  describePredicates,
  flexCompare,
  parseSemVer,
  satisfies,
  satisfiesAny,
} from "@shared/lib/deps/fabricVersion"
import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import { semverArb } from "../../support/arbitraries"

describe("parseSemVer", () => {
  it("数値の並びと prerelease を分解する（build メタデータは捨てる）", () => {
    expect(parseSemVer("1.2.3")).toEqual({ comps: [1, 2, 3], pre: null })
    expect(parseSemVer("1.0.0-beta.1+build.5")).toEqual({ comps: [1, 0, 0], pre: "beta.1" })
  })

  it("ワイルドカードは allowWildcard かつ末尾かつ先頭以外の場合だけ受理する", () => {
    expect(parseSemVer("1.x", true)).toEqual({ comps: [1, "x"], pre: null })
    expect(parseSemVer("1.*", true)?.comps).toEqual([1, "x"])
    expect(parseSemVer("1.x")).toBeNull()
    expect(parseSemVer("x", true)).toBeNull()
    expect(parseSemVer("x.1", true)).toBeNull()
  })

  it("不正な入力は null を返す", () => {
    expect(parseSemVer("")).toBeNull()
    expect(parseSemVer("   ")).toBeNull()
    expect(parseSemVer("1.a")).toBeNull()
    expect(parseSemVer("1-a!b")).toBeNull()
  })
})

describe("compareSemVer / compareVersions", () => {
  it("数値コンポーネントを左から比較し、欠けた部分は 0 とみなす", () => {
    expect(compareVersions("1.0.0", "1.0.1")).toBe(-1)
    expect(compareVersions("2.0", "1.9.9")).toBe(1)
    expect(compareVersions("1.0", "1.0.0")).toBe(0)
  })

  it("prerelease は正式版より前、数値は数値として、英字は辞書順で比べる", () => {
    expect(compareVersions("1.0.0-alpha", "1.0.0")).toBe(-1)
    expect(compareVersions("1.0.0-alpha.1", "1.0.0-alpha.beta")).toBe(-1)
    expect(compareVersions("1.0.0-alpha.2", "1.0.0-alpha.10")).toBe(-1)
    expect(compareVersions("1.0.0-alpha", "1.0.0-beta")).toBe(-1)
    expect(compareVersions("1.0.0-rc.1", "1.0.0-rc")).toBe(1)
  })

  it("prerelease の段数の比較で、短いほうが先になる", () => {
    const a = parseSemVer("1.0.0-a")
    const b = parseSemVer("1.0.0-a.b")
    expect(a && b && compareSemVer(a, b)).toBe(-1)
  })

  it("x は比較時 0 とみなす", () => {
    const a = parseSemVer("1.x", true)
    const b = parseSemVer("1.0.0")
    expect(a && b && compareSemVer(a, b)).toBe(0)
  })

  it("SemVer として解釈できない場合は FlexVer で比べる", () => {
    expect(compareVersions("alpha", "beta")).toBe(-1)
    expect(compareVersions("1.20.1-build", "1.9.0")).toBe(1)
  })
})

describe("flexCompare（FlexVer 互換）", () => {
  it("先頭ゼロを無視して数値の大小を比べる", () => {
    expect(flexCompare("1.02", "1.2")).toBe(0)
    expect(flexCompare("1.10", "1.9")).toBe(1)
  })

  it("一方が尽きたとき、残りが prerelease（- で始まる）なら先に来る", () => {
    expect(flexCompare("1", "1-pre")).toBe(1)
    expect(flexCompare("1-pre", "1")).toBe(-1)
    expect(flexCompare("1", "1.0")).toBe(-1)
  })

  it("+ 以降（ビルドメタデータ）は比較に使わない", () => {
    expect(flexCompare("2+abc", "2+xyz")).toBe(0)
  })

  it("数字と非数字の混在トークンを文字列比較する", () => {
    expect(flexCompare("a1", "a2")).toBe(-1)
    expect(flexCompare("b", "a")).toBe(1)
  })
})

describe("satisfies（述語評価）", () => {
  it("空白区切りは AND として評価する", () => {
    expect(satisfies("1.5.0", ">=1.0.0 <2.0.0")).toBe(true)
    expect(satisfies("2.0.0", ">=1.0.0 <2.0.0")).toBe(false)
  })

  it("空の述語・* は任意の版に一致する", () => {
    expect(satisfies("0.0.1", "")).toBe(true)
    expect(satisfies("9.9.9", "*")).toBe(true)
    expect(satisfies("1.0.0", ">=*")).toBe(true)
  })

  it("比較演算子を個別に評価する", () => {
    expect(satisfies("1.0.0", "=1.0.0")).toBe(true)
    expect(satisfies("1.0.0", "1.0.0")).toBe(true)
    expect(satisfies("1.0.1", "1.0.0")).toBe(false)
    expect(satisfies("1.0.0", ">1.0.0")).toBe(false)
    expect(satisfies("1.0.1", ">1.0.0")).toBe(true)
    expect(satisfies("1.0.0", "<=1.0.0")).toBe(true)
    expect(satisfies("0.9.0", "<1.0.0")).toBe(true)
  })

  it("~ はマイナーまでの一致を要求する（パッチ差は許容）", () => {
    expect(satisfies("1.2.9", "~1.2.0")).toBe(true)
    expect(satisfies("1.3.0", "~1.2.0")).toBe(false)
    expect(satisfies("1.1.9", "~1.2.0")).toBe(false)
  })

  it("^ はメジャーの一致を要求する", () => {
    expect(satisfies("1.9.0", "^1.2.0")).toBe(true)
    expect(satisfies("2.0.0", "^1.2.0")).toBe(false)
    expect(satisfies("1.1.0", "^1.2.0")).toBe(false)
  })

  it("x ワイルドカードは前方の数値だけを比べる", () => {
    expect(satisfies("1.5.0", "1.x")).toBe(true)
    expect(satisfies("2.0.0", "1.x")).toBe(false)
    expect(satisfies("2.0.0", ">=1.x")).toBe(true)
    expect(satisfies("0.9.0", ">1.x")).toBe(false)
    expect(satisfies("0.9.0", "<1.x")).toBe(true)
    expect(satisfies("1.0.0", "<=1.x")).toBe(true)
    expect(satisfies("0.9.0", "<=1.x")).toBe(true)
    expect(satisfies("2.0.0", "<1.x")).toBe(false)
    expect(satisfies("2.0.0", "~1.x")).toBe(false)
  })

  it("prerelease の版は正式版より前として扱う", () => {
    expect(satisfies("1.0-beta", ">=1.0")).toBe(false)
    expect(satisfies("1.0.0", ">=1.0.0-beta")).toBe(true)
  })

  it("SemVer でない版は FlexVer 比較へ落ちる", () => {
    expect(satisfies("snapshot-1", "snapshot-1")).toBe(true)
    expect(satisfies("weird", "=other")).toBe(false)
    // FlexVer では数字トークンが英字より前に並ぶ
    expect(satisfies("1.0.0", "<weird")).toBe(true)
  })

  it("不正な述語（参照版が SemVer でない）は FlexVer で比較する", () => {
    expect(satisfies("1.0.0", "1.0.0-x.y!")).toBe(false)
    expect(satisfies("1.0.0", ">=1.0.0-x.y!")).toBe(true)
    expect(satisfies("1.0.0", "<=1.0.0-x.y!")).toBe(false)
  })
})

describe("satisfiesAny / describePredicates", () => {
  it("OR 条件は一つでも一致すれば真、空配列は常に真", () => {
    expect(satisfiesAny("3.0.0", ["1.x", "3.x"])).toBe(true)
    expect(satisfiesAny("3.0.0", ["1.x", "2.x"])).toBe(false)
    expect(satisfiesAny("0.0.0", [])).toBe(true)
  })

  it("述語の一覧を人間向けの文言にする", () => {
    expect(describePredicates([])).toBe("*")
    expect(describePredicates([">=1.0", "<2.0"])).toBe(">=1.0 または <2.0")
  })
})

describe("性質（fast-check）", () => {
  it("compareVersions は反射的・反対称的で、推移律を満たす", () => {
    fc.assert(
      fc.property(semverArb, semverArb, semverArb, (a, b, c) => {
        expect(compareVersions(a, a)).toBe(0)
        expect(Math.sign(compareVersions(a, b))).toBe(-Math.sign(compareVersions(b, a)))
        if (compareVersions(a, b) <= 0 && compareVersions(b, c) <= 0)
          expect(compareVersions(a, c)).toBeLessThanOrEqual(0)
      }),
    )
  })

  it("述語 >=x は compareVersions による比較と一致する", () => {
    fc.assert(
      fc.property(semverArb, semverArb, (v, x) => {
        expect(satisfies(v, `>=${x}`)).toBe(compareVersions(v, x) >= 0)
        expect(satisfies(v, `<${x}`)).toBe(compareVersions(v, x) < 0)
      }),
    )
  })
})
