import { ManualDownloadList } from "@shared/components/ManualDownloadList"
import { RemoteIcon } from "@shared/components/media"
import type { DryRunReport, PlanRoot } from "@shared/core/modrinth/resolver"
import type { ApplyResult } from "@shared/core/session/InstanceSession"
import { formatBytes } from "@shared/lib/format"
import { cn } from "@shared/lib/utils"
import { useDryRun } from "@shared/stores/dryrun"
import { useInstance } from "@shared/stores/instance"
import { guard } from "@shared/stores/ui"
import { CATEGORY_LABEL, type Diagnostic, MC_VERSION } from "@shared/types"
import { Badge } from "@shared/ui/Badge"
import { BottomSheet } from "@shared/ui/BottomSheet"
import { Button } from "@shared/ui/Button"
import { Chip } from "@shared/ui/Chip"
import { Banner, LoadingIndicator } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { Centered } from "@shared/ui/Section"
import { WavyProgress } from "@shared/ui/WavyProgress"
import { useEffect, useState } from "react"

/** 依存関係ドライラン（Modrinth BFS 解決 ＋ ローカル JAR 仮想評価）→ 確認 → 適用 */
export default function DryRunSheet() {
  const req = useDryRun((s) => s.req)
  const close = useDryRun((s) => s.close)
  const session = useInstance((s) => s.session)
  const [roots, setRoots] = useState<PlanRoot[]>([])
  const [report, setReport] = useState<DryRunReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sim, setSim] = useState<
    { newIssues: Diagnostic[]; loaderAdvice: string | null } | "running" | null
  >(null)
  const [prog, setProg] = useState<{ done: number; total: number; title: string } | null>(null)
  const [result, setResult] = useState<ApplyResult | null>(null)

  useEffect(() => {
    setRoots(req?.roots ?? [])
    setResult(null)
    setProg(null)
  }, [req])

  useEffect(() => {
    if (!req || !session || !roots.length) return
    const ac = new AbortController()
    setReport(null)
    setError(null)
    setSim(null)
    session
      .planInstall(roots, ac.signal)
      .then(async (r) => {
        if (ac.signal.aborted) return
        setReport(r)
        if (r.items.some((i) => i.category === "mods")) {
          setSim("running")
          try {
            const s = await session.simulatePlan(r.items)
            if (!ac.signal.aborted) setSim(s)
          } catch {
            if (!ac.signal.aborted) setSim(null)
          }
        }
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message)
      })
    return () => ac.abort()
  }, [req, session, roots])

  if (!session) return null
  const selected = report?.items.filter((i) => i.selected) ?? []
  const blocking = (report?.incompatible.length ?? 0) > 0

  const apply = async () => {
    if (!report || !req) return
    setProg({ done: 0, total: selected.length, title: "" })
    const r = await guard(() =>
      session.applyPlan(report.items, req.label, (done, total, title) =>
        setProg({ done, total, title }),
      ),
    )
    setProg(null)
    if (r) setResult(r)
  }

  return (
    <BottomSheet
      open={!!req}
      onClose={close}
      z={60}
      title={result ? "適用結果" : "ドライラン（事前診断）"}
      actions={
        result ? (
          <Button onClick={close}>閉じる</Button>
        ) : prog ? undefined : (
          <>
            <Button variant="text" onClick={close}>
              キャンセル
            </Button>
            <Button
              icon="download"
              disabled={!selected.length}
              variant={blocking ? "danger" : "filled"}
              onClick={() => void apply()}
            >
              {blocking ? "警告を承知で適用" : `${selected.length} 件を適用`}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="flex flex-col gap-3">
          {result.ok.length > 0 && (
            <Banner
              tone="success"
              title={`${result.ok.length} 件を導入しました（SHA-512 / SHA-1 検証済み）`}
            >
              {result.ok.join("、")}
            </Banner>
          )}
          {result.failed.length > 0 && (
            <Banner tone="error" title={`${result.failed.length} 件が失敗しました`}>
              <ul className="list-disc pl-4">
                {result.failed.map((f) => (
                  <li key={f.title}>
                    {f.title}: {f.error}
                  </li>
                ))}
              </ul>
            </Banner>
          )}
          <ManualDownloadList items={result.manual} />
        </div>
      ) : prog ? (
        <div className="py-6">
          <p className="type-title emphasized">ダウンロードして検証中…</p>
          <p className="mt-1 truncate type-body text-on-surface-variant">{prog.title}</p>
          <WavyProgress className="mt-3" value={prog.total ? prog.done / prog.total : 0} />
          <p className="mt-1 font-mono text-xs text-on-surface-variant">
            {prog.done}/{prog.total}
          </p>
        </div>
      ) : error ? (
        <Banner tone="error" title="依存関係を解決できませんでした">
          {error}
        </Banner>
      ) : !report ? (
        <div className="py-8 text-center text-on-surface-variant">
          <Centered />
          <p>Modrinth の依存関係を再帰的に解決しています…</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {report.incompatible.map((x, i) => (
            <Banner key={i} tone="error" title="競合（incompatible）">
              「{x.title}」は「{x.with}」と非互換と宣言されています。
            </Banner>
          ))}
          {report.unresolved.map((u) => (
            <Banner key={u.projectId} tone="error" title={`必須依存を解決できません: ${u.title}`}>
              {u.reason}
              {u.requiredBy && `（「${u.requiredBy}」が要求）`}
            </Banner>
          ))}
          {report.needEnable.map((n) => (
            <Banner
              key={n.path}
              tone="warning"
              title={`必須依存「${n.title}」が無効化されています`}
              actions={
                <Button
                  size="sm"
                  variant="tonal"
                  onClick={() =>
                    void guard(async () => {
                      await session.toggle(n.path)
                      setRoots([...roots])
                    }, "有効化しました")
                  }
                >
                  有効化する
                </Button>
              }
            >
              「{n.requiredBy}」の動作に必要です。
            </Banner>
          ))}
          {sim === "running" && (
            <p className="flex items-center gap-2 px-1 type-label text-on-surface-variant">
              <LoadingIndicator size={16} className="text-primary" /> 導入予定 JAR の
              fabric.mod.json を取得し、適用後の状態を仮想評価しています…
            </p>
          )}
          {sim && sim !== "running" && sim.loaderAdvice && (
            <Banner tone="warning" icon="rocket_launch" title="Fabric Loader の更新が必要です">
              {sim.loaderAdvice}
            </Banner>
          )}
          {sim && sim !== "running" && sim.newIssues.length > 0 && (
            <Banner tone="warning" title={`適用後に新たに発生する問題（${sim.newIssues.length}）`}>
              <ul className="list-disc pl-4">
                {sim.newIssues.slice(0, 8).map((d) => (
                  <li key={d.id}>{d.message}</li>
                ))}
              </ul>
            </Banner>
          )}
          {sim &&
            sim !== "running" &&
            !sim.newIssues.length &&
            !sim.loaderAdvice &&
            !blocking &&
            !report.unresolved.length && (
              <Banner tone="success" title="問題は見つかりませんでした">
                Modrinth メタデータとローカル依存エンジンの両方で、{MC_VERSION} / Fabric
                環境での整合性を確認しました。
              </Banner>
            )}
          {report.versionNotes.map((n) => (
            <Banner key={n} tone="info">
              {n}
            </Banner>
          ))}

          <ul className="flex flex-col gap-1.5">
            {report.items.map((it) => (
              <li key={it.projectId}>
                <button
                  type="button"
                  disabled={it.reason === "requested"}
                  onClick={() =>
                    setReport({
                      ...report,
                      items: report.items.map((x) =>
                        x.projectId === it.projectId ? { ...x, selected: !x.selected } : x,
                      ),
                    })
                  }
                  className={cn(
                    "flex min-h-16 w-full items-center gap-3 rounded-lg bg-surface-container px-3 py-2 text-left",
                    !it.selected && "opacity-50",
                  )}
                >
                  <RemoteIcon url={it.iconUrl} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate type-title">{it.title}</span>
                    <span className="block truncate type-label text-on-surface-variant">
                      {it.version.version_number} · {formatBytes(it.file.size)} ·{" "}
                      {CATEGORY_LABEL[it.category]}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      <Badge tone={it.action === "update" ? "info" : "success"}>
                        {it.action === "update" ? "更新" : "新規"}
                      </Badge>
                      {it.reason === "dependency" && (
                        <Badge tone="primary" icon="account_tree">
                          必須依存{it.requiredBy.length ? `: ${it.requiredBy[0]}` : ""}
                        </Badge>
                      )}
                      {it.version.version_type !== "release" && (
                        <Badge tone="warning">{it.version.version_type}</Badge>
                      )}
                    </span>
                  </span>
                  <Icon
                    name={it.selected ? "check_circle" : "block"}
                    filled={it.selected}
                    className={it.selected ? "text-primary" : ""}
                  />
                </button>
              </li>
            ))}
          </ul>

          {report.optional.length > 0 && (
            <div>
              <p className="px-1 type-label text-on-surface-variant">
                任意の依存（タップで同時導入に追加）
              </p>
              <div className="flex flex-wrap gap-x-2">
                {report.optional.map((o) => (
                  <Chip
                    key={o.projectId}
                    icon="add"
                    label={o.title}
                    onClick={() =>
                      setRoots([...roots, { projectId: o.projectId, category: "mods" }])
                    }
                  />
                ))}
              </div>
            </div>
          )}
          {report.embedded.length > 0 && (
            <p className="px-1 type-label text-on-surface-variant">
              同梱（embedded）: {report.embedded.map((e) => e.title).join("、")}
            </p>
          )}
        </div>
      )}
    </BottomSheet>
  )
}
