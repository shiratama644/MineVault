import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { branchRefs, brokenLinks } from "../../scripts/check_doc_links.ts"
import { docsReachabilityIssues } from "../../scripts/check_index.ts"
import {
  classify,
  findIssues,
  hasJapaneseProse,
  stripCommit,
} from "../../scripts/check_language.ts"
import { blocks, checkBlock, checkMermaid } from "../../scripts/check_mermaid.ts"

function fixture(files: Record<string, string>): string {
  const base = mkdtempSync(join(tmpdir(), "check-docs-"))
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(base, path)), { recursive: true })
    writeFileSync(join(base, path), content)
  }
  return base
}

test("docs からたどれない文書を報告する", () => {
  const base = fixture({
    "docs/README.md": "- [arch](./arch/README.md)\n",
    "docs/arch/README.md": "- [詳細](./detail.md)\n",
    "docs/arch/detail.md": "# 詳細\n",
    "docs/orphan.md": "# 迷子\n",
  })
  try {
    const issues = docsReachabilityIssues(base)
    expect(issues.map((issue) => issue.message)).toEqual(["docs/README.md からたどれません"])
    expect(issues[0]?.file).toBe(join(base, "docs/orphan.md"))
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("docs/README.md から辿れる文書は報告しない", () => {
  const base = fixture({
    "docs/README.md": "- [arch](./arch/README.md)\n- [直接](./direct.md)\n",
    "docs/arch/README.md": "- [詳細](./detail.md#section-1)\n",
    "docs/arch/detail.md": "# 詳細\n",
    "docs/direct.md": "# 直接\n",
  })
  try {
    expect(docsReachabilityIssues(base)).toEqual([])
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("過去セッションのブランチ名を検出する", () => {
  const base = fixture({ "a.md": "push は `git push origin arena/12345678-repo` で行う。\n" })
  try {
    expect(branchRefs(join(base, "a.md")).map(([, ref]) => ref)).toEqual(["arena/12345678-repo"])
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("URL の中の似た文字列はブランチ名として扱わない", () => {
  const base = fixture({ "a.md": "https://example.com/arena/some-branch を参照。\n" })
  try {
    expect(branchRefs(join(base, "a.md"))).toEqual([])
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("日本語の文があるかを判定する", () => {
  expect(hasJapaneseProse("# 見出し\n本文です。English is allowed.")).toBe(true)
  expect(hasJapaneseProse("# Heading\nEnglish only.")).toBe(false)
})

test("language gate detects disallowed character; scissors and warnings work", () => {
  expect(classify(String.fromCodePoint(0x52a8))?.level).toBe("error")
  expect(classify(String.fromCodePoint(0x20b9f))?.level).toBe("warn")
  expect(classify("﨑")).toBeNull()
  expect(findIssues(stripCommit(`fix: OK\n# ${String.fromCodePoint(0x52a8)}\n`))).toHaveLength(0)
})

test("doc links and Mermaid negative fixtures", () => {
  const d = mkdtempSync(join(tmpdir(), "check-docs-")),
    p = join(d, "doc.md")
  writeFileSync(p, "[broken](missing.md)\n")
  expect(brokenLinks(p)).toHaveLength(1)
  expect(checkBlock(["flowchart TD", "flowchart TD"])).toHaveLength(1)
  expect(blocks("```mermaid\nflowchart TD\n```\n")).toHaveLength(1)
})

test("link checker handles encoded paths, query strings and root-relative links", () => {
  const d = mkdtempSync(join(tmpdir(), "check-docs-"))
  mkdirSync(join(d, "docs"))
  writeFileSync(join(d, "file name.md"), "# file\n")
  writeFileSync(
    join(d, "docs/page.md"),
    "[one](../file%20name.md) [two](../file%20name.md?raw=1#file) [three](/file%20name.md)\n",
  )
  expect(brokenLinks(join(d, "docs/page.md"), d)).toEqual([])
  writeFileSync(join(d, "docs/page.md"), "[bad](missing%20name.md)\n")
  expect(brokenLinks(join(d, "docs/page.md"), d)).toHaveLength(1)
})

test("Mermaid checker reports an unclosed fenced diagram", () => {
  const d = mkdtempSync(join(tmpdir(), "check-docs-"))
  writeFileSync(join(d, "broken.md"), "```mermaid\nflowchart TD\n  A --> B\n")
  expect(checkMermaid(d)).toBe(1)
})
