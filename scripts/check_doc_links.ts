import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { isMain } from "./runtime.ts"
import { display, files, root } from "./walk.ts"

export function brokenLinks(path: string, projectRoot = root): Array<[number, string]> {
  const errors: Array<[number, string]> = []
  let fenced = false
  for (const [index, line] of readFileSync(path, "utf8").split("\n").entries()) {
    if (line.trimStart().startsWith("```")) {
      fenced = !fenced
      continue
    }
    if (fenced) continue
    const text = line.replace(/`[^`]*`/g, "")
    for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = match[1]
      if (!target || /^(?:[a-z][a-z\d+.-]*:|#)/i.test(target)) continue
      const file = target.split(/[?#]/, 1)[0]
      if (!file) continue
      try {
        const decoded = decodeURIComponent(file)
        const destination = decoded.startsWith("/")
          ? join(projectRoot, decoded.slice(1))
          : join(dirname(path), decoded)
        if (!existsSync(destination)) errors.push([index + 1, target])
      } catch {
        errors.push([index + 1, target])
      }
    }
  }
  return errors
}

const branchPattern = /(?:^|[^\w/])(arena\/[a-z0-9][a-z0-9._-]{3,})/gi

// 文書に残った過去セッションのブランチ名を探す（AGENTS.md §4.4）。
export function branchRefs(path: string): Array<[number, string]> {
  const refs: Array<[number, string]> = []
  for (const [index, line] of readFileSync(path, "utf8").split("\n").entries())
    for (const match of line.matchAll(branchPattern)) refs.push([index + 1, match[1]])
  return refs
}

export function checkLinks(base = root): number {
  let count = 0
  let errors = 0
  let stale = 0
  for (const path of files(base)) {
    if (!path.endsWith(".md")) continue
    count++
    for (const [line, target] of brokenLinks(path, base)) {
      console.error(`${display(path, base)}:${line}: 切れたリンク -> ${target}`)
      errors++
    }
    for (const [line, ref] of branchRefs(path)) {
      console.error(`${display(path, base)}:${line}: 過去のブランチ名 -> ${ref}`)
      stale++
    }
  }
  if (errors || stale)
    console.error(
      `NG: ${errors} 件の切れたリンク・${stale} 件の過去ブランチ名（${count} ファイル中）`,
    )
  else console.log(`OK: 文書 ${count} 件を検査、切れたリンクと過去のブランチ名はありません`)
  return errors || stale ? 1 : 0
}
if (isMain(import.meta.url))
  process.exit(checkLinks(process.argv[2] ? resolve(process.argv[2]) : root))
