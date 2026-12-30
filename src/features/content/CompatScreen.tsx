import { useEffect } from "react"
import { Badge } from "@/components/ui/Badge"
import { Button } from "@/components/ui/Button"
import { Card } from "@/components/ui/Card"
import { Banner } from "@/components/ui/Feedback"
import { Icon } from "@/components/ui/Icon"
import { SectionTitle } from "@/components/ui/Section"
import { cn } from "@/lib/utils"
import { useInstance } from "@/stores/instance"
import { guard } from "@/stores/ui"
import { MC_VERSION } from "@/types"

/** Fabric Loader 互換マトリクス ＋ 依存関係診断の一覧 */
export default function CompatScreen() {
  const session = useInstance((s) => s.session)
  const matrix = useInstance((s) => s.matrix)
  const diagnostics = useInstance((s) => s.diagnostics)
  const record = useInstance((s) => s.record)
  const stage = useInstance((s) => s.stage)
  const source = useInstance((s) => s.loaderSource)

  useEffect(() => {
    session?.boost("meta") // 互換性チェックを開いたら JAR 解析を最優先へ
    void session?.recomputeDiagnostics()
  }, [session])

  if (!session || !record) return null
  const errors = diagnostics.filter((d) => d.severity === "error")
  const warnings = diagnostics.filter((d) => d.severity === "warning")
  const infos = diagnostics.filter((d) => d.severity === "info")
  const total = matrix?.loaderVersions.length ?? 0
  const curOk = !!record.loaderVersion && !!matrix?.compatible.includes(record.loaderVersion)

  return (
    <div className="px-4 pb-8">
      {stage < 2 && (
        <Banner tone="info" className="mt-2">
          fabric.mod.json の解析が完了していません。結果は解析の進行に合わせて更新されます。
        </Banner>
      )}
      <Card tone="high" className="mt-3 p-5">
        <p className="type-label text-on-surface-variant">
          Fabric Loader × 全MOD（Minecraft {MC_VERSION}）· Fabric Meta:{" "}
          {source === "none" ? "未取得" : `${total} バージョン`}
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          <div>
            <p className="type-label text-on-surface-variant">現在</p>
            <p
              className={cn(
                "type-title-lg emphasized",
                record.loaderVersion
                  ? curOk || !matrix?.constraints.length
                    ? "text-success"
                    : "text-error"
                  : "",
              )}
            >
              {record.loaderVersion ?? "未指定"}
            </p>
          </div>
          <div>
            <p className="type-label text-on-surface-variant">最小必要</p>
            <p className="type-title-lg emphasized">{matrix?.minRequired ?? "—"}</p>
          </div>
          <div>
            <p className="type-label text-on-surface-variant">推奨（最新安定）</p>
            <p className="type-title-lg emphasized text-primary">{matrix?.recommended ?? "—"}</p>
          </div>
        </div>
        {total > 0 && matrix && (
          <>
            <div
              className="mt-4 flex h-3 overflow-hidden rounded-full bg-surface-container-highest"
              aria-label="互換ローダーの分布"
            >
              {[...matrix.loaderVersions].reverse().map((v) => (
                <span
                  key={v.version}
                  title={v.version}
                  className={cn(
                    "h-full flex-1",
                    matrix.compatible.includes(v.version)
                      ? v.version === record.loaderVersion
                        ? "bg-primary"
                        : "bg-success"
                      : v.version === record.loaderVersion
                        ? "bg-error"
                        : "bg-transparent",
                  )}
                />
              ))}
            </div>
            <p className="mt-1 type-label text-on-surface-variant">
              全MODを同時に満たすローダー: {matrix.compatible.length} / {total} バージョン（左: 古い
              → 右: 新しい）
            </p>
          </>
        )}
        {matrix?.recommended && matrix.recommended !== record.loaderVersion && (
          <Button
            className="mt-3"
            variant="tonal"
            icon="rocket_launch"
            onClick={() =>
              void guard(
                () => session.setLoader(matrix.recommended, "manual"),
                `Fabric Loader を ${matrix.recommended} に設定しました`,
              )
            }
          >
            推奨の {matrix.recommended} を使用する
          </Button>
        )}
      </Card>

      {matrix && matrix.contradictions.length > 0 && (
        <>
          <SectionTitle>③ どのローダーでも成立しない矛盾</SectionTitle>
          <div className="flex flex-col gap-2">
            {matrix.contradictions.map((c, i) => (
              <Banner key={i} tone="error" title={c.b ? `${c.a} ⇄ ${c.b}` : c.a}>
                {c.message}
              </Banner>
            ))}
          </div>
        </>
      )}
      {matrix && matrix.blockedByCurrent.length > 0 && (
        <>
          <SectionTitle>① 現在のローダー（{matrix.current}）で起動不可な MOD</SectionTitle>
          <div className="flex flex-col gap-2">
            {matrix.blockedByCurrent.map((b, i) => (
              <Banner key={i} tone="error" title={b.name}>
                {b.kind === "depends"
                  ? `Fabric Loader ${b.requirement} を要求しています`
                  : `Fabric Loader ${b.requirement} と互換性がありません（breaks）`}
                {matrix.recommended && `。対応する安定版: ${matrix.recommended}`}
              </Banner>
            ))}
          </div>
        </>
      )}
      {matrix && matrix.constraints.length > 0 && (
        <>
          <SectionTitle>② 各 MOD のローダー要求</SectionTitle>
          <Card className="divide-y divide-outline-variant px-4">
            {matrix.constraints.map((c, i) => (
              <div key={i} className="flex min-h-14 items-center gap-3 py-2">
                <Icon
                  name={c.okCount === 0 ? "error" : "check_circle"}
                  filled
                  className={c.okCount === 0 ? "text-error" : "text-success"}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate type-body-lg">{c.name}</p>
                  <p className="truncate font-mono text-[11px] text-on-surface-variant">
                    {c.depends.length ? `depends ${c.depends.join(" & ")}` : ""}{" "}
                    {c.breaks.length ? `breaks ${c.breaks.join(", ")}` : ""}
                  </p>
                </div>
                <Badge tone={c.okCount === 0 ? "error" : "neutral"}>
                  {c.okCount}/{total}
                </Badge>
              </div>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>依存関係・互換性の診断</SectionTitle>
      {diagnostics.length === 0 ? (
        <Banner tone="success" title="問題は検出されていません">
          必須依存・バージョン条件・breaks / conflicts・重複はすべて整合しています。
        </Banner>
      ) : (
        <div className="flex flex-col gap-2">
          {[...errors, ...warnings, ...infos].map((d) => (
            <div
              key={d.id}
              className={cn(
                "cv-auto flex gap-3 rounded-lg p-3",
                d.severity === "error"
                  ? "bg-error-container text-on-error-container"
                  : d.severity === "warning"
                    ? "bg-warning-container text-on-warning-container"
                    : "bg-surface-container",
              )}
            >
              <Icon name={d.severity === "info" ? "info" : d.severity} filled />
              <div className="min-w-0 flex-1">
                <p className="type-body">{d.message}</p>
                {d.path && (
                  <p className="mt-0.5 break-all font-mono text-[11px] opacity-70">{d.path}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
