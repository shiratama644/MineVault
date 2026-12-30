import { useCallback, useEffect, useState } from "react"
import { pickFiles } from "@/components/common"
import { BottomSheet } from "@/components/ui/BottomSheet"
import { Button, IconButton } from "@/components/ui/Button"
import { Card } from "@/components/ui/Card"
import { EmptyState } from "@/components/ui/Feedback"
import { Icon } from "@/components/ui/Icon"
import { Centered } from "@/components/ui/Section"
import { TextField } from "@/components/ui/TextField"
import { uid } from "@/lib/core/format"
import { readServers, saveServers } from "@/lib/core/services"
import { useInstance } from "@/stores/instance"
import { guard } from "@/stores/ui"
import type { ServerEntry } from "@/types"

async function toIconBase64(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const c = document.createElement("canvas")
  c.width = 64
  c.height = 64
  const g = c.getContext("2d")!
  g.imageSmoothingEnabled = false
  g.drawImage(bmp, 0, 0, 64, 64)
  return c.toDataURL("image/png").replace(/^data:image\/png;base64,/, "")
}

function ServerIcon({ icon }: { icon?: string }) {
  return icon ? (
    <img
      src={`data:image/png;base64,${icon}`}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      decoding="async"
      className="aspect-square h-12 w-12 shrink-0 rounded-md bg-surface-container-highest"
      style={{ imageRendering: "pixelated" }}
    />
  ) : (
    <span className="grid aspect-square h-12 w-12 shrink-0 place-items-center rounded-md bg-surface-container-highest text-on-surface-variant">
      <Icon name="dns" />
    </span>
  )
}

/** servers.dat（非圧縮 NBT）の閲覧・新規追加・編集・並び替え・削除。保存は EDIT_SERVERS_DAT 経由で Undo 可能 */
export default function ServersScreen() {
  const session = useInstance((s) => s.session)
  const nEvents = useInstance((s) => s.events.length)
  const [entries, setEntries] = useState<ServerEntry[] | null>(null)
  const [dirty, setDirty] = useState(false)
  const [changes, setChanges] = useState<string[]>([])
  const [edit, setEdit] = useState<ServerEntry | null>(null)

  const load = useCallback(async () => {
    if (!session) return
    setEntries((await guard(() => readServers(session))) ?? [])
    setDirty(false)
    setChanges([])
  }, [session])
  useEffect(() => {
    if (!dirty) void load()
  }, [load, nEvents]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!session) return null
  if (!entries) return <Centered />

  const mutate = (next: ServerEntry[], what: string) => {
    setEntries(next)
    setDirty(true)
    setChanges((c) => [...c, what])
  }
  const move = (i: number, d: number) => {
    const next = [...entries]
    const [x] = next.splice(i, 1)
    next.splice(i + d, 0, x)
    mutate(next, "並び替え")
  }
  const validIp = (ip: string) =>
    /^[^\s:]+(:\d{1,5})?$|^\[[0-9a-fA-F:]+\](:\d{1,5})?$/.test(ip.trim())

  return (
    <div className="px-4 pb-28 pt-2">
      {entries.length === 0 ? (
        <EmptyState icon="dns" title="サーバーが登録されていません">
          「追加」からマルチプレイサーバーを登録できます。
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {entries.map((e, i) => (
            <Card key={e.key} className="flex items-center gap-2 p-2 pl-3">
              <ServerIcon icon={e.icon} />
              <button
                type="button"
                className="min-h-12 min-w-0 flex-1 text-left"
                onClick={() => setEdit(e)}
              >
                <span className="block truncate type-title">{e.name || "（名称なし）"}</span>
                <span className="block truncate font-mono text-xs text-on-surface-variant">
                  {e.ip}
                </span>
              </button>
              <div className="flex shrink-0">
                <IconButton
                  icon="arrow_upward"
                  label="上へ"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                />
                <IconButton
                  icon="arrow_downward"
                  label="下へ"
                  disabled={i === entries.length - 1}
                  onClick={() => move(i, 1)}
                />
                <IconButton
                  icon="delete"
                  label="削除"
                  onClick={() =>
                    mutate(
                      entries.filter((x) => x.key !== e.key),
                      `削除: ${e.name}`,
                    )
                  }
                />
              </div>
            </Card>
          ))}
        </div>
      )}
      <div className="safe-b pointer-events-none sticky bottom-0 -mx-4 mt-4 flex justify-end gap-2 bg-gradient-to-t from-surface via-surface/90 to-transparent px-4 pt-6">
        {dirty && (
          <Button className="pointer-events-auto mb-3" variant="text" onClick={() => void load()}>
            変更を破棄
          </Button>
        )}
        <Button
          className="pointer-events-auto mb-3"
          variant="tonal"
          icon="add"
          onClick={() =>
            setEdit({
              key: uid("srv-"),
              name: "Minecraft Server",
              ip: "",
              acceptTextures: null,
              hidden: false,
            })
          }
        >
          追加
        </Button>
        <Button
          className="pointer-events-auto mb-3"
          icon="save"
          disabled={!dirty}
          onClick={() =>
            void guard(async () => {
              await saveServers(session, entries, [...new Set(changes)].slice(0, 3).join("・"))
              setDirty(false)
              setChanges([])
            }, "servers.dat を保存しました")
          }
        >
          保存
        </Button>
      </div>

      <BottomSheet
        open={!!edit}
        onClose={() => setEdit(null)}
        title={
          edit && entries.some((x) => x.key === edit.key) ? "サーバーを編集" : "サーバーを追加"
        }
        actions={
          <>
            <Button variant="text" onClick={() => setEdit(null)}>
              キャンセル
            </Button>
            <Button
              disabled={!edit || !edit.name.trim() || !validIp(edit.ip)}
              onClick={() => {
                if (!edit) return
                const exists = entries.some((x) => x.key === edit.key)
                const clean = { ...edit, name: edit.name.trim(), ip: edit.ip.trim() }
                mutate(
                  exists
                    ? entries.map((x) => (x.key === edit.key ? clean : x))
                    : [...entries, clean],
                  `${exists ? "編集" : "追加"}: ${clean.name}`,
                )
                setEdit(null)
              }}
            >
              OK
            </Button>
          </>
        }
      >
        {edit && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <ServerIcon icon={edit.icon} />
              <Button
                size="sm"
                variant="tonal"
                icon="image"
                onClick={async () => {
                  const [f] = await pickFiles("image/png,image/jpeg,image/webp")
                  if (f) await guard(async () => setEdit({ ...edit, icon: await toIconBase64(f) }))
                }}
              >
                アイコンを選択
              </Button>
              {edit.icon && (
                <Button
                  size="sm"
                  variant="text"
                  onClick={() => setEdit({ ...edit, icon: undefined })}
                >
                  削除
                </Button>
              )}
            </div>
            <TextField
              label="サーバー名"
              value={edit.name}
              onChange={(v) => setEdit({ ...edit, name: v })}
              autoFocus
            />
            <TextField
              label="サーバーアドレス"
              value={edit.ip}
              onChange={(v) => setEdit({ ...edit, ip: v })}
              placeholder="play.example.com:25565"
              mono
              inputMode="url"
              error={edit.ip && !validIp(edit.ip) ? "アドレスの形式が正しくありません" : null}
            />
          </div>
        )}
      </BottomSheet>
    </div>
  )
}
