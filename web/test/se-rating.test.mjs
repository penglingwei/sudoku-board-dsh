// 续三十一（2026-12-29 14:21 用户选 SE 评分）：SE 风格参考分单元测试。
// 覆盖：构造盘（单空 → 1.0）、权重阶梯单调、70 题生成表范围/精度/确定性、抽查实时计算==生成表、
// 与关卡/技巧的已知对应（续三十九 WXYZ 4.6→6.4 后：Nx32/Nx26 用 WXYZ → 6.4，Nx36 改由带鳍三剑鱼 5.4 解出，Nx57 也用到 WXYZ → 6.4，
// Nx25 xy-chain 6.5，Nx41 UR 4.8，Nx42 BUG+1 5.6）、
// 续四十三（2026-12-30 14:02 用户「多找点共识…现有评分完全不考虑用户体验」）：体验参考分 uxScore = 技巧共识 score + 体验负担 uxAdd
// （连招步数/硬技巧卡点/深链/扫描/找牌成本；简单题 base<4 不加成）；seLabel/seUxLabel/未知题/两种传参（{givens} 与裸 givens map）。
import assert from 'node:assert/strict'
import { seRate, seLevel, seLabel, seUxLabel, SE_WEIGHTS, SE_LADDER, SE_UX } from '../src/se-rating.js'
import { SE_RATINGS, SE_RATINGS_NOTE, seRatingFor } from '../src/se-ratings.js'
import { BUILTIN_PUZZLES } from '../src/puzzles.js'
import { EXTRA_PUZZLES } from '../src/puzzles-extra.js'

const ALL = [...BUILTIN_PUZZLES, ...EXTRA_PUZZLES]

/* ---- 权重阶梯：由简到难（不降序），且每个 id 都有权重 ---- */
for (let i = 0; i < SE_LADDER.length; i += 1) {
  const id = SE_LADDER[i]
  assert.ok(typeof SE_WEIGHTS[id] === 'number' && SE_WEIGHTS[id] >= 1.0 && SE_WEIGHTS[id] <= 11.9, id + ' has a 1.0–11.9 weight')
  if (i > 0) assert.ok(SE_WEIGHTS[id] >= SE_WEIGHTS[SE_LADDER[i - 1]], 'SE_LADDER sorted by weight: ' + SE_LADDER[i - 1] + ' (' + SE_WEIGHTS[SE_LADDER[i - 1]] + ') <= ' + id + ' (' + SE_WEIGHTS[id] + ')')
}
// 续三十九（12-30 13:11 用户「WXYZ 比染色/AIC 还难找」+ 网上口径调研）：SudokuWiki 难度分级 Simple Colouring=Tough / WXYZ=Diabolical / AIC=Extreme；
// 数道场 WXYZ=关卡9 紫带、简单着色=关卡9、X链=关卡9、XY链=关卡10、AIC=关卡12 黑带。WXYZ 必须高于简单着色与 X链，低于 XY链/X环/强链环/AIC。
assert.ok(SE_WEIGHTS['wxyz-wing'] > SE_WEIGHTS['simple-coloring'] && SE_WEIGHTS['wxyz-wing'] > SE_WEIGHTS['x-chain'] && SE_WEIGHTS['wxyz-wing'] < SE_WEIGHTS['xy-chain'] && SE_WEIGHTS['wxyz-wing'] < 7.0, 'WXYZ above simple-coloring/X-chain, below XY-chain/X-cycle/strong-ring/AIC')
assert.ok(SE_WEIGHTS.forcing > SE_WEIGHTS['xy-chain'] && SE_WEIGHTS.guess > SE_WEIGHTS.forcing, 'forcing/guess at the top')

/* ---- 构造盘：只差一格（last-digit / naked-single）→ 1.0 ---- */
{
  const grid = '534678912672195348198342567859761423426853791713924856961537284287419635345286179'
  const values = {}
  let n = 0
  for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) { const ch = grid[n]; n += 1; if (!(r === 9 && c === 9)) values['r' + r + 'c' + c] = Number(ch) }
  const r = seRate({ values })
  assert.equal(r.solved, true); assert.equal(r.score, 1.0, 'one missing cell → 1.0: ' + JSON.stringify(r))
  assert.equal(r.maxTechnique, 'last-digit')
  assert.equal(r.forcingUsed + r.guesses, 0, 'fully logical')
  // 续四十三：简单题（技巧共识 <4.0）体验负担为 0，体验分 = 技巧共识分
  assert.equal(r.baseScore, 1.0); assert.equal(r.uxAdd, 0); assert.equal(r.uxScore, 1.0); assert.ok(r.ux && r.ux.steps === 1)
  // 裸 givens map 也可（生成器传 {givens}；直接传 map 同样）
  assert.deepEqual(seRate(values), r, 'both {values}/{givens} and bare map accepted')
  assert.deepEqual(seRate({ values }), r, 'deterministic')
}

