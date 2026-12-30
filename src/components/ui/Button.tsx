import { type HTMLMotionProps, motion } from "motion/react"
import type { ReactNode } from "react"
import { LoadingIndicator } from "@/components/ui/Feedback"
import { Icon } from "@/components/ui/Icon"
import { springs } from "@/lib/theme/motion"
import { cn } from "@/lib/utils"

/** M3 ステートレイヤー（hover / pressed）とフォーカスリング */
export const stateLayer =
  "relative isolate before:content-[''] before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:bg-current before:opacity-0 before:transition-opacity before:pointer-events-none hover:before:opacity-[0.08] active:before:opacity-[0.14] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"

type Variant = "filled" | "tonal" | "outlined" | "text" | "elevated" | "danger"

const VARIANT: Record<Variant, string> = {
  filled: "bg-primary text-on-primary",
  tonal: "bg-secondary-container text-on-secondary-container",
  outlined: "border border-outline text-primary",
  text: "text-primary",
  elevated: "bg-surface-container-high text-primary shadow-md shadow-scrim/30",
  danger: "bg-error-container text-on-error-container",
}

type BtnBase = Omit<HTMLMotionProps<"button">, "children"> & { children?: ReactNode }

export interface ButtonProps extends BtnBase {
  variant?: Variant
  size?: "sm" | "md" | "lg"
  icon?: string
  trailingIcon?: string
  loading?: boolean
  /** 選択状態では角丸がスクエア寄りへモーフする（Expressive Shape Morph） */
  selected?: boolean
  block?: boolean
}

export function Button({
  variant = "filled",
  size = "md",
  icon,
  trailingIcon,
  loading,
  selected,
  block,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  const h = size === "lg" ? 56 : size === "sm" ? 40 : 48
  const off = disabled || loading
  return (
    <motion.button
      type="button"
      disabled={off}
      initial={false}
      animate={{ borderRadius: selected ? 14 : h / 2 }}
      whileTap={off ? undefined : { scale: 0.97, borderRadius: size === "lg" ? 18 : 12 }}
      transition={springs.spatial.fast}
      className={cn(
        stateLayer,
        "inline-flex min-w-12 shrink-0 select-none items-center justify-center gap-2 type-label-lg emphasized disabled:pointer-events-none disabled:opacity-40",
        size === "lg"
          ? "h-14 px-7 type-title"
          : size === "sm"
            ? "h-10 px-4 after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
            : "h-12 px-5",
        block && "w-full",
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <LoadingIndicator size={20} />
      ) : icon ? (
        <Icon name={icon} size={20} filled={selected} />
      ) : null}
      {children}
      {trailingIcon && <Icon name={trailingIcon} size={20} />}
    </motion.button>
  )
}

export interface IconButtonProps extends BtnBase {
  icon: string
  label: string
  variant?: "standard" | "filled" | "tonal" | "outlined"
  selected?: boolean
  badge?: number | boolean
  size?: number
}

export function IconButton({
  icon,
  label,
  variant = "standard",
  selected,
  badge,
  size = 24,
  className,
  disabled,
  ...rest
}: IconButtonProps) {
  const style =
    variant === "filled"
      ? "bg-primary text-on-primary"
      : variant === "tonal"
        ? selected
          ? "bg-secondary text-on-secondary"
          : "bg-secondary-container text-on-secondary-container"
        : variant === "outlined"
          ? "border border-outline-variant text-on-surface-variant"
          : selected
            ? "text-primary"
            : "text-on-surface-variant"
  return (
    <motion.button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={selected}
      disabled={disabled}
      initial={false}
      animate={{ borderRadius: selected ? 14 : 24 }}
      whileTap={disabled ? undefined : { scale: 0.9, borderRadius: 12 }}
      transition={springs.spatial.fast}
      className={cn(
        stateLayer,
        "grid h-12 w-12 shrink-0 place-items-center disabled:pointer-events-none disabled:opacity-40",
        style,
        className,
      )}
      {...rest}
    >
      <Icon name={icon} size={size} filled={selected} />
      {badge !== undefined && badge !== false && badge !== 0 && (
        <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-error px-1 text-[10px] font-bold leading-4 text-on-error">
          {badge === true ? "" : badge > 99 ? "99+" : badge}
        </span>
      )}
    </motion.button>
  )
}

export function Fab({
  icon,
  label,
  onClick,
  className,
}: {
  icon: string
  label: string
  onClick: () => void
  className?: string
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={false}
      animate={{ borderRadius: 20 }}
      whileTap={{ scale: 0.95, borderRadius: 28 }}
      transition={springs.spatial.fast}
      className={cn(
        stateLayer,
        "inline-flex h-14 items-center gap-3 bg-primary-container px-5 type-label-lg emphasized text-on-primary-container shadow-lg shadow-scrim/40",
        className,
      )}
    >
      <Icon name={icon} />
      {label}
    </motion.button>
  )
}
