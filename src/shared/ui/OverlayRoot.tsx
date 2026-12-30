import { springs } from "@shared/theme/motion"
import { motion } from "motion/react"
import { createContext, type ReactNode, useContext } from "react"
import { createPortal } from "react-dom"

/** オーバーレイの描画先（アプリフレーム内に閉じ込める） */
export const OverlayRootContext = createContext<HTMLElement | null>(null)

export function Portal({ children }: { children: ReactNode }) {
  const root = useContext(OverlayRootContext)
  return root ? createPortal(children, root) : null
}

export function Scrim({ onClick }: { onClick?: () => void }) {
  return (
    <motion.div
      aria-hidden
      className="absolute inset-0 bg-scrim/60"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={springs.effects.default}
      onClick={onClick}
    />
  )
}
