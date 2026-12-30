import { springFromRatio, springs } from "@shared/theme/motion"
import { describe, expect, it } from "vitest"

describe("springFromRatio", () => {
  it("減衰比から絶対減衰係数（2 × 減衰比 × √(k·m)）を求める", () => {
    expect(springFromRatio(100, 0.5)).toEqual({
      type: "spring",
      stiffness: 100,
      damping: 2 * 0.5 * Math.sqrt(100),
      mass: 1,
    })
  })

  it("質量を指定すると減衰係数に反映される", () => {
    const s = springFromRatio(400, 1, 4)
    expect(s.mass).toBe(4)
    expect(s.damping).toBeCloseTo(2 * 1 * Math.sqrt(400 * 4))
  })

  it("臨界減衰（減衰比 1）のトークンはオーバーシュートしない組として定義されている", () => {
    expect(springs.effects.default.damping).toBeCloseTo(2 * Math.sqrt(1600))
    expect(springs.effects.fast.stiffness).toBeGreaterThan(springs.effects.default.stiffness)
  })

  it("Spatial トークンは剛性の大きい順に fast・default・slow", () => {
    const { fast, default: d, slow } = springs.spatial
    expect(fast.stiffness).toBeGreaterThan(d.stiffness)
    expect(d.stiffness).toBeGreaterThan(slow.stiffness)
  })
})
