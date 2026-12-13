import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { display, root } from "./walk.ts"

export type Issue = { file: string; message: string }

// Match `](./target)` / `](./target/...)` / `](./target#anchor)` in an index file.
function linked(text: string, target: string): boolean {
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return new RegExp(`\\]\\((?:\\./)?${escaped}(?:[/)#])`).test(text)
}

function missing(index: string, targets: string[], text: string): Issue[] {
  return targets
    .filter((target) => !linked(text, target))
    .map((target) => ({ file: index, message: `${target} が索引にありません` }))
}

function entries(dir: string, extensions: string[], exclude: string[] = []) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext)))
    .map((entry) => entry.name)
    .filter((name) => !exclude.includes(name))
}

export function indexIssues(base = root): Issue[] {
  const read = (path: string) => readFileSync(join(base, path), "utf8")
  const issues: Issue[] = []

  const rules = ".agent/rules/index.md"
  const rulesDir = join(base, ".agent/rules")
  const ruleFiles = entries(rulesDir, [".md"], ["index.md"])
  const commonFiles = entries(join(rulesDir, "common"), [".md"]).map((name) => `common/${name}`)
  issues.push(...missing(rules, [...ruleFiles, ...commonFiles], read(rules)))

  const skills = ".agent/skills/index.md"
  const skillDirs = readdirSync(join(base, ".agent/skills"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${entry.name}/SKILL.md`)
  issues.push(...missing(skills, skillDirs, read(skills)))

  const hooks = ".agent/hooks/index.md"
  const hookFiles = entries(join(base, ".agent/hooks"), [".md", ".sh"], ["index.md"])
  issues.push(...missing(hooks, hookFiles, read(hooks)))

  const docs = "docs/README.md"
  const docsEntries = readdirSync(join(base, "docs"), { withFileTypes: true })
    .map((entry) => entry.name)
    .filter((name) => name !== "README.md")
  issues.push(...missing(docs, docsEntries, read(docs)))

  return issues.map((issue) => ({ ...issue, file: join(base, issue.file) }))
}

export function frontmatterIssues(file: string, text: string): Issue[] {
  if (!text.startsWith("---\n")) return [{ file, message: "frontmatter がありません" }]
  const end = text.indexOf("\n---", 4)
  if (end < 0) return [{ file, message: "frontmatter が閉じられていません" }]
  const head = text.slice(4, end)
  return ["name", "description"]
    .filter((key) => !new RegExp(`^${key}:\\s*\\S`, "m").test(head))
    .map((key) => ({ file, message: `frontmatter に ${key} がありません` }))
}

export function frontmatterAll(base = root): Issue[] {
  const targets: string[] = []
  for (const entry of readdirSync(join(base, ".agent/skills"), { withFileTypes: true }))
    if (entry.isDirectory()) targets.push(`.agent/skills/${entry.name}/SKILL.md`)
  for (const name of entries(join(base, ".agent/agents"), [".md"]))
    targets.push(`.agent/agents/${name}`)
  return targets.flatMap((path) =>
    frontmatterIssues(join(base, path), readFileSync(join(base, path), "utf8")),
  )
}

export function checkIndex(base = root): number {
  const issues = [...indexIssues(base), ...frontmatterAll(base)]
  for (const issue of issues) console.error(`${display(issue.file, base)}: ${issue.message}`)
  if (issues.length) {
    console.error(`NG: ${issues.length} 件の索引・frontmatter の不備`)
    return 1
  }
  console.log("OK: .agent の入口索引・docs 目次・skills/agents の frontmatter に不備はありません")
  return 0
}

if (import.meta.main) process.exit(checkIndex())
