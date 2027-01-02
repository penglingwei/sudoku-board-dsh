// 简化聚合逻辑工具（lib/logic-tools.mjs）单测：2026-12-28 凌晨（续十二）。
// 覆盖：9 组 18 个工具的调色板结构/覆盖全部 32 个已实现技巧；聚合语义（单数链 / 数对 / 带鳍鱼 /
// 唯一矩形）；selection-authoritative（未在所选 / 整盘）；inert（成立但无可删/可填）；实际盘面校验。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { BUILTIN_PUZZLES } from '../src/puzzles.js'
import { EXTRA_PUZZLES } from '../src/puzzles-extra.js'
import { TECHNIQUES } from '../../dsh/plugins/sudoku-board/lib/techniques-catalog.mjs'
import { findAllTechniques } from '../../dsh/plugins/sudoku-board/lib/techniques.mjs'
import { nextStepHint } from '../src/next-hint.js'
import {
  LOGIC_TOOL_GROUPS, LOGIC_FAMILY_TOOLS, allLogicTools, getLogicTool, getLogicFamily, isLogicFamily, logicToolTechniqueIds, logicToolHeadline, TECH_SHORT, runLogicTool,
} from '../../dsh/plugins/sudoku-board/lib/logic-tools.mjs'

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
const PUZZLE = new Map([...BUILTIN_PUZZLES, ...EXTRA_PUZZLES].map((p) => [p.id, p]))
/** Full legal candidate marks from the givens (what /test/ loads). */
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
const keysOf = (elims) => elims.map((e) => e.cell + ':' + e.digit)
const placesOf = (places) => places.map((p) => p.cell + '=' + p.digit)
const sortedKeys = (elims) => keysOf(elims).slice().sort()
const setEq = (a, b) => JSON.stringify(a.slice().sort()) === JSON.stringify(b.slice().sort())

/* ---------------------------------------------------------------- palette structure */

assert.equal(LOGIC_TOOL_GROUPS.length, 10, '10 groups')
assert.deepEqual(LOGIC_TOOL_GROUPS.map((g) => g.id), ['singles', 'subsets', 'intersections', 'fish', 'finned-fish', 'wings', 'chains', 'coloring', 'remainders', 'uniqueness'])
assert.deepEqual(LOGIC_TOOL_GROUPS.map((g) => g.label), ['单数', '数对', '区块', '鱼', '带鳍鱼', '翼', '链', '染色', '剩余', '唯一性'])
const tools = allLogicTools()
assert.equal(tools.length, 24, '24 tools')
assert.equal(new Set(tools.map((t) => t.id)).size, 24, 'tool ids unique')
assert.equal(tools.filter((t) => t.aggregate).length, 6, '6 aggregate tools')
assert.equal(tools.filter((t) => !t.aggregate).length, 18, '18 single-technique tools')
for (const tool of tools) {
  assert.ok(tool.label && tool.sub && tool.hint, tool.id + ' has label/sub/hint')
  assert.ok(Array.isArray(tool.techniques) && tool.techniques.length >= 1, tool.id + ' lists techniques')
  if (tool.aggregate) assert.ok(tool.techniques.length > 1 || tool.id === 'unique-rectangle', tool.id + ' aggregate merges >1 detector')
  for (const techId of tool.techniques) {
    const entry = TECHNIQUES.find((t) => t.id === techId)
    assert.ok(entry, tool.id + ' -> unknown technique ' + techId)
    assert.notEqual(entry.supported, false, tool.id + ' -> unsupported technique ' + techId)
  }
  assert.ok(getLogicTool(tool.id) === tool || getLogicTool(tool.id).techniques.join() === tool.techniques.join(), 'getLogicTool resolves ' + tool.id)
}
assert.equal(getLogicTool('nope'), undefined)

// User's simplification requirements (2026-12-28 01:41-01:45):
// - 起重机/摩天楼/双线风筝 are single-digit chains → ONE 单数链 button (X链 merged in as well).
assert.deepEqual(getLogicTool('single-chain').techniques, ['x-chain', 'skyscraper', 'two-string-kite', 'crane'])
assert.equal(getLogicTool('single-chain').label, '单数链')
assert.equal(getLogicTool('single-chain').aggregate, true)
// - 数对: no 显性/隐性 button names — 数对 / 三数对 / 四数对, the tool decides hidden vs naked.
assert.deepEqual(getLogicTool('pair').techniques, ['naked-pair', 'hidden-pair'])
assert.deepEqual(getLogicTool('triple').techniques, ['naked-triple', 'hidden-triple'])
assert.deepEqual(getLogicTool('quad').techniques, ['naked-quad', 'hidden-quad'])
for (const id of ['pair', 'triple', 'quad']) {
  assert.ok(!/显性|隐性/.test(getLogicTool(id).label), id + ' label must not say 显性/隐性')
}
// - 带鳍鱼 / 唯一矩形 aggregated.
assert.deepEqual(getLogicTool('finned').techniques, ['finned-x-wing', 'finned-swordfish', 'finned-jellyfish'])
assert.deepEqual(getLogicTool('unique-rectangle').techniques, ['unique-rectangle'])

// Coverage: the 18 tools cover ALL 32 implemented sudoku.coach techniques.
// 26 explicit technique ids + 6 derived-aliases:
//   hidden-single covers hidden-single-box / hidden-single-line / last-digit;
//   hidden-pair+hidden-triple+hidden-quad cover hidden-groups;
//   generic unique-rectangle covers unique-rectangle-1 / unique-rectangle-2.
const explicit = logicToolTechniqueIds()
assert.equal(explicit.length, 32, '32 explicit detector ids')
const derived = {
  'hidden-single': ['hidden-single-box', 'hidden-single-line', 'last-digit'],
  'hidden-pair': ['hidden-groups'],
  'unique-rectangle': ['unique-rectangle-1', 'unique-rectangle-2'],
}
const covered = new Set(explicit)
for (const [base, extra] of Object.entries(derived)) {
  if (covered.has(base)) for (const id of extra) covered.add(id)
}
const supportedIds = TECHNIQUES.filter((t) => t.supported !== false).map((t) => t.id)
assert.equal(supportedIds.length, 38, '38 supported catalog techniques')
assert.deepEqual([...covered].sort(), supportedIds.slice().sort(), '24 tools cover all 38 supported techniques')
for (const id of explicit) assert.ok(supportedIds.includes(id), 'explicit id is a supported technique: ' + id)

/* ---------------------------------------------------------------- 三剑鱼 / selection-authoritative */

{
  const st = fullState('Nx36')
  const sel = ['r1c1', 'r1c2', 'r1c5', 'r2c2', 'r2c5', 'r9c1', 'r9c2']
  const r = runLogicTool(st, 'swordfish', { selection: sel })
  assert.equal(r.status, 'hit')
  assert.equal(r.aggregate, false)
  assert.equal(r.toolId, 'swordfish')
  assert.deepEqual(r.matchedIds, ['swordfish'])
  assert.deepEqual(r.matchedNames, ['三剑鱼'])
  assert.equal(r.headline, undefined) // headline comes from logicToolHeadline()
  assert.equal(logicToolHeadline(r), '三剑鱼')
  assert.deepEqual(keysOf(r.eliminations), ['r9c4:4'])
  assert.deepEqual(placesOf(r.placements), [])
  assert.deepEqual(r.patternCells, sel)
  assert.equal(r.techniqueMatches.length, 1)
  assert.equal(r.techniqueMatches[0].techniqueId, 'swordfish')
  assert.equal(r.techniqueMatches[0].names[0], '三剑鱼')
  assert.ok(/剑鱼/.test(r.techniqueMatches[0].explanation))
  assert.equal(r.inert, false)
  assert.equal(r.wholeBoard, false)
}
{
  // Wrong selection → 未在所选 (selection authoritatively rejects the elsewhere pattern).
  const st = fullState('Nx36')
  const r = runLogicTool(st, 'swordfish', { selection: ['r5c5'] })
  assert.equal(r.status, 'elsewhere')
  assert.equal(r.matched, false)
  assert.deepEqual(r.eliminations, [])
  assert.deepEqual(r.matchedIds, [])
  assert.equal(r.foundElsewhere.length, 1)
  assert.equal(r.foundElsewhere[0].techniqueId, 'swordfish')
  assert.deepEqual(r.foundElsewhere[0].eliminations, [{ cell: 'r9c4', digit: 4 }])
  assert.deepEqual(r.foundElsewhere[0].patternCells, ['r1c1', 'r1c2', 'r1c5', 'r2c2', 'r2c5', 'r9c1', 'r9c2'])
  assert.equal(logicToolHeadline(r), '三剑鱼')
}
{
  // No selection → whole-board lookup.
  const st = fullState('Nx36')
  const r = runLogicTool(st, 'swordfish', {})
  assert.equal(r.status, 'hit')
  assert.equal(r.wholeBoard, true)
  assert.deepEqual(keysOf(r.eliminations), ['r9c4:4'])
}

/* ---------------------------------------------------------------- 单数链: X链/摩天楼/双线风筝/起重机 one button */

{
  // Nx25 preset (X链 / 摩天楼): selected 4 candidates of digit 9 → both detectors hit, union = 2 elims.
  const st = fullState('Nx25')
  const sel = ['r3c1', 'r3c2', 'r6c2', 'r6c3']
  const r = runLogicTool(st, 'single-chain', { selection: sel })
  assert.equal(r.status, 'hit')
  assert.equal(r.aggregate, true)
  assert.deepEqual(r.matchedIds, ['x-chain', 'skyscraper'])
  assert.deepEqual(r.matchedNames, ['X链', '摩天楼'])
  assert.equal(logicToolHeadline(r), '单数链 → X链、摩天楼')
  assert.deepEqual(keysOf(r.eliminations), ['r1c3:9', 'r4c1:9'], 'union dedupes the shared eliminations')
  assert.deepEqual(r.patternCells, ['r3c1', 'r3c2', 'r6c2', 'r6c3'])
  assert.equal(r.techniqueMatches.length, 2)
  assert.ok(r.explanation.includes('X链') || r.explanation.includes('三链'))
  assert.ok(r.explanation.includes('摩天楼'))
}
{
  // Nx34 whole-board: all four single-digit chain techniques hit; union = X链's 5 elims (others are subsets).
  const st = fullState('Nx34')
  const r = runLogicTool(st, 'single-chain', {})
  assert.equal(r.status, 'hit')
  assert.equal(r.wholeBoard, true)
  assert.deepEqual(r.matchedIds, ['x-chain', 'skyscraper', 'two-string-kite', 'crane'])
  assert.deepEqual(r.matchedNames, ['X链', '摩天楼', '双线风筝', '起重机'])
  assert.equal(logicToolHeadline(r), '单数链 → X链、摩天楼、双线风筝、起重机')
  assert.deepEqual(sortedKeys(r.eliminations), ['r4c6:4', 'r5c2:5', 'r5c6:4', 'r6c6:4', 'r8c2:3'])
}
{
  // Nx36 whole-board: X链 + 起重机 hit; union = r3c7:2, r4c1:2.
  const st = fullState('Nx36')
  const r = runLogicTool(st, 'single-chain', {})
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedIds, ['x-chain', 'crane'])
  assert.deepEqual(r.matchedNames, ['X链', '起重机'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r3c7:2', 'r4c1:2'])
  assert.equal(logicToolHeadline(r), '单数链 → X链、起重机')
}

/* ---------------------------------------------------------------- 数对 / 三数对 / 四数对: hidden+naked auto */

{
  // Nx34 whole-board: BOTH naked pair and hidden pair exist → both hit, names listed, elims unioned.
  const st = fullState('Nx34')
  const r = runLogicTool(st, 'pair', {})
  assert.equal(r.status, 'hit')
  assert.equal(r.aggregate, true)
  assert.deepEqual(r.matchedIds, ['naked-pair', 'hidden-pair'])
  assert.deepEqual(r.matchedNames, ['显性数对', '隐性数对'])
  assert.equal(logicToolHeadline(r), '数对 → 显性数对、隐性数对')
  const expected = ['r2c2:9', 'r2c7:1', 'r2c7:9', 'r2c9:1', 'r2c9:9', 'r1c2:6', 'r1c2:8', 'r1c2:9', 'r3c2:6', 'r3c2:8', 'r3c2:9']
  assert.deepEqual(keysOf(r.eliminations), expected, 'naked pair elims first, then hidden pair elims (deduped, order preserved)')
  assert.deepEqual(r.patternCells, ['r2c1', 'r2c5', 'r1c2', 'r3c2'])
  assert.equal(r.techniqueMatches.length, 2)
}
{
  // Nx36 whole-board: only hidden pair exists → the tool automatically reports/uses 隐性数对.
  const st = fullState('Nx36')
  const r = runLogicTool(st, 'pair', {})
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedIds, ['hidden-pair'])
  assert.deepEqual(r.matchedNames, ['隐性数对'])
  assert.equal(logicToolHeadline(r), '数对 → 隐性数对')
  assert.ok(sortedKeys(r.eliminations).includes('r3c8:7'))
  assert.ok(sortedKeys(r.eliminations).includes('r9c8:6'))
}
{
  // 三数对: Nx36 has both naked triple and hidden triple.
  const st = fullState('Nx36')
  const r = runLogicTool(st, 'triple', {})
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedIds, ['naked-triple', 'hidden-triple'])
  assert.deepEqual(r.matchedNames, ['显性三数组', '隐性三数组'])
  assert.equal(logicToolHeadline(r), '三数对 → 显性三数组、隐性三数组')
  assert.ok(sortedKeys(r.eliminations).includes('r5c7:7'))
  assert.ok(sortedKeys(r.eliminations).includes('r2c6:3'))
}
{
  // 四数对: Nx36 has both naked quad and hidden quad.
  const st = fullState('Nx36')
  const r = runLogicTool(st, 'quad', {})
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedIds, ['naked-quad', 'hidden-quad'])
  assert.deepEqual(r.matchedNames, ['显性四数组', '隐性四数组'])
  assert.equal(logicToolHeadline(r), '四数对 → 显性四数组、隐性四数组')
  assert.ok(sortedKeys(r.eliminations).includes('r4c2:7'))
  assert.ok(sortedKeys(r.eliminations).includes('r2c7:2'))
}

/* ---------------------------------------------------------------- 带鳍鱼 / 唯一矩形 aggregation */

