import { FsaVfs } from "@shared/infra/adapters/HandleVfs"
import { PathGuardError } from "@shared/infra/security/path-guard"
import { MemDir } from "@shared/infra/storage/opfs"
import { EventLog } from "@shared/infra/vfs/event-log"
import {
  type BusHooks,
  type ChangeSet,
  IrreversibleError,
  VfsCommandBus,
} from "@shared/infra/vfs/vfs-commands"
import * as fc from "fast-check"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { type MockProxy, mock } from "vitest-mock-extended"

// 実ファイル操作は MemDir（OPFS/FSA 互換のメモリ上ディレクトリ）で行う。
// 永続化は storage が IndexedDB 不在時にメモリへ退避するため、副作用は外へ出ない。
let vfs: FsaVfs
let undoStore: FsaVfs
let log: EventLog
let meta: { value: unknown }
let hooks: MockProxy<BusHooks>
let bus: VfsCommandBus

/** 直近の変更通知（onChange の引数）を読む。通知が無いのはテストの前提違反なので失敗させる */
const lastChange = (): { change: ChangeSet; isUndo: boolean } => {
  const call = hooks.onChange.mock.lastCall
  if (!call) throw new Error("onChange が呼ばれていません")
  const [change, , isUndo] = call
  return { change, isUndo }
}

beforeEach(() => {
  vfs = new FsaVfs(`vfs-${Math.random()}`, new MemDir("root"))
  undoStore = new FsaVfs(`undo-${Math.random()}`, new MemDir("undo"))
  log = new EventLog(`inst-${Math.random()}`)
  meta = { value: { name: "initial" } }
  hooks = mock<BusHooks>()
  hooks.getMeta.mockImplementation(() => meta.value)
  hooks.setMeta.mockImplementation(async (m) => {
    meta.value = m
  })
  bus = new VfsCommandBus(vfs, log, undoStore, hooks)
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("ファイル追加・上書きと Undo", () => {
  it("ADD_MOD はファイルを作成し、既定ラベルと remove の Undo 記録を残す", async () => {
    const ev = await bus.execute({ type: "ADD_MOD", path: "mods/a.jar", data: "AAA" })
    expect(await vfs.readText("mods/a.jar")).toBe("AAA")
    expect(ev).toMatchObject({
      type: "ADD_MOD",
      label: "追加: a.jar",
      paths: ["mods/a.jar"],
      undoable: true,
      undone: false,
    })
    expect(ev.undo).toEqual([{ op: "remove", path: "mods/a.jar" }])
    expect(lastChange()).toEqual({
      change: { written: ["mods/a.jar"], removed: [], moved: [], meta: false },
      isUndo: false,
    })
    expect(hooks.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ written: ["mods/a.jar"] }),
      expect.objectContaining({ type: "ADD_MOD", seq: 1 }),
      false,
    )
  })

  it("Blob・バイト列・文字列のいずれのデータも書き込める", async () => {
    await bus.execute({ type: "CREATE_FILE", path: "a.txt", data: new Blob(["blob"]) })
    await bus.execute({ type: "CREATE_FILE", path: "b.bin", data: new Uint8Array([1, 2, 3]) })
    expect(await vfs.readText("a.txt")).toBe("blob")
    expect(await vfs.readBytes("b.bin")).toEqual(new Uint8Array([1, 2, 3]))
  })

  it("既存ファイルの上書きは Undo で元の内容へ戻る", async () => {
    await vfs.writeText("config/x.txt", "before")
    await bus.execute({ type: "EDIT_CONFIG", path: "config/x.txt", text: "after" })
    expect(await vfs.readText("config/x.txt")).toBe("after")
    const undone = await bus.undoLast()
    expect(undone?.type).toBe("EDIT_CONFIG")
    expect(await vfs.readText("config/x.txt")).toBe("before")
    expect(lastChange()).toMatchObject({ isUndo: true })
  })

  it("フォルダを上書き対象にすると拒否し、既存の内容は変えない", async () => {
    await vfs.mkdir("mods/dir")
    await expect(bus.execute({ type: "ADD_MOD", path: "mods/dir", data: "x" })).rejects.toThrow(
      "フォルダは上書きできません",
    )
    expect(await vfs.exists("mods/dir")).toBe(true)
  })

  it("パストラバーサルを含む path は PathGuard が拒否する", async () => {
    await expect(
      bus.execute({ type: "ADD_MOD", path: "../escape.jar", data: "x" }),
    ).rejects.toBeInstanceOf(PathGuardError)
    expect(log.list()).toEqual([])
  })
})

