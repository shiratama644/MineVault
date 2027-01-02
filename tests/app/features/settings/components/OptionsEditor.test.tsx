// @vitest-environment jsdom
import OptionsEditor from "@features/settings/components/OptionsEditor"
import * as services from "@shared/core/services"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { useInstance } from "@shared/stores/instance"
import { useUi } from "@shared/stores/ui"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mock } from "vitest-mock-extended"
import { renderUi, screen, userEvent, waitFor, within } from "../../../support/dom"

vi.mock("@shared/core/services", () => ({
  readTextFile: vi.fn(),
  listResourcePackEntries: vi.fn(),
  saveConfig: vi.fn(),
}))

const readTextFile = vi.mocked(services.readTextFile)
const listResourcePackEntries = vi.mocked(services.listResourcePackEntries)
const saveConfig = vi.mocked(services.saveConfig)

const session = mock<InstanceSession>()

/** options.txt の初期内容から画面を描画し、読み込み完了まで待つ */
async function renderEditor(text: string | null, packs: string[] = []) {
  readTextFile.mockResolvedValue(text)
  listResourcePackEntries.mockResolvedValue(packs)
  const view = renderUi(<OptionsEditor />)
  await screen.findByRole("button", { name: "差分を確認して保存" })
  return view
}

/** 差分シートを開いて「保存」を押す（保存 API に渡された本文を返すため） */
async function confirmSave(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "差分を確認して保存" }))
  const sheet = await screen.findByRole("dialog")
  await user.click(within(sheet).getByRole("button", { name: "保存" }))
  await waitFor(() => expect(saveConfig).toHaveBeenCalled())
  return saveConfig.mock.calls[0]?.[2]
}

afterEach(() => {
  vi.restoreAllMocks()
})

beforeEach(() => {
  vi.clearAllMocks()
  useUi.setState({ snack: null })
  useInstance.setState({ session, events: [] })
})

