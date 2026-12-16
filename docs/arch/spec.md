# Minecraft 管理Webツール 完全仕様書（MineVault v2.8）

> この文書は [受領原本](../upload/Minecraft%20管理Webツール%20完全仕様%20v2.8.md) を基に、リポジトリの文書配置・規約に合わせて編集したものです。主な変更は文書の保存先と仕様 lint の実行形式です。製品のユニット／統合テストには原本どおり Vitest を採用し、M0 / M1 で導入・互換性を検証します。なお、リポジトリ自体のテンプレート検証は既存どおり `bun test` を使います。

- **文書ステータス:** **Draft for M0a**（先行ゲート M0a（§13.1）の通過が実装着手の条件）。v2.7 からの改訂内容は改訂履歴と対応表（別ファイル。このリポジトリには未同梱）を参照。事実主張の出典は付録 B を参照。
- **対象ゲーム:** Minecraft: Java Edition（対応範囲: 1.13 〜 26.x。§1.3、§7.5）
- **利用形態:** 完全クライアントサイド SPA / PWA（自前バックエンドなし）
- **表記:** 「MineVault」は本プロジェクトのコード名であり、略語としての展開形は定めない。
- **前版:** v2.7。改訂履歴は改訂履歴と対応表（別ファイル。このリポジトリには未同梱）。

## 0. 文書の位置づけ

### 0.1 記法

- 要件IDは `FR-`（機能）/ `NFR-`（非機能）/ `SEC-`（セキュリティ）。優先度は **P0＝MVP必須、P1＝v1.0必須、P2＝任意**。
- 全要件 ID と優先度の**正**は次の3か所（この3表だけが登録先である）。本文は節見出しで ID を参照する。
  1. `FR-`：§1.3 のスコープ表（ID 列）
  2. `SEC-`：§5 冒頭の登録行（すべて P0）
  3. `NFR-`：§6.2 の目標値表（優先度列）
  付録 A のトレーサビリティ表は、この3表と §5 の節見出しから再構成した**ビュー**であり、独立した登録先ではない（§14.4-1 の lint が三者の整合を強制する）。
- MUST / SHOULD / MAY は RFC 2119 に従う。「等」「など」は使わず、集合は閉じた列挙で示す。拡張点は「拡張点」と明記する。
- 上記の禁止の許容は、「冪等」という熟語と、禁止事項を記述する節（本節と §14.4-3）におけるルール本文の引用に限る。
- 数値目標（§6）は M0 で実測検証する。未達の場合は仕様を改訂し、版数を上げて改訂履歴（別ファイル）に残す。

> **改訂履歴と対応表:** レビュー対応表・改訂履歴は改訂履歴と対応表（別ファイル。このリポジトリには未同梱）に切り出している。本書は要件仕様に専念する。

## 1. プロダクト定義

### 1.1 コンセプトと対象ユーザー

**「Modrinth による自動アップデートと簡単追加（依存関係の自動解決）」を主軸**に、仮想ファイルシステム（VFS）を基盤として Minecraft インスタンスをブラウザ上で一元管理する。インストール不要・ランチャー非依存で、手元のフォルダ／ZIP／`.mrpack` をそのまま扱える。

- **主対象:** ランチャーを問わず、自分のインスタンスを更新・MC バージョン移行したい個人プレイヤー。
- **副対象:** パック作者、および手元のサーバー用パック（`.mrpack`・`mods/` の持ち出し）を管理する利用者（`.mrpack` の読み込み、編集、再出力）。**サーバーのデプロイ・起動・`world/` 直置きのサーバー形式は非目標（§1.3）であり、データパックの配置先は `saves/<world>/datapacks/` に限る（§12.3）。**

主要ユースケース:

- **UC-1** 既存の `mods/` を開く → 自動識別 → 依存解決つきで一括更新 → **反映（書込）まで完了する**。書込は M2 で FR-11a（簡易書込）、M3 で FR-11b（完全同期）を用いる。
- **UC-2** MC 1.20.1 → 1.21.1 の移行先を指定し、移行可否を一覧で**確認して提示する（M2 の範囲）**、確定すると**反映する（M3、FR-24）**。
- **UC-3** `.mrpack` を読み込む → Mod を追加 → `.mrpack` として再出力（**未取得の `remote` は範囲検証・modId 診断とも「検証不能 warning」（§8.6）として扱い、取得後は再診断する**）。
- **UC-4**（Mode B）スマホで ZIP を読み込む → 確認 → `.mrpack` / ZIP を出力。

### 1.2 位置づけと差別化

- ランチャー内蔵の管理機能（例: Modrinth App、Prism Launcher）は、アプリのインストールとランチャー固有のインスタンス形式を前提とする。packwiz は CLI 中心である。本ツールの価値は **「インストール不要・ランチャー非依存・手元のフォルダ／ZIP／`.mrpack` をそのまま扱える・Web 上で完結」** に絞る。
- ランチャー固有機能（起動、アカウント認証、Java 管理、Minecraft／ローダー本体のインストール）は持たない（§1.3 非目標）。
- 既存ツールとの機能比較は、実装着手前に M0 で一次情報から裏取りし `docs/research/POSITIONING_RESEARCH.md` に記録する（SHOULD）。本書では他製品の機能を断定しない。
- **差別化の成立自体も M0 の検証対象とする**（§13.1 M0）。UC-1／UC-2 で「ZIP を手で展開し直す運用」に対する優位を確認できなければ、スコープ縮小ライン（§15.2-9）を適用する。

### 1.3 スコープ

**v1.0 の対象（In）**

| FR-ID | 区分 | 機能 | 優先度 | 主な節 |
| :-- | :-- | :-- | :-- | :-- |
| FR-01 | 主役 | ZIP / `.mrpack` / フォルダ（Mode A は読み書き、Mode B は読み取り）の読み込み | P0 | §7.1, §7.2 |
| FR-02 | 主役 | SHA-512 による Modrinth 一括識別、識別率の表示 | P0 | §7.3, §7.4 |
| FR-03 | 主役 | 環境（MC バージョン・ローダー）の推定 | P0 | §7.6 |
| FR-04 | 主役 | 更新チェック、一括更新 | P0 | §8.4 |
| FR-05 | 主役 | MC バージョン／ローダー移行の**確認・提示**（仮想移行のプレビューと可否一覧。M2 の範囲はこれまで） | P0 | §8.4 |
| FR-06 | 主役 | 検索・URL・D&D 追加、再帰的依存解決 | P0 | §8.5, §8.6 |
| FR-07 | 主役 | 常時競合診断（2 層） | P0 | §8.7 |
| FR-08 | 主役 | `.mrpack` / 通常 ZIP エクスポート | P0 | §9.2, §9.3 |
| FR-09 | 主役 | Unknown ファイルの整理（保持／削除） | P0 | §7.5 |
| FR-10 | 主役 | 手動取得リスト（外部ホストの `remote` ファイル） | P0 | §5.5, §9.3 |
| FR-11a | 統合 | 簡易書込（`mods/` 追加・上書き・削除を **1 コマンド列（`APPLY_BATCH`）＝1 トランザクション**で適用。フェーズ 1・3・4（L1 / `orig/` のファイル退避とジャーナル）・5・6 と write-ahead ジャーナルとクラッシュ復旧（§9.1）を使用。適用は全件成功か全件中止（部分適用禁止。**クラッシュから復旧までの部分状態と、その間の当該インスタンスへの適用拒否は §9.1**）。Mode A） | **P0** | §9.1 |
| FR-11b | 統合 | フォルダ直接同期（6 フェーズ、依存閉包単位の進捗、Mode A） | P1 | §9.1 |
| FR-12 | 統合 | 3 ペインエクスプローラー、`.jar.disabled` 切替 | P1 | §12.2 |
| FR-13 | 統合 | ワールド別データパック管理 | P1 | §12.3 |
| FR-14 | 統合 | コンフィグ／スクリプトエディタ、ログビューア | P1 | §12.4, §12.5 |
| FR-15 | 運用 | 複数インスタンス | P1 | §12.1 |
| FR-16 | 運用 | 操作履歴・Undo（基盤の EventLog＋逆コマンドは **M1 から有効**。履歴 UI・Redo は M5） | P1 | §4.4, §11.1 |
| FR-17 | 運用 | L1 最小バックアップ（直前世代 1 件＋マニフェスト）と最小復元（単一ファイル復元・直前世代の復元）。**M2 から必須** | **P0** | §11.3, §11.4 |
| FR-18 | 運用 | PWA | P1 | §12.6 |
| FR-19 | 運用 | Mode B の状態エクスポート（`.mvault-session.json`） | P1 | §2.5, §11.2 |
| FR-20 | 拡張 | スクリーンショットギャラリー | P2 | §12.7（M6） |
| FR-21 | 拡張 | NBT ビューア | P2 | §12.7（M6） |
| FR-22 | 拡張 | Schematic 3D ビューア（読み込み: `.litematic` / `.schem` / `.schematic` / `.nbt`。素材リスト・3D プレビュー・コンテナ分析・ステップ表示・レッドストーン比率・置換と生成） | P2 | §12.7（M6）、§10.4 |
| FR-23 | 運用 | 世代管理（日次・週次・手動世代、容量上限、世代一括復元。FR-17 の拡張） | P1 | §11.3, §11.4 |
| FR-24 | 主役 | MC バージョン／ローダー移行の**確定適用**（`CHANGE_TARGET_ENV` ＋ `APPLY_BATCH`。FR-17 の L1 バックアップと §11.4 の最小復元を必須とする。M3） | P1 | §8.4, §11.3 |

**対応 MC バージョン範囲:** 1.13 〜 26.x。`mcmod.info` 形式（1.12.2 以前）の Mod はメタデータ解析の対象外とし、該当インスタンスを開いた場合は §7.5 の制限を表示する。

**非目標（Out of scope）:** ランチャー機能（起動・認証・Java 管理）／Minecraft 本体・ローダーのインストール／Modrinth 以外からの自動ダウンロード（配布元の例: CurseForge、GitHub Releases）／サーバープロセス管理／Mod の改変・再パッケージ／ワールドデータの編集（ワールドセーブ本体の `level.dat`・領域ファイル。Schematic ファイルの編集は FR-22、`servers.dat` の限定編集は FR-21）／クラウド同期・複数ユーザー共有／ネイティブアプリ／サーバー形式ディレクトリ（`world/` 直置き）の専用サポート。

> 注: 上記「非目標」中の「Modrinth 以外からの自動ダウンロード」は、**Modrinth CDN 以外の全自動ダウンロード元**を指す（自動化の対象は Modrinth CDN のみ。§5.5）。

### 1.4 Modrinth 外ファイル（Unknown）の方針

- 本ツールの自動化範囲は **Modrinth に登録済みのファイルのみ**。CurseForge 専用配布の Mod は Unknown になり、更新・移行の対象外となる。この制約を利用者に隠さない。
- ヘッダに**識別率**（識別済み ÷ 対象ファイル数）を常時表示し、70% 未満では「Modrinth 未掲載のファイルが多く、自動更新の対象は識別済みのみです」というバナーを出す。
- Unknown は**自動で削除・変更しない**（MUST NOT）。保持／削除はユーザーが明示的に選ぶ。
- CurseForge 形式のパック（ZIP 直下の `manifest.json` の `manifestType` が `minecraftModpack`）を検出した場合、projectID / fileID を**参考情報として表示のみ**行い、ダウンロードはしない（API キー要件と配布制限のため）。

### 1.5 リリース区分

| リリース | 含むマイルストーン | 到達点 |
| :-- | :-- | :-- |
| **MVP（v0.5）** | M0〜M2 | ZIP / `.mrpack` / フォルダ（読み込み）→ ハッシュ照合 → 更新（依存解決つき）→ 追加 → **反映（FR-11a 簡易書込とクラッシュ復旧（§9.1）。L1 復元（FR-17）と同時に出荷、§13.1 M2）** → `.mrpack` / ZIP 出力 |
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
  opfsSyncAccessMaxHandles: number; // 同時開き可能数の実測値（既定の試行上限 64。Safari の約 252 件の上限は付録 B-F19）
  webLocks: boolean;          // 'locks' in navigator
  storagePersist: boolean;    // typeof navigator.storage?.persist === 'function'
  saveFilePicker: boolean;    // typeof showSaveFilePicker === 'function'
  webgl2: boolean;
}
```

- **起動必須能力:** IndexedDB、Web Worker、WebAssembly、`fetch` のストリーム。欠ける場合は起動せず、理由を表示する。
- **Mode A（`fsaReadWrite` が真）:** フォルダの読み書きと直接同期が可能。**Mode B（それ以外）:** 読み取り専用。同期 UI は非表示とし、`.mrpack` / ZIP 出力へ誘導する。個々の機能の可否は各フラグで個別に判定する。
- `opfsSyncAccess` のプローブは「1 件成功」だけでなく、`opfsSyncAccessMaxHandles` まで連続オープンして上限を実測する（§9.2 の Worker 書出が同時オープンに依存するため）。

### 2.2 サポート階層

| 階層 | 対象 | 保証 |
| :-- | :-- | :-- |
| Tier 1 | Chromium 系デスクトップの Mode A。Chrome・Edge・Firefox・Safari の現行安定版での ZIP / `.mrpack` 経路 | 受け入れ試験の対象 |
| Tier 2 | Chromium 系 Android の Mode B（ZIP / `.mrpack` 入出力） | 不具合は修正対象 |
| Tier 3 | Mode B のフォルダ入力（`webkitdirectory`。iOS を含む）。Chromium 系 Android の Mode A | ベストエフォート（挙動はブラウザ依存） |

- サポート階層は**保証レベルの記録**であり、実行時の分岐は §2.1 の機能検出のみで行う。
- **Mode A の実行は Chromium 系に限られる:** `showDirectoryPicker` を提供するのは Chromium 系のみで、Firefox / Safari は picker が存在しない（付録 B-F18）。Firefox / Safari の Tier 1 は ZIP / `.mrpack` 経路（Mode B）を指す。
- Android は `Android/data/...` が OS 制限で選択できないこと（§2.3）、Java インスタンスを Android 端末内で保持するユーザー層が限定的なことから、**主対象を Mode B とする**。起動時は Mode A が使える場合も Mode B の利用を既定で案内する。
- 具体的なバージョン番号は陳腐化するため本書に固定せず、`docs/arch/compat-matrix.md` を M0 で作成し、CI と実機で更新する。

### 2.3 Mode A 実行時の規定

- フォルダハンドルは IndexedDB に保存する。再接続時は `queryPermission({ mode: 'readwrite' })` で確認し、`prompt` の場合は**ユーザー操作（クリック）の中で** `requestPermission` を呼ぶ。起動時の自動要求はしない。
- ブラウザ／OS が選択を拒否する場合（`SecurityError` / `AbortError`。Android の `Android/data/...`）は、クラッシュさせず「OSのセキュリティ制限により選択できないフォルダです。共有ストレージ側の作業用フォルダを選択するか、ZIP インポートをご利用ください」を表示する。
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

- T2 / T3 は**ブラウザの保存領域にあり、ブラウザの都合で消え得る**（ユーザーによるサイトデータの消去、保存領域の解放。例として一次資料: WebKit の ITP は first-party インタラクションなしで **7 日**（Safari の利用日数ベース）に script-writable storage（IndexedDB・LocalStorage・Media keys・Session Storage・Service Worker 登録＋キャッシュ）を全削除する。**OPFS は同発表の列挙に明記されていないが、同様に消され得る前提で扱い、§15.2-3 で実機確認する**。ホーム画面に追加した Web アプリはこの対象外と明言されている）。**Mode A の書込先ブラウザは Chromium 系（§2.2）だが、登録・設定・キャッシュはどのブラウザでも消え得る**ため、復旧に必須の情報を T2 / T3 のみに置いてはならない（MUST NOT）。
- **IndexedDB（T3）が消された場合でも復旧できる:** T1 のジャーナル（`journal.json`）は残るため、§9.1 の復旧（T1 単独の検証と実行ガード）で PathGuard 再検証とユーザー確認を経て**復旧できる**。復旧の根拠は常に T1 にあり、IndexedDB の有無で復旧可否は変わらない（MUST）。インスタンス登録の有無は確認 UI の強度（§9.1）にのみ用いる。
- **Undo 用の原本複製は CAS（T2）にあるため、OPFS が消された Undo は不能**となる。Mode A では L1 バックアップ（§11.3、T1）が最後の復元経路であり、Mode B では履歴・Undo はベストエフォートに限る（§11.1・§11.2）。この非対称を設定画面と履歴パネルに明示する（MUST）。
- 初回起動時に `navigator.storage.persist()` を要求し、結果（永続化の可否）を設定画面に表示する。
- **Mode B は元データを変更しないため、復旧問題が生じない。** 履歴・Undo は「セッション復元用のベストエフォート」と UI に明記し、`.mvault-session.json`（状態のエクスポート。FR-19）で退避できるようにする。
## 3. アーキテクチャ

### 3.1 4 層構造と依存規則

```text
[1] UI           src/app, src/features, src/store   → core と vfs の公開 API のみ参照
[2] Application  src/core, src/parsers              → vfs, storage のみ参照（UI 参照禁止）
[3] VFS/Storage  src/vfs, src/storage, src/security → 抽象 I/O（ContentSource）のみ参照
[4] Adapters     src/adapters, src/workers          → 抽象 I/O を実装（FSA・OPFS・hash-wasm はここだけ。zip.js は本層の Worker と parsers の `ArchiveReader`（§4.2）でのみ使用）
```

- **AR-1** 依存は上位から下位への単方向。循環は禁止。
- **AR-2** 層 3 は `FileSystem*Handle`、hash-wasm を import しない。**zip.js は parsers のアーカイブ読み取り（`ArchiveReader`、§4.2）のために層 2 から import を許可する — アーカイブを安全な値へ変換する責務のため。書き出し（`ZipWriter`）は `zip-write.worker`（層 4）に限る。** 内容の実体解決は、層 4 が登録する `SourceRegistry`（`sourceId` → `ContentSource`）へ委譲する。**書込側も同じ抽象に含める:** 層 3 は `ContentSource`（読）と `ContentSink`（書: `write` / `rename` / `delete` の**ポート**）のみを知り、実装（FSA・OPFS・zip writer）は層 4 が `SourceRegistry` へ登録する。層 2 の `SyncTransaction` はこのポート経由で書き、AR-2・AR-3 を破らない。
- **AR-3** UI は `adapters/` を直接 import しない。（例外: `src/app/` のコンポジションルートのみがアダプタを生成・登録できる。機能コードからの import は禁止のまま）
- **AR-4** すべての状態変更は `VfsCommandBus` 経由で行う（M1 から有効。§4.4）。
- **AR-5** `eval`、`new Function`、**引数がリテラル文字列でない動的 `import()`**（例: `import(変数)`）、`dangerouslySetInnerHTML` は禁止。`React.lazy(() => import('./literal.js'))` のように**引数がリテラルの遅延チャンク**は NFR-P7 のために必須であり許可する。検査は **Biome**（`security/noGlobalEval` が `eval`、`lint/nursery/noImpliedEval` が `new Function` と文字列引数の動的評価、`security/noDangerouslySetInnerHtml`）＋ CI の追加 AST チェック（`scripts/check-literal-imports.ts` を `bun run` で実行し、動的 import の引数がリテラル文字列であることと `new Function` の不在を確認。nursery ルールは不安定のため CI でも併せて検査する）で行う（MUST）。
- AR-1〜AR-3 は `dependency-cruiser` を CI に組み込み、違反でビルドを失敗させる（MUST）。
- **ID の取り扱い:** 本節の規則 ID は **AR-** を用いる。PathGuard 規則 ID（§5.3、**R1〜R12**）とは別体系であり、本文中の「（R?）」参照はすべて §5.3 を指す。脅威 ID は §5.1 の **T1〜T7**。

### 3.2 技術スタック（確定）

| 領域 | 採用 | 備考 |
| :-- | :-- | :-- |
| UI | React + TypeScript（strict）+ Tailwind CSS + Material Design 3 Expressive（§16。デザイントークンとコンポーネントは自前実装） | §16 |
| ビルド / 開発サーバー | **Vite 8**（Rolldown 統一バンドル、Bun と併用） | コード分割・PWA・遅延チャンクの実績を維持（NFR-P7）。`vite-plugin-pwa` を含む主要プラグインは Vite 8 で動作するが、互換性は M0 で確認する（付録 B-F17） |
| ツールチェーン | **Bun**（パッケージ管理 `bun install`／`bun.lock`、スクリプト実行）＋ **Biome**（lint・format・import 整理。AR-5 の検査を含む） | npm / ESLint / Prettier は使用しない |
| 状態 | Zustand | UI 状態のみ。ドメイン状態の正は VFS と EventLog |
| ZIP | `@zip.js/zip.js` | ストリーム入力出力、カスタム Writer。読み込み・書き出しとも Worker 内で実行（§3.3） |
| ハッシュ | `hash-wasm` | **SHA-512 を既定**。SHA-1 は要求時のみ（§7.3） |
| パーサ | `smol-toml`、`json5`、`prismarine-nbt` |  |
| API 検証 | `valibot` | 外部レスポンスは境界でスキーマ検証 |
| Markdown 表示 | `react-markdown` + `rehype-sanitize` | 生 HTML は無効（§5.2） |
| エディタ | `@uiw/react-codemirror` | 遅延チャンク |
| ストレージ | `idb` + OPFS |  |
| PWA | `vite-plugin-pwa` |  |
| テスト | Vitest、fast-check、Playwright | §14 |
| 3D（M6 任意） | `Schem-at/schematic-renderer` | **AGPL-3.0**。§10.4 の方針に従う |

- ロックファイル（`bun.lock`）をコミットし、CI では **`bun ci`（= `bun install --frozen-lockfile`）** のみで導入する。依存のインストール時スクリプトは既定で実行せず、必要なものだけを `trustedDependencies` に許可リストとして明示する（`bun pm untrusted` で確認。§5.2）。新しすぎる依存は `bunfig.toml` の `[install]` セクションの `minimumReleaseAge = 1209600`（14 日）で遅延し、依存の自動更新 PR も「公開から 14 日未満のバージョン」を対象外とする。外部 CDN からのスクリプト読込は禁止し、全て自己配信する。

### 3.3 ディレクトリ構成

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
│                 # archive-reader.ts（zip.js ラップの読み取りポート。§4.2）, semver-range.ts（SemVer 範囲: Fabric / Quilt。§8.6-3）,
│                 # maven-range.ts（Maven 範囲: Forge / NeoForge。§8.6-3）, pack-meta-parser.ts, nbt-parser.ts, schematic-parser.ts
├── workers/      # hash.worker.ts, hash-worker.client.ts,
│                 # zip-read.worker.ts (中央ディレクトリ解析・展開・ハッシュ),
│                 # zip-write.worker.ts
├── storage/      # indexeddb.ts, migrations/, locks.ts
├── store/        # useInstanceStore.ts, useVfsStore.ts, useModrinthStore.ts, useUiStore.ts
├── features/     # importer, content-manager, dependency-modal, migration-wizard,
│                 # explorer, sync-backup, editors, viewers (M6)
└── scripts/      # CI 用チェック（check-literal-imports.ts。`bun run` で実行）
```

