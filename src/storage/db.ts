import { type IDBPDatabase, openDB } from "idb"

/**
 * idb 永続化ラッパー。IndexedDB が使えない環境（サンドボックス iframe 等）では
 * 同一APIのメモリ実装へ自動フォールバックする。
 */
export type StoreName = "kv" | "instances" | "analysis" | "events" | "snapshots" | "api"
const STORES: StoreName[] = ["kv", "instances", "analysis", "events", "snapshots", "api"]

const mem = new Map<StoreName, Map<string, unknown>>()
const memStore = (s: StoreName) => {
  let m = mem.get(s)
  if (!m) mem.set(s, (m = new Map()))
  return m
}

let dbp: Promise<IDBPDatabase | null> | null = null
let kind: "idb" | "memory" = "idb"

function db(): Promise<IDBPDatabase | null> {
  if (!dbp) {
    dbp = (async () => {
      try {
        if (typeof indexedDB === "undefined") throw new Error("no idb")
        return await openDB("mcide-db", 1, {
          upgrade(d) {
            for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s)
          },
        })
      } catch {
        kind = "memory"
        return null
      }
    })()
  }
  return dbp
}

export const storage = {
  kind: () => kind,

  async get<T>(store: StoreName, key: string): Promise<T | undefined> {
    const d = await db()
    if (!d) return memStore(store).get(key) as T | undefined
    try {
      return (await d.get(store, key)) as T | undefined
    } catch {
      return memStore(store).get(key) as T | undefined
    }
  },

  async set(store: StoreName, key: string, value: unknown): Promise<void> {
    const d = await db()
    if (!d) {
      memStore(store).set(key, value)
      return
    }
    try {
      await d.put(store, value, key)
    } catch {
      memStore(store).set(key, value)
    }
  },

  async setMany(store: StoreName, entries: [string, unknown][]): Promise<void> {
    if (!entries.length) return
    const d = await db()
    if (!d) {
      for (const [k, v] of entries) memStore(store).set(k, v)
      return
    }
    try {
      const tx = d.transaction(store, "readwrite")
      for (const [k, v] of entries) void tx.store.put(v, k)
      await tx.done
    } catch {
      for (const [k, v] of entries) memStore(store).set(k, v)
    }
  },

  async getMany<T>(store: StoreName, keys: string[]): Promise<(T | undefined)[]> {
    const d = await db()
    if (!d) return keys.map((k) => memStore(store).get(k) as T | undefined)
    try {
      const tx = d.transaction(store, "readonly")
      const out = await Promise.all(keys.map((k) => tx.store.get(k) as Promise<T | undefined>))
      await tx.done
      return out
    } catch {
      return keys.map((k) => memStore(store).get(k) as T | undefined)
    }
  },

  async del(store: StoreName, key: string): Promise<void> {
    const d = await db()
    memStore(store).delete(key)
    if (!d) return
    try {
      await d.delete(store, key)
    } catch {
      /* noop */
    }
  },

  async listPrefix<T>(store: StoreName, prefix: string): Promise<{ key: string; value: T }[]> {
    const d = await db()
    const fromMem = () =>
      [...memStore(store).entries()]
        .filter(([k]) => k.startsWith(prefix))
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, value]) => ({ key, value: value as T }))
    if (!d) return fromMem()
    try {
      const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`)
      const [keys, values] = await Promise.all([d.getAllKeys(store, range), d.getAll(store, range)])
      return keys.map((k, i) => ({ key: String(k), value: values[i] as T }))
    } catch {
      return fromMem()
    }
  },

  async delPrefix(store: StoreName, prefix: string): Promise<void> {
    const d = await db()
    for (const k of [...memStore(store).keys()]) if (k.startsWith(prefix)) memStore(store).delete(k)
    if (!d) return
    try {
      await d.delete(store, IDBKeyRange.bound(prefix, `${prefix}\uffff`))
    } catch {
      /* noop */
    }
  },

  async clear(store: StoreName): Promise<void> {
    const d = await db()
    memStore(store).clear()
    if (!d) return
    try {
      await d.clear(store)
    } catch {
      /* noop */
    }
  },
}

/** TTL付きAPIキャッシュ（期限切れでも stale として取得可能） */
export interface CacheEntry<T> {
  v: T
  exp: number
  at: number
}

export async function cacheGet<T>(
  key: string,
): Promise<(CacheEntry<T> & { fresh: boolean }) | undefined> {
  const e = await storage.get<CacheEntry<T>>("api", key)
  if (!e) return undefined
  return { ...e, fresh: e.exp > Date.now() }
}

export async function cacheSet<T>(key: string, v: T, ttlMs: number): Promise<void> {
  await storage.set("api", key, {
    v,
    exp: Date.now() + ttlMs,
    at: Date.now(),
  } satisfies CacheEntry<T>)
}
