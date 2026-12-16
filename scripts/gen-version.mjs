/**
 * 构建时生成 src/generated/version.ts：版本号 + 结构化 CHANGELOG。
 *
 * 版本号四段：大版本.重大更新.预览版更新.日常更新修复
 *  - 前三位来自 version.base.json（仅在大版本/重大/预览升级时手动改）
 *  - 日常位固定写在 CHANGELOG.md 每个条目上：『标签|1.0.0.xxx』，一个条目一个版本
 *  - APP_VERSION = 最新条目的版本号；无更新日志的部署不占版本号
 *  - 条目缺版本号时该条不显示版本（历史兼容）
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

/** 解析 CHANGELOG.md：一条目一条记录（版本号固定写在条目上） */
function parseChangelog(md) {
  const entries = []
  let date = ''
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim()
    const dateHit = /^##\s+(\d{4}-\d{2}-\d{2})/.exec(line)
    if (dateHit) {
      date = dateHit[1]
      continue
    }
    const itemHit = /^『(新增|修复|优化|更改|安全|发布)(?:\|v?([\d.]+))?』(.+)$/.exec(line)
    if (itemHit) {
      entries.push({
        date,
        version: itemHit[2] ?? '',
        items: [{ tag: itemHit[1], text: itemHit[3].trim() }],
      })
    }
  }
  return entries
}

// 构建/CI 跑在 UTC；发布时间固化成北京时间（UTC+8），前端展示也固定 Asia/Shanghai
const buildAt = new Date(Date.now() + 8 * 3600_000).toISOString().replace('Z', '+08:00')

const entries = parseChangelog(readFileSync(changelogPath, 'utf8'))
// 当前版本 = 版本号最大的条目（与文件内排序解耦）；CHANGELOG 无版本化条目时回落到 version.base.json 的日常位
const rankOf = (v) => {
  const p = v.split('.').map(Number)
  return ((p[0] || 0) * 1000 + (p[1] || 0)) * 1000 + (p[2] || 0) * 10000 + (p[3] || 0)
}
const newest = entries
  .filter((e) => e.version)
  .sort((a, b) => rankOf(b.version) - rankOf(a.version))[0]
const version = newest?.version ?? `${base.major}.${base.minor}.${base.preview}.${base.currentDaily}`

mkdirSync(outDir, { recursive: true })
const body = `// 由 scripts/gen-version.mjs 自动生成，请勿手动修改。\n` +
  `export const APP_VERSION = ${JSON.stringify(version)}\n` +
  `export const BUILD_AT = ${JSON.stringify(buildAt)}\n` +
  `export type ChangeTag = '新增' | '修复' | '优化' | '更改' | '安全' | '发布'\n` +
  `export interface ChangeEntry { date: string; version: string; items: Array<{ tag: ChangeTag; text: string }> }\n` +
  `export const CHANGELOG: ChangeEntry[] = ${JSON.stringify(entries, null, 2)}\n`

writeFileSync(outFile, body, 'utf8')
console.log(`[version] ${version} (${entries.filter((e) => e.version).length} 版本化条目) → ${path.relative(root, outFile)}`)

// 桌面壳版本号同步：打包时由 web-dist 里的 version.ts 读取，此处仅保留前端产物
if (existsSync(path.join(root, '..', 'ArkClassHub Windows', 'package.json'))) {
  console.log('[version] 桌面壳版本号将在 npm run dist 时同步为 ' + version)
}
