import { storage } from "@shared/infra/storage/db"

export type CommandType =
  | "ADD_MOD"
  | "UPDATE_MOD"
  | "DISABLE_MOD"
  | "ENABLE_MOD"
  | "CREATE_FILE"
  | "EDIT_CONFIG"
  | "EDIT_SERVERS_DAT"
  | "MOVE_FILE"
  | "DELETE_FILE"
  | "CREATE_FOLDER"
  | "APPLY_MRPACK_META"
  | "BATCH"
  | "SNAPSHOT"
  | "SYNC"

export type UndoRecord =
  | { op: "remove"; path: string }
  | { op: "restore"; path: string; backup: string; isDir?: boolean }
  | { op: "move"; from: string; to: string }
  | { op: "unsoft"; path: string }
  | { op: "meta"; before: unknown }
  | {
      op: "remote"
      path: string
      ref: { downloads: string[]; size: number; sha1?: string; sha512?: string }
    }

export interface LogEvent {
  id: string
  instanceId: string
  seq: number
  ts: number
  type: CommandType
  label: string
  paths: string[]
  undo: UndoRecord[]
  undone: boolean
  undoable: boolean
  snapshotId?: string
  group?: string
}

/**
 * 直近の Undo 対象。スナップショットのマーカーは透過し、
 * Undo 不可イベント（実フォルダ同期 SYNC など）は「壁」として扱い、それより前へは遡らない。
 */
export function lastUndoableEvent(events: LogEvent[]): LogEvent | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.undone || e.type === "SNAPSHOT") continue
    return e.undoable ? e : undefined
  }
  return undefined
}

/** 任意地点復元の下限（これより前の地点へは EventLog では戻せない） */
export function undoBarrierSeq(events: LogEvent[]): number {
  let seq = 0
  for (const e of events) if (!e.undone && !e.undoable) seq = Math.max(seq, e.seq)
  return seq
}

const key = (instanceId: string, seq: number) => `${instanceId}|${String(seq).padStart(9, "0")}`

/** イベントソーシング用の時系列ログ（idb 永続化） */
export class EventLog {
  private events: LogEvent[] = []
  private loaded = false
  constructor(readonly instanceId: string) {}

  async load(): Promise<LogEvent[]> {
    if (!this.loaded) {
      this.events = (await storage.listPrefix<LogEvent>("events", `${this.instanceId}|`))
        .map((r) => r.value)
        .sort((a, b) => a.seq - b.seq)
      this.loaded = true
    }
    return this.events
  }

  list(): LogEvent[] {
    return this.events
  }

  nextSeq(): number {
    return (this.events[this.events.length - 1]?.seq ?? 0) + 1
  }

  async append(
    e: Omit<LogEvent, "id" | "instanceId" | "seq" | "ts" | "undone"> & { seq?: number },
  ): Promise<LogEvent> {
    await this.load()
    const seq = e.seq ?? this.nextSeq()
    const ev: LogEvent = {
      ...e,
      id: key(this.instanceId, seq),
      instanceId: this.instanceId,
      seq,
      ts: Date.now(),
      undone: false,
    }
    this.events.push(ev)
    await storage.set("events", ev.id, ev)
    return ev
  }

  async update(ev: LogEvent): Promise<void> {
    await storage.set("events", ev.id, ev)
  }

  lastUndoable(): LogEvent | undefined {
    return lastUndoableEvent(this.events)
  }

  async clear(): Promise<void> {
    this.events = []
    await storage.delPrefix("events", `${this.instanceId}|`)
  }
}
