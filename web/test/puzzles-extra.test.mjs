// 硬核第二/三/四/五弹守卫：EXTRA_PUZZLES（web/src/puzzles-extra.js，由 puzzles/hard2-bank.json + hard3-bank.json + hard4-bank.json + hard5-bank.json 生成）的结构、
// 不含答案/技巧元数据（防泄露）、给定合法性、唯一解、与 bank 同步；网页总题数 = 30 + 40 = 70。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { EXTRA_PUZZLES } from '../src/puzzles-extra.js'
import { SE_RATINGS } from '../src/se-ratings.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const bank2 = JSON.parse(readFileSync(join(HERE, '..', '..', 'puzzles', 'hard2-bank.json'), 'utf8'))
const bank3 = JSON.parse(readFileSync(join(HERE, '..', '..', 'puzzles', 'hard3-bank.json'), 'utf8'))
const bank4 = JSON.parse(readFileSync(join(HERE, '..', '..', 'puzzles', 'hard4-bank.json'), 'utf8'))
const bank5 = JSON.parse(readFileSync(join(HERE, '..', '..', 'puzzles', 'hard5-bank.json'), 'utf8'))
const IDS2 = ['Nx56', 'Nx57', 'Nx58', 'Nx59', 'Nx60', 'Nx61', 'Nx62', 'Nx63', 'Nx64', 'Nx65']
const IDS3 = ['Nx66', 'Nx67', 'Nx68', 'Nx69', 'Nx70', 'Nx71', 'Nx72', 'Nx73', 'Nx74', 'Nx75']
const IDS4 = ['Nx76', 'Nx77', 'Nx78', 'Nx79', 'Nx80', 'Nx81', 'Nx82', 'Nx83', 'Nx84', 'Nx85']
const IDS5 = ['Nx86', 'Nx87', 'Nx88', 'Nx89', 'Nx90', 'Nx91', 'Nx92', 'Nx93', 'Nx94', 'Nx95']
const IDS = [...IDS2, ...IDS3, ...IDS4, ...IDS5]
const CN = ['⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳', '㉑', '㉒', '㉓', '㉔', '㉕', '㉖', '㉗', '㉘', '㉙', '㉚', '㉛', '㉜', '㉝', '㉞', '㉟', '㊱', '㊲', '㊳', '㊴', '㊵', '㊶', '㊷', '㊸', '㊹', '㊺', '㊻', '㊼', '㊽', '㊾', '㊿']
const rc = (k) => { const m = /^r([1-9])c([1-9])$/.exec(k); return m ? [Number(m[1]), Number(m[2])] : null }

function countSolutions(givens, limit = 2) {
  const g = new Array(81).fill(0)
  for (const [k, d] of Object.entries(givens)) { const [r, c] = rc(k); g[(r - 1) * 9 + (c - 1)] = d }
  const rows = new Array(9).fill(0); const cols = new Array(9).fill(0); const boxes = new Array(9).fill(0)
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const d = g[r * 9 + c]; if (!d) continue
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3); const bit = 1 << d
    if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) return 0
    rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit
  }
  let count = 0
  function rec() {
    if (count >= limit) return
    let br = -1; let bc = -1; let bo = null; let bn = 10
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
      if (g[r * 9 + c]) continue
      const b = Math.floor(r / 3) * 3 + Math.floor(c / 3); const opts = []
      for (let d = 1; d <= 9; d += 1) { const bit = 1 << d; if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d) }
      if (!opts.length) return
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts; if (bn === 1) { r = 9; break } }
    }
    if (br < 0) { count += 1; return }
    const b = Math.floor(br / 3) * 3 + Math.floor(bc / 3)
    for (const d of bo) {
      const bit = 1 << d
      g[br * 9 + bc] = d; rows[br] |= bit; cols[bc] |= bit; boxes[b] |= bit
      rec()
      g[br * 9 + bc] = 0; rows[br] &= ~bit; cols[bc] &= ~bit; boxes[b] &= ~bit
      if (count >= limit) return
    }
  }
  rec()
  return count
}

