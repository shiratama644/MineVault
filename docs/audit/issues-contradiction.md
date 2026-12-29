# 整合性の矛盾一覧（文書 vs 実物）

> 調査日: 2026-12-29 / 対象コミット: `f7c748b` / 方法: 最初は読み取りのみで調査し、その後 `bun run check` と `bun run knip` を実測（§7）。
> 追記（2026-12-29）: 本文は Bun 時代（〜`9b7eee9`）の調査記録です。同日 pnpm + Node.js へ移行したため、`bun` を含む記述は当時の状態を指します。移行の内容は T-013（[`docs/task-list.md`](../task-list.md)）を参照してください。

> 目的: 文書・規約・設定・受領アプリの間で「どこが、どう」ずれているかを 1 か所に集約し、修正の判断材料にする。

## 1. この文書の使い方

- 事実は「文書の記述（引用）」と「実物（引用または実測）」を並べて示す。**どちらを正とするかは決めていない**（未決事項は §6）。
- 種類は次の 5 つ。修正の難易度と判断者が変わるため分けている。

| 種類 | 意味 | 主な直し方 |
| :--- | :--- | :--- |
| **F** 事実誤認 | 現状を説明している記述が実物と違う | 文書を実物に合わせる |
| **S** 仕様の未実装 | 仕様が「確定」「MUST」と書くが実装・設定が無い | 「未導入（予定時期）」を明記するか、実装する |
| **C** 文書間の矛盾 | 文書どうしが食い違う | 片方に寄せる（優先順位は §6 で決める） |
| **D** 未強制 | 規約はあるがゲート・CI・スクリプトで検査されない | `AGENTS.md §3.4` へ追記＋機械化できるものは検査を追加 |
| **P** 受領アプリとの差 | `upload/` の受領アプリと仕様書が違う | 仕様を更新するか、アプリを仕様へ寄せる |

- 重大度: **高** = 読んだ人が誤った手順を踏む / **中** = 判断材料が食い違う / **低** = 表現の不正確。
- 主な参照: [AGENTS.md](../../AGENTS.md) / [運用手順](../ops/index.md) / [構成](../arch/architecture.md) / [仕様の入口](../arch/spec.md) / [進捗](../../docs/task-list.md)。

## 2. 決定済み事項（2026-12-29 ユーザー回答）

| 項目 | 決定 |
| :--- | :--- |
| D（未強制ルール） | `AGENTS.md §3.4` に追記し、**機械化できるものは検査を実装**する |
| A1（`CLAUDE.md` / `.claude` symlink） | symlink は作らず、**文書から symlink 前提の記述を削除**する |
| A2（`upload/` の ZIP） | ZIP は**維持**する。中身はインスタンス管理アプリのソースであり、今後リファクタリングして製品実装に使う |
| 解消の進め方 | まず本書で全件を可視化し、修正は項目ごとに判断する |
| P 群（受領アプリとの差） | 仕様を目標として残し、**アプリを仕様へ寄せる**（Vite 8・Vitest・`zod`・`nbtify`）。ただし依存は固定リストではなく、開発中に追加してよい |
| アプリの取り込み順 | 先に ZIP を展開して動作を確認し、そのあとで差分を直す（T-010） |
| アプリの名称 | 仕様に合わせて **MineVault** に統一する（Craft IDE は使わない） |
| 未作成の参照先 | 他のブランチ（2 本）にも存在しないことを確認したため、参照先ごとに「（未作成）」を付ける |

## 3. 一覧（要約）

