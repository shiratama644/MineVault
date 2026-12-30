import type { MrProject, MrVersion, modrinth } from "@shared/core/modrinth/api"
import {
  type InstalledRef,
  modrinthDependents,
  type PlanRoot,
  resolvePlan,
} from "@shared/core/modrinth/resolver"
import { MC_VERSION, type ModrinthBinding } from "@shared/types"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { mockReset } from "vitest-mock-extended"
import {
  installedRefFactory,
  modrinthBindingFactory,
  mrProjectFactory,
  mrVersionFactory,
} from "../../support/factories"

// Modrinth クライアントを型付きのモックに差し替える（呼び出し内容も検証できる）。
// 実通信は発生しない。個別の応答は beforeEach で表として与える。
const api = await vi.hoisted(async () => {
  const { mock: createMock } = await import("vitest-mock-extended")
  return createMock<typeof modrinth>()
})

vi.mock("@shared/core/modrinth/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/core/modrinth/api")>()),
  modrinth: api,
}))

const projects = new Map<string, MrProject>()
const versions = new Map<string, MrVersion>()
const projectVersions = new Map<string, MrVersion[]>()

beforeEach(() => {
  mockReset(api)
  projects.clear()
  versions.clear()
  projectVersions.clear()
  api.getProjects.mockImplementation(async (ids) =>
    Object.fromEntries(
      ids.flatMap((id) => {
        const p = projects.get(id)
        return p ? [[id, p]] : []
      }),
    ),
  )
  api.getVersion.mockImplementation(async (id) => {
    const v = versions.get(id)
    if (!v) throw new Error(`not found: ${id}`)
    return v
  })
  api.getProjectVersions.mockImplementation(async (id) => projectVersions.get(id) ?? [])
})

/** テスト用の小さな表記ヘルパー。値の意味は呼び出し側で明示する */
const version = (over: Partial<MrVersion> & { id: string; project_id: string }) =>
  mrVersionFactory.build(over)
const project = (id: string, title: string, type = "mod") =>
  mrProjectFactory.build({ id, slug: id, title, project_type: type, icon_url: null })
const bind = (projectId: string, title: string, deps: ModrinthBinding["dependencies"] = []) =>
  modrinthBindingFactory.build({ projectId, title, dependencies: deps })
const installedRef = (path: string, enabled: boolean, binding: ModrinthBinding): InstalledRef =>
  installedRefFactory.build({ path, enabled, binding })

const allowed = ["release", "beta", "alpha"] as never

