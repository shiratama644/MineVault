import { PathGuard } from "@shared/infra/security/path-guard"
import type { CommandType, EventLog, LogEvent, UndoRecord } from "@shared/infra/vfs/event-log"
import type { OverlayVfs } from "@shared/infra/vfs/vfs-engine"
import { collectFiles, type InstanceVfs } from "@shared/types/vfs"

export type FileData = Blob | Uint8Array | string

export type VfsCommand =
  | { type: "ADD_MOD"; path: string; data: FileData; label?: string }
  | { type: "UPDATE_MOD"; oldPath: string; newPath: string; data: FileData; label?: string }
  | { type: "DISABLE_MOD"; path: string }
  | { type: "ENABLE_MOD"; path: string }
  | { type: "CREATE_FILE"; path: string; data: FileData; label?: string }
  | { type: "EDIT_CONFIG"; path: string; text: string }
  | { type: "EDIT_SERVERS_DAT"; path: string; data: Uint8Array; summary?: string }
  | { type: "MOVE_FILE"; from: string; to: string; label?: string }
  | { type: "DELETE_FILE"; path: string; label?: string }
  | { type: "CREATE_FOLDER"; path: string }
  | { type: "APPLY_MRPACK_META"; meta: unknown; label?: string }

export interface ChangeSet {
  written: string[]
  removed: string[]
  moved: [string, string][]
  meta: boolean
}

export interface Tx {
  write(path: string, data: FileData): Promise<void>
  move(from: string, to: string): Promise<void>
  remove(path: string): Promise<void>
  mkdir(path: string): Promise<void>
  setMeta(meta: unknown): Promise<void>
}

export class IrreversibleError extends Error {
  constructor(
    readonly path: string,
    readonly bytes: number,
  ) {
    super(`「${path}」は大きすぎるため Undo 用の退避を作成できません`)
    this.name = "IrreversibleError"
  }
}

export interface BusHooks {
  getMeta(): unknown
  setMeta(meta: unknown): Promise<void>
  onChange(change: ChangeSet, event: LogEvent, isUndo: boolean): void | Promise<void>
}

const MAX_UNDO_BYTES = 256 * 1024 * 1024
const base = (p: string) => PathGuard.basename(p)

function labelOf(cmd: VfsCommand): string {
  switch (cmd.type) {
    case "ADD_MOD":
      return cmd.label ?? `追加: ${base(cmd.path)}`
    case "UPDATE_MOD":
      return cmd.label ?? `更新: ${base(cmd.oldPath)} → ${base(cmd.newPath)}`
    case "DISABLE_MOD":
      return `無効化: ${base(cmd.path)}`
    case "ENABLE_MOD":
      return `有効化: ${base(cmd.path).replace(/\.disabled$/, "")}`
    case "CREATE_FILE":
      return cmd.label ?? `ファイル作成: ${cmd.path}`
    case "EDIT_CONFIG":
      return `設定を編集: ${cmd.path}`
    case "EDIT_SERVERS_DAT":
      return `サーバーリストを編集${cmd.summary ? `（${cmd.summary}）` : ""}`
    case "MOVE_FILE":
      return cmd.label ?? `移動: ${cmd.from} → ${cmd.to}`
    case "DELETE_FILE":
      return cmd.label ?? `削除: ${cmd.path}`
    case "CREATE_FOLDER":
      return `フォルダ作成: ${cmd.path}`
    case "APPLY_MRPACK_META":
      return cmd.label ?? ".mrpack メタ情報を適用"
  }
}

/**
 * 統一コマンドバス。すべてのファイル変更は必ずここを通り、
 * PathGuard 検証 → Undo 用退避 → VFS 反映 → EventLog 追記 → 変更通知 の順で処理する。
 */
export class VfsCommandBus {
  private chain: Promise<unknown> = Promise.resolve()

