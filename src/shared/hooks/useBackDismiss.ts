import { useEffect, useRef } from "react"

// Android の「戻る」操作でオーバーレイを閉じるための履歴スタック
const backStack: (() => void)[] = []

let ignorePop = 0
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    if (ignorePop > 0) {
      ignorePop--
      return
    }
    backStack.pop()?.()
  })
}

export function useBackDismiss(open: boolean, onClose: () => void) {
  const ref = useRef(onClose)
  ref.current = onClose
  useEffect(() => {
    if (!open) return
    const fn = () => ref.current()
    backStack.push(fn)
    let pushed = false
    try {
      history.pushState({ overlay: backStack.length }, "")
      pushed = true
    } catch {
      /* サンドボックス環境では履歴操作不可 */
    }
    return () => {
      const i = backStack.lastIndexOf(fn)
      if (i < 0) return // 戻る操作で既に閉じられた
      backStack.splice(i, 1)
      if (pushed) {
        ignorePop++
        try {
          history.back()
        } catch {
          ignorePop--
        }
      }
    }
  }, [open])
}
