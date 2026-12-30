import { ContentIcon } from "@shared/components/common"
import { formatBytes } from "@shared/lib/format"
import { useInstance } from "@shared/stores/instance"
import { guard, useUi } from "@shared/stores/ui"
import { CATEGORY_LABEL, type UnknownState } from "@shared/types"
import { Badge } from "@shared/ui/Badge"
import { Button } from "@shared/ui/Button"
import { Card } from "@shared/ui/Card"
import { Banner, EmptyState } from "@shared/ui/Feedback"

/** Unknown（Modrinth 未登録ファイル）整理: 個別・一括で 保持(keep) / 削除(delete) を選択する */
export default function UnknownScreen() {
  const session = useInstance((s) => s.session)
  const nodes = useInstance((s) => s.nodes)
  const modMeta = useInstance((s) => s.modMeta)
  const identifyState = useInstance((s) => s.identifyState)
  const stage = useInstance((s) => s.stage)
  const ask = useUi((s) => s.ask)
  if (!session) return null
  const items = Object.values(nodes)
    .filter((n) => n.unknownState)
    .sort((a, b) => a.path.localeCompare(b.path))
  const pending = items.filter((n) => n.unknownState === "pending")
  const toDelete = items.filter((n) => n.unknownState === "delete")
  const set = (paths: string[], st: UnknownState) =>
    void guard(() => session.setUnknownState(paths, st))

  const apply = async () => {
    if (
      !(await ask({
        title: `${toDelete.length} 件を削除しますか？`,
        message:
          "削除前に自動スナップショットを作成します。操作履歴・スナップショットから復元できます。",
        details: toDelete.map((n) => n.path),
        confirmLabel: "削除を実行",
        danger: true,
      }))
    )
      return
    await guard(
      () =>
        session.removeContent(
          toDelete.map((n) => n.path),
          `Unknown 整理（${toDelete.length} 件削除）`,
        ),
      `${toDelete.length} 件を削除しました`,
    )
  }

  return (
    <div className="px-4 pb-28">
      {identifyState === "offline" && (
        <Banner tone="warning" className="mt-2" title="Modrinth と照合できていません">
          オフラインまたは API
          障害のため、ハッシュ照合が保留中です。オンライン時に「MOD・パック」→「更新を確認」で再照合できます。
        </Banner>
      )}
      {stage < 3 && identifyState !== "offline" && (
        <Banner tone="info" className="mt-2">
          ハッシュ計算と Modrinth 照合が進行中です。完了すると未登録ファイルがここに表示されます。
        </Banner>
      )}
      {pending.length > 0 && (
        <Banner
          tone="warning"
          className="mt-2"
          title={`未整理のファイルが ${pending.length} 件あります`}
          actions={
            <>
              <Button
                size="sm"
                variant="tonal"
                onClick={() =>
                  set(
                    pending.map((n) => n.path),
                    "keep",
                  )
                }
              >
                すべて保持
              </Button>
              <Button
                size="sm"
                variant="outlined"
                onClick={() =>
                  set(
                    pending.map((n) => n.path),
                    "delete",
                  )
                }
              >
                すべて削除対象に
              </Button>
            </>
          }
        >
          SHA-512 が Modrinth に登録されていないファイルです。保持すると .mrpack 出力時に overrides
          へ同梱されます。
        </Banner>
      )}
      {items.length === 0 ? (
        <EmptyState icon="verified" title="Unknown ファイルはありません">
          すべてのファイルが Modrinth で特定されているか、まだ照合が完了していません。
        </EmptyState>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          {items.map((n) => {
            const m = modMeta[n.path]
            return (
              <Card key={n.path} className="cv-auto p-3" selected={n.unknownState === "delete"}>
                <div className="flex items-center gap-3">
                  <ContentIcon node={n} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate type-title">{m?.name ?? n.name}</p>
                    <p className="truncate font-mono text-[11px] opacity-70">{n.path}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge>{CATEGORY_LABEL[n.category ?? "mods"]}</Badge>
                      <Badge>{formatBytes(n.fingerprint.size)}</Badge>
                      {m ? (
                        <>
                          <Badge tone="primary">id: {m.id}</Badge>
                          <Badge>v{m.version}</Badge>
                        </>
                      ) : (
                        n.category === "mods" && <Badge tone="warning">fabric.mod.json なし</Badge>
                      )}
                      {n.isDisabledMod && <Badge>無効化中</Badge>}
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant={n.unknownState === "keep" ? "filled" : "outlined"}
                    selected={n.unknownState === "keep"}
                    icon="check"
                    onClick={() => set([n.path], "keep")}
                  >
                    保持
                  </Button>
                  <Button
                    size="sm"
                    variant={n.unknownState === "delete" ? "danger" : "outlined"}
                    selected={n.unknownState === "delete"}
                    icon="delete"
                    onClick={() => set([n.path], "delete")}
                  >
                    削除
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
      {toDelete.length > 0 && (
        <div className="safe-b pointer-events-none sticky bottom-0 -mx-4 mt-4 flex justify-end bg-gradient-to-t from-surface via-surface/90 to-transparent px-4 pt-6">
          <Button
            className="pointer-events-auto mb-3"
            variant="danger"
            icon="delete"
            onClick={() => void apply()}
          >
            削除対象 {toDelete.length} 件を適用
          </Button>
        </div>
      )}
    </div>
  )
}
