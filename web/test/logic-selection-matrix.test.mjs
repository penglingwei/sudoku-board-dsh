// 续二十七（2026-12-29 10:57 用户「好多都是识别出来了，但是没有正确触发删数，完善一下测试框架吧」）：
// 选区 → 命中 → 删数 的矩阵回归。
// 1) 对每张真实盘面（Nx57 两份用户导出 + 环 fixture + Nx25/Nx34/Nx36）跑 findAllTechniques：
//    每个 active 技巧 → 选中它的 patternCells（+ 盘面双色网注释）→ 对应家族工具必须 status=hit，
//    且把该技巧的 eliminations 全部包含在结果里（不允许「识别了却 inert / 删数被丢」）。
// 2) Nx57 第二份用户盘（0600be06，3 组双色网、只选了已填格 r4c8）：数对/鱼/剩余/唯一解必须 miss
//    （不再拿双色网注释凑 inert 说「识别出来了但没删数」）；数链/Wing 仍能从注释命中 active。
// 3) 选强链环 8 格 + 双色网：必须 hit 强链环（删 r1c3:5,r8c1:5），不能退化成 inert X环。
// 4) 带鳍鱼：只选鱼身 7 格（漏鳍格 r4c2）+ 双色网 → 仍 hit 并删 r9c2:9、r5c3:9（续二十六）。
// 5) 注释-only 环（R22 语义）保留：不选格/候选、只靠染色 → inert 强链环。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { BUILTIN_PUZZLES } from '../src/puzzles.js'
import { findAllTechniques } from '../../dsh/plugins/sudoku-board/lib/techniques.mjs'
import { LOGIC_FAMILY_TOOLS, allLogicTools, runLogicTool } from '../../dsh/plugins/sudoku-board/lib/logic-tools.mjs'

