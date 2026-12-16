# Minecraft 管理Webツール 完全仕様書（MineVault v2.0）

- **文書ステータス:** Baseline（実装着手可能版）。前版 v1.0 を、辛口レビューの全指摘に基づいて全面改訂した。
- **対象ゲーム:** Minecraft: Java Edition
- **利用形態:** 完全クライアントサイド SPA / PWA（自前バックエンドなし）
- **表記:** 「MineVault」は本プロジェクトのコード名であり、略語としての展開形は定めない。

## 0. 文書の位置づけ

### 0.1 記法

- 要件IDは `FR-`（機能）/ `NFR-`（非機能）/ `SEC-`（セキュリティ）。優先度は **P0＝MVP必須、P1＝v1.0必須、P2＝任意**。
- MUST / SHOULD / MAY は RFC 2119 に従う。「等」「など」は使わず、集合は閉じた列挙で示す。拡張点は「拡張点」と明記する。
- 数値目標（§6）は M0 で実測検証する。未達の場合は仕様を改訂し、版数を上げて履歴に残す。

### 0.2 v1.0 レビュー指摘への対応表

| 指摘 | 本書での解決 |
| :-- | :-- |
| スコープ肥大、MVP・差別化・Unknown 多発への言及なし | §1.2〜1.5、§13 |
| セキュリティが PathGuard のみ（XSS・CSP・ZIP爆弾・予約名・DL元） | §5 |
| 「安全な同期」の過大表現（強制終了・ロック・見出しと本文の不整合） | §9.1 |
| 層違反（`VfsNode` が FSA を保持）、単一 `dirtyState`、CommandBus の導入時期 | §3.1、§4、§13（M1） |
| 依存解決の貪欲性、`embedded` の意味、project\_id と mod\_id、pack\_format、配置規則、環境推定 | §7.4〜7.6、§8 |
| モバイル／Mode B の机上論、ストレージ消失、Undo の実体 | §2.5、§9.2、§11.3 |
| 非機能要件の数値、複数タブ、DB 移行、テスト戦略の欠落 | §4.6、§6、§14 |
| AGPL、旧 `.schematic`、ブロック→アイテム変換 | §10.4、§10.5 |
| 誤字・未定義語・曖昧表現・非目標の欠落 | 全体、§1.3 |

## 1. プロダクト定義

### 1.1 コンセプトと対象ユーザー

**「Modrinth による自動アップデートと簡単追加（依存関係の自動解決）」を主軸**に、仮想ファイルシステム（VFS）を基盤として Minecraft インスタンスをブラウザ上で一元管理する。インストール不要・ランチャー非依存で、手元のフォルダ／ZIP／`.mrpack` をそのまま扱える。

- **主対象:** ランチャーを問わず、自分のインスタンスを更新・MC バージョン移行したい個人プレイヤー。
- **副対象:** サーバー管理者・パック作者（`.mrpack` の読み込み、編集、再出力）。

主要ユースケース:

- **UC-1** 既存の `mods/` を開く → 自動識別 → 依存解決つきで一括更新。
- **UC-2** MC 1.20.1 → 1.21.1 など移行先を指定し、移行可否を一覧で確認して反映。
- **UC-3** `.mrpack` を読み込む → Mod を追加 → `.mrpack` として再出力。
- **UC-4**（Mode B）スマホで ZIP を読み込む → 確認 → `.mrpack` / ZIP を出力。

### 1.2 位置づけと差別化

- ランチャー内蔵の管理機能（Modrinth App、Prism Launcher 等）は、アプリのインストールとランチャー固有のインスタンス形式を前提とする。packwiz は CLI 中心である。本ツールの価値は **「インストール不要・ランチャー非依存・手元のフォルダ／ZIP／`.mrpack` をそのまま扱える・Web 上で完結」** に絞る。
- ランチャー固有機能（起動、アカウント認証、Java 管理、Minecraft／ローダー本体のインストール）は持たない（§1.3 非目標）。
- 既存ツールとの機能比較は、実装着手前に M0 で一次情報から裏取りし `docs/positioning.md` に記録する（SHOULD）。本書では他製品の機能を断定しない。

### 1.3 スコープ

**v1.0 の対象（In）**

| 区分 | 機能 | 優先度 |
| :-- | :-- | :-- |
| 主役 | ZIP / `.mrpack` / フォルダ（Mode A は読み書き、Mode B は読み取り）の読み込み | P0 |
| 主役 | SHA-512 による Modrinth 一括識別、環境（MC・ローダー）推定 | P0 |
| 主役 | 更新チェック、一括更新、MC バージョン／ローダー移行 | P0 |
| 主役 | 検索・URL・D&D 追加、再帰的依存解決、常時競合診断 | P0 |
| 主役 | `.mrpack` / 通常 ZIP エクスポート | P0 |
| 主役 | フォルダ直接同期（トランザクション・クラッシュ復旧つき、Mode A） | P1 |
| 統合 | 3 ペインエクスプローラー、`.jar.disabled` 切替、ワールド別データパック管理 | P1 |
| 統合 | コンフィグ／スクリプトエディタ、ログビューア | P1 |
| 運用 | 複数インスタンス、操作履歴・Undo、段階的バックアップ、PWA | P1 |
| 拡張 | スクリーンショットギャラリー、NBT、Schematic 素材集計、Schematic 3D ビューア | P2（M6。遅延ロード・機能フラグ） |

**非目標（Out of scope）:** ランチャー機能（起動・認証・Java 管理）／Minecraft 本体・ローダーのインストール／Modrinth 以外からの自動ダウンロード（CurseForge、GitHub Releases 等）／サーバープロセス管理／Mod の改変・再パッケージ／ワールドデータの編集（NBT は閲覧と `servers.dat` の限定編集のみ）／クラウド同期・複数ユーザー共有／ネイティブアプリ／サーバー形式ディレクトリ（`world/` 直置き）の専用サポート。

### 1.4 Modrinth 外ファイル（Unknown）の方針

- 本ツールの自動化範囲は **Modrinth に登録済みのファイルのみ**。CurseForge 専用配布の Mod などは Unknown になり、更新・移行の対象外となる。この制約を利用者に隠さない。
- ヘッダに**識別率**（識別済み ÷ 対象ファイル数）を常時表示し、70% 未満では「Modrinth 未掲載のファイルが多く、自動更新の対象は識別済みのみです」というバナーを出す。
- Unknown は**自動で削除・変更しない**（MUST NOT）。保持／削除はユーザーが明示的に選ぶ。
- CurseForge 形式のパック（ZIP 直下の `manifest.json` の `manifestType` が `minecraftModpack`）を検出した場合、projectID / fileID を**参考情報として表示のみ**行い、ダウンロードはしない（API キー要件と配布制限のため）。

### 1.5 リリース区分

| リリース | 含むマイルストーン | 到達点 |
| :-- | :-- | :-- |
| **MVP（v0.5）** | M0〜M2 | ZIP / `.mrpack` / フォルダ（読み込み）→ ハッシュ照合 → 更新（依存解決つき）→ 追加 → `.mrpack` / ZIP 出力 |
| **v1.0** | M3〜M5 | 直接同期＋クラッシュ復旧、エクスプローラー／エディタ、履歴・バックアップ・複数インスタンス・PWA |
| **v1.x（任意）** | M6 | NBT、スクリーンショット、Schematic 素材集計・3D |

## 2. 動作環境・能力判定

### 2.1 機能検出（`CapabilityProfile`）

ブラウザ名・OS 名では分岐せず、**機能検出のみ**で挙動を決める。

