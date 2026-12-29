import { AnimatePresence, motion, useDragControls } from "motion/react"
import { createContext, type ReactNode, useContext, useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { cn } from "@/design/cn"
import { springs } from "@/design/motion"
import { IconButton } from "@/design/ui"

/** オーバーレイの描画先（アプリフレーム内に閉じ込める） */
export const OverlayRootContext = createContext<HTMLElement | null>(null)

// Android の「戻る」操作でオーバーレイを閉じるための履歴スタック
const backStack: (() => void)[] = []
let ignorePop = 0
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    if (ignorePop > 0) {
      ignorePop--
      return
    }
    backStack.pop()?.()
  })
}

export function useBackDismiss(open: boolean, onClose: () => void) {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    if (!open) return
    const fn = () => ref.current()
    backStack.push(fn)
    let pushed = false
    try {
      history.pushState({ overlay: backStack.length }, "")
      pushed = true
    } catch {
      /* サンドボックス環境では履歴操作不可 */
    }
    return () => {
      const i = backStack.lastIndexOf(fn)
      if (i < 0) return // 戻る操作で既に閉じられた
      backStack.splice(i, 1)
      if (pushed) {
        ignorePop++
        try {
          history.back()
        } catch {
          ignorePop--
        }
      }
    }
  }, [open])
}

function Portal({ children }: { children: ReactNode }) {
  const root = useContext(OverlayRootContext)
  return root ? createPortal(children, root) : null
}

function Scrim({ onClick }: { onClick?: () => void }) {
  return (
    <motion.div
      aria-hidden
      className="absolute inset-0 bg-scrim/60"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={springs.effects.default}
      onClick={onClick}
    />
  )
}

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
