/**
 * vibe sudoku — Host-side board operations for `sudoku_board apply`.
 *
 * Pure(ish) helpers: apply a small ops DSL to a snapshot-shaped board state,
 * recompute the same content hash the Client uses (`computeState`), and build
 * a snapshot/card for the next turn. Validation stays in index.js so the
 * existing `validateSnapshot` remains the single rule checker.
 */
export const STANDARD_COLOR_NAMES = ['blue', 'magenta', 'green', 'orange', 'yellow', 'red', 'purple', 'grey', 'lime']
export const COLOR_LABEL = { blue: 'b', magenta: 'm', green: 'g', orange: 'o', yellow: 'y', red: 'r', purple: 'p', grey: 'e', lime: 'l' }
const LABEL_COLOR = Object.fromEntries(Object.entries(COLOR_LABEL).map(([name, label]) => [label, name]))
// Same soft fills the Client stores in its `fills` hash input (colors are light hex; theme is applied at render time).
const SOFT = {
  blue: '#86c2f6', magenta: '#f2a0d2', green: '#89d4ac', orange: '#f7b96b', yellow: '#f1dd7d',
  red: '#f09088', purple: '#b59bf0', grey: '#c5ced9', lime: '#b2de78', white: '#ffffff',
}

const CELL_RE = /^r([1-9])c([1-9])$/
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const clone = (v) => JSON.parse(JSON.stringify(v))
const sortedKeys = (obj) => Object.keys(obj || {}).sort()

export function shortHash(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return ('00000000' + hash.toString(16)).slice(-8)
}

export function cellIndexOf(cell) {
  const m = CELL_RE.exec(String(cell || ''))
  return m ? (Number(m[1]) - 1) * 9 + (Number(m[2]) - 1) : -1
}
export function cellOfIndex(index) {
  return 'r' + String(Math.floor(index / 9) + 1) + 'c' + String((index % 9) + 1)
}
function rowCol(cell) {
  const m = CELL_RE.exec(String(cell || ''))
  return m ? [Number(m[1]), Number(m[2])] : [0, 0]
}
function validCell(cell) { return CELL_RE.test(String(cell || '')) }
function validDigit(d) { return Number.isInteger(d) && d >= 1 && d <= 9 }

function parseFills(base) {
  const labels = new Array(81).fill('')
  const text = typeof base.fills === 'string' ? base.fills : ''
  if (text === '') return labels
  const rows = text.split('/')
  for (let r = 0; r < 9; r += 1) {
    const row = String(rows[r] || '')
    for (let c = 0; c < 9; c += 1) {
      const ch = row[c]
      if (ch && ch !== '.') labels[r * 9 + c] = ch
    }
  }
  return labels
}
function fillsText(labels) {
  const rows = []
  for (let r = 0; r < 9; r += 1) {
    let row = ''
    for (let c = 0; c < 9; c += 1) row += labels[r * 9 + c] || '.'
    rows.push(row)
  }
  return rows.join('/')
}
function standardColor(labels, colors, cell) {
  const label = labels[cellIndexOf(cell)]
  const name = (colors && colors[cell]) || LABEL_COLOR[label] || ''
  if (!name) return ''
  if (/^#[0-9a-fA-F]{6}$/.test(name)) return name
  return SOFT[name] || ''
}

/** Snapshot-shaped state → the exact string the Client hashes in `computeState`. */
function stateHashInput(state) {
  const labels = parseFills(state)
  const colors = isPlainObject(state.colors) ? state.colors : {}
  const newCells = new Set(Array.isArray(state.newCells) ? state.newCells : [])
  const givensRaw = isPlainObject(state.givens) ? state.givens : {}
  const givenEntries = Object.entries(givensRaw)
    .filter(([cell, digit]) => validCell(cell) && validDigit(digit))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const givenMap = Object.fromEntries(givenEntries)
  const values = []
  for (const cell of sortedKeys(state.values)) {
    const digit = Number(state.values[cell])
    if (!validCell(cell) || !validDigit(digit)) continue
    const isNew = newCells.has(cell) && givenMap[cell] === undefined
    values.push([cell, digit, isNew])
  }
  const candidates = []
  for (const cell of sortedKeys(state.candidates)) {
    const raw = state.candidates[cell]
    if (!validCell(cell) || !Array.isArray(raw) || raw.length === 0) continue
    const list = [...new Set(raw.map(Number).filter(validDigit))].sort((a, b) => a - b)
    if (list.length) candidates.push([cell, list])
  }
  const fills = []
  for (let i = 0; i < 81; i += 1) fills.push(labels[i] ? standardColor(labels, colors, cellOfIndex(i)) || null : null)
  const borders = []
  for (const edge of (Array.isArray(state.borders) ? state.borders : [])) {
    const [a, b] = String(edge).split('|')
    const ia = cellIndexOf(a)
    const ib = cellIndexOf(b)
    if (ia < 0 || ib < 0) continue
    borders.push(ia < ib ? ia + '|' + ib : ib + '|' + ia)
  }
  borders.sort()
  const frames = (Array.isArray(state.frames) ? state.frames : [])
    .filter((f) => f && Array.isArray(f.rows) && Array.isArray(f.cols))
    .map((f) => [Number(f.rows[0]) - 1, Number(f.rows[1]) - 1, Number(f.cols[0]) - 1, Number(f.cols[1]) - 1, f.color || '#0b4fbd', f.inset === undefined || f.inset === null ? 5 : f.inset])
    .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1))
  const rawClues = state.clues
  let clues = null
  if (rawClues && isPlainObject(rawClues)) {
    const sides = {
      top: Array.isArray(rawClues.top) ? rawClues.top : (rawClues.sides && Array.isArray(rawClues.sides.top) ? rawClues.sides.top : new Array(9).fill(null)),
      right: Array.isArray(rawClues.right) ? rawClues.right : (rawClues.sides && Array.isArray(rawClues.sides.right) ? rawClues.sides.right : new Array(9).fill(null)),
      bottom: Array.isArray(rawClues.bottom) ? rawClues.bottom : (rawClues.sides && Array.isArray(rawClues.sides.bottom) ? rawClues.sides.bottom : new Array(9).fill(null)),
      left: Array.isArray(rawClues.left) ? rawClues.left : (rawClues.sides && Array.isArray(rawClues.sides.left) ? rawClues.sides.left : new Array(9).fill(null)),
    }
    const second = {}
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const source = (rawClues.second && rawClues.second[side]) || {}
      second[side] = Object.keys(source).map(Number).filter((n) => n >= 1 && n <= 9).sort((a, b) => a - b).map((key) => [key, source[String(key)]])
    }
    const hot = Array.isArray(rawClues.hot) ? rawClues.hot.map((name) => String(name).replace(/^(top|right|bottom|left)([1-9])$/, '$1:$2')).sort() : []
    clues = { sides, second, hot }
  }
  return JSON.stringify({
    id: state.puzzle || state.id || '',
    ...(state.variant ? { variant: state.variant } : {}),
    ...(givenEntries.length ? { givens: givenEntries } : {}),
    values,
    candidates,
    fills,
    borders,
    borderColor: state.borderColor || '#b23a30',
    frames,
    clues,
  })
}

