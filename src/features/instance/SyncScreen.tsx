import { useEffect, useRef, useState } from "react"
import { ManualDownloadList } from "@/components/common"
import { Badge, type Tone } from "@/components/ui/Badge"
import { Button } from "@/components/ui/Button"
import { Dialog } from "@/components/ui/Dialog"
import { Banner, EmptyState } from "@/components/ui/Feedback"
import { Icon } from "@/components/ui/Icon"
import { Centered } from "@/components/ui/Section"
import { SubScreen } from "@/components/ui/SubScreen"
import { WavyProgress } from "@/components/ui/WavyProgress"
import { formatBytes } from "@/lib/core/format"
import type {
  Conflict,
  ConflictDecision,
  PlannedOp,
  SyncPlan,
  SyncReport,
} from "@/lib/core/sync/SyncTransactionManager"
import { cn } from "@/lib/utils"
import { useInstance } from "@/stores/instance"
import { guard, useUi } from "@/stores/ui"

const OP: Record<PlannedOp["kind"], { label: string; icon: string; tone: Tone }> = {
  create: { label: "作成", icon: "add_circle", tone: "success" },
  update: { label: "上書き", icon: "edit", tone: "info" },
  rename: { label: "リネーム", icon: "swap_horiz", tone: "primary" },
  delete: { label: "削除", icon: "delete", tone: "error" },
  mkdir: { label: "フォルダ作成", icon: "folder", tone: "neutral" },
}
const PHASES = [
  "プラン生成",
  "事前DL＆ハッシュ検証",
  "外部変更の検知",
  "退避＋コミット",
  "補償ロールバック",
]