assert.equal(EXTRA_PUZZLES.length, 40, '硬核第二/三/四/五弹应为 40 道')
assert.deepEqual(EXTRA_PUZZLES.map((p) => p.id), IDS, '顺序 Nx56–Nx95')
assert.equal(bank2.puzzles.length, 10, 'hard2-bank 应为 10 道')
assert.equal(bank3.puzzles.length, 10, 'hard3-bank 应为 10 道')
assert.equal(bank4.puzzles.length, 10, 'hard4-bank 应为 10 道')
assert.equal(bank5.puzzles.length, 10, 'hard5-bank 应为 10 道')
assert.deepEqual(bank2.puzzles.map((p) => p.id), IDS2, 'hard2-bank 顺序 Nx56–Nx65')
assert.deepEqual(bank3.puzzles.map((p) => p.id), IDS3, 'hard3-bank 顺序 Nx66–Nx75')
assert.deepEqual(bank4.puzzles.map((p) => p.id), IDS4, 'hard4-bank 顺序 Nx76–Nx85')
assert.deepEqual(bank5.puzzles.map((p) => p.id), IDS5, 'hard5-bank 顺序 Nx86–Nx95')
assert.deepEqual(bank2.served, IDS2, 'hard2-bank.served 应含 Nx56–Nx65')
assert.deepEqual(Object.keys(bank3.servedAt).sort(), IDS3.slice().sort(), 'hard3-bank.servedAt 应含 Nx66–Nx75')
assert.deepEqual(bank3.restock['2026-12-29'].added, IDS3, 'hard3-bank.restock 2026-12-29')
assert.deepEqual(Object.keys(bank4.servedAt).sort(), IDS4.slice().sort(), 'hard4-bank.servedAt 应含 Nx76–Nx85')
assert.deepEqual(bank4.restock['2026-12-31'].added, IDS4, 'hard4-bank.restock 2026-12-31')
assert.equal(bank4.kind, 'sudoku-classic-hard-bank-4', 'hard4-bank.kind')
assert.deepEqual(Object.keys(bank5.servedAt).sort(), IDS5.slice().sort(), 'hard5-bank.servedAt 应含 Nx86–Nx95')
assert.deepEqual(bank5.restock['2027-01-01'].added, IDS5, 'hard5-bank.restock 2027-01-01')
assert.equal(bank5.kind, 'sudoku-classic-hard-bank-5', 'hard5-bank.kind')
assert.equal(bank2.puzzles.filter((p) => p.level === '硬核').length, 10, '第二弹应全部为硬核')
assert.equal(bank3.puzzles.filter((p) => p.level === '硬核').length, 10, '第三弹应全部为硬核')
assert.equal(bank4.puzzles.filter((p) => p.level === '硬核').length, 10, '第四弹应全部为硬核')
assert.equal(bank5.puzzles.filter((p) => p.level === '硬核').length, 10, '第五弹应全部为硬核')

