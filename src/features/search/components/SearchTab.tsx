import { RemoteIcon } from "@shared/components/media"
import {
  categoryOfProjectType,
  ENVIRONMENTS,
  LICENSES,
  type MrCategory,
  type MrHit,
  modrinth,
  parseProjectRef,
  type SortIndex,
} from "@shared/core/modrinth/api"
import { pickFiles } from "@shared/lib/files"
import { formatCount, formatRelative } from "@shared/lib/format"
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
  PROJECT_TYPE,
  type VersionType,
} from "@shared/types"
import { Badge } from "@shared/ui/Badge"
import { BottomSheet } from "@shared/ui/BottomSheet"
import { Button, IconButton } from "@shared/ui/Button"
import { Chip } from "@shared/ui/Chip"
import { Banner, EmptyState, Skeleton } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { Segmented } from "@shared/ui/Segmented"
import { TextField } from "@shared/ui/TextField"
import { useVirtualizer } from "@tanstack/react-virtual"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

const PAGE = 20
const SORTS: { value: SortIndex; label: string }[] = [
  { value: "relevance", label: "関連度" },
  { value: "downloads", label: "DL数" },
  { value: "follows", label: "フォロー数" },
  { value: "updated", label: "更新日" },
  { value: "newest", label: "新着" },
]
const CAT_ICON: Record<ContentCategory, string> = {
  mods: "extension",
  resourcepacks: "texture",
  shaderpacks: "wand_stars",
  datapacks: "dataset",
}
const HISTORY_KEY = "mcide.search.history"

interface Filters {
  and: string[]
  or: string[]
  licenses: string[]
}
const emptyFilters: Filters = { and: [], or: [], licenses: [] }

function loadHistory(): string[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as string[]
  } catch {
    return []
  }
}

function HitCard({
  hit,
  category,
  worldId,
}: {
  hit: MrHit
  category: ContentCategory
  worldId?: string
}) {
  const installed = useInstance((s) =>
    Object.values(s.nodes).find(
      (n) =>
        n.modrinth?.projectId === hit.project_id &&
        (category !== "datapacks" || n.worldId === worldId),
    ),
  )
  const update = useInstance((s) => (installed ? s.updates[installed.path] : undefined))
  const hasSession = useInstance((s) => !!s.session)
  const openDetail = useUi((s) => s.openDetail)
  const env = ENVIRONMENTS.find((e) => e.value === hit.environment[0])
  const incompatible =
    !hit.versions.includes(MC_VERSION) ||
    (category === "mods" && !hit.categories.includes("fabric"))
  const open = () => openDetail(hit.project_id, category, worldId)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === "Enter" && open()}
      className="flex cursor-pointer gap-3 rounded-lg bg-surface-container p-3 active:bg-surface-container-high"
    >
      <RemoteIcon url={hit.icon_url} size={56} />
      <div className="min-w-0 flex-1">
        <p className="truncate type-title emphasized">{hit.title}</p>
        <p className="truncate type-label text-on-surface-variant">by {hit.author}</p>
        <p className="mt-0.5 line-clamp-2 type-body text-on-surface-variant">{hit.description}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          <span className="flex items-center gap-0.5 type-label text-on-surface-variant">
            <Icon name="download" size={14} />
            {formatCount(hit.downloads)}
          </span>
          {hit.date_modified && (
            <span className="type-label text-on-surface-variant">
              · {formatRelative(hit.date_modified)}
            </span>
          )}
          {env && (
            <Badge
              icon={
                env.value.includes("server") && !env.value.includes("client") ? "dns" : "computer"
              }
            >
              {env.short}
            </Badge>
          )}
          {installed && (
            <Badge tone="success" icon="check_circle">
              導入済み
            </Badge>
          )}
          {update && (
            <Badge tone="info" icon="system_update_alt">
              更新あり
            </Badge>
          )}
          {incompatible && (
            <Badge tone="warning" icon="warning">
              非互換の可能性
            </Badge>
          )}
        </div>
      </div>
      <IconButton
        icon={installed ? (update ? "system_update_alt" : "check") : "add"}
        label={
          installed ? (update ? `${hit.title} を更新` : "導入済み") : `${hit.title} をクイック追加`
        }
        variant={installed && !update ? "standard" : "tonal"}
        disabled={!!installed && !update}
        className="self-center"
        onClick={(e) => {
          e.stopPropagation() // カード本体のタップ（詳細表示）と分離する
          if (!hasSession) {
            useUi.getState().toast("導入するにはインスタンスを開いてください", "warning")
            return
          }
          useDryRun.getState().start(
            [
              {
                projectId: hit.project_id,
                versionId: update?.versionId,
                category,
                worldId,
                replacePath: installed?.path,
              },
            ],
            `${installed ? "更新" : "追加"}: ${hit.title}`,
          )
        }}
      />
    </div>
  )
}

