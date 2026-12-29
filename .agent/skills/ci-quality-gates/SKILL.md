---
name: ci-quality-gates
description: Node.js と pnpm の検証を手元・Git フック・CI の同じ入口に揃え、TypeScript の検査を維持するための手順。
---

# CI Quality Gates — 検証の共通入口

## 原則

- **検証の正本は `pnpm run check`**（`make check` は互換入口）。CI も同じコマンドを使う。
- `pnpm install --frozen-lockfile` で `pnpm-lock.yaml` の版を固定し、Biome・TypeScript・iconv-lite・agents-md-lint を pnpm で管理する。
- プロジェクト固有の検証を増やす際は `AGENTS.md §6.1` に記録し、`scripts/check.ts` のゲートへ追加してから CI を確認する。
- **負のテスト**で違反時に止まり、正常系で通ることを確かめる。正常系は exit 0 **だけでなく有出力**と実際の入口（npm bin symlink など）を確認する（`tests/agents.test.ts` の再現テストを参照）。失敗を SKIP で恒常的に回避しない。
- `Git/PR` の結果は既知の失敗 > 未完了/skip/未取得 > 成功の順に分類する。失敗と保留が混在しても FAIL を隠さず、check runs と commit status の両方を確認する。

## 検証の順序

| 段階 | コマンド / 対象 |
| :--- | :--- |
| 文書 | `pnpm run links`、`pnpm run mermaid` |
| 言語 | `pnpm run lang`（日本語・英語、コミットメッセージは `.githooks/commit-msg`） |
| 指示 | `pnpm run agents`（上流 CLI の symlink no-op を避け、実体を起動） |
| コード | `pnpm exec biome check .`、`pnpm run typecheck` |
| 回帰 | `pnpm test`（異常 fixture と CLI の非破壊性を含む） |
| 秘密情報 | CI の gitleaks ジョブ（ローカルでは秘密情報を commit しない） |

## 構成

| ファイル | 役割 |
| :--- | :--- |
| `scripts/check.ts` | すべての検査の入口。失敗時は exit 1 |
| `scripts/check_*.ts` | 文書・言語・品質の検査（Node.js / TypeScript） |
| `package.json` / `pnpm-lock.yaml` | ランタイム・依存・検証コマンドの正本 |
| `.githooks/` | `pre-commit` で `pnpm run check`、`commit-msg` で言語と Conventional Commits |
| `.github/workflows/ci.yml` | pnpm の check + gitleaks |
| `.github/workflows/release.yml` | pnpm の check 後にタグ付きリリース |
| `.github/workflows/dependency-review.yml` | Dependency graph が有効なときの PR 差分検査 |

`pnpm run hooks:install` は Git の `core.hooksPath` を設定する。**既存の commit-msg / pre-commit フックがある場合は停止**し、手動で統合する。この作業環境の trailer フックは上書きしない。

## 派生プロジェクトに固有の検証を追加する

1. `AGENTS.md §6.1` に実在するコマンドを記録する。
2. `package.json` の script を定義し、`scripts/check.ts` に追加する。
3. 成功・失敗 fixture を `tests/` に追加して `pnpm run check` で確認する。
4. CI 上でも `pnpm install --frozen-lockfile` → `pnpm run check` を確かめる。OS 固有の検証が実行不能なら理由を報告する。

## よくある失敗

| 症状 | 対処 |
| :--- | :--- |
| Node.js 22.18+ / pnpm がない | 前提として Node.js と pnpm を導入。検証できない場合は未実施と報告 |
| `pnpm install --frozen-lockfile` が失敗 | `package.json` と `pnpm-lock.yaml` を揃え、意図した依存変更だけを commit |
| Biome が失敗 | ソースの差分を確認し `pnpm run format` で修正して再検証 |
| 既存の Git フックがある | `hooks:install` が止まるのが正しい。既存の処理を壊さず手動で統合 |
| gitleaks が手元にない | CI の secrets ジョブを確認。未実施を PASS と書かない |

## 関連

- [`bug-audit-loop`](../bug-audit-loop/SKILL.md): 負例から開始する有界監査。
- [`project-init`](../project-init/SKILL.md): Agent の計画承認ワークフロー。
- [`verification-before-completion`](../verification-before-completion/SKILL.md): 完了前の検証。
- [`sandbox-constraints`](../sandbox-constraints/SKILL.md): 実行不能な検証の扱い。