export function stateIdOfState(state) {
  return shortHash(stateHashInput(state))
}

function peersOf(cell, work) {
  const [r, c] = rowCol(cell)
  const out = new Set()
  for (let i = 1; i <= 9; i += 1) {
    out.add('r' + r + 'c' + i)
    out.add('r' + i + 'c' + c)
  }
  if (work.classic) {
    const br = Math.floor((r - 1) / 3) * 3 + 1
    const bc = Math.floor((c - 1) / 3) * 3 + 1
    for (let rr = br; rr < br + 3; rr += 1) for (let cc = bc; cc < bc + 3; cc += 1) out.add('r' + rr + 'c' + cc)
  } else {
    const color = work.colors[cell]
    if (typeof color === 'string' && color !== '') {
      for (const other of Object.keys(work.colors)) if (work.colors[other] === color) out.add(other)
    }
  }
  out.delete(cell)
  return out
}

function allowedDigits(cell, work) {
  const used = new Set()
  for (const peer of peersOf(cell, work)) {
    const digit = work.values[peer]
    if (validDigit(digit)) used.add(digit)
  }
  const out = []
  for (let d = 1; d <= 9; d += 1) if (!used.has(d)) out.push(d)
  return out
}

function linkEndInfo(end) {
  if (!end || typeof end !== 'object') return null
  const digit = Number(end.digit)
  if (!validDigit(digit)) return null
  if (Array.isArray(end.cells)) {
    const cells = [...new Set(end.cells.filter((c) => typeof c === 'string' && validCell(c)))].sort((a, b) => {
      const ia = (Number(a.slice(1, a.indexOf('c'))) - 1) * 9 + Number(a.slice(a.indexOf('c') + 1)) - 1
      const ib = (Number(b.slice(1, b.indexOf('c'))) - 1) * 9 + Number(b.slice(b.indexOf('c') + 1)) - 1
      return ia - ib
    })
    if (cells.length < 2) return null
    return { group: true, cells, digit }
  }
  if (validCell(end.cell)) return { group: false, cells: [end.cell], digit }
  return null
}
function linkEndKey(end) {
  const info = linkEndInfo(end)
  if (!info) return ''
  return (info.group ? info.cells.join('+') : info.cells[0]) + ':' + String(info.digit)
}
function linkEndNormalized(end) {
  const info = linkEndInfo(end)
  if (!info) return null
  return info.group ? { cells: info.cells.slice(), digit: info.digit } : { cell: info.cells[0], digit: info.digit }
}

function pruneWorkAnnotations(work) {
  const hasCand = (cell, digit) => Array.isArray(work.candidates[cell]) && work.candidates[cell].includes(digit)
  work.links = work.links.filter((link) => {
    if (!link || !link.from || !link.to) return false
    const f = linkEndInfo(link.from)
    const t = linkEndInfo(link.to)
    if (!f || !t) return false
    if (f.group || t.group) {
      if (f.digit !== t.digit) return false
      if (f.cells.some((cell) => t.cells.includes(cell))) return false
    }
    return f.cells.every((cell) => hasCand(cell, f.digit)) && t.cells.every((cell) => hasCand(cell, t.digit))
  })
  for (const cell of Object.keys(work.candColors)) {
    const entry = work.candColors[cell]
    if (!isPlainObject(entry)) { delete work.candColors[cell]; continue }
    for (const digit of Object.keys(entry)) if (!hasCand(cell, Number(digit))) delete entry[digit]
    if (Object.keys(entry).length === 0) delete work.candColors[cell]
  }
}

