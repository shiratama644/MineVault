import { ContentIcon, NeedInstance, pickFiles } from "@shared/components/common"
import { copyText } from "@shared/core/system"
import { formatBytes, formatDate } from "@shared/lib/format"
import { cn } from "@shared/lib/utils"
import { useDryRun } from "@shared/stores/dryrun"
import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import {
  CATEGORIES,
  CATEGORY_LABEL,
  CATEGORY_SHORT,
  type ContentCategory,
  MC_VERSION,
  type VfsNode,
} from "@shared/types"
import { Badge } from "@shared/ui/Badge"
import { BottomSheet } from "@shared/ui/BottomSheet"
import { Button, IconButton } from "@shared/ui/Button"
import { Chip } from "@shared/ui/Chip"
import { EmptyState } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { Centered } from "@shared/ui/Section"
import { Segmented } from "@shared/ui/Segmented"
import { SubScreen } from "@shared/ui/SubScreen"
import { Switch } from "@shared/ui/Switch"
import { TextField } from "@shared/ui/TextField"
import { useVirtualizer } from "@tanstack/react-virtual"
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react"

const CompatScreen = lazy(() => import("@features/content/components/CompatScreen"))
const UnknownScreen = lazy(() => import("@features/content/components/UnknownScreen"))
const MigrationScreen = lazy(() => import("@features/content/components/MigrationScreen"))
const MrpackExportScreen = lazy(() => import("@features/content/components/MrpackExportScreen"))

const CAT_ICON: Record<ContentCategory, string> = {
  mods: "extension",
  resourcepacks: "texture",
  shaderpacks: "wand_stars",
  datapacks: "dataset",
}
const ACCEPT: Record<ContentCategory, string> = {
  mods: ".jar",
  resourcepacks: ".zip",
  shaderpacks: ".zip",
  datapacks: ".zip,.jar",
}

export function displayTitle(n: VfsNode, modName?: string) {
  return (
    n.modrinth?.title ?? modName ?? n.name.replace(/\.disabled$/, "").replace(/\.(jar|zip)$/i, "")
  )
}

/** 逆依存を確認してから無効化 / 削除する（ドライラン） */
export async function toggleWithCheck(n: VfsNode) {
  const s = useInstance.getState().session
  if (!s) return
  if (!n.isDisabledMod && n.category === "mods") {
    const imp = s.impactOf(n.path)
    const affected = [
      ...imp.local.map((l) => `${l.name}（${l.via} に依存）`),
      ...imp.remote.map((r) => `${r.name}（Modrinth 上の必須依存）`),
    ]
    if (
      affected.length &&
      !(await useUi.getState().ask({
        title: "他の MOD に影響します",
        message: `「${displayTitle(n, useInstance.getState().modMeta[n.path]?.name)}」を無効化すると、次の MOD が起動できなくなる可能性があります。`,
        details: affected,
        confirmLabel: "無効化する",
        danger: true,
      }))
    )
      return
  }
  await guard(() => s.toggle(n.path))
}

export async function removeWithCheck(n: VfsNode): Promise<boolean> {
  const s = useInstance.getState().session
  if (!s) return false
  const imp =
    n.category === "mods" && !n.isDisabledMod ? s.impactOf(n.path) : { local: [], remote: [] }
  const affected = [
    ...imp.local.map((l) => `${l.name}（${l.via} に依存）`),
    ...imp.remote.map((r) => `${r.name}（Modrinth 上の必須依存）`),
  ]
  const title = displayTitle(n, useInstance.getState().modMeta[n.path]?.name)
  const ok = await useUi.getState().ask({
    title: `「${title}」を削除しますか？`,
    message: affected.length
      ? "次の MOD がこのファイルに依存しています。削除前に自動スナップショットを作成します。"
      : "削除前に自動スナップショットを作成します。操作履歴から取り消せます。",
    details: affected,
    confirmLabel: "削除",
    danger: true,
  })
  if (!ok) return false
  await guard(() => s.removeContent([n.path], `削除: ${title}`), "削除しました")
  return true
}

