import { AnalysisQueue, type QueueProgress } from "@shared/core/analysis/AnalysisQueue"
import type { MrVersion, ProjectLite } from "@shared/core/modrinth/api"
import { downloadVerified } from "@shared/core/modrinth/download"
import type { DryRunReport, InstalledRef, PlanItem, PlanRoot } from "@shared/core/modrinth/resolver"
import {
  applyMeta,
  boost,
  cacheKey,
  enqueue,
  loadOverrides,
  localIcon,
} from "@shared/core/session/analysis"
import {
  destDir,
  findByProject,
  impactOf,
  importLocalFiles,
  installVersion,
  removeContent,
  setJava,
  setLoader,
  setPinned,
  setUnknownState,
  toggle,
} from "@shared/core/session/content"
import {
  engineInput,
  engineMods,
  installedRefs,
  recomputeDiagnostics,
} from "@shared/core/session/diagnostics"
import { exportZip } from "@shared/core/session/export"
import {
  exec,
  onChange,
  restoreSnapshot,
  restoreTo,
  snapshot,
  undo,
} from "@shared/core/session/history"
import type { SessionHost } from "@shared/core/session/host"
import { checkUpdates, identify } from "@shared/core/session/identify"
import { runSettle, settle, stage2, start } from "@shared/core/session/pipeline"
import { applyPlan, planInstall, planUpdates, simulatePlan } from "@shared/core/session/plan"
import { makeNode, markScanned, refreshNodeMeta, rescan, scanDir } from "@shared/core/session/scan"
import {
  buildSyncPlan,
  discardPending,
  lastJournal,
  revertLastSync,
  runSync,
  syncManager,
} from "@shared/core/session/sync"
import {
  type ApplyResult,
  emptyMeta,
  type InstanceMetaDoc,
  type MetaRecord,
  type SessionState,
} from "@shared/core/session/types"
import type { SyncCallbacks, SyncPlan, SyncReport } from "@shared/core/sync/SyncTransactionManager"
import { OpfsVfs } from "@shared/infra/adapters/HandleVfs"
import { storage } from "@shared/infra/storage/db"
import { EventLog, type LogEvent } from "@shared/infra/vfs/event-log"
import {
  SnapshotManager,
  type SnapshotMeta,
  type SnapshotReason,
} from "@shared/infra/vfs/snapshot-manager"
import { type ChangeSet, type VfsCommand, VfsCommandBus } from "@shared/infra/vfs/vfs-commands"
import { emptyOverlayState, type OverlayState, OverlayVfs } from "@shared/infra/vfs/vfs-engine"
import { POOL_SIZE } from "@shared/infra/workers/pool"
import type { DependencyOverrides, EngineInput, EngineMod } from "@shared/lib/deps/engine"
import type {
  ContentCategory,
  Diagnostic,
  InstanceRecord,
  UnknownState,
  VersionType,
  VfsNode,
} from "@shared/types"
import type { InstanceVfs, ProgressCb, VfsEntry } from "@shared/types/vfs"

export * from "@shared/core/session/types"

/** 1 インスタンス分の実行時セッション（VFS・コマンドバス・解析パイプライン・Modrinth 連携を束ねる） */
export class InstanceSession implements SessionHost {
  readonly id: string
  vfs!: OverlayVfs
  bus!: VfsCommandBus
  log!: EventLog
  snapshots!: SnapshotManager
  readonly queue: AnalysisQueue
  meta: InstanceMetaDoc = emptyMeta()
  state: SessionState
  allowedTypes: VersionType[] = ["release", "beta", "alpha"]

  private dirty = new Set<keyof SessionState>()
  private flushTimer: ReturnType<typeof setTimeout> | null = null
  baseline = new Map<string, { size: number; lastModified: number }>()
  scanned = new Set<string>([""])
  knownHashes = new Map<string, { sha1: string; sha512: string }>()
  loaderHints: Record<string, string> = {}
  depOverrides: DependencyOverrides | null = null
  settling = false
  settleAgain = false
  settleTimer: ReturnType<typeof setTimeout> | null = null
  disposed = false
  rollbackStore!: InstanceVfs

  private constructor(
    record: InstanceRecord,
    readonly base: InstanceVfs,
    private listener: (patch: Partial<SessionState>) => void,
    onTask: (p: QueueProgress) => void,
  ) {
    this.id = record.id
    this.queue = new AnalysisQueue(POOL_SIZE, onTask)
    this.state = {
      record,
      nodes: {},
      rootEntries: [],
      modMeta: {},
      packMeta: {},
      updates: {},
      diagnostics: [],
      matrix: null,
      loaderVersions: [],
      loaderSource: "none",
      pendingCount: 0,
      stage: 0,
      identifyState: "idle",
      mcMismatch: 0,
      events: [],
    }
  }

