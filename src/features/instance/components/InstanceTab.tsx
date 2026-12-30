import { pickFiles } from "@shared/components/common"
import { estimateStorage, fsaSupported, POOL_SIZE } from "@shared/core/system"
import { downloadBlob, formatBytes, formatRelative } from "@shared/lib/format"
import { cn } from "@shared/lib/utils"
import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import { type InstanceRecord, MC_VERSION } from "@shared/types"
import { Badge } from "@shared/ui/Badge"
import { BottomSheet } from "@shared/ui/BottomSheet"
import { Button, IconButton } from "@shared/ui/Button"
import { Card } from "@shared/ui/Card"
import { Banner } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { IconBox, ListRow } from "@shared/ui/ListRow"
import { Centered, SectionTitle } from "@shared/ui/Section"
import { Segmented } from "@shared/ui/Segmented"
import { SubScreen } from "@shared/ui/SubScreen"
import { TextField } from "@shared/ui/TextField"
import { lazy, Suspense, useEffect, useState } from "react"

const LogsScreen = lazy(() => import("@features/instance/components/LogsScreen"))
const ScreenshotsScreen = lazy(() => import("@features/instance/components/ScreenshotsScreen"))
const HistoryScreen = lazy(() => import("@features/instance/components/HistoryScreen"))

const ORIGIN: Record<InstanceRecord["origin"], string> = {
  folder: "実フォルダ",
  zip: "ZIP インポート",
  mrpack: ".mrpack インポート",
  sample: "サンプル",
}

async function importPicked() {
  const [file] = await pickFiles(".zip,.mrpack,application/zip")
  if (file) await useInstance.getState().importFile(file)
}

function SavedList() {
  const instances = useInstance((s) => s.instances)
  const current = useInstance((s) => s.record?.id)
  const ask = useUi((s) => s.ask)
  if (!instances.length) return null
  return (
    <>
      <SectionTitle>保存済みインスタンス</SectionTitle>
      <div className="flex flex-col gap-2">
        {instances.map((r) => (
          <Card key={r.id} selected={r.id === current} className="flex items-center gap-1 pr-1">
            <button
              type="button"
              className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left"
              onClick={() => void useInstance.getState().open(r, true)}
            >
              <IconBox
                icon={
                  r.backend === "fsa"
                    ? "folder_open"
                    : r.origin === "mrpack"
                      ? "package_2"
                      : "folder_zip"
                }
                tone={r.id === current ? "primary" : "neutral"}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate type-title">{r.name}</span>
                <span className="block truncate type-label opacity-70">
                  {ORIGIN[r.origin]} · Fabric {r.loaderVersion ?? "自動"} ·{" "}
                  {formatRelative(r.lastOpenedAt)}
                </span>
              </span>
            </button>
            <IconButton
              icon="delete"
              label={`${r.name} を一覧から削除`}
              onClick={async () => {
                if (
                  await ask({
                    title: `「${r.name}」を削除しますか？`,
                    message:
                      r.backend === "fsa"
                        ? "実フォルダの内容は削除されません。アプリ内の登録・解析キャッシュ・操作履歴のみ削除します。"
                        : "OPFS 上の作業データ・操作履歴・スナップショットをすべて削除します。この操作は取り消せません。",
                    confirmLabel: "削除",
                    danger: true,
                  })
                )
                  await guard(() => useInstance.getState().remove(r), "削除しました")
              }}
            />
          </Card>
        ))}
      </div>
    </>
  )
}

