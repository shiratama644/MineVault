# 機械検証されない規約の担保方法

この文書は [`AGENTS.md`](../../AGENTS.md) §3.4 から移したものです。表の § 番号は `AGENTS.md` の節を指します。規約の正本は `AGENTS.md` と `.agent/`、進捗の正本は [`task-list.md`](../task-list.md) です。

`bun run check` と CI が機械的に検査するのは、内部リンク・過去のブランチ名・Mermaid・言語（日本語と英語の文字種、および日本語の文が無い文書の警告）・AGENTS.md・入口索引（`docs/` 全体が `docs/README.md` からたどれるかを含む）・Biome・型・テスト・knip・秘密情報・Actions 監査・依存脆弱性です。それ以外の規約はゲートでは強制されないため、差分レビューと `docs/task-list.md` の記録で担保します。

| 規約 | 担保方法 |
| :--- | :--- |
| §1.1 の目的外拡張の禁止 / §1.2 の作業単位 | 計画書 §9 と差分レビュー |
| §3.1 の watch モード禁止・§6.1 外コマンドの禁止 | 実行コマンドの自己申告（記録済みのみ使う） |
| §3.2 のテスト削除・skip・緩和の禁止 | 差分レビュー |
| §4.4 のブランチ固定 | `.agent/settings.json` の deny と `.agent/hooks/block-dangerous-git.sh` は main/master・force push を止めるが、任意の別ブランチへの push は防げない |
| §5 の task-list 更新 | `.agent/hooks/log-task.md` の手順と差分レビュー |
| §7 の文体・表・絵文字 | 差分レビュー |
| `.agent/rules` の `paths` 発火・スキルの自動発火 | ホスト（Claude Code 等）依存。本リポジトリでは入口ファイルを手動で読む |
| ADR・監査記録の追記のみ | 差分レビュー |
| 文書の命名規約（`.agent/rules/03_doc-style.md` §3） | 差分レビュー |
| §2 の秘密情報の検査 | CI の gitleaks が検査する。ローカルの pre-commit は `.env` の混入（ファイル名）だけを見る |
| §4.2 のコミット形式 | `.githooks/commit-msg` がローカルで検査する。CI はコミットメッセージを検証しない |
| コミットメッセージの日本語（`.agent/rules/03_doc-style.md` §1） | `.githooks/commit-msg` が日本語・英語以外の文字を拒否する。日本語であること自体は強制しない |
| カバレッジ 80%・E2E 必須（`.agent/rules/common/testing.md`） | 計測手段は `bun run test:coverage`（§6.1）。2026-12-29 の実測は Statements 60.94%・Branches 52.20%・Functions 55.23%・Lines 63.04% で、目標 80% は未達（`docs/ops/coverage-2026-12-29.md`）。UI 層は React Testing Library（jsdom）で DOM テストを導入済み（`tests/app/features/*/components`・`tests/app/shared/ui`）。未テストは ProjectDetail・AppShell。E2E は未導入（§6.1） |
| バイナリ・大きいファイルを Git に入れない（§2） | サイズ・拡張子の検査はしない。差分レビューで確認する（受領 ZIP 948 KB は追跡下） |
| `.agent/settings.json` の妥当性 | 機械検査なし。変更時は差分レビューで確認する |
| §5 の完了条件（clean tree・push） | 実行手順で担保。完了時に `git status` を確認する |
| サブエージェント規約（`.agent/rules/common/agents.md`） | ホストが `Task` / `Agent` ツールを持つ場合だけ有効。本リポジトリの検証対象外 |
| フックの出力契約（JSON + `exit 0`） | 自動テストなし。手動実行と差分レビューで確認する |
