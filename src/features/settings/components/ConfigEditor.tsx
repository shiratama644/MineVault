import { type ConfigEntry, listConfigTree, readTextFile, saveConfig } from "@shared/core/services"
import { formatBytes } from "@shared/lib/format"
import {
  applyKvEdits,
  type ConfigFormat,
  FORMAT_LABEL,
  formatConfig,
  hasComments,
  isTreeFormat,
  parseKvLines,
  parseTree,
  serializeTree,
  validateConfig,
} from "@shared/lib/parsers/configFormats"
import { cn } from "@shared/lib/utils"
import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import { Badge } from "@shared/ui/Badge"
import { Button, IconButton } from "@shared/ui/Button"
import { Banner, EmptyState } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { Centered } from "@shared/ui/Section"
import { Segmented } from "@shared/ui/Segmented"
import { SubScreen } from "@shared/ui/SubScreen"
import { Switch } from "@shared/ui/Switch"
import { TextField } from "@shared/ui/TextField"
import { useVirtualizer } from "@tanstack/react-virtual"
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"

const CodeEditor = lazy(() => import("@features/settings/components/CodeEditor"))
const DiffPreview = lazy(() => import("@features/settings/components/DiffPreview"))

type Path = (string | number)[]
function setIn(root: unknown, path: Path, value: unknown): unknown {
  if (!path.length) return value
  const [k, ...rest] = path
  if (Array.isArray(root)) {
    const copy = [...root]
    copy[k as number] = setIn(copy[k as number], rest, value)
    return copy
  }
  const obj = { ...(root as Record<string, unknown>) }
  obj[k as string] = setIn(obj[k as string], rest, value)
  return obj
}

/** 構造化フォーム（JSON / JSON5 / TOML のツリーを型に応じた入力 UI へ展開） */
function TreeForm({
  value,
  path,
  onChange,
  label,
}: {
  value: unknown
  path: Path
  onChange: (path: Path, v: unknown) => void
  label?: string
}) {
  if (typeof value === "boolean") {
    return (
      <div className="flex min-h-12 items-center gap-3">
        <span className="min-w-0 flex-1 break-all font-mono text-sm">{label}</span>
        <Switch checked={value} label={label ?? ""} onChange={(v) => onChange(path, v)} />
      </div>
    )
  }
  if (typeof value === "number" || typeof value === "bigint") {
    return (
      <TextField
        className="py-1"
        label={label}
        value={String(value)}
        inputMode="decimal"
        mono
        onChange={(v) =>
          v.trim() !== "" && Number.isFinite(Number(v)) ? onChange(path, Number(v)) : undefined
        }
      />
    )
  }
  if (typeof value === "string")
    return (
      <TextField
        className="py-1"
        label={label}
        value={value}
        mono
        onChange={(v) => onChange(path, v)}
      />
    )
  if (value === null || value === undefined) {
    return (
      <div className="flex min-h-12 items-center gap-3">
        <span className="flex-1 font-mono text-sm">{label}</span>
        <Badge>null</Badge>
      </div>
    )
  }
  if (value instanceof Date)
    return (
      <TextField
        className="py-1"
        label={label}
        value={value.toISOString()}
        mono
        onChange={() => undefined}
        hint="日時型はテキストモードで編集してください"
      />
    )
  if (Array.isArray(value) && value.every((v) => v === null || typeof v !== "object")) {
    return (
      <TextField
        className="py-1"
        label={`${label ?? ""} （配列・JSON 形式）`}
        value={JSON.stringify(value)}
        mono
        onChange={(v) => {
          try {
            const parsed = JSON.parse(v)
            if (Array.isArray(parsed)) onChange(path, parsed)
          } catch {
            /* 入力途中は無視 */
          }
        }}
      />
    )
  }
  const entries = Array.isArray(value)
    ? value.map((v, i) => [i, v] as [number, unknown])
    : Object.entries(value as Record<string, unknown>)
  const body = entries.map(([k, v]) => (
    <TreeForm key={String(k)} value={v} path={[...path, k]} label={String(k)} onChange={onChange} />
  ))
  if (!path.length) return <div>{body}</div>
  return (
    <details open={path.length < 2} className="my-1 rounded-md bg-surface-container px-3">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 type-title">
        <Icon name="data_object" size={20} className="text-primary" />
        <span className="break-all font-mono text-sm">{label}</span>
        <Badge className="ml-auto">{entries.length}</Badge>
      </summary>
      <div className="border-t border-outline-variant py-1">{body}</div>
    </details>
  )
}