  static async open(
    record: InstanceRecord,
    base: InstanceVfs,
    listener: (patch: Partial<SessionState>) => void,
    onTask: (p: QueueProgress) => void,
  ): Promise<InstanceSession> {
    const s = new InstanceSession(record, base, listener, onTask)
    const id = s.id
    const store = await OpfsVfs.open(`${id}:overlay`, `overlays/${id}`)
    const ovState = (await storage.get<OverlayState>("kv", `overlay:${id}`)) ?? emptyOverlayState()
    let t: ReturnType<typeof setTimeout> | undefined
    s.vfs = new OverlayVfs(
      base,
      store,
      base.backend === "fsa",
      { ...emptyOverlayState(), ...ovState },
      (st) => {
        clearTimeout(t)
        t = setTimeout(() => void storage.set("kv", `overlay:${id}`, st), 120)
        s.touch("pendingCount")
      },
    )
    await s.vfs.init()
    s.vfs.materializer = async (path, ref) =>
      (await downloadVerified(ref.downloads, ref, path)).blob
    s.meta = { ...emptyMeta(), ...((await storage.get<InstanceMetaDoc>("kv", `meta:${id}`)) ?? {}) }
    s.log = new EventLog(id)
    await s.log.load()
    s.bus = new VfsCommandBus(s.vfs, s.log, await OpfsVfs.open("undo", "undo"), {
      getMeta: () => s.meta,
      setMeta: async (m) => {
        s.meta = { ...emptyMeta(), ...(m as InstanceMetaDoc) }
        await s.saveMeta()
        for (const p of Object.keys(s.state.nodes)) s.refreshNodeMeta(p)
      },
      onChange: (c) => s.onChange(c),
    })
    s.snapshots = new SnapshotManager(id, s.vfs, await OpfsVfs.open("snap", `snapshots/${id}`))
    s.rollbackStore = await OpfsVfs.open("rollback", `rollback/${id}`)
    s.state.events = [...s.log.list()]
    s.state.pendingCount = s.vfs.pendingCount()
    return s
  }

  dispose() {
    this.disposed = true
    this.queue.cancel()
    if (this.flushTimer) clearTimeout(this.flushTimer)
    if (this.settleTimer) clearTimeout(this.settleTimer)
  }

  // ── 状態反映（一定時間ごとのバッチ単位でストアへ反映し、不要な再描画を防ぐ）
  touch(...keys: (keyof SessionState)[]) {
    for (const k of keys) this.dirty.add(k)
    if (this.flushTimer || this.disposed) return
    this.flushTimer = setTimeout(() => this.flush(), 120)
  }
  flush() {
    this.flushTimer = null
    if (this.disposed) return
    this.state.pendingCount = this.vfs.pendingCount()
    const patch: Record<string, unknown> = {}
    for (const k of this.dirty) {
      const v = this.state[k]
      patch[k] = Array.isArray(v) ? [...v] : v && typeof v === "object" ? { ...v } : v
    }
    this.dirty.clear()
    this.listener(patch as Partial<SessionState>)
  }

  async saveMeta() {
    await storage.set("kv", `meta:${this.id}`, this.meta)
  }
  async saveRecord(patch: Partial<InstanceRecord> = {}) {
    this.state.record = { ...this.state.record, ...patch }
    await storage.set("instances", this.id, this.state.record)
    this.touch("record")
  }

  async start(): Promise<void> {
    return start(this)
  }

  makeNode(e: VfsEntry, category: ContentCategory, worldId?: string): VfsNode {
    return makeNode(this, e, category, worldId)
  }

  refreshNodeMeta(path: string) {
    return refreshNodeMeta(this, path)
  }

  async scanDir(dir: string, category: ContentCategory, worldId?: string): Promise<VfsNode[]> {
    return scanDir(this, dir, category, worldId)
  }

  markScanned(dir: string) {
    return markScanned(this, dir)
  }

  async rescan(): Promise<void> {
    return rescan(this)
  }

  async stage2() {
    return stage2(this)
  }

  async loadOverrides() {
    return loadOverrides(this)
  }

  cacheKey(kind: "m" | "h", n: VfsNode) {
    return cacheKey(this, kind, n)
  }

  applyMeta(path: string, rec: MetaRecord) {
    return applyMeta(this, path, rec)
  }

  enqueue(node: VfsNode, priority?: number) {
    return enqueue(this, node, priority)
  }

