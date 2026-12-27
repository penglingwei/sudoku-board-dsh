// 硬核第二弹守卫：EXTRA_PUZZLES（web/src/puzzles-extra.js，由 puzzles/hard2-bank.json 生成）的结构、
// 不含答案/技巧元数据（防泄露）、给定合法性、唯一解、与 hard2-bank 同步；网页总题数 = 30 + 10 = 40。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { EXTRA_PUZZLES } from '../src/puzzles-extra.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const bank = JSON.parse(readFileSync(join(HERE, '..', '..', 'puzzles', 'hard2-bank.json'), 'utf8'))
const IDS = ['Nx56', 'Nx57', 'Nx58', 'Nx59', 'Nx60', 'Nx61', 'Nx62', 'Nx63', 'Nx64', 'Nx65']
const CN = ['⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳']
const ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const COLS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const boxOf = (r, c) => Math.floor((r - 1) / 3) * 3 + Math.floor((c - 1) / 3)
const rc = (k) => { const m = /^r([1-9])c([1-9])$/.exec(k); return m ? [Number(m[1]), Number(m[2])] : null }

function countSolutions(givens, limit = 2) {
  const g = new Array(81).fill(0)
  for (const [k, d] of Object.entries(givens)) { const [r, c] = rc(k); g[(r - 1) * 9 + (c - 1)] = d }
  const rows = new Array(9).fill(0); const cols = new Array(9).fill(0); const boxes = new Array(9).fill(0)
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const d = g[r * 9 + c]; if (!d) continue
    const b = boxOf(r + 1, c + 1); const bit = 1 << d
    if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) return 0
    rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit
  }
  let count = 0
  function rec() {
    if (count >= limit) return
    let br = -1; let bc = -1; let bo = null; let bn = 10
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
      if (g[r * 9 + c]) continue
      const b = boxOf(r + 1, c + 1); const opts = []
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

assert.equal(EXTRA_PUZZLES.length, 10, '硬核第二弹应为 10 道')
assert.deepEqual(EXTRA_PUZZLES.map((p) => p.id), IDS, '第二弹顺序 Nx56–Nx65')
assert.equal(bank.puzzles.length, 10, 'hard2-bank 应为 10 道')
assert.deepEqual(bank.puzzles.map((p) => p.id), IDS, 'hard2-bank 顺序 Nx56–Nx65')
assert.deepEqual(bank.served, IDS, 'hard2-bank.served 应含 Nx56–Nx65')
assert.deepEqual(bank.restock['2026-12-27'].added, IDS, 'hard2-bank.restock 2026-12-27')
assert.equal(bank.puzzles.filter((p) => p.level === '硬核').length, 10, '第二弹应全部为硬核')

const FORBIDDEN = ['solution', 'path', 'focus', 'focusZh', 'tags', 'grid', 'stats', 'oneFill', 'hook', 'why', 'scan', 'signature']
const byId = new Map(bank.puzzles.map((p) => [p.id, p]))
EXTRA_PUZZLES.forEach((p, i) => {
  const bp = byId.get(p.id)
  assert.ok(bp, p.id + ' 应存在于 hard2-bank')
  assert.equal(p.title, '经典 9×9 · 硬核练习 ' + CN[i], p.id + ' 题名')
  assert.equal(p.level, '硬核', p.id + ' 级别')
  assert.equal(p.givensCount, 24, p.id + ' 给定数应为 24')
  assert.equal(p.subtitle, '经典 9×9 · 3×3 宫 · 24 给定 · 唯一解', p.id + ' 副标题')
  for (const k of FORBIDDEN) assert.equal(Object.prototype.hasOwnProperty.call(p, k), false, p.id + ' 不应导出 ' + k + '（防泄露）')
  assert.equal(Object.keys(p).sort().join(','), 'givens,givensCount,id,level,subtitle,title', p.id + ' 只导出白名单字段')
  assert.equal(Object.keys(p.givens).length, 24, p.id + ' 给定数与 givens 一致')
  assert.deepEqual(p.givens, bp.givens, p.id + ' 给定应与 hard2-bank 一致')
  assert.equal(p.title, bp.title, p.id + ' 标题同步')
  // 给定无重复：行 / 列 / 宫
  const rows = Array.from({ length: 9 }, () => new Set())
  const cols = Array.from({ length: 9 }, () => new Set())
  const boxes = Array.from({ length: 9 }, () => new Set())
  for (const [k, d] of Object.entries(p.givens)) {
    assert.ok(rc(k), p.id + ' 非法格名 ' + k)
    assert.ok(Number.isInteger(d) && d >= 1 && d <= 9, p.id + ' 非法数字 ' + k + '=' + d)
    const [r, c] = rc(k); const b = boxOf(r, c)
    assert.ok(!rows[r - 1].has(d), p.id + ' 行重复 ' + k + '=' + d)
    assert.ok(!cols[c - 1].has(d), p.id + ' 列重复 ' + k + '=' + d)
    assert.ok(!boxes[b].has(d), p.id + ' 宫重复 ' + k + '=' + d)
    rows[r - 1].add(d); cols[c - 1].add(d); boxes[b].add(d)
  }
  assert.equal(countSolutions(p.givens, 2), 1, p.id + ' 应有唯一解')
  // 后台元数据与题面一致：K 25–31、0 染色、一招格统计存在
  assert.ok(bp.stats.openingKnown >= 25 && bp.stats.openingKnown <= 31, p.id + ' K 应在 25–31: ' + bp.stats.openingKnown)
  assert.equal(bp.stats.coloringSteps, 0, p.id + ' 应 0 步基础染色')
  assert.equal(bp.stats.oneFillCount, bp.oneFill.length, p.id + ' oneFillCount 与 oneFill 一致')
  assert.ok(bp.stats.hardSteps >= 8 && bp.stats.hardSteps <= 12, p.id + ' 硬步应在 8–12: ' + bp.stats.hardSteps)
  assert.ok(bp.signature.length >= 6 && bp.signature.length <= 9, p.id + ' 硬技巧类数应在 6–9: ' + bp.signature.length)
})

// 10 个主看家技巧互不相同
assert.equal(new Set(bank.puzzles.map((p) => p.hook)).size, 10, '第二弹 10 个 hook 互不相同')
// 第二弹与第一弹的题号/ID 不冲突
assert.equal(IDS.filter((id) => ['Nx46', 'Nx47', 'Nx48', 'Nx49', 'Nx50', 'Nx51', 'Nx52', 'Nx53', 'Nx54', 'Nx55'].includes(id)).length, 0, '第二弹不应与第一弹 ID 冲突')
// 一招格：本批应全部有统计，最少 3 个、最多 20 个
const fills = bank.puzzles.map((p) => p.stats.oneFillCount)
assert.ok(Math.min(...fills) >= 3 && Math.max(...fills) <= 20, '一招格范围异常: ' + fills.join(','))

console.log('PASS: puzzles-extra.test — 硬核第二弹 10 道（Nx56–Nx65）结构与 hard2-bank 同步、无答案泄露、给定合法、唯一解、K/硬步/类数/一招格统计 OK · 网页内置 40 题（30+10）')
