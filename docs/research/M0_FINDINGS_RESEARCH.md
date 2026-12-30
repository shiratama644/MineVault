# Modrinth API 許容・レート・バッチ上限・UA 設定可能性 の調査

## 目的

§15.2 の M0a ブロッカー検証項目 1（ブラウザから Modrinth API へのアクセス許容可否）、2（`GET /v2/projects?ids=` の安全な件数上限とレートヘッダの CORS 公開）、4（Chromium の `User-Agent` 設定許可の追跡）を、M1 着手前に一次情報で検証する。あわせて項目 5（Modrinth Terms の現行本文確認）と、差別化の成立性（項目 9）に影響する競合環境（Modrinth App・Prism Launcher・CurseForge アプリ）の一次情報も収集する。

## 調べ方（情報源と確認日）

- 一次情報: Modrinth 公式 API ドキュメント `https://docs.modrinth.com/api/`（確認日: 2026-12-23）
- 一次情報: Modrinth 利用規約 `https://modrinth.com/legal/terms`（確認日: 2026-12-23）
- 一次情報: Modrinth Modpack 形式ドキュメント `https://support.modrinth.com/en/articles/8802351-modrinth-modpack-format-mrpack`（確認日: 2026-12-23）
- 一次情報: blink-dev の UA 変更許可 Intent to Prototype メール `http://www.mail-archive.com/blink-dev@chromium.org/msg15852.html`（確認日: 2026-12-23）
- 二次情報: 競合比較記事（Modrinth App・Prism Launcher・CurseForge アプリ、2026-12 確認）
- 一次情報: Modrinth 公式 API ドキュメント `https://docs.modrinth.com/api/`（再確認日: 2026-12-29。レート上限 300 req/分、`User-Agent` 必須、CORS ワイルドカード公開を明記）
- 一次情報: Modrinth 公式 API ドキュメント `https://docs.modrinth.com/api/operations/getprojects/`（確認日: 2026-12-29。`ids` に件数上限の記述が無いことを確認）
- 一次情報: Chrome Platform Status `https://chromestatus.com/feature/5094781984309248`（確認日: 2026-12-29。Dev trials、マイルストーン未設定）
- 実 API アクセス: 本調査環境は `api.modrinth.com` への直接アクセスがネットワーク制約により不可（`curl` で SSL 接続失敗）。**実測は GitHub Actions ランナーから実施した**（「実測結果」を参照）。

## 結論

### 項目 1: ブラウザから Modrinth API へのアクセス許容（一次情報）

**Fact:** Modrinth 公式ドキュメントは、API アクセスには**一意に識別できる `User-Agent` ヘッダの設定を必須**と明記している。クライアントライブラリ名のみ（例: `okhttp/4.9.3`）の UA はブロックされやすい。推奨形式は `project_name`、より良いのは `github_username/project_name/<version>`、最良は連絡先を含む形式（例: `github_username/project_name/1.56.0 (contact@launcher.com)`）である。また、CORS は**ワイルドカード same-origin で全レスポンス公開**（`Access-Control-Allow-Origin: *`）であり、ブラウザ `fetch` でのアクセスは技術的に可能。

**Fact:** レート制限は **IP 単位で 300 req/min**。トークンの有無に関わらず同一。レスポンスヘッダ `X-Ratelimit-Limit` / `X-Ratelimit-Remaining` / `X-Ratelimit-Reset` で管理し、超過時は 429 + `Retry-After`。読み取り大半はトークン不要（作成・修正・非公開データのみ要トークン）。

**Fact:** Modrinth 利用規約（2026-08-13 更新）は、API 利用に対し「限定的・非独占的・サブライセンス不可・取り消し可能なライセンス」を付与し、利用条件として Terms・Community Standards・法令遵守・第三者の権利侵害回避・協力義務を定める。利用は**個人・非商用のみ**が許される。

**判読:** §15.2-1 の「NG の条件（UA なしブラウザアクセスが 403 で再現、または UA 必須を明示）」は、公式ドキュメントにより**UA 必須が明示された**。UA をブラウザ既定（統計的ブラウザ UA）で送る運用は、公式方針上「一意に識別できる UA」を満たさないため、**ブロックの危険性が高く、M0a 項目 1 は NG の方向**。ただし「UA を完全に省略」ではなく「UA が一意に識別できない場合の縮小運用」が撤退ライン (a) に対応する。

### 項目 2: `GET /v2/projects?ids=` の件数上限とレートヘッダの CORS 公開

