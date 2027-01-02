export function formatBytes(n: number | undefined): string {
  if (n === undefined || !Number.isFinite(n)) return "—"
  if (n < 1024) return `${n} B`
  const units = ["KB", "MB", "GB", "TB"]
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`
}

export function formatCount(n: number): string {
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)}億`
  if (n >= 1e4) return `${(n / 1e4).toFixed(n >= 1e6 ? 0 : 1)}万`
  return n.toLocaleString("ja-JP")
}

const dtf = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
})
const df = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit" })

export function formatDateTime(ts: number | string | undefined): string {
  if (!ts) return "—"
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? "—" : dtf.format(d)
}

export function formatDate(ts: number | string | undefined): string {
  if (!ts) return "—"
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? "—" : df.format(d)
}

export function formatRelative(ts: number | string | undefined): string {
  if (!ts) return "—"
  const t = new Date(ts).getTime()
  if (Number.isNaN(t)) return "—"
  const s = Math.round((Date.now() - t) / 1000)
  if (s < 60) return "たった今"
  if (s < 3600) return `${Math.floor(s / 60)}分前`
  if (s < 86400) return `${Math.floor(s / 3600)}時間前`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}日前`
  if (s < 86400 * 365) return `${Math.floor(s / (86400 * 30))}か月前`
  return `${Math.floor(s / (86400 * 365))}年前`
}

export function uid(prefix = ""): string {
  const r =
    typeof crypto !== "undefined" && crypto.getRandomValues
      ? Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
          b.toString(16).padStart(2, "0"),
        ).join("")
      : Math.random().toString(16).slice(2)
  return `${prefix}${Date.now().toString(36)}${r}`
}

export function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message
  return typeof e === "string" ? e : JSON.stringify(e)
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = fileName
  a.rel = "noopener"
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export const GAME_TYPES = ["サバイバル", "クリエイティブ", "アドベンチャー", "スペクテイター"]
export const DIFFICULTIES = ["ピースフル", "イージー", "ノーマル", "ハード"]
