/**
 * sudoku-live — Client half.
 *
 * Registers the right-sidebar tab "数独 · MaEw": a same-origin iframe of the
 * local offline sudoku.coach mirror served by the Host under /sudoku-live/play/.
 * The mirror's bridge script posts the user's live board state to the parent;
 * this module forwards each snapshot to /sudoku-live/state for the session,
 * where the Host's `sudoku_live` tool reads it.
 *
 * It also listens on /sudoku-live/panel (SSE) for `open-tab` events so the
 * agent's `sudoku_live({action:"open"})` (or a missing-state tool call) can
 * raise this session's sidebar tab.
 */
window.__ModuleLoader__.load({
  id: 'sudoku-live',
  factory(require) {
    'use strict'
    const React = require('react')
    const h = React.createElement

    const TAB_ID = 'sudoku-live'
    const TAB_KIND = 'sudoku-live'
    const IFRAME_SRC = '/sudoku-live/play/'
    const TAB_TITLE = '数独 · MaEw'

    const runtime = { ctx: null }

    function getClientId() {
      try {
        let id = sessionStorage.getItem('sudoku-live:client-id')
        if (!id) {
          id = 'c-' + Math.random().toString(36).slice(2, 10)
          sessionStorage.setItem('sudoku-live:client-id', id)
        }
        return id
      } catch {
        return 'c-unknown'
      }
    }

    const CARD_BG = 'var(--dsw-alias-card-fill, #1c2637)'
    const BORDER = 'var(--dsw-alias-border-l3, rgba(127,127,127,.28))'
    const TEXT = 'var(--dsw-alias-label-secondary, #5f6b7c)'

    function SudokuPaneBody(props) {
      const sessionId = (props && (props.sessionId || (props.standard && props.standard.sessionId))) || 'unknown'
      const frameRef = React.useRef(null)
      const lastRef = React.useRef({ sig: '', at: 0 })
      const [status, setStatus] = React.useState('waiting')
      const [syncedAt, setSyncedAt] = React.useState('')
      const [error, setError] = React.useState('')

      const postState = React.useCallback((state, at) => {
        if (!state || typeof state !== 'object' || typeof state.values !== 'string' || state.values.length !== 81) return
        const now = Date.now()
        const sig = JSON.stringify(state)
        // The bridge posts ~every 0.7s; avoid hammering the Host with identical snapshots.
        if (sig === lastRef.current.sig && now - lastRef.current.at < 2600) return
        lastRef.current = { sig, at: now }
        fetch('/sudoku-live/state', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId, clientId: getClientId(), at: Number.isFinite(at) ? at : now, state }),
        }).then((res) => {
          if (!res.ok) throw new Error('HTTP ' + res.status)
          setStatus('synced')
          setSyncedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }))
          setError('')
        }).catch((err) => {
          setStatus('error')
          setError(String(err && err.message ? err.message : err))
        })
      }, [sessionId])

      React.useEffect(() => {
        const onMessage = (event) => {
          if (event.origin !== window.location.origin) return
          const frame = frameRef.current
          if (!frame || event.source !== frame.contentWindow) return
          const data = event.data
          if (!data || data.source !== 'sudoku-live' || data.kind !== 'state') return
          postState(data.state, data.at)
        }
        window.addEventListener('message', onMessage)
        return () => window.removeEventListener('message', onMessage)
      }, [postState])

      const refresh = () => {
        // The offline mirror has no save/restore; reloading starts from an empty board.
        // Never wipe a half-finished puzzle on a single stray click.
        if (typeof window.confirm === 'function'
          && !window.confirm('重新载入会清空当前盘面（离线副本不保存进度），确定要重置吗？')) return
        const frame = frameRef.current
        if (frame) frame.src = frame.src
        setStatus('waiting')
        setError('')
      }

      const dot = status === 'synced' ? '#2fbf71' : status === 'error' ? '#d9534f' : 'rgba(127,127,127,.6)'
      const label = status === 'synced' ? ('已感知盘面 ' + syncedAt) : status === 'error' ? ('同步失败：' + error) : '等待盘面…'

      return h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, background: '#1f2c4d' } },
        h('div', {
          style: {
            display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 10px', minHeight: '28px',
            background: CARD_BG, color: TEXT, borderBottom: '1px solid ' + BORDER,
            fontFamily: 'inherit', fontSize: '12px', lineHeight: 1.4, boxSizing: 'border-box',
          },
        },
        h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 700 } }, TAB_TITLE + ' · 本地离线'),
        h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
          h('span', { style: { width: '7px', height: '7px', borderRadius: '50%', background: dot, flex: '0 0 7px' } }),
          label),
        h('button', {
          type: 'button', onClick: refresh, title: '重新载入本地盘面（会清空当前盘面；离线副本不保存进度）',
          style: {
            border: '1px solid ' + BORDER, borderRadius: '7px', background: 'transparent', color: TEXT,
            font: 'inherit', fontSize: '11.5px', padding: '1px 7px', cursor: 'pointer', flex: '0 0 auto',
          },
        }, '重置盘面')),
        h('iframe', {
          ref: frameRef,
          src: IFRAME_SRC,
          title: '数独 · MaEw（本地离线副本）',
          style: { flex: 1, width: '100%', border: 0, minHeight: 0, display: 'block', background: '#1f2c4d' },
        }))
    }

    function apply(ctx) {
      runtime.ctx = ctx

      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: TAB_ID,
        kind: TAB_KIND,
        multiple: false,
        keepMounted: true,
        priority: 'extension',
        title: () => TAB_TITLE,
        guide: [{
          id: 'sudoku-live',
          order: 26,
          title: () => TAB_TITLE,
          description: () => '本地 sudoku.coach 做题页；agent 可感知当前盘面',
        }],
      }), 'sudoku-live: tab type')

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: TAB_ID,
        inject: (sessionId) => ({ sessionId }),
      }, SudokuPaneBody)), 'sudoku-live: sidebar body')

      // Host -> Client channel for `open-tab` (kept outside React so folding
      // or switching tabs never drops the reconnection).
      ctx.effect(() => {
        let disposed = false
        let source = null
        const connect = () => {
          if (disposed || typeof EventSource === 'undefined') return
          const es = new EventSource('/sudoku-live/panel?client=' + encodeURIComponent(getClientId()))
          source = es
          es.onerror = () => {
            es.close()
            if (source === es) source = null
            if (!disposed) setTimeout(connect, 1600)
          }
          es.addEventListener('open-tab', (event) => {
            try {
              const parsed = JSON.parse(event.data || '{}')
              const wanted = parsed.session
              const current = runtime.ctx?.uiSession?.adapter?.current?.getSnapshot?.()?.key
              if (wanted !== undefined && wanted !== null && current !== wanted) return
              runtime.ctx?.sidebarRight?.openTab(TAB_KIND)
            } catch { /* ignore malformed event */ }
          })
        }
        connect()
        return () => { disposed = true; source?.close() }
      }, 'sudoku-live: open-tab channel')
    }

    return {
      inject: ['slots', 'sidebarRight', 'sidebarRightTabs', 'uiSession'],
      apply,
      __test: { TAB_ID, TAB_KIND, IFRAME_SRC, SudokuPaneBody },
    }
  },
})
