#!/usr/bin/env node
/**
 * 生成 lib/puzzle-catalog.mjs（续三十六 右边栏选题目录）：
 * Nx01–Nx65 = reference/Nx*.json 的题面 + 标题/副标题/等级（从标题解析）+ SE 参考分（web/src/se-rating.js seRate 现场算一次固化）。
 * 只读 reference + 复用 web 的 SE 算法；不写答案/路径。重新生成：node dsh/plugins/sudoku-board/scripts/gen-puzzle-catalog.mjs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { seRate, seLevel } from '../../../../web/src/se-rating.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLUGIN_DIR = resolve(HERE, '..')
const REF_DIR = join(PLUGIN_DIR, 'reference')
const OUT = join(PLUGIN_DIR, 'lib', 'puzzle-catalog.mjs')
const LEVEL_ORDER = ['硬核', '奇趣', '炼狱', '地狱', '宗师', '大师', '挑战', '进阶', '中等']
const ids = []
for (let i = 1; i <= 65; i += 1) ids.push('Nx' + String(i).padStart(2, '0'))
const catalog = []
for (const id of ids) {
  const file = join(REF_DIR, id + '.json')
  if (!existsSync(file)) throw new Error('missing reference: ' + file)
  const ref = JSON.parse(readFileSync(file, 'utf8'))
  const givens = ref.givens && typeof ref.givens === 'object' && !Array.isArray(ref.givens) ? ref.givens : {}
  const givensCount = Object.keys(givens).length
  const title = String(ref.title || id)
  let level = ''
  const lm = /^经典 9×9 · ([^·]+?)练习/.exec(title)
  if (lm) level = lm[1].trim()
  if (!LEVEL_ORDER.includes(level)) level = title.replace(/^经典 9×9 · /, '').replace(/练习.*$/, '').trim()
  const rate = seRate({ values: givens })
  catalog.push({
    id, n: Number(id.slice(2)), title, subtitle: String(ref.subtitle || ''), level, givensCount,
    se: { score: rate.score, uxScore: rate.uxScore, uxAdd: rate.uxAdd, maxTechnique: rate.maxTechnique || '', steps: rate.steps || 0, forced: Boolean(rate.forced) },
    seScore: rate.score, seLevel: seLevel(rate.score), uxScore: rate.uxScore, uxAdd: rate.uxAdd, uxLevel: seLevel(rate.uxScore), givens,
  })
}
const levels = LEVEL_ORDER.filter((l) => catalog.some((p) => p.level === l))
const out = `// 自动生成：node dsh/plugins/sudoku-board/scripts/gen-puzzle-catalog.mjs（续三十六 右边栏选题目录；勿手改）。
// 目录 = 内置 Nx01–Nx65（reference/Nx*.json 的题面 + 标题/等级 + SE 参考分 + 体验参考分（seRate 现场算一次固化））。
// 只含题面/元信息/SE 参考分；不含答案/求解路径。等级顺序 = 选关 chips 顺序（硬核→奇趣→…→中等）。
export const PUZZLE_LEVEL_ORDER = ${JSON.stringify(LEVEL_ORDER)}
export const PUZZLE_CATALOG = ${JSON.stringify(catalog, null, 2)}
export const PUZZLE_BY_ID = new Map(PUZZLE_CATALOG.map((p) => [p.id, p]))
export const PUZZLE_IDS = PUZZLE_CATALOG.map((p) => p.id)
export const PUZZLE_LEVELS = ${JSON.stringify(levels)}
export default PUZZLE_CATALOG
`
writeFileSync(OUT, out)
console.log('gen-puzzle-catalog:', catalog.length, 'puzzles →', OUT, '| levels:', levels.join('/'))
