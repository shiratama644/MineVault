// @vitest-environment jsdom
import ContentTab from "@features/content/components/ContentTab"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { copyText } from "@shared/core/system"
import { pickFiles } from "@shared/lib/files"
import { useDryRun } from "@shared/stores/dryrun"
import { useInstance } from "@shared/stores/instance"
import { useUi } from "@shared/stores/ui"
import type { Diagnostic, UpdateInfo, VfsNode } from "@shared/types"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { mock } from "vitest-mock-extended"
import {
  answerConfirm,
  renderUi,
  screen,
  stubLayoutHeight,
  userEvent,
  waitFor,
  within,
} from "../../../support/dom"
import {
  diagnosticFactory,
  modrinthBindingFactory,
  parsedModFactory,
  updateInfoFactory,
  vfsNodeFactory,
} from "../../../support/factories"

vi.mock("@shared/core/system", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/core/system")>()),
  copyText: vi.fn(),
}))
vi.mock("@shared/lib/files", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/lib/files")>()),
  pickFiles: vi.fn(),
}))

const copyTextMock = vi.mocked(copyText)
const pickFilesMock = vi.mocked(pickFiles)

let session: ReturnType<typeof mock<InstanceSession>>

/** ストアに一覧の状態を入れる（セッションはモック） */
function seed(
  nodes: VfsNode[],
  over: {
    updates?: Record<string, UpdateInfo>
    modMeta?: Record<string, ReturnType<typeof parsedModFactory.build>>
    diagnostics?: Diagnostic[]
    mcMismatch?: number
  } = {},
) {
  useInstance.setState({
    session,
    nodes: Object.fromEntries(nodes.map((n) => [n.path, n])),
    updates: over.updates ?? {},
    modMeta: over.modMeta ?? {},
    diagnostics: over.diagnostics ?? [],
    mcMismatch: over.mcMismatch ?? 0,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  session = mock<InstanceSession>()
  session.impactOf.mockReturnValue({ local: [], remote: [] })
  session.allowedTypes = ["release", "beta", "alpha"]
  session.toggle.mockResolvedValue(undefined)
  session.removeContent.mockResolvedValue(undefined)
  session.setPinned.mockResolvedValue(undefined)
  session.identify.mockResolvedValue(undefined)
  session.checkUpdates.mockResolvedValue(0)
  session.planUpdates.mockReturnValue([])
  copyTextMock.mockResolvedValue(true)
  useUi.setState({ tab: "content" })
})

stubLayoutHeight()

describe("ContentTab: 一覧の表示", () => {
  it("インスタンスが開かれていないときは案内を出す", () => {
    useInstance.setState({ session: null })
    renderUi(<ContentTab />)

    expect(screen.getByText("インスタンスが開かれていません")).toBeInTheDocument()
  })

  it("既定では MOD だけを表示し、カテゴリを切り替えると対象が変わる", async () => {
    const user = userEvent.setup()
    seed([
      vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" }),
      vfsNodeFactory.build({
        name: "faithful.zip",
        path: "resourcepacks/faithful.zip",
        category: "resourcepacks",
      }),
    ])
    renderUi(<ContentTab />)

    expect(await screen.findByText("sodium")).toBeInTheDocument()
    expect(screen.queryByText("faithful")).not.toBeInTheDocument()

    await user.click(screen.getByRole("tab", { name: /リソース/ }))

    expect(await screen.findByText("faithful")).toBeInTheDocument()
    expect(screen.queryByText("sodium")).not.toBeInTheDocument()
  })

  it("Modrinth のタイトルを優先し、無ければファイル名から拡張子と .disabled を除いて表示する", async () => {
    seed([
      vfsNodeFactory.build({
        name: "sodium-0.6.jar",
        path: "mods/sodium-0.6.jar",
        modrinth: modrinthBindingFactory.build({ title: "Sodium", versionNumber: "0.6.0" }),
      }),
      vfsNodeFactory.build({
        name: "legacy-mod.jar.disabled",
        path: "mods/legacy-mod.jar.disabled",
        isDisabledMod: true,
      }),
    ])
    renderUi(<ContentTab />)

    expect(await screen.findByText("Sodium")).toBeInTheDocument()
    expect(screen.getByText("legacy-mod")).toBeInTheDocument()
  })

  it("状態に応じたバッジ（無効化・更新・Pin・互換性エラー・MC 非対応・未取得）を出す", async () => {
    seed(
      [
        vfsNodeFactory.build({
          name: "a.jar",
          path: "mods/a.jar",
          isDisabledMod: true,
        }),
        vfsNodeFactory.build({
          name: "b.jar",
          path: "mods/b.jar",
          modrinth: modrinthBindingFactory.build({
            title: "Bee",
            pinned: true,
            gameVersions: ["1.20.1"],
          }),
        }),
        vfsNodeFactory.build({
          name: "c.jar",
          path: "mods/c.jar",
          sourceType: "remote",
        }),
      ],
      {
        updates: {
          "mods/b.jar": updateInfoFactory.build({ versionNumber: "2.0.0" }),
        },
        diagnostics: [
          diagnosticFactory.build({
            id: "d1",
            severity: "error",
            kind: "missing-required",
            path: "mods/c.jar",
            message: "依存が不足しています",
          }),
        ],
      },
    )
    renderUi(<ContentTab />)

    const rowB = (await screen.findByText("Bee")).closest('[role="button"]') as HTMLElement
    expect(within(rowB).getByText("更新 2.0.0")).toBeInTheDocument()
    expect(within(rowB).getByText("Pin 固定")).toBeInTheDocument()
    expect(within(rowB).getByText("1.21.11 非対応")).toBeInTheDocument()

    const rowA = screen.getByText("a").closest('[role="button"]') as HTMLElement
    expect(within(rowA).getByText("無効化中")).toBeInTheDocument()

    const rowC = screen.getByText("c").closest('[role="button"]') as HTMLElement
    expect(within(rowC).getByText("未取得")).toBeInTheDocument()
    expect(within(rowC).getByText("互換性エラー")).toBeInTheDocument()
  })

  it("一覧が空のカテゴリには、そのカテゴリが空である旨を出す", async () => {
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    const user = userEvent.setup()
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("tab", { name: /データ/ }))

    expect(await screen.findByText("データパック はまだありません")).toBeInTheDocument()
    expect(screen.getByText(/datapacks\/ フォルダは空です/)).toBeInTheDocument()
  })
})

