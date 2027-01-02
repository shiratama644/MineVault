import {
  abortError,
  type HandlerMap,
  serve,
  type WorkerRequest,
  type WorkerResponse,
} from "@shared/infra/workers/protocol"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/** Worker の self を最小限に模したスコープ。onmessage を直接呼び出して検証する */
function fakeWorkerScope() {
  const posted: WorkerResponse[] = []
  const scope = {
    onmessage: null as ((e: MessageEvent<WorkerRequest>) => void) | null,
    postMessage: (m: WorkerResponse) => void posted.push(m),
  }
  const send = (data: WorkerRequest) => {
    const handler = scope.onmessage
    if (!handler) throw new Error("serve() が onmessage を登録していません")
    handler({ data } as MessageEvent<WorkerRequest>)
  }
  return { scope, posted, send }
}

let env: ReturnType<typeof fakeWorkerScope>

beforeEach(() => {
  env = fakeWorkerScope()
  vi.stubGlobal("self", env.scope)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe("serve（Worker 側ディスパッチャ）", () => {
  it("型に対応するハンドラへペイロードを渡し、結果を done 付きで返す", async () => {
    const handlers: HandlerMap = { double: async (p: number) => p * 2 }
    serve(handlers)
    env.send({ id: 1, type: "double", payload: 21 })
    await vi.waitFor(() => expect(env.posted).toHaveLength(1))
    expect(env.posted[0]).toEqual({ id: 1, done: true, result: 42 })
  })

  it("進捗はハンドラから progress を通じて id 付きで送られる", async () => {
    const handlers: HandlerMap = {
      work: async (_p, ctx) => {
        ctx.progress({ n: 1 })
        ctx.progress({ n: 2 })
        return "ok"
      },
    }
    serve(handlers)
    env.send({ id: 7, type: "work" })
    await vi.waitFor(() => expect(env.posted.some((m) => m.done)).toBe(true))
    expect(env.posted.slice(0, 2)).toEqual([
      { id: 7, progress: { n: 1 } },
      { id: 7, progress: { n: 2 } },
    ])
    expect(env.posted[2]).toEqual({ id: 7, done: true, result: "ok" })
  })

  it("未知のタスク種別は、その id にエラーで応答する", () => {
    serve({})
    env.send({ id: 3, type: "nope" })
    expect(env.posted).toEqual([
      { id: 3, done: true, error: { message: "未知のタスク: nope", name: "Error" } },
    ])
  })

  it("type が無い要求も未知のタスクとして扱う", () => {
    serve({ x: async () => 1 })
    env.send({ id: 4 })
    expect(env.posted[0]).toMatchObject({
      id: 4,
      done: true,
      error: { message: "未知のタスク: undefined" },
    })
  })

  it("ハンドラが投げた例外は message と name を保って返す", async () => {
    serve({
      bad: async () => {
        throw Object.assign(new TypeError("壊れた"), {})
      },
    })
    env.send({ id: 5, type: "bad" })
    await vi.waitFor(() => expect(env.posted).toHaveLength(1))
    expect(env.posted[0]).toEqual({
      id: 5,
      done: true,
      error: { message: "壊れた", name: "TypeError" },
    })
  })

  it("Error 以外（文字列など）が投げられても、文字列化して返す", async () => {
    serve({
      bad: async () => {
        throw "plain"
      },
    })
    env.send({ id: 6, type: "bad" })
    await vi.waitFor(() => expect(env.posted).toHaveLength(1))
    expect(env.posted[0]).toEqual({ id: 6, done: true, error: { message: "plain", name: "Error" } })
  })

  it("キャンセル要求はそのタスクの cancelled() を true にする", async () => {
    let seen: boolean | undefined
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    serve({
      slow: async (_p, ctx) => {
        await gate
        seen = ctx.cancelled()
        return "done"
      },
    })
    env.send({ id: 9, type: "slow" })
    env.send({ id: 9, cancel: true })
    release()
    await vi.waitFor(() => expect(env.posted).toHaveLength(1))
    expect(seen).toBe(true)
  })

  it("キャンセルは対象 id のみに効き、他のタスクには効かない", async () => {
    let seenOther: boolean | undefined
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    serve({
      slow: async (_p, ctx) => {
        await gate
        seenOther = ctx.cancelled()
        return 1
      },
    })
    env.send({ id: 10, type: "slow" })
    env.send({ id: 11, cancel: true })
    release()
    await vi.waitFor(() => expect(env.posted).toHaveLength(1))
    expect(seenOther).toBe(false)
  })

  it("完了後はキャンセル集合から id を取り除き、同じ id の再利用に影響しない", async () => {
    let seen: boolean | undefined
    serve({
      t: async (_p, ctx) => {
        seen = ctx.cancelled()
        return 1
      },
    })
    env.send({ id: 12, cancel: true })
    env.send({ id: 12, type: "t" })
    await vi.waitFor(() => expect(env.posted).toHaveLength(1))
    // 事前のキャンセルは「次のタスク」にも効く仕様。完了後の掃除を確認するため 2 回目を流す
    expect(seen).toBe(true)
    env.send({ id: 12, type: "t" })
    await vi.waitFor(() => expect(env.posted).toHaveLength(2))
    expect(seen).toBe(false)
  })
})

describe("abortError", () => {
  it("名前が AbortError で、キャンセルされたことを示す", () => {
    const e = abortError()
    expect(e).toBeInstanceOf(Error)
    expect(e.name).toBe("AbortError")
    expect(e.message).toBe("キャンセルされました")
  })
})
