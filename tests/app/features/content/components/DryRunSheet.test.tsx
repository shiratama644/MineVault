// @vitest-environment jsdom
import DryRunSheet from "@features/content/components/DryRunSheet"
import type { DryRunReport, PlanItem, PlanRoot } from "@shared/core/modrinth/resolver"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import type { ApplyResult } from "@shared/core/session/types"
import { useDryRun } from "@shared/stores/dryrun"
import { useInstance } from "@shared/stores/instance"
import { useUi } from "@shared/stores/ui"
import type { Diagnostic } from "@shared/types"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { mock } from "vitest-mock-extended"
import { renderUi, screen, userEvent, waitFor, within } from "../../../support/dom"
import { mrFileFactory, mrVersionFactory } from "../../../support/factories"

const LABEL = "導入: Sodium"

/** 依存解決の結果（DryRunReport）。指定しない項目は空にする */
function report(over: Partial<DryRunReport> = {}): DryRunReport {
  return {
    items: [],
    unresolved: [],
    needEnable: [],
    incompatible: [],
    optional: [],
    embedded: [],
    versionNotes: [],
    ...over,
  }
}

function planItem(over: Partial<PlanItem> & Pick<PlanItem, "projectId" | "title">): PlanItem {
  return {
    slug: over.projectId,
    category: "mods",
    version: mrVersionFactory.build({ version_number: "1.0.0" }),
    file: mrFileFactory.build({ size: 2048 }),
    action: "install",
    reason: "requested",
    requiredBy: [],
    selected: true,
    ...over,
  }
}

const SODIUM = planItem({ projectId: "sodium", title: "Sodium", reason: "requested" })
const FABRIC_API = planItem({
  projectId: "fabric-api",
  title: "Fabric API",
  reason: "dependency",
  requiredBy: ["Sodium"],
})

let session: ReturnType<typeof mock<InstanceSession>>

/** ドライランを開く（導入の要求を store に積んでから描画する） */
function openDryRun(roots: PlanRoot[] = [{ projectId: "sodium", category: "mods" }]) {
  useDryRun.getState().start(roots, LABEL)
  return renderUi(<DryRunSheet />)
}

beforeEach(() => {
  session = mock<InstanceSession>()
  session.simulatePlan.mockResolvedValue({ newIssues: [], loaderAdvice: null })
  useInstance.setState({ session })
  useDryRun.setState({ req: null })
  useUi.setState({ snack: null })
})

afterEach(() => {
  useDryRun.setState({ req: null })
})

