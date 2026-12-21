/**
 * "ours" 候选步引擎 —— 本地强制链 / 西尾式反证搜索。
 *
 * 与 HoDoKu / sudoku.coach 并列的第三个解题候选来源：
 *   - 对每个候选做「假设为真 → 单候选传播（裸单 + 隐单）→ 矛盾」；
 *   - 按矛盾类型分类：
 *       NO PLACE（某行/列/宫某数字没地方放）→ 西尾式（nishio / 西尾强制链·网）
 *       EMPTY（某格无候选） / DUP（同行列宫重复）→ 强制链/网（forcing-chain）
 *   - 也对每个候选做「假设为假 → 矛盾 ⇒ 该候选必真」的落子搜索（placements）。
 *
 * 纯函数、无依赖；输入为 sudoku-board 的 state（values / givens / candidates）。
 * 说明：user 模式严格使用 state.candidates（用户盘面）；full 模式用 givens+values 重算全量合法候选。
 */

export const ALL_CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) ALL_CELLS.push(`r${r}c${c}`)

export const PEERS = new Map()
for (const cell of ALL_CELLS) {
  const r = Number(cell[1]); const c = Number(cell[3]); const set = new Set()
  for (let i = 1; i <= 9; i += 1) { set.add(`r${r}c${i}`); set.add(`r${i}c${c}`) }
  const br = Math.floor((r - 1) / 3) * 3 + 1; const bc = Math.floor((c - 1) / 3) * 3 + 1
  for (let rr = br; rr < br + 3; rr += 1) for (let cc = bc; cc < bc + 3; cc += 1) set.add(`r${rr}c${cc}`)
  set.delete(cell)
  PEERS.set(cell, set)
}

export const UNITS = []
for (let r = 1; r <= 9; r += 1) UNITS.push({ kind: 'row', index: r, zh: `第${r}行`, cells: ALL_CELLS.filter((c) => Number(c[1]) === r) })
for (let c = 1; c <= 9; c += 1) UNITS.push({ kind: 'col', index: c, zh: `第${c}列`, cells: ALL_CELLS.filter((x) => Number(x[3]) === c) })
for (const br of [1, 4, 7]) for (const bc of [1, 4, 7]) {
  const cells = []
  for (let r = br; r < br + 3; r += 1) for (let c = bc; c < bc + 3; c += 1) cells.push(`r${r}c${c}`)
  UNITS.push({ kind: 'box', index: `${br},${bc}`, zh: `第${Math.floor((br - 1) / 3) * 3 + Math.floor((bc - 1) / 3) + 1}宫`, cells })
}
const UNIT_OF = (kind, index) => UNITS.find((u) => u.kind === kind && String(u.index) === String(index))

export function parseValues(state) {
  const placed = new Map()
  const givens = state && state.givens && typeof state.givens === 'object' ? state.givens : {}
  for (const [k, v] of Object.entries(givens || {})) placed.set(k, Number(v))
  const values = state && state.values && typeof state.values === 'object' ? state.values : {}
  for (const [k, v] of Object.entries(values || {})) placed.set(k, Number(v))
  return placed
}

export function legalCandidates(placed) {
  const out = new Map()
  for (const cell of ALL_CELLS) {
    if (placed.has(cell)) continue
    const used = new Set()
    for (const p of PEERS.get(cell)) if (placed.has(p)) used.add(placed.get(p))
    const set = new Set()
    for (let d = 1; d <= 9; d += 1) if (!used.has(d)) set.add(d)
    out.set(cell, set)
  }
  return out
}

/** Build {placed, candidates} for mode 'user' (state.candidates) or 'full' (legal candidates). */
export function buildCandidateState(state, mode = 'user') {
  const placed = parseValues(state)
  const raw = state && state.candidates && typeof state.candidates === 'object' ? state.candidates : {}
  const candidates = new Map()
  for (const cell of ALL_CELLS) {
    if (placed.has(cell)) continue
    let set
    if (mode === 'full') set = legalCandidates(placed).get(cell) || new Set()
    else {
      const arr = Array.isArray(raw[cell]) ? raw[cell] : (raw[cell] && Array.isArray(raw[cell].candidates) ? raw[cell].candidates : [])
      set = new Set(arr.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 9))
    }
    candidates.set(cell, set)
  }
  return { placed, candidates }
}

const cloneState = (st) => ({
  placed: new Map(st.placed),
  candidates: new Map([...st.candidates].map(([k, v]) => [k, new Set(v)])),
})

const candCount = (st) => { let n = 0; for (const s of st.candidates.values()) n += s.size; return n }

/**
 * Propagate singles (naked + hidden) from a cloned state.
 * Returns { contradiction: null | {type:'EMPTY'|'DUP'|'NO PLACE', ...}, steps: [...] }
 * steps items: {op:'naked'|'hidden', cell, digit, unit?}
 */
