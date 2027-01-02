/**
 * InstanceSession の公開面を表すインターフェース。
 * session 配下の各モジュールは、循環参照を避けるためクラスではなくこの型だけを参照する。
 * InstanceSession はこの型を implements し、構造の一致をコンパイラで検証する。
 */
import type { AnalysisQueue } from "@shared/core/analysis/AnalysisQueue"
import type { MrVersion, ProjectLite } from "@shared/core/modrinth/api"
import type { InstalledRef } from "@shared/core/modrinth/resolver"
import type { InstanceMetaDoc, MetaRecord, SessionState } from "@shared/core/session/types"
import type { EventLog, LogEvent } from "@shared/infra/vfs/event-log"
import type {
  SnapshotManager,
  SnapshotMeta,
  SnapshotReason,
} from "@shared/infra/vfs/snapshot-manager"
import type { VfsCommand, VfsCommandBus } from "@shared/infra/vfs/vfs-commands"
import type { OverlayVfs } from "@shared/infra/vfs/vfs-engine"
import type { DependencyOverrides, EngineInput, EngineMod } from "@shared/lib/deps/engine"
import type { ContentCategory, InstanceRecord, VersionType, VfsNode } from "@shared/types"
import type { InstanceVfs, VfsEntry } from "@shared/types/vfs"

export interface SessionHost {
  readonly base: InstanceVfs
  readonly id: string
  vfs: OverlayVfs
  bus: VfsCommandBus
  log: EventLog
  snapshots: SnapshotManager
  readonly queue: AnalysisQueue
  meta: InstanceMetaDoc
  state: SessionState
  allowedTypes: VersionType[]
  baseline: Map<
    string,
    {
      size: number
      lastModified: number
    }
  >
  scanned: Set<string>
  knownHashes: Map<
    string,
    {
      sha1: string
      sha512: string
    }
  >
  loaderHints: Record<string, string>
  depOverrides: DependencyOverrides | null
  settling: boolean
  settleAgain: boolean
  settleTimer: ReturnType<typeof setTimeout> | null
  disposed: boolean
  rollbackStore: InstanceVfs
  touch(...keys: (keyof SessionState)[]): void
  flush(): void
  saveMeta(): Promise<void>
  saveRecord(patch?: Partial<InstanceRecord>): Promise<void>
  makeNode(e: VfsEntry, category: ContentCategory, worldId?: string): VfsNode
  refreshNodeMeta(path: string): void
  scanDir(dir: string, category: ContentCategory, worldId?: string): Promise<VfsNode[]>
  rescan(): Promise<void>
  loadOverrides(): Promise<void>
  cacheKey(kind: "m" | "h", n: VfsNode): string
  applyMeta(path: string, rec: MetaRecord): void
  enqueue(node: VfsNode, priority?: number): void
  settle(): void
  runSettle(): Promise<void>
  engineMods(): EngineMod[]
  engineInput(mods?: EngineMod[]): EngineInput
  installedRefs(): InstalledRef[]
  recomputeDiagnostics(): Promise<void>
  identify(force?: boolean): Promise<void>
  checkUpdates(): Promise<number>
  exec(
    cmd: VfsCommand,
    opts?: {
      allowIrreversible?: boolean
      group?: string
    },
  ): Promise<LogEvent>
  snapshot(
    label: string,
    reason: SnapshotReason,
    paths: string[],
    scopeDirs: string[],
  ): Promise<SnapshotMeta>
  findByProject(projectId: string, category: ContentCategory, worldId?: string): VfsNode | undefined
  destDir(category: ContentCategory, worldId?: string): string
  installVersion(
    project: ProjectLite,
    version: MrVersion,
    file: {
      url: string
      filename: string
      hashes: {
        sha1: string
        sha512: string
      }
    },
    category: ContentCategory,
    opts?: {
      worldId?: string
      replacePath?: string
      group?: string
      manualBlob?: Blob
    },
  ): Promise<string>
  syncManager(): import("@shared/core/sync/SyncTransactionManager").SyncTransactionManager
  lastJournal(): Promise<
    import("@shared/core/sync/SyncTransactionManager").RollbackJournal | undefined
  >
  stage2(): Promise<void>
}
