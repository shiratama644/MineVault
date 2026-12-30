/**
 * Fabric Loader 仕様準拠のバージョン述語パーサー。
 *  - SemVer（任意個の数値コンポーネント / prerelease / build / x・X・* ワイルドカード）
 *  - 演算子: >= <= > < = ^ ~ および * （空白区切りは AND、配列は OR）
 *  - SemVer として解釈できない場合は FlexVer 互換比較へフォールバック
 */
export interface SemVer {
  comps: (number | "x")[]
  pre: string | null
}

export function parseSemVer(input: string, allowWildcard = false): SemVer | null {
  let v = input.trim()
  const bi = v.indexOf("+")
  if (bi >= 0) v = v.slice(0, bi)
  let pre: string | null = null
  const pi = v.indexOf("-")
  if (pi >= 0) {
    pre = v.slice(pi + 1)
    v = v.slice(0, pi)
    if (!/^[0-9A-Za-z.-]*$/.test(pre)) return null
  }
  if (!v) return null
  const comps: (number | "x")[] = []
  const parts = v.split(".")
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (/^\d+$/.test(part)) comps.push(parseInt(part, 10))
    else if (allowWildcard && /^[xX*]$/.test(part) && i === parts.length - 1 && i > 0)
      comps.push("x")
    else return null
  }
  return { comps, pre }
}

function comparePre(a: string | null, b: string | null): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  const as = a.split(".")
  const bs = b.split(".")
  for (let i = 0; i < Math.max(as.length, bs.length); i++) {
    const x = as[i]
    const y = bs[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const xn = /^\d+$/.test(x)
    const yn = /^\d+$/.test(y)
    if (xn && yn) {
      const d = parseInt(x, 10) - parseInt(y, 10)
      if (d) return d < 0 ? -1 : 1
    } else if (xn !== yn) return xn ? -1 : 1
    else if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

export function compareSemVer(a: SemVer, b: SemVer): number {
  const len = Math.max(a.comps.length, b.comps.length)
  for (let i = 0; i < len; i++) {
    const x = a.comps[i] === "x" ? 0 : ((a.comps[i] as number | undefined) ?? 0)
    const y = b.comps[i] === "x" ? 0 : ((b.comps[i] as number | undefined) ?? 0)
    if (x !== y) return x < y ? -1 : 1
  }
  return comparePre(a.pre, b.pre)
}

/** FlexVer 互換比較（https://github.com/unascribed/FlexVer） */
export function flexCompare(a: string, b: string): number {
  const dec = (s: string) => s.split("+")[0].match(/\d+|\D+/g) ?? []
  const A = dec(a)
  const B = dec(b)
  const isPre = (c: string) => c.length > 1 && c.startsWith("-")
  for (let i = 0; i < Math.max(A.length, B.length); i++) {
    const x = A[i]
    const y = B[i]
    if (x === undefined) return isPre(y) ? 1 : -1
    if (y === undefined) return isPre(x) ? -1 : 1
    const xn = /^\d/.test(x)
    const yn = /^\d/.test(y)
    let c: number
    if (xn && yn) {
      const xs = x.replace(/^0+(?=\d)/, "")
      const ys = y.replace(/^0+(?=\d)/, "")
      c = xs.length - ys.length || (xs < ys ? -1 : xs > ys ? 1 : 0)
    } else c = x < y ? -1 : x > y ? 1 : 0
    if (c) return c < 0 ? -1 : 1
  }
  return 0
}

export function compareVersions(a: string, b: string): number {
  const x = parseSemVer(a)
  const y = parseSemVer(b)
  return x && y ? compareSemVer(x, y) : flexCompare(a, b)
}

const OPS = [">=", "<=", ">", "<", "=", "~", "^"] as const

function matchTerm(version: string, rawTerm: string): boolean {
  const term = rawTerm.trim()
  if (term === "" || term === "*") return true
  let op = ""
  for (const o of OPS) {
    if (term.startsWith(o)) {
      op = o
      break
    }
  }
  const ref = term.slice(op.length).trim()
  if (ref === "*" || ref === "") return true
  const v = parseSemVer(version)
  const r = parseSemVer(ref, true)
  if (!v || !r) {
    if (op === "" || op === "=") return version === ref || flexCompare(version, ref) === 0
    const c = flexCompare(version, ref)
    return op === ">=" || op === "~" || op === "^"
      ? c >= 0
      : op === ">"
        ? c > 0
        : op === "<="
          ? c <= 0
          : c < 0
  }
  const wi = r.comps.indexOf("x")
  if (wi >= 0) {
    const prefix = r.comps.slice(0, wi) as number[]
    let cmp = 0
    for (let i = 0; i < prefix.length && !cmp; i++) {
      const x = (v.comps[i] as number | undefined) ?? 0
      if (x !== prefix[i]) cmp = x < prefix[i] ? -1 : 1
    }
    switch (op) {
      case ">=":
        return cmp >= 0
      case ">":
        return cmp > 0
      case "<":
        return cmp < 0
      case "<=":
        return cmp <= 0
      default:
        return cmp === 0
    }
  }
  const c = compareSemVer(v, r)
  const comp = (i: number, s: SemVer) => (s.comps[i] as number | undefined) ?? 0
  switch (op) {
    case "":
    case "=":
      return c === 0
    case ">=":
      return c >= 0
    case ">":
      return c > 0
    case "<=":
      return c <= 0
    case "<":
      return c < 0
    case "~":
      return c >= 0 && comp(0, v) === comp(0, r) && comp(1, v) === comp(1, r)
    case "^":
      return c >= 0 && comp(0, v) === comp(0, r)
    default:
      return false
  }
}

/** 空白区切りの AND 条件を評価する */
export function satisfies(version: string, predicate: string): boolean {
  const terms = predicate.trim().split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  return terms.every((t) => matchTerm(version, t))
}

/** 配列 OR 条件を評価する（空配列は常に真） */
export function satisfiesAny(version: string, predicates: string[]): boolean {
  return predicates.length === 0 || predicates.some((p) => satisfies(version, p))
}

export function describePredicates(preds: string[]): string {
  return preds.length ? preds.join(" または ") : "*"
}
