import { fetchLoaderVersions } from "@shared/core/fabric/meta"
import type { OpenResult } from "@shared/core/instance/manager"
import { OpfsVfs } from "@shared/infra/adapters/HandleVfs"
import { storage } from "@shared/infra/storage/db"
import { runTask } from "@shared/infra/workers/pool"
import { uid } from "@shared/lib/format"
import { type InstanceRecord, MC_VERSION } from "@shared/types"
import { gzipSync, strToU8, zipSync } from "fflate"

const jar = (meta: Record<string, unknown>) =>
  zipSync({
    "fabric.mod.json": strToU8(JSON.stringify({ schemaVersion: 1, ...meta }, null, 2)),
    "META-INF/MANIFEST.MF": strToU8("Manifest-Version: 1.0\n"),
  })

async function picture(hue: number, label: string): Promise<Uint8Array | null> {
  try {
    const c = document.createElement("canvas")
    c.width = 640
    c.height = 360
    const g = c.getContext("2d")!
    const grad = g.createLinearGradient(0, 0, 0, 360)
    grad.addColorStop(0, `hsl(${hue} 70% 62%)`)
    grad.addColorStop(0.62, `hsl(${hue + 40} 60% 78%)`)
    grad.addColorStop(0.62, `hsl(${hue - 80} 45% 38%)`)
    grad.addColorStop(1, `hsl(${hue - 90} 50% 22%)`)
    g.fillStyle = grad
    g.fillRect(0, 0, 640, 360)
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `hsl(${hue - 80} 40% ${24 + ((i * 7) % 20)}%)`
      const h = 30 + ((i * 53) % 90)
      g.fillRect(i * 25, 223 - h, 25, h)
    }
    g.fillStyle = "rgba(255,255,255,.9)"
    g.font = "bold 22px sans-serif"
    g.fillText(label, 20, 340)
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"))
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null
  } catch {
    return null
  }
}

const OPTIONS = `version:4671
ao:true
biomeBlendRadius:2
enableVsync:true
entityShadows:true
fov:0.0
fullscreen:false
gamma:0.5
guiScale:0
maxFps:120
mipmapLevels:4
renderDistance:12
simulationDistance:12
particles:0
renderClouds:"true"
bobView:true
autoJump:false
invertYMouse:false
mouseSensitivity:0.5
toggleCrouch:false
toggleSprint:false
rawMouseInput:true
lang:ja_jp
chatVisibility:0
narrator:0
showSubtitles:false
pauseOnLostFocus:true
skipMultiplayerWarning:true
advancedItemTooltips:false
resourcePacks:["vanilla","fabric","file/sample-pack.zip"]
incompatibleResourcePacks:[]
soundCategory_master:1.0
soundCategory_music:0.35
soundCategory_record:1.0
soundCategory_weather:0.8
soundCategory_block:1.0
soundCategory_hostile:1.0
soundCategory_neutral:1.0
soundCategory_player:1.0
soundCategory_ambient:0.7
soundCategory_voice:1.0
tutorialStep:none
key_key.attack:key.mouse.left
key_key.use:key.mouse.right
key_key.forward:key.keyboard.w
key_key.left:key.keyboard.a
key_key.back:key.keyboard.s
key_key.right:key.keyboard.d
key_key.jump:key.keyboard.space
key_key.sneak:key.keyboard.left.shift
key_key.sprint:key.keyboard.left.control
key_key.inventory:key.keyboard.e
key_key.chat:key.keyboard.t
someFutureOption:keep-me
`

const LOG = `[12:00:01] [main/INFO]: Loading Minecraft ${MC_VERSION} with Fabric Loader
[12:00:02] [main/INFO]: Loading 5 mods:
	- sample-lib 1.2.0
	- sample-addon 2.0.0
[12:00:03] [main/WARN]: Mod legacy-tweak uses a version that is not compatible with SemVer
[12:00:05] [Render thread/INFO]: Setting user: Player
[12:00:06] [Render thread/WARN]: Missing sound for event: minecraft:sample.ambient
[12:00:09] [Render thread/ERROR]: Failed to load config for sample-addon
java.lang.IllegalStateException: Unexpected token at line 3
	at com.example.addon.Config.load(Config.java:42)
	at com.example.addon.SampleAddon.onInitialize(SampleAddon.java:18)
Caused by: java.io.IOException: malformed input
	at com.example.addon.Config.read(Config.java:77)
[12:00:10] [Render thread/INFO]: Reloading ResourceManager: vanilla, fabric, file/sample-pack.zip
[12:00:14] [Server thread/INFO]: Starting integrated minecraft server version ${MC_VERSION}
[12:00:15] [Server thread/INFO]: Preparing spawn area: 100%
[12:01:20] [Server thread/WARN]: Can't keep up! Is the server overloaded? Running 2104ms or 42 ticks behind
[12:05:00] [Render thread/INFO]: Stopping!
`

