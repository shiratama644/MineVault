import { useBackDismiss } from "@shared/hooks/useBackDismiss"
import { cn } from "@shared/lib/utils"
import { springs } from "@shared/theme/motion"
import { Portal, Scrim } from "@shared/ui/OverlayRoot"
import { AnimatePresence, motion } from "motion/react"
import type { ReactNode } from "react"

export function Dialog({
  open,
  onClose,
  title,
  icon,
  children,
  actions,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  icon?: ReactNode
  children?: ReactNode
  actions?: ReactNode
}) {
  useBackDismiss(open, onClose)
  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <div className="pointer-events-auto absolute inset-0 z-[80] grid place-items-center p-6">
            <Scrim onClick={onClose} />
            <motion.div
              role="alertdialog"
              aria-modal
              className="relative flex max-h-[86%] w-full max-w-sm flex-col rounded-xl bg-surface-container-high p-6 shadow-2xl"
              initial={{ opacity: 0, scale: 0.86, borderRadius: 48 }}
              animate={{ opacity: 1, scale: 1, borderRadius: 28 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={springs.spatial.fast}
            >
              {icon && <div className="mb-3 flex justify-center text-secondary">{icon}</div>}
              <h2 className={cn("type-title-lg emphasized", icon && "text-center")}>{title}</h2>
              {children && (
                <div className="mt-3 min-h-0 flex-1 overflow-y-auto type-body text-on-surface-variant">
                  {children}
                </div>
              )}
              {actions && <div className="mt-6 flex flex-wrap justify-end gap-2">{actions}</div>}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </Portal>
  )
}
