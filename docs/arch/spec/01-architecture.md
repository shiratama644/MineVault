# システム構成とデータモデル

> 製品仕様書 v2.8 の構成ファイルです。原本の節番号・要件 ID は変更していません。

**仕様書トップ:** [章一覧へ](../spec.md) · **次:** [セキュリティ](./02-security.md) · **前:** [全体像と利用条件](./00-overview.md)

## このファイルの見出し

- [3. アーキテクチャ](#section-3)
  - [3.1 4 層構造と依存規則](#section-3-1)
  - [3.2 技術スタック（確定）](#section-3-2)
  - [3.3 ディレクトリ構成](#section-3-3)
- [4. データモデル・共通コマンド](#section-4)
  - [4.1 設計原則](#section-4-1)
  - [4.2 型定義](#section-4-2)
  - [4.3 同期差分（`SyncPlan`）の導出](#section-4-3)
  - [4.4 `VfsCommandBus` と EventLog](#section-4-4)
  - [4.5 Modrinth・環境の型](#section-4-5)
  - [4.6 永続化・DB 移行・複数タブ](#section-4-6)

---

<a id="section-3"></a>
## 3. アーキテクチャ

<a id="section-3-1"></a>
### 3.1 4 層構造と依存規則

```text
[1] UI           src/app, src/features, src/shared/ui, src/shared/components, src/shared/hooks, src/shared/stores → core と vfs の公開 API のみ参照
[2] Application  src/shared/core, src/shared/lib              → vfs, storage のみ参照（UI 参照禁止）
[3] VFS/Storage  src/shared/infra/vfs, src/shared/infra/storage, src/shared/infra/security → 抽象 I/O（ContentSource）のみ参照
[4] Adapters     src/shared/infra/adapters, src/shared/infra/workers → 抽象 I/O を実装（FSA・OPFS・hash-wasm はここだけ。zip.js は本層の Worker と parsers の `ArchiveReader`（§4.2）でのみ使用）
```

- **AR-1** 依存は上位から下位への単方向。循環は禁止。境界規則は `.dependency-cruiser.cjs`（`bun run depcruise`、`check:all` に含む）で検査する。
- **AR-2** 層 3 は `FileSystem*Handle`、hash-wasm を import しない。**zip.js は parsers のアーカイブ読み取り（`ArchiveReader`、§4.2）のために層 2 から import を許可する — アーカイブを安全な値へ変換する責務のため。書き出し（`ZipWriter`）は `zip-write.worker`（層 4）に限る。** 内容の実体解決は、層 4 が登録する `SourceRegistry`（`sourceId` → `ContentSource`）へ委譲する。**書込側も同じ抽象に含める:** 層 3 は `ContentSource`（読）と `ContentSink`（書: `write` / `rename` / `delete` の**ポート**）のみを知り、実装（FSA・OPFS・zip writer）は層 4 が `SourceRegistry` へ登録する。層 2 の `SyncTransaction` はこのポート経由で書き、AR-2・AR-3 を破らない。
- **AR-3** UI（`src/app/`・`src/features/`・`src/shared/components/`・`src/shared/ui/`・`src/shared/hooks/`・`src/shared/stores/`）は `src/shared/infra/adapters/` と `src/shared/infra/workers/` を直接 import しない。アダプタの生成は層 2 の `src/shared/core/` 経由で行う。**2026-12-29 に例外 1 件（`features/instance/lib/exporting.ts` の adapters 直接 import）を `src/shared/core/zip.ts` 経由に修正し、0 件。** UI からの直接 import は `.dependency-cruiser.cjs` の `ui-must-not-import-adapters-or-workers` で検査する。
- **AR-4** すべての状態変更は `VfsCommandBus` 経由で行う（M1 から有効。§4.4）。
- **AR-5** `eval`、`new Function`、**引数がリテラル文字列でない動的 `import()`**（例: `import(変数)`）、`dangerouslySetInnerHTML` は禁止。`React.lazy(() => import('./literal.js'))` のように**引数がリテラルの遅延チャンク**は NFR-P7 のために必須であり許可する。検査は **Biome**（`security/noGlobalEval` が `eval`、`lint/nursery/noImpliedEval` が `new Function` と文字列引数の動的評価、`security/noDangerouslySetInnerHtml`）＋ CI の追加 AST チェック（`scripts/check-literal-imports.ts`（未実装）を `bun run` で実行し、動的 import の引数がリテラル文字列であることと `new Function` の不在を確認。nursery ルールは不安定のため CI でも併せて検査する）で行う（MUST）。
- AR-1〜AR-3 は `dependency-cruiser` で検査し、違反でビルドを失敗させる（MUST）。**現状**: 循環禁止・shared から上位層（app・features）への依存禁止・features から app への依存禁止・feature 間の公開 API（`index.ts`）経由のみは `.dependency-cruiser.cjs` で導入済み（`bun run depcruise`、`check:all` に含む）。**AR-3 は導入済み**。**AR-2（層 3 の禁止 import）は未導入**で、M1 で追加する。
- **ID の取り扱い:** 本節の規則 ID は **AR-** を用いる。PathGuard 規則 ID（§5.3、**R1〜R12**）とは別体系であり、本文中の「（R?）」参照はすべて §5.3 を指す。脅威 ID は §5.1 の **T1〜T7**。

<a id="section-3-2"></a>
### 3.2 技術スタック（確定）

| 領域 | 採用 | 備考 |
| :-- | :-- | :-- |
| UI | React + TypeScript（strict）+ Tailwind CSS + Material Design 3 Expressive（§16。デザイントークンとコンポーネントは自前実装） | §16 |
| ビルド / 開発サーバー | **Vite 8**（Rolldown 統一バンドル、Bun と併用） | コード分割・PWA・遅延チャンクの実績を維持（NFR-P7）。`vite-plugin-pwa` を含む主要プラグインは Vite 8 で動作するが、互換性は M0 で確認する（付録 B-F17） |
| ツールチェーン | **Bun**（パッケージ管理 `bun install`／`bun.lock`、スクリプト実行）＋ **Biome**（lint・format・import 整理。AR-5 の検査を含む） | npm / ESLint / Prettier は使用しない |
| 状態 | Zustand | UI 状態のみ。ドメイン状態の正は VFS と EventLog |
| ZIP | `@zip.js/zip.js` | ストリーム入力出力、カスタム Writer。読み込み・書き出しとも Worker 内で実行（§3.3） |
| ハッシュ | `hash-wasm` | **SHA-512 を既定**。SHA-1 は要求時のみ（§7.3） |
| パーサ | `smol-toml`、`json5`、`nbtify` | NBT の読み取りに使う |
| API 検証 | `zod` | 外部レスポンスは境界でスキーマ検証（テンプレートと同じ） |
| Markdown 表示 | `react-markdown` + `rehype-sanitize` | 生 HTML は無効（§5.2） |
| エディタ | `@uiw/react-codemirror` | 遅延チャンク |
| ストレージ | `idb` + OPFS |  |
| PWA | `vite-plugin-pwa` |  |
| テスト | Vitest、fast-check（現状未導入。M1 で再追加）、Playwright | §14 |
| Schematic 3D（FR-22、M6 任意） | `Schem-at/schematic-renderer` | **AGPL-3.0**。§10.4 の方針に従う |
| ワールドマップ MCA 読込（FR-25、M6） | `mca-json` | Anvil / NBT 読込の基盤。読み取り API に限定し、外部 `.mcc` と本仕様の上限・境界検証はアダプターで補う。現行参照版 2.0.0。ライセンスと browser bundle を M0 で確認 |
| ワールドマップ 3D（FR-25、M6） | `deepslate` + `gl-matrix` + `minecraft-data` | `deepslate` はブロック／地形のモデル・描画、`gl-matrix` は座標変換、`minecraft-data` は版別ブロック・バイオーム情報と旧数値 ID の対応データの供給元にする。現行参照版はそれぞれ 0.27.3 / 3.4.4 / 3.120.0（2026-12-13 確認）。全依存の正確な pin、ライセンス、Worker / Vite 8 での browser bundle と版別データ網羅性は M0 で検証し、§10.5 に記録する。実行時には minecraft-data の全データを含めず、必要なブロック・バイオーム・legacy 対応表だけを生成し、対象版ごとに遅延読込する |
| ワールド制作 3D（FR-27、M7） | `deepslate` + `gl-matrix` + `minecraft-data` | FR-25 の 3D 描画基盤を流用する。編集はセーブのコピーに対して行い、書き込みは Worker 経由。ブラシ編集の実装は M7 で技術検証する |
| パック作成（FR-28・FR-29、M7） | 既存の JSON 編集（`@uiw/react-codemirror`）＋ `zip.js` | `pack.mcmeta` の生成と検証、`assets/`・`data/` の編集、ZIP 書出は既存の経路（§12.4・§9.2）を流用する。新規依存は追加しない |
| インスタンス登録（FR-33、M7） | FSA（`showDirectoryPicker`）＋ ZIP 読み込み | 既存の Mode A / Mode B 経路を流用。`mojo_instance.json` の読取は新規の小さなパーサで行う |

- この表は**固定リストではない**。開発中に必要になったライブラリは追加してよい。追加時はこの表・§10.5 のライセンス確認・§6.5 の依存方針を同じ変更で更新する。

**現状（2026-12-29・受領アプリ取り込み後）:** Vite 8（8.4.5）・Vitest（5.1.2）・React 19・Tailwind CSS 4・`zod`・`nbtify`・`@zip.js/zip.js`・`hash-wasm`・`idb` は導入済みです。受領アプリ（`upload/claude-fable-5.2-max.zip`）を取り込み、`bun run check` の 9 ゲート（うち「アプリテスト」は Vitest）で検証しています。**未導入は Playwright・fast-check のアプリ側適用・`trustedDependencies`・`bun audit` の CI ゲート**です（現状の依存監査は OSV-Scanner）。PWA は `vite-plugin-pwa`（2.0.0）に移行済みです（T-012）。Service Worker はビルド時に生成し、同一オリジンのビルド成果物だけをプリキャッシュします。外部フォントの自前配信（T-014）と更新案内ダイアログ（T-015）は未着手です。`bunfig.toml` の `minimumReleaseAge` は導入済みです。

- ロックファイル（`bun.lock`）をコミットし、CI では **`bun install --frozen-lockfile`** のみで導入する。依存のインストール時スクリプトは既定で実行せず、必要なものだけを `trustedDependencies` に許可リストとして明示する（`bun pm untrusted` で確認。§5.2）。新しすぎる依存は `bunfig.toml` の `[install]` セクションの `minimumReleaseAge = 604800`（7 日）で遅延し、依存の自動更新 PR も「公開から 7 日未満のバージョン」を対象外とする。外部 CDN からのスクリプト読込は禁止し、全て自己配信する。

<a id="section-3-3"></a>
### 3.3 ディレクトリ構成

**取り込み済み（2026-12-29）。** 受領アプリ（`upload/claude-fable-5.2-max.zip`）を取り込み、2026-12-30 に Feature-based 構造へ再編しました（仕様 §3.1 の層は `src/app/`・`src/features/`・`src/shared/` に対応づけ。2026-12-30 の構造リファクタリングで `app/`・`features/`・`shared/` の 3 層へ移し、境界は `bun run depcruise` で検査）。`features/auth/`・`features/dashboard/`・`pages/`・`routes/` は、現時点で置く中身がないため作っていません（空のプレースホルダは作らない方針）。現状の `src/` は次のとおりです。

```text
src/
├── app/                       # 組み立て層（features・shared を使う）
│   ├── App.tsx, main.tsx, connectivity.ts
│   ├── layout/                # AppShell, TaskBanner
│   └── styles/index.css       # Tailwind・テーマ変数
├── features/                  # タブ単位の機能（公開 API は各 feature の index.ts のみ）
│   ├── content/               # components/, lib/（actions・migration）
│   ├── instance/              # components/, lib/（exporting）
│   ├── search/                # components/
│   ├── settings/              # components/, lib/（optionsTxt）
│   └── worlds/                # components/
└── shared/                    # 共有層（app・features に依存しない）
    ├── components/            # media・gates・ManualDownloadList・Lightbox
    ├── core/                  # 解析・同期・インスタンス・Modrinth・mrpack・session（層 2）
    ├── hooks/                 # useBackDismiss（戻る操作で閉じる）
    ├── infra/                 # adapters・security・storage・vfs・workers（層 3・4）
    ├── lib/                   # deps・parsers・format・utils・files（純粋 TS）
    ├── stores/                # instance, ui, dryrun（zustand）
    ├── theme/                 # color・motion・fonts
    ├── types/                 # index.ts（ドメイン型）, vfs.ts（VFS の型）
    └── ui/                    # Button, Chip, Switch, Icon など共通 UI
```

以下は M1 以降で埋める目標構成です（未作成のファイルを含む）。配置名は現行構成に読み替える: `app/` は `src/app/`、`design/` は `src/shared/theme/`、`store/` は `src/shared/stores/`、`core/`・`parsers/`・`vfs/`・`storage/`・`security/`・`adapters/`・`workers/` は `src/shared/` 配下（`core/`・`lib/`・`infra/` のいずれか）。

```text
src/
├── app/          # 初期化, PWA 登録, レイアウト
├── design/       # M3 Expressive トークン（カラー・タイポ・シェイプ・モーション）, テーマ切替, 応答型レイアウト（§16）
├── types/        # vfs.ts, modrinth.ts, instance.ts, sync.ts, schematic.ts
├── security/     # path-guard.ts, archive-limits.ts, url-allowlist.ts, sanitize.ts
├── adapters/     # capabilities.ts, directory-adapter.ts, zip-adapter.ts, mrpack-adapter.ts,
│                 # opfs-store.ts (CAS / ステージング / ZIP 書出), source-registry.ts
│                 # ※ zip-adapter.ts / mrpack-adapter.ts は Worker 内から呼ばれるクライアントのみを含む
├── vfs/          # vfs-engine.ts, diff.ts (SyncPlan 算出), vfs-commands.ts, event-log.ts
├── core/         # modrinth-client.ts, compat-rules.ts (+ compat-rules.json), dependency-solver.ts,
│                 # update-engine.ts, sync-transaction.ts, instance-manager.ts,
│                 # conflict-diagnostics.ts, env-detector.ts, instance-root-resolver.ts,
│                 # solver.worker.ts（層 2 の実行環境。DependencySolver をメインスレッド外で実行。§8.6）
├── parsers/      # jar-metadata-parser.ts（fabric.mod.json / quilt.mod.json / mods.toml / MANIFEST.MF / mcmod.info）,
│                 # mca/（mca-json を閉じ込めた読み取り専用アダプター、旧チャンク形式の正規化、外部 .mcc 処理。§17）,
│                 # archive-reader.ts（zip.js ラップの読み取りポート。§4.2）, semver-range.ts（SemVer 範囲: Fabric / Quilt。§8.6-3）,
│                 # maven-range.ts（Maven 範囲: Forge / NeoForge。§8.6-3）, pack-meta-parser.ts, nbt-parser.ts, schematic-parser.ts,
│                 # mojo-instance.ts（mojo_instance.json のパーサ。FR-33）
├── workers/      # hash.worker.ts, hash-worker.client.ts,
│                 # mca-read.worker.ts（MCA/NBT 解析、遅延読込。§17）, world-map-mesh.worker.ts（§17）,
│                 # world-build.worker.ts（セーブコピーのブラシ編集と書き込み。§18.2）,
│                 # zip-read.worker.ts (中央ディレクトリ解析・展開・ハッシュ),
│                 # zip-write.worker.ts
├── storage/      # indexeddb.ts, migrations/, locks.ts
├── store/        # useInstanceStore.ts, useVfsStore.ts, useModrinthStore.ts, useUiStore.ts
├── features/     # importer, content-manager, dependency-modal, migration-wizard,
│                 # explorer, sync-backup, editors, viewers (M6: schematic3d/, world-map/),
│                 # (M7: saves/, world-builder/, pack-builder/, instance-register/)
└── scripts/      # CI 用チェック（check-literal-imports.ts は未実装。実装時に `bun run` で実行）
```

- **ZIP の読み込み（中央ディレクトリ解析・エントリ走査・メタデータ展開・ハッシュ計算）は `zip-read.worker.ts` 内で実行する**（NFR-P2: メインスレッドで 50 ms 超の Long Task を発生させない）。メインスレッドは進捗表示と結果の受け渡しだけを行う。`ReadableStream` の Worker 転送が使えない環境では、`arrayBuffer` 経由のフォールバック（メモリバジェット §6.3 の制約つき）に切り替える。
- フォルダ（FSA）の読み取りはエントリ単位が軽くメインスレッドでも成立するが、ハッシュ計算は常に `hash.worker.ts` に委譲する。

<a id="section-4"></a>
## 4. データモデル・共通コマンド

<a id="section-4-1"></a>
### 4.1 設計原則

1. VFS は **Base**（読み込み時点のスナップショット）と **可変の Overlay**（変更集合）で構成する。Base は**既存ノードの変更・削除が禁止の追記専用**とする。遅延ロードで後から到達したサブツリーは `LOAD_SUBTREE`（§4.4）として Base へ追記し、「読み込み時点の不変スナップショット」という性質を保つ。「不変」は**1 つのスナップショット内**での話であり、§9.1 フェーズ 5 の commit 完了時には **Base を実ディスクの新スナップショットへ再定義（rebase）**する（Overlay クリア、再定義自体を `REBASE` としてシステムコマンド一覧（§4.4）に記録する）。**old→new の NodeId 継承規則（これが rebase の唯一の規定であり、§4.4・§9.1 フェーズ 5 もこれに従う）:** (1) **トランザクションが操作したノードは、SyncPlan とジャーナルに記録された対応をそのまま引き継ぐ（`UPDATE_CONTENT` は同一 NodeId が仕様、§4.4）。内容照合は行わない — 自分のコミットの対応は計画から既知であり、更新は内容もパスも変わるため**。(2) トランザクションが触れていないノードは**内容 CAS で照合**し、同一パスで一致なら継承する。(3) 同一パスで内容 CAS が不一致なら継承しない（外部変更。§9.1 フェーズ 3 の対象）。(4) パスが異なるが内容 CAS が old 側に一意一致（外部の rename / move）なら継承し、複数の old が一致して一意に決まらない場合は継承しない。**内容照合（差分マッチ）は外部変更の検出にのみ使う**（この順序が崩れると、自分の更新で NodeId が変わり `pinned`・`MARK_SATISFIED`・逆コマンドが失われるため）。
2. ノードは安定した `NodeId`（ULID）で同一性を持つ。リネーム・無効化・更新で `NodeId` は変わらない。
3. 内容は `ContentRef`（参照）で表し、バイト列そのものは保持しない。
4. 同期差分は Base と Overlay の比較から**導出**する。単一の `dirtyState` フラグは持たない。

<a id="section-4-2"></a>
### 4.2 型定義

```ts
export type ContentCategory = 'mods' | 'resourcepacks' | 'shaderpacks' | 'datapacks';
export type OverrideScope = 'overrides' | 'client-overrides' | 'server-overrides';
/** scope を持たない通常のインポート（フォルダ / ZIP）。index キーを (scope, path) にするための第 4 の値 */
export type VfsScope = OverrideScope | 'plain';
export type NodeId = string; // ULID。作成時に一度だけ採番し、リネームしても不変

/** 内容の所在。層 3 は解釈せず SourceRegistry へ委譲する */
export type ContentRef =
  | { kind: 'source'; sourceId: string; locator: string }          // 読み込み元（フォルダ/ZIP/mrpack）内の位置
  | { kind: 'cas'; sha512: string; size: number }                  // OPFS の内容アドレス指定ストア（編集結果・新規作成・commit 後の原本昇格）。キーは識別用と同一の SHA-512
  | { kind: 'remote'; url: string; sha512: string; size: number }  // 未取得のダウンロード予定
  | { kind: 'empty' };

export interface FileFingerprint {
  size: number;
  lastModified?: number;   // フォルダ由来のみ
  crc32?: number;          // ZIP エントリ由来のみ
  sha512?: string;
  sha1?: string;           // 要求時のみ算出
}

export interface BaseNode {          // 追記専用（既存ノードは不変）
  id: NodeId;
  path: string;                      // PathGuard 正規化済みの相対パス
  kind: 'file' | 'directory';
  scope: VfsScope;                   // mrpack の overrides 区分。通常インポートは 'plain'
  content?: ContentRef;
  fingerprint?: FileFingerprint;
}

export interface OverlayEntry {      // 可変（変更点のみ）
  id: NodeId;
  kind: 'file' | 'directory';        // ノードの種別（BaseNode.kind と同じ列挙。新規ノードの index 登録に必須）
  scope: VfsScope;                   // 新規ノードのスコープ（index キー (scope, path) に必須）
  diskName?: string;                 // ディスク上の実名（NFD で path と異なる場合のみ）。書込・削除はこの実名を使う
  isNew: boolean;                    // Base に存在しない
  path: string | null;               // null = 削除。表示・比較・index は NFC 正規化済みを正とする
  content?: ContentRef;              // 内容を変更したときのみ
}

export type EnvSupport = 'required' | 'optional' | 'unsupported';

export interface NodeMeta {
  modrinth?: ModrinthBinding;
  unknownState?: 'pending' | 'keep' | 'delete';
  mrpack?: { env?: { client?: EnvSupport; server?: EnvSupport }; downloads: string[] };
  modIds?: string[];                 // JarMetadataParser の結果（provides・JiJ を含む）
}

/** index の比較キー。(scope, path) の組。scope なしのパス比較は衝突する（overrides 3 種の同名ファイル） */
export type ScopePathKey = string; // `${scope} ${path}`（scope ∈ VfsScope, path は NFC 正規化済み）

export function scopePathKey(scope: VfsScope, path: string): ScopePathKey {
  return `${scope} ${path}`;
}

export interface VfsState {
  base: ReadonlyMap<NodeId, BaseNode>;
  overlay: Map<NodeId, OverlayEntry>;
  meta: Map<NodeId, NodeMeta>;
  index: Map<ScopePathKey, NodeId>;   // (scope, path) → NodeId。NFC のみで正規化し、大文字小文字は区別する（§5.3 R7 の畳み込みとは独立したキー。OS の大文字小文字不視に起因する別問題は VFS の判定層で扱う）
}

/** parsers のアーカイブ読み取りポート（parsers からの zip.js アクセスはこの型に限る。層 2 から使い、zip.js 本体はこの型の実装内でのみ参照する。§3.1 AR-2）。JAR（`.jar`）も ZIP としてこの経路で読む */
export interface ArchiveReader {
  entries(): Promise<ReadonlyArray<{ path: string; size: number; compressedSize: number }>>;
  read(path: string): Promise<Uint8Array>;
}
```

- `isDisabledMod` は保存せず、ファイル名の `.jar.disabled` 接尾辞から**導出**する。

**クライアントビューの解決規則（`.mrpack` の3スコープ）**

| 操作 | 規則 |
| :-- | :-- |
| 表示（既定の client ビュー） | 同一 `path` について `client-overrides` → `overrides` の順に最初にヒットしたノードを表示する。`server-overrides` は別セクションに表示する |
| 編集（client ビュー） | 解決先の最上位ノードの `content` を差し替える（`EDIT_FILE`）。下位スコープには影響しない |
| 削除（client ビュー） | 解決先の最上位ノードのみを削除する（`DELETE`）。下位スコープのノードが顔を出す場合はトーストで「下のスコープに同名ファイルが残っています」と通知する |
| 再出力 | 3 スコープすべてを `(scope, path)` のまま保持する（ラウンドトリップ保証、§7.2） |

<a id="section-4-3"></a>
### 4.3 同期差分（`SyncPlan`）の導出

| 条件 | 操作 |
| :-- | :-- |
| Overlay の `path` が `null` | `delete` |
| `isNew` が真 | `create` |
| `path` が Base と異なる | `rename`（内容も変更されていれば続けて `update`） |
| `content` のみ変更 | `update` |

正規化・実行順序の規則:

1. 同一パスへの `delete(X)` と `create(Y)` は `replace`（= `update`）に統合する。
2. rename の入れ替え（A↔B）・連鎖（A→B, B→C）・循環は、依存グラフをトポロジカル順に並べ、循環は一時名（`.mvault/tx/<txId>/tmp/`）経由で解く。
3. **同一バッチ内で `rename(A→B)` と `create(A)` が競合する場合、必ず `rename(A→B)` を先に実行してから `create(A)` を行う**（トポロジカル順でこの依存を表す）。
4. 大文字小文字だけの rename は、**コピー方式を使う場合も含めて**一時名を経由する 2 段階 rename（旧名→一時名→新名）にする。大文字小文字を区別しないファイルシステム（NTFS、APFS）で、`getFileHandle('mod.jar', { create: true })` が既存の `Mod.jar` 自身を開いて上書き破壊するのを防ぐため（MUST）。
5. ファイルの rename は `FileSystemHandle.move()` が使える場合に使用する。**対応範囲:** Chrome / Edge はユーザー選択フォルダ内のファイル move を Chrome 111 以降でサポートするが、(a) ディレクトリの move は全ブラウザで未対応、(b) **`showDirectoryPicker` は Chromium 系にのみ存在するため（Firefox / Safari は picker を提供せず Mode A に到達しない。付録 B-F18）、Mode A は Chromium 系限定**であり、ユーザー選択フォルダの move が使えない経路は Mode A には存在しない。したがって **ディレクトリの rename は常にフォールバック**を使う。フォールバックは「一時名へコピー → サイズ検証 → 旧名削除 → 新名へコピー → 一時名削除」に限る（旧名への直接コピーで完了させない。MUST）。
6. ディレクトリのリネームは「新ディレクトリ作成 → 子の移動 → 空の旧ディレクトリ削除」に展開する（ディレクトリ move のアトミック性を前提にしない）。

<a id="section-4-4"></a>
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
| `LOAD_SUBTREE` | 遅延ロードしたサブツリーの Base 追記（システムイベント） | Undo 対象外（表示の復元は `UNLOAD_SUBTREE`。Base 自体は保持） |
| `RESTORE` | `DELETE` / `MOVE` の退避元（T1 の退避: L1 / `orig/`・`retired/`）からの復元 | 対応する `DELETE` / 逆 `MOVE` |
| `UNLOAD_SUBTREE` | 遅延ロード済みサブツリーの表示解除（Base は保持、§4.1） | `LOAD_SUBTREE`（再表示） |
| `REBASE` | Base の再定義（commit 完了時。Overlay クリアと NodeId 継承、§4.1） | Undo 対象外（時点固定の再定義のため） |
| `APPLY_BATCH` | 複数コマンドの原子的グループ（Undo も 1 単位） | 逆コマンド列の逆順 |

- 実行は「検証（PathGuard・逆依存・衝突）→ Overlay 更新 → EventLog 追記」を **1 トランザクション**で行う。UI からの VFS 直接変更は lint で禁止する（AR-4）。
- **パスの実体化:** 書込・削除で実ファイル名を指定する際は、NFC 正規化済み `path` を基準とし、ディスク上の実名が NFD で異なる場合は `OverlayEntry.diskName`（実名）を使って操作する（macOS の NFD 名のファイルを別名として扱わない）。
- **Undo の実体:** 各イベントに逆コマンドを保存する。ファイル本体は `ContentRef` で参照されるだけなので、Undo のための追加コピーは原則不要である。ただし `kind: 'source'` の実体はユーザーのファイルシステムにあり、フォルダ直接同期の成功とともに消滅しうる。このため **§9.1 フェーズ 4 で復元元を確保し（L1 が当該パスの直前世代を保持する場合は L1、そうでない場合は `orig/`）、フェーズ 6 の完了時にその内容を CAS へ登録して該当ノードの `ContentRef` を `cas` に差し替える**（復元元 → cas 昇格）。これにより同期後も Undo が成立する。
- CAS の blob は参照カウントで管理し、履歴（EventLog 保持分）から外れたら GC する。**容量上限は 5 GiB とし、超過時は最も参照日時が古いものから順に削除する。世代管理（§11.3）の有効期間内の世代が参照する blob は GC 対象外（世代の復元が壊れないようにする）。上限到達の前に警告を出す。GC は書き込みの合間のアイドル時に実行し、進行中はバックグラウンド処理として UI に表示する。** **CAS のキーは識別用と同一の SHA-512**（§7.3）とし、追加のハッシュ計算はしない（WebCrypto の `digest` はストリーミングできず二重計算になるため、hash-wasm の既存計算結果を再利用する。NFR-P2 に追加コストは発生しない）。
- EventLog は IndexedDB へ追記する（`instanceId, seq, ts, command, inverse`）。保持上限は 5,000 件または 30 日で、超過分は古い順に**ロールアップ**する。**ロールアップの定義:** 対象イベントを削除する前に、L1 マニフェスト（§11.3）へ「履歴サマリ」（期間・件数・対象インスタンス・参照する世代 ID）として集約し、復元経路（§11.4）の起点を残す操作。保存先は Mode A では T1 の `.mvault/backup/manifest.json`、**Mode B では OPFS の `mvault-backup/manifest.json`**（Mode B は元データ不変のため復旧要件を持たず、履歴はベストエフォート。§2.5・§11.3）とする。
- Base は追記専用である（§4.1）。Mode A でディスク側が外部から変更された場合は §9.1 フェーズ 3 で検出し、**Base を再定義（rebase: 実ディスクの新スナップショットを Base とし、Overlay をクリアして NodeId を §4.1 の規則（操作済みは SyncPlan の対応を引き継ぎ、未操作は内容 CAS で照合）で old→new 継承）するか**、操作を中止する。

<a id="section-4-5"></a>
### 4.5 Modrinth・環境の型

```ts
export interface Dependency {
  projectId: string | null;
  versionId: string | null;   // Modrinth の dependencies にはバージョン範囲が無く、null が多い（§8.6）
  fileName: string | null;
  type: 'required' | 'optional' | 'incompatible' | 'embedded';
}

/** Modrinth の Version.files[] の1要素 */
export interface ModrinthVersionFile {
  filename: string;
  url: string;
  sha1: string;
  sha512: string;
  size: number;
  primary: boolean;           // true は最大1件。無ければ selectPrimaryFile のフィルタ後の先頭（usable[0]）が primary とみなす
  fileType: 'required-resource-pack' | 'optional-resource-pack' | 'sources-jar'
    | 'dev-jar' | 'javadoc-jar' | 'signature' | 'unknown' | null;
}

export interface ModrinthBinding {
  projectId: string;
  versionId: string;
  fileSha512: string;
  title: string;
  slug: string;
  iconUrl?: string;
  clientSide?: EnvSupport;           // API の `client_side`。フォルダ／ZIP 由来で不明なら undefined（推定しない）
  serverSide?: EnvSupport;           // API の `server_side`。同上
  projectType: 'mod' | 'resourcepack' | 'shader' | 'modpack' | 'other';
  category: ContentCategory;         // §7.4 の分類結果
  loaders: string[];
  gameVersions: string[];
  versionType: 'release' | 'beta' | 'alpha';
  datePublished: string;             // ダウングレード判定に使用
  dependencies: Dependency[];
  pinned: boolean;                   // true なら自動更新・移行の対象外
}

/** ファイル採用規則（selectPrimaryFile）。更新・追加・依存解決・再出力で共用する。
 *  戻り値は `ModrinthVersionFile | undefined`。**usable が空（全ファイルが除外対象・空配列を含む）なら undefined を返す**
 *  （§8.4-3 の MUST と §8.6-2 の「undefined は候補から落とす」を成立させる）。 */
export function selectPrimaryFile(files: ModrinthVersionFile[]): ModrinthVersionFile | undefined {
  const usable = files.filter(
    (f) => f.fileType === null || f.fileType === 'required-resource-pack' || f.fileType === 'optional-resource-pack',
  ); // sources-jar / dev-jar / javadoc-jar / signature は採用しない
  const primary = usable.find((f) => f.primary);
  return primary ?? usable[0];  // primary 無しは usable の先頭（Modrinth の規定）。usable が空なら undefined（files[0] へはフォールバックしない）
}

export interface TargetEnvironment {
  mcVersion: string | null;
  loader: 'fabric' | 'neoforge' | 'forge' | 'quilt' | null;
  loaderVersion: string | null;
  allowQuiltFabricFallback: boolean;
  allowedChannels: Array<'release' | 'beta' | 'alpha'>;
  provenance: 'user' | 'manifest' | 'launcher-meta' | 'log' | 'inferred';
}

/** MojoLauncher のインスタンスメタ（`instance/mojo_instance.json`）。ランチャー固有の情報は参考として保持する */
export interface MojoInstanceMeta {
  argsMode: number;                 // 起動引数モード
  renderer: string;                 // 例: 'opengles3_ltw'
  selectedRuntime: string;          // 例: 'Internal-25'
  sharedData: boolean;              // 共有データ使用の有無
  icon: string;                     // 例: 'fabric'
  name: string;                     // インスタンス名
  versionId: string;                // 例: 'fabric-loader-0.19.5-1.21.11'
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
  mojoMeta?: MojoInstanceMeta;       // FR-33。mojo_instance.json 由来のランチャーメタ（任意）
}
```

<a id="section-4-6"></a>
### 4.6 永続化・DB 移行・複数タブ

IndexedDB（DB 名 `mvault`）のストア:

| ストア | キー | 内容 | 保持方針 |
| :-- | :-- | :-- | :-- |
| `instances` | `id` | `InstanceWorkspace` | 永続 |
| `handles` | `key` | FSA ハンドル | 永続 |
| `events` | `[instanceId, seq]` | EventLog | §4.4 |
| `hashCache` | `[scopeKey, path, size, mtimeOrCrc]` | SHA-512 | LRU 50,000 件 |
| `mrCache` | リクエスト署名 | Modrinth 応答 | **版メタは TTL 24 時間**（Modrinth は版の編集・取り下げが可能で不変ではない。404 で取り下げを検知した当該 `version_id` は即時無効化し、UI に「取り下げ済み」と表示）。プロジェクトのメタは 24 時間、最新版の問合せは 10 分 |
| `modIdMap` | `projectId` | `modId[]`（§8.7 で学習） | 永続 |
| `settings` | `key` | 設定 | 永続 |

- **ハッシュキャッシュはヒント**である。ユーザーの「再ハッシュ」操作で無効化できる。`size` と `lastModified` が一致して内容だけが異なる衝突に依存しないよう、同期の書込前検証（§9.1）は更新対象ファイルの実 `size` / `lastModified` を必ず再取得する。
- **マイグレーション:** `onupgradeneeded` で連番の移行関数（冪等）を順に適用する。失敗時は DB を書込禁止の読み取り専用モードで開き、設定とインスタンスメタの JSON エクスポートを促す。新しいスキーマの DB を古いアプリが開いた場合は起動を拒否する。
- **複数タブの排他:** `navigator.locks.request('mvault:instance:<id>', { ifAvailable: true })` で排他ロックを取得したタブだけが書込可能。取得できないタブは閲覧専用で開く（「他のタブで開いています」を表示）。`webLocks` が偽の環境では IndexedDB のリース（10 秒ごとに更新、30 秒で失効）で代替する。
- **インスタンスをまたぐ排他（レート制御含む）:** Modrinth API のレートリミットは **IP 単位**であり、別インスタンスを複数タブで同時に開くと 300 req/min を超える（§8.1）。このため**オリジン全体で共有するレート制御**を `BroadcastChannel`（`webLocks` があれば Web Locks の `mvault:ratelimit` キー）で実装し、タブ間でトークンバケットと回線状態を共有する（MUST）。
