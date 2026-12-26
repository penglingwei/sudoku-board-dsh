// 内置题目守卫：BUILTIN_PUZZLES（web/src/puzzles.js，由 puzzles/classic-bank.json 生成）的结构、
// 不含答案/技巧元数据（防泄露）、给定合法性、唯一解、以及 30 道内置题的构成。
// 由 puzzles/verify-bank.mjs 额外做整库路径复核（唯一解 + 逻辑路径 + reference 同步）。
import assert from 'node:assert/strict'
import { BUILTIN_PUZZLES } from '../src/puzzles.js'

const OLD_10 = ['Nx25', 'Nx26', 'Nx27', 'Nx28', 'Nx29', 'Nx30', 'Nx33', 'Nx34', 'Nx31', 'Nx32']
const QIQU_10 = ['Nx36', 'Nx37', 'Nx38', 'Nx39', 'Nx40', 'Nx41', 'Nx42', 'Nx43', 'Nx44', 'Nx45']
const HARD_10 = ['Nx46', 'Nx47', 'Nx48', 'Nx49', 'Nx50', 'Nx51', 'Nx52', 'Nx53', 'Nx54', 'Nx55']
const ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const COLS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const cellList = []
for (const r of ROWS) for (const c of COLS) cellList.push('r' + r + 'c' + c)
const boxOf = (r, c) => Math.floor((r - 1) / 3) * 3 + Math.floor((c - 1) / 3)
const rc = (k) => { const m = /^r([1-9])c([1-9])$/.exec(k); return m ? [Number(m[1]), Number(m[2])] : null }

function countSolutions(givens, limit = 2) {
  const g = new Array(81).fill(0)
  for (const [k, d] of Object.entries(givens)) {
    const [r, c] = rc(k)
    g[(r - 1) * 9 + (c - 1)] = d
  }
  const rows = new Array(9).fill(0)
  const cols = new Array(9).fill(0)
  const boxes = new Array(9).fill(0)
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const d = g[r * 9 + c]
    if (!d) continue
    const b = boxOf(r + 1, c + 1)
    const bit = 1 << d
    if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) return 0
    rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit
  }
  let count = 0
  function rec() {
    if (count >= limit) return
    let br = -1; let bc = -1; let bo = null; let bn = 10
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
      if (g[r * 9 + c]) continue
      const b = boxOf(r + 1, c + 1)
      const opts = []
      for (let d = 1; d <= 9; d += 1) { const bit = 1 << d; if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d) }
      if (!opts.length) return
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts; if (bn === 1) { r = 9; break } }
    }
    if (br < 0) { count += 1; return }
    const b = boxOf(br + 1, bc + 1)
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

// 1) 构成：原 10 道 + 10 道奇趣 + 10 道硬核，顺序固定（原 10 在前，奇趣 Nx36–Nx45 追加，硬核 Nx46–Nx55 最后）
assert.equal(BUILTIN_PUZZLES.length, 30, '内置题应为 30 道（原 10 + 奇趣 10 + 硬核 10）')
assert.deepEqual(BUILTIN_PUZZLES.map((p) => p.id), [...OLD_10, ...QIQU_10, ...HARD_10], '内置题顺序：原 10 道 + 奇趣 Nx36–Nx45 + 硬核 Nx46–Nx55')
const byLevel = {}
for (const p of BUILTIN_PUZZLES) byLevel[p.level] = (byLevel[p.level] || 0) + 1
assert.deepEqual(byLevel, { 宗师: 3, 地狱: 5, 炼狱: 2, 奇趣: 10, 硬核: 10 }, '级别构成：宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10 / 硬核 10')