  boost(target: "meta" | "hash" | "all" | { path: string }) {
    return boost(this, target)
  }

  async localIcon(path: string): Promise<Blob | null> {
    return localIcon(this, path)
  }

  settle() {
    return settle(this)
  }
  async runSettle() {
    return runSettle(this)
  }

  engineMods(): EngineMod[] {
    return engineMods(this)
  }
  engineInput(mods = this.engineMods()): EngineInput {
    return engineInput(this, mods)
  }
  installedRefs(): InstalledRef[] {
    return installedRefs(this)
  }

  async recomputeDiagnostics(): Promise<void> {
    return recomputeDiagnostics(this)
  }

  async identify(force = false): Promise<void> {
    return identify(this, force)
  }

  async checkUpdates(): Promise<number> {
    return checkUpdates(this)
  }

  private async onChange(c: ChangeSet): Promise<void> {
    return onChange(this, c)
  }

  exec(cmd: VfsCommand, opts?: { allowIrreversible?: boolean; group?: string }): Promise<LogEvent> {
    return exec(this, cmd, opts)
  }

  async undo(): Promise<LogEvent | null> {
    return undo(this)
  }

  async restoreTo(seq: number): Promise<number> {
    return restoreTo(this, seq)
  }

  async snapshot(
    label: string,
    reason: SnapshotReason,
    paths: string[],
    scopeDirs: string[],
  ): Promise<SnapshotMeta> {
    return snapshot(this, label, reason, paths, scopeDirs)
  }

  async restoreSnapshot(snap: SnapshotMeta) {
    return restoreSnapshot(this, snap)
  }

  async toggle(path: string): Promise<void> {
    return toggle(this, path)
  }

  async removeContent(paths: string[], label: string): Promise<void> {
    return removeContent(this, paths, label)
  }

  async setPinned(path: string, pinned: boolean) {
    return setPinned(this, path, pinned)
  }

  async setUnknownState(paths: string[], state: UnknownState) {
    return setUnknownState(this, paths, state)
  }

  async setLoader(version: string | null, mode: InstanceRecord["loaderMode"]) {
    return setLoader(this, version, mode)
  }

  async setJava(javaVersion: number) {
    return setJava(this, javaVersion)
  }

  findByProject(
    projectId: string,
    category: ContentCategory,
    worldId?: string,
  ): VfsNode | undefined {
    return findByProject(this, projectId, category, worldId)
  }

  destDir(category: ContentCategory, worldId?: string): string {
    return destDir(category, worldId)
  }

  async installVersion(
    project: ProjectLite,
    version: MrVersion,
    file: { url: string; filename: string; hashes: { sha1: string; sha512: string } },
    category: ContentCategory,
    opts: { worldId?: string; replacePath?: string; group?: string; manualBlob?: Blob } = {},
  ): Promise<string> {
    return installVersion(this, project, version, file, category, opts)
  }

  planInstall(roots: PlanRoot[], signal?: AbortSignal): Promise<DryRunReport> {
    return planInstall(this, roots, signal)
  }

  planUpdates(paths?: string[]): PlanRoot[] {
    return planUpdates(this, paths)
  }

  async simulatePlan(
    items: PlanItem[],
  ): Promise<{ newIssues: Diagnostic[]; loaderAdvice: string | null }> {
    return simulatePlan(this, items)
  }

  async applyPlan(
    items: PlanItem[],
    label: string,
    onProgress?: (done: number, total: number, title: string) => void,
  ): Promise<ApplyResult> {
    return applyPlan(this, items, label, onProgress)
  }

  async importLocalFiles(
    files: File[],
    category: ContentCategory,
    worldId?: string,
  ): Promise<{ added: string[]; identified: string[]; unknown: string[]; missing: PlanRoot[] }> {
    return importLocalFiles(this, files, category, worldId)
  }

  impactOf(path: string): {
    local: { path: string; name: string; via: string }[]
    remote: { path: string; name: string }[]
  } {
    return impactOf(this, path)
  }

  syncManager() {
    return syncManager(this)
  }
  buildSyncPlan(): Promise<SyncPlan> {
    return buildSyncPlan(this)
  }
  async runSync(plan: SyncPlan, cb: SyncCallbacks): Promise<SyncReport> {
    return runSync(this, plan, cb)
  }
  async discardPending(): Promise<void> {
    return discardPending(this)
  }
  lastJournal() {
    return lastJournal(this)
  }
  async revertLastSync(): Promise<string[]> {
    return revertLastSync(this)
  }

  async exportZip(mode: "light" | "full", onProgress?: ProgressCb): Promise<Blob> {
    return exportZip(this, mode, onProgress)
  }
}
