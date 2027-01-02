/**
 * Modrinth API クライアントの HTTP 層テスト（msw で通信をインターセプト）。
 * 実ネットワークへは一切出ない。登録外の URL は onUnhandledRequest で失敗する。
 * 再試行の待ち時間（600ms 起点の指数バックオフ）を含むため、リトライ系は件数を絞る。
 */

import { faker } from "@faker-js/faker"
import { ModrinthError, modrinth, TTL } from "@shared/core/modrinth/api"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"
import { mrProjectFactory, mrVersionFactory } from "../../support/factories"
import { server, setupMockServer } from "../../support/http"

setupMockServer()

const API = "https://api.modrinth.com/v2"
/**
 * テストごとに異なる ID を返す。乱数は setup.ts で毎テスト同じ種に戻るため、
 * 乱数だけでは ID が重複する。API キャッシュはモジュール内で共有されるので、連番で一意性を保証する。
 */
let idSeq = 0
const freshId = () =>
  `${faker.string.hexadecimal({ length: 8, casing: "lower", prefix: "" })}${(++idSeq).toString(16).padStart(4, "0")}`

afterEach(() => {
  vi.useRealTimers()
})

describe("テスト環境の安全装置", () => {
  it("登録されていない URL への通信は、実ネットワークへ出ずに失敗する", async () => {
    await expect(fetch(`${API}/unregistered-path`)).rejects.toThrow()
  })
})

describe("getProjects（プロジェクトの一括取得）", () => {
  it("ids を JSON 配列として送り、返ったプロジェクトを ID で引けるようにする", async () => {
    const a = mrProjectFactory.build({ id: freshId(), title: "Alpha" })
    const b = mrProjectFactory.build({ id: freshId(), title: "Beta" })
    const seen: string[] = []
    server.use(
      http.get(`${API}/projects`, ({ request }) => {
        seen.push(new URL(request.url).searchParams.get("ids") ?? "")
        return HttpResponse.json([a, b])
      }),
    )
    const got = await modrinth.getProjects([a.id, b.id])
    expect(seen).toEqual([JSON.stringify([a.id, b.id])])
    expect(got[a.id]).toMatchObject({ title: "Alpha", slug: a.slug })
    expect(got[b.id]).toMatchObject({ title: "Beta" })
  })

  it("スキーマに合わない行は読み飛ばし、残りは取得できる", async () => {
    const ok = mrProjectFactory.build({ id: freshId() })
    const broken = { id: freshId(), title: "壊れた行" } // slug などの必須項目が無い
    server.use(http.get(`${API}/projects`, () => HttpResponse.json([ok, broken])))
    const got = await modrinth.getProjects([ok.id, broken.id])
    expect(Object.keys(got)).toEqual([ok.id])
  })

  it("2 回目の要求は有効なキャッシュから返し、通信しない", async () => {
    const p = mrProjectFactory.build({ id: freshId() })
    const handler = vi.fn(() => HttpResponse.json([p]))
    server.use(http.get(`${API}/projects`, handler))
    await modrinth.getProjects([p.id])
    const again = await modrinth.getProjects([p.id])
    expect(handler).toHaveBeenCalledTimes(1)
    expect(again[p.id]?.id).toBe(p.id)
  })

  it("60 件を超える要求は 60 件ずつに分割して送る", async () => {
    const ids = Array.from({ length: 61 }, () => freshId())
    const sizes: number[] = []
    server.use(
      http.get(`${API}/projects`, ({ request }) => {
        const list = JSON.parse(new URL(request.url).searchParams.get("ids") ?? "[]") as string[]
        sizes.push(list.length)
        return HttpResponse.json([])
      }),
    )
    await modrinth.getProjects(ids)
    expect(sizes).toEqual([60, 1])
  })
})

