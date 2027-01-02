import {
  getOption,
  KNOWN_OPTION_KEYS,
  OPTION_GROUPS,
  type OptionField,
  type OptionsDoc,
  parseOptions,
  parseStringList,
  serializeOptions,
  setOption,
} from "@features/settings/lib/optionsTxt"
import { listResourcePackEntries, readTextFile, saveConfig } from "@shared/core/services"
import { cn } from "@shared/lib/utils"
import { useInstance } from "@shared/stores/instance"
import { guard } from "@shared/stores/ui"
import { Badge } from "@shared/ui/Badge"
import { Button, IconButton } from "@shared/ui/Button"
import { Card } from "@shared/ui/Card"
import { Chip } from "@shared/ui/Chip"
import { Banner } from "@shared/ui/Feedback"
import { Icon } from "@shared/ui/Icon"
import { Centered } from "@shared/ui/Section"
import { Select } from "@shared/ui/Select"
import { Switch } from "@shared/ui/Switch"
import { TextField } from "@shared/ui/TextField"
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react"

const DiffPreview = lazy(() => import("@features/settings/components/DiffPreview"))

const fmtNum = (v: number, float: boolean) =>
  float ? (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(4))) : String(Math.round(v))

function Field({
  f,
  doc,
  set,
}: {
  f: OptionField
  doc: OptionsDoc
  set: (k: string, v: string) => void
}) {
  const raw = getOption(doc, f.key)
  const missing = raw === undefined
  if (f.type === "bool") {
    return (
      <div className="flex min-h-14 items-center gap-3">
        <span className="flex-1 type-body-lg">{f.label}</span>
        {missing && <Badge>未設定</Badge>}
        <Switch checked={raw === "true"} label={f.label} onChange={(v) => set(f.key, String(v))} />
      </div>
    )
  }
  if (f.type === "range") {
    const stored = Number(raw ?? NaN)
    const view = Number.isFinite(stored) ? (f.toView ? f.toView(stored) : stored) : f.min
    const float = !!f.fromView || f.step < 1
    return (
      <div className="py-1">
        <div className="flex items-center justify-between gap-3">
          <span className="type-body-lg">{f.label}</span>
          <span className="type-title emphasized text-primary">
            {missing
              ? "未設定"
              : f.format
                ? f.format(view)
                : `${view}${f.unit ? ` ${f.unit}` : ""}`}
          </span>
        </div>
        <input
          type="range"
          className="m3-range"
          aria-label={f.label}
          min={f.min}
          max={f.max}
          step={f.step}
          value={Math.min(f.max, Math.max(f.min, view))}
          onChange={(e) =>
            set(
              f.key,
              fmtNum(
                f.fromView ? f.fromView(Number(e.target.value)) : Number(e.target.value),
                float,
              ),
            )
          }
        />
      </div>
    )
  }
  if (f.type === "select") {
    const opts =
      f.options.some((o) => o.value === raw) || missing
        ? f.options
        : [...f.options, { value: raw!, label: raw! }]
    return (
      <Select
        className="py-1.5"
        label={f.label}
        value={raw ?? ""}
        onChange={(v) => set(f.key, v)}
        options={missing ? [{ value: "", label: "未設定" }, ...opts] : opts}
      />
    )
  }
  return (
    <TextField
      className="py-1.5"
      label={f.label}
      value={raw ?? ""}
      onChange={(v) => set(f.key, v)}
      placeholder={f.placeholder}
      mono
    />
  )
}

