// @vitest-environment jsdom
import SearchTab from "@features/search/components/SearchTab"
import { modrinth } from "@shared/core/modrinth/api"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { pickFiles } from "@shared/lib/files"
import { useDryRun } from "@shared/stores/dryrun"
import { useInstance } from "@shared/stores/instance"
import { useUi } from "@shared/stores/ui"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { mock } from "vitest-mock-extended"
import {
  recordIntersections,
  renderUi,
  screen,
  stubLayoutHeight,
  userEvent,
  waitFor,
  within,
} from "../../../support/dom"
import {
  modrinthBindingFactory,
  mrHitFactory,
  mrProjectFactory,
  updateInfoFactory,
  vfsNodeFactory,
} from "../../../support/factories"

vi.mock("@shared/core/modrinth/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shared/core/modrinth/api")>()
  return {
    ...actual,
    modrinth: { search: vi.fn(), getProject: vi.fn(), getCategories: vi.fn() },
  }
})
vi.mock("@shared/lib/files", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/lib/files")>()),
  pickFiles: vi.fn(),
}))

const search = vi.mocked(modrinth.search)
const getProject = vi.mocked(modrinth.getProject)
const getCategories = vi.mocked(modrinth.getCategories)
const pickFilesMock = vi.mocked(pickFiles)

const PAGE = 20
let session: ReturnType<typeof mock<InstanceSession>>

/** 検索結果ページ（検索 API の戻り値の形） */
function page(hits: ReturnType<typeof mrHitFactory.build>[], total = hits.length, offset = 0) {
  return { hits, offset, limit: PAGE, total_hits: total }
}

/** 入力欄へ文字を入れ、300ms のデバウンス後に検索が走るまで待つ */
async function searchFor(text: string) {
  const user = userEvent.setup()
  await user.type(screen.getByPlaceholderText(/を検索（1\.21\.11/), text)
  await waitFor(() =>
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: text }),
      expect.anything(),
    ),
  )
  return user
}

const io = recordIntersections()
stubLayoutHeight()

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  session = mock<InstanceSession>()
  session.allowedTypes = ["release", "beta", "alpha"]
  session.importLocalFiles.mockResolvedValue({
    added: [],
    identified: [],
    unknown: [],
    missing: [],
  })
  search.mockResolvedValue(page([]))
  getCategories.mockResolvedValue([])
  useUi.setState({ online: true, searchTarget: { category: "mods" } })
  useInstance.setState({ session: null, nodes: {} })
})

describe("SearchTab: 検索結果の表示", () => {
  it("既定ではカテゴリ MOD・関連度順で検索し、件数と結果を表示する", async () => {
    search.mockResolvedValue(
      page([mrHitFactory.build({ title: "Sodium", author: "jellysquid" })], 1234),
    )
    renderUi(<SearchTab />)

    expect(await screen.findByText("Sodium")).toBeInTheDocument()
    expect(screen.getByText("by jellysquid")).toBeInTheDocument()
    expect(screen.getByText("1,234 件")).toBeInTheDocument()
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ category: "mods", sort: "relevance", offset: 0, limit: PAGE }),
      expect.any(AbortSignal),
    )
  })

  it("該当が無いときは、条件の変更を案内する", async () => {
    renderUi(<SearchTab />)

    expect(await screen.findByText("見つかりませんでした")).toBeInTheDocument()
    expect(screen.getByText("検索語やフィルターを変更してください。")).toBeInTheDocument()
  })

  it("検索語は入力が落ち着いてから検索し、履歴のチップから再検索できる", async () => {
    const user = userEvent.setup()
    search.mockResolvedValue(page([mrHitFactory.build({ title: "Lithium" })]))
    renderUi(<SearchTab />)
    await screen.findByText("Lithium")

    await searchFor("lithium")
    await user.click(screen.getByRole("button", { name: "検索語をクリア" }))
    await screen.findByText("Lithium")

    // 入力を空にすると履歴チップが現れ、そのチップで同じ語を入れ直せる
    await user.click(screen.getByRole("button", { name: /lithium/ }))

    expect(screen.getByPlaceholderText(/を検索（1\.21\.11/)).toHaveValue("lithium")
    await waitFor(() =>
      expect(search).toHaveBeenLastCalledWith(
        expect.objectContaining({ query: "lithium" }),
        expect.anything(),
      ),
    )
  })

  it("検索に失敗したらエラーを出し、再試行で同じ条件をもう一度取得する", async () => {
    const user = userEvent.setup()
    search.mockRejectedValueOnce(new Error("Modrinth が混雑しています"))
    renderUi(<SearchTab />)

    expect(await screen.findByText("検索に失敗しました")).toBeInTheDocument()
    expect(screen.getByText("Modrinth が混雑しています")).toBeInTheDocument()

    search.mockResolvedValueOnce(page([mrHitFactory.build({ title: "Sodium" })]))
    await user.click(screen.getByRole("button", { name: "再試行" }))

    expect(await screen.findByText("Sodium")).toBeInTheDocument()
  })

  it("オフラインのときは、失敗をオフラインとして表示する", async () => {
    useUi.setState({ online: false })
    search.mockRejectedValueOnce(new Error("network"))
    renderUi(<SearchTab />)

    expect(await screen.findByText("オフラインです")).toBeInTheDocument()
  })
})

