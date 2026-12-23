#!/usr/bin/env node
/**
 * sudoku-board text lint.
 *
 * Validates `sudoku-board` card payloads (JSON files, Markdown ```sudoku-board
 * fences, or stdin) before/after they are sent. It runs the real `parseSpec`
 * from client.js (so anything that would render the error card is caught),
 * then applies independent structural checks plus reference-backed checks:
 *  - MaEw (`reference/MaEw.json`): canonical outer sums, region-only digits,
 *    candidate consistency, canonical region boundaries, colour groups inside
 *    one region, frame shape/region, hot names, clue-vs-placed-digit sums;
 *  - classic (`variant:"classic"`, `reference/Mefr.json`): locked givens present
 *    and unchanged, row/column/3×3-box duplicates, candidates vs row/column/box;
 *    colour/border annotations are free-form and not treated as region claims.
 *
 * Usage:
 *   node lint.mjs [files...] [--json] [--verbose]
 *   node lint.mjs examples/hint-H.json
 *   node lint.mjs note.md            # extracts ```sudoku-board fences
 *   cat card.json | node lint.mjs -
 * Exit code 1 when any error is found, 0 otherwise (warnings do not fail).
 */
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REFERENCE_DIR = path.join(HERE, 'reference')
const DEFAULT_SPEC = path.join(HERE, 'examples', 'hint-H.json')
const SIDES = ['top', 'right', 'bottom', 'left']
const KNOWN_KEYS = new Set([
  'id', 'variant', 'givens', 'status', 'title', 'subtitle', 'alt', 'width', 'palette', 'fills',
  'values', 'new', 'candidates', 'borders', 'regions', 'borderColor', 'frames', 'clues', 'legend', 'notes', 'links', 'candColors', 'twoNets', 'als', 'assumptions',
])
const KNOWN_CLUE_NAMES = new Set(['top', 'right', 'bottom', 'left', 'second', 'hot'])
const SHORT_FILL_NAMES = { b: 'blue', m: 'magenta', g: 'green', o: 'orange', y: 'yellow', r: 'red', p: 'purple', e: 'grey', l: 'lime', w: 'white' }

/* ------------------------------------------------------------ shared loading */

let parserCache = null
export function loadParser() {
  if (parserCache !== null) return parserCache
  const source = fs.readFileSync(path.join(HERE, 'client.js'), 'utf8')
  let definition = null
  const window = { __ModuleLoader__: { load(def) { definition = def } } }
  vm.runInNewContext(source, { window, console })
  if (definition === null) throw new Error('client.js did not register a module')
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (value) => [value, () => {}],
    useRef: (value) => ({ current: value }),
    useEffect: () => {},
  }
  const mod = definition.factory((name) => {
    if (name === 'react') return react
    if (name === 'react-dom') return { createPortal: (children) => children }
    throw new Error('unexpected require: ' + name)
  })
  const t = mod.__test
  parserCache = { parseSpec: t.parseSpec, parseGrid: t.parseGrid, parseCell: t.parseCell, SpecError: t.SpecError }
  return parserCache
}

const referenceCaches = new Map()
export function loadReferenceById(id) {
  const key = String(id || 'MaEw')
  if (referenceCaches.has(key)) return referenceCaches.get(key)
  let value = null
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(REFERENCE_DIR, key + '.json'), 'utf8'))
    const cellRegion = new Map()
    for (const [label, cells] of Object.entries(raw.regions || {})) {
      for (const cell of cells) cellRegion.set(cell, label)
    }
    const boundary = new Set()
    for (const [cell, label] of cellRegion) {
      const [r, c] = cellRC(cell)
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const rr = r + dr
        const cc = c + dc
        if (rr > 8 || cc > 8) continue
        const other = cellName(rr, cc)
        if (cellRegion.get(other) !== label) boundary.add(edgeKey(cell, other))
      }
    }
    value = { raw, cellRegion, boundary, clues: raw.clues || null, givens: raw.givens || null, variant: raw.variant || '' }
  } catch { value = null }
  referenceCaches.set(key, value)
  return value
}
export function loadReference() {
  return loadReferenceById('MaEw')
}

/* ----------------------------------------------------------------- helpers */

