import { cn } from "@shared/lib/utils"
import { ICON_PATHS } from "@shared/ui/iconPaths"
import type { CSSProperties } from "react"

/**
 * Material Symbols Rounded の <Icon> ラッパー。
 *  - 'svg'（既定）: 使用アイコンのみを SVG パスとして同梱（オフライン・軽量）。FILL 0 ⇄ 1 は outline / fill のクロスフェードで表現。
 *  - 'font': 可変フォント（FILL / wght / opsz 軸）で描画。設定からフォントを読み込んだ場合に有効。
 */
export type IconMode = "svg" | "font"
let mode: IconMode = "svg"
const listeners = new Set<() => void>()

export function getIconMode(): IconMode {
  return mode
}
export function setIconMode(next: IconMode): void {
  mode = next
  listeners.forEach((l) => l())
}
export function subscribeIconMode(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

const FONT_CSS =
  "https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block"

/** 可変フォント版を CDN から読み込み、読み込み完了後にフォントモードへ切り替える */
export async function enableIconFont(): Promise<boolean> {
  try {
    if (!document.querySelector("link[data-icon-font]")) {
      const link = document.createElement("link")
      link.rel = "stylesheet"
      link.href = FONT_CSS
      link.dataset.iconFont = "1"
      document.head.appendChild(link)
      await new Promise<void>((resolve, reject) => {
        link.onload = () => resolve()
        link.onerror = () => reject(new Error("font css"))
      })
    }
    await document.fonts.load('24px "Material Symbols Rounded"', "home")
    if (!document.fonts.check('24px "Material Symbols Rounded"')) return false
    setIconMode("font")
    return true
  } catch {
    return false
  }
}

export interface IconProps {
  name: string
  filled?: boolean
  size?: number
  weight?: number
  className?: string
  style?: CSSProperties
}

export function Icon({
  name,
  filled = false,
  size = 24,
  weight = 400,
  className,
  style,
}: IconProps) {
  if (mode === "font") {
    return (
      <span
        aria-hidden
        className={cn("material-symbols-rounded shrink-0 select-none", className)}
        style={{
          fontSize: size,
          width: size,
          height: size,
          fontVariationSettings: `'FILL' ${filled ? 1 : 0}, 'wght' ${weight}, 'GRAD' 0, 'opsz' ${Math.min(48, Math.max(20, size))}`,
          ...style,
        }}
      >
        {name}
      </span>
    )
  }
  const p = ICON_PATHS[name] ?? ICON_PATHS.question_mark
  return (
    <svg
      aria-hidden
      viewBox="0 -960 960 960"
      width={size}
      height={size}
      fill="currentColor"
      className={cn("shrink-0", className)}
      style={style}
    >
      <path
        d={p[0]}
        style={{ opacity: filled ? 0 : 1, transition: "opacity .18s cubic-bezier(.2,0,0,1)" }}
      />
      <path
        d={p[1]}
        style={{ opacity: filled ? 1 : 0, transition: "opacity .18s cubic-bezier(.2,0,0,1)" }}
      />
    </svg>
  )
}
