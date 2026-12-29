import { join } from "node:path"
import { isMain, runSync } from "./runtime.ts"
import { root } from "./walk.ts"
// npm bin の no-op を避けるため、CLI は実体から起動し OS 別 bin shim に依存しない。
export function checkAgents(): number {
  return runSync(
    process.execPath,
    [join(root, "node_modules/agents-md-lint/dist/cli.js"), "--root", ".", "AGENTS.md"],
    root,
  )
}
if (isMain(import.meta.url)) process.exit(checkAgents())