```ts
export interface CapabilityProfile {
  secureContext: boolean;
  fsaReadWrite: boolean;      // isSecureContext && typeof showDirectoryPicker === 'function'
  directoryInput: boolean;    // 'webkitdirectory' in HTMLInputElement.prototype
  opfs: boolean;              // typeof navigator.storage?.getDirectory === 'function'
  opfsSyncAccess: boolean;    // Worker 内プローブで createSyncAccessHandle が成功
  webLocks: boolean;          // 'locks' in navigator
  storagePersist: boolean;    // typeof navigator.storage?.persist === 'function'
  decompressionStream: boolean;
  saveFilePicker: boolean;    // typeof showSaveFilePicker === 'function'
  webgl2: boolean;
}
```

- **起動必須能力:** IndexedDB、Web Worker、WebAssembly、`fetch` のストリーム。欠ける場合は起動せず、理由を表示する。
- **Mode A（`fsaReadWrite` が真）:** フォルダの読み書きと直接同期が可能。**Mode B（それ以外）:** 読み取り専用。同期 UI は非表示とし、`.mrpack` / ZIP 出力へ誘導する。個々の機能の可否は各フラグで個別に判定する。

### 2.2 サポート階層

| 階層 | 対象 | 保証 |
| :-- | :-- | :-- |
| Tier 1 | Chromium 系デスクトップの Mode A。主要ブラウザ（Chrome・Edge・Firefox・Safari）の現行安定版での ZIP / `.mrpack` 経路 | 受け入れ試験の対象 |
| Tier 2 | Chromium 系 Android の Mode A | 不具合は修正対象 |
| Tier 3 | Mode B のフォルダ入力（`webkitdirectory`。iOS を含む） | ベストエフォート（挙動はブラウザ依存） |

具体的なバージョン番号は陳腐化するため本書に固定せず、`docs/compat-matrix.md` を M0 で作成し、CI と実機で更新する。

### 2.3 Mode A 実行時の規定

- フォルダハンドルは IndexedDB に保存する。再接続時は `queryPermission({ mode: 'readwrite' })` で確認し、`prompt` の場合は**ユーザー操作（クリック）の中で** `requestPermission` を呼ぶ。起動時の自動要求はしない。
- ブラウザ／OS が選択を拒否する場合（`SecurityError` / `AbortError`。Android の `Android/data/...` など）は、クラッシュさせず「OSのセキュリティ制限により選択できないフォルダです。共有ストレージ側の作業用フォルダを選択するか、ZIP インポートをご利用ください」を表示する。
- 選択フォルダから「ゲームルート」を決める手順は §7.1。

### 2.4 オンライン／オフライン境界

- **オフラインで可能:** ZIP / `.mrpack` / フォルダの読み込み、エクスプローラー操作、編集、ログ・NBT・Schematic の表示、素材集計、ダウンロードを伴わない同期（編集・削除・移動・無効化）、ZIP 生成、複製、履歴復元。
- **オンライン必須:** Modrinth の識別・検索・URL 取得、更新・移行チェック、CDN からのダウンロード。
- `navigator.onLine` は信頼せず、**fetch の失敗を最終判定**とする。オンライン必須の操作は「オフライン中」バナーでガードする。

### 2.5 ストレージ階層と永続性

| 層 | 実体 | 置いてよいもの |
| :-- | :-- | :-- |
| T1 | ユーザーのファイルシステム（Mode A のゲームルート内 `.mvault/`） | ロールバック原本、ジャーナル、バックアップ。**復旧に必須の情報はここだけに置く** |
| T2 | OPFS | ダウンロードのステージング、ZIP 出力の一時ファイル、内容アドレス指定ストア（CAS） |
| T3 | IndexedDB | メタデータ、イベントログ、ハッシュキャッシュ、ハンドル、設定 |

- T2 / T3 は**ブラウザに削除され得る**（特にホーム画面に追加していない iOS Safari では一定期間で消える場合がある）。復旧に必須の情報を T2 / T3 のみに置いてはならない（MUST NOT）。
- 初回起動時に `navigator.storage.persist()` を要求し、結果（永続化の可否）を設定画面に表示する。
- **Mode B は元データを変更しないため、復旧問題が生じない。** 履歴・Undo は「セッション復元用のベストエフォート」と UI に明記し、`.mvault-session.json`（状態のエクスポート）で退避できるようにする。

## 3. アーキテクチャ

### 3.1 4 層構造と依存規則

```text
[1] UI           src/app, src/features, src/store   → core と vfs の公開 API のみ参照
[2] Application  src/core, src/parsers              → vfs, storage のみ参照（UI 参照禁止）
[3] VFS/Storage  src/vfs, src/storage, src/security → 抽象 I/O（ContentSource）のみ参照
[4] Adapters     src/adapters, src/workers          → 抽象 I/O を実装（FSA・zip.js・OPFS・hash-wasm はここだけ）
```

- **R1** 依存は上位から下位への単方向。循環は禁止。
- **R2** 層 3 は `FileSystem*Handle`、zip.js、hash-wasm を import しない。内容の実体解決は、層 4 が登録する `SourceRegistry`（`sourceId` → `ContentSource`）へ委譲する。
- **R3** UI は `adapters/` を直接 import しない。
- **R4** すべての状態変更は `VfsCommandBus` 経由で行う（M1 から有効。§4.4）。
- **R5** `eval`、`new Function`、動的 `import()`、`dangerouslySetInnerHTML` は禁止（ESLint）。
- R1〜R3 は `dependency-cruiser` を CI に組み込み、違反でビルドを失敗させる（MUST）。

### 3.2 技術スタック（確定）

| 領域 | 採用 | 備考 |
| :-- | :-- | :-- |
| UI | React + TypeScript（strict）+ Vite + Tailwind CSS + shadcn/ui |  |
| 状態 | Zustand | UI 状態のみ。ドメイン状態の正は VFS と EventLog |
| ZIP | `@zip.js/zip.js` | ストリーム入出力、カスタム Writer |
| ハッシュ | `hash-wasm` | **SHA-512 を既定**。SHA-1 は要求時のみ（§7.3） |
| パーサ | `smol-toml`、`json5`、`prismarine-nbt` |  |
| API 検証 | `valibot` | 外部レスポンスは境界でスキーマ検証 |
| Markdown 表示 | `react-markdown` + `rehype-sanitize` | 生 HTML は無効（§5.2） |
| エディタ | `@uiw/react-codemirror` | 遅延チャンク |
| ストレージ | `idb` + OPFS |  |
| PWA | `vite-plugin-pwa` |  |
| テスト | Vitest、fast-check、Playwright | §14 |
| 3D（M6 任意） | `Schem-at/schematic-renderer` | **AGPL-3.0**。§10.5 の方針に従う |

- ロックファイルをコミットし、`npm ci` のみで導入する。依存の自動更新 PR は「公開から 14 日未満のバージョン」を対象外とする。外部 CDN からのスクリプト読込は禁止し、全て自己配信する。

### 3.3 ディレクトリ構成

```text
src/
├── app/          # 初期化, PWA 登録, レイアウト
├── types/        # vfs.ts, modrinth.ts, instance.ts, sync.ts, schematic.ts
├── security/     # path-guard.ts, archive-limits.ts, url-allowlist.ts, sanitize.ts
├── adapters/     # capabilities.ts, directory-adapter.ts, zip-adapter.ts, mrpack-adapter.ts,
│                 # opfs-store.ts (CAS / ステージング / ZIP 書出), source-registry.ts
├── vfs/          # vfs-engine.ts, diff.ts (SyncPlan 算出), vfs-commands.ts, event-log.ts
├── core/         # modrinth-client.ts, compat-rules.ts (+ compat-rules.json), dependency-solver.ts,
│                 # update-engine.ts, sync-transaction.ts, instance-manager.ts,
│                 # conflict-diagnostics.ts, env-detector.ts, instance-root-resolver.ts
├── parsers/      # jar-metadata-parser.ts, pack-meta-parser.ts, nbt-parser.ts, schematic-parser.ts
├── workers/      # hash.worker.ts, hash-worker.client.ts, zip-write.worker.ts
├── storage/      # indexeddb.ts, migrations/, locks.ts
├── store/        # useInstanceStore.ts, useVfsStore.ts, useModrinthStore.ts, useUiStore.ts
└── features/     # importer, content-manager, dependency-modal, migration-wizard,
                  # explorer, sync-backup, editors, viewers (M6)
```

