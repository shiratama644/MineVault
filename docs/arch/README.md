# docs/arch — 仕様書

MineVault の**仕様・構成**を記録する場所です。進捗は [`../task-list.md`](../task-list.md)、個別の計画は [`../planning/`](../planning/README.md)、受領原本は [`../upload/`](../upload/README.md)。

## 実装・変更時に守ること

1. **仕様と実物を一致させる**。構成を変えたら、本ディレクトリと [`../../README.md`](../../README.md)・[`../../AGENTS.md`](../../AGENTS.md) を同じ変更で更新する。
2. **ADR に反する変更をしない**。覆す場合は [`../adr/`](../adr/README.md) に新しい ADR を追加してから変える。
3. **分野固有の内容を共通部分に混ぜない**。特定の言語・ツール・分野の手順は `AGENTS.md §6` または本ディレクトリの文書に書く。
4. **ファイル名は短く正確に**。ハイフンは最大 1 つ。

## 読み方

| 状況 | 最初に読むもの |
|---|---|
| 製品の全体像を知りたい | [product.md](./product.md) |
| リポジトリ構成と Agent の読み込みの流れを知りたい | [architecture.md](./architecture.md) |
| **製品仕様の正本を読みたい** | [spec.md](./spec.md)（章別 9 ファイルの入口・完全仕様書 v2.8・Draft for M0a） |
| なぜそうなっているか知りたい | [`../adr/`](../adr/README.md) |
| プロジェクトの進捗を知りたい | [`../task-list.md`](../task-list.md) |

## 仕様書一覧

| ファイル | 内容 |
|---|---|
| [spec.md](./spec.md) + [`spec/`](./spec/README.md) | **製品仕様の正本と章別本文**。v2.8 の要件 FR/NFR/SEC・アーキテクチャ・セキュリティ・製品フロー・ワールドマップ・テスト戦略・未解決事項・付録をテーマ別に分割 |
| [product.md](./product.md) | プロダクト定義（目的・対象・用語） |
| [architecture.md](./architecture.md) | リポジトリのディレクトリ構成・Agent の読み込みの流れ・責務の分担 |

- 製品アーキテクチャの詳細（4 層構造・技術スタック・データモデル）は [仕様書 §3〜§4](./spec/01-architecture.md#section-3) が正本です。章別ファイル間の移動は [spec.md](./spec.md) の章一覧から行います。
- 受領原本と旧版は [`../upload/`](../upload/README.md) に保管する。
