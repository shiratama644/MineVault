import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import type { VfsNode } from "@shared/types"

export function displayTitle(n: VfsNode, modName?: string) {
  return (
    n.modrinth?.title ?? modName ?? n.name.replace(/\.disabled$/, "").replace(/\.(jar|zip)$/i, "")
  )
}

/** 逆依存を確認してから無効化 / 削除する（ドライラン） */
export async function toggleWithCheck(n: VfsNode) {
  const s = useInstance.getState().session
  if (!s) return
  if (!n.isDisabledMod && n.category === "mods") {
    const imp = s.impactOf(n.path)
    const affected = [
      ...imp.local.map((l) => `${l.name}（${l.via} に依存）`),
      ...imp.remote.map((r) => `${r.name}（Modrinth 上の必須依存）`),
    ]
    if (
      affected.length &&
      !(await useUi.getState().ask({
        title: "他の MOD に影響します",
        message: `「${displayTitle(n, useInstance.getState().modMeta[n.path]?.name)}」を無効化すると、次の MOD が起動できなくなる可能性があります。`,
        details: affected,
        confirmLabel: "無効化する",
        danger: true,
      }))
    )
      return
  }
  await guard(() => s.toggle(n.path))
}

export async function removeWithCheck(n: VfsNode): Promise<boolean> {
  const s = useInstance.getState().session
  if (!s) return false
  const imp =
    n.category === "mods" && !n.isDisabledMod ? s.impactOf(n.path) : { local: [], remote: [] }
  const affected = [
    ...imp.local.map((l) => `${l.name}（${l.via} に依存）`),
    ...imp.remote.map((r) => `${r.name}（Modrinth 上の必須依存）`),
  ]
  const title = displayTitle(n, useInstance.getState().modMeta[n.path]?.name)
  const ok = await useUi.getState().ask({
    title: `「${title}」を削除しますか？`,
    message: affected.length
      ? "次の MOD がこのファイルに依存しています。削除前に自動スナップショットを作成します。"
      : "削除前に自動スナップショットを作成します。操作履歴から取り消せます。",
    details: affected,
    confirmLabel: "削除",
    danger: true,
  })
  if (!ok) return false
  await guard(() => s.removeContent([n.path], `削除: ${title}`), "削除しました")
  return true
}