/** 動作確認用のサンプルインスタンス（架空データ）を OPFS 上に生成する */
export async function createSample(): Promise<OpenResult> {
  const id = uid("inst-")
  const base = await OpfsVfs.open(id, `instances/${id}`)
  const loaders = await fetchLoaderVersions()
  const loader = loaders.versions.find((v) => v.stable)?.version
  const text = (p: string, t: string) => base.writeText(p, t)

  await text("options.txt", OPTIONS)
  await base.writeBytes(
    "mods/sample-lib-1.2.0.jar",
    jar({
      id: "sample-lib",
      version: "1.2.0",
      name: "Sample Library",
      description: "架空のライブラリMOD（サンプル）",
      environment: "*",
      depends: { fabricloader: ">=0.16.0", minecraft: ">=1.21.9", java: ">=21" },
      provides: ["sample-lib-api"],
    }),
  )
  await base.writeBytes(
    "mods/sample-addon-2.0.0.jar",
    jar({
      id: "sample-addon",
      version: "2.0.0",
      name: "Sample Addon",
      description: "Sample Library に依存する架空のアドオン",
      depends: { "sample-lib": ">=1.0.0 <2.0.0", minecraft: "~1.21.11", fabricloader: ">=0.17.0" },
      recommends: { modmenu: "*" },
    }),
  )
  await base.writeBytes(
    "mods/legacy-tweak-0.9.3.jar",
    jar({
      id: "legacy-tweak",
      version: "0.9.3",
      name: "Legacy Tweak",
      description: "1.21.4 向けのまま更新されていない架空MOD",
      depends: { minecraft: ["1.21.4", "1.21.5"], fabricloader: ">=0.15.0" },
    }),
  )
  await base.writeBytes(
    "mods/needs-config-lib-1.0.0.jar",
    jar({
      id: "needs-config-lib",
      version: "1.0.0",
      name: "Needs Config Lib",
      description: "前提MODが欠落している架空MOD",
      depends: { "cloth-config": ">=15.0.0", minecraft: ">=1.21" },
      breaks: { "sample-lib": "<1.0.0" },
    }),
  )
  await base.writeBytes(
    "mods/disabled-extra-3.1.0.jar.disabled",
    jar({
      id: "disabled-extra",
      version: "3.1.0",
      name: "Disabled Extra",
      description: "無効化中の架空MOD",
      depends: { minecraft: ">=1.21.11" },
    }),
  )
  await base.writeBytes(
    "resourcepacks/sample-pack.zip",
    zipSync({
      "pack.mcmeta": strToU8(
        JSON.stringify({ pack: { pack_format: 75, description: "サンプルのリソースパック" } }),
      ),
    }),
  )
  await base.mkdir("shaderpacks")
  await base.mkdir("datapacks")

  await text(
    "config/sample-addon.json",
    JSON.stringify(
      {
        enabled: true,
        renderScale: 1.25,
        mode: "balanced",
        hud: { showFps: true, corner: "top-left", opacity: 0.8 },
        blockedEntities: ["minecraft:bat"],
      },
      null,
      2,
    ),
  )
  await text(
    "config/sample-lib.toml",
    '# Sample Library 設定\n[general]\ndebug = false\nmax_threads = 4\n\n[network]\ntimeout_ms = 5000\nendpoint = "https://example.invalid/api"\n',
  )
  await text(
    "config/legacy-tweak.properties",
    "# Legacy Tweak\nfast-math=true\nchunk-cache-size=256\nprofile=default\n",
  )
  await text(
    "config/needs-config-lib/client.json5",
    "{\n  // クライアント設定\n  tooltips: true,\n  scale: 2,\n}\n",
  )
  await text(
    "config/extra.cfg",
    "# Configuration file\ngeneral {\n    B:enableFeature=true\n    I:maxCount=64\n    S:greeting=hello\n}\n",
  )

  const worldBytes = (name: string, gameType: number, daysAgo: number, seed: string) =>
    runTask<Uint8Array>("analysis", "nbt:level:encode", {
      name,
      gameType,
      lastPlayed: Date.now() - daysAgo * 86_400_000,
      versionName: MC_VERSION,
      dataVersion: 4671,
      seed,
    })
  await base.writeBytes(
    "saves/New World/level.dat",
    await worldBytes("はじめてのワールド", 0, 1, "-4172144997902289642"),
  )
  await base.writeBytes(
    "saves/Creative Test/level.dat",
    await worldBytes("建築テスト", 1, 12, "20260101"),
  )
  await base.mkdir("saves/New World/datapacks")
  await base.writeBytes(
    "saves/New World/datapacks/sample-datapack.zip",
    zipSync({
      "pack.mcmeta": strToU8(
        JSON.stringify({ pack: { pack_format: 94, description: "サンプルのデータパック" } }),
      ),
    }),
  )

  await base.writeBytes(
    "servers.dat",
    await runTask<Uint8Array>("analysis", "nbt:servers:write", {
      original: null,
      entries: [
        {
          key: "a",
          name: "サンプルサーバー",
          ip: "play.example.invalid",
          acceptTextures: null,
          hidden: false,
        },
        {
          key: "b",
          name: "ローカル検証用",
          ip: "192.168.0.10:25565",
          acceptTextures: true,
          hidden: false,
        },
      ],
    }),
  )

  await text("logs/latest.log", LOG)
  await base.writeBytes("logs/2026-01-01-1.log.gz", gzipSync(strToU8(LOG.replace(/12:0/g, "09:0"))))
  await text(
    "crash-reports/crash-2026-01-02_10.11.12-client.txt",
    `---- Minecraft Crash Report ----\n// サンプルのクラッシュレポート\n\nTime: 2026-01-02 10:11:12\nDescription: Initializing game\n\njava.lang.RuntimeException: Could not execute entrypoint stage 'client' due to errors, provided by 'legacy-tweak'\n\tat net.fabricmc.loader.impl.FabricLoaderImpl.lambda$invokeEntrypoints$0(FabricLoaderImpl.java:403)\nCaused by: java.lang.NoSuchMethodError: 'void net.minecraft.class_310.method_1507()'\n\tat com.example.legacy.LegacyTweak.onInitializeClient(LegacyTweak.java:21)\n\n-- System Details --\n\tMinecraft Version: ${MC_VERSION}\n\tJava Version: 21.0.5\n`,
  )
  const shots = await Promise.all([
    picture(200, "sample screenshot 1"),
    picture(20, "sample screenshot 2"),
    picture(280, "sample screenshot 3"),
  ])
  for (let i = 0; i < shots.length; i++)
    if (shots[i]) await base.writeBytes(`screenshots/2026-01-0${i + 1}_12.00.00.png`, shots[i]!)
  if (loader)
    await text(
      `versions/fabric-loader-${loader}-${MC_VERSION}/fabric-loader-${loader}-${MC_VERSION}.json`,
      JSON.stringify(
        {
          id: `fabric-loader-${loader}-${MC_VERSION}`,
          inheritsFrom: MC_VERSION,
          libraries: [{ name: `net.fabricmc:fabric-loader:${loader}` }],
        },
        null,
        2,
      ),
    )

  const now = Date.now()
  const record: InstanceRecord = {
    id,
    name: "サンプルインスタンス",
    backend: "opfs",
    origin: "sample",
    createdAt: now,
    lastOpenedAt: now,
    loaderVersion: null,
    loaderMode: "detected",
    javaVersion: 21,
    storageKind: await OpfsVfs.storageKind(),
  }
  await storage.set("instances", id, record)
  return {
    record,
    base,
    notes: [
      "サンプルは動作確認用の架空データです（MOD JAR は fabric.mod.json のみを含むダミー）。",
    ],
  }
}
