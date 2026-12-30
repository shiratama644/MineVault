import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { PathGuard } from "@shared/infra/security/path-guard"
import type { LogEvent } from "@shared/infra/vfs/event-log"
import type { SnapshotMeta, SnapshotReason } from "@shared/infra/vfs/snapshot-manager"
import type { ChangeSet, VfsCommand } from "@shared/infra/vfs/vfs-commands"
import { categoryOfPath, isContentFile } from "@shared/types"

/** コマンド実行の履歴・Undo・スナップショットと変更追従 */
const under = (k: string, p: string) => k === p || k.startsWith(`${p}/`)
function rekey<T>(rec: Record<string, T>, from: string, to: string) {
  for (const k of Object.keys(rec)) {
    if (under(k, from)) {
      rec[to + k.slice(from.length)] = rec[k]
      delete rec[k]
    }
  }
}
function dropKeys<T>(rec: Record<string, T>, p: string) {
  for (const k of Object.keys(rec)) if (under(k, p)) delete rec[k]
}

// ── コマンド実行と変更追従
export async function onChange(session: InstanceSession, c: ChangeSet): Promise<void> {
  const st = session.state
  for (const [f, t] of c.moved) {
    for (const rec of [
      session.meta.bindings,
      session.meta.unknown,
      session.meta.mrpackFiles,
      session.meta.scopes,
    ] as Record<string, unknown>[])
      rekey(rec, f, t)
    rekey(st.modMeta, f, t)
    rekey(st.packMeta, f, t)
    rekey(st.updates, f, t)
    rekey(session.loaderHints, f, t)
    const old = st.nodes[f]
    if (old?.fingerprint.sha512)
      session.knownHashes.set(t, { sha1: old.fingerprint.sha1!, sha512: old.fingerprint.sha512 })
    dropKeys(st.nodes, f)
  }
  for (const p of c.removed) {
    dropKeys(st.nodes, p)
    dropKeys(st.modMeta, p)
    dropKeys(st.packMeta, p)
    dropKeys(st.updates, p)
    dropKeys(session.loaderHints, p)
  }
  for (const p of [...c.written, ...c.moved.map((m) => m[1])]) {
    if (p === "config/fabric_loader_dependencies.json") await session.loadOverrides()
    const cat = categoryOfPath(p)
    if (!cat) continue
    try {
      const s = await session.vfs.stat(p)
      const name = PathGuard.basename(p)
      if (!isContentFile(cat.category, name, s.kind)) continue
      if (!c.moved.some((m) => m[1] === p)) {
        delete st.modMeta[p]
        delete st.packMeta[p]
      }
      const node = session.makeNode(
        { ...s, name, path: p, remote: session.vfs.isRemote(p) },
        cat.category,
        cat.worldId,
      )
      st.nodes[p] = node
      session.enqueue(node, 0)
    } catch {
      delete st.nodes[p]
    }
  }
  await session.saveMeta()
  st.events = [...session.log.list()]
  session.touch("nodes", "modMeta", "packMeta", "updates", "events", "pendingCount")
  session.settle()
}

export function exec(
  session: InstanceSession,
  cmd: VfsCommand,
  opts?: { allowIrreversible?: boolean; group?: string },
): Promise<LogEvent> {
  return session.bus.execute(cmd, opts)
}

export async function undo(session: InstanceSession): Promise<LogEvent | null> {
  const ev = await session.bus.undoLast()
  session.state.events = [...session.log.list()]
  session.touch("events")
  return ev
}

export async function restoreTo(session: InstanceSession, seq: number): Promise<number> {
  const n = await session.bus.restoreTo(seq)
  session.state.events = [...session.log.list()]
  session.touch("events")
  return n
}

export async function snapshot(
  session: InstanceSession,
  label: string,
  reason: SnapshotReason,
  paths: string[],
  scopeDirs: string[],
): Promise<SnapshotMeta> {
  const snap = await session.snapshots.create(
    label,
    reason,
    paths.filter((p) => !session.vfs.isRemote(p)),
    scopeDirs,
    session.log.nextSeq() - 1,
  )
  await session.bus.mark("SNAPSHOT", `自動スナップショット: ${label}`, snap.id)
  session.state.events = [...session.log.list()]
  session.touch("events")
  return snap
}

export async function restoreSnapshot(session: InstanceSession, snap: SnapshotMeta) {
  const r = await session.snapshots.restore(snap, session.bus)
  await session.rescan()
  return r
}
