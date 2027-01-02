import { displayTitle, removeWithCheck } from "@features/content"
import { NeedInstance } from "@shared/components/gates"
import { ContentIcon, LocalImage } from "@shared/components/media"
import {
  backupWorld,
  listWorlds,
  readImage,
  restoreWorld,
  saveBackupInInstance,
  scanWorldDatapacks,
} from "@shared/core/services"
import { pickFiles } from "@shared/lib/files"
import {
  DIFFICULTIES,
  downloadBlob,
  formatBytes,
  formatDateTime,
  formatRelative,
  GAME_TYPES,
} from "@shared/lib/format"
import { useDryRun } from "@shared/stores/dryrun"
import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import { seedFromImage } from "@shared/theme/color"
import type { WorldSummary } from "@shared/types"
import { Badge } from "@shared/ui/Badge"
import { Button } from "@shared/ui/Button"
import { Card } from "@shared/ui/Card"
import { Banner, EmptyState } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { Centered, SectionTitle } from "@shared/ui/Section"
import { SubScreen } from "@shared/ui/SubScreen"
import { Switch } from "@shared/ui/Switch"
import { lazy, Suspense, useCallback, useEffect, useState } from "react"

const ServersScreen = lazy(() => import("@features/worlds/components/ServersScreen"))

