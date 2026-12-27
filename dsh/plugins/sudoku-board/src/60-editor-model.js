    /* ===== src/60-editor-model.js — state fingerprint · parseSpec · editor state/actions · editorToModel · snapshot ===== */
    /**
     * Canonical fingerprint + summary for one board state. `parseSpec` calls
     * this for the card as written; the interactive editor calls it again for
     * the edited marks so the displayed tag always matches what is on screen.
     */
    function computeState(parts) {
      const { id, status, values, candidates, fills, borders, borderColor, frames, clues } = parts
      const variant = parts.variant || ''
      const givenSource = parts.givens
      const givenEntries = givenSource instanceof Map
        ? [...givenSource.entries()]
        : (isPlainObject(givenSource) ? Object.keys(givenSource).map((cell) => [cell, givenSource[cell]]) : [])
      const sortedEntries = (map) => [...map.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      const stateInput = JSON.stringify({
        id,
        ...(variant ? { variant } : {}),
        ...(givenEntries.length ? { givens: givenEntries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) } : {}),
        values: sortedEntries(values).map(([key, entry]) => [key, entry.digit, entry.isNew]),
        candidates: sortedEntries(candidates),
        fills,
        borders: [...borders.keys()].sort(),
        borderColor,
        frames: frames
          .map((frame) => [frame.minR, frame.maxR, frame.minC, frame.maxC, frame.color, frame.inset])
          .sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)),
        clues: clues === null ? null : {
          sides: { top: clues.sides.top, right: clues.sides.right, bottom: clues.sides.bottom, left: clues.sides.left },
          second: Object.fromEntries(SIDES.map((side) => [
            side,
            Object.keys(clues.second[side]).map(Number).sort((a, b) => a - b).map((key) => [key, clues.second[side][key]]),
          ])),
          hot: [...clues.hot].sort(),
        },
      })
      const stateId = shortHash(stateInput)
      const filled = values.size
      const newCount = [...values.values()].filter((entry) => entry.isNew).length
      const candidateCells = candidates.size
      const borderCount = borders.size
      const frameCount = frames.length
      const resolvedStatus = status !== '' ? status : (filled === 0 ? '空盘' : filled === 81 ? '已完成' : '进行中')
      const tag = '@' + id + '#' + stateId
      const summary = resolvedStatus + ' · ' + String(filled) + '/81 格'
        + (newCount > 0 ? '（新填 ' + String(newCount) + '）' : '')
        + ' · 候选 ' + String(candidateCells) + ' 格'
        + ' · 边界 ' + String(borderCount) + ' 条'
        + (frameCount > 0 ? ' · 标注框 ' + String(frameCount) : '')
      return {
        state: { stateId, tag, filled, newCount, candidateCells, borderCount, frameCount, summary },
        resolvedStatus,
      }
    }

    function parseSpec(code) {
      if (typeof code !== 'string') fail('fence body must be text')
      const body = code.trim()
      if (body === '') fail('fence body is empty')
      let raw
      try {
        raw = JSON.parse(body)
      } catch (error) {
        fail('JSON parse error: ' + (error && error.message ? error.message : String(error)))
      }
      if (!isPlainObject(raw)) fail('root must be a JSON object')

      let id = DEFAULT_ID
      if (raw.id !== undefined && raw.id !== null) {
        if (typeof raw.id !== 'string' || !ID_RE.test(raw.id.trim())) {
          fail('id: expected 1-32 characters from A-Z a-z 0-9 _ - (e.g. "MaEw")')
        }
        id = raw.id.trim()
      }
      let status = ''
      if (raw.status !== undefined && raw.status !== null) {
        if (typeof raw.status !== 'string') fail('status: expected a string')
        status = raw.status.trim()
        if (status.length > 80) fail('status: keep it under 80 characters')
      }

      let variant = ''
      if (raw.variant !== undefined && raw.variant !== null) {
        if (typeof raw.variant !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(raw.variant.trim())) fail('variant: expected 1-32 chars from A-Z a-z 0-9 _ - (e.g. "classic")')
        variant = raw.variant.trim()
      }

      const optString = (key) => {
        const value = raw[key]
        if (value === undefined || value === null) return ''
        if (typeof value !== 'string') fail(key + ': expected a string')
        return value
      }
      const title = optString('title')
      const subtitle = optString('subtitle')
      const alt = optString('alt')
      let width = DEFAULT_WIDTH
      if (raw.width !== undefined && raw.width !== null) {
        if (typeof raw.width !== 'number' || !Number.isFinite(raw.width) || raw.width < 320 || raw.width > 760) fail('width: expected a number between 320 and 760')
        width = raw.width
      }

      let palette = {}
      let paletteRaw = null
      if (raw.palette !== undefined && raw.palette !== null) {
        if (!isPlainObject(raw.palette)) fail('palette: expected an object mapping a one-character label to a colour')
        paletteRaw = raw.palette
        Object.keys(raw.palette).forEach((label) => {
          if (label.length !== 1 || label === '.') fail('palette: label "' + label + '" must be one character and not "."')
          palette[label] = softColor(raw.palette[label], 'palette.' + label)
        })
      }

      // fills
      let fills = new Array(81).fill(null)
      const fillLabels = new Array(81).fill('')
      if (raw.fills !== undefined && raw.fills !== null) {
        const cells = parseGrid(raw.fills, 'fills', '.')
        cells.forEach((cell) => {
          if (cell.empty) return
          fills[cell.r * 9 + cell.c] = testFills(cell.ch, palette, 'fills')
          fillLabels[cell.r * 9 + cell.c] = cell.ch
        })
      }
      // Colours the editor can paint with: always the nine standard soft
      // colours, reusing palette/fill labels that already denote each colour
      // (e.g. `d` = green, `H` = yellow), followed by any custom palette
      // colours that are not one of the nine.
      const rawColorOptions = []
      const seenColor = new Set()
      if (paletteRaw) {
        Object.keys(paletteRaw).forEach((label) => {
          const value = paletteRaw[label]
          rawColorOptions.push({ key: label, name: typeof value === 'string' ? value.trim() : label, hex: palette[label] })
          seenColor.add(label)
        })
      }
      fillLabels.forEach((label) => {
        if (label === '' || seenColor.has(label)) return
        seenColor.add(label)
        const short = lookup(SHORT_SOFT, label)
        const regionHex = lookup(REGION_SOFT, label)
        const softHex = lookup(SOFT, label)
        if (short !== undefined) rawColorOptions.push({ key: label, name: short, hex: SOFT[short] })
        else if (regionHex !== undefined) rawColorOptions.push({ key: label, name: label, hex: regionHex })
        else if (softHex !== undefined) rawColorOptions.push({ key: label, name: label, hex: softHex })
      })
      const colorOptions = []
      const usedRaw = new Set()
      const usedKeys = new Set()
      STANDARD_COLORS.forEach((standard) => {
        const match = rawColorOptions.find((option) => !usedRaw.has(option)
          && (String(option.hex).toLowerCase() === standard.hex.toLowerCase()
            || (typeof option.name === 'string' && option.name.toLowerCase() === standard.name)))
        if (match) {
          usedRaw.add(match)
          colorOptions.push({ key: match.key, name: standard.name, hex: standard.hex })
          usedKeys.add(match.key)
        } else if (!usedKeys.has(standard.key)) {
          colorOptions.push({ key: standard.key, name: standard.name, hex: standard.hex })
          usedKeys.add(standard.key)
        }
      })
      rawColorOptions.forEach((option) => {
        if (usedRaw.has(option) || usedKeys.has(option.key)) return
        usedRaw.add(option)
        usedKeys.add(option.key)
        colorOptions.push(option)
      })

      // givens, values and new digits. A given cell is locked/read-only in the
      // editor; its digit also lives in `values`, so snapshot values stay complete.
      const givenMap = parseDigitMap(raw.givens, 'givens')
      const existing = parseDigitMap(raw.values, 'values')
      const fresh = parseDigitMap(raw.new, 'new')
      const values = new Map()
      const givens = {}
      ;[...givenMap.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).forEach(([key, digit]) => {
        givens[key] = digit
        values.set(key, { digit, isNew: false, isGiven: true })
      })
      existing.forEach((digit, key) => {
        if (givenMap.has(key)) {
          if (givenMap.get(key) !== digit) fail('values.' + key + ': conflicts with given digit ' + String(givenMap.get(key)))
          return
        }
        values.set(key, { digit, isNew: false })
      })
      fresh.forEach((digit, key) => {
        if (givenMap.has(key)) {
          if (givenMap.get(key) !== digit) fail('new.' + key + ': conflicts with given digit ' + String(givenMap.get(key)))
          return
        }
        values.set(key, { digit, isNew: true })
      })

      // candidates
      const candidates = parseCandidates(raw.candidates, 'candidates')

      // borders (explicit edges + optional regions grid)
      const borders = new Map()
      const addEdge = (a, b) => {
        const ia = a.r * 9 + a.c
        const ib = b.r * 9 + b.c
        const key = ia < ib ? ia + '|' + ib : ib + '|' + ia
        if (borders.has(key)) return
        borders.set(key, ia < ib ? { r1: a.r, c1: a.c, r2: b.r, c2: b.c } : { r1: b.r, c1: b.c, r2: a.r, c2: a.c })
      }
      parseBorderRaw(raw.borders, 'borders', addEdge)
      if (raw.regions !== undefined && raw.regions !== null) {
        const cells = parseGrid(raw.regions, 'regions', '.')
        const labels = new Array(81)
        cells.forEach((cell) => { labels[cell.r * 9 + cell.c] = cell.ch })
        for (let r = 0; r < 9; r += 1) {
          for (let c = 0; c < 9; c += 1) {
            const here = labels[r * 9 + c]
            if (here === '.') continue
            if (c < 8) {
              const right = labels[r * 9 + c + 1]
              if (right !== '.' && right !== here) addEdge({ r, c }, { r, c: c + 1 })
            }
            if (r < 8) {
              const below = labels[(r + 1) * 9 + c]
              if (below !== '.' && below !== here) addEdge({ r, c }, { r: r + 1, c })
            }
          }
        }
      }
      let borderColor = DEFAULT_BORDER
      if (raw.borderColor !== undefined && raw.borderColor !== null) {
        borderColor = strongColor(raw.borderColor, 'borderColor')
      }

      const frames = parseFrames(raw.frames, 'frames')
      const clues = parseClues(raw.clues, 'clues')
      const legend = parseLegend(raw.legend, 'legend')
      const notes = parseNotes(raw.notes, 'notes')
      const links = normalizeEditorLinks(raw.links)
      const candColors = normalizeCandColors(raw.candColors, new Set(colorOptions.map((option) => option.name)))
      // `twoNets` is optional: absent means "legacy card" (BoardCard may migrate an old
      // blue/orange strong network into the new 双色 tool); explicit {} means no networks.
      const twoNets = raw.twoNets !== undefined ? normalizeTwoNets(raw.twoNets) : undefined
      // ALS XY-Wing notation layer: annotation only (never changes stateId).
      const als = normalizeEditorAls(raw.als)
      // 假设/试数 trial record layer: annotation only (never changes stateId).
      const assumptions = normalizeAssumptions(raw.assumptions)
      // Persistent multi-selection state (card/snapshot): cells the user marked with 多选
      // (+ whether 多选 mode is on). Annotation-like UI state: never in stateId.
      let selection = []
      if (raw.selection !== undefined && raw.selection !== null) {
        if (!Array.isArray(raw.selection)) fail('selection: expected an array of cells (rNcM)')
        raw.selection.forEach((cell) => {
          if (typeof cell !== 'string' || !cellFromKey(cell.trim())) fail('selection: invalid cell ' + JSON.stringify(cell))
        })
        selection = normalizeSelectedCells(raw.selection.map((cell) => cell.trim()))
      }
      let multi = false
      let multiGiven = false
      if (raw.multi !== undefined && raw.multi !== null) {
        if (typeof raw.multi !== 'boolean') fail('multi: expected a boolean')
        multi = raw.multi === true
        multiGiven = true
      }
      if (!multiGiven && selection.length > 1) multi = true

      // The tag identifies one board snapshot: lock in everything that changes
      // what the card shows (puzzle id, marks, fills, edges, frames, clues).
      const computed = computeState({ id, status, values, candidates, fills, borders, borderColor, frames, clues, variant, givens })
      // Cell-pair edge keys (`r7c1|r7c2`, lower cell index first), used by the
      // editor and by snapshots; the renderer keeps the numeric-index map.
      const edgeKeys = [...borders.keys()].sort().map((key) => {
        const pair = key.split('|').map(Number)
        return cellKey(Math.floor(pair[0] / 9), pair[0] % 9) + '|' + cellKey(Math.floor(pair[1] / 9), pair[1] % 9)
      })
      return {
        id, variant, givens, status: computed.resolvedStatus, statusInput: status,
        state: computed.state,
        title, subtitle, alt, width, fills, values, candidates, borders, borderColor,
        fillLabels, colorOptions, edgeKeys, links, candColors, als, assumptions,
        ...(twoNets !== undefined ? { twoNets } : {}),
        selection, multi,
        frames, clues, legend, notes,
      }
    }



    /** One editable board state derived from a parsed card model. */
    function createEditorState(model) {
      const values = {}
      const fresh = {}
      const givens = {}
      model.values.forEach((entry, cell) => {
        if (entry.isGiven) { values[cell] = entry.digit; givens[cell] = entry.digit }
      })
      model.values.forEach((entry, cell) => {
        if (entry.isGiven) return
        values[cell] = entry.digit
        if (entry.isNew) fresh[cell] = true
      })
      const candidates = {}
      model.candidates.forEach((digits, cell) => { candidates[cell] = digits.slice() })
      const fills = new Array(81).fill('')
      model.fillLabels.forEach((label, index) => { if (label !== '') fills[index] = label })
      return { values, fresh, candidates, fills, borders: model.edgeKeys.slice(), givens, variant: model.variant || '', links: cloneLinks(model.links), candColors: cloneCandColors(model.candColors), twoNets: cloneTwoNets(model.twoNets), als: cloneAls(model.als), assumptions: normalizeAssumptions(model.assumptions) }
    }

    function cellIndexOf(cell) {
      const m = /^r([1-9])c([1-9])$/.exec(String(cell))
      if (m === null) return -1
      return (Number(m[1]) - 1) * 9 + (Number(m[2]) - 1)
    }

    /** All cells in the axis-aligned rectangle between two cells (row-major, inclusive). */
    function rangeCells(a, b) {
      const ia = cellIndexOf(a)
      const ib = cellIndexOf(b)
      if (ia < 0 || ib < 0) return []
      const ra = Math.floor(ia / 9), ca = ia % 9
      const rb = Math.floor(ib / 9), cb = ib % 9
      const out = []
      for (let r = Math.min(ra, rb); r <= Math.max(ra, rb); r += 1) {
        for (let c = Math.min(ca, cb); c <= Math.max(ca, cb); c += 1) out.push(cellKey(r, c))
      }
      return out
    }

    /** Cell under a viewport point (used by drag-rectangle multi-select). */
    function cellFromPoint(x, y) {
      if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') return null
      const el = document.elementFromPoint(Number(x) || 0, Number(y) || 0)
      if (!el || typeof el.getAttribute !== 'function') return null
      const direct = el.getAttribute('data-cell')
      if (direct && /^r[1-9]c[1-9]$/.test(direct)) return direct
      const hit = el.getAttribute('data-sb-candidate-hit')
      if (hit && /^r[1-9]c[1-9]:[1-9]$/.test(hit)) return hit.split(':')[0]
      return null
    }

    /**
     * Paint-select union (Phase 0 touch/stylus): keep the current selection order and
     * append cells the pointer passes over that are not selected yet. No rectangle, no
     * toggling off on revisit — matches sudoku.coach long-press / multi drag painting.
     */
    function paintSelectionAdd(current, targets) {
      const out = []
      const seen = new Set()
      const push = (cell) => {
        if (typeof cell !== 'string' || cellIndexOf(cell) < 0 || seen.has(cell)) return
        seen.add(cell)
        out.push(cell)
      }
      ;(Array.isArray(current) ? current : []).forEach(push)
      ;(Array.isArray(targets) ? targets : []).forEach(push)
      return out
    }

    /**
     * Palm-contact heuristic for touch pointers: a contact ellipse far larger than a
     * finger tip (CSS px) is treated as a palm/cheek and ignored. Browsers that do not
     * report geometry (width/height 0) never match.
     *
     * 2026-12-27 late (user: 「点已经填的/预设的数字还是高亮切换不了…有时候能切换，有时候
     * 不能切换。就我手机手指头粗啊」): the Phase 0 baseline of 56 CSS px (≈15 mm) was about
     * the size of a fat THUMB contact patch (15–25 mm → 56–95 px), so thick-finger taps were
     * silently dropped as "palm" (no selection, no 高亮 switch, no feedback) — which is
     * exactly the intermittent "sometimes it switches, sometimes it doesn't" report.
     * Real palm/cheek contacts are 40–80 mm (150–300 px); a generous 140 px (≈37 mm) keeps
     * palm rejection for tablets/resting hands without ever eating a finger tap. When a
     * pen is active/recent or another touch is down, fingers are still ignored by
     * gesturePointerDecision (pen wins / multi-touch cancels the pending gesture).
     */
    const PALM_CONTACT_MIN_PX = 140
    function isPalmTouch(pointerType, width, height) {
      if (pointerType !== 'touch') return false
      return Number(width) > PALM_CONTACT_MIN_PX || Number(height) > PALM_CONTACT_MIN_PX
    }

    /**
     * Pure gesture decision for a cell pointerdown (2026-12-27 late, simplified — user:
     * 「手啊、鼠标啊总会抖一下…稍微有一点偏移就认为是多选，但其实又没有多选，又没有
     * 切换高亮」「选格子去候选数也很难选中，要按好久」→ 不再有 long-press 计时器 /
     * one-shot 画画，点选优先，参考 sudoku.coach 的直觉):
     *  - 多选 ON (any pointer) → 'multi-paint': drag (past the tap slop) adds cells to the
     *    current selection; a tap without drag still goes through the native click toggle;
     *  - pen with 多选 OFF → 'pen-paint': select on press, drag paints a one-shot selection;
     *  - touch with 多选 OFF → 'tap': quick tap with ≤28px drift = select + filled-cell 高亮
     *    switch; drag past the slop = manual page scroll (board touch-action:none);
     *  - mouse with 多选 OFF → 'tap': the browser's native click handles select / 高亮 /
     *    Ctrl·Cmd·Shift; no pointer capture, no slop dead zone, no long-press paint.
     * Touch is ignored while a pen is active/recent, when another touch is already down
     * (multi-touch cancels the pending gesture) or for palm-sized contacts.
     */
    function gesturePointerDecision(input) {
      const info = input || {}
      const pointerType = info.pointerType === 'pen' || info.pointerType === 'touch' ? info.pointerType : 'mouse'
      if (info.palm) return 'ignore'
      if (pointerType === 'touch') {
        if (info.penActive || info.penRecent) return 'ignore'
        if (Number(info.activeTouchCount) > 0) return 'ignore'
      }
      if (info.multiMode) return 'multi-paint'
      if (pointerType === 'pen') return 'pen-paint'
      return 'tap'
    }

    /**
     * Tap slop (2026-12-27 late, generous on purpose — user: 「手啊、鼠标啊总会抖一下」
     * 「按的时候稍微有一点偏移就会认为是多选…又没有多选，又没有切换高亮」「选格子去候选数
     * 也很难选中」):
     *  - mouse: NOT used for clicks at all (native click handles select/高亮 — zero dead
     *    zone; a hand that jitters 8px still selects/switches). Kept only as the multi-mode
     *    drag-paint threshold.
     *  - touch 40px (2026-12-27 late, second pass — user: 「手指头粗」「有时候能切换，有时候
     *    不能切换」): a thick finger rolling 20–40 px while pressing/aiming at a filled cell
     *    is still a TAP on the pointerdown cell, even when the roll crosses into a
     *    neighbouring cell (the old 28px any-direction rule turned 30–40px rolls into a
     *    dead gesture: no tap AND (single move event) no scroll). Only a clear vertical
     *    drag becomes manual page scroll (gestureTouchDragIntent), and non-scroll drags
     *    beyond 72px are abandoned instead of selecting.
     *  - pen 18px: stylus tap drift; beyond that = one-shot paint drag.
     * 多选 is never started by a long-press/hold: only the 多选 button, pen drag, or
     * Ctrl/Cmd·Shift rectangle. Holding still and releasing = a tap.
     */
    const TAP_SLOP_TOUCH = 40
    const TAP_SLOP_PEN = 18
    const TAP_SLOP_MOUSE = 24
    const TAP_MAX_DRIFT_TOUCH = 72
    const TAP_SCROLL_DOMINANCE = 1.2
    function gestureTapSlop(pointerType) {
      if (pointerType === 'touch') return TAP_SLOP_TOUCH
      if (pointerType === 'pen') return TAP_SLOP_PEN
      return TAP_SLOP_MOUSE
    }

    /**
     * Touch drag intent for a finger that went down on a cell (多选 OFF). Pure helper so
     * the tap/scroll boundary is unit-testable:
     *  - 'scroll'  : clear vertical drag — |dy| > 40 px and |dy| ≥ 1.2·|dx| → manual page
     *                scroll (the page tracks the finger 1:1 from pointerdown, catch-up in
     *                the handler);
     *  - 'abandon' : long sideways/diagonal drag (> 72 px) — never a tap, no scroll;
     *  - 'pending' : anything else — still a candidate tap (a thick finger may roll 20–40 px
     *                across a cell border; release still taps the pointerdown cell so the
     *                高亮 switch/toggle lands on the filled cell the user aimed at).
     */
    function gestureTouchDragIntent(dx, dy) {
      const ax = Math.abs(Number(dx) || 0)
      const ay = Math.abs(Number(dy) || 0)
      if (ay > TAP_SLOP_TOUCH && ay >= ax * TAP_SCROLL_DOMINANCE) return 'scroll'
      if (Math.hypot(ax, ay) > TAP_MAX_DRIFT_TOUCH) return 'abandon'
      return 'pending'
    }

    /**
     * A release is a TAP when the gesture never scrolled (touch drag past the slop), never
     * painted another cell (pen drag / multi drag), and never moved past the slop.
     * A hold without drag is just a slow tap → select + filled-cell 高亮 switch.
     */
    function gestureReleaseIsTap(input) {
      const info = input || {}
      return !info.scrollMode && !info.moved && !info.dragged
    }

    function edgeKeyForCells(aIndex, bIndex) {
      const lo = Math.min(aIndex, bIndex)
      const hi = Math.max(aIndex, bIndex)
      return cellKey(Math.floor(lo / 9), lo % 9) + '|' + cellKey(Math.floor(hi / 9), hi % 9)
    }

    function borderMapFromKeys(keys) {
      const map = new Map()
      ;(keys || []).forEach((key) => {
        const parts = String(key).split('|')
        if (parts.length !== 2) return
        const a = parseCell(parts[0], 'editor.borders')
        const b = parseCell(parts[1], 'editor.borders')
        const ia = a.r * 9 + a.c
        const ib = b.r * 9 + b.c
        if (ia === ib) return
        const lo = Math.min(ia, ib)
        const hi = Math.max(ia, ib)
        const mapKey = lo + '|' + hi
        if (map.has(mapKey)) return
        const first = ia <= ib ? a : b
        const second = ia <= ib ? b : a
        map.set(mapKey, { r1: first.r, c1: first.c, r2: second.r, c2: second.c })
      })
      return map
    }

    function neighborFor(cell, side) {
      const index = cellIndexOf(cell)
      if (index < 0) return null
      const r = Math.floor(index / 9)
      const c = index % 9
      if (side === 'up') return r > 0 ? cellKey(r - 1, c) : null
      if (side === 'down') return r < 8 ? cellKey(r + 1, c) : null
      if (side === 'left') return c > 0 ? cellKey(r, c - 1) : null
      if (side === 'right') return c < 8 ? cellKey(r, c + 1) : null
      return null
    }

    /** 全标候选 (fill-all-candidates): compute every empty cell's full legal candidate set
     * from the placed values — classic excludes row/column/3×3-box values; chaos excludes
     * row/column and same-colour region-group values — and REPLACE all candidate marks
     * with it (filled/given cells get none). Existing candidate marks are overwritten
     * ("全填"); stale candidate colours/links are pruned; 双色 nets are derived and 双值
     * auto-follow re-syncs whites on the resulting candidates. Pure; returns changed=false
     * (same editor reference) when every empty cell already has exactly its full legal
     * candidate set. */
    function autoCandidatesEditor(editor) {
      if (!editor || typeof editor !== 'object') return { editor, changed: false, emptyCells: 0, candidateCells: 0, candidateDigits: 0, deadCells: 0 }
      const classic = editor.variant === 'classic'
      const values = editor.values || {}
      const fills = Array.isArray(editor.fills) ? editor.fills : []
      const nextCandidates = {}
      let emptyCells = 0
      let candidateCells = 0
      let candidateDigits = 0
      let deadCells = 0
      for (let i = 0; i < 81; i += 1) {
        const cell = cellKey(Math.floor(i / 9), i % 9)
        if (values[cell] !== undefined) continue
        emptyCells += 1
        const used = new Set()
        const r = Math.floor(i / 9)
        const c = i % 9
        for (let j = 0; j < 9; j += 1) {
          const rv = values[cellKey(r, j)]
          if (rv !== undefined) used.add(rv)
          const cv = values[cellKey(j, c)]
          if (cv !== undefined) used.add(cv)
        }
        if (classic) {
          const br = Math.floor(r / 3) * 3
          const bc = Math.floor(c / 3) * 3
          for (let rr = br; rr < br + 3; rr += 1) for (let cc = bc; cc < bc + 3; cc += 1) {
            const bv = values[cellKey(rr, cc)]
            if (bv !== undefined) used.add(bv)
          }
        } else {
          const label = fills[i] || ''
          if (label !== '') {
            for (let j = 0; j < 81; j += 1) {
              if (j === i || fills[j] !== label) continue
              const pv = values[cellKey(Math.floor(j / 9), j % 9)]
              if (pv !== undefined) used.add(pv)
            }
          }
        }
        const list = []
        for (let d = 1; d <= 9; d += 1) if (!used.has(d)) list.push(d)
        if (list.length) { nextCandidates[cell] = list; candidateCells += 1; candidateDigits += list.length }
        else deadCells += 1
      }
      const oldCandidates = editor.candidates && typeof editor.candidates === 'object' ? editor.candidates : {}
      const keys = new Set([...Object.keys(oldCandidates), ...Object.keys(nextCandidates)])
      let same = true
      for (const key of keys) {
        const a = (Array.isArray(oldCandidates[key]) ? oldCandidates[key] : []).slice().sort((x, y) => x - y)
        const b = nextCandidates[key] || []
        if (a.length !== b.length || a.some((value, index) => value !== b[index])) { same = false; break }
      }
      if (same) return { editor, changed: false, emptyCells, candidateCells, candidateDigits, deadCells }
      const next = Object.assign({}, editor, { candidates: nextCandidates })
      return { editor: pruneEditorAnnotations(next), changed: true, emptyCells, candidateCells, candidateDigits, deadCells }
    }

    /** Pure edit transition (fill/clearValue/candidate/clearCandidates/color/border); returns a fresh state or the same object when nothing changes. */
    function applyEditorAction(editor, action) {
      if (!editor || !action || typeof action !== 'object') return editor
      const cell = typeof action.cell === 'string' ? action.cell : ''
      const index = cellIndexOf(cell)
      if (index < 0) return editor
      const type = action.type
      // Given cells are read-only: digits/candidates can never be changed or cleared.
      if (editor.givens && Object.prototype.hasOwnProperty.call(editor.givens, cell) && type !== 'color' && type !== 'border') return editor
      const next = { values: Object.assign({}, editor.values), fresh: Object.assign({}, editor.fresh), candidates: Object.assign({}, editor.candidates), fills: editor.fills.slice(), borders: editor.borders.slice() }
      if (editor.givens) next.givens = editor.givens
      if (editor.links) next.links = editor.links
      if (editor.candColors) next.candColors = editor.candColors
      if (editor.twoNets) next.twoNets = editor.twoNets
      if (editor.als) next.als = editor.als
      if (editor.variant) next.variant = editor.variant
      const digit = Number(action.digit)
      const validDigit = Number.isInteger(digit) && digit >= 1 && digit <= 9
      if (type === 'fill') {
        if (!validDigit || next.values[cell] === digit) return editor
        next.values[cell] = digit
        delete next.fresh[cell]
        delete next.candidates[cell]
        // Filling a digit always removes that digit from every peer candidate in
        // one pass: row/column/3×3 box for classic; row/column + same-colour
        // region group for chaos (3×3 boxes are not regions in chaos construction).
        const classic = editor.variant === 'classic'
        const fr = Math.floor(index / 9)
        const fc = index % 9
        const peers = new Set()
        for (let i = 0; i < 9; i += 1) { peers.add(cellKey(fr, i)); peers.add(cellKey(i, fc)) }
        if (classic) {
          const br = Math.floor(fr / 3) * 3
          const bc = Math.floor(fc / 3) * 3
          for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) peers.add(cellKey(br + i, bc + j))
        } else {
          const label = editor.fills[index] || ''
          if (label !== '') {
            for (let i = 0; i < 81; i += 1) if (editor.fills[i] === label) peers.add(cellKey(Math.floor(i / 9), i % 9))
          }
        }
        peers.delete(cell)
        peers.forEach((peer) => {
          const list = next.candidates[peer]
          if (!Array.isArray(list) || list.indexOf(digit) < 0) return
          const rest = list.filter((d) => d !== digit)
          if (rest.length > 0) next.candidates[peer] = rest
          else delete next.candidates[peer]
        })
        return next
      }
      if (type === 'clearValue') {
        if (!(cell in next.values) && !(cell in next.fresh)) return editor
        delete next.values[cell]
        delete next.fresh[cell]
        return next
      }
      if (type === 'candidate') {
        if (!validDigit) return editor
        if (action.removeOnly) {
          // 只删候选: only remove an existing candidate on a non-filled cell; never add,
          // never convert/clear a fill. Absent candidate (or filled cell) = no-op (same ref).
          if (cell in next.values) return editor
          const current = (next.candidates[cell] || []).slice()
          const at = current.indexOf(digit)
          if (at < 0) return editor
          current.splice(at, 1)
          if (current.length === 0) delete next.candidates[cell]
          else next.candidates[cell] = current
          return next
        }
        // A filled cell can switch to candidates directly: clear the fill, then toggle the candidate.
        if (cell in next.values) { delete next.values[cell]; delete next.fresh[cell] }
        const current = (next.candidates[cell] || []).slice()
        const at = current.indexOf(digit)
        if (at >= 0) current.splice(at, 1)
        else { current.push(digit); current.sort((a, b) => a - b) }
        if (current.length === 0) delete next.candidates[cell]
        else next.candidates[cell] = current
        return next
      }
      if (type === 'clearCandidates') {
        // Candidate-mode 清空 normally also removes a 填数 digit in that cell. In
        // 只删候选 mode (candidatesOnly) it clears candidate marks only and keeps values.
        let changed = false
        if (cell in next.candidates) { delete next.candidates[cell]; changed = true }
        if (!action.candidatesOnly) {
          if (cell in next.values) { delete next.values[cell]; changed = true }
          if (cell in next.fresh) { delete next.fresh[cell]; changed = true }
        }
        return changed ? next : editor
      }
      if (type === 'color') {
        const label = typeof action.label === 'string' ? action.label : ''
        if ((label !== '' && label.length !== 1) || next.fills[index] === label) return editor
        next.fills[index] = label
        return next
      }
      if (type === 'border') {
        const other = neighborFor(cell, action.side)
        if (other === null) return editor
        const key = edgeKeyForCells(index, cellIndexOf(other))
        const at = next.borders.indexOf(key)
        if (at >= 0) next.borders.splice(at, 1)
        else { next.borders.push(key); next.borders.sort() }
        return next
      }
      return editor
    }

    /** Cells whose last state-changing trial step was an explicit clear (so an empty
     * candidate set is expected, not a no-candidates contradiction). */
    function assumptionClearedCells(trial) {
      const out = new Set()
      if (!trial) return out
      try {
        const replay = assumptionReplay(trial)
        const last = new Map()
        for (const step of replay.steps) last.set(step.cell, step.op)
        last.forEach((op, cell) => { if (op === 'clear') out.add(cell) })
      } catch { /* best effort */ }
      return out
    }

    /** Recompute the display model (and tag) for an edited state. */
    function editorToModel(baseModel, editor) {
      const givens = editor.givens || {}
      const values = new Map()
      Object.keys(editor.values).forEach((cell) => {
        if (Object.prototype.hasOwnProperty.call(givens, cell)) values.set(cell, { digit: editor.values[cell], isNew: false, isGiven: true })
        else values.set(cell, { digit: editor.values[cell], isNew: Boolean(editor.fresh[cell]) })
      })
      const candidates = new Map()
      Object.keys(editor.candidates).forEach((cell) => {
        const digits = editor.candidates[cell]
        if (!(cell in editor.values) && Array.isArray(digits) && digits.length > 0) candidates.set(cell, digits.slice().sort((a, b) => a - b))
      })
      const hexByLabel = new Map(baseModel.colorOptions.map((option) => [option.key, option.hex]))
      const fills = editor.fills.map((label) => (label !== '' && hexByLabel.has(label) ? hexByLabel.get(label) : null))
      const borders = borderMapFromKeys(editor.borders)
      const computed = computeState({
        id: baseModel.id,
        status: baseModel.statusInput,
        values,
        candidates,
        fills,
        borders,
        borderColor: baseModel.borderColor,
        frames: baseModel.frames,
        clues: baseModel.clues,
        variant: baseModel.variant || '',
        givens: baseModel.givens,
      })
      return Object.assign({}, baseModel, {
        status: computed.resolvedStatus,
        state: computed.state,
        values,
        candidates,
        fills,
        borders,
        edgeKeys: editor.borders.slice(),
        fillLabels: editor.fills.slice(),
        candColors: cloneCandColors(editor.candColors),
        twoNets: cloneTwoNets(editor.twoNets),
        als: cloneAls(editor.als),
        assumptions: normalizeAssumptions(editor.assumptions),
      })
    }

    function cellFromKey(key) {
      return /^r[1-9]c[1-9]$/.test(key)
    }

    /** Validate/normalize a saved draft against its card; null when unusable. */
    function normalizeEditorState(baseModel, candidate) {
      if (!isPlainObject(candidate)) return null
      const initial = createEditorState(baseModel)
      const out = {
        values: {},
        fresh: {},
        candidates: {},
        fills: initial.fills.slice(),
        borders: initial.borders.slice(),
        givens: Object.assign({}, initial.givens || {}),
        links: initial.links.slice(),
        candColors: cloneCandColors(initial.candColors),
        twoNets: cloneTwoNets(initial.twoNets),
        als: cloneAls(initial.als),
        assumptions: normalizeAssumptions(initial.assumptions),
        variant: baseModel.variant || '',
      }
      if (isPlainObject(candidate.values)) {
        Object.keys(candidate.values).forEach((cell) => {
          const digit = Number(candidate.values[cell])
          if (cellFromKey(cell) && Number.isInteger(digit) && digit >= 1 && digit <= 9) out.values[cell] = digit
        })
      }
      if (isPlainObject(candidate.fresh)) {
        Object.keys(candidate.fresh).forEach((cell) => {
          if (cell in out.values && candidate.fresh[cell]) out.fresh[cell] = true
        })
      }
      if (isPlainObject(candidate.candidates)) {
        Object.keys(candidate.candidates).forEach((cell) => {
          if (!cellFromKey(cell) || cell in out.values) return
          const digits = Array.isArray(candidate.candidates[cell]) ? candidate.candidates[cell] : []
          const clean = digits.map(Number).filter((d, i, arr) => Number.isInteger(d) && d >= 1 && d <= 9 && arr.indexOf(d) === i).sort((a, b) => a - b)
          if (clean.length > 0) out.candidates[cell] = clean
        })
      }
      const validColors = new Set(baseModel.colorOptions.map((option) => option.key))
      if (Array.isArray(candidate.fills) && candidate.fills.length === 81) {
        candidate.fills.forEach((label, index) => { if (typeof label === 'string' && (label === '' || validColors.has(label))) out.fills[index] = label })
      }
      if (Array.isArray(candidate.borders)) {
        const seen = new Set()
        const edges = []
        candidate.borders.forEach((key) => {
          if (typeof key !== 'string') return
          const parts = key.split('|')
          if (parts.length !== 2 || !cellFromKey(parts[0]) || !cellFromKey(parts[1])) return
          const a = parseCell(parts[0], 'draft.border')
          const b = parseCell(parts[1], 'draft.border')
          const ia = a.r * 9 + a.c
          const ib = b.r * 9 + b.c
          if (Math.abs(ia - ib) !== 1 && Math.abs(ia - ib) !== 9) return
          if (a.r === b.r && a.c === b.c) return
          const canonical = edgeKeyForCells(ia, ib)
          if (!seen.has(canonical)) { seen.add(canonical); edges.push(canonical) }
        })
        out.borders = edges.sort()
      }
      out.links = candidate.links !== undefined ? normalizeEditorLinks(candidate.links) : initial.links.slice()
      out.candColors = candidate.candColors !== undefined ? normalizeCandColors(candidate.candColors, new Set(baseModel.colorOptions.map((option) => option.name))) : cloneCandColors(initial.candColors)
      out.twoNets = candidate.twoNets !== undefined ? normalizeTwoNets(candidate.twoNets) : cloneTwoNets(initial.twoNets)
      out.als = candidate.als !== undefined ? normalizeEditorAls(candidate.als) : cloneAls(initial.als)
      out.assumptions = candidate.assumptions !== undefined ? normalizeAssumptions(candidate.assumptions) : normalizeAssumptions(initial.assumptions)
      // Locked givens always win over stale/tampered drafts.
      Object.keys(out.givens).forEach((cell) => {
        out.values[cell] = out.givens[cell]
        delete out.fresh[cell]
        delete out.candidates[cell]
      })
      try {
        editorToModel(baseModel, out)
      } catch {
        return null
      }
      return out
    }

    function tagRefFor(id, stateId, purpose) {
      return '@' + id + '#' + stateId + ':' + purpose
    }

    /** Normalize selected cells: valid rNcM only, deduped, sorted row-major. */
    function normalizeSelectedCells(cells) {
      return Array.from(new Set((Array.isArray(cells) ? cells : []).filter((c) => typeof c === 'string' && cellIndexOf(c) >= 0)))
        .sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
    }

    /**
     * Multi-selected cells carried by a tag: only a real multi-selection (2+ cells)
     * is appended to 记录/分析/提示 tags as `[r2c1,r2c8]`; single/no selection keeps the
     * plain `@id#stateId:purpose` tag. Cells are deduped and sorted row-major.
     */
    function selectionCellsForTag(cells) {
      const list = normalizeSelectedCells(cells)
      return list.length > 1 ? list : []
    }

    /** Persistent multi-select state: 2+ selected cells, or any selection while 多选 is on
     * (multi mode on with 1/0 cells persists the mode; a plain single-cell click without
     * 多选 is transient and not written to snapshots/live). */
    function persistentSelectionState(cells, multiMode) {
      const list = normalizeSelectedCells(cells)
      const multi = Boolean(multiMode)
      return { selection: (multi || list.length > 1) ? list : [], multi }
    }

    function tagRefWithCells(ref, cells) {
      const list = selectionCellsForTag(cells)
      return list.length ? String(ref) + '[' + list.join(',') + ']' : String(ref)
    }

    function snapshotClues(clues) {
      if (clues === null) return null
      return {
        top: clues.sides.top.slice(),
        right: clues.sides.right.slice(),
        bottom: clues.sides.bottom.slice(),
        left: clues.sides.left.slice(),
        second: Object.fromEntries(SIDES.map((side) => [
          side,
          Object.fromEntries(Object.keys(clues.second[side]).map(Number).sort((a, b) => a - b).map((index) => [String(index), clues.second[side][index]])),
        ])),
        hot: [...clues.hot].sort().map((name) => name.replace(':', '')),
      }
    }

    /** Snapshot stored by the Host: explicit marks + rule data of the edited state (never the original fence). */
    function makeSnapshot(baseModel, editor, displayModel, purpose, history, ui) {
      const colorNameByKey = new Map(baseModel.colorOptions.map((option) => [option.key, option.name]))
      const values = {}
      Object.keys(editor.values).sort().forEach((cell) => { values[cell] = editor.values[cell] })
      const givenSource = baseModel.givens instanceof Map ? baseModel.givens : new Map(Object.entries(baseModel.givens || {}))
      const givens = {}
      ;[...givenSource.keys()].sort().forEach((cell) => { if (cell in editor.values) givens[cell] = editor.values[cell] })
      let valuesText = ''
      for (let i = 0; i < 81; i += 1) valuesText += editor.values[cellKey(Math.floor(i / 9), i % 9)] !== undefined ? String(editor.values[cellKey(Math.floor(i / 9), i % 9)]) : '0'
      const candidates = {}
      Object.keys(editor.candidates).sort().forEach((cell) => {
        if (!(cell in editor.values) && editor.candidates[cell].length > 0) candidates[cell] = editor.candidates[cell].slice()
      })
      const colors = {}
      const colorGroups = {}
      editor.fills.forEach((label, index) => {
        if (label === '') return
        const cell = cellKey(Math.floor(index / 9), index % 9)
        const name = colorNameByKey.has(label) ? colorNameByKey.get(label) : label
        colors[cell] = name
        ;(colorGroups[name] || (colorGroups[name] = [])).push(cell)
      })
      const fillsText = []
      for (let r = 0; r < 9; r += 1) fillsText.push(editor.fills.slice(r * 9, r * 9 + 9).map((label) => label || '.').join(''))
      const snapshot = {
        schema: 'sudoku-board/snapshot@1',
        puzzle: baseModel.id,
        stateId: displayModel.state.stateId,
        tag: displayModel.state.tag,
        ref: tagRefFor(baseModel.id, displayModel.state.stateId, purpose),
        purpose,
        summary: displayModel.state.summary,
        originalTag: baseModel.state.tag,
        edited: displayModel.state.stateId !== baseModel.state.stateId,
        newCells: Object.keys(editor.fresh).filter((cell) => cell in editor.values && !Object.prototype.hasOwnProperty.call(givens, cell)).sort(),
        values,
        valuesText,
        candidates,
        colors,
        colorGroups,
        fills: fillsText.join('/'),
        borders: editor.borders.slice(),
        frames: baseModel.frames.map((frame) => ({
          rows: [frame.minR + 1, frame.maxR + 1],
          cols: [frame.minC + 1, frame.maxC + 1],
          color: frame.color,
          inset: frame.inset,
        })),
        clues: snapshotClues(baseModel.clues),
        borderColor: baseModel.borderColor,
        title: baseModel.title,
        subtitle: baseModel.subtitle,
        savedAt: new Date().toISOString(),
      }
      if (baseModel.variant) snapshot.variant = baseModel.variant
      if (Object.keys(givens).length > 0) snapshot.givens = givens
      const links = cloneLinks(editor.links)
      if (links.length > 0) snapshot.links = links
      const candColors = cloneCandColors(editor.candColors)
      if (countCandColors(candColors) > 0) snapshot.candColors = candColors
      const twoNets = cloneTwoNets(editor.twoNets)
      if (Object.keys(twoNets).length > 0) snapshot.twoNets = twoNets
      const als = cloneAls(editor.als)
      if (als.length > 0) snapshot.als = als
      const assumptions = normalizeAssumptions(editor.assumptions)
      if (assumptions.length > 0) snapshot.assumptions = assumptions
      const baseAnnot = annotationsSignature({ links: baseModel.links, candColors: baseModel.candColors, twoNets: baseModel.twoNets, als: baseModel.als, assumptions: baseModel.assumptions })
      if (snapshot.edited === false && annotationsSignature(editor) !== baseAnnot) snapshot.edited = true
      // Unified history record (labels + current pointer only; snapshots stay in memory):
      // lets :analyze/:hint see what was tried and undone (fills/undos do not cancel out).
      const historyMeta = historySummary(history)
      if (historyMeta && historyMeta.nodes.length > 1) snapshot.history = historyMeta
      // Persistent multi-selection state: optional annotation-like fields, never in stateId.
      // `multi` records 多选 mode explicitly (even false when 2+ marked cells were kept after
      // turning the mode off); selection is saved for 2+ cells or while 多选 is on.
      const uiState = persistentSelectionState(ui && ui.selection, ui && ui.multi)
      if (uiState.multi || uiState.selection.length > 0) {
        snapshot.multi = uiState.multi
        if (uiState.selection.length) snapshot.selection = uiState.selection
      }
      return snapshot
    }
