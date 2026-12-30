import { OpfsVfs } from "@/lib/adapters/HandleVfs"
import { buildZip, type ZipBuildEntry } from "@/lib/adapters/zipExport"
import { AnalysisQueue, type QueueProgress } from "@/lib/core/analysis/AnalysisQueue"
import type { DependencyOverrides, EngineInput, EngineMod } from "@/lib/core/deps/engine"
import type { MrVersion, ProjectLite } from "@/lib/core/modrinth/api"
import { downloadVerified, hashBlob } from "@/lib/core/modrinth/download"
import type { DryRunReport, InstalledRef, PlanItem, PlanRoot } from "@/lib/core/modrinth/resolver"
import {
  rollbackJournal,
  type SyncCallbacks,
  type SyncPlan,
  type SyncReport,
  SyncTransactionManager,
} from "@/lib/core/sync/SyncTransactionManager"
import { storage } from "@/lib/storage/db"
import { EventLog, type LogEvent } from "@/lib/vfs/event-log"
import { SnapshotManager, type SnapshotMeta, type SnapshotReason } from "@/lib/vfs/snapshot-manager"
import { type ChangeSet, type VfsCommand, VfsCommandBus } from "@/lib/vfs/vfs-commands"
import { emptyOverlayState, type OverlayState, OverlayVfs } from "@/lib/vfs/vfs-engine"
import { POOL_SIZE } from "@/lib/workers/pool"
import {
  type ContentCategory,
  type Diagnostic,
  type InstanceRecord,
  MRPACK_SIDE_DIR,
  type UnknownState,
  type VersionType,
  type VfsNode,
} from "@/types"
import { type InstanceVfs, type ProgressCb, type VfsEntry, walkFiles } from "@/types/vfs"
import { applyMeta, boost, cacheKey, enqueue, loadOverrides, localIcon } from "./analysis"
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
} from "./content"
import { engineInput, engineMods, installedRefs, recomputeDiagnostics } from "./diagnostics"
import { exec, onChange, restoreSnapshot, restoreTo, snapshot, undo } from "./history"
import { checkUpdates, identify } from "./identify"
import { runSettle, settle, stage2, start } from "./pipeline"
import { applyPlan, planInstall, planUpdates, simulatePlan } from "./plan"
import { makeNode, markScanned, refreshNodeMeta, rescan, scanDir } from "./scan"
import {
  type ApplyResult,
  DEFAULT_EXCLUDES,
  emptyMeta,
  type InstanceMetaDoc,
  type MetaRecord,
  type SessionState,
} from "./types"

export * from "./types"

/** 1 インスタンス分の実行時セッション（VFS・コマンドバス・解析パイプライン・Modrinth 連携を束ねる） */
export class InstanceSession {
  readonly id: string
  vfs!: OverlayVfs
  bus!: VfsCommandBus
  log!: EventLog
  snapshots!: SnapshotManager
  readonly queue: AnalysisQueue
  meta: InstanceMetaDoc = emptyMeta()
  state: SessionState
  allowedTypes: VersionType[] = ["release", "beta", "alpha"]

  dirty = new Set<keyof SessionState>()
  flushTimer: ReturnType<typeof setTimeout> | null = null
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

  async onChange(c: ChangeSet): Promise<void> {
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

  // ── 2 フェーズ同期（FSA）
  syncManager() {
    return new SyncTransactionManager(this.vfs, this.base, {
      instanceId: this.id,
      rollbackStore: this.rollbackStore,
      hash: (blob) => hashBlob(blob, { urgent: true }),
      expectedHashes: (path) => {
        const n = this.state.nodes[path]
        const k = this.knownHashes.get(path)
        return n?.modrinth && k ? k : this.vfs.remoteRef(path)
      },
      baseline: (path) => this.baseline.get(path),
      isScanned: (dir) => this.scanned.has(dir),
    })
  }
  buildSyncPlan(): Promise<SyncPlan> {
    return this.syncManager().plan()
  }
  async runSync(plan: SyncPlan, cb: SyncCallbacks): Promise<SyncReport> {
    const report = await this.syncManager().run(plan, cb)
    if (report.ok) {
      await this.vfs.reset()
      this.baseline.clear()
      await this.bus.mark("SYNC", `実フォルダへ同期（${report.committed} 件）`, undefined, false)
      this.state.events = [...this.log.list()]
      await this.rescan()
    }
    if (report.rolledBack) {
      // ロールバックで書き戻したファイルは更新日時が変わるため、基準の指紋を取り直す
      await this.vfs.refreshBaseFingerprints()
      this.baseline.clear()
    }
    this.touch("pendingCount", "events", "nodes")
    return report
  }
  async discardPending(): Promise<void> {
    await this.vfs.reset()
    await this.rescan()
    this.touch("pendingCount")
  }
  lastJournal() {
    return SyncTransactionManager.loadJournal(this.id)
  }
  /** 直前の同期（または中断された同期）を RollbackJournal から巻き戻す */
  async revertLastSync(): Promise<string[]> {
    const j = await this.lastJournal()
    if (!j || j.status === "rolled-back") return ["取り消せる同期がありません"]
    const wasCommitted = j.status === "committed"
    const errors = await rollbackJournal(j, this.base, this.rollbackStore)
    await storage.set("kv", `journal:${this.id}`, j)
    if (wasCommitted && !errors.length) {
      // 同期ごと巻き戻したので、その同期に含まれていた操作を「取り消し済み」として履歴と実状態を一致させる
      const evs = this.log.list()
      let i = evs.length - 1
      while (i >= 0 && !(evs[i].type === "SYNC" && !evs[i].undone)) i--
      for (let k = i; k >= 0; k--) {
        const e = evs[k]
        if (k !== i && e.type === "SYNC" && !e.undone) break
        if (!e.undone) {
          e.undone = true
          await this.log.update(e)
        }
      }
      this.state.events = [...evs]
      this.touch("events")
    }
    this.baseline.clear()
    await this.rescan()
    return errors
  }

  /** 通常ZIPエクスポート（軽量パックモード = 除外プリセット適用 / フルバックアップ） */
  async exportZip(mode: "light" | "full", onProgress?: ProgressCb): Promise<Blob> {
    const entries: ZipBuildEntry[] = []
    const skip = (e: VfsEntry) =>
      e.path === MRPACK_SIDE_DIR || (mode === "light" && DEFAULT_EXCLUDES.includes(e.path))
    for await (const f of walkFiles(this.vfs, "", skip))
      entries.push({ name: f.path, blob: await this.vfs.readBlob(f.path) })
    return buildZip(entries, onProgress)
  }
}
