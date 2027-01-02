// @vitest-environment jsdom
import InstanceTab from "@features/instance/components/InstanceTab"
import * as manager from "@shared/core/instance/manager"
import { createSample } from "@shared/core/instance/sample"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import * as system from "@shared/core/system"
import { pickFiles } from "@shared/lib/files"
import { downloadBlob, formatBytes } from "@shared/lib/format"
import { useInstance } from "@shared/stores/instance"
import { useUi } from "@shared/stores/ui"
import type { Diagnostic, UpdateInfo } from "@shared/types"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { mock } from "vitest-mock-extended"
import { answerConfirm, renderUi, screen, userEvent, waitFor, within } from "../../../support/dom"
import {
  diagnosticFactory,
  instanceRecordFactory,
  updateInfoFactory,
  vfsNodeFactory,
} from "../../../support/factories"

vi.mock("@shared/core/instance/manager", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/core/instance/manager")>()),
  listInstances: vi.fn(),
  mountFolder: vi.fn(),
  reopenInstance: vi.fn(),
  importArchive: vi.fn(),
  deleteInstance: vi.fn(),
  cleanupStaging: vi.fn(),
  fsaSupported: vi.fn(),
}))
vi.mock("@shared/core/instance/sample", () => ({ createSample: vi.fn() }))
vi.mock("@shared/core/system", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/core/system")>()),
  estimateStorage: vi.fn(),
}))
vi.mock("@shared/lib/format", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/lib/format")>()),
  downloadBlob: vi.fn(),
}))
vi.mock("@shared/lib/files", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/lib/files")>()),
  pickFiles: vi.fn(),
}))

const listInstances = vi.mocked(manager.listInstances)
const reopenInstance = vi.mocked(manager.reopenInstance)
const deleteInstance = vi.mocked(manager.deleteInstance)
const mountFolder = vi.mocked(manager.mountFolder)
const fsaSupported = vi.mocked(manager.fsaSupported)
const createSampleMock = vi.mocked(createSample)
const estimateStorage = vi.mocked(system.estimateStorage)
const downloadBlobMock = vi.mocked(downloadBlob)
const pickFilesMock = vi.mocked(pickFiles)

let session: ReturnType<typeof mock<InstanceSession>>

/** 開いているインスタンスの画面（ダッシュボード）を用意する */
function openDashboard(
  over: {
    record?: Partial<ReturnType<typeof instanceRecordFactory.build>>
    nodes?: ReturnType<typeof vfsNodeFactory.build>[]
    updates?: Record<string, UpdateInfo>
    diagnostics?: Diagnostic[]
    mcMismatch?: number
    pendingCount?: number
    loaderVersions?: { version: string; stable: boolean }[]
  } = {},
) {
  const record = instanceRecordFactory.build(over.record)
  useInstance.setState({
    status: "ready",
    record,
    session,
    nodes: Object.fromEntries((over.nodes ?? []).map((n) => [n.path, n])),
    updates: over.updates ?? {},
    diagnostics: over.diagnostics ?? [],
    mcMismatch: over.mcMismatch ?? 0,
    pendingCount: over.pendingCount ?? 0,
    stage: 3,
    identifyState: "done",
    loaderVersions: over.loaderVersions ?? [],
  })
  return record
}

beforeEach(() => {
  vi.clearAllMocks()
  session = mock<InstanceSession>()
  session.setLoader.mockResolvedValue(undefined)
  session.exportZip.mockResolvedValue(new Blob(["zip"]))
  session.dispose.mockReturnValue(undefined)
  listInstances.mockResolvedValue([])
  fsaSupported.mockReturnValue(true)
  estimateStorage.mockResolvedValue({ usage: 0, quota: 0, free: 0 })
  useInstance.setState({ status: "idle", record: null, session: null, instances: [] })
})

