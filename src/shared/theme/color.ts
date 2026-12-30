import {
  argbFromHex,
  Blend,
  Hct,
  hexFromArgb,
  SchemeExpressive,
  SchemeFidelity,
  SchemeTonalSpot,
  SchemeVibrant,
  sourceColorFromImage,
  TonalPalette,
} from "@material/material-color-utilities"

export type SchemeVariant = "tonalSpot" | "expressive" | "vibrant" | "fidelity"
export interface ThemeSettings {
  seed: string
  mode: "dark" | "light" | "system"
  variant: SchemeVariant
  source: "default" | "custom" | "world"
}

/** シードカラー・ステータス色の原色はトークン定義としてここに集約する（コンポーネントには直書きしない） */
export const DEFAULT_SEED = "#5f9e3f"
export const SEED_PRESETS = [
  "#5f9e3f",
  "#2f7dd1",
  "#8e5bd6",
  "#d0537a",
  "#d98324",
  "#2a9d8f",
  "#7a7f87",
]
const STATUS_SEEDS = { success: "#2e9e4f", warning: "#e0a100", info: "#2f8de4" } as const
export const DEFAULT_THEME: ThemeSettings = {
  seed: DEFAULT_SEED,
  mode: "dark",
  variant: "tonalSpot",
  source: "default",
}

const ROLES = [
  "primary",
  "onPrimary",
  "primaryContainer",
  "onPrimaryContainer",
  "secondary",
  "onSecondary",
  "secondaryContainer",
  "onSecondaryContainer",
  "tertiary",
  "onTertiary",
  "tertiaryContainer",
  "onTertiaryContainer",
  "error",
  "onError",
  "errorContainer",
  "onErrorContainer",
  "background",
  "onBackground",
  "surface",
  "onSurface",
  "surfaceVariant",
  "onSurfaceVariant",
  "outline",
  "outlineVariant",
  "shadow",
  "scrim",
  "inverseSurface",
  "inverseOnSurface",
  "inversePrimary",
  "surfaceDim",
  "surfaceBright",
  "surfaceContainerLowest",
  "surfaceContainerLow",
  "surfaceContainer",
  "surfaceContainerHigh",
  "surfaceContainerHighest",
] as const

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)
const SCHEMES = {
  tonalSpot: SchemeTonalSpot,
  expressive: SchemeExpressive,
  vibrant: SchemeVibrant,
  fidelity: SchemeFidelity,
}

export function isDark(t: ThemeSettings): boolean {
  return (
    t.mode === "dark" ||
    (t.mode === "system" &&
      typeof matchMedia !== "undefined" &&
      matchMedia("(prefers-color-scheme: dark)").matches)
  )
}

/** HCT カラースペースでライト／ダークのロールトークンを動的生成し、CSS カスタムプロパティへ反映する */
export function applyTheme(t: ThemeSettings): void {
  try {
    const dark = isDark(t)
    const source = argbFromHex(/^#[0-9a-f]{6}$/i.test(t.seed) ? t.seed : DEFAULT_SEED)
    const scheme = new SCHEMES[t.variant](Hct.fromInt(source), dark, 0) as unknown as Record<
      string,
      number
    >
    const root = document.documentElement
    for (const role of ROLES) {
      const v = scheme[role]
      if (typeof v === "number")
        root.style.setProperty(`--md-sys-color-${kebab(role)}`, hexFromArgb(v))
    }
    for (const [name, hex] of Object.entries(STATUS_SEEDS)) {
      // Harmonization: ステータス色の色相をソースカラー側へ少し寄せて調和させる
      const pal = TonalPalette.fromInt(Blend.harmonize(argbFromHex(hex), source))
      root.style.setProperty(`--app-color-${name}`, hexFromArgb(pal.tone(dark ? 80 : 40)))
      root.style.setProperty(`--app-color-on-${name}`, hexFromArgb(pal.tone(dark ? 20 : 100)))
      root.style.setProperty(`--app-color-${name}-container`, hexFromArgb(pal.tone(dark ? 30 : 90)))
      root.style.setProperty(
        `--app-color-on-${name}-container`,
        hexFromArgb(pal.tone(dark ? 90 : 10)),
      )
    }
    root.dataset.theme = dark ? "dark" : "light"
    root.style.colorScheme = dark ? "dark" : "light"
    const metaColor = hexFromArgb(scheme.surfaceContainer ?? scheme.surface)
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta) {
      meta = document.createElement("meta")
      meta.name = "theme-color"
      document.head.appendChild(meta)
    }
    meta.content = metaColor
  } catch (e) {
    console.warn("テーマの適用に失敗しました", e)
  }
}

/** 画像（ワールド icon.png 等）からソースカラーを抽出する */
export async function seedFromImage(blob: Blob): Promise<string> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return hexFromArgb(await sourceColorFromImage(img))
  } finally {
    URL.revokeObjectURL(url)
  }
}

const KEY = "mcide.theme"
export function loadTheme(): ThemeSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...DEFAULT_THEME, ...(JSON.parse(raw) as Partial<ThemeSettings>) }
  } catch {
    /* noop */
  }
  return DEFAULT_THEME
}
export function saveTheme(t: ThemeSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(t))
  } catch {
    /* noop */
  }
}
