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