describe("InstanceTab: 未選択時（導入画面）", () => {
  it("開き方の案内を出し、ブラウザ未対応ならフォルダのマウントは使えないと示す", async () => {
    fsaSupported.mockReturnValue(false)
    useInstance.setState({ status: "idle" })
    renderUi(<InstanceTab />)

    expect(await screen.findByText(".minecraft フォルダをマウント")).toBeInTheDocument()
    expect(
      screen.getByText("このブラウザは未対応です（Chrome for Android 132+ が必要）"),
    ).toBeInTheDocument()
    expect(screen.getByText("ZIP / .mrpack をインポート")).toBeInTheDocument()
    expect(screen.getByText("サンプルで試す")).toBeInTheDocument()
  })

  it("保存済みのインスタンスを一覧に出す", async () => {
    useInstance.setState({
      status: "idle",
      instances: [
        instanceRecordFactory.build({ name: "Survival", origin: "zip", loaderVersion: "0.18.4" }),
      ],
    })
    renderUi(<InstanceTab />)

    expect(await screen.findByText("保存済みインスタンス")).toBeInTheDocument()
    expect(screen.getByText("Survival")).toBeInTheDocument()
    expect(screen.getByText(/ZIP インポート · Fabric 0\.18\.4/)).toBeInTheDocument()
  })

  it("保存済みを開くと、アクセス許可が必要ならその旨と再接続の導線を出す", async () => {
    const user = userEvent.setup()
    const saved = instanceRecordFactory.build({ name: "Folder Pack", backend: "fsa" })
    useInstance.setState({ status: "idle", instances: [saved] })
    reopenInstance.mockResolvedValueOnce("permission")
    renderUi(<InstanceTab />)

    await user.click(await screen.findByText("Folder Pack"))

    expect(await screen.findByText("フォルダへのアクセス許可が必要です")).toBeInTheDocument()
    expect(reopenInstance).toHaveBeenCalledWith(saved, true)

    reopenInstance.mockResolvedValueOnce("permission")
    await user.click(screen.getByRole("button", { name: "「Folder Pack」に再接続" }))
    await waitFor(() => expect(reopenInstance).toHaveBeenCalledTimes(2))
  })

  it("保存データが消えていたら、警告を出して登録も削除する", async () => {
    const user = userEvent.setup()
    const saved = instanceRecordFactory.build({ name: "Gone" })
    useInstance.setState({ status: "idle", instances: [saved] })
    reopenInstance.mockResolvedValueOnce("missing")
    listInstances.mockResolvedValue([])
    renderUi(<InstanceTab />)

    await user.click(await screen.findByText("Gone"))

    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({
        message:
          "「Gone」の保存データが見つかりません（一時ストレージが破棄された可能性があります）",
        tone: "warning",
      }),
    )
    expect(deleteInstance).toHaveBeenCalledWith(saved)
  })

  it("保存済みを削除する時は確認を挟み、OPFS の場合は取り消せない旨を示す", async () => {
    const user = userEvent.setup()
    const saved = instanceRecordFactory.build({ name: "Old Pack", backend: "opfs" })
    useInstance.setState({ status: "idle", instances: [saved] })
    renderUi(<InstanceTab />)

    await user.click(await screen.findByRole("button", { name: "Old Pack を一覧から削除" }))
    const request = await answerConfirm(true)

    expect(request).toMatchObject({
      title: "「Old Pack」を削除しますか？",
      message: expect.stringContaining("取り消せません"),
      confirmLabel: "削除",
      danger: true,
    })
    await waitFor(() => expect(deleteInstance).toHaveBeenCalledWith(saved))
    expect(useUi.getState().snack).toMatchObject({ message: "削除しました", tone: "success" })
  })

  it("削除の確認をキャンセルすると、何も削除しない", async () => {
    const user = userEvent.setup()
    useInstance.setState({
      status: "idle",
      instances: [instanceRecordFactory.build({ name: "Keep" })],
    })
    renderUi(<InstanceTab />)

    await user.click(await screen.findByRole("button", { name: "Keep を一覧から削除" }))
    await answerConfirm(false)

    expect(deleteInstance).not.toHaveBeenCalled()
  })

  it("フォルダのマウントが失敗したら、エラーを通知する", async () => {
    const user = userEvent.setup()
    vi.spyOn(console, "error").mockImplementation(() => {})
    mountFolder.mockRejectedValueOnce(new Error("フォルダへのアクセスが拒否されました"))
    useInstance.setState({ status: "idle" })
    renderUi(<InstanceTab />)

    await user.click(await screen.findByText(".minecraft フォルダをマウント"))

    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({
        message: "フォルダへのアクセスが拒否されました",
        tone: "error",
      }),
    )
  })

  it("ZIP を選んでいない時は、インポートを行わない", async () => {
    const user = userEvent.setup()
    pickFilesMock.mockResolvedValueOnce([])
    useInstance.setState({ status: "idle" })
    renderUi(<InstanceTab />)

    await user.click(await screen.findByText("ZIP / .mrpack をインポート"))

    await waitFor(() => expect(pickFilesMock).toHaveBeenCalled())
    expect(manager.importArchive).not.toHaveBeenCalled()
  })

  it("サンプルの作成に失敗したら、エラーを通知する", async () => {
    const user = userEvent.setup()
    vi.spyOn(console, "error").mockImplementation(() => {})
    createSampleMock.mockRejectedValueOnce(new Error("保存領域が不足しています"))
    useInstance.setState({ status: "idle" })
    renderUi(<InstanceTab />)

    await user.click(await screen.findByText("サンプルで試す"))

    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({
        message: "保存領域が不足しています",
        tone: "error",
      }),
    )
  })
})

