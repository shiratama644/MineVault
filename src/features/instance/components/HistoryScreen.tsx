import type { RollbackJournal } from "@shared/core/sync/SyncTransactionManager"
import { type CommandType, lastUndoableEvent, undoBarrierSeq } from "@shared/infra/vfs/event-log"
import type { SnapshotMeta } from "@shared/infra/vfs/snapshot-manager"
import { formatBytes, formatDateTime } from "@shared/lib/format"
import { cn } from "@shared/lib/utils"
import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import { Badge } from "@shared/ui/Badge"
import { Button } from "@shared/ui/Button"
import { Card } from "@shared/ui/Card"
import { Banner, EmptyState } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { SectionTitle } from "@shared/ui/Section"
import { useCallback, useEffect, useState } from "react"

const TYPE_ICON: Record<CommandType, string> = {
  ADD_MOD: "add_circle",
  UPDATE_MOD: "system_update_alt",
  DISABLE_MOD: "visibility_off",
  ENABLE_MOD: "visibility",
  CREATE_FILE: "description",
  EDIT_CONFIG: "edit",
  EDIT_SERVERS_DAT: "dns",
  MOVE_FILE: "swap_horiz",
  DELETE_FILE: "delete",
  CREATE_FOLDER: "folder",
  APPLY_MRPACK_META: "package_2",
  BATCH: "layers",
  SNAPSHOT: "archive",
  SYNC: "sync",
}

