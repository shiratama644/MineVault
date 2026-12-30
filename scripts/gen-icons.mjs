// src/components/ui/iconPaths.ts を @material-symbols/svg-400（rounded）から再生成する。
// 使い方: node scripts/gen-icons.mjs [追加するアイコン名 ...]
import fs from "node:fs"

const dir = "node_modules/@material-symbols/svg-400/rounded/"
const out = "src/components/ui/iconPaths.ts"
const current = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : ""
const existing = current
  ? Object.keys(JSON.parse(current.slice(current.indexOf("= ") + 2).replace(/;\s*$/, "")))
  : []
const names = [...new Set([...existing, ...process.argv.slice(2)])].sort()
const d = (svg) => (/ d="([^"]+)"/.exec(svg) ?? [])[1]
const paths = {}
const missing = []
for (const n of names) {
  try {
    paths[n] = [
      d(fs.readFileSync(`${dir}${n}.svg`, "utf8")),
      d(fs.readFileSync(`${dir}${n}-fill.svg`, "utf8")),
    ]
  } catch {
    missing.push(n)
  }
}
fs.writeFileSync(
  out,
  `/* 自動生成: @material-symbols/svg-400 (rounded) の outline / fill パス */\nexport const ICON_PATHS: Record<string, [string, string]> = ${JSON.stringify(paths)};\n`,
)
console.log(
  `icons: ${Object.keys(paths).length}${missing.length ? ` / missing: ${missing.join(", ")}` : ""}`,
)