describe("InstanceTab: 開いているインスタンスのダッシュボード", () => {
  it("名前・保存方式・出自・バージョンを表示する", async () => {
    openDashboard({
      record: { name: "My Pack", backend: "opfs", origin: "zip", javaVersion: 21 },
    })
    renderUi(<InstanceTab />)

    expect(await screen.findByText("My Pack")).toBeInTheDocument()
    expect(screen.getByText("OPFS 作業ストレージ")).toBeInTheDocument()
    expect(screen.getByText("ZIP インポート")).toBeInTheDocument()
    expect(screen.getByText("Minecraft 1.21.11")).toBeInTheDocument()
    expect(screen.getByText("Java 21")).toBeInTheDocument()
  })

  it("MOD・更新・Unknown・診断の件数を示し、押すと該当の画面へ移る", async () => {
    const user = userEvent.setup()
    openDashboard({
      nodes: [
        vfsNodeFactory.build({ name: "a.jar", path: "mods/a.jar" }),
        vfsNodeFactory.build({ name: "b.jar", path: "mods/b.jar", unknownState: "pending" }),
        vfsNodeFactory.build({
          name: "c.zip",
          path: "resourcepacks/c.zip",
          category: "resourcepacks",
        }),
      ],
      updates: { "mods/a.jar": updateInfoFactory.build() },
      diagnostics: [
        diagnosticFactory.build({
          id: "x1",
          severity: "error",
          kind: "missing-required",
          message: "不足",
        }),
        diagnosticFactory.build({
          id: "x2",
          severity: "info",
          kind: "missing-recommended",
          message: "参考",
        }),
      ],
    })
    renderUi(<InstanceTab />)

    // 件数はカードのラベルと一緒に読む（MOD は mods/ の 2 件、info の診断は数えない）
    expect(await screen.findByRole("button", { name: /MOD/ })).toHaveTextContent(/2\s*MOD/)
    expect(screen.getByRole("button", { name: /更新あり/ })).toHaveTextContent(/1\s*更新あり/)
    expect(screen.getByRole("button", { name: /Unknown/ })).toHaveTextContent(/1\s*Unknown/)
    expect(screen.getByRole("button", { name: /診断/ })).toHaveTextContent(/1\s*診断/)

    await user.click(screen.getByRole("button", { name: /Unknown/ }))
    expect(useUi.getState().sub.content).toBe("unknown")

    await user.click(screen.getByRole("button", { name: /更新あり/ }))
    expect(useUi.getState().tab).toBe("content")
  })

  it("ブラウザ保存領域の使用量を表示する", async () => {
    estimateStorage.mockResolvedValue({
      usage: 1024 * 1024,
      quota: 4 * 1024 * 1024 * 1024,
      free: 4 * 1024 * 1024 * 1024 - 1024 * 1024,
    })
    openDashboard()
    renderUi(<InstanceTab />)

    expect(
      await screen.findByText(
        `ブラウザ保存領域: ${formatBytes(1024 * 1024)} / ${formatBytes(4 * 1024 * 1024 * 1024)} 使用中`,
      ),
    ).toBeInTheDocument()
  })

  it("検出された Minecraft バージョンが対象と違えば、移行ウィザードへの導線を出す", async () => {
    const user = userEvent.setup()
    openDashboard({ record: { detectedMc: "1.20.1" } })
    renderUi(<InstanceTab />)

    expect(await screen.findByText("1.21.11 への移行が必要な可能性があります")).toBeInTheDocument()
    expect(
      screen.getByText("このインスタンスは Minecraft 1.20.1 向けとして検出されました。"),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "移行ウィザードを開く" }))

    expect(useUi.getState().sub.content).toBe("migrate")
  })

  it("一時メモリで動いている時は、再読み込みで作業内容が失われる旨を警告する", async () => {
    openDashboard({ record: { storageKind: "memory" } })
    renderUi(<InstanceTab />)

    expect(await screen.findByText("作業データは一時メモリ上にあります")).toBeInTheDocument()
  })

  it("実フォルダの未同期の変更があれば、同期プランへの導線を出す", async () => {
    const user = userEvent.setup()
    openDashboard({ record: { backend: "fsa" }, pendingCount: 2 })
    renderUi(<InstanceTab />)

    expect(await screen.findByText("未同期の変更が 2 件あります")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "同期プランを確認" }))

    expect(useUi.getState().sub.instance).toBe("sync")
  })

  it("閉じるを押すと、セッションを終えて導入画面へ戻る", async () => {
    const user = userEvent.setup()
    openDashboard()
    renderUi(<InstanceTab />)

    await user.click(await screen.findByRole("button", { name: "閉じる" }))

    await waitFor(() => expect(session.dispose).toHaveBeenCalled())
    expect(useInstance.getState().session).toBeNull()
    expect(useInstance.getState().record).toBeNull()
  })

  it("登録を削除すると、確認のうえで削除して導入画面へ戻る", async () => {
    const user = userEvent.setup()
    const record = openDashboard({ record: { name: "Dash", backend: "fsa" } })
    renderUi(<InstanceTab />)

    await user.click(await screen.findByRole("button", { name: "登録を削除" }))
    const request = await answerConfirm(true)

    expect(request).toMatchObject({
      title: "「Dash」を削除しますか？",
      message: "実フォルダは削除されません。アプリ内の登録情報のみ削除します。",
    })
    await waitFor(() => expect(deleteInstance).toHaveBeenCalledWith(record))
  })
})

