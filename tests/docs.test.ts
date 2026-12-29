import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { branchRefs } from "../scripts/check_doc_links.ts"
import { docsReachabilityIssues } from "../scripts/check_index.ts"
import { hasJapaneseProse } from "../scripts/check_language.ts"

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