describe("OptionsEditor", () => {
  it("インスタンスが開かれていなければ何も表示しない", () => {
    useInstance.setState({ session: null })
    const { container } = renderUi(<OptionsEditor />)

    expect(container).toBeEmptyDOMElement()
    expect(readTextFile).not.toHaveBeenCalled()
  })

  it("options.txt の値を読み込み、項目ごとの現在値を表示する", async () => {
    await renderEditor("fov:0.5\nguiScale:2\nfullscreen:true\n")

    // 既定で開く「映像」グループの値が反映される（FOV は 70 + 値 × 40）
    expect(screen.getByRole("slider", { name: "視野（FOV）" })).toHaveValue("90")
    expect(screen.getByRole("switch", { name: "フルスクリーン" })).toHaveAttribute(
      "aria-checked",
      "true",
    )
  })

  it("存在しないファイルでは新規作成を案内し、未設定の項目には「未設定」を表示する", async () => {
    await renderEditor(null)

    expect(screen.getByText("options.txt がまだありません")).toBeInTheDocument()
    expect(screen.getAllByText("未設定").length).toBeGreaterThan(0)
  })

  it("変更がないあいだは保存できず、破棄ボタンも出ない", async () => {
    await renderEditor("fullscreen:false\n")

    expect(screen.getByRole("button", { name: "差分を確認して保存" })).toBeDisabled()
    expect(screen.queryByRole("button", { name: "破棄" })).not.toBeInTheDocument()
  })

  it("切り替えると差分が示され、保存すると変更した行だけが置き換わった本文が保存される", async () => {
    const user = userEvent.setup()
    await renderEditor("fullscreen:false\nautoJump:false\n")

    await user.click(screen.getByRole("switch", { name: "フルスクリーン" }))
    expect(screen.getByRole("button", { name: "破棄" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "差分を確認して保存" }))
    const sheet = await screen.findByRole("dialog")
    expect(within(sheet).getByRole("heading", { name: "変更内容の確認" })).toBeInTheDocument()
    expect(within(sheet).getByText("+1")).toBeInTheDocument()
    expect(within(sheet).getByText("−1")).toBeInTheDocument()

    await user.click(within(sheet).getByRole("button", { name: "保存" }))

    await waitFor(() => expect(saveConfig).toHaveBeenCalledTimes(1))
    expect(saveConfig.mock.calls[0]?.[1]).toBe("options.txt")
    expect(saveConfig.mock.calls[0]?.[2]).toBe("fullscreen:true\nautoJump:false\n")
    expect(useUi.getState().snack).toMatchObject({
      message: "options.txt を保存しました",
      tone: "success",
    })
  })

  it("破棄すると読み込み直した内容に戻り、変更は保存されない", async () => {
    const user = userEvent.setup()
    await renderEditor("fullscreen:false\n")

    const sw = screen.getByRole("switch", { name: "フルスクリーン" })
    await user.click(sw)
    expect(sw).toHaveAttribute("aria-checked", "true")

    await user.click(screen.getByRole("button", { name: "破棄" }))

    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "フルスクリーン" })).toHaveAttribute(
        "aria-checked",
        "false",
      ),
    )
    expect(screen.getByRole("button", { name: "差分を確認して保存" })).toBeDisabled()
    expect(saveConfig).not.toHaveBeenCalled()
  })

  it("未知のキーは「その他のキー」に残り、編集しても他の行は保持される", async () => {
    const user = userEvent.setup()
    await renderEditor("customThing:alpha\nfullscreen:false\nmodSetting:beta\n")

    await user.click(screen.getByRole("button", { name: /その他のキー/ }))
    const field = screen.getByRole("textbox", { name: "customThing" })
    expect(field).toHaveValue("alpha")

    await user.clear(field)
    await user.type(field, "gamma")
    const saved = await confirmSave(user)

    expect(saved).toBe("customThing:gamma\nfullscreen:false\nmodSetting:beta\n")
  })

  it("キーバインドの変更は該当行だけを書き換える", async () => {
    const user = userEvent.setup()
    await renderEditor("key_key.forward:key.keyboard.w\nfullscreen:false\n")

    await user.click(screen.getByRole("button", { name: /キーバインド/ }))
    const field = screen.getByRole("textbox", { name: "forward" })
    await user.clear(field)
    await user.type(field, "key.keyboard.i")

    expect(await confirmSave(user)).toBe("key_key.forward:key.keyboard.i\nfullscreen:false\n")
  })

  it("リソースパックの順序を入れ替えると、その順で resourcePacks に保存される", async () => {
    const user = userEvent.setup()
    await renderEditor('resourcePacks:["fabric","pack-a"]\n', ["pack-b"])

    await user.click(screen.getByRole("button", { name: /リソースパックの適用順序/ }))
    const items = screen.getAllByRole("listitem")
    expect(items[0]).toHaveTextContent("fabric")
    expect(items[1]).toHaveTextContent("pack-a")

    // 先頭の項目を一つ上の優先度へ（下へ移動）
    await user.click(within(items[0]).getByRole("button", { name: "優先度を上げる" }))

    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("pack-a")
    expect(await confirmSave(user)).toBe('resourcePacks:["pack-a","fabric"]\n')
  })

  it("先頭と末尾では移動できない方向のボタンが無効になる", async () => {
    await renderEditor('resourcePacks:["fabric","pack-a"]\n')

    await userEvent.setup().click(screen.getByRole("button", { name: /リソースパックの適用順序/ }))
    const items = screen.getAllByRole("listitem")
    expect(within(items[0]).getByRole("button", { name: "優先度を下げる" })).toBeDisabled()
    expect(within(items[1]).getByRole("button", { name: "優先度を上げる" })).toBeDisabled()
  })

  it("外したパックは一覧から消え、候補のチップから追加し直せる", async () => {
    const user = userEvent.setup()
    await renderEditor('resourcePacks:["fabric","pack-a"]\n', ["pack-b"])

    await user.click(screen.getByRole("button", { name: /リソースパックの適用順序/ }))
    await user.click(
      within(screen.getAllByRole("listitem")[1]).getByRole("button", { name: "外す" }),
    )
    expect(screen.getAllByRole("listitem")).toHaveLength(1)

    await user.click(screen.getByRole("button", { name: "pack-b" }))
    expect(screen.getAllByRole("listitem")).toHaveLength(2)
    expect(await confirmSave(user)).toBe('resourcePacks:["fabric","pack-b"]\n')
  })

  it("読み込みに失敗したらエラーをトーストで知らせる", async () => {
    // guard が失敗を console.error に記録するため、テストの出力は抑える
    vi.spyOn(console, "error").mockImplementation(() => {})
    readTextFile.mockRejectedValue(new Error("読み取りに失敗しました"))
    listResourcePackEntries.mockResolvedValue([])
    renderUi(<OptionsEditor />)

    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({
        message: "読み取りに失敗しました",
        tone: "error",
      }),
    )
  })

  it("読み込みに失敗したら、エラーと再読み込みだけを表示し、保存操作は出さない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    readTextFile.mockRejectedValue(new Error("読み取りに失敗しました"))
    listResourcePackEntries.mockResolvedValue([])
    renderUi(<OptionsEditor />)

    expect(await screen.findByText("options.txt を読み込めませんでした")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "再読み込み" })).toBeInTheDocument()
    // 「ファイルなし」扱いにならない（新規作成の案内も、保存ボタンも出ない）
    expect(screen.queryByText("options.txt がまだありません")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "差分を確認して保存" })).not.toBeInTheDocument()
    expect(screen.queryByRole("switch")).not.toBeInTheDocument()
    expect(saveConfig).not.toHaveBeenCalled()
  })

  it("再読み込みで成功すると、読み込んだ内容の編集画面に戻る", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const user = userEvent.setup()
    readTextFile.mockRejectedValueOnce(new Error("一時的な失敗"))
    readTextFile.mockResolvedValueOnce("fullscreen:false\n")
    listResourcePackEntries.mockResolvedValue([])
    renderUi(<OptionsEditor />)

    await user.click(await screen.findByRole("button", { name: "再読み込み" }))

    expect(await screen.findByRole("switch", { name: "フルスクリーン" })).toHaveAttribute(
      "aria-checked",
      "false",
    )
    expect(screen.queryByText("options.txt を読み込めませんでした")).not.toBeInTheDocument()
  })
})
