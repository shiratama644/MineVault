# MineVault（受領アプリ）— アーキテクチャ設計

Android 向け・クライアント完結型の **Minecraft Java Edition 1.21.11 / Fabric 専用** インスタンス統合管理 IDE。

## 1. 4 層構造（単方向依存）

```
UI Layer            src/app/*  src/features/*  src/shared/ui/*  src/shared/components/*  src/shared/hooks/*  src/app/styles/*  → stores と core のみ参照
  └ stores          src/shared/stores/*（zustand: UI 状態 / インスタンス状態 / ドライラン要求）
Application Layer   src/shared/core/*  src/shared/lib/parsers/*  src/shared/lib/deps/*  → 純粋 TS（React 非依存）
VFS & Storage Layer src/shared/infra/vfs/*  src/shared/core/sync/*  src/shared/infra/storage/* → 抽象 I/O・PathGuard・CommandBus・EventLog・idb・OPFS
IO Adapters/Workers src/shared/infra/adapters/*  src/shared/infra/workers/*  → FsaVfs / OpfsVfs / ZipArchiveVfs・解析 / ZIP / ハッシュ Worker
```

- 実行時の依存は常に上 → 下。アダプタは `shared/types/vfs.ts` のポート（`InstanceVfs`）を実装する。
- UI は `storage` / `adapters` / `workers` を直接 import しない（システム情報は `core/system.ts` 経由）。

## 2. ディレクトリ構成（主要ファイル）

| パス | 役割 |
| --- | --- |
| `shared/types/index.ts` | `VfsNode` / `ModrinthBinding` / `MrpackFileMeta` / `FileFingerprint` などコアデータモデル |
| `shared/infra/security/path-guard.ts` | 双方向 PathGuard（`normalizeSafePath` / 隔離リスト / `resolveWithin`） |
| `shared/infra/vfs/vfs-engine.ts`（`OverlayVfs`） | 作業オーバーレイ（whiteout / rename / remote 参照 / dirty 追跡 / 差分集計） |
| `shared/infra/vfs/vfs-commands.ts` + `event-log.ts` | 統一コマンドバス・イベントソーシング・Undo・任意地点復元 |
| `shared/infra/vfs/snapshot-manager.ts` | 自動スナップショット（idb マニフェスト + OPFS 退避） |
| `shared/core/sync/SyncTransactionManager.ts` | 2 フェーズ同期・外部変更検知・`RollbackJournal`・補償ロールバック |
| `shared/core/session/InstanceSession.ts` | 1 インスタンスの実行時セッション。外部 API を保つ薄いファサードで、処理は下記の責務別モジュールへ委譲する |
| `shared/core/session/{types,host,scan,analysis,pipeline,diagnostics,identify,history,content,plan,sync,export}.ts` | 型・定数、ファイル列挙、解析キュー投入、3 段階パイプライン、診断、Modrinth 照合・更新確認、履歴・Undo・スナップショット、コンテンツ操作、導入計画、2 フェーズ同期、ZIP 書き出し |
| `shared/core/analysis/AnalysisQueue.ts` | 優先度付き解析キュー（一時停止 / キャンセル / Priority Boost） |
| `shared/lib/deps/*` | Fabric バージョン述語・依存エンジン・Fabric Loader 互換マトリクス |
| `shared/core/modrinth/*` | API クライアント（zod 検証・レート制御・バックオフ・TTL キャッシュ）・BFS リゾルバ・検証付きダウンロード |
| `shared/core/fabric/meta.ts` | Fabric Meta API クライアントとローダー自動検出 |
| `shared/core/mrpack/mrpack.ts` / `features/content/lib/migration.ts` | `.mrpack` 厳格インポート / エクスポート / 往復検証、1.21.11 移行計画 |
| `shared/infra/adapters/HandleVfs.ts` | `FsaVfs` / `OpfsVfs`（`FileSystemDirectoryHandle` 互換ハンドル上の共通実装） |
| `shared/infra/adapters/ZipArchiveVfs.ts` | 読み取り専用 ZIP VFS（小: fflate / 大: zip.js） |
| `shared/infra/workers/*` | `analysis` / `hash` / `zip` の 3 Worker とプール（上限 `min(hardwareConcurrency || 2, 4)`） |
| `shared/ui/*` | M3 Expressive トークン・スプリング・動的カラー・`<Icon>`・共通 UI・Wavy Progress・ライトボックス |
| `features/*` | 5 タブとサブ画面（すべて `React.lazy`） |

`InstanceSession` の分割（実測・`wc -l`。分割後は 2026-12-29 時点の値）。公開 API（`InstanceSession` のメソッド名・export 名）は変更していない。

| ファイル | 分割前 | 分割後 |
| --- | ---: | ---: |
| `session/InstanceSession.ts`（ファサード） | 1271 | 432 |
| `session/types.ts` | — | 71 |
| `session/scan.ts` | — | 115 |
| `session/analysis.ts` | — | 128 |
| `session/pipeline.ts` | — | 74 |
| `session/diagnostics.ts` | — | 118 |
| `session/identify.ts` | — | 109 |
| `session/history.ts` | — | 124 |
| `session/host.ts` | — | 114 |
| `session/content.ts` | — | 241 |
| `session/plan.ts` | — | 125 |
| `session/sync.ts` | — | 91 |
| `session/export.ts` | — | 20 |
| 合計 | 1271 | 1762 |