export function propagate(st) {
  const steps = []
  let changed = true
  while (changed) {
    changed = false
    // naked singles (iterate in row-major cell order; sets may shrink during the pass)
    for (const cell of ALL_CELLS) {
      if (st.placed.has(cell)) continue
      const ds = st.candidates.get(cell)
      if (!ds) continue
      if (ds.size === 0) return { contradiction: { type: 'EMPTY', cell }, steps }
      if (ds.size === 1) {
        const digit = [...ds][0]
        st.placed.set(cell, digit); st.candidates.delete(cell)
        steps.push({ op: 'naked', cell, digit })
        for (const p of PEERS.get(cell)) {
          if (st.placed.has(p) && st.placed.get(p) === digit) return { contradiction: { type: 'DUP', cell, digit, peer: p }, steps }
          if (st.candidates.has(p) && st.candidates.get(p).has(digit)) {
            st.candidates.get(p).delete(digit)
            if (st.candidates.get(p).size === 0) return { contradiction: { type: 'EMPTY', cell: p, digit, cause: cell }, steps }
          }
        }
        changed = true
      }
    }
    // hidden singles (rows, cols, boxes; a pass may place several before re-scanning)
    for (const unit of UNITS) {
      for (let d = 1; d <= 9; d += 1) {
        const hits = []
        let already = false
        for (const cell of unit.cells) {
          if (st.placed.has(cell)) { if (st.placed.get(cell) === d) { already = true; break } continue }
          const ds = st.candidates.get(cell)
          if (ds && ds.has(d)) hits.push(cell)
        }
        if (already) continue
        if (hits.length === 0) return { contradiction: { type: 'NO PLACE', unit: { kind: unit.kind, index: unit.index, zh: unit.zh }, digit: d }, steps }
        if (hits.length === 1) {
          const cell = hits[0]
          st.placed.set(cell, d); st.candidates.delete(cell)
          steps.push({ op: 'hidden', cell, digit: d, unit: { kind: unit.kind, index: unit.index, zh: unit.zh } })
          for (const p of PEERS.get(cell)) {
            if (st.placed.has(p) && st.placed.get(p) === d) return { contradiction: { type: 'DUP', cell, digit: d, peer: p }, steps }
            if (st.candidates.has(p) && st.candidates.get(p).has(d)) {
              st.candidates.get(p).delete(d)
              if (st.candidates.get(p).size === 0) return { contradiction: { type: 'EMPTY', cell: p, digit: d, cause: cell }, steps }
            }
          }
          changed = true
        }
      }
    }
  }
  return { contradiction: null, steps }
}

function modKey(st) {
  // canonical candidate-state key (placed + candidates) for cycle checks
  let s = ''
  for (const cell of ALL_CELLS) s += (st.placed.has(cell) ? String(st.placed.get(cell)) : '.')
  s += '|'
  for (const cell of ALL_CELLS) s += st.candidates.has(cell) ? [...st.candidates.get(cell)].sort().join('') + ',' : ''
  return s
}

function stepText(steps, start) {
  const parts = []
  for (const s of steps) {
    if (s.op === 'naked') parts.push(`${s.cell}=${s.digit}`)
    else if (s.op === 'hidden') parts.push(`${s.cell}=${s.digit}（${s.unit.zh}${s.digit}唯一）`)
  }
  return parts.join(' → ')
}

const ROW_MAJOR = (cell) => (Number(cell[1]) - 1) * 9 + (Number(cell[3]) - 1)
const byCellDigit = (a, b) => ROW_MAJOR(a.cell) - ROW_MAJOR(b.cell) || a.digit - b.digit

/**
 * Find all "assume candidate true → contradiction" eliminations.
 * @param {object} state board state (values/givens/candidates)
 * @param {{mode?:'user'|'full', limit?:number, maxSteps?:number}} opts
 */