function Row({ node, onOpen }: { node: VfsNode; onOpen: () => void }) {
  const mod = useInstance((s) => s.modMeta[node.path])
  const pack = useInstance((s) => s.packMeta[node.path])
  const update = useInstance((s) => s.updates[node.path])
  const issue = useInstance((s) =>
    s.diagnostics.find((d) => d.path === node.path && d.severity === "error"),
  )
  const version = node.modrinth?.versionNumber ?? mod?.version
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className={cn(
        "flex min-h-[76px] cursor-pointer items-center gap-3 rounded-lg px-2 py-2 active:bg-surface-container-high",
        node.isDisabledMod && "opacity-60",
      )}
    >
      <ContentIcon node={node} />
      <div className="min-w-0 flex-1">
        <p className="truncate type-title">{displayTitle(node, mod?.name)}</p>
        <p className="truncate type-label text-on-surface-variant">
          {version ?? pack?.description ?? node.name} ·{" "}
          {node.kind === "directory" ? "フォルダ" : formatBytes(node.fingerprint.size)}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          {node.isDisabledMod && <Badge icon="visibility_off">無効化中</Badge>}
          {update && (
            <Badge tone="info" icon="system_update_alt">
              更新 {update.versionNumber}
            </Badge>
          )}
          {issue && (
            <Badge tone="error" icon="error">
              互換性エラー
            </Badge>
          )}
          {node.unknownState === "pending" && (
            <Badge tone="warning" icon="help">
              Unknown
            </Badge>
          )}
          {node.modrinth?.pinned && (
            <Badge tone="primary" icon="keep">
              Pin 固定
            </Badge>
          )}
          {node.sourceType === "remote" && <Badge icon="cloud_download">未取得</Badge>}
          {node.dirtyState !== "clean" && (
            <Badge tone="success">{node.dirtyState === "added" ? "追加" : "変更"}</Badge>
          )}
          {node.modrinth && !node.modrinth.gameVersions.includes(MC_VERSION) && (
            <Badge tone="warning">{MC_VERSION} 非対応</Badge>
          )}
        </div>
      </div>
      <Switch
        checked={!node.isDisabledMod}
        label={`${displayTitle(node, mod?.name)} を有効化`}
        onChange={() => void toggleWithCheck(node)}
      />
    </div>
  )
}

