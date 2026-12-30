/* コア層の結合テスト。Vitest で実行する（`bun run test:app`）。
   Worker 依存は `tests/app/poolShim.ts` に差し替える（vite.config.ts の alias）。 */

import {
  getOption,
  parseOptions,
  serializeOptions,
  setOption,
} from "@features/settings/lib/optionsTxt"
import { importArchive } from "@shared/core/instance/manager"
import { createSample } from "@shared/core/instance/sample"
import { buildMrpack, planMrpackExport } from "@shared/core/mrpack/mrpack"
import {
  backupWorld,
  listConfigTree,
  listLogs,
  listScreenshots,
  listWorlds,
  readLog,
  readServers,
  restoreWorld,
  saveServers,
} from "@shared/core/services"
import { InstanceSession } from "@shared/core/session/InstanceSession"
import { FsaVfs } from "@shared/infra/adapters/HandleVfs"
import { PathGuard } from "@shared/infra/security/path-guard"
import { MemDir } from "@shared/infra/storage/opfs"
import { handlers as zipHandlers } from "@shared/infra/workers/tasks/zip"
import { compareVersions, satisfies, satisfiesAny } from "@shared/lib/deps/fabricVersion"
import { applyKvEdits, parseKvLines, validateConfig } from "@shared/lib/parsers/configFormats"
import { strToU8, zipSync } from "fflate"
import { afterAll, describe, expect, it } from "vitest"

