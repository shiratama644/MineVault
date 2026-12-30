/** UI 層から参照するシステム情報の窓口（UI は storage / adapters を直接参照しない） */

export { clearApiCache, fsaSupported } from "@shared/core/instance/manager"
export { storage as __storage } from "@shared/infra/storage/db"
export { estimateStorage, requestPersistence } from "@shared/infra/storage/opfs"
export { POOL_SIZE } from "@shared/infra/workers/pool"

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement("textarea")
      ta.value = text
      ta.style.position = "fixed"
      ta.style.opacity = "0"
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand("copy")
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
}
