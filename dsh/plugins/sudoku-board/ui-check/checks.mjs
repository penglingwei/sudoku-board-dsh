/**
 * Pure expectation + checking logic for the sudoku-board real-browser UI
 * detector (`ui-check/run.mjs`).
 *
 * Everything here is derived from the RAW fence JSON with this module's own
 * parser / geometry, independently of the renderer's helpers, so a shared-math
 * regression (for example drawing side-by-side borders as horizontal lines)
 * cannot hide behind the renderer being "consistent with itself".
 */

export const CELL = 62
export const GRID = CELL * 9

const ACCENT = '#0b4fbd'
const DIGIT_FILL = '#16202c'
const CANDIDATE_FILL = '#445063'
const GRID_LINE = '#bcc7d4'
const CLUE_FILL = '#4f5d6f'
const CLUE_HOT_FILL = '#0b4fbd'
const SECOND_CLUE_FILL = '#5e6b7d'
const OUTLINE_COLOR = '#1a2330'
const OUTLINE_WIDTH = 3
const FRAME_WIDTH = 3.2
const BORDER_WIDTH = 4.6
const DEFAULT_BORDER = '#b23a30'
const DEFAULT_ID = 'MaEw'
const DEFAULT_WIDTH = 600
const SIDES = ['top', 'right', 'bottom', 'left']

const SOFT = {
  blue: '#86c2f6', magenta: '#f2a0d2', green: '#89d4ac', orange: '#f7b96b',
  yellow: '#f1dd7d', red: '#f09088', purple: '#b59bf0', grey: '#c5ced9',
  gray: '#c5ced9', lime: '#b2de78', white: '#ffffff',
}
const SHORT_SOFT = {
  b: 'blue', m: 'magenta', g: 'green', o: 'orange', y: 'yellow',
  r: 'red', p: 'purple', e: 'grey', l: 'lime', w: 'white',
}
/** Expected dark-theme palette (mirrors client.js; tests assert the board actually switches). */
export const DARK_SOFT = {
  blue: '#244f86', magenta: '#7a3470', green: '#24664a', orange: '#9f4f1c',
  yellow: '#7d6a14', red: '#8c3a3d', purple: '#583a9c', grey: '#48525f',
  gray: '#48525f', lime: '#4a7526', white: '#1a2430',
}
export const DARK_THEME = {
  blank: '#121922', boardBg: '#0f151d', grid: '#334253', outline: '#d9e1ea',
  digit: '#f1f5fa', candidate: '#c2ccda', clue: '#b3bfd0', clueHot: '#8cc2ff',
  secondClue: '#98a6b9', accent: '#86c1ff', newStroke: '#0f151d', border: '#ff9186',
}
/** Map a light soft fill (stored in cards) to the dark-theme fill, or null for unknown custom hex. */
export function darkFillFor(hex) {
  const low = String(hex || '').trim().toLowerCase()
  if (low === '#ffffff' || low === '#fff') return DARK_THEME.blank
  for (const [name, value] of Object.entries(SOFT)) {
    if (value.toLowerCase() === low) return DARK_SOFT[name] || (DARK_SOFT[name === 'gray' ? 'grey' : name] || null)
  }
  return null
}
const REGION_SOFT = {
  A: SOFT.blue, B: SOFT.purple, C: SOFT.magenta, D: SOFT.green,
  E: SOFT.grey, F: SOFT.red, G: SOFT.lime, H: SOFT.yellow, I: SOFT.orange,
}
const STRONG = {
  red: '#b23a30', blue: '#0b4fbd', green: '#1c8a57', orange: '#c47a16',
  purple: '#6a46c4', grey: '#6b7686', gray: '#6b7686', black: '#1f2836',
}
const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const cellKey = (r, c) => 'r' + String(r + 1) + 'c' + String(c + 1)
const cellName = (r, c) => 'r' + String(r + 1) + 'c' + String(c + 1)
const r3 = (n) => Math.round(n * 1000) / 1000
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/* ------------------------------------------------------------------ colours */

/** Canonicalise #rgb / #rrggbb / rgb() / rgba() / none to `rgb(r,g,b)` / `none`. */
export function colorToRgb(value) {
  if (value === null || value === undefined) return null
  let s = String(value).trim().toLowerCase()
  if (s === 'none') return 'none'
  let m = /^#([0-9a-f]{3})$/.exec(s)
  if (m) {
    const h = m[1]
    s = '#' + h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  }
  m = /^#([0-9a-f]{6})$/.exec(s)
  if (m) {
    const n = parseInt(m[1], 16)
    return 'rgb(' + String((n >> 16) & 255) + ',' + String((n >> 8) & 255) + ',' + String(n & 255) + ')'
  }
  m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+[\d.]+%?)?\s*\)$/.exec(s)
  if (m) {
    return 'rgb(' + String(Math.round(Number(m[1]))) + ',' + String(Math.round(Number(m[2]))) + ',' + String(Math.round(Number(m[3]))) + ')'
  }
  return s
}
const sameColor = (a, b) => colorToRgb(a) === colorToRgb(b)
const near = (a, b, tol = 0.01) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol

function isHex(s) {
  return typeof s === 'string' && HEX_RE.test(s.trim())
}
function softColor(raw) {
  const s = String(raw).trim()
  if (HEX_RE.test(s)) return s
  if (hasOwn(SOFT, s)) return SOFT[s]
  if (hasOwn(SHORT_SOFT, s)) return SOFT[SHORT_SOFT[s]]
  throw new Error('unknown soft colour "' + String(raw) + '"')
}
function strongColor(raw) {
  const s = String(raw).trim()
  if (HEX_RE.test(s)) return s
  if (hasOwn(STRONG, s)) return STRONG[s]
  throw new Error('unknown strong colour "' + String(raw) + '"')
}

/* ------------------------------------------------------------------ parsing */

function parseCell(text) {
  if (typeof text !== 'string') throw new Error('cell reference must be a string: ' + String(text))
  const s = text.trim()
  let m = /^r([1-9])c([1-9])$/i.exec(s)
  if (m) return { r: Number(m[1]) - 1, c: Number(m[2]) - 1 }
  m = /^([a-i])([1-9])$/i.exec(s)
  if (m) return { r: Number(m[2]) - 1, c: m[1].toLowerCase().charCodeAt(0) - 97 }
  throw new Error('invalid cell reference "' + text + '"')
}
function parseDigit(raw) {
  let n = NaN
  if (typeof raw === 'number') n = raw
  else if (typeof raw === 'string' && /^[1-9]$/.test(raw.trim())) n = Number(raw.trim())
  if (!Number.isInteger(n) || n < 1 || n > 9) throw new Error('digit must be 1..9, got ' + JSON.stringify(raw))
  return n
}
function parseDigitMap(raw) {
  const map = new Map()
  if (raw === undefined || raw === null) return map
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (text === '') return map
    if (text.indexOf('=') !== -1 || /[\s,]/.test(text)) {
      text.split(/[\s,]+/).filter(Boolean).forEach((token) => {
        const eq = token.indexOf('=')
        if (eq <= 0 || eq === token.length - 1) throw new Error('expected cell=digit, got "' + token + '"')
        const cell = parseCell(token.slice(0, eq))
        map.set(cellKey(cell.r, cell.c), parseDigit(token.slice(eq + 1)))
      })
      return map
    }
    const compact = text.split('/').join('')
    if (compact.length !== 81) throw new Error('values grid must be 81 cells or cell=digit list')
    for (let i = 0; i < 81; i += 1) {
      const ch = compact[i]
      if (ch === '.' || ch === '0' || ch === '-') continue
      if (ch < '1' || ch > '9') throw new Error('bad values character "' + ch + '"')
      map.set(cellKey(Math.floor(i / 9), i % 9), Number(ch))
    }
    return map
  }
  if (isObj(raw)) {
    Object.keys(raw).forEach((key) => {
      const cell = parseCell(key)
      map.set(cellKey(cell.r, cell.c), parseDigit(raw[key]))
    })
    return map
  }
  throw new Error('values: expected object, "cell=digit" string or 81-cell grid')
}
function parseCandidates(raw) {
  const map = new Map()
  if (raw === undefined || raw === null) return map
  const put = (cellText, value) => {
    const cell = parseCell(cellText)
    let digits
    if (typeof value === 'number') digits = String(value).split('').map(Number)
    else if (typeof value === 'string') {
      const s = value.trim()
      if (s === '') return
      if (!/^[1-9]+$/.test(s)) throw new Error('candidates must be digits 1..9: "' + value + '"')
      digits = s.split('').map(Number)
    } else if (Array.isArray(value)) digits = value.map((v) => parseDigit(v))
    else throw new Error('candidates must be a digit string or array')
    if (!digits.every((d) => Number.isInteger(d) && d >= 1 && d <= 9)) throw new Error('candidates must be digits 1..9')
    const sorted = Array.from(new Set(digits)).sort((a, b) => a - b)
    if (sorted.length !== digits.length) throw new Error('duplicate candidate in ' + cellText)
    map.set(cellKey(cell.r, cell.c), sorted)
  }
  if (typeof raw === 'string') {
    raw.trim().split(/[\s,]+/).filter(Boolean).forEach((token) => {
      const eq = token.indexOf('=')
      if (eq <= 0 || eq === token.length - 1) throw new Error('expected cell=digits, got "' + token + '"')
      put(token.slice(0, eq), token.slice(eq + 1))
    })
    return map
  }
  if (isObj(raw)) {
    Object.keys(raw).forEach((key) => put(key, raw[key]))
    return map
  }
  throw new Error('candidates: expected object or "cell=digits" string')
}
function addEdge(map, a, b) {
  if (Math.abs(a.r - b.r) + Math.abs(a.c - b.c) !== 1) throw new Error('border edge is not between adjacent cells')
  const ia = a.r * 9 + a.c
  const ib = b.r * 9 + b.c
  const lo = ia < ib ? a : b
  const hi = ia < ib ? b : a
  map.set(String(Math.min(ia, ib)) + '|' + String(Math.max(ia, ib)), { r1: lo.r, c1: lo.c, r2: hi.r, c2: hi.c })
}
function parseBorders(raw, map) {
  if (raw === undefined || raw === null) return
  let tokens
  if (typeof raw === 'string') tokens = raw.trim().split(/[\s,]+/).filter(Boolean)
  else if (Array.isArray(raw)) tokens = raw
  else throw new Error('borders: expected string or array')
  tokens.forEach((token) => {
    if (typeof token !== 'string') throw new Error('border edge must be a string')
    const parts = token.split('|')
    if (parts.length !== 2) throw new Error('bad border edge "' + token + '" (use cellA|cellB)')
    addEdge(map, parseCell(parts[0]), parseCell(parts[1]))
  })
}
function parseRegions(raw, map) {
  if (raw === undefined || raw === null) return
  if (typeof raw !== 'string') throw new Error('regions: expected a 9-row "…/…/…" string')
  const rows = raw.trim().split('/')
  if (rows.length !== 9) throw new Error('regions: expected 9 rows')
  const labels = new Array(81)
  rows.forEach((row, r) => {
    if (row.length !== 9) throw new Error('regions: row ' + String(r + 1) + ' must have 9 cells')
    for (let c = 0; c < 9; c += 1) labels[r * 9 + c] = row[c]
  })
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const here = labels[r * 9 + c]
      if (here === '.') continue
      if (c < 8) {
        const right = labels[r * 9 + c + 1]
        if (right !== '.' && right !== here) addEdge(map, { r, c }, { r, c: c + 1 })
      }
      if (r < 8) {
        const below = labels[(r + 1) * 9 + c]
        if (below !== '.' && below !== here) addEdge(map, { r, c }, { r: r + 1, c })
      }
    }
  }
}
function parseFrames(raw) {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) throw new Error('frames: expected an array')
  return raw.map((entry) => {
    if (!isObj(entry)) throw new Error('frame must be an object')
    let cells
    if (typeof entry.cells === 'string') cells = entry.cells.trim().split(/[\s,]+/).filter(Boolean)
    else if (Array.isArray(entry.cells)) cells = entry.cells
    if (!cells || cells.length === 0) throw new Error('frame.cells: expected one or more cells')
    const parsed = cells.map((cell) => parseCell(cell))
    let minR = 8
    let maxR = 0
    let minC = 8
    let maxC = 0
    parsed.forEach((cell) => {
      minR = Math.min(minR, cell.r)
      maxR = Math.max(maxR, cell.r)
      minC = Math.min(minC, cell.c)
      maxC = Math.max(maxC, cell.c)
    })
    const color = entry.color === undefined || entry.color === null ? ACCENT : strongColor(entry.color)
    let inset = 5
    if (entry.inset !== undefined && entry.inset !== null) {
      if (typeof entry.inset !== 'number' || !Number.isFinite(entry.inset) || entry.inset < 0 || entry.inset > 24) {
        throw new Error('frame.inset: expected 0..24')
      }
      inset = entry.inset
    }
    return { minR, maxR, minC, maxC, color, inset }
  })
}
function parseClueValue(raw) {
  if (raw === undefined || raw === null || raw === '' || raw === 0 || raw === '0') return null
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new Error('clue must be an integer 1..99, got ' + JSON.stringify(raw))
  return n
}
function parseClues(raw) {
  if (raw === undefined || raw === null) return null
  if (!isObj(raw)) throw new Error('clues: expected an object')
  const sides = {}
  const second = {}
  let any = false
  SIDES.forEach((side) => {
    const value = raw[side]
    second[side] = new Map()
    if (value === undefined || value === null) {
      sides[side] = new Array(9).fill(null)
      return
    }
    if (!Array.isArray(value) || value.length !== 9) throw new Error('clues.' + side + ': expected 9 values')
    sides[side] = value.map((item) => {
      const clue = parseClueValue(item)
      if (clue !== null) any = true
      return clue
    })
  })
  if (raw.second !== undefined && raw.second !== null) {
    if (!isObj(raw.second)) throw new Error('clues.second: expected an object')
    Object.keys(raw.second).forEach((side) => {
      if (SIDES.indexOf(side) === -1) throw new Error('clues.second: unknown side "' + side + '"')
      const source = raw.second[side]
      if (source === undefined || source === null) return
      if (Array.isArray(source)) {
        if (source.length !== 9) throw new Error('clues.second.' + side + ': expected 9 entries')
        source.forEach((item, index) => {
          const clue = parseClueValue(item)
          if (clue !== null) {
            second[side].set(index + 1, clue)
            any = true
          }
        })
        return
      }
      if (!isObj(source)) throw new Error('clues.second.' + side + ': expected object or array')
      Object.keys(source).forEach((key) => {
        if (!/^[1-9]$/.test(key)) throw new Error('clues.second.' + side + ': bad index "' + key + '"')
        const clue = parseClueValue(source[key])
        if (clue !== null) {
          second[side].set(Number(key), clue)
          any = true
        }
      })
    })
  }
  const hot = new Set()
  if (raw.hot !== undefined && raw.hot !== null) {
    let tokens
    if (typeof raw.hot === 'string') tokens = raw.hot.trim().split(/[\s,]+/).filter(Boolean)
    else if (Array.isArray(raw.hot)) tokens = raw.hot
    else throw new Error('clues.hot: expected array of names like "left8"')
    tokens.forEach((token) => {
      const m = /^(top|right|bottom|left)([1-9])$/.exec(String(token))
      if (m === null) throw new Error('clues.hot: bad name "' + String(token) + '"')
      hot.add(m[1] + ':' + m[2])
    })
  }
  if (!any) return null
  return { sides, second, hot }
}
function parseLegend(raw) {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) throw new Error('legend: expected an array')
  return raw.map((entry) => {
    if (!isObj(entry)) throw new Error('legend item must be an object')
    if (typeof entry.label !== 'string' || entry.label.trim() === '') throw new Error('legend.label: expected non-empty string')
    const kinds = ['color', 'line', 'outline'].filter((k) => entry[k] !== undefined && entry[k] !== null)
    if (kinds.length !== 1) throw new Error('legend item: give exactly one of color/line/outline')
    const kind = kinds[0]
    const color = kind === 'color' ? softColor(entry.color) : strongColor(entry[kind])
    return { kind: kind === 'color' ? 'fill' : kind, color, label: entry.label }
  })
}
function parseNotes(raw) {
  if (raw === undefined || raw === null) return []
  if (typeof raw === 'string') return raw.trim() === '' ? [] : [raw]
  if (!Array.isArray(raw)) throw new Error('notes: expected string or array')
  return raw.map((item) => {
    if (typeof item !== 'string') throw new Error('note must be a string')
    return item
  }).filter((item) => item.trim() !== '')
}

/** Stable 32-bit FNV-1a fingerprint as 8 lowercase hex chars (mirrors the spec). */
export function shortHash(text) {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return ('00000000' + hash.toString(16)).slice(-8)
}

/* ---------------------------------------------------------------- geometry */

export function geometryFor(hasClues) {
  if (hasClues) {
    return {
      hasClues: true,
      x0: 84,
      y0: 78,
      width: 740,
      height: 730,
      topMain: 50,
      topSecond: 23,
      bottomMain: 78 + GRID + 24,
      bottomSecond: 78 + GRID + 59,
      leftMain: 54,
      leftSecond: 20,
      rightMain: 84 + GRID + 26,
      rightSecond: 84 + GRID + 58,
    }
  }
  return { hasClues: false, x0: 10, y0: 10, width: GRID + 20, height: GRID + 20 }
}
const cellCX = (geo, c) => geo.x0 + (c + 0.5) * CELL
const cellCY = (geo, r) => geo.y0 + (r + 0.5) * CELL

/* --------------------------------------------------------- expected model */

/** Build the detector's own expected model from the raw fence JSON. */
export function expectedFromRaw(raw) {
  if (!isObj(raw)) throw new Error('root must be a JSON object')

  const id = raw.id !== undefined && raw.id !== null ? String(raw.id).trim() : DEFAULT_ID
  const statusRaw = raw.status !== undefined && raw.status !== null ? String(raw.status).trim() : ''
  if (statusRaw.length > 80) throw new Error('status too long')
  const title = raw.title !== undefined && raw.title !== null ? String(raw.title) : ''
  const subtitle = raw.subtitle !== undefined && raw.subtitle !== null ? String(raw.subtitle) : ''
  const alt = raw.alt !== undefined && raw.alt !== null ? String(raw.alt) : ''
  const width = raw.width !== undefined && raw.width !== null ? Number(raw.width) : DEFAULT_WIDTH
  if (!Number.isFinite(width)) throw new Error('width must be a number')

  let palette = {}
  if (raw.palette !== undefined && raw.palette !== null) {
    if (!isObj(raw.palette)) throw new Error('palette: expected object')
    Object.keys(raw.palette).forEach((label) => {
      palette[label] = softColor(raw.palette[label])
    })
  }

  // fills
  const fills = new Array(81).fill(null)
  if (raw.fills !== undefined && raw.fills !== null) {
    const rows = String(raw.fills).trim().split('/')
    if (rows.length !== 9) throw new Error('fills: expected 9 rows')
    rows.forEach((row, r) => {
      if (row.length !== 9) throw new Error('fills: row ' + String(r + 1) + ' must have 9 cells')
      for (let c = 0; c < 9; c += 1) {
        const ch = row[c]
        if (ch === '.') continue
        let color
        if (hasOwn(palette, ch)) color = palette[ch]
        else if (hasOwn(REGION_SOFT, ch)) color = REGION_SOFT[ch]
        else if (hasOwn(SHORT_SOFT, ch)) color = SOFT[SHORT_SOFT[ch]]
        else if (hasOwn(SOFT, ch)) color = SOFT[ch]
        else throw new Error('fills: unknown fill label "' + ch + '"')
        fills[r * 9 + c] = color
      }
    })
  }

  // values / new
  const existing = parseDigitMap(raw.values)
  const fresh = parseDigitMap(raw.new)
  const values = new Map()
  existing.forEach((digit, key) => values.set(key, { digit, isNew: false }))
  fresh.forEach((digit, key) => values.set(key, { digit, isNew: true }))

  // candidates
  const candidates = parseCandidates(raw.candidates)

  // borders
  const borders = new Map()
  parseBorders(raw.borders, borders)
  parseRegions(raw.regions, borders)
  let borderColor = DEFAULT_BORDER
  if (raw.borderColor !== undefined && raw.borderColor !== null) borderColor = strongColor(raw.borderColor)

  const frames = parseFrames(raw.frames)
  const clues = parseClues(raw.clues)
  const legend = parseLegend(raw.legend)
  const notes = parseNotes(raw.notes)

  const hasClues = clues !== null
  const geo = geometryFor(hasClues)
  const filled = values.size
  const newCount = fresh.size
  const candidateCells = candidates.size
  const borderCount = borders.size
  const frameCount = frames.length
  const resolvedStatus = statusRaw !== '' ? statusRaw : (filled === 0 ? '空盘' : filled === 81 ? '已完成' : '进行中')
  const summary = resolvedStatus + ' · ' + String(filled) + '/81 格'
    + (newCount > 0 ? '（新填 ' + String(newCount) + '）' : '')
    + ' · 候选 ' + String(candidateCells) + ' 格'
    + ' · 边界 ' + String(borderCount) + ' 条'
    + (frameCount > 0 ? ' · 标注框 ' + String(frameCount) : '')

  // State fingerprint: a mirror of the spec's canonical serialisation.
  const sortedEntries = (map) => [...map.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  const stateInput = JSON.stringify({
    id,
    values: sortedEntries(values).map(([key, entry]) => [key, entry.digit, entry.isNew]),
    candidates: sortedEntries(candidates),
    fills,
    borders: [...borders.keys()].sort(),
    borderColor,
    frames: frames
      .map((f) => [f.minR, f.maxR, f.minC, f.maxC, f.color, f.inset])
      .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)),
    clues: clues === null ? null : {
      sides: { top: clues.sides.top, right: clues.sides.right, bottom: clues.sides.bottom, left: clues.sides.left },
      second: Object.fromEntries(SIDES.map((side) => [
        side,
        [...clues.second[side].entries()].sort((a, b) => a[0] - b[0]).map(([key, value]) => [key, value]),
      ])),
      hot: [...clues.hot].sort(),
    },
  })
  const stateId = shortHash(stateInput)
  const tag = '@' + id + '#' + stateId

  return {
    id, status: resolvedStatus, summary, stateId, tag,
    title, subtitle, alt, width,
    hasClues, geo,
    fills, values, candidates, borders, borderColor,
    frames, clues, legend, notes,
  }
}

/* ---------------------------------------------------- border line geometry */

/**
 * Expected border SEGMENTS for every edge in the spec, computed here from the
 * cell pair (not from the renderer).
 *   - side-by-side cells (same row, adjacent cols) -> VERTICAL line at the
 *     column boundary spanning that row;
 *   - stacked cells (same col, adjacent rows) -> HORIZONTAL line at the row
 *     boundary spanning that column.
 */
export function expectedBorderGeometry(expected) {
  const geo = expected.geo
  const map = new Map()
  for (const [key, edge] of expected.borders) {
    let x1
    let y1
    let x2
    let y2
    let orientation
    if (edge.r1 === edge.r2) {
      const boundary = Math.max(edge.c1, edge.c2)
      const x = geo.x0 + boundary * CELL
      x1 = x
      y1 = geo.y0 + edge.r1 * CELL
      x2 = x
      y2 = geo.y0 + (edge.r1 + 1) * CELL
      orientation = 'V'
    } else {
      const boundary = Math.max(edge.r1, edge.r2)
      const y = geo.y0 + boundary * CELL
      x1 = geo.x0 + edge.c1 * CELL
      y1 = y
      x2 = geo.x0 + (edge.c1 + 1) * CELL
      y2 = y
      orientation = 'H'
    }
    map.set(key, { key, r1: edge.r1, c1: edge.c1, r2: edge.r2, c2: edge.c2, x1, y1, x2, y2, orientation })
  }
  return map
}

function gridLinesFor(geo) {
  const out = []
  for (let i = 0; i <= 9; i += 1) {
    out.push({ x1: geo.x0 + i * CELL, y1: geo.y0, x2: geo.x0 + i * CELL, y2: geo.y0 + GRID })
    out.push({ x1: geo.x0, y1: geo.y0 + i * CELL, x2: geo.x0 + GRID, y2: geo.y0 + i * CELL })
  }
  return out
}

/**
 * Check a list of rendered `<line>` measurements against expected borders.
 * The edge of each actual border line is DERIVED from the line's own geometry
 * (vertical -> same-row pair, horizontal -> same-column pair); the derived set
 * must equal the expected set exactly. A 90°-rotated rendering therefore
 * yields different derived edges and fails.
 */