function FilterSheet({
  open,
  onClose,
  category,
  filters,
  setFilters,
  types,
  setTypes,
}: {
  open: boolean
  onClose: () => void
  category: ContentCategory
  filters: Filters
  setFilters: (f: Filters) => void
  types: VersionType[]
  setTypes: (t: VersionType[]) => void
}) {
  const [tags, setTags] = useState<MrCategory[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!open || tags) return
    // カテゴリタグは GET /v2/tag/category から動的取得（idb に 24 時間キャッシュ）
    modrinth.getCategories().then(setTags, () => setError(true))
  }, [open, tags])
  const type = category === "datapacks" ? "mod" : PROJECT_TYPE[category]
  const groups = useMemo(() => {
    const m = new Map<string, MrCategory[]>()
    for (const t of tags ?? [])
      if (t.project_type === type) m.set(t.header, [...(m.get(t.header) ?? []), t])
    return [...m.entries()]
  }, [tags, type])
  const cycle = (name: string) => {
    if (filters.and.includes(name))
      setFilters({
        ...filters,
        and: filters.and.filter((x) => x !== name),
        or: [...filters.or, name],
      })
    else if (filters.or.includes(name))
      setFilters({ ...filters, or: filters.or.filter((x) => x !== name) })
    else setFilters({ ...filters, and: [...filters.and, name] })
  }
  const count =
    filters.and.length + filters.or.length + filters.licenses.length + (types.length < 3 ? 1 : 0)
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          詳細フィルター {count > 0 && <Badge tone="primary">{count} 件適用中</Badge>}
        </span>
      }
      actions={
        <>
          <Button
            variant="text"
            icon="clear_all"
            disabled={!count}
            onClick={() => {
              setFilters(emptyFilters)
              setTypes(["release", "beta", "alpha"])
            }}
          >
            リセット
          </Button>
          <Button onClick={onClose}>結果を見る</Button>
        </>
      }
    >
      <div className="rounded-lg bg-surface-container p-3 type-label text-on-surface-variant">
        <p className="mb-1 type-label-lg text-on-surface">カテゴリの条件（タップで切替）</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1">
            <span className="rounded-sm bg-primary px-1.5 font-bold text-on-primary">AND</span>
            すべて必須
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="rounded-sm bg-tertiary-container px-1.5 font-bold text-on-tertiary-container">
              OR
            </span>
            いずれかに一致
          </span>
          <span>1回目 → AND / 2回目 → OR / 3回目 → 解除</span>
        </p>
      </div>
      {error && (
        <Banner tone="warning" className="mt-2">
          カテゴリを取得できませんでした（オフライン）。
        </Banner>
      )}
      {!tags && !error && <Skeleton className="mt-3 h-24" />}
      {groups.map(([header, list]) => (
        <section key={header} className="mt-2">
          <p className="px-1 type-label-lg capitalize text-primary">{header}</p>
          <div className="flex flex-wrap gap-x-2">
            {list.map((t) => {
              const and = filters.and.includes(t.name)
              const or = filters.or.includes(t.name)
              return (
                <button
                  key={t.name}
                  type="button"
                  aria-pressed={and || or}
                  onClick={() => cycle(t.name)}
                  className="inline-flex h-12 items-center"
                >
                  <span
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 border px-3 type-label-lg transition-all",
                      and
                        ? "rounded-full border-transparent bg-primary text-on-primary"
                        : or
                          ? "rounded-full border-transparent bg-tertiary-container text-on-tertiary-container"
                          : "rounded-sm border-outline-variant text-on-surface-variant",
                    )}
                  >
                    {(and || or) && (
                      <span className="text-[10px] font-bold">{and ? "AND" : "OR"}</span>
                    )}
                    {t.name}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
      <section className="mt-2">
        <p className="px-1 type-label-lg text-primary">ライセンス（いずれかに一致）</p>
        <div className="flex flex-wrap gap-x-2">
          {LICENSES.map((l) => (
            <Chip
              key={l}
              selected={filters.licenses.includes(l)}
              label={l.replace(/^LicenseRef-/, "").replace(/-only$/, "")}
              onClick={() =>
                setFilters({
                  ...filters,
                  licenses: filters.licenses.includes(l)
                    ? filters.licenses.filter((x) => x !== l)
                    : [...filters.licenses, l],
                })
              }
            />
          ))}
        </div>
      </section>
      <section className="mt-2">
        <p className="px-1 type-label-lg text-primary">リリース種別（導入・更新の対象）</p>
        <div className="flex flex-wrap gap-x-2">
          {(["release", "beta", "alpha"] as VersionType[]).map((t) => (
            <Chip
              key={t}
              selected={types.includes(t)}
              label={t}
              onClick={() => {
                const next = types.includes(t) ? types.filter((x) => x !== t) : [...types, t]
                if (next.length) setTypes(next)
              }}
            />
          ))}
        </div>
      </section>
    </BottomSheet>
  )
}

export default function SearchTab() {
  const target = useUi((s) => s.searchTarget)
  const setTarget = useUi((s) => s.setSearchTarget)
  const online = useUi((s) => s.online)
  const session = useInstance((s) => s.session)
  const installedIds = useInstance((s) => s.nodes)
  const category = target.category
  const [input, setInput] = useState("")
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<SortIndex>("relevance")
  const [env, setEnv] = useState<string | null>(null)
  const [openSource, setOpenSource] = useState(false)
  const [notInstalled, setNotInstalled] = useState(false)
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [types, setTypesState] = useState<VersionType[]>(
    session?.allowedTypes ?? ["release", "beta", "alpha"],
  )
  const [sheet, setSheet] = useState<"filter" | "sort" | "env" | "direct" | null>(null)
  const [hits, setHits] = useState<MrHit[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<string[]>(loadHistory)
  const [direct, setDirect] = useState("")
  const acRef = useRef<AbortController | null>(null)
  const parentRef = useRef<HTMLDivElement>(null)
  const sentinel = useRef<HTMLDivElement>(null)

  // 300ms デバウンス
  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), 300)
    return () => clearTimeout(t)
  }, [input])

  const setTypes = (t: VersionType[]) => {
    setTypesState(t)
    if (session) session.allowedTypes = t
  }

  const fetchPage = useCallback(
    async (offset: number) => {
      acRef.current?.abort() // 古いリクエストは即時キャンセル
      const ac = new AbortController()
      acRef.current = ac
      setLoading(true)
      setError(null)
      try {
        const res = await modrinth.search(
          {
            query,
            category,
            sort,
            offset,
            limit: PAGE,
            environment: env,
            openSource,
            categoriesAnd: filters.and,
            categoriesOr: filters.or,
            licenses: filters.licenses,
          },
          ac.signal,
        )
        if (ac.signal.aborted) return
        setHits((prev) =>
          offset === 0
            ? res.hits
            : [
                ...prev,
                ...res.hits.filter((h) => !prev.some((p) => p.project_id === h.project_id)),
              ],
        )
        setTotal(res.total_hits)
        setLoading(false)
      } catch (e) {
        if ((e as Error).name === "AbortError") return
        setError((e as Error).message)
        setLoading(false)
      }
    },
    [query, category, sort, env, openSource, filters],
  )

  useEffect(() => {
    setHits([])
    setTotal(0)
    parentRef.current?.scrollTo({ top: 0 })
    void fetchPage(0)
    return () => acRef.current?.abort()
  }, [fetchPage])

  useEffect(() => {
    if (!query) return
    setHistory((h) => {
      const next = [query, ...h.filter((x) => x !== query)].slice(0, 8)
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
      } catch {
        /* noop */
      }
      return next
    })
  }, [query])

  const installed = useMemo(
    () =>
      new Set(
        Object.values(installedIds)
          .map((n) => n.modrinth?.projectId)
          .filter(Boolean),
      ),
    [installedIds],
  )
  const shown = useMemo(
    () => (notInstalled ? hits.filter((h) => !installed.has(h.project_id)) : hits),
    [hits, notInstalled, installed],
  )
  const hasMore = hits.length < total
  const virt = useVirtualizer({
    count: shown.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 148,
    overscan: 5,
    getItemKey: (i) => shown[i].project_id,
  })

  // IntersectionObserver による段階読み込み（offset / limit ページング）
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasMore || loading || error) return
    const io = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && void fetchPage(hits.length),
      { root: parentRef.current, rootMargin: "600px" },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, loading, error, hits.length, fetchPage])

  const nFilters =
    filters.and.length + filters.or.length + filters.licenses.length + (types.length < 3 ? 1 : 0)
  const openDirect = async () => {
    const ref = parseProjectRef(direct)
    if (!ref) {
      useUi.getState().toast("Modrinth の URL または Slug を入力してください", "warning")
      return
    }
    const p = await guard(() => modrinth.getProject(ref))
    if (!p) return
    setSheet(null)
    setDirect("")
    const cat = categoryOfProjectType(p.project_type)
    useUi
      .getState()
      .openDetail(
        p.id,
        cat === "mods" && category === "datapacks" ? "datapacks" : cat,
        cat === "datapacks" || category === "datapacks" ? target.worldId : undefined,
      )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-3">
        <TextField
          value={input}
          onChange={setInput}
          icon="search"
          inputMode="search"
          placeholder={`${CATEGORY_LABEL[category]} を検索（${MC_VERSION}${category === "mods" ? " / Fabric" : ""}）`}
          trailing={
            <span className="flex">
              {input && (
                <IconButton icon="close" label="検索語をクリア" onClick={() => setInput("")} />
              )}
              <IconButton
                icon="link"
                label="URL / Slug で直接追加"
                onClick={() => setSheet("direct")}
              />
            </span>
          }
        />
      </div>
      {!input && history.length > 0 && (
        <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-3">
          {history.map((h) => (
            <Chip key={h} icon="history" label={h} onClick={() => setInput(h)} />
          ))}
          <Chip
            icon="delete"
            label="履歴を消去"
            onClick={() => {
              setHistory([])
              try {
                localStorage.removeItem(HISTORY_KEY)
              } catch {
                /* noop */
              }
            }}
          />
        </div>
      )}
      <div className="shrink-0 px-3 pt-1">
        <Segmented
          compact
          value={category}
          onChange={(c) => {
            setTarget({
              category: c,
              worldId: c === "datapacks" ? target.worldId : undefined,
              worldName: c === "datapacks" ? target.worldName : undefined,
            })
            setFilters(emptyFilters)
          }}
          options={CATEGORIES.map((c) => ({
            value: c,
            label: CATEGORY_SHORT[c],
            icon: CAT_ICON[c],
          }))}
        />
      </div>
      <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-3">
        <Chip
          icon="filter_list"
          tone={nFilters ? "primary" : "default"}
          label={`フィルター${nFilters ? ` ${nFilters}` : ""}`}
          onClick={() => setSheet("filter")}
        />
        <Chip
          icon="sort"
          trailingIcon="keyboard_arrow_down"
          label={SORTS.find((s) => s.value === sort)!.label}
          onClick={() => setSheet("sort")}
        />
        <Chip
          icon="devices"
          selected={!!env}
          trailingIcon="keyboard_arrow_down"
          label={env ? ENVIRONMENTS.find((e) => e.value === env)!.short : "実行環境"}
          onClick={() => setSheet("env")}
        />
        <Chip
          selected={notInstalled}
          label="未導入のみ"
          onClick={() => setNotInstalled((v) => !v)}
        />
        <Chip
          selected={openSource}
          label="オープンソース"
          onClick={() => setOpenSource((v) => !v)}
        />
        {session && (
          <Chip
            icon="upload_file"
            label="ローカルから"
            onClick={async () => {
              const files = await pickFiles(category === "mods" ? ".jar" : ".zip,.jar", true)
              if (!files.length) return
              const r = await guard(() => session.importLocalFiles(files, category, target.worldId))
              if (r) {
                useUi
                  .getState()
                  .toast(
                    `${r.added.length} 件を取り込みました（特定 ${r.identified.length} / Unknown ${r.unknown.length}）`,
                    "success",
                  )
                if (r.missing.length)
                  useDryRun.getState().start(r.missing, "不足している必須依存の導入")
              }
            }}
          />
        )}
      </div>
      {category === "datapacks" && (
        <p className="shrink-0 px-4 pb-1 type-label text-on-surface-variant">
          導入先:{" "}
          {target.worldId
            ? `saves/${target.worldId}/datapacks/（${target.worldName ?? target.worldId}）`
            : "datapacks/（グローバル）"}
          {target.worldId && (
            <button
              type="button"
              className="-my-3 ml-2 inline-flex min-h-12 items-center underline"
              onClick={() => setTarget({ category: "datapacks" })}
            >
              グローバルに変更
            </button>
          )}
        </p>
      )}

      <div ref={parentRef} className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {error ? (
          <Banner
            tone="error"
            title={online ? "検索に失敗しました" : "オフラインです"}
            actions={
              <Button
                size="sm"
                variant="tonal"
                icon="refresh"
                onClick={() => void fetchPage(hits.length)}
              >
                再試行
              </Button>
            }
          >
            {error}
          </Banner>
        ) : loading && hits.length === 0 ? (
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex gap-3 rounded-lg bg-surface-container p-3">
                <Skeleton className="aspect-square h-14 w-14" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : shown.length === 0 ? (
          <EmptyState icon="manage_search" title="見つかりませんでした">
            {notInstalled && hits.length
              ? "「未導入のみ」を解除すると表示されます。"
              : "検索語やフィルターを変更してください。"}
          </EmptyState>
        ) : (
          <>
            <p className="pb-1 type-label text-on-surface-variant">
              {total.toLocaleString("ja-JP")} 件
            </p>
            <div style={{ height: virt.getTotalSize(), position: "relative" }}>
              {virt.getVirtualItems().map((v) => (
                <div
                  key={v.key}
                  data-index={v.index}
                  ref={virt.measureElement}
                  className="absolute left-0 top-0 w-full pb-2"
                  style={{ transform: `translateY(${v.start}px)` }}
                >
                  <HitCard hit={shown[v.index]} category={category} worldId={target.worldId} />
                </div>
              ))}
            </div>
            <div ref={sentinel} className="py-2">
              {hasMore && (
                <div className="flex gap-3 rounded-lg bg-surface-container p-3">
                  <Skeleton className="aspect-square h-14 w-14" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-full" />
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <FilterSheet
        open={sheet === "filter"}
        onClose={() => setSheet(null)}
        category={category}
        filters={filters}
        setFilters={setFilters}
        types={types}
        setTypes={setTypes}
      />
      <BottomSheet open={sheet === "sort"} onClose={() => setSheet(null)} title="並び順">
        {SORTS.map((s) => (
          <button
            key={s.value}
            type="button"
            onClick={() => {
              setSort(s.value)
              setSheet(null)
            }}
            className={cn(
              "flex min-h-14 w-full items-center gap-3 rounded-lg px-4 text-left type-body-lg",
              sort === s.value && "bg-secondary-container text-on-secondary-container",
            )}
          >
            <Icon name={sort === s.value ? "check_circle" : "sort"} filled={sort === s.value} />
            {s.label}
            <span className="ml-auto font-mono text-xs opacity-60">{s.value}</span>
          </button>
        ))}
      </BottomSheet>
      <BottomSheet
        open={sheet === "env"}
        onClose={() => setSheet(null)}
        title="実行環境（environment）"
      >
        <button
          type="button"
          onClick={() => {
            setEnv(null)
            setSheet(null)
          }}
          className={cn(
            "flex min-h-14 w-full items-center gap-3 rounded-lg px-4 text-left type-body-lg",
            !env && "bg-secondary-container text-on-secondary-container",
          )}
        >
          <Icon name={!env ? "check_circle" : "devices"} filled={!env} />
          指定なし
        </button>
        {ENVIRONMENTS.map((e) => (
          <button
            key={e.value}
            type="button"
            onClick={() => {
              setEnv(e.value)
              setSheet(null)
            }}
            className={cn(
              "flex min-h-14 w-full items-center gap-3 rounded-lg px-4 text-left type-body-lg",
              env === e.value && "bg-secondary-container text-on-secondary-container",
            )}
          >
            <Icon name={env === e.value ? "check_circle" : "devices"} filled={env === e.value} />
            <span className="min-w-0 flex-1">{e.label}</span>
            <span className="font-mono text-[11px] opacity-60">{e.value}</span>
          </button>
        ))}
      </BottomSheet>
      <BottomSheet
        open={sheet === "direct"}
        onClose={() => setSheet(null)}
        title="URL / Slug で直接追加"
        actions={
          <Button icon="arrow_forward" disabled={!direct.trim()} onClick={() => void openDirect()}>
            開く
          </Button>
        }
      >
        <TextField
          label="Modrinth の URL、Slug、またはプロジェクト ID"
          value={direct}
          onChange={setDirect}
          placeholder="https://modrinth.com/mod/sodium または sodium"
          mono
          inputMode="url"
          onEnter={() => void openDirect()}
          autoFocus
        />
        <p className="mt-2 px-1 type-label text-on-surface-variant">
          プロジェクト詳細を開き、依存関係ドライランを経て導入できます。
        </p>
      </BottomSheet>
    </div>
  )
}
