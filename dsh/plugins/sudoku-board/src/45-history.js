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
