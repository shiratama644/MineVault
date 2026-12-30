import { hashBlob } from "@shared/core/modrinth/download"
import type { InstanceSession } from "@shared/core/session/InstanceSession"
import type { MetaRecord } from "@shared/core/session/types"
import { storage } from "@shared/infra/storage/db"
import { runTask } from "@shared/infra/workers/pool"
import type { JarResult } from "@shared/infra/workers/tasks/analysis"
import type { DependencyOverrides } from "@shared/lib/deps/engine"
import type { PackMeta, VfsNode } from "@shared/types"

/** 解析キュー（メタ解析・ハッシュ）へのジョブ投入と解析結果の反映 */
/** インクリメンタルキャッシュ (instanceId, path, size, lastModified) を参照し、未変更ファイルの再解析をスキップ */
export function enqueue(session: InstanceSession, node: VfsNode, priority?: number) {
  if (session.vfs.isRemote(node.path)) return
  if (node.kind === "directory") {
    if (node.category !== "mods") {
      void session.vfs
        .readText(`${node.path}/pack.mcmeta`)
        .then(async (t) => {
          const { parsePackMcmeta } = await import("@shared/infra/workers/tasks/analysis")
          session.state.packMeta[node.path] = {
            ...parsePackMcmeta(t),
            hasIcon: await session.vfs.exists(`${node.path}/pack.png`),
          }
          session.touch("packMeta")
        })
        .catch(() => undefined)
    }
    return
  }
  const path = node.path
  if (!session.state.modMeta[path] && !session.state.packMeta[path]) {
    session.queue.add({
      key: `meta:${path}`,
      group: "meta",
      priority: priority ?? 1,
      bytes: 0,
      run: async (signal) => {
        const key = session.cacheKey("m", node)
        let rec = await storage.get<MetaRecord>("analysis", key)
        if (!rec) {
          const blob = await session.vfs.readBlob(path)
          if (node.category === "mods") {
            const r = await runTask<JarResult>("analysis", "jar:parse", { blob }, { signal })
            rec = { mod: r.mod, icon: r.icon, loaderHint: r.loaderHint }
          } else {
            const r = await runTask<{ pack: PackMeta; icon?: Uint8Array }>(
              "analysis",
              "pack:parse",
              { blob },
              { signal },
            )
            rec = { pack: r.pack, icon: r.icon }
          }
          await storage.set("analysis", key, rec)
        }
        if (session.state.nodes[path]) session.applyMeta(path, rec)
      },
    })
  }
  if (!node.fingerprint.sha512) {
    session.queue.add({
      key: `hash:${path}`,
      group: "hash",
      priority: priority ?? 2,
      bytes: node.fingerprint.size,
      run: async (signal) => {
        const key = session.cacheKey("h", node)
        let h = await storage.get<{ sha1: string; sha512: string }>("analysis", key)
        if (!h) {
          const r = await hashBlob(await session.vfs.readBlob(path), { signal })
          h = { sha1: r.sha1, sha512: r.sha512 }
          await storage.set("analysis", key, h)
        }
        const cur = session.state.nodes[path]
        if (cur) {
          session.state.nodes[path] = { ...cur, fingerprint: { ...cur.fingerprint, ...h } }
          session.touch("nodes")
        }
      },
    })
  }
}

export function cacheKey(session: InstanceSession, kind: "m" | "h", n: VfsNode) {
  return `${session.id}|${kind}|${n.path}|${n.fingerprint.size}|${n.fingerprint.lastModified ?? 0}`
}

export function applyMeta(session: InstanceSession, path: string, rec: MetaRecord) {
  if (rec.mod) session.state.modMeta[path] = rec.mod
  else delete session.state.modMeta[path]
  if (rec.pack) session.state.packMeta[path] = rec.pack
  if (rec.loaderHint) session.loaderHints[path] = rec.loaderHint
  else delete session.loaderHints[path]
  session.touch("modMeta", "packMeta")
}

/** Priority Boost: 指定グループ / パスのジョブを先頭へ昇格 */
export function boost(
  session: InstanceSession,
  target: "meta" | "hash" | "all" | { path: string },
) {
  session.queue.boost((j) =>
    typeof target === "string"
      ? target === "all" || j.group === target
      : j.key.endsWith(`:${target.path}`),
  )
}

export async function localIcon(session: InstanceSession, path: string): Promise<Blob | null> {
  const n = session.state.nodes[path]
  if (!n) return null
  if (n.kind === "directory") {
    try {
      return await session.vfs.readBlob(`${path}/pack.png`)
    } catch {
      return null
    }
  }
  const rec = await storage.get<MetaRecord>("analysis", session.cacheKey("m", n))
  return rec?.icon ? new Blob([rec.icon as BlobPart]) : null
}

export async function loadOverrides(session: InstanceSession) {
  try {
    session.depOverrides = JSON.parse(
      await session.vfs.readText("config/fabric_loader_dependencies.json"),
    ) as DependencyOverrides
  } catch {
    session.depOverrides = null
  }
}