- **ZIP の読み込み（中央ディレクトリ解析・エントリ走査・メタデータ展開・ハッシュ計算）は `zip-read.worker.ts` 内で実行する**（NFR-P2: メインスレッドで 50 ms 超の Long Task を発生させない）。メインスレッドは進捗表示と結果の受け渡しだけを行う。`ReadableStream` の Worker 転送が使えない環境では、`arrayBuffer` 経由のフォールバック（メモリバジェット §6.3 の制約つき）に切り替える。
- フォルダ（FSA）の読み取りはエントリ単位が軽くメインスレッドでも成立するが、ハッシュ計算は常に `hash.worker.ts` に委譲する。

## 4. データモデル・共通コマンド

### 4.1 設計原則

1. VFS は **Base**（読み込み時点のスナップショット）と **可変の Overlay**（変更集合）で構成する。Base は**既存ノードの変更・削除が禁止の追記専用**とする。遅延ロードで後から到達したサブツリーは `LOAD_SUBTREE`（§4.4）として Base へ追記し、「読み込み時点の不変スナップショット」という性質を保つ。「不変」は**1 つのスナップショット内**での話であり、§9.1 フェーズ 5 の commit 完了時には **Base を実ディスクの新スナップショットへ再定義（rebase）**する（Overlay クリア、再定義自体を `REBASE` としてシステムコマンド一覧（§4.4）に記録する）。**old→new の NodeId 継承規則（これが rebase の唯一の規定であり、§4.4・§9.1 フェーズ 5 もこれに従う）:** (1) **トランザクションが操作したノードは、SyncPlan とジャーナルに記録された対応をそのまま引き継ぐ（`UPDATE_CONTENT` は同一 NodeId が仕様、§4.4）。内容照合は行わない — 自分のコミットの対応は計画から既知であり、更新は内容もパスも変わるため**。(2) トランザクションが触れていないノードは**内容 CAS で照合**し、同一パスで一致なら継承する。(3) 同一パスで内容 CAS が不一致なら継承しない（外部変更。§9.1 フェーズ 3 の対象）。(4) パスが異なるが内容 CAS が old 側に一意一致（外部の rename / move）なら継承し、複数の old が一致して一意に決まらない場合は継承しない。**内容照合（差分マッチ）は外部変更の検出にのみ使う**（この順序が崩れると、自分の更新で NodeId が変わり `pinned`・`MARK_SATISFIED`・逆コマンドが失われるため）。
2. ノードは安定した `NodeId`（ULID）で同一性を持つ。リネーム・無効化・更新で `NodeId` は変わらない。
3. 内容は `ContentRef`（参照）で表し、バイト列そのものは保持しない。
4. 同期差分は Base と Overlay の比較から**導出**する。単一の `dirtyState` フラグは持たない。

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
| `mrCache` | リクエスト署名 | Modrinth 応答 | **版メタは TTL 24 時間**（Modrinth は版の編集・取り下げが可能で不変ではない。404 で取り下げを検知した当該 `version_id` は即時無効化し、UI に「取り下げ済み」と表示）。プロジェクトのメタは 24 時間、最新版の問合せは 10 分 |
| `modIdMap` | `projectId` | `modId[]`（§8.7 で学習） | 永続 |
| `settings` | `key` | 設定 | 永続 |

- **ハッシュキャッシュはヒント**である。ユーザーの「再ハッシュ」操作で無効化できる。`size` と `lastModified` が一致して内容だけが異なる衝突に依存しないよう、同期の書込前検証（§9.1）は更新対象ファイルの実 `size` / `lastModified` を必ず再取得する。
- **マイグレーション:** `onupgradeneeded` で連番の移行関数（冪等）を順に適用する。失敗時は DB を書込禁止の読み取り専用モードで開き、設定とインスタンスメタの JSON エクスポートを促す。新しいスキーマの DB を古いアプリが開いた場合は起動を拒否する。
- **複数タブの排他:** `navigator.locks.request('mvault:instance:<id>', { ifAvailable: true })` で排他ロックを取得したタブだけが書込可能。取得できないタブは閲覧専用で開く（「他のタブで開いています」を表示）。`webLocks` が偽の環境では IndexedDB のリース（10 秒ごとに更新、30 秒で失効）で代替する。
- **インスタンスをまたぐ排他（レート制御含む）:** Modrinth API のレートリミットは **IP 単位**であり、別インスタンスを複数タブで同時に開くと 300 req/min を超える（§8.1）。このため**オリジン全体で共有するレート制御**を `BroadcastChannel`（`webLocks` があれば Web Locks の `mvault:ratelimit` キー）で実装し、タブ間でトークンバケットと回線状態を共有する（MUST）。
## 5. セキュリティ仕様

**本章の `SEC-` 要件はすべて P0（MVP 必須）である。**

- `SEC-WEB`（§5.2 Web アプリの防御）
- `SEC-PATH`（§5.3 PathGuard v2）
- `SEC-ARC`（§5.4 アーカイブ展開の上限）
- `SEC-DL`（§5.5 ダウンロード検証）
- `SEC-PRIV`（§5.6 プライバシー）

### 5.1 脅威モデル

取り込む全てのバイト列とメタデータ（ZIP・`.mrpack`・JAR・NBT・API 応答・ファイル名）は**非信頼**として扱う。最重要の資産は、書込権限つきのフォルダハンドルとインスタンスのファイルである。

| 脅威 | 想定される攻撃 | 対策 |
| :-- | :-- | :-- |
| T1 悪意あるアーカイブ・JAR | パストラバーサル、ZIP 爆弾、シンボリックリンク、予約名 | §5.3、§5.4 |
| T2 悪意あるテキスト | Mod 説明・changelog・ファイル名・NBT 文字列を使った XSS、偽装リンク、追跡画像 | §5.2 |
| T3 サプライチェーン | npm 依存や CDN の改ざん | §3.2、§5.2、§10.5 |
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

- `style-src 'unsafe-inline'` は CodeMirror や Material コンポーネントのランタイムスタイル注入のためで、スクリプトは strict のままとする。
- **Trusted Types（`require-trusted-types-for 'script'`）:** M1 から Report-Only で導入し、違反ゼロを確認して M4 までに強制する（SHOULD）。導入計画は次のとおり。
  1. M1: Report-Only ヘッダを配信し、違反は**コンソールとインメモリのバッファのみ**に集める（`report-to` / `report-uri` は使わない。送信先エンドポイントが存在せず、テレメトリ禁止（§5.6）と矛盾するため。バッファは「診断情報をコピー」（§5.6）から手動でエクスポートできる）。
  2. M1〜M4: CodeMirror 6・Material コンポーネント・React の各経路で `default` ポリシーを**使わずに**独自ポリシー（`createPolicy('mvault', {...})`）で動作することをテストで確認する。`default` ポリシーが素通しする構成ではセキュリティ効果が薄いため、MUST で独自ポリシーのみを許可する。
  3. M4: 強制に切り替え、Report-Only を外す。
- **専用オリジン（MUST）:** 他アプリと同居する共有オリジン（例: `<user>.github.io`）では配信しない。FSA ハンドルと IndexedDB は同一オリジンの任意のスクリプトから読めるため。
- **外部由来テキストの描画:**
  - Markdown は `react-markdown` + `rehype-sanitize`（生 HTML 無効、許可タグは閉じた集合）。リンクは `https:` のみ、`rel` は `noopener noreferrer nofollow`、`target` は `_blank`。
  - 画像は `https://cdn.modrinth.com` のみ許可する。**処理順序（MUST）:** `rehype-sanitize` の後、出力ツリーの全 `<img src>` を再検証し、許可外（imgur、shields.io、github を含む全他ドメイン）は `data:` URI のグレースケール・プレースホルダ画像へ**置換**する。許可外 URL をそのまま残さない（CSP の `img-src` 違反エラーと破壊画像を発生させないため）。
  - ファイル名・Mod 名・NBT 文字列・ログはテキストノードとしてのみ描画し（AR-5。`dangerouslySetInnerHTML` の禁止）、ログは制御文字（U+0000〜U+001F、U+007F〜U+009F）と ANSI エスケープシーケンス（`ESC [` で始まる系列）を除去する。
- **実行禁止（MUST NOT）:** JAR・スクリプト・Schematic は解析のみ行い、実行しない。
- **書込範囲の限定（MUST）:** 書込は Mode A でユーザーが選んだルート配下のみ。書込直前に PathGuard で再検証する。作成してよい Minecraft 以外の領域は `.mvault/` のみ。
- **Service Worker:** キャッシュ対象は同一オリジンのビルド成果物のみ。Modrinth API・CDN の応答はキャッシュしない。
- **依存管理:** CI で `bun audit --audit-level=high`（high 以上でブロック）、ライセンス台帳の生成（§10.5）、`trustedDependencies` 許可制（インストール時スクリプト既定ブロック）で導入を行う（§3.2）。

### 5.3 PathGuard v2（取り込み・書込・出力の全経路 / SEC-PATH）

| ID | 規則 | 取り込み時 | 書込・出力時 |
| :-- | :-- | :-- | :-- |
| R1 | 区切りのバックスラッシュを `/` に正規化する（Windows 互換。`\` を区切りと解釈する方が `\` を文字として残すより安全のため）。**変換でパスが変化したエントリは、元の名前を読み込みレポートに記録する** | 適用 | 適用 |
| R2 | 先頭の `/`、空セグメント、`.`、`..` を含むパス。**末尾スラッシュ（ZIP のディレクトリエントリ表記）は、末尾の `/` を除去してから判定し、それ自体は拒否しない**（除去した結果をディレクトリとして扱う） | 拒否（末尾スラッシュは除去して判定） | 拒否 |
| R3 | ドライブ文字（`^[A-Za-z]:`）、UNC（`//` 始まり）、制御文字（U+0000〜U+001F、U+007F） | 拒否 | 拒否 |
| R4 | Windows 予約名のセグメント（`CON` `PRN` `AUX` `NUL` `COM0`〜`COM9` `LPT0`〜`LPT9`、および上付き数字の変種 `COM¹` `COM²` `COM³` `LPT¹` `LPT²` `LPT³`。Windows は上付き数字を `1`〜`3` と同一視する）。判定は**拡張子を含む名前の最初の `.` より前**のベース名に対して行う（`aux.txt`、`aux.foo.txt` はいずれも予約名） | 警告＋リネーム提案 | 拒否 |
| R5 | セグメント末尾の `.` または空白 | 警告＋リネーム提案 | 拒否 |
| R6 | Windows の禁止文字（`< > : ? *`、縦線、ダブルクォート） | 警告 | 拒否 |
| R7 | 比較キー = NFC 正規化 → 大文字小文字の畳み込み。同一キーの衝突（`Mod.jar` と `mod.jar`） | 当該エントリを隔離し衝突ペアを表示 | 拒否 |
| R8 | 長さ: 1 セグメント **255 UTF-8 バイト**以内、全体 **1,024 Unicode スカラー値（コードポイント）**以内。相対パスが 200 文字以上なら警告（Windows の長さ制限対策）。**書込・出力時は Windows の 260 文字（MAX_PATH）に収まるかを検証する。FSA は絶対パスを返さないため、(a) ユーザーが設定欄に入力したルートパスがある場合のみ「入力ルート長＋相対パス」を厳密に計算し、(b) ない場合は「ルート表示名の長さ＋相対パス長」による推定とし、超過見込みなら警告と代替名を提示する**（OneDrive のような深い階層では相対パスが短くても超過する） | 超過は拒否、200 以上は警告 | 同左 |
| R9 | ZIP エントリが非通常ファイルの場合。判定は、`external file attributes` の**上位 16 ビットの Unix mode** について `(mode & 0o170000) == 0o120000`（シンボリックリンク）を型マスク比較で行う。Unix mode として解釈してよいのは **`version made by` の上位バイトが UNIX(3) のときのみ**とし、UNIX(3) 以外の OS 種別（MS-DOS(0) を含む）では Unix mode を信頼しない（MS-DOS 名目で Unix mode を持つアーカイブが実在する）。検出時は**実体化しない** | 拒否 | なし |
| R10 | ルート外への脱出。解決は**セグメント単位**で行い、文字列の `startsWith` 比較は使わない | 拒否 | 拒否 |
| R11 | 再帰走査の上限（実フォルダ）。**深さ 64、訪問ノード数 500,000、1 ディレクトリあたりの子 100,000**。超過時は走査を停止し警告を表示する（FSA はシンボリックリンクの検出手段を持たないため、上限で循環リンクの被害を限定する） | 上限超過で停止＋警告 | なし |
| R12 | アプリ領域 `.mvault/` のパス（外部入力・`.mrpack` の `overrides`・URL・ユーザー入力に由来する要求を含む。例: `overrides/.mvault/tx/...`）。**照合は比較前に NFC 正規化と Unicode 小文字化を行い、大文字小文字を区別しない**（`overrides/.MVault/…` も拒否。Windows の NTFS・macOS の APFS が大文字小文字を区別しないことへの対策） | **拒否**（取り込まない。警告を表示） | アプリ内部の書込経路（`.mvault/tx/`・`.mvault/backup/`・OPFS のアプリ領域。§4.3・§4.4・§9.1・§11.3）のみ許可。その他の要求は**拒否** |

- 違反エントリは読み込みレポートの隔離リストへ記録し、VFS には載せない。R4〜R6 の警告対象は VFS に載せるが、書込・出力不可のフラグを立てる。
- PathGuard は fast-check によるプロパティテスト（任意の Unicode、区切り混在）と既知の攻撃コーパス（Zip Slip、Zip Slip の変種、`\` 区切り変種、予約名、深さ超過）で検証する（MUST、§14）。

### 5.4 アーカイブ展開の上限（SEC-ARC）

既定値は次のとおりで、設定で変更できる。宣言サイズ（ヘッダ値）は信用せず、**ストリーム中に実バイト数を計数**して、超過した時点で中断し原因を表示する。

| 項目 | 既定の上限 |
| :-- | :-- |
| エントリ数 | 100,000 |
| 単一エントリの展開後サイズ | 2 GiB（JAR のメタデータ部分展開は 1 エントリ 8 MiB） |
| **1 回の解析における展開バイト総計（メタデータ部分展開）** | **64 MiB**（超過で当該解析を中断） |
| **ネスト展開（JiJ）のエントリ総数** | **10,000 件**（超過で中断） |
| 圧縮率 | 200:1 超のエントリは**警告**し、メタデータ展開は**合計上限（64 MiB）到達時**に中断する（比率だけを根拠に正常テキストを中断しない） |
| `modrinth.index.json` | 8 MiB、`files[]` は 20,000 件 |
| JAR のネスト展開 | JiJ の 1 段のみ（再帰展開は禁止） |
| テキスト編集・ログ表示で開くサイズ | 32 MiB（超過時は先頭と末尾のみ表示） |
| ZIP 出力の合計サイズ | §9.2 のメモリバジェットに従う |

- 取り込みは**展開せず参照のみ**で行う（§7.2）。展開が必要な操作（JAR メタデータ、設定の編集）で上限を適用する。

### 5.5 ダウンロード検証（SEC-DL）

1. 自動ダウンロードの許可元は `https://cdn.modrinth.com/` のみ（MUST）。
2. `.mrpack` の `files[].downloads` は、仕様が許可するホスト（`cdn.modrinth.com`、`github.com`、`raw.githubusercontent.com`、`gitlab.com`）のみ受理する。それ以外の URL を含むエントリは仕様違反として取り込まず警告する。許可ホストでも `cdn.modrinth.com` 以外は自動ダウンロードせず**手動取得リスト（FR-10）**へ回す。リストには元 URL と期待する SHA-512 を表示し、ユーザーが取得したファイルをドロップすると SHA-512 を照合して採用する。
3. **複数ミラー:** `downloads[]` に複数 URL が書かれている場合は、順に試行する。いずれも SHA-512 不一致だった場合は手動取得リストへ回す。
4. URL は `https:` のみ。fetch は `redirect: 'follow'` で行い、**最終的な `response.url` が許可元の外なら自動ダウンロードを中断**し、当該ファイルを手動取得リストへ回す（現在の `cdn.modrinth.com` は直接配信だが、将来のリダイレクト構成変更に対して安全側に倒す。手動取得後の SHA-512 検証でユーザーが採用可否を判断できる）。
5. 取得中に宣言 `size` を超えたら中断する。完了後に SHA-512（Modrinth API が返す値）と `size` を検証してから、ステージングを「検証済み」へ昇格する。不一致は破棄して 1 回だけ再取得し、失敗なら該当操作全体を中止する。

### 5.6 プライバシー（SEC-PRIV）

- 識別のために送信するのは **SHA-512 ハッシュのみ**で、ファイル名・パス・内容は送らない。ただし Modrinth には「この利用者が持つ Mod の集合」が伝わるため、**初回の識別前に同意ダイアログ**で送信先と送信内容を明示する。拒否された場合はオフライン相当（識別・更新を無効化）で動作する。
- 分析・テレメトリは実装しない（MUST NOT）。エラー情報は端末内にのみ保持し、「診断情報をコピー」でユーザーが任意に共有する。診断情報に含まれる次の情報は自動でマスクする（閉じた集合）: **絶対パスの先頭要素（ユーザー名・ホスト名）、`Authorization` ヘッダ値、メールアドレスに見える文字列**。

## 6. 非機能要件

### 6.1 計測条件

- **基準端末:** D1＝Chromium デスクトップ（8 コア相当・RAM 16 GB・SSD）、D2＝ミッドレンジ Android（RAM 8 GB）、D3＝ミッドレンジ iPhone。**D3 は Mode B（PWA）専用の計測とする**（Java 版は iOS で動作しないため、Mode A・直接同期・ユーザー FSA は D3 の対象外。§2.2）。
- **基準データセット:** BM-S＝Mod 50 個・計 250 MB。BM-M＝Mod 300 個・計 1.5 GB・config 2,000 ファイル。BM-L＝Mod 600 個＋リソースパック 20＋シェーダー 10・計 6 GB・`saves/` 20,000 ファイル。
- **初期スキャンの対象（NFR-P1 の定義）:** ゲームルート直下＋対象 4 フォルダ（`mods/`・`resourcepacks/`・`shaderpacks/`・`datapacks/`）＋`config/`（§7.2）。`saves/`・`screenshots/`・`logs/` は含まない。
- Modrinth API はモックサーバーで固定して CPU・メモリ性能のみを測り、実ネットワークの値は参考として別記録する。計測は Playwright で自動化する。**メモリの主指標は、CDP の `Performance.getMetrics` の `JSHeapUsedSize` に、ハッシュ・ZIP 書出で確保した外部メモリ（`ArrayBuffer` と `WebAssembly.Memory.buffer.byteLength`）の実測合計（自前の割当集計 `allocTracker`）を加算した値**とする。`JSHeapUsedSize` は ArrayBuffer / WASM メモリを含まないため、単独ではハッシュと ZIP 書出の実メモリを過小評価する。**計測環境は D1 / D2（CDP が使える Chromium 系）に限る。D3（iOS Safari）は CDP が使えず計測手段がないため自動計測の対象外**とし、Safari の開発者ツールによる手動のスポット確認（ヒープの規模とタブ再読込の頻度）に留め、NFR-P3 / NFR-P6 の数値判定には使わない（SHOULD）。`performance.measureUserAgentSpecificMemory()` は COOP/COEP が必須のため、**isolated な計測専用ビルド（`vite build --mode perf` で `COOP: same-origin` / `COEP: credentialless` を付与）でのみ補助的に使い**、既定ビルドに COOP/COEP は付けない（Modrinth CDN の画像との互換性を優先）。D1 の計測を CI に載せる（MUST）。