export function checkBorderLines({ expected, lines, geo, expectWidth = BORDER_WIDTH }) {
  const g = geo || expected.geo
  const errors = []
  const borderRgb = colorToRgb(expected.borderColor)
  const expectedGeom = expectedBorderGeometry({ ...expected, geo: g })
  const actual = []
  const wrongStyle = []
  for (const line of lines || []) {
    if (!line || !Number.isFinite(line.x1) || !Number.isFinite(line.y1) || !Number.isFinite(line.x2) || !Number.isFinite(line.y2)) {
      errors.push('border line has non-numeric endpoints: ' + JSON.stringify(line))
      continue
    }
    const stroke = colorToRgb(line.stroke)
    const sw = Number(line.strokeWidth)
    if (stroke === borderRgb) {
      if (Math.abs(sw - expectWidth) <= 0.15) actual.push(line)
      else wrongStyle.push(line)
    }
  }
  wrongStyle.forEach((line) => {
    errors.push('line in borderColor ' + expected.borderColor + ' has stroke-width ' + String(line.strokeWidth) + ' (expected ~' + String(expectWidth) + ') at (' + r3(line.x1) + ',' + r3(line.y1) + ')→(' + r3(line.x2) + ',' + r3(line.y2) + ')')
  })

  const derived = new Map()
  let vertical = 0
  let horizontal = 0
  const describeLine = (l) => '(' + r3(l.x1) + ',' + r3(l.y1) + ')→(' + r3(l.x2) + ',' + r3(l.y2) + ')'

  for (const line of actual) {
    const x1 = line.x1
    const y1 = line.y1
    const x2 = line.x2
    const y2 = line.y2
    const isV = Math.abs(x1 - x2) <= 0.01
    const isH = Math.abs(y1 - y2) <= 0.01
    const base = 'border line ' + describeLine(line) + ': '
    if (isV && isH) {
      errors.push(base + 'zero-length')
      continue
    }
    if (!isV && !isH) {
      errors.push(base + 'not axis-aligned (rotated / diagonal)')
      continue
    }
    let res
    if (isV) {
      if (Math.abs((x1 - g.x0) / CELL - Math.round((x1 - g.x0) / CELL)) > 0.01) {
        errors.push(base + 'x=' + r3(x1) + ' is not on a column boundary (grid x0=' + String(g.x0) + ', cell=' + String(CELL) + ')')
        continue
      }
      const yLow = Math.min(y1, y2)
      const yHigh = Math.max(y1, y2)
      if (Math.abs((yLow - g.y0) / CELL - Math.round((yLow - g.y0) / CELL)) > 0.01 || Math.abs((yHigh - g.y0) / CELL - Math.round((yHigh - g.y0) / CELL)) > 0.01) {
        errors.push(base + 'endpoints are not on row boundaries')
        continue
      }
      if (yLow < g.y0 - 0.01 || yHigh > g.y0 + GRID + 0.01 || x1 < g.x0 - 0.01 || x1 > g.x0 + GRID + 0.01) {
        errors.push(base + 'outside the grid')
        continue
      }
      if (Math.abs((yHigh - yLow) - CELL) > 0.01) {
        errors.push(base + 'vertical border spans ' + r3(yHigh - yLow) + 'px, expected exactly one cell (' + String(CELL) + 'px)')
        continue
      }
      const k = Math.round((x1 - g.x0) / CELL)
      const row = Math.round((yLow - g.y0) / CELL)
      if (k < 1 || k > 8) {
        errors.push(base + 'vertical border sits on the outer grid edge (x boundary ' + String(k) + '), not between two cells')
        continue
      }
      if (row < 0 || row > 8) {
        errors.push(base + 'row index ' + String(row) + ' out of range')
        continue
      }
      const a = { r: row, c: k - 1 }
      const b = { r: row, c: k }
      res = { key: String(a.r * 9 + a.c < b.r * 9 + b.c ? a.r * 9 + a.c : b.r * 9 + b.c) + '|' + String(a.r * 9 + a.c < b.r * 9 + b.c ? b.r * 9 + b.c : a.r * 9 + a.c), orientation: 'V', cells: [a, b], boundary: k, row, col: null, x1: x1, y1: yLow, x2: x1, y2: yHigh }
      vertical += 1
    } else {
      if (Math.abs((y1 - g.y0) / CELL - Math.round((y1 - g.y0) / CELL)) > 0.01) {
        errors.push(base + 'y=' + r3(y1) + ' is not on a row boundary (grid y0=' + String(g.y0) + ', cell=' + String(CELL) + ')')
        continue
      }
      const xLow = Math.min(x1, x2)
      const xHigh = Math.max(x1, x2)
      if (Math.abs((xLow - g.x0) / CELL - Math.round((xLow - g.x0) / CELL)) > 0.01 || Math.abs((xHigh - g.x0) / CELL - Math.round((xHigh - g.x0) / CELL)) > 0.01) {
        errors.push(base + 'endpoints are not on column boundaries')
        continue
      }
      if (xLow < g.x0 - 0.01 || xHigh > g.x0 + GRID + 0.01 || y1 < g.y0 - 0.01 || y1 > g.y0 + GRID + 0.01) {
        errors.push(base + 'outside the grid')
        continue
      }
      if (Math.abs((xHigh - xLow) - CELL) > 0.01) {
        errors.push(base + 'horizontal border spans ' + r3(xHigh - xLow) + 'px, expected exactly one cell (' + String(CELL) + 'px)')
        continue
      }
      const k = Math.round((y1 - g.y0) / CELL)
      const col = Math.round((xLow - g.x0) / CELL)
      if (k < 1 || k > 8) {
        errors.push(base + 'horizontal border sits on the outer grid edge (y boundary ' + String(k) + '), not between two cells')
        continue
      }
      if (col < 0 || col > 8) {
        errors.push(base + 'column index ' + String(col) + ' out of range')
        continue
      }
      const a = { r: k - 1, c: col }
      const b = { r: k, c: col }
      res = { key: String(a.r * 9 + a.c < b.r * 9 + b.c ? a.r * 9 + a.c : b.r * 9 + b.c) + '|' + String(a.r * 9 + a.c < b.r * 9 + b.c ? b.r * 9 + b.c : a.r * 9 + a.c), orientation: 'H', cells: [a, b], boundary: k, row: null, col: col, x1: xLow, y1: y1, x2: xHigh, y2: y1 }
      horizontal += 1
    }
    if (derived.has(res.key)) {
      errors.push(base + 'duplicate border for edge ' + edgeName(res.key, expected) + ' (already drawn at ' + describeLine(derived.get(res.key)) + ')')
      continue
    }
    derived.set(res.key, { ...res, line })
  }

  const expV = [...expectedGeom.values()].filter((e) => e.orientation === 'V').length
  const expH = [...expectedGeom.values()].filter((e) => e.orientation === 'H').length
  if (actual.length !== expectedGeom.size) {
    errors.push('expected ' + String(expectedGeom.size) + ' border lines, found ' + String(actual.length)
      + ' (expected ' + String(expV) + ' vertical + ' + String(expH) + ' horizontal; found ' + String(vertical) + ' vertical + ' + String(horizontal) + ' horizontal)')
  }
  for (const [key, exp] of expectedGeom) {
    const got = derived.get(key)
    if (!got) {
      errors.push('missing ' + (exp.orientation === 'V' ? 'vertical' : 'horizontal') + ' border for ' + edgeName(key, expected)
        + ' (expected line (' + r3(exp.x1) + ',' + r3(exp.y1) + ')→(' + r3(exp.x2) + ',' + r3(exp.y2) + '))')
      continue
    }
    // endpoints must match the expected segment (unordered)
    const a0 = got.x1 === exp.x1 && got.y1 === exp.y1 && got.x2 === exp.x2 && got.y2 === exp.y2
    const a1 = got.x1 === exp.x2 && got.y1 === exp.y2 && got.x2 === exp.x1 && got.y2 === exp.y1
    const ordered = (got.orientation === 'V')
      ? (got.x1 === exp.x1 && got.y1 === exp.y1 && got.x2 === exp.x1 && got.y2 === exp.y2)
      : (got.y1 === exp.y1 && got.x1 === exp.x1 && got.y2 === exp.y1 && got.x2 === exp.x2)
    if (!near(got.x1, exp.x1, 0.01) || !near(got.y1, exp.y1, 0.01) || !near(got.x2, exp.x2, 0.01) || !near(got.y2, exp.y2, 0.01)) {
      if (!a0 && !a1 && !ordered) {
        errors.push('border for ' + edgeName(key, expected) + ' has wrong endpoints: found (' + r3(got.x1) + ',' + r3(got.y1) + ')→(' + r3(got.x2) + ',' + r3(got.y2) + '), expected (' + r3(exp.x1) + ',' + r3(exp.y1) + ')→(' + r3(exp.x2) + ',' + r3(exp.y2) + ')')
      }
    }
  }
  for (const [key, got] of derived) {
    if (!expectedGeom.has(key)) {
      const pair = key.split('|').map(Number)
      const a = pair[0]
      const b = pair[1]
      errors.push('unexpected ' + (got.orientation === 'V' ? 'vertical' : 'horizontal') + ' border line (' + r3(got.x1) + ',' + r3(got.y1) + ')→(' + r3(got.x2) + ',' + r3(got.y2) + ') maps to edge '
        + cellName(Math.floor(a / 9), a % 9) + '|' + cellName(Math.floor(b / 9), b % 9) + ', which is not in the spec')
    }
  }
  // orientation totals (fail even if the set happened to match? set match implies same orientation)
  if (vertical !== expV || horizontal !== expH) {
    if (errors.length === 0) {
      errors.push('orientation counts differ: expected ' + String(expV) + ' vertical + ' + String(expH) + ' horizontal, found ' + String(vertical) + ' vertical + ' + String(horizontal) + ' horizontal')
    }
  }
  return {
    errors,
    stats: { expectedCount: expectedGeom.size, actualCount: actual.length, expectedVertical: expV, expectedHorizontal: expH, vertical, horizontal },
  }
}

function edgeName(key, expected) {
  const pair = key.split('|').map(Number)
  const a = pair[0]
  const b = pair[1]
  const cells = cellName(Math.floor(a / 9), a % 9) + '|' + cellName(Math.floor(b / 9), b % 9)
  const edge = expected.borders.get(key)
  if (!edge) return cells
  return cells + ' (' + (edge.r1 === edge.r2 ? 'side-by-side → vertical' : 'stacked → horizontal') + ')'
}

/* ------------------------------------------------------- expected glyphs */

export function expectedTexts(expected) {
  const geo = expected.geo
  const out = []

  for (const [key, entry] of expected.values) {
    const m = /^r([1-9])c([1-9])$/.exec(key)
    const r = Number(m[1]) - 1
    const c = Number(m[2]) - 1
    const isNew = entry.isNew
    out.push({
      kind: 'value',
      key,
      label: 'value ' + key + '=' + String(entry.digit) + ' (' + (isNew ? 'new' : 'existing') + ')',
      text: String(entry.digit),
      x: cellCX(geo, c),
      y: cellCY(geo, r),
      fontSize: isNew ? 38 : 37,
      fontWeight: isNew ? 800 : 700,
      fill: isNew ? ACCENT : DIGIT_FILL,
      anchor: 'middle',
      baseline: 'central',
      stroke: isNew ? '#ffffff' : null,
      strokeWidth: isNew ? 4 : 0,
    })
  }

  const framed = new Set()
  expected.frames.forEach((frame) => {
    for (let r = frame.minR; r <= frame.maxR; r += 1) {
      for (let c = frame.minC; c <= frame.maxC; c += 1) framed.add(r * 9 + c)
    }
  })
  for (const [key, digits] of expected.candidates) {
    if (expected.values.has(key)) continue
    const m = /^r([1-9])c([1-9])$/.exec(key)
    const r = Number(m[1]) - 1
    const c = Number(m[2]) - 1
    const tight = framed.has(r * 9 + c)
    const inset = tight ? 9 : 0
    const box = CELL - 2 * inset
    const left = geo.x0 + c * CELL + inset
    const top = geo.y0 + r * CELL + inset
    digits.forEach((digit) => {
      const slotRow = Math.floor((digit - 1) / 3)
      const slotCol = (digit - 1) % 3
      out.push({
        kind: 'candidate',
        key,
        label: 'candidate ' + key + ' digit ' + String(digit) + (tight ? ' (framed, tight 3×3)' : ' (plain 3×3)'),
        text: String(digit),
        x: left + (slotCol + 0.5) * (box / 3),
        y: top + (slotRow + 0.5) * (box / 3),
        fontSize: tight ? 13.5 : 16,
        fontWeight: 700,
        fill: CANDIDATE_FILL,
        anchor: 'middle',
        baseline: 'central',
        stroke: null,
        strokeWidth: 0,
      })
    })
  }

  if (expected.clues !== null) {
    const { sides, second, hot } = expected.clues
    SIDES.forEach((side) => {
      for (let i = 0; i < 9; i += 1) {
        const value = sides[side][i]
        if (value === null) continue
        const isHot = hot.has(side + ':' + String(i + 1))
        let x
        let y
        if (side === 'top') { x = cellCX(geo, i); y = geo.topMain }
        else if (side === 'bottom') { x = cellCX(geo, i); y = geo.bottomMain }
        else if (side === 'left') { x = geo.leftMain; y = cellCY(geo, i) }
        else { x = geo.rightMain; y = cellCY(geo, i) }
        out.push({
          kind: 'clue',
          key: side + ':' + String(i + 1),
          label: 'main clue ' + side + String(i + 1) + '="' + String(value) + '"' + (isHot ? ' (hot)' : ' (cold)'),
          text: String(value),
          x,
          y,
          fontSize: isHot ? 23 : 20,
          fontWeight: isHot ? 800 : 600,
          fill: isHot ? CLUE_HOT_FILL : CLUE_FILL,
          anchor: 'middle',
          baseline: 'central',
          stroke: null,
          strokeWidth: 0,
        })
      }
      const indexes = [...second[side].keys()].sort((a, b) => a - b)
      indexes.forEach((index) => {
        const value = second[side].get(index)
        const i = index - 1
        let x
        let y
        if (side === 'top') { x = cellCX(geo, i); y = geo.topSecond }
        else if (side === 'bottom') { x = cellCX(geo, i); y = geo.bottomSecond }
        else if (side === 'left') { x = geo.leftSecond; y = cellCY(geo, i) }
        else { x = geo.rightSecond; y = cellCY(geo, i) }
        out.push({
          kind: 'second-clue',
          key: side + ':' + String(index),
          label: 'second clue ' + side + String(index) + '="' + String(value) + '"',
          text: String(value),
          x,
          y,
          fontSize: 19,
          fontWeight: 600,
          fill: SECOND_CLUE_FILL,
          anchor: 'middle',
          baseline: 'central',
          stroke: null,
          strokeWidth: 0,
        })
      })
    })
  }
  return out
}

/* --------------------------------------------------------------- checkers */

const POS_TOL = 1.0
const BBOX_DX_TOL = 1.6
const BBOX_DY_TOL = 4.0

function makeResult(id, title, errors, detail) {
  return { id, title, ok: errors.length === 0, errors, detail: detail || '' }
}

function checkLayout({ expected, snapshot, screenshot }) {
  const errors = []
  const notes = []
  const geo = expected.geo
  const chat = snapshot.chat
  const figure = snapshot.figure
  const svg = snapshot.svg
  const viewport = snapshot.viewport || { width: 0, height: 0 }

  if (!chat) {
    errors.push('no .chat container found')
  } else {
    if (Math.abs(chat.clientWidth - expected.__requestedWidth) > 1) {
      errors.push('container clientWidth ' + String(chat.clientWidth) + ' ≠ requested width ' + String(expected.__requestedWidth))
    }
    if (chat.scrollWidth > chat.clientWidth + 1) {
      errors.push('container overflows horizontally: scrollWidth ' + String(chat.scrollWidth) + ' > clientWidth ' + String(chat.clientWidth))
    }
    notes.push('chat ' + String(chat.clientWidth) + 'px')
  }

  if (!figure) {
    errors.push('no <figure> card rendered')
  } else {
    const chatRect = chat ? chat.rect : { left: 0, right: viewport.width }
    const pad = 16
    const expectedFigureWidth = Math.min(expected.width, Math.max(0, chat.clientWidth - 2 * pad))
    if (Math.abs(figure.rect.width - expectedFigureWidth) > 1.5) {
      errors.push('card width ' + r3(figure.rect.width) + 'px ≠ expected ' + r3(expectedFigureWidth) + 'px (min(card width ' + String(expected.width) + ', chat content ' + String(chat.clientWidth - 2 * pad) + '))')
    }
    if (figure.rect.left < chatRect.left + pad - 1.5 || figure.rect.right > chatRect.right - pad + 1.5) {
      errors.push('card [' + r3(figure.rect.left) + ',' + r3(figure.rect.right) + '] escapes chat content box [' + r3(chatRect.left + pad) + ',' + r3(chatRect.right - pad) + ']')
    }
    if (figure.scrollWidth > figure.clientWidth + 1) {
      errors.push('card overflows horizontally: scrollWidth ' + String(figure.scrollWidth) + ' > clientWidth ' + String(figure.clientWidth))
    }
    if (chat && figure.scrollWidth > chat.clientWidth + 1) {
      errors.push('card scrollWidth ' + String(figure.scrollWidth) + ' > container clientWidth ' + String(chat.clientWidth))
    }
    const overflowing = []
    for (const d of figure.descendants || []) {
      if (!(d.rect.width > 0) || !(d.rect.height > 0)) continue
      if (d.rect.left < figure.rect.left - 1.5 || d.rect.right > figure.rect.right + 1.5) {
        overflowing.push('<'+d.tag+(d.cls ? '.'+d.cls : '')+'> [' + r3(d.rect.left) + ',' + r3(d.rect.right) + ']')
      }
    }
    if (overflowing.length > 0) {
      errors.push(String(overflowing.length) + ' descendant(s) overflow the card horizontally: ' + overflowing.slice(0, 6).join('; ') + (overflowing.length > 6 ? ' …' : ''))
    }
    const text = String(figure.text || '')
    const expectedStrings = []
    if (expected.title) expectedStrings.push(['title', expected.title])
    if (expected.subtitle) expectedStrings.push(['subtitle', expected.subtitle])
    expected.legend.forEach((item, i) => expectedStrings.push(['legend[' + String(i) + ']', item.label]))
    expected.notes.forEach((note, i) => expectedStrings.push(['notes[' + String(i) + ']', note]))
    for (const [where, str] of expectedStrings) {
      if (!text.includes(str)) errors.push('card text is missing ' + where + ' "' + str + '"')
    }
    notes.push('figure ' + r3(figure.rect.width) + '×' + r3(figure.rect.height) + 'px, ' + String((figure.descendants || []).length) + ' descendants')
    if (figure.rect.left < 0 || figure.rect.right > viewport.width + 1) {
      errors.push('card horizontally outside viewport [' + String(figure.rect.left) + ',' + String(figure.rect.right) + '] vs width ' + String(viewport.width))
    }
  }

  // page overflow
  const page = snapshot.page || {}
  if (Number.isFinite(page.scrollWidth) && page.scrollWidth > viewport.width + 1) {
    errors.push('page scrollWidth ' + String(page.scrollWidth) + ' > viewport width ' + String(viewport.width))
  }
  if (Number.isFinite(page.bodyScrollWidth) && page.bodyScrollWidth > viewport.width + 1) {
    errors.push('body scrollWidth ' + String(page.bodyScrollWidth) + ' > viewport width ' + String(viewport.width))
  }

  if (!svg) {
    errors.push('no <svg> board rendered')
  } else {
    if (svg.count !== 1) errors.push('expected 1 <svg>, found ' + String(svg.count))
    const expW = geo.width
    const expH = geo.height
    const vb = svg.viewBox
    if (!vb || vb.x !== 0 || vb.y !== 0 || Math.abs(vb.width - expW) > 0.01 || Math.abs(vb.height - expH) > 0.01) {
      errors.push('svg viewBox ' + JSON.stringify(vb) + ' ≠ expected 0 0 ' + String(expW) + ' ' + String(expH))
    }
    if (!(svg.rect.width > 0) || !(svg.rect.height > 0)) {
      errors.push('svg has non-positive rendered size ' + JSON.stringify(svg.rect))
    } else {
      const ar = svg.rect.width / svg.rect.height
      const expAr = expW / expH
      if (Math.abs(ar - expAr) / expAr > 0.01) {
        errors.push('svg aspect ratio ' + r3(ar) + ' ≠ viewBox ratio ' + r3(expAr))
      }
      notes.push('svg ' + r3(svg.rect.width) + '×' + r3(svg.rect.height) + 'px, viewBox ' + String(expW) + '×' + String(expH))
    }
    if (figure && (svg.rect.left < figure.rect.left - 1.5 || svg.rect.right > figure.rect.right + 1.5)) {
      errors.push('svg escapes the card horizontally')
    }
    // every <text> getBBox must stay inside the viewBox
    const bad = []
    for (const t of snapshot.texts || []) {
      if (!t.bbox) {
        bad.push('text "' + t.content + '" has no bbox')
        continue
      }
      if (t.bbox.x < -1 || t.bbox.y < -1 || t.bbox.x + t.bbox.width > expW + 1 || t.bbox.y + t.bbox.height > expH + 1) {
        bad.push('text "' + t.content + '" bbox [' + r3(t.bbox.x) + ',' + r3(t.bbox.y) + ',' + r3(t.bbox.x + t.bbox.width) + ',' + r3(t.bbox.y + t.bbox.height) + '] escapes viewBox 0 0 ' + String(expW) + ' ' + String(expH))
      }
    }
    if (bad.length > 0) errors.push(...bad.slice(0, 8), ...(bad.length > 8 ? ['… ' + String(bad.length - 8) + ' more text bbox overflows'] : []))
  }

  if (!screenshot) {
    errors.push('screenshot missing')
  } else {
    if (!screenshot.validPng) errors.push('screenshot is not a valid PNG')
    if (!(screenshot.bytes >= 2000)) errors.push('screenshot suspiciously small (' + String(screenshot.bytes) + ' bytes)')
    if (!(screenshot.pngWidth >= 100) || !(screenshot.pngHeight >= 100)) errors.push('screenshot dimensions ' + String(screenshot.pngWidth) + '×' + String(screenshot.pngHeight))
  }

  return makeResult('layout', 'layout', errors, notes.join('; '))
}

function checkFills(expected, snapshot) {
  const errors = []
  const geo = expected.geo
  const rects = snapshot.rects || []
  const fillRects = rects.filter((r) => colorToRgb(r.fill) !== 'none')
  if (fillRects.length !== 81) errors.push('expected 81 cell fill rects, found ' + String(fillRects.length))
  const used = new Set()
  let colored = 0
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const ex = geo.x0 + c * CELL
      const ey = geo.y0 + r * CELL
      const expectedColor = colorToRgb(expected.fills[r * 9 + c] === null ? '#ffffff' : expected.fills[r * 9 + c])
      if (expected.fills[r * 9 + c] !== null) colored += 1
      let best = -1
      for (let i = 0; i < fillRects.length; i += 1) {
        if (used.has(i)) continue
        const a = fillRects[i]
        if (near(a.x, ex, 0.01) && near(a.y, ey, 0.01) && near(a.width, CELL, 0.01) && near(a.height, CELL, 0.01)) {
          best = i
          break
        }
      }
      if (best === -1) {
        const nearby = fillRects.find((a) => near(a.x, ex, 0.01) && near(a.y, ey, 0.01))
        errors.push('cell ' + cellName(r, c) + ': no ' + CELL + '×' + CELL + ' fill rect at (' + String(ex) + ',' + String(ey) + ')' + (nearby ? ' (found rect ' + r3(nearby.width) + '×' + r3(nearby.height) + ' at same origin)' : ''))
        continue
      }
      used.add(best)
      const a = fillRects[best]
      if (colorToRgb(a.fill) !== expectedColor) {
        errors.push('cell ' + cellName(r, c) + ' fill: expected ' + (expected.fills[r * 9 + c] === null ? '#ffffff (empty)' : expected.fills[r * 9 + c]) + ', got ' + a.fill)
      }
    }
  }
  for (let i = 0; i < fillRects.length; i += 1) {
    if (used.has(i)) continue
    const a = fillRects[i]
    errors.push('unexpected fill rect at (' + r3(a.x) + ',' + r3(a.y) + ') size ' + r3(a.width) + '×' + r3(a.height) + ' fill ' + a.fill)
  }
  return makeResult('fills', 'fills', errors, '81 cells, ' + String(colored) + ' coloured + ' + String(81 - colored) + ' white')
}

function checkGrid(expected, snapshot) {
  const errors = []
  const geo = expected.geo
  const lines = snapshot.lines || []
  const rects = snapshot.rects || []
  const gridRgb = colorToRgb(GRID_LINE)

  // 20 fine grid lines
  const gridLines = lines.filter((l) => colorToRgb(l.stroke) === gridRgb)
  const wrongWidth = gridLines.filter((l) => Math.abs(Number(l.strokeWidth) - 1) > 0.05)
  if (wrongWidth.length > 0) {
    errors.push(wrongWidth.length + ' fine-grid-coloured line(s) have stroke-width ≠ 1 (e.g. ' + String(wrongWidth[0].strokeWidth) + ')')
  }
  const actual = gridLines.filter((l) => Math.abs(Number(l.strokeWidth) - 1) <= 0.05)
  const actualKeys = new Map()
  for (const l of actual) {
    const isV = Math.abs(l.x1 - l.x2) <= 0.01
    const isH = Math.abs(l.y1 - l.y2) <= 0.01
    if (!isV && !isH) {
      errors.push('fine grid line is not axis-aligned: (' + r3(l.x1) + ',' + r3(l.y1) + ')→(' + r3(l.x2) + ',' + r3(l.y2) + ')')
      continue
    }
    let key
    if (isV) {
      key = 'V:' + r3(l.x1) + ':' + r3(Math.min(l.y1, l.y2)) + ':' + r3(Math.max(l.y1, l.y2))
    } else {
      key = 'H:' + r3(l.y1) + ':' + r3(Math.min(l.x1, l.x2)) + ':' + r3(Math.max(l.x1, l.x2))
    }
    actualKeys.set(key, (actualKeys.get(key) || 0) + 1)
  }
  const expectedKeys = new Map()
  for (const l of gridLinesFor(geo)) {
    const key = Math.abs(l.x1 - l.x2) <= 0.01
      ? 'V:' + r3(l.x1) + ':' + r3(Math.min(l.y1, l.y2)) + ':' + r3(Math.max(l.y1, l.y2))
      : 'H:' + r3(l.y1) + ':' + r3(Math.min(l.x1, l.x2)) + ':' + r3(Math.max(l.x1, l.x2))
    expectedKeys.set(key, (expectedKeys.get(key) || 0) + 1)
  }
  for (const [key, count] of expectedKeys) {
    const got = actualKeys.get(key) || 0
    if (got < count) errors.push('missing fine grid line ' + key)
  }
  for (const [key, count] of actualKeys) {
    const want = expectedKeys.get(key) || 0
    if (count > want) errors.push('extra/duplicate fine grid line ' + key + ' (found ' + String(count) + ', expected ' + String(want) + ')')
  }
  if (actual.length !== expectedKeys.size) {
    errors.push('expected ' + String(expectedKeys.size) + ' fine grid lines (10 vertical + 10 horizontal), found ' + String(actual.length))
  }

  // outline rect (3px #1f2836) and rect accounting (81 fills + frames + 1 outline)
  const outlineCands = rects.filter((r) => colorToRgb(r.fill) === 'none' && colorToRgb(r.stroke) === colorToRgb(OUTLINE_COLOR) && Math.abs(Number(r.strokeWidth) - OUTLINE_WIDTH) <= 0.05)
  if (outlineCands.length !== 1) {
    errors.push('expected exactly 1 outline rect (stroke ' + OUTLINE_COLOR + ', width 3), found ' + String(outlineCands.length))
  }
  if (outlineCands.length >= 1) {
    const o = outlineCands[0]
    if (!near(o.x, geo.x0, 0.01) || !near(o.y, geo.y0, 0.01) || !near(o.width, GRID, 0.01) || !near(o.height, GRID, 0.01)) {
      errors.push('outline rect at (' + r3(o.x) + ',' + r3(o.y) + ') size ' + r3(o.width) + '×' + r3(o.height) + ' ≠ expected (' + String(geo.x0) + ',' + String(geo.y0) + ') size ' + String(GRID) + '×' + String(GRID))
    }
  }
  const expectedRectCount = 81 + expected.frames.length + 1
  if (rects.length !== expectedRectCount) {
    errors.push('expected ' + String(expectedRectCount) + ' <rect> elements (81 fills + ' + String(expected.frames.length) + ' frames + 1 outline), found ' + String(rects.length))
  }
  return makeResult('grid', 'grid + outline', errors, String(actual.length) + ' fine grid lines (10V+10H), 1 outline ' + String(GRID) + '×' + String(GRID) + ', ' + String(rects.length) + ' rects total')
}

function checkBorders(expected, snapshot) {
  const { errors, stats } = checkBorderLines({ expected, lines: snapshot.lines || [] })
  return makeResult('borders', 'borders', errors, String(stats.actualCount) + ' lines = ' + String(stats.vertical) + ' vertical + ' + String(stats.horizontal) + ' horizontal (expected ' + String(stats.expectedCount) + ' = ' + String(stats.expectedVertical) + 'V + ' + String(stats.expectedHorizontal) + 'H)')
}

function expectedFrameRects(expected) {
  const geo = expected.geo
  return expected.frames.map((f) => ({
    x: geo.x0 + f.minC * CELL + f.inset,
    y: geo.y0 + f.minR * CELL + f.inset,
    width: (f.maxC - f.minC + 1) * CELL - 2 * f.inset,
    height: (f.maxR - f.minR + 1) * CELL - 2 * f.inset,
    stroke: colorToRgb(f.color),
    color: f.color,
    inset: f.inset,
  }))
}

function checkFrames(expected, snapshot) {
  const errors = []
  const geo = expected.geo
  const rects = snapshot.rects || []
  const exp = expectedFrameRects(expected)
  const outlineCands = rects.filter((r) => colorToRgb(r.fill) === 'none' && colorToRgb(r.stroke) === colorToRgb(OUTLINE_COLOR) && Math.abs(Number(r.strokeWidth) - OUTLINE_WIDTH) <= 0.05)
  const outlineRect = outlineCands.length >= 1 ? outlineCands[0] : null
  const frameRects = rects.filter((r) => colorToRgb(r.fill) === 'none' && r !== outlineRect)
  const used = new Set()
  exp.forEach((f, index) => {
    let best = -1
    for (let i = 0; i < frameRects.length; i += 1) {
      if (used.has(i)) continue
      const a = frameRects[i]
      if (near(a.x, f.x, 0.01) && near(a.y, f.y, 0.01) && near(a.width, f.width, 0.01) && near(a.height, f.height, 0.01) && colorToRgb(a.stroke) === f.stroke && Math.abs(Number(a.strokeWidth) - FRAME_WIDTH) <= 0.1) {
        best = i
        break
      }
    }
    if (best === -1) {
      const nearPos = frameRects.find((a, i) => !used.has(i) && near(a.x, f.x, 0.01) && near(a.y, f.y, 0.01))
      if (nearPos) {
        errors.push('frame[' + String(index) + '] at (' + r3(f.x) + ',' + r3(f.y) + ') size ' + r3(f.width) + '×' + r3(f.height) + ' stroke ' + f.color + '/' + String(FRAME_WIDTH) + ': found (stroke=' + nearPos.stroke + ', width=' + String(nearPos.strokeWidth) + ', size=' + r3(nearPos.width) + '×' + r3(nearPos.height) + ')')
      } else {
        errors.push('missing frame[' + String(index) + ']: expected rounded rect at (' + r3(f.x) + ',' + r3(f.y) + ') size ' + r3(f.width) + '×' + r3(f.height) + ' stroke ' + f.color)
      }
      return
    }
    used.add(best)
    if (f.x < geo.x0 - 0.01 || f.y < geo.y0 - 0.01 || f.x + f.width > geo.x0 + GRID + 0.01 || f.y + f.height > geo.y0 + GRID + 0.01) {
      errors.push('frame[' + String(index) + '] is not inside the grid')
    }
  })
  for (let i = 0; i < frameRects.length; i += 1) {
    if (used.has(i)) continue
    const a = frameRects[i]
    errors.push('unexpected stroke rect at (' + r3(a.x) + ',' + r3(a.y) + ') size ' + r3(a.width) + '×' + r3(a.height) + ' stroke ' + a.stroke + ' width ' + String(a.strokeWidth))
  }
  return makeResult('frames', 'frames', errors, String(exp.length) + ' frame rect(s) matched with inset geometry + stroke colors')
}

