// @vitest-environment jsdom
import { Button, IconButton } from "@shared/ui/Button"
import { describe, expect, it, vi } from "vitest"
import { renderUi, screen, userEvent } from "../../support/dom"

describe("Button", () => {
  it("名前で見つけてクリックでき、押下時に onClick が1回呼ばれる", async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    renderUi(<Button onClick={onClick}>保存</Button>)

    await user.click(screen.getByRole("button", { name: "保存" }))

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it("disabled のときは押せず、onClick も呼ばれない", async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    renderUi(
      <Button disabled onClick={onClick}>
        保存
      </Button>,
    )

    const button = screen.getByRole("button", { name: "保存" })
    expect(button).toBeDisabled()
    await user.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it("loading 中は読み込み中の表示に変わり、操作できなくなる", async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    renderUi(
      <Button loading onClick={onClick}>
        保存
      </Button>,
    )

    expect(screen.getByRole("status", { name: "読み込み中" })).toBeInTheDocument()
    // 読み込み中の表示は aria-label としてボタン名にも含まれるため、部分一致で対象を特定する
    const button = screen.getByRole("button", { name: /保存/ })
    expect(button).toBeDisabled()
    await user.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })
})

describe("IconButton", () => {
  it("aria-label で操作対象を特定でき、押下で onClick が呼ばれる", async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()
    renderUi(<IconButton icon="close" label="外す" onClick={onClick} />)

    await user.click(screen.getByRole("button", { name: "外す" }))

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it("selected のときは aria-pressed で選択状態を伝える", () => {
    renderUi(<IconButton icon="star" label="お気に入り" selected />)

    expect(screen.getByRole("button", { name: "お気に入り" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
  })

  it("バッジは 99 を超えると 99+ と表示し、0 のときは表示しない", () => {
    const { unmount } = renderUi(<IconButton icon="notifications" label="通知" badge={120} />)
    expect(screen.getByText("99+")).toBeInTheDocument()
    unmount()

    renderUi(<IconButton icon="notifications" label="通知" badge={0} />)
    expect(screen.queryByText("0")).not.toBeInTheDocument()
  })
})
