# INIT_PLAN — 承認済み初期化計画（MineVault）


> 追記（2026-12-29）: 本文は初期化時点（2026-12-13）の記録です。当時は Bun を使っていましたが、同日 pnpm + Node.js へ移行しました（T-013）。現在のコマンドの正本は [`AGENTS.md`](../../AGENTS.md) §6.1 です。
> 承認日時: 2026-12-13 17:57 JST / 承認方法: ask_user「実行する」
> 本ファイルが承認時点の計画本文（plan_hash の対象）。実行はこの計画と許可リストの範囲内のみ。

## 修正 1（2026-12-13・承認: ask_user「将来も壊れない形に修正」）

検証中に `tests/setup.test.ts` のテンプレート純度テスト（`published docs start without the template author's completed tasks or plans`）が、初期化の正当な成果（`INIT_PLAN.md` / `INIT_STATE.md` / 登録タスク）と衝突して FAIL したため、計画を以下のように修正した。

- **許可リスト追加**: `tests/setup.test.ts`（1 ファイルのみ）
- **変更内容（将来安全版）**:
  - `docs/planning/` の完全一致断言を「テンプレート由来の雛形（`README.md`・`_TEMPLATE.md`）の存在確認」に緩和。派生プロジェクトの計画・初期化記録は許可。
  - `docs/adr/`・`docs/audit/` の完全一致断言を同様に「由来ファイル（`README.md` / `index.md`）の存在確認」に緩和。将来の ADR 追加でも壊れない。
  - 「タスク表が空」「『登録済みのタスクはありません』を含む」断言を撤去（初期化後にタスクが登録されるのが正当な状態）。
  - 残す guards: `task-list.md` の構成見出し（運用ルール・タスク一覧）が在ること、テンプレート作成者由来の `PR #NN` 参照が無いこと、`docs/arch/milestones.md` が無いこと。
  - テスト名を内容に合わせて改名。
- **変更しないもの**: 上記以外の全ファイル。元テストのテンプレート純度を守る意図は、残す guards に引き継ぐ。

## ① スロット表

| id | value | state | evidence | confidence |
| :--- | :--- | :--- | :--- | :--- |
| domain | ゲーム関連ツール・アプリ（Minecraft 管理ツール） | confirmed | ask_user R1 | high |
| goal | Minecraft インスタンス全体をブラウザ上で一元管理できる統合管理ツール | confirmed | ask_user R1 | high |
| success | 機能が動いて使えてリリースできる | confirmed | ask_user R1 | high |
| name | MineVault | confirmed | ask_user R2（リポジトリ名と一致） | high |
| non_goals | 特にない | confirmed | ask_user R1 | high |
| stack | テンプレート標準のまま（Bun 1.4.4 / TS 6 / Biome 2.5.15 / Knip 6.43.0） | verified | `package.json` | high |
| verify | `bun run check` を正本に保ち、E2E・統合テスト等を導入したい（具体は設計時） | confirmed | ask_user R2 | medium |
| constraints | 特にない | confirmed | ask_user R2 | high |
| prune_skills | 未定（既定: 削除しない） | unknown | — | — |

**検証可能スロットの result**: `stack` = **verified**（リポジトリの `package.json` と照合。外部検索は不要なため search/fetch = 0）。`conflict`・`error`・`proposed` は残っていない。

## ② 書き換え対象（許可リスト）

| # | パス | 書くこと |
| ---: | :--- | :--- |
| 0 | `docs/planning/INIT_STATE.md` | 承認・ハッシュの記録（常時可） |
| 1 | `docs/planning/INIT_PLAN.md` | 承認済み計画の保存（新規） |
| 2 | `docs/arch/product.md` | 目的・対象・非目標・用語 |
| 3 | `AGENTS.md` **§6 のみ** | 環境・検証・制約（§1〜§5・§7・§8 は不変） |
| 4 | `.agent/rules/project-template.md` | §6 と揃える |
| 5 | `.agent/skills/project-overview/SKILL.md` | MineVault の全体像へ書き換え |
| 6 | `README.md` | `TEMPLATE_REPO` → MineVault の概要・使い方 |
| 7 | `docs/arch/architecture.md` | 最小限の構成記述 |
| 8 | `docs/task-list.md` | 承認した最初のタスク |
| 9 | `docs/README.md` | 目次更新 |
| 10 | 環境準備（非文書） | Bun 導入 → `bun install --frozen-lockfile`（`.githooks` 自動有効化） |

**触らないファイル**: 許可リスト外すべて（`.agent/rules/` の他ルール、`scripts/`、`tests/`、`.github/`、`biome.json` 等。`package.json` は §6.1 の変更が確定しない限り今回触らない）。

## ③ スキル

- **残す**: 全スキル現状維持（`prune_skills` 未定のため既定どおり削除しない）
- **削除**: なし

## ④ 最初のタスク（製品実装は含まない）

1. 環境準備: Bun 1.4.4+ 導入・`bun install --frozen-lockfile`・フック有効化の確認
2. 許可リスト ②の文書群の書き換え（承認計画に従い冪等実行）
3. 検証: `bun run check`（+ §6.1 記録分）と `make links` を PASS させ、`docs/task-list.md` に証拠を記録して commit → 本ブランチへ push

## ⑤ やらないこと

- 製品機能（Minecraft 管理ツール本体）の実装
- 許可リスト外のファイル変更・スキルの自動削除
- 承認前のプロジェクト文書の書き換え
- 未記録コマンドの捏造・実行

## ⑥ 予算消費

| 資源 | 使用 / 上限 |
| :--- | :--- |
| ask_rounds | **2 / 8** |
| search | 0 / 12 |
| fetch | 0 / 12 |
| plan_revisions | 0 / 6 |