### 6.2 目標値

| ID | 項目 | 目標 | 優先度 |
| :-- | :-- | :-- | :-- |
| NFR-P1 | 初期スキャン（§6.1 の定義、BM-M） | D1 で 3 秒以内 | P0 |
| NFR-P2 | SHA-512 全件計算（BM-M。CAS キーとしても同じ値を使うため追加計算なし。§4.4） | D1 で 20 秒以内、D2 で 60 秒以内。メインスレッドで 50 ms を超える Long Task を発生させない（99%） | P0 |
| NFR-P3 | メモリピーク（BM-M。§6.1 の合計指標 = `JSHeapUsedSize` ＋外部バッファ実測） | D1 で 400 MB 以下、D2 で 250 MB 以下（**D3 は計測不能のため対象外**、§6.1） | P0 |
| NFR-P4 | 識別＋更新チェック＋依存解決の完了（BM-M、API モック） | **15 秒以内（この時間の計測は API モックの固定応答で行う。実ネットワークの値は参考として別記録する。§6.3）**。API 呼出し数は **`⌈N/100⌉`（`POST /v2/version_files`）＋ `⌈H/50⌉`（`GET /v2/projects?ids=` は 50 件/リクエストに分割）＋ `Σ_g ⌈N_g/100⌉`（`POST /v2/version_files/update` のグループごと。`g` は (loaders, game_versions) の組合せ（**`version_types` は指定せず全種別を取得し、チャンネルはクライアント側で `allowedChannels` に絞る**。§8.2））＋ 5（固定）** 以下。BM-M（N=300、H=300、`g ≤ 6`）で **20 回以下**（識別＋更新チェックまでの計画値。`g ≤ 6` は 4 カテゴリのローダー組合せが 6 以下となる構成の前提）。**適用時（Solver 通過）は、更新チェックで既に取得した `version_files/update` の結果を第一候補として使い（§8.6-2）、詳細取得（`GET /v2/project/{id}/version`）は第一候補が制約に合わない・バックトラックで次候補が必要な project（`c` 件）に限る。合計は `c + 3` リクエスト以下（既定候補で収束すれば `c = 0`。BM-M で `c ≤ 20` を計画し **23 以下**）。所要時間は計画レート 240 req/min（§8.1）から計算する（識別＋更新チェック 20 回以下は約 5 秒、適用時 23 回以下は約 6 秒に収まる。**60 秒窓はレート制限の上限容量であり、NFR の目標（15 秒）とは別の値である**。429 による窓延長は別。§8.6 の API の境界を参照）。**この 15 秒は §14.1 のモック計測による CPU 予算であり通信を含まない。識別開始から 1 秒以内に進捗を示し、いつでもキャンセルできること（体感の確認は §14.5 の手動確認で実 API を用いる）** | **P0** |
| NFR-P5 | 1 万ノードのフォルダ表示 | 仮想スクロールで初回描画 300 ms 以内 | P1 |
| NFR-P6 | `.mrpack` 出力（BM-M、ダウンロードなし）／フル ZIP（BM-M 1.5 GB） | 10 秒以内／D1 で 90 秒以内かつ**メモリ増加 150 MB 以下（§6.1 の合計指標）**（既圧縮ファイルは STORE で出力する前提。§9.2） | **P0** |
| NFR-D1 | レスポンシブ表示（幅 360 px の compact ウィンドウ。§16.2） | UC-1〜UC-4 の主要画面が**横スクロールなし**で表示され、主要操作がタップで完結する。タップターゲットは 48×48 CSS px 以上 | **P0** |
| NFR-D2 | テーマとアクセシビリティ（§16.3） | ライト／ダーク両テーマで主要画面のテキストコントラストが WCAG 2.2 AA（4.5:1 以上）を満たす。`prefers-reduced-motion` でアニメーションが抑制される | **P0** |
| NFR-P7 | 起動 TTI（キャッシュあり）／初期バンドル | D1 で 2 秒以内／gzip 350 KB 以下（CodeMirror・3D・NBT は遅延チャンク） | P0 |
| NFR-P8 | 同期失敗からのロールバック（Mod 100 件） | 30 秒以内（ディレクトリ丸ごとの退避は §9.1 の rename 方式を採用。copy 退避に切替えた場合は当該操作のみ対象外としレポートに明記） | **P0** |
| NFR-P9 | バックアップの書き込み増分 | 適用後の書き込み増分の **3 倍以下**。**分母は「書き込み前の元内容 1 件」、分子はその内容が新しく書き込まれる回数**（例: `orig/` コピー 1 ＋ L1 コピー 1 ＋ CAS コピー 1 ＝ 3）。**持久コピーは L1（§11.3）と CAS（§4.4）の 2 倍**と定義し、トランザクション中の `orig/` は commit で消える一時コピーで、**L1 が当該パスの直前世代を保持する場合は作らない**（§9.1 フェーズ 4）。§11.3 の L1 対象範囲が前提 | **P1** |
| NFR-P10 | UC-1 の適用時間 | 反映（`APPLY_BATCH`）の完了を **120 秒以内**にする（100 MiB / 10 万ファイル規模の作業を含む場合。進捗はフェーズ単位で表示し（§9.1）、超過時は残り目安を明示する。UC-1 で体感される書込時間の上限、§1.1） | P1 |
| NFR-R1 | 強制終了後の復旧 | 次回起動時に未完了トランザクションを 100% 検出（§9.1） | **P0** |
| NFR-R2 | 更新→Undo→再更新を 100 回繰り返す | 状態の不一致ゼロ | P1 |

- 上表は M0 の実測で実現性を確認する初期目標である。未達の項目は §0.1 の手順で仕様を改訂する。

### 6.3 リソース制御

- ハッシュ Worker は `max(1, min(4, hardwareConcurrency - 1))`（1 コア機で 0 にならないようにする）、ダウンロード並列は 4、API 同時リクエストは 4 とする。
- `MemoryBudget`: Blob をメモリに保持してよい上限を iOS 128 MB、その他のモバイル 150 MB（D2 の 250 MB の内側）、デスクトップ 256 MB（D1 の 400 MB の内側）とし、**NFR-P3 の上限に対して残りを他のメモリ（ハッシュ計算・Worker・UI）の予算として確保する**。超過する処理は OPFS 経由へ切り替える。
- 巨大リスト（Mod 一覧、エクスプローラー）は仮想スクロールを必須とする。
## 7. インポート・自動識別

### 7.1 ゲームルートの決定（`InstanceRootResolver`）（FR-01）

選択したフォルダ、または ZIP の展開ルートを F とし、次の順で先に成立したものを採用する。

1. F 直下に `mods/`・`config/`・`options.txt`・`saves/` のいずれかがある → F をゲームルートとする。
2. 次に、F 直下の `minecraft/` または `.minecraft/` の中に 1. のいずれかがある場合、それをゲームルートとし、F 直下の `mmc-pack.json`・`instance.cfg` をランチャーメタとして読む。
3. ZIP のみ: トップが単一ディレクトリのときは、その配下に 1.〜2. を再適用する（例: `MyPack-1.0/mods/...`）。
4. いずれも成立しない → 「Minecraft インスタンスに見えません」の確認を出す（空のワークスペースとして続行／別のフォルダを選択）。**選択フォルダが `mods/`・`resourcepacks/`・`shaderpacks/`・`datapacks/` のいずれかそのものだった場合は、「このフォルダの親（ゲームルート）を選択し直しますか」を確認し、承諾したら `showDirectoryPicker` を再実行して親をゲームルートとして開き直す（UC-1 の「`mods/` を開く」経路。FSA は親へ遡れないため、兄弟フォルダの表示は行わない）。再選択を拒否した場合は、当該フォルダ単体の読み取り専用の制限付きワークスペースとして開き、親・兄弟が表示できない旨を明示する**。

決定したゲームルートは `InstanceWorkspace.gameRootPath` に保存する。`.mvault/` はゲームルート直下に置く。

### 7.2 インポート（3 系統）（FR-01）

**通常 ZIP:** `@zip.js/zip.js` を `zip-read.worker.ts`（§3.3）内で走らせ、中央ディレクトリだけを読んでエントリ一覧を構築する（**展開しない**。`ContentRef` は `source` 参照）。全エントリを PathGuard（§5.3）とアーカイブ上限（§5.4）で検査する。

**`.mrpack`:** `modrinth.index.json` を検証する（`formatVersion === 1`、`game === 'minecraft'`、スキーマ検証）。

- `files[]`: パスを PathGuard で検査し、`hashes`（`sha1`・`sha512`）、`env`、`downloads`、`fileSize` を取り込む。実ファイルは `.mrpack` 内に無いため `ContentRef` は `remote` とする。識別は記載済みの SHA-512 をそのまま使うので、**識別のためのダウンロードは不要**。取得できないホストのエントリは手動取得リスト（FR-10、§5.5）へ。
- `dependencies`: `minecraft`、`fabric-loader`（→ fabric）、`quilt-loader`（→ quilt）、`forge`、`neoforge` を `TargetEnvironment`（`provenance: 'manifest'`）へ反映する。
- `overrides/`・`client-overrides/`・`server-overrides/`: 3 種すべてを読み込み、`scope` を付与する。パスの一意キーは **(scope, path)**（§4.2）。既定の表示は client ビュー（`overrides` を `client-overrides` が上書き）とし、`server-overrides` は別セクションに表示する。**どの scope も再出力時に保持する（ラウンドトリップ保証）。**
- `env`（client / server それぞれ required・optional・unsupported）はバッジ表示し、再出力時にも保持する。

**フォルダ:** Mode A は `showDirectoryPicker({ mode: 'readwrite' })`、Mode B は `<input webkitdirectory>`（読み取り専用）。

**走査範囲（Lazy Load の定義）:**

- **起動時の走査（初期スキャン）:** ゲームルート直下＋対象 4 フォルダ（`mods/`・`resourcepacks/`・`shaderpacks/`・`datapacks/`）＋**`config/`**。`config/` は BM-M の構成前提（2,000 ファイル）と NFR-P1 の計測対象に含める。
- **遅延走査（エクスプローラーで開くまで走査しない）:** `saves/`・`screenshots/`・`logs/`・`crash-reports/`・`kubejs/`・`defaultconfigs/`・`schematics/`・`config/worldedit/schematics/`（後ろ2つは FR-22 の対象フォルダ、§12.7）。
- 遅延走査は `LOAD_SUBTREE`（§4.4）として Base へ追記する。追記時点のディスク状態をスナップショットとし、追記後に Overlay の変更を上書きしない（マージは Overlay 優先）。
- **強制走査:** 未走査サブツリーを必要とする操作（フルバックアップ ZIP の出力、未走査領域を含む移動・削除の計画）は、**計画の前に**当該サブツリーを強制走査して Base へ追記し、Overlay とマージした上で差分を立てる（§9.1 フェーズ 1、§9.2）。

### 7.3 ハッシュ計算（Worker）（FR-02）

1. 計算は `hash.worker.ts` に完全に分離し、`hash-wasm` の **SHA-512 を既定**とする。SHA-1 は「外部ツール互換の明示要求」でのみ算出する。Modrinth の識別にも本ツールの `.mrpack` 出力にも不要であり（Modrinth 束縛済みファイルの SHA-1 / SHA-512 は API 応答から得る）、**全ファイルで両方を計算しない**。
2. ファイルは 2 MiB チャンクで `file.slice().arrayBuffer()` を読み、インクリメンタルに更新する。進捗（完了件数・ファイル内の %）を随時メインスレッドへ通知する。
3. ZIP 内エントリは `zip-read.worker.ts`（§3.3）内の zip.js ストリームで同様に計算する。
4. キャッシュは §4.6 の `hashCache`。キーはフォルダ由来が `(instanceId, path, size, lastModified)`、ZIP 由来が `(sourceId, entryPath, size, crc32)` で、ヒントとして扱う。

### 7.4 Modrinth 一括識別（FR-02）

1. **対象（閉じた集合）:** `mods/` 配下（再帰）の `*.jar` と `*.jar.disabled`、`resourcepacks/*.zip`、`shaderpacks/*.zip`、`datapacks/*.zip`、`saves/<world>/datapacks/*.zip`（ワールドを開いたときのみ）、および `.mrpack` の overrides 内の同位置。フォルダ形式のパックは「フォルダパック」として識別の対象外（更新不可）と表示する。**分類は `classifyProject()` に一元化し、**配置先（`mods/`・`resourcepacks/`・`shaderpacks/`・`datapacks/`）を一次シグナル**、`loaders`・拡張子・`all_project_types` 検索結果を補助シグナルとする（§8.2 の複合判定と共通実装）。**
2. SHA-512 を 100 件ずつ `POST /v2/version_files`（`algorithm: 'sha512'`）へ送り、ヒットした `project_id` 群を **`GET /v2/projects?ids=[...]` を 50 件ずつに分割**して取得して `ModrinthBinding` を作る（NFR-P4。URL 長と URI 長制限への対策）。
3. `.jar.disabled` は接尾辞を除いた実体として識別し、「無効化中」バッジを付ける。更新確認の対象に含める。
4. **カテゴリ分類（`classifyProject`）:** **一次シグナルはファイル拡張子と `version.loaders` と配置先とし、`project_type` は補助とする**（Modrinth API はデータパックに `project_type: "mod"` を返すため、`project_type` だけで判定しない。§15.2-7 で実測）。次の順で判定する。

   1. ファイルが `.zip` で、`version.loaders` に `datapack` を含み、JAR メタデータ（§7.5）が存在しない → `datapacks`
   2. ファイルが `.jar` で、`version.loaders` が `fabric`・`quilt`・`forge`・`neoforge` のいずれかを含む → `mods`（`.jar` 形式のデータパック Mod もここに含まれる）
   3. `project_type` が `resourcepack` → `resourcepacks`、`shader` → `shaderpacks`
   4. それ以外（`modpack` を含む）→ 管理対象外

5. 識別後に識別率（§1.4）を算出して表示する。

### 7.5 Unknown とメタデータパーサ（FR-09）

- **`JarMetadataParser`:** JAR 内の次のメタデータを**部分展開**して、`modId`・名前・バージョン・依存宣言・`provides` を得る（閉じた集合）:
  - `fabric.mod.json`（Fabric）。JiJ は **`jars` 配列の `file`（任意パス。例: `META-INF/jars/x.jar`、`nested/vendor/x.jar`）** を読む
  - `quilt.mod.json`（Quilt）。JiJ は `quilt_loader.jars` 配列
  - `META-INF/mods.toml`（Forge）
  - `META-INF/neoforge.mods.toml`（NeoForge）。JiJ は **`META-INF/jarjar/metadata.json` のパース**（同梱 jar のパスと Maven バージョン範囲）。`META-INF/jarjar/*.jar` のグロブは metadata.json が読めない場合のフォールバック
  - `mcmod.info`（1.12.2 以前）は**対象外**（§1.3 の対応範囲）
- JiJ は 1 段だけ展開し、内包する `modId` を `modIds` に加える。上限は §5.4。
- **`PackMetaParser`:** パック ZIP の `pack.mcmeta`（`description` と format 関連フィールド。§8.3）を部分展開する。
- Unknown ファイルは `unknownState: 'pending'` とし、整理モーダルで**保持／削除**を個別または一括で選ばせる。一括の既定は保持。自動削除は行わない。

### 7.6 環境（MC バージョン・ローダー）の推定（FR-03）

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
- **版比較関数（`compareMcVersion`）:** Minecraft の版番号は `1.x` 系（〜1.21.11、2025-12 まで）と `YY.D.H` 系（26.1 以降、2026-）が混在する。比較は次の規則に従う（MUST）。
  1. `1.x` 系は `era = 0`、`YY.D.H` 系は `era = 1` とし、**era の大きい方が新しい**（`1.21.11 < 26.1`）。
  2. 同 era 内は数値セグメントを**数値として**左から比較する（`26.1 < 26.1.1 < 26.2 < 26.3`。文字列の辞書順比較は使わない。欠落セグメントは 0 とみなす）。
  3. **名前中に指すリリースを含むスナップショット・pre・RC（例: `26.4 Snapshot 3`、`1.21.9 pre1`）は**、指すリリースの直前段階として同一 era の該当版と比較し、リリース版より小さいものとして扱う。**週次スナップショット（`20w45a` 形式）は名前に指すリリースを含まないため規則 3 の対象外とし、規則 4（日付）で比較する。**
  4. **日付は、規則 1〜3 が順位を決められないペアにのみ用いる。** Modrinth の `GET /tag/game_version` が返す版タグの日付表を M0 で取得し `game-version-dates.json` としてバンドルする。**規則 1〜3 が決める順序を日付で反転させることはしない（MUST NOT）。** 規則 1〜3 で決まらない版同士（週次スナップショット・エイプリルフールの特別版）は、日付表に存在すれば日付で比較する。日付表に無い版は規則 5 で比較し、それでも順位が確定できない場合は「順序未確定」として大小を**表示しない**（MUST NOT: 不確定な大小を確定事項として見せない）。
  5. サフィックスの大小（日付が無い場合の補助規則）: 同数字部なら `pre < rc < release`。エイプリルフールの特別版は規則では順序付けせず、日付表に依存する。
- **pack_format 比較（§8.3）:** `major.minor` の2成分比較。単一整数の `max_format` は「その major の全 minor」を意味する。
## 8. Modrinth 管理コア

### 8.1 `ModrinthClient`（FR-02, FR-04）

- ベース URL は `https://api.modrinth.com/v2`。全リクエストを、キュー（同時 4）とトークンバケット（上限 300 req/min の 80% にあたる 240 req/min）を通して送る。
- **レートリミットの前提（確定した事実）:**
  - Modrinth の制限は **IP 単位 300 req/min**（公式ドキュメント確認）。インスタンス単位の 240 req/min 制御だけでは、別インスタンスを複数タブで開いたときに超過する。このため**オリジン全体で共有するレート制御**（§4.6）を併用する（MUST）。
  - 応答ヘッダ `X-Ratelimit-Limit` / `X-Ratelimit-Remaining` / `X-Ratelimit-Reset` は付くが、**CORS の `Access-Control-Expose-Headers` が無いためブラウザ JS からは読めない（2026-12-13 実測）**。`Retry-After` も同様に読めない。したがって:
    - トークンバケットは**応答ヘッダに依存せず**、送信数の自己計測のみで制御する。
    - **429 のリトライは分単位の制限窓を基準にする。** クライアントは最初のリクエスト時刻から 60 秒の窓を**自己管理**し（`X-Ratelimit-*` は読めないため）、429 を受けたら**窓の終了まで待ってから**再開する（待機は 30〜60 秒級＋ジッター。1〜4 秒の短い待機では分単位の窓に間に合わない）。5xx・ネットワークエラーは指数バックオフ（2 秒、8 秒、32 秒＋ジッター、最大 3 回）。ヘッダ由来の待機時間は使用しない。**共有回線（同一 IP に別利用者・別端末がいる）を前提**とし、窓内は自己計測分に加えて安全マージン（240 req/min、§8.1 冒頭）を保つ。
- **User-Agent の制約（確定した事実）:** Modrinth は一意の `User-Agent` の提供を MUST としているが、ブラウザはアプリ固有の UA を送れない（Fetch 仕様上 UA は設定可能だが、Chrome はサイレントに破棄する。Firefox は設定可能）。したがって本ツールはブラウザ既定の UA で呼び出し、**許容可否を M0 で検証し、NG の場合は §15.2-1 の撤退ラインに従う**。
- 応答は `valibot` で境界検証する。未知フィールドは無視し、必須フィールドの欠落は該当アイテムだけをエラー扱いにする（全体を落とさない）。
- `AbortController` で取り消せるようにし、同一リクエストの in-flight は 1 本に統合する。

### 8.2 `CompatibilityResolver`（データ駆動）（FR-04, FR-06）

規則は `compat-rules.json`（スキーマ検証つき、ビルドに同梱）で持ち、コードにハードコードしない。

| カテゴリ | 分類条件（§7.4 の複合判定） | 検索ファセット | `version_files/update` の `loaders` |
| :-- | :-- | :-- | :-- |
| `mods` | `.jar` で、Version の `loaders` が `fabric`・`quilt`・`forge`・`neoforge` のいずれかを含む | `project_type:mod`＋`categories:<loader>`＋`versions:<mc>` | `[loader]`（Quilt かつ `allowQuiltFabricFallback` が ON のとき `['quilt', 'fabric']`） |
| `resourcepacks` | `project_type` が `resourcepack` | `project_type:resourcepack`＋`versions:<mc>` | `['minecraft']` |
| `shaderpacks` | `project_type` が `shader` | `project_type:shader`＋`versions:<mc>` | 設定値（既定は `['iris', 'optifine', 'canvas', 'vanilla']`。**環境に Iris が導入済みの場合は `['iris']` に絞り込む**。UI で絞り込める） |
| `datapacks` | `.zip` で、Version の `loaders` に `datapack` を含み、JAR メタが無い | **`all_project_types:datapack`＋`versions:<mc>`**（`project_type:datapack`・`categories:datapack` もほぼ同結果だが、応答の `project_type` は `mod` のことがあるため、取得後の分類は §7.4 の複合判定で確定する） | `['datapack']` |

