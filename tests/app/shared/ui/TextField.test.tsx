// @vitest-environment jsdom
import { TextField } from "@shared/ui/TextField"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { renderUi, screen, userEvent } from "../../support/dom"

function Harness({ onEnter }: { onEnter?: () => void }) {
  const [value, setValue] = useState("")
  return <TextField label="ワールド名" value={value} onChange={setValue} onEnter={onEnter} />
}

describe("TextField", () => {
  it("ラベルから入力欄を見つけられ、入力した内容が画面に反映される", async () => {
    const user = userEvent.setup()
    renderUi(<Harness />)

    const input = screen.getByLabelText("ワールド名")
    await user.type(input, "Survival")

    expect(input).toHaveValue("Survival")
  })

  it("Enter キーで onEnter が呼ばれ、他のキーでは呼ばれない", async () => {
    const user = userEvent.setup()
    const onEnter = vi.fn()
    renderUi(<Harness onEnter={onEnter} />)

    const input = screen.getByLabelText("ワールド名")
    await user.type(input, "a")
    expect(onEnter).not.toHaveBeenCalled()

    await user.keyboard("{Enter}")
    expect(onEnter).toHaveBeenCalledTimes(1)
  })

  it("エラーがあるときはヒントの代わりにエラー文を表示する", () => {
    renderUi(
      <TextField
        label="ポート"
        value="99999"
        onChange={() => {}}
        hint="1〜65535 の数値"
        error="範囲外の値です"
      />,
    )

    expect(screen.getByText("範囲外の値です")).toBeInTheDocument()
    expect(screen.queryByText("1〜65535 の数値")).not.toBeInTheDocument()
  })

  it("エラーがなければヒントを表示し、どちらもなければ補足文は出ない", () => {
    const { unmount } = renderUi(
      <TextField label="ポート" value="" onChange={() => {}} hint="1〜65535 の数値" />,
    )
    expect(screen.getByText("1〜65535 の数値")).toBeInTheDocument()
    unmount()

    const { container } = renderUi(<TextField label="ポート" value="" onChange={() => {}} />)
    expect(container.querySelector("p")).toBeNull()
  })
})
