import { useUi } from "@/store/ui"

/** マニフェスト注入と Service Worker 登録（オフライン起動・ホーム画面インストール） */
export function registerPwa(): void {
  if (typeof window === "undefined") return
  window.addEventListener("online", () => useUi.setState({ online: true }))
  window.addEventListener("offline", () => useUi.setState({ online: false }))
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault()
    useUi.setState({ installPrompt: e as unknown as { prompt: () => Promise<unknown> } })
  })
  window.addEventListener("appinstalled", () => useUi.setState({ installPrompt: null }))
  if (!/^https?:$/.test(location.protocol)) return
  try {
    const link = document.createElement("link")
    link.rel = "manifest"
    link.href = "./manifest.webmanifest"
    document.head.appendChild(link)
  } catch {
    /* noop */
  }
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      try {
        navigator.serviceWorker.register("./sw.js").catch(() => undefined)
      } catch {
        /* サンドボックス環境では登録不可 */
      }
    })
  }
}