describe("getProjectVersions（バージョン一覧）", () => {
  it("Minecraft 版とカテゴリのローダーで絞り込んで問い合わせる", async () => {
    const slug = freshId()
    let query = new URLSearchParams()
    server.use(
      http.get(`${API}/project/:slug/version`, ({ request }) => {
        query = new URL(request.url).searchParams
        return HttpResponse.json([mrVersionFactory.build({ project_id: slug })])
      }),
    )
    const versions = await modrinth.getProjectVersions(slug, "mods")
    expect(query.get("game_versions")).toBe(JSON.stringify(["1.21.11"]))
    expect(query.get("loaders")).toBe(JSON.stringify(["fabric"]))
    expect(versions).toHaveLength(1)
  })

  it("anyGameVersion 指定なら game_versions を送らない", async () => {
    const slug = freshId()
    let query = new URLSearchParams()
    server.use(
      http.get(`${API}/project/:slug/version`, ({ request }) => {
        query = new URL(request.url).searchParams
        return HttpResponse.json([])
      }),
    )
    await modrinth.getProjectVersions(slug, "datapacks", { anyGameVersion: true })
    expect(query.has("game_versions")).toBe(false)
    expect(query.get("loaders")).toBe(JSON.stringify(["datapack"]))
  })

  it("シェーダーはローダー絞り込みを行わない（null の定義）", async () => {
    const slug = freshId()
    let query = new URLSearchParams()
    server.use(
      http.get(`${API}/project/:slug/version`, ({ request }) => {
        query = new URL(request.url).searchParams
        return HttpResponse.json([])
      }),
    )
    await modrinth.getProjectVersions(slug, "shaderpacks")
    expect(query.has("loaders")).toBe(false)
  })

  it("応答が契約（スキーマ）に合わなければ例外にする", async () => {
    const slug = freshId()
    server.use(
      http.get(`${API}/project/:slug/version`, () =>
        HttpResponse.json([{ id: "x", project_id: "y" }]),
      ),
    )
    await expect(modrinth.getProjectVersions(slug, "mods")).rejects.toThrow()
  })
})

describe("getVersion と HTTP エラーの扱い", () => {
  it("404 は再試行せず、ステータス付きの ModrinthError にする", async () => {
    const id = freshId()
    const handler = vi.fn(() => new HttpResponse(null, { status: 404 }))
    server.use(http.get(`${API}/version/:id`, handler))
    const err = await modrinth.getVersion(id).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ModrinthError)
    expect(err).toMatchObject({ status: 404, offline: false })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it("500 の後に成功すれば、再試行して結果を返す", async () => {
    const version = mrVersionFactory.build({ id: freshId() })
    let calls = 0
    server.use(
      http.get(`${API}/version/:id`, () => {
        calls++
        return calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(version)
      }),
    )
    const got = await modrinth.getVersion(version.id)
    expect(calls).toBe(2)
    expect(got.id).toBe(version.id)
  })

  it("500 が続けば 4 回（初回＋再試行 3 回）で打ち切り、HTTP ステータス付きで失敗する", async () => {
    const id = freshId()
    const handler = vi.fn(() => new HttpResponse(null, { status: 500 }))
    server.use(http.get(`${API}/version/:id`, handler))
    await expect(modrinth.getVersion(id)).rejects.toMatchObject({ status: 500 })
    expect(handler).toHaveBeenCalledTimes(4)
  }, 30_000)

  it("ネットワークエラーはオフラインとして区別できる", async () => {
    const id = freshId()
    server.use(http.get(`${API}/version/:id`, () => HttpResponse.error()))
    const err = await modrinth.getVersion(id).catch((e: unknown) => e)
    expect(err).toMatchObject({ offline: true })
  }, 30_000)

  it("キャンセル（AbortSignal）は再試行せず AbortError として伝える", async () => {
    const id = freshId()
    const handler = vi.fn(() => HttpResponse.json({}))
    server.use(http.get(`${API}/version/:id`, handler))
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(modrinth.getVersion(id, ctrl.signal)).rejects.toMatchObject({ name: "AbortError" })
    expect(handler).not.toHaveBeenCalled()
  })
})

describe("古いキャッシュへのフォールバック", () => {
  it("期限切れ後に API が失敗しても、前回の値を返す", async () => {
    const version = mrVersionFactory.build({ id: freshId(), version_number: "keep-me" })
    let healthy = true
    server.use(
      http.get(`${API}/version/:id`, () =>
        healthy ? HttpResponse.json(version) : new HttpResponse(null, { status: 503 }),
      ),
    )
    const first = await modrinth.getVersion(version.id)
    expect(first.version_number).toBe("keep-me")

    // キャッシュの期限（TTL.project）を過ぎた時点へ進める
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(Date.now() + TTL.project + 60_000)
    healthy = false

    const stale = await modrinth.getVersion(version.id)
    expect(stale.version_number).toBe("keep-me")
  }, 30_000)
})
