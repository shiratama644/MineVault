import { AnimatePresence, motion } from "motion/react"
import { IconButton } from "@/components/ui/Button"
import { WavyProgress } from "@/components/ui/WavyProgress"
import { formatBytes } from "@/lib/core/format"
import { springs } from "@/lib/theme/motion"
import { useInstance } from "@/stores/instance"

/** 非モーダル進捗バナー（Wavy Progress＋完了件数／全件数＋バイト進捗＋一時停止／キャンセル） */
export function TaskBanner() {
  const task = useInstance((s) => s.task)
  const busy = useInstance((s) => s.busy)
  const session = useInstance((s) => s.session)
  const show = !!busy || !!task
  const p = busy?.progress
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={springs.spatial.default}
          className="z-10 shrink-0 overflow-hidden bg-surface-container-high"
        >
          {busy && (
            <div className="px-4 pb-2 pt-3">
              <div className="flex items-center justify-between gap-2 type-label text-on-surface-variant">
                <span className="truncate type-label-lg text-on-surface">{busy.label}</span>
                {p && (
                  <span className="shrink-0 font-mono">
                    {p.done}/{p.total}
                    {p.bytesTotal
                      ? ` · ${formatBytes(p.bytesDone)} / ${formatBytes(p.bytesTotal)}`
                      : ""}
                  </span>
                )}
              </div>
              <WavyProgress
                className="mt-1.5"
                indeterminate={!p || !p.total}
                value={
                  p && p.total
                    ? p.bytesTotal
                      ? (p.bytesDone ?? 0) / p.bytesTotal
                      : p.done / p.total
                    : 0
                }
              />
            </div>
          )}
          {task && (
            <div className="flex items-center gap-1 pl-4 pr-1">
              <div className="min-w-0 flex-1 py-2">
                <div className="flex items-center justify-between gap-2 type-label text-on-surface-variant">
                  <span className="truncate">
                    {task.state === "paused" ? "解析を一時停止中" : "バックグラウンド解析中"}
                  </span>
                  <span className="shrink-0 font-mono">
                    {task.done}/{task.total}
                    {task.bytesTotal
                      ? ` · ${formatBytes(task.bytesDone)} / ${formatBytes(task.bytesTotal)}`
                      : ""}
                  </span>
                </div>
                <WavyProgress
                  className="mt-1"
                  paused={task.state === "paused"}
                  value={task.total ? task.done / task.total : 0}
                />
              </div>
              <IconButton
                icon={task.state === "paused" ? "play_arrow" : "pause"}
                label={task.state === "paused" ? "解析を再開" : "解析を一時停止"}
                onClick={() =>
                  task.state === "paused" ? session?.queue.resume() : session?.queue.pause()
                }
              />
              <IconButton
                icon="cancel"
                label="解析をキャンセル"
                onClick={() => session?.queue.cancel()}
              />
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