function canLink(work, from, to) {
  if (!from || !to || !validCell(from.cell) || !validCell(to.cell) || !validDigit(from.digit) || !validDigit(to.digit)) return 'link endpoints need valid cell + digit 1..9'
  if (!(work.candidates[from.cell] || []).includes(from.digit)) return '起点 ' + from.cell + ':' + from.digit + ' 不是候选'
  if (!(work.candidates[to.cell] || []).includes(to.digit)) return '终点 ' + to.cell + ':' + to.digit + ' 不是候选'
  if (from.cell === to.cell) return from.digit === to.digit ? '同一格不能连接同一个候选' : ''
  if (from.digit !== to.digit) return '不同格只能连接相同数字的候选'
  if (!peersOf(from.cell, work).has(to.cell)) return '不同格必须是同行/列/宫（混沌：完整同色组）的 peer'
  return ''
}
function linkKindOf(work, from, to, requested) {
  const f = linkEndInfo(from)
  const t = linkEndInfo(to)
  if (!f || !t) return { error: 'link endpoints need valid cell + digit 1..9' }
  if (!f.group && !t.group) {
    const err = canLink(work, from, to)
    if (err) return { error: err }
    let strong = false
    if (from.cell === to.cell) {
      strong = (work.candidates[from.cell] || []).length === 2
    } else {
      const [r1, c1] = rowCol(from.cell)
      const [r2, c2] = rowCol(to.cell)
      const units = []
      if (r1 === r2) units.push(Array.from({ length: 9 }, (_, i) => 'r' + r1 + 'c' + (i + 1)))
      if (c1 === c2) units.push(Array.from({ length: 9 }, (_, i) => 'r' + (i + 1) + 'c' + c1))
      if (work.classic) {
        const br = Math.floor((r1 - 1) / 3) * 3 + 1
        const bc = Math.floor((c1 - 1) / 3) * 3 + 1
        units.push(Array.from({ length: 9 }, (_, i) => 'r' + (br + Math.floor(i / 3)) + 'c' + (bc + (i % 3))))
      } else if (typeof work.colors[from.cell] === 'string' && work.colors[from.cell] !== '' && work.colors[from.cell] === work.colors[to.cell]) {
        units.push(Object.keys(work.colors).filter((cell) => work.colors[cell] === work.colors[from.cell]))
      }
      const digit = from.digit
      strong = units.some((unit) => unit.filter((cell) => (work.candidates[cell] || []).includes(digit)).length === 2)
    }
    if (requested === 'strong') {
      if (!strong) return { error: '不是强链：' + from.cell + ':' + from.digit + ' 与 ' + to.cell + ':' + to.digit + ' 既不是双值格，也不是共轭对（同数字在共享单元里只有 2 个位置）' }
      return { kind: 'strong' }
    }
    if (requested === 'weak') return { kind: 'weak' }
    if (requested !== 'auto' && requested !== undefined && requested !== null && requested !== '') return { error: 'link.kind must be auto | strong | weak' }
    return { kind: strong ? 'strong' : 'weak' }
  }
  // ---- grouped link endpoint path (Grouped X-Chain / 超X链) ----
  if (f.digit !== t.digit) return { error: '分组链两端必须连接相同数字的候选（组内候选同数字）' }
  for (const cell of [...f.cells, ...t.cells]) {
    if (!(work.candidates[cell] || []).includes(f.digit)) return { error: cell + ':' + f.digit + ' 不是候选' }
  }
  if (f.cells.some((cell) => t.cells.includes(cell))) return { error: '分组链两端不能共用候选/格（两端必须互不重叠）' }
  const digit = f.digit
  const union = [...f.cells, ...t.cells]
  const weak = f.cells.every((a) => t.cells.every((b) => peersOf(a, work).has(b)))
  const units = []
  for (let r = 1; r <= 9; r += 1) units.push(Array.from({ length: 9 }, (_, i) => 'r' + r + 'c' + (i + 1)))
  for (let c = 1; c <= 9; c += 1) units.push(Array.from({ length: 9 }, (_, i) => 'r' + (i + 1) + 'c' + c))
  if (work.classic) {
    for (let br = 0; br < 3; br += 1) for (let bc = 0; bc < 3; bc += 1) {
      const box = []
      for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) box.push('r' + (br * 3 + r + 1) + 'c' + (bc * 3 + c + 1))
      units.push(box)
    }
  } else {
    const groups = {}
    for (const cell of Object.keys(work.colors || {})) {
      const label = work.colors[cell]
      if (typeof label !== 'string' || label === '') continue
      if (!groups[label]) groups[label] = []
      groups[label].push(cell)
    }
    Object.keys(groups).sort().forEach((label) => units.push(groups[label]))
  }
  const strong = units.some((unit) => {
    const list = unit.filter((cell) => (work.candidates[cell] || []).includes(digit))
    return list.length === union.length && union.every((cell) => list.includes(cell))
  })
  if (!weak && !strong) return { error: '两端不能连链：分组弱链要求组内每个候选都与另一端每个候选同行/列/宫（混沌：同色区）互见；分组强链要求两端候选合起来恰好覆盖某一行/列/宫（混沌：同色区）里数字 ' + String(digit) + ' 的全部候选' }
  if (requested === 'strong') {
    if (!strong) return { error: '不是强链：分组强链要求两端候选合起来恰好覆盖某一行/列/宫（混沌：同色区）里数字 ' + String(digit) + ' 的全部候选' }
    return { kind: 'strong' }
  }
  if (requested === 'weak') return { kind: 'weak' }
  if (requested !== 'auto' && requested !== undefined && requested !== null && requested !== '') return { error: 'link.kind must be auto | strong | weak' }
  return { kind: strong ? 'strong' : 'weak' }
}

function cloneWork(base) {
  const values = {}
  for (const cell of sortedKeys(base.values)) {
    const digit = Number(base.values[cell])
    if (validCell(cell) && validDigit(digit)) values[cell] = digit
  }
  const candidates = {}
  for (const cell of sortedKeys(base.candidates)) {
    const raw = base.candidates[cell]
    if (!Array.isArray(raw)) continue
    const list = [...new Set(raw.map(Number).filter(validDigit))].sort((a, b) => a - b)
    if (list.length) candidates[cell] = list
  }
  const colors = {}
  for (const cell of sortedKeys(base.colors)) if (validCell(cell) && typeof base.colors[cell] === 'string' && base.colors[cell] !== '') colors[cell] = base.colors[cell]
  const givens = {}
  for (const cell of Object.keys(base.givens || {}).sort()) {
    const digit = Number(base.givens[cell])
    if (validCell(cell) && validDigit(digit)) givens[cell] = digit
  }
  return {
    puzzle: base.puzzle || base.id || 'MaEw',
    variant: typeof base.variant === 'string' ? base.variant : '',
    classic: base.variant === 'classic' || base.puzzle === 'Mefr',
    title: base.title || '',
    subtitle: base.subtitle || '',
    borderColor: base.borderColor || '#b23a30',
    frames: clone(Array.isArray(base.frames) ? base.frames : []),
    clues: base.clues === undefined ? null : clone(base.clues),
    givens,
    values,
    candidates,
    colors,
    fills: parseFills(base),
    borders: (Array.isArray(base.borders) ? base.borders : []).map(String).filter((e) => /^r[1-9]c[1-9]\|r[1-9]c[1-9]$/.test(e)),
    links: clone(Array.isArray(base.links) ? base.links : []),
    candColors: clone(isPlainObject(base.candColors) ? base.candColors : {}),
    twoNets: clone(isPlainObject(base.twoNets) ? base.twoNets : {}),
    als: clone(Array.isArray(base.als) ? base.als : []),
    assumptions: clone(Array.isArray(base.assumptions) ? base.assumptions : []),
    newCells: Array.isArray(base.newCells) ? base.newCells.slice() : [],
  }
}

