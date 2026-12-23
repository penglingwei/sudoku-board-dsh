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
