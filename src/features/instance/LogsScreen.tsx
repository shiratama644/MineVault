import { useVirtualizer } from "@tanstack/react-virtual"
import { useEffect, useMemo, useRef, useState } from "react"
import { IconButton } from "@/components/ui/Button"
import { Chip } from "@/components/ui/Chip"
import { EmptyState } from "@/components/ui/Feedback"
import { Icon } from "@/components/ui/Icon"
import { Centered } from "@/components/ui/Section"
import { TextField } from "@/components/ui/TextField"
import { formatBytes, formatDateTime } from "@/lib/core/format"
import { type LogFile, listLogs, readLog } from "@/lib/core/services"
import { copyText } from "@/lib/core/system"
import { cn } from "@/lib/utils"
import { useInstance } from "@/stores/instance"
import { guard, useUi } from "@/stores/ui"

type Level = "all" | "warn" | "error"

/** ログ・クラッシュビューア: .log / .txt / .log.gz を Worker で読み込み、仮想スクロールで表示 */
export default function LogsScreen() {
  const session = useInstance((s) => s.session)
  const toast = useUi((s) => s.toast)
  const [files, setFiles] = useState<LogFile[] | null>(null)
  const [sel, setSel] = useState<LogFile | null>(null)
  const [data, setData] = useState<{ lines: string[]; levels: Uint8Array } | null>(null)
  const [level, setLevel] = useState<Level>("all")
  const [q, setQ] = useState("")
  const parentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!session) return
    void guard(async () => {
      const list = await listLogs(session)
      setFiles(list)
      setSel((cur) => cur ?? list[0] ?? null)
    })
  }, [session])

  useEffect(() => {
    if (!session || !sel) return
    let alive = true
    setData(null)
    // ログ本文は対象ファイルを開いたタイミングで初めて読み込む（Lazy Fetch）
    void guard(async () => {
      const d = await readLog(session, sel.path)
      if (alive) setData(d)
    })
    return () => {
      alive = false
    }
  }, [session, sel])

  const rows = useMemo(() => {
    if (!data) return [] as number[]
    const kw = q.trim().toLowerCase()
    const out: number[] = []
    for (let i = 0; i < data.lines.length; i++) {
      const lv = data.levels[i]
      if (level === "warn" && lv !== 1 && lv !== 2) continue
      if (level === "error" && lv !== 2) continue
      if (kw && !data.lines[i].toLowerCase().includes(kw)) continue
      out.push(i)
    }
    return out
  }, [data, level, q])

  const counts = useMemo(() => {
    let w = 0
    let e = 0
    if (data) for (const l of data.levels) l === 1 ? w++ : l === 2 ? e++ : 0
    return { w, e }
  }, [data])

  const virt = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 22,
    overscan: 24,
  })

  if (!files) return <Centered />
  if (!files.length)
    return (
      <EmptyState icon="terminal" title="ログがありません">
        logs/ および crash-reports/ にファイルが見つかりません。
      </EmptyState>
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto px-3">
        {files.map((f) => (
          <Chip
            key={f.path}
            selected={sel?.path === f.path}
            icon={
              f.kind === "crash"
                ? "bug_report"
                : /\.gz$/.test(f.name)
                  ? "folder_zip"
                  : "description"
            }
            label={f.name}
            onClick={() => setSel(f)}
          />
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-2 px-3 pb-2">
        <TextField
          className="min-w-0 flex-1"
          value={q}
          onChange={setQ}
          icon="search"
          placeholder="キーワードで絞り込み"
          trailing={
            q ? <IconButton icon="close" label="クリア" onClick={() => setQ("")} /> : undefined
          }
        />
        <IconButton
          icon="content_copy"
          label="表示中の行をコピー"
          variant="tonal"
          onClick={async () => {
            if (!data) return
            const ok = await copyText(
              rows
                .map((i) => data.lines[i])
                .join("\n")
                .slice(0, 2_000_000),
            )
            toast(
              ok ? `${rows.length} 行をコピーしました` : "コピーできませんでした",
              ok ? "success" : "error",
            )
          }}
        />
      </div>
      <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-3">
        <Chip
          selected={level === "all"}
          label={`すべて ${data ? data.lines.length : ""}`}
          onClick={() => setLevel("all")}
        />
        <Chip
          selected={level === "warn"}
          icon="warning"
          label={`WARN 以上 ${counts.w + counts.e}`}
          onClick={() => setLevel("warn")}
        />
        <Chip
          selected={level === "error"}
          icon="error"
          label={`ERROR ${counts.e}`}
          onClick={() => setLevel("error")}
        />
        {sel && (
          <span className="ml-auto shrink-0 whitespace-nowrap pl-2 type-label text-on-surface-variant">
            {formatBytes(sel.size)} · {formatDateTime(sel.lastModified)}
          </span>
        )}
      </div>
      <div
        ref={parentRef}
        className="min-h-0 flex-1 overflow-auto bg-surface-container-lowest px-3 py-2 font-mono text-[12px] leading-[18px]"
      >
        {!data ? (
          <Centered />
        ) : rows.length === 0 ? (
          <p className="py-8 text-center font-sans text-on-surface-variant">
            <Icon name="filter_list" className="mx-auto mb-2" />
            条件に一致する行がありません
          </p>
        ) : (
          <div style={{ height: virt.getTotalSize(), position: "relative" }}>
            {virt.getVirtualItems().map((v) => {
              const i = rows[v.index]
              const lv = data.levels[i]
              return (
                <div
                  key={v.key}
                  data-index={v.index}
                  ref={virt.measureElement}
                  className={cn(
                    "absolute left-0 top-0 w-full whitespace-pre-wrap break-all rounded-xs px-1",
                    lv === 2
                      ? "bg-error-container/50 font-semibold text-error"
                      : lv === 1
                        ? "text-warning"
                        : lv === 3
                          ? "text-on-surface-variant/70"
                          : "text-on-surface",
                  )}
                  style={{ transform: `translateY(${v.start}px)` }}
                >
                  <span className="mr-2 select-none text-on-surface-variant/50">{i + 1}</span>
                  {data.lines[i] || " "}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