| ID | 種類 | 重大度 | ずれている内容 | 対象 |
| :--- | :--- | :--- | :--- | :--- |
| M1 | F | 低 | 「本番ビルド」と書くが、`build` は型検査のみでバンドル工程が無い | `AGENTS.md` §6.1、`.agent/hooks/verify-commit.md` |
| M2 | C | 中 | §6.1 に無いコマンドが `package.json` に 3 つある（§3.1 の「未記録コマンド禁止」と衝突） | `AGENTS.md` §3.1・§6.1、`package.json` |
| M3 | C | 中 | 共通ルールは「カバレッジ 80%」「E2E 必須」、テンプレートは未導入 | `.agent/rules/common/`、`.agent/commands/test.md`、`AGENTS.md` §6.1 |
| M4 | S | 中 | 「Vite 8 / Vitest / Playwright」を確定スタックと書くが未導入 | `docs/arch/spec/01-architecture.md` §3.2 |
| M5 | S | 中 | 存在しない `bunfig.toml` の設定値を現在形で書く | `docs/arch/spec/01-architecture.md` §3.2 |
| M6 | S | 中 | 「CI で `bun audit`」と書くが CI にステップが無い | `docs/arch/spec/02-security.md` §5.2、`.github/workflows/ci.yml` |
| M7 | S | 中 | `dependency-cruiser` を MUST と書くが依存も CI も無い | `docs/arch/spec/01-architecture.md` §3.1、`docs/arch/spec/07-delivery.md` |
| M8 | S | 高 | 存在しない `scripts/spec-lint.ts` を「CI に組み込む（MUST）」と書く | `docs/arch/spec/03-quality.md` §14.4、`docs/arch/spec/00-overview.md` §0.1 |
| M9 | F | 低 | OSV-Scanner を v2.7.1 と書くが、ピンは v2.8.0 | `docs/ops/index.md`、`.github/workflows/ci.yml` |
| M10 | C | 中 | 「Python / Go / Rust は使わない」と「CI は Go/Cargo 必須」が併記 | `AGENTS.md` §6.1、`docs/ops/index.md`、`ci.yml` |
| M11 | F | 低 | `bun run format` を「整形」と説明するが、実体は lint 修正を含む | `AGENTS.md` §6.1、`README.md` |
| A1 | F | 高 | `CLAUDE.md` と `.claude -> .agent` を存在前提で書くが、どちらも無い | `AGENTS.md`、`.agent/README.md`、`docs/arch/architecture.md` |
| A2 | F | 中 | 追跡下の `upload/claude-fable-5.2-max.zip` が、どのツリー・索引にも無い | `upload/`、`docs/arch/architecture.md`、`docs/README.md` |
| A3 | F | 低 | `tests/` の列挙に `agents.test.ts` が無い | `docs/arch/architecture.md` §1 |
| A4 | C | 中 | 「計画書はまだありません」と書きつつ `INIT_PLAN.md` / `INIT_STATE.md` が実在 | `docs/planning/README.md` |
| A5 | C | 中 | 「原本の節番号を維持」と書くが、正本だけが §17・§18 を持つ | `docs/arch/spec.md`、`docs/upload/` 原本 |
| A6 | S | 中 | 製品 `src/` ツリーを現行構成として書くが、`src/` は無い | `docs/arch/spec/01-architecture.md` §3.3 |
| A7 | S | 中 | 参照先 9 件（調査・台帳・fixture 等）が未作成 | `docs/arch/spec/` 各章 |
| E1–E11 | D | 中 | 規約はあるがゲートが無い（§4 に一覧） | `AGENTS.md` §3.4 |
| P1–P6 | P | 中 | 受領アプリと仕様書の技術スタック・構成が違う（§5 に一覧） | `upload/claude-fable-5.2-max.zip` |

## 4. 詳細

修正が済んだ項目は、各項の末尾に「状態: 修正済み」と書く。

### 4.1 起動・ビルド・テスト手順（M）

#### M1 「本番ビルド」という語と実体

- 文書: `.agent/hooks/verify-commit.md`

```text
<型チェック>   # 型チェック
<Lint>        # Lint / Format
<単体テスト>   # 単体テスト
<ビルド>       # 本番ビルド
```

- 文書: `AGENTS.md` §6.1「ビルド `bun run build`（型検査と同じ）」
- 実物: `package.json` は `"build": "bun run typecheck"`。`tsconfig.json` の対象は `scripts` と `tests` のみで、バンドラ・成果物ディレクトリ・出力設定が無い。
- ずれ: 「本番ビルド」を実行する手段が存在しない。
- 直し方（案）: `verify-commit.md` の雛形を「§6.1 の `<ビルド>` に従う（本リポジトリは型検査）」へ変更し、`AGENTS.md §6.1` に「バンドル工程は無い。製品アプリ導入時に追加する」と明記する。
- 状態: **修正済み**（`AGENTS.md` §6.1 と `verify-commit.md` を変更）

#### M2 §6.1 に記録されていないコマンド

