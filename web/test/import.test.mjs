import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { parsePuzzleText, parsePuzzleTextAsync, puzzleToDigits81, encodeSudokuCoachText, encodeScBase32, decodeScBase32 } from '../src/import.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const bank = JSON.parse(readFileSync(path.join(here, '..', '..', 'puzzles', 'classic-bank.json'), 'utf8'))
const nx25 = bank.puzzles.find((p) => p.id === 'Nx25')
const digits81 = puzzleToDigits81(nx25.givens)
assert.equal(digits81.length, 81)

// 1) sudoku.coach "Copy Sudoku (81 digits)": 0 = blank
{
  const r = parsePuzzleText(digits81)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(r.givensCount, 24)
  assert.deepEqual(r.givens, nx25.givens)
}
// 2) 81 chars with dots
{
  const dots = digits81.replace(/0/g, '.')
  const r = parsePuzzleText(dots)
  assert.equal(r.ok, true)
  assert.deepEqual(r.givens, nx25.givens)
}
// 3) 9 lines with dots/0/spaces and | separators
{
  const d = digits81.replace(/0/g, '.')
  const rows = []
  for (let r = 0; r < 9; r += 1) {
    const row = d.slice(r * 9, r * 9 + 9)
    rows.push(row.slice(0, 3) + ' | ' + row.slice(3, 6) + ' | ' + row.slice(6, 9))
  }
  const r = parsePuzzleText(rows.join('\n'))
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.givens, nx25.givens)
}
// 4) prose + code fence + 81-digit run
{
  const r = parsePuzzleText('从 sudoku.coach 复制的题面：\n```\n' + digits81 + '\n```\n请载入')
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.givens, nx25.givens)
}
// 5) 9-line grid wrapped in labels (labels skipped)
{
  const d = digits81.replace(/0/g, '0')
  const rows = []
  for (let r = 0; r < 9; r += 1) rows.push('第' + String(r + 1) + '行 ' + d.slice(r * 9, r * 9 + 9))
  const r = parsePuzzleText(rows.join('\n'))
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.givens, nx25.givens)
}
// 6) '-' and '_' as blanks in a 9-line grid
{
  const d = digits81.replace(/0/g, '-')
  const rows = []
  for (let r = 0; r < 9; r += 1) rows.push(d.slice(r * 9, r * 9 + 9))
  const r = parsePuzzleText(rows.join('\n'))
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.givens, nx25.givens)
}
// 7) duplicate given in row / col / box rejected
{
  const badRow = puzzleToDigits81({ ...nx25.givens, r1c1: Number(nx25.givens.r1c4) })
  const r = parsePuzzleText(badRow)
  assert.equal(r.ok, false)
  assert.ok(r.errors.some((e) => /第 1 行重复给定数字/.test(e)), JSON.stringify(r.errors))
  const badBox = puzzleToDigits81({ ...nx25.givens, r1c1: Number(nx25.givens.r2c3) })
  const r2 = parsePuzzleText(badBox)
  assert.equal(r2.ok, false)
  assert.ok(r2.errors.some((e) => /宫重复给定数字/.test(e)), JSON.stringify(r2.errors))
}
// 8) empty / wrong-length / URL / no givens
{
  assert.equal(parsePuzzleText('').ok, false)
  assert.equal(parsePuzzleText('123').ok, false)
  assert.equal(parsePuzzleText('https://sudoku.coach/en/play/123').ok, false)
  assert.equal(parsePuzzleText('0'.repeat(81)).ok, false)
  assert.equal(parsePuzzleText('0'.repeat(40) + '1' + '0'.repeat(40)).ok, true)
  const r = parsePuzzleText('0'.repeat(40) + '1' + '0'.repeat(40))
  assert.equal(r.warnings.length, 1)
}
// 9) 81 digits with spaces between cells
{
  const spaced = digits81.split('').join(' ')
  const r = parsePuzzleText(spaced)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.givens, nx25.givens)
}


async function parseSudokuCoachState(state) {
  const cs = new CompressionStream('deflate')
  const writer = cs.writable.getWriter()
  const fed = writer.write(new TextEncoder().encode(JSON.stringify(state))).then(() => writer.close())
  const reader = cs.readable.getReader()
  const chunks = []
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value) }
  await fed
  let size = 0; for (const c of chunks) size += c.length
  const merged = new Uint8Array(size); let off = 0
  for (const c of chunks) { merged.set(c, off); off += c.length }
  return parsePuzzleTextAsync('SCv7_32_' + encodeScBase32(merged))
}