const FORBIDDEN = ['solution', 'path', 'focus', 'focusZh', 'tags', 'grid', 'stats', 'oneFill', 'hook', 'why', 'scan', 'signature', 'se', 'seMaxTechnique']
const byId = new Map([...bank2.puzzles, ...bank3.puzzles, ...bank4.puzzles, ...bank5.puzzles].map((p) => [p.id, p]))
EXTRA_PUZZLES.forEach((p, i) => {
  const bp = byId.get(p.id)
  assert.ok(bp, p.id + ' 应存在于对应 bank')
  assert.equal(p.title, '经典 9×9 · 硬核练习 ' + CN[i], p.id + ' 题名')
  assert.equal(p.level, '硬核', p.id + ' 级别')
  const gc = Number(bp.givensCount)
  assert.equal(p.givensCount, gc, p.id + ' 给定数')
  assert.ok(gc >= 23 && gc <= 25, p.id + ' 给定数应为 23–25: ' + gc)
  assert.equal(p.subtitle, '经典 9×9 · 3×3 宫 · ' + gc + ' 给定 · 唯一解', p.id + ' 副标题')
  for (const k of FORBIDDEN) assert.equal(Object.prototype.hasOwnProperty.call(p, k), false, p.id + ' 不应导出 ' + k + '（防泄露）')
  assert.equal(Object.keys(p).sort().join(','), 'givens,givensCount,id,level,subtitle,title', p.id + ' 只导出白名单字段')
  assert.equal(Object.keys(p.givens).length, gc, p.id + ' 给定数与 givens 一致')
  assert.deepEqual(p.givens, bp.givens, p.id + ' 给定应与 bank 一致')
  assert.equal(p.title, bp.title, p.id + ' 标题同步')
  // 给定无重复：行 / 列 / 宫
  const rows = Array.from({ length: 9 }, () => new Set())
  const cols = Array.from({ length: 9 }, () => new Set())
  const boxes = Array.from({ length: 9 }, () => new Set())
  for (const [k, d] of Object.entries(p.givens)) {
    assert.ok(rc(k), p.id + ' 非法格名 ' + k)
    assert.ok(Number.isInteger(d) && d >= 1 && d <= 9, p.id + ' 非法数字 ' + k + '=' + d)
    const [r, c] = rc(k); const b = Math.floor((r - 1) / 3) * 3 + Math.floor((c - 1) / 3)
    assert.ok(!rows[r - 1].has(d), p.id + ' 行重复 ' + k + '=' + d)
    assert.ok(!cols[c - 1].has(d), p.id + ' 列重复 ' + k + '=' + d)
    assert.ok(!boxes[b].has(d), p.id + ' 宫重复 ' + k + '=' + d)
    rows[r - 1].add(d); cols[c - 1].add(d); boxes[b].add(d)
  }
  assert.equal(countSolutions(p.givens, 2), 1, p.id + ' 应有唯一解')
  // 后台元数据与题面一致
  if (i < 10) {
    // 第二弹：低开局硬核、0 染色、8–12 硬步、6–9 类、一招格统计
    assert.ok(bp.stats.openingKnown >= 25 && bp.stats.openingKnown <= 31, p.id + ' K 应在 25–31: ' + bp.stats.openingKnown)
    assert.equal(bp.stats.coloringSteps, 0, p.id + ' 应 0 步基础染色')
    assert.equal(bp.stats.oneFillCount, bp.oneFill.length, p.id + ' oneFillCount 与 oneFill 一致')
    assert.ok(bp.stats.hardSteps >= 8 && bp.stats.hardSteps <= 12, p.id + ' 硬步应在 8–12: ' + bp.stats.hardSteps)
    assert.ok(bp.signature.length >= 6 && bp.signature.length <= 9, p.id + ' 硬技巧类数应在 6–9: ' + bp.signature.length)
  } else if (i < 20) {
    // 第三弹：7 道有趣逻辑硬核（5.4–6.8；8–12 硬步 / 6–9 类）+ 3 道 7+ 示例（Nx73/74=8.5 强制链、Nx75=9.9 回溯）
    const SEVEN_PLUS = ['Nx73', 'Nx74', 'Nx75']
    const is7p = SEVEN_PLUS.includes(p.id)
    assert.ok(bp.se >= 5.4 && bp.se <= 9.9, p.id + ' SE 应在 5.4–9.9: ' + bp.se)
    assert.equal(bp.stats.logicalStatus, is7p ? (p.id === 'Nx75' ? 'backtrack' : 'forced') : 'logical', p.id + ' logicalStatus')
    assert.equal(bp.seMaxTechnique, is7p ? (p.id === 'Nx75' ? 'guess' : 'forcing') : bp.seMaxTechnique, p.id + ' 7+ 最重技巧')
    if (!is7p) {
      assert.ok(bp.se >= 5.4 && bp.se <= 6.8, p.id + ' 逻辑题 SE 5.4–6.8: ' + bp.se)
      assert.ok(bp.stats.hardSteps >= 8 && bp.stats.hardSteps <= 12, p.id + ' 硬步应在 8–12: ' + bp.stats.hardSteps)
      assert.ok(bp.signature.length >= 6 && bp.signature.length <= 9, p.id + ' 硬技巧类数应在 6–9: ' + bp.signature.length)
      assert.equal(bp.stats.seForcingUsed + bp.stats.seGuesses, 0, p.id + ' 逻辑题不应 forcing/guess')
    } else {
      assert.ok(bp.se >= 8.5, p.id + ' 7+ 示例 SE 应 ≥8.5: ' + bp.se)
      assert.ok(bp.stats.seForcingUsed + bp.stats.seGuesses > 0, p.id + ' 7+ 示例应需强制链/回溯')
    }
    assert.ok(bp.stats.openingKnown >= 24 && bp.stats.openingKnown <= 32, p.id + ' K 应在 24–32: ' + bp.stats.openingKnown)
    assert.ok(bp.why && bp.why.includes(is7p ? '7+' : '硬招'), p.id + ' why 应说明看点/7+ 示例')
  } else if (i < 30) {
    // 第四弹：10 道纯逻辑有趣硬核（SE 5.4–6.8 / 体验 6.5–9.2 由易到难；0 强制链/0 回溯；23–25 给定；K=23–31）
    assert.ok(bp.se >= 5.4 && bp.se <= 6.8, p.id + ' 逻辑题 SE 5.4–6.8: ' + bp.se)
    assert.equal(bp.stats.logicalStatus, 'logical', p.id + ' logicalStatus')
    assert.equal(bp.stats.seForcingUsed + bp.stats.seGuesses, 0, p.id + ' 不应 forcing/guess')
    assert.ok(bp.stats.openingKnown >= 23 && bp.stats.openingKnown <= 31, p.id + ' K 应在 23–31: ' + bp.stats.openingKnown)
    assert.ok(bp.stats.hardSteps >= 8 && bp.stats.hardSteps <= 12, p.id + ' 硬步应在 8–12: ' + bp.stats.hardSteps)
    assert.ok(bp.signature.length >= 6 && bp.signature.length <= 9, p.id + ' 硬技巧类数应在 6–9: ' + bp.signature.length)
    assert.equal(bp.focus, bp.hook, p.id + ' focus === hook')
    assert.equal(bp.signature[0], bp.focus, p.id + ' signature[0] === focus')
    assert.ok(bp.focusZh && bp.hookZh, p.id + ' focusZh/hookZh')
    assert.ok(!bp.stats.techniques.includes('simple-coloring'), p.id + ' 应 0 步基础染色')
    assert.ok((bp.stats.xyChainSteps || 0) <= 1, p.id + ' XY链 ≤1: ' + bp.stats.xyChainSteps)
    assert.equal(bp.se, SE_RATINGS[p.id].score, p.id + ' bank.se 与 SE_RATINGS score 一致')
    assert.equal(bp.seMaxTechnique, SE_RATINGS[p.id].maxTechnique, p.id + ' bank.seMaxTechnique 与 SE_RATINGS 一致')
    assert.ok(SE_RATINGS[p.id].uxScore >= 6.5 && SE_RATINGS[p.id].uxScore <= 9.2, p.id + ' 体验分 6.5–9.2: ' + SE_RATINGS[p.id].uxScore)
    assert.ok(bp.why && bp.why.length >= 40, p.id + ' why 应说明看点')
    assert.ok(Object.keys(bp.givens).length === bp.givensCount, p.id + ' givensCount 与 givens 一致')
  } else {
    // 第五弹：10 道纯逻辑高难有趣硬核（SE 6.8–7.1 / 体验 8.4–9.5 由易到难；0 强制链/0 回溯；23–25 给定；K=27–31；硬 8–15 / 6–9 类）
    assert.ok(bp.se >= 6.8 && bp.se <= 7.1, p.id + ' 第五弹 SE 6.8–7.1: ' + bp.se)
    assert.equal(bp.stats.logicalStatus, 'logical', p.id + ' logicalStatus')
    assert.equal(bp.stats.seForcingUsed + bp.stats.seGuesses, 0, p.id + ' 不应 forcing/guess')
    assert.ok(bp.stats.openingKnown >= 27 && bp.stats.openingKnown <= 31, p.id + ' K 应在 27–31: ' + bp.stats.openingKnown)
    assert.ok(bp.stats.hardSteps >= 8 && bp.stats.hardSteps <= 15, p.id + ' 硬步应在 8–15: ' + bp.stats.hardSteps)
    assert.ok(bp.signature.length >= 6 && bp.signature.length <= 9, p.id + ' 硬技巧类数应在 6–9: ' + bp.signature.length)
    assert.equal(bp.focus, bp.hook, p.id + ' focus === hook')
    assert.equal(bp.signature[0], bp.focus, p.id + ' signature[0] === focus')
    assert.ok(bp.focusZh && bp.hookZh, p.id + ' focusZh/hookZh')
    assert.ok(!bp.stats.techniques.includes('simple-coloring'), p.id + ' 应 0 步基础染色')
    assert.ok((bp.stats.xyChainSteps || 0) <= 2, p.id + ' XY链 ≤2: ' + bp.stats.xyChainSteps)
    assert.ok(bp.stats.maxHardRepeat <= 6, p.id + ' 同类硬技巧 ≤6: ' + bp.stats.maxHardRepeat)
    assert.ok(bp.stats.locks <= 7, p.id + ' 区块排除 ≤7: ' + bp.stats.locks)
    assert.ok(bp.stats.nonBasicSteps >= 12, p.id + ' 非单步 ≥12: ' + bp.stats.nonBasicSteps)
    assert.equal(bp.se, SE_RATINGS[p.id].score, p.id + ' bank.se 与 SE_RATINGS score 一致')
    assert.equal(bp.seMaxTechnique, SE_RATINGS[p.id].maxTechnique, p.id + ' bank.seMaxTechnique 与 SE_RATINGS 一致')
    assert.equal(SE_RATINGS[p.id].forced, false, p.id + ' 第五弹应纯逻辑')
    assert.ok(SE_RATINGS[p.id].uxScore >= 8.4 && SE_RATINGS[p.id].uxScore <= 9.5, p.id + ' 体验分 8.4–9.5: ' + SE_RATINGS[p.id].uxScore)
    assert.ok(bp.why && bp.why.length >= 40, p.id + ' why 应说明看点')
    assert.ok(bp.why.includes(bp.hookZh), p.id + ' why 应提到看家技巧 ' + bp.hookZh)
    assert.ok(Object.keys(bp.givens).length === bp.givensCount, p.id + ' givensCount 与 givens 一致')
  }
})

