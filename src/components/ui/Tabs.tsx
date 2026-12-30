import { motion } from "motion/react"
import { stateLayer } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import { springs } from "@/lib/theme/motion"
import { cn } from "@/lib/utils"

/** プライマリタブ（スプリングで移動するインジケーター付き） */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  layoutId,
}: {
  tabs: { value: T; label: string; icon?: string }[]
  value: T
  onChange: (v: T) => void
  layoutId: string
}) {
  return (
    <div role="tablist" className="flex shrink-0 border-b border-outline-variant">
      {tabs.map((t) => {
        const sel = t.value === value
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={sel}
            onClick={() => onChange(t.value)}
            className={cn(
              stateLayer,
              "relative flex h-12 flex-1 items-center justify-center gap-1.5 type-label-lg",
              sel ? "text-primary emphasized" : "text-on-surface-variant",
            )}
          >
            {t.icon && <Icon name={t.icon} size={20} filled={sel} />}
            {t.label}
            {sel && (
              <motion.span
                layoutId={layoutId}
                transition={springs.spatial.default}
                className="absolute inset-x-4 bottom-0 h-[3px] rounded-t-full bg-primary"
              />
            )}
          </button>
        )
      })}
    </div>
  )
}