describe("SearchTab: 導入状態とクイック追加", () => {
  it("導入済みの項目は「導入済み」と示し、追加ボタンは押せない", async () => {
    const hit = mrHitFactory.build({ title: "Sodium" })
    search.mockResolvedValue(page([hit]))
    const installed = vfsNodeFactory.build({
      path: "mods/sodium.jar",
      modrinth: modrinthBindingFactory.build({ projectId: hit.project_id }),
    })
    useInstance.setState({ session, nodes: { [installed.path]: installed } })
    renderUi(<SearchTab />)

    expect(await screen.findByText("導入済み")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "導入済み" })).toBeDisabled()
  })

  it("導入済みで更新がある項目は「更新あり」を示し、更新を導入計画へ渡す", async () => {
    const user = userEvent.setup()
    const hit = mrHitFactory.build({ title: "Sodium" })
    search.mockResolvedValue(page([hit]))
    const binding = modrinthBindingFactory.build({ projectId: hit.project_id, versionId: "v1" })
    const installed = vfsNodeFactory.build({ path: "mods/sodium.jar", modrinth: binding })
    useInstance.setState({
      session,
      nodes: { [installed.path]: installed },
      updates: { [installed.path]: updateInfoFactory.build({ versionId: "v2" }) },
    })
    renderUi(<SearchTab />)

    expect(await screen.findByText("更新あり")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Sodium を更新" }))

    expect(useDryRun.getState().req).toMatchObject({
      label: "更新: Sodium",
      roots: [
        expect.objectContaining({
          projectId: hit.project_id,
          versionId: "v2",
          replacePath: "mods/sodium.jar",
        }),
      ],
    })
  })

  it("インスタンスが無いときのクイック追加は、開くよう案内する", async () => {
    const user = userEvent.setup()
    search.mockResolvedValue(page([mrHitFactory.build({ title: "Sodium" })]))
    renderUi(<SearchTab />)
    await screen.findByText("Sodium")

    await user.click(screen.getByRole("button", { name: "Sodium をクイック追加" }))

    expect(useUi.getState().snack).toMatchObject({
      message: "導入するにはインスタンスを開いてください",
      tone: "warning",
    })
    expect(useDryRun.getState().req).toBeNull()
  })

  it("インスタンスがあればクイック追加で依存ドライランを開く", async () => {
    const user = userEvent.setup()
    const hit = mrHitFactory.build({ title: "Sodium" })
    search.mockResolvedValue(page([hit]))
    useInstance.setState({ session, nodes: {} })
    renderUi(<SearchTab />)
    await screen.findByText("Sodium")

    await user.click(screen.getByRole("button", { name: "Sodium をクイック追加" }))

    expect(useDryRun.getState().req).toMatchObject({
      label: "追加: Sodium",
      roots: [expect.objectContaining({ projectId: hit.project_id, category: "mods" })],
    })
  })

  it("対象バージョンに合わない項目には「非互換の可能性」を示す", async () => {
    search.mockResolvedValue(page([mrHitFactory.build({ title: "OldMod", versions: ["1.20.1"] })]))
    renderUi(<SearchTab />)

    expect(await screen.findByText("非互換の可能性")).toBeInTheDocument()
  })
})