function colorLabelFor(work, name) {
  // Keep the existing fills label when it already carries this colour; else the standard label.
  for (let i = 0; i < 81; i += 1) {
    const label = work.fills[i]
    if (!label) continue
    const cell = cellOfIndex(i)
    if ((work.colors[cell] || LABEL_COLOR[label]) === name) return label
  }
  return COLOR_LABEL[name] || ''
}

function diffWork(before, after) {
  const diff = {
    filled: [], changed: [], cleared: [],
    candidatesAdded: [], candidatesRemoved: [],
    colors: [], candColors: [], linksAdded: [], linksRemoved: [], als: [], twoNets: [],
  }
  const cells = new Set([...Object.keys(before.values), ...Object.keys(after.values)])
  for (const cell of [...cells].sort()) {
    const a = before.values[cell]
    const b = after.values[cell]
    if (a === undefined && b !== undefined) diff.filled.push({ cell, digit: b })
    else if (a !== undefined && b === undefined) diff.cleared.push({ cell, from: a })
    else if (a !== b) diff.changed.push({ cell, from: a, to: b })
  }
  const candCells = new Set([...Object.keys(before.candidates), ...Object.keys(after.candidates)])
  for (const cell of [...candCells].sort()) {
    const a = new Set(before.candidates[cell] || [])
    const b = new Set(after.candidates[cell] || [])
    for (const d of [...b].sort((x, y) => x - y)) if (!a.has(d)) diff.candidatesAdded.push({ cell, digit: d })
    for (const d of [...a].sort((x, y) => x - y)) if (!b.has(d)) diff.candidatesRemoved.push({ cell, digit: d })
  }
  const colorCells = new Set([...Object.keys(before.colors), ...Object.keys(after.colors)])
  for (const cell of [...colorCells].sort()) {
    const a = before.colors[cell] || ''
    const b = after.colors[cell] || ''
    if (a !== b) diff.colors.push({ cell, from: a, to: b })
  }
  const ccCells = new Set([...Object.keys(before.candColors || {}), ...Object.keys(after.candColors || {})])
  for (const cell of [...ccCells].sort()) {
    const a = before.candColors[cell] || {}
    const b = after.candColors[cell] || {}
    for (const digit of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort((x, y) => Number(x) - Number(y))) {
      const from = a[digit] || ''
      const to = b[digit] || ''
      if (from !== to) diff.candColors.push({ cell, digit: Number(digit), from, to })
    }
  }
  const linkKey = (l) => [linkEndKey(l.from), linkEndKey(l.to)].sort().join('|')
  const beforeLinks = new Map((before.links || []).map((l) => [linkKey(l), l]))
  const afterLinks = new Map((after.links || []).map((l) => [linkKey(l), l]))
  for (const [key, link] of afterLinks) {
    const old = beforeLinks.get(key)
    if (!old) diff.linksAdded.push({ key, kind: link.kind })
    else if (old.kind !== link.kind) { diff.linksRemoved.push({ key, kind: old.kind }); diff.linksAdded.push({ key, kind: link.kind }) }
  }
  for (const [key, link] of beforeLinks) if (!afterLinks.has(key)) diff.linksRemoved.push({ key, kind: link.kind })
  const beforeAls = Array.isArray(before.als) ? before.als : []
  const afterAls = Array.isArray(after.als) ? after.als : []
  if (JSON.stringify(beforeAls) !== JSON.stringify(afterAls)) diff.als.push({ from: beforeAls, to: afterAls })
  const beforeNets = isPlainObject(before.twoNets) ? before.twoNets : {}
  const afterNets = isPlainObject(after.twoNets) ? after.twoNets : {}
  if (JSON.stringify(sortedKeys(beforeNets).map((k) => [k, beforeNets[k]])) !== JSON.stringify(sortedKeys(afterNets).map((k) => [k, afterNets[k]]))) diff.twoNets.push({ from: beforeNets, to: afterNets })
  const changed = Object.values(diff).some((list) => list.length > 0)
  return { diff, changed }
}

