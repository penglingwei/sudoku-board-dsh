    /* ===== src/20-parse.js — card-spec parsing (cells, givens, clues, borders, frames, legend, notes) ===== */
    class SpecError extends Error {
      constructor(message) {
        super(message)
        this.name = 'SpecError'
      }
    }

    function fail(message) {
      throw new SpecError(message)
    }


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