describe("有効化・無効化（.disabled 接尾辞）", () => {
  it("無効化で .disabled を付け、有効化で外す。ラベルも意味どおり", async () => {
    await vfs.writeText("mods/m.jar", "m")
    const off = await bus.execute({ type: "DISABLE_MOD", path: "mods/m.jar" })
    expect(off.label).toBe("無効化: m.jar")
    expect(await vfs.exists("mods/m.jar.disabled")).toBe(true)
    expect(await vfs.exists("mods/m.jar")).toBe(false)

    const on = await bus.execute({ type: "ENABLE_MOD", path: "mods/m.jar.disabled" })
    expect(on.label).toBe("有効化: m.jar")
    expect(await vfs.exists("mods/m.jar")).toBe(true)
  })

  it("無効化は move の Undo（逆方向の移動）で元に戻る", async () => {
    await vfs.writeText("mods/m.jar", "m")
    await bus.execute({ type: "DISABLE_MOD", path: "mods/m.jar" })
    await bus.undoLast()
    expect(await vfs.exists("mods/m.jar")).toBe(true)
    expect(await vfs.exists("mods/m.jar.disabled")).toBe(false)
  })
})

describe("更新・移動・削除", () => {
  it("UPDATE_MOD はパスが違えば旧ファイルを消して新ファイルを書き、Undo で両方戻す", async () => {
    await vfs.writeText("mods/a-1.jar", "old")
    const ev = await bus.execute({
      type: "UPDATE_MOD",
      oldPath: "mods/a-1.jar",
      newPath: "mods/a-2.jar",
      data: "new",
    })
    expect(ev.label).toBe("更新: a-1.jar → a-2.jar")
    expect(await vfs.exists("mods/a-1.jar")).toBe(false)
    expect(await vfs.readText("mods/a-2.jar")).toBe("new")
    await bus.undoLast()
    expect(await vfs.readText("mods/a-1.jar")).toBe("old")
    expect(await vfs.exists("mods/a-2.jar")).toBe(false)
  })

  it("UPDATE_MOD で同じパスなら旧ファイルを消さず上書きする", async () => {
    await vfs.writeText("mods/a.jar", "old")
    await bus.execute({
      type: "UPDATE_MOD",
      oldPath: "mods/a.jar",
      newPath: "mods/a.jar",
      data: "new",
    })
    expect(await vfs.readText("mods/a.jar")).toBe("new")
  })

  it("MOVE_FILE は移動し、Undo で戻す。ラベルは既定の移動表記", async () => {
    await vfs.writeText("a/x.txt", "x")
    const ev = await bus.execute({ type: "MOVE_FILE", from: "a/x.txt", to: "b/x.txt" })
    expect(ev.label).toBe("移動: a/x.txt → b/x.txt")
    expect(ev.paths).toEqual(["a/x.txt", "b/x.txt"])
    expect(lastChange().change.moved).toEqual([["a/x.txt", "b/x.txt"]])
    await bus.undoLast()
    expect(await vfs.readText("a/x.txt")).toBe("x")
  })

  it("DELETE_FILE は削除を Undo 用に退避し、Undo で内容を復元する", async () => {
    await vfs.writeText("mods/gone.jar", "bytes")
    const ev = await bus.execute({ type: "DELETE_FILE", path: "mods/gone.jar" })
    expect(ev.label).toBe("削除: mods/gone.jar")
    expect(await vfs.exists("mods/gone.jar")).toBe(false)
    expect(ev.undo[0]).toMatchObject({ op: "restore", path: "mods/gone.jar" })
    await bus.undoLast()
    expect(await vfs.readText("mods/gone.jar")).toBe("bytes")
  })

  it("フォルダの削除は中身ごと退避し、Undo で階層を復元する", async () => {
    await vfs.writeText("saves/w1/level.dat", "L")
    await vfs.writeText("saves/w1/data/a.txt", "A")
    await bus.execute({ type: "DELETE_FILE", path: "saves/w1" })
    expect(await vfs.exists("saves/w1")).toBe(false)
    await bus.undoLast()
    expect(await vfs.readText("saves/w1/level.dat")).toBe("L")
    expect(await vfs.readText("saves/w1/data/a.txt")).toBe("A")
  })

  it("空フォルダの削除も Undo でフォルダとして戻る", async () => {
    await vfs.mkdir("empty")
    await bus.execute({ type: "DELETE_FILE", path: "empty" })
    expect(await vfs.exists("empty")).toBe(false)
    await bus.undoLast()
    expect(await vfs.exists("empty")).toBe(true)
  })
})