## 4. データモデル・共通コマンド

### 4.1 設計原則

1. VFS は **不変の Base**（読み込み時点のスナップショット）と **可変の Overlay**（変更集合）で構成する。
2. ノードは安定した `NodeId`（ULID）で同一性を持つ。リネーム・無効化・更新で `NodeId` は変わらない。
3. 内容は `ContentRef`（参照）で表し、バイト列そのものは保持しない。
4. 同期差分は Base と Overlay の比較から**導出**する。単一の `dirtyState` フラグは持たない（v1.0 では、リネーム後の編集、ファイル名の入れ替え、削除後の同名再作成を表現できなかったため）。

### 4.2 型定義

```ts
export type ContentCategory = 'mods' | 'resourcepacks' | 'shaderpacks' | 'datapacks';
export type OverrideScope = 'overrides' | 'client-overrides' | 'server-overrides';
export type NodeId = string; // ULID。作成時に一度だけ採番し、リネーム等で不変

/** 内容の所在。層 3 は解釈せず SourceRegistry へ委譲する */
export type ContentRef =
  | { kind: 'source'; sourceId: string; locator: string }          // 読み込み元（フォルダ/ZIP/mrpack）内の位置
  | { kind: 'cas'; sha256: string; size: number }                  // OPFS の内容アドレス指定ストア（編集結果・新規作成）
  | { kind: 'remote'; url: string; sha512: string; size: number }  // 未取得のダウンロード予定
  | { kind: 'empty' };

export interface FileFingerprint {
  size: number;
  lastModified?: number;   // フォルダ由来のみ
  crc32?: number;          // ZIP エントリ由来のみ
  sha512?: string;
  sha1?: string;           // 要求時のみ算出
}

export interface BaseNode {          // 不変（読み込み時点）
  id: NodeId;
  path: string;                      // PathGuard 正規化済みの相対パス
  kind: 'file' | 'directory';
  scope?: OverrideScope;             // mrpack の overrides 区分
  content?: ContentRef;
  fingerprint?: FileFingerprint;
}

export interface OverlayEntry {      // 可変（変更点のみ）
  id: NodeId;
  isNew: boolean;                    // Base に存在しない
  path: string | null;               // null = 削除
  content?: ContentRef;              // 内容を変更したときのみ
}

export type EnvSupport = 'required' | 'optional' | 'unsupported';

export interface NodeMeta {
  modrinth?: ModrinthBinding;
  unknownState?: 'pending' | 'keep' | 'delete';
  mrpack?: { env?: { client?: EnvSupport; server?: EnvSupport }; downloads: string[] };
  modIds?: string[];                 // JarMetadataParser の結果（provides・JiJ を含む）
}

export interface VfsState {
  base: ReadonlyMap<NodeId, BaseNode>;
  overlay: Map<NodeId, OverlayEntry>;
  meta: Map<NodeId, NodeMeta>;
  index: Map<string, NodeId>;        // 現在パスの比較キー（§5.3 R7）→ NodeId
}
```

- `isDisabledMod` は保存せず、ファイル名の `.jar.disabled` 接尾辞から**導出**する。

### 4.3 同期差分（`SyncPlan`）の導出

| 条件 | 操作 |
| :-- | :-- |
| Overlay の `path` が `null` | `delete` |
| `isNew` が真 | `create` |
| `path` が Base と異なる | `rename`（内容も変更されていれば続けて `update`） |
| `content` のみ変更 | `update` |

正規化規則:

1. 同一パスへの `delete(X)` と `create(Y)` は `replace`（= `update`）に統合する。
2. rename の入れ替え（A↔B）・連鎖（A→B, B→C）・循環は、依存グラフをトポロジカル順に並べ、循環は一時名（`.mvault/tmp/<txId>/`）経由で解く。
3. 大文字小文字だけの rename は、一時名を経由する 2 段階 rename にする（大文字小文字を区別しないファイルシステム対策）。
4. ディレクトリのリネームは「新ディレクトリ作成 → 子の移動 → 空の旧ディレクトリ削除」に展開する（ディレクトリ move のアトミック性を前提にしない）。
5. ファイルの rename は `FileSystemHandle.move()` が使える場合のみ使用し、使えなければ「コピー → サイズ検証 → 削除」とする。

### 4.4 `VfsCommandBus` と EventLog

全ての変更は `Command` として `VfsCommandBus` に投入する。コマンドは次の閉じた一覧で、イベント型はコマンド名と 1 対 1 とする。

| コマンド | 内容 | 逆コマンド（Undo） |
| :-- | :-- | :-- |
| `ADD_CONTENT` | ファイル／Mod の追加（`ContentRef` とメタ付き） | `DELETE` |
| `UPDATE_CONTENT` | 内容とファイル名の置換（同一 `NodeId`） | 旧内容・旧パスでの `UPDATE_CONTENT` |
| `SET_ENABLED` | `.jar` ⇄ `.jar.disabled` の切替 | 反転 |
| `SET_PIN` | 自動更新の対象外にする／戻す | 反転 |
| `CREATE_FILE` / `CREATE_FOLDER` | 新規作成 | `DELETE` |
| `EDIT_FILE` | 設定・テキストの編集 | 旧 `ContentRef` での `EDIT_FILE` |
| `MOVE` / `DELETE` | 移動・リネーム／削除 | 逆 `MOVE` / `RESTORE` |
| `RESOLVE_UNKNOWN` | Unknown の保持／削除の選択 | 旧状態へ |
| `MARK_SATISFIED` | 依存を「導入済みとして扱う」（§8.7） | 反転 |
| `APPLY_PACK_META` | `.mrpack` の名前・版・概要の反映 | 旧値 |
| `CHANGE_TARGET_ENV` | 対象 MC／ローダーの変更 | 旧値 |
| `APPLY_BATCH` | 複数コマンドの原子的グループ（Undo も 1 単位） | 逆コマンド列の逆順 |

- 実行は「検証（PathGuard・逆依存・衝突）→ Overlay 更新 → EventLog 追記」を **1 トランザクション**で行う。UI からの VFS 直接変更は lint で禁止する（R4）。
- **Undo の実体:** 各イベントに逆コマンドを保存する。ファイル本体は `ContentRef` で参照されるだけなので、Undo のためのコピーは不要。CAS の blob は参照カウントで管理し、履歴から外れたら GC する。
- EventLog は IndexedDB へ追記する（`instanceId, seq, ts, command, inverse`）。保持上限は 5,000 件または 30 日で、超過分は古い順に L1 マニフェスト（§11.3）へ畳み込む。
- Base は読み込み時点の不変参照である。Mode A でディスク側が外部から変更された場合は §9.1 フェーズ 3 で検出し、Base を再読込するか操作を中止する。

### 4.5 Modrinth・環境の型

```ts
export interface Dependency {
  projectId: string | null;
  versionId: string | null;
  fileName: string | null;
  type: 'required' | 'optional' | 'incompatible' | 'embedded';
}

export interface ModrinthBinding {
  projectId: string;
  versionId: string;
  fileSha512: string;
  title: string;
  slug: string;
  iconUrl?: string;
  projectType: 'mod' | 'resourcepack' | 'shader' | 'modpack' | 'other';
  category: ContentCategory;         // §7.4 の分類結果
  loaders: string[];
  gameVersions: string[];
  versionType: 'release' | 'beta' | 'alpha';
  datePublished: string;             // ダウングレード判定に使用
  dependencies: Dependency[];
  pinned: boolean;                   // true なら自動更新・移行の対象外
}

export interface TargetEnvironment {
  mcVersion: string | null;
  loader: 'fabric' | 'neoforge' | 'forge' | 'quilt' | null;
  loaderVersion: string | null;
  allowQuiltFabricFallback: boolean;
  allowedChannels: Array<'release' | 'beta' | 'alpha'>;
  provenance: 'user' | 'manifest' | 'launcher-meta' | 'log' | 'inferred';
}

export interface InstanceWorkspace {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  sourceType: 'directory' | 'zip' | 'mrpack' | 'empty';
  environment: TargetEnvironment;
  packMeta: { name: string; versionId: string; summary: string };
  rootHandleKey?: string;            // IndexedDB のハンドルキー（Mode A）
  gameRootPath: string;              // §7.1 で決定したゲームルート（選択フォルダからの相対）
}
```