function ItemSheet({ path, onClose }: { path: string | null; onClose: () => void }) {
  const node = useInstance((s) => (path ? s.nodes[path] : undefined))
  const mod = useInstance((s) => (path ? s.modMeta[path] : undefined))
  const update = useInstance((s) => (path ? s.updates[path] : undefined))
  // zustand v5 ではセレクタが毎回新しい配列を返すと無限再描画になるため、絞り込みは useMemo 側で行う
  const allDiags = useInstance((s) => s.diagnostics)
  const diags = useMemo(() => allDiags.filter((d) => d.path === path), [allDiags, path])
  const session = useInstance((s) => s.session)
  const openDetail = useUi((s) => s.openDetail)
  const toast = useUi((s) => s.toast)
  if (!node || !session)
    return (
      <BottomSheet open={false} onClose={onClose}>
        {null}
      </BottomSheet>
    )
  const b = node.modrinth
  const deps = mod ? Object.entries(mod.depends) : []
  return (
    <BottomSheet
      open={!!path}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="text"
            icon="delete"
            className="text-error"
            onClick={async () => (await removeWithCheck(node)) && onClose()}
          >
            削除
          </Button>
          <Button
            variant="tonal"
            icon={node.isDisabledMod ? "visibility" : "visibility_off"}
            onClick={() => void toggleWithCheck(node)}
          >
            {node.isDisabledMod ? "有効化" : "無効化"}
          </Button>
          {update && (
            <Button
              icon="system_update_alt"
              onClick={() => {
                useDryRun
                  .getState()
                  .start(session.planUpdates([node.path]), `更新: ${displayTitle(node, mod?.name)}`)
                onClose()
              }}
            >
              更新
            </Button>
          )}
        </>
      }
    >
      <div className="flex items-center gap-4 px-2">
        <ContentIcon node={node} size={64} />
        <div className="min-w-0 flex-1">
          <p className="type-title-lg emphasized">{displayTitle(node, mod?.name)}</p>
          <p className="break-all font-mono text-xs text-on-surface-variant">{node.path}</p>
        </div>
      </div>
      {(mod?.description || b) && (
        <p className="mt-3 px-2 type-body text-on-surface-variant">{mod?.description}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-1.5 px-2">
        <Badge>{node.kind === "directory" ? "フォルダ" : formatBytes(node.fingerprint.size)}</Badge>
        {mod && <Badge tone="primary">id: {mod.id}</Badge>}
        {(b?.versionNumber ?? mod?.version) && <Badge>v{b?.versionNumber ?? mod?.version}</Badge>}
        {b && (
          <Badge tone={b.versionType === "release" ? "success" : "warning"}>{b.versionType}</Badge>
        )}
        {b?.datePublished && <Badge>{formatDate(b.datePublished)}</Badge>}
        {node.overrideScope && <Badge tone="info">{node.overrideScope}</Badge>}
        {node.mrpackMeta?.env && (
          <Badge>
            client: {node.mrpackMeta.env.client ?? "—"} / server:{" "}
            {node.mrpackMeta.env.server ?? "—"}
          </Badge>
        )}
      </div>
      {diags.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {diags.map((d) => (
            <li
              key={d.id}
              className={cn(
                "flex gap-2 rounded-md p-2 type-body",
                d.severity === "error"
                  ? "bg-error-container text-on-error-container"
                  : d.severity === "warning"
                    ? "bg-warning-container text-on-warning-container"
                    : "bg-surface-container-high",
              )}
            >
              <Icon name={d.severity === "info" ? "info" : d.severity} size={20} filled />
              {d.message}
            </li>
          ))}
        </ul>
      )}
      {deps.length > 0 && (
        <div className="mt-3 px-2">
          <p className="type-label text-on-surface-variant">depends（fabric.mod.json）</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {deps.map(([id, preds]) => (
              <span
                key={id}
                className="rounded-sm bg-surface-container-high px-2 py-1 font-mono text-[11px]"
              >
                {id} {preds.join(" || ")}
              </span>
            ))}
          </div>
          {mod!.nested.length > 0 && (
            <p className="mt-2 type-label text-on-surface-variant">
              Jar-in-Jar: {mod!.nested.map((n) => n.id).join(", ")}
            </p>
          )}
        </div>
      )}
      <div className="mt-3 flex flex-col">
        {b && (
          <>
            <button
              type="button"
              className="flex min-h-14 items-center gap-3 rounded-lg px-2 text-left"
              onClick={() => {
                openDetail(b.projectId, b.category, node.worldId)
                onClose()
              }}
            >
              <Icon name="open_in_new" />
              <span className="flex-1 type-body-lg">Modrinth の詳細を開く</span>
              <Icon name="chevron_right" />
            </button>
            <div className="flex min-h-14 items-center gap-3 px-2">
              <Icon name="keep" filled={b.pinned} />
              <span className="flex-1">
                <span className="block type-body-lg">Pin 固定（自動更新から除外）</span>
                <span className="block type-label text-on-surface-variant">
                  一括アップデート・更新確認の対象外にします
                </span>
              </span>
              <Switch
                checked={b.pinned}
                label="Pin 固定"
                onChange={(v) => void guard(() => session.setPinned(node.path, v))}
              />
            </div>
          </>
        )}
        {node.fingerprint.sha512 && (
          <button
            type="button"
            className="flex min-h-14 items-center gap-3 rounded-lg px-2 text-left"
            onClick={async () =>
              toast(
                (await copyText(
                  `sha1: ${node.fingerprint.sha1}\nsha512: ${node.fingerprint.sha512}`,
                ))
                  ? "ハッシュをコピーしました"
                  : "コピーできませんでした",
              )
            }
          >
            <Icon name="content_copy" />
            <span className="min-w-0 flex-1">
              <span className="block type-body-lg">SHA-1 / SHA-512 をコピー</span>
              <span className="block truncate font-mono text-[11px] text-on-surface-variant">
                {node.fingerprint.sha1}
              </span>
            </span>
          </button>
        )}
      </div>
    </BottomSheet>
  )
}

