# タスクリスト（MineVault）

> 本ファイルは進捗の唯一の正本です。チャットや AI の完了報告と矛盾したら本ファイルを確認します。
> 初期設定は [`project-init`](../.agent/skills/project-init/SKILL.md) に従い、承認済み計画 [`INIT_PLAN.md`](./planning/INIT_PLAN.md) のタスクを登録しました。

## 運用ルール

1. **本ファイルを進捗の唯一の正本**にします。チャットや AI の完了報告と矛盾したら本ファイルを確認します。
2. 進行中のタスクは原則 1 件。ID はプロジェクト内で一意にし、一度使った ID を再利用しません。
3. 中止したタスクは消さずに「対象外」とし、理由を残します。完了はテスト結果・成果物・コミット SHA などの証拠で判定します。
4. 詳細な計画が必要なら [`planning/_TEMPLATE.md`](./planning/_TEMPLATE.md) を使います。実環境で未検証なら「完了」ではなく「実環境検証待ち」にします。

**状態**: 未着手 / 調査中 / 実装中 / ローカル検証済み / 実環境検証待ち / 完了 / 保留 / 対象外。

## 未完了サマリー

仕様書 v2.8 をテーマ別 9 ファイルに分割し、目次・関連リンクを整備済み。M0a の検証は今後実施する。

## タスク一覧

| ID | タスク | 状態 | 進捗 | 依存 | 完了条件 | 証拠 |
|---|---|---|---:|---|---|---|
| T-001 | 環境準備: Bun 導入・`bun install --frozen-lockfile`・`.githooks` 有効化 | 完了 | 100% | — | `bun --version` ≥ 1.4.4、依存導入成功、フック有効 | 2026-12-13: Bun 1.4.5 グローバル導入 / `bun install --frozen-lockfile` 成功（128 packages、patch 適用） / `core.hooksPath=.githooks`・`bun run hooks:install` =「導入済み」 |
| T-002 | 初期化文書の書き換え（許可リスト: `INIT_PLAN.md` / `product.md` / `AGENTS.md` §6 / `project-template.md` / `project-overview` / `README.md` / `architecture.md` / `task-list.md` / `docs/README.md` ＋修正1で追加した `tests/setup.test.ts`） | 完了 | 100% | T-001 | 全パス書き換え済みで許可リスト外の変更が無い | 2026-12-13: `git diff --name-only` が許可リストと一致（リスト外 0 件） / `AGENTS.md` の差分は §6 単独（1 hunk） |
| T-003 | 検証 PASS の記録と commit / push | 完了 | 100% | T-002 | `bun run check` と `make links` が PASS、コミット SHA を本表に記録、本ブランチへ push | 2026-12-13: `bun run check` = OK 8 ゲート（65 pass / 0 fail、修正1: `tests/setup.test.ts` 承認済み） / `make links` = OK（127 ファイル） / commit `983fb32`（pre-commit で 8 ゲート再検証済み） / `git push origin arena/4e7b705e-minevault` 成功（新規リモートブランチ） |
| T-004 | 仕様書 v2.8 の docs 規約準拠化と配置（`docs/arch/spec.md` 正本・`docs/upload/` 原本格納・索引更新・既存文書の整合） | 完了 | 100% | T-003 | 正本が docs 規約（arch/・kebab-case・相対リンク・索引）に適合、`bun run check` PASS、原本が `docs/upload/` にありいつでも参照可能 | 原本 SHA-256 一致、`bun run check` 8 ゲート PASS（65 pass / 2 skip / 0 fail）。改訂履歴は未受領 |
| T-005 | 製品テストランナーを Vitest に統一（仕様書へのユーザー希望反映） | 完了 | 100% | T-004 | 製品仕様の技術スタック・テスト戦略で Vitest を指定し、テンプレート検証用 `bun test` と区別する | 仕様書と upload 索引を更新。`bun run check` 8 ゲート PASS（65 pass / 2 skip / 0 fail）。テンプレート側 `package.json` と既存回帰テストは Bun のまま。Vitest 実導入・互換性確認は M0 / M1 で実施 |
| T-006 | 完全仕様 v2.8 をテーマ別の複数ファイルへ分割し、目次・相互参照を整備 | 完了 | 100% | T-005 | 全節・付録を欠落なく分割し、番号と原本を維持。入口に章別目次と読者導線を設け、関連文書のリンクを更新。全検証 PASS | 元仕様の各節本文 9 ファイルへの分割一致を照合。原本 SHA-256 は維持。`bun run check` 結果を記録 |