### 4.6 永続化・DB 移行・複数タブ

IndexedDB（DB 名 `mvault`）のストア:

| ストア | キー | 内容 | 保持方針 |
| :-- | :-- | :-- | :-- |
| `instances` | `id` | `InstanceWorkspace` | 永続 |
| `handles` | `key` | FSA ハンドル | 永続 |
| `events` | `[instanceId, seq]` | EventLog | §4.4 |
| `hashCache` | `[scopeKey, path, size, mtimeOrCrc]` | SHA-512 | LRU 50,000 件 |
| `mrCache` | リクエスト署名 | Modrinth 応答 | ハッシュ→Version の識別結果は不変のため無期限。最新版の問合せは 10 分、プロジェクトのメタは 24 時間 |
| `modIdMap` | `projectId` | `modId[]`（§8.7 で学習） | 永続 |
| `txJournal` | `txId` | 実行中トランザクション | §9.1 |
| `settings` | `key` | 設定 | 永続 |

- **ハッシュキャッシュはヒント**である。ユーザーの「再ハッシュ」操作で無効化できる。`size` と `lastModified` が一致して内容だけが異なる衝突に依存しないよう、同期の書込前検証（§9.1）は更新対象ファイルの実 `size` / `lastModified` を必ず再取得する。
- **マイグレーション:** `onupgradeneeded` で連番の移行関数（冪等）を順に適用する。失敗時は DB を書込禁止の読み取り専用モードで開き、設定とインスタンスメタの JSON エクスポートを促す。新しいスキーマの DB を古いアプリが開いた場合は起動を拒否する。
- **複数タブの排他:** `navigator.locks.request('mvault:instance:<id>', { ifAvailable: true })` で排他ロックを取得したタブだけが書込可能。取得できないタブは閲覧専用で開く（「他のタブで開いています」を表示）。`webLocks` が偽の環境では IndexedDB のリース（10 秒ごとに更新、30 秒で失効）で代替する。

## 5. セキュリティ仕様

### 5.1 脅威モデル

取り込む全てのバイト列とメタデータ（ZIP・`.mrpack`・JAR・NBT・API 応答・ファイル名）は**非信頼**として扱う。最重要の資産は、書込権限つきのフォルダハンドルとインスタンスのファイルである。

| 脅威 | 想定される攻撃 | 対策 |
| :-- | :-- | :-- |
| T1 悪意あるアーカイブ・JAR | パストラバーサル、ZIP 爆弾、シンボリックリンク、予約名 | §5.3、§5.4 |
| T2 悪意あるテキスト | Mod 説明・changelog・ファイル名・NBT 文字列を使った XSS、偽装リンク、追跡画像 | §5.2 |
| T3 サプライチェーン | npm 依存や CDN の改ざん | §3.2、§5.2 |
| T4 改ざん・中間者 | ダウンロードの差替え、任意の外部 URL | §5.5 |
| T5 同一オリジンからの権限奪取 | FSA ハンドルや IndexedDB の窃取 | §5.2 |
| T6 プライバシー侵害 | Mod 一覧の意図しない送信 | §5.6 |
| T7 誤操作 | Unknown の誤削除、同期事故 | §1.4、§9.1 |

### 5.2 Web アプリの防御（SEC-WEB）

- **配信ヘッダ（MUST）:** HTTP ヘッダで配信する（メタタグの CSP は最終手段）。ヘッダを設定できないホスティング（例: GitHub Pages 単独）は推奨しない。設定例は次のとおり。

```text
Content-Security-Policy:
  default-src 'none';
  script-src 'self' 'wasm-unsafe-eval';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob: https://cdn.modrinth.com;
  font-src 'self';
  connect-src 'self' https://api.modrinth.com https://cdn.modrinth.com;
  worker-src 'self' blob:;
  manifest-src 'self';
  base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

- `style-src 'unsafe-inline'` は CodeMirror や Radix のランタイムスタイル注入のためで、スクリプトは strict のままとする。Trusted Types（`require-trusted-types-for 'script'`）は Report-Only で M1 から導入し、違反ゼロを確認して M4 までに強制する（SHOULD）。
- **専用オリジン（MUST）:** 他アプリと同居する共有オリジン（`<user>.github.io` 等）では配信しない。FSA ハンドルと IndexedDB は同一オリジンの任意のスクリプトから読めるため。
- **外部由来テキストの描画:** Markdown は `react-markdown` + `rehype-sanitize`（生 HTML 無効、許可タグは閉じた集合）。リンクは `https:` のみ、`rel` は `noopener noreferrer nofollow`、`target` は `_blank`。画像は `cdn.modrinth.com` のみ許可し、それ以外はプレースホルダに置換する。ファイル名・Mod 名・NBT 文字列・ログはテキストノードとしてのみ描画し（R5）、ログは制御文字と ANSI シーケンスを除去する。
- **実行禁止（MUST NOT）:** JAR・スクリプト・Schematic は解析のみ行い、実行しない。
- **書込範囲の限定（MUST）:** 書込は Mode A でユーザーが選んだルート配下のみ。書込直前に PathGuard で再検証する。作成してよい Minecraft 以外の領域は `.mvault/` のみ。
- **Service Worker:** キャッシュ対象は同一オリジンのビルド成果物のみ。Modrinth API・CDN の応答はキャッシュしない。
- **依存管理:** CI で `npm audit`（high 以上でブロック）、ライセンス台帳の生成（§10.5）、`ignore-scripts` でのインストールを行う。

### 5.3 PathGuard v2（取り込み・書込・出力の全経路 / SEC-PATH）

| ID | 規則 | 取り込み時 | 書込・出力時 |
| :-- | :-- | :-- | :-- |
| R1 | 区切りのバックスラッシュを `/` に正規化する | 適用 | 適用 |
| R2 | 先頭の `/`、空セグメント、`.`、`..` を含むパス | 拒否 | 拒否 |
| R3 | ドライブ文字（`^[A-Za-z]:`）、UNC（`//` 始まり）、制御文字（U+0000〜U+001F、U+007F） | 拒否 | 拒否 |
| R4 | Windows 予約名のセグメント（`CON` `PRN` `AUX` `NUL` `COM0`〜`COM9` `LPT0`〜`LPT9`。`aux.txt` のように拡張子が付いても同様） | 警告＋リネーム提案 | 拒否 |
| R5 | セグメント末尾の `.` または空白 | 警告＋リネーム提案 | 拒否 |
| R6 | Windows の禁止文字（`< > : ? *`、縦線、ダブルクォート） | 警告 | 拒否 |
| R7 | 比較キー = NFC 正規化 → 大文字小文字の畳み込み。同一キーの衝突（`Mod.jar` と `mod.jar`） | 当該エントリを隔離し衝突ペアを表示 | 拒否 |
| R8 | 長さ: 1 セグメント 255 UTF-8 バイト以内、全体 1,024 文字以内。相対パスが 200 文字以上なら警告（Windows の長さ制限対策） | 超過は拒否、200 以上は警告 | 同左 |
| R9 | ZIP エントリがシンボリックリンク（Unix モードのファイル種別が `0o120000`） | 拒否（実体化しない） | なし |
| R10 | ルート外への脱出。解決は**セグメント単位**で行い、文字列の `startsWith` 比較は使わない | 拒否 | 拒否 |

