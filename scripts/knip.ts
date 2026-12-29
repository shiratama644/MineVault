#!/usr/bin/env node
/** knip を実行する。oxc の raw transfer は Node で大きな ArrayBuffer を確保できず落ちるため無効化する。 */
import { spawnSync } from "node:child_process"
import { moduleDir } from "./runtime.ts"

const bin = `${moduleDir(import.meta.url)}/../node_modules/.bin/knip`
const result = spawnSync(bin, ["--reporter", "compact"], {
  stdio: "inherit",
  env: { ...process.env, KNIP_DISABLE_RAW_TRANSFER: "1" },
})
process.exit(result.status ?? 1)