/** 2 フェーズトランザクション同期の確認・進行・結果レポート画面 */
export default function SyncScreen() {
  const session = useInstance((s) => s.session)
  const pending = useInstance((s) => s.pendingCount)
  const closeSub = useUi((s) => s.closeSub)
  const ask = useUi((s) => s.ask)
  const [plan, setPlan] = useState<SyncPlan | null>(null)
  const [phase, setPhase] = useState<{ n: number; msg: string } | null>(null)
  const [prog, setProg] = useState({ done: 0, total: 0, current: "" })
  const [report, setReport] = useState<SyncReport | null>(null)
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null)
  const [decisions, setDecisions] = useState<Record<number, ConflictDecision>>({})
  const resolver = useRef<((d: Record<number, ConflictDecision> | "abort") => void) | null>(null)
  const close = () => closeSub("instance")

  useEffect(() => {
    if (!session || report || phase) return
    void guard(async () => setPlan(await session.buildSyncPlan()))
  }, [session, pending, report, phase])

  if (!session) return null
  const included = plan?.ops.filter((o) => o.include) ?? []

  const start = async () => {
    if (!plan) return
    setPhase({ n: 2, msg: "" })
    const r = await guard(() =>
      session.runSync(plan, {
        onPhase: (n, msg) => setPhase({ n, msg }),
        onProgress: (done, total, current) => setProg({ done, total, current: current ?? "" }),
        onConflict: (c) =>
          new Promise((resolve) => {
            setDecisions(Object.fromEntries(c.map((x) => [x.opId, "skip" as ConflictDecision])))
            setConflicts(c)
            resolver.current = resolve
          }),
      }),
    )
    setPhase(null)
    if (r) setReport(r)
  }
  const answer = (d: Record<number, ConflictDecision> | "abort") => {
    setConflicts(null)
    resolver.current?.(d)
    resolver.current = null
  }

  return (
    <SubScreen
      open
      onClose={close}
      title="実フォルダへ同期"
      subtitle="2 フェーズトランザクション＋補償ロールバック"
      from="bottom"
      z={45}
      footer={
        report ? (
          <Button block onClick={close}>
            閉じる
          </Button>
        ) : phase ? undefined : (
          <div className="flex gap-2">
            <Button
              variant="outlined"
              icon="delete"
              disabled={!plan?.ops.length}
              onClick={async () => {
                if (
                  await ask({
                    title: "保留中の変更をすべて破棄しますか？",
                    message:
                      "実フォルダは変更されません。ステージング済みの追加・更新・削除予定がすべて取り消されます。",
                    confirmLabel: "破棄",
                    danger: true,
                  })
                ) {
                  await guard(() => session.discardPending(), "変更を破棄しました")
                  close()
                }
              }}
            >
              破棄
            </Button>
            <Button
              className="flex-1"
              icon="sync"
              disabled={!included.length}
              onClick={() => void start()}
            >
              {included.length} 件を同期
            </Button>
          </div>
        )
      }
    >
      <div className="px-4 py-3">
        <ol className="mb-4 flex gap-1">
          {PHASES.map((p, i) => {
            const n = i + 1
            const cur = report ? (report.rolledBack ? 5 : report.ok ? 4 : 0) : (phase?.n ?? 1)
            const done = report ? (report.ok ? n <= 4 : report.rolledBack ? true : n < 3) : n < cur
            return (
              <li
                key={p}
                className={cn(
                  "flex-1 rounded-sm px-1 py-1.5 text-center text-[10px] font-semibold leading-tight",
                  n === cur && !report
                    ? "bg-primary text-on-primary"
                    : done && (n !== 5 || report?.rolledBack)
                      ? "bg-secondary-container text-on-secondary-container"
                      : "bg-surface-container-high text-on-surface-variant",
                )}
              >
                {n}. {p}
              </li>
            )
          })}
        </ol>

        {report ? (
          <div className="flex flex-col gap-3">
            <Banner
              tone={report.ok ? "success" : report.rolledBack ? "warning" : "error"}
              title={
                report.ok
                  ? `同期が完了しました（${report.committed} 件）`
                  : report.rolledBack
                    ? "書き込みエラーのため、変更を巻き戻しました"
                    : "同期を中止しました"
              }
            >
              {report.aborted ??
                (report.failed
                  ? `失敗: ${report.failed.path} — ${report.failed.error}`
                  : `SHA-512 / SHA-1 検証済み: ${report.verified} ファイル`)}
            </Banner>
            {report.hashErrors.length > 0 && (
              <Banner tone="error" title="ハッシュ検証エラー">
                <ul className="list-disc pl-4">
                  {report.hashErrors.map((h) => (
                    <li key={h} className="break-all">
                      {h}
                    </li>
                  ))}
                </ul>
              </Banner>
            )}
            <ManualDownloadList items={report.manual} />
            {report.rollbackErrors.length > 0 && (
              <Banner tone="error" title="ロールバック中のエラー">
                {report.rollbackErrors.join(" / ")}
              </Banner>
            )}
            {report.skipped.length > 0 && (
              <Banner
                tone="info"
                title={`スキップ ${report.skipped.length} 件（保留中の変更から除外されました）`}
              >
                <ul className="list-disc pl-4">
                  {report.skipped.map((s) => (
                    <li key={s.path} className="break-all">
                      {s.path} — {s.reason}
                    </li>
                  ))}
                </ul>
              </Banner>
            )}
          </div>
        ) : phase ? (
          <div className="py-8">
            <p className="type-title emphasized">
              フェーズ {phase.n}: {PHASES[phase.n - 1]}
            </p>
            <p className="mt-1 type-body text-on-surface-variant">{phase.msg}</p>
            <WavyProgress
              className="mt-4"
              indeterminate={!prog.total}
              value={prog.total ? prog.done / prog.total : 0}
            />
            <p className="mt-2 truncate font-mono text-xs text-on-surface-variant">
              {prog.done}/{prog.total} {prog.current}
            </p>
          </div>
        ) : !plan ? (
          <Centered />
        ) : plan.ops.length === 0 ? (
          <EmptyState icon="task_alt" title="同期する変更はありません">
            MOD の追加・更新・無効化や設定の編集を行うと、ここに差分が表示されます。
          </EmptyState>
        ) : (
          <>
            {plan.warnings.map((w) => (
              <Banner key={w} tone="warning" className="mb-3">
                {w}
              </Banner>
            ))}
            <p className="mb-2 type-label text-on-surface-variant">
              書き込み前に全ファイルを OPFS へ取得し SHA-512 / SHA-1 を検証します · 転送量{" "}
              {formatBytes(plan.bytes)}
            </p>
            <ul className="flex flex-col gap-1.5">
              {plan.ops.map((op) => (
                <li key={op.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setPlan({
                        ...plan,
                        ops: plan.ops.map((o) =>
                          o.id === op.id ? { ...o, include: !o.include } : o,
                        ),
                      })
                    }
                    className={cn(
                      "flex min-h-14 w-full items-center gap-3 rounded-lg bg-surface-container px-3 py-2 text-left",
                      !op.include && "opacity-50",
                    )}
                  >
                    <Icon
                      name={op.include ? "check_circle" : "block"}
                      filled={op.include}
                      className={op.include ? "text-primary" : ""}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block break-all font-mono text-xs">
                        {op.kind === "rename" ? `${op.from} → ${op.path}` : op.path}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1">
                        <Badge tone={OP[op.kind].tone} icon={OP[op.kind].icon}>
                          {OP[op.kind].label}
                        </Badge>
                        {(op.kind === "create" || op.kind === "update") && (
                          <Badge>{formatBytes(op.size)}</Badge>
                        )}
                        {(op.kind === "create" || op.kind === "update") && op.remote && (
                          <Badge tone="info" icon="cloud_download">
                            CDN から取得
                          </Badge>
                        )}
                        {op.unscanned && (
                          <Badge tone="warning" icon="warning">
                            未スキャンフォルダ
                          </Badge>
                        )}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Dialog
        open={!!conflicts}
        onClose={() => answer("abort")}
        icon={<Icon name="warning" size={32} filled />}
        title="外部変更を検知しました"
        actions={
          <>
            <Button variant="text" onClick={() => answer("abort")}>
              中止
            </Button>
            <Button
              variant="tonal"
              onClick={() =>
                answer(
                  Object.fromEntries(
                    (conflicts ?? []).map((c) => [c.opId, "skip" as ConflictDecision]),
                  ),
                )
              }
            >
              すべてスキップ
            </Button>
            <Button onClick={() => answer(decisions)}>選択で続行</Button>
          </>
        }
      >
        <p>読み込み後に、外部ツールやゲーム起動によって変更されたファイルがあります。</p>
        <ul className="mt-3 flex flex-col gap-2">
          {(conflicts ?? []).map((c) => (
            <li key={c.opId} className="rounded-md bg-surface-container p-2">
              <p className="break-all font-mono text-xs text-on-surface">{c.path}</p>
              <p className="type-label">{c.detail}</p>
              <div className="mt-1 flex gap-1">
                {(["overwrite", "skip"] as const).map((d) => (
                  <Button
                    key={d}
                    size="sm"
                    variant={decisions[c.opId] === d ? "filled" : "outlined"}
                    selected={decisions[c.opId] === d}
                    onClick={() => setDecisions((s) => ({ ...s, [c.opId]: d }))}
                  >
                    {d === "overwrite" ? "強制上書き" : "スキップ"}
                  </Button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </Dialog>
    </SubScreen>
  )
}