- 違反エントリは読み込みレポートの隔離リストへ記録し、VFS には載せない。R4〜R6 の警告対象は VFS に載せるが、書込・出力不可のフラグを立てる。
- PathGuard は fast-check によるプロパティテスト（任意の Unicode、区切り混在）と既知の攻撃コーパス（Zip Slip 等）で検証する（MUST、§14）。

### 5.4 アーカイブ展開の上限（SEC-ARC）

既定値は次のとおりで、設定で変更できる。宣言サイズ（ヘッダ値）は信用せず、**ストリーム中に実バイト数を計数**して、超過した時点で中断し原因を表示する。

| 項目 | 既定の上限 |
| :-- | :-- |
| エントリ数 | 100,000 |
| 単一エントリの展開後サイズ | 2 GiB（JAR のメタデータ部分展開は 1 エントリ 8 MiB） |
| 圧縮率 | 200:1 超のエントリは警告し、メタデータ展開は中断 |
| `modrinth.index.json` | 8 MiB、`files[]` は 20,000 件 |
| JAR のネスト展開 | JiJ の 1 段のみ（再帰展開は禁止） |
| テキスト編集・ログ表示で開くサイズ | 32 MiB（超過時は先頭と末尾のみ表示） |
| ZIP 出力の合計サイズ | §9.2 のメモリバジェットに従う |

- 取り込みは**展開せず参照のみ**で行う（§7.2）。展開が必要な操作（JAR メタデータ、設定の編集）で上限を適用する。

### 5.5 ダウンロード検証（SEC-DL）

1. 自動ダウンロードの許可元は `https://cdn.modrinth.com/` のみ（MUST）。
2. `.mrpack` の `files[].downloads` は、仕様が許可するホスト（`cdn.modrinth.com`、`github.com`、`raw.githubusercontent.com`、`gitlab.com`）のみ受理する。それ以外の URL を含むエントリは仕様違反として取り込まず警告する。許可ホストでも `cdn.modrinth.com` 以外は自動ダウンロードせず「手動取得リスト」へ回す。リストには元 URL と期待する SHA-512 を表示し、ユーザーが取得したファイルをドロップすると SHA-512 を照合して採用する。
3. URL は `https:` のみ。fetch は `redirect: 'follow'` で行い、最終的な `response.url` が許可元の外なら破棄する。
4. 取得中に宣言 `size` を超えたら中断する。完了後に SHA-512（Modrinth API が返す値）と `size` を検証してから、ステージングを「検証済み」へ昇格する。不一致は破棄して 1 回だけ再取得し、失敗なら該当操作全体を中止する。

### 5.6 プライバシー（SEC-PRIV）

- 識別のために送信するのは **SHA-512 ハッシュのみ**で、ファイル名・パス・内容は送らない。ただし Modrinth には「この利用者が持つ Mod の集合」が伝わるため、**初回の識別前に同意ダイアログ**で送信先と送信内容を明示する。拒否された場合はオフライン相当（識別・更新を無効化）で動作する。
- 分析・テレメトリは実装しない（MUST NOT）。エラー情報は端末内にのみ保持し、「診断情報をコピー」でユーザーが任意に共有する。診断情報に含まれるパスのユーザー名等は自動でマスクする。

## 6. 非機能要件

### 6.1 計測条件

- **基準端末:** D1＝Chromium デスクトップ（8 コア相当・RAM 16 GB・SSD）、D2＝ミッドレンジ Android（RAM 8 GB）、D3＝ミッドレンジ iPhone。
- **基準データセット:** BM-S＝Mod 50 個・計 250 MB。BM-M＝Mod 300 個・計 1.5 GB・config 2,000 ファイル。BM-L＝Mod 600 個＋リソースパック 20＋シェーダー 10・計 6 GB・`saves/` 20,000 ファイル。
- Modrinth API はモックサーバーで固定して CPU・メモリ性能のみを測り、実ネットワークの値は参考として別記録する。計測は Playwright と Performance API（`performance.measureUserAgentSpecificMemory()` を含む）で自動化し、D1 の計測を CI に載せる（MUST）。

### 6.2 目標値

| ID | 項目 | 目標 |
| :-- | :-- | :-- |
| NFR-P1 | 初期スキャン（ルート＋対象 4 フォルダ、BM-M） | D1 で 3 秒以内 |
| NFR-P2 | SHA-512 全件計算（BM-M） | D1 で 20 秒以内、D2 で 60 秒以内。メインスレッドで 50 ms を超える Long Task を発生させない（99%） |
| NFR-P3 | JS ヒープのピーク（BM-M） | D1 で 400 MB 以下、D2・D3 で 250 MB 以下 |
| NFR-P4 | 識別＋更新チェック完了（BM-M、API モック） | 15 秒以内。API 呼出し数は ⌈N/100⌉×3 + 5 以下 |
| NFR-P5 | 1 万ノードのフォルダ表示 | 仮想スクロールで初回描画 300 ms 以内 |
| NFR-P6 | `.mrpack` 出力（BM-M、ダウンロードなし）／フル ZIP（BM-M 1.5 GB） | 10 秒以内／D1 で 90 秒以内かつヒープ増加 150 MB 以下 |
| NFR-P7 | 起動 TTI（キャッシュあり）／初期バンドル | D1 で 2 秒以内／gzip 350 KB 以下（CodeMirror・3D・NBT は遅延チャンク） |
| NFR-P8 | 同期失敗からのロールバック（Mod 100 件） | 30 秒以内 |
| NFR-R1 | 強制終了後の復旧 | 次回起動時に未完了トランザクションを 100% 検出（§9.1） |
| NFR-R2 | 更新→Undo→再更新を 100 回繰り返す | 状態の不一致ゼロ |

- 上表は M0 の実測で実現性を確認する初期目標である。未達の項目は §0.1 の手順で仕様を改訂する。

### 6.3 リソース制御

- ハッシュ Worker は `min(4, hardwareConcurrency - 1)`、ダウンロード並列は 4、API 同時リクエストは 4 とする。
- `MemoryBudget`: Blob をメモリに保持してよい上限を iOS 256 MB、その他のモバイル 384 MB、デスクトップ 1 GB とし、超過する処理は OPFS 経由へ切り替える。
- 巨大リスト（Mod 一覧、エクスプローラー）は仮想スクロールを必須とする。

## 7. インポート・自動識別

### 7.1 ゲームルートの決定（`InstanceRootResolver`）

選択したフォルダ、または ZIP の展開ルートを F とし、次の順で先に成立したものを採用する。

1. F 直下に `mods/`・`config/`・`options.txt`・`saves/` のいずれかがある → F をゲームルートとする。
2. 無く、F 直下の `minecraft/` または `.minecraft/` の中に 1. のいずれかがある → それをゲームルートとし、F 直下の `mmc-pack.json`・`instance.cfg` をランチャーメタとして読む。
3. ZIP のみ: トップが単一ディレクトリのときは、その配下に 1.〜2. を再適用する（例: `MyPack-1.0/mods/...`）。
4. いずれも成立しない → 「Minecraft インスタンスに見えません」の確認を出す（空のワークスペースとして続行／別のフォルダを選択）。

決定したゲームルートは `InstanceWorkspace.gameRootPath` に保存する。`.mvault/` はゲームルート直下に置く。

### 7.2 インポート（3 系統）

**通常 ZIP:** `@zip.js/zip.js` で中央ディレクトリだけを読んでエントリ一覧を構築する（**展開しない**。`ContentRef` は `source` 参照）。全エントリを PathGuard（§5.3）とアーカイブ上限（§5.4）で検査する。

**`.mrpack`:** `modrinth.index.json` を検証する（`formatVersion === 1`、`game === 'minecraft'`、スキーマ検証）。

