/**
 * 境界ルール（Feature-based 構造）。
 * - app は features・shared に依存してよい（組み立て層）
 * - features は shared に依存してよい。別の feature は公開 API（index.ts）経由のみ
 * - shared は app・features に依存しない（共有層は上位層を知らない）
 * - 循環参照は禁止
 */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "循環参照は禁止（循環は実行時の初期化順と型の解決を壊す）",
      from: {},
      to: { circular: true },
    },
    {
      name: "shared-must-not-depend-on-app-or-features",
      severity: "error",
      comment: "shared は上位層（app・features）を知らない",
      from: { path: "^src/shared" },
      to: { path: "^src/(app|features)/" },
    },
    {
      name: "features-must-not-depend-on-app",
      severity: "error",
      comment: "feature は app（組み立て層）に依存しない",
      from: { path: "^src/features/" },
      to: { path: "^src/app/" },
    },
    {
      name: "cross-feature-only-via-public-api",
      severity: "error",
      comment: "別 feature の内部は直接 import しない。公開 API（feature 直下の index.ts）経由のみ",
      from: { path: "^src/features/([^/]+)/" },
      to: {
        path: "^src/features/([^/]+)/(?!index\\.ts$)",
        pathNot: "^src/features/$1/",
      },
    },
    {
      name: "no-orphans-in-features",
      severity: "warn",
      comment: "feature 内の未使用モジュール（knip と併用）",
      from: { orphan: true, path: "^src/features/" },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.app.json" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "types"],
      mainFields: ["module", "main", "types"],
    },
    exclude: { path: "(\\.test\\.|tests/)" },
    reporterOptions: { dot: { collapsePattern: "node_modules/[^/]+" } },
  },
}
