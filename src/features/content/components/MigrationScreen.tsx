import {
  applyMigration,
  buildMigrationPlan,
  type MigrationChoice,
  type MigrationGroup,
  type MigrationItem,
  type MigrationResult,
} from "@features/content/lib/migration"
import { ManualDownloadList } from "@shared/components/ManualDownloadList"
import { useInstance } from "@shared/stores/instance"
import { guard } from "@shared/stores/ui"
import { CATEGORY_LABEL, MC_VERSION } from "@shared/types"
import { Badge, type Tone } from "@shared/ui/Badge"
import { Button } from "@shared/ui/Button"
import { Card } from "@shared/ui/Card"
import { Banner } from "@shared/ui/Feedback"
import { Centered, SectionTitle } from "@shared/ui/Section"
import { Select } from "@shared/ui/Select"
import { WavyProgress } from "@shared/ui/WavyProgress"
import { useCallback, useEffect, useState } from "react"

const GROUPS: {
  id: MigrationGroup
  title: string
  tone: Tone
  desc: string
  choices: { value: MigrationChoice; label: string }[]
}[] = [
  {
    id: "migratable",
    title: `① 移行可能（${MC_VERSION} 対応版あり）`,
    tone: "success",
    desc: "一括アップデートします（必須依存も同時に解決）。",
    choices: [
      { value: "update", label: "アップデート" },
      { value: "keep", label: "そのまま維持" },
      { value: "disable", label: "一時無効化" },
      { value: "delete", label: "削除" },
    ],
  },
  {
    id: "unsupported",
    title: `② 未対応（${MC_VERSION} 未リリース）`,
    tone: "warning",
    desc: "対応版が公開されるまでの扱いを選択します。",
    choices: [
      { value: "disable", label: "一時無効化（.disabled）" },
      { value: "delete", label: "削除" },
      { value: "keep", label: "そのまま維持" },
    ],
  },
  {
    id: "unknown",
    title: "③ Unknown（Modrinth 未登録）",
    tone: "neutral",
    desc: "自動判定できないため、保持または削除を選択します。",
    choices: [
      { value: "keep", label: "保持" },
      { value: "delete", label: "削除" },
      { value: "disable", label: "一時無効化" },
    ],
  },
  {
    id: "ok",
    title: `対応済み（${MC_VERSION}）`,
    tone: "info",
    desc: "変更は不要です。",
    choices: [],
  },
]

