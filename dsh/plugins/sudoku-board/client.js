// GENERATED FILE — do not edit directly.
// Source: src/*.js (domain / render / ui / sync fragments sharing one module-factory closure).
// Rebuild: `npm run build:client` (node scripts/build-client.mjs); verify: `node scripts/build-client.mjs --check`.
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

    /* ===== src/10-theme.js — palette · tool constants · colour math · theme detection · global theme CSS ===== */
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
    const DEFAULT_TOOL = 'highlight'
    /** Tool tabs with their keyboard shortcuts — two left-hand rows, same keys on every layout:
     *  Q W E R = 填数 / 候选 / 着色(颜色) / 高亮,  A S D F = 链 / 候选色 / 双色 / ALS;
     *  chaos-only 边界 = T (next to R, QWERT row). (2026-12-28 下午 user: 「工具快捷键设计成 QWER 和
     *  ASDF 因为它们在键盘相同区域，方便按」.) Display order stays 填数/候选/颜色/边界/高亮/链/
     *  候选色/双色 + 最后一个 F except on the standalone web pages (V1//v2/) the last F tab is
     *  「工具」(5 logic tools incl. ALS); DSH cards/sidebar keep ALS as the F tab. */
    const TOOL_SHORTCUTS = [['digit', '填数', 'Q'], ['candidate', '候选', 'W'], ['color', '颜色', 'E'], ['border', '边界', 'T'], ['highlight', '高亮', 'R'], ['link', '链', 'A'], ['candcolor', '候选色', 'S'], ['two', '双色', 'D']]
    const ALS_TOOL_DEF = ['als', 'ALS', 'F']
    const TOOL_KEY_MAP = { q: 'digit', w: 'candidate', e: 'color', r: 'highlight', a: 'link', s: 'candcolor', d: 'two', f: 'als', t: 'border' }
    /** Numeric keys inside each tool fire that tool's option buttons by displayed order
     *  (1–9); 0 / Backspace / Delete = the tool's clear/无色 where one exists. Returns a
     *  semantic command (or null); BoardCard's key handler and the UI share this mapping. */
    function toolNumericCommand(mode, key) {
      const k = String(key == null ? '' : key)
      const clearKey = k === 'Backspace' || k === 'Delete' || k === '0'
      const digit = /^[1-9]$/.test(k) ? Number(k) : 0
      if (clearKey) {
        if (mode === 'color') return { type: 'color-clear' }
        if (mode === 'highlight') return { type: 'highlight-clear' }
        if (mode === 'link') return { type: 'link-clear' }
        if (mode === 'candcolor') return { type: 'candcolor-clear' }
        if (mode === 'als') return { type: 'als-clear' }
        return null
      }
      if (!digit) return null
      switch (mode) {
        case 'color': return { type: 'color', index: digit - 1 }
        case 'highlight': return { type: 'highlight', digit }
        case 'border': return digit <= 4 ? { type: 'border', side: ['up', 'right', 'down', 'left'][digit - 1] } : null
        case 'link':
          if (digit <= 3) return { type: 'link-kind', kind: ['strong', 'weak', 'auto'][digit - 1] }
          if (digit === 4) return { type: 'link-hide' }
          if (digit === 5) return { type: 'link-clear' }
          if (digit === 6) return { type: 'link-undo' }
          if (digit === 7) return { type: 'link-grouped' }
          return null
        case 'candcolor': return { type: 'candcolor-pick', index: digit - 1 }
        case 'two': return digit <= TWO_COLOR_PRESETS.length ? { type: 'two-pair', index: digit - 1 } : null
        case 'als':
          if (digit <= 8) return { type: 'als-layer', action: ['hide', 'A', 'B', 'C', 'X', 'Y', 'Z', 'target'][digit - 1] }
          return { type: 'als-clear' }
        default: return null
      }
    }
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
    // View-only visibility layers for the ALS notation legend ("标记开关"):
    // A/B/C = the three ALS groups (cells + watermark + their RC/Z candidate marks);
    // X/Y = restricted-common gold marks; Z = red Z rings; target = target frame + ghosts.
    // Hidden state is never persisted in snapshots and never changes stateId.
    const ALS_LAYER_KEYS = ['A', 'B', 'C', 'X', 'Y', 'Z', 'target']
    function alsAllLayers(on) {
      const out = {}
      for (const key of ALS_LAYER_KEYS) out[key] = on !== false
      return out
    }
    function normalizeAlsLayers(raw) {
      const out = alsAllLayers(true)
      if (raw && typeof raw === 'object') for (const key of ALS_LAYER_KEYS) if (raw[key] === false) out[key] = false
      return out
    }
    function alsAnyLayerVisible(raw) {
      const layers = normalizeAlsLayers(raw)
      return ALS_LAYER_KEYS.some((key) => layers[key] !== false)
    }
    /**
     * True when at least one ALS mark can actually paint on the board. X/Y/Z marks only
     * exist inside the A/B/C groups (an X/Y/Z layer switch alone paints nothing when all
     * three groups are off); the target layer is independent. So "all marks hidden"
     * (= compact restore bar) is A, B, C and target all off — even if X/Y/Z flags stay on.
     */
    function alsMarksVisible(raw) {
      const layers = normalizeAlsLayers(raw)
      return layers.A !== false || layers.B !== false || layers.C !== false || layers.target !== false
    }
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
    /** Sidebar auto-follow: poll current-card and adopt it when its updatedAt changes (apply/backtrack). */
    const SIDEBAR_FOLLOW_POLL_MS = 1200
    const SIDEBAR_ACTIVE_TTL = 15000
    function isSidebarActive() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false
        const ts = Number(window.localStorage.getItem(SIDEBAR_ACTIVE_KEY))
        if (!Number.isFinite(ts) || ts <= 0) return false
        return Date.now() - ts < SIDEBAR_ACTIVE_TTL
      } catch { return false }
    }
    /** True only when the right-sidebar pane is actually on screen: page visible (not a
     * background tab) AND the pane has a real box (not display:none / off-screen / zero
     * size). Polling, heartbeat, /sidebar and /live pushes all gate on this (P1.2). */
    function sidebarPaneVisible(el) {
      if (!el || !el.isConnected) return false
      if (typeof document !== 'undefined' && (document.hidden || document.visibilityState === 'hidden')) return false
      try {
        const rect = el.getBoundingClientRect()
        if (rect.width < 2 || rect.height < 2) return false
        const vw = window.innerWidth || 0
        const vh = window.innerHeight || 0
        if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= vw || rect.top >= vh) return false
        const cs = window.getComputedStyle(el)
        return !(cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || el.closest('[hidden], [aria-hidden="true"]'))
      } catch { return false }
    }
    /** Visibility gate for live pushes: a sidebar BoardCard checks its pane; chat cards
     * only pause for a hidden browser tab. */
    function boardLiveVisible(root) {
      if (typeof document !== 'undefined' && (document.hidden || document.visibilityState === 'hidden')) return false
      const pane = root && typeof root.closest === 'function' ? root.closest('[data-sb-sidebar]') : null
      return pane ? sidebarPaneVisible(pane) : true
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
    // P1.2 draft split: main draft = editor + timeline (v3 delta-chain history); a separate
    // tiny key persists only the selection/multi UI state so pure selection clicks never
    // rewrite the full payload. Both keys keep the v1 prefix family (perf probes key on it).
    const DRAFT_UI_PREFIX = 'sudoku-board:edit-ui:v1:'
    const DRAFT_VERSION = 3
    const DRAFT_SAVE_DEBOUNCE_MS = 360
    const DRAFT_FALLBACK_ENTRIES = 80
    const DRAFT_KEEP_KEYS = 4
    // Sidebar sync cadence (P1.2): poll stays 1.2s (follow latency ≤2s) but only while the
    // pane is actually visible; heartbeat / /live pushes are 10s and skip unchanged state.
    const SIDEBAR_HEARTBEAT_MS = 10000
    const LIVE_PUSH_DEBOUNCE_MS = 200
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
      accent: '#0b4fbd', newStroke: '#ffffff',
      highlightFill: 'rgba(11,79,189,.14)', linkWeak: '#a85a0f',
    }
    const DARK_THEME = {
      dark: true, blank: '#121922', boardBg: '#0f151d', boardBorder: 'rgba(190,205,225,.20)',
      grid: '#334253', box: '#6f8299', outline: '#d9e1ea', digit: '#f1f5fa', candidate: '#c2ccda',
      clue: '#b3bfd0', clueHot: '#8cc2ff', secondClue: '#98a6b9',
      accent: '#86c1ff', newStroke: '#0f151d',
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

    /* ---- Shared theme store (P2) ---------------------------------------------------
     * Every BoardCard (chat cards + sidebar) subscribes to ONE module-level store: a
     * single MutationObserver (body + html) + one matchMedia listener, regardless of how
     * many cards are mounted (baseline: one observer per card). The observer is only
     * attached while there is at least one subscriber and is disconnected when the last
     * card unmounts. Detection logic is unchanged (`detectDarkTheme`). */
    const themeStore = { dark: false, subscribers: new Set(), observer: null, mediaQuery: null, onMediaChange: null }
    function readTheme() { return detectDarkTheme() }
    function refreshTheme() {
      const next = readTheme()
      if (next === themeStore.dark) return
      themeStore.dark = next
      themeStore.subscribers.forEach((listener) => { try { listener(next) } catch { /* ignore */ } })
    }
    function startThemeWatch() {
      if (themeStore.observer || themeStore.mediaQuery) return
      try {
        if (typeof MutationObserver === 'function' && typeof document !== 'undefined') {
          const mo = new MutationObserver(refreshTheme)
          if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme', 'style', 'class'] })
          mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-ds-dark-theme', 'data-ds-theme-source'] })
          themeStore.observer = mo
        }
      } catch { themeStore.observer = null }
      try {
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
          const mq = window.matchMedia('(prefers-color-scheme: dark)')
          themeStore.mediaQuery = mq
          themeStore.onMediaChange = () => refreshTheme()
          if (mq && mq.addEventListener) mq.addEventListener('change', themeStore.onMediaChange)
          else if (mq && mq.addListener) mq.addListener(themeStore.onMediaChange)
        }
      } catch { themeStore.mediaQuery = null; themeStore.onMediaChange = null }
    }
    function stopThemeWatch() {
      try { if (themeStore.observer) themeStore.observer.disconnect() } catch { /* ignore */ }
      themeStore.observer = null
      try {
        if (themeStore.mediaQuery && themeStore.onMediaChange) {
          if (themeStore.mediaQuery.removeEventListener) themeStore.mediaQuery.removeEventListener('change', themeStore.onMediaChange)
          else if (themeStore.mediaQuery.removeListener) themeStore.mediaQuery.removeListener(themeStore.onMediaChange)
        }
      } catch { /* ignore */ }
      themeStore.mediaQuery = null
      themeStore.onMediaChange = null
    }
    /** Subscribe one card to the shared theme store; returns the unsubscribe fn. */
    function subscribeDarkTheme(listener) {
      themeStore.dark = readTheme()
      themeStore.subscribers.add(listener)
      if (!themeStore.observer && !themeStore.mediaQuery) startThemeWatch()
      try { listener(themeStore.dark) } catch { /* ignore */ }
      return () => {
        themeStore.subscribers.delete(listener)
        if (!themeStore.subscribers.size) stopThemeWatch()
      }
    }

    /** Follow the DSH host theme (body[data-ds-dark-theme] / html color-scheme) and OS fallback. */
    function useDarkTheme() {
      const [dark, setDark] = React.useState(() => readTheme())
      React.useEffect(() => subscribeDarkTheme((next) => setDark((prev) => (prev === next ? prev : next))), [])
      return dark
    }

    /** Read-only diagnostics for tests/probes (no behaviour). */
    function themeStoreInfo() {
      let styleNodes = 0
      try { styleNodes = typeof document !== 'undefined' ? document.querySelectorAll('style[data-sb-theme-css]').length : 0 } catch { styleNodes = 0 }
      return {
        dark: themeStore.dark,
        subscribers: themeStore.subscribers.size,
        observer: Boolean(themeStore.observer),
        mediaQuery: Boolean(themeStore.mediaQuery),
        styleNodes,
      }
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


    /** Exact mobile DSH whale-button style (#dshRemoteWhale): 34×34, 10px radius, 1px border-l2, 0 1px 6px shadow, active .72. */
    const PIN_BUTTON_CSS = [
      '.sb-pin-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;min-width:34px;padding:0;margin:0;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));border-radius:10px;background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-card-fill,#ffffff));color:var(--dsw-alias-label-primary,#1b2230);cursor:pointer;font-family:inherit;line-height:1;box-shadow:0 1px 6px rgba(0,0,0,.25);appearance:none;-webkit-appearance:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}',
      '.sb-pin-btn:active{opacity:.72}',
      '.sb-pin-btn svg{width:20px;height:20px;display:block}',
    ].join('')

    /* ---- Global styles injected ONCE into <head> (P2) -------------------------------
     * Baseline rendered one `<style data-sb-theme-css>` per card (+ `<style data-sb-pin-style>`
     * inside the pinned portal). Both sheets are page-global CSS vars/classes; one head
     * node serves every card + the sidebar. `ensureGlobalStyles()` is idempotent and is
     * called at module load (before first paint → no FOUC) and defensively on render. */
    const GLOBAL_STYLE_ID = 'sudoku-board-theme-css'
    function ensureGlobalStyles() {
      if (typeof document === 'undefined') return null
      try {
        let el = document.getElementById(GLOBAL_STYLE_ID)
        if (el && el.getAttribute('data-sb-theme-css') === '') return el
        const host = document.head || document.documentElement
        if (!host) return null
        el = document.createElement('style')
        el.id = GLOBAL_STYLE_ID
        el.setAttribute('data-sb-theme-css', '')
        el.setAttribute('data-sb-pin-style', '')
        el.textContent = THEME_CSS + '\n' + PIN_BUTTON_CSS
        host.appendChild(el)
        return el
      } catch { return null }
    }
    if (typeof document !== 'undefined') ensureGlobalStyles()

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

    /* ===== src/30-annotations.js — annotation layers: links · candColors · ALS · assumptions · twoNets · biLocal ===== */
    /** Normalise one link endpoint: single {cell,digit} or grouped {cells:[...],digit} (2+ same-digit candidates). */
    function normalizeLinkEndpoint(end) {
      if (!end || typeof end !== 'object') return null
      const digit = Number(end.digit)
      if (!Number.isInteger(digit) || digit < 1 || digit > 9) return null
      if (Array.isArray(end.cells)) {
        const seen = new Set()
        const cells = []
        end.cells.forEach((raw) => {
          if (typeof raw !== 'string') return
          const cell = raw.trim()
          if (!cellFromKey(cell) || seen.has(cell)) return
          seen.add(cell)
          cells.push(cell)
        })
        cells.sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
        if (cells.length < 2) return null
        return { cells, digit }
      }
      if (typeof end.cell === 'string' && cellFromKey(end.cell)) return { cell: end.cell, digit }
      return null
    }

    function isGroupLinkEndpoint(end) {
      return Boolean(end && Array.isArray(end.cells) && end.cells.length >= 1)
    }

    function linkEndpointCells(end) {
      if (isGroupLinkEndpoint(end)) return end.cells.slice()
      return end && typeof end.cell === 'string' ? [end.cell] : []
    }

    function linkEndpointCandidates(end) {
      const digit = Number(end && end.digit)
      return linkEndpointCells(end).map((cell) => ({ cell, digit }))
    }

    /** Human-readable endpoint label: single `r1c4:3`; group `组3@r1c4+r1c5` (same-digit group node). */
    function linkEndpointLabel(end) {
      const digit = Number(end && end.digit)
      if (isGroupLinkEndpoint(end)) return '组' + String(digit) + '@' + linkEndpointCells(end).join('+')
      return linkEndpointCells(end)[0] + ':' + String(digit)
    }

    function linkEndpointId(end) {
      if (isGroupLinkEndpoint(end)) return linkEndpointCells(end).join('+') + ':' + String(Number(end && end.digit))
      return String(end && end.cell) + ':' + String(Number(end && end.digit))
    }

    function linkSameEndpoint(a, b) {
      return linkEndpointId(a) === linkEndpointId(b)
    }

    function linkPairKey(a, b) {
      const ia = linkEndpointId(a)
      const ib = linkEndpointId(b)
      return ia < ib ? ia + '|' + ib : ib + '|' + ia
    }

    function cloneLinkEndpoint(end) {
      if (isGroupLinkEndpoint(end)) return { cells: end.cells.slice(), digit: end.digit }
      return { cell: end && end.cell, digit: end && end.digit }
    }

    function cloneLinks(links) {
      return (Array.isArray(links) ? links : []).map((link) => ({ from: cloneLinkEndpoint(link.from), to: cloneLinkEndpoint(link.to), kind: link.kind }))
    }

    /** Normalise link annotations: [{from,to,kind:'strong'|'weak'}]; endpoints may be single candidates or same-digit groups. */
    function normalizeEditorLinks(raw) {
      if (!Array.isArray(raw)) return []
      const out = []
      const seen = new Set()
      raw.forEach((item) => {
        if (!item || typeof item !== 'object') return
        const from = normalizeLinkEndpoint(item.from)
        const to = normalizeLinkEndpoint(item.to)
        if (!from || !to) return
        const fromGroup = isGroupLinkEndpoint(from)
        const toGroup = isGroupLinkEndpoint(to)
        if (fromGroup || toGroup) {
          // Grouped endpoints (Grouped X-Chain / 超X链): always same digit; the two
          // endpoints are disjoint sets of cells (a candidate cannot sit on both ends).
          if (Number(from.digit) !== Number(to.digit)) return
          if (fromGroup && toGroup) {
            const overlap = from.cells.some((cell) => to.cells.includes(cell))
            if (overlap) return
          } else {
            const single = fromGroup ? to : from
            const group = fromGroup ? from : to
            if (group.cells.includes(single.cell)) return
          }
        } else if (from.cell === to.cell) {
          if (from.digit === to.digit) return
        } else if (from.digit !== to.digit) return
        const kind = item.kind === 'strong' ? 'strong' : item.kind === 'weak' ? 'weak' : ''
        if (!kind) return
        const key = linkPairKey(from, to)
        if (seen.has(key)) return
        seen.add(key)
        out.push({ from, to, kind })
      })
      return out.slice(0, 240)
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

    // ---- ALS XY-Wing builder (three cell groups → auto-complete rest) ----------
    // The user only specifies A/B/C cell groups. Everything else is derived from the
    // current candidates: each group's digits = union of its cells' candidates (must
    // be N+1 = an ALS); X (A–C) / Y (B–C) = restricted commons (a digit common to both
    // groups whose every occurrence in one group sees every occurrence in the other);
    // Z = common A∩B digits (excluding X/Y) with at least one target cell; a target
    // cell is empty, outside A/B, has the Z candidate and sees every A/B occurrence.
    function alsBuildGroupInfo(editor, rawCells) {
      const values = (editor && editor.values) || {}
      const candidates = (editor && editor.candidates) || {}
      const cells = []
      const seen = new Set()
      for (const raw of (Array.isArray(rawCells) ? rawCells : [])) {
        if (typeof raw !== 'string' || !/^r[1-9]c[1-9]$/.test(raw) || seen.has(raw)) continue
        seen.add(raw)
        cells.push(raw)
      }
      cells.sort(cellIndexOf)
      const union = new Set()
      let filled = false
      let missing = false
      for (const cell of cells) {
        if (values[cell] !== undefined) filled = true
        const list = Array.isArray(candidates[cell]) ? candidates[cell] : []
        if (list.length === 0) missing = true
        for (const d of list) if (Number.isInteger(d) && d >= 1 && d <= 9) union.add(d)
      }
      const digits = [...union].sort((a, b) => a - b)
      return {
        cells, digits, count: cells.length, candidateCount: digits.length,
        valid: cells.length > 0 && !filled && !missing && digits.length === cells.length + 1,
        filled, missing,
      }
    }

    function alsBuildPeerCells(a, b) {
      if (a === b) return true
      const ma = /^r([1-9])c([1-9])$/.exec(String(a))
      const mb = /^r([1-9])c([1-9])$/.exec(String(b))
      if (!ma || !mb) return false
      const r1 = Number(ma[1]), c1 = Number(ma[2]), r2 = Number(mb[1]), c2 = Number(mb[2])
      if (r1 === r2 || c1 === c2) return true
      return Math.floor((r1 - 1) / 3) === Math.floor((r2 - 1) / 3) && Math.floor((c1 - 1) / 3) === Math.floor((c2 - 1) / 3)
    }

    /** Derive a complete ALS XY-Wing notation from A/B/C cell groups. */
    function buildAlsXyWing(editor, rawGroups) {
      const src = rawGroups && rawGroups.groups && typeof rawGroups.groups === 'object' ? rawGroups.groups : (rawGroups || {})
      const info = {}
      const groups = {}
      for (const gid of ALS_GROUP_IDS) {
        info[gid] = alsBuildGroupInfo(editor, src[gid])
        const g = info[gid]
        if (g.count === 0) return { ok: false, message: '请先为 ' + gid + ' 组选格（点「' + gid + ' 组」后点击盘面空格）' }
        if (g.filled) return { ok: false, message: gid + ' 组含已填/给定格；ALS 组只能由空格组成' }
        if (g.missing) return { ok: false, message: gid + ' 组含没有候选标记的格；请先补齐候选或换格' }
        if (!g.valid) return { ok: false, message: gid + ' 组不是 ALS：' + g.count + ' 格共 ' + g.candidateCount + ' 个候选（需要 N+1 = ' + (g.count + 1) + ' 个候选）' }
        groups[gid] = { cells: g.cells, digits: g.digits }
      }
      const owner = new Map()
      for (const gid of ALS_GROUP_IDS) for (const cell of groups[gid].cells) {
        if (owner.has(cell)) return { ok: false, message: owner.get(cell) + ' 组与 ' + gid + ' 组在 ' + cell + ' 重叠；三组必须互不重叠' }
        owner.set(cell, gid)
      }
      const candidates = (editor && editor.candidates) || {}
      const occ = (gid, digit) => groups[gid].cells.filter((cell) => (candidates[cell] || []).includes(digit))
      const common = (g1, g2) => groups[g1].digits.filter((d) => groups[g2].digits.includes(d))
      const restricted = (g1, g2, digit) => {
        const a = occ(g1, digit)
        const b = occ(g2, digit)
        return a.length > 0 && b.length > 0 && a.every((ca) => b.every((cb) => alsBuildPeerCells(ca, cb)))
      }
      const xs = common('A', 'C').filter((d) => restricted('A', 'C', d))
      const ys = common('B', 'C').filter((d) => restricted('B', 'C', d))
      if (xs.length === 0) return { ok: false, message: 'A–C 之间没有受限公共候选 X：需要某个数字同时出现在 A、C，且一组里的每一处都与另一组的每一处互见（同行/列/宫）' }
      if (ys.length === 0) return { ok: false, message: 'B–C 之间没有受限公共候选 Y：需要某个数字同时出现在 B、C，且一组里的每一处都与另一组的每一处互见（同行/列/宫）' }
      const pairs = []
      for (const x of xs) for (const y of ys) if (x !== y) pairs.push({ x, y })
      if (pairs.length === 0) return { ok: false, message: 'A–C 与 B–C 的受限公共候选只有同一个数字 ' + String(xs[0]) + '；X 与 Y 必须是不同数字' }
      const ab = new Set([...groups.A.cells, ...groups.B.cells])
      const values = (editor && editor.values) || {}
      const allCells = []
      for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) allCells.push('r' + String(r) + 'c' + String(c))
      const combos = []
      const zSeen = new Set()
      for (const pair of pairs) {
        const zAll = common('A', 'B').filter((d) => d !== pair.x && d !== pair.y)
        for (const d of zAll) zSeen.add(d)
        const targetMap = new Map()
        const z = []
        for (const d of zAll) {
          const occA = occ('A', d)
          const occB = occ('B', d)
          if (!occA.length || !occB.length) continue
          const targets = allCells.filter((cell) => {
            if (ab.has(cell) || values[cell] !== undefined) return false
            if (!(candidates[cell] || []).includes(d)) return false
            return occA.every((o) => alsBuildPeerCells(cell, o)) && occB.every((o) => alsBuildPeerCells(cell, o))
          })
          if (!targets.length) continue
          z.push(d)
          for (const cell of targets) {
            if (!targetMap.has(cell)) targetMap.set(cell, [])
            if (!targetMap.get(cell).includes(d)) targetMap.get(cell).push(d)
          }
        }
        if (!z.length || targetMap.size === 0) continue
        const targets = [...targetMap.entries()].map(([cell, digits]) => ({ cell, digits: digits.slice().sort((a, b) => a - b) })).sort((a, b) => cellIndexOf(a.cell) - cellIndexOf(b.cell))
        const eliminations = targets.reduce((sum, t) => sum + t.digits.length, 0)
        combos.push({ x: pair.x, y: pair.y, z: z.slice().sort((a, b) => a - b), targets, eliminations })
      }
      if (combos.length === 0) {
        const zTxt = [...zSeen].sort((a, b) => a - b).map(String).join(',')
        return { ok: false, message: '没有可删的目标候选：A∩B 去掉 X/Y 后的公共候选' + (zTxt ? '（' + zTxt + '）' : '') + '需要在 A/B 之外找到目标格——该格已有该候选，并且看见 A、B 中该数字的全部出现处' }
      }
      combos.sort((a, b) => b.eliminations - a.eliminations || a.x - b.x || a.y - b.y)
      const best = combos[0]
      return {
        ok: true,
        notation: {
          type: 'als-xy-wing',
          groups: { A: groups.A, B: groups.B, C: groups.C },
          rc: [{ id: 'X', digit: best.x, between: ['A', 'C'] }, { id: 'Y', digit: best.y, between: ['B', 'C'] }],
          z: best.z,
          targets: best.targets,
        },
        combos: combos.length,
        xCandidates: xs,
        yCandidates: ys,
        eliminations: best.eliminations,
      }
    }

    // ---- 续三十（2026-12-29 13:38 user「ALS 工具能重构一下…按照用户选的候选数或者候选格子来推断
    // A B C 分别是什么，不要再手动改了」）: infer A/B/C automatically from the selection.
    // The user selects the cells (or candidates) of the ALS XY-Wing — all A/B/C group cells, optionally
    // plus target cells/candidates. We enumerate ALS groups (N cells, N+1 digits) inside the selected
    // cells, try partitions into disjoint A/B/C, derive X/Y/Z/targets via buildAlsXyWing and pick the
    // pattern that covers the selection best (more eliminations first). No manual group picking.
    const ALS_INFER_MAX_GROUP = 6
    function alsInferCombinations(arr, k, start, cur, out) {
      if (cur.length === k) { out.push(cur.slice()); return }
      for (let i = start; i < arr.length; i += 1) {
        cur.push(arr[i])
        alsInferCombinations(arr, k, i + 1, cur, out)
        cur.pop()
      }
    }
    function alsInferGroups(editor, pool, maxSize) {
      // ALS groups used by inferAlsXyWing: any cells must all lie inside one unit (row/col/box)
      // — the common ALS XY-Wing shapes (A row, B column, C row, …; the classic fixtures) — plus
      // small (≤3 cells) arbitrary ALS groups inside the selection for irregular cases. This keeps
      // inference fast (a few ms) while covering the patterns users actually select.
      const values = (editor && editor.values) || {}
      const candidates = (editor && editor.candidates) || {}
      const cells = pool.filter((c) => values[c] === undefined && Array.isArray(candidates[c]) && candidates[c].length > 0)
      const limit = Math.max(1, Math.min(maxSize || ALS_INFER_MAX_GROUP, 6))
      const seen = new Set()
      const out = []
      const addGroup = (combo) => {
        let mask = 0
        for (const cell of combo) {
          for (const d of candidates[cell]) {
            if (!Number.isInteger(d) || d < 1 || d > 9) return
            mask |= 1 << (d - 1)
          }
        }
        let bits = 0
        for (let d = 1; d <= 9; d += 1) if (mask & (1 << (d - 1))) bits += 1
        if (bits !== combo.length + 1) return
        const key = combo.slice().sort(cellIndexOf).join(',')
        if (seen.has(key)) return
        seen.add(key)
        const digits = []
        for (let d = 1; d <= 9; d += 1) if (mask & (1 << (d - 1))) digits.push(d)
        out.push({ cells: key.split(','), digits, occ: null })
      }
      const units = new Map()
      for (const cell of cells) {
        const m = /^r([1-9])c([1-9])$/.exec(cell)
        if (!m) continue
        const r = Number(m[1]), c = Number(m[2])
        const keys = ['r' + r, 'c' + c, 'b' + Math.floor((r - 1) / 3) + Math.floor((c - 1) / 3)]
        for (const k of keys) {
          if (!units.has(k)) units.set(k, [])
          units.get(k).push(cell)
        }
      }
      for (const unitCells of units.values()) {
        unitCells.sort(cellIndexOf)
        const maxK = Math.min(limit, unitCells.length)
        for (let k = 1; k <= maxK; k += 1) {
          const combos = []
          alsInferCombinations(unitCells, k, 0, [], combos)
          for (const combo of combos) addGroup(combo)
        }
      }
      // small irregular groups (any cells, ≤3) inside the selection
      const smallLimit = Math.min(3, cells.length)
      for (let k = 1; k <= smallLimit; k += 1) {
        const combos = []
        alsInferCombinations(cells, k, 0, [], combos)
        for (const combo of combos) addGroup(combo)
      }
      out.sort((a, b) => a.cells.length - b.cells.length || cellIndexOf(a.cells[0]) - cellIndexOf(b.cells[0]) || a.cells.join(',').localeCompare(b.cells.join(',')))
      return out
    }
    function alsInferOcc(group, candidates) {
      if (!group.occ) {
        const occ = {}
        for (const cell of group.cells) for (const d of (candidates[cell] || [])) {
          if (!occ[d]) occ[d] = []
          occ[d].push(cell)
        }
        group.occ = occ
      }
      return group.occ
    }
    function alsInferRestricted(g1, g2, candidates) {
      const o1 = alsInferOcc(g1, candidates)
      const o2 = alsInferOcc(g2, candidates)
      const out = []
      for (const d of g1.digits) {
        if (g2.digits.indexOf(d) < 0) continue
        const a = o1[d] || []
        const b = o2[d] || []
        if (a.length && b.length && a.every((ca) => b.every((cb) => alsBuildPeerCells(ca, cb)))) out.push(d)
      }
      return out
    }
    function alsInferDisjoint(g1, g2) {
      for (const c of g1.cells) if (g2.cells.indexOf(c) >= 0) return false
      return true
    }

    /**
     * Infer an ALS XY-Wing (A/B/C groups + X/Y + Z + targets) from the user's selected cells
     * and/or selected candidates. The selected cells must contain all A/B/C group cells;
     * target cells (and target Z candidates) may be included in the selection too.
     *
     * @param {object} editor current editor state (values / candidates)
     * @param {{selection?: string[], selectedCandidates?: string[]}} opts
     * @returns {{ok: boolean, message?: string, notation?: object, eliminations?: number, combos?: number, source?: string}}
     */
    function inferAlsXyWing(editor, opts) {
      const o = opts || {}
      const values = (editor && editor.values) || {}
      const candidates = (editor && editor.candidates) || {}
      const normCell = (c) => { const s = String(c == null ? '' : c); return /^r[1-9]c[1-9]$/.test(s) ? s : null }
      const okCell = (c) => { const s = normCell(c); return s && values[s] === undefined ? s : null }
      const selection = []
      for (const raw of (Array.isArray(o.selection) ? o.selection : [])) {
        const c = okCell(raw)
        if (c && selection.indexOf(c) < 0) selection.push(c)
      }
      selection.sort(cellIndexOf)
      const selectedCandidates = []
      const keyCells = []
      for (const raw of (Array.isArray(o.selectedCandidates) ? o.selectedCandidates : [])) {
        const key = String(raw == null ? '' : raw)
        if (!/^r[1-9]c[1-9]:[1-9]$/.test(key)) continue
        const cell = key.split(':')[0]
        if (values[cell] !== undefined) continue
        if (selectedCandidates.indexOf(key) >= 0) continue
        selectedCandidates.push(key)
        if (keyCells.indexOf(cell) < 0) keyCells.push(cell)
      }
      selectedCandidates.sort()
      keyCells.sort(cellIndexOf)
      const pool = []
      for (const c of [...selection, ...keyCells]) if (pool.indexOf(c) < 0) pool.push(c)
      pool.sort(cellIndexOf)
      if (pool.length === 0) {
        return { ok: false, message: '先选候选数或格（ALS-XY-Wing 的 A/B/C 组格或其中候选；带目标格/候选也可），再点 ALS 自动推断 A/B/C' }
      }
      if (pool.length < 3) {
        return { ok: false, message: '所选格/候选不足以组成 A/B/C 三组 ALS（每组需要 N 格恰好 N+1 个候选）；请把 ALS-XY-Wing 的 A/B/C 组格（或其中候选）一起选上' }
      }
      const groups = alsInferGroups(editor, pool, Math.min(ALS_INFER_MAX_GROUP, pool.length))
      if (groups.length < 3) {
        return { ok: false, message: '所选 ' + String(pool.length) + ' 格中没有足够的 ALS 组（每组 N 格恰好 N+1 个候选）；请把 ALS-XY-Wing 的 A/B/C 组格（或其中候选）都选上' }
      }
      const rcCache = new Map()
      const rcOf = (i, j) => {
        const key = i < j ? i + ':' + j : j + ':' + i
        if (!rcCache.has(key)) rcCache.set(key, alsInferRestricted(groups[i], groups[j], candidates))
        return rcCache.get(key)
      }
      const selSet = new Set([...selection, ...keyCells])
      const allCells = []
      for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) allCells.push('r' + String(r) + 'c' + String(c))
      const best = { score: null, res: null }
      let combos = 0
      for (let ci = 0; ci < groups.length; ci += 1) {
        const C = groups[ci]
        // A–C / B–C restricted common digit caches for this hub C.
        const aIdx = []
        for (let ai = 0; ai < groups.length; ai += 1) {
          if (ai === ci) continue
          if (!alsInferDisjoint(groups[ai], C)) continue
          if (rcOf(ai, ci).length) aIdx.push(ai)
        }
        if (aIdx.length < 2) continue
        for (let p1 = 0; p1 < aIdx.length; p1 += 1) {
          const ai = aIdx[p1]
          for (let p2 = p1 + 1; p2 < aIdx.length; p2 += 1) {
            const bi = aIdx[p2]
            const A = groups[ai]
            const B = groups[bi]
            if (!alsInferDisjoint(A, B)) continue
            const rcA = rcOf(ai, ci)
            const rcB = rcOf(bi, ci)
            // X (A–C) and Y (B–C) must be different digits.
            let pairOk = false
            for (const x of rcA) for (const y of rcB) if (x !== y) { pairOk = true; break }
            if (!pairOk) continue
            const ab = new Set([...A.cells, ...B.cells])
            // Quick target pre-check: some A∩B digit must have a target cell anywhere on the board
            // (the target cell does not have to be part of the selection).
            let hasTarget = false
            for (const d of A.digits) {
              if (B.digits.indexOf(d) < 0) continue
              const occA = alsInferOcc(A, candidates)[d] || []
              const occB = alsInferOcc(B, candidates)[d] || []
              if (!occA.length || !occB.length) continue
              for (const c of allCells) {
                if (ab.has(c) || values[c] !== undefined) continue
                if (!(candidates[c] || []).includes(d)) continue
                if (occA.every((x) => alsBuildPeerCells(c, x)) && occB.every((x) => alsBuildPeerCells(c, x))) { hasTarget = true; break }
              }
              if (hasTarget) break
            }
            if (!hasTarget) continue
            const res = buildAlsXyWing(editor, { groups: { A: A.cells, B: B.cells, C: C.cells } })
            if (!res || !res.ok) continue
            const notation = res.notation
            const patternCells = new Set([...notation.groups.A.cells, ...notation.groups.B.cells, ...notation.groups.C.cells])
            const targetMap = new Map(notation.targets.map((t) => [t.cell, t.digits]))
            let covered = true
            for (const c of selection) {
              if (!patternCells.has(c) && !targetMap.has(c)) { covered = false; break }
            }
            if (covered) {
              for (const key of selectedCandidates) {
                const parts = key.split(':')
                const cell = parts[0]
                const d = Number(parts[1])
                if (patternCells.has(cell)) continue
                if (targetMap.has(cell) && targetMap.get(cell).indexOf(d) >= 0) continue
                covered = false
                break
              }
            }
            if (!covered) continue
            combos += 1
            const eliminations = notation.targets.reduce((sum, t) => sum + t.digits.length, 0)
            const selGroup = pool.filter((c) => patternCells.has(c)).length
            const selTarget = pool.filter((c) => !patternCells.has(c)).length
            const score = [eliminations, selGroup, -selTarget, -patternCells.size, notation.rc[0].digit, notation.rc[1].digit]
            let better = !best.score
            if (!better) {
              for (let k = 0; k < score.length; k += 1) {
                if (score[k] !== best.score[k]) { better = score[k] > best.score[k]; break }
              }
            }
            if (better) best.score = score
            if (better) best.res = { ok: true, notation, eliminations, combos: 0, source: 'selection', groups: notation.groups, selectedInGroups: selGroup, selectedTargetCells: selTarget }
          }
        }
      }
      if (!best.res) {
        return { ok: false, message: '未识别到 ALS-XY-Wing：所选的 ' + String(pool.length) + ' 格不能分成 A/B/C 三组互不重叠的 ALS（每组 N 格 N+1 候选），并推出不同的受限公共数 X/Y、Z 与可删目标格；可检查选区（把 A/B/C 组格或其中候选都选上，可带目标格/候选），或手动分组' }
      }
      best.res.combos = combos
      return best.res
    }

    /** Numeric keys while the ALS builder is open: 1/2/3 group, 4 生成, 5 清空, 6 取消. */
    function alsBuildCommand(key) {
      const k = String(key == null ? '' : key)
      if (k === '0' || k === 'Backspace' || k === 'Delete') return { type: 'als-build-clear' }
      if (k === '1') return { type: 'als-build-group', group: 'A' }
      if (k === '2') return { type: 'als-build-group', group: 'B' }
      if (k === '3') return { type: 'als-build-group', group: 'C' }
      if (k === '4') return { type: 'als-build-generate' }
      if (k === '5') return { type: 'als-build-clear' }
      if (k === '6') return { type: 'als-build-cancel' }
      return null
    }

    // ---- 假设 / 试数 tool (append-only trial record) -------------------------
    // 假设法 = a special 填数 session: filling a digit starts a trial (or adds a
    // derived fill inside the active trial), auto-cleans that digit from peers and
    // auto-detects contradictions. `撤销` pops one step; `撤销假设` restores the
    // pre-trial board. Both actions are appended to `steps` as well: fill and undo
    // do NOT cancel out in the record. A trial is `{id,status,outcome?,start,steps,base?}`
    // and the whole `assumptions` array is an annotation layer: not in `stateId`,
    // saved in snapshots/current-card/live/reference/draft so the agent can read
    // what the user tried even after the trial was undone.
    const ASSUME_MAX_TRIALS = 24
    function cloneAssumptionValue(value) {
      return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
    }
    function assumptionDigitOk(value) {
      const n = Number(value)
      return Number.isInteger(n) && n >= 1 && n <= 9
    }
    function normalizeAssumptionBase(raw) {
      if (!isPlainObject(raw)) return null
      const base = {
        values: {}, fresh: {}, candidates: {}, fills: new Array(81).fill(''), borders: [], givens: {},
        variant: typeof raw.variant === 'string' ? raw.variant : '',
        links: [], candColors: {}, twoNets: {}, als: [],
      }
      if (isPlainObject(raw.values)) {
        Object.keys(raw.values).forEach((cell) => { const d = Number(raw.values[cell]); if (cellFromKey(cell) && assumptionDigitOk(d)) base.values[cell] = d })
      }
      if (isPlainObject(raw.fresh)) {
        Object.keys(raw.fresh).forEach((cell) => { if (raw.fresh[cell] && cell in base.values) base.fresh[cell] = true })
      }
      if (isPlainObject(raw.candidates)) {
        Object.keys(raw.candidates).forEach((cell) => {
          if (!cellFromKey(cell) || cell in base.values) return
          const ds = Array.isArray(raw.candidates[cell]) ? [...new Set(raw.candidates[cell].map(Number).filter(assumptionDigitOk))].sort((a, b) => a - b) : []
          if (ds.length) base.candidates[cell] = ds
        })
      }
      if (Array.isArray(raw.fills) && raw.fills.length === 81) base.fills = raw.fills.map((label) => (typeof label === 'string' ? label : ''))
      if (Array.isArray(raw.borders)) base.borders = raw.borders.filter((key) => typeof key === 'string')
      if (isPlainObject(raw.givens)) {
        Object.keys(raw.givens).forEach((cell) => { const d = Number(raw.givens[cell]); if (cellFromKey(cell) && assumptionDigitOk(d)) base.givens[cell] = d })
      }
      base.links = Array.isArray(raw.links) ? cloneAssumptionValue(raw.links) : []
      base.candColors = isPlainObject(raw.candColors) ? cloneAssumptionValue(raw.candColors) : {}
      base.twoNets = isPlainObject(raw.twoNets) ? cloneAssumptionValue(raw.twoNets) : {}
      base.als = Array.isArray(raw.als) ? cloneAssumptionValue(raw.als) : []
      return base
    }
    function normalizeAssumptionStep(raw) {
      if (!isPlainObject(raw)) return null
      const op = String(raw.op || '')
      const cell = typeof raw.cell === 'string' && cellFromKey(raw.cell) ? raw.cell : ''
      const digit = Number(raw.digit)
      if (op === 'assume' || op === 'fill' || op === 'clear') {
        if (!cell || !assumptionDigitOk(digit)) return null
        return { op, cell, digit }
      }
      if (op === 'undo') {
        const of = raw.of === 'assume' || raw.of === 'fill' || raw.of === 'clear' ? raw.of : 'fill'
        if (!cell || !assumptionDigitOk(digit)) return { op: 'undo', of }
        return { op: 'undo', of, cell, digit }
      }
      if (op === 'rollback') {
        const ev = { op: 'rollback', reason: raw.reason === 'contradiction' ? 'contradiction' : 'manual' }
        if (typeof raw.detail === 'string' && raw.detail) ev.detail = raw.detail
        return ev
      }
      if (op === 'resolved') return { op: 'resolved' }
      if (op === 'contradiction') {
        const kind = raw.kind === 'duplicate' || raw.kind === 'no-candidates' || raw.kind === 'no-place' ? raw.kind : 'contradiction'
        const cells = Array.isArray(raw.cells) ? raw.cells.filter((c) => typeof c === 'string' && cellFromKey(c)) : []
        const ev = { op: 'contradiction', kind, cells }
        if (typeof raw.detail === 'string' && raw.detail) ev.detail = raw.detail
        if (typeof raw.unit === 'string' && raw.unit) ev.unit = raw.unit
        if (assumptionDigitOk(digit)) ev.digit = digit
        if (cell) ev.cell = cell
        return ev
      }
      return null
    }
    /** Normalise the `assumptions` annotation layer (tolerant; malformed trials are dropped). */
    function normalizeAssumptions(raw) {
      let list = Array.isArray(raw) ? raw : (isPlainObject(raw) ? [raw] : [])
      if (list.length > ASSUME_MAX_TRIALS) list = list.slice(list.length - ASSUME_MAX_TRIALS)
      const out = []
      const seen = new Set()
      let auto = 1
      list.forEach((item) => {
        if (!isPlainObject(item)) return
        const steps = (Array.isArray(item.steps) ? item.steps : []).map(normalizeAssumptionStep).filter(Boolean)
        const startRaw = isPlainObject(item.start) ? item.start : null
        let start = startRaw && typeof startRaw.cell === 'string' && cellFromKey(startRaw.cell) && assumptionDigitOk(startRaw.digit)
          ? { cell: startRaw.cell, digit: Number(startRaw.digit) } : null
        if (!start) {
          const first = steps.find((step) => step.op === 'assume')
          if (first) start = { cell: first.cell, digit: first.digit }
        }
        if (!start) return
        let status = item.status === 'active' || item.status === 'contradiction' || item.status === 'undone' ? item.status : 'undone'
        let outcome = item.outcome === 'contradiction' || item.outcome === 'manual' ? item.outcome : null
        let base = normalizeAssumptionBase(item.base)
        if (status !== 'undone' && !base) { status = 'undone'; outcome = outcome || 'manual' }
        if (status === 'undone') { base = null; outcome = outcome || 'manual' }
        let id = typeof item.id === 'string' && /^a[0-9]+$/.test(item.id) ? item.id : ''
        if (!id || seen.has(id)) { while (seen.has('a' + String(auto))) auto += 1; id = 'a' + String(auto); auto += 1 }
        seen.add(id)
        const trial = { id, status, start, steps }
        if (outcome) trial.outcome = outcome
        if (base) trial.base = base
        out.push(trial)
      })
      // Only the last non-undone trial may stay active; earlier ones are closed.
      let lastActive = -1
      out.forEach((trial, index) => { if (trial.status !== 'undone') lastActive = index })
      out.forEach((trial, index) => {
        if (index !== lastActive && trial.status !== 'undone') {
          trial.status = 'undone'
          trial.outcome = trial.outcome || 'manual'
          delete trial.base
        }
      })
      return out
    }
    function activeAssumptionTrial(editor) {
      const list = editor && Array.isArray(editor.assumptions) ? editor.assumptions : []
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const trial = list[i]
        if (trial && trial.status !== 'undone' && trial.base) return trial
      }
      return null
    }
    function assumptionBaseFromEditor(editor) {
      return {
        values: Object.assign({}, (editor && editor.values) || {}),
        fresh: Object.assign({}, (editor && editor.fresh) || {}),
        candidates: cloneAssumptionValue((editor && editor.candidates) || {}),
        fills: ((editor && editor.fills) || new Array(81).fill('')).slice(),
        borders: ((editor && editor.borders) || []).slice(),
        givens: Object.assign({}, (editor && editor.givens) || {}),
        variant: (editor && editor.variant) || '',
        links: cloneAssumptionValue((editor && editor.links) || []),
        candColors: cloneAssumptionValue((editor && editor.candColors) || {}),
        twoNets: cloneAssumptionValue((editor && editor.twoNets) || {}),
        als: cloneAssumptionValue((editor && editor.als) || []),
      }
    }
    function editorFromAssumptionBase(base) {
      const b = base || {}
      return {
        values: Object.assign({}, b.values || {}), fresh: Object.assign({}, b.fresh || {}),
        candidates: cloneAssumptionValue(b.candidates || {}),
        fills: (Array.isArray(b.fills) && b.fills.length === 81 ? b.fills : new Array(81).fill('')).slice(),
        borders: Array.isArray(b.borders) ? b.borders.slice() : [],
        givens: Object.assign({}, b.givens || {}), variant: b.variant || '',
        links: cloneAssumptionValue(b.links || []), candColors: cloneAssumptionValue(b.candColors || {}),
        twoNets: cloneAssumptionValue(b.twoNets || {}), als: cloneAssumptionValue(b.als || []),
        assumptions: [],
      }
    }
    /** Rows, columns and boxes (classic) / same-colour region groups (chaos) for assumption checks. */
    function assumptionUnits(editor) {
      const units = []
      for (let r = 0; r < 9; r += 1) units.push({ kind: 'row', index: r + 1, name: '第' + String(r + 1) + '行', cells: Array.from({ length: 9 }, (_, c) => cellKey(r, c)) })
      for (let c = 0; c < 9; c += 1) units.push({ kind: 'col', index: c + 1, name: '第' + String(c + 1) + '列', cells: Array.from({ length: 9 }, (_, r) => cellKey(r, c)) })
      if ((editor && editor.variant) === 'classic') {
        for (let br = 0; br < 9; br += 3) for (let bc = 0; bc < 9; bc += 3) {
          const boxIndex = (br / 3) * 3 + (bc / 3) + 1
          units.push({ kind: 'box', index: boxIndex, name: '第' + String(boxIndex) + '宫', cells: Array.from({ length: 9 }, (_, i) => cellKey(br + Math.floor(i / 3), bc + (i % 3))) })
        }
      } else {
        const groups = new Map()
        ;((editor && editor.fills) || []).forEach((label, i) => {
          if (!label) return
          if (!groups.has(label)) groups.set(label, [])
          groups.get(label).push(cellKey(Math.floor(i / 9), i % 9))
        })
        let groupIndex = 0
        groups.forEach((cells, label) => { groupIndex += 1; units.push({ kind: 'group', index: groupIndex, name: '颜色组 ' + label, cells }) })
      }
      return units
    }
    /**
     * Current contradiction of the active trial (null when none):
     *  - duplicate: a digit appears twice in a row/column/box (classic) or row/column/colour group (chaos);
     *  - no-candidates: a cell that had candidate marks before the trial now has none;
     *  - no-place: a unit that had candidate marks in every remaining empty cell has no place for a digit.
     * Candidate-based checks only look at cells that carried candidate marks in the trial's base
     * snapshot, so a fresh board without candidate marks never reports a fake soft contradiction.
     */
    function assumptionContradiction(editor) {
      const trial = activeAssumptionTrial(editor)
      if (!trial || !trial.base) return null
      const values = (editor && editor.values) || {}
      const units = assumptionUnits(editor)
      for (const unit of units) {
        const seen = new Map()
        for (const cell of unit.cells) {
          const v = values[cell]
          if (v === undefined) continue
          if (!seen.has(v)) seen.set(v, [])
          seen.get(v).push(cell)
        }
        const digits = [...seen.keys()].sort((a, b) => a - b)
        for (const digit of digits) {
          const cells = seen.get(digit)
          if (cells.length > 1) {
            cells.sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
            return { kind: 'duplicate', unit: unit.name, digit, cells: cells.slice(), detail: unit.name + '数字 ' + String(digit) + ' 重复：' + cells.join('、') }
          }
        }
      }
      const markedAtBase = new Set(Object.keys((trial.base && trial.base.candidates) || {}))
      if (markedAtBase.size === 0) return null
      const clearedCells = assumptionClearedCells(trial)
      const markedSorted = [...markedAtBase].sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
      for (const cell of markedSorted) {
        if (values[cell] !== undefined || clearedCells.has(cell)) continue
        const ds = editor.candidates && editor.candidates[cell]
        if (!Array.isArray(ds) || ds.length === 0) return { kind: 'no-candidates', cell, cells: [cell], detail: cell + ' 没有候选了（按当前候选）' }
      }
      for (const unit of units) {
        const empties = unit.cells.filter((cell) => values[cell] === undefined)
        if (empties.length === 0) continue
        if (empties.some((cell) => clearedCells.has(cell))) continue
        if (!empties.every((cell) => markedAtBase.has(cell))) continue
        for (let digit = 1; digit <= 9; digit += 1) {
          let placed = false
          let possible = 0
          for (const cell of unit.cells) {
            if (values[cell] === digit) { placed = true; break }
            if (values[cell] !== undefined) continue
            const ds = editor.candidates && editor.candidates[cell]
            if (Array.isArray(ds) && ds.indexOf(digit) >= 0) possible += 1
          }
          if (placed || possible > 0) continue
          return { kind: 'no-place', unit: unit.name, digit, cells: empties.slice(), detail: unit.name + '没有数字 ' + String(digit) + ' 的位置（按当前候选）' }
        }
      }
      return null
    }
    /** Replay the append-only steps from the trial base → state stack + mutating steps (for 撤销). */
    function assumptionReplay(trial) {
      const base = trial && trial.base ? normalizeAssumptionBase(trial.base) : null
      if (!base) return { states: [], steps: [] }
      const states = [editorFromAssumptionBase(base)]
      const steps = []
      for (const step of (Array.isArray(trial.steps) ? trial.steps : [])) {
        if (!step || typeof step !== 'object') continue
        const top = states[states.length - 1]
        if (step.op === 'assume' || step.op === 'fill') {
          const next = pruneEditorAnnotations(applyEditorAction(top, { type: 'fill', cell: step.cell, digit: step.digit }))
          states.push(next); steps.push(step)
        } else if (step.op === 'clear') {
          const next = pruneEditorAnnotations(applyEditorAction(top, { type: 'clearValue', cell: step.cell }))
          states.push(next); steps.push(step)
        } else if (step.op === 'undo') {
          if (states.length > 1) { states.pop(); steps.pop() }
        } else if (step.op === 'rollback') {
          while (states.length > 1) { states.pop(); steps.pop() }
        }
      }
      return { states, steps }
    }
    function assumptionContradictionEvent(contra) {
      if (!contra) return null
      const ev = { op: 'contradiction', kind: contra.kind, cells: (contra.cells || []).slice(), detail: contra.detail || '' }
      if (contra.unit) ev.unit = contra.unit
      if (contra.digit) ev.digit = contra.digit
      if (contra.cell) ev.cell = contra.cell
      return ev
    }
    function assumptionContradictionKey(contra) {
      return contra ? String(contra.kind) + '|' + String(contra.detail || '') : ''
    }
    function assumptionTransitionEvents(before, after) {
      const events = []
      const b = assumptionContradictionKey(before)
      const a = assumptionContradictionKey(after)
      if (a && a !== b) events.push(assumptionContradictionEvent(after))
      else if (!a && b) events.push({ op: 'resolved' })
      return events
    }
    function nextAssumptionId(trials) {
      let n = (trials && trials.length ? trials.length : 0) + 1
      const used = new Set((trials || []).map((trial) => trial && trial.id))
      while (used.has('a' + String(n))) n += 1
      return 'a' + String(n)
    }
    /** Render-side view of the active trial: filled cells by role + current contradiction. */
    function assumptionViewFor(editor) {
      const trial = activeAssumptionTrial(editor)
      if (!trial || !trial.base) return { active: false, cells: {}, contradiction: null }
      const baseValues = trial.base.values || {}
      const values = (editor && editor.values) || {}
      const cells = {}
      Object.keys(values).forEach((cell) => {
        const cur = values[cell]
        if (cur === undefined || baseValues[cell] === cur) return
        cells[cell] = cell === trial.start.cell && cur === trial.start.digit ? 'assume' : 'derive'
      })
      return { active: true, trialId: trial.id, start: trial.start, cells, contradiction: assumptionContradiction(editor) }
    }
    function assumptionNote(editor) {
      const trial = activeAssumptionTrial(editor)
      const list = editor && Array.isArray(editor.assumptions) ? editor.assumptions : []
      if (trial) {
        const replay = assumptionReplay(trial)
        const contra = assumptionContradiction(editor)
        if (contra) return '假设中 ' + trial.start.cell + '=' + String(trial.start.digit) + '（' + String(replay.steps.length) + ' 步 · 矛盾：' + contra.detail + '）· 撤销=回退一步 · 撤销假设=整条回退并留记录'
        return '假设中 ' + trial.start.cell + '=' + String(trial.start.digit) + '（' + String(replay.steps.length) + ' 步）· 1–9 继续填 · 撤销=回退一步 · 撤销假设=整条回退并留记录'
      }
      const last = list.length ? list[list.length - 1] : null
      if (last) {
        const how = last.outcome === 'contradiction' ? '矛盾' : '手动'
        return '假设记录已保留：' + last.id + ' 假设 ' + last.start.cell + '=' + String(last.start.digit) + ' → ' + how + '撤销 · 填充与撤销都在记录里（不抵消）；选格按 1–9 开始下一次假设'
      }
      return '假设模式：选格按 1–9 填假设/推导数（自动清同数字候选）；自动报矛盾（重复/无候选/数字无位置）；撤销=回退一步，撤销假设=整条回退；两者都记入假设记录（不抵消）'
    }
    /**
     * Pure reducer for 假设 actions:
     *   {type:'assumeFill', cell, digit} | {type:'assumeClear', cell} | {type:'assumeUndo'} | {type:'assumeRollback'}
     * Returns a new editor (or the same one when nothing changed) + feedback message.
     */
    function applyAssumptionAction(editor, action) {
      if (!editor || !action || typeof action !== 'object') return { editor, changed: false, ok: false, message: '假设：无效操作' }
      const type = String(action.type || '')
      const currentTrials = normalizeAssumptions(editor.assumptions)
      let activeIndex = -1
      for (let i = currentTrials.length - 1; i >= 0; i -= 1) { if (currentTrials[i].status !== 'undone') { activeIndex = i; break } }
      const active = activeIndex >= 0 ? currentTrials[activeIndex] : null
      const activeThrough = (trials) => {
        // Only the last trial is non-undone; make sure earlier ones are closed.
        return trials.map((trial, index) => {
          if (index === activeIndex || trial.status === 'undone') return trial
          const closed = Object.assign({}, trial, { status: 'undone', outcome: trial.outcome || 'manual' })
          delete closed.base
          return closed
        })
      }
      if (type === 'assumeFill') {
        const cell = typeof action.cell === 'string' && cellFromKey(action.cell) ? action.cell : ''
        const digit = Number(action.digit)
        if (!cell || !assumptionDigitOk(digit)) return { editor, changed: false, ok: false, message: '假设：请先选一格，再按 1–9' }
        if (editor.givens && Object.prototype.hasOwnProperty.call(editor.givens, cell)) return { editor, changed: false, ok: false, message: '假设：' + cell + ' 是给定格，不能填写' }
        if (editor.values && editor.values[cell] === digit) return { editor, changed: false, ok: true, message: cell + ' 已经是 ' + String(digit) + '（无变化）' }
        const baseEditor = Object.assign({}, editor, { assumptions: [] })
        const applied = pruneEditorAnnotations(applyEditorAction(baseEditor, { type: 'fill', cell, digit }))
        if (!applied || applied.values[cell] !== digit) return { editor, changed: false, ok: false, message: '假设：无法在 ' + cell + ' 填入 ' + String(digit) }
        if (!active) {
          const base = assumptionBaseFromEditor(editor)
          const trial = { id: nextAssumptionId(currentTrials), status: 'active', start: { cell, digit }, steps: [{ op: 'assume', cell, digit }], base }
          const tempTrials = currentTrials.concat([trial])
          const tempEditor = Object.assign({}, applied, { assumptions: tempTrials })
          const after = assumptionContradiction(tempEditor)
          const events = assumptionTransitionEvents(null, after)
          const finalTrial = Object.assign({}, trial, { steps: trial.steps.concat(events), status: after ? 'contradiction' : 'active' })
          const finalTrials = tempTrials.slice(); finalTrials[finalTrials.length - 1] = finalTrial
          return {
            editor: Object.assign({}, applied, { assumptions: finalTrials }), changed: true, ok: !after,
            message: '已开始假设 ' + cell + '=' + String(digit) + '（记录 ' + finalTrial.id + '）' + (after ? '；矛盾：' + after.detail + '（可撤销假设，记录保留）' : '；继续 1–9 填推导数，或撤销假设'),
          }
        }
        const trial0 = active
        const before = assumptionContradiction(editor)
        const newSteps = trial0.steps.concat([{ op: 'fill', cell, digit }])
        const tempTrial = Object.assign({}, trial0, { steps: newSteps, status: 'active' })
        const tempTrials = activeThrough(currentTrials.slice(0, activeIndex).concat([tempTrial], currentTrials.slice(activeIndex + 1)))
        const tempEditor = Object.assign({}, applied, { assumptions: tempTrials })
        const after = assumptionContradiction(tempEditor)
        const events = assumptionTransitionEvents(before, after)
        const finalTrial = Object.assign({}, tempTrial, { steps: newSteps.concat(events), status: after ? 'contradiction' : 'active' })
        const finalTrials = tempTrials.slice(); finalTrials[activeIndex] = finalTrial
        const replay = assumptionReplay(finalTrial)
        return {
          editor: Object.assign({}, applied, { assumptions: finalTrials }), changed: true, ok: !after,
          message: '假设中填 ' + cell + '=' + String(digit) + '（第 ' + String(replay.steps.length) + ' 步）' + (after ? '；矛盾：' + after.detail + '（记录已保留；可撤销/撤销假设）' : ''),
        }
      }
      if (type === 'assumeClear') {
        if (!active) return { editor, changed: false, ok: false, message: '假设：当前没有进行中的假设（按 1–9 开始假设）' }
        const cell = typeof action.cell === 'string' && cellFromKey(action.cell) ? action.cell : ''
        if (!cell) return { editor, changed: false, ok: false, message: '假设：请先选要清除的格' }
        if (editor.givens && Object.prototype.hasOwnProperty.call(editor.givens, cell)) return { editor, changed: false, ok: false, message: '假设：' + cell + ' 是给定格，不能清除' }
        if (editor.values[cell] === undefined) return { editor, changed: false, ok: true, message: cell + ' 没有填数可清除' }
        const old = editor.values[cell]
        const before = assumptionContradiction(editor)
        const baseEditor = Object.assign({}, editor, { assumptions: [] })
        const applied = pruneEditorAnnotations(applyEditorAction(baseEditor, { type: 'clearValue', cell }))
        if (!applied || applied.values[cell] === old) return { editor, changed: false, ok: false, message: '假设：无法清除 ' + cell }
        const newSteps = active.steps.concat([{ op: 'clear', cell, digit: old }])
        const tempTrial = Object.assign({}, active, { steps: newSteps, status: 'active' })
        const tempTrials = activeThrough(currentTrials.slice(0, activeIndex).concat([tempTrial], currentTrials.slice(activeIndex + 1)))
        const tempEditor = Object.assign({}, applied, { assumptions: tempTrials })
        const after = assumptionContradiction(tempEditor)
        const events = assumptionTransitionEvents(before, after)
        const finalTrial = Object.assign({}, tempTrial, { steps: newSteps.concat(events), status: after ? 'contradiction' : 'active' })
        const finalTrials = tempTrials.slice(); finalTrials[activeIndex] = finalTrial
        return {
          editor: Object.assign({}, applied, { assumptions: finalTrials }), changed: true, ok: !after,
          message: '假设中清除 ' + cell + '=' + String(old) + (after ? '；矛盾：' + after.detail : '') + '（记录保留）',
        }
      }
      if (type === 'assumeUndo') {
        if (!active) return { editor, changed: false, ok: false, message: '假设：当前没有进行中的假设' }
        const replay = assumptionReplay(active)
        if (!replay.steps.length) return { editor, changed: false, ok: false, message: '假设：没有可撤销的步骤' }
        const last = replay.steps[replay.steps.length - 1]
        const before = assumptionContradiction(editor)
        const undoEvent = { op: 'undo', of: last.op, cell: last.cell, digit: last.digit }
        const actionLabel = last.op === 'clear' ? '清除 ' + last.cell + '=' + String(last.digit) : (last.op === 'assume' ? '假设 ' : '填 ') + last.cell + '=' + String(last.digit)
        if (last.op === 'assume' && replay.steps.length === 1) {
          const outcome = before ? 'contradiction' : 'manual'
          const trial = Object.assign({}, active, { status: 'undone', outcome, steps: active.steps.concat([undoEvent]) })
          delete trial.base
          const finalTrials = currentTrials.slice(); finalTrials[activeIndex] = trial
          const restored = editorFromAssumptionBase(normalizeAssumptionBase(active.base))
          return {
            editor: Object.assign({}, restored, { assumptions: finalTrials }), changed: true, ok: true,
            message: '已撤销假设 ' + last.cell + '=' + String(last.digit) + (outcome === 'contradiction' ? '（矛盾）' : '') + '；记录保留，可开始下一次假设',
          }
        }
        const prev = replay.states[replay.states.length - 2]
        const tempTrial = Object.assign({}, active, { steps: active.steps.concat([undoEvent]), status: 'active' })
        const tempTrials = activeThrough(currentTrials.slice(0, activeIndex).concat([tempTrial], currentTrials.slice(activeIndex + 1)))
        const tempEditor = Object.assign({}, prev, { assumptions: tempTrials })
        const after = assumptionContradiction(tempEditor)
        const events = assumptionTransitionEvents(before, after)
        const finalTrial = Object.assign({}, tempTrial, { steps: tempTrial.steps.concat(events), status: after ? 'contradiction' : 'active' })
        const finalTrials = tempTrials.slice(); finalTrials[activeIndex] = finalTrial
        return {
          editor: Object.assign({}, prev, { assumptions: finalTrials }), changed: true, ok: !after,
          message: '已撤销最后一步：' + actionLabel + '（记录保留）' + (after ? '；仍有矛盾：' + after.detail : ''),
        }
      }
      if (type === 'assumeRollback') {
        if (!active) return { editor, changed: false, ok: false, message: '假设：当前没有进行中的假设可回退' }
        const before = assumptionContradiction(editor)
        const outcome = before ? 'contradiction' : 'manual'
        const event = { op: 'rollback', reason: outcome }
        if (before && before.detail) event.detail = before.detail
        const trial = Object.assign({}, active, { status: 'undone', outcome, steps: active.steps.concat([event]) })
        delete trial.base
        const finalTrials = currentTrials.slice(); finalTrials[activeIndex] = trial
        const restored = editorFromAssumptionBase(normalizeAssumptionBase(active.base))
        return {
          editor: Object.assign({}, restored, { assumptions: finalTrials }), changed: true, ok: true,
          message: '已回退假设 ' + active.start.cell + '=' + String(active.start.digit) + (outcome === 'contradiction' ? '（矛盾）' : '（手动）') + '；记录保留（填充与撤销都在记录里），可继续下一次假设',
        }
      }
      return { editor, changed: false, ok: false, message: '假设：无效操作' }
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
     * Preset colour pairs for 双色 networks (2026-12-25, 色弱友好重做). Each pair can be
     * bound to one candidate start (e.g. r1c2:4) to paint its strong-relation network with
     * A/B alternating; several presets → several networks at once.
     *
     * Accessibility rule (uniform for every preset): **A is always a deep fill with white
     * ink; B is always a light fill with dark ink**. Even when hue is hard to tell apart,
     * fill lightness + ink colour distinguish A from B; every pair also passes a strong
     * luminance-contrast / grayscale check. Pairs are tuned for colour-vision deficiency
     * (yellow vs orange no longer sit at the same lightness, and the old ice-cyan/sky-blue
     * light pair was replaced by light green vs sky blue).
     *
     * 续二十 (2026-12-28 20:52–20:53 user): 4 pairs re-tuned on user feedback —
     *   ① 夜航蓝/亮黄 unchanged ("第一对很好");
     *   ② 深绿/亮绿 (was 深松绿/亮粉; 亮绿 is bright and easy to read);
     *   ③ 紫/亮粉 (a slightly deep violet — not too dark, stays apart from navy — + a bright/vivid
     *      pink; was 梅紫/嫩绿; user follow-up 20:59: 紫比浅紫略深、别太深，粉要亮一点);
     *   ④ 中国红/晴空蓝 — B was #C7E8FF and looked almost white ("跟白色很像…看不出来"),
     *      so it is now a clearly visible sky blue #7DD3FC and A deepens to #991B1B to keep
     *      the pair contrast ≥ 4.5. A/B tokens stay `pine/pink`, `plum/green`, `red/sky`
     *      and ids stay `pine-pink/plum-green/red-sky` (stable keys + legacy aliases).
     *
     * `a`/`b` are also the derived overlay colour tokens stored in `resolveTwoColorLayers`
     * (`navy`, `yellow`, …); `aHex`/`bHex` are the actual candidate-box fills in BOTH
     * themes and `aInk`/`bInk` the digit inks. Candidate-colour K's nine soft palette
     * colours are untouched.
     *
     * Legacy ids: old `twoNets` starts (`blue-orange` / `green-magenta` / `purple-yellow`,
     * plus older aliases `green-purple` / `magenta-lime`) normalize onto the new presets so
     * existing boards keep their starts; legacy candColors-painted networks are migrated by
     * `migrateLegacyTwoNets` using the old palette pairs.
     */
    const TWO_COLOR_PRESETS = [
      { id: 'navy-yellow', a: 'navy', b: 'yellow', aHex: '#123F9E', bHex: '#FFE066', aInk: '#ffffff', bInk: '#16202c', aName: '夜航蓝', bName: '亮黄', label: '夜航蓝/亮黄' },
      { id: 'pine-pink', a: 'pine', b: 'pink', aHex: '#0A5544', bHex: '#86F58E', aInk: '#ffffff', bInk: '#16202c', aName: '深绿', bName: '亮绿', label: '深绿/亮绿' },
      { id: 'plum-green', a: 'plum', b: 'green', aHex: '#6B24C9', bHex: '#FFB8DC', aInk: '#ffffff', bInk: '#16202c', aName: '紫', bName: '亮粉', label: '紫/亮粉' },
      { id: 'red-sky', a: 'red', b: 'sky', aHex: '#991B1B', bHex: '#7DD3FC', aInk: '#ffffff', bInk: '#16202c', aName: '中国红', bName: '晴空蓝', label: '中国红/晴空蓝' },
    ]
    const TWO_PRESET_ALIASES = {
      'blue-orange': 'navy-yellow',
      'green-magenta': 'pine-pink',
      'green-purple': 'pine-pink',
      'purple-yellow': 'plum-green',
      'magenta-lime': 'plum-green',
    }
    const DEFAULT_TWO_COLORS = { a: TWO_COLOR_PRESETS[0].a, b: TWO_COLOR_PRESETS[0].b }
    /** Derived-overlay colour token → rendered box fill/ink + human name. */
    const TWO_COLOR_INFO = {}
    for (const preset of TWO_COLOR_PRESETS) {
      TWO_COLOR_INFO[preset.a] = { fill: preset.aHex, ink: preset.aInk, name: preset.aName, presetId: preset.id, side: 'a' }
      TWO_COLOR_INFO[preset.b] = { fill: preset.bHex, ink: preset.bInk, name: preset.bName, presetId: preset.id, side: 'b' }
    }
    function twoColorInfo(name) {
      return typeof name === 'string' && TWO_COLOR_INFO[name] ? TWO_COLOR_INFO[name] : null
    }
    /** Old preset ids/pairs used by legacy candColors-painted networks (no twoNets field). */
    const LEGACY_TWO_PALETTE = {
      'navy-yellow': [['blue', 'orange']],
      'pine-pink': [['green', 'magenta'], ['green', 'purple']],
      'plum-green': [['purple', 'yellow'], ['magenta', 'lime']],
    }
    const TWO_NET_START_RE = /^(r[1-9]c[1-9]):([1-9])$/

    function normalizeTwoPair(pair) {
      const a = pair && (Array.isArray(pair) ? pair[0] : pair.a)
      const b = pair && (Array.isArray(pair) ? pair[1] : pair.b)
      const ok = (name) => typeof name === 'string' && name !== 'white' && (Boolean(SOFT[name]) || Boolean(TWO_COLOR_INFO[name]))
      if (ok(a) && ok(b) && a !== b) return { a, b }
      return { a: DEFAULT_TWO_COLORS.a, b: DEFAULT_TWO_COLORS.b }
    }

    function twoPresetById(id) {
      let canonical = typeof id === 'string' ? id : ''
      for (let guard = 0; TWO_PRESET_ALIASES[canonical] && guard < 8; guard += 1) canonical = TWO_PRESET_ALIASES[canonical]
      return TWO_COLOR_PRESETS.find((preset) => preset.id === canonical) || TWO_COLOR_PRESETS[0]
    }

    /** Normalize 双色 network definitions: `{ [presetId]: 'rNcM:D' }` (one candidate start per preset). */
    function normalizeTwoNets(raw) {
      const out = {}
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
      for (const preset of TWO_COLOR_PRESETS) {
        // canonical id first, then legacy alias ids (old blue-orange/green-magenta/purple-yellow
        // and older green-purple/magenta-lime); first valid string wins.
        let value = null
        const keys = [preset.id].concat(Object.keys(TWO_PRESET_ALIASES).filter((oldId) => TWO_PRESET_ALIASES[oldId] === preset.id))
        for (const key of keys) {
          if (typeof raw[key] === 'string') { value = raw[key]; break }
        }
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
     *
     * 2026-12-26 用户要求「先选中」优先于「隐藏」：每个颜色对同时有「选中（当前用于放起点）」
     * 与「显示/隐藏」两态。点未选中的颜色对（即使它的网正在显示）→ 先选中它、不隐藏；
     * 只有点已选中且显示中的颜色对才隐藏并清掉选中（起点保留）。决策抽成 twoPairClickState()
     * 供 BoardCard 与单测共用。
     */
    const TWO_HIDDEN_KEY = 'sudoku-board:two-hidden:v1'
    function normalizeTwoHidden(raw) {
      const out = []
      if (!Array.isArray(raw)) return out
      for (const item of raw) {
        let id = typeof item === 'string' ? item : ''
        for (let guard = 0; TWO_PRESET_ALIASES[id] && guard < 8; guard += 1) id = TWO_PRESET_ALIASES[id]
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
     * 双色颜色对点击决策（2026-12-26 用户要求「先选中」优先于「隐藏」）。
     * 旧逻辑：点已显示但未被选中的颜色对 → 先隐藏它。新规则：
     *   - 未选中的颜色对（不论显示中/已隐藏/未设起点）→ 先设为当前选中；
     *     已隐藏的顺带取消隐藏（显示并选中），显示中的保持显示（只是选中它）；
     *   - 已选中且显示中的颜色对 → 隐藏它并清除选中（起点保留；再点该颜色对 → 重新显示并选中）；
     *   - 已选中但未设起点/未显示 → 保持选中（没有可隐藏的网）。
     * 返回 { action: 'hide' | 'select', selected, hidden, wasShown, wasHidden, hasStart }。
     */
    function twoPairClickState(pairId, selectedPair, hiddenList, twoNets) {
      const id = twoPresetById(pairId).id
      const selectedId = typeof selectedPair === 'string' && selectedPair ? twoPresetById(selectedPair).id : ''
      const nets = normalizeTwoNets(twoNets)
      const hidden = normalizeTwoHidden(hiddenList)
      const hasStart = Boolean(nets[id])
      const hiddenNow = hidden.indexOf(id) >= 0
      const shown = hasStart && !hiddenNow
      if (selectedId === id && shown) {
        return { action: 'hide', selected: '', hidden: hidden.concat([id]), wasShown: true, wasHidden: false, hasStart }
      }
      const nextHidden = hiddenNow ? hidden.filter((item) => item !== id) : hidden
      return { action: 'select', selected: id, hidden: nextHidden, wasShown: shown, wasHidden: hiddenNow, hasStart }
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
        // Old cards painted the network directly into candColors with the old palette
        // names (blue/orange, green/magenta, purple/yellow; plus the older green/purple and
        // magenta/lime variants). Try those pairs before moving the colours to twoNets.
        for (const [oldA, oldB] of (LEGACY_TWO_PALETTE[preset.id] || [])) {
          for (const start of [...adj.keys()].sort()) {
            const plan = strongTwoColorPlan(model, start, { a: oldA, b: oldB })
            if (plan.nodes.length < 2) continue
            const matches = plan.nodes.every((id) => {
              const parts = id.split(':')
              return candColorAt(remaining, parts[0], Number(parts[1])) === plan.colors.get(id)
            })
            if (matches) { found = { start, plan }; break }
          }
          if (found) break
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

    /** 双值 auto-follow preference: a board that already carries white boxes ALWAYS counts as
     *  enabled (so a stored '0' from an earlier board never leaves existing whites stale on a
     *  later white-bearing card); otherwise the stored flag decides. */
    function loadBiLocalAuto(candColors) {
      if (countCandColorName(candColors, 'white') > 0) return true
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem(BILOCAL_AUTO_KEY)
          if (raw === '1') return true
          if (raw === '0') return false
        }
      } catch { /* ignore */ }
      return false
    }

    function saveBiLocalAuto(on) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(BILOCAL_AUTO_KEY, on ? '1' : '0')
      } catch { /* ignore */ }
    }

    // 只删候选 (candidate delete-only) tool preference: when ON, candidate-mode 1–9 only
    // removes existing candidates (never adds or converts fills); 清空 clears candidate
    // marks only; 全标 still fills; no-selection digits still toggle highlight. Persisted
    // as a browser preference (like 双值 auto-follow), NOT board state; 重做 keeps it.
    const CANDIDATE_DELETE_ONLY_KEY = 'sudoku-board:candidate-delete-only:v1'
    function loadCandidateDeleteOnly() {
      try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage.getItem(CANDIDATE_DELETE_ONLY_KEY) === '1'
      } catch { /* ignore */ }
      return false
    }
    function saveCandidateDeleteOnly(on) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(CANDIDATE_DELETE_ONLY_KEY, on ? '1' : '0')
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

    /* ===== src/40-auto-single.js — 自动1 (autoSinglePlan): naked/hidden singles, cascade, messages ===== */
    const AUTO_SINGLE_INK_KEYS = null
    /** 自动1: fill every empty cell whose remaining candidates are exactly ONE digit
     * (naked single), and — on classic boards — every digit that has only ONE legal
     * candidate position left inside a unit (hidden single: same 3×3 box / row / column).
     * Naked singles are filled first (row-major), then hidden singles (row → column → box,
     * digit 1–9) — both from the CURRENT candidate marks, so hidden singles are computed
     * from the same candidate state as naked singles. Each fill auto-cleans that digit
     * from peers (same rule as 填数: row/column/3×3 box classic; row/column/same-colour
     * group chaos) and cascades until stable. A lone candidate that already conflicts with
     * a placed peer digit is stale and is SKIPPED (skipped[]) so auto-fill never creates a
     * duplicate; stale marked occurrences never count as a hidden-single position.
     * Hidden singles are classic-only (chaos regions are discovered from colour groups and
     * may be incomplete, so only naked singles are filled there).
     * Pure; returns a new editor only when something was filled. */
    // Static index tables for autoSinglePlan (built once per module load): cell keys in
    // row-major order (0..80 = r*9+c), the classic peer lists used by fill auto-clean and
    // the 27 classic hidden-single units in their deterministic scan order.
    const AUTO_CELL_KEYS = Array.from({ length: 81 }, (_, i) => cellKey(Math.floor(i / 9), i % 9))
    const AUTO_ROWCOL_PEERS = Array.from({ length: 81 }, (_, i) => {
      const r = Math.floor(i / 9)
      const c = i % 9
      const list = []
      for (let k = 0; k < 9; k += 1) {
        if (k !== c) list.push(r * 9 + k)
        if (k !== r) list.push(k * 9 + c)
      }
      return list
    })
    const AUTO_CLASSIC_PEERS = AUTO_ROWCOL_PEERS.map((base, i) => {
      const r = Math.floor(i / 9)
      const c = i % 9
      const br = Math.floor(r / 3) * 3
      const bc = Math.floor(c / 3) * 3
      const out = base.slice()
      for (let rr = 0; rr < 3; rr += 1) for (let cc = 0; cc < 3; cc += 1) {
        const j = (br + rr) * 9 + bc + cc
        if (j !== i) out.push(j)
      }
      return out
    })
    const AUTO_CLASSIC_UNITS = (() => {
      const units = []
      for (let r = 0; r < 9; r += 1) {
        const cells = new Array(9)
        for (let c = 0; c < 9; c += 1) cells[c] = r * 9 + c
        units.push({ id: 'row ' + String(r + 1), cells })
      }
      for (let c = 0; c < 9; c += 1) {
        const cells = new Array(9)
        for (let r = 0; r < 9; r += 1) cells[r] = r * 9 + c
        units.push({ id: 'col ' + String(c + 1), cells })
      }
      for (let b = 0; b < 9; b += 1) {
        const br = Math.floor(b / 3) * 3
        const bc = (b % 3) * 3
        const cells = []
        for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) cells.push((br + r) * 9 + bc + c)
        units.push({ id: 'box ' + String(b + 1), cells })
      }
      return units
    })()

    /**
     * 自动1 plan — perf-optimized (P1.1) but behavior-identical to the original scanner.
     *
     * Fill every empty cell whose remaining candidates are exactly ONE digit (naked
     * single), and — on classic boards — every digit that has only ONE legal candidate
     * position left inside a unit (hidden single: row → column → 3×3 box, digit 1–9).
     * Naked singles are filled first (row-major); a fill auto-cleans that digit from
     * peers (classic: row/column/3×3 box; chaos: row/column/same-colour group) and the
     * cascade repeats until stable. A lone candidate that already conflicts with a placed
     * peer digit is stale and SKIPPED (skipped[]); stale marked occurrences never count as
     * a hidden-single position. Hidden singles are classic-only (chaos regions are
     * discovered from colour groups and may be incomplete, so only naked singles are
     * filled there).
     *
     * Implementation: instead of the old per-check regex + `peerHas` row/col/box scans,
     * the plan keeps a working shadow of placed digits as per-row/col/box (or same-colour
     * group) bit masks plus per-cell candidate arrays/masks. Fills update the shadow
     * incrementally (peers only), and each iteration scans cells/units with bit tests.
     * The actual state transition still goes through `applyEditorAction` +
     * `pruneEditorAnnotations`, so the resulting editor, `filled`/`skipped` entries and
     * cascade order are identical to a user 填数. Pure; returns a new editor only when
     * something was filled (same editor reference otherwise).
     */
    function autoSinglePlan(editor) {
      if (!editor || typeof editor !== 'object') return { editor, filled: [], skipped: [] }
      const classic = editor.variant === 'classic'
      const values = editor.values || {}
      const candsIn = editor.candidates && typeof editor.candidates === 'object' ? editor.candidates : {}
      const fillsIn = Array.isArray(editor.fills) ? editor.fills : []
      // Working shadow: placed digits (presence + numeric value bit masks) and candidates.
      // `peerHas` in the original compared strictly with the numeric digit (=== digit), so
      // only numeric 1..9 placed values set a used bit; any other value only marks the
      // cell as filled (matching `values[cell] !== undefined`).
      const hasVal = new Uint8Array(81)
      const rowUsed = new Uint16Array(9)
      const colUsed = new Uint16Array(9)
      const boxUsed = new Uint16Array(9)
      const groupUsed = new Map()
      // Chaos: fill label -> cell indices (all cells of the same-colour group).
      const groupCells = new Map()
      if (!classic) {
        for (let i = 0; i < 81; i += 1) {
          const label = fillsIn[i] || ''
          if (label === '') continue
          let list = groupCells.get(label)
          if (!list) { list = []; groupCells.set(label, list) }
          list.push(i)
        }
      }
      let emptyCount = 0
      for (let i = 0; i < 81; i += 1) {
        const raw = values[AUTO_CELL_KEYS[i]]
        if (raw === undefined) { emptyCount += 1; continue }
        hasVal[i] = 1
        if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 9) {
          const bit = 1 << raw
          const r = Math.floor(i / 9)
          const c = i % 9
          rowUsed[r] |= bit
          colUsed[c] |= bit
          if (classic) boxUsed[Math.floor(r / 3) * 3 + Math.floor(c / 3)] |= bit
          else {
            const label = fillsIn[i] || ''
            if (label !== '') groupUsed.set(label, (groupUsed.get(label) || 0) | bit)
          }
        }
      }
      if (emptyCount === 0) return { editor, filled: [], skipped: [] }
      const candArr = new Array(81)
      const candMask = new Uint16Array(81)
      let anyCandidate = false
      for (let i = 0; i < 81; i += 1) {
        const ds = candsIn[AUTO_CELL_KEYS[i]]
        if (!Array.isArray(ds)) continue
        candArr[i] = ds
        let m = 0
        for (let k = 0; k < ds.length; k += 1) {
          const d = ds[k]
          if (typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 9) m |= 1 << d
        }
        candMask[i] = m
        if (m !== 0) anyCandidate = true
      }
      if (!anyCandidate) return { editor, filled: [], skipped: [] }
      // Peer index lists for fill auto-clean (classic: row/column/box; chaos: row/column +
      // same-colour group). Forgotten fills in the original used a Set; duplicates here
      // are harmless because the second visit sees the candidate bit already cleared.
      const peerLists = new Array(81)
      for (let i = 0; i < 81; i += 1) {
        if (classic) { peerLists[i] = AUTO_CLASSIC_PEERS[i]; continue }
        const base = AUTO_ROWCOL_PEERS[i]
        const label = fillsIn[i] || ''
        const members = label === '' ? null : groupCells.get(label)
        if (!members || members.length === 0) { peerLists[i] = base; continue }
        const out = base.slice()
        for (let k = 0; k < members.length; k += 1) if (members[k] !== i) out.push(members[k])
        peerLists[i] = out
      }
      // A candidate at cell i with digit bit is stale when a placed peer already holds it.
      const peerConflicts = (i, bit) => {
        const r = Math.floor(i / 9)
        const c = i % 9
        let used = rowUsed[r] | colUsed[c]
        if (classic) used |= boxUsed[Math.floor(r / 3) * 3 + Math.floor(c / 3)]
        else {
          const label = fillsIn[i] || ''
          if (label !== '') used |= groupUsed.get(label) || 0
        }
        return (used & bit) !== 0
      }
      const units = classic ? AUTO_CLASSIC_UNITS : null
      // Hidden single: a digit appears as a legal marked candidate in exactly ONE empty
      // cell of a unit (rows → columns → boxes, digit 1–9); stale occurrences are ignored.
      const hiddenSingleAt = () => {
        for (let ui = 0; ui < units.length; ui += 1) {
          const unit = units[ui]
          const cells = unit.cells
          for (let digit = 1; digit <= 9; digit += 1) {
            const bit = 1 << digit
            let only = -1
            let count = 0
            for (let k = 0; k < 9; k += 1) {
              const i = cells[k]
              if (hasVal[i] || (candMask[i] & bit) === 0 || peerConflicts(i, bit)) continue
              count += 1
              only = i
              if (count > 1) break
            }
            if (count === 1) return { index: only, digit, kind: 'hidden', unit: unit.id }
          }
        }
        return null
      }

      let cur = editor
      const filled = []
      const skipped = []
      const skippedSeen = new Set()
      for (let guard = 0; guard < 81; guard += 1) {
        let target = null
        // 1) Naked singles first (cell with exactly one remaining candidate), row-major.
        for (let i = 0; i < 81; i += 1) {
          if (hasVal[i]) continue
          const ds = candArr[i]
          if (!ds || ds.length !== 1) continue
          const digit = Number(ds[0])
          if (!Number.isInteger(digit) || digit < 1 || digit > 9) continue
          if (peerConflicts(i, 1 << digit)) {
            const k = AUTO_CELL_KEYS[i] + ':' + String(digit)
            if (!skippedSeen.has(k)) { skippedSeen.add(k); skipped.push({ cell: AUTO_CELL_KEYS[i], digit }) }
            continue
          }
          target = { index: i, cell: AUTO_CELL_KEYS[i], digit }
          break
        }
        // 2) Then hidden singles (one position left for a digit in a row/column/box).
        if (!target && units) {
          const hidden = hiddenSingleAt()
          if (hidden) target = { index: hidden.index, cell: AUTO_CELL_KEYS[hidden.index], digit: hidden.digit, kind: hidden.kind, unit: hidden.unit }
        }
        if (!target) break
        // Apply through the real editor transition so the result is byte-identical to a
        // user 填数 (given locking, auto-clean, candidate/annotation pruning).
        const next = pruneEditorAnnotations(applyEditorAction(cur, { type: 'fill', cell: target.cell, digit: target.digit }))
        if (!next || next === cur) break
        cur = next
        const ti = target.index
        const digit = target.digit
        const bit = 1 << digit
        const tr = Math.floor(ti / 9)
        const tc = ti % 9
        hasVal[ti] = 1
        rowUsed[tr] |= bit
        colUsed[tc] |= bit
        if (classic) boxUsed[Math.floor(tr / 3) * 3 + Math.floor(tc / 3)] |= bit
        else {
          const label = fillsIn[ti] || ''
          if (label !== '') groupUsed.set(label, (groupUsed.get(label) || 0) | bit)
        }
        candArr[ti] = null
        candMask[ti] = 0
        const peers = peerLists[ti]
        for (let k = 0; k < peers.length; k += 1) {
          const pi = peers[k]
          if ((candMask[pi] & bit) === 0) continue
          candMask[pi] &= ~bit
          const list = candArr[pi]
          if (!Array.isArray(list)) continue
          const rest = list.filter((d) => d !== digit)
          candArr[pi] = rest.length > 0 ? rest : null
        }
        if (target.kind === 'hidden') filled.push({ cell: target.cell, digit, kind: target.kind, unit: target.unit })
        else filled.push({ cell: target.cell, digit })
      }
      if (!filled.length) return { editor, filled, skipped }
      return { editor: cur, filled, skipped }
    }

    function autoSingleMessage(filled, skipped) {
      const list = Array.isArray(filled) ? filled : []
      const head = list.slice(0, 4).map((f) => f.cell + '=' + String(f.digit)).join('、')
      const more = list.length > 4 ? ' 等共 ' + String(list.length) + ' 格' : ''
      const hidden = list.filter((f) => f && f.kind === 'hidden').length
      const hiddenNote = hidden > 0 ? '（含 ' + String(hidden) + ' 个区块唯一位置：同一宫/行/列只剩 1 格可填）' : ''
      const skip = Array.isArray(skipped) && skipped.length ? '；跳过 ' + String(skipped.length) + ' 个与已填数字冲突的旧候选' : ''
      return head + more + hiddenNote + skip
    }

    /** Concise auto1 consequence for a merged timeline label: `自动1 44 格·含 4 个区块唯一位置`. */
    function autoSingleSummary(filled) {
      const list = Array.isArray(filled) ? filled : []
      if (!list.length) return ''
      const hidden = list.filter((f) => f && f.kind === 'hidden').length
      return '自动1 ' + String(list.length) + ' 格' + (hidden > 0 ? '·含 ' + String(hidden) + ' 个区块唯一位置' : '')
    }
    /** Merge an auto1 consequence into the preceding operation task's timeline label.
     * `填 r4c1=2` + 44 auto fills → `填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）`; merging
     * again replaces the existing suffix instead of stacking it. */
    function autoSingleMergedLabel(label, filled) {
      const base = String(label || '修改')
      const summary = autoSingleSummary(filled)
      if (!summary) return base
      const stripped = base.replace(/（自动1 \d+ 格(?:·含 \d+ 个区块唯一位置)?）$/, '')
      return stripped + '（' + summary + '）'
    }

    /* ===== src/45-history.js — unified history: compact states, effective stack, recorded undo, blocks ===== */
    /** ---- Unified history (all tools share ONE timeline + ONE 撤销 button) -------------
     * Pure compact editor snapshots. Each history entry says what operation produced the
     * state (`填 r1c2=6`, `候选 +4 r2c1`, `颜色 r1c2 绿`, `链 强 …`, `清除 ALS 标注`, …).
     * Semantics (2026-12-22 evening): clicking a timeline block restores it and ERASES
     * later entries (destructive undo); the 撤销 button appends a recorded `撤销：…` entry
     * (kind undo), so failed/contradictory trials stay part of the solving record.
     * Entries keep the whole solving journey (safety cap 500); drafts persist the full
     * timeline for the same card/session; snapshots carry labels + current pointer only. */
    const HISTORY_MAX = 500
    function historyStateOf(editor) {
      const e = editor || {}
      const candidates = {}
      for (const cell of Object.keys(e.candidates || {})) {
        const list = e.candidates[cell]
        if (Array.isArray(list) && list.length > 0) candidates[cell] = list.slice()
      }
      return {
        values: Object.assign({}, e.values || {}),
        fresh: Object.assign({}, e.fresh || {}),
        candidates,
        fills: Array.isArray(e.fills) ? e.fills.slice() : new Array(81).fill(''),
        borders: Array.isArray(e.borders) ? e.borders.slice() : [],
        givens: Object.assign({}, e.givens || {}),
        variant: e.variant || '',
        links: cloneLinks(Array.isArray(e.links) ? e.links : []),
        candColors: cloneCandColors(e.candColors || {}),
        twoNets: cloneTwoNets(e.twoNets || {}),
        als: cloneAls(Array.isArray(e.als) ? e.als : []),
        assumptions: normalizeAssumptions(Array.isArray(e.assumptions) ? e.assumptions : []),
      }
    }
    function historyCloneState(state) {
      return historyStateOf(state || {})
    }
    function historySummary(history) {
      const h = history && Array.isArray(history.entries) ? history : null
      if (!h || !h.entries.length) return null
      const current = Math.max(0, Math.min(h.entries.length - 1, Number(h.current) || 0))
      // Note: later entries can be kept as a dimmed "future" branch in the editor
      // timeline (clicking an older node no longer deletes them). A snapshot describes
      // the CURRENT board, so its history record only carries the active path up to
      // `current` (future labels stay in the editor/draft timeline).
      return { nodes: h.entries.slice(0, current + 1).map((entry) => String(entry.label || '修改')), current }
      // (Note: a 重启 node is just an entry label like any edit, so snapshots/export records
      // keep `… → 重启` in the timeline labels.)
    }
    /** Replay the timeline up to the current pointer: ordinary operations push their state, recorded 撤销 nodes pop. Entries after `current` are dimmed future steps and do not affect undo. */
    function historyEffectiveStack(history) {
      const entries = history && Array.isArray(history.entries) ? history.entries : (Array.isArray(history) ? history : [])
      let end = entries.length - 1
      if (history && !Array.isArray(history)) {
        const current = Number(history.current)
        if (Number.isInteger(current) && current >= 0) end = Math.min(end, current)
      }
      const stack = []
      for (let i = 0; i <= end; i += 1) {
        const entry = entries[i]
        if (!entry) continue
        if (entry.kind === 'undo') stack.pop()
        else stack.push(entry)
      }
      return stack
    }
    function historyFutureCount(history) {
      const entries = history && Array.isArray(history.entries) ? history.entries : []
      const current = Math.max(0, Math.min(entries.length - 1, Number(history && history.current) || 0))
      return Math.max(0, entries.length - 1 - current)
    }
    function historyCanUndo(history) {
      return historyEffectiveStack(history).length > 1
    }
    /** The state a recorded 撤销 would move to (previous effective operation), plus its label. */
    function historyUndoTarget(history) {
      const stack = historyEffectiveStack(history)
      if (stack.length <= 1) return null
      const top = stack[stack.length - 1]
      const prev = stack[stack.length - 2]
      return { state: historyCloneState(prev.state), undoneLabel: String(top.label || '上一步') }
    }
    const HISTORY_RECENT_BLOCKS = 3
    /**
     * Group consecutive identical operations for display. Consecutive recorded 撤销
     * entries always merge into one `撤销 ×N` block; consecutive edits with the same
     * label merge as `label ×N`. Blocks carry their last entry index as the jump target.
     */
    function historyBlocks(history) {
      const entries = history && Array.isArray(history.entries) ? history.entries : []
      const blocks = []
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i] || {}
        // 重启 (restart, 2026-12-27 late): a single-click 重做 appends one `重启` node at the
        // end of the timeline (kind restart; never merged with neighbours / edits; pushes
        // the effective undo stack like an edit, so 撤销 records `撤销：重启` and restores
        // the pre-restart board).
        const kind = entry.kind === 'undo' ? 'undo' : entry.kind === 'start' ? 'start' : entry.kind === 'restart' ? 'restart' : 'edit'
        const label = String(entry.label || '修改')
        const key = kind === 'undo' ? 'undo' : kind === 'start' ? 'start:' + String(i) : kind === 'restart' ? 'restart:' + String(i) : 'edit:' + label
        const last = blocks[blocks.length - 1]
        if (last && kind !== 'start' && last.key === key) {
          last.indices.push(i)
          last.entries.push(entry)
          last.count += 1
          last.targetIndex = i
          last.label = kind === 'undo' ? '撤销 ×' + String(last.count) : label + ' ×' + String(last.count)
          continue
        }
        blocks.push({ key, kind, indices: [i], entries: [entry], count: 1, firstIndex: i, targetIndex: i, label, baseLabel: label })
      }
      blocks.forEach((block) => {
        block.detail = block.entries.map((entry) => String(entry.label || '修改')).join('；')
        block.title = block.count > 1 ? '合并 ' + String(block.count) + ' 步：' + block.detail : block.label
      })
      return blocks
    }

    /* ===== src/50-links.js — link relations (single/grouped strong/weak) + addEditorLink + endpoint helpers ===== */
    /**
     * Relation between two candidate endpoints:
     * - single↔single same cell, different digits: bivalue cell (exactly 2 candidates) → strong; any two candidates → weak.
     * - single↔single different cells, same digit: conjugate pair in a shared unit → strong; peers → weak.
     * - grouped (at least one side is a group of 2+ same-digit candidates): same digit required;
     *   weak = every candidate of one end sees every candidate of the other; strong = the two
     *   ends are disjoint and together cover ALL candidates of the digit in some shared unit
     *   (grouped strong link for Grouped X-Chain / 超X链). Strong implies weak.
     * Returns { strong, weak, kind, ... } or { error } when they cannot be linked at all.
     */
    function linkRelation(model, editor, from, to) {
      const f0 = normalizeLinkEndpoint(from)
      const t0 = normalizeLinkEndpoint(to)
      if (!f0 || !t0) return { error: '链端点无效' }
      const fGroup = isGroupLinkEndpoint(f0)
      const tGroup = isGroupLinkEndpoint(t0)
      if (!fGroup && !tGroup) {
        const f = { cell: f0.cell, digit: f0.digit }
        const t = { cell: t0.cell, digit: t0.digit }
        if (editor.values[f.cell] !== undefined) return { error: f.cell + ' 已填数字，不能作为链端点' }
        if ((editor.candidates[f.cell] || []).indexOf(f.digit) < 0) return { error: f.cell + ' 没有候选 ' + String(f.digit) }
        if (editor.values[t.cell] !== undefined) return { error: t.cell + ' 已填数字，不能作为链端点' }
        if ((editor.candidates[t.cell] || []).indexOf(t.digit) < 0) return { error: t.cell + ' 没有候选 ' + String(t.digit) }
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
      // ---- grouped endpoint path (Grouped X-Chain / 超X链) --------------------------------
      const fCells = linkEndpointCells(f0)
      const tCells = linkEndpointCells(t0)
      const digit = Number(f0.digit)
      if (digit !== Number(t0.digit)) return { error: '分组链两端必须连接相同数字的候选（组内候选同数字）' }
      for (const cell of [...fCells, ...tCells]) {
        if (editor.values[cell] !== undefined) return { error: cell + ' 已填数字，不能作为链端点' }
        if ((editor.candidates[cell] || []).indexOf(digit) < 0) return { error: cell + ' 没有候选 ' + String(digit) }
      }
      if (fCells.some((cell) => tCells.includes(cell))) return { error: '分组链两端不能共用候选/格（两端必须互不重叠）' }
      const ruleClassic = model.variant === 'classic'
      const peerPair = (a, b) => {
        if (a === b) return false
        const ia = cellIndexOf(a)
        const ib = cellIndexOf(b)
        const ra = Math.floor(ia / 9)
        const ca = ia % 9
        const rb = Math.floor(ib / 9)
        const cb = ib % 9
        if (ra === rb || ca === cb) return true
        if (ruleClassic) return Math.floor(ra / 3) === Math.floor(rb / 3) && Math.floor(ca / 3) === Math.floor(cb / 3)
        const fa = editor.fills[ia] || ''
        const fb = editor.fills[ib] || ''
        return fa !== '' && fa === fb
      }
      const weak = fCells.every((a) => tCells.every((b) => peerPair(a, b)))
      const union = [...fCells, ...tCells]
      const units = []
      for (let r = 0; r < 9; r += 1) units.push(Array.from({ length: 9 }, (_, c) => cellKey(r, c)))
      for (let c = 0; c < 9; c += 1) units.push(Array.from({ length: 9 }, (_, r) => cellKey(r, c)))
      if (ruleClassic) {
        for (let br = 0; br < 3; br += 1) for (let bc = 0; bc < 3; bc += 1) {
          const box = []
          for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) box.push(cellKey(br * 3 + r, bc * 3 + c))
          units.push(box)
        }
      } else {
        const groups = {}
        for (let i = 0; i < 81; i += 1) {
          const label = editor.fills[i] || ''
          if (!label) continue
          if (!groups[label]) groups[label] = []
          groups[label].push(cellKey(Math.floor(i / 9), i % 9))
        }
        Object.keys(groups).sort().forEach((label) => units.push(groups[label]))
      }
      let strong = false
      let unitPositions = 0
      for (const unit of units) {
        const list = unit.filter((cell) => editor.values[cell] === undefined && (editor.candidates[cell] || []).indexOf(digit) >= 0)
        if (list.length < 2) continue
        if (list.length === union.length && union.every((cell) => list.indexOf(cell) >= 0)) { strong = true; unitPositions = list.length; break }
      }
      if (!weak && !strong) {
        return {
          error: ruleClassic
            ? '这两端不能连链：分组弱链要求组内每个候选都与另一端每个候选同行/列/宫（互见）；分组强链要求两端候选合起来恰好覆盖某行/列/宫里数字 ' + String(digit) + ' 的全部候选'
            : '这两端不能连链：分组弱链要求组内每个候选都与另一端每个候选同行/列/同色区（互见）；分组强链要求两端候选合起来恰好覆盖某行/列/同色区里数字 ' + String(digit) + ' 的全部候选',
        }
      }
      return { strong, weak, kind: strong ? 'strong' : 'weak', group: true, digit, positions: strong ? unitPositions : 0, groupCount: (fGroup ? fCells.length : 0) + (tGroup ? tCells.length : 0) }
    }

    /** Add a link pure transition. requestedKind: 'auto' (default) | 'strong' | 'weak'. Returns {editor, link, kind} or {error}. */
    function addEditorLink(editor, model, from, to, requestedKind) {
      const fromEnd = normalizeLinkEndpoint(from)
      const toEnd = normalizeLinkEndpoint(to)
      if (!fromEnd || !toEnd) return { error: '链端点无效' }
      const relation = linkRelation(model, editor, fromEnd, toEnd)
      if (relation.error) return relation
      const want = requestedKind === 'strong' || requestedKind === 'weak' ? requestedKind : 'auto'
      if (want === 'strong' && !relation.strong) {
        if (relation.group) {
          return { error: '按当前候选不是强链：分组强链要求两端候选合起来恰好覆盖某个' + (model.variant === 'classic' ? '行/列/宫' : '行/列/同色区') + '里数字 ' + String(relation.digit) + ' 的全部候选；可改画弱链' }
        }
        return {
          error: relation.sameCell
            ? '按当前候选不是强链：同一格需恰好 2 个候选（同格 2 候选），这格有 ' + String(relation.candidateCount) + ' 个候选；可改画弱链'
            : '按当前候选不是强链：该数字在共享行/列/宫中有 ' + String(relation.positions) + ' 个候选位置（需恰好 2 个）；可改画弱链',
        }
      }
      const kind = want === 'auto' ? relation.kind : want
      const key = linkPairKey(fromEnd, toEnd)
      const links = cloneLinks(editor.links)
      if (links.some((link) => linkPairKey(link.from, link.to) === key)) {
        return { error: relation.group ? '这两个端点之间已经有链了（可先点清除）' : '这两个候选之间已经有链了（可先点清除）' }
      }
      links.push({ from: fromEnd, to: toEnd, kind })
      return { editor: Object.assign({}, editor, { links }), link: links[links.length - 1], kind }
    }

    /** A link endpoint is alive while every candidate it contains still exists on an empty cell (grouped endpoints: all members; any missing member drops the whole link). */
    function linkEndpointAlive(editor, end) {
      const cells = linkEndpointCells(end)
      const digit = Number(end && end.digit)
      if (!cells.length || !Number.isInteger(digit) || digit < 1 || digit > 9) return false
      if (isGroupLinkEndpoint(end) && cells.length < 2) return false
      return cells.every((cell) => editor.values[cell] === undefined && Array.isArray(editor.candidates[cell]) && editor.candidates[cell].indexOf(digit) >= 0)
    }

    /** Drop links / candidate colours whose candidate no longer exists (after fills, candidate edits, clears). */
    function pruneEditorAnnotations(editor) {
      let changed = false
      const links = (editor.links || []).filter((link) => {
        const keep = linkEndpointAlive(editor, link.from) && linkEndpointAlive(editor, link.to)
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
      // 假设 record: keep the event trail (not the active trial's pre-trial base snapshot,
      // which is undo books only) so fill + undo/rollback both count as an edit.
      const assumptions = normalizeAssumptions(editor.assumptions).map((trial) => ({
        id: trial.id, status: trial.status, start: trial.start,
        ...(trial.outcome ? { outcome: trial.outcome } : {}),
        steps: trial.steps,
      }))
      return JSON.stringify({ links, colors, nets, als, assumptions })
    }

    /* ===== src/60-editor-model.js — state fingerprint · parseSpec · editor state/actions · editorToModel · snapshot ===== */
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
      // 假设/试数 trial record layer: annotation only (never changes stateId).
      const assumptions = normalizeAssumptions(raw.assumptions)
      // Persistent multi-selection state (card/snapshot): cells the user marked with 多选
      // (+ whether 多选 mode is on). Annotation-like UI state: never in stateId.
      let selection = []
      if (raw.selection !== undefined && raw.selection !== null) {
        if (!Array.isArray(raw.selection)) fail('selection: expected an array of cells (rNcM)')
        raw.selection.forEach((cell) => {
          if (typeof cell !== 'string' || !cellFromKey(cell.trim())) fail('selection: invalid cell ' + JSON.stringify(cell))
        })
        selection = normalizeSelectedCells(raw.selection.map((cell) => cell.trim()))
      }
      let multi = false
      let multiGiven = false
      if (raw.multi !== undefined && raw.multi !== null) {
        if (typeof raw.multi !== 'boolean') fail('multi: expected a boolean')
        multi = raw.multi === true
        multiGiven = true
      }
      if (!multiGiven && selection.length > 1) multi = true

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
        fillLabels, colorOptions, edgeKeys, links, candColors, als, assumptions,
        ...(twoNets !== undefined ? { twoNets } : {}),
        selection, multi,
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
      return { values, fresh, candidates, fills, borders: model.edgeKeys.slice(), givens, variant: model.variant || '', links: cloneLinks(model.links), candColors: cloneCandColors(model.candColors), twoNets: cloneTwoNets(model.twoNets), als: cloneAls(model.als), assumptions: normalizeAssumptions(model.assumptions) }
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

    /**
     * Paint-select union (Phase 0 touch/stylus): keep the current selection order and
     * append cells the pointer passes over that are not selected yet. No rectangle, no
     * toggling off on revisit — matches sudoku.coach long-press / multi drag painting.
     */
    function paintSelectionAdd(current, targets) {
      const out = []
      const seen = new Set()
      const push = (cell) => {
        if (typeof cell !== 'string' || cellIndexOf(cell) < 0 || seen.has(cell)) return
        seen.add(cell)
        out.push(cell)
      }
      ;(Array.isArray(current) ? current : []).forEach(push)
      ;(Array.isArray(targets) ? targets : []).forEach(push)
      return out
    }

    /**
     * Palm-contact heuristic for touch pointers: a contact ellipse far larger than a
     * finger tip (CSS px) is treated as a palm/cheek and ignored. Browsers that do not
     * report geometry (width/height 0) never match.
     *
     * 2026-12-27 late (user: 「点已经填的/预设的数字还是高亮切换不了…有时候能切换，有时候
     * 不能切换。就我手机手指头粗啊」): the Phase 0 baseline of 56 CSS px (≈15 mm) was about
     * the size of a fat THUMB contact patch (15–25 mm → 56–95 px), so thick-finger taps were
     * silently dropped as "palm" (no selection, no 高亮 switch, no feedback) — which is
     * exactly the intermittent "sometimes it switches, sometimes it doesn't" report.
     * Real palm/cheek contacts are 40–80 mm (150–300 px); a generous 140 px (≈37 mm) keeps
     * palm rejection for tablets/resting hands without ever eating a finger tap. When a
     * pen is active/recent or another touch is down, fingers are still ignored by
     * gesturePointerDecision (pen wins / multi-touch cancels the pending gesture).
     */
    const PALM_CONTACT_MIN_PX = 140
    function isPalmTouch(pointerType, width, height) {
      if (pointerType !== 'touch') return false
      return Number(width) > PALM_CONTACT_MIN_PX || Number(height) > PALM_CONTACT_MIN_PX
    }

    /**
     * Pure gesture decision for a cell pointerdown (2026-12-27 late, simplified — user:
     * 「手啊、鼠标啊总会抖一下…稍微有一点偏移就认为是多选，但其实又没有多选，又没有
     * 切换高亮」「选格子去候选数也很难选中，要按好久」→ 不再有 long-press 计时器 /
     * one-shot 画画，点选优先，参考 sudoku.coach 的直觉):
     *  - 多选 ON (any pointer) → 'multi-paint': drag (past the tap slop) adds cells to the
     *    current selection; a tap without drag still goes through the native click toggle;
     *  - pen with 多选 OFF → 'pen-paint': select on press, drag paints a one-shot selection;
     *  - touch with 多选 OFF → 'tap': quick tap with ≤28px drift = select + filled-cell 高亮
     *    switch; drag past the slop = manual page scroll (board touch-action:none);
     *  - mouse with 多选 OFF → 'tap': the browser's native click handles select / 高亮 /
     *    Ctrl·Cmd·Shift; no pointer capture, no slop dead zone, no long-press paint.
     * Touch is ignored while a pen is active/recent, when another touch is already down
     * (multi-touch cancels the pending gesture) or for palm-sized contacts.
     */
    function gesturePointerDecision(input) {
      const info = input || {}
      const pointerType = info.pointerType === 'pen' || info.pointerType === 'touch' ? info.pointerType : 'mouse'
      if (info.palm) return 'ignore'
      if (pointerType === 'touch') {
        if (info.penActive || info.penRecent) return 'ignore'
        if (Number(info.activeTouchCount) > 0) return 'ignore'
      }
      if (info.multiMode) return 'multi-paint'
      if (pointerType === 'pen') return 'pen-paint'
      return 'tap'
    }

    /**
     * Tap slop (2026-12-27 late, generous on purpose — user: 「手啊、鼠标啊总会抖一下」
     * 「按的时候稍微有一点偏移就会认为是多选…又没有多选，又没有切换高亮」「选格子去候选数
     * 也很难选中」):
     *  - mouse: NOT used for clicks at all (native click handles select/高亮 — zero dead
     *    zone; a hand that jitters 8px still selects/switches). Kept only as the multi-mode
     *    drag-paint threshold.
     *  - touch 40px (2026-12-27 late, second pass — user: 「手指头粗」「有时候能切换，有时候
     *    不能切换」): a thick finger rolling 20–40 px while pressing/aiming at a filled cell
     *    is still a TAP on the pointerdown cell, even when the roll crosses into a
     *    neighbouring cell (the old 28px any-direction rule turned 30–40px rolls into a
     *    dead gesture: no tap AND (single move event) no scroll). Only a clear vertical
     *    drag becomes manual page scroll (gestureTouchDragIntent), and non-scroll drags
     *    beyond 72px are abandoned instead of selecting.
     *  - pen 18px: stylus tap drift; beyond that = one-shot paint drag.
     * 多选 is never started by a long-press/hold: only the 多选 button, pen drag, or
     * Ctrl/Cmd·Shift rectangle. Holding still and releasing = a tap.
     */
    const TAP_SLOP_TOUCH = 40
    const TAP_SLOP_PEN = 18
    const TAP_SLOP_MOUSE = 24
    const TAP_MAX_DRIFT_TOUCH = 72
    const TAP_SCROLL_DOMINANCE = 1.2
    function gestureTapSlop(pointerType) {
      if (pointerType === 'touch') return TAP_SLOP_TOUCH
      if (pointerType === 'pen') return TAP_SLOP_PEN
      return TAP_SLOP_MOUSE
    }

    /**
     * Touch drag intent for a finger that went down on a cell (多选 OFF). Pure helper so
     * the tap/scroll boundary is unit-testable:
     *  - 'scroll'  : clear vertical drag — |dy| > 40 px and |dy| ≥ 1.2·|dx| → manual page
     *                scroll (the page tracks the finger 1:1 from pointerdown, catch-up in
     *                the handler);
     *  - 'abandon' : long sideways/diagonal drag (> 72 px) — never a tap, no scroll;
     *  - 'pending' : anything else — still a candidate tap (a thick finger may roll 20–40 px
     *                across a cell border; release still taps the pointerdown cell so the
     *                高亮 switch/toggle lands on the filled cell the user aimed at).
     */
    function gestureTouchDragIntent(dx, dy) {
      const ax = Math.abs(Number(dx) || 0)
      const ay = Math.abs(Number(dy) || 0)
      if (ay > TAP_SLOP_TOUCH && ay >= ax * TAP_SCROLL_DOMINANCE) return 'scroll'
      if (Math.hypot(ax, ay) > TAP_MAX_DRIFT_TOUCH) return 'abandon'
      return 'pending'
    }

    /**
     * A release is a TAP when the gesture never scrolled (touch drag past the slop), never
     * painted another cell (pen drag / multi drag), and never moved past the slop.
     * A hold without drag is just a slow tap → select + filled-cell 高亮 switch.
     */
    function gestureReleaseIsTap(input) {
      const info = input || {}
      return !info.scrollMode && !info.moved && !info.dragged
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

    /** 全标候选 (fill-all-candidates): compute every empty cell's full legal candidate set
     * from the placed values — classic excludes row/column/3×3-box values; chaos excludes
     * row/column and same-colour region-group values — and REPLACE all candidate marks
     * with it (filled/given cells get none). Existing candidate marks are overwritten
     * ("全填"); stale candidate colours/links are pruned; 双色 nets are derived and 双值
     * auto-follow re-syncs whites on the resulting candidates. Pure; returns changed=false
     * (same editor reference) when every empty cell already has exactly its full legal
     * candidate set. */
    function autoCandidatesEditor(editor) {
      if (!editor || typeof editor !== 'object') return { editor, changed: false, emptyCells: 0, candidateCells: 0, candidateDigits: 0, deadCells: 0 }
      const classic = editor.variant === 'classic'
      const values = editor.values || {}
      const fills = Array.isArray(editor.fills) ? editor.fills : []
      const nextCandidates = {}
      let emptyCells = 0
      let candidateCells = 0
      let candidateDigits = 0
      let deadCells = 0
      for (let i = 0; i < 81; i += 1) {
        const cell = cellKey(Math.floor(i / 9), i % 9)
        if (values[cell] !== undefined) continue
        emptyCells += 1
        const used = new Set()
        const r = Math.floor(i / 9)
        const c = i % 9
        for (let j = 0; j < 9; j += 1) {
          const rv = values[cellKey(r, j)]
          if (rv !== undefined) used.add(rv)
          const cv = values[cellKey(j, c)]
          if (cv !== undefined) used.add(cv)
        }
        if (classic) {
          const br = Math.floor(r / 3) * 3
          const bc = Math.floor(c / 3) * 3
          for (let rr = br; rr < br + 3; rr += 1) for (let cc = bc; cc < bc + 3; cc += 1) {
            const bv = values[cellKey(rr, cc)]
            if (bv !== undefined) used.add(bv)
          }
        } else {
          const label = fills[i] || ''
          if (label !== '') {
            for (let j = 0; j < 81; j += 1) {
              if (j === i || fills[j] !== label) continue
              const pv = values[cellKey(Math.floor(j / 9), j % 9)]
              if (pv !== undefined) used.add(pv)
            }
          }
        }
        const list = []
        for (let d = 1; d <= 9; d += 1) if (!used.has(d)) list.push(d)
        if (list.length) { nextCandidates[cell] = list; candidateCells += 1; candidateDigits += list.length }
        else deadCells += 1
      }
      const oldCandidates = editor.candidates && typeof editor.candidates === 'object' ? editor.candidates : {}
      const keys = new Set([...Object.keys(oldCandidates), ...Object.keys(nextCandidates)])
      let same = true
      for (const key of keys) {
        const a = (Array.isArray(oldCandidates[key]) ? oldCandidates[key] : []).slice().sort((x, y) => x - y)
        const b = nextCandidates[key] || []
        if (a.length !== b.length || a.some((value, index) => value !== b[index])) { same = false; break }
      }
      if (same) return { editor, changed: false, emptyCells, candidateCells, candidateDigits, deadCells }
      const next = Object.assign({}, editor, { candidates: nextCandidates })
      return { editor: pruneEditorAnnotations(next), changed: true, emptyCells, candidateCells, candidateDigits, deadCells }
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
        if (action.removeOnly) {
          // 只删候选: only remove an existing candidate on a non-filled cell; never add,
          // never convert/clear a fill. Absent candidate (or filled cell) = no-op (same ref).
          if (cell in next.values) return editor
          const current = (next.candidates[cell] || []).slice()
          const at = current.indexOf(digit)
          if (at < 0) return editor
          current.splice(at, 1)
          if (current.length === 0) delete next.candidates[cell]
          else next.candidates[cell] = current
          return next
        }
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
        // Candidate-mode 清空 normally also removes a 填数 digit in that cell. In
        // 只删候选 mode (candidatesOnly) it clears candidate marks only and keeps values.
        let changed = false
        if (cell in next.candidates) { delete next.candidates[cell]; changed = true }
        if (!action.candidatesOnly) {
          if (cell in next.values) { delete next.values[cell]; changed = true }
          if (cell in next.fresh) { delete next.fresh[cell]; changed = true }
        }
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

    /** Cells whose last state-changing trial step was an explicit clear (so an empty
     * candidate set is expected, not a no-candidates contradiction). */
    function assumptionClearedCells(trial) {
      const out = new Set()
      if (!trial) return out
      try {
        const replay = assumptionReplay(trial)
        const last = new Map()
        for (const step of replay.steps) last.set(step.cell, step.op)
        last.forEach((op, cell) => { if (op === 'clear') out.add(cell) })
      } catch { /* best effort */ }
      return out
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
        assumptions: normalizeAssumptions(editor.assumptions),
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
        assumptions: normalizeAssumptions(initial.assumptions),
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
      out.assumptions = candidate.assumptions !== undefined ? normalizeAssumptions(candidate.assumptions) : normalizeAssumptions(initial.assumptions)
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

    /** Normalize selected cells: valid rNcM only, deduped, sorted row-major. */
    function normalizeSelectedCells(cells) {
      return Array.from(new Set((Array.isArray(cells) ? cells : []).filter((c) => typeof c === 'string' && cellIndexOf(c) >= 0)))
        .sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
    }

    /**
     * Multi-selected cells carried by a tag: only a real multi-selection (2+ cells)
     * is appended to 记录/分析/提示 tags as `[r2c1,r2c8]`; single/no selection keeps the
     * plain `@id#stateId:purpose` tag. Cells are deduped and sorted row-major.
     */
    function selectionCellsForTag(cells) {
      const list = normalizeSelectedCells(cells)
      return list.length > 1 ? list : []
    }

    /** Persistent multi-select state: 2+ selected cells, or any selection while 多选 is on
     * (multi mode on with 1/0 cells persists the mode; a plain single-cell click without
     * 多选 is transient and not written to snapshots/live). */
    function persistentSelectionState(cells, multiMode) {
      const list = normalizeSelectedCells(cells)
      const multi = Boolean(multiMode)
      return { selection: (multi || list.length > 1) ? list : [], multi }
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
    function makeSnapshot(baseModel, editor, displayModel, purpose, history, ui) {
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
      const assumptions = normalizeAssumptions(editor.assumptions)
      if (assumptions.length > 0) snapshot.assumptions = assumptions
      const baseAnnot = annotationsSignature({ links: baseModel.links, candColors: baseModel.candColors, twoNets: baseModel.twoNets, als: baseModel.als, assumptions: baseModel.assumptions })
      if (snapshot.edited === false && annotationsSignature(editor) !== baseAnnot) snapshot.edited = true
      // Unified history record (labels + current pointer only; snapshots stay in memory):
      // lets :analyze/:hint see what was tried and undone (fills/undos do not cancel out).
      const historyMeta = historySummary(history)
      if (historyMeta && historyMeta.nodes.length > 1) snapshot.history = historyMeta
      // Persistent multi-selection state: optional annotation-like fields, never in stateId.
      // `multi` records 多选 mode explicitly (even false when 2+ marked cells were kept after
      // turning the mode off); selection is saved for 2+ cells or while 多选 is on.
      const uiState = persistentSelectionState(ui && ui.selection, ui && ui.multi)
      if (uiState.multi || uiState.selection.length > 0) {
        snapshot.multi = uiState.multi
        if (uiState.selection.length) snapshot.selection = uiState.selection
      }
      return snapshot
    }

    /* ===== src/70-render-board.js — board SVG renderer: layered element cache, candidate/links/ALS/overlay geometry ===== */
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

    /**
     * Classic contradiction cells (derived, view-only): empty cells with NO legal digit
     * left after excluding the digits already placed in their row / column / 3×3 box.
     * These are the "没有候选数" dead cells (e.g. r8c8 / r9c3 on c011a802); they render
     * red automatically. `kind` distinguishes a truly empty cell (`no-candidates`,
     * marked list empty) from a cell whose stale marked candidates are all illegal
     * (`stale-candidates`). Fresh/unmarked legal cells are never flagged; chaos boards
     * are skipped (their regions/clues are not a fixed 9×9 house system).
     */
    function contradictionCellsForModel(model) {
      if (!model || model.variant !== 'classic' || !model.values || typeof model.values.forEach !== 'function') return []
      const rowUsed = Array.from({ length: 9 }, () => new Set())
      const colUsed = Array.from({ length: 9 }, () => new Set())
      const boxUsed = Array.from({ length: 9 }, () => new Set())
      model.values.forEach((entry, cell) => {
        const pos = /^r([1-9])c([1-9])$/.exec(String(cell || ''))
        if (!pos) return
        const digit = entry && typeof entry === 'object' ? Number(entry.digit) : Number(entry)
        if (!Number.isInteger(digit) || digit < 1 || digit > 9) return
        const r = Number(pos[1]) - 1
        const c = Number(pos[2]) - 1
        rowUsed[r].add(digit)
        colUsed[c].add(digit)
        boxUsed[Math.floor(r / 3) * 3 + Math.floor(c / 3)].add(digit)
      })
      const candidates = model.candidates && typeof model.candidates.get === 'function' ? model.candidates : null
      const out = []
      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          const cell = 'r' + String(r + 1) + 'c' + String(c + 1)
          if (model.values.has(cell)) continue
          const bx = Math.floor(r / 3) * 3 + Math.floor(c / 3)
          let hasLegal = false
          for (let d = 1; d <= 9; d += 1) {
            if (!rowUsed[r].has(d) && !colUsed[c].has(d) && !boxUsed[bx].has(d)) { hasLegal = true; break }
          }
          if (hasLegal) continue
          const marked = candidates && candidates.has(cell) ? (candidates.get(cell) || []).length : 0
          out.push({ cell, kind: marked > 0 ? 'stale-candidates' : 'no-candidates', marked: marked })
        }
      }
      return out
    }

    /** Shared empty array for stable "nothing selected / no links" render inputs (never mutated). */
    const EMPTY_SVG_LIST = []

    /** Cell position in a cell's 3×3 candidate mini-grid (candidate glyph centre). */
    function boardCandPoint(x0, y0, framed, cell, digit) {
      const m = /^r([1-9])c([1-9])$/.exec(cell)
      if (!m) return null
      const r = Number(m[1]) - 1
      const c = Number(m[2]) - 1
      const tight = framed.has(cell)
      const inset = tight ? 9 : 0
      const box = CELL - 2 * inset
      const d = Number(digit)
      return { x: x0 + c * CELL + inset + (((d - 1) % 3) + 0.5) * (box / 3), y: y0 + r * CELL + inset + (Math.floor((d - 1) / 3) + 0.5) * (box / 3) }
    }

    function alsRoundRect(x, y, w, h, r) {
      return 'M' + (x + r) + ' ' + y + 'h' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + (-r) + ' ' + r + 'h' + (-(w - 2 * r)) + 'a' + r + ' ' + r + ' 0 0 1 ' + (-r) + ' ' + (-r) + 'v' + (-(h - 2 * r)) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + (-r) + 'Z'
    }

    /** Resolved per-candidate visuals shared by the box / mask / glyph builders. */
    function boardCandidateVisual(baseInfo, entry, digit, hlMatch, theme, dark) {
      const key = entry.key
      const candColorMap = baseInfo.candColorMap
      const twoOwnerMap = baseInfo.twoOwnerMap
      const colorName = candColorMap ? candColorAt(candColorMap, key, digit) : ''
      const whiteColor = colorName === 'white'
      const twoNetId = twoOwnerMap ? (twoOwnerMap[key + ':' + digit] || '') : ''
      // 双色 network presets carry their own fills/inks: A = deep fill + white ink,
      // B = light fill + dark ink (both themes; same hex on light/dark board). This is
      // independent of the nine soft palette colours used by candidate colouring (K).
      const twoInfo = twoNetId ? twoColorInfo(colorName) : null
      // Candidate colouring = a small box with a BACKGROUND colour behind the digit:
      // white for 双值格 (bi-local), the palette colour for blue..lime, and blue/red for
      // 强关系双色. Unknown names fall back to the legacy coloured-ink rendering.
      const boxHex = colorName ? (whiteColor ? '#ffffff' : (twoInfo ? twoInfo.fill : (SOFT[colorName] || null))) : null
      const boxed = Boolean(boxHex)
      const colored = colorName && !whiteColor && !boxed && CAND_COLOR_INKS[colorName] ? CAND_COLOR_INKS[colorName] : null
      const hlStroke = dark ? '#93c5fd' : '#0b4fbd'
      const boxFill = boxed ? (whiteColor ? (dark ? '#e9eef5' : '#ffffff') : twoInfo ? twoInfo.fill : fillForTheme(boxHex, dark)) : null
      const boxStroke = boxed ? (hlMatch ? hlStroke : whiteColor ? (dark ? 'rgba(15,21,29,.46)' : 'rgba(22,34,54,.56)') : twoInfo ? (dark ? 'rgba(255,255,255,.30)' : 'rgba(22,34,54,.28)') : (dark ? 'rgba(255,255,255,.22)' : 'rgba(22,34,54,.35)')) : null
      // Glyph stays readable on the box: dark ink on light boxes, light ink on dark
      // theme boxes; a highlighted boxed candidate keeps that ink and gets an accent
      // border on the box (white box + highlight: dark accent glyph as before).
      const fill = boxed
        ? (whiteColor ? (hlMatch ? (dark ? '#0b4fbd' : theme.accent) : '#16202c') : twoInfo ? twoInfo.ink : (dark ? '#f8fafc' : '#16202c'))
        : hlMatch ? theme.accent : colored ? colored[dark ? 1 : 0] : entry.ink.candidate
      return { colorName, whiteColor, twoNetId, boxed, colored, boxFill, boxStroke, fill }
    }

    function boardCandidateCenter(entry, digit, x0, y0) {
      const sr = Math.floor((digit - 1) / 3)
      const sc = (digit - 1) % 3
      return { cx: x0 + entry.pos.c * CELL + entry.inset + (sc + 0.5) * entry.slotW, cy: y0 + entry.pos.r * CELL + entry.inset + (sr + 0.5) * entry.slotW }
    }

    /** Candidate background-colour boxes (候选色 / 双值白框 / 双色网) for all candidates. */
    function buildBoardCandidateBoxes(entries, hi, baseInfo, theme, dark) {
      const out = []
      const x0 = baseInfo.x0
      const y0 = baseInfo.y0
      for (let e = 0; e < entries.length; e += 1) {
        const entry = entries[e]
        const key = entry.key
        const hlXYCell = hi.hlXYCells.has(key)
        const hlMask = hi.hlDigit && entry.digits.indexOf(hi.hlDigit) >= 0 ? (1 << hi.hlDigit) : 0
        for (let k = 0; k < entry.digits.length; k += 1) {
          const digit = entry.digits[k]
          const hlMatch = hlXYCell || (hlMask & (1 << digit)) !== 0
          const v = boardCandidateVisual(baseInfo, entry, digit, hlMatch, theme, dark)
          if (!v.boxed) continue
          const { cx, cy } = boardCandidateCenter(entry, digit, x0, y0)
          // Small rounded background-colour box behind this candidate digit.
          const boxSize = Math.max(12, Math.min(entry.slotW - 3.2, 22))
          const rectProps = {
            key: 'candbox:' + key + ':' + digit, 'data-sb-cand-box': key + ':' + digit, 'data-sb-cand-box-color': v.colorName,
            x: cx - boxSize / 2, y: cy - boxSize / 2, width: boxSize, height: boxSize,
            rx: Math.min(5, boxSize * 0.27), fill: v.boxFill, stroke: v.boxStroke, strokeWidth: hlMatch ? 1.8 : (v.whiteColor ? 1.3 : 1.1),
          }
          if (v.whiteColor) rectProps['data-sb-bilocal-box'] = key + ':' + digit
          if (v.twoNetId) { rectProps['data-sb-two-net'] = v.twoNetId; rectProps['data-sb-two-color'] = v.colorName }
          out.push(h('rect', rectProps))
        }
      }
      return out
    }

    /** Fake background masks for one candidate cell (above chains, below digits). */
    function buildBoardCandidateMaskCell(entry, baseInfo, hlMask, hlXYCell, selected, theme, dark) {
      const out = []
      const key = entry.key
      const x0 = baseInfo.x0
      const y0 = baseInfo.y0
      // 续九 (2026-12-27 晚, correcting 续八): cells containing the highlighted digit as a
      // candidate get the pale highlight background again (user: 「有相同高亮的话，还是那个格子，
      // 包括候选数是包含对应高亮数字的那个格子也要…背景蓝色/浅灰色现在没了」), so an unselected
      // highlighted candidate cell's unboxed fake plates add the SAME highlightFill shade as the
      // cell behind them (plate + shade == cell tint → no extra square).
      // 续二十 (2026-12-28 20:22 user): selection is a BLUE BORDER ONLY (no pale-blue wash).
      // 续二十一 (2026-12-28 21:34–21:36 user: 「selected 背景不淡蓝色，但是不要影响“高亮”本身
      // 淡蓝色」「盖住 selected 会把本来淡蓝色的变成白色背景」): selection must NOT repaint the
      // cell white — a selected cell keeps whatever background it already had. So a selected
      // highlighted / 双值 candidate cell keeps its pale highlight tint on both the cell and the
      // unboxed candidate plates (`cellTinted` no longer skips selected cells); the blue border
      // is drawn on top. Selected plain cells stay plain.
      const cellTinted = hlXYCell || hlMask !== 0
      const cellFill = baseInfo.cellFills[entry.pos.r * 9 + entry.pos.c]
      for (let k = 0; k < entry.digits.length; k += 1) {
        const digit = entry.digits[k]
        const hlMatch = hlXYCell || (hlMask & (1 << digit)) !== 0
        const v = boardCandidateVisual(baseInfo, entry, digit, hlMatch, theme, dark)
        const { cx, cy } = boardCandidateCenter(entry, digit, x0, y0)
        if (v.boxed) {
          // Fake background plate over the chain layer, matching the real box fill (inset
          // so the box border stays visible): chains never run through the candidate box.
          const boxSize = Math.max(12, Math.min(entry.slotW - 3.2, 22))
          const maskInset = 1
          const maskSize = boxSize - 2 * maskInset
          out.push(h('path', {
            key: 'candmask:' + key + ':' + digit, 'data-sb-cand-mask': key + ':' + digit, 'data-sb-cand-mask-kind': 'box',
            d: alsRoundRect(cx - maskSize / 2, cy - maskSize / 2, maskSize, maskSize, Math.min(4, maskSize * 0.25)),
            fill: v.boxFill, stroke: 'none', style: { pointerEvents: 'none' },
          }))
        } else {
          // Unboxed candidate: a small FAKE background square (not a candidate colour, not
          // saved) filled with the cell's own background (+ highlight tint when tinted).
          // It sits above chain lines and below the glyph, so chains are cut around every
          // candidate number instead of touching/covering it.
          const fakeSize = Math.max(13, Math.min(entry.slotW - 4, 16))
          const fakeD = alsRoundRect(cx - fakeSize / 2, cy - fakeSize / 2, fakeSize, fakeSize, 4)
          out.push(h('path', {
            key: 'candmask:' + key + ':' + digit, 'data-sb-cand-mask': key + ':' + digit, 'data-sb-cand-mask-kind': 'cell',
            d: fakeD, fill: cellFill, stroke: 'none', style: { pointerEvents: 'none' },
          }))
          if (cellTinted) {
            out.push(h('path', {
              key: 'candmaskshade:' + key + ':' + digit, 'data-sb-cand-mask-shade': key + ':' + digit,
              d: fakeD, fill: theme.highlightFill, stroke: 'none', style: { pointerEvents: 'none' },
            }))
          }
        }
      }
      return out
    }

    /** Candidate glyph texts for one candidate cell. */
    function buildBoardCandidateGlyphCell(entry, baseInfo, hlMask, hlXYCell, theme, dark) {
      const out = []
      const key = entry.key
      const x0 = baseInfo.x0
      const y0 = baseInfo.y0
      const tight = entry.tight
      for (let k = 0; k < entry.digits.length; k += 1) {
        const digit = entry.digits[k]
        const hlMatch = hlXYCell || (hlMask & (1 << digit)) !== 0
        const v = boardCandidateVisual(baseInfo, entry, digit, hlMatch, theme, dark)
        const { cx, cy } = boardCandidateCenter(entry, digit, x0, y0)
        const textProps = { key: 'cand:' + key + ':' + digit, 'data-sb-candidate': key + ':' + digit, x: cx, y: cy, textAnchor: 'middle', dominantBaseline: 'central', fontSize: tight ? 13.5 : 16, fontWeight: hlMatch || v.boxed || v.colored ? 800 : 700, fill: v.fill }
        if (v.colorName) textProps['data-sb-cand-color'] = v.colorName
        if (v.twoNetId) { textProps['data-sb-two-net'] = v.twoNetId; textProps['data-sb-two-color'] = v.colorName }
        if (v.boxed && v.whiteColor) textProps['data-sb-bilocal'] = key + ':' + digit
        out.push(h('text', textProps, String(digit)))
      }
      return out
    }

    /** Candidate hit targets for one candidate cell (候选色 / 链 / 双色 modes only). */
    function buildBoardCandidateHitCell(entry, onHit, x0, y0) {
      const out = []
      const key = entry.key
      // Full 1/3-cell quadrant per candidate: maximal touch target without overlap (one slot each).
      const hit = Math.max(8, entry.slotW)
      for (let k = 0; k < entry.digits.length; k += 1) {
        const digit = entry.digits[k]
        const { cx, cy } = boardCandidateCenter(entry, digit, x0, y0)
        out.push(h('rect', {
          key: 'candhit:' + key + ':' + digit, 'data-sb-candidate-hit': key + ':' + digit, 'data-sb-candidate-hit-cell': key, 'data-sb-candidate-hit-digit': String(digit),
          x: cx - hit / 2, y: cy - hit / 2, width: hit, height: hit, rx: 5,
          fill: 'transparent', stroke: 'none', pointerEvents: 'all', style: { cursor: 'pointer' },
          onClick: (event) => { if (event && typeof event.stopPropagation === 'function') event.stopPropagation(); onHit(key, digit, event) },
        }))
      }
      return out
    }

    /**
     * Merged selection outline (Phase 0): the outer boundary of the union of selected
     * cells, drawn as one SVG path (inset 1.5px like the old per-cell rings). Contiguous
     * selections get a single merged contour; disjoint selections get one contour each.
     */
    function selectionOutlinePath(selectedList, x0, y0) {
      const idxSet = new Set()
      ;(Array.isArray(selectedList) ? selectedList : []).forEach((cell) => { const i = cellIndexOf(cell); if (i >= 0) idxSet.add(i) })
      if (!idxSet.size) return ''
      const inset = 1.5
      const has = (r, c) => r >= 0 && r < 9 && c >= 0 && c < 9 && idxSet.has(r * 9 + c)
      const segs = []
      for (let r = 0; r < 9; r += 1) {
        let run = -1
        for (let c = 0; c <= 9; c += 1) {
          const edge = c < 9 && has(r, c) && !has(r - 1, c)
          if (edge && run < 0) run = c
          if (!edge && run >= 0) { segs.push('M' + (x0 + run * CELL + inset) + ' ' + (y0 + r * CELL + inset) + 'H' + (x0 + c * CELL - inset)); run = -1 }
        }
        run = -1
        for (let c = 0; c <= 9; c += 1) {
          const edge = c < 9 && has(r, c) && !has(r + 1, c)
          if (edge && run < 0) run = c
          if (!edge && run >= 0) { segs.push('M' + (x0 + run * CELL + inset) + ' ' + (y0 + (r + 1) * CELL - inset) + 'H' + (x0 + c * CELL - inset)); run = -1 }
        }
      }
      for (let c = 0; c < 9; c += 1) {
        let run = -1
        for (let r = 0; r <= 9; r += 1) {
          const edge = r < 9 && has(r, c) && !has(r, c - 1)
          if (edge && run < 0) run = r
          if (!edge && run >= 0) { segs.push('M' + (x0 + c * CELL + inset) + ' ' + (y0 + run * CELL + inset) + 'V' + (y0 + r * CELL - inset)); run = -1 }
        }
        run = -1
        for (let r = 0; r <= 9; r += 1) {
          const edge = r < 9 && has(r, c) && !has(r, c + 1)
          if (edge && run < 0) run = r
          if (!edge && run >= 0) { segs.push('M' + (x0 + (c + 1) * CELL - inset) + ' ' + (y0 + run * CELL + inset) + 'V' + (y0 + r * CELL - inset)); run = -1 }
        }
      }
      return segs.join('')
    }

    function renderBoardSvg(model, options) {
      const opts = options || {}
      const theme = opts.theme || (opts.dark ? DARK_THEME : LIGHT_THEME)
      const dark = Boolean(theme.dark)
      const interactive = typeof opts.onSelectCell === 'function'
      const fit = Boolean(opts.fit)
      const cellXY = (key) => { const m = /^r([1-9])c([1-9])$/.exec(key); return m ? { r: Number(m[1]) - 1, c: Number(m[2]) - 1 } : null }
      // Per-BoardCard element cache (optional; pure callers/tests pass no cache and get a
      // fresh tree, as before). Sections whose inputs are unchanged return the SAME
      // element objects, so React's beginWork bailout (memoizedProps === pendingProps)
      // skips them: selection / highlight / tool switches stop rebuilding the static
      // board and candidate layers, without changing the DOM structure at all (P1.3).
      const cache = opts.cache && typeof opts.cache === 'object' ? opts.cache : null
      const cacheGet = (key, deps, build) => {
        if (!cache) return build()
        let slot = cache[key]
        if (slot && slot.deps && slot.deps.length === deps.length) {
          let same = true
          for (let i = 0; i < deps.length; i += 1) if (!Object.is(slot.deps[i], deps[i])) { same = false; break }
          if (same) return slot.value
        }
        const value = build()
        if (!slot) { slot = {}; cache[key] = slot }
        slot.deps = deps
        slot.value = value
        return value
      }
      const assumeInfo = cacheGet('assume', [opts.assumeView, dark], () => {
        // 假设/试数 visuals: assumed/derived trial fills + contradiction rings. View data
        // comes from BoardCard (`assumptionViewFor(editor)`), never from the card fence.
        const assumeView = opts.assumeView && typeof opts.assumeView === 'object' ? opts.assumeView : null
        const assumeCells = assumeView && assumeView.cells && typeof assumeView.cells === 'object' ? assumeView.cells : {}
        const assumeContra = assumeView && assumeView.contradiction ? assumeView.contradiction : null
        const assumeInk = dark
          ? { value: '#c4b5fd', badgeBg: '#7c3aed', badgeInk: '#ffffff', tint: 'rgba(167,139,250,.15)', tintDerive: 'rgba(167,139,250,.08)', ring: 'rgba(196,181,253,.65)', danger: '#f87171', dangerBg: 'rgba(248,113,113,.18)' }
          : { value: '#6d28d9', badgeBg: '#7c3aed', badgeInk: '#ffffff', tint: 'rgba(124,58,237,.11)', tintDerive: 'rgba(124,58,237,.06)', ring: 'rgba(124,58,237,.55)', danger: '#dc2626', dangerBg: 'rgba(220,38,38,.10)' }
        return { assumeView, assumeCells, assumeContra, assumeInk }
      })
      const { assumeView, assumeCells, assumeContra, assumeInk } = assumeInfo
      const baseInfo = cacheGet('baseInfo', [model, theme, opts.candColors, opts.twoNets], () => {
        const geo = geometry(model.clues !== null)
        const { x0, y0 } = geo
        const cellFills = new Array(81)
        const cellInks = new Array(81)
        for (let i = 0; i < 81; i += 1) {
          cellFills[i] = model.fills[i] === null ? theme.blank : fillForTheme(model.fills[i], dark)
          cellInks[i] = inkForFill(cellFills[i], theme)
          // Candidates on a filled cell use the PRIMARY ink (not the muted candidate grey):
          // soft-fill backgrounds drop the muted ink to 3.46:1 (light red/purple) / 3.28:1
          // (dark yellow/lime); primary ink stays >=6.98:1 light / >=4.86:1 dark. CON-02 / F9.
          if (model.fills[i] !== null) cellInks[i] = Object.assign({}, cellInks[i], { candidate: cellInks[i].digit })
        }
        // candidates: 3×3 digit table per cell; framed cells use a tighter box
        const framed = new Set()
        model.frames.forEach((f) => { for (let r = f.minR; r <= f.maxR; r += 1) for (let c = f.minC; c <= f.maxC; c += 1) framed.add(cellKey(r, c)) })
        const alsList = Array.isArray(model.als) ? model.als : []
        const contradictionList = contradictionCellsForModel(model)
        // Candidate colours = manual candColors + derived 双色 network overlay. Networks are
        // recomputed from the CURRENT candidates (reactive), override manual colours inside
        // the network, and keep everything outside untouched.
        const baseCandColors = opts.candColors !== undefined ? opts.candColors : (model.candColors && typeof model.candColors === 'object' ? model.candColors : null)
        const twoNetsInput = opts.twoNets !== undefined ? opts.twoNets : (model.twoNets !== undefined ? model.twoNets : null)
        const twoResolved = twoNetsInput && typeof twoNetsInput === 'object' ? resolveTwoColorLayers(model, twoNetsInput, baseCandColors || {}) : null
        const candColorMap = twoResolved ? twoResolved.colors : baseCandColors
        const twoOwnerMap = twoResolved && Object.keys(twoResolved.owner).length > 0 ? twoResolved.owner : null
        // Candidate cells in model.candidates (Map) order: one entry per empty cell with
        // its candidate digits / position metrics, shared by the box/mask/glyph/hit layers.
        const entries = []
        model.candidates.forEach((digits, key) => {
          if (model.values.has(key)) return
          const pos = cellXY(key)
          if (!pos) return
          const tight = framed.has(key)
          const inset = tight ? 9 : 0
          const box = CELL - 2 * inset
          entries.push({ key, pos, digits, ink: cellInks[pos.r * 9 + pos.c], fill: cellFills[pos.r * 9 + pos.c], tight, inset, box, slotW: box / 3 })
        })
        const label = model.alt || model.title || '数独盘面 / Sudoku board'
        return { geo, x0, y0, cellFills, cellInks, framed, alsList, contradictionList, candColorMap, twoOwnerMap, entries, label, borderStroke: strongForTheme(model.borderColor, dark) }
      })
      const { geo, x0, y0, cellFills, cellInks, framed, alsList, contradictionList, candColorMap, twoOwnerMap, entries, label, borderStroke } = baseInfo
      const selectedList = Array.isArray(opts.selectedCells) ? opts.selectedCells : (opts.selectedCell ? [opts.selectedCell] : [])
      const selectedSet = new Set(selectedList)
      const hlInfo = cacheGet('hl', [model, opts.highlightDigit], () => {
        const hlRaw = Number(opts.highlightDigit)
        const hlDigit = Number.isInteger(hlRaw) && hlRaw >= 1 && hlRaw <= 9 ? hlRaw : 0
        const hlXY = opts.highlightDigit === 'xy'
        const hlXYCells = new Set()
        const hlXYCellsOrder = []
        const hlValueCells = []
        const hlTintList = []
        // Highlight digit: tint EVERY cell that contains it — placed values (pale fill + accent
        // ring) AND candidate cells whose candidates include the digit (pale fill + accent
        // candidate glyph / accent box border).
        // 2026-12-27 晚（续九, correcting 续八）user: 「不对不对，就是有相同高亮的话，还是那个
        // 格子，包括候选数是包含对应高亮数字的那个格子也要。背景蓝色…现在没了」「是那种浅灰色，
        // 不要你这个」→ 续八 had dropped the candidate-cell pale background to chase "两种状态";
        // the real extra state was the darker candidate plate inside a SELECTED highlighted 双值格
        // (see buildBoardCandidateMaskCell's `selected` guard). Candidate cells keep the pale
        // background again. 续二十一 (21:34–21:36): the highlight tint is painted for selected
        // cells too — selection only adds the blue border and never turns a highlighted cell
        // white (the pale blue is the highlight's own background, independent of selection).
        // (Paths, not <rect>, so the 81-fill / frame / outline rect accounting stays intact.)
        if (hlDigit) {
          for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
            const cell = cellKey(r, c)
            const valueEntry = model.values.get(cell)
            const asValue = Boolean(valueEntry && Number(valueEntry.digit) === hlDigit)
            const asCand = !valueEntry && model.candidates.has(cell) && model.candidates.get(cell).indexOf(hlDigit) >= 0
            if (!asValue && !asCand) continue
            if (asValue) hlValueCells.push(cell)
            hlTintList.push({ cell, r, c, asValue })
          }
        }
        // XY highlight: tint every unfilled cell whose current candidate count is exactly 2
        // (bivalue / XY cells); its two candidate glyphs also use the accent colour.
        if (hlXY) {
          model.candidates.forEach((digits, key) => {
            if (model.values.has(key) || !Array.isArray(digits) || digits.length !== 2) return
            if (!cellXY(key)) return
            hlXYCells.add(key)
            hlXYCellsOrder.push(key)
          })
        }
        return { hlDigit, hlXY, hlXYCells, hlXYCellsOrder, hlValueCells, hlTintList }
      })
      const { hlDigit, hlXY, hlXYCells, hlXYCellsOrder, hlValueCells, hlTintList } = hlInfo

      const assumeTints = cacheGet('assumeTints', [model, assumeInfo], () => {
        const out = []
        if (assumeView && assumeView.active) {
          Object.keys(assumeCells).forEach((cell) => {
            const pos = cellXY(cell)
            if (!pos) return
            const role = assumeCells[cell] === 'assume' ? 'assume' : 'derive'
            out.push(h('path', {
              key: 'assume-tint:' + cell, 'data-sb-assume-tint': role, 'data-sb-assume-cell': cell,
              d: 'M' + (x0 + pos.c * CELL) + ' ' + (y0 + pos.r * CELL) + 'h' + CELL + 'v' + CELL + 'h' + (-CELL) + 'Z',
              fill: role === 'assume' ? assumeInk.tint : assumeInk.tintDerive, stroke: 'none',
            }))
          })
        }
        return out
      })
      // 2026-12-27 晚（续六）→ 续二十一 (2026-12-28 21:34–21:36 user): the same-digit / XY
      // highlight tint is painted for EVERY highlighted cell, selected or not — selection only
      // adds the blue border on top and never repaints the cell white ("selected 会把本来淡蓝色
      // 的变成白色背景" was the bug). Selected plain cells have no tint node, so they stay plain.
      const highlightTints = cacheGet('highlightTints', [model, hlInfo, theme, selectedList], () => {
        const out = []
        for (let i = 0; i < hlTintList.length; i += 1) {
          const item = hlTintList[i]
          out.push(h('path', {
            key: 'hl:' + item.cell, 'data-sb-highlight': item.asValue ? 'value' : 'candidate', 'data-sb-highlight-cell': item.cell, 'data-sb-highlight-digit': String(hlDigit),
            d: 'M' + (x0 + item.c * CELL) + ' ' + (y0 + item.r * CELL) + 'h' + CELL + 'v' + CELL + 'h' + (-CELL) + 'Z',
            fill: theme.highlightFill, stroke: 'none',
          }))
        }
        for (let i = 0; i < hlXYCellsOrder.length; i += 1) {
          const key = hlXYCellsOrder[i]
          const pos = cellXY(key)
          if (!pos) continue
          out.push(h('path', {
            key: 'hlxy:' + key, 'data-sb-highlight': 'xy', 'data-sb-highlight-cell': key, 'data-sb-highlight-xy': 'true',
            d: 'M' + (x0 + pos.c * CELL) + ' ' + (y0 + pos.r * CELL) + 'h' + CELL + 'v' + CELL + 'h' + (-CELL) + 'Z',
            fill: theme.highlightFill, stroke: 'none',
          }))
        }
        return out
      })
      const cells = cacheGet('cells', [model, theme, interactive, opts.onSelectCell, opts.onCellPointerDown], () => {
        const out = []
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
          out.push(h('rect', props))
        }
      }
        return out
      })
      const baseLayer = cacheGet('baseLayer', [model, theme, dark], () => {
        const out = []
      // fine grid
      for (let i = 0; i <= 9; i += 1) {
        out.push(h('line', { key: 'gv:' + i, x1: x0 + i * CELL, y1: y0, x2: x0 + i * CELL, y2: y0 + GRID, stroke: theme.grid, strokeWidth: 1 }))
        out.push(h('line', { key: 'gh:' + i, x1: x0, y1: y0 + i * CELL, x2: x0 + GRID, y2: y0 + i * CELL, stroke: theme.grid, strokeWidth: 1 }))
      }

      // classic Sudoku: fixed 3×3 box dividers (rendered, not editable region borders)
      if (model.variant === 'classic') {
        const boxStroke = theme.box || theme.outline
        for (const i of [3, 6]) {
          out.push(h('line', { key: 'box:v:' + i, 'data-sb-box': 'v' + i, x1: x0 + i * CELL, y1: y0, x2: x0 + i * CELL, y2: y0 + GRID, stroke: boxStroke, strokeWidth: 2.2 }))
          out.push(h('line', { key: 'box:h:' + i, 'data-sb-box': 'h' + i, x1: x0, y1: y0 + i * CELL, x2: x0 + GRID, y2: y0 + i * CELL, stroke: boxStroke, strokeWidth: 2.2 }))
        }
      }

      // borders: side-by-side cells share a vertical edge, stacked cells a horizontal one
      const borderStroke = strongForTheme(model.borderColor, dark)
      model.borders.forEach((e, key) => {
        const vertical = e.r1 === e.r2
        const a = vertical ? x0 + Math.max(e.c1, e.c2) * CELL : x0 + e.c1 * CELL
        const b = vertical ? y0 + e.r1 * CELL : y0 + Math.max(e.r1, e.r2) * CELL
        out.push(h('line', { key: 'border:' + key, 'data-sb-border': key, x1: a, y1: b, x2: vertical ? a : x0 + (e.c1 + 1) * CELL, y2: vertical ? y0 + (e.r1 + 1) * CELL : b, stroke: borderStroke, strokeWidth: 4.6, strokeLinecap: 'round' }))
      })

      // frames around cell groups
      model.frames.forEach((f, index) => {
        out.push(h('rect', { key: 'frame:' + index, x: x0 + f.minC * CELL + f.inset, y: y0 + f.minR * CELL + f.inset, width: (f.maxC - f.minC + 1) * CELL - 2 * f.inset, height: (f.maxR - f.minR + 1) * CELL - 2 * f.inset, rx: 10, fill: 'none', stroke: strongForTheme(f.color, dark), strokeWidth: 3.2 }))
      })
        return out
      })
      const alsBg = cacheGet('alsBg', [model, theme, opts.alsLayers, opts.alsDraft, dark], () => {
        const out = []
        // Visibility layers (ALS 标记开关): undefined -> all visible, so pure renderBoardSvg callers/tests keep the full notation.
        const alsLayers = normalizeAlsLayers(opts.alsLayers)
        const alsGroupOn = (gid) => alsLayers[gid] !== false
      alsList.forEach((notation, ai) => {
        if (!notation || !notation.groups) return
        for (const gid of ALS_GROUP_IDS) {
          const group = notation.groups[gid]
          if (!group || !alsGroupOn(gid)) continue
          const color = alsRoleColor(gid, dark)
          for (const cell of group.cells) {
            if (!cellFromKey(cell) || model.values.has(cell)) continue
            const pos = cellXY(cell)
            if (!pos) continue
            const gx = x0 + pos.c * CELL
            const gy = y0 + pos.r * CELL
            out.push(h('path', {
              key: 'als:cell:' + ai + ':' + cell, 'data-sb-als-group': gid, 'data-sb-als-cell': cell, 'data-sb-als-notation': String(ai),
              d: alsRoundRect(gx + 2.4, gy + 2.4, CELL - 4.8, CELL - 4.8, 8),
              fill: color, fillOpacity: dark ? 0.17 : 0.11, stroke: color, strokeWidth: 2.4, strokeLinejoin: 'round',
            }))
            out.push(h('text', {
              key: 'als:letter:' + ai + ':' + cell, 'data-sb-als-group-label': gid, 'data-sb-als-cell': cell, 'data-sb-als-notation': String(ai),
              x: gx + CELL / 2, y: gy + CELL / 2 + 1, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 32, fontWeight: 900,
              fill: color, opacity: dark ? 0.30 : 0.22, style: { pointerEvents: 'none', userSelect: 'none' },
            }, gid))
          }
        }
      })
      // ALS builder preview: cells assigned to A/B/C while building (dashed frame + faint
      // colour when that group is not yet an ALS; no data stored in the editor until 生成).
      const alsDraft = opts.alsDraft && typeof opts.alsDraft === 'object' ? opts.alsDraft : null
      if (alsDraft) {
        const draftGroups = alsDraft.groups && typeof alsDraft.groups === 'object' ? alsDraft.groups : {}
        for (const gid of ALS_GROUP_IDS) {
          const g = draftGroups[gid]
          if (!g || !Array.isArray(g.cells)) continue
          const color = alsRoleColor(gid, dark)
          const valid = g.valid !== false
          for (const cell of g.cells) {
            if (!cellFromKey(cell) || model.values.has(cell)) continue
            const pos = cellXY(cell)
            if (!pos) continue
            const gx = x0 + pos.c * CELL
            const gy = y0 + pos.r * CELL
            out.push(h('path', {
              key: 'alsdraft:cell:' + gid + ':' + cell, 'data-sb-als-draft-group': gid, 'data-sb-als-draft-cell': cell, 'data-sb-als-draft-valid': valid ? 'true' : 'false',
              d: alsRoundRect(gx + 2.4, gy + 2.4, CELL - 4.8, CELL - 4.8, 8),
              fill: color, fillOpacity: valid ? (dark ? 0.17 : 0.11) : (dark ? 0.08 : 0.05), stroke: color, strokeWidth: 2.4, strokeLinejoin: 'round', strokeDasharray: valid ? undefined : '5 3',
            }))
            out.push(h('text', {
              key: 'alsdraft:letter:' + gid + ':' + cell, 'data-sb-als-draft-label': gid, 'data-sb-als-draft-cell': cell,
              x: gx + CELL / 2, y: gy + CELL / 2 + 1, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 32, fontWeight: 900,
              fill: color, opacity: valid ? (dark ? 0.30 : 0.22) : (dark ? 0.16 : 0.12), style: { pointerEvents: 'none', userSelect: 'none' },
            }, gid))
          }
        }
      }
        return out
      })
      const candBoxes = cacheGet('candBoxes', [baseInfo, hlInfo, theme, dark], () => buildBoardCandidateBoxes(entries, hlInfo, baseInfo, theme, dark))
      const linkParts = cacheGet('links', [model, theme, opts.links, opts.linkSource, opts.linkGroupDraft, baseInfo, dark], () => {
        const groupOverlay = []
        const sourceRing = []
      // Candidate links: strong = solid blue thick; weak = dashed orange. Endpoints can be
      // same-digit peers/conjugates in different cells, or two different digits in one cell.
      // Lines + endpoint dots go into `linkLayer` AFTER the candidate background boxes and
      // BEFORE placed digits / candidate glyphs + hit targets: chains stay visible on
      // candidate-colour / 双值 white boxes but never cover the numbers themselves; the
      // hollow source ring is drawn later around the chosen candidate.
      const linkList = Array.isArray(opts.links) ? opts.links : []
      const linkLayer = []
      const candPoint = (cell, digit) => {
        const pos = cellXY(cell)
        if (!pos) return null
        const tight = framed.has(cell)
        const inset = tight ? 9 : 0
        const box = CELL - 2 * inset
        return { x: x0 + pos.c * CELL + inset + (((digit - 1) % 3) + 0.5) * (box / 3), y: y0 + pos.r * CELL + inset + (Math.floor((digit - 1) / 3) + 0.5) * (box / 3) }
      }
      // Grouped chain nodes (Grouped X-Chain / 超X链): an endpoint may be a group of 2+
      // same-digit candidates. Each group is drawn as a teal rounded region around its
      // candidate plates + teal rings on every member + a `组N` badge; link lines attach
      // to the group's centroid. A pending grouped source gets an accent frame; a draft
      // group (still being built) is dashed and never persisted.
      const linkGroupColor = dark ? '#5eead4' : '#0f766e'
      const linkGroupFill = dark ? 'rgba(94,234,212,0.14)' : 'rgba(15,118,110,0.09)'
      const linkGroupNodes = new Map()
      const linkGroupAdd = (id, cells, digit, role) => {
        const entry = linkGroupNodes.get(id) || { id, digit, cells: cells.slice().sort((a, b) => cellIndexOf(a) - cellIndexOf(b)), roles: new Set() }
        entry.roles.add(role)
        linkGroupNodes.set(id, entry)
        return entry
      }
      const linkGroupAlive = (cells, digit) => cells.length > 0 && cells.every((cell) => cellFromKey(cell) && !model.values.has(cell) && (model.candidates.get(cell) || []).includes(digit))
      // Draft preview (may contain a single candidate before commit).
      const rawGroupDraft = opts.linkGroupDraft
      if (rawGroupDraft && typeof rawGroupDraft === 'object' && Array.isArray(rawGroupDraft.cells)) {
        const draftDigit = Number(rawGroupDraft.digit)
        if (Number.isInteger(draftDigit) && draftDigit >= 1 && draftDigit <= 9) {
          const cells = rawGroupDraft.cells.filter((cell) => cellFromKey(cell) && !model.values.has(cell) && (model.candidates.get(cell) || []).includes(draftDigit)).sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
          if (cells.length) linkGroupAdd(cells.join('+') + ':' + draftDigit, cells, draftDigit, 'draft')
        }
      }
      // Pending grouped source (linkFrom is a group endpoint).
      const rawLinkSource = opts.linkSource
      if (isGroupLinkEndpoint(rawLinkSource)) {
        const g = normalizeLinkEndpoint(rawLinkSource)
        if (g && linkGroupAlive(g.cells, g.digit)) linkGroupAdd(linkEndpointId(g), g.cells, g.digit, 'source')
      }
      // Every group used as a link endpoint.
      linkList.forEach((link) => {
        if (!link || !link.from || !link.to) return
        for (const end of [link.from, link.to]) {
          const g = normalizeLinkEndpoint(end)
          if (g && isGroupLinkEndpoint(g) && linkGroupAlive(g.cells, g.digit)) linkGroupAdd(linkEndpointId(g), g.cells, g.digit, 'link')
        }
      })
      const linkGroupVisuals = []
      linkGroupNodes.forEach((entry) => {
        const pts = entry.cells.map((cell) => candPoint(cell, entry.digit)).filter(Boolean)
        if (!pts.length) return
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
        let sx = 0, sy = 0
        for (const pt of pts) { if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x; if (pt.y < minY) minY = pt.y; if (pt.y > maxY) maxY = pt.y; sx += pt.x; sy += pt.y }
        const pad = 9
        const bx = Math.max(x0 + 1.5, minX - pad)
        const by = Math.max(y0 + 1.5, minY - pad)
        const bw = Math.min(x0 + GRID - 1.5, maxX + pad) - bx
        const bh = Math.min(y0 + GRID - 1.5, maxY + pad) - by
        const role = entry.roles.has('source') ? 'source' : (entry.roles.has('draft') ? 'draft' : 'link')
        const center = { x: sx / pts.length, y: sy / pts.length }
        entry.center = center
        linkGroupVisuals.push({
          id: entry.id, digit: entry.digit, cells: entry.cells.slice(), roles: entry.roles, role,
          members: entry.cells.map((cell) => cell + ':' + entry.digit), memberPts: pts,
          x: bx, y: by, w: Math.max(8, bw), h: Math.max(8, bh), center,
        })
      })
      // Routed links: unrelated candidate plates are obstacles. A link first tries its base
      // shape (straight chord, or the outward auto-arc for same-cell / short links); when an
      // unrelated candidate sits on/too close to that path, the link is re-drawn as a
      // quadratic ARC bowing around the candidate(s) — choosing the side with more room and
      // the shallowest clean bow that fits inside the board. If no clean arc fits, the base
      // line/arc is kept and the fake candidate plates still cut it around the digits.
      const linkObstacles = []
      if (linkList.length > 0) {
        model.candidates.forEach((digits, cell) => {
          if (model.values.has(cell)) return
          const pos = cellXY(cell)
          if (!pos) return
          const tight = framed.has(cell)
          const inset = tight ? 9 : 0
          const box = CELL - 2 * inset
          const slotW = box / 3
          digits.forEach((digit) => {
            const pt = candPoint(cell, digit)
            if (!pt) return
            const colorName = candColorMap ? candColorAt(candColorMap, cell, digit) : ''
            const half = colorName
              ? Math.max(12, Math.min(slotW - 3.2, 22)) / 2
              : Math.max(13, Math.min(slotW - 4, 16)) / 2
            linkObstacles.push({ id: cell + ':' + String(digit), x: pt.x, y: pt.y, r: half + 3.2, half })
          })
        })
      }
      const LINK_ROUTE_MARGIN = 3
      const LINK_ROUTE_MAX_D = 130
      const linkBoard = { l: x0 + LINK_ROUTE_MARGIN, r: x0 + GRID - LINK_ROUTE_MARGIN, t: y0 + LINK_ROUTE_MARGIN, b: y0 + GRID - LINK_ROUTE_MARGIN }
      const linkDistSeg = (px, py, ax, ay, bx, by) => {
        const dx = bx - ax
        const dy = by - ay
        const l2 = dx * dx + dy * dy
        let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0
        if (t < 0) t = 0
        else if (t > 1) t = 1
        return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
      }
      const linkArcPoints = (a, b, ctrlX, ctrlY) => {
        const approx = Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(ctrlX - (a.x + b.x) / 2, ctrlY - (a.y + b.y) / 2)
        const n = Math.max(24, Math.min(96, Math.ceil(approx / 6)))
        const pts = []
        for (let i = 0; i <= n; i += 1) {
          const t = i / n
          const u = 1 - t
          pts.push({ x: u * u * a.x + 2 * u * t * ctrlX + t * t * b.x, y: u * u * a.y + 2 * u * t * ctrlY + t * t * b.y })
        }
        return pts
      }
      const linkArcInside = (pts) => pts.every((p) => p.x >= linkBoard.l && p.x <= linkBoard.r && p.y >= linkBoard.t && p.y <= linkBoard.b)
      // 续十五 (2026-12-28 下午 user: 「竖着的链没有弧度，会穿过数字，有歧义」): clearance tiers.
      // A vertical / collinear link often has NO clean arc at the full plate clearance (+3.2px
      // around the 16–22px candidate box) because candidate plates in the same / adjacent
      // columns are packed tighter than 2*(half+3.2) while the digits themselves are much
      // smaller. Tiers 1–3 shrink the clearance down to just outside the plate / glyph; the
      // line never comes closer than 8.2px (uncoloured) / half (coloured) to a candidate
      // centre, so it still never crosses a digit or its box — it only threads the gap.
      const LINK_TIER_CLEAR = (o, tier) => tier === 0 ? o.r : tier === 1 ? Math.max(o.half + 1.4, o.r * 0.86) : tier === 2 ? Math.max(o.half + 0.45, o.r * 0.78) : Math.max(8.2, o.half)
      const linkArcHits = (pts, obstacles, tier = 0) => {
        let minX = Infinity
        let maxX = -Infinity
        let minY = Infinity
        let maxY = -Infinity
        for (const p of pts) {
          if (p.x < minX) minX = p.x
          if (p.x > maxX) maxX = p.x
          if (p.y < minY) minY = p.y
          if (p.y > maxY) maxY = p.y
        }
        for (const o of obstacles) {
          const rr = tier === 0 ? o.r : LINK_TIER_CLEAR(o, tier)
          if (o.x < minX - rr || o.x > maxX + rr || o.y < minY - rr || o.y > maxY + rr) continue
          for (let i = 1; i < pts.length; i += 1) {
            if (linkDistSeg(o.x, o.y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) < rr) return true
          }
        }
        return false
      }
      // Try the side with more free room first (so arcs stay inside the board near edges).
      const linkSideOrder = (a, b, nx, ny) => {
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        const room = (sign) => {
          const dx = nx * sign
          const dy = ny * sign
          let t = Infinity
          if (dx > 0.0001) t = Math.min(t, (linkBoard.r - mx) / dx)
          if (dx < -0.0001) t = Math.min(t, (linkBoard.l - mx) / dx)
          if (dy > 0.0001) t = Math.min(t, (linkBoard.b - my) / dy)
          if (dy < -0.0001) t = Math.min(t, (linkBoard.t - my) / dy)
          return Number.isFinite(t) ? Math.max(0, t) : 0
        }
        return room(1) >= room(-1) ? [1, -1] : [-1, 1]
      }
      // Find the cleanest bow around the obstacles. Search order / scoring (续十五):
      //  1) perpendicular-bisector arcs (ctrl = mid + normal*side*2D) at each clearance tier —
      //     the original symmetric arc; a small symmetric bow wins whenever one exists;
      //  2) skewed arcs (ctrl += tangent*T) at each tier — lets the bow peak off-centre and
      //     thread a corridor between packed candidates (or swing round the cluster);
      //  3) score = bulge (max distance from the chord) + 5*tier + 2*(T?1:0): 弧高优先——
      //     「够用就好」的最小弯曲（2026-12-28 14:17 user: 「竖向的链太弯曲了，稍微弯曲
      //     一点，优化一些自适应算法吧」）：同一弧高附近才偏好更大安全距离；窄缝能过就
      //     不再绕大弯（如 r1c2:6→r4c2:6 从 34px 大弧降到 tier2 的 18px；r1c1:9→r4c1:9
      //     从 32 → 18）；全档都过不去才退回原路径。
      const linkFindArc = (a, b, nx, ny, obstacles, startD) => {
        const midX = (a.x + b.x) / 2
        const midY = (a.y + b.y) / 2
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const tx = (b.x - a.x) / len
        const ty = (b.y - a.y) / len
        const sideOrder = linkSideOrder(a, b, nx, ny)
        const chordBulge = (pts) => {
          let dev = 0
          for (const p of pts) {
            const dd = Math.abs((p.x - a.x) * nx + (p.y - a.y) * ny)
            if (dd > dev) dev = dd
          }
          return dev
        }
        let best = null
        let bestScore = Infinity
        const consider = (tier, D, side, T, ctrlX, ctrlY) => {
          const pts = linkArcPoints(a, b, ctrlX, ctrlY)
          if (!linkArcInside(pts)) return null
          if (linkArcHits(pts, obstacles, tier)) return null
          return { D, side, T, tier, ctrlX, ctrlY, dev: chordBulge(pts) }
        }
        const accept = (r) => {
          if (!r) return
          const score = r.dev + r.tier * 5 + (r.T ? 2 : 0)
          if (score < bestScore) { bestScore = score; best = r }
        }
        // 1) perpendicular bisector arcs across all tiers
        for (let tier = 0; tier < 4; tier += 1) {
          for (const side of sideOrder) {
            for (let D = startD; D <= LINK_ROUTE_MAX_D; D += 1) {
              const r = consider(tier, D, side, 0, midX + nx * side * 2 * D, midY + ny * side * 2 * D)
              if (r) { accept(r); break }
            }
          }
        }
        // 2) skewed arcs when the symmetric bow is not already small and clean at a good tier
        if (!best || bestScore > 30) {
          const SKEW_T = [24, 48, 72, 96, 120, 144, 168]
          for (let tier = 0; tier < 4; tier += 1) {
            let skewBest = null
            for (const T of SKEW_T) {
              for (const tSign of [-1, 1]) {
                const Tt = T * tSign
                for (const side of sideOrder) {
                  for (let D = startD; D <= LINK_ROUTE_MAX_D; D += 2) {
                    const r = consider(tier, D, side, Tt, midX + nx * side * 2 * D + tx * Tt, midY + ny * side * 2 * D + ty * Tt)
                    if (r && (!skewBest || r.dev < skewBest.dev)) skewBest = r
                  }
                }
                if (skewBest && skewBest.dev <= 10) break
              }
              if (skewBest && skewBest.dev <= 10) break
            }
            accept(skewBest)
            if (best && bestScore <= 30) break
          }
        }
        return best
      }
      // Group frames first (under the chain lines): teal rounded region around the
      // group's candidate plates; pending source/draft get their own cues in the overlay.
      linkGroupVisuals.forEach((gv) => {
        linkLayer.push(h('path', {
          key: 'linkgroup:' + gv.id, 'data-sb-link-group': gv.id, 'data-sb-link-group-candidates': gv.members.join(','),
          'data-sb-link-group-role': gv.role, 'data-sb-link-group-count': String(gv.cells.length),
          'data-sb-link-group-draft': gv.role === 'draft' ? 'true' : undefined,
          d: alsRoundRect(gv.x, gv.y, gv.w, gv.h, 10), fill: linkGroupFill, stroke: linkGroupColor, strokeWidth: 2,
          strokeDasharray: gv.role === 'draft' ? '5 4' : undefined, strokeLinejoin: 'round', pointerEvents: 'none',
        }))
      })
      linkList.forEach((link, linkIndex) => {
        if (!link || !link.from || !link.to) return
        const fromRaw = normalizeLinkEndpoint(link.from)
        const toRaw = normalizeLinkEndpoint(link.to)
        if (!fromRaw || !toRaw) return
        const fromGroup = isGroupLinkEndpoint(fromRaw)
        const toGroup = isGroupLinkEndpoint(toRaw)
        const fromCells = linkEndpointCells(fromRaw)
        const toCells = linkEndpointCells(toRaw)
        const cellA = fromCells[0]
        const cellB = toCells[0]
        const digitA = Number(fromRaw.digit)
        const digitB = Number(toRaw.digit)
        if (!Number.isInteger(digitA) || digitA < 1 || digitA > 9 || !Number.isInteger(digitB) || digitB < 1 || digitB > 9) return
        if ((fromGroup || toGroup) && digitA !== digitB) return
        if (!fromGroup && !toGroup && cellA === cellB && digitA === digitB) return
        const allCells = [...fromCells.map((cell) => ({ cell, digit: digitA })), ...toCells.map((cell) => ({ cell, digit: digitB }))]
        if (!allCells.every(({ cell, digit }) => cellFromKey(cell) && !model.values.has(cell) && model.candidates.has(cell) && model.candidates.get(cell).includes(digit))) return
        const a = fromGroup ? (linkGroupNodes.get(linkEndpointId(fromRaw)) || {}).center : candPoint(cellA, digitA)
        const b = toGroup ? (linkGroupNodes.get(linkEndpointId(toRaw)) || {}).center : candPoint(cellB, digitB)
        if (!a || !b) return
        const strong = link.kind === 'strong'
        const stroke = strong ? theme.accent : theme.linkWeak
        const fromId = linkEndpointId(fromRaw)
        const toId = linkEndpointId(toRaw)
        const linkKey = fromId + '-' + toId
        const excluded = new Set(allCells.map(({ cell, digit }) => cell + ':' + String(digit)))
        const obstacles = linkObstacles.filter((o) => !excluded.has(o.id))
        // Shape (续十六, 2026-12-28 14:17/14:22 user: 「竖向的链太弯曲了，稍微弯曲一点，优化一些
        // 自适应算法吧」+「横着的链怎么又没有弧度了呢？横着和竖着的链都要有一点弧度」):
        // EVERY link is drawn as a gentle arc now — horizontal, vertical and grouped alike.
        //  - same-cell / short cross-cell (<48px): outward arc (bulge 16..24) away from the
        //    cell centre, unchanged;
        //  - other cross-cell / grouped links: default gentle bow = clamp(6..10px, 5.5% of
        //    length), on the roomier side first, switching to the other side if the first
        //    bow touches an unrelated candidate; if neither gentle default is clean, the
        //    adaptive router (skewed arcs + clearance tiers, smallest bulge first) routes
        //    around the obstacle while staying as straight as possible (never crossing a
        //    digit). Straight L is only an extreme last resort when the router fails.
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const sameCell = !fromGroup && !toGroup && cellA === cellB
        const shortLink = sameCell || (!fromGroup && !toGroup && len < 48)
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        let baseNx = -(b.y - a.y) / len
        let baseNy = (b.x - a.x) / len
        let ctrlX = mx
        let ctrlY = my
        let avoid = false
        let isArc = true
        if (shortLink) {
          const posA = cellXY(cellA)
          const posB = cellXY(cellB)
          const refX = sameCell ? x0 + (posA.c + 0.5) * CELL : x0 + (posA.c + posB.c + 1) * CELL / 2
          const refY = sameCell ? y0 + (posA.r + 0.5) * CELL : y0 + (posA.r + posB.r + 1) * CELL / 2
          if ((mx - refX) * baseNx + (my - refY) * baseNy < 0) { baseNx = -baseNx; baseNy = -baseNy }
          const bulge = Math.max(16, Math.min(24, len * 0.9))
          ctrlX = mx + baseNx * bulge
          ctrlY = my + baseNy * bulge
          const basePts = linkArcPoints(a, b, ctrlX, ctrlY)
          if (obstacles.length > 0 && linkArcHits(basePts, obstacles)) {
            const route = linkFindArc(a, b, baseNx, baseNy, obstacles, 4)
            if (route) { ctrlX = route.ctrlX; ctrlY = route.ctrlY; avoid = true }
          }
        } else {
          const bow = Math.max(6, Math.min(10, len * 0.055))
          const sideOrder = linkSideOrder(a, b, baseNx, baseNy)
          let chosen = null
          for (const side of sideOrder) {
            const cx = mx + baseNx * side * 2 * bow
            const cy = my + baseNy * side * 2 * bow
            const pts = linkArcPoints(a, b, cx, cy)
            if (!linkArcInside(pts)) continue
            if (obstacles.length === 0 || !linkArcHits(pts, obstacles)) { chosen = { cx, cy }; break }
          }
          if (chosen) {
            ctrlX = chosen.cx
            ctrlY = chosen.cy
          } else {
            const route = linkFindArc(a, b, baseNx, baseNy, obstacles, 6)
            if (route) { ctrlX = route.ctrlX; ctrlY = route.ctrlY; avoid = true }
            else if (obstacles.length > 0 && linkArcHits([a, b], obstacles)) {
              // last resort when the router fails on a blocked chord: keep the gentle bow
              const side = sideOrder[0]
              ctrlX = mx + baseNx * side * 2 * bow
              ctrlY = my + baseNy * side * 2 * bow
              avoid = true
            } else {
              isArc = false
            }
          }
        }
        const d = isArc
          ? 'M' + a.x.toFixed(2) + ' ' + a.y.toFixed(2) + 'Q' + ctrlX.toFixed(2) + ' ' + ctrlY.toFixed(2) + ' ' + b.x.toFixed(2) + ' ' + b.y.toFixed(2)
          : 'M' + a.x.toFixed(2) + ' ' + a.y.toFixed(2) + 'L' + b.x.toFixed(2) + ' ' + b.y.toFixed(2)
        const pathProps = {
          key: 'link:' + linkIndex, 'data-sb-link': linkKey, 'data-sb-link-kind': strong ? 'strong' : 'weak', 'data-sb-link-from': fromId, 'data-sb-link-to': toId, 'data-sb-link-shape': isArc ? 'arc' : 'line',
          d, fill: 'none', stroke, strokeWidth: strong ? 3.2 : 2.3, strokeLinecap: 'round', strokeDasharray: strong ? undefined : '6 5', opacity: 0.94,
        }
        if (fromGroup || toGroup) {
          pathProps['data-sb-link-grouped'] = 'true'
          if (fromGroup) { pathProps['data-sb-link-from-group'] = 'true'; pathProps['data-sb-link-from-candidates'] = fromCells.map((cell) => cell + ':' + String(digitA)).join(',') }
          if (toGroup) { pathProps['data-sb-link-to-group'] = 'true'; pathProps['data-sb-link-to-candidates'] = toCells.map((cell) => cell + ':' + String(digitB)).join(',') }
        }
        if (avoid) pathProps['data-sb-link-avoid'] = 'true'
        linkLayer.push(h('path', pathProps))
        ;[[a.x, a.y], [b.x, b.y]].forEach((pt, pointIndex) => {
          linkLayer.push(h('circle', { key: 'linkdot:' + linkIndex + ':' + pointIndex, 'data-sb-link-dot': linkKey, cx: pt[0].toFixed(2), cy: pt[1].toFixed(2), r: 3.4, fill: stroke, stroke: theme.boardBg, strokeWidth: 1.2 }))
        })
      })
      // Grouped endpoint overlays (above digits, pointer-events none so candidate taps
      // still work): teal ring around every member candidate + a `组N` badge at the
      // group's top-right; a pending grouped source gets an accent frame around the group.
      linkGroupVisuals.forEach((gv) => {
        gv.memberPts.forEach((pt, memberIndex) => {
          groupOverlay.push(h('circle', {
            key: 'linkgroupring:' + gv.id + ':' + memberIndex, 'data-sb-link-group-member': gv.members[memberIndex] || '', 'data-sb-link-group-id': gv.id, 'data-sb-link-group-role': gv.role,
            cx: pt.x.toFixed(2), cy: pt.y.toFixed(2), r: 9.2, fill: 'none', stroke: linkGroupColor, strokeWidth: 1.9, pointerEvents: 'none',
          }))
        })
        const badgeText = '组' + String(gv.cells.length)
        const badgeW = Math.max(20, 8 + badgeText.length * 7)
        const badgeX = Math.max(x0 + 2, Math.min(x0 + GRID - badgeW - 2, gv.x + gv.w - badgeW))
        const badgeY = Math.max(y0 + 2, gv.y - 9)
        groupOverlay.push(h('path', {
          key: 'linkgroupbadge:' + gv.id, 'data-sb-link-group-badge': gv.id, 'data-sb-link-group-role': gv.role,
          d: alsRoundRect(badgeX, badgeY, badgeW, 14, 6), fill: linkGroupColor, stroke: theme.boardBg, strokeWidth: 1, pointerEvents: 'none',
        }))
        groupOverlay.push(h('text', {
          key: 'linkgroupbadgetext:' + gv.id, 'data-sb-link-group-badge-text': badgeText,
          x: badgeX + badgeW / 2, y: badgeY + 7.4, textAnchor: 'middle', dominantBaseline: 'central',
          fontSize: 8.6, fontWeight: 850, fill: dark ? '#0b1f1c' : '#ffffff', pointerEvents: 'none', style: { pointerEvents: 'none', userSelect: 'none' },
        }, badgeText))
        if (gv.role === 'source') {
          groupOverlay.push(h('path', {
            key: 'linkgroupsource:' + gv.id, 'data-sb-link-source': 'group:' + gv.id, 'data-sb-link-source-group': 'true',
            d: alsRoundRect(gv.x - 2.5, gv.y - 2.5, gv.w + 5, gv.h + 5, 12), fill: 'none', stroke: theme.accent, strokeWidth: 2.6, pointerEvents: 'none',
          }))
        }
      })
      // Link source marker: ring around the candidate waiting for its partner.
      const lsrc = opts.linkSource
      if (lsrc && typeof lsrc === 'object' && !isGroupLinkEndpoint(lsrc) && cellFromKey(lsrc.cell) && Number.isInteger(Number(lsrc.digit)) && Number(lsrc.digit) >= 1 && Number(lsrc.digit) <= 9) {
        const sDigit = Number(lsrc.digit)
        const sPoint = candPoint(lsrc.cell, sDigit)
        if (sPoint && model.candidates.has(lsrc.cell) && model.candidates.get(lsrc.cell).includes(sDigit)) {
          // Source ring stays above the candidate/ALS layers: a thin hollow frame AROUND
          // the chosen digit (never a fill), visible even on boxed candidates.
          groupOverlay.push(h('circle', { key: 'linksrc', 'data-sb-link-source': lsrc.cell + ':' + String(sDigit), cx: sPoint.x.toFixed(2), cy: sPoint.y.toFixed(2), r: 8.6, fill: 'none', stroke: theme.accent, strokeWidth: 2.4 }))
        }
      }
        return { layer: linkLayer, groupOverlay, sourceRing }
      })
      const candHit = typeof opts.onSelectCandidate === 'function' ? opts.onSelectCandidate : null
      const hitOff = cacheGet('hitEnabled', [candHit], () => candHit)
      const maskOut = []
      const glyphCells = []
      const hitCells = []
      for (let e = 0; e < entries.length; e += 1) {
        const entry = entries[e]
        const hlXYCell = hlXYCells.has(entry.key)
        const hlMask = hlDigit && entry.digits.indexOf(hlDigit) >= 0 ? (1 << hlDigit) : 0
        const sel = selectedSet.has(entry.key)
        const cellDeps = [entry, baseInfo, hlMask, hlXYCell, theme, dark, sel]
        maskOut.push(...cacheGet('candMask:' + entry.key, cellDeps, () => buildBoardCandidateMaskCell(entry, baseInfo, hlMask, hlXYCell, sel, theme, dark)))
        glyphCells.push(cacheGet('candGlyph:' + entry.key, cellDeps, () => buildBoardCandidateGlyphCell(entry, baseInfo, hlMask, hlXYCell, theme, dark)))
        if (hitOff) hitCells.push(cacheGet('candHit:' + entry.key, [entry, x0, y0, hitOff], () => buildBoardCandidateHitCell(entry, hitOff, x0, y0)))
      }
      const candOut = []
      for (let e = 0; e < entries.length; e += 1) {
        const gs = glyphCells[e]
        const hs = hitCells[e]
        for (let d = 0; d < gs.length; d += 1) {
          candOut.push(gs[d])
          if (hs) candOut.push(hs[d])
        }
      }
      const placedDigits = cacheGet('placedDigits', [model, theme, assumeInfo], () => {
        const out = []
      // placed digits
      const dim = { textAnchor: 'middle', dominantBaseline: 'central' }
      const assumeValueCells = []
      model.values.forEach((entry, key) => {
        const pos = cellXY(key)
        if (!pos) return
        const ink = cellInks[pos.r * 9 + pos.c]
        const userEntry = !entry.isGiven && (entry.isNew || model.variant === 'classic')
        const assumeRole = !entry.isGiven && assumeView && assumeView.active ? (assumeCells[key] || '') : ''
        if (assumeRole) {
          assumeValueCells.push({ key, pos, role: assumeRole })
          out.push(h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, 'data-sb-assume': assumeRole, 'data-sb-assume-cell': key, x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 38, fontWeight: 800, fill: assumeInk.value, stroke: ink.newStroke, strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round' }, dim), String(entry.digit)))
          return
        }
        out.push(entry.isGiven
          ? h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, 'data-sb-given': '', x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 38, fontWeight: 800, fill: ink.digit }, dim), String(entry.digit))
          : userEntry
            ? h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, ...(entry.isNew ? { 'data-sb-new': '' } : { 'data-sb-user': '' }), x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 38, fontWeight: 800, fill: ink.accent, stroke: ink.newStroke, strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round' }, dim), String(entry.digit))
            : h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 37, fontWeight: 700, fill: ink.digit }, dim), String(entry.digit)))
      })
      // 假/推 corner badges: 假 = the assumed cell, 推 = a fill derived inside the trial.
      assumeValueCells.forEach(({ key, pos, role }) => {
        const bx = x0 + pos.c * CELL + CELL - 21
        const by = y0 + pos.r * CELL + 4
        out.push(h('rect', { key: 'assume-badge-bg:' + key, 'data-sb-assume-badge-bg': role, x: bx, y: by, width: 17, height: 15, rx: 4.5, fill: assumeInk.badgeBg, stroke: 'none', opacity: role === 'assume' ? 1 : 0.82 }))
        out.push(h('text', { key: 'assume-badge:' + key, 'data-sb-assume-badge': role, 'data-sb-assume-cell': key, x: bx + 8.5, y: by + 8, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 9.5, fontWeight: 800, fill: assumeInk.badgeInk, style: { pointerEvents: 'none', userSelect: 'none' } }, role === 'assume' ? '假' : '推'))
      })
        return out
      })
      const alsFg = cacheGet('alsFg', [model, theme, opts.alsLayers, dark], () => {
        const out = []
        const alsLayers = normalizeAlsLayers(opts.alsLayers)
        const alsGroupOn = (gid) => alsLayers[gid] !== false
        const alsRoleOn = (key) => alsLayers[key] !== false
        const alsCandPoint = (cell, digit) => boardCandPoint(x0, y0, framed, cell, digit)
      alsList.forEach((notation, ai) => {
        if (!notation || !notation.groups) return
        const groups = notation.groups
        const rcColor = alsRoleColor('rc', dark)
        for (const rc of (Array.isArray(notation.rc) ? notation.rc : [])) {
          if (!alsRoleOn(rc.id)) continue
          for (const gid of (rc.between || [])) {
            const group = groups[gid]
            if (!group || !alsGroupOn(gid)) continue
            for (const cell of group.cells) {
              const list = model.candidates.get(cell)
              if (!list || !list.includes(rc.digit)) continue
              const pt = alsCandPoint(cell, rc.digit)
              if (!pt) continue
              const cand = cell + ':' + String(rc.digit)
              out.push(h('path', {
                key: 'als:rc:' + ai + ':' + rc.id + ':' + cand, 'data-sb-als-rc': rc.id, 'data-sb-als-rc-candidate': cand, 'data-sb-als-rc-group': gid, 'data-sb-als-notation': String(ai),
                d: alsRoundRect(pt.x - 11, pt.y - 11, 22, 22, 6), fill: rcColor, fillOpacity: dark ? 0.22 : 0.16, stroke: rcColor, strokeWidth: 2.3, strokeLinejoin: 'round',
              }))
              // solid gold X/Y badge overlapping the box's top-right corner: legible at card + sidebar sizes
              out.push(h('path', {
                key: 'als:rcbadge:' + ai + ':' + rc.id + ':' + cand, 'data-sb-als-rc-tag': rc.id, 'data-sb-als-rc-candidate': cand, 'data-sb-als-notation': String(ai),
                d: alsRoundRect(pt.x + 3.4, pt.y - 14.6, 11.6, 11.6, 3.6), fill: rcColor, stroke: theme.boardBg || '#ffffff', strokeWidth: 1.2,
              }))
              out.push(h('text', {
                key: 'als:rctag:' + ai + ':' + rc.id + ':' + cand, 'data-sb-als-rc-tag-text': rc.id, x: pt.x + 9.2, y: pt.y - 8.8, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 8.8, fontWeight: 900, fill: dark ? '#16202c' : '#ffffff', style: { pointerEvents: 'none', userSelect: 'none' },
              }, rc.id))
            }
          }
        }
        const zColor = alsRoleColor('z', dark)
        const zSet = new Set(Array.isArray(notation.z) ? notation.z : [])
        for (const gid of ['A', 'B']) {
          if (!alsRoleOn('Z')) break
          const group = groups[gid]
          if (!group || !alsGroupOn(gid)) continue
          for (const cell of group.cells) {
            const list = model.candidates.get(cell) || []
            for (const digit of list) {
              if (!zSet.has(digit)) continue
              const pt = alsCandPoint(cell, digit)
              if (!pt) continue
              const cand = cell + ':' + String(digit)
              out.push(h('path', {
                key: 'als:z:' + ai + ':' + cand, 'data-sb-als-z': String(digit), 'data-sb-als-z-candidate': cand, 'data-sb-als-z-group': gid, 'data-sb-als-notation': String(ai),
                d: alsRoundRect(pt.x - 10, pt.y - 10, 20, 20, 5.2), fill: zColor, fillOpacity: dark ? 0.24 : 0.13, stroke: zColor, strokeWidth: 2.2, strokeLinejoin: 'round',
              }))
            }
          }
        }
        const targetColor = alsRoleColor('target', dark)
        for (const target of (Array.isArray(notation.targets) ? notation.targets : [])) {
          if (!alsRoleOn('target')) break
          const pos = cellXY(target.cell)
          if (!pos) continue
          const gx = x0 + pos.c * CELL
          const gy = y0 + pos.r * CELL
          out.push(h('path', {
            key: 'als:target:' + ai + ':' + target.cell, 'data-sb-als-target': target.cell, 'data-sb-als-notation': String(ai),
            d: alsRoundRect(gx + 2, gy + 2, CELL - 4, CELL - 4, 8), fill: targetColor, fillOpacity: dark ? 0.14 : 0.07, stroke: targetColor, strokeWidth: 3, strokeLinejoin: 'round',
          }))
          for (const digit of (target.digits || [])) {
            const pt = alsCandPoint(target.cell, digit)
            if (!pt) continue
            const list = model.candidates.get(target.cell) || []
            const present = list.includes(digit)
            const outerKey = 'als:targetdigit:' + ai + ':' + target.cell + ':' + digit
            out.push(h('path', {
              key: outerKey, 'data-sb-als-target-digit': String(digit), 'data-sb-als-target-state': present ? 'present' : 'ghost', 'data-sb-als-target-cell': target.cell, 'data-sb-als-notation': String(ai),
              d: alsRoundRect(pt.x - 10, pt.y - 10, 20, 20, 5.2),
              fill: targetColor, fillOpacity: present ? (dark ? 0.30 : 0.22) : (dark ? 0.10 : 0.06), stroke: targetColor, strokeWidth: present ? 2.6 : 2.1,
              strokeDasharray: present ? undefined : '3.5 2.5', strokeLinejoin: 'round',
            }))
            if (present) {
              out.push(h('text', {
                key: 'als:targetglyph:' + ai + ':' + target.cell + ':' + digit, 'data-sb-als-target-glyph': String(digit), x: pt.x, y: pt.y, textAnchor: 'middle', dominantBaseline: 'central',
                fontSize: 16, fontWeight: 900, fill: targetColor, style: { pointerEvents: 'none', userSelect: 'none' },
              }, String(digit)))
            } else {
              out.push(h('text', {
                key: 'als:targetghost:' + ai + ':' + target.cell + ':' + digit, 'data-sb-als-target-ghost': String(digit), x: pt.x, y: pt.y, textAnchor: 'middle', dominantBaseline: 'central',
                fontSize: 15, fontWeight: 800, fill: targetColor, opacity: dark ? 0.78 : 0.68, style: { pointerEvents: 'none', userSelect: 'none' },
              }, String(digit)))
            }
            out.push(h('line', {
              key: 'als:targetstrike:' + ai + ':' + target.cell + ':' + digit, 'data-sb-als-target-strike': target.cell + ':' + digit,
              x1: pt.x - 5.8, y1: pt.y - 5.8, x2: pt.x + 5.8, y2: pt.y + 5.8, stroke: targetColor, strokeWidth: present ? 2.6 : 2.2, strokeLinecap: 'round', opacity: present ? 0.95 : 0.72,
            }))
          }
        }
      })
        return out
      })
      const rings = cacheGet('rings', [model, hlInfo, theme, dark], () => {
        const out = []
      // XY cells also get the crisp accent ring so the bivalue pattern stands out.
      hlXYCells.forEach((cell) => {
        const pos = cellXY(cell)
        if (!pos) return
        out.push(h('path', {
          key: 'hlxyring:' + cell, 'data-sb-highlight-ring': cell, 'data-sb-highlight-xy': 'true',
          d: 'M' + (x0 + pos.c * CELL + 2) + ' ' + (y0 + pos.r * CELL + 2) + 'h' + (CELL - 4) + 'v' + (CELL - 4) + 'h' + (-(CELL - 4)) + 'Z',
          fill: 'none', stroke: theme.accent, strokeWidth: 2.8, strokeLinejoin: 'round',
        }))
      })

      // Highlight-digit values also get a crisp accent ring above candidates.
      hlValueCells.forEach((cell) => {
        const pos = cellXY(cell)
        if (!pos) return
        out.push(h('path', {
          key: 'hlring:' + cell, 'data-sb-highlight-ring': cell, 'data-sb-highlight-digit': String(hlDigit),
          d: 'M' + (x0 + pos.c * CELL + 2) + ' ' + (y0 + pos.r * CELL + 2) + 'h' + (CELL - 4) + 'v' + (CELL - 4) + 'h' + (-(CELL - 4)) + 'Z',
          fill: 'none', stroke: theme.accent, strokeWidth: 2.8, strokeLinejoin: 'round',
        }))
      })
        return out
      })
      const assumeContraOut = cacheGet('assumeContra', [model, assumeInfo, theme, dark], () => {
        const out = []
      // 假设矛盾: red rings on the conflicting cells (duplicate pair / empty-candidate cell /
      // the empty cells of a unit that has no place for a digit). Dashed for unit-level 无处放.
      if (assumeContra && Array.isArray(assumeContra.cells)) {
        assumeContra.cells.forEach((cell, ci) => {
          const pos = cellXY(cell)
          if (!pos) return
          const dashed = assumeContra.kind === 'no-place'
          out.push(h('rect', {
            key: 'assume-contra:' + cell + ':' + String(ci), 'data-sb-assume-contradiction': assumeContra.kind || 'true', 'data-sb-assume-contradiction-cell': cell,
            x: x0 + pos.c * CELL + 2.5, y: y0 + pos.r * CELL + 2.5, width: CELL - 5, height: CELL - 5, rx: 8,
            fill: dashed ? 'none' : assumeInk.dangerBg, stroke: assumeInk.danger, strokeWidth: 3.2, strokeDasharray: dashed ? '6 4' : undefined,
          }))
        })
      }
        return out
      })
      const contradictionsOut = cacheGet('contradictions', [model, baseInfo, theme, dark], () => {
        const out = []
      if (contradictionList.length) {
        const danger = dark ? '#f87171' : '#dc2626'
        const dangerBg = dark ? 'rgba(248,113,113,.22)' : 'rgba(220,38,38,.16)'
        contradictionList.forEach((item) => {
          const pos = cellXY(item.cell)
          if (!pos) return
          const gx = x0 + pos.c * CELL
          const gy = y0 + pos.r * CELL
          out.push(h('path', {
            key: 'contradiction:' + item.cell, 'data-sb-contradiction': item.kind, 'data-sb-contradiction-cell': item.cell,
            d: alsRoundRect(gx + 2.4, gy + 2.4, CELL - 4.8, CELL - 4.8, 8),
            fill: dangerBg, stroke: danger, strokeWidth: 3.2, strokeLinejoin: 'round',
          }))
        })
      }
        return out
      })
      const cluesOutline = cacheGet('cluesOutline', [model, theme], () => {
        const out = []
      renderClues(model, geo, out, theme)
      out.push(h('rect', { key: 'outline', x: x0, y: y0, width: GRID, height: GRID, fill: 'none', stroke: theme.outline, strokeWidth: 3 }))
        return out
      })
      // Peer tint removed (2026-12-27 晚（续四）): user feedback — the soft grey fill on
      // the selected cell's row / column / box (chaos: row / column / same-colour group)
      // made the whole board feel cluttered; they focus on the SAME-DIGIT highlight
      // instead. No [data-sb-peer] rects are drawn any more; the selection rects, merged
      // outline and highlight tints (same-digit / XY) are unchanged. `theme.peerFill` is gone.
      // 续二十 (2026-12-28 20:22 user): Selected UI = blue border only, NO pale-blue background
      // (light blue is reserved for highlight / other places). The per-cell rects stay in the DOM
      // (data-sb-selection-cell is the selection contract) but are transparent; the merged
      // outline path paints the blue border (accent, 3.2px) ON TOP of the cell's own background
      // (plain or highlight pale blue — highlightTints already painted the pale blue).
      const selection = cacheGet('selection', [model, theme, selectedList], () => {
        const out = []
      selectedList.forEach((cell, i) => {
        const idx = cellIndexOf(cell)
        if (idx < 0) return
        const r = Math.floor(idx / 9)
        const c = idx % 9
        const primary = i === selectedList.length - 1
        out.push(h('rect', { key: 'selection:' + cell, 'data-sb-selection': '', 'data-sb-selection-cell': cell, 'data-sb-selection-primary': primary ? '' : undefined, x: x0 + c * CELL + 1.5, y: y0 + r * CELL + 1.5, width: CELL - 3, height: CELL - 3, rx: 5, fill: 'none', stroke: 'none' }))
      })
        const outline = selectionOutlinePath(selectedList, x0, y0)
        if (outline) out.push(h('path', { key: 'selOutline', 'data-sb-selection-outline': '', d: outline, fill: 'none', stroke: theme.accent, strokeWidth: 3.2, strokeLinecap: 'round', strokeLinejoin: 'round', style: { pointerEvents: 'none' } }))
        return out
      })
      // 续十八→续二十: transient view-only marks — only the selected candidate plates
      // (candidate multi-select for a logic tool). 续二十 (2026-12-28 20:29 user): the old
      // pattern-cell frames (「蓝框框好多格子圈出来…还去不掉」) are GONE — the tool judges the
      // selected combination and never circles pattern cells. Never persisted / never in stateId.
      const toolOut = cacheGet('toolLayer', [model, opts.toolCands, theme, dark], () => {
        const out = []
        const selKeys = Array.isArray(opts.toolCands) ? opts.toolCands : []
        selKeys.forEach((key) => {
          const parts = String(key).split(':')
          const cell = parts[0]
          const digit = Number(parts[1])
          if (!cell || !Number.isInteger(digit)) return
          const pt = boardCandPoint(x0, y0, framed, cell, digit)
          if (!pt) return
          out.push(h('path', {
            key: 'toolcand:' + key, 'data-sb-tool-cand': key,
            d: alsRoundRect(pt.x - 10.5, pt.y - 10.5, 21, 21, 5.6),
            fill: dark ? 'rgba(134,193,255,.22)' : 'rgba(11,79,189,.14)', stroke: dark ? '#86c1ff' : '#0b4fbd', strokeWidth: 2.2, strokeLinejoin: 'round',
          }))
        })
        return out
      })
      // 续三十七：逻辑工具预览层（数链画出的链已在 links 层；这里画模式格、待删候选红框/红线、
      // 未标记目标的幽灵删除线、待填格绿框；全部 pointer-events none、不写入 editor/快照/stateId）。
      const logicPreviewInfo = cacheGet('logicPreview', [opts.logicPreview, baseInfo, theme, dark], () => {
        const lp = opts.logicPreview && typeof opts.logicPreview === 'object' ? opts.logicPreview : null
        if (!lp) return { bg: [], fg: [] }
        const bg = []
        const fg = []
        const amber = dark ? '#fbbf24' : '#b45309'
        const amberFill = dark ? 'rgba(251,191,36,.13)' : 'rgba(180,83,9,.09)'
        const elimRed = dark ? '#f87171' : '#dc2626'
        const elimFill = dark ? 'rgba(248,113,113,.20)' : 'rgba(220,38,38,.12)'
        const green = dark ? '#86efac' : '#15803d'
        const greenFill = dark ? 'rgba(134,239,172,.14)' : 'rgba(21,128,61,.09)'
        for (const cell of (Array.isArray(lp.patternCells) ? lp.patternCells : [])) {
          const pos = cellXY(cell); if (!pos) continue
          bg.push(h('path', {
            key: 'logicpat:' + cell, 'data-sb-logic-pattern-cell': cell,
            d: alsRoundRect(x0 + pos.c * CELL + 3.2, y0 + pos.r * CELL + 3.2, CELL - 6.4, CELL - 6.4, 9),
            fill: amberFill, stroke: amber, strokeWidth: 2.2, strokeLinejoin: 'round', opacity: 0.95, style: { pointerEvents: 'none' },
          }))
        }
        for (const pl of (Array.isArray(lp.placements) ? lp.placements : [])) {
          const pos = cellXY(pl.cell); if (!pos) continue
          const px = x0 + pos.c * CELL; const py = y0 + pos.r * CELL
          bg.push(h('path', {
            key: 'logicplace:' + pl.cell, 'data-sb-logic-place': pl.cell + '=' + String(pl.digit),
            d: alsRoundRect(px + 3.2, py + 3.2, CELL - 6.4, CELL - 6.4, 9),
            fill: greenFill, stroke: green, strokeWidth: 2.4, strokeLinejoin: 'round', style: { pointerEvents: 'none' },
          }))
          fg.push(h('text', {
            key: 'logicplace:digit:' + pl.cell, 'data-sb-logic-place-digit': pl.cell + '=' + String(pl.digit),
            x: px + CELL / 2, y: py + CELL / 2 + 1, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 30, fontWeight: 900,
            fill: green, opacity: 0.9, style: { pointerEvents: 'none', userSelect: 'none' },
          }, String(pl.digit)))
        }
        for (const e of (Array.isArray(lp.eliminations) ? lp.eliminations : [])) {
          const cell = String(e.cell || ''); const digit = Number(e.digit)
          if (!cell || !Number.isInteger(digit)) continue
          const pt = boardCandPoint(x0, y0, framed, cell, digit)
          if (!pt) continue
          const key = cell + ':' + digit
          const entry = entries.find((it) => it.key === cell)
          const present = Boolean(entry && entry.digits.indexOf(digit) >= 0)
          fg.push(h('path', {
            key: 'logicelim:box:' + key, 'data-sb-logic-elim': key, 'data-sb-logic-elim-state': present ? 'present' : 'ghost',
            d: alsRoundRect(pt.x - 9.6, pt.y - 9.6, 19.2, 19.2, 5.6),
            fill: elimFill, stroke: elimRed, strokeWidth: present ? 2.2 : 1.7, strokeDasharray: present ? undefined : '3 2', strokeLinejoin: 'round',
            style: { pointerEvents: 'none' },
          }))
          fg.push(h('line', {
            key: 'logicelim:strike:' + key, 'data-sb-logic-elim-strike': key,
            x1: pt.x - 7.2, y1: pt.y + 6.4, x2: pt.x + 7.2, y2: pt.y - 6.4,
            stroke: elimRed, strokeWidth: 2.1, strokeLinecap: 'round', style: { pointerEvents: 'none' },
          }))
          if (!present) {
            fg.push(h('text', {
              key: 'logicelim:ghost:' + key, 'data-sb-logic-elim-ghost': key,
              x: pt.x, y: pt.y, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 14.5, fontWeight: 800,
              fill: elimRed, opacity: 0.92, style: { pointerEvents: 'none', userSelect: 'none' },
            }, String(digit)))
          }
        }
        return { bg, fg }
      })
      const overlay = [
        ...assumeTints,
        ...highlightTints,
        ...baseLayer,
        ...logicPreviewInfo.bg,
        ...alsBg,
        ...candBoxes,
        ...linkParts.layer,
        ...maskOut,
        ...placedDigits,
        ...candOut,
        ...alsFg,
        ...logicPreviewInfo.fg,
        ...linkParts.groupOverlay,
        ...linkParts.sourceRing,
        ...rings,
        ...assumeContraOut,
        ...contradictionsOut,
        ...cluesOutline,
        ...selection,
        ...toolOut,
      ]
      return h('svg', {
        viewBox: '0 0 ' + geo.width + ' ' + geo.height, width: '100%', height: fit ? '100%' : undefined,
        preserveAspectRatio: fit ? 'xMidYMid meet' : undefined, role: 'img', 'aria-label': label, 'data-sb-svg': '',
        style: { display: 'block', width: '100%', height: fit ? '100%' : 'auto', fontFamily: 'inherit', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' },
        onContextMenu: (event) => { try { event.preventDefault() } catch { /* ignore */ } },
      // 续十四 (2026-12-28 下午 user: 「鼠标在格子上，hover内容没啥意义，还挡住了盘面，请去掉hover内容」):
      // NO <title> child in the board SVG — the native browser tooltip popped up on every cell
      // hover and covered the grid. `role="img"` + `aria-label={label}` still expose the same
      // accessible name to screen readers / tests without any pointer hover tooltip.
      }, h('g', { key: 'cells' }, cells), h('g', { key: 'overlay', pointerEvents: 'none' }, overlay))
    }

    /* ===== src/75-render-ui.js — legend/meta/tag buttons + editor toolbar renderer ===== */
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
    /**
     * ALS XY-Wing legend (under the board) — read-only reference when marks are visible.
     * Controls live in the `ALS` tool tab (parallel to 填数/双色): 隐藏/显示 + A/B/C + X/Y/Z + 目标.
     * Layers off dim their legend chip; all marks hidden collapses the legend to a compact
     * read-only line pointing at the ALS tab. View-only: no editor/snapshot/stateId changes.
     */
    function renderAlsLegend(als, theme, model, options) {
      const list = Array.isArray(als) ? als : []
      if (list.length === 0) return null
      const dark = Boolean(theme && theme.dark)
      const opts = options || {}
      const layers = normalizeAlsLayers(opts.layers)
      const allHidden = !alsMarksVisible(layers)
      const box = (color) => ({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '18px', height: '18px', flex: '0 0 18px', borderRadius: '5px', background: color, color: '#ffffff', fontSize: '11px', fontWeight: 900, lineHeight: 1 })
      const chipText = { overflowWrap: 'anywhere' }
      const titleNode = h('span', { 'data-sb-als-legend-title': '', style: { fontWeight: 800, color: TEXT_PRIMARY, letterSpacing: '0.01em', flex: '0 0 auto' } }, 'ALS XY-Wing')
      if (allHidden) {
        return h('div', { key: 'als-legend', 'data-sb-als-legend': '', 'data-sb-als-hidden': 'true', style: { marginTop: '10px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px 7px', fontSize: '12px', lineHeight: 1.5, color: TEXT_SECONDARY, flex: '0 0 auto' } },
          titleNode,
          h('span', { 'data-sb-als-hidden-note': '', style: { opacity: 0.9 } }, '标记已隐藏（在「ALS」页签点「显示」恢复）'))
      }
      const groupOn = (gid) => layers[gid] !== false
      const rcOn = (id) => layers[id] !== false && (id === 'X' ? (layers.A !== false || layers.C !== false) : (layers.B !== false || layers.C !== false))
      const zOn = layers.Z !== false && (layers.A !== false || layers.B !== false)
      const targetOn = layers.target !== false
      const rows = []
      list.forEach((n, ai) => {
        if (!n || !n.groups) return
        const groupChips = ALS_GROUP_IDS.map((gid) => {
          const g = n.groups[gid]
          if (!g) return null
          const color = alsRoleColor(gid, dark)
          const on = groupOn(gid)
          return h('span', { key: 'alsg:' + ai + ':' + gid, 'data-sb-als-legend-group': gid, 'data-sb-als-legend-layer': gid, 'data-sb-als-legend-on': on ? 'true' : 'false', style: { display: 'inline-flex', alignItems: 'center', gap: '5px', maxWidth: '100%', opacity: on ? 1 : 0.42 } },
            h('span', { style: box(color) }, gid),
            h('span', { style: chipText }, h('b', null, gid + ' '), compactCells(g.cells) + ' {' + g.digits.join('') + '}'))
        })
        rows.push(h('div', { key: 'alsgrow:' + ai, 'data-sb-als-legend-row': 'groups', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px 7px' } },
          titleNode,
          ...groupChips))
        const rcChips = (n.rc || []).map((rc) => {
          const wing = rc.id === 'X' ? 'A' : 'B'
          const color = alsRoleColor('rc', dark)
          const on = rcOn(rc.id)
          const occA = alsOccurrenceCells(n, wing, rc.digit, model)
          const occC = alsOccurrenceCells(n, 'C', rc.digit, model)
          return h('span', { key: 'alsrc:' + ai + ':' + rc.id, 'data-sb-als-legend-rc': rc.id, 'data-sb-als-legend-layer': rc.id, 'data-sb-als-legend-on': on ? 'true' : 'false', style: { display: 'inline-flex', alignItems: 'center', gap: '5px', maxWidth: '100%', opacity: on ? 1 : 0.42 } },
            h('span', { style: Object.assign(box('transparent'), { border: '2px solid ' + color, color, boxSizing: 'border-box' }) }, rc.id),
            h('span', { style: chipText }, h('b', null, rc.id + '=' + String(rc.digit)), ' ' + wing + '–C 受限公共候选（' + occA.join(',') + ' ↔ ' + occC.join(',') + '）'))
        })
        const zColor = alsRoleColor('z', dark)
        const targetColor = alsRoleColor('target', dark)
        const targetCells = (n.targets || []).map((t) => t.cell)
        const zChip = h('span', { key: 'alsz:' + ai, 'data-sb-als-legend-z': '', 'data-sb-als-legend-layer': 'Z', 'data-sb-als-legend-on': zOn ? 'true' : 'false', style: { display: 'inline-flex', alignItems: 'center', gap: '5px', maxWidth: '100%', opacity: zOn ? 1 : 0.42 } },
          h('span', { style: Object.assign(box('transparent'), { border: '2px solid ' + zColor, color: zColor, boxSizing: 'border-box' }) }, 'Z'),
          h('span', { style: chipText }, h('b', null, 'Z=' + (n.z || []).join(',')), ' 红框 · A∩B 公共候选（' + targetCells.join('、') + ' 看见 A/B 中全部 Z）'))
        const elims = alsEliminationPairs(n).map((e) => e.cell + ':' + String(e.digit))
        const targetChip = h('span', { key: 'alst:' + ai, 'data-sb-als-legend-target': '', 'data-sb-als-legend-layer': 'target', 'data-sb-als-legend-on': targetOn ? 'true' : 'false', style: { display: 'inline-flex', alignItems: 'center', gap: '5px', maxWidth: '100%', opacity: targetOn ? 1 : 0.42 } },
          h('span', { style: Object.assign(box(targetColor), { width: 'auto', padding: '0 6px', flex: '0 0 auto' }) }, '⇒'),
          h('span', { style: chipText }, h('b', null, '删 ' + elims.join('、'))))
        rows.push(h('div', { key: 'alsrow:' + ai, 'data-sb-als-legend-row': 'links', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px 7px' } }, ...rcChips, zChip, targetChip))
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
      edited ? h('span', { key: 'edited', 'data-sb-edited': '', title: '盘面已在本卡中修改过；点「重做」可恢复到题目最初', style: { display: 'inline-block', padding: large ? '1px 8px' : '0 6px', borderRadius: '999px', background: 'var(--sb-chip-bg)', color: 'var(--sb-chip-text)', fontSize: large ? '12px' : '11px', fontWeight: 700, lineHeight: large ? 1.6 : 1.7, whiteSpace: 'nowrap', flex: '0 0 auto' } }, '已改') : null,
      tagChip, buttons),
      hideTag ? null : h('span', { key: 'feedback', 'data-sb-tag-feedback': '', role: 'status', 'aria-live': 'polite', style: { flex: '1 0 100%', fontSize: '11.5px', lineHeight: 1.4, minHeight: '0', color: feedback.ok ? 'var(--sb-feedback-ok)' : 'var(--sb-feedback-err)' } }, feedback.text))
    }


    const PILL = { borderRadius: '999px', fontFamily: 'inherit', fontWeight: 650, cursor: 'pointer', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }

    function renderEditorToolbar(props) {
      const { editor, selected, mode, edited, colorOptions, onMode, onAction, onReset } = props
      const canReset = props.canReset === undefined ? Boolean(edited) : Boolean(props.canReset)
      const dark = Boolean(props.dark)
      // Shared 撤销 (info row, key Z): unified history across all tools; disabled at the
      // timeline start. 填数 no longer has a 假设 mode/toggle — every fill is a node.
      const undoDisabled = Boolean(props.undoDisabled)
      const onUndo = typeof props.onUndo === 'function' ? props.onUndo : () => {}
      const onFillAllCandidates = typeof props.onFillAllCandidates === 'function' ? props.onFillAllCandidates : () => {}
      const sidebar = Boolean(props.sidebarLayout)
      const large = Boolean(props.largeControls)
      const tagFeedback = props.tagFeedback || null
      const classic = Boolean(props.classic)
      // One shared highlight state: 0 = off, 1..9 = highlight that digit,
      // 'xy' = bivalent/bivalue cells (exactly 2 candidates). 双值格 white boxes are
      // NOT a highlight mode: they are the 'white' candidate colour (toggled by the 双值 button next to 多选 / key B).
      const logicTools = Boolean(props.logicTools)
      const toolSelCount = Number(props.toolSelCount) || 0
      const toolSelList = Array.isArray(props.toolSel) ? props.toolSel : []
      // 续二十二: 工具页的选区 = 多选格 + 多选候选数（点格也能判）；info 行同时显示两者。
      const toolCells = Array.isArray(props.selectedCells) ? props.selectedCells : []
      const toolCellCount = toolCells.length
      const onToolClear = typeof props.onToolClear === 'function' ? props.onToolClear : () => {}
      // 续十九: 工具页签的 5 个主键（数对 / 数链 / 翼 / 鱼 / ALS）排在数字键位置；家族聚合来自 lib.
      const toolFamilies = Array.isArray(props.toolFamilies) ? props.toolFamilies : []
      const toolResult = props.toolResult && typeof props.toolResult === 'object' ? props.toolResult : null
      const onToolRun = typeof props.onToolRun === 'function' ? props.onToolRun : () => {}
      const onToolExecute = typeof props.onToolExecute === 'function' ? props.onToolExecute : null
      const onToolAls = typeof props.onToolAls === 'function' ? props.onToolAls : () => {}
      const highlightDigit = props.highlightDigit === 'xy' ? 'xy' : (Number(props.highlightDigit) || 0)
      const onHighlight = typeof props.onHighlight === 'function' ? props.onHighlight : () => {}
      const linkKind = props.linkKind === 'strong' || props.linkKind === 'weak' ? props.linkKind : 'auto'
      const linkFrom = props.linkFrom || null
      const linkCount = Array.isArray(props.links) ? props.links.length : 0
      const linksHidden = Boolean(props.linksHidden)
      const linkGrouped = Boolean(props.linkGrouped)
      const groupDraftCount = Number(props.groupDraftCount) || 0
      const onLinkKind = typeof props.onLinkKind === 'function' ? props.onLinkKind : () => {}
      const onClearLinks = typeof props.onClearLinks === 'function' ? props.onClearLinks : () => {}
      const onToggleLinksHidden = typeof props.onToggleLinksHidden === 'function' ? props.onToggleLinksHidden : () => {}
      const onLinkGroupedToggle = typeof props.onLinkGroupedToggle === 'function' ? props.onLinkGroupedToggle : () => {}
      const linkCanUndo = props.linkCanUndo === undefined ? (linkCount > 0 || Boolean(linkFrom) || linkGrouped || groupDraftCount > 0) : Boolean(props.linkCanUndo)
      const onUndoLink = typeof props.onUndoLink === 'function' ? props.onUndoLink : onUndo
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
      // ALS 标记工具: only on boards carrying `als` notation; options = 隐藏/显示 + A/B/C + X/Y/Z + 目标.
      const alsCount = Number(props.alsCount) || 0
      const alsLayers = normalizeAlsLayers(props.alsLayers)
      const alsHiddenAll = !alsMarksVisible(alsLayers)
      const onAlsToggleLayer = typeof props.onAlsToggleLayer === 'function' ? props.onAlsToggleLayer : () => {}
      const onAlsHideAll = typeof props.onAlsHideAll === 'function' ? props.onAlsHideAll : () => {}
      const onAlsShowAll = typeof props.onAlsShowAll === 'function' ? props.onAlsShowAll : () => {}
      const onClearAls = typeof props.onClearAls === 'function' ? props.onClearAls : () => {}
      const onAlsExecute = typeof props.onAlsExecute === 'function' ? props.onAlsExecute : () => {}
      const alsBuild = props.alsBuild && typeof props.alsBuild === 'object' ? props.alsBuild : null
      const alsBuildOn = Boolean(alsBuild)
      const alsBuildActive = alsBuildOn && ALS_GROUP_IDS.indexOf(alsBuild.active) >= 0 ? alsBuild.active : 'A'
      const alsBuildGroups = alsBuild && alsBuild.groups && typeof alsBuild.groups === 'object' ? alsBuild.groups : { A: [], B: [], C: [] }
      const onAlsBuildGroup = typeof props.onAlsBuildGroup === 'function' ? props.onAlsBuildGroup : () => {}
      const onAlsBuildGenerate = typeof props.onAlsBuildGenerate === 'function' ? props.onAlsBuildGenerate : () => {}
      const onAlsBuildClear = typeof props.onAlsBuildClear === 'function' ? props.onAlsBuildClear : () => {}
      const onAlsBuildCancel = typeof props.onAlsBuildCancel === 'function' ? props.onAlsBuildCancel : () => {}
      const multiOn = Boolean(props.multiMode)
      const onMultiToggle = typeof props.onMultiToggle === 'function' ? props.onMultiToggle : () => {}
      const autoSingle = Boolean(props.autoSingle)
      const onAutoSingleToggle = typeof props.onAutoSingleToggle === 'function' ? props.onAutoSingleToggle : () => {}
      const candidateDeleteOnly = Boolean(props.candidateDeleteOnly)
      const onCandidateDeleteOnlyToggle = typeof props.onCandidateDeleteOnlyToggle === 'function' ? props.onCandidateDeleteOnlyToggle : () => {}
      // Mobile (compact) option buttons are bigger and wrap into a fixed two-row
      // grid (digit/candidate 5 cols, colours 5/6, borders 2×2). Rows keep fixed
      // heights so switching tools/selection never resizes the board.
      const rowOption = large ? 36 : 40
      const optionAreaH = large ? 36 : 86
      const rowTabs = large ? 32 : 26
      const rowInfo = large ? 32 : 26
      const rowNote = large ? 18 : 16
      // Shortcut letter pinned at the TOP-RIGHT corner of every tool/toggle button
      // (填数 Q / 候选 W / 着色·颜色 E / 边界 R / 高亮 H / 链 L / 候选色 K / 双色 T /
      // ALS A; quick toggles 假设 S / 双值 B). A real span (aria-hidden) so it is
      // visible, does not alter click size, and stays discoverable in the DOM.
      const keyBadge = (key, attr) => h('span', {
        key: 'key', [attr]: key, 'aria-hidden': 'true', title: '快捷键 ' + key,
        style: {
          position: 'absolute', top: sidebar ? (large ? '2px' : '1px') : '1px', right: sidebar ? (large ? '4px' : '2px') : '2px',
          fontSize: sidebar ? (large ? '9px' : '8px') : '8px', fontWeight: 850, lineHeight: 1, letterSpacing: 0, opacity: 0.66,
          pointerEvents: 'none', color: 'inherit', fontVariantNumeric: 'tabular-nums', userSelect: 'none',
        },
      }, key)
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
      // 2026-12-26 late (user: 「点好几下数字才能切换高亮」): when the selection contains ONLY
      // locked givens there is nothing to fill or toggle, so 1–9 fall back to the shared
      // 高亮 switch instead of sitting disabled — tapping a number always switches 高亮.
      const highlightFallback = selCount === 0 || lockedSelection
      const anyValue = editableCells.some(hasVal)
      const anyCands = editableCells.some(hasCands)
      const givenValue = selected && isGivenCell(selected) ? givenMap[selected] : undefined
      const colorOf = (c) => { const i = cellIndexOf(c); return i >= 0 ? (editor.fills[i] || '') : '' }
      const colorLabel = index >= 0 ? (editor.fills[index] || '') : ''
      const colorName = colorLabel ? ((colorOptions.find((o) => o.key === colorLabel) || {}).name || colorLabel) : ''
      // ALS builder: info row shows the three draft groups instead of a cell selection.
      let selectedText
      if (logicTools && mode === 'tools') {
        selectedText = (toolCellCount || toolSelCount)
          ? (toolCellCount ? '已选 ' + String(toolCellCount) + ' 格 · ' + toolCells.slice(0, 4).join(' ') + (toolCellCount > 4 ? ' …' : '') : '')
            + (toolCellCount && toolSelCount ? ' + ' : '')
            + (toolSelCount ? '已选 ' + String(toolSelCount) + ' 个候选 · ' + toolSelList.join(' ') + (toolSelCount > toolSelList.length ? ' …' : '') : '')
          : '未选候选（先选候选数或格，再点逻辑）'
      } else if (alsBuildOn) {
        const status = ALS_GROUP_IDS.map((gid) => {
          const info = alsBuildGroupInfo(editor, alsBuildGroups[gid] || [])
          return gid + ' ' + info.count + ' 格' + (info.count ? '·' + info.candidateCount + ' 候' + (info.valid ? ' ✓' : ' ✗') : '')
        }).join(' / ')
        selectedText = 'ALS 构建 · 当前 ' + alsBuildActive + ' 组 · ' + status
      } else {
        selectedText = !selected ? '未选格' : multi ? '已选 ' + selCount + ' 格 · ' + selected
          : selected + ' · ' + (givenValue !== undefined ? '给定 ' + String(givenValue) : value !== undefined ? '= ' + String(value) : cands.length ? '候选 ' + cands.join(' ') : colorName || '空')
      }
      const isOn = (flag) => ({ border: '1px solid ' + (flag ? 'var(--sb-active-bg)' : 'var(--sb-toolbar-border)'), background: flag ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: flag ? 'var(--sb-active-text)' : 'var(--sb-chip-text)' })

      const baseToolDefs = classic
        ? TOOL_SHORTCUTS.filter(([key]) => key !== 'border').map(([key, label, shortcut]) => [key, key === 'color' ? '着色' : label, shortcut])
        : TOOL_SHORTCUTS
      // 续二十 (2026-12-28 20:14 user): 「测试页里 "ALS" 去掉，然后 "工具"放到 "ALS"的位置，快捷键还是F」
      // ⇒ on the standalone web pages (logicTools) there is NO separate ALS tab: the 工具 tab sits
      // at the old ALS slot (last, F) and ALS is the 5th key inside 工具 (clicking it enters ALS
      // build/view; the 工具 tab stays pressed via tabActive). DSH cards/sidebar (no logicTools)
      // keep the classic ALS tab at F. Chaos web keeps its 边界(T)+高亮(R) + 工具(F); 9 tabs.
      const toolDefs = logicTools ? baseToolDefs.concat([LOGIC_TOOL_DEF]) : baseToolDefs.concat((alsCount > 0 || classic) ? [ALS_TOOL_DEF] : [])
      const tabActive = (key) => mode === key || (key === 'tools' && mode === 'als')
      const tabs = toolDefs.map(([key, label, shortcut]) => h('button', Object.assign({
        key: 'tab:' + key, type: 'button', 'data-sb-tool': key, 'aria-pressed': tabActive(key),
        'aria-keyshortcuts': shortcut, title: label + '（快捷键 ' + shortcut + '）', onClick: () => onMode(key),
      }, { style: Object.assign({}, PILL, sidebar
        ? { position: 'relative', height: rowTabs + 'px', padding: large ? '0 15px 0 10px' : '0 9px 0 4px', fontSize: large ? '13px' : '11.5px', lineHeight: 1, flex: '0 0 auto' }
        : { position: 'relative', padding: '3px 11px 3px 6px', fontSize: '11.5px', lineHeight: 1.5 }, isOn(tabActive(key))) }), label, keyBadge(shortcut, 'data-sb-tool-key')))

      // 重做 (2026-12-27 late, user): single click — appends a `重启` node at the end of the
      // timeline and returns the board to 题目最初. No two-step confirm / armed state:
      // the label is always 重做 (never changes to a longer confirm text that overflows the
      // pill); earlier steps stay in the timeline (look-back / gray future; 撤销 records
      // `撤销：重启`).
      const reset = h('button', {
        key: 'reset', type: 'button', 'data-sb-reset': '', 'aria-keyshortcuts': 'B', disabled: !canReset, onClick: onReset,
        title: canReset ? '重做（快捷键 B）：在时间轴末尾追加「重启」并回到题目最初（清空本次填数/候选/着色/链/候选色/双色/ALS/边界；经典盘回到只有给定；前面的步骤保留在时间轴，可回看；撤销会记录「撤销：重启」）' : '当前已在题目最初盘面，无需重做（快捷键 B）',
        style: Object.assign({}, PILL, sidebar
          ? { position: 'relative', height: rowInfo + 'px', padding: large ? '0 13px 0 7px' : '0 9px 0 4px', fontSize: large ? '12px' : '11px', fontWeight: 600, lineHeight: 1, flex: '0 0 auto', cursor: canReset ? 'pointer' : 'default', opacity: canReset ? 1 : 0.45 }
          : { position: 'relative', padding: '3px 10px 3px 5px', fontSize: '11px', fontWeight: 600, lineHeight: 1.5, cursor: canReset ? 'pointer' : 'default', opacity: canReset ? 1 : 0.45 },
        { border: '1px solid var(--sb-reset-border)', background: 'var(--sb-control-bg)', color: 'var(--sb-muted)' }),
      }, '重做', keyBadge('B', 'data-sb-quick-key'))

      const optionBase = Object.assign({}, PILL, sidebar
        ? { flex: large ? '1 1 0' : '0 0 auto', width: large ? undefined : '100%', minWidth: 0, maxWidth: large ? '52px' : 'none', height: rowOption + 'px', padding: 0, borderRadius: large ? '9px' : '10px', fontSize: large ? '13px' : '16px', fontWeight: 700, lineHeight: 1, textAlign: 'center', background: 'var(--sb-control-bg)', color: 'var(--sb-control-text)', border: '1px solid var(--sb-control-border)', overflow: 'hidden' }
        : { minWidth: '28px', padding: '4px 0', borderRadius: '8px', fontSize: '12.5px', fontWeight: 650, lineHeight: 1.4, textAlign: 'center', background: 'var(--sb-control-bg)', color: 'var(--sb-control-text)', border: '1px solid var(--sb-control-border)' })
      const option = (label, key, active, disabled, onClick, title, extra) => h('button', Object.assign({
        key: 'opt:' + key, type: 'button', 'data-sb-option': key, 'aria-pressed': active === undefined ? undefined : Boolean(active),
        disabled: Boolean(disabled), onClick, title: title || undefined,
        style: Object.assign({}, optionBase, { background: active ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: active ? 'var(--sb-active-text)' : 'var(--sb-control-text)', borderColor: active ? 'var(--sb-active-bg)' : 'var(--sb-control-border)', opacity: disabled ? 0.38 : 1, cursor: disabled ? 'default' : 'pointer' }),
      }, extra || {}), label)
      // Clear/undo buttons keep the SAME font size/weight as sibling option buttons
      // (they used to be 11.5px/13px while options were 12.5px/16px, so 清除 looked smaller).
      // Optional `title` carries the tooltip; omitted when not provided so existing
      // clear buttons keep their exact attribute set.
      const clearButton = (label, key, disabled, onClick, title) => h('button', Object.assign({
        key: 'opt:' + key, type: 'button', 'data-sb-option': key, disabled: Boolean(disabled), onClick,
        style: Object.assign({}, optionBase, { cursor: disabled ? 'default' : 'pointer', minWidth: 0, padding: sidebar ? 0 : '4px 6px', maxWidth: sidebar ? (large ? '56px' : 'none') : undefined, color: 'var(--sb-muted)', opacity: disabled ? 0.38 : 1 }),
      }, title ? { title } : {}), label)

      // Option buttons are always shown (no "点盘面选一格"/"该格已有数字" hint
      // states). Without a selection actions are no-ops; in 候选 mode 清空 also
      // deletes a 填数 digit and a candidate digit converts a fill to candidate.
      let options = null
      let note = ''
      if (mode === 'tools') {
        // 续十九 (19:06–19:11 user): 工具键就放在数字键的位置 —— 数对 / 数链 / 翼 / 鱼 / ALS (+清空所选)，
        // 3 列 × 2 行同款网格；点一下跑该家族全部检测器（自动判断具体技巧），不再有 9 组 18 按钮面板。
        const toolIcon = (kind) => {
          const svgProps = { viewBox: '0 0 16 16', width: 13, height: 13, 'aria-hidden': 'true', focusable: 'false', className: 'sb-tool-ico', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }
          if (kind === 'subsets') return h('svg', svgProps, h('circle', { key: 'a', cx: 4.2, cy: 8, r: 2 }), h('circle', { key: 'b', cx: 11.8, cy: 8, r: 2 }), h('path', { key: 'l', d: 'M6.2 8h3.6' }))
          if (kind === 'chains') return h('svg', svgProps, h('path', { key: 'p1', d: 'M6.2 9.8l3.6-3.6' }), h('path', { key: 'p2', d: 'M7.3 5.4l1-1a2.2 2.2 0 0 1 3.2 3.2l-1 1' }), h('path', { key: 'p3', d: 'M8.7 10.6l-1 1a2.2 2.2 0 0 1-3.2-3.2l1-1' }))
          // 续四十：数环（闭环）图标 = 圆环 + 方向箭头，与数链（开口链）区分。
          if (kind === 'rings') return h('svg', svgProps, h('path', { key: 'c', d: 'M12.6 9.4A5.2 5.2 0 1 1 11.3 4.2' }), h('path', { key: 'a', d: 'M11.6 1.8v2.7H8.9' }))
          if (kind === 'wings') return h('svg', svgProps, h('path', { key: 'p1', d: 'M2.5 11.6c3.2-.6 6.2-2.7 9.4-7.2' }), h('path', { key: 'p2', d: 'M6.2 11.2c2-.5 3.7-1.7 5.2-3.6' }), h('path', { key: 'p3', d: 'M9.6 11.1c1-.4 1.8-1 2.5-1.7' }))
          if (kind === 'fish') return h('svg', svgProps, h('path', { key: 'body', d: 'M2.5 8c1.7-2.6 5.5-2.9 7.9-.8L13.6 5v6l-3.2-2.2C8 10.9 4.2 10.6 2.5 8z' }), h('circle', { key: 'eye', cx: 5.3, cy: 7.4, r: 0.75, fill: 'currentColor', stroke: 'none' }))
          if (kind === 'als') return h('svg', svgProps, h('path', { key: 'tri', d: 'M4 10.6L8 5l4 5.6' }), h('circle', { key: 'a', cx: 4, cy: 10.8, r: 1.6 }), h('circle', { key: 'b', cx: 8, cy: 5, r: 1.6 }), h('circle', { key: 'c', cx: 12, cy: 10.8, r: 1.6 }))
          return h('svg', svgProps, h('path', { key: 'x', d: 'M4.6 4.6l6.8 6.8M11.4 4.6l-6.8 6.8' }))
        }
        const toolOpt = (label, kind, key, onClick, title, family) => option(
          h('span', { className: 'sb-tool-opt' }, toolIcon(kind), h('span', { key: 'l' }, label)),
          key, false, false, onClick, title, family ? { 'data-sb-logic-family': family } : undefined
        )
        // 续四十五（12-30 15:39 用户「『逻辑』按钮也根据难度排序，现在的顺序是开发顺序」）：
        // 逻辑家族键按难度由易到难排（依据 web/src/se-rating.js 的 SE 技巧共识权重均值/区间，开发顺序见 LOGIC_FAMILY_TOOLS）：
        // 剩余（宫/行列/group剩余 ≈ 锁定候选 2.0）→ 数对（3.0–4.2，均 3.5）→ 鱼（4.0–5.6，均 4.8）→
        // 翼（4.2–6.4，均 4.9）→ 唯一解（4.6–5.6，均 5.0）→ 数链（4.4–7.0，均 5.5）→ 数环（6.5–7.0，均 6.8）→ ALS（>7.0，最难）。
        // ALS 键与「清空所选」仍固定排在最后；不传 family id 的旧调用保持原顺序。
        const TOOL_FAMILY_RANK = ['remainders', 'subsets', 'fish', 'wings', 'unique', 'chains', 'rings']
        const familyRank = (id) => { const i = TOOL_FAMILY_RANK.indexOf(String(id || '')); return i < 0 ? 99 : i }
        options = toolFamilies.slice().sort((a, b) => familyRank(a && a.id) - familyRank(b && b.id)).map((f) => toolOpt(f.label, f.id, 'family:' + f.id, () => onToolRun(f.id), f.hint || f.label, f.id))
        options.push(toolOpt('ALS', 'als', 'family:als', onToolAls, 'ALS（Almost Locked Set）XY-Wing：点它进入 ALS 构建（指定 A/B/C 三组即可自动补全 X/Y/Z/目标）；已有 ALS 标注时在此查看/显隐/清除；再点「逻辑」页签（F）回家族键', 'als'))
        options.push(option(h('span', { className: 'sb-tool-opt' }, toolIcon('clear'), h('span', { key: 'l' }, '清空所选')), 'tool:clear', undefined, toolSelCount === 0 && toolCellCount === 0, onToolClear, '清空已选格/候选（先选候选数或格，再点工具；数字键 0 / 退格、Escape 也可清空）'))
        // 续二十四 (2026-12-29 09:36 user): 手机端「清空所选」收窄到 1/3 行，右侧同一行显示极简命中策略
        //（X链 / Y翼 / 强链环…）；详细命中卡在下方（手机常要下滑）→ 点这个极简标签可平滑滚到详细卡。
        // 只有命中/成立/miss 等有结果时才可点；未运行显示「命中：—」占位（保持行布局稳定）。
        const COMPACT_TECH = {
          'XY-Wing': 'Y翼', 'XYZ-Wing': 'XYZ翼', 'W-Wing': 'W翼',
          'X翼（二阶鱼）': 'X翼', '水母（四阶鱼）': '水母', '带鳍 X翼': '带鳍X翼', '带鳍三剑鱼': '带鳍三剑鱼', '带鳍水母': '带鳍水母',
          '唯一矩形 1': 'UR1', '唯一矩形 2': 'UR2', '简单着色': '染色',
        }
        const trStatus = toolResult ? String(toolResult.status || '') : ''
        const trFromPreview = Boolean(toolResult && toolResult.fromPreview)
        const trRaw = toolResult && Array.isArray(toolResult.matchedNames) ? toolResult.matchedNames : []
        const trNames = trRaw.map((n) => COMPACT_TECH[n] || n)
        // 续二十五：极简只显示第一个策略名，多个时「X链+1」（完整名单在 title 与详细卡）。
        const trMore = trNames.length - Math.min(1, trNames.length)
        const trShort = trNames.slice(0, 1).join('') + (trMore > 0 ? '+' + trMore : '')
        const detailHint = '（详情可下滑查看结果卡，不会自动跳转）'
        const hitMini = (() => {
          // 续四十五（12-30 15:24 用户「UI 样式重新设计一下，让人知道『可以点击』以及『点过』了；取消跳转到下面的完整版介绍卡片，手机不需要跳转」）：
          // 预览 = 琥珀底「命中：X 执行 ▶」按钮；点过 = 绿色「已执行：X ✓」状态；其余状态均为纯状态标签，全部不再点击跳转/滚动。
          if (trStatus === 'preview') return { text: '命中：' + (trShort || String(toolResult && toolResult.headline || '')), kind: 'preview', title: '点一下直接执行删数（' + (trRaw.join('、') || '—') + '）；取消/详情见下方结果卡' }
          if (trStatus === 'hit' && trFromPreview) return { text: '已执行：' + (trShort || String(toolResult && toolResult.headline || '')) + ' ✓', kind: 'executed', title: '已执行并记入时间轴（' + (trRaw.join('、') || '—') + '）；可继续做题' + detailHint }
          if (trStatus === 'hit') return { text: '命中：' + (trShort || String(toolResult && toolResult.headline || '')), kind: 'hit', title: '命中已应用（' + (trRaw.join('、') || '—') + '）；可继续做题' + detailHint }
          if (trStatus === 'inert') return { text: '成立：' + (trShort || '无可排除'), kind: 'inert', title: '成立但无可排除：' + (trRaw.join('、') || '—') + '；可继续做题' + detailHint }
          if (trStatus === 'miss') return { text: '未命中' + (trShort ? '：' + trShort : ''), kind: 'miss', title: '所选组合未命中；可继续做题' + detailHint }
          if (trStatus === 'elsewhere') return { text: '不在所选' + (trShort ? '：' + trShort : ''), kind: 'elsewhere', title: '技巧在盘面别处成立（不在所选）；可继续做题' + detailHint }
          if (trStatus === 'need-selection') return { text: '先选候选/格', kind: 'need', title: '先点盘面候选数字或格子，再点逻辑键；可继续做题' + detailHint }
          if (trStatus === 'error') return { text: '出错', kind: 'error', title: '运行出错；可继续做题' + detailHint }
          return { text: '命中：—', kind: 'idle', title: '点「数对/数链/翼/鱼/剩余」后这里显示极简命中策略；数链预览时这里会变成「命中：X 执行 ▶」按钮，点一下直接删数；执行后显示「已执行：X ✓」' }
        })()
        // 续四十一（12-30 13:34）+ 续四十五（15:07/15:24）：
        // 预览中的「命中：X」= 真正的 <button> 执行按钮（琥珀底 + 独立「执行 ▶」徽标，点一下直接删数）；
        // 执行后变成「已执行：X ✓」绿色状态（非按钮、不跳转）；其它状态只是状态标签，点击/Enter 都不再滚动到下方详情卡——手机留在盘面继续做题。
        const miniIsExecute = hitMini.kind === 'preview'
        const runMini = (ev) => {
          ev && ev.preventDefault && ev.preventDefault()
          if (onToolExecute) onToolExecute()
        }
        const miniProps = {
          key: 'logic-hit-mini', 'data-sb-logic-hit-mini': '', 'data-sb-logic-hit-status': hitMini.kind, 'data-sb-logic-hit-names': trRaw.join(' '),
          title: hitMini.title, 'aria-label': hitMini.title,
          'data-sb-tool-execute': miniIsExecute ? 'mini' : undefined,
        }
        if (miniIsExecute) {
          options.push(h('button', Object.assign({}, miniProps, {
            type: 'button', className: 'logic-hit-mini logic-hit-exec', role: 'button',
            'aria-label': '执行：' + (trRaw.join('、') || hitMini.text.replace(/^命中：/, '')) + '（点一下直接执行删数）',
            onClick: runMini,
          }),
            h('span', { key: 'label', className: 'logic-hit-exec-label' }, hitMini.text),
            ' ',
            h('span', { key: 'go', className: 'logic-hit-exec-go', 'aria-hidden': 'true' }, '执行 ▶'),
          ))
        } else if (hitMini.kind === 'executed') {
          options.push(h('span', Object.assign({}, miniProps, {
            className: 'logic-hit-mini logic-hit-done', role: 'status', 'aria-live': 'polite', 'data-sb-logic-hit-executed': 'true',
          }), hitMini.text))
        } else {
          options.push(h('span', Object.assign({}, miniProps, { className: 'logic-hit-mini' }), hitMini.text))
        }
        note = '先点盘面候选数字或格子多选（默认都开多选，选多了也认），再点上面逻辑判断所选组合；只识别选区里成立的技巧，没识别到就报未命中（可手动删候选）；逻辑工具不是数独求解器、不替你解题/找下一步（求解器在「说明」/手机「更多」里单独入口）；数链=开口链（只删首尾两端都冲突的候选）；数环=X环/强链环/异数环；剩余=宫/行列/group 剩余；ALS 点「ALS」按选区自动推断，命中：ALS-XY-Wing 本身是执行按钮；数链预览时「命中：X 执行 ▶」是执行按钮，点它直接删数，执行后显示「已执行：X ✓」，不自动跳转下方详情卡（可自行下滑）；Escape 清空所选'
      } else if (mode === 'digit') {
        // 填数 = 假设 by default: every fill/clear is one unified-history node; the shared
        // 撤销 button (info row) / timeline nodes roll back; contradictions are flagged
        // (duplicate red rings) by the board renderer. No separate 假设 mode/按钮.
        // No cell selected → 1–9 (keys and these buttons) trigger/toggle 高亮 for that digit
        // (same shared highlight as the 高亮 tab; a filled cell selection keeps fill behaviour).
        options = Array.from({ length: 9 }, (_, i) => {
          const d = i + 1
          const on = highlightFallback ? highlightDigit === d : (multi ? cells.every((c) => editor.values[c] === d) : value === d)
          const title = selCount === 0
            ? '高亮数字 ' + d + '（未选格时 1–9 触发/切换高亮；选格后为填入）'
            : lockedSelection
              ? '高亮数字 ' + d + '（所选为给定格，不可改；点数字切换高亮）'
              : '填入 ' + d + '（自动记入时间轴；重复会自动标红，可撤销/回退）'
          return option(String(d), 'digit:' + d, on, false, () => { if (highlightFallback) onHighlight(d); else onAction({ type: 'fill', digit: d }) }, title)
        })
        options.push(clearButton('清除', 'digit:clear', !selected || !anyValue, () => onAction({ type: 'clearValue' }), '清除所选格的填数（数字键 0 / 退格；记入时间轴，可撤销）'))
      } else if (mode === 'candidate') {
        // 只删候选: when ON, selected-cell 1–9 only removes existing candidates; a
        // filled-only selection disables the digit buttons (no fill conversion), and
        // 清空 clears candidate marks only. No-selection digits remain highlight toggles.
        const emptyEditable = editableCells.some((c) => !hasVal(c))
        const candidateLocked = !lockedSelection && candidateDeleteOnly && selCount > 0 && !emptyEditable
        options = Array.from({ length: 9 }, (_, i) => {
          const d = i + 1
          const on = highlightFallback ? highlightDigit === d : (multi ? cells.every((c) => hasCands(c) && editor.candidates[c].indexOf(d) >= 0) : cands.indexOf(d) >= 0)
          const title = selCount === 0
            ? '高亮数字 ' + d + '（未选格时 1–9 触发/切换高亮；选格后为' + (candidateDeleteOnly ? '只删候选' : '切换候选') + '）'
            : lockedSelection
              ? '高亮数字 ' + d + '（所选为给定格，不可改；点数字切换高亮）'
              : candidateDeleteOnly
                ? '只删候选 ' + d + '（仅删除已有候选，不新增；所选格没有该候选则不变）'
                : '切换候选 ' + d
          return option(String(d), 'candidate:' + d, on, candidateLocked, () => { if (highlightFallback) onHighlight(d); else onAction(candidateDeleteOnly ? { type: 'candidate', digit: d, removeOnly: true } : { type: 'candidate', digit: d }) }, title)
        })
        const fillAllDisabled = Object.keys(editor.values || {}).length >= 81
        options.push(option('全标', 'candidate:fillAll', undefined, fillAllDisabled, onFillAllCandidates, fillAllDisabled ? '全标候选：盘面已填满' : '全标候选：给每个空格填上全部合法候选（排除' + (classic ? '同行/列/宫' : '同行/列/同色组') + '已填数字；覆盖原有候选标记；不选格也可用）'))
        const clearDisabled = candidateDeleteOnly ? (!selected || !anyCands) : (!selected || (!anyValue && !anyCands))
        options.push(clearButton('清空', 'candidate:clear', clearDisabled, () => onAction(candidateDeleteOnly ? { type: 'clearCandidates', candidatesOnly: true } : { type: 'clearCandidates' }), candidateDeleteOnly ? '只删候选开启时：清空只清所选格的候选标记，不动填数（数字键 0 / 退格）' : undefined))
        options.push(option('只删', 'candidate:deleteOnly', candidateDeleteOnly, false, onCandidateDeleteOnlyToggle, candidateDeleteOnly ? '只删候选已开启（点击关闭）：1–9 只删除已有候选、不会新增；清空只清候选；全标仍可补全；未选格时数字键仍为高亮' : '只删候选（开关）：开启后选格状态下 1–9 只删除已有候选、不会新增；清空只清候选、不动填数；全标仍可补全；未选格时数字键仍为高亮', { 'data-sb-candidate-delete-only': candidateDeleteOnly ? 'true' : 'false' }))
        if (candidateDeleteOnly) note = '只删候选已开启：1–9 只删除已有候选、不会新增；全标可补全；清空只清候选；未选格时 1–9 仍为高亮'
      } else if (mode === 'color') {
        if (colorOptions.length === 0) note = '这张卡没有可用的颜色'
        else {
          options = colorOptions.map((entry, ci) => {
            const on = multi ? cells.every((c) => colorOf(c) === entry.key) : colorLabel === entry.key
            return h('button', {
              key: 'opt:color:' + entry.key, type: 'button', 'data-sb-option': 'color:' + entry.key, 'aria-pressed': on,
              'aria-label': '填充颜色 ' + entry.name, ...(ci < 9 ? { 'aria-keyshortcuts': String(ci + 1) } : {}), title: '填充颜色 ' + entry.name + (ci < 9 ? '（数字键 ' + String(ci + 1) + '）' : ''), onClick: () => onAction({ type: 'color', label: entry.key }),
              style: sidebar
                ? { flex: large ? '1 1 0' : '0 0 auto', width: large ? undefined : '100%', minWidth: 0, maxWidth: large ? '40px' : 'none', height: rowOption + 'px', padding: 0, borderRadius: large ? '9px' : '10px', cursor: 'pointer', background: fillForTheme(entry.hex, dark), border: on ? '2.5px solid var(--sb-active-bg)' : '1px solid var(--sb-swatch-border)', boxSizing: 'border-box' }
                : { width: '26px', height: '26px', padding: 0, borderRadius: '8px', cursor: 'pointer', background: fillForTheme(entry.hex, dark), border: on ? '2.5px solid var(--sb-active-bg)' : '1px solid var(--sb-swatch-border)', boxSizing: 'border-box' },
            })
          })
          options.push(clearButton('无色', 'color:clear', colorLabel === '', () => onAction({ type: 'color', label: '' }), '无色（数字键 0 / 退格）'))
          note = '着色：数字键 1–9 选色、0 无色；选格后按数字或点色块（多选同色；给定也可着色）'
        }
      } else if (mode === 'link') {
        const kindLabel = linkKind === 'strong' ? '强链' : linkKind === 'weak' ? '弱链' : '自动'
        options = [
          option('强链', 'linkkind:strong', linkKind === 'strong', false, () => onLinkKind('strong'), '强链（实线蓝；数字键 1）：同格只有 2 个候选的格，或同数字在共享行/列/宫中恰好 2 个位置'),
          option('弱链', 'linkkind:weak', linkKind === 'weak', false, () => onLinkKind('weak'), '弱链（虚线橙；数字键 2）：同格任意两个候选，或同数字互为 peer'),
          option('自动', 'linkkind:auto', linkKind === 'auto', false, () => onLinkKind('auto'), '自动判定（数字键 3）：同格 2 候选/共轭 → 强链；同格/互见 → 弱链'),
          option(linksHidden ? '显示' : '隐藏', 'link:hide', linksHidden, linkCount === 0 && !linksHidden, () => onToggleLinksHidden(), linksHidden ? '显示全部链（数字键 4；链数据保留；也可直接点候选继续连链）' : '隐藏全部链（数字键 4；只隐藏显示，链数据保留；点「显示」恢复）'),
          clearButton('清除', 'link:clear', linkCount === 0 && !linkFrom, () => onClearLinks(), '清除全部链（数字键 5 / 0）；回退一条链用「撤销」（数字键 6 / 信息行撤销 Z）'),
          clearButton('撤销', 'link:undo', !linkCanUndo, () => onUndoLink(), '撤销（数字键 6；与信息行「撤销」/ Z 共用统一历史）：回退最后一条链或恢复清除前的链，操作记入时间轴；仅选了起点/分组草稿时取消它'),
          option(linkGrouped ? '分组' + (groupDraftCount > 0 ? ' ' + String(groupDraftCount) : '') : '分组', 'link:grouped', linkGrouped, false, () => onLinkGroupedToggle(),
            linkGrouped
              ? (groupDraftCount >= 2
                ? '分组中（' + String(groupDraftCount) + ' 个同数字候选）：再点「分组」提交为链端点（有起点则连链；无起点则成为分组起点）；点候选可加入/移出；Escape 取消'
                : '分组中：点同数字候选加入分组（至少 2 个）；再点「分组」提交为链端点或退出；Escape 取消')
              : '分组（Grouped，数字键 7）：开启后点同数字候选组成一组（如 r1c4:3 + r1c5:3），再点「分组」提交为链端点；可 单↔组 / 组↔组，用于 Grouped X-Chain（超X链）',
            { 'data-sb-link-grouped': linkGrouped ? 'true' : 'false', 'data-sb-group-draft-count': String(groupDraftCount) }),
        ]
        const fromLabel = linkFrom ? linkEndpointLabel(linkFrom) : ''
        note = linksHidden
          ? '链：已隐藏 ' + String(linkCount) + ' 条（点「显示」恢复；仍可点候选连链或清除；回退用「撤销」）'
          : linkGrouped
            ? '分组中' + (groupDraftCount > 0 ? '（' + String(groupDraftCount) + ' 个）' : '') + '：点同数字候选加入/移出；再点「分组」' + (groupDraftCount >= 2 ? '提交为链端点' : '退出/提交') + (linkFrom ? '（起点 ' + fromLabel + '）' : '') + '；Escape 取消'
            : linkFrom
              ? '链：起点 ' + fromLabel + ' → 再点一个候选（当前 ' + kindLabel + '；再点起点取消；要点「分组」可连分组端点）'
              : linkKind === 'auto'
                ? '链：点两个候选；自动=同格 2 候选/共轭→强链(实线蓝)，同格/互见→弱链(虚线橙)；短链自动画弧；「分组」= 同数字候选分组端点（超X链）；「隐藏」不改链数据；回退用「撤销」'
                : '链：点两个候选连' + kindLabel + (linkKind === 'strong' ? '（实线蓝：同格 2 候选或同数字共轭）' : '（虚线橙：同格或同数字互见）') + '；短链自动画弧；「分组」= 同数字候选分组端点（超X链）；「隐藏」不改链数据；回退用「撤销」'
        note += '；数字键 1 强链 2 弱链 3 自动 4 隐藏 5 清除 6 撤销 7 分组'
      } else if (mode === 'candcolor') {
        options = colorOptions.map((entry, ci) => {
          const on = candBrush === entry.name
          return h('button', {
            key: 'opt:candcolor:' + entry.key, type: 'button', 'data-sb-option': 'candcolor:' + entry.name, 'data-sb-color-key': entry.key,
            'aria-pressed': on, 'aria-label': '候选色 ' + entry.name, ...(ci < 9 ? { 'aria-keyshortcuts': String(ci + 1) } : {}), title: '用 ' + entry.name + ' 给候选数着色' + (ci < 9 ? '（数字键 ' + String(ci + 1) + '）' : ''),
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
        options.push(clearButton('清除', 'candcolor:clear', candClearableCount === 0, () => onClearCandColors(), '清除候选色（数字键 0；只清非白候选色，双值白框/双色网保留）'))
        const clearScope = '；清除只清候选色（双值白框/双色网保留）'
        const twoSuffix = twoNetCount > 0 ? '；双色网 ' + String(twoNetCount) + ' 个不受影响（显示/隐藏点颜色对，删起点再点该候选）' : ''
        note = (biLocalActive
          ? (biLocalAuto
            ? '候选色：双值格自动白色背景方框已开（随盘面自动更新；' + String(candColorCount) + ' 个候选色；已有其它候选色保留未覆盖）；再点「双值」关闭自动并移除白框'
            : '候选色：双值格白色背景方框已开（' + String(candColorCount) + ' 个候选色；已有其它候选色保留未覆盖）；再点「双值」取消白框')
          : '候选色：当前 ' + (CAND_COLOR_CN[candBrush] || candBrush) + '；点候选数着色（背景色小方框），同色再点取消；点色块换色；双值=多选旁「双值」按钮（自动白框，不覆盖已有其它候选色，快捷键 X）；双色=「双色」页签（多组预设颜色对+候选数起点；网内覆盖、网外保留）') + clearScope + twoSuffix
        note += '；数字键 1–9 选色、0 清除'
      } else if (mode === 'two') {
        // Dedicated 双色 tool: 4 preset colour pairs; each pair has a SELECTED state
        // (twoPair = pair used for candidate taps) and its own shown/hidden state.
        // 2026-12-26 用户要求「先选中」优先于「隐藏」：clicking an UNSELECTED pair first
        // selects it (keeping a shown net shown / re-showing a hidden one); only clicking the
        // SELECTED shown pair hides it and clears the selection (start kept). No 清除 button:
        // hide a net via its selected pair, or click its start candidate again to cancel it.
        const layerById = {}
        for (const layer of twoLayers) { if (layer && layer.preset) layerById[layer.preset.id] = layer }
        options = TWO_COLOR_PRESETS.map((preset, presetIndex) => {
          const layer = layerById[preset.id] || null
          const start = layer && layer.start ? layer.start : ''
          const selected = twoPair === preset.id
          const hidden = twoHidden.indexOf(preset.id) >= 0
          const on = Boolean(start) && !hidden
          const nodes = layer && Array.isArray(layer.nodes) ? layer.nodes.length : 0
          const valid = Boolean(layer && layer.active)
          const title = '预设颜色对 ' + preset.label + '（数字键 ' + String(presetIndex + 1) + '；A=' + preset.aName + '（深底白字）/ B=' + preset.bName + '（浅底深字））：'
            + (on
              ? (selected
                ? '已选中并显示中，起点 ' + start + (valid ? '（' + String(nodes) + ' 个候选）' : '（当前无强关系）') + '；再点此隐藏（起点保留）'
                : '显示中，起点 ' + start + (valid ? '（' + String(nodes) + ' 个候选）' : '（当前无强关系）') + '；点此先选中它（选中后再点才隐藏）')
              : start ? '已隐藏，起点 ' + start + ' 保留；点此重新显示并选中，再点候选可换起点'
                : '未设起点；点此选中，再点盘面候选数设为起点')
          const style = sidebar
            ? { flex: large ? '1 1 0' : '0 0 auto', width: large ? undefined : '100%', minWidth: 0, height: rowOption + 'px', padding: '2px 5px', borderRadius: large ? '9px' : '10px', fontSize: large ? '12px' : '11px', fontWeight: 700, lineHeight: 1.15, textAlign: 'center', background: selected ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: selected ? 'var(--sb-active-text)' : (on ? 'var(--sb-chip-text)' : 'var(--sb-control-text)'), border: '1px solid ' + (selected ? 'var(--sb-active-bg)' : (on ? 'var(--sb-chip-border)' : 'var(--sb-control-border)')), boxShadow: !selected && on ? 'inset 0 0 0 1px var(--sb-chip-border)' : undefined, opacity: on || selected ? 1 : 0.72, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', overflow: 'hidden', boxSizing: 'border-box', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
            : { minWidth: '86px', padding: '4px 8px', borderRadius: '8px', fontSize: '12px', fontWeight: 650, lineHeight: 1.2, background: selected ? 'var(--sb-active-bg)' : 'var(--sb-control-bg)', color: selected ? 'var(--sb-active-text)' : (on ? 'var(--sb-chip-text)' : 'var(--sb-control-text)'), border: '1px solid ' + (selected ? 'var(--sb-active-bg)' : (on ? 'var(--sb-chip-border)' : 'var(--sb-control-border)')), boxShadow: !selected && on ? 'inset 0 0 0 1px var(--sb-chip-border)' : undefined, opacity: on || selected ? 1 : 0.72, display: 'inline-flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1px', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
          const swatch = (color) => {
            const info = twoColorInfo(color)
            const fill = info ? info.fill : fillForTheme(SOFT[color], dark)
            return h('span', { key: 'sw:' + color, style: { width: '12px', height: '12px', borderRadius: '3px', background: fill, border: '1px solid var(--sb-swatch-border)', display: 'inline-block', flex: '0 0 12px', boxSizing: 'border-box' } })
          }
          return h('button', {
            key: 'two-pair:' + preset.id, type: 'button', 'data-sb-option': 'two:pair:' + preset.id, 'data-sb-two-preset': preset.id,
            'data-sb-two-start': start, 'data-sb-two-hidden': hidden ? 'true' : 'false', 'data-sb-two-active': selected ? 'true' : 'false', 'aria-pressed': on, 'aria-keyshortcuts': String(presetIndex + 1), title, onClick: () => onTwoPair(preset.id), style,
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
        const hiddenNote = hiddenCount > 0 ? '；已隐藏 ' + String(hiddenCount) + ' 个颜色对（点颜色对显示并选中，起点保留）' : ''
        if (selLayer && selLayer.start && twoHidden.indexOf(selLayer.preset.id) < 0) {
          const preset = selLayer.preset
          if (selLayer.active) {
            let aCount = 0
            let bCount = 0
            for (const node of selLayer.nodes) { if (selLayer.colors.get(node) === preset.a) aCount += 1; else bCount += 1 }
            note = '双色 · ' + preset.label + '：起点 ' + selLayer.start + '（' + preset.aName + ' ' + String(aCount) + ' / ' + preset.bName + ' ' + String(bCount) + ' 个候选' + conflictNote + '）；点盘面候选数可换起点；再点同候选取消该网；再点该颜色对才隐藏（隐藏保留起点；点其它颜色对先选中它）' + hiddenNote + overlapNote
          } else {
            note = '双色 · ' + preset.label + '：起点 ' + selLayer.start + ' 当前不在强关系网中（候选被填/删，或不再有同格 2 候选 / 同数字共轭对）；网络暂不显示，候选恢复后自动回来；点其它候选重设，或再点 ' + selLayer.start + ' 取消该网；再点该颜色对才隐藏' + hiddenNote + overlapNote
          }
        } else if (selLayer) {
          note = '双色 · ' + selLayer.preset.label + '：未设起点；点盘面候选数（如 r1c2:4）设为起点（需同格恰 2 候选，或同一数字在行/列/宫恰 2 格候选）；设起点后再点该颜色对可隐藏；点其它颜色对会先选中它；盘面变化自动重算' + hiddenNote + overlapNote
        } else {
          note = '双色：' + String(TWO_COLOR_PRESETS.length) + ' 个预设颜色对，各配 1 个候选数起点；点未选中的颜色对先选中它（网已显示则保持显示、已隐藏则重新显示）；再点已选中且显示中的颜色对才隐藏（隐藏保留起点）；未设起点的选中后再点盘面候选数设起点；多个颜色对可同时显示多张网；盘面变化自动重算；再点同候选取消该网' + hiddenNote + overlapNote
        }
        note += '；数字键 1–' + String(TWO_COLOR_PRESETS.length) + ' 选颜色对（' + TWO_COLOR_PRESETS.map((preset, i) => String(i + 1) + ' ' + preset.label).join(' ') + '）'
      } else if (mode === 'als') {
        // Classic ALS tab: with no ALS marks yet (or while builder state is open) it is
        // the builder: pick A/B/C groups → auto-complete digits/X/Y/Z/targets. With marks
        // and no draft it keeps the original view controls (hide/show + A/B/C/X/Y/Z/target + 清除).
        const alsBuilder = alsBuildOn || alsCount === 0
        if (alsBuilder) {
          const bInfo = {}
          for (const gid of ALS_GROUP_IDS) bInfo[gid] = alsBuildGroupInfo(editor, alsBuildGroups[gid] || [])
          const allEmpty = ALS_GROUP_IDS.every((gid) => bInfo[gid].count === 0)
          // 续三十：有选区时也可直接点「生成/推断」——不手动分组，按选中的格/候选自动推断 A/B/C；
          // 三组都手动选好时照旧按组生成。无选区且未分组时保持禁用。
          const hasSel = Boolean(props.alsHasSelection)
          const manualReady = ALS_GROUP_IDS.every((gid) => bInfo[gid].count > 0)
          const generateDisabled = !manualReady && !hasSel
          const genLabel = hasSel && !manualReady ? '推断' : '生成'
          options = [
            ...ALS_GROUP_IDS.map((gid, gi) => option(gid + ' 组', 'als:group:' + gid, alsBuildActive === gid, false, () => onAlsBuildGroup(gid),
              '把接下来点击的盘面空格加入/移出 ' + gid + ' 组（数字键 ' + String(gi + 1) + '）；A/B/C 三组互不重叠；当前 ' + gid + ' 组 ' + String(bInfo[gid].count) + ' 格 / ' + String(bInfo[gid].candidateCount) + ' 候选' + (bInfo[gid].count ? (bInfo[gid].valid ? ' ✓ ALS' : '（还不是 ALS：需要 N+1=' + String(bInfo[gid].count + 1) + ' 个候选）') : ''))),
            option(genLabel, 'als:generate', false, generateDisabled, () => onAlsBuildGenerate(), generateDisabled
              ? '自动补全并画出（数字键 4）：先选盘面候选/格（按选区自动推断 A/B/C），或手动把 A/B/C 三组都选上格（点「A 组/B 组/C 组」换当前组，再点盘面空格）'
              : hasSel && !manualReady
                ? '按当前选区自动推断并画出 ALS XY-Wing（数字键 4）：把所选格/候选分成 A/B/C 三组 ALS，自动推导受限公共候选 X/Y、Z、目标格与删数；不改候选/填数'
                : '自动补全并画出 ALS XY-Wing（数字键 4）：digits = 各组候选并集；自动推导受限公共候选 X/Y、Z、目标格与删数；不改候选/填数'),
            option('执行', 'als:execute', false, alsCount === 0, () => onAlsExecute(), alsCount === 0
              ? '执行 ALS 删数：先生成/推断出 ALS 标注后才能执行'
              : '执行 ALS 删数：把当前 ALS 标注的目标候选真正删掉（一步记入统一时间轴，可撤销）；保留 ALS 标注（已删目标显示红色删除线/幽灵）'),
            option('清空', 'als:clearDraft', false, allEmpty, () => onAlsBuildClear(), '清空 A/B/C 三组已选格（数字键 5 / 0）'),
            option('取消', 'als:cancelBuild', false, false, () => onAlsBuildCancel(), '取消构建并回到默认工具（数字键 6；Escape 同）'),
          ]
          note = allEmpty
            ? 'ALS 构建：选好盘面候选/格后点「推断」(4) 自动推断 A/B/C；或点「A/B/C 组」(1/2/3) 手动选组、再点「生成」(4) 自动补全 digits、X/Y、Z、目标与删数；「清空」(5)「取消」(6)'
            : 'ALS 构建：当前 ' + alsBuildActive + ' 组 · ' + ALS_GROUP_IDS.map((gid) => gid + ' ' + String(bInfo[gid].count) + ' 格/' + String(bInfo[gid].candidateCount) + ' 候' + (bInfo[gid].count ? (bInfo[gid].valid ? '✓' : '✗') : '')).join(' ') + '；点盘面空格加入/移出当前组；「生成」(4) 自动补全 X/Y/Z/目标；「清空」(5)「取消」(6)'
        } else {
        // 续四十一/四十二（12-30 13:34/13:36 用户「ALS 也不需要子菜单了，也就是『命中：ALSxxx』然后本身就是按钮，按一下就执行」）：
        // ALS 查看态不再有 隐藏/A/B/C/X/Y/Z/目标/执行/清除 子菜单——只留一个「命中：ALS-XY-Wing」按钮，点一下直接执行删数；
        // 执行/撤销后标注清除（撤销优先取消这次识别/执行）；不再保留 ghost / 分层开关。
        const alsFirst = (props.editor && Array.isArray(props.editor.als) && props.editor.als[0]) || null
        const alsHitName = alsFirst && alsFirst.type === 'als-xy-wing' ? 'ALS-XY-Wing' : 'ALS'
        options = [
          option('命中：' + alsHitName, 'als:execute', false, alsCount === 0, () => onAlsExecute(),
            '点一下执行 ' + alsHitName + ' 删数：把当前 ALS 标注的目标候选真正删掉（一步记入统一时间轴，可撤销）；执行或撤销后标注清除'),
        ]
        note = 'ALS：命中：' + alsHitName + ' —— 直接点「命中：' + alsHitName + '」执行删数（一步记入时间轴，可撤销）；执行/撤销后工具标注自动清除'
        }
      } else if (mode === 'highlight') {
        options = Array.from({ length: 9 }, (_, i) => {
          const d = i + 1
          return option(String(d), 'highlight:' + d, highlightDigit === d, false, () => onHighlight(d), '高亮数字 ' + d + ' 的所有填数与候选（数字键 ' + d + '；再点取消）')
        })
        options.push(option('XY', 'highlight:xy', highlightDigit === 'xy', false, () => onHighlight('xy'), '高亮候选数只剩两个的格子（XY / 双候选格；快捷键 Y）；再点取消；双值格白框在 多选旁「双值」按钮（快捷键 X）'))
        options.push(clearButton('清除', 'highlight:clear', highlightDigit === 0, () => onHighlight(0), '清除高亮与选区（数字键 0 / 退格；高亮页签内快捷键 Y 开关 XY）'))
        note = highlightDigit === 'xy'
          ? 'XY：高亮所有候选数只剩两个的格子（XY）；再点 XY 或清除取消；点已填数字格会切到该数字高亮（双值格白框在 多选旁「双值」按钮 / B）'
          : highlightDigit
            ? '高亮数字 ' + String(highlightDigit) + '：所有填数=它、或候选含它的格标亮；再点该数字或清除取消；选空格/多选保持高亮'
            : '高亮：点 1–9 高亮该数字；XY 高亮候选只剩两个的格（快捷键 Y）；选空格/多选保持高亮；点已填格 = 点对应数字高亮（共用一个状态）；清除/0 取消；双值格白框在 多选旁「双值」按钮（快捷键 X）'
        note += '；数字键 1–9 同点数字、X=XY、0/退格=清除'
      } else if (mode === 'border') {
        options = [['up', '上'], ['right', '右'], ['down', '下'], ['left', '左']].map(([side, label], bi) => {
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
          return option(label, 'border:' + side, active, disabled, () => onAction({ type: 'border', side }), '数字键 ' + (bi + 1) + ' · ' + (disabled ? '这个方向没有相邻格' : '切换与' + label + '侧相邻格的边界（当前' + (active ? '有' : '无') + '）'))
        })
        note = '选一格，再点方向切换该侧的边界；数字键 1 上 2 右 3 下 4 左'
      }

      const multiBtn = h('button', {
        key: 'multi', type: 'button', 'data-sb-multi-toggle': '', 'aria-keyshortcuts': 'V', 'aria-pressed': multiOn, title: '多选（快捷键 V）：开启后点格勾选/取消，按住拖动逐格加选（不再拉矩形）；Escape 退出',
        onClick: onMultiToggle,
        style: Object.assign({}, PILL, {
          position: 'relative', height: sidebar ? rowInfo + 'px' : undefined, padding: sidebar ? (large ? '0 13px 0 7px' : '0 9px 0 4px') : '3px 10px 3px 5px', fontSize: sidebar ? (large ? '12px' : '11px') : '11px', fontWeight: 600, lineHeight: sidebar ? 1 : 1.5, flex: '0 0 auto', cursor: 'pointer',
          border: '1px solid ' + (multiOn ? 'var(--sb-chip-border)' : 'var(--sb-toolbar-border)'), background: multiOn ? 'var(--sb-chip-bg)' : 'var(--sb-control-bg)', color: multiOn ? 'var(--sb-chip-text)' : 'var(--sb-chip-text)',
        }),
      }, '多选', keyBadge('V', 'data-sb-quick-key'))
      // Shared 撤销 button: ONE undo for every tool (all edits go to the unified history).
      // Takes the old 假设 button's spot immediately before 双值 in the info/tabs row; key Z.
      const undoBtn = h('button', {
        key: 'undo', type: 'button', 'data-sb-undo': '', 'data-sb-undo-disabled': undoDisabled ? 'true' : 'false', 'aria-keyshortcuts': 'Z',
        disabled: undoDisabled,
        title: '撤销（快捷键 Z）：统一历史记录回退一步（所有操作共用同一条时间轴；时间轴节点可回跳/再点前进；新操作从旧节点开始会截断后面的节点）',
        onClick: onUndo,
        style: Object.assign({}, PILL, {
          position: 'relative', height: sidebar ? rowInfo + 'px' : undefined, padding: sidebar ? (large ? '0 13px 0 7px' : '0 9px 0 4px') : '3px 10px 3px 5px', fontSize: sidebar ? (large ? '12px' : '11px') : '11px', fontWeight: 600, lineHeight: sidebar ? 1 : 1.5, flex: '0 0 auto', cursor: undoDisabled ? 'default' : 'pointer', opacity: undoDisabled ? 0.42 : 1,
          border: '1px solid var(--sb-toolbar-border)', background: 'var(--sb-control-bg)', color: 'var(--sb-chip-text)',
        }),
      }, '撤销', keyBadge('Z', 'data-sb-quick-key'))
      // 双值 quick toggle lives next to 多选 in the info/tabs row (always visible, any tool);
      // K options are now 9 swatches + 双色 + 清除 = 11 (compact 6×2 grid / large 1 row unchanged).
      const biLocalBtn = h('button', {
        key: 'bilocal', type: 'button', 'data-sb-bilocal-toggle': '', 'data-sb-bilocal-auto': biLocalAuto ? 'true' : 'false', 'aria-keyshortcuts': 'X',
        'aria-pressed': Boolean(biLocalActive),
        title: '双值格自动白框（快捷键 X）：同一数字在行/列/宫恰 2 格候选 → 未着色的候选加白色背景方框；随盘面自动更新；已有其它候选色保留不覆盖；再点关闭自动并移除白框',
        onClick: onBiLocalColor,
        style: Object.assign({}, PILL, {
          position: 'relative', height: sidebar ? rowInfo + 'px' : undefined, padding: sidebar ? (large ? '0 13px 0 7px' : '0 9px 0 4px') : '3px 10px 3px 5px', fontSize: sidebar ? (large ? '12px' : '11px') : '11px', fontWeight: 600, lineHeight: sidebar ? 1 : 1.5, flex: '0 0 auto', cursor: 'pointer',
          border: '1px solid ' + (biLocalActive ? 'var(--sb-chip-border)' : 'var(--sb-toolbar-border)'), background: biLocalActive ? 'var(--sb-chip-bg)' : 'var(--sb-control-bg)', color: biLocalActive ? 'var(--sb-chip-text)' : 'var(--sb-chip-text)',
        }),
      }, '双值', keyBadge('X', 'data-sb-quick-key'))
      // 自动1 quick toggle: sits right after 双值 (before 多选). While on, a cell whose
      // remaining candidates are exactly 1 digit is filled automatically, and on classic
      // a digit with only ONE legal marked position left in a box/row/column (hidden
      // single) is filled too (cascading; conflict notes are skipped).
      const autoSingleBtn = h('button', {
        key: 'autosingle', type: 'button', 'data-sb-autosingle-toggle': '', 'data-sb-autosingle': autoSingle ? 'true' : 'false', 'aria-keyshortcuts': 'C',
        'aria-pressed': autoSingle,
        title: '自动1（快捷键 C）：格子只剩 1 个候选 → 自动填入；经典盘同一宫/行/列里某数字只剩 1 个可填位置（区块唯一位置）→ 也自动填入；连续推导到稳定；以当前候选标记为准（可先全标候选）；与已填数字冲突的旧候选跳过；自动清同行/列/宫/同色组该数字候选；再点关闭',
        onClick: onAutoSingleToggle,
        style: Object.assign({}, PILL, {
          position: 'relative', height: sidebar ? rowInfo + 'px' : undefined, padding: sidebar ? (large ? '0 13px 0 7px' : '0 9px 0 4px') : '3px 10px 3px 5px', fontSize: sidebar ? (large ? '12px' : '11px') : '11px', fontWeight: 600, lineHeight: sidebar ? 1 : 1.5, flex: '0 0 auto', cursor: 'pointer',
          border: '1px solid ' + (autoSingle ? 'var(--sb-chip-border)' : 'var(--sb-toolbar-border)'), background: autoSingle ? 'var(--sb-chip-bg)' : 'var(--sb-control-bg)', color: autoSingle ? 'var(--sb-chip-text)' : 'var(--sb-chip-text)',
        }),
      }, '自动1', keyBadge('C', 'data-sb-quick-key'))
      // 双色 has its own toolbar tab (T); the info row carries 双值 + 自动1 + 多选 + 重做.
      // QA 2026-12-27: the shared highlight stays on when an empty cell is selected in
      // 填数/候选 mode, but the digit buttons then mean fill/candidate (no pressed state) —
      // name the active highlight number in the note row so the board tint has a visible source.
      const highlightCue = typeof highlightDigit === 'number' && highlightDigit > 0 && selCount > 0 && !highlightFallback && (mode === 'digit' || mode === 'candidate')
        ? '；盘面仍高亮数字 ' + String(highlightDigit) + '（选中格时 1–9 用于' + (mode === 'digit' ? '填入' : '候选') + '；点已填格或「清除」可改高亮）'
        : ''
      const toolbarBox = { marginTop: sidebar ? '6px' : '8px', padding: '7px 8px', borderRadius: '10px', background: 'var(--sb-toolbar-bg)', border: '1px solid var(--sb-toolbar-border)', fontFamily: 'inherit', color: TEXT_PRIMARY, minWidth: 0, boxSizing: 'border-box' }
      // 2026-12-27 late: the shortcut hint was declared only inside the sidebar branch while
      // the chat-card / pinned toolbar's note row also reads it (`noteRowText` with
      // highlightCue) → ReferenceError `hint is not defined` unmounted the card in
      // 填数/候选 mode when a filled editable cell was selected while a 高亮 was active
      // (ui-check classic caught it: figure vanished after clicking r1c2 in 候选). Declare
      // it once for BOTH layouts.
      // 续十四 (2026-12-28 下午 user: 「工具快捷键设计成 QWER 和 ASDF 因为它们在键盘相同区域，方便按」):
      // Q/W/E/R = 填数/候选/着色·颜色/高亮 · A/S/D/F = 链/候选色/双色/ALS · T = 边界（混沌）. 
      const hint = '快捷键 Q/W/E/R/A/S/D/F 切页签' + (classic ? '' : ' · T 边界') + ' · Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做' + (selected ? ' · 1–9 等同点选数字' : '')
      const toolbarProps = { key: 'toolbar', 'data-sb-toolbar': '', role: 'toolbar', 'aria-label': '盘面编辑工具' }
      if (sidebar) {
        const optionCols = options ? (mode === 'tools' ? 3 : (options.length <= 4 ? 2 : options.length > 10 ? 6 : 5)) : 0
        const optionRow = h('div', {
          key: 'options', 'data-sb-options': '', 'data-sb-options-cols': String(optionCols), 'data-sb-options-mode': mode,
          style: large
            ? { display: 'flex', flexWrap: 'nowrap', alignItems: 'center', overflow: 'hidden', height: optionAreaH + 'px', gap: '5px', minWidth: 0 }
            : { display: options ? 'grid' : 'flex', gridTemplateColumns: options ? 'repeat(' + optionCols + ', minmax(0, 1fr))' : undefined, gridAutoRows: rowOption + 'px', alignContent: 'start', alignItems: 'center', justifyItems: 'stretch', overflow: 'hidden', height: optionAreaH + 'px', gap: '6px 4px', minWidth: 0 },
        }, options || h('span', { 'data-sb-tool-hint': '', style: { display: 'flex', alignItems: 'center', width: '100%', height: optionAreaH + 'px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: large ? '13px' : '12.5px', lineHeight: 1.35, color: TEXT_SECONDARY } }, note))
        const tabsRow = h('div', { key: 'tabs', 'data-sb-tabs': '', style: { display: 'flex', flexWrap: 'nowrap', alignItems: 'center', overflow: 'hidden', height: rowTabs + 'px', marginTop: '6px', gap: '4px' } }, tabs)
        const infoRow = h('div', { key: 'info', 'data-sb-toolbar-info': '', style: { display: 'flex', alignItems: 'center', overflow: 'hidden', height: rowInfo + 'px', marginTop: '6px', gap: '6px' } },
          h('span', { key: 'selected', 'data-sb-selected': selected || '', 'data-sb-selected-count': String(selCount), 'data-sb-multi-selection': (multi || Boolean(props.multiMode)) ? 'true' : 'false', style: { flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: large ? '12.5px' : '11.5px', color: TEXT_SECONDARY, fontVariantNumeric: 'tabular-nums' } }, selectedText), undoBtn, biLocalBtn, autoSingleBtn, multiBtn, reset)
        const fb = tagFeedback && tagFeedback.text ? tagFeedback : null
        const noteText = fb ? '' : (options ? ((note || hint) + highlightCue) : hint)
        const noteRow = h('div', { key: 'note', 'data-sb-toolbar-note': '', style: { height: rowNote + 'px', marginTop: '4px', fontSize: large ? '12px' : '11px', lineHeight: rowNote + 'px', color: TEXT_SECONDARY, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
          h('span', { key: 'tag-feedback', 'data-sb-tag-feedback': '', role: 'status', 'aria-live': 'polite', style: fb ? { color: fb.ok ? 'var(--sb-feedback-ok)' : 'var(--sb-feedback-err)', fontWeight: 600 } : { display: 'none' } }, fb ? fb.text : ''),
          fb ? null : noteText)
        return h('div', Object.assign({}, toolbarProps, { 'data-sb-toolbar-layout': 'sidebar', 'data-sb-toolbar-size': large ? 'large' : 'small', 'data-sb-active-tool': mode, style: Object.assign({}, toolbarBox, { flex: '0 0 auto' }) }), optionRow, tabsRow, infoRow, noteRow)
      }

      const optionsRow = h('div', Object.assign({ key: 'options', 'data-sb-options': '', style: options ? { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px' } : { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px', fontSize: '11.5px', color: TEXT_SECONDARY } }, options ? {} : { 'data-sb-tool-hint': '' }), options || h('span', null, note))
      const tabsRow = h('div', { key: 'tabs', 'data-sb-tabs': '', style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px', marginTop: '6px' } },
        tabs,
        h('span', { key: 'selected', 'data-sb-selected': selected || '', 'data-sb-selected-count': String(selCount), 'data-sb-multi-selection': (multi || Boolean(props.multiMode)) ? 'true' : 'false', style: { marginLeft: 'auto', fontSize: '11.5px', color: TEXT_SECONDARY, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' } }, selectedText),
        undoBtn,
        biLocalBtn,
        autoSingleBtn,
        multiBtn,
        reset)
      const noteRowText = highlightCue ? ((note || hint) + highlightCue) : note
      return h('div', Object.assign({}, toolbarProps, { style: toolbarBox }), optionsRow, tabsRow, (note !== '' || (highlightCue && options)) && options ? h('div', { key: 'note', 'data-sb-toolbar-note': '', style: { marginTop: '5px', fontSize: '11px', color: TEXT_SECONDARY, lineHeight: 1.4 } }, noteRowText) : null)
    }

    /* ===== src/76-logic-tools.js — 逻辑工具（续十八→续十九）：工具键定义 + 结果卡片 ===== */
    // 2026-12-28 晚（续十八→续十九）用户：
    //   「工具现在下面分了很多栏，是因为工具太多了…就数链、ALS、数对这仨吧…『鱼』这个工具，不管带不带
    //     鱼鳍，都包含在这个按键里」（19:06–19:09）
    //   「都不用『更多』，你就是这几个键。之前其他工具是放数字啊、颜色啊，咱们就放这几个子工具」（19:10）
    //   「怎么爽怎么来…手工标注那些都是无聊的东西」（19:11）
    // ⇒ 网页的工具页签只剩 5 个主键：数对 / 数链 / 翼 / 鱼 / ALS（+ 清空所选），排在原来数字键的 3 列
    //   网格里（75-render-ui.js 的 options 区）；不再有下面的 9 组 18 按钮面板、也没有「更多」。
    //   点一下 = 跑该家族的全部检测器（lib/logic-tools.mjs 的 LOGIC_FAMILY_TOOLS：数对/数链/翼/鱼，
    //   自动判断命中哪一种并一起应用）；ALS = 进入 ALS 构建 / 查看清除（ALS 是工具页签里的第 5 个键）。
    //   运行后只在工具条下方显示一张结果卡片（LogicResultView：命中/未命中 + 具体技巧 + 说明 + 可撤销）。
    // 续二十 (2026-12-28 20:14 user): 「测试页里 "ALS" 去掉，然后 "工具"放到 "ALS"的位置，快捷键还是F」
    //   ⇒ 工具页签排到最后（原 ALS 的位置），快捷键 F；ALS 不再是独立页签（仍在工具页签里点开）。
    const LOGIC_TOOL_DEF = ['tools', '逻辑', 'F']

    /** Compact result card under the toolbar — only rendered after a tool run. */
    function LogicResultView(props) {
      const result = props && props.result && typeof props.result === 'object' ? props.result : null
      if (!result) return null
      const status = String(result.status || '')
      const hit = status === 'hit'
      const preview = status === 'preview'
      const bad = status === 'miss' || status === 'elsewhere' || status === 'error'
      const whys = Array.isArray(result.whys) ? result.whys : []
      const names = Array.isArray(result.matchedNames) ? result.matchedNames : []
      // 续二十 (20:55 user): the aggregated button recognises the fine-grained technique(s)
      // (显性/隐性数对, X链, 摩天楼, XY-Wing, 三剑鱼, 带鳍 X翼 …) — show THAT as the primary
      // title of the result card; the family/button name (数对/数链/翼/鱼) becomes a small tag.
      const strategy = names.join('、')
      const family = String(result.label || '')
      const accent = hit ? '#177a4c' : preview ? '#8a5a00' : bad ? 'var(--sb-feedback-err)' : 'var(--sb-muted)'
      const tint = hit ? 'rgba(23,122,76,.07)' : preview ? 'rgba(202,138,4,.09)' : bad ? 'rgba(178,58,48,.07)' : 'var(--sb-toolbar-bg)'
      const border = hit ? 'rgba(23,122,76,.30)' : preview ? 'rgba(202,138,4,.42)' : bad ? 'rgba(178,58,48,.28)' : 'var(--sb-toolbar-border)'
      const pill = hit ? (result.executed ? '已执行' : '命中') : preview ? '待执行' : status === 'inert' ? '成立' : status === 'need-selection' ? '先选候选' : status === 'elsewhere' ? '不在所选' : status === 'error' ? '出错' : '未命中'
      // 续四十五（15:37 用户「『数环』和『翼』也实现成类似『数链』和『ALS』一样的模式，先显示笔记和执行按钮」）：
      // 预览态结果卡提示按家族区分（链 / 环 / 翼），其余不变。
      const previewHint = family === '翼' ? '模式格已框出，红框/红线 = 待删候选' : family === '数环' ? '环/链已画在盘面，红框/红线 = 待删候选' : '链已画在盘面，红框/红线 = 待删候选'
      return h('div', {
        key: 'logic-result', className: 'sb-logic-result-card', 'data-sb-logic-result': '', 'data-sb-tool-result': '', 'data-sb-tool-status': status,
        'data-sb-tool-label': String(result.label || ''), 'data-sb-tool-matched': names.join('、'),
        'data-sb-tool-elim': (result.eliminations || []).map((e) => e.cell + ':' + e.digit).join(' '),
        'data-sb-tool-place': (result.placements || []).map((p) => p.cell + '=' + p.digit).join(' '),
        'data-sb-tool-pattern': (result.patternCells || []).join(' '),
        'data-sb-tool-executed': result.executed ? 'true' : undefined,
        'data-sb-tool-ghost': (result.ghostE || []).map((e) => e.cell + ':' + e.digit).join(' '),
        role: 'status', 'aria-live': 'polite',
        style: {
          marginTop: '8px', padding: '9px 10px 8px', borderRadius: '14px', border: '1px solid ' + border, borderLeft: '3px solid ' + accent,
          background: tint, color: 'var(--sb-control-text)', display: 'flex', flexDirection: 'column', gap: '4px',
          boxShadow: '0 6px 16px -12px rgba(15,23,42,.5)',
        },
      },
        h('div', { key: 'head', style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
          h('span', {
            key: 'pill', 'data-sb-tool-status-pill': '',
            style: { fontSize: '9.5px', fontWeight: 800, letterSpacing: '.05em', padding: '1px 6px', borderRadius: '999px', color: '#fff', background: accent, flex: '0 0 auto' },
          }, pill),
          strategy
            ? h('span', { key: 'strategy', 'data-sb-tool-strategy': '', 'data-sb-tool-names': '', style: { fontSize: '12.5px', fontWeight: 800, letterSpacing: '.01em', color: hit ? '#0f5d38' : accent } }, strategy)
            : null,
          family && family !== strategy
            ? h('span', {
              key: 'family', 'data-sb-tool-family': '', title: '按钮：' + family,
              style: { fontSize: '10px', fontWeight: 700, color: 'var(--sb-muted)', border: '1px solid var(--sb-toolbar-border)', borderRadius: '999px', padding: '0 6px', lineHeight: '1.65', flex: '0 0 auto' },
            }, family)
            : (!strategy ? h('span', { key: 'label', style: { fontSize: '11.5px', fontWeight: 800, letterSpacing: '.02em' } }, family) : null),
          preview
            ? h('span', { key: 'undoHint', style: { marginLeft: 'auto', fontSize: '9.5px', color: 'var(--sb-muted)', whiteSpace: 'nowrap' } }, '预览 · 未写入时间轴')
            : (hit ? h('span', { key: 'undoHint', style: { marginLeft: 'auto', fontSize: '9.5px', color: 'var(--sb-muted)', whiteSpace: 'nowrap' } }, result.executed ? '已执行 · 已记入时间轴' : '已记入时间轴 · 可撤销') : null),
        ),
        h('div', { key: 'tx', 'data-sb-tool-text': '', style: { fontSize: '11px', lineHeight: 1.55, fontWeight: hit || preview ? 650 : 600, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, result.text || ''),
        preview ? h('div', { key: 'actions', 'data-sb-tool-actions': '', style: { display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px', flexWrap: 'wrap' } },
          h('button', {
            key: 'exec', type: 'button', 'data-sb-tool-execute': '',
            onClick: () => { if (typeof props.onExecute === 'function') props.onExecute() },
            title: '按当前预览执行删数/填数（记入时间轴，可撤销）',
            style: { padding: '4px 12px', borderRadius: '999px', border: '1px solid #8a5a00', background: '#a86b00', color: '#fff', fontFamily: 'inherit', fontSize: '11px', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' },
          }, '执行'),
          h('button', {
            key: 'cancel', type: 'button', 'data-sb-tool-cancel': '',
            onClick: () => { if (typeof props.onCancel === 'function') props.onCancel() },
            title: '取消本次预览（盘面不变）',
            style: { padding: '4px 10px', borderRadius: '999px', border: '1px solid var(--sb-toolbar-border)', background: 'transparent', color: 'var(--sb-muted)', fontFamily: 'inherit', fontSize: '11px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' },
          }, '取消'),
          h('span', { key: 'hint', 'data-sb-preview-hint': '', style: { fontSize: '9.5px', color: 'var(--sb-muted)' } }, previewHint),
        ) : null,
        whys.length ? h('div', { key: 'whys', style: { marginTop: '1px', color: 'var(--sb-muted)', fontSize: '10px', lineHeight: 1.5 } },
          whys.map((w, i) => h('div', { key: 'w:' + i, 'data-sb-tool-why': '' }, '· ' + w.name + '：' + w.explanation))) : null
      )
    }

    /* ===== src/80-draft.js — draft persistence v3 (delta-chain history) + selection/多选 UI key + snapshot POST ===== */
    function draftKey(model, sessionId, scope) {
      return DRAFT_PREFIX + (scope ? String(scope) + ':' : '') + String(sessionId || 'local') + ':' + model.state.stateId
    }
    function draftUiKey(model, sessionId, scope) {
      return DRAFT_UI_PREFIX + (scope ? String(scope) + ':' : '') + String(sessionId || 'local') + ':' + model.state.stateId
    }

    /* ---- Draft v3 encoding (P1.2) ------------------------------------------------
     * Main draft keeps the full editor + timeline, but history states after the first
     * entry are stored as DELTAS against the previous entry's compact state (one fill /
     * candidate toggle changes only a handful of fields). A 500-step timeline drops from
     * ~1,030 KB to ~120 KB while every step stays fully restorable; v2 drafts (full state
     * per entry) are still read. Selection/multi live in a separate tiny
     * `sudoku-board:edit-ui:v1:…` key so pure selection clicks never rewrite this payload. */
    const draftDeltaCache = new WeakMap()
    function draftJsonEqual(a, b) {
      if (a === b) return true
      if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
      if (Array.isArray(a)) {
        if (!Array.isArray(b) || a.length !== b.length) return false
        if (a.length === 0) return true
        if (typeof a[0] !== 'object' || a[0] === null) {
          for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false
          return true
        }
        for (let i = 0; i < a.length; i += 1) if (!draftJsonEqual(a[i], b[i])) return false
        return true
      }
      if (Array.isArray(b)) return false
      const ka = Object.keys(a)
      const kb = Object.keys(b)
      if (ka.length !== kb.length) return false
      for (let i = 0; i < ka.length; i += 1) {
        const k = ka[i]
        if (!Object.prototype.hasOwnProperty.call(b, k) || !draftJsonEqual(a[k], b[k])) return false
      }
      return true
    }
    /** Patch one state field: `null` = delete; `{raw}` = replace; `{o:{set,del}}` = object key diff; `{a,d,ins}` = array slice diff. */
    function draftDiffValue(a, b) {
      if (a === b) return undefined
      if (b === undefined) return null
      if (a === undefined || a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return { raw: b }
      if (Array.isArray(a)) {
        let p = 0
        while (p < a.length && p < b.length && draftJsonEqual(a[p], b[p])) p += 1
        let sa = a.length - 1
        let sb = b.length - 1
        while (sa >= p && sb >= p && draftJsonEqual(a[sa], b[sb])) { sa -= 1; sb -= 1 }
        return { a: p, d: sa - p + 1, ins: b.slice(p, sb + 1) }
      }
      const set = {}
      const del = []
      let changed = false
      const keys = new Set([...Object.keys(a), ...Object.keys(b)])
      for (const k of keys) {
        if (b[k] === undefined) { if (a[k] !== undefined) { del.push(k); changed = true } continue }
        if (a[k] === undefined || !draftJsonEqual(a[k], b[k])) { set[k] = b[k]; changed = true }
      }
      return changed ? { o: { set, del } } : undefined
    }
    function draftDiffState(prev, next) {
      const patch = {}
      const keys = new Set([...Object.keys(prev), ...Object.keys(next)])
      for (const k of keys) {
        if (prev[k] === next[k]) continue
        const d = draftDiffValue(prev[k], next[k])
        if (d !== undefined) patch[k] = d
      }
      return patch
    }
    function draftApplyStatePatch(prev, patch) {
      if (!prev || typeof prev !== 'object' || !patch || typeof patch !== 'object' || Array.isArray(patch)) return null
      const out = Object.assign({}, prev)
      for (const k of Object.keys(patch)) {
        const d = patch[k]
        if (d === null) { delete out[k]; continue }
        if (!d || typeof d !== 'object') return null
        if (Object.prototype.hasOwnProperty.call(d, 'raw')) { out[k] = d.raw; continue }
        if (d.o && typeof d.o === 'object') {
          const base = out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) ? Object.assign({}, out[k]) : {}
          const del = Array.isArray(d.o.del) ? d.o.del : []
          for (let i = 0; i < del.length; i += 1) delete base[del[i]]
          const set = d.o.set && typeof d.o.set === 'object' ? d.o.set : {}
          for (const kk of Object.keys(set)) base[kk] = set[kk]
          out[k] = base
          continue
        }
        if (typeof d.a === 'number') {
          const base = Array.isArray(out[k]) ? out[k] : []
          const at = Math.max(0, Math.min(base.length, d.a))
          out[k] = base.slice(0, at).concat(Array.isArray(d.ins) ? d.ins : [], base.slice(at + Math.max(0, Number(d.d) || 0)))
          continue
        }
        return null
      }
      return out
    }
    function encodeDraftHistory(history) {
      const src = history && Array.isArray(history.entries) ? history.entries.slice() : []
      const entries = []
      let prevState = null
      for (let i = 0; i < src.length; i += 1) {
        const entry = src[i] || {}
        const kind = entry.kind === 'undo' ? 'undo' : entry.kind === 'start' ? 'start' : entry.kind === 'restart' ? 'restart' : 'edit'
        const out = { label: String(entry.label || '修改'), kind }
        if (entry.of !== undefined) out.of = String(entry.of)
        if (i === 0) {
          out.state = entry.state || {}
        } else {
          const prevEntry = src[i - 1] || {}
          const cached = draftDeltaCache.get(entry)
          let delta
          if (cached && cached.prevEntry === src[i - 1] && cached.prevState === prevEntry.state && cached.state === entry.state) {
            delta = cached.delta
          } else {
            delta = draftDiffState(prevState || {}, entry.state || {})
            draftDeltaCache.set(entry, { prevEntry: src[i - 1], prevState: prevEntry.state, state: entry.state, delta })
          }
          out.delta = delta
        }
        entries.push(out)
        prevState = entry.state
      }
      return { entries, current: Math.max(0, Math.min(entries.length - 1, Number(history && history.current) || 0)) }
    }
    function decodeDraftHistory(savedHistory) {
      if (!savedHistory || !Array.isArray(savedHistory.entries) || !savedHistory.entries.length) return null
      const entries = []
      let prevState = null
      for (let i = 0; i < savedHistory.entries.length; i += 1) {
        const rawEntry = savedHistory.entries[i]
        if (!rawEntry || typeof rawEntry !== 'object') return null
        const kind = rawEntry.kind === 'undo' ? 'undo' : rawEntry.kind === 'start' ? 'start' : rawEntry.kind === 'restart' ? 'restart' : 'edit'
        let state
        if (rawEntry.state && typeof rawEntry.state === 'object') state = historyCloneState(rawEntry.state)
        else if (rawEntry.delta && typeof rawEntry.delta === 'object') {
          if (!prevState) return null
          state = draftApplyStatePatch(prevState, rawEntry.delta)
          if (!state) return null
        } else return null
        const entry = { label: String(rawEntry.label || '修改'), state, kind }
        if (rawEntry.of !== undefined) entry.of = String(rawEntry.of)
        entries.push(entry)
        prevState = state
      }
      if (!entries.length) return null
      const cur = Math.max(0, Math.min(entries.length - 1, Number(savedHistory.current) || entries.length - 1))
      const out = { entries: entries.slice(0, cur + 1), current: cur }
      out.current = out.entries.length - 1
      return out
    }
    /** Build the persisted main-draft payload (v3). Exported via __test for perf/tests. */
    function buildDraftPayload(baseStateId, editor, history) {
      const payload = { v: DRAFT_VERSION, base: String(baseStateId || ''), editor, savedAt: Date.now() }
      if (history && Array.isArray(history.entries) && history.entries.length > 1) payload.history = encodeDraftHistory(history)
      return payload
    }
    /** Parse a persisted main draft (v2 full-state history or v3 delta-chain). Returns null when incompatible/corrupt. */
    function parseDraftPayload(raw, model) {
      try {
        if (typeof raw !== 'string' || raw === '') return null
        const parsed = JSON.parse(raw)
        if (!parsed || parsed.base !== model.state.stateId) return null
        // v1 drafts predate the timeline/backtrack-conflict release: ignore them so a
        // backtrack restore can never be overwritten by a stale pre-restore draft.
        if (parsed.v !== 2 && parsed.v !== 3) return null
        const history = decodeDraftHistory(parsed.history)
        let ui = null
        if (parsed.ui && typeof parsed.ui === 'object') {
          const selection = normalizeSelectedCells(parsed.ui.selection)
          const multi = Boolean(parsed.ui.multi)
          ui = { selection: (multi || selection.length > 1) ? selection : [], multi }
        }
        return { editor: normalizeEditorState(model, parsed.editor), history, ui, savedAt: Number(parsed.savedAt) || 0 }
      } catch { return null }
    }
    /** Keep the current draft keys + a few newest others; drop stale base/scope keys (P1.2 cleanup). */
    function pruneDraftStorage(keepMainKey, keepUiKey) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        const ls = window.localStorage
        const keys = []
        for (let i = 0; i < ls.length; i += 1) {
          const k = ls.key(i)
          if (typeof k === 'string' && (k.indexOf(DRAFT_PREFIX) === 0 || k.indexOf(DRAFT_UI_PREFIX) === 0)) keys.push(k)
        }
        const keep = new Set()
        if (keepMainKey) keep.add(keepMainKey)
        if (keepUiKey) keep.add(keepUiKey)
        // 续三十六：右边栏每题目草稿（scope 固定为 sidebar:<puzzleId>）全部保留，
        // 不参与「只留 4 个最新」的通用淘汰——切题回来仍能恢复 marks + timeline。
        for (const k of keys) {
          if (k.indexOf(DRAFT_PREFIX + 'sidebar:') === 0 || k.indexOf(DRAFT_UI_PREFIX + 'sidebar:') === 0) keep.add(k)
        }
        const others = []
        for (const k of keys) {
          if (keep.has(k)) continue
          let at = 0
          try { const parsed = JSON.parse(ls.getItem(k) || 'null'); at = Number(parsed && parsed.savedAt) || 0 } catch { at = 0 }
          others.push({ key: k, at })
        }
        others.sort((a, b) => b.at - a.at)
        const extra = Math.max(0, DRAFT_KEEP_KEYS - (keep.size ? 1 : 0))
        for (const o of others.slice(0, extra)) keep.add(o.key)
        for (const k of keys) if (!keep.has(k)) { try { ls.removeItem(k) } catch { /* ignore */ } }
      } catch { /* best-effort */ }
    }
    function loadDraft(model, sessionId, scope) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return null
        const ls = window.localStorage
        const mainKey = draftKey(model, sessionId, scope)
        const uiKey = draftUiKey(model, sessionId, scope)
        let main = null
        try { const raw = ls.getItem(mainKey); if (raw) main = parseDraftPayload(raw, model) } catch { main = null }
        let ui = null
        try {
          const rawUi = ls.getItem(uiKey)
          if (rawUi) {
            const parsedUi = JSON.parse(rawUi)
            if (parsedUi && parsedUi.v === 1 && parsedUi.base === model.state.stateId) {
              const selection = normalizeSelectedCells(parsedUi.selection)
              const multi = Boolean(parsedUi.multi)
              if (multi || selection.length > 1) ui = { selection, multi, savedAt: Number(parsedUi.savedAt) || 0 }
            }
          }
        } catch { ui = null }
        // 续三十六：旧版右边栏草稿 scope 是 sidebar:<updatedAt>（非题目稳定）；迁移到
        // 新的题目稳定 scope（sidebar:<puzzleId>），避免升级后丢掉当前题目的进度。
        const tail = ':' + String(sessionId || 'local') + ':' + String(model.state.stateId)
        if (!main) {
          let best = null
          for (let i = 0; i < ls.length; i += 1) {
            const k = ls.key(i)
            if (typeof k !== 'string' || k.indexOf(DRAFT_PREFIX + 'sidebar:') !== 0 || k === mainKey || !k.endsWith(tail)) continue
            let at = 0
            try { const p = JSON.parse(ls.getItem(k) || 'null'); at = Number(p && p.savedAt) || 0 } catch { at = 0 }
            if (!best || at > best.at) best = { key: k, at, raw: (() => { try { return ls.getItem(k) } catch { return null } })() }
          }
          if (best && best.raw) {
            const parsed = parseDraftPayload(best.raw, model)
            if (parsed) {
              main = parsed
              try { ls.setItem(mainKey, best.raw); ls.removeItem(best.key) } catch { /* ignore */ }
              if (!ui) {
                const legacyUi = ls.getItem(DRAFT_UI_PREFIX + best.key.slice(DRAFT_PREFIX.length))
                if (legacyUi) {
                  try {
                    const p = JSON.parse(legacyUi)
                    if (p && p.v === 1 && p.base === model.state.stateId) {
                      const sel = normalizeSelectedCells(p.selection)
                      const multi = Boolean(p.multi)
                      if (multi || sel.length > 1) ui = { selection: sel, multi, savedAt: Number(p.savedAt) || 0 }
                      ls.setItem(uiKey, legacyUi); ls.removeItem(DRAFT_UI_PREFIX + best.key.slice(DRAFT_PREFIX.length))
                    }
                  } catch { /* ignore */ }
                }
              }
            }
          }
        } else if (!ui) {
          const legacyUiKey = DRAFT_UI_PREFIX + mainKey.slice(DRAFT_PREFIX.length)
          try {
            const rawUi = ls.getItem(legacyUiKey)
            if (rawUi) {
              const p = JSON.parse(rawUi)
              if (p && p.v === 1 && p.base === model.state.stateId) {
                const sel = normalizeSelectedCells(p.selection)
                const multi = Boolean(p.multi)
                if (multi || sel.length > 1) ui = { selection: sel, multi, savedAt: Number(p.savedAt) || 0 }
                ls.setItem(uiKey, rawUi); ls.removeItem(legacyUiKey)
              }
            }
          } catch { /* ignore */ }
        }
        if (!main && !ui) {
          // P1.2 cleanup on load: even a clean card prunes old-base / old-scope draft keys
          // (keeps the 4 newest other keys + any current keys).
          pruneDraftStorage('', '')
          return null
        }
        pruneDraftStorage(main ? mainKey : '', ui ? uiKey : '')
        const mainUi = main ? main.ui : null
        return {
          editor: main ? main.editor : null,
          history: main ? main.history : null,
          ui: ui ? { selection: ui.selection, multi: ui.multi } : mainUi,
          savedAt: Math.max(main ? main.savedAt : 0, ui ? ui.savedAt : 0),
        }
      } catch { return null }
    }
    /** Persist the main draft (editor + timeline), v3 delta chain. Debounced by BoardCard; flushes on pagehide/unmount. Quota failures degrade to a trimmed timeline, then editor-only. */
    function saveDraft(model, sessionId, editor, scope, history) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return { ok: false, error: 'localStorage unavailable' }
        const ls = window.localStorage
        const key = draftKey(model, sessionId, scope)
        const uiKey = draftUiKey(model, sessionId, scope)
        const keepUi = () => { try { return ls.getItem(uiKey) ? uiKey : '' } catch { return '' } }
        try {
          const raw = JSON.stringify(buildDraftPayload(model.state.stateId, editor, history))
          ls.setItem(key, raw)
          pruneDraftStorage(key, keepUi())
          return { ok: true, bytes: raw.length, degraded: false }
        } catch { /* quota / oversized → degrade below */ }
        // Fallback 1: keep the recent timeline window (ending at current), drop older steps.
        try {
          let slim = null
          const h = history && Array.isArray(history.entries) ? history : null
          if (h && h.entries.length > 1) {
            const cur = Math.max(0, Math.min(h.entries.length - 1, Number(h.current) || 0))
            const active = h.entries.slice(0, cur + 1)
            const recent = active.slice(Math.max(0, active.length - DRAFT_FALLBACK_ENTRIES))
            slim = { entries: recent, current: recent.length - 1 }
          }
          const raw2 = JSON.stringify(buildDraftPayload(model.state.stateId, editor, slim))
          ls.setItem(key, raw2)
          pruneDraftStorage(key, keepUi())
          return { ok: true, bytes: raw2.length, degraded: 'history-trimmed' }
        } catch { /* fall through */ }
        // Fallback 2: current editor only — refresh still recovers the latest board.
        try {
          const raw3 = JSON.stringify({ v: DRAFT_VERSION, base: model.state.stateId, editor, savedAt: Date.now() })
          ls.setItem(key, raw3)
          return { ok: true, bytes: raw3.length, degraded: 'editor-only' }
        } catch (error) { return { ok: false, error: error && error.message ? error.message : String(error) } }
      } catch (error) { return { ok: false, error: error && error.message ? error.message : String(error) } }
    }
    /** Persist ONLY the selection/multi UI state (tiny key) — or remove it when empty. */
    function saveDraftUi(model, sessionId, scope, ui) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        const ls = window.localStorage
        const key = draftUiKey(model, sessionId, scope)
        const uiState = persistentSelectionState(ui && ui.selection, ui && ui.multi)
        if (uiState.multi || uiState.selection.length > 0) {
          ls.setItem(key, JSON.stringify({ v: 1, base: model.state.stateId, selection: uiState.selection, multi: uiState.multi, savedAt: Date.now() }))
        } else {
          ls.removeItem(key)
        }
      } catch { /* best-effort */ }
    }
    function clearDraftMain(model, sessionId, scope) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.removeItem(draftKey(model, sessionId, scope))
      } catch { /* best-effort */ }
    }
    function clearDraft(model, sessionId, scope) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        window.localStorage.removeItem(draftKey(model, sessionId, scope))
        window.localStorage.removeItem(draftUiKey(model, sessionId, scope))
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

    /* ===== src/82-sync.js — listener registries + single live-push channel (P2/P3) ===== */

    /* ---- Latest-card registry (P2) ---------------------------------------------------
     * Every chat card needs to know whether it is the newest board card (the pin
     * controller and the /live push only run for it). Instead of each card attaching its
     * own cards-changed / sidebar-open-changed listeners, cards register a cheap check;
     * ONE pair of window listeners (wired while the registry is non-empty) fans out. */
    const latestCardWatchers = new Set()
    let latestCardWatchWired = false
    let currentLatestRoot = null
    function notifyLatestCardWatchers() {
      latestCardWatchers.forEach((fn) => { try { fn() } catch { /* ignore */ } })
    }
    function wireLatestCardWatch() {
      if (latestCardWatchWired || typeof window === 'undefined') return
      latestCardWatchWired = true
      window.addEventListener('sudoku-board:cards-changed', notifyLatestCardWatchers)
      window.addEventListener('sudoku-board:sidebar-open-changed', notifyLatestCardWatchers)
    }
    function unwireLatestCardWatch() {
      if (!latestCardWatchWired || typeof window === 'undefined') return
      latestCardWatchWired = false
      window.removeEventListener('sudoku-board:cards-changed', notifyLatestCardWatchers)
      window.removeEventListener('sudoku-board:sidebar-open-changed', notifyLatestCardWatchers)
    }
    /** True only for the newest eligible chat card while the sidebar is not the active editor.
     * One registry fans out cards-changed / sidebar-open-changed; whenever the newest card
     * (or sidebar-active state) changes, the registry itself dispatches `cards-changed`
     * so every card re-evaluates and the latest card's delayed work (pin/live push) starts. */
    function useIsLatestCard(rootRef, enabled) {
      const [isLatest, setIsLatest] = React.useState(false)
      React.useEffect(() => {
        if (!enabled || typeof window === 'undefined') { setIsLatest(false); return undefined }
        let alive = true
        let myRoot = null
        const check = () => {
          if (!alive) return
          const root = rootRef.current
          myRoot = root || null
          const next = Boolean(root && isLatestBoardCard(root) && !isSidebarActive())
          if (next && currentLatestRoot !== root) {
            currentLatestRoot = root
            notifyLatestCardWatchers()
          } else if (!next && currentLatestRoot === root) {
            currentLatestRoot = null
            notifyLatestCardWatchers()
          }
          setIsLatest((prev) => (prev === next ? prev : next))
        }
        const timer = setTimeout(check, 0)
        latestCardWatchers.add(check)
        wireLatestCardWatch()
        return () => {
          alive = false
          clearTimeout(timer)
          latestCardWatchers.delete(check)
          if (myRoot && currentLatestRoot === myRoot) {
            currentLatestRoot = null
            notifyLatestCardWatchers()
          }
          if (!latestCardWatchers.size) unwireLatestCardWatch()
        }
      }, [enabled])
      return isLatest
    }

    /* ---- Single live-push channel (P2/P3) --------------------------------------------
     * Chat cards push the newest editable board to `/sudoku-board/live` (only the newest
     * card, paused while the sidebar is the active editor or the tab is hidden); the
     * sidebar pushes to `/sudoku-board/sidebar` (only while its pane is visible). Both
     * share ONE pipeline: debounce (200ms sidebar / 260ms card) + 10s heartbeat +
     * unchanged-signature skip (stateId | annotationsSignature | history.current; the
     * selection/多选 are read from refs at push time and never trigger a POST by
     * themselves) + failure resets the signature for retry. Host mirrors both routes
     * through one write channel (`persistLiveState`). */
    function useLivePush(options) {
      const opts = options || {}
      const enabled = Boolean(opts.enabled)
      const sink = opts.sink === 'sidebar' ? 'sidebar' : 'live'
      const url = sink === 'sidebar' ? '/sudoku-board/sidebar' : '/sudoku-board/live'
      const base = opts.base
      const editor = opts.editor
      const displayModel = opts.displayModel
      const sessionId = opts.sessionId
      const rootRef = opts.rootRef
      const historyRef = opts.historyRef
      const selectedCellsRef = opts.selectedCellsRef
      const multiModeRef = opts.multiModeRef
      React.useEffect(() => {
        if (!enabled || typeof window === 'undefined' || typeof fetch !== 'function') return undefined
        let cancelled = false
        let timer = null
        let lastSig = ''
        const debounceMs = sink === 'sidebar' ? LIVE_PUSH_DEBOUNCE_MS : 260
        const buildSig = () => {
          try { return displayModel.state.stateId + '|' + annotationsSignature(editor) + '|' + String((historyRef.current && historyRef.current.current) || 0) } catch { return '' }
        }
        const send = () => {
          if (cancelled) return false
          const root = rootRef.current
          if (!root) return false
          if (!boardLiveVisible(root)) return false
          if (sink === 'live' && (!isLatestBoardCard(root) || isSidebarActive())) return false
          const sig = buildSig()
          if (!sig || sig === lastSig) return false
          let state
          try { state = makeSnapshot(base, editor, displayModel, 'live', historyRef.current, { selection: selectedCellsRef.current, multi: multiModeRef.current }) } catch { return false }
          lastSig = sig
          const payload = sink === 'sidebar' ? { sessionId: sessionId || 'sidebar', at: Date.now(), state } : { sessionId, state, at: Date.now() }
          fetch(url, {
            method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
            body: JSON.stringify(payload),
          }).then((res) => { if (res && res.ok === false && lastSig === sig) lastSig = '' }).catch(() => { if (lastSig === sig) lastSig = '' })
          return true
        }
        timer = setTimeout(() => { timer = null; send() }, debounceMs)
        const interval = setInterval(() => { send() }, SIDEBAR_HEARTBEAT_MS)
        const onVisible = () => { if (typeof document === 'undefined' || !(document.hidden || document.visibilityState === 'hidden')) send() }
        // Only the signal this sink needs: chat cards re-send when the newest card changes
        // (cards-changed); the sidebar re-sends when its pane's visibility flips
        // (sidebar-open-changed, dispatched by the heartbeat). Keeps the per-page listener
        // count at 1 per signal instead of one per card.
        const signal = sink === 'sidebar' ? 'sudoku-board:sidebar-open-changed' : 'sudoku-board:cards-changed'
        const onSignal = () => { send() }
        window.addEventListener(signal, onSignal)
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          cancelled = true
          if (timer) clearTimeout(timer)
          clearInterval(interval)
          window.removeEventListener(signal, onSignal)
          document.removeEventListener('visibilitychange', onVisible)
        }
      }, [enabled, sink, url, sessionId, base, editor, displayModel])
    }

    /* ---- Draft flush registry (P2) ---------------------------------------------------
     * ONE pagehide / beforeunload / visibilitychange(hidden) listener flushes every
     * mounted card's pending debounced draft (baseline: 3 listeners per card). */
    const draftFlushHandlers = new Set()
    let draftFlushWired = false
    function flushAllDrafts() {
      draftFlushHandlers.forEach((fn) => { try { fn() } catch { /* ignore */ } })
    }
    function onDraftPageHide() { flushAllDrafts() }
    function onDraftVisibility() {
      if (typeof document !== 'undefined' && (document.hidden || document.visibilityState === 'hidden')) flushAllDrafts()
    }
    function wireDraftFlush() {
      if (draftFlushWired || typeof window === 'undefined' || typeof document === 'undefined') return
      draftFlushWired = true
      window.addEventListener('pagehide', onDraftPageHide)
      window.addEventListener('beforeunload', onDraftPageHide)
      document.addEventListener('visibilitychange', onDraftVisibility)
    }
    function unwireDraftFlush() {
      if (!draftFlushWired || typeof window === 'undefined' || typeof document === 'undefined') return
      draftFlushWired = false
      window.removeEventListener('pagehide', onDraftPageHide)
      window.removeEventListener('beforeunload', onDraftPageHide)
      document.removeEventListener('visibilitychange', onDraftVisibility)
    }
    /** Register a card-local pending-draft flusher with the shared page-lifecycle registry. */
    function registerDraftFlush(fn) {
      draftFlushHandlers.add(fn)
      wireDraftFlush()
      return () => {
        draftFlushHandlers.delete(fn)
        if (!draftFlushHandlers.size) unwireDraftFlush()
      }
    }

    /* ===== src/85-card-parts.js — pin helpers · pinned overlay renderers · BoardFence · memoized card sub-views ===== */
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
      const toolbar = opts.editing && (selCells.length > 0 || opts.alsBuild)
        ? renderEditorToolbar({
          editor: opts.editor, selected: opts.selected, selectedCells: selCells, multiMode: opts.multiMode, mode: opts.mode,
          edited: opts.edited, canReset: opts.canReset, colorOptions: opts.colorOptions, classic: Boolean(opts.classic), dark,
          highlightDigit: opts.highlightDigit, onHighlight: opts.onHighlight,
          linkKind: opts.linkKind, linkFrom: opts.linkFrom, links: opts.links, linksHidden: opts.linksHidden, linkCanUndo: opts.linkCanUndo, onLinkKind: opts.onLinkKind, onClearLinks: opts.onClearLinks, onToggleLinksHidden: opts.onToggleLinksHidden, onUndoLink: opts.onUndoLink,
          linkGrouped: opts.linkGrouped, groupDraftCount: opts.groupDraftCount, onLinkGroupedToggle: opts.onLinkGroupedToggle,
          candBrush: opts.candBrush, candColorCount: opts.candColorCount, candWhiteCount: opts.candWhiteCount, candClearableCount: opts.candClearableCount, twoNetCount: opts.twoNetCount, onCandBrush: opts.onCandBrush, onClearCandColors: opts.onClearCandColors,
          biLocalActive: opts.biLocalActive, biLocalAuto: opts.biLocalAuto, onBiLocalColor: opts.onBiLocalColor,
          autoSingle: opts.autoSingle, onAutoSingleToggle: opts.onAutoSingleToggle,
          candidateDeleteOnly: opts.candidateDeleteOnly, onCandidateDeleteOnlyToggle: opts.onCandidateDeleteOnlyToggle,
          twoPair: opts.twoPair, twoLayers: opts.twoLayers, twoOverlapCount: opts.twoOverlapCount, twoHidden: opts.twoHidden, onTwoPair: opts.onTwoPair,
          alsCount: opts.alsCount, alsLayers: opts.alsLayers, onAlsToggleLayer: opts.onAlsToggleLayer, onAlsHideAll: opts.onAlsHideAll, onAlsShowAll: opts.onAlsShowAll, onClearAls: opts.onClearAls, onAlsExecute: opts.onAlsExecute,
          alsBuild: opts.alsBuild, alsHasSelection: Boolean(opts.alsHasSelection), onAlsBuildGroup: opts.onAlsBuildGroup, onAlsBuildGenerate: opts.onAlsBuildGenerate, onAlsBuildClear: opts.onAlsBuildClear, onAlsBuildCancel: opts.onAlsBuildCancel,
          onMultiToggle: opts.onMultiToggle,
          undoDisabled: opts.undoDisabled, onUndo: opts.onUndo,
          onFillAllCandidates: opts.onFillAllCandidates,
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
        onClick: opts.onBlankClick,
        style: { background: theme.boardBg, borderRadius: '9px', border: '1px solid ' + theme.boardBorder, padding: '2px', overflow: 'hidden', touchAction: 'none', userSelect: 'none' },
      }, renderBoardSvg(model, { selectedCells: opts.editing ? selCells : EMPTY_SVG_LIST, highlightDigit: opts.highlightDigit, links: opts.linksHidden ? EMPTY_SVG_LIST : opts.links, candColors: opts.candColors, twoNets: opts.twoNets, linkSource: opts.linksHidden ? null : opts.linkSource, linkGroupDraft: opts.linksHidden ? null : opts.linkGroupDraft, alsLayers: opts.alsLayers, assumeView: opts.assumeView, alsDraft: opts.alsDraft, onSelectCandidate: opts.onSelectCandidate, touchAction: opts.touchAction, onSelectCell: opts.onSelectCell, onCellPointerDown: opts.onCellPointerDown, theme, dark: Boolean(theme.dark), cache: opts.boardCache })),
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

    /* ---- Memoized card sub-views (P1.3) -------------------------------------------
     * The board SVG is cached per element inside renderBoardSvg; these memo wrappers do
     * the same for the toolbar / meta row / history timeline / ALS legend: only views
     * whose visible data changed re-render, so hover/focus/feedback/selection/history
     * untouched parts never rebuild. Callbacks passed in are stable dispatchers that
     * read the latest handler closures through refs (owned by BoardCard), so a memoized
     * view can never call a stale closure. */
    // Node unit tests load client.js with a minimal fake React ({createElement} only);
    // fall back to identity there (the memoized views are only rendered by real React).
    const memoView = typeof React.memo === 'function' ? React.memo : (component) => component
    function shallowMemoEqual(a, b) {
      if (a === b) return true
      if (!a || !b) return false
      const ka = Object.keys(a)
      const kb = Object.keys(b)
      if (ka.length !== kb.length) return false
      for (let i = 0; i < ka.length; i += 1) if (!Object.is(a[ka[i]], b[ka[i]])) return false
      return true
    }

    /** Memo wrapper around renderEditorToolbar: re-renders only when toolbar-visible data
     * changes; callbacks live in the stable `actions` dispatcher object. */
    const EditorToolbarView = memoView(function EditorToolbarView(props) {
      return renderEditorToolbar(Object.assign({}, props.info, props.actions))
    }, (prev, next) => prev.actions === next.actions && shallowMemoEqual(prev.info, next.info))

    /** Memo wrapper around renderMetaRow: selection/hover/history changes never rebuild it. */
    const MetaRowView = memoView(function MetaRowView(props) {
      return renderMetaRow(props.model, { edited: props.edited, busy: props.busy, feedback: props.feedback, onTag: props.onTag, hideTag: props.hideTag, largeButtons: props.largeButtons })
    })

    /** Memo ALS legend: re-renders only when the notation/layers/theme change. */
    const AlsLegendView = memoView(function AlsLegendView(props) {
      return renderAlsLegend(props.als, props.theme, props.model, { layers: props.layers })
    })

    /** Memo history timeline: re-renders only when the timeline version / expand state /
     * sidebar layout changes (selection/highlight/feedback/hover never rebuild it). */
    const HistoryBarView = memoView(function HistoryBarView(props) {
      const histNow = props.history
      const historyExpanded = Boolean(props.expanded)
      const sidebarMode = Boolean(props.sidebarMode)
      const onRestore = props.onRestore
      const onToggleExpanded = props.onToggleExpanded
      // P2: reuse BoardCard's memoized timeline derivation instead of recomputing it here.
      const histFutureCount = typeof props.futureCount === 'number' ? props.futureCount : historyFutureCount(histNow)
      const histBlocks = Array.isArray(props.blocks) ? props.blocks : historyBlocks(histNow)
      const histHiddenBlocks = histBlocks.length > HISTORY_RECENT_BLOCKS ? histBlocks.slice(0, histBlocks.length - HISTORY_RECENT_BLOCKS) : []
      const histHiddenEntries = histHiddenBlocks.reduce((sum, block) => sum + block.count, 0)
      const histExpanded = historyExpanded && histHiddenBlocks.length > 0
      const histVisibleBlocks = histExpanded ? histBlocks : (histHiddenBlocks.length ? histBlocks.slice(-HISTORY_RECENT_BLOCKS) : histBlocks)
      const histSteps = Math.max(0, histNow.entries.length - 1)
      return h('div', {
        key: 'history', 'data-sb-history': '', 'data-sb-history-count': String(histNow.entries.length), 'data-sb-history-steps': String(histSteps), 'data-sb-history-blocks': String(histBlocks.length), 'data-sb-history-current': String(histNow.current), 'data-sb-history-expanded': histExpanded ? 'true' : 'false', 'data-sb-history-hidden': String(histHiddenEntries), 'data-sb-history-future-count': String(histFutureCount),
        style: { marginTop: sidebarMode ? '6px' : '8px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px', fontFamily: 'inherit', minWidth: 0, maxWidth: '100%' },
      },
        h('span', { key: 'title', 'data-sb-history-title': '', style: { fontSize: '11px', fontWeight: 700, color: TEXT_SECONDARY, flex: '0 0 auto', whiteSpace: 'nowrap' } }, '时间轴 · 共 ' + String(histSteps) + ' 步'),
        histHiddenBlocks.length > 0 ? h('button', {
          key: 'older', type: 'button', 'data-sb-history-older': '', 'aria-expanded': histExpanded ? 'true' : 'false',
          title: histExpanded ? '收起较早的步骤（只保留最近 ' + String(HISTORY_RECENT_BLOCKS) + ' 个操作块）' : '展开更早的 ' + String(histHiddenEntries) + ' 条记录（' + String(histHiddenBlocks.length) + ' 个操作块，含开始）',
          onClick: onToggleExpanded,
          style: { padding: '2px 8px', borderRadius: '999px', fontFamily: 'inherit', fontSize: '10.5px', lineHeight: 1.45, cursor: 'pointer', border: '1px dashed var(--sb-toolbar-border)', background: 'transparent', color: TEXT_SECONDARY, fontWeight: 600, whiteSpace: 'nowrap', flex: '0 0 auto' },
        }, histExpanded ? '收起较早 ▴' : '更早 ' + String(histHiddenEntries) + ' 条 ▾') : null,
        ...histVisibleBlocks.map((block) => {
          const isCurrent = block.targetIndex === histNow.current
          const isFuture = block.firstIndex > histNow.current
          const isUndo = block.kind === 'undo'
          const isRestart = block.kind === 'restart'
          const isGroup = block.count > 1
          return h('button', {
            key: 'block:' + String(block.firstIndex), type: 'button',
            'data-sb-history-block': String(block.firstIndex), 'data-sb-history-node': String(block.targetIndex),
            'data-sb-history-label': block.label, 'data-sb-history-kind': block.kind, 'data-sb-history-block-count': String(block.count),
            'data-sb-history-current': isCurrent ? 'true' : 'false', 'aria-current': isCurrent ? 'true' : undefined,
            ...(isFuture ? { 'data-sb-history-future': 'true', 'data-sb-history-future-block': 'true' } : {}),
            title: isRestart
              ? (isFuture
                ? '后续步骤（灰色）：重启（回到题目最初）；点此前进并恢复重启后的盘面'
                : (isCurrent
                  ? '当前操作块：重启（已回到题目最初；前面的步骤保留在时间轴，可点更早节点回看；撤销会记录「撤销：重启」）'
                  : '点此前进：重启（回到题目最初；后面的步骤保留为灰色）'))
              : (isFuture
                ? '后续步骤（灰色）：' + block.label + (isGroup ? '（' + block.title + '）' : '') + '；点此前进并恢复该步骤'
                : (isCurrent ? '当前操作块：' : '点此回到：') + block.label + (isGroup ? '（' + block.title + '）' : '') + (isCurrent ? '' : '；后面的步骤会保留为灰色，可再点灰色节点前进；新操作会丢弃后面节点')),
            onClick: () => onRestore(block.targetIndex),
            style: {
              padding: '2px 8px', borderRadius: '999px', fontFamily: 'inherit', fontSize: '10.5px', lineHeight: 1.45, cursor: 'pointer',
              maxWidth: isGroup ? '200px' : '170px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              opacity: isFuture ? 0.42 : 1, filter: isFuture ? 'grayscale(1)' : undefined,
              border: '1px ' + (isUndo || isFuture ? 'dashed' : 'solid') + ' ' + (isCurrent ? 'var(--sb-active-bg)' : (isRestart ? 'var(--sb-reset-armed-border)' : 'var(--sb-toolbar-border)')),
              background: isCurrent ? 'var(--sb-active-bg)' : (isFuture ? 'transparent' : (isRestart ? 'var(--sb-reset-armed-bg)' : 'var(--sb-control-bg)')),
              color: isCurrent ? 'var(--sb-active-text)' : (isFuture ? 'var(--sb-muted)' : (isRestart ? 'var(--sb-reset-armed-text)' : 'var(--sb-chip-text)')),
              fontWeight: isCurrent ? 700 : (!isFuture && (isGroup || isUndo || isRestart)) ? 650 : 500,
            },
          }, block.label)
        }),
      )
    })

    /* ===== src/87-board-card.js — BoardCard: editor state, pin controller, draft/live sync, interactions ===== */
    function BoardCard(props) {
      // Global theme/pin CSS lives once in <head> (P2); defensive no-op when already present.
      if (typeof document !== 'undefined') ensureGlobalStyles()
      const base = props.model
      const sessionId = props && props.sessionId
      const draftScope = props && props.draftScope ? String(props.draftScope) : ''
      const pinEnabled = !(props && props.pinEnabled === false)
      const liveSync = Boolean(props && props.liveSync === true)
      const sidebarMode = Boolean(props && props.sidebarMode === true)
      const webPanel = Boolean(props && props.webPanel === true)
      // 续三十六：切题（puzzleSwitch）后返回某题时，current-card.updatedAt 是新的，但本地草稿是旧的；
      // 此时跳过「旧草稿过期」守卫，让每题目草稿恢复 marks + timeline。
      const skipStaleDraftGuard = Boolean(props && props.skipStaleDraftGuard === true)
      // 续二十三 (2026-12-29): web timer pause overlay marks the board as blocked so board keyboard
      // shortcuts (digits / Z / X / …) cannot edit behind the gray overlay. DSH cards never pass it.
      const inputBlocked = Boolean(props && props.inputBlocked === true)
      // 续十八 (v2 /v2/ page): optional logic-tools pack { groups, runTool } from lib/logic-tools.mjs;
      // classic-only. Only the standalone /v2/ shell passes it; DSH cards/sidebar never do.
      const logicTools = props && props.logicTools && typeof props.logicTools.runTool === 'function' && Array.isArray(props.logicTools.groups) ? props.logicTools : null
      const logicToolsActive = Boolean(logicTools) && base.variant === 'classic'
      // 续十九 (2026-12-28 19:02 user: 「V1测试页里头的那个技能工具在哪啊？我看到的最后一个还是ALS嘞」):
      // the tools tab + panel now live on the formal page too; only /v2/ opens with tools as the default
      // tab (defaultTools:true), the formal page keeps its default 高亮 tab.
      const logicToolsDefault = Boolean(logicTools) && logicTools.defaultTools === true
      // 续二十 (2026-12-28 20:14 user): on the web pages the ALS tab is gone and 工具 sits at the
      // old ALS slot (F); ALS is a key inside 工具 (mode 'als', 工具 tab stays pressed). So any
      // fallback out of ALS on web returns to 工具, and F maps to 工具 (DSH keeps F = ALS).
      const fallbackMode = logicToolsActive ? 'tools' : DEFAULT_TOOL
      const webRightHeader = webPanel ? (props.webRightHeader || null) : null
      // 续二十八 (2026-12-29 11:43/11:44 user): the web desktop timer pill sits OUTSIDE ABOVE the
      // right tools card, horizontally centred over it — not inside the card's header row.
      // webRightTop is that outside-above slot; webRightHeader stays as the legacy inside-card slot.
      const webRightTop = webPanel ? (props.webRightTop || null) : null
      const onEditorState = props && typeof props.onEditorState === 'function' ? props.onEditorState : null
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
      const pinnedRef = React.useRef(null)
      const minimizedRef = React.useRef(false)
      const anchorRef = React.useRef(null)
      const anchorInitRef = React.useRef(false)
      const dragRef = React.useRef(null)
      const suppressClickRef = React.useRef(0)
      const endDragRef = React.useRef(null)
      const selectedCellsRef = React.useRef([])
      const highlightDigitRef = React.useRef(0)
      // Which filled CELL last set/kept the highlight. Clicking a DIFFERENT cell of the
      // SAME digit keeps the highlight (and moves this anchor); clicking the SAME cell
      // again cancels it ("再点该格取消"). Reset to null when the highlight comes from a
      // digit button / fill / clear / auto-highlight on an empty selection.
      const highlightCellRef = React.useRef(null)
      const selectAnchorRef = React.useRef(null)
      const multiModeRef = React.useRef(false)
      const rootPointerRef = React.useRef(0)
      const longPressRef = React.useRef(null)
      const suppressCellClickRef = React.useRef(false)
      const suppressClickTimerRef = React.useRef(null)
      const ignoreClickUntilRef = React.useRef(0)
      const gestureRef = React.useRef(null)
      const activeTouchesRef = React.useRef(new Set())
      const penStateRef = React.useRef({ active: false, lastUp: 0 })
      const pinPointerRef = React.useRef(0)
      if (!anchorInitRef.current && typeof window !== 'undefined') {
        anchorInitRef.current = true
        try {
          const saved = JSON.parse((window.localStorage && window.localStorage.getItem(FLOAT_ANCHOR_KEY)) || 'null')
          if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) anchorRef.current = { x: saved.x, y: saved.y }
        } catch { /* ignore malformed anchors */ }
      }
      const initial = React.useMemo(() => migrateLegacyTwoNets(createEditorState(base), base), [base])
      // 重做 target = 题目最初, NOT a snapshot base: classic restores ONLY the fixed
      // givens (base values/candidates/candColors/ALS of a saved snapshot are discarded
      // too); non-classic cards reset to their card-initial prompt state.
      const puzzleInitial = React.useMemo(() => {
        if (!isClassic) return initial
        const source = (initial && initial.givens) || {}
        const givens = {}
        const values = {}
        Object.keys(source).forEach((cell) => {
          const digit = Number(source[cell])
          if (digit >= 1 && digit <= 9) { givens[cell] = digit; values[cell] = digit }
        })
        return { values, fresh: {}, candidates: {}, fills: new Array(81).fill(''), borders: [], givens, variant: 'classic', links: [], candColors: {}, twoNets: {}, als: [], assumptions: [] }
      }, [base, isClassic, initial])
      const loadedDraftRef = React.useRef(null)
      const [editor, setEditor] = React.useState(() => {
        const loaded = loadDraft(base, sessionId, draftScope)
        loadedDraftRef.current = loaded
        return (loaded && loaded.editor) || initial
      })
      const editorRef = React.useRef(editor)
      editorRef.current = editor
      // Unified history: every editor-changing operation from ANY tool appends one entry
      // (label + compact snapshot); all tools share the single 撤销 button in the info row.
      // Timeline nodes stay clickable: older nodes roll back (later nodes kept dimmed for
      // forward jumps); a new op from an older node truncates the future entries.
      const historyRef = React.useRef(null)
      if (!historyRef.current) {
        const savedHistory = loadedDraftRef.current && loadedDraftRef.current.history
        historyRef.current = (savedHistory && Array.isArray(savedHistory.entries) && savedHistory.entries.length)
          ? savedHistory
          : { entries: [{ label: '开始', state: historyStateOf(editor), kind: 'start' }], current: 0 }
      }
      const [historyVersion, setHistoryVersion] = React.useState(0)
      const [historyExpanded, setHistoryExpanded] = React.useState(() => {
        const h = historyRef.current
        return Boolean(h && h.entries && h.entries.length > 1 && Number(h.current) < h.entries.length - 1)
      })
      const historyDirty = historyRef.current.entries.length > 1
      // Memoized timeline derivations (P1.3): historyRef.current is mutated in place on
      // every edit/undo/restore/auto1-merge and historyVersion bumps with it. 500-step
      // timelines then cost nothing on selection/highlight/toolbar-only re-renders.
      const historyDerived = React.useMemo(() => {
        const h = historyRef.current
        return { canUndo: historyCanUndo(h), futureCount: historyFutureCount(h), blocks: historyBlocks(h) }
      }, [historyVersion])
      const skipAutoSingleRef = React.useRef(false)
      // 自动1 按需计算: remember the last editor state autoSinglePlan produced (or was
      // called on, for a no-op). The plan is a pure fixed-point computation, so when the
      // effect re-runs on that SAME stable state — e.g. the second pass right after auto1
      // itself filled cells, or the toggle-on path that already planned explicitly — the
      // result is known to be empty; skip the call. Every other editor change computes.
      const autoSinglePlannedRef = React.useRef(null)
      const commitHistory = (next, label) => {
        // 续三十三：任何新的普通操作都让旧「逻辑工具结果卡」失效（工具命中路径会在 commitHistory 之后再 setToolResult 新卡）。
        setToolResult(null)
        if (!next) return false
        if (next === editorRef.current) return false
        const h = historyRef.current
        // QA 2026-12-27: a new operation made while looking back truncates the future branch;
        // replace the old "后面的 N 个历史节点保留为灰色" lookback message with what really happened
        // (otherwise the stale look-back feedback stays on screen ~3s next to a truncated timeline).
        const droppedFuture = Math.max(0, h.entries.length - 1 - h.current)
        const kept = h.entries.slice(0, h.current + 1)
        kept.push({ label: String(label || '修改'), state: historyStateOf(next), kind: 'edit' })
        while (kept.length > HISTORY_MAX + 1) kept.shift()
        h.entries = kept
        h.current = kept.length - 1
        editorRef.current = next
        setEditor(next)
        setHistoryVersion((v) => v + 1)
        if (droppedFuture > 0) {
          showFeedback('已从回看处继续：已丢弃后面的 ' + String(droppedFuture) + ' 个后续节点（新操作已记入时间轴，可撤销）', true, Boolean(pin))
        }
        return true
      }
      // 续二十七: recognition-only notes (inert patterns such as 成环/成鱼 with nothing to delete) are
      // also recorded in the timeline so the exported record / history shows what the tool recognized
      // (user: 「我希望识别的简化信息也在历史记录里」). Same-state node: undo pops it without board change.
      const appendHistoryNote = (label) => {
        const h = historyRef.current
        if (!h) return false
        const droppedFuture = Math.max(0, h.entries.length - 1 - h.current)
        const kept = h.entries.slice(0, h.current + 1)
        kept.push({ label: String(label || '识别'), state: historyStateOf(editorRef.current), kind: 'edit' })
        while (kept.length > HISTORY_MAX + 1) kept.shift()
        h.entries = kept
        h.current = kept.length - 1
        setHistoryVersion((v) => v + 1)
        if (droppedFuture > 0) showFeedback('已从回看处继续：已丢弃后面的 ' + String(droppedFuture) + ' 个后续节点（识别已记入时间轴）', true, Boolean(pin))
        return true
      }
      // Consequence-only changes (双值 auto white re-sync) amend the current node snapshot
      // instead of creating an extra history node.
      const amendHistory = (next) => {
        const h = historyRef.current
        if (h && h.entries[h.current]) h.entries[h.current].state = historyStateOf(next)
      }
      // Legacy 假设 visuals: an old active assumption trial still renders its tint/red
      // rings; new edits no longer create trials (填数 is recorded in the unified history).
      const assumeView = React.useMemo(() => assumptionViewFor(editor), [editor])
      const [biLocalAuto, setBiLocalAuto] = React.useState(() => loadBiLocalAuto(editor.candColors))
      // 自动1 (auto single, key N): while on, any empty cell whose remaining candidates are
      // exactly 1 digit is filled automatically, and (classic) any digit with only ONE
      // legal candidate position left in a row/column/box (hidden single) is filled too;
      // cascading until stable, conflicts skipped. In-memory per card; reset clears; each
      // auto-fill batch is one unified-history node.
      const [autoSingle, setAutoSingle] = React.useState(false)
      // 只删候选 switch (candidate tool): persisted browser preference (not board state),
      // not reset by 重做. When on, candidate digit actions only delete existing candidates.
      const [candidateDeleteOnly, setCandidateDeleteOnly] = React.useState(() => loadCandidateDeleteOnly())
      const candidateDeleteOnlyRef = React.useRef(candidateDeleteOnly)
      candidateDeleteOnlyRef.current = candidateDeleteOnly
      // Reactive 双值: once enabled, every board/candidate change re-syncs the white boxes
      // to the CURRENT bi-local set (stale whites removed, new uncoloured bi-local candidates
      // get white, candidates with another colour are preserved). Consequences amend the
      // current history node (no extra node); the user's own toggle is a history node.
      React.useEffect(() => {
        if (!biLocalAuto) return
        const next = syncBiLocalWhites(editor, editorToModel(base, editor))
        if (next === editor) return
        amendHistory(next)
        editorRef.current = next
        setEditor(next)
      }, [editor, biLocalAuto, base])
      // Reactive 自动1: after any board/candidate change, fill all naked singles and
      // classic hidden singles until stable. The auto batch is a CONSEQUENCE of the
      // operation that triggered it, so it is merged into that operation's task/node:
      // the node's state becomes fill+auto1 and its label gains a concise suffix —
      // `填 r4c1=2` → `填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）`; one 撤销 undoes the
      // whole task. An explicit N-toggle batch (toggle-on) or any auto batch with no
      // preceding user edit node stays its own `自动1：填入 …` node. Skipped right after
      // a timeline rollback so a restored older node is not immediately overwritten.
      React.useEffect(() => {
        if (!autoSingle) return
        if (skipAutoSingleRef.current) { skipAutoSingleRef.current = false; return }
        if (autoSinglePlannedRef.current === editor) return
        const plan = autoSinglePlan(editor)
        autoSinglePlannedRef.current = plan.editor
        if (!plan.filled.length) return
        // 2026-12-27 late night (续十, user): 自动1 fills are automatic — they must NOT switch
        // the shared highlight digit. If the plan fills the currently selected cell, remember
        // that exact post-auto1 (selected-cell:digit) signature so the selection-driven
        // auto-highlight effect below skips it (e.g. 高亮 7, delete a candidate so the selected
        // cell is auto-filled with 3 → 高亮 stays 7, not 3).
        noteAutoSingleHighlightSkip(plan)
        const detail = autoSingleMessage(plan.filled, plan.skipped)
        const h = historyRef.current
        const cur = h && h.entries && h.entries[h.current]
        const curLabel = cur ? String(cur.label || '') : ''
        const currentIsLast = Boolean(h && cur && h.current === h.entries.length - 1)
        const canMerge = Boolean(currentIsLast && cur && cur.kind === 'edit' && !/^自动1[：:]/.test(curLabel))
        if (canMerge) {
          cur.state = historyStateOf(plan.editor)
          cur.label = autoSingleMergedLabel(curLabel, plan.filled)
          editorRef.current = plan.editor
          setEditor(plan.editor)
          setHistoryVersion((value) => value + 1)
          setLinkFrom(null)
          showFeedback('自动1：填入 ' + detail + '；已并入「' + curLabel + '」任务（撤销一次整步回退）', true, Boolean(pin))
          return
        }
        commitHistory(plan.editor, '自动1：填入 ' + detail)
        setLinkFrom(null)
        showFeedback('自动1：填入 ' + detail, true, Boolean(pin))
      }, [editor, autoSingle])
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
      const [mode, setMode] = React.useState(() => (logicToolsActive && logicToolsDefault ? 'tools' : DEFAULT_TOOL))
      // 续十八 (v2 逻辑工具): candidate multi-select (cell:digit keys, transient view state) +
      // last tool result/pattern marks. Never persisted, never in stateId/history snapshots.
      const [toolSel, setToolSel] = React.useState([])
      const toolSelRef = React.useRef(toolSel)
      toolSelRef.current = toolSel
      // 续二十二 (21:43 user): 「所有工具…默认开启多选候选数和多选格」— entering the 工具 tab
      // auto-enables 多选 (so empty-cell clicks toggle a multi-cell selection the tool can use);
      // if we turned it on ourselves we restore it when leaving 工具.
      const multiToolAutoRef = React.useRef(false)
      const [toolResult, setToolResult] = React.useState(null)
      // 续三十七：逻辑工具预览层（数链：画出链 + 标删数 + 执行；其它工具：命中后红线/幽灵删除线保留到下一次编辑）。
      const [chainPreview, setChainPreview] = React.useState(null)
      const chainPreviewRef = React.useRef(null)
      chainPreviewRef.current = chainPreview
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
      // Grouped chain endpoint state (Grouped X-Chain / 超X链): `linkGrouped` is the 分组
      // state button (group-building mode); `groupDraft` holds the pending group being
      // clicked together ({digit, cells}); pressing 分组 again commits it as a chain
      // endpoint (links to the pending source, or becomes the source when none).
      const [linkGrouped, setLinkGrouped] = React.useState(false)
      const [groupDraft, setGroupDraft] = React.useState(null)
      const [linksHidden, setLinksHidden] = React.useState(() => loadLinksHidden())
      const linksHiddenRef = React.useRef(linksHidden)
      linksHiddenRef.current = linksHidden
      // ALS mark tool (view-only): which notation layers are currently shown.
      // Not persisted (new card / refresh starts visible); never enters snapshots/stateId.
      const [alsLayers, setAlsLayers] = React.useState(() => alsAllLayers())
      const alsNotationCount = Array.isArray(editor.als) ? editor.als.length : 0
      // ALS builder (classic): the ALS tab is always present; with no marks it opens
      // the builder, and the user only specifies the A/B/C cell groups. Everything
      // else (digits, X/Y, Z, targets, eliminations) is derived by buildAlsXyWing.
      const [alsBuild, setAlsBuild] = React.useState(null)
      const alsBuildActive = isClassic && mode === 'als' && (alsBuild !== null || alsNotationCount === 0)
      const alsBuildInfo = React.useMemo(() => {
        const groups = alsBuild && alsBuild.groups ? alsBuild.groups : {}
        const out = {}
        for (const gid of ALS_GROUP_IDS) out[gid] = alsBuildGroupInfo(editor, groups[gid] || [])
        return out
      }, [editor, alsBuild])
      const alsDraftRender = React.useMemo(() => {
        if (!alsBuildActive) return null
        const groups = {}
        for (const gid of ALS_GROUP_IDS) groups[gid] = { cells: alsBuildInfo[gid].cells, valid: alsBuildInfo[gid].valid }
        return { groups }
      }, [alsBuildActive, alsBuildInfo])
      React.useEffect(() => {
        if (alsNotationCount === 0) setAlsLayers(alsAllLayers())
        if (alsNotationCount > 0 && alsBuild) setAlsBuild(null)
      }, [alsNotationCount, alsBuild])
      const handleAlsToggleLayer = (layer) => {
        if (ALS_LAYER_KEYS.indexOf(layer) < 0) return
        setAlsLayers((prev) => {
          const cur = normalizeAlsLayers(prev)
          const next = Object.assign({}, cur, { [layer]: !cur[layer] })
          // Turning off the last group/target while X/Y/Z flags stayed on leaves nothing
          // paintable → normalize to "everything off" so the 隐藏/显示 button and the
          // X/Y/Z/target option buttons all agree (显示 pressed, all layer chips off).
          if (!alsMarksVisible(next)) return alsAllLayers(false)
          return next
        })
      }
      const handleAlsHideAll = () => setAlsLayers(alsAllLayers(false))
      const handleAlsShowAll = () => setAlsLayers(alsAllLayers())
      const emptyAlsBuild = () => ({ active: 'A', groups: { A: [], B: [], C: [] } })
      const currentAlsBuild = () => alsBuild || emptyAlsBuild()
      // 续三十（2026-12-29 13:38 user「ALS 工具…按照用户选的候选数或者候选格子来推断 A B C 分别是什么，
      // 不要再手动改了」）：命中后统一落 notation + 时间轴节点；手动分组与按选区推断共用。
      const applyAlsResult = (current, res, source) => {
        if (!current || !res || !res.ok || !res.notation) return false
        const notation = res.notation
        const next = Object.assign({}, current, { als: [notation] })
        const x = notation.rc[0].digit
        const y = notation.rc[1].digit
        setLinkFrom(null)
        setAlsLayers(alsAllLayers())
        setAlsBuild(null)
        const inferred = source === 'infer'
        commitHistory(next, (inferred ? 'ALS：按选区推断 ALS-XY-Wing' : '构建 ALS XY-Wing') + '：X=' + String(x) + ' Y=' + String(y) + ' Z=' + notation.z.join(','))
        showFeedback((inferred ? '已按选区推断 ALS XY-Wing' : '已生成 ALS XY-Wing') + '：A ' + String(notation.groups.A.cells.length) + ' 格 / B ' + String(notation.groups.B.cells.length) + ' 格 / C ' + String(notation.groups.C.cells.length) + ' 格；X=' + String(x) + '（A–C）、Y=' + String(y) + '（B–C）、Z=' + notation.z.join(',') + ' → 删 ' + alsEliminationPairs(notation).map((e) => e.cell + ':' + String(e.digit)).join('、') + '（标注层，不改候选/填数/stateId；可撤销）', true, Boolean(pin))
        return true
      }
      const handleAlsBuildGroup = (group) => {
        if (ALS_GROUP_IDS.indexOf(group) < 0) return
        const cur = currentAlsBuild()
        setAlsBuild({ active: group, groups: { A: (cur.groups.A || []).slice(), B: (cur.groups.B || []).slice(), C: (cur.groups.C || []).slice() } })
        const info = alsBuildGroupInfo(editorRef.current, cur.groups[group] || [])
        showFeedback('ALS 构建：当前写入 ' + group + ' 组（' + info.count + ' 格 / ' + info.candidateCount + ' 候选' + (info.count ? (info.valid ? ' ✓ ALS' : ' ✗ 还不是 ALS') : '') + '）；点盘面空格加入/移出该组；数字键 1/2/3 切组，4 生成，5 清空，6 取消', true, Boolean(pin))
      }
      const handleAlsBuildCell = (cell) => {
        if (cellIndexOf(cell) < 0) return
        const current = editorRef.current
        if (!current || current.values[cell] !== undefined) {
          showFeedback('ALS 构建：已填/给定格不能加入 ALS 组（只点空格）', false, Boolean(pin))
          return
        }
        const cur = currentAlsBuild()
        const active = ALS_GROUP_IDS.indexOf(cur.active) >= 0 ? cur.active : 'A'
        const groups = { A: (cur.groups.A || []).slice(), B: (cur.groups.B || []).slice(), C: (cur.groups.C || []).slice() }
        const wasIn = groups[active].indexOf(cell) >= 0
        for (const gid of ALS_GROUP_IDS) groups[gid] = groups[gid].filter((c) => c !== cell)
        if (!wasIn) { groups[active].push(cell); groups[active].sort(cellIndexOf) }
        setAlsBuild({ active, groups })
        setFocused(true)
        setLinkFrom(null)
        focusRoot()
        if (pin) { setPinEditing(true); clearPinFeedback() }
        const info = alsBuildGroupInfo(current, groups[active])
        showFeedback('ALS 构建：' + (wasIn ? '移出 ' : '加入 ') + active + ' 组 ' + cell + ' → ' + active + ' 组 ' + info.count + ' 格 / ' + info.candidateCount + ' 候选' + (info.count ? (info.valid ? ' ✓ ALS' : '（需 N+1=' + String(info.count + 1) + ' 个候选，当前还不是 ALS）') : ''), true, Boolean(pin))
      }
      const handleAlsBuildClear = () => {
        const cur = currentAlsBuild()
        setAlsBuild({ active: ALS_GROUP_IDS.indexOf(cur.active) >= 0 ? cur.active : 'A', groups: { A: [], B: [], C: [] } })
        showFeedback('ALS 构建：已清空 A/B/C 三组选格', true, Boolean(pin))
      }
      const handleAlsBuildCancel = () => {
        setAlsBuild(null)
        setLinkFrom(null)
        clearSelection()
        if (mode === 'als' && alsNotationCount === 0) setMode(fallbackMode)
        showFeedback('已取消 ALS 构建', true, Boolean(pin))
      }
      const handleAlsBuildGenerate = () => {
        const current = editorRef.current
        if (!current) return
        const cur = currentAlsBuild()
        const manual = ALS_GROUP_IDS.every((gid) => (cur.groups[gid] || []).length > 0)
        const selCells = selectedCellsRef.current.slice()
        const selKeys = toolSelRef.current.slice()
        if (manual) {
          const res = buildAlsXyWing(current, cur.groups)
          if (!res || !res.ok) {
            showFeedback('ALS 构建失败：' + ((res && res.message) || '无法推导 X/Y/Z/目标'), false, Boolean(pin))
            return
          }
          applyAlsResult(current, res, 'manual')
          return
        }
        if (selCells.length || selKeys.length) {
          // 没手动分组 → 按选区（选中的格 + 选中的候选所在的格）自动推断 A/B/C。
          const res = inferAlsXyWing(current, { selection: selCells, selectedCandidates: selKeys })
          if (!res || !res.ok) {
            showFeedback('ALS 自动推断失败：' + ((res && res.message) || '未识别到 ALS-XY-Wing') + '；可调整选区再点「生成」，或手动选 A/B/C 三组', false, Boolean(pin))
            return
          }
          applyAlsResult(current, res, 'infer')
          return
        }
        showFeedback('ALS 构建失败：请先选候选/格（按选区自动推断 A/B/C），或手动选 A/B/C 三组后点「生成」', false, Boolean(pin))
      }
      // 续三十七（用户 11:57：「ALS 子菜单里加一个『执行』按钮，执行删数操作」）：
      // 生成/推断只画 ALS 标注；「执行」把 notation.targets 的候选真正删掉（一步记入统一时间轴，可撤销）。
      // 保留 ALS 标注（目标候选删掉后以 ghost/删除线继续显示）；不动其它候选色/链/双色。
      const handleAlsExecute = () => {
        const cur = editorRef.current
        if (!cur || !Array.isArray(cur.als) || !cur.als.length) {
          showFeedback('ALS 执行：还没有 ALS 标注——先按选区「推断」或选 A/B/C 组「生成」，再点「执行」删数', false, Boolean(pin))
          return
        }
        const pairs = []
        const seenPair = new Set()
        for (const notation of cur.als) {
          for (const p of (alsEliminationPairs(notation) || [])) {
            const key = p.cell + ':' + Number(p.digit)
            if (!seenPair.has(key)) { seenPair.add(key); pairs.push({ cell: p.cell, digit: Number(p.digit) }) }
          }
        }
        if (!pairs.length) {
          showFeedback('ALS 执行：当前 ALS 标注没有目标删数（无 targets）', false, Boolean(pin))
          return
        }
        let next = cur
        const applied = []
        for (const p of pairs) {
          const before = next
          next = applyEditorAction(next, { type: 'candidate', cell: p.cell, digit: p.digit, removeOnly: true })
          if (next !== before) applied.push(p)
        }
        if (!applied.length) {
          showFeedback('ALS 执行：目标候选已不存在（已删/未标记），没有可删项；可点「清除」移除 ALS 标注后重建', true, Boolean(pin))
          return
        }
        if (typeof pruneEditorAnnotations === 'function') next = pruneEditorAnnotations(next)
        // 续四十二（12-30 13:36 用户「无论是执行完还是撤销，工具产生的 notation 都清掉」）：
        // 执行 ALS 删数后不再保留 ALS 标注/ghost——同一历史节点里把 als 清掉；撤销可回到执行前。
        next = Object.assign({}, next, { als: [] })
        const listTxt = applied.map((p) => p.cell + ':' + String(p.digit)).join('、')
        commitHistory(next, '执行 ALS 删数：' + listTxt)
        setAlsBuild(null)
        const left = pairs.length - applied.length
        showFeedback('已执行 ALS 删数：' + listTxt + (left > 0 ? '（其余 ' + String(left) + ' 个目标候选已不存在）' : '') + '；已记入时间轴，可撤销；ALS 标注已清除', true, Boolean(pin))
      }
      // ALS 清除: removes ONLY the `als` annotation layer (A/B/C, X/Y, Z, target/ghosts);
      // candColors/links/twoNets/fills/values/candidates stay. On classic the tab remains
      // and switches to the builder; on chaos the tab disappears with the last notation.
      const handleAlsClear = () => {
        const cur = editorRef.current
        if (!cur || !Array.isArray(cur.als) || cur.als.length === 0) return
        const next = Object.assign({}, cur, { als: [] })
        setLinkFrom(null)
        setAlsLayers(alsAllLayers())
        setAlsBuild(null)
        commitHistory(next, '清除 ALS 标注')
        if (mode === 'als') setMode(fallbackMode)
        showFeedback('已清除 ALS 标注（A/B/C、X/Y、Z、目标/幽灵）；候选色/链/双色/填数未动；' + (isClassic ? '再选好 A/B/C 三组所有格后点 ALS 可重新推断；' : '') + '可用「撤销」或「重做」还原', true, Boolean(pin))
      }
      const initialUiState = (() => {
        const loadedUi = loadedDraftRef.current && loadedDraftRef.current.ui
        if (loadedUi) return { selection: normalizeSelectedCells(loadedUi.selection), multi: Boolean(loadedUi.multi) }
        const baseSelection = normalizeSelectedCells(base.selection)
        // base.multi is explicit (false = 多选 off even when Ctrl selected 2+ cells).
        const baseMulti = typeof base.multi === 'boolean' ? base.multi : baseSelection.length > 1
        return { selection: (baseMulti || baseSelection.length > 1) ? baseSelection : [], multi: baseMulti }
      })()
      const [selectedCells, setSelectedCells] = React.useState(() => initialUiState.selection)
      const [multiMode, setMultiMode] = React.useState(() => initialUiState.multi)
      const selected = selectedCells.length ? selectedCells[selectedCells.length - 1] : null
      selectedCellsRef.current = selectedCells
      multiModeRef.current = multiMode
      // 续三十三（产品测试 BUG-2）：用户开始新选区（工具命中后选区被清空 → 新选区非空）时，旧结果卡立即失效；
      // 命中后清空选区（新签名为空）不清结果卡；撤销/重做/回看/手动操作/切页签另由各处 setToolResult(null) 清理。
      const toolSelSig = selectedCells.slice().sort().join(',') + '|' + toolSel.slice().sort().join(',')
      const toolSelSigRef = React.useRef(toolSelSig)
      React.useEffect(() => {
        const prev = toolSelSigRef.current
        toolSelSigRef.current = toolSelSig
        if (prev !== toolSelSig && toolSelSig.replace(/\|/g, '') !== '') setToolResult(null)
      }, [toolSelSig])
      // 续二十二: /v2/ opens directly on the 工具 tab → default multi-select cells there too.
      React.useEffect(() => {
        if (mode === 'tools' && logicToolsActive && !multiModeRef.current) {
          multiModeRef.current = true
          setMultiMode(true)
          multiToolAutoRef.current = true
        }
      }, [])
      if (!selectAnchorRef.current && selectedCells.length) selectAnchorRef.current = selectedCells[selectedCells.length - 1]
      highlightDigitRef.current = highlightDigit
      const [focused, setFocused] = React.useState(false)
      const [hovered, setHovered] = React.useState(false)
      const [feedback, setFeedback] = React.useState({ text: '', ok: true })
      const [pinFeedback, setPinFeedback] = React.useState({ text: '', ok: true })
      const [busy, setBusy] = React.useState('')
      const [pin, setPin] = React.useState(null)
      const [minimized, setMinimized] = React.useState(false)
      const [pinEditing, setPinEditing] = React.useState(false)
      const [pinZoom, setPinZoomState] = React.useState(() => (typeof window === 'undefined' ? 1 : loadPinZoom()))
      const zoomRef = React.useRef(pinZoom)
      const pinchRef = React.useRef(false)
      const displayModel = React.useMemo(() => editorToModel(base, editor), [base, editor])
      // 续三十七：盘面状态变了（编辑/撤销/重做/回看）→ 清掉逻辑工具预览层（含已执行后的删除线标记）；
      // 执行预览时 pv.stateId 已设为执行后的 stateId，所以本次只清旧预览、不破坏刚执行的标记。
      React.useEffect(() => {
        const pv = chainPreviewRef.current
        if (!pv) return
        if (pv.stateId === displayModel.state.stateId) return
        chainPreviewRef.current = null
        setChainPreview(null)
      }, [displayModel.state.stateId])
      // 续十八 (v2 逻辑工具): drop selected candidates that disappeared (filled / removed / undo look-back).
      React.useEffect(() => {
        if (!toolSelRef.current.length) return
        const kept = toolSelRef.current.filter((k) => {
          const parts = String(k).split(':')
          const cell = parts[0]
          const d = Number(parts[1])
          return Boolean(cell) && Number.isInteger(d) && displayModel.values.get(cell) === undefined && (displayModel.candidates.get(cell) || []).indexOf(d) >= 0
        })
        if (kept.length !== toolSelRef.current.length) { toolSelRef.current = kept; setToolSel(kept) }
      }, [displayModel])
      // ONE shared highlight state (`highlightDigit`, 0 = off). Selecting a filled
      // cell sets it to that cell's digit — exactly like clicking the matching 高亮
      // digit button — so the 高亮 buttons (and the pinned overlay) read/write the
      // same state. Selecting an empty cell clears it; editing the selected cell
      // (e.g. filling it) updates it too. The old implicit selectedValueDigit
      // fallback is gone; there is no second source of truth.
      const selectedEntry = selected ? displayModel.values.get(selected) : null
      const selectedValueDigit = selectedEntry ? Number(selectedEntry.digit) : 0
      const autoHlSigRef = React.useRef('')
      // 续十: one-shot skip for a selected cell that was just auto-filled by 自动1 — auto1 is
      // automatic, so it must not switch the shared highlight digit (only explicit actions do).
      // Stored with the auto1 output editor so a later unrelated selection can never match it.
      const autoHlSkipRef = React.useRef(null)
      const noteAutoSingleHighlightSkip = (plan) => {
        const selCells = selectedCellsRef.current || []
        const selCell = selCells.length ? selCells[selCells.length - 1] : ''
        const filled = selCell ? (plan.filled || []).find((f) => f.cell === selCell) : null
        autoHlSkipRef.current = filled ? { sig: selCell + ':' + String(filled.digit), editor: plan.editor } : null
      }
      const patternHighlight = (prev) => (prev === 'xy' ? 'xy' : 0)
      React.useEffect(() => {
        const sig = (selected || '') + ':' + String(selectedValueDigit || 0)
        if (autoHlSigRef.current === sig) return
        const skip = autoHlSkipRef.current
        if (skip) {
          autoHlSkipRef.current = null
          if (skip.sig === sig && skip.editor === editor) {
            // auto1 just filled the selected cell (or the N-toggle batch did): remember the
            // post-fill signature but keep the highlight digit exactly as it was.
            autoHlSigRef.current = sig
            return
          }
        }
        const prevSig = autoHlSigRef.current
        autoHlSigRef.current = sig
        // Explicit digit-focus switches only:
        //  - selecting a filled cell sets its digit (handled here and in selectCell);
        //  - filling a cell sets the filled digit;
        //  - clearing a filled selected cell / undo drops the digit focus (pattern views stay).
        // Selecting an EMPTY cell (single or multi) and Escape/deselect never clear the
        // highlight: it is sticky until another explicit highlight/fill/filled-cell/清除/0.
        if (selectedValueDigit) { highlightCellRef.current = selected || null; setHighlightDigit(selectedValueDigit); return }
        if (selected) {
          const prevCell = prevSig.split(':')[0]
          const prevDigit = Number(prevSig.split(':')[1]) || 0
          // 续十: only drop the digit focus when that digit IS the current highlight — an
          // auto1-filled selected cell never set the highlight, so undoing it keeps e.g. 高亮 7.
          if (prevCell === selected && prevDigit !== 0 && Number(highlightDigitRef.current) === prevDigit) { highlightCellRef.current = null; setHighlightDigit((prev) => patternHighlight(prev)) }
        }
      }, [selected, selectedValueDigit])
      const initialAnnotationsSig = React.useMemo(() => annotationsSignature(initial), [initial])
      const editorAnnotationsSig = React.useMemo(() => annotationsSignature(editor), [editor])
      const annotationsDirty = editorAnnotationsSig !== initialAnnotationsSig
      const initialPuzzleAnnotationsSig = React.useMemo(() => annotationsSignature(puzzleInitial), [puzzleInitial])
      const puzzleInitialModel = React.useMemo(() => editorToModel(base, puzzleInitial), [base, puzzleInitial])
      const atPuzzleInitial = displayModel.state.stateId === puzzleInitialModel.state.stateId && editorAnnotationsSig === initialPuzzleAnnotationsSig
      const baseAtPuzzleInitial = base.state.stateId === puzzleInitialModel.state.stateId && annotationsSignature(initial) === initialPuzzleAnnotationsSig
      // edited: differs from the card base (已改 badge/draft), unless the board is at
      // 题目最初 (e.g. after 重做 on a snapshot-base card) — then it is clean again.
      const edited = !atPuzzleInitial && (displayModel.state.stateId !== base.state.stateId || annotationsDirty)
      const canReset = !atPuzzleInitial
      // Sticky editor state: once a selection, multi-select mode or a highlight is
      // active, the toolbar must not vanish just because focus/hover left the card
      // (clicking 多选 in some browsers blurs the figure; clicking outside/typing
      // in the composer also drops focus). Focus loss alone never clears them.
      const keepEditorState = () => multiModeRef.current || selectedCellsRef.current.length > 1 || highlightDigitRef.current !== 0
      const showToolbar = alwaysShowToolbar || (!pin && (focused || hovered || multiMode || selectedCells.length > 0 || highlightDigit !== 0))
      // P2: only the newest chat card owns the pin controller + /live push; other cards
      // attach ZERO pin scroll/resize/wheel listeners and no /live timer/interval.
      const isLatestCard = useIsLatestCard(rootRef, pinEnabled && !sidebarMode)
      const pinActive = pinEnabled && isLatestCard

      const clearSelection = (opts) => {
        const keepMulti = Boolean(opts && opts.keepMulti)
        selectedCellsRef.current = []
        selectAnchorRef.current = null
        if (!keepMulti) multiModeRef.current = false
        setSelectedCells([])
        if (!keepMulti) setMultiMode(false)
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
      // 续十七 (2026-12-28 17:17 user): 「删除候选数，不要触发当前选中格子的 unfocus」.
      // 旧规则（续十/续十二 补）在删掉高亮数字候选后把该格从选区里去掉（为了“蓝底退场”）；
      // 现在改为：删候选/自动清候选/全标/撤销都不再动选区——选中格保持选中与工具条；
      // 高亮底只作用于未选中的同数字候选格（hlTintList 按当前候选重算），候选删掉后自然退场；
      // 选中格保持“选中蓝”（续六：选中就是选中，只有选中/未选中两态）。
      // 选区只由显式选择动作 / Escape / 高亮切换（多选时）改变。
      // 高亮数切换 → 多选取消 (Phase 0, 2026-12-26): the old rule cleared ANY 2+ box on a
      // highlight switch. Now only the explicit 多选 mode's boxes are cancelled (多选 ON:
      // H/XY, clicking a filled cell, filling a digit… clear the boxes while the 多选
      // button itself stays ON, exactly as before). One-shot / Ctrl / Shift pure
      // selections are NOT cleared by a highlight switch, so batch fills and H/XY keep
      // the selected cells (the user asked for selection to survive actions).
      const lastHighlightValueRef = React.useRef(highlightDigit)
      // 2026-12-27 晚（续六）: in 多选 ON, clicking a filled cell whose digit differs from the
      // current 高亮 switches the highlight AND makes that clicked cell the fresh selection
      // (blue) — the highlight-switch rule cancels the OLD boxes, not the cell just clicked.
      // The guard lets that one explicit selection survive the effect below.
      const skipMultiCancelOnHighlightRef = React.useRef(false)
      React.useEffect(() => {
        const prev = lastHighlightValueRef.current
        lastHighlightValueRef.current = highlightDigit
        if (prev === highlightDigit) return
        if (multiModeRef.current) {
          if (skipMultiCancelOnHighlightRef.current) { skipMultiCancelOnHighlightRef.current = false; return }
          clearSelection({ keepMulti: true })
        }
      }, [highlightDigit])
      const applyPinZoom = React.useCallback((next) => {
        const value = clampPinZoom(next)
        zoomRef.current = value
        setPinZoomState(value)
        try { if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(PIN_ZOOM_KEY, String(value)) } catch { /* ignore */ }
      }, [])
      const zoomStep = (factor) => applyPinZoom((zoomRef.current || 1) * factor)

      // ---- Drafts (P1.2) -----------------------------------------------------------
      // Main draft (editor + timeline) is debounced 360ms and flushed on pagehide /
      // visibilitychange(hidden) / unmount. Selection+多选 live in a separate tiny key so
      // pure selection clicks never rewrite the full payload. Tab/sidebar visibility and
      // hover/highlight/feedback changes never touch the main draft effect.
      const draftTimerRef = React.useRef(null)
      const draftPendingRef = React.useRef(null)
      const draftFlushRef = React.useRef(() => {})
      draftFlushRef.current = () => {
        if (draftTimerRef.current) { clearTimeout(draftTimerRef.current); draftTimerRef.current = null }
        const pending = draftPendingRef.current
        draftPendingRef.current = null
        if (pending) saveDraft(base, sessionId, pending.editor, draftScope, pending.history)
      }
      React.useEffect(() => {
        if (draftTimerRef.current) { clearTimeout(draftTimerRef.current); draftTimerRef.current = null }
        // 重做 (2026-12-27 late) keeps the timeline (… → 重启) and the clean 题目最初 board
        // in the draft (entries.length > 1), so refresh stays at 题目最初 with the restart
        // node and never resurrects a snapshot-base card's old progress. A pristine card
        // (only 开始, base already = 题目最初) still clears the draft.
        if (edited || historyRef.current.entries.length > 1 || (!baseAtPuzzleInitial && atPuzzleInitial)) {
          draftPendingRef.current = { editor, history: historyRef.current }
          draftTimerRef.current = setTimeout(() => {
            draftTimerRef.current = null
            draftFlushRef.current()
          }, DRAFT_SAVE_DEBOUNCE_MS)
        } else {
          draftPendingRef.current = null
          clearDraftMain(base, sessionId, draftScope)
        }
      }, [base, sessionId, editor, edited, draftScope, historyVersion, atPuzzleInitial, baseAtPuzzleInitial])
      // Small UI-only key: selection + 多选 (never rewrites the main draft; <1KB write).
      React.useEffect(() => {
        saveDraftUi(base, sessionId, draftScope, { selection: selectedCells, multi: multiMode })
      }, [base, sessionId, selectedCells, multiMode, draftScope])
      // Flush a pending debounced main draft when the page is hidden / unloaded / unmounted
      // so refresh never loses the last edit; never on every render. P2: all cards share ONE
      // pagehide/beforeunload/visibilitychange registry (baseline: 3 listeners per card).
      React.useEffect(() => {
        if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
        const flush = () => { if (draftFlushRef.current) draftFlushRef.current() }
        const unregister = registerDraftFlush(flush)
        return () => {
          unregister()
          flush()
        }
      }, [])

      // Single live-state push channel (P2/P3): the sidebar pushes to /sudoku-board/sidebar
      // while its pane is visible; only the newest chat card pushes to /sudoku-board/live
      // (paused while the sidebar is the active editor or the tab is hidden). One pipeline:
      // edits only (debounce 200ms sidebar / 260ms card), 10s heartbeat, hidden/unfocused
      // gating, unchanged-signature skip (stateId | annotationsSignature | history.current;
      // selection/多选 are read from refs at push time and never trigger a POST by
      // themselves — the next edit carries them), failure resets the signature for retry.
      useLivePush({
        enabled: sidebarMode ? liveSync : Boolean(sessionId && sessionId !== 'sidebar' && isLatestCard),
        sink: sidebarMode ? 'sidebar' : 'live',
        sessionId,
        base,
        editor,
        displayModel,
        rootRef,
        historyRef,
        selectedCellsRef,
        multiModeRef,
      })

      // 多选 is purely a selection tool for the user (mark cells to focus on): it never
      // inserts a composer quote/reference and never steals focus. Selected cells are
      // carried by the 记录/分析/提示 tag (e.g. @Mefr#stateId:analyze[r2c1,r2c8]).

      React.useEffect(() => () => {
        if (feedbackTimer.current) clearTimeout(feedbackTimer.current)
        if (pinFeedbackTimer.current) clearTimeout(pinFeedbackTimer.current)
        if (longPressRef.current && longPressRef.current.timer) clearTimeout(longPressRef.current.timer)
        if (suppressClickTimerRef.current) { clearTimeout(suppressClickTimerRef.current); suppressClickTimerRef.current = null }
        if (gestureRef.current && typeof gestureRef.current.cancel === 'function') { try { gestureRef.current.cancel() } catch { /* ignore */ } }
        gestureRef.current = null
        activeTouchesRef.current.clear()
        if (endDragRef.current) endDragRef.current()
      }, [])

      // P2: the outside-click handler is only attached while this card actually has
      // interaction state to clear (focus/hover/selection/multi/pin editing/armed reset/
      // pinned overlay/ALS builder). Idle cards attach ZERO document pointerdown listeners.
      const docPointerActive = focused || hovered || selectedCells.length > 0 || multiMode || pinEditing || Boolean(pin) || Boolean(alsBuild)
      const docPointerRef = React.useRef(null)
      docPointerRef.current = (event) => {
        const root = rootRef.current
        if (!root) return
        let inside = false
        try { inside = root.contains(event.target) } catch { inside = false }
        if (inside || hasClass(event.target, '[data-sb-pin]')) return
        // Focus loss / clicking outside must not kill highlight or multi-select.
        // Keep selection + multi mode + highlight while either is active (card, pinned
        // overlay and the right sidebar alike); a plain single-cell selection still
        // clears like before. 多选/selection are persistent state, not one-shot.
        const keep = keepEditorState()
        setFocused(false)
        setHovered(false)
        if (!keep) clearSelection()
        setPinEditing(false)
        try {
          // Blur the actual focused descendant (a toolbar button may hold focus),
          // not just the figure; onRootBlur keeps the sticky state.
          const active = document.activeElement
          if (active && root.contains(active) && typeof active.blur === 'function') active.blur()
          else if (root.contains(document.activeElement)) root.blur()
        } catch { /* ignore */ }
      }
      React.useEffect(() => {
        if (!docPointerActive || typeof document === 'undefined') return undefined
        const listener = (event) => { if (docPointerRef.current) docPointerRef.current(event) }
        document.addEventListener('pointerdown', listener, true)
        return () => document.removeEventListener('pointerdown', listener, true)
      }, [docPointerActive])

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
        if (!pinActive || isSidebarActive() || typeof window === 'undefined' || typeof document === 'undefined' || !root || !boardEl) { clearPin(); return }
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
      }, [pinActive])

      React.useEffect(() => {
        if (!pinActive || typeof window === 'undefined') {
          // No longer the newest card (or pin disabled): drop any pinned-overlay state and
          // attach no scroll/resize/cards listeners at all.
          if (pinnedRef.current) { pinnedRef.current = null; setPin(null) }
          if (minimizedRef.current) { minimizedRef.current = false; setMinimized(false) }
          setPinEditing((prev) => (prev ? false : prev))
          return undefined
        }
        let raf = 0
        const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; updatePin() }) }
        // P2: only the newest card attaches the pin scroll/resize/orientation listeners.
        // Latest-card / sidebar changes are handled by useIsLatestCard → pinActive flips →
        // this effect mounts/unmounts (no cards-changed/sidebar-open-changed listener here).
        const events = ['scroll', 'resize', 'orientationchange']
        events.forEach((name) => window.addEventListener(name, schedule, name === 'scroll'))
        schedule()
        return () => {
          if (raf) cancelAnimationFrame(raf)
          events.forEach((name) => window.removeEventListener(name, schedule, name === 'scroll'))
        }
      }, [updatePin, pinActive])

      React.useEffect(() => {
        if (!pinActive) return undefined
        const raf = requestAnimationFrame(() => updatePin())
        return () => cancelAnimationFrame(raf)
      }, [updatePin, pinActive, editor, mode, selectedCells, pin, minimized, pinEditing, pinZoom])

      // Desktop wheel/trackpad zoom over the expanded panel (button anchor fixed).
      React.useEffect(() => {
        if (!pinActive || !pin || typeof window === 'undefined') return undefined
        const onWheel = (event) => {
          if (!pinnedRef.current || minimizedRef.current || !hasClass(event.target, '[data-sb-pin]')) return
          const delta = Number(event.deltaY) || 0
          if (!delta) return
          if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          applyPinZoom((zoomRef.current || 1) * (delta < 0 ? 1.12 : 1 / 1.12))
        }
        window.addEventListener('wheel', onWheel, { passive: false, capture: true })
        return () => window.removeEventListener('wheel', onWheel, { capture: true })
      }, [pinActive, pin, applyPinZoom])

      // Touch pinch zoom (two pointers in the panel); drag is cancelled while
      // pinching and the click after a pinch is suppressed.
      React.useEffect(() => {
        if (!pinActive || !pin || typeof window === 'undefined') return undefined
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
      }, [pinActive, pin, applyPinZoom])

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
      // Stale local draft guard: 回退 (backtrack) / apply rewrites current-card with a new
      // updatedAt. A draft saved before that must not resurrect the old (possibly
      // contradictory) board after refresh — drop it and show the base card again.
      // Fetches only when a draft was actually loaded; offline/failed fetch keeps the draft.
      React.useEffect(() => {
        const loaded = loadedDraftRef.current
        if (skipStaleDraftGuard) return undefined
        if (!loaded || !loaded.savedAt || typeof fetch !== 'function') return undefined
        let cancelled = false
        fetch('/sudoku-board/current-card', { credentials: 'same-origin', cache: 'no-store' })
          .then((res) => (res && res.ok ? res.json() : null))
          .then((body) => {
            if (cancelled || !body || !body.updatedAt) return
            const serverAt = Date.parse(body.updatedAt) || 0
            if (!serverAt || serverAt <= loaded.savedAt) return
            const fresh = initial
            historyRef.current = { entries: [{ label: '开始', state: historyStateOf(fresh), kind: 'start' }], current: 0 }
            setHistoryExpanded(false)
            skipAutoSingleRef.current = true
            editorRef.current = fresh
            setEditor(fresh)
            setAlsBuild(null)
            setLinkFrom(null)
            setHistoryVersion((value) => value + 1)
            clearDraft(base, sessionId, draftScope)
            showFeedback('已加载服务器最新盘面（旧的本地草稿已过期，已丢弃）', true, Boolean(pin))
          })
          .catch(() => { /* offline: keep the local draft */ })
        return () => { cancelled = true }
      }, [])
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
        // Focus loss alone must not invalidate an active highlight or multi-select:
        // keep selection/multi/highlight in those cases (the toolbar stays sticky) —
        // the right sidebar follows the same rule now that 多选/selection are persistent.
        // Plain single-cell selection without highlight/multi still clears on blur.
        if (keepEditorState()) return
        clearSelection()
      }

      // Sticky highlight: selection handlers never clear it on empty cells; see the
      // autoHl effect above and selectCell's explicit filled-cell switch.

      // Unified selection: plain click = single; Ctrl/Cmd+click toggles;
      // Shift+click selects the anchor→clicked rectangle; while multi-select is
      // active (long press / Ctrl / Shift) plain clicks toggle membership.
      const selectCell = (cell, event) => {
        if (suppressCellClickRef.current) {
          suppressCellClickRef.current = false
          if (suppressClickTimerRef.current) { clearTimeout(suppressClickTimerRef.current); suppressClickTimerRef.current = null }
          return
        }
        // Ignored palm / extra-finger touches never select: their trailing click is dropped.
        if (Date.now() < ignoreClickUntilRef.current) return
        if (pin && Date.now() - suppressClickRef.current < 320) return
        if (cellIndexOf(cell) < 0) return
        if (alsBuildActive) {
          // ALS builder only groups EMPTY cells. A filled/given cell tap still behaves like
          // its 高亮 digit button (toggle): the user asked that clicking a filled cell in
          // every tool switches/clears 高亮 instead of doing nothing.
          const alsEntry = displayModel.values.get(cell)
          if (alsEntry) {
            const alsDigit = Number(alsEntry.digit)
            const alsOff = highlightDigitRef.current === alsDigit && highlightCellRef.current === cell
            setHighlightDigit(alsOff ? 0 : alsDigit)
            highlightCellRef.current = alsOff ? null : cell
            setFocused(true)
            focusRoot()
            if (pin) { setPinEditing(true); clearPinFeedback() }
            showFeedback('ALS 构建：已填/给定格不能加入组（只点空格）；' + (alsOff ? '已取消高亮' : '已高亮数字 ' + alsDigit + '（再点该格取消）'), true, Boolean(pin))
            return
          }
          handleAlsBuildCell(cell); return
        }
        const native = event && typeof event === 'object' ? event : {}
        const cur = selectedCellsRef.current.slice()
        const wasMulti = multiModeRef.current
        // Desktop Ctrl/Cmd+click and Shift+click rectangle are PURE selection gestures:
        // they toggle membership / select a rectangle but never switch the 多选 button
        // state (off stays off) and never switch the highlighted digit (clicking a
        // filled cell with a modifier adds/keeps it without changing 高亮).
        const pureModifier = Boolean(native.ctrlKey || native.metaKey || native.shiftKey)
        let next
        let anchor = selectAnchorRef.current || cell
        let multi = wasMulti
        if (native.shiftKey) {
          anchor = selectAnchorRef.current || cell
          next = rangeCells(anchor, cell).filter((c) => c !== cell).concat([cell])
          multi = wasMulti
        } else if (native.ctrlKey || native.metaKey || wasMulti) {
          if (cur.indexOf(cell) >= 0) {
            next = cur.filter((c) => c !== cell)
            if (!next.length) {
              if (wasMulti) {
                setSelectionState([], { anchor: null, multi: true })
                setFocused(true)
                focusRoot()
                if (pin) setPinEditing(true)
                return
              }
              clearSelection(); if (pin) setPinEditing(false); return
            }
            anchor = next[next.length - 1]
          } else { next = cur.concat([cell]); anchor = cell }
          // Ctrl/Cmd keeps the 多选 button state exactly as it was (off stays off, on
          // stays on); only the multi toggle itself changes multiMode. A plain click in
          // multi mode keeps it on.
          multi = wasMulti
        } else { next = [cell]; anchor = cell; multi = false }
        const clickedEntry = displayModel.values.get(cell)
        const glyphTool = mode === 'link' || mode === 'two' || mode === 'candcolor'
        // Glyph-only tools (链 / 双色 / 候选色) act on candidate glyphs; a click on the blank
        // part of a cell is a NORMAL cell selection (2026-12-28 17:35–17:37 user: 双色 selected
        // pair must show blue; 链 blank click should select the cell and keep the highlight,
        // not cancel it). All three glyph tools now share ONE rule: blank cell click selects
        // that cell (blue) and keeps the active 高亮 sticky; clicking a filled cell still
        // switches/toggles 高亮; only candidate-glyph clicks do the tool action. (Old rule
        // from PR #28 / 12-27 daytime cancelled 高亮 + cleared selection for 链/候选色; 双色
        // was fixed in 续六 + 续十四, 链/候选色 were left inconsistent until now.)
        // Pure modifier selection must not let the auto-highlight effect switch 高亮:
        // record the post-click signature before the selection state commits.
        if (pureModifier) {
          const nextLast = next.length ? next[next.length - 1] : ''
          const nextEntry = nextLast ? displayModel.values.get(nextLast) : null
          autoHlSigRef.current = (nextLast || '') + ':' + String(nextEntry ? Number(nextEntry.digit) : 0)
        }
        setSelectionState(next, { anchor, multi })
        // Explicit digit-focus switch: clicking a filled cell = clicking its 高亮 digit
        // button. If that digit is already highlighted, the click toggles the 高亮 OFF
        // (the old always-set behaviour trapped 高亮 in other tools — "点很多下才能换回
        // 去"); a different digit switches to it. Ctrl/Cmd/Shift clicks are pure selection
        // gestures and never touch the highlight; clicking an empty cell in cell tools
        // keeps the current highlight sticky (glyph tools cancel it above).
        if (clickedEntry && !pureModifier) {
          const d = Number(clickedEntry.digit)
          const nextLast = next.length ? next[next.length - 1] : ''
          const nextEntry = nextLast ? displayModel.values.get(nextLast) : null
          // Record the post-click signature so the selection-driven auto-highlight effect
          // does not undo the toggle-off / re-set the digit.
          autoHlSigRef.current = (nextLast || '') + ':' + String(nextEntry ? Number(nextEntry.digit) : 0)
          // 多选 ON (2026-12-27 晚（续六）user: 「选中就是选中，没选中就是没选中」「刚点它的时候
          // 它不是蓝色」): a plain click on a filled cell ALWAYS selects it (blue) / toggles
          // membership — never "highlight only, not selected":
          //  - same digit as the current 高亮: pure checkbox toggle (add/remove; highlight stays);
          //  - a different digit (or 高亮 0): switch 高亮 to it, old multi boxes are cancelled
          //    by the highlight-switch rule, and THIS clicked cell becomes the fresh selection
          //    (deep selected blue) — the highlight switch does not unselect the cell you clicked.
          if (wasMulti) {
            if (highlightDigitRef.current !== d) {
              highlightCellRef.current = cell
              skipMultiCancelOnHighlightRef.current = true
              setHighlightDigit(d)
              selectedCellsRef.current = [cell]
              selectAnchorRef.current = cell
              multiModeRef.current = true
              setSelectedCells([cell])
              setMultiMode(true)
            } else {
              // next already holds the toggled membership; highlight stays, anchor moves here.
              highlightCellRef.current = cell
            }
            setFocused(true)
            focusRoot()
            if (pin) { setPinEditing(true); clearPinFeedback() }
            return
          }
          // 多选 OFF: same-digit only cancels on re-clicking the SAME anchor cell; a DIFFERENT
          // filled cell of the same digit keeps the highlight and moves the anchor there
          // (2026-12-27 late: clicking preset cells of one digit used to flip the highlight
          // OFF on every second click — "有时能切有时不能切" on desktop, Pad and phone alike).
          const sameHlCell = highlightCellRef.current === cell
          const turningOff = highlightDigitRef.current === d && sameHlCell
          setHighlightDigit(turningOff ? 0 : d)
          highlightCellRef.current = turningOff ? null : cell
          if (turningOff) {
            if (mode !== 'highlight') showFeedback('已取消高亮（再点该格可重新高亮）', true, Boolean(pin))
          } else if (mode !== 'highlight' && mode !== 'digit' && mode !== 'candidate') {
            showFeedback('已高亮数字 ' + d + (glyphTool ? '（再点该格取消；可点候选数字，点空不取消高亮）' : '（再点该格取消）'), true, Boolean(pin))
          }
        }
        setFocused(true)
        focusRoot()
        if (pin) { setPinEditing(true); clearPinFeedback() }
        // 链 mode works on candidate glyphs (hit targets), not cell backgrounds; nudge the
        // user for plain clicks that did not switch/cancel a highlight.
        if (mode === 'link' && !clickedEntry && !native.shiftKey && !native.ctrlKey && !native.metaKey && !wasMulti) showFeedback('链：点候选数字连链（先点起点，再点终点）；点格子空白只是选中该格、不清高亮', false, Boolean(pin))
      }

      // Board blank-area click (glyph tools): clicking the board margin (outside all cells /
      // candidate glyphs) is a no-op for 链 / 双色 / 候选色 — it keeps the active 高亮 and the
      // current selection (2026-12-28 17:35–17:37 user: blank clicks must not wipe 高亮; 双色
      // already kept it since 续六/续十四, 链/候选色 now match).
      const handleBoardBlankClick = (event) => {
        return
      }

      // ---- Phase 0 touch/stylus selection gestures (2026-12-26) -------------------
      // One-shot multi-select: a pen press/drag or a 500ms long-press (touch/mouse)
      // starts a FRESH selection without touching 多选 mode and without switching 高亮;
      // dragging paints every cell under the pointer (paintSelectionAdd — no rectangle).
      // 多选 ON drags paint-add into the existing selection (multi stays ON). Desktop
      // Shift+click remains the rectangle shortcut. Touch: hold 500ms then paint; a
      // quick finger drag scrolls the page via manual scroll (the board is
      // touch-action:none so the browser cannot hijack the long-press gesture). Palm /
      // extra fingers are ignored; a pen always wins over touch.
      const suppressAutoHighlightFor = (cells) => {
        const last = cells && cells.length ? cells[cells.length - 1] : ''
        const entry = last ? displayModel.values.get(last) : null
        autoHlSigRef.current = (last || '') + ':' + String(entry ? Number(entry.digit) : 0)
      }
      const selectOneShot = (cell, opts) => {
        const keepExisting = Boolean(opts && opts.keepExisting)
        const cur = keepExisting ? selectedCellsRef.current.slice() : []
        const next = cur.indexOf(cell) >= 0 ? cur : cur.concat([cell])
        suppressAutoHighlightFor(next)
        setSelectionState(next, { anchor: (opts && opts.anchor) || cell, multi: false })
        setFocused(true)
        focusRoot()
        if (pin) { setPinEditing(true); clearPinFeedback() }
      }
      const paintSelectTo = (startCell, target, multiOn) => {
        if (!target) return
        const cur = selectedCellsRef.current.slice()
        const next = paintSelectionAdd(cur, [startCell, target])
        if (next.length === cur.length && next.every((c, i) => c === cur[i])) return
        suppressAutoHighlightFor(next)
        setSelectionState(next, { anchor: startCell || next[0] || null, multi: Boolean(multiOn) })
        setFocused(true)
        focusRoot()
        if (pin) { setPinEditing(true); clearPinFeedback() }
      }
      // One shared suppression window: a newer call replaces the old timer so a timer
      // armed at long-press fire can never clear a flag re-armed at pointerup (the
      // trailing click always lands right after pointerup, however long the drag was).
      const suppressTrailingClick = (ms) => {
        suppressCellClickRef.current = true
        if (suppressClickTimerRef.current) { clearTimeout(suppressClickTimerRef.current); suppressClickTimerRef.current = null }
        try {
          suppressClickTimerRef.current = setTimeout(() => { suppressCellClickRef.current = false; suppressClickTimerRef.current = null }, ms || 420)
        } catch { /* ignore */ }
      }
      // 续十三 (2026-12-28 下午, user: Mac「command + 鼠标左键，触发一次性多选，但是经常会选不上」):
      // a modifier click whose press/release crossed a cell border gets NO cell-targeted native
      // click, so its trailing-click guard stays armed for up to 480ms and swallows the NEXT
      // plain cell click (the cell looks "选不上"). A fresh plain mouse gesture must clear the
      // stale guard first: the guard may only ever drop the click belonging to its own pointerup.
      const clearTrailingClickSuppress = () => {
        suppressCellClickRef.current = false
        if (suppressClickTimerRef.current) { clearTimeout(suppressClickTimerRef.current); suppressClickTimerRef.current = null }
      }
      const ignoreClicksFor = (ms) => { ignoreClickUntilRef.current = Date.now() + (ms || 520) }
      const cancelActiveGesture = () => {
        const g = gestureRef.current
        if (g && typeof g.cancel === 'function') { try { g.cancel() } catch { /* ignore */ } }
      }
      // Manual scroll for a quick finger drag on the board: scroll the nearest scrollable
      // ancestor (DSH chat/sidebar) or the page. Board touch-action:none keeps the browser
      // from scrolling natively (which would cancel a long-press paint mid-gesture).
      const scrollTargetFor = (node) => {
        try {
          let el = node
          while (el && el !== document.body && el !== document.documentElement) {
            const style = window.getComputedStyle(el)
            const oy = style.overflowY
            if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 4) return el
            el = el.parentElement
          }
        } catch { /* ignore */ }
        return null
      }

      const handleCellPointerDown = (cell, event) => {
        if (!event || (typeof event.button === 'number' && event.button !== 0)) return
        if (alsBuildActive) { suppressCellClickRef.current = false; return }
        const ptype = event.pointerType === 'pen' ? 'pen' : (event.pointerType === 'touch' ? 'touch' : 'mouse')
        // 续十三: modifier intent is judged by the state at POINTERDOWN (when the gesture
        // began), never by pointerup alone. On macOS the Cmd key is often released a few ms
        // BEFORE the mouse button; reading metaKey off pointerup downgraded that Cmd+click to a
        // plain click — the previous selection was replaced / a filled cell switched 高亮 and
        // wiped the selection / toggling a selected cell off failed (user 13:13 「mac 的
        // command + 鼠标左键，触发一次性多选，但是经常会选不上」). Pointerup modifiers are ORed
        // in too (Cmd pressed mid-hold still counts); a Cmd that only arrives with the native
        // click is handled by the native click path (pure modifier inside selectCell).
        const modsDown = { ctrlKey: Boolean(event.ctrlKey), metaKey: Boolean(event.metaKey), shiftKey: Boolean(event.shiftKey) }
        const hasModifier = (m) => Boolean(m && (m.ctrlKey || m.metaKey || m.shiftKey))
        const pid = event.pointerId
        const sx = Number(event.clientX) || 0
        const sy = Number(event.clientY) || 0
        const same = (ev) => pid === undefined || ev.pointerId === undefined || ev.pointerId === pid
        const palm = ptype === 'touch' && isPalmTouch('touch', event.width, event.height)
        const pen = penStateRef.current
        const activeTouches = activeTouchesRef.current
        const multiOn = multiModeRef.current
        const decision = gesturePointerDecision({
          pointerType: ptype,
          palm,
          multiMode: multiOn,
          penActive: Boolean(pen.active),
          penRecent: Date.now() - (pen.lastUp || 0) < 450,
          activeTouchCount: ptype === 'touch' ? activeTouches.size : 0,
        })
        if (decision === 'ignore') {
          // Palm / second finger / touch right after a pen: cancel any pending gesture and
          // drop the clicks these ignored pointers will emit.
          if (ptype === 'touch') {
            cancelActiveGesture()
            // Hold the click barrier until the ignored pointer lifts (+ a grace window):
            // a palm resting on the board for >1s must not select on release.
            ignoreClicksFor(1600)
            suppressTrailingClick(1600)
            activeTouches.add(pid)
            const drop = (ev) => {
              if (!same(ev)) return
              activeTouches.delete(pid)
              ignoreClicksFor(520)
              suppressTrailingClick(520)
              window.removeEventListener('pointerup', drop, true)
              window.removeEventListener('pointercancel', drop, true)
            }
            window.addEventListener('pointerup', drop, true)
            window.addEventListener('pointercancel', drop, true)
            try { setTimeout(() => activeTouches.delete(pid), 1600) } catch { /* ignore */ }
          } else {
            ignoreClicksFor(1600)
          }
          suppressCellClickRef.current = false
          return
        }
        // Mouse with 多选 OFF: plain clicks are left to the browser's native click (select,
        // filled-cell 高亮 switch) — no pointer capture, no tap-slop dead zone, no long-press
        // paint, so hand jitter of a few px never swallows a click.
        if (decision === 'tap' && ptype === 'mouse') {
          if (!hasModifier(modsDown)) {
            // Plain mouse click: drop any trailing-click guard left over from a previous
            // modifier click whose native click landed elsewhere (cross-cell press/release),
            // otherwise this deliberate click would be swallowed and the cell "选不上".
            clearTrailingClickSuppress()
            return
          }
          // Modifier clicks (Ctrl/Cmd/Shift) are pure selection gestures. macOS turns
          // Ctrl+click into a contextmenu instead of a click, and Cmd+click fires a native
          // click after pointerup; handle these on pointerup ourselves (using the pointerdown
          // modifier intent) and suppress the native click / context menu to avoid applying twice.
          const onCtx = (ev) => { if (ev.button === 0) { try { ev.preventDefault() } catch { /* ignore */ } } }
          const cleanupMod = () => {
            window.removeEventListener('pointerup', onUp, true)
            window.removeEventListener('pointercancel', onCancel, true)
            window.removeEventListener('contextmenu', onCtx, true)
          }
          const onUp = (ev) => {
            if (pid !== undefined && ev.pointerId !== undefined && ev.pointerId !== pid) return
            cleanupMod()
            suppressCellClickRef.current = false
            selectCell(cell, {
              ctrlKey: modsDown.ctrlKey || Boolean(ev.ctrlKey),
              metaKey: modsDown.metaKey || Boolean(ev.metaKey),
              shiftKey: modsDown.shiftKey || Boolean(ev.shiftKey),
            })
            suppressTrailingClick(480)
          }
          const onCancel = (ev) => { if (pid === undefined || ev.pointerId === undefined || ev.pointerId === pid) cleanupMod() }
          window.addEventListener('pointerup', onUp, true)
          window.addEventListener('pointercancel', onCancel, true)
          window.addEventListener('contextmenu', onCtx, true)
          return
        }
        // A newly accepted pointer cancels whatever gesture is still active (pen wins).
        cancelActiveGesture()
        suppressCellClickRef.current = false
        ignoreClickUntilRef.current = 0
        if (ptype === 'touch') activeTouches.add(pid)
        if (ptype === 'pen') penStateRef.current = { active: true, lastUp: pen.lastUp || 0 }
        const cleanupTouch = () => { if (ptype === 'touch') activeTouches.delete(pid) }
        const finishPen = () => { if (ptype === 'pen') penStateRef.current = { active: false, lastUp: Date.now() } }

        // --- 多选 ON (any pointer): drag paints cells into the current selection ------
        if (decision === 'multi-paint') {
          let moved = false
          let lastCell = null
          const onMove = (ev) => {
            if (!same(ev)) return
            const dx = (Number(ev.clientX) || 0) - sx
            const dy = (Number(ev.clientY) || 0) - sy
            // Same tap slop as the other gestures: a multi-mode TAP with a little drift
            // must still toggle the cell (paint only adds, never removes), so a drag
            // starts only after the pointer really moves.
            if (!moved && Math.hypot(dx, dy) <= gestureTapSlop(ptype)) return
            moved = true
            if (ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
            const target = cellFromPoint(ev.clientX, ev.clientY)
            if (target && target !== lastCell) {
              lastCell = target
              paintSelectTo(cell, target, true)
            }
          }
          const finish = (ev) => {
            window.removeEventListener('pointermove', onMove, true)
            window.removeEventListener('pointerup', onUp, true)
            window.removeEventListener('pointercancel', onCancel, true)
            if (gestureRef.current && gestureRef.current.pointerId === pid) gestureRef.current = null
            cleanupTouch()
            finishPen()
            if (moved) {
              suppressTrailingClick(520)
              if (ev && ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
            }
          }
          const onUp = (ev) => { if (same(ev)) finish(ev) }
          const onCancel = (ev) => { if (same(ev)) finish(null) }
          gestureRef.current = { pointerId: pid, cancel: () => finish(null) }
          window.addEventListener('pointermove', onMove, true)
          window.addEventListener('pointerup', onUp, true)
          window.addEventListener('pointercancel', onCancel, true)
          return
        }

        // --- Pen with 多选 OFF: select on press, drag paints a one-shot selection ----
        if (decision === 'pen-paint') {
          let moved = false
          let lastCell = cell
          const slop = gestureTapSlop('pen')
          selectOneShot(cell)
          const onMove = (ev) => {
            if (!same(ev)) return
            const dx = (Number(ev.clientX) || 0) - sx
            const dy = (Number(ev.clientY) || 0) - sy
            // Pen tap slop (12px): a stylus tap with a little drift is still a tap →
            // select + filled-cell 高亮 switch; only a real drag paints a one-shot selection.
            if (!moved && Math.hypot(dx, dy) <= slop) return
            moved = true
            if (ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
            const target = cellFromPoint(ev.clientX, ev.clientY)
            if (target && target !== lastCell) {
              lastCell = target
              paintSelectTo(cell, target, false)
            }
          }
          const finish = (ev) => {
            window.removeEventListener('pointermove', onMove, true)
            window.removeEventListener('pointerup', onUp, true)
            window.removeEventListener('pointercancel', onCancel, true)
            if (gestureRef.current && gestureRef.current.pointerId === pid) gestureRef.current = null
            cleanupTouch()
            finishPen()
            if (ev && gestureReleaseIsTap({ moved })) {
              // Pen tap / pen hold: same as a click — select the cell and, when it holds a
              // digit, switch 高亮 to it (selectOneShot above deliberately did not switch).
              suppressCellClickRef.current = false
              selectCell(cell, { ctrlKey: Boolean(ev.ctrlKey), metaKey: Boolean(ev.metaKey), shiftKey: Boolean(ev.shiftKey) })
              suppressTrailingClick(480)
            } else if (moved || !ev) {
              suppressTrailingClick(520)
              if (ev && ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
            }
          }
          const onUp = (ev) => { if (same(ev)) finish(ev) }
          const onCancel = (ev) => { if (same(ev)) finish(null) }
          gestureRef.current = { pointerId: pid, cancel: () => finish(null) }
          window.addEventListener('pointermove', onMove, true)
          window.addEventListener('pointerup', onUp, true)
          window.addEventListener('pointercancel', onCancel, true)
          return
        }

        // --- Touch with 多选 OFF (2026-12-27 late; second pass after user: 「点已经填的，
        // 或者填之前预设的那些数字，还是高亮切换不了呢。就是有时候能切换，有时候不能切换。
        // 就我手机手指头粗啊」): plain tap = select + filled-cell 高亮 switch/toggle on the
        // cell where the finger went DOWN. A thick finger may roll 20–40px and its contact
        // patch can cross cell borders: ≤40px roll and sideways/diagonal rolls stay a TAP
        // (old 28px any-direction rule dropped 30–40px rolls as a dead gesture: no tap and
        // no scroll), and only a clear VERTICAL drag becomes manual page scroll. The first
        // move applies the whole displacement since pointerdown so scrolling tracks the
        // finger 1:1 (old code swallowed the first 28px → short drags scrolled 0px).
        // NO 500ms timer / one-shot paint: holding still and releasing is always a tap.
        // 多选 only via the 多选 button / pen drag / Ctrl·Cmd / Shift.
        const press = { pointerId: pid, pointerType: ptype, done: false, cancel: null }
        let scrollMode = false
        let abandoned = false
        let lastY = sy
        const scrollTarget = scrollTargetFor(rootRef.current)
        const finish = (ev) => {
          window.removeEventListener('pointermove', onMove, true)
          window.removeEventListener('pointerup', onUp, true)
          window.removeEventListener('pointercancel', onCancel, true)
          if (gestureRef.current === press) gestureRef.current = null
          cleanupTouch()
          finishPen()
          if (ev && !abandoned && gestureReleaseIsTap({ scrollMode, moved: false, dragged: false })) {
            // TAP: select the pointerdown cell; a filled cell switches/toggles 高亮 (same as
            // a click). The trailing native click is dropped so the tap can never be
            // applied twice.
            suppressCellClickRef.current = false
            selectCell(cell, { ctrlKey: Boolean(ev.ctrlKey), metaKey: Boolean(ev.metaKey), shiftKey: Boolean(ev.shiftKey) })
            suppressTrailingClick(480)
          } else {
            suppressTrailingClick(520)
            if (ev && ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
          }
          press.done = true
        }
        const onMove = (ev) => {
          if (!same(ev) || press.done) return
          const x = Number(ev.clientX) || 0
          const y = Number(ev.clientY) || 0
          if (scrollMode) {
            const dy = lastY - y
            lastY = y
            if (ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
            if (Math.abs(dy) > 0) {
              if (scrollTarget) scrollTarget.scrollTop += dy
              else { try { window.scrollBy(0, dy) } catch { /* ignore */ } }
            }
            return
          }
          if (abandoned) return
          const intent = gestureTouchDragIntent(x - sx, y - sy)
          if (intent === 'pending') return
          if (intent === 'abandon') { abandoned = true; return }
          // Clear vertical drag → manual scroll; include the movement since pointerdown so
          // the page tracks the finger from the start (catch-up) instead of losing it.
          scrollMode = true
          lastY = y
          const first = sy - y
          if (Math.abs(first) > 0) {
            if (scrollTarget) scrollTarget.scrollTop += first
            else { try { window.scrollBy(0, first) } catch { /* ignore */ } }
          }
          if (ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } }
        }
        const onUp = (ev) => { if (same(ev)) finish(ev) }
        const onCancel = (ev) => { if (same(ev)) finish(null) }
        press.cancel = () => finish(null)
        longPressRef.current = press
        gestureRef.current = press
        window.addEventListener('pointermove', onMove, true)
        window.addEventListener('pointerup', onUp, true)
        window.addEventListener('pointercancel', onCancel, true)
      }

      const changeMode = (next) => {
        // 续三十三：离开逻辑工具页签时清掉旧结果卡（回到工具页不再显示过期命中）。
        if (next !== 'tools' && logicToolsActive) { clearLogicPreview(); setToolResult(null) }
        if (next !== 'tools') clearLogicPreview()
        if (next !== 'digit' && next !== 'candidate' && next !== 'color' && next !== 'border' && next !== 'highlight' && next !== 'link' && next !== 'candcolor' && next !== 'two' && next !== 'als' && next !== 'tools') return
        if (next === 'tools' && !logicToolsActive) return
        if (isClassic && next === 'border') return
        // Classic always has the ALS tab (view when marks exist); chaos only with ALS marks.
        if (next === 'als' && !isClassic && alsNotationCount === 0) return
        // 续三十二（2026-12-29 15:28 user「als 就完全自动化，不要跳转到 A/B/C 三组，ALS 要求用户把所有格子都选上，
        // 无法拆分出 A B C 就判定失败」）：点 ALS 不再进 A/B/C 三组构建器——有选区就直接按选区推断，成功落标注；
        // 失败/没选区只反馈并留在原页（保留选区），不跳 ALS 页、不改盘。
        if (next === 'als' && isClassic && alsNotationCount === 0) {
          const current = editorRef.current
          const selCells = selectedCellsRef.current.slice()
          const selKeys = toolSelRef.current.slice()
          if (!current || (!selCells.length && !selKeys.length)) {
            showFeedback('ALS：请先把 A/B/C 三组的所有格（或每格至少一个候选）选上，再点 ALS 自动推断；拆不出 A/B/C 三组就判定失败（不再手动分组）', false, Boolean(pin))
            return
          }
          const res = inferAlsXyWing(current, { selection: selCells, selectedCandidates: selKeys })
          if (!res || !res.ok) {
            showFeedback('ALS 判定失败：' + ((res && res.message) || '未识别到 ALS-XY-Wing') + '；需把 A/B/C 三组的所有格都选上（可带目标格/候选）；拆不出 A/B/C 就判定失败，调整选区后再点 ALS', false, Boolean(pin))
            return
          }
          if (mode === 'tools' && multiToolAutoRef.current) { multiToolAutoRef.current = false; if (multiModeRef.current) { multiModeRef.current = false; setMultiMode(false) } }
          setMode('als')
          setLinkFrom(null)
          setLinkGrouped(false)
          setGroupDraft(null)
          applyAlsResult(current, res, 'infer')
          setFocused(true)
          focusRoot()
          return
        }
        // 续二十二: 工具页默认开启多选格+多选候选数（离开时若仍是我们自动开的就恢复）。
        if (next === 'tools' && !multiModeRef.current) {
          multiModeRef.current = true
          setMultiMode(true)
          multiToolAutoRef.current = true
        } else if (mode === 'tools' && next !== 'tools' && multiToolAutoRef.current) {
          multiToolAutoRef.current = false
          if (multiModeRef.current) { multiModeRef.current = false; setMultiMode(false) }
        }
        setMode(next)
        setLinkFrom(null)
        setLinkGrouped(false)
        setGroupDraft(null)
      }
      React.useEffect(() => {
        if (isClassic && mode === 'border') setMode(DEFAULT_TOOL)
      }, [isClassic, mode])
      // 续三十二：ALS 完全自动化，不再有 A/B/C 构建器。ALS 标注在 ALS 视图下消失（撤销/重做/清除等）时，
      // 经典与混沌都退回上一工具页（不再停在 ALS 页变成构建器）。
      React.useEffect(() => {
        if (mode === 'als' && alsNotationCount === 0) setMode(fallbackMode)
      }, [mode, alsNotationCount, fallbackMode])
      const handleHighlight = (digit) => {
        skipMultiCancelOnHighlightRef.current = false
        const d = digit === 'xy' ? 'xy' : (Number(digit) || 0)
        // Any highlight picked via a digit/XY button (or 清除) has no anchor cell: the
        // next click on a filled cell keeps the highlight and becomes the anchor.
        highlightCellRef.current = null
        if (d === 0) {
          setHighlightDigit(0)
          // Clearing highlight + selection does not turn 多选 mode off: 多选 is a persistent
          // state; leave it with the multi toggle / Escape.
          clearSelection({ keepMulti: true })
          return
        }
        setHighlightDigit((prev) => (prev === d ? 0 : d))
      }
      const handleLinkKind = (kind) => {
        if (kind === 'strong' || kind === 'weak' || kind === 'auto') setLinkKind(kind)
      }
      const handleLinkClear = () => {
        const cur = editorRef.current || editor
        const beforeLinks = cloneLinks(cur.links)
        const hadGroup = linkGrouped || Boolean(groupDraft)
        setLinkFrom(null)
        setLinkGrouped(false)
        setGroupDraft(null)
        if (linksHiddenRef.current) { linksHiddenRef.current = false; setLinksHidden(false); saveLinksHidden(false) }
        if (beforeLinks.length === 0) { showFeedback(hadGroup ? '已取消分组/链起点' : '已取消链起点', true); return }
        commitHistory(Object.assign({}, cur, { links: [] }), '清除全部链')
        showFeedback('已清除全部链（「撤销」可恢复）' + (hadGroup ? '；分组/链起点已取消' : ''), true)
      }
      // 链 tool 撤销 (option `link:undo` + numeric key 6): 统一历史里的「链」撤销。
      // 2026-12-28 14:20 user: 「“链”的撤销，现在不是撤销上一个链，这个超出预期了」——
      // 之前若最后一步是填数/候选等非链操作，链撤销会走统一撤销把它撤掉；现在链撤销只回退
      // 「链」：若最后一步是链编辑（`链 …` / `清除全部链`）仍走统一撤销（记 `撤销：…`）；
      // 若中间夹了别的操作，则只把 links 恢复到最近一次链操作之前（保留之后的填数/候选等
      // 编辑，失效的旧链端点按 pruneEditorAnnotations 剪掉），并在时间轴记一条
      // `撤销链：<链路标签>`（普通 edit 节点；信息行撤销/Z 仍可继续撤回全部操作）。
      const handleLinkUndo = () => {
        if (linkGrouped || groupDraft) {
          setLinkGrouped(false)
          setGroupDraft(null)
          showFeedback(groupDraft ? '已取消分组草稿（保留链起点）' : '已退出分组', true, Boolean(pin))
          return
        }
        const stack = historyEffectiveStack(historyRef.current)
        const top = stack[stack.length - 1]
        const topLabel = String(top && top.label || '')
        const isChainLabel = (label) => /^链 /.test(label) || label === '清除全部链'
        if (stack.length > 1 && isChainLabel(topLabel)) { handleUndo(); return }
        if (linkFrom) {
          const wasGroup = isGroupLinkEndpoint(linkFrom)
          setLinkFrom(null)
          showFeedback(wasGroup ? '已取消分组链起点' : '已取消链起点', true, Boolean(pin))
          return
        }
        const cur = editorRef.current || editor
        const linkKey = (l) => { const a = linkEndpointId(l.from); const b = linkEndpointId(l.to); return (a < b ? a + '|' + b : b + '|' + a) + ':' + String(l.kind || '') }
        const linkSet = (links) => new Set((links || []).map(linkKey))
        const sameSet = (x, y) => x.size === y.size && [...x].every((k) => y.has(k))
        const subset = (x, y) => [...x].every((k) => y.has(k))
        // Chain states: links at 开始, then after each chain edit in the effective stack.
        const chainStates = [{ links: (stack[0] && stack[0].state && stack[0].state.links) || [], label: '开始' }]
        for (let i = 1; i < stack.length; i += 1) {
          const label = String(stack[i] && stack[i].label || '')
          if (isChainLabel(label)) chainStates.push({ links: (stack[i].state && stack[i].state.links) || [], label })
        }
        const curSet = linkSet(cur.links)
        let j = -1
        for (let k = chainStates.length - 1; k >= 0; k -= 1) { if (sameSet(linkSet(chainStates[k].links), curSet)) { j = k; break } }
        if (j === -1) {
          for (let k = 1; k < chainStates.length; k += 1) { if (subset(curSet, linkSet(chainStates[k].links))) { j = k; break } }
        }
        let next = null
        let undoneLabel = ''
        for (let jj = j; jj >= 1; jj -= 1) {
          const target = chainStates[jj - 1]
          let cand = Object.assign({}, cur, { links: cloneLinks(target.links || []) })
          if (typeof pruneEditorAnnotations === 'function') cand = pruneEditorAnnotations(cand)
          if (sameSet(linkSet(cand.links), curSet)) continue
          next = cand
          undoneLabel = chainStates[jj].label
          break
        }
        if (!next) { showFeedback('没有可撤销的链操作（先连链或清除链）', true, Boolean(pin)); return }
        setLinkFrom(null)
        commitHistory(next, '撤销链：' + undoneLabel)
        showFeedback('已撤销链：' + undoneLabel + '（保留之后的其它操作；已记入时间轴）', true, Boolean(pin))
      }
      // 隐藏/显示全部链: view-only — links stay in the editor/snapshot (not part of stateId),
      // rendering simply omits lines + source ring. Hiding also clears pending source/draft.
      const handleLinkHideToggle = () => {
        const next = !linksHiddenRef.current
        linksHiddenRef.current = next
        setLinksHidden(next)
        saveLinksHidden(next)
        if (next) {
          const count = Array.isArray(editor.links) ? editor.links.length : 0
          setLinkFrom(null)
          setLinkGrouped(false)
          setGroupDraft(null)
          showFeedback('已隐藏全部链（' + String(count) + ' 条；数据保留，点「显示」恢复）', true)
        } else {
          showFeedback('已显示全部链', true)
        }
      }
      // 分组 state button (Grouped X-Chain / 超X链): toggles group-building mode. While ON,
      // clicking same-digit candidate glyphs toggles them in the pending group draft;
      // pressing 分组 again with 2+ members commits the draft as one chain endpoint:
      //   - no pending source → it becomes the source (then click a candidate / build a group)
      //   - a source exists → adds a grouped link source→group (single↔group / group↔group)
      // Pressing 分组 with an empty/1-cell draft exits grouped mode (and discards the draft).
      const handleLinkGroupedToggle = () => {
        if (!linkGrouped) {
          setLinkGrouped(true)
          setGroupDraft(null)
          showFeedback('分组：点同数字候选加入/移出分组（至少 2 个），再点「分组」提交为链端点（可 单↔组 / 组↔组；数字键 7；Escape 取消）', true, Boolean(pin))
          return
        }
        const draft = groupDraft
        if (!draft || draft.cells.length < 2) {
          setLinkGrouped(false)
          setGroupDraft(null)
          showFeedback(draft && draft.cells.length === 1 ? '分组至少需要 2 个同数字候选；已退出分组' : '已退出分组', true, Boolean(pin))
          return
        }
        const groupEnd = normalizeLinkEndpoint({ cells: draft.cells, digit: draft.digit })
        if (!groupEnd || !linkEndpointAlive(editor, groupEnd)) {
          setLinkGrouped(false)
          setGroupDraft(null)
          showFeedback('分组候选已失效（候选被删或格已填）；已退出分组', false, Boolean(pin))
          return
        }
        const groupLabel = linkEndpointLabel(groupEnd)
        let from = linkFrom
        if (from && !linkEndpointAlive(editor, from)) { from = null; setLinkFrom(null) }
        if (from && linkSameEndpoint(from, groupEnd)) {
          setLinkFrom(null)
          setLinkGrouped(false)
          setGroupDraft(null)
          showFeedback('已取消分组链起点 ' + groupLabel, true, Boolean(pin))
          return
        }
        if (!from) {
          setLinkFrom(groupEnd)
          setLinkGrouped(false)
          setGroupDraft(null)
          showFeedback('分组起点 ' + groupLabel + '（' + String(groupEnd.cells.length) + ' 个同数字候选）；再点候选连链，或再点「分组」建另一组做组↔组', true, Boolean(pin))
          return
        }
        const relation = linkRelation(base, editor, from, groupEnd)
        if (relation.error) {
          showFeedback('不能连链：' + relation.error + '；分组草稿保留，可调整后再点「分组」提交', false, Boolean(pin))
          return
        }
        const result = addEditorLink(editor, base, from, groupEnd, linkKind)
        if (result.error) { showFeedback(result.error, false, Boolean(pin)); return }
        const fromLabel = linkEndpointLabel(from)
        commitHistory(result.editor, '链 ' + (result.kind === 'strong' ? '强' : '弱') + ' ' + fromLabel + ' — ' + groupLabel)
        setLinkFrom(groupEnd)
        setLinkGrouped(false)
        setGroupDraft(null)
        const kindLabel = linkKind === 'auto' ? '自动判为' : '手动'
        showFeedback((result.kind === 'strong' ? '强链' : '弱链') + ' ' + fromLabel + ' — ' + groupLabel + '（' + kindLabel + '；继续点候选可延长，或再点「分组」建下一组）', true, Boolean(pin))
      }
      // 链 tool: click candidate glyphs (not cells). First click sets the source;
      // clicking another candidate adds strong/weak link (auto or explicit) and
      // advances the source; clicking unrelated candidates moves the source there.
      // While the 分组 button is ON, candidate clicks build/toggle a group draft instead.
      const handleLinkCandidate = (cell, digit, pushPin) => {
        const note = (text, ok) => showFeedback(text, ok, pushPin)
        const d = Number(digit)
        if (!Number.isInteger(d) || d < 1 || d > 9) return
        if (editor.values[cell] !== undefined || (editor.candidates[cell] || []).indexOf(d) < 0) { note(cell + ' 没有候选 ' + String(d), false); return }
        // Editing links while hidden auto-shows them (you're about to see a new chain).
        if (linksHiddenRef.current) { linksHiddenRef.current = false; setLinksHidden(false); saveLinksHidden(false) }
        if (linkGrouped) {
          if (!groupDraft) {
            setGroupDraft({ digit: d, cells: [cell] })
            note('分组：已选 ' + cell + ':' + String(d) + '（点同数字候选加入/移出；至少 2 个后点「分组」提交为链端点）', true)
            return
          }
          if (groupDraft.digit !== d) {
            note('分组需同一数字：当前分组是 ' + String(groupDraft.digit) + '，' + cell + ':' + String(d) + ' 未加入；先点「分组」提交/取消', false)
            return
          }
          const has = groupDraft.cells.indexOf(cell) >= 0
          const cells = has ? groupDraft.cells.filter((c) => c !== cell) : groupDraft.cells.concat([cell]).sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
          if (!cells.length) {
            setGroupDraft(null)
            note('已清空分组草稿；继续点候选开始新分组，或再点「分组」退出', true)
            return
          }
          setGroupDraft({ digit: d, cells })
          note(has
            ? '已从分组移出 ' + cell + ':' + String(d) + '（当前 ' + String(cells.length) + ' 个）'
            : '分组 +' + cell + ':' + String(d) + '（当前 ' + String(cells.length) + ' 个' + (cells.length >= 2 ? '；再点「分组」提交为链端点' : '；至少 2 个同数字候选') + '）', true)
          return
        }
        const end = { cell, digit: d }
        const from = linkFrom
        if (!from) {
          setLinkFrom(end)
          note('链起点 ' + cell + ':' + String(d) + '；再点第二个候选', true)
          return
        }
        const fromIsGroup = isGroupLinkEndpoint(from)
        if (fromIsGroup ? (Number(from.digit) === d && from.cells.indexOf(cell) >= 0) : (from.cell === cell && Number(from.digit) === d)) {
          setLinkFrom(null)
          note(fromIsGroup ? '已取消分组链起点' : '已取消链起点', true)
          return
        }
        if (!linkEndpointAlive(editor, from)) { setLinkFrom(end); note('原链起点已失效；已把起点改到 ' + cell + ':' + String(d), true); return }
        const fromLabel = linkEndpointLabel(from)
        const endLabel = cell + ':' + String(d)
        const relation = linkRelation(base, editor, from, end)
        if (relation.error) {
          setLinkFrom(end)
          note('不能连链：' + relation.error + '；已把起点改到 ' + cell + ':' + String(d), false)
          return
        }
        const result = addEditorLink(editor, base, from, end, linkKind)
        if (result.error) { note(result.error, false); return }
        commitHistory(result.editor, '链 ' + (result.kind === 'strong' ? '强' : '弱') + ' ' + fromLabel + ' — ' + endLabel)
        setLinkFrom(end)
        const kindLabel = linkKind === 'auto' ? '自动判为' : '手动'
        note((result.kind === 'strong' ? '强链' : '弱链') + ' ' + fromLabel + ' — ' + endLabel + '（' + kindLabel + '；继续点候选可延长）', true)
      }
      const handleFillAllCandidates = () => {
        const cur = editorRef.current
        const res = autoCandidatesEditor(cur)
        if (!res.changed) {
          showFeedback('全标候选：当前每个空格的合法候选都已填好，无需改动' + (res.deadCells ? '（另有 ' + String(res.deadCells) + ' 个空格无合法候选）' : ''), true, Boolean(pin))
          return
        }
        setLinkFrom(null)
        commitHistory(res.editor, '全标候选')
        const peerNote = isClassic ? '同行/列/宫' : '同行/列/同色组'
        showFeedback('已全标候选：' + String(res.candidateCells) + ' 格 / ' + String(res.candidateDigits) + ' 个候选（已排除' + peerNote + '已填数字；覆盖原有候选）' + (res.deadCells ? '；' + String(res.deadCells) + ' 个空格无合法候选' : '') + '；可撤销', true, Boolean(pin))
      }
      const handleAutoSingleToggle = () => {
        if (autoSingle) {
          setAutoSingle(false)
          showFeedback('已关闭自动1：不再自动填入单候选格与区块唯一位置（同宫/行/列只剩 1 格可填的数字）', true, Boolean(pin))
          return
        }
        const plan = autoSinglePlan(editorRef.current)
        autoSinglePlannedRef.current = plan.editor
        skipAutoSingleRef.current = false
        setAutoSingle(true)
        if (plan.filled.length) {
          // 续十: an explicit N-toggle batch must not switch 高亮 either (the selected empty
          // cell may be auto-filled by the batch; keep the highlight digit as it was).
          noteAutoSingleHighlightSkip(plan)
          commitHistory(plan.editor, '自动1：填入 ' + autoSingleMessage(plan.filled, plan.skipped))
          showFeedback('自动1 已开启：填入 ' + autoSingleMessage(plan.filled, plan.skipped), true, Boolean(pin))
        } else {
          showFeedback('自动1 已开启：当前没有可自动填入的格（没有只剩 1 个候选的格，也没有同宫/行/列只剩 1 个位置可填的数字）' + (plan.skipped.length ? '（跳过 ' + String(plan.skipped.length) + ' 个与已填数字冲突的旧候选）' : '') + '；之后出现会自动填入', true, Boolean(pin))
        }
      }
      const handleCandidateDeleteOnlyToggle = () => {
        const next = !candidateDeleteOnlyRef.current
        candidateDeleteOnlyRef.current = next
        setCandidateDeleteOnly(next)
        saveCandidateDeleteOnly(next)
        showFeedback(next
          ? '只删候选已开启：1–9 只删除已有候选、不会新增；全标可补全；清空只清候选、不动填数；未选格时 1–9 仍为高亮'
          : '已关闭只删候选：1–9 恢复为切换候选（可加可删）', true, Boolean(pin))
      }
      const handleCandBrush = (name) => {
        if (typeof name === 'string' && name !== '') setCandBrush(name)
      }
      // 双色 tool (T): presets + candidate starts. Networks are NOT stored as painted
      // candColors; only {presetId: 'rNcM:D'} lives in editor.twoNets and the overlay is
      // derived from the current candidates on every render (reactive).
      // 2026-12-26 用户要求「先选中」优先于「隐藏」：点未选中的颜色对先把它设为当前选中
      // （网已显示则保持显示、已隐藏则重新显示），不再先隐藏；只有点已选中且显示中的
      // 颜色对才隐藏并清除选中（起点保留；再点它重新显示并选中）。决策见 twoPairClickState()。
      // There is no 清除 button: cancel a net by clicking its start candidate again, or hide
      // it with its (selected) colour pair.
      const updateTwoHidden = (next) => {
        const list = normalizeTwoHidden(next)
        twoHiddenRef.current = list
        setTwoHidden(list)
        saveTwoHidden(list)
      }
      const handleTwoPair = (id) => {
        const preset = twoPresetById(id)
        const nets = normalizeTwoNets(editor.twoNets)
        const start = nets[preset.id] || ''
        const decision = twoPairClickState(preset.id, twoPairRef.current, twoHiddenRef.current, nets)
        updateTwoHidden(decision.hidden)
        if (decision.action === 'hide') {
          // 只有「已选中且显示中」的颜色对才隐藏并清除选中（起点保留）。
          twoPairRef.current = ''
          setTwoPair('')
          showFeedback('已隐藏「' + preset.label + '」双色网（起点 ' + start + ' 保留；再点该颜色对重新显示并选中）', true, Boolean(pin))
          return
        }
        // 未选中的颜色对（显示中/已隐藏/未设起点）→ 先选中；已隐藏的顺带重新显示。
        twoPairRef.current = preset.id
        setTwoPair(preset.id)
        if (decision.wasShown && start) {
          showFeedback('已选中「' + preset.label + '」双色网（起点 ' + start + ' 保留显示；点盘面候选可换起点，再点该颜色对才隐藏）', true, Boolean(pin))
        } else if (decision.wasHidden && start) {
          showFeedback('已显示并选中「' + preset.label + '」双色网（起点 ' + start + '；点盘面候选可换起点，再点该颜色对可隐藏）', true, Boolean(pin))
        } else {
          showFeedback('已选中颜色对 ' + preset.label + '：点盘面候选数设为起点（设起点后再点该颜色对可隐藏）', true, Boolean(pin))
        }
      }
      const handleCandColorClear = () => {
        // 清除 in 候选色 K = clear ONLY candidate-number colours (non-white candColors).
        // 双值 white boxes (white candColors + auto-follow) and 双色 networks (twoNets + hidden
        // flags) are NOT touched — the user explicitly wants them preserved.
        const cur = cloneCandColors(editor.candColors)
        let removed = 0
        for (const cell of Object.keys(cur)) for (const d of Object.keys(cur[cell])) if (cur[cell][d] !== 'white') removed += 1
        if (removed === 0) return
        const curEd = editorRef.current || editor
        const nextColors = cloneCandColors(curEd.candColors)
        let n = 0
        for (const cell of Object.keys(nextColors)) {
          for (const d of Object.keys(nextColors[cell])) {
            if (nextColors[cell][d] !== 'white') { delete nextColors[cell][d]; n += 1 }
          }
          if (Object.keys(nextColors[cell]).length === 0) delete nextColors[cell]
        }
        if (n === 0) return
        commitHistory(Object.assign({}, curEd, { candColors: nextColors }), '清除候选色')
        showFeedback('已清除 ' + String(removed) + ' 个候选色（双值白框与双色网保留）', true)
      }
      // 双值 quick toggle (next to 多选, any mode, key B): colour every current bi-local candidate 'white' (white background
      // box). Stored in editor.candColors / snapshot.candColors / live, independent of the
      // 高亮 state; clicking again removes all white entries (other colours kept); 清除
      // clears every candidate colour including white.
      const handleBiLocalColor = () => {
        const curEd = editorRef.current || editor
        const whiteCount = countCandColorName(curEd.candColors, 'white')
        if (biLocalAuto || whiteCount > 0) {
          setBiLocalAuto(false)
          saveBiLocalAuto(false)
          const nextColors = cloneCandColors(curEd.candColors)
          let removed = 0
          for (const cell of Object.keys(nextColors)) {
            for (const d of Object.keys(nextColors[cell])) if (nextColors[cell][d] === 'white') { delete nextColors[cell][d]; removed += 1 }
            if (Object.keys(nextColors[cell]).length === 0) delete nextColors[cell]
          }
          if (removed > 0) commitHistory(Object.assign({}, curEd, { candColors: nextColors }), '双值：关闭白框')
          showFeedback('已取消双值格白框并关闭自动跟随（移除 ' + String(whiteCount) + ' 个 white；其它候选色保留）', true, Boolean(pin))
          return
        }
        // Enable auto-follow and sync immediately.
        setBiLocalAuto(true)
        saveBiLocalAuto(true)
        const plan = biLocalWhitePlan(displayModel, curEd.candColors)
        const next = syncBiLocalWhites(curEd, displayModel)
        if (next !== curEd) commitHistory(next, '双值：加白框（自动跟随）')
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
          note('请先点一个颜色对（选中它）再点盘面候选数设为起点；点未选中的颜色对会先选中，已选中的再点才隐藏', false)
          return
        }
        const preset = twoPresetById(twoPairRef.current)
        const start = cell + ':' + String(digit)
        const nets = normalizeTwoNets(editor.twoNets)
        const existing = nets[preset.id] || ''
        if (existing === start) {
          const next = Object.assign({}, nets)
          delete next[preset.id]
          commitHistory(Object.assign({}, editorRef.current || editor, { twoNets: next }), '双色：取消起点 ' + start)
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
        commitHistory(Object.assign({}, editorRef.current || editor, { twoNets: next }), '双色：起点 ' + start + '（' + preset.label + '）')
        if (twoHiddenRef.current.indexOf(preset.id) >= 0) updateTwoHidden(twoHiddenRef.current.filter((item) => item !== preset.id))
        let aCount = 0
        let bCount = 0
        for (const node of plan.nodes) { if (plan.colors.get(node) === preset.a) aCount += 1; else bCount += 1 }
        const cnA = preset.aName
        const cnB = preset.bName
        const conflictNote = plan.conflicts.length ? '；奇环提示 ' + String(plan.conflicts.length) + ' 条' : ''
        const oldNote = existing && existing !== start ? '（起点从 ' + existing + ' 改为 ' + start + '）' : ''
        note('双色 · ' + preset.label + '：起点 ' + start + '，' + cnA + ' ' + String(aCount) + ' / ' + cnB + ' ' + String(bCount) + ' 个候选' + oldNote
          + (movedFrom ? '；原 ' + movedFrom + ' 起点已移除（同一强关系网只保留一个颜色对）' : '')
          + '（盘面变化自动重算；再点同候选取消该网；点颜色对可隐藏）' + conflictNote, plan.conflicts.length === 0)
      }
      // ---- 续十八 (v2 /v2/ 逻辑工具) ----------------------------------------------------
      // Candidate multi-select + run a logic tool: the selected candidates are the tool's
      // `selection` (cell list); with none selected the tool searches the WHOLE board.
      // On a hit we apply, in ONE unified-history node: (a) materialize missing candidates
      // for empty cells the detector auto-filled (autoCandidates:'missing' — same rule as
      // the detector, preserving existing marks), (b) remove the eliminations, (c) place the
      // fills (fill auto-cleans peers), (d) prune stale links/colours/twoNets/ALS. The
      // result panel shows which technique hit and why; pattern cells get a violet outline.
      // ---- 续三十七：数链预览 / 执行 / 取消 + 命中删数幽灵展示 --------------------------------
      const clearLogicPreview = () => {
        chainPreviewRef.current = null
        setChainPreview(null)
      }
      const previewLinksOf = (res) => {
        const cp = res && res.chainPreview && Array.isArray(res.chainPreview.links) ? res.chainPreview.links : []
        return cp.map((lk) => ({ kind: lk.kind === 'strong' ? 'strong' : 'weak', from: lk.from, to: lk.to }))
      }
      const previewStateIdAfter = (nextEditor) => {
        try { return editorToModel(base, nextEditor).state.stateId } catch (err) { return '' }
      }
      const handleLogicExecute = () => {
        const pv = chainPreviewRef.current
        const cur = editorRef.current
        if (!pv || !cur) return
        let next = cur
        const appliedE = []
        const ghostE = []
        const seenE = new Set()
        for (const e of (pv.eliminations || [])) {
          const key = e.cell + ':' + Number(e.digit)
          if (seenE.has(key)) continue
          seenE.add(key)
          const exists = (next.candidates[e.cell] || []).indexOf(Number(e.digit)) >= 0
          const before = next
          next = applyEditorAction(next, { type: 'candidate', cell: e.cell, digit: Number(e.digit), removeOnly: true })
          if (next !== before) appliedE.push({ cell: e.cell, digit: Number(e.digit) })
          else if (!exists) ghostE.push({ cell: e.cell, digit: Number(e.digit) })
        }
        const appliedP = []
        for (const pl of (pv.placements || [])) {
          if (next.values[pl.cell] !== undefined) continue
          const before = next
          next = applyEditorAction(next, { type: 'fill', cell: pl.cell, digit: Number(pl.digit) })
          if (next !== before) appliedP.push({ cell: pl.cell, digit: Number(pl.digit) })
        }
        if (typeof pruneEditorAnnotations === 'function') next = pruneEditorAnnotations(next)
        const allE = appliedE.concat(ghostE)
        const elimTxt = allE.map((e) => e.cell + ':' + String(e.digit)).join('、')
        const placeTxt = appliedP.map((pl) => pl.cell + '=' + String(pl.digit)).join('、')
        const parts = []
        if (elimTxt) parts.push('删 ' + elimTxt)
        if (placeTxt) parts.push('填 ' + placeTxt)
        const SHORT_MAP = { 'XY-Wing': 'Y翼', 'XYZ-Wing': 'XYZ翼', 'WXYZ-Wing': 'WXYZ翼', 'W-Wing': 'W翼', 'X翼（二阶鱼）': 'X翼', '水母（四阶鱼）': '水母', '带鳍 X翼': '带鳍X翼', '带鳍三剑鱼': '带鳍三剑鱼', '带鳍水母': '带鳍水母', '唯一矩形 1': 'UR1', '唯一矩形 2': 'UR2', '简单着色': '染色' }
        const shortName = (() => { const ns = (pv.matchedNames || []).map((n) => SHORT_MAP[String(n)] || String(n)).filter(Boolean); return ns.length ? ns[0] + (ns.length > 1 ? '+' + String(ns.length - 1) : '') : '' })()
        const nameTxt = shortName && shortName !== pv.label ? '（' + shortName + '）' : ''
        const nodeLabel = '逻辑工具：' + pv.label + nameTxt + (parts.length ? ' → ' + parts.join('；') : '（无可应用项）')
        const changed = next !== cur
        if (changed) commitHistory(next, nodeLabel)
        else appendHistoryNote(nodeLabel + (ghostE.length ? ' · 目标候选未标记' : ' · 成立但无可应用项'))
        // 续四十二（12-30 13:36）：执行后工具产生的 notation（预览链/模式框/幽灵/删除线）一律清掉，不再留 ghost；
        // 删数结果已写入盘面/时间轴，结果卡保留文字说明（不再画在盘面上）。
        clearLogicPreview()
        // 续四十五：执行成功后清空选区（与自动应用类工具一致；预览/取消阶段保留选区）。
        toolSelRef.current = []
        setToolSel([])
        if (selectedCellsRef.current.length) setSelectionState([], { anchor: null, multi: multiModeRef.current })
        const text = '已执行（' + (pv.headline || pv.label || '') + '）：' + (parts.length ? parts.join('、') : '无删/填')
          + (ghostE.length ? '；其中 ' + String(ghostE.length) + ' 个目标候选原本未标记（已计入删数清单）' : '')
          + (changed ? '；已记入时间轴，可撤销（标注已清除）' : '（盘面未变）')
        setToolResult({ status: allE.length || appliedP.length ? 'hit' : 'inert', toolId: pv.toolId, label: pv.label, matchedNames: pv.matchedNames || [], headline: pv.headline || '', text, eliminations: allE, placements: appliedP, patternCells: pv.patternCells || [], whys: Array.isArray(pv.whys) ? pv.whys : [], ghostE, executed: true, fromPreview: true })
        showFeedback('命中：' + (pv.headline || pv.label || '') + (parts.length ? '，' + parts.join('、') : '') + '；已执行' + (changed ? '，已记入时间轴，可撤销；工具标注已清除' : '（盘面未变）'), true, Boolean(pin))
      }
      const handleLogicCancel = () => {
        clearLogicPreview()
        setToolResult({ status: 'miss', toolId: '', label: '', matchedNames: [], headline: '', text: '已取消预览（盘面未改）', eliminations: [], placements: [], patternCells: [], whys: [] })
        showFeedback('已取消预览（盘面未改）', true, Boolean(pin))
      }
      const handleToolClear = () => {
        clearLogicPreview()
        toolSelRef.current = []
        setToolSel([])
        // 续二十二: 工具页的选区 = 候选 + 格；「清空所选」/0/Backspace 两者一起清（多选保持）。
        if (selectedCellsRef.current.length) setSelectionState([], { anchor: null, multi: multiModeRef.current })
        showFeedback('已清空所选（候选/格；先选候选数或格，再点逻辑）', true, Boolean(pin))
      }
      const handleToolRun = (toolId) => {
        if (!logicTools) return
        clearLogicPreview()
        const cur = editorRef.current
        let tool = null
        for (const g of (logicTools.groups || [])) {
          const hit = (g.tools || []).find((t) => t.id === toolId)
          if (hit) { tool = hit; break }
        }
        // 续十九: 主面板 5 键里 数对/数链/翼/鱼 是家族聚合（subsets/chains/wings/fish），不再是单个细项。
        if (!tool) { const fam = (logicTools.families || []).find((f) => f.id === toolId); if (fam) tool = fam }
        const label = tool ? tool.label : String(toolId || '')
        const selKeys = toolSelRef.current.slice()
        // 续二十二: 选区 = 选中的格（多选格）+ 选中候选所在的格（多选候选数）；两者可同时用。
        const selCells = []
        const pushCell = (c) => { if (c && cellIndexOf(c) >= 0 && selCells.indexOf(c) < 0) selCells.push(c) }
        selectedCellsRef.current.forEach((c) => pushCell(String(c).split(':')[0]))
        selKeys.forEach((k) => pushCell(String(k).split(':')[0]))
        selCells.sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
        // 续二十二 (22:26 user「除了考虑我选的格子，也要考虑我的染色和我画的强弱链」):
        // annotationCandidates = 双色网（可见的网）染到的候选 + 非白候选色 + 画的链两端候选。
        // 显式没选格/候选时，拿它们当选区跑逻辑；显式选了时并进去一起考虑。
        const annKeys = []
        const addAnn = (k) => {
          const key = String(k || '')
          if (/^r[1-9]c[1-9]:[1-9]$/.test(key) && annKeys.indexOf(key) < 0) annKeys.push(key)
        }
        const ccNow = cur.candColors || {}
        Object.keys(ccNow).forEach((cell) => {
          const map = ccNow[cell] || {}
          Object.keys(map).forEach((d) => { if (map[d] && map[d] !== 'white') addAnn(cell + ':' + d) })
        })
        try {
          const lr = resolveTwoColorLayers(displayModel, visibleTwoNets, ccNow)
          ;(lr && lr.layers || []).forEach((layer) => { if (layer && layer.active) (layer.nodes || []).forEach((n) => addAnn(n)) })
        } catch (err) { /* ignore coloring scan errors */ }
        ;(cur.links || []).forEach((lk) => {
          if (!lk) return
          ;[lk.from, lk.to].forEach((ep) => {
            if (!ep) return
            if (Array.isArray(ep.cells)) ep.cells.forEach((c) => addAnn(c + ':' + ep.digit))
            else if (ep.cell) addAnn(ep.cell + ':' + ep.digit)
          })
        })
        const annCells = annKeys.map((k) => String(k).split(':')[0]).filter((c, i, a) => a.indexOf(c) === i).sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
        // 续二十 (2026-12-28 20:29 user): 「工具的逻辑是，先选候选数…就是判断用户选的候选数组合
        // 能不能使用『鱼』等工具，现在的方案太主动了」— clicking a tool with NO selected
        // candidates does nothing except prompt: no whole-board search, no board change, no
        // pattern frames, no timeline node.
        if (!selKeys.length && !selCells.length && !annKeys.length && !annCells.length) {
          const msg = '先选候选数或格（或先做双色染色 / 画强弱链）：在盘面点候选数字或选格（可多选），再点「' + label + '」判断所选组合（不选不查找）'
          setToolResult({ status: 'need-selection', toolId, label, matchedNames: [], headline: label, text: msg, eliminations: [], placements: [], patternCells: [], whys: [] })
          showFeedback('先选候选数或格（或先染色/画链），再点「' + label + '」判定所选组合（不选 = 不查找）', true, Boolean(pin))
          return
        }
        // 续四十五（12-30 16:06 用户 Nx65「相同盘面下『数链』点一次和点两次应该是一样的，但是现在点第二次会自动出现更多的数链」）：
        // 数链（开口链）必须先有显式选区（选候选/格）；不能只靠双色网/链笔记凑候选——否则预览清空选区后
        // 再点一次数链会走「注释兜底」，把双色网里的所有链都搜出来（实测 24 条链/18 格）。数环保留注释兜底（R22 语义）。
        const chainsNeedExplicit = toolId === 'chains' || toolId === 'single-chain' || (tool && (tool.id === 'chains' || tool.id === 'single-chain' || tool.group === 'chains'))
        if (chainsNeedExplicit && !selKeys.length && !selCells.length) {
          const msg = '数链要先选候选数或格（可多选；只靠双色网/链笔记不自动查找数链）：在盘面点候选数字或选格，再点「' + label + '」判断所选组合'
          setToolResult({ status: 'need-selection', toolId, label, matchedNames: [], headline: label, text: msg, eliminations: [], placements: [], patternCells: [], whys: [] })
          showFeedback('数链要先选候选数或格，再点「' + label + '」判定所选组合（不选 = 不查找；双色网/链笔记不单独触发数链）', true, Boolean(pin))
          return
        }
        const values = {}
        Object.keys(cur.values || {}).forEach((c) => { values[c] = Number(cur.values[c]) })
        const candidates = {}
        Object.keys(cur.candidates || {}).forEach((c) => { if (Array.isArray(cur.candidates[c]) && cur.candidates[c].length) candidates[c] = cur.candidates[c].slice() })
        let res = null
        try {
          // 续二十: strict candidate-selection mode — judge ONLY the user's selected candidate
          // combination (no whole-board running / no elsewhere hints). ALS stays its own key.
          res = logicTools.runTool({ variant: 'classic', values, candidates, links: cur.links || [], twoNets: cur.twoNets || {}, candColors: cur.candColors || {} }, toolId, { selection: selCells, selectedCandidates: selKeys, annotationCandidates: annKeys, annotationCells: annCells, strictSelection: true, includeInert: true })
        } catch (err) {
          res = { status: 'error', reason: String(err && err.message ? err.message : err) }
        }
        const status = res && res.status ? res.status : 'error'
        const matchedNames = Array.isArray(res && res.matchedNames) ? res.matchedNames : []
        const headline = matchedNames.length ? matchedNames.join('、') : label
        const whys = ((res && res.techniqueMatches) || []).map((m) => ({ name: (m.names || []).join(' / ') || m.zh || m.techniqueId, explanation: m.explanation || '' })).filter((w) => w.explanation)
        const whereText = '所选候选/格'
        // 续二十七: simplified recognition label (same as the mini chip: first name +N, compact aliases)
        // is used in the timeline node labels too (user: 「识别的简化信息也在历史记录里」).
        const logicShort = (names) => {
          const MAP = { 'XY-Wing': 'Y翼', 'XYZ-Wing': 'XYZ翼', 'WXYZ-Wing': 'WXYZ翼', 'W-Wing': 'W翼', 'X翼（二阶鱼）': 'X翼', '水母（四阶鱼）': '水母', '带鳍 X翼': '带鳍X翼', '带鳍三剑鱼': '带鳍三剑鱼', '带鳍水母': '带鳍水母', '唯一矩形 1': 'UR1', '唯一矩形 2': 'UR2', '简单着色': '染色' }
          const ns = (Array.isArray(names) ? names : []).map((n) => MAP[String(n)] || String(n)).filter(Boolean)
          if (!ns.length) return ''
          return ns[0] + (ns.length > 1 ? '+' + String(ns.length - 1) : '')
        }
        const fail = (msg, st) => {
          clearLogicPreview()
          setToolResult({ status: st || 'miss', toolId, label, matchedNames, headline, text: msg, eliminations: [], placements: [], patternCells: [], whys: [] })
          showFeedback(msg, false, Boolean(pin))
        }
        if (status === 'hit') {
          // 续三十七（用户 11:57）：数链（chains 家族）命中后不自动应用——先把链画在盘面上、
          // 标出待删候选（红框/红线），结果卡出现「执行 / 取消」；点「执行」才真正删数并记入时间轴。
          // 续四十五（15:37 用户「『数环』和『翼』也实现成类似『数链』和『ALS』一样的模式，先显示笔记和执行按钮」）：
          // 数环（环/链 + 删数）与翼（模式格 + 删数）同样走预览 → 执行/取消，不再命中即删。
          const isPreviewTool = toolId === 'chains' || toolId === 'rings' || toolId === 'wings' || toolId === 'single-chain'
            || (tool && (tool.id === 'chains' || tool.id === 'rings' || tool.id === 'wings' || tool.id === 'single-chain' || tool.group === 'chains' || tool.group === 'rings' || tool.group === 'wings'))
          if (isPreviewTool && res.chainPreview) {
            const pvKind = toolId === 'wings' ? '翼的模式格' : toolId === 'rings' ? '环/链' : '链'
            const pvVerb = toolId === 'wings' ? '框出' : '画出'
            const pvShort = logicShort(matchedNames) || headline
            const elimKeys = (res.eliminations || []).map((e) => e.cell + ':' + String(e.digit))
            const placeKeys = (res.placements || []).map((pl) => pl.cell + '=' + String(pl.digit))
            const parts = []
            if (elimKeys.length) parts.push('删 ' + elimKeys.join('、'))
            if (placeKeys.length) parts.push('填 ' + placeKeys.join('、'))
            const pvLinks = previewLinksOf(res)
            // 续四十五（15:49）：预览笔记只画与当前删数相关的实例模式格（chainPreview.patternCells），不再用 res.patternCells 的全并集。
            const pvPattern = res.chainPreview && Array.isArray(res.chainPreview.patternCells) ? res.chainPreview.patternCells.slice() : (Array.isArray(res.patternCells) ? res.patternCells.slice() : [])
            const pv = {
              toolId, label, matchedNames: matchedNames.slice(), headline,
              patternCells: pvPattern,
              eliminations: (res.eliminations || []).slice(), placements: (res.placements || []).slice(),
              links: pvLinks, stateId: displayModel.state.stateId, executed: false,
              // 执行后仍保留技巧说明（结果卡 whys）；预览阶段也拿来渲染详细卡。
              whys: Array.isArray(whys) ? whys.slice() : [],
            }
            chainPreviewRef.current = pv
            setChainPreview(pv)
            // 续四十五（12-30 16:06 用户 Nx65）：预览态 **保留选区**（不自动清空）——再点数链/数环/翼 用的是同一选区，
            // 结果一致；执行时才清空选区（见 handleLogicExecute），取消/撤销识别也保留选区，方便改选或重试。
            setToolResult({
              status: 'preview', toolId, label, matchedNames, headline,
              text: '命中（所选候选/格）：' + headline + (parts.length ? '，' + parts.join('，') : '')
                + '；已在盘面' + pvVerb + pvKind + '并标出删数（红框/红线）——请检查：点上方「命中：' + pvShort + ' 执行 ▶」或下方「执行」直接删数（记入时间轴，可撤销），或点「取消」放弃',
              eliminations: (res.eliminations || []).slice(), placements: (res.placements || []).slice(),
              patternCells: pvPattern.slice(), whys,
            })
            showFeedback('命中：' + headline + (parts.length ? '，' + parts.join('，') : '') + '；预览已' + (toolId === 'wings' ? '框出模式格与删数' : '画出' + pvKind + '与删数') + '——点上方「命中：' + pvShort + ' 执行 ▶」直接执行（或下方「执行」）', true, Boolean(pin))
            return
          }
          let next = cur
          // 续二十: no whole-board auto-fill of missing candidates — only apply the pattern's
          // eliminations (removeOnly, never adds) and placements to the current marks.
          // 续三十七：若检测器补全的候选中，待删候选在当前盘面未标记（部分候选盘），removeOnly 不会
          // 产生变化 → 记入 ghostE，盘面用幽灵红框/删除线标出，并把它们列入「删」清单（不再出现
          // 「判断出来策略却完全没有删数」）。真正已标记的候选照常删除。
          const appliedE = []
          const ghostE = []
          const seenE = new Set()
          ;(res.eliminations || []).forEach((e) => {
            const key = e.cell + ':' + Number(e.digit)
            if (seenE.has(key)) return
            seenE.add(key)
            const exists = (next.candidates[e.cell] || []).indexOf(Number(e.digit)) >= 0
            const before = next
            next = applyEditorAction(next, { type: 'candidate', cell: e.cell, digit: Number(e.digit), removeOnly: true })
            if (next !== before) appliedE.push({ cell: e.cell, digit: Number(e.digit) })
            else if (!exists) ghostE.push({ cell: e.cell, digit: Number(e.digit) })
          })
          // (b) placements: fill + auto-clean peers
          const appliedP = []
          ;(res.placements || []).forEach((pl) => {
            if (next.values[pl.cell] !== undefined) return
            const before = next
            next = applyEditorAction(next, { type: 'fill', cell: pl.cell, digit: Number(pl.digit) })
            if (next !== before) appliedP.push({ cell: pl.cell, digit: Number(pl.digit) })
          })
          if (typeof pruneEditorAnnotations === 'function') next = pruneEditorAnnotations(next)
          const allE = appliedE.concat(ghostE)
          const elimTxt = allE.map((e) => e.cell + ':' + String(e.digit)).join('、')
          const placeTxt = appliedP.map((pl) => pl.cell + '=' + String(pl.digit)).join('、')
          const applied = appliedE.length > 0 || appliedP.length > 0
          const parts = []
          if (elimTxt) parts.push('删 ' + elimTxt)
          if (placeTxt) parts.push('填 ' + placeTxt)
          const shortName = logicShort(matchedNames)
          const nameTxt = shortName && shortName !== label ? '（' + shortName + '）' : ''
          const nodeLabel = '逻辑工具：' + label + nameTxt + (parts.length ? ' → ' + parts.join('；') : '（成立但无可应用项）')
          if (applied && next !== cur) commitHistory(next, nodeLabel)
          else if (parts.length) appendHistoryNote(nodeLabel + (ghostE.length ? ' · 目标候选未标记' : ' · 成立但无可应用项'))
          toolSelRef.current = []
          setToolSel([])
          if (selectedCellsRef.current.length) setSelectionState([], { anchor: null, multi: multiModeRef.current })
          // 续四十二：非预览类工具直接执行的，执行后同样清掉工具产生的 notation（不再保留幽灵红框/删除线）；
          // 未标记的幽灵目标仍计入删数清单/结果卡与历史文字。
          clearLogicPreview()
          const ghostNote = ghostE.length ? '；其中 ' + String(ghostE.length) + ' 个目标候选原本未标记（已计入删数清单）' : ''
          const text = '命中（所选候选/格）：' + headline + (parts.length ? '，' + parts.join('，') : '')
            + (applied ? '（已应用' + ghostNote + '）' : (parts.length ? '（目标候选未标记，已计入删数清单）' : '（成立但无可应用项）'))
          setToolResult({ status: parts.length ? 'hit' : 'inert', toolId, label, matchedNames, headline, text, eliminations: allE, placements: appliedP, patternCells: [], ghostE, executed: applied && next !== cur, whys })
          showFeedback((applied ? '命中：' : (parts.length ? '命中（目标未标记）：' : '成立但无可应用项：')) + headline + (parts.length ? '，' + parts.join('，') : '') + (applied ? '；已记入时间轴，可撤销（标注已清除）' : (parts.length ? '；目标候选未标记，已计入删数清单' : '')), true, Boolean(pin))
          return
        }
        if (status === 'inert') {
          // 续二十二: X环偶环等「成立但无可排除」把引擎说明带上（例如「成环（偶环）…不是矛盾」）。
          const why = res && res.explanation ? '（' + String(res.explanation) + '）' : ''
          const shortInert = logicShort(matchedNames)
          appendHistoryNote('逻辑工具：' + label + (shortInert ? '（' + shortInert + '）' : '') + ' · 成立但无可排除')
          setToolResult({ status: 'inert', toolId, label, matchedNames, headline, text: '成立但无可排除：' + headline + why + whereText + '上成立，但盘面不变（不是矛盾；已记入时间轴）', eliminations: [], placements: [], patternCells: Array.isArray(res.patternCells) ? res.patternCells.slice() : [], whys })
          showFeedback('成立但无可排除：' + headline + '（盘面不变；已记入时间轴）', true, Boolean(pin))
          return
        }
        if (status === 'elsewhere') {
          const fe = Array.isArray(res.foundElsewhere) ? res.foundElsewhere : []
          const names = []
          fe.forEach((f) => { (f.names || []).forEach((n) => { if (names.indexOf(n) < 0) names.push(n) }) })
          const samples = fe.slice(0, 3).map((f) => ((f.names || []).join('/') || label) + (f.patternCells && f.patternCells.length ? '（' + f.patternCells.slice(0, 4).join(' ') + '）' : '')).join('；')
          const msg = '未在所选候选上命中「' + label + '」' + (names.length ? '；盘面其它位置有：' + names.join('、') + (samples ? '（' + samples + '）' : '') : '') + '（盘面不变）'
          setToolResult({ status: 'elsewhere', toolId, label, matchedNames: names, headline, text: msg, eliminations: [], placements: [], patternCells: [], whys: [] })
          showFeedback(msg, false, Boolean(pin))
          return
        }
        if (status === 'error') {
          const reason = String((res && (res.reason || (res.errors && res.errors[0]))) || '未知错误')
          fail('未能运行：' + label + '（' + reason + '）', 'error')
          return
        }
        fail('未命中：所选候选组合不构成「' + label + '」（' + whereText + '上找不到对应模式，盘面不变）', 'miss')
      }
      const handleCandidateTap = (cell, digit, event) => {
        if (logicToolsActive && mode === 'tools') {
          if (event && typeof event.stopPropagation === 'function') event.stopPropagation()
          const d = Number(digit)
          if (!Number.isInteger(d) || d < 1 || d > 9) return
          const curEd = editorRef.current
          if (curEd.values[cell] !== undefined) return
          if ((curEd.candidates[cell] || []).indexOf(d) < 0) return
          const key = cell + ':' + String(d)
          const cur = toolSelRef.current
          const at = cur.indexOf(key)
          const next = at >= 0 ? cur.filter((k) => k !== key) : cur.concat([key])
          next.sort((a, b) => {
            const pa = a.split(':'); const pb = b.split(':')
            return (cellIndexOf(pa[0]) - cellIndexOf(pb[0])) || (Number(pa[1]) - Number(pb[1]))
          })
          toolSelRef.current = next
          setToolSel(next)
          const cellN = selectedCellsRef.current.length
          showFeedback(next.length
            ? '已选 ' + String(next.length) + ' 个候选' + (cellN ? ' + ' + String(cellN) + ' 格' : '') + '：' + next.slice(0, 8).join(' ') + (next.length > 8 ? ' …' : '') + '（再点上面逻辑判定所选组合）'
            : (cellN ? '已清空候选选择（仍选 ' + String(cellN) + ' 格；再点逻辑判定所选格）' : '已清空候选选择（先选候选数或格，再点逻辑）'), true, Boolean(pin))
          return
        }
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
        commitHistory(next, before === candBrush ? '候选色：清除 ' + cell + ':' + String(d) : '候选色 ' + cell + ':' + String(d) + ' → ' + (CAND_COLOR_CN[candBrush] || candBrush) + '色')
        showFeedback(before === candBrush ? '已清除 ' + cell + ':' + String(d) + ' 的候选色' : '候选 ' + cell + ':' + String(d) + ' → ' + (CAND_COLOR_CN[candBrush] || candBrush) + '色', true, Boolean(pin))
      }
      const handleMultiToggle = () => {
        const next = !multiModeRef.current
        multiToolAutoRef.current = false
        multiModeRef.current = next
        setMultiMode(next)
        const pinMode = Boolean(pin)
        showFeedback(next
          ? (pinMode ? '多选：点格勾选/取消；Escape 退出' : '多选：点格勾选/取消；按住拖动逐格加选；Escape 退出')
          : '已退出多选（保留当前选区）', true, pinMode)
      }
      // Timeline semantics (2026-12-23, user request): clicking an earlier timeline block
      // is a NON-destructive jump — it restores that state, and every later entry stays in
      // the timeline as a dimmed/gray "future" step that can be clicked to move forward
      // again (nothing is deleted by merely looking back). A NEW operation (edit or
      // recorded 撤销) performed while future steps exist discards that future branch
      // (standard branch truncation). The 撤销 button is a RECORDED undo — it appends a
      // `撤销：<operation>` node (kind undo) to the timeline, keeping the attempted operation
      // (including failed/contradictory trials) as part of the solving record; it only
      // replays the active path up to the current pointer. historyUndoTarget replays that
      // active stack (edits push, undo nodes pop) so repeated 撤销 walks further back and
      // 撤销 ×N groups cleanly.
      const applyHistoryState = (next) => {
        skipAutoSingleRef.current = true
        editorRef.current = next
        setEditor(next)
        if (next.als && next.als.length) setAlsBuild(null)
        setLinkFrom(null)
        setLinkGrouped(false)
        setGroupDraft(null)
      }
      const restoreHistory = (index) => {
        const h = historyRef.current
        const i = Number(index)
        if (!Number.isInteger(i) || i < 0 || i >= h.entries.length) return
        const label = i === 0 ? '开始' : String(h.entries[i].label)
        if (i === h.current) {
          showFeedback('当前节点：' + label + (h.entries.length - 1 > i ? '（后面还有灰色后续步骤，可点它们前进；点更早节点回退）' : '（点更早节点回退；撤销按钮会记录一条撤销）'), true, Boolean(pin))
          return
        }
        const forward = i > h.current
        const later = h.entries.length - 1 - i
        h.current = i
        applyHistoryState(historyCloneState(h.entries[i].state))
        setToolResult(null)
        setHistoryVersion((v) => v + 1)
        if (forward) showFeedback('已前进到：' + label + '（恢复保留的后续步骤' + (later > 0 ? '，后面还有 ' + String(later) + ' 步灰色' : '') + '）', true, Boolean(pin))
        else showFeedback((i === 0 ? '已回到「开始」' : '已回到：' + label) + '（后面 ' + String(later) + ' 个历史节点保留为灰色，可点灰色节点前进；新操作会丢弃后面的节点）', true, Boolean(pin))
      }
      const handleUndo = () => {
        // 续四十二（12-30 13:36 用户「点撤销应该是撤销这个识别出来的策略。无论是执行完还是撤销，工具产生的 notation 都清掉」）：
        // 1) 数链预览还没执行时，撤销优先「取消这次识别」——不往回撤盘面、不记历史节点，清掉预览/结果。
        const pendingPv = chainPreviewRef.current
        const pendingPreview = (pendingPv && !pendingPv.executed) || (toolResult && toolResult.status === 'preview')
        if (pendingPreview) {
          clearLogicPreview()
          setToolResult(null)
          setHistoryVersion((v) => v + 1)
          showFeedback('已撤销识别：取消当前预览（盘面未改；未记入时间轴）', true, Boolean(pin))
          return
        }
        const h = historyRef.current
        const target = historyUndoTarget(h)
        if (!target) { showFeedback('已经在时间轴起点，没有可撤销的操作', true, Boolean(pin)); return }
        const droppedFuture = Math.max(0, h.entries.length - 1 - h.current)
        // 2) 撤销工具识别/执行后，工具产生的 notation（ALS 标注、预览链、幽灵/结果卡）一律清掉。
        const undoneState = historyCloneState(target.state)
        if (Array.isArray(undoneState.als) && undoneState.als.length) undoneState.als = []
        if (droppedFuture > 0) h.entries = h.entries.slice(0, h.current + 1)
        h.entries.push({ label: '撤销：' + target.undoneLabel, state: historyCloneState(undoneState), kind: 'undo', of: target.undoneLabel })
        while (h.entries.length > HISTORY_MAX + 1) h.entries.shift()
        h.current = h.entries.length - 1
        applyHistoryState(undoneState)
        clearLogicPreview()
        setToolResult(null)
        setAlsBuild(null)
        if (mode === 'als') setMode(fallbackMode)
        setHistoryVersion((v) => v + 1)
        showFeedback('已撤销：' + target.undoneLabel + '（已记入时间轴' + (droppedFuture > 0 ? '；已丢弃后面的 ' + String(droppedFuture) + ' 个后续节点' : '') + '；工具标注已清除）', true, Boolean(pin))
      }
      const actionLabel = (action, cells) => {
        const one = cells.length === 1
        const cellName = one ? cells[0] : '多格×' + cells.length
        if (action.type === 'fill') return one ? '填 ' + cells[0] + '=' + action.digit : '填 ' + action.digit + '（' + cells.length + ' 格）'
        if (action.type === 'clearValue') return '清除 ' + cellName
        if (action.type === 'candidate') {
          const d = Number(action.digit)
          if (action.removeOnly) {
            // 只删候选: count the cells that actually had the candidate removed, so a
            // mixed selection logs `候选 −3 多格×2` rather than the whole selection size.
            const hit = cells.filter((c) => !(c in (editorRef.current.values || {})) && (editorRef.current.candidates[c] || []).indexOf(d) >= 0)
            if (!hit.length) return ''
            return '候选 −' + action.digit + ' ' + (hit.length === 1 ? hit[0] : '多格×' + hit.length)
          }
          const on = cells.filter((c) => (editorRef.current.candidates[c] || []).indexOf(d) < 0).length
          return '候选 ' + (on ? '+' : '−') + action.digit + ' ' + cellName
        }
        if (action.type === 'clearCandidates') {
          if (action.candidatesOnly) {
            const hit = cells.filter((c) => Array.isArray(editorRef.current.candidates[c]) && editorRef.current.candidates[c].length > 0)
            if (!hit.length) return ''
            return '清空候选 ' + (hit.length === 1 ? hit[0] : '多格×' + hit.length)
          }
          return '清空候选 ' + cellName
        }
        if (action.type === 'color') {
          if (!action.label) return '无色 ' + cellName
          const opt = (base.colorOptions || []).find((o) => o.key === action.label)
          return '着色 ' + cellName + ' ' + ((opt && (CAND_COLOR_CN[opt.name] || opt.name)) || action.label)
        }
        if (action.type === 'border') {
          const sideName = { up: '上', right: '右', down: '下', left: '左' }[action.side] || action.side
          return '边界 ' + sideName + ' ' + cellName
        }
        return '修改'
      }
      const runAction = (action) => {
        const all = selectedCellsRef.current.slice()
        // Classic givens are locked for digits/candidates, but 着色 is a free annotation and may paint any cell.
        const cells = isClassic && action.type !== 'color' ? all.filter((cell) => !isGivenCell(cell)) : all
        if (!cells.length) return
        const cur = editorRef.current
        const next = pruneEditorAnnotations(cells.reduce((ed, cell) => applyEditorAction(ed, Object.assign({}, action, { cell })), cur))
        if (next === cur) return
        setLinkFrom(null)
        // 续十七: deleting candidates (explicit or as a side effect) no longer drops the
        // selected cell from the selection (no unfocus; kept through commitHistory/auto1/undo).
        if (action.type === 'fill') {
          const filledDigit = Number(action.digit)
          if (Number.isInteger(filledDigit) && filledDigit >= 1 && filledDigit <= 9) {
            setHighlightDigit(filledDigit)
            highlightCellRef.current = (action.cell && cells.indexOf(action.cell) >= 0) ? action.cell : (cells[cells.length - 1] || null)
          }
        }
        commitHistory(next, actionLabel(action, cells))
      }
      const handleAssumptionAction = (action) => {
        // Legacy-only path retained for old snapshots; 填数 no longer creates 假设 trials.
        const cur = editorRef.current
        const payload = Object.assign({}, action)
        if (action.type === 'assumeFill' || action.type === 'assumeClear') {
          const sel = selectedCellsRef.current
          const cell = sel.length ? sel[sel.length - 1] : ''
          if (!cell) { showFeedback('请先选一格，再按 1–9', false, Boolean(pin)); return }
          payload.cell = cell
        }
        const res = applyAssumptionAction(cur, payload)
        if (!res.changed) { showFeedback(res.message, res.ok, Boolean(pin)); return }
        commitHistory(res.editor, res.message)
        setLinkFrom(null)
        const d = Number(action.digit)
        if (action.type === 'assumeFill' && Number.isInteger(d) && d >= 1 && d <= 9) { setHighlightDigit(d); highlightCellRef.current = payload.cell || cell || null }
        showFeedback(res.message, res.ok, Boolean(pin))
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
        // Web shell modals (help / picker / import / export / state, marked [data-web-modal]):
        // while one is open the shell owns the keyboard — board shortcuts (including Esc, which
        // closes the modal) must not act on the board underneath. DSH cards never carry this mark.
        if (typeof document !== 'undefined' && document.querySelector('[data-web-modal]')) return
        // 续二十三: web timer paused → the gray「继续」overlay owns input; board keys do nothing.
        // (Native Enter/Space on the focused overlay button is not preventDefault'ed here, so it
        // still clicks the overlay and resumes the timer.)
        if (inputBlocked) return
        const key = String(event.key || '')
        const kill = (ev) => { if (ev.cancelable) { try { ev.preventDefault() } catch { /* ignore */ } } try { ev.stopPropagation() } catch { /* ignore */ } }
        if (key === 'Escape' && mode === 'als' && alsBuildActive) {
          handleAlsBuildCancel()
          if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          return
        }
        if (key === 'Escape' && (selectedCellsRef.current.length || linkFrom || linkGrouped || groupDraft || multiModeRef.current || toolSelRef.current.length)) {
          // Escape exits selection/multi (explicit), but keeps the sticky highlight;
          // use 0 / 清除 (or re-click the active highlight button) to clear it.
          // 续十八: Escape also clears the v2 candidate multi-select (toolSel).
          const hadToolSel = toolSelRef.current.length > 0
          const hadCells = selectedCellsRef.current.length > 0
          if (hadToolSel) { toolSelRef.current = []; setToolSel([]) }
          // 续二十二: 工具页默认多选——Escape 清空候选+格选区，但保留多选模式（继续点格多选）；
          // 其它页保持「Escape 退出多选」的原语义。
          clearSelection({ keepMulti: mode === 'tools' })
          setLinkFrom(null)
          setLinkGrouped(false)
          setGroupDraft(null)
          if (pin) setPinEditing(false)
          if (hadToolSel || hadCells) showFeedback(mode === 'tools' ? '已清空所选（候选/格；多选保持开启）' : '已清空候选选择（先选候选数，再点工具）', true, Boolean(pin))
          if (event.cancelable) { try { event.preventDefault() } catch { /* ignore */ } }
          return
        }
        if (!(pin ? pinEditing : showToolbar)) return
        // 续二十 (2026-12-28 20:14 user): F = 工具 on the web pages (was G; ALS lost its own tab,
        // it is the ALS key inside 工具). DSH cards/sidebar keep F = ALS. G is retired.
        const rawModeKey = TOOL_KEY_MAP[key.toLowerCase()]
        const modeKey = rawModeKey === 'als' && logicToolsActive ? 'tools' : rawModeKey
        if (modeKey && !(isClassic && modeKey === 'border') && !(modeKey === 'als' && !isClassic && alsNotationCount === 0)) { changeMode(modeKey); kill(event); return }
        // 续十七 (2026-12-28 晚 user): 「撤销、双值、自动1、多选、重做，这几个快捷键 z x c v b」
        // → Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做；XY 高亮从 X 让位到 Y（高亮页签内）。
        const k = key.toLowerCase()
        if (k === 'z') { handleUndo(); kill(event); return }
        if (k === 'x') { handleBiLocalColor(); kill(event); return }
        if (k === 'c') { handleAutoSingleToggle(); kill(event); return }
        if (k === 'v') { handleMultiToggle(); kill(event); return }
        if (k === 'b') { if (canReset) { handleReset(); kill(event) } return }
        const digit = /^[1-9]$/.test(key) ? Number(key) : 0
        const clearKey = key === 'Backspace' || key === 'Delete' || key === '0'
        if (mode === 'tools') {
          // 续十八 (v2 工具页签): digits only switch the shared 高亮 (never edit the board);
          // 0 / Backspace / Delete clears the candidate multi-select; other tool keys fall through to their tab.
          if (digit) { handleHighlight(digit); kill(event); return }
          if (clearKey) { if (toolSelRef.current.length || selectedCellsRef.current.length) { handleToolClear(); kill(event) } return }
          return
        }
        if (mode === 'highlight') {
          if (k === 'y') { handleHighlight('xy'); kill(event); return }
          if (digit) { handleHighlight(digit); kill(event); return }
          if (clearKey) { handleHighlight(0); kill(event); return }
          return
        }
        // Numeric keys fire the internal option buttons of every tool (1–9 = button
        // order; 0/Backspace/Delete = 清除/无色 where the tool has one). Disabled
        // buttons stay disabled (e.g. 链 隐藏 with 0 links, 撤销 without history).
        if (mode === 'link') {
          const cmd = toolNumericCommand('link', key)
          if (cmd) {
            if (cmd.type === 'link-kind') { handleLinkKind(cmd.kind); kill(event) }
            else if (cmd.type === 'link-hide') { if (linksHiddenRef.current || (Array.isArray(editor.links) && editor.links.length > 0)) { handleLinkHideToggle(); kill(event) } }
            else if (cmd.type === 'link-clear') { if ((Array.isArray(editor.links) && editor.links.length > 0) || linkFrom) { handleLinkClear(); kill(event) } }
            else if (cmd.type === 'link-undo') { if (linkFrom || linkGrouped || groupDraft || historyDerived.canUndo) { handleLinkUndo(); kill(event) } }
            else if (cmd.type === 'link-grouped') { handleLinkGroupedToggle(); kill(event) }
          }
          return
        }
        if (mode === 'two') {
          // no 清除 in 双色: toggle a net via its colour pair or cancel its start candidate
          const cmd = toolNumericCommand('two', key)
          const preset = cmd && cmd.type === 'two-pair' ? TWO_COLOR_PRESETS[cmd.index] : null
          if (preset) { handleTwoPair(preset.id); kill(event) }
          return
        }
        if (mode === 'candcolor') {
          const cmd = toolNumericCommand('candcolor', key)
          if (cmd && cmd.type === 'candcolor-pick') {
            const entry = base.colorOptions[cmd.index]
            if (entry) { handleCandBrush(entry.name); kill(event) }
          } else if (cmd && cmd.type === 'candcolor-clear') { handleCandColorClear(); kill(event) }
          return
        }
        if (mode === 'als') {
          if (alsBuildActive || alsNotationCount === 0) {
            // Builder keys: 1/2/3 group, 4 生成, 5/0 清空, 6 取消.
            const bcmd = alsBuildCommand(key)
            if (bcmd) {
              if (bcmd.type === 'als-build-group') handleAlsBuildGroup(bcmd.group)
              else if (bcmd.type === 'als-build-generate') { if (ALS_GROUP_IDS.every((gid) => alsBuildInfo[gid].count > 0)) handleAlsBuildGenerate() }
              else if (bcmd.type === 'als-build-clear') handleAlsBuildClear()
              else if (bcmd.type === 'als-build-cancel') handleAlsBuildCancel()
              kill(event)
            }
            return
          }
          const cmd = toolNumericCommand('als', key)
          if (cmd && cmd.type === 'als-layer') {
            if (cmd.action === 'hide') { if (!alsMarksVisible(alsLayers)) handleAlsShowAll(); else handleAlsHideAll() }
            else handleAlsToggleLayer(cmd.action)
            kill(event)
          } else if (cmd && cmd.type === 'als-clear') { handleAlsClear(); kill(event) }
          return
        }
        if (!selected) {
          // No cell selected → 1–9 in 填数/候选 trigger/toggle 高亮 for that digit (same shared
          // highlight as the 高亮 tab; no board edit). Pressing the same digit again clears it.
          if (digit && (mode === 'digit' || mode === 'candidate')) { handleHighlight(digit); kill(event); return }
          return
        }
        const allCells = selectedCellsRef.current
        const cells = isClassic ? allCells.filter((c) => !isGivenCell(c)) : allCells
        // Keyboard parity with the option buttons (QA 2026-12-27): on a given-only selection in
        // 填数/候选 mode the digit buttons fall back to 高亮, so keys 1–9 must do the same
        // (previously the keys were silent while clicking 3/5 switched highlight).
        if (isClassic && allCells.length > 0 && cells.length === 0 && (mode === 'digit' || mode === 'candidate')) {
          if (digit) { handleHighlight(digit); kill(event) }
          return
        }
        const anyValue = cells.some((c) => editor.values[c] !== undefined)
        const anyCands = cells.some((c) => Array.isArray(editor.candidates[c]) && editor.candidates[c].length > 0)
        let handled = false
        if (mode === 'digit' && digit) { runAction({ type: 'fill', digit }); handled = true }
        else if (mode === 'digit' && clearKey && anyValue) { runAction({ type: 'clearValue' }); handled = true }
        else if (mode === 'candidate' && digit) { runAction(Object.assign({ type: 'candidate', digit }, candidateDeleteOnlyRef.current ? { removeOnly: true } : {})); handled = true }
        else if (mode === 'candidate' && clearKey && (anyValue || anyCands)) {
          if (candidateDeleteOnlyRef.current) { if (anyCands) runAction({ type: 'clearCandidates', candidatesOnly: true }) }
          else runAction({ type: 'clearCandidates' })
          handled = true
        }
        else if (mode === 'color') {
          const cmd = toolNumericCommand('color', key)
          if (cmd && cmd.type === 'color') {
            const entry = base.colorOptions[cmd.index]
            if (entry) { runAction({ type: 'color', label: entry.key }); handled = true }
          } else if (cmd && cmd.type === 'color-clear') { runAction({ type: 'color', label: '' }); handled = true }
        } else if (mode === 'border') {
          const cmd = toolNumericCommand('border', key)
          if (cmd && cmd.type === 'border') { runAction({ type: 'border', side: cmd.side }); handled = true }
        }
        if (handled) kill(event)
      }
      // P2: keyboard shortcuts are only listened to while this card actually accepts them
      // (toolbar visible via focus/hover/selection/multi/highlight/always, pin editing,
      // pending link source/draft group, or the classic ALS builder). Idle cards attach
      // ZERO window keydown listeners, so a keypress no longer fans out to every card.
      const keyActive = showToolbar || pinEditing || Boolean(linkFrom) || linkGrouped || Boolean(groupDraft) || (mode === 'als' && alsBuildActive)
      React.useEffect(() => {
        if (!keyActive || typeof window === 'undefined') return undefined
        const listener = (event) => { if (keyHandlerRef.current) keyHandlerRef.current(event) }
        window.addEventListener('keydown', listener, true)
        return () => window.removeEventListener('keydown', listener, true)
      }, [keyActive])

      const handleReset = () => {
        if (!canReset) return
        // 2026-12-27 late (user): 「重做应该是在当前的步骤线后面，最后加一个重启的环节。
        // 这下重做本身呢，就不需要说再点一次确认」— 重做 is ONE click: append a `重启`
        // node at the end of the current timeline and return the board to 题目最初.
        // Earlier steps stay in the timeline (look-back; gray future blocks; 撤销 records
        // `撤销：重启` and restores the pre-restart board). The timeline/draft is kept, so
        // refresh still shows 开始 → … → 重启 on the initial board (no armed state, no
        // second confirmation, no label overflow).
        const h = historyRef.current
        const droppedFuture = Math.max(0, h.entries.length - 1 - h.current)
        const kept = h.entries.slice(0, h.current + 1)
        kept.push({ label: '重启', state: historyStateOf(puzzleInitial), kind: 'restart' })
        while (kept.length > HISTORY_MAX + 1) kept.shift()
        h.entries = kept
        h.current = kept.length - 1
        setHistoryExpanded(false)
        setBiLocalAuto(false)
        saveBiLocalAuto(false)
        setAutoSingle(false)
        editorRef.current = puzzleInitial
        setEditor(puzzleInitial)
        autoSinglePlannedRef.current = null
        skipAutoSingleRef.current = true
        setLinkFrom(null)
        setLinkGrouped(false)
        setGroupDraft(null)
        if (linksHiddenRef.current) { linksHiddenRef.current = false; setLinksHidden(false); saveLinksHidden(false) }
        setAlsLayers(alsAllLayers())
        setAlsBuild(null)
        clearSelection()
        setHighlightDigit(0)
        highlightCellRef.current = null
        updateTwoHidden([])
        setPinEditing(false)
        setToolResult(null)
        setHistoryVersion((v) => v + 1)
        showFeedback('已重做：已在时间轴末尾追加「重启」并回到题目最初（前面的步骤保留，可回看；撤销会记录「撤销：重启」' + (droppedFuture > 0 ? '；已丢弃后面的 ' + String(droppedFuture) + ' 个后续节点' : '') + '）', true)
      }

      const handleTag = async (purpose, source) => {
        if (busy) return
        const fromPin = source === 'pin'
        const notify = (text, ok) => showFeedback(text, ok, fromPin)
        setBusy(purpose)
        // 记录/分析/提示 = 存档 + 同步当前盘 (2026-12-23): the Host rewrites current-card
        // + sidebar/live mirrors from every tag-button snapshot so other devices follow.
        // When clicked from the sidebar itself, ignore the next current-card updatedAt
        // change caused by our own tag so the local timeline/history is not remounted
        // away; other sidebars and chat-card tags adopt normally. See SidebarBoard's
        // onTagSyncStart/Cancel.
        const syncsCurrent = Boolean(PURPOSES[purpose])
        let selfSyncPending = false
        if (syncsCurrent && sidebarMode && typeof props.onTagSyncStart === 'function') {
          try { props.onTagSyncStart(); selfSyncPending = true } catch { selfSyncPending = false }
        }
        try {
          const tagCells = selectionCellsForTag(selectedCellsRef.current)
          const snapshot = makeSnapshot(base, editor, displayModel, purpose, historyRef.current, { selection: selectedCellsRef.current, multi: multiModeRef.current })
          if (tagCells.length > 0) snapshot.selection = tagCells
          const saved = await saveSnapshotPayload(Object.assign({ purpose, stateId: snapshot.stateId, snapshot }, sessionId ? { sessionId } : {}))
          if (selfSyncPending && (!saved || saved.synced !== true)) {
            try { if (typeof props.onTagSyncCancel === 'function') props.onTagSyncCancel() } catch { /* ignore */ }
            selfSyncPending = false
          }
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
          const syncNote = syncsCurrent ? ' · 已同步当前盘（其他设备侧栏会自动跟随）' : ''
          if (ok) notify((fallback ? '已插入纯文本 tag ✓' : '已插入「' + info.label + '」tag ✓') + syncNote, true)
          else notify('插入失败：' + (result && result.error ? String(result.error) : '输入框未就绪') + '（快照已保存）' + syncNote, false)
        } catch (error) {
          if (selfSyncPending) { try { if (typeof props.onTagSyncCancel === 'function') props.onTagSyncCancel() } catch { /* ignore */ } }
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
      // Stable dispatchers for the memoized views (they read the latest handler closures
      // through refs, so an unchanged memoized view can never call a stale closure).
      const tagHandlerRef = React.useRef(null)
      tagHandlerRef.current = handleTag
      const onTagStable = React.useCallback((purpose) => { const fn = tagHandlerRef.current; if (typeof fn === 'function') fn(purpose) }, [])
      const restoreHistoryRef = React.useRef(null)
      restoreHistoryRef.current = restoreHistory
      const restoreHistoryStable = React.useCallback((index) => { const fn = restoreHistoryRef.current; if (typeof fn === 'function') fn(index) }, [])
      const toggleHistoryExpandedStable = React.useCallback(() => setHistoryExpanded((value) => !value), [])
      const metaRow = h(MetaRowView, { model: displayModel, edited, busy, feedback, onTag: onTagStable, hideTag: sidebarMode, largeButtons: sidebarMode && Boolean(props && props.largeControls) })

      // Memoized board SVG: hover/focus/toolbar/mode/feedback changes must not
      // rebuild 100+ SVG nodes; handlers read the latest closures through refs.
      const cellFnsRef = React.useRef({ selectCell: null, pointerDown: null })
      cellFnsRef.current = { selectCell, pointerDown: handleCellPointerDown }
      const boardHandlers = React.useMemo(() => ({
        onSelectCell: (cell, event) => cellFnsRef.current.selectCell(cell, event),
        onCellPointerDown: (cell, event) => cellFnsRef.current.pointerDown(cell, event),
      }), [])
      const boardSvgCacheRef = React.useRef(null)
      if (!boardSvgCacheRef.current) boardSvgCacheRef.current = {}
      const pinBoardSvgCacheRef = React.useRef(null)
      if (!pinBoardSvgCacheRef.current) pinBoardSvgCacheRef.current = {}
      const candColorMode = mode === 'candcolor'
      const linkMode = mode === 'link'
      const twoMode = mode === 'two'
      // Stable candidate-hit dispatchers (read the latest handleCandidateTap through a ref)
      // so cached candidate hit elements / memoized board layers never rebuild just
      // because a fresh closure was created on each render.
      const toolsMode = mode === 'tools'
      const cardHitEnabled = (candColorMode || linkMode || twoMode || toolsMode) && showToolbar
      const pinHitEnabled = candColorMode || linkMode || twoMode || toolsMode
      const candTapRef = React.useRef(null)
      candTapRef.current = { fn: handleCandidateTap, card: cardHitEnabled, pin: pinHitEnabled }
      const cardCandHit = React.useCallback((cell, digit, event) => { const cur = candTapRef.current; if (cur && cur.card && typeof cur.fn === 'function') cur.fn(cell, digit, event) }, [])
      const pinCandHit = React.useCallback((cell, digit, event) => { const cur = candTapRef.current; if (cur && cur.pin && typeof cur.fn === 'function') cur.fn(cell, digit, event) }, [])
      const visibleTwoNets = React.useMemo(() => visibleTwoNetsFor(editor.twoNets, twoHidden), [editor.twoNets, twoHidden])
      const twoNetCount = React.useMemo(() => Object.keys(normalizeTwoNets(editor.twoNets)).length, [editor.twoNets])
      const candColorCounts = React.useMemo(() => {
        const white = countCandColorName(editor.candColors, 'white')
        return { white, clearable: Math.max(0, countCandColors(editor.candColors) - white) }
      }, [editor.candColors])
      const candWhiteCount = candColorCounts.white
      const candClearableCount = candColorCounts.clearable
      const visibleLinks = React.useMemo(() => (linksHidden ? EMPTY_SVG_LIST : (Array.isArray(editor.links) ? editor.links : EMPTY_SVG_LIST)), [linksHidden, editor.links])
      const effectiveSelection = React.useMemo(() => (showToolbar && selectedCells.length ? selectedCells : EMPTY_SVG_LIST), [showToolbar, selectedCells])
      // 链 tool 撤销 availability: pending source (cancel) or any unified-history step
      // (chain edit undo / restore after 清除); rendered reactively via historyVersion.
      const linkCanUndo = Boolean(linkFrom || linkGrouped || groupDraft) || historyDerived.canUndo
      // Board SVG: the element tree is rebuilt only when a visual input changes, and
      // renderBoardSvg's per-BoardCard element cache reuses every unchanged layer/element
      // so React bails out of unchanged static/candidate nodes (P1.3). Hover/focus/
      // feedback/selection changes no longer rebuild base/digits/candidates.
      // 续三十七：预览链（数链画出的强/弱链）临时并入 links 层（不写入 editor.links / 快照）；
      // logicPreview 层画模式格框、待删候选红框/红线/幽灵与待填格。
      const previewLinksSvg = React.useMemo(() => (chainPreview && Array.isArray(chainPreview.links) ? chainPreview.links.map((lk) => ({ kind: lk.kind === 'strong' ? 'strong' : 'weak', from: lk.from, to: lk.to })) : []), [chainPreview])
      // 续四十五（15:49 用户「『数链』会画出和当前删数无关的链」）：预览有匹配链时只画匹配链（临时不叠用户自己画的链备注，
      // 避免把无关链画进来）；取消/执行后自动恢复用户链（执行时按标注清理规则剪掉失效端点）。无匹配链的预览（如翼）照旧显示用户链。
      const boardLinksSvg = React.useMemo(() => (previewLinksSvg.length ? previewLinksSvg : visibleLinks), [previewLinksSvg, visibleLinks])
      const boardLogicPreview = React.useMemo(() => (chainPreview ? {
        patternCells: chainPreview.patternCells || [],
        eliminations: chainPreview.eliminations || [],
        placements: chainPreview.placements || [],
        executed: Boolean(chainPreview.executed),
      } : null), [chainPreview])
      const boardSvg = React.useMemo(() => renderBoardSvg(displayModel, {
        selectedCells: effectiveSelection, highlightDigit, links: boardLinksSvg, candColors: editor.candColors, twoNets: visibleTwoNets,
        logicPreview: boardLogicPreview,
        linkSource: linksHidden ? null : linkFrom, linkGroupDraft: linksHidden ? null : groupDraft,
        alsLayers, assumeView, alsDraft: alsDraftRender,
        toolCands: toolsMode ? toolSel : null,
        onSelectCandidate: cardHitEnabled ? cardCandHit : null,
        touchAction: 'none', fit: sidebarMode, theme, dark,
        onSelectCell: boardHandlers.onSelectCell, onCellPointerDown: boardHandlers.onCellPointerDown,
        cache: boardSvgCacheRef.current,
      }), [displayModel, effectiveSelection, highlightDigit, boardLinksSvg, boardLogicPreview, editor.candColors, visibleTwoNets, linksHidden, linkFrom, groupDraft, alsLayers, assumeView, alsDraftRender, cardHitEnabled, cardCandHit, multiMode, sidebarMode, boardHandlers, theme, dark, alsBuildActive, toolsMode, toolSel])
      const board = h('div', {
        key: 'board', ref: boardRef, 'data-sb-board': '', 'data-sb-board-pinned': pin ? 'true' : 'false',
        onClick: handleBoardBlankClick,
        style: Object.assign({ background: theme.boardBg, borderRadius: '12px', border: '1px solid ' + theme.boardBorder, padding: '2px', overflow: 'hidden', visibility: pin ? 'hidden' : 'visible' }, sidebarMode ? { flex: '1 1 auto', minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' } : {}),
      }, boardSvg)
      const biLocalActive = biLocalAuto || candWhiteCount > 0
      const twoResolved = React.useMemo(() => resolveTwoColorLayers(displayModel, editor.twoNets, editor.candColors), [displayModel, editor.twoNets, editor.candColors])
      const twoVisibleResolved = React.useMemo(() => (twoHidden.length ? resolveTwoColorLayers(displayModel, visibleTwoNets, editor.candColors) : twoResolved), [displayModel, visibleTwoNets, editor.candColors, twoHidden.length, twoResolved])
      const alsBuildToolbar = React.useMemo(() => (alsBuildActive
        ? { active: ALS_GROUP_IDS.indexOf(alsBuild && alsBuild.active) >= 0 ? alsBuild.active : 'A', groups: { A: (alsBuild && alsBuild.groups && alsBuild.groups.A) || [], B: (alsBuild && alsBuild.groups && alsBuild.groups.B) || [], C: (alsBuild && alsBuild.groups && alsBuild.groups.C) || [] } }
        : null), [alsBuildActive, alsBuild])
      const toolbarInfo = {
        editor, selected, selectedCells, multiMode, mode, edited, canReset, colorOptions: base.colorOptions, classic: isClassic, dark,
        highlightDigit, linkKind, linkFrom, links: editor.links, linksHidden, linkCanUndo, linkGrouped, groupDraftCount: groupDraft ? groupDraft.cells.length : 0,
        candBrush, candColorCount: countCandColors(editor.candColors), candWhiteCount, candClearableCount, twoNetCount,
        biLocalActive, biLocalAuto, autoSingle, candidateDeleteOnly,
        twoPair, twoLayers: twoResolved.layers, twoOverlapCount: twoVisibleResolved.overlaps.length, twoHidden,
        alsCount: alsNotationCount, alsLayers, alsBuild: alsBuildToolbar, alsHasSelection: Boolean(selectedCells.length || toolSel.length),
        logicTools: Boolean(logicToolsActive), toolSelCount: toolSel.length, toolSel: toolSel.slice(0, 4),
        toolFamilies: logicTools && Array.isArray(logicTools.families) ? logicTools.families : [],
        toolResult: logicToolsActive ? toolResult : null,
        undoDisabled: !historyDerived.canUndo, sidebarLayout: sidebarMode, largeControls: Boolean(props && props.largeControls), tagFeedback: sidebarMode ? feedback : null,
      }
      const tbActionsRef = React.useRef(null)
      tbActionsRef.current = {
        onMode: changeMode, onAction: runAction, onReset: handleReset, onHighlight: handleHighlight,
        onLinkKind: handleLinkKind, onClearLinks: handleLinkClear, onToggleLinksHidden: handleLinkHideToggle, onUndoLink: handleLinkUndo, onLinkGroupedToggle: handleLinkGroupedToggle,
        onCandBrush: handleCandBrush, onClearCandColors: handleCandColorClear, onBiLocalColor: handleBiLocalColor, onAutoSingleToggle: handleAutoSingleToggle,
        onCandidateDeleteOnlyToggle: handleCandidateDeleteOnlyToggle, onTwoPair: handleTwoPair, onAlsToggleLayer: handleAlsToggleLayer, onAlsHideAll: handleAlsHideAll,
        onAlsShowAll: handleAlsShowAll, onClearAls: handleAlsClear, onAlsExecute: handleAlsExecute, onAlsBuildGroup: handleAlsBuildGroup, onAlsBuildGenerate: handleAlsBuildGenerate,
        onAlsBuildClear: handleAlsBuildClear, onAlsBuildCancel: handleAlsBuildCancel, onMultiToggle: handleMultiToggle, onUndo: handleUndo, onFillAllCandidates: handleFillAllCandidates,
        onToolClear: handleToolClear, onToolRun: handleToolRun, onToolExecute: handleLogicExecute, onToolAls: () => changeMode('als'),
      }
      const tbActions = React.useMemo(() => {
        const out = {}
        Object.keys(tbActionsRef.current || {}).forEach((name) => {
          out[name] = (...args) => { const fn = tbActionsRef.current && tbActionsRef.current[name]; if (typeof fn === 'function') return fn(...args) }
        })
        return out
      }, [])
      const editorToolbar = showToolbar ? h(EditorToolbarView, { info: toolbarInfo, actions: tbActions }) : null
      const toolbar = editorToolbar ? h('div', { key: 'toolbar-wrap', 'data-sb-toolbar-wrap': '', style: { flex: sidebarMode ? '0 0 auto' : undefined } }, editorToolbar) : null
      const legend = base.legend.length > 0 ? h('div', { key: 'legend', style: { display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: '10px', fontSize: '12.5px', lineHeight: 1.35, color: TEXT_SECONDARY, flex: sidebarMode ? '0 0 auto' : undefined } }, base.legend.map((item, index) => renderLegendItem(item, index, theme))) : null
      const alsLegend = h(AlsLegendView, { als: editor.als, theme, model: displayModel, layers: alsLayers })
      const notes = base.notes.length > 0 ? h('div', { key: 'notes', style: { marginTop: '8px', fontSize: '12.5px', lineHeight: 1.65, color: TEXT_SECONDARY, flex: sidebarMode ? '0 0 auto' : undefined } }, base.notes.map((note, index) => h('div', { key: 'note:' + String(index), style: { overflowWrap: 'anywhere' } }, note))) : null
      // Unified history timeline (2026-12-23): every operation from the start of the card
      // is recorded in memory (+ draft). Consecutive identical operations are grouped
      // (撤销 ×3, 自动1：… ×2). Only the most recent 3 operation blocks are shown by
      // default; older blocks fold behind `更早 N 步` and expand on demand. Clicking an
      // earlier block jumps back WITHOUT deleting later steps: entries after `current`
      // stay in the timeline as dimmed/gray future blocks and can be clicked to move
      // forward again. A new operation (edit / recorded 撤销) from an older node discards
      // the future branch. The shared 撤销 button appends a recorded `撤销：<operation>`
      // block instead (keeping trial-and-error records).
      const histNow = historyRef.current
      const historyBar = (sidebarMode || histNow.entries.length > 1)
        ? h(HistoryBarView, { history: histNow, version: historyVersion, blocks: historyDerived.blocks, futureCount: historyDerived.futureCount, expanded: historyExpanded, sidebarMode, onRestore: restoreHistoryStable, onToggleExpanded: toggleHistoryExpandedStable })
        : null
      // P2: stable root callbacks (plain focus/hover toggles no longer allocate a closure
      // per render; memoized sub-views keep their props identity).
      const onRootFocusStable = React.useCallback(() => setFocused(true), [])
      const onRootEnterStable = React.useCallback(() => setHovered(true), [])
      const onRootLeaveStable = React.useCallback(() => setHovered(false), [])
      // Optional live-state reporting for the standalone web shell's snapshot export:
      // gives the page the current editor, the complete in-memory timeline (including
      // gray future entries after a look-back) and transient selection/mode context,
      // without waiting for the debounced draft. DSH cards/sidebar don't pass this prop.
      React.useLayoutEffect(() => {
        if (typeof onEditorState !== 'function') return
        onEditorState({
          base, editor, displayModel, history: historyRef.current,
          selectedCells, multiMode, mode, highlightDigit, edited,
        })
      }, [onEditorState, base, editor, displayModel, selectedCells, multiMode, mode, highlightDigit, edited, historyVersion])
      // Optional web shell layout (webPanel=true): split the card into a left board column
      // and a right tools/timeline column; the standalone web page positions/stylises these
      // two wrappers (DSH chat cards / right sidebar keep the default single-column tree).
      const metaNode = h('div', { key: 'meta', style: { flex: sidebarMode ? '0 0 auto' : undefined } }, metaRow)
      // Web layout: the board stage shows ONLY the board (puzzle identity lives in the
      // page's app bar / picker), so the board is optically centred with symmetric padding.
      const webLeft = webPanel ? h('div', { key: 'web-left', 'data-sb-web-left': '', style: { minWidth: 0 } }, board) : null
      const logicResult = webPanel && logicToolsActive && toolResult
        ? h(LogicResultView, { result: toolResult, onExecute: handleLogicExecute, onCancel: handleLogicCancel })
        : null
      // 续二十: optional header slot above the toolbar in the right column (the web shell puts
      // the per-puzzle timer there on desktop; mobile renders it under the brand instead).
      // 续二十八: the right column is now a wrapper ([data-sb-web-right-col]) holding the optional
      // outside-above slot (webRightTop — desktop timer, centered over the card) and the white
      // tools card ([data-sb-web-right]) itself. webRightHeader stays inside the card for
      // backwards compatibility; the web shell no longer passes it.
      const webRightCard = webPanel ? h('div', { key: 'web-right', 'data-sb-web-right': '', style: { minWidth: 0 } },
        webRightHeader, toolbar, logicResult, alsLegend, legend, notes, historyBar) : null
      const webRight = webPanel ? h('div', { key: 'web-right-col', 'data-sb-web-right-col': '', style: { minWidth: 0 } },
        webRightTop, webRightCard) : null
      const cardChildren = webPanel ? [webLeft, webRight] : [header, metaNode, board, toolbar, historyBar, alsLegend, legend, notes]
      const figure = h('figure', {
        ref: rootRef, tabIndex: 0, role: 'group', 'data-sb-card': '', 'data-sb-pin-eligible': pinEnabled ? 'true' : 'false',
        'data-sb-multi-selection': multiMode ? 'true' : 'false', 'aria-label': base.title.trim() || 'sudoku-board',
        'data-sb-web-panel': webPanel ? 'true' : undefined,
        onPointerDown: onRootPointerDown, onFocus: onRootFocusStable, onBlur: onRootBlur,
        onMouseEnter: onRootEnterStable, onMouseLeave: onRootLeaveStable,
        style: Object.assign({
          margin: sidebarMode ? '0' : '0 auto', padding: sidebarMode ? '7px 5px 7px' : '14px 16px 12px', width: '100%', maxWidth: sidebarMode ? 'none' : String(base.width) + 'px',
          boxSizing: 'border-box', background: CARD_BG, border: '1px solid ' + (focused ? 'var(--sb-focus-border)' : CARD_BORDER), borderRadius: sidebarMode ? '12px' : '16px',
          color: TEXT_PRIMARY, fontFamily: 'inherit', textAlign: 'left', outline: 'none',
          boxShadow: focused ? 'var(--sb-card-focus-shadow)' : 'var(--sb-card-shadow)',
        }, sidebarMode ? { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, overflow: 'hidden' } : {}),
      }, ...cardChildren)

      let pinned = null
      if (pin) {
        const overlay = minimized
          ? renderPinnedMini(displayModel, { pin, theme, dark, onExpand: handleExpand, onDragStart: (event) => beginDrag(event, 'mini') })
          : renderPinnedBoard(displayModel, {
            pin, theme, dark, onCollapse: handleCollapse, onDragStart: (event) => beginDrag(event, 'panel'), editor, selected, selectedCells, multiMode, mode,
            edited, canReset, colorOptions: base.colorOptions, classic: isClassic, editing: pinEditing, onSelectCell: boardHandlers.onSelectCell, onCellPointerDown: boardHandlers.onCellPointerDown,
            highlightDigit, onHighlight: handleHighlight,
            linkKind, linkFrom, links: editor.links, linksHidden, linkCanUndo, onLinkKind: handleLinkKind, onClearLinks: handleLinkClear, onToggleLinksHidden: handleLinkHideToggle, onUndoLink: handleLinkUndo,
            linkGrouped, groupDraftCount: groupDraft ? groupDraft.cells.length : 0, onLinkGroupedToggle: handleLinkGroupedToggle,
            candBrush, candColorCount: countCandColors(editor.candColors), candWhiteCount, candClearableCount, twoNetCount, onCandBrush: handleCandBrush, onClearCandColors: handleCandColorClear,
            biLocalActive, biLocalAuto, onBiLocalColor: handleBiLocalColor,
            autoSingle, onAutoSingleToggle: handleAutoSingleToggle,
            candidateDeleteOnly, onCandidateDeleteOnlyToggle: handleCandidateDeleteOnlyToggle,
            twoPair, twoLayers: twoResolved.layers, twoOverlapCount: twoVisibleResolved.overlaps.length, twoHidden, onTwoPair: handleTwoPair,
            alsCount: alsNotationCount, alsLayers, onAlsToggleLayer: handleAlsToggleLayer, onAlsHideAll: handleAlsHideAll, onAlsShowAll: handleAlsShowAll, onClearAls: handleAlsClear, onAlsExecute: handleAlsExecute,
            alsBuild: alsBuildToolbar, alsHasSelection: Boolean(selectedCells.length || toolSel.length),
            onAlsBuildGroup: handleAlsBuildGroup, onAlsBuildGenerate: handleAlsBuildGenerate, onAlsBuildClear: handleAlsBuildClear, onAlsBuildCancel: handleAlsBuildCancel,
            alsDraft: alsDraftRender,
            candColors: editor.candColors, twoNets: visibleTwoNets, linkSource: linksHidden ? null : linkFrom, linkGroupDraft: linksHidden ? null : groupDraft, onSelectCandidate: pinHitEnabled ? pinCandHit : null, boardCache: pinBoardSvgCacheRef.current,
            onMultiToggle: handleMultiToggle, touchAction: 'none', onBlankClick: handleBoardBlankClick,
            undoDisabled: !historyDerived.canUndo, onUndo: handleUndo, onFillAllCandidates: handleFillAllCandidates, assumeView,
            onPinPointerDown: () => { pinPointerRef.current = Date.now() },
            onMode: changeMode, onAction: runAction, onReset: handleReset, onTag: (purpose) => handleTag(purpose, 'pin'), busy,
            feedback: pinFeedback, zoom: pinZoom, onZoomIn: () => zoomStep(PIN_ZOOM_STEP), onZoomOut: () => zoomStep(1 / PIN_ZOOM_STEP),
          })
        const content = overlay
        pinned = (typeof document !== 'undefined' && ReactDOM && typeof ReactDOM.createPortal === 'function') ? ReactDOM.createPortal(content, document.body) : content
      }
      return h(React.Fragment, null, figure, pinned)
    }

    /* ===== src/90-sidebar.js — SidebarBoard: right-sidebar pane, follow/self-sync, visibility-gated heartbeat ===== */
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
      const loadRef = React.useRef(load)
      loadRef.current = load
      const [reloadKey, setReloadKey] = React.useState(0)
      // 记录/分析/提示 = 存档 + 同步当前盘: a tag button clicked from this sidebar updates
      // current-card on the Host; remember that we caused the next updatedAt change so
      // polling does NOT remount this pane (keeps the local timeline/history).
      // `followedAtRef` tracks the latest current-card updatedAt adopted or skipped.
      const followedAtRef = React.useRef('')
      // P3 conditional GET: remember the ETag from the last 200/304 response and send
      // If-None-Match. A 304 (or a tiny `{unchanged:true}` reply) means the card did not
      // change → no JSON body parse, no comparison, no state update.
      const etagRef = React.useRef('')
      const selfSyncRef = React.useRef(false)
      const selfSyncTimerRef = React.useRef(null)
      const paneRef = React.useRef(null)
      const [paneWidth, setPaneWidth] = React.useState(0)
      // 续三十六：右边栏对齐网页 —— 选题目录（Nx01–Nx65）/ 切题 / 每题目进度 / SE 参考分。
      const [pickerOpen, setPickerOpen] = React.useState(false)
      const [pickerFilter, setPickerFilter] = React.useState('all')
      const [pickerBusy, setPickerBusy] = React.useState(false)
      const [pickerError, setPickerError] = React.useState('')
      const [catalog, setCatalog] = React.useState(null)
      const currentPuzzleIdRef = React.useRef('')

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
      // floating pinned overlay while this dedicated editor is open. P1.2: heartbeat is
      // 10s (not 1s) and only writes when the visible state changes or a beat is due;
      // hidden/background panes write nothing and drop the marker immediately.
      React.useEffect(() => {
        if (typeof window === 'undefined' || typeof document === 'undefined') return undefined
        let lastActive = null
        let lastBeat = 0
        let timer = null
        const activeNow = () => sidebarPaneVisible(paneRef.current)
        const write = (active) => {
          try {
            if (active) window.localStorage.setItem(SIDEBAR_ACTIVE_KEY, String(Date.now()))
            else window.localStorage.removeItem(SIDEBAR_ACTIVE_KEY)
          } catch { /* ignore */ }
        }
        const broadcast = () => { try { window.dispatchEvent(new Event('sudoku-board:sidebar-open-changed')) } catch { /* ignore */ } }
        const sync = (force) => {
          const active = activeNow()
          const changed = active !== lastActive
          if (changed || force) {
            lastActive = active
            write(active)
            lastBeat = active ? Date.now() : 0
            if (active || changed) broadcast()
          } else if (active && Date.now() - lastBeat >= SIDEBAR_HEARTBEAT_MS - 500) {
            // Refresh the TTL marker only on the 10s beat; no broadcast (state unchanged).
            write(true)
            lastBeat = Date.now()
          }
        }
        sync(true)
        timer = setInterval(() => sync(false), SIDEBAR_HEARTBEAT_MS)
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
          broadcast()
        }
      }, [load.status, reloadKey])

      // 续三十六：current-card GET 保持旧字段（card/ok/source/updatedAt）；puzzleSwitch 标记从 /puzzle 读，
      // 用于让切题后的 remount 跳过旧草稿过期守卫（GET /current-card 的 legacy 形状不被破坏）。
      const fetchPuzzleSwitch = async () => {
        try {
          if (typeof fetch !== 'function') return false
          const res = await fetch('/sudoku-board/puzzle', { credentials: 'same-origin', cache: 'no-store' })
          const body = await res.json()
          return Boolean(body && body.ok === true && body.puzzleSwitch === true)
        } catch { return false }
      }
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
          followedAtRef.current = String(body.updatedAt || '')
          if (!cancelled) setLoad({ status: 'ready', model, text, updatedAt: String(body.updatedAt || ''), puzzleSwitch: await fetchPuzzleSwitch() })
        }
        run().catch((error) => { if (!cancelled) setLoad({ status: 'error', error: error && error.message ? error.message : String(error) }) })
        return () => { cancelled = true }
      }, [reloadKey])

      // Auto-follow current-card (2026-12-22 night): chat-side apply/backtrack rewrites
      // current-card.json (+ updatedAt) while this pane is open. The sidebar is an
      // independent live editor — its own edits only POST /sidebar and never touch
      // current-card — so a changed current-card.updatedAt means a server-side new board:
      // adopt it (re-mount BoardCard via the updatedAt key) instead of staying on the old
      // board and overwriting /sidebar with stale marks on the next heartbeat. All derived
      // overlays (双值 white boxes, 双色 nets) then recompute from the adopted candidates.
      // Own edits are never clobbered because they do not change current-card.updatedAt.
      React.useEffect(() => {
        if (load.status !== 'ready') return undefined
        let cancelled = false
        let lastCheckAt = 0
        const check = async (force) => {
          if (cancelled || typeof fetch !== 'function') return
          // P1.2: pause polling unless the page is visible AND the pane is really on screen;
          // resume immediately (visibilitychange / sidebar-open-changed) with one aligned GET.
          if (!sidebarPaneVisible(paneRef.current)) return
          const now = Date.now()
          if (!force && now - lastCheckAt < 300) return
          lastCheckAt = now
          try {
            const init = { credentials: 'same-origin', cache: 'no-store' }
            const etag = etagRef.current
            if (etag) init.headers = { 'if-none-match': etag }
            const res = await fetch('/sudoku-board/current-card', init)
            if (cancelled || !res) return
            try {
              const nextEtag = res.headers && typeof res.headers.get === 'function' ? res.headers.get('etag') : ''
              if (nextEtag) etagRef.current = String(nextEtag)
            } catch { /* no ETag header (stub / proxy) → next poll is a full 200 */ }
            if (res.status === 304) return
            if (!res.ok) return
            let body = null
            try { body = await res.json() } catch { return }
            if (cancelled || !body || body.ok !== true) return
            // Tiny unchanged reply (`?since=` / conditional): nothing to adopt.
            if (body.unchanged === true && !body.card) return
            if (!body.card) return
            const cur = loadRef.current
            if (cur.status !== 'ready') return
            const nextUpdatedAt = String(body.updatedAt || '')
            const curUpdatedAt = String(followedAtRef.current || cur.updatedAt || '')
            if (!nextUpdatedAt || nextUpdatedAt === curUpdatedAt) return
            // Our own tag click (记录/分析/提示): the Host rewrote current-card from the
            // state this sidebar just saved — consume the updatedAt without remounting
            // (the local editor is already that state and keeps its timeline). Other
            // devices' sidebars and chat-card tag clicks are not marked self-sync and
            // adopt normally.
            if (selfSyncRef.current) {
              selfSyncRef.current = false
              if (selfSyncTimerRef.current) { clearTimeout(selfSyncTimerRef.current); selfSyncTimerRef.current = null }
              followedAtRef.current = nextUpdatedAt
              return
            }
            followedAtRef.current = nextUpdatedAt
            const text = JSON.stringify(body.card)
            const model = parseSpec(text)
            setLoad({ status: 'ready', model, text, updatedAt: nextUpdatedAt, puzzleSwitch: await fetchPuzzleSwitch() })
          } catch { /* transient; retry on the next tick */ }
        }
        const timer = setInterval(() => { check(false) }, SIDEBAR_FOLLOW_POLL_MS)
        const onVis = () => { if (typeof document !== 'undefined' && !(document.hidden || document.visibilityState === 'hidden')) check(true) }
        const onOpen = () => { if (sidebarPaneVisible(paneRef.current)) check(true) }
        document.addEventListener('visibilitychange', onVis)
        window.addEventListener('sudoku-board:sidebar-open-changed', onOpen)
        return () => {
          cancelled = true
          clearInterval(timer)
          document.removeEventListener('visibilitychange', onVis)
          window.removeEventListener('sudoku-board:sidebar-open-changed', onOpen)
        }
      }, [load.status])

      // 记录/分析/提示 = 存档 + 同步当前盘: called by BoardCard around a sidebar tag POST.
      // Start marks the next current-card change as self-caused (ignore once; 5s safety
      // timeout in case the save fails before the Host writes current-card). Cancel
      // clears it when the save failed or the Host reported synced:false.
      const onTagSyncStart = () => {
        selfSyncRef.current = true
        if (selfSyncTimerRef.current) clearTimeout(selfSyncTimerRef.current)
        selfSyncTimerRef.current = setTimeout(() => { selfSyncRef.current = false; selfSyncTimerRef.current = null }, 5000)
      }
      const onTagSyncCancel = () => {
        selfSyncRef.current = false
        if (selfSyncTimerRef.current) { clearTimeout(selfSyncTimerRef.current); selfSyncTimerRef.current = null }
      }
      React.useEffect(() => () => {
        if (selfSyncTimerRef.current) { clearTimeout(selfSyncTimerRef.current); selfSyncTimerRef.current = null }
      }, [])

      // ---- 续三十六：选题目录 / 切题 / 每题目进度 ----------------------------------
      const puzzleId = load.status === 'ready' ? String(load.model.id || (load.model.state && load.model.state.puzzle) || '') : ''
      currentPuzzleIdRef.current = puzzleId
      const refreshCatalog = React.useCallback(async () => {
        if (typeof fetch !== 'function') return
        try {
          const res = await fetch('/sudoku-board/puzzles?sessionId=' + encodeURIComponent(String(sessionId || 'sidebar')), { credentials: 'same-origin', cache: 'no-store' })
          const body = await res.json()
          if (body && body.ok === true && Array.isArray(body.puzzles)) setCatalog(body)
        } catch { /* transient: keep previous catalog */ }
      }, [sessionId])
      React.useEffect(() => {
        if (load.status !== 'ready') return undefined
        refreshCatalog()
        return undefined
      }, [load.status, load.updatedAt, refreshCatalog])
      React.useEffect(() => {
        if (!pickerOpen) return undefined
        refreshCatalog()
        const onKey = (e) => {
          if (e.key !== 'Escape') return
          e.preventDefault(); e.stopPropagation()
          setPickerOpen(false)
        }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
      }, [pickerOpen, refreshCatalog])
      // 重做 (重启) at 题目最初 → 清掉该题 Host 保存的 base（puzzle-progress/<id>.json）。
      const onEditorState = React.useCallback((info) => {
        const id = currentPuzzleIdRef.current
        if (!id) return
        const hist = info && info.history
        const entries = hist && Array.isArray(hist.entries) ? hist.entries : []
        const last = entries[entries.length - 1] || {}
        if (last.kind === 'restart' || last.label === '重启') {
          try {
            fetch('/sudoku-board/puzzle-progress', {
              method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
              body: JSON.stringify({ id, clear: true }),
            }).catch(() => {})
          } catch { /* ignore */ }
        }
      }, [])
      const openPicker = () => {
        setPickerError('')
        setPickerFilter('all')
        setPickerOpen(true)
        refreshCatalog()
      }
      const switchToPuzzle = async (rawId) => {
        const id = String(rawId || '').trim()
        if (!id || pickerBusy) return
        setPickerBusy(true); setPickerError('')
        try {
          const res = await fetch('/sudoku-board/puzzle', {
            method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
            body: JSON.stringify({ id, sessionId: String(sessionId || 'sidebar') }),
          })
          let body = null
          try { body = await res.json() } catch { body = null }
          if (!res.ok || !body || body.ok !== true || !body.card) {
            setPickerError((body && body.error) || ('切题失败（HTTP ' + String(res.status) + '）'))
            setPickerBusy(false)
            return
          }
          const text = JSON.stringify(body.card)
          const model = parseSpec(text)
          followedAtRef.current = String(body.updatedAt || '')
          setPickerOpen(false)
          setPickerBusy(false)
          setLoad({ status: 'ready', model, text, updatedAt: String(body.updatedAt || ''), puzzleSwitch: true })
          refreshCatalog()
        } catch (error) {
          setPickerError(String(error && error.message ? error.message : error))
          setPickerBusy(false)
        }
      }
      const pickRandomPuzzle = () => {
        const list = catalog && Array.isArray(catalog.puzzles) ? catalog.puzzles : []
        if (!list.length) return
        const pool = list.filter((p) => p.id !== puzzleId)
        const from = pool.length ? pool : list
        const pick = from[Math.floor(Math.random() * from.length)]
        if (pick) switchToPuzzle(pick.id)
      }
      const currentEntry = catalog && Array.isArray(catalog.puzzles) ? catalog.puzzles.find((p) => p.id === puzzleId) : null
      const currentLabel = puzzleId
        ? (currentEntry ? (puzzleId + ' · ' + currentEntry.level + ' · SE ' + Number(currentEntry.seScore).toFixed(1)) : (puzzleId === 'MaEw' ? 'MaEw' : puzzleId))
        : '题目'
      const filterLevels = catalog && Array.isArray(catalog.levels) && catalog.levels.length
        ? catalog.levels
        : ['硬核', '奇趣', '炼狱', '地狱', '宗师', '大师', '挑战', '进阶', '中等']
      const filterValues = filterLevels.concat(['做过', 'all'])
      const allPuzzles = catalog && Array.isArray(catalog.puzzles) ? catalog.puzzles : []
      const filteredPuzzles = allPuzzles.filter((p) => {
        if (pickerFilter === 'all') return true
        if (pickerFilter === '做过') return Boolean(p.progress && p.progress.hasProgress)
        return p.level === pickerFilter
      })
      const pickerNode = pickerOpen ? h('div', {
        key: 'sb-picker', 'data-sb-puzzle-picker': '', role: 'dialog', 'aria-modal': 'true', 'aria-label': '选择题目',
        onClick: (e) => { if (e.target === e.currentTarget) setPickerOpen(false) },
        style: { position: 'absolute', inset: 0, zIndex: 60, background: 'rgba(15,23,42,.42)', display: 'flex', flexDirection: 'column', padding: '8px', boxSizing: 'border-box' },
      }, h('div', {
        'data-sb-puzzle-panel': '',
        style: { flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', background: dark ? '#151517' : '#ffffff', color: TEXT_PRIMARY, borderRadius: '14px', border: '1px solid ' + CARD_BORDER, overflow: 'hidden', boxShadow: '0 18px 44px -16px rgba(15,23,42,.55)' },
      },
        h('div', { key: 'head', style: { display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 10px', borderBottom: '1px solid ' + CARD_BORDER, flex: '0 0 auto' } },
          h('strong', { style: { fontSize: '13px', fontWeight: 800 } }, '选择题目'),
          h('span', { 'data-sb-puzzle-count': '', style: { fontSize: '11px', color: TEXT_SECONDARY } }, String(filteredPuzzles.length) + ' / ' + String(catalog ? catalog.total : 65) + ' 题'),
          h('button', {
            type: 'button', 'data-sb-puzzle-random': '', disabled: pickerBusy || !allPuzzles.length, onClick: pickRandomPuzzle,
            title: '随机一题（Nx01–Nx65 中随机）',
            style: { marginLeft: 'auto', padding: '4px 9px', borderRadius: '999px', border: '1px solid ' + CARD_BORDER, background: CARD_BG, color: TEXT_PRIMARY, fontFamily: 'inherit', fontSize: '11px', fontWeight: 700, cursor: pickerBusy ? 'default' : 'pointer', whiteSpace: 'nowrap' },
          }, '随机一题'),
          h('button', {
            type: 'button', 'data-sb-puzzle-close': '', 'aria-label': '关闭选题目录', onClick: () => setPickerOpen(false),
            style: { width: '28px', height: '28px', borderRadius: '999px', border: '1px solid ' + CARD_BORDER, background: CARD_BG, color: TEXT_PRIMARY, fontFamily: 'inherit', fontSize: '15px', lineHeight: 1, cursor: 'pointer', flex: '0 0 auto' },
          }, '×'),
        ),
        h('div', { key: 'filters', 'data-sb-puzzle-filters': '', style: { display: 'flex', flexWrap: 'wrap', gap: '4px', padding: '7px 10px', borderBottom: '1px solid ' + CARD_BORDER, flex: '0 0 auto' } },
          filterValues.map((f) => h('button', {
            key: 'f:' + f, type: 'button', 'data-sb-puzzle-filter': f === 'all' ? 'all' : f,
            'aria-pressed': pickerFilter === f ? 'true' : 'false',
            onClick: () => setPickerFilter(f),
            style: { padding: '3px 9px', borderRadius: '999px', fontFamily: 'inherit', fontSize: '11px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
              border: '1px solid ' + (pickerFilter === f ? 'var(--sb-active-bg, #0b4fbd)' : CARD_BORDER),
              background: pickerFilter === f ? 'var(--sb-active-bg, rgba(11,79,189,.10))' : 'transparent',
              color: pickerFilter === f ? 'var(--sb-active-text, #0b4fbd)' : TEXT_PRIMARY },
          }, f === 'all' ? '全部' : f)),
        ),
        pickerError ? h('div', { key: 'err', 'data-sb-puzzle-error': '', role: 'alert', style: { margin: '6px 10px 0', padding: '6px 8px', borderRadius: '8px', background: 'rgba(178,58,48,.10)', color: 'var(--sb-feedback-err)', fontSize: '11px', fontWeight: 650, flex: '0 0 auto' } }, pickerError) : null,
        h('div', {
          key: 'list', 'data-sb-puzzle-list': '',
          style: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '8px 9px 12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: '7px', alignContent: 'start' },
        }, filteredPuzzles.map((p) => {
          const filled = p.progress ? Number(p.progress.filled) || 0 : Number(p.givensCount) || 0
          const cands = p.progress ? Number(p.progress.candidates) || 0 : 0
          const percent = p.progress ? Number(p.progress.percent) || Math.round((filled / 81) * 100) : Math.round((filled / 81) * 100)
          const isCurrent = p.id === puzzleId
          const hasProgress = Boolean(p.progress && p.progress.hasProgress)
          return h('button', {
            key: p.id, type: 'button', 'data-sb-puzzle-card': p.id, 'data-sb-puzzle-level': p.level,
            'data-sb-puzzle-se': Number(p.seScore).toFixed(1), 'data-sb-puzzle-filled': String(filled),
            'data-sb-puzzle-candidates': String(cands), 'data-sb-puzzle-progress': String(percent),
            'data-sb-puzzle-current': isCurrent ? 'true' : 'false', 'aria-pressed': isCurrent ? 'true' : 'false',
            disabled: pickerBusy, onClick: () => switchToPuzzle(p.id),
            title: p.id + ' · ' + p.title + ' · ' + p.level + ' · SE ' + Number(p.seScore).toFixed(1) + (hasProgress ? ' · 已填 ' + filled + '/81 · 候选 ' + cands : ''),
            style: { textAlign: 'left', padding: '7px 8px', borderRadius: '10px', border: '1px solid ' + (isCurrent ? 'var(--sb-active-bg, #0b4fbd)' : CARD_BORDER), background: isCurrent ? 'var(--sb-active-bg, rgba(11,79,189,.08))' : CARD_BG, cursor: pickerBusy ? 'default' : 'pointer', fontFamily: 'inherit', color: TEXT_PRIMARY, display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0, opacity: pickerBusy ? 0.72 : 1 },
          },
            h('span', { key: 'l1', style: { display: 'flex', alignItems: 'center', gap: '4px', minWidth: 0 } },
              h('strong', { key: 'id', 'data-sb-puzzle-card-id': '', style: { fontSize: '12px', fontWeight: 800 } }, p.id),
              isCurrent ? h('span', { key: 'cur', 'data-sb-puzzle-card-current-badge': '', style: { fontSize: '9px', fontWeight: 800, padding: '0 4px', borderRadius: '999px', background: 'var(--sb-active-bg, #0b4fbd)', color: '#fff', lineHeight: '14px' } }, '当前') : null,
              h('span', { key: 'lv', 'data-sb-puzzle-card-level': '', style: { marginLeft: 'auto', fontSize: '9.5px', fontWeight: 700, color: TEXT_SECONDARY } }, p.level),
            ),
            h('span', { key: 't', 'data-sb-puzzle-card-title': '', style: { fontSize: '11px', color: TEXT_SECONDARY, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, String(p.title || '').replace(/^经典 9×9 · /, '')),
            h('span', { key: 'l2', style: { display: 'flex', alignItems: 'center', gap: '5px', fontSize: '10px', color: TEXT_SECONDARY, whiteSpace: 'nowrap' } },
              h('span', { key: 'se', 'data-sb-puzzle-card-se': '', style: { fontWeight: 750, color: dark ? '#a9c7ff' : '#17408a' } }, 'SE ' + Number(p.seScore).toFixed(1)),
              h('span', { key: 'fl', 'data-sb-puzzle-card-filled': '' }, '已填 ' + String(filled) + '/81'),
              h('span', { key: 'cd', 'data-sb-puzzle-card-candidates': '' }, '候选 ' + String(cands)),
            ),
            h('span', { key: 'bar', 'data-sb-puzzle-card-progress': String(percent), role: 'progressbar', 'aria-valuenow': String(percent), 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': '已填进度 ' + String(percent) + '%', style: { display: 'block', height: '4px', borderRadius: '999px', background: 'rgba(100,116,139,.18)', overflow: 'hidden' } },
              h('span', { key: 'fill', style: { display: 'block', height: '100%', width: Math.max(2, Math.min(100, percent)) + '%', background: hasProgress ? '#14603c' : '#94a3b8', borderRadius: '999px' } }),
            ),
          )
        })),
      )) : null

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
        style: { position: 'relative', height: '100%', boxSizing: 'border-box', overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: '5px 4px 7px', background: SIDEBAR_BG },
      },
        h('div', { key: 'sb-head', 'data-sb-sidebar-head': '', style: { flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: '6px', padding: '1px 3px 5px', minWidth: 0 } },
          h('button', {
            type: 'button', 'data-sb-puzzle-trigger': '', 'aria-haspopup': 'dialog', 'aria-expanded': pickerOpen ? 'true' : 'false',
            onClick: openPicker, title: '选择题目：内置 Nx01–Nx65 目录（等级/SE 参考分/已填/候选/progress/做过/随机）',
            style: { flex: '0 0 auto', padding: '4px 10px', borderRadius: '999px', border: '1px solid ' + CARD_BORDER, background: CARD_BG, color: TEXT_PRIMARY, fontFamily: 'inherit', fontSize: '11.5px', fontWeight: 750, cursor: 'pointer', whiteSpace: 'nowrap' },
          }, '选择题目'),
          h('span', {
            key: 'cur', 'data-sb-puzzle-current': puzzleId, title: '当前题目：' + currentLabel,
            style: { minWidth: 0, flex: '1 1 auto', fontSize: '11px', fontWeight: 650, color: TEXT_SECONDARY, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
          }, currentLabel),
          catalog ? h('span', { key: 'cnt', 'data-sb-puzzle-done-count': '', style: { flex: '0 0 auto', fontSize: '10px', color: TEXT_SECONDARY, whiteSpace: 'nowrap' } }, '已做 ' + String(allPuzzles.filter((p) => p.progress && p.progress.hasProgress).length)) : null,
        ),
        h(BoardCard, {
          key: load.model.state.stateId + ':' + String(load.updatedAt || ''),
          model: load.model, code: load.text, sessionId: sessionId || 'sidebar',
          // 续三十六：每题目进度用题目稳定 scope（sidebar:<puzzleId>），配合 Host puzzle-progress 存档；
          // 切题后的 remount 跳过旧草稿过期守卫，返回该题时恢复 marks + timeline。
          draftScope: 'sidebar:' + (puzzleId || 'puzzle'),
          skipStaleDraftGuard: Boolean(load.puzzleSwitch),
          pinEnabled: false, liveSync: true, sidebarMode: true, largeControls,
          onEditorState,
          onTagSyncStart, onTagSyncCancel,
          insertBoardTag: props && props.insertBoardTag,
          insertSelectionQuote: props && props.insertSelectionQuote,
          inputActions: props && props.inputActions,
        }),
        pickerNode,
      )
    }

    /* ===== src/95-apply.js — vibe quote/tag insertion + plugin apply() registration ===== */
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

    /* ===== src/99-exports.js — module return: inject/apply/__test surface + loader close ===== */
    return {
      inject: ['slots', 'sidebarRightTabs'],
      apply,
      __test: {
        BoardFence, BoardCard, SidebarBoard, SIDEBAR_TAB_ID, SIDEBAR_TAB_KIND, insertBoardTagFor, insertSelectionQuoteFor, insertSelectionQuoteViaActions, planSelectionQuote, selectionQuoteFor, saveSnapshotPayload,
        shortHash, parseSpec, parseGrid, parseCell, parseClues, SpecError,
        createEditorState, applyEditorAction, editorToModel, makeSnapshot,
        normalizeSelectedCells, persistentSelectionState,
        normalizeEditorState, tagRefFor, selectionCellsForTag, tagRefWithCells, neighborFor, renderBoardSvg,
        draftKey, draftUiKey, buildDraftPayload, parseDraftPayload, encodeDraftHistory, decodeDraftHistory, pruneDraftStorage, loadDraft, saveDraft, saveDraftUi, clearDraft, clearDraftMain,
        renderMetaRow, renderEditorToolbar, renderPinnedBoard, renderPinnedMini, scrollViewportFor, isLatestBoardCard, PURPOSE_KEYS, computeState, DEFAULT_TOOL, STANDARD_COLORS,
        LIGHT_THEME, DARK_THEME, SOFT, SOFT_DARK, fillForTheme, strongForTheme, luminanceOf,
        normalizeEditorLinks, cloneLinks, normalizeCandColors, cloneCandColors, countCandColors, countCandColorName, addEditorLink, linkRelation, pruneEditorAnnotations, withCandColor, annotationsSignature, rangeCells, paintSelectionAdd, isPalmTouch, gesturePointerDecision, gestureTapSlop, gestureReleaseIsTap, gestureTouchDragIntent, TAP_SLOP_TOUCH, TAP_SLOP_PEN, TAP_SLOP_MOUSE, TAP_MAX_DRIFT_TOUCH, TAP_SCROLL_DOMINANCE, PALM_CONTACT_MIN_PX, CAND_COLOR_INKS, CAND_COLOR_CN, biLocalKeysForModel,
        normalizeLinkEndpoint, isGroupLinkEndpoint, linkEndpointCells, linkEndpointCandidates, linkEndpointLabel, linkEndpointId, linkEndpointAlive, linkSameEndpoint,
        normalizeEditorAls, cloneAls, compactCells, alsOccurrenceCells, alsEliminationPairs, alsRoleColor, ALS_GROUP_IDS, ALS_LAYER_KEYS, alsAllLayers, normalizeAlsLayers, alsAnyLayerVisible, alsMarksVisible, renderAlsLegend,
        normalizeAssumptions, normalizeAssumptionBase, activeAssumptionTrial, assumptionContradiction, assumptionReplay, applyAssumptionAction, assumptionViewFor, assumptionNote, assumptionUnits,
        TOOL_KEY_MAP, toolNumericCommand, autoSinglePlan, autoSingleMessage,
        alsBuildGroupInfo, buildAlsXyWing, inferAlsXyWing, alsBuildCommand, contradictionCellsForModel,
        autoCandidatesEditor,
        autoSingleSummary, autoSingleMergedLabel,
        themeStoreInfo, ensureGlobalStyles, subscribeDarkTheme, registerDraftFlush, flushAllDrafts,
        historyEffectiveStack, historyCanUndo, historyUndoTarget, historyBlocks, historyFutureCount, historySummary, HISTORY_RECENT_BLOCKS,
        strongRelationGraph, strongTwoColorPlan, resolveTwoColorLayers, migrateLegacyTwoNets, TWO_COLOR_PRESETS, TWO_COLOR_INFO, TWO_PRESET_ALIASES, twoColorInfo, normalizeTwoNets, cloneTwoNets, twoPresetById, normalizeTwoPair, normalizeTwoHidden, twoPairClickState, visibleTwoNetsFor, DEFAULT_TWO_COLORS, biLocalWhitePlan, syncBiLocalWhites,
      },
    }
  },
})