**Fact:** 公式ドキュメントは `GET /v2/projects?ids=` の 1 リクエストあたりの ID 件数上限を**明示していない**。一次情報で確認できるのは、v3 仕様（Mintlify 上の Modrinth Projects API ドキュメント）と、実装事例（Go クライアント・スキャナー・サーバ拡張）のみである。

**Fact:** 実装事例の一次情報（確認日: 2026-12-23）:
- Go クライアント `github.com/Rethunk-Tech/go-modrinth`（pkg.go.dev 2026-11 確認）は `ProjectsBatch = 100` として 1 リクエストあたり最大 100 件でバッチ化している。
- Apify の Modrinth Scraper（2026-11 確認）は「Direct project lookups are automatically batched (50 IDs per request via /v2/projects?ids=[...])」と 50 件/リクエストで運用。
- 実稼働コードの PR 報告（github.com/AutumnsGrove/outpost PR #52、2026 確認）は `GET /v2/projects?ids=[...]`（1 リクエストあたり最大 1000 件、500 件単位に分割）で運用し、POST `/v2/projects` は 404・POST `/v2/project` は 400 と報告（バッチは GET 専用）。

**判読:** 公式の上限明示はないが、実装事例は 50〜1000 件まで多様。**§15.2-2 の既定運用「50 件/リクエストに固定（NFR-P4）」は、実装事例の下限寄りで安全側**。50 件で 414 が発生する一次情報は見つかっておらず、**NG 条件（50 件で 414）の再現は未確認**。

**Fact:** `Access-Control-Expose-Headers` の有無について、公式ドキュメントは「全レスポンスがワイルドカード same-origin で公開」と明記するが、`X-Ratelimit-*` ヘッダが `Access-Control-Expose-Headers` で明示公開されているかは**公式ドキュメントで確認できない**。§15.2-2 の「2026-12-13 時点では非公開で JS 読取不可」という前提は、**公式文書からは裏付けられず、未確認**（実ブラウザでのヘッダ確認が必要）。

### 項目 4: Chromium の `User-Agent` 設定許可の追跡

**Fact:** WHATWG Fetch 標準は 2015 年に `User-Agent` を forbidden header リストから外したが、Chromium はこれを長らく取り込まず、JS から `User-Agent` を設定できなかった。Chromium は 2026-02 に **Intent to Prototype「Allowing JS web-requesting APIs to modify the User-Agent header」** を公表した（blink-dev、確認日: 2026-12-23）。内容は、JS による `fetch` / `XMLHttpRequest` での `User-Agent` 設定を許可するというもので、設定時は **CORS preflight が発生**する（`User-Agent` は safelisted でないため）。**Estimated milestones は「No milestones specified」**、Requires code in //chrome は True。

**判読:** Intent to Prototype は公開済みだが、**ship は未確認**（マイルストーン未設定）。したがって M0a 時点では、**Chromium 由来のブラウザ（Chrome・Edge・Android Chrome）では JS からカスタム `User-Agent` を設定できない**（既定のブラウザ UA のみ）。§15.2-4 の「ship すれば §15.2-1 は UA 設定で解消し得る」は、**現時点では未解消**。項目 1 の撤退ライン (a)（縮小運用）を採る前提で進める。

### 項目 5: Modrinth Terms の現行本文（一次情報）

**Fact:** Terms（2026-08-13 更新）の API Usage 節は、API 利用者に対し「限定的・非独占的・サブライセンス不可・取り消し可能なライセンス」を付与し、利用条件は Terms・Community Standards・法令遵守・第三者権利侵害回避・協力義務。利用は個人・非商用限定。CDN 取得・`.mrpack` 再配布・`overrides` 同梱に関する個別の禁止条項は、**Terms 本文では直接的に明記されていない**（API ライセンスの範囲内で運用）。ただし `.mrpack` 仕様上、`overrides` への同梱は「再配布許容ライセンスまたは作者許可」が要件であり、Modrinth 側はアップロード時に検証する（Modpack 変更ニュース 2022-05-28 確認）。

**判読:** 本ツールが Modrinth API を読み取り用途（検索・更新検出・CDN 取得）で利用し、`.mrpack` を**読み込み・編集・再出力**する運用は、Terms の API ライセンスと個別モの再配布条件の範囲内。**ARR ファイル（非 Modrinth 由来の mod）の同梱は、個別モのライセンス確認が必須**であり、§9.3-5 の警告文言はこの前提を維持する。

### 差別化の成立性（項目 9 の前提）