  constructor(
    private vfs: InstanceVfs,
    readonly log: EventLog,
    private undoStore: InstanceVfs,
    private hooks: BusHooks,
  ) {}

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn)
    this.chain = run.catch(() => undefined)
    return run
  }

  private makeTx(
    eventKey: string,
    undo: UndoRecord[],
    change: ChangeSet,
    allowIrreversible: boolean,
    flags: { irreversible: boolean },
  ): Tx {
    let nBackup = 0
    const vfs = this.vfs
    const backupFile = async (path: string): Promise<string> => {
      const ref = `${eventKey}/${nBackup++}`
      await this.undoStore.writeStream(
        ref,
        (await vfs.readBlob(path)).stream() as ReadableStream<Uint8Array>,
      )
      return ref
    }
    return {
      write: async (path, data) => {
        const p = PathGuard.normalizeSafePath(path)
        const wref = (vfs as Partial<OverlayVfs>).remoteRef?.call(vfs, p)
        if (wref) undo.push({ op: "remote", path: p, ref: wref })
        else if (await vfs.exists(p)) {
          const st = await vfs.stat(p)
          if (st.kind === "directory") throw new Error(`フォルダは上書きできません: ${p}`)
          if (st.size > MAX_UNDO_BYTES && !allowIrreversible)
            throw new IrreversibleError(p, st.size)
          if (st.size > MAX_UNDO_BYTES) flags.irreversible = true
          else undo.push({ op: "restore", path: p, backup: await backupFile(p) })
        } else undo.push({ op: "remove", path: p })
        if (data instanceof Blob)
          await vfs.writeStream(p, data.stream() as ReadableStream<Uint8Array>)
        else if (typeof data === "string") await vfs.writeText(p, data)
        else await vfs.writeBytes(p, data)
        change.written.push(p)
      },
      move: async (from, to) => {
        const f = PathGuard.normalizeSafePath(from)
        const t = PathGuard.normalizeSafePath(to)
        await vfs.move(f, t)
        undo.push({ op: "move", from: t, to: f })
        change.moved.push([f, t])
      },
      remove: async (path) => {
        const p = PathGuard.normalizeSafePath(path)
        const rref = (vfs as Partial<OverlayVfs>).remoteRef?.call(vfs, p)
        if (rref) {
          // 未取得の参照ノードは実体を落とさず、参照情報のみ退避する
          await vfs.remove(p)
          undo.push({ op: "remote", path: p, ref: rref })
          change.removed.push(p)
          return
        }
        const st = await vfs.stat(p)
        const soft = (vfs as Partial<OverlayVfs>).softRemove
        if (soft && (await soft.call(vfs, p))) {
          undo.push({ op: "unsoft", path: p })
          change.removed.push(p)
          return
        }
        if (st.kind === "file") {
          if (st.size > MAX_UNDO_BYTES && !allowIrreversible)
            throw new IrreversibleError(p, st.size)
          if (st.size > MAX_UNDO_BYTES) flags.irreversible = true
          else undo.push({ op: "restore", path: p, backup: await backupFile(p) })
          await vfs.remove(p)
        } else {
          const files = await collectFiles(vfs, p, (e) => !!e.remote)
          const total = files.reduce((s, f) => s + f.size, 0)
          if (total > MAX_UNDO_BYTES && !allowIrreversible) throw new IrreversibleError(p, total)
          if (total > MAX_UNDO_BYTES) flags.irreversible = true
          else {
            const ref = `${eventKey}/${nBackup++}`
            for (const f of files)
              await this.undoStore.writeStream(
                `${ref}/${f.path.slice(p.length + 1)}`,
                (await vfs.readBlob(f.path)).stream() as ReadableStream<Uint8Array>,
              )
            if (!files.length) await this.undoStore.mkdir(ref)
            undo.push({ op: "restore", path: p, backup: ref, isDir: true })
          }
          await vfs.remove(p, { recursive: true })
        }
        change.removed.push(p)
      },
      mkdir: async (path) => {
        const p = PathGuard.normalizeSafePath(path)
        if (await vfs.exists(p)) return
        await vfs.mkdir(p)
        undo.push({ op: "remove", path: p })
        change.written.push(p)
      },
      setMeta: async (meta) => {
        undo.push({ op: "meta", before: structuredClone(this.hooks.getMeta()) })
        await this.hooks.setMeta(meta)
        change.meta = true
      },
    }
  }

  /** 複数操作を 1 イベントとして記録する（一括更新・復元・ワールド復元など） */
  batch(
    type: CommandType,
    label: string,
    fn: (tx: Tx) => Promise<void>,
    opts: { allowIrreversible?: boolean; group?: string; snapshotId?: string } = {},
  ): Promise<LogEvent> {
    return this.serial(async () => {
      await this.log.load()
      const seq = this.log.nextSeq()
      const eventKey = `${this.log.instanceId}/${seq}`
      const undo: UndoRecord[] = []
      const change: ChangeSet = { written: [], removed: [], moved: [], meta: false }
      const flags = { irreversible: false }
      const tx = this.makeTx(eventKey, undo, change, !!opts.allowIrreversible, flags)
      let failure: unknown
      try {
        await fn(tx)
      } catch (e) {
        failure = e
      }
      if (failure) {
        // 途中失敗時は適用済みの操作を補償して原状回復する
        await this.applyUndo(undo, { written: [], removed: [], moved: [], meta: false }).catch(
          () => undefined,
        )
        throw failure
      }
      const paths = [...new Set([...change.written, ...change.removed, ...change.moved.flat()])]
      const ev = await this.log.append({
        seq,
        type,
        label,
        paths,
        undo,
        undoable: !flags.irreversible,
        group: opts.group,
        snapshotId: opts.snapshotId,
      })
      await this.hooks.onChange(change, ev, false)
      return ev
    })
  }

  execute(
    cmd: VfsCommand,
    opts: { allowIrreversible?: boolean; group?: string } = {},
  ): Promise<LogEvent> {
    return this.batch(
      cmd.type,
      labelOf(cmd),
      async (tx) => {
        switch (cmd.type) {
          case "ADD_MOD":
          case "CREATE_FILE":
            await tx.write(cmd.path, cmd.data)
            break
          case "UPDATE_MOD":
            if (cmd.oldPath !== cmd.newPath) await tx.remove(cmd.oldPath)
            await tx.write(cmd.newPath, cmd.data)
            break
          case "DISABLE_MOD":
            await tx.move(cmd.path, `${cmd.path}.disabled`)
            break
          case "ENABLE_MOD":
            await tx.move(cmd.path, cmd.path.replace(/\.disabled$/, ""))
            break
          case "EDIT_CONFIG":
            await tx.write(cmd.path, cmd.text)
            break
          case "EDIT_SERVERS_DAT":
            await tx.write(cmd.path, cmd.data)
            break
          case "MOVE_FILE":
            await tx.move(cmd.from, cmd.to)
            break
          case "DELETE_FILE":
            await tx.remove(cmd.path)
            break
          case "CREATE_FOLDER":
            await tx.mkdir(cmd.path)
            break
          case "APPLY_MRPACK_META":
            await tx.setMeta(cmd.meta)
            break
        }
      },
      opts,
    )
  }

  private async applyUndo(undo: UndoRecord[], change: ChangeSet): Promise<void> {
    const vfs = this.vfs
    for (let i = undo.length - 1; i >= 0; i--) {
      const r = undo[i]
      if (r.op === "remove") {
        if (await vfs.exists(r.path)) await vfs.remove(r.path, { recursive: true })
        change.removed.push(r.path)
      } else if (r.op === "restore") {
        if (r.isDir) {
          await vfs.mkdir(r.path)
          for (const f of await collectFiles(this.undoStore, r.backup)) {
            await vfs.writeStream(
              `${r.path}/${f.path.slice(r.backup.length + 1)}`,
              (await this.undoStore.readBlob(f.path)).stream() as ReadableStream<Uint8Array>,
            )
          }
        } else
          await vfs.writeStream(
            r.path,
            (await this.undoStore.readBlob(r.backup)).stream() as ReadableStream<Uint8Array>,
          )
        change.written.push(r.path)
      } else if (r.op === "move") {
        await vfs.move(r.from, r.to)
        change.moved.push([r.from, r.to])
      } else if (r.op === "unsoft") {
        ;(vfs as unknown as OverlayVfs).undoSoftRemove(r.path)
        change.written.push(r.path)
      } else if (r.op === "meta") {
        await this.hooks.setMeta(r.before)
        change.meta = true
      } else if (r.op === "remote") {
        if (await vfs.exists(r.path)) await vfs.remove(r.path)
        ;(vfs as unknown as OverlayVfs).setRemote(r.path, r.ref)
        change.written.push(r.path)
      }
    }
  }

  private async undoEvent(ev: LogEvent): Promise<void> {
    const change: ChangeSet = { written: [], removed: [], moved: [], meta: false }
    await this.applyUndo(ev.undo, change)
    ev.undone = true
    await this.log.update(ev)
    await this.undoStore
      .remove(`${this.log.instanceId}/${ev.seq}`, { recursive: true })
      .catch(() => undefined)
    await this.hooks.onChange(change, ev, true)
  }

  /** 直近操作の Undo */
  undoLast(): Promise<LogEvent | null> {
    return this.serial(async () => {
      await this.log.load()
      const ev = this.log.lastUndoable()
      if (!ev) return null
      await this.undoEvent(ev)
      return ev
    })
  }

  /** タイムライン上の任意地点（seq 直後の状態）まで新しい順に巻き戻す */
  restoreTo(seq: number): Promise<number> {
    return this.serial(async () => {
      const events = (await this.log.load())
        .filter((e) => e.seq > seq && !e.undone)
        .sort((a, b) => b.seq - a.seq)
      const blocker = events.find((e) => !e.undoable)
      if (blocker)
        throw new Error(
          `「${blocker.label}」は Undo 不可のため、この地点へは復元できません（スナップショット復元をご利用ください）`,
        )
      for (const ev of events) await this.undoEvent(ev)
      return events.length
    })
  }

  /** メタ用途のマーカーイベント（スナップショット作成・同期完了）を記録する */
  async mark(
    type: "SNAPSHOT" | "SYNC",
    label: string,
    snapshotId?: string,
    undoable = true,
  ): Promise<LogEvent> {
    await this.log.load()
    return this.log.append({ type, label, paths: [], undo: [], undoable, snapshotId })
  }
}
