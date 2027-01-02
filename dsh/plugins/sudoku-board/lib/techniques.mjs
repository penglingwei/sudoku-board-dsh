/**
 * sudoku.coach technique engine for fast-think / local verification.
 *
 * Pure ESM, no dependencies. Input is a sudoku-board state snapshot:
 *   { values: {r1c1: 5, ...} | valuesText, candidates: {r1c2: [2,3,...]}, variant?, ... }
 * Output is deterministic: pattern cells, placements, eliminations and ops that
 * can be passed straight to `sudoku_board({action:'apply', base, ops})`.
 *
 * Catalog + EN/中文 names live in lib/techniques-catalog.mjs. The engine is
 * classic 9×9 (rows / columns / 3×3 boxes); chaos/irregular boards are rejected
 * with a clear error so fast-think falls back to the main model.
 */
import { TECHNIQUES, getTechnique } from './techniques-catalog.mjs'

/* ------------------------------------------------------------------ cells */

const cellAt = (r, c) => 'r' + r + 'c' + c
const ALL_CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) ALL_CELLS.push(cellAt(r, c))

export function parseCell(input) {
  const s = String(input || '').trim().toLowerCase()
  let m = /^r([1-9])c([1-9])$/.exec(s)
  if (m) return cellAt(Number(m[1]), Number(m[2]))
  m = /^([a-i])([1-9])$/.exec(s)
  if (m) return cellAt(Number(m[2]), m[1].charCodeAt(0) - 96)
  return null
}

export function parseCellList(input) {
  const list = Array.isArray(input) ? input : String(input || '').split(/[\s,，;；]+/)
  const out = []
  for (const raw of list) {
    const c = parseCell(raw)
    if (c && !out.includes(c)) out.push(c)
  }
  return out
}

const R = (cell) => Number(cell[1])
const C = (cell) => Number(cell[3])
const B = (cell) => Math.floor((R(cell) - 1) / 3) * 3 + Math.floor((C(cell) - 1) / 3) + 1

function range(start, end) { const a = []; for (let i = start; i <= end; i += 1) a.push(i); return a }
const rowCells = (r) => range(1, 9).map((c) => cellAt(r, c))
const colCells = (c) => range(1, 9).map((r) => cellAt(r, c))
const boxCells = (b) => {
  const r0 = Math.floor((b - 1) / 3) * 3 + 1
  const c0 = ((b - 1) % 3) * 3 + 1
  const out = []
  for (let r = r0; r < r0 + 3; r += 1) for (let c = c0; c < c0 + 3; c += 1) out.push(cellAt(r, c))
  return out
}
const makeUnit = (kind, index, cells) => ({ kind, index, id: kind[0] + index, cells })
const ROW_UNITS = range(1, 9).map((r) => makeUnit('row', r, rowCells(r)))
const COL_UNITS = range(1, 9).map((c) => makeUnit('col', c, colCells(c)))
const BOX_UNITS = range(1, 9).map((b) => makeUnit('box', b, boxCells(b)))
const UNITS = [...ROW_UNITS, ...COL_UNITS, ...BOX_UNITS]
const UNITS_OF_CELL = new Map(ALL_CELLS.map((cell) => [cell, [ROW_UNITS[R(cell) - 1], COL_UNITS[C(cell) - 1], BOX_UNITS[B(cell) - 1]]]))
const PEERS = new Map(ALL_CELLS.map((cell) => {
  const set = new Set()
  for (const u of UNITS_OF_CELL.get(cell)) for (const x of u.cells) if (x !== cell) set.add(x)
  return [cell, set]
}))
const isPeer = (a, b) => a !== b && PEERS.get(a).has(b)
const commonPeerCells = (ends, exclude) => {
  const ex = new Set([...ends, ...(exclude || [])])
  const out = []
  for (const cell of ALL_CELLS) {
    if (ex.has(cell)) continue
    if (ends.every((e) => isPeer(cell, e))) out.push(cell)
  }
  return out
}

/* --------------------------------------------------------------- text/NLP */

/** Normalise a technique name / sentence for alias scanning. */
export function normalizeTechniqueText(input) {
  return String(input || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u00a0\-_—–·•.,，。:：;；!！?？"'“”‘’()（）\[\]【】{}《》<>]/g, '')
    .replace(/／/g, '/')
}

const ALIAS_INDEX = (() => {
  const rows = []
  for (const t of TECHNIQUES) {
    const seen = new Set()
    for (const term of [t.id, ...t.aliases]) {
      const norm = normalizeTechniqueText(term)
      if (!norm || norm.length < 2 || seen.has(norm)) continue
      // 2-letter ASCII aliases (UR / ER) are only safe for exact name lookup, not free-text scanning.
      if (norm.length < 3 && /^[a-z0-9]+$/.test(norm)) continue
      seen.add(norm)
      rows.push({ norm, entry: t, term })
    }
  }
  rows.sort((a, b) => b.norm.length - a.norm.length)
  return rows
})()

/** Find all technique names in a free-text vibe sentence (longest match wins). */
export function resolveTechniques(text) {
  const norm = normalizeTechniqueText(text)
  const matches = []
  let i = 0
  while (i < norm.length) {
    let hit = null
    for (const row of ALIAS_INDEX) {
      if (row.norm.length > norm.length - i) continue
      if (norm.startsWith(row.norm, i)) { hit = row; break }
    }
    if (hit) {
      matches.push({ id: hit.entry.id, term: hit.term, start: i, end: i + hit.norm.length })
      i += hit.norm.length
    } else i += 1
  }
  const unique = []
  for (const m of matches) {
    let u = unique.find((x) => x.id === m.id)
    if (!u) { u = { ...getTechnique(m.id), matchedTerms: [] }; unique.push(u) }
    if (!u.matchedTerms.includes(m.term)) u.matchedTerms.push(m.term)
  }
  return { normalized: norm, matches, unique }
}

/** Resolve one name/id (alias, EN or 中文) to catalog entries. */
export function resolveTechniqueName(name) {
  const norm = normalizeTechniqueText(name)
  if (!norm) return []
  const exact = TECHNIQUES.filter((t) => t.id === String(name || '').trim() || t.aliases.some((a) => normalizeTechniqueText(a) === norm))
  if (exact.length) {
    // Prefer an exact id, then the entry whose alias equals the full name (not a parent entry).
    const byId = exact.find((t) => t.id === String(name || '').trim())
    return byId ? [byId] : exact
  }
  const fuzzy = []
  for (const t of TECHNIQUES) {
    if (t.aliases.some((a) => normalizeTechniqueText(a).includes(norm) || norm.includes(normalizeTechniqueText(a)))) fuzzy.push(t)
  }
  // Drop entries covered by a more specific match (e.g. 唯一矩形 vs 第一类唯一矩形).
  return fuzzy
}

export function listTechniques(query) {
  if (!query) return TECHNIQUES.slice()
  const norm = normalizeTechniqueText(query)
  return TECHNIQUES.filter((t) =>
    normalizeTechniqueText(t.id).includes(norm) || normalizeTechniqueText(t.en).includes(norm) || normalizeTechniqueText(t.zh).includes(norm)
    || t.aliases.some((a) => normalizeTechniqueText(a).includes(norm)))
}

/* ------------------------------------------------------------ vibe quote */

/**
 * Parse a selection reference embedded in a user message. Supported forms:
 *   [r4c8,r5c8@Mefr#369e2254]                    legacy selection quote
 *   > [r4c8,r5c8@Mefr#369e2254]                  ... as a markdown blockquote
 *   @Mefr#369e2254:analyze[r4c8,r5c8]            tag-with-cells inserted by 记录/分析/提示
 *   @Mefr#369e2254:analyze                       plain tag (no cells; cells = [])
 * Returns { cells, puzzle, stateId, raw, purpose?, format } or null. Parsing only —
 * the Host key-state snapshot (snapshots/<stateId>.json) / reference is the source of truth.
 */
export function parseVibeQuote(text) {
  const src = String(text || '')
  const m = /\[\s*([^\]@]+?)\s*@\s*([A-Za-z0-9_]+)\s*#\s*([0-9a-fA-F]{8})\s*\]/.exec(src)
  if (m) {
    const cells = parseCellList(m[1])
    if (!cells.length) return null
    return { cells, puzzle: m[2], stateId: m[3].toLowerCase(), raw: m[0] }
  }
  const tag = /@\s*([A-Za-z0-9_]+)\s*#\s*([0-9a-fA-F]{8})\s*:\s*(record|analyze|hint)\s*(?:\[\s*([^\]]*?)\s*\])?/.exec(src)
  if (!tag) return null
  const cells = tag[4] ? parseCellList(tag[4]) : []
  return { cells, puzzle: tag[1], stateId: tag[2].toLowerCase(), raw: tag[0], purpose: tag[3] }
}

/** Remove selection quotes / tags with cells / markdown quote markers so only the user's own words remain. */
export function stripVibeQuotes(text) {
  return String(text || '')
    .replace(/\[\s*[^\]@]+?\s*@\s*[A-Za-z0-9_]+\s*#\s*[0-9a-fA-F]{8}\s*\]/g, ' ')
    .replace(/@\s*[A-Za-z0-9_]+\s*#\s*[0-9a-fA-F]{8}\s*:\s*(?:record|analyze|hint)\s*(?:\[[^\]]*\])?/g, ' ')
    .replace(/^\s*>\s?/gm, '').trim()
}

/* ----------------------------------------------------------------- board */

function parseValues(state) {
  const values = new Map()
  const raw = state && state.values
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      const cell = parseCell(k)
      const d = Number(v)
      if (cell && Number.isInteger(d) && d >= 1 && d <= 9) values.set(cell, d)
    }
    return values
  }
  let text = ''
  if (typeof raw === 'string') text = raw
  else if (state && typeof state.valuesText === 'string') text = state.valuesText
  const compact = String(text || '').replace(/[^0-9.]/g, '')
  for (let i = 0; i < Math.min(81, compact.length); i += 1) {
    const ch = compact[i]
    if (ch >= '1' && ch <= '9') values.set(ALL_CELLS[i], Number(ch))
  }
  return values
}

function parseCandidateMap(state) {
  const map = new Map()
  const raw = state && state.candidates
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return map
  for (const [k, v] of Object.entries(raw)) {
    const cell = parseCell(k)
    if (!cell) continue
    const arr = Array.isArray(v) ? v : (typeof v === 'string' ? v.split('') : [])
    const set = new Set()
    for (const x of arr) { const d = Number(x); if (Number.isInteger(d) && d >= 1 && d <= 9) set.add(d) }
    if (set.size) map.set(cell, set)
  }
  return map
}

function legalCandidates(values, cell) {
  if (values.has(cell)) return new Set()
  const used = new Set()
  for (const p of PEERS.get(cell)) if (values.has(p)) used.add(values.get(p))
  const out = new Set()
  for (let d = 1; d <= 9; d += 1) if (!used.has(d)) out.add(d)
  return out
}

/**
 * Build the classic board view from a state snapshot.
 * options: { autoCandidates: 'missing'|'all'|'none' (default 'missing'), cleanCandidates: false, variant }
 */
export function buildBoard(state, options = {}) {
  const autoMode = options.autoCandidates === undefined ? 'missing' : options.autoCandidates
  const warnings = []
  const errors = []
  const values = parseValues(state)
  const candidates = parseCandidateMap(state)
  const stateVariant = state && (state.variant === 'classic' || state.givens) ? 'classic' : (state && state.clues ? 'chaos' : 'classic')
  const variant = options.variant || stateVariant
  if (variant !== 'classic') {
    errors.push('sudoku.coach techniques assume the classic 9×9 grid with 3×3 boxes; this state looks like a chaos/irregular board (use the chaos solver instead)')
  }
  // placed-value duplicate check
  const dup = new Set()
  for (const unit of UNITS) {
    const seen = new Map()
    for (const cell of unit.cells) {
      if (!values.has(cell)) continue
      const d = values.get(cell)
      if (seen.has(d)) { dup.add(`${unit.kind} ${unit.index}: ${seen.get(d)} / ${cell} = ${d}`); } else seen.set(d, cell)
    }
  }
  if (dup.size) errors.push('duplicate placed digits: ' + [...dup].slice(0, 4).join('; '))
  // Candidates: ignore entries on filled cells; fill missing when requested.
  const legal = new Map()
  const autoFilled = []
  const stale = []
  for (const cell of ALL_CELLS) {
    const lg = legalCandidates(values, cell)
    legal.set(cell, lg)
    if (values.has(cell)) { candidates.delete(cell); continue }
    const had = candidates.has(cell)
    if (!had || autoMode === 'all') {
      if (autoMode !== 'none') { candidates.set(cell, new Set(lg)); if (!had) autoFilled.push(cell) }
      else if (!had) candidates.set(cell, new Set())
    } else if (autoMode === 'missing') {
      // keep user candidates; stale ones are flagged/cleaned below
    }
  }
  for (const cell of ALL_CELLS) {
    if (values.has(cell)) continue
    const set = candidates.get(cell) || new Set()
    const lg = legal.get(cell)
    const bad = [...set].filter((d) => !lg.has(d))
    if (bad.length) {
      stale.push({ cell, digits: bad })
      if (options.cleanCandidates === true) for (const d of bad) set.delete(d)
    }
  }
  if (stale.length) warnings.push('stale candidates (conflict with placed digits): ' + stale.slice(0, 8).map((s) => `${s.cell}:${s.digits.join('')}`).join(', ') + (stale.length > 8 ? ' …' : ''))
  if (autoFilled.length) warnings.push('auto-filled candidates for ' + autoFilled.length + ' empty cell(s) with no candidate marks')
  const board = {
    variant: 'classic',
    values,
    candidates,
    legal,
    stale,
    autoFilled,
    warnings,
    errors,
    cells: ALL_CELLS,
  }
  return board
}

/* --------------------------------------------------------------- helpers */

const emptyCells = (board) => ALL_CELLS.filter((c) => !board.values.has(c))
const cands = (board, cell) => board.candidates.get(cell) || new Set()
const hasCand = (board, cell, d) => cands(board, cell).has(d)
const valueAt = (board, cell) => (board.values.has(cell) ? board.values.get(cell) : 0)
const fmtUnit = (u) => u.kind === 'row' ? `第 ${u.index} 行` : u.kind === 'col' ? `第 ${u.index} 列` : `第 ${u.index} 宫`
const digitsText = (ds) => '[' + ds.join(',') + ']'
const elimText = (elims) => elims.map((e) => `${e.cell}:${e.digit}`).join('、')

function dedupeElims(list) {
  const seen = new Set()
  const out = []
  for (const e of list) {
    if (!e || !e.cell || !e.digit) continue
    const k = e.cell + ':' + e.digit
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ cell: e.cell, digit: e.digit })
  }
  return out
}

function commonPeerElims(board, ends, digit, exclude) {
  const out = []
  for (const cell of commonPeerCells(ends, exclude)) {
    if (hasCand(board, cell, digit)) out.push({ cell, digit })
  }
  return out
}

function eliminationsSignature(elims) {
  return elims.map((e) => e.cell + ':' + e.digit).sort().join(',')
}

const ALL_DIGITS = range(1, 9)

/* --------------------------------------------------------------- singles */

function detectLastDigit(board) {
  const matches = []
  const seen = new Set()
  for (const unit of UNITS) {
    const empties = unit.cells.filter((c) => !board.values.has(c))
    if (empties.length !== 1) continue
    const cell = empties[0]
    const placed = new Set(unit.cells.filter((c) => board.values.has(c)).map((c) => board.values.get(c)))
    const missing = ALL_DIGITS.filter((d) => !placed.has(d))
    if (missing.length !== 1) continue
    const digit = missing[0]
    if (seen.has(cell + ':' + digit)) continue
    seen.add(cell + ':' + digit)
    matches.push({
      digit, kind: 'last-digit', patternCells: [cell], placements: [{ cell, digit }], eliminations: [],
      units: UNITS_OF_CELL.get(cell).map((u) => ({ kind: u.kind, index: u.index })),
      explanation: `最后数：${fmtUnit(unit)}只剩 ${cell} 一个空格，缺少数字 ${digit}，填 ${cell}=${digit}。`,
    })
  }
  return matches
}