// 第二弹 10 个主看家技巧互不相同；第三弹 7 道逻辑题主看家互不相同、7+ 为 3 道；第四弹 10 个主看家互不相同、全纯逻辑
assert.equal(new Set(bank2.puzzles.map((p) => p.hook)).size, 10, '第二弹 10 个 hook 互不相同')
const logical3 = bank3.puzzles.filter((p) => !['Nx73', 'Nx74', 'Nx75'].includes(p.id))
assert.equal(logical3.length, 7, '第三弹 7 道逻辑硬核')
assert.equal(new Set(logical3.map((p) => p.hook)).size, 7, '第三弹 7 道逻辑题 hook 互不相同')
assert.deepEqual(bank3.puzzles.filter((p) => ['Nx73', 'Nx74', 'Nx75'].includes(p.id)).map((p) => p.id), ['Nx73', 'Nx74', 'Nx75'], '第三弹 3 道 7+ 示例')
assert.deepEqual(bank3.puzzles.filter((p) => ['Nx73', 'Nx74', 'Nx75'].includes(p.id)).map((p) => p.se), [8.5, 8.5, 9.9], '7+ 示例 SE = 8.5/8.5/9.9')
// 与第一弹/第二弹 ID 不冲突；第三弹与第二弹 givens 不重复
assert.equal(IDS3.filter((id) => IDS2.includes(id) || ['Nx46', 'Nx47', 'Nx48', 'Nx49', 'Nx50', 'Nx51', 'Nx52', 'Nx53', 'Nx54', 'Nx55'].includes(id)).length, 0, '第三弹不应与第一/二弹 ID 冲突')
const gkey = (p) => Object.keys(p.givens).sort().map((k) => k + '=' + p.givens[k]).join(',')
const solKey = (p) => Array.isArray(p.solutionRows) ? p.solutionRows.join('') : Object.values(p.solution || {}).join('')
assert.equal(new Set([...bank2.puzzles, ...bank3.puzzles].map(gkey)).size, 20, '20 道题面互不相同')
// 第四弹：10 个 hook 互不相同；体验分严格由易到难（6.5→9.2）；两题自动1 零落子冷开局（K=23/24）、一题 K=25；全库最冷 K=23
assert.equal(bank4.puzzles.length, 10, '第四弹 10 道')
assert.equal(new Set(bank4.puzzles.map((p) => p.hook)).size, 10, '第四弹 10 个 hook 互不相同')
const ux4 = bank4.puzzles.map((p) => SE_RATINGS[p.id].uxScore)
assert.deepEqual(ux4, ux4.slice().sort((a, b) => a - b), '第四弹体验分应按 Nx76→Nx85 由易到难: ' + ux4.join(','))
assert.equal(ux4[0], 6.5, '第四弹最易 UX 6.5')
assert.equal(ux4[9], 9.2, '第四弹最硬 UX 9.2')
const cold4 = bank4.puzzles.filter((p) => p.stats.openingAuto1.naked + p.stats.openingAuto1.hidden === 0)
assert.deepEqual(cold4.map((p) => p.id), ['Nx77', 'Nx80'], '第四弹自动1 零落子冷开局 Nx77(K=24)/Nx80(K=23)')
assert.equal(bank4.puzzles.find((p) => p.id === 'Nx80').stats.openingKnown, 23, 'Nx80 K=23（全库最冷）')
assert.equal(bank4.puzzles.find((p) => p.id === 'Nx77').stats.openingKnown, 24, 'Nx77 K=24')
assert.equal(bank4.puzzles.filter((p) => p.stats.openingKnown === 25).length, 1, '一题 K=25（Nx83）')
// 第四弹与前三弹/内置 30 题题面与解均不重复
assert.equal(new Set([...bank2.puzzles, ...bank3.puzzles, ...bank4.puzzles].map(gkey)).size, 30, '30 道硬核题面互不相同')
assert.equal(IDS4.filter((id) => [...IDS2, ...IDS3].includes(id)).length, 0, '第四弹不应与前两弹 ID 冲突')
const fills = bank2.puzzles.map((p) => p.stats.oneFillCount)
assert.ok(Math.min(...fills) >= 3 && Math.max(...fills) <= 20, '第二弹一招格范围异常: ' + fills.join(','))