function matchTexts(expected, actual) {
  const exp = expectedTexts(expected)
  const problems = []
  const used = new Set()
  const missing = []
  const styleIssues = []
  let matched = 0

  for (let ei = 0; ei < exp.length; ei += 1) {
    const e = exp[ei]
    let best = -1
    let bestD = Infinity
    for (let ai = 0; ai < actual.length; ai += 1) {
      if (used.has(ai)) continue
      const a = actual[ai]
      if (a.content !== e.text) continue
      const dx = Math.abs(a.x - e.x)
      const dy = Math.abs(a.y - e.y)
      if (dx <= POS_TOL && dy <= POS_TOL) {
        const d = dx + dy
        if (d < bestD) {
          bestD = d
          best = ai
        }
      }
    }
    if (best === -1) {
      let nearIdx = -1
      let nearD = Infinity
      for (let ai = 0; ai < actual.length; ai += 1) {
        const a = actual[ai]
        if (a.content !== e.text) continue
        const d = Math.hypot((a.x ?? 1e9) - e.x, (a.y ?? 1e9) - e.y)
        if (d < nearD) {
          nearD = d
          nearIdx = ai
        }
      }
      missing.push({ e, nearest: nearIdx >= 0 && nearD <= 90 ? { a: actual[nearIdx], d: nearD } : null })
      continue
    }
    used.add(best)
    matched += 1
    const a = actual[best]
    const msgs = []
    if (a.fontSize === null || a.fontSize === undefined || Math.abs(a.fontSize - e.fontSize) > 0.25) msgs.push('font-size ' + String(a.fontSize) + ' ≠ ' + String(e.fontSize))
    if (String(a.fontWeight) !== String(e.fontWeight)) msgs.push('font-weight ' + String(a.fontWeight) + ' ≠ ' + String(e.fontWeight))
    if (colorToRgb(a.fill) !== colorToRgb(e.fill)) msgs.push('fill ' + String(a.fill) + ' ≠ ' + e.fill)
    if (a.textAnchor !== e.anchor) msgs.push('text-anchor ' + String(a.textAnchor) + ' ≠ ' + e.anchor)
    if (a.dominantBaseline !== e.baseline) msgs.push('dominant-baseline ' + String(a.dominantBaseline) + ' ≠ ' + e.baseline)
    if (e.stroke) {
      if (colorToRgb(a.stroke) !== colorToRgb(e.stroke) || Math.abs(Number(a.strokeWidth) - e.strokeWidth) > 0.1) {
        msgs.push('stroke ' + String(a.stroke) + '/' + String(a.strokeWidth) + ' ≠ ' + e.stroke + '/' + String(e.strokeWidth))
      }
    } else {
      const st = colorToRgb(a.stroke)
      if (st !== 'none' && !(st === 'rgb(0,0,0)' && Number(a.strokeWidth) === 0)) msgs.push('unexpected stroke ' + String(a.stroke) + '/' + String(a.strokeWidth))
    }
    if (!a.bbox || !(a.bbox.width > 0) || !(a.bbox.height > 0)) {
      msgs.push('empty text bbox')
    } else {
      const cx = a.bbox.x + a.bbox.width / 2
      const cy = a.bbox.y + a.bbox.height / 2
      if (Math.abs(cx - e.x) > BBOX_DX_TOL) msgs.push('glyph bbox center x ' + r3(cx) + ' ≠ anchor x ' + r3(e.x) + ' (Δ ' + r3(cx - e.x) + ')')
      if (Math.abs(cy - e.y) > BBOX_DY_TOL) msgs.push('glyph bbox center y ' + r3(cy) + ' ≠ anchor y ' + r3(e.y) + ' (Δ ' + r3(cy - e.y) + ')')
    }
    if (a.screen && (a.screen.width <= 0 || a.screen.height <= 0)) msgs.push('text has zero on-screen size')
    if (msgs.length > 0) styleIssues.push({ e, a, msgs })
  }
  const extras = []
  for (let ai = 0; ai < actual.length; ai += 1) if (!used.has(ai)) extras.push(actual[ai])
  return { exp, actual, missing, styleIssues, extras, matched }
}

function checkGlyphs(expected, snapshot) {
  const errors = []
  const actual = snapshot.texts || []
  const { exp, missing, styleIssues, extras, matched } = matchTexts(expected, actual)

  const countBy = (kind) => exp.filter((e) => e.kind === kind).length
  const values = countBy('value')
  const candidateDigits = countBy('candidate')
  const mainClues = countBy('clue')
  const secondClues = countBy('second-clue')
  const candidateCells = expected.candidates.size

  if (actual.length !== exp.length) {
    errors.push('expected ' + String(exp.length) + ' SVG <text> elements (values ' + String(values) + ' + candidate digits ' + String(candidateDigits) + ' + main clues ' + String(mainClues) + ' + second clues ' + String(secondClues) + '), found ' + String(actual.length))
  }
  for (const m of missing) {
    if (m.nearest) {
      const a = m.nearest.a
      errors.push('missing ' + m.e.label + ' at expected position (' + r3(m.e.x) + ',' + r3(m.e.y) + '); nearest same glyph "' + a.content + '" is at (' + r3(a.x) + ',' + r3(a.y) + ') Δ(' + r3(a.x - m.e.x) + ',' + r3(a.y - m.e.y) + ') size ' + String(a.fontSize))
    } else {
      errors.push('missing ' + m.e.label + ' at expected position (' + r3(m.e.x) + ',' + r3(m.e.y) + ')')
    }
  }
  for (const issue of styleIssues) {
    errors.push('wrong style for ' + issue.e.label + ' at (' + r3(issue.e.x) + ',' + r3(issue.e.y) + '): ' + issue.msgs.join('; '))
  }
  for (const a of extras) {
    errors.push('unexpected text "' + a.content + '" at (' + r3(a.x) + ',' + r3(a.y) + ') font-size ' + String(a.fontSize) + ' fill ' + String(a.fill))
  }
  const detail = 'values ' + String(values) + ' (' + String(expected.values.size) + ' filled, ' + String([...expected.values.values()].filter((v) => v.isNew).length) + ' new), candidate digits ' + String(candidateDigits) + ' / ' + String(candidateCells) + ' cells, clues ' + String(mainClues) + ' main + ' + String(secondClues) + ' second; matched ' + String(matched) + '/' + String(exp.length)
  return makeResult('glyphs', 'values + candidates + clues', errors, detail)
}

function describeEl(el) {
  if (!el) return 'missing'
  return '"' + el.text + '" rect ' + r3(el.rect.width) + '×' + r3(el.rect.height) + ' at (' + r3(el.rect.left) + ',' + r3(el.rect.top) + ')'
}

const PURPOSE_LABELS = { record: '记录', analyze: '分析', hint: '提示' }
const PURPOSE_KEYS = ['record', 'analyze', 'hint']
const expectedTagRef = (expected, purpose) => expected.tag + ':' + purpose

function checkMetadata(expected, snapshot) {
  const errors = []
  const meta = snapshot.meta
  if (!meta) return makeResult('metadata', 'metadata', ['no metadata captured'], '')
  const counts = [
    ['[data-sb-meta]', meta.metaCount, 1],
    ['[data-sb-id]', meta.idCount, 1],
    ['[data-sb-state]', meta.stateCount, 0],
    ['[data-sb-tag-value]', meta.tagValueCount, 1],
    ['[data-sb-tag-feedback]', meta.feedbackCount, 1],
    ['[data-sb-tag-action]', meta.tagActionCount, 3],
  ]
  for (const [label, got, want] of counts) {
    if (got !== want) errors.push('expected exactly ' + String(want) + ' ' + label + ', found ' + String(got))
  }
  if (meta.toolbarCount !== 0) errors.push('resting state: expected no [data-sb-toolbar] before focus, found ' + String(meta.toolbarCount))
  if (meta.cellCount !== 81) errors.push('expected 81 clickable cells ([data-cell]), found ' + String(meta.cellCount))
  if (meta.selectionCount !== 0) errors.push('resting state: expected no selection highlight, found ' + String(meta.selectionCount))
  if (meta.edited) errors.push('resting state: should not show the 已改 badge, got ' + JSON.stringify(meta.edited.text))

  const container = meta.meta
  if (!container) {
    errors.push('no [data-sb-meta] row rendered')
    return makeResult('metadata', 'metadata', errors, '')
  }
  if (container.rect.width <= 0 || container.rect.height <= 0) errors.push('[data-sb-meta] has non-positive size')
  if (container.style.display === 'none' || container.style.visibility !== 'visible' || container.style.opacity === '0') {
    errors.push('[data-sb-meta] is not visible: ' + JSON.stringify(container.style))
  }
  if (container.scrollWidth > container.clientWidth + 1) {
    errors.push('[data-sb-meta] overflows horizontally: scrollWidth ' + String(container.scrollWidth) + ' > clientWidth ' + String(container.clientWidth))
  }
  const figureRect = snapshot.figure ? snapshot.figure.rect : null
  if (figureRect && (container.rect.left < figureRect.left - 1.5 || container.rect.right > figureRect.right + 1.5)) {
    errors.push('[data-sb-meta] [' + r3(container.rect.left) + ',' + r3(container.rect.right) + '] escapes the card [' + r3(figureRect.left) + ',' + r3(figureRect.right) + ']')
  }
  const viewport = snapshot.viewport || { width: 0 }
  if (container.rect.left < -1 || container.rect.right > viewport.width + 1) {
    errors.push('[data-sb-meta] outside viewport width ' + String(viewport.width))
  }

  const idEl = meta.id
  if (!idEl) errors.push('[data-sb-id] missing')
  else {
    if (!String(idEl.text || '').includes(expected.id)) errors.push('[data-sb-id] text "' + String(idEl.text) + '" does not include id "' + expected.id + '"')
    if (!String(idEl.text || '').includes('编号')) errors.push('[data-sb-id] text "' + String(idEl.text) + '" does not include "编号"')
    checkVisibleIn('data-sb-id', idEl, container, errors)
  }

  if (meta.state !== null) errors.push('[data-sb-state] should not be rendered: the status summary line is removed')
  if (String(container.text || '').includes('进行中 ·') || String(container.text || '').includes('候选 ') && String(container.text || '').includes('边界 ')) {
    errors.push('[data-sb-meta] still shows a status summary: ' + JSON.stringify(container.text))
  }

  const tagEl = meta.tagValue
  if (!tagEl) errors.push('[data-sb-tag-value] missing')
  else {
    if (tagEl.text !== expected.tag) errors.push('[data-sb-tag-value] text ' + JSON.stringify(tagEl.text) + ' ≠ expected ' + JSON.stringify(expected.tag))
    checkVisibleIn('data-sb-tag-value', tagEl, container, errors)
  }

  const actions = Array.isArray(meta.actions) ? meta.actions : []
  const gotKeys = actions.map((action) => action.key)
  if (JSON.stringify(gotKeys) !== JSON.stringify(PURPOSE_KEYS)) {
    errors.push('tag action buttons order ' + JSON.stringify(gotKeys) + ' ≠ expected ' + JSON.stringify(PURPOSE_KEYS))
  }
  for (const action of actions) {
    const purpose = action.key
    if (PURPOSE_KEYS.indexOf(purpose) === -1) continue
    if (action.tagName !== 'BUTTON') errors.push('[data-sb-tag-action="' + purpose + '"] must be a <BUTTON>, got <' + String(action.tagName) + '>')
    if (action.type !== 'button') errors.push('tag action ' + purpose + ' type must be "button", got ' + JSON.stringify(action.type))
    if (!action.insideFigure) errors.push('tag action ' + purpose + ' is outside the card <figure>')
    if (action.text !== PURPOSE_LABELS[purpose]) errors.push('tag action ' + purpose + ' label ' + JSON.stringify(action.text) + ' ≠ ' + JSON.stringify(PURPOSE_LABELS[purpose]))
    if (action.disabled) errors.push('tag action ' + purpose + ' should be enabled in the resting state')
    if (!(action.rect.width > 0) || !(action.rect.height > 0)) errors.push('tag action ' + purpose + ' has non-positive size')
    if (action.rect.left < container.rect.left - 1.5 || action.rect.right > container.rect.right + 1.5) {
      errors.push('tag action ' + purpose + ' escapes the metadata row horizontally')
    }
    if (action.rect.left < -1 || action.rect.right > viewport.width + 1) errors.push('tag action ' + purpose + ' outside viewport width')
    if (typeof action.title !== 'string' || !action.title.includes(expectedTagRef(expected, purpose))) {
      errors.push('tag action ' + purpose + ' title should name the tag ' + expectedTagRef(expected, purpose) + ', got ' + JSON.stringify(action.title))
    }
    if (typeof action.title !== 'string' || !action.title.includes('快照')) errors.push('tag action ' + purpose + ' title should mention the snapshot')
    if (Number.isFinite(action.scrollWidth) && action.clientWidth > 0 && action.scrollWidth > action.clientWidth + 1) {
      errors.push('tag action ' + purpose + ' text overflows: scrollWidth ' + String(action.scrollWidth) + ' > clientWidth ' + String(action.clientWidth))
    }
  }

  const fb = meta.feedback
  if (!fb) errors.push('[data-sb-tag-feedback] missing')
  else {
    if (fb.role !== 'status') errors.push('[data-sb-tag-feedback] role="' + String(fb.role) + '" ≠ "status"')
    if (fb.ariaLive !== 'polite') errors.push('[data-sb-tag-feedback] aria-live="' + String(fb.ariaLive) + '" ≠ "polite"')
    if (fb.text !== '') errors.push('[data-sb-tag-feedback] should be empty before any click, got ' + JSON.stringify(fb.text))
  }

  return makeResult('metadata', 'metadata + tag row (3 actions)', errors,
    'meta row: id "' + expected.id + '", tag ' + expected.tag + ', actions 记录/分析/提示; status summary line removed; no toolbar/selection at rest; feedback empty')
}

function checkVisibleIn(label, el, container, errors) {
  if (!(el.rect.width > 0) || !(el.rect.height > 0)) {
    errors.push('[' + label + '] has non-positive size ' + JSON.stringify(el.rect))
  }
  if (el.style.display === 'none' || el.style.visibility !== 'visible' || el.style.opacity === '0') {
    errors.push('[' + label + '] is not visible: ' + JSON.stringify(el.style))
  }
  if (el.rect.left < container.rect.left - 1.5 || el.rect.right > container.rect.right + 1.5) {
    errors.push('[' + label + '] [' + r3(el.rect.left) + ',' + r3(el.rect.right) + '] escapes its container [' + r3(container.rect.left) + ',' + r3(container.rect.right) + ']' + (el.rect.width < 40 ? ' — likely wrapped/clipped' : ''))
  }
  if (el.rect.top < container.rect.top - 1.5 || el.rect.bottom > container.rect.bottom + 1.5) {
    errors.push('[' + label + '] vertically escapes its container')
  }
  if (Number.isFinite(el.scrollWidth) && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) {
    errors.push('[' + label + '] text overflows its box: scrollWidth ' + String(el.scrollWidth) + ' > clientWidth ' + String(el.clientWidth))
  }
}

function snapshotPayloadCheck(expected, result, purpose, errors, label) {
  const tagRef = expectedTagRef(expected, purpose)
  const inserted = result.inserted || []
  if (inserted.length !== 1) {
    errors.push(label + ': expected exactly 1 inserted payload, got ' + String(inserted.length) + ' ' + JSON.stringify(inserted))
  } else {
    const got = inserted[0]
    if (got.via !== 'reference') errors.push(label + ': expected insertBoardTag (via="reference"), got via=' + JSON.stringify(got.via))
    const want = {
      ref: tagRef,
      label: expected.id + '#' + expected.stateId + ' · ' + PURPOSE_LABELS[purpose],
      puzzle: expected.id,
      stateId: expected.stateId,
      purpose,
      summary: expected.summary,
      tag: expected.tag,
    }
    for (const [key, value] of Object.entries(want)) {
      if (got[key] !== value) errors.push(label + ': payload.' + key + ' = ' + JSON.stringify(got[key]) + ' ≠ expected ' + JSON.stringify(value))
    }
  }
  const saved = result.snapshots || []
  if (saved.length !== 1) {
    errors.push(label + ': expected exactly 1 snapshot POST, got ' + String(saved.length))
  } else {
    const entry = saved[0]
    if (entry.purpose !== purpose) errors.push(label + ': snapshot POST purpose ' + JSON.stringify(entry.purpose) + ' ≠ ' + purpose)
    if (entry.stateId !== expected.stateId) errors.push(label + ': snapshot POST stateId ' + JSON.stringify(entry.stateId) + ' ≠ ' + expected.stateId)
    const snap = entry.snapshot || {}
    if (snap.ref !== tagRef) errors.push(label + ': snapshot.ref ' + JSON.stringify(snap.ref) + ' ≠ ' + tagRef)
    if (snap.stateId !== expected.stateId) errors.push(label + ': snapshot.stateId ' + JSON.stringify(snap.stateId) + ' ≠ ' + expected.stateId)
    if (snap.tag !== expected.tag) errors.push(label + ': snapshot.tag ' + JSON.stringify(snap.tag) + ' ≠ ' + expected.tag)
    if (snap.purpose !== purpose) errors.push(label + ': snapshot.purpose ' + JSON.stringify(snap.purpose) + ' ≠ ' + purpose)
    if (snap.edited !== false) errors.push(label + ': unedited snapshot.edited should be false, got ' + JSON.stringify(snap.edited))
    if (Object.keys(snap.values || {}).length !== expected.values.size) {
      errors.push(label + ': snapshot.values has ' + String(Object.keys(snap.values || {}).length) + ' entries ≠ ' + String(expected.values.size))
    }
    for (const [cell, entry] of expected.values) {
      const want = entry.digit
      if (!snap.values || snap.values[cell] !== want) errors.push(label + ': snapshot.values.' + cell + ' = ' + JSON.stringify(snap.values && snap.values[cell]) + ' ≠ ' + want)
    }
    if (Object.keys(snap.candidates || {}).length !== expected.candidates.size) {
      errors.push(label + ': snapshot.candidates has ' + String(Object.keys(snap.candidates || {}).length) + ' cells ≠ ' + String(expected.candidates.size))
    }
    if (Array.isArray(snap.borders) && snap.borders.length !== expected.borders.size) {
      errors.push(label + ': snapshot.borders has ' + String(snap.borders.length) + ' edges ≠ ' + String(expected.borders.size))
    }
    if (typeof snap.savedAt !== 'string' || !snap.savedAt) errors.push(label + ': snapshot.savedAt missing')
    if (snap.originalTag !== expected.tag) errors.push(label + ': snapshot.originalTag ' + JSON.stringify(snap.originalTag) + ' ≠ ' + expected.tag)
  }
  return tagRef
}

function checkClicks(expected, snapshot, clicks) {
  const errors = []
  const notes = []
  const meta = snapshot.meta || {}
  if (!Array.isArray(meta.insertedTags) || meta.insertedTags.length !== 0) {
    errors.push('pre-click: expected no recorded insertion, got ' + JSON.stringify(meta.insertedTags))
  }
  if (!Array.isArray(meta.snapshots) || meta.snapshots.length !== 0) {
    errors.push('pre-click: expected no recorded snapshot POST, got ' + JSON.stringify(meta.snapshots))
  }
  if (meta.tagMode !== 'ok') errors.push('pre-click: tagMode should be "ok", got ' + JSON.stringify(meta.tagMode))
  if (meta.snapshotMode !== 'ok') errors.push('pre-click: snapshotMode should be "ok", got ' + JSON.stringify(meta.snapshotMode))
  if (!clicks) {
    errors.push('no click results captured')
    return makeResult('tag-click', 'tag button clicks + feedback', errors, '')
  }

  // 1. record → reference chip + snapshot (fresh POST, unedited marks)
  {
    const c = clicks.ok || {}
    if (c.error) errors.push('record click: ' + c.error)
    if (c.hitInside !== true) errors.push('record click: button was not hit-testable at its center (elementFromPoint hit ' + JSON.stringify(c.hitTag) + ')')
    snapshotPayloadCheck(expected, c, 'record', errors, 'record')
    if (typeof c.feedback !== 'string' || !c.feedback.includes('已插入「记录」tag')) {
      errors.push('record click: feedback should contain "已插入「记录」tag", got ' + JSON.stringify(c.feedback))
    }
    if (typeof c.feedback !== 'string' || !c.feedback.includes('已同步当前盘')) {
      errors.push('record click: feedback should mention 已同步当前盘 (record = sync), got ' + JSON.stringify(c.feedback))
    }
    if (c.feedbackColor && c.feedbackColor !== 'rgb(28, 122, 77)') notes.push('feedback color ' + c.feedbackColor)
    notes.push('记录 → reference payload + snapshot + "已插入「记录」tag ✓ · 已同步当前盘"')
  }

  // 2. analyze + hint → the other two tag refs, all three purposes share the snapshot shape
  for (const purpose of ['analyze', 'hint']) {
    const c = ((clicks.tags || []).find((entry) => entry.action === purpose)) || {}
    if (c.error) errors.push(purpose + ' click: ' + c.error)
    snapshotPayloadCheck(expected, c, purpose, errors, purpose)
    if (typeof c.feedback !== 'string' || !c.feedback.includes('已插入「' + PURPOSE_LABELS[purpose] + '」tag')) {
      errors.push(purpose + ' click: feedback should contain "已插入「' + PURPOSE_LABELS[purpose] + '」tag", got ' + JSON.stringify(c.feedback))
    }
    if (typeof c.feedback !== 'string' || !c.feedback.includes('已同步当前盘')) {
      errors.push(purpose + ' click: feedback should mention 已同步当前盘 (all tag buttons save + sync), got ' + JSON.stringify(c.feedback))
    }
    notes.push(PURPOSE_LABELS[purpose] + ' → reference payload + snapshot + 已同步当前盘')
  }

  // 3. fallback mode: plain-text insertion (snapshot still saved first)
  {
    const c = clicks.fallback || {}
    if (c.error) errors.push('fallback click: ' + c.error)
    const inserted = c.inserted || []
    if (inserted.length !== 1) errors.push('fallback click: expected exactly 1 recorded insertion, got ' + String(inserted.length) + ' ' + JSON.stringify(inserted))
    if (inserted.length === 1) {
      const got = inserted[0]
      if (got.via !== 'text') errors.push('fallback click: expected fallback via inputActions.insertText (via="text"), got via=' + JSON.stringify(got.via))
      if (got.text !== expectedTagRef(expected, 'record') + ' ') {
        errors.push('fallback click: inserted text ' + JSON.stringify(got.text) + ' ≠ expected ' + JSON.stringify(expectedTagRef(expected, 'record') + ' '))
      }
    }
    if (!Array.isArray(c.snapshots) || c.snapshots.length !== 1) errors.push('fallback click: snapshot should still be saved once, got ' + JSON.stringify((c.snapshots || []).length))
    if (typeof c.feedback !== 'string' || !c.feedback.includes('纯文本')) {
      errors.push('fallback click: feedback should mention "纯文本", got ' + JSON.stringify(c.feedback))
    }
    if (!c.feedback.includes('已同步当前盘')) {
      errors.push('fallback click: record feedback should mention 已同步当前盘, got ' + JSON.stringify(c.feedback))
    }
    notes.push('fallback → text "' + expectedTagRef(expected, 'record') + ' " + snapshot + "纯文本"')
  }

  // 4. insert failure: snapshot saved, tag not inserted, clear error
  {
    const c = clicks.fail || {}
    if (c.error) errors.push('fail click: ' + c.error)
    const inserted = c.inserted || []
    if (inserted.length !== 0) errors.push('fail click: expected no insertion, got ' + JSON.stringify(inserted))
    if (!Array.isArray(c.snapshots) || c.snapshots.length !== 1) errors.push('fail click: snapshot should still be saved once, got ' + JSON.stringify((c.snapshots || []).length))
    if (typeof c.feedback !== 'string' || !c.feedback.includes('插入失败') || !c.feedback.includes('locked') || !c.feedback.includes('快照已保存')) {
      errors.push('fail click: feedback should contain "插入失败", "locked" and "快照已保存", got ' + JSON.stringify(c.feedback))
    }
    notes.push('insert fail → "插入失败：locked（快照已保存）"')
  }

  // 5. snapshot failure: no insert at all, clear error
  {
    const c = clicks.snapshotFail || {}
    if (c.error) errors.push('snapshotFail click: ' + c.error)
    const inserted = c.inserted || []
    if (inserted.length !== 0) errors.push('snapshotFail click: expected no insertion when the snapshot fails, got ' + JSON.stringify(inserted))
    if (!Array.isArray(c.snapshots) || c.snapshots.length !== 0) errors.push('snapshotFail click: expected no saved snapshot, got ' + JSON.stringify((c.snapshots || []).length))
    if (typeof c.feedback !== 'string' || !c.feedback.includes('快照保存失败') || !c.feedback.includes('disk full') || !c.feedback.includes('tag 未插入')) {
      errors.push('snapshotFail click: feedback should contain "快照保存失败", "disk full" and "tag 未插入", got ' + JSON.stringify(c.feedback))
    }
    notes.push('snapshot fail → "快照保存失败：disk full（tag 未插入）"')
  }

  // 6. feedback reset after 3s (tested once per spec, on the first width)
  if (clicks.reset) {
    if (typeof clicks.reset.feedback !== 'string' || !clicks.reset.feedback.includes('已插入「记录」tag')) {
      errors.push('feedback reset: feedback after re-click should be "已插入「记录」tag ✓", got ' + JSON.stringify(clicks.reset.feedback))
    }
    if (clicks.reset.feedbackAfter !== '') {
      errors.push('feedback reset: expected empty feedback after ' + String(clicks.reset.waitMs) + 'ms, got ' + JSON.stringify(clicks.reset.feedbackAfter))
    } else {
      notes.push('feedback cleared after 3s')
    }
  }

  return makeResult('tag-click', '3 tag buttons + snapshot POST + feedback', errors, notes.join('; '))
}