function detectHiddenSingle(board, scope) {
  const allow = scope === 'box' ? new Set(['box']) : scope === 'line' ? new Set(['row', 'col']) : new Set(['row', 'col', 'box'])
  const matches = []
  const seen = new Set()
  for (const unit of UNITS) {
    if (!allow.has(unit.kind)) continue
    for (const digit of ALL_DIGITS) {
      const positions = unit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
      if (positions.length !== 1) continue
      const cell = positions[0]
      if (board.values.get(cell) === digit) continue
      const key = cell + ':' + digit
      if (seen.has(key)) continue
      seen.add(key)
      matches.push({
        digit, kind: 'hidden-single', patternCells: [cell], placements: [{ cell, digit }], eliminations: [],
        units: [{ kind: unit.kind, index: unit.index }],
        explanation: `排除法：在${fmtUnit(unit)}内，数字 ${digit} 只能放在 ${cell}（其它格都不能放 ${digit}），填 ${cell}=${digit}。`,
      })
    }
  }
  return matches
}

function detectNakedSingle(board) {
  const matches = []
  for (const cell of emptyCells(board)) {
    const cs = cands(board, cell)
    if (cs.size !== 1) continue
    const digit = [...cs][0]
    matches.push({
      digit, kind: 'naked-single', patternCells: [cell], placements: [{ cell, digit }], eliminations: [],
      units: UNITS_OF_CELL.get(cell).map((u) => ({ kind: u.kind, index: u.index })),
      explanation: `唯一余数：${cell} 只剩候选 ${digit}，填 ${cell}=${digit}。`,
    })
  }
  return matches
}

/* --------------------------------------------------------------- subsets */

function detectNakedSubset(board, k) {
  const matches = []
  const seen = new Set()
  for (const unit of UNITS) {
    const cells = unit.cells.filter((c) => !board.values.has(c) && cands(board, c).size >= 2 && cands(board, c).size <= k)
    if (cells.length < k) continue
    const combos = combinations(cells, k)
    for (const combo of combos) {
      const union = new Set()
      for (const c of combo) for (const d of cands(board, c)) union.add(d)
      if (union.size !== k) continue
      const digits = [...union].sort((a, b) => a - b)
      const inSet = new Set(combo)
      const elims = []
      for (const other of unit.cells) {
        if (inSet.has(other) || board.values.has(other)) continue
        for (const d of digits) if (hasCand(board, other, d)) elims.push({ cell: other, digit: d })
      }
      // Keep zero-elimination ("inert") patterns too: a user may select a closed
      // triple/pair and say "三数对" even though nothing can be eliminated. These
      // are filtered out unless they overlap the selection (see detectTechnique).
      const inert = elims.length === 0
      const key = unit.id + '|' + combo.slice().sort().join(',') + '|' + digits.join('') + '|' + eliminationsSignature(elims)
      if (seen.has(key)) continue
      seen.add(key)
      const name = k === 2 ? '显性数对' : k === 3 ? '显性三数组' : '显性四数组'
      matches.push({
        digit: null, kind: 'naked-' + (k === 2 ? 'pair' : k === 3 ? 'triple' : 'quad'),
        patternCells: combo.slice(), units: [{ kind: unit.kind, index: unit.index }],
        placements: [], eliminations: dedupeElims(elims), digits,
        ...(inert ? { inert: true } : {}),
        explanation: `${name}：${fmtUnit(unit)}的 ${combo.join('、')} 候选合起来只有 ${digitsText(digits)}，这几格被 ${digitsText(digits)} 占满；${inert
          ? `${fmtUnit(unit)}其它格已经没有这些候选，无需排除（技巧成立，但无可排除项，盘面不变）。`
          : `排除${fmtUnit(unit)}其它格的这些候选：${elimText(elims)}。`}`,
      })
    }
  }
  return matches
}

function detectHiddenSubset(board, k) {
  const matches = []
  const seen = new Set()
  for (const unit of UNITS) {
    const digitPositions = new Map()
    for (const d of ALL_DIGITS) {
      const positions = unit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, d))
      if (positions.length >= 2 && positions.length <= k) digitPositions.set(d, positions)
    }
    const digitsAvail = [...digitPositions.keys()]
    if (digitsAvail.length < k) continue
    for (const combo of combinations(digitsAvail, k)) {
      const cellsSet = new Set()
      for (const d of combo) for (const c of digitPositions.get(d)) cellsSet.add(c)
      if (cellsSet.size !== k) continue
      const cells = [...cellsSet]
      const digitSet = new Set(combo)
      const elims = []
      for (const c of cells) for (const d of cands(board, c)) if (!digitSet.has(d)) elims.push({ cell: c, digit: d })
      const inert = elims.length === 0
      const key = unit.id + '|' + combo.join(',') + '|' + cells.slice().sort().join(',') + '|' + eliminationsSignature(elims)
      if (seen.has(key)) continue
      seen.add(key)
      const name = k === 2 ? '隐性数对' : k === 3 ? '隐性三数组' : '隐性四数组'
      const comboD = combo.slice().sort((a, b) => a - b)
      matches.push({
        digit: null, kind: 'hidden-' + (k === 2 ? 'pair' : k === 3 ? 'triple' : 'quad'),
        patternCells: cells.slice(), units: [{ kind: unit.kind, index: unit.index }],
        placements: [], eliminations: dedupeElims(elims), digits: comboD,
        ...(inert ? { inert: true } : {}),
        explanation: `${name}：${fmtUnit(unit)}内数字 ${digitsText(comboD)} 只出现在 ${cells.join('、')} 这 ${k} 格；${inert
          ? `这几格也恰好只含这些候选，无需删除（技巧成立，但无可排除项，盘面不变）。`
          : `这几格只能放 ${digitsText(comboD)}，删掉格内其它候选：${elimText(elims)}。`}`,
      })
    }
  }
  return matches
}

/* ------------------------------------------------------- locked candidate */

function detectLockedCandidate(board) {
  const out = []
  const seen = new Set()
  const add = (kind, digit, patternCells, elims, units, explanation) => {
    if (!elims.length) return
    const key = digit + '|' + eliminationsSignature(elims) + '|' + patternCells.slice().sort().join(',')
    if (seen.has(key)) return
    seen.add(key)
    out.push({ digit, kind: 'locked-' + kind, patternCells: patternCells.slice(), units, placements: [], eliminations: dedupeElims(elims), explanation })
  }
  // Pointing: digit in a box restricted to one row/col.
  for (const box of BOX_UNITS) {
    for (const d of ALL_DIGITS) {
      const cells = box.cells.filter((c) => !board.values.has(c) && hasCand(board, c, d))
      if (cells.length === 1) {
        // 宫剩余（单格）：数字 d 在第 b 宫只剩 1 个位置 → 直接填（hidden single in box）
        out.push({ digit: d, kind: 'box-remainder', patternCells: cells.slice(), units: [{ kind: 'box', index: box.index }], placements: [{ cell: cells[0], digit: d }], eliminations: [],
          explanation: `宫剩余（单格）：第 ${box.index} 宫的数字 ${d} 只剩 ${cells[0]} 一个位置 → 填 ${d}。` })
        continue
      }
      if (cells.length < 2) continue
      const rows = new Set(cells.map(R))
      const cols = new Set(cells.map(C))
      if (rows.size === 1) {
        const row = ROW_UNITS[[...rows][0] - 1]
        const elims = row.cells.filter((c) => !box.cells.includes(c) && !board.values.has(c) && hasCand(board, c, d)).map((c) => ({ cell: c, digit: d }))
        add('pointing', d, cells, elims, [{ kind: 'box', index: box.index }, { kind: 'row', index: row.index }],
          `区块排除法（Pointing）：第 ${box.index} 宫的数字 ${d} 只出现在 ${cells.join('、')}（都在${fmtUnit(row)}）；第 ${row.index} 行其它格的 ${d} 可排除：${elimText(elims)}。`)
      }
      if (cols.size === 1) {
        const col = COL_UNITS[[...cols][0] - 1]
        const elims = col.cells.filter((c) => !box.cells.includes(c) && !board.values.has(c) && hasCand(board, c, d)).map((c) => ({ cell: c, digit: d }))
        add('pointing', d, cells, elims, [{ kind: 'box', index: box.index }, { kind: 'col', index: col.index }],
          `区块排除法（Pointing）：第 ${box.index} 宫的数字 ${d} 只出现在 ${cells.join('、')}（都在${fmtUnit(col)}）；第 ${col.index} 列其它格的 ${d} 可排除：${elimText(elims)}。`)
      }
    }
  }
  // Claiming: digit in a row/col restricted to one box.
  for (const line of [...ROW_UNITS, ...COL_UNITS]) {
    for (const d of ALL_DIGITS) {
      const cells = line.cells.filter((c) => !board.values.has(c) && hasCand(board, c, d))
      if (cells.length === 1) {
        // 行列剩余（单格）：数字 d 在行/列只剩 1 个位置 → 直接填
        out.push({ digit: d, kind: 'line-remainder', patternCells: cells.slice(), units: [{ kind: line.kind, index: line.index }], placements: [{ cell: cells[0], digit: d }], eliminations: [],
          explanation: `行列剩余（单格）：${fmtUnit(line)}的数字 ${d} 只剩 ${cells[0]} 一个位置 → 填 ${d}。` })
        continue
      }
      if (cells.length < 2) continue
      const boxes = new Set(cells.map(B))
      if (boxes.size !== 1) continue
      const box = BOX_UNITS[[...boxes][0] - 1]
      const elims = box.cells.filter((c) => !line.cells.includes(c) && !board.values.has(c) && hasCand(board, c, d)).map((c) => ({ cell: c, digit: d }))
      add('claiming', d, cells, elims, [{ kind: line.kind, index: line.index }, { kind: 'box', index: box.index }],
        `区块排除法（Claiming）：${fmtUnit(line)}的数字 ${d} 只出现在 ${cells.join('、')}（都在第 ${box.index} 宫）；第 ${box.index} 宫其它格的 ${d} 可排除：${elimText(elims)}。`)
    }
  }
  return out
}

/* ------------------------------------------------------- 续二十二：剩余 / X环 */
// 用户 2026-12-28 21:43：「加一个『剩余』工具，各种剩余、包括 group 剩余，都在这个工具下。比如
// r7c9 和 r9c9 的 1 是同一宫同一列，所以能排除其他 c9 的 1。」
// 用户 22:09：「r4c4 的 3 和 9 以及它们的染色组成环了，但是点数链没有识别出来」→ 数链加 X环（偶环/
// 奇环；有删数报删数，无删数报「成环无可排除」inert）。
// 剩余家族四个细粒度策略：
//   - 单格剩余 = 某数字在某行/列/宫只剩 1 个位置（复用 hidden-single 检测器）
//   - 宫剩余   = 某数字在某宫只剩 ≥2 个位置且都在同一行/列（pointing），排该行/列宫外
//   - 行列剩余 = 某数字在某行/列只剩 ≥2 个位置且都在同一宫（claiming），排该宫行/列外
//   - group剩余 = 某数字的一组 ≥2 个剩余格同时在 ≥2 个单元里都是完整剩余位置（如 r7c9+r9c9
//                 既是宫9的1剩余、又是列9的1剩余）→ 同时看见整组的格可排除该数字
const sameUnitPeer = (a, b) => a !== b && (R(a) === R(b) || C(a) === C(b) || B(a) === B(b))

function candidatesOfDigit(board, d) {
  const out = []
  for (const cell of ALL_CELLS) if (!board.values.has(cell) && hasCand(board, cell, d)) out.push(cell)
  return out
}

function detectBoxRemainder(board) {
  const out = []
  for (const box of BOX_UNITS) {
    for (const d of ALL_DIGITS) {
      const cells = box.cells.filter((c) => !board.values.has(c) && hasCand(board, c, d))
      if (cells.length < 2) continue
      const rows = new Set(cells.map(R))
      const cols = new Set(cells.map(C))
      if (rows.size === 1) {
        const row = ROW_UNITS[[...rows][0] - 1]
        const elims = row.cells.filter((c) => !box.cells.includes(c) && !board.values.has(c) && hasCand(board, c, d)).map((c) => ({ cell: c, digit: d }))
        if (!elims.length) continue
        out.push({ digit: d, kind: 'box-remainder', patternCells: cells.slice(), units: [{ kind: 'box', index: box.index }, { kind: 'row', index: row.index }], placements: [], eliminations: dedupeElims(elims),
          explanation: `宫剩余：第 ${box.index} 宫的数字 ${d} 只剩 ${cells.join('、')}（都在第 ${row.index} 行）→ 第 ${row.index} 行其它格的 ${d} 可排除：${elimText(elims)}。` })
      }
      if (cols.size === 1) {
        const col = COL_UNITS[[...cols][0] - 1]
        const elims = col.cells.filter((c) => !box.cells.includes(c) && !board.values.has(c) && hasCand(board, c, d)).map((c) => ({ cell: c, digit: d }))
        if (!elims.length) continue
        out.push({ digit: d, kind: 'box-remainder', patternCells: cells.slice(), units: [{ kind: 'box', index: box.index }, { kind: 'col', index: col.index }], placements: [], eliminations: dedupeElims(elims),
          explanation: `宫剩余：第 ${box.index} 宫的数字 ${d} 只剩 ${cells.join('、')}（都在第 ${col.index} 列）→ 第 ${col.index} 列其它格的 ${d} 可排除：${elimText(elims)}。` })
      }
    }
  }
  return out
}

function detectLineRemainder(board) {
  const out = []
  for (const line of [...ROW_UNITS, ...COL_UNITS]) {
    for (const d of ALL_DIGITS) {
      const cells = line.cells.filter((c) => !board.values.has(c) && hasCand(board, c, d))
      if (cells.length < 2) continue
      const boxes = new Set(cells.map(B))
      if (boxes.size !== 1) continue
      const box = BOX_UNITS[[...boxes][0] - 1]
      const elims = box.cells.filter((c) => !line.cells.includes(c) && !board.values.has(c) && hasCand(board, c, d)).map((c) => ({ cell: c, digit: d }))
      if (!elims.length) continue
      out.push({ digit: d, kind: 'line-remainder', patternCells: cells.slice(), units: [{ kind: line.kind, index: line.index }, { kind: 'box', index: box.index }], placements: [], eliminations: dedupeElims(elims),
        explanation: `行列剩余：${fmtUnit(line)}的数字 ${d} 只剩 ${cells.join('、')}（都在第 ${box.index} 宫）→ 第 ${box.index} 宫其它格的 ${d} 可排除：${elimText(elims)}。` })
    }
  }
  return out
}

function detectGroupRemainder(board) {
  // group剩余：某数字在一个单元（宫 / 行 / 列）里的剩余位置是一组 ≥2 格（group）；把该数字从
  // 「同时看见整组所有格」的候选里排除。例：r7c9、r9c9 的 1 是第 9 宫的剩余组且同在第 9 列
  // → 其它 c9 的 1（所有看见整组的格）都能排除。
  const out = []
  const seen = new Set()
  for (const d of ALL_DIGITS) {
    for (const unit of UNITS) {
      const cells = unit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, d))
      if (cells.length < 2) continue
      const elims = []
      for (const c of ALL_CELLS) {
        if (cells.includes(c) || board.values.has(c) || !hasCand(board, c, d)) continue
        if (cells.every((p) => sameUnitPeer(c, p))) elims.push({ cell: c, digit: d })
      }
      if (!elims.length) continue
      const key = d + '|' + cells.slice().sort().join(',') + '|' + eliminationsSignature(elims)
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ digit: d, kind: 'group-remainder', patternCells: cells.slice(), units: [{ kind: unit.kind, index: unit.index }], placements: [], eliminations: dedupeElims(elims),
        explanation: `group剩余：${fmtUnit(unit)}的数字 ${d} 的剩余位置是一组 ${cells.join('、')} → 同时看见整组的格可排除 ${d}：${elimText(elims)}。` })
    }
  }
  return out
}

