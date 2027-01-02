/**
 * テストデータのファクトリ（fishery）。
 * - 値の大半は faker で生成する（名前・ID・日付など。種は setup.ts で固定済み）。
 * - 検証の意味を持つ値（版番号・依存関係・有効/無効）は、テスト側で明示的に上書きする。
 * - 既定値は「そのまま使っても型と業務上の制約を満たす」ものにする。
 */

import { faker } from "@faker-js/faker"
import type { MrFile, MrHit, MrProject, MrVersion } from "@shared/core/modrinth/api"
import type { InstalledRef } from "@shared/core/modrinth/resolver"
import type { EngineMod } from "@shared/lib/deps/engine"
import type {
  Diagnostic,
  InstanceRecord,
  LoaderVersion,
  ModrinthBinding,
  ParsedMod,
  UpdateInfo,
  VfsNode,
} from "@shared/types"
import { Factory } from "fishery"

const modId = (sequence: number) =>
  `${faker.string.alpha({ length: 6, casing: "lower" })}${sequence}`
const hex = (length: number) => faker.string.hexadecimal({ length, casing: "lower", prefix: "" })

export const parsedModFactory = Factory.define<ParsedMod>(({ sequence }) => ({
  id: modId(sequence),
  version: faker.system.semver(),
  // name（表示名）は既定では持たない。無いときは ID が表示されるため、名前の検証は明示して行う
  depends: {},
  recommends: {},
  suggests: {},
  breaks: {},
  conflicts: {},
  provides: [],
  nested: [],
}))

/** ローカルの MOD ファイル（行列・診断の入力）。path と fileName は揃える */
export const engineModFactory = Factory.define<EngineMod>(({ sequence }) => {
  const fileName = `${modId(sequence)}.jar`
  return {
    path: `mods/${fileName}`,
    fileName,
    enabled: true,
    mod: parsedModFactory.build(),
  }
})

export const loaderVersionFactory = Factory.define<LoaderVersion>(() => ({
  version: faker.system.semver(),
  stable: true,
}))

export const modrinthBindingFactory = Factory.define<ModrinthBinding>(({ sequence }) => ({
  projectId: hex(8),
  versionId: hex(8),
  versionNumber: faker.system.semver(),
  title: `${faker.word.words(2)} ${sequence}`,
  slug: faker.helpers.slugify(faker.word.words(2)).toLowerCase(),
  category: "mods",
  loaders: ["fabric"],
  gameVersions: ["1.21.11"],
  versionType: "release",
  dependencies: [],
  downloadUrl: `https://cdn.example.test/${hex(6)}.jar`,
  fileName: `${hex(6)}.jar`,
  pinned: false,
}))

export const installedRefFactory = Factory.define<InstalledRef>(() => ({
  path: `mods/${hex(6)}.jar`,
  enabled: true,
  binding: modrinthBindingFactory.build(),
}))

export const mrFileFactory = Factory.define<MrFile>(({ sequence }) => ({
  url: `https://cdn.example.test/files/${hex(10)}-${sequence}.jar`,
  filename: `${hex(6)}.jar`,
  primary: true,
  size: faker.number.int({ min: 1, max: 5_000_000 }),
  hashes: { sha1: hex(40), sha512: hex(128) },
}))

export const mrVersionFactory = Factory.define<MrVersion>(() => ({
  id: hex(8),
  project_id: hex(8),
  name: faker.system.commonFileName("jar"),
  version_number: faker.system.semver(),
  changelog: null,
  dependencies: [],
  game_versions: ["1.21.11"],
  version_type: "release",
  loaders: ["fabric"],
  date_published: faker.date.past().toISOString(),
  downloads: faker.number.int({ min: 0, max: 100_000 }),
  files: [mrFileFactory.build()],
}))

export const mrProjectFactory = Factory.define<MrProject>(({ sequence }) => {
  const slug = faker.helpers.slugify(faker.word.words(2)).toLowerCase()
  return {
    id: hex(8),
    slug: `${slug}-${sequence}`,
    project_type: "mod",
    title: faker.commerce.productName(),
    description: faker.lorem.sentence(),
    body: "",
    categories: [],
    additional_categories: [],
    loaders: ["fabric"],
    game_versions: ["1.21.11"],
    icon_url: null,
    downloads: 0,
    followers: 0,
    gallery: [],
  }
})

/** インスタンス内のファイル 1 件（一覧・詳細の入力）。既定は導入済みの通常ファイル */
export const vfsNodeFactory = Factory.define<VfsNode>(({ sequence }) => {
  const name = `${modId(sequence)}.jar`
  return {
    id: hex(8),
    path: `mods/${name}`,
    name,
    kind: "file",
    childrenLoaded: true,
    dirtyState: "clean",
    isDisabledMod: false,
    sourceType: "opfs",
    fingerprint: {
      size: faker.number.int({ min: 1_000, max: 900_000 }),
      lastModified: Date.now(),
      sha1: hex(40),
      sha512: hex(128),
    },
    category: "mods",
  }
})

/** Modrinth の検索結果 1 件。既定は Fabric・1.21.11 対応（非互換の警告を出さない） */
export const mrHitFactory = Factory.define<MrHit>(({ sequence }) => ({
  project_id: hex(8),
  project_type: "mod",
  slug: `hit-${sequence}`,
  author: faker.person.firstName(),
  title: faker.commerce.productName(),
  description: faker.lorem.sentence(),
  categories: ["fabric", "optimization"],
  display_categories: ["optimization"],
  versions: ["1.21.11"],
  downloads: faker.number.int({ min: 1, max: 9_000_000 }),
  follows: faker.number.int({ min: 1, max: 90_000 }),
  icon_url: null,
  date_modified: "2026-12-01T00:00:00Z",
  license: "MIT",
  environment: ["client_and_server"],
}))

/** 保存済みインスタンスの登録情報（一覧・ダッシュボードの入力） */
export const instanceRecordFactory = Factory.define<InstanceRecord>(({ sequence }) => ({
  id: `inst-${sequence}-${hex(6)}`,
  name: `テスト ${sequence}`,
  backend: "opfs",
  origin: "sample",
  createdAt: 1_700_000_000_000,
  lastOpenedAt: 1_700_000_000_000,
  loaderVersion: "0.18.4",
  loaderMode: "manual",
  detectedMc: "1.21.11",
  javaVersion: 21,
  storageKind: "opfs",
}))

/** 更新候補（updates の値）。既定は同じ MOD の新しい版 */
export const updateInfoFactory = Factory.define<UpdateInfo>(({ sequence }) => ({
  projectId: hex(8),
  versionId: hex(8),
  versionNumber: `${faker.system.semver()}-${sequence}`,
  versionType: "release",
  fileName: `${hex(6)}.jar`,
  url: `https://cdn.example.test/${hex(6)}.jar`,
  size: faker.number.int({ min: 1_000, max: 5_000_000 }),
  datePublished: "2026-12-01T00:00:00Z",
  dependencies: [],
  gameVersions: ["1.21.11"],
  loaders: ["fabric"],
}))

/** 診断（Diagnostic）。既定は情報レベルの注意 */
export const diagnosticFactory = Factory.define<Diagnostic>(({ sequence }) => ({
  id: `diag-${sequence}-${hex(4)}`,
  severity: "info",
  kind: "missing-recommended",
  message: faker.lorem.sentence(),
}))