- `files[]`: パスを PathGuard で検査し、`hashes`（`sha1`・`sha512`）、`env`、`downloads`、`fileSize` を取り込む。実ファイルは `.mrpack` 内に無いため `ContentRef` は `remote` とする。識別は記載済みの SHA-512 をそのまま使うので、**識別のためのダウンロードは不要**。
- `dependencies`: `minecraft`、`fabric-loader`（→ fabric）、`quilt-loader`（→ quilt）、`forge`、`neoforge` を `TargetEnvironment`（`provenance: 'manifest'`）へ反映する。
- `overrides/`・`client-overrides/`・`server-overrides/`: 3 種すべてを読み込み、`scope` を付与する。パスの一意キーは **(scope, path)**。既定の表示は client ビュー（`overrides` を `client-overrides` が上書き）とし、`server-overrides` は別セクションに表示する。**どの scope も再出力時に保持する（ラウンドトリップ保証）。**
- `env`（client / server それぞれ required・optional・unsupported）はバッジ表示し、再出力時にも保持する。

**フォルダ:** Mode A は `showDirectoryPicker({ mode: 'readwrite' })`、Mode B は `<input webkitdirectory>`（読み取り専用）。起動時の走査は「ゲームルート直下」と「対象 4 フォルダ（`mods/`・`resourcepacks/`・`shaderpacks/`・`datapacks/`）」だけとし、`saves/`・`screenshots/`・`logs/` はエクスプローラーで開くまで走査しない（Lazy Load）。

### 7.3 ハッシュ計算（Worker）

1. 計算は `hash.worker.ts` に完全に分離し、`hash-wasm` の **SHA-512 を既定**とする。SHA-1 は「外部ツール互換の明示要求」でのみ算出する。Modrinth の識別にも本ツールの `.mrpack` 出力にも不要であり（Modrinth 束縛済みファイルの SHA-1 / SHA-512 は API 応答から得る）、全ファイルで両方を計算していた v1.0 の仕様は廃止する。
2. ファイルは 2 MiB チャンクで `file.slice().arrayBuffer()` を読み、インクリメンタルに更新する。進捗（完了件数・ファイル内の %）を随時メインスレッドへ通知する。
3. ZIP 内エントリは、zip.js のストリームを Worker へ渡して同様に計算する。
4. キャッシュは §4.6 の `hashCache`。キーはフォルダ由来が `(instanceId, path, size, lastModified)`、ZIP 由来が `(sourceId, entryPath, size, crc32)` で、ヒントとして扱う。

### 7.4 Modrinth 一括識別

1. **対象（閉じた集合）:** `mods/` 配下（再帰）の `*.jar` と `*.jar.disabled`、`resourcepacks/*.zip`、`shaderpacks/*.zip`、`datapacks/*.zip`、`saves/<world>/datapacks/*.zip`（ワールドを開いたときのみ）、および `.mrpack` の overrides 内の同位置。フォルダ形式のパックは「フォルダパック」として識別の対象外（更新不可）と表示する。
2. SHA-512 を 100 件ずつ `POST /v2/version_files`（`algorithm: 'sha512'`）へ送り、ヒットした `project_id` 群を `GET /v2/projects?ids=[...]` で取得して `ModrinthBinding` を作る。
3. `.jar.disabled` は接尾辞を除いた実体として識別し、「無効化中」バッジを付ける。更新確認の対象に含める。
4. **カテゴリ分類（`classifyProject`）:** Version の `loaders` が `['datapack']` のみなら `datapacks`。そうでなければ、`project_type` が `resourcepack` なら `resourcepacks`、`shader` なら `shaderpacks`、`mod` なら `mods`。それ以外（`modpack` を含む）は管理対象外とする。Modrinth API v2 ではデータパックの `project_type` が `mod` で `loaders` に `datapack` が入る前提のため、**`project_type` だけで判定しない**（実応答は M0 で検証する。§15.2）。
5. 識別後に識別率（§1.4）を算出して表示する。

### 7.5 Unknown とメタデータパーサ

- **`JarMetadataParser`:** JAR 内の `fabric.mod.json`・`quilt.mod.json`・`META-INF/mods.toml`・`META-INF/neoforge.mods.toml` を**部分展開**して、`modId`・名前・バージョン・依存宣言・`provides` を得る。JiJ（Fabric は `META-INF/jars/*.jar`、Forge・NeoForge は `META-INF/jarjar/*.jar`）は 1 段だけ展開し、内包する `modId` を `modIds` に加える。
- **`PackMetaParser`:** パック ZIP の `pack.mcmeta`（`description` と format 関連フィールド）を部分展開する。
- Unknown ファイルは `unknownState: 'pending'` とし、整理モーダルで**保持／削除**を個別または一括で選ばせる。一括の既定は保持。自動削除は行わない。

### 7.6 環境（MC バージョン・ローダー）の推定

次の優先順位で、**先に確定したものを採用**し、`TargetEnvironment.provenance` に由来を記録する。

| 優先 | 情報源 | 取得する値 | 優先度 |
| :-- | :-- | :-- | :-- |
| 1 | ユーザーの手動指定 | 全項目 | P0 |
| 2 | `modrinth.index.json` の `dependencies` | MC・ローダー・ローダー版 | P0 |
| 2 | packwiz の `pack.toml` の `[versions]` | 同上 | P1 |
| 2 | CurseForge の `manifest.json`（`minecraft.version`、`minecraft.modLoaders[].id`） | 同上（参考情報） | P1 |
| 3 | `mmc-pack.json`（`net.minecraft`、`net.fabricmc.fabric-loader`、`org.quiltmc.quilt-loader`、`net.minecraftforge`、`net.neoforged`） | 同上 | P0 |
| 3 | CurseForge の `minecraftinstance.json`（`gameVersion`、`baseModLoader`） | 同上 | P1 |
| 4 | `logs/latest.log` の起動ログ | MC・ローダー（ベストエフォート） | P2 |
| 5 | 識別済み `mods/` の `gameVersions` と `loaders` の集計（最多かつ最新） | MC・ローダー | P0 |

- 候補が 0 件、または同率で割れた場合は「環境未確定」バナーと手動セレクタを出す。
- 上位の情報源と下位の結果が食い違っても**自動では変更せず**、「環境メタと Mod 構成が一致しません」を情報として表示する。
- ローダーバージョンは優先 2〜3 の情報源からのみ取得し、無ければ `null` とする（更新判定には不要。`.mrpack` 出力時に入力必須。§9.3）。

## 8. Modrinth 管理コア

### 8.1 `ModrinthClient`

- ベース URL は `https://api.modrinth.com/v2`。全リクエストを、キュー（同時 4）とトークンバケット（上限 300 req/min の 80% にあたる 240 req/min）を通して送る。応答の `X-Ratelimit-Remaining` / `X-Ratelimit-Reset` が読める場合はそれを優先して調整する。
- **HTTP 429・5xx・ネットワークエラーは、指数バックオフ＋ジッターで最大 3 回リトライ**する（`Retry-After` や `X-Ratelimit-Reset` があれば優先）。`AbortController` で取り消せるようにし、同一リクエストの in-flight は 1 本に統合する。
- 応答は `valibot` で境界検証する。未知フィールドは無視し、必須フィールドの欠落は該当アイテムだけをエラー扱いにする（全体を落とさない）。
- ブラウザは `User-Agent` を設定できない。Modrinth 側の識別・連絡先の要件は M0 で規約を確認する（§15.2）。

### 8.2 `CompatibilityResolver`（データ駆動）

規則は `compat-rules.json`（スキーマ検証つき、ビルドに同梱）で持ち、コードにハードコードしない。

