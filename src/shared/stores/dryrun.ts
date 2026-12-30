import type { PlanRoot } from "@shared/core/modrinth/resolver"
import { create } from "zustand"

interface DryRunState {
  req: { roots: PlanRoot[]; label: string; seq: number } | null
  /** 追加・一括更新・移行の前に必ず通すドライラン（事前診断）を起動する */
  start(roots: PlanRoot[], label: string): void
  close(): void
}

let seq = 1
export const useDryRun = create<DryRunState>((set) => ({
  req: null,
  start: (roots, label) => set({ req: { roots, label, seq: seq++ } }),
  close: () => set({ req: null }),
}))
