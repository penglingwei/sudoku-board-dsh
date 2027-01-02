import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  TECHNIQUES, getTechnique, normalizeTechniqueText, resolveTechniques, resolveTechniqueName, listTechniques,
  buildBoard, detectTechnique, matchTechniques, findAllTechniques, parseCell, parseCellList, makeOps, parseVibeQuote, stripVibeQuotes,
} from '../lib/techniques.mjs'

const candState = (candidates, values = {}) => ({ variant: 'classic', values, candidates })
const det = (state, name, opts = {}) => detectTechnique(state, name, { autoCandidates: 'none', ...opts })
const match = (state, text, opts = {}) => matchTechniques({ state, text, autoCandidates: 'none', ...opts })
const hasElim = (res, cell, digit) => res.eliminations.some((e) => e.cell === cell && e.digit === digit)
const patSet = (res, pattern) => {
  const got = res.patternCells.slice().sort().join(',')
  assert.equal(got, pattern.slice().sort().join(','), 'pattern cells: expected ' + pattern.join(',') + ' got ' + got)
}

/* --------------------------------------------------------------- catalog */

assert.ok(TECHNIQUES.length >= 40, 'catalog has at least 40 technique entries, got ' + TECHNIQUES.length)
assert.equal(new Set(TECHNIQUES.map((t) => t.id)).size, TECHNIQUES.length, 'technique ids are unique')
for (const t of TECHNIQUES) {
  assert.ok(t.id && t.en && t.zh, 'entry has id/en/zh: ' + JSON.stringify(t))
  assert.ok(Array.isArray(t.aliases) && t.aliases.length >= 2, t.id + ' has aliases')
  assert.ok(/^https:\/\/sudoku\.coach\/en\/learn\//.test(t.tutorial), t.id + ' tutorial URL')
  assert.ok(t.summary && t.summaryEn, t.id + ' has EN + 中文 summary')
}
// Official sudoku.coach EN / 中文 names (transClient/zh-cn.json)
assert.equal(getTechnique('x-wing').zh, 'X翼（二阶鱼）')
assert.equal(getTechnique('swordfish').zh, '剑鱼（三阶鱼）')
assert.equal(getTechnique('jellyfish').zh, '水母（四阶鱼）')
assert.equal(getTechnique('hidden-single').zh, '排除法')
assert.equal(getTechnique('naked-single').zh, '唯一余数')
assert.equal(getTechnique('hidden-pair').zh, '隐性数对')
assert.equal(getTechnique('naked-pair').zh, '显性数对')
assert.equal(getTechnique('naked-triple').zh, '显性三数组')
assert.equal(getTechnique('hidden-triple').zh, '隐性三数组')
assert.equal(getTechnique('locked-candidate').zh, '区块排除法')
assert.equal(getTechnique('skyscraper').zh, '摩天楼结构')
assert.equal(getTechnique('two-string-kite').zh, '双线风筝结构')
assert.equal(getTechnique('crane').zh, '起重机结构')
assert.equal(getTechnique('y-wing').zh, 'Y翼')
assert.equal(getTechnique('xyz-wing').zh, 'XYZ翼（弱化Y翼）')
assert.equal(getTechnique('w-wing').zh, 'W翼')
assert.equal(getTechnique('empty-rectangle').zh, '空矩形')
assert.equal(getTechnique('simple-coloring').zh, '基础染色')
assert.equal(getTechnique('x-chain').zh, 'X链（同数链）')
assert.equal(getTechnique('xy-chain').zh, 'XY链（进阶Y翼）')
assert.equal(getTechnique('aic').zh, '标准链（AIC）')
assert.ok(getTechnique('bug-plus-one').zh.includes('全双值坟墓'))
assert.equal(getTechnique('unique-rectangle-1').zh, '第一类唯一矩形')

assert.equal(parseCell('r5c9'), 'r5c9')
assert.equal(parseCell('a1'), 'r1c1')
assert.equal(parseCell('i9'), 'r9c9')
assert.deepEqual(parseCellList('r1c1, b2；r3c3'), ['r1c1', 'r2c2', 'r3c3'])
assert.equal(normalizeTechniqueText('X-Wing（二阶鱼）'), 'xwing二阶鱼')

// User's vibe sentence: 三剑鱼 → Swordfish, 三数对 → Naked Triple; generic "排除" is NOT 排除法.
const userVibe = resolveTechniques('使用三剑鱼、组成了三数对（排除其它格子候选数）')
assert.deepEqual(userVibe.unique.map((t) => t.id), ['swordfish', 'naked-triple'], 'user vibe resolves to Swordfish + Naked Triple')
assert.deepEqual(userVibe.unique[0].matchedTerms, ['三剑鱼'])
assert.deepEqual(userVibe.unique[1].matchedTerms, ['三数对'])
assert.equal(resolveTechniques('排除其它格子候选数').unique.length, 0, 'bare “排除” is not a technique name')
assert.equal(resolveTechniques('用排除法找唯一余数').unique.map((t) => t.id).sort().join(','), 'hidden-single,naked-single')

const nameCases = [
  ['X-Wing', 'x-wing'], ['X翼', 'x-wing'], ['二阶鱼', 'x-wing'], ['X翼（二阶鱼）', 'x-wing'],
  ['Swordfish', 'swordfish'], ['剑鱼', 'swordfish'], ['三剑鱼', 'swordfish'], ['三阶鱼', 'swordfish'],
  ['Jellyfish', 'jellyfish'], ['水母', 'jellyfish'], ['四阶鱼', 'jellyfish'],
  ['带鳍X翼', 'finned-x-wing'], ['退化剑鱼', 'finned-swordfish'], ['带鳍水母', 'finned-jellyfish'],
  ['Skyscraper', 'skyscraper'], ['摩天楼', 'skyscraper'], ['双线风筝', 'two-string-kite'], ['起重机', 'crane'],
  ['Y-Wing', 'y-wing'], ['XY-Wing', 'y-wing'], ['XY翼', 'y-wing'], ['XYZ-Wing', 'xyz-wing'], ['W-Wing', 'w-wing'],
  ['WXYZ-Wing', 'wxyz-wing'], ['空矩形', 'empty-rectangle'], ['基础染色', 'simple-coloring'],
  ['X-Chain', 'x-chain'], ['X链', 'x-chain'], ['XY-Chain', 'xy-chain'], ['XY链', 'xy-chain'],
  ['3D Medusa', '3d-medusa'], ['AIC', 'aic'], ['标准链', 'aic'], ['强制链', 'forcing-chain'], ['西尾强制链', 'nishio'],
  ['Hidden Single', 'hidden-single'], ['排除法', 'hidden-single'], ['排除法（宫）', 'hidden-single-box'], ['排除法（行列）', 'hidden-single-line'],
  ['Hidden Single (Line)', 'hidden-single-line'], ['Naked Single', 'naked-single'], ['唯一余数', 'naked-single'],
  ['Hidden Pair', 'hidden-pair'], ['隐性数对', 'hidden-pair'], ['Naked Pair', 'naked-pair'], ['显性数对', 'naked-pair'], ['数对', 'naked-pair'],
  ['显性三数组', 'naked-triple'], ['三数对', 'naked-triple'], ['隐性四数组', 'hidden-quad'], ['四数对', 'naked-quad'],
  ['区块排除法', 'locked-candidate'], ['区块', 'locked-candidate'], ['Pointing', 'locked-candidate'],
  ['Unique Rectangle', 'unique-rectangle'], ['唯一矩形', 'unique-rectangle'], ['第一类唯一矩形', 'unique-rectangle-1'], ['UR1', 'unique-rectangle-1'],
  ['第二类唯一矩形', 'unique-rectangle-2'], ['BUG+1', 'bug-plus-one'], ['BUG', 'bug-plus-one'],
]
for (const [name, id] of nameCases) {
  const got = resolveTechniqueName(name).map((t) => t.id)
  assert.ok(got.includes(id), `resolveTechniqueName(${JSON.stringify(name)}) should include ${id}, got ${JSON.stringify(got)}`)
}
assert.ok(listTechniques('wing').some((t) => t.id === 'y-wing'))
assert.ok(listTechniques('剑鱼').some((t) => t.id === 'swordfish'))

/* --------------------------------------------------------------- singles */

{
  const values = {}
  for (let c = 1; c <= 8; c += 1) values['r1c' + c] = c
  const r = det(candState({ r1c9: [9] }, values), 'last-digit')
  assert.equal(r.matched, true)
  assert.deepEqual(r.placements, [{ cell: 'r1c9', digit: 9 }])
  assert.deepEqual(r.ops, [{ op: 'fill', cell: 'r1c9', digit: 9 }])
  assert.ok(/最后数/.test(r.matches[0].explanation))
}
{
  const r = det(candState({ r1c1: [4], r5c5: [4] }), 'hidden-single')
  assert.equal(r.matched, true)
  assert.deepEqual(r.placements.map((p) => p.cell + '=' + p.digit).sort(), ['r1c1=4', 'r5c5=4'])
  const boxOnly = det(candState({ r1c1: [4], r5c5: [4] }), 'hidden-single-box')
  assert.deepEqual(boxOnly.placements.map((p) => p.cell + '=' + p.digit).sort(), ['r1c1=4', 'r5c5=4'])
  assert.ok(boxOnly.matches.every((m) => m.units.every((u) => u.kind === 'box')))
  const lineOnly = det(candState({ r1c1: [4], r5c5: [4] }), 'hidden-single-line')
  assert.ok(lineOnly.matches.every((m) => m.units.every((u) => u.kind !== 'box')))
}
{
  const r = det(candState({ r1c1: [4] }), 'naked-single')
  assert.deepEqual(r.placements, [{ cell: 'r1c1', digit: 4 }])
  assert.ok(/唯一余数/.test(r.matches[0].explanation))
}

/* --------------------------------------------------------------- subsets */

{
  const r = det(candState({ r1c1: [1, 2], r1c2: [1, 2], r1c3: [1, 2, 3] }), 'naked-pair')
  assert.equal(r.matched, true)
  patSet(r, ['r1c1', 'r1c2'])
  assert.ok(hasElim(r, 'r1c3', 1) && hasElim(r, 'r1c3', 2), 'naked pair removes 1,2 from r1c3')
  assert.ok(!hasElim(r, 'r1c3', 3))
}
{
  const r = det(candState({ r1c1: [1, 2, 3], r1c2: [1, 2, 4], r1c3: [3, 4] }), 'hidden-pair')
  assert.equal(r.matched, true)
  patSet(r, ['r1c1', 'r1c2'])
  assert.ok(hasElim(r, 'r1c1', 3) && hasElim(r, 'r1c2', 4), 'hidden pair removes extras 3,4')
  assert.ok(!hasElim(r, 'r1c1', 1) && !hasElim(r, 'r1c1', 2))
}
{
  const r = det(candState({ r1c1: [1, 2], r1c2: [2, 3], r1c3: [1, 3], r1c4: [1, 2, 3, 4] }), 'naked-triple')
  assert.equal(r.matched, true)
  patSet(r, ['r1c1', 'r1c2', 'r1c3'])
  assert.ok(hasElim(r, 'r1c4', 1) && hasElim(r, 'r1c4', 2) && hasElim(r, 'r1c4', 3), 'naked triple removes 1,2,3 from r1c4')
  assert.ok(!hasElim(r, 'r1c4', 4))
}
{
  const r = det(candState({ r1c1: [1, 2], r1c2: [2, 3], r1c3: [3, 4], r1c4: [1, 4], r1c5: [1, 2, 3, 4, 5] }), 'naked-quad')
  assert.equal(r.matched, true)
  patSet(r, ['r1c1', 'r1c2', 'r1c3', 'r1c4'])
  assert.ok([1, 2, 3, 4].every((d) => hasElim(r, 'r1c5', d)) && !hasElim(r, 'r1c5', 5))
}
{
  const r = det(candState({ r1c1: [1, 2, 4], r1c2: [1, 3, 5], r1c3: [2, 3, 6], r1c4: [4, 5, 6] }), 'hidden-triple')
  assert.equal(r.matched, true)
  const triple123 = r.matches.find((m) => m.patternCells.slice().sort().join(',') === ['r1c1', 'r1c2', 'r1c3'].join(','))
  assert.ok(triple123, 'hidden triple {1,2,3} in r1c1/r1c2/r1c3 found; matches: ' + r.matches.map((m) => m.patternCells.join('+')).join(' | '))
  assert.deepEqual(triple123.eliminations, [{ cell: 'r1c1', digit: 4 }, { cell: 'r1c2', digit: 5 }, { cell: 'r1c3', digit: 6 }])
  // Note: {3,5,6} in r1c2/r1c3/r1c4 is another valid hidden triple on this fixture.
  const triple356 = r.matches.find((m) => m.patternCells.slice().sort().join(',') === ['r1c2', 'r1c3', 'r1c4'].join(','))
  assert.ok(triple356, 'the second valid hidden triple {3,5,6} is also reported')
}
{
  const r = det(candState({ r1c1: [1, 2, 5], r1c2: [1, 2, 6], r1c3: [3, 4, 7], r1c4: [3, 4, 8] }), 'hidden-quad')
  assert.equal(r.matched, true)
  patSet(r, ['r1c1', 'r1c2', 'r1c3', 'r1c4'])
  assert.ok(['r1c1:5', 'r1c2:6', 'r1c3:7', 'r1c4:8'].every((k) => r.eliminations.some((e) => e.cell + ':' + e.digit === k)))
}
{
  const r = det(candState({ r1c1: [1, 2], r1c2: [1, 2, 3] }), 'hidden-groups')
  assert.equal(r.matched, true)
  const ids = new Set(r.matches.map((m) => m.technique.id))
  assert.ok(ids.has('hidden-groups'))
}

{
  // Closed ("inert") naked triple: r4c8 {1,8,9}, r5c8 {8,9}, r6c8 {1,8} in column 8 and box 6.
  // The three cells form a valid naked triple, but no other cell in those units has 1/8/9 → nothing to eliminate.
  const state = candState({ r4c8: [1, 8, 9], r5c8: [8, 9], r6c8: [1, 8] })
  const sel = ['r4c8', 'r5c8', 'r6c8']
  assert.equal(det(state, 'naked-triple').matched, false, 'without a selection, an inert subset is not reported as an active match')
  assert.equal(det(state, 'hidden-triple').matched, false, 'inert hidden triple is also filtered without a selection')
  const d = det(state, 'naked-triple', { selection: sel })
  assert.equal(d.matched, true, 'selected closed triple still counts as the named technique')
  assert.equal(d.inert, true)
  assert.deepEqual(d.eliminations, [])
  assert.deepEqual(d.ops, [], 'inert pattern produces no ops')
  patSet(d, sel)
  assert.ok(d.matches.every((m) => m.inert === true))
  assert.ok(/成立/.test(d.matches[0].explanation) && /无可排除项|无需排除/.test(d.matches[0].explanation), 'explanation says it holds but there is nothing to eliminate')
  const h = det(state, 'hidden-triple', { selection: sel })
  assert.equal(h.matched, true)
  assert.equal(h.inert, true)
  assert.deepEqual(h.ops, [])
  const m = match(state, '三数对', { selection: sel })
  assert.equal(m.matched, true)
  assert.equal(m.inert, true)
  assert.equal(m.allNamedMatched, true)
  assert.equal(m.selectionMatched, true)
  assert.deepEqual(m.matchedTechniques.map((t) => t.id), ['naked-triple'])
  assert.equal(m.matchedTechniques[0].inert, true)
  assert.deepEqual(m.patternCells.slice().sort(), sel.slice().sort())
  assert.deepEqual(m.eliminations, [])
  assert.deepEqual(m.ops, [])
  assert.ok(/成立/.test(m.explanation) && /无可排除项|无需排除/.test(m.explanation))
  const allInert = findAllTechniques(state, { autoCandidates: 'none' })
  assert.ok(!allInert.techniques.some((t) => t.id === 'naked-triple'), 'find/findAll only report active patterns, never inert ones')

  // Selection coverage wins over an active instance elsewhere: selecting the closed triple must NOT apply
  // eliminations from an unrelated active triple in row 1.
  const state2 = candState({ r4c8: [1, 8, 9], r5c8: [8, 9], r6c8: [1, 8], r1c2: [2, 3, 4], r1c3: [2, 3, 4], r1c4: [2, 3, 4], r1c5: [2, 3] })
  const m2 = match(state2, '三数对', { selection: sel })
  assert.equal(m2.matched, true)
  assert.equal(m2.inert, true)
  assert.deepEqual(m2.ops, [], 'must not apply the active triple elsewhere when the selected cells form an inert instance')
  assert.ok(m2.allNamedMatched)
  // Without a selection, the active instance elsewhere is what gets reported.
  const m2NoSel = match(state2, '三数对')
  assert.equal(m2NoSel.matched, true)
  assert.equal(m2NoSel.inert, false)
  assert.ok(m2NoSel.ops.length > 0, 'no selection → active pattern elsewhere provides ops')
}

/* ------------------------------------------------------- locked candidate */

{
  const r = det(candState({ r1c1: [7], r1c2: [7], r1c4: [7] }), 'locked-candidate')
  assert.equal(r.matched, true)
  assert.ok(hasElim(r, 'r1c4', 7), 'pointing: box 1 7s in row 1 removes r1c4:7')
  assert.equal(r.matches[0].kind, 'locked-pointing')
  assert.equal(r.matches[0].digit, 7)
}
{
  const r = det(candState({ r2c1: [7], r2c2: [7], r3c1: [7] }), 'locked-candidate')
  assert.equal(r.matched, true)
  assert.ok(hasElim(r, 'r3c1', 7), 'claiming: row 2 7s in box 1 removes r3c1:7')
  assert.equal(r.matches[0].kind, 'locked-claiming')
}

/* ---------------------------------------------------------------- fish */

{
  const state = candState({ r1c2: [5], r1c4: [5], r3c2: [5], r3c4: [5], r2c2: [5], r5c4: [5] })
  const r = det(state, 'x-wing')
  assert.equal(r.matched, true)
  patSet(r, ['r1c2', 'r1c4', 'r3c2', 'r3c4'])
  assert.ok(hasElim(r, 'r2c2', 5) && hasElim(r, 'r5c4', 5), 'X-Wing removes 5 from cover columns outside base rows')
  assert.ok(/X翼/.test(r.matches[0].explanation))
  assert.deepEqual(r.ops, [{ op: 'removeCandidates', cells: ['r2c2', 'r5c4'], digits: [5] }])
}
{
  const cands = {}
  for (const r of [1, 4, 7]) for (const c of [2, 4, 6]) cands['r' + r + 'c' + c] = [5]
  cands.r2c2 = [5]; cands.r5c4 = [5]; cands.r8c6 = [5]
  const r = det(candState(cands), 'swordfish')
  assert.equal(r.matched, true)
  assert.equal(r.patternCells.length, 9)
  assert.ok(hasElim(r, 'r2c2', 5) && hasElim(r, 'r5c4', 5) && hasElim(r, 'r8c6', 5), 'Swordfish removes 5 from cover columns')
  assert.ok(/剑鱼/.test(r.matches[0].explanation))
  assert.equal(det(candState(cands), 'x-wing').matched, false, 'a 3x3 swordfish is not an X-Wing')
}
{
  const cands = {}
  for (const r of [1, 3, 5, 7]) for (const c of [2, 4, 6, 8]) cands['r' + r + 'c' + c] = [5]
  cands.r2c2 = [5]; cands.r4c4 = [5]; cands.r6c6 = [5]; cands.r8c8 = [5]
  const r = det(candState(cands), 'jellyfish')
  assert.equal(r.matched, true)
  assert.equal(r.patternCells.length, 16)
  assert.ok(['r2c2:5', 'r4c4:5', 'r6c6:5', 'r8c8:5'].every((k) => r.eliminations.some((e) => e.cell + ':' + e.digit === k)))
  assert.ok(/水母/.test(r.matches[0].explanation))
}
{
  const state = candState({ r1c2: [5], r1c3: [5], r1c4: [5], r3c2: [5], r3c4: [5], r2c2: [5] })
  const r = det(state, 'finned-x-wing')
  assert.equal(r.matched, true)
  const rowMatch = r.matches.find((m) => m.fins && m.fins.length === 1 && m.fins[0] === 'r1c3')
  assert.ok(rowMatch, 'row-oriented finned X-Wing with fin r1c3 found; matches: ' + JSON.stringify(r.matches.map((m) => m.fins)))
  patSet(rowMatch, ['r1c2', 'r1c3', 'r1c4', 'r3c2', 'r3c4'])
  assert.ok(rowMatch.eliminations.some((e) => e.cell === 'r2c2' && e.digit === 5), 'finned X-Wing removes 5 from the fin box ∩ cover column (r2c2)')
  assert.equal(rowMatch.finBox, 1)
  assert.ok(/带鳍/.test(rowMatch.explanation))
  // Column-oriented orientation of the same pattern is also valid: fin r2c2 eliminates r1c3.
  const colMatch = r.matches.find((m) => m.fins && m.fins.length === 1 && m.fins[0] === 'r2c2')
  assert.ok(colMatch, 'column-oriented finned X-Wing with fin r2c2 found')
  assert.ok(colMatch.eliminations.some((e) => e.cell === 'r1c3' && e.digit === 5), 'column-oriented finned X-Wing eliminates r1c3:5')
}
{
  const cands = {}
  for (const r of [1, 4, 7]) for (const c of [2, 4, 6]) cands['r' + r + 'c' + c] = [5]
  cands.r1c3 = [5] // fin in box 1
  cands.r2c2 = [5] // target in box 1 ∩ col 2
  cands.r5c4 = [5] // cover col 4 but box 5 ≠ fin box → must NOT be eliminated
  const r = det(candState(cands), 'finned-swordfish')
  assert.equal(r.matched, true)
  assert.ok(hasElim(r, 'r2c2', 5), 'finned Swordfish removes 5 from fin box ∩ cover line')
  assert.ok(!hasElim(r, 'r5c4', 5), 'finned Swordfish must not eliminate outside the fin box')
  assert.deepEqual(r.matches[0].fins, ['r1c3'])
}
{
  const cands = {}
  for (const r of [1, 3, 5, 7]) for (const c of [2, 4, 6, 8]) cands['r' + r + 'c' + c] = [5]
  cands.r1c3 = [5]
  cands.r2c2 = [5]
  cands.r4c4 = [5]
  const r = det(candState(cands), 'finned-jellyfish')
  assert.equal(r.matched, true)
  assert.ok(hasElim(r, 'r2c2', 5))
  assert.ok(!hasElim(r, 'r4c4', 5), 'finned Jellyfish only eliminates inside the fin box')
}

/* -------------------------------------------- single-digit 3-link patterns */

const skyCands = { r8c3: [5], r8c7: [5], r2c3: [5], r3c7: [5], r2c9: [5], r3c2: [5] }
{
  const r = det(candState(skyCands), 'skyscraper')
  assert.equal(r.matched, true)
  // Row-oriented skyscraper: floor r8c3/r8c7, walls col3 + col7, roofs r2c3/r3c7.
  const floorRow = r.matches.find((m) => m.patternCells.slice().sort().join(',') === ['r2c3', 'r3c7', 'r8c3', 'r8c7'].join(','))
  assert.ok(floorRow, 'row-oriented skyscraper found; matches: ' + r.matches.map((m) => m.patternCells.join('+')).join(' | '))
  assert.ok(floorRow.eliminations.some((e) => e.cell === 'r2c9' && e.digit === 5), 'skyscraper eliminates r2c9:5 (sees roof r2c3 by row, r3c7 by box)')
  assert.ok(floorRow.eliminations.some((e) => e.cell === 'r3c2' && e.digit === 5), 'skyscraper eliminates r3c2:5 (sees roof r3c7 by row, r2c3 by box)')
  assert.ok(/摩天楼/.test(floorRow.explanation))
  // Column-oriented orientation is also valid here: floor r2c3/r8c3, walls row2 + row8, roofs r2c9/r8c7 → eliminates r3c7:5.
  const floorCol = r.matches.find((m) => m.patternCells.slice().sort().join(',') === ['r2c3', 'r2c9', 'r8c3', 'r8c7'].join(','))
  assert.ok(floorCol, 'column-oriented skyscraper found')
  assert.ok(floorCol.eliminations.some((e) => e.cell === 'r3c7' && e.digit === 5), 'column-oriented skyscraper eliminates r3c7:5')
  assert.equal(det(candState(skyCands), 'x-wing').matched, false)
}
const kiteCands = { r1c1: [5], r1c4: [5], r2c6: [5], r5c6: [5], r5c1: [5] }
{
  const r = det(candState(kiteCands), 'two-string-kite')
  assert.equal(r.matched, true)
  assert.ok(hasElim(r, 'r5c1', 5), 'kite eliminates r5c1:5 (sees end r1c1 by col, r5c6 by row)')
  assert.deepEqual(r.eliminations, [{ cell: 'r5c1', digit: 5 }])
  assert.ok(/双线风筝/.test(r.matches[0].explanation))
}
{
  const r = det(candState(skyCands), 'x-chain')
  assert.equal(r.matched, true)
  assert.ok(hasElim(r, 'r2c9', 5) && hasElim(r, 'r3c2', 5), 'X-Chain (strong-weak-strong) finds the skyscraper chain')
  assert.ok(r.matches.some((m) => m.links && m.links.length === 3))
  assert.ok(/三链强-弱-强|五链/.test(r.matches[0].explanation))
}

/* ---------------------------------------------------------------- wings */

const yWingState = candState({ r1c1: [1, 2], r1c2: [1, 3], r2c1: [2, 3], r2c2: [3] })
{
  const r = det(yWingState, 'y-wing')
  assert.equal(r.matched, true)
  assert.equal(r.digit, 3)
  patSet(r, ['r1c1', 'r1c2', 'r2c1'])
  assert.ok(hasElim(r, 'r2c2', 3), 'Y-Wing eliminates common candidate 3 from cells seeing both wings')
  assert.ok(/Y翼/.test(r.matches[0].explanation))
  assert.equal(det(candState({ r1c1: [1, 2, 3], r1c2: [1, 3], r2c1: [2, 3], r2c2: [3] }), 'y-wing').matched, false, 'a trivalue pivot is not a Y-Wing')
}
{
  const r = det(candState({ r1c1: [1, 2, 3], r1c2: [1, 3], r2c1: [2, 3], r2c2: [3] }), 'xyz-wing')
  assert.equal(r.matched, true)
  assert.equal(r.digit, 3)
  patSet(r, ['r1c1', 'r1c2', 'r2c1'])
  assert.ok(hasElim(r, 'r2c2', 3), 'XYZ-Wing eliminates common candidate 3 from cells seeing pivot + both wings')
  assert.ok(/XYZ翼/.test(r.matches[0].explanation))
  assert.equal(det(yWingState, 'xyz-wing').matched, false, 'a bivalue pivot is not an XYZ-Wing')
}
{
  // 续五十一（2027-01-02 11:07 用户「各种翼可能都有问题哦，你都排查一下」）：惰性 Y 翼 / XYZ 翼（成立但无可删）
  // 与 W 翼 / WXYZ 翼一致：只有 includeInert 才报；默认 / find 仍只取 active。
  const yInert = candState({ r1c1: [1, 2], r1c2: [1, 3], r1c3: [2, 3] })
  const y1 = det(yInert, 'y-wing', { includeInert: true })
  assert.equal(y1.matched, true, 'inert Y-Wing with includeInert:true')
  assert.equal(y1.inert, true, 'inert Y-Wing flagged inert')
  assert.deepEqual(y1.eliminations, [])
  assert.ok(y1.matches.every((m) => m.inert === true && /成立但无可排除/.test(m.explanation)))
  assert.equal(det(yInert, 'y-wing').matched, false, 'inert Y-Wing is not reported without includeInert')
  const xInert = candState({ r1c1: [1, 2, 3], r1c2: [1, 3], r1c3: [2, 3] })
  const x1 = det(xInert, 'xyz-wing', { includeInert: true })
  assert.equal(x1.matched, true, 'inert XYZ-Wing with includeInert:true')
  assert.equal(x1.inert, true, 'inert XYZ-Wing flagged inert')
  assert.deepEqual(x1.eliminations, [])
  assert.ok(x1.matches.every((m) => m.inert === true && /成立但无可排除/.test(m.explanation)))
  assert.equal(det(xInert, 'xyz-wing').matched, false, 'inert XYZ-Wing is not reported without includeInert')
}
{
  const state = candState({ r1c1: [1, 2], r7c9: [1, 2], r1c5: [1], r7c5: [1], r7c1: [2], r1c9: [2] })
  const r = det(state, 'w-wing')
  assert.equal(r.matched, true)
  assert.equal(r.digit, 2)
  assert.ok(hasElim(r, 'r7c1', 2) && hasElim(r, 'r1c9', 2), 'W-Wing eliminates the other candidate 2 from cells seeing both bivalue cells')
  assert.ok(/W翼/.test(r.matches[0].explanation))
}
{
  // 续四十九（12-31 17:07 用户 Nx73 反馈「W-Wings 没识别出来」）：
  // 成立但无可删的惰性 W 翼不再被丢弃（与 WXYZ翼 / 带鳍鱼 / 环一致）：默认/下一步提示/find 仍只取 active；
  // includeInert 或选区命中时返回 inert 匹配 + 「成立但无可排除」说明。
  const inertState = candState({ r1c1: [1, 2], r7c9: [1, 2], r1c5: [1], r7c5: [1] })
  assert.equal(det(inertState, 'w-wing').matched, false, '默认（不要求 inert / 无选区）不把惰性 W 翼当 active')
  const r = det(inertState, 'w-wing', { includeInert: true })
  assert.equal(r.matched, true)
  assert.equal(r.inert, true)
  assert.deepEqual(r.eliminations, [])
  assert.equal(r.matches.length, 1)
  patSet(r, ['r1c1', 'r7c9', 'r1c5', 'r7c5'])
  assert.ok(/W翼/.test(r.matches[0].explanation) && /无可排除/.test(r.matches[0].explanation), 'inert 说明带「成立但无可排除」')
  const sel = det(inertState, 'w-wing', { selection: ['r1c1', 'r7c9'] })
  assert.equal(sel.matched, true)
  assert.equal(sel.inert, true)
  // Nx73 盘面同形：r1c6/r7c8 都是 {4,7}，7 的强链 r2c4–r7c4；共同可见格 r1c8/r7c6 已填 → 无可删。
  const nx73 = candState({ r1c6: [4, 7], r7c8: [4, 7], r2c4: [3, 4, 7], r7c4: [3, 4, 7] }, { r1c8: 1, r7c6: 5 })
  const r2 = det(nx73, 'w-wing', { includeInert: true })
  assert.equal(r2.matched, true)
  assert.equal(r2.inert, true)
  assert.deepEqual(r2.eliminations, [])
  patSet(r2, ['r1c6', 'r7c8', 'r2c4', 'r7c4'])
  assert.ok(/r1c8、r7c6/.test(r2.matches[0].explanation), 'inert 说明列出无候选可放的其他共同可见格')
  // fast-think / match：选 r1c6+r7c8 → 命中惰性 W 翼；选 r1c7+r7c8（只擦到 r7c8）→ 不算命中（在别处，不误报成立）。
  const mHit = match(nx73, 'W-Wing', { selection: ['r1c6', 'r7c8'] })
  assert.equal(mHit.matched, true)
  assert.equal(mHit.matchedTechniques[0].inert, true)
  assert.deepEqual(mHit.eliminations, [])
  assert.deepEqual(mHit.ops, [])
  const mMiss = match(nx73, 'W-Wing', { selection: ['r1c7', 'r7c8'] })
  assert.equal(mMiss.matched, false, 'r1c7+r7c8 不是 W 翼：match 不应报 inert 命中')
  assert.ok((mMiss.techniques[0].foundElsewhere || []).some((f) => f.patternCells.includes('r1c6')), 'foundElsewhere 指出真正的 W 翼在 r1c6+r7c8')
}

/* ------------------------------------------------------------- uniqueness */

{
  // UR1（2026-12-25 修）：三格恰为 pair {1,2}、第四格 r3c4 还有额外候选 3 →
  // 为避免致命矩形多解，r3c4 不能取 1/2，应删 pair {1,2}、保留额外候选 3（旧实现反转，误删 3）。
  const r = det(candState({ r1c1: [1, 2], r1c4: [1, 2], r3c1: [1, 2], r3c4: [1, 2, 3] }), 'unique-rectangle-1')
  assert.equal(r.matched, true)
  assert.deepEqual(r.eliminations, [{ cell: 'r3c4', digit: 1 }, { cell: 'r3c4', digit: 2 }])
  assert.ok(/第一类唯一矩形/.test(r.matches[0].explanation))
  assert.ok(!hasElim(r, 'r3c4', 3), 'UR1 不得删第四格的额外候选（那是唯一解）')
  // 真实盘面形状（bug 复现件，hunter-rare 2026-12-25 发现）：pair={2,4}，三格 {2,4}，第四格 r4c4 [1,2,4]；
  // 该格真解为 1。旧实现删 r4c4:1（真解）→ 路径必死；正确实现删 {2,4}、保留 1。
  const state = candState({ r3c4: [2, 4], r3c5: [2, 4], r4c5: [2, 4], r4c4: [1, 2, 4] })
  const rr = det(state, 'unique-rectangle-1')
  assert.equal(rr.matched, true)
  const ur = rr.matches.find((m) => m.kind === 'unique-rectangle-1' && m.patternCells.includes('r4c4') && m.pair.includes(4))
  assert.ok(ur, '应命中 r3c4/r3c5/r4c4/r4c5 的唯一矩形')
  assert.deepEqual(ur.eliminations, [{ cell: 'r4c4', digit: 2 }, { cell: 'r4c4', digit: 4 }])
  assert.ok(!hasElim(rr, 'r4c4', 1), 'UR1 不得删 r4c4:1（真解）')
  const generic = det(candState({ r1c1: [1, 2], r1c4: [1, 2], r3c1: [1, 2], r3c4: [1, 2, 3] }), 'unique-rectangle')
  assert.equal(generic.matched, true)
  assert.equal(generic.digit, null)
}
{
  const state = candState({ r1c1: [1, 2, 3], r1c4: [1, 2, 3], r3c1: [1, 2], r3c4: [1, 2], r1c7: [3] })
  const r = det(state, 'unique-rectangle-2')
  assert.equal(r.matched, true)
  assert.equal(r.digit, 3)
  assert.deepEqual(r.eliminations, [{ cell: 'r1c7', digit: 3 }])
  assert.ok(/第二类唯一矩形/.test(r.matches[0].explanation))
}
{
  // Complete BUG board: two disjoint valid solutions A and B, candidates {A[i], B[i]};
  // pivot r1c1 gets an extra candidate 3 → BUG+1 forces r1c1=3.
  const A = ['123456789', '456789123', '789123456', '234567891', '567891234', '891234567', '345678912', '678912345', '912345678']
  const cands = {}
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const a = Number(A[r][c]); const b = a === 9 ? 1 : a + 1
    cands['r' + (r + 1) + 'c' + (c + 1)] = [a, b]
  }
  cands.r1c1 = [1, 2, 3]
  const r = det(candState(cands), 'bug-plus-one')
  assert.equal(r.matched, true)
  assert.equal(r.digit, 3)
  assert.deepEqual(r.placements, [{ cell: 'r1c1', digit: 3 }])
  assert.ok(/BUG\+1/.test(r.matches[0].explanation))
  // Break the BUG condition (a second trivalue cell) → no match.
  cands.r5c5 = [...cands.r5c5, 7]
  assert.equal(det(candState(cands), 'bug-plus-one').matched, false, 'two trivalue cells is not BUG+1')
}

