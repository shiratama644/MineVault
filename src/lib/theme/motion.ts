/**
 * M3 Expressive モーション物理トークン。
 * motion の transition は dampingRatio ではなく絶対減衰係数を受け取るため、
 * damping = 2 * dampingRatio * sqrt(stiffness * mass) で変換する。
 */
export interface SpringToken {
  type: "spring"
  stiffness: number
  damping: number
  mass: number
}

export function springFromRatio(stiffness: number, dampingRatio: number, mass = 1): SpringToken {
  return {
    type: "spring",
    stiffness,
    damping: 2 * dampingRatio * Math.sqrt(stiffness * mass),
    mass,
  }
}

export const springs = {
  /** Spatial: 位置・サイズ・形状（オーバーシュートあり） */
  spatial: {
    fast: springFromRatio(800, 0.6),
    default: springFromRatio(380, 0.8),
    slow: springFromRatio(200, 0.8),
  },
  /** Effects: 色・不透明度（オーバーシュートなし） */
  effects: {
    fast: springFromRatio(3800, 1),
    default: springFromRatio(1600, 1),
    slow: springFromRatio(800, 1),
  },
} as const