- `.jar` 形式のデータパック Mod（`loaders` に Mod ローダーも含む）は `mods` として扱う。
- **更新チェックのクエリは `version_types` を指定せず全種別を取得し、チャンネルはクライアント側で `allowedChannels` に絞る**（リクエスト数を増やさないため。NFR-P4 の `Σ_g` は **(loaders, game_versions) の組合せ数**）。グループは **1 リクエスト 1 設定**となるよう (loaders, game_versions) の組合せごとに分けて送る。既定の許可集合は `allowedChannels`（**release のみを既定**とする）とし、**「その Mod に beta / alpha 版しか存在しない」場合、「その Mod に beta / alpha 版が導入済み」の場合（導入済みの種別をその Mod に限って許可する）、またはユーザーが個別に許可した Mod** へ種別を追加する（導入済み種別を全体の和集合へ足す方式は採らない。release 運用の Mod に beta が混入するため）。

### 8.3 pack\_format による補助判定（`resourcepacks` / `datapacks` のみ）（FR-04, FR-05）

- Modrinth の `game_versions` は作者の宣言であり、パックは対応範囲の宣言が緩いことが多い。移行時に「未対応」が大量に誤判定されないよう、`pack.mcmeta` の format 関連フィールドから**対応 format 範囲**を算出し、同梱の `pack-formats.json`（MC バージョン → リソース／データの format 範囲。アプリ更新で配布し、未知のバージョンは判定不能とする）と照合する。
- **`pack.mcmeta` の解釈規則（1.21.9 以降の現行仕様に対応させる。MUST）:**
  1. 1.21.9（25w31a）以降は `min_format` / `max_format` が必須。値は**整数または `[major, minor]` の2要素配列**。単一整数の `max_format` は「その major の全 minor」を意味する。
  2. `supported_formats` は 1.21.9 で廃止。ただし対応範囲に data pack format < 82 / resource pack format < 65 を含む場合、旧フィールド（`pack_format`、`supported_formats`）が必須となる。**新旧どちらの形式でも解釈できる**こと。
  3. `overlays.entries` の各エントリも `min_format` / `max_format` を持ち、対応範囲評価はオーバーレイ単位でも行う。
  4. **リソースパックとデータパックで format 番号体系は別**（例: 1.21.9 は RP 69.0 / DP 88.0、26.3 は RP 97.1 / DP 121.0）。`pack-formats.json` は `{ mcVersion: { resourcepack: [major, minor], datapack: [major, minor] } }` の形で持つ。
- 判定は独立した 2 つの信号として持つ。`modrinthSaysCompatible`（**権威**であり、更新可否の根拠）と `localFormatSaysCompatible`（補助）。補助信号は §8.4 の分類と警告表示にだけ使い、更新対象の決定には使わない。
- シェーダーは format を持たないため対象外とする。

### 8.4 `UpdateEngine`（FR-04, FR-05, FR-24）

**通常アップデート**

1. インポート直後と、手動の「更新チェック」で、`pinned` を除いた対象をカテゴリごとにまとめ、`POST /v2/version_files/update`（`algorithm: 'sha512'`、`game_versions: [mc]`、§8.2 の `loaders`、`version_types`）を送る。
2. 返った `Version.id` が現行の `versionId` と異なれば「更新あり（旧 → 新）」とし、changelog（サニタイズ済み Markdown）を表示する。**公開日が現行より古い場合は「ダウングレード」として既定で除外**する（この除外は通常アップデート（本項）に限る。**§8.4 の移行ウィザードでは環境が変わるため除外しない** — 移行先で使える最新版を候補とする）。
3. **採用ファイル:** 新 Version からは `selectPrimaryFile()`（§4.5）で primary ファイルを採用する。`file_type` が `sources-jar`・`dev-jar`・`javadoc-jar`・`signature` のファイルは採用しない（MUST）。**`selectPrimaryFile()` が `undefined` を返す Version（全ファイルが除外対象）は採用せず、更新候補から落として警告する（MUST。§8.6-2 と同一の扱い）。**
4. 適用は `UPDATE_CONTENT`（同一 `NodeId` のまま内容とファイル名を置換し、`.disabled` の状態は維持する）。実行前に必ず §8.6 の依存解決を行い、結果を `APPLY_BATCH` で反映する。

**MC バージョン／ローダー移行ウィザード**

移行先の `mcVersion`（任意で `loader` も変更可）を指定すると、新環境の条件で全アイテムを再判定し、**仮想移行**（Overlay のみを変更）としてプレビューを表示する。

| 分類 | 判定 | 既定の扱い | 選択肢 |
| :-- | :-- | :-- | :-- |
| ① 移行可 | Modrinth が移行先の対応版を返した | 一括アップデート | 個別に除外 |
| ② 動作の可能性あり | Modrinth に宣言は無いが、`pack_format` が移行先と一致（`resourcepacks`・`datapacks` のみ） | 維持 | 維持／一時無効化／削除 |
| ③ 未対応 | 対応版なし | `mods` は一時無効化、パックは維持 | 一時無効化（`.disabled`）／削除／維持 |
| ④ Unknown | Modrinth 外 | 保持 | 保持／削除 |
| ⑤ Pin 済み | `pinned` | 維持（移行不可の警告つき） | Pin を解除して再判定 |

- 確定（FR-24: `CHANGE_TARGET_ENV` ＋ `APPLY_BATCH`）の直前に自動バックアップ（§11.3）を作成し、確定後に §8.7 の全体診断を実行する。`TargetEnvironment` は確定操作でのみ更新し、取り消せる。

### 8.5 簡単追加（3 経路）（FR-06）

**配置規則**（§7.4 の分類で決める。拡張子だけで決めない）:

| カテゴリ | 配置先 |
| :-- | :-- |
| `mods` | `mods/` |
| `resourcepacks` | `resourcepacks/` |
| `shaderpacks` | `shaderpacks/` |
| `datapacks` | 開いているワールドの `saves/<world>/datapacks/`。ワールド未選択なら「ワールドを選ぶ」ダイアログ（ワールド＝`level.dat` を含むディレクトリ）を出す。ルートの `datapacks/` も選べるが、バニラはルートの `datapacks/` を読み込まない旨を注記する |

1. **検索ドロワー:** `GET /v2/search` を現在の環境とカテゴリのファセットで自動絞り込みし、ワンクリックで §8.6 の依存解決へ進む。
2. **URL／Slug:** `https://modrinth.com/<type>/<slug>[/version/<id>]` またはスラッグを受け付け、`GET /v2/project/{id|slug}` から互換のある最新版を特定する（採用ファイルは `selectPrimaryFile()`。**`undefined` を返す版は追加不可として報告**）。`modpack` は追加不可（非目標）と表示する。
3. **ローカルファイルの D&D:** ドロップ時に SHA-512 を計算し、Modrinth 登録済みなら `ModrinthBinding` つきで取り込んで依存チェックを行う。未登録は Unknown（`pending`）として、ユーザーが選んだカテゴリの配置先に置く。

### 8.6 `DependencySolver`（FR-06）

- **トリガー:** 新規追加、アップデート実行前、MC 移行の確定前、「全体依存チェック」。
- **入力:** 目標集合 G（追加・更新する Version）、現在の構成 C、環境。**C の提供者判定は §8.7 の `ModIdIndex` を共用する**（`isSatisfied(projectId)` を単一の関数として `conflict-diagnostics.ts` に置き、Solver から import する。診断と解決が同じデータモデルを使うことで、解決直後に診断が error を出す自己矛盾を防ぐ）。C では有効なファイルだけを「提供者」と数える（`.disabled` は導入済みだが提供者に数えない）。

**アルゴリズム（逐次制約収集 → 選択 → 不動点 → 有界バックトラック）:**

1. G の各 Version の `dependencies` から **Requirement**（`project_id`、任意の固定 `version_id`、要求元）を BFS で集める。訪問済みキーは `project_id`。**BFS の先行収集は候補の下読みにすぎず、実際の選択は 3. のたびに行う。候補 Version が変わった時点で、その project に紐づく Requirement と選択済みの後続選択を巻き戻して収集し直す**（作業コピー上でトランザクション的に実装する）。
2. **第一候補は、識別・更新チェックで取得済みの `POST /v2/version_files/update` の応答（各ファイルの新版 Version）をそのまま使い、追加リクエストを発生させない（NFR-P4）。** `GET /v2/project/{id}/version?loaders=...&game_versions=...` で候補列を取得するのは、(a) 第一候補が環境・依存制約に合わない、(b) バックトラック（6.）で次候補が必要になった、(c) 更新チェックを経ていない新規追加、のいずれかに限る（新しい順。`allowedChannels` の中で release → beta → alpha の順に優先）。**各 Version からは `selectPrimaryFile()`（§4.5）で採用ファイルを決める。採用ファイルが得られない Version（`selectPrimaryFile()` が `undefined` を返す）は候補から落とし、`NoCompatibleVersion` 相当として報告する。**
3. **選択（最小変更の原則は「制約を満たすことが検証できる場合」に限る）:**
   - **事前検証の限界とその緩和（確定）:** 候補 Version の `depends` 範囲は配布 JAR の内部にあり、Modrinth API は範囲を返さない（付録 B-F3）。**ファイル全体を取得する前は、範囲を読み取れない**。事前検証が有効な場面は次のとおり（閉じた集合）: (a) 導入済み要求元の JAR メタから範囲を読み、依存先を変更する場面、(b) **Range 先読み** — Modrinth CDN が HTTP Range に対応している場合（§15.2-2 で M0 検証）、候補 JAR の ZIP 中央ディレクトリ（ファイル末尾）とメタエントリ（`fabric.mod.json`・`META-INF/jarjar/metadata.json` を含む）のみを Range で取得し、**ファイル全体を取得せずに**依存範囲を読み取る。Range 非対応・失敗時はこの場面は使えない。
   - 固定 `version_id` があればそれを選ぶ（環境に合わなければ `IncompatiblePin`）。
   - 導入済みの版が**次のいずれかで満たすことを検証できる**なら現状維持とする。(a) 要求元の JAR メタデータ（`depends` の範囲宣言、`jarjar/metadata.json` の Maven 範囲、**`MANIFEST.MF` の `${file.jarVersion}` 解決**）で範囲内と確認できる、(b) 要求元がバージョン範囲を宣言していない。
   - **検証できない**（要求元が Unknown でメタが読めない、Range 先読みも含めて範囲が読めない）場合は、**導入済み版の維持を既定とする**（変更しない安全側。既定のない並列の選択肢を並べない）し、候補の先頭（新しめ）への更新を第二の選択肢として提示してユーザーの決定を待つ。`warnings` に「依存のバージョン範囲を事前検証できません（要確認）」を追加する。**一括更新時は、検証不能な項目を 1 つのダイアログにまとめ、「既定（維持）のまま進める」を第一選択肢として提示する（個別に尋ねない）。** いずれを選んでも、要求元ファイルの取得後に実 JAR のメタで再照合する「適用後検証」を実行し、範囲外ならエラー通知と 1 クリックのロールバック（T1 の退避（L1 / `orig/`）＋Undo、§9.1）を提示する（MUST）。
4. 選んだ Version の `dependencies` を新しい Requirement に加え、2.〜3. を**不動点まで**繰り返す（上限は 200 project。超えたら中断して警告する）。
5. **競合の検出:** (a) `PinConflict`（同じ project に異なる `version_id` の固定が複数ある）、(b) `incompatible` との同時導入、(c) `NoCompatibleVersion`（現在の環境に候補が無い。要求元は導入不可と表示する）。
6. 競合が出たら、**直前に選んだ project の次候補へ戻って再試行し、選択を巻き戻した分の Requirement 収集もやり直す**（有界バックトラック。1 project あたり最大 5 候補）。解が無ければ競合として報告する。**総ステップ上限は 1,000**（候補選択と巻き戻しを 1 ステップと数える）。超過したら中断して `conflicts` に「解決が収束しません（ステップ上限）」を出す。**Solver の実行は `core/solver.worker.ts`（層 2 の実行環境、§3.3）で行い、メインスレッドをブロックしない**（NFR-P2 と同方針）。

**`dependency_type` の扱い:**

- `required`: 上記のとおり解決する。`file_name` だけの指定は外部ファイル警告リストへ入れる。
- `incompatible`: 赤で表示し、「既存を削除して追加」または「中止」を選ばせる。
- `embedded`: **同梱を意味し、導入は不要。Requirement を発生させず、充足とみなす**（「同梱」バッジ）。同じ project が別に導入されていれば、重複同梱の*情報*だけを出す。
- `optional`: 既定 OFF の折りたたみ区画に出し、チェックした場合のみ同時追加する。

**modId 互換の扱い（QFAPI・JiJ 対策）:**

- 新規に導入すべき project P の modIds が、**既に有効なファイルから提供されている**（`modIdMap[P]`、別 project の `provides`、JiJ 同梱）場合、P の導入をスキップし「既存のファイルが提供しています」と表示する。例: Quilt 環境で QFAPI が `fabric-api` の modIds を提供する場合、Fabric API の重複導入を行わない。
- 逆に、導入予定のファイルが**別の有効ファイルと modId を重複させる**場合、選択の段階で警告し、候補の次を選ぶ（診断の `重複 modId` error を事前に潰す）。

**そのほか:**

- **逆依存チェック:** 削除・無効化・ダウングレードに加え、**アップグレード（依存先の変更）の際も**実施する。§8.7 の 2 層グラフを使い、(a) 変更対象の project を依存として要求している有効な Mod を列挙し、(b) **それらの Mod が宣言するバージョン範囲に、変更後の選択が収まるか**を検証する。範囲外になる場合は error 相当として提示し、確認なしに適用しない（MUST）。
- **最小変更の目的関数（閉じた順序）:** 候補の良し悪しは次の優先順位で比較する。(1) **環境制約（`loaders` / `gameVersions` / `version_types` / `dependencies`）をすべて満たす解**、(2) 満たす解が複数なら**現在の構成 C から変更するファイル数（`install`・`update`・`remove` の合計）が最小の解**、(3) 同率なら、**要求元が提示する有限の範囲（両端を持つ）のうち最も狭いものに最も後発で収まる Version**（無限範囲・範囲指定なしは比較に用いず同率として扱う）、(4) 同率なら**取得済みの応答順（2. の第一候補）**、(5) 同率なら**Version のハッシュ値の辞書順**。候補リストは有限のためこの順序で同率が尽き、決定的になる。この順序が §8.6-3 の「最小変更」の意味である。**範囲の入らない入力（Modrinth API のみ由来の `project_id`）では (3) は発生せず、(1)(2)(4)(5) で決着する。この場合の探索は環境制約のフィルタに退化し、バックトラックは発生しない。**
- **要求文法の分離（`semver-range.ts` / `maven-range.ts`）:** `depends` 範囲の解釈は要求元ローダーの文法に従う — Fabric / Quilt は SemVer（`1.2.3`・`1.2.x`・`>=1.2.0 <1.3.0`）、Forge / NeoForge は Maven（`[1.2,1.3)`・`[1.2,)`・`1.2.+`）。**文法を要求元ローダーから決められない要求は検証不能として扱い（§8.6-3）、導入済み版の維持を既定とする。**
- **UC-3 の `.mrpack` remote による制約:** `remote` はバイト列を持たないため、要求元の JAR メタを取得するまで Range 先読みができない。**取得前は範囲検証と modId 診断の双方が「検証不能 warning」（§8.6-3）に落ちる。** UC-3 の再インポートではこれを既定として許容する（§9.3。**`remote` の取得は §5.5 の許可ホスト（`cdn.modrinth.com`）からの自動 DL と、§9.3-4 の既定フロー（取得してから出力）による。取得後は範囲検証と modId 診断を再実行する**）。
- **API の境界:** Solver の入力はすべて取得済みの Version メタデータであり、**選択ロジック自体は API を呼ばない**。Solver が発生し得る API は 2. の候補 Version 取得（`GET /v2/project/{id}/version`）に限られ、第一候補（`version_files/update` の応答）で収束する場合は **0 本**（§8.6-2）。不動点計算中の再取得は同一 URL の in-flight 統合（§8.1）で重複しない。**本丸の全 Mod 一括更新時の合計リクエスト数・所要時間は NFR-P4 の予算で管理する**（§6.2 を参照）。
- **出力:** `ResolutionPlan { install[], update[], remove[], warnings[], conflicts[], manualRequired[] }`。承認後に `selectPrimaryFile()` で確定したファイル一覧を含めて `APPLY_BATCH` で反映する。

### 8.7 `ConflictDiagnostics`（2 層）（FR-07）

ワークスペース全体を常時検証し、ヘッダに件数バッジを出す（error と warning を計上）。

- **共用データモデル:** `ModIdIndex`（modId → 提供ファイル。`provides` と JiJ を含む）と `isSatisfied(projectId)` は §8.6 と**単一の実装を共用**する（MUST）。`modIdMap`（projectId → modId\[\]）は Modrinth 束縛済みファイルの JAR から modId を取り、学習・永続する。
- **Modrinth 層（`projectId`）:** 同一 project の重複導入、欠落している `required`（`isSatisfied` で判定）、同時に有効な `incompatible`。
- **ローダー層（`modId`）:** `ModIdIndex` を使い、重複 modId と欠落依存（Fabric・Quilt は `depends`、Forge・NeoForge は `mods.toml` の必須依存）を検出する。ローダー内蔵の ID（閉じた集合: `minecraft`、`java`、`fabricloader`、`quilt_loader`、`forge`、`neoforge`）は提供済みとして除外する。**バージョン範囲は、要求元のメタから範囲が読み取れる場合に限り照合する**（§8.6-3 と同一の検証ロジックを単一実装で共用する）。照合できた範囲から外れる構成は **error**、範囲が読めず検証できない構成は **warning** とし、範囲を宣言していない依存は **info** とする（重大度は下記のとおり）。
- **`required` な project P が満たされる条件:** (i) P に束縛された有効なファイルがある、(ii) `modIdMap[P]` の modId を提供する未識別の有効な JAR がある、(iii) ユーザーが `MARK_SATISFIED(P)` で「導入済みとして扱う」を選んだ、のいずれか。
- 満たされないが Unknown の JAR が存在する場合は、重大度を warning から **info（「不明な JAR が満たしている可能性」）** に下げ、誤警告を抑える。
- **重大度:** **error**＝同時に有効な `incompatible`、ローダー層の欠落依存、重複 modId、**検証可能でかつ範囲外のバージョン構成**（起動時クラッシュの主要因のため、これより軽い扱いにしない）。**warning**＝Modrinth 層の欠落 `required`、重複 project、**範囲が読めず検証不能な構成**。**info**＝同梱の重複、不明な JAR が満たす可能性、範囲を宣言していない依存。
- **未取得 `remote` ファイルの重大度（UC-3）:** `remote` はバイト列を持たないため、**要求元の JAR メタを取得するまでは modId による欠落依存の検証ができない（§8.6-3 の検証不能）。** その場合は error にせず「未取得（検証不能）」として warning / info で扱い、**UC-3 の `.mrpack` 再インポートでは既定として許容する**（§8.6）。取得後は通常どおり modId で再診断する。

## 9. 同期・エクスポート

### 9.1 フォルダ直接同期（`SyncTransactionManager` / Mode A 専用）（FR-11a / FR-11b）

**保証の範囲（誇張しない）:** FSA にはフォルダをまたぐアトミックな書込が無い。本機能が保証するのは「**検証済みのデータだけを書き、失敗・強制終了の後でも元に戻せること**」であり、複数ファイルの瞬間的なアトミック性は保証しない。単一ファイルの書込は `createWritable()` のスワップ書込（`close()` で確定）を使い、途中状態を読み手に見せない。

**書込の前提:** ゲームルート直下に `.mvault/tx/<txId>/` を作る（T1）。ジャーナルとディレクトリ退避（`retired/`）をここに置く（**ファイル原本の複製は L1（§11.3）が直前世代として保持し、保持できない場合のみ T1 `orig/` に置き、フェーズ 6 で CAS へ昇格する**。フェーズ 4・6 を参照）。`.mvault/` は Minecraft に無害で、既定ではエクスポートから除外される。

**FR-11a 簡易書込（M2・P0）:** `mods/` の追加・上書き・削除（UC-1 の一括更新を含む）は、**N 件の操作を 1 つの `APPLY_BATCH` とし、1 トランザクションで適用する**（N 個の独立トランザクションに分割しない）。使用するのはフェーズ 1（前提確認）・3（競合検知）・4（**L1 直前世代の退避。`orig/` コピーは L1 が当該パスを保持できない場合のフォールバックのみ**。ディレクトリ退避 `retired/` は行わない）・5（コミットと Base rebase）・6（補償と復元元 → CAS 昇格）および write-ahead ジャーナルである。新規ダウンロードを伴う追加は、**取得時に SEC-DL のステージング検証（SHA-512 照合）を完了させたファイルのみ**を適用対象にする。**適用は全件成功か全件中止**とし、部分適用で起動不能な構成を作らない（この保証は**復旧完了後の状態**についてのもの。FSA には複数ファイルをまたぐ瞬間的なアトミック性が無いため、クラッシュから次回起動時の復旧までの間は部分状態であり得る。この間、該当インスタンスへの追加の適用は拒否する。§9.1）。依存閉包単位の進捗表示と選択的スキップ（フェーズ 3 のスキップ）は FR-11b（M3）の範囲とし、M2 では中止のみを選ぶ。UC-1 の「反映（書込）」は本 FR-11a で M2 までに完了する。