type Filter = "all" | "updates" | "unknown" | "disabled" | "issues"

function ContentList() {
  const session = useInstance((s) => s.session)!
  const nodes = useInstance((s) => s.nodes)
  const updates = useInstance((s) => s.updates)
  const diagnostics = useInstance((s) => s.diagnostics)
  const modMeta = useInstance((s) => s.modMeta)
  const mcMismatch = useInstance((s) => s.mcMismatch)
  const openSub = useUi((s) => s.openSub)
  const setTab = useUi((s) => s.setTab)
  const setSearchTarget = useUi((s) => s.setSearchTarget)
  const toast = useUi((s) => s.toast)
  const [cat, setCat] = useState<ContentCategory>("mods")
  const [filter, setFilter] = useState<Filter>("all")
  const [q, setQ] = useState("")
  const [open, setOpen] = useState<string | null>(null)
  const parentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    session.boost("meta") // タブを開いたら解析ジョブを先頭へ昇格（Priority Boost）
  }, [session])

  const all = useMemo(() => Object.values(nodes).filter((n) => !n.worldId), [nodes])
  const errorPaths = useMemo(
    () => new Set(diagnostics.filter((d) => d.severity === "error" && d.path).map((d) => d.path!)),
    [diagnostics],
  )
  const inCat = useMemo(() => all.filter((n) => n.category === cat), [all, cat])
  const items = useMemo(() => {
    const kw = q.trim().toLowerCase()
    return inCat
      .filter((n) =>
        filter === "updates"
          ? !!updates[n.path]
          : filter === "unknown"
            ? n.unknownState === "pending"
            : filter === "disabled"
              ? n.isDisabledMod
              : filter === "issues"
                ? errorPaths.has(n.path)
                : true,
      )
      .filter(
        (n) =>
          !kw ||
          displayTitle(n, modMeta[n.path]?.name).toLowerCase().includes(kw) ||
          n.name.toLowerCase().includes(kw),
      )
      .sort((a, b) =>
        displayTitle(a, modMeta[a.path]?.name).localeCompare(
          displayTitle(b, modMeta[b.path]?.name),
        ),
      )
  }, [inCat, filter, q, updates, errorPaths, modMeta])

  const virt = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 92,
    overscan: 6,
    getItemKey: (i) => items[i].path,
  })
  const nUpdates = Object.keys(updates).length
  const nUnknown = all.filter((n) => n.unknownState === "pending").length

  const addLocal = async () => {
    const files = await pickFiles(ACCEPT[cat], true)
    if (!files.length) return
    const r = await guard(() => session.importLocalFiles(files, cat))
    if (!r) return
    toast(
      `${r.added.length} 件を取り込みました（Modrinth 特定 ${r.identified.length} / Unknown ${r.unknown.length}）`,
      "success",
    )
    if (r.missing.length) useDryRun.getState().start(r.missing, "不足している必須依存の導入")
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-3">
        <Segmented
          compact
          value={cat}
          onChange={(v) => {
            setCat(v)
            setFilter("all")
          }}
          options={CATEGORIES.map((c) => ({
            value: c,
            label: CATEGORY_SHORT[c],
            icon: CAT_ICON[c],
            badge: all.filter((n) => n.category === c).length,
          }))}
        />
      </div>
      <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-3">
        {nUpdates > 0 && (
          <Chip
            tone="primary"
            icon="system_update_alt"
            label={`一括更新 ${nUpdates}`}
            onClick={() =>
              useDryRun
                .getState()
                .start(session.planUpdates(), `一括アップデート（${nUpdates} 件）`)
            }
          />
        )}
        <Chip icon="hub" label="互換マトリクス" onClick={() => openSub("content", "compat")} />
        <Chip
          icon="help"
          label={`Unknown 整理${nUnknown ? ` ${nUnknown}` : ""}`}
          tone={nUnknown ? "primary" : "default"}
          onClick={() => openSub("content", "unknown")}
        />
        <Chip
          icon="publish"
          label={`${MC_VERSION} 移行${mcMismatch ? ` ${mcMismatch}` : ""}`}
          tone={mcMismatch ? "primary" : "default"}
          onClick={() => openSub("content", "migrate")}
        />
        <Chip icon="package_2" label=".mrpack 出力" onClick={() => openSub("content", "mrpack")} />
        <Chip
          icon="refresh"
          label="更新を確認"
          onClick={() =>
            void guard(async () => {
              await session.identify()
              const n = await session.checkUpdates()
              toast(n ? `${n} 件の更新があります` : "更新はありません", "info")
            })
          }
        />
      </div>
      <div className="flex shrink-0 items-center gap-2 px-3 pb-1">
        <TextField
          className="min-w-0 flex-1"
          value={q}
          onChange={setQ}
          icon="search"
          placeholder={`${CATEGORY_LABEL[cat]} を絞り込み`}
          trailing={
            q ? <IconButton icon="close" label="クリア" onClick={() => setQ("")} /> : undefined
          }
        />
        <IconButton
          icon="upload_file"
          label="ローカルファイルを追加"
          variant="tonal"
          onClick={() => void addLocal()}
        />
        <IconButton
          icon="add"
          label="Modrinth で探す"
          variant="filled"
          onClick={() => {
            setSearchTarget({ category: cat })
            setTab("search")
          }}
        />
      </div>
      <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto px-3">
        {(
          [
            ["all", `すべて ${inCat.length}`],
            ["updates", `更新あり ${inCat.filter((n) => updates[n.path]).length}`],
            ["issues", `エラー ${inCat.filter((n) => errorPaths.has(n.path)).length}`],
            ["disabled", `無効 ${inCat.filter((n) => n.isDisabledMod).length}`],
            ["unknown", `Unknown ${inCat.filter((n) => n.unknownState === "pending").length}`],
          ] as [Filter, string][]
        ).map(([f, label]) => (
          <Chip key={f} selected={filter === f} label={label} onClick={() => setFilter(f)} />
        ))}
      </div>
      <div ref={parentRef} className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {items.length === 0 ? (
          <EmptyState
            icon={CAT_ICON[cat]}
            title={
              inCat.length
                ? "条件に一致する項目がありません"
                : `${CATEGORY_LABEL[cat]} はまだありません`
            }
            action={
              <Button
                icon="search"
                variant="tonal"
                onClick={() => {
                  setSearchTarget({ category: cat })
                  setTab("search")
                }}
              >
                Modrinth で探す
              </Button>
            }
          >
            {inCat.length
              ? "フィルターを変更してください。"
              : `${cat}/ フォルダは空です。Modrinth から追加するか、ローカルファイルを取り込めます。`}
          </EmptyState>
        ) : (
          <div style={{ height: virt.getTotalSize(), position: "relative" }}>
            {virt.getVirtualItems().map((v) => (
              <div
                key={v.key}
                data-index={v.index}
                ref={virt.measureElement}
                className="absolute left-0 top-0 w-full"
                style={{ transform: `translateY(${v.start}px)` }}
              >
                <Row
                  node={items[v.index]}
                  onOpen={() => {
                    session.boost({ path: items[v.index].path })
                    setOpen(items[v.index].path)
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>
      <ItemSheet path={open} onClose={() => setOpen(null)} />
    </div>
  )
}

export default function ContentTab() {
  const ready = useInstance((s) => !!s.session)
  const sub = useUi((s) => s.sub.content)
  const closeSub = useUi((s) => s.closeSub)
  const close = () => closeSub("content")
  if (!ready) return <NeedInstance />
  const screen = (id: string, title: string, C: React.ComponentType) => (
    <SubScreen open={sub === id} onClose={close} title={title}>
      <Suspense fallback={<Centered />}>
        <C />
      </Suspense>
    </SubScreen>
  )
  return (
    <>
      <ContentList />
      {screen("compat", "互換マトリクス", CompatScreen)}
      {screen("unknown", "Unknown 整理", UnknownScreen)}
      {screen("migrate", `${MC_VERSION} 移行ウィザード`, MigrationScreen)}
      {screen("mrpack", ".mrpack 出力", MrpackExportScreen)}
    </>
  )
}
