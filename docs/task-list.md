# タスクリスト（MineVault）

> 本ファイルは進捗の唯一の正本です。チャットや AI の完了報告と矛盾したら本ファイルを確認します。
> 初期設定は [`project-init`](../.agent/skills/project-init/SKILL.md) に従い、承認済み計画 [`INIT_PLAN.md`](./planning/INIT_PLAN.md) のタスクを登録しました。

## 運用ルール

1. **本ファイルを進捗の唯一の正本**にします。チャットや AI の完了報告と矛盾したら本ファイルを確認します。
2. 進行中のタスクは原則 1 件。ID はプロジェクト内で一意にし、一度使った ID を再利用しません。
3. 中止したタスクは消さずに「対象外」とし、理由を残します。完了はテスト結果・成果物・コミット SHA などの証拠で判定します。
4. 詳細な計画が必要なら [`planning/_TEMPLATE.md`](./planning/_TEMPLATE.md) を使います。実環境で未検証なら「完了」ではなく「実環境検証待ち」にします。
5. T-013 以前の「証拠」欄にある `bun ...` は**当時実際に実行したコマンド**です（2026-12-29 に pnpm + Node.js へ移行）。現在の正本は [`AGENTS.md`](../AGENTS.md) §6.1 です。

**状態**: 未着手 / 調査中 / 実装中 / ローカル検証済み / 実環境検証待ち / 完了 / 保留 / 対象外。

## 未完了サマリー

ワールドマップ（2D・LOD ブロック3D、全ディメンション、Java 1.7.x〜1.21.11対応）は仕様追加済み。3D依存は mca-json / deepslate / gl-matrix / minecraft-data を指定。実装は P2/M6、製品機能は未実装。統合IDE機能（saves 管理・ワールド制作・リソパ／データパック作成・設定管理・全カテゴリ更新・厳密依存チェック・インスタンス登録、FR-26〜FR-33）は仕様追加済み。初段は 1.21.11 Fabric のみ対応、MojoLauncher で検証予定。実装は P2/M7、製品機能は未実装。M0a ブロッカー検証（§15.2 項目 1・2・4 と体制・工数）は完了（T-009）。実測値と判定は `docs/research/M0_FINDINGS_RESEARCH.md` に記録済み。項目 9（差別化の手作業比較・ヒアリング）はユーザー決定により仕様から削除した。受領アプリ（`upload/claude-fable-5.2-max.zip`）の取り込みとリファクタリングは進行中（T-010、75%）。PWA の `vite-plugin-pwa` 移行は T-012 として切り出した。文書・規約・設定の整合性修正（T-011）は完了。Bun から pnpm + Node.js への移行（T-013）も完了。

## タスク一覧