const ALL_CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) ALL_CELLS.push('r' + r + 'c' + c)
const PEERS = (() => {
  const out = {}
  for (const cell of ALL_CELLS) {
    const r = +cell[1], c = +cell[3]
    const set = new Set()
    for (let i = 1; i <= 9; i += 1) { set.add('r' + r + 'c' + i); set.add('r' + i + 'c' + c) }
    const br = Math.floor((r - 1) / 3) * 3 + 1, bc = Math.floor((c - 1) / 3) * 3 + 1
    for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) set.add('r' + (br + i) + 'c' + (bc + j))
    set.delete(cell)
    out[cell] = [...set]
  }
  return out
})()
const PUZZLE = new Map(BUILTIN_PUZZLES.map((p) => [p.id, p]))
function fullState(id) {
  const puzzle = PUZZLE.get(id)
  assert.ok(puzzle, 'unknown built-in puzzle ' + id)
  const values = Object.assign({}, puzzle.givens)
  const candidates = {}
  for (const cell of ALL_CELLS) {
    if (values[cell]) continue
    const used = new Set()
    for (const q of PEERS[cell]) if (values[q]) used.add(values[q])
    candidates[cell] = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d))
  }
  return { variant: 'classic', values, candidates }
}
const load = (name) => JSON.parse(fs.readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8'))
const key = (e) => e.cell + ':' + e.digit
const sortedKeys = (arr) => (arr || []).map(key).sort()

// 技巧 → 家族（按 6 个按钮：数对/数链/翼/鱼/剩余/唯一解）
const TECH_TO_FAMILY = new Map()
for (const fam of LOGIC_FAMILY_TOOLS) {
  for (const mid of fam.members) {
    const tool = allLogicTools().find((t) => t.id === mid)
    if (!tool) continue
    for (const id of tool.techniques || []) if (!TECH_TO_FAMILY.has(id)) TECH_TO_FAMILY.set(id, fam.id)
  }
}

// Nx57 两份用户盘的双色网节点（由真实页面 DOM 抓取；r27-nx57-bug2 为 3 组网 36 个节点，r26 为 2 组网 33 个节点）
const BUG1_NETS = ['r1c3:5', 'r1c3:7', 'r1c9:7', 'r2c1:5', 'r2c1:8', 'r2c4:1', 'r2c4:9', 'r2c7:1', 'r2c7:5', 'r2c8:8', 'r2c8:9', 'r3c1:7', 'r3c1:8', 'r3c4:1', 'r3c8:8', 'r3c8:9', 'r3c9:1', 'r7c1:6', 'r7c1:7', 'r7c3:4', 'r7c5:4', 'r7c5:6', 'r7c6:8', 'r7c9:1', 'r7c9:8', 'r8c1:5', 'r8c1:6', 'r8c3:4', 'r8c5:4', 'r8c5:6', 'r8c7:5', 'r9c9:5', 'r9c9:8']
const BUG2_NETS = ['r2c1:5', 'r2c1:8', 'r2c4:1', 'r2c4:9', 'r2c7:1', 'r2c7:5', 'r2c8:8', 'r2c8:9', 'r3c1:3', 'r3c1:8', 'r3c2:3', 'r3c2:5', 'r3c4:1', 'r3c5:2', 'r3c6:2', 'r3c8:8', 'r3c8:9', 'r3c9:1', 'r5c3:3', 'r5c3:5', 'r5c5:2', 'r5c5:5', 'r5c6:2', 'r5c6:3', 'r6c1:3', 'r6c1:5', 'r6c6:3', 'r7c6:8', 'r7c9:1', 'r7c9:8', 'r8c7:5', 'r9c2:3', 'r9c2:5', 'r9c3:3', 'r9c9:5', 'r9c9:8']
const cellsOf = (keys) => [...new Set(keys.map((k) => k.split(':')[0]))].sort()
const opts = (selection, nets) => ({
  selection, selectedCandidates: [],
  annotationCandidates: nets || [], annotationCells: cellsOf(nets || []),
  strictSelection: true, includeInert: true, autoCandidates: 'none',
})

const bug1 = load('r26-nx57-finned.json')
const bug2 = load('r27-nx57-bug2.json')
const ring = load('r22-nx55-ring.json')
const states = [
  { name: 'Nx57-bug1-finned', st: bug1, nets: BUG1_NETS },
  { name: 'Nx57-bug2', st: bug2, nets: BUG2_NETS },
  { name: 'R22-ring', st: ring, nets: [] },
  { name: 'Nx25', st: fullState('Nx25'), nets: [] },
  { name: 'Nx34', st: fullState('Nx34'), nets: [] },
  { name: 'Nx36', st: fullState('Nx36'), nets: [] },
]

let matrixCount = 0
let matrixHits = 0
for (const { name, st, nets } of states) {
  const all = findAllTechniques(st, { autoCandidates: 'none' })
  for (const t of all.techniques) {
    const fam = TECH_TO_FAMILY.get(t.id)
    const pat = t.patternCells || []
    const exp = sortedKeys(t.eliminations)
    if (!fam || !pat.length || !exp.length) continue
    matrixCount += 1
    const r = runLogicTool(st, fam, opts(pat, nets))
    const got = sortedKeys(r.eliminations)
    assert.equal(r.status, 'hit', `${name}: select ${t.id} (${pat.join(',')}) → ${fam} must hit, got ${r.status} ${JSON.stringify(r.matchedNames)} (elims ${JSON.stringify(got)})`)
    assert.ok(got.length > 0, `${name}: ${t.id} must delete candidates`)
    for (const k of exp) assert.ok(got.includes(k), `${name}: ${t.id} expected elimination ${k} missing from ${JSON.stringify(got)} (names ${JSON.stringify(r.matchedNames)})`)
    matrixHits += 1
  }
}
assert.ok(matrixHits >= 15, 'matrix should cover many active techniques, got ' + matrixHits)

// ---- bug2 用户导出状态：只选了已填格 r4c8（+ 3 组双色网）→ 不再靠注释凑 inert ----
{
  const r4 = opts(['r4c8'], BUG2_NETS)
  for (const fam of ['subsets', 'fish', 'remainders', 'unique']) {
    const r = runLogicTool(bug2, fam, r4)
    assert.equal(r.status, 'miss', `r4c8 + nets → ${fam} must be miss (not inert from nets), got ${r.status} ${JSON.stringify(r.matchedNames)}`)
    assert.deepEqual(r.eliminations, [])
    assert.equal(r.matched, false)
  }
  const ch = runLogicTool(bug2, 'chains', r4)
  assert.equal(ch.status, 'hit', 'r4c8 + nets → chains still finds the active ring through the nets')
  assert.deepEqual(ch.matchedNames, ['强链环'])
  assert.deepEqual(sortedKeys(ch.eliminations), ['r1c3:5', 'r8c1:5'])
  const wg = runLogicTool(bug2, 'wings', r4)
  assert.equal(wg.status, 'hit', 'r4c8 + nets → wings finds W-Wing through the nets')
  assert.deepEqual(wg.matchedNames, ['W-Wing'])
  assert.deepEqual(sortedKeys(wg.eliminations), ['r1c3:5', 'r8c1:5'])
}

// ---- bug2 选强链环 8 格 + 双色网：必须 hit 强链环（不能 inert X环 / 不能丢删数）----
{
  const sr = ['r3c1', 'r3c2', 'r5c3', 'r5c6', 'r6c1', 'r6c6', 'r9c2', 'r9c3']
  const r = runLogicTool(bug2, 'chains', opts(sr, BUG2_NETS))
  assert.equal(r.status, 'hit', 'strong-ring cells + nets must hit, got ' + r.status + ' ' + JSON.stringify(r.matchedNames))
  assert.ok(r.matchedNames.includes('强链环'), 'strong-ring must be reported: ' + r.matchedNames.join(','))
  assert.deepEqual(sortedKeys(r.eliminations), ['r1c3:5', 'r8c1:5'])
  // 显式选强链环格、不加注释也一样命中
  const rNoAnn = runLogicTool(bug2, 'chains', { selection: sr, selectedCandidates: [], strictSelection: true, includeInert: true, autoCandidates: 'none' })
  assert.equal(rNoAnn.status, 'hit')
  assert.ok(rNoAnn.matchedNames.includes('强链环'))
}

// ---- 续二十七 AIC 异数链：选 r3c2:5 + r3c6:2（两端不同数字）→ 异数链（AIC），删 r3c6:5；不再误报 inert X环 ----
{
  const aicOpts = {
    selection: ['r3c2', 'r3c6'], selectedCandidates: ['r3c2:5', 'r3c6:2'],
    annotationCandidates: BUG2_NETS, annotationCells: cellsOf(BUG2_NETS), strictSelection: true, includeInert: true, autoCandidates: 'none',
  }
  const r = runLogicTool(bug2, 'chains', aicOpts)
  assert.equal(r.status, 'hit', 'r3c2:5 + r3c6:2 must hit 异数链, got ' + r.status + ' ' + JSON.stringify(r.matchedNames))
  assert.deepEqual(r.matchedNames, ['异数链'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r3c6:5'])
  assert.ok(r.patternCells.includes('r3c2') && r.patternCells.includes('r3c6'), 'AIC pattern covers both endpoints')
  assert.ok(/异数链（AIC）/.test(r.explanation || ''), 'explanation names AIC: ' + r.explanation)
  // 不靠双色网注释（只选两个候选端点）同样命中 异数链
  const rNoAnn = runLogicTool(bug2, 'chains', { selection: ['r3c2', 'r3c6'], selectedCandidates: ['r3c2:5', 'r3c6:2'], strictSelection: true, includeInert: true, autoCandidates: 'none' })
  assert.equal(rNoAnn.status, 'hit')
  assert.deepEqual(rNoAnn.matchedNames, ['异数链'])
  assert.deepEqual(sortedKeys(rNoAnn.eliminations), ['r3c6:5'])
  // 11:41 用户：不整盘扫 AIC——按所选节点（常带双色/链）作为条件搜索；选两格 r3c2 + r3c6（不点候选）
  // + 3 组双色网 → 从所选格里的双色/链候选推端点（r3c2:5 / r3c6:2）→ 同样命中异数链删 r3c6:5。
  const rCells = runLogicTool(bug2, 'chains', {
    selection: ['r3c2', 'r3c6'], selectedCandidates: [],
    annotationCandidates: BUG2_NETS, annotationCells: cellsOf(BUG2_NETS), strictSelection: true, includeInert: true, autoCandidates: 'none',
  })
  assert.equal(rCells.status, 'hit', 'cells r3c2+r3c6 + nets → AIC via annotation endpoints, got ' + rCells.status + ' ' + JSON.stringify(rCells.matchedNames))
  assert.deepEqual(rCells.matchedNames, ['异数链'])
  assert.deepEqual(sortedKeys(rCells.eliminations), ['r3c6:5'])
  // 没有双色/链注释时，选两格不会凭空搜整盘 AIC（仍按原选区规则：无匹配 → miss）
  const rCellsNoAnn = runLogicTool(bug2, 'chains', { selection: ['r3c2', 'r3c6'], selectedCandidates: [], strictSelection: true, includeInert: true, autoCandidates: 'none' })
  assert.equal(rCellsNoAnn.status, 'miss', 'cells r3c2+r3c6 without annotations → miss (no whole-board AIC search), got ' + rCellsNoAnn.status + ' ' + JSON.stringify(rCellsNoAnn.matchedNames))
  // r3c6:5 确实不是解（Nx57 解 r3c6=2）——删数合法
  // 同数字候选（X链/摩天楼）不触发 AIC：仍按原 X链/摩天楼 命中
  const same = runLogicTool(bug2, 'chains', { selection: ['r2c1', 'r6c1'], selectedCandidates: ['r2c1:5', 'r6c1:5'], strictSelection: true, includeInert: true, autoCandidates: 'none' })
  assert.equal(same.status, 'hit')
  assert.ok(same.matchedNames.every((n) => n !== '异数链'), 'same-digit endpoints must not be reported as 异数链: ' + same.matchedNames.join(','))
}

// ---- bug2 候选点选：点 X链 上 8 个候选数（数字 5）→ 数链 hit X链 并删 3 个 ----
{
  const keys = ['r2c1:5', 'r2c7:5', 'r3c2:5', 'r8c7:5', 'r9c2:5', 'r9c9:5', 'r5c3:5', 'r6c1:5']
  const r = runLogicTool(bug2, 'chains', { selection: ['r2c1', 'r2c7', 'r3c2', 'r8c7', 'r9c2', 'r9c9', 'r5c3', 'r6c1'], selectedCandidates: keys, annotationCandidates: BUG2_NETS, annotationCells: cellsOf(BUG2_NETS), strictSelection: true, includeInert: true, autoCandidates: 'none' })
  assert.equal(r.status, 'hit', 'candidate-click X链 selection must hit, got ' + r.status + ' ' + JSON.stringify(r.matchedNames))
  assert.ok(r.matchedNames.includes('X链'), 'X链 must be reported: ' + r.matchedNames.join(','))
  for (const k of ['r1c3:5', 'r3c1:5', 'r9c3:5']) assert.ok(sortedKeys(r.eliminations).includes(k), 'X链 elim missing ' + k)
}

// ---- bug1 带鳍鱼：只选鱼身 7 格（漏鳍格 r4c2）+ 双色网 → 仍 hit 删 r9c2:9、r5c3:9 ----
{
  const body = ['r4c6', 'r7c3', 'r7c6', 'r7c7', 'r8c3', 'r8c6', 'r8c7']
  const r = runLogicTool(bug1, 'fish', opts(body, BUG1_NETS))
  assert.equal(r.status, 'hit', 'finned fish body 7 cells + nets must hit, got ' + r.status + ' ' + JSON.stringify(r.matchedNames))
  assert.ok(r.matchedNames.some((n) => /带鳍/.test(n)), 'finned name expected: ' + r.matchedNames.join(','))
  for (const k of ['r9c2:9', 'r5c3:9']) assert.ok(sortedKeys(r.eliminations).includes(k), 'finned elim missing ' + k + ' in ' + JSON.stringify(sortedKeys(r.eliminations)))
  // 完整 8 个鱼格同样命中
  const r8 = runLogicTool(bug1, 'fish', opts(['r4c2', ...body], BUG1_NETS))
  assert.equal(r8.status, 'hit')
  assert.ok(sortedKeys(r8.eliminations).includes('r5c3:9') && sortedKeys(r8.eliminations).includes('r9c2:9'))
  // 只选 2 格 → 不命中、无删数
  const r2 = runLogicTool(bug1, 'fish', opts(['r7c3', 'r8c3'], BUG1_NETS))
  assert.notEqual(r2.status, 'hit')
  assert.deepEqual(r2.eliminations, [])
}

// ---- R22 语义保留：不选格/候选、只靠染色 → inert 强链环 ----
{
  const annKeys = ['r2c4:6', 'r2c4:9', 'r2c6:6', 'r2c6:9', 'r4c1:3', 'r4c4:3', 'r4c4:9', 'r5c2:3', 'r5c2:4', 'r5c5:1', 'r5c5:4', 'r5c6:3', 'r5c6:9', 'r5c7:1', 'r5c7:9', 'r7c6:6', 'r8c4:3']
  const annCells = cellsOf(annKeys)
  const r = runLogicTool(ring, 'chains', { selection: [], selectedCandidates: [], annotationCandidates: annKeys, annotationCells: annCells, strictSelection: true, includeInert: true, autoCandidates: 'none' })
  assert.equal(r.status, 'inert', 'coloring-only ring must stay inert (R22)')
  assert.deepEqual(r.matchedNames, ['强链环'])
}

console.log(`web logic-selection matrix: ${matrixHits}/${matrixCount} active technique selections across 6 boards → hit with all eliminations; bug2 r4c8+nets no inert; strong-ring/ 异数链 AIC (r3c2:5+r3c6:2→r3c6:5)/ fished/ X链 candidate-click/ R22 annotation-only regressions ok`)
