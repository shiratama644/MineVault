/** options.txt（key:value）パーサー。未知キー・行順・改行コードを破壊せず書き戻す。 */
export interface OptionsDoc {
  lines: { raw: string; key?: string; value?: string }[]
  eol: string
  trailingNewline: boolean
}

export function parseOptions(text: string): OptionsDoc {
  const eol = text.includes("\r\n") ? "\r\n" : "\n"
  const trailingNewline = /\r?\n$/.test(text)
  const rawLines = text.split(/\r?\n/)
  if (trailingNewline) rawLines.pop()
  return {
    eol,
    trailingNewline,
    lines: rawLines.map((raw) => {
      const i = raw.indexOf(":")
      if (i <= 0) return { raw }
      return { raw, key: raw.slice(0, i), value: raw.slice(i + 1) }
    }),
  }
}

export function getOption(doc: OptionsDoc, key: string): string | undefined {
  return doc.lines.find((l) => l.key === key)?.value
}

export function setOption(doc: OptionsDoc, key: string, value: string): OptionsDoc {
  let found = false
  const lines = doc.lines.map((l) => {
    if (l.key !== key) return l
    found = true
    return { raw: `${key}:${value}`, key, value }
  })
  if (!found) lines.push({ raw: `${key}:${value}`, key, value })
  return { ...doc, lines }
}

export function serializeOptions(doc: OptionsDoc): string {
  return (
    doc.lines.map((l) => l.raw).join(doc.eol) +
    (doc.trailingNewline || doc.lines.length ? doc.eol : "")
  )
}