function cellName(r, c) { return 'r' + String(r + 1) + 'c' + String(c + 1) }
function cellRC(cell) {
  const m = /^r([1-9])c([1-9])$/.exec(cell)
  return [Number(m[1]) - 1, Number(m[2]) - 1]
}
function edgeKey(a, b) { return a < b ? a + '|' + b : b + '|' + a }
function parseCellName(text) {
  const s = String(text).trim()
  let m = /^r([1-9])c([1-9])$/i.exec(s)
  if (m) return { r: Number(m[1]) - 1, c: Number(m[2]) - 1 }
  m = /^([a-i])([1-9])$/i.exec(s)
  if (m) return { r: Number(m[2]) - 1, c: m[1].toLowerCase().charCodeAt(0) - 97 }
  return null
}
function listOf(value) {
  if (typeof value === 'string') return value.trim().split(/[\s,]+/).filter(Boolean)
  if (Array.isArray(value)) return value.map((x) => String(x))
  return []
}

function extractCards(text, sourceLabel) {
  const cards = []
  const fenceRe = /```sudoku-board[^\n]*\r?\n([\s\S]*?)```/g
  let m
  let seenFence = false
  while ((m = fenceRe.exec(text)) !== null) {
    seenFence = true
    const line = text.slice(0, m.index).split('\n').length
    const body = m[1].replace(/\r\n/g, '\n').trim()
    cards.push({ index: cards.length + 1, line, label: sourceLabel + ' #' + String(cards.length + 1) + ' (line ' + String(line) + ')', body })
  }
  if (seenFence) return cards
  const trimmed = text.trim()
  if (trimmed === '') return [{ index: 1, line: 1, label: sourceLabel, body: '', empty: true }]
  return [{ index: 1, line: 1, label: sourceLabel, body: trimmed }]
}

/* ------------------------------------------------------------- lint: raw card */

