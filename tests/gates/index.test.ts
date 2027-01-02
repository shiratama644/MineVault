import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { frontmatterIssues, indexIssues } from "../../scripts/check_index.ts"

function fixture(files: Record<string, string>): string {
  const base = mkdtempSync(join(tmpdir(), "check-index-"))
  for (const dir of [".agent/rules/common", ".agent/skills", ".agent/hooks", "docs"])
    mkdirSync(join(base, dir), { recursive: true })
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(base, path)), { recursive: true })
    writeFileSync(join(base, path), content)
  }
  return base
}

test("an index entry missing from .agent/rules/index.md is reported", () => {
  const base = fixture({
    ".agent/rules/index.md": "- [01](./01_rule.md)\n",
    ".agent/rules/01_rule.md": "# 01\n",
    ".agent/rules/02_rule.md": "# 02\n",
    ".agent/skills/index.md": "",
    ".agent/hooks/index.md": "",
    "docs/README.md": "",
  })
  try {
    const issues = indexIssues(base)
    expect(issues).toEqual([
      { file: join(base, ".agent/rules/index.md"), message: "02_rule.md が索引にありません" },
    ])
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("a docs child missing from docs/README.md is reported", () => {
  const base = fixture({
    ".agent/rules/index.md": "",
    ".agent/skills/index.md": "",
    ".agent/hooks/index.md": "",
    "docs/README.md": "- [task-list](./task-list.md)\n",
    "docs/task-list.md": "# 進捗\n",
    "docs/ops/index.md": "# 運用\n",
  })
  try {
    const issues = indexIssues(base)
    expect(issues).toEqual([
      { file: join(base, "docs/README.md"), message: "ops が索引にありません" },
    ])
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("skills and agents without name/description frontmatter are reported", () => {
  const missingName = frontmatterIssues("/x/SKILL.md", "---\ndescription: 説明\n---\n")
  const missingDescription = frontmatterIssues("/x/SKILL.md", "---\nname: sample\n---\n")
  const unclosed = frontmatterIssues("/x/SKILL.md", "---\nname: sample\n")
  const ok = frontmatterIssues("/x/SKILL.md", "---\nname: sample\ndescription: 説明\n---\n")
  expect(missingName.map((issue) => issue.message)).toEqual(["frontmatter に name がありません"])
  expect(missingDescription.map((issue) => issue.message)).toEqual([
    "frontmatter に description がありません",
  ])
  expect(unclosed.map((issue) => issue.message)).toEqual(["frontmatter が閉じられていません"])
  expect(ok).toEqual([])
})
