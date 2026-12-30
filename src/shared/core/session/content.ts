import { type MrVersion, modrinth, type ProjectLite, toBinding } from "@shared/core/modrinth/api"
import { downloadVerified, hashBlob } from "@shared/core/modrinth/download"
import { modrinthDependents, type PlanRoot } from "@shared/core/modrinth/resolver"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import { PathGuard } from "@shared/infra/security/path-guard"
import { reverseDependents } from "@shared/lib/deps/engine"
import type { ContentCategory, InstanceRecord, UnknownState, VfsNode } from "@shared/types"

/** 個別コンテンツの有効化・削除・導入・設定変更 */
/** 有効 / 無効切替（.jar ⇄ .jar.disabled、フォルダ型データパックは datapacks.disabled/ へ退避） */
export async function toggle(session: InstanceSession, path: string): Promise<void> {
  const n = session.state.nodes[path]
  if (!n) return
  if (n.kind === "directory" && n.category === "datapacks") {
    const dir = PathGuard.dirname(path)
    const to = dir.endsWith(".disabled")
      ? `${dir.replace(/\.disabled$/, "")}/${n.name}`
      : `${dir}.disabled/${n.name}`
    session.scanned.add(PathGuard.dirname(to))
    await session.exec({
      type: "MOVE_FILE",
      from: path,
      to,
      label: `${n.isDisabledMod ? "有効化" : "無効化"}: ${n.name}`,
    })
    return
  }
  await session.exec(
    n.name.endsWith(".disabled") ? { type: "ENABLE_MOD", path } : { type: "DISABLE_MOD", path },
  )
}

/** 削除（事前に自動スナップショットを作成） */
export async function removeContent(
  session: InstanceSession,
  paths: string[],
  label: string,
): Promise<void> {
  const files = paths.filter((p) => session.state.nodes[p]?.kind === "file")
  if (files.length)
    await session.snapshot(label, "delete", files, [
      ...new Set(files.map((p) => PathGuard.dirname(p))),
    ])
  for (const p of paths) await session.exec({ type: "DELETE_FILE", path: p })
}

export async function setPinned(session: InstanceSession, path: string, pinned: boolean) {
  const b = session.meta.bindings[path]
  if (!b) return
  session.meta.bindings[path] = { ...b, pinned }
  if (pinned) delete session.state.updates[path]
  await session.saveMeta()
  session.refreshNodeMeta(path)
  session.touch("updates")
  if (!pinned) void session.checkUpdates()
}

export async function setUnknownState(
  session: InstanceSession,
  paths: string[],
  state: UnknownState,
) {
  for (const p of paths) {
    session.meta.unknown[p] = state
    session.refreshNodeMeta(p)
  }
  await session.saveMeta()
}

export async function setLoader(
  session: InstanceSession,
  version: string | null,
  mode: InstanceRecord["loaderMode"],
) {
  await session.saveRecord({
    loaderVersion: mode === "detected" ? (session.state.record.detectedLoader ?? null) : version,
    loaderMode: mode,
  })
  await session.recomputeDiagnostics()
}

export async function setJava(session: InstanceSession, javaVersion: number) {
  await session.saveRecord({ javaVersion })
  await session.recomputeDiagnostics()
}

export function findByProject(
  session: InstanceSession,
  projectId: string,
  category: ContentCategory,
  worldId?: string,
): VfsNode | undefined {
  return Object.values(session.state.nodes).find(
    (n) =>
      n.modrinth?.projectId === projectId &&
      n.category === category &&
      (category !== "datapacks" || n.worldId === worldId),
  )
}

export function destDir(category: ContentCategory, worldId?: string): string {
  return category === "datapacks"
    ? worldId
      ? `saves/${worldId}/datapacks`
      : "datapacks"
    : category
}