function Section({
  title,
  icon,
  count,
  children,
  defaultOpen,
}: {
  title: string
  icon: string
  count?: number
  children: React.ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(!!defaultOpen)
  return (
    <Card className="overflow-hidden" selected={false}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-14 w-full items-center gap-3 px-4 text-left"
      >
        <Icon name={icon} className="text-primary" filled={open} />
        <span className="flex-1 type-title emphasized">{title}</span>
        {count !== undefined && <Badge>{count}</Badge>}
        <Icon
          name={open ? "keyboard_arrow_up" : "keyboard_arrow_down"}
          className="text-on-surface-variant"
        />
      </button>
      {open && <div className="border-t border-outline-variant px-4 py-2">{children}</div>}
    </Card>
  )
}

/** options.txt の GUI エディタ。未知キーと行順を保持したまま EDIT_CONFIG 経由で保存する */
export default function OptionsEditor() {
  const session = useInstance((s) => s.session)
  const nEvents = useInstance((s) => s.events.length)
  const [original, setOriginal] = useState<string | null | undefined>(undefined)
  const [doc, setDoc] = useState<OptionsDoc | null>(null)
  const [available, setAvailable] = useState<string[]>([])
  const [diff, setDiff] = useState(false)
  // 読み込み失敗（guard が undefined を返す）。「ファイルなし」(null) とは区別し、表示も保存もさせない
  const [loadFailed, setLoadFailed] = useState(false)

  const load = useCallback(async () => {
    if (!session) return
    const text = await guard(() => readTextFile(session, "options.txt"))
    if (text === undefined) {
      setLoadFailed(true)
      setOriginal(undefined)
      setDoc(null)
      return
    }
    setLoadFailed(false)
    setOriginal(text)
    setDoc(parseOptions(text ?? ""))
    setAvailable((await guard(() => listResourcePackEntries(session))) ?? [])
  }, [session])
  useEffect(() => {
    void load()
  }, [load, nEvents])

  const serialized = useMemo(() => (doc ? serializeOptions(doc) : ""), [doc])
  if (!session) return null
  if (loadFailed) {
    return (
      <div className="px-4 pt-1">
        <Banner
          tone="error"
          title="options.txt を読み込めませんでした"
          actions={
            <Button variant="tonal" icon="refresh" onClick={() => void load()}>
              再読み込み
            </Button>
          }
        >
          ファイルを開けなかったため、内容は表示せず保存もできません。
        </Banner>
      </div>
    )
  }
  if (original === undefined || !doc) return <Centered />
  const dirty = serialized !== (original ?? "")
  const set = (k: string, v: string) => setDoc((d) => (d ? setOption(d, k, v) : d))

  const packs = parseStringList(getOption(doc, "resourcePacks"))
  const setPacks = (next: string[]) => set("resourcePacks", JSON.stringify(next))
  const addable = ["vanilla", "fabric", ...available].filter((p) => !packs.includes(p))
  const keybinds = doc.lines.filter((l) => l.key?.startsWith("key_"))
  const others = doc.lines.filter(
    (l) => l.key && !l.key.startsWith("key_") && !KNOWN_OPTION_KEYS.has(l.key),
  )

  return (
    <div className="flex flex-col gap-2 px-4 pb-28 pt-1">
      {original === null && (
        <Banner tone="info" title="options.txt がまだありません">
          ゲームを一度起動すると生成されます。ここで設定した項目だけを含む options.txt
          を新規作成することもできます。
        </Banner>
      )}
      {OPTION_GROUPS.map((g, i) => (
        <Section key={g.id} title={g.label} icon={g.icon} defaultOpen={i === 0}>
          {g.fields.map((f) => (
            <Field key={f.key} f={f} doc={doc} set={set} />
          ))}
        </Section>
      ))}

      <Section title="リソースパックの適用順序" icon="texture" count={packs.length}>
        <p className="pb-2 type-label text-on-surface-variant">
          下にあるものほど優先されます（resourcePacks）。
        </p>
        <ol className="flex flex-col gap-1">
          {packs.map((p, i) => (
            <li
              key={p}
              className={cn(
                "flex min-h-12 items-center gap-1 rounded-md bg-surface-container-high pl-3",
              )}
            >
              <span className="w-5 type-label text-on-surface-variant">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs">{p}</span>
              <IconButton
                icon="arrow_upward"
                label="優先度を下げる"
                disabled={i === 0}
                onClick={() =>
                  setPacks(
                    packs.map((x, j) => (j === i - 1 ? packs[i] : j === i ? packs[i - 1] : x)),
                  )
                }
              />
              <IconButton
                icon="arrow_downward"
                label="優先度を上げる"
                disabled={i === packs.length - 1}
                onClick={() =>
                  setPacks(
                    packs.map((x, j) => (j === i + 1 ? packs[i] : j === i ? packs[i + 1] : x)),
                  )
                }
              />
              <IconButton
                icon="close"
                label="外す"
                onClick={() => setPacks(packs.filter((x) => x !== p))}
              />
            </li>
          ))}
        </ol>
        {addable.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-x-2">
            {addable.map((p) => (
              <Chip key={p} icon="add" label={p} onClick={() => setPacks([...packs, p])} />
            ))}
          </div>
        )}
      </Section>

      <Section title="キーバインド" icon="keyboard" count={keybinds.length}>
        {keybinds.length === 0 && (
          <p className="py-2 type-body text-on-surface-variant">key_ で始まる項目がありません。</p>
        )}
        {keybinds.map((l) => (
          <div key={l.key} className="cv-auto py-1">
            <TextField
              label={l.key!.replace(/^key_key\./, "").replace(/^key_/, "")}
              value={l.value ?? ""}
              onChange={(v) => set(l.key!, v)}
              mono
              placeholder="key.keyboard.w"
            />
          </div>
        ))}
      </Section>

      <Section title="その他のキー（未知の項目を含む）" icon="data_object" count={others.length}>
        <p className="pb-1 type-label text-on-surface-variant">
          アプリが把握していないキーも削除・並べ替えせずそのまま保持します。
        </p>
        {others.map((l) => (
          <div key={l.key} className="cv-auto py-1">
            <TextField label={l.key} value={l.value ?? ""} onChange={(v) => set(l.key!, v)} mono />
          </div>
        ))}
      </Section>

      <div className="safe-b pointer-events-none sticky bottom-0 -mx-4 flex justify-end gap-2 bg-gradient-to-t from-surface via-surface/90 to-transparent px-4 pt-6">
        {dirty && (
          <Button className="pointer-events-auto mb-3" variant="text" onClick={() => void load()}>
            破棄
          </Button>
        )}
        <Button
          className="pointer-events-auto mb-3"
          icon="difference"
          disabled={!dirty}
          onClick={() => setDiff(true)}
        >
          差分を確認して保存
        </Button>
      </div>
      <Suspense fallback={null}>
        {diff && (
          <DiffPreview
            open
            path="options.txt"
            before={original ?? ""}
            after={serialized}
            onClose={() => setDiff(false)}
            onConfirm={() => {
              setDiff(false)
              void guard(
                () => saveConfig(session, "options.txt", serialized),
                "options.txt を保存しました",
              )
            }}
          />
        )}
      </Suspense>
    </div>
  )
}
