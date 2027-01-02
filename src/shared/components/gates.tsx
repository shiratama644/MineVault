import { useUi } from "@shared/stores/ui"
import { Button } from "@shared/ui/Button"
import { EmptyState } from "@shared/ui/Feedback"
import type { ReactNode } from "react"

export function NeedInstance({ children }: { children?: ReactNode }) {
  const setTab = useUi((s) => s.setTab)
  return (
    <EmptyState
      icon="deployed_code"
      title="インスタンスが開かれていません"
      action={
        <Button icon="folder_open" onClick={() => setTab("instance")}>
          インスタンスを開く
        </Button>
      }
    >
      {children ??
        "「インスタンス」タブで .minecraft フォルダのマウント、または ZIP / .mrpack のインポートを行ってください。"}
    </EmptyState>
  )
}

/** CORS 等で自動取得できなかったファイルの「手動取得が必要」リスト */
