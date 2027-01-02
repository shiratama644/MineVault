// @vitest-environment jsdom
import ConfigEditor from "@features/settings/components/ConfigEditor"
import * as services from "@shared/core/services"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { useInstance } from "@shared/stores/instance"
import { useUi } from "@shared/stores/ui"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { mock } from "vitest-mock-extended"
import { renderUi, screen, userEvent, waitFor, within } from "../../../support/dom"

vi.mock("@shared/core/services", () => ({
  listConfigTree: vi.fn(),
  readTextFile: vi.fn(),
  saveConfig: vi.fn(),
}))

const listConfigTree = vi.mocked(services.listConfigTree)
const readTextFile = vi.mocked(services.readTextFile)
const saveConfig = vi.mocked(services.saveConfig)

type Entry = services.ConfigEntry

const FABRIC_JSON: Entry = {
  path: "config/fabric.json",
  name: "fabric.json",
  depth: 0,
  kind: "file",
  size: 64,
  format: "json",
}
const SODIUM_DIR: Entry = {
  path: "config/sodium",
  name: "sodium",
  depth: 0,
  kind: "directory",
  size: 0,
  format: null,
}
const SODIUM_TOML: Entry = {
  path: "config/sodium/options.toml",
  name: "options.toml",
  depth: 1,
  kind: "file",
  size: 120,
  format: "toml",
}
const MOD_PROPS: Entry = {
  path: "config/mod.properties",
  name: "mod.properties",
  depth: 0,
  kind: "file",
  size: 30,
  format: "properties",
}

let session: ReturnType<typeof mock<InstanceSession>>

// jsdom はレイアウトを持たないため、仮想リストが高さ 0 と判断して項目を描画しない。
// 一覧の表示領域にだけ高さを与える（レイアウトの検証ではなく、項目が見える前提を作るため）。
const sizeDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight")
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
    configurable: true,
    get: () => 800,
  })
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get: () => 800,
  })
})
afterAll(() => {
  if (sizeDesc) Object.defineProperty(HTMLElement.prototype, "offsetHeight", sizeDesc)
  else delete (HTMLElement.prototype as { offsetHeight?: number }).offsetHeight
  delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight
})

beforeEach(() => {
  vi.clearAllMocks()
  session = mock<InstanceSession>()
  useInstance.setState({ session })
  useUi.setState({ snack: null, confirm: null })
})

afterEach(() => {
  useUi.setState({ confirm: null })
  vi.restoreAllMocks()
})

/** 一覧を描画し、読み込み完了を待つ */
async function renderTree(entries: Entry[]) {
  listConfigTree.mockResolvedValue(entries)
  const user = userEvent.setup()
  renderUi(<ConfigEditor />)
  await waitFor(() => expect(listConfigTree).toHaveBeenCalled())
  return user
}

/** 差分確認シート（編集シートの上に重なる dialog）を待って返す */
async function diffSheet() {
  await waitFor(() => expect(screen.getAllByRole("dialog").length).toBeGreaterThan(1))
  return screen.getAllByRole("dialog").at(-1) as HTMLElement
}

/** 一覧からファイルを開き、編集画面（下から開くシート）を返す */
async function openFile(user: ReturnType<typeof userEvent.setup>, name: string, text: string) {
  readTextFile.mockResolvedValue(text)
  await user.click(await screen.findByRole("button", { name: new RegExp(`^${name}`) }))
  return screen.findByRole("button", { name: "閉じる" })
}

