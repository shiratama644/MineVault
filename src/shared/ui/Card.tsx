import { cn } from "@shared/lib/utils"
import { springs } from "@shared/theme/motion"
import { stateLayer } from "@shared/ui/Button"
import { motion } from "motion/react"
import type { ReactNode } from "react"

export function Card({
  children,
  className,
  onClick,
  selected,
  tone = "default",
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
  selected?: boolean
  tone?: "default" | "low" | "high" | "outlined"
}) {
  const bg = selected
    ? "bg-secondary-container text-on-secondary-container"
    : tone === "low"
      ? "bg-surface-container-low"
      : tone === "high"
        ? "bg-surface-container-high"
        : tone === "outlined"
          ? "border border-outline-variant"
          : "bg-surface-container"
  if (!onClick) {
    return (
      <motion.div
        initial={false}
        animate={{ borderRadius: selected ? 28 : 16 }}
        transition={springs.spatial.default}
        className={cn(bg, className)}
      >
        {children}
      </motion.div>
    )
  }
  return (
    <motion.div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onClick()}
      initial={false}
      animate={{ borderRadius: selected ? 28 : 16 }}
      whileTap={{ scale: 0.985, borderRadius: 24 }}
      transition={springs.spatial.default}
      className={cn(stateLayer, "cursor-pointer select-none text-left", bg, className)}
    >
      {children}
    </motion.div>
  )
}