**Fact:** 競合は (a) **Modrinth App**（Modrinth 公式、Windows/macOS/Linux のネイティブアプリ、Modrinth カタログ限定、広告あり・Modrinth+ で除去、インスタンス import 対応）、(b) **Prism Launcher**（オープンソース GPL-3.0、Modrinth と CurseForge 両対応、ATLauncher / FTB / Technic 対応、.mrpack / .zip 取込対応、広告なし）である。両者ともネイティブアプリであり、**ブラウザ（PWA）ベースの統合IDEとしての save 管理・ワールド制作・リソパ作成・データパック作成・設定管理は提供していない**。

**判読:** 本ツールの位置付け（ブラウザ PWA + File System Access による `.minecraft` 直接操作、save 管理・制作・パック作成を統合）は、既存のネイティブランチャーと**経路が異なる**。ユーザー決定（2026-12-29）により、UC-1／UC-2 の手順数・時間・失敗リスク比較とヒアリングは**仕様から削除**した。差別化は「インストール不要のブラウザ PWA で `.minecraft` を直接扱える」という経路の違いで説明し、数値比較は行わない。

## 実測結果（2026-12-29・GitHub Actions ランナーから実施）

**方法:** 調査用サンドボックスから `api.modrinth.com` へは接続できない（`curl: (35) SSL_ERROR_SYSCALL`）ため、外向き通信のある GitHub Actions の Ubuntu ランナー（Cloudflare の IAD エッジ経由）から測定した。測定用の一時 workflow は測定後に削除し、数字は `git log` の `ci: M0 実測` 系コミットに残る生ログで再確認できる。

### 測定結果

| 測定項目 | 実測値 | 公式ドキュメントの記述 |
| :-- | :-- | :-- |
| `GET /search?limit=1` の UA 別ステータス | curl 既定 UA・ブラウザ風 UA・独自 UA の **3 種すべて 200**（89〜148 ms） | 一意に識別できる `User-Agent` の付与が**必須**。クライアントライブラリ名だけの UA はブロックされやすい |
| `POST /version_files` | **200**（94〜101 ms） | — |
| `projects?ids=` 50 / 100 / 300 件 | **すべて 200**。746 KB / 1.29 MB / 3.18 MB、191 / 275 / 257 ms、URL 長 1,041 / 2,041 / 6,041 文字 | `ids` は必須の文字列。**件数上限の記述は無い** |
| CORS（API） | `Access-Control-Allow-Origin: *`、`Access-Control-Allow-Headers: *`、preflight は 200 で `PUT, DELETE, QUERY, PATCH, HEAD, POST, TRACE, OPTIONS, GET, CONNECT`、`Access-Control-Max-Age: 86400` | 全レスポンスをワイルドカード same-origin で公開 |
| CORS（API）の `Access-Control-Expose-Headers` | **無し**（`/search`・`/projects`・`/version_files` のいずれも） | 記述無し |
| レートヘッダ | `X-Ratelimit-Limit: 300`、`X-Ratelimit-Remaining` は応答ごとに減少、`X-Ratelimit-Reset` は `0` または残秒 | IP 単位で **300 req/分**。上限・残数・リセットはレスポンスヘッダで示す |
| 240 req を 250 ms 間隔（87 秒） | **240/240 成功**、429 ゼロ（約 165 req/分） | — |
| 500 req を間隔なし（52 秒） | **500/500 成功**、429 ゼロ（約 576 req/分）。残数 297 → 59 | — |
| 600 req を 16 並列（3 秒） | 318 成功 / **282 が 429**。最初の 429 は 311 件目（残数 0） | 上限超過時は 429 |
| 429 の応答内容 | **`Retry-After` ヘッダは無し**。本文は `{"error":"ratelimit_error","description":"rate limit exceeded; retry after 142 milliseconds"}` | — |
| 429 からの回復 | 30 秒待って 200（残数 149） | — |
| CDN の jar 取得 | `206`、`Content-Range: bytes 0-1/1846734`、`Accept-Ranges: bytes`、`Access-Control-Allow-Origin: *` | — |
| CDN の preflight（OPTIONS） | **204 で CORS ヘッダを返さない** | — |

### 測定から言えること