/** 1.21.11 移行ウィザード: 一括照会 → 3 グループ分類 → 一括移行計画 → 適用 */
export default function MigrationScreen() {
  const session = useInstance((s) => s.session)
  const record = useInstance((s) => s.record)
  const [items, setItems] = useState<MigrationItem[] | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [prog, setProg] = useState<{ done: number; total: number; title: string } | null>(null)
  const [result, setResult] = useState<MigrationResult | null>(null)

  const scan = useCallback(async () => {
    if (!session) return
    setItems(null)
    setResult(null)
    setStatus("準備中…")
    const r = await guard(() => buildMigrationPlan(session, setStatus))
    setStatus(null)
    setItems(r ?? [])
  }, [session])
  useEffect(() => {
    void scan()
  }, [scan])

  if (!session || !record) return null
  const setChoice = (paths: string[], choice: MigrationChoice) =>
    setItems((list) => list?.map((i) => (paths.includes(i.path) ? { ...i, choice } : i)) ?? null)
  const changes = items?.filter((i) => i.choice !== "keep").length ?? 0

  const apply = async () => {
    if (!items) return
    setProg({ done: 0, total: 1, title: "自動スナップショットを作成中…" })
    const r = await guard(() =>
      applyMigration(session, items, (done, total, title) => setProg({ done, total, title })),
    )
    setProg(null)
    if (r) setResult(r)
  }

  if (status || !items) {
    return (
      <div className="px-6 py-10 text-center">
        <Centered />
        <p className="type-body text-on-surface-variant">{status ?? "照会中…"}</p>
      </div>
    )
  }
  if (prog) {
    return (
      <div className="px-6 py-10">
        <p className="type-title emphasized">{MC_VERSION} へ移行しています…</p>
        <p className="mt-1 truncate type-body text-on-surface-variant">{prog.title}</p>
        <WavyProgress className="mt-4" value={prog.total ? prog.done / prog.total : 0} />
      </div>
    )
  }
  if (result) {
    return (
      <div className="flex flex-col gap-3 px-4 py-4">
        <Banner tone={result.failed.length ? "warning" : "success"} title="移行を適用しました">
          アップデート {result.ok.length} 件 / 一時無効化 {result.disabled} 件 / 削除{" "}
          {result.deleted} 件。移行前の状態は「操作履歴」のスナップショットから復元できます。
        </Banner>
        {result.failed.length > 0 && (
          <Banner tone="error" title={`失敗 ${result.failed.length} 件`}>
            <ul className="list-disc pl-4">
              {result.failed.map((f, i) => (
                <li key={i}>
                  {f.title}: {f.error}
                </li>
              ))}
            </ul>
          </Banner>
        )}
        <ManualDownloadList items={result.manual} />
        <Button variant="tonal" icon="refresh" onClick={() => void scan()}>
          再スキャン
        </Button>
      </div>
    )
  }

  return (
    <div className="px-4 pb-28">
      <Banner
        tone="info"
        className="mt-2"
        icon="publish"
        title={`最終ターゲット: Minecraft ${MC_VERSION} / Fabric`}
      >
        {record.detectedMc && record.detectedMc !== MC_VERSION
          ? `検出された元バージョン: ${record.detectedMc}。`
          : ""}
        全 {items.length} ファイルを /v2/version_files/update へ一括照会しました。
      </Banner>
      {GROUPS.map((g) => {
        const list = items.filter((i) => i.group === g.id)
        if (!list.length) return null
        return (
          <section key={g.id}>
            <SectionTitle action={<Badge tone={g.tone}>{list.length} 件</Badge>}>
              {g.title}
            </SectionTitle>
            <p className="px-1 pb-2 type-label text-on-surface-variant">{g.desc}</p>
            {g.choices.length > 0 && list.length > 1 && (
              <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto">
                {g.choices.map((c) => (
                  <Button
                    key={c.value}
                    size="sm"
                    variant="outlined"
                    onClick={() =>
                      setChoice(
                        list.map((i) => i.path),
                        c.value,
                      )
                    }
                  >
                    すべて「{c.label}」
                  </Button>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-2">
              {list.map((i) => (
                <Card key={i.path} className="cv-auto p-3">
                  <p className="truncate type-title">{i.title}</p>
                  <p className="truncate font-mono text-[11px] text-on-surface-variant">{i.path}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge>{CATEGORY_LABEL[i.category]}</Badge>
                    {i.currentVersion && <Badge>現在 {i.currentVersion}</Badge>}
                    {i.target && (
                      <Badge tone="success" icon="arrow_forward">
                        {i.target.version_number}
                      </Badge>
                    )}
                    {i.currentGameVersions && !i.currentGameVersions.includes(MC_VERSION) && (
                      <Badge tone="warning">
                        対応: {i.currentGameVersions.slice(-2).join(", ")}
                      </Badge>
                    )}
                    {i.disabled && <Badge>無効化中</Badge>}
                    {i.remote && <Badge icon="cloud_download">未取得</Badge>}
                  </div>
                  {g.choices.length > 0 && (
                    <Select
                      className="mt-2"
                      value={i.choice}
                      onChange={(v) => setChoice([i.path], v as MigrationChoice)}
                      options={g.choices}
                    />
                  )}
                </Card>
              ))}
            </div>
          </section>
        )
      })}
      <div className="safe-b pointer-events-none sticky bottom-0 -mx-4 mt-4 flex justify-end gap-2 bg-gradient-to-t from-surface via-surface/90 to-transparent px-4 pt-6">
        <Button
          className="pointer-events-auto mb-3"
          icon="publish"
          disabled={!changes}
          onClick={() => void apply()}
        >
          移行計画を適用（{changes} 件）
        </Button>
      </div>
    </div>
  )
}