{
  // 带鳍鱼: Nx36 whole-board → finned X-Wing + finned Swordfish; union = r6c5:1, r4c1:2.
  const st = fullState('Nx36')
  const r = runLogicTool(st, 'finned', {})
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedIds, ['finned-x-wing', 'finned-swordfish'])
  assert.deepEqual(r.matchedNames, ['带鳍 X翼', '带鳍三剑鱼'])
  assert.equal(logicToolHeadline(r), '带鳍鱼 → 带鳍 X翼、带鳍三剑鱼')
  assert.deepEqual(sortedKeys(r.eliminations), ['r4c1:2', 'r6c5:1'])
}
{
  // 带鳍鱼: Nx25 whole-board → all three finned detectors hit; union = 5 elims.
  const st = fullState('Nx25')
  const r = runLogicTool(st, 'finned', {})
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedIds, ['finned-x-wing', 'finned-swordfish', 'finned-jellyfish'])
  assert.deepEqual(r.matchedNames, ['带鳍 X翼', '带鳍三剑鱼', '带鳍水母'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r1c2:9', 'r1c3:9', 'r4c1:9', 'r4c2:9', 'r7c2:4'])
}
{
  // 唯一矩形: generic detector covers type 1 and type 2; the tool lists which type hit.
  const ur1 = { variant: 'classic', values: {}, candidates: { r1c1: [1, 2], r1c4: [1, 2], r3c1: [1, 2], r3c4: [1, 2, 3] } }
  const r1 = runLogicTool(ur1, 'unique-rectangle', { autoCandidates: 'none' })
  assert.equal(r1.status, 'hit')
  assert.deepEqual(r1.matchedIds, ['unique-rectangle'])
  assert.deepEqual(r1.matchedNames, ['唯一矩形 1'])
  assert.equal(logicToolHeadline(r1), '唯一矩形 → 唯一矩形 1')
  assert.deepEqual(keysOf(r1.eliminations), ['r3c4:1', 'r3c4:2'])
  const ur2 = { variant: 'classic', values: {}, candidates: { r1c1: [1, 2, 3], r1c4: [1, 2, 3], r3c1: [1, 2], r3c4: [1, 2], r1c7: [3] } }
  const r2 = runLogicTool(ur2, 'unique-rectangle', { autoCandidates: 'none' })
  assert.equal(r2.status, 'hit')
  assert.deepEqual(r2.matchedNames, ['唯一矩形 2'])
  assert.equal(logicToolHeadline(r2), '唯一矩形 → 唯一矩形 2')
  assert.deepEqual(keysOf(r2.eliminations), ['r1c7:3'])
}

{
  // 续二十五：新增「唯一解」家族 = 唯一矩形（各类型自动：1/2 类）+ BUG+1。
  // 严格度：UR 选 4 角、BUG+1 选那 1 格（模式格须全在所选格内）；UR 不查候选数字（2 类 digit 是额外候选 x，
  // 选地板候选不应被拒）；BUG+1 选了候选时须含目标数字。
  const ur1 = { variant: 'classic', values: {}, candidates: { r1c1: [1, 2], r1c4: [1, 2], r3c1: [1, 2], r3c4: [1, 2, 3] } }
  let r = runLogicTool(ur1, 'unique', { autoCandidates: 'none', strictSelection: true, selection: ['r1c1', 'r1c4', 'r3c1', 'r3c4'] })
  assert.equal(r.status, 'hit')
  assert.equal(r.family, true)
  assert.equal(r.toolLabel, '唯一解')
  assert.deepEqual(r.matchedNames, ['唯一矩形 1'])
  assert.equal(logicToolHeadline(r), '唯一解 → 唯一矩形 1')
  assert.deepEqual(sortedKeys(r.eliminations), ['r3c4:1', 'r3c4:2'])
  // 少选一角 → miss（不整盘乱套）
  assert.equal(runLogicTool(ur1, 'unique', { autoCandidates: 'none', strictSelection: true, selection: ['r1c1', 'r1c4', 'r3c1'] }).status, 'miss')
  // 选候选（地板候选 1）+ 多选无关格也认
  r = runLogicTool(ur1, 'unique', { autoCandidates: 'none', strictSelection: true, selectedCandidates: ['r1c1:1', 'r1c4:1', 'r3c1:1', 'r3c4:1'] })
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedNames, ['唯一矩形 1'])
  // 2 类：digit=x 是额外候选；选的是矩形里的地板候选 1 也要命中（不因数字不符被拒）
  const ur2 = { variant: 'classic', values: {}, candidates: { r1c1: [1, 2, 3], r1c4: [1, 2, 3], r3c1: [1, 2], r3c4: [1, 2], r1c7: [3] } }
  r = runLogicTool(ur2, 'unique', { autoCandidates: 'none', strictSelection: true, selectedCandidates: ['r1c1:1', 'r1c4:1', 'r3c1:1', 'r3c4:1'] })
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedNames, ['唯一矩形 2'])
  assert.ok(sortedKeys(r.eliminations).includes('r1c7:3'), 'UR2 elim r1c7:3: ' + sortedKeys(r.eliminations).join(','))
  // 家族成员含 BUG+1（与唯一矩形）；Nx36 全标无唯一性命中 → 唯一解家族 miss、label 正确、不崩
  const fam = getLogicFamily('unique')
  assert.ok(fam && fam.techniques.includes('unique-rectangle') && fam.techniques.includes('bug-plus-one'), 'unique family techniques: ' + JSON.stringify(fam && fam.techniques))
  r = runLogicTool(fullState('Nx36'), 'unique', { strictSelection: true, selection: ['r1c1'] })
  assert.equal(r.status, 'miss')
  assert.equal(r.toolLabel, '唯一解')
  assert.equal(r.family, true)
}

/* ---------------------------------------------------------------- single-tech tools: 排除法 / 唯一余数 / 区块 / 染色 / 链 / 翼 */

{
  // 排除法 (hidden-single): Nx25 initial board has 9 hidden singles → placements only.
  const st = fullState('Nx25')
  const r = runLogicTool(st, 'hidden-single', {})
  assert.equal(r.status, 'hit')
  assert.equal(r.aggregate, false)
  assert.deepEqual(r.matchedNames, ['排除法'])
  assert.equal(r.eliminations.length, 0)
  assert.equal(r.placements.length, 9)
  assert.ok(placesOf(r.placements).includes('r1c7=8'))
  assert.ok(placesOf(r.placements).includes('r2c8=4'))
  assert.ok(/排除法/.test(r.techniqueMatches[0].explanation))
  assert.equal(r.techniqueMatches[0].en, 'Hidden Single')
}
{
  // 唯一余数 (naked-single): Nx25 → fill r3c4=6.
  const st = fullState('Nx25')
  const r = runLogicTool(st, 'naked-single', {})
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedNames, ['唯一余数'])
  assert.deepEqual(placesOf(r.placements), ['r3c4=6'])
  assert.equal(r.eliminations.length, 0)
}
{
  // Nx34 XY-Wing selection → 删 r3c2:8, r3c3:8 (single-tech tool speaks with its own label).
  const st = fullState('Nx34')
  const r = runLogicTool(st, 'y-wing', { selection: ['r2c5', 'r2c2', 'r3c4'] })
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedIds, ['y-wing'])
  assert.deepEqual(r.matchedNames, ['XY-Wing'])
  assert.equal(logicToolHeadline(r), 'XY-Wing')
  assert.deepEqual(keysOf(r.eliminations), ['r3c2:8', 'r3c3:8'])
  assert.equal(r.techniqueMatches[0].en, 'Y-Wing')
}
{
  // Nx49 W-Wing selection → 4 eliminations.
  const st = fullState('Nx49')
  const r = runLogicTool(st, 'w-wing', { selection: ['r1c2', 'r9c1', 'r6c1', 'r6c2'] })
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedNames, ['W-Wing'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r1c1:4', 'r3c1:4', 'r7c2:4', 'r9c2:4'])
}
{
  // 续三十（2026-12-29 13:47 用户「补充 WXYZ-Wings，另外这个 WXYZ-Wings 不是有 r3c9n5 这个候选数可以删吗？」）：
  // Nx57 状态 3166aabc（r26-nx57-finned.json）：r2c4 {1,9}、r2c7 {1,5}、r3c5 {2,5,9}、r3c6 {2,5,9}
  // 构成 WXYZ 翼（2+2 ALS：A={r2c4,r2c7} [1,5,9]，B={r3c5,r3c6} [2,5,9]；受限公共数 X=9，Z=5）
  // → 删 r3c9:5（r3c9 {1,5,7} 同时看见 r2c7 与 r3c5/r3c6）。
  const bug1 = JSON.parse(fs.readFileSync(new URL('./fixtures/r26-nx57-finned.json', import.meta.url), 'utf8'))
  const st = { variant: 'classic', values: bug1.values, candidates: bug1.candidates }
  const wb = (extra) => Object.assign({ strictSelection: true, includeInert: true, autoCandidates: 'none' }, extra)
  const wk = (arr) => (arr || []).map((e) => e.cell + ':' + e.digit).sort()
  const sel = ['r2c4', 'r2c7', 'r3c5', 'r3c6']
  const r = runLogicTool(st, 'wings', wb({ selection: sel }))
  const expl = (res) => (res.explanation || '') + ' ' + ((res.techniqueMatches || []).map((m) => m.explanation || '').join(' '))
  assert.equal(r.status, 'hit', 'WXYZ selection → wings hit: ' + JSON.stringify({ s: r.status, n: r.matchedNames, e: r.eliminations }))
  assert.deepEqual(r.matchedIds, ['wxyz-wing'])
  assert.deepEqual(r.matchedNames, ['WXYZ-Wing'])
  assert.deepEqual(wk(r.eliminations), ['r3c9:5'], 'WXYZ deletes r3c9:5 only')
  assert.match(expl(r), /WXYZ翼（4Y翼）/, 'explanation names WXYZ翼: ' + expl(r).slice(0, 200))
  assert.match(expl(r), /X=9/)
  assert.match(expl(r), /Z=5/)
  assert.match(expl(r), /r3c9:5/)
  assert.equal(r.techniqueMatches[0].en, 'WXYZ-Wing')
  // 目标格也选进来（冗余）→ 仍删 r3c9:5
  assert.deepEqual(wk(runLogicTool(st, 'wings', wb({ selection: sel.concat(['r3c9']) })).eliminations), ['r3c9:5'])
  // 选候选（每格 1 个候选，所在格 = 4 格模式）→ 同样命中
  const candSel = ['r2c4:1', 'r2c7:1', 'r3c5:2', 'r3c6:2']
  const rc = runLogicTool(st, 'wings', wb({ selectedCandidates: candSel }))
  assert.equal(rc.status, 'hit'); assert.deepEqual(wk(rc.eliminations), ['r3c9:5'])
  // 只选 3 格（不完整模式）→ miss：不把无关实例带进来
  const partial = runLogicTool(st, 'wings', wb({ selection: sel.slice(0, 3) }))
  assert.equal(partial.status, 'miss', 'WXYZ needs all 4 pattern cells')
  assert.deepEqual(partial.eliminations, [])
  // 只选 1 格 → miss
  assert.equal(runLogicTool(st, 'wings', wb({ selection: ['r2c4'] })).status, 'miss')
  // 无目标格（把 r3c9 的 5 候选去掉）→ 同一 4 格是「成立但无可排除」inert（不是矛盾、不报 miss）
  const noTargetCands = Object.assign({}, st.candidates, { r3c9: st.candidates.r3c9.filter((d) => d !== 5) })
  const noTarget = runLogicTool({ variant: 'classic', values: st.values, candidates: noTargetCands }, 'wings', wb({ selection: sel }))
  assert.equal(noTarget.status, 'inert', 'WXYZ without target → inert: ' + JSON.stringify({ s: noTarget.status, n: noTarget.matchedNames }))
  assert.ok(noTarget.matchedNames.includes('WXYZ-Wing'), 'inert WXYZ is still recognized: ' + JSON.stringify(noTarget.matchedNames))
  assert.deepEqual(noTarget.eliminations, [])
  assert.match(expl(noTarget), /成立但无可排除/)
}

{
  // 区块排除法 / 简单着色 / XY链 still reachable as direct tools.
  const st = fullState('Nx25')
  const locked = runLogicTool(st, 'locked-candidate', {})
  assert.equal(locked.status, 'hit')
  assert.deepEqual(locked.matchedNames, ['区块排除法'])
  assert.equal(locked.eliminations.length, 11)
  const coloring = runLogicTool(st, 'simple-coloring', {})
  assert.equal(coloring.status, 'hit')
  assert.deepEqual(coloring.matchedNames, ['简单着色'])
  assert.deepEqual(sortedKeys(coloring.eliminations), ['r4c1:9', 'r4c2:9', 'r5c5:8', 'r6c4:8'])
  const xy = runLogicTool(st, 'xy-chain', {})
  assert.equal(xy.status, 'hit')
  assert.deepEqual(xy.matchedNames, ['XY链'])
  assert.equal(xy.eliminations.length, 8)
  const xwing = runLogicTool(fullState('Nx55'), 'x-wing', {})
  assert.equal(xwing.status, 'hit')
  assert.deepEqual(xwing.matchedNames, ['X翼（二阶鱼）'])
}

/* ---------------------------------------------------------------- inert (成立但无可删/可填) & elsewhere for aggregates */

{
  // Synthetic closed naked pair: r1c1/r1c2 = [1,2], every other candidate in the row/box excludes 1,2
  // → the pair holds but there is NOTHING to eliminate (inert). includeInert surfaces it.
  const st = { variant: 'classic', values: {}, candidates: { r1c1: [1, 2], r1c2: [1, 2], r1c3: [3, 4, 5, 6, 7, 8, 9] } }
  const r = runLogicTool(st, 'pair', { includeInert: true, autoCandidates: 'none' })
  assert.equal(r.status, 'inert')
  assert.equal(r.matched, true)
  assert.equal(r.inert, true)
  assert.deepEqual(r.eliminations, [])
  assert.deepEqual(r.placements, [])
  // Both naked pair and hidden pair are closed here (digits 1,2 appear only in r1c1/r1c2 too).
  assert.deepEqual(r.matchedIds, ['naked-pair', 'hidden-pair'])
  assert.deepEqual(r.matchedNames, ['显性数对', '隐性数对'])
  assert.equal(logicToolHeadline(r), '数对 → 显性数对、隐性数对')
  assert.ok(r.patternCells.includes('r1c1') && r.patternCells.includes('r1c2'))
  assert.equal(r.wholeBoard, true)
  // Without includeInert and no selection, an inert-only pattern is not reported (same as detectTechnique).
  const hidden = runLogicTool(st, 'pair', { autoCandidates: 'none' })
  assert.equal(hidden.status, 'miss')
  assert.equal(hidden.matched, false)
}
{
  // Same closed pair, but the selection is elsewhere → 未在所选 (matched=false, found elsewhere).
  const st = { variant: 'classic', values: {}, candidates: { r1c1: [1, 2], r1c2: [1, 2], r1c3: [3, 4, 5, 6, 7, 8, 9], r5c5: [3, 4, 5, 6, 7, 8, 9] } }
  const r = runLogicTool(st, 'pair', { selection: ['r5c5'], includeInert: true, autoCandidates: 'none' })
  assert.equal(r.status, 'elsewhere')
  assert.equal(r.matched, false)
  assert.deepEqual(r.eliminations, [])
  assert.ok(r.foundElsewhere.length >= 1, 'foundElsewhere lists the elsewhere pattern')
  assert.ok(r.foundElsewhere.every((f) => f.techniqueId === 'naked-pair' || f.techniqueId === 'hidden-pair'))
  assert.ok(r.foundElsewhere.some((f) => f.techniqueId === 'naked-pair' && f.patternCells.includes('r1c1') && f.patternCells.includes('r1c2')))
  assert.equal(logicToolHeadline(r), '数对')
}

/* ---------------------------------------------------------------- misc: unknown tool / empty result / TECH_SHORT sanity */

{
  const bad = runLogicTool(fullState('Nx36'), 'not-a-tool', {})
  assert.equal(bad.ok, false)
  assert.equal(bad.status, 'error')
  assert.equal(bad.matched, false)
  assert.deepEqual(bad.eliminations, [])
  assert.deepEqual(bad.matchedNames, [])
}
{
  // A tool with no matching pattern on the board → miss; no crash, empty arrays.
  const st = fullState('Nx36')
  const r = runLogicTool(st, 'bug-plus-one', {})
  assert.equal(r.status, 'miss')
  assert.equal(r.matched, false)
  assert.deepEqual(r.eliminations, [])
  assert.deepEqual(r.placements, [])
  assert.deepEqual(r.matchedNames, ['BUG+1'])
  assert.equal(logicToolHeadline(r), 'BUG+1')
}
for (const name of ['X链', '摩天楼', '双线风筝', '起重机', '显性数对', '隐性数对', '带鳍三剑鱼']) {
  assert.ok(Object.values(TECH_SHORT).includes(name), 'TECH_SHORT has ' + name)
}

// ===== 续十九（2026-12-28 晚 19:06–19:10）: 主面板只有 4 个家族键（数对/数链/翼/鱼）+ ALS（手动） =====
// 数对 = 数对/三数对/四数对；数链 = 同数链 + 异数链；翼 = XY/XYZ/W；鱼 = X翼/三剑鱼/水母 + 带鳍（退化）鱼。
assert.deepEqual(LOGIC_FAMILY_TOOLS.map((f) => f.id), ['subsets', 'chains', 'rings', 'wings', 'fish', 'remainders', 'unique'])
assert.deepEqual(LOGIC_FAMILY_TOOLS.map((f) => f.label), ['数对', '数链', '数环', '翼', '鱼', '剩余', '唯一解'])
for (const f of LOGIC_FAMILY_TOOLS) {
  assert.ok(f.hint && f.hint.length > 8, f.id + ' has a hint')
  assert.ok(getLogicFamily(f.id), 'getLogicFamily ' + f.id)
  assert.equal(isLogicFamily(f.id), true)
  assert.equal(isLogicFamily(f.members[0]), false, 'granular ids are not families: ' + f.members[0])
}
assert.equal(getLogicFamily('nope'), undefined)
// family member coverage: every detector in a family is reachable through the granular tools too
for (const f of LOGIC_FAMILY_TOOLS) {
  for (const mid of f.members) assert.ok(getLogicTool(mid), f.id + ' member ' + mid)
}

// 数对家族：Nx25 整盘 = 显性/隐性数对 + 显性三数组 + 显性/隐性四数组（一次点完，union 去重）
{
  const r = runLogicTool(fullState('Nx25'), 'subsets', { includeInert: false })
  assert.equal(r.status, 'hit')
  assert.equal(r.family, true)
  assert.equal(r.aggregate, true)
  assert.equal(r.toolLabel, '数对')
  assert.equal(r.members.length, 3)
  for (const name of ['显性数对', '隐性数对', '显性三数组', '显性四数组']) assert.ok(r.matchedNames.includes(name), 'subsets Nx25 missing ' + name + ': ' + r.matchedNames.join(','))
  assert.ok(r.eliminations.length >= 30, 'subsets union eliminations: ' + r.eliminations.length)
  assert.ok(r.eliminations.some((e) => e.cell === 'r1c6' && e.digit === 5), 'pair elimination kept')
  assert.ok(r.patternCells.length >= 10, 'pattern cells union')
  assert.equal(logicToolHeadline(r), '数对 → ' + r.matchedNames.join('、'))
}

// 数链家族 = 同数链 + 异数链：Nx25 整盘两类都命中（X链/摩天楼 + XY链），elim 同时包含两类
{
  const r = runLogicTool(fullState('Nx25'), 'chains', { includeInert: false })
  assert.equal(r.status, 'hit')
  assert.equal(r.family, true)
  assert.equal(r.toolLabel, '数链')
  assert.ok(r.matchedNames.includes('X链') && r.matchedNames.includes('摩天楼'), 'single-digit chain names: ' + r.matchedNames.join(','))
  assert.ok(r.matchedNames.includes('XY链'), 'xy-chain name: ' + r.matchedNames.join(','))
  const keys = keysOf(r.eliminations)
  for (const k of ['r1c3:9', 'r4c1:9', 'r1c6:5', 'r7c6:6']) assert.ok(keys.includes(k), 'chains elim ' + k + ' missing')
}

// 数链「只点起点 + 终点」：选同数链两端（Nx25: r3c1 + r6c3）→ 只命中同数链（X链/摩天楼），不误带 XY链
{
  const r = runLogicTool(fullState('Nx25'), 'chains', { selection: ['r3c1', 'r6c3'], includeInert: true })
  assert.equal(r.status, 'hit')
  assert.equal(r.selection.join(','), 'r3c1,r6c3')
  assert.ok(r.matchedNames.includes('X链'), 'endpoint selection hits X链: ' + r.matchedNames.join(','))
  assert.ok(!r.matchedNames.includes('XY链'), 'endpoint selection should not pick the unrelated XY链: ' + r.matchedNames.join(','))
  assert.deepEqual(sortedKeys(r.eliminations), ['r1c3:9', 'r4c1:9'])
  assert.ok(r.patternCells.includes('r3c1') && r.patternCells.includes('r6c3'), 'both endpoints covered by the chain')
}
// 数链「只点起点 + 终点」：异数链两端（Nx34: r2c1 + r3c4）→ 只命中 XY链
{
  const r = runLogicTool(fullState('Nx34'), 'chains', { selection: ['r2c1', 'r3c4'], includeInert: true })
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedNames, ['XY链'])
  const keys = keysOf(r.eliminations)
  for (const k of ['r2c7:1', 'r2c9:1', 'r2c2:9', 'r3c2:8', 'r3c3:8']) assert.ok(keys.includes(k), 'xy-chain elim ' + k + ' missing: ' + keys.join(','))
}
// 数链：选一个无关格 → 未在所选（不整盘乱应用）
{
  const r = runLogicTool(fullState('Nx25'), 'chains', { selection: ['r9c9'], includeInert: true })
  assert.equal(r.status, 'elsewhere')
  assert.equal(r.matched, false)
  assert.ok(r.foundElsewhere.length >= 1)
}

