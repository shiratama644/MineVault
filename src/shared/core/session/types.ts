/** セッションの状態・保存メタデータの型と定数（InstanceSession の分割元） */
import type { LogEvent } from "@shared/infra/vfs/event-log"
import type {
  Diagnostic,
  InstanceRecord,
  LoaderMatrix,
  LoaderVersion,
  ManualDownload,
  ModrinthBinding,
  MrpackFileMeta,
  OverrideScope,
  PackMeta,
  ParsedMod,
  UnknownState,
  UpdateInfo,
  VfsNode,
} from "@shared/types"
import type { VfsEntry } from "@shared/types/vfs"

export interface InstanceMetaDoc {
  bindings: Record<string, ModrinthBinding>
  unknown: Record<string, UnknownState>
  mrpackFiles: Record<string, MrpackFileMeta>
  scopes: Record<string, OverrideScope>
}
export const emptyMeta = (): InstanceMetaDoc => ({
  bindings: {},
  unknown: {},
  mrpackFiles: {},
  scopes: {},
})

export interface SessionState {
  record: InstanceRecord
  nodes: Record<string, VfsNode>
  rootEntries: VfsEntry[]
  modMeta: Record<string, ParsedMod>
  packMeta: Record<string, PackMeta>
  updates: Record<string, UpdateInfo>
  diagnostics: Diagnostic[]
  matrix: LoaderMatrix | null
  loaderVersions: LoaderVersion[]
  loaderSource: "network" | "cache" | "none"
  pendingCount: number
  stage: 0 | 1 | 2 | 3
  identifyState: "idle" | "running" | "done" | "offline"
  mcMismatch: number
  events: LogEvent[]
}

export interface MetaRecord {
  mod?: ParsedMod | null
  pack?: PackMeta
  icon?: Uint8Array
  loaderHint?: "forge" | "neoforge" | "quilt"
}

export interface ApplyResult {
  ok: string[]
  failed: { title: string; error: string }[]
  manual: ManualDownload[]
}

export const DEFAULT_EXCLUDES = [
  "saves",
  "logs",
  "crash-reports",
  "screenshots",
  ".fabric",
  "cache",
]
