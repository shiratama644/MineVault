import type { QueueProgress } from "@shared/core/analysis/AnalysisQueue"
import {
  cleanupStaging,
  deleteInstance,
  importArchive,
  listInstances,
  mountFolder,
  type OpenResult,
  reopenInstance,
} from "@shared/core/instance/manager"
import { InstanceSession, type SessionState } from "@shared/core/session/InstanceSession"
import type { LogEvent } from "@shared/infra/vfs/event-log"
import { IrreversibleError, type VfsCommand } from "@shared/infra/vfs/vfs-commands"
import { errMsg, formatBytes } from "@shared/lib/format"
import { useUi } from "@shared/stores/ui"
import type { InstanceRecord } from "@shared/types"
import type { ProgressInfo } from "@shared/types/vfs"
import { create } from "zustand"

type Data = Omit<SessionState, "record"> & { record: InstanceRecord | null }

const blank = (): Data => ({
  record: null,
  nodes: {},
  rootEntries: [],
  modMeta: {},
  packMeta: {},
  updates: {},
  diagnostics: [],
  matrix: null,
  loaderVersions: [],
  loaderSource: "none",
  pendingCount: 0,
  stage: 0,
  identifyState: "idle",
  mcMismatch: 0,
  events: [],
})

interface InstanceStore extends Data {
  instances: InstanceRecord[]
  session: InstanceSession | null
  status: "boot" | "idle" | "opening" | "ready"
  /** モーダルではない前景タスク（インポート・エクスポート等）の進捗 */
  busy: { label: string; progress?: ProgressInfo } | null
  /** バックグラウンド解析キューの進捗 */
  task: QueueProgress | null
  fsaGuide: string | null
  needsPermission: InstanceRecord | null
  quarantined: string[]
  init(): Promise<void>
  refreshList(): Promise<void>
  mount(): Promise<void>
  importFile(file: File): Promise<void>
  createSample(): Promise<void>
  open(record: InstanceRecord, request: boolean): Promise<void>
  close(): void
  remove(record: InstanceRecord): Promise<void>
  run(cmd: VfsCommand): Promise<LogEvent | null>
  undo(): Promise<void>
  setBusy(label: string | null, progress?: ProgressInfo): void
  dismissGuide(): void
}

