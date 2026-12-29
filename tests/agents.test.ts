import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { moduleDir } from "../scripts/runtime.ts"

// pnpm の node_modules/.bin はシェルスクリプトのラッパーなので、CLI の実体を node で直接動かす。
test("agents-md-lint CLI handles clean and oversized AGENTS.md", () => {
  const dir = mkdtempSync(join(tmpdir(), "agents-bin-"))
  const bin = join(moduleDir(import.meta.url), "../node_modules/agents-md-lint/dist/cli.js")
  const file = join(dir, "AGENTS.md")
  const lint = () => spawnSync("node", [bin, "--root", dir, file], { cwd: dir, encoding: "utf8" })
  try {
    writeFileSync(file, "# Guide\n")
    const clean = lint()
    expect(clean.error).toBeUndefined()
    expect(clean.status).toBe(0)
    expect(clean.stdout).toContain("1 file(s): 0 error(s)")

    writeFileSync(file, `# Guide\n${"x".repeat(90_000)}`)
    const invalid = lint()
    expect(invalid.error).toBeUndefined()
    expect(invalid.status).toBe(1)
    expect(invalid.stdout).toContain("XP-007")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
