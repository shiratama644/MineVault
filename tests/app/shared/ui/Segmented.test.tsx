// @vitest-environment jsdom
import { Segmented } from "@shared/ui/Segmented"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { renderUi, screen, userEvent } from "../../support/dom"

type Kind = "mods" | "packs" | "worlds"

const OPTIONS: { value: Kind; label: string; badge?: number }[] = [
  { value: "mods", label: "Mod", badge: 12 },
  { value: "packs", label: "パック" },
  { value: "worlds", label: "ワールド", badge: 0 },
]

function Harness({ onChange }: { onChange: (v: Kind) => void }) {
  const [value, setValue] = useState<Kind>("mods")
  return (
    <Segmented
      options={OPTIONS}
      value={value}
      onChange={(v) => {
        setValue(v)
        onChange(v)
      }}
    />
  )
}

describe("Segmented", () => {
  it("選択中の項目だけ aria-selected が true になる", () => {
    renderUi(<Harness onChange={() => {}} />)

    expect(screen.getByRole("tab", { name: /Mod/ })).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("tab", { name: "パック" })).toHaveAttribute("aria-selected", "false")
  })

  it("件数バッジは 1 以上のときだけ表示する", () => {
    renderUi(<Harness onChange={() => {}} />)

    expect(screen.getByText("12")).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "ワールド" })).not.toHaveTextContent("0")
  })

  it("タブをクリックすると onChange が呼ばれ、選択が移る", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderUi(<Harness onChange={onChange} />)

    await user.click(screen.getByRole("tab", { name: "パック" }))

    expect(onChange).toHaveBeenCalledWith("packs")
    expect(screen.getByRole("tab", { name: "パック" })).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("tab", { name: /Mod/ })).toHaveAttribute("aria-selected", "false")
  })
})
