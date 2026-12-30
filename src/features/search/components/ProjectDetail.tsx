import { removeWithCheck, toggleWithCheck } from "@features/content/components/ContentTab"
import { RemoteIcon } from "@shared/components/common"
import { type MrProject, type MrVersion, modrinth, pickFile } from "@shared/core/modrinth/api"
import { formatBytes, formatCount, formatDate } from "@shared/lib/format"
import { cn } from "@shared/lib/utils"
import { useDryRun } from "@shared/stores/dryrun"
import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import { CATEGORY_LABEL, MC_VERSION, type VersionType } from "@shared/types"
import { Badge } from "@shared/ui/Badge"
import { Button, IconButton } from "@shared/ui/Button"
import { Chip } from "@shared/ui/Chip"
import { Banner, Skeleton } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { Centered } from "@shared/ui/Section"
import { SubScreen } from "@shared/ui/SubScreen"
import { Tabs } from "@shared/ui/Tabs"
import { lazy, Suspense, useEffect, useMemo, useState } from "react"

const Markdown = lazy(() => import("@features/search/components/Markdown"))
type Tab = "about" | "gallery" | "versions"
const TYPE_TONE: Record<VersionType, "success" | "warning" | "error"> = {
  release: "success",
  beta: "warning",
  alpha: "error",
}

