# テストの書き方（Vitest 共通ルール）

`tests/app/` の単体・結合テストを書くときの約束事です。既存テストもこの形に揃えています。カバレッジの現状は [`coverage-2026-12-29.md`](./coverage-2026-12-29.md) を参照してください。

## 道具の役割

| ライブラリ | 使う場面 | 置き場所（例） |
| :-- | :-- | :-- |
| `@faker-js/faker` | 名前・ID・日付など、値そのものに意味が無いデータ | `tests/app/support/factories.ts` |
| `fishery` | 型付きのテストデータ（ファクトリ）。既定値＋上書きで組み立てる | `tests/app/support/factories.ts` |
| `fast-check` | 入力の範囲全体で成り立つ性質（反対称性・往復・不変条件） | 各テストの `describe("性質（fast-check）")` |
| `vitest-mock-extended` | 型付きの依存モック（`mock<T>()`）。呼び出しの検証に使う | 依存を差し替える各テスト |
| `msw` | HTTP 通信のインターセプト（Modrinth API など） | `tests/app/support/http.ts` を経由 |
| `@testing-library/react` ・ `@testing-library/dom` ・ `@testing-library/jest-dom` | UI コンポーネントの描画と、ユーザーに見える振る舞いの検証（後述） | `tests/app/shared/ui/`・`tests/app/features/**/components/` |
| `@testing-library/user-event` | DOM 上の操作（クリック・入力・選択）の再現。`fireEvent` より優先する | DOM テストの各ファイル |
| `jsdom` | DOM テストの実行環境（Vitest の `jsdom` 環境） | ファイル先頭の `// @vitest-environment jsdom` |

## 共通の前提（`tests/app/support/setup.ts`）

- 乱数の種は `TEST_SEED` で固定する。`faker` と `fast-check` は毎テストその種から始まるため、失敗は同じ入力で再現できる。
- `Math.random()` や現在時刻に依存する検証を書かない。時刻が要る場合は `vi.useFakeTimers({ toFake: ["Date"] })` で固定する。
- **乱数はテストごとに同じ列へ戻る。** そのため、モジュール内にキャッシュを持つ対象（`modrinth/api.ts` など）へ `faker` の値をそのまま ID として渡すと、テスト間で衝突する。連番（`sequence` やカウンタ）を併用して一意にする。

## ファクトリの使い方

```ts
import { parsedModFactory, engineModFactory } from "../../support/factories"

// 既定値で組み立て、検証に効く項目だけを明示する
const mod = parsedModFactory.build({ id: "a", version: "1.0.0", depends: { b: [">=2"] } })
const file = engineModFactory.build({ path: "mods/a.jar", fileName: "a.jar", mod })
```

- 既定値は「型と業務制約を満たす」ものにする。期待値に現れる項目（版番号など）は、テスト側で明示する。
- 表示名（`name`）は既定で持たない。名前の表示を検証するテストだけが指定する。
- 新しいモデルを増やすときは、`factories.ts` に `Factory.define<型>` を追加し、必須項目を全部埋める。

## プロパティテストの使い方

```ts
import * as fc from "fast-check"
import { semverArb } from "../../support/arbitraries"

it("compareVersions は反対称的である", () => {
  fc.assert(fc.property(semverArb, semverArb, (a, b) => {
    expect(Math.sign(compareVersions(a, b))).toBe(-Math.sign(compareVersions(b, a)))
  }))
})
```

- 生成器は `tests/app/support/arbitraries.ts` に置く。業務上ありえる入力だけを生成し、不正入力は例示テストで扱う。
- 非同期処理は `fc.asyncProperty` と `await fc.assert(...)` を使う。試行ごとに独立した状態（VFS・ログ）を作る。
- 反例が見つかったら、その入力を例示テストに昇格させてから修正する。

## モックの使い方