/* --------------------------------------------------------------- coloring */

{
  // A-B row1, B-C col4, C-D row2; B & D are both color 1 and share box 2 → color 1 false;
  // target T r3c5 sees C (color 0) and B/D (color 1) → eliminated too.
  const state = candState({ r1c1: [5], r1c4: [5], r2c4: [5], r2c6: [5], r3c5: [5] })
  const r = det(state, 'simple-coloring')
  assert.equal(r.matched, true)
  assert.equal(r.digit, 5)
  assert.ok(hasElim(r, 'r1c4', 5) && hasElim(r, 'r2c6', 5), 'same-colour peer conflict eliminates the whole false colour')
  assert.ok(hasElim(r, 'r3c5', 5), 'a candidate seeing both colours is eliminated')
  assert.ok(r.matches[0].colors && r.matches[0].colors.A && r.matches[0].colors.B)
  assert.ok(/基础染色/.test(r.matches[0].explanation))
}

/* --------------------------------------------------------------- XY-Chain */

{
  const state = candState({ r1c1: [1, 2], r1c3: [2, 3], r3c3: [3, 4], r3c5: [4, 1], r1c5: [1] })
  const r = det(state, 'xy-chain')
  assert.equal(r.matched, true)
  assert.equal(r.digit, 1)
  assert.ok(r.patternCells.includes('r1c1') && r.patternCells.includes('r3c5'))
  assert.ok(hasElim(r, 'r1c5', 1), 'XY-Chain eliminates 1 from the cell seeing both endpoints')
  assert.ok(/XY链/.test(r.matches[0].explanation))
  assert.ok(r.matches[0].chain.length >= 4)
}
{
  // 续五十（2027-01-01 19:41 用户 Nx76 `858a5812`「r2c3n8 和 r2c4n8 的数链没有找出来」）：
  // 同数字端点 XY链——旧版 dfs 在中间双值格的另一候选 == startDigit 时只 evaluate 收尾、不再延长：
  // r2c3{7,8}→r8c3{7,8} 时 other=8=startDigit（2 格链无删数）就停了，走不到 r8c5{7,8}→r7c4{3,7}→r2c4{3,8}。
  // 修后 r2c3:8 ↔ r2c4:8 经 r8c3/r8c5/r7c4 成 XY链 → 删共同可见的 8：r2c8:8、r2c9:8。
  const state = candState({ r2c3: [7, 8], r8c3: [7, 8], r8c5: [7, 8], r7c4: [3, 7], r2c4: [3, 8], r2c8: [8], r2c9: [8] })
  // 整盘（无选区）保持旧口径：不延长同数字端点链（不改 Nx73 7+ / SE 基线）
  const rNoSel = detectTechnique(state, 'xy-chain', { autoCandidates: 'none' })
  assert.equal(rNoSel.matched, false, 'no-selection XY-chain keeps old global behavior (no same-digit continuation)')
  // 有显式选区（用户点选两候选所在格）时启用同数字端点延长
  const r = detectTechnique(state, 'xy-chain', { autoCandidates: 'none', selectionCells: ['r2c3', 'r2c4'] })
  assert.equal(r.matched, true)
  assert.ok(hasElim(r, 'r2c8', 8) && hasElim(r, 'r2c9', 8), 'same-digit endpoint XY-chain eliminates r2c8:8 / r2c9:8: ' + r.eliminations.map((e) => e.cell + ':' + e.digit).join(','))
  const m = r.matches.find((x) => x.patternCells.includes('r2c3') && x.patternCells.includes('r2c4') && x.eliminations.some((e) => e.cell === 'r2c8' && e.digit === 8))
  assert.ok(m, 'r2c3:8 ↔ r2c4:8 XY-chain exists')
  assert.deepEqual(m.patternCells.slice().sort(), ['r2c3', 'r2c4', 'r7c4', 'r8c3', 'r8c5'])
  assert.match(m.explanation, /r2c3\[7,8\] → r8c3\[7,8\] → r8c5\[7,8\] → r7c4\[3,7\] → r2c4\[3,8\]/)
  // 同数字端点（全是双值格）仍归 XY链，不重复报成异数链（AIC 的 skip 口径不变）
  const m2 = match(state, 'XY链', { selection: ['r2c3', 'r2c4'] })
  assert.equal(m2.matched, true)
  assert.ok((m2.matchedTechniques || []).some((t) => t.id === 'xy-chain'))
  const m3 = match(state, 'XY链', {})
  assert.equal(m3.matched, false, 'match without selection keeps old global behavior')
}

