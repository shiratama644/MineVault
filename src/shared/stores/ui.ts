import { applyTheme, loadTheme, saveTheme, type ThemeSettings } from "@shared/theme/color"
import type { ContentCategory } from "@shared/types"
import { create } from "zustand"

export type TabId = "instance" | "worlds" | "content" | "settings" | "search"
export type SnackTone = "info" | "success" | "error" | "warning"

export interface Snack {
  id: number
  message: string
  tone: SnackTone
  action?: { label: string; run: () => void }
}

export interface ConfirmRequest {
  title: string
  message?: string
  details?: string[]
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

export interface LightboxImage {
  src?: string
  load?: () => Promise<Blob | null>
  title?: string
  caption?: string
}

export interface SearchTarget {
  category: ContentCategory
  worldId?: string
  worldName?: string
}

interface UiState {
  tab: TabId
  /** タブごとのサブ画面（null = タブのルート） */
  sub: Record<TabId, string | null>
  snack: Snack | null
  confirm: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null
  lightbox: { images: LightboxImage[]; index: number } | null
  detail: { idOrSlug: string; category: ContentCategory; worldId?: string } | null
  searchTarget: SearchTarget
  theme: ThemeSettings
  iconFont: boolean
  installPrompt: { prompt: () => Promise<unknown> } | null
  online: boolean
  setTab(tab: TabId): void
  openSub(tab: TabId, id: string): void
  closeSub(tab: TabId): void
  toast(message: string, tone?: SnackTone, action?: Snack["action"]): void
  dismissSnack(): void
  ask(req: ConfirmRequest): Promise<boolean>
  answer(ok: boolean): void
  openLightbox(images: LightboxImage[], index?: number): void
  closeLightbox(): void
  openDetail(idOrSlug: string, category: ContentCategory, worldId?: string): void
  closeDetail(): void
  setSearchTarget(t: SearchTarget): void
  setTheme(patch: Partial<ThemeSettings>): void
}

let snackSeq = 1

export const useUi = create<UiState>((set, get) => ({
  tab: "instance",
  sub: { instance: null, worlds: null, content: null, settings: null, search: null },
  snack: null,
  confirm: null,
  lightbox: null,
  detail: null,
  searchTarget: { category: "mods" },
  theme: loadTheme(),
  iconFont: false,
  installPrompt: null,
  online: typeof navigator === "undefined" ? true : navigator.onLine,
  setTab: (tab) => set({ tab }),
  openSub: (tab, id) => set((s) => ({ tab, sub: { ...s.sub, [tab]: id } })),
  closeSub: (tab) => set((s) => ({ sub: { ...s.sub, [tab]: null } })),
  toast: (message, tone = "info", action) =>
    set({ snack: { id: snackSeq++, message, tone, action } }),
  dismissSnack: () => set({ snack: null }),
  ask: (req) =>
    new Promise<boolean>((resolve) => {
      get().confirm?.resolve(false)
      set({ confirm: { ...req, resolve } })
    }),
  answer: (ok) => {
    get().confirm?.resolve(ok)
    set({ confirm: null })
  },
  openLightbox: (images, index = 0) => set({ lightbox: { images, index } }),
  closeLightbox: () => set({ lightbox: null }),
  openDetail: (idOrSlug, category, worldId) => set({ detail: { idOrSlug, category, worldId } }),
  closeDetail: () => set({ detail: null }),
  setSearchTarget: (searchTarget) => set({ searchTarget }),
  setTheme: (patch) => {
    const theme = { ...get().theme, ...patch }
    applyTheme(theme)
    saveTheme(theme)
    set({ theme })
  },
}))

/** 非同期 UI 操作の共通ガード: 例外をスナックバーへ変換する */
export async function guard<T>(fn: () => Promise<T>, success?: string): Promise<T | undefined> {
  try {
    const r = await fn()
    if (success) useUi.getState().toast(success, "success")
    return r
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return undefined
    console.error(e)
    useUi.getState().toast(e instanceof Error ? e.message : String(e), "error")
    return undefined
  }
}
