/**
 * プロパティテスト用の生成器（fast-check）。
 * 「業務上ありえる入力」だけを生成する。不正入力は個別の例示テストで扱う。
 */
import * as fc from "fast-check"

/** 数値 3 つの版番号 "x.y.z"（各 0〜99） */
export const semverArb = fc
  .tuple(fc.nat({ max: 99 }), fc.nat({ max: 99 }), fc.nat({ max: 99 }))
  .map(([a, b, c]) => `${a}.${b}.${c}`)

/** 小文字 16 進の文字列（SHA・ID の代用） */
export const hexArb = (length: number) => fc.stringMatching(new RegExp(`^[0-9a-f]{${length}}$`))

/** 英数字のみの値（設定ファイルの値として安全な文字） */
export const alnumArb = fc.stringMatching(/^[a-zA-Z0-9]{1,12}$/)

/** 設定ファイルのキー（小文字で始まる英数字・ドット区切り） */
export const configKeyArb = fc.stringMatching(/^[a-z][a-z0-9]{0,7}(\.[a-z][a-z0-9]{0,5})?$/)
