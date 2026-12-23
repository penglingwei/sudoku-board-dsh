    /* ===== src/40-auto-single.js — 自动1 (autoSinglePlan): naked/hidden singles, cascade, messages ===== */
    const AUTO_SINGLE_INK_KEYS = null
    /** 自动1: fill every empty cell whose remaining candidates are exactly ONE digit
     * (naked single), and — on classic boards — every digit that has only ONE legal
     * candidate position left inside a unit (hidden single: same 3×3 box / row / column).
     * Naked singles are filled first (row-major), then hidden singles (row → column → box,
     * digit 1–9) — both from the CURRENT candidate marks, so hidden singles are computed
     * from the same candidate state as naked singles. Each fill auto-cleans that digit
     * from peers (same rule as 填数: row/column/3×3 box classic; row/column/same-colour
     * group chaos) and cascades until stable. A lone candidate that already conflicts with
     * a placed peer digit is stale and is SKIPPED (skipped[]) so auto-fill never creates a
     * duplicate; stale marked occurrences never count as a hidden-single position.
     * Hidden singles are classic-only (chaos regions are discovered from colour groups and
     * may be incomplete, so only naked singles are filled there).
     * Pure; returns a new editor only when something was filled. */
    // Static index tables for autoSinglePlan (built once per module load): cell keys in
    // row-major order (0..80 = r*9+c), the classic peer lists used by fill auto-clean and
    // the 27 classic hidden-single units in their deterministic scan order.
    const AUTO_CELL_KEYS = Array.from({ length: 81 }, (_, i) => cellKey(Math.floor(i / 9), i % 9))
    const AUTO_ROWCOL_PEERS = Array.from({ length: 81 }, (_, i) => {
      const r = Math.floor(i / 9)
      const c = i % 9
      const list = []
      for (let k = 0; k < 9; k += 1) {
        if (k !== c) list.push(r * 9 + k)
        if (k !== r) list.push(k * 9 + c)
      }
      return list
    })
    const AUTO_CLASSIC_PEERS = AUTO_ROWCOL_PEERS.map((base, i) => {
      const r = Math.floor(i / 9)
      const c = i % 9
      const br = Math.floor(r / 3) * 3
      const bc = Math.floor(c / 3) * 3
      const out = base.slice()
      for (let rr = 0; rr < 3; rr += 1) for (let cc = 0; cc < 3; cc += 1) {
        const j = (br + rr) * 9 + bc + cc
        if (j !== i) out.push(j)
      }
      return out
    })
    const AUTO_CLASSIC_UNITS = (() => {
      const units = []
      for (let r = 0; r < 9; r += 1) {
        const cells = new Array(9)
        for (let c = 0; c < 9; c += 1) cells[c] = r * 9 + c
        units.push({ id: 'row ' + String(r + 1), cells })
      }
      for (let c = 0; c < 9; c += 1) {
        const cells = new Array(9)
        for (let r = 0; r < 9; r += 1) cells[r] = r * 9 + c
        units.push({ id: 'col ' + String(c + 1), cells })
      }
      for (let b = 0; b < 9; b += 1) {
        const br = Math.floor(b / 3) * 3
        const bc = (b % 3) * 3
        const cells = []
        for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) cells.push((br + r) * 9 + bc + c)
        units.push({ id: 'box ' + String(b + 1), cells })
      }
      return units
    })()

    /**
     * 自动1 plan — perf-optimized (P1.1) but behavior-identical to the original scanner.
     *
     * Fill every empty cell whose remaining candidates are exactly ONE digit (naked
     * single), and — on classic boards — every digit that has only ONE legal candidate
     * position left inside a unit (hidden single: row → column → 3×3 box, digit 1–9).
     * Naked singles are filled first (row-major); a fill auto-cleans that digit from
     * peers (classic: row/column/3×3 box; chaos: row/column/same-colour group) and the
     * cascade repeats until stable. A lone candidate that already conflicts with a placed
     * peer digit is stale and SKIPPED (skipped[]); stale marked occurrences never count as
     * a hidden-single position. Hidden singles are classic-only (chaos regions are
     * discovered from colour groups and may be incomplete, so only naked singles are
     * filled there).
     *
     * Implementation: instead of the old per-check regex + `peerHas` row/col/box scans,
     * the plan keeps a working shadow of placed digits as per-row/col/box (or same-colour
     * group) bit masks plus per-cell candidate arrays/masks. Fills update the shadow
     * incrementally (peers only), and each iteration scans cells/units with bit tests.
     * The actual state transition still goes through `applyEditorAction` +
     * `pruneEditorAnnotations`, so the resulting editor, `filled`/`skipped` entries and
     * cascade order are identical to a user 填数. Pure; returns a new editor only when
     * something was filled (same editor reference otherwise).
     */
    function autoSinglePlan(editor) {
      if (!editor || typeof editor !== 'object') return { editor, filled: [], skipped: [] }
      const classic = editor.variant === 'classic'
      const values = editor.values || {}
      const candsIn = editor.candidates && typeof editor.candidates === 'object' ? editor.candidates : {}
      const fillsIn = Array.isArray(editor.fills) ? editor.fills : []
      // Working shadow: placed digits (presence + numeric value bit masks) and candidates.
      // `peerHas` in the original compared strictly with the numeric digit (=== digit), so
      // only numeric 1..9 placed values set a used bit; any other value only marks the
      // cell as filled (matching `values[cell] !== undefined`).
      const hasVal = new Uint8Array(81)
      const rowUsed = new Uint16Array(9)
      const colUsed = new Uint16Array(9)
      const boxUsed = new Uint16Array(9)
      const groupUsed = new Map()
      // Chaos: fill label -> cell indices (all cells of the same-colour group).
      const groupCells = new Map()
      if (!classic) {
        for (let i = 0; i < 81; i += 1) {
          const label = fillsIn[i] || ''
          if (label === '') continue
          let list = groupCells.get(label)
          if (!list) { list = []; groupCells.set(label, list) }
          list.push(i)
        }
      }
      let emptyCount = 0
      for (let i = 0; i < 81; i += 1) {
        const raw = values[AUTO_CELL_KEYS[i]]
        if (raw === undefined) { emptyCount += 1; continue }
        hasVal[i] = 1
        if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 9) {
          const bit = 1 << raw
          const r = Math.floor(i / 9)
          const c = i % 9
          rowUsed[r] |= bit
          colUsed[c] |= bit
          if (classic) boxUsed[Math.floor(r / 3) * 3 + Math.floor(c / 3)] |= bit
          else {
            const label = fillsIn[i] || ''
            if (label !== '') groupUsed.set(label, (groupUsed.get(label) || 0) | bit)
          }
        }
      }
      if (emptyCount === 0) return { editor, filled: [], skipped: [] }
      const candArr = new Array(81)
      const candMask = new Uint16Array(81)
      let anyCandidate = false
      for (let i = 0; i < 81; i += 1) {
        const ds = candsIn[AUTO_CELL_KEYS[i]]
        if (!Array.isArray(ds)) continue
        candArr[i] = ds
        let m = 0
        for (let k = 0; k < ds.length; k += 1) {
          const d = ds[k]
          if (typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 9) m |= 1 << d
        }
        candMask[i] = m
        if (m !== 0) anyCandidate = true
      }
      if (!anyCandidate) return { editor, filled: [], skipped: [] }
      // Peer index lists for fill auto-clean (classic: row/column/box; chaos: row/column +
      // same-colour group). Forgotten fills in the original used a Set; duplicates here
      // are harmless because the second visit sees the candidate bit already cleared.
      const peerLists = new Array(81)
      for (let i = 0; i < 81; i += 1) {
        if (classic) { peerLists[i] = AUTO_CLASSIC_PEERS[i]; continue }
        const base = AUTO_ROWCOL_PEERS[i]
        const label = fillsIn[i] || ''
        const members = label === '' ? null : groupCells.get(label)
        if (!members || members.length === 0) { peerLists[i] = base; continue }
        const out = base.slice()
        for (let k = 0; k < members.length; k += 1) if (members[k] !== i) out.push(members[k])
        peerLists[i] = out
      }
      // A candidate at cell i with digit bit is stale when a placed peer already holds it.
      const peerConflicts = (i, bit) => {
        const r = Math.floor(i / 9)
        const c = i % 9
        let used = rowUsed[r] | colUsed[c]
        if (classic) used |= boxUsed[Math.floor(r / 3) * 3 + Math.floor(c / 3)]
        else {
          const label = fillsIn[i] || ''
          if (label !== '') used |= groupUsed.get(label) || 0
        }
        return (used & bit) !== 0
      }
      const units = classic ? AUTO_CLASSIC_UNITS : null
      // Hidden single: a digit appears as a legal marked candidate in exactly ONE empty
      // cell of a unit (rows → columns → boxes, digit 1–9); stale occurrences are ignored.
      const hiddenSingleAt = () => {
        for (let ui = 0; ui < units.length; ui += 1) {
          const unit = units[ui]
          const cells = unit.cells
          for (let digit = 1; digit <= 9; digit += 1) {
            const bit = 1 << digit
            let only = -1
            let count = 0
            for (let k = 0; k < 9; k += 1) {
              const i = cells[k]
              if (hasVal[i] || (candMask[i] & bit) === 0 || peerConflicts(i, bit)) continue
              count += 1
              only = i
              if (count > 1) break
            }
            if (count === 1) return { index: only, digit, kind: 'hidden', unit: unit.id }
          }
        }
        return null
      }

      let cur = editor
      const filled = []
      const skipped = []
      const skippedSeen = new Set()
      for (let guard = 0; guard < 81; guard += 1) {
        let target = null
        // 1) Naked singles first (cell with exactly one remaining candidate), row-major.
        for (let i = 0; i < 81; i += 1) {
          if (hasVal[i]) continue
          const ds = candArr[i]
          if (!ds || ds.length !== 1) continue
          const digit = Number(ds[0])
          if (!Number.isInteger(digit) || digit < 1 || digit > 9) continue
          if (peerConflicts(i, 1 << digit)) {
            const k = AUTO_CELL_KEYS[i] + ':' + String(digit)
            if (!skippedSeen.has(k)) { skippedSeen.add(k); skipped.push({ cell: AUTO_CELL_KEYS[i], digit }) }
            continue
          }
          target = { index: i, cell: AUTO_CELL_KEYS[i], digit }
          break
        }
        // 2) Then hidden singles (one position left for a digit in a row/column/box).
        if (!target && units) {
          const hidden = hiddenSingleAt()
          if (hidden) target = { index: hidden.index, cell: AUTO_CELL_KEYS[hidden.index], digit: hidden.digit, kind: hidden.kind, unit: hidden.unit }
        }
        if (!target) break
        // Apply through the real editor transition so the result is byte-identical to a
        // user 填数 (given locking, auto-clean, candidate/annotation pruning).
        const next = pruneEditorAnnotations(applyEditorAction(cur, { type: 'fill', cell: target.cell, digit: target.digit }))
        if (!next || next === cur) break
        cur = next
        const ti = target.index
        const digit = target.digit
        const bit = 1 << digit
        const tr = Math.floor(ti / 9)
        const tc = ti % 9
        hasVal[ti] = 1
        rowUsed[tr] |= bit
        colUsed[tc] |= bit
        if (classic) boxUsed[Math.floor(tr / 3) * 3 + Math.floor(tc / 3)] |= bit
        else {
          const label = fillsIn[ti] || ''
          if (label !== '') groupUsed.set(label, (groupUsed.get(label) || 0) | bit)
        }
        candArr[ti] = null
        candMask[ti] = 0
        const peers = peerLists[ti]
        for (let k = 0; k < peers.length; k += 1) {
          const pi = peers[k]
          if ((candMask[pi] & bit) === 0) continue
          candMask[pi] &= ~bit
          const list = candArr[pi]
          if (!Array.isArray(list)) continue
          const rest = list.filter((d) => d !== digit)
          candArr[pi] = rest.length > 0 ? rest : null
        }
        if (target.kind === 'hidden') filled.push({ cell: target.cell, digit, kind: target.kind, unit: target.unit })
        else filled.push({ cell: target.cell, digit })
      }
      if (!filled.length) return { editor, filled, skipped }
      return { editor: cur, filled, skipped }
    }

    function autoSingleMessage(filled, skipped) {
      const list = Array.isArray(filled) ? filled : []
      const head = list.slice(0, 4).map((f) => f.cell + '=' + String(f.digit)).join('、')
      const more = list.length > 4 ? ' 等共 ' + String(list.length) + ' 格' : ''
      const hidden = list.filter((f) => f && f.kind === 'hidden').length
      const hiddenNote = hidden > 0 ? '（含 ' + String(hidden) + ' 个区块唯一位置：同一宫/行/列只剩 1 格可填）' : ''
      const skip = Array.isArray(skipped) && skipped.length ? '；跳过 ' + String(skipped.length) + ' 个与已填数字冲突的旧候选' : ''
      return head + more + hiddenNote + skip
    }

    /** Concise auto1 consequence for a merged timeline label: `自动1 44 格·含 4 个区块唯一位置`. */
    function autoSingleSummary(filled) {
      const list = Array.isArray(filled) ? filled : []
      if (!list.length) return ''
      const hidden = list.filter((f) => f && f.kind === 'hidden').length
      return '自动1 ' + String(list.length) + ' 格' + (hidden > 0 ? '·含 ' + String(hidden) + ' 个区块唯一位置' : '')
    }
    /** Merge an auto1 consequence into the preceding operation task's timeline label.
     * `填 r4c1=2` + 44 auto fills → `填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）`; merging
     * again replaces the existing suffix instead of stacking it. */
    function autoSingleMergedLabel(label, filled) {
      const base = String(label || '修改')
      const summary = autoSingleSummary(filled)
      if (!summary) return base
      const stripped = base.replace(/（自动1 \d+ 格(?:·含 \d+ 个区块唯一位置)?）$/, '')
      return stripped + '（' + summary + '）'
    }
