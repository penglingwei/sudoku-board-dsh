    /* ===== src/50-links.js — link relations (single/grouped strong/weak) + addEditorLink + endpoint helpers ===== */
    /**
     * Relation between two candidate endpoints:
     * - single↔single same cell, different digits: bivalue cell (exactly 2 candidates) → strong; any two candidates → weak.
     * - single↔single different cells, same digit: conjugate pair in a shared unit → strong; peers → weak.
     * - grouped (at least one side is a group of 2+ same-digit candidates): same digit required;
     *   weak = every candidate of one end sees every candidate of the other; strong = the two
     *   ends are disjoint and together cover ALL candidates of the digit in some shared unit
     *   (grouped strong link for Grouped X-Chain / 超X链). Strong implies weak.
     * Returns { strong, weak, kind, ... } or { error } when they cannot be linked at all.
     */
    function linkRelation(model, editor, from, to) {
      const f0 = normalizeLinkEndpoint(from)
      const t0 = normalizeLinkEndpoint(to)
      if (!f0 || !t0) return { error: '链端点无效' }
      const fGroup = isGroupLinkEndpoint(f0)
      const tGroup = isGroupLinkEndpoint(t0)
      if (!fGroup && !tGroup) {
        const f = { cell: f0.cell, digit: f0.digit }
        const t = { cell: t0.cell, digit: t0.digit }
        if (editor.values[f.cell] !== undefined) return { error: f.cell + ' 已填数字，不能作为链端点' }
        if ((editor.candidates[f.cell] || []).indexOf(f.digit) < 0) return { error: f.cell + ' 没有候选 ' + String(f.digit) }
        if (editor.values[t.cell] !== undefined) return { error: t.cell + ' 已填数字，不能作为链端点' }
        if ((editor.candidates[t.cell] || []).indexOf(t.digit) < 0) return { error: t.cell + ' 没有候选 ' + String(t.digit) }
        if (f.cell === t.cell) {
          if (f.digit === t.digit) return { error: '同一格需连接两个不同数字的候选' }
          const count = (editor.candidates[f.cell] || []).length
          return { strong: count === 2, weak: true, kind: count === 2 ? 'strong' : 'weak', sameCell: true, positions: count, candidateCount: count }
        }
        if (f.digit !== t.digit) return { error: '不同格的链只能连接相同数字的候选（同格恰 2 个候选时可连强链）' }
        const ia = cellIndexOf(f.cell)
        const ib = cellIndexOf(t.cell)
        const ra = Math.floor(ia / 9)
        const ca = ia % 9
        const rb = Math.floor(ib / 9)
        const cb = ib % 9
        const sameRow = ra === rb
        const sameCol = ca === cb
        const sameBox = Math.floor(ra / 3) === Math.floor(rb / 3) && Math.floor(ca / 3) === Math.floor(cb / 3)
        const fillA = editor.fills[ia] || ''
        const fillB = editor.fills[ib] || ''
        const sameFill = fillA !== '' && fillA === fillB
        const sharesChaosGroup = model.variant !== 'classic' && sameFill
        const peers = sameRow || sameCol || (model.variant === 'classic' ? sameBox : sharesChaosGroup)
        if (!peers) return { error: model.variant === 'classic' ? '这两格不在同行/列/宫，不能连链' : '这两格不在同行/列/同色区，不能连链' }
        const units = []
        if (sameRow) units.push(Array.from({ length: 9 }, (_, c) => cellKey(ra, c)))
        if (sameCol) units.push(Array.from({ length: 9 }, (_, r) => cellKey(r, ca)))
        if (model.variant === 'classic' && sameBox) units.push(boxCellsOf(f.cell))
        if (model.variant !== 'classic' && sharesChaosGroup) {
          const group = []
          for (let i = 0; i < 81; i += 1) if ((editor.fills[i] || '') === fillA) group.push(cellKey(Math.floor(i / 9), i % 9))
          units.push(group)
        }
        let strong = false
        let positions = 0
        for (const unit of units) {
          const list = unit.filter((cell) => editor.values[cell] === undefined && (editor.candidates[cell] || []).indexOf(f.digit) >= 0)
          if (list.indexOf(f.cell) >= 0 && list.indexOf(t.cell) >= 0) {
            positions = list.length
            if (list.length === 2) { strong = true; break }
          }
        }
        if (!positions) positions = 3
        return { strong, weak: true, kind: strong ? 'strong' : 'weak', sameCell: false, positions, digit: f.digit }
      }
      // ---- grouped endpoint path (Grouped X-Chain / 超X链) --------------------------------
      const fCells = linkEndpointCells(f0)
      const tCells = linkEndpointCells(t0)
      const digit = Number(f0.digit)
      if (digit !== Number(t0.digit)) return { error: '分组链两端必须连接相同数字的候选（组内候选同数字）' }
      for (const cell of [...fCells, ...tCells]) {
        if (editor.values[cell] !== undefined) return { error: cell + ' 已填数字，不能作为链端点' }
        if ((editor.candidates[cell] || []).indexOf(digit) < 0) return { error: cell + ' 没有候选 ' + String(digit) }
      }
      if (fCells.some((cell) => tCells.includes(cell))) return { error: '分组链两端不能共用候选/格（两端必须互不重叠）' }
      const ruleClassic = model.variant === 'classic'
      const peerPair = (a, b) => {
        if (a === b) return false
        const ia = cellIndexOf(a)
        const ib = cellIndexOf(b)
        const ra = Math.floor(ia / 9)
        const ca = ia % 9
        const rb = Math.floor(ib / 9)
        const cb = ib % 9
        if (ra === rb || ca === cb) return true
        if (ruleClassic) return Math.floor(ra / 3) === Math.floor(rb / 3) && Math.floor(ca / 3) === Math.floor(cb / 3)
        const fa = editor.fills[ia] || ''
        const fb = editor.fills[ib] || ''
        return fa !== '' && fa === fb
      }
      const weak = fCells.every((a) => tCells.every((b) => peerPair(a, b)))
      const union = [...fCells, ...tCells]
      const units = []
      for (let r = 0; r < 9; r += 1) units.push(Array.from({ length: 9 }, (_, c) => cellKey(r, c)))
      for (let c = 0; c < 9; c += 1) units.push(Array.from({ length: 9 }, (_, r) => cellKey(r, c)))
      if (ruleClassic) {
        for (let br = 0; br < 3; br += 1) for (let bc = 0; bc < 3; bc += 1) {
          const box = []
          for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) box.push(cellKey(br * 3 + r, bc * 3 + c))
          units.push(box)
        }
      } else {
        const groups = {}
        for (let i = 0; i < 81; i += 1) {
          const label = editor.fills[i] || ''
          if (!label) continue
          if (!groups[label]) groups[label] = []
          groups[label].push(cellKey(Math.floor(i / 9), i % 9))
        }
        Object.keys(groups).sort().forEach((label) => units.push(groups[label]))
      }
      let strong = false
      let unitPositions = 0
      for (const unit of units) {
        const list = unit.filter((cell) => editor.values[cell] === undefined && (editor.candidates[cell] || []).indexOf(digit) >= 0)
        if (list.length < 2) continue
        if (list.length === union.length && union.every((cell) => list.indexOf(cell) >= 0)) { strong = true; unitPositions = list.length; break }
      }
      if (!weak && !strong) {
        return {
          error: ruleClassic
            ? '这两端不能连链：分组弱链要求组内每个候选都与另一端每个候选同行/列/宫（互见）；分组强链要求两端候选合起来恰好覆盖某行/列/宫里数字 ' + String(digit) + ' 的全部候选'
            : '这两端不能连链：分组弱链要求组内每个候选都与另一端每个候选同行/列/同色区（互见）；分组强链要求两端候选合起来恰好覆盖某行/列/同色区里数字 ' + String(digit) + ' 的全部候选',
        }
      }
      return { strong, weak, kind: strong ? 'strong' : 'weak', group: true, digit, positions: strong ? unitPositions : 0, groupCount: (fGroup ? fCells.length : 0) + (tGroup ? tCells.length : 0) }
    }

    /** Add a link pure transition. requestedKind: 'auto' (default) | 'strong' | 'weak'. Returns {editor, link, kind} or {error}. */
    function addEditorLink(editor, model, from, to, requestedKind) {
      const fromEnd = normalizeLinkEndpoint(from)
      const toEnd = normalizeLinkEndpoint(to)
      if (!fromEnd || !toEnd) return { error: '链端点无效' }
      const relation = linkRelation(model, editor, fromEnd, toEnd)
      if (relation.error) return relation
      const want = requestedKind === 'strong' || requestedKind === 'weak' ? requestedKind : 'auto'
      if (want === 'strong' && !relation.strong) {
        if (relation.group) {
          return { error: '按当前候选不是强链：分组强链要求两端候选合起来恰好覆盖某个' + (model.variant === 'classic' ? '行/列/宫' : '行/列/同色区') + '里数字 ' + String(relation.digit) + ' 的全部候选；可改画弱链' }
        }
        return {
          error: relation.sameCell
            ? '按当前候选不是强链：同一格需恰好 2 个候选（同格 2 候选），这格有 ' + String(relation.candidateCount) + ' 个候选；可改画弱链'
            : '按当前候选不是强链：该数字在共享行/列/宫中有 ' + String(relation.positions) + ' 个候选位置（需恰好 2 个）；可改画弱链',
        }
      }
      const kind = want === 'auto' ? relation.kind : want
      const key = linkPairKey(fromEnd, toEnd)
      const links = cloneLinks(editor.links)
      if (links.some((link) => linkPairKey(link.from, link.to) === key)) {
        return { error: relation.group ? '这两个端点之间已经有链了（可先点清除）' : '这两个候选之间已经有链了（可先点清除）' }
      }
      links.push({ from: fromEnd, to: toEnd, kind })
      return { editor: Object.assign({}, editor, { links }), link: links[links.length - 1], kind }
    }

    /** A link endpoint is alive while every candidate it contains still exists on an empty cell (grouped endpoints: all members; any missing member drops the whole link). */
    function linkEndpointAlive(editor, end) {
      const cells = linkEndpointCells(end)
      const digit = Number(end && end.digit)
      if (!cells.length || !Number.isInteger(digit) || digit < 1 || digit > 9) return false
      if (isGroupLinkEndpoint(end) && cells.length < 2) return false
      return cells.every((cell) => editor.values[cell] === undefined && Array.isArray(editor.candidates[cell]) && editor.candidates[cell].indexOf(digit) >= 0)
    }

    /** Drop links / candidate colours whose candidate no longer exists (after fills, candidate edits, clears). */
    function pruneEditorAnnotations(editor) {
      let changed = false
      const links = (editor.links || []).filter((link) => {
        const keep = linkEndpointAlive(editor, link.from) && linkEndpointAlive(editor, link.to)
        if (!keep) changed = true
        return keep
      })
      const candColors = cloneCandColors(editor.candColors)
      Object.keys(candColors).forEach((cell) => {
        Object.keys(candColors[cell]).forEach((digitKey) => {
          const digit = Number(digitKey)
          if (editor.values[cell] !== undefined || (editor.candidates[cell] || []).indexOf(digit) < 0) {
            delete candColors[cell][digitKey]
            changed = true
          }
        })
        if (Object.keys(candColors[cell]).length === 0) delete candColors[cell]
      })
      if (!changed) return editor
      return Object.assign({}, editor, { links, candColors })
    }

    function annotationsSignature(editor) {
      const links = (editor.links || []).map((link) => {
        const ia = linkEndpointId(link.from)
        const ib = linkEndpointId(link.to)
        return (ia < ib ? ia + '|' + ib : ib + '|' + ia) + ':' + link.kind
      }).sort()
      const colors = Object.keys(editor.candColors || {}).sort().map((cell) => [cell, Object.keys(editor.candColors[cell]).sort().map((digit) => [digit, editor.candColors[cell][digit]])])
      const nets = Object.keys(normalizeTwoNets(editor.twoNets)).sort().map((id) => [id, normalizeTwoNets(editor.twoNets)[id]])
      const als = normalizeEditorAls(editor.als)
      // 假设 record: keep the event trail (not the active trial's pre-trial base snapshot,
      // which is undo books only) so fill + undo/rollback both count as an edit.
      const assumptions = normalizeAssumptions(editor.assumptions).map((trial) => ({
        id: trial.id, status: trial.status, start: trial.start,
        ...(trial.outcome ? { outcome: trial.outcome } : {}),
        steps: trial.steps,
      }))
      return JSON.stringify({ links, colors, nets, als, assumptions })
    }