describe("InstanceTab: ローダー・エクスポート", () => {
  it("Fabric Loader を手動で選ぶと、そのバージョンを設定する", async () => {
    const user = userEvent.setup()
    openDashboard({
      record: { loaderMode: "auto", loaderVersion: null },
      loaderVersions: [
        { version: "0.18.4", stable: true },
        { version: "0.18.3", stable: false },
      ],
    })
    renderUi(<InstanceTab />)

    await user.click(await screen.findByRole("button", { name: /Fabric Loader/ }))
    const sheet = await screen.findByRole("dialog")
    expect(within(sheet).getByText(/2 件/)).toBeInTheDocument()
    expect(within(sheet).getByText("安定版")).toBeInTheDocument()

    await user.click(within(sheet).getByRole("button", { name: "0.18.3" }))

    await waitFor(() => expect(session.setLoader).toHaveBeenCalledWith("0.18.3", "manual"))
    expect(useUi.getState().snack).toMatchObject({
      message: "Fabric Loader 設定を更新しました",
      tone: "success",
    })
  })

  it("手動入力は形式が正しいときだけ適用でき、その値を設定する", async () => {
    const user = userEvent.setup()
    openDashboard({ loaderVersions: [] })
    renderUi(<InstanceTab />)

    await user.click(await screen.findByRole("button", { name: /Fabric Loader/ }))
    const sheet = await screen.findByRole("dialog")
    const apply = within(sheet).getByRole("button", { name: "適用" })
    const input = within(sheet).getByLabelText("手動入力")

    await user.type(input, "abc")
    expect(apply).toBeDisabled()

    await user.clear(input)
    await user.type(input, "0.18.5")
    expect(apply).toBeEnabled()
    await user.click(apply)

    await waitFor(() => expect(session.setLoader).toHaveBeenCalledWith("0.18.5", "manual"))
  })

  it("ZIP を書き出すと、インスタンス名から作ったファイル名で保存する", async () => {
    const user = userEvent.setup()
    openDashboard({ record: { name: "My/Pack" } })
    renderUi(<InstanceTab />)

    await user.click(await screen.findByText("ZIP エクスポート"))
    const sheet = await screen.findByRole("dialog")
    await user.click(within(sheet).getByRole("button", { name: "書き出す" }))

    await waitFor(() => expect(downloadBlobMock).toHaveBeenCalled())
    expect(session.exportZip).toHaveBeenCalledWith("light", expect.any(Function))
    expect(downloadBlobMock.mock.calls[0]?.[1]).toBe("My_Pack-pack.zip")
    expect(useUi.getState().snack).toMatchObject({ message: "ZIP を書き出しました" })
  })

  it("書き出しに失敗したら、エラーを通知し、作業中の表示を解除する", async () => {
    const user = userEvent.setup()
    vi.spyOn(console, "error").mockImplementation(() => {})
    session.exportZip.mockRejectedValueOnce(new Error("容量が足りません"))
    openDashboard()
    renderUi(<InstanceTab />)

    await user.click(await screen.findByText("ZIP エクスポート"))
    const sheet = await screen.findByRole("dialog")
    await user.click(within(sheet).getByRole("button", { name: "書き出す" }))

    await waitFor(() =>
      expect(useUi.getState().snack).toMatchObject({ message: "容量が足りません", tone: "error" }),
    )
    expect(downloadBlobMock).not.toHaveBeenCalled()
    expect(useInstance.getState().busy).toBeNull()
  })
})