**フェーズ（全 6 段階）**

| # | フェーズ | 内容 | 失敗時 |
| :-- | :-- | :-- | :-- |
| 1 | 計画 | Overlay と Base から `SyncPlan`（§4.3）を生成する。**未走査サブツリーを含む場合は §7.2 の強制走査を先に行い**、対象外のフォルダに触れないことを検証する。差分の確認モーダルを出す | 中止（書込なし） |
| 2 | ステージング | 必要な新規・更新ファイルを CDN から OPFS へ取得し、サイズと SHA-512 を**全件検証**する（§5.5）。空き容量は `navigator.storage.estimate()` と書込失敗で判定する | 中止（書込なし） |
| 3 | ロックと競合検知 | インスタンスの排他ロック（§4.6）の保持を再確認する。対象ファイルの現在の `size` / `lastModified` を再取得し、Base と不一致なら「外部変更を検知」で **強制上書き／依存閉包ごとスキップ／中止** を選ばせる（**「スキップ」は1ファイル単位ではなく、当該ファイルを更新対象に含む依存閉包（§8.6 の解決結果）全体のスキップとする。部分適用で起動不能な構成を作らない**）。Minecraft が起動中でないかを**簡易推定**して確認を促す（`session.lock` と `logs/latest.log` の mtime が 5 分以内なら「起動中の可能性」と表示。確定検出ではないため、**表示のみ**に使い、実行の可否判断はユーザーに委ねる） | 中止 |
| 4 | 原本退避とジャーナル | 上書き・削除の対象について、**退避の目的を 2 つに分ける**。(a) **トランザクション中の原本退避:** **§11.3 の自動作成タイミング (b)（更新バッチの適用直前）に相当する L1 直前世代の退避を先に実行し、これが当該パスのロールバック元を兼ねる（L1 も T1 の `.mvault/` 配下にあり、§2.5 の「復旧に必須の情報はここだけに置く」に従う）。** L1 が当該パスの直前世代を保持できない場合（L1 の書込失敗、L1 未作成のビルド）に限って、`kind: 'source'` の実体を **T1 の `.mvault/tx/<txId>/orig/` へコピー**する（フォールバック）。**原本（L1 または `orig/`）はフェーズ 6 の完了まで保持する**（CAS への昇格はフェーズ 6）。(b) **ディレクトリの原子的退避:** ディレクトリの削除・リネームは、同一ボリューム内の **rename** で `.mvault/tx/<txId>/retired/` へ退避し、**コピーしない**（目的は実行中の原子性・競合防止であり、(a) の原本コピーとは別。サイズ検証は rename 後の存在確認で行う。rename が使えない場合のみコピーし、NFR-P8 の対象外である旨をレポートに明記）。成功確認後、`retired/` の内容は `.mvault/backup/`（§11.3 の世代）へ rename するか削除する（設定）。ジャーナル（実行する操作の意図。各操作の `expectedBefore` を含む）を**先に**書き、**T1 の `journal.json` への追記が完了することを確認してから操作に着手する**（write-ahead。§9.1）。各操作の状態を次のジャーナルの状態遷移に従って追記する。`beforeunload` ガードを有効にする | 中止（退避分を掃除。復元元（L1 / `orig/`）と `retired/` から復元） |
| 5 | コミット | `SyncPlan` を §4.3 の実行順序に従って実行する（rename・delete・create・update。ディレクトリは §4.3 の展開規則に従う）。各操作の後にジャーナルへ `done` を記録する。**完了時に Base を実ディスクの新スナップショットへ再定義（rebase、`REBASE` コマンドとして記録）し、Overlay をクリアする。NodeId の継承は §4.1 の規則に従う: 操作済みノードは SyncPlan の対応を引き継ぎ（内容照合しない）、未操作ノードは内容 CAS で照合する（外部変更の検出のみ）**。これにより次回のフェーズ 3 が自分の書込を外部変更と誤検知せず、更新後も `pinned`・`MARK_SATISFIED`・逆コマンドが同じ NodeId に残る | フェーズ 6 へ |
| 6 | 補償ロールバック／完了 | 失敗時はジャーナルを**逆順**にたどり、作成したファイルを削除し、**復元元（L1 の直前世代、なければ `orig/`）と `retired/` から復元**する（T1 と L1 が復旧の根拠、§2.5）。**成功時は復元元の内容を CAS へ登録して Undo 用に昇格**（該当ノードの `ContentRef` を `cas` に変更。§4.4。L1 が当該パスを保持する場合は L1 ファイルを退避元として CAS に登録し、L1 は世代として保持する）し、`orig/` がある場合は削除してから `.mvault/tx/<txId>/` を削除する（設定により `.mvault/backup/` に原本を残す）。結果レポートを表示する | レポートと手動復旧の手順を表示 |

**ジャーナルの状態遷移（MUST）:** 各操作は `pending`（計画への記録）→ `in_progress`（着手直前の追記）→ `done`（完了直後の追記）の3状態を遷移する。

- 復旧時、`in_progress` のままの操作は「実行中の操作」または「実行前の操作」のどちらで落ちたかを区別できないため、**その操作を冪等な単位として再処理する**: 作成操作は「存在し、サイズ・ハッシュが一致すれば done」、「不一致なら破棄して再実行」。削除操作は「存在しなければ done」。コピー操作は「一時名経由でやり直す」。
- FR-11a の「適用は全件成功か全件中止」は、フェーズ 6 の補償と Base rebase が成立する範囲でのみ許される（依存閉包単位の部分スキップは FR-11b）。
- **ロールバック自体の途中再クラッシュにも冪等**: 補償操作（作成済みの削除、原本の復元）は「対象が無い＝成功」「ある＝上書きしてから成功」として再実行できる。

**クラッシュ復旧（NFR-R1。M2 から実装、§13.1）:** 起動時とインスタンスを開く時に、**T1 の `.mvault/tx/*/journal.json` を復旧の唯一の根拠として検証する**（§2.5 の「復旧に必須の情報はここだけに置く」に従い、IndexedDB は復旧の可否判定に用いない）。検証結果の扱い（閉じた集合）:

1. **ジャーナルが無い** → 未完了トランザクションなし。通常起動する。
2. **ジャーナルが妥当** → 復旧ダイアログを自動で出す（下記の選択肢）。妥当性の定義（MUST）は次のとおり。
   - **スキーマ:** `journal.json` は JSON Lines 形式（1 行 1 エントリ）とし、先頭行はヘッダ（`txId`・`createdAt`・`appVersion`）、2 行目以降は操作の登録（`opId`・`kind: create | update | delete | rename | copy`・`path`・`expectedBefore`）と状態遷移（`state: pending | in_progress | done`、`seq` は行連番）を表す。`expectedBefore` は**操作直前の対象の状態**（SHA-512 か「不在」）。**ユーザーに提示する操作一覧は登録された操作の全件で、スキーマが開示の完全性を保証する**。
   - **整合性:** 必須項目が揃うこと、`path` がすべて PathGuard を通ること、`state` が3状態の集合内であること、`seq` が欠けないこと。**末尾の行だけが壊れたジャーナル（アペンド中のクラッシュ）は、最後の完全な行までを採用して再構成する**（先頭側は壊れない）。
3. **ジャーナルが不正**（必須項目の欠落、`path` の PathGuard 違反、`seq` の欠落、再構成不能な破損）→ **復旧を実行せず表示のみとする**（§5.1。読み取り専用で内容を提示し、必要ならエクスポートを促す。他人から受け取ったフォルダに偽のジャーナルが入っていても、ルート内のファイルを削除・上書きしないための必須対策）。

**実行ガード（MUST）:** 復旧のどの選択肢も、実行前に**全操作について `expectedBefore` と root 現物の一致を PathGuard 再検証とともに確認する**。**続行は一致しない操作を実行せず（skip）レポートに明記する。ロールバックは一致するパスを復元し、一致しないパス（途中状態を含む）は一覧に「現在状態が記録と一致しない」と明示した上で、ユーザーの確認を得た場合に限って復元元で上書きする。** 自分のクラッシュからの復旧では一致が成立し、他人のフォルダの偽ジャーナルは自分のファイルの状態を知り得ないため、対象の削除・上書きがこの一致確認と明示確認で停止する。`expectedBefore` が「不在」の操作は、対象が本当に不在のときのみ実行する。

**インスタンス登録（§4.6）の使い所:** 登録の有無は**復旧可否を決めない**（復旧は常に T1 単独で決める）。登録と一致しないフォルダ（新規ブラウザで開いたものや外部から受け取ったもの）に対しては、**破壊的操作（削除・上書き）を含む場合に限り、対象パスと種別を列挙した追加確認を要求する**（自動実行はしない）。

妥当と判定された未完了トランザクションは他の操作より先に復旧ダイアログを出す。選択肢は次のとおり。

- **ロールバック（既定）:** 復元元（L1 / `orig/`）と `retired/` から復元する（実行ガードのとおり）。
- **続行（ジャーナルの残りを再実行）:** 次の**全条件を再検証できる場合のみ**有効にする。(i) 当該 tx の T1 ステージング（`.mvault/tx/<txId>/` の `orig/` または L1 直前世代）が存在する、(ii) 実行ガード（全操作の `expectedBefore` 一致）が通る、(iii) 前回の失敗理由（ファイルロックを含む）が解消している。1 つでも検証できない場合は続行ボタンを無効化し、ロールバックを推奨する。
- **無視（非推奨）**

**クラッシュから復旧までの部分状態:** FSA に複数ファイルをまたぐ瞬間的なアトミック性はないため、**クラッシュから次回起動時の復旧までの間、ディスク上は部分状態であり、Minecraft が起動され得る**。ツールはこの間、該当インスタンスへの追加の適用をすべて拒否し、復旧ダイアログを先に処理する。FR-11a の「全件成功か全件中止」は**復旧完了後の状態**についての保証である。


**ファイルロックによる書込失敗:** Windows では、他のプロセスが開いているファイルの書込・削除が `NoModificationAllowedError`、`InvalidModificationError` で失敗する。これらを「ロック中」に分類し、リトライ（最大 3 回・間隔 1 秒）しても失敗なら、その操作を失敗としてフェーズ 6 へ移り、レポートにファイル名を明記する。

### 9.2 通常 ZIP エクスポート（FR-08）

- **モード:** 軽量パック（`saves/`、`logs/`、`crash-reports/`、`screenshots/`、`.fabric/`、`cache/`、`.mvault/` を除外）／フルバックアップ（`.mvault/` のみ除外）。**未走査サブツリーを含む場合は出力前に強制走査する（§7.2）。**
- **圧縮方針:** `.jar`・`.zip`・`.png` を含む**既に圧縮済みのファイルは Deflate せず STORE（`passThrough: "compressed"`）で格納する**。テキストのみ Deflate する（NFR-P6 の達成条件）。
- **メモリに依存しない書出:** ZIP は `zip-write.worker.ts` の中で OPFS の一時ファイル（`createSyncAccessHandle`。同時オープン数は §2.1 の `opfsSyncAccessMaxHandles` の実測値を上限とする）へ書き、完了後に `getFile()` で得た `File` を `<a download>` で渡す。**`showSaveFilePicker` が使える環境（Chromium 系）では、OPFS を経由せず `FileSystemWritableFileStream` へ直接書き出す**（二重書込によるディスク・時間の倍増を避ける）。`opfsSyncAccess` が偽の環境では Blob 方式へフォールバックし、`MemoryBudget`（§6.3）を超える見込みなら**事前に拒否**して、「`.mrpack` 出力」または「分割 ZIP」を提案する。
- **分割 ZIP の形式:** **1 件の ZIP を拡張子分割（`.z01` 形式）する方式は採用しない**（単一 ZIP の構造上、ストリーム途中で分割できない）。分割は**複数の独立した通常 ZIP**（`<名前>-part1.zip`、`<名前>-part2.zip`、…。各 1 GiB 以下）として出力し、**各パートは自己完結して再インポート可能**とする。
- **OPFS 一時ファイルの GC（MUST）:** `<a download>` は完了を JS に通知しないため、一時ファイルは「次回起動時」または「出力から 24 時間経過時」のいずれかで削除する。`beforeunload` では削除しない（数 GB のダウンロードが中断するため）。`URL.createObjectURL` はリンククリック後 10 分で `revokeObjectURL` する。
- 新規・更新分は CDN から並列数を制限して取得して SHA-512 を検証し、既存分は元の参照（`File`、ZIP エントリ）をストリームコピーする。出力する全パスを PathGuard（書込・出力基準）で再検証する。

### 9.3 `.mrpack` エクスポート（FR-08, FR-10）

1. **`modrinth.index.json`:** `formatVersion: 1`、`game: 'minecraft'`、`name`、`versionId`、`summary`。`dependencies` は `minecraft` と、ローダー種別に応じた `fabric-loader`・`quilt-loader`・`forge`・`neoforge` のキーとバージョン。**ローダーバージョンが `null` の場合は、出力前のダイアログで入力を必須とする**（公式メタ API による補完は P2）。
2. **`files[]`:** Modrinth 束縛済みのファイルだけを載せる。**採用ファイルは `selectPrimaryFile()`（§4.5）の規則に従う。** `hashes.sha1` と `hashes.sha512` は**どちらも Modrinth 応答の値を記録**し（再計算しない）、`downloads`（`cdn.modrinth.com` の URL）、`fileSize`、インポート元の `env` を保持する（**インポート元の env が不明（フォルダ／ZIP 由来）の場合は `env` を付けない**。推定しない）。**未束縛のファイルは `files[]` に載せず、取得は §5.5 の経路に統一する:** 検証済み hash（`hashes.sha1` / `hashes.sha512`）と許可ホスト（§5.5）の URL を持つものは `remote` として取り込み、**`cdn.modrinth.com` の URL は自動 DL の対象とし、許可ホストのうち CDN 以外は手動取得リスト（FR-10）に置く**（hash が無い、または許可外ホストのものは、同じリストで URL の登録から始まる）。エクスポートの場面で未取得分を自動取得する場合も §5.5 の許可ホストと SEC-DL の検証に限る。未取得分の扱いは 4. の経路と同一になる（overrides に格納してバイト列の手動取得を強制しない。ラウンドトリップ保証の維持）。
3. **overrides の 3 層:** **保持を選択した** Unknown のファイル（`unknownState: 'keep'`。4 フォルダ内のものを含む）と、4 フォルダ以外の保持ファイルを、それぞれの `scope`（既定は `overrides`）に従って `overrides/`・`client-overrides/`・`server-overrides/` へ格納する（**同梱の可否は 5. の再配布確認が優先**。保持していても、エクスポート時の既定は 5. のとおり）。**既定の除外プリセット:** `saves/`、`logs/`、`crash-reports/`、`screenshots/`、`.fabric/`、`cache/`、`.mvault/`（チェックで解除できる）。`.jar.disabled` は既定で「除外」とし、「`overrides/` に含める」も選べる。
4. **未取得 `remote` ファイルの扱い（MUST）:** 手動取得リスト（FR-10）で未取得の `remote` ファイルが残る場合、バイト列が無く `overrides/` に入れられないため**再出力は完了できない**。出力ダイアログで未取得ファイルを列挙し、次のいずれかを選ばせる。(a) 取得してから出力（**既定**）、(b) 除外して出力（除外一覧を提示）。中止は常に選択可能。
5. **再配布の安全装置（MUST）:** **取得元が不明のバイト列**（未登録のダウンロード先を持つもの）を `overrides/` に含める既定は**除外**とする。対象はこれに限る: ユーザーが本ツールで作成・編集したファイル（`config/`・`options.txt`）と、インポート元の `.mrpack` に**元から含まれていた `overrides/` 配下のファイル**は、保持の既定（§1.4）に従い同梱する（**UC-3 で `overrides/config/` が欠落しない**）。対象ファイルを同梱するチェック時は「再配布権利を確認できていないファイルが含まれます（§10.5）」の警告を表示する（3. の `scope` 決定はこのチェックが済んだファイルにのみ適用される）。
6. **最終検証:** 全エントリを PathGuard（出力基準）で再検証し、生成した `.mrpack` を自己再インポートして `files[]` の件数・ハッシュ・`env`・`scope` の一致を**自動で検査**してから、ダウンロードを許可する（P1）。
## 10. ライセンス・法務

### 10.1 依存ライセンスの方針

- 自前で配布するコードのライセンスは M0 で決定し、`LICENSE` に記載する（拡張点: AGPL との兼ね合いは §10.4）。
- npm 依存は `license-checker` を使って**ライセンス台帳（§10.5）**を CI で生成する。**コピーレフトかつ配布義務が重いライセンス（AGPL-3.0、SSPL、BUSL）**を検出した場合は、そのままではマージしない。**§10.4 の分離構成を「例外として自動的に許可する」規定は採用しない:** 分離構成があっても導入は法的確認の後のみで、確認前は導入しない。
- `bun ci`（frozen-lockfile）と `trustedDependencies` 許可制で導入し、`bun audit --audit-level=high` でブロックする（§3.2・§5.2）。

### 10.2 ユーザーファイルの取り扱い

- インスタンス内の Mod・パック・ワールドは**ユーザーのローカル資産**であり、本ツールは閲覧・編集・エクスポートのみを行う。ユーザーが本ツールから生成した `.mrpack` / ZIP の**再配布可否はユーザーの責任**とし、エクスポート画面にその旨を表示する（SHOULD）。

### 10.3 Modrinth 規約との整合

- Modrinth API の利用（UA 要件、レート制限）、CDN からの取得、`.mrpack` の再配布に関する規約本文は **M0 で一次確認**し、`docs/research/MODRINTH_TERMS_RESEARCH.md` に記録する（§15.2-5）。本書の §5.5・§8.1・§9.3 は現時点で得ている事実に基づく。

### 10.4 AGPL-3.0 ライブラリの分離方針（`Schem-at/schematic-renderer`）

- M6 の Schematic 3D ビューアが使う `Schem-at/schematic-renderer` は **AGPL-3.0** である。
- 方針（MUST）:
  1. 3D ビューアは**機能フラグ＋遅延チャンク（別 chunk）**としてのみ読み込み、既定では無効（P2 のため起動時に読み込まない）。
  2. AGPL 対象コードは `src/features/viewers/schematic3d/` に隔離し、本体のライブラリから **AGPL 対象外の公開 API 経由でのみ**依存する（層規則 §3.1 と併せて CI で検査）。
  3. 配布時はライセンス台帳（§10.5）に AGPL 対象とそのソース提供先を明記する。**法的整理（ソース提供体制の確定）が完了するまで M6 はリリースしない**。
  4. 代替ライブラリへの差し替えは拡張点とする。
  5. **分離は法的免責を保証しない:** 上の機能フラグ・別 chunk・API 分離は**技術的分離の記録**に過ぎず、AGPL-3.0 の適用範囲（集成果物の解釈）について法的判断を保証しない。**M6 の前に法務確認を行い、結論（確認元・日付・根拠）を §15.1 に記録する。未確認のまま M6 はリリースしない。**

### 10.5 ライセンス台帳と旧フォーマットの扱い

- **ライセンス台帳:** CI で全依存のライセンス一覧を `docs/arch/licenses.md` に生成し、ビルド成果物に同梱する（設定画面から閲覧可能）。AGPL-3.0・SSPL・BUSL の検出結果は §10.1 に従う。
- **旧 `.schematic`（MCEdit 互換形式）:** Litematica・WorldEdit の旧形式ファイル（WorldEdit 7 は読取専用）。閲覧のみ対応（M6、FR-22）。**編集はしない（置換・生成の対象外、書き出しは `.schem` / `.nbt`）。** 閲覧機能（素材リスト・コンテナ分析・ステップ表示・レッドストーン比率・3D 表示）は他形式と同様に使える。
- **ブロック ID → アイテム変換:** 素材集計でブロック ID をアイテム名に変換する静的テーブルを `block-item-map.json` として同梱し、**アプリ更新で配布**する（`pack-formats.json` と同じ配布経路）。未知の ID は「不明なブロック」として集計に残し、破棄しない。

## 11. 履歴・バックアップ

### 11.1 操作履歴と Undo（FR-16）

- 履歴の実体は EventLog（§4.4）である。保持上限は 5,000 件または 30 日。超過分は古い順にロールアップする（定義は §4.4）。
- Undo / Redo は逆コマンド列を逆順に適用する。`APPLY_BATCH` は 1 単位。
- 同期（§9.1）を跨いだ Undo は、フェーズ 6 の復元元 → `cas` 昇格（§9.1。復元元は L1 の直前世代、なければ `orig/`）により成立する。昇格済みでも CAS blob が GC 済みの場合は、復元不能として「元のファイルは既に削除されています」と表示する（MUST NOT: 存在しない前提で上書きする）。**OPFS がブラウザに消された場合（§2.5）も同様に復元不能とし、その旨を明示する。** Mode A では L1 バックアップ（§11.3）が最後の復元経路となる。

### 11.2 復元と状態エクスポート（FR-19）

- **Mode A:** 復元は Undo（EventLog）とバックアップ復元（§11.4）の2経路。バックアップ復元は §9.1 のトランザクション機構を流用する。
- **Mode B:** 履歴・Undo はベストエフォート。`.mvault-session.json` に「状態のエクスポート」（インスタンスメタ、VFS の Overlay、EventLog 冒頭）を書き出し、同一オリジンに再インポートすると復元できる。エクスポート内容にはファイル本体が含まれない（Mode B は元データ不変のため）。

