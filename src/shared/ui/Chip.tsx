import { cn } from "@shared/lib/utils"
import { springs } from "@shared/theme/motion"
import { Icon } from "@shared/ui/Icon"
import { motion } from "motion/react"
import type { ReactNode } from "react"

/** フィルター／アシストチップ（見た目 32px・タップ領域 48px、選択時に pill へモーフ） */
export function Chip({
  label,
  selected,
  icon,
  onClick,
  trailingIcon,
  tone,
  className,
  disabled,
}: {
  label: ReactNode
  selected?: boolean
  icon?: string
  trailingIcon?: string
  onClick?: () => void
  tone?: "default" | "primary"
  className?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "group inline-flex h-12 shrink-0 select-none items-center disabled:opacity-40",
        className,
      )}
    >
      <motion.span
        initial={false}
        animate={{ borderRadius: selected ? 16 : 8 }}
        transition={springs.spatial.fast}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 border px-3 type-label-lg transition-colors group-active:brightness-125",
          selected
            ? "border-transparent bg-secondary-container text-on-secondary-container"
            : tone === "primary"
              ? "border-transparent bg-primary-container text-on-primary-container"
              : "border-outline-variant text-on-surface-variant",
        )}
      >
        {selected ? <Icon name="check" size={18} /> : icon ? <Icon name={icon} size={18} /> : null}
        {label}
        {trailingIcon && <Icon name={trailingIcon} size={18} />}
      </motion.span>
    </button>
  )
}
