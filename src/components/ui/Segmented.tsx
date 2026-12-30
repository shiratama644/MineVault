import { motion } from "motion/react"
import { stateLayer } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import { springs } from "@/lib/theme/motion"
import { cn } from "@/lib/utils"

/** Expressive 連結ボタングループ（選択中のみ pill、未選択はスクエア寄り） */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  compact,
}: {
  options: { value: T; label: string; icon?: string; badge?: number }[]
  value: T
  onChange: (v: T) => void
  className?: string /** 項目数が多い場合: アイコンは選択中のみ表示し、内容幅に合わせて横スクロール可能にする */
  compact?: boolean
}) {
  return (
    <div role="tablist" className={cn("no-scrollbar flex gap-1 overflow-x-auto", className)}>
      {options.map((o) => {
        const sel = o.value === value
        return (
          <motion.button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={sel}
            onClick={() => onChange(o.value)}
            initial={false}
            animate={{ borderRadius: sel ? 24 : 10 }}
            whileTap={{ scale: 0.96, borderRadius: 8 }}
            transition={springs.spatial.fast}
            className={cn(
              stateLayer,
              "inline-flex h-12 min-w-12 shrink-0 grow items-center justify-center gap-1.5 whitespace-nowrap type-label-lg transition-colors",
              compact ? "px-3" : "basis-0 px-4",
              sel
                ? "bg-primary text-on-primary emphasized"
                : "bg-surface-container-high text-on-surface-variant",
            )}
          >
            {o.icon && (!compact || sel) && <Icon name={o.icon} size={20} filled={sel} />}
            {o.label}
            {!!o.badge && (
              <span
                className={cn(
                  "rounded-full px-1.5 text-[11px] font-bold leading-[18px]",
                  sel
                    ? "bg-on-primary text-primary"
                    : "bg-surface-container-highest text-on-surface",
                )}
              >
                {o.badge}
              </span>
            )}
          </motion.button>
        )
      })}
    </div>
  )
}
