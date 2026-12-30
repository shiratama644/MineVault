import { cn } from "@shared/lib/utils"
import { springs } from "@shared/theme/motion"
import { Icon } from "@shared/ui/Icon"
import { motion } from "motion/react"

/** Switch（トラック角丸とハンドルサイズが状態に応じてモーフ） */
export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
      className="group grid h-12 w-[60px] shrink-0 place-items-center disabled:opacity-40"
    >
      <motion.span
        initial={false}
        animate={{ borderRadius: checked ? 12 : 16 }}
        transition={springs.spatial.fast}
        className={cn(
          "relative block h-8 w-[52px] border-2 transition-colors",
          checked ? "border-primary bg-primary" : "border-outline bg-surface-container-highest",
        )}
      >
        <motion.span
          initial={false}
          animate={{
            x: checked ? 22 : 6,
            width: checked ? 24 : 16,
            height: checked ? 24 : 16,
            borderRadius: checked ? 8 : 10,
          }}
          whileTap={{ scale: 1.15 }}
          transition={springs.spatial.fast}
          className={cn(
            "absolute left-0 top-1/2 grid place-items-center",
            checked ? "bg-on-primary text-primary" : "bg-outline",
          )}
          style={{ y: "-50%" }}
        >
          {checked && <Icon name="check" size={16} />}
        </motion.span>
      </motion.span>
    </button>
  )
}
