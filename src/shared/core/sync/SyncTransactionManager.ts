import { PathGuard } from "@shared/infra/security/path-guard"
import { storage } from "@shared/infra/storage/db"
import type { OverlayVfs, SyncOp } from "@shared/infra/vfs/vfs-engine"
import { uid } from "@shared/lib/format"
import type { ManualDownload } from "@shared/types"
import { collectFiles, type InstanceVfs, isNotFound, type VfsStat } from "@shared/types/vfs"

export type PlannedOp = SyncOp & { id: number; include: boolean; unscanned: boolean }
export interface SyncPlan {
  ops: PlannedOp[]
  bytes: number
  warnings: string[]
}

export interface Conflict {
  opId: number
  path: string
  kind: "modified" | "appeared" | "missing"
  detail: string
}
export type ConflictDecision = "overwrite" | "skip"

export type JournalEntry =
  | { t: "mkdir"; path: string }
  | { t: "create"; path: string }
  | { t: "update"; path: string; backup: string }
  | { t: "delete"; path: string; backup: string; isDir: boolean }
  | { t: "rename"; from: string; to: string }

/** RollbackJournal: コミット済み操作を時系列で記録し、逆順に辿って補償する */
export interface RollbackJournal {
  txId: string
  instanceId: string
  startedAt: number
  status: "committing" | "committed" | "rolled-back"
  entries: JournalEntry[]
}

export interface SyncCallbacks {
  onPhase(phase: 1 | 2 | 3 | 4 | 5, message: string): void
  onProgress(done: number, total: number, current?: string): void
  /** フェーズ3: 外部変更検知。'abort' で同期中止 */
  onConflict(conflicts: Conflict[]): Promise<Record<number, ConflictDecision> | "abort">
}

export interface SyncReport {
  ok: boolean
  aborted?: string
  committed: number
  verified: number
  skipped: { path: string; reason: string }[]
  failed?: { path: string; error: string }
  rolledBack: boolean
  rollbackErrors: string[]
  manual: ManualDownload[]
  hashErrors: string[]
}

export interface SyncDeps {
  instanceId: string
  /** OPFS 退避スロット */
  rollbackStore: InstanceVfs
  hash(blob: Blob): Promise<{ sha1: string; sha512: string }>
  expectedHashes(path: string): { sha1?: string; sha512?: string } | undefined
  baseline(path: string): { size: number; lastModified: number } | undefined
  isScanned(dir: string): boolean
}

const journalKey = (instanceId: string) => `journal:${instanceId}`
const under = (p: string, d: string) => p === d || p.startsWith(`${d}/`)

/**
 * 2 フェーズトランザクション同期（FsaVfs 直接同期）
 *  1. プラン生成＆プレビュー  2. 事前ダウンロード＆ハッシュ全件検証  3. 外部変更の競合検知
 *  4. オリジナル退避＋コミット  5. 補償ロールバック
 */
export class SyncTransactionManager {
  constructor(
    private overlay: OverlayVfs,
    private base: InstanceVfs,
    private deps: SyncDeps,
  ) {}

  /** フェーズ1: VFS 差分を集計し、未スキャンフォルダ配下の操作を検出して既定で除外する */
  async plan(): Promise<SyncPlan> {
    const raw = await this.overlay.diff()
    const warnings: string[] = []
    let bytes = 0
    const ops: PlannedOp[] = raw.map((op, i) => {
      PathGuard.normalizeSafePath(op.path)
      if (op.kind === "rename") PathGuard.normalizeSafePath(op.from)
      const dir = op.kind === "delete" && op.isDir ? op.path : PathGuard.dirname(op.path)
      // 削除・上書き系は「アプリが一度も列挙していないフォルダ」を対象にしない
      const destructive = op.kind === "delete" || op.kind === "update" || op.kind === "rename"
      const unscanned =
        destructive &&
        dir !== "" &&
        !this.deps.isScanned(dir) &&
        !this.deps.isScanned(PathGuard.dirname(op.path))
      if (op.kind === "create" || op.kind === "update") bytes += op.size
      return { ...op, id: i, include: !unscanned, unscanned }
    })
    const n = ops.filter((o) => o.unscanned).length
    if (n)
      warnings.push(
        `未スキャンのフォルダに対する変更が ${n} 件あります。誤操作防止のため既定で除外しています。`,
      )
    return { ops, bytes, warnings }
  }

  private async stat(path: string): Promise<VfsStat | null> {
    try {
      return await this.base.stat(path)
    } catch (e) {
      if (isNotFound(e)) return null
      throw e
    }
  }

  private async saveJournal(j: RollbackJournal) {
    await storage.set("kv", journalKey(this.deps.instanceId), j)
  }

  static loadJournal(instanceId: string): Promise<RollbackJournal | undefined> {
    return storage.get<RollbackJournal>("kv", journalKey(instanceId))
  }

