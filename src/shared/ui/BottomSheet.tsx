import { useBackDismiss } from "@shared/hooks/useBackDismiss"
import { cn } from "@shared/lib/utils"
import { springs } from "@shared/theme/motion"
import { Portal, Scrim } from "@shared/ui/OverlayRoot"
import { AnimatePresence, motion, useDragControls } from "motion/react"
import type { ReactNode } from "react"

export function BottomSheet({
  open,
  onClose,
  title,
  children,
  actions,
  className,
  z = 40,
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  actions?: ReactNode
  className?: string
  z?: number
}) {
  useBackDismiss(open, onClose)
  const controls = useDragControls()
  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <div
            style={{ zIndex: z }}
            className="pointer-events-auto absolute inset-0 flex flex-col justify-end"
          >
            <Scrim onClick={onClose} />
            <motion.div
              role="dialog"
              aria-modal
              className={cn(
                "relative flex max-h-[92%] flex-col rounded-t-xl bg-surface-container-low shadow-2xl",
                className,
              )}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={springs.spatial.default}
              drag="y"
              dragControls={controls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.7 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 110 || info.velocity.y > 700) onClose()
              }}
            >
              <div
                className="grid h-9 shrink-0 cursor-grab touch-none place-items-center"
                onPointerDown={(e) => controls.start(e)}
              >
                <span className="h-1 w-8 rounded-full bg-on-surface-variant/40" />
              </div>
              {title && <h2 className="shrink-0 px-6 pb-3 type-title-lg emphasized">{title}</h2>}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
                {children}
              </div>
              {actions ? (
                <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-outline-variant px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
                  {actions}
                </div>
              ) : (
                <div className="safe-b shrink-0" />
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </Portal>
  )
}
