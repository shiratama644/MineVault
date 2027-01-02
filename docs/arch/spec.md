# Minecraft 管理Webツール 製品仕様書（MineVault v2.8）

> **読みやすさのため、完全仕様をテーマ別の複数ファイルに分割しています。** このページは入口と章一覧です。要件の本文は下表のリンク先にあり、原本の節番号と要件 ID を維持しています。

- **文書ステータス:** Draft for M0a。M1 着手前に §13.1 の M0a 通過が必要です。
- **受領原本:** [Minecraft 管理Webツール 完全仕様 v2.8.md](../upload/Minecraft%20管理Webツール%20完全仕様%20v2.8.md)（`docs/upload/` に未加工で保管）。
- **仕様の正本:** このページと下記 9 ファイルを合わせた文書群です。更新時は該当する章ファイルとこの目次を同時に整合させます。
- **ツール方針:** 製品のユニット／統合テストは Vitest。検査スクリプトの `bun test`（`tests/gates`）とは別です。Vitest の実導入・互換性は M0 / M1 で確認します。

## 目的別の読み方

| 知りたいこと | 参照先 |
|---|---|
| 製品の目的・対象・対応範囲 | [全体像 §0–§2](./spec/00-overview.md#section-1) |
| コード構造・データ・コマンド | [アーキテクチャ §3–§4](./spec/01-architecture.md#section-3) |
| 安全に扱うための制約 | [セキュリティ §5](./spec/02-security.md#section-5) |
| 品質目標・テスト手段 | [品質とテスト §6・§14](./spec/03-quality.md#section-6) |
| ファイル読込、Modrinth、書込／出力 | [製品ワークフロー §7–§9](./spec/04-workflows.md#section-7) |
| ライセンス・履歴・バックアップ | [運用と法務 §10–§11](./spec/05-governance.md#section-10) |
| 機能詳細・画面デザイン・ワールドマップ・統合IDE | [機能とデザイン §12・§16〜§18](./spec/06-features.md#section-18) |
| リリース順・未解決事項 | [計画と検証 §13・§15](./spec/07-delivery.md#section-13) |
| 要件の追跡・事実の出典 | [付録 A/B](./spec/08-appendices.md#section-a) |

## 章一覧

| 原本の節 | 内容 | 詳細 |
|---|---|---|
| §0–§2 | 全体像・製品定義・対応環境 | [章を開く](./spec/00-overview.md#section-0) |
| §3–§4 | アーキテクチャ・データモデル | [章を開く](./spec/01-architecture.md#section-3) |
| §5 | セキュリティ仕様 | [章を開く](./spec/02-security.md#section-5) |
| §6・§14 | 非機能要件・テスト戦略 | [章を開く](./spec/03-quality.md#section-6) |
| §7–§9 | インポート・Modrinth 管理・同期／出力 | [章を開く](./spec/04-workflows.md#section-7) |
| §10–§11 | ライセンス・履歴・バックアップ | [章を開く](./spec/05-governance.md#section-10) |
| §12・§16〜§18 | 機能詳細・デザイン・ワールドマップ・統合IDE | [章を開く](./spec/06-features.md#section-18) |
| §13・§15 | マイルストーン・未解決事項 | [章を開く](./spec/07-delivery.md#section-13) |
| 付録 A/B | 要件トレーサビリティ・出典台帳 | [章を開く](./spec/08-appendices.md#section-a) |

## 仕様を読むときの注意

- 節番号（例: §8.6）と `FR-` / `NFR-` / `SEC-` 要件 ID は受領原本との対応を保つため変更していません。各ファイルの先頭にそのファイル内の見出し一覧があります。
- 「Draft for M0a」は実装前の検証待ちを示します。仕様書を分割したことは、製品実装や M0a 検証の完了を意味しません。
- **未作成の参照先:** 本文が参照する（計画上の配置を含む）`src/features/viewers/schematic3d/`・`src/parsers/mca/`・`docs/research/POSITIONING_RESEARCH.md`・`docs/research/MODRINTH_TERMS_RESEARCH.md`・`docs/arch/compat-matrix.md`・`docs/arch/licenses.md`・`pack-formats.json`・`game-version-dates.json`・`compat-rules.json`・`fixtures/attacks/`・`fixtures/real/` はまだありません（多くは M0 で作成します）。
- **§17（ワールドマップ）と §18（統合IDE）は受領原本に無い追加節です。** 正本だけにあり、T-007 / T-008 で追加しました。原本に対応する章はありません。
- 未受領の改訂履歴と対応表は [upload 索引](../upload/README.md) を確認してください。
