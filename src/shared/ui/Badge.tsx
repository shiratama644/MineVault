import { cn } from "@shared/lib/utils"
import { Icon } from "@shared/ui/Icon"
import type { ReactNode } from "react"

export type Tone = "neutral" | "primary" | "success" | "warning" | "error" | "info"

export const TONE: Record<Tone, string> = {
  neutral: "bg-surface-container-highest text-on-surface-variant",
  primary: "bg-primary-container text-on-primary-container",
  success: "bg-success-container text-on-success-container",
  warning: "bg-warning-container text-on-warning-container",
  error: "bg-error-container text-on-error-container",
  info: "bg-info-container text-on-info-container",
}

export const TONE_ICON: Record<Tone, string> = {
  neutral: "info",
  primary: "info",
  success: "check_circle",
  warning: "warning",
  error: "error",
  info: "info",
}

export function Badge({
  tone = "neutral",
  icon,
  children,
  className,
}: {
  tone?: Tone
  icon?: string
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 type-label",
        TONE[tone],
        className,
      )}
    >
      {icon && <Icon name={icon} size={14} filled />}
      {children}
    </span>
  )
}