/* ---- 生成表：70 题全覆盖、1.0–11.9 一位小数、有 maxTechnique/steps ---- */
// 续三十三：硬核第三弹 Nx66–Nx72 为 5.4–6.8 逻辑硬招；Nx73/Nx74 为 8.5 强制链、Nx75 为 9.9 回溯（7+ 示例，forced=true）。
// 续四十八：硬核第四弹 Nx76–Nx85 全为纯逻辑（5.4–6.8；UX 6.5–9.2 由易到难），forced 仍只有 Nx73–Nx75。
// 续五十一：硬核第五弹 Nx86–Nx95 全为纯逻辑高难（SE 6.8–7.1 / UX 8.4–9.5 由易到难），forced 仍只有 Nx73–Nx75。
const FORCED_IDS = ['Nx73', 'Nx74', 'Nx75']
assert.equal(ALL.length, 70)
assert.deepEqual(Object.keys(SE_RATINGS).sort(), ALL.map((p) => p.id).sort(), 'SE_RATINGS covers all 70 built-in puzzles')
for (const p of ALL) {
  const row = SE_RATINGS[p.id]
  assert.ok(row && typeof row.score === 'number', p.id + ' has score')
  assert.ok(row.score >= 1.0 && row.score <= 11.9, p.id + ' score in 1.0–11.9: ' + row.score)
  assert.ok(Math.abs(row.score * 10 - Math.round(row.score * 10)) < 1e-9, p.id + ' one decimal: ' + row.score)
  assert.ok(SE_WEIGHTS[row.maxTechnique] !== undefined, p.id + ' maxTechnique known: ' + row.maxTechnique)
  // 续四十三：体验参考分（score=技巧共识；uxScore=体验；uxAdd=体验负担）
  assert.ok(typeof row.uxScore === 'number' && row.uxScore >= row.score && row.uxScore >= 1.0 && row.uxScore <= 11.9, p.id + ' uxScore in [score, 11.9]: ' + row.uxScore)
  assert.ok(typeof row.uxAdd === 'number' && row.uxAdd >= 0, p.id + ' uxAdd >= 0: ' + row.uxAdd)
  assert.ok(Math.abs(row.uxScore * 10 - Math.round(row.uxScore * 10)) < 1e-9, p.id + ' uxScore one decimal: ' + row.uxScore)
  assert.equal(row.uxScore, Math.min(11.9, Math.round((row.score + row.uxAdd) * 10) / 10), p.id + ' uxScore = min(11.9, score+uxAdd)')
  assert.ok(row.steps > 0 && row.steps < 120, p.id + ' plausible step count: ' + row.steps)
  assert.equal(row.forced, FORCED_IDS.includes(p.id), p.id + ' forced only for the 3 seven-plus examples: ' + JSON.stringify(row))
}
const seScores = ALL.map((p) => SE_RATINGS[p.id].score)
assert.equal(Math.min(...seScores), 4.5, 'min SE score 4.5')
assert.equal(Math.max(...seScores), 9.9, 'max SE score 9.9 (Nx75 回溯)')
const uxScores = ALL.map((p) => SE_RATINGS[p.id].uxScore)
assert.equal(Math.min(...uxScores), 5.4, 'min UX score 5.4')
assert.equal(Math.max(...uxScores), 11.9, 'max UX score 11.9 (Nx75 回溯)')
assert.equal(FORCED_IDS.length, 3, '3 seven-plus examples (8.5/8.5/9.9)')
assert.match(SE_RATINGS_NOTE, /SE 参考分/)
assert.match(SE_RATINGS_NOTE, /体验参考分/)
assert.match(SE_RATINGS_NOTE, /非官方/)

