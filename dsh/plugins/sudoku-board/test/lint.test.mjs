/**
 * Node tests for lint.mjs. No browser; loads the real client.js parser via VM
 * to validate the card text, then exercises the independent MaEw checks.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { lintSpec, lintText, lintFile } from '../lint.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const examplePath = path.join(ROOT, 'examples', 'hint-H.json')
const lintPath = path.join(ROOT, 'lint.mjs')
const example = JSON.parse(fs.readFileSync(examplePath, 'utf8'))
const clone = (value) => JSON.parse(JSON.stringify(value))
const clean = (result) => { assert.deepEqual(result.errors, [], 'unexpected errors: ' + JSON.stringify(result.errors)); return result }
const hasError = (result, pattern) => {
  assert.ok(result.errors.some((line) => pattern.test(line)), 'expected error ' + String(pattern) + ', got ' + JSON.stringify(result.errors))
}
const hasWarning = (result, pattern) => {
  assert.ok(result.warnings.some((line) => pattern.test(line)), 'expected warning ' + String(pattern) + ', got ' + JSON.stringify(result.warnings))
}

// --- the real H card lint clean ---------------------------------------------
const h = lintFile(examplePath)
assert.equal(h.cards.length, 1)
const card = h.cards[0]
assert.equal(card.id, 'MaEw')
assert.match(card.tag, /^@MaEw#[0-9a-f]{8}$/)
assert.match(card.state, /^进行中 · 5\/81 格/)
assert.deepEqual(card.errors, [])
assert.deepEqual(card.warnings, [])
assert.ok(card.info.some((line) => /fills: "y" \(yellow\) 9 cell\(s\) in region H — 完整区域/.test(line)))
assert.ok(card.info.some((line) => /fills: "o" \(orange\) 9 cell\(s\) in region G — 完整区域/.test(line)))
assert.ok(card.info.some((line) => /fills: "b" \(blue\) 7 cell\(s\) in region A — 子组/.test(line)))
assert.ok(card.info.some((line) => /all 40 main sums match canonical MaEw/.test(line)))
assert.ok(card.info.some((line) => /22 explicit edge\(s\), all canonical region boundaries/.test(line)))
assert.ok(card.info.some((line) => /22 edge\(s\) on the card; 22\/55 canonical region boundaries covered/.test(line)))

// --- markdown extraction: two fences, line numbers, labels -------------------
const md = [
  '# notes',
  '```sudoku-board',
  JSON.stringify(example),
  '```',
  '',
  '```sudoku-board',
  JSON.stringify({ id: 'MaEw', title: 'broken clue', clues: { top: [21, 19, 3, 8, 7, 11, 12, 13, 20] } }),
  '```',
].join('\n')
const multi = lintText(md, 'note.md')
assert.equal(multi.cards.length, 2)
assert.equal(multi.cards[0].label, 'note.md #1 (line 2)')
assert.equal(multi.cards[1].label, 'note.md #2 (line 6)')
assert.deepEqual(multi.cards[0].errors, [])
hasError(multi.cards[1], /clues\.top\[1\]: 21 ≠ canonical 20/)
assert.equal(multi.cards[1].id, 'MaEw')

// invalid JSON inside a fence
const badJson = lintText('```sudoku-board\n{oops\n```', 'x.md')
hasError(badJson.cards[0], /JSON parse error/)

// --- canonical clues --------------------------------------------------------
hasError(lintSpec({ ...clone(example), title: 'x', clues: { ...clone(example.clues), top: [21, 19, 3, 8, 7, 11, 12, 13, 20] } }), /clues\.top\[1\]: 21 ≠ canonical 20/)
hasError(lintSpec({ ...clone(example), title: 'x', clues: { ...clone(example.clues), second: { ...clone(example.clues.second), top: { 6: 29 } } } }), /clues\.second\.top\.6: 29 ≠ canonical 28/)
// second-layer clues are optional on a card, but wrong ones are errors
{
  const withoutSecond = clone(example)
  withoutSecond.title = 'no second clues'
  delete withoutSecond.clues.second
  delete withoutSecond.clues.hot
  const result = clean(lintSpec(withoutSecond))
  assert.deepEqual(result.warnings, [])
}
// missing main clue = error, block is still audited
{
  const missing = clone(example)
  missing.title = 'missing clue'
  missing.clues.left = [null, 23, 11, 14, 9, 10, 1, 13, 14]
  missing.clues.hot = missing.clues.hot.filter((name) => name !== 'left8')
  hasError(lintSpec(missing), /clues\.left\[1\]: missing ≠ canonical 11/)
}
// absent clues = warning for MaEw, not an error
{
  const noClues = clone(example)
  delete noClues.clues
  const result = lintSpec(noClues)
  assert.deepEqual(result.errors, [])
  hasWarning(result, /clues: no outer sums in this card/)
}

// --- hot names --------------------------------------------------------------
hasError(lintSpec({ id: 'X', title: 't', clues: { top: [1, 0, 0, 0, 0, 0, 0, 0, 0], hot: ['left2'] } }), /clues\.hot: "left2" does not name any clue/)
{
  const r = clean(lintSpec({ id: 'X', title: 't', clues: { top: [1, 0, 0, 0, 0, 0, 0, 0, 0], second: { left: { 2: 5 } }, hot: ['left2'] } }))
  hasWarning(r, /names a second-layer clue/)
}

// --- digits: rows, columns, regions, clue sums ------------------------------
hasError(lintSpec({ id: 'MaEw', title: 't', values: { r1c1: 1, r1c2: 1 } }), /digit 1 repeats in row 1/)
hasError(lintSpec({ id: 'MaEw', title: 't', values: { r6c3: 7, r7c2: 7 } }), /digit 7 repeats in region H/)
hasError(lintSpec({ id: 'MaEw', title: 't', values: { r6c3: 7, r8c3: 7 } }), /digit 7 repeats in column 3/)
// left row 7 main clue is the sum of the D-run r7c1 only; r7c1=2 contradicts it.
{
  const wrong = clone(example)
  wrong.title = 'wrong left 7'
  wrong.values = { ...clone(example.values), r7c1: 2 }
  hasError(lintSpec(wrong), /clues\.left\[7\]=1 is inconsistent with placed digits in its run \(r7c1\): sum 2/)
}
// second-layer clue: right row 7 is first two runs E (r7c8,r7c9) + G (r7c7);
// r7c7=5 alone is only partial and below 16, so the H card is consistent.
assert.deepEqual(lintSpec(example).errors, [])

// --- candidates -------------------------------------------------------------
hasError(lintSpec({ id: 'X', title: 't', values: { r1c1: 1 }, candidates: { r1c2: [1] } }), /candidates: r1c2 candidate 1 conflicts with placed 1 at r1c1 \(row 1\)/)
{
  const r = clean(lintSpec({ id: 'X', title: 't', new: { r1c1: 1 }, candidates: { r1c2: [1] } }))
  hasWarning(r, /conflicts with newly filled 1 at r1c1/)
}
{
  const r = clean(lintSpec({ id: 'X', title: 't', values: { r1c1: 1 }, candidates: { r1c1: [2] } }))
  hasWarning(r, /candidates: r1c1 already has a placed digit/)
}

// --- borders / regions ------------------------------------------------------
hasError(lintSpec({ ...clone(example), title: 'bad edge', borders: clone(example.borders) + ' r1c1|r1c2' }), /borders: r1c1\|r1c2 is not a boundary between two MaEw regions/)
// duplicate raw edge = warning (parser merges)
{
  const r = clean(lintSpec({ ...clone(example), title: 'dup edge', borders: clone(example.borders) + ' r7c1|r7c2' }))
  hasWarning(r, /borders: edge r7c1\|r7c2 is listed 2 times/)
}
// a non-canonical regions grid is rejected even before derived edges are used
{
  const bad = { id: 'MaEw', title: 'bad regions', regions: Array(9).fill('AAAAAAAAA').join('/') }
  const r = lintSpec(bad)
  hasError(r, /regions: label "A" covers both region A and region B|regions: region B is split across labels/)
}
// canonical partition grid is accepted (labels may differ from A..I)
{
  // Same partition, fresh labels: map the canonical letters through a permutation.
  const permutation = { A: 'Q', B: 'W', C: 'E', D: 'R', E: 'T', F: 'Y', G: 'U', H: 'I', I: 'O' }
  const canonical = ['AABBBBCCC', 'AAAAABCCC', 'AADDBBCEC', 'DDDBBFEEC', 'DFFFFFGEE', 'DDHFFFGEE', 'DHHIIIGEE', 'HHHIIIGGG', 'HHHIIIGGG']
  const grid = canonical.map((row) => [...row].map((ch) => permutation[ch]).join('')).join('/')
  const r = lintSpec({ id: 'MaEw', title: 'permuted regions', regions: grid })
  assert.ok(r.info.some((line) => /regions: grid is equivalent to the canonical MaEw partition/.test(line)), JSON.stringify(r))
  assert.ok(!r.errors.some((line) => /regions:/.test(line)), JSON.stringify(r.errors))
}

// --- fills ------------------------------------------------------------------
hasError(lintSpec({ id: 'MaEw', title: 't', fills: 'b......../........./..b....../........./........./........./........./........./.........' }), /fills: group "b" \(blue\) spans regions A\/D/)
hasError(lintSpec({ id: 'MaEw', title: 't', fills: '........./........./.......B./........./........./........./........./........./.........' }), /region letter "B" colours cells outside region B/)
// group crossing regions with a region letter: A label must stay in region A
// --- frames -----------------------------------------------------------------
{
  const r = clean(lintSpec({ id: 'X', title: 't', frames: [{ cells: 'r1c1,r1c3' }] }))
  hasWarning(r, /frames\[0\]: cells \(r1c1, r1c3\) do not fill their bounding rectangle/)
}
{
  const r = clean(lintSpec({ ...clone(example), title: 'frame cross region', frames: [{ cells: 'r1c1,r1c2,r1c3' }] }))
  hasWarning(r, /frames\[0\]: box spans regions A\/B/)
}

// --- classic Sudoku (Mefr): givens + 3×3 boxes; colour/border annotations are free-form ---
const mefrSeedPath = path.join(ROOT, 'seed', 'Mefr.json')
const mefrSeed = JSON.parse(fs.readFileSync(mefrSeedPath, 'utf8'))
const mefrLint = lintFile(mefrSeedPath)
assert.equal(mefrLint.cards.length, 1)
assert.equal(mefrLint.cards[0].id, 'Mefr')
assert.deepEqual(mefrLint.cards[0].errors, [])
assert.deepEqual(mefrLint.cards[0].warnings, [])
assert.ok(mefrLint.cards[0].info.some((line) => /classic: 23 locked given\(s\); 3×3 boxes; no outer clues/.test(line)))
hasError(lintSpec({ ...clone(mefrSeed), givens: { ...mefrSeed.givens, r1c1: 4 } }), /givens: r1c1 should be 5, got 4|givens: missing locked given r1c1=5|givens: r1c1=5 is missing\/changed/)
{
  const missing = clone(mefrSeed)
  delete missing.givens.r8c2
  hasError(lintSpec(missing), /givens: missing locked given r8c2=7/)
}
hasError(lintSpec({ ...clone(mefrSeed), values: { r2c2: 5 } }), /digit 5 repeats in region A \(r1c1, r2c2\)/)
hasError(lintSpec({ ...clone(mefrSeed), candidates: { r1c2: [1] } }), /candidates: r1c2 candidate 1 conflicts with placed 1/)
{
  // colour groups crossing boxes / non-canonical borders are not errors on classic cards
  const deco = { ...clone(mefrSeed), palette: { r: 'red' }, fills: 'rr......./rr......./rr......./r......../r......../r......../r......../........./.........', borders: 'r1c1|r1c2 r1c2|r2c2' }
  const r = clean(lintSpec(deco))
  assert.ok(!r.errors.some((line) => /region|region|边界|spans|canonical/.test(line)), JSON.stringify(r.errors))
}
{
  // c6 outer clues are optional / not required on classic cards; present values are generic
  const withClues = { ...clone(mefrSeed), clues: { top: [20, 19, 3, 8, 7, 11, 12, 13, 20] } }
  assert.deepEqual(lintSpec(withClues).errors, [])
}

// --- generic warnings -------------------------------------------------------
{
  const r = clean(lintSpec({ id: 'X', title: 't', bogus: 1 }))
  hasWarning(r, /unknown field "bogus"/)
}
{
  const r = clean(lintSpec({ title: 't', values: { r1c1: 1 } }))
  hasWarning(r, /id: missing; the card defaults to "MaEw"/)
  hasWarning(r, /clues: no outer sums in this card/)
}
{
  const r = clean(lintSpec({ id: 'X', title: 't', values: { r1c1: 1 }, new: { r1c1: 2 } }))
  hasWarning(r, /values\/new: r1c1 appear in both/)
}
{
  const r = lintSpec({ id: 'X', title: 't', fills: 'xx' })
  assert.match(r.errors[0], /^parse: fills: expected 9 rows/)
}
{
  const r = lintSpec({ id: 'X', title: 't', clues: { top: [1, 2] } })
  assert.match(r.errors[0], /^parse: clues\.top: expected an array of 9 clue values/)
}

// --- CLI: JSON mode and exit codes ------------------------------------------
const jsonOut = JSON.parse(execFileSync(process.execPath, [lintPath, examplePath, '--json'], { encoding: 'utf8' }))
assert.equal(jsonOut.totals.errors, 0)
assert.equal(jsonOut.totals.warnings, 0)
assert.equal(jsonOut.files[0].cards[0].tag, card.tag)
const tmp = path.join(os.tmpdir(), 'sudoku-board-lint-test-' + process.pid + '.json')
fs.writeFileSync(tmp, JSON.stringify({ id: 'MaEw', title: 'tmp', clues: { top: [99, 19, 3, 8, 7, 11, 12, 13, 20] } }))
let failed = false
try { execFileSync(process.execPath, [lintPath, tmp], { encoding: 'utf8', stdio: 'pipe' }) } catch (error) { failed = error.status === 1; assert.match(String(error.stdout), /ERR /) }
finally { fs.unlinkSync(tmp) }
assert.ok(failed, 'CLI must exit 1 on a lint error')

console.log('sudoku-board lint: H card clean; canonical/border/fill/candidate/sum/frame/regions/CLI checks OK')
