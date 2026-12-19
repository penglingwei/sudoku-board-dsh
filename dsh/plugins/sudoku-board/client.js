/**
 * `sudoku-board` Client half.
 *
 * Registers the Chat Markdown fence `sudoku-board`:
 *
 *   ```sudoku-board
 *   {"title":"…","fills":"…","palette":{"b":"blue"},"values":{…}, …}
 *   ```
 *
 * The fence body is a compact JSON description of an annotated Sudoku board.
 * The card is rendered on the Client as a native themed figure (no image file,
 * no Host route): the message text stays a small text fence and the client
 * draws the board, its annotations, legend and notes. While the fence is still
 * streaming the normal code block stays visible; malformed JSON is shown as a
 * readable error card instead of crashing the entry.
 *
 * The card is also an editor: focus it (hover on desktop, tap on mobile) and a
 * compact toolbar appears below the board for filling digits, toggling
 * candidates, painting cells with the card's colours and toggling the border
 * between a selected cell and one of its neighbours. Edits live only in the
 * Client (and a localStorage draft), never in the message. The three tag
 * buttons (记录 / 分析 / 提示) save the edited marks as a snapshot through the
 * Host half and insert a reference tag such as `@MaEw#1a2b3c4d:analyze`; the
 * agent resolves that snapshot with the `sudoku_board` tool (or reads
 * `~/.dsh/state/sudoku-board/snapshots/<stateId>.json`).
 */