- 文書: `AGENTS.md` §3.1「**定義された検証手段のみ**を使う。未記録のコマンドを捏造・実行しない（正本は §6.1。無ければ先に確認する）」
- 実物: `package.json` の scripts のうち、§6.1 に記載が無いものは `verify:generated`（`bun scripts/verify_generated.ts`）、`git:report`、`commit:check`。なお `postinstall` は §6.1 の「Git フック」の項で実質記録済み。
- 参考: `docs/ops/index.md` には `git:report` と `commit:check` の使い方が書かれているが、`verify:generated` は「生成物の静的検査・明示ビルド」（`docs/arch/architecture.md`）としか説明が無く、どのゲートにも含まれない。
- ずれ: 「正本は §6.1」と宣言しながら、§6.1 が全コマンドを網羅していない。
- 直し方（案）: §6.1 に 3 コマンドを追記（用途・実行タイミング）。`verify:generated` はゲート外であることも書く。
- 状態: **修正済み**（§6.1 に「補助コマンド（ゲート外）」として追記）

#### M3 カバレッジ 80%・E2E

- 文書: `.agent/rules/common/testing.md`「## Minimum Test Coverage: 80%」／`.agent/commands/test.md`「新規コードのカバレッジが80%以上あるか」／`.agent/rules/common/testing.md`「3. **E2E Tests** - Critical user flows」／`.agent/agents/planner.md`「All tests pass with 80%+ coverage」
- 実物: カバレッジを測る script は無い（`package.json` に coverage 系の記録なし）。E2E ランナーも無い。`AGENTS.md` §6.1 は「**追加検証（未導入）**: E2E・統合テスト等の強化は導入方針・具体方式が未定」、`.agent/rules/project-template.md` も「E2E・統合テストは未導入」と書く。
- ずれ: 共通ルールが必須目標として書く数値を、このリポジトリでは測っていない。
- 直し方（案）: 共通ルールの該当箇所に「計測手段を §6.1 に記録した場合のみ有効」と注記する。数値目標そのものは残す。
- 状態: **修正済み**（`testing.md` と `commands/test.md` に注記し、`AGENTS.md` §3.4 に 1 行追加）

#### M4 技術スタックの「確定」と未導入

- 文書: `docs/arch/spec/01-architecture.md` §3.2

```text
| ビルド / 開発サーバー | **Vite 8**（Rolldown 統一バンドル、Bun と併用） |
| テスト | Vitest、fast-check、Playwright | §14 |
```

- 実物: `package.json` の devDependencies に `vite` / `vitest` / `playwright` は無く、`fast-check` 4.10.3 のみ。`src/` も無い。
- 位置づけ: 仕様は製品（M1 以降）の確定スタックであり、テンプレートの現状描写ではない。ただし表の見出しが「技術スタック（確定）」で、未導入であることが本文から読めない。
- 直し方（案）: 表に「導入時期」列を足し、Vite / Vitest / Playwright を「M1（未導入）」とする。
- 状態: **修正済み**（§3.2 の直前に「現状」段落を追加）

#### M5 `bunfig.toml`

- 文書: `docs/arch/spec/01-architecture.md` §3.2「新しすぎる依存は `bunfig.toml` の `[install]` セクションの `minimumReleaseAge = 1209600`（14 日）で遅延し」
- 実物（修正前）: `bunfig.toml` は無く、`trustedDependencies` も未設定だった。
- ずれ: 現在形で書かれた設定が存在しない。
- 直し方（案）: 「導入時に設定する」へ変更するか、`bunfig.toml` を作成する（インストール挙動が変わるため要判断）。
- 状態: **修正済み**（`bunfig.toml` を追加し、`minimumReleaseAge = 1209600` を設定。`trustedDependencies` は未設定のまま）

#### M6 `bun audit`

- 文書: `docs/arch/spec/02-security.md` §5.2「CI で `bun audit --audit-level=high`（high 以上でブロック）」
- 実物: `.github/workflows/ci.yml` に該当ステップは無い。依存脆弱性は `osv-lockfile`（OSV-Scanner）と `dependency-review` が担当。
- 直し方（案）: 「未導入。代替として OSV-Scanner と dependency-review を CI に置く」と明記するか、CI へ追加する。
- 状態: **修正済み**（§5.2 に「未導入」と明記。CI への追加は未着手）

#### M7 `dependency-cruiser`