function Versions({
  project,
  onInstall,
}: {
  project: MrProject
  onInstall: (v: MrVersion) => void
}) {
  const category = useUi((s) => s.detail?.category ?? "mods")
  const [versions, setVersions] = useState<MrVersion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [types, setTypes] = useState<VersionType[]>(["release", "beta", "alpha"])
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)

  useEffect(() => {
    // タブを開いた時点で初めて取得する（Lazy Fetch）
    const ac = new AbortController()
    setVersions(null)
    setError(null)
    modrinth
      .getProjectVersions(project.id, category, { anyGameVersion: all, signal: ac.signal })
      .then(setVersions)
      .catch((e: Error) => e.name !== "AbortError" && setError(e.message))
    return () => ac.abort()
  }, [project.id, category, all])

  if (error)
    return (
      <Banner tone="error" className="m-4" title="バージョン一覧を取得できません">
        {error}
      </Banner>
    )
  if (!versions)
    return (
      <div className="flex flex-col gap-2 p-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20" />
        ))}
      </div>
    )
  const list = versions.filter((v) => types.includes(v.version_type))
  return (
    <div className="px-4 pb-6">
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        {(["release", "beta", "alpha"] as VersionType[]).map((t) => (
          <Chip
            key={t}
            selected={types.includes(t)}
            label={`${t} ${versions.filter((v) => v.version_type === t).length}`}
            onClick={() => setTypes((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]))}
          />
        ))}
        <Chip
          selected={all}
          icon="history"
          label="全 MC バージョン"
          onClick={() => setAll((v) => !v)}
        />
      </div>
      {list.length === 0 && (
        <Banner
          tone="warning"
          className="mt-2"
          title={`Minecraft ${MC_VERSION}${category === "mods" ? " / Fabric" : ""} 対応版がありません`}
        >
          条件に一致するバージョンは公開されていません。
        </Banner>
      )}
      <ul className="mt-1 flex flex-col gap-2">
        {list.map((v) => {
          const f = pickFile(v)
          const ok =
            v.game_versions.includes(MC_VERSION) &&
            (category !== "mods" || v.loaders.includes("fabric"))
          const expanded = open === v.id
          return (
            <li key={v.id} className="cv-auto rounded-lg bg-surface-container">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : v.id)}
                className="flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate type-title">{v.version_number}</p>
                  <p className="truncate type-label text-on-surface-variant">{v.name}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge tone={TYPE_TONE[v.version_type]}>{v.version_type}</Badge>
                    <Badge>{formatDate(v.date_published)}</Badge>
                    {f && <Badge>{formatBytes(f.size)}</Badge>}
                    {!ok && (
                      <Badge tone="warning" icon="warning">
                        {MC_VERSION} 非対応
                      </Badge>
                    )}
                    {v.dependencies.length > 0 && (
                      <Badge icon="account_tree">依存 {v.dependencies.length}</Badge>
                    )}
                  </div>
                </div>
                <Icon
                  name={expanded ? "keyboard_arrow_up" : "keyboard_arrow_down"}
                  className="text-on-surface-variant"
                />
              </button>
              {expanded && (
                <div className="border-t border-outline-variant px-3 py-3">
                  <p className="type-label text-on-surface-variant">
                    対応: {v.loaders.join(", ")} · MC {v.game_versions.slice(-6).join(", ")}
                  </p>
                  {v.dependencies.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {v.dependencies.map((d, i) => (
                        <Badge
                          key={i}
                          tone={
                            d.dependency_type === "required"
                              ? "primary"
                              : d.dependency_type === "incompatible"
                                ? "error"
                                : "neutral"
                          }
                        >
                          {d.dependency_type}: {d.project_id ?? d.file_name ?? d.version_id}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {v.changelog ? (
                    <div className="mt-3 max-h-80 overflow-y-auto rounded-md bg-surface-container-low p-3">
                      <Suspense fallback={<Skeleton className="h-16" />}>
                        <Markdown source={v.changelog} />
                      </Suspense>
                    </div>
                  ) : (
                    <p className="mt-2 type-body text-on-surface-variant">
                      更新履歴は記載されていません。
                    </p>
                  )}
                  <Button
                    className="mt-3"
                    variant="tonal"
                    icon="download"
                    disabled={!f}
                    onClick={() => onInstall(v)}
                  >
                    このバージョンを導入
                  </Button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** プロジェクト詳細モーダル（Full-screen Dialog）。body / gallery / versions は開くまで取得しない */
export default function ProjectDetail() {
  const detail = useUi((s) => s.detail)
  const close = useUi((s) => s.closeDetail)
  const openLightbox = useUi((s) => s.openLightbox)
  const toast = useUi((s) => s.toast)
  const session = useInstance((s) => s.session)
  const nodes = useInstance((s) => s.nodes)
  const updates = useInstance((s) => s.updates)
  const [project, setProject] = useState<MrProject | null>(null)
  const [authors, setAuthors] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>("about")

  useEffect(() => {
    if (!detail) return
    const ac = new AbortController()
    setProject(null)
    setError(null)
    setAuthors([])
    setTab("about")
    modrinth
      .getProject(detail.idOrSlug, ac.signal)
      .then((p) => {
        setProject(p)
        modrinth.getAuthors(p.id, ac.signal).then(setAuthors, () => undefined)
      })
      .catch((e: Error) => e.name !== "AbortError" && setError(e.message))
    return () => ac.abort()
  }, [detail])

  const installed = useMemo(
    () =>
      project && detail
        ? Object.values(nodes).find(
            (n) =>
              n.modrinth?.projectId === project.id &&
              (detail.category !== "datapacks" || n.worldId === detail.worldId),
          )
        : undefined,
    [nodes, project, detail],
  )
  const gallery = useMemo(
    () =>
      [...(project?.gallery ?? [])].sort(
        (a, b) => Number(b.featured) - Number(a.featured) || a.ordering - b.ordering,
      ),
    [project],
  )
  if (!detail) return null
  const update = installed ? updates[installed.path] : undefined

  const dryRun = (versionId?: string) => {
    if (!session) {
      toast("導入するにはインスタンスを開いてください", "warning")
      return
    }
    if (!project) return
    useDryRun.getState().start(
      [
        {
          projectId: project.id,
          versionId,
          category: detail.category,
          worldId: detail.worldId,
          replacePath: installed?.path,
        },
      ],
      `${installed ? "更新" : "追加"}: ${project.title}`,
    )
  }
  const links: [string, string, string | null | undefined][] = [
    ["code", "source", project?.source_url],
    ["menu_book", "wiki", project?.wiki_url],
    ["bug_report", "issues", project?.issues_url],
    ["forum", "discord", project?.discord_url],
  ]

  return (
    <SubScreen
      open
      onClose={close}
      from="bottom"
      z={50}
      title={project?.title ?? "読み込み中…"}
      subtitle={`${CATEGORY_LABEL[detail.category]}${authors.length ? ` · ${authors.slice(0, 2).join(", ")}` : ""}`}
      scroll={false}
      actions={
        project ? (
          <IconButton
            icon="open_in_new"
            label="Modrinth で開く"
            onClick={() =>
              window.open(
                `https://modrinth.com/project/${project.slug}`,
                "_blank",
                "noopener,noreferrer",
              )
            }
          />
        ) : undefined
      }
      footer={
        project ? (
          <div className="flex items-center gap-2">
            {installed ? (
              <>
                <IconButton
                  icon="delete"
                  label="削除"
                  variant="outlined"
                  onClick={async () => void (await removeWithCheck(installed))}
                />
                {installed.modrinth && (
                  <IconButton
                    icon="keep"
                    label="Pin 固定（自動更新から除外）"
                    variant="tonal"
                    selected={installed.modrinth.pinned}
                    onClick={() =>
                      void guard(
                        () => session!.setPinned(installed.path, !installed.modrinth!.pinned),
                        installed.modrinth!.pinned ? "Pin を解除しました" : "Pin 固定しました",
                      )
                    }
                  />
                )}
                <IconButton
                  icon={installed.isDisabledMod ? "visibility" : "visibility_off"}
                  label={installed.isDisabledMod ? "有効化" : "無効化"}
                  variant="tonal"
                  onClick={() => void toggleWithCheck(installed)}
                />
                <Button
                  className="min-w-0 flex-1"
                  variant={update ? "filled" : "tonal"}
                  icon={update ? "system_update_alt" : "account_tree"}
                  onClick={() => dryRun(update?.versionId)}
                >
                  {update ? `${update.versionNumber} へ更新` : "依存関係ドライラン"}
                </Button>
              </>
            ) : (
              <>
                <IconButton
                  icon="account_tree"
                  label="依存関係ドライラン"
                  variant="tonal"
                  onClick={() => dryRun()}
                />
                <Button className="min-w-0 flex-1" icon="download" onClick={() => dryRun()}>
                  インストール{detail.worldId ? "（このワールド）" : ""}
                </Button>
              </>
            )}
          </div>
        ) : undefined
      }
    >
      {error ? (
        <Banner tone="error" className="m-4" title="プロジェクトを取得できません">
          {error}
        </Banner>
      ) : !project ? (
        <Centered />
      ) : (
        <>
          <div className="shrink-0 px-4 pb-3 pt-3">
            <div className="flex items-start gap-4">
              <RemoteIcon url={project.icon_url} size={72} className="rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="type-body text-on-surface-variant">{project.description}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 type-label text-on-surface-variant">
                  <span className="flex items-center gap-1">
                    <Icon name="download" size={14} /> {formatCount(project.downloads)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Icon name="star" size={14} /> {formatCount(project.followers)}
                  </span>
                  {project.updated && <span>更新 {formatDate(project.updated)}</span>}
                </p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {installed && (
                <Badge tone="success" icon="check_circle">
                  導入済み {installed.modrinth?.versionNumber}
                </Badge>
              )}
              {installed?.isDisabledMod && <Badge>無効化中</Badge>}
              {update && (
                <Badge tone="info" icon="system_update_alt">
                  更新あり
                </Badge>
              )}
              {!project.game_versions.includes(MC_VERSION) && (
                <Badge tone="warning" icon="warning">
                  {MC_VERSION} 非対応
                </Badge>
              )}
              {detail.category === "mods" &&
                project.loaders.length > 0 &&
                !project.loaders.includes("fabric") && (
                  <Badge tone="error" icon="block">
                    Fabric 非対応
                  </Badge>
                )}
            </div>
          </div>
          <Tabs
            layoutId="detail-tabs"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "about", label: "概要" },
              {
                value: "gallery",
                label: `スクリーンショット${gallery.length ? ` ${gallery.length}` : ""}`,
              },
              { value: "versions", label: "バージョン" },
            ]}
          />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {tab === "about" && (
              <div className="px-4 pb-8 pt-3">
                <div className="flex flex-wrap gap-1">
                  {[...project.categories, ...project.additional_categories].map((c) => (
                    <Badge key={c} tone="primary">
                      {c}
                    </Badge>
                  ))}
                  {project.license && (
                    <Badge icon="gavel">{project.license.id.replace(/^LicenseRef-/, "")}</Badge>
                  )}
                </div>
                <div className="no-scrollbar -mx-1 mt-1 flex gap-1 overflow-x-auto">
                  {links
                    .filter((l) => l[2])
                    .map(([icon, label, url]) => (
                      <a
                        key={label}
                        href={url!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-full px-3 type-label-lg text-primary"
                      >
                        <Icon name={icon} size={18} />
                        {label}
                      </a>
                    ))}
                </div>
                <div className="mt-2">
                  <Suspense
                    fallback={
                      <div className="flex flex-col gap-2">
                        {[0, 1, 2].map((i) => (
                          <Skeleton key={i} className="h-5" />
                        ))}
                      </div>
                    }
                  >
                    <Markdown source={project.body || "_説明はありません。_"} />
                  </Suspense>
                </div>
              </div>
            )}
            {tab === "gallery" &&
              (gallery.length === 0 ? (
                <p className="p-8 text-center text-on-surface-variant">
                  スクリーンショットは登録されていません。
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                  {gallery.map((g, i) => (
                    <button
                      key={g.url}
                      type="button"
                      className={cn(
                        "cv-auto overflow-hidden rounded-lg bg-surface-container text-left",
                      )}
                      onClick={() =>
                        openLightbox(
                          gallery.map((x) => ({
                            src: x.raw_url ?? x.url,
                            title: x.title ?? undefined,
                            caption: x.description ?? undefined,
                          })),
                          i,
                        )
                      }
                    >
                      <img
                        src={g.url}
                        alt={g.title ?? ""}
                        loading="lazy"
                        decoding="async"
                        className="aspect-video w-full bg-surface-container-highest object-cover"
                      />
                      {(g.title || g.description || g.featured) && (
                        <div className="px-3 py-2">
                          <p className="flex items-center gap-2 type-title">
                            {g.title}
                            {g.featured && (
                              <Badge tone="primary" icon="star">
                                注目
                              </Badge>
                            )}
                          </p>
                          {g.description && (
                            <p className="type-body text-on-surface-variant">{g.description}</p>
                          )}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              ))}
            {tab === "versions" && <Versions project={project} onInstall={(v) => dryRun(v.id)} />}
          </div>
        </>
      )}
    </SubScreen>
  )
}
