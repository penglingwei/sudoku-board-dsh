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
