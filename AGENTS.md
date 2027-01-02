# AGENTS.md

AI Agent が本プロジェクトを変更する時の**開発規約**。最優先は「速く大量に作ること」ではなく**「常に復旧可能で、壊れた状態を長時間維持しないこと」**。

> 🔗 **クロスツール**: AGENTS.md は 24+ ツールが読む公開標準（[agents.md](https://agents.md/)）。正本は本ファイルと `.agent/` で、ツール別の別名ファイルや symlink は置かない。

## 1. 基本方針と作業単位

### 1.1 基本原則
- **小さく実装 → 検証 → 修正 → commit → 次** を徹底する。まとめて実装して最後に一括デバッグしない。
- 「ついでに改善できそう」でスコープを広げない（**目的外の**機能追加・設計変更・大規模リファクタは禁止）。目的達成に必要な作業は範囲に含まれる（§1.3）。
- 詳細ルールは `.agent/rules/`、手順は `.agent/skills/`、進捗の正本は `docs/task-list.md`。

### 1.2 作業単位の粒度
1 タスク = **1 つの意味のある論理的単位**。大規模変更は「設計 → 基盤 → 項目A（検証・commit）→ 項目B」に分割する。

| 区分 | 例 |
| :--- | :--- |
| 良い（適切） | 章の執筆 / データの一括変換 / 調査項目 1 つの完了 / 設定 1 つの移行 |
| 悪い（細かい） | 語句を 1 つ直すごとに commit / 数値を 1 つ変えるごとに検証 |
| 悪い（大きい） | 複数の章・データ源・成果物を 1 タスクで一括作成 |

### 1.3 自律的なタスク遂行（Autonomy）

詳細の正本は `.agent/rules/06_autonomy.md`。要点は次のとおり。

- **§1.3.1 目的を優先する**: 指示の字面ではなく目的で判断する。指定作業は手段であり、範囲の上限ではない。
- **§1.3.2 必要な作業を自分で判断する**: 不足・不整合（依存・エラー処理・テスト・文書）を見つけたら原因を調べて直す。
- **§1.3.3 実行と検証を繰り返す**: 1 作業の完了で満足せず、最終目的が達成されたかで判断する（§5）。
- **§1.3.4 裁量と安全性**: 目的に必要な変更は逐一許可を求めず行う。破壊的変更・データ削除・秘密情報・外部公開・金銭は事前許可（§4.3・§4.3.1）。
- **§1.3.5 完了報告**: 追加で判断した作業と検証結果を報告し、未確認のことを完了と言わない（§7.2・§7.3）。

範囲の線引き: 「これをやらなければ目的は達成されるか」。達成されるなら目的外（`.agent/rules/06_autonomy.md` §1.2）。

## 2. 開発ワークフローと境界（Workflow / Boundaries）

検証が失敗した状態で次へ進んではならない。

1. 仕様・既存コード確認（`git status` / `README.md` / `docs/`）
2. 実装方針決定
3. 実装（最小限の差分）
4. 検証（§3.1・§6.1 の記録分をすべて実行）→ 失敗時は原因特定・修正し**再度全検証**
5. `git diff` で意図しない変更がないか確認
6. commit（Conventional Commits 形式）
7. 完了・停止（勝手に次のタスクを開始しない）

| 種別 | 内容（禁止には代わりにやることを対にする） |
| :--- | :--- |
| 常にやる | commit 前に全検証 / 差分の自己レビュー / 証拠付きの完了報告 / タスクリストへの記録 |
| 先に聞く | 結果が大きく変わる方針の分岐 / 仕様が未確定 / 破壊的変更 / 外部への公開・金銭の発生 / 監査記録・既存行の書き換え（§1.3.4） |
| やらない | 未記録コマンドの捏造 → §6.1 に記録してから実行 |
| やらない | テストの削除・skip・緩和 → 根本原因を最小範囲で修正 |
| やらない | `main` 等への直接 push → 固定ブランチへ push し PR を作る（§4.4） |
| やらない | 秘密情報の commit → `.gitleaks.toml` の検査を通す |

## 3. テスト・品質保証（Testing）

### 3.1 検証コマンドの実行
- **定義された検証手段のみ**を使う。未記録のコマンドを捏造・実行しない（正本は §6.1。無ければ先に確認する）。
- commit 前に記録済み検証をすべて PASS させる。watch モードではなく一回実行（run 相当）を使う。
- 実行できない検証は無理に回避せず、**できなかった事実と理由を報告**する（§6.2）。exit code 0 だけで成功とせず、期待した成果物・出力・負例で no-op を排除する（`.agent/rules/04_verification.md`）。環境起因の既知エラーは §6 に追記して引き継ぐ。

### 3.2 エラー対応と品質維持
- エラーはメッセージ・スタックトレースから根本原因を特定し、最小範囲で修正する。
- **テストを通すためだけの不正な修正は厳禁**（削除・skip・緩和・安易な `any`・Lint 無効化）。代わりに根本原因を直す。
- 既存テストが落ちたら「テストが間違っている」と即断せず、既存仕様を壊していないか確認する。

### 3.3 既存バグの扱い
タスクを妨げるバグと**目的達成に必要な不整合**は必要最小限の修正（§1.3.2）、目的と無関係な既存バグは勝手に直さず報告する。可能なら回帰テストを追加する。

### 3.4 機械検証されない規約（レビューと記録で担保する）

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

## 4. Git 運用と環境復旧（Git Workflow）

Git は履歴管理ではなく**「実行環境消失・セッション切断時の復元チェックポイント」**として扱う。

### 4.1 作業開始時の現状把握
`git status` / `git branch --show-current` / `git log -5 --oneline` を必ず実行する。未コミット変更を勝手に破棄・上書き・混入させない。

#### 4.1.1 サンドボックス再構築時の復旧手順
`git log --oneline` が起点 1 件しか返さず `git status` が大量の削除＋未追跡を示すなら再構築の疑い。`git fetch origin <現在のブランチ>` 後にリモートの全パス・内容・symlink・実行権限と現物を照合し、余分な未追跡ファイルも無い場合だけ `git reset --hard FETCH_HEAD`（§4.3 の例外・初回のみ）を実行する。不一致なら停止し、未コミット作業を保護する。§6.1 の手順で環境を再構築し、`git log` と検証で健全性を確認。詳細は `.agent/hooks/sandbox-recovery.md`。

### 4.2 コミットルール
- §6.1 の検証がすべて PASS した状態でのみ commit する。事前に `git status` と `git diff` で意図しないファイルの混入を確認する。
- 大規模リファクタ・スキーマ変更・依存更新の前は、正常状態を checkpoint として commit しておく。
- メッセージは Conventional Commits（`feat` `fix` `refactor` `perf` `test` `docs` `chore` `build` `ci`）。

### 4.3 厳禁な Git 操作（明示的な指示がない限り実行禁止）
- `git reset --hard` / `git clean -fd` → 未コミット作業が消失する。**唯一の例外は §4.1.1 の `git reset --hard FETCH_HEAD`**
- `git rebase` / `git commit --amend` → 既存履歴の改変。やり直しは新しい commit で行う
- `git push --force` / `--force-with-lease` → 他者の作業を壊す

#### 4.3.1 通常の `git push` の事前許可（恒久合意）
検証がすべて PASS し意図しない差分がないと確認できたら、その場で `git push origin <セッション固定ブランチ>` を実行する（毎回確認を取らない）。サンドボックスが予告なく再構築され、ローカルコミットのみだと作業が破棄されるため。`gh pr create` も許可済み（作成後は URL を報告）。不要なプロジェクトでは本節を削除する。

### 4.4 ブランチ運用（セッション型環境）
- **作業ブランチはセッション固定**。他ブランチに push した作業は紐付かず失われる。feature branch は切らず、固定ブランチへ直接 commit + push し `main` 向け PR を作る（マージ判断はユーザー側）。
- ブランチ名はセッションごとに変わるため **`git branch --show-current` で確認**し、push は `git push origin <現在のブランチ>` と明示指定する。
- **過去セッションのブランチ名を文書に残さない**（後続セッションが別ブランチを fetch/push する事故になる）。別ブランチを依頼されても、離れる前に固定ブランチであることを説明して続ける。
- 時点記録（派生プロジェクトで作る監査記録・計画書の実績欄）も同じ。**`Branch:` の欄は作らず、コミット SHA と PR 番号で所在を書く**（書式は `.agent/hooks/log-task.md`）。

## 5. タスク完了条件（AI Agent の停止条件）

以下が**すべて**満たされた時点で完了とし、停止（回答）する。**目的外の**改善を勝手に開始してはならない（目的達成に必要な作業は §1.3 により完了前に実施する）。

- [ ] 指定された機能/修正が実装されている
- [ ] 目的達成に必要な作業（設定・依存・エラー処理・検証・記録・参照と索引の整合）が残っていない（§1.3.1）
- [ ] §6.1 に記録されたすべての検証が PASS している
- [ ] タスクと無関係なファイルの変更・意図しない差分がない
- [ ] 適切なメッセージで commit が完了している
- [ ] working tree が clean である（`git status` で確認）
- [ ] `git push origin <セッション固定ブランチ>` が完了している（§4.4）

## 6. プロジェクト固有の遵守事項（MineVault）

> この節だけ**プロジェクトごとに書き換える**。過去に踏んだ地雷・確立した運用ルールの集約場所。計画書と矛盾すれば計画書を優先し、それ以外は本節を厳守する。不要な小節は削除してよい。
> 初期化の正本: [`docs/planning/INIT_PLAN.md`](docs/planning/INIT_PLAN.md)（2026-12-13 承認）。

### 6.1 環境・ツールチェーン・検証コマンド（Commands / Setup）
- **検証の正本**: `bun run check`（9 ゲート: 内部リンク・Mermaid・日本語/英語・AGENTS.md・入口索引・Biome・型・テスト・アプリテスト）。`make check` は同じ入口。個別検査は `bun run links` / `mermaid` / `agents` / `lang` / `index`、未使用コードは独立ゲート `bun run knip`。CI も Bun 1.4.4 と `bun install --frozen-lockfile` の後に `bun run check` と `bun run knip` を実行する。
- **Git フック**: `bun install` 後に `.githooks` を自動有効化。既存の commit-msg/pre-commit は上書きせず連鎖実行。他の実行可能フックや別の `core.hooksPath` があれば安全のため導入を停止する（詳細は `docs/ops/index.md`）。
- **ランタイムとバージョン**: Bun 1.4.4+（`package.json` の `packageManager: bun@1.4.4`・CI と一致。記録時点の手元検証版は 1.4.5。版の正本は `packageManager`）。TypeScript 7.1.2・Biome 2.6.12・Knip 6.57.0・Zod 4.6.7。Node.js 26（Active LTS）は npm bin の回帰テスト専用。製品コードと検証スクリプトは Bun / TypeScript のみ（Python / Go / Rust は使わない）。ただし CI は回帰テストが黙って skip されるのを防ぐため、Go / Cargo / Python3 の存在を要求する（`CI_REQUIRE_NATIVE=1`。詳細は `docs/ops/index.md`）。
- **検証コマンド**（§3.1 の正本。実物）: 型 `bun run typecheck`（`tsc --noEmit`）/ Lint・整形 `bun x biome check .`（書き込みは `bun run format`。整形に加えて安全な lint 修正も適用する）/ テスト `bun run test`（`bun test tests/gates`）・アプリ `bun run test:app`（Vitest）・カバレッジ `bun run test:coverage`（Vitest + V8。出力は `coverage/`、Git 対象外。除外は `vite.config.ts` の `test.coverage.exclude` に理由付きで限定）/ ビルド `bun run build`（型検査と同じ。バンドル工程は無く、製品アプリ導入時に追加する）。文書 4 検査と入口索引は `bun run check` に含む。
- **まとめ実行と追加検査**（§3.1 の記録）: `bun run knip`（未使用コード・依存）/ `bun run depcruise`（層の境界。`.dependency-cruiser.cjs`）/ `bun run check:install`（導入済み `node_modules` の入口ファイル検査）/ `bun run check:all`（`check` → `check:install` → `knip` → `depcruise` → `build` を順に実行。`build` は型検査を含む）。
- **補助コマンド**（ゲート外。§3.1 の記録）: Git/PR の読み取り専用レポート `bun run git:report [--json]`（`--branch` / `--repo` / `--pr` で照合）/ コミットメッセージ形式の手動検査 `bun run commit:check <メッセージファイル>`（いずれも `bun run check` には含まれない）。
- **追加検証（未導入）**: E2E・統合テスト等の強化は導入方針・具体方式が未定（[`docs/arch/product.md`](docs/arch/product.md) §3）。導入が決まったら本節にコマンドを追記してから使う。未記録コマンドは実行しない（§3.1）。

### 6.2 サンドボックス制約（乗り越えず、迂回する）
- 本作業環境の外部ネットワークは github.com / registry.npmjs.org 等に限定される。到達不可の外部サービスはモック・サンプルデータで代替し、実 API の検証は人間に依頼する。
- Minecraft サーバー実機への接続方式は未確定。ADR で方式が確定するまで、実機接続を前提にした手順・検証を書かない。

### 6.3 リポジトリ固有の Git 制約
- 特になし。ブランチ運用・コミット規約は §4（汎用）に従う。

### 6.4 実装ルール
- 製品機能は未着手。設計確定前に推測で実装しない。方針は `docs/adr/` に記録してから着手する。
- 小さく実装 → 検証 → 記録（§1.3）を守る。進行中タスクは `docs/task-list.md` で 1 件に絞る。

### 6.5 Lint・フォーマット特有ルール（Code Style）
- `biome.json` / `tsconfig.json` の対象はリポジトリ標準のまま（`.agent/skills` と `.agent/workflows` は Biome 対象外、型検査は `scripts/` と `tests/gates/`。アプリは `tsconfig.app.json`）。抑制コメントは最小限にし、理由を隣接行へ書く。

### 6.6 成果物・表現ルール
- 文書は日本語（`bun run lang` ゲート）。技術用語は英日併記可。実測値・比較・状態一覧は表で示す（§7.1）。
- 図の正本は Mermaid ソース（`bun run mermaid`）。生成画像をリポジトリに置かない。

### 6.7 ドキュメント運用
- 目次と運用ルール `docs/README.md` / 進捗の正本 `docs/task-list.md`（状態定義・証拠記録のルールは冒頭）/ 仕様 `docs/arch/` / 計画 `docs/planning/`（`docs/planning/_TEMPLATE.md` 形式。初期化記録は `docs/planning/INIT_PLAN.md`・`docs/planning/INIT_STATE.md`）/ 調査 `docs/research/` / 監査 `docs/audit/` / 運用 `docs/ops/`
- ドキュメントを追加・削除・移動したら `docs/README.md` の目次を必ず更新する。ファイル名は短く正確、ハイフン最大 1 つ。

### 6.8 ディレクトリ構成（Project Structure）

- 構成の正本は [`docs/arch/architecture.md`](docs/arch/architecture.md) §1。アプリは `src/`（`app/`・`features/`・`shared/` の 3 層）、テストは `tests/`（`app/`・`gates/`）、検証スクリプトは `scripts/`。
- Agent の入口は [`.agent/README.md`](.agent/README.md)（索引: [rules](.agent/rules/index.md)・[skills](.agent/skills/index.md)・[hooks](.agent/hooks/index.md)）。

## 7. コミュニケーション規約（要点）

詳細の正本は `.agent/rules/05_communication.md`。要点は次のとおり。

- **§7.1 基本スタイル**: 日本語・敬体。絵文字は結果報告のみ。実測値・比較・状態は表にする。
- **§7.2 報告の形式**: 見出し（`## ✅ <タスク> 完了 (<SHA 7 桁>)`）→ 変更内容の表（追加作業を含む）→ `N files, +X / -Y` → 検証チェックリスト（未実施を明示）→ 次のアクション。
- **§7.3 事実と推測の分離**: 確認済みは断言し、未検証は「〜のはず」と明示する。
- **§7.4 質問**: 結果が大きく変わる分岐・破壊的変更・重大な矛盾だけ `ask_user` で確認する（2〜4 択、一度に 4 問まで）。
- **§7.5 Web 検索**: 最新 API・セキュリティ・ライセンス・未知のエラーは検索し、引用は `[id](url)`。
- **§7.6 失敗時**: 原因分析 → 修正方針 → 実装の順に説明し、原因を隠さない。
- **§7.7 制約の事前明示**: 実行環境・権限・外部サービスの制約は実装前に伝える。
