# pnpm が唯一の依存・検証入口。互換用 make ターゲットは pnpm run を呼ぶ。
.DEFAULT_GOAL := help
.PHONY: help hooks check links mermaid agents lang index knip test
PNPM ?= pnpm
help: ## 利用可能なターゲットを表示
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "} {printf "  %-8s %s\n", $$1, $$2}'
hooks: ## Git フックを安全に登録（既存フックがある場合は停止）
	$(PNPM) run hooks:install
check: ## 全検証（CI と同じ入口）
	$(PNPM) run check
links: ## Markdown 内部リンク
	$(PNPM) run links
mermaid: ## Mermaid 宣言
	$(PNPM) run mermaid
agents: ## AGENTS.md の品質
	$(PNPM) run agents
lang: ## ファイル・コミットの言語
	$(PNPM) run lang
index: ## 入口索引と frontmatter
	$(PNPM) run index
knip: ## 未使用コード・依存（独立ゲート）
	$(PNPM) run knip
test: ## CLI・検査スクリプトのテスト
	$(PNPM) test
