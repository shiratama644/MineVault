/**
 * 受領アプリ同梱のコアテストを実行する。
 *
 * `test/core.test.ts` は独自ランナー（esbuild でバンドルして node で実行）のため、
 * Vitest へ移行するまでの暫定スクリプトとしてここから起動する。
 * 引数・ alias は受領アプリの実行手順をそのまま踏襲する。
 */
import { spawnSync } from "node:child_process"

const bundle = "/tmp/minevault-core-test.mjs"
const build = spawnSync(
  "bun",
  [
    "x",
    "esbuild",
    "test/core.test.ts",
    "--bundle",
    "--platform=node",
    "--format=esm",
    "--alias:@/workers/pool=./test/poolShim.ts",
    "--alias:@=./src",
    `--outfile=${bundle}`,
  ],
  { stdio: "inherit" },
)
if (build.status !== 0) {
  process.exit(build.status ?? 1)
}

const run = spawnSync(process.execPath, [bundle], { stdio: "inherit" })
process.exit(run.status ?? 1)