/** CDN から取得 → SHA-512/SHA-1 検証 → コマンドバス経由で配置 */
export async function installVersion(
  session: InstanceSession,
  project: ProjectLite,
  version: MrVersion,
  file: { url: string; filename: string; hashes: { sha1: string; sha512: string } },
  category: ContentCategory,
  opts: { worldId?: string; replacePath?: string; group?: string; manualBlob?: Blob } = {},
): Promise<string> {
  const dir = session.destDir(category, opts.worldId)
  const existing =
    opts.replacePath ?? session.findByProject(project.id, category, opts.worldId)?.path
  const disabled = !!existing?.endsWith(".disabled")
  const fileName = PathGuard.basename(PathGuard.normalizeSafePath(file.filename))
  const newPath = PathGuard.resolveWithin(dir, `${fileName}${disabled ? ".disabled" : ""}`)
  const dl = opts.manualBlob
    ? { blob: opts.manualBlob, dispose: async () => undefined }
    : await downloadVerified([file.url], file.hashes, newPath)
  try {
    const prev = existing ? session.meta.bindings[existing] : undefined
    session.meta.bindings[newPath] = toBinding(project, version, category, prev?.pinned ?? false)
    delete session.meta.unknown[newPath]
    session.knownHashes.set(newPath, { sha1: file.hashes.sha1, sha512: file.hashes.sha512 })
    session.scanned.add(dir)
    if (existing) {
      await session.exec(
        {
          type: "UPDATE_MOD",
          oldPath: existing,
          newPath,
          data: dl.blob,
          label: `更新: ${project.title} → ${version.version_number}`,
        },
        { group: opts.group },
      )
      if (existing !== newPath) {
        delete session.meta.bindings[existing]
        delete session.meta.unknown[existing]
      }
      delete session.state.updates[existing]
      delete session.state.updates[newPath]
    } else
      await session.exec(
        {
          type: "ADD_MOD",
          path: newPath,
          data: dl.blob,
          label: `追加: ${project.title} ${version.version_number}`,
        },
        { group: opts.group },
      )
    await session.saveMeta()
    session.refreshNodeMeta(newPath)
    session.touch("updates")
    return newPath
  } finally {
    await dl.dispose()
  }
}

/** ローカルファイル取り込み（ハッシュ照合 → Modrinth 紐付け＋依存チェック） */
export async function importLocalFiles(
  session: InstanceSession,
  files: File[],
  category: ContentCategory,
  worldId?: string,
): Promise<{ added: string[]; identified: string[]; unknown: string[]; missing: PlanRoot[] }> {
  const out = {
    added: [] as string[],
    identified: [] as string[],
    unknown: [] as string[],
    missing: [] as PlanRoot[],
  }
  const dir = session.destDir(category, worldId)
  session.scanned.add(dir)
  const hashed = await Promise.all(
    files.map(async (f) => ({ f, h: await hashBlob(f, { urgent: true }) })),
  )
  let hits: Record<string, MrVersion> = {}
  try {
    hits = await modrinth.versionFiles(
      hashed.map((x) => x.h.sha512),
      "sha512",
    )
  } catch {
    /* オフライン時は Unknown として取り込み、後で照合 */
  }
  const projects = Object.keys(hits).length
    ? await modrinth
        .getProjects([...new Set(Object.values(hits).map((v) => v.project_id))])
        .catch(() => ({}))
    : {}
  const installed = new Set(session.installedRefs().map((r) => r.binding.projectId))
  for (const { f, h } of hashed) {
    const name = PathGuard.basename(PathGuard.normalizeSafePath(f.name))
    const path = PathGuard.resolveWithin(dir, name)
    const v = hits[h.sha512]
    const p = v && (projects as Record<string, ProjectLite>)[v.project_id]
    if (v && p) {
      session.meta.bindings[path] = toBinding(p, v, category)
      delete session.meta.unknown[path]
      out.identified.push(p.title)
      installed.add(v.project_id)
      for (const d of v.dependencies)
        if (d.dependency_type === "required" && d.project_id && !installed.has(d.project_id))
          out.missing.push({ projectId: d.project_id, versionId: undefined, category: "mods" })
    } else out.unknown.push(name)
    session.knownHashes.set(path, { sha1: h.sha1, sha512: h.sha512 })
    await session.exec({ type: "ADD_MOD", path, data: f, label: `ローカル取り込み: ${name}` })
    out.added.push(path)
  }
  out.missing = out.missing.filter(
    (m, i, a) =>
      !installed.has(m.projectId) && a.findIndex((x) => x.projectId === m.projectId) === i,
  )
  await session.saveMeta()
  return out
}

/** 無効化・削除時の逆依存による影響範囲（ローカル解析＋Modrinth メタの両面） */
export function impactOf(
  session: InstanceSession,
  path: string,
): {
  local: { path: string; name: string; via: string }[]
  remote: { path: string; name: string }[]
} {
  const local = reverseDependents(session.engineInput(), path)
  const b = session.state.nodes[path]?.modrinth
  const remote = b
    ? modrinthDependents(b.projectId, session.installedRefs()).map((r) => ({
        path: r.path,
        name: r.binding.title,
      }))
    : []
  return { local, remote: remote.filter((r) => !local.some((l) => l.path === r.path)) }
}