function OpenActions() {
  const fsa = fsaSupported()
  return (
    <div className="flex flex-col gap-2">
      <Card
        onClick={() => void useInstance.getState().mount()}
        className="flex min-h-[72px] items-center gap-4 p-4"
        tone="high"
      >
        <IconBox icon="folder_open" tone="primary" />
        <span className="min-w-0 flex-1">
          <span className="block type-title emphasized">.minecraft フォルダをマウント</span>
          <span className="block type-body text-on-surface-variant">
            {fsa
              ? "実フォルダを直接読み書き（変更は確認後に 2 フェーズ同期）"
              : "このブラウザは未対応です（Chrome for Android 132+ が必要）"}
          </span>
        </span>
        <Icon name="chevron_right" className="text-on-surface-variant" />
      </Card>
      <Card
        onClick={() => void importPicked()}
        className="flex min-h-[72px] items-center gap-4 p-4"
        tone="high"
      >
        <IconBox icon="folder_zip" tone="info" />
        <span className="min-w-0 flex-1">
          <span className="block type-title emphasized">ZIP / .mrpack をインポート</span>
          <span className="block type-body text-on-surface-variant">
            Worker 内で OPFS へストリーミング展開して編集
          </span>
        </span>
        <Icon name="chevron_right" className="text-on-surface-variant" />
      </Card>
      <Card
        onClick={() => void useInstance.getState().createSample()}
        className="flex min-h-[72px] items-center gap-4 p-4"
        tone="outlined"
      >
        <IconBox icon="science" tone="neutral" />
        <span className="min-w-0 flex-1">
          <span className="block type-title emphasized">サンプルで試す</span>
          <span className="block type-body text-on-surface-variant">
            動作確認用の架空インスタンスを作成
          </span>
        </span>
        <Icon name="chevron_right" className="text-on-surface-variant" />
      </Card>
    </div>
  )
}

function Onboarding() {
  const needs = useInstance((s) => s.needsPermission)
  return (
    <div className="h-full overflow-y-auto px-4 pb-6">
      <div className="mb-4 rounded-xli bg-primary-container p-6 text-on-primary-container">
        <Icon name="deployed_code" size={40} filled />
        <p className="mt-3 type-display emphasized">MineVault</p>
        <p className="mt-1 type-body-lg">
          Minecraft Java {MC_VERSION} / Fabric
          専用のインスタンス統合管理。すべて端末内で完結します。
        </p>
      </div>
      {needs && (
        <Banner
          tone="warning"
          title="フォルダへのアクセス許可が必要です"
          className="mb-3"
          actions={
            <Button
              size="sm"
              icon="lock"
              onClick={() => void useInstance.getState().open(needs, true)}
            >
              「{needs.name}」に再接続
            </Button>
          }
        >
          ブラウザの再起動後は、実フォルダへの読み書き許可を再度付与する必要があります。
        </Banner>
      )}
      <OpenActions />
      <SavedList />
    </div>
  )
}

const Row = ({
  sel,
  title,
  sub,
  onClick,
  trailing,
}: {
  sel: boolean
  title: string
  sub?: string
  onClick: () => void
  trailing?: React.ReactNode
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      "cv-auto flex min-h-14 w-full items-center gap-3 rounded-lg px-3 text-left",
      sel && "bg-secondary-container text-on-secondary-container",
    )}
  >
    <Icon name={sel ? "check_circle" : "deployed_code"} filled={sel} />
    <span className="min-w-0 flex-1">
      <span className="block type-body-lg">{title}</span>
      {sub && <span className="block type-label opacity-70">{sub}</span>}
    </span>
    {trailing}
  </button>
)

function LoaderSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const record = useInstance((s) => s.record)
  const versions = useInstance((s) => s.loaderVersions)
  const source = useInstance((s) => s.loaderSource)
  const matrix = useInstance((s) => s.matrix)
  const session = useInstance((s) => s.session)
  const [manual, setManual] = useState("")
  if (!record || !session) return null
  const compat = new Set(matrix?.compatible ?? [])
  const choose = (v: string | null, mode: InstanceRecord["loaderMode"]) => {
    void guard(() => session.setLoader(v, mode), "Fabric Loader 設定を更新しました")
    onClose()
  }
  return (
    <BottomSheet open={open} onClose={onClose} title="Fabric Loader バージョン">
      <p className="px-1 pb-2 type-label text-on-surface-variant">
        一覧は Fabric Meta API（{MC_VERSION} 対応ローダー）から取得:{" "}
        {source === "network"
          ? "最新を取得済み"
          : source === "cache"
            ? "キャッシュを使用中"
            : "取得できません（オフライン）"}{" "}
        · {versions.length} 件
      </p>
      <Row
        sel={record.loaderMode === "detected"}
        title="インスタンスの検出値に追従"
        sub={
          record.detectedLoader
            ? `検出: ${record.detectedLoader}`
            : "検出できませんでした（未指定として扱います）"
        }
        onClick={() => choose(null, "detected")}
      />
      <Row
        sel={record.loaderMode === "auto"}
        title="未指定（互換ローダー範囲を自動算出）"
        sub={
          matrix?.recommended
            ? `全MOD共通の推奨: ${matrix.recommended}`
            : "全MODを同時に満たすローダーを算出します"
        }
        onClick={() => choose(null, "auto")}
      />
      <div className="my-2 flex items-end gap-2">
        <TextField
          className="flex-1"
          label="手動入力"
          value={manual}
          onChange={setManual}
          placeholder="例: 0.18.4"
          mono
        />
        <Button
          variant="tonal"
          disabled={!/^\d+\.\d+/.test(manual.trim())}
          onClick={() => choose(manual.trim(), "manual")}
        >
          適用
        </Button>
      </div>
      {versions.map((v) => (
        <Row
          key={v.version}
          sel={record.loaderMode === "manual" && record.loaderVersion === v.version}
          title={v.version}
          onClick={() => choose(v.version, "manual")}
          trailing={
            <span className="flex gap-1">
              {v.stable && <Badge tone="success">安定版</Badge>}
              {matrix && matrix.constraints.length > 0 && (
                <Badge tone={compat.has(v.version) ? "info" : "error"}>
                  {compat.has(v.version) ? "全MOD対応" : "非対応あり"}
                </Badge>
              )}
            </span>
          }
        />
      ))}
    </BottomSheet>
  )
}

function ExportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<"light" | "full">("light")
  const session = useInstance((s) => s.session)
  const record = useInstance((s) => s.record)
  const run = async () => {
    if (!session || !record) return
    onClose()
    const st = useInstance.getState()
    await guard(async () => {
      st.setBusy("ZIP を作成しています")
      try {
        const blob = await session.exportZip(mode, (p) => st.setBusy("ZIP を作成しています", p))
        downloadBlob(
          blob,
          `${record.name.replace(/[\\/:*?"<>|]/g, "_")}-${mode === "light" ? "pack" : "full"}.zip`,
        )
      } finally {
        st.setBusy(null)
      }
    }, "ZIP を書き出しました")
  }
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="ZIP エクスポート"
      actions={
        <Button icon="download" onClick={() => void run()}>
          書き出す
        </Button>
      }
    >
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: "light", label: "軽量パック", icon: "bolt" },
          { value: "full", label: "フルバックアップ", icon: "archive" },
        ]}
      />
      <p className="mt-3 px-1 type-body text-on-surface-variant">
        {mode === "light"
          ? "除外プリセット（saves / logs / crash-reports / screenshots / .fabric / cache）を適用した軽量な ZIP を作成します。"
          : "ワールドやログを含むインスタンス全体を ZIP64 対応でストリーミング圧縮します。サイズが大きくなる場合があります。"}
      </p>
    </BottomSheet>
  )
}