function detectXCycle(board) {
  const out = []
  for (const d of ALL_DIGITS) {
    const cells = candidatesOfDigit(board, d)
    const adj = new Map(cells.map((c) => [c, new Set()]))
    const edge = (a, b) => { if (a === b) return; adj.get(a).add(b); adj.get(b).add(a) }
    for (const unit of UNITS) {
      const u = unit.cells.filter((c) => cells.includes(c))
      if (u.length === 2) edge(u[0], u[1])
    }
    const seen = new Set()
    for (const start of cells) {
      if (seen.has(start)) continue
      const comp = []
      const stack = [start]
      const color = new Map([[start, 0]])
      seen.add(start)
      let odd = false
      while (stack.length) {
        const u = stack.pop()
        comp.push(u)
        for (const v of adj.get(u)) {
          if (!color.has(v)) { color.set(v, 1 - color.get(u)); seen.add(v); stack.push(v) }
          else if (color.get(v) === color.get(u)) odd = true
        }
      }
      const edges = comp.reduce((n, u) => n + adj.get(u).size, 0) / 2
      if (comp.length < 3 || edges < comp.length) continue // a ring needs a cycle (E ≥ V)
      // 续三十七：把环上的强链边作为 links（预览画链 + 相关性打分）；同一环内的边都收集（强关系）。
      const ringEdges = []
      const compSet = new Set(comp)
      for (const u of comp) { for (const v of adj.get(u)) { if (!compSet.has(v)) continue; const a = u < v ? u : v; const b = u < v ? v : u; if (!ringEdges.some((p) => p[0] === a && p[1] === b)) ringEdges.push([a, b]) } }
      const cycleLinks = ringEdges.map(([a, b]) => ({ kind: 'strong', from: a + ':' + d, to: b + ':' + d }))
      if (odd) {
        out.push({ digit: d, kind: 'x-cycle', patternCells: comp.slice().sort(), units: [], placements: [], eliminations: [], odd: true, links: cycleLinks,
          explanation: `X环（奇环）：数字 ${d} 的强链在 ${comp.join('、')} 成奇环（同色相冲）→ 这些候选不能同时成立（检查候选是否过期）；本工具不自动删数。` })
        continue
      }
      const A = comp.filter((c) => color.get(c) === 0)
      const B = comp.filter((c) => color.get(c) === 1)
      const elims = []
      for (const c of cells) {
        if (color.has(c)) continue
        const seesA = A.some((a) => sameUnitPeer(c, a))
        const seesB = B.some((b) => sameUnitPeer(c, b))
        if (seesA && seesB) elims.push({ cell: c, digit: d })
      }
      const ringTxt = comp.join('、')
      if (elims.length) {
        out.push({ digit: d, kind: 'x-cycle', patternCells: comp.slice().sort(), units: [], placements: [], eliminations: dedupeElims(elims), links: cycleLinks,
          explanation: `X环（偶环）：数字 ${d} 的强链环 ${ringTxt}（A=${A.join('、')} / B=${B.join('、')}）；同时看见两种颜色的 ${d} 可排除：${elimText(elims)}。` })
      } else {
        // inert ring (even, no eliminations): surfaced only with includeInert / selection — the
        // 数链 tool then says 「成环（偶环）· 无可排除」 instead of falsely claiming nothing exists.
        out.push({ digit: d, kind: 'x-cycle', patternCells: comp.slice().sort(), units: [], placements: [], eliminations: [], inertRing: true, links: cycleLinks,
          explanation: `X环（偶环）：数字 ${d} 的强链环 ${ringTxt}（${comp.length} 格偶环，A=${A.join('、')} / B=${B.join('、')}）；环上没有同时看见两种颜色的 ${d}，环本身不产生删数（不是矛盾）。` })
      }
    }
  }
  return out
}

/**
 * 续二十二 (22:26 user): 「工具的数链等工具，除了考虑我选的格子，也要考虑我的染色和我画的强弱链」
 * 强链环（XY环 / 染色环）：把「双值格（同格恰 2 候选，左右互斥）+ 同数字共轭对（强链）」作为
 * 强关系边，在候选图上找**跨多个数字**的环（单一数字的环由 X环 负责）。用户的双色网/染色与画的
 * 强链都落在同一张强关系图/候选里，所以环会穿过染色格；染色/链端点还作为选区参与判定。
 * 偶环：A/B 两色自洽；若某候选同时看见一枚 A 色与一枚 B 色（同格互斥或同数字同单元）→ 可删；无 → 成环但无可排除
 * （inert，不是矛盾）。同色互见（同格/同数字同单元）→ 该色全不成立、另一色全成立：删该色全部候选 +
 * 所有看见真色候选的格候选。奇环（强边同色）：同色相冲（检查候选是否过期）。
 */
function detectStrongRing(board) {
  const nodes = []
  for (const cell of ALL_CELLS) {
    if (board.values.has(cell)) continue
    for (const d of cands(board, cell)) nodes.push(cell + ':' + d)
  }
  const nodeSet = new Set(nodes)
  const adj = new Map(nodes.map((n) => [n, new Set()]))
  const addEdge = (a, b) => {
    if (!nodeSet.has(a) || !nodeSet.has(b) || a === b) return
    adj.get(a).add(b); adj.get(b).add(a)
  }
  const key = (cell, d) => cell + ':' + d
  // bivalue cells: exactly two candidates → strong link between them
  for (const cell of ALL_CELLS) {
    if (board.values.has(cell)) continue
    const cs = [...cands(board, cell)]
    if (cs.length === 2) addEdge(key(cell, cs[0]), key(cell, cs[1]))
  }
  // conjugate pairs per unit per digit → strong link
  for (const digit of ALL_DIGITS) {
    for (const unit of UNITS) {
      const u = unit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
      if (u.length === 2) addEdge(key(u[0], digit), key(u[1], digit))
    }
  }
  // user-drawn strong links (single-candidate endpoints): valid strong links are already in the
  // graph above (bivalue / conjugate); count how many of the user's strong links the ring respects.
  let userStrong = 0
  for (const lk of (board.userLinks || [])) {
    if (!lk || lk.kind !== 'strong') continue
    const a = lk.from && lk.from.cell ? key(lk.from.cell, lk.from.digit) : null
    const b = lk.to && lk.to.cell ? key(lk.to.cell, lk.to.digit) : null
    if (a && b && adj.get(a) && adj.get(b) && adj.get(a).has(b)) userStrong += 1
  }
  const seen = new Set()
  const matches = []
  for (const start of nodes) {
    if (seen.has(start)) continue
    const comp = []
    const stack = [start]
    const color = new Map([[start, 0]])
    seen.add(start)
    let odd = false
    while (stack.length) {
      const u = stack.pop()
      comp.push(u)
      for (const v of adj.get(u)) {
        if (!color.has(v)) { color.set(v, 1 - color.get(u)); seen.add(v); stack.push(v) }
        else if (color.get(v) === color.get(u)) odd = true
      }
    }
    const edges = comp.reduce((n, u) => n + adj.get(u).size, 0) / 2
    if (comp.length < 4 || edges < comp.length) continue
    const digits = [...new Set(comp.map((k) => Number(k.split(':')[1])))].sort((a, b) => a - b)
    if (digits.length < 2) continue // single-digit rings belong to X环
    const ringCells = [...new Set(comp.map((k) => k.split(':')[0]))].sort()
    // 续三十七：环内强关系边（强链环全部是强边）→ 预览画链 + 相关性；按固定顺序去重。
    const ringLinks = []
    { const set = new Set(comp); const seenPair = new Set()
      for (const u of comp) for (const v of adj.get(u)) { if (!set.has(v) || u === v) continue; const pair = u < v ? u + '|' + v : v + '|' + u; if (seenPair.has(pair)) continue; seenPair.add(pair); ringLinks.push({ kind: 'strong', from: u, to: v }) } }
    // 续三十三（2026-12-29 17:17 用户 Nx58 ba23e814「r1c8 和 r4c8 这两个 57 相关的强弱环没有识别出来」）：
    // 2 格双数字强链环（同两格的两个数字都在同一单元共轭：5/7 在列 8，各只有这两格）不经过强关系图的偶环
    // （同格 5/7 是弱关系，不在强边里；两数字各成 2 节点强分量）→ 由下方「2 格双数字强链环」专门补；
    // 整盘无用户线索由隐性数对报；用户画了链/选了两格时作为强链环命中。这里仍跳过 2 格强分量。
    if (ringCells.length < 3) continue
    const A = comp.filter((k) => color.get(k) === 0)
    const B = comp.filter((k) => color.get(k) === 1)
    const suffix = (userStrong ? `（含你画的 ${userStrong} 条有效强链）` : '') + (ringCells.length === 2 ? '（2 格双数字强链环 = 两数字在同单元共轭 + 同格互斥，等价隐性数对）' : '')
    if (odd) {
      matches.push({
        digit: null, kind: 'strong-ring', patternCells: ringCells, ringNodes: comp.slice(), units: [], links: ringLinks, placements: [], eliminations: [], odd: true, digits,
        explanation: `强链环（XY环/染色环）：候选 ${comp.join('、')} 的强关系（双值格 + 共轭对${suffix}）成奇环（同色相冲）→ 这些候选不能同时成立（检查候选是否过期）；本工具不自动删数。`,
      })
      continue
    }
    // 续二十四（2026-12-29 09:22/09:25 用户）: a candidate conflicts with a net node when they are in
    // the same cell (any two digits exclude each other) OR the same digit in peer cells. The old
    // check only looked at same-digit A/B peers and missed same-cell conflicts (r5c5:2 seeing A
    // r2c5:2 same-digit + B r5c5:6 same-cell; r2c5:5 seeing A r2c5:2 + B r2c5:4 same-cell), and it
    // ignored same-colour conflicts (two B nodes seeing each other → B is false / A is true).
    const conflict = (a, b) => {
      if (a === b) return false
      const [ca, da] = a.split(':'); const [cb, db] = b.split(':')
      if (ca === cb) return true
      return da === db && sameUnitPeer(ca, cb)
    }
    const conflictingPairs = (list) => {
      const out = []
      for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
        if (conflict(list[i], list[j])) out.push([list[i], list[j]])
      }
      return out
    }
    const aConf = conflictingPairs(A)
    const bConf = conflictingPairs(B)
    if (aConf.length || bConf.length) {
      if (aConf.length && bConf.length) {
        // Both colours conflict with themselves → the candidate marks are contradictory (stale /
        // incomplete) — report the contradiction, never auto-delete.
        matches.push({
          digit: null, kind: 'strong-ring', patternCells: ringCells, ringNodes: comp.slice(), units: [], links: ringLinks, placements: [], eliminations: [], odd: true, digits,
          explanation: `强链环（XY环/染色环）：强关系（双值格 + 共轭对${suffix}）里 A、B 两色都有同色互见（${aConf.concat(bConf).slice(0, 4).map((p) => p.join('~')).join('、')}）→ 候选标记自相矛盾（检查是否过期/未全标）；本工具不自动删数。`,
        })
        continue
      }
      // One colour conflicts with itself → that colour is impossible, the other colour is true.
      const dead = aConf.length ? A : B
      const live = aConf.length ? B : A
      const deadSet = new Set(dead)
      const elims = []
      const seenElim = new Set()
      const pushElim = (k) => {
        if (seenElim.has(k) || !nodeSet.has(k)) return
        const [c, d] = k.split(':')
        seenElim.add(k); elims.push({ cell: c, digit: Number(d) })
      }
      // (a) every candidate of the impossible colour is false
      for (const k of dead) pushElim(k)
      // (b) the true colour's candidates are true → every candidate conflicting with one is false
      for (const k of nodes) {
        if (color.has(k)) continue
        if (live.some((l) => conflict(k, l))) pushElim(k)
      }
      if (elims.length) {
        matches.push({
          digit: null, kind: 'strong-ring', patternCells: ringCells, ringNodes: comp.slice(), units: [], links: ringLinks, placements: [], eliminations: dedupeElims(elims), digits,
          explanation: `强链环（XY环/染色环）：强关系（双值格 + 共轭对${suffix}）里 ${aConf.length ? 'A' : 'B'} 色同色互见（${(aConf.length ? aConf : bConf).slice(0, 3).map((p) => p.join('~')).join('、')}）→ 该色全部不成立、另一色全部成立；排除该色候选 + 所有看见真色候选的候选：${elimText(elims)}。`,
        })
      } else {
        matches.push({
          digit: null, kind: 'strong-ring', patternCells: ringCells, ringNodes: comp.slice(), units: [], links: ringLinks, placements: [], eliminations: [], inertRing: true, digits,
          explanation: `强链环（XY环/染色环）：强关系（双值格 + 共轭对${suffix}）里有一色同色互见，但按当前候选没有可删项。`,
        })
      }
      continue
    }
    const elims = []
    for (const n of nodes) {
      if (color.has(n)) continue
      const [c, ds] = n.split(':'); const d = Number(ds)
      if (A.some((k) => conflict(n, k)) && B.some((k) => conflict(n, k))) elims.push({ cell: c, digit: d })
    }
    if (elims.length) {
      matches.push({
        digit: null, kind: 'strong-ring', patternCells: ringCells, ringNodes: comp.slice(), units: [], links: ringLinks, placements: [], eliminations: dedupeElims(elims), digits,
        explanation: `强链环（XY环/染色环）：强关系（双值格 + 共轭对${suffix}）成偶环 ${ringCells.join('、')}；A=${A.join('、')} / B=${B.join('、')}；同时看见 A、B 两色（同格互斥或同数字同单元）的候选可排除：${elimText(elims)}。`,
      })
    } else {
      matches.push({
        digit: null, kind: 'strong-ring', patternCells: ringCells, ringNodes: comp.slice(), units: [], links: ringLinks, placements: [], eliminations: [], inertRing: true, digits,
        explanation: `强链环（XY环/染色环）：强关系（双值格 + 共轭对${suffix}）成偶环 ${ringCells.join('、')}；A=${A.join('、')} / B=${B.join('、')}；环上没有同时看见 A、B 两色（同格互斥或同数字同单元）的候选 → 成环但无可排除（不是矛盾）。`,
      })
    }
  }
  // 续三十三（用户 Nx58 ba23e814 17:17）：2 格双数字强链环（两数字在同一单元都只出现在同样两格：
  // 如列 8 的 5 与 7 都只在 r1c8、r4c8）——两数字共轭 + 同格互斥 → 两格只能放 [5,7]（等价隐性数对），
  // 排除两格内其它候选。仅当用户画了这两格之间的有效强链、或两格都被选中时命中（整盘无用户线索不主动报，
  // 由隐性数对负责；否则每个隐性数对都会多报一条环）。
  {
    const selSet = new Set(Array.isArray(board.selectionCells) ? board.selectionCells : [])
    const localStrong = (a, b, d) => (board.userLinks || []).some((lk) => {
      if (!lk || lk.kind !== 'strong') return false
      const fa = lk.from && lk.from.cell; const fb = lk.to && lk.to.cell
      if (!fa || !fb) return false
      return Number(lk.from.digit) === d && Number(lk.to.digit) === d && ((fa === a && fb === b) || (fa === b && fb === a))
    })
    const twoSeen = new Set()
    for (const unit of UNITS) {
      const perDigit = new Map()
      for (const d of ALL_DIGITS) {
        const cs = unit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, d))
        if (cs.length === 2) perDigit.set(d, cs.slice().sort())
      }
      const ds = [...perDigit.keys()]
      for (let i = 0; i < ds.length; i += 1) for (let j = i + 1; j < ds.length; j += 1) {
        const a = perDigit.get(ds[i]); const b = perDigit.get(ds[j])
        if (a[0] !== b[0] || a[1] !== b[1]) continue
        const [ca, cb] = a; const d1 = ds[i]; const d2 = ds[j]
        const bothSelected = selSet.has(ca) && selSet.has(cb)
        const ls = localStrong(ca, cb, d1) || localStrong(ca, cb, d2)
        if (!bothSelected && !ls) continue
        const key = ca + ',' + cb + '|' + d1 + ',' + d2
        if (twoSeen.has(key)) continue
        twoSeen.add(key)
        const ringNodes = [ca + ':' + d1, ca + ':' + d2, cb + ':' + d1, cb + ':' + d2]
        const ringCells = [ca, cb].sort()
        const elims = []
        for (const c of [ca, cb]) for (const d of cands(board, c)) if (d !== d1 && d !== d2) elims.push({ cell: c, digit: d })
        const unitName = unit.kind === 'row' ? '第 ' + unit.index + ' 行' : unit.kind === 'col' ? '第 ' + unit.index + ' 列' : '第 ' + unit.index + ' 宫'
        const note = ls ? '（含你画的有效强链）' : '（两格都在所选格内）'
        if (elims.length) {
          matches.push({
            digit: null, kind: 'strong-ring', patternCells: ringCells, ringNodes, units: [{ kind: unit.kind, index: unit.index }],
            placements: [], eliminations: dedupeElims(elims), digits: [d1, d2], twoCellRing: true,
            explanation: `强链环（XY环/染色环）：${unitName}内数字 ${d1}、${d2} 都只出现在 ${ca}、${cb}${note} → 同格互斥 + 共轭成 2 格双数字强链环（等价隐性数对）：这两格只能放 [${d1},${d2}]，排除格内其它候选 ${elimText(elims)}。`,
          })
        } else {
          matches.push({
            digit: null, kind: 'strong-ring', patternCells: ringCells, ringNodes, units: [{ kind: unit.kind, index: unit.index }],
            placements: [], eliminations: [], digits: [d1, d2], twoCellRing: true, inertRing: true,
            explanation: `强链环（XY环/染色环）：${unitName}内数字 ${d1}、${d2} 都只出现在 ${ca}、${cb}${note} → 两格只能放 [${d1},${d2}]（等价显性数对），环内无其它候选可删。`,
          })
        }
      }
    }
  }
  return matches
}

