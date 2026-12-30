import { useDryRun } from "@shared/stores/dryrun"
import { describe, expect, it } from "vitest"

describe("useDryRun（ドライラン要求）", () => {
  it("開始すると要求を保持し、連番の seq を付ける", () => {
    useDryRun.getState().start([{ projectId: "p1" } as never], "追加")
    const first = useDryRun.getState().req
    expect(first?.label).toBe("追加")
    expect(first?.roots).toHaveLength(1)

    useDryRun.getState().start([], "一括更新")
    const second = useDryRun.getState().req
    expect(second?.seq).toBe((first?.seq ?? 0) + 1)
  })

  it("閉じると要求を消す", () => {
    useDryRun.getState().start([], "移行")
    useDryRun.getState().close()
    expect(useDryRun.getState().req).toBeNull()
  })
})