// 第五弹：10 个主看家互不相同（Y翼 / 双线风筝 / 剑鱼 / 摩天楼 / 第一类唯一矩形 / XY链 / WXYZ翼 / X链 / 强链环 / 带鳍剑鱼）；
// SE 6.8–7.1 / 体验 8.4–9.5 由易到难；K=27–31；共 40 道硬核题面/解互不相同；与 Nx25–Nx85 不重复
assert.equal(bank5.puzzles.length, 10, '第五弹 10 道')
const hooks5 = bank5.puzzles.map((p) => p.hook)
assert.equal(new Set(hooks5).size, 10, '第五弹 10 个 hook 互不相同')
assert.deepEqual(hooks5, ['y-wing', 'two-string-kite', 'swordfish', 'skyscraper', 'unique-rectangle-1', 'xy-chain', 'wxyz-wing', 'x-chain', 'strong-ring', 'finned-swordfish'], '第五弹 10 个主看家顺序')
const se5 = bank5.puzzles.map((p) => SE_RATINGS[p.id].score)
assert.deepEqual(se5, [6.8, 6.8, 6.8, 6.8, 6.8, 6.8, 6.9, 7, 7.1, 7], '第五弹 SE 6.8/6.8/6.8/6.8/6.8/6.8/6.9/7.0/7.1/7.0')
assert.ok(Math.min(...se5) >= 6.8 && Math.max(...se5) === 7.1, '第五弹 SE ≥6.8，最高 7.1（全库纯逻辑最高）')
const ux5 = bank5.puzzles.map((p) => SE_RATINGS[p.id].uxScore)
assert.deepEqual(ux5, [8.4, 8.6, 8.9, 9.2, 9.2, 9.2, 9.4, 9.4, 9.4, 9.5], '第五弹体验分 8.4→9.5 由易到难')
assert.deepEqual(ux5, ux5.slice().sort((a, b) => a - b), '第五弹体验分应非降序')
for (const id of IDS5) assert.equal(SE_RATINGS[id].forced, false, id + ' 第五弹应纯逻辑')
const ks5 = bank5.puzzles.map((p) => p.stats.openingKnown)
assert.deepEqual(ks5, [27, 30, 30, 31, 28, 28, 31, 31, 30, 30], '第五弹 K = 27/30/30/31/28/28/31/31/30/30')
assert.equal(bank5.puzzles.filter((p) => p.givensCount === 23).map((p) => p.id).join(','), 'Nx91', '第五弹 23 给定为 Nx91')
assert.equal(bank5.puzzles.filter((p) => p.givensCount === 25).map((p) => p.id).join(','), 'Nx86,Nx95', '第五弹 25 给定为 Nx86/Nx95')
const hard5 = bank5.puzzles.map((p) => p.stats.hardSteps)
assert.deepEqual(hard5, [10, 8, 11, 11, 10, 11, 10, 11, 15, 13], '第五弹硬步 = 10/8/11/11/10/11/10/11/15/13')
assert.equal(Math.max(...bank5.puzzles.map((p) => p.stats.maxHardRepeat)), 6, 'Nx94 强链环×6 为同类最多')
assert.equal(bank5.puzzles.find((p) => p.id === 'Nx94').stats.hardTechniqueCounts['strong-ring'], 6, 'Nx94 强链环×6')
assert.equal(new Set([...bank2.puzzles, ...bank3.puzzles, ...bank4.puzzles, ...bank5.puzzles].map(gkey)).size, 40, '40 道硬核题面互不相同')
assert.equal(new Set([...bank2.puzzles, ...bank3.puzzles, ...bank4.puzzles, ...bank5.puzzles].map(solKey)).size, 40, '40 道硬核题解互不相同')
assert.equal(IDS5.filter((id) => [...IDS2, ...IDS3, ...IDS4].includes(id)).length, 0, '第五弹不应与前四弹 ID 冲突')

console.log('PASS: puzzles-extra.test — 硬核第二/三/四/五弹 40 道（Nx56–Nx95）结构与 hard2/3/4/5-bank 同步、无答案泄露、给定合法、唯一解、SE/硬步/类数/7+ 示例/第四弹零落子冷开局/第五弹纯逻辑高难（SE 6.8–7.1 / 体验 8.4–9.5 / K 27–31）OK · 网页内置 70 题（30+40）')