const ok = (cond: unknown, msg: string) => {
  expect(cond, msg).toBe(true)
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe("コア層の結合テスト", () => {
  let s: InstanceSession
  let loaderVersion: string | null = null

  afterAll(() => {
    s?.dispose()
  })

  it("PathGuard・Fabric の版判定・パーサ・Zip Slip 防御", async () => {
    console.log("# PathGuard")
    for (const bad of [
      "../a",
      "/abs",
      "a//b",
      "a/./b",
      "C:\\x",
      "c:foo",
      "a\\..\\b",
      "a\u0000b",
      "",
      "a/..",
      "..",
    ])
      ok(!PathGuard.isSafe(bad), `reject ${JSON.stringify(bad)}`)
    ok(PathGuard.normalizeSafePath("mods\\a.jar") === "mods/a.jar", "backslash → slash")
    ok(
      PathGuard.resolveWithin("saves/w", "region/r.0.0.mca") === "saves/w/region/r.0.0.mca",
      "resolveWithin",
    )

    console.log("# Fabric version predicates")
    const cases: [string, string, boolean][] = [
      ["1.21.11", ">=1.21.9", true],
      ["1.21.11", "~1.21.11", true],
      ["1.21.11", "~1.21.4", true],
      ["1.22.0", "~1.21.4", false],
      ["1.21.11", "1.21.x", true],
      ["1.21.11", "1.20.x", false],
      ["1.21.11", ">=1.21 <1.22", true],
      ["1.21.11", "<=1.21.4", false],
      ["0.18.4", ">=0.16.0", true],
      ["0.18.4", "<0.18", false],
      ["0.18.4", "^0.18.0", true],
      ["1.21.11", "*", true],
      ["1.21.11", ">=1.21-", true],
      ["2.0.0-beta.1", "<2.0.0", true],
      ["2.0.0-beta.2", ">2.0.0-beta.1", true],
      ["21", ">=21", true],
      ["21", ">=22", false],
      ["1.21.11", "=1.21.11", true],
      ["1.21.11", "1.21.1", false],
      ["3.1.0+mc1.21", ">=3.1", true],
      ["1.21", "1.21.0", true],
    ]
    for (const [v, p, want] of cases) ok(satisfies(v, p) === want, `${v} ${p} → ${want}`)
    ok(satisfiesAny("1.21.11", ["1.21.4", ">=1.21.10"]), "array = OR")
    ok(
      compareVersions("0.18.4", "0.9.3") > 0 && compareVersions("1.0.0-rc.1", "1.0.0") < 0,
      "compareVersions",
    )

    console.log("# parsers")
    const doc = parseOptions("version:1\r\nfov:0.0\r\nunknownKey:x:y\r\n")
    const out = serializeOptions(setOption(doc, "fov", "0.5"))
    ok(
      out === "version:1\r\nfov:0.5\r\nunknownKey:x:y\r\n",
      "options.txt preserves order / CRLF / unknown keys",
    )
    ok(getOption(doc, "unknownKey") === "x:y", "options value with colon")
    ok(
      !validateConfig("json", '{"a":}').ok &&
        validateConfig("toml", "a = 1").ok &&
        validateConfig("json5", "{a:1,}").ok,
      "config validation",
    )
    const kv = "# c\na=1\nb : two\n"
    ok(
      applyKvEdits(kv, new Map([[parseKvLines(kv)[1].line, "three"]])) === "# c\na=1\nb : three\n",
      "properties in-place edit",
    )

    console.log("# Zip Slip guard (extract)")
    const evil = new Blob([
      zipSync({
        "instance/.minecraft/mods/x.jar": strToU8("x"),
        "instance/.minecraft/options.txt": strToU8("a:1"),
        "../../evil.txt": strToU8("boom"),
        "instance/.minecraft/config/..\\..\\up.txt": strToU8("boom"),
      }),
    ])
    const dir = new MemDir("t")
    const ext = (await zipHandlers["zip:extract"](
      { blob: evil, dir, mode: "instance" },
      { progress: () => undefined, cancelled: () => false },
    )) as { files: number; quarantined: string[]; root: string }
    ok(
      ext.root === "instance/.minecraft/" && ext.files === 2 && ext.quarantined.length === 2,
      `single-root detect + quarantine (${JSON.stringify(ext)})`,
    )
  })

  it("サンプルインスタンスの解析・コマンドバス・ワールド操作", async () => {
    console.log("# Sample instance → session pipeline")
    const res = await createSample()
    let patches = 0
    s = await InstanceSession.open(
      res.record,
      res.base,
      () => patches++,
      () => undefined,
    )
    await s.start()
    for (let i = 0; i < 80 && s.state.stage < 3; i++) await wait(250)
    const st = s.state
    const mods = Object.values(st.nodes).filter((n) => n.category === "mods")
    ok(
      st.stage === 3,
      `pipeline reached stage 3 (stage=${st.stage}, identify=${st.identifyState}, patches=${patches})`,
    )
    ok(
      mods.length === 5 && mods.filter((m) => m.isDisabledMod).length === 1,
      `stage1 listed 5 mods (1 disabled)`,
    )
    ok(Object.keys(st.modMeta).length === 5, "fabric.mod.json parsed for all jars")
    ok(
      mods.every((m) => m.fingerprint.sha1?.length === 40 && m.fingerprint.sha512?.length === 128),
      "sha1 + sha512 computed",
    )
    ok(
      st.loaderVersions.length > 0 ? !!st.record.loaderVersion : true,
      `loader detected: ${st.record.loaderVersion} (meta ${st.loaderSource}, ${st.loaderVersions.length} versions)`,
    )
    const kinds = st.diagnostics.map((d) => d.kind)
    ok(
      kinds.includes("missing-required") && kinds.includes("mc-mismatch"),
      `diagnostics: ${[...new Set(kinds)].join(", ")}`,
    )
    ok(st.mcMismatch === 1, "mcMismatch count")
    if (st.identifyState === "done")
      ok(
        mods.every((m) => m.unknownState === "pending"),
        "unregistered files → unknown pending",
      )
    ok(
      st.matrix !== null && (st.loaderVersions.length === 0 || st.matrix.compatible.length > 0),
      `loader matrix: compatible=${st.matrix?.compatible.length} min=${st.matrix?.minRequired} rec=${st.matrix?.recommended}`,
    )

    console.log("# Command bus / EventLog / Undo")
    const lib = "mods/sample-lib-1.2.0.jar"
    ok(
      s.impactOf(lib).local.some((x) => x.name === "Sample Addon"),
      "reverse dependency detected",
    )
    await s.toggle(lib)
    ok(
      !!s.state.nodes[`${lib}.disabled`] && !s.state.nodes[lib],
      "DISABLE_MOD renames to .jar.disabled",
    )
    ok(!!s.state.modMeta[`${lib}.disabled`], "metadata follows rename")
    await s.undo()
    ok(!!s.state.nodes[lib] && (await s.vfs.exists(lib)), "undo restores")
    await s.exec({ type: "EDIT_CONFIG", path: "options.txt", text: "fov:1.0\n" })
    await s.removeContent(["mods/legacy-tweak-0.9.3.jar"], "テスト削除")
    ok(!(await s.vfs.exists("mods/legacy-tweak-0.9.3.jar")), "DELETE_FILE")
    const snaps = await s.snapshots.list()
    ok(snaps.length === 1 && snaps[0].files.some((f) => f.backup), "auto snapshot before delete")
    const firstSeq = s.log.list()[0].seq
    const undone = await s.restoreTo(firstSeq)
    ok(
      undone >= 3 &&
        (await s.vfs.exists("mods/legacy-tweak-0.9.3.jar")) &&
        (await s.vfs.readText("options.txt")).startsWith("version:4671"),
      `timeline restore undid ${undone} events`,
    )

    console.log("# Worlds / servers / logs / config")
    const worlds = await listWorlds(s)
    ok(
      worlds.length === 2 &&
        worlds[0].name === "はじめてのワールド" &&
        worlds[1].gameType === 1 &&
        worlds[0].versionName === "1.21.11",
      `level.dat parsed: ${worlds.map((w) => w.name).join(", ")}`,
    )
    const servers = await readServers(s)
    ok(servers.length === 2 && servers[0].ip === "play.example.invalid", "servers.dat read")
    await saveServers(
      s,
      [
        servers[1],
        { key: "n", name: "New", ip: "mc.example.org:25570", acceptTextures: null, hidden: false },
        servers[0],
      ],
      "test",
    )
    const again = await readServers(s)
    ok(
      again.length === 3 &&
        again[0].name === "ローカル検証用" &&
        again[0].acceptTextures === true &&
        again[1].ip === "mc.example.org:25570",
      "servers.dat write (reorder + add, fields preserved)",
    )
    const logs = await listLogs(s)
    ok(
      logs.length === 3 && logs[0].name === "latest.log",
      `logs listed: ${logs.map((l) => l.name).join(", ")}`,
    )
    const gz = await readLog(s, logs.find((l) => l.name.endsWith(".gz"))!.path)
    ok(
      gz.lines.length > 10 && [...gz.levels].includes(2) && [...gz.levels].includes(1),
      `.log.gz decompressed (${gz.lines.length} lines)`,
    )
    ok((await listConfigTree(s)).filter((e) => e.kind === "file").length === 5, "config tree")
    ok((await listScreenshots(s)).length >= 0, "screenshots list")
    const backup = await backupWorld(s, "New World")
    const restored = await restoreWorld(s, backup, "x.zip")
    ok(
      restored === "New World (復元)" && (await s.vfs.exists(`saves/${restored}/level.dat`)),
      `world backup → restore as "${restored}"`,
    )

    loaderVersion = st.record.loaderVersion
  })

  it(".mrpack の往復と FSA の 2 段階同期", async () => {
    console.log("# .mrpack export → re-import round trip")
    const plan = await planMrpackExport(s, {
      name: "RoundTrip",
      versionId: "1.0.0",
      loaderVersion: loaderVersion ?? "0.18.4",
      excludes: ["saves", "logs", "crash-reports", "screenshots", ".fabric", "cache"],
      disabledJars: "exclude",
    })
    ok(
      plan.overrides.some((o) => o.dest === "overrides/mods/sample-lib-1.2.0.jar") &&
        !plan.overrides.some((o) => o.dest.startsWith("overrides/saves/")),
      `plan: files=${plan.index.files.length} overrides=${plan.overrides.length} skipped=${plan.skipped.length}`,
    )
    ok(
      plan.skipped.some((x) => x.path.endsWith(".jar.disabled")),
      ".jar.disabled excluded",
    )
    const built = await buildMrpack(s, plan)
    ok(built.verify.ok, `round-trip verify ok (${built.verify.issues.join("; ")})`)
    const re = await importArchive(new File([built.blob], "RoundTrip.mrpack"))
    const s2 = await InstanceSession.open(
      re.record,
      re.base,
      () => undefined,
      () => undefined,
    )
    if (re.mrpackMeta) await s2.exec({ type: "APPLY_MRPACK_META", meta: re.mrpackMeta })
    await s2.start()
    ok(
      re.record.origin === "mrpack" &&
        re.record.loaderVersion === plan.index.dependencies["fabric-loader"],
      "re-import: loader from dependencies",
    )
    ok(
      (await s2.vfs.exists("mods/sample-lib-1.2.0.jar")) &&
        (await s2.vfs.readText("options.txt")) === (await s.vfs.readText("options.txt")),
      "re-import reproduces overrides",
    )
    ok(
      s2.log.list().some((e) => e.type === "APPLY_MRPACK_META"),
      "APPLY_MRPACK_META logged",
    )

    console.log("# FSA staged overlay + 2-phase sync (SyncTransactionManager)")
    const jarOf = (meta: Record<string, unknown>) =>
      zipSync({ "fabric.mod.json": strToU8(JSON.stringify({ schemaVersion: 1, ...meta })) })
    const fsa = new FsaVfs("fsa-test", new MemDir("real-folder"))
    await fsa.writeText("options.txt", "fov:0.0\n")
    await fsa.writeBytes("mods/a.jar", jarOf({ id: "a", version: "1.0.0" }))
    await fsa.writeBytes("mods/b.jar", jarOf({ id: "b", version: "1.0.0", depends: { a: "*" } }))
    await fsa.writeText("config/x.json", "{}")
    await fsa.writeText("logs/old.log", "x")
    const now = Date.now()
    const s3 = await InstanceSession.open(
      {
        id: "fsa-test",
        name: "fsa",
        backend: "fsa",
        origin: "folder",
        createdAt: now,
        lastOpenedAt: now,
        loaderVersion: null,
        loaderMode: "detected",
        javaVersion: 21,
      },
      fsa,
      () => undefined,
      () => undefined,
    )
    await s3.start()
    for (let i = 0; i < 60 && s3.state.stage < 3; i++) await wait(250)
    await listConfigTree(s3) // UI と同様に config/ を列挙（= スキャン済みにする）
    await s3.toggle("mods/a.jar")
    await s3.exec({ type: "EDIT_CONFIG", path: "options.txt", text: "fov:1.0\n" })
    await s3.exec({ type: "CREATE_FILE", path: "config/new.toml", data: "a = 1\n" })
    await s3.exec({ type: "DELETE_FILE", path: "config/x.json" })
    await s3.exec({ type: "DELETE_FILE", path: "logs/old.log" }) // logs/ は未スキャン
    ok(
      (await fsa.exists("mods/a.jar")) &&
        (await fsa.readText("options.txt")) === "fov:0.0\n" &&
        (await fsa.exists("config/x.json")) &&
        !(await fsa.exists("config/new.toml")),
      "real folder untouched before sync",
    )
    ok(
      (await s3.vfs.exists("mods/a.jar.disabled")) &&
        !(await s3.vfs.exists("mods/a.jar")) &&
        (await s3.vfs.readText("options.txt")) === "fov:1.0\n" &&
        !(await s3.vfs.exists("config/x.json")),
      "overlay view reflects staged changes",
    )
    ok(
      s3.state.nodes["mods/a.jar.disabled"]?.dirtyState === "modified" &&
        s3.state.nodes["mods/a.jar.disabled"]?.originalPath === "mods/a.jar",
      "VfsNode dirtyState / originalPath",
    )
    const sp = await s3.buildSyncPlan()
    ok(
      sp.ops
        .map((o) => o.kind)
        .sort()
        .join(",") === "create,delete,delete,rename,update",
      `phase1 plan: ${sp.ops.map((o) => `${o.kind}:${o.path}`).join(" ")}`,
    )
    ok(
      sp.ops.find((o) => o.path === "logs/old.log")?.unscanned === true &&
        sp.ops.find((o) => o.path === "logs/old.log")?.include === false &&
        sp.warnings.length === 1,
      "unscanned folder op excluded by default",
    )
    await wait(20)
    await fsa.writeText("options.txt", "fov:0.25\nexternal:1\n") // 外部ツールによる変更を再現
    let conflicts = 0
    const cb = {
      onPhase: () => undefined,
      onProgress: () => undefined,
      onConflict: async (c: { opId: number }[]) => {
        conflicts = c.length
        return Object.fromEntries(c.map((x) => [x.opId, "skip" as const]))
      },
    }
    const r1 = await s3.runSync(sp, cb)
    ok(
      r1.ok && conflicts === 1 && r1.skipped.length === 2 && r1.verified === 2,
      `phase3 conflict detected, sync ok (committed=${r1.committed}, verified=${r1.verified}, skipped=${r1.skipped.length})`,
    )
    ok(
      (await fsa.exists("mods/a.jar.disabled")) &&
        !(await fsa.exists("mods/a.jar")) &&
        (await fsa.readText("config/new.toml")) === "a = 1\n" &&
        !(await fsa.exists("config/x.json")) &&
        (await fsa.readText("options.txt")).includes("external") &&
        (await fsa.exists("logs/old.log")),
      "phase4 committed; skipped ops left real files intact",
    )
    ok(s3.state.pendingCount === 0 || s3.vfs.pendingCount() === 0, "overlay cleared after sync")
    await s3.exec({ type: "EDIT_CONFIG", path: "config/new.toml", text: "a = 2\n" })
    await s3.exec({ type: "ENABLE_MOD", path: "mods/a.jar.disabled" })
    await s3.exec({ type: "CREATE_FILE", path: "config/zz-fail.txt", data: "x" })
    const sp2 = await s3.buildSyncPlan()
    const origWrite = fsa.writeStream.bind(fsa)
    fsa.writeStream = async (p: string, st: ReadableStream<Uint8Array>) => {
      if (p === "config/zz-fail.txt") throw new Error("disk full (simulated)")
      return origWrite(p, st)
    }
    const r2 = await s3.runSync(sp2, cb)
    fsa.writeStream = origWrite
    ok(
      !r2.ok &&
        r2.rolledBack &&
        r2.rollbackErrors.length === 0 &&
        r2.failed?.path === "config/zz-fail.txt",
      `phase5 rollback triggered (${r2.failed?.error})`,
    )
    ok(
      (await fsa.readText("config/new.toml")) === "a = 1\n" &&
        (await fsa.exists("mods/a.jar.disabled")) &&
        !(await fsa.exists("mods/a.jar")) &&
        !(await fsa.exists("config/zz-fail.txt")),
      "compensating rollback restored the real folder",
    )
    ok(
      s3.vfs.pendingCount() === 3,
      `pending changes kept after rollback (${s3.vfs.pendingCount()})`,
    )
    const r3 = await s3.runSync(await s3.buildSyncPlan(), cb)
    ok(
      r3.ok &&
        (await fsa.readText("config/new.toml")) === "a = 2\n" &&
        (await fsa.exists("mods/a.jar")) &&
        (await fsa.exists("config/zz-fail.txt")),
      "retry sync succeeds",
    )
    const errs = await s3.revertLastSync()
    ok(
      errs.length === 0 &&
        (await fsa.readText("config/new.toml")) === "a = 1\n" &&
        (await fsa.exists("mods/a.jar.disabled")) &&
        !(await fsa.exists("config/zz-fail.txt")),
      "revertLastSync restores pre-sync state from RollbackJournal",
    )
    const evs3 = s3.log.list()
    const firstSync = evs3.find((e) => e.type === "SYNC")!.seq
    ok(
      evs3.filter((e) => e.seq > firstSync).every((e) => e.undone) &&
        evs3.filter((e) => e.seq <= firstSync).every((e) => !e.undone) &&
        !s3.log.lastUndoable(),
      "only the reverted sync transaction is marked undone; earlier sync stays a barrier",
    )

    s2.dispose()
    s3.dispose()
  })
})
