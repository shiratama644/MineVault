import { NeedInstance } from "@shared/components/common"
import { clearApiCache, estimateStorage, POOL_SIZE, requestPersistence } from "@shared/core/system"
import { formatBytes } from "@shared/lib/format"
import { cn } from "@shared/lib/utils"
import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import { type SchemeVariant, SEED_PRESETS } from "@shared/theme/color"
import { MC_VERSION, type VersionType } from "@shared/types"
import { Button } from "@shared/ui/Button"
import { Card } from "@shared/ui/Card"
import { Chip } from "@shared/ui/Chip"
import { enableIconFont, Icon, setIconMode } from "@shared/ui/Icon"
import { Centered, SectionTitle } from "@shared/ui/Section"
import { Segmented } from "@shared/ui/Segmented"
import { Select } from "@shared/ui/Select"
import { Switch } from "@shared/ui/Switch"
import { lazy, Suspense, useEffect, useState } from "react"

const OptionsEditor = lazy(() => import("@features/settings/components/OptionsEditor"))
const ConfigEditor = lazy(() => import("@features/settings/components/ConfigEditor"))

type Pane = "options" | "config" | "app"
const VARIANTS: { value: SchemeVariant; label: string }[] = [
  { value: "tonalSpot", label: "Tonal Spot（標準）" },
  { value: "expressive", label: "Expressive" },
  { value: "vibrant", label: "Vibrant" },
  { value: "fidelity", label: "Fidelity" },
]