/* --------------------------------------------------------------- dispatch */

{
  // Auto candidates: values only → empty r1c9 is the only cell of row 1 left → naked single 9.
  const values = {}
  for (let c = 1; c <= 8; c += 1) values['r1c' + c] = c
  const state = { variant: 'classic', values }
  const board = buildBoard(state)
  assert.equal(board.autoFilled.length, 73, 'missing candidates for 73 empty cells are auto-filled (row 1 has 8 placed digits)')
  assert.ok(board.warnings.some((w) => /auto-filled/.test(w)))
  const r = detectTechnique(state, 'naked-single')
  assert.equal(r.matched, true)
  assert.ok(r.placements.some((p) => p.cell === 'r1c9' && p.digit === 9))
  const boardNone = buildBoard(state, { autoCandidates: 'none' })
  assert.equal(boardNone.autoFilled.length, 0)
  assert.equal(boardNone.candidates.get('r1c9').size, 0)
}
{
  // Stale candidates are preserved + warned about; cleanCandidates removes them.
  const state = candState({ r1c2: [1, 2], r5c5: [8] }, { r1c1: 1, r5c4: 8 })
  const board = buildBoard(state, { autoCandidates: 'none' })
  assert.ok(board.stale.some((s) => s.cell === 'r5c5' && s.digits.includes(8)), 'candidate 8 at r5c5 conflicts with r5c4=8 and is flagged stale')
  assert.ok(board.warnings.some((w) => /stale candidates/.test(w)))
  assert.ok(board.candidates.get('r5c5').has(8), 'stale candidates are kept by default (user marks are preserved)')
  const cleaned = buildBoard(state, { autoCandidates: 'none', cleanCandidates: true })
  assert.ok(!cleaned.candidates.get('r5c5').has(8), 'cleanCandidates removes stale candidates')
}
{
  const chaos = { clues: { top: [1] }, values: {}, candidates: {} }
  const r = detectTechnique(chaos, 'x-wing', { autoCandidates: 'none' })
  assert.equal(r.matched, false)
  assert.ok(/chaos|classic/i.test(r.reason), 'chaos boards are rejected with a clear reason: ' + r.reason)
  const m = matchTechniques({ state: chaos, text: 'X-Wing', autoCandidates: 'none' })
  assert.equal(m.matched, false)
  assert.ok(m.errors.length > 0)
}
{
  const r = detectTechnique(candState({ r1c1: [1] }), 'no-such-technique', { autoCandidates: 'none' })
  assert.equal(r.matched, false)
  assert.ok(/unknown technique/.test(r.reason))
  const unsupported = detectTechnique(candState({ r1c1: [1] }), 'aic', { autoCandidates: 'none' })
  assert.equal(unsupported.matched, false)
  assert.equal(unsupported.supported, false)
  assert.ok(/catalogued/.test(unsupported.reason))
}