function FileEditor({ entry, onClose }: { entry: ConfigEntry; onClose: () => void }) {
  const session = useInstance((s) => s.session)!
  const ask = useUi((s) => s.ask)
  const format = entry.format
  const [original, setOriginal] = useState<string | null>(null)
  const [text, setText] = useState("")
  const [mode, setMode] = useState<"form" | "raw">(format ? "form" : "raw")
  const [diff, setDiff] = useState(false)

  useEffect(() => {
    // 本文は対象ファイルを選択した時点で初めて読み込む（Lazy Read）
    void guard(async () => {
      const t = (await readTextFile(session, entry.path)) ?? ""
      setOriginal(t)
      setText(t)
    })
  }, [session, entry.path])

  const validation = useMemo(
    () => (format ? validateConfig(format, text) : { ok: true as const }),
    [format, text],
  )
  const tree = useMemo(() => {
    if (!format || !isTreeFormat(format) || !validation.ok) return undefined
    try {
      return parseTree(format, text)
    } catch {
      return undefined
    }
  }, [format, text, validation.ok])
  const kv = useMemo(
    () => (format && !isTreeFormat(format) ? parseKvLines(text) : []),
    [format, text],
  )
  const commentLoss =
    !!format &&
    isTreeFormat(format) &&
    original !== null &&
    hasComments(format, original) &&
    !hasComments(format, text)

  if (original === null) return <Centered />
  const dirty = text !== original
  const close = async () => {
    if (
      !dirty ||
      (await ask({
        title: "変更を破棄しますか？",
        message: "保存していない変更があります。",
        confirmLabel: "破棄",
        danger: true,
      }))
    )
      onClose()
  }

  return (
    <SubScreen
      open
      onClose={() => void close()}
      title={entry.name}
      subtitle={`${entry.path} · ${format ? FORMAT_LABEL[format] : "テキスト"}`}
      from="bottom"
      z={35}
      scroll={false}
      actions={
        format && isTreeFormat(format) ? (
          <IconButton
            icon="wand_stars"
            label="整形"
            disabled={!validation.ok}
            onClick={() => void guard(async () => setText(formatConfig(format, text)))}
          />
        ) : undefined
      }
      footer={
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "flex min-w-0 flex-1 items-center gap-1.5 type-label",
              validation.ok ? "text-success" : "text-error",
            )}
          >
            <Icon name={validation.ok ? "check_circle" : "error"} size={18} filled />
            <span className="truncate">
              {validation.ok
                ? "構文 OK"
                : `${validation.line ? `${validation.line} 行目: ` : ""}${validation.message}`}
            </span>
          </span>
          <Button
            icon="difference"
            disabled={!dirty || !validation.ok}
            onClick={() => setDiff(true)}
          >
            差分を確認
          </Button>
        </div>
      }
    >
      {format && (
        <div className="shrink-0 px-3 pb-2 pt-2">
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: "form", label: "フォーム", icon: "list_alt" },
              { value: "raw", label: "テキスト", icon: "code" },
            ]}
          />
        </div>
      )}
      {mode === "raw" || !format ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense fallback={<Centered />}>
            <CodeEditor value={text} onChange={setText} format={format} />
          </Suspense>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8">
          {commentLoss && (
            <Banner tone="warning" className="mb-2">
              フォーム編集で再シリアライズしたため、元ファイルのコメントは保存時に失われます。コメントを残す場合はテキストモードで編集してください。
            </Banner>
          )}
          {isTreeFormat(format) ? (
            tree === undefined ? (
              <Banner tone="error" title="構文エラーのためフォーム表示できません">
                テキストモードで修正してください。
              </Banner>
            ) : tree !== null && typeof tree === "object" ? (
              <TreeForm
                value={tree}
                path={[]}
                onChange={(p, v) => setText(serializeTree(format, setIn(tree, p, v), text))}
              />
            ) : (
              <Banner tone="info">
                ルートがオブジェクトではないため、テキストモードで編集してください。
              </Banner>
            )
          ) : kv.length === 0 ? (
            <Banner tone="info">
              key=value 形式の行が見つかりません。テキストモードで編集してください。
            </Banner>
          ) : (
            kv.map((l) =>
              /^(true|false)$/i.test(l.value.trim()) ? (
                <div key={l.line} className="flex min-h-12 items-center gap-3">
                  <span className="min-w-0 flex-1 break-all font-mono text-sm">
                    {l.section && <span className="text-on-surface-variant">{l.section} › </span>}
                    {l.key}
                  </span>
                  <Switch
                    checked={l.value.trim().toLowerCase() === "true"}
                    label={l.key}
                    onChange={(v) => setText(applyKvEdits(text, new Map([[l.line, String(v)]])))}
                  />
                </div>
              ) : (
                <TextField
                  key={l.line}
                  className="py-1"
                  label={l.section ? `${l.section} › ${l.key}` : l.key}
                  value={l.value}
                  mono
                  onChange={(v) => setText(applyKvEdits(text, new Map([[l.line, v]])))}
                />
              ),
            )
          )}
        </div>
      )}
      <Suspense fallback={null}>
        {diff && (
          <DiffPreview
            open
            path={entry.path}
            before={original}
            after={text}
            warning={commentLoss ? "コメントが失われる変更を含みます。" : null}
            onClose={() => setDiff(false)}
            onConfirm={() => {
              setDiff(false)
              void guard(async () => {
                await saveConfig(session, entry.path, text)
                setOriginal(text)
              }, `${entry.name} を保存しました`)
            }}
          />
        )}
      </Suspense>
    </SubScreen>
  )
}

