import path from "node:path"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { viteSingleFile } from "vite-plugin-singlefile"
import { defineConfig } from "vitest/config"

const root = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  server: {
    // サンドボックスのプレビュー（https://<port>-<id>.e2b.app）から開けるよう、
    // すべてのインターフェースで待ち受け、ホスト名の検査を通す。
    host: "0.0.0.0",
    allowedHosts: true,
  },
  resolve: {
    alias: { "@": path.resolve(root, "src") },
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts", "tests/**/*.test.ts"],
    // テストのときだけ Worker プールを Node 用のシムに差し替える（test/poolShim.ts）。
    // ビルドでは本物の src/workers/pool.ts を使う。
    alias: { "@/workers/pool": path.resolve(root, "test/poolShim.ts") },
    // サンプル生成・解析・同期の待ち合わせを含むため、既定の 5 秒では足りない。
    testTimeout: 120000,
    hookTimeout: 120000,
  },
})