describe("DryRunSheet", () => {
  it("依存解決中は進行表示を出し、解決後に導入候補と依存の理由を示す", async () => {
    let finish!: (r: DryRunReport) => void
    session.planInstall.mockReturnValue(new Promise((r) => (finish = r)))
    openDryRun()

    expect(screen.getByText(/依存関係を再帰的に解決しています/)).toBeInTheDocument()

    finish(report({ items: [SODIUM, FABRIC_API] }))

    const dep = await screen.findByRole("button", { name: /Fabric API/ })
    expect(within(dep).getByText("必須依存: Sodium")).toBeInTheDocument()
    expect(
      within(screen.getByRole("button", { name: /^Sodium/ })).getByText("新規"),
    ).toBeInTheDocument()
    expect(session.planInstall).toHaveBeenCalledWith(
      [{ projectId: "sodium", category: "mods" }],
      expect.any(AbortSignal),
    )
  })

  it("選択を外すと適用件数が変わり、要求された本体は外せない", async () => {
    const user = userEvent.setup()
    session.planInstall.mockResolvedValue(report({ items: [SODIUM, FABRIC_API] }))
    openDryRun()

    await screen.findByRole("button", { name: "2 件を適用" })
    expect(screen.getByRole("button", { name: /^Sodium/ })).toBeDisabled()

    await user.click(screen.getByRole("button", { name: /Fabric API/ }))
    expect(screen.getByRole("button", { name: "1 件を適用" })).toBeEnabled()
    expect(screen.queryByRole("button", { name: "2 件を適用" })).not.toBeInTheDocument()
  })

  it("全て外すと適用できなくなる", async () => {
    const user = userEvent.setup()
    session.planInstall.mockResolvedValue(
      report({ items: [{ ...FABRIC_API, reason: "dependency", selected: true }] }),
    )
    openDryRun()

    await user.click(await screen.findByRole("button", { name: /Fabric API/ }))

    expect(screen.getByRole("button", { name: "0 件を適用" })).toBeDisabled()
  })

  it("適用すると選択中の項目だけを渡し、結果（成功・失敗）を表示する", async () => {
    const user = userEvent.setup()
    session.planInstall.mockResolvedValue(report({ items: [SODIUM, FABRIC_API] }))
    const result: ApplyResult = {
      ok: ["Sodium", "Fabric API"],
      failed: [{ title: "Lithium", error: "SHA-512 が一致しません" }],
      manual: [],
    }
    session.applyPlan.mockResolvedValue(result)
    openDryRun()

    await user.click(await screen.findByRole("button", { name: "2 件を適用" }))

    await waitFor(() => expect(session.applyPlan).toHaveBeenCalledTimes(1))
    const [items, label] = session.applyPlan.mock.calls[0] ?? []
    expect(items).toHaveLength(2)
    expect(label).toBe(LABEL)
    expect(
      await screen.findByText("2 件を導入しました（SHA-512 / SHA-1 検証済み）"),
    ).toBeInTheDocument()
    expect(screen.getByText("Sodium、Fabric API")).toBeInTheDocument()
    expect(screen.getByText("Lithium: SHA-512 が一致しません")).toBeInTheDocument()
  })

  it("適用結果の「閉じる」でシートを閉じる", async () => {
    const user = userEvent.setup()
    session.planInstall.mockResolvedValue(report({ items: [SODIUM] }))
    session.applyPlan.mockResolvedValue({ ok: ["Sodium"], failed: [], manual: [] })
    openDryRun()

    await user.click(await screen.findByRole("button", { name: "1 件を適用" }))
    await user.click(await screen.findByRole("button", { name: "閉じる" }))

    expect(useDryRun.getState().req).toBeNull()
  })

  it("競合があるときは警告付きの適用ボタンになり、承知すれば適用できる", async () => {
    const user = userEvent.setup()
    session.planInstall.mockResolvedValue(
      report({ items: [SODIUM], incompatible: [{ title: "Sodium", with: "Rubidium" }] }),
    )
    session.applyPlan.mockResolvedValue({ ok: ["Sodium"], failed: [], manual: [] })
    openDryRun()

    expect(await screen.findByText("競合（incompatible）")).toBeInTheDocument()
    expect(
      screen.getByText("「Sodium」は「Rubidium」と非互換と宣言されています。"),
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "警告を承知で適用" }))
    await waitFor(() => expect(session.applyPlan).toHaveBeenCalledTimes(1))
  })

  it("解決できない必須依存があれば理由と要求元を示し、成功の表示は出さない", async () => {
    session.planInstall.mockResolvedValue(
      report({
        items: [SODIUM],
        unresolved: [
          {
            projectId: "cloth",
            title: "Cloth Config",
            requiredBy: "Sodium",
            reason: "1.21.11 の Fabric 対応版がありません",
          },
        ],
      }),
    )
    openDryRun()

    expect(await screen.findByText("必須依存を解決できません: Cloth Config")).toBeInTheDocument()
    expect(
      screen.getByText(/1\.21\.11 の Fabric 対応版がありません（「Sodium」が要求）/),
    ).toBeInTheDocument()
    expect(screen.queryByText("問題は見つかりませんでした")).not.toBeInTheDocument()
  })

  it("無効化されている必須依存は、有効化ボタンで有効にできる", async () => {
    const user = userEvent.setup()
    session.planInstall.mockResolvedValue(
      report({
        items: [SODIUM],
        needEnable: [
          { path: "mods/cloth.jar.disabled", title: "Cloth Config", requiredBy: "Sodium" },
        ],
      }),
    )
    openDryRun()

    expect(
      await screen.findByText("必須依存「Cloth Config」が無効化されています"),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "有効化する" }))

    expect(session.toggle).toHaveBeenCalledWith("mods/cloth.jar.disabled")
    await waitFor(() => expect(useUi.getState().snack?.message).toBe("有効化しました"))
  })

  it("依存解決に失敗したらエラーの理由を表示する", async () => {
    session.planInstall.mockRejectedValue(new Error("Modrinth に接続できません"))
    openDryRun()

    expect(await screen.findByText("依存関係を解決できませんでした")).toBeInTheDocument()
    expect(screen.getByText("Modrinth に接続できません")).toBeInTheDocument()
  })

  it("mods を含むときはローダー情報と適用後に新たに出る問題を表示する", async () => {
    const issue: Diagnostic = {
      id: "breaks-1",
      severity: "warning",
      kind: "breaks",
      message: "Sodium が Iris の動作を妨げる可能性があります",
    }
    session.planInstall.mockResolvedValue(report({ items: [SODIUM] }))
    session.simulatePlan.mockResolvedValue({
      newIssues: [issue],
      loaderAdvice: "Fabric Loader 0.16 以上が必要です",
    })
    openDryRun()

    expect(await screen.findByText("Fabric Loader の更新が必要です")).toBeInTheDocument()
    expect(screen.getByText("Fabric Loader 0.16 以上が必要です")).toBeInTheDocument()
    expect(screen.getByText("適用後に新たに発生する問題（1）")).toBeInTheDocument()
    expect(screen.getByText("Sodium が Iris の動作を妨げる可能性があります")).toBeInTheDocument()
    expect(screen.queryByText("問題は見つかりませんでした")).not.toBeInTheDocument()
  })

  it("問題がなければ整合性の確認結果を成功として表示する", async () => {
    session.planInstall.mockResolvedValue(report({ items: [SODIUM] }))
    openDryRun()

    expect(await screen.findByText("問題は見つかりませんでした")).toBeInTheDocument()
  })

  it("キャンセルでは適用せずに閉じる", async () => {
    const user = userEvent.setup()
    session.planInstall.mockResolvedValue(report({ items: [SODIUM] }))
    openDryRun()

    await user.click(await screen.findByRole("button", { name: "キャンセル" }))

    expect(useDryRun.getState().req).toBeNull()
    expect(session.applyPlan).not.toHaveBeenCalled()
  })
})