- 文書: `docs/arch/spec/01-architecture.md` §3.1「AR-1〜AR-3 は `dependency-cruiser` を CI に組み込み、違反でビルドを失敗させる（MUST）」／`07-delivery.md` の M1 行
- 実物: devDependencies・CI ジョブとも無い。`src/` 未作成のため検査対象も無い。
- 直し方（案）: 「M1 で導入（現状未導入）」を本文に明記。仕様の MUST は残す。
- 状態: **修正済み**（§3.1 に「現在は未導入」と明記）

#### M8 `scripts/spec-lint.ts`

- 文書: `docs/arch/spec/03-quality.md` §14.4「実装は `scripts/spec-lint.ts`（`bun run spec-lint`…）とし…**M1 から CI に組み込む（MUST）**」／`00-overview.md` §0.1「§14.4-1 の lint が三者の整合を強制する」
- 実物: `scripts/spec-lint.ts` は無く、`package.json` に `spec-lint` script も無い。`AGENTS.md` §6.1 にも記載が無い。
- 補足: 受領原本（v2.8）は `scripts/spec-lint.mjs` と書いており、分割時に `.ts` へ表記が変わっている。
- ずれ: 存在しない検査を前提に「整合を強制する」と書いている。
- 直し方（案）: 「未実装。M1 で導入」へ変更し、`.mjs` から `.ts` への変更理由も残す。
- 状態: **修正済み**（§14.4 と §0.1 に「未実装」と明記）

#### M9 OSV-Scanner の版数

- 文書: `docs/ops/index.md`「OSV-Scanner **v2.7.1** は `bun.lock` 全体を PR CI・毎週・手動でスキャンします」
- 実物: `ci.yml` は `google/osv-scanner-action@a2b667c3… # v2.8.0`（step 名は `Scan bun.lock with OSV-Scanner v2.7.1` と旧版表記のまま）
- 直し方（案）: v2.8.0 に統一し、step 名も合わせる。
- 状態: **修正済み**（`docs/ops/index.md` と CI のステップ名を v2.8.0 に統一）

#### M10 ネイティブツールチェーン

- 文書: `AGENTS.md` §6.1「本リポジトリの検証は Bun / TypeScript のみ（Python / Go / Rust は使わない）」／`docs/ops/index.md`「CI では Go/Cargo を必須として実ビルドのスキップを禁止します」
- 実物: `ci.yml` の step「Require native build toolchains (no skipped Go/Rust tests)」が `go`・`cargo`・`python3`・`script`・`stty` を要求し、`CI_REQUIRE_NATIVE: "1"` で `bun run check` を実行する。
- ずれ: 「使わない」と「CI では必須」が同じ文書群に同居し、理由（回帰テストの skip 防止）が読み取れない。
- 直し方（案）: §6.1 を「製品コードでは使わない。回帰テストの skip を防ぐため CI は Go/Cargo/Python3 を要求する」に改める。
- 状態: **修正済み**（§6.1 のランタイム節に CI の理由を併記）

#### M11 `format` の意味

- 文書: `AGENTS.md` §6.1「Lint・整形 `bun x biome check .`（書き込みは `bun run format`）」／`README.md`「`bun run format` # 整形（Biome）」
- 実物: `"format": "biome check --write ."` は整形に加えて安全な lint 修正も適用する。
- 直し方（案）: 「整形＋自動修正」と書く。
- 状態: **修正済み**（`AGENTS.md` §6.1 と `README.md` の説明を変更）

### 4.2 構成の記述（A）

#### A1 `CLAUDE.md` / `.claude`（決定: 記述を削除 / 2026-12-29 修正済み `d3f6ece`）

- 文書: `AGENTS.md` 冒頭「🔗 **クロスツール**: `CLAUDE.md` は本ファイルへの symlink、`.claude/` は `.agent/` への symlink。」／§8.2「symlink を残す理由は Claude Code が `.claude/` と `CLAUDE.md` を第一に探すため。」／`docs/arch/architecture.md` §1 ツリーの `CLAUDE.md`・`.claude -> .agent` 行／`.agent/README.md` の同種の記述
- 実物: `CLAUDE.md` も `.claude/` も存在しない（`ls CLAUDE.md .claude` は両方 No such file）。
- 直し方（案）: 上記 4 箇所の記述を削除し、「正本は `AGENTS.md` と `.agent/`」に一本化する。§8.2 は Claude Code が `AGENTS.md` を読む場合の説明だけ残す。

#### A2 `upload/`（決定: 維持して明記）

