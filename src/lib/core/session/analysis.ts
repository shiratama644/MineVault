import type { DependencyOverrides } from "@/lib/core/deps/engine"
import { hashBlob } from "@/lib/core/modrinth/download"
import { storage } from "@/lib/storage/db"
import { runTask } from "@/lib/workers/pool"
import type { JarResult } from "@/lib/workers/tasks/analysis"
import type { PackMeta, VfsNode } from "@/types"
import type { InstanceSession } from "./InstanceSession"
import type { MetaRecord } from "./types"

/** 解析キュー（メタ解析・ハッシュ）へのジョブ投入と解析結果の反映 */
/** インクリメンタルキャッシュ (instanceId, path, size, lastModified) を参照し、未変更ファイルの再解析をスキップ */
export function enqueue(s: InstanceSession, node: VfsNode, priority?: number) {
  if (s.vfs.isRemote(node.path)) return
  if (node.kind === "directory") {
    if (node.category !== "mods") {
      void s.vfs
        .readText(`${node.path}/pack.mcmeta`)
        .then(async (t) => {
          const { parsePackMcmeta } = await import("@/lib/workers/tasks/analysis")
          s.state.packMeta[node.path] = {
            ...parsePackMcmeta(t),
            hasIcon: await s.vfs.exists(`${node.path}/pack.png`),
          }
          s.touch("packMeta")
        })
        .catch(() => undefined)
    }
    return
  }
  const path = node.path
  if (!s.state.modMeta[path] && !s.state.packMeta[path]) {
    s.queue.add({
      key: `meta:${path}`,
      group: "meta",
      priority: priority ?? 1,
      bytes: 0,
      run: async (signal) => {
        const key = s.cacheKey("m", node)
        let rec = await storage.get<MetaRecord>("analysis", key)
        if (!rec) {
          const blob = await s.vfs.readBlob(path)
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
        if (s.state.nodes[path]) s.applyMeta(path, rec)
      },
    })
  }
  if (!node.fingerprint.sha512) {
    s.queue.add({
      key: `hash:${path}`,
      group: "hash",
      priority: priority ?? 2,
      bytes: node.fingerprint.size,
      run: async (signal) => {
        const key = s.cacheKey("h", node)
        let h = await storage.get<{ sha1: string; sha512: string }>("analysis", key)
        if (!h) {
          const r = await hashBlob(await s.vfs.readBlob(path), { signal })
          h = { sha1: r.sha1, sha512: r.sha512 }
          await storage.set("analysis", key, h)
        }
        const cur = s.state.nodes[path]
        if (cur) {
          s.state.nodes[path] = { ...cur, fingerprint: { ...cur.fingerprint, ...h } }
          s.touch("nodes")
        }
      },
    })
  }
}

export function cacheKey(s: InstanceSession, kind: "m" | "h", n: VfsNode) {
  return `${s.id}|${kind}|${n.path}|${n.fingerprint.size}|${n.fingerprint.lastModified ?? 0}`
}

export function applyMeta(s: InstanceSession, path: string, rec: MetaRecord) {
  if (rec.mod) s.state.modMeta[path] = rec.mod
  else delete s.state.modMeta[path]
  if (rec.pack) s.state.packMeta[path] = rec.pack
  if (rec.loaderHint) s.loaderHints[path] = rec.loaderHint
  else delete s.loaderHints[path]
  s.touch("modMeta", "packMeta")
}

/** Priority Boost: 指定グループ / パスのジョブを先頭へ昇格 */
export function boost(s: InstanceSession, target: "meta" | "hash" | "all" | { path: string }) {
  s.queue.boost((j) =>
    typeof target === "string"
      ? target === "all" || j.group === target
      : j.key.endsWith(`:${target.path}`),
  )
}

export async function localIcon(s: InstanceSession, path: string): Promise<Blob | null> {
  const n = s.state.nodes[path]
  if (!n) return null
  if (n.kind === "directory") {
    try {
      return await s.vfs.readBlob(`${path}/pack.png`)
    } catch {
      return null
    }
  }
  const rec = await storage.get<MetaRecord>("analysis", s.cacheKey("m", n))
  return rec?.icon ? new Blob([rec.icon as BlobPart]) : null
}

export async function loadOverrides(s: InstanceSession) {
  try {
    s.depOverrides = JSON.parse(
      await s.vfs.readText("config/fabric_loader_dependencies.json"),
    ) as DependencyOverrides
  } catch {
    s.depOverrides = null
  }
}
