// @vitest-environment jsdom
import { Switch } from "@shared/ui/Switch"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { renderUi, screen, userEvent } from "../../support/dom"

function Harness({ initial, onChange }: { initial: boolean; onChange?: (v: boolean) => void }) {
  const [checked, setChecked] = useState(initial)
  return (
    <Switch
      label="自動保存"
      checked={checked}
      onChange={(v) => {
        setChecked(v)
        onChange?.(v)
      }}
    />
  )
}

describe("Switch", () => {
  it("ラベル付きの switch として現在の状態を読み上げ可能にする", () => {
    renderUi(<Harness initial={false} />)

    expect(screen.getByRole("switch", { name: "自動保存" })).toHaveAttribute(
      "aria-checked",
      "false",
    )
  })

  it("クリックで状態が反転し、変更後の値を onChange に渡す", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderUi(<Harness initial={false} onChange={onChange} />)

    const sw = screen.getByRole("switch", { name: "自動保存" })
    await user.click(sw)
    expect(onChange).toHaveBeenLastCalledWith(true)
    expect(sw).toHaveAttribute("aria-checked", "true")

    await user.click(sw)
    expect(onChange).toHaveBeenLastCalledWith(false)
    expect(sw).toHaveAttribute("aria-checked", "false")
  })

  it("disabled のときは操作できず、状態も変わらない", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderUi(<Switch label="自動保存" checked={false} disabled onChange={onChange} />)

    const sw = screen.getByRole("switch", { name: "自動保存" })
    expect(sw).toBeDisabled()
    await user.click(sw)
    expect(onChange).not.toHaveBeenCalled()
  })
})