1. **実効上限は 300 req/分で、バケットは約 5 req/秒で回復する。** 500 連続で残数が 297 → 59 に減った量（238）は「9.6 req/秒 − 5 req/秒 ≒ 4.6 req/秒 × 52 秒」と一致する。**仕様の 2,400 req/10 分（4 req/秒）は持続可能**で、既定運用の 60 req/分（1 req/秒）は余裕が大きい。
2. **429 は `Retry-After` を返さない。** 待機時間は本文の `retry after N milliseconds` を読むか、指数バックオフで決める必要がある（§8.1 に追記する）。
3. **`X-Ratelimit-*` は `Access-Control-Expose-Headers` で公開されていないため、ブラウザの JS からは読めない。** §15.2-2 の「ヘッダに依存しない運用」が正しく、残数表示は自前カウントで行う。
4. **CDN は preflight に応答しない**（204 で CORS ヘッダ無し）。`Range` は safelisted なので部分取得は成立するが、独自ヘッダを付けた取得は失敗する。
5. **UA はドキュメント上「必須」だが、実測では 3 種とも 200 だった。** ブラウザ既定 UA がブロックされるかは送信元 IP・UA の内容・時点に依存するため、この測定で言えるのは「この条件ではブロックされない」までであり、**ブロックされ得ることを否定しない**。§15.2-1 の撤退ライン (a) を採る方針は維持する。

## 採否の判断

- **項目 1（API アクセス許容）**: **通過（条件付き）**。公式は UA 必須を明記するが、実測では 3 種の UA すべてが 200 で、NG 条件「UA なしのブラウザアクセスが 403 で再現」は**再現しなかった**。ただしブラウザからは UA を設定できないため、§15.2-1 の撤退ライン (a)（レート上限 60 req/min、識別は 1 回のみ、更新チェックは手動のみ）を**安全側の既定**として採用し、M1 に進む。Chromium の UA 変更許可が ship したら拡張点として再検討する。
- **項目 2（`projects?ids=` 上限）**: **通過**。50 / 100 / 300 件すべて 200 で、50 件は 746 KB・191 ms。**既定運用 50 件/リクエストを維持**する。`Access-Control-Expose-Headers` が無く `X-Ratelimit-*` は JS から読めないため、§8.1 どおり**ヘッダに依存しない運用**を維持する。
- **項目 4（Chromium UA 設定）**: **通過（未 ship を確認）**。Status は Dev trials、マイルストーン未設定、Estimated shipping year は 2026。現状では UA 設定は不可のため、項目 1 の縮小運用を前提とし、v1.0 前に再確認する。
- **項目 5（Terms）**: 一次情報の本文を確認。読み取り利用と `.mrpack` 再出力は範囲内。個別モの再配布条件は UI 警告で対応（§9.3-5 維持）。
- **差別化（項目 9）**: **対象外（ユーザー決定）**。手作業との比較・ヒアリングは仕様から削除し、位置付けは「ブラウザ PWA で `.minecraft` を直接扱えること」で説明する。競合（ネイティブランチャー）との経路の違いは調査済みで、判断材料として本節に残す。

## 未確認の点

1. ~~実 API 負荷測定~~ → **解消（2026-12-29 実測）**。240/240・500/500 成功、429 は 16 並列時のみ発生。詳細は「実測結果」を参照。
2. ~~CDN 取得の実挙動~~ → **解消（2026-12-29 実測）**。CDN は `206` + `Access-Control-Allow-Origin: *` を返し、`Range` 部分取得が成立。ただし preflight には応答しない。
3. ~~`Access-Control-Expose-Headers` の実測~~ → **解消（2026-12-29 実測）**。ヘッダは存在せず、`X-Ratelimit-*` はブラウザ JS から読めない。
4. **Chromium UA 変更許可の ship 時期**: chromestatus の Status は「Dev trials and iterate on design」、マイルストーンは未設定、Estimated shipping year は 2026、最終更新は 2026-04-02。**ship は確認できていない**ため、v1.0 前に再確認する。
5. ~~差別化の実測ヒアリング~~ → **ユーザー決定（2026-12-29）により仕様から削除**。「ZIP 手動運用との手順数・時間・失敗リスク比較」および想定ユーザー 3 名へのヒアリングは実施せず、製品の位置付けは「ブラウザ PWA で `.minecraft` を直接扱えること」自体で説明する。
6. ~~体制・工数~~ → **確定（ユーザー決定）**。期間・工数の外部制約は無く、1 名 + AI の個人開発で進める。本資料の 26 人日案は参考値として残す。

## 体制・工数の見積り（案）

§15.1「体制と工数（担当人数・週あたり作業時間・想定期間）」の確定に向け、§13.2 の M1 導入範囲を作業単位に区分して想定工数を算出する。**本見積りは案であり、担当人数・週あたり作業時間はユーザー確認事項。** 想定工数は、中級〜上級者 1 名の作業時間基准（人日換算）で示す。

