---
name: project-overview
description: MineVault の全体像（目的・構成・ドキュメント・進捗管理）を掴む。新規セッションの最初に読む。プロジェクト固有の内容は AGENTS.md §6 を参照。Use when starting a new session or needing overall context.
---

# Project Overview — MineVault

> MineVault は、**Minecraft のインスタンス全体をブラウザ上で一元管理できる統合管理ツール**を目指すプロジェクト。
> 現在は**構想段階**で製品機能は未実装。開発基盤（検証ゲート・文書・Agent 設定）はテンプレートから初期化済み（2026-12-13、承認計画 [`INIT_PLAN.md`](../../../docs/planning/INIT_PLAN.md)）。
> 環境・検証コマンド・制約などの固有事項は [`AGENTS.md`](../../../AGENTS.md) §6 を正とする。

## 目的

- Minecraft インスタンスの状態把握・操作を、ブラウザの統合管理画面に集約する。
- **速く大量に作ることではなく、常に復旧可能で、壊れた状態を長時間維持しないこと**を最優先する。
- 小さく実行 → 検証 → 修正 → 記録 → 次の作業、のサイクルを徹底する。

## このリポジトリに含まれるもの

| パス | 役割 |
|---|---|
| `AGENTS.md` | 作業規約。§1〜§5・§7・§8 は汎用、§6 は MineVault 固有 |
| `.agent/` | Agent 設定（rules / skills / hooks など。正本は `AGENTS.md` と `.agent/`） |
| `docs/` | ドキュメント一式。`task-list.md`（進捗の正本）・`arch/`（product / architecture）・`planning/`（計画・初期化記録）・`research/`・`audit/`・`ops/` |
| `README.md` | プロジェクトの概要 |
| `scripts/` `tests/` | Node.js の検証 CLI と回帰テスト（Vitest） |
| `package.json` / `pnpm-lock.yaml` | 依存とコマンド（pnpm） |

依存と検証には Node.js と pnpm を使う（`pnpm install --frozen-lockfile` → `pnpm run check`）。

## ドキュメント構成

```
docs/
├── README.md          # 全ドキュメントの目次
├── task-list.md       # タスク管理の唯一の正本（進捗・証拠）
├── arch/              # 仕様（product.md / architecture.md）
├── planning/          # 計画書（_TEMPLATE.md）と初期化記録（INIT_PLAN.md / INIT_STATE.md）
├── research/          # 調査結果
├── audit/             # 差分・バグ・品質の監査
└── ops/               # 運用手順
```

## 進捗管理

- 正本は `docs/task-list.md`。チャット・Issue・AI の完了報告と矛盾する場合は本ファイルを正とする。
- 進行中タスクは原則 1 件。複数を同時に進めない。
- タスク ID は再利用しない。中止したタスクは行を消さず「対象外」にして理由を残す。
- 完了は AI の自己申告ではなく、証拠（検証結果 / コミット SHA / 成果物 / 実測値）で判定する。

## 現状（2026-12-13 初期化時点）

- 初期化: 承認済み。計画 [`docs/planning/INIT_PLAN.md`](../../../docs/planning/INIT_PLAN.md)、作業記憶 [`docs/planning/INIT_STATE.md`](../../../docs/planning/INIT_STATE.md)。
- 製品設計・実装: 未着手。次の一手は [`docs/task-list.md`](../../../docs/task-list.md) を参照し、指示を受けてから進める。

## 関連

- 初期設定スキル: [`project-init`](../project-init/SKILL.md)
- 開発規約: `AGENTS.md`（§6 は MineVault 固有）
- ルール: `.agent/rules/`（トピック別。プロジェクト固有は [`project-template.md`](../../rules/project-template.md)）
- スキル: `.agent/skills/`（ノウハウ・手順。入口 [`index.md`](../index.md)）
- フック: `.agent/hooks/`（トリガー別の定型手順）
- 記録: `docs/task-list.md`（進捗・証拠）と `docs/adr/`（判断）
