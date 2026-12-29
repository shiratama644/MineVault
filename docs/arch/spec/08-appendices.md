# 要件追跡と出典

> 製品仕様書 v2.8 の構成ファイルです。原本の節番号・要件 ID は変更していません。

**仕様書トップ:** [章一覧へ](../spec.md) · **前:** [マイルストーンと未解決事項](./07-delivery.md)

## このファイルの見出し

- [付録 A. 要件トレーサビリティ表](#section-a)
- [付録 B. 出典台帳（ファクトチェック）](#section-b)

---

<a id="section-a"></a>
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
| FR-25 | Java Edition 1.7.x〜1.21.11 MCA ワールドマップ（2D・LOD ブロック3D、全ディメンション、読み取り専用） | P2 | §17 |
| FR-26 | saves 一元管理（一覧・情報表示・セーブコピー・バックアップ連携） | P2 | §18.1 |
| FR-27 | ワールド制作（ブラシ機能付き 3D ブロック編集。セーブコピーに対して編集） | P2 | §18.2 |
| FR-28 | リソースパック作成（pack.mcmeta・資産の作成と ZIP 出力） | P2 | §18.3 |
| FR-29 | データパック作成（pack.mcmeta・data/ の作成と ZIP 出力） | P2 | §18.4 |
| FR-30 | インスタンス設定管理（options.txt・.config/ の Mod ごとの設定一覧と編集） | P2 | §18.5 |
| FR-31 | 全カテゴリ（mods / resourcepacks / shaderpacks / datapacks）の Modrinth 一括更新と検索インポート | P2 | §18.6 |
| FR-32 | 依存関係の厳密チェック（事前検証の強化と厳密モード） | P2 | §18.7 |
| FR-33 | `.minecraft` インスタンス登録（FSA とインスタンス ZIP。mojo_instance.json 対応） | P2 | §18.8 |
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
| NFR-P11 | ワールドマップの初回描画（BM-W） | P2 | §6.2, §17 |
| NFR-R1 | 未完了トランザクション 100% 検出 | **P0** | §6.2, §9.1 |
| NFR-R2 | Undo の 100 回反復で不一致ゼロ | P1 | §6.2, §11.1 |

<a id="section-b"></a>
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
| F14 | pnpm: `pnpm-lock.yaml`（テキスト）、`pnpm install --frozen-lockfile`、`pnpm audit`、`onlyBuiltDependencies` によるインストールスクリプト制御、`minimumReleaseAge`（**分**単位） | https://pnpm.io/motivation ／ https://pnpm.io/settings |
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
| F27 | Java Edition の保存形式とディメンション格納先。26.1 で既定ディメンションの region が `dimensions/minecraft/<dimension>/region/` に移った | https://minecraft.wiki/w/Java_Edition_level_format |
| F28 | MCA Region の 32×32 チャンク領域、8 KiB ヘッダー、4 KiB セクター、チャンク圧縮方式、外部 `.mcc` 格納 | https://minecraft.wiki/w/Region_file_format ／ https://minecraft.wiki/w/Anvil_file_format |
| F29 | Chunk NBT の `DataVersion`、Y 付きセクション、block state / biome palette、heightmap | https://minecraft.wiki/w/Chunk_format |
| F30 | ワールドマップ依存候補の機能・版情報（mca-json 2.0.0 の MCA/NBT API、旧版を含む対応例、LZ4 対応と `.mcc` 制約。deepslate 0.27.3 の描画・NBT API。gl-matrix 3.4.4。minecraft-data 3.120.0 が Java データを1.7 / 1.21.11の各ディレクトリに同梱） | https://www.npmjs.com/package/mca-json ／ https://www.npmjs.com/package/deepslate ／ https://www.npmjs.com/package/gl-matrix ／ https://www.npmjs.com/package/minecraft-data ／ https://github.com/fidian/mca-json#supported-versions |
| F31 | MojoLauncher は Android 向けの Java Edition ランチャー（PojavLauncher 系）。インスタンスごとにゲームフォルダを持ち、`mojo_instance.json` にローダー・ランタイム・レンダラのメタを保持する。FR-33 の検証対象（LGPL-3.0） | https://github.com/MojoLauncher/MojoLauncher |

- 取得日以降に変更があり得る事項（レート上限、UA 方針、`@material/web` のモード、pnpm / Biome / Vite の機能とプラグイン互換性）は §13.1 M0 と v1.0 前の再確認の対象とする。

（完）
