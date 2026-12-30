import { TaskBanner } from "@app/layout/TaskBanner"
import { lastUndoableEvent } from "@shared/infra/vfs/event-log"
import { cn } from "@shared/lib/utils"
import { useInstance } from "@shared/stores/instance"
import { type TabId, useUi } from "@shared/stores/ui"
import { springs } from "@shared/theme/motion"
import { MC_VERSION } from "@shared/types"
import { Badge, TONE_ICON } from "@shared/ui/Badge"
import { BottomSheet } from "@shared/ui/BottomSheet"
import { Button, IconButton } from "@shared/ui/Button"
import { Dialog } from "@shared/ui/Dialog"
import { Banner } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { OverlayRootContext } from "@shared/ui/OverlayRoot"
import { Centered } from "@shared/ui/Section"
import { AnimatePresence, motion } from "motion/react"
import { lazy, Suspense, useEffect, useState } from "react"

// React.lazy によるルート分割（各タブ・重いUIは初回表示時に読み込む）
const InstanceTab = lazy(() => import("@features/instance/components/InstanceTab"))
const WorldsTab = lazy(() => import("@features/worlds/components/WorldsTab"))
const ContentTab = lazy(() => import("@features/content/components/ContentTab"))
const SettingsTab = lazy(() => import("@features/settings/components/SettingsTab"))
const SearchTab = lazy(() => import("@features/search/components/SearchTab"))
const Lightbox = lazy(() => import("@shared/components/Lightbox"))
const ProjectDetail = lazy(() => import("@features/search/components/ProjectDetail"))
const DryRunSheet = lazy(() => import("@features/content/components/DryRunSheet"))
const SyncScreen = lazy(() => import("@features/instance/components/SyncScreen"))

const TABS: { id: TabId; label: string; icon: string; title: string }[] = [
  { id: "instance", label: "インスタンス", icon: "deployed_code", title: "インスタンス" },
  { id: "worlds", label: "ワールド", icon: "public", title: "ワールド" },
  { id: "content", label: "MOD・パック", icon: "extension", title: "MOD・パック" },
  { id: "settings", label: "設定", icon: "tune", title: "設定" },
  { id: "search", label: "検索", icon: "search", title: "Modrinth 検索" },
]
const SCREENS: Record<TabId, React.ComponentType> = {
  instance: InstanceTab,
  worlds: WorldsTab,
  content: ContentTab,
  settings: SettingsTab,
  search: SearchTab,
}

function DiagnosticsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const diagnostics = useInstance((s) => s.diagnostics)
  const openSub = useUi((s) => s.openSub)
  const shown = diagnostics.filter((d) => d.severity !== "info")
  return (
    <BottomSheet open={open} onClose={onClose} title="常時診断">
      {shown.length === 0 ? (
        <Banner tone="success" title="問題は検出されていません">
          重複MOD・必須依存の欠落・非互換ペア・Fabric Loader 不一致はありません。
        </Banner>
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map((d) => (
            <li
              key={d.id}
              className={cn(
                "flex gap-3 rounded-lg p-3",
                d.severity === "error"
                  ? "bg-error-container text-on-error-container"
                  : "bg-warning-container text-on-warning-container",
              )}
            >
              <Icon name={TONE_ICON[d.severity === "error" ? "error" : "warning"]} filled />
              <span className="type-body">{d.message}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex justify-end">
        <Button
          variant="tonal"
          icon="hub"
          onClick={() => {
            onClose()
            openSub("content", "compat")
          }}
        >
          互換マトリクスを開く
        </Button>
      </div>
    </BottomSheet>
  )
}

function SnackbarHost() {
  const snack = useUi((s) => s.snack)
  const dismiss = useUi((s) => s.dismissSnack)
  useEffect(() => {
    if (!snack) return
    const t = setTimeout(dismiss, snack.action ? 8000 : 4800)
    return () => clearTimeout(t)
  }, [snack, dismiss])
  const icon = snack
    ? snack.tone === "success"
      ? "check_circle"
      : snack.tone === "error"
        ? "error"
        : snack.tone === "warning"
          ? "warning"
          : "info"
    : "info"
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[60] flex justify-center">
      <AnimatePresence mode="wait">
        {snack && (
          <motion.div
            key={snack.id}
            role="status"
            initial={{ y: 40, opacity: 0, scale: 0.9 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={springs.spatial.fast}
            className="pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-3 rounded-lg bg-inverse-surface py-1 pl-4 pr-1 text-inverse-on-surface shadow-xl"
          >
            <Icon
              name={icon}
              filled
              size={20}
              className={snack.tone === "error" ? "text-error-container" : "text-inverse-primary"}
            />
            <span className="min-w-0 flex-1 py-2 type-body">{snack.message}</span>
            {snack.action && (
              <button
                type="button"
                className="h-12 shrink-0 px-3 type-label-lg emphasized text-inverse-primary"
                onClick={() => {
                  snack.action!.run()
                  dismiss()
                }}
              >
                {snack.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="閉じる"
              className="grid h-12 w-12 shrink-0 place-items-center"
              onClick={dismiss}
            >
              <Icon name="close" size={20} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function ConfirmHost() {
  const c = useUi((s) => s.confirm)
  const answer = useUi((s) => s.answer)
  return (
    <Dialog
      open={!!c}
      onClose={() => answer(false)}
      title={c?.title ?? ""}
      actions={
        <>
          {c?.cancelLabel !== "" && (
            <Button variant="text" onClick={() => answer(false)}>
              {c?.cancelLabel ?? "キャンセル"}
            </Button>
          )}
          <Button variant={c?.danger ? "danger" : "filled"} onClick={() => answer(true)}>
            {c?.confirmLabel ?? "OK"}
          </Button>
        </>
      }
    >
      {c?.message && <p className="whitespace-pre-wrap">{c.message}</p>}
      {!!c?.details?.length && (
        <ul className="mt-2 list-disc pl-5 font-mono text-xs">
          {c.details.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}

export default function AppShell() {
  const tab = useUi((s) => s.tab)
  const setTab = useUi((s) => s.setTab)
  const lightbox = useUi((s) => s.lightbox)
  const detail = useUi((s) => s.detail)
  const online = useUi((s) => s.online)
  const syncOpen = useUi((s) => s.sub.instance === "sync")
  const record = useInstance((s) => s.record)
  const pendingCount = useInstance((s) => s.pendingCount)
  const diagnostics = useInstance((s) => s.diagnostics)
  const events = useInstance((s) => s.events)
  const fsaGuide = useInstance((s) => s.fsaGuide)
  const [overlayRoot, setOverlayRoot] = useState<HTMLElement | null>(null)
  const [visited, setVisited] = useState<Set<TabId>>(new Set(["instance"]))
  const [diagOpen, setDiagOpen] = useState(false)

  useEffect(() => {
    void useInstance.getState().init()
  }, [])
  useEffect(() => {
    setVisited((v) => (v.has(tab) ? v : new Set(v).add(tab)))
  }, [tab])

  const errors = diagnostics.filter((d) => d.severity === "error").length
  const warnings = diagnostics.filter((d) => d.severity === "warning").length
  const canUndo = !!lastUndoableEvent(events)
  const current = TABS.find((t) => t.id === tab)!

  return (
    <OverlayRootContext.Provider value={overlayRoot}>
      <div className="fixed inset-0 mx-auto flex w-full max-w-[600px] flex-col overflow-hidden bg-surface text-on-surface shadow-2xl">
        <header className="safe-t z-10 shrink-0 bg-surface">
          <div className="flex h-16 items-center gap-1 pl-4 pr-1">
            <div className="min-w-0 flex-1">
              <h1 className="truncate type-title-lg emphasized">{current.title}</h1>
              <p className="flex items-center gap-1.5 truncate type-label text-on-surface-variant">
                {record ? (
                  <>
                    <span className="truncate">{record.name}</span>
                    <span>·</span>
                    <span className="shrink-0">
                      {MC_VERSION} / Fabric {record.loaderVersion ?? "自動"}
                    </span>
                  </>
                ) : (
                  <span>Minecraft Java {MC_VERSION} · Fabric 専用</span>
                )}
                {!online && (
                  <Badge tone="warning" icon="wifi_off">
                    オフライン
                  </Badge>
                )}
              </p>
            </div>
            {record && (
              <>
                {canUndo && (
                  <IconButton
                    icon="undo"
                    label="直近の操作を取り消す"
                    onClick={() => void useInstance.getState().undo()}
                  />
                )}
                {record.backend === "fsa" && (
                  <IconButton
                    icon="sync"
                    label="実フォルダへ同期"
                    badge={pendingCount}
                    selected={pendingCount > 0}
                    onClick={() => useUi.getState().openSub("instance", "sync")}
                  />
                )}
                <IconButton
                  icon={errors ? "error" : warnings ? "warning" : "verified"}
                  label="常時診断"
                  badge={errors + warnings}
                  className={errors ? "text-error" : warnings ? "text-warning" : "text-success"}
                  selected
                  onClick={() => setDiagOpen(true)}
                />
              </>
            )}
          </div>
        </header>

        <main className="relative min-h-0 flex-1">
          {TABS.map((t) => {
            if (!visited.has(t.id)) return null
            const Screen = SCREENS[t.id]
            return (
              <motion.div
                key={t.id}
                className="absolute inset-0 flex flex-col"
                initial={false}
                animate={{ opacity: tab === t.id ? 1 : 0, scale: tab === t.id ? 1 : 0.98 }}
                transition={springs.effects.default}
                style={{ display: tab === t.id ? "flex" : "none" }}
                aria-hidden={tab !== t.id}
              >
                <Suspense fallback={<Centered />}>
                  <Screen />
                </Suspense>
              </motion.div>
            )
          })}
        </main>

        <TaskBanner />

        <nav
          aria-label="メインナビゲーション"
          className="safe-b z-10 shrink-0 bg-surface-container"
        >
          <div className="flex h-[72px] items-stretch px-1">
            {TABS.map((t) => {
              const sel = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-current={sel ? "page" : undefined}
                  onClick={() => {
                    if (sel) useUi.getState().closeSub(t.id)
                    setTab(t.id)
                  }}
                  className="group flex min-h-12 min-w-12 flex-1 flex-col items-center justify-center gap-1"
                >
                  <span className="relative grid h-8 w-16 place-items-center">
                    {sel && (
                      <motion.span
                        layoutId="nav-indicator"
                        transition={springs.spatial.default}
                        className="absolute inset-0 rounded-full bg-secondary-container"
                      />
                    )}
                    <motion.span
                      className={cn(
                        "relative",
                        sel ? "text-on-secondary-container" : "text-on-surface-variant",
                      )}
                      animate={{ scale: sel ? 1.08 : 1, y: sel ? -1 : 0 }}
                      whileTap={{ scale: 0.86 }}
                      transition={springs.spatial.fast}
                    >
                      <Icon name={t.icon} filled={sel} />
                    </motion.span>
                  </span>
                  <span
                    className={cn(
                      "whitespace-nowrap text-[11px] leading-4",
                      sel ? "font-bold text-on-surface" : "font-medium text-on-surface-variant",
                    )}
                  >
                    {t.label}
                  </span>
                </button>
              )
            })}
          </div>
        </nav>

        <div
          ref={setOverlayRoot}
          id="overlay-root"
          className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
        />

        <Suspense fallback={null}>
          {syncOpen && <SyncScreen />}
          {detail && <ProjectDetail />}
          <DryRunSheet />
        </Suspense>
        <DiagnosticsSheet open={diagOpen} onClose={() => setDiagOpen(false)} />
        <ConfirmHost />
        <Dialog
          open={!!fsaGuide}
          onClose={() => useInstance.getState().dismissGuide()}
          icon={<Icon name="shield" size={32} filled />}
          title="フォルダを選択できませんでした"
          actions={
            <Button variant="tonal" onClick={() => useInstance.getState().dismissGuide()}>
              閉じる
            </Button>
          }
        >
          <p>{fsaGuide}</p>
          <p className="mt-2">（選択をキャンセルしただけの場合は、このまま閉じてください。）</p>
        </Dialog>
        <SnackbarHost />
        {lightbox && overlayRoot && (
          <div className="pointer-events-none absolute inset-0 z-[70]">
            <Suspense fallback={null}>
              <Lightbox />
            </Suspense>
          </div>
        )}
      </div>
    </OverlayRootContext.Provider>
  )
}
