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
     *  候选色/双色 (+ALS when marks / on classic). */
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
      accent: '#0b4fbd', newStroke: '#ffffff', selectionFill: 'rgba(11,79,189,.24)',
      selectionActiveFill: 'rgba(11,79,189,.24)',
      highlightFill: 'rgba(11,79,189,.14)', linkWeak: '#a85a0f',
    }
    const DARK_THEME = {
      dark: true, blank: '#121922', boardBg: '#0f151d', boardBorder: 'rgba(190,205,225,.20)',
      grid: '#334253', box: '#6f8299', outline: '#d9e1ea', digit: '#f1f5fa', candidate: '#c2ccda',
      clue: '#b3bfd0', clueHot: '#8cc2ff', secondClue: '#98a6b9',
      accent: '#86c1ff', newStroke: '#0f151d', selectionFill: 'rgba(134,193,255,.32)',
      selectionActiveFill: 'rgba(134,193,255,.32)',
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
