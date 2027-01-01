#!/usr/bin/env node
// 续三十一（2026-12-29 14:21 用户选 SE 评分）+ 续三十三（内置 50 题）+ 续四十八（内置 60 题）+ 续五十一（内置 70 题）：为内置 70 题生成 SE 风格参考分 → web/src/se-ratings.js。
// 运行：node scripts/gen-se-ratings.mjs [--check]
// 生成后提交 web/src/se-ratings.js；build 不重复计算（评分只与题目 givens 和 SE_WEIGHTS 有关，确定）。
// 测试 web/test/se-rating.test.mjs 会抽查若干题的实时计算与生成表一致。
import { writeFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BUILTIN_PUZZLES } from '../src/puzzles.js'
import { EXTRA_PUZZLES } from '../src/puzzles-extra.js'
import { seRate } from '../src/se-rating.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = join(HERE, '..', 'src', 'se-ratings.js')
const CHECK = process.argv.includes('--check')
const ALL = [...BUILTIN_PUZZLES, ...EXTRA_PUZZLES]
const ratings = {}
for (const p of ALL) {
  const r = seRate({ givens: p.givens })
  ratings[p.id] = { score: r.score, uxScore: r.uxScore, uxAdd: r.uxAdd, maxTechnique: r.maxTechnique, steps: r.steps, forced: r.forcingUsed > 0 || r.guesses > 0 }
}
const body = `// 自动生成：node web/scripts/gen-se-ratings.mjs（续三十一 SE 风格参考分 + 续四十三 体验参考分；勿手改）。
// SE 风格参考分（score，技巧共识）= 由简到难逻辑求解中「最难技巧权重 + 0.1×(最难技巧多用次数−1)」，夹在 1.0–11.9，保留 1 位小数。
// 体验参考分（uxScore）= 技巧共识 + 体验负担 uxAdd（连招步数/硬技巧卡点/深链/AIC/扫描/找牌成本；见 SE_UX）；简单题（base<4）不加成。
// 权重表见 web/src/se-rating.js SE_WEIGHTS / SE_UX；自算参考分（非官方），不是 Sudoku Explainer 官方逐字实现。
// 只覆盖内置 70 题（Nx25–Nx34、Nx36–Nx95；Nx35 不在网页内置里）；自选题/导入题在界面上现场估算。
export const SE_RATINGS = ${JSON.stringify(ratings, null, 2)}

export const SE_RATINGS_NOTE = 'SE 参考分（自算，非官方 Sudoku Explainer）= 最难技巧权重 + 0.1×(多用次数−1)；体验参考分 = 技巧共识分 + 体验负担（卡点/工作量/扫描/找牌成本）；均 1.0–11.9，与关卡标签不一一对应'

export function seRatingFor(id) {
  return SE_RATINGS[String(id || '')] || null
}

export default SE_RATINGS
`
if (CHECK) {
  const cur = readFileSync(OUT, 'utf8')
  if (cur !== body) { console.error('gen-se-ratings: web/src/se-ratings.js is stale — run node scripts/gen-se-ratings.mjs'); process.exit(1) }
  console.log('gen-se-ratings: up to date (' + ALL.length + ' puzzles)')
} else {
  writeFileSync(OUT, body)
  const scores = ALL.map((p) => ratings[p.id].score)
  const byLevel = {}
  for (const p of ALL) (byLevel[p.level] ??= []).push(ratings[p.id].score)
  console.log('gen-se-ratings: wrote ' + ALL.length + ' ratings · range ' + Math.min(...scores).toFixed(1) + '–' + Math.max(...scores).toFixed(1) + ' · ' + Object.entries(byLevel).map(([k, a]) => k + ' ' + Math.min(...a).toFixed(1) + '–' + Math.max(...a).toFixed(1)).join(' · '))
}
