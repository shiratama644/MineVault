# INIT_STATE — project-init 作業記憶


> 追記（2026-12-29）: 本文は初期化時点（2026-12-13）の記録です。当時は Bun を使っていましたが、同日 pnpm + Node.js へ移行しました（T-013）。現在のコマンドの正本は [`AGENTS.md`](../../AGENTS.md) §6.1 です。
> 承認前に書いてよい唯一のファイル（`.agent/skills/project-init/SKILL.md`）。中断後はこれを読み直して再開する。確定スロットはリセットしない。

```yaml
phase: done
approved: true
approved_at: "2026-12-13 17:57 JST"
plan_hash: "498da74913e3188a3e44725422392714cd79a34bb5c510411f676967460e313b"
budgets:
  ask_rounds_used: 4
  search_used: 0
  fetch_used: 0
  plan_revisions: 1
slots:
  - id: domain
    value: "ゲーム関連ツール・アプリ（Minecraft 管理ツール）"
    state: confirmed
    source: user
    evidence: "ask_user Round 1 選択肢 game"
    verified_at: ""
    confidence: high
    depends_on: []
    reason: "Round 1 でユーザーが選択"
  - id: goal
    value: "Minecraft インスタンス全体をブラウザ上で一元管理できる統合管理ツール"
    state: confirmed
    source: user
    evidence: "ask_user Round 1 自由記述"
    verified_at: ""
    confidence: high
    depends_on: []
    reason: "Round 1 でユーザーが記述"
  - id: success
    value: "機能が動いて使えてリリースできる"
    state: confirmed
    source: user
    evidence: "ask_user Round 1 選択肢 ship"
    verified_at: ""
    confidence: high
    depends_on: []
    reason: "Round 1 でユーザーが選択"
  - id: name
    value: "MineVault"
    state: confirmed
    source: user
    evidence: "ask_user Round 2 選択肢 minevault（リポジトリ名と一致）"
    verified_at: ""
    confidence: high
    depends_on: []
    reason: "Round 2 でユーザーが選択"
  - id: non_goals
    value: "特にない"
    state: confirmed
    source: user
    evidence: "ask_user Round 1 選択肢 none"
    verified_at: ""
    confidence: high
    depends_on: []
    reason: "Round 1 でユーザーが選択"
  - id: stack
    value: "テンプレート標準のまま（Bun 1.4.4 / TypeScript 6 / Biome 2.5.15 / Knip 6.43.0、package.json 準拠）"
    state: verified
    source: repo
    evidence: "package.json / bun.lock"
    verified_at: "2026-12-13"
    confidence: high
    depends_on: []
    reason: "Round 2 でユーザーが選択。版はリポジトリの package.json と照合"
  - id: verify
    value: "テンプレートの bun run check（8ゲート）を正本に保ち、E2E・統合テストなどより強力な検証を導入したい（具体方式は設計時に決める）"
    state: confirmed
    source: user
    evidence: "ask_user Round 2 選択肢 more"
    verified_at: ""
    confidence: medium
    depends_on: []
    reason: "Round 2 でユーザーが選択。具体フレームワークは未主張のため検証対象外"
  - id: constraints
    value: "特にない"
    state: confirmed
    source: user
    evidence: "ask_user Round 2 選択肢 none"
    verified_at: ""
    confidence: high
    depends_on: []
    reason: "Round 2 でユーザーが選択"
  - id: prune_skills
    value: "未定（既定: 削除しない）"
    state: unknown
    source: ""
    evidence: ""
    verified_at: ""
    confidence: ""
    depends_on: []
    reason: "任意スロット。未質問のまま"
facts:
  - claim: "テンプレート標準スタックの版（Bun 1.4.4 / TypeScript 6 / Biome 2.5.15 等）"
    slot_id: stack
    search_count: 0
    fetch_count: 0
    retry_search: 0
    last_error: ""
    result: verified
snapshots:
  - path: docs/arch/product.md
    sha256: 602d5f3a680084fa8bfb07b7a0110ee3cb506d3dde8fe117e81c70b283a736e7
  - path: AGENTS.md
    sha256: 4a9f78dff883d04369010d4930d81a121f2d32515278a1c57215ee4ec1b2c19b
  - path: .agent/rules/project-template.md
    sha256: abfe70bd9025bd36eb6189f684af80a13ce34973121e6b4efd5f3cf760b75ab7
  - path: .agent/skills/project-overview/SKILL.md
    sha256: b7b4e40718b4cf53398768643e27a8225eaf12e9ed38816ae5e92ad7c477dc8a
  - path: README.md
    sha256: 5724ee37424a5cdabd65fcd14984bcc2cac1c14d9459995a2d93b2f6e8fca412
  - path: docs/arch/architecture.md
    sha256: e812f8cde9b49424405a0b915720cc8efb97c70b0a251520d4f93899cfdb051d
  - path: docs/task-list.md
    sha256: b8974a6f098c06337174d67dfb094fad607dad5a432977efebb93be1bba7d336
  - path: docs/README.md
    sha256: a29167d33c24481acee1bcf8b09dfb500a2a215150b16b767dd919aa5d1a6704
  - path: package.json
    sha256: 892359a357a30eba4e92821e6a78505f92220427ca52fecd215ea02f0ca0aa98
  - path: tests/setup.test.ts
    sha256: 06f53d1a5b655c4e8f9e10855d036d812c5a001c58e7216837351d1c27e9adc9
```

## 現状判定メモ（Phase 0）

- `README.md` 先頭: `# TEMPLATE_REPO` のまま → 未初期化
- `AGENTS.md` §6.1: テンプレート例示のまま
- `.agent/skills/project-overview/SKILL.md`: テンプレート説明のまま
- `docs/planning/INIT_PLAN.md`: なし
- 作業ツリー: クリーン（未コミット変更なし）
- 環境: `bun` 未導入（初期化時のインストール要）
