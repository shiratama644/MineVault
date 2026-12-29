import { createRoot } from "react-dom/client"
import "./index.css"
import App from "@/App"
import { registerPwa } from "@/app/pwa"
import { applyTheme, loadTheme } from "@/design/color"
import { installFonts } from "@/design/fonts"

installFonts()
applyTheme(loadTheme())
createRoot(document.getElementById("root")!).render(<App />)
registerPwa()