describe("SearchTab: 続きの読み込みと未導入のみ", () => {
  it("末尾が見えると次のページを取得し、同じ項目は重ねない", async () => {
    const first = mrHitFactory.build({ title: "Alpha" })
    const second = mrHitFactory.build({ title: "Beta" })
    search.mockResolvedValueOnce(page([first], 2))
    renderUi(<SearchTab />)
    await screen.findByText("Alpha")

    search.mockResolvedValueOnce(page([first, second], 2, 1))
    await waitFor(() => expect(io.active).toBeGreaterThan(0))
    io.intersectVisible()

    expect(await screen.findByText("Beta")).toBeInTheDocument()
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ offset: 1 }),
      expect.anything(),
    )
    expect(screen.getAllByText("Alpha")).toHaveLength(1)
  })

  it("「未導入のみ」を有効にすると、導入済みの項目を隠す", async () => {
    const user = userEvent.setup()
    const installedHit = mrHitFactory.build({ title: "Installed" })
    search.mockResolvedValue(page([installedHit, mrHitFactory.build({ title: "Fresh" })]))
    useInstance.setState({
      session,
      nodes: {
        "mods/installed.jar": vfsNodeFactory.build({
          path: "mods/installed.jar",
          modrinth: modrinthBindingFactory.build({ projectId: installedHit.project_id }),
        }),
      },
    })
    renderUi(<SearchTab />)
    await screen.findByText("Installed")

    await user.click(screen.getByRole("button", { name: "未導入のみ" }))

    expect(screen.queryByText("Installed")).not.toBeInTheDocument()
    expect(screen.getByText("Fresh")).toBeInTheDocument()
  })

  it("未導入のみで全て隠れた時は、解除の方法を案内する", async () => {
    const user = userEvent.setup()
    const installedHit = mrHitFactory.build({ title: "Installed" })
    search.mockResolvedValue(page([installedHit]))
    useInstance.setState({
      session,
      nodes: {
        "mods/installed.jar": vfsNodeFactory.build({
          path: "mods/installed.jar",
          modrinth: modrinthBindingFactory.build({ projectId: installedHit.project_id }),
        }),
      },
    })
    renderUi(<SearchTab />)
    await screen.findByText("Installed")

    await user.click(screen.getByRole("button", { name: "未導入のみ" }))

    expect(screen.getByText("「未導入のみ」を解除すると表示されます。")).toBeInTheDocument()
  })
})

