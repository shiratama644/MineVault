// @vitest-environment jsdom
import { Dialog } from "@shared/ui/Dialog"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { renderUi, screen, userEvent, waitFor } from "../../support/dom"

function Harness({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        削除を確認
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="ワールドを削除しますか？"
        actions={
          <>
            <button type="button" onClick={() => setOpen(false)}>
              キャンセル
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm()
                setOpen(false)
              }}
            >
              削除する
            </button>
          </>
        }
      >
        この操作は取り消せません。
      </Dialog>
    </>
  )
}

describe("Dialog", () => {
  it("閉じている間は内容を表示しない", () => {
    renderUi(<Harness onConfirm={() => {}} />)

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    expect(screen.queryByText("この操作は取り消せません。")).not.toBeInTheDocument()
  })

  it("開くとタイトル・本文・操作ボタンを表示する", async () => {
    const user = userEvent.setup()
    renderUi(<Harness onConfirm={() => {}} />)

    await user.click(screen.getByRole("button", { name: "削除を確認" }))

    expect(screen.getByRole("alertdialog")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "ワールドを削除しますか？" })).toBeInTheDocument()
    expect(screen.getByText("この操作は取り消せません。")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "削除する" })).toBeInTheDocument()
  })

  it("確定操作で処理が実行され、ダイアログは閉じる", async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    renderUi(<Harness onConfirm={onConfirm} />)

    await user.click(screen.getByRole("button", { name: "削除を確認" }))
    await user.click(screen.getByRole("button", { name: "削除する" }))

    expect(onConfirm).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument())
  })

  it("キャンセルでは処理は実行されず、ダイアログだけ閉じる", async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    renderUi(<Harness onConfirm={onConfirm} />)

    await user.click(screen.getByRole("button", { name: "削除を確認" }))
    await user.click(screen.getByRole("button", { name: "キャンセル" }))

    expect(onConfirm).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument())
  })
})
