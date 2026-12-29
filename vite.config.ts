import path from "node:path"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { viteSingleFile } from "vite-plugin-singlefile"
import { defineConfig } from "vitest/config"

const root = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: {
    alias: [
      // テストでは Worker のプールを Node 用のシムに差し替える（test/poolShim.ts）。
      { find: "@/workers/pool", replacement: path.resolve(root, "test/poolShim.ts") },
      { find: "@", replacement: path.resolve(root, "src") },
    ],
  },
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // サンプル生成・解析・同期の待ち合わせを含むため、既定の 5 秒では足りない。
    testTimeout: 120000,
    hookTimeout: 120000,
  },
})
