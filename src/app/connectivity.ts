import { useUi } from "@shared/stores/ui"

/** オンライン状態の表示と、ホーム画面インストールの案内を結ぶ（Service Worker の登録は main.tsx の registerSW が担当） */
export function initConnectivity(): void {
  if (typeof window === "undefined") return
  window.addEventListener("online", () => useUi.setState({ online: true }))
  window.addEventListener("offline", () => useUi.setState({ online: false }))
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault()
    useUi.setState({ installPrompt: e as unknown as { prompt: () => Promise<unknown> } })
  })
  window.addEventListener("appinstalled", () => useUi.setState({ installPrompt: null }))
}
