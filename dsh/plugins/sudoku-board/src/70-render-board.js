    /* ===== src/70-render-board.js — board SVG renderer: layered element cache, candidate/links/ALS/overlay geometry ===== */
    function geometry(hasClues) {
      if (hasClues) {
        return {
          x0: 84, y0: 78, width: 740, height: 730,
          topMain: 50, topSecond: 23,
          bottomMain: 78 + GRID + 24, bottomSecond: 78 + GRID + 59,
          leftMain: 54, leftSecond: 20,
          rightMain: 84 + GRID + 26, rightSecond: 84 + GRID + 58,
        }
      }
      return { x0: 10, y0: 10, width: GRID + 20, height: GRID + 20 }
    }

    function cellX(geo, c) { return geo.x0 + (c + 0.5) * CELL }
    function cellY(geo, r) { return geo.y0 + (r + 0.5) * CELL }


    function renderClues(model, geo, nodes, theme) {
      if (model.clues === null) return
      const t = theme || LIGHT_THEME
      const { sides, second, hot } = model.clues
      const pos = (side, i, main) => {
        if (side === 'top') return { x: cellX(geo, i), y: main ? geo.topMain : geo.topSecond }
        if (side === 'bottom') return { x: cellX(geo, i), y: main ? geo.bottomMain : geo.bottomSecond }
        if (side === 'left') return { x: main ? geo.leftMain : geo.leftSecond, y: cellY(geo, i) }
        return { x: main ? geo.rightMain : geo.rightSecond, y: cellY(geo, i) }
      }
      SIDES.forEach((side) => {
        sides[side].forEach((value, i) => {
          if (value === null) return
          const p = pos(side, i, true)
          const isHot = hot.has(side + ':' + String(i + 1))
          nodes.push(h('text', { key: 'clue:' + side + ':' + String(i + 1), x: p.x, y: p.y, textAnchor: 'middle', dominantBaseline: 'central', fontSize: isHot ? 23 : 20, fontWeight: isHot ? 800 : 600, fill: isHot ? t.clueHot : t.clue }, String(value)))
        })
        Object.keys(second[side]).forEach((indexKey) => {
          const i = Number(indexKey) - 1
          const p = pos(side, i, false)
          nodes.push(h('text', { key: 'clue2:' + side + ':' + indexKey, x: p.x, y: p.y, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 19, fontWeight: 600, fill: t.secondClue }, String(second[side][indexKey])))
        })
      })
    }

    /**
     * Classic contradiction cells (derived, view-only): empty cells with NO legal digit
     * left after excluding the digits already placed in their row / column / 3×3 box.
     * These are the "没有候选数" dead cells (e.g. r8c8 / r9c3 on c011a802); they render
     * red automatically. `kind` distinguishes a truly empty cell (`no-candidates`,
     * marked list empty) from a cell whose stale marked candidates are all illegal
     * (`stale-candidates`). Fresh/unmarked legal cells are never flagged; chaos boards
     * are skipped (their regions/clues are not a fixed 9×9 house system).
     */
    function contradictionCellsForModel(model) {
      if (!model || model.variant !== 'classic' || !model.values || typeof model.values.forEach !== 'function') return []
      const rowUsed = Array.from({ length: 9 }, () => new Set())
      const colUsed = Array.from({ length: 9 }, () => new Set())
      const boxUsed = Array.from({ length: 9 }, () => new Set())
      model.values.forEach((entry, cell) => {
        const pos = /^r([1-9])c([1-9])$/.exec(String(cell || ''))
        if (!pos) return
        const digit = entry && typeof entry === 'object' ? Number(entry.digit) : Number(entry)
        if (!Number.isInteger(digit) || digit < 1 || digit > 9) return
        const r = Number(pos[1]) - 1
        const c = Number(pos[2]) - 1
        rowUsed[r].add(digit)
        colUsed[c].add(digit)
        boxUsed[Math.floor(r / 3) * 3 + Math.floor(c / 3)].add(digit)
      })
      const candidates = model.candidates && typeof model.candidates.get === 'function' ? model.candidates : null
      const out = []
      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          const cell = 'r' + String(r + 1) + 'c' + String(c + 1)
          if (model.values.has(cell)) continue
          const bx = Math.floor(r / 3) * 3 + Math.floor(c / 3)
          let hasLegal = false
          for (let d = 1; d <= 9; d += 1) {
            if (!rowUsed[r].has(d) && !colUsed[c].has(d) && !boxUsed[bx].has(d)) { hasLegal = true; break }
          }
          if (hasLegal) continue
          const marked = candidates && candidates.has(cell) ? (candidates.get(cell) || []).length : 0
          out.push({ cell, kind: marked > 0 ? 'stale-candidates' : 'no-candidates', marked: marked })
        }
      }
      return out
    }

    /** Shared empty array for stable "nothing selected / no links" render inputs (never mutated). */
    const EMPTY_SVG_LIST = []

    /** Cell position in a cell's 3×3 candidate mini-grid (candidate glyph centre). */
    function boardCandPoint(x0, y0, framed, cell, digit) {
      const m = /^r([1-9])c([1-9])$/.exec(cell)
      if (!m) return null
      const r = Number(m[1]) - 1
      const c = Number(m[2]) - 1
      const tight = framed.has(cell)
      const inset = tight ? 9 : 0
      const box = CELL - 2 * inset
      const d = Number(digit)
      return { x: x0 + c * CELL + inset + (((d - 1) % 3) + 0.5) * (box / 3), y: y0 + r * CELL + inset + (Math.floor((d - 1) / 3) + 0.5) * (box / 3) }
    }

    function alsRoundRect(x, y, w, h, r) {
      return 'M' + (x + r) + ' ' + y + 'h' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + (-r) + ' ' + r + 'h' + (-(w - 2 * r)) + 'a' + r + ' ' + r + ' 0 0 1 ' + (-r) + ' ' + (-r) + 'v' + (-(h - 2 * r)) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + (-r) + 'Z'
    }

    /** Resolved per-candidate visuals shared by the box / mask / glyph builders. */
    function boardCandidateVisual(baseInfo, entry, digit, hlMatch, theme, dark) {
      const key = entry.key
      const candColorMap = baseInfo.candColorMap
      const twoOwnerMap = baseInfo.twoOwnerMap
      const colorName = candColorMap ? candColorAt(candColorMap, key, digit) : ''
      const whiteColor = colorName === 'white'
      const twoNetId = twoOwnerMap ? (twoOwnerMap[key + ':' + digit] || '') : ''
      // 双色 network presets carry their own fills/inks: A = deep fill + white ink,
      // B = light fill + dark ink (both themes; same hex on light/dark board). This is
      // independent of the nine soft palette colours used by candidate colouring (K).
      const twoInfo = twoNetId ? twoColorInfo(colorName) : null
      // Candidate colouring = a small box with a BACKGROUND colour behind the digit:
      // white for 双值格 (bi-local), the palette colour for blue..lime, and blue/red for
      // 强关系双色. Unknown names fall back to the legacy coloured-ink rendering.
      const boxHex = colorName ? (whiteColor ? '#ffffff' : (twoInfo ? twoInfo.fill : (SOFT[colorName] || null))) : null
      const boxed = Boolean(boxHex)
      const colored = colorName && !whiteColor && !boxed && CAND_COLOR_INKS[colorName] ? CAND_COLOR_INKS[colorName] : null
      const hlStroke = dark ? '#93c5fd' : '#0b4fbd'
      const boxFill = boxed ? (whiteColor ? (dark ? '#e9eef5' : '#ffffff') : twoInfo ? twoInfo.fill : fillForTheme(boxHex, dark)) : null
      const boxStroke = boxed ? (hlMatch ? hlStroke : whiteColor ? (dark ? 'rgba(15,21,29,.46)' : 'rgba(22,34,54,.56)') : twoInfo ? (dark ? 'rgba(255,255,255,.30)' : 'rgba(22,34,54,.28)') : (dark ? 'rgba(255,255,255,.22)' : 'rgba(22,34,54,.35)')) : null
      // Glyph stays readable on the box: dark ink on light boxes, light ink on dark
      // theme boxes; a highlighted boxed candidate keeps that ink and gets an accent
      // border on the box (white box + highlight: dark accent glyph as before).
      const fill = boxed
        ? (whiteColor ? (hlMatch ? (dark ? '#0b4fbd' : theme.accent) : '#16202c') : twoInfo ? twoInfo.ink : (dark ? '#f8fafc' : '#16202c'))
        : hlMatch ? theme.accent : colored ? colored[dark ? 1 : 0] : entry.ink.candidate
      return { colorName, whiteColor, twoNetId, boxed, colored, boxFill, boxStroke, fill }
    }

    function boardCandidateCenter(entry, digit, x0, y0) {
      const sr = Math.floor((digit - 1) / 3)
      const sc = (digit - 1) % 3
      return { cx: x0 + entry.pos.c * CELL + entry.inset + (sc + 0.5) * entry.slotW, cy: y0 + entry.pos.r * CELL + entry.inset + (sr + 0.5) * entry.slotW }
    }

    /** Candidate background-colour boxes (候选色 / 双值白框 / 双色网) for all candidates. */
    function buildBoardCandidateBoxes(entries, hi, baseInfo, theme, dark) {
      const out = []
      const x0 = baseInfo.x0
      const y0 = baseInfo.y0
      for (let e = 0; e < entries.length; e += 1) {
        const entry = entries[e]
        const key = entry.key
        const hlXYCell = hi.hlXYCells.has(key)
        const hlMask = hi.hlDigit && entry.digits.indexOf(hi.hlDigit) >= 0 ? (1 << hi.hlDigit) : 0
        for (let k = 0; k < entry.digits.length; k += 1) {
          const digit = entry.digits[k]
          const hlMatch = hlXYCell || (hlMask & (1 << digit)) !== 0
          const v = boardCandidateVisual(baseInfo, entry, digit, hlMatch, theme, dark)
          if (!v.boxed) continue
          const { cx, cy } = boardCandidateCenter(entry, digit, x0, y0)
          // Small rounded background-colour box behind this candidate digit.
          const boxSize = Math.max(12, Math.min(entry.slotW - 3.2, 22))
          const rectProps = {
            key: 'candbox:' + key + ':' + digit, 'data-sb-cand-box': key + ':' + digit, 'data-sb-cand-box-color': v.colorName,
            x: cx - boxSize / 2, y: cy - boxSize / 2, width: boxSize, height: boxSize,
            rx: Math.min(5, boxSize * 0.27), fill: v.boxFill, stroke: v.boxStroke, strokeWidth: hlMatch ? 1.8 : (v.whiteColor ? 1.3 : 1.1),
          }
          if (v.whiteColor) rectProps['data-sb-bilocal-box'] = key + ':' + digit
          if (v.twoNetId) { rectProps['data-sb-two-net'] = v.twoNetId; rectProps['data-sb-two-color'] = v.colorName }
          out.push(h('rect', rectProps))
        }
      }
      return out
    }

    /** Fake background masks for one candidate cell (above chains, below digits). */
    function buildBoardCandidateMaskCell(entry, baseInfo, hlMask, hlXYCell, selected, theme, dark) {
      const out = []
      const key = entry.key
      const x0 = baseInfo.x0
      const y0 = baseInfo.y0
      // 续九 (2026-12-27 晚, correcting 续八): cells containing the highlighted digit as a
      // candidate get the pale highlight background again (user: 「有相同高亮的话，还是那个格子，
      // 包括候选数是包含对应高亮数字的那个格子也要…背景蓝色/浅灰色现在没了」), so an unselected
      // highlighted candidate cell's unboxed fake plates add the SAME highlightFill shade as the
      // cell behind them (plate + shade == cell tint → no extra square).
      // 续二十 (2026-12-28 20:22 user): selection is a BLUE BORDER ONLY (no pale-blue wash).
      // 续二十一 (2026-12-28 21:34–21:36 user: 「selected 背景不淡蓝色，但是不要影响“高亮”本身
      // 淡蓝色」「盖住 selected 会把本来淡蓝色的变成白色背景」): selection must NOT repaint the
      // cell white — a selected cell keeps whatever background it already had. So a selected
      // highlighted / 双值 candidate cell keeps its pale highlight tint on both the cell and the
      // unboxed candidate plates (`cellTinted` no longer skips selected cells); the blue border
      // is drawn on top. Selected plain cells stay plain.
      const cellTinted = hlXYCell || hlMask !== 0
      const cellFill = baseInfo.cellFills[entry.pos.r * 9 + entry.pos.c]
      for (let k = 0; k < entry.digits.length; k += 1) {
        const digit = entry.digits[k]
        const hlMatch = hlXYCell || (hlMask & (1 << digit)) !== 0
        const v = boardCandidateVisual(baseInfo, entry, digit, hlMatch, theme, dark)
        const { cx, cy } = boardCandidateCenter(entry, digit, x0, y0)
        if (v.boxed) {
          // Fake background plate over the chain layer, matching the real box fill (inset
          // so the box border stays visible): chains never run through the candidate box.
          const boxSize = Math.max(12, Math.min(entry.slotW - 3.2, 22))
          const maskInset = 1
          const maskSize = boxSize - 2 * maskInset
          out.push(h('path', {
            key: 'candmask:' + key + ':' + digit, 'data-sb-cand-mask': key + ':' + digit, 'data-sb-cand-mask-kind': 'box',
            d: alsRoundRect(cx - maskSize / 2, cy - maskSize / 2, maskSize, maskSize, Math.min(4, maskSize * 0.25)),
            fill: v.boxFill, stroke: 'none', style: { pointerEvents: 'none' },
          }))
        } else {
          // Unboxed candidate: a small FAKE background square (not a candidate colour, not
          // saved) filled with the cell's own background (+ highlight tint when tinted).
          // It sits above chain lines and below the glyph, so chains are cut around every
          // candidate number instead of touching/covering it.
          const fakeSize = Math.max(13, Math.min(entry.slotW - 4, 16))
          const fakeD = alsRoundRect(cx - fakeSize / 2, cy - fakeSize / 2, fakeSize, fakeSize, 4)
          out.push(h('path', {
            key: 'candmask:' + key + ':' + digit, 'data-sb-cand-mask': key + ':' + digit, 'data-sb-cand-mask-kind': 'cell',
            d: fakeD, fill: cellFill, stroke: 'none', style: { pointerEvents: 'none' },
          }))
          if (cellTinted) {
            out.push(h('path', {
              key: 'candmaskshade:' + key + ':' + digit, 'data-sb-cand-mask-shade': key + ':' + digit,
              d: fakeD, fill: theme.highlightFill, stroke: 'none', style: { pointerEvents: 'none' },
            }))
          }
        }
      }
      return out
    }

    /** Candidate glyph texts for one candidate cell. */
    function buildBoardCandidateGlyphCell(entry, baseInfo, hlMask, hlXYCell, theme, dark) {
      const out = []
      const key = entry.key
      const x0 = baseInfo.x0
      const y0 = baseInfo.y0
      const tight = entry.tight
      for (let k = 0; k < entry.digits.length; k += 1) {
        const digit = entry.digits[k]
        const hlMatch = hlXYCell || (hlMask & (1 << digit)) !== 0
        const v = boardCandidateVisual(baseInfo, entry, digit, hlMatch, theme, dark)
        const { cx, cy } = boardCandidateCenter(entry, digit, x0, y0)
        const textProps = { key: 'cand:' + key + ':' + digit, 'data-sb-candidate': key + ':' + digit, x: cx, y: cy, textAnchor: 'middle', dominantBaseline: 'central', fontSize: tight ? 13.5 : 16, fontWeight: hlMatch || v.boxed || v.colored ? 800 : 700, fill: v.fill }
        if (v.colorName) textProps['data-sb-cand-color'] = v.colorName
        if (v.twoNetId) { textProps['data-sb-two-net'] = v.twoNetId; textProps['data-sb-two-color'] = v.colorName }
        if (v.boxed && v.whiteColor) textProps['data-sb-bilocal'] = key + ':' + digit
        out.push(h('text', textProps, String(digit)))
      }
      return out
    }

    /** Candidate hit targets for one candidate cell (候选色 / 链 / 双色 modes only). */
    function buildBoardCandidateHitCell(entry, onHit, x0, y0) {
      const out = []
      const key = entry.key
      // Full 1/3-cell quadrant per candidate: maximal touch target without overlap (one slot each).
      const hit = Math.max(8, entry.slotW)
      for (let k = 0; k < entry.digits.length; k += 1) {
        const digit = entry.digits[k]
        const { cx, cy } = boardCandidateCenter(entry, digit, x0, y0)
        out.push(h('rect', {
          key: 'candhit:' + key + ':' + digit, 'data-sb-candidate-hit': key + ':' + digit, 'data-sb-candidate-hit-cell': key, 'data-sb-candidate-hit-digit': String(digit),
          x: cx - hit / 2, y: cy - hit / 2, width: hit, height: hit, rx: 5,
          fill: 'transparent', stroke: 'none', pointerEvents: 'all', style: { cursor: 'pointer' },
          onClick: (event) => { if (event && typeof event.stopPropagation === 'function') event.stopPropagation(); onHit(key, digit, event) },
        }))
      }
      return out
    }

    /**
     * Merged selection outline (Phase 0): the outer boundary of the union of selected
     * cells, drawn as one SVG path (inset 1.5px like the old per-cell rings). Contiguous
     * selections get a single merged contour; disjoint selections get one contour each.
     */
    function selectionOutlinePath(selectedList, x0, y0) {
      const idxSet = new Set()
      ;(Array.isArray(selectedList) ? selectedList : []).forEach((cell) => { const i = cellIndexOf(cell); if (i >= 0) idxSet.add(i) })
      if (!idxSet.size) return ''
      const inset = 1.5
      const has = (r, c) => r >= 0 && r < 9 && c >= 0 && c < 9 && idxSet.has(r * 9 + c)
      const segs = []
      for (let r = 0; r < 9; r += 1) {
        let run = -1
        for (let c = 0; c <= 9; c += 1) {
          const edge = c < 9 && has(r, c) && !has(r - 1, c)
          if (edge && run < 0) run = c
          if (!edge && run >= 0) { segs.push('M' + (x0 + run * CELL + inset) + ' ' + (y0 + r * CELL + inset) + 'H' + (x0 + c * CELL - inset)); run = -1 }
        }
        run = -1
        for (let c = 0; c <= 9; c += 1) {
          const edge = c < 9 && has(r, c) && !has(r + 1, c)
          if (edge && run < 0) run = c
          if (!edge && run >= 0) { segs.push('M' + (x0 + run * CELL + inset) + ' ' + (y0 + (r + 1) * CELL - inset) + 'H' + (x0 + c * CELL - inset)); run = -1 }
        }
      }
      for (let c = 0; c < 9; c += 1) {
        let run = -1
        for (let r = 0; r <= 9; r += 1) {
          const edge = r < 9 && has(r, c) && !has(r, c - 1)
          if (edge && run < 0) run = r
          if (!edge && run >= 0) { segs.push('M' + (x0 + c * CELL + inset) + ' ' + (y0 + run * CELL + inset) + 'V' + (y0 + r * CELL - inset)); run = -1 }
        }
        run = -1
        for (let r = 0; r <= 9; r += 1) {
          const edge = r < 9 && has(r, c) && !has(r, c + 1)
          if (edge && run < 0) run = r
          if (!edge && run >= 0) { segs.push('M' + (x0 + (c + 1) * CELL - inset) + ' ' + (y0 + run * CELL + inset) + 'V' + (y0 + r * CELL - inset)); run = -1 }
        }
      }
      return segs.join('')
    }

    function renderBoardSvg(model, options) {
      const opts = options || {}
      const theme = opts.theme || (opts.dark ? DARK_THEME : LIGHT_THEME)
      const dark = Boolean(theme.dark)
      const interactive = typeof opts.onSelectCell === 'function'
      const fit = Boolean(opts.fit)
      const cellXY = (key) => { const m = /^r([1-9])c([1-9])$/.exec(key); return m ? { r: Number(m[1]) - 1, c: Number(m[2]) - 1 } : null }
      // Per-BoardCard element cache (optional; pure callers/tests pass no cache and get a
      // fresh tree, as before). Sections whose inputs are unchanged return the SAME
      // element objects, so React's beginWork bailout (memoizedProps === pendingProps)
      // skips them: selection / highlight / tool switches stop rebuilding the static
      // board and candidate layers, without changing the DOM structure at all (P1.3).
      const cache = opts.cache && typeof opts.cache === 'object' ? opts.cache : null
      const cacheGet = (key, deps, build) => {
        if (!cache) return build()
        let slot = cache[key]
        if (slot && slot.deps && slot.deps.length === deps.length) {
          let same = true
          for (let i = 0; i < deps.length; i += 1) if (!Object.is(slot.deps[i], deps[i])) { same = false; break }
          if (same) return slot.value
        }
        const value = build()
        if (!slot) { slot = {}; cache[key] = slot }
        slot.deps = deps
        slot.value = value
        return value
      }
      const assumeInfo = cacheGet('assume', [opts.assumeView, dark], () => {
        // 假设/试数 visuals: assumed/derived trial fills + contradiction rings. View data
        // comes from BoardCard (`assumptionViewFor(editor)`), never from the card fence.
        const assumeView = opts.assumeView && typeof opts.assumeView === 'object' ? opts.assumeView : null
        const assumeCells = assumeView && assumeView.cells && typeof assumeView.cells === 'object' ? assumeView.cells : {}
        const assumeContra = assumeView && assumeView.contradiction ? assumeView.contradiction : null
        const assumeInk = dark
          ? { value: '#c4b5fd', badgeBg: '#7c3aed', badgeInk: '#ffffff', tint: 'rgba(167,139,250,.15)', tintDerive: 'rgba(167,139,250,.08)', ring: 'rgba(196,181,253,.65)', danger: '#f87171', dangerBg: 'rgba(248,113,113,.18)' }
          : { value: '#6d28d9', badgeBg: '#7c3aed', badgeInk: '#ffffff', tint: 'rgba(124,58,237,.11)', tintDerive: 'rgba(124,58,237,.06)', ring: 'rgba(124,58,237,.55)', danger: '#dc2626', dangerBg: 'rgba(220,38,38,.10)' }
        return { assumeView, assumeCells, assumeContra, assumeInk }
      })
      const { assumeView, assumeCells, assumeContra, assumeInk } = assumeInfo
      const baseInfo = cacheGet('baseInfo', [model, theme, opts.candColors, opts.twoNets], () => {
        const geo = geometry(model.clues !== null)
        const { x0, y0 } = geo
        const cellFills = new Array(81)
        const cellInks = new Array(81)
        for (let i = 0; i < 81; i += 1) {
          cellFills[i] = model.fills[i] === null ? theme.blank : fillForTheme(model.fills[i], dark)
          cellInks[i] = inkForFill(cellFills[i], theme)
          // Candidates on a filled cell use the PRIMARY ink (not the muted candidate grey):
          // soft-fill backgrounds drop the muted ink to 3.46:1 (light red/purple) / 3.28:1
          // (dark yellow/lime); primary ink stays >=6.98:1 light / >=4.86:1 dark. CON-02 / F9.
          if (model.fills[i] !== null) cellInks[i] = Object.assign({}, cellInks[i], { candidate: cellInks[i].digit })
        }
        // candidates: 3×3 digit table per cell; framed cells use a tighter box
        const framed = new Set()
        model.frames.forEach((f) => { for (let r = f.minR; r <= f.maxR; r += 1) for (let c = f.minC; c <= f.maxC; c += 1) framed.add(cellKey(r, c)) })
        const alsList = Array.isArray(model.als) ? model.als : []
        const contradictionList = contradictionCellsForModel(model)
        // Candidate colours = manual candColors + derived 双色 network overlay. Networks are
        // recomputed from the CURRENT candidates (reactive), override manual colours inside
        // the network, and keep everything outside untouched.
        const baseCandColors = opts.candColors !== undefined ? opts.candColors : (model.candColors && typeof model.candColors === 'object' ? model.candColors : null)
        const twoNetsInput = opts.twoNets !== undefined ? opts.twoNets : (model.twoNets !== undefined ? model.twoNets : null)
        const twoResolved = twoNetsInput && typeof twoNetsInput === 'object' ? resolveTwoColorLayers(model, twoNetsInput, baseCandColors || {}) : null
        const candColorMap = twoResolved ? twoResolved.colors : baseCandColors
        const twoOwnerMap = twoResolved && Object.keys(twoResolved.owner).length > 0 ? twoResolved.owner : null
        // Candidate cells in model.candidates (Map) order: one entry per empty cell with
        // its candidate digits / position metrics, shared by the box/mask/glyph/hit layers.
        const entries = []
        model.candidates.forEach((digits, key) => {
          if (model.values.has(key)) return
          const pos = cellXY(key)
          if (!pos) return
          const tight = framed.has(key)
          const inset = tight ? 9 : 0
          const box = CELL - 2 * inset
          entries.push({ key, pos, digits, ink: cellInks[pos.r * 9 + pos.c], fill: cellFills[pos.r * 9 + pos.c], tight, inset, box, slotW: box / 3 })
        })
        const label = model.alt || model.title || '数独盘面 / Sudoku board'
        return { geo, x0, y0, cellFills, cellInks, framed, alsList, contradictionList, candColorMap, twoOwnerMap, entries, label, borderStroke: strongForTheme(model.borderColor, dark) }
      })
      const { geo, x0, y0, cellFills, cellInks, framed, alsList, contradictionList, candColorMap, twoOwnerMap, entries, label, borderStroke } = baseInfo
      const selectedList = Array.isArray(opts.selectedCells) ? opts.selectedCells : (opts.selectedCell ? [opts.selectedCell] : [])
      const selectedSet = new Set(selectedList)
      const hlInfo = cacheGet('hl', [model, opts.highlightDigit], () => {
        const hlRaw = Number(opts.highlightDigit)
        const hlDigit = Number.isInteger(hlRaw) && hlRaw >= 1 && hlRaw <= 9 ? hlRaw : 0
        const hlXY = opts.highlightDigit === 'xy'
        const hlXYCells = new Set()
        const hlXYCellsOrder = []
        const hlValueCells = []
        const hlTintList = []
        // Highlight digit: tint EVERY cell that contains it — placed values (pale fill + accent
        // ring) AND candidate cells whose candidates include the digit (pale fill + accent
        // candidate glyph / accent box border).
        // 2026-12-27 晚（续九, correcting 续八）user: 「不对不对，就是有相同高亮的话，还是那个
        // 格子，包括候选数是包含对应高亮数字的那个格子也要。背景蓝色…现在没了」「是那种浅灰色，
        // 不要你这个」→ 续八 had dropped the candidate-cell pale background to chase "两种状态";
        // the real extra state was the darker candidate plate inside a SELECTED highlighted 双值格
        // (see buildBoardCandidateMaskCell's `selected` guard). Candidate cells keep the pale
        // background again. 续二十一 (21:34–21:36): the highlight tint is painted for selected
        // cells too — selection only adds the blue border and never turns a highlighted cell
        // white (the pale blue is the highlight's own background, independent of selection).
        // (Paths, not <rect>, so the 81-fill / frame / outline rect accounting stays intact.)
        if (hlDigit) {
          for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
            const cell = cellKey(r, c)
            const valueEntry = model.values.get(cell)
            const asValue = Boolean(valueEntry && Number(valueEntry.digit) === hlDigit)
            const asCand = !valueEntry && model.candidates.has(cell) && model.candidates.get(cell).indexOf(hlDigit) >= 0
            if (!asValue && !asCand) continue
            if (asValue) hlValueCells.push(cell)
            hlTintList.push({ cell, r, c, asValue })
          }
        }
        // XY highlight: tint every unfilled cell whose current candidate count is exactly 2
        // (bivalue / XY cells); its two candidate glyphs also use the accent colour.
        if (hlXY) {
          model.candidates.forEach((digits, key) => {
            if (model.values.has(key) || !Array.isArray(digits) || digits.length !== 2) return
            if (!cellXY(key)) return
            hlXYCells.add(key)
            hlXYCellsOrder.push(key)
          })
        }
        return { hlDigit, hlXY, hlXYCells, hlXYCellsOrder, hlValueCells, hlTintList }
      })
      const { hlDigit, hlXY, hlXYCells, hlXYCellsOrder, hlValueCells, hlTintList } = hlInfo

      const assumeTints = cacheGet('assumeTints', [model, assumeInfo], () => {
        const out = []
        if (assumeView && assumeView.active) {
          Object.keys(assumeCells).forEach((cell) => {
            const pos = cellXY(cell)
            if (!pos) return
            const role = assumeCells[cell] === 'assume' ? 'assume' : 'derive'
            out.push(h('path', {
              key: 'assume-tint:' + cell, 'data-sb-assume-tint': role, 'data-sb-assume-cell': cell,
              d: 'M' + (x0 + pos.c * CELL) + ' ' + (y0 + pos.r * CELL) + 'h' + CELL + 'v' + CELL + 'h' + (-CELL) + 'Z',
              fill: role === 'assume' ? assumeInk.tint : assumeInk.tintDerive, stroke: 'none',
            }))
          })
        }
        return out
      })
      // 2026-12-27 晚（续六）→ 续二十一 (2026-12-28 21:34–21:36 user): the same-digit / XY
      // highlight tint is painted for EVERY highlighted cell, selected or not — selection only
      // adds the blue border on top and never repaints the cell white ("selected 会把本来淡蓝色
      // 的变成白色背景" was the bug). Selected plain cells have no tint node, so they stay plain.
      const highlightTints = cacheGet('highlightTints', [model, hlInfo, theme, selectedList], () => {
        const out = []
        for (let i = 0; i < hlTintList.length; i += 1) {
          const item = hlTintList[i]
          out.push(h('path', {
            key: 'hl:' + item.cell, 'data-sb-highlight': item.asValue ? 'value' : 'candidate', 'data-sb-highlight-cell': item.cell, 'data-sb-highlight-digit': String(hlDigit),
            d: 'M' + (x0 + item.c * CELL) + ' ' + (y0 + item.r * CELL) + 'h' + CELL + 'v' + CELL + 'h' + (-CELL) + 'Z',
            fill: theme.highlightFill, stroke: 'none',
          }))
        }
        for (let i = 0; i < hlXYCellsOrder.length; i += 1) {
          const key = hlXYCellsOrder[i]
          const pos = cellXY(key)
          if (!pos) continue
          out.push(h('path', {
            key: 'hlxy:' + key, 'data-sb-highlight': 'xy', 'data-sb-highlight-cell': key, 'data-sb-highlight-xy': 'true',
            d: 'M' + (x0 + pos.c * CELL) + ' ' + (y0 + pos.r * CELL) + 'h' + CELL + 'v' + CELL + 'h' + (-CELL) + 'Z',
            fill: theme.highlightFill, stroke: 'none',
          }))
        }
        return out
      })
      const cells = cacheGet('cells', [model, theme, interactive, opts.onSelectCell, opts.onCellPointerDown], () => {
        const out = []
      // clickable cell fills
      for (let r = 0; r < 9; r += 1) {
        for (let c = 0; c < 9; c += 1) {
          const cell = cellKey(r, c)
          const props = { key: 'fill:' + r + ':' + c, x: x0 + c * CELL, y: y0 + r * CELL, width: CELL, height: CELL, fill: cellFills[r * 9 + c] }
          if (interactive) {
            props['data-cell'] = cell
            props.onClick = (event) => opts.onSelectCell(cell, event)
            if (typeof opts.onCellPointerDown === 'function') {
              props.onPointerDown = (event) => opts.onCellPointerDown(cell, event)
              props.onContextMenu = (event) => { try { event.preventDefault() } catch { /* ignore */ } }
            }
            props.style = { cursor: 'pointer' }
          }
          out.push(h('rect', props))
        }
      }
        return out
      })
      const baseLayer = cacheGet('baseLayer', [model, theme, dark], () => {
        const out = []
      // fine grid
      for (let i = 0; i <= 9; i += 1) {
        out.push(h('line', { key: 'gv:' + i, x1: x0 + i * CELL, y1: y0, x2: x0 + i * CELL, y2: y0 + GRID, stroke: theme.grid, strokeWidth: 1 }))
        out.push(h('line', { key: 'gh:' + i, x1: x0, y1: y0 + i * CELL, x2: x0 + GRID, y2: y0 + i * CELL, stroke: theme.grid, strokeWidth: 1 }))
      }

      // classic Sudoku: fixed 3×3 box dividers (rendered, not editable region borders)
      if (model.variant === 'classic') {
        const boxStroke = theme.box || theme.outline
        for (const i of [3, 6]) {
          out.push(h('line', { key: 'box:v:' + i, 'data-sb-box': 'v' + i, x1: x0 + i * CELL, y1: y0, x2: x0 + i * CELL, y2: y0 + GRID, stroke: boxStroke, strokeWidth: 2.2 }))
          out.push(h('line', { key: 'box:h:' + i, 'data-sb-box': 'h' + i, x1: x0, y1: y0 + i * CELL, x2: x0 + GRID, y2: y0 + i * CELL, stroke: boxStroke, strokeWidth: 2.2 }))
        }
      }

      // borders: side-by-side cells share a vertical edge, stacked cells a horizontal one
      const borderStroke = strongForTheme(model.borderColor, dark)
      model.borders.forEach((e, key) => {
        const vertical = e.r1 === e.r2
        const a = vertical ? x0 + Math.max(e.c1, e.c2) * CELL : x0 + e.c1 * CELL
        const b = vertical ? y0 + e.r1 * CELL : y0 + Math.max(e.r1, e.r2) * CELL
        out.push(h('line', { key: 'border:' + key, 'data-sb-border': key, x1: a, y1: b, x2: vertical ? a : x0 + (e.c1 + 1) * CELL, y2: vertical ? y0 + (e.r1 + 1) * CELL : b, stroke: borderStroke, strokeWidth: 4.6, strokeLinecap: 'round' }))
      })

      // frames around cell groups
      model.frames.forEach((f, index) => {
        out.push(h('rect', { key: 'frame:' + index, x: x0 + f.minC * CELL + f.inset, y: y0 + f.minR * CELL + f.inset, width: (f.maxC - f.minC + 1) * CELL - 2 * f.inset, height: (f.maxR - f.minR + 1) * CELL - 2 * f.inset, rx: 10, fill: 'none', stroke: strongForTheme(f.color, dark), strokeWidth: 3.2 }))
      })
        return out
      })
      const alsBg = cacheGet('alsBg', [model, theme, opts.alsLayers, opts.alsDraft, dark], () => {
        const out = []
        // Visibility layers (ALS 标记开关): undefined -> all visible, so pure renderBoardSvg callers/tests keep the full notation.
        const alsLayers = normalizeAlsLayers(opts.alsLayers)
        const alsGroupOn = (gid) => alsLayers[gid] !== false
      alsList.forEach((notation, ai) => {
        if (!notation || !notation.groups) return
        for (const gid of ALS_GROUP_IDS) {
          const group = notation.groups[gid]
          if (!group || !alsGroupOn(gid)) continue
          const color = alsRoleColor(gid, dark)
          for (const cell of group.cells) {
            if (!cellFromKey(cell) || model.values.has(cell)) continue
            const pos = cellXY(cell)
            if (!pos) continue
            const gx = x0 + pos.c * CELL
            const gy = y0 + pos.r * CELL
            out.push(h('path', {
              key: 'als:cell:' + ai + ':' + cell, 'data-sb-als-group': gid, 'data-sb-als-cell': cell, 'data-sb-als-notation': String(ai),
              d: alsRoundRect(gx + 2.4, gy + 2.4, CELL - 4.8, CELL - 4.8, 8),
              fill: color, fillOpacity: dark ? 0.17 : 0.11, stroke: color, strokeWidth: 2.4, strokeLinejoin: 'round',
            }))
            out.push(h('text', {
              key: 'als:letter:' + ai + ':' + cell, 'data-sb-als-group-label': gid, 'data-sb-als-cell': cell, 'data-sb-als-notation': String(ai),
              x: gx + CELL / 2, y: gy + CELL / 2 + 1, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 32, fontWeight: 900,
              fill: color, opacity: dark ? 0.30 : 0.22, style: { pointerEvents: 'none', userSelect: 'none' },
            }, gid))
          }
        }
      })
      // ALS builder preview: cells assigned to A/B/C while building (dashed frame + faint
      // colour when that group is not yet an ALS; no data stored in the editor until 生成).
      const alsDraft = opts.alsDraft && typeof opts.alsDraft === 'object' ? opts.alsDraft : null
      if (alsDraft) {
        const draftGroups = alsDraft.groups && typeof alsDraft.groups === 'object' ? alsDraft.groups : {}
        for (const gid of ALS_GROUP_IDS) {
          const g = draftGroups[gid]
          if (!g || !Array.isArray(g.cells)) continue
          const color = alsRoleColor(gid, dark)
          const valid = g.valid !== false
          for (const cell of g.cells) {
            if (!cellFromKey(cell) || model.values.has(cell)) continue
            const pos = cellXY(cell)
            if (!pos) continue
            const gx = x0 + pos.c * CELL
            const gy = y0 + pos.r * CELL
            out.push(h('path', {
              key: 'alsdraft:cell:' + gid + ':' + cell, 'data-sb-als-draft-group': gid, 'data-sb-als-draft-cell': cell, 'data-sb-als-draft-valid': valid ? 'true' : 'false',
              d: alsRoundRect(gx + 2.4, gy + 2.4, CELL - 4.8, CELL - 4.8, 8),
              fill: color, fillOpacity: valid ? (dark ? 0.17 : 0.11) : (dark ? 0.08 : 0.05), stroke: color, strokeWidth: 2.4, strokeLinejoin: 'round', strokeDasharray: valid ? undefined : '5 3',
            }))
            out.push(h('text', {
              key: 'alsdraft:letter:' + gid + ':' + cell, 'data-sb-als-draft-label': gid, 'data-sb-als-draft-cell': cell,
              x: gx + CELL / 2, y: gy + CELL / 2 + 1, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 32, fontWeight: 900,
              fill: color, opacity: valid ? (dark ? 0.30 : 0.22) : (dark ? 0.16 : 0.12), style: { pointerEvents: 'none', userSelect: 'none' },
            }, gid))
          }
        }
      }
        return out
      })
      const candBoxes = cacheGet('candBoxes', [baseInfo, hlInfo, theme, dark], () => buildBoardCandidateBoxes(entries, hlInfo, baseInfo, theme, dark))
      const linkParts = cacheGet('links', [model, theme, opts.links, opts.linkSource, opts.linkGroupDraft, baseInfo, dark], () => {
        const groupOverlay = []
        const sourceRing = []
      // Candidate links: strong = solid blue thick; weak = dashed orange. Endpoints can be
      // same-digit peers/conjugates in different cells, or two different digits in one cell.
      // Lines + endpoint dots go into `linkLayer` AFTER the candidate background boxes and
      // BEFORE placed digits / candidate glyphs + hit targets: chains stay visible on
      // candidate-colour / 双值 white boxes but never cover the numbers themselves; the
      // hollow source ring is drawn later around the chosen candidate.
      const linkList = Array.isArray(opts.links) ? opts.links : []
      const linkLayer = []
      const candPoint = (cell, digit) => {
        const pos = cellXY(cell)
        if (!pos) return null
        const tight = framed.has(cell)
        const inset = tight ? 9 : 0
        const box = CELL - 2 * inset
        return { x: x0 + pos.c * CELL + inset + (((digit - 1) % 3) + 0.5) * (box / 3), y: y0 + pos.r * CELL + inset + (Math.floor((digit - 1) / 3) + 0.5) * (box / 3) }
      }
      // Grouped chain nodes (Grouped X-Chain / 超X链): an endpoint may be a group of 2+
      // same-digit candidates. Each group is drawn as a teal rounded region around its
      // candidate plates + teal rings on every member + a `组N` badge; link lines attach
      // to the group's centroid. A pending grouped source gets an accent frame; a draft
      // group (still being built) is dashed and never persisted.
      const linkGroupColor = dark ? '#5eead4' : '#0f766e'
      const linkGroupFill = dark ? 'rgba(94,234,212,0.14)' : 'rgba(15,118,110,0.09)'
      const linkGroupNodes = new Map()
      const linkGroupAdd = (id, cells, digit, role) => {
        const entry = linkGroupNodes.get(id) || { id, digit, cells: cells.slice().sort((a, b) => cellIndexOf(a) - cellIndexOf(b)), roles: new Set() }
        entry.roles.add(role)
        linkGroupNodes.set(id, entry)
        return entry
      }
      const linkGroupAlive = (cells, digit) => cells.length > 0 && cells.every((cell) => cellFromKey(cell) && !model.values.has(cell) && (model.candidates.get(cell) || []).includes(digit))
      // Draft preview (may contain a single candidate before commit).
      const rawGroupDraft = opts.linkGroupDraft
      if (rawGroupDraft && typeof rawGroupDraft === 'object' && Array.isArray(rawGroupDraft.cells)) {
        const draftDigit = Number(rawGroupDraft.digit)
        if (Number.isInteger(draftDigit) && draftDigit >= 1 && draftDigit <= 9) {
          const cells = rawGroupDraft.cells.filter((cell) => cellFromKey(cell) && !model.values.has(cell) && (model.candidates.get(cell) || []).includes(draftDigit)).sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
          if (cells.length) linkGroupAdd(cells.join('+') + ':' + draftDigit, cells, draftDigit, 'draft')
        }
      }
      // Pending grouped source (linkFrom is a group endpoint).
      const rawLinkSource = opts.linkSource
      if (isGroupLinkEndpoint(rawLinkSource)) {
        const g = normalizeLinkEndpoint(rawLinkSource)
        if (g && linkGroupAlive(g.cells, g.digit)) linkGroupAdd(linkEndpointId(g), g.cells, g.digit, 'source')
      }
      // Every group used as a link endpoint.
      linkList.forEach((link) => {
        if (!link || !link.from || !link.to) return
        for (const end of [link.from, link.to]) {
          const g = normalizeLinkEndpoint(end)
          if (g && isGroupLinkEndpoint(g) && linkGroupAlive(g.cells, g.digit)) linkGroupAdd(linkEndpointId(g), g.cells, g.digit, 'link')
        }
      })
      const linkGroupVisuals = []
      linkGroupNodes.forEach((entry) => {
        const pts = entry.cells.map((cell) => candPoint(cell, entry.digit)).filter(Boolean)
        if (!pts.length) return
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
        let sx = 0, sy = 0
        for (const pt of pts) { if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x; if (pt.y < minY) minY = pt.y; if (pt.y > maxY) maxY = pt.y; sx += pt.x; sy += pt.y }
        const pad = 9
        const bx = Math.max(x0 + 1.5, minX - pad)
        const by = Math.max(y0 + 1.5, minY - pad)
        const bw = Math.min(x0 + GRID - 1.5, maxX + pad) - bx
        const bh = Math.min(y0 + GRID - 1.5, maxY + pad) - by
        const role = entry.roles.has('source') ? 'source' : (entry.roles.has('draft') ? 'draft' : 'link')
        const center = { x: sx / pts.length, y: sy / pts.length }
        entry.center = center
        linkGroupVisuals.push({
          id: entry.id, digit: entry.digit, cells: entry.cells.slice(), roles: entry.roles, role,
          members: entry.cells.map((cell) => cell + ':' + entry.digit), memberPts: pts,
          x: bx, y: by, w: Math.max(8, bw), h: Math.max(8, bh), center,
        })
      })
      // Routed links: unrelated candidate plates are obstacles. A link first tries its base
      // shape (straight chord, or the outward auto-arc for same-cell / short links); when an
      // unrelated candidate sits on/too close to that path, the link is re-drawn as a
      // quadratic ARC bowing around the candidate(s) — choosing the side with more room and
      // the shallowest clean bow that fits inside the board. If no clean arc fits, the base
      // line/arc is kept and the fake candidate plates still cut it around the digits.
      const linkObstacles = []
      if (linkList.length > 0) {
        model.candidates.forEach((digits, cell) => {
          if (model.values.has(cell)) return
          const pos = cellXY(cell)
          if (!pos) return
          const tight = framed.has(cell)
          const inset = tight ? 9 : 0
          const box = CELL - 2 * inset
          const slotW = box / 3
          digits.forEach((digit) => {
            const pt = candPoint(cell, digit)
            if (!pt) return
            const colorName = candColorMap ? candColorAt(candColorMap, cell, digit) : ''
            const half = colorName
              ? Math.max(12, Math.min(slotW - 3.2, 22)) / 2
              : Math.max(13, Math.min(slotW - 4, 16)) / 2
            linkObstacles.push({ id: cell + ':' + String(digit), x: pt.x, y: pt.y, r: half + 3.2, half })
          })
        })
      }
      const LINK_ROUTE_MARGIN = 3
      const LINK_ROUTE_MAX_D = 130
      const linkBoard = { l: x0 + LINK_ROUTE_MARGIN, r: x0 + GRID - LINK_ROUTE_MARGIN, t: y0 + LINK_ROUTE_MARGIN, b: y0 + GRID - LINK_ROUTE_MARGIN }
      const linkDistSeg = (px, py, ax, ay, bx, by) => {
        const dx = bx - ax
        const dy = by - ay
        const l2 = dx * dx + dy * dy
        let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0
        if (t < 0) t = 0
        else if (t > 1) t = 1
        return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
      }
      const linkArcPoints = (a, b, ctrlX, ctrlY) => {
        const approx = Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(ctrlX - (a.x + b.x) / 2, ctrlY - (a.y + b.y) / 2)
        const n = Math.max(24, Math.min(96, Math.ceil(approx / 6)))
        const pts = []
        for (let i = 0; i <= n; i += 1) {
          const t = i / n
          const u = 1 - t
          pts.push({ x: u * u * a.x + 2 * u * t * ctrlX + t * t * b.x, y: u * u * a.y + 2 * u * t * ctrlY + t * t * b.y })
        }
        return pts
      }
      const linkArcInside = (pts) => pts.every((p) => p.x >= linkBoard.l && p.x <= linkBoard.r && p.y >= linkBoard.t && p.y <= linkBoard.b)
      // 续十五 (2026-12-28 下午 user: 「竖着的链没有弧度，会穿过数字，有歧义」): clearance tiers.
      // A vertical / collinear link often has NO clean arc at the full plate clearance (+3.2px
      // around the 16–22px candidate box) because candidate plates in the same / adjacent
      // columns are packed tighter than 2*(half+3.2) while the digits themselves are much
      // smaller. Tiers 1–3 shrink the clearance down to just outside the plate / glyph; the
      // line never comes closer than 8.2px (uncoloured) / half (coloured) to a candidate
      // centre, so it still never crosses a digit or its box — it only threads the gap.
      const LINK_TIER_CLEAR = (o, tier) => tier === 0 ? o.r : tier === 1 ? Math.max(o.half + 1.4, o.r * 0.86) : tier === 2 ? Math.max(o.half + 0.45, o.r * 0.78) : Math.max(8.2, o.half)
      const linkArcHits = (pts, obstacles, tier = 0) => {
        let minX = Infinity
        let maxX = -Infinity
        let minY = Infinity
        let maxY = -Infinity
        for (const p of pts) {
          if (p.x < minX) minX = p.x
          if (p.x > maxX) maxX = p.x
          if (p.y < minY) minY = p.y
          if (p.y > maxY) maxY = p.y
        }
        for (const o of obstacles) {
          const rr = tier === 0 ? o.r : LINK_TIER_CLEAR(o, tier)
          if (o.x < minX - rr || o.x > maxX + rr || o.y < minY - rr || o.y > maxY + rr) continue
          for (let i = 1; i < pts.length; i += 1) {
            if (linkDistSeg(o.x, o.y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) < rr) return true
          }
        }
        return false
      }
      // Try the side with more free room first (so arcs stay inside the board near edges).
      const linkSideOrder = (a, b, nx, ny) => {
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        const room = (sign) => {
          const dx = nx * sign
          const dy = ny * sign
          let t = Infinity
          if (dx > 0.0001) t = Math.min(t, (linkBoard.r - mx) / dx)
          if (dx < -0.0001) t = Math.min(t, (linkBoard.l - mx) / dx)
          if (dy > 0.0001) t = Math.min(t, (linkBoard.b - my) / dy)
          if (dy < -0.0001) t = Math.min(t, (linkBoard.t - my) / dy)
          return Number.isFinite(t) ? Math.max(0, t) : 0
        }
        return room(1) >= room(-1) ? [1, -1] : [-1, 1]
      }
      // Find the cleanest bow around the obstacles. Search order / scoring (续十五):
      //  1) perpendicular-bisector arcs (ctrl = mid + normal*side*2D) at each clearance tier —
      //     the original symmetric arc; a small symmetric bow wins whenever one exists;
      //  2) skewed arcs (ctrl += tangent*T) at each tier — lets the bow peak off-centre and
      //     thread a corridor between packed candidates (or swing round the cluster);
      //  3) score = bulge (max distance from the chord) + 5*tier + 2*(T?1:0): 弧高优先——
      //     「够用就好」的最小弯曲（2026-12-28 14:17 user: 「竖向的链太弯曲了，稍微弯曲
      //     一点，优化一些自适应算法吧」）：同一弧高附近才偏好更大安全距离；窄缝能过就
      //     不再绕大弯（如 r1c2:6→r4c2:6 从 34px 大弧降到 tier2 的 18px；r1c1:9→r4c1:9
      //     从 32 → 18）；全档都过不去才退回原路径。
      const linkFindArc = (a, b, nx, ny, obstacles, startD) => {
        const midX = (a.x + b.x) / 2
        const midY = (a.y + b.y) / 2
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const tx = (b.x - a.x) / len
        const ty = (b.y - a.y) / len
        const sideOrder = linkSideOrder(a, b, nx, ny)
        const chordBulge = (pts) => {
          let dev = 0
          for (const p of pts) {
            const dd = Math.abs((p.x - a.x) * nx + (p.y - a.y) * ny)
            if (dd > dev) dev = dd
          }
          return dev
        }
        let best = null
        let bestScore = Infinity
        const consider = (tier, D, side, T, ctrlX, ctrlY) => {
          const pts = linkArcPoints(a, b, ctrlX, ctrlY)
          if (!linkArcInside(pts)) return null
          if (linkArcHits(pts, obstacles, tier)) return null
          return { D, side, T, tier, ctrlX, ctrlY, dev: chordBulge(pts) }
        }
        const accept = (r) => {
          if (!r) return
          const score = r.dev + r.tier * 5 + (r.T ? 2 : 0)
          if (score < bestScore) { bestScore = score; best = r }
        }
        // 1) perpendicular bisector arcs across all tiers
        for (let tier = 0; tier < 4; tier += 1) {
          for (const side of sideOrder) {
            for (let D = startD; D <= LINK_ROUTE_MAX_D; D += 1) {
              const r = consider(tier, D, side, 0, midX + nx * side * 2 * D, midY + ny * side * 2 * D)
              if (r) { accept(r); break }
            }
          }
        }
        // 2) skewed arcs when the symmetric bow is not already small and clean at a good tier
        if (!best || bestScore > 30) {
          const SKEW_T = [24, 48, 72, 96, 120, 144, 168]
          for (let tier = 0; tier < 4; tier += 1) {
            let skewBest = null
            for (const T of SKEW_T) {
              for (const tSign of [-1, 1]) {
                const Tt = T * tSign
                for (const side of sideOrder) {
                  for (let D = startD; D <= LINK_ROUTE_MAX_D; D += 2) {
                    const r = consider(tier, D, side, Tt, midX + nx * side * 2 * D + tx * Tt, midY + ny * side * 2 * D + ty * Tt)
                    if (r && (!skewBest || r.dev < skewBest.dev)) skewBest = r
                  }
                }
                if (skewBest && skewBest.dev <= 10) break
              }
              if (skewBest && skewBest.dev <= 10) break
            }
            accept(skewBest)
            if (best && bestScore <= 30) break
          }
        }
        return best
      }
      // Group frames first (under the chain lines): teal rounded region around the
      // group's candidate plates; pending source/draft get their own cues in the overlay.
      linkGroupVisuals.forEach((gv) => {
        linkLayer.push(h('path', {
          key: 'linkgroup:' + gv.id, 'data-sb-link-group': gv.id, 'data-sb-link-group-candidates': gv.members.join(','),
          'data-sb-link-group-role': gv.role, 'data-sb-link-group-count': String(gv.cells.length),
          'data-sb-link-group-draft': gv.role === 'draft' ? 'true' : undefined,
          d: alsRoundRect(gv.x, gv.y, gv.w, gv.h, 10), fill: linkGroupFill, stroke: linkGroupColor, strokeWidth: 2,
          strokeDasharray: gv.role === 'draft' ? '5 4' : undefined, strokeLinejoin: 'round', pointerEvents: 'none',
        }))
      })
      linkList.forEach((link, linkIndex) => {
        if (!link || !link.from || !link.to) return
        const fromRaw = normalizeLinkEndpoint(link.from)
        const toRaw = normalizeLinkEndpoint(link.to)
        if (!fromRaw || !toRaw) return
        const fromGroup = isGroupLinkEndpoint(fromRaw)
        const toGroup = isGroupLinkEndpoint(toRaw)
        const fromCells = linkEndpointCells(fromRaw)
        const toCells = linkEndpointCells(toRaw)
        const cellA = fromCells[0]
        const cellB = toCells[0]
        const digitA = Number(fromRaw.digit)
        const digitB = Number(toRaw.digit)
        if (!Number.isInteger(digitA) || digitA < 1 || digitA > 9 || !Number.isInteger(digitB) || digitB < 1 || digitB > 9) return
        if ((fromGroup || toGroup) && digitA !== digitB) return
        if (!fromGroup && !toGroup && cellA === cellB && digitA === digitB) return
        const allCells = [...fromCells.map((cell) => ({ cell, digit: digitA })), ...toCells.map((cell) => ({ cell, digit: digitB }))]
        if (!allCells.every(({ cell, digit }) => cellFromKey(cell) && !model.values.has(cell) && model.candidates.has(cell) && model.candidates.get(cell).includes(digit))) return
        const a = fromGroup ? (linkGroupNodes.get(linkEndpointId(fromRaw)) || {}).center : candPoint(cellA, digitA)
        const b = toGroup ? (linkGroupNodes.get(linkEndpointId(toRaw)) || {}).center : candPoint(cellB, digitB)
        if (!a || !b) return
        const strong = link.kind === 'strong'
        const stroke = strong ? theme.accent : theme.linkWeak
        const fromId = linkEndpointId(fromRaw)
        const toId = linkEndpointId(toRaw)
        const linkKey = fromId + '-' + toId
        const excluded = new Set(allCells.map(({ cell, digit }) => cell + ':' + String(digit)))
        const obstacles = linkObstacles.filter((o) => !excluded.has(o.id))
        // Shape (续十六, 2026-12-28 14:17/14:22 user: 「竖向的链太弯曲了，稍微弯曲一点，优化一些
        // 自适应算法吧」+「横着的链怎么又没有弧度了呢？横着和竖着的链都要有一点弧度」):
        // EVERY link is drawn as a gentle arc now — horizontal, vertical and grouped alike.
        //  - same-cell / short cross-cell (<48px): outward arc (bulge 16..24) away from the
        //    cell centre, unchanged;
        //  - other cross-cell / grouped links: default gentle bow = clamp(6..10px, 5.5% of
        //    length), on the roomier side first, switching to the other side if the first
        //    bow touches an unrelated candidate; if neither gentle default is clean, the
        //    adaptive router (skewed arcs + clearance tiers, smallest bulge first) routes
        //    around the obstacle while staying as straight as possible (never crossing a
        //    digit). Straight L is only an extreme last resort when the router fails.
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
        const sameCell = !fromGroup && !toGroup && cellA === cellB
        const shortLink = sameCell || (!fromGroup && !toGroup && len < 48)
        const mx = (a.x + b.x) / 2
        const my = (a.y + b.y) / 2
        let baseNx = -(b.y - a.y) / len
        let baseNy = (b.x - a.x) / len
        let ctrlX = mx
        let ctrlY = my
        let avoid = false
        let isArc = true
        if (shortLink) {
          const posA = cellXY(cellA)
          const posB = cellXY(cellB)
          const refX = sameCell ? x0 + (posA.c + 0.5) * CELL : x0 + (posA.c + posB.c + 1) * CELL / 2
          const refY = sameCell ? y0 + (posA.r + 0.5) * CELL : y0 + (posA.r + posB.r + 1) * CELL / 2
          if ((mx - refX) * baseNx + (my - refY) * baseNy < 0) { baseNx = -baseNx; baseNy = -baseNy }
          const bulge = Math.max(16, Math.min(24, len * 0.9))
          ctrlX = mx + baseNx * bulge
          ctrlY = my + baseNy * bulge
          const basePts = linkArcPoints(a, b, ctrlX, ctrlY)
          if (obstacles.length > 0 && linkArcHits(basePts, obstacles)) {
            const route = linkFindArc(a, b, baseNx, baseNy, obstacles, 4)
            if (route) { ctrlX = route.ctrlX; ctrlY = route.ctrlY; avoid = true }
          }
        } else {
          const bow = Math.max(6, Math.min(10, len * 0.055))
          const sideOrder = linkSideOrder(a, b, baseNx, baseNy)
          let chosen = null
          for (const side of sideOrder) {
            const cx = mx + baseNx * side * 2 * bow
            const cy = my + baseNy * side * 2 * bow
            const pts = linkArcPoints(a, b, cx, cy)
            if (!linkArcInside(pts)) continue
            if (obstacles.length === 0 || !linkArcHits(pts, obstacles)) { chosen = { cx, cy }; break }
          }
          if (chosen) {
            ctrlX = chosen.cx
            ctrlY = chosen.cy
          } else {
            const route = linkFindArc(a, b, baseNx, baseNy, obstacles, 6)
            if (route) { ctrlX = route.ctrlX; ctrlY = route.ctrlY; avoid = true }
            else if (obstacles.length > 0 && linkArcHits([a, b], obstacles)) {
              // last resort when the router fails on a blocked chord: keep the gentle bow
              const side = sideOrder[0]
              ctrlX = mx + baseNx * side * 2 * bow
              ctrlY = my + baseNy * side * 2 * bow
              avoid = true
            } else {
              isArc = false
            }
          }
        }
        const d = isArc
          ? 'M' + a.x.toFixed(2) + ' ' + a.y.toFixed(2) + 'Q' + ctrlX.toFixed(2) + ' ' + ctrlY.toFixed(2) + ' ' + b.x.toFixed(2) + ' ' + b.y.toFixed(2)
          : 'M' + a.x.toFixed(2) + ' ' + a.y.toFixed(2) + 'L' + b.x.toFixed(2) + ' ' + b.y.toFixed(2)
        const pathProps = {
          key: 'link:' + linkIndex, 'data-sb-link': linkKey, 'data-sb-link-kind': strong ? 'strong' : 'weak', 'data-sb-link-from': fromId, 'data-sb-link-to': toId, 'data-sb-link-shape': isArc ? 'arc' : 'line',
          d, fill: 'none', stroke, strokeWidth: strong ? 3.2 : 2.3, strokeLinecap: 'round', strokeDasharray: strong ? undefined : '6 5', opacity: 0.94,
        }
        if (fromGroup || toGroup) {
          pathProps['data-sb-link-grouped'] = 'true'
          if (fromGroup) { pathProps['data-sb-link-from-group'] = 'true'; pathProps['data-sb-link-from-candidates'] = fromCells.map((cell) => cell + ':' + String(digitA)).join(',') }
          if (toGroup) { pathProps['data-sb-link-to-group'] = 'true'; pathProps['data-sb-link-to-candidates'] = toCells.map((cell) => cell + ':' + String(digitB)).join(',') }
        }
        if (avoid) pathProps['data-sb-link-avoid'] = 'true'
        linkLayer.push(h('path', pathProps))
        ;[[a.x, a.y], [b.x, b.y]].forEach((pt, pointIndex) => {
          linkLayer.push(h('circle', { key: 'linkdot:' + linkIndex + ':' + pointIndex, 'data-sb-link-dot': linkKey, cx: pt[0].toFixed(2), cy: pt[1].toFixed(2), r: 3.4, fill: stroke, stroke: theme.boardBg, strokeWidth: 1.2 }))
        })
      })
      // Grouped endpoint overlays (above digits, pointer-events none so candidate taps
      // still work): teal ring around every member candidate + a `组N` badge at the
      // group's top-right; a pending grouped source gets an accent frame around the group.
      linkGroupVisuals.forEach((gv) => {
        gv.memberPts.forEach((pt, memberIndex) => {
          groupOverlay.push(h('circle', {
            key: 'linkgroupring:' + gv.id + ':' + memberIndex, 'data-sb-link-group-member': gv.members[memberIndex] || '', 'data-sb-link-group-id': gv.id, 'data-sb-link-group-role': gv.role,
            cx: pt.x.toFixed(2), cy: pt.y.toFixed(2), r: 9.2, fill: 'none', stroke: linkGroupColor, strokeWidth: 1.9, pointerEvents: 'none',
          }))
        })
        const badgeText = '组' + String(gv.cells.length)
        const badgeW = Math.max(20, 8 + badgeText.length * 7)
        const badgeX = Math.max(x0 + 2, Math.min(x0 + GRID - badgeW - 2, gv.x + gv.w - badgeW))
        const badgeY = Math.max(y0 + 2, gv.y - 9)
        groupOverlay.push(h('path', {
          key: 'linkgroupbadge:' + gv.id, 'data-sb-link-group-badge': gv.id, 'data-sb-link-group-role': gv.role,
          d: alsRoundRect(badgeX, badgeY, badgeW, 14, 6), fill: linkGroupColor, stroke: theme.boardBg, strokeWidth: 1, pointerEvents: 'none',
        }))
        groupOverlay.push(h('text', {
          key: 'linkgroupbadgetext:' + gv.id, 'data-sb-link-group-badge-text': badgeText,
          x: badgeX + badgeW / 2, y: badgeY + 7.4, textAnchor: 'middle', dominantBaseline: 'central',
          fontSize: 8.6, fontWeight: 850, fill: dark ? '#0b1f1c' : '#ffffff', pointerEvents: 'none', style: { pointerEvents: 'none', userSelect: 'none' },
        }, badgeText))
        if (gv.role === 'source') {
          groupOverlay.push(h('path', {
            key: 'linkgroupsource:' + gv.id, 'data-sb-link-source': 'group:' + gv.id, 'data-sb-link-source-group': 'true',
            d: alsRoundRect(gv.x - 2.5, gv.y - 2.5, gv.w + 5, gv.h + 5, 12), fill: 'none', stroke: theme.accent, strokeWidth: 2.6, pointerEvents: 'none',
          }))
        }
      })
      // Link source marker: ring around the candidate waiting for its partner.
      const lsrc = opts.linkSource
      if (lsrc && typeof lsrc === 'object' && !isGroupLinkEndpoint(lsrc) && cellFromKey(lsrc.cell) && Number.isInteger(Number(lsrc.digit)) && Number(lsrc.digit) >= 1 && Number(lsrc.digit) <= 9) {
        const sDigit = Number(lsrc.digit)
        const sPoint = candPoint(lsrc.cell, sDigit)
        if (sPoint && model.candidates.has(lsrc.cell) && model.candidates.get(lsrc.cell).includes(sDigit)) {
          // Source ring stays above the candidate/ALS layers: a thin hollow frame AROUND
          // the chosen digit (never a fill), visible even on boxed candidates.
          groupOverlay.push(h('circle', { key: 'linksrc', 'data-sb-link-source': lsrc.cell + ':' + String(sDigit), cx: sPoint.x.toFixed(2), cy: sPoint.y.toFixed(2), r: 8.6, fill: 'none', stroke: theme.accent, strokeWidth: 2.4 }))
        }
      }
        return { layer: linkLayer, groupOverlay, sourceRing }
      })
      const candHit = typeof opts.onSelectCandidate === 'function' ? opts.onSelectCandidate : null
      const hitOff = cacheGet('hitEnabled', [candHit], () => candHit)
      const maskOut = []
      const glyphCells = []
      const hitCells = []
      for (let e = 0; e < entries.length; e += 1) {
        const entry = entries[e]
        const hlXYCell = hlXYCells.has(entry.key)
        const hlMask = hlDigit && entry.digits.indexOf(hlDigit) >= 0 ? (1 << hlDigit) : 0
        const sel = selectedSet.has(entry.key)
        const cellDeps = [entry, baseInfo, hlMask, hlXYCell, theme, dark, sel]
        maskOut.push(...cacheGet('candMask:' + entry.key, cellDeps, () => buildBoardCandidateMaskCell(entry, baseInfo, hlMask, hlXYCell, sel, theme, dark)))
        glyphCells.push(cacheGet('candGlyph:' + entry.key, cellDeps, () => buildBoardCandidateGlyphCell(entry, baseInfo, hlMask, hlXYCell, theme, dark)))
        if (hitOff) hitCells.push(cacheGet('candHit:' + entry.key, [entry, x0, y0, hitOff], () => buildBoardCandidateHitCell(entry, hitOff, x0, y0)))
      }
      const candOut = []
      for (let e = 0; e < entries.length; e += 1) {
        const gs = glyphCells[e]
        const hs = hitCells[e]
        for (let d = 0; d < gs.length; d += 1) {
          candOut.push(gs[d])
          if (hs) candOut.push(hs[d])
        }
      }
      const placedDigits = cacheGet('placedDigits', [model, theme, assumeInfo], () => {
        const out = []
      // placed digits
      const dim = { textAnchor: 'middle', dominantBaseline: 'central' }
      const assumeValueCells = []
      model.values.forEach((entry, key) => {
        const pos = cellXY(key)
        if (!pos) return
        const ink = cellInks[pos.r * 9 + pos.c]
        const userEntry = !entry.isGiven && (entry.isNew || model.variant === 'classic')
        const assumeRole = !entry.isGiven && assumeView && assumeView.active ? (assumeCells[key] || '') : ''
        if (assumeRole) {
          assumeValueCells.push({ key, pos, role: assumeRole })
          out.push(h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, 'data-sb-assume': assumeRole, 'data-sb-assume-cell': key, x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 38, fontWeight: 800, fill: assumeInk.value, stroke: ink.newStroke, strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round' }, dim), String(entry.digit)))
          return
        }
        out.push(entry.isGiven
          ? h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, 'data-sb-given': '', x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 38, fontWeight: 800, fill: ink.digit }, dim), String(entry.digit))
          : userEntry
            ? h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, ...(entry.isNew ? { 'data-sb-new': '' } : { 'data-sb-user': '' }), x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 38, fontWeight: 800, fill: ink.accent, stroke: ink.newStroke, strokeWidth: 4, paintOrder: 'stroke', strokeLinejoin: 'round' }, dim), String(entry.digit))
            : h('text', Object.assign({ key: 'value:' + key, 'data-sb-value': key, x: cellX(geo, pos.c), y: cellY(geo, pos.r), fontSize: 37, fontWeight: 700, fill: ink.digit }, dim), String(entry.digit)))
      })
      // 假/推 corner badges: 假 = the assumed cell, 推 = a fill derived inside the trial.
      assumeValueCells.forEach(({ key, pos, role }) => {
        const bx = x0 + pos.c * CELL + CELL - 21
        const by = y0 + pos.r * CELL + 4
        out.push(h('rect', { key: 'assume-badge-bg:' + key, 'data-sb-assume-badge-bg': role, x: bx, y: by, width: 17, height: 15, rx: 4.5, fill: assumeInk.badgeBg, stroke: 'none', opacity: role === 'assume' ? 1 : 0.82 }))
        out.push(h('text', { key: 'assume-badge:' + key, 'data-sb-assume-badge': role, 'data-sb-assume-cell': key, x: bx + 8.5, y: by + 8, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 9.5, fontWeight: 800, fill: assumeInk.badgeInk, style: { pointerEvents: 'none', userSelect: 'none' } }, role === 'assume' ? '假' : '推'))
      })
        return out
      })
      const alsFg = cacheGet('alsFg', [model, theme, opts.alsLayers, dark], () => {
        const out = []
        const alsLayers = normalizeAlsLayers(opts.alsLayers)
        const alsGroupOn = (gid) => alsLayers[gid] !== false
        const alsRoleOn = (key) => alsLayers[key] !== false
        const alsCandPoint = (cell, digit) => boardCandPoint(x0, y0, framed, cell, digit)
      alsList.forEach((notation, ai) => {
        if (!notation || !notation.groups) return
        const groups = notation.groups
        const rcColor = alsRoleColor('rc', dark)
        for (const rc of (Array.isArray(notation.rc) ? notation.rc : [])) {
          if (!alsRoleOn(rc.id)) continue
          for (const gid of (rc.between || [])) {
            const group = groups[gid]
            if (!group || !alsGroupOn(gid)) continue
            for (const cell of group.cells) {
              const list = model.candidates.get(cell)
              if (!list || !list.includes(rc.digit)) continue
              const pt = alsCandPoint(cell, rc.digit)
              if (!pt) continue
              const cand = cell + ':' + String(rc.digit)
              out.push(h('path', {
                key: 'als:rc:' + ai + ':' + rc.id + ':' + cand, 'data-sb-als-rc': rc.id, 'data-sb-als-rc-candidate': cand, 'data-sb-als-rc-group': gid, 'data-sb-als-notation': String(ai),
                d: alsRoundRect(pt.x - 11, pt.y - 11, 22, 22, 6), fill: rcColor, fillOpacity: dark ? 0.22 : 0.16, stroke: rcColor, strokeWidth: 2.3, strokeLinejoin: 'round',
              }))
              // solid gold X/Y badge overlapping the box's top-right corner: legible at card + sidebar sizes
              out.push(h('path', {
                key: 'als:rcbadge:' + ai + ':' + rc.id + ':' + cand, 'data-sb-als-rc-tag': rc.id, 'data-sb-als-rc-candidate': cand, 'data-sb-als-notation': String(ai),
                d: alsRoundRect(pt.x + 3.4, pt.y - 14.6, 11.6, 11.6, 3.6), fill: rcColor, stroke: theme.boardBg || '#ffffff', strokeWidth: 1.2,
              }))
              out.push(h('text', {
                key: 'als:rctag:' + ai + ':' + rc.id + ':' + cand, 'data-sb-als-rc-tag-text': rc.id, x: pt.x + 9.2, y: pt.y - 8.8, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 8.8, fontWeight: 900, fill: dark ? '#16202c' : '#ffffff', style: { pointerEvents: 'none', userSelect: 'none' },
              }, rc.id))
            }
          }
        }
        const zColor = alsRoleColor('z', dark)
        const zSet = new Set(Array.isArray(notation.z) ? notation.z : [])
        for (const gid of ['A', 'B']) {
          if (!alsRoleOn('Z')) break
          const group = groups[gid]
          if (!group || !alsGroupOn(gid)) continue
          for (const cell of group.cells) {
            const list = model.candidates.get(cell) || []
            for (const digit of list) {
              if (!zSet.has(digit)) continue
              const pt = alsCandPoint(cell, digit)
              if (!pt) continue
              const cand = cell + ':' + String(digit)
              out.push(h('path', {
                key: 'als:z:' + ai + ':' + cand, 'data-sb-als-z': String(digit), 'data-sb-als-z-candidate': cand, 'data-sb-als-z-group': gid, 'data-sb-als-notation': String(ai),
                d: alsRoundRect(pt.x - 10, pt.y - 10, 20, 20, 5.2), fill: zColor, fillOpacity: dark ? 0.24 : 0.13, stroke: zColor, strokeWidth: 2.2, strokeLinejoin: 'round',
              }))
            }
          }
        }
        const targetColor = alsRoleColor('target', dark)
        for (const target of (Array.isArray(notation.targets) ? notation.targets : [])) {
          if (!alsRoleOn('target')) break
          const pos = cellXY(target.cell)
          if (!pos) continue
          const gx = x0 + pos.c * CELL
          const gy = y0 + pos.r * CELL
          out.push(h('path', {
            key: 'als:target:' + ai + ':' + target.cell, 'data-sb-als-target': target.cell, 'data-sb-als-notation': String(ai),
            d: alsRoundRect(gx + 2, gy + 2, CELL - 4, CELL - 4, 8), fill: targetColor, fillOpacity: dark ? 0.14 : 0.07, stroke: targetColor, strokeWidth: 3, strokeLinejoin: 'round',
          }))
          for (const digit of (target.digits || [])) {
            const pt = alsCandPoint(target.cell, digit)
            if (!pt) continue
            const list = model.candidates.get(target.cell) || []
            const present = list.includes(digit)
            const outerKey = 'als:targetdigit:' + ai + ':' + target.cell + ':' + digit
            out.push(h('path', {
              key: outerKey, 'data-sb-als-target-digit': String(digit), 'data-sb-als-target-state': present ? 'present' : 'ghost', 'data-sb-als-target-cell': target.cell, 'data-sb-als-notation': String(ai),
              d: alsRoundRect(pt.x - 10, pt.y - 10, 20, 20, 5.2),
              fill: targetColor, fillOpacity: present ? (dark ? 0.30 : 0.22) : (dark ? 0.10 : 0.06), stroke: targetColor, strokeWidth: present ? 2.6 : 2.1,
              strokeDasharray: present ? undefined : '3.5 2.5', strokeLinejoin: 'round',
            }))
            if (present) {
              out.push(h('text', {
                key: 'als:targetglyph:' + ai + ':' + target.cell + ':' + digit, 'data-sb-als-target-glyph': String(digit), x: pt.x, y: pt.y, textAnchor: 'middle', dominantBaseline: 'central',
                fontSize: 16, fontWeight: 900, fill: targetColor, style: { pointerEvents: 'none', userSelect: 'none' },
              }, String(digit)))
            } else {
              out.push(h('text', {
                key: 'als:targetghost:' + ai + ':' + target.cell + ':' + digit, 'data-sb-als-target-ghost': String(digit), x: pt.x, y: pt.y, textAnchor: 'middle', dominantBaseline: 'central',
                fontSize: 15, fontWeight: 800, fill: targetColor, opacity: dark ? 0.78 : 0.68, style: { pointerEvents: 'none', userSelect: 'none' },
              }, String(digit)))
            }
            out.push(h('line', {
              key: 'als:targetstrike:' + ai + ':' + target.cell + ':' + digit, 'data-sb-als-target-strike': target.cell + ':' + digit,
              x1: pt.x - 5.8, y1: pt.y - 5.8, x2: pt.x + 5.8, y2: pt.y + 5.8, stroke: targetColor, strokeWidth: present ? 2.6 : 2.2, strokeLinecap: 'round', opacity: present ? 0.95 : 0.72,
            }))
          }
        }
      })
        return out
      })
      const rings = cacheGet('rings', [model, hlInfo, theme, dark], () => {
        const out = []
      // XY cells also get the crisp accent ring so the bivalue pattern stands out.
      hlXYCells.forEach((cell) => {
        const pos = cellXY(cell)
        if (!pos) return
        out.push(h('path', {
          key: 'hlxyring:' + cell, 'data-sb-highlight-ring': cell, 'data-sb-highlight-xy': 'true',
          d: 'M' + (x0 + pos.c * CELL + 2) + ' ' + (y0 + pos.r * CELL + 2) + 'h' + (CELL - 4) + 'v' + (CELL - 4) + 'h' + (-(CELL - 4)) + 'Z',
          fill: 'none', stroke: theme.accent, strokeWidth: 2.8, strokeLinejoin: 'round',
        }))
      })

      // Highlight-digit values also get a crisp accent ring above candidates.
      hlValueCells.forEach((cell) => {
        const pos = cellXY(cell)
        if (!pos) return
        out.push(h('path', {
          key: 'hlring:' + cell, 'data-sb-highlight-ring': cell, 'data-sb-highlight-digit': String(hlDigit),
          d: 'M' + (x0 + pos.c * CELL + 2) + ' ' + (y0 + pos.r * CELL + 2) + 'h' + (CELL - 4) + 'v' + (CELL - 4) + 'h' + (-(CELL - 4)) + 'Z',
          fill: 'none', stroke: theme.accent, strokeWidth: 2.8, strokeLinejoin: 'round',
        }))
      })
        return out
      })
      const assumeContraOut = cacheGet('assumeContra', [model, assumeInfo, theme, dark], () => {
        const out = []
      // 假设矛盾: red rings on the conflicting cells (duplicate pair / empty-candidate cell /
      // the empty cells of a unit that has no place for a digit). Dashed for unit-level 无处放.
      if (assumeContra && Array.isArray(assumeContra.cells)) {
        assumeContra.cells.forEach((cell, ci) => {
          const pos = cellXY(cell)
          if (!pos) return
          const dashed = assumeContra.kind === 'no-place'
          out.push(h('rect', {
            key: 'assume-contra:' + cell + ':' + String(ci), 'data-sb-assume-contradiction': assumeContra.kind || 'true', 'data-sb-assume-contradiction-cell': cell,
            x: x0 + pos.c * CELL + 2.5, y: y0 + pos.r * CELL + 2.5, width: CELL - 5, height: CELL - 5, rx: 8,
            fill: dashed ? 'none' : assumeInk.dangerBg, stroke: assumeInk.danger, strokeWidth: 3.2, strokeDasharray: dashed ? '6 4' : undefined,
          }))
        })
      }
        return out
      })
      const contradictionsOut = cacheGet('contradictions', [model, baseInfo, theme, dark], () => {
        const out = []
      if (contradictionList.length) {
        const danger = dark ? '#f87171' : '#dc2626'
        const dangerBg = dark ? 'rgba(248,113,113,.22)' : 'rgba(220,38,38,.16)'
        contradictionList.forEach((item) => {
          const pos = cellXY(item.cell)
          if (!pos) return
          const gx = x0 + pos.c * CELL
          const gy = y0 + pos.r * CELL
          out.push(h('path', {
            key: 'contradiction:' + item.cell, 'data-sb-contradiction': item.kind, 'data-sb-contradiction-cell': item.cell,
            d: alsRoundRect(gx + 2.4, gy + 2.4, CELL - 4.8, CELL - 4.8, 8),
            fill: dangerBg, stroke: danger, strokeWidth: 3.2, strokeLinejoin: 'round',
          }))
        })
      }
        return out
      })
      const cluesOutline = cacheGet('cluesOutline', [model, theme], () => {
        const out = []
      renderClues(model, geo, out, theme)
      out.push(h('rect', { key: 'outline', x: x0, y: y0, width: GRID, height: GRID, fill: 'none', stroke: theme.outline, strokeWidth: 3 }))
        return out
      })
      // Peer tint removed (2026-12-27 晚（续四）): user feedback — the soft grey fill on
      // the selected cell's row / column / box (chaos: row / column / same-colour group)
      // made the whole board feel cluttered; they focus on the SAME-DIGIT highlight
      // instead. No [data-sb-peer] rects are drawn any more; the selection rects, merged
      // outline and highlight tints (same-digit / XY) are unchanged. `theme.peerFill` is gone.
      // 续二十 (2026-12-28 20:22 user): Selected UI = blue border only, NO pale-blue background
      // (light blue is reserved for highlight / other places). The per-cell rects stay in the DOM
      // (data-sb-selection-cell is the selection contract) but are transparent; the merged
      // outline path paints the blue border (accent, 3.2px) ON TOP of the cell's own background
      // (plain or highlight pale blue — highlightTints already painted the pale blue).
      const selection = cacheGet('selection', [model, theme, selectedList], () => {
        const out = []
      selectedList.forEach((cell, i) => {
        const idx = cellIndexOf(cell)
        if (idx < 0) return
        const r = Math.floor(idx / 9)
        const c = idx % 9
        const primary = i === selectedList.length - 1
        out.push(h('rect', { key: 'selection:' + cell, 'data-sb-selection': '', 'data-sb-selection-cell': cell, 'data-sb-selection-primary': primary ? '' : undefined, x: x0 + c * CELL + 1.5, y: y0 + r * CELL + 1.5, width: CELL - 3, height: CELL - 3, rx: 5, fill: 'none', stroke: 'none' }))
      })
        const outline = selectionOutlinePath(selectedList, x0, y0)
        if (outline) out.push(h('path', { key: 'selOutline', 'data-sb-selection-outline': '', d: outline, fill: 'none', stroke: theme.accent, strokeWidth: 3.2, strokeLinecap: 'round', strokeLinejoin: 'round', style: { pointerEvents: 'none' } }))
        return out
      })
      // 续十八→续二十: transient view-only marks — only the selected candidate plates
      // (candidate multi-select for a logic tool). 续二十 (2026-12-28 20:29 user): the old
      // pattern-cell frames (「蓝框框好多格子圈出来…还去不掉」) are GONE — the tool judges the
      // selected combination and never circles pattern cells. Never persisted / never in stateId.
      const toolOut = cacheGet('toolLayer', [model, opts.toolCands, theme, dark], () => {
        const out = []
        const selKeys = Array.isArray(opts.toolCands) ? opts.toolCands : []
        selKeys.forEach((key) => {
          const parts = String(key).split(':')
          const cell = parts[0]
          const digit = Number(parts[1])
          if (!cell || !Number.isInteger(digit)) return
          const pt = boardCandPoint(x0, y0, framed, cell, digit)
          if (!pt) return
          out.push(h('path', {
            key: 'toolcand:' + key, 'data-sb-tool-cand': key,
            d: alsRoundRect(pt.x - 10.5, pt.y - 10.5, 21, 21, 5.6),
            fill: dark ? 'rgba(134,193,255,.22)' : 'rgba(11,79,189,.14)', stroke: dark ? '#86c1ff' : '#0b4fbd', strokeWidth: 2.2, strokeLinejoin: 'round',
          }))
        })
        return out
      })
      // 续三十七：逻辑工具预览层（数链画出的链已在 links 层；这里画模式格、待删候选红框/红线、
      // 未标记目标的幽灵删除线、待填格绿框；全部 pointer-events none、不写入 editor/快照/stateId）。
      const logicPreviewInfo = cacheGet('logicPreview', [opts.logicPreview, baseInfo, theme, dark], () => {
        const lp = opts.logicPreview && typeof opts.logicPreview === 'object' ? opts.logicPreview : null
        if (!lp) return { bg: [], fg: [] }
        const bg = []
        const fg = []
        const amber = dark ? '#fbbf24' : '#b45309'
        const amberFill = dark ? 'rgba(251,191,36,.13)' : 'rgba(180,83,9,.09)'
        const elimRed = dark ? '#f87171' : '#dc2626'
        const elimFill = dark ? 'rgba(248,113,113,.20)' : 'rgba(220,38,38,.12)'
        const green = dark ? '#86efac' : '#15803d'
        const greenFill = dark ? 'rgba(134,239,172,.14)' : 'rgba(21,128,61,.09)'
        for (const cell of (Array.isArray(lp.patternCells) ? lp.patternCells : [])) {
          const pos = cellXY(cell); if (!pos) continue
          bg.push(h('path', {
            key: 'logicpat:' + cell, 'data-sb-logic-pattern-cell': cell,
            d: alsRoundRect(x0 + pos.c * CELL + 3.2, y0 + pos.r * CELL + 3.2, CELL - 6.4, CELL - 6.4, 9),
            fill: amberFill, stroke: amber, strokeWidth: 2.2, strokeLinejoin: 'round', opacity: 0.95, style: { pointerEvents: 'none' },
          }))
        }
        for (const pl of (Array.isArray(lp.placements) ? lp.placements : [])) {
          const pos = cellXY(pl.cell); if (!pos) continue
          const px = x0 + pos.c * CELL; const py = y0 + pos.r * CELL
          bg.push(h('path', {
            key: 'logicplace:' + pl.cell, 'data-sb-logic-place': pl.cell + '=' + String(pl.digit),
            d: alsRoundRect(px + 3.2, py + 3.2, CELL - 6.4, CELL - 6.4, 9),
            fill: greenFill, stroke: green, strokeWidth: 2.4, strokeLinejoin: 'round', style: { pointerEvents: 'none' },
          }))
          fg.push(h('text', {
            key: 'logicplace:digit:' + pl.cell, 'data-sb-logic-place-digit': pl.cell + '=' + String(pl.digit),
            x: px + CELL / 2, y: py + CELL / 2 + 1, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 30, fontWeight: 900,
            fill: green, opacity: 0.9, style: { pointerEvents: 'none', userSelect: 'none' },
          }, String(pl.digit)))
        }
        for (const e of (Array.isArray(lp.eliminations) ? lp.eliminations : [])) {
          const cell = String(e.cell || ''); const digit = Number(e.digit)
          if (!cell || !Number.isInteger(digit)) continue
          const pt = boardCandPoint(x0, y0, framed, cell, digit)
          if (!pt) continue
          const key = cell + ':' + digit
          const entry = entries.find((it) => it.key === cell)
          const present = Boolean(entry && entry.digits.indexOf(digit) >= 0)
          fg.push(h('path', {
            key: 'logicelim:box:' + key, 'data-sb-logic-elim': key, 'data-sb-logic-elim-state': present ? 'present' : 'ghost',
            d: alsRoundRect(pt.x - 9.6, pt.y - 9.6, 19.2, 19.2, 5.6),
            fill: elimFill, stroke: elimRed, strokeWidth: present ? 2.2 : 1.7, strokeDasharray: present ? undefined : '3 2', strokeLinejoin: 'round',
            style: { pointerEvents: 'none' },
          }))
          fg.push(h('line', {
            key: 'logicelim:strike:' + key, 'data-sb-logic-elim-strike': key,
            x1: pt.x - 7.2, y1: pt.y + 6.4, x2: pt.x + 7.2, y2: pt.y - 6.4,
            stroke: elimRed, strokeWidth: 2.1, strokeLinecap: 'round', style: { pointerEvents: 'none' },
          }))
          if (!present) {
            fg.push(h('text', {
              key: 'logicelim:ghost:' + key, 'data-sb-logic-elim-ghost': key,
              x: pt.x, y: pt.y, textAnchor: 'middle', dominantBaseline: 'central', fontSize: 14.5, fontWeight: 800,
              fill: elimRed, opacity: 0.92, style: { pointerEvents: 'none', userSelect: 'none' },
            }, String(digit)))
          }
        }
        return { bg, fg }
      })
      const overlay = [
        ...assumeTints,
        ...highlightTints,
        ...baseLayer,
        ...logicPreviewInfo.bg,
        ...alsBg,
        ...candBoxes,
        ...linkParts.layer,
        ...maskOut,
        ...placedDigits,
        ...candOut,
        ...alsFg,
        ...logicPreviewInfo.fg,
        ...linkParts.groupOverlay,
        ...linkParts.sourceRing,
        ...rings,
        ...assumeContraOut,
        ...contradictionsOut,
        ...cluesOutline,
        ...selection,
        ...toolOut,
      ]
      return h('svg', {
        viewBox: '0 0 ' + geo.width + ' ' + geo.height, width: '100%', height: fit ? '100%' : undefined,
        preserveAspectRatio: fit ? 'xMidYMid meet' : undefined, role: 'img', 'aria-label': label, 'data-sb-svg': '',
        style: { display: 'block', width: '100%', height: fit ? '100%' : 'auto', fontFamily: 'inherit', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' },
        onContextMenu: (event) => { try { event.preventDefault() } catch { /* ignore */ } },
      // 续十四 (2026-12-28 下午 user: 「鼠标在格子上，hover内容没啥意义，还挡住了盘面，请去掉hover内容」):
      // NO <title> child in the board SVG — the native browser tooltip popped up on every cell
      // hover and covered the grid. `role="img"` + `aria-label={label}` still expose the same
      // accessible name to screen readers / tests without any pointer hover tooltip.
      }, h('g', { key: 'cells' }, cells), h('g', { key: 'overlay', pointerEvents: 'none' }, overlay))
    }
