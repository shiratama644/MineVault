# ドキュメント索引（MineVault）

この `docs/` は MineVault の仕様・計画・進捗・判断を記録する場所です。概要と使い方は [README.md](../README.md) を参照してください。

| 場所 | 内容 |
|---|---|
| [`task-list.md`](./task-list.md) | 進捗の唯一の正本（タスク・証拠） |
| [`arch/`](./arch/README.md) | 章別仕様の目次 [`spec.md`](./arch/spec.md) と本文 [`spec/`](./arch/spec/README.md)、プロダクト定義 [`product.md`](./arch/product.md)、構成 [`architecture.md`](./arch/architecture.md)、受領アプリの設計 [`app-architecture.md`](./arch/app-architecture.md) |
| [`adr/`](./adr/README.md) | 新しい設計判断を番号順に記録 |
| [`planning/`](./planning/README.md) | 計画書の作り方と [`_TEMPLATE.md`](./planning/_TEMPLATE.md)。初期化記録 [`INIT_PLAN.md`](./planning/INIT_PLAN.md) / [`INIT_STATE.md`](./planning/INIT_STATE.md) |
| [`research/`](./research/README.md) | 調査結果と採否の記録 |
| [`audit/`](./audit/index.md) | 新たに発見した問題・差分の記録（文書と実物の矛盾一覧 [`issues-contradiction.md`](./audit/issues-contradiction.md) を含む） |
| [`ops/`](./ops/index.md) | pnpm の品質ゲートと運用手順 |
| [`upload/`](./upload/README.md) | 受領ファイルの保管庫（完全仕様書の原本。編集しない） |

## 利用時の手順

1. [`project-init`](../.agent/skills/project-init/SKILL.md) は初期設定済み（[`INIT_PLAN.md`](./planning/INIT_PLAN.md)）。通常作業は [`task-list.md`](./task-list.md) にタスクを登録し、進行中を 1 件に絞ります。
2. 計画が必要なら [`planning/_TEMPLATE.md`](./planning/_TEMPLATE.md) を使います。
3. 文書を追加・削除・移動したら、この索引を同じ変更で更新します。未確認の検証は PASS とせず、task-list の証拠に理由を残します。
