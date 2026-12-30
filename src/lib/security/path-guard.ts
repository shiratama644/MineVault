/**
 * 双方向 PathGuard — インポート（ZIP/.mrpack 展開）・VFS通常操作・エクスポート/実フォルダ同期の
 * すべての経路で normalizeSafePath() を強制し、Zip Slip / パストラバーサルを防止する。
 */
export class PathGuardError extends Error {
  readonly path: string
  readonly reason: string
  constructor(path: string, reason: string) {
    super(`不正なパスを拒否しました: ${JSON.stringify(path)}（${reason}）`)
    this.name = "PathGuardError"
    this.path = path
    this.reason = reason
  }
}

export interface QuarantineRecord {
  path: string
  reason: string
  origin: string
  at: number
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x1f\x7f]/
const DRIVE = /^[a-zA-Z]:/
const quarantine: QuarantineRecord[] = []

export const PathGuard = {
  /**
   * `\` → `/` 正規化後、先頭 `/`・空セグメント・`.`・`..`・ドライブ文字・制御文字を拒否する。
   * 戻り値は常にインスタンスルートからの相対パス（先頭/末尾スラッシュなし）。
   */
  normalizeSafePath(
    input: string,
    opts: { allowRoot?: boolean; allowTrailingSlash?: boolean } = {},
  ): string {
    if (typeof input !== "string") throw new PathGuardError(String(input), "文字列ではありません")
    if (CONTROL.test(input)) throw new PathGuardError(input, "制御文字を含みます")
    let p = input.replace(/\\/g, "/")
    if (DRIVE.test(p)) throw new PathGuardError(input, "Windowsドライブ文字")
    if (p.startsWith("/")) throw new PathGuardError(input, "絶対パス")
    if (opts.allowTrailingSlash && p.length > 1 && p.endsWith("/")) p = p.slice(0, -1)
    if (p === "") {
      if (opts.allowRoot) return ""
      throw new PathGuardError(input, "空のパス")
    }
    const segs = p.split("/")
    for (const s of segs) {
      if (s === "") throw new PathGuardError(input, "空セグメント（//）")
      if (s === "." || s === "..") throw new PathGuardError(input, "相対セグメント（. / ..）")
    }
    return segs.join("/")
  },

  isSafe(input: string): boolean {
    try {
      PathGuard.normalizeSafePath(input)
      return true
    } catch {
      return false
    }
  },

  /** 検証に失敗したパスを隔離リストへ記録して null を返す */
  safeOrQuarantine(
    input: string,
    origin: string,
    opts?: { allowTrailingSlash?: boolean },
  ): string | null {
    try {
      return PathGuard.normalizeSafePath(input, opts)
    } catch (e) {
      quarantine.push({
        path: input,
        reason: e instanceof PathGuardError ? e.reason : String(e),
        origin,
        at: Date.now(),
      })
      if (quarantine.length > 500) quarantine.shift()
      return null
    }
  },

  /** root 配下に必ず収まる結合。結果がルート外になる場合は例外 */
  resolveWithin(root: string, rel: string): string {
    const r = PathGuard.normalizeSafePath(root, { allowRoot: true })
    const c = PathGuard.normalizeSafePath(rel)
    const out = r ? `${r}/${c}` : c
    if (r && !out.startsWith(`${r}/`)) throw new PathGuardError(rel, "ルート外への解決")
    return out
  },

  join(...parts: string[]): string {
    return PathGuard.normalizeSafePath(parts.filter((p) => p !== "").join("/"), { allowRoot: true })
  },

  dirname(p: string): string {
    const i = p.lastIndexOf("/")
    return i < 0 ? "" : p.slice(0, i)
  },

  basename(p: string): string {
    const i = p.lastIndexOf("/")
    return i < 0 ? p : p.slice(i + 1)
  },

  extname(p: string): string {
    const b = PathGuard.basename(p)
    const i = b.lastIndexOf(".")
    return i <= 0 ? "" : b.slice(i).toLowerCase()
  },

  isUnder(path: string, dir: string): boolean {
    return dir === "" || path === dir || path.startsWith(`${dir}/`)
  },

  quarantined(): readonly QuarantineRecord[] {
    return quarantine
  },
}