function WorldDetail({ world, onChanged }: { world: WorldSummary; onChanged: () => void }) {
  const session = useInstance((s) => s.session)!
  const nodes = useInstance((s) => s.nodes)
  const updates = useInstance((s) => s.updates)
  const packMeta = useInstance((s) => s.packMeta)
  const ui = useUi.getState()
  const packs = Object.values(nodes)
    .filter((n) => n.worldId === world.id)
    .sort((a, b) => a.name.localeCompare(b.name))

  useEffect(() => {
    void guard(() => scanWorldDatapacks(session, world.id)) // データパックはワールド詳細を開いた時点で初めて走査する
  }, [session, world.id])

  const backup = async (toInstance: boolean) => {
    const st = useInstance.getState()
    await guard(async () => {
      st.setBusy(`「${world.name}」をバックアップ中`)
      try {
        const blob = await backupWorld(session, world.id, (p) =>
          st.setBusy(`「${world.name}」をバックアップ中`, p),
        )
        if (toInstance)
          ui.toast(
            `${await saveBackupInInstance(session, world.id, blob)} に保存しました（${formatBytes(blob.size)}）`,
            "success",
          )
        else downloadBlob(blob, `${world.id}-${new Date().toISOString().slice(0, 10)}.zip`)
      } finally {
        st.setBusy(null)
      }
    })
  }

  const rows: [string, string][] = [
    ["フォルダ", `saves/${world.id}`],
    [
      "ゲームモード",
      `${GAME_TYPES[world.gameType] ?? world.gameType}${world.hardcore ? "（ハードコア）" : ""}`,
    ],
    [
      "難易度",
      world.difficulty !== undefined
        ? (DIFFICULTIES[world.difficulty] ?? String(world.difficulty))
        : "—",
    ],
    ["最終プレイ", formatDateTime(world.lastPlayed)],
    [
      "バージョン",
      `${world.versionName ?? "—"}${world.dataVersion ? `（DataVersion ${world.dataVersion}）` : ""}`,
    ],
    ["チート", world.allowCommands === undefined ? "—" : world.allowCommands ? "許可" : "不可"],
    ["シード値", world.seed ?? "—"],
  ]

  return (
    <div className="px-4 pb-8">
      <div className="flex items-center gap-4 py-3">
        <LocalImage
          load={() =>
            world.hasIcon ? readImage(session, `${world.path}/icon.png`) : Promise.resolve(null)
          }
          cacheKey={`${world.path}/icon`}
          alt=""
          className="aspect-square h-24 w-24 shrink-0 rounded-xl"
          fallbackIcon="public"
        />
        <div className="min-w-0 flex-1">
          <p className="type-headline emphasized">{world.name}</p>
          {world.error && (
            <Badge tone="error" icon="error">
              {world.error}
            </Badge>
          )}
        </div>
      </div>
      <Card className="divide-y divide-outline-variant px-4">
        {rows.map(([k, v]) => (
          <div key={k} className="flex min-h-12 items-center justify-between gap-4 py-1.5">
            <span className="shrink-0 type-body text-on-surface-variant">{k}</span>
            <span className="break-all text-right type-body-lg">{v}</span>
          </div>
        ))}
      </Card>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button icon="download" onClick={() => void backup(false)}>
          ZIP バックアップ
        </Button>
        <Button variant="tonal" icon="archive" onClick={() => void backup(true)}>
          backups/ に保存
        </Button>
        {world.hasIcon && (
          <Button
            variant="outlined"
            icon="palette"
            onClick={() =>
              void guard(async () => {
                const blob = await readImage(session, `${world.path}/icon.png`)
                if (blob)
                  useUi.getState().setTheme({ seed: await seedFromImage(blob), source: "world" })
              }, "ワールドアイコンからテーマカラーを生成しました")
            }
          >
            テーマに適用
          </Button>
        )}
        <Button
          variant="text"
          icon="delete"
          className="text-error"
          onClick={async () => {
            if (
              !(await ui.ask({
                title: `ワールド「${world.name}」を削除しますか？`,
                message:
                  "saves/ からフォルダごと削除します。事前に ZIP バックアップの作成を推奨します。",
                confirmLabel: "削除",
                danger: true,
              }))
            )
              return
            const ev = await guard(() =>
              useInstance.getState().run({
                type: "DELETE_FILE",
                path: world.path,
                label: `ワールド削除: ${world.name}`,
              }),
            )
            if (ev) {
              ui.closeSub("worlds")
              onChanged()
            }
          }}
        >
          削除
        </Button>
      </div>

      <SectionTitle
        action={
          <span className="flex gap-1">
            <Button
              size="sm"
              variant="text"
              icon="upload_file"
              onClick={async () => {
                const files = await pickFiles(".zip,.jar", true)
                if (files.length)
                  await guard(
                    () => session.importLocalFiles(files, "datapacks", world.id),
                    "データパックを追加しました",
                  )
              }}
            >
              ファイル
            </Button>
            <Button
              size="sm"
              variant="tonal"
              icon="search"
              onClick={() => {
                ui.setSearchTarget({
                  category: "datapacks",
                  worldId: world.id,
                  worldName: world.name,
                })
                ui.setTab("search")
              }}
            >
              Modrinth
            </Button>
          </span>
        }
      >
        データパック（{packs.length}）
      </SectionTitle>
      {packs.length === 0 ? (
        <p className="px-1 type-body text-on-surface-variant">
          saves/{world.id}/datapacks/ は空です。
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {packs.map((n) => (
            <Card key={n.path} className="flex items-center gap-3 p-2 pl-3">
              <ContentIcon node={n} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate type-title">{displayTitle(n)}</p>
                <p className="truncate type-label text-on-surface-variant">
                  {n.modrinth?.versionNumber ?? packMeta[n.path]?.description ?? n.name}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {n.isDisabledMod && <Badge>無効化中</Badge>}
                  {n.unknownState === "pending" && <Badge tone="warning">Unknown</Badge>}
                  {updates[n.path] && (
                    <button
                      type="button"
                      className="-my-3 inline-flex min-h-12 items-center"
                      onClick={() =>
                        useDryRun
                          .getState()
                          .start(session.planUpdates([n.path]), `更新: ${displayTitle(n)}`)
                      }
                    >
                      <Badge tone="info" icon="system_update_alt">
                        更新 {updates[n.path].versionNumber}
                      </Badge>
                    </button>
                  )}
                </div>
              </div>
              <Switch
                checked={!n.isDisabledMod}
                label={`${n.name} を有効化`}
                onChange={() => void guard(() => session.toggle(n.path))}
              />
              <button
                type="button"
                aria-label="削除"
                className="grid h-12 w-12 place-items-center text-on-surface-variant"
                onClick={() => void removeWithCheck(n)}
              >
                <Icon name="delete" />
              </button>
            </Card>
          ))}
        </div>
      )}
      {world.enabledPacks.length > 0 && (
        <p className="mt-3 px-1 type-label text-on-surface-variant">
          level.dat の有効パック: {world.enabledPacks.join(", ")}
        </p>
      )}
    </div>
  )
}