// 2) 结构 + 防泄露：只含题面与元信息，不能带答案/技巧路径/focus/tags/grid
const FORBIDDEN = ['solution', 'path', 'focus', 'focusZh', 'tags', 'grid', 'stats', 'attemptsUsed']
for (const p of BUILTIN_PUZZLES) {
  assert.ok(/^Nx\d{2}$/.test(p.id), 'id 形如 NxNN: ' + p.id)
  assert.equal(typeof p.title, 'string', p.id + ' title')
  assert.equal(typeof p.subtitle, 'string', p.id + ' subtitle')
  assert.ok(['宗师', '地狱', '炼狱', '奇趣', '硬核'].includes(p.level), p.id + ' level: ' + p.level)
  assert.ok(p.title.startsWith('经典 9×9 · ' + p.level + '练习 '), p.id + ' title 与 level 对应: ' + p.title)
  assert.ok(p.subtitle.includes(String(p.givensCount) + ' 给定'), p.id + ' subtitle 含给定数')
  for (const k of FORBIDDEN) assert.equal(Object.prototype.hasOwnProperty.call(p, k), false, p.id + ' 不应导出 ' + k + '（防泄露）')
  assert.equal(Object.keys(p).sort().join(','), 'givens,givensCount,id,level,subtitle,title', p.id + ' 只导出白名单字段')
  assert.equal(Object.keys(p.givens).length, p.givensCount, p.id + ' givensCount 与 givens 一致')
  for (const [k, d] of Object.entries(p.givens)) {
    assert.ok(rc(k), p.id + ' 非法格名 ' + k)
    assert.ok(Number.isInteger(d) && d >= 1 && d <= 9, p.id + ' 非法数字 ' + k + '=' + d)
  }
  // 给定无重复：行 / 列 / 宫
  const rows = Array.from({ length: 9 }, () => new Set())
  const cols = Array.from({ length: 9 }, () => new Set())
  const boxes = Array.from({ length: 9 }, () => new Set())
  for (const [k, d] of Object.entries(p.givens)) {
    const [r, c] = rc(k)
    const b = boxOf(r, c)
    assert.ok(!rows[r - 1].has(d), p.id + ' 行重复 ' + k + '=' + d)
    assert.ok(!cols[c - 1].has(d), p.id + ' 列重复 ' + k + '=' + d)
    assert.ok(!boxes[b].has(d), p.id + ' 宫重复 ' + k + '=' + d)
    rows[r - 1].add(d); cols[c - 1].add(d); boxes[b].add(d)
  }
}

// 3) 奇趣题：题名序号 ①–⑩、给定数 22–24（主 23–24，含 1 道 22 给定）、唯一解
const CN = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩']
QIQU_10.forEach((id, i) => {
  const p = BUILTIN_PUZZLES.find((x) => x.id === id)
  assert.equal(p.level, '奇趣', id + ' 级别应为奇趣')
  assert.equal(p.title, '经典 9×9 · 奇趣练习 ' + CN[i], id + ' 题名')
  assert.ok(p.givensCount >= 22 && p.givensCount <= 24, id + ' 给定数应在 22–24: ' + p.givensCount)
  assert.equal(countSolutions(p.givens, 2), 1, id + ' 应有唯一解')
})
// 22 给定（全库最少给定）固定只有 Nx44 一道，其余奇趣 23–24 给定
assert.deepEqual(BUILTIN_PUZZLES.filter((p) => p.level === '奇趣' && p.givensCount === 22).map((p) => p.id), ['Nx44'], '22 给定奇趣题应为 Nx44')
assert.deepEqual(BUILTIN_PUZZLES.filter((p) => p.level === '奇趣' && p.givensCount === 23).map((p) => p.id), ['Nx38', 'Nx43'], '23 给定奇趣题应为 Nx38/Nx43')
// 4) 硬核题：题名序号 ①–⑩、给定数 23–24（Nx47 为 23 给定，其余 24）、唯一解
let hard23 = []
HARD_10.forEach((id, i) => {
  const p = BUILTIN_PUZZLES.find((x) => x.id === id)
  assert.equal(p.level, '硬核', id + ' 级别应为硬核')
  assert.equal(p.title, '经典 9×9 · 硬核练习 ' + CN[i], id + ' 题名')
  assert.ok(p.givensCount >= 23 && p.givensCount <= 24, id + ' 给定数应在 23–24: ' + p.givensCount)
  if (p.givensCount === 23) hard23.push(id)
  assert.equal(countSolutions(p.givens, 2), 1, id + ' 应有唯一解')
})
assert.deepEqual(hard23, ['Nx47'], '23 给定硬核题应为 Nx47（其余 24 给定）')
// 原 10 道也逐题确认唯一解（生成器产物；防止误改/串题）
for (const id of OLD_10) {
  const p = BUILTIN_PUZZLES.find((x) => x.id === id)
  assert.equal(countSolutions(p.givens, 2), 1, id + ' 应有唯一解')
}
assert.equal(cellList.length, 81)

console.log('PASS: puzzles.test — 30 builtin (old10 + 奇趣10 + 硬核10), no answer leak, unique solutions, givens valid')