// 10) sudoku.coach compressed state text: SCv7_32_<base32(zlib(JSON{givenDigits,...}))>
{
  const nx33 = bank.puzzles.find((p) => p.id === 'Nx33')
  const digits33 = puzzleToDigits81(nx33.givens)
  const sc = await encodeSudokuCoachText(digits33, { userDigits: '1'.repeat(81), userCellCandidates: '0'.repeat(81) })
  assert.ok(sc.startsWith('SCv7_32_'), 'SCv7_32_ prefix: ' + sc.slice(0, 20))
  const r = await parsePuzzleTextAsync(sc)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(r.format, 'sudoku.coach')
  assert.equal(r.givensCount, 23)
  assert.deepEqual(r.givens, nx33.givens)
  // bare 32_ payload (jX2qc output without SCv wrapper)
  const bare = sc.slice('SCv7_'.length)
  assert.ok(bare.startsWith('32_'))
  const rb = await parsePuzzleTextAsync(bare)
  assert.equal(rb.ok, true, JSON.stringify(rb))
  assert.deepEqual(rb.givens, nx33.givens)
  // embedded in prose / label
  const rp = await parsePuzzleTextAsync('sudoku.coach 复制内容：\n' + sc + '\n请加载')
  assert.equal(rp.ok, true, JSON.stringify(rp))
  assert.deepEqual(rp.givens, nx33.givens)
  // base32 round-trip for every remainder length 1..10
  for (let len = 1; len <= 10; len += 1) {
    const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + 11) & 255)
    const enc = encodeScBase32(bytes)
    assert.deepEqual(Array.from(decodeScBase32(enc)), Array.from(bytes), 'base32 round-trip len ' + len)
    assert.ok(/^[0-9a-v]+$/.test(enc), 'base32 alphabet')
  }
  // a solvable mapping: encodeScBase32(deflate(bytes)) decodes back via DecompressionStream in parse
  // (checked by the SC tests above)
  // error paths
  const rBad = await parsePuzzleTextAsync(sc.slice(0, sc.length - 4) + '!!!!')
  assert.equal(rBad.ok, false)
  const rBadAlphabet = await parsePuzzleTextAsync('SCv7_32_zzzzzzzzzzzzzzzzzzzz')
  assert.equal(rBadAlphabet.ok, false)
  const rGrid = await parsePuzzleTextAsync(await encodeSudokuCoachText(digits33, { gridSize: 6 }))
  assert.equal(rGrid.ok, false)
  assert.ok(rGrid.errors.some((e) => /6×6/.test(e)), JSON.stringify(rGrid.errors))
  const rNoGiven = await parsePuzzleTextAsync(await encodeSudokuCoachText('0'.repeat(81), {}))
  assert.equal(rNoGiven.ok, false)
  const rJigsaw = await parseSudokuCoachState({ gridSize: 9, givenDigits: digits33, regions: Array.from({ length: 81 }, (_, i) => (i % 9 < 4 ? 1 : 2)) })
  assert.equal(rJigsaw.ok, false)
  assert.ok(rJigsaw.errors.some((e) => /非经典/.test(e)), JSON.stringify(rJigsaw.errors))
  const rKiller = await parseSudokuCoachState({ gridSize: 9, givenDigits: digits33, givenConstraints: [{ type: 'cage', cells: [0, 1] }] })
  assert.equal(rKiller.ok, false)
  assert.ok(rKiller.errors.some((e) => /额外约束/.test(e)), JSON.stringify(rKiller.errors))
  // classic standard regions array is accepted
  const classicRegions = Array.from({ length: 81 }, (_, i) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3) + 1)
  const rStdRegions = await parseSudokuCoachState({ gridSize: 9, givenDigits: digits33, regions: classicRegions })
  assert.equal(rStdRegions.ok, true, JSON.stringify(rStdRegions))
  const rUrl = await parsePuzzleTextAsync('https://sudoku.coach/en/play/32_abcdef')
  assert.equal(rUrl.ok, false)
}
console.log('web import tests OK (10 groups incl. sudoku.coach SCv7_32_)')
