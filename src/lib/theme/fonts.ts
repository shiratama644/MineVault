import googleSansFlex from "../../../node_modules/@fontsource-variable/google-sans-flex/files/google-sans-flex-latin-wght-normal.woff2?url"
import jetbrainsMono from "../../../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2?url"

/**
 * セルフホストフォント（@fontsource-variable）。単一HTMLビルドへ同梱するため latin サブセットのみを取り込む。
 * 日本語は Noto Sans JP（CDN）→ Android 標準の Noto Sans CJK JP の順でフォールバックする。
 */
export function installFonts(): void {
  const style = document.createElement("style")
  style.textContent = `
@font-face{font-family:"Google Sans Flex";font-style:normal;font-display:swap;font-weight:100 1000;src:url(${googleSansFlex}) format("woff2-variations")}
@font-face{font-family:"JetBrains Mono";font-style:normal;font-display:swap;font-weight:100 800;src:url(${jetbrainsMono}) format("woff2-variations")}`
  document.head.appendChild(style)
}