| ID | タスク | 状態 | 進捗 | 依存 | 完了条件 | 証拠 |
|---|---|---|---:|---|---|---|
| T-001 | 環境準備: Bun 導入・`bun install --frozen-lockfile`・`.githooks` 有効化 | 完了 | 100% | — | `bun --version` ≥ 1.4.4、依存導入成功、フック有効 | 2026-12-13: Bun 1.4.5 グローバル導入 / `bun install --frozen-lockfile` 成功（128 packages、patch 適用） / `core.hooksPath=.githooks`・`bun run hooks:install` =「導入済み」 |
| T-002 | 初期化文書の書き換え（許可リスト: `INIT_PLAN.md` / `product.md` / `AGENTS.md` §6 / `project-template.md` / `project-overview` / `README.md` / `architecture.md` / `task-list.md` / `docs/README.md` ＋修正1で追加した `tests/setup.test.ts`） | 完了 | 100% | T-001 | 全パス書き換え済みで許可リスト外の変更が無い | 2026-12-13: `git diff --name-only` が許可リストと一致（リスト外 0 件） / `AGENTS.md` の差分は §6 単独（1 hunk） |
| T-003 | 検証 PASS の記録と commit / push | 完了 | 100% | T-002 | `bun run check` と `make links` が PASS、コミット SHA を本表に記録、本ブランチへ push | 2026-12-13: `bun run check` = OK 8 ゲート（65 pass / 0 fail、修正1: `tests/setup.test.ts` 承認済み） / `make links` = OK（127 ファイル） / commit `983fb32`（pre-commit で 8 ゲート再検証済み） / `git push origin <セッション固定ブランチ>` 成功（新規リモートブランチ） |
| T-004 | 仕様書 v2.8 の docs 規約準拠化と配置（`docs/arch/spec.md` 正本・`docs/upload/` 原本格納・索引更新・既存文書の整合） | 完了 | 100% | T-003 | 正本が docs 規約（arch/・kebab-case・相対リンク・索引）に適合、`bun run check` PASS、原本が `docs/upload/` にありいつでも参照可能 | 原本 SHA-256 一致、`bun run check` 8 ゲート PASS（65 pass / 2 skip / 0 fail）。改訂履歴は未受領 |
| T-005 | 製品テストランナーを Vitest に統一（仕様書へのユーザー希望反映） | 完了 | 100% | T-004 | 製品仕様の技術スタック・テスト戦略で Vitest を指定し、テンプレート検証用 `bun test` と区別する | 仕様書と upload 索引を更新。`bun run check` 8 ゲート PASS（65 pass / 2 skip / 0 fail）。テンプレート側 `package.json` と既存回帰テストは Bun のまま。Vitest 実導入・互換性確認は M0 / M1 で実施 |
| T-006 | 完全仕様 v2.8 をテーマ別の複数ファイルへ分割し、目次・相互参照を整備 | 完了 | 100% | T-005 | 全節・付録を欠落なく分割し、番号と原本を維持。入口に章別目次と読者導線を設け、関連文書のリンクを更新。全検証 PASS | 元仕様の各節本文 9 ファイルへの分割一致を照合。原本 SHA-256 は維持。`bun run check` 結果を記録 |
| T-007 | MCA ワールドマップ閲覧（2D・LOD ブロック3D、全ディメンション）を仕様へ追加 | 完了 | 100% | T-006 | FR-25 を定義し、MCA 読込・全ディメンションのパス・読み取り専用・Java 1.7.x〜1.21.11対応・依存ライブラリ・テスト・ロードマップを関連章に反映 | ユーザー指定: LOD付きブロック3D、全ディメンション、P2/M6、mca-json / deepslate / gl-matrix / minecraft-data による実装、対応範囲1.7.x〜1.21.11。`bun run check` 8 ゲート PASS（65 pass / 2 skip / 0 fail）。実装は M6 のため未着手 |
| T-008 | 統合IDE化（saves 管理・ワールド制作・パック作成・設定管理・全カテゴリ更新・厳密依存チェック・インスタンス登録）を仕様へ追加 | 完了 | 100% | T-007 | FR-26〜FR-33 を定義し、初段は 1.21.11 Fabric のみ・MojoLauncher 検証の範囲を §1.3 に明記。関連章（アーキテクチャ・ワークフロー・品質・マイルストーン・追跡表・product）を整合 | ユーザー指定: 統合IDE化、saves管理、ブラシ機能付きワールド制作、リソパ／データパック作成、options.txt と .config/ の設定管理、全カテゴリ Modrinth 一括更新・検索インポート、依存関係の厳密チェック、.minecraft インスタンス登録（FSA / インスタンス ZIP、mojo_instance.json）、1.21.11 Fabric のみ・MojoLauncher 検証。`bun run check` 結果を記録。実装は M7 のため未着手 |
| T-009 | M0a ブロッカー検証（§15.2 項目 1・2・4・5 と体制・工数の確定） | 完了 | 100% | T-008 | 項目 1・2・4・5・9 の一次情報調査を `docs/research/M0_FINDINGS_RESEARCH.md` に記録。体制作工数の見積り案を作成し §15.1・§0 のステータスに反映。実 API 負荷測定・実機ヘッダ確認・体制作工数のユーザー確定を完了し、M1 着手の可否判定を下す | 2026-12-13: 一次情報調査完了（Modrinth 公式 API ドキュメント・Terms・blink-dev UA Intent・競合比較）。結論: 項目 1 は NG 方向（UA 必須）、項目 2 は既定運用 50 件を維持、項目 4 は未 ship。体制作工数は §13.2 の M1 スコープを基に 26 人日の見積り案を作成し §15.1・`product.md` に反映。実 API 負荷測定・CDN 実挙動・`Access-Control-Expose-Headers` 実測・差別化実測ヒアリング・工数のユーザー確定は未完了（未確認の点として記録済み）。2026-12-29: 残項目の実施方法と依頼事項を `docs/research/M0_FINDINGS_RESEARCH.md` に整理。**同日、実測を GitHub Actions ランナーから実施**（UA 3 種すべて 200、`projects?ids=` 50/100/300 件すべて 200、`Access-Control-Expose-Headers` 無し、240/240・500/500 成功、16 並列で 429 と本文の `retry after` を確認、CDN は 206 + `Access-Control-Allow-Origin: *`、CDN の preflight は不可）。項目 4 は chromestatus で Dev trials・マイルストーン未設定を確認。**項目 9 はユーザー決定により仕様から削除**（§15.2-9・§1.2・§13.1 を改訂）。体制・工数は外部制約なしで確定。M1 着手の前提は満たした |
| T-010 | 受領アプリ（`upload/claude-fable-5.2-max.zip`）の取り込みとリファクタリング | 進行中 | 75% | T-009 | 先に ZIP を展開して `src/` へ置き動作を確認する。次に仕様との差（Vite 8 / Vitest / PWA / ディレクトリ構成 / 名称 MineVault）を解消し、`pnpm run check` と CI を通す | 2026-12-29: ZIP は 128 ファイル（React 19.2.6・Vite 7.3.7・独自の esbuild テストランナー）。差の一覧は [`docs/audit/issues-contradiction.md`](./audit/issues-contradiction.md) §4.4（P1–P6）。同日、次の 3 段階を実施した。(1) ZIP を `src/`・`public/`・`index.html`・`test/` へ展開し、依存を `minimumReleaseAge`（14 日）を満たす版に固定（commit `dd551c2`）。(2) Vite 8.4.2 と Vitest 5.1.2 へ移行し、独自ランナーのテストを Vitest 化（`9c0cfe8`、`bun run check` 9 ゲート）。(3) 仕様 §3.3 に合わせて `types/`・`security/`・`vfs/` を分離し、import を `@/` に統一（`fbfa4f8`）。名称を MineVault に統一し、文書を更新。残りは PWA の `vite-plugin-pwa` 移行（T-012）と `core/` の細分 |
| T-011 | 文書・規約・設定の整合性修正（矛盾一覧 29 件の解消と再発防止の検査追加） | 完了 | 100% | T-008 | `docs/audit/issues-contradiction.md` の M1–M11・A1–A7・E1–E11・P1–P6 を解消し、`bun run check` と `bun run knip` が PASS。再発防止の検査を追加する | 2026-12-29: commit `44ddfd3`〜`eef8072`（10 件） / `bun run check` = OK 8 ゲート（72 pass / 2 skip / 0 fail、テスト 5 件追加） / `bun run knip` = OK / `bunfig.toml` 追加 / 未作成の参照先 18 か所に注記 |
| T-012 | PWA を `vite-plugin-pwa` へ移行（手書き `public/sw.js` の置き換え） | 未着手 | 0% | T-010 | 仕様 §3.2 のとおり `vite-plugin-pwa` を導入し、`public/sw.js` と `src/app/pwa.ts` を廃止して `virtual:pwa-register` に置き換える。`pnpm run check` と `vite build`、オフライン起動の手動確認を通す | 2026-12-29: ユーザー決定により、プログラム本体に触れるため T-010 から切り離した（T-010 では手書きの `sw.js` を残す） |
| T-013 | Bun をやめて pnpm + Node.js へ移行（Bun 専用 API の排除・雛形生成 CLI の削除・CI と文書の追随） | 完了 | 100% | T-011 | `pnpm install --frozen-lockfile` で導入でき、`pnpm run check` の 9 ゲート・`pnpm run knip`・`pnpm run build` が通り、CI が緑になる | 2026-12-29: Termux + proot 環境で `bun install` が壊れるためユーザー決定で移行。`bun.lock`・`bunfig.toml` を削除し `pnpm-lock.yaml` と `pnpm-workspace.yaml`（`minimumReleaseAge: 20160` 分・`packageImportMethod: copy`・`patchedDependencies`）を追加。`scripts/runtime.ts` で `import.meta.dir` / `import.meta.main` / `Bun.which` / `Bun.spawnSync` を排除し、`bun:test` 10 ファイルを Vitest へ移行。CI・Release・OSV・Makefile を pnpm に変更。雛形生成 CLI（`scripts/setup*.ts`・`verify_generated.ts` と対応テスト）は不要とのユーザー決定で削除。commit `ed4404b`（移行）・`e1d43eb`（Git フックの Node 化と `isMain` の symlink 対応）、CI run 52509940796 = success、`pnpm run check` 9 ゲート（`tests/` 24 pass / `test/` 3 pass）、`pnpm run build` = 2,841.78 kB |