- 実物: `git ls-files upload` は `.gitkeep` と `claude-fable-5.2-max.zip`（948,437 bytes）。`docs/upload/` は仕様書の原本置き場で、root の `upload/` とは別物。
- 文書: `docs/arch/architecture.md` §1 のツリーに root `upload/` の行が無い。`docs/README.md` の `upload/` 行は `docs/upload/` を指す。
- 中身: ZIP は 128 ファイル・932,911 bytes（展開後）の React + TypeScript アプリ（§5 参照）。
- 直し方（案）: `architecture.md` のツリーへ `upload/` を追加し、`docs/upload/README.md` に「root `upload/` は受領アプリのソース ZIP。編集せず、リファクタリング時に `src/` へ展開する」と追記。`docs/task-list.md` に「アプリの取り込み・リファクタリング」タスクを起こす。
- 状態: **修正済み**（ツリーと `docs/upload/README.md` に追記し、`docs/task-list.md` に T-010 を追加）

#### A3 `tests/` の列挙

- 文書: `docs/arch/architecture.md` §1「`tests/` # セットアップ・スキーマ・コミット・Git レポート・フック・knip・計画検証・索引の回帰テスト」
- 実物: `tests/` は `agents.test.ts` / `commit.test.ts` / `git_report.test.ts` / `hooks-install.test.ts` / `index.test.ts` / `knip.test.ts` / `plan-verify.test.ts` / `setup-schema.test.ts` / `setup.test.ts`（＋ `fixtures/`）。
- 直し方（案）: 列挙に「AGENTS.md 検査」を追加する（列挙をやめて `ls` に任せる選択肢もある）。
- 状態: **修正済み**（列挙に追加）

#### A4 `docs/planning/README.md`

- 文書: 「プロジェクト固有の計画書はまだありません。……`INIT_STATE.md`（承認前の作業記憶）と `INIT_PLAN.md`（承認された計画）を作成します。これらはテンプレート本体には含めません。」
- 実物: `docs/planning/INIT_PLAN.md` と `INIT_STATE.md` が存在し、`docs/README.md` と `AGENTS.md` §6 からリンクされている。
- 直し方（案）: 「計画書一覧」に 2 ファイルを追加し、テンプレート由来の説明を初期化済みの記述へ改める。
- 状態: **修正済み**（`docs/planning/README.md` の一覧に 2 件を追加）

#### A5 §17・§18 の位置づけ

- 文書: `docs/arch/spec.md`「要件の本文は下表のリンク先にあり、**原本の節番号と要件 ID を維持しています**」／`spec/README.md` も同旨
- 実物: 受領原本 v2.8 は §16 と付録 A/B で終わる（`## 16. デザインシステム…` が最終章）。正本は §17（ワールドマップ・FR-25）と §18（統合IDE・FR-26〜FR-33）を含む。追加は T-007 / T-008 の作業。
- ずれ: 「原本の節番号を維持」という説明だけでは、§17・§18 が正本だけの追加節であることが分からない。
- 直し方（案）: `spec.md` に「§17・§18 は原本に無い追加節（T-007 / T-008）」と明記する。
- 状態: **修正済み**（`spec.md` と `spec/README.md` に明記）

#### A6 `src/` ツリー

- 文書: `docs/arch/spec/01-architecture.md` §3.3 に `src/` 配下 11 ディレクトリの詳細ツリー
- 実物: `src/` は無い（root 直下は `AGENTS.md` / `LICENSE` / `Makefile` / `README.md` / `biome.json` / `bun.lock` / `docs` / `knip.jsonc` / `package.json` / `patches` / `scripts` / `tests` / `tsconfig.json` / `upload`）。`docs/arch/product.md` §3 は「製品機能は未実装」と書く。
- 直し方（案）: ツリーの直前に「未実装。M1 で作成する目標構成」と明記する。
- 状態: **修正済み**（§3.3 の直前に「未作成」と追加）

#### A7 参照先が未作成

