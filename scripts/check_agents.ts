import { join } from "node:path"
import { root } from "./walk.ts"
// agents-md-lint 1.1.x は symlink 越しでも実体から起動する。CLI は実体のパスを直接指定し OS 別 bin shim に依存しない。
export function checkAgents(): number {
  const result = Bun.spawnSync(
    [
      process.execPath,
      join(root, "node_modules/agents-md-lint/dist/cli.js"),
      "--root",
      ".",
      "AGENTS.md",
    ],
    { cwd: root, stdout: "inherit", stderr: "inherit" },
  )
  return result.exitCode ?? 1
}
if (import.meta.main) process.exit(checkAgents())
