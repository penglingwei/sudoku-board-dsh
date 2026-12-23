#!/usr/bin/env node
/**
 * Build EXTREME classic 9×9 puzzles (宗师 tier): 23–25 givens, >=5 hard steps, 6–9 non-basic steps, >=4 distinct hard families.
 *
 * Each puzzle is:
 *   - generated from a random solved grid, carved down to 26–30 givens;
 *   - checked for a UNIQUE solution (independent backtracking counter);
 *   - solved through a human-style logical path using the plugin's own
 *     deterministic technique detectors (lib/techniques.mjs), preferring
 *     singles → locked/pairs/triples → fish/wings/coloring/UR → chains;
 *   - classified 中等 / 进阶 / 挑战 by the techniques actually required;
 *   - rejected if singles alone solve it, if the logical solver gets stuck,
 *     if the path is tedious, or if it duplicates an existing signature.
 *
 * Usage: node puzzles/build-bank.mjs [--max-attempts N] [--max-seconds N]
 * Writes puzzles/classic-bank.json (incrementally after each accepted puzzle).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findAllTechniques, TECHNIQUES } from '../dsh/plugins/sudoku-board/lib/techniques.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(HERE, 'supreme-bank.json')
const args = process.argv.slice(2)
const argNum = (name, dflt) => {
  const i = args.indexOf(name)
  const n = i >= 0 ? Number(args[i + 1]) : NaN
  return Number.isFinite(n) ? n : dflt
}
const MAX_ATTEMPTS = argNum('--max-attempts', 400)
const MAX_MS = argNum('--max-seconds', 170) * 1000
const T0 = Date.now()

const CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) CELLS.push('r' + r + 'c' + c)
const RC = (k) => { const m = /^r(\d)c(\d)$/.exec(k); return [Number(m[1]), Number(m[2])] }
const BOX = (r, c) => Math.floor((r - 1) / 3) * 3 + Math.floor((c - 1) / 3)
const UNITS = []
for (let r = 1; r <= 9; r += 1) UNITS.push(CELLS.filter((k) => RC(k)[0] === r))
for (let c = 1; c <= 9; c += 1) UNITS.push(CELLS.filter((k) => RC(k)[1] === c))
for (let b = 0; b < 9; b += 1) UNITS.push(CELLS.filter((k) => BOX(...RC(k)) === b))
const PEERS = {}
for (const k of CELLS) {
  const set = new Set()
  for (const u of UNITS) if (u.includes(k)) for (const p of u) if (p !== k) set.add(p)
  PEERS[k] = set
}
const IDX = (r, c) => (r - 1) * 9 + (c - 1)

// ---- technique tiers / solver priority ----
const TECH = new Map(TECHNIQUES.map((t) => [t.id, t]))
const BASIC = new Set(['last-digit', 'hidden-single', 'hidden-single-box', 'hidden-single-line', 'naked-single'])
const SIMPLE = new Set(['locked-candidate', 'naked-pair', 'hidden-pair', 'naked-triple', 'hidden-triple', 'naked-quad', 'hidden-quad', 'hidden-groups'])
const BRUTAL = new Set(['xy-chain'])
// Preference order when several techniques are available at the same stuck state.
const PRIORITY = [
  'locked-candidate', 'naked-pair', 'hidden-pair', 'naked-triple', 'hidden-triple', 'naked-quad', 'hidden-quad', 'hidden-groups',
  'x-wing', 'skyscraper', 'two-string-kite', 'y-wing', 'xyz-wing', 'w-wing',
  'unique-rectangle-1', 'unique-rectangle-2', 'unique-rectangle', 'bug-plus-one',
  'swordfish', 'finned-x-wing', 'simple-coloring', 'x-chain', 'crane',
  'finned-swordfish', 'jellyfish', 'finned-jellyfish', 'xy-chain',
]

// ---- random helpers ----
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ---- independent solution counter ----
function countSolutions(grid, limit = 2) {
  if (grid.some((v) => v < 0 || v > 9)) return 0
  const rows = Array(9).fill(0)
  const cols = Array(9).fill(0)
  const boxes = Array(9).fill(0)
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const d = grid[IDX(r + 1, c + 1)]
    if (!d) continue
    const b = BOX(r + 1, c + 1)
    const bit = 1 << d
    if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) return 0
    rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit
  }
  let count = 0
  function rec() {
    if (count >= limit) return
    let br = -1; let bc = -1; let bo = null; let bn = 10
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
      if (grid[IDX(r + 1, c + 1)]) continue
      const b = BOX(r + 1, c + 1)
      let opts = []
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d
        if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d)
      }
      if (!opts.length) return
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts; if (bn === 1) { r = 9; break } }
    }
    if (br < 0) { count += 1; return }
    const b = BOX(br + 1, bc + 1)
    for (const d of bo) {
      const bit = 1 << d
      grid[IDX(br + 1, bc + 1)] = d
      rows[br] |= bit; cols[bc] |= bit; boxes[b] |= bit
      rec()
      grid[IDX(br + 1, bc + 1)] = 0
      rows[br] &= ~bit; cols[bc] &= ~bit; boxes[b] &= ~bit
      if (count >= limit) return
    }
  }
  rec()
  return count
}

function randomSolvedGrid() {
  const grid = new Array(81).fill(0)
  const rows = Array(9).fill(0)
  const cols = Array(9).fill(0)
  const boxes = Array(9).fill(0)
  function rec() {
    let br = -1; let bc = -1; let bo = null; let bn = 10
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
      if (grid[IDX(r + 1, c + 1)]) continue
      const b = BOX(r + 1, c + 1)
      const opts = []
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d
        if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d)
      }
      if (!opts.length) return false
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts }
    }
    if (br < 0) return true
    const b = BOX(br + 1, bc + 1)
    shuffle(bo)
    for (const d of bo) {
      const bit = 1 << d
      grid[IDX(br + 1, bc + 1)] = d
      rows[br] |= bit; cols[bc] |= bit; boxes[b] |= bit
      if (rec()) return true
      grid[IDX(br + 1, bc + 1)] = 0
      rows[br] &= ~bit; cols[bc] &= ~bit; boxes[b] &= ~bit
    }
    return false
  }
  rec()
  return grid
}

function carve(targetClues) {
  const solution = randomSolvedGrid()
  const puzzle = solution.slice()
  let clues = 81
  const order = shuffle(CELLS.slice())
  for (const key of order) {
    if (clues <= targetClues) break
    const [r, c] = RC(key)
    const idx = IDX(r, c)
    if (!puzzle[idx]) continue
    const saved = puzzle[idx]
    puzzle[idx] = 0
    if (countSolutions(puzzle, 2) !== 1) puzzle[idx] = saved
    else clues -= 1
  }
  if (clues > targetClues) return null // could not carve deep enough; skip
  return { solution, puzzle, clues }
}

// ---- human-style logical solver ----
function solveLogical(givens, maxSteps = 10) {
  const values = { ...givens }
  const candidates = {}
  for (const k of CELLS) {
    if (values[k] !== undefined) continue
    const used = new Set()
    for (const p of PEERS[k]) if (values[p] !== undefined) used.add(values[p])
    const list = []
    for (let d = 1; d <= 9; d += 1) if (!used.has(d)) list.push(d)
    candidates[k] = list
  }
  const fill = (k, d) => {
    values[k] = d
    delete candidates[k]
    for (const p of PEERS[k]) if (candidates[p]) candidates[p] = candidates[p].filter((x) => x !== d)
  }
  let naked = 0
  let hidden = 0
  function propagate() {
    let changed = true
    while (changed) {
      changed = false
      for (const k of CELLS) {
        if (values[k] !== undefined) continue
        if (candidates[k].length === 0) return 'dead-cell'
        if (candidates[k].length === 1) { fill(k, candidates[k][0]); naked += 1; changed = true }
      }
      if (changed) continue
      for (const u of UNITS) {
        for (let d = 1; d <= 9; d += 1) {
          if (u.some((k) => values[k] === d)) continue
          const spots = u.filter((k) => values[k] === undefined && candidates[k].includes(d))
          if (spots.length === 0) return 'missing-digit'
          if (spots.length === 1) { fill(spots[0], d); hidden += 1; changed = true }
        }
        if (changed) break
      }
    }
    return null
  }
  const path = []
  while (true) {
    const filled = Object.keys(values).length
    if (filled === 81) return { solved: true, path, naked, hidden, values }
    const err = propagate()
    if (err) return { solved: false, why: err, path, naked, hidden }
    if (Object.keys(values).length === 81) return { solved: true, path, naked, hidden, values }
    const state = {
      puzzle: 'bank', variant: 'classic', givens,
      values: { ...values },
      candidates: Object.fromEntries(Object.entries(candidates).map(([k, a]) => [k, a.slice()])),
    }
    const res = findAllTechniques(state, { autoCandidates: 'none' })
    if (!res.matched || !res.techniques.length) return { solved: false, why: 'stuck', path, naked, hidden }
    let chosen = null
    for (const id of PRIORITY) {
      chosen = res.techniques.find((t) => t.id === id && ((t.eliminations && t.eliminations.length) || (t.placements && t.placements.length)))
      if (chosen) break
    }
    if (!chosen) chosen = res.techniques.find((t) => (t.eliminations && t.eliminations.length) || (t.placements && t.placements.length))
    if (!chosen) return { solved: false, why: 'no-active', path, naked, hidden }
    const meta = TECH.get(chosen.id) || { tier: '?', zh: chosen.zh, en: chosen.en }
    const rec = { id: chosen.id, zh: meta.zh, en: meta.en, tier: meta.tier, placements: (chosen.placements || []).length, eliminations: (chosen.eliminations || []).length }
    // Apply placements first (single fills), then eliminations.
    for (const p of chosen.placements || []) {
      if (values[p.cell] !== undefined) continue
      if (!candidates[p.cell] || !candidates[p.cell].includes(p.digit)) return { solved: false, why: 'bad-placement', path, naked, hidden }
      fill(p.cell, p.digit)
    }
    for (const e of chosen.eliminations || []) {
      if (!candidates[e.cell]) continue
      candidates[e.cell] = candidates[e.cell].filter((d) => d !== e.digit)
    }
    path.push(rec)
    if (path.length > maxSteps) return { solved: false, why: 'too-many-steps', path, naked, hidden }
  }
}

function rate(givens) {
  const path0 = solveLogical(givens, 10)
  if (!path0.solved) return { ok: false, why: path0.why, path: path0.path }
  const simple = path0.path.filter((p) => SIMPLE.has(p.id))
  const brutal = path0.path.filter((p) => BRUTAL.has(p.id))
  const advanced = path0.path.filter((p) => !SIMPLE.has(p.id) && !BRUTAL.has(p.id) && !BASIC.has(p.id))
  if (!simple.length && !advanced.length && !brutal.length) return { ok: false, why: 'singles-only' }
  if (path0.path.length > 9 || advanced.length > 5) return { ok: false, why: 'tedious' }
  // 宗师: >=5 hard steps (advanced+brutal), with either an XY-chain plus >=4
  // advanced steps, or >=5 advanced steps; 6-9 non-basic steps; >=4 distinct hard families.
  const hard = advanced.length + brutal.length
  const master = (brutal.length >= 1 && advanced.length >= 4) || advanced.length >= 5
  if (!master) return { ok: false, why: 'not-supreme' }
  if (hard < 5) return { ok: false, why: 'hard-steps<5' }
  if (path0.path.length < 6 || path0.path.length > 9) return { ok: false, why: 'length' }
  if (brutal.length > 2 || advanced.length > 7) return { ok: false, why: 'too-many' }
  // must have at least 4 distinct advanced/brutal signatures
  const diff = [...new Set([...advanced, ...brutal].map((p) => p.id))]
  if (diff.length < 4) return { ok: false, why: 'low-variety' }
  const level = '宗师'
  const focusPool = brutal.length ? brutal : advanced.length ? advanced : simple
  const primary = focusPool[0]
  const signature = focusPool.map((p) => p.id).filter((v, i, a) => a.indexOf(v) === i)
  return {
    ok: true, level, primary: primary.id, primaryZh: primary.zh,
    signature, path: path0.path, naked: path0.naked, hidden: path0.hidden,
    solution: path0.values,
    advancedCount: advanced.length, simpleCount: simple.length, brutalCount: brutal.length,
    hardCount: hard,
  }
}

// ---- bank assembly ----
const LEVEL_ORDER = ['宗师']
const QUOTA = { 宗师: 5 }
const CN_NUM = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩']
const ID_PREFIX = 'Ms'
const RANDOM_TARGETS = { 宗师: [23, 24, 24, 25, 25] }

const bank = {
  version: 1,
  kind: 'sudoku-classic-supreme-bank',
  description: 'Curated classic 9×9 puzzles generated locally; each has a unique solution and a verified human-logical solve path using the sudoku-board technique detectors. The solution is kept here for the assistant (hints/checks) — do not reveal it to the player.',
  generatedAt: new Date().toISOString(),
  solver: 'puzzles/build-bank.mjs',
  levels: { 宗师: '23–25 givens; >=5 hard steps (advanced + XY-chain), >=4 distinct advanced/brutal families, 6–9 non-basic steps' },
  puzzles: [],
}
const levelCount = { 宗师: 0 }
const primaryCount = {}
const solutionKeys = new Set()
const signatureCount = {}

function save() {
  fs.writeFileSync(OUT, JSON.stringify(bank, null, 2) + '\n')
}

let attempts = 0
let accepted = 0
while (attempts < MAX_ATTEMPTS && Date.now() - T0 < MAX_MS && accepted < 12) {
  attempts += 1
  // pick a target depth for a level that still needs puzzles
  const needLevels = LEVEL_ORDER.filter((l) => levelCount[l] < QUOTA[l])
  if (!needLevels.length) break
  const want = needLevels[attempts % needLevels.length]
  const targets = RANDOM_TARGETS[want]
  const targetClues = targets[Math.floor(Math.random() * targets.length)]
  const made = carve(targetClues)
  if (!made) continue
  const givens = {}
  for (const k of CELLS) {
    const [r, c] = RC(k)
    const d = made.puzzle[IDX(r, c)]
    if (d) givens[k] = d
  }
  const givensKey = CELLS.map((k) => givens[k] || 0).join('')
  if (solutionKeys.has(givensKey)) continue
  const rating = rate(givens)
  if (!rating.ok) continue
  if (levelCount[rating.level] >= QUOTA[rating.level]) continue
  // uniqueness + stored solution cross-check
  if (countSolutions(made.puzzle.slice(), 2) !== 1) continue
  const solText = CELLS.map((k) => rating.solution[k]).join('')
  if (!solText || solText.length !== 81) continue
  const dupKey = Object.keys(givens).length + '|' + givensKey
  if (solutionKeys.has(dupKey)) continue
  // diversity: prefer unique primary focus per level; allow a duplicate only after enough attempts
  const pcKey = rating.level + ':' + rating.primary
  const duplicate = (primaryCount[pcKey] || 0) > 0
  if (duplicate && attempts < 2500) continue
  if ((primaryCount[pcKey] || 0) >= 2) continue
  // signature diversity for advanced
  const sigKey = rating.level + ':' + rating.signature.join('+')
  if ((signatureCount[sigKey] || 0) >= 1 && attempts < 2000) continue
  if ((signatureCount[sigKey] || 0) >= 2) continue

  solutionKeys.add(givensKey)
  solutionKeys.add(dupKey)
  primaryCount[pcKey] = (primaryCount[pcKey] || 0) + 1
  signatureCount[sigKey] = (signatureCount[sigKey] || 0) + 1
  levelCount[rating.level] += 1
  accepted += 1
  const gridRows = []
  const solRows = []
  for (let r = 1; r <= 9; r += 1) {
    let g = ''
    let s = ''
    for (let c = 1; c <= 9; c += 1) {
      const k = 'r' + r + 'c' + c
      g += givens[k] || '.'
      s += rating.solution[k]
    }
    gridRows.push(g)
    solRows.push(s)
  }
  bank.puzzles.push({
    tempOrder: accepted,
    level: rating.level,
    givensCount: made.clues,
    focus: rating.primary,
    focusZh: rating.primaryZh,
    signature: rating.signature,
    tags: rating.signature.map((id) => (TECH.get(id) || {}).zh || id),
    grid: gridRows,
    givens,
    solution: solRows,
    path: rating.path,
    stats: { nakedSingles: rating.naked, hiddenSingles: rating.hidden, nonBasicSteps: rating.path.length, advancedSteps: rating.advancedCount, simpleSteps: rating.simpleCount, brutalSteps: rating.brutalCount, hardSteps: rating.hardCount },
    attemptsUsed: attempts,
  })
  save()
  console.log('accepted', accepted, rating.level, 'clues', made.clues, 'hard', rating.hardCount, 'focus', rating.primaryZh, 'path', rating.path.map((p) => p.id + (p.placements ? `+${p.placements}` : '') + (p.eliminations ? `-${p.eliminations}` : '')).join(' > '), 'attempt', attempts)
  if (accepted >= 5) break
}

// assign stable IDs, titles, sort by level + original order
const levelIndex = { 中等: 0, 进阶: 0, 挑战: 0 }
bank.puzzles.sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) || a.tempOrder - b.tempOrder)
bank.puzzles.forEach((p, i) => {
  const li = levelIndex[p.level]++
  p.id = ID_PREFIX + String(i + 1).padStart(2, '0')
  p.title = '经典 9×9 · ' + p.level + '练习 ' + CN_NUM[li]
  p.subtitle = '经典 9×9 · 3×3 宫 · ' + p.givensCount + ' 给定 · 唯一解'
  delete p.tempOrder
})
bank.generatedAt = new Date().toISOString()
bank.generated = { attempts, puzzles: bank.puzzles.length, levels: levelCount, elapsedMs: Date.now() - T0 }
save()
console.log('DONE', JSON.stringify(bank.generated))
for (const p of bank.puzzles) console.log(p.id, p.level, p.givensCount, p.focusZh, '|', p.tags.join(' / '))