/* ---- 抽查实时计算 == 生成表（含 WXYZ / x-chain / xy-chain / UR / BUG+1 对应） ---- */
const spot = [
  // 续三十九：WXYZ 权重 4.6→6.4 后（Nx36 改由 finned-swordfish 5.4 解出；Nx32/Nx57/Nx66–69 等用到 WXYZ）
  ['Nx36', 'finned-swordfish', 5.4],
  ['Nx32', 'wxyz-wing', 6.4],
  ['Nx57', 'wxyz-wing', 6.4],
  ['Nx25', 'xy-chain', 6.5],
  ['Nx41', 'unique-rectangle', 4.8],
  ['Nx42', 'bug-plus-one', 5.6],
  ['Nx65', 'xy-chain', 6.5],
  // 硬核第三弹（续三十三）：7 道有趣逻辑 + 3 道 7+ 示例（续三十九后 Nx66–69 均含 WXYZ → 6.4/6.5）
  ['Nx66', 'wxyz-wing', 6.5],
  ['Nx67', 'wxyz-wing', 6.5],
  ['Nx68', 'wxyz-wing', 6.5],
  ['Nx69', 'wxyz-wing', 6.4],
  ['Nx70', 'xy-chain', 6.6],
  ['Nx71', 'xy-chain', 6.7],
  ['Nx72', 'strong-ring', 6.8],
  ['Nx73', 'forcing', 8.5],
  ['Nx74', 'forcing', 8.5],
  ['Nx75', 'guess', 9.9],
  // 硬核第四弹（续四十八）：10 道纯逻辑有趣硬核（SE 5.4–6.8 / UX 6.5–9.2 由易到难）
  ['Nx76', 'finned-swordfish', 5.4],
  ['Nx77', 'finned-swordfish', 5.4],
  ['Nx78', 'x-chain', 6.1],
  ['Nx79', 'wxyz-wing', 6.4],
  ['Nx80', 'xy-chain', 6.5],
  ['Nx81', 'wxyz-wing', 6.5],
  ['Nx82', 'xy-chain', 6.6],
  ['Nx83', 'strong-ring', 6.8],
  ['Nx84', 'strong-ring', 6.8],
  ['Nx85', 'strong-ring', 6.8],
  // 硬核第五弹（续五十一）：10 道纯逻辑高难有趣硬核（SE 6.8–7.1 / UX 8.4–9.5 由易到难；全 10 题 maxTechnique = 强链环 6.8+）
  ['Nx86', 'strong-ring', 6.8],
  ['Nx87', 'strong-ring', 6.8],
  ['Nx88', 'strong-ring', 6.8],
  ['Nx89', 'strong-ring', 6.8],
  ['Nx90', 'strong-ring', 6.8],
  ['Nx91', 'strong-ring', 6.8],
  ['Nx92', 'strong-ring', 6.9],
  ['Nx93', 'strong-ring', 7.0],
  ['Nx94', 'strong-ring', 7.1],
  ['Nx95', 'strong-ring', 7.0],
]
for (const [id, maxTech, score] of spot) {
  const p = ALL.find((x) => x.id === id)
  const live = seRate({ givens: p.givens })
  assert.equal(live.score, SE_RATINGS[id].score, id + ': live score matches generated table')
  assert.equal(live.uxScore, SE_RATINGS[id].uxScore, id + ': live uxScore matches generated table')
  assert.equal(live.uxAdd, SE_RATINGS[id].uxAdd, id + ': live uxAdd matches generated table')
  assert.equal(live.maxTechnique, maxTech, id + ': hardest technique')
  assert.equal(SE_RATINGS[id].score, score, id + ': expected reference score ' + score)
  assert.deepEqual(seRate(p.givens).score, live.score, id + ': bare givens map gives same score')
}