function checkInteraction(expected, snapshot, interaction) {
  const errors = []
  const notes = []
  if (!interaction) {
    errors.push('no edit interaction captured')
    return makeResult('edit', 'focus toolbar + edit + edited tag + reset', errors, '')
  }
  if (interaction.error) errors.push('interaction script: ' + interaction.error)
  const base = interaction.baseline || {}
  if (base.toolbarCount !== 0) errors.push('baseline: toolbar should be hidden before focus, found ' + String(base.toolbarCount))
  if (base.selectionCount !== 0) errors.push('baseline: no selection highlight before focus')

  // 1. click a cell → focus toolbar appears below the board, selected cell highlighted
  const sel = interaction.select || {}
  if (sel.error) errors.push('select: ' + sel.error)
  if (!sel.toolbar) errors.push('select: toolbar did not appear after clicking a cell')
  else {
    if (!(sel.toolbar.rect.width > 0) || !(sel.toolbar.rect.height > 0)) errors.push('select: toolbar has non-positive size')
    if (sel.toolbar.style.display === 'none' || sel.toolbar.style.visibility !== 'visible') errors.push('select: toolbar is not visible')
    if (sel.toolbar.rect.left < sel.figure.rect.left - 1.5 || sel.toolbar.rect.right > sel.figure.rect.right + 1.5) errors.push('select: toolbar escapes the card horizontally')
    if (sel.toolbar.rect.left < -1 || sel.toolbar.rect.right > sel.viewport.width + 1) errors.push('select: toolbar outside viewport width')
    if (sel.toolbar.top < sel.board.bottom - 2) errors.push('select: toolbar overlaps the board (toolbar.top ' + r3(sel.toolbar.top) + ' < board.bottom ' + r3(sel.board.bottom) + ') — it should sit below the board')
    if (sel.toolbar.scrollWidth > sel.toolbar.clientWidth + 1) errors.push('select: toolbar overflows horizontally: scrollWidth ' + String(sel.toolbar.scrollWidth) + ' > clientWidth ' + String(sel.toolbar.clientWidth))
    if (sel.toolbar.tabs.length !== 8) errors.push('select: expected 8 tool tabs, got ' + String(sel.toolbar.tabs.length))
    if (!sel.toolbar.tabs.some((t) => t.key === 'highlight' && t.pressed === 'true')) errors.push('select: highlight tab should be active by default')
    if (sel.toolbar.tabs.some((t) => t.key === 'candidate' && t.pressed === 'true')) errors.push('select: candidate tab must not be active by default (默认高亮)')
    if (!sel.optionsRect || !sel.tabsRect) errors.push('select: options row and tabs row rects missing')
    else if (!(sel.optionsRect.bottom <= sel.tabsRect.top + 1.5)) {
      errors.push('select: option keys (digits / directions) must sit ABOVE the function tabs; options bottom ' + r3(sel.optionsRect.bottom) + ' > tabs top ' + r3(sel.tabsRect.top))
    }
  }
  if (sel.selected !== interaction.cell) errors.push('select: selected cell ' + JSON.stringify(sel.selected) + ' ≠ ' + interaction.cell)
  if (sel.selectedText && !sel.selectedText.includes(interaction.cell)) errors.push('select: selected info "' + sel.selectedText + '" should name ' + interaction.cell)
  if (sel.selectionCount !== 1) errors.push('select: expected exactly 1 selection highlight, found ' + String(sel.selectionCount))
  if (sel.defaultOptions !== 11) errors.push('select: highlight mode (default) should expose 9 highlight digits + XY + clear, got ' + String(sel.defaultOptions))

  // 1a. Q/W/E/T/R/A/S/D switch the eight tools exactly like clicking the tabs (QWER + ASDF; T = 边界).
  const hints = interaction.keyTabHints || []
  const wantKeys = { digit: 'Q', candidate: 'W', color: 'E', border: 'T', highlight: 'R', link: 'A', candcolor: 'S', two: 'D' }
  for (const [tool, key] of Object.entries(wantKeys)) {
    const h = hints.find((x) => x.key === tool)
    if (!h) errors.push('tool key hints: missing tab ' + tool)
    else {
      if (h.keyshortcuts !== key) errors.push('tool key hints: ' + tool + ' aria-keyshortcuts should be ' + key + ', got ' + JSON.stringify(h.keyshortcuts))
      if (!String(h.title || '').includes(key)) errors.push('tool key hints: ' + tool + ' title should mention shortcut ' + key + ', got ' + JSON.stringify(h.title))
    }
  }
  const colorOptionsCount = interaction.color && Number.isFinite(interaction.color.options) ? interaction.color.options : 10
  const modeKeys = [
    ['q', interaction.modeKeyQ, 'digit', 10],
    ['w', interaction.modeKeyW, 'candidate', 12],
    ['e', interaction.modeKeyE, 'color', colorOptionsCount],
    ['t', interaction.modeKeyT, 'border', 4],
    ['r', interaction.modeKeyR, 'highlight', 11],
    // 链(A): 强链 / 弱链 / 自动 / 隐藏 / 清除 / 撤销 / 分组 = 7 options (撤销 shares unified history; 分组 = Grouped X-Chain endpoint state button)
    ['a', interaction.modeKeyA, 'link', 7],
    // 候选色(S): 9 swatches + 清除 = color options (双值 quick toggle + 双色 tab live outside S)
    ['s', interaction.modeKeyS, 'candcolor', colorOptionsCount],
    // 双色(D): 4 preset colour pairs (pair buttons toggle show/hide; no 清除 button)
    ['d', interaction.modeKeyD, 'two', 4],
  ]
  for (const [key, got, tool, opts] of modeKeys) {
    if (!got) { errors.push('mode key ' + key.toUpperCase() + ': not captured'); continue }
    if (got.active !== tool) errors.push('mode key ' + key.toUpperCase() + ' should switch to ' + tool + ' like clicking its tab, got ' + JSON.stringify(got.active))
    if (got.options !== opts) errors.push('mode key ' + key.toUpperCase() + ' (' + tool + '): expected ' + String(opts) + ' options after switching, got ' + String(got.options))
    if (got.tabs !== 8) errors.push('mode key ' + key.toUpperCase() + ': 8 tabs should remain, got ' + String(got.tabs))
    if (got.selectionCount !== 1) errors.push('mode key ' + key.toUpperCase() + ': switching tools should keep the cell selected, got ' + String(got.selectionCount))
    if (got.tag !== interaction.baseline.tagValue) errors.push('mode key ' + key.toUpperCase() + ': switching tools must not edit the board/tag, got ' + JSON.stringify(got.tag))
  }
  const mk = interaction.modeKeysKeptState || {}
  if (mk.tagUnchanged !== true) errors.push('mode keys: Q/W/E/T/R/A/S/D must leave the board/tag untouched')
  const mki = interaction.modeKeyInInput || {}
  if (mki.active !== 'candidate') errors.push('mode keys: a q/w/e/r key pressed inside a focused text input must NOT switch tools (active became ' + JSON.stringify(mki.active) + ')')

  // 1b. desktop keyboard parity: a number key equals clicking that digit option
  const kco = interaction.keyboardCandidateOn || {}
  if (kco.toolbar !== true) errors.push('keyboard candidate: typing 3 should act in the open toolbar (toolbar disappeared)')
  if (kco.candidateShown !== true) errors.push('keyboard candidate: pressing 3 in 候选 mode should add candidate 3 on ' + interaction.cell + ' (same as clicking candidate:3)')
  if (kco.tagChanged !== true) errors.push('keyboard candidate: pressing 3 in 候选 mode should update the tag, got ' + JSON.stringify(kco.tag))
  if (kco.editedBadge !== 1) errors.push('keyboard candidate: editing by key should show the 已改 badge once, got ' + String(kco.editedBadge))
  if (kco.selectionCount !== 1) errors.push('keyboard candidate: keyboard editing should keep the cell selected, got ' + String(kco.selectionCount))
  const kcf = interaction.keyboardCandidateOff || {}
  if (kcf.candidateShown !== false) errors.push('keyboard candidate: pressing 3 again should toggle candidate 3 off (same as clicking candidate:3)')
  if (kcf.tagRestored !== true) errors.push('keyboard candidate: toggling the candidate off by key should restore the original tag, got ' + JSON.stringify(kcf.tag))
  if (kcf.editedBadge !== 0) errors.push('keyboard candidate: 已改 badge should disappear when the key edit is undone, got ' + String(kcf.editedBadge))
  if (kcf.toolbar !== true) errors.push('keyboard candidate: toolbar should stay open after key edits')
  const kf = interaction.keyboardFill || {}
  if (kf.value !== '4' && kf.valueElText !== '4') errors.push('keyboard fill: pressing 4 in 填数 mode should fill digit 4 (same as clicking digit:4), got ' + JSON.stringify({ value: kf.value, valueElText: kf.valueElText }))
  if (kf.candidateAfter !== false) errors.push('keyboard fill: filling by key should clear the cell candidates')
  if (kf.tagChanged !== true) errors.push('keyboard fill: filling by key should update the tag')
  if (kf.editedBadge !== 1) errors.push('keyboard fill: filled-by-key cell should show 已改 once, got ' + String(kf.editedBadge))
  const kd = interaction.colorDigitIgnored || {}
  if (kd.valueStill !== '5') errors.push('keyboard: typing a digit in 颜色 mode must not change the cell value (still 5), got ' + JSON.stringify(kd.valueStill))
  if (kd.tagUnchanged !== true) errors.push('keyboard: typing a digit in 颜色 mode must not change the tag (colour is an annotation; no stateId change)')
  if (kd.candidateAbsent !== true) errors.push('keyboard: typing 2 in 颜色 mode must not add candidate 2')
  if (!kd.applied || kd.applied.magentaPressed !== true) errors.push('keyboard: typing 2 in 颜色 mode should press the color:m swatch (numeric key responds), got ' + JSON.stringify(kd.applied))
  if (kd.undone !== true) errors.push('keyboard: shared 撤销 should undo the color paint in 颜色 mode')

  // 1c. The two old hint states are gone: a filled cell keeps the candidate
  // keypad visible; 清空 deletes the 填数 digit; a candidate digit converts the
  // fill into a candidate; Backspace clears candidates.
  const cof = interaction.candOnFilledBefore || {}
  if (cof.value !== '6') errors.push('candidate-on-filled: setup fill r6c4=6 should show value "6", got ' + JSON.stringify(cof.value))
  if (cof.hint !== null) errors.push('candidate-on-filled: no 该格已有数字 hint state may replace the option buttons, found hint ' + JSON.stringify(cof.hint))
  const cfs = interaction.candFilledState || {}
  if (cfs.options !== 12) errors.push('candidate-on-filled: candidate keypad should stay visible on a filled cell (12 buttons: 1–9 + 全标 + 清空 + 只删), got ' + String(cfs.options))
  if (cfs.hint !== null) errors.push('candidate-on-filled: no hint row should appear on a filled cell, found ' + JSON.stringify(cfs.hint))
  if (cfs.clearDisabled !== false) errors.push('candidate-on-filled: 清空 must be enabled on a filled cell so it can delete the 填数 digit')
  const ccf = interaction.candClearFilled || {}
  if (ccf.valueGone !== true) errors.push('candidate-on-filled: clicking 清空 in 候选 mode must delete the 填数 digit')
  if (ccf.candidateAbsent !== true) errors.push('candidate-on-filled: 清空 must leave no candidate behind')
  if (ccf.clearDisabled !== true) errors.push('candidate-on-filled: 清空 should become disabled once the cell is empty')
  if (ccf.options !== 12) errors.push('candidate-on-filled: 清空 must not hide the option buttons, got ' + String(ccf.options))
  const cdf = interaction.candDigitOnFilled || {}
  if (cdf.valueGone !== true) errors.push('candidate-on-filled: clicking candidate 5 on a filled cell must remove the 填数 digit')
  if (cdf.candidate5 !== true) errors.push('candidate-on-filled: clicking candidate 5 on a filled cell should convert it to candidate 5')
  if (cdf.options !== 12) errors.push('candidate-on-filled: option buttons should stay visible after converting fill to candidate')
  const cck = interaction.candClearKey || {}
  if (cck.candidateGone !== true) errors.push('candidate-on-filled: Backspace in 候选 mode should clear candidate 5')
  if (cck.valueGone !== true) errors.push('candidate-on-filled: the converted cell should remain without a value')

  // 2. candidate toggle on the empty cell, then digit fill clears it
  const cand = interaction.candidate || {}
  if (cand.error) errors.push('candidate: ' + cand.error)
  if (cand.shown !== true) errors.push('candidate: toggling digit 3 should render candidate text ' + interaction.cell + ':3')
  if (cand.options !== 12) errors.push('candidate: expected 9 candidate digits + 全标 + clear + 只删, got ' + String(cand.options))
  if (cand.candidateBeforeFill !== true) errors.push('candidate: candidate should be present before filling the digit')
  const fill = interaction.fill || {}
  if (fill.error) errors.push('fill: ' + fill.error)
  if (fill.value !== '5') errors.push('fill: expected value text "5" in ' + interaction.cell + ', got ' + JSON.stringify(fill.value))
  if (fill.candidateAfterFill !== false) errors.push('fill: filling a digit should clear candidates in that cell')
  if (!fill.tagChanged) errors.push('fill: tag should change after a fill (' + JSON.stringify(fill.tag) + ')')
  if (fill.summary !== null) errors.push('fill: status summary line should stay hidden after edits, got ' + JSON.stringify(fill.summary))
  if (fill.editedBadge !== 1) errors.push('fill: expected the 已改 badge after an edit, got ' + String(fill.editedBadge))

  // 3. colour paint
  const color = interaction.color || {}
  if (color.error) errors.push('color: ' + color.error)
  if (color.swatches < 9) errors.push('color: the colour tool must expose nine colours, got ' + String(color.swatches) + ' swatch(es)')
  if (color.options !== color.swatches + 1) errors.push('color: expected ' + String(color.swatches) + ' swatches + 无色, got ' + String(color.options) + ' option(s)')
  if (color.swatch === null) errors.push('color: no swatch was clickable')
  if (color.changed !== true) errors.push('color: painting a swatch should change the cell fill colour (from ' + JSON.stringify(color.beforeFill) + ' to ' + JSON.stringify(color.afterFill) + ')')

  // 4. border toggle on a neighbour side
  const border = interaction.border || {}
  if (border.error) errors.push('border: ' + border.error)
  if (border.side !== 'right') errors.push('border: expected to toggle the right-hand edge, got ' + JSON.stringify(border.side))
  if (border.before !== undefined && border.after !== border.before + 1 && border.after !== border.before - 1) {
    errors.push('border: border line count should change by 1, ' + String(border.before) + ' → ' + String(border.after))
  }
  if (border.summary !== null) errors.push('border: status summary line should stay hidden, got ' + JSON.stringify(border.summary))

  // 5. tag after edits carries the edited snapshot
  const tag = interaction.tag || {}
  if (tag.error) errors.push('edited tag: ' + tag.error)
  const editedTag = tag.tagValue || ''
  if (!/^@[A-Za-z0-9_-]+#[0-9a-f]{8}$/.test(editedTag)) errors.push('edited tag: unexpected tag value ' + JSON.stringify(editedTag))
  if (editedTag === expected.tag) errors.push('edited tag: tag should differ from the original ' + expected.tag)
  const inserted = tag.inserted || []
  if (inserted.length !== 1) errors.push('edited tag: expected 1 inserted payload, got ' + String(inserted.length))
  else {
    const got = inserted[0]
    if (got.via !== 'reference') errors.push('edited tag: expected reference insertion, got via=' + JSON.stringify(got.via))
    if (got.ref !== editedTag + ':record') errors.push('edited tag: payload.ref ' + JSON.stringify(got.ref) + ' ≠ ' + JSON.stringify(editedTag + ':record'))
    if (got.purpose !== 'record') errors.push('edited tag: payload.purpose should be "record"')
    if (got.stateId !== editedTag.slice(editedTag.lastIndexOf('#') + 1)) errors.push('edited tag: payload.stateId should match the displayed tag')
    if (typeof got.label !== 'string' || !got.label.endsWith(' · 记录')) errors.push('edited tag: payload.label should end with " · 记录", got ' + JSON.stringify(got.label))
  }
  const saved = tag.snapshots || []
  if (saved.length !== 1) errors.push('edited tag: expected 1 snapshot POST, got ' + String(saved.length))
  else {
    const entry = saved[0]
    const snap = entry.snapshot || {}
    if (snap.edited !== true) errors.push('edited tag: snapshot.edited should be true')
    if (snap.stateId !== editedTag.slice(editedTag.lastIndexOf('#') + 1)) errors.push('edited tag: snapshot.stateId should match the displayed tag')
    if (snap.originalTag !== expected.tag) errors.push('edited tag: snapshot.originalTag ' + JSON.stringify(snap.originalTag) + ' ≠ ' + expected.tag)
    if (!snap.values || snap.values[interaction.cell] !== 5) errors.push('edited tag: snapshot.values.' + interaction.cell + ' should be 5, got ' + JSON.stringify(snap.values && snap.values[interaction.cell]))
    if (!snap.colors || typeof snap.colors[interaction.cell] !== 'string') errors.push('edited tag: snapshot.colors should include the painted cell ' + interaction.cell)
    if (!Array.isArray(snap.borders) || (border.after !== undefined && snap.borders.length !== border.after)) {
      errors.push('edited tag: snapshot.borders has ' + String((snap.borders || []).length) + ' edges ≠ displayed ' + String(border.after))
    }
    if (!snap.summary || !String(snap.summary).includes('6/81')) notes.push('edited tag summary: ' + String(snap.summary || ''))
  }
  if (typeof tag.feedback !== 'string' || !tag.feedback.includes('已插入「记录」tag')) errors.push('edited tag: feedback should confirm insertion, got ' + JSON.stringify(tag.feedback))

  // 6. reset (2026-12-27 late) = ONE click: appends a 重启 node at the END of the timeline and
  //    restores 题目最初; label stays 重做 (no 再点一次 confirm state); earlier steps stay;
  //    the draft keeps the timeline (refresh survives) while the current progress is cleared.
  const reset = interaction.reset || {}
  if (reset.error) errors.push('reset: ' + reset.error)
  if (reset.label !== '重做') errors.push('reset: button should be labeled 重做, got ' + JSON.stringify(reset.label))
  if (reset.armedText !== '重做') errors.push('reset: after ONE click the 重做 label must stay 重做 (no 再点一次重做 confirm state), got ' + JSON.stringify(reset.armedText))
  if (/再点一次/.test(String(reset.armedFeedback || ''))) errors.push('reset: feedback must not ask for a second confirmation (再点一次), got ' + JSON.stringify(reset.armedFeedback))
  if (!/已重做/.test(String(reset.feedback || '')) || !/重启/.test(String(reset.feedback || ''))) errors.push('reset: 重做 feedback should confirm the appended 重启 node + 题目最初, got ' + JSON.stringify(reset.feedback))
  if (!reset.restartBlock || reset.restartBlock.label !== '重启' || reset.restartBlock.kind !== 'restart' || reset.restartBlock.current !== true) errors.push('reset: timeline must end with 重启 (kind restart, current), got ' + JSON.stringify(reset.restartBlock))
  if (!Array.isArray(reset.timelineBlocks) || reset.timelineBlocks.length < 2 || reset.timelineBlocks.slice(0, -1).some((b) => b.kind === 'restart')) errors.push('reset: earlier steps must stay before the appended 重启 block, got ' + JSON.stringify(reset.timelineBlocks))
  if (reset.tagValue !== expected.tag) errors.push('reset: tag after reset ' + JSON.stringify(reset.tagValue) + ' ≠ original ' + expected.tag)
  if (reset.summary !== null) errors.push('reset: status summary line should stay hidden, got ' + JSON.stringify(reset.summary))
  if (reset.valuePresent !== false) errors.push('reset: filled digit should be gone after reset')
  if (reset.editedBadge !== 0) errors.push('reset: 已改 badge should be gone after reset')
  if (reset.selectionCount !== 0) errors.push('reset: selection should clear after reset')
  if (reset.draftKept !== true) errors.push('reset: localStorage draft should be KEPT (timeline + 题目最初 survive refresh), got draftKept=' + JSON.stringify(reset.draftKept))

  // 7. multi-select (Phase 0, 2026-12-26): Ctrl/Cmd+click toggles; Shift+click selects a
  // rectangle; mouse long press = ONE-SHOT selection (多选 stays OFF, 高亮 unchanged,
  // trailing click suppressed); long-press drag paints cells (path, no rectangle);
  // candidate toggles keep the selection; 多选 ON toggles membership + batch colour;
  // Escape clears.
  const multi = interaction.multi || {}
  const cellsOf = (snap) => (snap && Array.isArray(snap.cells) ? snap.cells.slice().sort() : [])
  const sameCells = (snap, want) => JSON.stringify(cellsOf(snap)) === JSON.stringify(want.slice().sort())
  if (!multi.single || multi.single.count !== 1 || !sameCells(multi.single, ['r1c1']) || multi.single.multi !== 'false') errors.push('multi: plain click should select exactly r1c1 as a single selection, got ' + JSON.stringify(multi.single))
  if (!multi.ctrl || multi.ctrl.count !== 3 || !sameCells(multi.ctrl, ['r4c6', 'r4c7', 'r4c8'])) errors.push('multi: Ctrl+click should toggle r4c7 and r4c8 into the selection (3 cells), got ' + JSON.stringify(multi.ctrl))
  if (multi.ctrl && multi.ctrl.multiPressed !== 'false') errors.push('multi: Ctrl+click must NOT switch the 多选 button state — it was off and must stay off (aria-pressed=false), got ' + JSON.stringify({ multiPressed: multi.ctrl.multiPressed }))
  if (multi.ctrl && (!String(multi.ctrl.text || '').includes('已选 3 格') || multi.ctrl.multi !== 'true' || multi.ctrl.countAttr !== '3')) errors.push('multi: Ctrl selection should show 已选 3 格 and data-sb-multi-selection=true, got ' + JSON.stringify({ text: multi.ctrl && multi.ctrl.text, multi: multi.ctrl && multi.ctrl.multi, count: multi.ctrl && multi.ctrl.countAttr }))
  if (multi.ctrlOptions !== 12) errors.push('multi: toolbar should keep the 12 candidate buttons during multi-select, got ' + String(multi.ctrlOptions))
  if (!Array.isArray(multi.candidates) || multi.candidates.some((v) => v !== true) || multi.candidateTagChanged !== true) errors.push('multi: pressing candidate 4 should toggle candidate 4 on ALL 3 selected cells and update the tag, got ' + JSON.stringify({ candidates: multi.candidates, tagChanged: multi.candidateTagChanged }))
  if (!Array.isArray(multi.candidatesOff) || multi.candidatesOff.some((v) => v !== false) || multi.candidateTagRestored !== true) errors.push('multi: pressing 4 again should remove candidate 4 from all 3 selected cells and restore the tag, got ' + JSON.stringify({ off: multi.candidatesOff, restored: multi.candidateTagRestored }))
  if (!multi.shift || multi.shift.count !== 3 || !sameCells(multi.shift, ['r4c6', 'r4c7', 'r4c8']) || multi.shift.multi !== 'true') errors.push('multi: Shift+click from anchor r4c8 to r4c6 should select rectangle r4c6/r4c7/r4c8, got ' + JSON.stringify(multi.shift))
  if (multi.shift && multi.shift.multiPressed !== 'false') errors.push('multi: Shift+click rectangle is pure selection and must keep the 多选 button off (aria-pressed=false), got ' + JSON.stringify({ multiPressed: multi.shift.multiPressed }))
  if (!multi.afterEscape || multi.afterEscape.count !== 0 || multi.afterEscape.multi !== 'false') errors.push('multi: Escape should clear the selection and leave multi-select mode, got ' + JSON.stringify(multi.afterEscape))
  // Phase 0: long press on a FILLED given is a one-shot selection (old bug: cleared the selection and turned 多选 on)
  if (!multi.longPressFilled || multi.longPressFilled.count !== 1 || !sameCells(multi.longPressFilled, ['r6c3']) || multi.longPressFilled.multiPressed !== 'false' || multi.longPressFilled.multi !== 'false') errors.push('multi: mouse long press (500ms) on filled r6c3=7 must be a one-shot selection (1 cell, 多选 OFF, data-sb-multi-selection=false), got ' + JSON.stringify(multi.longPressFilled))
  // Phase 0.1: a long press WITHOUT drag is a slow tap → on release a FILLED cell switches 高亮 to its digit.
  // hint-H fills r6c3=7; the compact fixtures leave r6c3 empty (sticky highlight unchanged, selection still one-shot).
  if (multi.longPressFilledVal === '7' && multi.longPressFilledHl !== 7) errors.push('multi: long press on filled r6c3=7 without drag is a slow tap — on release it must switch 高亮 to 7 (Phase 0.1; data-sb-highlight value on r6c3), got ' + JSON.stringify(multi.longPressFilledHl) + ' value=' + JSON.stringify(multi.longPressFilledVal))
  if (!multi.afterLongPressClick || multi.afterLongPressClick.count !== 1 || !sameCells(multi.afterLongPressClick, ['r4c7']) || multi.afterLongPressClick.multiPressed !== 'false') errors.push('multi: a plain click after a one-shot long-press selection resets to a single selection (r4c7, 多选 OFF), got ' + JSON.stringify(multi.afterLongPressClick))
  // Phase 0: long-press drag paints a path (not a rectangle); 多选 stays OFF; 高亮 stays 0
  if (!multi.longPressDrag || multi.longPressDrag.count !== 3 || !sameCells(multi.longPressDrag, ['r4c6', 'r4c7', 'r4c8']) || multi.longPressDrag.multiPressed !== 'false' || multi.longPressDrag.multi !== 'true' || !String(multi.longPressDrag.text || '').includes('已选 3 格')) errors.push('multi: mouse long-press drag r4c6→r4c7→r4c8 should paint a 3-cell one-shot selection (多选 OFF, 已选 3 格), got ' + JSON.stringify(multi.longPressDrag))
  if (multi.longPressDragHl !== null) errors.push('multi: long-press drag must NOT switch 高亮 (it stays 0), got ' + JSON.stringify(multi.longPressDragHl))
  if (!Array.isArray(multi.dragCandidates) || multi.dragCandidates.some((v) => v !== true)) errors.push('multi: pressing 4 should add candidate 4 to all 3 painted cells, got ' + JSON.stringify(multi.dragCandidates))
  if (!Array.isArray(multi.dragCandidatesOff) || multi.dragCandidatesOff.some((v) => v !== true)) errors.push('multi: pressing 4 again should remove candidate 4 from all 3 painted cells, got ' + JSON.stringify(multi.dragCandidatesOff))
  if (!multi.afterDragCandidates || multi.afterDragCandidates.count !== 3 || !sameCells(multi.afterDragCandidates, ['r4c6', 'r4c7', 'r4c8']) || multi.afterDragCandidates.multiPressed !== 'false') errors.push('multi: candidate toggles keep the one-shot selection (3 cells, 多选 still OFF), got ' + JSON.stringify(multi.afterDragCandidates))
  // 多选 ON explicit: click toggles membership; batch colour; Escape exits
  if (!multi.toggleOn || multi.toggleOn.count !== 2 || !sameCells(multi.toggleOn, ['r4c6', 'r4c7']) || multi.toggleOn.multiPressed !== 'true' || !String(multi.toggleOn.text || '').includes('已选 2 格')) errors.push('multi: 多选 ON + clicking r4c6/r4c7 adds both (2 cells, 已选 2 格, 多选 ON), got ' + JSON.stringify(multi.toggleOn))
  if (!multi.afterToggleOff || multi.afterToggleOff.count !== 1 || !sameCells(multi.afterToggleOff, ['r4c6'])) errors.push('multi: clicking selected r4c7 again while 多选 ON toggles it off, got ' + JSON.stringify(multi.afterToggleOff))
  if (!multi.afterAddBack || multi.afterAddBack.count !== 2 || !sameCells(multi.afterAddBack, ['r4c6', 'r4c7'])) errors.push('multi: clicking r4c7 again adds it back, got ' + JSON.stringify(multi.afterAddBack))
  if (!Array.isArray(multi.batchColors) || multi.batchColors.some((c) => !c) || multi.batchColors[0] !== multi.batchColors[1]) errors.push('multi: batch colour should paint the same colour on both selected cells, got ' + JSON.stringify(multi.batchColors))
  if (!multi.afterEscape2 || multi.afterEscape2.count !== 0 || multi.afterEscape2.multi !== 'false') errors.push('multi: Escape should clear the second multi-selection, got ' + JSON.stringify(multi.afterEscape2))

  notes.push('focus/tap cell → toolbar below board; option buttons always shown (no 点盘面选一格/该格已有数字 hints); Q/W/E/T/R switch 填数/候选/颜色/边界/高亮 like clicking tabs (ignored while typing in an input); 候选清空 deletes a 填数 digit and candidate digits convert fills; keyboard digits match clicking digit options (候选 toggle / 填数) and are ignored in 颜色; 候选/填数/颜色/边界 edits update tag; 记录 tag saves edited snapshot; two-step reset restores ' + expected.tag + '; multi-select (Phase 0): Ctrl+click toggle, Shift+click rectangle, mouse long-press = one-shot selection (多选 stays OFF; no-drag release = slow tap → 高亮 7; drag keeps 高亮 0; trailing click suppressed), long-press drag paints a path, candidate toggles keep the selection, 多选 ON toggles + batch colour, Escape clears')
  return makeResult('edit', 'focus toolbar + edits + snapshot + reset', errors, notes.join('; '))
}

/**
 * Right-sidebar check: SidebarBoard loads the current card from
 * GET /sudoku-board/current-card, renders the same interactive BoardCard in a
 * narrow pane (pin disabled / pin-eligible=false), auto-syncs live marks to
 * POST /sudoku-board/sidebar (purpose live), exposes the default candidate
 * tool with options above tabs and nine colour swatches, and its 记录 tag
 * button saves an edited snapshot + inserts the tag. The error state offers a
 * retry button that recovers.
 */
export function checkSidebar({ expected, sidebar, cdpErrors }) {
  const errors = []
  const notes = []
  if (!sidebar) return makeResult('sidebar', 'right-sidebar editor', ['no sidebar capture'], '')
  if (sidebar.error) errors.push('sidebar script: ' + sidebar.error)
  const width = sidebar.width
  const r = sidebar.ready || {}
  if (r.status !== 'ready') errors.push('ready: [data-sb-sidebar] should be "ready", got ' + JSON.stringify(r.status))
  if (r.hasFigure !== true) errors.push('ready: no [data-sb-card] rendered from /sudoku-board/current-card')
  if (r.pinEligible !== 'false') errors.push('ready: sidebar board must have data-sb-pin-eligible="false", got ' + JSON.stringify(r.pinEligible))
  if (r.title !== expected.title) errors.push('ready: title ' + JSON.stringify(r.title) + ' ≠ ' + JSON.stringify(expected.title))
  if (r.tagVisible !== false) errors.push('ready: the @MaEw#<stateId> fingerprint chip should NOT be shown in the right-sidebar topbar (users should not need to perceive it)')
  if (r.metaHasTag === true) errors.push('ready: right-sidebar meta/topbar text must not expose @MaEw#...; got ' + JSON.stringify(r.metaText))
  if (r.state !== null) errors.push('ready: status summary line should be hidden in the sidebar card too, got ' + JSON.stringify(r.state))
  const metaBtns = r.metaButtons || []
  if (metaBtns.length !== 3) errors.push('ready: sidebar topbar should still have 3 action buttons (记录/分析/提示), got ' + String(metaBtns.length))
  else {
    const wantH = width >= 480 ? 32 : 24
    for (let i = 0; i < metaBtns.length; i += 1) {
      if (Math.abs((metaBtns[i] && metaBtns[i].height) - wantH) > 1) errors.push('ready: sidebar topbar action button ' + String(i) + ' should be ' + String(wantH) + 'px tall (' + (width >= 480 ? 'large' : 'compact') + '), got ' + JSON.stringify(metaBtns[i]))
    }
  }
  if (r.toolbarCount !== 1) errors.push('ready: sidebar toolbar should be always visible without focusing (dedicated editor), got ' + String(r.toolbarCount))
  const readyLarge = width >= 480
  const rt = r.restToolbar || {}
  if (!rt.exists) errors.push('ready: sidebar toolbar missing at rest (it must stay mounted before any focus/cell selection)')
  else {
    if (rt.options !== 11) errors.push('ready: option buttons must ALWAYS be visible (no 点盘面选一格 hint state); expected 11 candidate buttons at rest, got ' + String(rt.options))
    if (rt.hint) errors.push('ready: the 点盘面选一格 hint state should be removed; option buttons should be shown directly, found hint ' + JSON.stringify(rt.hint))
    if (rt.tabs !== 8) errors.push('ready: rest toolbar should still show the 8 tool tabs, got ' + String(rt.tabs))
    if (rt.highlightActive !== true) errors.push('ready: rest toolbar should keep 高亮 as the default active tool')
    if (rt.candidateActive === true) errors.push('ready: rest toolbar must not show 候选 as active by default')
    if (rt.inside !== true) errors.push('ready: rest toolbar should be visible (non-zero rect)')
    if (rt.size !== (readyLarge ? 'large' : 'small')) errors.push('ready: toolbar size should be ' + (readyLarge ? 'large' : 'small') + ' in a ' + String(width) + 'px pane, got ' + JSON.stringify(rt.size))
    const rg = rt.optionsGrid || {}
    if (!rg.area || !Array.isArray(rg.items)) errors.push('ready: missing options grid at rest')
    else {
      if (rg.rows !== (readyLarge ? 1 : 2)) errors.push('ready: rest options should be laid out in ' + String(readyLarge ? 1 : 2) + ' row(s), got ' + String(rg.rows))
      if (!readyLarge && Math.abs(rg.area.height - 86) > 1) errors.push('ready: mobile options area should be 86px tall at rest, got ' + r3(rg.area.height))
      if (!readyLarge && rg.minWidth < 44) errors.push('ready: mobile option buttons at rest should be ≥44px wide, got ' + r3(rg.minWidth))
    }
  }
  if (r.pinCount !== 0) errors.push('ready: no pinned overlay at rest, got ' + String(r.pinCount))
  if (r.sidebarActiveMarker !== true) errors.push('ready: visible right-sidebar editor should write a fresh sudoku-board:sidebar-active marker so chat pinning stays off by default')
  if (r.metaRect && r.fit && r.fit.metaRect && Math.abs(r.metaRect.height - r.fit.metaRect.height) > 0.5) errors.push('ready: meta rect mismatch')
  if (r.fit && !/Q\/W\/E\/R\/H\/L\/K|高亮：/.test(String(r.fit.noteText || ''))) errors.push('ready: toolbar note row should show the active tool note or the shortcut hint (never an empty line), got ' + JSON.stringify(r.fit && r.fit.noteText))
  if (!(r.gets >= 1)) errors.push('ready: should GET /sudoku-board/current-card at least once, got ' + String(r.gets))
  if (!(r.shellRect && r.figureRect) || r.figureRect.left < r.shellRect.left - 0.5 || r.figureRect.right > r.shellRect.right + 0.5) {
    errors.push('ready: board escapes the sidebar pane horizontally: figure ' + JSON.stringify(r.figureRect) + ' vs shell ' + JSON.stringify(r.shellRect))
  }
  if (r.figureRect) {
    // Fill the sidebar width (10px wrapper padding each side; a scrollbar may take ~15px).
    if (r.figureRect.width < width - 45) errors.push('ready: board panel should fill the sidebar width (no fixed 600px cap); figure width ' + r3(r.figureRect.width) + ' in a ' + String(width) + 'px pane')
    if (width > 600 && r.figureRect.width <= 600) errors.push('ready: on a wide sidebar (' + String(width) + 'px) the board panel must grow beyond 600px, got ' + r3(r.figureRect.width))
  }
  if (r.boardOverflow === true) errors.push('ready: board overflows horizontally inside the sidebar pane')
  if (r.sidebarOverflow === true) errors.push('ready: sidebar content scrolls horizontally (scrollWidth > clientWidth)')
  const checkFit = (label, fit, width) => {
    if (!fit) { errors.push(label + ': no adaptive-fit measurement'); return }
    if (fit.overflowX === true) errors.push(label + ': sidebar pane overflows horizontally')
    if (fit.overflowY === true) errors.push(label + ': sidebar pane overflows vertically — the card must fit the pane (no screen overflow)')
    if (fit.inside !== true) errors.push(label + ': board drawing escapes the board box (drawn ' + JSON.stringify(fit.drawn) + ' vs content ' + JSON.stringify(fit.content) + ')')
    if (Array.isArray(fit.blankBlocks) && fit.blankBlocks.length > 0) errors.push(label + ': UI layout lint — visible empty block(s)/blank line(s) in topbar/note rows: ' + JSON.stringify(fit.blankBlocks))
    if (fit.metaFeedbackInside === true) errors.push(label + ': tag feedback must NOT sit inside the right-sidebar topbar (it caused an empty row); it belongs in the fixed toolbar note row')
    if (!String(fit.noteText || '').trim()) errors.push(label + ': toolbar note row is blank; it should show tag feedback, a tool note or a shortcut hint so there is no empty line')
    if (!fit.fillsWidth && !fit.fillsHeight) errors.push(label + ': board must fill either the pane width or the remaining height (adaptive fit); drawn ' + JSON.stringify(fit.drawn) + ' vs content ' + JSON.stringify(fit.content))
    if (!fit.figureRect || !fit.shellRect || fit.figureRect.top < fit.shellRect.top - 0.5 || fit.figureRect.bottom > fit.shellRect.bottom + 0.5) errors.push(label + ': card must fit inside the sidebar pane vertically; figure ' + JSON.stringify(fit.figureRect) + ' vs shell ' + JSON.stringify(fit.shellRect))
    // 续三十六：右边栏顶部新增「选择题目」header 行（[data-sb-sidebar-head]）；卡片仍应填满 header 以下的全部高度（允许 ≤40px 的卡片自身留白/圆角）。
    const headH = fit.headRect && Number.isFinite(fit.headRect.height) ? fit.headRect.height : 0
    if (fit.figureRect && fit.shellRect && fit.figureRect.height < fit.shellRect.height - headH - 40) errors.push(label + ': card should fill the sidebar height (figure height ' + r3(fit.figureRect.height) + ' vs shell ' + r3(fit.shellRect.height) + ')')
    if (fit.figureRect && fit.figureRect.width < width - 45) errors.push(label + ': card should fill the sidebar width (figure width ' + r3(fit.figureRect.width) + ' in ' + String(width) + 'px pane)')
    if (width > 600 && fit.figureRect && fit.figureRect.width <= 600) errors.push(label + ': on a wide sidebar (' + String(width) + 'px) the panel must grow beyond 600px, got ' + r3(fit.figureRect.width))
  }
  checkFit('ready', r.fit, width)
  const km = sidebar.keyboardModes || {}
  const kmWant = { e: ['color', 10], q: ['digit', 10], w: ['candidate', 12] }
  for (const [k, [tool, opts]] of Object.entries(kmWant)) {
    const m = km[k] || {}
    if (m.active !== tool) errors.push('sidebar keys: pressing ' + k.toUpperCase() + ' should switch to ' + tool + ', got ' + JSON.stringify(m.active))
    if (m.options !== opts) errors.push('sidebar keys: pressing ' + k.toUpperCase() + ' should still show ' + String(opts) + ' option buttons (no hint state without selection), got ' + String(m.options))
    if (m.hint !== null) errors.push('sidebar keys: pressing ' + k.toUpperCase() + ' should not show a hint state, found ' + JSON.stringify(m.hint))
    if (m.selectedCount !== 0) errors.push('sidebar keys: switching tools before selecting a cell must not select anything, got ' + String(m.selectedCount))
  }
  for (const [k, m] of Object.entries(km)) {
    if (m && rt.height && Math.abs((m.toolbarHeight || 0) - rt.height) > 0.75) errors.push('sidebar keys: switching tools by ' + k.toUpperCase() + ' must keep the fixed toolbar height ' + r3(rt.height) + ', got ' + r3(m.toolbarHeight))
    const mg = m && m.optionsGrid ? m.optionsGrid : null
    if (mg && mg.rows !== (readyLarge ? 1 : 2)) errors.push('sidebar keys: ' + k.toUpperCase() + ' options should be in ' + String(readyLarge ? 1 : 2) + ' row(s), got ' + String(mg.rows))
  }
  notes.push('sidebar Q/W/E/R/A/S/D switch tool tabs even with no cell selected, keeping toolbar height constant; option buttons always visible (no hint states); mobile 40px tall, 5/6-col two-row grid (border 2×2), ≥44px wide; desktop 1 row')
  // The board must adapt to the limiting dimension: tall/wide panes fill height,
  // narrower panes fill width (while the other dimension stays inside the box).
  if (r.fit && width > 600 && r.fit.fillsHeight !== true) errors.push('ready: on a wide/short pane (' + String(width) + 'px wide) the board should fill the remaining height; fillsWidth=' + String(r.fit.fillsWidth) + ' fillsHeight=' + String(r.fit.fillsHeight) + ' drawn ' + JSON.stringify(r.fit.drawn) + ' content ' + JSON.stringify(r.fit.content))
  if (r.fit && width <= 420 && r.fit.fillsWidth !== true) errors.push('ready: on a narrow pane (' + String(width) + 'px wide) the board should fill the width; fillsWidth=' + String(r.fit.fillsWidth) + ' fillsHeight=' + String(r.fit.fillsHeight) + ' drawn ' + JSON.stringify(r.fit.drawn) + ' content ' + JSON.stringify(r.fit.content))
  const posts0 = r.posts || []
  const firstPost = posts0[0] || null
  if (!firstPost) errors.push('ready: no live-sync POST to /sudoku-board/sidebar')
  else {
    const st = firstPost.state || {}
    if (firstPost.sessionId !== 'sess-ui') errors.push('live sync: sessionId should be sess-ui, got ' + JSON.stringify(firstPost.sessionId))
    if (st.purpose !== 'live') errors.push('live sync: state.purpose should be live, got ' + JSON.stringify(st.purpose))
    if (st.stateId !== expected.stateId) errors.push('live sync: initial stateId ' + JSON.stringify(st.stateId) + ' ≠ seed ' + expected.stateId)
    if (st.edited !== false) errors.push('live sync: initial edited should be false, got ' + JSON.stringify(st.edited))
    if (st.originalTag !== expected.tag) errors.push('live sync: originalTag ' + JSON.stringify(st.originalTag) + ' ≠ ' + expected.tag)
    if (typeof st.valuesText !== 'string' || st.valuesText.length !== 81) errors.push('live sync: valuesText should be 81 chars')
    if (!st.values || st.values.r7c1 !== 1) errors.push('live sync: values.r7c1 should be 1')
    if (!st.candidates || JSON.stringify(st.candidates.r1c1) !== JSON.stringify([5, 7, 9])) errors.push('live sync: candidates.r1c1 should be [5,7,9]')
  }
  const sel = sidebar.select || {}
  if (sel.toolbar !== true) errors.push('select: toolbar did not appear after clicking a cell in the sidebar')
  checkFit('select', sel.fit, width)
  if (sel.fit && sel.fit.inside !== true) errors.push('select: board must stay inside its box after the toolbar opens')
  if (r.fit && sel.fit && r.fit.metaRect && sel.fit.metaRect && Math.abs(r.fit.metaRect.height - sel.fit.metaRect.height) > 0.75) errors.push('select: topbar height changed from ' + r3(r.fit.metaRect.height) + ' to ' + r3(sel.fit.metaRect.height) + ' after selecting a cell (fixed feedback row should keep it stable)')
  if (sel.defaultOptions !== 12) errors.push('select: candidate tool (explicit W) should expose 9 candidates + 全标 + clear + 只删, got ' + String(sel.defaultOptions))
  if (!sel.candidateActive) errors.push('select: candidate tab should be active after pressing W')
  if (sel.optionsBeforeTabs !== true) errors.push('select: options row must be above the function tabs in the sidebar toolbar')
  if (typeof sel.selectedText !== 'string' || !sel.selectedText.includes('r5c1')) errors.push('select: selected info should name r5c1, got ' + JSON.stringify(sel.selectedText))
  const largeToolbar = width >= 480
  if (sel.toolbarSize !== (largeToolbar ? 'large' : 'small')) errors.push('select: toolbar size should be ' + (largeToolbar ? 'large' : 'small') + ' in a ' + String(width) + 'px pane, got ' + JSON.stringify(sel.toolbarSize))
  if (largeToolbar) {
    if (!sel.optionRect || sel.optionRect.height < 34) errors.push('select: desktop/large toolbar digit buttons should be at least 34px tall (bigger controls), got ' + JSON.stringify(sel.optionRect))
    if (!sel.tabRect || sel.tabRect.height < 30) errors.push('select: large toolbar tabs should be at least 30px tall, got ' + JSON.stringify(sel.tabRect))
    if (!sel.resetRect || sel.resetRect.height < 28) errors.push('select: large toolbar reset should be at least 28px tall, got ' + JSON.stringify(sel.resetRect))
  } else {
    if (!sel.optionRect || Math.abs(sel.optionRect.height - 40) > 1) errors.push('select: mobile/compact toolbar digit buttons should be 40px tall (bigger tap target), got ' + JSON.stringify(sel.optionRect && sel.optionRect.height))
    if (!sel.tabRect || Math.abs(sel.tabRect.height - 26) > 1) errors.push('select: compact toolbar tabs should be 26px tall, got ' + JSON.stringify(sel.tabRect && sel.tabRect.height))
  }
  // Grid/wrap geometry of the option buttons: desktop one row; mobile two rows
  // with big buttons (digits 5×2, colours 5/6 per row, borders 2×2) inside the
  // fixed-height options area.
  const grid = sel.optionsGrid || {}
  if (!grid.area || !Array.isArray(grid.items)) errors.push('select: missing options grid measurement')
  else {
    const wantRows = largeToolbar ? 1 : 2
    if (grid.rows !== wantRows) errors.push('select: options should be laid out in ' + String(wantRows) + ' row(s), got ' + String(grid.rows) + ' (row tops ' + JSON.stringify(grid.rowTops) + ')')
    if (!largeToolbar) {
      if (Math.abs(grid.area.height - 86) > 1) errors.push('select: mobile options area should be 86px tall (2×40px + 6px gap), got ' + r3(grid.area.height))
      if (grid.minWidth < 44) errors.push('select: mobile digit buttons should be at least ~44px wide (easy to tap), min width ' + r3(grid.minWidth))
      if (grid.maxHeight > 41) errors.push('select: mobile option buttons exceeded 40px height: ' + r3(grid.maxHeight))
    } else {
      if (Math.abs(grid.area.height - 36) > 1) errors.push('select: large options area should be 36px tall, got ' + r3(grid.area.height))
    }
    for (const it of grid.items) {
      if (it.top < grid.area.top - 0.75 || it.bottom > grid.area.bottom + 0.75 || it.left < grid.area.left - 0.75 || it.right > grid.area.right + 0.75) {
        errors.push('select: option ' + JSON.stringify(it.key) + ' escapes the options area: item ' + JSON.stringify({ top: it.top, bottom: it.bottom, left: it.left, right: it.right }) + ' area ' + JSON.stringify({ top: grid.area.top, bottom: grid.area.bottom, left: grid.area.left, right: grid.area.right }))
        break
      }
    }
  }
  if (!sel.infoRect || sel.infoRect.height < 24) errors.push('select: toolbar selected-info row missing/too small, got ' + JSON.stringify(sel.infoRect))
  // Selecting vs no selection must not resize the board (fixed-height toolbar rows).
  if (r.fit && sel.fit && r.fit.drawn && sel.fit.drawn) {
    if (Math.abs(r.fit.drawn.width - sel.fit.drawn.width) > 0.75 || Math.abs(r.fit.drawn.height - sel.fit.drawn.height) > 0.75) {
      errors.push('select: selecting a cell must not change the board size (toolbar rows are fixed-height); no-selection drawn ' + JSON.stringify(r.fit.drawn) + ' vs selected ' + JSON.stringify(sel.fit.drawn))
    }
    if (Math.abs((rt.height || 0) - (sel.toolbarHeight || 0)) > 0.75) errors.push('select: toolbar height must stay ' + r3(rt.height) + ' when a cell is selected, got ' + r3(sel.toolbarHeight))
  }
  // Tool switching must not resize the board or the toolbar.
  const ms = sidebar.modeSwitch || []
  if (ms.length !== 4) errors.push('mode switch: expected 4 tools (digit/color/border/candidate), got ' + String(ms.length))
  const expectedOptions = { digit: 10, color: 10, border: 4, candidate: 12 }
  for (const m of ms) {
    if (m.active !== 'true') errors.push('mode switch: tab ' + m.mode + ' should become active after clicking it')
    if (m.options !== expectedOptions[m.mode]) errors.push('mode switch ' + m.mode + ': expected ' + String(expectedOptions[m.mode]) + ' options, got ' + String(m.options))
    if (!m.fit) { errors.push('mode switch ' + m.mode + ': missing fit measurement'); continue }
    const go = m.optionsGrid || {}
    if (!largeToolbar) {
      if (go.rows !== 2) errors.push('mode switch ' + m.mode + ': mobile options should wrap into 2 rows, got ' + String(go.rows) + ' (row tops ' + JSON.stringify(go.rowTops) + ')')
      if (go.minWidth < 44) errors.push('mode switch ' + m.mode + ': mobile option buttons too narrow (' + r3(go.minWidth) + 'px)')
      if (go.maxHeight > 41) errors.push('mode switch ' + m.mode + ': mobile option button too short/tall (' + r3(go.maxHeight) + 'px)')
      if (go.area && Math.abs(go.area.height - 86) > 1) errors.push('mode switch ' + m.mode + ': mobile options area height changed to ' + r3(go.area.height))
      const wantCols = m.mode === 'border' ? '2' : (m.mode === 'candidate' ? '6' : '5')
      if (go.cols !== wantCols) errors.push('mode switch ' + m.mode + ': mobile options should use ' + wantCols + ' columns, got ' + JSON.stringify(go.cols))
    } else {
      if (go.rows !== 1) errors.push('mode switch ' + m.mode + ': large options should stay on 1 row, got ' + String(go.rows))
    }
    if (go.area && Array.isArray(go.items)) {
      const outside = go.items.find((it) => it.top < go.area.top - 0.75 || it.bottom > go.area.bottom + 0.75 || it.left < go.area.left - 0.75 || it.right > go.area.right + 0.75)
      if (outside) errors.push('mode switch ' + m.mode + ': option ' + JSON.stringify(outside.key) + ' escapes the options area')
    }
    if (m.fit.overflowY === true || m.fit.overflowX === true) errors.push('mode switch ' + m.mode + ': sidebar pane overflowed after switching tools')
    if (m.fit.inside !== true) errors.push('mode switch ' + m.mode + ': board escapes its box after switching tools')
    if (!m.fit.fillsWidth && !m.fit.fillsHeight) errors.push('mode switch ' + m.mode + ': board must keep filling a limiting dimension')
    if (sel.fit && sel.fit.drawn && m.fit.drawn && (Math.abs(m.fit.drawn.width - sel.fit.drawn.width) > 0.75 || Math.abs(m.fit.drawn.height - sel.fit.drawn.height) > 0.75)) {
      errors.push('mode switch ' + m.mode + ': switching tools must NOT resize the board; candidate drawn ' + JSON.stringify(sel.fit.drawn) + ' vs ' + m.mode + ' drawn ' + JSON.stringify(m.fit.drawn))
    }
    if (Math.abs((m.toolbarHeight || 0) - (sel.toolbarHeight || 0)) > 0.75) {
      errors.push('mode switch ' + m.mode + ': toolbar height changed from ' + r3(sel.toolbarHeight) + ' to ' + r3(m.toolbarHeight) + ' (rows must be fixed-height; note=' + JSON.stringify(m.note && m.note.slice(0, 24)) + ')')
    }
  }
  const cand = sidebar.candidate || {}
  if (!cand.post) errors.push('candidate: no live-sync POST after toggling candidate 4')
  else {
    const st = cand.post.state || {}
    if (st.edited !== true) errors.push('candidate: live state should be edited=true after toggling candidate 4')
    if (st.stateId === expected.stateId) errors.push('candidate: live stateId should change after editing')
    if (!st.candidates || JSON.stringify(st.candidates.r5c1) !== JSON.stringify([4])) errors.push('candidate: live candidates.r5c1 should be [4], got ' + JSON.stringify(st.candidates && st.candidates.r5c1))
    if (st.values && st.values.r5c1 !== undefined) errors.push('candidate: r5c1 should still have no value')
  }
  const color = sidebar.color || {}
  if (color.options !== 10) errors.push('color: sidebar colour tool should expose 9 swatches + 无色, got ' + String(color.options))
  if (JSON.stringify(color.swatches) !== JSON.stringify(['color:b', 'color:m', 'color:d', 'color:o', 'color:y', 'color:r', 'color:p', 'color:e', 'color:l'])) {
    errors.push('color: swatches should be the nine standard colours, got ' + JSON.stringify(color.swatches))
  }
  if (!color.post) errors.push('color: no live-sync POST after painting purple')
  else {
    const st = color.post.state || {}
    if (!st.colors || st.colors.r5c1 !== 'purple') errors.push('color: live colors.r5c1 should be purple, got ' + JSON.stringify(st.colors && st.colors.r5c1))
    if (st.stateId === (cand.post && cand.post.state && cand.post.state.stateId)) errors.push('color: live stateId should change after painting')
  }
  const rec = sidebar.record || {}
  if (rec.feedback !== '已插入「记录」tag ✓ · 已同步当前盘（其他设备侧栏会自动跟随）') errors.push('record: feedback should confirm insertion + 已同步当前盘, got ' + JSON.stringify(rec.feedback))
  if (rec.tagVisible !== false || rec.metaHasTag === true) errors.push('record: @tag chip must still be hidden in the sidebar topbar after 记录; visible=' + String(rec.tagVisible) + ' metaHasTag=' + String(rec.metaHasTag))
  if (rec.fit && !String(rec.fit.noteText || '').includes('已插入')) errors.push('record: tag feedback should appear in the fixed toolbar note row (no empty topbar row), got note text ' + JSON.stringify(rec.fit && rec.fit.noteText))
  checkFit('record', rec.fit, width)
  if (sel.fit && rec.fit && sel.fit.drawn && rec.fit.drawn && (Math.abs(sel.fit.drawn.width - rec.fit.drawn.width) > 0.75 || Math.abs(sel.fit.drawn.height - rec.fit.drawn.height) > 0.75)) {
    errors.push('record: clicking 记录 (feedback appears) must NOT resize the board; before ' + JSON.stringify(sel.fit.drawn) + ' after ' + JSON.stringify(rec.fit.drawn))
  }
  if (r.fit && rec.fit && r.fit.metaRect && rec.fit.metaRect && Math.abs(r.fit.metaRect.height - rec.fit.metaRect.height) > 0.75) errors.push('record: topbar height changed after 记录 feedback appeared (' + r3(r.fit.metaRect.height) + ' → ' + r3(rec.fit.metaRect.height) + ')')
  if (!/^@MaEw#[0-9a-f]{8}$/.test(rec.tag || '')) errors.push('record: displayed tag invalid: ' + JSON.stringify(rec.tag))
  if (rec.tag === expected.tag) errors.push('record: displayed tag should differ from seed tag after edits')
  const inserted = rec.inserted || []
  if (inserted.length !== 1) errors.push('record: expected 1 inserted reference, got ' + String(inserted.length))
  else {
    if (inserted[0].via !== 'reference') errors.push('record: expected reference insertion, got via=' + JSON.stringify(inserted[0].via))
    if (inserted[0].ref !== rec.tag + ':record') errors.push('record: inserted ref ' + JSON.stringify(inserted[0].ref) + ' ≠ ' + JSON.stringify(rec.tag + ':record'))
    if (inserted[0].label !== 'MaEw#' + String(rec.tag || '').split('#')[1] + ' · 记录') errors.push('record: inserted label should be "MaEw#<id> · 记录", got ' + JSON.stringify(inserted[0].label))
  }
  const snaps = rec.snapshots || []
  if (snaps.length !== 1) errors.push('record: expected 1 saved snapshot, got ' + String(snaps.length))
  else {
    const snap = snaps[0].snapshot || {}
    if (snap.edited !== true) errors.push('record: snapshot.edited should be true')
    if (snap.originalTag !== expected.tag) errors.push('record: snapshot.originalTag ' + JSON.stringify(snap.originalTag) + ' ≠ ' + expected.tag)
    if (!snap.colors || snap.colors.r5c1 !== 'purple') errors.push('record: snapshot.colors.r5c1 should be purple')
    if (!snap.candidates || !Array.isArray(snap.candidates.r5c1) || snap.candidates.r5c1.indexOf(4) < 0) errors.push('record: snapshot.candidates.r5c1 should include 4')
    if (rec.tag && snap.tag !== rec.tag) errors.push('record: snapshot.tag ' + JSON.stringify(snap.tag) + ' ≠ displayed ' + JSON.stringify(rec.tag))
    if (snaps[0].stateId !== String(rec.tag || '').split('#')[1]) errors.push('record: saved snapshot stateId should match displayed tag')
  }
  const ao = sidebar.afterOutside || {}
  if (ao.toolbar !== true) errors.push('after outside click: the sidebar toolbar must remain visible (always-on editor, unlike chat focus/hover), got ' + JSON.stringify(ao.toolbar))
  if (ao.hint) errors.push('after outside click: option buttons should stay visible without any hint state, found hint ' + JSON.stringify(ao.hint))
  if (ao.options !== 10) errors.push('after outside click: option buttons (current 颜色 tool: 9 swatches + 无色) should remain visible when selection is cleared, got ' + String(ao.options))
  if (ao.selectedCount !== 0) errors.push('after outside click: selection highlight should clear, got ' + String(ao.selectedCount))
  var aoGrid = ao.optionsGrid || {}
  if (aoGrid.rows !== (readyLarge ? 1 : 2)) errors.push('after outside click: options should be laid out in ' + String(readyLarge ? 1 : 2) + ' row(s), got ' + String(aoGrid.rows))
  if (ao.tagVisible !== false || ao.metaHasTag === true) errors.push('after outside click: @tag chip must stay hidden in the sidebar topbar')
  checkFit('after outside click', ao.fit, width)
  if (sel.fit && ao.fit && sel.fit.drawn && ao.fit.drawn && (Math.abs(sel.fit.drawn.width - ao.fit.drawn.width) > 0.75 || Math.abs(sel.fit.drawn.height - ao.fit.drawn.height) > 0.75)) errors.push('after outside click: board size should stay unchanged')
  if (r.fit && ao.fit && r.fit.metaRect && ao.fit.metaRect && Math.abs(r.fit.metaRect.height - ao.fit.metaRect.height) > 0.75) errors.push('after outside click: topbar height should stay fixed with the feedback row')
  // Touch long-press (Phase 0): one-shot selection (多选 stays OFF), long-press drag paints
  // a 2-cell path, candidate 4 toggles on both, Backspace clears both, touching outside
  // KEEPS the 2-cell selection while 多选 stays OFF.
  const ts = sidebar.touchSelection || {}
  const tsCells = (snap) => (snap && Array.isArray(snap.cells) ? snap.cells.slice().sort() : [])
  if (!ts.long || ts.long.count !== 1 || JSON.stringify(tsCells(ts.long)) !== JSON.stringify(['r4c6']) || ts.long.multi !== 'false' || ts.long.multiPressed !== 'false') errors.push('touch multi: long touch on r4c6 should be a one-shot selection (1 cell, 多选 OFF, trailing tap suppressed), got ' + JSON.stringify(ts.long))
  if (!ts.added || ts.added.count !== 2 || JSON.stringify(tsCells(ts.added)) !== JSON.stringify(['r4c6', 'r4c7']) || !String(ts.added.text || '').includes('已选 2 格') || ts.added.multiPressed !== 'false' || ts.added.multi !== 'true') errors.push('touch multi: long-press r4c6 then drag to r4c7 should paint a 2-cell path (已选 2 格, 多选 OFF), got ' + JSON.stringify(ts.added))
  if (!Array.isArray(ts.candidates) || ts.candidates.some((v) => v !== true)) errors.push('touch multi: pressing 4 should add candidate 4 to both selected cells, got ' + JSON.stringify(ts.candidates))
  if (!Array.isArray(ts.cleared) || ts.cleared.some((v) => v !== true)) errors.push('touch multi: Backspace should clear candidate 4 from both selected cells, got ' + JSON.stringify(ts.cleared))
  if (!ts.afterOutside || ts.afterOutside.count !== 2 || ts.afterOutside.multi !== 'true' || ts.afterOutside.multiPressed !== 'false' || JSON.stringify(tsCells(ts.afterOutside)) !== JSON.stringify(['r4c6', 'r4c7'])) errors.push('touch multi: a 2-cell one-shot selection is persistent selection state — touching outside must KEEP the 2 cells with 多选 still OFF, got ' + JSON.stringify(ts.afterOutside))
  if (sidebar.pinAfterScroll !== 0) errors.push('pin: sidebar board must never pin; found ' + String(sidebar.pinAfterScroll) + ' overlay(s) after scrolling')
  const err = sidebar.errorFlow || {}
  if (err.errorShown !== true) errors.push('error state: failed current-card fetch should show [data-sb-sidebar="error"]')
  if (err.hasRetry !== true) errors.push('error state: retry button missing')
  if (err.readyAfterRetry !== 'ready') errors.push('error state: retry should reload the card, got ' + JSON.stringify(err.readyAfterRetry))
  if (err.retryErrorText) errors.push('error state: after retry still showing error: ' + err.retryErrorText)
  for (const e of (sidebar.errors || [])) errors.push('window.__errors: ' + e)
  for (const e of (cdpErrors || [])) errors.push('CDP: ' + e)
  notes.push('ready card in ' + String(width) + 'px pane filling the pane; @tag hidden in topbar; action buttons ' + (width >= 480 ? '32px large' : '24px compact') + '; topbar/board size stable across selection/tools/feedback; always-visible toolbar; live sync ✓; candidate+purple+record ✓; toolbar persists after outside click; touch long-press multi-select + batch keys ✓; no pin')
  return makeResult('sidebar', 'right-sidebar editor (' + String(width) + 'px)', errors, notes.join('; '))
}

/**
 * Sticky-board check: in a scrollable transcript with two cards under a fake
 * 56px topbar/whale layer (z-index 2147482999), scrolling the latest board
 * past the top pins ONE editable board overlay in a body portal at z-index
 * 2147483000 (latest card only; older card never pins). The top-right collapse
 * button and the collapsed floating button both use the exact mobile DSH
 * whale-button style (34×34, 10px radius, module-platform fill, 1px border-l2,
 * primary colour, 0 1px 6px rgba(0,0,0,.25) shadow, 20px solid currentColor
 * Sudoku icon), stay above the topbar, can be dragged over it (3px threshold,
 * 4..vw-38 / 4..vh-38 clamp, persisted anchor), and the expanded panel can be
 * dragged by its surface too. The pinned board itself is editable in place:
 * tapping a cell opens the same default-candidate toolbar (options above
 * tabs), editing a candidate updates the tag/已改 badge, and 记录 saves an
 * edited snapshot and inserts @id#stateId:record without scrolling/jumping.
 * Scrolling back unpins and the card keeps the edits; scrolling past again
 * re-pins at the dragged anchor; scrolling back again unpins.
 */
export function checkPin({ expected, pin, cdpErrors }) {
  const errors = []
  const notes = []
  if (!pin) return makeResult('pin', 'latest board sticky pin', ['no sticky pin capture'], '')
  if (pin.error) errors.push('pin script: ' + pin.error)
  if (pin.cards !== 2) errors.push('pin: expected 2 cards in the scroller, got ' + String(pin.cards))
  const base = pin.baseline || {}
  const topbarZ = Number(base.topbarZ || 0)
  // Matches the remote-web-ui mobile whale button (#dshRemoteWhale).
  const MIN_Z = 2147483000
  if (!base.topbar) errors.push('baseline: fake DSH topbar/whale layer missing from the pin fixture')
  if (topbarZ !== 2147482999) errors.push('baseline: fake topbar/whale z-index should be 2147482999, got ' + String(topbarZ))
  if (base.pins !== 0 || base.minis !== 0) errors.push('baseline: expected no pinned board/mini at scrollTop=0, got pins=' + String(base.pins) + ' mini=' + String(base.minis))
  if (base.latestVisibility !== 'visible' || base.olderVisibility !== 'visible') {
    errors.push('baseline: both boards should be visible, got latest=' + String(base.latestVisibility) + ' older=' + String(base.olderVisibility))
  }
  const sameStyle = (a, b) => Boolean(a && b
    && a.borderRadius === b.borderRadius && a.backgroundColor === b.backgroundColor
    && a.borderTopWidth === b.borderTopWidth && a.borderTopColor === b.borderTopColor
    && a.boxShadow === b.boxShadow && a.color === b.color)
  const checkWhaleButtonStyle = (label, style, rect, iconRect) => {
    if (!style) { errors.push(label + ': button style missing'); return }
    if (style.borderRadius !== '10px') errors.push(label + ': radius should be 10px like the mobile DSH whale button, got ' + JSON.stringify(style.borderRadius))
    if (style.backgroundColor !== 'rgb(255, 255, 255)') errors.push(label + ': background should be module-platform (#fff in fixture) like the mobile DSH whale button, got ' + JSON.stringify(style.backgroundColor))
    if (style.borderTopWidth !== '1px') errors.push(label + ': border should be 1px like the mobile DSH whale button, got ' + JSON.stringify(style.borderTopWidth))
    if (style.borderTopColor !== 'rgba(0, 0, 0, 0.12)') errors.push(label + ': border colour should be border-l2 like the mobile DSH whale button, got ' + JSON.stringify(style.borderTopColor))
    if (!/rgba\(0, 0, 0, 0\.25\) 0px 1px 6px/.test(String(style.boxShadow))) errors.push(label + ': shadow should be 0 1px 6px rgba(0,0,0,.25) like the mobile DSH whale button, got ' + JSON.stringify(style.boxShadow))
    if (style.color !== 'rgb(27, 34, 48)') errors.push(label + ': colour should be label-primary like the mobile DSH whale button, got ' + JSON.stringify(style.color))
    if (!rect || Math.abs(rect.width - 34) > 1 || Math.abs(rect.height - 34) > 1) errors.push(label + ': should be 34×34 like the mobile DSH whale button, got ' + r3(rect && rect.width) + '×' + r3(rect && rect.height))
    if (!iconRect || Math.abs(iconRect.width - 20) > 0.6 || Math.abs(iconRect.height - 20) > 0.6) errors.push(label + ': solid Sudoku icon should be 20px like the whale svg width, got ' + r3(iconRect && iconRect.width) + '×' + r3(iconRect && iconRect.height))
  }
  const p = pin.pinned || {}
  const r = p.rect || {}
  const sc = p.scroller || {}
  const vp = p.viewport || {}
  if (p.count !== 1) errors.push('pinned: expected exactly 1 pinned board overlay (latest card only), got ' + String(p.count))
  else {
    if (p.miniCount !== 0) errors.push('pinned: mini button should not be shown while expanded, got ' + String(p.miniCount))
    if (p.ariaLabel !== '置顶盘面') errors.push('pinned: overlay aria-label should be 置顶盘面, got ' + JSON.stringify(p.ariaLabel))
    if (typeof p.text !== 'string' || p.text.includes('取消固定') || p.text.includes('置顶 ·') || p.text.includes('收起盘面')) {
      errors.push('pinned: overlay should have no header/取消固定 text, got ' + JSON.stringify(p.text && p.text.slice(0, 100)))
    }
    if (p.svgCount !== 1) errors.push('pinned: overlay board should contain one board svg, got ' + String(p.svgCount))
    if (p.hasUnpin !== false) errors.push('pinned: the old 取消固定 [data-sb-unpin] control should be gone')
    if (p.actions !== 3) errors.push('pinned: overlay should expose the 3 tag buttons directly (记录/分析/提示, no second-level menu), got ' + String(p.actions))
    if (p.zoomControls !== 2) errors.push('pinned: overlay should expose zoom − / + controls, got ' + String(p.zoomControls))
    if (p.zoomPercent !== '100%') errors.push('pinned: default zoom should read 100%, got ' + JSON.stringify(p.zoomPercent))
    if (p.parentIsBody !== true) errors.push('pinned: board overlay should be portaled to document.body (top layer), parent=' + JSON.stringify(p.parentTag))
    if (!(p.zIndex >= MIN_Z) || !(p.zIndex > topbarZ)) errors.push('pinned: overlay z-index ' + String(p.zIndex) + ' must be at least ' + String(MIN_Z) + ' and above the topbar/whale layer (z=' + String(topbarZ) + '); got ' + String(p.zIndex))
    if (p.overlapsTopbar !== true) errors.push('pinned: default pinned panel should overlap the topbar/whale area in this fixture, got rect.top ' + r3(r.top))
    if (p.hasToggle !== true || !String(p.toggleLabel || '').includes('收起')) {
      errors.push('pinned: top-right toggle should be an icon button labelled 收起盘面, got ' + JSON.stringify(p.toggleLabel))
    }
    if (p.toggleIconSvgCount < 1) errors.push('pinned: collapse toggle should contain the Sudoku icon svg, got ' + String(p.toggleIconSvgCount))
    if (p.toggleText !== null && String(p.toggleText).trim() !== '') errors.push('pinned: collapse toggle should be icon-only, got visible text ' + JSON.stringify(p.toggleText))
    checkWhaleButtonStyle('pinned', p.toggleStyle, p.toggleRect, p.toggleIconRect)
    const tr = p.toggleRect || {}
    if (!p.toggleRect) errors.push('pinned: collapse toggle has no rect')
    else {
      if (tr.left < r.left - 0.5 || tr.top < r.top - 0.5 || tr.right > r.right + 0.5 || tr.bottom > r.bottom + 0.5) {
        errors.push('pinned: collapse icon button should stay inside the overlay, got ' + JSON.stringify(tr) + ' vs overlay ' + JSON.stringify(r))
      }
      if (r.right - tr.right > 16 || tr.top - r.top > 16) {
        errors.push('pinned: collapse icon button should float at the overlay top-right corner (inset right ' + r3(r.right - tr.right) + ', top ' + r3(tr.top - r.top) + ')')
      }
      if (Math.abs(tr.right - r.right) > 0.75 || Math.abs(tr.top - r.top) > 0.75) {
        errors.push('pinned: collapse button should sit exactly at the overlay top-right corner so collapse/expand does not move the button; got toggle top-right (' + r3(tr.right) + ',' + r3(tr.top) + ') vs overlay (' + r3(r.right) + ',' + r3(r.top) + ')')
      }
      if (!(tr.left >= r.left + r.width * 0.55) || !(tr.top <= r.top + r.height * 0.25)) {
        errors.push('pinned: collapse icon button should sit at the overlay top-right corner, got ' + JSON.stringify(tr))
      }
      // The header strip keeps the 34px whale button above the grid: it must never
      // cover a Sudoku cell (the old top:0/right:0 overlay covered the top-right cell).
      if (p.headCount !== 1) errors.push('pinned: expected one header strip ([data-sb-pin-head]) above the board so the top-right button does not cover cells, got ' + String(p.headCount))
      if (!/编号/.test(String(p.headTitle || ''))) errors.push('pinned: header strip should label the puzzle id, got ' + JSON.stringify(p.headTitle))
      if (p.toggleOverlapsCells !== false) errors.push('pinned: the top-right collapse button must not cover any Sudoku cell (e.g. r1c9/r1c1), overlaps=' + String(p.toggleOverlapsCells))
      if (!p.boardRect || !p.toggleRect || p.toggleRect.bottom > p.boardRect.top + 0.5) {
        errors.push('pinned: the board must start below the collapse button (header strip), got toggle bottom ' + r3(p.toggleRect && p.toggleRect.bottom) + ' vs board top ' + r3(p.boardRect && p.boardRect.top))
      }
    }
    if (Math.abs(r.top - (sc.top + 6)) > 2) errors.push('pinned: default board top ' + r3(r.top) + ' should sit at scrollport top+6 ' + r3(sc.top + 6))
    if (r.left < sc.left - 0.5) errors.push('pinned: overlay left ' + r3(r.left) + ' escapes scrollport left ' + r3(sc.left))
    if (r.right > sc.right + 0.5) errors.push('pinned: overlay right ' + r3(r.right) + ' escapes scrollport right ' + r3(sc.right))
    if (r.bottom > sc.bottom + 0.5) errors.push('pinned: overlay bottom ' + r3(r.bottom) + ' escapes scrollport bottom ' + r3(sc.bottom))
    if (r.bottom > (vp.height || 0) + 0.5) errors.push('pinned: overlay bottom ' + r3(r.bottom) + ' outside viewport height ' + String(vp.height))
    if (!(r.width >= 200) || r.width > 421) errors.push('pinned: overlay width ' + r3(r.width) + ' outside 200..420')
    if (r.height > (sc.height || 0) * 0.62) errors.push('pinned: overlay height ' + r3(r.height) + ' covers too much of the ' + r3(sc.height) + 'px scrollport')
    if (p.latestVisibility !== 'hidden') errors.push('pinned: the latest in-flow board should be hidden while its overlay is shown, got ' + JSON.stringify(p.latestVisibility))
    if (p.olderVisibility !== 'visible') errors.push('pinned: older card board should stay visible / unpinned, got ' + JSON.stringify(p.olderVisibility))
    if (p.toolbarCount !== 0) errors.push('pinned: in-flow toolbar should be hidden while pinned, got ' + String(p.toolbarCount))
    if (p.pinInCards !== false) errors.push('pinned: overlay must live outside [data-sb-card] (portaled), got inside=' + JSON.stringify(p.pinInCards))
    notes.push('expanded editable board ' + r3(r.width) + '×' + r3(r.height) + ' in body portal z' + String(p.zIndex) + ' above topbar/whale z' + String(topbarZ) + '; whale-style 34px Sudoku button ×2; header strip ' + r3(p.boardRect && p.toggleRect ? p.boardRect.top - p.toggleRect.bottom : 0) + 'px below button, no cell overlap')
  }
  const c = pin.collapsed || {}
  if (c.pinCount !== 0) errors.push('collapse: expanded board overlay should disappear when shrunk, got ' + String(c.pinCount))
  if (c.miniCount !== 1) errors.push('collapse: expected exactly 1 floating mini icon button, got ' + String(c.miniCount))
  else {
    if (c.latestVisibility !== 'hidden') errors.push('collapse: latest in-flow board should stay hidden while pinned/mini, got ' + JSON.stringify(c.latestVisibility))
    if (c.olderVisibility !== 'visible') errors.push('collapse: older card board should stay visible, got ' + JSON.stringify(c.olderVisibility))
    if (c.toolbarCount !== 0) errors.push('collapse: in-flow toolbar should stay hidden, got ' + String(c.toolbarCount))
    if (c.miniInCards !== false) errors.push('collapse: mini button must live outside [data-sb-card], got inside=' + JSON.stringify(c.miniInCards))
    if (typeof c.text !== 'string' || c.text.trim() !== '') errors.push('collapse: mini control should be icon-only, got visible text ' + JSON.stringify(c.text))
    if (!String(c.buttonLabel || '').includes('展开')) errors.push('collapse: mini icon button should be labelled 展开盘面, got ' + JSON.stringify(c.buttonLabel))
    if (c.iconSvgCount < 1) errors.push('collapse: mini icon button should contain the Sudoku icon svg, got ' + String(c.iconSvgCount))
    if (c.parentIsBody !== true) errors.push('collapse: mini button should be portaled to document.body, got ' + JSON.stringify(c.parentIsBody))
    if (!(c.zIndex >= MIN_Z) || !(c.zIndex > topbarZ)) errors.push('collapse: mini z-index ' + String(c.zIndex) + ' must be at least ' + String(MIN_Z) + ' and beat the topbar/whale layer z=' + String(topbarZ))
    if (!c.hit || c.hit.inside !== true) errors.push('collapse: mini button should be the top hit target at its center, got ' + JSON.stringify(c.hit))
    checkWhaleButtonStyle('collapse', c.buttonStyle, c.rect, c.iconRect)
    if (!sameStyle(c.buttonStyle, p.toggleStyle)) errors.push('collapse: mini button style should be byte-for-byte identical to the expanded toggle style (size/radius/bg/border/shadow/colour): toggle=' + JSON.stringify(p.toggleStyle) + ' mini=' + JSON.stringify(c.buttonStyle))
    const mr = c.rect || {}
    if (mr.left < sc.left - 0.5 || mr.top < sc.top - 0.5 || mr.right > sc.right + 0.5 || mr.bottom > sc.bottom + 0.5) {
      errors.push('collapse: mini icon button escapes the scrollport, got ' + JSON.stringify(mr) + ' vs ' + JSON.stringify(sc))
    }
    if (Math.abs(mr.top - r.top) > 2 || Math.abs(mr.right - r.right) > 2) {
      errors.push('collapse: mini icon button should sit at the expanded board\'s top-right (mini top ' + r3(mr.top) + ', right ' + r3(mr.right) + ' vs board top ' + r3(r.top) + ', right ' + r3(r.right) + ')')
    }
    const ctr = c.toggleRectBefore || p.toggleRect || {}
    if (!c.rect || !ctr || Math.abs(c.rect.left - ctr.left) > 0.75 || Math.abs(c.rect.top - ctr.top) > 0.75) {
      errors.push('collapse: the floating button must appear at the exact previous collapse-button position (no jump); toggle was ' + JSON.stringify(ctr) + ', mini is ' + JSON.stringify(c.rect))
    }
    notes.push('collapsed to identical 34px DSH whale-style Sudoku button; latest board hidden, older visible')
  }
  const dm = pin.dragMini || {}
  const dmr = dm.rect || {}
  if (dm.pinCount !== 0 || dm.miniCount !== 1) errors.push('drag mini: dragging should keep it collapsed (pin=' + String(dm.pinCount) + ', mini=' + String(dm.miniCount) + ')')
  if (Math.abs(dmr.left - 64) > 1.5 || Math.abs(dmr.top - 8) > 1.5) errors.push('drag mini: button should land at (64, 8), got ' + JSON.stringify(dmr))
  if (dm.overlapsTopbar !== true) errors.push('drag mini: dragged button at y=8 should overlap the topbar area, got top ' + r3(dmr.top))
  if (!dm.hit || dm.hit.inside !== true) errors.push('drag mini: dragged button over the topbar should be the top hit target, got ' + JSON.stringify(dm.hit))
  if (dm.parentIsBody !== true) errors.push('drag mini: dragged button should remain in the body portal')
  if (!(dm.zIndex >= MIN_Z) || !(dm.zIndex > topbarZ)) errors.push('drag mini: z-index ' + String(dm.zIndex) + ' must stay at/above the topbar/whale layer z=' + String(topbarZ))
  if (!dm.savedAnchor || Math.abs(dm.savedAnchor.x - 98) > 1.5 || Math.abs(dm.savedAnchor.y - 8) > 1.5) errors.push('drag mini: anchor ' + JSON.stringify(dm.savedAnchor) + ' should persist at {x:98,y:8} (button left 64 + 34)')
  if (dm.latestVisibility !== 'hidden' || dm.olderVisibility !== 'visible') errors.push('drag mini: visibility should stay hidden(latest)/visible(older), got ' + JSON.stringify({ latest: dm.latestVisibility, older: dm.olderVisibility }))
  notes.push('floating button dragged to (64,8) over the topbar/whale layer (3px threshold), hit/above it, anchor persisted')
  const em = pin.expandedFromMini || {}
  const emr = em.rect || {}
  if (em.pinCount !== 1 || em.miniCount !== 0) errors.push('expand from dragged mini: expected the board overlay back (pin=' + String(em.pinCount) + ', mini=' + String(em.miniCount) + ')')
  if (em.parentIsBody !== true) errors.push('expand: panel should stay portaled to document.body')
  if (!(em.zIndex >= MIN_Z) || !(em.zIndex > topbarZ)) errors.push('expand: panel z-index ' + String(em.zIndex) + ' must stay at/above the topbar/whale layer z=' + String(topbarZ))
  if (em.overlapsTopbar !== true) errors.push('expand: panel expanded from the dragged button should overlap the topbar, got top ' + r3(emr.top))
  if (!(Math.abs(emr.top - 8) <= 1.5)) errors.push('expand: panel top should stay at the dragged anchor y=8, got ' + r3(emr.top))
  if (!em.hitAtToggle || em.hitAtToggle.inside !== true) errors.push('expand: the top-right toggle over the topbar should be the top hit target (above the whale layer), got ' + JSON.stringify(em.hitAtToggle))
  if (!em.toggleRect || !em.rect || Math.abs(em.toggleRect.right - em.rect.right) > 0.75 || Math.abs(em.toggleRect.top - em.rect.top) > 0.75) {
    errors.push('expand: the collapse button must sit at the expanded overlay\'s exact top-right corner (same anchor as the floating button); overlay ' + JSON.stringify(em.rect) + ', toggle ' + JSON.stringify(em.toggleRect))
  }
  if (em.latestVisibility !== 'hidden') errors.push('expand: latest in-flow board should stay hidden, got ' + JSON.stringify(em.latestVisibility))
  notes.push('expanded from dragged button above the topbar/whale layer; top-right toggle hit-tests above it')
  const pd = pin.panelDragged || {}
  const pdr = pd.rect || {}
  if (pd.pinCount !== 1 || pd.miniCount !== 0) errors.push('drag panel: dragging the board should keep it expanded (pin=' + String(pd.pinCount) + ', mini=' + String(pd.miniCount) + ')')
  if (!pd.expected || !pd.rect) errors.push('drag panel: missing expected/actual rect')
  else {
    if (Math.abs(pdr.left - pd.expected.left) > 2.5 || Math.abs(pdr.top - pd.expected.top) > 2.5) {
      errors.push('drag panel: board should move by the drag delta (+120,+140); expected ≈(' + r3(pd.expected.left) + ',' + r3(pd.expected.top) + '), got (' + r3(pdr.left) + ',' + r3(pdr.top) + ')')
    }
    const win = pin.viewport || { width: 0, height: 0 }
    if (pdr.left < 3.5 || pdr.top < 3.5 || pdr.right > (win.width || 0) + 0.5 || pdr.bottom > (win.height || 0) + 0.5) {
      errors.push('drag panel: board after drag should stay inside the viewport, got ' + JSON.stringify(pdr) + ' in ' + String(win.width) + '×' + String(win.height))
    }
  }
  if (!pd.hitAtCenter || pd.hitAtCenter.inside !== true) errors.push('drag panel: dragged board center should hit the board (not the card underneath), got ' + JSON.stringify(pd.hitAtCenter))
  if (pd.parentIsBody !== true) errors.push('drag panel: dragged board should stay in the body portal')
  if (!(pd.zIndex >= MIN_Z) || !(pd.zIndex > topbarZ)) errors.push('drag panel: z-index ' + String(pd.zIndex) + ' must stay at/above the topbar/whale layer')
  if (!pd.savedAnchor || Math.abs(pd.savedAnchor.x - (pdr.right || 0)) > 1.5 || Math.abs(pd.savedAnchor.y - (pdr.top || 0)) > 1.5) {
    errors.push('drag panel: saved anchor ' + JSON.stringify(pd.savedAnchor) + ' should equal dragged board top-right (' + r3(pdr.right) + ',' + r3(pdr.top) + ')')
  }
  notes.push('expanded board dragged by its surface (+120,+140), position persisted')
  // --- zoom in/out: buttons + wheel, button stays at the anchor -------------
  const zi = pin.zoomIn || {}
  const zib = zi.before || {}
  const zo = pin.zoomOut || {}
  const zwi = pin.zoomWheelIn || {}
  const zwo = pin.zoomWheelOut || {}
  const baseW = zib.rect ? zib.rect.width : 0
  if (!zib.rect || !zi.rect) errors.push('zoom in: missing before/after geometry')
  else {
    if (!(zi.rect.width > baseW + 25)) errors.push('zoom in: overlay width should grow from ' + r3(baseW) + ' to about ' + r3(Math.round(baseW * 1.15)) + ', got ' + r3(zi.rect.width))
    if (Math.abs(zi.rect.width - Math.round(baseW * 1.15)) > 2) errors.push('zoom in: expected width ≈' + r3(Math.round(baseW * 1.15)) + ' (115% of ' + r3(baseW) + '), got ' + r3(zi.rect.width))
    if (Math.abs(zi.rect.right - zib.rect.right) > 1.5 || Math.abs(zi.rect.top - zib.rect.top) > 1.5) errors.push('zoom in: overlay should grow left/down from its top-right anchor; right/top moved from (' + r3(zib.rect.right) + ',' + r3(zib.rect.top) + ') to (' + r3(zi.rect.right) + ',' + r3(zi.rect.top) + ')')
    if (!zib.toggleRect || !zi.toggleRect || Math.abs(zi.toggleRect.left - zib.toggleRect.left) > 0.75 || Math.abs(zi.toggleRect.top - zib.toggleRect.top) > 0.75) errors.push('zoom in: the top-right button must not move while zooming; before ' + JSON.stringify(zib.toggleRect) + ' after ' + JSON.stringify(zi.toggleRect))
    if (zi.percent !== '115%' || zi.stored !== '1.15') errors.push('zoom in: expected 115% / stored 1.15, got ' + JSON.stringify({ percent: zi.percent, stored: zi.stored }))
    if (zi.scrollStayed !== true) errors.push('zoom in: zooming must not scroll the chat')
  }
  if (!zo.rect || !zib.rect) errors.push('zoom out: missing geometry')
  else {
    if (Math.abs(zo.rect.width - baseW) > 1.5 || Math.abs(zo.rect.left - zib.rect.left) > 1.5) errors.push('zoom out: overlay should return to the original ' + r3(baseW) + 'px width and position; got width ' + r3(zo.rect.width) + ', left ' + r3(zo.rect.left) + ' vs ' + r3(zib.rect.left))
    if (zo.percent !== '100%' || zo.stored !== '1') errors.push('zoom out: expected 100% / stored 1, got ' + JSON.stringify({ percent: zo.percent, stored: zo.stored }))
  }
  if (!zwi.rect || !zwi.rect.width || !(zwi.rect.width > baseW + 20)) errors.push('wheel zoom in: wheel over the overlay should scale it up (base ' + r3(baseW) + ', got ' + r3(zwi.rect && zwi.rect.width) + ')')
  if (zwi.percent !== '112%' || zwi.stored !== '1.12') errors.push('wheel zoom in: expected 112% / stored 1.12 (×1.12), got ' + JSON.stringify({ percent: zwi.percent, stored: zwi.stored }))
  if (!zwo.rect || Math.abs(zwo.rect.width - baseW) > 1.5 || zwo.percent !== '100%' || zwo.stored !== '1') errors.push('wheel zoom out: wheel back should restore ' + r3(baseW) + 'px / 100%, got ' + JSON.stringify({ width: zwo.rect && zwo.rect.width, percent: zwo.percent, stored: zwo.stored }))
  notes.push('zoom: −/+ (115%/100%) and wheel (112%/100%) scale the board left/down while the top-right button stays fixed')
  // --- in-place editing in the pinned overlay ------------------------------
  const es = pin.editStart || {}
  if (es.pinCount !== 1 || es.samePin !== true) errors.push('edit: tapping a pinned cell should keep the same overlay pinned (pin=' + String(es.pinCount) + ', same=' + String(es.samePin) + ')')
  if (es.scrollStayed !== true) errors.push('edit: tapping/editing in the pinned overlay must not jump/scroll (scrollTop changed)')
  if (es.toolbar !== true) errors.push('edit: tapping a cell in the pinned board should open the editor toolbar inside the overlay')
  if (es.options !== 11) errors.push('edit: pinned board toolbar should show the default highlight options 1–9 + XY + 清除 (11), got ' + String(es.options))
  if (es.highlightActive !== true) errors.push('edit: pinned board toolbar should default to the 高亮 tool')
  if (es.optionsBeforeTabs !== true) errors.push('edit: pinned board toolbar options row should sit above the function tabs')
  if (!String(es.selectedText || '').includes('r5c1')) errors.push('edit: selecting r5c1 in the overlay should show it in the toolbar info, got ' + JSON.stringify(es.selectedText))
  if (es.selectionCount !== 1) errors.push('edit: overlay should highlight the selected cell, got ' + String(es.selectionCount))
  if (es.actions !== 3) errors.push('edit: overlay should keep the 3 direct tag buttons while editing, got ' + String(es.actions))
  if (es.zoomPercent !== '100%') errors.push('edit: zoom should be back at 100% before editing, got ' + JSON.stringify(es.zoomPercent))
  if (es.inCards !== false) errors.push('edit: pinned board must stay outside [data-sb-card]')
  if (es.cardTag !== expected.tag) errors.push('edit: card tag before editing should be ' + JSON.stringify(expected.tag) + ', got ' + JSON.stringify(es.cardTag))
  const ec = pin.editCandidate || {}
  if (ec.pinCount !== 1) errors.push('edit candidate: expected overlay to stay pinned, got ' + String(ec.pinCount))
  if (ec.scrollStayed !== true) errors.push('edit candidate: toggling candidate 4 should not scroll/jump')
  if (ec.candidateShown !== true) errors.push('edit candidate: candidate 4 should appear on r5c1 in the pinned board')
  if (!(ec.editedBadge >= 1)) errors.push('edit candidate: pinned overlay should show the 已改 badge after editing')
  if (ec.tagChanged !== true || !/^@MaEw#[0-9a-f]{8}$/.test(String(ec.cardTag || ''))) errors.push('edit candidate: card tag should update to the edited @MaEw#<stateId>, got ' + JSON.stringify(ec.cardTag))
  if (!String(ec.selectedText || '').includes('r5c1')) errors.push('edit candidate: overlay toolbar should keep r5c1 selected, got ' + JSON.stringify(ec.selectedText))
  if (ec.latestVisibility !== 'hidden') errors.push('edit candidate: latest in-flow board should stay hidden while pinned, got ' + JSON.stringify(ec.latestVisibility))
  notes.push('pinned overlay is editable in place: click cell → highlight toolbar (options above tabs, default highlight), switch to candidate → candidate 4 added, tag/已改 updated, no scroll jump')
  const er = pin.editRecord || {}
  const editedTag = ec.cardTag
  if (er.pinCount !== 1) errors.push('edit 记录: expected overlay to stay pinned after clicking 记录, got ' + String(er.pinCount))
  if (er.scrollStayed !== true) errors.push('edit 记录: clicking 记录 in the overlay should not scroll/jump')
  if (er.toolbarStillOpen !== true) errors.push('edit 记录: overlay editor toolbar should stay open after 记录')
  if (er.actions !== 3) errors.push('edit 记录: the 3 direct tag buttons should remain after 记录, got ' + String(er.actions))
  if (!String(er.feedback || '').includes('已插入') || !String(er.feedback || '').includes('记录')) errors.push('edit 记录: overlay feedback should confirm the inserted 记录 tag, got ' + JSON.stringify(er.feedback))
  if (er.cardTag !== editedTag) errors.push('edit 记录: card tag ' + JSON.stringify(er.cardTag) + ' should stay at ' + JSON.stringify(editedTag) + ' after 记录')
  const ins = er.inserted || []
  if (ins.length !== 1) errors.push('edit 记录: expected 1 inserted reference tag from the overlay, got ' + String(ins.length))
  else {
    if (ins[0].via !== 'reference') errors.push('edit 记录: expected reference insertion, got via=' + JSON.stringify(ins[0].via))
    if (ins[0].ref !== editedTag + ':record') errors.push('edit 记录: inserted ref ' + JSON.stringify(ins[0].ref) + ' ≠ ' + JSON.stringify(editedTag + ':record'))
    if (ins[0].purpose !== 'record') errors.push('edit 记录: inserted purpose should be "record", got ' + JSON.stringify(ins[0].purpose))
    if (ins[0].stateId !== String(editedTag).split('#')[1]) errors.push('edit 记录: inserted stateId should match the displayed tag')
  }
  const snaps = er.snapshots || []
  if (snaps.length !== 1) errors.push('edit 记录: expected 1 saved snapshot from the overlay, got ' + String(snaps.length))
  else {
    const entry = snaps[0] || {}
    const snap = entry.snapshot || {}
    if (entry.purpose !== 'record') errors.push('edit 记录: snapshot purpose should be "record", got ' + JSON.stringify(entry.purpose))
    if (entry.stateId !== String(editedTag).split('#')[1]) errors.push('edit 记录: snapshot stateId ' + JSON.stringify(entry.stateId) + ' should match the edited tag')
    if (snap.edited !== true) errors.push('edit 记录: snapshot.edited should be true')
    if (snap.originalTag !== expected.tag) errors.push('edit 记录: snapshot.originalTag ' + JSON.stringify(snap.originalTag) + ' ≠ ' + JSON.stringify(expected.tag))
    if (!snap.candidates || !Array.isArray(snap.candidates.r5c1) || snap.candidates.r5c1.indexOf(4) < 0) errors.push('edit 记录: overlay snapshot candidates.r5c1 should include 4')
    if (snap.tag !== editedTag) errors.push('edit 记录: snapshot.tag ' + JSON.stringify(snap.tag) + ' should equal the edited card tag ' + JSON.stringify(editedTag))
  }
  notes.push('记录 from the overlay saves an edited snapshot (candidate 4) and inserts @MaEw#<stateId>:record, no jump')
  const up = pin.afterUp || {}
  if (up.pinCount !== 0 || up.miniCount !== 0) errors.push('scroll back up: pin/mini should disappear when the latest board returns to normal position, got pin=' + String(up.pinCount) + ' mini=' + String(up.miniCount))
  if (up.latestVisibility !== 'visible') errors.push('scroll back up: latest board should be visible again, got ' + JSON.stringify(up.latestVisibility))
  if (up.cardTag !== editedTag) errors.push('scroll back up: card tag ' + JSON.stringify(up.cardTag) + ' should keep the overlay edit ' + JSON.stringify(editedTag))
  if (up.cardCandidate !== true) errors.push('scroll back up: card should keep candidate 4 on r5c1 after unpinning')
  if (!(up.cardEditedBadge >= 1)) errors.push('scroll back up: card should show 已改 after unpinning, got ' + String(up.cardEditedBadge))
  const rep = pin.afterRepin || {}
  if (rep.pinCount !== 1 || rep.miniCount !== 0) errors.push('re-pin: scrolling past again should auto-pin expanded (collapsed state resets), got pin=' + String(rep.pinCount) + ' mini=' + String(rep.miniCount))
  else {
    if (pdr && rep.rect && (Math.abs(rep.rect.left - pdr.left) > 1.5 || Math.abs(rep.rect.top - pdr.top) > 1.5)) {
      errors.push('re-pin: should re-pin at the dragged position (' + r3(pdr.left) + ',' + r3(pdr.top) + '), got (' + r3(rep.rect.left) + ',' + r3(rep.rect.top) + ')')
    }
    if (rep.pinEdited !== true) errors.push('re-pin: overlay should still show 已改 (edits kept)')
    if (rep.pinCandidate !== true) errors.push('re-pin: overlay should still show candidate 4 on r5c1')
    if (rep.toolbarCount !== 0) errors.push('re-pin: editor toolbar should be closed on re-pin (view state), got ' + String(rep.toolbarCount))
    if (rep.actions !== 3) errors.push('re-pin: the 3 direct tag buttons should be present, got ' + String(rep.actions))
  }
  if (rep.cardTag !== editedTag) errors.push('re-pin: card tag ' + JSON.stringify(rep.cardTag) + ' should keep ' + JSON.stringify(editedTag))
  // --- the expanded panel can be dragged by its top-right button too --------
  const bd = pin.afterButtonDrag || {}
  const bdr = bd.rect || {}
  if (bd.pinCount !== 1 || bd.miniCount !== 0) errors.push('drag by button: dragging the top-right button should move the expanded panel, not collapse it (pin=' + String(bd.pinCount) + ', mini=' + String(bd.miniCount) + ')')
  if (bd.suppressedPinCount !== 1 || bd.suppressedMiniCount !== 0) errors.push('drag by button: the click fired right after a button drag must be suppressed (collapse must not trigger); got pin=' + String(bd.suppressedPinCount) + ' mini=' + String(bd.suppressedMiniCount))
  if (!bd.expected || !bd.rect) errors.push('drag by button: missing expected/actual geometry')
  else if (Math.abs(bdr.left - bd.expected.left) > 2.5 || Math.abs(bdr.top - bd.expected.top) > 2.5) {
    errors.push('drag by button: panel should follow the button drag (-60,+40); expected ≈(' + r3(bd.expected.left) + ',' + r3(bd.expected.top) + '), got (' + r3(bdr.left) + ',' + r3(bdr.top) + ')')
  }
  if (bd.parentIsBody !== true) errors.push('drag by button: panel should stay in the body portal')
  if (!(bd.zIndex >= MIN_Z)) errors.push('drag by button: panel z-index ' + String(bd.zIndex) + ' should stay topmost')
  if (bd.actions !== 3) errors.push('drag by button: the 3 direct tag buttons should still be present, got ' + String(bd.actions))
  if (bd.latestVisibility !== 'hidden') errors.push('drag by button: latest in-flow board should stay hidden while pinned')
  const cad = pin.collapsedAfterDrag || {}
  if (cad.pinCount !== 0 || cad.miniCount !== 1) errors.push('collapse after button drag: expected the floating button only (pin=' + String(cad.pinCount) + ', mini=' + String(cad.miniCount) + ')')
  if (!cad.rect || !cad.toggleRectBefore || Math.abs(cad.rect.left - cad.toggleRectBefore.left) > 0.75 || Math.abs(cad.rect.top - cad.toggleRectBefore.top) > 0.75) {
    errors.push('collapse after button drag: the floating button must appear at the exact collapsed button position (no jump); toggle ' + JSON.stringify(cad.toggleRectBefore) + ' vs mini ' + JSON.stringify(cad.rect))
  }
  if (!cad.hit || cad.hit.inside !== true) errors.push('collapse after button drag: floating button should be the top hit target at its centre, got ' + JSON.stringify(cad.hit))
  const ead = pin.expandedAfterDrag || {}
  if (ead.pinCount !== 1 || ead.miniCount !== 0) errors.push('expand after button drag: expected the expanded panel back (pin=' + String(ead.pinCount) + ', mini=' + String(ead.miniCount) + ')')
  if (!ead.toggleRect || !cad.rect || Math.abs(ead.toggleRect.left - cad.rect.left) > 0.75 || Math.abs(ead.toggleRect.top - cad.rect.top) > 0.75) {
    errors.push('expand after button drag: the collapse button must re-appear at the exact floating-button position (no jump); mini ' + JSON.stringify(cad.rect) + ' vs toggle ' + JSON.stringify(ead.toggleRect))
  }
  if (ead.toolbarCount !== 0) errors.push('expand after button drag: toolbar should be closed on expand, got ' + String(ead.toolbarCount))
  if (ead.edited !== true || ead.candidate !== true) errors.push('expand after button drag: edits (已改 + candidate 4) should be kept')
  if (ead.actions !== 3) errors.push('expand after button drag: the 3 direct tag buttons should be present, got ' + String(ead.actions))
  if (ead.latestVisibility !== 'hidden') errors.push('expand after button drag: latest in-flow board should stay hidden')
  notes.push('expanded panel dragged by its top-right button (-60,+40); post-drag click suppressed; collapse/expand keep the button at the exact same spot (no jump)')
  // --- pinned 多选: real button focus (body portal, outside the card figure) must not clear
  //     the selection / close the pinned toolbar; multi add + Escape still work ----
  const mp = pin.pinMultiProbe || {}
  if (mp.error) errors.push('pinned 多选: ' + mp.error)
  else {
    const mb = mp.before || {}
    if (mb.toolbar !== 1 || mb.selected !== 1) errors.push('pinned 多选: clicking r5c1 in the overlay should show the toolbar with 1 selected cell, got ' + JSON.stringify(mb))
    if (mb.focus && mb.focus.inCard !== true) errors.push('pinned 多选: clicking a pinned cell should focus the card root before the toggle, got ' + JSON.stringify(mb.focus))
    const fm = mp.afterFocusMove || {}
    if (fm.toolbar !== 1 || fm.selected !== 1) errors.push('pinned 多选: moving focus from the card to a pinned toolbar button (portal) must NOT clear the selection/toolbar, got ' + JSON.stringify(fm))
    const at = mp.afterToggle || {}
    if (at.pressed !== 'true' || at.multi !== 'true') errors.push('pinned 多选: clicking 多选 should turn multi mode on (aria-pressed=true, data-sb-multi-selection=true), got ' + JSON.stringify({ pressed: at.pressed, multi: at.multi }))
    if (at.toolbar !== 1 || at.selected !== 1 || !(at.selectedAttr === 'r5c1' || /已选 1 格/.test(at.selectedText || ''))) errors.push('pinned 多选: clicking 多选 after a real focus move cleared the selection / hid the toolbar — toolbar=' + String(at.toolbar) + ' selected=' + String(at.selected) + ' attr=' + JSON.stringify(at.selectedAttr) + ' text=' + JSON.stringify(at.selectedText) + ' focus=' + JSON.stringify(at.focus))
    if (at.cardToolbar !== 0) errors.push('pinned 多选: in-flow card toolbar should stay hidden while pinned, got ' + String(at.cardToolbar))
    if (!/多选/.test(at.pinFeedback || '')) errors.push('pinned 多选: feedback should appear in the pinned overlay (pin feedback), got ' + JSON.stringify(at.pinFeedback))
    if (at.pinCount !== 1) errors.push('pinned 多选: overlay should stay open after clicking 多选, got pin=' + String(at.pinCount))
    if (at.focus && at.focus.inPin !== true) errors.push('pinned 多选: button focus should live inside the pinned overlay after the click, got ' + JSON.stringify(at.focus))
    const as = mp.afterSecond || {}
    if (as.toolbar !== 1 || as.selected !== 2 || JSON.stringify(as.selectedCells) !== JSON.stringify(['r1c2', 'r5c1'])) errors.push('pinned 多选: with multi on, clicking a second pinned cell should add it and keep the toolbar, got toolbar=' + String(as.toolbar) + ' selected=' + String(as.selected) + ' cells=' + JSON.stringify(as.selectedCells) + ' focus=' + JSON.stringify(as.focus))
    if (as.pressed !== 'true') errors.push('pinned 多选: multi mode should stay on after adding a second cell, got aria-pressed=' + JSON.stringify(as.pressed))
    const ae = mp.afterEscape || {}
    if (ae.toolbar !== 0 || ae.selected !== 0 || ae.pinCount !== 1) errors.push('pinned 多选: Escape should clear selection/close the pinned toolbar but keep the overlay pinned, got ' + JSON.stringify(ae))
    notes.push('pinned 多选: clicking 多选 after a real focus move (card → body-portal button) keeps selection + toolbar; a second cell adds; Escape closes tools and keeps the overlay')
  }
  const back = pin.afterBack || {}
  if (back.pinCount !== 0 || back.miniCount !== 0) errors.push('final scroll back: pin/mini should disappear, got pin=' + String(back.pinCount) + ' mini=' + String(back.miniCount))
  if (back.latestVisibility !== 'visible') errors.push('final scroll back: latest card board should be visible, got ' + JSON.stringify(back.latestVisibility))
  if (back.cardTag !== editedTag) errors.push('final scroll back: card should keep edited tag ' + JSON.stringify(editedTag) + ', got ' + JSON.stringify(back.cardTag))
  if (back.cardCandidate !== true) errors.push('final scroll back: card should keep candidate 4 on r5c1')
  if (!(back.cardEditedBadge >= 1)) errors.push('final scroll back: card should keep the 已改 badge')
  notes.push('scrolling back unpins and the card keeps the edited candidate/tag; scrolling past re-pins at the dragged anchor')
  // --- 80% coverage trigger + hysteresis: only pin once the board is 80% hidden;
  //     once pinned keep it until the hidden share falls below 60% (no flicker) ----
  const hb = pin.pinBoundary || {}
  if (hb.belowTriggerPins !== 0) errors.push('80% trigger: a board only 74% hidden must NOT pin, got pins=' + String(hb.belowTriggerPins) + ' at covered=' + String(hb.belowTriggerCovered))
  if (!(hb.belowTriggerCovered < 0.8)) errors.push('80% trigger: below-trigger test did not land below 80% hidden, covered=' + String(hb.belowTriggerCovered))
  if (hb.enterPins !== 1) errors.push('80% trigger: an 88%-hidden board should pin, got pins=' + String(hb.enterPins) + ' at covered=' + String(hb.enterCovered))
  if (!(hb.enterCovered >= 0.8)) errors.push('80% trigger: enter test did not land at >=80% hidden, covered=' + String(hb.enterCovered))
  if (!Array.isArray(hb.bandSamples) || hb.bandSamples.length !== 4 || hb.bandSamples.some((s) => !s || s.pins !== 1)) {
    errors.push('pin hysteresis: pinned overlay flickered in the 60–80% band, samples ' + JSON.stringify(hb.bandSamples))
  }
  if (hb.bandPins !== 1) errors.push('pin hysteresis: pinned overlay should stay at 1 in the 60–80% band, got ' + String(hb.bandPins) + ' (covered=' + String(hb.bandCovered) + ')')
  if (!(hb.bandCovered >= 0.6)) errors.push('pin hysteresis: band test ended below the 60% release threshold, covered=' + String(hb.bandCovered))
  if (hb.releasePins !== 0) errors.push('pin hysteresis: scrolled back to 52% hidden should release the overlay, got pins=' + String(hb.releasePins) + ' (covered=' + String(hb.releaseCovered) + ')')
  if (!(hb.releaseCovered <= 0.6)) errors.push('pin hysteresis: release test did not land at <=60% hidden, covered=' + String(hb.releaseCovered))
  if (hb.deadbandPins !== 0) errors.push('80% trigger: 70% hidden after a release must stay unpinned (no re-pin below 80%), got pins=' + String(hb.deadbandPins) + ' (covered=' + String(hb.deadbandCovered) + ')')
  if (hb.repinPins !== 1) errors.push('80% trigger: scrolling to 90% hidden should pin again, got pins=' + String(hb.repinPins) + ' (covered=' + String(hb.repinCovered) + ')')
  if (hb.releasedPins !== 0) errors.push('pin boundary: scrolling back to the top should unpin, got ' + String(hb.releasedPins) + ' (covered=' + String(hb.finalUpCovered) + ')')
  notes.push('pin trigger = 80% covered (74% hidden stays unpinned; 88% pins); hysteresis keeps pin from 88% down to 60% (no flicker), releases at 52%, stays unpinned at 70%, re-pins at 90%')
  // --- right-sidebar tab open suppresses chat floating overlay by default -----
  const sup = pin.sidebarSuppressed || {}
  if (sup.pinCount !== 0 || sup.miniCount !== 0) errors.push('sidebar open: the chat floating overlay/mini must stay closed while the right-sidebar 数独 editor is active, got pin=' + String(sup.pinCount) + ' mini=' + String(sup.miniCount))
  if (sup.latestVisibility !== 'visible') errors.push('sidebar open: the in-flow card board should stay visible (no pin overlay), got ' + JSON.stringify(sup.latestVisibility))
  if (sup.markerFresh !== true) errors.push('sidebar open: sidebar-active marker should be fresh while testing suppression')
  const res = pin.sidebarResumed || {}
  if (res.pinCount !== 1 || res.miniCount !== 0) errors.push('sidebar closed: pinning should resume after the sidebar closes/marker clears, got pin=' + String(res.pinCount) + ' mini=' + String(res.miniCount))
  if (res.latestVisibility !== 'hidden') errors.push('sidebar closed: resumed pin should hide the in-flow board, got ' + JSON.stringify(res.latestVisibility))
  notes.push('right-sidebar active suppresses the chat floating overlay; closing it resumes pinning')
  for (const err of (pin.errors || [])) errors.push('window.__errors: ' + err)
  for (const err of (cdpErrors || [])) errors.push('CDP: ' + err)
  return makeResult('pin', 'latest board sticky pin (' + String(pin.width) + 'px)', errors, notes.join('; '))
}

/**
 * Desktop (1400×900) pin check: the floating panel defaults large (board
 * width 520–640px, bounded to the viewport), stays topmost over the fake
 * topbar/whale layer, and can be dragged by its top-right button too (the
 * click fired after a drag is suppressed). Collapsing puts the identical
 * floating button at the exact same spot (no jump), expanding brings the
 * collapse button back there, zoom −/+ scales the board while the button
 * stays fixed, and in-place editing works with a keyboard digit plus the three
 * direct tag buttons (no jump/scroll).
 */
export function checkPinDesktop({ expected, pin, cdpErrors }) {
  const errors = []
  const notes = []
  if (!pin) return makeResult('pin-desktop', 'desktop pin (1400×900)', ['no desktop pin capture'], '')
  if (pin.error) errors.push('desktop pin script: ' + pin.error)
  const base = pin.baseline || {}
  if (base.desktop !== true || !base.viewport || base.viewport.width < 1024) errors.push('desktop: expected a desktop viewport (>=1024px), got ' + JSON.stringify(base.viewport))
  if (base.pins !== 0 || base.minis !== 0) errors.push('desktop baseline: expected no pin/mini before scrolling, got ' + String(base.pins) + '/' + String(base.minis))
  const p = pin.pinned || {}
  const r = p.rect || {}
  if (p.pinCount !== 1 || p.miniCount !== 0) errors.push('desktop pinned: expected 1 expanded overlay, got pin=' + String(p.pinCount) + ' mini=' + String(p.miniCount))
  else {
    if (!(p.width >= 520) || p.width > 640) errors.push('desktop pinned: default board should be larger on desktop (520–640px), got ' + r3(p.width))
    if (!r || r.right > (p.viewport.width || 0) + 0.5 || r.bottom > (p.viewport.height || 0) + 0.5 || r.left < -0.5 || r.top < -0.5) errors.push('desktop pinned: overlay must stay inside the viewport, got ' + JSON.stringify(r) + ' in ' + JSON.stringify(p.viewport))
    if (p.overlapsTopbar !== true) errors.push('desktop pinned: default panel should overlap the fake topbar/whale layer area')
    if (!(p.zIndex >= 2147483000)) errors.push('desktop pinned: z-index should stay 2147483000, got ' + String(p.zIndex))
    if (p.parentIsBody !== true) errors.push('desktop pinned: overlay should stay portaled to document.body')
    if (p.actions !== 3) errors.push('desktop pinned: expected 3 direct tag buttons (记录/分析/提示), got ' + String(p.actions))
    for (const label of ['记录', '分析', '提示']) {
      if (!(p.actionLabels || []).some((t) => String(t || '').includes(label))) errors.push('desktop pinned: missing direct tag button ' + label + ' (got ' + JSON.stringify(p.actionLabels) + ')')
    }
    if (p.toggleText !== null && String(p.toggleText).trim() !== '') errors.push('desktop pinned: collapse button should be icon-only, got ' + JSON.stringify(p.toggleText))
    if (!p.toggleRect || Math.abs(p.toggleRect.right - r.right) > 0.75 || Math.abs(p.toggleRect.top - r.top) > 0.75) errors.push('desktop pinned: collapse button should sit exactly at the overlay top-right corner; toggle ' + JSON.stringify(p.toggleRect) + ' vs overlay ' + JSON.stringify(r))
    if (p.headCount !== 1) errors.push('desktop pinned: expected one header strip above the board so the top-right button does not cover cells, got ' + String(p.headCount))
    if (p.toggleOverlapsCells !== false) errors.push('desktop pinned: the top-right collapse button must not cover any Sudoku cell, overlaps=' + String(p.toggleOverlapsCells))
    if (!p.boardRect || !p.toggleRect || p.toggleRect.bottom > p.boardRect.top + 0.5) errors.push('desktop pinned: the board must start below the collapse button (header strip), got toggle bottom ' + r3(p.toggleRect && p.toggleRect.bottom) + ' vs board top ' + r3(p.boardRect && p.boardRect.top))
    if (p.latestVisibility !== 'hidden') errors.push('desktop pinned: latest in-flow board should be hidden while pinned, got ' + JSON.stringify(p.latestVisibility))
    notes.push('desktop default board ' + r3(p.width) + '×' + r3(r.height) + ' within 1400×900; 3 direct tag buttons; button at exact top-right')
  }
  const d = pin.afterDrag || {}
  const dr = d.rect || {}
  if (d.pinCount !== 1 || d.miniCount !== 0) errors.push('desktop drag by button: dragging the top-right button must move the panel, not collapse it (pin=' + String(d.pinCount) + ', mini=' + String(d.miniCount) + ')')
  if (d.suppressedPinCount !== 1 || d.suppressedMiniCount !== 0) errors.push('desktop drag by button: click right after drag must be suppressed, got pin=' + String(d.suppressedPinCount) + ' mini=' + String(d.suppressedMiniCount))
  if (!d.expected || !d.rect) errors.push('desktop drag by button: missing geometry')
  else if (Math.abs(dr.left - d.expected.left) > 2.5 || Math.abs(dr.top - d.expected.top) > 2.5) errors.push('desktop drag by button: panel should follow the button drag (-90,+60); expected ≈(' + r3(d.expected.left) + ',' + r3(d.expected.top) + '), got (' + r3(dr.left) + ',' + r3(dr.top) + ')')
  if (d.parentIsBody !== true || !(d.zIndex >= 2147483000)) errors.push('desktop drag by button: panel should stay in body portal at z 2147483000')
  if (d.actions !== 3) errors.push('desktop drag by button: 3 tag buttons should stay visible, got ' + String(d.actions))
  if (!d.hitAtToggle || d.hitAtToggle.inside !== true) errors.push('desktop drag by button: dragged button should be the top hit target at its centre, got ' + JSON.stringify(d.hitAtToggle))
  if (!d.toggleRect || Math.abs(d.toggleRect.right - (dr.right || 0)) > 0.75 || Math.abs(d.toggleRect.top - (dr.top || 0)) > 0.75) errors.push('desktop drag by button: moved collapse button should stay at the overlay top-right corner')
  if (d.latestVisibility !== 'hidden') errors.push('desktop drag by button: latest in-flow board should stay hidden')
  const c = pin.collapsed || {}
  if (c.pinCount !== 0 || c.miniCount !== 1) errors.push('desktop collapse: expected the floating button only, got pin=' + String(c.pinCount) + ' mini=' + String(c.miniCount))
  if (!c.rect || !c.toggleRectBefore || Math.abs(c.rect.left - c.toggleRectBefore.left) > 0.75 || Math.abs(c.rect.top - c.toggleRectBefore.top) > 0.75) errors.push('desktop collapse: the floating button must appear at the exact collapsed button spot (no jump); toggle ' + JSON.stringify(c.toggleRectBefore) + ' vs mini ' + JSON.stringify(c.rect))
  if (!c.hit || c.hit.inside !== true) errors.push('desktop collapse: floating button should be the top hit target at its centre')
  if (!String(c.label || '').includes('展开')) errors.push('desktop collapse: floating button should be labelled 展开盘面, got ' + JSON.stringify(c.label))
  const e = pin.expanded || {}
  if (e.pinCount !== 1 || e.miniCount !== 0) errors.push('desktop expand: expected the expanded panel back, got pin=' + String(e.pinCount) + ' mini=' + String(e.miniCount))
  if (!e.toggleRect || !c.rect || Math.abs(e.toggleRect.left - c.rect.left) > 0.75 || Math.abs(e.toggleRect.top - c.rect.top) > 0.75) errors.push('desktop expand: the collapse button must re-appear at the exact floating-button spot (no jump); mini ' + JSON.stringify(c.rect) + ' vs toggle ' + JSON.stringify(e.toggleRect))
  if (e.actions !== 3) errors.push('desktop expand: 3 direct tag buttons should be present, got ' + String(e.actions))
  if (e.toolbarCount !== 0) errors.push('desktop expand: toolbar should be closed before selecting a cell, got ' + String(e.toolbarCount))
  const zi = pin.zoomIn || {}
  const zo = pin.zoomOut || {}
  const zib = zi.before || {}
  if (!zib.rect || !zi.rect) errors.push('desktop zoom: missing zoom geometry')
  else {
    const baseW = zib.rect.width
    if (Math.abs(zi.rect.width - Math.round(baseW * 1.15)) > 2.5) errors.push('desktop zoom in: width should be ≈115% (' + r3(Math.round(baseW * 1.15)) + '), got ' + r3(zi.rect.width))
    if (Math.abs(zi.rect.right - zib.rect.right) > 1.5 || Math.abs(zi.rect.top - zib.rect.top) > 1.5) errors.push('desktop zoom in: overlay should grow left/down from its top-right anchor')
    if (!zib.toggleRect || !zi.toggleRect || Math.abs(zi.toggleRect.left - zib.toggleRect.left) > 0.75 || Math.abs(zi.toggleRect.top - zib.toggleRect.top) > 0.75) errors.push('desktop zoom in: the top-right button must not move')
    if (zi.percent !== '115%' || zi.stored !== '1.15') errors.push('desktop zoom in: expected 115% / stored 1.15, got ' + JSON.stringify({ percent: zi.percent, stored: zi.stored }))
    if (!zo.rect || Math.abs(zo.rect.width - baseW) > 1.5 || zo.percent !== '100%' || zo.stored !== '1') errors.push('desktop zoom out: should return to ' + r3(baseW) + 'px / 100%, got ' + JSON.stringify({ width: zo.rect && zo.rect.width, percent: zo.percent, stored: zo.stored }))
  }
  const es = pin.editStart || {}
  if (es.pinCount !== 1 || es.scrollStayed !== true) errors.push('desktop edit: overlay should stay pinned without scrolling when selecting a cell')
  if (es.toolbar !== true || es.options !== 11 || es.highlightActive !== true) errors.push('desktop edit: toolbar should open inside the overlay with 11 highlight options and 高亮 active, got ' + JSON.stringify({ toolbar: es.toolbar, options: es.options, highlight: es.highlightActive }))
  if (es.optionsBeforeTabs !== true) errors.push('desktop edit: options row should sit above tabs in the overlay toolbar')
  if (es.actions !== 3) errors.push('desktop edit: 3 direct tag buttons should remain while editing, got ' + String(es.actions))
  if (es.selectionCount !== 1) errors.push('desktop edit: selected cell should be highlighted once, got ' + String(es.selectionCount))
  const emk = pin.editModeKeys || {}
  const wantModes = [['q', 'digit', 10], ['e', 'color', 10], ['t', 'border', 4], ['r', 'highlight', 11], ['w', 'candidate', 12]]
  for (const [k, tool, opts] of wantModes) {
    const got = emk[k]
    if (!got) { errors.push('desktop keyboard ' + k.toUpperCase() + ': not captured'); continue }
    if (got.active !== tool) errors.push('desktop keyboard ' + k.toUpperCase() + ' should switch the overlay tool to ' + tool + ' (same as clicking its tab), got ' + JSON.stringify(got.active))
    if (got.options !== opts) errors.push('desktop keyboard ' + k.toUpperCase() + ' (' + tool + '): expected ' + String(opts) + ' options, got ' + String(got.options))
    if (got.scrollStayed !== true) errors.push('desktop keyboard ' + k.toUpperCase() + ': switching tools in the overlay must not scroll/jump')
    if (got.selectionCount !== 1) errors.push('desktop keyboard ' + k.toUpperCase() + ': switching tools must keep r5c1 selected, got ' + String(got.selectionCount))
  }
  const ec = pin.editCandidate || {}
  if (ec.pinCount !== 1 || ec.scrollStayed !== true) errors.push('desktop keyboard: typing 4 in the overlay must not scroll/jump')
  if (ec.candidateShown !== true) errors.push('desktop keyboard: pressing 4 in 候选 mode inside the overlay should add candidate 4 (same as clicking candidate:4)')
  if (!(ec.editedBadge >= 1)) errors.push('desktop keyboard: overlay should show 已改 after key editing, got ' + String(ec.editedBadge))
  if (ec.tagChanged !== true || !/^@MaEw#[0-9a-f]{8}$/.test(String(ec.cardTag || ''))) errors.push('desktop keyboard: tag should update after key editing, got ' + JSON.stringify(ec.cardTag))
  if (ec.actions !== 3) errors.push('desktop keyboard: 3 direct tag buttons should stay visible, got ' + String(ec.actions))
  const er = pin.editRecord || {}
  const editedTag = ec.cardTag
  if (er.pinCount !== 1 || er.scrollStayed !== true) errors.push('desktop 记录: clicking 记录 in the overlay must not scroll/jump and stay pinned, got pin=' + String(er.pinCount))
  if (er.actions !== 3) errors.push('desktop 记录: 3 direct tag buttons should remain, got ' + String(er.actions))
  if (er.toolbarStillOpen !== true) errors.push('desktop 记录: editor toolbar should stay open')
  if (!String(er.feedback || '').includes('已插入') || !String(er.feedback || '').includes('记录')) errors.push('desktop 记录: overlay feedback should confirm inserted 记录 tag, got ' + JSON.stringify(er.feedback))
  if (er.cardTag !== editedTag) errors.push('desktop 记录: card tag should stay ' + JSON.stringify(editedTag) + ', got ' + JSON.stringify(er.cardTag))
  const ins = er.inserted || []
  if (ins.length !== 1 || ins[0].via !== 'reference' || ins[0].ref !== editedTag + ':record' || ins[0].purpose !== 'record') errors.push('desktop 记录: expected one reference insertion ' + JSON.stringify(editedTag + ':record') + ', got ' + JSON.stringify(ins))
  const snaps = er.snapshots || []
  if (snaps.length !== 1) errors.push('desktop 记录: expected 1 saved snapshot, got ' + String(snaps.length))
  else {
    const snap = snaps[0].snapshot || {}
    if (snaps[0].stateId !== String(editedTag).split('#')[1] || snap.edited !== true || snap.originalTag !== expected.tag) errors.push('desktop 记录: snapshot stateId/edited/originalTag mismatch')
    if (!snap.candidates || !Array.isArray(snap.candidates.r5c1) || snap.candidates.r5c1.indexOf(4) < 0) errors.push('desktop 记录: snapshot candidates.r5c1 should include 4')
  }
  const back = pin.afterBack || {}
  if (back.pinCount !== 0 || back.miniCount !== 0) errors.push('desktop final scroll back: pin/mini should disappear, got pin=' + String(back.pinCount) + ' mini=' + String(back.miniCount))
  if (back.latestVisibility !== 'visible') errors.push('desktop final scroll back: latest card board should be visible')
  if (back.cardTag !== editedTag) errors.push('desktop final scroll back: card should keep edited tag, got ' + JSON.stringify(back.cardTag))
  if (back.cardCandidate !== true) errors.push('desktop final scroll back: card should keep candidate 4 on r5c1')
  if (!(back.cardEditedBadge >= 1)) errors.push('desktop final scroll back: card should keep 已改')
  for (const err of (pin.errors || [])) errors.push('window.__errors: ' + err)
  for (const err of (cdpErrors || [])) errors.push('CDP: ' + err)
  notes.push('button drag (-90,+60) with suppressed click; collapse/expand at same spot; zoom 115%/100%; overlay Q/W/E/T/R switch tools (same as tabs) and 4 = candidate:4; 记录 saves/inserts without jump')
  return makeResult('pin-desktop', 'desktop pin (1400×900)', errors, notes.join('; '))
}

function checkErrors(snapshot, cdpErrors) {
  const errors = []
  const pageErrors = (snapshot && snapshot.errors) || []
  pageErrors.forEach((e) => errors.push('window.__errors: ' + e))
  ;(cdpErrors || []).forEach((e) => errors.push('CDP: ' + e))
  return makeResult('errors', 'console/page errors', errors, 'no window.__errors, no CDP exceptions/console errors')
}

/**
 * Run every check for one (spec × width) render. `clicks` may be null when the
 * click sequence was not run.
 */
export function checkAll({ expected, snapshot, screenshot, clicks, cdpErrors, interaction }) {
  const results = []
  results.push(checkLayout({ expected, snapshot, screenshot }))
  results.push(checkFills(expected, snapshot))
  results.push(checkGrid(expected, snapshot))
  results.push(checkBorders(expected, snapshot))
  results.push(checkFrames(expected, snapshot))
  results.push(checkGlyphs(expected, snapshot))
  results.push(checkMetadata(expected, snapshot))
  results.push(checkClicks(expected, snapshot, clicks))
  results.push(checkInteraction(expected, snapshot, interaction))
  results.push(checkErrors(snapshot, cdpErrors))
  return results
}

/* -------------------------------------------------------------- self-test */

function gridLineObjects(geo) {
  return gridLinesFor(geo).map((l) => ({ ...l, stroke: colorToRgb(GRID_LINE), strokeWidth: 1 }))
}
function borderLineObjects(expected, geo) {
  return [...expectedBorderGeometry({ ...expected, geo }).values()].map((g) => ({
    x1: g.x1, y1: g.y1, x2: g.x2, y2: g.y2,
    stroke: colorToRgb(expected.borderColor), strokeWidth: BORDER_WIDTH,
  }))
}
function expectOk(errors) {
  return errors.length === 0
}
function expectFail(errors) {
  return errors.length > 0
}

/**
 * Pure self-tests (no browser): proves the border checker derives edge
 * orientation from the rendered line, so a 90°-rotated drawing fails.
 */
export function runSelfTests({ hintHRaw } = {}) {
  const cases = []
  const add = (name, ok, detail, errors) => cases.push({ name, ok, detail: detail || '', errors: errors || [] })
  const synthRaw = {
    id: 'SelfTest',
    width: 560,
    borders: 'r1c1|r1c2 r2c1|r3c1 r2c2|r2c3 r3c2|r4c2 r1c8|r1c9 r8c1|r9c1',
    frames: [{ cells: 'r4c4,r4c5,r5c4,r5c5' }, { cells: 'r7c7', color: 'purple', inset: 8 }],
    values: { r1c1: 1 },
    new: { r2c2: 2 },
    candidates: { r7c7: '159', r4c4: '12', r6c2: '89' },
    fills: 'b......../........./........./........./........./........./........./........./.........',
  }
  const synth = expectedFromRaw(synthRaw)
  const synthGeo = synth.geo
  const synthLines = [...gridLineObjects(synthGeo), ...borderLineObjects(synth, synthGeo)]
  const base = checkBorderLines({ expected: synth, lines: synthLines })
  add('compact border set (3 vertical + 3 horizontal) passes', expectOk(base.errors) && base.stats.vertical === 3 && base.stats.horizontal === 3,
    'V=' + base.stats.vertical + ' H=' + base.stats.horizontal, base.errors)

  // 90°-rotated rendering of the original bug: a side-by-side pair gets a
  // horizontal line on the row's top boundary; a stacked pair gets a vertical
  // line on the column's left boundary.
  const rotated = [...borderLineObjects(synth, synthGeo)]
  // replace every edge with its rotated version, built from the cell pair
  const rotatedLines = []
  for (const [key, edge] of synth.borders) {
    if (edge.r1 === edge.r2) {
      const leftC = Math.min(edge.c1, edge.c2)
      const y = synthGeo.y0 + edge.r1 * CELL
      rotatedLines.push({ x1: synthGeo.x0 + leftC * CELL, y1: y, x2: synthGeo.x0 + (leftC + 1) * CELL, y2: y, stroke: colorToRgb(synth.borderColor), strokeWidth: BORDER_WIDTH })
    } else {
      const topR = Math.min(edge.r1, edge.r2)
      const x = synthGeo.x0 + edge.c1 * CELL
      rotatedLines.push({ x1: x, y1: synthGeo.y0 + topR * CELL, x2: x, y2: synthGeo.y0 + (topR + 1) * CELL, stroke: colorToRgb(synth.borderColor), strokeWidth: BORDER_WIDTH })
    }
  }
  const rotCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...rotatedLines] })
  add('90°-rotated border set is rejected', expectFail(rotCheck.errors), rotCheck.errors.length + ' error(s), e.g. ' + (rotCheck.errors[0] || ''), rotCheck.errors)

  // transpose (swap x/y) of the correct set
  const transposed = borderLineObjects(synth, synthGeo).map((l) => ({ x1: l.y1, y1: l.x1, x2: l.y2, y2: l.x2, stroke: l.stroke, strokeWidth: l.strokeWidth }))
  const trCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...transposed] })
  add('axis-transposed border set is rejected', expectFail(trCheck.errors), trCheck.errors.length + ' error(s)', trCheck.errors)

  // only one side-by-side edge rotated
  const oneRot = borderLineObjects(synth, synthGeo).map((l, i) => i === 0 ? l : l)
  const firstKey = [...expectedBorderGeometry(synth).keys()].find((k) => { const g = expectedBorderGeometry(synth).get(k); return g.r1 === g.r2 })
  const firstGeom = expectedBorderGeometry(synth).get(firstKey)
  const wrongOne = [...borderLineObjects(synth, synthGeo)]
  const idx = [...expectedBorderGeometry(synth).keys()].indexOf(firstKey)
  wrongOne[idx] = { x1: synthGeo.x0 + Math.min(firstGeom.c1, firstGeom.c2) * CELL, y1: synthGeo.y0 + firstGeom.r1 * CELL, x2: synthGeo.x0 + (Math.min(firstGeom.c1, firstGeom.c2) + 1) * CELL, y2: synthGeo.y0 + firstGeom.r1 * CELL, stroke: colorToRgb(synth.borderColor), strokeWidth: BORDER_WIDTH }
  const oneCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...wrongOne] })
  add('single rotated side-by-side border is rejected', expectFail(oneCheck.errors), oneCheck.errors.length + ' error(s), e.g. ' + (oneCheck.errors[0] || ''), oneCheck.errors)

  // missing line
  const missingOne = borderLineObjects(synth, synthGeo).slice(0, -1)
  const missCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...missingOne] })
  add('missing border line is rejected', expectFail(missCheck.errors), missCheck.errors.length + ' error(s)', missCheck.errors)

  // duplicate line
  const dup = [...borderLineObjects(synth, synthGeo), borderLineObjects(synth, synthGeo)[0]]
  const dupCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...dup] })
  add('duplicate border line is rejected', expectFail(dupCheck.errors), dupCheck.errors.length + ' error(s)', dupCheck.errors)

  // half-cell offset
  const shifted = borderLineObjects(synth, synthGeo).map((l, i) => i === 0 ? { ...l, x1: l.x1 + CELL / 2, x2: l.x2 + CELL / 2 } : l)
  const shiftCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...shifted] })
  add('half-cell-offset border is rejected', expectFail(shiftCheck.errors), shiftCheck.errors.length + ' error(s)', shiftCheck.errors)

  // two-cell span
  const stretched = borderLineObjects(synth, synthGeo).map((l, i) => i === 0 ? { ...l, y2: l.y2 + CELL } : l)
  const stretchCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...stretched] })
  add('two-cell-spanning border is rejected', expectFail(stretchCheck.errors), stretchCheck.errors.length + ' error(s)', stretchCheck.errors)

  // wrong color
  const wrongColor = borderLineObjects(synth, synthGeo).map((l) => ({ ...l, stroke: colorToRgb(GRID_LINE) }))
  const colorCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...wrongColor] })
  add('wrong-colour border lines are rejected', expectFail(colorCheck.errors), colorCheck.errors.length + ' error(s)', colorCheck.errors)

  // wrong stroke width
  const wrongWidth = borderLineObjects(synth, synthGeo).map((l, i) => i === 0 ? { ...l, strokeWidth: 2 } : l)
  const widthCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...wrongWidth] })
  add('wrong stroke-width border is rejected', expectFail(widthCheck.errors), widthCheck.errors.length + ' error(s)', widthCheck.errors)

  // diagonal
  const diag = [...borderLineObjects(synth, synthGeo), { x1: synthGeo.x0, y1: synthGeo.y0, x2: synthGeo.x0 + 20, y2: synthGeo.y0 + 20, stroke: colorToRgb(synth.borderColor), strokeWidth: BORDER_WIDTH }]
  const diagCheck = checkBorderLines({ expected: synth, lines: [...gridLineObjects(synthGeo), ...diag] })
  add('diagonal border-coloured line is rejected', expectFail(diagCheck.errors), diagCheck.errors.length + ' error(s)', diagCheck.errors)

  // regions derivation + compact/clues geometry
  const regionRaw = {
    id: 'RegionTest',
    regions: 'AAABBBCCC/AAABBBCCC/AAABBBCCC/DDDEEEFFF/DDDEEEFFF/DDDEEEFFF/GGGHHHIII/GGGHHHIII/GGGHHHIII',
    borders: 'r1c1|r1c2 r1c1|r2c1',
    borderColor: 'green',
  }
  const regionExp = expectedFromRaw(regionRaw)
  const regionGeom = regionExp.geo
  const regionCheck = checkBorderLines({ expected: regionExp, lines: [...gridLineObjects(regionGeom), ...borderLineObjects(regionExp, regionGeom)] })
  add('regions grid derives 36 boundaries + 2 explicit (19V/19H) and passes', expectOk(regionCheck.errors) && regionExp.borders.size === 38 && regionCheck.stats.vertical === 19 && regionCheck.stats.horizontal === 19,
    'edges=' + String(regionExp.borders.size) + ' V=' + regionCheck.stats.vertical + ' H=' + regionCheck.stats.horizontal, regionCheck.errors)
  const regionRot = []
  for (const [, edge] of regionExp.borders) {
    if (edge.r1 === edge.r2) {
      const leftC = Math.min(edge.c1, edge.c2)
      const y = regionGeom.y0 + edge.r1 * CELL
      regionRot.push({ x1: regionGeom.x0 + leftC * CELL, y1: y, x2: regionGeom.x0 + (leftC + 1) * CELL, y2: y, stroke: colorToRgb(regionExp.borderColor), strokeWidth: BORDER_WIDTH })
    } else {
      const topR = Math.min(edge.r1, edge.r2)
      const x = regionGeom.x0 + edge.c1 * CELL
      regionRot.push({ x1: x, y1: regionGeom.y0 + topR * CELL, x2: x, y2: regionGeom.y0 + (topR + 1) * CELL, stroke: colorToRgb(regionExp.borderColor), strokeWidth: BORDER_WIDTH })
    }
  }
  const regionRotCheck = checkBorderLines({ expected: regionExp, lines: [...gridLineObjects(regionGeom), ...regionRot] })
  add('rotated regions-derived borders are rejected', expectFail(regionRotCheck.errors), regionRotCheck.errors.length + ' error(s)', regionRotCheck.errors)

  // glyph expectation sanity on synth: tight candidates inside frame, plain outside
  const synthTexts = expectedTexts(synth)
  const tight = synthTexts.filter((t) => t.kind === 'candidate' && t.key === 'r7c7')
  const plain = synthTexts.filter((t) => t.kind === 'candidate' && t.key === 'r6c2')
  const tightOk = tight.length === 3 && tight.every((t) => t.fontSize === 13.5 && t.fill === CANDIDATE_FILL)
  const plainOk = plain.length === 2 && plain.every((t) => t.fontSize === 16)
  const newOk = synthTexts.filter((t) => t.kind === 'value' && t.label.includes('r2c2')).every((t) => t.fill === ACCENT && t.fontSize === 38 && t.stroke === '#ffffff')
  const oldOk = synthTexts.filter((t) => t.kind === 'value' && t.label.includes('r1c1')).every((t) => t.fill === DIGIT_FILL && t.fontSize === 37 && t.stroke === null)
  add('glyph expectations: framed candidates tight (13.5/44-box), plain 16, new accent+stroke, existing dark', tightOk && plainOk && newOk && oldOk,
    'tight=' + tight.length + ' plain=' + plain.length, [])
  const frameRects = expectedFrameRects(synth)
  const frameOk = frameRects.length === 2 && frameRects[0].x === 10 + 3 * 62 + 5 && frameRects[0].y === 10 + 3 * 62 + 5 && frameRects[0].width === 2 * 62 - 10 && frameRects[0].height === 2 * 62 - 10 && frameRects[1].width === 62 - 16
  add('frame expectations: inset + bounding-rect geometry', frameOk, JSON.stringify(frameRects.map((f) => [f.x, f.y, f.width, f.height])), [])

  // real H example (if provided): canonical border/glyph counts from the task
  if (hintHRaw) {
    const h = expectedFromRaw(hintHRaw)
    const hGeo = h.geo
    const hLines = [...gridLineObjects(hGeo), ...borderLineObjects(h, hGeo)]
    const hCheck = checkBorderLines({ expected: h, lines: hLines })
    const hTexts = expectedTexts(h)
    const hV = hCheck.stats.expectedVertical
    const hH = hCheck.stats.expectedHorizontal
    const hCounts = {
      edges: h.borders.size,
      V: hV,
      H: hH,
      values: hTexts.filter((t) => t.kind === 'value').length,
      candidates: hTexts.filter((t) => t.kind === 'candidate').length,
      mainClues: hTexts.filter((t) => t.kind === 'clue').length,
      secondClues: hTexts.filter((t) => t.kind === 'second-clue').length,
      framed: h.frames.length,
      tag: h.tag,
      summary: h.summary,
    }
    const hOk = expectOk(hCheck.errors) && hCounts.edges === 22 && hV === 14 && hH === 8 && hCounts.values === 5 && hCounts.candidates === 8 && hCounts.mainClues === 36 && hCounts.secondClues === 4 && hCounts.framed === 1 && h.tag === '@MaEw#24ac54dd' && h.summary === '进行中 · 5/81 格（新填 2） · 候选 2 格 · 边界 22 条 · 标注框 1' && hGeo.width === 740 && hGeo.height === 730
    add('hint-H expectations: 22 borders = 14V + 8H, 5 values, 8 candidate digits, 36+4 clues, 1 frame, tag @MaEw#24ac54dd', hOk, JSON.stringify(hCounts), hCheck.errors)
    const hRot = []
    for (const [, edge] of h.borders) {
      if (edge.r1 === edge.r2) {
        const leftC = Math.min(edge.c1, edge.c2)
        const y = hGeo.y0 + edge.r1 * CELL
        hRot.push({ x1: hGeo.x0 + leftC * CELL, y1: y, x2: hGeo.x0 + (leftC + 1) * CELL, y2: y, stroke: colorToRgb(h.borderColor), strokeWidth: BORDER_WIDTH })
      } else {
        const topR = Math.min(edge.r1, edge.r2)
        const x = hGeo.x0 + edge.c1 * CELL
        hRot.push({ x1: x, y1: hGeo.y0 + topR * CELL, x2: x, y2: hGeo.y0 + (topR + 1) * CELL, stroke: colorToRgb(h.borderColor), strokeWidth: BORDER_WIDTH })
      }
    }
    const hRotCheck = checkBorderLines({ expected: h, lines: [...gridLineObjects(hGeo), ...hRot] })
    add('hint-H rotated (old-bug) border set is rejected', expectFail(hRotCheck.errors), hRotCheck.errors.length + ' error(s); e.g. ' + (hRotCheck.errors[0] || ''), hRotCheck.errors)
    // transposing the H vertical/horizontal pairs: rotate each expected line about its own midpoint
    const hRot2 = borderLineObjects(h, hGeo).map((l) => {
      const mx = (l.x1 + l.x2) / 2
      const my = (l.y1 + l.y2) / 2
      const hx = Math.abs(l.x2 - l.x1) <= 0.01 ? CELL : 0
      const hy = Math.abs(l.y2 - l.y1) <= 0.01 ? CELL : 0
      return { x1: mx - hx / 2, y1: my - hy / 2, x2: mx + hx / 2, y2: my + hy / 2, stroke: l.stroke, strokeWidth: l.strokeWidth }
    })
    const hRot2Check = checkBorderLines({ expected: h, lines: [...gridLineObjects(hGeo), ...hRot2] })
    add('hint-H midpoint-rotated border set is rejected', expectFail(hRot2Check.errors), hRot2Check.errors.length + ' error(s)', hRot2Check.errors)
  }

  return { ok: cases.every((c) => c.ok), cases }
}