### 11.3 段階的バックアップ（FR-17, FR-23）

**保存先:** Mode A ではゲームルート直下の `.mvault/backup/`（T1）。**Mode B では OPFS の `mvault-backup/`** に保存する（Mode B は元データ不変のため「復旧に必須」な情報を生まない。OPFS は消され得るため、§2.5 の警告と `.mvault-session.json`（FR-19）によるエクスポートを併用する）。Mode A でも復旧に必須の情報を T2 / T3 だけに置かない（§2.5）。

**構成（L1 マニフェスト方式）:**

- 各世代は `.mvault/backup/<世代ID>/` に**差分ファイル**として保存し、直近世代からの変更分のみを書き込む。
- マニフェスト `.mvault/backup/manifest.json`（**L1**）に、世代ごとの日時・理由・ファイル一覧（相対パス、`sha512`、サイズ）・前世代 ID を記録する。復元はマニフェストを起点に世代をたどる。
- **世代の保持（既定、設定で変更可）:** 手動世代は10 件、日次世代は 30 日分、週次世代は 12 週分。上限超過分は古い順に削除する。
- **容量上限:** 既定は 10 GiB。超過時は最古の日次→週次の順に削除する。マニフェストには削除済み世代の記録を残す（参照切れをユーザーに見せるため）。
- **L1（直前世代）の対象範囲:** 直前世代が保持するのは**「上書き・削除されたファイルの元内容」だけ**（復元に必要な最小限、§11.4）。全ファイルの複製は行わない。この範囲が NFR-P9（書き込み増分の 3 倍以下）の前提になる。
- **L1 と `orig/`・CAS の関係（トランザクションの退避元の定義）:** L1 は**トランザクション中の退避元を兼ねる**（自動作成タイミング (b)＝フェーズ 4、§9.1）。上書き・削除の直前に L1 へ退避するため、同じ内容を `orig/` にも複製する必要はなく、**`orig/` へのコピーは L1 が当該パスの直前世代を保持できない場合のフォールバックに限る。** トランザクション完了時、復元元の内容は CAS へ登録される（§9.1 フェーズ 6）。**持久コピーは L1 と CAS の 2 つに限られ、NFR-P9 の分子（書き込み回数）はこの 2 回と、フォールバック時にのみ発生する `orig/` コピーで数える。** `orig/` は commit で消える一時コピーである。

**自動作成タイミング（閉じた集合）:** (a) 移行ウィザードの確定直前（§8.4）、(b) 更新バッチの適用直前、(c) 手動バックアップ操作、(d) 大規模削除（100 ファイル超）の実行直前。

**M2 からの最小実装（必須）:** 自動作成 (a)・(b) は **直前世代 1 件＋マニフェスト（L1 最小バックアップ）** のみを M2 から必須とする（FR-11a の適用と FR-24（移行の確定適用）の前提。MVP がバックアップなしで上書き書込を出荷しないようにするため）。**復元（§11.4 の単一ファイル復元と直前世代の復元）も M2 から必須とする**（作るだけのバックアップは復旧の経路にならないため）。日次・週次の世代管理と容量上限（本節の残り、**FR-23**）は M5 とする。

**注意の明示:** バックアップは `.mvault/` 配下にあり、**ユーザーが `.mvault/` を削除すれば消える**。オフラインで別の媒体に退避する機能は拡張点とする。

### 11.4 復元操作

- **M2 から必須（§13.1）:** 下の「単一ファイル復元」と「直前世代の復元」（直前世代 1 件だけを対象とした世代復元）。世代一括復元（全世代のたどり）は M5（FR-23）とする。
- **単一ファイル復元:** エクスプローラーから世代を選んで復元（`UPDATE_CONTENT` として適用し、Undo 可能にする）。
- **世代一括復元:** 選択した世代の差分を §9.1 のトランザクション（フェーズ 1〜6）で適用する。適用前に差分プレビューを出す。
- 復元も書込のため、フェーズ 3 の外部変更検知・フェーズ 4 の原本退避がそのまま適用される。

## 12. P1 機能の詳細仕様

> 本章の各機能は、§16 のウィンドウサイズクラス（compact / medium / expanded）に従って表示形態を切り替える（NFR-D1）。§16.2 の表に書かれた組合せ以外のレイアウトを勝手に追加しない。

### 12.1 複数インスタンス（FR-15）

- インスタンス（`InstanceWorkspace`、§4.5）は IndexedDB の `instances` に永続化し、サイドバーから切替える。
- **排他:** 1 タブで書き込み可能なインスタンスは 1 件（`mvault:instance:<id>` ロック、§4.6）。別インスタンスを開いてもロックは干渉しない。同一インスタンスを別タブで開いた場合は閲覧専用。
- **新規:** 空インスタンス（`sourceType: 'empty'`）を作り、`mods/` を後から追加できる。ゲームルート未確定の空インスタンスは `.mrpack` 出力のみ可能。
- **削除:** インスタンスメタの削除と、ハンドル参照の解放を行う。**ユーザーのファイルは削除しない**（確認ダイアログで明示）。

### 12.2 3 ペインエクスプローラーと `.jar.disabled` 切替（FR-12）

- **レイアウト:** 左ペイン＝ディレクトリツリー（遅延展開）、中央ペイン＝選択フォルダのファイル一覧（仮想スクロール、NFR-P5）、右ペイン＝プレビュー（テキスト・画像・ログ・NBT・Schematic）。
- **中央ペインの機能:** 絞り込み検索（パス・ファイル名・Mod 名）、カテゴリフィルタ（4 フォルダ）、識別状態バッジ（識別済み／Unknown／無効化中）、ソート（名前・サイズ・更新日時・識別状態）。
- **`.jar.disabled` 切替:** 一覧とコンテキストメニューから `SET_ENABLED` を実行し、ファイル名の接尾辞を切り替える（§4.2 の導出規則）。無効化中の Mod は更新チェックの対象に含める（§7.4-3）。
- **操作:** ドラッグでの移動（`MOVE`）、右クリックで新規作成・削除・リネーム。すべて `VfsCommandBus` 経由（AR-4）。
- **走査の遅延:** `saves/`・`screenshots/`・`logs/` はツリーで開いた時点で `LOAD_SUBTREE`（§7.2）。

### 12.3 ワールド別データパック管理（FR-13）

- **ワールドの定義:** `level.dat` を含むディレクトリ（`saves/<world>/`）。ワールド選択は §8.5 の配置規則と共用。
- **一覧:** `saves/<world>/datapacks/` の ZIP・フォルダを列挙し、`pack.mcmeta`（§8.3）の説明と format 範囲を表示する。
- **無効化方式（確定）:**
  - **ZIP:** `*.zip` → `*.zip.disabled` へのリネーム（`SET_ENABLED`）。拡張子が `zip` でなくなるためバニラは読み込まない。
  - **フォルダ形式:** `datapacks/` の**外**（`saves/<world>/datapacks.disabled/<名前>`）への移動（`MOVE`）。`pack.mcmeta` を含むフォルダは残置したままでは読み込まれるため。
  - **in-game で無効化されたパック:** `level.dat` の `Data.DataPacks.Disabled`（`file/<名前>`）を**読み取り専用で表示**し、「ゲーム内で無効化中」とバッジを付ける。**`level.dat` の書込は行わない**（§1.3 の非目標と整合。ユーザーが有効化したい場合はゲーム内操作を案内する）。
  - **有効/無効とロード順の一次資料（Minecraft Wiki）:** 有効/無効とロード順は `level.dat` の `Data.DataPacks.Enabled`（既定 `vanilla`）と `Data.DataPacks.Disabled` に保存され、ゲーム内 `/datapack` コマンドでも切替できる。**本ツールはいずれも読み取り専用表示**に限る（書込は行わない。上の in-game 項目と同じ方針）。データパックの形式はフォルダまたは `.zip`（ルートに `pack.mcmeta` 必須）で、壊れたパックはセーフモード扱いになる（出典: 付録 B-F10）。
- **削除:** ファイルの削除（`DELETE`）。**削除前の確認ダイアログには対象のファイル名を示し、「パック内容の影響範囲は判定できません」の注意書きを添える**（本ツールはパック内容を解釈しないため、影響範囲そのものの警告は行わない。SHOULD）。

### 12.4 コンフィグ／スクリプトエディタ（FR-14）

- **対象:** `config/`・ルート直下の `options.txt`・`server.properties`・`kubejs/`（遅延走査）配下のテキスト。対象拡張子は閉じた集合: `.toml` `.json` `.json5` `.cfg` `.conf` `.ini` `.txt` `.properties` `.js` `.zs` `.yaml` `.yml`。
- **エディタ:** `@uiw/react-codemirror` を遅延チャンクで読込（NFR-P7）。`smol-toml` / `json5` で構文検証し、エラーを行番号に表示する（SHOULD）。
- **サイズ制限:** 32 MiB（§5.4）。超過時は閲覧不可とし、先頭・末尾のみ表示する。
- **保存:** `EDIT_FILE` コマンド。Mode A ではディスクへ反映（同期は即時 or差分蓄積の設定）。Mode B では Overlay のみ変更し、`.mvault-session.json`（§11.2）で退避。
- **文字コードと改行の保持（MUST）:** 読み込み時のバイト列を保持し、**BOM・改行コード（CRLF / LF）・推定文字コードを復元して**書く。既定の推定は UTF-8 とし、`.properties`（ISO-8859-1 / UTF-8）とログ（UTF-8 / CP932）は**開く前にユーザーへ確認**し、選択した文字コードで開く。判定不能な場合は UTF-8 で開き、文字化けを警告表示する。

### 12.5 ログビューア（FR-14）

- **対象:** `logs/latest.log`、日付付きローテートログ（例: `logs/2026-01-01-1.log`）、`crash-reports/` のテキスト。
- **描画:** テキストノードのみ。制御文字と ANSI エスケープシーケンスを除去してから表示する（§5.2）。行単位のフィルタ（`ERROR` / `WARN` / `INFO`）、エラー行のハイライト。
- **サイズ制限:** 32 MiB（§5.4）。超過時は先頭 1 MiB と末尾 1 MiB を表示する。
- **追従:** 末尾追従のトグル。Mode A ではファイルの外部更新を再読込ボタンで反映する。

### 12.6 PWA（FR-18）

- `vite-plugin-pwa` で登録。**Service Worker がキャッシュするものは同一オリジンのビルド成果物のみ**（§5.2）。Modrinth API・CDN の応答はキャッシュしない。
- オフラインで可能な操作の集合は §2.4 と同一。オフライン時は「オフライン中」バナーを出し、オンライン必須操作をガードする。
- アプリ更新時は再読み込みを促すダイアログを出す（SHOULD）。ハッシュキャッシュや EventLog のスキーマ変更は §4.6 のマイグレーションに従う。
- ホーム画面追加（iOS）を設定画面から案内し、ストレージ永続化の状態（§2.5）と併せて表示する。

### 12.7 スクリーンショット・NBT・Schematic（FR-20, FR-21, FR-22。M6・P2）

- **共通:** 機能フラグ（既定 OFF）＋遅延チャンク。有効化した場合のみ §10.4 の AGPL チャンクを読む。
- **スクリーンショットギャラリー（FR-20）:** `screenshots/` の遅延走査、サムネイルグリッド（仮想スクロール）、フルビュー、ファイル名の日時ソート。
- **NBT ビューア（FR-21）:** `prismarine-nbt` でパースし、ツリー表示。**編集は行わない**（§1.3 非目標）。`servers.dat` のみ限定編集（`EDIT_FILE`）。32 MiB 超は閲覧不可。
- **Schematic 3D ビューア（FR-22）:** **Litematica と WorldEdit が保存する Schematic の置いてあるフォルダと、Java 構造ブロックの `.nbt` を読み込む。** 対象拡張子は閉じた集合: `.litematic`（Litematica のネイティブ形式）、`.schem`（WorldEdit 7 の Sponge schematic。形式は `sponge.1`〜`sponge.3`）、`.schematic`（MCEdit 互換の旧形式。WorldEdit 7 は読取専用で書けない）、`.nbt`（Java 構造ブロック形式。付録 B-F23）。`.mcstructure`（Bedrock）は対象外とする（本書は Java Edition）。解析はすべて端末内で行い、ファイルを外部へ送信しない（§5.6）。
  - **読むフォルダ（候補の閉じた集合）:** 選択したゲームルート（§7.1）を基準に、(a) `schematics/`（Litematica の既定。標準ランチャーでは `.minecraft/schematics/`、Prism や MultiMC のようなインスタンスランチャーではインスタンスごとのゲームフォルダ直下にあり、**ゲームルートはランチャーとインスタンスによって異なる**。Litematica はこのフォルダから4形式すべてを読み込む）、(b) `config/worldedit/schematics/`（WorldEdit のモッド版（Fabric / Forge / NeoForge）の既定。フォルダ名は WorldEdit の設定で変更でき、初回の `//schem save` まで存在しないことがある）、(c) `saves/<世界>/generated/<名前空間>/structure/`（構造ブロックの保存先。旧バージョンは `structures/` であり、候補は両方とする）。**Litematica の `customSchematicBaseDirectory`（Generic、有効化フラグつき）で共通ディレクトリに設定している場合や (a)〜(c) 以外に保存している場合は、ユーザーがフォルダを追加指定できるようにする。** 見つからない候補はスキップし、0 件のときはその旨を表示する（MUST）。
  - **バージョン差への対応:** `.litematic` は内部形式バージョンを持ち、書き込んだビルドより古い読み手はファイルを拒否する（例: 現行の内部形式 v7 を古い Litematica が「unsupported schematic version」で拒否）。本ツールも読めない内部バージョンのファイルは**読み取り失敗としてエラーを表示し、処理を止めない**（MUST）。旧 `.schematic` の 1.13 以前の数値ブロック ID は §10.5 の扱いに従う。コンテナ内のアイテムは 1.20.5 以降の `count` / `components` と、それまでの `Count` / `tag` の両方を読む（付録 B-F24。`DataVersion` とフィールドの有無で判別する）。巨大ファイルは §6.3 の `MemoryBudget` で事前拒否し、読み込み範囲の限定を提案する。
  - **素材リスト（Material list）:** タブは `Total` / `Blocks` / `Entities` / `Items` の4つ（閉じた集合）。`Total` は全種の合計、`Blocks` はブロック種ごとの数、`Entities` はエンティティ種ごとの数、`Items` はコンテナ内のアイテム（下のコンテナ分析）を含む。単位は 1 Stack = 64 個、1 Box = 1,728 個（27 Stack）で換算表示する。行を右クリックすると**無視**（集計と表示から外す。元に戻せる。ファイルは変えない）と**クイックリプレイス**（下の置換と生成へ進む）を選べる。
  - **3D プレビュー:** サムネイルはドラッグで回転、スクロールでズームし、詳細は専用の Web 3D レンダラ（WebGL2。`CapabilityProfile.webgl2` が真の場合のみ）で開く。**テクスチャの出所（閉じた集合）:** ①ユーザーのクライアントの資産ストア（`assets/`）から取得できたテクスチャ、②取得できない場合のマップカラー。**Mojang のテクスチャを本ツールに同梱しない（§10.1）。** 描画方法が不明な Mod ブロックはマップカラーの単色で描画し、表示に失敗しても処理を止めない（MUST）。
  - **コンテナ分析（Container analysis）:** 中身を持つブロック（chest・trapped chest・barrel・shulker box は 27 スロット、hopper は 5 スロット、dispenser・dropper・crafter は 9 スロット。閉じた集合、付録 B-F25）をスロット単位で表示する。スロット番号・アイテム ID・個数・`components`（1.20.5 以降）を示す。
  - **ステップ表示（Step checker）:** 1 ブロック高さのレイヤーを下から順に切り替え、**テクスチャ付き**で確認する。ブロックの `facing`（向き）と上下半分（スラブ・階段・ドアの `half` / `type`）は描画に反映する。レイヤーの選択は「全層」「単一層」「以下」「以上」「範囲」の閉じた集合とする。
  - **レッドストーン比率（Redstone ratio）:** 7 つの統計で「建築物かマシンか」を目安として示す（閉じた集合。参照ツールは7項目を公開していないため本仕様で定義する、付録 B-F22）: (1) 配線（`redstone_wire`）、(2) 信号制御（`repeater`・`comparator`・`calibrated_comparator`）、(3) 可動部（`piston`・`sticky_piston`・`observer`）、(4) 搬送・分配（`hopper`・`dispenser`・`dropper`・`crafter`）、(5) 電源・入力（`redstone_torch`・`redstone_block`・`lever`・`*_button`・`*_pressure_plate`・`daylight_detector`・`sculk_sensor`・`calibrated_sculk_sensor`・`tripwire_hook`・`target`）、(6) 出力・表示（`redstone_lamp`・`note_block`・`powered_rail`・`detector_rail`・`activator_rail`）、(7) 比率（(1)〜(6) の合計 ÷ 非エアブロック総数、%）。これは統計にすぎず、設計の妥当性の判定には使わない。
  - **置換と生成（Replace & generate）:** 編集は読み込んだ**コピー**に対して行い、**元ファイルを上書きしない（MUST）**。(a) **一括置換:** ブロック種 X を Y に置換する。X と Y に**共通して存在するブロック状態プロパティは同じ値を維持**し（例: `facing`・`half`・`type`・`axis`）、Y に無いプロパティは取り除く、Y にしかないプロパティは Y の既定値を使う。(b) **生成:** 実ブロックまたは中空（hollow）の箱（直方体）を指定範囲に生成する。書き出しは `.schem`（Sponge の公開仕様、付録 B-F26）と `.nbt`（Java 構造ブロック形式）の2形式（閉じた集合）に限る。**`.litematic` は公開仕様が無いため書き出し対象外**（置換後の内容は `.schem` / `.nbt` として新規名で保存する）。**`.schematic`（旧形式）は閲覧のみで編集対象外**（§10.5）。保存は常に新規名とし、既存ファイルのパスは指定できない（MUST）。
  - ブロック使用数を集計し（`block-item-map.json` でアイテム名へ変換）、素材リストの `Blocks` カウントと連動する。3D 表示は `Schem-at/schematic-renderer`（AGPL、§10.4）を使う。
## 13. マイルストーン

### 13.1 マイルストーン定義

| マイルストーン | 内容 | 到達条件（exit criteria） |
| :-- | :-- | :-- |
| **M0** | 検証と技術実証 | §15.2 のブロッカー検証を実施する（**先行ゲート M0a＝項目 1・2・4・9 と体制・工数の確定を最初に通し、M1 の着手はその通過を MUST。M0b＝残りの項目は M1 と並行可、各機能の出荷前までに通す**。§15.2 の分割）。結果は `docs/research/M0_FINDINGS_RESEARCH.md` に記録。NG 項目は撤退ラインを適用して本書を改訂（版数を上げる）。`docs/research/POSITIONING_RESEARCH.md`・`docs/arch/compat-matrix.md`・`pack-formats.json`・**`game-version-dates.json`（§7.6-4）**の初版を作成。**差別化の検証（§1.2）: UC-1／UC-2 を ZIP 手動運用で完遂し、本ツール経路との優劣を `docs/research/POSITIONING_RESEARCH.md` に記録する。不成立なら §15.2-9 の縮小ラインを適用する。** NFR-P1〜P7・**NFR-D1/D2** の実測値を取得し、未達項目を §0.1 の手順で改訂 |
| **M1** | 基盤 | 型・層・CI 基盤。**`VfsCommandBus` を全状態変更に適用（AR-4 を有効化）**、PathGuard v2 と fast-check プロパティテスト、`dependency-cruiser`、Biome 導入と AR-5 の検査、Trusted Types の Report-Only 導入（§5.2）、IndexedDB マイグレーション基盤、**§16 のデザイントークン基盤（M3 カラー・タイポ・シェイプ・モーションの Tailwind テーマ化、ライト／ダーク）と基盤コンポーネント（ボタン・フィールド・リスト・ナビ・カード・ダイアログ・ボトムシート・スナックバー・ツールバー、フォーカストラップ含む）の実装、headless ライブラリ採用の判断**。§14 のユニット／プロパティテストが CI で通る |
| **M2** | MVP コア | FR-01〜FR-10 の P0 部分、**FR-11a（簡易書込）**、**L1 最小バックアップと最小復元（FR-17: 直前世代 1 件＋manifest、§11.3、§11.4）**、**クラッシュ復旧（FR-11a・§9.1 のジャーナル検証と復旧ダイアログ、NFR-R1）**、§16 のレスポンシブシェルの骨格。ZIP / `.mrpack` / フォルダ読み込み → 識別 → 更新・追加（依存解決）→ **反映（FR-11a）** → エクスポート。**上書き書込は復元手段（クラッシュ復旧・L1 復元）と同時に世に出す（MUST）。** UC-1〜UC-4 が E2E で通る（**MVP＝この時点で成立**。UC-1 は「反映（書込）」まで、**UC-2 は移行可否の提示まで**（確定反映は FR-24＝M3）、UC-4 は Mode B の読み込み〜出力。E2E は §14.5 の seam で駆動し、実 FSA は §14.5 の手動確認に分離） |
| **M3** | 同期 | FR-11b（フォルダ直接同期、6 フェーズ、ジャーナル。クラッシュ復旧（FR-11a）は M2 から提供済み）、FR-24（移行の確定適用）。NFR-R2 が通る（NFR-R1 は M2 から） |
| **M4** | エクスプローラー・エディタ | FR-12〜FR-14。Trusted Types を強制へ移行（§5.2）。NFR-P5 が通る |
| **M5** | 運用機能 | FR-15〜FR-19 と FR-23（複数インスタンス、履歴・Undo、バックアップ世代管理、PWA、状態エクスポート）。**v1.0 = M3〜M5 で成立** |
| **M6** | 拡張（P2） | FR-20〜FR-22。§10.4 の AGPL 分離と法的整理が完了していることが前提 |

