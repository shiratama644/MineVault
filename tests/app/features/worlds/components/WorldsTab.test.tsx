// @vitest-environment jsdom
import WorldsTab from "@features/worlds/components/WorldsTab"
import * as services from "@shared/core/services"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { useInstance } from "@shared/stores/instance"
import { useUi } from "@shared/stores/ui"
import type { VfsNode, WorldSummary } from "@shared/types"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mock } from "vitest-mock-extended"
import { renderUi, screen, userEvent, waitFor } from "../../../support/dom"

vi.mock("@shared/core/services", () => ({
  listWorlds: vi.fn(),
  readImage: vi.fn(),
  scanWorldDatapacks: vi.fn(),
  backupWorld: vi.fn(),
  saveBackupInInstance: vi.fn(),
  restoreWorld: vi.fn(),
}))

const listWorlds = vi.mocked(services.listWorlds)
const readImage = vi.mocked(services.readImage)
const scanWorldDatapacks = vi.mocked(services.scanWorldDatapacks)
const backupWorld = vi.mocked(services.backupWorld)
const saveBackupInInstance = vi.mocked(services.saveBackupInInstance)

function world(over: Partial<WorldSummary> & Pick<WorldSummary, "id" | "name">): WorldSummary {
  return {
    path: `saves/${over.id}`,
    gameType: 0,
    hardcore: false,
    lastPlayed: 0,
    hasIcon: false,
    enabledPacks: [],
    disabledPacks: [],
    ...over,
  }
}

/** セーブ内のデータパック（VfsNode）。既定は有効・取得元なし */
function datapack(over: Partial<VfsNode> & Pick<VfsNode, "path" | "name">): VfsNode {
  return {
    id: over.path,
    kind: "file",
    childrenLoaded: false,
    dirtyState: "clean",
    isDisabledMod: false,
    sourceType: "fsa",
    fingerprint: { size: 10 },
    ...over,
  }
}

const SURVIVAL = world({
  id: "survival-base",
  name: "Survival Base",
  gameType: 0,
  difficulty: 3,
  seed: "-123456",
  versionName: "1.21.11",
  allowCommands: false,
})
const HARDCORE = world({ id: "hardcore-run", name: "Hardcore Run", gameType: 1, hardcore: true })

let session: ReturnType<typeof mock<InstanceSession>>

beforeEach(() => {
  vi.clearAllMocks()
  session = mock<InstanceSession>()
  useInstance.setState({ session, events: [], nodes: {} })
  useUi.setState({ snack: null, confirm: null })
  readImage.mockResolvedValue(null)
  scanWorldDatapacks.mockResolvedValue(undefined)
})

afterEach(() => {
  useUi.setState({ confirm: null })
  vi.restoreAllMocks()
})

/** ワールド一覧の読み込み完了を待つ */
async function renderList(worlds: WorldSummary[]) {
  listWorlds.mockResolvedValue(worlds)
  renderUi(<WorldsTab />)
  await waitFor(() => expect(listWorlds).toHaveBeenCalled())
}

