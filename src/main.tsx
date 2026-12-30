import { createRoot } from "react-dom/client"
import "./assets/index.css"
import { registerSW } from "virtual:pwa-register"
import App from "@/App"
import { initConnectivity } from "@/lib/connectivity"
import { applyTheme, loadTheme } from "@/lib/theme/color"
import { installFonts } from "@/lib/theme/fonts"

installFonts()
applyTheme(loadTheme())
createRoot(document.getElementById("root")!).render(<App />)
initConnectivity()
// オフライン起動・ホーム画面インストールのための Service Worker（vite-plugin-pwa が生成する sw.js）
registerSW({ immediate: true })