### 13.2 M1 の導入範囲（確定）

- `VfsCommandBus`（§4.4）と EventLog を全機能の状態変更に必須とする（AR-4）。M1 より前の暫定実装でも、M1 で全経路をコマンド化する。
- `LOAD_SUBTREE`（§4.1）による Base 追記を含む VFS の追記専用ルールを M1 で固定する。
- テスト基盤（Vitest + fast-check、§14）、`dependency-cruiser`、Biome の AR-5 検査（`security/noGlobalEval`・`lint/nursery/noImpliedEval`・`security/noDangerouslySetInnerHtml`＋動的 import のリテラル制約）、Trusted Types Report-Only。
- IndexedDB スキーマ v1 と移行関数（§4.6）。
- **仕様整合性 lint（§14.4）を CI に組み込む。**

### 13.3 マイルストーン外の持ち帰り（バックログ）

- 公式メタ API によるローダーバージョン補完（P2、§9.3-1）
- `.mvault/` の外部媒体へのエクスポート（拡張点、§11.3）
- バージョン範囲の完全判定（Modrinth v3 やローダーメタの拡張が前提。§8.6-3 の暫定運用を参照）
- サーバー形式ディレクトリ（`world/` 直置き）の専用サポート（§1.3 非目標の見直しを伴う）

## 14. テスト戦略

### 14.1 レイヤとツール