function Dashboard() {
  const record = useInstance((s) => s.record)!
  const nodes = useInstance((s) => s.nodes)
  const updates = useInstance((s) => s.updates)
  const diagnostics = useInstance((s) => s.diagnostics)
  const stage = useInstance((s) => s.stage)
  const identifyState = useInstance((s) => s.identifyState)
  const pending = useInstance((s) => s.pendingCount)
  const mcMismatch = useInstance((s) => s.mcMismatch)
  const matrix = useInstance((s) => s.matrix)
  const openSub = useUi((s) => s.openSub)
  const setTab = useUi((s) => s.setTab)
  const ask = useUi((s) => s.ask)
  const [loaderOpen, setLoaderOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null)
  useEffect(() => {
    void estimateStorage().then(setEst)
  }, [record.id])

  const list = Object.values(nodes)
  const mods = list.filter((n) => n.category === "mods")
  const unknown = list.filter((n) => n.unknownState === "pending").length
  const issues = diagnostics.filter((d) => d.severity !== "info").length
  const needMigration =
    mcMismatch > 0 ||
    (!!record.detectedMc && record.detectedMc !== MC_VERSION) ||
    (!!record.mrpack?.sourceMc && record.mrpack.sourceMc !== MC_VERSION)
  const stats: { label: string; value: number; icon: string; tone: string; go: () => void }[] = [
    {
      label: "MOD",
      value: mods.length,
      icon: "extension",
      tone: "text-primary",
      go: () => setTab("content"),
    },
    {
      label: "更新あり",
      value: Object.keys(updates).length,
      icon: "system_update_alt",
      tone: "text-info",
      go: () => setTab("content"),
    },
    {
      label: "Unknown",
      value: unknown,
      icon: "help",
      tone: "text-warning",
      go: () => openSub("content", "unknown"),
    },
    {
      label: "診断",
      value: issues,
      icon: "rule",
      tone: issues ? "text-error" : "text-success",
      go: () => openSub("content", "compat"),
    },
  ]

  return (
    <div className="h-full overflow-y-auto px-4 pb-6">
      <Card className="p-5" tone="high">
        <div className="flex items-start gap-3">
          <IconBox icon={record.backend === "fsa" ? "folder_open" : "folder_zip"} tone="primary" />
          <div className="min-w-0 flex-1">
            <p className="truncate type-headline emphasized">{record.name}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge tone="primary">
                {record.backend === "fsa"
                  ? "実フォルダ直接（FSA）"
                  : record.storageKind === "memory"
                    ? "一時メモリ（OPFS 非対応環境）"
                    : "OPFS 作業ストレージ"}
              </Badge>
              <Badge>{ORIGIN[record.origin]}</Badge>
              <Badge tone="success" icon="check_circle">
                Minecraft {MC_VERSION}
              </Badge>
              <Badge>Java {record.javaVersion}</Badge>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setLoaderOpen(true)}
          className="mt-4 flex min-h-14 w-full items-center gap-3 rounded-lg bg-surface-container-highest px-4 text-left"
        >
          <Icon name="rocket_launch" className="text-primary" filled />
          <span className="min-w-0 flex-1">
            <span className="block type-label text-on-surface-variant">
              Fabric Loader（
              {record.loaderMode === "detected"
                ? "自動検出"
                : record.loaderMode === "auto"
                  ? "自動算出"
                  : "手動選択"}
              ）
            </span>
            <span className="block truncate type-title emphasized">
              {record.loaderVersion ??
                (matrix?.recommended ? `未指定 → 推奨 ${matrix.recommended}` : "未指定")}
            </span>
          </span>
          <Icon name="keyboard_arrow_down" className="text-on-surface-variant" />
        </button>
        <p className="mt-3 flex items-center gap-2 type-label text-on-surface-variant">
          <Icon name={stage >= 3 ? "task_alt" : "schedule"} size={16} />
          {stage >= 3
            ? `解析完了（Modrinth 照合: ${identifyState === "offline" ? "オフラインのため保留" : "済み"}）`
            : stage === 2
              ? "Stage 3: ハッシュ計算・Modrinth 照合中…"
              : stage === 1
                ? "Stage 2: メタデータ解析中…"
                : "Stage 1: フォルダを列挙中…"}
          <span className="ml-auto">Worker ×{POOL_SIZE}</span>
        </p>
      </Card>

      <div className="mt-3 grid grid-cols-4 gap-2">
        {stats.map((s) => (
          <Card
            key={s.label}
            onClick={s.go}
            className="flex min-h-[88px] flex-col items-center justify-center gap-0.5 p-2"
          >
            <Icon name={s.icon} size={20} className={s.tone} filled />
            <span className="type-headline emphasized">{s.value}</span>
            <span className="type-label text-on-surface-variant">{s.label}</span>
          </Card>
        ))}
      </div>

      {record.backend === "opfs" && record.storageKind === "memory" && (
        <Banner tone="warning" className="mt-3" title="作業データは一時メモリ上にあります">
          この環境では
          OPFS（ブラウザ内ストレージ）が利用できないため、ページを再読み込みすると作業内容が失われます。必要な場合は
          ZIP / .mrpack としてエクスポートしてください。
        </Banner>
      )}
      {needMigration && (
        <Banner
          tone="warning"
          className="mt-3"
          title={`${MC_VERSION} への移行が必要な可能性があります`}
          actions={
            <Button size="sm" icon="publish" onClick={() => openSub("content", "migrate")}>
              移行ウィザードを開く
            </Button>
          }
        >
          {record.detectedMc && record.detectedMc !== MC_VERSION
            ? `このインスタンスは Minecraft ${record.detectedMc} 向けとして検出されました。`
            : `${MC_VERSION} に対応していない MOD が ${mcMismatch} 個あります。`}
        </Banner>
      )}
      {record.backend === "fsa" && pending > 0 && (
        <Banner
          tone="info"
          className="mt-3"
          title={`未同期の変更が ${pending} 件あります`}
          actions={
            <Button size="sm" icon="sync" onClick={() => openSub("instance", "sync")}>
              同期プランを確認
            </Button>
          }
        >
          変更は OPFS ステージングに保持されています。確認後に実フォルダへ書き込みます。
        </Banner>
      )}

      <SectionTitle>ツール</SectionTitle>
      <Card className="py-1">
        <ListRow
          leading={<IconBox icon="terminal" />}
          title="ログ・クラッシュビューア"
          subtitle="logs/ ・ crash-reports/（.log.gz 対応）"
          trailing={<Icon name="chevron_right" />}
          onClick={() => openSub("instance", "logs")}
        />
        <ListRow
          leading={<IconBox icon="photo_library" />}
          title="スクリーンショット"
          subtitle="screenshots/ のギャラリー"
          trailing={<Icon name="chevron_right" />}
          onClick={() => openSub("instance", "screenshots")}
        />
        <ListRow
          leading={<IconBox icon="history" />}
          title="操作履歴"
          subtitle="EventLog ・ Undo ・ スナップショット"
          trailing={<Icon name="chevron_right" />}
          onClick={() => openSub("instance", "history")}
        />
      </Card>

      <SectionTitle>エクスポート</SectionTitle>
      <Card className="py-1">
        <ListRow
          leading={<IconBox icon="package_2" tone="primary" />}
          title=".mrpack として出力"
          subtitle="Modrinth 形式（3 層 overrides・往復検証）"
          trailing={<Icon name="chevron_right" />}
          onClick={() => openSub("content", "mrpack")}
        />
        <ListRow
          leading={<IconBox icon="folder_zip" />}
          title="ZIP エクスポート"
          subtitle="軽量パック / フルバックアップ"
          trailing={<Icon name="chevron_right" />}
          onClick={() => setExportOpen(true)}
        />
      </Card>

      <SectionTitle>インスタンス</SectionTitle>
      <OpenActions />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="outlined" icon="close" onClick={() => useInstance.getState().close()}>
          閉じる
        </Button>
        <Button
          variant="text"
          icon="delete"
          className="text-error"
          onClick={async () => {
            if (
              await ask({
                title: `「${record.name}」を削除しますか？`,
                message:
                  record.backend === "fsa"
                    ? "実フォルダは削除されません。アプリ内の登録情報のみ削除します。"
                    : "作業データをすべて削除します。取り消せません。",
                danger: true,
                confirmLabel: "削除",
              })
            )
              await guard(() => useInstance.getState().remove(record), "削除しました")
          }}
        >
          登録を削除
        </Button>
      </div>
      <SavedList />
      {est && est.quota > 0 && (
        <p className="mt-4 px-1 type-label text-on-surface-variant">
          ブラウザ保存領域: {formatBytes(est.usage)} / {formatBytes(est.quota)} 使用中
        </p>
      )}
      <LoaderSheet open={loaderOpen} onClose={() => setLoaderOpen(false)} />
      <ExportSheet open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  )
}

export default function InstanceTab() {
  const status = useInstance((s) => s.status)
  const record = useInstance((s) => s.record)
  const ready = useInstance((s) => !!s.session)
  const sub = useUi((s) => s.sub.instance)
  const closeSub = useUi((s) => s.closeSub)
  const close = () => closeSub("instance")
  if (status === "boot") return <Centered />
  return (
    <>
      {record ? ready ? <Dashboard /> : <Centered /> : <Onboarding />}
      <SubScreen
        open={sub === "logs" && ready}
        onClose={close}
        title="ログ・クラッシュ"
        scroll={false}
      >
        <Suspense fallback={<Centered />}>
          <LogsScreen />
        </Suspense>
      </SubScreen>
      <SubScreen
        open={sub === "screenshots" && ready}
        onClose={close}
        title="スクリーンショット"
        scroll={false}
      >
        <Suspense fallback={<Centered />}>
          <ScreenshotsScreen />
        </Suspense>
      </SubScreen>
      <SubScreen open={sub === "history" && ready} onClose={close} title="操作履歴">
        <Suspense fallback={<Centered />}>
          <HistoryScreen />
        </Suspense>
      </SubScreen>
    </>
  )
}
