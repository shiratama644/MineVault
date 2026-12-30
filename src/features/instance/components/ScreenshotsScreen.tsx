import { buildDownloadZip } from "@features/instance/lib/exporting"
import { LocalImage } from "@shared/components/common"
import { listScreenshots, readImage } from "@shared/core/services"
import { downloadBlob, formatBytes } from "@shared/lib/format"
import { cn } from "@shared/lib/utils"
import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import type { VfsEntry } from "@shared/types/vfs"
import { Button } from "@shared/ui/Button"
import { EmptyState } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { Centered } from "@shared/ui/Section"
import { useCallback, useEffect, useState } from "react"

/** スクリーンショットギャラリー（遅延サムネイル・一括削除／ダウンロード・共通ライトボックス） */
export default function ScreenshotsScreen() {
  const session = useInstance((s) => s.session)
  const openLightbox = useUi((s) => s.openLightbox)
  const ask = useUi((s) => s.ask)
  const [items, setItems] = useState<VfsEntry[] | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())

  const reload = useCallback(async () => {
    if (session) setItems(await listScreenshots(session))
  }, [session])
  useEffect(() => {
    void guard(reload)
  }, [reload])

  if (!session || !items) return <Centered />
  if (!items.length)
    return (
      <EmptyState icon="photo_library" title="スクリーンショットがありません">
        screenshots/ に .png / .jpg / .webp が見つかりません。
      </EmptyState>
    )

  const toggle = (p: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(p)) n.delete(p)
      else n.add(p)
      return n
    })
  const chosen = items.filter((i) => picked.has(i.path))

  const remove = async () => {
    if (
      !(await ask({
        title: `${chosen.length} 枚を削除しますか？`,
        message: "操作履歴から取り消せます。",
        confirmLabel: "削除",
        danger: true,
      }))
    )
      return
    await guard(async () => {
      for (const c of chosen)
        await useInstance.getState().run({ type: "DELETE_FILE", path: c.path })
      setPicked(new Set())
      setSelecting(false)
      await reload()
    }, `${chosen.length} 枚を削除しました`)
  }
  const download = async () => {
    await guard(async () => {
      if (chosen.length === 1)
        downloadBlob((await readImage(session, chosen[0].path))!, chosen[0].name)
      else
        downloadBlob(
          await buildDownloadZip(
            session,
            chosen.map((c) => c.path),
          ),
          "screenshots.zip",
        )
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-2">
        <span className="flex-1 type-label text-on-surface-variant">
          {items.length} 枚 · {formatBytes(items.reduce((s, i) => s + i.size, 0))}
        </span>
        {selecting && (
          <Button
            size="sm"
            variant="text"
            onClick={() =>
              setPicked(new Set(picked.size === items.length ? [] : items.map((i) => i.path)))
            }
          >
            {picked.size === items.length ? "選択解除" : "すべて選択"}
          </Button>
        )}
        <Button
          size="sm"
          variant="tonal"
          selected={selecting}
          icon="checklist"
          onClick={() => {
            setSelecting((v) => !v)
            setPicked(new Set())
          }}
        >
          {selecting ? "完了" : "選択"}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((it, idx) => {
            const on = picked.has(it.path)
            return (
              <button
                key={it.path}
                type="button"
                aria-label={it.name}
                aria-pressed={selecting ? on : undefined}
                onClick={() =>
                  selecting
                    ? toggle(it.path)
                    : openLightbox(
                        items.map((x) => ({
                          load: () => readImage(session, x.path),
                          title: x.name,
                          caption: formatBytes(x.size),
                        })),
                        idx,
                      )
                }
                className={cn(
                  "cv-auto relative overflow-hidden transition-[border-radius] duration-200",
                  on ? "rounded-xl outline-3 outline-primary" : "rounded-md",
                )}
              >
                <LocalImage
                  load={() => readImage(session, it.path)}
                  cacheKey={`${it.path}|${it.lastModified}`}
                  alt={it.name}
                  className="aspect-video w-full"
                />
                {selecting && (
                  <span
                    className={cn(
                      "absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full",
                      on ? "bg-primary text-on-primary" : "bg-scrim/50 text-on-surface",
                    )}
                  >
                    <Icon name={on ? "check" : "add"} size={18} />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
      {selecting && (
        <div className="safe-b flex shrink-0 items-center gap-2 border-t border-outline-variant bg-surface-container px-3 pt-2">
          <span className="flex-1 type-label-lg">{chosen.length} 枚を選択中</span>
          <Button
            variant="tonal"
            icon="download"
            disabled={!chosen.length}
            onClick={() => void download()}
          >
            保存
          </Button>
          <Button
            variant="danger"
            icon="delete"
            disabled={!chosen.length}
            onClick={() => void remove()}
          >
            削除
          </Button>
        </div>
      )}
    </div>
  )
}