function buildState(work, base, opts) {
  const now = opts && opts.now ? opts.now : new Date().toISOString()
  const values = {}
  for (const cell of Object.keys(work.values).sort()) values[cell] = work.values[cell]
  const candidates = {}
  for (const cell of Object.keys(work.candidates).sort()) if (work.candidates[cell] && work.candidates[cell].length) candidates[cell] = work.candidates[cell].slice()
  const colors = {}
  for (const cell of Object.keys(work.colors).sort()) if (work.colors[cell]) colors[cell] = work.colors[cell]
  const colorGroups = {}
  for (const [cell, color] of Object.entries(colors)) (colorGroups[color] || (colorGroups[color] = [])).push(cell)
  for (const color of Object.keys(colorGroups)) colorGroups[color].sort()
  const givens = {}
  for (const cell of Object.keys(work.givens).sort()) if (cell in values) givens[cell] = work.values[cell]
  const newCells = work.newCells.filter((cell) => cell in values && !(cell in givens)).sort()
  let valuesText = ''
  for (let i = 0; i < 81; i += 1) valuesText += values[cellOfIndex(i)] !== undefined ? String(values[cellOfIndex(i)]) : '0'
  const state = {
    schema: 'sudoku-board/snapshot@1',
    puzzle: work.puzzle,
    stateId: '',
    tag: '',
    ref: '',
    purpose: 'vibe',
    summary: '',
    originalTag: base.originalTag || base.tag || '',
    edited: true,
    newCells,
    values,
    valuesText,
    candidates,
    colors,
    colorGroups,
    fills: fillsText(work.fills),
    borders: work.borders.slice().sort(),
    frames: clone(work.frames),
    clues: work.clues === undefined ? null : clone(work.clues),
    borderColor: work.borderColor,
    title: work.title || base.title || '',
    subtitle: work.subtitle || base.subtitle || '',
    savedAt: now,
  }
  if (work.variant) state.variant = work.variant
  if (Object.keys(givens).length) state.givens = givens
  if (work.links.length) state.links = clone(work.links)
  if (isPlainObject(work.candColors) && Object.keys(work.candColors).length) state.candColors = clone(work.candColors)
  if (isPlainObject(work.twoNets) && Object.keys(work.twoNets).length) state.twoNets = clone(work.twoNets)
  if (Array.isArray(work.als) && work.als.length) state.als = clone(work.als)
  if (Array.isArray(work.assumptions) && work.assumptions.length) state.assumptions = clone(work.assumptions)
  state.stateId = stateIdOfState(state)
  state.tag = '@' + state.puzzle + '#' + state.stateId
  state.ref = state.tag + ':vibe'
  const filled = Object.keys(values).length
  state.summary = (filled === 0 ? '空盘' : filled === 81 ? '已完成' : '进行中') + ' · ' + String(filled) + '/81 格'
    + (newCells.length > 0 ? '（新填 ' + String(newCells.length) + '）' : '')
    + ' · 候选 ' + String(Object.keys(candidates).length) + ' 格'
    + ' · 边界 ' + String(state.borders.length) + ' 条'
    + (state.frames.length ? ' · 标注框 ' + String(state.frames.length) : '')
  state.edited = state.stateId !== (base.stateId || '')
  return state
}

/**
 * Validate + canonicalise one ALS XY-Wing notation against the CURRENT board:
 *  - groups A/B/C: N empty cells each, N+1 digits, digits == union of those cells' candidates;
 *    the three groups are pairwise disjoint ALS;
 *  - rc: exactly X (between A–C) and Y (between B–C); digit in both groups; every occurrence
 *    of the RC digit in one group sees every occurrence in the other (restricted common);
 *  - z: non-empty, subset of A∩B digits minus RC digits, and present in both A and B;
 *  - targets: cells not in A/B (C is allowed), each target digit ∈ z, target sees every
 *    occurrence of that digit in A and B (so the ALS-XY-Wing elimination is sound).
 * Target digits may already be absent (e.g. after removeCandidates in the same apply):
 * the notation stays valid and renders as ghost/struck marks.
 */
