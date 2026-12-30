import {
  MrpackFormatError,
  NonFabricError,
  parseMrpackIndex,
} from "@shared/lib/parsers/mrpackIndex"
import * as fc from "fast-check"
import { describe, expect, it } from "vitest"
import { hexArb } from "../../../support/arbitraries"

const sha1 = "a".repeat(40)
const sha512 = "b".repeat(128)

const file = (over: Record<string, unknown> = {}) => ({
  path: "mods/example.jar",
  hashes: { sha1, sha512 },
  downloads: ["https://cdn.modrinth.com/data/x/example.jar"],
  ...over,
})

const index = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    formatVersion: 1,
    game: "minecraft",
    versionId: "1.0.0",
    name: "Pack",
    files: [file()],
    dependencies: { minecraft: "1.21.11", "fabric-loader": "0.18.2" },
    ...over,
  })

describe("parseMrpackIndex", () => {
  it("仕様に適合する index を検証して返す", () => {
    const parsed = parseMrpackIndex(index({ summary: "s", files: [file({ fileSize: 10 })] }))
    expect(parsed.name).toBe("Pack")
    expect(parsed.summary).toBe("s")
    expect(parsed.files[0].fileSize).toBe(10)
    expect(parsed.dependencies["fabric-loader"]).toBe("0.18.2")
  })

  it("JSON として壊れていれば MrpackFormatError を投げる", () => {
    const err = catchError(() => parseMrpackIndex("{oops"))
    expect(err).toBeInstanceOf(MrpackFormatError)
    expect((err as Error).message).toContain("JSON")
  })

  it("formatVersion・game の不一致は仕様違反として issues に場所を残す", () => {
    const err = catchError(() => parseMrpackIndex(index({ formatVersion: 2 })))
    expect(err).toBeInstanceOf(MrpackFormatError)
    expect((err as MrpackFormatError).issues.join("\n")).toContain("formatVersion")
    const err2 = catchError(() => parseMrpackIndex(index({ game: "terraria" })))
    expect((err2 as MrpackFormatError).issues.join("\n")).toContain("game")
  })

  it("ハッシュの桁数や形式が不正な file を拒否する", () => {
    const short = catchError(() =>
      parseMrpackIndex(index({ files: [file({ hashes: { sha1: "abc", sha512 } })] })),
    )
    expect(short).toBeInstanceOf(MrpackFormatError)
    expect((short as MrpackFormatError).issues.some((s) => s.includes("sha1"))).toBe(true)
    const nonHex = catchError(() =>
      parseMrpackIndex(index({ files: [file({ hashes: { sha1: "z".repeat(40), sha512 } })] })),
    )
    expect(nonHex).toBeInstanceOf(MrpackFormatError)
  })

  it("ダウンロード URL が無い・不正な URL の file を拒否する", () => {
    expect(() => parseMrpackIndex(index({ files: [file({ downloads: [] })] }))).toThrow(
      MrpackFormatError,
    )
    expect(() => parseMrpackIndex(index({ files: [file({ downloads: ["not a url"] })] }))).toThrow(
      MrpackFormatError,
    )
  })

  it("env の値は required / optional / unsupported のいずれかだけを許す", () => {
    expect(() => parseMrpackIndex(index({ files: [file({ env: { client: "maybe" } })] }))).toThrow(
      MrpackFormatError,
    )
    expect(
      parseMrpackIndex(
        index({ files: [file({ env: { client: "optional", server: "unsupported" } })] }),
      ).files[0].env,
    ).toEqual({ client: "optional", server: "unsupported" })
  })

  it("issues は最大 12 件に制限する", () => {
    const bad = Array.from({ length: 20 }, () => file({ downloads: [] }))
    const err = catchError(() => parseMrpackIndex(index({ files: bad })))
    expect((err as MrpackFormatError).issues).toHaveLength(12)
  })

  it("Forge・NeoForge・Quilt への依存があれば NonFabricError を投げる", () => {
    const neo = catchError(() =>
      parseMrpackIndex(index({ dependencies: { minecraft: "1.21.11", neoforge: "21.0.0" } })),
    )
    expect(neo).toBeInstanceOf(NonFabricError)
    expect((neo as NonFabricError).loaders).toEqual(["neoforge"])
    expect((neo as Error).message).toContain("Fabric 専用")

    const multi = catchError(() =>
      parseMrpackIndex(index({ dependencies: { forge: "1", "quilt-loader": "1" } })),
    )
    expect((multi as NonFabricError).loaders).toEqual(["forge", "quilt-loader"])
  })

  it("エラー型の name はクラスごとに固定される", () => {
    expect(new MrpackFormatError("x").name).toBe("MrpackFormatError")
    expect(new NonFabricError(["forge"]).name).toBe("NonFabricError")
  })
})

function catchError(fn: () => unknown): unknown {
  try {
    fn()
  } catch (e) {
    return e
  }
  throw new Error("例外が投げられませんでした")
}

describe("parseMrpackIndex（性質）", () => {
  const validFile = fc.record({
    path: fc.stringMatching(/^mods\/[a-z]{1,8}\.jar$/),
    hashes: fc.record({ sha1: hexArb(40), sha512: hexArb(128) }),
    downloads: fc.constant(["https://cdn.example.test/a.jar"]),
  })

  it("仕様に合う index は、どんな件数・内容でも受理し、件数を保つ", () => {
    fc.assert(
      fc.property(fc.array(validFile, { maxLength: 8 }), (files) => {
        const parsed = parseMrpackIndex(index({ files }))
        expect(parsed.files).toHaveLength(files.length)
        expect(parsed.files.map((f) => f.path)).toEqual(files.map((f) => f.path))
      }),
    )
  })

  it("sha1 が 40 桁でなければ、件数や内容によらず拒否する", () => {
    fc.assert(
      fc.property(
        validFile,
        fc.integer({ min: 0, max: 39 }).chain((n) => hexArb(n)),
        (file, badSha1) => {
          const bad = { ...file, hashes: { ...file.hashes, sha1: badSha1 } }
          expect(() => parseMrpackIndex(index({ files: [bad] }))).toThrow(MrpackFormatError)
        },
      ),
    )
  })
})