export function lintSpec(raw, reference = loadReference()) {
  const parser = loadParser()
  const errors = []
  const warnings = []
  const info = []
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { id: null, tag: null, state: null, errors: ['root must be a JSON object'], warnings, info }
  }

  for (const key of Object.keys(raw)) {
    if (!KNOWN_KEYS.has(key)) warnings.push('unknown field "' + key + '" is ignored by the card')
  }
  if (raw.id === undefined || raw.id === null || String(raw.id).trim() === '') {
    warnings.push('id: missing; the card defaults to "MaEw"')
  }
  if (raw.status !== undefined && raw.status !== null && typeof raw.status !== 'string') {
    errors.push('status: expected a string')
  }

  let model
  try {
    model = parser.parseSpec(JSON.stringify(raw))
  } catch (error) {
    errors.push('parse: ' + (error && error.message ? error.message : String(error)))
    return { id: null, tag: null, state: null, errors, warnings, info }
  }
  const id = model.id
  const isClassic = model.variant === 'classic'
  const ref = id === 'MaEw' && reference !== null ? reference : loadReferenceById(id)
  const isMaEw = id === 'MaEw' && ref !== null
  const cellRegion = isClassic ? (ref && ref.variant === 'classic' ? ref.cellRegion : null) : (isMaEw ? ref.cellRegion : null)
  const out = { id, tag: model.state.tag, state: model.state.summary, errors, warnings, info }

  if ((model.title || '').trim() === '' && (model.alt || '').trim() === '') {
    warnings.push('title/alt: both empty; the figure falls back to a generic aria-label')
  }

  /* ---- raw value/new overlap ---- */
  try {
    const valueKeys = raw.values === undefined || raw.values === null
      ? []
      : [...parser.parseSpec(JSON.stringify({ values: raw.values })).values.keys()]
    const newKeys = raw.new === undefined || raw.new === null
      ? []
      : [...parser.parseSpec(JSON.stringify({ values: raw.new })).values.keys()]
    const overlap = valueKeys.filter((key) => newKeys.includes(key))
    if (overlap.length > 0) {
      warnings.push('values/new: ' + overlap.join(', ') + ' appear in both; "new" wins and is drawn as newly filled')
    }
  } catch { /* main parse already succeeded; this branch is only a secondary projection */ }

  /* ---- raw clues key names (generic) ---- */
  if (raw.clues !== undefined && raw.clues !== null && typeof raw.clues === 'object') {
    for (const key of Object.keys(raw.clues)) {
      if (!KNOWN_CLUE_NAMES.has(key)) warnings.push('clues: unknown key "' + key + '" is ignored')
    }
    if (raw.clues.second !== undefined && raw.clues.second !== null && typeof raw.clues.second === 'object') {
      for (const side of Object.keys(raw.clues.second)) {
        if (!SIDES.includes(side)) warnings.push('clues.second: unknown side "' + side + '"')
      }
    }
  }

  /* ---- generic border duplicates + explicit edge list ---- */
  const explicitEdges = []
  if (raw.borders !== undefined && raw.borders !== null) {
    const seen = new Map()
    for (const token of listOf(raw.borders)) {
      const parts = token.split('|')
      const a = parts.length === 2 ? parseCellName(parts[0]) : null
      const b = parts.length === 2 ? parseCellName(parts[1]) : null
      if (a === null || b === null) continue // parser reports the syntax error
      const key = edgeKey(cellName(a.r, a.c), cellName(b.r, b.c))
      explicitEdges.push({ token, key })
      seen.set(key, (seen.get(key) || 0) + 1)
    }
    for (const [key, count] of seen) {
      if (count > 1) warnings.push('borders: edge ' + key + ' is listed ' + String(count) + ' times; duplicates are merged')
    }
  }
  const regionBoundary = raw.regions !== undefined && raw.regions !== null
  let regionGrid = null
  if (regionBoundary) {
    try { regionGrid = parser.parseGrid(raw.regions, 'regions', '.') } catch { /* main parse caught it */ }
  }

  /* ---- frames: non-rectangle + cross-region (raw) ---- */
  if (Array.isArray(raw.frames)) {
    raw.frames.forEach((entry, index) => {
      if (entry === null || typeof entry !== 'object') return
      const cells = listOf(entry.cells).map(parseCellName).filter(Boolean)
      if (cells.length === 0) return
      const names = [...new Set(cells.map((c) => cellName(c.r, c.c)))]
      const minR = Math.min(...cells.map((c) => c.r))
      const maxR = Math.max(...cells.map((c) => c.r))
      const minC = Math.min(...cells.map((c) => c.c))
      const maxC = Math.max(...cells.map((c) => c.c))
      const area = (maxR - minR + 1) * (maxC - minC + 1)
      if (names.length < area) {
        warnings.push('frames[' + String(index) + ']: cells (' + names.join(', ') + ') do not fill their bounding rectangle (' + String(area) + ' cells); the frame will also enclose other cells')
      }
      if (isMaEw) {
        const regs = [...new Set(names.map((cell) => reference.cellRegion.get(cell)).filter(Boolean))]
        if (regs.length > 1) {
          warnings.push('frames[' + String(index) + ']: box spans regions ' + regs.join('/') + '; MaEw annotation frames normally stay inside one region')
        }
      }
    })
  }

  /* ---- rows / columns / regions: duplicate digits ---- */
  const placed = [...model.values.entries()].map(([cell, entry]) => {
    const [r, c] = cellRC(cell)
    return { cell, digit: entry.digit, isNew: entry.isNew, r, c, region: cellRegion ? cellRegion.get(cell) : undefined }
  })
  const reportDupes = (unitName, groupKey, all = placed) => {
    const byUnit = new Map()
    for (const p of all) {
      const key = groupKey(p)
      const list = byUnit.get(key) || []
      list.push(p)
      byUnit.set(key, list)
    }
    for (const [key, entries] of byUnit) {
      const byDigit = new Map()
      for (const p of entries) {
        const list = byDigit.get(p.digit) || []
        list.push(p)
        byDigit.set(p.digit, list)
      }
      for (const [digit, hits] of byDigit) {
        if (hits.length > 1) {
          errors.push('values: digit ' + String(digit) + ' repeats in ' + unitName(key) + ' (' + hits.map((h) => h.cell).join(', ') + ')')
        }
      }
    }
  }
  reportDupes((r) => 'row ' + String(r + 1), (p) => p.r)
  reportDupes((c) => 'column ' + String(c + 1), (p) => p.c)
  if (cellRegion) reportDupes((label) => 'region ' + label, (p) => p.region || '?')

  /* ---- classic givens (locked, must match the reference layout) ---- */
  if (isClassic) {
    const givenObj = model.givens || {}
    if (ref && ref.variant === 'classic' && ref.givens) {
      for (const [cell, digit] of Object.entries(ref.givens)) {
        if (givenObj[cell] === undefined) errors.push('givens: missing locked given ' + cell + '=' + String(digit))
        else if (Number(givenObj[cell]) !== Number(digit)) errors.push('givens: ' + cell + ' should be ' + String(digit) + ', got ' + String(givenObj[cell]))
        const placedEntry = model.values.get(cell)
        if (!placedEntry || placedEntry.digit !== Number(digit)) errors.push('givens: ' + cell + '=' + String(digit) + ' is missing/changed in values')
      }
    }
    for (const [cell, digit] of Object.entries(givenObj)) {
      const entry = model.values.get(cell)
      if (!entry || entry.digit !== Number(digit)) errors.push('givens: ' + cell + '=' + String(digit) + ' is not present in values')
      if (model.candidates.has(cell)) errors.push('candidates: ' + cell + ' is a locked given and cannot carry candidates')
    }
    info.push('classic: ' + String(Object.keys(givenObj).length) + ' locked given(s); 3×3 boxes' + (model.clues === null ? '; no outer clues' : '; outer clues present (shown, not standard Sudoku rules)'))
  }

  /* ---- candidates ---- */
  for (const [cell, digits] of model.candidates) {
    if (model.values.has(cell)) {
      warnings.push('candidates: ' + cell + ' already has a placed digit; the card does not draw candidates there')
    }
    const [r, c] = cellRC(cell)
    const region = cellRegion ? cellRegion.get(cell) : undefined
    for (const digit of digits) {
      const hard = []
      const soft = []
      for (const p of placed) {
        if (p.digit !== digit) continue
        const sameRow = p.r === r
        const sameCol = p.c === c
        const sameRegion = Boolean(cellRegion) && p.region !== undefined && p.region === region
        if (!sameRow && !sameCol && !sameRegion) continue
        const units = []
        if (sameRow) units.push('row ' + String(r + 1))
        if (sameCol) units.push('column ' + String(c + 1))
        if (sameRegion) units.push('region ' + region)
        const where = p.cell + ' (' + units.join(', ') + ')'
        if (p.isNew) soft.push(where)
        else hard.push(where)
      }
      if (hard.length > 0) {
        errors.push('candidates: ' + cell + ' candidate ' + String(digit) + ' conflicts with placed ' + String(digit) + ' at ' + hard.join('; '))
      } else if (soft.length > 0) {
        warnings.push('candidates: ' + cell + ' candidate ' + String(digit) + ' conflicts with newly filled ' + String(digit) + ' at ' + soft.join('; ') + ' (the card may show pre-hint candidates)')
      }
    }
  }

  /* ---- generic hot names ---- */
  if (model.clues !== null) {
    for (const hot of [...model.clues.hot].sort()) {
      const [side, idxText] = hot.split(':')
      const idx = Number(idxText) - 1
      const main = model.clues.sides[side][idx]
      const second = model.clues.second[side][idx + 1]
      if (main === null && second === undefined) {
        errors.push('clues.hot: "' + side + String(idx + 1) + '" does not name any clue in this card')
      } else if (main === null && second !== undefined) {
        warnings.push('clues.hot: "' + side + String(idx + 1) + '" names a second-layer clue; hot only colours main (first-layer) clues')
      }
    }
  }

  /* ---- fills groups ---- */
  if (raw.fills !== undefined && raw.fills !== null) {
    let fillCells = null
    try { fillCells = parser.parseGrid(raw.fills, 'fills', '.') } catch { /* main parse caught it */ }
    if (fillCells !== null) {
      const palette = raw.palette && typeof raw.palette === 'object' ? raw.palette : {}
      const groups = new Map()
      for (const cell of fillCells) {
        if (cell.empty) continue
        const name = cellName(cell.r, cell.c)
        const list = groups.get(cell.ch) || []
        list.push(name)
        groups.set(cell.ch, list)
      }
      for (const [ch, cells] of groups) {
        const label = palette[ch] !== undefined ? palette[ch] : (/^[A-I]$/.test(ch) ? 'region ' + ch : (SHORT_FILL_NAMES[ch] || ch))
        if (isMaEw) {
          const regs = [...new Set(cells.map((cell) => reference.cellRegion.get(cell)).filter(Boolean))].sort()
          if (regs.length > 1) {
            errors.push('fills: group "' + ch + '" (' + label + ') spans regions ' + regs.join('/') + ': ' + cells.join(', '))
            continue
          }
          const region = regs[0]
          if (!(palette[ch] !== undefined) && /^[A-I]$/.test(ch) && region !== ch) {
            errors.push('fills: region letter "' + ch + '" colours cells outside region ' + ch + ': ' + cells.join(', '))
            continue
          }
          const complete = cells.length === 9 && (reference.raw.regions[region] || []).every((cell) => cells.includes(cell))
          info.push('fills: "' + ch + '" (' + label + ') ' + String(cells.length) + ' cell(s) in region ' + region + ' — ' + (complete ? '完整区域' : '子组'))
        } else {
          info.push('fills: "' + ch + '" (' + label + ') ' + String(cells.length) + ' cell(s)')
        }
      }
    }
  }

  /* ---- MaEw-only checks ---- */
  if (isMaEw) {
    /* regions grid equivalence (if supplied) */
    if (regionGrid !== null) {
      const forward = new Map()
      const backward = new Map()
      let ok = true
      let filled = 0
      for (const cell of regionGrid) {
        if (cell.empty) continue
        filled += 1
        const name = cellName(cell.r, cell.c)
        const canonical = reference.cellRegion.get(name)
        if (forward.has(cell.ch) && forward.get(cell.ch) !== canonical) {
          errors.push('regions: label "' + cell.ch + '" covers both region ' + forward.get(cell.ch) + ' and region ' + canonical + ' (e.g. at ' + name + ')')
          ok = false
          break
        }
        if (backward.has(canonical) && backward.get(canonical) !== cell.ch) {
          errors.push('regions: region ' + canonical + ' is split across labels "' + backward.get(canonical) + '" and "' + cell.ch + '" (e.g. at ' + name + ')')
          ok = false
          break
        }
        forward.set(cell.ch, canonical)
        backward.set(canonical, cell.ch)
      }
      if (ok && filled !== 81) {
        errors.push('regions: grid has ' + String(filled) + '/81 filled cells; the MaEw partition must cover all 81 cells')
      } else if (ok) {
        info.push('regions: grid is equivalent to the canonical MaEw partition')
      }
    }

    /* canonical clue sums */
    if (model.clues === null) {
      warnings.push('clues: no outer sums in this card; MaEw cards normally show the 40 canonical sums')
    } else {
      let missingMain = 0
      for (const side of SIDES) {
        for (let i = 0; i < 9; i += 1) {
          const actual = model.clues.sides[side][i]
          const expected = reference.clues[side][i]
          if (actual !== expected) {
            missingMain += 1
            errors.push('clues.' + side + '[' + String(i + 1) + ']: ' + (actual === null ? 'missing' : String(actual)) + ' ≠ canonical ' + String(expected))
          }
        }
      }
      for (const side of SIDES) {
        const actualSecond = model.clues.second[side]
        const canonicalSecond = reference.clues.second[side]
        for (const key of Object.keys(actualSecond)) {
          const expected = canonicalSecond[key]
          if (expected === undefined) {
            errors.push('clues.second.' + side + '.' + key + ': ' + String(actualSecond[key]) + ' is not a canonical second-layer clue')
          } else if (actualSecond[key] !== expected) {
            errors.push('clues.second.' + side + '.' + key + ': ' + String(actualSecond[key]) + ' ≠ canonical ' + String(expected))
          }
        }
      }
      if (missingMain === 0) info.push('clues: all 40 main sums match canonical MaEw')
    }

    /* explicit borders must be canonical region boundaries */
    for (const edge of explicitEdges) {
      if (!reference.boundary.has(edge.key)) {
        errors.push('borders: ' + edge.token + ' is not a boundary between two MaEw regions')
      }
    }
    if (explicitEdges.length > 0 && explicitEdges.every((edge) => reference.boundary.has(edge.key))) {
      info.push('borders: ' + String(explicitEdges.length) + ' explicit edge(s), all canonical region boundaries')
    }
    const cardEdgeKeys = new Set(explicitEdges.map((edge) => edge.key))
    if (regionGrid !== null) {
      const labelAt = new Map(regionGrid.map((cell) => [cellName(cell.r, cell.c), cell]))
      for (const cell of regionGrid) {
        if (cell.empty) continue
        const here = cellName(cell.r, cell.c)
        for (const [dr, dc] of [[0, 1], [1, 0]]) {
          const rr = cell.r + dr
          const cc = cell.c + dc
          if (rr > 8 || cc > 8) continue
          const other = labelAt.get(cellName(rr, cc))
          if (other !== undefined && !other.empty && other.ch !== cell.ch) cardEdgeKeys.add(edgeKey(here, cellName(rr, cc)))
        }
      }
    }
    const covered = [...cardEdgeKeys].filter((key) => reference.boundary.has(key)).length
    info.push('borders: ' + String(cardEdgeKeys.size) + ' edge(s) on the card; ' + String(covered) + '/' + String(reference.boundary.size) + ' canonical region boundaries covered')

    /* clue sums vs placed digits (only where the runs allow a conclusion) */
    const placedMap = new Map(placed.map((p) => [p.cell, p]))
    const runs = (side, index) => {
      let r = side === 'top' ? 0 : side === 'bottom' ? 8 : index
      let c = side === 'left' ? 0 : side === 'right' ? 8 : index
      const dr = side === 'top' ? 1 : side === 'bottom' ? -1 : 0
      const dc = side === 'left' ? 1 : side === 'right' ? -1 : 0
      const groups = []
      let current = null
      let currentRegion = null
      while (r >= 0 && r < 9 && c >= 0 && c < 9) {
        const cell = cellName(r, c)
        const region = reference.cellRegion.get(cell)
        if (region !== currentRegion) {
          current = []
          groups.push(current)
          currentRegion = region
        }
        current.push(cell)
        r += dr
        c += dc
      }
      return groups
    }
    const checkSum = (label, clue, cells) => {
      if (clue === undefined || clue === null || cells.length === 0) return
      let sum = 0
      let all = true
      for (const cell of cells) {
        const p = placedMap.get(cell)
        if (p === undefined) { all = false; continue }
        sum += p.digit
      }
      if (sum > clue || (!all && sum >= clue)) {
        errors.push('clues: ' + label + '=' + String(clue) + ' is inconsistent with placed digits in ' + (all ? '' : 'part of ') + 'its run (' + cells.join(', ') + '): sum ' + String(sum) + (all ? '' : ', more cells are still empty and all digits are positive'))
      } else if (all && sum !== clue) {
        errors.push('clues: ' + label + '=' + String(clue) + ' is inconsistent with placed digits in its run (' + cells.join(', ') + '): sum ' + String(sum))
      }
    }
    for (const side of SIDES) {
      for (let i = 0; i < 9; i += 1) {
        const sideRuns = runs(side, i)
        checkSum('clues.' + side + '[' + String(i + 1) + ']', reference.clues[side][i], sideRuns[0] || [])
        const secondClue = reference.clues.second[side][String(i + 1)]
        if (secondClue !== undefined) {
          checkSum('clues.second.' + side + '.' + String(i + 1), secondClue, [...(sideRuns[0] || []), ...(sideRuns[1] || [])])
        }
      }
    }
  }

  return out
}