describe("フォルダ作成", () => {
  it("CREATE_FOLDER は作成し、既存なら何もしない（Undo 記録も増やさない）", async () => {
    const first = await bus.execute({ type: "CREATE_FOLDER", path: "config/sub" })
    expect(await vfs.exists("config/sub")).toBe(true)
    expect(first.undo).toEqual([{ op: "remove", path: "config/sub" }])
    expect(first.label).toBe("フォルダ作成: config/sub")

    const second = await bus.batch("CREATE_FOLDER", "再作成", async (tx) => tx.mkdir("config/sub"))
    expect(second.undo).toEqual([])
  })
})

describe("まとめて処理（batch）と途中失敗時の補償", () => {
  it("途中で失敗すると、それまでに適用した書き込みを補償して例外を再送出する", async () => {
    await vfs.writeText("mods/keep.jar", "keep")
    const boom = new Error("disk full")
    await expect(
      bus.batch("ADD_MOD", "一括", async (tx) => {
        await tx.write("mods/new1.jar", "1")
        await tx.write("mods/keep.jar", "changed")
        throw boom
      }),
    ).rejects.toBe(boom)
    expect(await vfs.exists("mods/new1.jar")).toBe(false)
    expect(await vfs.readText("mods/keep.jar")).toBe("keep")
    expect(log.list()).toEqual([])
  })

  it("複数操作は 1 つのイベントにまとまり、paths は重複なしで列挙される", async () => {
    const ev = await bus.batch("ADD_MOD", "一括更新", async (tx) => {
      await tx.write("mods/a.jar", "a")
      await tx.write("mods/b.jar", "b")
      await tx.write("mods/a.jar", "a2")
    })
    expect(ev.label).toBe("一括更新")
    expect(ev.paths).toEqual(["mods/a.jar", "mods/b.jar"])
    expect(ev.group).toBeUndefined()
  })

  it("group と snapshotId は指定どおりイベントに残る", async () => {
    const ev = await bus.batch("ADD_MOD", "x", async () => {}, { group: "g1", snapshotId: "s1" })
    expect(ev).toMatchObject({ group: "g1", snapshotId: "s1" })
  })

  it("並行に投入された操作は直列化され、seq が連番になる", async () => {
    const evs = await Promise.all([
      bus.execute({ type: "ADD_MOD", path: "mods/1.jar", data: "1" }),
      bus.execute({ type: "ADD_MOD", path: "mods/2.jar", data: "2" }),
      bus.execute({ type: "ADD_MOD", path: "mods/3.jar", data: "3" }),
    ])
    expect(evs.map((e) => e.seq)).toEqual([1, 2, 3])
  })
})

describe("メタ情報（APPLY_MRPACK_META）", () => {
  it("setMeta は値を反映し、Undo で変更前の値へ戻す", async () => {
    await bus.execute({ type: "APPLY_MRPACK_META", meta: { name: "next" } })
    expect(meta.value).toEqual({ name: "next" })
    expect(lastChange().change.meta).toBe(true)
    await bus.undoLast()
    expect(meta.value).toEqual({ name: "initial" })
  })
})