export const useInstance = create<InstanceStore>((set, get) => {
  const attach = async (res: OpenResult) => {
    get().session?.dispose()
    set({
      ...blank(),
      record: res.record,
      status: "opening",
      session: null,
      task: null,
      quarantined: res.quarantined ?? [],
    })
    const session = await InstanceSession.open(
      res.record,
      res.base,
      (patch) => {
        if (get().session === session) set(patch as Partial<InstanceStore>)
      },
      (p) => {
        if (get().session === session) set({ task: p.state === "idle" ? null : p })
      },
    )
    set({ session, events: session.state.events, pendingCount: session.state.pendingCount })
    if (res.mrpackMeta)
      await session.exec({
        type: "APPLY_MRPACK_META",
        meta: res.mrpackMeta,
        label: `.mrpack メタ情報を適用（${Object.keys(res.mrpackMeta.mrpackFiles).length} ファイル）`,
      })
    await session.start()
    set({ status: "ready" })
    await get().refreshList()
    const ui = useUi.getState()
    for (const n of res.notes ?? []) ui.toast(n, "info")
    if (res.record.backend === "fsa") {
      // 前回の同期がコミット途中で中断されていた場合は、RollbackJournal からの復旧を案内する
      const journal = await session.lastJournal().catch(() => undefined)
      if (journal?.status === "committing")
        ui.toast(
          "前回の実フォルダ同期が途中で中断されています。操作履歴からロールバックできます。",
          "warning",
          { label: "履歴を開く", run: () => ui.openSub("instance", "history") },
        )
    }
    if (res.quarantined?.length)
      ui.toast(
        `不正なパスを含む ${res.quarantined.length} 件のエントリを PathGuard が拒否・隔離しました`,
        "warning",
      )
    try {
      localStorage.setItem("mcide.last", res.record.id)
    } catch {
      /* noop */
    }
  }

  const fail = (e: unknown) => {
    const guide = (e as { guide?: boolean }).guide
    if ((e as Error).name === "FsaAccessError") {
      if (guide) set({ fsaGuide: errMsg(e) })
      else useUi.getState().toast(errMsg(e), "error")
    } else if (
      (e as Error).name === "NonFabricError" ||
      (e as Error).name === "MrpackFormatError"
    ) {
      const issues = (e as { issues?: string[] }).issues ?? []
      void useUi.getState().ask({
        title:
          (e as Error).name === "NonFabricError"
            ? "Fabric専用のため非対応"
            : ".mrpack を読み込めません",
        message: errMsg(e),
        details: issues,
        confirmLabel: "閉じる",
        cancelLabel: "",
      })
    } else {
      console.error(e)
      useUi.getState().toast(errMsg(e), "error")
    }
    set((s) => ({ status: s.session ? "ready" : "idle", busy: null }))
  }

  return {
    ...blank(),
    instances: [],
    session: null,
    status: "boot",
    busy: null,
    task: null,
    fsaGuide: null,
    needsPermission: null,
    quarantined: [],

    async init() {
      void cleanupStaging()
      await get().refreshList()
      set({ status: "idle" })
      let last: string | null = null
      try {
        last = localStorage.getItem("mcide.last")
      } catch {
        /* noop */
      }
      const rec = get().instances.find((r) => r.id === last)
      if (rec) await get().open(rec, false)
    },

    async refreshList() {
      set({ instances: await listInstances() })
    },

    async mount() {
      try {
        set({ busy: { label: "フォルダをマウントしています" } })
        const res = await mountFolder()
        await attach(res)
        set({ busy: null })
      } catch (e) {
        fail(e)
      }
    },

    async importFile(file) {
      try {
        set({ busy: { label: `${file.name} を展開しています` } })
        const res = await importArchive(file, (progress) =>
          set({ busy: { label: `${file.name} を OPFS へ展開しています`, progress } }),
        )
        await attach(res)
        set({ busy: null })
      } catch (e) {
        fail(e)
      }
    },

    async createSample() {
      try {
        set({ busy: { label: "サンプルインスタンスを作成しています" } })
        const { createSample } = await import("@shared/core/instance/sample")
        await attach(await createSample())
        set({ busy: null })
      } catch (e) {
        fail(e)
      }
    },

    async open(record, request) {
      try {
        set({ needsPermission: null })
        const res = await reopenInstance(record, request)
        if (res === "permission") {
          set({ needsPermission: record })
          return
        }
        if (res === "missing") {
          useUi
            .getState()
            .toast(
              `「${record.name}」の保存データが見つかりません（一時ストレージが破棄された可能性があります）`,
              "warning",
            )
          await deleteInstance(record)
          await get().refreshList()
          return
        }
        await attach(res)
      } catch (e) {
        fail(e)
      }
    },

    close() {
      get().session?.dispose()
      set({ ...blank(), session: null, status: "idle", task: null, quarantined: [] })
      try {
        localStorage.removeItem("mcide.last")
      } catch {
        /* noop */
      }
    },

    async remove(record) {
      if (get().record?.id === record.id) get().close()
      await deleteInstance(record)
      await get().refreshList()
    },

    /** コマンド実行の共通入口。Undo 不可になる巨大データは確認ダイアログを挟む */
    async run(cmd) {
      const s = get().session
      if (!s) return null
      try {
        return await s.exec(cmd)
      } catch (e) {
        if (e instanceof IrreversibleError) {
          const ok = await useUi.getState().ask({
            title: "Undo できない操作です",
            message: `対象（${formatBytes(e.bytes)}）が大きいため、取り消し用の退避データを作成できません。このまま実行しますか？`,
            confirmLabel: "実行する",
            danger: true,
          })
          return ok ? s.exec(cmd, { allowIrreversible: true }) : null
        }
        throw e
      }
    },

    async undo() {
      const s = get().session
      if (!s) return
      try {
        const ev = await s.undo()
        useUi
          .getState()
          .toast(
            ev ? `取り消しました: ${ev.label}` : "取り消せる操作がありません",
            ev ? "success" : "info",
          )
      } catch (e) {
        useUi.getState().toast(errMsg(e), "error")
      }
    },

    setBusy(label, progress) {
      set({ busy: label ? { label, progress } : null })
    },
    dismissGuide() {
      set({ fsaGuide: null })
    },
  }
})

export const session = () => useInstance.getState().session
