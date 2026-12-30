# ops/ — 運用手順

このフォルダには、プロジェクトを運用するための手順を置きます（例: リリースの手順、定期的な確認作業、共有アカウントや権限の扱い）。

## 書くときの注意

- 手順は、誰が読んでも同じ結果になるように具体的に書く。
- 秘密情報（パスワード・トークン・個人情報）は書かない。保管場所だけを書く。
- 手順を変えたら、同じ変更の中で更新する。

## 現在の内容

品質ゲートと読み取り専用レポートの実行方法を以下に記載します。

## 品質ゲートと読み取り専用レポート

- `bun run check` は既存の 8 ゲート（内部リンク・Mermaid・言語・AGENTS.md・入口索引・Biome・型・テスト）、`bun run knip` は未使用コード/依存の独立ゲート。Knip 6.43.0 は Node 環境の raw transfer で仮想メモリ確保に失敗するため `KNIP_DISABLE_RAW_TRANSFER=1` を固定。設定の例外は `knip.jsonc` に理由を記載。`--fix` は使わない。
- 入口索引と frontmatter は `bun run index`（`bun run check` の 1 ゲート）が検査します。同じゲートで `docs/` 配下の全 Markdown が `docs/README.md` から相対リンクでたどれるかも見ます（たどれない文書は失敗）。内部リンクのゲートは、切れたリンクに加えて文書に残った `arena/` 形式の過去ブランチ名も失敗として扱います。言語ゲートは `docs/`・`README.md`・`AGENTS.md` に日本語の文（ひらがな・カタカナ）が 1 文字も無い場合に警告を出します（失敗にはしません）。ゲートで強制されない規約と担保方法は `AGENTS.md §3.4` に一覧化しています。
- 依存の導入は `bunfig.toml` の `[install] minimumReleaseAge = 1209600`（14 日）で、公開から 14 日未満の版を入れません（サプライチェーン対策）。設定を変えるときは `AGENTS.md` §6.1 と仕様 §3.2 も同じ変更で更新します。
- gitleaks は CI で `.gitleaks.toml` を使い、文書（`.md`）を許可リストで除外します（手順書の例示を誤検知しないため）。実 secret は文書に書かず、`.env` 等も commit しません。
- `bun run git:report --json`（または `bun scripts/git_report.ts --json`）は現在の Git 状態のみ。`bun scripts/git_report.ts --branch <期待ブランチ> --repo owner/name --pr <番号> --json` は `GITHUB_TOKEN` があるときだけ PR を GET で参照する。`pass` / `fail` / `unknown` を分け、未確認時は exit 1。出力を共有するときはコミット件名に秘密がないか確認すること。トークンをコマンド引数に渡さない。
- actionlint 1.7.12 と zizmor 1.31.1 は CI の `workflow-audit` で正常・負例を実行。zizmor は `--offline --min-severity medium`（通信なしの静的監査）。actionlint の配布バイナリは SHA-256 固定。ダウンロード/検査失敗はジョブ失敗。
- OSV-Scanner v2.8.0 は `bun.lock` 全体を PR CI・毎週・手動でスキャンします。PR の dependency-review は差分を検査する別の役割。DB 通信不能・スキャン失敗を「脆弱性 0 件」と読まない。定期/手動 workflow はデフォルトブランチに反映された後に実行を確認すること。CI では Go/Cargo を必須として実ビルドのスキップを禁止します。ローカルでは両ツールがなければ 2 テストが skip になるため、CI 成功をローカルの実行済み証拠と混同しないでください。

## Termux + proot-distro 環境での注意

- Termux 本体ではなく proot-distro の Ubuntu（Android arm64、glibc）で開発する場合も、`bun install` のレイアウトは `bunfig.toml` の `linker = "hoisted"` で実ファイル配置に固定しています。isolated 形式（`node_modules/.bun` ストアへの symlink）は、proot のパス変換と組み合わさると Vite 8 がパッケージのエントリ（例: `node_modules/@vitejs/plugin-react/dist/index.js`）を解決できず、`bun run dev` が設定読み込み段階で次のエラーになって失敗します。

  ```text
  failed to load config from .../vite.config.ts
  [plugin externalize-deps] Error: Failed to resolve entry for package "@vitejs/plugin-react"
  ```

- このエラーが出たら、まずエントリファイルの有無を確認します。通常の `bun install` は既存の `node_modules` を信頼して `Checked ... (no changes)` で終わるため、途中で欠落したファイルは修復されません（実測で再現済み）。欠落していたら強制再導入します。他のパッケージマネージャで作った `node_modules` が残っている場合も、先に消してから導入し直します。

  ```shell
  ls node_modules/@vitejs/plugin-react/dist/index.js
  bun install --force   # または rm -rf node_modules && bun install
  bun run dev
  ```

  キャッシュ側まで壊れている疑いがあるときは `~/.bun/install/cache` を消してから再導入します。

## コミットメッセージの形式ゲート

`.githooks/commit-msg` は日本語/英語ゲートの後で `conventional-commits-parser` による形式検証を実行し、失敗時は commit を拒否します。見出しは `feat` / `fix` / `docs` / `test` / `refactor` / `perf` / `chore` / `build` / `ci` のいずれか、任意の英数字・`_`・`-` の scope、任意の `!`、`: ` と空でない件名。本文・Git コメント・scissors 以下は形式検証対象外です。

`bun run commit:check <コミットメッセージファイル>` は形式だけを手動検査します。`bun install` の postinstall は Git repository のルートであるとき `.githooks` を自動有効化します。既存の `.git/hooks/commit-msg` と `pre-commit` は書き換えず、新フックから検査成功後に連鎖実行します（既存の trailer 等も維持）。再実行は `bun run hooks:install`。他の実行可能な Git フックや別の `core.hooksPath` がある場合は安全のため導入を失敗させ、既存設定を変えません。Git 管理外のアーカイブでは postinstall は何も変更せず終了します。`--ignore-scripts` で依存導入した場合は自動導入されないので、`bun run hooks:install` を明示実行してください。