describe("ContentTab: 絞り込みと検索", () => {
  it("フィルターで「更新あり」「無効」に絞り込める", async () => {
    const user = userEvent.setup()
    seed(
      [
        vfsNodeFactory.build({ name: "alpha.jar", path: "mods/alpha.jar" }),
        vfsNodeFactory.build({ name: "beta.jar", path: "mods/beta.jar", isDisabledMod: true }),
        vfsNodeFactory.build({ name: "gamma.jar", path: "mods/gamma.jar" }),
      ],
      { updates: { "mods/gamma.jar": updateInfoFactory.build() } },
    )
    renderUi(<ContentTab />)
    await screen.findByText("alpha")

    await user.click(screen.getByRole("button", { name: "更新あり 1" }))
    expect(screen.getByText("gamma")).toBeInTheDocument()
    expect(screen.queryByText("alpha")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "無効 1" }))
    expect(screen.queryByText("gamma")).not.toBeInTheDocument()
    // 「無効」は無効化中の項目だけ（更新ありの gamma は含まれない）
    expect(screen.getByText("beta")).toBeInTheDocument()
  })

  it("名前で絞り込み、クリアボタンで一覧が元に戻る", async () => {
    const user = userEvent.setup()
    seed([
      vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" }),
      vfsNodeFactory.build({ name: "lithium.jar", path: "mods/lithium.jar" }),
    ])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.type(screen.getByPlaceholderText("MOD を絞り込み"), "lith")
    expect(screen.getByText("lithium")).toBeInTheDocument()
    expect(screen.queryByText("sodium")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "クリア" }))
    expect(screen.getByText("sodium")).toBeInTheDocument()
  })
})