/* ------------------------------------------------------------------ fish */

function combinations(list, k, start = 0, prefix = [], out = []) {
  if (prefix.length === k) { out.push(prefix.slice()); return out }
  for (let i = start; i <= list.length - (k - prefix.length); i += 1) {
    prefix.push(list[i])
    combinations(list, k, i + 1, prefix, out)
    prefix.pop()
  }
  return out
}

const perpIndex = (cell, orientation) => orientation === 'row' ? C(cell) : R(cell)
const baseIndex = (cell, orientation) => orientation === 'row' ? R(cell) : C(cell)
const perpUnit = (index, orientation) => orientation === 'row' ? COL_UNITS[index - 1] : ROW_UNITS[index - 1]

function detectFish(board, n) {
  const matches = []
  const seen = new Set()
  for (const digit of ALL_DIGITS) {
    for (const orientation of ['row', 'col']) {
      const bases = []
      for (const unit of (orientation === 'row' ? ROW_UNITS : COL_UNITS)) {
        const cells = unit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
        if (cells.length >= 2) bases.push({ unit, index: unit.index, cells })
      }
      if (bases.length < n) continue
      for (const combo of combinations(bases, n)) {
        const coverSet = new Set()
        for (const b of combo) for (const c of b.cells) coverSet.add(perpIndex(c, orientation))
        if (coverSet.size !== n) continue
        const baseSet = new Set(combo.map((b) => b.index))
        const elims = []
        for (const ci of coverSet) {
          for (const c of perpUnit(ci, orientation).cells) {
            if (baseSet.has(baseIndex(c, orientation))) continue
            if (!board.values.has(c) && hasCand(board, c, digit)) elims.push({ cell: c, digit })
          }
        }
        if (!elims.length) continue
        const pattern = combo.flatMap((b) => b.cells).sort()
        const key = digit + '|' + orientation + '|' + combo.map((b) => b.index).join(',') + '|' + eliminationsSignature(elims)
        if (seen.has(key)) continue
        seen.add(key)
        const cover = [...coverSet].sort((a, b) => a - b)
        const names = { 2: 'X翼（二阶鱼）', 3: '剑鱼（三阶鱼）', 4: '水母（四阶鱼）' }
        const baseLabel = orientation === 'row' ? '行' : '列'
        const coverLabel = orientation === 'row' ? '列' : '行'
        matches.push({
          digit, kind: 'fish-' + n, patternCells: pattern,
          units: combo.map((b) => ({ kind: b.unit.kind, index: b.index })).concat(cover.map((i) => ({ kind: orientation === 'row' ? 'col' : 'row', index: i }))),
          placements: [], eliminations: dedupeElims(elims), cover,
          explanation: `${names[n]}：数字 ${digit} 在第 ${combo.map((b) => b.index).join('、')} ${baseLabel}都只落在第 ${cover.join('、')} ${coverLabel}（共 ${n} 个${coverLabel}）；从这些${coverLabel}的其它格排除 ${digit}：${elimText(elims)}。`,
        })
      }
    }
  }
  return matches
}

function detectFinnedFish(board, n) {
  const matches = []
  const seen = new Set()
  const names = { 2: '带鳍/退化X翼（二阶鱼）', 3: '带鳍/退化剑鱼（三阶鱼）', 4: '带鳍/退化水母（四阶鱼）' }
  for (const digit of ALL_DIGITS) {
    for (const orientation of ['row', 'col']) {
      const bases = []
      for (const unit of (orientation === 'row' ? ROW_UNITS : COL_UNITS)) {
        const cells = unit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
        if (cells.length >= 2) bases.push({ unit, index: unit.index, cells })
      }
      if (bases.length < n) continue
      for (const combo of combinations(bases, n)) {
        const allCover = new Set()
        for (const b of combo) for (const c of b.cells) allCover.add(perpIndex(c, orientation))
        if (allCover.size <= n) continue // basic fish or hidden single territory
        const coverChoices = combinations([...allCover].sort((a, b) => a - b), n)
        for (const cover of coverChoices) {
          const coverSet = new Set(cover)
          const baseSet = new Set(combo.map((b) => b.index))
          const fins = []
          let ok = true
          for (const b of combo) {
            let inCover = 0
            for (const c of b.cells) {
              if (coverSet.has(perpIndex(c, orientation))) inCover += 1
              else fins.push(c)
            }
            if (inCover < 1) { ok = false; break } // every base line needs ≥1 candidate in the cover lines
          }
          if (!ok || !fins.length) continue
          const finBoxes = new Set(fins.map(B))
          if (finBoxes.size !== 1) continue // all fins must share one box
          const finBox = BOX_UNITS[[...finBoxes][0] - 1]
          const elims = []
          for (const ci of cover) {
            for (const c of perpUnit(ci, orientation).cells) {
              if (baseSet.has(baseIndex(c, orientation))) continue
              if (B(c) !== finBox.index) continue
              if (!board.values.has(c) && hasCand(board, c, digit)) elims.push({ cell: c, digit })
            }
          }
          // 续二十二 (22:18 user「这个4的带鳍二阶鱼没识别出来」)：成鱼但鳍宫∩覆盖线上没有
          // 该数字候选时，保留为 inert 命中（「成鱼但无可排除」），不再当作没识别。
          const inert = elims.length === 0
          const pattern = [...new Set([...combo.flatMap((b) => b.cells), ...fins])].sort()
          const key = digit + '|fin|' + orientation + '|' + combo.map((b) => b.index).join(',') + '|' + cover.join(',') + '|' + eliminationsSignature(elims)
          if (seen.has(key)) continue
          seen.add(key)
          const baseLabel = orientation === 'row' ? '行' : '列'
          const coverLabel = orientation === 'row' ? '列' : '行'
          matches.push({
            digit, kind: 'finned-fish-' + n, patternCells: pattern, fins: fins.slice(), finBox: finBox.index, inert,
            units: combo.map((b) => ({ kind: b.unit.kind, index: b.index })).concat(cover.map((i) => ({ kind: orientation === 'row' ? 'col' : 'row', index: i })), [{ kind: 'box', index: finBox.index }]),
            placements: [], eliminations: dedupeElims(elims), cover,
            explanation: inert
              ? `${names[n]}：数字 ${digit} 在第 ${combo.map((b) => b.index).join('、')} ${baseLabel}的候选除第 ${cover.join('、')} ${coverLabel}外，还多出“鳍”${fins.join('、')}（都在第 ${finBox.index} 宫）；但第 ${finBox.index} 宫的${coverLabel}上已没有其它可排除的 ${digit} → 成鱼但无可排除（不是矛盾）。`
              : `${names[n]}：数字 ${digit} 在第 ${combo.map((b) => b.index).join('、')} ${baseLabel}的候选除第 ${cover.join('、')} ${coverLabel}外，还多出“鳍”${fins.join('、')}（都在第 ${finBox.index} 宫）；若鳍为真则该宫排除 ${digit}，若鳍全假则退化为鱼；因此排除鳍宫∩覆盖线上的 ${digit}：${elimText(elims)}。`,
          })
        }
      }
    }
  }
  return matches
}

/* -------------------------------------------- single-digit 3-link patterns */

function conjugatePairs(board, digit) {
  const pairs = []
  for (const unit of UNITS) {
    const cells = unit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
    if (cells.length === 2) pairs.push({ a: cells[0], b: cells[1], unit })
  }
  return pairs
}

function detectSkyscraper(board) {
  const matches = []
  const seen = new Set()
  for (const digit of ALL_DIGITS) {
    for (const orientation of ['row', 'col']) {
      const lines = orientation === 'row' ? ROW_UNITS : COL_UNITS
      for (const floorUnit of lines) {
        const floorCands = floorUnit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
        if (floorCands.length < 2) continue
        for (const [f1, f2] of combinations(floorCands, 2)) {
          const wall1 = perpUnit(perpIndex(f1, orientation), orientation)
          const wall2 = perpUnit(perpIndex(f2, orientation), orientation)
          const wallCells1 = wall1.cells.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
          const wallCells2 = wall2.cells.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
          if (wallCells1.length !== 2 || wallCells2.length !== 2) continue
          const r1 = wallCells1.find((c) => c !== f1)
          const r2 = wallCells2.find((c) => c !== f2)
          if (!r1 || !r2 || r1 === r2) continue
          // X-Wing when the roofs share the parallel line (same row for row-oriented floor).
          if (baseIndex(r1, orientation) === baseIndex(r2, orientation)) continue
          const elims = commonPeerElims(board, [r1, r2], digit, [f1, f2, r1, r2])
          if (!elims.length) continue
          const pattern = [f1, f2, r1, r2].sort()
          const key = digit + '|sky|' + orientation + '|' + pattern.join(',') + '|' + eliminationsSignature(elims)
          if (seen.has(key)) continue
          seen.add(key)
          const wallKind = orientation === 'row' ? 'col' : 'row'
          matches.push({
            digit, kind: 'skyscraper', patternCells: pattern,
            units: [{ kind: floorUnit.kind, index: floorUnit.index }, { kind: wallKind, index: wall1.index }, { kind: wallKind, index: wall2.index }],
            // 续三十七：预览/相关性用链边（强-弱-强）：roof1 强链回 floor1 —弱链— floor2 强链到 roof2。
            links: [
              { kind: 'strong', from: r1 + ':' + digit, to: f1 + ':' + digit, unit: { kind: wallKind, index: wall1.index } },
              { kind: 'weak', from: f1 + ':' + digit, to: f2 + ':' + digit, unit: { kind: floorUnit.kind, index: floorUnit.index } },
              { kind: 'strong', from: f2 + ':' + digit, to: r2 + ':' + digit, unit: { kind: wallKind, index: wall2.index } },
            ],
            placements: [], eliminations: dedupeElims(elims),
            explanation: `摩天楼结构：数字 ${digit} 的“地板”${f1}、${f2} 在${fmtUnit(floorUnit)}（弱链）；两堵强链${wall1.index}${wallKind === 'col' ? '列' : '行'}（${f1}–${r1}）与${wall2.index}${wallKind === 'col' ? '列' : '行'}（${f2}–${r2}）的“屋顶”为 ${r1}、${r2}，至少一个为 ${digit}；排除同时看见两屋顶的 ${digit}：${elimText(elims)}。`,
          })
        }
      }
    }
  }
  return matches
}

function detectTwoStringKite(board) {
  const matches = []
  const seen = new Set()
  for (const digit of ALL_DIGITS) {
    const rowPairs = conjugatePairs(board, digit).filter((p) => p.unit.kind === 'row')
    const colPairs = conjugatePairs(board, digit).filter((p) => p.unit.kind === 'col')
    for (const rp of rowPairs) {
      for (const cp of colPairs) {
        const rowCells = [rp.a, rp.b]
        const colCells = [cp.a, cp.b]
        for (const rc of rowCells) {
          for (const cc of colCells) {
            if (rc === cc) continue // the body must be two different cells in one box
            if (B(rc) !== B(cc)) continue
            const otherRow = rowCells.find((c) => c !== rc)
            const otherCol = colCells.find((c) => c !== cc)
            if (!otherRow || !otherCol || otherRow === otherCol) continue
            const elims = commonPeerElims(board, [otherRow, otherCol], digit, [rp.a, rp.b, cp.a, cp.b])
            if (!elims.length) continue
            const pattern = [rp.a, rp.b, cp.a, cp.b].sort()
            const key = digit + '|kite|' + pattern.join(',') + '|' + eliminationsSignature(elims)
            if (seen.has(key)) continue
            seen.add(key)
            matches.push({
              digit, kind: 'two-string-kite', patternCells: pattern,
              units: [{ kind: 'row', index: rp.unit.index }, { kind: 'col', index: cp.unit.index }, { kind: 'box', index: B(rc) }],
              // 续三十七：预览/相关性链边（强-弱-强）：otherRow 强链 row 对 —弱链(同宫 rc-cc)— 强链 col 对到 otherCol。
              links: [
                { kind: 'strong', from: otherRow + ':' + digit, to: rc + ':' + digit, unit: { kind: 'row', index: rp.unit.index } },
                { kind: 'weak', from: rc + ':' + digit, to: cc + ':' + digit, unit: { kind: 'box', index: B(rc) } },
                { kind: 'strong', from: cc + ':' + digit, to: otherCol + ':' + digit, unit: { kind: 'col', index: cp.unit.index } },
              ],
              placements: [], eliminations: dedupeElims(elims),
              explanation: `双线风筝结构：数字 ${digit} 在第 ${rp.unit.index} 行强链（${rp.a}–${rp.b}）与第 ${cp.unit.index} 列强链（${cp.a}–${cp.b}）；${rc} 与 ${cc} 同在第 ${B(rc)} 宫（弱链），另两端 ${otherRow}、${otherCol} 至少一个为 ${digit}；排除同时看见这两端的 ${digit}：${elimText(elims)}。`,
            })
          }
        }
      }
    }
  }
  return matches
}