| カテゴリ | 分類条件 | 検索ファセット | `version_files/update` の `loaders` |
| :-- | :-- | :-- | :-- |
| `mods` | `project_type` が `mod` で、Version の `loaders` が `fabric`・`quilt`・`forge`・`neoforge` のいずれかを含む | `project_type:mod`＋`categories:<loader>`＋`versions:<mc>` | `[loader]`（Quilt かつ `allowQuiltFabricFallback` が ON のとき `['quilt', 'fabric']`） |
| `resourcepacks` | `project_type` が `resourcepack` | `project_type:resourcepack`＋`versions:<mc>` | `['minecraft']` |
| `shaderpacks` | `project_type` が `shader` | `project_type:shader`＋`versions:<mc>` | 設定値（既定は `['iris', 'optifine', 'canvas', 'vanilla']`。UI で絞り込める） |
| `datapacks` | Version の `loaders` が `['datapack']` のみ | `categories:datapack`＋`versions:<mc>`（M0 で実応答を検証） | `['datapack']` |

- `.jar` 形式のデータパック Mod（`loaders` に Mod ローダーも含む）は `mods` として扱う。
- `version_types` には `allowedChannels` に加えて、**導入済みバージョンの種別を常に許可集合へ加える**（beta を使用中に、自動でダウングレード候補を出さないため）。

### 8.3 pack\_format による補助判定（`resourcepacks` / `datapacks` のみ）

- Modrinth の `game_versions` は作者の宣言であり、パックは対応範囲の宣言が緩いことが多い。移行時に「未対応」が大量に誤判定されないよう、`pack.mcmeta` の format 関連フィールド（`pack_format`・`supported_formats`・`min_format`・`max_format`）から**対応 format 範囲**を算出し、同梱の `pack-formats.json`（MC バージョン → リソース／データの format 番号。アプリ更新で配布し、未知のバージョンは判定不能とする）と照合する。
- 判定は独立した 2 つの信号として持つ。`modrinthSaysCompatible`（**権威**であり、更新可否の根拠）と `localFormatSaysCompatible`（補助）。補助信号は §8.4 の分類と警告表示にだけ使い、更新対象の決定には使わない。
- シェーダーは format を持たないため対象外とする。

### 8.4 `UpdateEngine`

**通常アップデート**

1. インポート直後と、手動の「更新チェック」で、`pinned` を除いた対象をカテゴリごとにまとめ、`POST /v2/version_files/update`（`algorithm: 'sha512'`、`game_versions: [mc]`、§8.2 の `loaders`、`version_types`）を送る。
2. 返った `Version.id` が現行の `versionId` と異なれば「更新あり（旧 → 新）」とし、changelog（サニタイズ済み Markdown）を表示する。**公開日が現行より古い場合は「ダウングレード」として既定で除外**する。
3. 適用は `UPDATE_CONTENT`（同一 `NodeId` のまま内容とファイル名を置換し、`.disabled` の状態は維持する）。実行前に必ず §8.6 の依存解決を行い、結果を `APPLY_BATCH` で反映する。

**MC バージョン／ローダー移行ウィザード**

移行先の `mcVersion`（任意で `loader` も変更可）を指定すると、新環境の条件で全アイテムを再判定し、**仮想移行**（Overlay のみを変更）としてプレビューを表示する。

| 分類 | 判定 | 既定の扱い | 選択肢 |
| :-- | :-- | :-- | :-- |
| ① 移行可 | Modrinth が移行先の対応版を返した | 一括アップデート | 個別に除外 |
| ② 動作の可能性あり | Modrinth に宣言は無いが、`pack_format` が移行先と一致（`resourcepacks`・`datapacks` のみ） | 維持 | 維持／一時無効化／削除 |
| ③ 未対応 | 対応版なし | `mods` は一時無効化、パックは維持 | 一時無効化（`.disabled`）／削除／維持 |
| ④ Unknown | Modrinth 外 | 保持 | 保持／削除 |
| ⑤ Pin 済み | `pinned` | 維持（移行不可の警告つき） | Pin を解除して再判定 |

- 確定（`CHANGE_TARGET_ENV` ＋ `APPLY_BATCH`）の直前に自動バックアップ（§11.3）を作成し、確定後に §8.7 の全体診断を実行する。`TargetEnvironment` は確定操作でのみ更新し、取り消せる。

### 8.5 簡単追加（3 経路）

**配置規則**（§7.4 の分類で決める。拡張子では決めない）:

| カテゴリ | 配置先 |
| :-- | :-- |
| `mods` | `mods/` |
| `resourcepacks` | `resourcepacks/` |
| `shaderpacks` | `shaderpacks/` |
| `datapacks` | 開いているワールドの `saves/<world>/datapacks/`。ワールド未選択なら「ワールドを選ぶ」ダイアログ（ワールド＝`level.dat` を含むディレクトリ）を出す。ルートの `datapacks/` も選べるが、バニラはルートの `datapacks/` を読み込まない旨を注記する |

1. **検索ドロワー:** `GET /v2/search` を現在の環境とカテゴリのファセットで自動絞り込みし、ワンクリックで §8.6 の依存解決へ進む。
2. **URL／Slug:** `https://modrinth.com/<type>/<slug>[/version/<id>]` またはスラッグを受け付け、`GET /v2/project/{id|slug}` から互換のある最新版を特定する。`modpack` は追加不可（非目標）と表示する。
3. **ローカルファイルの D&D:** ドロップ時に SHA-512 を計算し、Modrinth 登録済みなら `ModrinthBinding` つきで取り込んで依存チェックを行う。未登録は Unknown（`pending`）として、ユーザーが選んだカテゴリの配置先に置く。

### 8.6 `DependencySolver`

- **トリガー:** 新規追加、アップデート実行前、MC 移行の確定前、「全体依存チェック」。
- **入力:** 目標集合 G（追加・更新する Version）、現在の構成 C、環境。C では有効なファイルだけを「提供者」と数える（`.disabled` は導入済みだが提供者に数えない）。

**アルゴリズム（制約収集 → 選択 → 不動点 → 有界バックトラック）:**

1. G の各 Version の `dependencies` から **Requirement**（`project_id`、任意の固定 `version_id`、要求元）を BFS で集める。訪問済みキーは `project_id`。
2. 各 project の候補 Version 列を `GET /v2/project/{id}/version?loaders=...&game_versions=...` で取得する（新しい順。`allowedChannels` の中で release → beta → alpha の順に優先）。
3. **選択:** 固定 `version_id` があればそれを選ぶ（環境に合わなければ `IncompatiblePin`）。無ければ、**導入済みの版が制約を満たす限り現状維持（最小変更の原則）**とし、満たさなければ候補の先頭を選ぶ。
4. 選んだ Version の `dependencies` を新しい Requirement に加え、2.〜3. を**不動点まで**繰り返す（上限は 200 project。超えたら中断して警告する）。
5. **競合の検出:** (a) `PinConflict`（同じ project に異なる `version_id` の固定が複数ある）、(b) `incompatible` との同時導入、(c) `NoCompatibleVersion`（現在の環境に候補が無い。要求元は導入不可と表示する）。
6. 競合が出たら、直前に選んだ project の**次候補へ戻って再試行**する（有界バックトラック。1 project あたり最大 5 候補）。解が無ければ競合として報告する。

**`dependency_type` の扱い:**

- `required`: 上記のとおり解決する。`file_name` だけの指定は外部ファイル警告リストへ入れる。
- `incompatible`: 赤で表示し、「既存を削除して追加」または「中止」を選ばせる。
- `embedded`: **同梱を意味し、導入は不要。Requirement を発生させず、充足とみなす**（「同梱」バッジ）。同じ project が別に導入されていれば、重複同梱の*情報*だけを出す。
- `optional`: 既定 OFF の折りたたみ区画に出し、チェックした場合のみ同時追加する。

**そのほか:**

- **逆依存チェック:** 削除・無効化・ダウングレードの際は、§8.7 の 2 層グラフで影響を受ける有効な Mod を列挙し、確認を求める。
- **出力:** `ResolutionPlan { install[], update[], remove[], warnings[], conflicts[], manualRequired[] }`。依存解決モーダルで承認されたら `APPLY_BATCH` で反映する。

### 8.7 `ConflictDiagnostics`（2 層）