describe("Undo と時点への巻き戻し", () => {
  it("Undo 対象が無ければ null を返す", async () => {
    await expect(bus.undoLast()).resolves.toBeNull()
  })

  it("Undo 済みのイベントは次の Undo の対象にならず、新しい方から順に戻る", async () => {
    await bus.execute({ type: "ADD_MOD", path: "mods/1.jar", data: "1" })
    await bus.execute({ type: "ADD_MOD", path: "mods/2.jar", data: "2" })
    expect((await bus.undoLast())?.seq).toBe(2)
    expect((await bus.undoLast())?.seq).toBe(1)
    await expect(bus.undoLast()).resolves.toBeNull()
    expect(await vfs.exists("mods/1.jar")).toBe(false)
  })

  it("restoreTo は指定 seq より後の操作をすべて新しい順に取り消す", async () => {
    await bus.execute({ type: "ADD_MOD", path: "mods/1.jar", data: "1" })
    await bus.execute({ type: "ADD_MOD", path: "mods/2.jar", data: "2" })
    await bus.execute({ type: "ADD_MOD", path: "mods/3.jar", data: "3" })
    const n = await bus.restoreTo(1)
    expect(n).toBe(2)
    expect(await vfs.exists("mods/1.jar")).toBe(true)
    expect(await vfs.exists("mods/2.jar")).toBe(false)
    expect(await vfs.exists("mods/3.jar")).toBe(false)
  })

  it("Undo 不可のイベントを跨ぐ復元は拒否し、何も取り消さない", async () => {
    await bus.execute({ type: "ADD_MOD", path: "mods/1.jar", data: "1" })
    await bus.mark("SNAPSHOT", "スナップショット", "snap-1", false)
    await bus.execute({ type: "ADD_MOD", path: "mods/2.jar", data: "2" })
    await expect(bus.restoreTo(0)).rejects.toThrow("Undo 不可")
    expect(await vfs.exists("mods/2.jar")).toBe(true)
  })

  it("mark は paths を持たないマーカーイベントを記録する", async () => {
    const ev = await bus.mark("SYNC", "同期完了")
    expect(ev).toMatchObject({
      type: "SYNC",
      label: "同期完了",
      paths: [],
      undo: [],
      undoable: true,
    })
  })
})

describe("IrreversibleError（Undo 不能の大容量ファイル）", () => {
  it("例外の属性は対象パスとバイト数を保持し、メッセージは理由を示す", () => {
    const e = new IrreversibleError("saves/huge.dat", 300 * 1024 * 1024)
    expect(e.name).toBe("IrreversibleError")
    expect(e.path).toBe("saves/huge.dat")
    expect(e.bytes).toBe(300 * 1024 * 1024)
    expect(e.message).toContain("Undo 用の退避を作成できません")
  })
})

describe("性質（fast-check）", () => {
  it("任意のファイル名・内容の追加は、Undo で必ず元の状態（存在しない）に戻る", async () => {
    const nameArb = fc.stringMatching(/^[a-z]{1,10}\.jar$/)
    await fc.assert(
      fc.asyncProperty(nameArb, fc.string({ maxLength: 40 }), async (name, body) => {
        // 試行ごとに独立した VFS とログを使い、前の試行の状態を持ち越さない
        const target = new FsaVfs(`v-${Math.random()}`, new MemDir("r"))
        const fresh = new VfsCommandBus(
          target,
          new EventLog(`i-${Math.random()}`),
          new FsaVfs(`u-${Math.random()}`, new MemDir("u")),
          hooks,
        )
        const path = `mods/${name}`
        await fresh.execute({ type: "ADD_MOD", path, data: body })
        expect(await target.exists(path)).toBe(true)
        expect(await target.readText(path)).toBe(body)

        await fresh.undoLast()
        expect(await target.exists(path)).toBe(false)
      }),
    )
  })
})
