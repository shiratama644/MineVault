/**
 * Node 実行環境の薄い補助（旧 Bun 専用 API の置き換え）。
 *
 * このリポジトリは pnpm + Node で動かす。Bun の `import.meta.dir` / `import.meta.main` /
 * `Bun.which` に依存していた箇所は、ここを経由して Node 標準 API で実装する。
 */
import { spawnSync } from "node:child_process"
import { accessSync, constants, realpathSync } from "node:fs"
import { delimiter, dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/** 実行中のモジュールがあるディレクトリ（`import.meta.dir` 相当）。 */
export const moduleDir = (url: string | URL): string => dirname(fileURLToPath(url))

/**
 * そのモジュールがエントリポイントとして実行されたか（`import.meta.main` 相当）。
 * `scripts/` を symlink 経由で呼ぶと `argv[1]` はリンク側のパス、`import.meta.url` は実体の
 * パスになるため、比較の前に実体へ解決する（実体でないと本体が呼ばれず無出力・exit 0 になる）。
 */
export function isMain(url: string | URL): boolean {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    return fileURLToPath(url) === realpathSync(resolve(entry))
  } catch {
    return false
  }
}

/** PATH から実行ファイルを探す（`Bun.which` 相当）。見つからなければ null。 */
export function which(bin: string): string | null {
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").map((ext) => ext.toLowerCase())
      : [""]
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) continue
    for (const ext of exts) {
      const candidate = join(dir, ext ? bin + ext : bin)
      try {
        accessSync(candidate, constants.X_OK)
        return candidate
      } catch {
        // この候補は無い。次のディレクトリへ。
      }
    }
  }
  return null
}

/** コマンドを引数配列で実行する（`Bun.spawnSync` 相当）。終了コードを返す。 */
export function runSync(command: string, args: readonly string[], cwd: string): number {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" })
  return result.status ?? 1
}
