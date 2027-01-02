# 読み込み・管理・同期・出力

> 製品仕様書 v2.8 の構成ファイルです。原本の節番号・要件 ID は変更していません。

**仕様書トップ:** [章一覧へ](../spec.md) · **次:** [ライセンス・履歴・バックアップ](./05-governance.md) · **前:** [品質要件とテスト戦略](./03-quality.md)

## このファイルの見出し

- [7. インポート・自動識別](#section-7)
  - [7.1 ゲームルートの決定（`InstanceRootResolver`）（FR-01）](#section-7-1)
  - [7.2 インポート（3 系統）（FR-01）](#section-7-2)
  - [7.3 ハッシュ計算（Worker）（FR-02）](#section-7-3)
  - [7.4 Modrinth 一括識別（FR-02）](#section-7-4)
  - [7.5 Unknown とメタデータパーサ（FR-09）](#section-7-5)
  - [7.6 環境（MC バージョン・ローダー）の推定（FR-03）](#section-7-6)
- [8. Modrinth 管理コア](#section-8)
  - [8.1 `ModrinthClient`（FR-02, FR-04）](#section-8-1)
  - [8.2 `CompatibilityResolver`（データ駆動）（FR-04, FR-06）](#section-8-2)
  - [8.3 pack\_format による補助判定（`resourcepacks` / `datapacks` のみ）（FR-04, FR-05）](#section-8-3)
  - [8.4 `UpdateEngine`（FR-04, FR-05, FR-24）](#section-8-4)
  - [8.5 簡単追加（3 経路）（FR-06）](#section-8-5)
  - [8.6 `DependencySolver`（FR-06）](#section-8-6)
  - [8.7 `ConflictDiagnostics`（2 層）（FR-07）](#section-8-7)
- [9. 同期・エクスポート](#section-9)
  - [9.1 フォルダ直接同期（`SyncTransactionManager` / Mode A 専用）（FR-11a / FR-11b）](#section-9-1)
  - [9.2 通常 ZIP エクスポート（FR-08）](#section-9-2)
  - [9.3 `.mrpack` エクスポート（FR-08, FR-10）](#section-9-3)

---

<a id="section-7"></a>
## 7. インポート・自動識別

<a id="section-7-1"></a>
### 7.1 ゲームルートの決定（`InstanceRootResolver`）（FR-01）

選択したフォルダ、または ZIP の展開ルートを F とし、次の順で先に成立したものを採用する。

1. F 直下に `mods/`・`config/`・`options.txt`・`saves/` のいずれかがある → F をゲームルートとする。
2. 次に、F 直下の `minecraft/` または `.minecraft/` の中に 1. のいずれかがある場合、それをゲームルートとし、F 直下の `mmc-pack.json`・`instance.cfg` をランチャーメタとして読む。
3. **統合IDE（FR-33）:** F 直下に `instance/mojo_instance.json` がある場合、MojoLauncher のインスタンスとみなし、`mojo_instance.json` をランチャーメタとして読む。ゲームルートの判定は 1.〜2. を優先し、`mojo_instance.json` は環境推定（§7.6）の補助情報源とする。
4. ZIP のみ: トップが単一ディレクトリのときは、その配下に 1.〜3. を再適用する（例: `MyPack-1.0/mods/...`）。**インスタンス ZIP（FR-33）: ZIP のトップに 1.〜3. のいずれかが成立する場合、インスタンスとして登録する（展開せず参照のみ）。**
5. いずれも成立しない → 「Minecraft インスタンスに見えません」の確認を出す（空のワークスペースとして続行／別のフォルダを選択）。**選択フォルダが `mods/`・`resourcepacks/`・`shaderpacks/`・`datapacks/` のいずれかそのものだった場合は、「このフォルダの親（ゲームルート）を選択し直しますか」を確認し、承諾したら `showDirectoryPicker` を再実行して親をゲームルートとして開き直す（UC-1 の「`mods/` を開く」経路。FSA は親へ遡れないため、兄弟フォルダの表示は行わない）。再選択を拒否した場合は、当該フォルダ単体の読み取り専用の制限付きワークスペースとして開き、親・兄弟が表示できない旨を明示する**。

決定したゲームルートは `InstanceWorkspace.gameRootPath` に保存する。`.mvault/` はゲームルート直下に置く。

<a id="section-7-2"></a>
### 7.2 インポート（3 系統）（FR-01）

**通常 ZIP:** `@zip.js/zip.js` を `zip-read.worker.ts`（§3.3）内で走らせ、中央ディレクトリだけを読んでエントリ一覧を構築する（**展開しない**。`ContentRef` は `source` 参照）。全エントリを PathGuard（§5.3）とアーカイブ上限（§5.4）で検査する。

**`.mrpack`:** `modrinth.index.json` を検証する（`formatVersion === 1`、`game === 'minecraft'`、スキーマ検証）。

- `files[]`: パスを PathGuard で検査し、`hashes`（`sha1`・`sha512`）、`env`、`downloads`、`fileSize` を取り込む。実ファイルは `.mrpack` 内に無いため `ContentRef` は `remote` とする。識別は記載済みの SHA-512 をそのまま使うので、**識別のためのダウンロードは不要**。取得できないホストのエントリは手動取得リスト（FR-10、§5.5）へ。
- `dependencies`: `minecraft`、`fabric-loader`（→ fabric）、`quilt-loader`（→ quilt）、`forge`、`neoforge` を `TargetEnvironment`（`provenance: 'manifest'`）へ反映する。
- `overrides/`・`client-overrides/`・`server-overrides/`: 3 種すべてを読み込み、`scope` を付与する。パスの一意キーは **(scope, path)**（§4.2）。既定の表示は client ビュー（`overrides` を `client-overrides` が上書き）とし、`server-overrides` は別セクションに表示する。**どの scope も再出力時に保持する（ラウンドトリップ保証）。**
- `env`（client / server それぞれ required・optional・unsupported）はバッジ表示し、再出力時にも保持する。

**フォルダ:** Mode A は `showDirectoryPicker({ mode: 'readwrite' })`、Mode B は `<input webkitdirectory>`（読み取り専用）。

**インスタンス ZIP（FR-33）:** `.minecraft` インスタンス全体（`mods/`・`config/`・`saves/`・`options.txt`・`instance/mojo_instance.json` 等を含む）を ZIP としてアップロードして登録する。通常 ZIP と同様に中央ディレクトリのみを読んで展開せず、ゲームルート判定（§7.1）を適用する。モバイル（Android の MojoLauncher）で FSA が使えない環境では、本経路を既定のインスタンス登録手段とする。

**走査範囲（Lazy Load の定義）:**

- **起動時の走査（初期スキャン）:** ゲームルート直下＋対象 4 フォルダ（`mods/`・`resourcepacks/`・`shaderpacks/`・`datapacks/`）＋**`config/`**。`config/` は BM-M の構成前提（2,000 ファイル）と NFR-P1 の計測対象に含める。
- **遅延走査（エクスプローラーで開くまで走査しない）:** `saves/`・`screenshots/`・`logs/`・`crash-reports/`・`kubejs/`・`defaultconfigs/`・`schematics/`・`config/worldedit/schematics/`（後ろ2つは FR-22 の対象フォルダ、§12.7）。
- 遅延走査は `LOAD_SUBTREE`（§4.4）として Base へ追記する。追記時点のディスク状態をスナップショットとし、追記後に Overlay の変更を上書きしない（マージは Overlay 優先）。
- **強制走査:** 未走査サブツリーを必要とする操作（フルバックアップ ZIP の出力、未走査領域を含む移動・削除の計画）は、**計画の前に**当該サブツリーを強制走査して Base へ追記し、Overlay とマージした上で差分を立てる（§9.1 フェーズ 1、§9.2）。

<a id="section-7-3"></a>
### 7.3 ハッシュ計算（Worker）（FR-02）

1. 計算は `hash.worker.ts` に完全に分離し、`hash-wasm` の **SHA-512 を既定**とする。SHA-1 は「外部ツール互換の明示要求」でのみ算出する。Modrinth の識別にも本ツールの `.mrpack` 出力にも不要であり（Modrinth 束縛済みファイルの SHA-1 / SHA-512 は API 応答から得る）、**全ファイルで両方を計算しない**。
2. ファイルは 2 MiB チャンクで `file.slice().arrayBuffer()` を読み、インクリメンタルに更新する。進捗（完了件数・ファイル内の %）を随時メインスレッドへ通知する。
3. ZIP 内エントリは `zip-read.worker.ts`（§3.3）内の zip.js ストリームで同様に計算する。
4. キャッシュは §4.6 の `hashCache`。キーはフォルダ由来が `(instanceId, path, size, lastModified)`、ZIP 由来が `(sourceId, entryPath, size, crc32)` で、ヒントとして扱う。

<a id="section-7-4"></a>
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

<a id="section-7-5"></a>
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

<a id="section-7-6"></a>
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
| 3 | `instance/mojo_instance.json`（`versionId` からローダー・ローダー版・MC 版を解析。例: `fabric-loader-0.19.5-1.21.11` → fabric / 0.19.5 / 1.21.11） | 同上 | P1 |
| 4 | `logs/latest.log` の起動ログ | MC・ローダー（ベストエフォート） | P2 |
| 5 | 識別済み `mods/` の `gameVersions` と `loaders` の集計（最多かつ最新） | MC・ローダー | P0 |

- 候補が 0 件、または同率で割れた場合は「環境未確定」バナーと手動セレクタを出す。
- 上位の情報源と下位の結果が食い違っても**自動では変更せず**、「環境メタと Mod 構成が一致しません」を情報として表示する。
- ローダーバージョンは優先 2〜3 の情報源からのみ取得し、無ければ `null` とする（更新判定には不要。`.mrpack` 出力時に入力必須。§9.3）。
- **版比較関数（`compareMcVersion`）:** Minecraft の版番号は `1.x` 系（〜1.21.11、2025-12 まで）と `YY.D.H` 系（26.1 以降、2026-）が混在する。比較は次の規則に従う（MUST）。
  1. `1.x` 系は `era = 0`、`YY.D.H` 系は `era = 1` とし、**era の大きい方が新しい**（`1.21.11 < 26.1`）。
  2. 同 era 内は数値セグメントを**数値として**左から比較する（`26.1 < 26.1.1 < 26.2 < 26.3`。文字列の辞書順比較は使わない。欠落セグメントは 0 とみなす）。
  3. **名前中に指すリリースを含むスナップショット・pre・RC（例: `26.4 Snapshot 3`、`1.21.9 pre1`）は**、指すリリースの直前段階として同一 era の該当版と比較し、リリース版より小さいものとして扱う。**週次スナップショット（`20w45a` 形式）は名前に指すリリースを含まないため規則 3 の対象外とし、規則 4（日付）で比較する。**
  4. **日付は、規則 1〜3 が順位を決められないペアにのみ用いる。** Modrinth の `GET /tag/game_version` が返す版タグの日付表を M0 で取得し `game-version-dates.json`（未作成） としてバンドルする。**規則 1〜3 が決める順序を日付で反転させることはしない（MUST NOT）。** 規則 1〜3 で決まらない版同士（週次スナップショット・エイプリルフールの特別版）は、日付表に存在すれば日付で比較する。日付表に無い版は規則 5 で比較し、それでも順位が確定できない場合は「順序未確定」として大小を**表示しない**（MUST NOT: 不確定な大小を確定事項として見せない）。
  5. サフィックスの大小（日付が無い場合の補助規則）: 同数字部なら `pre < rc < release`。エイプリルフールの特別版は規則では順序付けせず、日付表に依存する。
- **pack_format 比較（§8.3）:** `major.minor` の2成分比較。単一整数の `max_format` は「その major の全 minor」を意味する。
<a id="section-8"></a>
## 8. Modrinth 管理コア

<a id="section-8-1"></a>
### 8.1 `ModrinthClient`（FR-02, FR-04）

- ベース URL は `https://api.modrinth.com/v2`。全リクエストを、キュー（同時 4）とトークンバケット（上限 300 req/min の 80% にあたる 240 req/min）を通して送る。
- **レートリミットの前提（確定した事実）:**
  - Modrinth の制限は **IP 単位 300 req/min**（公式ドキュメント確認）。インスタンス単位の 240 req/min 制御だけでは、別インスタンスを複数タブで開いたときに超過する。このため**オリジン全体で共有するレート制御**（§4.6）を併用する（MUST）。
  - 応答ヘッダ `X-Ratelimit-Limit` / `X-Ratelimit-Remaining` / `X-Ratelimit-Reset` は付くが、**CORS の `Access-Control-Expose-Headers` が無いためブラウザ JS からは読めない（2026-12-13 実測）**。`Retry-After` も同様に読めない。したがって:
    - トークンバケットは**応答ヘッダに依存せず**、送信数の自己計測のみで制御する。
    - **429 のリトライは分単位の制限窓を基準にする。** クライアントは最初のリクエスト時刻から 60 秒の窓を**自己管理**し（`X-Ratelimit-*` は読めないため）、429 を受けたら**窓の終了まで待ってから**再開する（待機は 30〜60 秒級＋ジッター。1〜4 秒の短い待機では分単位の窓に間に合わない）。5xx・ネットワークエラーは指数バックオフ（2 秒、8 秒、32 秒＋ジッター、最大 3 回）。ヘッダ由来の待機時間は使用しない。**共有回線（同一 IP に別利用者・別端末がいる）を前提**とし、窓内は自己計測分に加えて安全マージン（240 req/min、§8.1 冒頭）を保つ。
- **User-Agent の制約（確定した事実）:** Modrinth は一意の `User-Agent` の提供を MUST としているが、ブラウザはアプリ固有の UA を送れない（Fetch 仕様上 UA は設定可能だが、Chrome はサイレントに破棄する。Firefox は設定可能）。したがって本ツールはブラウザ既定の UA で呼び出し、**許容可否を M0 で検証し、NG の場合は §15.2-1 の撤退ラインに従う**。
- 応答は `zod` で境界検証する。未知フィールドは無視し、必須フィールドの欠落は該当アイテムだけをエラー扱いにする（全体を落とさない）。
- `AbortController` で取り消せるようにし、同一リクエストの in-flight は 1 本に統合する。

<a id="section-8-2"></a>
### 8.2 `CompatibilityResolver`（データ駆動）（FR-04, FR-06）

規則は `compat-rules.json`（スキーマ検証つき、ビルドに同梱。未作成）で持ち、コードにハードコードしない。

| カテゴリ | 分類条件（§7.4 の複合判定） | 検索ファセット | `version_files/update` の `loaders` |
| :-- | :-- | :-- | :-- |
| `mods` | `.jar` で、Version の `loaders` が `fabric`・`quilt`・`forge`・`neoforge` のいずれかを含む | `project_type:mod`＋`categories:<loader>`＋`versions:<mc>` | `[loader]`（Quilt かつ `allowQuiltFabricFallback` が ON のとき `['quilt', 'fabric']`） |
| `resourcepacks` | `project_type` が `resourcepack` | `project_type:resourcepack`＋`versions:<mc>` | `['minecraft']` |
| `shaderpacks` | `project_type` が `shader` | `project_type:shader`＋`versions:<mc>` | 設定値（既定は `['iris', 'optifine', 'canvas', 'vanilla']`。**環境に Iris が導入済みの場合は `['iris']` に絞り込む**。UI で絞り込める） |
| `datapacks` | `.zip` で、Version の `loaders` に `datapack` を含み、JAR メタが無い | **`all_project_types:datapack`＋`versions:<mc>`**（`project_type:datapack`・`categories:datapack` もほぼ同結果だが、応答の `project_type` は `mod` のことがあるため、取得後の分類は §7.4 の複合判定で確定する） | `['datapack']` |

- `.jar` 形式のデータパック Mod（`loaders` に Mod ローダーも含む）は `mods` として扱う。
- **更新チェックのクエリは `version_types` を指定せず全種別を取得し、チャンネルはクライアント側で `allowedChannels` に絞る**（リクエスト数を増やさないため。NFR-P4 の `Σ_g` は **(loaders, game_versions) の組合せ数**）。グループは **1 リクエスト 1 設定**となるよう (loaders, game_versions) の組合せごとに分けて送る。既定の許可集合は `allowedChannels`（**release のみを既定**とする）とし、**「その Mod に beta / alpha 版しか存在しない」場合、「その Mod に beta / alpha 版が導入済み」の場合（導入済みの種別をその Mod に限って許可する）、またはユーザーが個別に許可した Mod** へ種別を追加する（導入済み種別を全体の和集合へ足す方式は採らない。release 運用の Mod に beta が混入するため）。

<a id="section-8-3"></a>
### 8.3 pack\_format による補助判定（`resourcepacks` / `datapacks` のみ）（FR-04, FR-05）

- Modrinth の `game_versions` は作者の宣言であり、パックは対応範囲の宣言が緩いことが多い。移行時に「未対応」が大量に誤判定されないよう、`pack.mcmeta` の format 関連フィールドから**対応 format 範囲**を算出し、同梱の `pack-formats.json`（MC バージョン → リソース／データの format 範囲。アプリ更新で配布し、未知のバージョンは判定不能とする。未作成）と照合する。
- **`pack.mcmeta` の解釈規則（1.21.9 以降の現行仕様に対応させる。MUST）:**
  1. 1.21.9（25w31a）以降は `min_format` / `max_format` が必須。値は**整数または `[major, minor]` の2要素配列**。単一整数の `max_format` は「その major の全 minor」を意味する。
  2. `supported_formats` は 1.21.9 で廃止。ただし対応範囲に data pack format < 82 / resource pack format < 65 を含む場合、旧フィールド（`pack_format`、`supported_formats`）が必須となる。**新旧どちらの形式でも解釈できる**こと。
  3. `overlays.entries` の各エントリも `min_format` / `max_format` を持ち、対応範囲評価はオーバーレイ単位でも行う。
  4. **リソースパックとデータパックで format 番号体系は別**（例: 1.21.9 は RP 69.0 / DP 88.0、26.3 は RP 97.1 / DP 121.0）。`pack-formats.json`（未作成） は `{ mcVersion: { resourcepack: [major, minor], datapack: [major, minor] } }` の形で持つ。
- 判定は独立した 2 つの信号として持つ。`modrinthSaysCompatible`（**権威**であり、更新可否の根拠）と `localFormatSaysCompatible`（補助）。補助信号は §8.4 の分類と警告表示にだけ使い、更新対象の決定には使わない。
- シェーダーは format を持たないため対象外とする。

<a id="section-8-4"></a>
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

<a id="section-8-5"></a>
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

<a id="section-8-6"></a>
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
- **厳密モード（FR-32）:** ユーザーが厳密チェックを ON にした場合、§8.6-3 の「検証不能は既定で維持」を次のとおり強化する。(a) **事前検証の強化:** 候補 Version の JAR メタを Range 先読みで取得し、範囲検証を可能にする（Range 非対応の環境では該当項目を「検証不能」として **error 相当** に繰り上げる）。(b) **検証不能の扱い:** 厳密モードでは「検証不能 warning」を `warnings` ではなく `conflicts` 相当として扱い、**ユーザーの明示確認を要求する**（既定の「維持」で自動適用しない）。(c) **適用後検証の必須化:** 適用後の実 JAR メタ再照合を必須とし、範囲外の場合は自動ロールバック（§9.1）を実行してエラー通知する。厳密モードの既定は OFF とし、UI で切替える。厳密モードの検証結果は §8.7 の診断に統合して表示する。
- **API の境界:** Solver の入力はすべて取得済みの Version メタデータであり、**選択ロジック自体は API を呼ばない**。Solver が発生し得る API は 2. の候補 Version 取得（`GET /v2/project/{id}/version`）に限られ、第一候補（`version_files/update` の応答）で収束する場合は **0 本**（§8.6-2）。不動点計算中の再取得は同一 URL の in-flight 統合（§8.1）で重複しない。**本丸の全 Mod 一括更新時の合計リクエスト数・所要時間は NFR-P4 の予算で管理する**（§6.2 を参照）。
- **出力:** `ResolutionPlan { install[], update[], remove[], warnings[], conflicts[], manualRequired[] }`。承認後に `selectPrimaryFile()` で確定したファイル一覧を含めて `APPLY_BATCH` で反映する。

<a id="section-8-7"></a>
### 8.7 `ConflictDiagnostics`（2 層）（FR-07）

ワークスペース全体を常時検証し、ヘッダに件数バッジを出す（error と warning を計上）。

- **共用データモデル:** `ModIdIndex`（modId → 提供ファイル。`provides` と JiJ を含む）と `isSatisfied(projectId)` は §8.6 と**単一の実装を共用**する（MUST）。`modIdMap`（projectId → modId\[\]）は Modrinth 束縛済みファイルの JAR から modId を取り、学習・永続する。
- **Modrinth 層（`projectId`）:** 同一 project の重複導入、欠落している `required`（`isSatisfied` で判定）、同時に有効な `incompatible`。
- **ローダー層（`modId`）:** `ModIdIndex` を使い、重複 modId と欠落依存（Fabric・Quilt は `depends`、Forge・NeoForge は `mods.toml` の必須依存）を検出する。ローダー内蔵の ID（閉じた集合: `minecraft`、`java`、`fabricloader`、`quilt_loader`、`forge`、`neoforge`）は提供済みとして除外する。**バージョン範囲は、要求元のメタから範囲が読み取れる場合に限り照合する**（§8.6-3 と同一の検証ロジックを単一実装で共用する）。照合できた範囲から外れる構成は **error**、範囲が読めず検証できない構成は **warning** とし、範囲を宣言していない依存は **info** とする（重大度は下記のとおり）。
- **`required` な project P が満たされる条件:** (i) P に束縛された有効なファイルがある、(ii) `modIdMap[P]` の modId を提供する未識別の有効な JAR がある、(iii) ユーザーが `MARK_SATISFIED(P)` で「導入済みとして扱う」を選んだ、のいずれか。
- 満たされないが Unknown の JAR が存在する場合は、重大度を warning から **info（「不明な JAR が満たしている可能性」）** に下げ、誤警告を抑える。
- **重大度:** **error**＝同時に有効な `incompatible`、ローダー層の欠落依存、重複 modId、**検証可能でかつ範囲外のバージョン構成**（起動時クラッシュの主要因のため、これより軽い扱いにしない）。**warning**＝Modrinth 層の欠落 `required`、重複 project、**範囲が読めず検証不能な構成**。**info**＝同梱の重複、不明な JAR が満たす可能性、範囲を宣言していない依存。
- **未取得 `remote` ファイルの重大度（UC-3）:** `remote` はバイト列を持たないため、**要求元の JAR メタを取得するまでは modId による欠落依存の検証ができない（§8.6-3 の検証不能）。** その場合は error にせず「未取得（検証不能）」として warning / info で扱い、**UC-3 の `.mrpack` 再インポートでは既定として許容する**（§8.6）。取得後は通常どおり modId で再診断する。

<a id="section-9"></a>
## 9. 同期・エクスポート

<a id="section-9-1"></a>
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

<a id="section-9-2"></a>
### 9.2 通常 ZIP エクスポート（FR-08）

- **モード:** 軽量パック（`saves/`、`logs/`、`crash-reports/`、`screenshots/`、`.fabric/`、`cache/`、`.mvault/` を除外）／フルバックアップ（`.mvault/` のみ除外）。**未走査サブツリーを含む場合は出力前に強制走査する（§7.2）。**
- **圧縮方針:** `.jar`・`.zip`・`.png` を含む**既に圧縮済みのファイルは Deflate せず STORE（`passThrough: "compressed"`）で格納する**。テキストのみ Deflate する（NFR-P6 の達成条件）。
- **メモリに依存しない書出:** ZIP は `zip-write.worker.ts` の中で OPFS の一時ファイル（`createSyncAccessHandle`。同時オープン数は §2.1 の `opfsSyncAccessMaxHandles` の実測値を上限とする）へ書き、完了後に `getFile()` で得た `File` を `<a download>` で渡す。**`showSaveFilePicker` が使える環境（Chromium 系）では、OPFS を経由せず `FileSystemWritableFileStream` へ直接書き出す**（二重書込によるディスク・時間の倍増を避ける）。`opfsSyncAccess` が偽の環境では Blob 方式へフォールバックし、`MemoryBudget`（§6.3）を超える見込みなら**事前に拒否**して、「`.mrpack` 出力」または「分割 ZIP」を提案する。
- **分割 ZIP の形式:** **1 件の ZIP を拡張子分割（`.z01` 形式）する方式は採用しない**（単一 ZIP の構造上、ストリーム途中で分割できない）。分割は**複数の独立した通常 ZIP**（`<名前>-part1.zip`、`<名前>-part2.zip`、…。各 1 GiB 以下）として出力し、**各パートは自己完結して再インポート可能**とする。
- **OPFS 一時ファイルの GC（MUST）:** `<a download>` は完了を JS に通知しないため、一時ファイルは「次回起動時」または「出力から 24 時間経過時」のいずれかで削除する。`beforeunload` では削除しない（数 GB のダウンロードが中断するため）。`URL.createObjectURL` はリンククリック後 10 分で `revokeObjectURL` する。
- 新規・更新分は CDN から並列数を制限して取得して SHA-512 を検証し、既存分は元の参照（`File`、ZIP エントリ）をストリームコピーする。出力する全パスを PathGuard（書込・出力基準）で再検証する。

<a id="section-9-3"></a>
### 9.3 `.mrpack` エクスポート（FR-08, FR-10）

1. **`modrinth.index.json`:** `formatVersion: 1`、`game: 'minecraft'`、`name`、`versionId`、`summary`。`dependencies` は `minecraft` と、ローダー種別に応じた `fabric-loader`・`quilt-loader`・`forge`・`neoforge` のキーとバージョン。**ローダーバージョンが `null` の場合は、出力前のダイアログで入力を必須とする**（公式メタ API による補完は P2）。
2. **`files[]`:** Modrinth 束縛済みのファイルだけを載せる。**採用ファイルは `selectPrimaryFile()`（§4.5）の規則に従う。** `hashes.sha1` と `hashes.sha512` は**どちらも Modrinth 応答の値を記録**し（再計算しない）、`downloads`（`cdn.modrinth.com` の URL）、`fileSize`、インポート元の `env` を保持する（**インポート元の env が不明（フォルダ／ZIP 由来）の場合は `env` を付けない**。推定しない）。**未束縛のファイルは `files[]` に載せず、取得は §5.5 の経路に統一する:** 検証済み hash（`hashes.sha1` / `hashes.sha512`）と許可ホスト（§5.5）の URL を持つものは `remote` として取り込み、**`cdn.modrinth.com` の URL は自動 DL の対象とし、許可ホストのうち CDN 以外は手動取得リスト（FR-10）に置く**（hash が無い、または許可外ホストのものは、同じリストで URL の登録から始まる）。エクスポートの場面で未取得分を自動取得する場合も §5.5 の許可ホストと SEC-DL の検証に限る。未取得分の扱いは 4. の経路と同一になる（overrides に格納してバイト列の手動取得を強制しない。ラウンドトリップ保証の維持）。
3. **overrides の 3 層:** **保持を選択した** Unknown のファイル（`unknownState: 'keep'`。4 フォルダ内のものを含む）と、4 フォルダ以外の保持ファイルを、それぞれの `scope`（既定は `overrides`）に従って `overrides/`・`client-overrides/`・`server-overrides/` へ格納する（**同梱の可否は 5. の再配布確認が優先**。保持していても、エクスポート時の既定は 5. のとおり）。**既定の除外プリセット:** `saves/`、`logs/`、`crash-reports/`、`screenshots/`、`.fabric/`、`cache/`、`.mvault/`（チェックで解除できる）。`.jar.disabled` は既定で「除外」とし、「`overrides/` に含める」も選べる。
4. **未取得 `remote` ファイルの扱い（MUST）:** 手動取得リスト（FR-10）で未取得の `remote` ファイルが残る場合、バイト列が無く `overrides/` に入れられないため**再出力は完了できない**。出力ダイアログで未取得ファイルを列挙し、次のいずれかを選ばせる。(a) 取得してから出力（**既定**）、(b) 除外して出力（除外一覧を提示）。中止は常に選択可能。
5. **再配布の安全装置（MUST）:** **取得元が不明のバイト列**（未登録のダウンロード先を持つもの）を `overrides/` に含める既定は**除外**とする。対象はこれに限る: ユーザーが本ツールで作成・編集したファイル（`config/`・`options.txt`）と、インポート元の `.mrpack` に**元から含まれていた `overrides/` 配下のファイル**は、保持の既定（§1.4）に従い同梱する（**UC-3 で `overrides/config/` が欠落しない**）。対象ファイルを同梱するチェック時は「再配布権利を確認できていないファイルが含まれます（§10.5）」の警告を表示する（3. の `scope` 決定はこのチェックが済んだファイルにのみ適用される）。
6. **最終検証:** 全エントリを PathGuard（出力基準）で再検証し、生成した `.mrpack` を自己再インポートして `files[]` の件数・ハッシュ・`env`・`scope` の一致を**自動で検査**してから、ダウンロードを許可する（P1）。
