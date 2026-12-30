# MineVault

**Minecraft のインスタンス全体をブラウザ上で一元管理できる統合管理ツール**（構想段階・製品機能は未実装）。

複数の Minecraft インスタンスの状態把握と操作を 1 つの管理画面に集約することを目指しています。現在のリポジトリは、この目的で Bun ベースの開発テンプレートから初期化された開発基盤です（初期化記 [`docs/planning/INIT_PLAN.md`](docs/planning/INIT_PLAN.md)）。

## 現状

| 項目 | 状態 |
| --- | --- |
| プロジェクト初期化（文書・検証ゲート・Agent 設定） | ✅ 完了（2026-12-13） |
| 製品設計（仕様 v2.8 の策定） | ✅ 完了（2026-12-13） |
| 製品設計の検証（M0a） | 🟡 調査中（T-009） |
| 製品機能の実装 | 🔴 未着手 |

進捗と証拠の正本は [`docs/task-list.md`](docs/task-list.md)、プロダクト定義は [`docs/arch/product.md`](docs/arch/product.md) を参照してください。

## 開発環境と検証

前提: **Bun 1.4.4 以降**（`package.json` の `packageManager` と一致）。

```bash
bun install --frozen-lockfile   # 依存の固定導入（.githooks を自動有効化）
bun run check                   # CI と同じ 9 ゲート（内部リンク・Mermaid・言語・AGENTS.md・索引・Biome・型・テスト・アプリテスト）
make check                      # 同じ入口の互換コマンド
bun run knip                    # 未使用コードの独立ゲート
bun run check:install           # 導入済み node_modules の入口ファイル検査（壊れた導入の検出）
bun run check:all               # 全ゲート（check・check:install・knip・build）を順に実行
bun run format                  # 整形＋自動修正（Biome）
```

個別検査は `bun run links` / `mermaid` / `agents` / `lang` / `index` / `test`。コマンドの正本は [`AGENTS.md`](AGENTS.md) §6.1、運用手順は [`docs/ops/index.md`](docs/ops/index.md) を参照してください。

## ドキュメント

- [`docs/README.md`](docs/README.md) — 全ドキュメントの目次
- [`AGENTS.md`](AGENTS.md) — 作業規約（§6 は本プロジェクト固有）
- [`.agent/skills/project-overview/SKILL.md`](.agent/skills/project-overview/SKILL.md) — リポジトリ全体像

## ライセンス

[LICENSE](LICENSE) を参照してください。