/** Generic same-digit alternating strong/weak chain search: strong-weak-strong (3 links) and +weak+strong (5 links). */
function singleDigitChains(board, digit, maxLinks = 5, limit = 24) {
  const strongEdges = conjugatePairs(board, digit)
  const strongByCell = new Map()
  for (const e of strongEdges) {
    for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) {
      if (!strongByCell.has(x)) strongByCell.set(x, [])
      strongByCell.get(x).push({ other: y, unit: e.unit })
    }
  }
  const weakPeers = (cell) => [...PEERS.get(cell)].filter((c) => !board.values.has(c) && hasCand(board, c, digit))
  const results = []
  const seen = new Set()
  const evaluate = (path, links) => {
    if (results.length >= limit) return
    const a = path[0]
    const z = path[path.length - 1]
    if (a === z) return
    const elims = commonPeerElims(board, [a, z], digit, path)
    if (!elims.length) return
    const pat = path.slice().sort()
    const key = digit + '|' + pat.join(',') + '|' + eliminationsSignature(elims)
    if (seen.has(key)) return
    seen.add(key)
    const strongUnits = links.filter((l) => l.kind === 'strong').map((l) => ({ kind: l.unit.kind, index: l.unit.index }))
    results.push({
      digit, kind: 'chain', patternCells: pat, units: strongUnits, placements: [],
      eliminations: dedupeElims(elims), links: links.map((l) => ({ kind: l.kind, from: l.from, to: l.to, ...(l.unit ? { unit: { kind: l.unit.kind, index: l.unit.index } } : {}) })),
      chain: path.slice(),
      explanation: `${links.length === 3 ? '三链强-弱-强' : '五链强-弱-强-弱-强'}：数字 ${digit} 的候选链 ${path.join(' → ')} 首尾都落在强链上，两端至少一个为 ${digit}；排除同时看见两端的 ${digit}：${elimText(elims)}。`,
    })
  }
  for (const e1 of strongEdges) {
    for (const [a, b] of [[e1.a, e1.b], [e1.b, e1.a]]) {
      const path = [a, b]
      const links = [{ kind: 'strong', from: a, to: b, unit: e1.unit }]
      for (const c of weakPeers(b)) {
        if (path.includes(c)) continue
        const weakUnit = UNITS_OF_CELL.get(b).find((u) => u.cells.includes(c))
        links.push({ kind: 'weak', from: b, to: c, unit: weakUnit }); path.push(c)
        for (const s2 of (strongByCell.get(c) || [])) {
          const d = s2.other
          if (path.includes(d)) continue
          links.push({ kind: 'strong', from: c, to: d, unit: s2.unit }); path.push(d)
          if (links.length >= 3) evaluate(path, links)
          if (links.length + 2 <= maxLinks) {
            for (const e2 of weakPeers(d)) {
              if (path.includes(e2)) continue
              const weakUnit2 = UNITS_OF_CELL.get(d).find((u) => u.cells.includes(e2))
              links.push({ kind: 'weak', from: d, to: e2, unit: weakUnit2 }); path.push(e2)
              for (const s3 of (strongByCell.get(e2) || [])) {
                const f = s3.other
                if (path.includes(f)) continue
                links.push({ kind: 'strong', from: e2, to: f, unit: s3.unit }); path.push(f)
                if (links.length >= 5) evaluate(path, links)
                path.pop(); links.pop()
              }
              path.pop(); links.pop()
            }
          }
          path.pop(); links.pop()
        }
        path.pop(); links.pop()
      }
    }
  }
  return results
}

function detectCrane(board) {
  const out = []
  const seen = new Set()
  for (const digit of ALL_DIGITS) {
    const chains = singleDigitChains(board, digit, 3, 16).filter((m) => m.links && m.links.length === 3)
    for (const m of chains) {
      // Strict Turbot/Crane shape: the weak link is NOT a box link (that is a Two-String Kite)
      // and the two strong links are not parallel walls (that is a Skyscraper). This keeps
      // Crane distinct; any remaining strong-weak-strong chain is a Turbot Crane.
      const strong = m.links.filter((l) => l.kind === 'strong')
      const weak = m.links.find((l) => l.kind === 'weak')
      const sk = strong.map((s) => s.unit && s.unit.kind)
      const wk = weak && weak.unit ? weak.unit.kind : null
      // Skyscraper: two parallel walls (both columns + floor row, or both rows + floor column).
      const sky = sk.length === 2 && ((sk[0] === 'col' && sk[1] === 'col' && wk === 'row') || (sk[0] === 'row' && sk[1] === 'row' && wk === 'col'))
      // Two-String Kite: one row strong link + one column strong link, weak link in a box.
      const kite = sk.length === 2 && wk === 'box' && sk.includes('row') && sk.includes('col')
      if (sky || kite) continue
      const key = m.patternCells.join(',') + '|' + eliminationsSignature(m.eliminations)
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ ...m, kind: 'crane', explanation: '起重机结构（Turbot 三链 强-弱-强）：' + m.explanation.replace(/^三链强-弱-强：/, '') })
      if (out.length >= 12) return out
    }
    if (out.length >= 12) break
  }
  return out
}

/**
 * 续三十二/三十三：分组单数链（Grouped X-Chain / 超X链 的单数字情形）。
 * 节点可为单格或同数字的一组格（2+ 格）；强链 = 两端互不重叠、合起来覆盖某单元里该数字全部候选
 * （组↔单 / 组↔组）；弱链 = 两端每格互相看见。链形为强-弱交替、首尾强链；**长度不再限制 3 链**
 * （3/5/7/9/11… 奇数链都搜；续三十三 2026-12-29 16:53 用户「用户画的 grouped 链不需要限制 3 链」）。
 * 端点可为单格或组；删「同时看见两端所有格」的该数字候选。
 * 为免整盘枚举爆炸：只从所选格出发、且链上须含 ≥2 个所选格（该数字候选）；focus 为空不报
 * （整盘 find 不走；调用方 includeGrouped 只在有选区/严格模式置位）。
 */
function groupedSingleDigitChains(board, digit, maxLinks = 11, limit = 12, focusCells = []) {
  const focus = Array.isArray(focusCells) ? focusCells.filter(Boolean) : []
  if (!focus.length) return []
  const focusSet = new Set(focus)
  const candCells = ALL_CELLS.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
  if (candCells.length < 3) return []
  const selectedCandCells = candCells.filter((c) => focusSet.has(c))
  if (selectedCandCells.length < 2) return [] // 至少两个所选格带该数字候选，否则用户没在画这条数字的链
  const selCand = new Set(selectedCandCells)
  const nodes = new Map()
  const addNode = (cells) => { const arr = cells.slice().sort(); const key = arr.join(','); if (!nodes.has(key)) nodes.set(key, { key, cells: arr }); return key }
  const strongAdj = new Map()
  const addStrong = (ka, kb, unit) => {
    if (ka === kb) return
    if (!strongAdj.has(ka)) strongAdj.set(ka, [])
    if (!strongAdj.has(kb)) strongAdj.set(kb, [])
    const push = (from, to) => { const list = strongAdj.get(from); if (!list.some((e) => e.to === to && e.unit && e.unit.kind === unit.kind && e.unit.index === unit.index)) list.push({ to, unit: { kind: unit.kind, index: unit.index } }) }
    push(ka, kb); push(kb, ka)
  }
  for (const unit of UNITS) {
    const cellsIn = unit.cells.filter((c) => candCells.includes(c))
    if (cellsIn.length < 2) continue
    // 单↔单共轭对（2 候选）也要进图：分组链的起止/中间都可以是单格共轭强链（如 r4c2:9 = r4c6:9）。
    if (cellsIn.length === 2) { addStrong(addNode([cellsIn[0]]), addNode([cellsIn[1]]), unit); continue }
    const n = cellsIn.length
    // 该单元候选的互补两组：G ↔ S\G；只取一种朝向（首格小者在前）；单↔单（共轭对）已由单候选链覆盖，跳过。
    for (let mask = 1; mask < (1 << n) - 1; mask += 1) {
      const g = []; const h = []
      for (let i = 0; i < n; i += 1) ((mask >> i) & 1 ? g : h).push(cellsIn[i])
      if (!g.length || !h.length || g[0] > h[0]) continue
      if (g.length === 1 && h.length === 1) continue
      addStrong(addNode(g), addNode(h), unit)
    }
  }
  if (!strongAdj.size) return []
  const allNodes = [...nodes.values()]
  const cellsOf = (key) => nodes.get(key).cells
  const disjoint = (a, b) => !a.some((c) => b.includes(c))
  const weakCache = new Map()
  const weakNeighbors = (key) => {
    if (weakCache.has(key)) return weakCache.get(key)
    const A = cellsOf(key)
    const out = []
    for (const node of allNodes) {
      if (node.key === key || !disjoint(A, node.cells)) continue
      let ok = true
      for (const a of A) { for (const b of node.cells) if (!PEERS.get(a).has(b)) { ok = false; break } if (!ok) break }
      if (ok) out.push(node.key)
    }
    weakCache.set(key, out)
    return out
  }
  const weakUnitOf = (ka, kb) => {
    const A = cellsOf(ka); const Bc = cellsOf(kb)
    for (const u of UNITS) { const set = new Set(u.cells); if (A.every((c) => set.has(c)) && Bc.every((c) => set.has(c))) return { kind: u.kind, index: u.index } }
    return null
  }
  const collect = []
  const seen = new Set()
  const evaluate = (pathNodes, links, usedSelected) => {
    if (collect.length >= 40 || usedSelected < 2) return
    const aCells = cellsOf(pathNodes[0]); const zCells = cellsOf(pathNodes[pathNodes.length - 1])
    if (aCells.some((c) => zCells.includes(c))) return
    // 续三十三：分组链按「用户画的链」= 两端都落在所选格上（起点/终点至少各含 1 个所选候选格；可含分组端点）。
    // 这样选 r3c2:5+r3c6:5 这种「只点在长链中间」的不会硬凑出 9 链（保留 R27/R28「不把无关长链搞进来」边界）。
    if (!zCells.some((c) => selCand.has(c))) return
    const pathCells = [...new Set(pathNodes.flatMap((k) => cellsOf(k)))]
    const elims = []
    for (const c of candCells) {
      if (pathCells.includes(c)) continue
      if (!aCells.every((x) => PEERS.get(c).has(x))) continue
      if (!zCells.every((x) => PEERS.get(c).has(x))) continue
      elims.push({ cell: c, digit })
    }
    if (!elims.length) return
    if (!pathNodes.some((k) => cellsOf(k).length > 1)) return // 至少一个分组节点（纯单格链归 X链/摩天楼等）
    const pat = pathCells.slice().sort()
    const key = digit + '|grp|' + pat.join(',') + '|' + eliminationsSignature(elims)
    if (seen.has(key)) return
    seen.add(key)
    const fmtNode = (k) => { const cs = cellsOf(k); return cs.length === 1 ? cs[0] : '{' + cs.join(',') + '}' }
    let chainDesc = ''
    for (let i = 0; i < pathNodes.length; i += 1) { chainDesc += fmtNode(pathNodes[i]); if (i < links.length) chainDesc += links[i].kind === 'strong' ? ' = ' : ' - ' }
    const strongUnits = links.filter((l) => l.kind === 'strong' && l.unit).map((l) => ({ kind: l.unit.kind, index: l.unit.index }))
    const endSel = [...new Set([...aCells, ...zCells])].filter((c) => selCand.has(c)).length
    collect.push({
      digit, kind: 'grouped-x-chain', grouped: true, patternCells: pat, units: strongUnits, placements: [],
      eliminations: dedupeElims(elims),
      links: links.map((l) => ({ kind: l.kind, from: l.from, to: l.to, ...(l.unit ? { unit: l.unit } : {}) })),
      chain: pathNodes.map((k) => cellsOf(k)), chainKeys: pathNodes.slice(),
      explanation: `分组单数链（Grouped X-Chain）：数字 ${digit} 的链 ${chainDesc}（强-弱交替、首尾强链；分组节点用 {…}）；两端至少一端为 ${digit} → 排除同时看见两端所有格的 ${digit}：${elimText(elims)}。`,
      _links: links.length, _endSel: endSel,
    })
  }
  const strongNeighbors = (key) => (strongAdj.get(key) || [])
  // 起点：包含所选候选格的节点（用户画的链经过这些格；只从这出发避免全图枚举）
  const startKeys = [...nodes.keys()].filter((k) => cellsOf(k).some((c) => selCand.has(c))).sort()
  let visits = 0; const maxVisits = 250000
  for (const start of startKeys) {
    for (const s1 of strongNeighbors(start)) {
      if (collect.length >= 40 || visits > maxVisits) break
      const path = [start]; const links = []; const used = new Set(cellsOf(start))
      let usedSelected = cellsOf(start).filter((c) => selCand.has(c)).length
      const cs1 = cellsOf(s1.to)
      if (cs1.some((c) => used.has(c))) continue
      cs1.forEach((c) => used.add(c)); path.push(s1.to); links.push({ kind: 'strong', from: start, to: s1.to, unit: s1.unit })
      usedSelected += cs1.filter((c) => selCand.has(c)).length
      const go = (cur, linkCount, lastKind, usedSel) => {
        if (collect.length >= 40 || visits > maxVisits) return
        if (linkCount >= 3 && links[linkCount - 1].kind === 'strong') evaluate(path, links, usedSel)
        if (linkCount >= maxLinks) return
        visits += 1
        if (lastKind === 'strong') {
          const wl = weakNeighbors(cur)
          for (let wi = 0; wi < wl.length && wi < 18; wi += 1) {
            const nk = wl[wi]
            if (nk === start) continue
            const cs = cellsOf(nk)
            if (cs.some((c) => used.has(c))) continue
            cs.forEach((c) => used.add(c)); path.push(nk); links.push({ kind: 'weak', from: cur, to: nk, unit: weakUnitOf(cur, nk) })
            go(nk, linkCount + 1, 'weak', usedSel + cs.filter((c) => selCand.has(c)).length)
            links.pop(); path.pop(); cs.forEach((c) => used.delete(c))
            if (collect.length >= 40 || visits > maxVisits) return
          }
        } else {
          for (const s of strongNeighbors(cur)) {
            if (s.to === start) continue
            const cs = cellsOf(s.to)
            if (cs.some((c) => used.has(c))) continue
            cs.forEach((c) => used.add(c)); path.push(s.to); links.push({ kind: 'strong', from: cur, to: s.to, unit: s.unit })
            go(s.to, linkCount + 1, 'strong', usedSel + cs.filter((c) => selCand.has(c)).length)
            links.pop(); path.pop(); cs.forEach((c) => used.delete(c))
            if (collect.length >= 40 || visits > maxVisits) return
          }
        }
      }
      go(s1.to, 1, 'strong', usedSelected)
    }
  }
  // 排序：短链优先（3 链先于 5/7/9/11）；同长：端点含所选格多者优先、pattern 小者优先；截 limit
  collect.sort((a, b) => a._links - b._links || b._endSel - a._endSel || a.patternCells.length - b.patternCells.length)
  return collect.slice(0, limit).map(({ _links, _endSel, ...m }) => m)
}

function detectXChain(board) {
  const out = []
  const focus = Array.isArray(board.selectionCells) ? board.selectionCells : []
  for (const digit of ALL_DIGITS) {
    for (const m of singleDigitChains(board, digit, 5, 16)) out.push({ ...m, kind: 'x-chain' })
    if (board.includeGrouped && focus.length) for (const m of groupedSingleDigitChains(board, digit, 9, 12, focus)) out.push({ ...m, kind: 'x-chain' })
    if (out.length >= 24) break
  }
  return out.slice(0, 24)
}

/* ------------------------------------------------------------------ wings */

