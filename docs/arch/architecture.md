# アーキテクチャ（構成と読み込みの流れ）

本ファイルは現状のリポジトリ構成を記載します。製品アーキテクチャは[製品仕様 §3〜§4](./spec/01-architecture.md#section-3)を参照してください。全章の入口は [spec.md](./spec.md) です。仕様は Draft for M0a であり、検証を経て変更される可能性があります。

## 1. ディレクトリ構成

```
MineVault/
├── AGENTS.md              # 作業規約（§1〜§5・§7・§8は汎用、§6は MineVault 固有）
├── README.md              # プロジェクトの概要
├── LICENSE
├── Makefile               # Bun コマンドの互換入口（check / links / mermaid / agents / lang / index / knip / test / hooks）
├── package.json / bun.lock # Bun の依存・検証の入口
├── bunfig.toml            # 依存導入の方針（公開 7 日未満の版を入れない）
├── .githooks/             # Bun 検証と commit-msg / pre-commit フック（chain-legacy は既存フックの連鎖）
├── biome.json             # JSON / JS / TS / CSS の整形と lint
├── tsconfig.json          # 型検査の対象（scripts/ と tests/gates/）
├── tsconfig.app.json      # アプリ（src/・tests/app/）の型検査設定（@/ のパス解決を含む）
├── vite.config.ts         # Vite 8 のビルド設定と Vitest の設定（@/workers/pool を tests/app/poolShim.ts に差し替え）
├── index.html             # アプリの入口
├── public/                # アイコン・manifest（Service Worker は vite-plugin-pwa がビルド時に生成）
├── src/                   # アプリ本体（`@app/`・`@features/`・`@shared/` と `@/` の alias。app / features / shared の 3 層）
│   ├── app/               # 組み立て（App.tsx・main.tsx・connectivity.ts・layout/・styles/）
│   ├── features/          # タブ単位の機能（content / instance / search / settings / worlds。公開 API は各 index.ts）
│   └── shared/            # 共通部品（core・lib・infra・ui・components・hooks・stores・theme・types）
├── .dependency-cruiser.cjs # 層の境界規則（`bun run depcruise`）
├── knip.jsonc             # 未使用コード・依存の独立ゲート設定
├── .editorconfig          # エディタ間の基本書式
├── .gitleaks.toml         # 秘密情報検出の許可リスト
├── .gitignore
├── scripts/               # Bun の TypeScript CLI と検査
│   ├── check.ts / check_agents.ts / walk.ts # 全ゲート・指示ファイル・ファイル列挙
│   ├── check_index.ts     # 入口索引と frontmatter
│   ├── check_doc_links.ts # Markdown の内部リンク
│   ├── check_mermaid.ts   # Mermaid 図の宣言
│   ├── check_language.ts  # 日本語・英語ゲート
│   ├── check_commit.ts / conventional_commit.ts # コミットメッセージ形式
│   ├── git_report.ts      # 読み取り専用の Git/PR レポート
│   └── install_hooks.ts   # Git フックの安全な導入
├── tests/                 # テストの 3 階層
│   ├── app/               # アプリの結合テスト（Vitest。bun run test:app。Worker は poolShim に差し替え）
│   ├── gates/             # 検査スクリプト・Git・フック・索引・AGENTS.md・文書規約の回帰テスト（bun test tests/gates）
│   └── fixtures/          # actionlint / zizmor の負例
├── .github/               # CI・リリース・依存関係レビュー・dependabot
├── .agent/                # Agent の設定と知識
│   ├── README.md          # .agent/ の説明
│   ├── THIRD_PARTY_NOTICES.md # 取り込んだ上流 OSS のライセンス表示
│   ├── settings.json      # 共有設定（permissions・hooks・env）
│   ├── rules/             # トピック別ルール
│   ├── skills/            # 分野別ノウハウ（入口: skills/index.md）
│   ├── hooks/             # トリガー別の手順（.md）と実行スクリプト（.sh）
│   ├── agents/            # サブエージェントの定義
│   ├── commands/          # 単一ファイルのプロンプト
│   ├── output-styles/     # 出力スタイル
│   └── workflows/         # 複数エージェントをまとめる手順
├── upload/                # 受領アプリのソース ZIP（claude-fable-5.2-max.zip。編集せず取り込み時に展開）
└── docs/                  # ドキュメント（目次: docs/README.md）
    ├── task-list.md       # 進捗の正本（タスク・証拠）
    ├── arch/              # 仕様（spec.md は章別仕様の目次、spec/ に本文）
    │   ├── spec/          # 製品仕様 v2.8 のテーマ別 9 ファイル
    ├── adr/               # 設計判断の記録
    ├── planning/          # 計画書（_TEMPLATE.md）と初期化記録（INIT_PLAN.md / INIT_STATE.md）
    ├── research/          # 調査
    ├── audit/             # 新しい差分・問題の記録
    ├── ops/               # 運用手順
    └── upload/            # 受領原本
```

## 2. 責務の分担

| 対象 | 役割 | 変更頻度の目安 |
|---|---|---|
| `AGENTS.md` | 「どう作業するか」の規約。常に正 | 低（方針変更時） |
| `.agent/rules/` | 「いつ・どのファイルで何を守るか」の詳細 | 低 |
| `.agent/skills/` | 「どうやるとうまくいくか」の知識。実測で分かった事実を反映 | 中 |
| `.agent/hooks/` | トリガー別の定型手順・自動チェック | 低 |
| `docs/task-list.md` | 進捗と証拠の正本 | 高（タスクごと） |
| `docs/arch/` | 仕様・構成の記録 | 中 |
| `docs/planning/` | 個別タスクの計画 | 高（タスクごと） |

同じ内容を複数箇所に書かない。作業手順は AGENTS.md、詳細ルールは rules/、分野の知識は skills/、進捗は task-list.md を正とする。

## 3. Agent が情報を読み込む流れ

1. **セッション開始・指示受領時**: `SessionStart` フックから `AGENTS.md §1.3` の自律ルールと作業状態を受け取り、`hooks/pre-task.md` で目的・不足作業・事前確認が必要な境界を特定する。現在のブランチ・直近のコミット・未コミット差分も確認する。
2. **作業規約の確認**: `AGENTS.md` を読む。プロジェクト固有の検証手段は §6.1 を参照。
3. **知識の選択**: `.agent/skills/index.md` の「読み方ガイド」から、必要なスキルだけを読む（全件は読まない）。
4. **編集時**: `PreToolUse` で編集禁止領域を確認し（`pre-edit-guard.sh`）、`PostToolUse` で機密ファイル混入やドキュメント目次の更新漏れを確認する（`post-edit-verify.sh`）。
5. **完了時**: `hooks/verify-commit.md` に従い、目的の完了条件と検証結果を確認する。証拠・未解決・未実施検証を `task-list.md` に記録し、報告にも残す（`hooks/log-task.md`）。

## 4. 変更の原則

- 構成を変えたら、本ファイル・`docs/README.md`・`README.md`・`AGENTS.md §6` を同じ変更で更新する。
- フックのスクリプトは POSIX `sh` で書き、判定は JSON を stdout へ出して `exit 0` で返す（PreToolUse は `hookSpecificOutput.permissionDecision`、PostToolUse は top-level `decision`）。exit code の意味は公式リファレンスに従い、`.agent/hooks/index.md` に規約を記録する。
- 環境に依存する設定（OS・ランタイム・外部サービス）はテンプレート本体に入れず、`AGENTS.md §6` に書く。
- 図の正本は `.md` 内の Mermaid ソースで、生成物の画像をリポジトリに置かない。図の検証は `make mermaid`。
- `.agent` の入口索引（rules / skills / hooks）・`docs/README.md` の網羅・skills/agents の frontmatter は `make index`（`bun run check` の 1 ゲート）で検査する。索引の内容の妥当性はレビューで確認する。
- `scripts/` の検証スクリプトは TypeScript / Bun を前提とする。日本語判定には Bun 管理の `iconv-lite` を用いる。
- `biome.json` は `.agent/skills` と `.agent/workflows` を除外し、`tsconfig.json` の型検査は `scripts/` と `tests/gates/` を対象にする。スキル内のサンプルコードは言語ゲートと knip の対象で、Biome・型検査の対象外。
