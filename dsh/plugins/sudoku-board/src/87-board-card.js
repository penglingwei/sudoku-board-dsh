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