// 翼家族：Nx34 整盘 = XY-Wing；选枢轴+翼端点（r2c5 + r3c4）也能命中
{
  const whole = runLogicTool(fullState('Nx34'), 'wings', { includeInert: false })
  assert.equal(whole.status, 'hit')
  assert.equal(whole.toolLabel, '翼')
  assert.ok(whole.matchedNames.includes('XY-Wing'), 'wings Nx34: ' + whole.matchedNames.join(','))
  const picked = runLogicTool(fullState('Nx34'), 'wings', { selection: ['r2c5', 'r3c4'], includeInert: true })
  assert.equal(picked.status, 'hit')
  assert.deepEqual(picked.matchedNames, ['XY-Wing'])
  assert.ok(picked.eliminations.length >= 2)
}

// 鱼家族：带不带鱼鳍都算鱼 —— Nx25 整盘只命中带鳍鱼（finned X翼/三剑鱼/水母），Nx36 整盘同时含普通鱼与带鳍鱼
{
  const n25 = runLogicTool(fullState('Nx25'), 'fish', { includeInert: false })
  assert.equal(n25.status, 'hit')
  assert.equal(n25.toolLabel, '鱼')
  assert.ok(n25.matchedNames.some((n) => /^带鳍/.test(n)), 'Nx25 fish uses finned: ' + n25.matchedNames.join(','))
  assert.ok(n25.eliminations.length >= 3)
  const n36 = runLogicTool(fullState('Nx36'), 'fish', { includeInert: false })
  assert.equal(n36.status, 'hit')
  for (const name of ['X翼（二阶鱼）', '三剑鱼', '水母（四阶鱼）', '带鳍 X翼']) assert.ok(n36.matchedNames.includes(name), 'Nx36 fish missing ' + name + ': ' + n36.matchedNames.join(','))
  // selected 7 swordfish cells → fish family picks 三剑鱼 only (max coverage wins)
  const sel = ['r1c1', 'r1c2', 'r1c5', 'r2c2', 'r2c5', 'r9c1', 'r9c2']
  const picked = runLogicTool(fullState('Nx36'), 'fish', { selection: sel, includeInert: true })
  assert.equal(picked.status, 'hit')
  assert.deepEqual(picked.matchedNames, ['三剑鱼'])
  assert.deepEqual(sortedKeys(picked.eliminations), ['r9c4:4'])
  assert.ok(picked.patternCells.length >= 7)
}


// 续二十 (2026-12-28 20:29 user): 工具 = 先选候选数，再判断所选候选组合能不能用 鱼/翼/链/数对
// (strict candidate-selection mode; no whole-board running, no "elsewhere" hints, no pattern circles)
{
  const strict = (st, tool, keys) => runLogicTool(st, tool, { strictSelection: true, selectedCandidates: keys, includeInert: true })
  const st25 = fullState('Nx25'), st34 = fullState('Nx34'), st36 = fullState('Nx36')
  // no selection → need-selection; nothing found / nothing applied
  for (const tool of ['subsets', 'chains', 'wings', 'fish']) {
    const r = strict(st25, tool, [])
    assert.equal(r.status, 'need-selection', tool + ' with no selection → need-selection')
    assert.equal(r.matched, false)
    assert.equal(r.strictSelection, true)
    assert.deepEqual(r.eliminations, [])
    assert.deepEqual(r.placements, [])
    assert.deepEqual(r.patternCells, [])
  }
  // 数对: naked pair cells + digits in set → hit; hidden pair digits → hit; wrong digits / partial → miss
  let r = strict(st25, 'subsets', ['r6c6:5', 'r8c6:6'])
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['显性数对']); assert.equal(r.eliminations.length, 8); assert.ok(r.eliminations.some((e) => e.cell === 'r1c6' && e.digit === 5))
  r = strict(st25, 'subsets', ['r3c1:4', 'r3c2:9'])
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['隐性数对']); assert.equal(r.eliminations.length, 4)
  // 续二十八（12:02 用户「选区要有冗余性，可能把要删除的候选也选进来」）：隐藏数对 4/9 在 r3c1,r3c2，
  // 待删候选正是 r3c1:6、r3c2:2 —— 用户把要删的候选也选进来时仍应命中并删除它们（旧版当错数字 miss）。
  r = strict(st25, 'subsets', ['r3c1:6', 'r3c2:2'])
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['隐性数对'])
  assert.ok(r.eliminations.some((e) => e.cell === 'r3c1' && e.digit === 6))
  assert.ok(r.eliminations.some((e) => e.cell === 'r3c2' && e.digit === 2))
  // 而「模式格上的无关错数字」仍不认：隐藏数对格 r3c1 只有 {4,6,9}，选 r3c1:3 这类不在格内的不算；
  // 用数链错数字（r3c1:4 + r6c3:9）在下面另测（保留 R20「错数字 miss」）。
  r = strict(st25, 'subsets', ['r3c1:4', 'r3c2:6'])
  assert.equal(r.status, 'hit', 'hidden pair: one pattern digit + one to-be-deleted candidate → hit')
  assert.equal(strict(st25, 'subsets', ['r6c6:5']).status, 'miss', 'single selected candidate is not a pair')
  // 数链: endpoints (start+end same digit) are enough; 1 endpoint / wrong digit / unrelated extra → miss
  // 续三十七（用户：风筝线/摩天楼等基础被判断成「X+1」，只标开头/结尾节点本来就会多解）：
  // 只选起点+终点时简单链型（摩天楼）能完整解释选区 → 只报「摩天楼」，不再并列 X链 变成「X链+1」。
  r = strict(st25, 'chains', ['r3c1:9', 'r6c3:9'])
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['摩天楼']); assert.deepEqual(sortedKeys(r.eliminations), ['r1c3:9', 'r4c1:9'])
  r = strict(st25, 'chains', ['r6c6:5', 'r8c6:5'])
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['XY链']); assert.equal(r.eliminations.length, 4)
  for (const keys of [['r3c1:9'], ['r3c1:4', 'r6c3:9'], ['r6c6:5', 'r8c6:6']]) {
    r = strict(st25, 'chains', keys)
    assert.equal(r.status, 'miss', 'chains ' + keys.join('+') + ' should miss')
    assert.equal(r.matched, false); assert.deepEqual(r.foundElsewhere, [])
  }
  // 续二十八（12:02 冗余性）：链节点都选对了，额外多选一个无关候选（非链格）不再挡路：仍 hit 同一 X链/摩天楼；
  // 链格上的错数字（r3c1:4 + r6c3:9）仍 miss（上面 loop）。
  r = strict(st25, 'chains', ['r3c1:9', 'r6c3:9', 'r1c1:4'])
  assert.equal(r.status, 'hit', 'extra unrelated candidate outside the chain must not block 摩天楼')
  assert.deepEqual(r.matchedNames, ['摩天楼'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r1c3:9', 'r4c1:9'])
  // 翼: two wing endpoints → hit; must lie on the wing; 1 cell / unrelated cell → miss
  r = strict(st34, 'wings', ['r2c5:9', 'r3c4:8'])
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['XY-Wing']); assert.deepEqual(sortedKeys(r.eliminations), ['r3c2:8', 'r3c3:8'])
  assert.equal(strict(st34, 'wings', ['r2c5:9']).status, 'miss')
  assert.equal(strict(st34, 'wings', ['r2c5:9', 'r1c1:1']).status, 'miss')
  // 鱼: full 7-cell swordfish selection → hit; partial selection / wrong digit → miss
  const fishKeys = ['r1c1:4', 'r1c2:4', 'r1c5:4', 'r2c2:4', 'r2c5:4', 'r9c1:4', 'r9c2:4']
  r = strict(st36, 'fish', fishKeys)
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['三剑鱼']); assert.deepEqual(sortedKeys(r.eliminations), ['r9c4:4'])
  assert.equal(strict(st36, 'fish', ['r1c1:4', 'r1c2:4']).status, 'miss', 'partial fish selection must not auto-complete')
  assert.equal(strict(st36, 'fish', fishKeys.slice(0, 6).concat('r9c2:5')).status, 'miss', 'wrong digit in the set must not match')
  // family hints now say "先点选候选数"
  for (const f of LOGIC_FAMILY_TOOLS) assert.ok(/先点选候选数/.test(f.hint), f.id + ' hint should mention selecting candidates first: ' + f.hint)
}