/* ------------------------------------------------------------------ file I/O */

export function lintText(text, sourceLabel = '<text>', reference = loadReference()) {
  const cards = extractCards(text, sourceLabel).map((card) => {
    const result = { index: card.index, line: card.line, label: card.label, id: null, tag: null, state: null, errors: [], warnings: [], info: [] }
    if (card.empty === true || card.body === '') {
      result.errors.push('empty card text (fences with an empty body are handled by Markdown, not this card)')
      return result
    }
    let raw
    try {
      raw = JSON.parse(card.body)
    } catch (error) {
      result.errors.push('JSON parse error: ' + (error && error.message ? error.message : String(error)))
      return result
    }
    return Object.assign(result, lintSpec(raw, reference))
  })
  return { file: sourceLabel, cards }
}

export function lintFile(file) {
  const text = fs.readFileSync(file, 'utf8')
  return lintText(text, path.relative(process.cwd(), file) || file)
}

/* ----------------------------------------------------------------------- CLI */

function renderCard(card, verbose) {
  const lines = []
  const mark = card.errors.length > 0 ? 'ERR ' : card.warnings.length > 0 ? 'WARN' : 'OK  '
  const meta = []
  if (card.id !== null) meta.push('id=' + card.id)
  if (card.tag !== null) meta.push('tag=' + card.tag)
  if (card.state !== null) meta.push('state=' + card.state)
  lines.push(mark + ' ' + card.label + (meta.length > 0 ? '  ' + meta.join('  ') : ''))
  for (const error of card.errors) lines.push('     [E] ' + error)
  for (const warning of card.warnings) lines.push('     [W] ' + warning)
  if (verbose) for (const item of card.info) lines.push('     [i] ' + item)
  if (card.errors.length === 0 && card.warnings.length === 0) lines.push('     errors 0, warnings 0')
  return lines.join('\n')
}

