import path from "node:path"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { VitePWA } from "vite-plugin-pwa"
import { viteSingleFile } from "vite-plugin-singlefile"
import { defineConfig } from "vitest/config"

const root = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    viteSingleFile(),
    VitePWA({
      // 登録は src/app/main.tsx の virtual:pwa-register で行う（injectRegister は使わない）。
      injectRegister: false,
      // マニフェストは public/manifest.webmanifest をそのまま使い、index.html から参照する。
      manifest: false,
      // 新版は待たずに有効化し、次回の読み込みから反映する（更新案内ダイアログは T-015）。
      registerType: "autoUpdate",
      workbox: {
        // 同一オリジンのビルド成果物だけをプリキャッシュする（仕様 §5.2・§12.6）。
        globPatterns: ["**/*.{html,webmanifest,png}"],
        // アプリ本体は単一 HTML（約 2.8 MB、フォントを内包）。既定の 2 MB を超えるとオフライン起動できないため上限を明示する。
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: "index.html",
        // 実行時キャッシュは設けない。Modrinth API・CDN・外部フォントは SW を素通りさせる。
        runtimeCaching: [],
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  server: {
    // サンドボックスのプレビュー（https://<port>-<id>.e2b.app）から開けるよう、
    // すべてのインターフェースで待ち受け、ホスト名の検査を通す。
    host: "0.0.0.0",
    allowedHosts: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(root, "src"),
      "@app": path.resolve(root, "src/app"),
      "@features": path.resolve(root, "src/features"),
      "@shared": path.resolve(root, "src/shared"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/app/**/*.test.ts", "tests/app/**/*.test.tsx"],
    // 乱数の種固定など、全テスト共通の前提（tests/app/support/setup.ts）
    setupFiles: ["tests/app/support/setup.ts"],
    // テストのときだけ Worker プールを Node 用のシムに差し替える（tests/app/poolShim.ts）。
    // ビルドでは本物の src/shared/infra/workers/pool.ts を使う。
    alias: { "@shared/infra/workers/pool": path.resolve(root, "tests/app/poolShim.ts") },
    // @material/material-color-utilities は拡張子なしの相対 import を含み、Node の素の ESM では解決できない。
    // Vite 経由で変換させる（本番ビルドは従来どおり Vite が解決するため影響なし）。
    server: { deps: { inline: ["@material/material-color-utilities"] } },
    // カバレッジ計測（`bun run test:coverage`）。除外は「実行時に意味を持たない起動グルー」だけに限る。
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        // Worker の起動グルー（self.onmessage への登録のみ）。中身の処理は tasks/*・protocol.ts で検証する
        "src/shared/infra/workers/*.worker.ts",
        // 型宣言のみ（実行コードを持たない）
        "src/**/*.d.ts",
      ],
      reporter: ["text-summary", "text", "json-summary"],
      reportsDirectory: "coverage",
    },
    // サンプル生成・解析・同期の待ち合わせを含むため、既定の 5 秒では足りない。
    testTimeout: 120000,
    hookTimeout: 120000,
  },
})