/* ------------------------------------------------------------ match / ops */

{
  const m = match(candState(skyCands), '使用摩天楼结构，排除其它候选数', { selection: ['r8c3', 'r8c7', 'r2c3', 'r3c7'] })
  assert.equal(m.matched, true)
  assert.deepEqual(m.matchedTechniques.map((t) => t.id), ['skyscraper'])
  assert.ok(hasElim(m, 'r2c9', 5) && hasElim(m, 'r3c2', 5))
  assert.equal(m.selectionMatched, true)
  assert.deepEqual(m.ops, [{ op: 'removeCandidates', cells: ['r2c9', 'r3c2'], digits: [5] }])
  assert.ok(m.explanation.includes('摩天楼'))
  assert.ok(m.namedTerms.includes('摩天楼结构'))
}
{
  // Wrong selection: the technique exists elsewhere but not on the selected cells → do NOT apply another instance.
  const m = match(candState(skyCands), '摩天楼', { selection: ['r1c1'] })
  assert.equal(m.matched, false)
  assert.equal(m.selectionMatched, false)
  assert.equal(m.techniques[0].selectionMatched, false)
  assert.ok(Array.isArray(m.techniques[0].foundElsewhere) && m.techniques[0].foundElsewhere.length > 0)
  assert.deepEqual(m.ops, [])
}
{
  // Named technique does not hold → matched false with a clear reason, no ops.
  const m = match(candState(skyCands), '使用三剑鱼排除')
  assert.equal(m.matched, false)
  assert.deepEqual(m.unmatchedTechniques.map((t) => t.id), ['swordfish'])
  assert.deepEqual(m.ops, [])
  assert.ok(/不成立/.test(m.explanation))
}
{
  // User's multi-term sentence: both named techniques are checked; here neither holds on this state.
  const m = match(candState(skyCands), '使用三剑鱼、组成了三数对（排除其它格子候选数）', { selection: ['r2c3', 'r3c2', 'r3c7'] })
  assert.equal(m.matched, false)
  assert.deepEqual(m.unmatchedTechniques.map((t) => t.id), ['swordfish', 'naked-triple'])
  assert.deepEqual(m.ops, [])
  assert.ok(/三剑鱼/.test(m.explanation) && /三数对/.test(m.reason))
}
{
  // Multi-term success: XY-Chain state also holds a naked single at r1c5; both resolve + match.
  const state = candState({ r1c1: [1, 2], r1c3: [2, 3], r3c3: [3, 4], r3c5: [4, 1], r1c5: [1] })
  const m = match(state, '用 XY 链 和 唯一余数', { selection: ['r1c1', 'r1c5'] })
  assert.equal(m.matched, true)
  const ids = m.matchedTechniques.map((t) => t.id)
  assert.ok(ids.includes('xy-chain'), 'ids: ' + ids.join(','))
  assert.ok(ids.includes('naked-single'), 'ids: ' + ids.join(','))
  assert.ok(m.allNamedMatched)
  assert.deepEqual(m.ops.find((o) => o.op === 'fill' && o.cell === 'r1c5'), { op: 'fill', cell: 'r1c5', digit: 1 })
  assert.ok(m.ops.some((o) => o.op === 'removeCandidates' && o.cells.includes('r1c5') && o.digits.includes(1)))
}
{
  // Unsupported technique named: catalogued but no detector → matched false + unsupported list (fallback signal).
  const m = match(candState({ r1c1: [1] }), '用 AIC 标准链')
  assert.equal(m.matched, false)
  assert.deepEqual(m.unsupportedTechniques.map((t) => t.id), ['aic'])
  assert.ok(/暂无脚本检测器/.test(m.explanation))
}
{
  // find all: Y-Wing state also has a naked single at r2c2 and hidden singles.
  const all = findAllTechniques(yWingState, { autoCandidates: 'none' })
  assert.equal(all.matched, true)
  const ids = all.techniques.map((t) => t.id)
  assert.ok(ids.includes('y-wing'), 'findAll includes y-wing: ' + ids.join(','))
  assert.ok(ids.includes('naked-single'), 'findAll includes naked-single: ' + ids.join(','))
}
{
  const ops = makeOps({ placements: [{ cell: 'r1c1', digit: 4 }], eliminations: [{ cell: 'r2c2', digit: 5 }, { cell: 'r3c3', digit: 5 }, { cell: 'r4c4', digit: 2 }] })
  assert.deepEqual(ops, [
    { op: 'fill', cell: 'r1c1', digit: 4 },
    { op: 'removeCandidates', cells: ['r4c4'], digits: [2] },
    { op: 'removeCandidates', cells: ['r2c2', 'r3c3'], digits: [5] },
  ])
}


