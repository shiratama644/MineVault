import { structuredPatch } from "diff"
import { useMemo } from "react"
import { Badge } from "@/components/ui/Badge"
import { BottomSheet } from "@/components/ui/BottomSheet"
import { Button } from "@/components/ui/Button"
import { Banner } from "@/components/ui/Feedback"
import { cn } from "@/lib/utils"

/** 保存前のユニファイド差分プレビュー（diff） */
export default function DiffPreview({
  open,
  path,
  before,
  after,
  onClose,
  onConfirm,
  warning,
}: {
  open: boolean
  path: string
  before: string
  after: string
  onClose: () => void
  onConfirm: () => void
  warning?: string | null
}) {
  const patch = useMemo(
    () =>
      open ? structuredPatch(path, path, before, after, "変更前", "変更後", { context: 2 }) : null,
    [open, path, before, after],
  )
  let added = 0
  let removed = 0
  for (const h of patch?.hunks ?? [])
    for (const l of h.lines) l[0] === "+" ? added++ : l[0] === "-" ? removed++ : 0
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      z={62}
      title="変更内容の確認"
      actions={
        <>
          <Button variant="text" onClick={onClose}>
            戻る
          </Button>
          <Button icon="save" disabled={!added && !removed} onClick={onConfirm}>
            保存
          </Button>
        </>
      }
    >
      <div className="mb-2 flex flex-wrap items-center gap-2 px-1">
        <span className="break-all font-mono text-xs text-on-surface-variant">{path}</span>
        <Badge tone="success">+{added}</Badge>
        <Badge tone="error">−{removed}</Badge>
      </div>
      {warning && (
        <Banner tone="warning" className="mb-2">
          {warning}
        </Banner>
      )}
      {!added && !removed ? (
        <p className="py-6 text-center text-on-surface-variant">変更はありません。</p>
      ) : (
        <div className="overflow-x-auto rounded-md bg-surface-container-lowest py-2 font-mono text-[12px] leading-[18px]">
          {patch!.hunks.map((h, i) => (
            <div key={i}>
              <div className="bg-info-container px-2 text-on-info-container">
                @@ -{h.oldStart},{h.oldLines} +{h.newStart},{h.newLines} @@
              </div>
              {h.lines.map((l, j) => (
                <div
                  key={j}
                  className={cn(
                    "whitespace-pre px-2",
                    l[0] === "+"
                      ? "bg-success-container/60 text-on-success-container"
                      : l[0] === "-"
                        ? "bg-error-container/60 text-on-error-container"
                        : "text-on-surface-variant",
                  )}
                >
                  {l || " "}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 px-1 type-label text-on-surface-variant">
        保存は EDIT_CONFIG として記録され、変更前の内容はスナップショットとして保持されます（Undo
        可能）。
      </p>
    </BottomSheet>
  )
}
