    /* ===== src/30-annotations.js — annotation layers: links · candColors · ALS · assumptions · twoNets · biLocal ===== */
    /** Normalise one link endpoint: single {cell,digit} or grouped {cells:[...],digit} (2+ same-digit candidates). */
    function normalizeLinkEndpoint(end) {
      if (!end || typeof end !== 'object') return null
      const digit = Number(end.digit)
      if (!Number.isInteger(digit) || digit < 1 || digit > 9) return null
      if (Array.isArray(end.cells)) {
        const seen = new Set()
        const cells = []
        end.cells.forEach((raw) => {
          if (typeof raw !== 'string') return
          const cell = raw.trim()
          if (!cellFromKey(cell) || seen.has(cell)) return
          seen.add(cell)
          cells.push(cell)
        })
        cells.sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
        if (cells.length < 2) return null
        return { cells, digit }
      }
      if (typeof end.cell === 'string' && cellFromKey(end.cell)) return { cell: end.cell, digit }
      return null
    }

    function isGroupLinkEndpoint(end) {
      return Boolean(end && Array.isArray(end.cells) && end.cells.length >= 1)
    }

    function linkEndpointCells(end) {
      if (isGroupLinkEndpoint(end)) return end.cells.slice()
      return end && typeof end.cell === 'string' ? [end.cell] : []
    }

    function linkEndpointCandidates(end) {
      const digit = Number(end && end.digit)
      return linkEndpointCells(end).map((cell) => ({ cell, digit }))
    }

    /** Human-readable endpoint label: single `r1c4:3`; group `组3@r1c4+r1c5` (same-digit group node). */
    function linkEndpointLabel(end) {
      const digit = Number(end && end.digit)
      if (isGroupLinkEndpoint(end)) return '组' + String(digit) + '@' + linkEndpointCells(end).join('+')
      return linkEndpointCells(end)[0] + ':' + String(digit)
    }

    function linkEndpointId(end) {
      if (isGroupLinkEndpoint(end)) return linkEndpointCells(end).join('+') + ':' + String(Number(end && end.digit))
      return String(end && end.cell) + ':' + String(Number(end && end.digit))
    }

    function linkSameEndpoint(a, b) {
      return linkEndpointId(a) === linkEndpointId(b)
    }

    function linkPairKey(a, b) {
      const ia = linkEndpointId(a)
      const ib = linkEndpointId(b)
      return ia < ib ? ia + '|' + ib : ib + '|' + ia
    }

    function cloneLinkEndpoint(end) {
      if (isGroupLinkEndpoint(end)) return { cells: end.cells.slice(), digit: end.digit }
      return { cell: end && end.cell, digit: end && end.digit }
    }

    function cloneLinks(links) {
      return (Array.isArray(links) ? links : []).map((link) => ({ from: cloneLinkEndpoint(link.from), to: cloneLinkEndpoint(link.to), kind: link.kind }))
    }

    /** Normalise link annotations: [{from,to,kind:'strong'|'weak'}]; endpoints may be single candidates or same-digit groups. */
    function normalizeEditorLinks(raw) {
      if (!Array.isArray(raw)) return []
      const out = []
      const seen = new Set()
      raw.forEach((item) => {
        if (!item || typeof item !== 'object') return
        const from = normalizeLinkEndpoint(item.from)
        const to = normalizeLinkEndpoint(item.to)
        if (!from || !to) return
        const fromGroup = isGroupLinkEndpoint(from)
        const toGroup = isGroupLinkEndpoint(to)
        if (fromGroup || toGroup) {
          // Grouped endpoints (Grouped X-Chain / 超X链): always same digit; the two
          // endpoints are disjoint sets of cells (a candidate cannot sit on both ends).
          if (Number(from.digit) !== Number(to.digit)) return
          if (fromGroup && toGroup) {
            const overlap = from.cells.some((cell) => to.cells.includes(cell))
            if (overlap) return
          } else {
            const single = fromGroup ? to : from
            const group = fromGroup ? from : to
            if (group.cells.includes(single.cell)) return
          }
        } else if (from.cell === to.cell) {
          if (from.digit === to.digit) return
        } else if (from.digit !== to.digit) return
        const kind = item.kind === 'strong' ? 'strong' : item.kind === 'weak' ? 'weak' : ''
        if (!kind) return
        const key = linkPairKey(from, to)
        if (seen.has(key)) return
        seen.add(key)
        out.push({ from, to, kind })
      })
      return out.slice(0, 240)
    }

    /** Candidate colours: { cell: { digit: colourName } }; names come from the card's colour palette. */
    function normalizeCandColors(raw, validNames) {
      const out = {}
      if (!isPlainObject(raw)) return out
      const allowed = validNames && typeof validNames.has === 'function' ? validNames : null
      Object.keys(raw).sort().forEach((cell) => {
        if (!cellFromKey(cell)) return
        const entry = raw[cell]
        if (!isPlainObject(entry)) return
        const clean = {}
        Object.keys(entry).forEach((key) => {
          const digit = Number(key)
          const name = entry[key]
          if (!Number.isInteger(digit) || digit < 1 || digit > 9 || typeof name !== 'string' || name === '') return
          // 'white' is the special candidate colour that renders as a white background
          // box behind the candidate glyph (双值格 / bi-local colouring); always allowed.
          if (name !== 'white' && allowed && !allowed.has(name)) return
          clean[String(digit)] = name
        })
        if (Object.keys(clean).length > 0) out[cell] = clean
      })
      return out
    }

    function cloneCandColors(map) {
      const out = {}
      if (!isPlainObject(map)) return out
      Object.keys(map).sort().forEach((cell) => {
        const entry = map[cell]
        if (!isPlainObject(entry)) return
        const clean = {}
        Object.keys(entry).sort().forEach((digit) => { clean[String(digit)] = entry[digit] })
        if (Object.keys(clean).length > 0) out[cell] = clean
      })
      return out
    }

    /** A role colour for the ALS notation layer (light/dark variants). */
    function alsRoleColor(role, dark) {
      const pair = ALS_STYLE[role] || ALS_STYLE.target
      return pair[dark ? 1 : 0]
    }

    /** Row-major unique valid cell names. */
    function alsSortedCells(raw) {
      return [...new Set((Array.isArray(raw) ? raw : []).filter(cellFromKey))].sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
    }

    /** Unique valid digits 1..9, ascending. */
    function alsSortedDigits(raw) {
      return [...new Set((Array.isArray(raw) ? raw : []).map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 9))].sort((a, b) => a - b)
    }

    /**
     * Compact cell list in the HoDoKu style: same row -> `r4c1468` (r4c1,r4c4,r4c6,r4c8);
     * same column -> `r135689c3`; otherwise a comma-separated `rNcM` list.
     */
    function compactCells(cells) {
      const list = alsSortedCells(cells)
      if (list.length === 0) return ''
      const parsed = list.map((cell) => { const m = /^r([1-9])c([1-9])$/.exec(cell); return m ? { r: m[1], c: m[2] } : null })
      if (parsed.every((p) => p && p.r === parsed[0].r)) return 'r' + parsed[0].r + 'c' + parsed.map((p) => p.c).join('')
      if (parsed.every((p) => p && p.c === parsed[0].c)) return 'r' + parsed.map((p) => p.r).join('') + 'c' + parsed[0].c
      return list.join(',')
    }

    /** Normalise/validate the `als` annotation layer (tolerant: invalid notations are dropped). */
    function normalizeEditorAls(raw) {
      const list = Array.isArray(raw) ? raw : (isPlainObject(raw) ? [raw] : [])
      const out = []
      for (const item of list) {
        if (out.length >= ALS_MAX_NOTATIONS) break
        if (!isPlainObject(item) || (item.type !== undefined && item.type !== 'als-xy-wing')) continue
        const groupsRaw = item.groups
        if (!isPlainObject(groupsRaw)) continue
        const groups = {}
        let ok = true
        for (const gid of ALS_GROUP_IDS) {
          const g = groupsRaw[gid]
          if (!isPlainObject(g)) { ok = false; break }
          const cells = alsSortedCells(g.cells)
          const digits = alsSortedDigits(g.digits)
          // an ALS has N cells and N+1 candidates
          if (cells.length === 0 || digits.length !== cells.length + 1) { ok = false; break }
          groups[gid] = { cells, digits }
        }
        if (!ok) continue
        const used = new Set()
        let overlap = false
        for (const gid of ALS_GROUP_IDS) for (const cell of groups[gid].cells) { if (used.has(cell)) overlap = true; used.add(cell) }
        if (overlap) continue
        const rc = []
        for (const r of (Array.isArray(item.rc) ? item.rc : [])) {
          if (!isPlainObject(r)) continue
          const id = String(r.id || '')
          if (id !== 'X' && id !== 'Y') continue
          const digit = Number(r.digit)
          if (!Number.isInteger(digit) || digit < 1 || digit > 9) continue
          const wing = id === 'X' ? 'A' : 'B'
          const between = Array.isArray(r.between) && r.between.length === 2 ? r.between.map(String).sort().join('') : wing + 'C'
          if (between !== wing + 'C') continue
          if (!groups[wing].digits.includes(digit) || !groups.C.digits.includes(digit)) continue
          rc.push({ id, digit, between: [wing, 'C'] })
        }
        rc.sort((a, b) => (a.id === b.id ? 0 : a.id === 'X' ? -1 : 1))
        if (rc.length !== 2 || rc[0].id !== 'X' || rc[1].id !== 'Y' || rc[0].digit === rc[1].digit) continue
        const z = alsSortedDigits(item.z)
        if (z.length === 0) continue
        if (z.some((d) => !groups.A.digits.includes(d) || !groups.B.digits.includes(d) || d === rc[0].digit || d === rc[1].digit)) continue
        const targetMap = new Map()
        for (const t of (Array.isArray(item.targets) ? item.targets : [])) {
          if (!isPlainObject(t) || !cellFromKey(t.cell) || used.has(t.cell)) continue
          const digits = alsSortedDigits(t.digits)
          if (digits.length === 0 || digits.some((d) => !z.includes(d))) continue
          const merged = targetMap.has(t.cell) ? [...new Set([...targetMap.get(t.cell), ...digits])].sort((a, b) => a - b) : digits
          targetMap.set(t.cell, merged)
        }
        const targets = [...targetMap.entries()].map(([cell, digits]) => ({ cell, digits })).sort((a, b) => cellIndexOf(a.cell) - cellIndexOf(b.cell))
        if (targets.length === 0) continue
        out.push({ type: 'als-xy-wing', groups, rc, z, targets })
      }
      return out
    }

    function cloneAls(list) {
      return JSON.parse(JSON.stringify(normalizeEditorAls(list)))
    }

    // ---- ALS XY-Wing builder (three cell groups → auto-complete rest) ----------
    // The user only specifies A/B/C cell groups. Everything else is derived from the
    // current candidates: each group's digits = union of its cells' candidates (must
    // be N+1 = an ALS); X (A–C) / Y (B–C) = restricted commons (a digit common to both
    // groups whose every occurrence in one group sees every occurrence in the other);
    // Z = common A∩B digits (excluding X/Y) with at least one target cell; a target
    // cell is empty, outside A/B, has the Z candidate and sees every A/B occurrence.
    function alsBuildGroupInfo(editor, rawCells) {
      const values = (editor && editor.values) || {}
      const candidates = (editor && editor.candidates) || {}
      const cells = []
      const seen = new Set()
      for (const raw of (Array.isArray(rawCells) ? rawCells : [])) {
        if (typeof raw !== 'string' || !/^r[1-9]c[1-9]$/.test(raw) || seen.has(raw)) continue
        seen.add(raw)
        cells.push(raw)
      }
      cells.sort(cellIndexOf)
      const union = new Set()
      let filled = false
      let missing = false
      for (const cell of cells) {
        if (values[cell] !== undefined) filled = true
        const list = Array.isArray(candidates[cell]) ? candidates[cell] : []
        if (list.length === 0) missing = true
        for (const d of list) if (Number.isInteger(d) && d >= 1 && d <= 9) union.add(d)
      }
      const digits = [...union].sort((a, b) => a - b)
      return {
        cells, digits, count: cells.length, candidateCount: digits.length,
        valid: cells.length > 0 && !filled && !missing && digits.length === cells.length + 1,
        filled, missing,
      }
    }

    function alsBuildPeerCells(a, b) {
      if (a === b) return true
      const ma = /^r([1-9])c([1-9])$/.exec(String(a))
      const mb = /^r([1-9])c([1-9])$/.exec(String(b))
      if (!ma || !mb) return false
      const r1 = Number(ma[1]), c1 = Number(ma[2]), r2 = Number(mb[1]), c2 = Number(mb[2])
      if (r1 === r2 || c1 === c2) return true
      return Math.floor((r1 - 1) / 3) === Math.floor((r2 - 1) / 3) && Math.floor((c1 - 1) / 3) === Math.floor((c2 - 1) / 3)
    }

    /** Derive a complete ALS XY-Wing notation from A/B/C cell groups. */
    function buildAlsXyWing(editor, rawGroups) {
      const src = rawGroups && rawGroups.groups && typeof rawGroups.groups === 'object' ? rawGroups.groups : (rawGroups || {})
      const info = {}
      const groups = {}
      for (const gid of ALS_GROUP_IDS) {
        info[gid] = alsBuildGroupInfo(editor, src[gid])
        const g = info[gid]
        if (g.count === 0) return { ok: false, message: '请先为 ' + gid + ' 组选格（点「' + gid + ' 组」后点击盘面空格）' }
        if (g.filled) return { ok: false, message: gid + ' 组含已填/给定格；ALS 组只能由空格组成' }
        if (g.missing) return { ok: false, message: gid + ' 组含没有候选标记的格；请先补齐候选或换格' }
        if (!g.valid) return { ok: false, message: gid + ' 组不是 ALS：' + g.count + ' 格共 ' + g.candidateCount + ' 个候选（需要 N+1 = ' + (g.count + 1) + ' 个候选）' }
        groups[gid] = { cells: g.cells, digits: g.digits }
      }
      const owner = new Map()
      for (const gid of ALS_GROUP_IDS) for (const cell of groups[gid].cells) {
        if (owner.has(cell)) return { ok: false, message: owner.get(cell) + ' 组与 ' + gid + ' 组在 ' + cell + ' 重叠；三组必须互不重叠' }
        owner.set(cell, gid)
      }
      const candidates = (editor && editor.candidates) || {}
      const occ = (gid, digit) => groups[gid].cells.filter((cell) => (candidates[cell] || []).includes(digit))
      const common = (g1, g2) => groups[g1].digits.filter((d) => groups[g2].digits.includes(d))
      const restricted = (g1, g2, digit) => {
        const a = occ(g1, digit)
        const b = occ(g2, digit)
        return a.length > 0 && b.length > 0 && a.every((ca) => b.every((cb) => alsBuildPeerCells(ca, cb)))
      }
      const xs = common('A', 'C').filter((d) => restricted('A', 'C', d))
      const ys = common('B', 'C').filter((d) => restricted('B', 'C', d))
      if (xs.length === 0) return { ok: false, message: 'A–C 之间没有受限公共候选 X：需要某个数字同时出现在 A、C，且一组里的每一处都与另一组的每一处互见（同行/列/宫）' }
      if (ys.length === 0) return { ok: false, message: 'B–C 之间没有受限公共候选 Y：需要某个数字同时出现在 B、C，且一组里的每一处都与另一组的每一处互见（同行/列/宫）' }
      const pairs = []
      for (const x of xs) for (const y of ys) if (x !== y) pairs.push({ x, y })
      if (pairs.length === 0) return { ok: false, message: 'A–C 与 B–C 的受限公共候选只有同一个数字 ' + String(xs[0]) + '；X 与 Y 必须是不同数字' }
      const ab = new Set([...groups.A.cells, ...groups.B.cells])
      const values = (editor && editor.values) || {}
      const allCells = []
      for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) allCells.push('r' + String(r) + 'c' + String(c))
      const combos = []
      const zSeen = new Set()
      for (const pair of pairs) {
        const zAll = common('A', 'B').filter((d) => d !== pair.x && d !== pair.y)
        for (const d of zAll) zSeen.add(d)
        const targetMap = new Map()
        const z = []
        for (const d of zAll) {
          const occA = occ('A', d)
          const occB = occ('B', d)
          if (!occA.length || !occB.length) continue
          const targets = allCells.filter((cell) => {
            if (ab.has(cell) || values[cell] !== undefined) return false
            if (!(candidates[cell] || []).includes(d)) return false
            return occA.every((o) => alsBuildPeerCells(cell, o)) && occB.every((o) => alsBuildPeerCells(cell, o))
          })
          if (!targets.length) continue
          z.push(d)
          for (const cell of targets) {
            if (!targetMap.has(cell)) targetMap.set(cell, [])
            if (!targetMap.get(cell).includes(d)) targetMap.get(cell).push(d)
          }
        }
        if (!z.length || targetMap.size === 0) continue
        const targets = [...targetMap.entries()].map(([cell, digits]) => ({ cell, digits: digits.slice().sort((a, b) => a - b) })).sort((a, b) => cellIndexOf(a.cell) - cellIndexOf(b.cell))
        const eliminations = targets.reduce((sum, t) => sum + t.digits.length, 0)
        combos.push({ x: pair.x, y: pair.y, z: z.slice().sort((a, b) => a - b), targets, eliminations })
      }
      if (combos.length === 0) {
        const zTxt = [...zSeen].sort((a, b) => a - b).map(String).join(',')
        return { ok: false, message: '没有可删的目标候选：A∩B 去掉 X/Y 后的公共候选' + (zTxt ? '（' + zTxt + '）' : '') + '需要在 A/B 之外找到目标格——该格已有该候选，并且看见 A、B 中该数字的全部出现处' }
      }
      combos.sort((a, b) => b.eliminations - a.eliminations || a.x - b.x || a.y - b.y)
      const best = combos[0]
      return {
        ok: true,
        notation: {
          type: 'als-xy-wing',
          groups: { A: groups.A, B: groups.B, C: groups.C },
          rc: [{ id: 'X', digit: best.x, between: ['A', 'C'] }, { id: 'Y', digit: best.y, between: ['B', 'C'] }],
          z: best.z,
          targets: best.targets,
        },
        combos: combos.length,
        xCandidates: xs,
        yCandidates: ys,
        eliminations: best.eliminations,
      }
    }

    // ---- 续三十（2026-12-29 13:38 user「ALS 工具能重构一下…按照用户选的候选数或者候选格子来推断
    // A B C 分别是什么，不要再手动改了」）: infer A/B/C automatically from the selection.
    // The user selects the cells (or candidates) of the ALS XY-Wing — all A/B/C group cells, optionally
    // plus target cells/candidates. We enumerate ALS groups (N cells, N+1 digits) inside the selected
    // cells, try partitions into disjoint A/B/C, derive X/Y/Z/targets via buildAlsXyWing and pick the
    // pattern that covers the selection best (more eliminations first). No manual group picking.
    const ALS_INFER_MAX_GROUP = 6
    function alsInferCombinations(arr, k, start, cur, out) {
      if (cur.length === k) { out.push(cur.slice()); return }
      for (let i = start; i < arr.length; i += 1) {
        cur.push(arr[i])
        alsInferCombinations(arr, k, i + 1, cur, out)
        cur.pop()
      }
    }
    function alsInferGroups(editor, pool, maxSize) {
      // ALS groups used by inferAlsXyWing: any cells must all lie inside one unit (row/col/box)
      // — the common ALS XY-Wing shapes (A row, B column, C row, …; the classic fixtures) — plus
      // small (≤3 cells) arbitrary ALS groups inside the selection for irregular cases. This keeps
      // inference fast (a few ms) while covering the patterns users actually select.
      const values = (editor && editor.values) || {}
      const candidates = (editor && editor.candidates) || {}
      const cells = pool.filter((c) => values[c] === undefined && Array.isArray(candidates[c]) && candidates[c].length > 0)
      const limit = Math.max(1, Math.min(maxSize || ALS_INFER_MAX_GROUP, 6))
      const seen = new Set()
      const out = []
      const addGroup = (combo) => {
        let mask = 0
        for (const cell of combo) {
          for (const d of candidates[cell]) {
            if (!Number.isInteger(d) || d < 1 || d > 9) return
            mask |= 1 << (d - 1)
          }
        }
        let bits = 0
        for (let d = 1; d <= 9; d += 1) if (mask & (1 << (d - 1))) bits += 1
        if (bits !== combo.length + 1) return
        const key = combo.slice().sort(cellIndexOf).join(',')
        if (seen.has(key)) return
        seen.add(key)
        const digits = []
        for (let d = 1; d <= 9; d += 1) if (mask & (1 << (d - 1))) digits.push(d)
        out.push({ cells: key.split(','), digits, occ: null })
      }
      const units = new Map()
      for (const cell of cells) {
        const m = /^r([1-9])c([1-9])$/.exec(cell)
        if (!m) continue
        const r = Number(m[1]), c = Number(m[2])
        const keys = ['r' + r, 'c' + c, 'b' + Math.floor((r - 1) / 3) + Math.floor((c - 1) / 3)]
        for (const k of keys) {
          if (!units.has(k)) units.set(k, [])
          units.get(k).push(cell)
        }
      }
      for (const unitCells of units.values()) {
        unitCells.sort(cellIndexOf)
        const maxK = Math.min(limit, unitCells.length)
        for (let k = 1; k <= maxK; k += 1) {
          const combos = []
          alsInferCombinations(unitCells, k, 0, [], combos)
          for (const combo of combos) addGroup(combo)
        }
      }
      // small irregular groups (any cells, ≤3) inside the selection
      const smallLimit = Math.min(3, cells.length)
      for (let k = 1; k <= smallLimit; k += 1) {
        const combos = []
        alsInferCombinations(cells, k, 0, [], combos)
        for (const combo of combos) addGroup(combo)
      }
      out.sort((a, b) => a.cells.length - b.cells.length || cellIndexOf(a.cells[0]) - cellIndexOf(b.cells[0]) || a.cells.join(',').localeCompare(b.cells.join(',')))
      return out
    }
    function alsInferOcc(group, candidates) {
      if (!group.occ) {
        const occ = {}
        for (const cell of group.cells) for (const d of (candidates[cell] || [])) {
          if (!occ[d]) occ[d] = []
          occ[d].push(cell)
        }
        group.occ = occ
      }
      return group.occ
    }
    function alsInferRestricted(g1, g2, candidates) {
      const o1 = alsInferOcc(g1, candidates)
      const o2 = alsInferOcc(g2, candidates)
      const out = []
      for (const d of g1.digits) {
        if (g2.digits.indexOf(d) < 0) continue
        const a = o1[d] || []
        const b = o2[d] || []
        if (a.length && b.length && a.every((ca) => b.every((cb) => alsBuildPeerCells(ca, cb)))) out.push(d)
      }
      return out
    }
    function alsInferDisjoint(g1, g2) {
      for (const c of g1.cells) if (g2.cells.indexOf(c) >= 0) return false
      return true
    }

    /**
     * Infer an ALS XY-Wing (A/B/C groups + X/Y + Z + targets) from the user's selected cells
     * and/or selected candidates. The selected cells must contain all A/B/C group cells;
     * target cells (and target Z candidates) may be included in the selection too.
     *
     * @param {object} editor current editor state (values / candidates)
     * @param {{selection?: string[], selectedCandidates?: string[]}} opts
     * @returns {{ok: boolean, message?: string, notation?: object, eliminations?: number, combos?: number, source?: string}}
     */
    function inferAlsXyWing(editor, opts) {
      const o = opts || {}
      const values = (editor && editor.values) || {}
      const candidates = (editor && editor.candidates) || {}
      const normCell = (c) => { const s = String(c == null ? '' : c); return /^r[1-9]c[1-9]$/.test(s) ? s : null }
      const okCell = (c) => { const s = normCell(c); return s && values[s] === undefined ? s : null }
      const selection = []
      for (const raw of (Array.isArray(o.selection) ? o.selection : [])) {
        const c = okCell(raw)
        if (c && selection.indexOf(c) < 0) selection.push(c)
      }
      selection.sort(cellIndexOf)
      const selectedCandidates = []
      const keyCells = []
      for (const raw of (Array.isArray(o.selectedCandidates) ? o.selectedCandidates : [])) {
        const key = String(raw == null ? '' : raw)
        if (!/^r[1-9]c[1-9]:[1-9]$/.test(key)) continue
        const cell = key.split(':')[0]
        if (values[cell] !== undefined) continue
        if (selectedCandidates.indexOf(key) >= 0) continue
        selectedCandidates.push(key)
        if (keyCells.indexOf(cell) < 0) keyCells.push(cell)
      }
      selectedCandidates.sort()
      keyCells.sort(cellIndexOf)
      const pool = []
      for (const c of [...selection, ...keyCells]) if (pool.indexOf(c) < 0) pool.push(c)
      pool.sort(cellIndexOf)
      if (pool.length === 0) {
        return { ok: false, message: '先选候选数或格（ALS-XY-Wing 的 A/B/C 组格或其中候选；带目标格/候选也可），再点 ALS 自动推断 A/B/C' }
      }
      if (pool.length < 3) {
        return { ok: false, message: '所选格/候选不足以组成 A/B/C 三组 ALS（每组需要 N 格恰好 N+1 个候选）；请把 ALS-XY-Wing 的 A/B/C 组格（或其中候选）一起选上' }
      }
      const groups = alsInferGroups(editor, pool, Math.min(ALS_INFER_MAX_GROUP, pool.length))
      if (groups.length < 3) {
        return { ok: false, message: '所选 ' + String(pool.length) + ' 格中没有足够的 ALS 组（每组 N 格恰好 N+1 个候选）；请把 ALS-XY-Wing 的 A/B/C 组格（或其中候选）都选上' }
      }
      const rcCache = new Map()
      const rcOf = (i, j) => {
        const key = i < j ? i + ':' + j : j + ':' + i
        if (!rcCache.has(key)) rcCache.set(key, alsInferRestricted(groups[i], groups[j], candidates))
        return rcCache.get(key)
      }
      const selSet = new Set([...selection, ...keyCells])
      const allCells = []
      for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) allCells.push('r' + String(r) + 'c' + String(c))
      const best = { score: null, res: null }
      let combos = 0
      for (let ci = 0; ci < groups.length; ci += 1) {
        const C = groups[ci]
        // A–C / B–C restricted common digit caches for this hub C.
        const aIdx = []
        for (let ai = 0; ai < groups.length; ai += 1) {
          if (ai === ci) continue
          if (!alsInferDisjoint(groups[ai], C)) continue
          if (rcOf(ai, ci).length) aIdx.push(ai)
        }
        if (aIdx.length < 2) continue
        for (let p1 = 0; p1 < aIdx.length; p1 += 1) {
          const ai = aIdx[p1]
          for (let p2 = p1 + 1; p2 < aIdx.length; p2 += 1) {
            const bi = aIdx[p2]
            const A = groups[ai]
            const B = groups[bi]
            if (!alsInferDisjoint(A, B)) continue
            const rcA = rcOf(ai, ci)
            const rcB = rcOf(bi, ci)
            // X (A–C) and Y (B–C) must be different digits.
            let pairOk = false
            for (const x of rcA) for (const y of rcB) if (x !== y) { pairOk = true; break }
            if (!pairOk) continue
            const ab = new Set([...A.cells, ...B.cells])
            // Quick target pre-check: some A∩B digit must have a target cell anywhere on the board
            // (the target cell does not have to be part of the selection).
            let hasTarget = false
            for (const d of A.digits) {
              if (B.digits.indexOf(d) < 0) continue
              const occA = alsInferOcc(A, candidates)[d] || []
              const occB = alsInferOcc(B, candidates)[d] || []
              if (!occA.length || !occB.length) continue
              for (const c of allCells) {
                if (ab.has(c) || values[c] !== undefined) continue
                if (!(candidates[c] || []).includes(d)) continue
                if (occA.every((x) => alsBuildPeerCells(c, x)) && occB.every((x) => alsBuildPeerCells(c, x))) { hasTarget = true; break }
              }
              if (hasTarget) break
            }
            if (!hasTarget) continue
            const res = buildAlsXyWing(editor, { groups: { A: A.cells, B: B.cells, C: C.cells } })
            if (!res || !res.ok) continue
            const notation = res.notation
            const patternCells = new Set([...notation.groups.A.cells, ...notation.groups.B.cells, ...notation.groups.C.cells])
            const targetMap = new Map(notation.targets.map((t) => [t.cell, t.digits]))
            let covered = true
            for (const c of selection) {
              if (!patternCells.has(c) && !targetMap.has(c)) { covered = false; break }
            }
            if (covered) {
              for (const key of selectedCandidates) {
                const parts = key.split(':')
                const cell = parts[0]
                const d = Number(parts[1])
                if (patternCells.has(cell)) continue
                if (targetMap.has(cell) && targetMap.get(cell).indexOf(d) >= 0) continue
                covered = false
                break
              }
            }
            if (!covered) continue
            combos += 1
            const eliminations = notation.targets.reduce((sum, t) => sum + t.digits.length, 0)
            const selGroup = pool.filter((c) => patternCells.has(c)).length
            const selTarget = pool.filter((c) => !patternCells.has(c)).length
            const score = [eliminations, selGroup, -selTarget, -patternCells.size, notation.rc[0].digit, notation.rc[1].digit]
            let better = !best.score
            if (!better) {
              for (let k = 0; k < score.length; k += 1) {
                if (score[k] !== best.score[k]) { better = score[k] > best.score[k]; break }
              }
            }
            if (better) best.score = score
            if (better) best.res = { ok: true, notation, eliminations, combos: 0, source: 'selection', groups: notation.groups, selectedInGroups: selGroup, selectedTargetCells: selTarget }
          }
        }
      }
      if (!best.res) {
        return { ok: false, message: '未识别到 ALS-XY-Wing：所选的 ' + String(pool.length) + ' 格不能分成 A/B/C 三组互不重叠的 ALS（每组 N 格 N+1 候选），并推出不同的受限公共数 X/Y、Z 与可删目标格；可检查选区（把 A/B/C 组格或其中候选都选上，可带目标格/候选），或手动分组' }
      }
      best.res.combos = combos
      return best.res
    }

    /** Numeric keys while the ALS builder is open: 1/2/3 group, 4 生成, 5 清空, 6 取消. */
    function alsBuildCommand(key) {
      const k = String(key == null ? '' : key)
      if (k === '0' || k === 'Backspace' || k === 'Delete') return { type: 'als-build-clear' }
      if (k === '1') return { type: 'als-build-group', group: 'A' }
      if (k === '2') return { type: 'als-build-group', group: 'B' }
      if (k === '3') return { type: 'als-build-group', group: 'C' }
      if (k === '4') return { type: 'als-build-generate' }
      if (k === '5') return { type: 'als-build-clear' }
      if (k === '6') return { type: 'als-build-cancel' }
      return null
    }

    // ---- 假设 / 试数 tool (append-only trial record) -------------------------
    // 假设法 = a special 填数 session: filling a digit starts a trial (or adds a
    // derived fill inside the active trial), auto-cleans that digit from peers and
    // auto-detects contradictions. `撤销` pops one step; `撤销假设` restores the
    // pre-trial board. Both actions are appended to `steps` as well: fill and undo
    // do NOT cancel out in the record. A trial is `{id,status,outcome?,start,steps,base?}`
    // and the whole `assumptions` array is an annotation layer: not in `stateId`,
    // saved in snapshots/current-card/live/reference/draft so the agent can read
    // what the user tried even after the trial was undone.
    const ASSUME_MAX_TRIALS = 24
    function cloneAssumptionValue(value) {
      return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
    }
    function assumptionDigitOk(value) {
      const n = Number(value)
      return Number.isInteger(n) && n >= 1 && n <= 9
    }
    function normalizeAssumptionBase(raw) {
      if (!isPlainObject(raw)) return null
      const base = {
        values: {}, fresh: {}, candidates: {}, fills: new Array(81).fill(''), borders: [], givens: {},
        variant: typeof raw.variant === 'string' ? raw.variant : '',
        links: [], candColors: {}, twoNets: {}, als: [],
      }
      if (isPlainObject(raw.values)) {
        Object.keys(raw.values).forEach((cell) => { const d = Number(raw.values[cell]); if (cellFromKey(cell) && assumptionDigitOk(d)) base.values[cell] = d })
      }
      if (isPlainObject(raw.fresh)) {
        Object.keys(raw.fresh).forEach((cell) => { if (raw.fresh[cell] && cell in base.values) base.fresh[cell] = true })
      }
      if (isPlainObject(raw.candidates)) {
        Object.keys(raw.candidates).forEach((cell) => {
          if (!cellFromKey(cell) || cell in base.values) return
          const ds = Array.isArray(raw.candidates[cell]) ? [...new Set(raw.candidates[cell].map(Number).filter(assumptionDigitOk))].sort((a, b) => a - b) : []
          if (ds.length) base.candidates[cell] = ds
        })
      }
      if (Array.isArray(raw.fills) && raw.fills.length === 81) base.fills = raw.fills.map((label) => (typeof label === 'string' ? label : ''))
      if (Array.isArray(raw.borders)) base.borders = raw.borders.filter((key) => typeof key === 'string')
      if (isPlainObject(raw.givens)) {
        Object.keys(raw.givens).forEach((cell) => { const d = Number(raw.givens[cell]); if (cellFromKey(cell) && assumptionDigitOk(d)) base.givens[cell] = d })
      }
      base.links = Array.isArray(raw.links) ? cloneAssumptionValue(raw.links) : []
      base.candColors = isPlainObject(raw.candColors) ? cloneAssumptionValue(raw.candColors) : {}
      base.twoNets = isPlainObject(raw.twoNets) ? cloneAssumptionValue(raw.twoNets) : {}
      base.als = Array.isArray(raw.als) ? cloneAssumptionValue(raw.als) : []
      return base
    }
    function normalizeAssumptionStep(raw) {
      if (!isPlainObject(raw)) return null
      const op = String(raw.op || '')
      const cell = typeof raw.cell === 'string' && cellFromKey(raw.cell) ? raw.cell : ''
      const digit = Number(raw.digit)
      if (op === 'assume' || op === 'fill' || op === 'clear') {
        if (!cell || !assumptionDigitOk(digit)) return null
        return { op, cell, digit }
      }
      if (op === 'undo') {
        const of = raw.of === 'assume' || raw.of === 'fill' || raw.of === 'clear' ? raw.of : 'fill'
        if (!cell || !assumptionDigitOk(digit)) return { op: 'undo', of }
        return { op: 'undo', of, cell, digit }
      }
      if (op === 'rollback') {
        const ev = { op: 'rollback', reason: raw.reason === 'contradiction' ? 'contradiction' : 'manual' }
        if (typeof raw.detail === 'string' && raw.detail) ev.detail = raw.detail
        return ev
      }
      if (op === 'resolved') return { op: 'resolved' }
      if (op === 'contradiction') {
        const kind = raw.kind === 'duplicate' || raw.kind === 'no-candidates' || raw.kind === 'no-place' ? raw.kind : 'contradiction'
        const cells = Array.isArray(raw.cells) ? raw.cells.filter((c) => typeof c === 'string' && cellFromKey(c)) : []
        const ev = { op: 'contradiction', kind, cells }
        if (typeof raw.detail === 'string' && raw.detail) ev.detail = raw.detail
        if (typeof raw.unit === 'string' && raw.unit) ev.unit = raw.unit
        if (assumptionDigitOk(digit)) ev.digit = digit
        if (cell) ev.cell = cell
        return ev
      }
      return null
    }
    /** Normalise the `assumptions` annotation layer (tolerant; malformed trials are dropped). */
    function normalizeAssumptions(raw) {
      let list = Array.isArray(raw) ? raw : (isPlainObject(raw) ? [raw] : [])
      if (list.length > ASSUME_MAX_TRIALS) list = list.slice(list.length - ASSUME_MAX_TRIALS)
      const out = []
      const seen = new Set()
      let auto = 1
      list.forEach((item) => {
        if (!isPlainObject(item)) return
        const steps = (Array.isArray(item.steps) ? item.steps : []).map(normalizeAssumptionStep).filter(Boolean)
        const startRaw = isPlainObject(item.start) ? item.start : null
        let start = startRaw && typeof startRaw.cell === 'string' && cellFromKey(startRaw.cell) && assumptionDigitOk(startRaw.digit)
          ? { cell: startRaw.cell, digit: Number(startRaw.digit) } : null
        if (!start) {
          const first = steps.find((step) => step.op === 'assume')
          if (first) start = { cell: first.cell, digit: first.digit }
        }
        if (!start) return
        let status = item.status === 'active' || item.status === 'contradiction' || item.status === 'undone' ? item.status : 'undone'
        let outcome = item.outcome === 'contradiction' || item.outcome === 'manual' ? item.outcome : null
        let base = normalizeAssumptionBase(item.base)
        if (status !== 'undone' && !base) { status = 'undone'; outcome = outcome || 'manual' }
        if (status === 'undone') { base = null; outcome = outcome || 'manual' }
        let id = typeof item.id === 'string' && /^a[0-9]+$/.test(item.id) ? item.id : ''
        if (!id || seen.has(id)) { while (seen.has('a' + String(auto))) auto += 1; id = 'a' + String(auto); auto += 1 }
        seen.add(id)
        const trial = { id, status, start, steps }
        if (outcome) trial.outcome = outcome
        if (base) trial.base = base
        out.push(trial)
      })
      // Only the last non-undone trial may stay active; earlier ones are closed.
      let lastActive = -1
      out.forEach((trial, index) => { if (trial.status !== 'undone') lastActive = index })
      out.forEach((trial, index) => {
        if (index !== lastActive && trial.status !== 'undone') {
          trial.status = 'undone'
          trial.outcome = trial.outcome || 'manual'
          delete trial.base
        }
      })
      return out
    }
    function activeAssumptionTrial(editor) {
      const list = editor && Array.isArray(editor.assumptions) ? editor.assumptions : []
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const trial = list[i]
        if (trial && trial.status !== 'undone' && trial.base) return trial
      }
      return null
    }
    function assumptionBaseFromEditor(editor) {
      return {
        values: Object.assign({}, (editor && editor.values) || {}),
        fresh: Object.assign({}, (editor && editor.fresh) || {}),
        candidates: cloneAssumptionValue((editor && editor.candidates) || {}),
        fills: ((editor && editor.fills) || new Array(81).fill('')).slice(),
        borders: ((editor && editor.borders) || []).slice(),
        givens: Object.assign({}, (editor && editor.givens) || {}),
        variant: (editor && editor.variant) || '',
        links: cloneAssumptionValue((editor && editor.links) || []),
        candColors: cloneAssumptionValue((editor && editor.candColors) || {}),
        twoNets: cloneAssumptionValue((editor && editor.twoNets) || {}),
        als: cloneAssumptionValue((editor && editor.als) || []),
      }
    }
    function editorFromAssumptionBase(base) {
      const b = base || {}
      return {
        values: Object.assign({}, b.values || {}), fresh: Object.assign({}, b.fresh || {}),
        candidates: cloneAssumptionValue(b.candidates || {}),
        fills: (Array.isArray(b.fills) && b.fills.length === 81 ? b.fills : new Array(81).fill('')).slice(),
        borders: Array.isArray(b.borders) ? b.borders.slice() : [],
        givens: Object.assign({}, b.givens || {}), variant: b.variant || '',
        links: cloneAssumptionValue(b.links || []), candColors: cloneAssumptionValue(b.candColors || {}),
        twoNets: cloneAssumptionValue(b.twoNets || {}), als: cloneAssumptionValue(b.als || []),
        assumptions: [],
      }
    }
    /** Rows, columns and boxes (classic) / same-colour region groups (chaos) for assumption checks. */
    function assumptionUnits(editor) {
      const units = []
      for (let r = 0; r < 9; r += 1) units.push({ kind: 'row', index: r + 1, name: '第' + String(r + 1) + '行', cells: Array.from({ length: 9 }, (_, c) => cellKey(r, c)) })
      for (let c = 0; c < 9; c += 1) units.push({ kind: 'col', index: c + 1, name: '第' + String(c + 1) + '列', cells: Array.from({ length: 9 }, (_, r) => cellKey(r, c)) })
      if ((editor && editor.variant) === 'classic') {
        for (let br = 0; br < 9; br += 3) for (let bc = 0; bc < 9; bc += 3) {
          const boxIndex = (br / 3) * 3 + (bc / 3) + 1
          units.push({ kind: 'box', index: boxIndex, name: '第' + String(boxIndex) + '宫', cells: Array.from({ length: 9 }, (_, i) => cellKey(br + Math.floor(i / 3), bc + (i % 3))) })
        }
      } else {
        const groups = new Map()
        ;((editor && editor.fills) || []).forEach((label, i) => {
          if (!label) return
          if (!groups.has(label)) groups.set(label, [])
          groups.get(label).push(cellKey(Math.floor(i / 9), i % 9))
        })
        let groupIndex = 0
        groups.forEach((cells, label) => { groupIndex += 1; units.push({ kind: 'group', index: groupIndex, name: '颜色组 ' + label, cells }) })
      }
      return units
    }
    /**
     * Current contradiction of the active trial (null when none):
     *  - duplicate: a digit appears twice in a row/column/box (classic) or row/column/colour group (chaos);
     *  - no-candidates: a cell that had candidate marks before the trial now has none;
     *  - no-place: a unit that had candidate marks in every remaining empty cell has no place for a digit.
     * Candidate-based checks only look at cells that carried candidate marks in the trial's base
     * snapshot, so a fresh board without candidate marks never reports a fake soft contradiction.
     */
    function assumptionContradiction(editor) {
      const trial = activeAssumptionTrial(editor)
      if (!trial || !trial.base) return null
      const values = (editor && editor.values) || {}
      const units = assumptionUnits(editor)
      for (const unit of units) {
        const seen = new Map()
        for (const cell of unit.cells) {
          const v = values[cell]
          if (v === undefined) continue
          if (!seen.has(v)) seen.set(v, [])
          seen.get(v).push(cell)
        }
        const digits = [...seen.keys()].sort((a, b) => a - b)
        for (const digit of digits) {
          const cells = seen.get(digit)
          if (cells.length > 1) {
            cells.sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
            return { kind: 'duplicate', unit: unit.name, digit, cells: cells.slice(), detail: unit.name + '数字 ' + String(digit) + ' 重复：' + cells.join('、') }
          }
        }
      }
      const markedAtBase = new Set(Object.keys((trial.base && trial.base.candidates) || {}))
      if (markedAtBase.size === 0) return null
      const clearedCells = assumptionClearedCells(trial)
      const markedSorted = [...markedAtBase].sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
      for (const cell of markedSorted) {
        if (values[cell] !== undefined || clearedCells.has(cell)) continue
        const ds = editor.candidates && editor.candidates[cell]
        if (!Array.isArray(ds) || ds.length === 0) return { kind: 'no-candidates', cell, cells: [cell], detail: cell + ' 没有候选了（按当前候选）' }
      }
      for (const unit of units) {
        const empties = unit.cells.filter((cell) => values[cell] === undefined)
        if (empties.length === 0) continue
        if (empties.some((cell) => clearedCells.has(cell))) continue
        if (!empties.every((cell) => markedAtBase.has(cell))) continue
        for (let digit = 1; digit <= 9; digit += 1) {
          let placed = false
          let possible = 0
          for (const cell of unit.cells) {
            if (values[cell] === digit) { placed = true; break }
            if (values[cell] !== undefined) continue
            const ds = editor.candidates && editor.candidates[cell]
            if (Array.isArray(ds) && ds.indexOf(digit) >= 0) possible += 1
          }
          if (placed || possible > 0) continue
          return { kind: 'no-place', unit: unit.name, digit, cells: empties.slice(), detail: unit.name + '没有数字 ' + String(digit) + ' 的位置（按当前候选）' }
        }
      }
      return null
    }
    /** Replay the append-only steps from the trial base → state stack + mutating steps (for 撤销). */
    function assumptionReplay(trial) {
      const base = trial && trial.base ? normalizeAssumptionBase(trial.base) : null
      if (!base) return { states: [], steps: [] }
      const states = [editorFromAssumptionBase(base)]
      const steps = []
      for (const step of (Array.isArray(trial.steps) ? trial.steps : [])) {
        if (!step || typeof step !== 'object') continue
        const top = states[states.length - 1]
        if (step.op === 'assume' || step.op === 'fill') {
          const next = pruneEditorAnnotations(applyEditorAction(top, { type: 'fill', cell: step.cell, digit: step.digit }))
          states.push(next); steps.push(step)
        } else if (step.op === 'clear') {
          const next = pruneEditorAnnotations(applyEditorAction(top, { type: 'clearValue', cell: step.cell }))
          states.push(next); steps.push(step)
        } else if (step.op === 'undo') {
          if (states.length > 1) { states.pop(); steps.pop() }
        } else if (step.op === 'rollback') {
          while (states.length > 1) { states.pop(); steps.pop() }
        }
      }
      return { states, steps }
    }
    function assumptionContradictionEvent(contra) {
      if (!contra) return null
      const ev = { op: 'contradiction', kind: contra.kind, cells: (contra.cells || []).slice(), detail: contra.detail || '' }
      if (contra.unit) ev.unit = contra.unit
      if (contra.digit) ev.digit = contra.digit
      if (contra.cell) ev.cell = contra.cell
      return ev
    }
    function assumptionContradictionKey(contra) {
      return contra ? String(contra.kind) + '|' + String(contra.detail || '') : ''
    }
    function assumptionTransitionEvents(before, after) {
      const events = []
      const b = assumptionContradictionKey(before)
      const a = assumptionContradictionKey(after)
      if (a && a !== b) events.push(assumptionContradictionEvent(after))
      else if (!a && b) events.push({ op: 'resolved' })
      return events
    }
    function nextAssumptionId(trials) {
      let n = (trials && trials.length ? trials.length : 0) + 1
      const used = new Set((trials || []).map((trial) => trial && trial.id))
      while (used.has('a' + String(n))) n += 1
      return 'a' + String(n)
    }
    /** Render-side view of the active trial: filled cells by role + current contradiction. */
    function assumptionViewFor(editor) {
      const trial = activeAssumptionTrial(editor)
      if (!trial || !trial.base) return { active: false, cells: {}, contradiction: null }
      const baseValues = trial.base.values || {}
      const values = (editor && editor.values) || {}
      const cells = {}
      Object.keys(values).forEach((cell) => {
        const cur = values[cell]
        if (cur === undefined || baseValues[cell] === cur) return
        cells[cell] = cell === trial.start.cell && cur === trial.start.digit ? 'assume' : 'derive'
      })
      return { active: true, trialId: trial.id, start: trial.start, cells, contradiction: assumptionContradiction(editor) }
    }
    function assumptionNote(editor) {
      const trial = activeAssumptionTrial(editor)
      const list = editor && Array.isArray(editor.assumptions) ? editor.assumptions : []
      if (trial) {
        const replay = assumptionReplay(trial)
        const contra = assumptionContradiction(editor)
        if (contra) return '假设中 ' + trial.start.cell + '=' + String(trial.start.digit) + '（' + String(replay.steps.length) + ' 步 · 矛盾：' + contra.detail + '）· 撤销=回退一步 · 撤销假设=整条回退并留记录'
        return '假设中 ' + trial.start.cell + '=' + String(trial.start.digit) + '（' + String(replay.steps.length) + ' 步）· 1–9 继续填 · 撤销=回退一步 · 撤销假设=整条回退并留记录'
      }
      const last = list.length ? list[list.length - 1] : null
      if (last) {
        const how = last.outcome === 'contradiction' ? '矛盾' : '手动'
        return '假设记录已保留：' + last.id + ' 假设 ' + last.start.cell + '=' + String(last.start.digit) + ' → ' + how + '撤销 · 填充与撤销都在记录里（不抵消）；选格按 1–9 开始下一次假设'
      }
      return '假设模式：选格按 1–9 填假设/推导数（自动清同数字候选）；自动报矛盾（重复/无候选/数字无位置）；撤销=回退一步，撤销假设=整条回退；两者都记入假设记录（不抵消）'
    }
    /**
     * Pure reducer for 假设 actions:
     *   {type:'assumeFill', cell, digit} | {type:'assumeClear', cell} | {type:'assumeUndo'} | {type:'assumeRollback'}
     * Returns a new editor (or the same one when nothing changed) + feedback message.
     */
    function applyAssumptionAction(editor, action) {
      if (!editor || !action || typeof action !== 'object') return { editor, changed: false, ok: false, message: '假设：无效操作' }
      const type = String(action.type || '')
      const currentTrials = normalizeAssumptions(editor.assumptions)
      let activeIndex = -1
      for (let i = currentTrials.length - 1; i >= 0; i -= 1) { if (currentTrials[i].status !== 'undone') { activeIndex = i; break } }
      const active = activeIndex >= 0 ? currentTrials[activeIndex] : null
      const activeThrough = (trials) => {
        // Only the last trial is non-undone; make sure earlier ones are closed.
        return trials.map((trial, index) => {
          if (index === activeIndex || trial.status === 'undone') return trial
          const closed = Object.assign({}, trial, { status: 'undone', outcome: trial.outcome || 'manual' })
          delete closed.base
          return closed
        })
      }
      if (type === 'assumeFill') {
        const cell = typeof action.cell === 'string' && cellFromKey(action.cell) ? action.cell : ''
        const digit = Number(action.digit)
        if (!cell || !assumptionDigitOk(digit)) return { editor, changed: false, ok: false, message: '假设：请先选一格，再按 1–9' }
        if (editor.givens && Object.prototype.hasOwnProperty.call(editor.givens, cell)) return { editor, changed: false, ok: false, message: '假设：' + cell + ' 是给定格，不能填写' }
        if (editor.values && editor.values[cell] === digit) return { editor, changed: false, ok: true, message: cell + ' 已经是 ' + String(digit) + '（无变化）' }
        const baseEditor = Object.assign({}, editor, { assumptions: [] })
        const applied = pruneEditorAnnotations(applyEditorAction(baseEditor, { type: 'fill', cell, digit }))
        if (!applied || applied.values[cell] !== digit) return { editor, changed: false, ok: false, message: '假设：无法在 ' + cell + ' 填入 ' + String(digit) }
        if (!active) {
          const base = assumptionBaseFromEditor(editor)
          const trial = { id: nextAssumptionId(currentTrials), status: 'active', start: { cell, digit }, steps: [{ op: 'assume', cell, digit }], base }
          const tempTrials = currentTrials.concat([trial])
          const tempEditor = Object.assign({}, applied, { assumptions: tempTrials })
          const after = assumptionContradiction(tempEditor)
          const events = assumptionTransitionEvents(null, after)
          const finalTrial = Object.assign({}, trial, { steps: trial.steps.concat(events), status: after ? 'contradiction' : 'active' })
          const finalTrials = tempTrials.slice(); finalTrials[finalTrials.length - 1] = finalTrial
          return {
            editor: Object.assign({}, applied, { assumptions: finalTrials }), changed: true, ok: !after,
            message: '已开始假设 ' + cell + '=' + String(digit) + '（记录 ' + finalTrial.id + '）' + (after ? '；矛盾：' + after.detail + '（可撤销假设，记录保留）' : '；继续 1–9 填推导数，或撤销假设'),
          }
        }
        const trial0 = active
        const before = assumptionContradiction(editor)
        const newSteps = trial0.steps.concat([{ op: 'fill', cell, digit }])
        const tempTrial = Object.assign({}, trial0, { steps: newSteps, status: 'active' })
        const tempTrials = activeThrough(currentTrials.slice(0, activeIndex).concat([tempTrial], currentTrials.slice(activeIndex + 1)))
        const tempEditor = Object.assign({}, applied, { assumptions: tempTrials })
        const after = assumptionContradiction(tempEditor)
        const events = assumptionTransitionEvents(before, after)
        const finalTrial = Object.assign({}, tempTrial, { steps: newSteps.concat(events), status: after ? 'contradiction' : 'active' })
        const finalTrials = tempTrials.slice(); finalTrials[activeIndex] = finalTrial
        const replay = assumptionReplay(finalTrial)
        return {
          editor: Object.assign({}, applied, { assumptions: finalTrials }), changed: true, ok: !after,
          message: '假设中填 ' + cell + '=' + String(digit) + '（第 ' + String(replay.steps.length) + ' 步）' + (after ? '；矛盾：' + after.detail + '（记录已保留；可撤销/撤销假设）' : ''),
        }
      }
      if (type === 'assumeClear') {
        if (!active) return { editor, changed: false, ok: false, message: '假设：当前没有进行中的假设（按 1–9 开始假设）' }
        const cell = typeof action.cell === 'string' && cellFromKey(action.cell) ? action.cell : ''
        if (!cell) return { editor, changed: false, ok: false, message: '假设：请先选要清除的格' }
        if (editor.givens && Object.prototype.hasOwnProperty.call(editor.givens, cell)) return { editor, changed: false, ok: false, message: '假设：' + cell + ' 是给定格，不能清除' }
        if (editor.values[cell] === undefined) return { editor, changed: false, ok: true, message: cell + ' 没有填数可清除' }
        const old = editor.values[cell]
        const before = assumptionContradiction(editor)
        const baseEditor = Object.assign({}, editor, { assumptions: [] })
        const applied = pruneEditorAnnotations(applyEditorAction(baseEditor, { type: 'clearValue', cell }))
        if (!applied || applied.values[cell] === old) return { editor, changed: false, ok: false, message: '假设：无法清除 ' + cell }
        const newSteps = active.steps.concat([{ op: 'clear', cell, digit: old }])
        const tempTrial = Object.assign({}, active, { steps: newSteps, status: 'active' })
        const tempTrials = activeThrough(currentTrials.slice(0, activeIndex).concat([tempTrial], currentTrials.slice(activeIndex + 1)))
        const tempEditor = Object.assign({}, applied, { assumptions: tempTrials })
        const after = assumptionContradiction(tempEditor)
        const events = assumptionTransitionEvents(before, after)
        const finalTrial = Object.assign({}, tempTrial, { steps: newSteps.concat(events), status: after ? 'contradiction' : 'active' })
        const finalTrials = tempTrials.slice(); finalTrials[activeIndex] = finalTrial
        return {
          editor: Object.assign({}, applied, { assumptions: finalTrials }), changed: true, ok: !after,
          message: '假设中清除 ' + cell + '=' + String(old) + (after ? '；矛盾：' + after.detail : '') + '（记录保留）',
        }
      }
      if (type === 'assumeUndo') {
        if (!active) return { editor, changed: false, ok: false, message: '假设：当前没有进行中的假设' }
        const replay = assumptionReplay(active)
        if (!replay.steps.length) return { editor, changed: false, ok: false, message: '假设：没有可撤销的步骤' }
        const last = replay.steps[replay.steps.length - 1]
        const before = assumptionContradiction(editor)
        const undoEvent = { op: 'undo', of: last.op, cell: last.cell, digit: last.digit }
        const actionLabel = last.op === 'clear' ? '清除 ' + last.cell + '=' + String(last.digit) : (last.op === 'assume' ? '假设 ' : '填 ') + last.cell + '=' + String(last.digit)
        if (last.op === 'assume' && replay.steps.length === 1) {
          const outcome = before ? 'contradiction' : 'manual'
          const trial = Object.assign({}, active, { status: 'undone', outcome, steps: active.steps.concat([undoEvent]) })
          delete trial.base
          const finalTrials = currentTrials.slice(); finalTrials[activeIndex] = trial
          const restored = editorFromAssumptionBase(normalizeAssumptionBase(active.base))
          return {
            editor: Object.assign({}, restored, { assumptions: finalTrials }), changed: true, ok: true,
            message: '已撤销假设 ' + last.cell + '=' + String(last.digit) + (outcome === 'contradiction' ? '（矛盾）' : '') + '；记录保留，可开始下一次假设',
          }
        }
        const prev = replay.states[replay.states.length - 2]
        const tempTrial = Object.assign({}, active, { steps: active.steps.concat([undoEvent]), status: 'active' })
        const tempTrials = activeThrough(currentTrials.slice(0, activeIndex).concat([tempTrial], currentTrials.slice(activeIndex + 1)))
        const tempEditor = Object.assign({}, prev, { assumptions: tempTrials })
        const after = assumptionContradiction(tempEditor)
        const events = assumptionTransitionEvents(before, after)
        const finalTrial = Object.assign({}, tempTrial, { steps: tempTrial.steps.concat(events), status: after ? 'contradiction' : 'active' })
        const finalTrials = tempTrials.slice(); finalTrials[activeIndex] = finalTrial
        return {
          editor: Object.assign({}, prev, { assumptions: finalTrials }), changed: true, ok: !after,
          message: '已撤销最后一步：' + actionLabel + '（记录保留）' + (after ? '；仍有矛盾：' + after.detail : ''),
        }
      }
      if (type === 'assumeRollback') {
        if (!active) return { editor, changed: false, ok: false, message: '假设：当前没有进行中的假设可回退' }
        const before = assumptionContradiction(editor)
        const outcome = before ? 'contradiction' : 'manual'
        const event = { op: 'rollback', reason: outcome }
        if (before && before.detail) event.detail = before.detail
        const trial = Object.assign({}, active, { status: 'undone', outcome, steps: active.steps.concat([event]) })
        delete trial.base
        const finalTrials = currentTrials.slice(); finalTrials[activeIndex] = trial
        const restored = editorFromAssumptionBase(normalizeAssumptionBase(active.base))
        return {
          editor: Object.assign({}, restored, { assumptions: finalTrials }), changed: true, ok: true,
          message: '已回退假设 ' + active.start.cell + '=' + String(active.start.digit) + (outcome === 'contradiction' ? '（矛盾）' : '（手动）') + '；记录保留（填充与撤销都在记录里），可继续下一次假设',
        }
      }
      return { editor, changed: false, ok: false, message: '假设：无效操作' }
    }

    /** Cells of one ALS group that currently carry `digit` as a candidate (for RC / Z marks + legend). */
    function alsOccurrenceCells(notation, groupId, digit, model) {
      const grp = notation && notation.groups ? notation.groups[groupId] : null
      if (!grp) return []
      const cands = model && model.candidates && typeof model.candidates.get === 'function' ? model.candidates : null
      return grp.cells.filter((cell) => cands && cands.has(cell) && cands.get(cell).includes(digit))
    }

    /** Flat target elimination pairs `[{cell,digit}]` for a notation. */
    function alsEliminationPairs(notation) {
      const out = []
      for (const t of (notation && Array.isArray(notation.targets) ? notation.targets : [])) for (const d of t.digits || []) out.push({ cell: t.cell, digit: d })
      return out
    }

    function countCandColors(map) {
      let count = 0
      if (!isPlainObject(map)) return 0
      Object.keys(map).forEach((cell) => { if (isPlainObject(map[cell])) count += Object.keys(map[cell]).length })
      return count
    }

    /** Count candidate-colour entries whose value === name (e.g. 'white' 双值格 boxes). */
    function countCandColorName(map, name) {
      let count = 0
      if (!isPlainObject(map)) return 0
      Object.keys(map).forEach((cell) => {
        const entry = map[cell]
        if (!isPlainObject(entry)) return
        Object.keys(entry).forEach((digit) => { if (entry[digit] === name) count += 1 })
      })
      return count
    }

    function candColorAt(map, cell, digit) {
      if (!isPlainObject(map)) return ''
      const entry = map[cell]
      if (!isPlainObject(entry)) return ''
      const name = entry[String(digit)]
      return typeof name === 'string' ? name : ''
    }

    /** Immutable candidate-colour toggle/set: same colour again removes it, '' removes. */
    function withCandColor(editor, cell, digit, colorName) {
      const d = Number(digit)
      if (!cellFromKey(cell) || !Number.isInteger(d) || d < 1 || d > 9) return editor
      const current = candColorAt(editor.candColors, cell, d)
      const name = typeof colorName === 'string' ? colorName : ''
      const remove = name === '' || current === name
      const nextMap = cloneCandColors(editor.candColors)
      if (remove) {
        if (!nextMap[cell]) return editor
        delete nextMap[cell][String(d)]
        if (Object.keys(nextMap[cell]).length === 0) delete nextMap[cell]
      } else {
        if (!nextMap[cell]) nextMap[cell] = {}
        nextMap[cell][String(d)] = name
      }
      return Object.assign({}, editor, { candColors: nextMap })
    }

    /** The 9 cells of the box containing `cell` (classic) or same-colour complete group (chaos). */
    function boxCellsOf(cell) {
      const index = cellIndexOf(cell)
      if (index < 0) return []
      const r = Math.floor(index / 9)
      const c = index % 9
      const br = Math.floor(r / 3) * 3
      const bc = Math.floor(c / 3) * 3
      const out = []
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) out.push(cellKey(br + i, bc + j))
      return out
    }

    /**
     * Bi-local candidates ("双值格" / bi-local / 双位): for each digit 1–9 and each
     * unit (row, column, 3×3 box in classic; row, column, same-colour group in
     * chaos), if the digit has candidates in EXACTLY two cells of that unit, both
     * `cell:digit` candidate placements are bi-local (conjugate pair endpoints).
     * Returns a Set of `rNcM:digit` strings. Pure view projection; never mutates.
     */
    /** Units scanned for strong relations: rows, columns, plus 3×3 boxes (classic) or complete same-colour groups (chaos). */
    function strongUnitsForModel(model) {
      const rows = []
      const cols = []
      for (let r = 0; r < 9; r += 1) { const row = []; for (let c = 0; c < 9; c += 1) row.push(cellKey(r, c)); rows.push(row) }
      for (let c = 0; c < 9; c += 1) { const col = []; for (let r = 0; r < 9; r += 1) col.push(cellKey(r, c)); cols.push(col) }
      const units = rows.concat(cols)
      if (model.variant === 'classic') {
        for (let br = 0; br < 3; br += 1) for (let bc = 0; bc < 3; bc += 1) units.push(boxCellsOf(cellKey(br * 3, bc * 3)))
      } else {
        // Chaos: a "region/block" is a complete same-colour group (same convention as linkRelation).
        const groups = new Map()
        const fills = Array.isArray(model.fills) ? model.fills : []
        for (let i = 0; i < 81; i += 1) {
          const fill = fills[i]
          if (fill === null || fill === undefined || fill === '') continue
          if (!groups.has(fill)) groups.set(fill, [])
          groups.get(fill).push(cellKey(Math.floor(i / 9), i % 9))
        }
        for (const group of groups.values()) if (group.length >= 2) units.push(group)
      }
      return units
    }

    function biLocalKeysForModel(model) {
      const out = new Set()
      const cands = model && model.candidates
      const values = model && model.values
      if (!cands || typeof cands.get !== 'function' || !values || typeof values.has !== 'function') return out
      const mark = (unit, digit) => {
        const hits = []
        for (const cell of unit) {
          if (values.has(cell)) continue
          const list = cands.get(cell)
          if (Array.isArray(list) && list.indexOf(digit) >= 0) hits.push(cell)
        }
        if (hits.length === 2) for (const cell of hits) out.add(cell + ':' + digit)
      }
      for (let d = 1; d <= 9; d += 1) for (const unit of strongUnitsForModel(model)) mark(unit, d)
      return out
    }

    /**
     * Strong-relation graph over candidate placements (for 强关系双色着色):
     * - same cell with EXACTLY two candidates → strong edge between its two candidates (bivalue/bilocal);
     * - same digit with candidates in EXACTLY two cells of a unit (row/col/3×3 box; chaos: same-colour
     *   group) → strong edge between those two candidate placements (conjugate pair).
     * Nodes are `cell:digit`; returns Map<node, Set<neighbor>> for nodes with at least one strong edge.
     */
    function strongRelationGraph(model) {
      const adj = new Map()
      const cands = model && model.candidates
      const values = model && model.values
      if (!cands || typeof cands.get !== 'function' || !values || typeof values.has !== 'function') return adj
      const addEdge = (a, b) => {
        if (!a || !b || a === b) return
        if (!adj.has(a)) adj.set(a, new Set())
        if (!adj.has(b)) adj.set(b, new Set())
        adj.get(a).add(b)
        adj.get(b).add(a)
      }
      for (let i = 0; i < 81; i += 1) {
        const cell = cellKey(Math.floor(i / 9), i % 9)
        if (values.has(cell)) continue
        const list = cands.get(cell)
        if (Array.isArray(list) && list.length === 2) addEdge(cell + ':' + list[0], cell + ':' + list[1])
      }
      const units = strongUnitsForModel(model)
      for (let d = 1; d <= 9; d += 1) for (const unit of units) {
        const hits = []
        for (const cell of unit) {
          if (values.has(cell)) continue
          const list = cands.get(cell)
          if (Array.isArray(list) && list.indexOf(d) >= 0) hits.push(cell)
        }
        if (hits.length === 2) addEdge(hits[0] + ':' + d, hits[1] + ':' + d)
      }
      return adj
    }

    /**
     * Preset colour pairs for 双色 networks (2026-12-25, 色弱友好重做). Each pair can be
     * bound to one candidate start (e.g. r1c2:4) to paint its strong-relation network with
     * A/B alternating; several presets → several networks at once.
     *
     * Accessibility rule (uniform for every preset): **A is always a deep fill with white
     * ink; B is always a light fill with dark ink**. Even when hue is hard to tell apart,
     * fill lightness + ink colour distinguish A from B; every pair also passes a strong
     * luminance-contrast / grayscale check. Pairs are tuned for colour-vision deficiency
     * (yellow vs orange no longer sit at the same lightness, and the old ice-cyan/sky-blue
     * light pair was replaced by light green vs sky blue).
     *
     * 续二十 (2026-12-28 20:52–20:53 user): 4 pairs re-tuned on user feedback —
     *   ① 夜航蓝/亮黄 unchanged ("第一对很好");
     *   ② 深绿/亮绿 (was 深松绿/亮粉; 亮绿 is bright and easy to read);
     *   ③ 紫/亮粉 (a slightly deep violet — not too dark, stays apart from navy — + a bright/vivid
     *      pink; was 梅紫/嫩绿; user follow-up 20:59: 紫比浅紫略深、别太深，粉要亮一点);
     *   ④ 中国红/晴空蓝 — B was #C7E8FF and looked almost white ("跟白色很像…看不出来"),
     *      so it is now a clearly visible sky blue #7DD3FC and A deepens to #991B1B to keep
     *      the pair contrast ≥ 4.5. A/B tokens stay `pine/pink`, `plum/green`, `red/sky`
     *      and ids stay `pine-pink/plum-green/red-sky` (stable keys + legacy aliases).
     *
     * `a`/`b` are also the derived overlay colour tokens stored in `resolveTwoColorLayers`
     * (`navy`, `yellow`, …); `aHex`/`bHex` are the actual candidate-box fills in BOTH
     * themes and `aInk`/`bInk` the digit inks. Candidate-colour K's nine soft palette
     * colours are untouched.
     *
     * Legacy ids: old `twoNets` starts (`blue-orange` / `green-magenta` / `purple-yellow`,
     * plus older aliases `green-purple` / `magenta-lime`) normalize onto the new presets so
     * existing boards keep their starts; legacy candColors-painted networks are migrated by
     * `migrateLegacyTwoNets` using the old palette pairs.
     */
    const TWO_COLOR_PRESETS = [
      { id: 'navy-yellow', a: 'navy', b: 'yellow', aHex: '#123F9E', bHex: '#FFE066', aInk: '#ffffff', bInk: '#16202c', aName: '夜航蓝', bName: '亮黄', label: '夜航蓝/亮黄' },
      { id: 'pine-pink', a: 'pine', b: 'pink', aHex: '#0A5544', bHex: '#86F58E', aInk: '#ffffff', bInk: '#16202c', aName: '深绿', bName: '亮绿', label: '深绿/亮绿' },
      { id: 'plum-green', a: 'plum', b: 'green', aHex: '#6B24C9', bHex: '#FFB8DC', aInk: '#ffffff', bInk: '#16202c', aName: '紫', bName: '亮粉', label: '紫/亮粉' },
      { id: 'red-sky', a: 'red', b: 'sky', aHex: '#991B1B', bHex: '#7DD3FC', aInk: '#ffffff', bInk: '#16202c', aName: '中国红', bName: '晴空蓝', label: '中国红/晴空蓝' },
    ]
    const TWO_PRESET_ALIASES = {
      'blue-orange': 'navy-yellow',
      'green-magenta': 'pine-pink',
      'green-purple': 'pine-pink',
      'purple-yellow': 'plum-green',
      'magenta-lime': 'plum-green',
    }
    const DEFAULT_TWO_COLORS = { a: TWO_COLOR_PRESETS[0].a, b: TWO_COLOR_PRESETS[0].b }
    /** Derived-overlay colour token → rendered box fill/ink + human name. */
    const TWO_COLOR_INFO = {}
    for (const preset of TWO_COLOR_PRESETS) {
      TWO_COLOR_INFO[preset.a] = { fill: preset.aHex, ink: preset.aInk, name: preset.aName, presetId: preset.id, side: 'a' }
      TWO_COLOR_INFO[preset.b] = { fill: preset.bHex, ink: preset.bInk, name: preset.bName, presetId: preset.id, side: 'b' }
    }
    function twoColorInfo(name) {
      return typeof name === 'string' && TWO_COLOR_INFO[name] ? TWO_COLOR_INFO[name] : null
    }
    /** Old preset ids/pairs used by legacy candColors-painted networks (no twoNets field). */
    const LEGACY_TWO_PALETTE = {
      'navy-yellow': [['blue', 'orange']],
      'pine-pink': [['green', 'magenta'], ['green', 'purple']],
      'plum-green': [['purple', 'yellow'], ['magenta', 'lime']],
    }
    const TWO_NET_START_RE = /^(r[1-9]c[1-9]):([1-9])$/

    function normalizeTwoPair(pair) {
      const a = pair && (Array.isArray(pair) ? pair[0] : pair.a)
      const b = pair && (Array.isArray(pair) ? pair[1] : pair.b)
      const ok = (name) => typeof name === 'string' && name !== 'white' && (Boolean(SOFT[name]) || Boolean(TWO_COLOR_INFO[name]))
      if (ok(a) && ok(b) && a !== b) return { a, b }
      return { a: DEFAULT_TWO_COLORS.a, b: DEFAULT_TWO_COLORS.b }
    }

    function twoPresetById(id) {
      let canonical = typeof id === 'string' ? id : ''
      for (let guard = 0; TWO_PRESET_ALIASES[canonical] && guard < 8; guard += 1) canonical = TWO_PRESET_ALIASES[canonical]
      return TWO_COLOR_PRESETS.find((preset) => preset.id === canonical) || TWO_COLOR_PRESETS[0]
    }

    /** Normalize 双色 network definitions: `{ [presetId]: 'rNcM:D' }` (one candidate start per preset). */
    function normalizeTwoNets(raw) {
      const out = {}
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
      for (const preset of TWO_COLOR_PRESETS) {
        // canonical id first, then legacy alias ids (old blue-orange/green-magenta/purple-yellow
        // and older green-purple/magenta-lime); first valid string wins.
        let value = null
        const keys = [preset.id].concat(Object.keys(TWO_PRESET_ALIASES).filter((oldId) => TWO_PRESET_ALIASES[oldId] === preset.id))
        for (const key of keys) {
          if (typeof raw[key] === 'string') { value = raw[key]; break }
        }
        if (typeof value !== 'string') continue
        const m = TWO_NET_START_RE.exec(value.trim())
        if (m) out[preset.id] = m[1] + ':' + m[2]
      }
      return out
    }

    function cloneTwoNets(raw) {
      return normalizeTwoNets(raw)
    }

    /**
     * 双色 display toggles: each preset pair button shows/hides ITS network. Hiding is a
     * view preference (`localStorage`), NOT a start deletion — the start candidate stays in
     * `twoNets`, so clicking the pair again restores the same network. 清除 is intentionally
     * not offered in 双色: cancel one net by clicking its start candidate again, or hide it
     * with its colour pair.
     *
     * 2026-12-26 用户要求「先选中」优先于「隐藏」：每个颜色对同时有「选中（当前用于放起点）」
     * 与「显示/隐藏」两态。点未选中的颜色对（即使它的网正在显示）→ 先选中它、不隐藏；
     * 只有点已选中且显示中的颜色对才隐藏并清掉选中（起点保留）。决策抽成 twoPairClickState()
     * 供 BoardCard 与单测共用。
     */
    const TWO_HIDDEN_KEY = 'sudoku-board:two-hidden:v1'
    function normalizeTwoHidden(raw) {
      const out = []
      if (!Array.isArray(raw)) return out
      for (const item of raw) {
        let id = typeof item === 'string' ? item : ''
        for (let guard = 0; TWO_PRESET_ALIASES[id] && guard < 8; guard += 1) id = TWO_PRESET_ALIASES[id]
        if (TWO_COLOR_PRESETS.some((preset) => preset.id === id) && out.indexOf(id) < 0) out.push(id)
      }
      return out
    }
    function loadTwoHidden() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return []
        return normalizeTwoHidden(JSON.parse(window.localStorage.getItem(TWO_HIDDEN_KEY) || '[]'))
      } catch { return [] }
    }
    function saveTwoHidden(list) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(TWO_HIDDEN_KEY, JSON.stringify(normalizeTwoHidden(list)))
      } catch { /* best-effort */ }
    }
    /** Networks the overlay actually paints: have a start AND are not hidden. */
    function visibleTwoNetsFor(twoNets, hidden) {
      const nets = normalizeTwoNets(twoNets)
      const hiddenList = normalizeTwoHidden(hidden)
      const out = {}
      for (const preset of TWO_COLOR_PRESETS) {
        if (nets[preset.id] && hiddenList.indexOf(preset.id) < 0) out[preset.id] = nets[preset.id]
      }
      return out
    }

    /**
     * 双色颜色对点击决策（2026-12-26 用户要求「先选中」优先于「隐藏」）。
     * 旧逻辑：点已显示但未被选中的颜色对 → 先隐藏它。新规则：
     *   - 未选中的颜色对（不论显示中/已隐藏/未设起点）→ 先设为当前选中；
     *     已隐藏的顺带取消隐藏（显示并选中），显示中的保持显示（只是选中它）；
     *   - 已选中且显示中的颜色对 → 隐藏它并清除选中（起点保留；再点该颜色对 → 重新显示并选中）；
     *   - 已选中但未设起点/未显示 → 保持选中（没有可隐藏的网）。
     * 返回 { action: 'hide' | 'select', selected, hidden, wasShown, wasHidden, hasStart }。
     */
    function twoPairClickState(pairId, selectedPair, hiddenList, twoNets) {
      const id = twoPresetById(pairId).id
      const selectedId = typeof selectedPair === 'string' && selectedPair ? twoPresetById(selectedPair).id : ''
      const nets = normalizeTwoNets(twoNets)
      const hidden = normalizeTwoHidden(hiddenList)
      const hasStart = Boolean(nets[id])
      const hiddenNow = hidden.indexOf(id) >= 0
      const shown = hasStart && !hiddenNow
      if (selectedId === id && shown) {
        return { action: 'hide', selected: '', hidden: hidden.concat([id]), wasShown: true, wasHidden: false, hasStart }
      }
      const nextHidden = hiddenNow ? hidden.filter((item) => item !== id) : hidden
      return { action: 'select', selected: id, hidden: nextHidden, wasShown: shown, wasHidden: hiddenNow, hasStart }
    }

    /**
     * 链 display toggle: hide ALL link lines + source ring without deleting link data
     * (`links` stays in the editor/snapshot, stateId unchanged). A view preference in
     * localStorage (parallel to 双色 hidden pairs). Resets to visible when the board has no
     * links, when links are cleared / board restored, or when the user clicks a candidate in
     * 链 mode to start/extend a chain (auto-show).
     */
    const LINKS_HIDDEN_KEY = 'sudoku-board:links-hidden:v1'
    function loadLinksHidden() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return false
        return window.localStorage.getItem(LINKS_HIDDEN_KEY) === '1'
      } catch { return false }
    }
    function saveLinksHidden(hidden) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(LINKS_HIDDEN_KEY, hidden ? '1' : '0')
      } catch { /* best-effort */ }
    }

    /**
     * 双色 network plan from ONE candidate start: BFS the strong-relation graph from
     * `start` (`'rNcM:D'`), alternating the pair's A/B colours. Only the connected
     * component containing the start candidate is included; an isolated or missing
     * start candidate → empty network. Odd-cycle same-colour edges are reported in
     * `conflicts` (deduped `a|b` keys). The start candidate is the root and gets colour A.
     */
    function strongTwoColorPlan(model, start, pair) {
      const two = normalizeTwoPair(pair)
      const adj = strongRelationGraph(model)
      const m = TWO_NET_START_RE.exec(typeof start === 'string' ? start.trim() : '')
      const startId = m ? m[1] + ':' + m[2] : ''
      if (!startId || !adj.has(startId)) return { start: startId, nodes: [], colors: new Map(), conflicts: [], roots: [] }
      const colors = new Map()
      const reached = new Set()
      const conflicts = []
      const seen = new Set()
      colors.set(startId, two.a)
      reached.add(startId)
      const queue = [startId]
      for (let qi = 0; qi < queue.length; qi += 1) {
        const cur = queue[qi]
        const curColor = colors.get(cur)
        for (const nb of [...adj.get(cur)].sort()) {
          if (!colors.has(nb)) { colors.set(nb, curColor === two.a ? two.b : two.a); reached.add(nb); queue.push(nb) }
          else if (colors.get(nb) === curColor) {
            const key = cur < nb ? cur + '|' + nb : nb + '|' + cur
            if (!seen.has(key)) { seen.add(key); conflicts.push(key) }
          }
        }
      }
      conflicts.sort()
      return { start: startId, nodes: [...reached].sort(), colors, conflicts, roots: [startId] }
    }

    /**
     * Resolve the 双色 overlay for the CURRENT board:
     * - every preset with a start gets its strong network (computed fresh from the
     *   current candidates → automatically reactive to board/candidate changes);
     * - network colours override manual `candColors` (including white 双值 boxes)
     *   inside the network; candidates outside networks keep their candColors;
     * - if two networks overlap (e.g. two components merged after a board change),
     *   presets later in TWO_COLOR_PRESETS win and `overlaps` records the clashing nodes.
     * Returns { colors (merged), layers, owner, overlaps, nets, networkCount, netNodeCount }.
     */
    function resolveTwoColorLayers(model, twoNets, candColors) {
      const nets = normalizeTwoNets(twoNets)
      const base = cloneCandColors(candColors)
      const colors = cloneCandColors(candColors)
      const owner = {}
      const overlaps = []
      const layers = TWO_COLOR_PRESETS.map((preset) => {
        const start = nets[preset.id] || ''
        const plan = start ? strongTwoColorPlan(model, start, preset) : { start: '', nodes: [], colors: new Map(), conflicts: [], roots: [] }
        return { preset, start, nodes: plan.nodes, colors: plan.colors, conflicts: plan.conflicts, active: plan.nodes.length > 0 }
      })
      for (const layer of layers) {
        if (!layer.nodes.length) continue
        for (const node of layer.nodes) {
          const prev = owner[node]
          if (prev && prev !== layer.preset.id) overlaps.push({ node, from: prev, to: layer.preset.id })
          owner[node] = layer.preset.id
          const parts = node.split(':')
          if (!colors[parts[0]]) colors[parts[0]] = {}
          colors[parts[0]][parts[1]] = layer.colors.get(node)
        }
      }
      return { colors, base, layers, owner, overlaps, nets, networkCount: layers.filter((layer) => layer.active).length, netNodeCount: Object.keys(owner).length }
    }

    /**
     * One-time migration for boards created before the dedicated 双色 tool: if a legacy
     * card has no `twoNets` field but its candColors contain a complete strong network
     * painted with a preset pair (e.g. the r1c2:4 blue/orange demo), infer the preset
     * start(s), move those pair colours out of candColors (they become derived overlay
     * colours) and keep all other candidate colours (e.g. white 双值 boxes).
     */
    function migrateLegacyTwoNets(editor, model) {
      if (!editor || !model) return editor
      if (model.twoNets !== undefined) return editor
      if (Object.keys(normalizeTwoNets(editor.twoNets)).length > 0) return editor
      if (countCandColors(editor.candColors) === 0) return editor
      const remaining = cloneCandColors(editor.candColors)
      const nets = {}
      let changed = false
      for (const preset of TWO_COLOR_PRESETS) {
        const adj = strongRelationGraph(model)
        let found = null
        // Old cards painted the network directly into candColors with the old palette
        // names (blue/orange, green/magenta, purple/yellow; plus the older green/purple and
        // magenta/lime variants). Try those pairs before moving the colours to twoNets.
        for (const [oldA, oldB] of (LEGACY_TWO_PALETTE[preset.id] || [])) {
          for (const start of [...adj.keys()].sort()) {
            const plan = strongTwoColorPlan(model, start, { a: oldA, b: oldB })
            if (plan.nodes.length < 2) continue
            const matches = plan.nodes.every((id) => {
              const parts = id.split(':')
              return candColorAt(remaining, parts[0], Number(parts[1])) === plan.colors.get(id)
            })
            if (matches) { found = { start, plan }; break }
          }
          if (found) break
        }
        if (!found) continue
        nets[preset.id] = found.start
        changed = true
        for (const node of found.plan.nodes) {
          const parts = node.split(':')
          if (remaining[parts[0]]) {
            delete remaining[parts[0]][parts[1]]
            if (Object.keys(remaining[parts[0]]).length === 0) delete remaining[parts[0]]
          }
        }
      }
      if (!changed) return editor
      return Object.assign({}, editor, { twoNets: nets, candColors: remaining })
    }

    /**
     * 双值 white plan: every bi-local candidate gets white EXCEPT candidates that already
     * carry another candidate colour (they are `skipped` / preserved; 双值 never overwrites
     * an existing colour). `target` = uncoloured + already-white nodes (setting white on
     * already-white is a no-op); `whites` = currently white nodes.
     */
    function biLocalWhitePlan(model, candColors) {
      const keys = [...biLocalKeysForModel(model)].sort()
      const target = []
      const skipped = []
      const whites = []
      for (const id of keys) {
        const parts = id.split(':')
        const color = candColorAt(candColors, parts[0], Number(parts[1]))
        if (color === 'white') { whites.push(id); target.push(id) }
        else if (color === '') target.push(id)
        else skipped.push(id)
      }
      return { keys, target, skipped, whites }
    }

    const BILOCAL_AUTO_KEY = 'sudoku-board:bilocal-auto:v1'

    /** 双值 auto-follow preference: a board that already carries white boxes ALWAYS counts as
     *  enabled (so a stored '0' from an earlier board never leaves existing whites stale on a
     *  later white-bearing card); otherwise the stored flag decides. */
    function loadBiLocalAuto(candColors) {
      if (countCandColorName(candColors, 'white') > 0) return true
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem(BILOCAL_AUTO_KEY)
          if (raw === '1') return true
          if (raw === '0') return false
        }
      } catch { /* ignore */ }
      return false
    }

    function saveBiLocalAuto(on) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(BILOCAL_AUTO_KEY, on ? '1' : '0')
      } catch { /* ignore */ }
    }

    // 只删候选 (candidate delete-only) tool preference: when ON, candidate-mode 1–9 only
    // removes existing candidates (never adds or converts fills); 清空 clears candidate
    // marks only; 全标 still fills; no-selection digits still toggle highlight. Persisted
    // as a browser preference (like 双值 auto-follow), NOT board state; 重做 keeps it.
    const CANDIDATE_DELETE_ONLY_KEY = 'sudoku-board:candidate-delete-only:v1'
    function loadCandidateDeleteOnly() {
      try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage.getItem(CANDIDATE_DELETE_ONLY_KEY) === '1'
      } catch { /* ignore */ }
      return false
    }
    function saveCandidateDeleteOnly(on) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(CANDIDATE_DELETE_ONLY_KEY, on ? '1' : '0')
      } catch { /* ignore */ }
    }

    /**
     * Reactive 双值 whites: re-evaluate the current bi-local set and reconcile ONLY the
     * `white` candidate colours — whites on candidates that are no longer bi-local are
     * removed; uncoloured bi-local candidates get white; candidates with another colour
     * are never overwritten (skipped/preserved). Other colours are untouched; returns the
     * same editor reference when nothing changes (safe for effects).
     */
    function syncBiLocalWhites(editor, model) {
      const keys = biLocalKeysForModel(model)
      const next = cloneCandColors(editor.candColors)
      let changed = false
      for (const cell of Object.keys(next)) {
        for (const d of Object.keys(next[cell])) {
          if (next[cell][d] === 'white' && !keys.has(cell + ':' + d)) { delete next[cell][d]; changed = true }
        }
        if (Object.keys(next[cell]).length === 0) delete next[cell]
      }
      for (const id of [...keys].sort()) {
        const parts = id.split(':')
        const cell = parts[0]
        const d = parts[1]
        const existing = next[cell] && next[cell][d]
        if (existing === undefined) {
          if (!next[cell]) next[cell] = {}
          next[cell][d] = 'white'
          changed = true
        }
      }
      if (!changed) return editor
      return Object.assign({}, editor, { candColors: next })
    }