describe("WorldsTab", () => {
  it("インスタンスが開かれていなければ、開くよう案内する", () => {
    useInstance.setState({ session: null })
    renderUi(<WorldsTab />)

    expect(screen.getByText("インスタンスが開かれていません")).toBeInTheDocument()
    expect(listWorlds).not.toHaveBeenCalled()
  })

  it("ワールドの名前・ゲームモード・ハードコア表示を一覧に出す", async () => {
    await renderList([SURVIVAL, HARDCORE])

    expect(await screen.findByText("Survival Base")).toBeInTheDocument()
    expect(screen.getByText("Hardcore Run")).toBeInTheDocument()
    expect(screen.getByText("サバイバル")).toBeInTheDocument()
    expect(screen.getByText("クリエイティブ")).toBeInTheDocument()
    expect(screen.getByText("ハードコア")).toBeInTheDocument()
  })

  it("解析できないワールドには解析エラーを示す", async () => {
    await renderList([world({ id: "broken", name: "Broken", error: "level.dat を読めません" })])

    expect(await screen.findByText("解析エラー")).toBeInTheDocument()
  })

  it("ワールドが無いときは、バックアップから復元できることを案内する", async () => {
    await renderList([])

    expect(await screen.findByText("ワールドがありません")).toBeInTheDocument()
  })

  it("一覧の読み込みに失敗したら、エラーをトーストで知らせる", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    listWorlds.mockRejectedValue(new Error("saves/ を読めません"))
    renderUi(<WorldsTab />)

    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({
        message: "saves/ を読めません",
        tone: "error",
      }),
    )
  })

  it("ワールドを開くと詳細（設定値）を表示し、データパックを走査する", async () => {
    const user = userEvent.setup()
    await renderList([SURVIVAL])
    await user.click(await screen.findByRole("button", { name: /Survival Base/ }))

    expect(await screen.findByText("ゲームモード")).toBeInTheDocument()
    expect(screen.getByText("ハード")).toBeInTheDocument()
    expect(screen.getByText("-123456")).toBeInTheDocument()
    expect(screen.getByText("不可")).toBeInTheDocument() // allowCommands: false（チート）
    expect(scanWorldDatapacks).toHaveBeenCalledWith(session, "survival-base")
    expect(screen.getByText("saves/survival-base/datapacks/ は空です。")).toBeInTheDocument()
  })

  it("ワールドのデータパックは有効・無効を切り替えられる", async () => {
    const user = userEvent.setup()
    useInstance.setState({
      nodes: {
        "saves/survival-base/datapacks/fancy.zip": datapack({
          path: "saves/survival-base/datapacks/fancy.zip",
          name: "fancy.zip",
          worldId: "survival-base",
        }),
      },
    })
    await renderList([SURVIVAL])
    await user.click(await screen.findByRole("button", { name: /Survival Base/ }))

    expect(await screen.findByText("データパック（1）")).toBeInTheDocument()
    await user.click(screen.getByRole("switch", { name: "fancy.zip を有効化" }))

    expect(session.toggle).toHaveBeenCalledWith("saves/survival-base/datapacks/fancy.zip")
  })

  it("backups/ への保存は、保存先と大きさをトーストで示す", async () => {
    const user = userEvent.setup()
    backupWorld.mockResolvedValue(new Blob(["abc"]))
    saveBackupInInstance.mockResolvedValue("backups/survival-base.zip")
    await renderList([SURVIVAL])
    await user.click(await screen.findByRole("button", { name: /Survival Base/ }))

    await user.click(await screen.findByRole("button", { name: "backups/ に保存" }))

    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({
        message: "backups/survival-base.zip に保存しました（3 B）",
        tone: "success",
      }),
    )
    expect(backupWorld).toHaveBeenCalledWith(session, "survival-base", expect.any(Function))
  })

  it("削除は確認を経てから DELETE_FILE として実行し、取り消せばなにもしない", async () => {
    const user = userEvent.setup()
    await renderList([SURVIVAL])
    await user.click(await screen.findByRole("button", { name: /Survival Base/ }))
    await user.click(await screen.findByRole("button", { name: "削除" }))

    // 確認の要求が出て、まだ実行はされない
    expect(useUi.getState().confirm).toMatchObject({
      title: "ワールド「Survival Base」を削除しますか？",
      danger: true,
    })
    expect(session.exec).not.toHaveBeenCalled()

    useUi.getState().answer(false)
    expect(session.exec).not.toHaveBeenCalled()

    await user.click(screen.getByRole("button", { name: "削除" }))
    useUi.getState().answer(true)

    await waitFor(() => expect(session.exec).toHaveBeenCalledTimes(1))
    expect(session.exec).toHaveBeenCalledWith({
      type: "DELETE_FILE",
      path: "saves/survival-base",
      label: "ワールド削除: Survival Base",
    })
  })
})
