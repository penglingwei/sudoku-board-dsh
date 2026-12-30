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
