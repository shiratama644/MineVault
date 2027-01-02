# ops/ — 運用手順

このフォルダには、プロジェクトを運用するための手順を置きます（例: リリースの手順、定期的な確認作業、共有アカウントや権限の扱い）。

## 書くときの注意

- 手順は、誰が読んでも同じ結果になるように具体的に書く。
- 秘密情報（パスワード・トークン・個人情報）は書かない。保管場所だけを書く。
- 手順を変えたら、同じ変更の中で更新する。

## 現在の内容

品質ゲートと読み取り専用レポートの実行方法を以下に記載します。

## 品質ゲートと読み取り専用レポート

- `bun run check` は9 ゲート（内部リンク・Mermaid・言語・AGENTS.md・入口索引・Biome・型・テスト・アプリテスト）、`bun run knip` は未使用コード/依存の独立ゲート。 `bun run check:install` は `node_modules` の直接依存と各パッケージの入口ファイルを検査する独立ゲート（`check` には含めない。壊れた導入は `rm -rf node_modules && bun pm cache rm && bun install --frozen-lockfile` で直す）。`bun run check:all` は `check`・`check:install`・`knip`・`build` を順に実行する。Knip 6.43.0 は Node 環境の raw transfer で仮想メモリ確保に失敗するため `KNIP_DISABLE_RAW_TRANSFER=1` を固定。設定の例外は `knip.jsonc` に理由を記載。`--fix` は使わない。
- 入口索引と frontmatter は `bun run index`（`bun run check` の 1 ゲート）が検査します。同じゲートで `docs/` 配下の全 Markdown が `docs/README.md` から相対リンクでたどれるかも見ます（たどれない文書は失敗）。内部リンクのゲートは、切れたリンクに加えて文書に残った `arena/` 形式の過去ブランチ名も失敗として扱います。言語ゲートは `docs/`・`README.md`・`AGENTS.md` に日本語の文（ひらがな・カタカナ）が 1 文字も無い場合に警告を出します（失敗にはしません）。ゲートで強制されない規約と担保方法は [`rule-enforcement.md`](./rule-enforcement.md) に一覧化しています。
- 依存の導入は `bunfig.toml` の `[install] minimumReleaseAge = 604800`（7 日）で、公開から 7 日未満の版を入れません（サプライチェーン対策。2026-12-30 にユーザー決定で 14 日から短縮）。設定を変えるときは `AGENTS.md` §6.1 と仕様 §3.2 も同じ変更で更新します。
- gitleaks は CI で `.gitleaks.toml` を使い、文書（`.md`）を許可リストで除外します（手順書の例示を誤検知しないため）。実 secret は文書に書かず、`.env` 等も commit しません。
- `bun run git:report --json`（または `bun scripts/git_report.ts --json`）は現在の Git 状態のみ。`bun scripts/git_report.ts --branch <期待ブランチ> --repo owner/name --pr <番号> --json` は `GITHUB_TOKEN` があるときだけ PR を GET で参照する。`pass` / `fail` / `unknown` を分け、未確認時は exit 1。出力を共有するときはコミット件名に秘密がないか確認すること。トークンをコマンド引数に渡さない。
- actionlint 1.7.12 と zizmor 1.31.1 は CI の `workflow-audit` で正常・負例を実行。zizmor は `--offline --min-severity medium`（通信なしの静的監査）。actionlint の配布バイナリは SHA-256 固定。ダウンロード/検査失敗はジョブ失敗。
- OSV-Scanner v2.8.0 は `bun.lock` 全体を PR CI・毎週・手動でスキャンします。2027-01-02 時点で `osv-scanner.toml` による除外はありません（`bun.lock` の有効な advisory は 0 件。取り下げ済みの 2 件は対象外）。glob は `package.json` の `overrides` で 15.0.14 に固定しています（`workbox-build` の `^11` 要求より上。クールダウン明けの 2027-01-01 以降に導入）。新しい advisory が出たら、GitHub Advisory DB の `affects` で `bun.lock` の全パッケージを照合して確認します。PR の dependency-review は差分を検査する別の役割。DB 通信不能・スキャン失敗を「脆弱性 0 件」と読まない。定期/手動 workflow はデフォルトブランチに反映された後に実行を確認すること。CI では Go/Cargo を必須として実ビルドのスキップを禁止します。ローカルでは両ツールがなければ 2 テストが skip になるため、CI 成功をローカルの実行済み証拠と混同しないでください。

## 機械検証されない規約の担保

ゲートで強制されない規約（レビューと記録で担保するもの）と、その担保方法は [`rule-enforcement.md`](./rule-enforcement.md) を参照してください。規約の正本は `AGENTS.md` です。

## テストの書き方

テストデータ（faker・fishery）、プロパティテスト（fast-check）、モック（vitest-mock-extended・msw）の使い分けと禁止事項は [`testing-guide.md`](./testing-guide.md) を参照してください。

## テストカバレッジの計測

`bun run test:coverage` で Vitest と V8 の計測を行います（出力は `coverage/`、Git 対象外）。現状の数値と未達の理由は [`coverage-2026-12-29.md`](./coverage-2026-12-29.md) を参照してください。

## コミットメッセージの形式ゲート

`.githooks/commit-msg` は日本語/英語ゲートの後で `conventional-commits-parser` による形式検証を実行し、失敗時は commit を拒否します。見出しは `feat` / `fix` / `docs` / `test` / `refactor` / `perf` / `chore` / `build` / `ci` のいずれか、任意の英数字・`_`・`-` の scope、任意の `!`、`: ` と空でない件名。本文・Git コメント・scissors 以下は形式検証対象外です。

`bun run commit:check <コミットメッセージファイル>` は形式だけを手動検査します。`bun install` の postinstall は Git repository のルートであるとき `.githooks` を自動有効化します。既存の `.git/hooks/commit-msg` と `pre-commit` は書き換えず、新フックから検査成功後に連鎖実行します（既存の trailer 等も維持）。再実行は `bun run hooks:install`。他の実行可能な Git フックや別の `core.hooksPath` がある場合は安全のため導入を失敗させ、既存設定を変えません。Git 管理外のアーカイブでは postinstall は何も変更せず終了します。`--ignore-scripts` で依存導入した場合は自動導入されないので、`bun run hooks:install` を明示実行してください。
