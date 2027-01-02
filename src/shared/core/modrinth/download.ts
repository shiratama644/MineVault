import { OpfsVfs } from "@shared/infra/adapters/HandleVfs"
import { runTask } from "@shared/infra/workers/pool"
import { uid } from "@shared/lib/format"
import type { ManualDownload } from "@shared/types"

export class ManualDownloadError extends Error {
  constructor(readonly item: ManualDownload) {
    super(`自動取得できません（手動取得が必要）: ${item.path}`)
    this.name = "ManualDownloadError"
  }
}

export class HashMismatchError extends Error {
  constructor(label: string, algo: string) {
    super(`ハッシュ検証に失敗しました（${algo}）: ${label}`)
    this.name = "HashMismatchError"
  }
}

export interface Hashes {
  sha1: string
  sha512: string
  size: number
}

/** Web Worker（hash-wasm・2MB チャンク）で SHA-1 / SHA-512 を同時計算する */
export function hashBlob(
  blob: Blob,
  opts: {
    signal?: AbortSignal
    onProgress?: (p: { bytesDone: number; bytesTotal: number }) => void
    urgent?: boolean
  } = {},
): Promise<Hashes> {
  return runTask<Hashes>(
    "hash",
    "hash:file",
    { blob },
    {
      signal: opts.signal,
      onProgress: opts.onProgress as (p: unknown) => void,
      urgent: opts.urgent,
    },
  )
}

export function verifyHashes(
  h: Hashes,
  expect: { sha1?: string; sha512?: string },
  label: string,
): void {
  if (expect.sha512 && h.sha512 !== expect.sha512.toLowerCase())
    throw new HashMismatchError(label, "SHA-512")
  if (expect.sha1 && h.sha1 !== expect.sha1.toLowerCase())
    throw new HashMismatchError(label, "SHA-1")
}

export interface StagedDownload {
  blob: Blob
  hashes: Hashes
  dispose(): Promise<void>
}

let stagingP: Promise<OpfsVfs> | null = null
export const stagingVfs = () => (stagingP ??= OpfsVfs.open("staging", "staging"))

/**
 * CDN から OPFS ステージングへストリーミング保存し、SHA-512（＋SHA-1）検証後に Blob 参照を返す。
 * CORS 等で取得できない外部URLは ManualDownloadError（出し元URLと期待ハッシュ付き）を投げる。
 */
export async function downloadVerified(
  urls: string[],
  expect: { sha1?: string; sha512?: string },
  label: string,
  opts: { signal?: AbortSignal } = {},
): Promise<StagedDownload> {
  const staging = await stagingVfs()
  const name = uid("dl-")
  const dispose = () => staging.remove(name).catch(() => undefined)
  let lastErr: unknown
  let cors = false
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: opts.signal })
      if (!res.ok || !res.body)
        throw new Error(`ダウンロードに失敗しました（HTTP ${res.status}）: ${label}`)
      await staging.writeStream(name, res.body as ReadableStream<Uint8Array>)
      const blob = await staging.readBlob(name)
      const hashes = await hashBlob(blob, { signal: opts.signal, urgent: true })
      verifyHashes(hashes, expect, label)
      return { blob, hashes, dispose }
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        await dispose()
        throw e
      }
      if (e instanceof TypeError) cors = true
      lastErr = e
    }
  }
  await dispose()
  if (cors) {
    let host = ""
    try {
      host = new URL(urls[0]).hostname
    } catch {
      /* noop */
    }
    throw new ManualDownloadError({
      path: label,
      url: urls[0],
      sha512: expect.sha512,
      sha1: expect.sha1,
      reason:
        host === "cdn.modrinth.com"
          ? "ネットワークエラーで取得できませんでした"
          : `${host || "外部サイト"} は CORS 制限によりブラウザから直接取得できません`,
    })
  }
  throw lastErr ?? new Error(`ダウンロードに失敗しました: ${label}`)
}

/** 手動取得したファイルを期待ハッシュで検証する */
export async function verifyManualFile(
  file: Blob,
  expect: { sha1?: string; sha512?: string },
  label: string,
): Promise<Hashes> {
  const h = await hashBlob(file, { urgent: true })
  verifyHashes(h, expect, label)
  return h
}