export default function WorldsTab() {
  const session = useInstance((s) => s.session)
  const nEvents = useInstance((s) => s.events.length)
  const sub = useUi((s) => s.sub.worlds)
  const openSub = useUi((s) => s.openSub)
  const closeSub = useUi((s) => s.closeSub)
  const [worlds, setWorlds] = useState<WorldSummary[] | null>(null)

  const reload = useCallback(async () => {
    if (session) setWorlds((await guard(() => listWorlds(session))) ?? [])
  }, [session])
  useEffect(() => {
    setWorlds(null)
  }, [session])
  useEffect(() => {
    void reload()
  }, [reload, nEvents])

  if (!session) return <NeedInstance />
  const worldId = sub?.startsWith("world:") ? sub.slice(6) : null
  const current = worlds?.find((w) => w.id === worldId)

  const restore = async () => {
    const [file] = await pickFiles(".zip,application/zip")
    if (!file) return
    const st = useInstance.getState()
    await guard(async () => {
      st.setBusy("ワールドを復元しています")
      try {
        const name = await restoreWorld(session, file, file.name, (done, total) =>
          st.setBusy("ワールドを復元しています", { done, total }),
        )
        useUi.getState().toast(`saves/${name} に復元しました`, "success")
      } finally {
        st.setBusy(null)
      }
    })
  }

  return (
    <>
      <div className="h-full overflow-y-auto px-4 pb-6">
        <div className="flex flex-wrap gap-2 pb-3">
          <Button variant="tonal" icon="dns" onClick={() => openSub("worlds", "servers")}>
            サーバーリスト（servers.dat）
          </Button>
          <Button variant="outlined" icon="unarchive" onClick={() => void restore()}>
            ZIP から復元
          </Button>
        </div>
        {!worlds ? (
          <Centered />
        ) : worlds.length === 0 ? (
          <EmptyState icon="public" title="ワールドがありません">
            saves/ にセーブデータが見つかりません。バックアップ ZIP から復元できます。
          </EmptyState>
        ) : (
          <div className="flex flex-col gap-2">
            {worlds.map((w) => (
              <Card
                key={w.id}
                onClick={() => openSub("worlds", `world:${w.id}`)}
                className="cv-auto flex items-center gap-4 p-3"
              >
                <LocalImage
                  load={() =>
                    w.hasIcon ? readImage(session, `${w.path}/icon.png`) : Promise.resolve(null)
                  }
                  cacheKey={`${w.path}/icon`}
                  alt=""
                  className="aspect-square h-16 w-16 shrink-0 rounded-lg"
                  fallbackIcon="public"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate type-title emphasized">{w.name}</p>
                  <p className="truncate type-label text-on-surface-variant">
                    {w.id} · {w.lastPlayed ? formatRelative(w.lastPlayed) : "—"}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {w.error ? (
                      <Badge tone="error">解析エラー</Badge>
                    ) : (
                      <Badge tone="primary">{GAME_TYPES[w.gameType] ?? "モード不明"}</Badge>
                    )}
                    {w.hardcore && <Badge tone="error">ハードコア</Badge>}
                    {w.versionName && <Badge>{w.versionName}</Badge>}
                  </div>
                </div>
                <Icon name="chevron_right" className="text-on-surface-variant" />
              </Card>
            ))}
          </div>
        )}
      </div>
      <SubScreen
        open={!!worldId}
        onClose={() => closeSub("worlds")}
        title={current?.name ?? "ワールド"}
        subtitle="ワールド詳細・データパック"
      >
        {current ? (
          <WorldDetail world={current} onChanged={() => void reload()} />
        ) : worlds ? (
          <Banner tone="warning" className="m-4">
            ワールドが見つかりません。
          </Banner>
        ) : (
          <Centered />
        )}
      </SubScreen>
      <SubScreen
        open={sub === "servers"}
        onClose={() => closeSub("worlds")}
        title="サーバーリスト"
        subtitle="servers.dat"
      >
        <Suspense fallback={<Centered />}>
          <ServersScreen />
        </Suspense>
      </SubScreen>
    </>
  )
}