describe("ContentTab: 有効・無効の切替", () => {
  it("影響する他の MOD が無ければ、確認なしで切り替える", async () => {
    const user = userEvent.setup()
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("switch", { name: "sodium を有効化" }))

    await waitFor(() => expect(session.toggle).toHaveBeenCalledWith("mods/sodium.jar"))
    expect(useUi.getState().confirm).toBeNull()
  })

  it("他の MOD に影響する場合は、影響先を示して確認を求め、キャンセルでは切り替えない", async () => {
    const user = userEvent.setup()
    session.impactOf.mockReturnValue({
      local: [{ path: "mods/iris.jar", name: "Iris", via: "sodium" }],
      remote: [],
    })
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("switch", { name: "sodium を有効化" }))
    const request = await answerConfirm(false)

    expect(request).toMatchObject({
      title: "他の MOD に影響します",
      details: ["Iris（sodium に依存）"],
      confirmLabel: "無効化する",
    })
    expect(session.toggle).not.toHaveBeenCalled()
  })

  it("影響を確認して実行すると切り替える", async () => {
    const user = userEvent.setup()
    session.impactOf.mockReturnValue({
      local: [{ path: "mods/iris.jar", name: "Iris", via: "sodium" }],
      remote: [],
    })
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("switch", { name: "sodium を有効化" }))
    await answerConfirm(true)

    await waitFor(() => expect(session.toggle).toHaveBeenCalledWith("mods/sodium.jar"))
  })

  it("切り替えに失敗したら、エラーを通知して一覧は壊れない", async () => {
    const user = userEvent.setup()
    vi.spyOn(console, "error").mockImplementation(() => {})
    session.toggle.mockRejectedValue(new Error("書き込みに失敗しました"))
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("switch", { name: "sodium を有効化" }))

    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({
        message: "書き込みに失敗しました",
        tone: "error",
      }),
    )
    expect(screen.getByText("sodium")).toBeInTheDocument()
  })
})

describe("ContentTab: 項目の詳細シート", () => {
  it("行を開くと、依存・Jar-in-Jar・診断・バッジを詳細に出す", async () => {
    const user = userEvent.setup()
    seed(
      [
        vfsNodeFactory.build({
          name: "sodium.jar",
          path: "mods/sodium.jar",
          modrinth: modrinthBindingFactory.build({ title: "Sodium", versionType: "beta" }),
        }),
      ],
      {
        modMeta: {
          "mods/sodium.jar": parsedModFactory.build({
            id: "sodium",
            version: "0.6.0",
            depends: { fabricloader: [">=0.15"] },
            nested: [{ id: "inner-lib" } as never],
          }),
        },
        diagnostics: [
          diagnosticFactory.build({
            id: "d2",
            severity: "warning",
            kind: "version-mismatch",
            path: "mods/sodium.jar",
            message: "推奨より古いバージョンです",
          }),
        ],
      },
    )
    renderUi(<ContentTab />)

    await user.click(await screen.findByText("Sodium"))

    const sheet = await screen.findByRole("dialog")
    expect(within(sheet).getByText("id: sodium")).toBeInTheDocument()
    expect(within(sheet).getByText("beta")).toBeInTheDocument()
    expect(within(sheet).getByText("推奨より古いバージョンです")).toBeInTheDocument()
    expect(within(sheet).getByText("fabricloader >=0.15")).toBeInTheDocument()
    expect(within(sheet).getByText("Jar-in-Jar: inner-lib")).toBeInTheDocument()
  })

  it("詳細から削除を選ぶと、確認のうえでスナップショット付きで削除する", async () => {
    const user = userEvent.setup()
    seed([
      vfsNodeFactory.build({
        name: "sodium.jar",
        path: "mods/sodium.jar",
        modrinth: modrinthBindingFactory.build({ title: "Sodium" }),
      }),
    ])
    renderUi(<ContentTab />)
    await user.click(await screen.findByText("Sodium"))
    const sheet = await screen.findByRole("dialog")

    await user.click(within(sheet).getByRole("button", { name: "削除" }))
    const request = await answerConfirm(true)

    expect(request).toMatchObject({
      title: "「Sodium」を削除しますか？",
      confirmLabel: "削除",
      danger: true,
    })
    await waitFor(() =>
      expect(session.removeContent).toHaveBeenCalledWith(["mods/sodium.jar"], "削除: Sodium"),
    )
    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({ message: "削除しました", tone: "success" }),
    )
  })

  it("削除を確認でキャンセルすると、何も削除しない", async () => {
    const user = userEvent.setup()
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await user.click(await screen.findByText("sodium"))
    const sheet = await screen.findByRole("dialog")

    await user.click(within(sheet).getByRole("button", { name: "削除" }))
    await answerConfirm(false)

    expect(session.removeContent).not.toHaveBeenCalled()
  })

  it("Modrinth 由来の項目は Pin を切り替えて、その結果を保存する", async () => {
    const user = userEvent.setup()
    seed([
      vfsNodeFactory.build({
        name: "sodium.jar",
        path: "mods/sodium.jar",
        modrinth: modrinthBindingFactory.build({ title: "Sodium", pinned: false }),
      }),
    ])
    renderUi(<ContentTab />)
    await user.click(await screen.findByText("Sodium"))
    const sheet = await screen.findByRole("dialog")

    await user.click(within(sheet).getByRole("switch", { name: "Pin 固定" }))

    await waitFor(() => expect(session.setPinned).toHaveBeenCalledWith("mods/sodium.jar", true))
  })

  it("ハッシュをコピーできたら成功を、できなければ失敗を通知する", async () => {
    const user = userEvent.setup()
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await user.click(await screen.findByText("sodium"))
    const sheet = await screen.findByRole("dialog")

    copyTextMock.mockResolvedValueOnce(true)
    await user.click(within(sheet).getByRole("button", { name: /SHA-1 \/ SHA-512 をコピー/ }))
    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({ message: "ハッシュをコピーしました" }),
    )
    expect(copyTextMock).toHaveBeenCalledWith(expect.stringContaining("sha512: "))

    copyTextMock.mockResolvedValueOnce(false)
    await user.click(within(sheet).getByRole("button", { name: /SHA-1 \/ SHA-512 をコピー/ }))
    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({ message: "コピーできませんでした" }),
    )
  })
})

