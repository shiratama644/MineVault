# docs/upload — 受領ファイルの保管庫

利用者から受領した原本を、加工せずそのまま保管する場所です。**編集はしません**（編集可能な正本は [`../arch/spec.md`](../arch/spec.md) と章本文 [`../arch/spec/00-overview.md`](../arch/spec/00-overview.md) など 9 ファイルです）。

| ファイル | 内容 | 状態 |
|---|---|---|
| [`Minecraft 管理Webツール 完全仕様 v2.8.md`](./Minecraft%20管理Webツール%20完全仕様%20v2.8.md) | 完全仕様書 v2.8（§0〜§16＋付録 A/B、1,334 行） | **現行版**。編集用正本は [`../arch/spec.md`](../arch/spec.md) と同階層の `spec/` 章別本文 |
| [`Minecraft 管理Webツール 完全仕様.md`](./Minecraft%20管理Webツール%20完全仕様.md) | 完全仕様書 v2.0（§0〜§9 で欠番あり、699 行） | 旧版。v2.8 により置き換え |

- 参考: 正本は [章一覧 `../arch/spec.md`](../arch/spec.md) と `../arch/spec/` の章別本文です。原本をテーマ別に分け、節番号・要件 ID を保ったまま docs 規約に合わせています。製品のテスト方針は原本どおり Vitest とし、テンプレート自身の検証テスト（`bun test`）とは区別しています。
- リポジトリ直下の `upload/` は本ディレクトリとは別物です。受領アプリ（インスタンス管理アプリ）のソース ZIP `claude-fable-5.2-max.zip`（128 ファイル）を保管しており、編集せず取り込み時に展開します（[`docs/audit/issues-contradiction.md`](../audit/issues-contradiction.md) §4.4）。
- 改訂履歴と対応表は未受領です。原本の参照先には未受領を明記した案内ファイルを置いており、改訂履歴そのものではありません。
