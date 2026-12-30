import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { PathGuard } from "@shared/infra/security/path-guard"
import { type ContentCategory, categoryOfPath, isContentFile, type VfsNode } from "@shared/types"
import { isNotFound, type VfsEntry } from "@shared/types/vfs"

/** セッションのファイル列挙と FS ノード（VfsNode）の組み立て */
export function makeNode(
  session: InstanceSession,
  e: VfsEntry,
  category: ContentCategory,
  worldId?: string,
): VfsNode {
  const prev = session.state.nodes[e.path]
  const same =
    prev && prev.fingerprint.size === e.size && prev.fingerprint.lastModified === e.lastModified
  const ref = session.vfs.remoteRef(e.path)
  const known = session.knownHashes.get(e.path)
  const dirty = session.vfs.dirtyStateOf(e.path)
  const rec = session.state.record
  const inDisabledDir = /\/datapacks\.disabled\//.test(e.path)
  return {
    id: e.path,
    path: e.path,
    name: e.name,
    kind: e.kind,
    childrenLoaded: false,
    dirtyState: dirty,
    originalPath: session.vfs.originalPathOf(e.path),
    isDisabledMod: e.name.endsWith(".disabled") || inDisabledDir,
    sourceType: ref
      ? "remote"
      : dirty !== "clean" && session.vfs.staged
        ? "opfs"
        : rec.backend === "fsa"
          ? "fsa"
          : rec.storageKind === "memory"
            ? "memory"
            : rec.origin === "mrpack"
              ? "mrpack"
              : rec.origin === "zip"
                ? "zip"
                : "opfs",
    fingerprint: {
      size: e.size,
      lastModified: e.lastModified,
      sha1: ref?.sha1 ?? known?.sha1 ?? (same ? prev.fingerprint.sha1 : undefined),
      sha512: ref?.sha512 ?? known?.sha512 ?? (same ? prev.fingerprint.sha512 : undefined),
    },
    modrinth: session.meta.bindings[e.path],
    mrpackMeta: session.meta.mrpackFiles[e.path],
    unknownState: session.meta.unknown[e.path],
    overrideScope: session.meta.scopes[e.path],
    category,
    worldId,
  }
}

export function refreshNodeMeta(session: InstanceSession, path: string) {
  const n = session.state.nodes[path]
  if (!n) return
  session.state.nodes[path] = {
    ...n,
    modrinth: session.meta.bindings[path],
    mrpackMeta: session.meta.mrpackFiles[path],
    unknownState: session.meta.unknown[path],
    overrideScope: session.meta.scopes[path],
    dirtyState: session.vfs.dirtyStateOf(path),
    originalPath: session.vfs.originalPathOf(path),
  }
  session.touch("nodes")
}

export async function scanDir(
  session: InstanceSession,
  dir: string,
  category: ContentCategory,
  worldId?: string,
): Promise<VfsNode[]> {
  let entries: VfsEntry[] = []
  try {
    entries = await session.vfs.list(dir)
  } catch (e) {
    if (!isNotFound(e)) throw e
  }
  session.scanned.add(dir)
  const keep = new Set<string>()
  const out: VfsNode[] = []
  for (const e of entries) {
    if (!isContentFile(category, e.name, e.kind)) continue
    keep.add(e.path)
    const node = session.makeNode(e, category, worldId)
    session.state.nodes[e.path] = node
    out.push(node)
    if (!e.remote && e.kind === "file" && session.vfs.dirtyStateOf(e.path) === "clean")
      session.baseline.set(e.path, { size: e.size, lastModified: e.lastModified })
  }
  for (const p of Object.keys(session.state.nodes))
    if (PathGuard.dirname(p) === dir && !keep.has(p)) delete session.state.nodes[p]
  session.touch("nodes")
  return out
}

export function markScanned(session: InstanceSession, dir: string) {
  session.scanned.add(dir)
}

export async function rescan(session: InstanceSession): Promise<void> {
  session.state.rootEntries = await session.vfs.list("")
  for (const dir of [...session.scanned]) {
    const c = categoryOfPath(`${dir}/x`)
    if (c) for (const n of await session.scanDir(dir, c.category, c.worldId)) session.enqueue(n)
  }
  session.touch("rootEntries")
  session.settle()
}
