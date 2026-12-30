import { PathGuard } from "@/lib/security/path-guard"
import { type ContentCategory, categoryOfPath, isContentFile, type VfsNode } from "@/types"
import { isNotFound, type VfsEntry } from "@/types/vfs"
import type { InstanceSession } from "./InstanceSession"

/** セッションのファイル列挙と FS ノード（VfsNode）の組み立て */
export function makeNode(
  s: InstanceSession,
  e: VfsEntry,
  category: ContentCategory,
  worldId?: string,
): VfsNode {
  const prev = s.state.nodes[e.path]
  const same =
    prev && prev.fingerprint.size === e.size && prev.fingerprint.lastModified === e.lastModified
  const ref = s.vfs.remoteRef(e.path)
  const known = s.knownHashes.get(e.path)
  const dirty = s.vfs.dirtyStateOf(e.path)
  const rec = s.state.record
  const inDisabledDir = /\/datapacks\.disabled\//.test(e.path)
  return {
    id: e.path,
    path: e.path,
    name: e.name,
    kind: e.kind,
    childrenLoaded: false,
    dirtyState: dirty,
    originalPath: s.vfs.originalPathOf(e.path),
    isDisabledMod: e.name.endsWith(".disabled") || inDisabledDir,
    sourceType: ref
      ? "remote"
      : dirty !== "clean" && s.vfs.staged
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
    modrinth: s.meta.bindings[e.path],
    mrpackMeta: s.meta.mrpackFiles[e.path],
    unknownState: s.meta.unknown[e.path],
    overrideScope: s.meta.scopes[e.path],
    category,
    worldId,
  }
}

export function refreshNodeMeta(s: InstanceSession, path: string) {
  const n = s.state.nodes[path]
  if (!n) return
  s.state.nodes[path] = {
    ...n,
    modrinth: s.meta.bindings[path],
    mrpackMeta: s.meta.mrpackFiles[path],
    unknownState: s.meta.unknown[path],
    overrideScope: s.meta.scopes[path],
    dirtyState: s.vfs.dirtyStateOf(path),
    originalPath: s.vfs.originalPathOf(path),
  }
  s.touch("nodes")
}

export async function scanDir(
  s: InstanceSession,
  dir: string,
  category: ContentCategory,
  worldId?: string,
): Promise<VfsNode[]> {
  let entries: VfsEntry[] = []
  try {
    entries = await s.vfs.list(dir)
  } catch (e) {
    if (!isNotFound(e)) throw e
  }
  s.scanned.add(dir)
  const keep = new Set<string>()
  const out: VfsNode[] = []
  for (const e of entries) {
    if (!isContentFile(category, e.name, e.kind)) continue
    keep.add(e.path)
    const node = s.makeNode(e, category, worldId)
    s.state.nodes[e.path] = node
    out.push(node)
    if (!e.remote && e.kind === "file" && s.vfs.dirtyStateOf(e.path) === "clean")
      s.baseline.set(e.path, { size: e.size, lastModified: e.lastModified })
  }
  for (const p of Object.keys(s.state.nodes))
    if (PathGuard.dirname(p) === dir && !keep.has(p)) delete s.state.nodes[p]
  s.touch("nodes")
  return out
}

export function markScanned(s: InstanceSession, dir: string) {
  s.scanned.add(dir)
}

export async function rescan(s: InstanceSession): Promise<void> {
  s.state.rootEntries = await s.vfs.list("")
  for (const dir of [...s.scanned]) {
    const c = categoryOfPath(`${dir}/x`)
    if (c) for (const n of await s.scanDir(dir, c.category, c.worldId)) s.enqueue(n)
  }
  s.touch("rootEntries")
  s.settle()
}