export function findForcingEliminations(state, opts = {}) {
  const mode = opts.mode || 'user'
  const limit = opts.limit || 20
  const base = buildCandidateState(state, mode)
  const out = []
  const all = []
  for (const cell of ALL_CELLS) {
    if (base.placed.has(cell)) continue
    const ds = base.candidates.get(cell)
    if (!ds) continue
    for (const digit of [...ds].sort((a, b) => a - b)) all.push({ cell, digit })
  }
  for (const { cell, digit } of all) {
    const st = cloneState(base)
    // assume true
    st.placed.set(cell, digit); st.candidates.delete(cell)
    const steps = [{ op: 'assume', cell, digit }]
    let contradiction = null
    for (const p of PEERS.get(cell)) {
      if (st.placed.has(p) && st.placed.get(p) === digit) { contradiction = { type: 'DUP', cell, digit, peer: p }; break }
      if (st.candidates.has(p) && st.candidates.get(p).has(digit)) {
        st.candidates.get(p).delete(digit)
        if (st.candidates.get(p).size === 0) { contradiction = { type: 'EMPTY', cell: p, digit, cause: cell }; break }
      }
    }
    if (!contradiction) {
      const r = propagate(st)
      steps.push(...r.steps)
      contradiction = r.contradiction
    }
    if (!contradiction) continue
    steps.push({ op: 'contradiction', ...contradiction })
    const kind = contradiction.type === 'NO PLACE' ? 'nishio' : 'forcing-chain'
    const explanation = buildExplanation(cell, digit, contradiction, kind, steps)
    out.push({
      engine: 'ours',
      mode,
      kind, // 'nishio' | 'forcing-chain'
      technique: kind,
      techniqueZh: kind === 'nishio' ? '西尾式强制链/网（单元无位置）' : '强制链/网（某格无候选/重复）',
      start: { cell, digit },
      eliminations: [{ cell, digit }],
      placements: [],
      stepsCount: steps.length - 1, // exclude assume? no: count forced steps + contradiction as 1
      depth: steps.length,
      steps,
      contradiction,
      explanation,
    })
  }
  out.sort((a, b) => a.depth - b.depth || byCellDigit(a.start, b.start))
  // keep best per starting candidate (each candidate appears once anyway)
  const seen = new Set()
  const uniq = []
  for (const c of out) {
    const k = `${c.start.cell}:${c.start.digit}`
    if (seen.has(k)) continue
    seen.add(k); uniq.push(c)
  }
  return { mode, total: uniq.length, candidates: uniq.slice(0, limit) }
}

function buildExplanation(cell, digit, contradiction, kind, steps) {
  const chain = steps.filter((s) => s.op !== 'assume' && s.op !== 'contradiction')
  const chainText = chain.map((s) => s.op === 'naked' ? `${s.cell}=${s.digit}` : `${s.cell}=${s.digit}（${s.unit.zh}${s.digit}唯一）`).join(' → ')
  const head = `假设 ${cell}=${digit}${chain.length ? '：' + chainText : ''}`
  if (contradiction.type === 'NO PLACE') {
    return `${head} → ${contradiction.unit.zh}里数字 ${contradiction.digit} 无处可放，矛盾 ⇒ ${cell}≠${digit}（西尾强制链/网）`
  }
  if (contradiction.type === 'EMPTY') {
    const why = contradiction.cause ? `（被 ${contradiction.cause}=${contradiction.digit} 排除）` : ''
    return `${head} → ${contradiction.cell} 没有候选${why}，矛盾 ⇒ ${cell}≠${digit}（强制链/网）`
  }
  return `${head} → ${contradiction.cell}=${digit} 与 ${contradiction.peer}=${digit} 重复，矛盾 ⇒ ${cell}≠${digit}`
}

/**
 * Find all "assume candidate false → contradiction ⇒ candidate true" placements.
 */
export function findForcingPlacements(state, opts = {}) {
  const mode = opts.mode || 'user'
  const limit = opts.limit || 20
  const base = buildCandidateState(state, mode)
  const out = []
  for (const cell of ALL_CELLS) {
    if (base.placed.has(cell)) continue
    const ds = base.candidates.get(cell)
    if (!ds) continue
    for (const digit of [...ds].sort((a, b) => a - b)) {
      if (ds.size === 1) continue // naked single; not a forcing placement
      const st = cloneState(base)
      st.candidates.get(cell).delete(digit)
      const steps = [{ op: 'assumeFalse', cell, digit }]
      let contradiction = null
      if (st.candidates.get(cell).size === 0) contradiction = { type: 'EMPTY', cell, digit }
      if (!contradiction) {
        const r = propagate(st)
        steps.push(...r.steps)
        contradiction = r.contradiction
      }
      if (!contradiction) continue
      steps.push({ op: 'contradiction', ...contradiction })
      out.push({
        engine: 'ours',
        mode,
        kind: 'forcing-placement',
        technique: contradiction.type === 'NO PLACE' ? 'nishio' : 'forcing-chain',
        techniqueZh: '反证落子（假设候选为假→矛盾）',
        start: { cell, digit },
        forced: { cell, digit },
        eliminations: [],
        placements: [{ cell, digit }],
        depth: steps.length,
        steps,
        contradiction,
        explanation: `假设 ${cell}≠${digit} → 矛盾 ⇒ ${cell}=${digit}`,
      })
    }
  }
  out.sort((a, b) => a.depth - b.depth || byCellDigit(a.start, b.start))
  return { mode, total: out.length, placements: out.slice(0, limit) }
}

/** Compact summary for human output. */
export function summarizeForcing(result, { maxItems = 8 } = {}) {
  const lines = []
  const items = result.candidates || result.placements || []
  lines.push(`engine=ours mode=${result.mode} total=${result.total} shown=${Math.min(items.length, maxItems)}`)
  for (const c of items.slice(0, maxItems)) {
    lines.push(`  [${c.kind}] ${c.start.cell}:${c.start.digit}  (${c.depth} 步)`)
    lines.push(`      ${c.explanation}`)
  }
  return lines.join('\n')
}
