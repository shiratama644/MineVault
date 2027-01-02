import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { brokenLinks } from "../../scripts/check_doc_links.ts"
import { classify, findIssues, stripCommit } from "../../scripts/check_language.ts"
import { blocks, checkBlock, checkMermaid } from "../../scripts/check_mermaid.ts"

// 検査ゲートの負例（壊れた入力を確実に検出できることの確認）
function dir() {
  return mkdtempSync(join(tmpdir(), "gate-neg-"))
}

test("言語ゲート: 禁止文字を検出し、許容文字と注意（warn）を正しく扱う", () => {
  expect(classify(String.fromCodePoint(0x52a8))?.level).toBe("error")
  expect(classify(String.fromCodePoint(0x20b9f))?.level).toBe("warn")
  expect(classify("﨑")).toBeNull()
  expect(findIssues(stripCommit(`fix: OK\n# ${String.fromCodePoint(0x52a8)}\n`))).toHaveLength(0)
})

test("リンク検査: 存在しないリンクを検出する", () => {
  const d = dir()
  try {
    const p = join(d, "doc.md")
    writeFileSync(p, "[broken](missing.md)\n")
    expect(brokenLinks(p)).toHaveLength(1)
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})

test("リンク検査: パーセントエンコード・クエリ・ルート相対リンクを扱う", () => {
  const d = dir()
  try {
    mkdirSync(join(d, "docs"))
    writeFileSync(join(d, "file name.md"), "# file\n")
    writeFileSync(
      join(d, "docs/page.md"),
      "[one](../file%20name.md) [two](../file%20name.md?raw=1#file) [three](/file%20name.md)\n",
    )
    expect(brokenLinks(join(d, "docs/page.md"), d)).toEqual([])
    writeFileSync(join(d, "docs/page.md"), "[bad](missing%20name.md)\n")
    expect(brokenLinks(join(d, "docs/page.md"), d)).toHaveLength(1)
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})

test("Mermaid 検査: 不正なブロックと未閉じのフェンスを検出する", () => {
  expect(checkBlock(["flowchart TD", "flowchart TD"])).toHaveLength(1)
  expect(blocks("```mermaid\nflowchart TD\n```\n")).toHaveLength(1)
  const d = dir()
  try {
    writeFileSync(join(d, "broken.md"), "```mermaid\nflowchart TD\n  A --> B\n")
    expect(checkMermaid(d)).toBe(1)
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})