// ===== 续二十二 (2026-12-28 晚): 剩余（宫/行列/group）+ 宽容匹配/多选格 + X环/强链环 + 带鳍成鱼 inert =====
{
  // 剩余家族：只选格（不点候选）也认；宫剩余/行列剩余 + group剩余（组视角）同时报
  const nx25 = fullState('Nx25')
  let r = runLogicTool(nx25, 'remainders', { selection: ['r4c7', 'r4c8'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'hit', 'Nx25 宫剩余 r4c7,r4c8')
  assert.deepEqual(r.matchedNames, ['宫剩余', 'group剩余'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r4c1:9', 'r4c2:9'])
  assert.equal(r.selection.join(','), 'r4c7,r4c8', 'cells-only selection is honored')
  r = runLogicTool(nx25, 'remainders', { selection: ['r3c1', 'r3c2'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'hit', 'Nx25 行列剩余 r3c1,r3c2')
  assert.deepEqual(r.matchedNames, ['行列剩余', 'group剩余'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r1c1:9', 'r1c2:9', 'r1c3:9', 'r2c1:4', 'r2c2:4'])
  // 宫9 的 1 剩余组 {r7c9,r9c9}（同一列 9）→ group剩余/宫剩余 都把 c9 其它 1（r2c9）删掉
  const synth = { variant: 'classic', values: {}, candidates: { r1c1: [2], r2c9: [1], r7c9: [1], r9c9: [1], r9c1: [3], r8c1: [4] } }
  r = runLogicTool(synth, 'remainders', { selection: ['r7c9', 'r9c9'], strictSelection: true, includeInert: true, autoCandidates: 'none' })
  assert.equal(r.status, 'hit', 'group剩余 synthetic')
  assert.deepEqual(r.matchedNames, ['宫剩余', 'group剩余'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r2c9:1'])
  // 只选 1 格且不构成单格剩余 → miss（不整盘乱应用）
  assert.equal(runLogicTool(nx25, 'remainders', { selection: ['r9c9'], strictSelection: true, includeInert: true }).status, 'miss')
}
{
  // 宽容匹配（多选格）：Nx34 只选 Y-wing 的 3 格（r2c5 枢轴 + r2c2、r3c4 两翼）→ 翼命中；1 格仍 miss
  const nx34 = fullState('Nx34')
  const r = runLogicTool(nx34, 'wings', { selection: ['r2c5', 'r2c2', 'r3c4'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'hit', 'Nx34 3 cells Y-wing')
  assert.deepEqual(r.matchedNames, ['XY-Wing'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r3c2:8', 'r3c3:8'])
  assert.equal(runLogicTool(nx34, 'wings', { selection: ['r2c5'], strictSelection: true, includeInert: true }).status, 'miss')
  // 两翼候选（旧管线）仍命中；多选带无关格（3 格中含 1 个翼 + 枢轴）也能宽容命中
  assert.equal(runLogicTool(nx34, 'wings', { selectedCandidates: ['r2c5:9', 'r3c4:8'], strictSelection: true, includeInert: true }).status, 'hit')
  // X环（单数字共轭强链环）：Nx34 全盘有 4 的 X环 → x-cycle 命中（数链家族也能出 X环）
  const xc = runLogicTool(nx34, 'x-cycle', { includeInert: true })
  assert.equal(xc.status, 'hit', 'Nx34 X环')
  assert.ok(xc.matchedNames.includes('X环'), 'x-cycle name: ' + xc.matchedNames.join(','))
  // 续四十：数链（开口链）不再含环；X环/强链环/异数环归「数环」家族
  const chains = runLogicTool(nx34, 'chains', { includeInert: true })
  assert.equal(chains.matchedNames.includes('X环'), false, 'chains family excludes X环: ' + chains.matchedNames.join(','))
  const rings = runLogicTool(nx34, 'rings', { includeInert: true })
  assert.ok(rings.matchedNames.includes('X环'), 'rings family includes X环: ' + rings.matchedNames.join(','))
}
{
  // 强链环 / X环 / 带鳍成鱼 inert（fixture = 22:18 用户盘：隐数对后 r4c4/r5c6 = {3,9}，双色 2 组）
  const ring = JSON.parse(fs.readFileSync(new URL('./fixtures/r22-nx55-ring.json', import.meta.url), 'utf8'))
  // 显式选 r4c4:3 + r4c4:9 → 3/9 都是偶环：inert 命中 X环、强链环（不再 miss；环本身不产生删数）
  let r = runLogicTool(ring, 'rings', { selection: [], selectedCandidates: ['r4c4:3', 'r4c4:9'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'inert', 'ring explicit inert')
  assert.equal(r.inert, true)
  assert.deepEqual(r.matchedNames, ['X环', '强链环'])
  assert.deepEqual(r.eliminations, [])
  // 续四十：同样选区点「数链」→ miss（开口链家族不再报环）
  assert.equal(runLogicTool(ring, 'chains', { selection: [], selectedCandidates: ['r4c4:3', 'r4c4:9'], strictSelection: true, includeInert: true }).status, 'miss', 'chains excludes ring selection')
  // 双色染色网节点作为选区（不选格/候选、只靠染色）→ 强链环 inert（不再 need-selection）
  const annKeys = ['r2c4:6', 'r2c4:9', 'r2c6:6', 'r2c6:9', 'r4c1:3', 'r4c4:3', 'r4c4:9', 'r5c2:3', 'r5c2:4', 'r5c5:1', 'r5c5:4', 'r5c6:3', 'r5c6:9', 'r5c7:1', 'r5c7:9', 'r7c6:6', 'r8c4:3']
  const annCells = ['r2c4', 'r2c6', 'r4c1', 'r4c4', 'r5c2', 'r5c5', 'r5c6', 'r5c7', 'r7c6', 'r8c4']
  r = runLogicTool(ring, 'rings', { selection: [], selectedCandidates: [], annotationCandidates: annKeys, annotationCells: annCells, strictSelection: true, includeInert: true })
  assert.equal(r.status, 'inert', 'coloring-only strong ring')
  assert.deepEqual(r.matchedNames, ['强链环'])
  assert.equal(r.annotationUsed, true)
  // 4 的带鳍/退化 X翼（行 2/7、覆盖列 5/9、鳍 r7c4+r7c6 宫 8 无其它可排除）→ 成鱼但无可排除：inert 命中而非 miss
  r = runLogicTool(ring, 'fish', { selection: ['r2c5', 'r2c9', 'r7c4', 'r7c5', 'r7c6'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'inert', '4 finned inert')
  assert.deepEqual(r.matchedNames, ['带鳍 X翼'])
  assert.deepEqual(r.eliminations, [])
  // 5 的带鳍 X翼（行 2/4、覆盖列 5/9、鳍 r4c7）仍正常命中删 r6c9:5
  r = runLogicTool(ring, 'fish', { selection: ['r2c5', 'r2c9', 'r4c5', 'r4c7', 'r4c9'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'hit', '5 finned active')
  assert.deepEqual(r.matchedNames, ['带鳍 X翼'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r6c9:5'])
}

// ===== 续二十四 (2026-12-29 09:22/09:25 用户): 强链环完整冲突 + 同色互见 =====
// 旧版只检查「同数字的 A/B 两色」：漏了同格另一数字的冲突（r5c5:2 同列看见 A r2c5:2、同格看见 B r5c5:6；
// r2c5:5 同格看见 A r2c5:2 / B r2c5:4），也漏了同色互见（某色两候选互见 → 该色全假、另一色全真）。
{
  // ① 6ad76ad7（双色网 1 组，start r4c1:8）：选 r5c5 → 强链环命中，删 r5c5:2（旧版 inert）
  const both = JSON.parse(fs.readFileSync(new URL('./fixtures/r24-nx56-net-both.json', import.meta.url), 'utf8'))
  let r = runLogicTool(both, 'rings', { selection: ['r5c5'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'hit', 'R24 both-colour strong ring hit')
  assert.equal(runLogicTool(both, 'chains', { selection: ['r5c5'], strictSelection: true, includeInert: true }).status, 'miss', 'R24 ring selection on chains → miss')
  assert.ok(r.matchedNames.includes('强链环'), 'R24 both matched: ' + r.matchedNames.join(','))
  assert.deepEqual(sortedKeys(r.eliminations), ['r5c5:2'])

  // ② 5110ff80：选 r2c5（或选候选 r2c5:2 + r2c5:4）→ 强链环命中：
  //    r2c5:5 同格看见 A/B 两色；且该网另一色同色互见（r9c9:8 与 r7c7:8、r9c5:8）→ 该色全假、另一色全真 → 共 31 个候选（含 r2c5:5、r2c5:2）
  const same = JSON.parse(fs.readFileSync(new URL('./fixtures/r24-nx56-net-samecolor.json', import.meta.url), 'utf8'))
  for (const opts of [
    { selection: ['r2c5'], strictSelection: true, includeInert: true },
    { selectedCandidates: ['r2c5:2', 'r2c5:4'], strictSelection: true, includeInert: true },
  ]) {
    r = runLogicTool(same, 'rings', opts)
    assert.equal(r.status, 'hit', 'R24 same-colour strong ring hit (' + JSON.stringify(opts) + ')')
    assert.ok(r.matchedNames.includes('强链环'), 'R24 same matched: ' + r.matchedNames.join(','))
    const keys = sortedKeys(r.eliminations)
    for (const k of ['r2c5:5', 'r2c5:2', 'r9c9:8', 'r7c7:8', 'r9c5:8', 'r4c1:8', 'r5c5:4', 'r1c4:1', 'r3c4:4', 'r9c8:4']) assert.ok(keys.includes(k), 'R24 same elim ' + k + ' missing: ' + keys.join(','))
    assert.equal(keys.length, 31, 'R24 same-colour elims count: ' + keys.length)
    for (const k of ['r2c5:5', 'r2c5:2']) assert.ok(r.eliminations.some((e) => e.cell + ':' + e.digit === k), 'R24 expect elim ' + k)
  }
  // 数对家族在同一盘仍能给出更简单的「显性数对 r2c4+r2c8 {5,7} → 删 r2c5:5」（用户漏看的简单技巧）
  r = runLogicTool(same, 'subsets', { selection: ['r2c4', 'r2c8'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'hit', 'R24 Nx56 state4 naked pair')
  assert.ok(r.matchedNames.includes('显性数对'), 'R24 pair names: ' + r.matchedNames.join(','))
  assert.ok(sortedKeys(r.eliminations).includes('r2c5:5'))
}

// ===== 续二十六 (2026-12-29 10:46 用户 Nx57): 带鳍鱼漏选 1 格（漏点鳍格/鱼身）也认 =====
{
  // 用户盘 Nx57（状态 3166aabc）：8 格带鳍三剑鱼 r4c2,r4c6,r7c3,r7c6,r7c7,r8c3,r8c6,r8c7 有两条有效实例：
  //   fin r4c2（宫4）→ 删 r5c3:9；fins r7c3,r8c3（宫7）→ 删 r9c2:9。
  // 用户选 8 格 = 7 个鱼格（漏了 r4c2）+ r6c9；旧版要求 8 格全选 → 有效鱼被滤掉，只剩双色网注释凑出的
  // 「成鱼但无可排除」inert（带鳍三剑鱼）；现在带鳍鱼漏 ≤1 格也认 → 命中并删 r5c3:9、r9c2:9。
  const bug = JSON.parse(fs.readFileSync(new URL('./fixtures/r26-nx57-finned.json', import.meta.url), 'utf8'))
  const sel = bug.selection
  assert.equal(sel.length, 8)
  let r = runLogicTool(bug, 'fish', { selection: sel, strictSelection: true, includeInert: true })
  assert.equal(r.status, 'hit', 'Nx57 finned swordfish should hit with 7/8 pattern cells')
  assert.deepEqual(r.matchedNames, ['带鳍三剑鱼'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r5c3:9', 'r9c2:9'])
  // 全选 8 个鱼格（含鳍 r4c2）同样命中两条删数
  r = runLogicTool(bug, 'fish', { selection: ['r4c2', 'r4c6', 'r7c3', 'r7c6', 'r7c7', 'r8c3', 'r8c6', 'r8c7'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'hit')
  assert.deepEqual(r.matchedNames, ['带鳍三剑鱼'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r5c3:9', 'r9c2:9'])
  // 只选 2 格仍不命中（不会凭空添删数）
  r = runLogicTool(bug, 'fish', { selection: ['r4c6', 'r6c9'], strictSelection: true, includeInert: true })
  assert.equal(r.status, 'miss')
  assert.deepEqual(r.eliminations, [])
  // 漏 2 格以上不当作这条鱼命中（最多允许漏 1 格；可能命中别的 inert，但绝不误删 r5c3/r9c2）
  r = runLogicTool(bug, 'fish', { selection: ['r4c6', 'r6c9', 'r7c3', 'r7c6', 'r8c3'], strictSelection: true, includeInert: true })
  assert.notEqual(r.status, 'hit')
  assert.deepEqual(r.eliminations, [])
}

// ===== 续二十八（2026-12-29 12:26 用户）：「相关程度」单元测试——没识别到就是没识别到； ====="
// 诚实口径：逻辑工具只按选区识别成立的技巧；选不够/选错/无关候选就 miss（不借别处/无关链/别的技巧硬凑，
// 可手动删候选）；把该技巧自己的待删候选/格选进来是冗余允许的；无关链不混入。分级：
//   L0 无关/单候选 → 全家族 miss
//   L1 完整模式 → hit（ad310558 4 个 5 = 摩天楼）
//   L2 模式 + 待删候选 → hit 且只删该技巧删数（+r1c3:5 仍只删 r1c3:5；AIC + r3c6:5 只删 r3c6:5）
//   L3 模式 + 无关候选 → 不改变结论、不把无关链带进来（+r9c2:3 仍摩天楼；AIC+无关 r9c2:3 只删 r3c6:5）
//   L4 翼对摩天楼选区 → miss（不拿无关 W 翼顶替；越界不认）
//   L5 X链整条链 + 待删候选 → 只报 X链、只删 3（不带强链环 r8c1:5）
{
  const adFull = JSON.parse(fs.readFileSync(new URL('./fixtures/r28-nx57-ad310558-state.json', import.meta.url), 'utf8'))
  const ad = { variant: 'classic', values: adFull.values, candidates: adFull.candidates }
  const bug2 = JSON.parse(fs.readFileSync(new URL('./fixtures/r27-nx57-bug2.json', import.meta.url), 'utf8'))
  const BUG2_NETS = ['r2c1:5', 'r2c1:8', 'r2c4:1', 'r2c4:9', 'r2c7:1', 'r2c7:5', 'r2c8:8', 'r2c8:9', 'r3c1:3', 'r3c1:8', 'r3c2:3', 'r3c2:5', 'r3c4:1', 'r3c5:2', 'r3c6:2', 'r3c8:8', 'r3c8:9', 'r3c9:1', 'r5c3:3', 'r5c3:5', 'r5c5:2', 'r5c5:5', 'r5c6:2', 'r5c6:3', 'r5c6:5', 'r5c7:1', 'r5c7:9', 'r6c1:3', 'r6c1:5', 'r6c4:4', 'r6c4:7', 'r6c5:5', 'r6c5:8', 'r6c6:3', 'r6c6:5', 'r6c6:8', 'r6c7:4', 'r6c7:7', 'r7c1:6', 'r7c1:7', 'r7c2:3', 'r7c2:5', 'r7c3:4', 'r7c3:7', 'r7c3:9', 'r7c5:4', 'r7c5:6', 'r7c6:1', 'r7c6:7', 'r7c6:8', 'r7c6:9', 'r7c7:1', 'r7c7:9', 'r7c9:1', 'r7c9:8', 'r8c1:5', 'r8c1:6', 'r8c3:4', 'r8c3:5', 'r8c3:9', 'r8c5:4', 'r8c5:6', 'r8c6:1', 'r8c6:9', 'r8c7:1', 'r8c7:5', 'r8c7:9', 'r9c2:3', 'r9c2:5', 'r9c3:3', 'r9c3:5', 'r9c3:7', 'r9c3:9', 'r9c5:8', 'r9c5:9', 'r9c6:7', 'r9c6:8', 'r9c6:9', 'r9c9:5', 'r9c9:8']
  const base = (extra) => Object.assign({ strictSelection: true, includeInert: true, autoCandidates: 'none' }, extra)
  const keys = (r) => r.eliminations.map((e) => e.cell + ':' + e.digit).sort()
  // L0 无关候选 / 单候选 → 所有家族 miss（不硬凑；可手动删候选）
  for (const fam of ['subsets', 'chains', 'wings', 'fish', 'remainders', 'unique']) {
    const r = runLogicTool(ad, fam, base({ selectedCandidates: ['r9c2:3', 'r4c2:7'] }))
    assert.equal(r.status, 'miss', 'L0 无关候选 ' + fam + ' 应 miss（诚实未命中）: ' + JSON.stringify({ s: r.status, n: r.matchedNames }))
    assert.deepEqual(r.eliminations, [], 'L0 无关候选 ' + fam + ' 不能删任何数')
    assert.equal(r.matched, false, 'L0 无关候选 ' + fam + ' matched=false')
  }
  // L0b 单个「与任何模式无关」的候选（r9c5:8）→ 所有家族 miss（不硬凑）
  for (const fam of ['chains', 'rings', 'wings', 'subsets', 'fish', 'remainders', 'unique']) {
    const r = runLogicTool(ad, fam, base({ selectedCandidates: ['r9c5:8'] }))
    assert.equal(r.status, 'miss', 'L0b 无关单候选 ' + fam + ' 应 miss')
    assert.deepEqual(r.eliminations, [])
  }
  // L1c 相关但无可排除：r4c2:7 在盘面一个（偶）环上 → 数链如实报 inert「成立但无可排除」、0 删数；其它家族 miss
  {
    const r = runLogicTool(ad, 'rings', base({ selectedCandidates: ['r4c2:7'] }))
    assert.equal(r.status, 'inert', 'L1c 相关单节点（在环上）→ 数环如实 inert')
    assert.deepEqual(r.eliminations, [])
    assert.equal(runLogicTool(ad, 'chains', base({ selectedCandidates: ['r4c2:7'] })).status, 'miss', 'L1c 单环节点 → 数链（开口链）miss')
    for (const fam of ['wings', 'subsets', 'fish']) {
      const w = runLogicTool(ad, fam, base({ selectedCandidates: ['r4c2:7'] }))
      assert.equal(w.status, 'miss', 'L1c 单候选 ' + fam + ' 应 miss'); assert.deepEqual(w.eliminations, [])
    }
  }
  // L1b 相关单节点：r3c2:5 本身在盘面强链环上 → 数链命中该环并删环的 2 个待删（相关 ≠ 无关）；
  // 但同一个单候选对 翼/数对 不成立 → miss。
  let r1 = runLogicTool(ad, 'rings', base({ selectedCandidates: ['r3c2:5'] }))
  assert.equal(r1.status, 'hit', 'L1b 相关单节点（在强链环上）→ 数环命中该环')
  assert.equal(runLogicTool(ad, 'chains', base({ selectedCandidates: ['r3c2:5'] })).status, 'miss', 'L1b 单环节点 → 数链 miss')
  assert.ok(r1.matchedNames.includes('强链环')); assert.deepEqual(keys(r1), ['r1c3:5', 'r8c1:5'])
  for (const fam of ['wings', 'subsets']) {
    const r = runLogicTool(ad, fam, base({ selectedCandidates: ['r3c2:5'] }))
    assert.equal(r.status, 'miss', 'L1b 单候选 ' + fam + ' 应 miss')
    assert.deepEqual(r.eliminations, [])
  }
  // L1 完整摩天楼模式（4 个 5）→ 只 hit 摩天楼、只删 r1c3:5
  let r = runLogicTool(ad, 'chains', base({ selectedCandidates: ['r3c2:5', 'r9c2:5', 'r9c9:5', 'r1c9:5'] }))
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['摩天楼']); assert.deepEqual(keys(r), ['r1c3:5'])
  // L2 模式 + 待删候选 r1c3:5 → 仍只报摩天楼、只删 r1c3:5（待删候选不另生 X链/环）
  r = runLogicTool(ad, 'chains', base({ selectedCandidates: ['r3c2:5', 'r9c2:5', 'r9c9:5', 'r1c9:5', 'r1c3:5'] }))
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['摩天楼']); assert.deepEqual(keys(r), ['r1c3:5'])
  // L3 模式 + 无关候选 r9c2:3 → 仍只报摩天楼（无关候选不驱动别的链）
  r = runLogicTool(ad, 'chains', base({ selectedCandidates: ['r3c2:5', 'r9c2:5', 'r9c9:5', 'r1c9:5', 'r9c2:3'] }))
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['摩天楼']); assert.deepEqual(keys(r), ['r1c3:5'])
  // L4 翼 对摩天楼选区 → miss（无关 W 翼不顶替）
  for (const sel of [['r3c2:5', 'r9c2:5', 'r9c9:5', 'r1c9:5'], ['r3c2:5', 'r9c2:5', 'r9c9:5', 'r1c9:5', 'r1c3:5']]) {
    const w = runLogicTool(ad, 'wings', base({ selectedCandidates: sel }))
    assert.equal(w.status, 'miss', 'L4 摩天楼选区 → 翼应 miss: ' + sel.join('+'))
    assert.deepEqual(w.eliminations, [])
  }
  // L2/L3/L5 链：AIC + 待删 r3c6:5 → 只删 r3c6:5；AIC + 无关 r9c2:3 → 只删 r3c6:5（不带强链环）
  const ann = { annotationCandidates: BUG2_NETS, annotationCells: [...new Set(BUG2_NETS.map((k) => k.split(':')[0]))] }
  for (const cands of [['r3c2:5', 'r3c6:2', 'r3c6:5'], ['r3c2:5', 'r3c6:2', 'r9c2:3']]) {
    r = runLogicTool(bug2, 'chains', base(Object.assign({ selectedCandidates: cands }, ann)))
    assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['异数链']); assert.deepEqual(keys(r), ['r3c6:5'], 'AIC 待删/无关候选 → 只删 r3c6:5: ' + cands.join('+'))
  }
  // 无注释 r3c2:5+r3c6:5 → miss（不凑无关链）；有注释才走两格注释兜底 → 异数链 r3c6:5
  r = runLogicTool(bug2, 'chains', base({ selectedCandidates: ['r3c2:5', 'r3c6:5'] }))
  assert.equal(r.status, 'miss'); assert.deepEqual(r.eliminations, [])
  r = runLogicTool(bug2, 'chains', base(Object.assign({ selectedCandidates: ['r3c2:5', 'r3c6:5'] }, ann)))
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['异数链']); assert.deepEqual(keys(r), ['r3c6:5'])
  // L5 X链整条链 8 节点 + 待删 3 候选 → 只报 X链、只删 3（不带强链环 r8c1:5）
  r = runLogicTool(bug2, 'chains', base(Object.assign({ selectedCandidates: ['r2c1:5', 'r2c7:5', 'r3c2:5', 'r8c7:5', 'r9c2:5', 'r9c9:5', 'r5c3:5', 'r6c1:5', 'r1c3:5', 'r3c1:5', 'r9c3:5'] }, ann)))
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['X链']); assert.deepEqual(keys(r), ['r1c3:5', 'r3c1:5', 'r9c3:5'])
}


/* ---- 续四十九（12-31 17:07 用户 Nx73 状态 9fe11230）：惰性 W 翼可识别；r1c7+r7c8 不是 W 翼 ---- */
{
  // 用户报「r1c7 和 r7c8 的 W-Wings 没识别出来」：当前盘面其实是
  //  - r1c7 {4,7}、r7c8 {4,7}：不构成 W 翼（4/7 强链只有第 1 行 r1c6–r1c7、第 4 列 7 的 r2c4–r7c4；r1c7 看不到 r2c4/r7c4）→ miss；
  //  - r1c6 {4,7}、r7c8 {4,7} + 7 强链 r2c4–r7c4 → 真 W 翼，但共同可见格 r1c8/r7c6 已填 → 无可删（惰性）；
  //    旧版检测器把无删数的 W 翼直接丢掉 → 选 r1c6+r7c8 报 miss；续四十九改为 inert「成立但无可排除」。
  const nx = JSON.parse(fs.readFileSync(new URL('./fixtures/r49-nx73-wwing.json', import.meta.url), 'utf8'))
  const stN = { variant: 'classic', values: nx.values, candidates: nx.candidates, givens: nx.givens }
  let r = runLogicTool(stN, 'wings', { strictSelection: true, includeInert: true, selection: ['r1c6', 'r7c8'] })
  assert.equal(r.status, 'inert', 'r1c6+r7c8 → inert W-Wing: ' + JSON.stringify({ s: r.status, m: r.matchedIds }))
  assert.deepEqual(r.matchedIds, ['w-wing']); assert.deepEqual(r.matchedNames, ['W-Wing'])
  assert.deepEqual(r.eliminations, [])
  assert.deepEqual(r.patternCells.slice().sort(), ['r1c6', 'r2c4', 'r7c4', 'r7c8'])
  assert.match(r.explanation, /r1c8、r7c6/); assert.match(r.explanation, /无可排除/)
  r = runLogicTool(stN, 'w-wing', { strictSelection: true, includeInert: true, selection: ['r1c6', 'r7c8'] })
  assert.equal(r.status, 'inert'); assert.deepEqual(r.matchedIds, ['w-wing'])
  r = runLogicTool(stN, 'wings', { strictSelection: true, includeInert: true, selection: ['r1c6', 'r7c8', 'r2c4', 'r7c4'] })
  assert.equal(r.status, 'inert', 'W 翼 4 个模式格全选 → 仍 inert')
  assert.deepEqual(r.patternCells.slice().sort(), ['r1c6', 'r2c4', 'r7c4', 'r7c8'])
  // 用户所报 r1c7+r7c8：不是 W 翼（r1c7 不在模式里）→ miss，不硬凑、不改盘面。
  for (const sel of [['r1c7', 'r7c8'], ['r1c7', 'r7c8', 'r2c4', 'r7c4'], ['r1c6', 'r1c7']]) {
    r = runLogicTool(stN, 'wings', { strictSelection: true, includeInert: true, selection: sel })
    assert.equal(r.status, 'miss', 'not a W-Wing: ' + sel.join('+') + ' → ' + r.status + ' ' + JSON.stringify(r.matchedIds))
    assert.deepEqual(r.eliminations, [])
  }
  // 下一步提示仍取 active 阶梯：隐性数对（不是惰性 W 翼）。
  const hint = nextStepHint(stN)
  assert.equal(hint.techniqueId, 'hidden-pair')
}
/* ---- 续三十二（2026-12-29 15:16–15:31 用户 Nx57）：W-Wing 选区含已填格 / grouped 单数链 / 同数字端点 AIC ---- */
{
  // W-Wing：r3c2、r5c3 都是 [3,5]；数字 3 的强链 r9c2–r9c3（行9）或 r3c1–r6c1（列1）→ 删 r1c3:5。
  // 用户选区 r1c5(已填 3) + r3c2 + r5c3：已填格是无候选的冗余，不应否决真 W 翼（续三十二修）；
  // 但无关的「未填」格仍否决（保留 R28 防 W 翼顶替摩天楼/不瞎猜的边界）。
  const ww = JSON.parse(fs.readFileSync(new URL('./fixtures/r32-wwing-state.json', import.meta.url), 'utf8'))
  const stW = { variant: 'classic', values: ww.values, candidates: ww.candidates }
  let r = runLogicTool(stW, 'wings', { strictSelection: true, includeInert: true, selection: ['r1c5', 'r3c2', 'r5c3'] })
  assert.equal(r.status, 'hit', 'W-Wing with filled extra cell r1c5 → hit')
  assert.deepEqual(r.matchedNames, ['W-Wing'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r1c3:5'])
  assert.match(r.explanation, /r3c2、r5c3/)
  for (const sel of [['r3c2', 'r5c3'], ['r1c1', 'r3c2', 'r5c3']]) {
    r = runLogicTool(stW, 'wings', { strictSelection: true, includeInert: true, selection: sel })
    assert.equal(r.status, 'hit', 'W-Wing ' + sel.join('+') + ' → hit')
    assert.deepEqual(sortedKeys(r.eliminations), ['r1c3:5'])
  }
  r = runLogicTool(stW, 'wings', { strictSelection: true, includeInert: true, selection: ['r9c9', 'r3c2', 'r5c3'] })
  assert.equal(r.status, 'miss', 'W-Wing + unrelated EMPTY cell r9c9 → still miss (not over-tolerant)')
  assert.deepEqual(r.eliminations, [])

  // 分组单数链（Grouped X-Chain）+ 同数字端点 AIC（用户 15:16/15:27 盘面 a635c6d5）
  const ch = JSON.parse(fs.readFileSync(new URL('./fixtures/r32-chain-state.json', import.meta.url), 'utf8'))
  const stC = { variant: 'classic', values: ch.values, candidates: ch.candidates, links: ch.links, candColors: ch.candColors, twoNets: ch.twoNets }
  // 续三十三（2026-12-29 16:53 用户「用户画的 grouped 链不需要限制 3 链」）：分组链不再限 3 链——
  // 用户选的起点/终点之间，3/5/7/9 链都搜（强-弱交替、首尾强链；两端都须落在所选格上，分组端点选其格即可）。
  // 选 r4c2:9 + r9c5:9：3 链 r4c2 = r4c6 - {r7c6,r8c6} = r9c5 → 删 r9c2:9；
  // 同一对端点间的 5 链 r4c2 = r4c6 - r5c4 = {r2c4,r3c4} - r3c5 = r9c5 也命中（旧版只做 3 链会漏掉它）。
  // 不把「终点在别处、只经过 r9c5」的更长链算进来（保留「两端都落在所选格」与 R27/R28 不凑无关长链的边界）：
  // r5c3:9 由选 r4c2:9 + {r7c3,r8c3,r9c3}:9（5 链终点=分组）或 r4c2:9 + r5c4:9 得到。
  r = runLogicTool(stC, 'single-chain', { strictSelection: true, selectedCandidates: ['r4c2:9', 'r9c5:9'], selection: [] })
  assert.equal(r.status, 'hit', 'grouped X-Chain endpoints → hit')
  assert.deepEqual(r.matchedIds, ['x-chain'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r9c2:9'], 'endpoint pair r4c2/r9c5: only r9c2:9')
  assert.ok(r.explanation.includes('分组单数链（Grouped X-Chain）'))
  assert.ok(r.explanation.includes('r4c2 = r4c6 - {r7c6,r8c6} = r9c5'), '3-link user chain is reported verbatim')
  assert.ok(r.explanation.includes('r4c2 = r4c6 - r5c4 = {r2c4,r3c4} - r3c5 = r9c5'), '5-link grouped chain between the same endpoints is recognised (no 3-link cap): ' + r.explanation.slice(0, 400))
  // 用户画 5 链 r4c2 = r4c6 - {r7c6,r8c6} = r9c5 - r9c2 = {r7c3,r8c3,r9c3}：选起点 r4c2:9 + 分组终点 {r7c3,r8c3,r9c3}:9 → 删 r5c3:9
  r = runLogicTool(stC, 'single-chain', { strictSelection: true, selectedCandidates: ['r4c2:9', 'r7c3:9', 'r8c3:9', 'r9c3:9'], selection: [] })
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedIds, ['x-chain']); assert.deepEqual(sortedKeys(r.eliminations), ['r5c3:9'])
  assert.ok(r.explanation.includes('r4c2 = r4c6 - {r7c6,r8c6} = r9c5 - r9c2 = {r7c3,r8c3,r9c3}'), '5-link grouped chain ending at a group: ' + r.explanation.slice(0, 400))
  // 选 r4c2:9 + r5c4:9：5 链 {r4c2,r5c2} = r9c2 - r9c5 = r3c5 - {r2c4,r3c4} = r5c4 → 删 r5c3:9
  r = runLogicTool(stC, 'single-chain', { strictSelection: true, selectedCandidates: ['r4c2:9', 'r5c4:9'], selection: [] })
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedIds, ['x-chain']); assert.deepEqual(sortedKeys(r.eliminations), ['r5c3:9'])
  assert.ok(r.explanation.includes('{r4c2,r5c2} = r9c2 - r9c5 = r3c5 - {r2c4,r3c4} = r5c4'), '5-link grouped chain with grouped start: ' + r.explanation.slice(0, 300))
  // 边界（不硬凑）：只选 r4c2:9 + r9c2:9（r9c2 只是长链中间格，不是两端）→ 分组链不命中（两端都须落在所选格）
  r = runLogicTool(stC, 'single-chain', { strictSelection: true, selectedCandidates: ['r4c2:9', 'r9c2:9'], selection: [] })
  assert.equal(r.status, 'miss'); assert.deepEqual(r.eliminations, [])
  // 只选 1 个候选（r4c2:9）：不够分组链（链上须含 ≥2 所选格）→ miss（不硬凑）
  r = runLogicTool(stC, 'single-chain', { strictSelection: true, selectedCandidates: ['r4c2:9'], selection: [] })
  assert.equal(r.status, 'miss'); assert.deepEqual(r.eliminations, [])
  // 选格 r4c2 + r9c5 也命中（起点+终点两格就行）
  r = runLogicTool(stC, 'single-chain', { strictSelection: true, selection: ['r4c2', 'r9c5'] })
  assert.equal(r.status, 'hit'); assert.ok(sortedKeys(r.eliminations).includes('r9c2:9'))
  // 错数字（r4c2:7 + r9c5:8）→ miss，不硬凑
  r = runLogicTool(stC, 'single-chain', { strictSelection: true, selectedCandidates: ['r4c2:7', 'r9c5:8'], selection: [] })
  assert.equal(r.status, 'miss'); assert.deepEqual(r.eliminations, [])
  // 整盘无选区不主动报 grouped 链：Nx34 single-chain 整盘结果保持原样（不会因分组链多删 5 个 5）
  r = runLogicTool(fullState('Nx34'), 'single-chain', {})
  assert.deepEqual(sortedKeys(r.eliminations), ['r4c6:4', 'r5c2:5', 'r5c6:4', 'r6c6:4', 'r8c2:3'])

  // 同数字端点 AIC：r4c2:9 ↔ r9c5:9 经 9→5→4→9（r9c5:9 = r3c5:9 - r3c5:5 = r1c6:5 - r1c6:4 = r4c6:4 - r4c6:9 = r4c2:9）→ 删 r9c2:9。
  // chains 家族同时报 X链（grouped）+ 异数链（AIC），都能推 r9c2:9。
  // 续三十七（用户：数链按染色/强弱链笔记做相关性打分加权，更准确推测意图）：stC 里用户画的链正是
  // 分组 X链（r4c2:9 = r4c6:9 - {r7c6,r8c6}:9 = r9c5:9）→ 画了链时只报 X链（不把 AIC 并列带进来）；
  // 去掉手画链后两条路线并列（X链 + 异数链），都能推 r9c2:9。
  r = runLogicTool(stC, 'chains', { strictSelection: true, selectedCandidates: ['r4c2:9', 'r9c5:9'], selection: [] })
  assert.equal(r.status, 'hit')
  assert.ok(r.matchedIds.includes('x-chain'), 'user-drawn grouped X-chain links weight X链 first: ' + r.matchedIds.join(','))
  assert.ok(!r.matchedIds.includes('aic'), 'AIC is dropped when the user drew the grouped X-chain links: ' + r.matchedIds.join(','))
  assert.deepEqual(r.matchedNames, ['X链'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r9c2:9'])
  assert.ok(r.explanation.includes('分组单数链') && r.explanation.includes('r9c5'), 'grouped X-chain explanation: ' + r.explanation.slice(0, 200))
  assert.ok(r.chainPreview && r.chainPreview.links.length >= 3, 'chain preview carries the drawn links')
  const noLinks = { variant: 'classic', values: ch.values, candidates: ch.candidates }
  r = runLogicTool(noLinks, 'chains', { strictSelection: true, selectedCandidates: ['r4c2:9', 'r9c5:9'], selection: [] })
  assert.equal(r.status, 'hit')
  assert.ok(r.matchedIds.includes('x-chain') && r.matchedIds.includes('aic'), 'without user links both x-chain and aic: ' + r.matchedIds.join(','))
  assert.ok(r.matchedNames.includes('异数链'))
  assert.deepEqual(sortedKeys(r.eliminations), ['r9c2:9'], 'both routes agree on r9c2:9')
  assert.ok(r.explanation.includes('异数链（AIC）') && r.explanation.includes('r9c5 9'), 'AIC explanation names 9→5→4→9 chain: ' + r.explanation.slice(0, 200))
  // 另一条非 grouped AIC：r9c3:3 ↔ r9c5:9（经 3→8→9）→ 删 r9c3:9（只有异数链）
  r = runLogicTool(stC, 'chains', { strictSelection: true, selectedCandidates: ['r9c3:3', 'r9c5:9'], selection: [] })
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['异数链']); assert.deepEqual(sortedKeys(r.eliminations), ['r9c3:9'])
  assert.ok(r.explanation.includes('r9c3:3') && r.explanation.includes('r9c5:9'))
  // 纯双值格同数字端点（Nx25 r6c6:5↔r8c6:5）仍只报 XY链 —— 不把同一条 XY 链重复报成异数链
  r = runLogicTool(fullState('Nx25'), 'chains', { strictSelection: true, selectedCandidates: ['r6c6:5', 'r8c6:5'], selection: [] })
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['XY链']); assert.equal(r.eliminations.length, 4)
}


/* ---- 续五十（2027-01-01 19:41 用户 Nx76 状态 858a5812）：「r2c3n8 和 r2c4n8 的数链没有找出来」——同数字端点 XY链 ---- */
{
  // 用户选了候选 r2c3:8 + r2c4:8 点「数链」（并已用双色网把强关系染成 r1c4:7 navy / r1c4:8 yellow 等）→ 旧版 miss：
  //  - 没有纯 8 的 X链（r2c4:8 的 8 强链只到 r1c4:8，r2c3 与 r2c4 不相连）；
  //  - 真正的链是 XY链：r2c3[7,8] → r8c3[7,8] → r8c5[7,8] → r7c4[3,7] → r2c4[3,8]
  //    （若 r2c3 不是 8 → r2c3=7 → r8c3=8 → r8c5=7 → r7c4=3 → r2c4=8；两端至少一个 8，且同在第 2 行 →
  //     同时看见两端的 r2c8:8、r2c9:8 可删）；
  //  - 旧 detectXYChain 的 dfs 在 r8c3 处 other=8=startDigit 就收尾不再延长（2 格链无删数）→ 漏掉整条链；
  //    AIC 又把「整条链全双值格」的同数字端点交给 XY链 → 数链整体 miss。修：other===startDigit 时 evaluate 后继续延长。
  const nx = JSON.parse(fs.readFileSync(new URL('./fixtures/r50-nx76-858a5812.json', import.meta.url), 'utf8'))
  const stN = { variant: 'classic', values: nx.values, candidates: nx.candidates, givens: nx.givens, twoNets: nx.twoNets, candColors: nx.candColors }
  // ① 用户操作：选候选 r2c3:8 + r2c4:8 点「数链」→ XY链，删 r2c8:8、r2c9:8（不误带旧链的 r2c8:5）
  let r = runLogicTool(stN, 'chains', { strictSelection: true, includeInert: true, selectedCandidates: ['r2c3:8', 'r2c4:8'] })
  assert.equal(r.status, 'hit', 'Nx76 r2c3:8+r2c4:8 chains → hit: ' + JSON.stringify({ s: r.status, n: r.matchedNames, e: (r.eliminations || []).map((e) => e.cell + ':' + e.digit) }))
  assert.deepEqual(r.matchedNames, ['XY链'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r2c8:8', 'r2c9:8'])
  assert.match(r.explanation, /r2c3\[7,8\] → r8c3\[7,8\] → r8c5\[7,8\] → r7c4\[3,7\] → r2c4\[3,8\]/)
  assert.match(r.explanation, /r2c8:8、r2c9:8/)
  // ② 带用户的 3 双色网/候选色标注（强链环 A/B）：仍只由显式两候选决定 → 同样 XY链 删 r2c8:8、r2c9:8
  const ann = ['r1c4:7', 'r8c5:7', 'r2c3:7', 'r8c3:8', 'r6c1:8', 'r6c2:7', 'r9c5:8', 'r9c1:3', 'r7c1:7', 'r7c4:3', 'r3c6:3', 'r8c6:4', 'r2c4:8', 'r1c4:8']
  const annCells = [...new Set(ann.map((k) => k.split(':')[0]))]
  r = runLogicTool(stN, 'chains', { strictSelection: true, includeInert: true, selectedCandidates: ['r2c3:8', 'r2c4:8'], annotationCandidates: ann, annotationCells: annCells })
  assert.equal(r.status, 'hit'); assert.deepEqual(r.matchedNames, ['XY链']); assert.deepEqual(sortedKeys(r.eliminations), ['r2c8:8', 'r2c9:8'])
  // ③ 选格 r2c3 + r2c4 点「数链」→ 仍命中 XY链，删数含 r2c8:8、r2c9:8（另有经过这两格的旧 XY链删 r2c8:5，合法）
  r = runLogicTool(stN, 'chains', { strictSelection: true, includeInert: true, selection: ['r2c3', 'r2c4'] })
  assert.equal(r.status, 'hit'); assert.ok(r.matchedNames.includes('XY链'))
  const cellsElims = sortedKeys(r.eliminations); assert.ok(cellsElims.includes('r2c8:8') && cellsElims.includes('r2c9:8'), 'cell selection keeps r2c8:8/r2c9:8: ' + cellsElims.join(','))
  // ④ 数环（用户双色网 r1c4:7 的强关系环）：本来就命中强链环，删 r1c4:2、r2c8:8、r2c9:8、r9c5:6（与 XY链 的 r2c8:8/r2c9:8 一致；数链不再抢报环的额外删数）
  r = runLogicTool(stN, 'rings', { strictSelection: true, includeInert: true, selectedCandidates: ['r2c3:8', 'r2c4:8'] })
  assert.equal(r.status, 'hit'); assert.ok(r.matchedNames.includes('强链环'))
  assert.deepEqual(sortedKeys(r.eliminations), ['r1c4:2', 'r2c8:8', 'r2c9:8', 'r9c5:6'])
  // ⑤ 下一步提示仍是简单技巧：唯一余数 r9c4=6（优先简单，不把 XY链当唯一下一步）
  const hint = nextStepHint(stN)
  assert.equal(hint.techniqueId, 'naked-single'); assert.deepEqual(hint.placements, [{ cell: 'r9c4', digit: 6 }])

  // ⑥ W 翼（20:53 用户「W-wings 好多没识别出来，判断脚本有问题」）：六个 {7,8} 双值格一起选 → 3 条 active W 翼
  //    （r1c9+r2c3 两条强链 r3c2–r3c8 / r1c4–r2c4 + r1c9+r6c2 一条）→ 删 r1c2:7、r2c7:7、r2c9:7。
  //    旧版聚合只含 active 模式（r1c9,r2c3,r6c2,r3c2,r3c8,r1c4,r2c4），而 r6c1/r8c3/r8c5 只在惰性 W 翼里 →
  //    「显式格超出聚合」把全部 W 翼否掉 → miss。修：把「两双值格都被选区选中的 W 翼（active+inert）」的
  //    模式∪待删格并入 coverCells，额外格落在这里就放行（无关格仍否决：R28/R32 边界不变）。
  const b78 = ['r1c9', 'r2c3', 'r6c1', 'r6c2', 'r8c3', 'r8c5']
  let w = runLogicTool(stN, 'wings', { strictSelection: true, includeInert: true, selection: b78 })
  assert.equal(w.status, 'hit', '6 {7,8} bivalue cells → W-Wing: ' + JSON.stringify({ s: w.status, n: w.matchedNames, e: (w.eliminations || []).map((e) => e.cell + ':' + e.digit) }))
  assert.deepEqual(w.matchedNames, ['W-Wing'])
  assert.deepEqual(sortedKeys(w.eliminations), ['r1c2:7', 'r2c7:7', 'r2c9:7'])
  for (const d of [8, 7]) {
    w = runLogicTool(stN, 'wings', { strictSelection: true, includeInert: true, selectedCandidates: b78.map((c) => c + ':' + d) })
    assert.equal(w.status, 'hit', 'six ' + d + ' candidates → W-Wing')
    assert.deepEqual(sortedKeys(w.eliminations), ['r1c2:7', 'r2c7:7', 'r2c9:7'])
  }
  // 惰性 W 翼 r1c6+r2c6：双值格 + 两条强链（r1c7–r2c7、r1c8–r2c8）6 格全选 → inert W-Wing（旧版单模式 own → miss）
  w = runLogicTool(stN, 'wings', { strictSelection: true, includeInert: true, selection: ['r1c6', 'r2c6', 'r1c7', 'r2c7', 'r1c8', 'r2c8'] })
  assert.equal(w.status, 'inert', 'inert W-Wing with both links → inert: ' + JSON.stringify({ s: w.status, n: w.matchedNames }))
  assert.deepEqual(w.matchedIds, ['w-wing']); assert.deepEqual(w.eliminations, [])
  // 惰性 W 翼 r6c1+r8c5：双值格 + 四条强链全选（7 格）→ 仍 inert
  w = runLogicTool(stN, 'wings', { strictSelection: true, includeInert: true, selection: ['r6c1', 'r8c5', 'r7c1', 'r7c4', 'r8c3', 'r9c1', 'r9c5'] })
  assert.equal(w.status, 'inert', 'inert r6c1+r8c5 with all 4 links → inert'); assert.ok(w.matchedIds.includes('w-wing'), '7-cell inert selection keeps W-Wing: ' + JSON.stringify(w.matchedIds))
  // 续五十一：这 7 格里 r6c1/r7c1/r9c1 也构成惰性 Y 翼（3 个双值格 [7,8]/[3,7]/[3,8]）→ 多选并集同时报 inert Y-Wing 也合理（无删数）
  assert.ok(w.matchedIds.every((id) => ['w-wing', 'y-wing'].includes(id)), '7-cell inert selection only inert W/Y: ' + JSON.stringify(w.matchedIds)); assert.deepEqual(w.eliminations, [])
  // 带用户双色网注释时：显式选惰性 W 翼（双值格 + 两条强链 6 格）仍报 inert，不被注释覆盖的 active W 翼（r1c9+r2c3）抢走
  w = runLogicTool(stN, 'wings', { strictSelection: true, includeInert: true, selection: ['r1c6', 'r2c6', 'r1c7', 'r2c7', 'r1c8', 'r2c8'], annotationCandidates: ann, annotationCells: annCells })
  assert.equal(w.status, 'inert', 'explicit inert multi-link W-Wing + net annotations → inert (not active hijack): ' + JSON.stringify({ s: w.status, n: w.matchedNames, e: (w.eliminations || []).map((e) => e.cell + ':' + e.digit) }))
  assert.deepEqual(w.matchedIds, ['w-wing']); assert.deepEqual(w.eliminations, [])
  // 边界不回退：R32 无关空格 r9c9 仍否决；单对 W 翼/已有选区行为不变
  const ww = JSON.parse(fs.readFileSync(new URL('./fixtures/r32-wwing-state.json', import.meta.url), 'utf8'))
  const stW = { variant: 'classic', values: ww.values, candidates: ww.candidates }
  assert.equal(runLogicTool(stW, 'wings', { strictSelection: true, includeInert: true, selection: ['r9c9', 'r3c2', 'r5c3'] }).status, 'miss', 'R32 无关空格 r9c9 仍否决 W 翼')
  w = runLogicTool(stN, 'wings', { strictSelection: true, includeInert: true, selection: ['r1c9', 'r2c3'] })
  assert.equal(w.status, 'hit'); assert.deepEqual(sortedKeys(w.eliminations), ['r1c2:7', 'r2c7:7', 'r2c9:7'])
  // 同格候选对不是开口链端点：R40 环盘选双值格 r4c4:3+r4c4:9（带双色网注释）→ 数链仍 miss（同数字端点延长关闭；环归数环）
  const ring = JSON.parse(fs.readFileSync(new URL('./fixtures/r22-nx55-ring.json', import.meta.url), 'utf8'))
  const stRing = { variant: 'classic', values: ring.values, candidates: ring.candidates, twoNets: ring.twoNets }
  const annRing = ['r1c8:9', 'r2c9:9', 'r2c5:5', 'r5c5:1', 'r5c7:9', 'r5c6:9', 'r4c4:9']
  const rRing = runLogicTool(stRing, 'chains', { strictSelection: true, includeInert: true, selectedCandidates: ['r4c4:3', 'r4c4:9'], annotationCandidates: annRing, annotationCells: [...new Set(annRing.map((k) => k.split(':')[0]))] })
  assert.equal(rRing.status, 'miss', 'same-cell candidate pair r4c4:3+r4c4:9 on ring board → chains must miss (R40 boundary): ' + JSON.stringify({ s: rRing.status, n: rRing.matchedNames, e: (rRing.eliminations || []).map((e) => e.cell + ':' + e.digit) }))
  assert.deepEqual(rRing.eliminations, [])
  const rRing2 = runLogicTool(stRing, 'rings', { strictSelection: true, includeInert: true, selectedCandidates: ['r4c4:3', 'r4c4:9'] })
  assert.equal(rRing2.status, 'inert', 'same selection on rings → inert X环/强链环/异数环: ' + JSON.stringify({ s: rRing2.status, n: rRing2.matchedNames }))
  assert.deepEqual(rRing2.eliminations, [])
}

/* ---- 续五十一（2027-01-02 11:07 用户「各种翼可能都有问题哦，你都排查一下」）：翼家族（Y / XYZ / WXYZ / W）单条/多选/混合/惰性 ---- */
{
  const wb = (extra) => Object.assign({ strictSelection: true, includeInert: true, autoCandidates: 'none' }, extra)
  const wk = (arr) => (arr || []).map((e) => e.cell + ':' + e.digit).sort()

  // ① Nx26 选 WXYZ 4 格（r4c6/r5c6/r6c6/r8c6）：WXYZ 自己的删数 r3c6:4、r7c6:4、r7c6:6 必须报出。
  //    旧版：这 4 格里的 r4c6/r5c6/r6c6 同时是 active XYZ 翼（枢轴 r5c6 [4,6,9]）且 r8c6 是它的待删格 →
  //    只报 XYZ-Wing（删 r5c5:9/r6c4:9/r8c6:9），WXYZ 自己的删数整组丢掉。
  const nx26 = fullState('Nx26')
  let r = runLogicTool(nx26, 'wings', wb({ selection: ['r4c6', 'r5c6', 'r6c6', 'r8c6'] }))
  assert.equal(r.status, 'hit', 'Nx26 WXYZ 4 cells → hit: ' + JSON.stringify({ s: r.status, ids: r.matchedIds, e: wk(r.eliminations) }))
  assert.ok(r.matchedIds.includes('wxyz-wing'), 'Nx26 WXYZ 4 cells must report wxyz-wing: ' + JSON.stringify(r.matchedIds))
  for (const k of ['r3c6:4', 'r7c6:4', 'r7c6:6']) assert.ok(wk(r.eliminations).includes(k), 'WXYZ own elimination ' + k + ' missing: ' + JSON.stringify(wk(r.eliminations)))
  // 选候选（每格 1 个，所在格 = 4 格模式）同样命中 WXYZ 并带自己的删数
  r = runLogicTool(nx26, 'wings', wb({ selectedCandidates: ['r4c6:4', 'r5c6:4', 'r6c6:6', 'r8c6:2'] }))
  assert.equal(r.status, 'hit'); assert.ok(r.matchedIds.includes('wxyz-wing'), 'candidate-click WXYZ: ' + JSON.stringify(r.matchedIds))
  for (const k of ['r3c6:4', 'r7c6:4', 'r7c6:6']) assert.ok(wk(r.eliminations).includes(k), 'candidate-click WXYZ elimination ' + k + ' missing: ' + JSON.stringify(wk(r.eliminations)))

  // ② Nx26 多选两条 WXYZ（8 格，A=r4c1/r4c2/r4c3/r4c6 + B=r1c7/r2c7/r8c7/r9c7）→ 并集删数（旧版 miss）
  r = runLogicTool(nx26, 'wings', wb({ selection: ['r4c1', 'r4c2', 'r4c3', 'r4c6', 'r1c7', 'r2c7', 'r8c7', 'r9c7'] }))
  assert.equal(r.status, 'hit', 'two WXYZ union → hit: ' + JSON.stringify({ s: r.status, ids: r.matchedIds }))
  assert.deepEqual(r.matchedIds, ['wxyz-wing'])
  for (const k of ['r4c9:5', 'r5c1:5', 'r5c2:5', 'r6c1:5', 'r6c2:5', 'r5c7:5']) assert.ok(wk(r.eliminations).includes(k), 'two-WXYZ union elimination ' + k + ' missing: ' + JSON.stringify(wk(r.eliminations)))

  // ③ Nx79 混合多选：Y 翼（r4c8/r5c8/r6c8）+ XYZ 翼（r2c7/r3c7/r7c7）6 格 → 两个翼都报、删数并集（旧版 miss）
  const nx79 = fullState('Nx79')
  r = runLogicTool(nx79, 'wings', wb({ selection: ['r4c8', 'r5c8', 'r6c8', 'r2c7', 'r3c7', 'r7c7'] }))
  assert.equal(r.status, 'hit', 'Y+XYZ mixed → hit: ' + JSON.stringify({ s: r.status, ids: r.matchedIds }))
  assert.deepEqual(r.matchedIds, ['y-wing', 'xyz-wing'], 'mixed Y+XYZ both reported: ' + JSON.stringify(r.matchedIds))
  for (const k of ['r1c8:3', 'r8c7:1', 'r9c8:9', 'r8c8:9']) assert.ok(wk(r.eliminations).includes(k), 'mixed Y+XYZ elimination ' + k + ' missing: ' + JSON.stringify(wk(r.eliminations)))

  // ④ 惰性 Y 翼：R50 fixture 里 r6c1{7,8} / r7c1{3,7} / r9c1{3,8} 三格构成惰性 Y 翼（公共 3，同时看见两翼的格都不能放 3）
  const nx = JSON.parse(fs.readFileSync(new URL('./fixtures/r50-nx76-858a5812.json', import.meta.url), 'utf8'))
  const stN = { variant: 'classic', values: nx.values, candidates: nx.candidates, givens: nx.givens, twoNets: nx.twoNets, candColors: nx.candColors }
  r = runLogicTool(stN, 'wings', wb({ selection: ['r6c1', 'r7c1', 'r9c1'] }))
  assert.equal(r.status, 'inert', 'inert Y-Wing → inert: ' + JSON.stringify({ s: r.status, ids: r.matchedIds, e: r.eliminations }))
  assert.deepEqual(r.matchedIds, ['y-wing']); assert.deepEqual(r.eliminations, [])
  assert.match(r.explanation, /成立但无可排除/)
  // 只选 2 格不凑惰性 Y；3 格 + 无关格仍 miss（严格选 3 格模式，不借无关格凑）
  assert.equal(runLogicTool(stN, 'wings', wb({ selection: ['r6c1', 'r7c1'] })).status, 'miss')
  assert.equal(runLogicTool(stN, 'wings', wb({ selection: ['r6c1', 'r7c1', 'r9c1', 'r1c6'] })).status, 'miss')

  // ⑤ 惰性 XYZ 翼：R22 ring fixture 里 r1c1[1,4,5]（枢轴）+ r1c2[4,5] + r6c1[1,4] → 公共 4，无可删 → inert
  const ring = JSON.parse(fs.readFileSync(new URL('./fixtures/r22-nx55-ring.json', import.meta.url), 'utf8'))
  const stRing = { variant: 'classic', values: ring.values, candidates: ring.candidates }
  r = runLogicTool(stRing, 'wings', wb({ selection: ['r1c1', 'r1c2', 'r6c1'] }))
  assert.equal(r.status, 'inert', 'inert XYZ-Wing → inert: ' + JSON.stringify({ s: r.status, ids: r.matchedIds }))
  assert.deepEqual(r.matchedIds, ['xyz-wing']); assert.deepEqual(r.eliminations, [])
  assert.equal(runLogicTool(stRing, 'wings', wb({ selection: ['r1c1', 'r1c2'] })).status, 'miss', '2 cells of inert XYZ → miss')

  // ⑥ 混合 W + WXYZ（r27-nx57-bug2）：WXYZ 4 格 + W 4 格 8 格一起选 → W 的 r1c3:5 与 WXYZ 的 r3c9:5 都报（旧版 miss）
  const bug2 = JSON.parse(fs.readFileSync(new URL('./fixtures/r27-nx57-bug2.json', import.meta.url), 'utf8'))
  const stB2 = { variant: 'classic', values: bug2.values, candidates: bug2.candidates }
  r = runLogicTool(stB2, 'wings', wb({ selection: ['r2c4', 'r2c7', 'r3c5', 'r3c6', 'r3c2', 'r5c3', 'r9c2', 'r9c3'] }))
  assert.equal(r.status, 'hit', 'W+WXYZ mixed → hit: ' + JSON.stringify({ s: r.status, ids: r.matchedIds }))
  assert.deepEqual(r.matchedIds, ['wxyz-wing', 'w-wing'], 'W+WXYZ both reported: ' + JSON.stringify(r.matchedIds))
  assert.deepEqual(wk(r.eliminations), ['r1c3:5', 'r3c9:5'])

  // ⑦ XYZ 3 格 + 它的待删格恰好也构成 WXYZ（Nx36：r4c8/r4c9/r6c7 + r5c7）→ 两个翼都报，XYZ 的 r5c7:7 与原 WXYZ 删数都不丢（旧版只报 WXYZ、漏 r5c7:7）
  const nx36 = fullState('Nx36')
  r = runLogicTool(nx36, 'wings', wb({ selection: ['r4c8', 'r4c9', 'r6c7', 'r5c7'] }))
  assert.equal(r.status, 'hit', 'XYZ+target→WXYZ overlap → hit: ' + JSON.stringify({ s: r.status, ids: r.matchedIds }))
  assert.deepEqual(r.matchedIds, ['xyz-wing', 'wxyz-wing'], 'XYZ + WXYZ both reported: ' + JSON.stringify(r.matchedIds))
  for (const k of ['r5c7:7', 'r4c1:6', 'r4c4:6', 'r4c5:6', 'r4c6:6']) assert.ok(wk(r.eliminations).includes(k), 'overlap elimination ' + k + ' missing: ' + JSON.stringify(wk(r.eliminations)))
}

/* ---- 续三十三（2026-12-29 17:17/17:26 用户 Nx58 反馈）：2 格双数字强链环、异数环（AIC 环）、整条 X链被 XY链顶替的评分修复 ---- */
{
  // ① 2 格双数字强链环（ba23e814：列 8 的 5/7 都只在 r1c8、r4c8）：用户画的 3 条链（弱 r4c8:7-5、强 5 r4c8-r1c8、弱 r1c8:5-7）+ 选区（r2c6,r9c4 残留）
  //    → 数链 命中 强链环（2 格双数字环，等价隐性数对）删 r1c8:2、r4c8:8；数对 也命中 隐性数对 同删数。
  const ring = JSON.parse(fs.readFileSync(new URL('./fixtures/r33-ring-state.json', import.meta.url), 'utf8'))
  const stR = { variant: 'classic', values: ring.values, candidates: ring.candidates, links: ring.links, candColors: ring.candColors, twoNets: ring.twoNets }
  const annR = { annotationCandidates: ['r4c8:7', 'r4c8:5', 'r1c8:5', 'r1c8:7'], annotationCells: ['r1c8', 'r4c8'] }
  let rr = runLogicTool(stR, 'rings', { strictSelection: true, selection: ['r2c6', 'r9c4'], selectedCandidates: [], ...annR })
  assert.equal(rr.status, 'hit', 'user links + stale selection → hit')
  assert.ok(rr.matchedIds.includes('strong-ring'), '2-cell strong ring matches: ' + rr.matchedIds.join(','))
  assert.deepEqual(sortedKeys(rr.eliminations), ['r1c8:2', 'r4c8:8'], '2-cell 57 ring eliminates r1c8:2, r4c8:8')
  assert.ok(/2 格双数字强链环/.test(rr.explanation) && /含你画的有效强链/.test(rr.explanation), rr.explanation.slice(0, 200))
  // 同样选候选 4 个（不靠注释）也命中；两格都选也命中；只选同格弱链对（r4c8:7+r4c8:5）且无链时 miss/不出现强链环
  rr = runLogicTool(stR, 'rings', { strictSelection: true, selectedCandidates: ['r1c8:5', 'r1c8:7', 'r4c8:5', 'r4c8:7'] })
  assert.equal(rr.status, 'hit'); assert.ok(rr.matchedIds.includes('strong-ring')); assert.deepEqual(sortedKeys(rr.eliminations), ['r1c8:2', 'r4c8:8'])
  rr = runLogicTool(stR, 'rings', { strictSelection: true, selection: ['r1c8', 'r4c8'] })
  assert.equal(rr.status, 'hit'); assert.ok(rr.matchedIds.includes('strong-ring')); assert.deepEqual(sortedKeys(rr.eliminations), ['r1c8:2', 'r4c8:8'])
  // 无链时只选同格弱链对 r4c8:7+r4c8:5：两格 5/7 都共轭 → 4 节点强-弱交替环（r4c8:7-r4c8:5=r1c8:5-r1c8:7=r4c8:7）
  // → 异数环（AIC 环）也给出同样删数 r1c8:2、r4c8:8（不靠用户链；强链环仍不报 2 格环，整盘不主动报）。
  const stNoLinks = { ...stR, links: [] }
  rr = runLogicTool(stNoLinks, 'rings', { strictSelection: true, selectedCandidates: ['r4c8:7', 'r4c8:5'] })
  assert.equal(rr.status, 'hit', 'same-cell weak pair without links → AIC ring: ' + rr.status)
  assert.ok(rr.matchedIds.includes('aic-ring') && !rr.matchedIds.includes('strong-ring'), 'AIC ring (not strong-ring) without links: ' + rr.matchedIds.join(','))
  assert.deepEqual(sortedKeys(rr.eliminations), ['r1c8:2', 'r4c8:8'], 'same elims as hidden pair')
  // 整盘不主动报 2 格环（无链时 find 不出现 strong-ring；有用户链时才出现）
  const wholeNo = findAllTechniques({ variant: 'classic', values: ring.values, candidates: ring.candidates, links: [] }, { autoCandidates: 'none', cleanCandidates: false })
  assert.equal(wholeNo.techniques.some((t) => t.id === 'strong-ring'), false, 'whole-board without links: no 2-cell ring noise')
  // 数对（隐性数对）同删数
  rr = runLogicTool(stR, 'subsets', { strictSelection: true, selection: ['r2c6', 'r9c4'], selectedCandidates: [], ...annR })
  assert.equal(rr.status, 'hit'); assert.ok(rr.matchedIds.includes('hidden-pair')); assert.deepEqual(sortedKeys(rr.eliminations), ['r1c8:2', 'r4c8:8'])

  // ② 异数环（AIC 环）：c5d1c3a9 选 r6c3:5 + r6c3:1 → 强-弱交替闭环
  //    r6c3:5 = r3c3:5 - r3c3:9 = r3c9:9 - r3c9:5 = r1c8:5 - r1c8:7 = r4c8:7 - r4c1:7 = r5c1:7 - r5c1:1 = r6c3:1 - r6c3:5
  //    异色 → 删 r6c3:2、r6c3:9（+ r4c6:7、r5c1:8）
  const ring2 = JSON.parse(fs.readFileSync(new URL('./fixtures/r33-ring2-state.json', import.meta.url), 'utf8'))
  const stR2 = { variant: 'classic', values: ring2.values, candidates: ring2.candidates, links: [], candColors: ring2.candColors, twoNets: ring2.twoNets }
  rr = runLogicTool(stR2, 'rings', { strictSelection: true, selectedCandidates: ['r6c3:5', 'r6c3:1'] })
  assert.equal(rr.status, 'hit', 'AIC ring r6c3:5+r6c3:1 → hit')
  assert.ok(rr.matchedIds.includes('aic-ring'), 'aic-ring detected: ' + rr.matchedIds.join(','))
  assert.ok(rr.matchedNames.includes('异数环'), rr.matchedNames.join(','))
  assert.deepEqual(sortedKeys(rr.eliminations), ['r4c6:7', 'r5c1:8', 'r6c3:2', 'r6c3:9'], 'AIC ring eliminations')
  assert.ok(/异数环（AIC 环/.test(rr.explanation) && /r6c3 5 .* r3c3 5/.test(rr.explanation) && /r6c3 1/.test(rr.explanation), rr.explanation.slice(0, 260))
  // 把待删候选 r6c3:2 也选进来（冗余）→ 仍命中，同删数
  rr = runLogicTool(stR2, 'rings', { strictSelection: true, selectedCandidates: ['r6c3:5', 'r6c3:1', 'r6c3:2'] })
  assert.equal(rr.status, 'hit'); assert.ok(rr.matchedIds.includes('aic-ring')); assert.deepEqual(sortedKeys(rr.eliminations), ['r4c6:7', 'r5c1:8', 'r6c3:2', 'r6c3:9'])
  // 选两个待删候选 r6c3:2+r6c3:9（不在环上）→ 不报异数环、不硬删
  rr = runLogicTool(stR2, 'rings', { strictSelection: true, selectedCandidates: ['r6c3:2', 'r6c3:9'] })
  assert.equal(rr.status, 'inert'); assert.equal(rr.matchedIds.includes('aic-ring'), false); assert.deepEqual(rr.eliminations, [])

  // ③ Nx55 第 16 步：选整条 X链 6 格（r1c8,r2c5,r2c9,r4c8,r5c2,r5c5）→ 必须报 X链并删 r4c1:4；
  //    修复前 XY链 因 r4c8（X链模式格）是它的待删格而 elimExp=1 压过 X链 covExp=6 → 整条 X链被丢弃。
  const nx55 = JSON.parse(fs.readFileSync(new URL('./fixtures/r33-nx55-xchain-step.json', import.meta.url), 'utf8'))
  rr = runLogicTool(nx55.state, 'chains', { strictSelection: true, selection: nx55.cells })
  assert.equal(rr.status, 'hit'); assert.ok(rr.matchedIds.includes('x-chain'), 'X链 kept (not replaced by XY链): ' + rr.matchedIds.join(',') + ' / ' + rr.matchedNames.join(','))
  assert.ok(sortedKeys(rr.eliminations).includes('r4c1:4'), 'X链 elimination r4c1:4 not lost: ' + sortedKeys(rr.eliminations).join(','))
  assert.ok(rr.explanation.includes('数字 4 的候选链 r5c2 → r5c5 → r2c5 → r2c9 → r1c8 → r4c8'), rr.explanation.slice(0, 180))
  // 同一步只选 X链 节点里 2 格（旧行为也可命中 X链？至少不报错）；r4c1:4 保留
  rr = runLogicTool(nx55.state, 'chains', { strictSelection: true, selection: ['r5c2', 'r5c5'] })
  assert.equal(rr.status, 'hit'); assert.ok(rr.matchedIds.includes('x-chain')); assert.ok(sortedKeys(rr.eliminations).includes('r4c1:4'))
}


/* ===== 续四十五（12-30 16:06 用户 Nx65 fd534ac9）：同格非双值格 AIC / 异数环；同盘再点一致 ===== */
{
  const nx65 = JSON.parse(fs.readFileSync(new URL('./fixtures/r46-nx65-fd534ac9.json', import.meta.url), 'utf8'))
  const st = { variant: 'classic', values: nx65.values, candidates: nx65.candidates, twoNets: nx65.twoNets || {} }
  // ① 选 r8c6:1 + r8c6:4（同格 3 候选的非双值格）：数链 → 异数链（AIC），删格内其它候选 r8c6:6
  let r = runLogicTool(st, 'chains', { strictSelection: true, selection: ['r8c6'], selectedCandidates: ['r8c6:1', 'r8c6:4'] })
  assert.equal(r.status, 'hit', 'same-cell non-bivalue AIC must hit: ' + r.status + ' ' + r.matchedNames.join(','))
  assert.deepEqual(r.matchedNames, ['异数链'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r8c6:6'])
  assert.equal(r.patternCells.length, 5, 'AIC pattern cells: ' + r.patternCells.join(','))
  assert.equal((r.chainPreview && r.chainPreview.links || []).length, 7, 'AIC preview links 7')
  // ② 同选区点数环 → 异数环（AIC 环），而不是 inert X环；含 r8c6:6（并删 r1c6:6、r7c6:1）
  r = runLogicTool(st, 'rings', { strictSelection: true, selection: ['r8c6'], selectedCandidates: ['r8c6:1', 'r8c6:4'] })
  assert.equal(r.status, 'hit', 'AIC ring must hit: ' + r.status + ' ' + r.matchedNames.join(','))
  assert.deepEqual(r.matchedNames, ['异数环'])
  assert.ok(sortedKeys(r.eliminations).includes('r8c6:6'), 'AIC ring eliminates r8c6:6: ' + sortedKeys(r.eliminations).join(','))
  assert.deepEqual(sortedKeys(r.eliminations), ['r1c6:6', 'r7c6:1', 'r8c6:6'])
  assert.equal(r.patternCells.length, 5)
  assert.equal((r.chainPreview && r.chainPreview.links || []).length, 8, 'AIC ring preview links 8')
  // ③ 双值格同格两候选不被 AIC 抢答（r4c4:3+r4c4:9 仍不是 AIC/异数环；R22 语义保留）
  const ring = JSON.parse(fs.readFileSync(new URL('./fixtures/r22-nx55-ring.json', import.meta.url), 'utf8'))
  const rr = runLogicTool(ring, 'rings', { strictSelection: true, selectedCandidates: ['r4c4:3', 'r4c4:9'] })
  assert.equal(rr.status, 'inert'); assert.deepEqual(rr.matchedNames, ['X环', '强链环'])
  assert.equal(runLogicTool(ring, 'chains', { strictSelection: true, selectedCandidates: ['r4c4:3', 'r4c4:9'] }).status, 'miss')
}

/* ===== 续四十七（12-30 18:38 用户 Nx66 e02ab181）：数字 4 带鳍三剑鱼——只选鱼身（漏两片鳍）仍命中删 r2c5:4 ===== */
{
  const nx66 = JSON.parse(fs.readFileSync(new URL('./fixtures/r47-nx66-fish.json', import.meta.url), 'utf8'))
  const st = { variant: 'classic', values: nx66.values, candidates: nx66.candidates }
  const base = ['r2c6', 'r2c8', 'r5c4', 'r5c8', 'r8c4', 'r8c6']
  const opts = { strictSelection: true, includeInert: true, autoCandidates: 'none', selectedCandidates: [] }
  // ① 用户实际选区（8 格：6 鱼身 + r3c7 + 已填 r9c9）→ 带鳍三剑鱼（第 4/6/8 列盖第 2/5/8 行，鳍 r1c6/r3c6 在第 2 宫）删 r2c5:4
  let r = runLogicTool(st, 'fish', Object.assign({}, opts, { selection: nx66.selection }))
  assert.equal(r.status, 'hit', 'Nx66 user selection must hit finned swordfish: ' + r.status + ' ' + r.matchedNames.join(','))
  assert.deepEqual(r.matchedIds, ['finned-swordfish'])
  assert.deepEqual(r.matchedNames, ['带鳍三剑鱼'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r2c5:4'])
  assert.ok(/第 4、6、8 列/.test(r.explanation) && /r2c5:4/.test(r.explanation), r.explanation.slice(0, 200))
  assert.ok(r.patternCells.includes('r1c6') && r.patternCells.includes('r3c6') && r.patternCells.includes('r2c5') === false)
  // ② 只选鱼身 6 格（两片鳍 r1c6/r3c6 都没选）→ 同样命中并删 r2c5:4（旧版 missing=2 被拒 → inert 带鳍 X翼无删数）
  r = runLogicTool(st, 'fish', Object.assign({}, opts, { selection: base }))
  assert.equal(r.status, 'hit', 'body-only selection must hit: ' + r.status + ' ' + r.matchedNames.join(','))
  assert.deepEqual(r.matchedIds, ['finned-swordfish'])
  assert.deepEqual(sortedKeys(r.eliminations), ['r2c5:4'])
  // ③ 只选 4 格（带鳍 X翼 inert）仍 inert、不误删（保留 R26/续二十二 inert 语义）
  r = runLogicTool(st, 'fish', Object.assign({}, opts, { selection: ['r2c8', 'r5c4', 'r5c8', 'r8c4'] }))
  assert.equal(r.status, 'inert'); assert.deepEqual(r.matchedIds, ['finned-x-wing']); assert.deepEqual(r.eliminations, [])
  // ④ 只选 2 格不凑整鱼（partial fish selection 不自动补全）
  r = runLogicTool(st, 'fish', Object.assign({}, opts, { selection: ['r2c6', 'r2c8'] }))
  assert.equal(r.status, 'miss', '2-cell partial selection must miss'); assert.deepEqual(r.eliminations, [])
}
console.log('web logic-tools: 10 groups / 24 aggregated tools / 38 techniques covered / 7 family keys (数对·数链·数环·翼·鱼·剩余·唯一解) / endpoint-only chains + rings separate + 宽容匹配/多选格 / X环·强链环·剩余 / 单数链·数对·带鳍鱼·唯一矩形 union + selection/inert/elsewhere / 带鳍鱼漏 1 格宽容 / strict candidate-selection (need-selection · 数对/鱼 full set · 数链/翼 endpoints · wrong digit/partial miss) OK')
