/**
 * テストデータのファクトリ（fishery）。
 * - 値の大半は faker で生成する（名前・ID・日付など。種は setup.ts で固定済み）。
 * - 検証の意味を持つ値（版番号・依存関係・有効/無効）は、テスト側で明示的に上書きする。
 * - 既定値は「そのまま使っても型と業務上の制約を満たす」ものにする。
 */

import { faker } from "@faker-js/faker"
import type { MrFile, MrProject, MrVersion } from "@shared/core/modrinth/api"
import type { InstalledRef } from "@shared/core/modrinth/resolver"
import type { EngineMod } from "@shared/lib/deps/engine"
import type { LoaderVersion, ModrinthBinding, ParsedMod } from "@shared/types"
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