function normalizeAlsForWork(raw, work, where, push) {
  if (!isPlainObject(raw)) { push(where + ': notation must be an object'); return null }
  if (raw.type !== undefined && raw.type !== 'als-xy-wing') { push(where + ': notation.type must be "als-xy-wing"'); return null }
  const byCell = (a, b) => cellIndexOf(a) - cellIndexOf(b)
  const byDigit = (a, b) => a - b
  const groupsRaw = raw.groups
  if (!isPlainObject(groupsRaw)) { push(where + ': notation.groups must be an object with A, B, C'); return null }
  const groups = {}
  for (const gid of ['A', 'B', 'C']) {
    const g = groupsRaw[gid]
    if (!isPlainObject(g)) { push(where + ': groups.' + gid + ' is missing'); return null }
    const rawCells = Array.isArray(g.cells) ? g.cells : []
    const cells = []
    for (const cell of rawCells) { if (!validCell(cell)) { push(where + ': groups.' + gid + ' has invalid cell ' + JSON.stringify(cell)); return null } if (!cells.includes(cell)) cells.push(cell) }
    cells.sort(byCell)
    const rawDigits = Array.isArray(g.digits) ? g.digits : []
    const digits = []
    for (const d of rawDigits) { const n = Number(d); if (!validDigit(n)) { push(where + ': groups.' + gid + ' has invalid digit ' + JSON.stringify(d)); return null } if (!digits.includes(n)) digits.push(n) }
    digits.sort(byDigit)
    if (cells.length === 0) { push(where + ': groups.' + gid + ' needs at least one cell'); return null }
    if (digits.length !== cells.length + 1) { push(where + ': groups.' + gid + ' is not an ALS: ' + String(cells.length) + ' cells / ' + String(digits.length) + ' digits (need N+1)'); return null }
    const union = new Set()
    for (const cell of cells) {
      if (work.values[cell] !== undefined) { push(where + ': groups.' + gid + ' cell ' + cell + ' is filled; ALS cells must be empty'); return null }
      const cands = work.candidates[cell] || []
      if (cands.length === 0) { push(where + ': groups.' + gid + ' cell ' + cell + ' has no candidate marks'); return null }
      for (const d of cands) union.add(d)
    }
    const unionList = [...union].sort(byDigit)
    if (unionList.join(',') !== digits.join(',')) {
      push(where + ': groups.' + gid + ' digits {' + digits.join('') + '} do not match the current candidates of its cells (union {' + unionList.join('') + '})')
      return null
    }
    groups[gid] = { cells, digits }
  }
  // pairwise disjoint ALS groups
  const used = new Map()
  for (const gid of ['A', 'B', 'C']) for (const cell of groups[gid].cells) {
    if (used.has(cell)) { push(where + ': groups.' + used.get(cell) + ' and ' + gid + ' overlap at ' + cell); return null }
    used.set(cell, gid)
  }
  const sees = (a, b) => a === b || peersOf(a, work).has(b)
  // restricted commons
  const rcRaw = Array.isArray(raw.rc) ? raw.rc : []
  const rc = []
  const occ = (gid, digit) => groups[gid].cells.filter((cell) => (work.candidates[cell] || []).includes(digit))
  for (const r of rcRaw) {
    if (!isPlainObject(r)) { push(where + ': rc entries must be objects'); return null }
    const id = String(r.id || '')
    if (id !== 'X' && id !== 'Y') { push(where + ': rc.id must be "X" or "Y"'); return null }
    const digit = Number(r.digit)
    if (!validDigit(digit)) { push(where + ': rc.' + id + '.digit must be 1..9'); return null }
    const wing = id === 'X' ? 'A' : 'B'
    const pair = (Array.isArray(r.between) && r.between.length === 2 ? r.between.map(String) : [wing, 'C']).sort().join('')
    if (pair !== wing + 'C') { push(where + ': rc.' + id + ' must connect ' + wing + ' and C'); return null }
    if (!groups[wing].digits.includes(digit) || !groups.C.digits.includes(digit)) { push(where + ': rc.' + id + ' digit ' + String(digit) + ' is not a candidate of both ' + wing + ' and C'); return null }
    const sideA = occ(wing, digit)
    const sideC = occ('C', digit)
    if (sideA.length === 0 || sideC.length === 0) { push(where + ': rc.' + id + ' digit ' + String(digit) + ' has no occurrence in ' + (sideA.length === 0 ? wing : 'C')); return null }
    for (const a of sideA) for (const c of sideC) {
      if (!sees(a, c)) { push(where + ': rc.' + id + '=' + String(digit) + ' is not restricted: ' + a + ' and ' + c + ' do not see each other'); return null }
    }
    rc.push({ id, digit, between: [wing, 'C'] })
  }
  rc.sort((a, b) => (a.id === 'X' ? -1 : 1))
  if (rc.length !== 2 || rc[0].id !== 'X' || rc[1].id !== 'Y') { push(where + ': rc needs exactly X (A–C) and Y (B–C)'); return null }
  if (rc[0].digit === rc[1].digit) { push(where + ': rc X and Y must be different digits'); return null }
  // Z digits
  const rawZ = Array.isArray(raw.z) ? raw.z : []
  const z = []
  for (const d of rawZ) {
    const n = Number(d)
    if (!validDigit(n)) { push(where + ': z has invalid digit ' + JSON.stringify(d)); return null }
    if (!z.includes(n)) z.push(n)
  }
  z.sort(byDigit)
  if (z.length === 0) { push(where + ': z must list at least one elimination digit'); return null }
  for (const d of z) {
    if (!groups.A.digits.includes(d) || !groups.B.digits.includes(d)) { push(where + ': z digit ' + String(d) + ' must be common to A and B'); return null }
    if (d === rc[0].digit || d === rc[1].digit) { push(where + ': z digit ' + String(d) + ' must not be an RC digit'); return null }
    if (occ('A', d).length === 0 || occ('B', d).length === 0) { push(where + ': z digit ' + String(d) + ' has no occurrence in ' + (occ('A', d).length === 0 ? 'A' : 'B')); return null }
  }
  // targets
  const targetsRaw = Array.isArray(raw.targets) ? raw.targets : []
  const targetMap = new Map()
  for (const t of targetsRaw) {
    if (!isPlainObject(t) || !validCell(t.cell)) { push(where + ': targets entries need a valid cell'); return null }
    const cell = t.cell
    if (used.has(cell)) { push(where + ': target ' + cell + ' is inside ALS ' + used.get(cell) + ' (only C may be a target); eliminate from A/B is unsound'); return null }
    if (work.values[cell] !== undefined) { push(where + ': target ' + cell + ' is filled; cannot eliminate candidates from it'); return null }
    const digits = []
    for (const d of (Array.isArray(t.digits) ? t.digits : [])) {
      const n = Number(d)
      if (!validDigit(n)) { push(where + ': target ' + cell + ' has invalid digit ' + JSON.stringify(d)); return null }
      if (!z.includes(n)) { push(where + ': target ' + cell + ' digit ' + String(n) + ' is not in z (' + z.join(',') + ')'); return null }
      if (!digits.includes(n)) digits.push(n)
    }
    digits.sort(byDigit)
    if (digits.length === 0) { push(where + ': target ' + cell + ' needs at least one digit'); return null }
    for (const d of digits) {
      for (const other of [...occ('A', d), ...occ('B', d)]) if (!sees(cell, other)) { push(where + ': target ' + cell + ' does not see ' + other + ':' + String(d) + '; Z elimination is not sound'); return null }
    }
    const merged = targetMap.has(cell) ? [...new Set([...targetMap.get(cell), ...digits])].sort(byDigit) : digits
    targetMap.set(cell, merged)
  }
  const targets = [...targetMap.entries()].map(([cell, digits]) => ({ cell, digits })).sort((a, b) => cellIndexOf(a.cell) - cellIndexOf(b.cell))
  if (targets.length === 0) { push(where + ': targets must list at least one elimination cell/digit'); return null }
  return { type: 'als-xy-wing', groups: { A: groups.A, B: groups.B, C: groups.C }, rc, z, targets }
}

/**
 * Apply ops to a snapshot-shaped base state.
 * @returns {{ok:boolean, state?:object, diff?:object, changes?:string[], errors:string[], warnings:string[]}}
 *   `ok:false` + errors means no state is returned (nothing should be persisted).
 */