describe("SearchTab: 絞り込み・並び順・カテゴリ", () => {
  it("並び順を選ぶと、その順で検索し直す", async () => {
    const user = userEvent.setup()
    renderUi(<SearchTab />)
    await screen.findByText("見つかりませんでした")

    await user.click(screen.getByRole("button", { name: "関連度" }))
    await user.click(await screen.findByRole("button", { name: /DL数/ }))

    await waitFor(() =>
      expect(search).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: "downloads" }),
        expect.anything(),
      ),
    )
  })

  it("詳細フィルターのタグを選ぶと、件数を示して AND 条件で検索する", async () => {
    const user = userEvent.setup()
    getCategories.mockResolvedValue([
      { name: "optimization", header: "機能", project_type: "mod", icon: "" },
    ] as never)
    renderUi(<SearchTab />)
    await screen.findByText("見つかりませんでした")

    await user.click(screen.getByRole("button", { name: "フィルター" }))
    const sheet = await screen.findByRole("dialog")
    await user.click(await within(sheet).findByRole("button", { name: "optimization" }))

    expect(within(sheet).getByRole("button", { name: /optimization/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
    expect(screen.getByRole("button", { name: "フィルター 1" })).toBeInTheDocument()
    await waitFor(() =>
      expect(search).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoriesAnd: ["optimization"] }),
        expect.anything(),
      ),
    )
  })

  it("カテゴリを切り替えると、そのカテゴリで検索し、導入先を示す", async () => {
    const user = userEvent.setup()
    renderUi(<SearchTab />)
    await screen.findByText("見つかりませんでした")

    await user.click(screen.getByRole("tab", { name: "データ" }))

    expect(useUi.getState().searchTarget.category).toBe("datapacks")
    expect(screen.getByText(/datapacks\/（グローバル）/)).toBeInTheDocument()
    await waitFor(() =>
      expect(search).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: "datapacks" }),
        expect.anything(),
      ),
    )
  })
})

describe("SearchTab: URL・Slug での直接追加", () => {
  it("URL から Modrinth のプロジェクトを開く", async () => {
    const user = userEvent.setup()
    getProject.mockResolvedValue(mrProjectFactory.build({ id: "P123", project_type: "mod" }))
    renderUi(<SearchTab />)

    await user.click(screen.getByRole("button", { name: "URL / Slug で直接追加" }))
    const sheet = await screen.findByRole("dialog")
    await user.type(
      within(sheet).getByLabelText("Modrinth の URL、Slug、またはプロジェクト ID"),
      "https://modrinth.com/mod/sodium",
    )
    await user.click(within(sheet).getByRole("button", { name: "開く" }))

    await waitFor(() => expect(getProject).toHaveBeenCalledWith("sodium"))
    await waitFor(() =>
      expect(useUi.getState().detail).toMatchObject({ idOrSlug: "P123", category: "mods" }),
    )
  })

  it("解釈できない入力はエラーを出し、詳細は開かない", async () => {
    const user = userEvent.setup()
    renderUi(<SearchTab />)

    await user.click(screen.getByRole("button", { name: "URL / Slug で直接追加" }))
    const sheet = await screen.findByRole("dialog")
    // 2 文字未満は Slug として無効（URL でも Slug でもない）
    await user.type(
      within(sheet).getByLabelText("Modrinth の URL、Slug、またはプロジェクト ID"),
      "x",
    )
    await user.click(within(sheet).getByRole("button", { name: "開く" }))

    expect(useUi.getState().snack).toMatchObject({ tone: "warning" })
    expect(getProject).not.toHaveBeenCalled()
    expect(useUi.getState().detail).toBeNull()
  })
})

describe("SearchTab: ローカルから追加", () => {
  it("インスタンスがあれば、ローカルファイルを取り込んで結果を通知する", async () => {
    const user = userEvent.setup()
    const file = new File(["x"], "iris.jar")
    pickFilesMock.mockResolvedValue([file])
    session.importLocalFiles.mockResolvedValue({
      added: ["mods/iris.jar"],
      identified: ["mods/iris.jar"],
      unknown: [],
      missing: [],
    })
    useInstance.setState({ session, nodes: {} })
    renderUi(<SearchTab />)

    await user.click(screen.getByRole("button", { name: "ローカルから" }))

    await waitFor(() =>
      expect(session.importLocalFiles).toHaveBeenCalledWith([file], "mods", undefined),
    )
    expect(useUi.getState().snack).toMatchObject({
      message: "1 件を取り込みました（特定 1 / Unknown 0）",
      tone: "success",
    })
  })

  it("インスタンスが無いときは、ローカルから追加の導線を出さない", async () => {
    renderUi(<SearchTab />)
    await screen.findByText("見つかりませんでした")

    expect(screen.queryByRole("button", { name: "ローカルから" })).not.toBeInTheDocument()
  })
})