/* -------------------------------------------------------- vibe quote + CLI */

{
  const q = parseVibeQuote('> [r4c8, r5c8@Mefr#369E2254]\n使用三剑鱼、组成了三数对（排除其它格子候选数）')
  assert.deepEqual(q, { cells: ['r4c8', 'r5c8'], puzzle: 'Mefr', stateId: '369e2254', raw: '[r4c8, r5c8@Mefr#369E2254]' })
  assert.equal(parseVibeQuote('no quote here'), null)
  assert.equal(stripVibeQuotes('> [r4c8,r5c8@Mefr#369e2254]\n使用三剑鱼、组成了三数对'), '使用三剑鱼、组成了三数对')
  assert.equal(stripVibeQuotes('看这里 [r1c1,r1c2@MaEw#1234abcd] 的链'), '看这里   的链')
}

{
  const here = path.dirname(fileURLToPath(import.meta.url))
  const cli = path.resolve(here, '..', 'scripts', 'techniques.mjs')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-tech-'))
  const stateDir = path.join(tmp, 'state')
  fs.mkdirSync(path.join(stateDir, 'references'), { recursive: true })
  const skyState = { variant: 'classic', values: {}, candidates: skyCands }
  fs.writeFileSync(path.join(tmp, 'sky.json'), JSON.stringify(skyState))
  fs.writeFileSync(path.join(stateDir, 'references', 'abcd1234.json'), JSON.stringify({ stateId: 'abcd1234', puzzle: 'Mefr', selection: ['r8c3', 'r8c7', 'r2c3', 'r3c7'], state: skyState }))
  const env = { ...process.env, SUDOKU_STATE_DIR: stateDir }
  const run = (args) => {
    const r = spawnSync(process.execPath, [cli, ...args], { env, encoding: 'utf8' })
    return { code: r.status, out: r.stdout || '', err: r.stderr || '' }
  }
  // resolve / list / show
  let r = run(['resolve', '用摩天楼结构排除', '--json'])
  assert.equal(r.code, 0, r.err)
  assert.deepEqual(JSON.parse(r.out).techniques.map((t) => t.id), ['skyscraper'])
  r = run(['list', '--text', '剑鱼', '--json'])
  assert.equal(r.code, 0)
  assert.ok(JSON.parse(r.out).techniques.some((t) => t.id === 'swordfish'))
  r = run(['show', '三数对', '--json'])
  assert.equal(r.code, 0)
  assert.equal(JSON.parse(r.out).matches[0].id, 'naked-triple')

  // match with --state + --selection (fast-think with a state object on disk)
  r = run(['match', '--state', path.join(tmp, 'sky.json'), '--text', '使用摩天楼结构排除', '--selection', 'r8c3,r8c7,r2c3,r3c7', '--auto', 'none', '--json'])
  assert.equal(r.code, 0, r.err)
  let m = JSON.parse(r.out)
  assert.equal(m.matched, true)
  assert.deepEqual(m.matchedTechniques.map((t) => t.id), ['skyscraper'])
  assert.deepEqual(m.selection, ['r8c3', 'r8c7', 'r2c3', 'r3c7'])
  assert.deepEqual(m.ops, [{ op: 'removeCandidates', cells: ['r2c9', 'r3c2'], digits: [5] }])
  assert.equal(m.stateId, null)

  // match with a selection quote only: auto-loads references/<stateId>.json + selection
  r = run(['match', '--text', '> [r8c3,r8c7,r2c3,r3c7@Mefr#abcd1234]\n用摩天楼', '--auto', 'none', '--json'])
  assert.equal(r.code, 0, r.err)
  m = JSON.parse(r.out)
  assert.equal(m.matched, true)
  assert.equal(m.source, 'quote-ref')
  assert.equal(m.stateId, 'abcd1234')
  assert.deepEqual(m.selection, ['r8c3', 'r8c7', 'r2c3', 'r3c7'])
  assert.deepEqual(m.quote, { cells: ['r8c3', 'r8c7', 'r2c3', 'r3c7'], puzzle: 'Mefr', stateId: 'abcd1234' })
  assert.deepEqual(m.ops, [{ op: 'removeCandidates', cells: ['r2c9', 'r3c2'], digits: [5] }])
  assert.ok(m.explanation.includes('摩天楼'))

  // named technique does not hold on the quoted state → matched:false, empty ops, exit 0
  r = run(['match', '--ref', 'abcd1234', '--text', '使用三剑鱼、组成了三数对', '--auto', 'none', '--json'])
  assert.equal(r.code, 0, r.err)
  m = JSON.parse(r.out)
  assert.equal(m.matched, false)
  assert.deepEqual(m.ops, [])
  assert.deepEqual(m.unmatchedTechniques.map((t) => t.id), ['swordfish', 'naked-triple'])
  assert.ok(/三剑鱼/.test(m.reason) && /三数对/.test(m.reason))

  // detect + find
  r = run(['detect', 'skyscraper', '--ref', 'abcd1234', '--auto', 'none', '--json'])
  assert.equal(r.code, 0, r.err)
  const d = JSON.parse(r.out)
  assert.equal(d.matched, true)
  assert.ok(d.eliminations.some((e) => e.cell === 'r2c9' && e.digit === 5))
  r = run(['find', '--state', path.join(tmp, 'sky.json'), '--auto', 'none', '--json'])
  assert.equal(r.code, 0, r.err)
  assert.ok(JSON.parse(r.out).techniques.some((t) => t.id === 'x-chain' || t.id === 'x-wing' || t.id === 'skyscraper'))

  // inert pattern via CLI: closed triple with quote → matched:true, inert:true, ops:[]
  const inertState = { variant: 'classic', values: {}, candidates: { r4c8: [1, 8, 9], r5c8: [8, 9], r6c8: [1, 8] } }
  fs.writeFileSync(path.join(stateDir, 'references', 'beef1234.json'), JSON.stringify({ stateId: 'beef1234', puzzle: 'Mefr', selection: ['r4c8', 'r5c8', 'r6c8'], state: inertState }))
  r = run(['match', '--text', '> [r4c8,r5c8,r6c8@Mefr#beef1234]\n三数对', '--auto', 'none', '--json'])
  assert.equal(r.code, 0, r.err)
  m = JSON.parse(r.out)
  assert.equal(m.matched, true)
  assert.equal(m.inert, true)
  assert.equal(m.allNamedMatched, true)
  assert.deepEqual(m.ops, [])
  assert.deepEqual(m.eliminations, [])
  assert.ok(/成立/.test(m.explanation) && /无可排除项|无需排除/.test(m.explanation))
  r = run(['match', '--text', '> [r4c8,r5c8,r6c8@Mefr#beef1234]\n三数对', '--auto', 'none'])
  assert.equal(r.code, 0, r.err)
  assert.ok(/inert|成立.*无可排除/.test(r.out) || /matched=true/.test(r.out))

  // tag-with-cells + snapshot-only (no reference file): @Mefr#stateId:analyze[cells]
  fs.mkdirSync(path.join(stateDir, 'snapshots'), { recursive: true })
  const tagState = { stateId: 'beefcafe', puzzle: 'Mefr', variant: 'classic', values: {}, candidates: skyCands, selection: ['r8c3', 'r8c7', 'r2c3', 'r3c7'], tag: '@Mefr#beefcafe', ref: '@Mefr#beefcafe:analyze', purpose: 'analyze' }
  fs.writeFileSync(path.join(stateDir, 'snapshots', 'beefcafe.json'), JSON.stringify(tagState))
  // stale same-stateId reference (old selection + old annotations) must not shadow the key
  // snapshot for a tag-with-cells message: tag cells + snapshot.selection are authoritative.
  fs.writeFileSync(path.join(stateDir, 'references', 'beefcafe.json'), JSON.stringify({ stateId: 'beefcafe', puzzle: 'Mefr', selection: ['r1c1'], state: Object.assign({}, tagState, { candColors: { r1c1: { '1': 'red' } } }), at: '2026-12-20T00:00:00.000Z', source: 'test' }))
  r = run(['match', '--text', '@Mefr#beefcafe:analyze[r8c3,r8c7,r2c3,r3c7]\n用摩天楼', '--auto', 'none', '--json'])
  assert.equal(r.code, 0, r.err)
  m = JSON.parse(r.out)
  assert.equal(m.matched, true, 'tag-with-cells resolves the board from snapshots/<stateId>.json')
  assert.equal(m.source, 'quote-ref')
  assert.equal(m.stateId, 'beefcafe')
  assert.deepEqual(m.selection, ['r8c3', 'r8c7', 'r2c3', 'r3c7'], 'selection parsed from tag [cells]')
  assert.deepEqual(m.ops, [{ op: 'removeCandidates', cells: ['r2c9', 'r3c2'], digits: [5] }])
  r = run(['match', '--text', '@Mefr#beefcafe:analyze\n用摩天楼', '--auto', 'none', '--json'])
  assert.equal(r.code, 0, r.err)
  m = JSON.parse(r.out)
  assert.equal(m.matched, true, 'plain tag (no cells) still loads the snapshot; snapshot.selection is used')
  assert.deepEqual(m.selection, ['r8c3', 'r8c7', 'r2c3', 'r3c7'])

  // missing reference → exit 1 + JSON error (fast-think falls back)
  r = run(['match', '--text', '[r1c1@Mefr#deadbeef] 用摩天楼', '--json'])
  assert.equal(r.code, 1)
  const errObj = JSON.parse(r.out)
  assert.equal(errObj.matched, false)
  assert.ok(/reference not found/.test(errObj.error))

  fs.rmSync(tmp, { recursive: true, force: true })
}

console.log('sudoku-board techniques: catalog (EN/中文 names), detectors, match/ops, BUG+1, coloring, chains OK')