export function applyOpsToState(baseState, ops, opts) {
  const errors = []
  const warnings = []
  if (!isPlainObject(baseState)) return { ok: false, errors: ['base state missing'], warnings }
  if (!Array.isArray(ops) || ops.length === 0) return { ok: false, errors: ['ops must be a non-empty array (to restore a previous state, pass that state as base and ops: [{op:"restore"}])'], warnings }
  const before = cloneWork(baseState)
  const work = cloneWork(baseState)
  const push = (msg) => { if (errors.length < 40) errors.push(msg) }
  let autoCount = 0

  const addCand = (cell, digit) => {
    const list = work.candidates[cell] || []
    if (!list.includes(digit)) { work.candidates[cell] = [...list, digit].sort((a, b) => a - b) }
  }
  const removeCand = (cell, digit) => {
    const list = work.candidates[cell] || []
    if (!list.includes(digit)) return false
    const next = list.filter((d) => d !== digit)
    if (next.length) work.candidates[cell] = next
    else delete work.candidates[cell]
    return true
  }
  const ensureCell = (cell, where) => {
    if (!validCell(cell)) { push(where + ': invalid cell ' + JSON.stringify(cell) + ' (expected r1c1..r9c9)'); return false }
    return true
  }
  const ensureDigit = (digit, where) => {
    if (!validDigit(Number(digit))) { push(where + ': digit must be 1..9'); return false }
    return true
  }
  const cellsOf = (op, where) => {
    const raw = Array.isArray(op.cells) ? op.cells : (op.cell !== undefined ? [op.cell] : [])
    const out = []
    for (const c of raw) if (ensureCell(c, where)) out.push(c)
    return out
  }

  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index]
    const where = 'ops[' + index + ']'
    if (!isPlainObject(op) || typeof op.op !== 'string') { push(where + ': op must be an object with op name'); continue }
    const name = op.op
    if (name === 'restore') { /* no-op marker: base state is returned as-is */ continue }
    if (name === 'fill') {
      if (!ensureCell(op.cell, where)) continue
      if (!ensureDigit(op.digit, where)) continue
      const digit = Number(op.digit)
      if (work.givens[op.cell] !== undefined) { push(where + ': ' + op.cell + ' is a locked given; cannot fill'); continue }
      work.values[op.cell] = digit
      delete work.candidates[op.cell]
      for (const peer of peersOf(op.cell, work)) {
        const list = work.candidates[peer]
        if (list && list.includes(digit)) {
          const next = list.filter((d) => d !== digit)
          if (next.length) work.candidates[peer] = next
          else delete work.candidates[peer]
        }
      }
      pruneWorkAnnotations(work)
      continue
    }
    if (name === 'clearCell') {
      const cells = cellsOf(op, where)
      for (const cell of cells) {
        if (work.givens[cell] !== undefined) { push(where + ': ' + cell + ' is a locked given; cannot clear'); continue }
        delete work.values[cell]
        delete work.candidates[cell]
      }
      pruneWorkAnnotations(work)
      continue
    }
    if (name === 'candidate') {
      if (!ensureCell(op.cell, where) || !ensureDigit(op.digit, where)) continue
      const digit = Number(op.digit)
      const on = op.on === undefined ? true : Boolean(op.on)
      if (work.values[op.cell] !== undefined) { push(where + ': ' + op.cell + ' already holds ' + work.values[op.cell] + '; clear it or use fill'); continue }
      if (on) addCand(op.cell, digit)
      else removeCand(op.cell, digit)
      pruneWorkAnnotations(work)
      continue
    }
    if (name === 'removeCandidates' || name === 'addCandidates') {
      const cells = cellsOf(op, where)
      const rawDigits = Array.isArray(op.digits) ? op.digits : (op.digit !== undefined ? [op.digit] : [])
      const digits = []
      for (const d of rawDigits) if (ensureDigit(d, where)) digits.push(Number(d))
      for (const cell of cells) {
        if (name === 'addCandidates' && work.values[cell] !== undefined) { push(where + ': ' + cell + ' already holds ' + work.values[cell] + '; clear it before adding candidates'); continue }
        for (const d of digits) {
          if (name === 'removeCandidates') removeCand(cell, d)
          else addCand(cell, d)
        }
      }
      pruneWorkAnnotations(work)
      continue
    }
    if (name === 'cleanCandidates') {
      for (const cell of Object.keys(work.candidates)) {
        if (work.values[cell] !== undefined) { delete work.candidates[cell]; continue }
        const allowed = new Set(allowedDigits(cell, work))
        const next = work.candidates[cell].filter((d) => allowed.has(d))
        if (next.length) work.candidates[cell] = next
        else delete work.candidates[cell]
      }
      pruneWorkAnnotations(work)
      continue
    }
    if (name === 'autoCandidates') {
      const mode = op.mode === 'replace' ? 'replace' : 'fill'
      for (const cell of Object.keys(work.candidates)) if (work.values[cell] !== undefined) delete work.candidates[cell]
      for (let i = 0; i < 81; i += 1) {
        const cell = cellOfIndex(i)
        if (work.values[cell] !== undefined) continue
        const allowed = allowedDigits(cell, work)
        if (mode === 'replace') { if (allowed.length) work.candidates[cell] = allowed; else delete work.candidates[cell] }
        else { const merged = [...new Set([...(work.candidates[cell] || []), ...allowed])].sort((a, b) => a - b); if (merged.length) work.candidates[cell] = merged }
        autoCount += 1
      }
      pruneWorkAnnotations(work)
      continue
    }
    if (name === 'color') {
      const cells = cellsOf(op, where)
      const raw = op.color === undefined || op.color === null ? '' : String(op.color)
      if (raw !== '' && !STANDARD_COLOR_NAMES.includes(raw)) { push(where + ': color must be one of ' + STANDARD_COLOR_NAMES.join('/') + ' or "" to clear'); continue }
      for (const cell of cells) {
        const idx = cellIndexOf(cell)
        if (raw === '') { work.fills[idx] = ''; delete work.colors[cell]; continue }
        const label = colorLabelFor(work, raw)
        if (!label) { push(where + ': cannot map color ' + raw + ' to a fill label'); continue }
        work.fills[idx] = label
        work.colors[cell] = raw
      }
      continue
    }
    if (name === 'candColor') {
      if (!ensureCell(op.cell, where) || !ensureDigit(op.digit, where)) continue
      const digit = Number(op.digit)
      const raw = op.color === undefined || op.color === null ? '' : String(op.color)
      if (raw !== '' && raw !== 'white' && !STANDARD_COLOR_NAMES.includes(raw)) { push(where + ': color must be one of ' + STANDARD_COLOR_NAMES.join('/') + ', white (双值格 white box / 候选色), or "" to clear'); continue }
      if (!(work.candidates[op.cell] || []).includes(digit)) { push(where + ': ' + op.cell + ':' + digit + ' is not a candidate'); continue }
      if (raw === '') {
        if (work.candColors[op.cell]) { delete work.candColors[op.cell][String(digit)]; if (!Object.keys(work.candColors[op.cell]).length) delete work.candColors[op.cell] }
      } else {
        if (!isPlainObject(work.candColors[op.cell])) work.candColors[op.cell] = {}
        work.candColors[op.cell][String(digit)] = raw
      }
      continue
    }
    if (name === 'link') {
      // Endpoint: {cell,digit} (single) or {cells:[...],digit} (grouped, 2+ same-digit cells;
      // Grouped X-Chain / 超X链). Grouped endpoints behave as one node: strong when the two
      // ends together cover all digit candidates of a shared unit; weak when every candidate
      // of one end sees every candidate of the other.
      const from = linkEndNormalized(op.from)
      const to = linkEndNormalized(op.to)
      if (!from || !to) { push(where + ': link endpoints need valid cell + digit 1..9 (or cells:[...] for a grouped endpoint)'); continue }
      const res = linkKindOf(work, from, to, op.kind)
      if (res.error) { push(where + ': ' + res.error); continue }
      const key = [linkEndKey(from), linkEndKey(to)].sort().join('|')
      const existing = work.links.findIndex((l) => [linkEndKey(l.from), linkEndKey(l.to)].sort().join('|') === key)
      const entry = { from: linkEndNormalized(from), to: linkEndNormalized(to), kind: res.kind }
      if (existing >= 0) work.links[existing] = entry
      else work.links.push(entry)
      if (work.links.length > 240) work.links = work.links.slice(0, 240)
      continue
    }
    if (name === 'clearLinks') { work.links = []; continue }
    if (name === 'clearCandColors') { work.candColors = {}; continue }
    if (name === 'clearTwoNets') { work.twoNets = {}; continue }
    if (name === 'clearFills') { work.fills = new Array(81).fill(''); work.colors = {}; continue }
    if (name === 'clearAls') { work.als = []; continue }
    if (name === 'als') {
      const raw = op.notation !== undefined ? op.notation : op.als
      const rawList = Array.isArray(raw) ? raw : (raw !== undefined ? [raw] : [])
      if (rawList.length === 0) { push(where + ': als needs notation (an ALS XY-Wing object, or an array of them)'); continue }
      if (rawList.length > 4) { push(where + ': als supports at most 4 notations'); continue }
      const list = []
      let bad = false
      for (let i = 0; i < rawList.length; i += 1) {
        const notation = normalizeAlsForWork(rawList[i], work, where + (rawList.length > 1 ? '.notation[' + i + ']' : '.notation'), push)
        if (!notation) bad = true
        else list.push(notation)
      }
      if (!bad) work.als = list
      continue
    }
    push(where + ': unknown op "' + name + '" (supported: fill, clearCell, candidate, addCandidates, removeCandidates, cleanCandidates, autoCandidates, color, candColor, link, clearLinks, clearCandColors, clearTwoNets, clearFills, als, clearAls, restore)')
  }

  if (errors.length) return { ok: false, errors, warnings, baseStateId: baseState.stateId || '' }

  pruneWorkAnnotations(work)
  const after = buildState(work, baseState, opts)
  const { diff, changed } = diffWork(before, work)
  // Also treat a value/candidate/color change that diffWork missed only via hash as changed; diffWork covers the op surface.
  const changes = []
  for (const item of diff.filled) changes.push('填 ' + item.cell + '=' + item.digit)
  for (const item of diff.changed) changes.push('改 ' + item.cell + ' ' + item.from + '→' + item.to)
  for (const item of diff.cleared) changes.push('清 ' + item.cell + '（原 ' + item.from + '）')
  for (const item of diff.candidatesAdded) changes.push('加候选 ' + item.cell + ':' + item.digit)
  for (const item of diff.candidatesRemoved) changes.push('删候选 ' + item.cell + ':' + item.digit)
  for (const item of diff.colors) changes.push('着色 ' + item.cell + '：' + (item.from || '无') + '→' + (item.to || '无'))
  for (const item of diff.candColors) changes.push('候选色 ' + item.cell + ':' + item.digit + '：' + (item.from || '无') + '→' + (item.to || '无'))
  for (const item of diff.linksAdded) changes.push('加链 ' + item.key + '（' + item.kind + '）')
  for (const item of diff.linksRemoved) changes.push('删链 ' + item.key + '（' + item.kind + '）')
  for (const item of diff.als) {
    if (item.to.length === 0) changes.push('清除 ALS 标注')
    else changes.push('ALS 标注：' + item.to.map((n) => n.type + '（' + n.groups.A.cells.length + '/' + n.groups.B.cells.length + '/' + n.groups.C.cells.length + ' 格；X=' + String(n.rc[0].digit) + ' Y=' + String(n.rc[1].digit) + '；Z=' + n.z.join(',') + ' → 删 ' + n.targets.map((t) => t.cell + ':' + t.digits.join('/')).join('；') + '）').join('、'))
  }
  for (const item of diff.twoNets) {
    const labels = Object.keys(item.to || {}).sort()
    changes.push(labels.length ? '双色网：' + labels.map((k) => k + '=' + item.to[k]).join('、') : '清除双色网')
  }
  return {
    ok: true,
    state: after,
    diff,
    changes,
    changed: changed || after.stateId !== (baseState.stateId || ''),
    errors,
    warnings,
  }
}

export const __test = { stateHashInput, cloneWork, peersOf, allowedDigits, parseFills, fillsText, LABEL_COLOR, normalizeAlsForWork }
