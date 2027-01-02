import { createRoot } from "react-dom/client"
import "@app/styles/index.css"
import { registerSW } from "virtual:pwa-register"
import App from "@app/App"
import { initConnectivity } from "@app/connectivity"
import { applyTheme, loadTheme } from "@shared/theme/color"
import { installFonts } from "@shared/theme/fonts"

installFonts()
applyTheme(loadTheme())
createRoot(document.getElementById("root")!).render(<App />)
initConnectivity()
// オフライン起動・ホーム画面インストールのための Service Worker（vite-plugin-pwa が生成する sw.js）
registerSW({ immediate: true })
