import { abortError, type HandlerMap } from "@shared/infra/workers/protocol"
import { createSHA1, createSHA512 } from "hash-wasm"

/** 2MB チャンクで読み進め、1 パスで SHA-1 / SHA-512 を同時にインクリメンタル計算する */
export const HASH_CHUNK = 2 * 1024 * 1024

export const handlers: HandlerMap = {
  "hash:file": async (p: { blob: Blob }, ctx) => {
    const [h1, h512] = await Promise.all([createSHA1(), createSHA512()])
    h1.init()
    h512.init()
    const size = p.blob.size
    for (let off = 0; off < size; off += HASH_CHUNK) {
      if (ctx.cancelled()) throw abortError()
      const chunk = new Uint8Array(await p.blob.slice(off, off + HASH_CHUNK).arrayBuffer())
      h1.update(chunk)
      h512.update(chunk)
      ctx.progress({ bytesDone: Math.min(off + HASH_CHUNK, size), bytesTotal: size })
    }
    return { sha1: h1.digest("hex"), sha512: h512.digest("hex"), size }
  },
}