ワークスペース全体を常時検証し、ヘッダに件数バッジを出す（error と warning を計上）。

- **Modrinth 層（`projectId`）:** 同一 project の重複導入、欠落している `required`、同時に有効な `incompatible`。
- **ローダー層（`modId`）:** `ModIdIndex`（modId → 提供ファイル。`provides` と JiJ を含む）を使い、重複 modId と欠落依存（Fabric・Quilt は `depends`、Forge・NeoForge は `mods.toml` の必須依存）を検出する。ローダー内蔵の ID（`minecraft`、`java`、`fabricloader`、`quilt_loader`、`forge`、`neoforge`）は提供済みとして除外する。バージョン範囲は v1.0 では**判定せず、情報として表示するだけ**とする。
- **project と modId の対応付け:** Modrinth 束縛済みファイルの JAR から modId を取り、`modIdMap`（projectId → modId\[\]）として学習・永続する。`required` な project P が満たされる条件は、次のいずれか。(i) P に束縛された有効なファイルがある、(ii) `modIdMap[P]` の modId を提供する、未識別の有効な JAR がある、(iii) ユーザーが `MARK_SATISFIED(P)` で「導入済みとして扱う」を選んだ。
- 満たされないが Unknown の JAR が存在する場合は、重大度を warning から **info（「不明な JAR が満たしている可能性」）** に下げ、誤警告を抑える。
- **重大度:** **error**＝同時に有効な `incompatible`、ローダー層の欠落依存、重複 modId。**warning**＝Modrinth 層の欠落 `required`、重複 project。**info**＝同梱の重複、不明な JAR が満たす可能性、バージョン範囲の不一致。

## 9. 同期・エクスポート

### 9.1 フォルダ直接同期（`SyncTransactionManager` / Mode A 専用）

**保証の範囲（誇張しない）:** FSA にはフォルダをまたぐアトミックな書込が無い。本機能が保証するのは「**検証済みのデータだけを書き、失敗・強制終了の後でも元に戻せること**」であり、複数ファイルの瞬間的なアトミック性は保証しない。単一ファイルの書込は `createWritable()` のスワップ書込（`close()` で確定）を使い、途中状態を読み手に見せない。

**書込の前提:** ゲームルート直下に `.mvault/tx/<txId>/` を作る（T1）。原本の退避とジャーナルをここに置く。`.mvault/` は Minecraft に無害で、既定ではエクスポートから除外される。

**フェーズ（全 6 段階。v1.0 の「2 フェーズ」という見出しは廃し、本書の 6 段階に統一する）**

| # | フェーズ | 内容 | 失敗時 |
| :-- | :-- | :-- | :-- |
| 1 | 計画 | Overlay と Base から `SyncPlan`（§4.3）を生成する。対象外のフォルダや未走査のフォルダ（`saves/` など）に触れないことを検証し、差分の確認モーダルを出す | 中止（書込なし） |
| 2 | ステージング | 必要な新規・更新ファイルを CDN から OPFS へ取得し、サイズと SHA-512 を**全件検証**する（§5.5）。空き容量は `navigator.storage.estimate()` と書込失敗で判定する | 中止（書込なし） |
| 3 | ロックと競合検知 | インスタンスの排他ロック（§4.6）の保持を再確認する。対象ファイルの現在の `size` / `lastModified` を再取得し、Base と不一致なら「外部変更を検知」で 強制上書き／スキップ／中止 を選ばせる。Minecraft が起動中でないか確認を促す（検出はできない） | 中止 |
| 4 | 原本退避とジャーナル | 上書き・削除・rename の対象の原本を `.mvault/tx/<txId>/orig/` へコピーし、サイズを検証する。ジャーナル（実行する操作の意図）を**先に** T1 と IndexedDB に書き、各操作の完了ごとに追記する（write-ahead）。`beforeunload` ガードを有効にする | 中止（退避分を掃除） |
| 5 | コミット | `SyncPlan` を順に実行する（rename・delete・create・update。ディレクトリは §4.3 の展開規則に従う）。各操作の後にジャーナルへ `done` を記録する | フェーズ 6 へ |
| 6 | 補償ロールバック／完了 | 失敗時はジャーナルを**逆順**にたどり、作成したファイルを削除し、退避した原本から復元する。成功時は `.mvault/tx/<txId>/` を削除する（設定により原本を一定期間残せる）。結果レポートを表示する | レポートと手動復旧の手順を表示 |

- **クラッシュ復旧（NFR-R1）:** 起動時とインスタンスを開く時に、T1 の `.mvault/tx/*/journal.json` と IndexedDB の `txJournal` を突き合わせ（T1 を優先）、未完了のトランザクションがあれば**他の操作より先に**復旧ダイアログを出す。選択肢は、ロールバック（既定）、続行（ジャーナルの残りを再実行）、無視（非推奨）。
- **ファイルロックなどによる書込失敗:** Windows では、他のプロセスが開いているファイルの書込・削除が `NoModificationAllowedError` などで失敗する。これを「ロック中」に分類し、リトライ（最大 3 回・間隔 1 秒）しても失敗なら、その操作を失敗としてフェーズ 6 へ移り、レポートにファイル名を明記する。

### 9.2 通常 ZIP エクスポート

- **モード:** 軽量パック（`saves/`、`logs/`、`crash-reports/`、`screenshots/`、`.fabric/`、`cache/`、`.mvault/` を除外）／フルバックアップ（`.mvault/` のみ除外）。
- **メモリに依存しない書出:** ZIP は `zip-write.worker.ts` の中で OPFS の一時ファイル（`createSyncAccessHandle`）へ書き、完了後に `getFile()` で得た `File` を `<a download>` で渡す（`showSaveFilePicker` が使えれば直接保存する）。これにより Mode B（Safari など）でも JS ヒープに全体を載せない。`opfsSyncAccess` が偽の環境では Blob 方式へフォールバックし、`MemoryBudget`（§6.3）を超える見込みなら**事前に拒否**して、「`.mrpack` 出力」または「分割 ZIP（既定 1 GiB）」を提案する。
- 新規・更新分は CDN から並列数を制限して取得して SHA-512 を検証し、既存分は元の参照（`File`、ZIP エントリ）をストリームコピーする。出力する全パスを PathGuard（書込・出力基準）で再検証する。

### 9.3 `.mrpack` エクスポート

1. **`modrinth.index.json`:** `formatVersion: 1`、`game: 'minecraft'`、`name`、`versionId`、`summary`。`dependencies` は `minecraft` と、ローダー種別に応じた `fabric-loader`・`quilt-loader`・`forge`・`neoforge` のキーとバージョン。**ローダーバージョンが `null` の場合は、出力前のダイアログで入力を必須とする**（公式メタ API による補完は P2）。
2. **`files[]`:** Modrinth 束縛済みのファイルだけを載せる。`hashes.sha1` と `hashes.sha512` は**どちらも Modrinth 応答の値を記録**し（再計算しない）、`downloads`（`cdn.modrinth.com` の URL）、`fileSize`、インポート元の `env` を保持する。未束縛のファイルは `files[]` に載せない（配布元が検証できないため、`overrides` に入れる）。
3. **overrides の 3 層:** Unknown の保持ファイル（4 フォルダ内のものを含む）と、4 フォルダ以外の保持ファイルを、それぞれの `scope`（既定は `overrides`）に従って `overrides/`・`client-overrides/`・`server-overrides/` へ格納する。**既定の除外プリセット:** `saves/`、`logs/`、`crash-reports/`、`screenshots/`、`.fabric/`、`cache/`、`.mvault/`（チェックで解除できる）。`.jar.disabled` は既定で「除外」とし、「`overrides/` に含める」も選べる。
4. **最終検証:** 全エントリを PathGuard（出力基準）で再検証し、生成した `.mrpack` を自己再インポートして `files[]` の件数・ハッシュ・`env`・`scope` の一致を**自動で検査**してから、ダウンロードを許可する（P1）。
