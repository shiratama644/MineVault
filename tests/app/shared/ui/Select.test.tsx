// @vitest-environment jsdom
import { Select } from "@shared/ui/Select"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { renderUi, screen, userEvent } from "../../support/dom"

const OPTIONS = [
  { value: "fast", label: "高速" },
  { value: "fancy", label: "高品質" },
  { value: "off", label: "オフ" },
]

function Harness({ onChange }: { onChange: (v: string) => void }) {
  const [value, setValue] = useState("fast")
  return (
    <Select
      label="グラフィック"
      value={value}
      options={OPTIONS}
      onChange={(v) => {
        setValue(v)
        onChange(v)
      }}
    />
  )
}

describe("Select", () => {
  it("ラベルで選択肢を見つけ、すべての選択肢を提示する", () => {
    renderUi(<Harness onChange={() => {}} />)

    const select = screen.getByLabelText("グラフィック")
    expect(select).toHaveValue("fast")
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "高速",
      "高品質",
      "オフ",
    ])
  })

  it("選択を変えると onChange に新しい値が渡り、表示も更新される", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderUi(<Harness onChange={onChange} />)

    const select = screen.getByLabelText("グラフィック")
    await user.selectOptions(select, "off")

    expect(onChange).toHaveBeenCalledWith("off")
    expect(select).toHaveValue("off")
  })
})