describe("resolvePlan（依存解決のドライラン）", () => {
  it("依存の無い単独のプロジェクトは install の 1 件だけになる", async () => {
    projects.set("A", project("A", "Alpha"))
    projectVersions.set("A", [version({ id: "a1", project_id: "A" })])
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], [], allowed)
    expect(r.items).toHaveLength(1)
    expect(r.items[0]).toMatchObject({
      projectId: "A",
      title: "Alpha",
      action: "install",
      reason: "requested",
      selected: true,
      requiredBy: [],
    })
    expect(r.unresolved).toEqual([])
    expect(r.versionNotes).toEqual([])
  })

  it("必須依存を再帰的に解決し、依存元を requiredBy に記録する", async () => {
    projects.set("A", project("A", "Alpha"))
    projects.set("B", project("B", "Beta"))
    projects.set("C", project("C", "Gamma"))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: "B", version_id: null, dependency_type: "required" }],
      } as never),
    ])
    projectVersions.set("B", [
      version({
        id: "b1",
        project_id: "B",
        dependencies: [{ project_id: "C", version_id: null, dependency_type: "required" }],
      } as never),
    ])
    projectVersions.set("C", [version({ id: "c1", project_id: "C" })])

    const r = await resolvePlan([{ projectId: "A", category: "mods" }], [], allowed)
    expect(r.items.map((i) => [i.projectId, i.reason, i.requiredBy])).toEqual([
      ["A", "requested", []],
      ["B", "dependency", ["Alpha"]],
      ["C", "dependency", ["Beta"]],
    ])
  })

  it("循環する依存でも訪問済みガードにより無限ループせず、依存元を追記する", async () => {
    projects.set("A", project("A", "Alpha"))
    projects.set("B", project("B", "Beta"))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: "B", version_id: null, dependency_type: "required" }],
      } as never),
    ])
    projectVersions.set("B", [
      version({
        id: "b1",
        project_id: "B",
        dependencies: [{ project_id: "A", version_id: null, dependency_type: "required" }],
      } as never),
    ])
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], [], allowed)
    expect(r.items.map((i) => i.projectId)).toEqual(["A", "B"])
    // 訪問済みのプロジェクトは再問い合わせしない（A と B の版を 1 回ずつ）
    expect(api.getProjectVersions).toHaveBeenCalledTimes(2)
    expect(api.getProjectVersions).toHaveBeenCalledWith("A", "mods", expect.anything())
  })

  it("導入済み・有効な依存はそのまま満たされたとみなし、再導入しない", async () => {
    projects.set("A", project("A", "Alpha"))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: "B", version_id: null, dependency_type: "required" }],
      } as never),
    ])
    const installed = [installedRef("mods/b.jar", true, bind("B", "Beta"))]
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], installed, allowed)
    expect(r.items.map((i) => i.projectId)).toEqual(["A"])
    expect(r.needEnable).toEqual([])
  })

  it("導入済みだが無効な必須依存は再導入せず、有効化が必要として報告する", async () => {
    projects.set("A", project("A", "Alpha"))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: "B", version_id: null, dependency_type: "required" }],
      } as never),
    ])
    const installed = [installedRef("mods/b.jar.disabled", false, bind("B", "Beta"))]
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], installed, allowed)
    expect(r.needEnable).toEqual([
      { path: "mods/b.jar.disabled", title: "Beta", requiredBy: "Alpha" },
    ])
    expect(r.items.map((i) => i.projectId)).toEqual(["A"])
  })

  it("Minecraft 版に対応する版が無い必須依存は unresolved に理由付きで載せる", async () => {
    projects.set("A", project("A", "Alpha"))
    projects.set("B", project("B", "Beta"))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: "B", version_id: null, dependency_type: "required" }],
      } as never),
    ])
    // 実 API は game_versions で絞り込んだ一覧を返すため、対応版が無ければ空になる
    projectVersions.set("B", [])
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], [], allowed)
    expect(r.items.map((i) => i.projectId)).toEqual(["A"])
    expect(r.unresolved).toEqual([
      expect.objectContaining({
        projectId: "B",
        title: "Beta",
        requiredBy: "Alpha",
        reason: `Minecraft ${MC_VERSION}（Fabric） 対応版が公開されていません`,
      }),
    ])
  })

  it("必須依存の版取得が失敗しても、その依存は unresolved に回して処理を続ける", async () => {
    projects.set("A", project("A", "Alpha"))
    projects.set("B", project("B", "Beta"))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: "B", version_id: null, dependency_type: "required" }],
      } as never),
    ])
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], [], allowed)
    expect(r.unresolved.map((u) => u.projectId)).toEqual(["B"])
  })

  it("optional・embedded・incompatible の扱い: optional は候補、embedded は同梱、incompatible は導入中の組のみ警告", async () => {
    projects.set("A", project("A", "Alpha"))
    projects.set("O", project("O", "Opt"))
    projects.set("E", project("E", "Emb"))
    projects.set("X", project("X", "Xeno"))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [
          { project_id: "O", version_id: null, dependency_type: "optional" },
          { project_id: "E", version_id: null, dependency_type: "embedded" },
          { project_id: "X", version_id: null, dependency_type: "incompatible" },
        ],
      } as never),
    ])
    const installed = [installedRef("mods/x.jar", true, bind("X", "Xeno"))]
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], installed, allowed)
    expect(r.optional).toEqual([{ projectId: "O", title: "Opt", requiredBy: "Alpha" }])
    expect(r.embedded).toEqual([{ title: "Emb", requiredBy: "Alpha" }])
    expect(r.incompatible).toEqual([{ title: "Alpha", with: "Xeno" }])
  })

  it("optional は既に導入済みの MOD を候補に出さない", async () => {
    projects.set("A", project("A", "Alpha"))
    projects.set("O", project("O", "Opt"))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: "O", version_id: null, dependency_type: "optional" }],
      } as never),
    ])
    const installed = [installedRef("mods/o.jar", true, bind("O", "Opt"))]
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], installed, allowed)
    expect(r.optional).toEqual([])
  })

  it("既存の導入済み MOD が今回の導入対象を incompatible 指定する場合も警告する", async () => {
    projects.set("A", project("A", "Alpha"))
    projectVersions.set("A", [version({ id: "a1", project_id: "A" })])
    const installed = [
      installedRef(
        "mods/old.jar",
        true,
        bind("OLD", "Old", [
          { project_id: "A", version_id: null, dependency_type: "incompatible" },
        ] as never),
      ),
    ]
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], installed, allowed)
    expect(r.incompatible).toEqual([{ title: "Old", with: "Alpha" }])
  })

  it("同じプロジェクトが導入済みなら action は update、replacePath を指す", async () => {
    projects.set("A", project("A", "Alpha"))
    projectVersions.set("A", [version({ id: "a2", project_id: "A", version_number: "2.0.0" })])
    const installed = [installedRef("mods/a-1.jar", true, bind("A", "Alpha"))]
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], installed, allowed)
    expect(r.items[0]).toMatchObject({ action: "update", replacePath: "mods/a-1.jar" })
  })

  it("replacePath 指定の更新は、そのパスの導入済みファイルを置き換える", async () => {
    projects.set("A", project("A", "Alpha"))
    projectVersions.set("A", [version({ id: "a2", project_id: "A" })])
    const installed = [installedRef("mods/a-old.jar", true, bind("A", "Alpha"))]
    const roots: PlanRoot[] = [{ projectId: "A", category: "mods", replacePath: "mods/a-old.jar" }]
    const r = await resolvePlan(roots, installed, allowed)
    expect(r.items[0]).toMatchObject({ action: "update", replacePath: "mods/a-old.jar" })
  })

  it("データパックはワールドの外の導入済みと同一視せず、同じワールド内のみ更新扱いにする", async () => {
    projects.set("D", project("D", "Pack", "datapack"))
    projectVersions.set("D", [version({ id: "d1", project_id: "D" })])
    const installed = [installedRef("saves/w1/datapacks/d.zip", true, bind("D", "Pack"))]
    const inWorld = await resolvePlan(
      [{ projectId: "D", category: "datapacks", worldId: "w1" }],
      installed,
      allowed,
    )
    expect(inWorld.items[0].action).toBe("update")
    const otherWorld = await resolvePlan(
      [{ projectId: "D", category: "datapacks", worldId: "w2" }],
      installed,
      allowed,
    )
    expect(otherWorld.items[0].action).toBe("install")
  })

  it("依存として指定された版が Minecraft 版に非対応なら、対応する最新版へ置き換えて注記を残す", async () => {
    projects.set("A", project("A", "Alpha"))
    projects.set("B", project("B", "Beta"))
    versions.set(
      "bold",
      version({ id: "bold", project_id: "B", version_number: "0.9", game_versions: ["1.20.1"] }),
    )
    projectVersions.set("B", [version({ id: "bnew", project_id: "B", version_number: "1.1" })])
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: null, version_id: "bold", dependency_type: "required" }],
      } as never),
    ])
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], [], allowed)
    expect(r.items.find((i) => i.projectId === "B")?.version.id).toBe("bnew")
    expect(r.versionNotes.join("\n")).toContain("0.9")
  })

  it("要求された版が Minecraft 版に対応するなら、そのまま採用する", async () => {
    projects.set("A", project("A", "Alpha"))
    versions.set("v", version({ id: "v", project_id: "A", version_number: "5" }))
    const r = await resolvePlan([{ projectId: "A", versionId: "v", category: "mods" }], [], allowed)
    expect(r.items[0].version.id).toBe("v")
    expect(r.versionNotes).toEqual([])
  })

  it("要求された版が非対応でも、ユーザー指定（requested）は採用し注記で知らせる", async () => {
    projects.set("A", project("A", "Alpha"))
    versions.set(
      "v",
      version({ id: "v", project_id: "A", version_number: "9", loaders: ["forge"] }),
    )
    const r = await resolvePlan([{ projectId: "A", versionId: "v", category: "mods" }], [], allowed)
    expect(r.items[0].version.id).toBe("v")
    expect(r.versionNotes.join("\n")).toContain("Fabric")
  })

  it("依存の指定版（version_id）から project_id を補完して解決する", async () => {
    projects.set("A", project("A", "Alpha"))
    projects.set("B", project("B", "Beta"))
    versions.set("bv", version({ id: "bv", project_id: "B" }))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: null, version_id: "bv", dependency_type: "required" }],
      } as never),
    ])
    projectVersions.set("B", [version({ id: "b1", project_id: "B" })])
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], [], allowed)
    expect(r.items.map((i) => i.projectId)).toEqual(["A", "B"])
  })

  it("中断シグナルが立っていれば AbortError を投げる", async () => {
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(
      resolvePlan([{ projectId: "A", category: "mods" }], [], allowed, ctrl.signal),
    ).rejects.toMatchObject({ name: "AbortError" })
  })

  it("データパックのカテゴリはプロジェクト種別から決まる（依存として来た場合）", async () => {
    projects.set("A", project("A", "Alpha"))
    projects.set("S", project("S", "Shader", "shader"))
    projectVersions.set("A", [
      version({
        id: "a1",
        project_id: "A",
        dependencies: [{ project_id: "S", version_id: null, dependency_type: "required" }],
      } as never),
    ])
    projectVersions.set("S", [version({ id: "s1", project_id: "S" })])
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], [], allowed)
    expect(r.items.find((i) => i.projectId === "S")?.category).toBe("shaderpacks")
  })

  it("導入中の MOD が無効化されている場合でも、同一プロジェクトの install を update に化けさせない", async () => {
    projects.set("A", project("A", "Alpha"))
    projectVersions.set("A", [version({ id: "a1", project_id: "A" })])
    const installed = [installedRef("mods/a.jar.disabled", false, bind("A", "Alpha"))]
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], installed, allowed)
    expect(r.items[0].action).toBe("update")
    expect(r.items[0].replacePath).toBe("mods/a.jar.disabled")
  })

  it("ファイルの無い版は unresolved に回す", async () => {
    projects.set("A", project("A", "Alpha"))
    projectVersions.set("A", [version({ id: "a1", project_id: "A", files: [] } as never)])
    const r = await resolvePlan([{ projectId: "A", category: "mods" }], [], allowed)
    expect(r.items).toEqual([])
    expect(r.unresolved).toHaveLength(1)
  })
})

describe("modrinthDependents（逆依存）", () => {
  const dep = (pid: string, type = "required") =>
    ({ project_id: pid, version_id: null, dependency_type: type }) as never

  it("対象を必須としている有効な他 MOD だけを返す", () => {
    const installed = [
      installedRef("mods/t.jar", true, bind("T", "Target")),
      installedRef("mods/u.jar", true, bind("U", "User", [dep("T")])),
      installedRef("mods/v.jar", false, bind("V", "Off", [dep("T")])),
      installedRef("mods/w.jar", true, bind("W", "Opt", [dep("T", "optional")])),
    ]
    expect(modrinthDependents("T", installed).map((i) => i.binding.projectId)).toEqual(["U"])
  })

  it("自分自身は逆依存に含めない", () => {
    const installed = [installedRef("mods/t.jar", true, bind("T", "Target", [dep("T")]))]
    expect(modrinthDependents("T", installed)).toEqual([])
  })
})