```ts
import { mock, mockReset, type MockProxy } from "vitest-mock-extended"

const hooks: MockProxy<BusHooks> = mock<BusHooks>()
hooks.getMeta.mockReturnValue({ name: "x" })
// ... 実行 ...
expect(hooks.onChange).toHaveBeenCalledWith(expect.objectContaining({ written: ["a"] }), expect.anything(), false)
```

- モジュールの差し替えは `vi.hoisted(async () => { const { mock } = await import("vitest-mock-extended"); ... })` で行う（`vi.mock` の巻き上げに合わせるため）。
- 呼び出し回数・引数の検証を必ず入れる。「呼ばれたこと」だけを確かめるテストは、呼び出しの中身を検証する。

## HTTP のモック（msw）

```ts
import { http, HttpResponse } from "msw"
import { server, setupMockServer } from "../../support/http"

setupMockServer()  // ファイル先頭で 1 回呼ぶ

server.use(http.get(`${API}/version/:id`, () => HttpResponse.json(version)))
```

- 登録されていない URL へのリクエストは失敗させる（`onUnhandledRequest: "error"`）。実ネットワークへ出ないことを保証する。
- 再試行（指数バックオフ）を含む経路は待ち時間が出る。件数を絞り、必要なら `vi.useFakeTimers` を検討する。

## 検証の書き方（禁止事項を含む）

- **アサーションのないテストを書かない。** `toBeDefined()` だけ、`expect(true)`、「例外が出ないこと」だけの確認は、振る舞いを検証していない。
- 正常系・境界値・異常系を扱う。分岐は必ず両方向を確かめる。
- 過剰なスナップショットで済ませない。期待値は読める形で書く。
- 実通信・実時刻・実乱数に依存しない。
- レイヤー境界を守る。テストも `shared/` から `app/` や `features/` を import しない（既存の `core.test.ts` の一部を除く）。

## DOM テスト（UI コンポーネント）

- DOM を使うテストは、ファイル先頭に `// @vitest-environment jsdom` を置く。既存の Node 向けテストはそのまま `node` 環境で動く。
- 描画と後始末は `tests/app/support/dom.tsx` の `renderUi` と `userEvent` / `screen` / `waitFor` / `within` を使う。`Dialog`・`BottomSheet` の描画先（`OverlayRootContext`）も `renderUi` が用意する。
- 問い合わせは `getByRole`・`getByLabelText`・`getByText` を優先する。`getByTestId` や CSS クラスでは探さない。
- 操作は `userEvent.setup()` の `user.click` / `user.type` / `user.selectOptions` で行う。`fireEvent` は使わない（範囲スライダーなど `userEvent` で表現できない操作に限り例外とし、理由を書く）。
- 内部 state・クラス名・コンポーネント内部の関数は検証しない。見えている結果（表示・無効化・保存されるデータ）を検証する。
- 外部入出力（`@shared/core/services` など）は `vi.mock` で差し替え、実通信・実ファイルに触れない。セッションなどの依存は `vitest-mock-extended` の `mock<T>()` で作る。
- 既知の不具合は、修正までの間 `it.fails` で記録する。修正したら `it` に戻す。
- ブラウザ API の補完と記録用の差し替えは `dom.tsx` に集約する（いずれもテストごとに後始末する）:
  - `stubLayoutHeight(px)`: 仮想リスト（`useVirtualizer`）が項目を描画できるよう、表示領域の高さだけを与える。レイアウトは検証しない。
  - `recordIntersections()`: `IntersectionObserver` を記録用に差し替え、`intersectVisible()` で「末尾が見えた」ことを手動で通知する（無限読み込み）。
  - `answerConfirm(ok)`: 確認ダイアログ（`useUi.ask`）の要求内容を返し、選んだ答えを返す。表示を担う `ConfirmHost` は `AppShell` 内にあり単体で描画できないため、応答はストア経由になる。
  - ストア（`useInstance`・`useUi`・`useDryRun`）は各テスト後に初期状態へ戻す。テストごとに `setState` で必要な状態を入れる。
- debounce（検索語の 300ms）は fake timer を使わず、`waitFor` で実時間を待つ。