- 未作成の参照先: `docs/research/POSITIONING_RESEARCH.md`、`docs/research/MODRINTH_TERMS_RESEARCH.md`、`docs/arch/compat-matrix.md`、`docs/arch/licenses.md`、`pack-formats.json`、`game-version-dates.json`、`compat-rules.json`、`fixtures/attacks/`、`fixtures/real/`
- 文書: いずれも仕様本文から参照され、多くは「M0 で作成」と書かれている（例: `00-overview.md` §1.2「M0 で一次情報から裏取りし `docs/research/POSITIONING_RESEARCH.md` に記録する（SHOULD）」）。
- ずれ: 参照はあるが実体が無い。リンクではなくコード表記なので、リンク切れゲート（`bun run links`）では検出されない。
- 直し方（案）: 各参照の直後に「（未作成・M0 で作成予定）」を付けるか、作成予定を `docs/task-list.md` のタスクに落とす。
- 状態: **修正済み**（`spec.md` に未作成の参照先を一覧化。個々の参照への注記は未着手）

### 4.3 機械強制されていないルール（D）

`AGENTS.md` §3.4 の表にあるのは「規約」と「担保方法」だけで、**どの規約が実際に検査されていないか**の一覧が無い。以下を追記候補とする。

| ID | 規約（出典） | 現状 | 機械化の案 |
| :--- | :--- | :--- | :--- |
| E1 | 「本文は日本語」（`03_doc-style.md` §1、§6.6） | `scripts/check_language.ts` は**文字種**だけを見る。英語だけの文書も通る | 見出し・本文の日本語比率を warn で出す（誤検知が多く、実装は要検討） |
| E2 | カバレッジ 80%・E2E 必須（`rules/common/testing.md`） | 計測手段が無い（M3） | script を追加するまで §3.4 に「未計測」と明記 |
| E3 | planner サブエージェント・「final message IS deliverable」（`rules/common/agents.md`） | 本環境に `Task` / `Agent` ツールが無い。`commands/plan.md` は代替手順を書くが、`rules/common/agents.md` は前提のまま | 使えない環境では該当節を「ホスト依存」と明記 |
| E4 | コミットメッセージの日本語・英語（`03_doc-style.md` §1） | `.githooks/commit-msg` は形式（Conventional Commits）だけを検査 | 件名の文字種を `check_language.ts --commit-msg` で検査済みか確認し、§3.4 に実態を書く |
| E5 | 層の依存方向・書込範囲（AR-1〜AR-5） | `src/` が無く対象外 | M8 / M7 と同じく M1 で導入 |
| E6 | バイナリを Git に入れない（§2 の境界、`architecture.md` §4） | サイズ・拡張子の検査なし（948 KB の ZIP が実例） | 追跡ファイルのサイズ上限を `check.ts` に追加（例: 1 MB） |
| E7 | 過去ブランチ名を文書に残さない（`AGENTS.md` §4.4） | 検査なし（修正前）。`docs/task-list.md` T-003 に過去セッションのブランチ名が残っていた | `check_doc_links.ts` で `arena/` 形式の文字列を検出（実装済み） |
| E8 | 文書追加時に `docs/README.md` を更新（§6.7） | `check_index.ts` は `docs/` **直下**のみ。サブディレクトリ内の追加は対象外。`post-edit-verify.sh` (B) は警告のみ | 再帰検査へ拡張（各サブディレクトリの索引 or 目次との対応） |
| E9 | ADR を残す（§6.4） | 機械判定なし | 判定困難。§3.4 に「レビューで担保」と明記 |
| E10 | `.agent/settings.json` の妥当性 | 検査なし。本環境（Arena）で deny が効くかは文書から判断不能 | JSON Schema 検証を `check.ts` に追加 |
| E11 | 完了条件の clean tree・push（§5） | 検査なし | 手順で担保。§3.4 に明記 |

**実装状況（2026-12-29）**: E1（日本語の文が無い文書）・E7（`arena/` 形式のブランチ名）・E8（`docs/` 全体の到達性）は検査を実装した。E6 は「検査しない（差分レビューで担保）」と決定。E2・E3・E5・E9・E10・E11 は `AGENTS.md` §3.4 に明記した。

### 4.4 受領アプリ（`upload/claude-fable-5.2-max.zip`）と仕様の差（P）

ZIP は展開せず中身だけを確認した（`unzip -l` / `unzip -p`）。**リポジトリには未展開**。