/** 操作履歴（EventLog タイムライン・Undo・任意地点への復元・スナップショット） */
export default function HistoryScreen() {
  const session = useInstance((s) => s.session)
  const events = useInstance((s) => s.events)
  const backend = useInstance((s) => s.record?.backend)
  const ask = useUi((s) => s.ask)
  const [snaps, setSnaps] = useState<SnapshotMeta[]>([])
  const [journal, setJournal] = useState<RollbackJournal | null>(null)

  const reload = useCallback(async () => {
    if (!session) return
    setSnaps(await session.snapshots.list())
    setJournal((await session.lastJournal()) ?? null)
  }, [session])
  useEffect(() => {
    void reload()
  }, [reload, events.length])

  if (!session) return null
  const timeline = [...events].reverse()
  const active = timeline.filter((e) => !e.undone)
  const barrier = undoBarrierSeq(events)

  return (
    <div className="px-4 pb-8">
      <div className="flex items-center gap-2 py-2">
        <p className="flex-1 type-body text-on-surface-variant">
          すべての変更は VfsCommandBus 経由で記録されます。
        </p>
        <Button
          variant="tonal"
          icon="undo"
          disabled={!lastUndoableEvent(events)}
          onClick={() => void useInstance.getState().undo()}
        >
          Undo
        </Button>
      </div>

      {backend === "fsa" && journal && journal.status !== "rolled-back" && (
        <Banner
          tone={journal.status === "committing" ? "error" : "info"}
          className="mb-3"
          title={
            journal.status === "committing"
              ? "中断された同期があります"
              : "直前の実フォルダ同期を取り消せます"
          }
          actions={
            <Button
              size="sm"
              variant="tonal"
              icon="settings_backup_restore"
              onClick={async () => {
                if (
                  !(await ask({
                    title: "同期を巻き戻しますか？",
                    message: `RollbackJournal（${journal.entries.length} 件）を逆順に辿り、退避済みデータから実フォルダを同期前の状態へ復元します。`,
                    confirmLabel: "巻き戻す",
                    danger: true,
                  }))
                )
                  return
                await guard(async () => {
                  const errs = await session.revertLastSync()
                  useUi
                    .getState()
                    .toast(
                      errs.length
                        ? `巻き戻し中に ${errs.length} 件のエラー: ${errs[0]}`
                        : "同期前の状態へ復元しました",
                      errs.length ? "warning" : "success",
                    )
                  await reload()
                })
              }}
            >
              ロールバック
            </Button>
          }
        >
          {formatDateTime(journal.startedAt)} · {journal.entries.length} 件の操作を記録
        </Banner>
      )}

      <SectionTitle>スナップショット</SectionTitle>
      {snaps.length === 0 ? (
        <p className="px-1 pb-2 type-body text-on-surface-variant">
          一括更新・移行・削除・同期の前に自動作成されます。
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {snaps.map((sn) => (
            <Card key={sn.id} className="p-3">
              <div className="flex items-center gap-3">
                <Icon name="archive" className="text-primary" filled />
                <div className="min-w-0 flex-1">
                  <p className="truncate type-title">{sn.label}</p>
                  <p className="type-label text-on-surface-variant">
                    {formatDateTime(sn.ts)} · {sn.files.filter((f) => f.backup).length}{" "}
                    ファイル退避（{formatBytes(sn.bytes)}）
                  </p>
                </div>
              </div>
              <div className="mt-1 flex justify-end gap-1">
                <Button
                  size="sm"
                  variant="text"
                  onClick={() =>
                    void guard(async () => {
                      await session.snapshots.remove(sn.id)
                      await reload()
                    }, "スナップショットを削除しました")
                  }
                >
                  削除
                </Button>
                <Button
                  size="sm"
                  variant="tonal"
                  icon="settings_backup_restore"
                  onClick={async () => {
                    if (
                      !(await ask({
                        title: "スナップショットへ復元しますか？",
                        message: `「${sn.label}」作成時点の ${sn.scopeDirs.join(", ")} の状態へ戻します（復元も履歴に記録され、Undo できます）。`,
                        confirmLabel: "復元",
                      }))
                    )
                      return
                    await guard(async () => {
                      const r = await session.restoreSnapshot(sn)
                      useUi
                        .getState()
                        .toast(
                          `復元しました（書き戻し ${r.restored} / 削除 ${r.removed}）`,
                          "success",
                        )
                    })
                  }}
                >
                  復元
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <SectionTitle>タイムライン（{events.length}）</SectionTitle>
      {timeline.length === 0 ? (
        <EmptyState icon="history" title="まだ操作がありません" />
      ) : (
        <ol className="relative flex flex-col">
          {timeline.map((e, i) => {
            const after = active.filter((x) => x.seq > e.seq).length
            return (
              <li key={e.id} className={cn("cv-auto flex gap-3 py-2", e.undone && "opacity-45")}>
                <div className="flex flex-col items-center">
                  <span
                    className={cn(
                      "grid h-9 w-9 shrink-0 place-items-center rounded-full",
                      e.undone
                        ? "bg-surface-container-highest"
                        : "bg-secondary-container text-on-secondary-container",
                    )}
                  >
                    <Icon name={TYPE_ICON[e.type] ?? "history"} size={20} />
                  </span>
                  {i < timeline.length - 1 && <span className="w-px flex-1 bg-outline-variant" />}
                </div>
                <div className="min-w-0 flex-1 pb-2">
                  <p className={cn("break-all type-body-lg", e.undone && "line-through")}>
                    {e.label}
                  </p>
                  <p className="flex flex-wrap items-center gap-1.5 type-label text-on-surface-variant">
                    <span className="font-mono">{e.type}</span>
                    <span>{formatDateTime(e.ts)}</span>
                    {e.undone && <Badge>取り消し済み</Badge>}
                    {!e.undoable && (
                      <Badge tone="warning">
                        {e.type === "SYNC" ? "同期済み（取り消しは上のロールバック）" : "Undo 不可"}
                      </Badge>
                    )}
                  </p>
                  {!e.undone && after > 0 && e.seq >= barrier && (
                    <Button
                      size="sm"
                      variant="text"
                      icon="settings_backup_restore"
                      className="-ml-3 mt-1"
                      onClick={async () => {
                        if (
                          !(await ask({
                            title: "この時点まで復元しますか？",
                            message: `これより後の ${after} 件の操作を新しい順に取り消します。`,
                            confirmLabel: "復元",
                          }))
                        )
                          return
                        await guard(async () => {
                          const n = await session.restoreTo(e.seq)
                          useUi.getState().toast(`${n} 件の操作を取り消しました`, "success")
                        })
                      }}
                    >
                      ここまで戻す
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
