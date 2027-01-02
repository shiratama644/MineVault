import { copyText } from "@shared/core/system"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

interface TextArea {
  value: string
  style: Record<string, string>
  select: () => void
  remove: () => void
}

function stubDom(opts: { clipboard?: "ok" | "fail" | "absent"; exec?: boolean | "throw" }) {
  const created: TextArea[] = []
  const body = { appendChild: vi.fn() }
  const exec = vi.fn(() => {
    if (opts.exec === "throw") throw new Error("exec unsupported")
    return opts.exec ?? false
  })
  vi.stubGlobal("document", {
    body,
    execCommand: exec,
    createElement: () => {
      const ta: TextArea = {
        value: "",
        style: {},
        select: vi.fn(),
        remove: vi.fn(),
      }
      created.push(ta)
      return ta
    },
  })
  const clip =
    opts.clipboard === "absent"
      ? undefined
      : {
          writeText: vi.fn(() =>
            opts.clipboard === "fail" ? Promise.reject(new Error("denied")) : Promise.resolve(),
          ),
        }
  vi.stubGlobal("navigator", { clipboard: clip })
  return { created, body, exec, clip }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("copyText", () => {
  beforeEach(() => vi.restoreAllMocks())

  it("クリップボード API が成功すれば true を返し、フォールバックは使わない", async () => {
    const env = stubDom({ clipboard: "ok", exec: true })
    await expect(copyText("hello")).resolves.toBe(true)
    expect(env.clip?.writeText).toHaveBeenCalledWith("hello")
    expect(env.exec).not.toHaveBeenCalled()
  })

  it("クリップボード API が拒否されたら、非表示の textarea で execCommand copy を試す", async () => {
    const env = stubDom({ clipboard: "fail", exec: true })
    await expect(copyText("テキスト")).resolves.toBe(true)
    expect(env.exec).toHaveBeenCalledWith("copy")
    const ta = env.created[0]
    expect(ta.value).toBe("テキスト")
    expect(ta.style).toEqual({ position: "fixed", opacity: "0" })
    expect(ta.select).toHaveBeenCalled()
    expect(ta.remove).toHaveBeenCalled()
    expect(env.body.appendChild).toHaveBeenCalledWith(ta)
  })

  it("クリップボード API が存在しなくてもフォールバックへ進む", async () => {
    const env = stubDom({ clipboard: "absent", exec: true })
    await expect(copyText("x")).resolves.toBe(true)
    expect(env.exec).toHaveBeenCalledWith("copy")
  })

  it("フォールバックの execCommand が false を返せば false を返す", async () => {
    stubDom({ clipboard: "fail", exec: false })
    await expect(copyText("x")).resolves.toBe(false)
  })

  it("フォールバックでも例外が出たら false を返し、例外を外へ出さない", async () => {
    const env = stubDom({ clipboard: "fail", exec: "throw" })
    await expect(copyText("x")).resolves.toBe(false)
    expect(env.created).toHaveLength(1)
  })
})
