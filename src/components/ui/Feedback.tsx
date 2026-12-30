import { motion } from "motion/react"
import type { ReactNode } from "react"
import { TONE, TONE_ICON, type Tone } from "@/components/ui/Badge"
import { Icon } from "@/components/ui/Icon"
import { cn } from "@/lib/utils"

export function Banner({
  tone = "info",
  title,
  children,
  actions,
  icon,
  className,
}: {
  tone?: Tone
  title?: ReactNode
  children?: ReactNode
  actions?: ReactNode
  icon?: string
  className?: string
}) {
  return (
    <div className={cn("flex gap-3 rounded-lgi p-4", TONE[tone], className)}>
      <Icon name={icon ?? TONE_ICON[tone]} filled className="mt-0.5" />
      <div className="min-w-0 flex-1">
        {title && <p className="type-title emphasized">{title}</p>}
        {children && <div className="type-body">{children}</div>}
        {actions && <div className="mt-2 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-md", className)} />
}

/** M3 Expressive ローディングインジケーター（回転しながら形状がモーフする） */
export function LoadingIndicator({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <motion.span
      role="status"
      aria-label="読み込み中"
      className={cn("inline-block shrink-0 bg-current", className)}
      style={{ width: size, height: size }}
      animate={{
        rotate: [0, 90, 180, 270, 360],
        borderRadius: ["50%", "28%", "50% 22% 50% 22%", "32%", "50%"],
        scale: [1, 0.86, 1, 0.86, 1],
      }}
      transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
    />
  )
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon: string
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-8 py-12 text-center">
      <span className="grid h-20 w-20 place-items-center rounded-xl bg-surface-container-high text-on-surface-variant">
        <Icon name={icon} size={40} />
      </span>
      <p className="type-title-lg emphasized">{title}</p>
      {children && <div className="max-w-xs type-body text-on-surface-variant">{children}</div>}
      {action}
    </div>
  )
}