  private async backup(txId: string, n: number, path: string, isDir: boolean): Promise<string> {
    const ref = `${txId}/${n}`
    const store = this.deps.rollbackStore
    if (!isDir)
      await store.writeStream(
        ref,
        (await this.base.readBlob(path)).stream() as ReadableStream<Uint8Array>,
      )
    else {
      await store.mkdir(ref)
      for (const f of await collectFiles(this.base, path))
        await store.writeStream(
          `${ref}/${f.path.slice(path.length + 1)}`,
          (await this.base.readBlob(f.path)).stream() as ReadableStream<Uint8Array>,
        )
    }
    return ref
  }

  async run(plan: SyncPlan, cb: SyncCallbacks): Promise<SyncReport> {
    const report: SyncReport = {
      ok: false,
      committed: 0,
      verified: 0,
      skipped: [],
      rolledBack: false,
      rollbackErrors: [],
      manual: [],
      hashErrors: [],
    }
    let ops = plan.ops.filter((o) => o.include)
    for (const o of plan.ops)
      if (!o.include)
        report.skipped.push({
          path: o.path,
          reason: o.unscanned ? "未スキャンフォルダのため除外" : "ユーザーが除外",
        })

    // ── フェーズ2: 事前ダウンロード＆ハッシュ全件検証（実フォルダへは一切書き込まない）
    cb.onPhase(2, "必要なファイルを OPFS ステージングへ取得し、SHA-512 / SHA-1 を検証しています")
    const writes = ops.filter((o) => o.kind === "create" || o.kind === "update")
    const staged = new Map<number, Blob>()
    let i = 0
    for (const op of writes) {
      cb.onProgress(i++, writes.length, op.path)
      try {
        const blob = await this.overlay.readBlob(op.path) // remote は CDN から取得→検証→ステージング保存
        const expect = this.deps.expectedHashes(op.path)
        const h = await this.deps.hash(blob)
        if (expect?.sha512 && expect.sha512.toLowerCase() !== h.sha512)
          report.hashErrors.push(`${op.path}: SHA-512 不一致`)
        else if (expect?.sha1 && expect.sha1.toLowerCase() !== h.sha1)
          report.hashErrors.push(`${op.path}: SHA-1 不一致`)
        else {
          staged.set(op.id, blob)
          report.verified++
        }
      } catch (e) {
        const manual = (e as { item?: ManualDownload }).item
        if (manual) report.manual.push(manual)
        else report.hashErrors.push(`${op.path}: ${(e as Error).message}`)
      }
    }
    cb.onProgress(writes.length, writes.length)
    if (report.hashErrors.length || report.manual.length) {
      report.aborted =
        "事前ダウンロード／ハッシュ検証に失敗したファイルがあるため、同期を中止しました（実フォルダは未変更です）"
      return report
    }

    // ── フェーズ3: 外部変更の競合検知
    cb.onPhase(3, "実フォルダ側の外部変更を確認しています")
    const conflicts: Conflict[] = []
    for (const op of ops) {
      const src = op.kind === "rename" ? op.from : op.path
      const cur = await this.stat(src)
      const expected = this.deps.baseline(src) ?? this.overlay.baseFingerprint(src)
      if (op.kind === "create") {
        if (cur)
          conflicts.push({
            opId: op.id,
            path: op.path,
            kind: "appeared",
            detail: "同名ファイルが外部で作成されています",
          })
        continue
      }
      if (op.kind === "mkdir") continue
      if (!cur) {
        if (op.kind !== "delete")
          conflicts.push({
            opId: op.id,
            path: src,
            kind: "missing",
            detail: "対象ファイルが外部で削除・移動されています",
          })
        continue
      }
      if (
        cur.kind === "file" &&
        expected &&
        (cur.size !== expected.size || cur.lastModified !== expected.lastModified)
      ) {
        conflicts.push({
          opId: op.id,
          path: src,
          kind: "modified",
          detail: `読み込み後に変更されています（${expected.size}B → ${cur.size}B）`,
        })
      }
    }
    const skipIds = new Set<number>()
    if (conflicts.length) {
      const decision = await cb.onConflict(conflicts)
      if (decision === "abort") {
        report.aborted = "外部変更が検知されたため、同期を中止しました（実フォルダは未変更です）"
        return report
      }
      for (const c of conflicts) {
        if ((decision[c.opId] ?? "skip") === "skip") {
          skipIds.add(c.opId)
          report.skipped.push({ path: c.path, reason: `外部変更検知によりスキップ（${c.detail}）` })
        }
      }
    }
    ops = ops.filter((o) => !skipIds.has(o.id))

    // ── フェーズ4: オリジナル退避＋コミット（RollbackJournal を逐次永続化）
    cb.onPhase(4, "変更前データを退避し、実フォルダへ書き込んでいます")
    const txId = uid("tx-")
    const journal: RollbackJournal = {
      txId,
      instanceId: this.deps.instanceId,
      startedAt: Date.now(),
      status: "committing",
      entries: [],
    }
    await this.saveJournal(journal)
    let nBackup = 0
    const record = async (e: JournalEntry) => {
      journal.entries.push(e)
      await this.saveJournal(journal)
    }
    const removeWithBackup = async (path: string, st: VfsStat) => {
      const ref = await this.backup(txId, nBackup++, path, st.kind === "directory")
      await record({ t: "delete", path, backup: ref, isDir: st.kind === "directory" })
      await this.base.remove(path, { recursive: true })
    }
    const delDirs = ops.filter((o) => o.kind === "delete" && o.isDir).map((o) => o.path)
    const renames = ops.filter((o): o is PlannedOp & { kind: "rename" } => o.kind === "rename")
    const direct = renames.filter((r) => !delDirs.some((d) => under(r.path, d)))
    const viaTemp = renames.filter((r) => delDirs.some((d) => under(r.path, d)))
    const tmpDir = `.mcide-sync-tmp-${txId}`
    const total = ops.length
    let done = 0
    let current = ""
    try {
      const doRename = async (from: string, to: string) => {
        const exist = await this.stat(to)
        if (exist) await removeWithBackup(to, exist)
        await record({ t: "rename", from, to })
        await this.base.move(from, to)
      }
      for (const r of direct) {
        current = r.from
        await doRename(r.from, r.path)
        cb.onProgress(++done, total, r.path)
      }
      if (viaTemp.length) {
        await record({ t: "mkdir", path: tmpDir })
        await this.base.mkdir(tmpDir)
        for (let k = 0; k < viaTemp.length; k++) {
          current = viaTemp[k].from
          await doRename(viaTemp[k].from, `${tmpDir}/${k}`)
        }
      }
      for (const op of ops) {
        if (op.kind !== "delete") continue
        current = op.path
        const st = await this.stat(op.path)
        if (st) await removeWithBackup(op.path, st)
        cb.onProgress(++done, total, op.path)
      }
      for (const op of ops) {
        if (op.kind !== "mkdir") continue
        current = op.path
        if (!(await this.stat(op.path))) {
          await record({ t: "mkdir", path: op.path })
          await this.base.mkdir(op.path)
        }
        cb.onProgress(++done, total, op.path)
      }
      for (let k = 0; k < viaTemp.length; k++) {
        current = viaTemp[k].path
        await doRename(`${tmpDir}/${k}`, viaTemp[k].path)
        cb.onProgress(++done, total, viaTemp[k].path)
      }
      for (const op of ops) {
        if (op.kind !== "create" && op.kind !== "update") continue
        current = op.path
        const blob = staged.get(op.id)!
        const st = await this.stat(op.path)
        if (st?.kind === "directory") throw new Error(`書き込み先がフォルダです: ${op.path}`)
        if (st) {
          const ref = await this.backup(txId, nBackup++, op.path, false)
          await record({ t: "update", path: op.path, backup: ref })
        } else await record({ t: "create", path: op.path })
        await this.base.writeStream(op.path, blob.stream() as ReadableStream<Uint8Array>)
        cb.onProgress(++done, total, op.path)
      }
      if (viaTemp.length) await this.base.remove(tmpDir, { recursive: true }).catch(() => undefined)
      journal.status = "committed"
      await this.saveJournal(journal)
      report.ok = true
      report.committed = done
      return report
    } catch (e) {
      // ── フェーズ5: 補償ロールバック
      cb.onPhase(5, "書き込みエラーが発生したため、変更を巻き戻しています")
      report.failed = { path: current, error: (e as Error).message }
      report.rollbackErrors = await rollbackJournal(journal, this.base, this.deps.rollbackStore)
      report.rolledBack = true
      await this.saveJournal(journal)
      return report
    }
  }
}