function detectYWing(board) {
  const matches = []
  const seen = new Set()
  const bivalue = emptyCells(board).filter((c) => cands(board, c).size === 2)
  const peersOf = (c) => [...PEERS.get(c)].filter((x) => cands(board, x).size === 2)
  for (const pivot of bivalue) {
    const pcs = [...cands(board, pivot)]
    const [pa, pb] = pcs
    const wings = peersOf(pivot).filter((c) => c !== pivot)
    for (let i = 0; i < wings.length; i += 1) {
      for (let j = i + 1; j < wings.length; j += 1) {
        const w1 = wings[i]
        const w2 = wings[j]
        const c1 = cands(board, w1)
        const c2 = cands(board, w2)
        let common = null
        for (const d of c1) if (c2.has(d)) common = d
        if (common === null || common === pa || common === pb) continue
        const o1 = [...c1].find((d) => d !== common)
        const o2 = [...c2].find((d) => d !== common)
        if (o1 === o2) continue
        if (new Set([o1, o2]).size !== 2 || !new Set([pa, pb]).has(o1) || !new Set([pa, pb]).has(o2)) continue
        const elims = commonPeerElims(board, [w1, w2], common, [pivot, w1, w2])
        // 续五十一（2027-01-02 11:07 用户「各种翼可能都有问题哦，你都排查一下」）：成立但无可删的 Y 翼
        // 也报 inert（与 W 翼 / WXYZ 翼一致）——选枢轴+两翼 3 格时不再只是「未命中」。
        const inert = elims.length === 0
        const pattern = [pivot, w1, w2].sort()
        const key = common + '|' + pattern.join(',') + '|' + eliminationsSignature(elims)
        if (seen.has(key)) continue
        seen.add(key)
        const yPeers = commonPeerCells([w1, w2], [pivot, w1, w2])
        const yPeerDesc = yPeers.length ? yPeers.join('、') : '无'
        const yWhy = inert
          ? `同时看见两翼的格（${yPeerDesc}）都不能放 ${common}（已填/无该候选）→ 结构成立但无可排除（不是矛盾）。`
          : `排除同时看见两翼的 ${common}：${elimText(elims)}。`
        matches.push({
          digit: common, kind: 'y-wing', patternCells: [pivot, w1, w2],
          units: [], placements: [], eliminations: dedupeElims(elims),
          ...(inert ? { inert: true } : {}),
          explanation: `Y翼（XY-Wing）：枢轴 ${pivot} ${digitsText([pa, pb])}；两翼 ${w1} ${digitsText([...c1])} 与 ${w2} ${digitsText([...c2])} 都看见枢轴，公共候选 ${common}；两翼至少一个为 ${common}，${yWhy}`,
        })
      }
    }
  }
  return matches
}

function detectXYZWing(board) {
  const matches = []
  const seen = new Set()
  for (const pivot of emptyCells(board)) {
    const pcs = cands(board, pivot)
    if (pcs.size !== 3) continue
    const pset = [...pcs]
    const wings = [...PEERS.get(pivot)].filter((c) => !board.values.has(c) && cands(board, c).size === 2 && [...cands(board, c)].every((d) => pcs.has(d)))
    for (let i = 0; i < wings.length; i += 1) {
      for (let j = i + 1; j < wings.length; j += 1) {
        const w1 = wings[i]
        const w2 = wings[j]
        const c1 = cands(board, w1)
        const c2 = cands(board, w2)
        const common = [...c1].filter((d) => c2.has(d))
        if (common.length !== 1) continue
        const z = common[0]
        const u1 = [...c1].find((d) => d !== z)
        const u2 = [...c2].find((d) => d !== z)
        if (u1 === u2) continue
        if (!pset.includes(u1) || !pset.includes(u2) || !pset.includes(z)) continue
        if (new Set([u1, u2, z]).size !== 3) continue
        const elims = []
        for (const c of ALL_CELLS) {
          if (c === pivot || c === w1 || c === w2) continue
          if (!hasCand(board, c, z)) continue
          if (isPeer(c, pivot) && isPeer(c, w1) && isPeer(c, w2)) elims.push({ cell: c, digit: z })
        }
        // 续五十一：XYZ 翼也报 inert（成立但无可删；与 W / WXYZ 一致）。
        const inert = elims.length === 0
        const pattern = [pivot, w1, w2].sort()
        const key = z + '|' + pattern.join(',') + '|' + eliminationsSignature(elims)
        if (seen.has(key)) continue
        seen.add(key)
        const xPeers = commonPeerCells([pivot, w1, w2], [pivot, w1, w2])
        const xPeerDesc = xPeers.length ? xPeers.join('、') : '无'
        const xWhy = inert
          ? `同时看见枢轴与两翼的格（${xPeerDesc}）都不能放 ${z}（已填/无该候选）→ 结构成立但无可排除（不是矛盾）。`
          : `排除同时看见枢轴与两翼的 ${z}：${elimText(elims)}。`
        matches.push({
          digit: z, kind: 'xyz-wing', patternCells: [pivot, w1, w2],
          units: [], placements: [], eliminations: dedupeElims(elims),
          ...(inert ? { inert: true } : {}),
          explanation: `XYZ翼：枢轴 ${pivot} ${digitsText(pset)}；两翼 ${w1} ${digitsText([...c1])}、${w2} ${digitsText([...c2])} 都看见枢轴；枢轴或两翼中必有一个是 ${z}，${xWhy}`,
        })
      }
    }
  }
  return matches
}

function detectWWing(board) {
  const matches = []
  const seen = new Set()
  const bivalue = emptyCells(board).filter((c) => cands(board, c).size === 2)
  for (const digit of ALL_DIGITS) {
    const pairs = conjugatePairs(board, digit)
    if (!pairs.length) continue
    for (let i = 0; i < bivalue.length; i += 1) {
      for (let j = i + 1; j < bivalue.length; j += 1) {
        const A = bivalue[i]
        const Bc = bivalue[j]
        const ca = [...cands(board, A)]
        const cb = [...cands(board, Bc)]
        if (ca.length !== 2 || cb.length !== 2 || ca[0] !== cb[0] || ca[1] !== cb[1]) continue
        if (!ca.includes(digit)) continue
        const other = ca.find((d) => d !== digit)
        for (const pair of pairs) {
          if (pair.a === A || pair.a === Bc || pair.b === A || pair.b === Bc) continue
          const match1 = isPeer(pair.a, A) && isPeer(pair.b, Bc)
          const match2 = isPeer(pair.a, Bc) && isPeer(pair.b, A)
          if (!match1 && !match2) continue
          const elims = commonPeerElims(board, [A, Bc], other, [A, Bc, pair.a, pair.b])
          // 续四十九（12-31 17:07 用户 Nx73 反馈「r1c7 和 r7c8 的 W-Wings 没识别出来」）：
          // 旧版 `if (!elims.length) continue` 把「成立但无可删」的惰性 W 翼直接丢掉 → 选
          // r1c6+r7c8（{4,7}，7 强链 r2c4–r7c4）点翼只报未命中。WXYZ 翼/带鳍鱼/环都支持
          // inert（「成立但无可排除」），W 翼补上；有删数时文案不变（find / 下一步提示仍只取 active）。
          const inert = elims.length === 0
          const pattern = [A, Bc, pair.a, pair.b].sort()
          const key = digit + '|' + other + '|' + pattern.join(',') + '|' + eliminationsSignature(elims)
          if (seen.has(key)) continue
          seen.add(key)
          const commonPeers = commonPeerCells([A, Bc], [A, Bc, pair.a, pair.b])
          const peerDesc = commonPeers.length ? commonPeers.join('、') : '无'
          const why = inert
            ? `同时看见两格的格（${peerDesc}）都不能放 ${other}（已填/无该候选）→ 结构成立但无可排除（不是矛盾）。`
            : `排除同时看见两格的 ${other}：${elimText(elims)}。`
          matches.push({
            digit: other, kind: 'w-wing', patternCells: [A, Bc, pair.a, pair.b],
            units: [{ kind: pair.unit.kind, index: pair.unit.index }], placements: [], eliminations: dedupeElims(elims),
            // pair = 两个双值格（惰性 W 翼选区判定要求两格都被选中，见 logic-tools strictInstanceOk）。
            pair: [A, Bc],
            ...(inert ? { inert: true } : {}),
            explanation: `W翼：两个双值格 ${A}、${Bc} 都是 ${digitsText(ca)}；数字 ${digit} 的强链 ${pair.a}–${pair.b}（${fmtUnit(pair.unit)}）两端分别看见这两个格；两格至少一个是 ${other}，${why}`,
          })
        }
      }
    }
  }
  return matches
}

/* ------------------------------------------------------------ WXYZ-Wing (4Y-Wing) */

// 续三十（2026-12-29 13:47 用户「好的，补充 WXYZ-Wings，另外这个 WXYZ-Wings 不是有 r3c9n5
// 这个候选数可以删吗？」）：4 格 4 数字的 WXYZ 翼 = 两组互不重叠的 ALS 通过一个受限公共数 X
// 相连（2+2：两组都是 2 格 3 数字；1+3：1 个双值格 + 3 格 4 数字 ALS，双值格两数字都在大组里）。
// 两组公共数字恰为 2 个：X 是受限公共数（一组里 X 的每一处都与另一组每一处互见），Z 是另一个；
// A、B 中至少一边的 Z 为真 → 排除同时看见 A、B 中全部 Z 的格（在 A∪B 之外）。
// 若没有这样的目标格 → 仍报「成立但无可排除」inert（不是矛盾）。
function detectWXYZ(board) {
  const matches = []
  const seen = new Set()
  const empty = emptyCells(board).filter((c) => cands(board, c).size >= 2)
  const data = new Map()
  for (const c of empty) {
    const ds = [...cands(board, c)].sort((a, b) => a - b)
    let m = 0
    for (const d of ds) m |= 1 << (d - 1)
    data.set(c, { ds, m })
  }
  const pop = (m) => { let n = 0; while (m) { n += m & 1; m >>= 1 } return n }
  const maskOf = (cells) => { let m = 0; for (const c of cells) m |= data.get(c).m; return m }
  const digitsOfMask = (m) => { const out = []; for (let d = 1; d <= 9; d += 1) if (m & (1 << (d - 1))) out.push(d); return out }
  const mk = (cells) => { const m = maskOf(cells); return { cells: cells.slice().sort(), digits: digitsOfMask(m), mask: m, occ: null } }
  const occOf = (g, d) => g.cells.filter((c) => data.get(c).ds.includes(d))
  const restricted = (g1, g2, d) => {
    const a = occOf(g1, d)
    const b = occOf(g2, d)
    return a.length > 0 && b.length > 0 && a.every((x) => b.every((y) => isPeer(x, y)))
  }
  const targetsFor = (gA, gB, z) => {
    const occA = occOf(gA, z)
    const occB = occOf(gB, z)
    if (!occA.length || !occB.length) return []
    const inPat = new Set([...gA.cells, ...gB.cells])
    const out = []
    for (const c of emptyCells(board)) {
      if (inPat.has(c) || !hasCand(board, c, z)) continue
      if (occA.every((o) => isPeer(c, o)) && occB.every((o) => isPeer(c, o))) out.push(c)
    }
    return out
  }
  const addMatch = (gA, gB, x, z) => {
    const common = gA.digits.filter((d) => gB.digits.includes(d))
    const targets = targetsFor(gA, gB, z)
    const elims = targets.map((cell) => ({ cell, digit: z }))
    const inert = elims.length === 0
    const pattern = [...gA.cells, ...gB.cells].sort()
    const key = z + '|' + x + '|' + pattern.join(',')
    if (seen.has(key)) return
    seen.add(key)
    const aDesc = gA.cells.join('、') + ' ' + digitsText(gA.digits)
    const bDesc = gB.cells.join('、') + ' ' + digitsText(gB.digits)
    const why = inert
      ? `盘面上没有同时看见 A、B 中全部 ${z} 的候选格 → 结构成立但无可排除（不是矛盾）。`
      : `排除同时看见 A、B 中全部 ${z} 的格：${elimText(elims)}。`
    matches.push({
      digit: z, kind: 'wxyz-wing', patternCells: pattern, units: [], placements: [],
      eliminations: dedupeElims(elims),
      ...(inert ? { inert: true } : {}),
      explanation: `WXYZ翼（4Y翼）：ALS A 组 ${aDesc} + B 组 ${bDesc}；公共数字 ${digitsText(common)}，受限公共数 X=${x}（A、B 中 ${x} 的每一处都互见），Z=${z}；两组中至少一边的 ${z} 为真，${why}`,
    })
  }
  // 见性约束（WXYZ 翼是「一个枢纽 + 3 个翼」的局部形状）：组内格须落在同一行/列/宫；
  // 这既符合 HoDoKu / sudoku.coach 的 WXYZ 形状，也避免把盘面上任意 4 格 4 数字的 ALS 组合
  // 全当成 WXYZ（否则一张盘能枚举出上千个「成立」实例，工具就没法用了）。
  const unitPeer = (cells) => {
    if (cells.length <= 1) return true
    const r0 = cells[0][1], c0 = cells[0][3]
    const br0 = Math.floor((Number(r0) - 1) / 3), bc0 = Math.floor((Number(c0) - 1) / 3)
    return cells.every((c) => c[1] === r0) || cells.every((c) => c[3] === c0) || cells.every((c) => Math.floor((Number(c[1]) - 1) / 3) === br0 && Math.floor((Number(c[3]) - 1) / 3) === bc0)
  }
  // 2+2：两个 2 格 3 数字的 ALS，公共数字恰 2 个（并集 4 数字）。
  const pairs = []
  for (let i = 0; i < empty.length; i += 1) for (let j = i + 1; j < empty.length; j += 1) {
    const a = empty[i], b = empty[j]
    if (!unitPeer([a, b])) continue
    const m = data.get(a).m | data.get(b).m
    if (pop(m) !== 3) continue
    pairs.push(mk([a, b]))
  }
  for (let i = 0; i < pairs.length; i += 1) {
    for (let j = i + 1; j < pairs.length; j += 1) {
      const A = pairs[i], B = pairs[j]
      if (A.cells.some((c) => B.cells.includes(c))) continue
      if (pop(A.mask | B.mask) !== 4) continue
      const common = A.digits.filter((d) => B.digits.includes(d))
      if (common.length !== 2) continue
      for (const x of common) {
        if (!restricted(A, B, x)) continue
        const z = common.find((d) => d !== x)
        addMatch(A, B, x, z)
      }
    }
  }
  // 1+3：1 个双值格 + 3 格 4 数字的 ALS，双值格的两个数字都在大组里（并集 4 数字）。
  const trials = []
  for (let i = 0; i < empty.length; i += 1) for (let j = i + 1; j < empty.length; j += 1) for (let k = j + 1; k < empty.length; k += 1) {
    const cell3 = [empty[i], empty[j], empty[k]]
    if (!unitPeer(cell3)) continue
    const m = data.get(empty[i]).m | data.get(empty[j]).m | data.get(empty[k]).m
    if (pop(m) !== 4) continue
    trials.push(mk(cell3))
  }
  const bivalues = empty.filter((c) => data.get(c).ds.length === 2).map((c) => mk([c]))
  for (const small of bivalues) {
    const sc = small.cells[0]
    for (const big of trials) {
      if (big.cells.includes(sc)) continue
      if (pop(small.mask | big.mask) !== 4) continue // small's 2 digits must both lie in big's 4 digits
      const common = small.digits.filter((d) => big.digits.includes(d))
      if (common.length !== 2) continue
      for (const x of common) {
        if (!restricted(small, big, x)) continue
        const z = common.find((d) => d !== x)
        addMatch(small, big, x, z)
      }
    }
  }
  return matches
}

/* -------------------------------------------------------------- uniqueness */

function rectangles(board) {
  const out = []
  for (let r1 = 1; r1 <= 9; r1 += 1) for (let r2 = r1 + 1; r2 <= 9; r2 += 1) {
    for (let c1 = 1; c1 <= 9; c1 += 1) for (let c2 = c1 + 1; c2 <= 9; c2 += 1) {
      const cells = [cellAt(r1, c1), cellAt(r1, c2), cellAt(r2, c1), cellAt(r2, c2)]
      if (cells.some((c) => board.values.has(c))) continue
      const boxes = new Set(cells.map(B))
      if (boxes.size !== 2) continue
      out.push(cells)
    }
  }
  return out
}

