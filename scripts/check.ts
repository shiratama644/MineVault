import { spawnSync } from "node:child_process"
import { checkAgents } from "./check_agents.ts"
import { checkLinks } from "./check_doc_links.ts"
import { checkIndex } from "./check_index.ts"
import { checkLanguage } from "./check_language.ts"
import { checkMermaid } from "./check_mermaid.ts"

/** pnpm 経由で外部コマンドを実行する（Windows の .cmd も解決する）。 */
const pnpm = (args: string[]): number =>
  spawnSync(process.platform === "win32" ? "pnpm.cmd" : "pnpm", args, { stdio: "inherit" })
    .status ?? 1

const commands: Array<[string, () => number]> = [
  ["内部リンク", checkLinks],
  ["Mermaid 宣言", checkMermaid],
  ["日本語・英語ゲート", () => checkLanguage()],
  ["AGENTS.md", checkAgents],
  ["入口索引", checkIndex],
  ["Biome", () => pnpm(["exec", "biome", "check", "."])],
  ["型検査", () => pnpm(["run", "typecheck"])],
  ["テスト", () => pnpm(["exec", "vitest", "run", "tests/"])],
  ["アプリテスト", () => pnpm(["exec", "vitest", "run", "test/"])],
]
for (const [name, run] of commands) {
  console.log(`== ${name}`)
  if (run() !== 0) {
    console.error(`NG: ${name}`)
    process.exit(1)
  }
}
console.log(`OK: ${commands.length} ゲートが通りました`)