const FORMAT_ICON: Record<ConfigFormat, string> = {
  json: "data_object",
  json5: "data_object",
  toml: "list_alt",
  properties: "subject",
  cfg: "subject",
}

/** config/ 配下のファイルツリー（仮想スクロール）と MOD 別設定エディタ */
export default function ConfigEditor() {
  const session = useInstance((s) => s.session)
  const [entries, setEntries] = useState<ConfigEntry[] | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [q, setQ] = useState("")
  const [open, setOpen] = useState<ConfigEntry | null>(null)
  const parentRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    if (session) setEntries((await guard(() => listConfigTree(session))) ?? [])
  }, [session])
  useEffect(() => {
    void load()
  }, [load])

  const visible = useMemo(() => {
    if (!entries) return []
    const kw = q.trim().toLowerCase()
    if (kw) return entries.filter((e) => e.kind === "file" && e.path.toLowerCase().includes(kw))
    return entries.filter((e) => ![...collapsed].some((c) => e.path.startsWith(`${c}/`)))
  }, [entries, collapsed, q])
  const virt = useVirtualizer({
    count: visible.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 56,
    overscan: 10,
  })

  if (!session) return null
  if (!entries) return <Centered />
  if (!entries.length)
    return (
      <EmptyState icon="folder_open" title="config/ は空です">
        MOD を導入してゲームを起動すると、設定ファイルがここに生成されます。
      </EmptyState>
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 pb-2">
        <TextField
          className="min-w-0 flex-1"
          value={q}
          onChange={setQ}
          icon="search"
          placeholder="config/ 内を検索"
          trailing={
            q ? <IconButton icon="close" label="クリア" onClick={() => setQ("")} /> : undefined
          }
        />
        <IconButton icon="refresh" label="再読み込み" variant="tonal" onClick={() => void load()} />
      </div>
      <div ref={parentRef} className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <div style={{ height: virt.getTotalSize(), position: "relative" }}>
          {virt.getVirtualItems().map((v) => {
            const e = visible[v.index]
            const isDir = e.kind === "directory"
            const closed = collapsed.has(e.path)
            return (
              <button
                key={e.path}
                type="button"
                className="absolute left-0 top-0 flex h-14 w-full items-center gap-3 rounded-lg pr-3 text-left active:bg-surface-container-high"
                style={{
                  transform: `translateY(${v.start}px)`,
                  paddingLeft: 12 + (q ? 0 : e.depth * 20),
                }}
                onClick={() =>
                  isDir
                    ? setCollapsed((s) => {
                        const n = new Set(s)
                        if (n.has(e.path)) n.delete(e.path)
                        else n.add(e.path)
                        return n
                      })
                    : setOpen(e)
                }
              >
                <Icon
                  name={
                    isDir
                      ? closed
                        ? "folder"
                        : "folder_open"
                      : e.format
                        ? FORMAT_ICON[e.format]
                        : "description"
                  }
                  filled={isDir}
                  className={isDir ? "text-primary" : "text-on-surface-variant"}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate type-body-lg">
                    {q ? e.path.replace(/^config\//, "") : e.name}
                  </span>
                  {!isDir && (
                    <span className="block type-label text-on-surface-variant">
                      {formatBytes(e.size)}
                    </span>
                  )}
                </span>
                {!isDir && e.format && <Badge tone="primary">{FORMAT_LABEL[e.format]}</Badge>}
                {isDir && (
                  <Icon
                    name={closed ? "chevron_right" : "keyboard_arrow_down"}
                    className="text-on-surface-variant"
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>
      {open && <FileEditor key={open.path} entry={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
