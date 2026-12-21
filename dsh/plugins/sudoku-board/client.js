/**
 * `sudoku-board` Client half: registers the editable `sudoku-board` Markdown
 * fence (native themed SVG board card + in-place editor) and the right-sidebar
 * "数独" tab. Edits live in the Client (+ localStorage draft); the three
 * tag buttons save snapshots to the Host and insert `@<id>#<stateId>:<purpose>`
 * references. The latest chat card also pins as a draggable/zoomable overlay.
 */
window.__ModuleLoader__.load({
  id: 'sudoku-board',
  factory(require) {
    'use strict'

    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement


    /** Soft cell fills accepted by name (`fills` palette / legend `color`). */
    const SOFT = {
      blue: '#86c2f6', magenta: '#f2a0d2', green: '#89d4ac', orange: '#f7b96b',
      yellow: '#f1dd7d', red: '#f09088', purple: '#b59bf0', grey: '#c5ced9',
      gray: '#c5ced9', lime: '#b2de78', white: '#ffffff',
    }
    /** Dark-theme versions of the nine soft fills (kept low-luminance so light ink stays readable). */
    const SOFT_DARK = {
      blue: '#244f86', magenta: '#7a3470', green: '#24664a', orange: '#9f4f1c',
      yellow: '#7d6a14', red: '#8c3a3d', purple: '#583a9c', grey: '#48525f',
      gray: '#48525f', lime: '#4a7526', white: '#1a2430',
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
    /** Tool tabs with their keyboard shortcuts: Q 填数 / W 候选 / E 颜色(经典: 着色) / R 边界 / H 高亮 / L 链 / K 候选色. */
    const TOOL_SHORTCUTS = [['digit', '填数', 'Q'], ['candidate', '候选', 'W'], ['color', '颜色', 'E'], ['border', '边界', 'R'], ['highlight', '高亮', 'H'], ['link', '链', 'L'], ['candcolor', '候选色', 'K'], ['two', '双色', 'T']]
    const TOOL_KEY_MAP = { q: 'digit', w: 'candidate', e: 'color', r: 'border', h: 'highlight', l: 'link', k: 'candcolor', t: 'two' }
    /** Candidate-colour names (the nine standard soft colours) → readable glyph ink (light, dark) + short Chinese label. */
    const CAND_COLOR_INKS = {
      blue: ['#1d4ed8', '#93c5fd'], magenta: ['#be185d', '#f9a8d4'], green: ['#15803d', '#86efac'], orange: ['#c2410c', '#fdba74'],
      yellow: ['#a16207', '#fde047'], red: ['#b91c1c', '#fca5a5'], purple: ['#7e22ce', '#d8b4fe'], grey: ['#475569', '#cbd5e1'], lime: ['#4d7c0f', '#bef264'],
    }
    const CAND_COLOR_CN = { blue: '蓝', magenta: '品红', green: '绿', orange: '橙', yellow: '黄', red: '红', purple: '紫', grey: '灰', lime: '青柠' }

    /**
     * ALS XY-Wing notation (`als` annotation layer). A notation describes three ALS
     * groups A/B/C, two restricted commons X/Y (X between A–C, Y between B–C), the
     * eliminated digits Z (common to A & B) and the target cell(s)/digits. It is a
     * pure annotation: never changes `stateId`, saved in snapshots/current-card/live.
     * Colours: A blue, B green, C purple, RC amber/gold, Z/target red.
     */
    const ALS_STYLE = {
      A: ['#1d4ed8', '#93c5fd'],
      B: ['#15803d', '#86efac'],
      C: ['#7e22ce', '#d8b4fe'],
      rc: ['#b45309', '#fbbf24'],
      z: ['#b91c1c', '#fca5a5'],
      target: ['#dc2626', '#f87171'],
    }
    const ALS_GROUP_IDS = ['A', 'B', 'C']
    const ALS_MAX_NOTATIONS = 4
    /**
     * Sticky-board tuning: the latest card pins its board only once at least
     * 80% of the board has scrolled above the scrollport top ("遮住 80% 再弹出"),
     * so a barely-touched board does not prematurely cover the chat.
     */
    const PIN_TRIGGER_RATIO = 0.8
    /**
     * Once pinned, keep the overlay until the hidden share falls back to 60%
     * (20% hysteresis ≈ 80–120px, larger than the card toolbar height). This
     * prevents boundary flicker while the card toolbar hides/shows.
     */
    const PIN_RELEASE_RATIO = 0.6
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
     * While the right-sidebar "数独" editor is visible it is the same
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
      A: SOFT.blue, B: SOFT.purple, C: SOFT.magenta, D: SOFT.green,
      E: SOFT.grey, F: SOFT.red, G: SOFT.lime, H: SOFT.yellow, I: SOFT.orange,
    }
    const REGION_DARK = {
      A: SOFT_DARK.blue, B: SOFT_DARK.purple, C: SOFT_DARK.magenta, D: SOFT_DARK.green,
      E: SOFT_DARK.grey, F: SOFT_DARK.red, G: SOFT_DARK.lime, H: SOFT_DARK.yellow, I: SOFT_DARK.orange,
    }
    /** Strong colours accepted by name for borders, frames and legend lines. */
    const STRONG = {
      red: '#b23a30', blue: '#0b4fbd', green: '#1c8a57', orange: '#c47a16',
      purple: '#6a46c4', grey: '#6b7686', gray: '#6b7686', black: '#1f2836',
    }
    /** Brightened strong colours for dark mode (borders/frames/legend lines). */
    const STRONG_DARK = {
      red: '#ff9186', blue: '#86c1ff', green: '#67d9a0', orange: '#f6b45e',
      purple: '#c0a8ff', grey: '#aebaca', gray: '#aebaca', black: '#e8eff7',
    }
    const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

    const ACCENT = '#0b4fbd'
    const DEFAULT_BORDER = '#b23a30'
    const DEFAULT_BORDER_DARK = '#ff9186'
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
    const CARD_BG = 'var(--dsw-alias-card-fill, #ffffff)'
    const CARD_BORDER = 'var(--dsw-alias-border-l3, rgba(127,127,127,.28))'
    const TEXT_PRIMARY = 'var(--dsw-alias-label-primary, #1b2230)'
    const TEXT_SECONDARY = 'var(--dsw-alias-label-secondary, #5f6b7c)'

    /** Theme-dependent board canvas colours (the chrome adapts through CSS vars below). */
    const LIGHT_THEME = {
      dark: false, blank: '#ffffff', boardBg: '#ffffff', boardBorder: 'rgba(22,34,54,.12)',
      grid: '#bcc7d4', box: '#7f93a8', outline: '#1a2330', digit: '#16202c', candidate: '#445063',
      clue: '#4f5d6f', clueHot: '#0b4fbd', secondClue: '#5e6b7d',
      accent: '#0b4fbd', newStroke: '#ffffff', selectionFill: 'rgba(11,79,189,.13)',
      highlightFill: 'rgba(11,79,189,.14)', linkWeak: '#c7771b',
    }
    const DARK_THEME = {
      dark: true, blank: '#121922', boardBg: '#0f151d', boardBorder: 'rgba(190,205,225,.20)',
      grid: '#334253', box: '#6f8299', outline: '#d9e1ea', digit: '#f1f5fa', candidate: '#c2ccda',
      clue: '#b3bfd0', clueHot: '#8cc2ff', secondClue: '#98a6b9',
      accent: '#86c1ff', newStroke: '#0f151d', selectionFill: 'rgba(134,193,255,.18)',
      highlightFill: 'rgba(134,193,255,.18)', linkWeak: '#ffc46b',
    }
    const SOFT_DARK_BY_LIGHT = {}
    Object.keys(SOFT).forEach((name) => {
      if (SOFT_DARK[name]) SOFT_DARK_BY_LIGHT[SOFT[name].toLowerCase()] = SOFT_DARK[name]
    })
    Object.keys(REGION_SOFT).forEach((letter) => {
      SOFT_DARK_BY_LIGHT[REGION_SOFT[letter].toLowerCase()] = REGION_DARK[letter]
    })
    const STRONG_DARK_BY_LIGHT = {}
    Object.keys(STRONG).forEach((name) => {
      if (STRONG_DARK[name]) STRONG_DARK_BY_LIGHT[STRONG[name].toLowerCase()] = STRONG_DARK[name]
    })

    function parseRgb(hex) {
      let h = String(hex || '').trim().replace(/^#/, '')
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
      if (!/^[0-9a-f]{6}$/i.test(h)) return null
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
    }

    function rgbHex(rgb) {
      return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
    }

    function mixHex(a, b, amount) {
      const ca = parseRgb(a)
      const cb = parseRgb(b)
      if (!ca || !cb) return a
      const t = Math.max(0, Math.min(1, Number(amount) || 0))
      return rgbHex([ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t])
    }

    function luminanceOf(hex) {
      const rgb = parseRgb(hex)
      if (!rgb) return 0
      const lin = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4) })
      return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
    }

    /** Map a stored (light) soft fill hex to the active theme's fill colour. */
    function fillForTheme(hex, dark) {
      if (!dark) return hex
      const key = String(hex || '').trim().toLowerCase()
      if (key === '#ffffff' || key === '#fff') return DARK_THEME.blank
      if (SOFT_DARK_BY_LIGHT[key]) return SOFT_DARK_BY_LIGHT[key]
      // Custom palette colour: derive a dark tint so light ink stays readable.
      return mixHex(hex, '#0f151d', 0.66)
    }

    /** Map a stored (light) strong colour hex (borders/frames/legend lines). */
    function strongForTheme(hex, dark) {
      if (!dark) return hex
      const key = String(hex || '').trim().toLowerCase()
      if (STRONG_DARK_BY_LIGHT[key]) return STRONG_DARK_BY_LIGHT[key]
      if (key === DEFAULT_BORDER) return DEFAULT_BORDER_DARK
      return mixHex(hex, '#ffffff', 0.34)
    }

    /** Pick readable ink for a cell fill (custom light fills in dark mode get dark ink). */
    function inkForFill(fill, theme) {
      if (theme && theme.dark && fill && luminanceOf(fill) > 0.42) {
        return { digit: '#16202c', candidate: '#3d4858', accent: '#0b4fbd', newStroke: '#ffffff' }
      }
      return { digit: theme.digit, candidate: theme.candidate, accent: theme.accent, newStroke: theme.newStroke }
    }

    function detectDarkTheme() {
      try {
        if (typeof document !== 'undefined') {
          if (document.body && document.body.hasAttribute('data-ds-dark-theme')) return true
          const de = document.documentElement
          if (de) {
            const cs = String(de.style.colorScheme || '').toLowerCase()
            if (cs === 'dark') return true
            if (cs === 'light') return false
          }
          const computed = de ? getComputedStyle(de).colorScheme : ''
          if (String(computed).toLowerCase() === 'dark') return true
          if (String(computed).toLowerCase() === 'light') return false
        }
      } catch { /* fall through to media query */ }
      try { return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches } catch { return false }
    }

    /** Follow the DSH host theme (body[data-ds-dark-theme] / html color-scheme) and OS fallback. */
    function useDarkTheme() {
      const [dark, setDark] = React.useState(() => detectDarkTheme())
      React.useEffect(() => {
        if (typeof window === 'undefined') return undefined
        const update = () => setDark((prev) => { const next = detectDarkTheme(); return next === prev ? prev : next })
        let mo = null
        try {
          if (typeof MutationObserver === 'function' && typeof document !== 'undefined') {
            mo = new MutationObserver(update)
            if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme', 'style', 'class'] })
            mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-ds-dark-theme', 'data-ds-theme-source'] })
          }
        } catch { mo = null }
        let mq = null
        try {
          mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
          if (mq && mq.addEventListener) mq.addEventListener('change', update)
          else if (mq && mq.addListener) mq.addListener(update)
        } catch { mq = null }
        update()
        return () => {
          try { if (mo) mo.disconnect() } catch { /* ignore */ }
          try { if (mq) { if (mq.removeEventListener) mq.removeEventListener('change', update); else if (mq.removeListener) mq.removeListener(update) } } catch { /* ignore */ }
        }
      }, [])
      return dark
    }

    const THEME_CSS = [
      ':root{',
      '--sb-accent:#0b4fbd;--sb-active-bg:#0b4fbd;--sb-active-text:#ffffff;--sb-chip-bg:#e8f1ff;--sb-chip-border:rgba(11,79,189,.26);--sb-chip-text:#0b4a9e;',
      '--sb-control-bg:#ffffff;--sb-control-text:#16202c;--sb-control-border:rgba(127,127,127,.34);--sb-toolbar-bg:rgba(11,79,189,.05);--sb-toolbar-border:rgba(11,79,189,.18);',
      '--sb-tag-bg:#ffffff;--sb-tag-border:rgba(11,79,189,.30);--sb-tag-text:#0b4a9e;',
      '--sb-muted:#526074;--sb-feedback-ok:#177a4c;--sb-feedback-err:#b23a30;',
      '--sb-reset-border:rgba(127,127,127,.32);--sb-reset-armed-border:rgba(178,58,48,.6);--sb-reset-armed-bg:rgba(178,58,48,.09);--sb-reset-armed-text:#b23a30;',
      '--sb-focus-border:rgba(11,79,189,.48);--sb-swatch-border:rgba(15,23,42,.16);',
      '--sb-pin-border:rgba(11,79,189,.38);--sb-pin-shadow:0 12px 30px rgba(15,23,42,.24),0 2px 6px rgba(15,23,42,.10);',
      '--sb-card-shadow:0 1px 2px rgba(15,23,42,.04);--sb-card-focus-shadow:0 0 0 2px rgba(11,79,189,.14),0 1px 2px rgba(15,23,42,.04);',
      '}',
      'body[data-ds-dark-theme]{',
      '--sb-accent:#86c1ff;--sb-active-bg:#2f6ad0;--sb-active-text:#ffffff;--sb-chip-bg:#1a3152;--sb-chip-border:rgba(134,193,255,.38);--sb-chip-text:#a9d3ff;',
      '--sb-control-bg:#202a37;--sb-control-text:#eef3f9;--sb-control-border:rgba(180,196,215,.32);--sb-toolbar-bg:rgba(134,193,255,.08);--sb-toolbar-border:rgba(134,193,255,.24);',
      '--sb-tag-bg:#202a37;--sb-tag-border:rgba(134,193,255,.42);--sb-tag-text:#a9d3ff;',
      '--sb-muted:#aebacb;--sb-feedback-ok:#74d69c;--sb-feedback-err:#ff988d;',
      '--sb-reset-border:rgba(180,196,215,.32);--sb-reset-armed-border:rgba(255,152,141,.65);--sb-reset-armed-bg:rgba(255,152,141,.12);--sb-reset-armed-text:#ff988d;',
      '--sb-focus-border:rgba(134,193,255,.62);--sb-swatch-border:rgba(190,205,225,.26);',
      '--sb-pin-border:rgba(134,193,255,.5);--sb-pin-shadow:0 14px 34px rgba(0,0,0,.55),0 2px 8px rgba(0,0,0,.4);',
      '--sb-card-shadow:0 1px 3px rgba(0,0,0,.35);--sb-card-focus-shadow:0 0 0 2px rgba(134,193,255,.22),0 1px 3px rgba(0,0,0,.35);',
      '}',
    ].join('')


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


    /** Normalise link annotations: [{from:{cell,digit},to:{cell,digit},kind:'strong'|'weak'}]; same-digit only, unordered dedupe. */
    function normalizeEditorLinks(raw) {
      if (!Array.isArray(raw)) return []
      const out = []
      const seen = new Set()
      raw.forEach((item) => {
        if (!item || typeof item !== 'object') return
        const from = item.from && typeof item.from === 'object' ? item.from : {}
        const to = item.to && typeof item.to === 'object' ? item.to : {}
        if (typeof from.cell !== 'string' || typeof to.cell !== 'string' || !cellFromKey(from.cell) || !cellFromKey(to.cell)) return
        const fromDigit = Number(from.digit)
        const toDigit = Number(to.digit)
        if (!Number.isInteger(fromDigit) || fromDigit < 1 || fromDigit > 9 || !Number.isInteger(toDigit) || toDigit < 1 || toDigit > 9) return
        // Valid link shapes: same cell + different digits (bivalue/cell weak-or-strong),
        // or different cells + same digit (peers/conjugate). Anything else is dropped.
        if (from.cell === to.cell) { if (fromDigit === toDigit) return } else if (fromDigit !== toDigit) return
        const kind = item.kind === 'strong' ? 'strong' : item.kind === 'weak' ? 'weak' : ''
        if (!kind) return
        const idA = from.cell + ':' + String(fromDigit)
        const idB = to.cell + ':' + String(toDigit)
        const key = idA < idB ? idA + '|' + idB : idB + '|' + idA
        if (seen.has(key)) return
        seen.add(key)
        out.push({ from: { cell: from.cell, digit: fromDigit }, to: { cell: to.cell, digit: toDigit }, kind })
      })
      return out.slice(0, 240)
    }

    function linkEndpointId(end) {
      return String(end && end.cell) + ':' + String(Number(end && end.digit))
    }

    function linkPairKey(a, b) {
      const ia = linkEndpointId(a)
      const ib = linkEndpointId(b)
      return ia < ib ? ia + '|' + ib : ib + '|' + ia
    }

    function cloneLinks(links) {
      return (Array.isArray(links) ? links : []).map((link) => ({ from: { cell: link.from.cell, digit: link.from.digit }, to: { cell: link.to.cell, digit: link.to.digit }, kind: link.kind }))
    }

    /** Candidate colours: { cell: { digit: colourName } }; names come from the card's colour palette. */
    function normalizeCandColors(raw, validNames) {
      const out = {}
      if (!isPlainObject(raw)) return out
      const allowed = validNames && typeof validNames.has === 'function' ? validNames : null
      Object.keys(raw).sort().forEach((cell) => {
        if (!cellFromKey(cell)) return
        const entry = raw[cell]
        if (!isPlainObject(entry)) return
        const clean = {}
        Object.keys(entry).forEach((key) => {
          const digit = Number(key)
          const name = entry[key]
          if (!Number.isInteger(digit) || digit < 1 || digit > 9 || typeof name !== 'string' || name === '') return
          // 'white' is the special candidate colour that renders as a white background
          // box behind the candidate glyph (双值格 / bi-local colouring); always allowed.
          if (name !== 'white' && allowed && !allowed.has(name)) return
          clean[String(digit)] = name
        })
        if (Object.keys(clean).length > 0) out[cell] = clean
      })
      return out
    }

    function cloneCandColors(map) {
      const out = {}
      if (!isPlainObject(map)) return out
      Object.keys(map).sort().forEach((cell) => {
        const entry = map[cell]
        if (!isPlainObject(entry)) return
        const clean = {}
        Object.keys(entry).sort().forEach((digit) => { clean[String(digit)] = entry[digit] })
        if (Object.keys(clean).length > 0) out[cell] = clean
      })
      return out
    }

    /** A role colour for the ALS notation layer (light/dark variants). */
    function alsRoleColor(role, dark) {
      const pair = ALS_STYLE[role] || ALS_STYLE.target
      return pair[dark ? 1 : 0]
    }

    /** Row-major unique valid cell names. */
    function alsSortedCells(raw) {
      return [...new Set((Array.isArray(raw) ? raw : []).filter(cellFromKey))].sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
    }

    /** Unique valid digits 1..9, ascending. */
    function alsSortedDigits(raw) {
      return [...new Set((Array.isArray(raw) ? raw : []).map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 9))].sort((a, b) => a - b)
    }

    /**
     * Compact cell list in the HoDoKu style: same row -> `r4c1468` (r4c1,r4c4,r4c6,r4c8);
     * same column -> `r135689c3`; otherwise a comma-separated `rNcM` list.
     */
    function compactCells(cells) {
      const list = alsSortedCells(cells)
      if (list.length === 0) return ''
      const parsed = list.map((cell) => { const m = /^r([1-9])c([1-9])$/.exec(cell); return m ? { r: m[1], c: m[2] } : null })
      if (parsed.every((p) => p && p.r === parsed[0].r)) return 'r' + parsed[0].r + 'c' + parsed.map((p) => p.c).join('')
      if (parsed.every((p) => p && p.c === parsed[0].c)) return 'r' + parsed.map((p) => p.r).join('') + 'c' + parsed[0].c
      return list.join(',')
    }

    /** Normalise/validate the `als` annotation layer (tolerant: invalid notations are dropped). */
    function normalizeEditorAls(raw) {
      const list = Array.isArray(raw) ? raw : (isPlainObject(raw) ? [raw] : [])
      const out = []
      for (const item of list) {
        if (out.length >= ALS_MAX_NOTATIONS) break
        if (!isPlainObject(item) || (item.type !== undefined && item.type !== 'als-xy-wing')) continue
        const groupsRaw = item.groups
        if (!isPlainObject(groupsRaw)) continue
        const groups = {}
        let ok = true
        for (const gid of ALS_GROUP_IDS) {
          const g = groupsRaw[gid]
          if (!isPlainObject(g)) { ok = false; break }
          const cells = alsSortedCells(g.cells)
          const digits = alsSortedDigits(g.digits)
          // an ALS has N cells and N+1 candidates
          if (cells.length === 0 || digits.length !== cells.length + 1) { ok = false; break }
          groups[gid] = { cells, digits }
        }
        if (!ok) continue
        const used = new Set()
        let overlap = false
        for (const gid of ALS_GROUP_IDS) for (const cell of groups[gid].cells) { if (used.has(cell)) overlap = true; used.add(cell) }
        if (overlap) continue
        const rc = []
        for (const r of (Array.isArray(item.rc) ? item.rc : [])) {
          if (!isPlainObject(r)) continue
          const id = String(r.id || '')
          if (id !== 'X' && id !== 'Y') continue
          const digit = Number(r.digit)
          if (!Number.isInteger(digit) || digit < 1 || digit > 9) continue
          const wing = id === 'X' ? 'A' : 'B'
          const between = Array.isArray(r.between) && r.between.length === 2 ? r.between.map(String).sort().join('') : wing + 'C'
          if (between !== wing + 'C') continue
          if (!groups[wing].digits.includes(digit) || !groups.C.digits.includes(digit)) continue
          rc.push({ id, digit, between: [wing, 'C'] })
        }
        rc.sort((a, b) => (a.id === b.id ? 0 : a.id === 'X' ? -1 : 1))
        if (rc.length !== 2 || rc[0].id !== 'X' || rc[1].id !== 'Y' || rc[0].digit === rc[1].digit) continue
        const z = alsSortedDigits(item.z)
        if (z.length === 0) continue
        if (z.some((d) => !groups.A.digits.includes(d) || !groups.B.digits.includes(d) || d === rc[0].digit || d === rc[1].digit)) continue
        const targetMap = new Map()
        for (const t of (Array.isArray(item.targets) ? item.targets : [])) {
          if (!isPlainObject(t) || !cellFromKey(t.cell) || used.has(t.cell)) continue
          const digits = alsSortedDigits(t.digits)
          if (digits.length === 0 || digits.some((d) => !z.includes(d))) continue
          const merged = targetMap.has(t.cell) ? [...new Set([...targetMap.get(t.cell), ...digits])].sort((a, b) => a - b) : digits
          targetMap.set(t.cell, merged)
        }
        const targets = [...targetMap.entries()].map(([cell, digits]) => ({ cell, digits })).sort((a, b) => cellIndexOf(a.cell) - cellIndexOf(b.cell))
        if (targets.length === 0) continue
        out.push({ type: 'als-xy-wing', groups, rc, z, targets })
      }
      return out
    }

    function cloneAls(list) {
      return JSON.parse(JSON.stringify(normalizeEditorAls(list)))
    }

    /** Cells of one ALS group that currently carry `digit` as a candidate (for RC / Z marks + legend). */
    function alsOccurrenceCells(notation, groupId, digit, model) {
      const grp = notation && notation.groups ? notation.groups[groupId] : null
      if (!grp) return []
      const cands = model && model.candidates && typeof model.candidates.get === 'function' ? model.candidates : null
      return grp.cells.filter((cell) => cands && cands.has(cell) && cands.get(cell).includes(digit))
    }

    /** Flat target elimination pairs `[{cell,digit}]` for a notation. */
    function alsEliminationPairs(notation) {
      const out = []
      for (const t of (notation && Array.isArray(notation.targets) ? notation.targets : [])) for (const d of t.digits || []) out.push({ cell: t.cell, digit: d })
      return out
    }

    function countCandColors(map) {
      let count = 0
      if (!isPlainObject(map)) return 0
      Object.keys(map).forEach((cell) => { if (isPlainObject(map[cell])) count += Object.keys(map[cell]).length })
      return count
    }

    /** Count candidate-colour entries whose value === name (e.g. 'white' 双值格 boxes). */
    function countCandColorName(map, name) {
      let count = 0
      if (!isPlainObject(map)) return 0
      Object.keys(map).forEach((cell) => {
        const entry = map[cell]
        if (!isPlainObject(entry)) return
        Object.keys(entry).forEach((digit) => { if (entry[digit] === name) count += 1 })
      })
      return count
    }

    function candColorAt(map, cell, digit) {
      if (!isPlainObject(map)) return ''
      const entry = map[cell]
      if (!isPlainObject(entry)) return ''
      const name = entry[String(digit)]
      return typeof name === 'string' ? name : ''
    }

    /** Immutable candidate-colour toggle/set: same colour again removes it, '' removes. */
    function withCandColor(editor, cell, digit, colorName) {
      const d = Number(digit)
      if (!cellFromKey(cell) || !Number.isInteger(d) || d < 1 || d > 9) return editor
      const current = candColorAt(editor.candColors, cell, d)
      const name = typeof colorName === 'string' ? colorName : ''
      const remove = name === '' || current === name
      const nextMap = cloneCandColors(editor.candColors)
      if (remove) {
        if (!nextMap[cell]) return editor
        delete nextMap[cell][String(d)]
        if (Object.keys(nextMap[cell]).length === 0) delete nextMap[cell]
      } else {
        if (!nextMap[cell]) nextMap[cell] = {}
        nextMap[cell][String(d)] = name
      }
      return Object.assign({}, editor, { candColors: nextMap })
    }

    /** The 9 cells of the box containing `cell` (classic) or same-colour complete group (chaos). */
    function boxCellsOf(cell) {
      const index = cellIndexOf(cell)
      if (index < 0) return []
      const r = Math.floor(index / 9)
      const c = index % 9
      const br = Math.floor(r / 3) * 3
      const bc = Math.floor(c / 3) * 3
      const out = []
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) out.push(cellKey(br + i, bc + j))
      return out
    }

    /**
     * Bi-local candidates ("双值格" / bi-local / 双位): for each digit 1–9 and each
     * unit (row, column, 3×3 box in classic; row, column, same-colour group in
     * chaos), if the digit has candidates in EXACTLY two cells of that unit, both
     * `cell:digit` candidate placements are bi-local (conjugate pair endpoints).
     * Returns a Set of `rNcM:digit` strings. Pure view projection; never mutates.
     */
    /** Units scanned for strong relations: rows, columns, plus 3×3 boxes (classic) or complete same-colour groups (chaos). */
    function strongUnitsForModel(model) {
      const rows = []
      const cols = []
      for (let r = 0; r < 9; r += 1) { const row = []; for (let c = 0; c < 9; c += 1) row.push(cellKey(r, c)); rows.push(row) }
      for (let c = 0; c < 9; c += 1) { const col = []; for (let r = 0; r < 9; r += 1) col.push(cellKey(r, c)); cols.push(col) }
      const units = rows.concat(cols)
      if (model.variant === 'classic') {
        for (let br = 0; br < 3; br += 1) for (let bc = 0; bc < 3; bc += 1) units.push(boxCellsOf(cellKey(br * 3, bc * 3)))
      } else {
        // Chaos: a "region/block" is a complete same-colour group (same convention as linkRelation).
        const groups = new Map()
        const fills = Array.isArray(model.fills) ? model.fills : []
        for (let i = 0; i < 81; i += 1) {
          const fill = fills[i]
          if (fill === null || fill === undefined || fill === '') continue
          if (!groups.has(fill)) groups.set(fill, [])
          groups.get(fill).push(cellKey(Math.floor(i / 9), i % 9))
        }
        for (const group of groups.values()) if (group.length >= 2) units.push(group)
      }
      return units
    }

    function biLocalKeysForModel(model) {
      const out = new Set()
      const cands = model && model.candidates
      const values = model && model.values
      if (!cands || typeof cands.get !== 'function' || !values || typeof values.has !== 'function') return out
      const mark = (unit, digit) => {
        const hits = []
        for (const cell of unit) {
          if (values.has(cell)) continue
          const list = cands.get(cell)
          if (Array.isArray(list) && list.indexOf(digit) >= 0) hits.push(cell)
        }
        if (hits.length === 2) for (const cell of hits) out.add(cell + ':' + digit)
      }
      for (let d = 1; d <= 9; d += 1) for (const unit of strongUnitsForModel(model)) mark(unit, d)
      return out
    }

    /**
     * Strong-relation graph over candidate placements (for 强关系双色着色):
     * - same cell with EXACTLY two candidates → strong edge between its two candidates (bivalue/bilocal);
     * - same digit with candidates in EXACTLY two cells of a unit (row/col/3×3 box; chaos: same-colour
     *   group) → strong edge between those two candidate placements (conjugate pair).
     * Nodes are `cell:digit`; returns Map<node, Set<neighbor>> for nodes with at least one strong edge.
     */
    function strongRelationGraph(model) {
      const adj = new Map()
      const cands = model && model.candidates
      const values = model && model.values
      if (!cands || typeof cands.get !== 'function' || !values || typeof values.has !== 'function') return adj
      const addEdge = (a, b) => {
        if (!a || !b || a === b) return
        if (!adj.has(a)) adj.set(a, new Set())
        if (!adj.has(b)) adj.set(b, new Set())
        adj.get(a).add(b)
        adj.get(b).add(a)
      }
      for (let i = 0; i < 81; i += 1) {
        const cell = cellKey(Math.floor(i / 9), i % 9)
        if (values.has(cell)) continue
        const list = cands.get(cell)
        if (Array.isArray(list) && list.length === 2) addEdge(cell + ':' + list[0], cell + ':' + list[1])
      }
      const units = strongUnitsForModel(model)
      for (let d = 1; d <= 9; d += 1) for (const unit of units) {
        const hits = []
        for (const cell of unit) {
          if (values.has(cell)) continue
          const list = cands.get(cell)
          if (Array.isArray(list) && list.indexOf(d) >= 0) hits.push(cell)
        }
        if (hits.length === 2) addEdge(hits[0] + ':' + d, hits[1] + ':' + d)
      }
      return adj
    }

    /**
     * Preset colour pairs for 双色 networks. Each pair can be bound to one candidate
     * start (e.g. r1c2:4) to paint its strong-relation network with A/B alternating;
     * several presets → several networks at once. Pairs use six distinct palette
     * colours and each pair is a high-contrast, hue-opposite combo (blue/orange,
     * green/magenta, purple/yellow) so the alternating A/B boxes read clearly even
     * at candidate-box size. Legacy ids (green-purple / magenta-lime) are aliased
     * to the new presets so a stored twoNets start survives the palette change.
     */
    const TWO_COLOR_PRESETS = [
      { id: 'blue-orange', a: 'blue', b: 'orange', label: '蓝/橙' },
      { id: 'green-magenta', a: 'green', b: 'magenta', label: '绿/品红' },
      { id: 'purple-yellow', a: 'purple', b: 'yellow', label: '紫/黄' },
    ]
    const TWO_PRESET_ALIASES = { 'green-purple': 'green-magenta', 'magenta-lime': 'purple-yellow' }
    const DEFAULT_TWO_COLORS = { a: 'blue', b: 'orange' }
    const TWO_NET_START_RE = /^(r[1-9]c[1-9]):([1-9])$/

    function normalizeTwoPair(pair) {
      const a = pair && (Array.isArray(pair) ? pair[0] : pair.a)
      const b = pair && (Array.isArray(pair) ? pair[1] : pair.b)
      const ok = (name) => typeof name === 'string' && name !== 'white' && Boolean(SOFT[name])
      if (ok(a) && ok(b) && a !== b) return { a, b }
      return { a: DEFAULT_TWO_COLORS.a, b: DEFAULT_TWO_COLORS.b }
    }

    function twoPresetById(id) {
      const canonical = TWO_PRESET_ALIASES[id] || id
      return TWO_COLOR_PRESETS.find((preset) => preset.id === canonical) || TWO_COLOR_PRESETS[0]
    }

    /** Normalize 双色 network definitions: `{ [presetId]: 'rNcM:D' }` (one candidate start per preset). */
    function normalizeTwoNets(raw) {
      const out = {}
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
      for (const preset of TWO_COLOR_PRESETS) {
        // canonical id first, then legacy alias ids (green-purple / magenta-lime)
        const legacyKey = Object.keys(TWO_PRESET_ALIASES).find((oldId) => TWO_PRESET_ALIASES[oldId] === preset.id)
        const value = typeof raw[preset.id] === 'string' ? raw[preset.id] : (legacyKey && typeof raw[legacyKey] === 'string' ? raw[legacyKey] : null)
        if (typeof value !== 'string') continue
        const m = TWO_NET_START_RE.exec(value.trim())
        if (m) out[preset.id] = m[1] + ':' + m[2]
      }
      return out
    }

    function cloneTwoNets(raw) {
      return normalizeTwoNets(raw)
    }

    /**
     * 双色 display toggles: each preset pair button shows/hides ITS network. Hiding is a
     * view preference (`localStorage`), NOT a start deletion — the start candidate stays in
     * `twoNets`, so clicking the pair again restores the same network. 清除 is intentionally
     * not offered in 双色: cancel one net by clicking its start candidate again, or hide it
     * with its colour pair.
     */
    const TWO_HIDDEN_KEY = 'sudoku-board:two-hidden:v1'
    function normalizeTwoHidden(raw) {
      const out = []
      if (!Array.isArray(raw)) return out
      for (const item of raw) {
        const id = TWO_PRESET_ALIASES[item] || item
        if (TWO_COLOR_PRESETS.some((preset) => preset.id === id) && out.indexOf(id) < 0) out.push(id)
      }
      return out
    }
    function loadTwoHidden() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return []
        return normalizeTwoHidden(JSON.parse(window.localStorage.getItem(TWO_HIDDEN_KEY) || '[]'))
      } catch { return [] }
    }
    function saveTwoHidden(list) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(TWO_HIDDEN_KEY, JSON.stringify(normalizeTwoHidden(list)))
      } catch { /* best-effort */ }
    }
    /** Networks the overlay actually paints: have a start AND are not hidden. */
    function visibleTwoNetsFor(twoNets, hidden) {
      const nets = normalizeTwoNets(twoNets)
      const hiddenList = normalizeTwoHidden(hidden)
      const out = {}
      for (const preset of TWO_COLOR_PRESETS) {
        if (nets[preset.id] && hiddenList.indexOf(preset.id) < 0) out[preset.id] = nets[preset.id]
      }
      return out
    }

    /**
     * 链 display toggle: hide ALL link lines + source ring without deleting link data
     * (`links` stays in the editor/snapshot, stateId unchanged). A view preference in
     * localStorage (parallel to 双色 hidden pairs). Resets to visible when the board has no
     * links, when links are cleared / board restored, or when the user clicks a candidate in
     * 链 mode to start/extend a chain (auto-show).
     */
    const LINKS_HIDDEN_KEY = 'sudoku-board:links-hidden:v1'
    function loadLinksHidden() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false
        return window.localStorage.getItem(LINKS_HIDDEN_KEY) === '1'
      } catch { return false }
    }
    function saveLinksHidden(hidden) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(LINKS_HIDDEN_KEY, hidden ? '1' : '0')
      } catch { /* best-effort */ }
    }

    /**
     * 双色 network plan from ONE candidate start: BFS the strong-relation graph from
     * `start` (`'rNcM:D'`), alternating the pair's A/B colours. Only the connected
     * component containing the start candidate is included; an isolated or missing
     * start candidate → empty network. Odd-cycle same-colour edges are reported in
     * `conflicts` (deduped `a|b` keys). The start candidate is the root and gets colour A.
     */
    function strongTwoColorPlan(model, start, pair) {
      const two = normalizeTwoPair(pair)
      const adj = strongRelationGraph(model)
      const m = TWO_NET_START_RE.exec(typeof start === 'string' ? start.trim() : '')
      const startId = m ? m[1] + ':' + m[2] : ''
      if (!startId || !adj.has(startId)) return { start: startId, nodes: [], colors: new Map(), conflicts: [], roots: [] }
      const colors = new Map()
      const reached = new Set()
      const conflicts = []
      const seen = new Set()
      colors.set(startId, two.a)
      reached.add(startId)
      const queue = [startId]
      for (let qi = 0; qi < queue.length; qi += 1) {
        const cur = queue[qi]
        const curColor = colors.get(cur)
        for (const nb of [...adj.get(cur)].sort()) {
          if (!colors.has(nb)) { colors.set(nb, curColor === two.a ? two.b : two.a); reached.add(nb); queue.push(nb) }
          else if (colors.get(nb) === curColor) {
            const key = cur < nb ? cur + '|' + nb : nb + '|' + cur
            if (!seen.has(key)) { seen.add(key); conflicts.push(key) }
          }
        }
      }
      conflicts.sort()
      return { start: startId, nodes: [...reached].sort(), colors, conflicts, roots: [startId] }
    }

    /**
     * Resolve the 双色 overlay for the CURRENT board:
     * - every preset with a start gets its strong network (computed fresh from the
     *   current candidates → automatically reactive to board/candidate changes);
     * - network colours override manual `candColors` (including white 双值 boxes)
     *   inside the network; candidates outside networks keep their candColors;
     * - if two networks overlap (e.g. two components merged after a board change),
     *   presets later in TWO_COLOR_PRESETS win and `overlaps` records the clashing nodes.
     * Returns { colors (merged), layers, owner, overlaps, nets, networkCount, netNodeCount }.
     */
    function resolveTwoColorLayers(model, twoNets, candColors) {
      const nets = normalizeTwoNets(twoNets)
      const base = cloneCandColors(candColors)
      const colors = cloneCandColors(candColors)
      const owner = {}
      const overlaps = []
      const layers = TWO_COLOR_PRESETS.map((preset) => {
        const start = nets[preset.id] || ''
        const plan = start ? strongTwoColorPlan(model, start, preset) : { start: '', nodes: [], colors: new Map(), conflicts: [], roots: [] }
        return { preset, start, nodes: plan.nodes, colors: plan.colors, conflicts: plan.conflicts, active: plan.nodes.length > 0 }
      })
      for (const layer of layers) {
        if (!layer.nodes.length) continue
        for (const node of layer.nodes) {
          const prev = owner[node]
          if (prev && prev !== layer.preset.id) overlaps.push({ node, from: prev, to: layer.preset.id })
          owner[node] = layer.preset.id
          const parts = node.split(':')
          if (!colors[parts[0]]) colors[parts[0]] = {}
          colors[parts[0]][parts[1]] = layer.colors.get(node)
        }
      }
      return { colors, base, layers, owner, overlaps, nets, networkCount: layers.filter((layer) => layer.active).length, netNodeCount: Object.keys(owner).length }
    }

    /**
     * One-time migration for boards created before the dedicated 双色 tool: if a legacy
     * card has no `twoNets` field but its candColors contain a complete strong network
     * painted with a preset pair (e.g. the r1c2:4 blue/orange demo), infer the preset
     * start(s), move those pair colours out of candColors (they become derived overlay
     * colours) and keep all other candidate colours (e.g. white 双值 boxes).
     */
    function migrateLegacyTwoNets(editor, model) {
      if (!editor || !model) return editor
      if (model.twoNets !== undefined) return editor
      if (Object.keys(normalizeTwoNets(editor.twoNets)).length > 0) return editor
      if (countCandColors(editor.candColors) === 0) return editor
      const remaining = cloneCandColors(editor.candColors)
      const nets = {}
      let changed = false
      for (const preset of TWO_COLOR_PRESETS) {
        const adj = strongRelationGraph(model)
        let found = null
        for (const start of [...adj.keys()].sort()) {
          const plan = strongTwoColorPlan(model, start, preset)
          if (plan.nodes.length < 2) continue
          const matches = plan.nodes.every((id) => {
            const parts = id.split(':')
            return candColorAt(remaining, parts[0], Number(parts[1])) === plan.colors.get(id)
          })
          if (matches) { found = { start, plan }; break }
        }
        if (!found) continue
        nets[preset.id] = found.start
        changed = true
        for (const node of found.plan.nodes) {
          const parts = node.split(':')
          if (remaining[parts[0]]) {
            delete remaining[parts[0]][parts[1]]
            if (Object.keys(remaining[parts[0]]).length === 0) delete remaining[parts[0]]
          }
        }
      }
      if (!changed) return editor
      return Object.assign({}, editor, { twoNets: nets, candColors: remaining })
    }

    /**
     * 双值 white plan: every bi-local candidate gets white EXCEPT candidates that already
     * carry another candidate colour (they are `skipped` / preserved; 双值 never overwrites
     * an existing colour). `target` = uncoloured + already-white nodes (setting white on
     * already-white is a no-op); `whites` = currently white nodes.
     */
    function biLocalWhitePlan(model, candColors) {
      const keys = [...biLocalKeysForModel(model)].sort()
      const target = []
      const skipped = []
      const whites = []
      for (const id of keys) {
        const parts = id.split(':')
        const color = candColorAt(candColors, parts[0], Number(parts[1]))
        if (color === 'white') { whites.push(id); target.push(id) }
        else if (color === '') target.push(id)
        else skipped.push(id)
      }
      return { keys, target, skipped, whites }
    }

    const BILOCAL_AUTO_KEY = 'sudoku-board:bilocal-auto:v1'

    /** 双值 auto-follow preference: explicit stored flag, else existing white boxes mean enabled. */
    function loadBiLocalAuto(candColors) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem(BILOCAL_AUTO_KEY)
          if (raw === '1') return true
          if (raw === '0') return false
        }
      } catch { /* ignore */ }
      return countCandColorName(candColors, 'white') > 0
    }

    function saveBiLocalAuto(on) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(BILOCAL_AUTO_KEY, on ? '1' : '0')
      } catch { /* ignore */ }
    }

    /**
     * Reactive 双值 whites: re-evaluate the current bi-local set and reconcile ONLY the
     * `white` candidate colours — whites on candidates that are no longer bi-local are
     * removed; uncoloured bi-local candidates get white; candidates with another colour
     * are never overwritten (skipped/preserved). Other colours are untouched; returns the
     * same editor reference when nothing changes (safe for effects).
     */
    function syncBiLocalWhites(editor, model) {
      const keys = biLocalKeysForModel(model)
      const next = cloneCandColors(editor.candColors)
      let changed = false
      for (const cell of Object.keys(next)) {
        for (const d of Object.keys(next[cell])) {
          if (next[cell][d] === 'white' && !keys.has(cell + ':' + d)) { delete next[cell][d]; changed = true }
        }
        if (Object.keys(next[cell]).length === 0) delete next[cell]
      }
      for (const id of [...keys].sort()) {
        const parts = id.split(':')
        const cell = parts[0]
        const d = parts[1]
        const existing = next[cell] && next[cell][d]
        if (existing === undefined) {
          if (!next[cell]) next[cell] = {}
          next[cell][d] = 'white'
          changed = true
        }
      }
      if (!changed) return editor
      return Object.assign({}, editor, { candColors: next })
    }

    /**
     * Relation between two candidate endpoints:
     * - same cell, different digits: bivalue cell (exactly 2 candidates) → strong; any two candidates → weak.
     * - two cells, same digit: conjugate pair in a shared unit → strong; peers → weak.
     * Returns { strong, weak, kind, ... } or { error } when they cannot be linked at all.
     */
    function linkRelation(model, editor, from, to) {
      const f = { cell: String(from && from.cell), digit: Number(from && from.digit) }
      const t = { cell: String(to && to.cell), digit: Number(to && to.digit) }
      if (!cellFromKey(f.cell) || !cellFromKey(t.cell) || !Number.isInteger(f.digit) || f.digit < 1 || f.digit > 9 || !Number.isInteger(t.digit) || t.digit < 1 || t.digit > 9) return { error: '链端点无效' }
      for (const end of [f, t]) {
        if (editor.values[end.cell] !== undefined) return { error: end.cell + ' 已填数字，不能作为链端点' }
        if ((editor.candidates[end.cell] || []).indexOf(end.digit) < 0) return { error: end.cell + ' 没有候选 ' + String(end.digit) }
      }
      if (f.cell === t.cell) {
        if (f.digit === t.digit) return { error: '同一格需连接两个不同数字的候选' }
        const count = (editor.candidates[f.cell] || []).length
        return { strong: count === 2, weak: true, kind: count === 2 ? 'strong' : 'weak', sameCell: true, positions: count, candidateCount: count }
      }
      if (f.digit !== t.digit) return { error: '不同格的链只能连接相同数字的候选（同格恰 2 个候选时可连强链）' }
      const ia = cellIndexOf(f.cell)
      const ib = cellIndexOf(t.cell)
      const ra = Math.floor(ia / 9)
      const ca = ia % 9
      const rb = Math.floor(ib / 9)
      const cb = ib % 9
      const sameRow = ra === rb
      const sameCol = ca === cb
      const sameBox = Math.floor(ra / 3) === Math.floor(rb / 3) && Math.floor(ca / 3) === Math.floor(cb / 3)
      const fillA = editor.fills[ia] || ''
      const fillB = editor.fills[ib] || ''
      const sameFill = fillA !== '' && fillA === fillB
      const sharesChaosGroup = model.variant !== 'classic' && sameFill
      const peers = sameRow || sameCol || (model.variant === 'classic' ? sameBox : sharesChaosGroup)
      if (!peers) return { error: model.variant === 'classic' ? '这两格不在同行/列/宫，不能连链' : '这两格不在同行/列/同色区，不能连链' }
      const units = []
      if (sameRow) units.push(Array.from({ length: 9 }, (_, c) => cellKey(ra, c)))
      if (sameCol) units.push(Array.from({ length: 9 }, (_, r) => cellKey(r, ca)))
      if (model.variant === 'classic' && sameBox) units.push(boxCellsOf(f.cell))
      if (model.variant !== 'classic' && sharesChaosGroup) {
        const group = []
        for (let i = 0; i < 81; i += 1) if ((editor.fills[i] || '') === fillA) group.push(cellKey(Math.floor(i / 9), i % 9))
        units.push(group)
      }
      let strong = false
      let positions = 0
      for (const unit of units) {
        const list = unit.filter((cell) => editor.values[cell] === undefined && (editor.candidates[cell] || []).indexOf(f.digit) >= 0)
        if (list.indexOf(f.cell) >= 0 && list.indexOf(t.cell) >= 0) {
          positions = list.length
          if (list.length === 2) { strong = true; break }
        }
      }
      if (!positions) positions = 3
      return { strong, weak: true, kind: strong ? 'strong' : 'weak', sameCell: false, positions, digit: f.digit }
    }

    /** Add a link pure transition. requestedKind: 'auto' (default) | 'strong' | 'weak'. Returns {editor, link, kind} or {error}. */
    function addEditorLink(editor, model, from, to, requestedKind) {
      const relation = linkRelation(model, editor, from, to)
      if (relation.error) return relation
      const want = requestedKind === 'strong' || requestedKind === 'weak' ? requestedKind : 'auto'
      if (want === 'strong' && !relation.strong) {
        return {
          error: relation.sameCell
            ? '按当前候选不是强链：同一格需恰好 2 个候选（同格 2 候选），这格有 ' + String(relation.candidateCount) + ' 个候选；可改画弱链'
            : '按当前候选不是强链：该数字在共享行/列/宫中有 ' + String(relation.positions) + ' 个候选位置（需恰好 2 个）；可改画弱链',
        }
      }
      const kind = want === 'auto' ? relation.kind : want
      const fromEnd = { cell: String(from.cell), digit: Number(from.digit) }
      const toEnd = { cell: String(to.cell), digit: Number(to.digit) }
      const key = linkPairKey(fromEnd, toEnd)
      const links = cloneLinks(editor.links)
      if (links.some((link) => linkPairKey(link.from, link.to) === key)) return { error: '这两个候选之间已经有链了（可先点清除）' }
      links.push({ from: fromEnd, to: toEnd, kind })
      return { editor: Object.assign({}, editor, { links }), link: links[links.length - 1], kind }
    }

    /** Drop links / candidate colours whose candidate no longer exists (after fills, candidate edits, clears). */
    function pruneEditorAnnotations(editor) {
      let changed = false
      const links = (editor.links || []).filter((link) => {
        const keep = [link.from, link.to].every((end) => editor.values[end.cell] === undefined && (editor.candidates[end.cell] || []).indexOf(end.digit) >= 0)
        if (!keep) changed = true
        return keep
      })
      const candColors = cloneCandColors(editor.candColors)
      Object.keys(candColors).forEach((cell) => {
        Object.keys(candColors[cell]).forEach((digitKey) => {
          const digit = Number(digitKey)
          if (editor.values[cell] !== undefined || (editor.candidates[cell] || []).indexOf(digit) < 0) {
            delete candColors[cell][digitKey]
            changed = true
          }
        })
        if (Object.keys(candColors[cell]).length === 0) delete candColors[cell]
      })
      if (!changed) return editor
      return Object.assign({}, editor, { links, candColors })
    }

    function annotationsSignature(editor) {
      const links = (editor.links || []).map((link) => {
        const ia = linkEndpointId(link.from)
        const ib = linkEndpointId(link.to)
        return (ia < ib ? ia + '|' + ib : ib + '|' + ia) + ':' + link.kind
      }).sort()
      const colors = Object.keys(editor.candColors || {}).sort().map((cell) => [cell, Object.keys(editor.candColors[cell]).sort().map((digit) => [digit, editor.candColors[cell][digit]])])
      const nets = Object.keys(normalizeTwoNets(editor.twoNets)).sort().map((id) => [id, normalizeTwoNets(editor.twoNets)[id]])
      const als = normalizeEditorAls(editor.als)
      return JSON.stringify({ links, colors, nets, als })
    }

    /**
     * Canonical fingerprint + summary for one board state. `parseSpec` calls
     * this for the card as written; the interactive editor calls it again for
     * the edited marks so the displayed tag always matches what is on screen.
     */
    function computeState(parts) {
      const { id, status, values, candidates, fills, borders, borderColor, frames, clues } = parts
      const variant = parts.variant || ''
      const givenSource = parts.givens
      const givenEntries = givenSource instanceof Map
        ? [...givenSource.entries()]
        : (isPlainObject(givenSource) ? Object.keys(givenSource).map((cell) => [cell, givenSource[cell]]) : [])
      const sortedEntries = (map) => [...map.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      const stateInput = JSON.stringify({
        id,
        ...(variant ? { variant } : {}),
        ...(givenEntries.length ? { givens: givenEntries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) } : {}),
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

      let variant = ''
      if (raw.variant !== undefined && raw.variant !== null) {
        if (typeof raw.variant !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(raw.variant.trim())) fail('variant: expected 1-32 chars from A-Z a-z 0-9 _ - (e.g. "classic")')
        variant = raw.variant.trim()
      }

      const optString = (key) => {
        const value = raw[key]
        if (value === undefined || value === null) return ''
        if (typeof value !== 'string') fail(key + ': expected a string')
        return value
      }
      const title = optString('title')
      const subtitle = optString('subtitle')
      const alt = optString('alt')
      let width = DEFAULT_WIDTH
      if (raw.width !== undefined && raw.width !== null) {
        if (typeof raw.width !== 'number' || !Number.isFinite(raw.width) || raw.width < 320 || raw.width > 760) fail('width: expected a number between 320 and 760')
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

      // givens, values and new digits. A given cell is locked/read-only in the
      // editor; its digit also lives in `values`, so snapshot values stay complete.
      const givenMap = parseDigitMap(raw.givens, 'givens')
      const existing = parseDigitMap(raw.values, 'values')
      const fresh = parseDigitMap(raw.new, 'new')
      const values = new Map()
      const givens = {}
      ;[...givenMap.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).forEach(([key, digit]) => {
        givens[key] = digit
        values.set(key, { digit, isNew: false, isGiven: true })
      })
      existing.forEach((digit, key) => {
        if (givenMap.has(key)) {
          if (givenMap.get(key) !== digit) fail('values.' + key + ': conflicts with given digit ' + String(givenMap.get(key)))
          return
        }
        values.set(key, { digit, isNew: false })
      })
      fresh.forEach((digit, key) => {
        if (givenMap.has(key)) {
          if (givenMap.get(key) !== digit) fail('new.' + key + ': conflicts with given digit ' + String(givenMap.get(key)))
          return
        }
        values.set(key, { digit, isNew: true })
      })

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
      const links = normalizeEditorLinks(raw.links)
      const candColors = normalizeCandColors(raw.candColors, new Set(colorOptions.map((option) => option.name)))
      // `twoNets` is optional: absent means "legacy card" (BoardCard may migrate an old
      // blue/orange strong network into the new 双色 tool); explicit {} means no networks.
      const twoNets = raw.twoNets !== undefined ? normalizeTwoNets(raw.twoNets) : undefined
      // ALS XY-Wing notation layer: annotation only (never changes stateId).
      const als = normalizeEditorAls(raw.als)

      // The tag identifies one board snapshot: lock in everything that changes
      // what the card shows (puzzle id, marks, fills, edges, frames, clues).
      const computed = computeState({ id, status, values, candidates, fills, borders, borderColor, frames, clues, variant, givens })
      // Cell-pair edge keys (`r7c1|r7c2`, lower cell index first), used by the
      // editor and by snapshots; the renderer keeps the numeric-index map.
      const edgeKeys = [...borders.keys()].sort().map((key) => {
        const pair = key.split('|').map(Number)
        return cellKey(Math.floor(pair[0] / 9), pair[0] % 9) + '|' + cellKey(Math.floor(pair[1] / 9), pair[1] % 9)
      })
      return {
        id, variant, givens, status: computed.resolvedStatus, statusInput: status,
        state: computed.state,
        title, subtitle, alt, width, fills, values, candidates, borders, borderColor,
        fillLabels, colorOptions, edgeKeys, links, candColors, als,
        ...(twoNets !== undefined ? { twoNets } : {}),
        frames, clues, legend, notes,
      }
    }



    /** One editable board state derived from a parsed card model. */
    function createEditorState(model) {
      const values = {}
      const fresh = {}
      const givens = {}
      model.values.forEach((entry, cell) => {
        if (entry.isGiven) { values[cell] = entry.digit; givens[cell] = entry.digit }
      })
      model.values.forEach((entry, cell) => {
        if (entry.isGiven) return
        values[cell] = entry.digit
        if (entry.isNew) fresh[cell] = true
      })
      const candidates = {}
      model.candidates.forEach((digits, cell) => { candidates[cell] = digits.slice() })
      const fills = new Array(81).fill('')
      model.fillLabels.forEach((label, index) => { if (label !== '') fills[index] = label })
      return { values, fresh, candidates, fills, borders: model.edgeKeys.slice(), givens, variant: model.variant || '', links: cloneLinks(model.links), candColors: cloneCandColors(model.candColors), twoNets: cloneTwoNets(model.twoNets), als: cloneAls(model.als) }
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

    /** Cell under a viewport point (used by drag-rectangle multi-select). */
    function cellFromPoint(x, y) {
      if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') return null
      const el = document.elementFromPoint(Number(x) || 0, Number(y) || 0)
      if (!el || typeof el.getAttribute !== 'function') return null
      const direct = el.getAttribute('data-cell')
      if (direct && /^r[1-9]c[1-9]$/.test(direct)) return direct
      const hit = el.getAttribute('data-sb-candidate-hit')
      if (hit && /^r[1-9]c[1-9]:[1-9]$/.test(hit)) return hit.split(':')[0]
      return null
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

    /** Pure edit transition (fill/clearValue/candidate/clearCandidates/color/border); returns a fresh state or the same object when nothing changes. */
    function applyEditorAction(editor, action) {
      if (!editor || !action || typeof action !== 'object') return editor
      const cell = typeof action.cell === 'string' ? action.cell : ''
      const index = cellIndexOf(cell)
      if (index < 0) return editor
      const type = action.type
      // Given cells are read-only: digits/candidates can never be changed or cleared.
      if (editor.givens && Object.prototype.hasOwnProperty.call(editor.givens, cell) && type !== 'color' && type !== 'border') return editor
      const next = { values: Object.assign({}, editor.values), fresh: Object.assign({}, editor.fresh), candidates: Object.assign({}, editor.candidates), fills: editor.fills.slice(), borders: editor.borders.slice() }
      if (editor.givens) next.givens = editor.givens
      if (editor.links) next.links = editor.links
      if (editor.candColors) next.candColors = editor.candColors
      if (editor.twoNets) next.twoNets = editor.twoNets
      if (editor.als) next.als = editor.als
      if (editor.variant) next.variant = editor.variant
      const digit = Number(action.digit)
      const validDigit = Number.isInteger(digit) && digit >= 1 && digit <= 9
      if (type === 'fill') {
        if (!validDigit || next.values[cell] === digit) return editor
        next.values[cell] = digit
        delete next.fresh[cell]
        delete next.candidates[cell]
        // Filling a digit always removes that digit from every peer candidate in
        // one pass: row/column/3×3 box for classic; row/column + same-colour
        // region group for chaos (3×3 boxes are not regions in chaos construction).
        const classic = editor.variant === 'classic'
        const fr = Math.floor(index / 9)
        const fc = index % 9
        const peers = new Set()
        for (let i = 0; i < 9; i += 1) { peers.add(cellKey(fr, i)); peers.add(cellKey(i, fc)) }
        if (classic) {
          const br = Math.floor(fr / 3) * 3
          const bc = Math.floor(fc / 3) * 3
          for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) peers.add(cellKey(br + i, bc + j))
        } else {
          const label = editor.fills[index] || ''
          if (label !== '') {
            for (let i = 0; i < 81; i += 1) if (editor.fills[i] === label) peers.add(cellKey(Math.floor(i / 9), i % 9))
          }
        }
        peers.delete(cell)
        peers.forEach((peer) => {
          const list = next.candidates[peer]
          if (!Array.isArray(list) || list.indexOf(digit) < 0) return
          const rest = list.filter((d) => d !== digit)
          if (rest.length > 0) next.candidates[peer] = rest
          else delete next.candidates[peer]
        })
        return next
      }
      if (type === 'clearValue') {
        if (!(cell in next.values) && !(cell in next.fresh)) return editor
        delete next.values[cell]
        delete next.fresh[cell]
        return next
      }
      if (type === 'candidate') {
        if (!validDigit) return editor
        // A filled cell can switch to candidates directly: clear the fill, then toggle the candidate.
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
        // Candidate-mode 清空 also removes a 填数 digit in that cell.
        let changed = false
        if (cell in next.candidates) { delete next.candidates[cell]; changed = true }
        if (cell in next.values) { delete next.values[cell]; changed = true }
        if (cell in next.fresh) { delete next.fresh[cell]; changed = true }
        return changed ? next : editor
      }
      if (type === 'color') {
        const label = typeof action.label === 'string' ? action.label : ''
        if ((label !== '' && label.length !== 1) || next.fills[index] === label) return editor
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
      const givens = editor.givens || {}
      const values = new Map()
      Object.keys(editor.values).forEach((cell) => {
        if (Object.prototype.hasOwnProperty.call(givens, cell)) values.set(cell, { digit: editor.values[cell], isNew: false, isGiven: true })
        else values.set(cell, { digit: editor.values[cell], isNew: Boolean(editor.fresh[cell]) })
      })
      const candidates = new Map()
      Object.keys(editor.candidates).forEach((cell) => {
        const digits = editor.candidates[cell]
        if (!(cell in editor.values) && Array.isArray(digits) && digits.length > 0) candidates.set(cell, digits.slice().sort((a, b) => a - b))
      })
      const hexByLabel = new Map(baseModel.colorOptions.map((option) => [option.key, option.hex]))
      const fills = editor.fills.map((label) => (label !== '' && hexByLabel.has(label) ? hexByLabel.get(label) : null))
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
        variant: baseModel.variant || '',
        givens: baseModel.givens,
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
        candColors: cloneCandColors(editor.candColors),
        twoNets: cloneTwoNets(editor.twoNets),
        als: cloneAls(editor.als),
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
        givens: Object.assign({}, initial.givens || {}),
        links: initial.links.slice(),
        candColors: cloneCandColors(initial.candColors),
        twoNets: cloneTwoNets(initial.twoNets),
        als: cloneAls(initial.als),
        variant: baseModel.variant || '',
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
      out.links = candidate.links !== undefined ? normalizeEditorLinks(candidate.links) : initial.links.slice()
      out.candColors = candidate.candColors !== undefined ? normalizeCandColors(candidate.candColors, new Set(baseModel.colorOptions.map((option) => option.name))) : cloneCandColors(initial.candColors)
      out.twoNets = candidate.twoNets !== undefined ? normalizeTwoNets(candidate.twoNets) : cloneTwoNets(initial.twoNets)
      out.als = candidate.als !== undefined ? normalizeEditorAls(candidate.als) : cloneAls(initial.als)
      // Locked givens always win over stale/tampered drafts.
      Object.keys(out.givens).forEach((cell) => {
        out.values[cell] = out.givens[cell]
        delete out.fresh[cell]
        delete out.candidates[cell]
      })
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

    /**
     * Multi-selected cells carried by a tag: only a real multi-selection (2+ cells)
     * is appended to 记录/分析/提示 tags as `[r2c1,r2c8]`; single/no selection keeps the
     * plain `@id#stateId:purpose` tag. Cells are deduped and sorted row-major.
     */
    function selectionCellsForTag(cells) {
      const list = Array.from(new Set((cells || []).filter((c) => typeof c === 'string' && cellIndexOf(c) >= 0)))
        .sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
      return list.length > 1 ? list : []
    }

    function tagRefWithCells(ref, cells) {
      const list = selectionCellsForTag(cells)
      return list.length ? String(ref) + '[' + list.join(',') + ']' : String(ref)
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

    /** Snapshot stored by the Host: explicit marks + rule data of the edited state (never the original fence). */
    function makeSnapshot(baseModel, editor, displayModel, purpose) {
      const colorNameByKey = new Map(baseModel.colorOptions.map((option) => [option.key, option.name]))
      const values = {}
      Object.keys(editor.values).sort().forEach((cell) => { values[cell] = editor.values[cell] })
      const givenSource = baseModel.givens instanceof Map ? baseModel.givens : new Map(Object.entries(baseModel.givens || {}))
      const givens = {}
      ;[...givenSource.keys()].sort().forEach((cell) => { if (cell in editor.values) givens[cell] = editor.values[cell] })
      let valuesText = ''
      for (let i = 0; i < 81; i += 1) valuesText += editor.values[cellKey(Math.floor(i / 9), i % 9)] !== undefined ? String(editor.values[cellKey(Math.floor(i / 9), i % 9)]) : '0'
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
        ;(colorGroups[name] || (colorGroups[name] = [])).push(cell)
      })
      const fillsText = []
      for (let r = 0; r < 9; r += 1) fillsText.push(editor.fills.slice(r * 9, r * 9 + 9).map((label) => label || '.').join(''))
      const snapshot = {
        schema: 'sudoku-board/snapshot@1',
        puzzle: baseModel.id,
        stateId: displayModel.state.stateId,
        tag: displayModel.state.tag,
        ref: tagRefFor(baseModel.id, displayModel.state.stateId, purpose),
        purpose,
        summary: displayModel.state.summary,
        originalTag: baseModel.state.tag,
        edited: displayModel.state.stateId !== baseModel.state.stateId,
        newCells: Object.keys(editor.fresh).filter((cell) => cell in editor.values && !Object.prototype.hasOwnProperty.call(givens, cell)).sort(),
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
      if (baseModel.variant) snapshot.variant = baseModel.variant
      if (Object.keys(givens).length > 0) snapshot.givens = givens
      const links = cloneLinks(editor.links)
      if (links.length > 0) snapshot.links = links
      const candColors = cloneCandColors(editor.candColors)
      if (countCandColors(candColors) > 0) snapshot.candColors = candColors
      const twoNets = cloneTwoNets(editor.twoNets)
      if (Object.keys(twoNets).length > 0) snapshot.twoNets = twoNets
      const als = cloneAls(editor.als)
      if (als.length > 0) snapshot.als = als
      const baseAnnot = annotationsSignature({ links: baseModel.links, candColors: baseModel.candColors, twoNets: baseModel.twoNets, als: baseModel.als })
      if (snapshot.edited === false && annotationsSignature(editor) !== baseAnnot) snapshot.edited = true
      return snapshot
    }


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


    function renderClues(model, geo, nodes, theme) {
      if (model.clues === null) return
      const t = theme || LIGHT_THEME
      const { sides, second, hot } = model.clues
      const pos = (side, i, main) => {
        if (side === 'top') return { x: cellX(geo, i), y: main ? geo.topMain : geo.topSecond }
        if (side === 'bottom') return { x: cellX(geo, i), y: main ? geo.bottomMain : geo.bottomSecond }
        if (side === 'left') return { x: main ? geo.leftMain : geo.leftSecond, y: cellY(geo, i) }
        return { x: main ? geo.rightMain : geo.rightSecond, y: cellY(geo, i) }
      }
      SIDES.forEach((side) => {
        sides[side].forEach((value, i) => {
          if (value === null) return
          const p = pos(side, i, true)
          const isHot = hot.has(side + ':' + String(i + 1))
          nodes.push(h('text', { key: 'clue:' + side + ':' + String(i + 1), x: p.x, y: p.y, textAnchor: 'middle', dominantBaseline: 'central', fontSize: isHot ? 23 : 20, fontWeight: isHot ? 800 : 600, fill: isHot ? t.clueHot : t.clue }, String(value)))
        })
        Object.keys(second[side]).forEach((indexKey) => {
          const i = Number(indexKey) - 1
          const p = pos(side, i, false)
          nodes.push(h('text', { key: 'clue2:' + side + ':' + indexKey, x: p.x, y: p.y, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 19, fontWeight: 600, fill: t.secondClue }, String(second[side][indexKey])))
        })
      })
    }

    function renderBoardSvg(model, options) {
      const opts = options || {}
      const theme = opts.theme || (opts.dark ? DARK_THEME : LIGHT_THEME)
      const dark = Boolean(theme.dark)
      const interactive = typeof opts.onSelectCell === 'function'
      const fit = Boolean(opts.fit)
      const geo = geometry(model.clues !== null)
      const { x0, y0 } = geo
      const cells = []
      const overlay = []
      const cellXY = (key) => { const m = /^r([1-9])c([1-9])$/.exec(key); return m ? { r: Number(m[1]) - 1, c: Number(m[2]) - 1 } : null }
      const cellFills = new Array(81)
      const cellInks = new Array(81)
      for (let i = 0; i < 81; i += 1) {
        cellFills[i] = model.fills[i] === null ? theme.blank : fillForTheme(model.fills[i], dark)
        cellInks[i] = inkForFill(cellFills[i], theme)
      }
      const hlRaw = Number(opts.highlightDigit)
      const hlDigit = Number.isInteger(hlRaw) && hlRaw >= 1 && hlRaw <= 9 ? hlRaw : 0
      const hlXY = opts.highlightDigit === 'xy'
      const hlXYCells = new Set()
      const hlValueCells = []
      // Highlight digit: tint every cell that contains it as a placed value or candidate.
      // (Paths, not <rect>, so the 81-fill / frame / outline rect accounting stays intact.)
      if (hlDigit) {
        for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
          const cell = cellKey(r, c)
          const entry = model.values.get(cell)
          const asValue = Boolean(entry && Number(entry.digit) === hlDigit)
          const asCand = !entry && model.candidates.has(cell) && model.candidates.get(cell).indexOf(hlDigit) >= 0
          if (!asValue && !asCand) continue
          if (asValue) hlValueCells.push(cell)
          overlay.push(h('path', {
            key: 'hl:' + cell, 'data-sb-highlight': asValue ? 'value' : 'candidate', 'data-sb-highlight-cell': cell, 'data-sb-highlight-digit': String(hlDigit),
            d: 'M' + (x0 + c * CELL) + ' ' + (y0 + r * CELL) + 'h' + CELL + 'v' + CELL + 'h' + (-CELL) + 'Z',
            fill: theme.highlightFill, stroke: 'none',
          }))
        }
      }
      // XY highlight: tint every unfilled cell whose current candidate count is exactly 2
      // (bivalue / XY cells); its two candidate glyphs also use the accent colour.
      if (hlXY) {
        model.candidates.forEach((digits, key) => {
          if (model.values.has(key) || !Array.isArray(digits) || digits.length !== 2) return
          const pos = cellXY(key)
          if (!pos) return
          hlXYCells.add(key)
          overlay.push(h('path', {
            key: 'hlxy:' + key, 'data-sb-highlight': 'xy', 'data-sb-highlight-cell': key, 'data-sb-highlight-xy': 'true',
            d: 'M' + (x0 + pos.c * CELL) + ' ' + (y0 + pos.r * CELL) + 'h' + CELL + 'v' + CELL + 'h' + (-CELL) + 'Z',
            fill: theme.highlightFill, stroke: 'none',
          }))
        })
      }

      // 双值格白底方框 is a candidate COLOUR ('white' in editor.candColors), applied by
      // the 候选色 toolbar's 双值 action for bi-local candidates. Rendering is purely
      // per-candidate: any candidate coloured 'white' gets a white background box behind
      // its glyph (dark ink, readable in both themes); the cell itself is not filled.
      // White boxes are independent of the 高亮 state (digit/XY) and persist with candColors.

      // clickable cell fills
      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          const cell = cellKey(r, c)
          const props = { key: 'fill:' + r + ':' + c, x: x0 + c * CELL, y: y0 + r * CELL, width: CELL, height: CELL, fill: cellFills[r * 9 + c] }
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
        overlay.push(h('line', { key: 'gv:' + i, x1: x0 + i * CELL, y1: y0, x2: x0 + i * CELL, y2: y0 + GRID, stroke: theme.grid, strokeWidth: 1 }))
        overlay.push(h('line', { key: 'gh:' + i, x1: x0, y1: y0 + i * CELL, x2: x0 + GRID, y2: y0 + i * CELL, stroke: theme.grid, strokeWidth: 1 }))
      }

      // classic Sudoku: fixed 3×3 box dividers (rendered, not editable region borders)
      if (model.variant === 'classic') {
        const boxStroke = theme.box || theme.outline
        for (const i of [3, 6]) {
          overlay.push(h('line', { key: 'box:v:' + i, 'data-sb-box': 'v' + i, x1: x0 + i * CELL, y1: y0, x2: x0 + i * CELL, y2: y0 + GRID, stroke: boxStroke, strokeWidth: 2.2 }))
          overlay.push(h('line', { key: 'box:h:' + i, 'data-sb-box': 'h' + i, x1: x0, y1: y0 + i * CELL, x2: x0 + GRID, y2: y0 + i * CELL, stroke: boxStroke, strokeWidth: 2.2 }))
        }
      }

      // borders: side-by-side cells share a vertical edge, stacked cells a horizontal one
      const borderStroke = strongForTheme(model.borderColor, dark)
      model.borders.forEach((e, key) => {
        const vertical = e.r1 === e.r2
        const a = vertical ? x0 + Math.max(e.c1, e.c2) * CELL : x0 + e.c1 * CELL
        const b = vertical ? y0 + e.r1 * CELL : y0 + Math.max(e.r1, e.r2) * CELL
        overlay.push(h('line', { key: 'border:' + key, 'data-sb-border': key, x1: a, y1: b, x2: vertical ? a : x0 + (e.c1 + 1) * CELL, y2: vertical ? y0 + (e.r1 + 1) * CELL : b, stroke: borderStroke, strokeWidth: 4.6, strokeLinecap: 'round' }))
      })

      // frames around cell groups
      model.frames.forEach((f, index) => {
        overlay.push(h('rect', { key: 'frame:' + index, x: x0 + f.minC * CELL + f.inset, y: y0 + f.minR * CELL + f.inset, width: (f.maxC - f.minC + 1) * CELL - 2 * f.inset, height: (f.maxR - f.minR + 1) * CELL - 2 * f.inset, rx: 10, fill: 'none', stroke: strongForTheme(f.color, dark), strokeWidth: 3.2 }))
      })

      // placed digits
      const dim = { textAnchor: 'middle', dominantBaseline: 'central' }
      model.values.forEach((entry, key) => {
        const pos = cellXY(key)
        if (!pos) return
        const ink = cellInks[pos.r * 9 + pos.c]
        const userEntry = !entry.isGiven && (entry.isNew || model.variant === 'classic')
        overlay.push(entry.isGiven
          ? h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, 'data-sb-given': '', x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 38, fontWeight: 800, fill: ink.digit }, dim), String(entry.digit))
          : userEntry
            ? h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, ...(entry.isNew ? { 'data-sb-new': '' } : { 'data-sb-user': '' }), x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 38, fontWeight: 800, fill: ink.accent, stroke: ink.newStroke, strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round' }, dim), String(entry.digit))
            : h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 37, fontWeight: 700, fill: ink.digit }, dim), String(entry.digit)))
      })

      // candidates: 3×3 digit table per cell; framed cells use a tighter box
      const framed = new Set()
      model.frames.forEach((f) => { for (let r = f.minR; r <= f.maxR; r += 1) for (let c = f.minC; c <= f.maxC; c += 1) framed.add(cellKey(r, c)) })

      // ALS XY-Wing notation (`als`) — background part: group cell tint, rounded outline
      // and big translucent A/B/C watermark. Drawn before the candidate digits so the
      // numbers stay readable on top; pure annotation (no cell fill / state hash change).
      const alsList = Array.isArray(model.als) ? model.als : []
      const alsCandPoint = (cell, digit) => {
        const pos = cellXY(cell)
        if (!pos) return null
        const tight = framed.has(cell)
        const inset = tight ? 9 : 0
        const box = CELL - 2 * inset
        const d = Number(digit)
        return { x: x0 + pos.c * CELL + inset + (((d - 1) % 3) + 0.5) * (box / 3), y: y0 + pos.r * CELL + inset + (Math.floor((d - 1) / 3) + 0.5) * (box / 3) }
      }
      const alsRoundRect = (x, y, w, h, r) => 'M' + (x + r) + ' ' + y + 'h' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + (-r) + ' ' + r + 'h' + (-(w - 2 * r)) + 'a' + r + ' ' + r + ' 0 0 1 ' + (-r) + ' ' + (-r) + 'v' + (-(h - 2 * r)) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + (-r) + 'Z'
      alsList.forEach((notation, ai) => {
        if (!notation || !notation.groups) return
        for (const gid of ALS_GROUP_IDS) {
          const group = notation.groups[gid]
          if (!group) continue
          const color = alsRoleColor(gid, dark)
          for (const cell of group.cells) {
            if (!cellFromKey(cell) || model.values.has(cell)) continue
            const pos = cellXY(cell)
            if (!pos) continue
            const gx = x0 + pos.c * CELL
            const gy = y0 + pos.r * CELL
            overlay.push(h('path', {
              key: 'als:cell:' + ai + ':' + cell, 'data-sb-als-group': gid, 'data-sb-als-cell': cell, 'data-sb-als-notation': String(ai),
              d: alsRoundRect(gx + 2.4, gy + 2.4, CELL - 4.8, CELL - 4.8, 8),
              fill: color, fillOpacity: dark ? 0.17 : 0.11, stroke: color, strokeWidth: 2.4, strokeLinejoin: 'round',
            }))
            overlay.push(h('text', {
              key: 'als:letter:' + ai + ':' + cell, 'data-sb-als-group-label': gid, 'data-sb-als-cell': cell, 'data-sb-als-notation': String(ai),
              x: gx + CELL / 2, y: gy + CELL / 2 + 1, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 32, fontWeight: 900,
              fill: color, opacity: dark ? 0.30 : 0.22, style: { pointerEvents: 'none', userSelect: 'none' },
            }, gid))
          }
        }
      })
      // Candidate colours = manual candColors + derived 双色 network overlay. Networks are
      // recomputed from the CURRENT candidates for every render (reactive), override
      // manual colours inside the network, and keep everything outside untouched.
      const baseCandColors = opts.candColors !== undefined ? opts.candColors : (model.candColors && typeof model.candColors === 'object' ? model.candColors : null)
      const twoNetsInput = opts.twoNets !== undefined ? opts.twoNets : (model.twoNets !== undefined ? model.twoNets : null)
      const twoResolved = twoNetsInput && typeof twoNetsInput === 'object' ? resolveTwoColorLayers(model, twoNetsInput, baseCandColors || {}) : null
      const candColorMap = twoResolved ? twoResolved.colors : baseCandColors
      const twoOwnerMap = twoResolved && Object.keys(twoResolved.owner).length > 0 ? twoResolved.owner : null
      const candHit = typeof opts.onSelectCandidate === 'function' ? opts.onSelectCandidate : null
      model.candidates.forEach((digits, key) => {
        if (model.values.has(key)) return
        const pos = cellXY(key)
        if (!pos) return
        const ink = cellInks[pos.r * 9 + pos.c]
        const tight = framed.has(key)
        const inset = tight ? 9 : 0
        const box = CELL - 2 * inset
        const slotW = box / 3
        digits.forEach((digit) => {
          const sr = Math.floor((digit - 1) / 3)
          const sc = (digit - 1) % 3
          const cx = x0 + pos.c * CELL + inset + (sc + 0.5) * slotW
          const cy = y0 + pos.r * CELL + inset + (sr + 0.5) * slotW
          const colorName = candColorMap ? candColorAt(candColorMap, key, digit) : ''
          const whiteColor = colorName === 'white'
          const twoNetId = twoOwnerMap ? (twoOwnerMap[key + ':' + digit] || '') : ''
          // Candidate colouring = a small box with a BACKGROUND colour behind the digit:
          // white for 双值格 (bi-local), the palette colour for blue..lime, and blue/red for
          // 强关系双色. Unknown names fall back to the legacy coloured-ink rendering.
          const boxHex = colorName ? (whiteColor ? '#ffffff' : (SOFT[colorName] || null)) : null
          const boxed = Boolean(boxHex)
          const colored = colorName && !whiteColor && !boxed && CAND_COLOR_INKS[colorName] ? CAND_COLOR_INKS[colorName] : null
          const hlMatch = hlDigit === digit || hlXYCells.has(key)
          const hlStroke = dark ? '#93c5fd' : '#0b4fbd'
          const boxFill = boxed ? (whiteColor ? '#ffffff' : fillForTheme(boxHex, dark)) : null
          const boxStroke = boxed ? (hlMatch ? hlStroke : whiteColor ? (dark ? 'rgba(15,21,29,.32)' : 'rgba(22,34,54,.42)') : (dark ? 'rgba(255,255,255,.22)' : 'rgba(22,34,54,.35)')) : null
          // Glyph stays readable on the box: dark ink on light boxes, light ink on dark
          // theme boxes; a highlighted boxed candidate keeps that ink and gets an accent
          // border on the box (white box + highlight: dark accent glyph as before).
          const fill = boxed
            ? (whiteColor ? (hlMatch ? (dark ? '#0b4fbd' : theme.accent) : '#16202c') : (dark ? '#f8fafc' : '#16202c'))
            : hlMatch ? theme.accent : colored ? colored[dark ? 1 : 0] : ink.candidate
          const textProps = { key: 'cand:' + key + ':' + digit, 'data-sb-candidate': key + ':' + digit, x: cx, y: cy, textAnchor: 'middle', dominantBaseline: 'central', fontSize: tight ? 13.5 : 16, fontWeight: hlMatch || boxed || colored ? 800 : 700, fill }
          if (colorName) { textProps['data-sb-cand-color'] = colorName }
          if (twoNetId) { textProps['data-sb-two-net'] = twoNetId; textProps['data-sb-two-color'] = colorName }
          if (boxed) {
            // Small rounded background-colour box behind this candidate digit.
            const boxSize = Math.max(13, Math.min(slotW - 1.5, 22))
            if (whiteColor) textProps['data-sb-bilocal'] = key + ':' + digit
            const rectProps = {
              key: 'candbox:' + key + ':' + digit, 'data-sb-cand-box': key + ':' + digit, 'data-sb-cand-box-color': colorName,
              x: cx - boxSize / 2, y: cy - boxSize / 2, width: boxSize, height: boxSize,
              rx: Math.min(5, boxSize * 0.27), fill: boxFill, stroke: boxStroke, strokeWidth: hlMatch ? 1.8 : 1.1,
            }
            if (whiteColor) rectProps['data-sb-bilocal-box'] = key + ':' + digit
            if (twoNetId) { rectProps['data-sb-two-net'] = twoNetId; rectProps['data-sb-two-color'] = colorName }
            overlay.push(h('rect', rectProps))
          }
          overlay.push(h('text', textProps, String(digit)))
          if (candHit) {
            // Full 1/3-cell quadrant per candidate: maximal touch target without overlap (one slot each).
            const hit = Math.max(8, slotW)
            overlay.push(h('rect', {
              key: 'candhit:' + key + ':' + digit, 'data-sb-candidate-hit': key + ':' + digit, 'data-sb-candidate-hit-cell': key, 'data-sb-candidate-hit-digit': String(digit),
              x: cx - hit / 2, y: cy - hit / 2, width: hit, height: hit, rx: 5,
              fill: 'transparent', stroke: 'none', pointerEvents: 'all', style: { cursor: 'pointer' },
              onClick: (event) => { if (event && typeof event.stopPropagation === 'function') event.stopPropagation(); candHit(key, digit, event) },
            }))
          }
        })
      })


      // ALS XY-Wing notation (`als`) — foreground part: RC candidate boxes + X/Y tags,
      // Z candidate boxes + Z tags, target cell frame, and struck (or ghost) target digits.
      alsList.forEach((notation, ai) => {
        if (!notation || !notation.groups) return
        const groups = notation.groups
        const rcColor = alsRoleColor('rc', dark)
        for (const rc of (Array.isArray(notation.rc) ? notation.rc : [])) {
          for (const gid of (rc.between || [])) {
            const group = groups[gid]
            if (!group) continue
            for (const cell of group.cells) {
              const list = model.candidates.get(cell)
              if (!list || !list.includes(rc.digit)) continue
              const pt = alsCandPoint(cell, rc.digit)
              if (!pt) continue
              const cand = cell + ':' + String(rc.digit)
              overlay.push(h('path', {
                key: 'als:rc:' + ai + ':' + rc.id + ':' + cand, 'data-sb-als-rc': rc.id, 'data-sb-als-rc-candidate': cand, 'data-sb-als-rc-group': gid, 'data-sb-als-notation': String(ai),
                d: alsRoundRect(pt.x - 11, pt.y - 11, 22, 22, 6), fill: rcColor, fillOpacity: dark ? 0.22 : 0.16, stroke: rcColor, strokeWidth: 2.3, strokeLinejoin: 'round',
              }))
              // solid gold X/Y badge overlapping the box's top-right corner: legible at card + sidebar sizes
              overlay.push(h('path', {
                key: 'als:rcbadge:' + ai + ':' + rc.id + ':' + cand, 'data-sb-als-rc-tag': rc.id, 'data-sb-als-rc-candidate': cand, 'data-sb-als-notation': String(ai),
                d: alsRoundRect(pt.x + 3.4, pt.y - 14.6, 11.6, 11.6, 3.6), fill: rcColor, stroke: theme.boardBg || '#ffffff', strokeWidth: 1.2,
              }))
              overlay.push(h('text', {
                key: 'als:rctag:' + ai + ':' + rc.id + ':' + cand, 'data-sb-als-rc-tag-text': rc.id, x: pt.x + 9.2, y: pt.y - 8.8, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 8.8, fontWeight: 900, fill: '#ffffff', style: { pointerEvents: 'none', userSelect: 'none' },
              }, rc.id))
            }
          }
        }
        const zColor = alsRoleColor('z', dark)
        const zSet = new Set(Array.isArray(notation.z) ? notation.z : [])
        for (const gid of ['A', 'B']) {
          const group = groups[gid]
          if (!group) continue
          for (const cell of group.cells) {
            const list = model.candidates.get(cell) || []
            for (const digit of list) {
              if (!zSet.has(digit)) continue
              const pt = alsCandPoint(cell, digit)
              if (!pt) continue
              const cand = cell + ':' + String(digit)
              overlay.push(h('path', {
                key: 'als:z:' + ai + ':' + cand, 'data-sb-als-z': String(digit), 'data-sb-als-z-candidate': cand, 'data-sb-als-z-group': gid, 'data-sb-als-notation': String(ai),
                d: alsRoundRect(pt.x - 10, pt.y - 10, 20, 20, 5.2), fill: zColor, fillOpacity: dark ? 0.24 : 0.13, stroke: zColor, strokeWidth: 2.2, strokeLinejoin: 'round',
              }))
            }
          }
        }
        const targetColor = alsRoleColor('target', dark)
        for (const target of (Array.isArray(notation.targets) ? notation.targets : [])) {
          const pos = cellXY(target.cell)
          if (!pos) continue
          const gx = x0 + pos.c * CELL
          const gy = y0 + pos.r * CELL
          overlay.push(h('path', {
            key: 'als:target:' + ai + ':' + target.cell, 'data-sb-als-target': target.cell, 'data-sb-als-notation': String(ai),
            d: alsRoundRect(gx + 2, gy + 2, CELL - 4, CELL - 4, 8), fill: targetColor, fillOpacity: dark ? 0.14 : 0.07, stroke: targetColor, strokeWidth: 3, strokeLinejoin: 'round',
          }))
          for (const digit of (target.digits || [])) {
            const pt = alsCandPoint(target.cell, digit)
            if (!pt) continue
            const list = model.candidates.get(target.cell) || []
            const present = list.includes(digit)
            const outerKey = 'als:targetdigit:' + ai + ':' + target.cell + ':' + digit
            overlay.push(h('path', {
              key: outerKey, 'data-sb-als-target-digit': String(digit), 'data-sb-als-target-state': present ? 'present' : 'ghost', 'data-sb-als-target-cell': target.cell, 'data-sb-als-notation': String(ai),
              d: alsRoundRect(pt.x - 10, pt.y - 10, 20, 20, 5.2),
              fill: targetColor, fillOpacity: present ? (dark ? 0.30 : 0.22) : (dark ? 0.10 : 0.06), stroke: targetColor, strokeWidth: present ? 2.6 : 2.1,
              strokeDasharray: present ? undefined : '3.5 2.5', strokeLinejoin: 'round',
            }))
            if (present) {
              overlay.push(h('text', {
                key: 'als:targetglyph:' + ai + ':' + target.cell + ':' + digit, 'data-sb-als-target-glyph': String(digit), x: pt.x, y: pt.y, textAnchor: 'middle', dominantBaseline: 'central',
                fontSize: 16, fontWeight: 900, fill: targetColor, style: { pointerEvents: 'none', userSelect: 'none' },
              }, String(digit)))
            } else {
              overlay.push(h('text', {
                key: 'als:targetghost:' + ai + ':' + target.cell + ':' + digit, 'data-sb-als-target-ghost': String(digit), x: pt.x, y: pt.y, textAnchor: 'middle', dominantBaseline: 'central',
                fontSize: 15, fontWeight: 800, fill: targetColor, opacity: dark ? 0.78 : 0.68, style: { pointerEvents: 'none', userSelect: 'none' },
              }, String(digit)))
            }
            overlay.push(h('line', {
              key: 'als:targetstrike:' + ai + ':' + target.cell + ':' + digit, 'data-sb-als-target-strike': target.cell + ':' + digit,
              x1: pt.x - 5.8, y1: pt.y - 5.8, x2: pt.x + 5.8, y2: pt.y + 5.8, stroke: targetColor, strokeWidth: present ? 2.6 : 2.2, strokeLinecap: 'round', opacity: present ? 0.95 : 0.72,
            }))
          }
        }
      })

      // Candidate links: strong = solid blue thick; weak = dashed orange. Endpoints can be
      // same-digit peers/conjugates in different cells, or two different digits in one cell.
      const linkList = Array.isArray(opts.links) ? opts.links : []
      const candPoint = (cell, digit) => {
        const pos = cellXY(cell)
        if (!pos) return null
        const tight = framed.has(cell)
        const inset = tight ? 9 : 0
        const box = CELL - 2 * inset
        return { x: x0 + pos.c * CELL + inset + (((digit - 1) % 3) + 0.5) * (box / 3), y: y0 + pos.r * CELL + inset + (Math.floor((digit - 1) / 3) + 0.5) * (box / 3) }
      }
      linkList.forEach((link, linkIndex) => {
        if (!link || !link.from || !link.to) return
        const cellA = link.from.cell
        const cellB = link.to.cell
        const digitA = Number(link.from.digit)
        const digitB = Number(link.to.digit)
        if (!cellFromKey(cellA) || !cellFromKey(cellB) || !Number.isInteger(digitA) || digitA < 1 || digitA > 9 || !Number.isInteger(digitB) || digitB < 1 || digitB > 9) return
        if (model.values.has(cellA) || model.values.has(cellB)) return
        if (!model.candidates.has(cellA) || !model.candidates.get(cellA).includes(digitA)) return
        if (!model.candidates.has(cellB) || !model.candidates.get(cellB).includes(digitB)) return
        const a = candPoint(cellA, digitA)
        const b = candPoint(cellB, digitB)
        if (!a || !b) return
        const strong = link.kind === 'strong'
        const stroke = strong ? theme.accent : theme.linkWeak
        const fromId = cellA + ':' + String(digitA)
        const toId = cellB + ':' + String(digitB)
        const linkKey = fromId + '-' + toId
        // Auto shape: same-cell links (candidates of one 3×3 mini-grid, often only ~20px
        // apart) are drawn as an ARC bowing away from the cell centre; very short cross-cell
        // links (< 48px) also arc; normal cross-cell links stay straight. The arc's bulge
        // grows with distance (clamped 16..24) and never leaves the board canvas.
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const sameCell = cellA === cellB
        const useArc = sameCell || len < 48
        let d = 'M' + a.x.toFixed(2) + ' ' + a.y.toFixed(2) + 'L' + b.x.toFixed(2) + ' ' + b.y.toFixed(2)
        if (useArc) {
          const posA = cellXY(cellA)
          const posB = cellXY(cellB)
          const refX = sameCell ? x0 + (posA.c + 0.5) * CELL : x0 + (posA.c + posB.c + 1) * CELL / 2
          const refY = sameCell ? y0 + (posA.r + 0.5) * CELL : y0 + (posA.r + posB.r + 1) * CELL / 2
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2
          let nx = -(b.y - a.y) / len
          let ny = (b.x - a.x) / len
          if ((mx - refX) * nx + (my - refY) * ny < 0) { nx = -nx; ny = -ny }
          const bulge = Math.max(16, Math.min(24, len * 0.9))
          d = 'M' + a.x.toFixed(2) + ' ' + a.y.toFixed(2) + 'Q' + (mx + nx * bulge).toFixed(2) + ' ' + (my + ny * bulge).toFixed(2) + ' ' + b.x.toFixed(2) + ' ' + b.y.toFixed(2)
        }
        overlay.push(h('path', {
          key: 'link:' + linkIndex, 'data-sb-link': linkKey, 'data-sb-link-kind': strong ? 'strong' : 'weak', 'data-sb-link-from': fromId, 'data-sb-link-to': toId, 'data-sb-link-shape': useArc ? 'arc' : 'line',
          d, fill: 'none', stroke, strokeWidth: strong ? 3.2 : 2.3, strokeLinecap: 'round', strokeDasharray: strong ? undefined : '6 5', opacity: 0.94,
        }))
        ;[[a.x, a.y], [b.x, b.y]].forEach((pt, pointIndex) => {
          overlay.push(h('circle', { key: 'linkdot:' + linkIndex + ':' + pointIndex, 'data-sb-link-dot': linkKey, cx: pt[0].toFixed(2), cy: pt[1].toFixed(2), r: 3.4, fill: stroke, stroke: theme.boardBg, strokeWidth: 1.2 }))
        })
      })
      // Link source marker: ring around the candidate waiting for its partner.
      const lsrc = opts.linkSource
      if (lsrc && typeof lsrc === 'object' && cellFromKey(lsrc.cell) && Number.isInteger(Number(lsrc.digit)) && Number(lsrc.digit) >= 1 && Number(lsrc.digit) <= 9) {
        const sDigit = Number(lsrc.digit)
        const sPoint = candPoint(lsrc.cell, sDigit)
        if (sPoint && model.candidates.has(lsrc.cell) && model.candidates.get(lsrc.cell).includes(sDigit)) {
          overlay.push(h('circle', { key: 'linksrc', 'data-sb-link-source': lsrc.cell + ':' + String(sDigit), cx: sPoint.x.toFixed(2), cy: sPoint.y.toFixed(2), r: 8.6, fill: 'none', stroke: theme.accent, strokeWidth: 2.4 }))
        }
      }

      // XY cells also get the crisp accent ring so the bivalue pattern stands out.
      hlXYCells.forEach((cell) => {
        const pos = cellXY(cell)
        if (!pos) return
        overlay.push(h('path', {
          key: 'hlxyring:' + cell, 'data-sb-highlight-ring': cell, 'data-sb-highlight-xy': 'true',
          d: 'M' + (x0 + pos.c * CELL + 2) + ' ' + (y0 + pos.r * CELL + 2) + 'h' + (CELL - 4) + 'v' + (CELL - 4) + 'h' + (-(CELL - 4)) + 'Z',
          fill: 'none', stroke: theme.accent, strokeWidth: 2.8, strokeLinejoin: 'round',
        }))
      })

      // Highlight-digit values also get a crisp accent ring above candidates.
      hlValueCells.forEach((cell) => {
        const pos = cellXY(cell)
        if (!pos) return
        overlay.push(h('path', {
          key: 'hlring:' + cell, 'data-sb-highlight-ring': cell, 'data-sb-highlight-digit': String(hlDigit),
          d: 'M' + (x0 + pos.c * CELL + 2) + ' ' + (y0 + pos.r * CELL + 2) + 'h' + (CELL - 4) + 'v' + (CELL - 4) + 'h' + (-(CELL - 4)) + 'Z',
          fill: 'none', stroke: theme.accent, strokeWidth: 2.8, strokeLinejoin: 'round',
        }))
      })

      renderClues(model, geo, overlay, theme)
      overlay.push(h('rect', { key: 'outline', x: x0, y: y0, width: GRID, height: GRID, fill: 'none', stroke: theme.outline, strokeWidth: 3 }))

      // selected cell(s): the last cell is primary (no fill); extras get a light accent fill
      const selectedList = Array.isArray(opts.selectedCells) ? opts.selectedCells : (opts.selectedCell ? [opts.selectedCell] : [])
      selectedList.forEach((cell, i) => {
        const idx = cellIndexOf(cell)
        if (idx < 0) return
        const r = Math.floor(idx / 9)
        const c = idx % 9
        const primary = i === selectedList.length - 1
        overlay.push(h('rect', { key: 'selection:' + cell, 'data-sb-selection': '', 'data-sb-selection-cell': cell, 'data-sb-selection-primary': primary ? '' : undefined, x: x0 + c * CELL + 1.5, y: y0 + r * CELL + 1.5, width: CELL - 3, height: CELL - 3, rx: 5, fill: primary ? 'none' : theme.selectionFill, stroke: theme.accent, strokeWidth: 3.2 }))
      })

      const label = model.alt || model.title || '数独盘面 / Sudoku board'
      return h('svg', {
        viewBox: '0 0 ' + geo.width + ' ' + geo.height, width: '100%', height: fit ? '100%' : undefined,
        preserveAspectRatio: fit ? 'xMidYMid meet' : undefined, role: 'img', 'aria-label': label, 'data-sb-svg': '',
        style: { display: 'block', width: '100%', height: fit ? '100%' : 'auto', fontFamily: 'inherit', touchAction: opts.touchAction || 'manipulation' },
      }, h('title', { key: 'title' }, label), h('g', { key: 'cells' }, cells), h('g', { key: 'overlay', pointerEvents: 'none' }, overlay))
    }

    function renderLegendItem(item, index, theme) {
      const t = theme || LIGHT_THEME
      const dark = Boolean(t.dark)
      const box = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--sb-control-bg, #ffffff)', border: '1px solid var(--sb-swatch-border)', borderRadius: '4px' }
      let swatch
      if (item.kind === 'fill') swatch = h('span', { key: 'sw', style: { flex: '0 0 14px', width: '14px', height: '14px', borderRadius: '4px', background: fillForTheme(item.color, dark), border: '1px solid var(--sb-swatch-border)', display: 'inline-block' } })
      else if (item.kind === 'line') swatch = h('span', { key: 'sw', style: Object.assign({ flex: '0 0 18px', width: '18px', height: '14px' }, box) }, h('span', { style: { width: '12px', height: '0', borderTop: '4px solid ' + strongForTheme(item.color, dark), display: 'block' } }))
      else swatch = h('span', { key: 'sw', style: Object.assign({ flex: '0 0 16px', width: '16px', height: '16px' }, box) }, h('span', { style: { width: '10px', height: '10px', borderRadius: '2px', border: '2.5px solid ' + strongForTheme(item.color, dark), display: 'block', boxSizing: 'border-box' } }))
      return h('span', { key: 'legend:' + index, style: { display: 'inline-flex', alignItems: 'center', gap: '7px', maxWidth: '100%' } }, swatch, h('span', { style: { overflowWrap: 'anywhere' } }, item.label))
    }

    /**
     * ALS XY-Wing notation legend (under the board). Reads like the HoDoKu step,
     * but with the on-board symbols spelled out:
     *   A/B/C = the three ALS (cells + candidate set); X/Y = restricted commons
     *   (X A–C, Y B–C); Z = common candidates of A∩B; target(s) = cells seeing all
     *   Z in A/B → eliminate. Rows carry data-sb-als-legend-* hooks for tests.
     */
    function renderAlsLegend(als, theme, model) {
      const list = Array.isArray(als) ? als : []
      if (list.length === 0) return null
      const dark = Boolean(theme && theme.dark)
      const box = (color) => ({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '18px', height: '18px', flex: '0 0 18px', borderRadius: '5px', background: color, color: '#ffffff', fontSize: '11px', fontWeight: 900, lineHeight: 1 })
      const chipText = { overflowWrap: 'anywhere' }
      const rows = []
      list.forEach((n, ai) => {
        if (!n || !n.groups) return
        const groupChips = ALS_GROUP_IDS.map((gid) => {
          const g = n.groups[gid]
          if (!g) return null
          const color = alsRoleColor(gid, dark)
          return h('span', { key: 'alsg:' + ai + ':' + gid, 'data-sb-als-legend-group': gid, style: { display: 'inline-flex', alignItems: 'center', gap: '5px', maxWidth: '100%' } },
            h('span', { style: box(color) }, gid),
            h('span', { style: chipText }, h('b', null, gid + ' '), compactCells(g.cells) + ' {' + g.digits.join('') + '}'))
        })
        rows.push(h('div', { key: 'alsgrow:' + ai, 'data-sb-als-legend-row': 'groups', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px 12px' } },
          h('span', { 'data-sb-als-legend-title': '', style: { fontWeight: 800, color: TEXT_PRIMARY, letterSpacing: '0.01em' } }, 'ALS XY-Wing'),
          ...groupChips))
        const rcChips = (n.rc || []).map((rc) => {
          const wing = rc.id === 'X' ? 'A' : 'B'
          const color = alsRoleColor('rc', dark)
          const occA = alsOccurrenceCells(n, wing, rc.digit, model)
          const occC = alsOccurrenceCells(n, 'C', rc.digit, model)
          return h('span', { key: 'alsrc:' + ai + ':' + rc.id, 'data-sb-als-legend-rc': rc.id, style: { display: 'inline-flex', alignItems: 'center', gap: '5px', maxWidth: '100%' } },
            h('span', { style: Object.assign(box('transparent'), { border: '2px solid ' + color, color, boxSizing: 'border-box' }) }, rc.id),
            h('span', { style: chipText }, h('b', null, rc.id + '=' + String(rc.digit)), ' ' + wing + '–C 受限公共候选（' + occA.join(',') + ' ↔ ' + occC.join(',') + '）'))
        })
        const zColor = alsRoleColor('z', dark)
        const targetColor = alsRoleColor('target', dark)
        const targetCells = (n.targets || []).map((t) => t.cell)
        const zChip = h('span', { key: 'alsz:' + ai, 'data-sb-als-legend-z': '', style: { display: 'inline-flex', alignItems: 'center', gap: '5px', maxWidth: '100%' } },
          h('span', { style: Object.assign(box('transparent'), { border: '2px solid ' + zColor, color: zColor, boxSizing: 'border-box' }) }, 'Z'),
          h('span', { style: chipText }, h('b', null, 'Z=' + (n.z || []).join(',')), ' 红框 · A∩B 公共候选（' + targetCells.join('、') + ' 看见 A/B 中全部 Z）'))
        const elims = alsEliminationPairs(n).map((e) => e.cell + ':' + String(e.digit))
        const targetChip = h('span', { key: 'alst:' + ai, 'data-sb-als-legend-target': '', style: { display: 'inline-flex', alignItems: 'center', gap: '5px', maxWidth: '100%' } },
          h('span', { style: Object.assign(box(targetColor), { width: 'auto', padding: '0 6px', flex: '0 0 auto' }) }, '⇒'),
          h('span', { style: chipText }, h('b', null, '删 ' + elims.join('、'))))
        rows.push(h('div', { key: 'alsrow:' + ai, 'data-sb-als-legend-row': 'links', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px 12px' } }, ...rcChips, zChip, targetChip))
        const xd = (n.rc || []).find((r) => r.id === 'X')
        const yd = (n.rc || []).find((r) => r.id === 'Y')
        const xdTxt = xd ? String(xd.digit) : 'X'
        const ydTxt = yd ? String(yd.digit) : 'Y'
        rows.push(h('div', { key: 'alswhy:' + ai, 'data-sb-als-legend-why': '', style: { fontSize: '11.5px', opacity: 0.92 } },
          '若 ' + (targetCells.join('、') || '目标格') + ' 的 Z 为真 ⇒ Z 不在 A、B ⇒ A 必含 X（' + xdTxt + '）、B 必含 Y（' + ydTxt + '）⇒ C 同时缺 X、Y（ALS 只能缺 1 个候选）⇒ 矛盾'))
      })
      return h('div', { key: 'als-legend', 'data-sb-als-legend': '', style: { marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12px', lineHeight: 1.5, color: TEXT_SECONDARY, flex: '0 0 auto' } }, ...rows)
    }

    /** Tag action (记录/分析/提示): saves a snapshot, inserts `@id#stateId:purpose` into the composer (falls back to plain text). */

    const TAG_BTN = { borderRadius: '999px', border: '1px solid var(--sb-tag-border)', background: 'var(--sb-tag-bg)', color: 'var(--sb-tag-text)', fontFamily: 'inherit', fontWeight: 650, whiteSpace: 'nowrap' }

    /** One of the three snapshot/tag actions (记录/分析/提示) for the card meta row or the pinned tag bar. */
    function tagButton(purpose, model, opts) {
      const info = PURPOSES[purpose]
      const busy = opts.busy || ''
      const ref = tagRefFor(model.id, model.state.stateId, purpose)
      const variant = opts.variant || 'card'
      const style = Object.assign({}, TAG_BTN, variant === 'pin'
        ? { height: '22px', padding: '0 8px', fontSize: '11.5px', lineHeight: 1, cursor: busy ? 'default' : 'pointer', opacity: busy && busy !== purpose ? 0.5 : 1, touchAction: 'manipulation' }
        : variant === 'sidebar'
          ? { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: opts.large ? '32px' : '24px', padding: opts.large ? '0 14px' : '0 9px', fontSize: opts.large ? '13px' : '11.5px', lineHeight: 1, cursor: busy ? 'default' : 'pointer', opacity: busy && busy !== purpose ? 0.5 : 1, boxSizing: 'border-box', flex: '0 0 auto' }
          : { padding: '1px 8px', fontSize: '11.5px', lineHeight: 1.6, cursor: busy ? 'default' : 'pointer', opacity: busy && busy !== purpose ? 0.5 : 1 })
      const props = {
        key: 'tag-action:' + purpose, type: 'button', disabled: busy !== '', onClick: () => opts.onTag(purpose),
        title: info.hint + (opts.hideRef ? '' : ' → ' + ref), 'aria-label': info.hint + (opts.hideRef ? '' : '，插入 ' + ref), style,
      }
      props[variant === 'pin' ? 'data-sb-pin-action' : 'data-sb-tag-action'] = purpose
      return h('button', props, busy === purpose ? '…' : info.label)
    }

    function renderMetaRow(model, opts) {
      const edited = Boolean(opts.edited)
      const busy = opts.busy || ''
      const feedback = opts.feedback || { text: '', ok: true }
      const hideTag = Boolean(opts.hideTag)
      const large = Boolean(opts.largeButtons)
      const buttons = PURPOSE_KEYS.map((purpose) => tagButton(purpose, model, { variant: hideTag ? 'sidebar' : 'card', large, busy, onTag: opts.onTag, hideRef: hideTag }))
      const tagChip = hideTag ? null : h('span', {
        key: 'tag', title: '当前盘面的内容指纹；编辑后自动更新。点右侧按钮插入 tag 并保存盘面快照',
        style: { display: 'inline-flex', alignItems: 'center', gap: '5px', flex: '0 0 auto', padding: '1px 8px', borderRadius: '999px', background: 'var(--sb-chip-bg)', border: '1px solid var(--sb-chip-border)', color: 'var(--sb-chip-text)', fontWeight: 700, whiteSpace: 'nowrap' },
      }, h('span', { key: 'tagvalue', 'data-sb-tag-value': model.state.tag, style: { fontVariantNumeric: 'tabular-nums', letterSpacing: '.1px' } }, model.state.tag))
      return h('div', {
        key: 'meta', 'data-sb-meta': '', 'data-sb-meta-mode': hideTag ? 'sidebar' : 'card',
        style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 6px', width: '100%', boxSizing: 'border-box', margin: hideTag ? '0 0 5px' : '0 0 9px', padding: hideTag ? (large ? '3px 8px' : '2px 6px') : (large ? '6px 10px' : '5px 8px'), borderRadius: '10px', border: '1px solid var(--sb-toolbar-border)', background: 'var(--sb-toolbar-bg)', color: TEXT_SECONDARY, fontFamily: 'inherit', fontSize: large ? '12.5px' : '12px', fontWeight: 500, lineHeight: 1.5, minWidth: 0 },
      },
      h('span', { key: 'id', 'data-sb-id': '', title: '题目编号', style: { display: 'inline-block', padding: large ? '2px 10px' : '1px 8px', borderRadius: '999px', background: 'var(--sb-chip-bg)', border: '1px solid var(--sb-chip-border)', color: 'var(--sb-chip-text)', fontSize: large ? '13px' : '12px', fontWeight: 750, lineHeight: large ? 1.5 : 1.6, whiteSpace: 'nowrap', flex: '0 0 auto' } }, '编号 ' + model.id),
      h('span', {
        key: 'taggroup', 'data-sb-tag-group': '',
        style: hideTag
          ? { display: 'inline-flex', alignItems: 'center', flexWrap: 'nowrap', gap: large ? '6px' : '4px', justifyContent: 'flex-end', flex: '0 1 auto', marginLeft: 'auto', minWidth: 0 }
          : { display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px', justifyContent: 'flex-end', flex: '1 0 100%', minWidth: 0 },
      },
      edited ? h('span', { key: 'edited', 'data-sb-edited': '', title: '盘面已在本卡中修改过；点「恢复原盘」可还原', style: { display: 'inline-block', padding: large ? '1px 8px' : '0 6px', borderRadius: '999px', background: 'var(--sb-chip-bg)', color: 'var(--sb-chip-text)', fontSize: large ? '12px' : '11px', fontWeight: 700, lineHeight: large ? 1.6 : 1.7, whiteSpace: 'nowrap', flex: '0 0 auto' } }, '已改') : null,
      tagChip, buttons),
      hideTag ? null : h('span', { key: 'feedback', 'data-sb-tag-feedback': '', role: 'status', 'aria-live': 'polite', style: { flex: '1 0 100%', fontSize: '11.5px', lineHeight: 1.4, minHeight: '0', color: feedback.ok ? 'var(--sb-feedback-ok)' : 'var(--sb-feedback-err)' } }, feedback.text))
    }


    const PILL = { borderRadius: '999px', fontFamily: 'inherit', fontWeight: 650, cursor: 'pointer', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }

    function renderEditorToolbar(props) {
      const { editor, selected, mode, edited, resetArmed, colorOptions, onMode, onAction, onReset } = props
      const dark = Boolean(props.dark)
      const sidebar = Boolean(props.sidebarLayout)
      const large = Boolean(props.largeControls)
      const tagFeedback = props.tagFeedback || null
      const classic = Boolean(props.classic)
      // One shared highlight state: 0 = off, 1..9 = highlight that digit,
      // 'xy' = bivalent/bivalue cells (exactly 2 candidates). 双值格 white boxes are
      // NOT a highlight mode: they are the 'white' candidate colour (toggled by the 双值 button next to 多选 / key B).
      const highlightDigit = props.highlightDigit === 'xy' ? 'xy' : (Number(props.highlightDigit) || 0)
      const onHighlight = typeof props.onHighlight === 'function' ? props.onHighlight : () => {}
      const linkKind = props.linkKind === 'strong' || props.linkKind === 'weak' ? props.linkKind : 'auto'
      const linkFrom = props.linkFrom || null
      const linkCount = Array.isArray(props.links) ? props.links.length : 0
      const linksHidden = Boolean(props.linksHidden)
      const onLinkKind = typeof props.onLinkKind === 'function' ? props.onLinkKind : () => {}
      const onClearLinks = typeof props.onClearLinks === 'function' ? props.onClearLinks : () => {}
      const onToggleLinksHidden = typeof props.onToggleLinksHidden === 'function' ? props.onToggleLinksHidden : () => {}
      const linkCanUndo = props.linkCanUndo === undefined ? linkCount > 0 : Boolean(props.linkCanUndo)
      const onUndoLink = typeof props.onUndoLink === 'function' ? props.onUndoLink : () => {}
      const candBrush = typeof props.candBrush === 'string' && props.candBrush !== '' ? props.candBrush : 'blue'
      const candColorCount = Number(props.candColorCount) || 0
      const candWhiteCount = Number(props.candWhiteCount) || 0
      // K 清除 only clears candidate colours (non-white candColors). 双值 white boxes and
      // 双色 networks (twoNets / hidden flags) are NOT removed by it.
      const candClearableCount = props.candClearableCount !== undefined && props.candClearableCount !== null
        ? (Number(props.candClearableCount) || 0)
        : Math.max(0, candColorCount - candWhiteCount)
      const twoNetCount = Number(props.twoNetCount) || 0
      const onCandBrush = typeof props.onCandBrush === 'function' ? props.onCandBrush : () => {}
      const onClearCandColors = typeof props.onClearCandColors === 'function' ? props.onClearCandColors : () => {}
      const biLocalActive = Boolean(props.biLocalActive)
      const biLocalAuto = Boolean(props.biLocalAuto)
      const onBiLocalColor = typeof props.onBiLocalColor === 'function' ? props.onBiLocalColor : () => {}
      const twoPair = props.twoPair ? twoPresetById(props.twoPair).id : ''
      const twoLayers = Array.isArray(props.twoLayers) ? props.twoLayers : []
      const twoHidden = normalizeTwoHidden(props.twoHidden)
      const onTwoPair = typeof props.onTwoPair === 'function' ? props.onTwoPair : () => {}
      const multiOn = Boolean(props.multiMode)
      const onMultiToggle = typeof props.onMultiToggle === 'function' ? props.onMultiToggle : () => {}
      // Mobile (compact) option buttons are bigger and wrap into a fixed two-row
      // grid (digit/candidate 5 cols, colours 5/6, borders 2×2). Rows keep fixed
      // heights so switching tools/selection never resizes the board.
      const rowOption = large ? 36 : 40
      const optionAreaH = large ? 36 : 86
      const rowTabs = large ? 32 : 26
      const rowInfo = large ? 32 : 26
      const rowNote = large ? 18 : 16
      const cells = Array.isArray(props.selectedCells) && props.selectedCells.length ? props.selectedCells : (selected ? [selected] : [])
      const selCount = cells.length
      const multi = selCount > 1
      const index = selected ? cellIndexOf(selected) : -1
      const value = selected ? editor.values[selected] : undefined
      const cands = (selected && editor.candidates[selected]) || []
      const hasVal = (c) => editor.values[c] !== undefined
      const hasCands = (c) => Array.isArray(editor.candidates[c]) && editor.candidates[c].length > 0
      const givenMap = editor.givens || {}
      const isGivenCell = (c) => Object.prototype.hasOwnProperty.call(givenMap, c)
      const editableCells = classic ? cells.filter((c) => !isGivenCell(c)) : cells
      const editableCount = editableCells.length
      const lockedSelection = classic && cells.length > 0 && editableCount === 0
      const anyValue = editableCells.some(hasVal)
      const anyCands = editableCells.some(hasCands)
      const givenValue = selected && isGivenCell(selected) ? givenMap[selected] : undefined
      const colorOf = (c) => { const i = cellIndexOf(c); return i >= 0 ? (editor.fills[i] || '') : '' }
      const colorLabel = index >= 0 ? (editor.fills[index] || '') : ''
      const colorName = colorLabel ? ((colorOptions.find((o) => o.key === colorLabel) || {}).name || colorLabel) : ''
      const selectedText = !selected ? '未选格' : multi ? '已选 ' + selCount + ' 格 · ' + selected
        : selected + ' · ' + (givenValue !== undefined ? '给定 ' + String(givenValue) : value !== undefined ? '= ' + String(value) : cands.length ? '候选 ' + cands.join(' ') : colorName || '空')
      const isOn = (flag) => ({ border: '1px solid ' + (flag ? 'var(--sb-active-bg)' : 'var(--sb-toolbar-border)'), background: flag ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: flag ? 'var(--sb-active-text)' : 'var(--sb-chip-text)' })

      const toolDefs = classic
        ? TOOL_SHORTCUTS.filter(([key]) => key !== 'border').map(([key, label, shortcut]) => [key, key === 'color' ? '着色' : label, shortcut])
        : TOOL_SHORTCUTS
      const tabs = toolDefs.map(([key, label, shortcut]) => h('button', Object.assign({
        key: 'tab:' + key, type: 'button', 'data-sb-tool': key, 'aria-pressed': mode === key,
        'aria-keyshortcuts': shortcut, title: label + '（快捷键 ' + shortcut + '）', onClick: () => onMode(key),
      }, { style: Object.assign({}, PILL, sidebar
        ? { height: rowTabs + 'px', padding: large ? '0 13px' : '0 6px', fontSize: large ? '13px' : '11.5px', lineHeight: 1, flex: '0 0 auto' }
        : { padding: '3px 9px', fontSize: '11.5px', lineHeight: 1.5 }, isOn(mode === key)) }), label))

      const reset = h('button', {
        key: 'reset', type: 'button', 'data-sb-reset': '', disabled: !edited, onClick: onReset,
        title: edited ? '恢复卡片原始盘面（放弃当前修改；需再点一次确认）' : '当前没有修改',
        style: Object.assign({}, PILL, sidebar
          ? { height: rowInfo + 'px', padding: large ? '0 12px' : '0 8px', fontSize: large ? '12px' : '11px', fontWeight: 600, lineHeight: 1, flex: '0 0 auto', cursor: edited ? 'pointer' : 'default', opacity: edited ? 1 : 0.45 }
          : { padding: '3px 8px', fontSize: '11px', fontWeight: 600, lineHeight: 1.5, cursor: edited ? 'pointer' : 'default', opacity: edited ? 1 : 0.45 },
        { border: '1px solid ' + (resetArmed ? 'var(--sb-reset-armed-border)' : 'var(--sb-reset-border)'), background: resetArmed ? 'var(--sb-reset-armed-bg)' : 'var(--sb-control-bg)', color: resetArmed ? 'var(--sb-reset-armed-text)' : 'var(--sb-muted)' }),
      }, resetArmed ? '再点一次恢复' : '恢复原盘')

      const optionBase = Object.assign({}, PILL, sidebar
        ? { flex: large ? '1 1 0' : '0 0 auto', width: large ? undefined : '100%', minWidth: 0, maxWidth: large ? '52px' : 'none', height: rowOption + 'px', padding: 0, borderRadius: large ? '9px' : '10px', fontSize: large ? '13px' : '16px', fontWeight: 700, lineHeight: 1, textAlign: 'center', background: 'var(--sb-control-bg)', color: 'var(--sb-control-text)', border: '1px solid var(--sb-control-border)', overflow: 'hidden' }
        : { minWidth: '28px', padding: '4px 0', borderRadius: '8px', fontSize: '12.5px', fontWeight: 650, lineHeight: 1.4, textAlign: 'center', background: 'var(--sb-control-bg)', color: 'var(--sb-control-text)', border: '1px solid var(--sb-control-border)' })
      const option = (label, key, active, disabled, onClick, title) => h('button', {
        key: 'opt:' + key, type: 'button', 'data-sb-option': key, 'aria-pressed': active === undefined ? undefined : Boolean(active),
        disabled: Boolean(disabled), onClick, title: title || undefined,
        style: Object.assign({}, optionBase, { background: active ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: active ? 'var(--sb-active-text)' : 'var(--sb-control-text)', borderColor: active ? 'var(--sb-active-bg)' : 'var(--sb-control-border)', opacity: disabled ? 0.38 : 1, cursor: disabled ? 'default' : 'pointer' }),
      }, label)
      // Clear/undo buttons keep the SAME font size/weight as sibling option buttons
      // (they used to be 11.5px/13px while options were 12.5px/16px, so 清除 looked smaller).
      const clearButton = (label, key, disabled, onClick) => h('button', {
        key: 'opt:' + key, type: 'button', 'data-sb-option': key, disabled: Boolean(disabled), onClick,
        style: Object.assign({}, optionBase, { cursor: disabled ? 'default' : 'pointer', minWidth: 0, padding: sidebar ? 0 : '4px 6px', maxWidth: sidebar ? (large ? '56px' : 'none') : undefined, color: 'var(--sb-muted)', opacity: disabled ? 0.38 : 1 }),
      }, label)

      // Option buttons are always shown (no "点盘面选一格"/"该格已有数字" hint
      // states). Without a selection actions are no-ops; in 候选 mode 清空 also
      // deletes a 填数 digit and a candidate digit converts a fill to candidate.
      let options = null
      let note = ''
      if (mode === 'digit') {
        // No cell selected → 1–9 (keys and these buttons) trigger/toggle 高亮 for that digit
        // (same shared highlight as the 高亮 tab; a filled cell selection keeps fill behaviour).
        options = Array.from({ length: 9 }, (_, i) => {
          const d = i + 1
          const on = selCount === 0 ? highlightDigit === d : (multi ? cells.every((c) => editor.values[c] === d) : value === d)
          const title = selCount === 0 ? '高亮数字 ' + d + '（未选格时 1–9 触发/切换高亮；选格后为填入）' : '填入 ' + d
          return option(String(d), 'digit:' + d, on, lockedSelection, () => { if (selCount === 0) onHighlight(d); else onAction({ type: 'fill', digit: d }) }, title)
        })
        options.push(clearButton('清除', 'digit:clear', !selected || !anyValue, () => onAction({ type: 'clearValue' })))
      } else if (mode === 'candidate') {
        options = Array.from({ length: 9 }, (_, i) => {
          const d = i + 1
          const on = selCount === 0 ? highlightDigit === d : (multi ? cells.every((c) => hasCands(c) && editor.candidates[c].indexOf(d) >= 0) : cands.indexOf(d) >= 0)
          const title = selCount === 0 ? '高亮数字 ' + d + '（未选格时 1–9 触发/切换高亮；选格后为切换候选）' : '切换候选 ' + d
          return option(String(d), 'candidate:' + d, on, lockedSelection, () => { if (selCount === 0) onHighlight(d); else onAction({ type: 'candidate', digit: d }) }, title)
        })
        options.push(clearButton('清空', 'candidate:clear', !selected || (!anyValue && !anyCands), () => onAction({ type: 'clearCandidates' })))
      } else if (mode === 'color') {
        if (colorOptions.length === 0) note = '这张卡没有可用的颜色'
        else {
          options = colorOptions.map((entry) => {
            const on = multi ? cells.every((c) => colorOf(c) === entry.key) : colorLabel === entry.key
            return h('button', {
              key: 'opt:color:' + entry.key, type: 'button', 'data-sb-option': 'color:' + entry.key, 'aria-pressed': on,
              'aria-label': '填充颜色 ' + entry.name, title: '填充颜色 ' + entry.name, onClick: () => onAction({ type: 'color', label: entry.key }),
              style: sidebar
                ? { flex: large ? '1 1 0' : '0 0 auto', width: large ? undefined : '100%', minWidth: 0, maxWidth: large ? '40px' : 'none', height: rowOption + 'px', padding: 0, borderRadius: large ? '9px' : '10px', cursor: 'pointer', background: fillForTheme(entry.hex, dark), border: on ? '2.5px solid var(--sb-active-bg)' : '1px solid var(--sb-swatch-border)', boxSizing: 'border-box' }
                : { width: '26px', height: '26px', padding: 0, borderRadius: '8px', cursor: 'pointer', background: fillForTheme(entry.hex, dark), border: on ? '2.5px solid var(--sb-active-bg)' : '1px solid var(--sb-swatch-border)', boxSizing: 'border-box' },
            })
          })
          options.push(clearButton('无色', 'color:clear', colorLabel === '', () => onAction({ type: 'color', label: '' })))
        }
      } else if (mode === 'link') {
        const kindLabel = linkKind === 'strong' ? '强链' : linkKind === 'weak' ? '弱链' : '自动'
        options = [
          option('强链', 'linkkind:strong', linkKind === 'strong', false, () => onLinkKind('strong'), '强链（实线蓝）：同格只有 2 个候选的格，或同数字在共享行/列/宫中恰好 2 个位置'),
          option('弱链', 'linkkind:weak', linkKind === 'weak', false, () => onLinkKind('weak'), '弱链（虚线橙）：同格任意两个候选，或同数字互为 peer'),
          option('自动', 'linkkind:auto', linkKind === 'auto', false, () => onLinkKind('auto'), '自动判定：同格 2 候选/共轭 → 强链；同格/互见 → 弱链'),
          option(linksHidden ? '显示' : '隐藏', 'link:hide', linksHidden, linkCount === 0 && !linksHidden, () => onToggleLinksHidden(), linksHidden ? '显示全部链（链数据保留；也可直接点候选继续连链）' : '隐藏全部链（只隐藏显示，链数据保留；点「显示」恢复）'),
          option('撤销', 'link:undo', undefined, !linkCanUndo, () => onUndoLink(), '撤销上一步链操作（可连续撤销；清除全部链后也能撤销恢复；无历史时逐条移除最后的链/取消起点）'),
          clearButton('清除', 'link:clear', linkCount === 0 && !linkFrom, () => onClearLinks()),
        ]
        note = linksHidden
          ? '链：已隐藏 ' + String(linkCount) + ' 条（点「显示」恢复；仍可点候选连链、撤销或清除）'
          : linkFrom
            ? '链：起点 ' + linkFrom.cell + ':' + String(linkFrom.digit) + ' → 再点一个候选（当前 ' + kindLabel + '；再点起点取消）'
            : linkKind === 'auto'
              ? '链：点两个候选；自动=同格 2 候选/共轭→强链(实线蓝)，同格/互见→弱链(虚线橙)；短链自动画弧；「隐藏/撤销」不改链数据'
              : '链：点两个候选连' + kindLabel + (linkKind === 'strong' ? '（实线蓝：同格 2 候选或同数字共轭）' : '（虚线橙：同格或同数字互见）') + '；短链自动画弧；「隐藏/撤销」不改链数据'
      } else if (mode === 'candcolor') {
        options = colorOptions.map((entry) => {
          const on = candBrush === entry.name
          return h('button', {
            key: 'opt:candcolor:' + entry.key, type: 'button', 'data-sb-option': 'candcolor:' + entry.name, 'data-sb-color-key': entry.key,
            'aria-pressed': on, 'aria-label': '候选色 ' + entry.name, title: '用 ' + entry.name + ' 给候选数着色',
            onClick: () => onCandBrush(entry.name),
            style: sidebar
              ? { flex: large ? '1 1 0' : '0 0 auto', width: large ? undefined : '100%', minWidth: 0, maxWidth: large ? '40px' : 'none', height: rowOption + 'px', padding: 0, borderRadius: large ? '9px' : '10px', cursor: 'pointer', background: fillForTheme(entry.hex, dark), border: on ? '2.5px solid var(--sb-active-bg)' : '1px solid var(--sb-swatch-border)', boxSizing: 'border-box' }
              : { width: '26px', height: '26px', padding: 0, borderRadius: '8px', cursor: 'pointer', background: fillForTheme(entry.hex, dark), border: on ? '2.5px solid var(--sb-active-bg)' : '1px solid var(--sb-swatch-border)', boxSizing: 'border-box' },
          })
        })
        // 清除 in 候选色 K clears ONLY candidate-number colours (non-white candColors).
        // 双值 white boxes (white candColors + auto-follow) and 双色 networks (twoNets / hidden
        // flags) are intentionally preserved: remove those via the 双值 toggle / 双色 pair or
        // start-candidate toggle instead. Enabled only when a non-white candidate colour exists.
        options.push(clearButton('清除', 'candcolor:clear', candClearableCount === 0, () => onClearCandColors()))
        const clearScope = '；清除只清候选色（双值白框/双色网保留）'
        const twoSuffix = twoNetCount > 0 ? '；双色网 ' + String(twoNetCount) + ' 个不受影响（显示/隐藏点颜色对，删起点再点该候选）' : ''
        note = (biLocalActive
          ? (biLocalAuto
            ? '候选色：双值格自动白色背景方框已开（随盘面自动更新；' + String(candColorCount) + ' 个候选色；已有其它候选色保留未覆盖）；再点「双值」关闭自动并移除白框'
            : '候选色：双值格白色背景方框已开（' + String(candColorCount) + ' 个候选色；已有其它候选色保留未覆盖）；再点「双值」取消白框')
          : '候选色：当前 ' + (CAND_COLOR_CN[candBrush] || candBrush) + '；点候选数着色（背景色小方框），同色再点取消；点色块换色；双值=多选旁「双值」按钮（自动白框，不覆盖已有其它候选色，快捷键 B）；双色=「双色」页签（多组预设颜色对+候选数起点；网内覆盖、网外保留）') + clearScope + twoSuffix
      } else if (mode === 'two') {
        // Dedicated 双色 tool: 3 preset colour pairs, each pair button toggles THAT
        // network's display (start kept while hidden); clicking a pair that is off
        // selects it, then clicking a candidate sets its start. No 清除 button: hide a
        // net via its pair, or click its start candidate again to cancel that net.
        const layerById = {}
        for (const layer of twoLayers) { if (layer && layer.preset) layerById[layer.preset.id] = layer }
        options = TWO_COLOR_PRESETS.map((preset) => {
          const layer = layerById[preset.id] || null
          const start = layer && layer.start ? layer.start : ''
          const selected = twoPair === preset.id
          const hidden = twoHidden.indexOf(preset.id) >= 0
          const on = Boolean(start) && !hidden
          const nodes = layer && Array.isArray(layer.nodes) ? layer.nodes.length : 0
          const valid = Boolean(layer && layer.active)
          const title = '预设颜色对 ' + preset.label + '（A=' + (CAND_COLOR_CN[preset.a] || preset.a) + ' / B=' + (CAND_COLOR_CN[preset.b] || preset.b) + '）：'
            + (on ? '显示中，起点 ' + start + (valid ? '（' + String(nodes) + ' 个候选）' : '（当前无强关系）') + '；点此隐藏（起点保留）'
              : start ? '已隐藏，起点 ' + start + ' 保留；点此显示并选中，再点候选可换起点'
                : '未设起点；点此选中，再点盘面候选数设为起点')
          const style = sidebar
            ? { flex: large ? '1 1 0' : '0 0 auto', width: large ? undefined : '100%', minWidth: 0, height: rowOption + 'px', padding: '2px 5px', borderRadius: large ? '9px' : '10px', fontSize: large ? '12px' : '11px', fontWeight: 700, lineHeight: 1.15, textAlign: 'center', background: selected ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: selected ? 'var(--sb-active-text)' : 'var(--sb-control-text)', border: '1px solid ' + (selected ? 'var(--sb-active-bg)' : 'var(--sb-control-border)'), opacity: on || selected ? 1 : 0.72, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', overflow: 'hidden', boxSizing: 'border-box', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
            : { minWidth: '86px', padding: '4px 8px', borderRadius: '8px', fontSize: '12px', fontWeight: 650, lineHeight: 1.2, background: selected ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: selected ? 'var(--sb-active-text)' : 'var(--sb-control-text)', border: '1px solid ' + (selected ? 'var(--sb-active-bg)' : 'var(--sb-control-border)'), opacity: on || selected ? 1 : 0.72, display: 'inline-flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1px', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
          const swatch = (color) => h('span', { key: 'sw:' + color, style: { width: '12px', height: '12px', borderRadius: '3px', background: fillForTheme(SOFT[color], dark), border: '1px solid var(--sb-swatch-border)', display: 'inline-block', flex: '0 0 12px', boxSizing: 'border-box' } })
          return h('button', {
            key: 'two-pair:' + preset.id, type: 'button', 'data-sb-option': 'two:pair:' + preset.id, 'data-sb-two-preset': preset.id,
            'data-sb-two-start': start, 'data-sb-two-hidden': hidden ? 'true' : 'false', 'data-sb-two-active': selected ? 'true' : 'false', 'aria-pressed': on, title, onClick: () => onTwoPair(preset.id), style,
          },
          h('span', { key: 'top', style: { display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: sidebar ? (large ? '12px' : '11.5px') : '12px', fontWeight: 700 } }, swatch(preset.a), swatch(preset.b), preset.label),
          h('span', { key: 'start', 'data-sb-two-start-label': '', style: { fontSize: sidebar ? (large ? '10px' : '9.5px') : '10px', fontWeight: 600, opacity: start ? 0.95 : 0.62, fontVariantNumeric: 'tabular-nums', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, start ? (hidden ? '已隐藏 · ' + start : (start + (valid ? '' : ' · 无强关系'))) : '未设起点'))
        })
        const totalOverlaps = twoLayers.reduce((sum, layer) => sum + (layer && Array.isArray(layer.conflicts) ? layer.conflicts.length : 0), 0)
        const selLayer = layerById[twoPair] || null
        const overlapCount = Number(props.twoOverlapCount) || 0
        const overlapNote = overlapCount > 0 ? '；注意：网络重叠 ' + String(overlapCount) + ' 个候选（颜色对顺序靠后的优先）' : ''
        const conflictNote = totalOverlaps > 0 ? '；奇环提示 ' + String(totalOverlaps) + ' 条' : ''
        const hiddenCount = twoHidden.filter((id) => layerById[id] && layerById[id].start).length
        const hiddenNote = hiddenCount > 0 ? '；已隐藏 ' + String(hiddenCount) + ' 个颜色对（点颜色对重新显示，起点保留）' : ''
        if (selLayer && selLayer.start && twoHidden.indexOf(selLayer.preset.id) < 0) {
          const preset = selLayer.preset
          if (selLayer.active) {
            let aCount = 0
            let bCount = 0
            for (const node of selLayer.nodes) { if (selLayer.colors.get(node) === preset.a) aCount += 1; else bCount += 1 }
            note = '双色 · ' + preset.label + '：起点 ' + selLayer.start + '（' + (CAND_COLOR_CN[preset.a] || preset.a) + ' ' + String(aCount) + ' / ' + (CAND_COLOR_CN[preset.b] || preset.b) + ' ' + String(bCount) + ' 个候选' + conflictNote + '）；点盘面候选数可换起点；再点同候选取消该网；点颜色对切换显示/隐藏（隐藏保留起点）' + hiddenNote + overlapNote
          } else {
            note = '双色 · ' + preset.label + '：起点 ' + selLayer.start + ' 当前不在强关系网中（候选被填/删，或不再有同格 2 候选 / 同数字共轭对）；网络暂不显示，候选恢复后自动回来；点其它候选重设，或再点 ' + selLayer.start + ' 取消该网；点该颜色对可隐藏' + hiddenNote + overlapNote
          }
        } else if (selLayer) {
          note = '双色 · ' + selLayer.preset.label + '：未设起点；点盘面候选数（如 r1c2:4）设为起点（需同格恰 2 候选，或同一数字在行/列/宫恰 2 格候选）；再点该颜色对可隐藏；点其它颜色对切换；盘面变化自动重算' + hiddenNote + overlapNote
        } else {
          note = '双色：' + String(TWO_COLOR_PRESETS.length) + ' 个预设颜色对，各配 1 个候选数起点；点颜色对切换显示/隐藏（已显示的再点会隐藏，起点保留；未设起点的点选后再点盘面候选数设起点）；多个颜色对可同时显示多张网；盘面变化自动重算；再点同候选取消该网' + hiddenNote + overlapNote
        }
      } else if (mode === 'highlight') {
        options = Array.from({ length: 9 }, (_, i) => {
          const d = i + 1
          return option(String(d), 'highlight:' + d, highlightDigit === d, false, () => onHighlight(d), '高亮数字 ' + d + ' 的所有填数与候选（再点取消）')
        })
        options.push(option('XY', 'highlight:xy', highlightDigit === 'xy', false, () => onHighlight('xy'), '高亮候选数只剩两个的格子（XY / 双候选格）；再点取消（快捷键 X）；双值格白框在 多选旁「双值」按钮（快捷键 B）'))
        options.push(clearButton('清除', 'highlight:clear', highlightDigit === 0, () => onHighlight(0)))
        note = highlightDigit === 'xy'
          ? 'XY：高亮所有候选数只剩两个的格子（XY）；再点 XY 或清除取消；点已填数字格会切到该数字高亮（双值格白框在 多选旁「双值」按钮 / B）'
          : highlightDigit
            ? '高亮数字 ' + String(highlightDigit) + '：所有填数=它、或候选含它的格标亮；再点该数字或清除取消；选空格/多选保持高亮'
            : '高亮：点 1–9 高亮该数字；XY 高亮候选只剩两个的格；选空格/多选保持高亮；点已填格 = 点对应数字高亮（共用一个状态）；清除/0 取消；双值格白框在 多选旁「双值」按钮（快捷键 B）'
      } else if (mode === 'border') {
        options = [['up', '上'], ['right', '右'], ['down', '下'], ['left', '左']].map(([side, label]) => {
          const other = selected ? neighborFor(selected, side) : null
          let active, disabled
          if (multi) {
            const withEdge = cells.filter((c) => neighborFor(c, side) !== null)
            disabled = withEdge.length === 0
            active = withEdge.length > 0 && withEdge.every((c) => editor.borders.indexOf(edgeKeyForCells(cellIndexOf(c), cellIndexOf(neighborFor(c, side)))) >= 0)
          } else {
            disabled = other === null
            active = other !== null && editor.borders.indexOf(edgeKeyForCells(index, cellIndexOf(other))) >= 0
          }
          return option(label, 'border:' + side, active, disabled, () => onAction({ type: 'border', side }), disabled ? '这个方向没有相邻格' : '切换与' + label + '侧相邻格的边界（当前' + (active ? '有' : '无') + '）')
        })
        note = '选一格，再点方向切换该侧的边界'
      }

      const multiBtn = h('button', {
        key: 'multi', type: 'button', 'data-sb-multi-toggle': '', 'aria-pressed': multiOn, title: '多选：开启后点格勾选/取消，按住拖动可框选一片；Escape 退出',
        onClick: onMultiToggle,
        style: Object.assign({}, PILL, {
          height: sidebar ? rowInfo + 'px' : undefined, padding: sidebar ? (large ? '0 12px' : '0 8px') : '3px 8px', fontSize: sidebar ? (large ? '12px' : '11px') : '11px', fontWeight: 600, lineHeight: sidebar ? 1 : 1.5, flex: '0 0 auto', cursor: 'pointer',
          border: '1px solid ' + (multiOn ? 'var(--sb-active-bg)' : 'var(--sb-toolbar-border)'), background: multiOn ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: multiOn ? 'var(--sb-active-text)' : 'var(--sb-chip-text)',
        }),
      }, '多选')
      // 双值 quick toggle lives next to 多选 in the info/tabs row (always visible, any tool);
      // K options are now 9 swatches + 双色 + 清除 = 11 (compact 6×2 grid / large 1 row unchanged).
      const biLocalBtn = h('button', {
        key: 'bilocal', type: 'button', 'data-sb-bilocal-toggle': '', 'data-sb-bilocal-auto': biLocalAuto ? 'true' : 'false', 'aria-keyshortcuts': 'B',
        'aria-pressed': Boolean(biLocalActive),
        title: '双值格自动白框（快捷键 B）：同一数字在行/列/宫恰 2 格候选 → 未着色的候选加白色背景方框；随盘面自动更新；已有其它候选色保留不覆盖；再点关闭自动并移除白框',
        onClick: onBiLocalColor,
        style: Object.assign({}, PILL, {
          height: sidebar ? rowInfo + 'px' : undefined, padding: sidebar ? (large ? '0 12px' : '0 8px') : '3px 8px', fontSize: sidebar ? (large ? '12px' : '11px') : '11px', fontWeight: 600, lineHeight: sidebar ? 1 : 1.5, flex: '0 0 auto', cursor: 'pointer',
          border: '1px solid ' + (biLocalActive ? 'var(--sb-active-bg)' : 'var(--sb-toolbar-border)'), background: biLocalActive ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: biLocalActive ? 'var(--sb-active-text)' : 'var(--sb-chip-text)',
        }),
      }, '双值')
      // 双色 has its own toolbar tab (T); the info row carries 双值 + 多选 + 恢复原盘.
      const toolbarBox = { marginTop: sidebar ? '6px' : '8px', padding: '7px 8px', borderRadius: '10px', background: 'var(--sb-toolbar-bg)', border: '1px solid var(--sb-toolbar-border)', fontFamily: 'inherit', color: TEXT_PRIMARY, minWidth: 0, boxSizing: 'border-box' }
      const toolbarProps = { key: 'toolbar', 'data-sb-toolbar': '', role: 'toolbar', 'aria-label': '盘面编辑工具' }
      if (sidebar) {
        const optionCols = options ? (options.length <= 4 ? 2 : options.length > 10 ? 6 : 5) : 0
        const optionRow = h('div', {
          key: 'options', 'data-sb-options': '', 'data-sb-options-cols': String(optionCols),
          style: large
            ? { display: 'flex', flexWrap: 'nowrap', alignItems: 'center', overflow: 'hidden', height: optionAreaH + 'px', gap: '5px', minWidth: 0 }
            : { display: options ? 'grid' : 'flex', gridTemplateColumns: options ? 'repeat(' + optionCols + ', minmax(0, 1fr))' : undefined, gridAutoRows: rowOption + 'px', alignContent: 'start', alignItems: 'center', justifyItems: 'stretch', overflow: 'hidden', height: optionAreaH + 'px', gap: '6px 4px', minWidth: 0 },
        }, options || h('span', { 'data-sb-tool-hint': '', style: { display: 'flex', alignItems: 'center', width: '100%', height: optionAreaH + 'px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: large ? '13px' : '12.5px', lineHeight: 1.35, color: TEXT_SECONDARY } }, note))
        const tabsRow = h('div', { key: 'tabs', 'data-sb-tabs': '', style: { display: 'flex', flexWrap: 'nowrap', alignItems: 'center', overflow: 'hidden', height: rowTabs + 'px', marginTop: '6px', gap: '4px' } }, tabs)
        const infoRow = h('div', { key: 'info', 'data-sb-toolbar-info': '', style: { display: 'flex', alignItems: 'center', overflow: 'hidden', height: rowInfo + 'px', marginTop: '6px', gap: '6px' } },
          h('span', { key: 'selected', 'data-sb-selected': selected || '', 'data-sb-selected-count': String(selCount), 'data-sb-multi-selection': (multi || Boolean(props.multiMode)) ? 'true' : 'false', style: { flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: large ? '12.5px' : '11.5px', color: TEXT_SECONDARY, fontVariantNumeric: 'tabular-nums' } }, selectedText), biLocalBtn, multiBtn, reset)
        const fb = tagFeedback && tagFeedback.text ? tagFeedback : null
        const hint = (classic ? '快捷键 Q/W/E/H/L/K/T 切工具' : '快捷键 Q/W/E/R/H/L/K/T 切工具') + ' · B 双值' + (selected ? ' · 1–9 等同点选数字' : '')
        const noteText = fb ? '' : (options ? (note || hint) : hint)
        const noteRow = h('div', { key: 'note', 'data-sb-toolbar-note': '', style: { height: rowNote + 'px', marginTop: '4px', fontSize: large ? '12px' : '11px', lineHeight: rowNote + 'px', color: TEXT_SECONDARY, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
          h('span', { key: 'tag-feedback', 'data-sb-tag-feedback': '', role: 'status', 'aria-live': 'polite', style: fb ? { color: fb.ok ? 'var(--sb-feedback-ok)' : 'var(--sb-feedback-err)', fontWeight: 600 } : { display: 'none' } }, fb ? fb.text : ''),
          fb ? null : noteText)
        return h('div', Object.assign({}, toolbarProps, { 'data-sb-toolbar-layout': 'sidebar', 'data-sb-toolbar-size': large ? 'large' : 'small', style: Object.assign({}, toolbarBox, { flex: '0 0 auto' }) }), optionRow, tabsRow, infoRow, noteRow)
      }

      const optionsRow = h('div', Object.assign({ key: 'options', 'data-sb-options': '', style: options ? { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px' } : { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px', fontSize: '11.5px', color: TEXT_SECONDARY } }, options ? {} : { 'data-sb-tool-hint': '' }), options || h('span', null, note))
      const tabsRow = h('div', { key: 'tabs', 'data-sb-tabs': '', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px', marginTop: '6px' } },
        tabs,
        h('span', { key: 'selected', 'data-sb-selected': selected || '', 'data-sb-selected-count': String(selCount), 'data-sb-multi-selection': (multi || Boolean(props.multiMode)) ? 'true' : 'false', style: { marginLeft: 'auto', fontSize: '11.5px', color: TEXT_SECONDARY, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } }, selectedText),
        biLocalBtn,
        multiBtn,
        reset)
      return h('div', Object.assign({}, toolbarProps, { style: toolbarBox }), optionsRow, tabsRow, note !== '' && options ? h('div', { key: 'note', 'data-sb-toolbar-note': '', style: { marginTop: '5px', fontSize: '11px', color: TEXT_SECONDARY, lineHeight: 1.4 } }, note) : null)
    }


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

    /** Exact mobile DSH whale-button style (#dshRemoteWhale): 34×34, 10px radius, 1px border-l2, 0 1px 6px shadow, active .72. */
    const PIN_BUTTON_CSS = [
      '.sb-pin-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;min-width:34px;padding:0;margin:0;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));border-radius:10px;background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-card-fill,#ffffff));color:var(--dsw-alias-label-primary,#1b2230);cursor:pointer;font-family:inherit;line-height:1;box-shadow:0 1px 6px rgba(0,0,0,.25);appearance:none;-webkit-appearance:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}',
      '.sb-pin-btn:active{opacity:.72}',
      '.sb-pin-btn svg{width:20px;height:20px;display:block}',
    ].join('')

    /** Solid currentColor Sudoku tile icon (20×20 rounded tile with 3×3 cutouts, evenodd). */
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

    /** Expanded pinned overlay: editable board + in-place toolbar, direct 记录/分析/提示 + zoom, collapse button at the exact top-right spot (and drag handle). */
    function renderPinnedBoard(model, opts) {
      const pin = opts.pin
      const theme = opts.theme || LIGHT_THEME
      const dark = Boolean(theme.dark)
      const feedback = opts.feedback || { text: '', ok: true }
      const busy = opts.busy || ''
      const zoom = clampPinZoom(opts.zoom === undefined ? 1 : opts.zoom)
      const selCells = Array.isArray(opts.selectedCells) ? opts.selectedCells : (opts.selected ? [opts.selected] : [])
      const toolbar = opts.editing && selCells.length > 0
        ? renderEditorToolbar({
          editor: opts.editor, selected: opts.selected, selectedCells: selCells, multiMode: opts.multiMode, mode: opts.mode,
          edited: opts.edited, resetArmed: opts.resetArmed, colorOptions: opts.colorOptions, classic: Boolean(opts.classic), dark,
          highlightDigit: opts.highlightDigit, onHighlight: opts.onHighlight,
          linkKind: opts.linkKind, linkFrom: opts.linkFrom, links: opts.links, linksHidden: opts.linksHidden, linkCanUndo: opts.linkCanUndo, onLinkKind: opts.onLinkKind, onClearLinks: opts.onClearLinks, onToggleLinksHidden: opts.onToggleLinksHidden, onUndoLink: opts.onUndoLink,
          candBrush: opts.candBrush, candColorCount: opts.candColorCount, candWhiteCount: opts.candWhiteCount, candClearableCount: opts.candClearableCount, twoNetCount: opts.twoNetCount, onCandBrush: opts.onCandBrush, onClearCandColors: opts.onClearCandColors,
          biLocalActive: opts.biLocalActive, biLocalAuto: opts.biLocalAuto, onBiLocalColor: opts.onBiLocalColor,
          twoPair: opts.twoPair, twoLayers: opts.twoLayers, twoOverlapCount: opts.twoOverlapCount, twoHidden: opts.twoHidden, onTwoPair: opts.onTwoPair,
          onMultiToggle: opts.onMultiToggle,
          onMode: opts.onMode, onAction: opts.onAction, onReset: opts.onReset,
        })
        : null
      const zoomBtn = (label, direction, aria, onClick) => h('button', {
        key: 'pin-zoom:' + direction, type: 'button', ['data-sb-pin-zoom-' + direction]: '', 'aria-label': aria, title: aria, onClick,
        style: { width: '24px', height: '24px', minWidth: '24px', padding: 0, border: '0', borderRadius: '7px', background: 'transparent', color: 'var(--sb-muted)', fontFamily: 'inherit', fontSize: '16px', fontWeight: 600, lineHeight: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' },
      }, label)
      const tagBar = h('div', { key: 'actions', 'data-sb-pin-actions': '', style: { position: 'relative', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px', marginTop: '6px', padding: '0 2px' } },
        h('div', { key: 'left', style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px', flex: '1 1 auto', minWidth: 0 } },
          opts.edited ? h('span', { key: 'edited', 'data-sb-pin-edited': '', style: { display: 'inline-block', padding: '0 6px', borderRadius: '999px', background: 'var(--sb-chip-bg)', color: 'var(--sb-chip-text)', fontSize: '11px', fontWeight: 700, lineHeight: 1.7, whiteSpace: 'nowrap', flex: '0 0 auto' } }, '已改') : null,
          PURPOSE_KEYS.map((purpose) => tagButton(purpose, model, { variant: 'pin', busy, onTag: opts.onTag }))),
        h('div', { key: 'right', style: { display: 'flex', alignItems: 'center', gap: '1px', flex: '0 0 auto' } },
          zoomBtn('−', 'out', '缩小浮层', opts.onZoomOut),
          h('span', { 'data-sb-pin-zoom': '', 'aria-live': 'polite', style: { minWidth: '30px', textAlign: 'center', fontSize: '10.5px', lineHeight: 1, color: TEXT_SECONDARY, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } }, String(Math.round(zoom * 100)) + '%'),
          zoomBtn('+', 'in', '放大浮层', opts.onZoomIn)),
        feedback.text ? h('span', { key: 'feedback', 'data-sb-pin-feedback': '', role: 'status', 'aria-live': 'polite', style: { flex: '1 0 100%', fontSize: '11.5px', lineHeight: 1.4, color: feedback.ok ? 'var(--sb-feedback-ok)' : 'var(--sb-feedback-err)' } }, feedback.text) : null)
      return h('div', {
        'data-sb-pin': '', role: 'region', 'aria-label': '置顶盘面',
        style: { position: 'fixed', top: String(pin.top) + 'px', left: String(pin.left) + 'px', width: String(pin.width) + 'px', zIndex: PIN_Z_INDEX, fontFamily: 'inherit', color: TEXT_PRIMARY, boxSizing: 'border-box', userSelect: 'none', WebkitUserSelect: 'none' },
      },
      h('div', {
        key: 'frame',
        onPointerDown: (event) => {
          // The pinned overlay lives in a body portal (outside the card figure).
          // Tell the card a pointer went down inside it so the figure's blur
          // handler does not treat a toolbar click as "leaving the editor"
          // (that used to clear the selection and make 多选 / tool buttons vanish).
          if (typeof opts.onPinPointerDown === 'function') { try { opts.onPinPointerDown(event) } catch { /* ignore */ } }
          let onButton = false
          try { onButton = Boolean(event.target && typeof event.target.closest === 'function' && event.target.closest('button')) } catch { onButton = false }
          if (!onButton && opts.onDragStart) opts.onDragStart(event)
        },
        style: { position: 'relative', background: CARD_BG, border: '1px solid var(--sb-pin-border)', borderRadius: '13px', boxShadow: 'var(--sb-pin-shadow)', padding: '4px', boxSizing: 'border-box', touchAction: 'none' },
      },
      // A slim header strip reserves the top-right corner for the 34px whale button
      // so it floats at the overlay's exact top-right (no jump on collapse/expand)
      // without covering r1c9 / r1c1; the board starts below the button.
      h('div', {
        key: 'head', 'data-sb-pin-head': '',
        style: { height: '32px', display: 'flex', alignItems: 'center', padding: '0 8px', boxSizing: 'border-box', color: 'var(--sb-muted)', fontSize: '11px', fontWeight: 700, lineHeight: 1, letterSpacing: '0.02em', userSelect: 'none', WebkitUserSelect: 'none' },
      }, h('span', { 'data-sb-pin-title': '', style: { maxWidth: 'calc(100% - 38px)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, '编号 ' + String(model.id || ''))),
      h('div', {
        key: 'board', 'data-sb-pin-board': '', role: 'group', 'aria-label': '置顶盘面板（点格编辑；按住拖动浮层）',
        title: '点格子编辑；按住拖动可移动浮层；右上角图标收起（也可拖动）',
        style: { background: theme.boardBg, borderRadius: '9px', border: '1px solid ' + theme.boardBorder, padding: '2px', overflow: 'hidden', touchAction: 'none', userSelect: 'none' },
      }, renderBoardSvg(model, { selectedCells: opts.editing ? selCells : [], highlightDigit: opts.highlightDigit, links: opts.linksHidden ? [] : opts.links, candColors: opts.candColors, twoNets: opts.twoNets, linkSource: opts.linksHidden ? null : opts.linkSource, onSelectCandidate: opts.onSelectCandidate, touchAction: opts.touchAction, onSelectCell: opts.onSelectCell, onCellPointerDown: opts.onCellPointerDown, theme, dark: Boolean(theme.dark) })),
      toolbar, tagBar),
      h('button', {
        key: 'collapse', type: 'button', className: 'sb-pin-btn', 'data-sb-pin-toggle': '', 'data-sb-pin-collapse': '',
        'aria-label': '收起盘面', title: '收起盘面（缩成同一位置的悬浮按钮；按住可拖动浮层）',
        onPointerDown: (event) => { if (opts.onDragStart) opts.onDragStart(event) }, onClick: opts.onCollapse,
        style: { position: 'absolute', top: 0, right: 0, zIndex: 3 },
      }, renderSudokuPluginIcon()))
    }

    /** Collapsed pin: one small DSH-style floating icon button at the pinned board's top-right; click to expand. */
    function renderPinnedMini(model, opts) {
      const pin = opts.pin
      return h('div', {
        'data-sb-pin-mini': '', role: 'region', 'aria-label': '置顶盘面（已收起）',
        style: { position: 'fixed', top: String(pin.miniTop) + 'px', left: String(pin.miniLeft) + 'px', width: PIN_MINI_SIZE + 'px', height: PIN_MINI_SIZE + 'px', zIndex: PIN_Z_INDEX, fontFamily: 'inherit', color: TEXT_PRIMARY, boxSizing: 'border-box', userSelect: 'none', WebkitUserSelect: 'none' },
      }, h('button', {
        type: 'button', className: 'sb-pin-btn', 'data-sb-pin-toggle': '', 'data-sb-pin-expand': '',
        'aria-label': '展开盘面', title: '展开盘面（' + model.id + ' · 置顶盘面；按住拖动可移动）',
        onClick: opts.onExpand, onPointerDown: opts.onDragStart,
      }, renderSudokuPluginIcon()))
    }


    function BoardFence(props) {
      if (props && props.streaming) return props.children === undefined ? null : props.children
      const codeText = props && typeof props.code === 'string' ? props.code : (props && props.code !== undefined && props.code !== null ? String(props.code) : '')
      let model
      try {
        model = parseSpec(codeText)
      } catch (error) {
        const message = error && error.message ? error.message : String(error)
        return h('figure', { style: { margin: '0 auto', padding: '12px 14px', maxWidth: '600px', width: '100%', boxSizing: 'border-box', background: CARD_BG, border: '1px solid ' + CARD_BORDER, borderRadius: '14px', color: TEXT_PRIMARY, fontFamily: 'inherit', textAlign: 'left' } },
          h('div', { role: 'alert' },
            h('div', { style: { fontSize: '13px', fontWeight: 700, marginBottom: '4px' } }, 'sudoku-board 数据格式有误 / invalid card data'),
            h('div', { style: { fontSize: '12.5px', color: TEXT_SECONDARY, lineHeight: 1.55 } }, message)),
          h('pre', { style: { margin: '8px 0 0', padding: '8px 10px', background: 'var(--sb-toolbar-bg, rgba(127,127,127,.10))', borderRadius: '8px', fontSize: '11.5px', lineHeight: 1.5, overflowX: 'auto', overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '160px', color: TEXT_SECONDARY } }, codeText))
      }
      return h(BoardCard, { key: model.state.stateId, model, code: codeText, insertBoardTag: props && props.insertBoardTag, insertSelectionQuote: props && props.insertSelectionQuote, inputActions: props && props.inputActions, sessionId: props && props.sessionId })
    }

    const hasClass = (target, selector) => {
      try { return Boolean(target && typeof target.closest === 'function' && target.closest(selector)) } catch { return false }
    }

    function BoardCard(props) {
      const base = props.model
      const sessionId = props && props.sessionId
      const draftScope = props && props.draftScope ? String(props.draftScope) : ''
      const pinEnabled = !(props && props.pinEnabled === false)
      const liveSync = Boolean(props && props.liveSync === true)
      const sidebarMode = Boolean(props && props.sidebarMode === true)
      const alwaysShowToolbar = sidebarMode || Boolean(props && props.alwaysShowToolbar === true)
      const dark = useDarkTheme()
      const theme = dark ? DARK_THEME : LIGHT_THEME
      const isClassic = base.variant === 'classic'
      const isGivenCell = (cell) => isClassic && Boolean(base.givens)
        && (typeof base.givens.has === 'function' ? base.givens.has(cell) : Object.prototype.hasOwnProperty.call(base.givens, cell))
      const rootRef = React.useRef(null)
      const boardRef = React.useRef(null)
      const feedbackTimer = React.useRef(null)
      const pinFeedbackTimer = React.useRef(null)
      const resetTimer = React.useRef(null)
      const pinnedRef = React.useRef(null)
      const minimizedRef = React.useRef(false)
      const anchorRef = React.useRef(null)
      const anchorInitRef = React.useRef(false)
      const dragRef = React.useRef(null)
      const suppressClickRef = React.useRef(0)
      const endDragRef = React.useRef(null)
      const selectedCellsRef = React.useRef([])
      const highlightDigitRef = React.useRef(0)
      const selectAnchorRef = React.useRef(null)
      const multiModeRef = React.useRef(false)
      const rootPointerRef = React.useRef(0)
      const longPressRef = React.useRef(null)
      const suppressCellClickRef = React.useRef(false)
      const pinPointerRef = React.useRef(0)
      if (!anchorInitRef.current && typeof window !== 'undefined') {
        anchorInitRef.current = true
        try {
          const saved = JSON.parse((window.localStorage && window.localStorage.getItem(FLOAT_ANCHOR_KEY)) || 'null')
          if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) anchorRef.current = { x: saved.x, y: saved.y }
        } catch { /* ignore malformed anchors */ }
      }
      const initial = React.useMemo(() => migrateLegacyTwoNets(createEditorState(base), base), [base])
      const [editor, setEditor] = React.useState(() => loadDraft(base, sessionId, draftScope) || initial)
      const [biLocalAuto, setBiLocalAuto] = React.useState(() => loadBiLocalAuto(editor.candColors))
      // Reactive 双值: once enabled, every board/candidate change re-syncs the white boxes
      // to the CURRENT bi-local set (stale whites removed, new uncoloured bi-local candidates
      // get white, candidates with another colour are preserved).
      React.useEffect(() => {
        if (!biLocalAuto) return
        setEditor((prev) => syncBiLocalWhites(prev, editorToModel(base, prev)))
      }, [editor, biLocalAuto, base])
      // 隐藏链 only makes sense while the board HAS links: when the last link disappears
      // (clear/reset/prune) or the card loads without links, fall back to visible so new
      // links are never born invisible.
      const linkCountForHide = Array.isArray(editor.links) ? editor.links.length : 0
      React.useEffect(() => {
        if (linkCountForHide === 0 && linksHiddenRef.current) {
          linksHiddenRef.current = false
          setLinksHidden(false)
          saveLinksHidden(false)
        }
      }, [linkCountForHide])
      const [mode, setMode] = React.useState(DEFAULT_TOOL)
      const [highlightDigit, setHighlightDigit] = React.useState(0)
      const [candBrush, setCandBrush] = React.useState('blue')
      const [twoPair, setTwoPair] = React.useState(TWO_COLOR_PRESETS[0].id)
      const [twoHidden, setTwoHidden] = React.useState(() => loadTwoHidden())
      const twoPairRef = React.useRef(twoPair)
      twoPairRef.current = twoPair
      const twoHiddenRef = React.useRef(twoHidden)
      twoHiddenRef.current = twoHidden
      const [linkKind, setLinkKind] = React.useState('auto')
      const [linkFrom, setLinkFrom] = React.useState(null)
      const [linksHidden, setLinksHidden] = React.useState(() => loadLinksHidden())
      const linksHiddenRef = React.useRef(linksHidden)
      linksHiddenRef.current = linksHidden
      // 链 undo history: snapshots of {links, linkFrom} taken BEFORE each add/clear.
      // 撤销 pops the last snapshot (so 清除 can be undone too); with no history it falls
      // back to removing the last link (for freshly loaded cards with links) / cancelling the source.
      const linkHistoryRef = React.useRef([])
      const [linkUndoCount, setLinkUndoCount] = React.useState(0)
      const [selectedCells, setSelectedCells] = React.useState([])
      const [multiMode, setMultiMode] = React.useState(false)
      const selected = selectedCells.length ? selectedCells[selectedCells.length - 1] : null
      selectedCellsRef.current = selectedCells
      highlightDigitRef.current = highlightDigit
      const [focused, setFocused] = React.useState(false)
      const [hovered, setHovered] = React.useState(false)
      const [feedback, setFeedback] = React.useState({ text: '', ok: true })
      const [pinFeedback, setPinFeedback] = React.useState({ text: '', ok: true })
      const [busy, setBusy] = React.useState('')
      const [resetArmed, setResetArmed] = React.useState(false)
      const [pin, setPin] = React.useState(null)
      const [minimized, setMinimized] = React.useState(false)
      const [pinEditing, setPinEditing] = React.useState(false)
      const [pinZoom, setPinZoomState] = React.useState(() => (typeof window === 'undefined' ? 1 : loadPinZoom()))
      const zoomRef = React.useRef(pinZoom)
      const pinchRef = React.useRef(false)
      const displayModel = React.useMemo(() => editorToModel(base, editor), [base, editor])
      // ONE shared highlight state (`highlightDigit`, 0 = off). Selecting a filled
      // cell sets it to that cell's digit — exactly like clicking the matching 高亮
      // digit button — so the 高亮 buttons (and the pinned overlay) read/write the
      // same state. Selecting an empty cell clears it; editing the selected cell
      // (e.g. filling it) updates it too. The old implicit selectedValueDigit
      // fallback is gone; there is no second source of truth.
      const selectedEntry = selected ? displayModel.values.get(selected) : null
      const selectedValueDigit = selectedEntry ? Number(selectedEntry.digit) : 0
      const autoHlSigRef = React.useRef('')
      const patternHighlight = (prev) => (prev === 'xy' ? 'xy' : 0)
      React.useEffect(() => {
        const sig = (selected || '') + ':' + String(selectedValueDigit || 0)
        if (autoHlSigRef.current === sig) return
        const prevSig = autoHlSigRef.current
        autoHlSigRef.current = sig
        // Explicit digit-focus switches only:
        //  - selecting a filled cell sets its digit (handled here and in selectCell);
        //  - filling a cell sets the filled digit;
        //  - clearing a filled selected cell / undo drops the digit focus (pattern views stay).
        // Selecting an EMPTY cell (single or multi) and Escape/deselect never clear the
        // highlight: it is sticky until another explicit highlight/fill/filled-cell/清除/0.
        if (selectedValueDigit) { setHighlightDigit(selectedValueDigit); return }
        if (selected) {
          const prevCell = prevSig.split(':')[0]
          const prevDigit = Number(prevSig.split(':')[1]) || 0
          if (prevCell === selected && prevDigit !== 0) setHighlightDigit((prev) => patternHighlight(prev))
        }
      }, [selected, selectedValueDigit])
      const initialAnnotationsSig = React.useMemo(() => annotationsSignature(initial), [initial])
      const annotationsDirty = annotationsSignature(editor) !== initialAnnotationsSig
      const edited = displayModel.state.stateId !== base.state.stateId || annotationsDirty
      // Sticky editor state: once a selection, multi-select mode or a highlight is
      // active, the toolbar must not vanish just because focus/hover left the card
      // (clicking 多选 in some browsers blurs the figure; clicking outside/typing
      // in the composer also drops focus). Focus loss alone never clears them.
      const keepEditorState = () => multiModeRef.current || selectedCellsRef.current.length > 1 || highlightDigitRef.current !== 0
      const showToolbar = alwaysShowToolbar || (!pin && (focused || hovered || multiMode || selectedCells.length > 0 || highlightDigit !== 0))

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

      // Right-sidebar live state: debounce edits + 4s heartbeat to /sudoku-board/sidebar.
      React.useEffect(() => {
        if (!liveSync || typeof window === 'undefined' || typeof fetch !== 'function') return undefined
        let cancelled = false
        let timer = null
        const push = () => {
          if (cancelled) return
          let state
          try { state = makeSnapshot(base, editor, displayModel, 'live') } catch { return }
          fetch('/sudoku-board/sidebar', {
            method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
            body: JSON.stringify({ sessionId: sessionId || 'sidebar', at: Date.now(), state }),
          }).catch(() => { /* best effort; tags still save snapshots */ })
        }
        timer = setTimeout(push, 180)
        const interval = setInterval(push, 4000)
        return () => { cancelled = true; clearTimeout(timer); clearInterval(interval) }
      }, [liveSync, base, editor, displayModel, sessionId])

      // 多选 is purely a selection tool for the user (mark cells to focus on): it never
      // inserts a composer quote/reference and never steals focus. Selected cells are
      // carried by the 记录/分析/提示 tag (e.g. @Mefr#stateId:analyze[r2c1,r2c8]).

      // Latest-card one-way live sync: lets a no-quote command ("全标候选", "下一步") read the
      // current board from `sudoku_board({action:"current"})` / `apply` without a selection tag.
      // Cards only push; they never overwrite local edits from the Host. Paused while the
      // right sidebar is the active editor (the sidebar has its own live sync).
      React.useEffect(() => {
        if (sidebarMode || !sessionId || sessionId === 'sidebar' || typeof window === 'undefined' || typeof fetch !== 'function') return undefined
        let cancelled = false
        let timer = null
        const push = () => {
          if (cancelled) return
          const root = rootRef.current
          if (!root || !isLatestBoardCard(root)) return
          if (isSidebarActive()) return
          let state
          try { state = makeSnapshot(base, editor, displayModel, 'live') } catch { return }
          fetch('/sudoku-board/live', {
            method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
            body: JSON.stringify({ sessionId, state, at: Date.now() }),
          }).catch(() => { /* best effort; the next edit/selection retries */ })
        }
        timer = setTimeout(push, 360)
        const interval = setInterval(push, 4000)
        const onCards = () => { if (timer) clearTimeout(timer); timer = setTimeout(push, 120) }
        window.addEventListener('sudoku-board:cards-changed', onCards)
        return () => {
          cancelled = true
          if (timer) clearTimeout(timer)
          clearInterval(interval)
          window.removeEventListener('sudoku-board:cards-changed', onCards)
        }
      }, [sidebarMode, sessionId, base, editor, displayModel])

      React.useEffect(() => () => {
        if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
        if (pinFeedbackTimer.current) clearTimeout(pinFeedbackTimer.current)
        if (resetTimer.current) clearTimeout(resetTimer.current)
        if (longPressRef.current && longPressRef.current.timer) clearTimeout(longPressRef.current.timer)
        if (dragSelectRef.current) {
          window.removeEventListener('pointermove', dragSelectRef.current.onMove, true)
          window.removeEventListener('pointerup', dragSelectRef.current.onUp, true)
          window.removeEventListener('pointercancel', dragSelectRef.current.onCancel, true)
          dragSelectRef.current = null
        }
        if (endDragRef.current) endDragRef.current()
      }, [])

      React.useEffect(() => {
        if (typeof document === 'undefined') return undefined
        const onDocPointer = (event) => {
          const root = rootRef.current
          if (!root) return
          let inside = false
          try { inside = root.contains(event.target) } catch { inside = false }
          if (inside || hasClass(event.target, '[data-sb-pin]')) return
          // Focus loss / clicking outside must not kill highlight or multi-select.
          // Keep selection + multi mode + highlight while either is active (card and
          // pinned overlay); plain single-cell selection still clears like before,
          // and the always-on sidebar keeps clearing on outside clicks.
          const keep = !sidebarMode && keepEditorState()
          setFocused(false)
          setHovered(false)
          if (!keep) clearSelection()
          setPinEditing(false)
          setResetArmed(false)
          try {
            // Blur the actual focused descendant (a toolbar button may hold focus),
            // not just the figure; onRootBlur keeps the sticky state.
            const active = document.activeElement
            if (active && root.contains(active) && typeof active.blur === 'function') active.blur()
            else if (root.contains(document.activeElement)) root.blur()
          } catch { /* ignore */ }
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
        const root = rootRef.current
        const boardEl = boardRef.current
        if (!pinEnabled || isSidebarActive() || typeof window === 'undefined' || typeof document === 'undefined' || !root || !boardEl) { clearPin(); return }
        let br
        try { br = boardEl.getBoundingClientRect() } catch { return }
        const vp = scrollViewportFor(root)
        // Covered share above the scrollport top: 0 = fully visible, 0.8 = only the bottom 20% remains.
        const hiddenRatio = (vp.top - br.top) / Math.max(1, br.height || 1)
        const threshold = pinnedRef.current ? PIN_RELEASE_RATIO : PIN_TRIGGER_RATIO
        if (!isLatestBoardCard(root) || hiddenRatio < threshold) { clearPin(); return }
        const visibleHeight = Math.max(240, Math.min(window.innerHeight, vp.height || window.innerHeight))
        const maxByHeight = Math.max(200, Math.min(PIN_MAX_WIDTH, visibleHeight * PIN_HEIGHT_FRACTION - PIN_HEADER_ALLOWANCE))
        const maxByWidth = Math.max(200, Math.min(PIN_MAX_WIDTH, (vp.width || window.innerWidth) - 16))
        const vw = window.innerWidth || 0
        const vh = window.innerHeight || 0
        let baseWidth
        if (vw >= 1024) {
          // Desktop default is much larger than the compact mobile board; zoom scales it.
          const desktopMax = Math.max(320, Math.min(PIN_DESKTOP_MAX_WIDTH, vw - 32))
          const fitWithToolbar = Math.max(320, Math.floor(Math.max(420, vh - 180) / 0.9865))
          baseWidth = Math.round(Math.max(300, Math.min(Math.max(br.width, PIN_DESKTOP_MIN_WIDTH), desktopMax, fitWithToolbar)))
        } else {
          baseWidth = Math.round(Math.max(200, Math.min(br.width, maxByWidth, maxByHeight)))
        }
        const maxZoomWidth = Math.max(160, Math.min(Math.max(160, vw - 8), Math.floor(Math.max(160, vh - 12) / 0.9865) - 8))
        const width = Math.round(clampNumber(baseWidth * clampPinZoom(zoomRef.current), Math.min(160, baseWidth), Math.max(160, maxZoomWidth)))
        const defaultLeft = Math.round(Math.max(vp.left + 8, Math.min(br.left + br.width / 2 - width / 2, vp.right - 8 - width)))
        const defaultTop = Math.round(Math.max(0, vp.top) + PIN_GAP)
        let left = defaultLeft
        let top = defaultTop
        let anchorX = defaultLeft + width
        let anchorY = defaultTop
        const anchor = anchorRef.current
        if (anchor) {
          // A persisted drag position wins over the scroll-pinned spot; the mini
          // button and expanded board share its top-right anchor.
          anchorX = anchor.x
          anchorY = anchor.y
          let measured = 0
          try { const pinDom = document.querySelector('[data-sb-pin]'); if (pinDom) measured = pinDom.getBoundingClientRect().height } catch { measured = 0 }
          const estHeight = (measured > 0 ? measured : Math.round(width * (730 / 740) + 16) + 44)
          left = Math.round(clampNumber(anchorX - width, 4, Math.max(4, vw - width - 4)))
          top = Math.round(clampNumber(anchorY, 4, Math.max(4, vh - Math.min(Math.max(80, vh - 8), estHeight) - 4)))
          if (!minimizedRef.current) {
            const nextX = left + width
            if (nextX !== anchorX || top !== anchorY) anchorRef.current = { x: nextX, y: top }
            anchorX = nextX
            anchorY = top
          }
        }
        const next = {
          top, left, width,
          miniLeft: Math.round(clampNumber(anchorX - PIN_MINI_SIZE, 4, Math.max(4, vw - PIN_MINI_SIZE - 4))),
          miniTop: Math.round(clampNumber(anchorY, 4, Math.max(4, vh - PIN_MINI_SIZE - 4))),
          anchorX, anchorY,
        }
        const prev = pinnedRef.current
        if (!prev || Object.keys(next).some((k) => prev[k] !== next[k])) { pinnedRef.current = next; setPin(next) }
      }, [pinEnabled])

      React.useEffect(() => {
        if (!pinEnabled || typeof window === 'undefined') return undefined
        let raf = 0
        const notify = () => { try { window.dispatchEvent(new Event('sudoku-board:cards-changed')) } catch { /* ignore */ } }
        const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; updatePin() }) }
        const timer = setTimeout(notify, 0)
        const events = ['scroll', 'resize', 'orientationchange', 'sudoku-board:cards-changed', 'sudoku-board:sidebar-open-changed']
        events.forEach((name) => window.addEventListener(name, schedule, name === 'scroll'))
        schedule()
        return () => {
          if (raf) cancelAnimationFrame(raf)
          clearTimeout(timer)
          events.forEach((name) => window.removeEventListener(name, schedule, name === 'scroll'))
          setTimeout(notify, 0)
        }
      }, [updatePin, pinEnabled])

      React.useEffect(() => {
        if (!pinEnabled) return undefined
        const raf = requestAnimationFrame(() => updatePin())
        return () => cancelAnimationFrame(raf)
      }, [updatePin, pinEnabled, editor, mode, resetArmed, selectedCells, pin, minimized, pinEditing, pinZoom])

      // Desktop wheel/trackpad zoom over the expanded panel (button anchor fixed).
      React.useEffect(() => {
        if (!pinEnabled || typeof window === 'undefined') return undefined
        const onWheel = (event) => {
          if (!pinnedRef.current || minimizedRef.current || !hasClass(event.target, '[data-sb-pin]')) return
          const delta = Number(event.deltaY) || 0
          if (!delta) return
          if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          applyPinZoom((zoomRef.current || 1) * (delta < 0 ? 1.12 : 1 / 1.12))
        }
        window.addEventListener('wheel', onWheel, { passive: false, capture: true })
        return () => window.removeEventListener('wheel', onWheel, { capture: true })
      }, [pinEnabled, applyPinZoom])

      // Touch pinch zoom (two pointers in the panel); drag is cancelled while
      // pinching and the click after a pinch is suppressed.
      React.useEffect(() => {
        if (!pinEnabled || typeof window === 'undefined') return undefined
        const pointers = new Map()
        let pinch = null
        const onDown = (event) => {
          if (event.pointerType === 'mouse' || !pinnedRef.current || minimizedRef.current || !hasClass(event.target, '[data-sb-pin]')) return
          pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
          if (pointers.size === 2) {
            if (endDragRef.current) endDragRef.current()
            const pts = Array.from(pointers.values())
            pinch = { startDist: Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)), startZoom: zoomRef.current || 1 }
            pinchRef.current = true
            if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          }
        }
        const onMove = (event) => {
          if (!pinch || !pointers.has(event.pointerId)) return
          pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
          const pts = Array.from(pointers.values())
          if (pts.length < 2) return
          if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          applyPinZoom(pinch.startZoom * (Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) / pinch.startDist))
        }
        const onEnd = (event) => {
          if (!pointers.has(event.pointerId)) return
          pointers.delete(event.pointerId)
          if (pinch && pointers.size < 2) { pinch = null; pinchRef.current = false; suppressClickRef.current = Date.now() }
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

      const showFeedback = (text, ok, pinMode) => {
        const setter = pinMode ? setPinFeedback : setFeedback
        const timer = pinMode ? pinFeedbackTimer : feedbackTimer
        setter({ text, ok })
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => setter({ text: '', ok: true }), 3000)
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
        // Any pointerdown inside this card (cell, toolbar option, 多选 toggle, tag…)
        // means the following blur is an in-card focus move, not leaving the editor.
        rootPointerRef.current = Date.now()
        setFocused(true)
        if (!hasClass(event.target, 'button')) focusRoot()
      }
      const onRootBlur = (event) => {
        // Safari/WebKit (and some touch browsers) blur the figure with
        // relatedTarget=null when a toolbar button is clicked; a pointerdown inside
        // the card just happened, so treat this blur as internal and keep focus.
        if (Date.now() - (rootPointerRef.current || 0) < 600) { rootPointerRef.current = 0; return }
        let inside = false
        try {
          const related = event && event.relatedTarget ? event.relatedTarget : null
          // The pinned overlay's toolbar/tag/zoom buttons are in a body portal,
          // so `root.contains(relatedTarget)` is false even though they belong
          // to this card. Treat focus moving into [data-sb-pin] as still inside;
          // otherwise clicking 多选 (or any overlay button) clears the selection
          // and hides the pinned toolbar.
          inside = Boolean(related && (
            (event.currentTarget && event.currentTarget.contains(related))
            || (typeof related.closest === 'function' && related.closest('[data-sb-pin]'))
          ))
        } catch { inside = false }
        if (inside) return
        // Non-focusable elements inside the overlay (e.g. a label/span) blur the
        // figure with relatedTarget=null; a recent pointerdown inside the pin
        // portal is the same "stay in the editor" case.
        if (Date.now() - (pinPointerRef.current || 0) < 600) return
        setFocused(false)
        setResetArmed(false)
        // Focus loss alone must not invalidate an active highlight or multi-select:
        // keep selection/multi/highlight in those cases (the toolbar stays sticky).
        // Plain single-cell selection without highlight/multi still clears on blur;
        // the sidebar keeps its always-on editor behavior (outside click clears).
        if (sidebarMode) { clearSelection(); return }
        if (keepEditorState()) return
        clearSelection()
      }

      // Sticky highlight: selection handlers never clear it on empty cells; see the
      // autoHl effect above and selectCell's explicit filled-cell switch.

      // Unified selection: plain click = single; Ctrl/Cmd+click toggles;
      // Shift+click selects the anchor→clicked rectangle; while multi-select is
      // active (long press / Ctrl / Shift) plain clicks toggle membership.
      const selectCell = (cell, event) => {
        if (suppressCellClickRef.current) { suppressCellClickRef.current = false; return }
        if (pin && Date.now() - suppressClickRef.current < 320) return
        if (cellIndexOf(cell) < 0) return
        const native = event && typeof event === 'object' ? event : {}
        const cur = selectedCellsRef.current.slice()
        const wasMulti = multiModeRef.current
        let next
        let anchor = selectAnchorRef.current || cell
        let multi = wasMulti
        if (native.shiftKey) {
          anchor = selectAnchorRef.current || cell
          next = rangeCells(anchor, cell).filter((c) => c !== cell).concat([cell])
          multi = next.length > 1 || wasMulti
        } else if (native.ctrlKey || native.metaKey || wasMulti) {
          if (cur.indexOf(cell) >= 0) {
            next = cur.filter((c) => c !== cell)
            if (!next.length) {
              if (wasMulti) {
                setSelectionState([], { anchor: null, multi: true })
                setFocused(true)
                setResetArmed(false)
                focusRoot()
                if (pin) setPinEditing(true)
                return
              }
              clearSelection(); if (pin) setPinEditing(false); setResetArmed(false); return
            }
            anchor = next[next.length - 1]
          } else { next = cur.concat([cell]); anchor = cell }
          multi = wasMulti || next.length > 1
        } else { next = [cell]; anchor = cell; multi = false }
        setSelectionState(next, { anchor, multi })
        // Explicit digit-focus switch: clicking a filled cell (add/toggle/single) focuses
        // its digit, exactly like clicking the matching 高亮 button. Clicking an empty cell
        // leaves the current highlight alone (sticky), whether single or multi-select.
        const clickedEntry = displayModel.values.get(cell)
        if (clickedEntry) setHighlightDigit(Number(clickedEntry.digit))
        setFocused(true)
        setResetArmed(false)
        focusRoot()
        if (pin) { setPinEditing(true); clearPinFeedback() }
        // 链 mode works on candidate glyphs (hit targets), not cell backgrounds; nudge the user.
        if (mode === 'link' && !native.shiftKey && !native.ctrlKey && !native.metaKey && !wasMulti) showFeedback('链：请直接点候选数字（先点起点，再点终点）；不是点格子空白', false, Boolean(pin))
      }

      // Drag-rectangle multi-select while 多选 is on (mouse or touch; the SVG
      // switches to touch-action:none in that mode so a drag selects cells
      // instead of scrolling the page). A plain tap still toggles one cell via
      // the trailing click; a drag suppresses that click.
      const dragSelectRef = React.useRef(null)

      // Long press (mouse hold or touch, 500ms, ≤6px) enters multi-select and
      // adds this cell; only the click trailing this press is suppressed.
      const handleCellPointerDown = (cell, event) => {
        if (!event || (typeof event.button === 'number' && event.button !== 0)) return
        suppressCellClickRef.current = false
        if (multiModeRef.current && !pin) {
          const pid = event.pointerId
          const sx = Number(event.clientX) || 0
          const sy = Number(event.clientY) || 0
          let moved = false
          let lastCell = cell
          const same = (ev) => pid === undefined || ev.pointerId === undefined || ev.pointerId === pid
          const onMove = (ev) => {
            if (!same(ev)) return
            const dx = (Number(ev.clientX) || 0) - sx
            const dy = (Number(ev.clientY) || 0) - sy
            if (!moved && Math.hypot(dx, dy) <= 6) return
            moved = true
            if (ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
            const target = cellFromPoint(ev.clientX, ev.clientY)
            if (target && target !== lastCell) {
              lastCell = target
              const range = rangeCells(cell, target)
              setSelectionState(range, { anchor: cell, multi: true })
              setFocused(true)
              setResetArmed(false)
              focusRoot()
            }
          }
          const finish = (ev) => {
            window.removeEventListener('pointermove', onMove, true)
            window.removeEventListener('pointerup', onUp, true)
            window.removeEventListener('pointercancel', onCancel, true)
            dragSelectRef.current = null
            if (moved) {
              suppressCellClickRef.current = true
              setTimeout(() => { suppressCellClickRef.current = false }, 380)
              if (ev && ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
            }
          }
          const onUp = (ev) => { if (same(ev)) finish(ev) }
          const onCancel = (ev) => { if (same(ev)) finish(ev) }
          dragSelectRef.current = { onMove, onUp, onCancel }
          window.addEventListener('pointermove', onMove, true)
          window.addEventListener('pointerup', onUp, true)
          window.addEventListener('pointercancel', onCancel, true)
          return
        }
        if (longPressRef.current && longPressRef.current.timer) clearTimeout(longPressRef.current.timer)
        const pid = event.pointerId
        const sx = Number(event.clientX) || 0
        const sy = Number(event.clientY) || 0
        const press = { cell, timer: null, done: false }
        const same = (ev) => pid === undefined || ev.pointerId === undefined || ev.pointerId === pid
        const finish = () => {
          if (press.timer) { clearTimeout(press.timer); press.timer = null }
          window.removeEventListener('pointermove', onMove, true)
          window.removeEventListener('pointerup', onUp, true)
          window.removeEventListener('pointercancel', onCancel, true)
          if (longPressRef.current === press) longPressRef.current = null
          press.done = true
        }
        const onMove = (ev) => { if (same(ev) && Math.hypot((Number(ev.clientX) || 0) - sx, (Number(ev.clientY) || 0) - sy) > 6) finish() }
        const onUp = (ev) => { if (same(ev)) finish() }
        const onCancel = (ev) => { if (same(ev)) finish() }
        press.timer = setTimeout(() => {
          press.timer = null
          if (press.done) return
          suppressCellClickRef.current = true
          const cur = selectedCellsRef.current.slice()
          const next = cur.length === 0 ? [cell] : cur.indexOf(cell) >= 0 ? cur : cur.concat([cell])
          setSelectionState(next, { anchor: cell, multi: true })
          const pressEntry = displayModel.values.get(cell)
          if (pressEntry) setHighlightDigit(Number(pressEntry.digit))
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
        if (next !== 'digit' && next !== 'candidate' && next !== 'color' && next !== 'border' && next !== 'highlight' && next !== 'link' && next !== 'candcolor' && next !== 'two') return
        if (isClassic && next === 'border') return
        setMode(next)
        setLinkFrom(null)
        setResetArmed(false)
      }
      React.useEffect(() => {
        if (isClassic && mode === 'border') setMode(DEFAULT_TOOL)
      }, [isClassic, mode])
      const handleHighlight = (digit) => {
        const d = digit === 'xy' ? 'xy' : (Number(digit) || 0)
        if (d === 0) {
          setHighlightDigit(0)
          clearSelection()
          setResetArmed(false)
          return
        }
        setHighlightDigit((prev) => (prev === d ? 0 : d))
        setResetArmed(false)
      }
      const handleLinkKind = (kind) => {
        if (kind === 'strong' || kind === 'weak' || kind === 'auto') setLinkKind(kind)
        setResetArmed(false)
      }
      const pushLinkHistory = (linksBefore, sourceBefore) => {
        const stack = linkHistoryRef.current
        stack.push({ links: cloneLinks(linksBefore), linkFrom: sourceBefore ? { cell: sourceBefore.cell, digit: Number(sourceBefore.digit) } : null })
        if (stack.length > 80) stack.splice(0, stack.length - 80)
        setLinkUndoCount(stack.length)
      }
      // A candidate endpoint is restorable only if the cell is still empty and still has
      // that candidate (undo after a fill/edit must not resurrect stale links).
      const linkEndpointAlive = (end) => Boolean(end && end.cell && Number.isInteger(Number(end.digit)) && editor.values[end.cell] === undefined && Array.isArray(editor.candidates[end.cell]) && editor.candidates[end.cell].indexOf(Number(end.digit)) >= 0)
      const handleLinkClear = () => {
        const beforeLinks = cloneLinks(editor.links)
        if (beforeLinks.length > 0 || linkFrom) pushLinkHistory(beforeLinks, linkFrom)
        setEditor((prev) => { if (!prev.links || prev.links.length === 0) return prev; return Object.assign({}, prev, { links: [] }) })
        setLinkFrom(null)
        if (linksHiddenRef.current) { linksHiddenRef.current = false; setLinksHidden(false); saveLinksHidden(false) }
        setResetArmed(false)
        showFeedback('已清除全部链（「撤销」可恢复）', true)
      }
      // 撤销: restore the pre-action snapshot (removes the last added link and restores the
      // source; undoes 清除); with an empty history remove the last link; else cancel source.
      const handleLinkUndo = () => {
        const stack = linkHistoryRef.current
        // Undo is a link edit → make sure the result is visible.
        if (linksHiddenRef.current) { linksHiddenRef.current = false; setLinksHidden(false); saveLinksHidden(false) }
        if (stack.length > 0) {
          const snap = stack.pop()
          setLinkUndoCount(stack.length)
          const restored = cloneLinks(snap.links).filter((link) => linkEndpointAlive(link.from) && linkEndpointAlive(link.to))
          const src = snap.linkFrom && linkEndpointAlive(snap.linkFrom) ? { cell: snap.linkFrom.cell, digit: Number(snap.linkFrom.digit) } : null
          setEditor((prev) => Object.assign({}, prev, { links: restored }))
          setLinkFrom(src)
          setResetArmed(false)
          showFeedback('已撤销上一步链操作（现 ' + String(restored.length) + ' 条链）', true)
          return
        }
        if (linkFrom) {
          setLinkFrom(null)
          setResetArmed(false)
          showFeedback('已取消链起点', true)
          return
        }
        const cur = Array.isArray(editor.links) ? editor.links : []
        if (cur.length > 0) {
          const next = cloneLinks(cur).slice(0, -1)
          setEditor((prev) => Object.assign({}, prev, { links: cloneLinks(prev.links).slice(0, -1) }))
          setResetArmed(false)
          showFeedback('已撤销最后一条链（剩 ' + String(next.length) + ' 条）', true)
        }
      }
      // 隐藏/显示全部链: view-only — links stay in the editor/snapshot (not part of stateId),
      // rendering simply omits lines + source ring. Hiding also clears the pending source.
      const handleLinkHideToggle = () => {
        const next = !linksHiddenRef.current
        linksHiddenRef.current = next
        setLinksHidden(next)
        saveLinksHidden(next)
        if (next) {
          const count = Array.isArray(editor.links) ? editor.links.length : 0
          setLinkFrom(null)
          showFeedback('已隐藏全部链（' + String(count) + ' 条；数据保留，点「显示」恢复）', true)
        } else {
          showFeedback('已显示全部链', true)
        }
        setResetArmed(false)
      }
      // 链 tool: click candidate glyphs (not cells). First click sets the source;
      // clicking another candidate adds strong/weak link (auto or explicit) and
      // advances the source; clicking unrelated candidates moves the source there.
      const handleLinkCandidate = (cell, digit, pushPin) => {
        const note = (text, ok) => showFeedback(text, ok, pushPin)
        const d = Number(digit)
        if (!Number.isInteger(d) || d < 1 || d > 9) return
        if (editor.values[cell] !== undefined || (editor.candidates[cell] || []).indexOf(d) < 0) { note(cell + ' 没有候选 ' + String(d), false); return }
        // Editing links while hidden auto-shows them (you're about to see a new chain).
        if (linksHiddenRef.current) { linksHiddenRef.current = false; setLinksHidden(false); saveLinksHidden(false) }
        const end = { cell, digit: d }
        const from = linkFrom
        if (!from) {
          setLinkFrom(end)
          note('链起点 ' + cell + ':' + String(d) + '；再点第二个候选', true)
          return
        }
        if (from.cell === cell && from.digit === d) {
          setLinkFrom(null)
          note('已取消链起点', true)
          return
        }
        const relation = linkRelation(base, editor, from, end)
        if (relation.error) {
          setLinkFrom(end)
          note('不能连链：' + relation.error + '；已把起点改到 ' + cell + ':' + String(d), false)
          return
        }
        const result = addEditorLink(editor, base, from, end, linkKind)
        if (result.error) { note(result.error, false); return }
        pushLinkHistory(editor.links, from)
        setEditor(result.editor)
        setLinkFrom(end)
        const kindLabel = linkKind === 'auto' ? '自动判为' : '手动'
        note((result.kind === 'strong' ? '强链' : '弱链') + ' ' + from.cell + ':' + String(from.digit) + ' — ' + cell + ':' + String(d) + '（' + kindLabel + '；继续点候选可延长）', true)
      }
      const handleCandBrush = (name) => {
        if (typeof name === 'string' && name !== '') setCandBrush(name)
        setResetArmed(false)
      }
      // 双色 tool (T): presets + candidate starts. Networks are NOT stored as painted
      // candColors; only {presetId: 'rNcM:D'} lives in editor.twoNets and the overlay is
      // derived from the current candidates on every render (reactive). Each preset pair
      // button toggles THAT network's display: shown → hidden (start kept), hidden/unset →
      // shown + selected for candidate editing. There is no 清除 button: cancel a net by
      // clicking its start candidate again, or hide it with its colour pair.
      const updateTwoHidden = (next) => {
        const list = normalizeTwoHidden(next)
        twoHiddenRef.current = list
        setTwoHidden(list)
        saveTwoHidden(list)
      }
      const handleTwoPair = (id) => {
        const preset = twoPresetById(id)
        setResetArmed(false)
        const nets = normalizeTwoNets(editor.twoNets)
        const start = nets[preset.id] || ''
        const hiddenNow = twoHiddenRef.current.indexOf(preset.id) >= 0
        const on = Boolean(start) && !hiddenNow
        if (on) {
          updateTwoHidden(twoHiddenRef.current.concat([preset.id]))
          if (twoPairRef.current === preset.id) { twoPairRef.current = ''; setTwoPair('') }
          showFeedback('已隐藏「' + preset.label + '」双色网（起点 ' + start + ' 保留；再点该颜色对重新显示）', true, Boolean(pin))
          return
        }
        if (hiddenNow) updateTwoHidden(twoHiddenRef.current.filter((item) => item !== preset.id))
        twoPairRef.current = preset.id
        setTwoPair(preset.id)
        if (start) showFeedback('已显示「' + preset.label + '」双色网（起点 ' + start + '；点其它候选可换起点，再点 ' + start + ' 取消该网；再点该颜色对可隐藏）', true, Boolean(pin))
        else showFeedback('已选颜色对 ' + preset.label + '：点盘面候选数设为起点（再点该颜色对可隐藏）', true, Boolean(pin))
      }
      const handleCandColorClear = () => {
        // 清除 in 候选色 K = clear ONLY candidate-number colours (non-white candColors).
        // 双值 white boxes (white candColors + auto-follow) and 双色 networks (twoNets + hidden
        // flags) are NOT touched — the user explicitly wants them preserved.
        const cur = cloneCandColors(editor.candColors)
        let removed = 0
        for (const cell of Object.keys(cur)) for (const d of Object.keys(cur[cell])) if (cur[cell][d] !== 'white') removed += 1
        if (removed === 0) return
        setEditor((prev) => {
          const next = cloneCandColors(prev.candColors)
          let n = 0
          for (const cell of Object.keys(next)) {
            for (const d of Object.keys(next[cell])) {
              if (next[cell][d] !== 'white') { delete next[cell][d]; n += 1 }
            }
            if (Object.keys(next[cell]).length === 0) delete next[cell]
          }
          if (n === 0) return prev
          return Object.assign({}, prev, { candColors: next })
        })
        setResetArmed(false)
        showFeedback('已清除 ' + String(removed) + ' 个候选色（双值白框与双色网保留）', true)
      }
      // 双值 quick toggle (next to 多选, any mode, key B): colour every current bi-local candidate 'white' (white background
      // box). Stored in editor.candColors / snapshot.candColors / live, independent of the
      // 高亮 state; clicking again removes all white entries (other colours kept); 清除
      // clears every candidate colour including white.
      const handleBiLocalColor = () => {
        setResetArmed(false)
        const whiteCount = countCandColorName(editor.candColors, 'white')
        if (biLocalAuto || whiteCount > 0) {
          setBiLocalAuto(false)
          saveBiLocalAuto(false)
          setEditor((prev) => {
            const next = cloneCandColors(prev.candColors)
            let removed = 0
            for (const cell of Object.keys(next)) {
              for (const d of Object.keys(next[cell])) if (next[cell][d] === 'white') { delete next[cell][d]; removed += 1 }
              if (Object.keys(next[cell]).length === 0) delete next[cell]
            }
            if (removed === 0) return prev
            return Object.assign({}, prev, { candColors: next })
          })
          showFeedback('已取消双值格白框并关闭自动跟随（移除 ' + String(whiteCount) + ' 个 white；其它候选色保留）', true, Boolean(pin))
          return
        }
        // Enable auto-follow and sync immediately.
        setBiLocalAuto(true)
        saveBiLocalAuto(true)
        const plan = biLocalWhitePlan(displayModel, editor.candColors)
        const next = syncBiLocalWhites(editor, displayModel)
        if (next !== editor) setEditor(next)
        if (!plan.keys.length) {
          showFeedback('已开启双值格自动白框；当前没有双值格（同一数字在行/列/宫恰好 2 格候选；候选变化会自动跟随；再点双值关闭）', true, Boolean(pin))
          return
        }
        if (!plan.target.length) {
          showFeedback('已开启双值格自动白框；当前 ' + String(plan.skipped.length) + ' 个双值格候选都已有其它候选色，保留未覆盖（盘面变化会自动跟随；再点双值关闭）', true, Boolean(pin))
          return
        }
        showFeedback('已开启双值格自动白框：' + String(plan.target.length) + ' 个候选 white'
          + (plan.skipped.length ? '；' + String(plan.skipped.length) + ' 个已有其它候选色，保留未覆盖' : '')
          + '；盘面变化自动跟随（再点双值关闭）', true, Boolean(pin))
      }
      const handleTwoCandidateTap = (cell, digit, pushPin) => {
        const note = (text, ok) => showFeedback(text, ok, pushPin !== undefined ? pushPin : Boolean(pin))
        if (!twoPairRef.current) {
          note('请先点一个颜色对（显示它）再点盘面候选数设为起点；已显示的再点颜色对会隐藏', false)
          return
        }
        const preset = twoPresetById(twoPairRef.current)
        const start = cell + ':' + String(digit)
        const nets = normalizeTwoNets(editor.twoNets)
        const existing = nets[preset.id] || ''
        if (existing === start) {
          const next = Object.assign({}, nets)
          delete next[preset.id]
          setEditor(Object.assign({}, editor, { twoNets: next }))
          setResetArmed(false)
          note('已取消「' + preset.label + '」双色网（起点 ' + start + ' 已移除）；其它颜色对保留', true)
          return
        }
        const plan = strongTwoColorPlan(displayModel, start, preset)
        if (!plan.nodes.length) {
          note(cell + ':' + String(digit) + ' 不在强关系网中（需同格恰 2 候选，或同一数字在行/列/宫恰 2 格候选）；未设置起点', false)
          return
        }
        const next = Object.assign({}, nets)
        let movedFrom = ''
        for (const other of TWO_COLOR_PRESETS) {
          if (other.id === preset.id || !next[other.id]) continue
          const otherPlan = strongTwoColorPlan(displayModel, next[other.id], other)
          if (otherPlan.nodes.length > 0 && otherPlan.nodes.some((node) => plan.nodes.indexOf(node) >= 0)) {
            delete next[other.id]
            movedFrom = other.label + '（起点 ' + otherPlan.start + '）'
          }
        }
        next[preset.id] = start
        setEditor(Object.assign({}, editor, { twoNets: next }))
        if (twoHiddenRef.current.indexOf(preset.id) >= 0) updateTwoHidden(twoHiddenRef.current.filter((item) => item !== preset.id))
        setResetArmed(false)
        let aCount = 0
        let bCount = 0
        for (const node of plan.nodes) { if (plan.colors.get(node) === preset.a) aCount += 1; else bCount += 1 }
        const cnA = CAND_COLOR_CN[preset.a] || preset.a
        const cnB = CAND_COLOR_CN[preset.b] || preset.b
        const conflictNote = plan.conflicts.length ? '；奇环提示 ' + String(plan.conflicts.length) + ' 条' : ''
        const oldNote = existing && existing !== start ? '（起点从 ' + existing + ' 改为 ' + start + '）' : ''
        note('双色 · ' + preset.label + '：起点 ' + start + '，' + cnA + ' ' + String(aCount) + ' / ' + cnB + ' ' + String(bCount) + ' 个候选' + oldNote
          + (movedFrom ? '；原 ' + movedFrom + ' 起点已移除（同一强关系网只保留一个颜色对）' : '')
          + '（盘面变化自动重算；再点同候选取消该网；点颜色对可隐藏）' + conflictNote, plan.conflicts.length === 0)
      }
      const handleCandidateTap = (cell, digit, event) => {
        if (mode !== 'candcolor' && mode !== 'link' && mode !== 'two') return
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
        const d = Number(digit)
        if (!Number.isInteger(d) || d < 1 || d > 9) return
        if (editor.values[cell] !== undefined) return
        if ((editor.candidates[cell] || []).indexOf(d) < 0) return
        if (mode === 'link') { handleLinkCandidate(cell, d, Boolean(pin)); return }
        if (mode === 'two') { handleTwoCandidateTap(cell, d, Boolean(pin)); return }
        const before = candColorAt(editor.candColors, cell, d)
        const next = withCandColor(editor, cell, d, candBrush)
        if (next === editor) return
        setEditor(next)
        setResetArmed(false)
        showFeedback(before === candBrush ? '已清除 ' + cell + ':' + String(d) + ' 的候选色' : '候选 ' + cell + ':' + String(d) + ' → ' + (CAND_COLOR_CN[candBrush] || candBrush) + '色', true, Boolean(pin))
      }
      const handleMultiToggle = () => {
        const next = !multiModeRef.current
        multiModeRef.current = next
        setMultiMode(next)
        setResetArmed(false)
        const pinMode = Boolean(pin)
        showFeedback(next
          ? (pinMode ? '多选：点格勾选/取消；Escape 退出' : '多选：点格勾选/取消；按住拖动可框选一片；Escape 退出')
          : '已退出多选（保留当前选区）', true, pinMode)
      }
      const runAction = (action) => {
        const all = selectedCellsRef.current.slice()
        // Classic givens are locked for digits/candidates, but 着色 is a free annotation and may paint any cell.
        const cells = isClassic && action.type !== 'color' ? all.filter((cell) => !isGivenCell(cell)) : all
        if (!cells.length) return
        setLinkFrom(null)
        if (action.type === 'fill') {
          const filledDigit = Number(action.digit)
          if (Number.isInteger(filledDigit) && filledDigit >= 1 && filledDigit <= 9) setHighlightDigit(filledDigit)
        }
        setEditor((prev) => pruneEditorAnnotations(cells.reduce((ed, cell) => applyEditorAction(ed, Object.assign({}, action, { cell })), prev)))
        setResetArmed(false)
      }

      // Keyboard parity: Q/W/E/R switch tools; 1–9 act like clicking the current
      // digit option on ALL selected cells; Backspace/Delete/0 = clear; Escape
      // clears selection. A single listener reads the latest handler from a ref
      // (no re-subscription on every edit).
      const keyHandlerRef = React.useRef(null)
      keyHandlerRef.current = (event) => {
        if (!event || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.isComposing) return
        const target = event.target
        if (target && target.nodeType === 1) {
          const tag = String(target.tagName || '').toUpperCase()
          if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable || hasClass(target, '[contenteditable="true"], [contenteditable=""]')) return
        }
        const key = String(event.key || '')
        const kill = (ev) => { if (ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } } try { ev.stopPropagation() } catch { /* ignore */ } }
        if (key === 'Escape' && (selectedCellsRef.current.length || linkFrom || multiModeRef.current)) {
          // Escape exits selection/multi (explicit), but keeps the sticky highlight;
          // use 0 / 清除 (or re-click the active highlight button) to clear it.
          clearSelection()
          setLinkFrom(null)
          if (pin) setPinEditing(false)
          setResetArmed(false)
          if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          return
        }
        if (!(pin ? pinEditing : showToolbar)) return
        const modeKey = TOOL_KEY_MAP[key.toLowerCase()]
        if (modeKey && !(isClassic && modeKey === 'border')) { changeMode(modeKey); kill(event); return }
        if (key.toLowerCase() === 'b') { handleBiLocalColor(); kill(event); return }
        const digit = /^[1-9]$/.test(key) ? Number(key) : 0
        const clearKey = key === 'Backspace' || key === 'Delete' || key === '0'
        if (mode === 'highlight') {
          if (key.toLowerCase() === 'x') { handleHighlight('xy'); kill(event); return }
          if (digit) { handleHighlight(digit); kill(event); return }
          if (clearKey) { handleHighlight(0); kill(event); return }
          return
        }
        if (mode === 'link') {
          if (clearKey) { handleLinkClear(); kill(event); return }
          return
        }
        if (mode === 'two') return // no 清除 in 双色: toggle a net via its colour pair or cancel its start candidate
        if (mode === 'candcolor') return
        if (!selected) {
          // No cell selected → 1–9 in 填数/候选 trigger/toggle 高亮 for that digit (same shared
          // highlight as the 高亮 tab; no board edit). Pressing the same digit again clears it.
          if (digit && (mode === 'digit' || mode === 'candidate')) { handleHighlight(digit); kill(event); return }
          return
        }
        const allCells = selectedCellsRef.current
        const cells = isClassic ? allCells.filter((c) => !isGivenCell(c)) : allCells
        const anyValue = cells.some((c) => editor.values[c] !== undefined)
        const anyCands = cells.some((c) => Array.isArray(editor.candidates[c]) && editor.candidates[c].length > 0)
        let handled = false
        if (mode === 'digit' && digit) { runAction({ type: 'fill', digit }); handled = true }
        else if (mode === 'digit' && clearKey && anyValue) { runAction({ type: 'clearValue' }); handled = true }
        else if (mode === 'candidate' && digit) { runAction({ type: 'candidate', digit }); handled = true }
        else if (mode === 'candidate' && clearKey && (anyValue || anyCands)) { runAction({ type: 'clearCandidates' }); handled = true }
        if (handled) kill(event)
      }
      React.useEffect(() => {
        if (typeof window === 'undefined') return undefined
        const listener = (event) => { if (keyHandlerRef.current) keyHandlerRef.current(event) }
        window.addEventListener('keydown', listener, true)
        return () => window.removeEventListener('keydown', listener, true)
      }, [])

      const handleReset = () => {
        if (!edited && !resetArmed) return
        if (resetArmed) {
          if (resetTimer.current) clearTimeout(resetTimer.current)
          setResetArmed(false)
          setBiLocalAuto(false)
          saveBiLocalAuto(false)
          setEditor(initial)
          setLinkFrom(null)
          linkHistoryRef.current = []
          setLinkUndoCount(0)
          if (linksHiddenRef.current) { linksHiddenRef.current = false; setLinksHidden(false); saveLinksHidden(false) }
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
        const notify = (text, ok) => showFeedback(text, ok, fromPin)
        setBusy(purpose)
        try {
          const tagCells = selectionCellsForTag(selectedCellsRef.current)
          const snapshot = makeSnapshot(base, editor, displayModel, purpose)
          if (tagCells.length > 0) snapshot.selection = tagCells
          await saveSnapshotPayload({ purpose, stateId: snapshot.stateId, snapshot })
          const info = PURPOSES[purpose]
          const ref = tagRefWithCells(snapshot.ref, tagCells)
          const payload = {
            ref,
            label: base.id + '#' + snapshot.stateId + ' · ' + info.label + (tagCells.length ? ' · ' + tagCells.join(',') : ''),
            puzzle: base.id, stateId: snapshot.stateId, purpose, summary: snapshot.summary, tag: snapshot.tag,
            cells: tagCells,
          }
          let result = null
          try { if (typeof props.insertBoardTag === 'function') result = props.insertBoardTag(payload) } catch (error) { result = { ok: false, error: error && error.message ? error.message : String(error) } }
          let ok = Boolean(result && result.ok === true)
          let fallback = false
          if (!ok && props.inputActions && typeof props.inputActions.captureInsertion === 'function' && typeof props.inputActions.insertText === 'function') {
            try {
              const span = props.inputActions.captureInsertion()
              if (span !== undefined && span !== null) { fallback = props.inputActions.insertText(ref + ' ', span) === true; ok = fallback }
            } catch { fallback = false; ok = false }
          }
          if (ok) notify(fallback ? '已插入纯文本 tag ✓' : '已插入「' + info.label + '」tag ✓', true)
          else notify('插入失败：' + (result && result.error ? String(result.error) : '输入框未就绪') + '（快照已保存）', false)
        } catch (error) {
          notify('快照保存失败：' + (error && error.message ? error.message : String(error)) + '（tag 未插入）', false)
        } finally { setBusy('') }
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

      // Free dragging: mini button or expanded panel; 3px threshold, viewport
      // clamp, persisted top-right anchor, click suppression only after a drag.
      const beginDrag = (event, kind) => {
        if (!event || dragRef.current || pinchRef.current || (typeof event.button === 'number' && event.button !== 0)) return
        const current = pinnedRef.current
        if (!current) return
        const drag = {
          kind, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false,
          startAnchor: kind === 'mini' ? { x: current.miniLeft + PIN_MINI_SIZE, y: current.miniTop } : { x: current.anchorX, y: current.anchorY },
        }
        dragRef.current = drag
        const onMove = (ev) => {
          if (!ev || (drag.pointerId !== undefined && ev.pointerId !== drag.pointerId)) return
          const dx = ev.clientX - drag.startX
          const dy = ev.clientY - drag.startY
          if (!drag.moved) {
            if (Math.abs(dx) <= 3 && Math.abs(dy) <= 3) return
            drag.moved = true
          }
          const vw = window.innerWidth
          const vh = window.innerHeight
          let minX = PIN_MINI_SIZE + 4
          let maxX = Math.max(minX, vw - 4)
          let minY = 4
          let maxY = Math.max(minY, vh - PIN_MINI_SIZE - 4)
          if (kind === 'panel') {
            const w = Number((pinnedRef.current && pinnedRef.current.width) || 200)
            let measured = 0
            try { const pinDom = document.querySelector('[data-sb-pin]'); if (pinDom) measured = pinDom.getBoundingClientRect().height } catch { measured = 0 }
            const estH = measured > 0 ? measured : Math.round(w * (730 / 740) + 16) + 44
            minX = w + 4
            maxX = Math.max(minX, vw - 4)
            maxY = Math.max(4, vh - Math.min(Math.max(80, vh - 8), estH) - 4)
          }
          anchorRef.current = { x: clampNumber(drag.startAnchor.x + dx, minX, maxX), y: clampNumber(drag.startAnchor.y + dy, minY, maxY) }
          updatePin()
          if (ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
        }
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove, true)
          window.removeEventListener('pointerup', onUp, true)
          window.removeEventListener('pointercancel', onCancel, true)
          dragRef.current = null
          endDragRef.current = null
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
          cleanup()
        }
        endDragRef.current = cleanup
        window.addEventListener('pointermove', onMove, true)
        window.addEventListener('pointerup', onUp, true)
        window.addEventListener('pointercancel', onCancel, true)
      }

      const header = base.title.trim() || base.subtitle.trim() ? h('div', { key: 'head', style: { marginBottom: sidebarMode ? '5px' : '9px', flex: sidebarMode ? '0 0 auto' : undefined } },
        base.title.trim() ? h('div', { style: { fontSize: '16.5px', fontWeight: 750, lineHeight: 1.3, color: TEXT_PRIMARY, letterSpacing: '.1px' } }, base.title) : null,
        base.subtitle.trim() ? h('div', { style: { fontSize: '12.5px', lineHeight: 1.5, color: TEXT_SECONDARY, marginTop: base.title.trim() ? '3px' : '0' } }, base.subtitle) : null) : null
      const metaRow = renderMetaRow(displayModel, { edited, busy, feedback, onTag: (purpose) => { handleTag(purpose) }, hideTag: sidebarMode, largeButtons: sidebarMode && Boolean(props && props.largeControls) })

      // Memoized board SVG: hover/focus/toolbar/mode/feedback changes must not
      // rebuild 100+ SVG nodes; handlers read the latest closures through refs.
      const cellFnsRef = React.useRef({ selectCell: null, pointerDown: null })
      cellFnsRef.current = { selectCell, pointerDown: handleCellPointerDown }
      const boardHandlers = React.useMemo(() => ({
        onSelectCell: (cell, event) => cellFnsRef.current.selectCell(cell, event),
        onCellPointerDown: (cell, event) => cellFnsRef.current.pointerDown(cell, event),
      }), [])
      const candColorMode = mode === 'candcolor'
      const linkMode = mode === 'link'
      const twoMode = mode === 'two'
      const visibleTwoNets = visibleTwoNetsFor(editor.twoNets, twoHidden)
      const twoNetCount = Object.keys(normalizeTwoNets(editor.twoNets)).length
      const candWhiteCount = countCandColorName(editor.candColors, 'white')
      const candClearableCount = Math.max(0, countCandColors(editor.candColors) - candWhiteCount)
      const visibleLinks = linksHidden ? [] : editor.links
      const linkCanUndo = linkUndoCount > 0 || (Array.isArray(editor.links) && editor.links.length > 0) || Boolean(linkFrom)
      const boardSvg = React.useMemo(() => renderBoardSvg(displayModel, Object.assign({
        selectedCells: showToolbar ? selectedCells : [], highlightDigit, links: visibleLinks, candColors: editor.candColors, twoNets: visibleTwoNets, linkSource: linksHidden ? null : linkFrom,
        onSelectCandidate: (candColorMode || linkMode || twoMode) && showToolbar ? handleCandidateTap : null,
        touchAction: multiMode ? 'none' : 'manipulation', fit: sidebarMode, theme, dark,
      }, boardHandlers)), [displayModel, showToolbar, selectedCells, highlightDigit, editor.links, editor.candColors, twoHidden, linksHidden, linkFrom, candBrush, candColorMode, linkMode, twoMode, multiMode, sidebarMode, boardHandlers, theme, dark])
      const board = h('div', {
        key: 'board', ref: boardRef, 'data-sb-board': '', 'data-sb-board-pinned': pin ? 'true' : 'false',
        style: Object.assign({ background: theme.boardBg, borderRadius: '12px', border: '1px solid ' + theme.boardBorder, padding: '2px', overflow: 'hidden', visibility: pin ? 'hidden' : 'visible' }, sidebarMode ? { flex: '1 1 auto', minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' } : {}),
      }, boardSvg)
      const biLocalActive = biLocalAuto || countCandColorName(editor.candColors, 'white') > 0
      const twoResolved = resolveTwoColorLayers(displayModel, editor.twoNets, editor.candColors)
      const twoVisibleResolved = twoHidden.length ? resolveTwoColorLayers(displayModel, visibleTwoNets, editor.candColors) : twoResolved
      const editorToolbar = showToolbar ? renderEditorToolbar({
        editor, selected, selectedCells, multiMode, mode, edited, resetArmed, colorOptions: base.colorOptions, classic: isClassic,
        onMode: changeMode, onAction: runAction, onReset: handleReset, dark, highlightDigit, onHighlight: handleHighlight,
        linkKind, linkFrom, links: editor.links, linksHidden, linkCanUndo, onLinkKind: handleLinkKind, onClearLinks: handleLinkClear, onToggleLinksHidden: handleLinkHideToggle, onUndoLink: handleLinkUndo,
        candBrush, candColorCount: countCandColors(editor.candColors), candWhiteCount, candClearableCount, twoNetCount, onCandBrush: handleCandBrush, onClearCandColors: handleCandColorClear,
        biLocalActive, biLocalAuto, onBiLocalColor: handleBiLocalColor,
        twoPair, twoLayers: twoResolved.layers, twoOverlapCount: twoVisibleResolved.overlaps.length, twoHidden, onTwoPair: handleTwoPair,
        onMultiToggle: handleMultiToggle,
        sidebarLayout: sidebarMode, largeControls: Boolean(props && props.largeControls), tagFeedback: sidebarMode ? feedback : null,
      }) : null
      const toolbar = editorToolbar ? h('div', { key: 'toolbar-wrap', style: { flex: sidebarMode ? '0 0 auto' : undefined } }, editorToolbar) : null
      const legend = base.legend.length > 0 ? h('div', { key: 'legend', style: { display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: '10px', fontSize: '12.5px', lineHeight: 1.35, color: TEXT_SECONDARY, flex: sidebarMode ? '0 0 auto' : undefined } }, base.legend.map((item, index) => renderLegendItem(item, index, theme))) : null
      const alsLegend = renderAlsLegend(editor.als, theme, displayModel)
      const notes = base.notes.length > 0 ? h('div', { key: 'notes', style: { marginTop: '8px', fontSize: '12.5px', lineHeight: 1.65, color: TEXT_SECONDARY, flex: sidebarMode ? '0 0 auto' : undefined } }, base.notes.map((note, index) => h('div', { key: 'note:' + String(index), style: { overflowWrap: 'anywhere' } }, note))) : null
      const figure = h('figure', {
        ref: rootRef, tabIndex: 0, role: 'group', 'data-sb-card': '', 'data-sb-pin-eligible': pinEnabled ? 'true' : 'false',
        'data-sb-multi-selection': multiMode ? 'true' : 'false', 'aria-label': base.title.trim() || 'sudoku-board',
        onPointerDown: onRootPointerDown, onFocus: () => setFocused(true), onBlur: onRootBlur,
        onMouseEnter: () => setHovered(true), onMouseLeave: () => setHovered(false),
        style: Object.assign({
          margin: sidebarMode ? '0' : '0 auto', padding: sidebarMode ? '7px 5px 7px' : '14px 16px 12px', width: '100%', maxWidth: sidebarMode ? 'none' : String(base.width) + 'px',
          boxSizing: 'border-box', background: CARD_BG, border: '1px solid ' + (focused ? 'var(--sb-focus-border)' : CARD_BORDER), borderRadius: sidebarMode ? '12px' : '16px',
          color: TEXT_PRIMARY, fontFamily: 'inherit', textAlign: 'left', outline: 'none',
          boxShadow: focused ? 'var(--sb-card-focus-shadow)' : 'var(--sb-card-shadow)',
        }, sidebarMode ? { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, overflow: 'hidden' } : {}),
      }, header, h('div', { key: 'meta', style: { flex: sidebarMode ? '0 0 auto' : undefined } }, metaRow), board, toolbar, alsLegend, legend, notes)

      let pinned = null
      if (pin) {
        const overlay = minimized
          ? renderPinnedMini(displayModel, { pin, theme, dark, onExpand: handleExpand, onDragStart: (event) => beginDrag(event, 'mini') })
          : renderPinnedBoard(displayModel, {
            pin, theme, dark, onCollapse: handleCollapse, onDragStart: (event) => beginDrag(event, 'panel'), editor, selected, selectedCells, multiMode, mode,
            edited, resetArmed, colorOptions: base.colorOptions, classic: isClassic, editing: pinEditing, onSelectCell: boardHandlers.onSelectCell, onCellPointerDown: boardHandlers.onCellPointerDown,
            highlightDigit, onHighlight: handleHighlight,
            linkKind, linkFrom, links: editor.links, linksHidden, linkCanUndo, onLinkKind: handleLinkKind, onClearLinks: handleLinkClear, onToggleLinksHidden: handleLinkHideToggle, onUndoLink: handleLinkUndo,
            candBrush, candColorCount: countCandColors(editor.candColors), candWhiteCount, candClearableCount, twoNetCount, onCandBrush: handleCandBrush, onClearCandColors: handleCandColorClear,
            biLocalActive, biLocalAuto, onBiLocalColor: handleBiLocalColor,
            twoPair, twoLayers: twoResolved.layers, twoOverlapCount: twoVisibleResolved.overlaps.length, twoHidden, onTwoPair: handleTwoPair,
            candColors: editor.candColors, twoNets: visibleTwoNets, linkSource: linksHidden ? null : linkFrom, onSelectCandidate: (candColorMode || linkMode || twoMode) ? handleCandidateTap : null,
            onMultiToggle: handleMultiToggle, touchAction: multiMode ? 'none' : 'manipulation',
            onPinPointerDown: () => { pinPointerRef.current = Date.now() },
            onMode: changeMode, onAction: runAction, onReset: handleReset, onTag: (purpose) => handleTag(purpose, 'pin'), busy,
            feedback: pinFeedback, zoom: pinZoom, onZoomIn: () => zoomStep(PIN_ZOOM_STEP), onZoomOut: () => zoomStep(1 / PIN_ZOOM_STEP),
          })
        const content = h(React.Fragment, null, h('style', { key: 'pin-css', 'data-sb-pin-style': '' }, PIN_BUTTON_CSS), overlay)
        pinned = (typeof document !== 'undefined' && ReactDOM && typeof ReactDOM.createPortal === 'function') ? ReactDOM.createPortal(content, document.body) : content
      }
      return h(React.Fragment, null, h('style', { key: 'sb-theme-css', 'data-sb-theme-css': '' }, THEME_CSS), figure, pinned)
    }



    const SIDEBAR_TAB_ID = 'sudoku-live'
    const SIDEBAR_TAB_KIND = 'sudoku-live'
    const SIDEBAR_TAB_TITLE = '数独'

    /** Right-sidebar pane: same interactive BoardCard editor, seeded from GET /sudoku-board/current-card, live-synced to /sudoku-board/sidebar. */
    function SidebarBoard(props) {
      const dark = useDarkTheme()
      const sessionId = (props && (props.sessionId || (props.standard && props.standard.sessionId))) || 'sidebar'
      // Match the real DSH pane surface: `--dsw-alias-bg-base` is the token the
      // app frame / right panel paints with (light: white, dark: bluish-950).
      // Earlier this referenced a non-existent `--dsw-alias-bg-primary`, so its
      // light fallback leaked around the card as a white frame in dark mode.
      const SIDEBAR_BG = dark ? 'var(--dsw-alias-bg-base, #151517)' : 'var(--dsw-alias-bg-base, #f4f6fa)'
      const [load, setLoad] = React.useState({ status: 'loading' })
      const [reloadKey, setReloadKey] = React.useState(0)
      const paneRef = React.useRef(null)
      const [paneWidth, setPaneWidth] = React.useState(0)

      // Track the pane width (ResizeObserver) for large/compact toolbar controls.
      React.useEffect(() => {
        if (typeof window === 'undefined' || !paneRef.current) return undefined
        const el = paneRef.current
        const measure = () => { try { setPaneWidth(el.clientWidth || 0) } catch { /* ignore */ } }
        measure()
        let ro = null
        try { if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(measure); ro.observe(el) } } catch { ro = null }
        window.addEventListener('resize', measure)
        return () => { window.removeEventListener('resize', measure); if (ro) { try { ro.disconnect() } catch { /* ignore */ } } }
      }, [load.status, reloadKey])

      // Heartbeat "right sidebar editor is visible" so chat cards suppress their
      // floating pinned overlay while this dedicated editor is open.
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
            // Mobile drawers hide by sliding off-screen (transform), not display:none.
            const vw = window.innerWidth || 0
            const vh = window.innerHeight || 0
            if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= vw || rect.top >= vh) return false
            const cs = window.getComputedStyle(el)
            return !(cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || el.closest('[hidden], [aria-hidden="true"]'))
          } catch { return false }
        }
        const write = (active) => {
          try {
            if (active) window.localStorage.setItem(SIDEBAR_ACTIVE_KEY, String(Date.now()))
            else window.localStorage.removeItem(SIDEBAR_ACTIVE_KEY)
          } catch { /* ignore */ }
        }
        const sync = (force) => {
          const active = visibleNow()
          write(active)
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
            write(true)
            if (lastActive !== true) sync(false)
          } else if (lastActive !== false) sync(false)
        }, 1000)
        let ro = null
        try { if (typeof ResizeObserver === 'function' && paneRef.current) { ro = new ResizeObserver(() => sync(false)); ro.observe(paneRef.current) } } catch { ro = null }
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
          if (!res.ok || !body || body.ok !== true || !body.card) throw new Error((body && body.error) || ('HTTP ' + String(res.status)))
          const text = JSON.stringify(body.card)
          const model = parseSpec(text)
          if (!cancelled) setLoad({ status: 'ready', model, text })
        }
        run().catch((error) => { if (!cancelled) setLoad({ status: 'error', error: error && error.message ? error.message : String(error) }) })
        return () => { cancelled = true }
      }, [reloadKey])

      if (load.status === 'loading') {
        return h('div', { 'data-sb-sidebar': 'loading', style: { height: '100%', boxSizing: 'border-box', padding: '18px 14px', fontFamily: 'inherit', fontSize: '12.5px', color: TEXT_SECONDARY, background: SIDEBAR_BG } }, '载入最新盘面…')
      }
      if (load.status === 'error') {
        return h('div', { 'data-sb-sidebar': 'error', role: 'alert', style: { height: '100%', boxSizing: 'border-box', padding: '16px 12px', fontFamily: 'inherit', background: SIDEBAR_BG, color: TEXT_PRIMARY } },
          h('div', { style: { fontSize: '13px', fontWeight: 700, marginBottom: '4px' } }, '无法载入最新盘面'),
          h('div', { style: { fontSize: '12.5px', color: TEXT_SECONDARY, lineHeight: 1.55 } }, load.error),
          h('button', { type: 'button', 'data-sb-sidebar-retry': '', onClick: () => setReloadKey((n) => n + 1), style: { marginTop: '10px', padding: '4px 11px', borderRadius: '8px', border: '1px solid ' + CARD_BORDER, background: CARD_BG, color: TEXT_PRIMARY, fontFamily: 'inherit', fontSize: '12px', cursor: 'pointer' } }, '重试'))
      }
      const largeControls = paneWidth >= 480 || (paneWidth >= 400 && typeof window !== 'undefined' && (window.innerWidth || 0) >= 1024)
      return h('div', {
        ref: paneRef, 'data-sb-sidebar': 'ready',
        style: { height: '100%', boxSizing: 'border-box', overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: '5px 4px 7px', background: SIDEBAR_BG },
      }, h(BoardCard, {
        key: load.model.state.stateId, model: load.model, code: load.text, sessionId: sessionId || 'sidebar', draftScope: 'sidebar',
        pinEnabled: false, liveSync: true, sidebarMode: true, largeControls,
        insertBoardTag: props && props.insertBoardTag,
        insertSelectionQuote: props && props.insertSelectionQuote,
        inputActions: props && props.inputActions,
      }))
    }

    /** Insert one board-card reference into the session composer via conversation.input.addReferences; returns { ok, error? } and never throws. */
    /** Vibe selection quote: `[cells@Mefr#stateId]` (cells sorted; one auto quote at a time). */
    const VIBE_REF_RE = /\[[^\]]*@[A-Za-z0-9_-]+#[0-9a-f]{8}\]/g
    function selectionQuoteFor(puzzle, stateId, cells) {
      const list = Array.from(new Set((cells || []).filter((c) => typeof c === 'string' && cellIndexOf(c) >= 0)))
        .sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
      if (!list.length || !/^[0-9a-f]{8}$/.test(String(stateId || ''))) return null
      const raw = '[' + list.join(',') + '@' + String(puzzle || 'MaEw') + '#' + stateId + ']'
      return {
        raw,
        cells: list,
        stateId,
        puzzle: String(puzzle || 'MaEw'),
        summary: {
          label: '数独',
          title: String(puzzle || 'MaEw') + '#' + stateId,
          detail: list.length + ' 格 · ' + list.join(','),
          body: raw,
        },
      }
    }

    /**
     * Decide what an auto selection quote should do with the current draft text.
     * - no vibe tag in draft -> insert
     * - draft is only the previous auto quote (blockquote/plain) -> replace it with the new one
     * - draft already has a vibe tag plus user text -> never rewrite what the user typed
     * - draft has another vibe tag -> skip (one auto reference at a time)
     */
    function planSelectionQuote(draft, raw, prevTag) {
      const text = String(draft || '')
      const tags = text.match(VIBE_REF_RE) || []
      const clean = text.replace(/^\s*>\s?/gm, '').trim()
      if (tags.length === 0) return { action: 'insert' }
      if (prevTag && tags.length === 1 && tags[0] === prevTag && clean === tags[0]) return { action: 'replace' }
      return { action: 'skip', reason: tags[0] === prevTag ? '引用后已有正文，不自动改写' : '输入框里已有引用' }
    }

    function readStoreDraft(store) {
      try {
        const snap = store && typeof store.getSnapshot === 'function' ? store.getSnapshot() : (store && typeof store.get === 'function' ? store.get() : null)
        return snap && typeof snap.draft === 'string' ? snap.draft : ''
      } catch { return '' }
    }

    /** Shared by the card and the right sidebar: insert/replace the auto selection quote into the session composer. */
    function insertSelectionQuoteFor(ctx, sessionId, payload) {
      try {
        if (!payload || typeof payload.raw !== 'string' || payload.raw === '') return { ok: false, error: '缺少引用内容' }
        if (!sessionId || sessionId === 'sidebar') return { ok: false, error: '当前会话未就绪' }
        const service = (name) => { try { return typeof ctx.get === 'function' ? ctx.get(name) : ctx[name] } catch { return undefined } }
        const sessions = service('sessions')
        const conversation = service('conversation')
        if (!sessions || typeof sessions.binding !== 'function' || !conversation || !conversation.input) return { ok: false, error: '输入框尚未就绪' }
        const binding = sessions.binding(sessionId)
        if (!binding) return { ok: false, error: '当前会话未就绪' }
        const input = conversation.input.for(binding.ctx)
        if (typeof input.canInsertReferences === 'function' && input.canInsertReferences() === false) return { ok: false, error: '输入框当前不可编辑（可能正在发送）' }
        const plan = planSelectionQuote(readStoreDraft(input.state), payload.raw, payload.prevTag || '')
        if (plan.action === 'skip') return { ok: false, skipped: true, reason: plan.reason }
        if (plan.action === 'replace') {
          if (typeof input.setDraft !== 'function') return { ok: false, error: '输入框不支持替换引用' }
          input.setDraft('')
        }
        let inserted = false
        if (typeof input.insertQuote === 'function') inserted = input.insertQuote(payload.raw, payload.summary) === true
        else if (typeof input.insertText === 'function' && typeof input.captureInsertion === 'function') {
          inserted = input.insertText(payload.raw + ' ', input.captureInsertion()) === true
        }
        if (!inserted) return { ok: false, error: '输入框拒绝插入引用' }
        if (typeof input.focus === 'function') { try { input.focus() } catch { /* ignore */ } }
        return { ok: true, inserted: true, replaced: plan.action === 'replace' }
      } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) }
      }
    }

    /** Fallback for environments that expose only `inputActions` (tests / older host). */
    function insertSelectionQuoteViaActions(inputActions, raw, prevTag, summary) {
      if (!inputActions || typeof raw !== 'string' || raw === '') return { ok: false, error: '输入框尚未就绪' }
      const draft = readStoreDraft(inputActions.state)
      const plan = planSelectionQuote(draft, raw, prevTag || '')
      if (plan.action === 'skip') return { ok: false, skipped: true, reason: plan.reason }
      if (plan.action === 'replace') {
        if (typeof inputActions.setDraft === 'function') inputActions.setDraft('')
        else if (typeof inputActions.insertQuote !== 'function') return { ok: false, error: '输入框不支持替换引用' }
      }
      if (typeof inputActions.insertQuote === 'function') {
        if (inputActions.insertQuote(raw, summary) === true) return { ok: true, inserted: true, replaced: plan.action === 'replace' }
        return { ok: false, error: '输入框拒绝插入引用' }
      }
      if (typeof inputActions.captureInsertion === 'function' && typeof inputActions.insertText === 'function') {
        if (inputActions.insertText(raw + ' ', inputActions.captureInsertion()) !== false) return { ok: true, inserted: true, replaced: plan.action === 'replace', plain: true }
        return { ok: false, error: '输入框拒绝插入引用' }
      }
      if (typeof inputActions.setDraft === 'function') {
        inputActions.setDraft(((draft || '') + raw + ' ').trimStart())
        return { ok: true, inserted: true, replaced: plan.action === 'replace', plain: true }
      }
      return { ok: false, error: '输入框尚未就绪' }
    }

    function insertBoardTagFor(ctx, sessionId, payload) {
      try {
        if (!payload || typeof payload.ref !== 'string' || payload.ref === '') return { ok: false, error: '缺少 tag 内容' }
        const service = (name) => { try { return typeof ctx.get === 'function' ? ctx.get(name) : ctx[name] } catch { return undefined } }
        const sessions = service('sessions')
        const conversation = service('conversation')
        if (!sessions || typeof sessions.binding !== 'function' || !conversation || !conversation.input) return { ok: false, error: '输入框尚未就绪' }
        const binding = sessions.binding(sessionId)
        if (!binding) return { ok: false, error: '当前会话未就绪' }
        const input = conversation.input.for(binding.ctx)
        if (!input.canInsertReferences()) return { ok: false, error: '输入框当前不可编辑（可能正在发送）' }
        const inserted = input.addReferences([{ source: 'reference', ref: payload.ref, label: typeof payload.label === 'string' && payload.label !== '' ? payload.label : payload.ref, clipboardText: payload.ref }])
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
            insertSelectionQuote: (payload) => insertSelectionQuoteFor(ctx, sessionId, payload),
          }),
        }, BoardFence)
      }), 'sudoku-board: board fence')

      // The right sidebar tab is now owned by sudoku-board (same interactive
      // editor as the chat card); the old sudoku-live iframe mirror is retired.
      // Same tab id/kind ('sudoku-live') so the DSH right-sidebar remembers it.
      if (ctx.sidebarRightTabs && typeof ctx.sidebarRightTabs.register === 'function') {
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: SIDEBAR_TAB_ID, kind: SIDEBAR_TAB_KIND, multiple: false, keepMounted: true, priority: 'extension',
          title: () => SIDEBAR_TAB_TITLE,
          guide: [{ id: 'sudoku-live', order: 26, title: () => SIDEBAR_TAB_TITLE, description: () => '交互式数独盘面编辑器（聊天卡片同款，可编辑、可置顶/候选/9 色；状态实时同步）' }],
        }), 'sudoku-board: sidebar tab type')
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab', key: SIDEBAR_TAB_ID,
          inject: (sessionId) => ({ sessionId: sessionId || 'sidebar', insertBoardTag: (payload) => insertBoardTagFor(ctx, sessionId, payload), insertSelectionQuote: (payload) => insertSelectionQuoteFor(ctx, sessionId, payload) }),
        }, SidebarBoard)), 'sudoku-board: sidebar board')
      }
    }

    return {
      inject: ['slots', 'sidebarRightTabs'],
      apply,
      __test: {
        BoardFence, BoardCard, SidebarBoard, SIDEBAR_TAB_ID, SIDEBAR_TAB_KIND, insertBoardTagFor, insertSelectionQuoteFor, insertSelectionQuoteViaActions, planSelectionQuote, selectionQuoteFor, saveSnapshotPayload,
        shortHash, parseSpec, parseGrid, parseCell, parseClues, SpecError,
        createEditorState, applyEditorAction, editorToModel, makeSnapshot,
        normalizeEditorState, tagRefFor, selectionCellsForTag, tagRefWithCells, neighborFor, renderBoardSvg,
        renderMetaRow, renderEditorToolbar, renderPinnedBoard, renderPinnedMini, scrollViewportFor, isLatestBoardCard, PURPOSE_KEYS, computeState, DEFAULT_TOOL, STANDARD_COLORS,
        LIGHT_THEME, DARK_THEME, SOFT, SOFT_DARK, fillForTheme, strongForTheme, luminanceOf,
        normalizeEditorLinks, cloneLinks, normalizeCandColors, cloneCandColors, countCandColors, countCandColorName, addEditorLink, linkRelation, pruneEditorAnnotations, withCandColor, annotationsSignature, rangeCells, CAND_COLOR_INKS, CAND_COLOR_CN, biLocalKeysForModel,
        normalizeEditorAls, cloneAls, compactCells, alsOccurrenceCells, alsEliminationPairs, alsRoleColor, ALS_GROUP_IDS, renderAlsLegend,
        strongRelationGraph, strongTwoColorPlan, resolveTwoColorLayers, migrateLegacyTwoNets, TWO_COLOR_PRESETS, TWO_PRESET_ALIASES, normalizeTwoNets, cloneTwoNets, twoPresetById, normalizeTwoPair, normalizeTwoHidden, visibleTwoNetsFor, DEFAULT_TWO_COLORS, biLocalWhitePlan, syncBiLocalWhites,
      },
    }
  },
})