describe("ConfigEditor", () => {
  it("config/ が空なら、MOD の導入と起動を案内する", async () => {
    await renderTree([])

    expect(await screen.findByText("config/ は空です")).toBeInTheDocument()
    expect(
      screen.getByText("MOD を導入してゲームを起動すると、設定ファイルがここに生成されます。"),
    ).toBeInTheDocument()
  })

  it("フォルダを閉じると中身が隠れ、開き直すと再び見える", async () => {
    const user = userEvent.setup()
    await renderTree([SODIUM_DIR, SODIUM_TOML, FABRIC_JSON])

    expect(await screen.findByText("options.toml")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: /^sodium/ }))
    expect(screen.queryByText("options.toml")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /^sodium/ }))
    expect(screen.getByText("options.toml")).toBeInTheDocument()
  })

  it("検索語で絞り込むと、一致するファイルだけを出し、クリアで元に戻る", async () => {
    const user = userEvent.setup()
    await renderTree([SODIUM_DIR, SODIUM_TOML, FABRIC_JSON, MOD_PROPS])
    await screen.findByText("fabric.json")

    await user.type(screen.getByPlaceholderText("config/ 内を検索"), "fabric")

    expect(screen.getByText("fabric.json")).toBeInTheDocument()
    expect(screen.queryByText("mod.properties")).not.toBeInTheDocument()
    expect(screen.queryByText("sodium")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "クリア" }))
    expect(screen.getByText("mod.properties")).toBeInTheDocument()
  })

  it("JSON は項目ごとの入力欄で表示され、編集して差分を確認してから保存できる", async () => {
    const user = userEvent.setup()
    await renderTree([FABRIC_JSON])
    await openFile(user, "fabric.json", '{"name":"old","enabled":false,"size":3}')

    expect(await screen.findByRole("textbox", { name: "name" })).toHaveValue("old")
    expect(screen.getByRole("switch", { name: "enabled" })).toHaveAttribute("aria-checked", "false")
    expect(screen.getByRole("textbox", { name: "size" })).toHaveValue("3")

    const name = screen.getByRole("textbox", { name: "name" })
    await user.clear(name)
    await user.type(name, "new")
    await user.click(screen.getByRole("button", { name: "差分を確認" }))
    await user.click(within(await diffSheet()).getByRole("button", { name: /保存/ }))

    await waitFor(() => expect(saveConfig).toHaveBeenCalledTimes(1))
    const [, path, saved] = saveConfig.mock.calls[0] ?? []
    expect(path).toBe("config/fabric.json")
    expect(JSON.parse(saved ?? "")).toEqual({ name: "new", enabled: false, size: 3 })
    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({
        message: "fabric.json を保存しました",
        tone: "success",
      }),
    )
  })

  it("構文エラーのあるファイルはフォーム表示せず、保存と整形を止める", async () => {
    const user = userEvent.setup()
    await renderTree([FABRIC_JSON])
    await openFile(user, "fabric.json", '{"name": ')

    expect(await screen.findByText("構文エラーのためフォーム表示できません")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "差分を確認" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "整形" })).toBeDisabled()
    expect(saveConfig).not.toHaveBeenCalled()
  })

  it("整形すると本文が整えられ、その内容で保存される", async () => {
    const user = userEvent.setup()
    await renderTree([FABRIC_JSON])
    await openFile(user, "fabric.json", '{"a":1,"b":[true]}')

    await user.click(await screen.findByRole("button", { name: "整形" }))
    await user.click(screen.getByRole("button", { name: "差分を確認" }))
    await user.click(within(await diffSheet()).getByRole("button", { name: /保存/ }))

    await waitFor(() => expect(saveConfig).toHaveBeenCalledTimes(1))
    const saved = saveConfig.mock.calls[0]?.[2] ?? ""
    expect(saved).toContain("\n")
    expect(JSON.parse(saved)).toEqual({ a: 1, b: [true] })
  })

  it("TOML をフォームで編集すると、コメントが失われる旨の警告を出す", async () => {
    const user = userEvent.setup()
    await renderTree([SODIUM_TOML])
    await openFile(user, "options.toml", '# 画質の設定\nname = "old"\n')

    const name = await screen.findByRole("textbox", { name: "name" })
    expect(screen.queryByText(/フォーム編集で再シリアライズしたため/)).not.toBeInTheDocument()

    await user.clear(name)
    await user.type(name, "new")

    expect(
      await screen.findByText(
        /フォーム編集で再シリアライズしたため、元ファイルのコメントは保存時に失われます/,
      ),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "差分を確認" }))
    expect(
      within(await diffSheet()).getByText("コメントが失われる変更を含みます。"),
    ).toBeInTheDocument()
  })

  it("properties は key=value の行ごとに、真偽値は切り替え・その他は入力で編集できる", async () => {
    const user = userEvent.setup()
    await renderTree([MOD_PROPS])
    await openFile(user, "mod.properties", "fullscreen=false\nscale=2\n")

    await user.click(await screen.findByRole("switch", { name: "fullscreen" }))
    const scale = screen.getByRole("textbox", { name: "scale" })
    await user.clear(scale)
    await user.type(scale, "3")
    await user.click(screen.getByRole("button", { name: "差分を確認" }))
    await user.click(within(await diffSheet()).getByRole("button", { name: /保存/ }))

    await waitFor(() => expect(saveConfig).toHaveBeenCalledTimes(1))
    expect(saveConfig.mock.calls[0]?.[2]).toBe("fullscreen=true\nscale=3\n")
  })

  it("未保存の変更があるままシートを閉じようとすると、破棄の確認を求める", async () => {
    const user = userEvent.setup()
    await renderTree([FABRIC_JSON])
    await openFile(user, "fabric.json", '{"name":"old"}')
    const name = await screen.findByRole("textbox", { name: "name" })
    await user.type(name, "!")

    await user.click(screen.getByRole("button", { name: "閉じる" }))

    expect(useUi.getState().confirm).toMatchObject({ title: "変更を破棄しますか？", danger: true })
    useUi.getState().answer(false)
    expect(screen.getByRole("button", { name: "閉じる" })).toBeInTheDocument()
    expect(saveConfig).not.toHaveBeenCalled()
  })
})
