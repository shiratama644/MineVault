import type { ReactNode } from "react"
import { TONE, type Tone } from "@/components/ui/Badge"
import { stateLayer } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import { cn } from "@/lib/utils"

export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  onClick,
  className,
}: {
  leading?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  trailing?: ReactNode
  onClick?: () => void
  className?: string
}) {
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate type-body-lg">{title}</span>
        {subtitle && (
          <span className="block truncate type-body text-on-surface-variant">{subtitle}</span>
        )}
      </span>
      {trailing}
    </>
  )
  const cls = cn(
    "flex min-h-14 w-full items-center gap-4 rounded-lg px-4 py-2 text-left",
    className,
  )
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(stateLayer, cls)}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

export function IconBox({
  icon,
  tone = "neutral",
  filled = true,
}: {
  icon: string
  tone?: Tone
  filled?: boolean
}) {
  return (
    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-md", TONE[tone])}>
      <Icon name={icon} filled={filled} />
    </span>
  )
}
