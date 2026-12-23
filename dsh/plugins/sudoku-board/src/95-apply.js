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