function AppSettings() {
  const theme = useUi((s) => s.theme)
  const setTheme = useUi((s) => s.setTheme)
  const iconFont = useUi((s) => s.iconFont)
  const installPrompt = useUi((s) => s.installPrompt)
  const toast = useUi((s) => s.toast)
  const session = useInstance((s) => s.session)
  const record = useInstance((s) => s.record)
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null)
  const [types, setTypes] = useState<VersionType[]>(
    session?.allowedTypes ?? ["release", "beta", "alpha"],
  )
  useEffect(() => {
    void estimateStorage().then(setEst)
  }, [])
  const toggleType = (t: VersionType) => {
    const next = types.includes(t) ? types.filter((x) => x !== t) : [...types, t]
    if (!next.length) return
    setTypes(next)
    if (session) session.allowedTypes = next
  }

  return (
    <div className="h-full overflow-y-auto px-4 pb-8">
      <SectionTitle>テーマ（Dynamic Color）</SectionTitle>
      <Card className="p-4">
        <Segmented
          value={theme.mode}
          onChange={(mode) => setTheme({ mode })}
          options={[
            { value: "dark", label: "ダーク", icon: "dark_mode" },
            { value: "light", label: "ライト", icon: "light_mode" },
            { value: "system", label: "端末に従う", icon: "devices" },
          ]}
        />
        <p className="mt-4 type-label text-on-surface-variant">
          シードカラー{theme.source === "world" ? "（ワールドアイコン由来）" : ""}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {SEED_PRESETS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`シードカラー ${c}`}
              aria-pressed={theme.seed === c}
              onClick={() => setTheme({ seed: c, source: "default" })}
              className="grid h-12 w-12 place-items-center"
            >
              <span
                className={cn(
                  "grid h-9 w-9 place-items-center transition-[border-radius] duration-200",
                  theme.seed === c
                    ? "rounded-md outline-2 outline-offset-2 outline-primary"
                    : "rounded-full",
                )}
                style={{ background: c }}
              >
                {theme.seed === c && (
                  <Icon
                    name="check"
                    size={18}
                    className="text-on-surface"
                    style={{ color: "white" }}
                  />
                )}
              </span>
            </button>
          ))}
          <label
            className="relative grid h-12 w-12 cursor-pointer place-items-center"
            aria-label="カスタムカラー"
          >
            <span className="grid h-9 w-9 place-items-center rounded-full border border-outline text-on-surface-variant">
              <Icon name="palette" size={20} />
            </span>
            <input
              type="color"
              value={theme.seed}
              onChange={(e) => setTheme({ seed: e.target.value, source: "custom" })}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
        </div>
        <Select
          className="mt-3"
          label="スキーム"
          value={theme.variant}
          onChange={(v) => setTheme({ variant: v as SchemeVariant })}
          options={VARIANTS}
        />
        <p className="mt-2 type-label text-on-surface-variant">
          ワールド詳細の「テーマに適用」で icon.png からシードカラーを抽出できます。
        </p>
      </Card>

      <SectionTitle>表示</SectionTitle>
      <Card className="px-4 py-1">
        <div className="flex min-h-14 items-center gap-3">
          <span className="flex-1">
            <span className="block type-body-lg">アイコンを可変フォントで描画</span>
            <span className="block type-label text-on-surface-variant">
              Material Symbols Rounded（FILL / wght / opsz 軸）を CDN から読み込みます。オフ時は同梱
              SVG を使用
            </span>
          </span>
          <Switch
            checked={iconFont}
            label="アイコンフォント"
            onChange={async (v) => {
              if (!v) {
                setIconMode("svg")
                useUi.setState({ iconFont: false })
                return
              }
              const ok = await enableIconFont()
              useUi.setState({ iconFont: ok })
              if (!ok) toast("アイコンフォントを読み込めませんでした（オフライン？）", "warning")
            }}
          />
        </div>
      </Card>

      <SectionTitle>Modrinth</SectionTitle>
      <Card className="p-4">
        <p className="type-body-lg">導入・更新の対象にするリリース種別</p>
        <div className="flex flex-wrap gap-x-2">
          {(["release", "beta", "alpha"] as VersionType[]).map((t) => (
            <Chip key={t} selected={types.includes(t)} label={t} onClick={() => toggleType(t)} />
          ))}
        </div>
        <Button
          className="mt-2"
          variant="outlined"
          icon="clear_all"
          onClick={() => void guard(() => clearApiCache(), "API キャッシュを削除しました")}
        >
          API キャッシュを削除
        </Button>
      </Card>

      {record && session && (
        <>
          <SectionTitle>依存関係チェック</SectionTitle>
          <Card className="p-4">
            <Select
              label="Java バージョン（仮想提供物 java）"
              value={String(record.javaVersion)}
              onChange={(v) =>
                void guard(() => session.setJava(Number(v)), "Java バージョンを更新しました")
              }
              options={[17, 21, 22, 23, 24, 25].map((n) => ({
                value: String(n),
                label: `Java ${n}${n === 21 ? "（既定）" : ""}`,
              }))}
            />
            <p className="mt-2 type-label text-on-surface-variant">
              minecraft: {MC_VERSION} / fabricloader: {record.loaderVersion ?? "自動算出"}{" "}
              と合わせて depends 条件の評価に使用します。
            </p>
          </Card>
        </>
      )}

      <SectionTitle>アプリ</SectionTitle>
      <Card className="p-4">
        {installPrompt && (
          <Button className="mb-3" icon="download" onClick={() => void installPrompt.prompt()}>
            ホーム画面にインストール
          </Button>
        )}
        <p className="type-body text-on-surface-variant">
          保存領域:{" "}
          {est && est.quota
            ? `${formatBytes(est.usage)} / ${formatBytes(est.quota)}`
            : "取得できません"}{" "}
          · Worker プール ×{POOL_SIZE}
        </p>
        <Button
          className="mt-2"
          variant="outlined"
          icon="lock"
          onClick={async () =>
            toast(
              (await requestPersistence())
                ? "保存領域を永続化しました"
                : "永続化は許可されませんでした（ホーム画面への追加で許可されやすくなります）",
            )
          }
        >
          保存領域の永続化を要求
        </Button>
        <p className="mt-3 type-label text-on-surface-variant">
          MineVault — Minecraft Java Edition {MC_VERSION} / Fabric
          専用。すべての処理は端末内で完結し、外部通信は Modrinth API・Fabric Meta API・フォント CDN
          のみです。本アプリは Mojang / Microsoft / Modrinth の公式製品ではありません。
        </p>
      </Card>
    </div>
  )
}

export default function SettingsTab() {
  const ready = useInstance((s) => !!s.session)
  const [pane, setPane] = useState<Pane>("options")
  const effective: Pane = ready ? pane : "app"
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-3 pb-2">
        <Segmented
          value={effective}
          onChange={setPane}
          options={[
            { value: "options", label: "options.txt", icon: "tune" },
            { value: "config", label: "config/", icon: "folder_open" },
            { value: "app", label: "アプリ", icon: "palette" },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        {effective === "app" ? (
          <AppSettings />
        ) : !ready ? (
          <NeedInstance />
        ) : (
          <Suspense fallback={<Centered />}>
            {effective === "options" ? (
              <div className="h-full overflow-y-auto">
                <OptionsEditor />
              </div>
            ) : (
              <div className="flex h-full flex-col">
                <ConfigEditor />
              </div>
            )}
          </Suspense>
        )}
      </div>
    </div>
  )
}