describe("ContentTab: 一括操作と追加", () => {
  it("更新がある時だけ一括更新を出し、押すと更新計画をドライランへ渡す", async () => {
    const user = userEvent.setup()
    session.planUpdates.mockReturnValue([{ projectId: "sodium", category: "mods" }])
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })], {
      updates: { "mods/sodium.jar": updateInfoFactory.build() },
    })
    renderUi(<ContentTab />)

    await user.click(await screen.findByRole("button", { name: "一括更新 1" }))

    expect(session.planUpdates).toHaveBeenCalledWith()
    expect(useDryRun.getState().req).toMatchObject({
      label: "一括アップデート（1 件）",
      roots: [{ projectId: "sodium", category: "mods" }],
    })
  })

  it("ローカルファイルを取り込み、結果の件数を通知する", async () => {
    const user = userEvent.setup()
    const file = new File(["x"], "local.jar")
    pickFilesMock.mockResolvedValue([file])
    session.importLocalFiles.mockResolvedValue({
      added: ["mods/local.jar"],
      identified: [],
      unknown: ["mods/local.jar"],
      missing: [],
    })
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("button", { name: "ローカルファイルを追加" }))

    await waitFor(() => expect(session.importLocalFiles).toHaveBeenCalledWith([file], "mods"))
    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({
        message: "1 件を取り込みました（Modrinth 特定 0 / Unknown 1）",
        tone: "success",
      }),
    )
  })

  it("取り込みで不足依存が分かったら、その導入をドライランで開く", async () => {
    const user = userEvent.setup()
    pickFilesMock.mockResolvedValue([new File(["x"], "iris.jar")])
    session.importLocalFiles.mockResolvedValue({
      added: ["mods/iris.jar"],
      identified: ["mods/iris.jar"],
      unknown: [],
      missing: [{ projectId: "sodium", category: "mods" }],
    })
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("button", { name: "ローカルファイルを追加" }))

    await waitFor(() =>
      expect(useDryRun.getState().req).toMatchObject({
        label: "不足している必須依存の導入",
        roots: [{ projectId: "sodium", category: "mods" }],
      }),
    )
  })

  it("ファイル選択をキャンセルしたら、何も取り込まない", async () => {
    const user = userEvent.setup()
    pickFilesMock.mockResolvedValue([])
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("button", { name: "ローカルファイルを追加" }))

    await waitFor(() => expect(pickFilesMock).toHaveBeenCalled())
    expect(session.importLocalFiles).not.toHaveBeenCalled()
  })

  it("更新を確認すると、件数をまとめて通知する", async () => {
    const user = userEvent.setup()
    session.checkUpdates.mockResolvedValue(2)
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("button", { name: "更新を確認" }))

    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({ message: "2 件の更新があります" }),
    )
    expect(session.identify).toHaveBeenCalled()
  })

  it("Modrinth で探すを押すと、検索タブを対象カテゴリで開く", async () => {
    const user = userEvent.setup()
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("button", { name: "Modrinth で探す" }))

    expect(useUi.getState()).toMatchObject({
      tab: "search",
      searchTarget: { category: "mods" },
    })
  })

  it("互換マトリクスのチップは、そのサブ画面を開く", async () => {
    const user = userEvent.setup()
    seed([vfsNodeFactory.build({ name: "sodium.jar", path: "mods/sodium.jar" })])
    renderUi(<ContentTab />)
    await screen.findByText("sodium")

    await user.click(screen.getByRole("button", { name: "互換マトリクス" }))

    expect(useUi.getState().sub.content).toBe("compat")
  })
})
