---
paths:
  - "AGENTS.md"
  - ".agent/skills/project-overview/**"
  - ".agent/skills/project-init/**"
---

# Rule 05: プロジェクト固有の遵守事項（MineVault）

> 優先度: **HIGH** — このファイルは `AGENTS.md §6` と対応する。
>
> **正本は [`AGENTS.md`](../../AGENTS.md) §6。** 矛盾したら §6 を優先する。
> 初期設定の手順は [`project-init`](../skills/project-init/SKILL.md)、承認済み計画は [`INIT_PLAN.md`](../../docs/planning/INIT_PLAN.md)。

`AGENTS.md §6` と対応するチェックリスト（2026-12-13 初期化）。

## 1. 環境・ツールチェーン（§6.1相当）

- 使用言語・ランタイム: Node.js 22.18+（`engines`）と pnpm 12.31.0（`packageManager: pnpm@12.31.0`）/ TypeScript 6。Bun / Python / Go / Rust は使わない。
- 依存管理: pnpm（`pnpm-lock.yaml` 固定。`pnpm install --frozen-lockfile`。`pnpm-workspace.yaml` で `minimumReleaseAge` と `packageImportMethod: copy`）
- 検証コマンド: `pnpm run check`（正本・9 ゲート）/ `make check` / 個別 `pnpm run links` `mermaid` `agents` `lang` `index` `test` / 未使用コード `pnpm run knip`。`AGENTS.md §6.1` と一致させる。
- E2E・統合テストは未導入。導入が決まったら §6.1 に追記してから使う。

## 2. サンドボックス制約（§6.2相当）

| 制約 | 対処 |
|---|---|
| 外部ネットワークが github.com / registry.npmjs.org 等に限定 | 到達不可の外部サービスはモック・サンプルデータで代替。実 API の検証は人間に依頼 |
| Minecraft 実機への接続方式が未確定 | ADR で方式確定まで実機接続を前提にしない |

## 3. リポジトリ固有の Git 制約（§6.3相当）

- 特になし。ブランチ運用・コミット規約は `AGENTS.md` §4 に従う。

## 4. 実装ルール（§6.4相当）

- 製品機能は未着手。設計確定前の推測実装をしない。方針は `docs/adr/` に記録してから着手する。
- 進行中タスクは `docs/task-list.md` で 1 件に絞る。小さな実装 → 検証 → 記録のサイクルを守る。

## 5. Lint・フォーマット特有ルール（§6.5相当）

- `biome.json` / `tsconfig.json` の対象はテンプレートのまま。抑制コメントは最小限にし理由を隣接行へ書く。

## 6. 成果物・表現ルール（§6.6相当）

- 文書は日本語（`pnpm run lang`）。実測値・比較・状態一覧は表で示す。図の正本は Mermaid ソース。

## 7. ドキュメント運用（§6.7相当）

- 構成・命名・運用ルール: `docs/README.md`
- タスク進捗管理: `docs/task-list.md`（唯一の正本）
- 仕様: `docs/arch/`（product / architecture）/ 計画: `docs/planning/`（`_TEMPLATE.md`・初期化記録 `INIT_PLAN.md` / `INIT_STATE.md`）
- 文書を追加・削除・移動したら `docs/README.md` の目次を同じ変更で更新する。
