import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { root } from "./walk.ts"

export type Issue = { package: string; message: string }

type Manifest = {
  name?: string
  main?: string
  exports?: unknown
  types?: string
  typings?: string
  bin?: unknown
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
}

// `exports["."]` の全ての文字列ターゲット（条件付きの入れ子も含む）を集める。
// 「.」のキーが無い場合はサブパス表記ではなく直接の条件表記とみなす。
function rootTargets(exp: unknown): string[] {
  const out: string[] = []
  const walk = (value: unknown): void => {
    if (typeof value === "string") out.push(value)
    else if (value && typeof value === "object") Object.values(value).forEach(walk)
  }
  if (typeof exp === "string") return [exp]
  if (!exp || typeof exp !== "object") return out
  const record = exp as Record<string, unknown>
  const hasSubpaths = Object.keys(record).some((key) => key.startsWith("."))
  if (!hasSubpaths) walk(record)
  else if ("." in record) walk(record["."])
  return out
}

// 入口候補のいずれかが実在すれば通す（拡張子省略の exports にも対応）。
function exists(base: string, target: string): boolean {
  const file = join(base, target.replace(/^\.\//, ""))
  return [file, `${file}.js`, `${file}.mjs`, `${file}.cjs`, `${file}.json`].some((path) =>
    existsSync(path),
  )
}

function packageDirs(nodeModules: string): string[] {
  const dirs: string[] = []
  for (const entry of readdirSync(nodeModules).sort()) {
    if (entry.startsWith(".")) continue
    if (entry.startsWith("@")) {
      for (const scoped of readdirSync(join(nodeModules, entry)).sort())
        dirs.push(join(nodeModules, entry, scoped))
    } else dirs.push(join(nodeModules, entry))
  }
  return dirs
}

function readManifest(dir: string): Manifest | null {
  try {
    return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Manifest
  } catch {
    return null
  }
}

// 壊れたインストールの検出: 直接依存の欠落と、入口ファイルの欠落（Vite の
// 設定読込でエラーになる原因）を報告する。CLI 専用・型専用のパッケージは対象外。
export function installIssues(base = root): Issue[] {
  const nodeModules = join(base, "node_modules")
  const issues: Issue[] = []
  if (!existsSync(nodeModules))
    return [{ package: "node_modules", message: "存在しません（bun install を実行）" }]

  const direct = readManifest(base)
  for (const name of [
    ...Object.keys(direct?.dependencies ?? {}),
    ...Object.keys(direct?.devDependencies ?? {}),
  ]) {
    const dir = join(nodeModules, name)
    // 中身の欠落（package.json・入口）は下の全パッケージ検査で報告するので、ここはフォルダの有無だけ見る。
    if (!existsSync(dir) || !statSync(dir).isDirectory())
      issues.push({ package: name, message: "直接依存が node_modules にありません" })
  }

  for (const dir of packageDirs(nodeModules)) {
    const name = dir.slice(nodeModules.length + 1)
    const pkg = readManifest(dir)
    if (!pkg) {
      issues.push({ package: name, message: "package.json がありません（空フォルダの可能性）" })
      continue
    }
    const targets = [...rootTargets(pkg.exports), ...(pkg.main ? [pkg.main] : [])]
    if (!targets.length) {
      // 入口を持たない CLI 専用・型専用パッケージは判定しない。
      if (pkg.bin || pkg.types || pkg.typings || !existsSync(join(dir, "index.js"))) continue
      targets.push("index.js")
    }
    if (!targets.some((target) => exists(dir, target)))
      issues.push({
        package: name,
        message: `入口ファイルがありません（${targets.slice(0, 2).join(", ")}）`,
      })
  }
  return issues
}

export function checkInstall(base = root): number {
  const issues = installIssues(base)
  for (const issue of issues) console.error(`${issue.package}: ${issue.message}`)
  if (issues.length) {
    console.error(
      `NG: ${issues.length} 件の壊れた導入。rm -rf node_modules && bun pm cache rm && bun install --frozen-lockfile`,
    )
    return 1
  }
  console.log("OK: 直接依存と全パッケージの入口ファイルがあります")
  return 0
}

if (import.meta.main) process.exit(checkInstall())