function detectUniqueRectangle1(board) {
  const matches = []
  const seen = new Set()
  for (const cells of rectangles(board)) {
    const sets = cells.map((c) => cands(board, c))
    if (sets.some((s) => s.size < 2)) continue
    const inter = [...sets[0]].filter((d) => sets.every((s) => s.has(d)))
    if (inter.length < 2) continue
    for (const pair of combinations(inter, 2)) {
      const pairSet = new Set(pair)
      const exact = cells.filter((c) => { const s = cands(board, c); return s.size === 2 && pair.every((d) => s.has(d)) })
      if (exact.length !== 3) continue
      const fourth = cells.find((c) => !exact.includes(c))
      const extras = [...cands(board, fourth)].filter((d) => !pairSet.has(d))
      if (!extras.length) continue
      // 唯一矩形第一类：三格恰为 pair，第四格还有额外候选；为避免致命矩形多解，
      // 第四格不能取 pair 中任一数字 —— 删的是 pair，保留额外候选（不是删额外候选）。
      const elims = pair.map((d) => ({ cell: fourth, digit: d }))
      const key = 'ur1|' + cells.join(',') + '|' + pair.join('') + '|' + eliminationsSignature(elims)
      if (seen.has(key)) continue
      seen.add(key)
      matches.push({
        digit: null, kind: 'unique-rectangle-1', patternCells: cells.slice(),
        units: [{ kind: 'row', index: R(cells[0]) }, { kind: 'row', index: R(cells[2]) }, { kind: 'col', index: C(cells[0]) }, { kind: 'col', index: C(cells[1]) }],
        placements: [], eliminations: elims, pair,
        explanation: `第一类唯一矩形：${cells.join('、')} 构成两行两列两宫的致命矩形，公共候选 ${digitsText(pair)}；其中三格恰为 ${digitsText(pair)}，若 ${fourth} 也取 ${digitsText(pair)} 会多解，故 ${fourth} 不能取这对候选，删掉 ${fourth} 的这对候选：${elimText(elims)}。`,
      })
    }
  }
  return matches
}

function detectUniqueRectangle2(board) {
  const matches = []
  const seen = new Set()
  for (const cells of rectangles(board)) {
    const sets = cells.map((c) => cands(board, c))
    if (sets.some((s) => s.size < 2)) continue
    const inter = [...sets[0]].filter((d) => sets.every((s) => s.has(d)))
    if (inter.length < 2) continue
    for (const pair of combinations(inter, 2)) {
      const pairSet = new Set(pair)
      const exact = cells.filter((c) => { const s = cands(board, c); return s.size === 2 && pair.every((d) => s.has(d)) })
      if (exact.length !== 2) continue
      const extrasCells = cells.filter((c) => !exact.includes(c))
      const extraSets = extrasCells.map((c) => [...cands(board, c)].filter((d) => !pairSet.has(d)))
      if (!extraSets.every((s) => s.length === 1)) continue
      const x = extraSets[0][0]
      if (!extraSets.every((s) => s[0] === x)) continue
      const elims = commonPeerElims(board, extrasCells, x, cells)
      if (!elims.length) continue
      const key = 'ur2|' + cells.join(',') + '|' + pair.join('') + '|' + x + '|' + eliminationsSignature(elims)
      if (seen.has(key)) continue
      seen.add(key)
      matches.push({
        digit: x, kind: 'unique-rectangle-2', patternCells: cells.slice(),
        units: [], placements: [], eliminations: dedupeElims(elims), pair,
        explanation: `第二类唯一矩形：${cells.join('、')} 构成致命矩形，公共候选 ${digitsText(pair)}；${extrasCells.join('、')} 都多出候选 ${x}，为避免多解两格至少一个为 ${x}；排除同时看见这两格的 ${x}：${elimText(elims)}。`,
      })
    }
  }
  return matches
}

function detectUniqueRectangleAll(board) {
  return [...detectUniqueRectangle1(board), ...detectUniqueRectangle2(board)]
}

function detectBugPlusOne(board) {
  const empties = emptyCells(board)
  const nonTwo = empties.filter((c) => cands(board, c).size !== 2)
  if (nonTwo.length !== 1 || cands(board, nonTwo[0]).size !== 3) return []
  const pivot = nonTwo[0]
  const placedByUnit = new Map()
  for (const unit of UNITS) placedByUnit.set(unit.id, new Set(unit.cells.filter((c) => board.values.has(c)).map((c) => board.values.get(c))))
  const matches = []
  for (const target of [...cands(board, pivot)].sort((a, b) => a - b)) {
    let ok = true
    for (const unit of UNITS) {
      const placed = placedByUnit.get(unit.id)
      const counts = new Map()
      for (const c of unit.cells) if (!board.values.has(c)) for (const d of cands(board, c)) counts.set(d, (counts.get(d) || 0) + 1)
      for (const d of ALL_DIGITS) {
        const count = counts.get(d) || 0
        let expected
        if (placed.has(d)) expected = 0
        else if (unit.cells.includes(pivot) && d === target) expected = 3
        else expected = 2
        if (count !== expected) { ok = false; break }
      }
      if (!ok) break
    }
    if (!ok) continue
    matches.push({
      digit: target, kind: 'bug-plus-one', patternCells: [pivot], placements: [{ cell: pivot, digit: target }], eliminations: [],
      units: UNITS_OF_CELL.get(pivot).map((u) => ({ kind: u.kind, index: u.index })),
      explanation: `BUG+1：除 ${pivot} 有 3 个候选外其余空格都只剩 2 个候选，且各单元各候选都恰好出现两次（除目标数字外）；${pivot} 中数字 ${target} 在相关单元出现 3 次，若它不是解就会形成多解 BUG；故填 ${pivot}=${target}。`,
    })
  }
  return matches
}

/* ---------------------------------------------------------------- coloring */

function detectSimpleColoring(board) {
  const matches = []
  const seen = new Set()
  for (const digit of ALL_DIGITS) {
    const cells = ALL_CELLS.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
    if (cells.length < 3) continue
    const adj = new Map(cells.map((c) => [c, new Set()]))
    const linkUnits = new Map()
    for (const unit of UNITS) {
      const cs = unit.cells.filter((c) => !board.values.has(c) && hasCand(board, c, digit))
      if (cs.length !== 2) continue
      const [a, b] = cs
      adj.get(a).add(b); adj.get(b).add(a)
      if (!linkUnits.has(a + '|' + b)) linkUnits.set(a + '|' + b, [])
      linkUnits.get(a + '|' + b).push(unit)
    }
    const color = new Map()
    const components = []
    for (const start of cells) {
      if (color.has(start) || adj.get(start).size === 0) continue
      const comp = { cells: [], color0: [], color1: [] }
      const queue = [start]
      color.set(start, 0)
      let conflict = false
      while (queue.length) {
        const cur = queue.shift()
        const cc = color.get(cur)
        comp.cells.push(cur)
        if (cc === 0) comp.color0.push(cur); else comp.color1.push(cur)
        for (const nb of adj.get(cur)) {
          if (!color.has(nb)) { color.set(nb, cc === 0 ? 1 : 0); queue.push(nb) }
          else if (color.get(nb) === cc) conflict = true
        }
      }
      if (conflict) continue // odd cycle / same-colour strong link: let other techniques handle it
      if (comp.color0.length < 2 && comp.color1.length < 2) continue
      components.push(comp)
    }
    for (const comp of components) {
      const falseColors = new Set()
      for (const c of [0, 1]) {
        const list = c === 0 ? comp.color0 : comp.color1
        let bad = false
        for (let i = 0; i < list.length && !bad; i += 1) for (let j = i + 1; j < list.length; j += 1) if (isPeer(list[i], list[j])) { bad = true; break }
        if (bad) falseColors.add(c)
      }
      if (falseColors.size === 2) continue
      const inComp = new Set(comp.cells)
      const elims = []
      for (const c of falseColors) for (const cell of (c === 0 ? comp.color0 : comp.color1)) if (hasCand(board, cell, digit)) elims.push({ cell, digit })
      for (const cell of cells) {
        if (inComp.has(cell)) continue
        const sees0 = comp.color0.some((x) => isPeer(cell, x))
        const sees1 = comp.color1.some((x) => isPeer(cell, x))
        if (sees0 && sees1 && hasCand(board, cell, digit)) elims.push({ cell, digit })
      }
      const deduped = dedupeElims(elims)
      if (!deduped.length) continue
      const key = digit + '|' + comp.cells.slice().sort().join(',') + '|' + eliminationsSignature(deduped)
      if (seen.has(key)) continue
      seen.add(key)
      const reason = []
      if (falseColors.size === 1) reason.push(`同色候选 ${falseColors.has(0) ? 'A' : 'B'} 中有两格互相看见，故该色全假`)
      if (!falseColors.size) reason.push('同时看见 A、B 两色的格必不为真')
      matches.push({
        digit, kind: 'simple-coloring', patternCells: comp.cells.slice(),
        colors: { A: comp.color0.slice(), B: comp.color1.slice() },
        units: [], placements: [], eliminations: deduped,
        explanation: `基础染色：数字 ${digit} 的共轭对图分为 A 色（${comp.color0.join('、')}）与 B 色（${comp.color1.join('、')}）；${reason.join('；')}。排除：${elimText(deduped)}。`,
      })
    }
  }
  return matches
}

/* ---------------------------------------------------------------- XY-Chain */

function detectXYChain(board) {
  const matches = []
  const seen = new Set()
  // 续五十：同数字端点 XY链（路径中间 other === startDigit 时继续延长）只在「有显式选区」的调用里启用
  // （工具/严格选区、带 --selection 的 match、带选区调用）。整盘 find / 求解器下一步 / SE 评分基线保持旧口径——
  // 否则 Nx73（第三弹 7+ 强制链题，SE 8.5）会被这条链降成 6.6 普通 XY链题，题目定位与评分表都要连带重做；
  // 本轮只修用户选区里的漏识别（r2c3:8↔r2c4:8），不静默改题库难度定位。详见 README 续五十 / update-notes。
  const allowSameDigitContinuation = board.allowSameDigitContinuation !== false && Array.isArray(board.selectionCells) && board.selectionCells.length > 0
  const bivalue = emptyCells(board).filter((c) => cands(board, c).size === 2)
  const bvSet = new Set(bivalue)
  const limit = 12
  const evaluate = (path, startDigit) => {
    if (matches.length >= limit) return
    const startCell = path[0]
    const endCell = path[path.length - 1]
    if (startCell === endCell) return
    const elims = commonPeerElims(board, [startCell, endCell], startDigit, path)
    if (!elims.length) return
    const pat = path.slice().sort()
    const key = startDigit + '|' + pat.join(',') + '|' + eliminationsSignature(elims)
    if (seen.has(key)) return
    seen.add(key)
    const safe = path.filter((c) => !board.values.has(c)).sort()
    // 续三十七：预览/相关性链边——相邻双值格共享 peer 候选（弱链）；首尾候选共同的 startDigit 已由 digit 记录。
    const xyLinks = []
    for (let i = 0; i + 1 < path.length; i += 1) {
      const shared = [...cands(board, path[i])].filter((d) => cands(board, path[i + 1]).has(d))
      const sd = shared.includes(startDigit) && i > 0 ? shared.find((d) => d !== startDigit) : shared[0]
      if (sd !== undefined && !(i === 0 && sd === startDigit && path.length > 2)) xyLinks.push({ kind: 'weak', from: path[i] + ':' + sd, to: path[i + 1] + ':' + sd })
    }
    matches.push({
      digit: startDigit, kind: 'xy-chain', patternCells: path.slice(),
      units: [], placements: [], eliminations: dedupeElims(elims), chain: path.slice(), links: xyLinks,
      explanation: `XY链：${path.map((c) => `${c}${digitsText([...cands(board, c)])}`).join(' → ')}；若首格 ${startCell} 不是 ${startDigit}，则沿双值格逐个传递可推出末格 ${endCell} 必为 ${startDigit}，故两端至少一个是 ${startDigit}；排除同时看见两端的 ${startDigit}：${elimText(elims)}。`,
    })
  }
  const dfs = (path, needDigit, startDigit) => {
    if (matches.length >= limit) return
    const prev = path[path.length - 1]
    for (const cell of bivalue) {
      if (path.includes(cell)) continue
      if (!isPeer(prev, cell)) continue
      const cs = cands(board, cell)
      if (!cs.has(needDigit)) continue
      const other = [...cs].find((d) => d !== needDigit)
      path.push(cell)
      if (other === startDigit) evaluate(path, startDigit)
      // 续五十（2027-01-01 19:41 用户 Nx76 `858a5812`「r2c3n8 和 r2c4n8 的数链没有找出来」）：
      // 旧版 `if (other === startDigit) evaluate(...) else ... dfs(...)` 在中间双值格的另一候选 == startDigit 时
      // 只收尾、不再延长链 → 同数字端点 XY 链只要中间经过一个「另一候选就是 startDigit」的格就断掉：
      // r2c3{7,8}→r8c3{7,8}（other=8=startDigit，2 格链无删数直接停）→ 不再走到 r8c5{7,8}→r7c4{3,7}→r2c4{3,8}，
      // 于是 r2c3:8↔r2c4:8 的 XY 链找不到（findAicMatches 又把「整条链全双值格」的同数字端点交给 XY链 → 数链 miss）。
      // 修：有显式选区时，other === startDigit 先 evaluate 收尾成一条同数字端点 XY 链，同时继续沿 startDigit 延长
      // （路径不重复、长度 ≤7 边）。无选区（整盘 find/求解器/SE）维持旧行为（见 allowSameDigitContinuation）。
      if (path.length < 8 && (allowSameDigitContinuation || other !== startDigit)) dfs(path, other, startDigit)
      path.pop()
      if (matches.length >= limit) return
    }
  }
  for (const startCell of bivalue) {
    for (const startDigit of cands(board, startCell)) {
      const firstNeed = [...cands(board, startCell)].find((d) => d !== startDigit)
      if (!firstNeed) continue
      dfs([startCell], firstNeed, startDigit)
      if (matches.length >= limit) break
    }
    if (matches.length >= limit) break
  }
  return matches
}

/* ------------------------------------------------------- detector registry */

const DETECTORS = {
  'last-digit': detectLastDigit,
  'hidden-single': (board, entry) => detectHiddenSingle(board, entry && entry.unitScope),
  'naked-single': detectNakedSingle,
  'hidden-pair': (board) => detectHiddenSubset(board, 2),
  'hidden-triple': (board) => detectHiddenSubset(board, 3),
  'hidden-quad': (board) => detectHiddenSubset(board, 4),
  'hidden-groups': (board) => [...detectHiddenSubset(board, 2), ...detectHiddenSubset(board, 3), ...detectHiddenSubset(board, 4)],
  'naked-pair': (board) => detectNakedSubset(board, 2),
  'naked-triple': (board) => detectNakedSubset(board, 3),
  'naked-quad': (board) => detectNakedSubset(board, 4),
  'locked-candidate': detectLockedCandidate,
  'x-wing': (board) => detectFish(board, 2),
  'swordfish': (board) => detectFish(board, 3),
  'jellyfish': (board) => detectFish(board, 4),
  'finned-x-wing': (board) => detectFinnedFish(board, 2),
  'finned-swordfish': (board) => detectFinnedFish(board, 3),
  'finned-jellyfish': (board) => detectFinnedFish(board, 4),
  'skyscraper': detectSkyscraper,
  'two-string-kite': detectTwoStringKite,
  'crane': detectCrane,
  'simple-coloring': detectSimpleColoring,
  'x-chain': detectXChain,
  'x-cycle': detectXCycle,
  'box-remainder': detectBoxRemainder,
  'line-remainder': detectLineRemainder,
  'group-remainder': detectGroupRemainder,
  'strong-ring': detectStrongRing,
  'xy-chain': detectXYChain,
  'y-wing': detectYWing,
  'xyz-wing': detectXYZWing,
  'w-wing': detectWWing,
  'wxyz-wing': detectWXYZ,
  'unique-rectangle': detectUniqueRectangleAll,
  'unique-rectangle-1': detectUniqueRectangle1,
  'unique-rectangle-2': detectUniqueRectangle2,
  'bug-plus-one': detectBugPlusOne,
}

export const DETECTED_TECHNIQUES = Object.keys(DETECTORS)

/* -------------------------------------------------------------- dispatch */

function techniqueMeta(entry) {
  return {
    id: entry.id, en: entry.en, zh: entry.zh, aliases: entry.aliases,
    tier: entry.tier, group: entry.group, tutorial: entry.tutorial,
    summary: entry.summary, summaryEn: entry.summaryEn,
  }
}