| レイヤ | ツール | 対象 |
| :-- | :-- | :-- |
| ユニット | Vitest | `core/`・`vfs/`・`parsers/`・`security/` の純粋関数（`compareMcVersion`、`classifyProject`、`selectPrimaryFile`、SyncPlan 導出、`scopePathKey`、素材集計とレッドストーン比率（§12.7）） |
| プロパティ | fast-check | **PathGuard（任意 Unicode・区切り混在・攻撃コーパス: Zip Slip、`\` 変種、予約名、深さ超過、R7 衝突）**、SyncPlan 導出の不変条件（初期状態から任意のコマンド列を適用しても Base 不変・index 一意が保たれる）、`compareMcVersion`（全版ペアの順序性・推移性。**規則 1〜3 が定める順序が日付表の有無に依存しないこと**（日付は規則 1〜3 が決めないペアにのみ用いる））、**DependencySolver（不変量: 決定的・解が環境制約を満たす・バックトラックが必ず停止する。最小変更は §8.6 の目的関数の順序に従う）**、**ConflictDiagnostics（冪等性: 同じ状態への 2 回の診断結果が同一、診断と解決の結果が矛盾しない）**、**`classifyProject`（分類結果が入力の閉じた集合から外れない・同入力は常に同結果）** |
| 統合 | Vitest + モック | zip.js 実データ（正常・爆弾・symlink・予約名を含む修正済みフィクスチャ）、FSA モック、Modrinth API モックサーバー（`valibot` 検証を含む） |
| E2E | Playwright | UC-1〜UC-4、クラッシュ復旧（ジャーナルを書き込んだ状態で再起動）、複数タブ排他（2 コンテキストで同一インスタンスを開く）、Mode A / Mode B の経路分岐、**ビューポート 360 / 768 / 1280 px での横スクロールなしとタップターゲット検証（NFR-D1、§16.4）** |
| 性能 | Playwright + Performance API | §6.1 の計測条件で NFR-P1〜P7・NFR-P10・NFR-D1 を自動計測（**NFR-D2 の検証は §14.5 のマトリクスで行う**）。**D1 の計測を CI に載せる（MUST）** |
| セキュリティ | Vitest + Playwright（実ブラウザ） | CSP 違反を Report-Only ヘッダ＋コンソールで収集し、**違反ゼロを CI で確認**（§5.2。送信型の `report-to` は使わない）。Trusted Types のポリシー経路テスト |

### 14.2 フィクスチャ方針

- 攻撃的フィクスチャ（Zip Slip とその変種）は `fixtures/attacks/` に**生成コードで再現**し、実アーカイブの配布に頼らない（再現性のため）。
- Modrinth レスポンスのフィクスチャは OpenAPI スキーマから生成し、`valibot` 検証と同時に使う。
- BM-S / BM-M / BM-L は生成スクリプトで作り、内容のハッシュを固定して CI で再生成できるようにする。
- **実在パックのコーパス:** Modrinth の人気 `.mrpack` 10 種（＋`all_project_types` 別に 3 種ずつ）を `fixtures/real/` に**固定**する（ハッシュ固定、再配布の許諾を確認）。(a) 読み込み〜エクスポートの E2E、(b) `classifyProject` の分類正解率（目安 95% 以上。誤判定は §15.2-7 の判定条件に反映）、(c) `ConflictDiagnostics` の実構成での診断スナップショットに使う。
- **モックと実ネットワークの役割分担:** パフォーマンス計測（NFR-P4）はモックで固定し、**挙動の妥当性は M0 と v1.0 前に実 API の少量レートで確認**する（§15.2-1・2）。モックのみで仕様の事実を確認しない（§0.1）。

### 14.3 カバレッジ目標（M0 で実測し、§0.1 に従って調整する）

- `src/core/`・`src/vfs/`・`src/security/`: 行カバレッジ 90% 以上
- `src/` 全体: 70% 以上
- E2E: 主要ユースケース UC-1〜UC-4 の到達率 100%

### 14.4 仕様整合性 lint（CI 必須）

仕様書自身の規則を機械検査し、違反で CI を失敗させる（MUST）。検査項目は次のとおり（閉じた集合）:

1. **要件 ID:** 本文中の `FR-` / `NFR-` / `SEC-` 参照が §1.3・§6.2・付録 A に登録されていること。逆に、登録済み ID が本文から一度も参照されていないこと。
2. **節参照:** 本文中の `§n.m` 参照が実在する見出しであること。
3. **用語:** 「等」「など」が §0.1 の許容（冪等、ルール本文の引用）以外に現れないこと。
4. **見出し:** 章・節番号が連番であること（飛び番・重複のないこと）。
5. **ID 衝突:** 同一の ID 形式（`R1` 型の連番）が複数の体系で使われていないこと（§3.1 の AR-、§5.1 の T-、§5.3 の R- の分離を含む）。
6. **内部リンク:** Markdown の相対ファイルリンクが実在すること。
7. **表:** マークダウン表の全行が同じ列数であること（区切り行を含む）。
8. **文字セット:** 日本語・英語以外の文字（簡体字・ハングルを含む）が混入していないこと。JIS/Shift_JIS に符号化できない漢字を簡体字と判定し、引用符 `「…」` 内の原文引用は除外する。
9. **ID の種別（kinds）:** 本文中の ID 先頭トークン（`FR-`・`NFR-`・`SEC-`・`UC-`・`FR-11a` 型の補助枝・`AR-`・`R` 型連番・`BM-`・`NFR-P` / `NFR-D` / `NFR-R` のファミリを含む）が、登録先（§1.1・§1.3・§3.1・§5.1・§5.3・§6.1・§6.2・付録 A）で定義された種別の集合から外れていないこと（未登録の種別を新設しない）。

実装は `scripts/spec-lint.ts`（`bun run spec-lint`。このリポジトリの `scripts/` は TypeScript / Bun が正本）とし、対象は本仕様書の Markdown と要件一覧表。既定は現行版のみを検査し、`--history` で旧版も対象にできる。**パッチを重ねるたびに矛盾が増える構造のため、M1 から CI に組み込む（MUST）。**

### 14.5 FSA seam と手動確認マトリクス

**`fsa-adapter` seam:** 実 `FileSystemDirectoryHandle` / `FileSystemFileHandle` の I/O は `src/adapters/` の `FsaAdapter` ポート（`read` / `write` / `rename` / `delete` / `list` / `stat` / 権限要求）に閉じ、**テストと E2E はこのポートをインメモリ実装に差し替えて駆動する**（AR-3 のコンポジションルート経由で登録。他の層は実 FSA を知らない）。**実 FSA が絡む挙動は CI で自動化できないため、次の手動確認に分離する。**

**手動／自動のマトリクス（閉じた集合）:**

| 対象 | 自動（CI） | 手動（実機・リリース前） |
| :-- | :-- | :-- |
| FSA の基本経路（Mode A の読み書き・権限） | インメモリ `FsaAdapter` で E2E（UC-1〜UC-4） | Chromium 系（Chrome / Edge）の実 `showDirectoryPicker`（権限の再要求・失効を含む）。**Firefox / Safari は `showDirectoryPicker` が存在せず Mode B に到達することを確認**（付録 B-F18） |
| 大文字小文字リネーム（R7・R12 の実挙動） | パス正規化のユニット・プロパティテスト（NFC ＋ case-fold） | 実 FS（NTFS / APFS）で rename 後にインデックス再走査を行い、衝突表示が正しいこと |
| NFR-D2 コントラスト（4.5:1 / 3:1） | axe-core の color-contrast 判定（ライト／ダーク両テーマ、§16.3 の主要画面） | 実機の目視（フォント合成・OS のコントラスト設定を含む） |
| `prefers-reduced-motion` | Playwright の emulation でアニメーション非発生を確認 | （手動なし） |
| 実 API・実 CDN（§15.2 の検証） | （自動なし） | 手動レートでの実測。**識別＋更新チェックの体感（進捗表示の即時性・キャンセル・所要）もここで確認する（NFR-P4）** |

- 手動項目は **M2 到達時と v1.0 前の 2 回**に実施し、結果を §15.1 の確認事項に記録する。UC の E2E はこの seam で駆動し（§13.1 M2）、実 FSA 依存の項目は本表の手動列に分離する。

## 15. 未解決事項と前提検証

### 15.1 未解決事項（本書で確定しないもの）

| 項目 | 状態 | 次の手 |
| :-- | :-- | :-- |
| Modrinth 外の自動ダウンロード | 非目標（§1.3） | 手動取得リスト（FR-10）で吸収 |
| バージョン範囲の完全判定 | 暫定（§8.6-3、§8.7） | Modrinth API が範囲を持たないため、ローダーメタ由来の範囲検証＋警告で運用。将来の API 拡張は拡張点 |
| シェーダーのローダー別絞り込みの精度 | 暫定（§8.2） | M0 で実データを確認し `compat-rules.json` を調整 |
| `.mvault/backup/` の外部退避 | 拡張点（§11.3） | v1.x 以降で検討 |
| AGPL ライブラリの法的整理 | 未完了（§10.4） | M6 前に確定。未確定なら M6 はリリースしない |
| 分離構成（§10.4-5）の法的有効性（AGPL 適用範囲の解釈） | **未確認** | M6 前に法務確認を実施し、結論（確認元・日付・根拠）を本表と §10.4 に記録する。未確認のまま M6 はリリースしない |
| フォルダ形式データパックの無効化がフォルダ移動になること（復元時に配置が変わる） | 既知の制約（§12.3） | UI で移動先を明示 |
| 体制と工数（担当人数・週あたり作業時間・想定期間） | **未確定（M0a の必須項目）** | M0a で見積りを確定し §0 のステータスに記載する。**M1 の着手は M0a の通過を条件とする（MUST、§15.2）** |

### 15.2 M0a / M0b ブロッカー検証項目と撤退ライン

**M0 の分割:** M0 は **M0a（先行ゲート）** と **M0b（後続・M1 と並行可）** に分ける。**M0a ＝ 下の 1・2・4・9（UA と接続性（API / CDN）、差別化の成立確認）に加えて体制・工数の確定（§15.1 の行）。M1 の着手は M0a の通過を条件とし（MUST）、未通過の間は M1 の実装作業を開始しない。M0b ＝ 3・5・6・7・8・10・11・12・13（M1 の並行中に検証してよいが、対応する機能の出荷前には必ず通す）。**

**共通ルール:** 各項目の結果は `docs/research/M0_FINDINGS_RESEARCH.md` に一次情報（URL・実測ログ・日付）付きで記録する。NG が確定した場合は本書を改訂し、版数を上げて改訂履歴（別ファイル）に残す（§0.1）。

1. **ブラウザから Modrinth API へのアクセス許容可否**
   - **検証:** Chrome・Firefox・Safari の `fetch`（UA はブラウザ既定、`Referrer-Policy: no-referrer`）で、`POST /v2/version_files` を 240 req/min に相当する負荷で 10 分間、実 API（少量の実ハッシュ）に対して行い、403 / 429 / ブロックの発生を観測する。Modrinth の公式な UA 方針の一次確認も併せて行う（§10.3）。
   - **NG の条件:** UA なしブラウザアクセスが 403 で再現する、または Modrinth から UA 必須を明示される。
   - **撤退ライン（順に適用）:** (a) **クライアント制御の縮小運用** — レート上限を 60 req/min に下げ、識別を 1 回のみ・更新チェックを手動のみにする（個人利用者でも自動で成立する）。(b) **軽量プロキシの任意オプション化** — 共同サーバーを運用できる利用者のみ、プロキシ URL を設定して UA と連絡先を付与する（本ツールはサーバーを提供しない。**個人プレイヤーには非現実的な手段であり、既定の手順にはしない**）。(c) **Modrinth 連携の全撤退** — ZIP / フォルダ管理と `.mrpack` 手動編集のみに縮小し、§1.2 の差別化を書き直す。

2. **`GET /v2/projects?ids=` の安全な件数上限とレートヘッダの CORS 公開（M0a の必須項目 — FR-11a の成立前提）**
   - **検証:** 50 / 100 / 300 件の ID で実リクエストし、414・レイテンシ・応答サイズを測る。あわせて `Access-Control-Expose-Headers` の有無を再確認する（2026-12-13 時点では**非公開で JS 読取不可**。§8.1）。
   - **既定の運用:** **50 件/リクエストに固定**（NFR-P4）。Expose-Headers が公開されるまで `X-Ratelimit-*` に依存しない（§8.1 の確定事項として本項は検証結果による運用変更を伴わない）。
   - **NG の条件:** 50 件でも 414 が発生する → 25 件に減らし、NFR-P4 の数式を再計算して本書を改訂。
   - **あわせて検証（CDN 取得の実挙動）:** `cdn.modrinth.com` へのブラウザ fetch で (a) CORS ヘッダの有無、(b) リダイレクトの有無と最終 URL、(c) 数百 MB 級ファイルのストリーム取得の成否・メモリを確認する（§5.5 の自動ダウンロードと §9.2 の更新時 CDN 取得の前提の裏付け。現状は直接配信だが、リダイレクトは許可元検証付きで追跡する）。(d) **HTTP Range での部分取得**（ファイル末尾＝ZIP 中央ディレクトリの取得と特定バイト範囲の取得）と、その際の CORS（`Access-Control-Allow-Origin`・`Access-Control-Expose-Headers`）を確認する（§8.6-3 の Range 先読みの前提）。(e) Range が使えない場合のフォールバック（全体取得）をした場合に NFR-P4 の予算が破綻しないかを確認する。

3. **iOS Safari での OPFS クォータと巨大ダウンロードの挙動**
   - **検証:** 実機（D3）で (a) `navigator.storage.estimate()` のクォータ実測、(b) 1 GB・6 GB の ZIP を `<a download>` で出力したときの成否・メモリ・中断挙動、(c) 7 日間放置した場合のデータ消去（§2.5）、(d) `createWritable` の一時ファイル残存（Chromium の `.crswap` を含む。§9.2 の GC 方針が足りるか）を確認する。**(e) Chromium / Safari ともに、OPFS の一時ファイル（`.crswap`）の消去タイミングを確認し、アプリ起動時の掃除（GC）で残骸が消えることを実証する。**
   - **NG の条件:** クォータが 1 GiB 台で頭打ち、または数 GB の DL が失敗する。
   - **撤退ライン:** モバイルのフルバックアップ ZIP を廃し、モバイルは **`.mrpack` 出力と分割 ZIP（独立 ZIP、§9.2）のみ**に限定する。フルバックアップはデスクトップ（Tier 1）限定と明記して §1.3・§9.2 を改訂する。

4. **Chromium の `User-Agent` 設定許可の追跡**
   - **検証:** Chromium の Intent to Prototype（2026-02、UA 変更許可）が ship したかを M0 と v1.0 前に確認する。ship すれば §15.2-1 は UA 設定で解消し得る（その場合は撤退ライン (a) を縮小する）。

5. **Modrinth Terms の現行本文の確認**
   - **検証:** API 利用（UA・レート）、CDN 取得、`.mrpack` 再配布、`overrides` への同梱に関する条項を確認し `docs/research/MODRINTH_TERMS_RESEARCH.md` に記録する。ARR ファイルの同梱警告（§9.3-5）の文言はこの結果に合わせる。

6. **`pack-formats.json` の収集**
   - **検証:** Minecraft Wiki の pack format 表（1.13〜26.x、RP / DP 別）を M0 で取得・整形し、未知バージョンの扱い（判定不能）を含めて初版を同梱する。26.x 系の minor 付き番号（69.0、97.1）が収録できることを確認する（§8.3）。

7. **データパックの `version.loaders` 宣言分布**
   - **検証:** `all_project_types:datapack` の上位 100 プロジェクトについて、`loaders` の組合せ（`['datapack']` 単独か、複数ローダー併記か）とファイル拡張子をサンプリングし、§7.4-4 の複合判定の妥当性を確認する。誤判定が 5% を超える場合は判定条件を本書に反映して改訂する。

8. **NFR-P6 の STORE 方式の実測**
   - **検証:** BM-M のフル ZIP を STORE（既圧縮ファイル）＋ Deflate（テキスト）の混在で出力し、90 秒以内・メモリ増加 150 MB 以下（§6.1 の合計指標）を満たすか確認する（§9.2）。満たさない場合は分割 ZIP の既定サイズを下げる。

9. **差別化の成立確認（§1.2）**
   - **検証:** UC-1／UC-2 を「ZIP を手動で展開し直す」運用と「本ツール経路」の両方で完遂し、手順数・時間・失敗リスクを `docs/research/POSITIONING_RESEARCH.md` に記録する。想定ユーザー 3 名へのヒアリングを行う（SHOULD）。
   - **NG の条件:** 本ツール経路が明確に優位にならない、または UC-1 の書込（FR-11a）なしでは成立しないと判断した場合。
   - **撤退ライン:** スコープを「`.mrpack` の読み込み・編集・再出力と、識別・更新提案の表示」に縮小し、一括更新と直接同期を v1.0 から外して §1.2・§13 を書き直す。

10. **FSA 列挙の実測速度（NFR-P1 の根拠）**
    - **検証:** BM-M 構成の実フォルダを Chromium（Mode A）で再帰走査し、エントリ数と所要時間を測る（§5.3 R11 の上限を含む）。初期スキャン 3 秒以内（NFR-P1）が実フォルダで成立するかを確認し、成立しない場合は走査の並列化・遅延走査の範囲を §7.2 に反映して本書を改訂する。

11. **`compareMcVersion` 日付表の収録（§7.6-4）**
    - **検証:** `GET /tag/game_version` で版タグと日付を取得し、`game-version-dates.json` に収録できる件数と形式（`26.4 Snapshot 3` 形式を含む）を確認する。収録率が低い場合、規則ベース比較の暫定運用を §7.6 に明記して改訂する。

12. **`.minecraft` 既定位置と FSA のディレクトリ制約**
    - **検証:** Windows の `%APPDATA%\.minecraft`、macOS の `~/Library/Application Support/minecraft` が、Chromium のファイル選択 UI（File System Access の安全なディレクトリ制約）から開けるかを実機確認する。
    - **NG の条件:** 既定位置が選択不可で、ユーザーがフォルダを移動・複製する必要が生じる。
    - **対応:** §7.1 に「既定位置から開けない場合の案内手順」を追記して本書を改訂する。

13. **`move()` の実対応範囲**
    - **検証:** (a) ユーザー FS 内は Chromium 系（Chrome / Edge）で、(b) OPFS 内と (c) その相互は Chromium 系・Firefox・Safari で `FileSystemFileHandle.move()` の可否を実測する（**Firefox / Safari は picker が無いため (a) は実施不能**。付録 B-F18）。付録 B-F6 は whatwg/fs の**提案文書**であり、実装状況の保証ではない。
    - **NG の条件:** 対応範囲が §9.1 フェーズ 4 の rename 退避の前提（同一ボリューム内で rename）を満たさない。
    - **対応:** §9.1 フェーズ 4 の退避手段を見直し、本書を改訂する。

## 16. デザインシステムとレスポンシブ対応（Material Design 3 Expressive）

> 本章は全 UI 共通の設計規定である。§12 の各機能は本章に従い、§3.2 の Tailwind CSS と組み合わせて実装する。

### 16.1 採用デザイン: Material Design 3 Expressive

- **Google の Material Design 3（Material You）の Expressive 拡張**を採用する。M3 Expressive は M3 の延長であり新世代（M4）ではない（2025-05 公表。付録 B-F13）。
- **実装方針（確定）:** Google 公式の `@material/web` はメンテモードで M3 Expressive が未対応のため（付録 B-F13）、**M3 / M3E のデザイントークンを Tailwind CSS のテーマに展開し、コンポーネントを自前 React 実装する**。外部の Material ライブラリは使わない（MUI を含む。初期バンドル制約 NFR-P7 と、Tailwind との併用分離コストのため）。
- **準拠するトークン（閉じた集合）:**
  1. **カラー:** M3 のカラーロール（primary / secondary / tertiary の各 container、surface / surface container の階調、on-*、outline、error 系）。CSS 変数で持ち、Tailwind のテーマへ反映する。
  2. **タイポグラフィ:** M3 の type scale（display / headline / title / body / label × large / medium / small）と、Expressive の **emphasized スタイル**（同サイズで weight を 1 段上げる）。
  3. **シェイプ:** corner radius スケール（4 / 8 / 12 / 16 / 20 / 28 / 32 / 48 dp と full）と、装飾シェイプ（M3E の 35 種のうち本ツールで使うものを §16.4 で閉じた集合として定義。shape morph は任意要素にのみ）。
  4. **モーション:** standard / expressive の 2 系統のイージング・デュレーション・スプリング近似値を CSS のトランジショントークンとして持つ。**`prefers-reduced-motion: reduce` では全アニメーションを抑制する（NFR-D2）。**
- **テーマ:** ライト／ダークの両対応（既定は `prefers-color-scheme`、設定で上書き）。**Wallpaper 由来のダイナミックカラーは Web に公開 API が無いため対象外**とし、選択可能なカラースキーム（baseline を含む閉じた集合）で代替する（非目標として明記）。
- **アイコン:** Material Symbols を**サブセット化して自己配信**する（外部 CDN 禁止、§3.2）。
- **挙動の実装方針:** ポップアップ・フォーカストラップの**挙動は headless コンポーネントライブラリの採用を M1 で判断**する（採用時は視覚を M3 トークンで当てる）。視覚（トークン・形状・モーション）は自前に保つ。採用しない場合は本ツール内で実装し、§14 の E2E で検証する。コンポーネントの実装工数は §13.1 の M1／M2 に計上する。

### 16.2 レスポンシブ設計（ウィンドウサイズクラス）

M3 のウィンドウサイズクラスを CSS メディアクエリで判定する（機能検出 §2.1 と併用）。

| クラス | 幅 | ナビゲーション | エクスプローラー（§12.2） | 一覧系（Mod・手動取得リスト） | ダイアログ／エディタ（§12.4） |
| :-- | :-- | :-- | :-- | :-- | :-- |
| compact | 〜599 px | ボトムナビゲーション＋ナビゲーションドロワー | 単一ペイン＋ドロワー（カード表示） | カード（フィルタはボトムシート） | フルスクリーンのボトムシート／全画面エディタ |
| medium | 600〜839 px | ナビゲーションレール | ツリー＋一覧の 2 ペイン | カード＋フィルタレール | センターダイアログ／分割（縮小） |
| expanded | 840 px〜 | ナビゲーションレール（ドロワー併用可） | 3 ペイン（既定） | テーブル＋フィルタバー | センターダイアログ／分割 |

（区分は M3 のウィンドウサイズクラスに合わせる: compact 〜599、medium 600〜839、expanded 840〜。**Large / Expanded+（1240 px〜）は対象外**とし、本ツールの最大レイアウトは 3 ペインとする。）

- **ビューポート:** `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`。
- **セーフエリア:** `env(safe-area-inset-*)` をボトムナビゲーションとツールバーに適用する（MUST）。
- **タップターゲット:** 最小 48×48 CSS px、隣接ターゲットの間隔は 8 dp 以上（NFR-D1）。
- **横スクロール禁止:** 主要画面（UC-1〜UC-4）で横スクロールを発生させない（NFR-D1）。データ表は compact ではカードへ切り替える。
- **オリエンテーション:** 縦横両対応。compact の landscape では 2 ペインを許容する。
- **テキスト拡大:** ブラウザの文字拡大 200% でも操作要素が失われない（WCAG 1.4.4）。

### 16.3 テーマとアクセシビリティ

- トークンの実体は `src/design/` の CSS 変数（`--md-color-*` を含む）と Tailwind テーマ設定。**テーマ切替は CSS 変数の差し替えのみ**で行い、コンポーネントを分岐しない（MUST）。
- コントラスト: 主要テキストは 4.5:1 以上、UI グラフィカル要素は 3:1 以上（WCAG 2.2 AA、NFR-D2）。
- キーボード操作とフォーカスインジケータは全コンポーネントで必須。ダイアログはフォーカストラップを行う。
- 選択状態・エラー状態は**色のみに依存しない**（テキスト・形状・アイコンを併用）。

### 16.4 本章の適用範囲と禁止事項

- §12 の各機能は §16.2 のレイアウトに従う。**表に書かれた組合せ以外のレイアウトを勝手に追加しない。**
- 装飾シェイプ・shape morph・emphasized タイポグラフィは、操作の主対象（主要ボタン、空状態、見出し）にのみ使用する（乱用の禁止）。
- **使用する装飾シェイプ（閉じた集合）:** `circle`、`square`、`rounded-square`、`pill` の 4 種のみ。M3E の 35 種のうち本ツールで使うのはこの 4 種とし、追加は本表の改訂で行う（§16.1 の参照先）。
- 3D（§12.7）とエディタ（CodeMirror）は M3 の外枠（ツールバー・ステータスバー）だけを M3 にし、内部は各自の既定表示に従う。
- **検証:** NFR-D1 を §14 の E2E（360 / 768 / 1280 px）で、**NFR-D2 を §14.5 の手動／自動マトリクス**で検証する。M1 でデザイントークン、M2 でレスポンシブシェルの骨格を完成させる（§13.1）。

## 付録 A. 要件トレーサビリティ表

| ID | 要件（要点） | 優先度 | 実装節 |
| :-- | :-- | :-- | :-- |
| FR-01 | ZIP / `.mrpack` / フォルダの読み込み | P0 | §7.1, §7.2 |
| FR-02 | SHA-512 一括識別・識別率表示 | P0 | §7.3, §7.4, §8.1 |
| FR-03 | 環境（MC・ローダー）推定 | P0 | §7.6 |
| FR-04 | 更新チェック・一括更新 | P0 | §8.2, §8.4 |
| FR-05 | 移行の確認・提示（仮想移行プレビュー） | P0 | §8.3, §8.4 |
| FR-06 | 追加（検索・URL・D&D）・依存解決 | P0 | §8.5, §8.6 |
| FR-07 | 常時競合診断（2 層） | P0 | §8.7 |
| FR-08 | `.mrpack` / ZIP エクスポート | P0 | §9.2, §9.3 |
| FR-09 | Unknown の整理（保持／削除） | P0 | §7.5, §1.4 |
| FR-10 | 手動取得リスト | P0 | §5.5, §9.3 |
| FR-11a | 簡易書込とクラッシュ復旧（`APPLY_BATCH` 1 トランザクション、Mode A） | P0 | §9.1 |
| FR-11b | フォルダ直接同期（Mode A） | P1 | §9.1 |
| FR-12 | 3 ペインエクスプローラー・`.jar.disabled` | P1 | §12.2 |
| FR-13 | ワールド別データパック管理 | P1 | §12.3 |
| FR-14 | コンフィグ／スクリプトエディタ・ログビューア | P1 | §12.4, §12.5 |
| FR-15 | 複数インスタンス | P1 | §12.1 |
| FR-16 | 操作履歴・Undo（基盤は M1 から、UI は M5） | P1 | §4.4, §11.1 |
| FR-17 | L1 最小バックアップと最小復元（M2） | **P0** | §11.3, §11.4 |
| FR-18 | PWA | P1 | §12.6 |
| FR-19 | Mode B の状態エクスポート | P1 | §2.5, §11.2 |
| FR-20 | スクリーンショットギャラリー | P2 | §12.7 |
| FR-21 | NBT ビューア | P2 | §12.7 |
| FR-22 | Schematic 3D ビューア（4形式読み込み・素材リスト・コンテナ分析・ステップ表示・レッドストーン比率・置換と生成） | P2 | §10.4, §12.7 |
| FR-23 | 世代管理（M5） | P1 | §11.3, §11.4 |
| FR-24 | 移行の確定適用（M3） | P1 | §8.4, §11.3 |
| SEC-WEB | Web アプリの防御（CSP・専用オリジン・描画） | P0 | §5.2 |
| SEC-PATH | PathGuard v2（R1〜R12） | P0 | §5.3 |
| SEC-ARC | アーカイブ展開の上限（単一・合計・ネスト） | P0 | §5.4 |
| SEC-DL | ダウンロード検証（許可元・ハッシュ・リダイレクト） | P0 | §5.5 |
| SEC-PRIV | プライバシー（ハッシュのみ送信・同意・マスク） | P0 | §5.6 |
| NFR-P1 | 初期スキャン 3 秒（BM-M、D1） | P0 | §6.1, §6.2, §7.2 |
| NFR-P2 | SHA-512 全件計算・Long Task 禁止 | P0 | §6.2, §3.3, §7.3 |
| NFR-P3 | メモリピーク上限（合計指標、D1/D2） | P0 | §6.1, §6.2, §6.3 |
| NFR-P4 | 識別＋更新チェック＋依存解決の時間と API 呼出し数 | **P0** | §6.2, §7.4, §8.1, §8.6 |
| NFR-P5 | 1 万ノード表示 300 ms | P1 | §6.2, §12.2 |
| NFR-P6 | エクスポート時間・メモリ | **P0** | §6.2, §9.2 |
| NFR-D1 | レスポンシブ表示（横スクロールなし・タップ 48 px） | **P0** | §6.2, §16.2, §14.1 |
| NFR-D2 | テーマ（ライト／ダーク）と WCAG 2.2 AA | **P0** | §6.2, §16.3 |
| NFR-P7 | 起動 TTI・初期バンドル | P0 | §6.2, §3.1, §3.2 |
| NFR-P8 | ロールバック 30 秒 | **P0** | §6.2, §9.1 |
| NFR-P9 | 書込増分 3 倍以下（分母＝元内容 1 件の書き込み回数） | P1 | §6.2, §11.3 |
| NFR-P10 | UC-1 の適用時間 120 秒 | P1 | §6.2, §9.1 |
| NFR-R1 | 未完了トランザクション 100% 検出 | **P0** | §6.2, §9.1 |
| NFR-R2 | Undo の 100 回反復で不一致ゼロ | P1 | §6.2, §11.1 |

## 付録 B. 出典台帳（ファクトチェック）

本文の事実主張の典拠である。**取得日はすべて 2026-12-13。** 検証の詳細（実測ログ・判定）は `辛口レビュー-factcheck.md` を参照。URL の生データは本文ではなく本表に集約する（§0.1）。

| ID | 主張 | 出典 |
| :-- | :-- | :-- |
| F1 | Modrinth API は一意の `User-Agent` を MUST とする | https://docs.modrinth.com/api/ ／ https://docs.modrinth.com/openapi.yaml |
| F2 | レート上限は IP 単位 300 req/min | https://docs.modrinth.com/api/ |
| F3 | `VersionFile.primary` / `file_type` の存在、`VersionDependency` にバージョン範囲が無い | https://docs.modrinth.com/openapi.yaml ／ https://docs.modrinth.com/api/operations/versionsfromhashes/ |
| F4 | `all_project_types` ファセットは存在し、`project_type` enum に `datapack` が無い | https://docs.modrinth.com/api/operations/searchprojects/ |
| F5 | UA の Fetch 仕様上の forbidden 指定は 2015 年に削除。Chrome は独自 UA をサイレント破棄（crbug 571722）。UA 変更許可の Intent（2026-02） | https://developer.mozilla.org/en-US/docs/Glossary/Forbidden_request_header ／ http://www.mail-archive.com/blink-dev@chromium.org/msg15852.html |
| F6 | File System Access の Android 対応は Chrome 132（2025-01）。`move()` は Chrome 111+ でユーザー実ファイル間可（ディレクトリ・OPFS↔ユーザー FS 間は不可） | https://developer.chrome.com/blog/new-in-chrome-video-q1-2025?hl=en ／ https://github.com/whatwg/fs/blob/main/proposals/MovingNonOpfsFiles.md ／ https://web-platform-dx.github.io/web-features-explorer/features/file-system-access/ 。**`move()` の範囲は whatwg/fs の提案文書が根拠であり、実装状況は §15.2-13 で M0 実測する** |
| F7 | `fabric.mod.json` の `jars[].file` は任意パス。jarjar は `META-INF/jarjar/metadata.json` | https://docs.fabricmc.net/develop/loader/fabric-mod-json ／ https://docs.neoforged.net/toolchain/docs/dependencies/jarinjar/ ／ https://github.com/MinecraftForge/ForgeGradle/wiki/Dependencies/26600edcf3e73d0b20c5eb7e848300eb52954714 |
| F8 | 1.21.9+ で `min_format` / `max_format` 必須（int or `[major,minor]`）、RP / DP 別番号 | https://minecraft.wiki/w/Pack.mcmeta ／ https://minecraft.wiki/w/Pack_format |
| F9 | Minecraft の版体系は 2026 年から YY.D.H（最終 1.x = 1.21.11） | https://www.minecraft.net/en-us/article/minecraft-new-version-numbering-system ／ https://minecraft.wiki/w/Version_formats |
| F10 | データパックはフォルダまたは `.zip`（ルートに `pack.mcmeta` 必須）。有効/無効とロード順は `level.dat` の `Data.DataPacks.Enabled`（既定 `vanilla`）/ `Data.DataPacks.Disabled`（`file/<名前>`）に保存され、`/datapack` でも切替できる。壊れたパックはセーフモード扱い | **一次資料（M0 で取得・記録済み）:** https://minecraft.wiki/w/Data_pack ／ https://minecraft.wiki/w/Java_Edition_level_format |
| F11 | WebKit ITP は first-party インタラクションなし **7 日**で script-writable storage（IDB・LocalStorage・Media keys・Session Storage・SW 登録＋キャッシュ）を全削除（**OPFS は発表の列挙に明記なし**）。クォータはディスク総容量の約 60% 系。`createWritable` は一時ファイル（Chromium の `.crswap`）に書いて `close()` で置換 | **一次資料（M0 で取得・記録済み）:** https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ ／ https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria ／ https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable |
| F12 | Modrinth がデータパックを `project_type: "mod"` で返す実例 | https://github.com/juraj-hrivnak/Pakku/issues/194 ／ https://github.com/PrismLauncher/PrismLauncher/pull/6058 |
| F13 | M3 Expressive は 2025-05 公表（M3 の延長）。公式 `@material/web` はメンテモードで Web 版 M3E 未対応（v2.5.0 は labs のみ） | https://m3.material.io/blog/building-with-m3-expressive ／ https://m3.material.io/develop/web |
| F14 | Bun: `bun.lock`（テキスト、1.2+）、`bun ci`、`bun audit`（1.2.15+、npm audit 互換）、`trustedDependencies` によるインストールスクリプト制御、`minimumReleaseAge` | https://bun.com/docs/pm/lockfile ／ https://bun.com/docs/pm/cli/audit |
| F15 | Biome: `security/noGlobalEval`（`eval` 専用）、`lint/nursery/noImpliedEval`（`new Function` を検出）、`security/noDangerouslySetInnerHtml`、`style/noRestrictedImports`（動的 import に対応） | https://biomejs.dev/linter/rules/no-global-eval/ ／ https://biomejs.dev/linter/rules/no-implied-eval/ ／ https://biomejs.dev/linter/rules/no-restricted-imports/ ／ https://biomejs.dev/linter/rules/no-dangerously-set-html/ |
| F16 | `React.lazy` は動的 import による標準的な code splitting | https://react.dev/reference/lazy |
| F17 | Vite 8 は 2026-03-12 公開（Rolldown へ統一した単一バンドル、Rollup プラグイン API 互換、ビルド 10〜30 倍高速）。Vite 8.1 は 2026-06-23 | https://vite.dev/blog/announcing-vite8 ／ https://vite.dev/blog/announcing-vite8-1 |
| F18 | `showDirectoryPicker` / `showOpenFilePicker` / `showSaveFilePicker` は Chromium 系にのみ存在（Chrome / Edge 86+、Android Chrome 132+）。Firefox は全バージョン未実装（Mozilla は harmful の negative standards position。FF163 Nightly でも3 picker とも `undefined` を実測）。Safari は macOS / iOS 全バージョン未実装（WebKit は oppose）。OPFS は Firefox 111+・Safari 15.2+ で利用可、`createWritable` は Safari 26+ | https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker ／ https://openpwa.com/file-system-access-api/ ／ https://webkit.org/standards-position/ ／ https://bugzilla.mozilla.org/show_bug.cgi?id=2091670 |
| F19 | Safari の OPFS 同時 `createSyncAccessHandle` は約 252 件で上限に達し `UnknownError: Invalid platform file handle` を返す（Chromium / Firefox は数千件まで成功する比較試験の報告あり） | https://github.com/electric-sql/pglite/issues/1301 |
| F20 | Litematica の Schematic 保存先はゲームディレクトリ直下の `schematics/`（標準ランチャーでは `.minecraft/schematics/`、Prism や MultiMC のようなインスタンスランチャーではインスタンスごとのゲームフォルダ直下。オーナー発言で場所はランチャー・インスタンスに依存）。設定 `Generic → customSchematicBaseDirectory`（＋`customSchematicBaseDirectoryEnabled`）で全インスタンス共通のディレクトリに変更できる。ネイティブ形式 `.litematic` は内部形式バージョンを持ち（現行は v7）、書き込みより古いビルドは「unsupported schematic version」で拒否する。旧 `.schematic` も読む。公式ビルドは Fabric のみ（MaLiLib 必須） | https://github.com/maruohon/litematica/issues/965 ／ https://github.com/maruohon/litematica/issues/848 ／ https://litematica.com/unsupported-schematic-version/ |
| F21 | WorldEdit の schematic 保存先は WorldEdit の config フォルダ内の `schematics/`（既定名は設定で変更可、初回の保存まで存在しない）。モッド版（Fabric / Forge / NeoForge）は `config/worldedit/schematics/`、プラグイン版（Bukkit 系サーバー）は `plugins/WorldEdit/schematics/`。WorldEdit 7（MC 1.13 以降）は Sponge schematic `.schem`（`sponge.1`〜`sponge.3`）を書き、旧 `.schematic`（MCEdit 互換）は後方互換レイヤで読むだけで書けない | https://worldedit.enginehub.org/en/latest/usage/clipboard/ |
| F22 | Litematica Viewer（lite-viewer.com）はブラウザ内で解析しファイルを外部送信しない。機能は素材リスト（Total / Blocks / Entities / Items タブ、右クリックで無視・クイックリプレイス）、3D プレビュー（ドラッグ回転・スクロールズーム）、コンテナ分析（スロット単位）、ステップ表示（レイヤー・テクスチャ・向き・上下）、レッドストーン比率（7 統計）、置換と生成（実ブロック / 中空の箱）。Box / Stack / units で換算表示（1 Box = 27 Stack = 1,728 個）。読み込みは `.litematic` / `.nbt` / `.schem` / `.schematic` ほか。**レッドストーン比率の7項目は公開されていない** | https://lite-viewer.com/ |
| F23 | Java 構造ブロックの `.nbt` は gzip 圧縮 NBT。ルートに `DataVersion`・`size`（3 Int）・`palette`（`Name` ＋ `Properties`）・`blocks`（`state`・`pos`・任意の `nbt`）・`entities`（`pos`・`blockPos`・`nbt`）を持ち、座標は原点（-X / -Y / -Z 側）からの相対で、空気も記録する（構造ボイドのみ省く）。構造ブロックの保存先はワールドの `generated/<名前空間>/structure/`（旧バージョンは `structures/`）、データパックは `data/<名前空間>/structure/`（旧 `structures/`）。構造ブロックの保存サイズ上限は Java Edition で 48×48×48 | https://minecraft.wiki/w/Structure_file ／ https://minecraft.wiki/w/Structure_Block |
| F24 | コンテナ内のアイテム NBT は 1.20.5（24w09a）以降が `id` / `count`（Int、既定 1）/ `components`、それ以前が `id` / `Count`（Byte）/ `tag`。コンテナブロックの `Items` には `Slot`（Byte）が付く | https://minecraft.wiki/w/Data_component_format ／ https://misode.github.io/versions/?id=24w09a |
| F25 | コンテナのスロット数: chest・trapped chest・barrel・shulker box が 27、hopper が 5、dispenser・dropper・crafter が 9 | https://minecraft.wiki/w/Shulker_Box ／ https://minecraft.wiki/w/Dropper ／ https://minecraft.wiki/w/Crafter |
| F26 | Sponge schematic は公開仕様（バージョン 1〜3）。WorldEdit 7 が `.schem` で書き出す形式 | https://github.com/SpongePowered/Schematic-Specification |

- 取得日以降に変更があり得る事項（レート上限、UA 方針、`@material/web` のモード、Bun / Biome / Vite の機能とプラグイン互換性）は §13.1 M0 と v1.0 前の再確認の対象とする。

（完）