分割後の合計は、型定義・import の重複と委譲メソッドの分だけ増える。`private` だったメンバーのうち、モジュール関数から参照するもの（19 件）は型の上で public になった。外部からは従来どおり `InstanceSession` のメソッドを使う。

## 3. PathGuard（双方向）

`normalizeSafePath()` は `\` → `/` 正規化後、先頭 `/`・空セグメント・`.`・`..`・ドライブ文字（`^[a-zA-Z]:`）・制御文字（`\x00-\x1f`, `\x7f`）を拒否する。
適用箇所: ① ZIP / `.mrpack` 展開（Worker 内・違反は拒否して隔離リストへ）② `InstanceVfs` の全メソッド ③ コマンドバス ④ ZIP / `.mrpack` 出力の全エントリ名 ⑤ 同期プランの全パス。

## 4. VFS と変更の流れ

```
UI → store.run(cmd) → VfsCommandBus → OverlayVfs ─┬ direct（OPFS）: ベースへ即時反映
                         │  └ EventLog(idb)        └ staged（FSA）: OPFS ステージング + 差分テーブル
                         └ Undo 用退避（OPFS）                         └→ SyncTransactionManager → 実フォルダ
```

- **OverlayVfs**: 実バイト列は RAM に持たず、ステージングファイル・rename 表・whiteout・remote 参照（`.mrpack` の `files[]`）で差分を表現。
- **2 フェーズ同期**: ①プラン生成（未スキャンフォルダ配下の破壊的操作は既定で除外）→ ②全ファイルを OPFS へ取得し SHA-512 / SHA-1 検証 → ③`size` / `lastModified` で外部変更検知（強制上書き / スキップ / 中止）→ ④退避 + `RollbackJournal` を逐次永続化しながらコミット → ⑤例外時は Journal を逆順に補償。コミット済み同期も Journal から取り消し可能。
- **Undo**: 各イベントが逆操作（remove / restore / move / unsoft / meta / remote）を保持。任意地点への復元は新しい順に逆適用。

## 5. バックグラウンド解析

- **Stage 1**: ルートと `mods/` `resourcepacks/` `shaderpacks/` `datapacks/` のみ列挙して即描画（`saves/` `logs/` `screenshots/` `config/` は開くまで走査しない）。
- **Stage 2**: `fabric.mod.json`（Jar-in-Jar 再帰）/ `pack.mcmeta` を Worker で解析 → 依存診断。
- **Stage 3**: hash-wasm（2MB チャンク・SHA-1 / SHA-512 同時）→ `POST /version_files`（100 件単位）→ `POST /version_files/update` → 再診断。アイドル時に実行。
- **インクリメンタルキャッシュ**: キー `(instanceId, kind, path, size, lastModified)` で idb に保存し未変更ファイルを再解析しない。
- ストア反映は 120ms バッチ。進捗は非モーダルの Wavy Progress バナー（一時停止 / キャンセル）。

## 6. 依存関係・互換性チェック

1. **ローカル**: `depends` / `recommends` / `breaks` / `conflicts` / `provides` / Jar-in-Jar / `fabric_loader_dependencies.json` を、仮想提供物 `minecraft: 1.21.11` / `java` / `fabricloader` とともに評価。
2. **Fabric Loader 互換マトリクス**: Fabric Meta の全ローダー × 全 MOD を一括評価し、①現在のローダーで起動不可な MOD ②全 MOD を満たすローダー群（最小必要 / 推奨最新安定版）③どのローダーでも成立しない矛盾ペアを算出。
3. **Modrinth**: `dependencies` を循環ガード付き BFS で再帰解決。ドライランでは導入予定 JAR を取得・解析して「適用後の状態」をローカルエンジンで仮想評価する。

## 7. `.mrpack` 往復保証

- インポート: zod 厳格検証 → Fabric 専用ガード → `files[]` を remote 参照として保持 → 3 層 overrides を展開。
  `server-overrides/` と、`client-overrides/` に上書きされた `overrides/` は `.mcide-mrpack/` サイドフォルダへ保持する。
- エクスポート: Modrinth 特定済み → `files[]`（sha1 + sha512・`env` 保持）、それ以外 → 元スコープの overrides。
  生成物を同じインポート検証器へ通し、`files[]` と全エントリが計画と一致することを確認してから保存する。

## 8. デザインシステム（M3 Expressive）

- **カラー**: `@material/material-color-utilities`（HCT）でロールトークンを動的生成し CSS カスタムプロパティへ。Tailwind v4 `@theme inline` で参照。ステータスは独立トークン `--app-color-success|warning|info`（Harmonize 済み）。
- **モーション**: `shared/theme/motion.ts` に Spatial / Effects × fast / default / slow。`damping = 2 * dampingRatio * sqrt(stiffness * mass)`。
- **シェイプ**: `--md-sys-shape-corner-*`。ボタン押下・選択・Switch・カード選択・ローディングで角丸がモーフ。
- **Lazy Load**: タブ・サブ画面・Markdown 一式・ライトボックス・CodeMirror・差分プレビューを `React.lazy`。リストは `@tanstack/react-virtual`。ObjectURL は非表示時に解放。

## 9. テスト

```
bun run test:app   # vitest（tests/app/**）。Worker プールは tests/app/poolShim.ts に差し替える
```

PathGuard・バージョン述語・Zip Slip 隔離・解析パイプライン・コマンドバス / Undo・NBT・ログ解凍・ワールド復元・
`.mrpack` 往復・2 フェーズ同期（競合検知 / ロールバック / 取り消し）を Node 上で結合テストする（Modrinth / Fabric Meta へ接続）。
