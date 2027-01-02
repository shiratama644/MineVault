import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { checkInstall, installIssues } from "../../scripts/check_install.ts"

function fixture(files: Record<string, string>): string {
  const base = mkdtempSync(join(tmpdir(), "check-install-"))
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(base, path)), { recursive: true })
    writeFileSync(join(base, path), content)
  }
  return base
}

const root = JSON.stringify({ name: "app", dependencies: { plugin: "1.0.0" } })
const plugin = JSON.stringify({ name: "plugin", exports: { ".": { import: "./dist/index.js" } } })

test("a complete install passes", () => {
  const base = fixture({
    "package.json": root,
    "node_modules/plugin/package.json": plugin,
    "node_modules/plugin/dist/index.js": "export {}\n",
  })
  try {
    expect(installIssues(base)).toEqual([])
    expect(checkInstall(base)).toBe(0)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("a missing exports entry file is reported (the Vite externalize-deps failure)", () => {
  const base = fixture({
    "package.json": root,
    "node_modules/plugin/package.json": plugin,
  })
  try {
    expect(installIssues(base)).toEqual([
      { package: "plugin", message: "入口ファイルがありません（./dist/index.js）" },
    ])
    expect(checkInstall(base)).toBe(1)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("a direct dependency whose folder is empty is reported", () => {
  const base = fixture({ "package.json": root })
  mkdirSync(join(base, "node_modules/plugin"), { recursive: true })
  try {
    expect(installIssues(base).map((issue) => issue.package)).toEqual(["plugin"])
    expect(checkInstall(base)).toBe(1)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test("a missing node_modules is reported", () => {
  const base = fixture({ "package.json": root })
  try {
    expect(checkInstall(base)).toBe(1)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})