window.__ModuleLoader__.load({
  id: 'sudoku-board',
  factory(require) {
    'use strict'

    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    /* -------------------------------------------------------------- palette */

    /** Soft cell fills accepted by name (`fills` palette / legend `color`). */
    const SOFT = {
      blue: '#d3e9fb', magenta: '#f7dcf5', green: '#d2efd9', orange: '#fce6ca',
      yellow: '#fbf5bd', red: '#f9dada', purple: '#e5dcf8', grey: '#e4e8ec',
      gray: '#e4e8ec', lime: '#e6f6c8', white: '#ffffff',
    }
    /** One-letter aliases for `fills` when no `palette` maps that label. */
    const SHORT_SOFT = {
      b: 'blue', m: 'magenta', g: 'green', o: 'orange', y: 'yellow',
      r: 'red', p: 'purple', e: 'grey', l: 'lime', w: 'white',
    }
    /**
     * The nine colour choices the editor always offers (the nine soft palette
     * colours; white is `无色`/clear). `palette`/`fills` labels are matched to
     * these by colour, so cards using `d` for green or `H` for yellow keep
     * their existing fill characters and still expose all nine colours.
     */
    const STANDARD_COLORS = [
      { key: 'b', name: 'blue', hex: SOFT.blue },
      { key: 'm', name: 'magenta', hex: SOFT.magenta },
      { key: 'g', name: 'green', hex: SOFT.green },
      { key: 'o', name: 'orange', hex: SOFT.orange },
      { key: 'y', name: 'yellow', hex: SOFT.yellow },
      { key: 'r', name: 'red', hex: SOFT.red },
      { key: 'p', name: 'purple', hex: SOFT.purple },
      { key: 'e', name: 'grey', hex: SOFT.grey },
      { key: 'l', name: 'lime', hex: SOFT.lime },
    ]
    const DEFAULT_TOOL = 'candidate'
    /** Four tool tabs with their keyboard shortcuts: Q 填数 / W 候选 / E 颜色 / R 边界. */
    const TOOL_SHORTCUTS = [['digit', '填数', 'Q'], ['candidate', '候选', 'W'], ['color', '颜色', 'E'], ['border', '边界', 'R']]
    const TOOL_KEY_MAP = { q: 'digit', w: 'candidate', e: 'color', r: 'border' }
    /** Sticky-board tuning (latest card pins its board once scrolled past the top). */
    const PIN_TRIGGER = 8
    const PIN_GAP = 6
    const PIN_MAX_WIDTH = 420
    const PIN_HEIGHT_FRACTION = 0.46
    const PIN_HEADER_ALLOWANCE = 18
    const PIN_MINI_SIZE = 34
    /** Desktop (>=1024px wide): the floating panel defaults larger (board up to 640px). */
    const PIN_DESKTOP_MIN_WIDTH = 520
    const PIN_DESKTOP_MAX_WIDTH = 640
    const PIN_ZOOM_KEY = 'sudoku-board:pin-zoom:v1'
    const PIN_ZOOM_MIN = 0.5
    const PIN_ZOOM_MAX = 3
    const PIN_ZOOM_STEP = 1.15
    /**
     * Above DSH topbar / modals / toasts and the remote-web-ui mobile whale
     * button (z-index 2147482999): the floating Sudoku layer is topmost.
     */
    const PIN_Z_INDEX = 2147483000
    const FLOAT_ANCHOR_KEY = 'sudoku-board:float-anchor:v1'
    /**
     * While the right-sidebar "数独 · MaEw" editor is visible it is the same
     * feature as the floating pinned board, so chat pinning stays off by
     * default (the floating overlay is suppressed). The visible SidebarBoard
     * refreshes this timestamp heartbeat; closing/hiding the sidebar clears it.
     */
    const SIDEBAR_ACTIVE_KEY = 'sudoku-board:sidebar-active'
    const SIDEBAR_ACTIVE_TTL = 3500
    function isSidebarActive() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false
        const ts = Number(window.localStorage.getItem(SIDEBAR_ACTIVE_KEY))
        if (!Number.isFinite(ts) || ts <= 0) return false
        return Date.now() - ts < SIDEBAR_ACTIVE_TTL
      } catch { return false }
    }

    function clampPinZoom(value) {
      const n = Number(value)
      if (!Number.isFinite(n)) return 1
      return Math.round(Math.max(PIN_ZOOM_MIN, Math.min(PIN_ZOOM_MAX, n)) * 100) / 100
    }

    function loadPinZoom() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return 1
        const raw = window.localStorage.getItem(PIN_ZOOM_KEY)
        if (raw === null || raw === '') return 1
        return clampPinZoom(raw)
      } catch { return 1 }
    }
    /** Built-in region colours for labels A..I when no `palette` overrides them. */
    const REGION_SOFT = {
      A: '#cfe8fb', B: '#e3dcf8', C: '#f7dcf5', D: '#d2efd9', E: '#e7e9ec',
      F: '#f9dada', G: '#e6f6c8', H: '#fbf5bd', I: '#fce6ca',
    }
    /** Strong colours accepted by name for borders, frames and legend lines. */
    const STRONG = {
      red: '#b23a30', blue: '#1055c2', green: '#1c8a57', orange: '#c47a16',
      purple: '#6a46c4', grey: '#6b7686', gray: '#6b7686', black: '#1f2836',
    }
    const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

    const ACCENT = '#1055c2'
    const DEFAULT_BORDER = '#b23a30'
    const DEFAULT_ID = 'MaEw'
    const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/
    const PURPOSES = {
      record: { label: '记录', hint: '插入「记录」tag 并保存当前盘面快照（只做历史记录）' },
      analyze: { label: '分析', hint: '插入「分析」tag 并保存当前盘面快照（检查盘面/推导是否自洽）' },
      hint: { label: '提示', hint: '插入「提示」tag 并保存当前盘面快照（按当前盘面给下一步提示）' },
    }
    const PURPOSE_KEYS = ['record', 'analyze', 'hint']
    const DRAFT_PREFIX = 'sudoku-board:edit:v1:'
    const DEFAULT_WIDTH = 600
    const CELL = 62
    const GRID = CELL * 9
    const SIDES = ['top', 'right', 'bottom', 'left']
    const DIGIT_FILL = '#1b2230'
    const CANDIDATE_FILL = '#5c6879'
    const GRID_LINE = '#c5ccd6'
    const CLUE_FILL = '#6b7686'
    const CLUE_HOT_FILL = '#0f55c0'
    const SECOND_CLUE_FILL = '#6b7686'
    const CARD_BG = 'var(--dsw-alias-card-fill, #ffffff)'
    const CARD_BORDER = 'var(--dsw-alias-border-l3, rgba(127,127,127,.28))'
    const TEXT_PRIMARY = 'var(--dsw-alias-label-primary, #1b2230)'
    const TEXT_SECONDARY = 'var(--dsw-alias-label-secondary, #5f6b7c)'

    /* ---------------------------------------------------------------- errors */

    class SpecError extends Error {
      constructor(message) {
        super(message)
        this.name = 'SpecError'
      }
    }

    function fail(message) {
      throw new SpecError(message)
    }

    /* --------------------------------------------------------------- helpers */

    function isPlainObject(value) {
      return value !== null && typeof value === 'object' && !Array.isArray(value)
    }

    function cellKey(r, c) {
      return 'r' + String(r + 1) + 'c' + String(c + 1)
    }

    /**
     * Parse a cell reference. `r7c2` is row 7 / column 2, `b7` is the same cell
     * (column letter a..i + row number).
     */
    function parseCell(text, where) {
      if (typeof text !== 'string') fail(where + ': cell reference must be a string')
      const s = text.trim()
      let m = /^r([1-9])c([1-9])$/i.exec(s)
      if (m) return { r: Number(m[1]) - 1, c: Number(m[2]) - 1 }
      m = /^([a-i])([1-9])$/i.exec(s)
      if (m) return { r: Number(m[2]) - 1, c: m[1].toLowerCase().charCodeAt(0) - 97 }
      fail(where + ': invalid cell reference "' + text + '" (use r7c2 or b7)')
    }

    function parseDigit(raw, where) {
      let n = NaN
      if (typeof raw === 'number') n = raw
      else if (typeof raw === 'string' && /^[1-9]$/.test(raw.trim())) n = Number(raw.trim())
      if (!Number.isInteger(n) || n < 1 || n > 9) fail(where + ': digit must be 1..9')
      return n
    }

    function parseGrid(raw, field, emptyChars) {
      if (typeof raw !== 'string') fail(field + ': expected a 9-row "…/…/…" string')
      const text = raw.trim()
      if (text === '') fail(field + ': grid is empty')
      const rows = text.split('/')
      if (rows.length !== 9) fail(field + ': expected 9 rows separated by "/", got ' + String(rows.length))
      const cells = []
      rows.forEach((row, r) => {
        if (row.length !== 9) fail(field + ': row ' + String(r + 1) + ' must have 9 cells (got ' + String(row.length) + ')')
        for (let c = 0; c < 9; c += 1) {
          const ch = row[c]
          if (emptyChars.indexOf(ch) !== -1) cells.push({ r, c, ch: '.', empty: true })
          else cells.push({ r, c, ch, empty: false })
        }
      })
      return cells
    }

    function softColor(raw, where) {
      if (typeof raw !== 'string') fail(where + ': colour must be a string')
      const s = raw.trim()
      if (HEX_RE.test(s)) return s
      if (Object.prototype.hasOwnProperty.call(SOFT, s)) return SOFT[s]
      if (Object.prototype.hasOwnProperty.call(SHORT_SOFT, s)) return SOFT[SHORT_SOFT[s]]
      fail(where + ': unknown soft colour "' + raw + '"')
    }

    function strongColor(raw, where) {
      if (typeof raw !== 'string') fail(where + ': colour must be a string')
      const s = raw.trim()
      if (HEX_RE.test(s)) return s
      if (Object.prototype.hasOwnProperty.call(STRONG, s)) return STRONG[s]
      fail(where + ': unknown strong colour "' + raw + '"')
    }

    function lookup(map, key) {
      return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined
    }

    function testFills(char, palette, where) {
      if (Object.prototype.hasOwnProperty.call(palette, char)) return palette[char]
      const region = lookup(REGION_SOFT, char)
      if (region !== undefined) return region
      const short = lookup(SHORT_SOFT, char)
      if (short !== undefined) return SOFT[short]
      const soft = lookup(SOFT, char)
      if (soft !== undefined) return soft
      fail(where + ': unknown fill label "' + char + '" (map it in palette or use ".")')
    }

    /** Stable 32-bit FNV-1a fingerprint rendered as 8 lowercase hex chars. */
    function shortHash(text) {
      let hash = 0x811c9dc5
      for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i)
        hash = Math.imul(hash, 0x01000193) >>> 0
      }
      return ('00000000' + hash.toString(16)).slice(-8)
    }

    /* ----------------------------------------------------------- value fields */

    function parseDigitMap(raw, field) {
      const map = new Map()
      if (raw === undefined || raw === null) return map
      if (typeof raw === 'string') {
        const text = raw.trim()
        if (text === '') return map
        if (text.indexOf('=') !== -1 || /[\s,]/.test(text)) {
          const tokens = text.split(/[\s,]+/).filter(Boolean)
          tokens.forEach((token) => {
            const eq = token.indexOf('=')
            if (eq <= 0 || eq === token.length - 1) fail(field + ': expected cell=digit, got "' + token + '"')
            const cell = parseCell(token.slice(0, eq), field)
            const digit = parseDigit(token.slice(eq + 1), field + ' (' + token + ')')
            map.set(cellKey(cell.r, cell.c), digit)
          })
          return map
        }
        const compact = text.split('/').join('')
        if (compact.length !== 81) fail(field + ': expected an 81-cell grid or a "cell=digit" list')
        for (let i = 0; i < 81; i += 1) {
          const ch = compact[i]
          if (ch === '.' || ch === '0' || ch === '-') continue
          if (ch < '1' || ch > '9') fail(field + ': bad character "' + ch + '" in the grid')
          map.set('r' + String(Math.floor(i / 9) + 1) + 'c' + String((i % 9) + 1), Number(ch))
        }
        return map
      }
      if (isPlainObject(raw)) {
        Object.keys(raw).forEach((key) => {
          const cell = parseCell(key, field)
          map.set(cellKey(cell.r, cell.c), parseDigit(raw[key], field + '.' + key))
        })
        return map
      }
      fail(field + ': expected a grid string, a "cell=digit" string or an object')
    }

    function parseCandidates(raw, field) {
      const map = new Map()
      if (raw === undefined || raw === null) return map
      const put = (cellText, value) => {
        const cell = parseCell(cellText, field)
        let digits = null
        if (typeof value === 'number') {
          if (!Number.isInteger(value) || value < 1) fail(field + ' (' + cellText + '): bad candidate code')
          digits = String(value).split('').map(Number)
        } else if (typeof value === 'string') {
          const s = value.trim()
          if (s === '') return
          if (!/^[1-9]+$/.test(s)) fail(field + ' (' + cellText + '): candidates must be digits 1..9')
          digits = s.split('').map(Number)
        } else if (Array.isArray(value)) {
          digits = value.map((item) => parseDigit(item, field + ' (' + cellText + ')'))
        } else {
          fail(field + ' (' + cellText + '): candidates must be a digit string or an array')
        }
        if (!digits.every((digit) => Number.isInteger(digit) && digit >= 1 && digit <= 9)) {
          fail(field + ' (' + cellText + '): candidates must be digits 1..9')
        }
        const sorted = Array.from(new Set(digits)).sort((a, b) => a - b)
        if (sorted.length !== digits.length) fail(field + ' (' + cellText + '): duplicate candidate')
        map.set(cellKey(cell.r, cell.c), sorted)
      }
      if (typeof raw === 'string') {
        raw.trim().split(/[\s,]+/).filter(Boolean).forEach((token) => {
          const eq = token.indexOf('=')
          if (eq <= 0 || eq === token.length - 1) fail(field + ': expected cell=digits, got "' + token + '"')
          put(token.slice(0, eq), token.slice(eq + 1))
        })
        return map
      }
      if (isPlainObject(raw)) {
        Object.keys(raw).forEach((key) => put(key, raw[key]))
        return map
      }
      fail(field + ': expected a "cell=digits" string or an object')
    }

    /* -------------------------------------------------------------- borders */

    function parseBorderRaw(raw, field, addEdge) {
      if (raw === undefined || raw === null) return
      let tokens
      if (typeof raw === 'string') tokens = raw.trim().split(/[\s,]+/).filter(Boolean)
      else if (Array.isArray(raw)) tokens = raw
      else fail(field + ': expected "r7c1|r7c2 …" or an array of edges')
      tokens.forEach((token, index) => {
        if (typeof token !== 'string') fail(field + '[' + String(index) + ']: edge must be a string')
        const parts = token.split('|')
        if (parts.length !== 2) fail(field + ': bad edge "' + token + '" (use cellA|cellB)')
        const a = parseCell(parts[0], field + ' (' + token + ')')
        const b = parseCell(parts[1], field + ' (' + token + ')')
        if (Math.abs(a.r - b.r) + Math.abs(a.c - b.c) !== 1) fail(field + ': edge "' + token + '" is not between two orthogonally adjacent cells')
        addEdge(a, b)
      })
    }

    function parseFrames(raw, field) {
      if (raw === undefined || raw === null) return []
      if (!Array.isArray(raw)) fail(field + ': expected an array of frames')
      return raw.map((entry, index) => {
        const at = field + '[' + String(index) + ']'
        if (!isPlainObject(entry)) fail(at + ': frame must be an object')
        let cells = null
        if (typeof entry.cells === 'string') cells = entry.cells.trim().split(/[\s,]+/).filter(Boolean)
        else if (Array.isArray(entry.cells)) cells = entry.cells
        if (cells === null || cells.length === 0) fail(at + '.cells: expected one or more cells')
        const parsed = cells.map((cell) => parseCell(cell, at + '.cells'))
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
        const color = entry.color === undefined || entry.color === null ? ACCENT : strongColor(entry.color, at + '.color')
        let inset = 5
        if (entry.inset !== undefined && entry.inset !== null) {
          if (typeof entry.inset !== 'number' || !Number.isFinite(entry.inset) || entry.inset < 0 || entry.inset > 24) {
            fail(at + '.inset: expected a number between 0 and 24')
          }
          inset = entry.inset
        }
        return { minR, maxR, minC, maxC, color, inset }
      })
    }

    /* ---------------------------------------------------------------- clues */

    function parseClueValue(raw, where) {
      if (raw === undefined || raw === null || raw === '' || raw === 0 || raw === '0') return null
      const n = typeof raw === 'number' ? raw : Number(raw)
      if (!Number.isInteger(n) || n < 1 || n > 99) fail(where + ': clue must be an integer 1..99')
      return n
    }

    function parseClues(raw, field) {
      if (raw === undefined || raw === null) return null
      if (!isPlainObject(raw)) fail(field + ': expected an object')
      const sides = {}
      let any = false
      SIDES.forEach((side) => {
        const value = raw[side]
        if (value === undefined || value === null) {
          sides[side] = new Array(9).fill(null)
          return
        }
        if (!Array.isArray(value) || value.length !== 9) fail(field + '.' + side + ': expected an array of 9 clue values')
        sides[side] = value.map((item, index) => {
          const clue = parseClueValue(item, field + '.' + side + '[' + String(index + 1) + ']')
          if (clue !== null) any = true
          return clue
        })
      })
      const second = { top: {}, right: {}, bottom: {}, left: {} }
      if (raw.second !== undefined && raw.second !== null) {
        if (!isPlainObject(raw.second)) fail(field + '.second: expected an object')
        Object.keys(raw.second).forEach((side) => {
          if (SIDES.indexOf(side) === -1) fail(field + '.second: unknown side "' + side + '"')
          const source = raw.second[side]
          if (source === undefined || source === null) return
          if (Array.isArray(source)) {
            if (source.length !== 9) fail(field + '.second.' + side + ': expected 9 entries')
            source.forEach((item, index) => {
              const clue = parseClueValue(item, field + '.second.' + side + '[' + String(index + 1) + ']')
              if (clue !== null) {
                second[side][index + 1] = clue
                any = true
              }
            })
            return
          }
          if (!isPlainObject(source)) fail(field + '.second.' + side + ': expected an object or array')
          Object.keys(source).forEach((key) => {
            if (!/^[1-9]$/.test(key)) fail(field + '.second.' + side + ': bad index "' + key + '"')
            const clue = parseClueValue(source[key], field + '.second.' + side + '.' + key)
            if (clue !== null) {
              second[side][Number(key)] = clue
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
        else fail(field + '.hot: expected an array of names such as "left8"')
        tokens.forEach((token) => {
          const m = /^(top|right|bottom|left)([1-9])$/.exec(String(token))
          if (m === null) fail(field + '.hot: bad clue name "' + String(token) + '" (use left8, bottom3 …)')
          hot.add(m[1] + ':' + m[2])
        })
      }
      if (!any) return null
      return { sides, second, hot }
    }

    /* --------------------------------------------------------------- legend */

    function parseLegend(raw, field) {
      if (raw === undefined || raw === null) return []
      if (!Array.isArray(raw)) fail(field + ': expected an array')
      return raw.map((entry, index) => {
        const at = field + '[' + String(index) + ']'
        if (!isPlainObject(entry)) fail(at + ': legend item must be an object')
        if (typeof entry.label !== 'string' || entry.label.trim() === '') fail(at + '.label: expected a non-empty string')
        const kinds = ['color', 'line', 'outline'].filter((key) => entry[key] !== undefined && entry[key] !== null)
        if (kinds.length !== 1) fail(at + ': give exactly one of color (fill), line or outline')
        const kind = kinds[0]
        const color = kind === 'color'
          ? softColor(entry.color, at + '.color')
          : strongColor(entry[kind], at + '.' + kind)
        return { kind: kind === 'color' ? 'fill' : kind, color, label: entry.label }
      })
    }

    function parseNotes(raw, field) {
      if (raw === undefined || raw === null) return []
      if (typeof raw === 'string') return raw.trim() === '' ? [] : [raw]
      if (!Array.isArray(raw)) fail(field + ': expected a string or an array of strings')
      return raw.map((item, index) => {
        if (typeof item !== 'string') fail(field + '[' + String(index) + ']: note must be a string')
        return item
      }).filter((item) => item.trim() !== '')
    }

    /* ------------------------------------------------------------ parseSpec */

    /**
     * Canonical fingerprint + summary for one board state. `parseSpec` calls
     * this for the card as written; the interactive editor calls it again for
     * the edited marks so the displayed tag always matches what is on screen.
     */
    function computeState(parts) {
      const { id, status, values, candidates, fills, borders, borderColor, frames, clues } = parts
      const sortedEntries = (map) => [...map.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      const stateInput = JSON.stringify({
        id,
        values: sortedEntries(values).map(([key, entry]) => [key, entry.digit, entry.isNew]),
        candidates: sortedEntries(candidates),
        fills,
        borders: [...borders.keys()].sort(),
        borderColor,
        frames: frames
          .map((frame) => [frame.minR, frame.maxR, frame.minC, frame.maxC, frame.color, frame.inset])
          .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)),
        clues: clues === null ? null : {
          sides: { top: clues.sides.top, right: clues.sides.right, bottom: clues.sides.bottom, left: clues.sides.left },
          second: Object.fromEntries(SIDES.map((side) => [
            side,
            Object.keys(clues.second[side]).map(Number).sort((a, b) => a - b).map((key) => [key, clues.second[side][key]]),
          ])),
          hot: [...clues.hot].sort(),
        },
      })
      const stateId = shortHash(stateInput)
      const filled = values.size
      const newCount = [...values.values()].filter((entry) => entry.isNew).length
      const candidateCells = candidates.size
      const borderCount = borders.size
      const frameCount = frames.length
      const resolvedStatus = status !== '' ? status : (filled === 0 ? '空盘' : filled === 81 ? '已完成' : '进行中')
      const tag = '@' + id + '#' + stateId
      const summary = resolvedStatus + ' · ' + String(filled) + '/81 格'
        + (newCount > 0 ? '（新填 ' + String(newCount) + '）' : '')
        + ' · 候选 ' + String(candidateCells) + ' 格'
        + ' · 边界 ' + String(borderCount) + ' 条'
        + (frameCount > 0 ? ' · 标注框 ' + String(frameCount) : '')
      return {
        state: { stateId, tag, filled, newCount, candidateCells, borderCount, frameCount, summary },
        resolvedStatus,
      }
    }

    function parseSpec(code) {
      if (typeof code !== 'string') fail('fence body must be text')
      const body = code.trim()
      if (body === '') fail('fence body is empty')
      let raw
      try {
        raw = JSON.parse(body)
      } catch (error) {
        fail('JSON parse error: ' + (error && error.message ? error.message : String(error)))
      }
      if (!isPlainObject(raw)) fail('root must be a JSON object')

      let id = DEFAULT_ID
      if (raw.id !== undefined && raw.id !== null) {
        if (typeof raw.id !== 'string' || !ID_RE.test(raw.id.trim())) {
          fail('id: expected 1-32 characters from A-Z a-z 0-9 _ - (e.g. "MaEw")')
        }
        id = raw.id.trim()
      }
      let status = ''
      if (raw.status !== undefined && raw.status !== null) {
        if (typeof raw.status !== 'string') fail('status: expected a string')
        status = raw.status.trim()
        if (status.length > 80) fail('status: keep it under 80 characters')
      }

      let title = ''
      if (raw.title !== undefined && raw.title !== null) {
        if (typeof raw.title !== 'string') fail('title: expected a string')
        title = raw.title
      }
      let subtitle = ''
      if (raw.subtitle !== undefined && raw.subtitle !== null) {
        if (typeof raw.subtitle !== 'string') fail('subtitle: expected a string')
        subtitle = raw.subtitle
      }
      let alt = ''
      if (raw.alt !== undefined && raw.alt !== null) {
        if (typeof raw.alt !== 'string') fail('alt: expected a string')
        alt = raw.alt
      }
      let width = DEFAULT_WIDTH
      if (raw.width !== undefined && raw.width !== null) {
        if (typeof raw.width !== 'number' || !Number.isFinite(raw.width) || raw.width < 320 || raw.width > 760) {
          fail('width: expected a number between 320 and 760')
        }
        width = raw.width
      }

      let palette = {}
      let paletteRaw = null
      if (raw.palette !== undefined && raw.palette !== null) {
        if (!isPlainObject(raw.palette)) fail('palette: expected an object mapping a one-character label to a colour')
        paletteRaw = raw.palette
        Object.keys(raw.palette).forEach((label) => {
          if (label.length !== 1 || label === '.') fail('palette: label "' + label + '" must be one character and not "."')
          palette[label] = softColor(raw.palette[label], 'palette.' + label)
        })
      }

      // fills
      let fills = new Array(81).fill(null)
      const fillLabels = new Array(81).fill('')
      if (raw.fills !== undefined && raw.fills !== null) {
        const cells = parseGrid(raw.fills, 'fills', '.')
        cells.forEach((cell) => {
          if (cell.empty) return
          fills[cell.r * 9 + cell.c] = testFills(cell.ch, palette, 'fills')
          fillLabels[cell.r * 9 + cell.c] = cell.ch
        })
      }
      // Colours the editor can paint with: always the nine standard soft
      // colours, reusing palette/fill labels that already denote each colour
      // (e.g. `d` = green, `H` = yellow), followed by any custom palette
      // colours that are not one of the nine.
      const rawColorOptions = []
      const seenColor = new Set()
      if (paletteRaw) {
        Object.keys(paletteRaw).forEach((label) => {
          const value = paletteRaw[label]
          rawColorOptions.push({ key: label, name: typeof value === 'string' ? value.trim() : label, hex: palette[label] })
          seenColor.add(label)
        })
      }
      fillLabels.forEach((label) => {
        if (label === '' || seenColor.has(label)) return
        seenColor.add(label)
        const short = lookup(SHORT_SOFT, label)
        const regionHex = lookup(REGION_SOFT, label)
        const softHex = lookup(SOFT, label)
        if (short !== undefined) rawColorOptions.push({ key: label, name: short, hex: SOFT[short] })
        else if (regionHex !== undefined) rawColorOptions.push({ key: label, name: label, hex: regionHex })
        else if (softHex !== undefined) rawColorOptions.push({ key: label, name: label, hex: softHex })
      })
      const colorOptions = []
      const usedRaw = new Set()
      const usedKeys = new Set()
      STANDARD_COLORS.forEach((standard) => {
        const match = rawColorOptions.find((option) => !usedRaw.has(option)
          && (String(option.hex).toLowerCase() === standard.hex.toLowerCase()
            || (typeof option.name === 'string' && option.name.toLowerCase() === standard.name)))
        if (match) {
          usedRaw.add(match)
          colorOptions.push({ key: match.key, name: standard.name, hex: standard.hex })
          usedKeys.add(match.key)
        } else if (!usedKeys.has(standard.key)) {
          colorOptions.push({ key: standard.key, name: standard.name, hex: standard.hex })
          usedKeys.add(standard.key)
        }
      })
      rawColorOptions.forEach((option) => {
        if (usedRaw.has(option) || usedKeys.has(option.key)) return
        usedRaw.add(option)
        usedKeys.add(option.key)
        colorOptions.push(option)
      })

      // values and new digits
      const existing = parseDigitMap(raw.values, 'values')
      const fresh = parseDigitMap(raw.new, 'new')
      const values = new Map()
      existing.forEach((digit, key) => values.set(key, { digit, isNew: false }))
      fresh.forEach((digit, key) => values.set(key, { digit, isNew: true }))

      // candidates
      const candidates = parseCandidates(raw.candidates, 'candidates')

      // borders (explicit edges + optional regions grid)
      const borders = new Map()
      const addEdge = (a, b) => {
        const ia = a.r * 9 + a.c
        const ib = b.r * 9 + b.c
        const key = ia < ib ? ia + '|' + ib : ib + '|' + ia
        if (borders.has(key)) return
        borders.set(key, ia < ib ? { r1: a.r, c1: a.c, r2: b.r, c2: b.c } : { r1: b.r, c1: b.c, r2: a.r, c2: a.c })
      }
      parseBorderRaw(raw.borders, 'borders', addEdge)
      if (raw.regions !== undefined && raw.regions !== null) {
        const cells = parseGrid(raw.regions, 'regions', '.')
        const labels = new Array(81)
        cells.forEach((cell) => { labels[cell.r * 9 + cell.c] = cell.ch })
        for (let r = 0; r < 9; r += 1) {
          for (let c = 0; c < 9; c += 1) {
            const here = labels[r * 9 + c]
            if (here === '.') continue
            if (c < 8) {
              const right = labels[r * 9 + c + 1]
              if (right !== '.' && right !== here) addEdge({ r, c }, { r, c: c + 1 })
            }
            if (r < 8) {
              const below = labels[(r + 1) * 9 + c]
              if (below !== '.' && below !== here) addEdge({ r, c }, { r: r + 1, c })
            }
          }
        }
      }
      let borderColor = DEFAULT_BORDER
      if (raw.borderColor !== undefined && raw.borderColor !== null) {
        borderColor = strongColor(raw.borderColor, 'borderColor')
      }

      const frames = parseFrames(raw.frames, 'frames')
      const clues = parseClues(raw.clues, 'clues')
      const legend = parseLegend(raw.legend, 'legend')
      const notes = parseNotes(raw.notes, 'notes')

      // The tag identifies one board snapshot: lock in everything that changes
      // what the card shows (puzzle id, marks, fills, edges, frames, clues).
      const computed = computeState({ id, status, values, candidates, fills, borders, borderColor, frames, clues })
      // Cell-pair edge keys (`r7c1|r7c2`, lower cell index first), used by the
      // editor and by snapshots; the renderer keeps the numeric-index map.
      const edgeKeys = [...borders.keys()].sort().map((key) => {
        const pair = key.split('|').map(Number)
        return cellKey(Math.floor(pair[0] / 9), pair[0] % 9) + '|' + cellKey(Math.floor(pair[1] / 9), pair[1] % 9)
      })
      return {
        id, status: computed.resolvedStatus, statusInput: status,
        state: computed.state,
        title, subtitle, alt, width, fills, values, candidates, borders, borderColor,
        fillLabels, colorOptions, edgeKeys,
        frames, clues, legend, notes,
      }
    }


    /* --------------------------------------------------------------- editor */

    /** One editable board state derived from a parsed card model. */
    function createEditorState(model) {
      const values = {}
      const fresh = {}
      model.values.forEach((entry, cell) => {
        values[cell] = entry.digit
        if (entry.isNew) fresh[cell] = true
      })
      const candidates = {}
      model.candidates.forEach((digits, cell) => { candidates[cell] = digits.slice() })
      const fills = new Array(81).fill('')
      model.fillLabels.forEach((label, index) => { if (label !== '') fills[index] = label })
      return { values, fresh, candidates, fills, borders: model.edgeKeys.slice() }
    }

    function cellIndexOf(cell) {
      const m = /^r([1-9])c([1-9])$/.exec(String(cell))
      if (m === null) return -1
      return (Number(m[1]) - 1) * 9 + (Number(m[2]) - 1)
    }

    /** All cells in the axis-aligned rectangle between two cells (row-major, inclusive). */
    function rangeCells(a, b) {
      const ia = cellIndexOf(a)
      const ib = cellIndexOf(b)
      if (ia < 0 || ib < 0) return []
      const ra = Math.floor(ia / 9), ca = ia % 9
      const rb = Math.floor(ib / 9), cb = ib % 9
      const out = []
      for (let r = Math.min(ra, rb); r <= Math.max(ra, rb); r += 1) {
        for (let c = Math.min(ca, cb); c <= Math.max(ca, cb); c += 1) out.push(cellKey(r, c))
      }
      return out
    }

    function edgeKeyForCells(aIndex, bIndex) {
      const lo = Math.min(aIndex, bIndex)
      const hi = Math.max(aIndex, bIndex)
      return cellKey(Math.floor(lo / 9), lo % 9) + '|' + cellKey(Math.floor(hi / 9), hi % 9)
    }

    function borderMapFromKeys(keys) {
      const map = new Map()
      ;(keys || []).forEach((key) => {
        const parts = String(key).split('|')
        if (parts.length !== 2) return
        const a = parseCell(parts[0], 'editor.borders')
        const b = parseCell(parts[1], 'editor.borders')
        const ia = a.r * 9 + a.c
        const ib = b.r * 9 + b.c
        if (ia === ib) return
        const lo = Math.min(ia, ib)
        const hi = Math.max(ia, ib)
        const mapKey = lo + '|' + hi
        if (map.has(mapKey)) return
        const first = ia <= ib ? a : b
        const second = ia <= ib ? b : a
        map.set(mapKey, { r1: first.r, c1: first.c, r2: second.r, c2: second.c })
      })
      return map
    }

    function neighborFor(cell, side) {
      const index = cellIndexOf(cell)
      if (index < 0) return null
      const r = Math.floor(index / 9)
      const c = index % 9
      if (side === 'up') return r > 0 ? cellKey(r - 1, c) : null
      if (side === 'down') return r < 8 ? cellKey(r + 1, c) : null
      if (side === 'left') return c > 0 ? cellKey(r, c - 1) : null
      if (side === 'right') return c < 8 ? cellKey(r, c + 1) : null
      return null
    }

    /**
     * Pure edit transition. Returns a fresh editor state, or the same object
     * when the action changes nothing. The cell is addressed by `action.cell`.
     * types: fill, clearValue, candidate, clearCandidates, color, border.
     */
    function applyEditorAction(editor, action) {
      if (!editor || !action || typeof action !== 'object') return editor
      const cell = typeof action.cell === 'string' ? action.cell : ''
      const index = cellIndexOf(cell)
      if (index < 0) return editor
      const next = {
        values: Object.assign({}, editor.values),
        fresh: Object.assign({}, editor.fresh),
        candidates: Object.assign({}, editor.candidates),
        fills: editor.fills.slice(),
        borders: editor.borders.slice(),
      }
      const type = action.type
      if (type === 'fill') {
        const digit = Number(action.digit)
        if (!Number.isInteger(digit) || digit < 1 || digit > 9) return editor
        if (next.values[cell] === digit) return editor
        next.values[cell] = digit
        delete next.fresh[cell]
        delete next.candidates[cell]
        return next
      }
      if (type === 'clearValue') {
        if (!(cell in next.values) && !(cell in next.fresh)) return editor
        delete next.values[cell]
        delete next.fresh[cell]
        return next
      }
      if (type === 'candidate') {
        const digit = Number(action.digit)
        if (!Number.isInteger(digit) || digit < 1 || digit > 9) return editor
        // A cell holding a 填数 digit can be switched to candidates directly:
        // the fill is removed, then the pressed digit toggles as a candidate.
        if (cell in next.values) { delete next.values[cell]; delete next.fresh[cell] }
        const current = (next.candidates[cell] || []).slice()
        const at = current.indexOf(digit)
        if (at >= 0) current.splice(at, 1)
        else { current.push(digit); current.sort((a, b) => a - b) }
        if (current.length === 0) delete next.candidates[cell]
        else next.candidates[cell] = current
        return next
      }
      if (type === 'clearCandidates') {
        // Candidate-mode clear also removes a 填数 digit in that cell, so users
        // can delete/clear a filled number without switching to 填数 first.
        let changed = false
        if (cell in next.candidates) { delete next.candidates[cell]; changed = true }
        if (cell in next.values) { delete next.values[cell]; changed = true }
        if (cell in next.fresh) { delete next.fresh[cell]; changed = true }
        return changed ? next : editor
      }
      if (type === 'color') {
        const label = typeof action.label === 'string' ? action.label : ''
        if (label !== '' && label.length !== 1) return editor
        if (next.fills[index] === label) return editor
        next.fills[index] = label
        return next
      }
      if (type === 'border') {
        const other = neighborFor(cell, action.side)
        if (other === null) return editor
        const key = edgeKeyForCells(index, cellIndexOf(other))
        const at = next.borders.indexOf(key)
        if (at >= 0) next.borders.splice(at, 1)
        else { next.borders.push(key); next.borders.sort() }
        return next
      }
      return editor
    }

    /** Recompute the display model (and tag) for an edited state. */
    function editorToModel(baseModel, editor) {
      const values = new Map()
      Object.keys(editor.values).forEach((cell) => {
        values.set(cell, { digit: editor.values[cell], isNew: Boolean(editor.fresh[cell]) })
      })
      const candidates = new Map()
      Object.keys(editor.candidates).forEach((cell) => {
        if (cell in editor.values) return
        const digits = editor.candidates[cell]
        if (Array.isArray(digits) && digits.length > 0) candidates.set(cell, digits.slice().sort((a, b) => a - b))
      })
      const hexByLabel = new Map(baseModel.colorOptions.map((option) => [option.key, option.hex]))
      const fills = editor.fills.map((label) => {
        if (label === '') return null
        return hexByLabel.has(label) ? hexByLabel.get(label) : null
      })
      const borders = borderMapFromKeys(editor.borders)
      const computed = computeState({
        id: baseModel.id,
        status: baseModel.statusInput,
        values,
        candidates,
        fills,
        borders,
        borderColor: baseModel.borderColor,
        frames: baseModel.frames,
        clues: baseModel.clues,
      })
      return Object.assign({}, baseModel, {
        status: computed.resolvedStatus,
        state: computed.state,
        values,
        candidates,
        fills,
        borders,
        edgeKeys: editor.borders.slice(),
        fillLabels: editor.fills.slice(),
      })
    }

    function cellFromKey(key) {
      return /^r[1-9]c[1-9]$/.test(key)
    }

    /** Validate/normalize a saved draft against its card; null when unusable. */
    function normalizeEditorState(baseModel, candidate) {
      if (!isPlainObject(candidate)) return null
      const initial = createEditorState(baseModel)
      const out = {
        values: {},
        fresh: {},
        candidates: {},
        fills: initial.fills.slice(),
        borders: initial.borders.slice(),
      }
      if (isPlainObject(candidate.values)) {
        Object.keys(candidate.values).forEach((cell) => {
          const digit = Number(candidate.values[cell])
          if (cellFromKey(cell) && Number.isInteger(digit) && digit >= 1 && digit <= 9) out.values[cell] = digit
        })
      }
      if (isPlainObject(candidate.fresh)) {
        Object.keys(candidate.fresh).forEach((cell) => {
          if (cell in out.values && candidate.fresh[cell]) out.fresh[cell] = true
        })
      }
      if (isPlainObject(candidate.candidates)) {
        Object.keys(candidate.candidates).forEach((cell) => {
          if (!cellFromKey(cell) || cell in out.values) return
          const digits = Array.isArray(candidate.candidates[cell]) ? candidate.candidates[cell] : []
          const clean = digits.map(Number).filter((d, i, arr) => Number.isInteger(d) && d >= 1 && d <= 9 && arr.indexOf(d) === i).sort((a, b) => a - b)
          if (clean.length > 0) out.candidates[cell] = clean
        })
      }
      const validColors = new Set(baseModel.colorOptions.map((option) => option.key))
      if (Array.isArray(candidate.fills) && candidate.fills.length === 81) {
        candidate.fills.forEach((label, index) => { if (typeof label === 'string' && (label === '' || validColors.has(label))) out.fills[index] = label })
      }
      if (Array.isArray(candidate.borders)) {
        const seen = new Set()
        const edges = []
        candidate.borders.forEach((key) => {
          if (typeof key !== 'string') return
          const parts = key.split('|')
          if (parts.length !== 2 || !cellFromKey(parts[0]) || !cellFromKey(parts[1])) return
          const a = parseCell(parts[0], 'draft.border')
          const b = parseCell(parts[1], 'draft.border')
          const ia = a.r * 9 + a.c
          const ib = b.r * 9 + b.c
          if (Math.abs(ia - ib) !== 1 && Math.abs(ia - ib) !== 9) return
          if (a.r === b.r && a.c === b.c) return
          const canonical = edgeKeyForCells(ia, ib)
          if (!seen.has(canonical)) { seen.add(canonical); edges.push(canonical) }
        })
        out.borders = edges.sort()
      }
      try {
        editorToModel(baseModel, out)
      } catch {
        return null
      }
      return out
    }

    function tagRefFor(id, stateId, purpose) {
      return '@' + id + '#' + stateId + ':' + purpose
    }

    function snapshotClues(clues) {
      if (clues === null) return null
      return {
        top: clues.sides.top.slice(),
        right: clues.sides.right.slice(),
        bottom: clues.sides.bottom.slice(),
        left: clues.sides.left.slice(),
        second: Object.fromEntries(SIDES.map((side) => [
          side,
          Object.fromEntries(Object.keys(clues.second[side]).map(Number).sort((a, b) => a - b).map((index) => [String(index), clues.second[side][index]])),
        ])),
        hot: [...clues.hot].sort().map((name) => name.replace(':', '')),
      }
    }

    /**
     * The data the Host stores under the tag. It is deliberately explicit and
     * agent-friendly: marks, candidates, colours, borders and the rule data in
     * one JSON object; it is always the edited state, never the card's
     * original fence.
     */
    function makeSnapshot(baseModel, editor, displayModel, purpose) {
      const colorNameByKey = new Map(baseModel.colorOptions.map((option) => [option.key, option.name]))
      const values = {}
      Object.keys(editor.values).sort().forEach((cell) => { values[cell] = editor.values[cell] })
      let valuesText = ''
      for (let index = 0; index < 81; index += 1) {
        const cell = cellKey(Math.floor(index / 9), index % 9)
        valuesText += cell in editor.values ? String(editor.values[cell]) : '0'
      }
      const candidates = {}
      Object.keys(editor.candidates).sort().forEach((cell) => {
        if (!(cell in editor.values) && editor.candidates[cell].length > 0) candidates[cell] = editor.candidates[cell].slice()
      })
      const colors = {}
      const colorGroups = {}
      editor.fills.forEach((label, index) => {
        if (label === '') return
        const cell = cellKey(Math.floor(index / 9), index % 9)
        const name = colorNameByKey.has(label) ? colorNameByKey.get(label) : label
        colors[cell] = name
        if (!colorGroups[name]) colorGroups[name] = []
        colorGroups[name].push(cell)
      })
      const fillsText = []
      for (let r = 0; r < 9; r += 1) fillsText.push(editor.fills.slice(r * 9, r * 9 + 9).map((label) => label || '.').join(''))
      return {
        schema: 'sudoku-board/snapshot@1',
        puzzle: baseModel.id,
        stateId: displayModel.state.stateId,
        tag: displayModel.state.tag,
        ref: tagRefFor(baseModel.id, displayModel.state.stateId, purpose),
        purpose,
        summary: displayModel.state.summary,
        originalTag: baseModel.state.tag,
        edited: displayModel.state.stateId !== baseModel.state.stateId,
        newCells: Object.keys(editor.fresh).filter((cell) => cell in editor.values).sort(),
        values,
        valuesText,
        candidates,
        colors,
        colorGroups,
        fills: fillsText.join('/'),
        borders: editor.borders.slice(),
        frames: baseModel.frames.map((frame) => ({
          rows: [frame.minR + 1, frame.maxR + 1],
          cols: [frame.minC + 1, frame.maxC + 1],
          color: frame.color,
          inset: frame.inset,
        })),
        clues: snapshotClues(baseModel.clues),
        borderColor: baseModel.borderColor,
        title: baseModel.title,
        subtitle: baseModel.subtitle,
        savedAt: new Date().toISOString(),
      }
    }

    /* -------------------------------------------------------------- geometry */

    function geometry(hasClues) {
      if (hasClues) {
        return {
          x0: 84, y0: 78, width: 740, height: 730,
          topMain: 50, topSecond: 23,
          bottomMain: 78 + GRID + 24, bottomSecond: 78 + GRID + 59,
          leftMain: 54, leftSecond: 20,
          rightMain: 84 + GRID + 26, rightSecond: 84 + GRID + 58,
        }
      }
      return { x0: 10, y0: 10, width: GRID + 20, height: GRID + 20 }
    }

    function cellX(geo, c) { return geo.x0 + (c + 0.5) * CELL }
    function cellY(geo, r) { return geo.y0 + (r + 0.5) * CELL }

    /* ---------------------------------------------------------------- pieces */

    function renderClues(model, geo, nodes) {
      if (model.clues === null) return
      const { sides, second, hot } = model.clues
      SIDES.forEach((side) => {
        const values = sides[side]
        for (let i = 0; i < 9; i += 1) {
          const value = values[i]
          if (value === null) continue
          const isHot = hot.has(side + ':' + String(i + 1))
          let x
          let y
          if (side === 'top') { x = cellX(geo, i); y = geo.topMain }
          else if (side === 'bottom') { x = cellX(geo, i); y = geo.bottomMain }
          else if (side === 'left') { x = geo.leftMain; y = cellY(geo, i) }
          else { x = geo.rightMain; y = cellY(geo, i) }
          nodes.push(h('text', {
            key: 'clue:' + side + ':' + String(i + 1),
            x, y, textAnchor: 'middle', dominantBaseline: 'central',
            fontSize: isHot ? 23 : 20, fontWeight: isHot ? 800 : 600,
            fill: isHot ? CLUE_HOT_FILL : CLUE_FILL,
          }, String(value)))
        }
        const secondValues = second[side]
        Object.keys(secondValues).forEach((indexKey) => {
          const index = Number(indexKey) - 1
          const value = secondValues[indexKey]
          let x
          let y
          if (side === 'top') { x = cellX(geo, index); y = geo.topSecond }
          else if (side === 'bottom') { x = cellX(geo, index); y = geo.bottomSecond }
          else if (side === 'left') { x = geo.leftSecond; y = cellY(geo, index) }
          else { x = geo.rightSecond; y = cellY(geo, index) }
          nodes.push(h('text', {
            key: 'clue2:' + side + ':' + indexKey,
            x, y, textAnchor: 'middle', dominantBaseline: 'central',
            fontSize: 19, fontWeight: 600, fill: SECOND_CLUE_FILL,
          }, String(value)))
        })
      })
    }

    function renderBoardSvg(model, options) {
      const opts = options || {}
      const interactive = typeof opts.onSelectCell === 'function'
      const fit = Boolean(opts.fit)
      const geo = geometry(model.clues !== null)
      const cells = []
      const overlay = []
      const { x0, y0 } = geo

      // cell fills (the click targets when the editor is active)
      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          const fill = model.fills[r * 9 + c]
          const cell = cellKey(r, c)
          const props = {
            key: 'fill:' + String(r) + ':' + String(c),
            x: x0 + c * CELL, y: y0 + r * CELL, width: CELL, height: CELL,
            fill: fill === null ? '#ffffff' : fill,
          }
          if (interactive) {
            props['data-cell'] = cell
            props.onClick = (event) => opts.onSelectCell(cell, event)
            if (typeof opts.onCellPointerDown === 'function') {
              props.onPointerDown = (event) => opts.onCellPointerDown(cell, event)
              props.onContextMenu = (event) => { try { event.preventDefault() } catch { /* ignore */ } }
            }
            props.style = { cursor: 'pointer' }
          }
          cells.push(h('rect', props))
        }
      }

      // fine grid
      for (let i = 0; i <= 9; i += 1) {
        overlay.push(h('line', {
          key: 'gv:' + String(i), x1: x0 + i * CELL, y1: y0, x2: x0 + i * CELL, y2: y0 + GRID,
          stroke: GRID_LINE, strokeWidth: 1,
        }))
        overlay.push(h('line', {
          key: 'gh:' + String(i), x1: x0, y1: y0 + i * CELL, x2: x0 + GRID, y2: y0 + i * CELL,
          stroke: GRID_LINE, strokeWidth: 1,
        }))
      }

      // explicit / derived region borders
      // Two side-by-side cells share a VERTICAL edge at the boundary between
      // their columns (spanning one row); two stacked cells share a HORIZONTAL
      // edge at the boundary between their rows (spanning one column).
      model.borders.forEach((edge, key) => {
        let ex1
        let ey1
        let ex2
        let ey2
        if (edge.r1 === edge.r2) {
          const boundaryX = x0 + Math.max(edge.c1, edge.c2) * CELL
          ex1 = boundaryX
          ey1 = y0 + edge.r1 * CELL
          ex2 = boundaryX
          ey2 = y0 + (edge.r1 + 1) * CELL
        } else {
          const boundaryY = y0 + Math.max(edge.r1, edge.r2) * CELL
          ex1 = x0 + edge.c1 * CELL
          ey1 = boundaryY
          ex2 = x0 + (edge.c1 + 1) * CELL
          ey2 = boundaryY
        }
        overlay.push(h('line', {
          key: 'border:' + key, 'data-sb-border': key, x1: ex1, y1: ey1, x2: ex2, y2: ey2,
          stroke: model.borderColor, strokeWidth: 4.6, strokeLinecap: 'round',
        }))
      })

      // frames around cell groups
      model.frames.forEach((frame, index) => {
        const x = x0 + frame.minC * CELL + frame.inset
        const y = y0 + frame.minR * CELL + frame.inset
        const w = (frame.maxC - frame.minC + 1) * CELL - 2 * frame.inset
        const hh = (frame.maxR - frame.minR + 1) * CELL - 2 * frame.inset
        overlay.push(h('rect', {
          key: 'frame:' + String(index), x, y, width: w, height: hh, rx: 10,
          fill: 'none', stroke: frame.color, strokeWidth: 3.2,
        }))
      })

      // placed digits
      model.values.forEach((entry, key) => {
        const m = /^r([1-9])c([1-9])$/.exec(key)
        if (m === null) return
        const r = Number(m[1]) - 1
        const c = Number(m[2]) - 1
        if (entry.isNew) {
          overlay.push(h('text', {
            key: 'value:' + key, 'data-sb-value': key, 'data-sb-new': '', x: cellX(geo, c), y: cellY(geo, r),
            textAnchor: 'middle', dominantBaseline: 'central',
            fontSize: 38, fontWeight: 800, fill: ACCENT,
            stroke: '#ffffff', strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round',
          }, String(entry.digit)))
        } else {
          overlay.push(h('text', {
            key: 'value:' + key, 'data-sb-value': key, x: cellX(geo, c), y: cellY(geo, r),
            textAnchor: 'middle', dominantBaseline: 'central',
            fontSize: 37, fontWeight: 700, fill: DIGIT_FILL,
          }, String(entry.digit)))
        }
      })

      // candidates: a small 3×3 digit table inside each cell. Cells covered
      // by a frame use a smaller inner box so the frame stroke never touches
      // the outer candidate glyphs.
      const framedCells = new Set()
      model.frames.forEach((frame) => {
        for (let r = frame.minR; r <= frame.maxR; r += 1) {
          for (let c = frame.minC; c <= frame.maxC; c += 1) {
            framedCells.add('r' + String(r + 1) + 'c' + String(c + 1))
          }
        }
      })
      model.candidates.forEach((digits, key) => {
        if (model.values.has(key)) return
        const m = /^r([1-9])c([1-9])$/.exec(key)
        if (m === null) return
        const r = Number(m[1]) - 1
        const c = Number(m[2]) - 1
        const tight = framedCells.has(key)
        const inset = tight ? 9 : 0
        const box = CELL - 2 * inset
        const left = x0 + c * CELL + inset
        const top = y0 + r * CELL + inset
        digits.forEach((digit) => {
          const slotRow = Math.floor((digit - 1) / 3)
          const slotCol = (digit - 1) % 3
          overlay.push(h('text', {
            key: 'cand:' + key + ':' + String(digit), 'data-sb-candidate': key + ':' + String(digit),
            x: left + (slotCol + 0.5) * (box / 3),
            y: top + (slotRow + 0.5) * (box / 3),
            textAnchor: 'middle', dominantBaseline: 'central',
            fontSize: tight ? 13.5 : 16, fontWeight: 700, fill: CANDIDATE_FILL,
          }, String(digit)))
        })
      })

      renderClues(model, geo, overlay)

      // board outline
      overlay.push(h('rect', {
        key: 'outline', x: x0, y: y0, width: GRID, height: GRID,
        fill: 'none', stroke: '#1f2836', strokeWidth: 3,
      }))

      // selected cell(s) (editor only). `selectedCells` supports multi-select:
      // the last cell is the primary/anchor and gets no fill; extra cells get a
      // light blue fill so all selected cells are visible.
      const selectedList = Array.isArray(opts.selectedCells)
        ? opts.selectedCells
        : (opts.selectedCell ? [opts.selectedCell] : [])
      selectedList.forEach((cell, selIndex) => {
        const index = cellIndexOf(cell)
        if (index < 0) return
        const r = Math.floor(index / 9)
        const c = index % 9
        const isPrimary = selIndex === selectedList.length - 1
        overlay.push(h('rect', {
          key: 'selection:' + cell, 'data-sb-selection': '', 'data-sb-selection-cell': cell,
          'data-sb-selection-primary': isPrimary ? '' : undefined,
          x: x0 + c * CELL + 1.5, y: y0 + r * CELL + 1.5,
          width: CELL - 3, height: CELL - 3, rx: 5,
          fill: isPrimary ? 'none' : 'rgba(15,85,194,.10)', stroke: ACCENT, strokeWidth: 3.2,
        }))
      })

      const label = model.alt || model.title || '数独盘面 / Sudoku board'
      return h('svg', {
        viewBox: '0 0 ' + String(geo.width) + ' ' + String(geo.height),
        width: '100%',
        height: fit ? '100%' : undefined,
        preserveAspectRatio: fit ? 'xMidYMid meet' : undefined,
        role: 'img',
        'aria-label': label,
        'data-sb-svg': '',
        style: { display: 'block', width: '100%', height: fit ? '100%' : 'auto', fontFamily: 'inherit', touchAction: 'manipulation' },
      },
      h('title', { key: 'title' }, label),
      h('g', { key: 'cells' }, cells),
      h('g', { key: 'overlay', pointerEvents: 'none' }, overlay))
    }

    function renderLegendItem(item, index) {
      let swatch
      if (item.kind === 'fill') {
        swatch = h('span', {
          key: 'sw', style: {
            flex: '0 0 14px', width: '14px', height: '14px', borderRadius: '4px',
            background: item.color, border: '1px solid rgba(15,23,42,.14)', display: 'inline-block',
          },
        })
      } else if (item.kind === 'line') {
        swatch = h('span', {
          key: 'sw', style: {
            flex: '0 0 18px', width: '18px', height: '14px', borderRadius: '4px',
            background: '#ffffff', border: '1px solid rgba(15,23,42,.12)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          },
        }, h('span', {
          style: { width: '12px', height: '0', borderTop: '4px solid ' + item.color, display: 'block' },
        }))
      } else {
        swatch = h('span', {
          key: 'sw', style: {
            flex: '0 0 16px', width: '16px', height: '16px', borderRadius: '4px',
            background: '#ffffff', border: '1px solid rgba(15,23,42,.12)',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          },
        }, h('span', {
          style: {
            width: '10px', height: '10px', borderRadius: '2px',
            border: '2.5px solid ' + item.color, display: 'block', boxSizing: 'border-box',
          },
        }))
      }
      return h('span', {
        key: 'legend:' + String(index),
        style: { display: 'inline-flex', alignItems: 'center', gap: '7px', maxWidth: '100%' },
      }, swatch, h('span', { style: { overflowWrap: 'anywhere' } }, item.label))
    }

    /**
     * "Insert tag" button. Clicking inserts a reference chip such as
     * `@MaEw#3f2a9c1d` into the current Session's composer (the Host's
     * `conversation` service -> `addReferences`). The tag carries the puzzle
     * id and the card's board-state fingerprint, so the agent can tell which
     * snapshot a message refers to. Falls back to plain text insertion when
     * the reference path is unavailable.
     */
    /* ------------------------------------------------------------- tag row */

    function renderMetaRow(model, opts) {
      const edited = Boolean(opts.edited)
      const busy = opts.busy || ''
      const feedback = opts.feedback || { text: '', ok: true }
      const onTag = opts.onTag
      // Right-sidebar top bar: the internal fingerprint tag is not shown to the
      // user (it stays in snapshot/insert payloads), the row is a single line
      // with a fixed-height feedback row (so tag feedback never resizes the
      // board), and buttons are larger on wide/desktop panes.
      const hideTag = Boolean(opts.hideTag)
      const large = Boolean(opts.largeButtons)
      const tagButtons = PURPOSE_KEYS.map((purpose) => {
        const info = PURPOSES[purpose]
        const ref = tagRefFor(model.id, model.state.stateId, purpose)
        const buttonStyle = hideTag ? {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          height: large ? '32px' : '24px', padding: large ? '0 14px' : '0 9px',
          borderRadius: '999px', border: '1px solid rgba(16,85,194,.28)',
          background: '#ffffff', color: '#0f4fa8', fontFamily: 'inherit',
          fontSize: large ? '13px' : '11.5px', fontWeight: 650, lineHeight: 1,
          cursor: busy !== '' ? 'default' : 'pointer', whiteSpace: 'nowrap',
          opacity: busy !== '' && busy !== purpose ? 0.5 : 1, boxSizing: 'border-box', flex: '0 0 auto',
        } : {
          padding: '1px 8px', borderRadius: '999px', border: '1px solid rgba(16,85,194,.28)',
          background: '#ffffff', color: '#0f4fa8', fontFamily: 'inherit', fontSize: '11.5px',
          fontWeight: 650, lineHeight: 1.6, cursor: busy !== '' ? 'default' : 'pointer',
          opacity: busy !== '' && busy !== purpose ? 0.5 : 1, whiteSpace: 'nowrap',
        }
        return h('button', {
          key: 'tag-action:' + purpose,
          type: 'button',
          'data-sb-tag-action': purpose,
          disabled: busy !== '',
          onClick: () => onTag(purpose),
          title: info.hint + (hideTag ? '' : ' → ' + ref),
          'aria-label': info.hint + (hideTag ? '' : '，插入 ' + ref),
          style: buttonStyle,
        }, busy === purpose ? '…' : info.label)
      })

      const idChip = h('span', {
        key: 'id',
        'data-sb-id': '',
        title: '题目编号',
        style: {
          display: 'inline-block', padding: large ? '2px 10px' : '1px 8px', borderRadius: '999px',
          background: '#eaf2ff', border: '1px solid rgba(16,85,194,.22)',
          color: '#0f4fa8', fontSize: large ? '13px' : '12px', fontWeight: 750,
          lineHeight: large ? 1.5 : 1.6, whiteSpace: 'nowrap', flex: '0 0 auto',
        },
      }, '编号 ' + model.id)
      const editedChip = edited ? h('span', {
        key: 'edited',
        'data-sb-edited': '',
        title: '盘面已在本卡中修改过；点「恢复原盘」可还原',
        style: {
          display: 'inline-block', padding: large ? '1px 8px' : '0 6px', borderRadius: '999px',
          background: 'rgba(16,85,194,.12)', color: '#0f4fa8',
          fontSize: large ? '12px' : '11px', fontWeight: 700,
          lineHeight: large ? 1.6 : 1.7, whiteSpace: 'nowrap', flex: '0 0 auto',
        },
      }, '已改') : null
      const tagChip = hideTag ? null : h('span', {
        key: 'tag',
        title: '当前盘面的内容指纹；编辑后自动更新。点右侧按钮插入 tag 并保存盘面快照',
        style: {
          display: 'inline-flex', alignItems: 'center', gap: '5px', flex: '0 0 auto',
          padding: '1px 8px', borderRadius: '999px', background: '#eaf2ff',
          border: '1px solid rgba(16,85,194,.24)', color: '#0f4fa8', fontWeight: 700,
          whiteSpace: 'nowrap',
        },
      },
      h('span', {
        key: 'tagvalue', 'data-sb-tag-value': model.state.tag,
        style: { fontVariantNumeric: 'tabular-nums', letterSpacing: '.1px' },
      }, model.state.tag))

      return h('div', {
        key: 'meta',
        'data-sb-meta': '',
        'data-sb-meta-mode': hideTag ? 'sidebar' : 'card',
        style: {
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: large ? '5px 8px' : '5px 8px',
          width: '100%', boxSizing: 'border-box', margin: '0 0 9px', padding: large ? '6px 10px' : '5px 8px',
          borderRadius: '10px', border: '1px solid rgba(16,85,194,.20)', background: 'rgba(16,85,194,.045)',
          color: TEXT_SECONDARY, fontFamily: 'inherit', fontSize: large ? '12.5px' : '12px', fontWeight: 500,
          lineHeight: 1.5, minWidth: 0,
        },
      },
      idChip,
      h('span', {
        key: 'taggroup',
        'data-sb-tag-group': '',
        style: hideTag ? {
          display: 'inline-flex', alignItems: 'center', flexWrap: 'nowrap', gap: large ? '6px' : '4px',
          justifyContent: 'flex-end', flex: '0 1 auto', marginLeft: 'auto', minWidth: 0,
        } : {
          display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px',
          justifyContent: 'flex-end', flex: '1 0 100%', minWidth: 0,
        },
      }, editedChip, tagChip, tagButtons),
      hideTag ? null : h('span', {
        key: 'feedback',
        'data-sb-tag-feedback': '',
        role: 'status',
        'aria-live': 'polite',
        style: {
          flex: '1 0 100%', fontSize: '11.5px', lineHeight: 1.4, minHeight: '0',
          color: feedback.ok ? '#1c7a4d' : '#b23a30',
        },
      }, feedback.text))
    }

    /* -------------------------------------------------------------- toolbar */

    function renderEditorToolbar(props) {
      const { editor, selected, mode, edited, resetArmed, colorOptions, onMode, onAction, onReset } = props
      // Right-sidebar layout: fixed-height rows (so switching tools/selection never
      // resizes the board) and larger controls when the pane is wide / on desktop.
      const sidebarLayout = Boolean(props.sidebarLayout)
      const large = Boolean(props.largeControls)
      const tagFeedback = props.tagFeedback || null
      // Mobile (compact) option buttons are bigger and wrap into a fixed
      // two-row grid: digits/candidates 1-5 / 6-9+清除, colours 5 or 6 per row,
      // borders 2×2. The grid height is fixed across tools so switching modes
      // never resizes the board.
      const rowOption = large ? 36 : 40
      const optionAreaH = large ? rowOption : rowOption * 2 + 6
      const rowTabs = large ? 32 : 26
      const rowInfo = large ? 32 : 26
      const rowNote = large ? 18 : 16
      const selCells = Array.isArray(props.selectedCells) ? props.selectedCells : (selected ? [selected] : [])
      const selCount = selCells.length
      const multi = selCount > 1
      const index = selected ? cellIndexOf(selected) : -1
      const value = selected ? editor.values[selected] : undefined
      const cands = selected && editor.candidates[selected] ? editor.candidates[selected] : []
      const colorLabel = index >= 0 ? (editor.fills[index] || '') : ''
      const colorName = colorLabel === '' ? '' : ((colorOptions.find((option) => option.key === colorLabel) || {}).name || colorLabel)
      const colorForCell = (cell) => {
        const i = cellIndexOf(cell)
        return i >= 0 ? (editor.fills[i] || '') : ''
      }
      const hasValueForCell = (cell) => Boolean(editor.values && editor.values[cell] !== undefined)
      const hasCandsForCell = (cell) => Boolean(editor.candidates && Array.isArray(editor.candidates[cell]) && editor.candidates[cell].length > 0)
      const anyValue = selCells.some(hasValueForCell)
      const anyCands = selCells.some(hasCandsForCell)
      let selectedText = '未选格'
      if (selected) {
        let what = '空'
        if (value !== undefined) what = '= ' + String(value)
        else if (cands.length > 0) what = '候选 ' + cands.join(' ')
        else if (colorName !== '') what = colorName
        selectedText = multi ? ('已选 ' + String(selCount) + ' 格 · ' + selected) : (selected + ' · ' + what)
      }

      const tabs = TOOL_SHORTCUTS.map(([key, label, shortcut]) => h('button', {
        key: 'tab:' + key,
        type: 'button',
        'data-sb-tool': key,
        'aria-pressed': mode === key,
        'aria-keyshortcuts': shortcut,
        title: label + '（快捷键 ' + shortcut + '）',
        onClick: () => onMode(key),
        style: sidebarLayout ? {
          height: rowTabs + 'px', padding: large ? '0 13px' : '0 9px', borderRadius: '999px', fontFamily: 'inherit',
          fontSize: large ? '13px' : '11.5px', fontWeight: 650, lineHeight: 1, cursor: 'pointer', whiteSpace: 'nowrap',
          display: 'inline-flex', alignItems: 'center', flex: '0 0 auto', boxSizing: 'border-box',
          border: mode === key ? '1px solid #0f4fa8' : '1px solid rgba(16,85,194,.25)',
          background: mode === key ? '#0f4fa8' : '#ffffff',
          color: mode === key ? '#ffffff' : '#0f4fa8',
        } : {
          padding: '3px 9px', borderRadius: '999px', fontFamily: 'inherit', fontSize: '11.5px',
          fontWeight: 650, lineHeight: 1.5, cursor: 'pointer', whiteSpace: 'nowrap',
          border: mode === key ? '1px solid #0f4fa8' : '1px solid rgba(16,85,194,.25)',
          background: mode === key ? '#0f4fa8' : '#ffffff',
          color: mode === key ? '#ffffff' : '#0f4fa8',
        },
      }, label))

      const reset = h('button', {
        key: 'reset',
        type: 'button',
        'data-sb-reset': '',
        disabled: !edited,
        onClick: onReset,
        title: edited ? '恢复卡片原始盘面（放弃当前修改；需再点一次确认）' : '当前没有修改',
        style: sidebarLayout ? {
          height: rowInfo + 'px', padding: large ? '0 12px' : '0 8px', borderRadius: '999px', fontFamily: 'inherit',
          fontSize: large ? '12px' : '11px', fontWeight: 600, lineHeight: 1, cursor: edited ? 'pointer' : 'default',
          whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', flex: '0 0 auto', boxSizing: 'border-box',
          border: '1px solid ' + (resetArmed ? 'rgba(178,58,48,.55)' : 'rgba(127,127,127,.28)'),
          background: resetArmed ? 'rgba(178,58,48,.08)' : '#ffffff',
          color: resetArmed ? '#b23a30' : '#5f6b7c', opacity: edited ? 1 : 0.45,
        } : {
          padding: '3px 8px', borderRadius: '999px', fontFamily: 'inherit', fontSize: '11px',
          fontWeight: 600, lineHeight: 1.5, cursor: edited ? 'pointer' : 'default', whiteSpace: 'nowrap',
          border: '1px solid ' + (resetArmed ? 'rgba(178,58,48,.55)' : 'rgba(127,127,127,.28)'),
          background: resetArmed ? 'rgba(178,58,48,.08)' : '#ffffff',
          color: resetArmed ? '#b23a30' : '#5f6b7c', opacity: edited ? 1 : 0.45,
        },
      }, resetArmed ? '再点一次恢复' : '恢复原盘')

      const optionStyle = sidebarLayout ? {
        flex: large ? '1 1 0' : '0 0 auto', width: large ? undefined : '100%',
        minWidth: 0, maxWidth: large ? '52px' : 'none',
        height: rowOption + 'px', padding: 0, boxSizing: 'border-box',
        borderRadius: large ? '9px' : '10px', fontFamily: 'inherit',
        fontSize: large ? '14px' : '16px', fontWeight: 700, lineHeight: 1,
        textAlign: 'center', cursor: 'pointer', background: '#ffffff', color: '#1b2230',
        border: '1px solid rgba(127,127,127,.28)', whiteSpace: 'nowrap', overflow: 'hidden',
      } : {
        minWidth: '28px', padding: '4px 0', borderRadius: '8px', fontFamily: 'inherit',
        fontSize: '12.5px', fontWeight: 650, lineHeight: 1.4, textAlign: 'center',
        cursor: 'pointer', background: '#ffffff', color: '#1b2230',
        border: '1px solid rgba(127,127,127,.28)',
      }
      const option = (label, key, active, disabled, onClick, title) => h('button', {
        key: 'opt:' + key,
        type: 'button',
        'data-sb-option': key,
        'aria-pressed': active === undefined ? undefined : Boolean(active),
        disabled: Boolean(disabled),
        onClick,
        title: title || undefined,
        style: Object.assign({}, optionStyle, {
          background: active ? '#0f4fa8' : '#ffffff',
          color: active ? '#ffffff' : '#1b2230',
          borderColor: active ? '#0f4fa8' : 'rgba(127,127,127,.28)',
          opacity: disabled ? 0.38 : 1,
          cursor: disabled ? 'default' : 'pointer',
        }),
      }, label)
      const clearButton = (label, key, disabled, onClick) => h('button', {
        key: 'opt:' + key,
        type: 'button',
        'data-sb-option': key,
        disabled: Boolean(disabled),
        onClick,
        style: Object.assign({}, optionStyle, sidebarLayout ? {
          minWidth: '0', maxWidth: large ? '56px' : 'none', padding: 0, fontSize: large ? '13px' : '13px', fontWeight: 650,
          color: '#5f6b7c', opacity: disabled ? 0.38 : 1, cursor: disabled ? 'default' : 'pointer',
        } : {
          minWidth: '0', padding: '4px 6px', fontSize: '11.5px', fontWeight: 600,
          color: '#5f6b7c', opacity: disabled ? 0.38 : 1, cursor: disabled ? 'default' : 'pointer',
        }),
      }, label)

      // The option buttons are ALWAYS shown (even with no selected cell or with
      // a 填数 digit in the selected cell) — no "点盘面选一格" / "该格已有数字"
      // hint states. Actions without a selection are simply no-ops; in 候选 mode
      // 清空 deletes candidates and/or the 填数 digit, and a candidate digit on a
      // filled cell converts it to that candidate.
      let options = null
      let note = ''
      if (mode === 'digit') {
        options = []
        for (let digit = 1; digit <= 9; digit += 1) {
          const active = multi ? selCells.every((c) => editor.values && editor.values[c] === digit) : value === digit
          options.push(option(String(digit), 'digit:' + String(digit), active, false,
            () => onAction({ type: 'fill', digit }), '填入 ' + String(digit)))
        }
        options.push(clearButton('清除', 'digit:clear', !selected || !anyValue, () => onAction({ type: 'clearValue' })))
      } else if (mode === 'candidate') {
        options = []
        for (let digit = 1; digit <= 9; digit += 1) {
          const active = multi
            ? selCells.every((c) => Boolean(editor.candidates && Array.isArray(editor.candidates[c]) && editor.candidates[c].indexOf(digit) >= 0))
            : cands.indexOf(digit) >= 0
          options.push(option(String(digit), 'candidate:' + String(digit), active, false,
            () => onAction({ type: 'candidate', digit }), '切换候选 ' + String(digit)))
        }
        options.push(clearButton('清空', 'candidate:clear', !selected || (!anyValue && !anyCands), () => onAction({ type: 'clearCandidates' })))
      } else if (mode === 'color') {
        if (colorOptions.length === 0) {
          note = '这张卡没有可用的颜色'
        } else {
          options = colorOptions.map((entry) => h('button', {
            key: 'opt:color:' + entry.key,
            type: 'button',
            'data-sb-option': 'color:' + entry.key,
            'aria-pressed': multi ? selCells.every((c) => colorForCell(c) === entry.key) : colorLabel === entry.key,
            'aria-label': '填充颜色 ' + entry.name,
            title: '填充颜色 ' + entry.name,
            onClick: () => onAction({ type: 'color', label: entry.key }),
            style: sidebarLayout ? {
              flex: large ? '1 1 0' : '0 0 auto', width: large ? undefined : '100%', minWidth: 0, maxWidth: large ? '40px' : 'none',
              height: rowOption + 'px', padding: 0, borderRadius: large ? '9px' : '10px', cursor: 'pointer',
              background: entry.hex,
              border: (multi ? selCells.every((c) => colorForCell(c) === entry.key) : colorLabel === entry.key) ? '2.5px solid #0f4fa8' : '1px solid rgba(127,127,127,.35)',
              boxSizing: 'border-box',
            } : {
              width: '26px', height: '26px', padding: 0, borderRadius: '8px', cursor: 'pointer',
              background: entry.hex,
              border: (multi ? selCells.every((c) => colorForCell(c) === entry.key) : colorLabel === entry.key) ? '2.5px solid #0f4fa8' : '1px solid rgba(127,127,127,.35)',
              boxSizing: 'border-box',
            },
          }))
          options.push(clearButton('无色', 'color:clear', colorLabel === '', () => onAction({ type: 'color', label: '' })))
        }
      } else if (mode === 'border') {
        options = []
        const sides = [['up', '上'], ['right', '右'], ['down', '下'], ['left', '左']]
        sides.forEach(([side, label]) => {
          const other = selected ? neighborFor(selected, side) : null
          const edgeKey = other === null ? null : edgeKeyForCells(index, cellIndexOf(other))
          let active
          let disabled
          if (multi) {
            const withEdge = selCells.filter((c) => neighborFor(c, side) !== null)
            disabled = withEdge.length === 0
            active = withEdge.length > 0 && withEdge.every((c) => {
              const o = neighborFor(c, side)
              return editor.borders.indexOf(edgeKeyForCells(cellIndexOf(c), cellIndexOf(o))) >= 0
            })
          } else {
            disabled = other === null
            active = edgeKey !== null && editor.borders.indexOf(edgeKey) >= 0
          }
          options.push(option(label, 'border:' + side, active, disabled,
            () => onAction({ type: 'border', side }),
            disabled ? '这个方向没有相邻格' : '切换与' + label + '侧相邻格的边界（当前' + (active ? '有' : '无') + '）'))
        })
        note = '选一格，再点方向切换该侧的边界'
      }

      // Options (digits / directions / colours) sit ABOVE the function tabs.
      if (sidebarLayout) {
        // Fixed-height rows: row 1 options/hint, row 2 tool tabs, row 3 selected
        // info + reset, row 4 note. The four rows have constant heights for a
        // given wide/narrow mode, so switching tools or selection never changes
        // the toolbar height — and therefore never resizes the board above it.
        const optionCols = !large && options !== null
          ? (options.length <= 4 ? 2 : (options.length > 10 ? 6 : 5))
          : 0
        const optionRow = h('div', {
          key: 'options',
          'data-sb-options': '',
          'data-sb-options-cols': options !== null ? String(optionCols) : '0',
          style: large ? {
            display: 'flex', flexWrap: 'nowrap', alignItems: 'center', overflow: 'hidden',
            height: optionAreaH + 'px', gap: '5px', minWidth: 0,
          } : {
            display: options !== null ? 'grid' : 'flex',
            gridTemplateColumns: options !== null ? 'repeat(' + String(optionCols) + ', minmax(0, 1fr))' : undefined,
            gridAutoRows: rowOption + 'px', alignContent: 'start', alignItems: 'center',
            justifyItems: 'stretch', overflow: 'hidden',
            height: optionAreaH + 'px', gap: '6px 4px', minWidth: 0,
          },
        }, options !== null
          ? options
          : h('span', {
            'data-sb-tool-hint': '',
            style: {
              display: 'flex', alignItems: 'center', width: '100%', height: optionAreaH + 'px',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              fontSize: large ? '13px' : '12.5px', lineHeight: 1.35, color: TEXT_SECONDARY,
            },
          }, note))
        const tabsRow = h('div', {
          key: 'tabs',
          'data-sb-tabs': '',
          style: {
            display: 'flex', flexWrap: 'nowrap', alignItems: 'center', overflow: 'hidden',
            height: rowTabs + 'px', marginTop: '6px', gap: '4px',
          },
        }, tabs)
        const infoRow = h('div', {
          key: 'info',
          'data-sb-toolbar-info': '',
          style: {
            display: 'flex', alignItems: 'center', overflow: 'hidden',
            height: rowInfo + 'px', marginTop: '6px', gap: '6px',
          },
        },
        h('span', {
          key: 'selected',
          'data-sb-selected': selected || '',
          'data-sb-selected-count': String(selCount),
          'data-sb-multi-selection': (multi || Boolean(props.multiMode)) ? 'true' : 'false',
          style: {
            flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis',
            whiteSpace: 'nowrap', fontSize: large ? '12.5px' : '11.5px', color: TEXT_SECONDARY,
            fontVariantNumeric: 'tabular-nums',
          },
        }, selectedText),
        reset)
        // The note row is always populated: tag feedback (record/analyze/hint)
        // takes priority, otherwise the tool note or a short shortcut hint.
        // Keeping it one fixed-height line means feedback never adds an empty
        // row to the topbar and never resizes the board.
        const fb = tagFeedback && tagFeedback.text ? tagFeedback : null
        const shortcutHint = '快捷键 Q/W/E/R 切工具' + (selected ? ' · 1–9 等同点选数字' : '')
        const noteText = fb ? '' : (options !== null ? (note || shortcutHint) : shortcutHint)
        const noteRow = h('div', {
          key: 'note',
          'data-sb-toolbar-note': '',
          style: {
            height: rowNote + 'px', marginTop: '4px', fontSize: large ? '12px' : '11px',
            lineHeight: rowNote + 'px', color: TEXT_SECONDARY, overflow: 'hidden',
            textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          },
        },
        h('span', {
          key: 'tag-feedback',
          'data-sb-tag-feedback': '',
          role: 'status',
          'aria-live': 'polite',
          style: fb ? { color: fb.ok ? '#1c7a4d' : '#b23a30', fontWeight: 600 } : { display: 'none' },
        }, fb ? fb.text : ''),
        fb ? null : noteText)
        return h('div', {
          key: 'toolbar',
          'data-sb-toolbar': '',
          'data-sb-toolbar-layout': 'sidebar',
          'data-sb-toolbar-size': large ? 'large' : 'small',
          role: 'toolbar',
          'aria-label': '盘面编辑工具',
          style: {
            marginTop: '8px', padding: '7px 8px', borderRadius: '10px',
            background: 'rgba(16,85,194,.04)', border: '1px solid rgba(16,85,194,.16)',
            fontFamily: 'inherit', color: TEXT_PRIMARY, minWidth: 0, flex: '0 0 auto',
            boxSizing: 'border-box',
          },
        }, optionRow, tabsRow, infoRow, noteRow)
      }

      const optionsRow = options !== null
        ? h('div', { key: 'options', 'data-sb-options': '', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px' } }, options)
        : h('div', { key: 'options', 'data-sb-options': '', 'data-sb-tool-hint': '', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px', fontSize: '11.5px', color: TEXT_SECONDARY } },
          h('span', null, note))
      const tabsRow = h('div', { key: 'tabs', 'data-sb-tabs': '', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px', marginTop: '6px' } },
        tabs,
        h('span', {
          key: 'selected',
          'data-sb-selected': selected || '',
          'data-sb-selected-count': String(selCount),
          'data-sb-multi-selection': (multi || Boolean(props.multiMode)) ? 'true' : 'false',
          style: { marginLeft: 'auto', fontSize: '11.5px', color: TEXT_SECONDARY, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
        }, selectedText),
        reset)

      return h('div', {
        key: 'toolbar',
        'data-sb-toolbar': '',
        role: 'toolbar',
        'aria-label': '盘面编辑工具',
        style: {
          marginTop: '8px', padding: '7px 8px', borderRadius: '10px',
          background: 'rgba(16,85,194,.04)', border: '1px solid rgba(16,85,194,.16)',
          fontFamily: 'inherit', color: TEXT_PRIMARY, minWidth: 0,
        },
      },
      optionsRow,
      tabsRow,
      note !== '' && options !== null ? h('div', { key: 'note', style: { marginTop: '5px', fontSize: '11px', color: TEXT_SECONDARY, lineHeight: 1.4 } }, note) : null)
    }

    /* ------------------------------------------------------------- drafts */

    function draftKey(model, sessionId, scope) {
      return DRAFT_PREFIX + (scope ? String(scope) + ':' : '') + String(sessionId || 'local') + ':' + model.state.stateId
    }

    function loadDraft(model, sessionId, scope) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return null
        const raw = window.localStorage.getItem(draftKey(model, sessionId, scope))
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (!parsed || parsed.base !== model.state.stateId) return null
        return normalizeEditorState(model, parsed.editor)
      } catch {
        return null
      }
    }

    function saveDraft(model, sessionId, editor, scope) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.setItem(draftKey(model, sessionId, scope), JSON.stringify({ v: 1, base: model.state.stateId, editor }))
      } catch { /* draft persistence is best-effort */ }
    }

    function clearDraft(model, sessionId, scope) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.removeItem(draftKey(model, sessionId, scope))
      } catch { /* best-effort */ }
    }

    async function saveSnapshotPayload(payload) {
      if (typeof window !== 'undefined' && typeof window.__sudokuBoardSaveSnapshot === 'function') {
        const out = await window.__sudokuBoardSaveSnapshot(payload)
        if (out && out.ok === false) throw new Error(out.error || '快照保存失败')
        return out || { ok: true }
      }
      if (typeof fetch !== 'function') throw new Error('fetch 不可用')
      const res = await fetch('/sudoku-board/snapshot', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload),
      })
      let body = null
      try { body = await res.json() } catch { /* non-JSON error body */ }
      if (!res.ok || !body || body.ok !== true) {
        throw new Error((body && body.error) || ('HTTP ' + String(res.status)))
      }
      return body
    }

    /* --------------------------------------------------------- sticky pin */

    /** Visible scrollport for the transcript: nearest scrolling ancestor, else window. */
    function scrollViewportFor(root) {
      if (typeof window === 'undefined') return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }
      const fallback = { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight }
      if (typeof document === 'undefined') return fallback
      let node = root && root.parentElement
      while (node && node !== document.body && node !== document.documentElement) {
        let cs = null
        try { cs = getComputedStyle(node) } catch { cs = null }
        if (cs && /(auto|scroll|overlay)/.test(cs.overflowY) && node.scrollHeight > node.clientHeight + 2) {
          const rect = node.getBoundingClientRect()
          return { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
        }
        node = node.parentElement
      }
      return fallback
    }

    /** Only the newest board card in the transcript may pin its board. */
    function isLatestBoardCard(root) {
      if (!root || typeof document === 'undefined') return false
      const cards = document.querySelectorAll('[data-sb-card][data-sb-pin-eligible="true"]')
      return cards.length > 0 && cards[cards.length - 1] === root
    }

    /**
     * Exact style of the mobile DSH sidebar toggle (remote-web-ui "whale"
     * button, #dshRemoteWhale): 34×34, 10px radius, module-platform fill,
     * 1px border-l2, primary label colour, 0 1px 6px rgba(0,0,0,.25) shadow,
     * active opacity .72, touch-action none. Both the expanded panel's collapse
     * button and the collapsed floating button use this identical class.
     */
    const PIN_BUTTON_CSS = [
      '.sb-pin-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;min-width:34px;padding:0;margin:0;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));border-radius:10px;background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-card-fill,#ffffff));color:var(--dsw-alias-label-primary,#1b2230);cursor:pointer;font-family:inherit;line-height:1;box-shadow:0 1px 6px rgba(0,0,0,.25);appearance:none;-webkit-appearance:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}',
      '.sb-pin-btn:active{opacity:.72}',
      '.sb-pin-btn svg{width:20px;height:20px;display:block}',
    ].join('')

    /**
     * Sudoku plugin icon in the mobile whale button's solid currentColor
     * style: a filled 20×20 rounded tile with a 3×3 grid of cutout cells
     * (evenodd), reading as a solid Sudoku board tile at phone size.
     */
    function renderSudokuPluginIcon() {
      const rr = (x, y, w, h, radius) => 'M' + (x + radius) + ' ' + y
        + 'H' + (x + w - radius) + 'Q' + (x + w) + ' ' + y + ' ' + (x + w) + ' ' + (y + radius)
        + 'V' + (y + h - radius) + 'Q' + (x + w) + ' ' + (y + h) + ' ' + (x + w - radius) + ' ' + (y + h)
        + 'H' + (x + radius) + 'Q' + x + ' ' + (y + h) + ' ' + x + ' ' + (y + h - radius)
        + 'V' + (y + radius) + 'Q' + x + ' ' + y + ' ' + (x + radius) + ' ' + y + 'Z'
      let d = rr(1, 1, 18, 18, 4.4)
      for (const y of [2.4, 7.8, 13.2]) {
        for (const x of [2.4, 7.8, 13.2]) d += rr(x, y, 4.4, 4.4, 1.1)
      }
      return h('svg', {
        width: 20, height: 20, viewBox: '0 0 20 20', fill: 'none',
        'aria-hidden': 'true', focusable: 'false', style: { display: 'block' },
      }, h('path', { d, fill: 'currentColor', fillRule: 'evenodd', clipRule: 'evenodd' }))
    }

    function clampNumber(value, low, high) {
      return Math.min(high, Math.max(low, value))
    }

    function saveFloatAnchor(anchor) {
      try {
        if (typeof window === 'undefined' || !window.localStorage || !anchor) return
        window.localStorage.setItem(FLOAT_ANCHOR_KEY, JSON.stringify({ x: Math.round(anchor.x), y: Math.round(anchor.y) }))
      } catch { /* best-effort */ }
    }

    /**
     * Expanded pinned board: the same editable Sudoku board (tap a cell to
     * select, toolbar below) rendered in the top layer portal. The top-right
     * whale-style button sits at the overlay's exact top-right corner so
     * collapsing replaces it with the floating button at the very same spot
     * (no jump); the button itself is also a drag handle (click without drag
     * collapses). Three tag buttons (记录/分析/提示) stay directly visible;
     * zoom controls scale the panel.
     */
    function renderPinnedBoard(model, opts) {
      const pin = opts.pin
      const feedback = opts.feedback || { text: '', ok: true }
      const busy = opts.busy || ''
      const zoom = clampPinZoom(opts.zoom === undefined ? 1 : opts.zoom)
      const pinSelectedCells = Array.isArray(opts.selectedCells) ? opts.selectedCells : (opts.selected ? [opts.selected] : [])
      const toolbar = opts.editing && pinSelectedCells.length > 0
        ? renderEditorToolbar({
          editor: opts.editor,
          selected: opts.selected,
          selectedCells: pinSelectedCells,
          multiMode: opts.multiMode,
          mode: opts.mode,
          edited: opts.edited,
          resetArmed: opts.resetArmed,
          colorOptions: opts.colorOptions,
          onMode: opts.onMode,
          onAction: opts.onAction,
          onReset: opts.onReset,
        })
        : null
      const actionButtons = PURPOSE_KEYS.map((purpose) => {
        const info = PURPOSES[purpose]
        const ref = tagRefFor(model.id, model.state.stateId, purpose)
        return h('button', {
          key: 'pin-action:' + purpose,
          type: 'button',
          'data-sb-pin-action': purpose,
          disabled: busy !== '',
          onClick: () => opts.onTag(purpose),
          title: info.hint + ' → ' + ref,
          'aria-label': info.hint + '，插入 ' + ref,
          style: {
            height: '22px', padding: '0 8px', borderRadius: '999px',
            border: '1px solid rgba(16,85,194,.28)', background: '#ffffff',
            color: '#0f4fa8', fontFamily: 'inherit', fontSize: '11.5px',
            fontWeight: 650, lineHeight: 1, cursor: busy !== '' ? 'default' : 'pointer',
            opacity: busy !== '' && busy !== purpose ? 0.5 : 1, whiteSpace: 'nowrap',
            touchAction: 'manipulation',
          },
        }, busy === purpose ? '…' : info.label)
      })
      const zoomButton = (label, direction, aria, onClick) => h('button', {
        key: 'pin-zoom:' + direction,
        type: 'button',
        ['data-sb-pin-zoom-' + direction]: '',
        'aria-label': aria,
        title: aria,
        onClick,
        style: {
          width: '24px', height: '24px', minWidth: '24px', padding: 0, border: '0',
          borderRadius: '7px', background: 'transparent', color: '#5f6b7c',
          fontFamily: 'inherit', fontSize: '16px', fontWeight: 600, lineHeight: 1,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
        },
      }, label)
      const tagBar = h('div', {
        key: 'actions',
        'data-sb-pin-actions': '',
        style: {
          position: 'relative', display: 'flex', alignItems: 'center', flexWrap: 'wrap',
          gap: '4px', marginTop: '6px', padding: '0 2px',
        },
      },
      h('div', {
        key: 'left',
        style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px', flex: '1 1 auto', minWidth: 0 },
      },
      opts.edited ? h('span', {
        key: 'edited',
        'data-sb-pin-edited': '',
        style: {
          display: 'inline-block', padding: '0 6px', borderRadius: '999px',
          background: 'rgba(16,85,194,.12)', color: '#0f4fa8', fontSize: '11px',
          fontWeight: 700, lineHeight: 1.7, whiteSpace: 'nowrap', flex: '0 0 auto',
        },
      }, '已改') : null,
      actionButtons),
      h('div', {
        key: 'right',
        style: { display: 'flex', alignItems: 'center', gap: '1px', flex: '0 0 auto' },
      },
      zoomButton('−', 'out', '缩小浮层', opts.onZoomOut),
      h('span', {
        'data-sb-pin-zoom': '',
        'aria-live': 'polite',
        style: {
          minWidth: '30px', textAlign: 'center', fontSize: '10.5px', lineHeight: 1,
          color: TEXT_SECONDARY, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
        },
      }, String(Math.round(zoom * 100)) + '%'),
      zoomButton('+', 'in', '放大浮层', opts.onZoomIn)),
      feedback.text ? h('span', {
        key: 'feedback',
        'data-sb-pin-feedback': '',
        role: 'status',
        'aria-live': 'polite',
        style: {
          flex: '1 0 100%', fontSize: '11.5px', lineHeight: 1.4,
          color: feedback.ok ? '#1c7a4d' : '#b23a30',
        },
      }, feedback.text) : null)
      return h('div', {
        'data-sb-pin': '',
        role: 'region',
        'aria-label': '置顶盘面',
        style: {
          position: 'fixed', top: String(pin.top) + 'px', left: String(pin.left) + 'px',
          width: String(pin.width) + 'px', zIndex: PIN_Z_INDEX, fontFamily: 'inherit',
          color: TEXT_PRIMARY, boxSizing: 'border-box',
          userSelect: 'none', WebkitUserSelect: 'none',
        },
      },
      h('div', {
        key: 'frame',
        onPointerDown: (event) => {
          let onButton = false
          try { onButton = Boolean(event.target && typeof event.target.closest === 'function' && event.target.closest('button')) } catch { onButton = false }
          if (!onButton && opts.onDragStart) opts.onDragStart(event)
        },
        style: {
          position: 'relative', background: CARD_BG, border: '1px solid rgba(16,85,194,.38)',
          borderRadius: '13px', boxShadow: '0 12px 30px rgba(15,23,42,.24), 0 2px 6px rgba(15,23,42,.10)',
          padding: '4px', boxSizing: 'border-box', touchAction: 'none',
        },
      },
      h('div', {
        key: 'board',
        'data-sb-pin-board': '',
        role: 'group',
        'aria-label': '置顶盘面板（点格编辑；按住拖动浮层）',
        title: '点格子编辑；按住拖动可移动浮层；右上角图标收起（也可拖动）',
        style: {
          background: '#ffffff', borderRadius: '9px', border: '1px solid rgba(22,34,54,.10)',
          padding: '2px', overflow: 'hidden', touchAction: 'none', userSelect: 'none',
        },
      }, renderBoardSvg(model, {
        selectedCells: opts.editing ? pinSelectedCells : [],
        onSelectCell: opts.onSelectCell,
        onCellPointerDown: opts.onCellPointerDown,
      })),
      toolbar,
      tagBar),
      // Exact top-right corner of the overlay: identical position to the
      // collapsed floating button (anchor = top-right), so collapse/expand
      // never moves the button. Also a drag handle for the expanded panel.
      h('button', {
        key: 'collapse', type: 'button', className: 'sb-pin-btn', 'data-sb-pin-toggle': '', 'data-sb-pin-collapse': '',
        'aria-label': '收起盘面', title: '收起盘面（缩成同一位置的悬浮按钮；按住可拖动浮层）',
        onPointerDown: (event) => { if (opts.onDragStart) opts.onDragStart(event) },
        onClick: opts.onCollapse,
        style: { position: 'absolute', top: 0, right: 0, zIndex: 3 },
      }, renderSudokuPluginIcon()))
    }

    /** Collapsed pin: one small DSH-style floating icon button at the pinned board's top-right; click to expand. */
    function renderPinnedMini(model, opts) {
      const pin = opts.pin
      const size = PIN_MINI_SIZE
      return h('div', {
        'data-sb-pin-mini': '',
        role: 'region',
        'aria-label': '置顶盘面（已收起）',
        style: {
          position: 'fixed', top: String(pin.miniTop) + 'px', left: String(pin.miniLeft) + 'px',
          width: size + 'px', height: size + 'px', zIndex: PIN_Z_INDEX, fontFamily: 'inherit',
          color: TEXT_PRIMARY, boxSizing: 'border-box', userSelect: 'none', WebkitUserSelect: 'none',
        },
      }, h('button', {
        type: 'button', className: 'sb-pin-btn', 'data-sb-pin-toggle': '', 'data-sb-pin-expand': '',
        'aria-label': '展开盘面', title: '展开盘面（' + model.id + ' · 置顶盘面；按住拖动可移动）',
        onClick: opts.onExpand, onPointerDown: opts.onDragStart,
      }, renderSudokuPluginIcon()))
    }

    /* ------------------------------------------------------------ card */

    function BoardFence(props) {
      const streaming = Boolean(props && props.streaming)
      if (streaming) return props.children === undefined ? null : props.children

      const codeText = props && typeof props.code === 'string'
        ? props.code
        : (props && props.code !== undefined && props.code !== null ? String(props.code) : '')
      let model
      try {
        model = parseSpec(codeText)
      } catch (error) {
        const message = error && error.message ? error.message : String(error)
        return h('figure', {
          style: {
            margin: '0 auto', padding: '12px 14px', maxWidth: '600px', width: '100%',
            boxSizing: 'border-box', background: CARD_BG, border: '1px solid ' + CARD_BORDER,
            borderRadius: '14px', color: TEXT_PRIMARY, fontFamily: 'inherit', textAlign: 'left',
          },
        },
        h('div', { role: 'alert' },
          h('div', { style: { fontSize: '13px', fontWeight: 700, marginBottom: '4px' } }, 'sudoku-board 数据格式有误 / invalid card data'),
          h('div', { style: { fontSize: '12.5px', color: TEXT_SECONDARY, lineHeight: 1.55 } }, message)),
        h('pre', {
          style: {
            margin: '8px 0 0', padding: '8px 10px', background: 'rgba(127,127,127,.10)',
            borderRadius: '8px', fontSize: '11.5px', lineHeight: 1.5, overflowX: 'auto',
            overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '160px',
            color: TEXT_SECONDARY,
          },
        }, codeText))
      }

      return h(BoardCard, {
        key: model.state.stateId,
        model,
        code: codeText,
        insertBoardTag: props && props.insertBoardTag,
        inputActions: props && props.inputActions,
        sessionId: props && props.sessionId,
      })
    }

    function BoardCard(props) {
      const base = props.model
      const sessionId = props && props.sessionId
      const draftScope = props && props.draftScope ? String(props.draftScope) : ''
      const pinEnabled = !(props && props.pinEnabled === false)
      const liveSync = Boolean(props && props.liveSync === true)
      const sidebarMode = Boolean(props && props.sidebarMode === true)
      const alwaysShowToolbar = sidebarMode || Boolean(props && props.alwaysShowToolbar === true)
      const rootRef = React.useRef(null)
      const boardRef = React.useRef(null)
      const feedbackTimer = React.useRef(null)
      const resetTimer = React.useRef(null)
      const pinnedRef = React.useRef(null)
      const minimizedRef = React.useRef(false)
      const anchorRef = React.useRef(null)
      const anchorInitRef = React.useRef(false)
      const dragRef = React.useRef(null)
      const suppressClickRef = React.useRef(0)
      const endDragRef = React.useRef(null)
      const selectedCellsRef = React.useRef([])
      const selectAnchorRef = React.useRef(null)
      const multiModeRef = React.useRef(false)
      const longPressRef = React.useRef(null)
      const suppressCellClickRef = React.useRef(false)
      if (!anchorInitRef.current && typeof window !== 'undefined') {
        anchorInitRef.current = true
        try {
          const raw = window.localStorage && window.localStorage.getItem(FLOAT_ANCHOR_KEY)
          if (raw) {
            const saved = JSON.parse(raw)
            if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) anchorRef.current = { x: saved.x, y: saved.y }
          }
        } catch { /* ignore malformed anchors */ }
      }
      const initial = React.useMemo(() => createEditorState(base), [base])
      const [editor, setEditor] = React.useState(() => loadDraft(base, sessionId, draftScope) || initial)
      const [mode, setMode] = React.useState(DEFAULT_TOOL)
      // Multi-select: `selectedCells` is the ordered set of selected cells;
      // `selected` is the primary (last clicked) cell. Long press (mouse/touch)
      // enters multi-select; plain taps then toggle membership. Ctrl/Cmd+click
      // toggles; Shift+click selects the rectangle from the anchor.
      const [selectedCells, setSelectedCells] = React.useState([])
      const [multiMode, setMultiMode] = React.useState(false)
      const selected = selectedCells.length ? selectedCells[selectedCells.length - 1] : null
      selectedCellsRef.current = selectedCells
      const [focused, setFocused] = React.useState(false)
      const [hovered, setHovered] = React.useState(false)
      const [feedback, setFeedback] = React.useState({ text: '', ok: true })
      const [pinFeedback, setPinFeedback] = React.useState({ text: '', ok: true })
      const pinFeedbackTimer = React.useRef(null)
      const [busy, setBusy] = React.useState('')
      const [resetArmed, setResetArmed] = React.useState(false)
      const [pin, setPin] = React.useState(null)
      const [minimized, setMinimized] = React.useState(false)
      const [pinEditing, setPinEditing] = React.useState(false)
      const [pinZoom, setPinZoomState] = React.useState(() => (typeof window === 'undefined' ? 1 : loadPinZoom()))
      const zoomRef = React.useRef(pinZoom)
      const pinchRef = React.useRef(false)
      const displayModel = React.useMemo(() => editorToModel(base, editor), [base, editor])
      const edited = displayModel.state.stateId !== base.state.stateId
      // Chat cards reveal the toolbar on focus/hover; the right-sidebar editor
      // is a dedicated editing pane, so its toolbar is always present.
      const showToolbar = alwaysShowToolbar || ((focused || hovered) && !pin)

      const clearSelection = () => {
        selectedCellsRef.current = []
        selectAnchorRef.current = null
        multiModeRef.current = false
        setSelectedCells([])
        setMultiMode(false)
      }
      const setSelectionState = (cells, opts) => {
        const next = Array.from(new Set((cells || []).filter((c) => typeof c === 'string' && cellIndexOf(c) >= 0)))
        selectedCellsRef.current = next
        if (opts && Object.prototype.hasOwnProperty.call(opts, 'anchor')) selectAnchorRef.current = opts.anchor || null
        const multi = opts && opts.multi !== undefined ? Boolean(opts.multi) : multiModeRef.current
        multiModeRef.current = multi
        setSelectedCells(next)
        setMultiMode(multi)
        return next
      }

      const applyPinZoom = React.useCallback((next) => {
        const value = clampPinZoom(next)
        zoomRef.current = value
        setPinZoomState(value)
        try { if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(PIN_ZOOM_KEY, String(value)) } catch { /* ignore */ }
      }, [])
      const zoomStep = (factor) => applyPinZoom((zoomRef.current || 1) * factor)

      React.useEffect(() => {
        if (edited) saveDraft(base, sessionId, editor, draftScope)
        else clearDraft(base, sessionId, draftScope)
      }, [base, sessionId, editor, edited, draftScope])

      // Right-sidebar live state: debounce edits and heartbeat the current
      // marks to the Host so `sudoku_board({"action":"sidebar"})` can read
      // them without a tag. Chat-card instances leave liveSync false.
      React.useEffect(() => {
        if (!liveSync || typeof window === 'undefined' || typeof fetch !== 'function') return undefined
        let cancelled = false
        let timer = null
        const push = () => {
          if (cancelled) return
          let state
          try { state = makeSnapshot(base, editor, displayModel, 'live') } catch { return }
          const payload = { sessionId: sessionId || 'sidebar', at: Date.now(), state }
          fetch('/sudoku-board/sidebar', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            credentials: 'same-origin', body: JSON.stringify(payload),
          }).catch(() => { /* sidebar sync is best-effort; tags still save snapshots */ })
        }
        timer = setTimeout(push, 180)
        const interval = setInterval(push, 4000)
        return () => { cancelled = true; clearTimeout(timer); clearInterval(interval) }
      }, [liveSync, base, editor, displayModel, sessionId])

      React.useEffect(() => () => {
        if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
        if (pinFeedbackTimer.current) clearTimeout(pinFeedbackTimer.current)
        if (resetTimer.current) clearTimeout(resetTimer.current)
        if (longPressRef.current && longPressRef.current.timer) clearTimeout(longPressRef.current.timer)
        if (endDragRef.current) endDragRef.current()
      }, [])

      React.useEffect(() => {
        if (typeof document === 'undefined') return undefined
        const onDocPointer = (event) => {
          const root = rootRef.current
          if (!root) return
          let inside = false
          try { inside = root.contains(event.target) } catch { inside = false }
          if (inside) return
          // The pinned board lives in a body portal; its own clicks must not
          // deselect the cell or close the editing toolbar.
          const target = event.target
          let inPin = false
          try {
            inPin = Boolean(target && typeof target.closest === 'function' && target.closest('[data-sb-pin]'))
          } catch { inPin = false }
          if (inPin) return
          setFocused(false)
          setHovered(false)
          clearSelection()
          setPinEditing(false)
          setResetArmed(false)
          try { if (root.contains(document.activeElement)) root.blur() } catch { /* ignore */ }
        }
        document.addEventListener('pointerdown', onDocPointer, true)
        return () => document.removeEventListener('pointerdown', onDocPointer, true)
      }, [])

      const updatePin = React.useCallback(() => {
        const clearPin = () => {
          if (pinnedRef.current) { pinnedRef.current = null; setPin(null) }
          if (minimizedRef.current) { minimizedRef.current = false; setMinimized(false) }
          setPinEditing(false)
          if (pinFeedbackTimer.current) clearTimeout(pinFeedbackTimer.current)
          setPinFeedback((prev) => (prev && prev.text ? { text: '', ok: true } : prev))
        }
        if (!pinEnabled || isSidebarActive()) { clearPin(); return }
        if (typeof window === 'undefined' || typeof document === 'undefined') return
        const root = rootRef.current
        const boardEl = boardRef.current
        if (!root || !boardEl) { clearPin(); return }
        let br
        try { br = boardEl.getBoundingClientRect() } catch { return }
        const vp = scrollViewportFor(root)
        const trigger = vp.top + PIN_TRIGGER
        if (!isLatestBoardCard(root) || br.top > trigger) {
          clearPin()
          return
        }
        const visibleHeight = Math.max(240, Math.min(window.innerHeight, vp.height || window.innerHeight))
        const maxByHeight = Math.max(200, Math.min(PIN_MAX_WIDTH, visibleHeight * PIN_HEIGHT_FRACTION - PIN_HEADER_ALLOWANCE))
        const maxByWidth = Math.max(200, Math.min(PIN_MAX_WIDTH, (vp.width || window.innerWidth) - 16))
        const vw = window.innerWidth || 0
        const vh = window.innerHeight || 0
        // Desktop gets a much larger default board (the old compact 200–420px
        // mobile fit looked small on a computer); mobile keeps the compact bound
        // so the hint text below stays readable. Zoom then scales the base width.
        const desktop = vw >= 1024
        let baseWidth
        if (desktop) {
          const desktopMax = Math.max(320, Math.min(PIN_DESKTOP_MAX_WIDTH, vw - 32))
          const fitWithToolbar = Math.max(320, Math.floor((Math.max(420, vh - 180)) / 0.9865))
          const desired = Math.max(br.width, PIN_DESKTOP_MIN_WIDTH)
          baseWidth = Math.round(Math.max(300, Math.min(desired, desktopMax, fitWithToolbar)))
        } else {
          baseWidth = Math.round(Math.max(200, Math.min(br.width, maxByWidth, maxByHeight)))
        }
        const zoom = clampPinZoom(zoomRef.current)
        const maxZoomWidth = Math.max(160, Math.min(Math.max(160, vw - 8), Math.floor((Math.max(160, vh - 12)) / 0.9865) - 8))
        const width = Math.round(clampNumber(baseWidth * zoom, Math.min(160, baseWidth), Math.max(160, maxZoomWidth)))
        const center = br.left + br.width / 2
        const defaultLeft = Math.round(Math.max(vp.left + 8, Math.min(center - width / 2, vp.right - 8 - width)))
        const defaultTop = Math.round(Math.max(0, vp.top) + PIN_GAP)
        let left = defaultLeft
        let top = defaultTop
        let anchorX = defaultLeft + width
        let anchorY = defaultTop
        // A dragged position (persisted in localStorage) wins over the scroll-pinned spot
        // and is clamped into the whole viewport; the mini button and board share its top-right anchor.
        const anchor = anchorRef.current
        if (anchor) {
          anchorX = anchor.x
          anchorY = anchor.y
          let measured = 0
          try {
            const pinDom = document.querySelector('[data-sb-pin]')
            if (pinDom) measured = pinDom.getBoundingClientRect().height
          } catch { measured = 0 }
          const estHeight = measured > 0
            ? Math.min(Math.max(80, vh - 8), measured)
            : Math.min(Math.max(80, vh - 8), Math.round(width * (730 / 740) + 16) + 44)
          left = Math.round(clampNumber(anchorX - width, 4, Math.max(4, vw - width - 4)))
          top = Math.round(clampNumber(anchorY, 4, Math.max(4, vh - estHeight - 4)))
          if (!minimizedRef.current) {
            const nextX = left + width
            const nextY = top
            if (nextX !== anchorX || nextY !== anchorY) anchorRef.current = { x: nextX, y: nextY }
            anchorX = nextX
            anchorY = nextY
          }
        }
        const miniLeft = Math.round(clampNumber(anchorX - PIN_MINI_SIZE, 4, Math.max(4, vw - PIN_MINI_SIZE - 4)))
        const miniTop = Math.round(clampNumber(anchorY, 4, Math.max(4, vh - PIN_MINI_SIZE - 4)))
        const next = { top, left, width, miniTop, miniLeft, anchorX, anchorY }
        const prev = pinnedRef.current
        if (!prev || prev.top !== next.top || prev.left !== next.left || prev.width !== next.width
          || prev.miniTop !== next.miniTop || prev.miniLeft !== next.miniLeft
          || prev.anchorX !== next.anchorX || prev.anchorY !== next.anchorY) {
          pinnedRef.current = next
          setPin(next)
        }
      }, [pinEnabled])

      React.useEffect(() => {
        if (!pinEnabled || typeof window === 'undefined') return undefined
        let raf = 0
        const schedule = () => {
          if (raf) return
          raf = requestAnimationFrame(() => { raf = 0; updatePin() })
        }
        const notify = () => {
          try { window.dispatchEvent(new Event('sudoku-board:cards-changed')) } catch { /* ignore */ }
        }
        const onChange = () => schedule()
        const timer = setTimeout(notify, 0)
        window.addEventListener('scroll', onChange, true)
        window.addEventListener('resize', onChange)
        window.addEventListener('orientationchange', onChange)
        window.addEventListener('sudoku-board:cards-changed', onChange)
        window.addEventListener('sudoku-board:sidebar-open-changed', onChange)
        schedule()
        return () => {
          if (raf) cancelAnimationFrame(raf)
          clearTimeout(timer)
          window.removeEventListener('scroll', onChange, true)
          window.removeEventListener('resize', onChange)
          window.removeEventListener('orientationchange', onChange)
          window.removeEventListener('sudoku-board:cards-changed', onChange)
          window.removeEventListener('sudoku-board:sidebar-open-changed', onChange)
          setTimeout(notify, 0)
        }
      }, [updatePin, pinEnabled])

      React.useEffect(() => {
        if (!pinEnabled) return undefined
        const raf = requestAnimationFrame(() => updatePin())
        return () => cancelAnimationFrame(raf)
      }, [updatePin, pinEnabled, editor, mode, resetArmed, selectedCells, pin, minimized, pinEditing, pinZoom])

      // Desktop zoom: wheel / trackpad pinch over the expanded panel scales it
      // (the top-right button stays put; the board grows left/down).
      React.useEffect(() => {
        if (!pinEnabled || typeof window === 'undefined') return undefined
        const onWheel = (event) => {
          if (!pinnedRef.current || minimizedRef.current) return
          let inside = false
          try { inside = Boolean(event.target && typeof event.target.closest === 'function' && event.target.closest('[data-sb-pin]')) } catch { inside = false }
          if (!inside) return
          const delta = Number(event.deltaY) || 0
          if (delta === 0) return
          if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          applyPinZoom((zoomRef.current || 1) * (delta < 0 ? 1.12 : 1 / 1.12))
        }
        window.addEventListener('wheel', onWheel, { passive: false, capture: true })
        return () => window.removeEventListener('wheel', onWheel, { capture: true })
      }, [pinEnabled, applyPinZoom])

      // Touch pinch zoom on the expanded panel (two pointers inside it); the
      // single-pointer drag is cancelled while pinching and the click after a
      // pinch is suppressed so it cannot select a cell or collapse the panel.
      React.useEffect(() => {
        if (!pinEnabled || typeof window === 'undefined') return undefined
        const pointers = new Map()
        let pinch = null
        const onDown = (event) => {
          if (event.pointerType === 'mouse') return
          if (!pinnedRef.current || minimizedRef.current) return
          let inside = false
          try { inside = Boolean(event.target && typeof event.target.closest === 'function' && event.target.closest('[data-sb-pin]')) } catch { inside = false }
          if (!inside) return
          pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
          if (pointers.size === 2) {
            if (endDragRef.current) endDragRef.current()
            const pts = Array.from(pointers.values())
            pinch = {
              startDist: Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
              startZoom: zoomRef.current || 1,
            }
            pinchRef.current = true
            if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          }
        }
        const onMove = (event) => {
          if (!pinch || !pointers.has(event.pointerId)) return
          pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
          const pts = Array.from(pointers.values())
          if (pts.length < 2) return
          const dist = Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y))
          if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          applyPinZoom(pinch.startZoom * (dist / pinch.startDist))
        }
        const onEnd = (event) => {
          if (!pointers.has(event.pointerId)) return
          pointers.delete(event.pointerId)
          if (pinch && pointers.size < 2) {
            pinch = null
            pinchRef.current = false
            suppressClickRef.current = Date.now()
          }
          if (pointers.size === 0) pinchRef.current = false
        }
        window.addEventListener('pointerdown', onDown, true)
        window.addEventListener('pointermove', onMove, true)
        window.addEventListener('pointerup', onEnd, true)
        window.addEventListener('pointercancel', onEnd, true)
        return () => {
          window.removeEventListener('pointerdown', onDown, true)
          window.removeEventListener('pointermove', onMove, true)
          window.removeEventListener('pointerup', onEnd, true)
          window.removeEventListener('pointercancel', onEnd, true)
          pinchRef.current = false
        }
      }, [pinEnabled, applyPinZoom])

      const showFeedback = (text, ok) => {
        setFeedback({ text, ok })
        if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
        feedbackTimer.current = setTimeout(() => setFeedback({ text: '', ok: true }), 3000)
      }

      const showPinFeedback = (text, ok) => {
        setPinFeedback({ text, ok })
        if (pinFeedbackTimer.current) clearTimeout(pinFeedbackTimer.current)
        pinFeedbackTimer.current = setTimeout(() => setPinFeedback({ text: '', ok: true }), 3000)
      }

      const clearPinFeedback = () => {
        if (pinFeedbackTimer.current) clearTimeout(pinFeedbackTimer.current)
        setPinFeedback((prev) => (prev && prev.text ? { text: '', ok: true } : prev))
      }

      const focusRoot = () => {
        const root = rootRef.current
        if (!root) return
        try { root.focus({ preventScroll: true }) } catch { try { root.focus() } catch { /* ignore */ } }
      }

      const onRootPointerDown = (event) => {
        setFocused(true)
        const target = event.target
        let onButton = false
        try { onButton = Boolean(target && typeof target.closest === 'function' && target.closest('button')) } catch { onButton = false }
        if (!onButton) focusRoot()
      }

      const onRootFocus = () => { setFocused(true) }

      const onRootBlur = (event) => {
        const next = event.relatedTarget
        let inside = false
        try { inside = Boolean(next && event.currentTarget.contains(next)) } catch { inside = false }
        if (inside) return
        setFocused(false)
        clearSelection()
        setResetArmed(false)
      }

      // Unified cell selection (card, sidebar and pinned overlay): plain click
      // = single select; Ctrl/Cmd+click toggles; Shift+click selects the
      // rectangle from the anchor; while multi-select is active (long press,
      // Ctrl/Cmd or Shift) plain clicks/taps toggle membership. Escape/outside
      // click clears everything.
      const selectCell = (cell, event) => {
        // A click trailing a long press is suppressed once; subsequent taps work
        // immediately (the next pointerdown also clears a stale flag).
        if (suppressCellClickRef.current) { suppressCellClickRef.current = false; return }
        if (pin && Date.now() - suppressClickRef.current < 320) return
        if (cellIndexOf(cell) < 0) return
        const native = event && typeof event === 'object' ? event : {}
        const shift = Boolean(native.shiftKey)
        const toggle = Boolean(native.ctrlKey || native.metaKey)
        const cur = selectedCellsRef.current.slice()
        const wasMulti = multiModeRef.current
        let next
        let anchor = selectAnchorRef.current || cell
        let multi = wasMulti
        if (shift) {
          anchor = selectAnchorRef.current || cell
          const rect = rangeCells(anchor, cell)
          next = rect.filter((c) => c !== cell).concat([cell])
          multi = next.length > 1 || wasMulti
        } else if (toggle || wasMulti) {
          if (cur.indexOf(cell) >= 0) {
            next = cur.filter((c) => c !== cell)
            if (next.length === 0) {
              clearSelection()
              if (pin) setPinEditing(false)
              setResetArmed(false)
              return
            }
            anchor = next[next.length - 1]
          } else {
            next = cur.concat([cell])
            anchor = cell
          }
          multi = wasMulti || next.length > 1
        } else {
          next = [cell]
          anchor = cell
          multi = false
        }
        setSelectionState(next, { anchor, multi })
        setFocused(true)
        setResetArmed(false)
        focusRoot()
        if (pin) { setPinEditing(true); clearPinFeedback() }
      }

      // Long press (mouse hold or touch long-press, 500ms, ≤6px movement) enters
      // multi-select and adds this cell; the following click is suppressed.
      const handleCellPointerDown = (cell, event) => {
        if (!event) return
        if (typeof event.button === 'number' && event.button !== 0) return
        // A new press is a new gesture: any stale suppression from a previous
        // long press must not eat this cell's click.
        suppressCellClickRef.current = false
        if (longPressRef.current && longPressRef.current.timer) clearTimeout(longPressRef.current.timer)
        const pid = event.pointerId
        const startX = Number(event.clientX) || 0
        const startY = Number(event.clientY) || 0
        const press = { cell, timer: null, done: false }
        const finish = () => {
          if (press.timer) { clearTimeout(press.timer); press.timer = null }
          window.removeEventListener('pointermove', onMove, true)
          window.removeEventListener('pointerup', onUp, true)
          window.removeEventListener('pointercancel', onCancel, true)
          if (longPressRef.current === press) longPressRef.current = null
          press.done = true
        }
        const onMove = (ev) => {
          if (pid !== undefined && ev.pointerId !== undefined && ev.pointerId !== pid) return
          if (Math.hypot((Number(ev.clientX) || 0) - startX, (Number(ev.clientY) || 0) - startY) > 6) finish()
        }
        const onUp = (ev) => {
          if (pid !== undefined && ev.pointerId !== undefined && ev.pointerId !== pid) return
          finish()
        }
        const onCancel = (ev) => {
          if (pid !== undefined && ev.pointerId !== undefined && ev.pointerId !== pid) return
          finish()
        }
        press.timer = setTimeout(() => {
          press.timer = null
          if (press.done) return
          // Suppress only the click that trails this hold; the next pointerdown
          // resets the flag so a quick follow-up tap is never eaten.
          suppressCellClickRef.current = true
          const cur = selectedCellsRef.current.slice()
          let next
          if (cur.length === 0) next = [cell]
          else if (cur.indexOf(cell) >= 0) next = cur
          else next = cur.concat([cell])
          setSelectionState(next, { anchor: cell, multi: true })
          setFocused(true)
          setResetArmed(false)
          focusRoot()
          if (pin) { setPinEditing(true); clearPinFeedback() }
          press.done = true
        }, 500)
        longPressRef.current = press
        window.addEventListener('pointermove', onMove, true)
        window.addEventListener('pointerup', onUp, true)
        window.addEventListener('pointercancel', onCancel, true)
      }

      const changeMode = (next) => {
        if (next !== 'digit' && next !== 'candidate' && next !== 'color' && next !== 'border') return
        setMode(next)
        setResetArmed(false)
      }

      const runAction = (action) => {
        const cells = selectedCellsRef.current.slice()
        if (!cells.length) return
        setEditor((prev) => {
          let next = prev
          for (const c of cells) next = applyEditorAction(next, Object.assign({}, action, { cell: c }))
          return next
        })
        setResetArmed(false)
      }

      // Desktop keyboard parity: Q/W/E/R switch 填数/候选/颜色/边界 exactly like
      // clicking the tabs (whenever the toolbar is active; sidebar toolbar is
      // always active, so it works before picking a cell). With a cell selected,
      // pressing 1–9 does exactly what clicking that digit option does in the
      // current tool (fill in 填数; toggle candidate in 候选). In color/border
      // modes there are no digit options, so digits are left alone. Backspace/
      // Delete/0 mirrors the enabled clear button (清除/清空). Typing inside an
      // input/textarea/contenteditable or with modifier keys is never hijacked.
      React.useEffect(() => {
        if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
        const onKeyDown = (event) => {
          if (!event || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.isComposing) return
          const target = event.target
          if (target && target.nodeType === 1) {
            const tag = String(target.tagName || '').toUpperCase()
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
            let editable = Boolean(target.isContentEditable)
            if (!editable) {
              try { editable = Boolean(target.closest && target.closest('[contenteditable="true"], [contenteditable=""]')) } catch { editable = false }
            }
            if (editable) return
          }
          const key = String(event.key || '')
          // Escape clears a single/multi selection wherever the toolbar is open.
          if (key === 'Escape' && selectedCellsRef.current.length > 0) {
            clearSelection()
            if (pin) setPinEditing(false)
            setResetArmed(false)
            if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
            return
          }
          const active = pin ? Boolean(pinEditing) : Boolean(showToolbar)
          if (!active) return
          // Q/W/E/R switch the four tool tabs exactly like clicking them (works
          // even before a cell is picked on the always-on sidebar toolbar).
          const modeKey = TOOL_KEY_MAP[key.toLowerCase()]
          if (modeKey) {
            changeMode(modeKey)
            if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
            try { event.stopPropagation() } catch { /* ignore */ }
            return
          }
          if (!selected) return
          const digit = /^[1-9]$/.test(key) ? Number(key) : 0
          const clearKey = key === 'Backspace' || key === 'Delete' || key === '0'
          // Multi-select: digit/clear actions apply to every selected cell; the
          // clear key is considered active if ANY selected cell can be cleared.
          const cells = selectedCellsRef.current.slice()
          const anyValue = cells.some((c) => editor.values && editor.values[c] !== undefined)
          const anyCands = cells.some((c) => editor.candidates && Array.isArray(editor.candidates[c]) && editor.candidates[c].length > 0)
          let handled = false
          if (mode === 'digit') {
            if (digit) { runAction({ type: 'fill', digit }); handled = true }
            else if (clearKey && anyValue) { runAction({ type: 'clearValue' }); handled = true }
          } else if (mode === 'candidate') {
            // Candidate mode also edits cells holding a 填数 digit: a digit key
            // converts each fill to that candidate, clear removes fill/candidates.
            if (digit) { runAction({ type: 'candidate', digit }); handled = true }
            else if (clearKey && (anyValue || anyCands)) { runAction({ type: 'clearCandidates' }); handled = true }
          }
          if (handled) {
            event.preventDefault()
            try { event.stopPropagation() } catch { /* ignore */ }
          }
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [selected, selectedCells, mode, pin, pinEditing, showToolbar, editor, runAction, changeMode])

      const handleReset = () => {
        if (!edited && !resetArmed) return
        if (resetArmed) {
          if (resetTimer.current) clearTimeout(resetTimer.current)
          setResetArmed(false)
          setEditor(initial)
          clearSelection()
          setPinEditing(false)
          clearDraft(base, sessionId, draftScope)
          showFeedback('已恢复卡片原始盘面', true)
          return
        }
        setResetArmed(true)
        if (resetTimer.current) clearTimeout(resetTimer.current)
        resetTimer.current = setTimeout(() => setResetArmed(false), 2500)
      }

      const handleTag = async (purpose, source) => {
        if (busy) return
        const fromPin = source === 'pin'
        const notify = (text, ok) => {
          if (fromPin) showPinFeedback(text, ok)
          else showFeedback(text, ok)
        }
        setBusy(purpose)
        try {
          const snapshot = makeSnapshot(base, editor, displayModel, purpose)
          await saveSnapshotPayload({ purpose, stateId: snapshot.stateId, snapshot })
          const info = PURPOSES[purpose]
          const ref = snapshot.ref
          const label = base.id + '#' + snapshot.stateId + ' · ' + info.label
          const payload = {
            ref,
            label,
            puzzle: base.id,
            stateId: snapshot.stateId,
            purpose,
            summary: snapshot.summary,
            tag: snapshot.tag,
          }
          let result = null
          try {
            if (typeof props.insertBoardTag === 'function') result = props.insertBoardTag(payload)
          } catch (error) {
            result = { ok: false, error: error && error.message ? error.message : String(error) }
          }
          let ok = Boolean(result && result.ok === true)
          let fallback = false
          if (!ok) {
            try {
              const inputActions = props.inputActions
              if (inputActions
                && typeof inputActions.captureInsertion === 'function'
                && typeof inputActions.insertText === 'function') {
                const span = inputActions.captureInsertion()
                if (span !== undefined && span !== null) {
                  fallback = inputActions.insertText(ref + ' ', span) === true
                  ok = fallback
                }
              }
            } catch {
              fallback = false
              ok = false
            }
          }
          if (ok) {
            notify(fallback ? '已插入纯文本 tag ✓' : '已插入「' + info.label + '」tag ✓', true)
          } else {
            notify('插入失败：' + (result && result.error ? String(result.error) : '输入框未就绪') + '（快照已保存）', false)
          }
        } catch (error) {
          notify('快照保存失败：' + (error && error.message ? error.message : String(error)) + '（tag 未插入）', false)
        } finally {
          setBusy('')
        }
      }

      const handleCollapse = () => {
        if (Date.now() - suppressClickRef.current < 320) return
        minimizedRef.current = true
        setMinimized(true)
        setFocused(false)
        clearSelection()
        setPinEditing(false)
        setResetArmed(false)
        clearPinFeedback()
      }

      const handleExpand = () => {
        if (Date.now() - suppressClickRef.current < 320) return
        minimizedRef.current = false
        setMinimized(false)
        setPinEditing(false)
        clearPinFeedback()
      }

      // Free dragging for the floating Sudoku layer: the mini button moves to any
      // viewport point (mouse/touch, incl. over the topbar); the expanded board is
      // dragged by its board surface/frame (not its buttons). Positions share one
      // top-right anchor and are persisted; a click without drag still expands /
      // selects a cell; edits happen in place in the overlay.
      const beginDrag = (event, kind) => {
        if (!event || dragRef.current || pinchRef.current) return
        if (typeof event.button === 'number' && event.button !== 0) return
        const current = pinnedRef.current
        if (!current) return
        const startAnchor = kind === 'mini'
          ? { x: current.miniLeft + PIN_MINI_SIZE, y: current.miniTop }
          : { x: current.anchorX, y: current.anchorY }
        const drag = {
          kind, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
          startAnchor, moved: false,
        }
        dragRef.current = drag
        const onMove = (ev) => {
          if (!ev || (drag.pointerId !== undefined && ev.pointerId !== drag.pointerId)) return
          const dx = ev.clientX - drag.startX
          const dy = ev.clientY - drag.startY
          if (!drag.moved) {
            // Same 3px drag threshold as the mobile DSH whale button.
            if (Math.abs(dx) <= 3 && Math.abs(dy) <= 3) return
            drag.moved = true
          }
          const vw = window.innerWidth
          const vh = window.innerHeight
          let minX = PIN_MINI_SIZE + 4
          let maxX = Math.max(minX, vw - 4)
          let minY = 4
          let maxY = Math.max(minY, vh - PIN_MINI_SIZE - 4)
          let estHeight = PIN_MINI_SIZE
          if (kind === 'panel') {
            const w = Number((pinnedRef.current && pinnedRef.current.width) || 200)
            let measured = 0
            try {
              const pinDom = document.querySelector('[data-sb-pin]')
              if (pinDom) measured = pinDom.getBoundingClientRect().height
            } catch { measured = 0 }
            estHeight = measured > 0
              ? Math.min(Math.max(80, vh - 8), measured)
              : Math.min(Math.max(80, vh - 8), Math.round(w * (730 / 740) + 16) + 44)
            minX = w + 4
            maxX = Math.max(minX, vw - 4)
            maxY = Math.max(4, vh - estHeight - 4)
          }
          const ax = clampNumber(drag.startAnchor.x + dx, minX, maxX)
          const ay = clampNumber(drag.startAnchor.y + dy, minY, maxY)
          anchorRef.current = { x: ax, y: ay }
          updatePin()
          if (ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
        }
        const onUp = (ev) => {
          if (ev && drag.pointerId !== undefined && ev.pointerId !== undefined && ev.pointerId !== drag.pointerId) return
          const moved = drag.moved
          cleanup()
          if (moved) suppressClickRef.current = Date.now()
          if (anchorRef.current) saveFloatAnchor(anchorRef.current)
        }
        const onCancel = (ev) => {
          if (ev && drag.pointerId !== undefined && ev.pointerId !== undefined && ev.pointerId !== drag.pointerId) return
          // Like the whale button: a cancelled pointer is not a drag end and
          // must not suppress the next real tap.
          cleanup()
        }
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove, true)
          window.removeEventListener('pointerup', onUp, true)
          window.removeEventListener('pointercancel', onCancel, true)
          dragRef.current = null
          endDragRef.current = null
        }
        endDragRef.current = cleanup
        window.addEventListener('pointermove', onMove, true)
        window.addEventListener('pointerup', onUp, true)
        window.addEventListener('pointercancel', onCancel, true)
      }

      const hasHeader = base.title.trim() !== '' || base.subtitle.trim() !== ''
      const header = hasHeader ? h('div', { key: 'head', style: { marginBottom: '9px', flex: sidebarMode ? '0 0 auto' : undefined } },
        base.title.trim() !== '' ? h('div', {
          style: { fontSize: '16.5px', fontWeight: 750, lineHeight: 1.3, color: TEXT_PRIMARY, letterSpacing: '.1px' },
        }, base.title) : null,
        base.subtitle.trim() !== '' ? h('div', {
          style: { fontSize: '12.5px', lineHeight: 1.5, color: TEXT_SECONDARY, marginTop: base.title.trim() !== '' ? '3px' : '0' },
        }, base.subtitle) : null,
      ) : null

      const metaRow = renderMetaRow(displayModel, {
        edited,
        busy,
        feedback,
        onTag: (purpose) => { handleTag(purpose) },
        hideTag: sidebarMode,
        largeButtons: sidebarMode && Boolean(props && props.largeControls),
      })

      const board = h('div', {
        key: 'board',
        ref: boardRef,
        'data-sb-board': '',
        'data-sb-board-pinned': pin ? 'true' : 'false',
        style: {
          background: '#ffffff', borderRadius: '12px', border: '1px solid rgba(22,34,54,.10)',
          padding: '2px', overflow: 'hidden',
          visibility: pin ? 'hidden' : 'visible',
          ...(sidebarMode ? {
            // Fill the remaining sidebar height; the SVG (preserveAspectRatio
            // meet) then fills whichever of width/height is limiting.
            flex: '1 1 auto', minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
          } : {}),
        },
      }, renderBoardSvg(displayModel, {
        selectedCells: showToolbar ? selectedCells : [],
        onSelectCell: selectCell,
        onCellPointerDown: handleCellPointerDown,
        fit: sidebarMode,
      }))

      const editorToolbar = showToolbar ? renderEditorToolbar({
        editor,
        selected,
        selectedCells,
        multiMode,
        mode,
        edited,
        resetArmed,
        colorOptions: base.colorOptions,
        onMode: changeMode,
        onAction: runAction,
        onReset: handleReset,
        sidebarLayout: sidebarMode,
        largeControls: Boolean(props && props.largeControls),
        tagFeedback: sidebarMode ? feedback : null,
      }) : null
      const toolbar = editorToolbar
        ? h('div', { key: 'toolbar-wrap', style: { flex: sidebarMode ? '0 0 auto' : undefined } }, editorToolbar)
        : null

      const legend = base.legend.length > 0 ? h('div', {
        key: 'legend',
        style: {
          display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: '10px',
          fontSize: '12.5px', lineHeight: 1.35, color: TEXT_SECONDARY,
          flex: sidebarMode ? '0 0 auto' : undefined,
        },
      }, base.legend.map(renderLegendItem)) : null

      const notes = base.notes.length > 0 ? h('div', {
        key: 'notes',
        style: { marginTop: '8px', fontSize: '12.5px', lineHeight: 1.65, color: TEXT_SECONDARY, flex: sidebarMode ? '0 0 auto' : undefined },
      }, base.notes.map((note, index) => h('div', {
        key: 'note:' + String(index), style: { overflowWrap: 'anywhere' },
      }, note))) : null

      const figure = h('figure', {
        ref: rootRef,
        tabIndex: 0,
        role: 'group',
        'data-sb-card': '',
        'data-sb-pin-eligible': pinEnabled ? 'true' : 'false',
        'data-sb-multi-selection': multiMode ? 'true' : 'false',
        'aria-label': base.title.trim() !== '' ? base.title : 'sudoku-board',
        onPointerDown: onRootPointerDown,
        onFocus: onRootFocus,
        onBlur: onRootBlur,
        onMouseEnter: () => setHovered(true),
        onMouseLeave: () => setHovered(false),
        style: {
          margin: sidebarMode ? '0' : '0 auto', padding: '14px 16px 12px', width: '100%',
          maxWidth: sidebarMode ? 'none' : String(base.width) + 'px', boxSizing: 'border-box',
          background: CARD_BG, border: '1px solid ' + (focused ? 'rgba(16,85,194,.42)' : CARD_BORDER), borderRadius: '16px',
          color: TEXT_PRIMARY, fontFamily: 'inherit', textAlign: 'left',
          boxShadow: focused ? '0 0 0 2px rgba(16,85,194,.12), 0 1px 2px rgba(15,23,42,.04)' : '0 1px 2px rgba(15,23,42,.04)',
          outline: 'none',
          ...(sidebarMode ? {
            display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, overflow: 'hidden',
          } : {}),
        },
      }, header, h('div', { key: 'meta', style: { flex: sidebarMode ? '0 0 auto' : undefined } }, metaRow), board, toolbar, legend, notes)
      let pinned = null
      if (pin) {
        const overlay = minimized
          ? renderPinnedMini(displayModel, { pin, onExpand: handleExpand, onDragStart: (event) => beginDrag(event, 'mini') })
          : renderPinnedBoard(displayModel, {
            pin,
            onCollapse: handleCollapse,
            onDragStart: (event) => beginDrag(event, 'panel'),
            editor,
            selected,
            selectedCells,
            multiMode,
            mode,
            edited,
            resetArmed,
            colorOptions: base.colorOptions,
            editing: pinEditing,
            onSelectCell: selectCell,
            onCellPointerDown: handleCellPointerDown,
            onMode: changeMode,
            onAction: runAction,
            onReset: handleReset,
            onTag: (purpose) => handleTag(purpose, 'pin'),
            busy,
            feedback: pinFeedback,
            zoom: pinZoom,
            onZoomIn: () => zoomStep(PIN_ZOOM_STEP),
            onZoomOut: () => zoomStep(1 / PIN_ZOOM_STEP),
          })
        const content = h(React.Fragment, null,
          h('style', { key: 'pin-css', 'data-sb-pin-style': '' }, PIN_BUTTON_CSS),
          overlay)
        pinned = (typeof document !== 'undefined' && ReactDOM && typeof ReactDOM.createPortal === 'function')
          ? ReactDOM.createPortal(content, document.body)
          : content
      }
      return h(React.Fragment, null, figure, pinned)
    }

    /* ---------------------------------------------------------------- plugin */

    /* -------------------------------------------------------- right sidebar */

    const SIDEBAR_TAB_ID = 'sudoku-live'
    const SIDEBAR_TAB_KIND = 'sudoku-live'
    const SIDEBAR_TAB_TITLE = '数独 · MaEw'

    /**
     * Right-sidebar "数独 · MaEw" pane: the same interactive BoardCard editor,
     * seeded from the Host's current board card (GET /sudoku-board/current-card)
     * instead of the retired sudoku.coach iframe mirror. Edits live in a
     * sidebar-scoped localStorage draft, sync live to /sudoku-board/sidebar
     * (→ `sudoku_board({"action":"sidebar"})`), and the 记录/分析/提示 buttons
     * insert the same tags into the current session's composer.
     */
    function SidebarBoard(props) {
      const sessionId = (props && (props.sessionId || (props.standard && props.standard.sessionId))) || 'sidebar'
      const [load, setLoad] = React.useState({ status: 'loading' })
      const [reloadKey, setReloadKey] = React.useState(0)
      const paneRef = React.useRef(null)
      const [paneWidth, setPaneWidth] = React.useState(0)

      React.useEffect(() => {
        if (typeof window === 'undefined') return undefined
        const el = paneRef.current
        if (!el) return undefined
        const measure = () => {
          try { setPaneWidth(el.clientWidth || 0) } catch { /* ignore */ }
        }
        measure()
        let ro = null
        try {
          if (typeof ResizeObserver === 'function') {
            ro = new ResizeObserver(measure)
            ro.observe(el)
          }
        } catch { ro = null }
        window.addEventListener('resize', measure)
        return () => {
          window.removeEventListener('resize', measure)
          if (ro) { try { ro.disconnect() } catch { /* ignore */ } }
        }
      }, [load.status, reloadKey])

      // Broadcast "right sidebar 数独 editor is visible" so chat cards suppress
      // their floating pinned overlay while this dedicated editor is open.
      React.useEffect(() => {
        if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
        let lastActive = null
        let timer = null
        const visibleNow = () => {
          const el = paneRef.current
          if (!el || !el.isConnected) return false
          try {
            const rect = el.getBoundingClientRect()
            if (rect.width < 2 || rect.height < 2) return false
            const cs = window.getComputedStyle(el)
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
            // A cleanly hidden (display:none / zero-rect) tab pane means the
            // right sidebar is closed or another tab is active.
            if (el.closest('[hidden]')) return false
            return true
          } catch { return false }
        }
        const sync = (force) => {
          const active = visibleNow()
          try {
            if (active) window.localStorage.setItem(SIDEBAR_ACTIVE_KEY, String(Date.now()))
            else window.localStorage.removeItem(SIDEBAR_ACTIVE_KEY)
          } catch { /* ignore */ }
          if (active || lastActive) {
            if (active !== lastActive || force) {
              lastActive = active
              try { window.dispatchEvent(new Event('sudoku-board:sidebar-open-changed')) } catch { /* ignore */ }
            }
          }
        }
        sync(true)
        timer = setInterval(() => {
          if (visibleNow()) {
            try { window.localStorage.setItem(SIDEBAR_ACTIVE_KEY, String(Date.now())) } catch { /* ignore */ }
            if (lastActive !== true) sync(false)
          } else if (lastActive !== false) {
            sync(false)
          }
        }, 1000)
        let ro = null
        try {
          if (typeof ResizeObserver === 'function' && paneRef.current) {
            ro = new ResizeObserver(() => sync(false))
            ro.observe(paneRef.current)
          }
        } catch { ro = null }
        const onWin = () => sync(false)
        window.addEventListener('resize', onWin)
        document.addEventListener('visibilitychange', onWin)
        return () => {
          if (timer) clearInterval(timer)
          if (ro) { try { ro.disconnect() } catch { /* ignore */ } }
          window.removeEventListener('resize', onWin)
          document.removeEventListener('visibilitychange', onWin)
          try { window.localStorage.removeItem(SIDEBAR_ACTIVE_KEY) } catch { /* ignore */ }
          try { window.dispatchEvent(new Event('sudoku-board:sidebar-open-changed')) } catch { /* ignore */ }
        }
      }, [load.status, reloadKey])

      React.useEffect(() => {
        let cancelled = false
        setLoad({ status: 'loading' })
        const run = async () => {
          if (typeof fetch !== 'function') throw new Error('fetch 不可用')
          const res = await fetch('/sudoku-board/current-card', { credentials: 'same-origin', cache: 'no-store' })
          let body = null
          try { body = await res.json() } catch { /* non-JSON error body */ }
          if (!res.ok || !body || body.ok !== true || !body.card) {
            throw new Error((body && body.error) || ('HTTP ' + String(res.status)))
          }
          const text = JSON.stringify(body.card)
          const model = parseSpec(text)
          if (!cancelled) setLoad({ status: 'ready', model, text })
        }
        run().catch((error) => {
          if (!cancelled) setLoad({ status: 'error', error: error && error.message ? error.message : String(error) })
        })
        return () => { cancelled = true }
      }, [reloadKey])

      if (load.status === 'loading') {
        return h('div', {
          'data-sb-sidebar': 'loading',
          style: { height: '100%', boxSizing: 'border-box', padding: '18px 14px', fontFamily: 'inherit', fontSize: '12.5px', color: TEXT_SECONDARY, background: 'var(--dsw-alias-bg-primary, #f4f6fa)' },
        }, '载入最新盘面…')
      }
      if (load.status === 'error') {
        return h('div', {
          'data-sb-sidebar': 'error',
          role: 'alert',
          style: { height: '100%', boxSizing: 'border-box', padding: '16px 12px', fontFamily: 'inherit', background: 'var(--dsw-alias-bg-primary, #f4f6fa)', color: TEXT_PRIMARY },
        },
        h('div', { style: { fontSize: '13px', fontWeight: 700, marginBottom: '4px' } }, '无法载入最新盘面'),
        h('div', { style: { fontSize: '12.5px', color: TEXT_SECONDARY, lineHeight: 1.55 } }, load.error),
        h('button', {
          type: 'button', 'data-sb-sidebar-retry': '', onClick: () => setReloadKey((n) => n + 1),
          style: { marginTop: '10px', padding: '4px 11px', borderRadius: '8px', border: '1px solid ' + CARD_BORDER, background: CARD_BG, color: TEXT_PRIMARY, fontFamily: 'inherit', fontSize: '12px', cursor: 'pointer' },
        }, '重试'))
      }
      const largeControls = paneWidth >= 480 || (paneWidth >= 400 && typeof window !== 'undefined' && (window.innerWidth || 0) >= 1024)
      return h('div', {
        ref: paneRef,
        'data-sb-sidebar': 'ready',
        style: {
          height: '100%', boxSizing: 'border-box', overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
          padding: '12px 10px 20px', background: 'var(--dsw-alias-bg-primary, #f4f6fa)',
        },
      }, h(BoardCard, {
        key: load.model.state.stateId,
        model: load.model,
        code: load.text,
        sessionId: sessionId || 'sidebar',
        draftScope: 'sidebar',
        pinEnabled: false,
        liveSync: true,
        sidebarMode: true,
        largeControls,
        insertBoardTag: props && props.insertBoardTag,
      }))
    }

    /**
     * Insert one board-card reference into the addressed Session's composer.
     * Uses the same path as DSH's own file/session references:
     * `ctx.get('conversation').input.for(binding.ctx).addReferences(...)`.
     * Returns `{ ok, error? }`; never throws across the click boundary.
     */
    function insertBoardTagFor(ctx, sessionId, payload) {
      try {
        if (!payload || typeof payload.ref !== 'string' || payload.ref === '') {
          return { ok: false, error: '缺少 tag 内容' }
        }
        const service = (name) => {
          try { return typeof ctx.get === 'function' ? ctx.get(name) : ctx[name] } catch { return undefined }
        }
        const sessions = service('sessions')
        const conversation = service('conversation')
        if (!sessions || typeof sessions.binding !== 'function' || !conversation || !conversation.input) {
          return { ok: false, error: '输入框尚未就绪' }
        }
        const binding = sessions.binding(sessionId)
        if (!binding) return { ok: false, error: '当前会话未就绪' }
        const input = conversation.input.for(binding.ctx)
        if (!input.canInsertReferences()) return { ok: false, error: '输入框当前不可编辑（可能正在发送）' }
        const label = typeof payload.label === 'string' && payload.label !== ''
          ? payload.label
          : payload.ref
        const inserted = input.addReferences([{
          source: 'reference',
          ref: payload.ref,
          label,
          clipboardText: payload.ref,
        }])
        if (!inserted) return { ok: false, error: '输入框拒绝插入' }
        input.focus()
        return { ok: true }
      } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) }
      }
    }

    function apply(ctx) {
      ctx.effect(() => ctx.slots.inject('conversation.chat.markdown.fence', () => {
        return ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          key: 'sudoku-board',
          id: 'sudoku-board/fence/board',
          inject: (sessionId) => ({
            insertBoardTag: (payload) => insertBoardTagFor(ctx, sessionId, payload),
          }),
        }, BoardFence)
      }), 'sudoku-board: board fence')

      // The right sidebar tab is now owned by sudoku-board (same interactive
      // editor as the chat card); the old sudoku-live iframe mirror is retired.
      // Same tab id/kind ('sudoku-live') so the DSH right-sidebar remembers it.
      if (ctx.sidebarRightTabs && typeof ctx.sidebarRightTabs.register === 'function') {
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: SIDEBAR_TAB_ID,
          kind: SIDEBAR_TAB_KIND,
          multiple: false,
          keepMounted: true,
          priority: 'extension',
          title: () => SIDEBAR_TAB_TITLE,
          guide: [{
            id: 'sudoku-live',
            order: 26,
            title: () => SIDEBAR_TAB_TITLE,
            description: () => '交互式数独盘面编辑器（聊天卡片同款，可编辑、可置顶/候选/9 色；状态实时同步）',
          }],
        }), 'sudoku-board: sidebar tab type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: SIDEBAR_TAB_ID,
          inject: (sessionId) => ({
            sessionId: sessionId || 'sidebar',
            insertBoardTag: (payload) => insertBoardTagFor(ctx, sessionId, payload),
          }),
        }, SidebarBoard)), 'sudoku-board: sidebar board')
      }
    }

    return {
      inject: ['slots', 'sidebarRightTabs'],
      apply,
      __test: {
        BoardFence, BoardCard, SidebarBoard, SIDEBAR_TAB_ID, SIDEBAR_TAB_KIND, insertBoardTagFor, saveSnapshotPayload,
        shortHash, parseSpec, parseGrid, parseCell, parseClues, SpecError,
        createEditorState, applyEditorAction, editorToModel, makeSnapshot,
        normalizeEditorState, tagRefFor, neighborFor, renderBoardSvg,
        renderMetaRow, renderEditorToolbar, renderPinnedBoard, renderPinnedMini, scrollViewportFor, isLatestBoardCard, PURPOSE_KEYS, computeState, DEFAULT_TOOL, STANDARD_COLORS,
      },
    }
  },
})