function usage() {
  return [
    'Usage: node lint.mjs [file...] [--json] [--verbose]',
    '',
    'Inputs: a JSON card file, a Markdown/text file with ```sudoku-board fences, or "-" for stdin.',
    'Default (no files): examples/hint-H.json.',
    '--json     print machine-readable results',
    '--verbose  also print [i] info lines (fills groups, border coverage, ...)',
    '',
    'Exit code 0 when there are no errors (warnings allowed), 1 otherwise.',
  ].join('\n')
}

export function main(argv = process.argv.slice(2)) {
  const files = []
  let json = false
  let verbose = false
  for (const arg of argv) {
    if (arg === '--json') json = true
    else if (arg === '--verbose' || arg === '-v') verbose = true
    else if (arg === '--help' || arg === '-h') { process.stdout.write(usage() + '\n'); return 0 }
    else files.push(arg)
  }
  if (files.length === 0) files.push(DEFAULT_SPEC)

  const results = []
  let errorCount = 0
  let warningCount = 0
  for (const file of files) {
    let text
    let label
    if (file === '-') {
      text = fs.readFileSync(0, 'utf8')
      label = '<stdin>'
    } else {
      // Convenience: allow plugin-relative paths such as
      // `node dsh/plugins/sudoku-board/lint.mjs examples/hint-H.json` from the
      // workspace root, while still reporting the path the caller knows.
      const resolvedFile = fs.existsSync(file) ? file : (fs.existsSync(path.join(HERE, file)) ? path.join(HERE, file) : file)
      try {
        text = fs.readFileSync(resolvedFile, 'utf8')
      } catch (error) {
        results.push({ file, cards: [{ index: 1, label: file, id: null, tag: null, state: null, errors: ['cannot read file: ' + (error && error.message ? error.message : String(error))], warnings: [], info: [] }] })
        errorCount += 1
        continue
      }
      label = path.relative(process.cwd(), path.resolve(resolvedFile)) || file
    }
    const result = lintText(text, label)
    results.push(result)
    for (const card of result.cards) {
      errorCount += card.errors.length
      warningCount += card.warnings.length
    }
  }

  if (json) {
    process.stdout.write(JSON.stringify({ files: results, totals: { errors: errorCount, warnings: warningCount } }, null, 2) + '\n')
  } else {
    for (const result of results) {
      for (const card of result.cards) process.stdout.write(renderCard(card, verbose) + '\n')
    }
    const cards = results.reduce((n, r) => n + r.cards.length, 0)
    process.stdout.write('\n' + String(cards) + ' card(s), ' + String(errorCount) + ' error(s), ' + String(warningCount) + ' warning(s)\n')
  }
  return errorCount > 0 ? 1 : 0
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main()
}
