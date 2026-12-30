import JSON5 from "json5"
import { parse as parseToml, stringify as stringifyToml } from "smol-toml"

export type ConfigFormat = "json" | "json5" | "toml" | "properties" | "cfg"

export function detectFormat(path: string): ConfigFormat | null {
  const p = path.toLowerCase()
  if (p.endsWith(".json5")) return "json5"
  if (p.endsWith(".json") || p.endsWith(".mcmeta")) return "json"
  if (p.endsWith(".toml")) return "toml"
  if (p.endsWith(".properties")) return "properties"
  if (p.endsWith(".cfg")) return "cfg"
  return null
}

export const FORMAT_LABEL: Record<ConfigFormat, string> = {
  json: "JSON",
  json5: "JSON5",
  toml: "TOML",
  properties: "Properties",
  cfg: "CFG",
}

export interface ValidationResult {
  ok: boolean
  message?: string
  line?: number
  column?: number
}

function posToLine(text: string, pos: number): { line: number; column: number } {
  const before = text.slice(0, pos)
  const line = before.split("\n").length
  return { line, column: pos - before.lastIndexOf("\n") }
}

/** 構文バリデーション（保存前チェック・エディタのエラー表示用） */
export function validateConfig(format: ConfigFormat, text: string): ValidationResult {
  try {
    if (format === "json") {
      // 一部MODはコメント付き .json を出力するため、厳密JSONで失敗した場合は JSON5 として再判定する
      try {
        JSON.parse(text)
      } catch (e) {
        try {
          JSON5.parse(text)
        } catch {
          throw e
        }
      }
    } else if (format === "json5") JSON5.parse(text)
    else if (format === "toml") parseToml(text)
    return { ok: true }
  } catch (e) {
    const err = e as Error & {
      lineNumber?: number
      columnNumber?: number
      line?: number
      column?: number
    }
    let line = err.lineNumber ?? err.line
    let column = err.columnNumber ?? err.column
    if (line === undefined) {
      const m = /position (\d+)/.exec(err.message)
      if (m) ({ line, column } = posToLine(text, Number(m[1])))
      const m2 = /line (\d+) column (\d+)/.exec(err.message)
      if (m2) {
        line = Number(m2[1])
        column = Number(m2[2])
      }
    }
    return { ok: false, message: err.message.split("\n")[0], line, column }
  }
}

export interface KvLine {
  line: number
  key: string
  value: string
  section?: string
}

const KV_RE = /^(\s*)([^#!;=:\s[\]{}][^=:]*?)(\s*[=:]\s*)(.*)$/

/** .properties / .cfg を行単位で解析（コメント・順序・未知行を保持） */
export function parseKvLines(text: string): KvLine[] {
  const out: KvLine[] = []
  let section: string | undefined
  text.split(/\r?\n/).forEach((raw, i) => {
    const sec = /^\s*\[([^\]]+)\]\s*$/.exec(raw) ?? /^\s*([\w."-]+)\s*\{\s*$/.exec(raw)
    if (sec) {
      section = sec[1]
      return
    }
    if (/^\s*\}\s*$/.test(raw)) {
      section = undefined
      return
    }
    const m = KV_RE.exec(raw)
    if (m) out.push({ line: i, key: m[2].trim(), value: m[4], section })
  })
  return out
}

export function applyKvEdits(text: string, edits: Map<number, string>): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n"
  return text
    .split(/\r?\n/)
    .map((raw, i) => {
      if (!edits.has(i)) return raw
      const m = KV_RE.exec(raw)
      return m ? `${m[1]}${m[2]}${m[3]}${edits.get(i)}` : raw
    })
    .join(eol)
}

export function isTreeFormat(format: ConfigFormat): boolean {
  return format === "json" || format === "json5" || format === "toml"
}

export function parseTree(format: ConfigFormat, text: string): unknown {
  if (format === "toml") return parseToml(text)
  if (format === "json5") return JSON5.parse(text)
  try {
    return JSON.parse(text)
  } catch {
    return JSON5.parse(text)
  }
}

function detectIndent(text: string): string | number {
  const m = /\n([ \t]+)\S/.exec(text)
  if (!m) return 2
  return m[1].includes("\t") ? "\t" : m[1].length
}

export function serializeTree(format: ConfigFormat, value: unknown, originalText: string): string {
  const nl = /\n$/.test(originalText) ? "\n" : ""
  if (format === "toml") return stringifyToml(value as Record<string, unknown>) + nl
  if (format === "json5") return JSON5.stringify(value, null, detectIndent(originalText)) + nl
  return JSON.stringify(value, null, detectIndent(originalText)) + nl
}

/** 構造化フォームで再シリアライズするとコメントが失われる形式かどうか */
export function hasComments(format: ConfigFormat, text: string): boolean {
  if (format === "toml") return /^\s*#/m.test(text) || /\s#\s/.test(text)
  if (format === "json5" || format === "json") return /^\s*\/\//m.test(text) || /\/\*/.test(text)
  return false
}

export function formatConfig(format: ConfigFormat, text: string): string {
  if (!isTreeFormat(format)) return text
  return serializeTree(format, parseTree(format, text), text)
}
