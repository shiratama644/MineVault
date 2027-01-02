// @vitest-environment jsdom
import { Tabs } from "@shared/ui/Tabs"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { renderUi, screen, userEvent } from "../../support/dom"

type Section = "general" | "video" | "audio"

function Harness({ onChange }: { onChange: (v: Section) => void }) {
  const [value, setValue] = useState<Section>("general")
  return (
    <Tabs<Section>
      layoutId="settings-tabs"
      tabs={[
        { value: "general", label: "一般" },
        { value: "video", label: "映像" },
        { value: "audio", label: "音声" },
      ]}
      value={value}
      onChange={(v) => {
        setValue(v)
        onChange(v)
      }}
    />
  )
}

describe("Tabs", () => {
  it("現在のタブだけが選択状態になる", () => {
    renderUi(<Harness onChange={() => {}} />)

    const tabs = screen.getAllByRole("tab")
    expect(tabs.map((t) => t.textContent)).toEqual(["一般", "映像", "音声"])
    expect(screen.getByRole("tab", { name: "一般" })).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("tab", { name: "映像" })).toHaveAttribute("aria-selected", "false")
  })

  it("別のタブを押すと onChange が呼ばれ、選択が切り替わる", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    renderUi(<Harness onChange={onChange} />)

    await user.click(screen.getByRole("tab", { name: "音声" }))

    expect(onChange).toHaveBeenCalledWith("audio")
    expect(screen.getByRole("tab", { name: "音声" })).toHaveAttribute("aria-selected", "true")
  })

  it("選択中のタブを押しても状態は変わるが、選択は1つのまま", async () => {
    const user = userEvent.setup()
    renderUi(<Harness onChange={() => {}} />)

    await user.click(screen.getByRole("tab", { name: "一般" }))

    expect(screen.getAllByRole("tab", { selected: true })).toHaveLength(1)
  })
})
