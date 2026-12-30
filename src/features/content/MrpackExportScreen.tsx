import { useEffect, useState } from "react"
import { Button } from "@/components/ui/Button"
import { Card } from "@/components/ui/Card"
import { Banner } from "@/components/ui/Feedback"
import { SectionTitle } from "@/components/ui/Section"
import { Segmented } from "@/components/ui/Segmented"
import { Select } from "@/components/ui/Select"
import { Switch } from "@/components/ui/Switch"
import { TextField } from "@/components/ui/TextField"
import { downloadBlob, formatBytes } from "@/lib/core/format"
import {
  buildMrpack,
  EXCLUDE_PRESET,
  type MrpackExportPlan,
  planMrpackExport,
  type RoundTripResult,
} from "@/lib/core/mrpack/mrpack"
import { useInstance } from "@/stores/instance"
import { guard } from "@/stores/ui"
import { MC_VERSION, OVERRIDE_SCOPES } from "@/types"

/** .mrpack 厳格エクスポート（除外プリセット・.jar.disabled 選択・3 層 overrides・再インポート往復検証） */
export default function MrpackExportScreen() {
  const session = useInstance((s) => s.session)
  const record = useInstance((s) => s.record)
  const matrix = useInstance((s) => s.matrix)
  const versions = useInstance((s) => s.loaderVersions)
  const rootEntries = useInstance((s) => s.rootEntries)
  const [name, setName] = useState("")
  const [versionId, setVersionId] = useState("1.0.0")
  const [summary, setSummary] = useState("")
  const [loader, setLoader] = useState("")
  const [excludes, setExcludes] = useState<string[]>(EXCLUDE_PRESET)
  const [disabledJars, setDisabledJars] = useState<"exclude" | "overrides">("exclude")
  const [plan, setPlan] = useState<MrpackExportPlan | null>(null)
  const [busy, setBusy] = useState(false)
  const [verify, setVerify] = useState<RoundTripResult | null>(null)

  useEffect(() => {
    if (!record) return
    setName(record.mrpack?.name ?? record.name)
    setVersionId(record.mrpack?.versionId ?? "1.0.0")
    setSummary(record.mrpack?.summary ?? "")
    setLoader(record.loaderVersion ?? matrix?.recommended ?? "")
  }, [record?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!session || !record) return null
  const dirs = [
    ...new Set([
      ...EXCLUDE_PRESET,
      ...rootEntries
        .filter(
          (e) =>
            e.kind === "directory" &&
            !["mods", "resourcepacks", "shaderpacks", "datapacks", "config"].includes(e.name) &&
            !e.name.startsWith(".mcide"),
        )
        .map((e) => e.name),
    ]),
  ]
  const opts = {
    name: name.trim() || record.name,
    versionId: versionId.trim() || "1.0.0",
    summary: summary.trim() || undefined,
    loaderVersion: loader,
    excludes,
    disabledJars,
  }

  const makePlan = async () => {
    setBusy(true)
    setVerify(null)
    const p = await guard(() => planMrpackExport(session, opts))
    setBusy(false)
    if (p) setPlan(p)
  }
  const build = async () => {
    if (!plan) return
    const st = useInstance.getState()
    setBusy(true)
    await guard(async () => {
      st.setBusy(".mrpack を作成しています")
      try {
        const r = await buildMrpack(session, plan, (p) => st.setBusy(".mrpack を作成しています", p))
        setVerify(r.verify)
        if (r.verify.ok)
          downloadBlob(
            r.blob,
            `${opts.name.replace(/[\\/:*?"<>|]/g, "_")}-${opts.versionId}.mrpack`,
          )
        await session.saveRecord({
          mrpack: {
            name: opts.name,
            versionId: opts.versionId,
            summary: opts.summary,
            sourceMc: MC_VERSION,
          },
        })
      } finally {
        st.setBusy(null)
      }
    })
    setBusy(false)
  }
  const dirty = () => setPlan(null)

  return (
    <div className="flex flex-col gap-3 px-4 pb-8 pt-2">
      <TextField
        label="パック名（name）"
        value={name}
        onChange={(v) => {
          setName(v)
          dirty()
        }}
      />
      <div className="grid grid-cols-2 gap-2">
        <TextField
          label="バージョン（versionId）"
          value={versionId}
          onChange={(v) => {
            setVersionId(v)
            dirty()
          }}
          mono
        />
        <Select
          label="Fabric Loader"
          value={loader}
          onChange={(v) => {
            setLoader(v)
            dirty()
          }}
          options={[
            ...(loader && !versions.some((v) => v.version === loader)
              ? [{ value: loader, label: loader }]
              : []),
            ...(loader ? [] : [{ value: "", label: "選択してください" }]),
            ...versions.map((v) => ({
              value: v.version,
              label: `${v.version}${v.stable ? "（安定版）" : ""}`,
            })),
          ]}
        />
      </div>
      <TextField
        label="概要（summary・任意）"
        value={summary}
        onChange={(v) => {
          setSummary(v)
          dirty()
        }}
      />
      <p className="px-1 type-label text-on-surface-variant">
        dependencies: minecraft "{MC_VERSION}" / fabric-loader "{loader || "未選択"}"
      </p>

      <SectionTitle>除外プリセット</SectionTitle>
      <Card className="px-4 py-1">
        {dirs.map((d) => (
          <div key={d} className="flex min-h-12 items-center gap-3">
            <span className="flex-1 font-mono text-sm">{d}/</span>
            <span className="type-label text-on-surface-variant">
              {excludes.includes(d) ? "除外" : "同梱"}
            </span>
            <Switch
              checked={excludes.includes(d)}
              label={`${d} を除外`}
              onChange={(v) => {
                setExcludes((x) => (v ? [...x, d] : x.filter((y) => y !== d)))
                dirty()
              }}
            />
          </div>
        ))}
      </Card>
      <SectionTitle>.jar.disabled（無効化中ファイル）</SectionTitle>
      <Segmented
        value={disabledJars}
        onChange={(v) => {
          setDisabledJars(v)
          dirty()
        }}
        options={[
          { value: "exclude", label: "除外する" },
          { value: "overrides", label: "overrides/ へ含める" },
        ]}
      />

      {!plan ? (
        <Button
          className="mt-2"
          size="lg"
          icon="fact_check"
          loading={busy}
          disabled={!loader}
          onClick={() => void makePlan()}
        >
          出力内容を確認
        </Button>
      ) : (
        <>
          <SectionTitle>出力プラン</SectionTitle>
          <Card className="p-4" tone="high">
            <dl className="grid grid-cols-2 gap-y-2 type-body">
              <dt className="text-on-surface-variant">files[]（sha1 + sha512）</dt>
              <dd className="text-right type-title emphasized">{plan.index.files.length} 件</dd>
              {OVERRIDE_SCOPES.map((sc) => {
                const list = plan.overrides.filter((o) => o.scope === sc)
                return [
                  <dt key={`${sc}t`} className="font-mono text-xs text-on-surface-variant">
                    {sc}/
                  </dt>,
                  <dd key={`${sc}d`} className="text-right">
                    {list.length} 件 · {formatBytes(list.reduce((s, o) => s + o.size, 0))}
                  </dd>,
                ]
              })}
              <dt className="text-on-surface-variant">除外</dt>
              <dd className="text-right">{plan.skipped.length} 件</dd>
            </dl>
          </Card>
          {plan.warnings.length > 0 && (
            <Banner tone="warning" title={`注意 ${plan.warnings.length} 件`}>
              <ul className="list-disc pl-4">
                {plan.warnings.slice(0, 6).map((w) => (
                  <li key={w} className="break-all">
                    {w}
                  </li>
                ))}
              </ul>
            </Banner>
          )}
          {verify && (
            <Banner
              tone={verify.ok ? "success" : "error"}
              title={
                verify.ok
                  ? "再インポート往復検証 OK"
                  : "往復検証に失敗しました（ファイルは保存していません）"
              }
            >
              {verify.ok
                ? `生成物を本アプリのインポート検証（zod + PathGuard）へ通し、files[] ${verify.files} 件・overrides ${verify.overrides} 件が計画と一致することを確認しました。`
                : verify.issues.slice(0, 6).join(" / ")}
            </Banner>
          )}
          <Button size="lg" icon="package_2" loading={busy} onClick={() => void build()}>
            .mrpack を出力
          </Button>
        </>
      )}
    </div>
  )
}