/** Normalise a detector match into the public shape. */
function finalizeMatch(entry, raw) {
  const eliminations = dedupeElims(raw.eliminations || [])
  const placements = (raw.placements || []).map((p) => ({ cell: p.cell, digit: p.digit }))
  return {
    technique: techniqueMeta(entry),
    digit: raw.digit === undefined ? null : raw.digit,
    kind: raw.kind || null,
    patternCells: [...new Set(raw.patternCells || [])],
    units: raw.units || [],
    placements,
    eliminations,
    ...(raw.digits ? { digits: raw.digits } : {}),
    ...(raw.colors ? { colors: raw.colors } : {}),
    ...(raw.chain ? { chain: raw.chain } : {}),
    ...(raw.ringNodes ? { ringNodes: raw.ringNodes } : {}),
    ...(raw.links ? { links: raw.links } : {}),
    ...(raw.fins ? { fins: raw.fins } : {}),
    ...(raw.finBox ? { finBox: raw.finBox } : {}),
    ...(raw.pair ? { pair: raw.pair } : {}),
    ...(raw.cover ? { cover: raw.cover } : {}),
    ...(raw.inert ? { inert: true } : {}),
    explanation: raw.explanation || '',
  }
}

const isActiveMatch = (m) => Boolean(m) && ((m.eliminations && m.eliminations.length > 0) || (m.placements && m.placements.length > 0))

function makeOps({ eliminations, placements }) {
  const ops = []
  for (const p of placements || []) ops.push({ op: 'fill', cell: p.cell, digit: p.digit })
  const byDigit = new Map()
  for (const e of eliminations || []) {
    if (!byDigit.has(e.digit)) byDigit.set(e.digit, [])
    byDigit.get(e.digit).push(e.cell)
  }
  for (const [digit, cells] of [...byDigit.entries()].sort((a, b) => a[0] - b[0])) {
    ops.push({ op: 'removeCandidates', cells: [...new Set(cells)].sort(), digits: [digit] })
  }
  return ops
}

/**
 * Selection disambiguation: when the user selected pattern cells, prefer matches
 * that cover the most selected cells (a full cover wins); if none touch the
 * pattern, fall back to matches eliminating/placing on a selected cell; if
 * nothing matches the selection, report foundElsewhere instead of silently
 * applying an unrelated instance.
 */
function preferMatches(allMatches, selection) {
  if (!selection.length || !allMatches.length) return { used: allMatches, selectionMatched: null, foundElsewhere: null }
  // 续四十九：惰性 W 翼的选区覆盖按「两个双值格都要选中」计（与 logic-tools strictInstanceOk 一致）；
  // 否则选 r1c7+r7c8 只擦到惰性 W 翼的 r7c8（覆盖 1）也会被当成命中（实际模式在 r1c6+r7c8）。
  const matchCov = (m) => {
    if (m.kind === 'w-wing' && m.inert) {
      const biv = Array.isArray(m.pair) ? m.pair : []
      if (!(biv.length === 2 && biv.every((c) => selection.includes(c)))) return 0
    }
    return selection.filter((c) => m.patternCells.includes(c)).length
  }
  const cov = allMatches.map(matchCov)
  const maxCov = Math.max(...cov)
  let used = []
  if (maxCov > 0) {
    used = allMatches.filter((_, i) => cov[i] === maxCov)
    // If an active (eliminating/placing) pattern ties with an inert one on coverage,
    // prefer the active one so the user gets the deduction they can act on.
    const active = used.filter(isActiveMatch)
    if (active.length) used = active
  } else {
    const et = allMatches.filter((m) => m.eliminations.some((e) => selection.includes(e.cell)) || m.placements.some((p) => selection.includes(p.cell)))
    if (et.length) used = et
  }
  if (used.length) return { used, selectionMatched: true, foundElsewhere: null }
  // Report active instances elsewhere first; fall back to inert ones only if no active pattern exists.
  const activeElsewhere = allMatches.filter(isActiveMatch)
  return { used: [], selectionMatched: false, foundElsewhere: activeElsewhere.length ? activeElsewhere : allMatches }
}

const coerceState = (state, options) => {
  if (state && typeof state === 'object' && state.values === undefined && state.state && typeof state.state === 'object') return buildBoard(state.state, options)
  return buildBoard(state, options)
}

/**
 * Run one technique on a state.
 * @returns {{id, en, zh, supported, matched, count, matches, eliminations, placements, patternCells, ops, warnings, errors, reason?}}
 */
export function detectTechnique(state, nameOrEntry, options = {}) {
  let entries = []
  if (nameOrEntry && typeof nameOrEntry === 'object' && nameOrEntry.id) entries = [nameOrEntry]
  else {
    const resolved = resolveTechniqueName(nameOrEntry)
    if (resolved.length === 1) entries = resolved
    else if (resolved.length > 1) {
      // Prefer exact id match when the caller passed an id; otherwise report ambiguity.
      const exact = resolved.find((t) => t.id === String(nameOrEntry || '').trim())
      if (exact) entries = [exact]
      else {
        return {
          id: null, en: null, zh: null, supported: false, matched: false, count: 0, matches: [],
          eliminations: [], placements: [], patternCells: [], ops: [],
          reason: 'ambiguous technique name; candidates: ' + resolved.map((t) => `${t.id} (${t.zh} / ${t.en})`).join(', '),
          candidates: resolved.map(techniqueMeta), warnings: [], errors: [],
        }
      }
    }
  }
  if (!entries.length) {
    return {
      id: null, en: null, zh: null, supported: false, matched: false, count: 0, matches: [],
      eliminations: [], placements: [], patternCells: [], ops: [],
      reason: 'unknown technique name: ' + JSON.stringify(String(nameOrEntry || '')), warnings: [], errors: [],
    }
  }
  const entry = entries[0]
  const board = coerceState(state, options)
  // 续二十二: pass the user's drawn links / coloring context to the detectors (强链环 uses them).
  board.userLinks = (state && state.state && state.state.links) || (state && state.links) || []
  // 续三十二：分组单数链只在「有选区 / 显式要求」时参与（选数链起点+终点、工具严格模式），
  // 整盘 find/无选区保持原行为（不主动报一堆分组链，避免太自作聪明）。
  board.selectionCells = parseCellList(options.selectionCells !== undefined ? options.selectionCells : options.selection)
  board.allowSameDigitContinuation = options.allowSameDigitContinuation
  board.includeGrouped = options.includeGrouped === true || board.selectionCells.length > 0
  if (board.errors.length) {
    return {
      ...techniqueMeta(entry), supported: Boolean(DETECTORS[entry.detector]), matched: false, count: 0, matches: [],
      eliminations: [], placements: [], patternCells: [], ops: [], reason: board.errors.join('; '), warnings: board.warnings, errors: board.errors,
    }
  }
  const detector = DETECTORS[entry.detector]
  if (!detector || entry.supported === false) {
    return {
      ...techniqueMeta(entry), supported: false, matched: false, count: 0, matches: [],
      eliminations: [], placements: [], patternCells: [], ops: [],
      reason: 'catalogued, but no deterministic detector is implemented yet (fast-think should fall back to the main model)',
      warnings: board.warnings, errors: [],
    }
  }
  const raw = detector(board, entry) || []
  const allMatches = raw.map((m) => finalizeMatch(entry, m))
  // Inert patterns (valid pattern, zero eliminations/placements) are only surfaced
  // when they overlap the selection, or when includeInert is requested (match uses
  // that to distinguish "holds but nothing to eliminate" from "does not hold").
  const selection = parseCellList(options.selection)
  let pool = allMatches
  if (!options.includeInert) {
    if (selection.length) pool = allMatches.filter((m) => isActiveMatch(m) || m.patternCells.some((c) => selection.includes(c)))
    else pool = allMatches.filter(isActiveMatch)
  }
  const picked = preferMatches(pool, selection)
  const used = picked.used
  const inert = used.length > 0 && used.every((m) => !isActiveMatch(m))
  const eliminations = dedupeElims(used.flatMap((m) => m.eliminations))
  const placements = []
  for (const m of used) for (const p of m.placements) if (!placements.some((x) => x.cell === p.cell && x.digit === p.digit)) placements.push(p)
  const patternCells = [...new Set(used.flatMap((m) => m.patternCells))]
  const digitSet = new Set(used.map((m) => m.digit).filter((d) => d !== null && d !== undefined))
  const digit = digitSet.size === 1 ? [...digitSet][0] : null
  return {
    ...techniqueMeta(entry), supported: true, matched: used.length > 0, inert, count: used.length, digit,
    totalMatches: pool.length, totalRawMatches: allMatches.length, matches: pool,
    ...(selection.length ? { selection, selectionMatched: picked.selectionMatched, ...(picked.foundElsewhere ? { foundElsewhere: picked.foundElsewhere.map((m) => ({ patternCells: m.patternCells, eliminations: m.eliminations, explanation: m.explanation })) } : {}) } : {}),
    eliminations, placements, patternCells,
    ops: makeOps({ eliminations, placements }),
    ...(picked.selectionMatched === false ? { reason: 'technique exists elsewhere, but not on the selected cells' } : {}),
    warnings: board.warnings, errors: [],
  }
}

/**
 * Match a vibe sentence (technique names in 中文/English) against a state.
 * Returns per-technique results plus merged ops for fast-think.
 *
 * Strictness for selection:
 *  - selection given + matches exist + none touch the selection => matched:false,
 *    selectionMatched:false, foundElsewhere:[...] (so fast-think does not apply an
 *    unrelated instance; the main model can explain the mismatch).
 */
export function matchTechniques({ state, text, selection, autoCandidates, cleanCandidates, variant } = {}) {
  const board = coerceState(state, { autoCandidates, cleanCandidates, variant })
  const sel = parseCellList(selection)
  const resolved = resolveTechniques(text || '')
  const base = {
    text: String(text || ''), selection: sel,
    normalized: resolved.normalized,
    namedTerms: resolved.matches.map((m) => m.term),
    matchedTechniques: [],
    unmatchedTechniques: [],
    unsupportedTechniques: [],
    warnings: board.warnings.slice(),
    errors: board.errors.slice(),
  }
  if (!resolved.unique.length) {
    return { ...base, matched: false, reason: 'no sudoku.coach technique name (中文/English alias) recognized in the text', techniques: [], eliminations: [], placements: [], patternCells: [], ops: [] }
  }
  if (board.errors.length) {
    return { ...base, matched: false, reason: board.errors.join('; '), techniques: [], eliminations: [], placements: [], patternCells: [], ops: [] }
  }
  const techniques = []
  for (const entry of resolved.unique) {
    // includeInert: get every pattern (active + inert) so selection coverage can tell
    // "selected cells form a valid but closed pattern" from "pattern does not hold".
    const det = detectTechnique(state, entry, { autoCandidates, cleanCandidates, variant, includeInert: true, selectionCells: sel })
    const allMatches = det.matches || []
    // Without a selection, only active patterns count; inert ones never produce ops.
    const pool = sel.length ? allMatches : allMatches.filter(isActiveMatch)
    const picked = preferMatches(pool, sel)
    const usedMatches = picked.used
    const selectionMatched = picked.selectionMatched
    const foundElsewhere = picked.foundElsewhere
    const eliminations = dedupeElims(usedMatches.flatMap((m) => m.eliminations))
    const placements = []
    for (const m of usedMatches) for (const p of m.placements) if (!placements.some((x) => x.cell === p.cell && x.digit === p.digit)) placements.push(p)
    const patternCells = [...new Set(usedMatches.flatMap((m) => m.patternCells))]
    const digitSet = new Set(usedMatches.map((m) => m.digit).filter((d) => d !== null && d !== undefined))
    const matchedInert = usedMatches.length > 0 && usedMatches.every((m) => !isActiveMatch(m))
    const rawForInfo = {
      id: entry.id, en: entry.en, zh: entry.zh, terms: entry.matchedTerms.slice(),
      supported: Boolean(DETECTORS[entry.detector]) && entry.supported !== false,
      matched: usedMatches.length > 0,
      inert: matchedInert,
      count: usedMatches.length,
      digit: digitSet.size === 1 ? [...digitSet][0] : null,
      selectionMatched,
      ...(foundElsewhere ? { foundElsewhere: foundElsewhere.map((m) => ({ patternCells: m.patternCells, eliminations: m.eliminations, explanation: m.explanation })) } : {}),
      matches: usedMatches,
      eliminations, placements, patternCells,
      ops: makeOps({ eliminations, placements }),
      ...(det.reason ? { reason: det.reason } : {}),
    }
    techniques.push(rawForInfo)
    if (!rawForInfo.supported) base.unsupportedTechniques.push({ id: entry.id, en: entry.en, zh: entry.zh, terms: entry.matchedTerms.slice(), reason: det.reason })
    else if (rawForInfo.matched) base.matchedTechniques.push({ id: entry.id, en: entry.en, zh: entry.zh, terms: entry.matchedTerms, inert: matchedInert })
    else base.unmatchedTechniques.push({ id: entry.id, en: entry.en, zh: entry.zh, terms: entry.matchedTerms.slice(), reason: selectionMatched === false ? 'technique exists elsewhere, but not on the selected cells' : (det.reason || 'no occurrence found on the current candidates') })
  }
  const matched = techniques.some((t) => t.matched)
  const eliminations = dedupeElims(techniques.filter((t) => t.matched).flatMap((t) => t.eliminations))
  const placements = []
  for (const t of techniques.filter((x) => x.matched)) for (const p of t.placements) if (!placements.some((x) => x.cell === p.cell && x.digit === p.digit)) placements.push(p)
  const patternCells = [...new Set(techniques.filter((t) => t.matched).flatMap((t) => t.patternCells))]
  const matchedList = techniques.filter((t) => t.matched)
  let explanation = ''
  if (matchedList.length) {
    explanation = matchedList.map((t) => t.matches.map((m) => m.explanation).join(' ')).join(' ')
  } else {
    const parts = []
    for (const u of base.unmatchedTechniques) parts.push(`${(u.terms || []).join('/')}（${u.zh} / ${u.en}）不成立：${u.reason}`)
    for (const u of base.unsupportedTechniques) parts.push(`${(u.terms || []).join('/')}（${u.zh} / ${u.en}）已识别但暂无脚本检测器`)
    explanation = parts.join('；')
  }
  return {
    ...base,
    matched,
    inert: matchedList.length > 0 && matchedList.every((t) => t.inert === true),
    allNamedMatched: resolved.unique.every((e) => base.matchedTechniques.some((m) => m.id === e.id)),
    selectionMatched: sel.length ? matchedList.some((t) => t.selectionMatched !== false) : null,
    techniques,
    eliminations, placements, patternCells,
    ops: makeOps({ eliminations, placements }),
    explanation,
    reason: matched ? '' : explanation,
  }
}

/** Alias used by future fast-think code. */
export const runTechniqueMatch = matchTechniques

/** Run every implemented detector and return all applicable techniques (for "find"/hints). */
export function findAllTechniques(state, options = {}) {
  const board = coerceState(state, options)
  if (board.errors.length) return { matched: false, reason: board.errors.join('; '), techniques: [], warnings: board.warnings, errors: board.errors }
  const results = []
  for (const [id, fn] of Object.entries(DETECTORS)) {
    const entry = getTechnique(id) || TECHNIQUES.find((t) => t.detector === id)
    if (!entry || entry.supported === false) continue
    const det = detectTechnique(state, entry, options)
    if (det.matched) results.push({ id, en: det.en, zh: det.zh, count: det.count, eliminations: det.eliminations, placements: det.placements, patternCells: det.patternCells, ops: det.ops, matches: det.matches })
  }
  const order = new Map(TECHNIQUES.map((t, i) => [t.id, i]))
  results.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99))
  return { matched: results.length > 0, techniques: results, warnings: board.warnings, errors: [] }
}

export { TECHNIQUES, getTechnique }
export { makeOps, finalizeMatch }