| ID | 仕様 | 受領アプリ | 影響 | 状態（2026-12-29） |
| :--- | :--- | :--- | :--- | :--- |
| P1 | Vite 8（`01-architecture.md` §3.2） | `vite` 7.3.7 + `vite-plugin-singlefile` | **決定: 仕様（Vite 8）に合わせる**。移行時に更新する。**状態:** 解消（vite 8.4.2 へ移行） |
| P2 | Vitest + fast-check + Playwright（§3.2・`03-quality.md` §14） | `test/core.test.ts` は「`npx esbuild` でバンドルして `node` で実行」する独自ランナー。`vitest` 依存も `test` script も無い | **決定: 仕様（Vitest）に合わせる**。テスト基盤を作り直す。**状態:** 解消（vitest 5.1.2 を導入し、`test/core.test.ts` を Vitest へ移行） |
| P3 | `src/{types,security,vfs,parsers,workers,storage,store,app,design,adapters,core,features}`（§3.3） | `src/{app,design,adapters,core,features,parsers,storage,store,utils,workers}` ＋ `App.tsx` / `main.tsx`。`vfs`・`security`・`types` は独立せず `core/vfs`・`core/types.ts` に同居 | ディレクトリ再編が必要。**状態:** 解消（`types/`・`security/`・`vfs/` を分離し、import を `@/` に統一。`core/` の細分は M1） |
| P4 | API 検証 `zod`、NBT `nbtify`、PWA `vite-plugin-pwa`（§3.2。2026-12-29 に `valibot` / `prismarine-nbt` から変更） | `zod`、`nbtify`、手書き `public/sw.js` + `manifest.webmanifest` | API 検証と NBT は一致。**決定: PWA は `vite-plugin-pwa` に寄せる**（手書き `sw.js` は取り込み時に置き換える）。**状態:** 一部解消（`zod`・`nbtify` は一致。PWA は T-012 で `vite-plugin-pwa` へ移行） |
| P5 | 「ブラウザ上で一元管理」、初段は 1.21.11 Fabric、Android の MojoLauncher で検証（`product.md`） | 同梱 `docs/ARCHITECTURE.md` は「Android 向け・クライアント完結型 **Craft IDE**」 | **決定: 名称は MineVault に統一**。取り込み時に直す。**状態:** 解消（画面・manifest・Service Worker の表記を MineVault に統一） |
| P6 | リポジトリの構成文書は `docs/arch/architecture.md` | ZIP 内にも `docs/ARCHITECTURE.md` | 取り込み時に名前衝突する。**状態:** 解消（`docs/arch/app-architecture.md` に改名） |

補足（ZIP の実測値）: 128 ファイル、展開後 932,911 bytes、`package.json` の name は `react-vite-tailwind`、依存は React 19.2.6・zustand 5.1.1・`@zip.js/zip.js` 2.28.1・`fflate` 0.8.4・`hash-wasm` 4.13.0・`idb` 8.0.4 ほか。テストは `test/core.test.ts`（15,651 bytes）と `test/poolShim.ts`。

## 5. 修正の進め方（案）

矛盾の性質ごとにコミットを分ける。1 コミットで全部直すと、レビューも差し戻しもできなくなる。

| 段階 | 対象 | 内容 | 状態 |
| :--- | :--- | :--- | :--- |
| 1 | 本書 | 全件の可視化（この文書） | 完了 |
| 2 | F 群（M1・M9・M11・A3・A1・A2） | 実物に合わせる。文言修正と索引・ツリー更新 | 完了 |
| 3 | C 群（M2・M3・M10・A4・A5） | 正本の優先順位を決めて片方へ寄せる | 完了 |
| 4 | S 群（M4–M8・A6・A7） | 「未導入・予定時期」を明記。実装は M0/M1 のタスクへ | 完了（明記のみ。実装は M1） |
| 5 | D 群（E1–E11） | §3.4 追記＋検査実装 | 完了（E1・E7・E8 を実装、他は §3.4 に明記） |
| 6 | P 群 | 仕様の技術スタックを更新し、アプリ取り込みタスクを起こす | 完了（T-010 を追加） |

## 6. 未決事項

1. **配置（決定）**: `.agent/rules/03_doc-style.md` §2 に合わせて `docs/audit/issues-contradiction.md` に置く。
2. **優先順位**: どの段階から着手するか（§5 の 2〜6）。
3. **S 群の扱い**: 仕様に「未導入」と書くか、実装して仕様に追いつくか（Vite 8・Vitest・dependency-cruiser・spec-lint・bun audit・bunfig.toml）。
4. **P 群の扱い**: 受領アプリを仕様へ寄せるのか、仕様をアプリの実態へ寄せるのか。取り込み時期（M0a の後か、並行か）。
5. **A7 の未作成ファイル**: スタブを作るか、参照に「未作成」を付けるだけにするか。