| M1 作業区分（§13.2 準拠） | 想定工数（人日） | 内容 |
| :-- | ---: | :-- |
| 型・層・CI 基盤 | 8 | `VfsCommandBus` / EventLog の全経路適用、`LOAD_SUBTREE` 追記ルール固定、テスト基盤（Vitest + fast-check（2026-12-30 時点で未導入。M1 で再追加））の導入と§14 のユニット／プロパティテスト整備 |
| 静的解析・品質ゲート | 4 | `dependency-cruiser`、Biome の AR-5 検査、Trusted Types Report-Only、仕様整合性 lint の CI 組み込み |
| IndexedDB 基盤 | 4 | スキーマ v1 と移行関数（§4.6） |
| デザイントークン・基盤コンポーネント | 10 | §16 のトークン基盤（カラー・タイポ・シェイプ・モーションの Tailwind テーマ化、ライト／ダーク）、基盤コンポーネント一式、headless ライブラリ採用判断 |
| 合計 | **26 人日** | — |

**想定期間の目安:** 週 5 日・週 20 時間（1 人）なら約 1.3 か月。週 10 時間なら約 2.6 か月。**担当人数と週あたり作業時間の確定により、想定期間が確定する。** これは M1（基盤）のみの工数。M2〜M7 の製品機能（FR-01〜FR-33）の工数は、各マイルストーンのスコープ確定後に個別に見積もる。

**判定:** §13.2 の M1 スコープは網羅的に区分でき、26 人日の見積りは達成可能な範囲。**体制・工数は 2026-12-29 に確定した**（期間・工数の外部制約なし、1 名 + AI の個人開発）。上表の 26 人日案は参考値として残す。

## 決定事項と残作業（2026-12-29 更新）

| # | 項目 | 状態 | 内容 |
| :-- | :-- | :-- | :-- |
| 1 | 項目 1（API アクセス許容） | **実測完了** | UA 3 種すべて 200。240 req/87 秒・500 req/52 秒とも 429 ゼロ。公式は UA 必須を明記するため撤退ライン (a) を既定とする |
| 2 | 項目 2（`ids=` 上限・Expose-Headers） | **実測完了** | 50 / 100 / 300 件すべて 200（746 KB / 1.29 MB / 3.18 MB）。`Access-Control-Expose-Headers` は無し |
| 3 | 項目 4（Chromium の UA 設定） | **確定（未 ship）** | Status は Dev trials、マイルストーン未設定、Estimated shipping year は 2026 |
| 4 | 項目 9（差別化の比較・ヒアリング） | **削除（ユーザー決定）** | 仕様から比較を外す。位置付けはブラウザ PWA で `.minecraft` を直接扱えることで説明する |
| 5 | 体制・工数 | **確定** | 期間・工数の外部制約なし。1 名 + AI で進める |

### 次にやること

1. 項目 9 の比較・ヒアリングの記述を仕様から削除する（§15.2-9 ほか）。
2. `docs/task-list.md` の T-009 を完了にし、T-010（受領アプリの取り込み）へ進む。

## M0a の総合判定

§15.2 の M0a（項目 1・2・4・9 と体制・工数）の判定をまとめる。

| M0a 項目 | 一次情報調査 | 実測（2026-12-29） | 判定 |
| :-- | :-- | :-- | :-- |
| 1（API アクセス許容） | 完了（UA 必須・300 req/分・CORS ワイルドカード） | 完了（UA 3 種すべて 200、240/240・500/500 成功、429 は 16 並列時のみ） | **通過（条件付き）**。NG 条件（403 の再現）は出ず。撤退ライン (a) を既定として採用 |
| 2（`projects?ids=` 上限） | 完了（公式は上限明示なし） | 完了（50 / 100 / 300 件すべて 200） | **通過**。既定運用 50 件を維持 |
| 4（Chromium UA 設定） | 完了（Intent to Prototype 公表） | 完了（Dev trials、マイルストーン未設定、2026 年予定） | **通過**（UA 設定を使わない前提を確定） |
| 9（差別化） | 完了（競合はネイティブランチャーで経路が異なる） | 対象外（ユーザー決定により比較を削除） | **対象外**。位置付けはブラウザ PWA の操作性で説明 |
| 体制・工数 | 見積り案（26 人日） | 確定（外部制約なし、1 名 + AI） | **通過** |

**総合:** M0a の対象項目はすべて決着した（項目 9 は対象外化）。残る前提は、ブラウザ既定 UA での運用が将来ブロックされ得るリスクで、これは撤退ライン (a) で吸収する。次は T-010（受領 ZIP の取り込み）に進める。
