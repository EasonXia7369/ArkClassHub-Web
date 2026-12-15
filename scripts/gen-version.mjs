/**
 * 构建时生成 src/generated/version.ts：版本号 + 结构化 CHANGELOG。
 *
 * 版本号四段：大版本.重大更新.预览版更新.日常更新修复
 *  - 前三位来自 version.base.json（仅在大版本/重大/预览升级时手动改）
 *  - 日常位 = 120 + (GITHUB_RUN_NUMBER - BASE_RUN) * 2
 *  - 本地开发无 GITHUB_RUN_NUMBER 时用 version.base.json 里的 currentDaily
 *
 * 进位规则：后位保留，只动当前位（改前三位时日常位不变）。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const basePath = path.join(root, 'version.base.json')
const changelogPath = path.join(root, 'CHANGELOG.md')
const outDir = path.join(root, 'src', 'generated')
const outFile = path.join(outDir, 'version.ts')

const base = JSON.parse(readFileSync(basePath, 'utf8'))
const runNumber = Number(process.env.GITHUB_RUN_NUMBER || 0)
const daily = runNumber > 0 ? base.dailyBase + (runNumber - base.baseRun) * 2 : base.currentDaily
const version = `${base.major}.${base.minor}.${base.preview}.${daily}`

/** 解析 CHANGELOG.md 的日期分组与条目 */
function parseChangelog(md) {
  const groups = []
  let cur = null
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim()
    const dateHit = /^##\s+(\d{4}-\d{2}-\d{2})/.exec(line)
    if (dateHit) {
      cur = { date: dateHit[1], items: [] }
      groups.push(cur)
      continue
    }
    const itemHit = /^『(新增|修复|优化|更改|安全|发布)』(.+)$/.exec(line)
    if (itemHit && cur) cur.items.push({ tag: itemHit[1], text: itemHit[2].trim() })
  }
  return groups
}

// 构建/CI 跑在 UTC；发布时间固化成北京时间（UTC+8），前端展示也固定 Asia/Shanghai
const buildAt = new Date(Date.now() + 8 * 3600_000).toISOString().replace('Z', '+08:00')

const groups = parseChangelog(readFileSync(changelogPath, 'utf8'))
const entries = groups.map((g, i) => ({
  date: g.date,
  // 最新日期=当前版本，越早的日期往前递减，保证每条记录都有独立版本号
  version: `${base.major}.${base.minor}.${base.preview}.${Math.max(0, daily - i * 2)}`,
  items: g.items,
}))

mkdirSync(outDir, { recursive: true })
const body = `// 由 scripts/gen-version.mjs 自动生成，请勿手动修改。\n` +
  `export const APP_VERSION = ${JSON.stringify(version)}\n` +
  `export const BUILD_AT = ${JSON.stringify(buildAt)}\n` +
  `export type ChangeTag = '新增' | '修复' | '优化' | '更改' | '安全' | '发布'\n` +
  `export interface ChangeEntry { date: string; version: string; items: Array<{ tag: ChangeTag; text: string }> }\n` +
  `export const CHANGELOG: ChangeEntry[] = ${JSON.stringify(entries, null, 2)}\n`

writeFileSync(outFile, body, 'utf8')
console.log(`[version] ${version} (run=${runNumber || 'local'}) → ${path.relative(root, outFile)}`)

// 桌面壳版本号同步：打包时由 web-dist 里的 version.ts 读取，此处仅保留前端产物
if (existsSync(path.join(root, '..', 'ArkClassHub Windows', 'package.json'))) {
  console.log('[version] 桌面壳版本号将在 npm run dist 时同步为 ' + version)
}
