import { useBackDismiss } from "@shared/hooks/useBackDismiss"
import { cn } from "@shared/lib/utils"
import { springs } from "@shared/theme/motion"
import { IconButton } from "@shared/ui/Button"
import { Portal } from "@shared/ui/OverlayRoot"
import { AnimatePresence, motion } from "motion/react"
import type { ReactNode } from "react"

/** フルスクリーンのサブ画面 / Full-screen Dialog（Spatial スプリングで遷移） */
export function SubScreen({
  open,
  onClose,
  title,
  subtitle,
  actions,
  children,
  from = "right",
  footer,
  scroll = true,
  z = 30,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  from?: "right" | "bottom"
  footer?: ReactNode
  scroll?: boolean
  z?: number
}) {
  useBackDismiss(open, onClose)
  const hidden =
    from === "right" ? { x: "100%", opacity: 0.6 } : { y: "100%", opacity: 0.6, borderRadius: 48 }
  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <motion.section
            role="dialog"
            aria-modal
            style={{ zIndex: z }}
            className="pointer-events-auto absolute inset-0 flex flex-col overflow-hidden bg-surface"
            initial={hidden}
            animate={{ x: 0, y: 0, opacity: 1, borderRadius: 0 }}
            exit={hidden}
            transition={springs.spatial.default}
          >
            <header className="safe-t shrink-0 bg-surface-container">
              <div className="flex h-16 items-center gap-1 px-1">
                <IconButton
                  icon={from === "right" ? "arrow_back" : "close"}
                  label={from === "right" ? "戻る" : "閉じる"}
                  onClick={onClose}
                />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate type-title-lg emphasized">{title}</h2>
                  {subtitle && (
                    <p className="truncate type-label text-on-surface-variant">{subtitle}</p>
                  )}
                </div>
                {actions}
              </div>
            </header>
            <div
              className={cn(
                "min-h-0 flex-1",
                scroll ? "overflow-y-auto overscroll-contain" : "flex flex-col overflow-hidden",
              )}
            >
              {children}
            </div>
            {footer && (
              <footer className="shrink-0 border-t border-outline-variant bg-surface-container px-3 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))]">
                {footer}
              </footer>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </Portal>
  )
}