/* ---- 查询/文案 ---- */
assert.equal(seRatingFor('Nx57').score, 6.4)
assert.equal(seRatingFor('Nx57').maxTechnique, 'wxyz-wing')
assert.equal(seRatingFor('DIY-xxx'), null)
assert.equal(seLabel(6), 'SE 参考 6.0')
assert.equal(seUxLabel(8.2), '体验参考 8.2')
assert.equal(seUxLabel(5.4), '体验参考 5.4')
// 体验参考分：WXYZ（4 格找牌 + 硬卡点）与强链环/强制链明显高于纯技巧共识分；WXYZ 题体验分 > XY链题
assert.equal(SE_RATINGS.Nx57.score, 6.4); assert.equal(SE_RATINGS.Nx57.uxScore, 8.2); assert.equal(SE_RATINGS.Nx57.uxAdd, 1.8)
assert.equal(SE_RATINGS.Nx25.uxScore, 7.7)
assert.ok(SE_RATINGS.Nx57.uxScore > SE_RATINGS.Nx25.uxScore, 'WXYZ Nx57 UX 8.2 > XY-chain Nx25 UX 7.7 (找牌/卡点体验)')
assert.equal(SE_RATINGS.Nx72.uxScore, 9.2)
assert.equal(SE_RATINGS.Nx73.uxScore, 10.7); assert.equal(SE_RATINGS.Nx74.uxScore, 10.6)
assert.equal(SE_RATINGS.Nx75.uxScore, 11.9); assert.equal(SE_RATINGS.Nx75.score, 9.9)
// 续四十八：硬核第四弹 UX 6.5–9.2 由易到难；全为纯逻辑（forced=false）；Nx77/Nx80 自动1 零落子冷开局（K=24/23）
assert.deepEqual(['Nx76', 'Nx77', 'Nx78', 'Nx79', 'Nx80', 'Nx81', 'Nx82', 'Nx83', 'Nx84', 'Nx85'].map((id) => SE_RATINGS[id].uxScore), [6.5, 6.7, 7.2, 7.8, 8.1, 8.7, 8.7, 9.1, 9.1, 9.2])
assert.deepEqual(['Nx76', 'Nx77', 'Nx78', 'Nx79', 'Nx80', 'Nx81', 'Nx82', 'Nx83', 'Nx84', 'Nx85'].map((id) => SE_RATINGS[id].score), [5.4, 5.4, 6.1, 6.4, 6.5, 6.5, 6.6, 6.8, 6.8, 6.8])
for (const id of ['Nx76', 'Nx77', 'Nx78', 'Nx79', 'Nx80', 'Nx81', 'Nx82', 'Nx83', 'Nx84', 'Nx85']) assert.equal(SE_RATINGS[id].forced, false, id + ' 第四弹应纯逻辑')
const uxHard4 = ['Nx76', 'Nx77', 'Nx78', 'Nx79', 'Nx80', 'Nx81', 'Nx82', 'Nx83', 'Nx84', 'Nx85'].map((id) => SE_RATINGS[id].uxScore)
assert.deepEqual(uxHard4, uxHard4.slice().sort((a, b) => a - b), '第四弹体验分应由易到难')
assert.ok(uxHard4[0] === 6.5 && uxHard4[9] === 9.2, '第四弹体验分 6.5→9.2')
// 续五十一：硬核第五弹 UX 8.4–9.5 由易到难；全为纯逻辑（forced=false）；SE 6.8–7.1（全 10 题 ≥6.8，最高 7.1）
assert.deepEqual(['Nx86', 'Nx87', 'Nx88', 'Nx89', 'Nx90', 'Nx91', 'Nx92', 'Nx93', 'Nx94', 'Nx95'].map((id) => SE_RATINGS[id].uxScore), [8.4, 8.6, 8.9, 9.2, 9.2, 9.2, 9.4, 9.4, 9.4, 9.5])
assert.deepEqual(['Nx86', 'Nx87', 'Nx88', 'Nx89', 'Nx90', 'Nx91', 'Nx92', 'Nx93', 'Nx94', 'Nx95'].map((id) => SE_RATINGS[id].score), [6.8, 6.8, 6.8, 6.8, 6.8, 6.8, 6.9, 7, 7.1, 7])
for (const id of ['Nx86', 'Nx87', 'Nx88', 'Nx89', 'Nx90', 'Nx91', 'Nx92', 'Nx93', 'Nx94', 'Nx95']) assert.equal(SE_RATINGS[id].forced, false, id + ' 第五弹应纯逻辑')
const uxHard5 = ['Nx86', 'Nx87', 'Nx88', 'Nx89', 'Nx90', 'Nx91', 'Nx92', 'Nx93', 'Nx94', 'Nx95'].map((id) => SE_RATINGS[id].uxScore)
assert.deepEqual(uxHard5, uxHard5.slice().sort((a, b) => a - b), '第五弹体验分应由易到难')
assert.ok(uxHard5[0] === 8.4 && uxHard5[9] === 9.5, '第五弹体验分 8.4→9.5')
assert.ok(SE_RATINGS.Nx94.score === 7.1 && SE_RATINGS.Nx94.uxScore === 9.4, 'Nx94 强链环×6 SE 7.1 纯逻辑最高')
assert.ok(SE_RATINGS.Nx95.uxScore === 9.5 && SE_RATINGS.Nx95.score === 7.0, 'Nx95 体验 9.5 本批最高')
assert.ok(SE_UX.spot['wxyz-wing'] > SE_UX.spot['aic'], 'WXYZ 找牌成本最高（多格翼更难一眼看到）')
assert.equal(seLabel(4.6), 'SE 参考 4.6')
assert.equal(seLabel(6.4), 'SE 参考 6.4')
assert.equal(seLabel(8.5), 'SE 参考 8.5'); assert.equal(seLabel(9.9), 'SE 参考 9.9')
assert.equal(seLevel(1.2), '入门'); assert.equal(seLevel(2.0), '简单'); assert.equal(seLevel(3.5), '中等'); assert.equal(seLevel(4.6), '困难'); assert.equal(seLevel(6.0), '专家'); assert.equal(seLevel(6.4), '专家'); assert.equal(seLevel(8.0), '大师'); assert.equal(seLevel(9.5), '极限')

console.log('web se-rating: 70 题 SE 技巧共识分（4.5–9.9；含 7 示例 8.5/8.5/9.9、第五弹 Nx86–Nx95 6.8–7.1 全纯逻辑）+ 体验参考分（5.4–11.9；WXYZ Nx57 8.2 / Nx66 8.7 / Nx72 9.2 / 第四弹 Nx76 6.5–Nx85 9.2 / 第五弹 Nx86 8.4–Nx95 9.5 / 强制 10.6–10.7）+ 权重阶梯 + 构造盘/抽查/确定性 OK')