## 7. 実測と修正の記録

| 日付 | 項目 | 結果 |
| :--- | :--- | :--- |
| 2026-12-29 | `bun run check`（修正前 `f7c748b`） | **NG**。AGENTS.md ゲートが `AMC-PATH` 6 件（`CLAUDE.md` を参照）で失敗。他 7 ゲートは OK |
| 2026-12-29 | `bun run check`（A1 修正後 `d3f6ece`） | OK 8 ゲート（65 pass / 2 skip / 0 fail） |
| 2026-12-29 | `bun run knip` | OK（指摘なし） |
| 2026-12-29 | M9・M11・A3 の修正 | 修正済み。本文の各項に状態を追記 |
| 2026-12-29 | M1・M2・A2・A4 の修正 | 修正済み。§6.1 の補助コマンド追記、`upload/` の明記と T-010 追加、計画書一覧の更新 |
| 2026-12-29 | M3・M10・A5 の修正 | 修正済み。カバレッジの注記と §3.4 追加、CI のネイティブ要件の書き分け、§17・§18 の注記 |
| 2026-12-29 | M4–M8・A6・A7 の明記 | 「未導入／未実装・M1」を仕様に明記。実装は未着手 |
| 2026-12-29 | E4・M5・PWA の決定 | コミットメッセージの文字種のみ検査する旨を §3.4 に追記。`bunfig.toml`（`minimumReleaseAge` 14 日）を作成。PWA は `vite-plugin-pwa` に寄せる |
| 2026-12-29 | P 群の決定と A7 の注記 | 仕様は Vite 8・Vitest・`zod`・`nbtify` に更新（`valibot` / `prismarine-nbt` を変更）。未作成の参照先に「（未作成）」を付与。名称は MineVault に統一 |
| 2026-12-29 | E1・E7・E8 の検査を実装 | `check_doc_links.ts`（`arena/` 形式の検出）、`check_index.ts`（`docs/` 全体の到達性）、`check_language.ts`（日本語の文が無い文書の警告）。回帰テスト 5 件を追加し `bun run check` = OK（70 pass / 2 skip / 0 fail） |

- 実行環境: Bun 1.5.0（`packageManager` は `bun@1.4.4`）、`bun install --frozen-lockfile` 成功（128 packages）。
- skip 2 件は Go / Rust のネイティブビルドを使うテストで、CI では `CI_REQUIRE_NATIVE=1` により skip できない（M10 の背景）。
- A1 の修正は `fix(agents): 存在しない symlink の記述を削除`（`d3f6ece`）。本書の追加はその次のコミット。

## 8. 追記: pnpm + Node.js 移行（2026-12-29・T-013）

§1〜§7 は移行前の状態に対する調査記録です。移行で次の点が変わりました。

| 項目 | 移行前 | 移行後 |
| :-- | :-- | :-- |
| パッケージ管理 | `bun install` / `bun.lock` / `bunfig.toml` | `pnpm install` / `pnpm-lock.yaml` / `pnpm-workspace.yaml` |
| 実行環境 | Bun 1.4.4+ | Node.js 22.18+（`engines`）と pnpm 12.31.0（`packageManager`） |
| スクリプト | `bun scripts/*.ts`（`import.meta.dir` / `import.meta.main` / `Bun.which`） | `node scripts/*.ts`（`scripts/runtime.ts` の `moduleDir` / `isMain` / `which` / `runSync`） |
| テスト | `bun test tests/`（`bun:test`） | Vitest（`pnpm run test` / `pnpm run test:app`） |
| パッチ | `package.json` の `patchedDependencies` | `pnpm-workspace.yaml` の `patchedDependencies` |
| CI | `oven-sh/setup-bun` | `actions/setup-node` + `npm install -g pnpm@12.31.0` |
| 脆弱性スキャン | `--lockfile=bun.lock` | `--lockfile=pnpm-lock.yaml` |
| 雛形生成 CLI | `scripts/setup*.ts`・`verify_generated.ts`・計画検証テスト | ユーザー決定により削除（M7・M9 の「補助コマンド」記述も削除） |

検証: `pnpm install --frozen-lockfile`（新規ツリーでも成功）、`pnpm run check` 9 ゲート、`pnpm run knip`、`pnpm run build`。
