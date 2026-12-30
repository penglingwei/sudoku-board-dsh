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