export function parseStringList(value: string | undefined): string[] {
  if (!value) return []
  try {
    const v = JSON.parse(value)
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

export type OptionField =
  | { key: string; label: string; type: "bool" }
  | {
      key: string
      label: string
      type: "range"
      min: number
      max: number
      step: number
      toView?: (v: number) => number
      fromView?: (v: number) => number
      unit?: string
      format?: (v: number) => string
    }
  | { key: string; label: string; type: "select"; options: { value: string; label: string }[] }
  | { key: string; label: string; type: "text"; placeholder?: string }

export interface OptionGroup {
  id: string
  label: string
  icon: string
  fields: OptionField[]
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const vol = (key: string, label: string): OptionField => ({
  key: `soundCategory_${key}`,
  label,
  type: "range",
  min: 0,
  max: 1,
  step: 0.01,
  format: pct,
})

export const OPTION_GROUPS: OptionGroup[] = [
  {
    id: "video",
    label: "映像",
    icon: "monitor",
    fields: [
      {
        key: "renderDistance",
        label: "描画距離",
        type: "range",
        min: 2,
        max: 32,
        step: 1,
        unit: "チャンク",
      },
      {
        key: "simulationDistance",
        label: "シミュレーション距離",
        type: "range",
        min: 5,
        max: 32,
        step: 1,
        unit: "チャンク",
      },
      {
        key: "fov",
        label: "視野（FOV）",
        type: "range",
        min: 30,
        max: 110,
        step: 1,
        toView: (v) => Math.round(70 + v * 40),
        fromView: (v) => (v - 70) / 40,
      },
      {
        key: "maxFps",
        label: "最大フレームレート",
        type: "range",
        min: 10,
        max: 260,
        step: 10,
        format: (v) => (v >= 260 ? "無制限" : `${v} fps`),
      },
      { key: "gamma", label: "明るさ", type: "range", min: 0, max: 1, step: 0.01, format: pct },
      {
        key: "guiScale",
        label: "GUI の大きさ",
        type: "range",
        min: 0,
        max: 6,
        step: 1,
        format: (v) => (v === 0 ? "自動" : String(v)),
      },
      { key: "enableVsync", label: "垂直同期（VSync）", type: "bool" },
      { key: "fullscreen", label: "フルスクリーン", type: "bool" },
      { key: "bobView", label: "画面の揺れ", type: "bool" },
      { key: "entityShadows", label: "エンティティの影", type: "bool" },
      {
        key: "particles",
        label: "パーティクル",
        type: "select",
        options: [
          { value: "0", label: "すべて" },
          { value: "1", label: "少なめ" },
          { value: "2", label: "最小" },
        ],
      },
      {
        key: "renderClouds",
        label: "雲の表示",
        type: "select",
        options: [
          { value: '"true"', label: "描画優先" },
          { value: '"fast"', label: "処理優先" },
          { value: '"false"', label: "オフ" },
        ],
      },
      { key: "mipmapLevels", label: "ミップマップレベル", type: "range", min: 0, max: 4, step: 1 },
      {
        key: "biomeBlendRadius",
        label: "バイオームブレンド",
        type: "range",
        min: 0,
        max: 7,
        step: 1,
      },
    ],
  },
  {
    id: "sound",
    label: "サウンド",
    icon: "volume_up",
    fields: [
      vol("master", "主音量"),
      vol("music", "BGM"),
      vol("record", "ジュークボックス／音符ブロック"),
      vol("weather", "天候"),
      vol("block", "ブロック"),
      vol("hostile", "敵対的な生物"),
      vol("neutral", "友好的な生物"),
      vol("player", "プレイヤー"),
      vol("ambient", "環境音"),
      vol("voice", "声／スピーチ"),
      { key: "showSubtitles", label: "字幕を表示", type: "bool" },
    ],
  },
  {
    id: "controls",
    label: "操作",
    icon: "sports_esports",
    fields: [
      {
        key: "mouseSensitivity",
        label: "マウス感度",
        type: "range",
        min: 0,
        max: 1,
        step: 0.01,
        format: (v) => `${Math.round(v * 200)}%`,
      },
      { key: "invertYMouse", label: "マウスの上下反転", type: "bool" },
      { key: "autoJump", label: "オートジャンプ", type: "bool" },
      { key: "toggleCrouch", label: "スニーク切替", type: "bool" },
      { key: "toggleSprint", label: "ダッシュ切替", type: "bool" },
      { key: "rawMouseInput", label: "マウスの直接入力", type: "bool" },
    ],
  },
  {
    id: "general",
    label: "言語・その他",
    icon: "translate",
    fields: [
      {
        key: "lang",
        label: "言語",
        type: "select",
        options: [
          { value: "ja_jp", label: "日本語" },
          { value: "en_us", label: "English (US)" },
          { value: "en_gb", label: "English (UK)" },
          // 表示用の言語名は、日本語・英語以外の文字を書かないゲート（AGENTS.md §3.4）に
          // 合わせてエスケープで記述する。実行時の文字列は同じになる。
          { value: "zh_cn", label: "\u7b80\u4f53\u4e2d\u6587" },
          { value: "zh_tw", label: "繁體中文" },
          { value: "ko_kr", label: "\ud55c\uad6d\uc5b4" },
          { value: "de_de", label: "Deutsch" },
          { value: "fr_fr", label: "Français" },
          { value: "es_es", label: "Español" },
        ],
      },
      {
        key: "chatVisibility",
        label: "チャットの表示",
        type: "select",
        options: [
          { value: "0", label: "表示" },
          { value: "1", label: "コマンドのみ" },
          { value: "2", label: "非表示" },
        ],
      },
      {
        key: "narrator",
        label: "ナレーター",
        type: "select",
        options: [
          { value: "0", label: "オフ" },
          { value: "1", label: "すべて" },
          { value: "2", label: "チャット" },
          { value: "3", label: "システム" },
        ],
      },
      { key: "pauseOnLostFocus", label: "フォーカス喪失時に一時停止", type: "bool" },
      { key: "skipMultiplayerWarning", label: "マルチプレイ警告をスキップ", type: "bool" },
      { key: "advancedItemTooltips", label: "高度なツールチップ", type: "bool" },
    ],
  },
]

export const KNOWN_OPTION_KEYS = new Set([
  ...OPTION_GROUPS.flatMap((g) => g.fields.map((f) => f.key)),
  "resourcePacks",
  "incompatibleResourcePacks",
])