/** RollbackJournal を逆順に辿り、新規作成を削除・退避済みデータから復元する */
export async function rollbackJournal(
  journal: RollbackJournal,
  base: InstanceVfs,
  store: InstanceVfs,
): Promise<string[]> {
  const errors: string[] = []
  for (let i = journal.entries.length - 1; i >= 0; i--) {
    const e = journal.entries[i]
    try {
      if (e.t === "create" || e.t === "mkdir") {
        if (await base.exists(e.path)) await base.remove(e.path, { recursive: true })
      } else if (e.t === "update") {
        await base.writeStream(
          e.path,
          (await store.readBlob(e.backup)).stream() as ReadableStream<Uint8Array>,
        )
      } else if (e.t === "delete") {
        if (e.isDir) {
          await base.mkdir(e.path)
          for (const f of await collectFiles(store, e.backup))
            await base.writeStream(
              `${e.path}/${f.path.slice(e.backup.length + 1)}`,
              (await store.readBlob(f.path)).stream() as ReadableStream<Uint8Array>,
            )
        } else
          await base.writeStream(
            e.path,
            (await store.readBlob(e.backup)).stream() as ReadableStream<Uint8Array>,
          )
      } else if (e.t === "rename") {
        if (await base.exists(e.to)) await base.move(e.to, e.from)
      }
    } catch (err) {
      errors.push(`${"path" in e ? e.path : e.from}: ${(err as Error).message}`)
    }
  }
  journal.status = "rolled-back"
  return errors
}
