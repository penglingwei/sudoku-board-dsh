/**
 * 数独 · 测试开发页（/test/）— 2026-12-27 晚（续五）
 *
 * 测试链路：地址（Nx36/Nx34/Nx25…，斜杠分隔）→ 载入盘面（全标候选）→ 候选多选 → 点技巧按钮
 * → 用 lib/techniques.mjs 的检测器按所选候选框校验（未选＝整盘）→ 命中即触发删数/填数
 * （应用 + 红线 ghost + 命中说明）→ 可撤销 / 重载 / 复制测试记录。
 *
 * 工具模块默认就是「候选多选」：点候选框＝选中/取消（不选格）；多选后点三剑鱼 / XY-Wing / X链…
 * 本页只读内置题库 + 本地纯函数技巧引擎，不写主站保存状态、不触发任何网络请求。
 */
import { BUILTIN_PUZZLES } from '../src/puzzles.js'
import { TECHNIQUES, getTechnique } from '../../dsh/plugins/sudoku-board/lib/techniques-catalog.mjs'
import { detectTechnique } from '../../dsh/plugins/sudoku-board/lib/techniques.mjs'
import { DEFAULT_TEST_CHAIN, parseTestAddressTokens, parseTestChainFromUrl } from '../../dsh/plugins/sudoku-board/lib/test-chain.mjs'

const ALL_CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) ALL_CELLS.push('r' + r + 'c' + c)
const CELL_INDEX = new Map(ALL_CELLS.map((cell, i) => [cell, i]))
const PUZZLE_BY_ID = new Map(BUILTIN_PUZZLES.map((p) => [p.id, p]))
const PEERS = (() => {
  const out = {}
  for (const cell of ALL_CELLS) {
    const r = +cell[1], c = +cell[3]
    const set = new Set()
    for (let i = 1; i <= 9; i += 1) { set.add('r' + r + 'c' + i); set.add('r' + i + 'c' + c) }
    const br = Math.floor((r - 1) / 3) * 3 + 1, bc = Math.floor((c - 1) / 3) * 3 + 1
    for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) set.add('r' + (br + i) + 'c' + (bc + j))
    set.delete(cell)
    out[cell] = [...set]
  }
  return out
})()
const cellIndexOf = (cell) => CELL_INDEX.get(cell) ?? -1
const byCellDigit = (a, b) => {
  const [ca, da] = a.split(':'); const [cb, db] = b.split(':')
  return (cellIndexOf(ca) - cellIndexOf(cb)) || (Number(da) - Number(db))
}
const uniqCellsRowMajor = (keys) => {
  const set = new Set(keys.map((k) => k.split(':')[0]))
  return [...set].sort((a, b) => cellIndexOf(a) - cellIndexOf(b))
}
const cloneValues = (v) => Object.assign({}, v)
const cloneCands = (c) => { const out = {}; for (const k of Object.keys(c)) out[k] = c[k].slice(); return out }
const escapeHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))

/* ------------------------------------------------------------------ techniques UI */

const TECH_GROUPS = [
  ['fish', '鱼（三剑鱼 / X翼 / 水母）'],
  ['wings', '翼（XY-Wing / W-Wing / XYZ-Wing）'],
  ['chains', '链（X链 / XY链）'],
  ['single-digit', '单数结构（摩天楼 / 双线风筝 / 起重机）'],
  ['subsets', '数组（数对 / 三数组 / 四数组）'],
  ['intersections', '区块排除法'],
  ['coloring', '染色'],
  ['uniqueness', '唯一性（唯一矩形 / BUG+1）'],
  ['finned-fish', '带鳍鱼'],
  ['singles', '单数 / 余数'],
]
const TECH_LABELS = {
  'swordfish': '三剑鱼',
  'x-wing': 'X翼（二阶鱼）',
  'jellyfish': '水母（四阶鱼）',
  'finned-x-wing': '带鳍 X翼',
  'finned-swordfish': '带鳍三剑鱼',
  'finned-jellyfish': '带鳍水母',
  'y-wing': 'XY-Wing',
  'xyz-wing': 'XYZ-Wing',
  'w-wing': 'W-Wing',
  'x-chain': 'X链',
  'xy-chain': 'XY链',
  'skyscraper': '摩天楼',
  'two-string-kite': '双线风筝',
  'crane': '起重机',
  'simple-coloring': '简单着色',
  'unique-rectangle': '唯一矩形',
  'unique-rectangle-1': '唯一矩形 1',
  'unique-rectangle-2': '唯一矩形 2',
  'bug-plus-one': 'BUG+1',
  'locked-candidate': '区块排除法',
}
const techLabel = (t) => TECH_LABELS[t.id] || t.zh
const techButtons = (() => {
  const supported = TECHNIQUES.filter((t) => t.supported !== false)
  const byGroup = new Map()
  for (const t of supported) {
    if (!byGroup.has(t.group)) byGroup.set(t.group, [])
    byGroup.get(t.group).push(t)
  }
  const groups = []
  for (const [g, label] of TECH_GROUPS) {
    if (byGroup.has(g)) { groups.push([g, label, byGroup.get(g)]); byGroup.delete(g) }
  }
  for (const [g, list] of byGroup) groups.push([g, g, list])
  return groups
})()
const SUPPORTED_TECH_COUNT = techButtons.reduce((n, [, , list]) => n + list.length, 0)

/* ------------------------------------------------------------------ page state */

const PRESETS = [
  { id: 'Nx36', hint: '三剑鱼' },
  { id: 'Nx34', hint: 'XY-Wing' },
  { id: 'Nx25', hint: 'X链' },
  { id: 'Nx49', hint: 'W-Wing' },
  { id: 'Nx53', hint: '剑鱼/X翼' },
  { id: 'Nx55', hint: 'X翼/X链' },
]

const state = {
  chainIds: [],
  activeIndex: 0,
  contexts: new Map(),
  log: [],
  notice: null,
  reportText: '',
  showReport: false,
  version: 'dev',
}

function freshBoard(puzzle) {
  const values = Object.assign({}, puzzle.givens)
  const candidates = {}
  for (const cell of ALL_CELLS) {
    if (values[cell]) continue
    const used = new Set()
    for (const q of PEERS[cell]) if (values[q]) used.add(values[q])
    candidates[cell] = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d))
  }
  const ghosts = new Set()
  const pattern = new Set()
  return { values, candidates, ghosts, pattern }
}

function makeContext(id) {
  const puzzle = PUZZLE_BY_ID.get(id)
  const b = freshBoard(puzzle)
  return { id, puzzle, values: b.values, candidates: b.candidates, ghosts: b.ghosts, pattern: b.pattern, history: [], selection: new Set(), result: null }
}
const activeCtx = () => state.contexts.get(state.chainIds[state.activeIndex])
const ctxFor = (id) => {
  if (!state.contexts.has(id)) state.contexts.set(id, makeContext(id))
  return state.contexts.get(id)
}

/* ------------------------------------------------------------------ DOM refs */

const $ = (sel, root = document) => root.querySelector(sel)
const $all = (sel, root = document) => [...root.querySelectorAll(sel)]
const el = {
  form: $('[data-dev-addr-form]'), addrInput: $('[data-dev-address-input]'),
  chain: $('[data-dev-chain]'), presets: $('[data-dev-presets]'), notice: $('[data-dev-notice]'),
  prev: $('[data-dev-prev]'), next: $('[data-dev-next]'),
  board: $('[data-dev-board]'), boardAddr: $('[data-dev-board-addr]'), boardTitle: $('[data-dev-board-title]'),
  givenCount: $('[data-dev-given-count]'), candCount: $('[data-dev-cand-count]'), selCount: $('[data-dev-sel-count]'),
  undo: $('[data-dev-undo]'), reset: $('[data-dev-reset]'), copy: $('[data-dev-copy]'),
  selChips: $('[data-dev-sel-chips]'), selClear: $('[data-dev-sel-clear]'),
  result: $('[data-dev-result]'), techGroups: $('[data-dev-tech-groups]'),
  log: $('[data-dev-log]'), logCount: $('[data-dev-log-count]'),
  reportBox: $('[data-dev-report-box]'), reportText: $('[data-dev-report-text]'),
  version: $('[data-dev-version]'),
}

/* ------------------------------------------------------------------ helpers */

function setNotice(msg, tone = 'info') {
  state.notice = msg ? { msg: String(msg), tone } : null
  renderNotice()
}
function renderNotice() {
  if (!state.notice) { el.notice.hidden = true; el.notice.textContent = ''; el.notice.className = 'dev-notice'; return }
  el.notice.hidden = false
  el.notice.textContent = state.notice.msg
  el.notice.className = 'dev-notice' + (state.notice.tone === 'error' ? ' is-error' : state.notice.tone === 'ok' ? ' is-ok' : '')
}
function syncUrl() {
  try {
    const qs = '?addresses=' + encodeURIComponent(state.chainIds.join('/'))
    window.history.replaceState(null, '', window.location.pathname + qs)
  } catch { /* ignore */ }
}
function addrStats(id) {
  const entries = state.log.filter((e) => e.addr === id)
  let elims = 0, places = 0
  for (const e of entries) {
    if (e.undone) continue
    elims += (e.eliminations || []).length
    places += (e.placements || []).length
  }
  return { tested: entries.length, elims, places }
}
function statusBadge(status) {
  return { hit: '命中', inert: '成立', elsewhere: '未在所选', miss: '未命中', undo: '撤销', error: '错误' }[status] || status
}

/* ------------------------------------------------------------------ chain */

function applyChain(ids, { activeId = null, notice = null, keepNotice = false } = {}) {
  const list = []
  for (const id of ids) if (!list.includes(id)) list.push(id)
  if (!list.length) list.push(...DEFAULT_TEST_CHAIN)
  state.chainIds = list
  state.contexts = new Map(list.map((id) => [id, state.contexts.has(id) ? state.contexts.get(id) : makeContext(id)]))
  const idx = activeId ? list.indexOf(activeId) : 0
  state.activeIndex = idx >= 0 ? idx : 0
  el.addrInput.value = list.join('/')
  state.reportText = ''
  state.showReport = false
  if (!keepNotice) { state.notice = notice; renderNotice() }
  syncUrl()
  render()
}

function switchAddress(id) {
  const idx = state.chainIds.indexOf(id)
  if (idx < 0 || idx === state.activeIndex) return
  state.activeIndex = idx
  state.notice = null
  renderNotice()
  render()
}

function submitAddressInput() {
  const raw = el.addrInput.value
  const parsed = parseTestAddressTokens(raw)
  const valid = parsed.addresses.filter((id) => PUZZLE_BY_ID.has(id))
  const bad = [...parsed.unknown, ...parsed.addresses.filter((id) => !PUZZLE_BY_ID.has(id))]
  if (!valid.length) {
    setNotice('未识别地址：' + (bad.length ? bad.join('、') : raw || '（空）') + '。请用内置题号 Nx25–Nx55（如 Nx36/Nx34/Nx25；Nx35 不存在）。', 'error')
    return
  }
  applyChain(valid, {
    activeId: valid[0],
    notice: bad.length ? '已忽略未识别地址：' + bad.join('、') + '（仅支持内置题号 Nx25–Nx55）' : null,
  })
}

function togglePreset(id) {
  if (!PUZZLE_BY_ID.has(id)) return
  if (state.chainIds.includes(id)) { switchAddress(id); return }
  const ids = [...state.chainIds, id]
  state.activeIndex = ids.indexOf(id)
  state.chainIds = ids
  state.contexts.set(id, state.contexts.get(id) || makeContext(id))
  el.addrInput.value = ids.join('/')
  state.notice = null
  renderNotice()
  syncUrl()
  render()
}

/* ------------------------------------------------------------------ selection & techniques */

function toggleCand(key) {
  const ctx = activeCtx()
  const [cell, digit] = key.split(':')
  if (!ctx.candidates[cell] || !ctx.candidates[cell].includes(Number(digit))) return
  if (ctx.selection.has(key)) ctx.selection.delete(key)
  else ctx.selection.add(key)
  // 调整选择时清掉上一轮的模式高亮与结果（ghost 保留：那是已删候选的痕迹）
  ctx.pattern.clear()
  ctx.result = null
  state.notice = null
  renderNotice()
  render()
}

function clearSelection() {
  const ctx = activeCtx()
  if (!ctx.selection.size) return
  ctx.selection.clear()
  ctx.pattern.clear()
  ctx.result = null
  render()
}

function applyHit(ctx, res, techId, selKeys) {
  const entry = getTechnique(techId)
  const label = techLabel(entry)
  const histories = {
    values: cloneValues(ctx.values), candidates: cloneCands(ctx.candidates),
    ghosts: [...ctx.ghosts], pattern: [...ctx.pattern],
  }
  const appliedElims = []
  for (const e of res.eliminations || []) {
    const list = ctx.candidates[e.cell]
    if (list && list.includes(e.digit)) {
      ctx.candidates[e.cell] = list.filter((d) => d !== e.digit)
      ctx.ghosts.add(e.cell + ':' + e.digit)
      appliedElims.push({ cell: e.cell, digit: e.digit })
    }
  }
  const appliedPl = []
  for (const p of res.placements || []) {
    if (ctx.values[p.cell]) continue
    ctx.values[p.cell] = p.digit
    delete ctx.candidates[p.cell]
    for (const g of [...ctx.ghosts]) if (g.startsWith(p.cell + ':')) ctx.ghosts.delete(g)
    for (const q of PEERS[p.cell]) {
      if (ctx.values[q]) continue
      if (ctx.candidates[q] && ctx.candidates[q].includes(p.digit)) ctx.candidates[q] = ctx.candidates[q].filter((d) => d !== p.digit)
      ctx.ghosts.delete(q + ':' + p.digit)
    }
    appliedPl.push({ cell: p.cell, digit: p.digit })
  }
  const pat = new Set(res.patternCells || [])
  for (const p of appliedPl) pat.add(p.cell)
  ctx.pattern = pat
  ctx.selection.clear()
  const wholeBoard = !selKeys.length
  const explanations = (res.matches || []).map((m) => m.explanation).filter(Boolean)
  const elimText = appliedElims.map((e) => e.cell + ':' + e.digit).join('、')
  const placeText = appliedPl.map((p) => p.cell + '=' + p.digit).join('、')
  let text = (wholeBoard ? '整盘查找命中（未选候选框）' : '命中') + '：' + label
  if (elimText) text += '，删 ' + elimText
  if (placeText) text += '，填 ' + placeText
  text += '（已应用）。'
  if (explanations.length) text += (explanations.length > 1 ? '共 ' + explanations.length + ' 处：' : '') + explanations.join('；')
  const result = {
    status: 'hit', techId, label, en: entry.en, text,
    eliminations: appliedElims, placements: appliedPl, patternCells: [...pat],
  }
  const logEntry = {
    addr: ctx.id, techId, label, en: entry.en, sel: selKeys.slice(), status: 'hit',
    eliminations: appliedElims, placements: appliedPl, patternCells: [...pat], undo: false,
  }
  ctx.history.push(Object.assign(histories, { logEntry }))
  state.log.push(logEntry)
  ctx.result = result
  state.notice = null
  renderNotice()
  render()
}

function runTechnique(techId) {
  const entry = getTechnique(techId)
  if (!entry) return
  const ctx = activeCtx()
  const label = techLabel(entry)
  const selKeys = [...ctx.selection].sort(byCellDigit)
  const selCells = uniqCellsRowMajor(selKeys)
  let res
  try {
    res = detectTechnique(
      { variant: 'classic', values: cloneValues(ctx.values), candidates: cloneCands(ctx.candidates) },
      techId,
      selCells.length ? { selection: selCells, includeInert: true } : { includeInert: false },
    )
  } catch (err) {
    ctx.result = { status: 'error', techId, label, en: entry.en, text: '未能运行：' + String(err && err.message ? err.message : err), eliminations: [], placements: [] }
    render()
    return
  }
  if (!res || res.supported === false) {
    ctx.result = { status: 'error', techId, label, en: entry.en, text: '暂不可用：' + label + (res && res.reason ? '（' + res.reason + '）' : '（暂无检测器）'), eliminations: [], placements: [] }
    render()
    return
  }
  const elims = res.eliminations || []
  const placements = res.placements || []
  const explanations = (res.matches || []).map((m) => m.explanation).filter(Boolean)

  if (res.matched && (elims.length || placements.length)) {
    applyHit(ctx, res, techId, selKeys)
    return
  }
  if (res.matched) {
    // 成立但无可删/可填（inert）：不改盘面
    ctx.pattern = new Set(res.patternCells || [])
    ctx.result = {
      status: 'inert', techId, label, en: entry.en,
      text: '成立但无可删/可填：' + label + ' 在' + (selKeys.length ? '所选候选框' : '整盘') + '上成立，但没有可删的候选或可填的格（盘面不变）。' + (explanations.length ? explanations.join('；') : ''),
      eliminations: [], placements: [], patternCells: res.patternCells || [],
    }
    state.log.push({ addr: ctx.id, techId, label, en: entry.en, sel: selKeys.slice(), status: 'inert', eliminations: [], placements: [], patternCells: res.patternCells || [], undo: false })
    render()
    return
  }
  if (res.selectionMatched === false) {
    const fe = res.foundElsewhere || []
    const listed = fe.slice(0, 2).map((m) => {
      const e = (m.eliminations || []).map((x) => x.cell + ':' + x.digit).join('、')
      const p = (m.placements || []).map((x) => x.cell + '=' + x.digit).join('、')
      return m.patternCells.join('+') + (e ? '（删 ' + e + '）' : '') + (p ? '（填 ' + p + '）' : '')
    }).join('；')
    ctx.pattern = new Set(fe.length ? fe[0].patternCells : [])
    ctx.result = {
      status: 'elsewhere', techId, label, en: entry.en,
      text: '未在所选：所选 ' + selKeys.length + ' 个候选框不构成「' + label + '」的模式；该技巧在别处存在' + (fe.length ? '（' + listed + (fe.length > 2 ? ' 等 ' + fe.length + ' 处' : '') + '）' : '') + '。未删数；清空选择后再点「' + label + '」＝整盘查找。',
      eliminations: [], placements: [], patternCells: fe.length ? fe[0].patternCells : [],
    }
    state.log.push({ addr: ctx.id, techId, label, en: entry.en, sel: selKeys.slice(), status: 'elsewhere', eliminations: [], placements: [], patternCells: [], undo: false })
    render()
    return
  }
  // 未命中
  ctx.pattern = new Set()
  ctx.result = {
    status: 'miss', techId, label, en: entry.en,
    text: '未命中：当前盘面' + (selKeys.length ? ' / 所选候选框' : '') + '上没有「' + label + '」的可删/可填项' + (res.reason ? '（' + res.reason + '）' : '') + '。未改盘面。',
    eliminations: [], placements: [],
  }
  state.log.push({ addr: ctx.id, techId, label, en: entry.en, sel: selKeys.slice(), status: 'miss', eliminations: [], placements: [], patternCells: [], undo: false })
  render()
}

function undoLast() {
  const ctx = activeCtx()
  const h = ctx.history.pop()
  if (!h) { setNotice('没有可撤销的操作', 'info'); return }
  ctx.values = cloneValues(h.values)
  ctx.candidates = cloneCands(h.candidates)
  ctx.ghosts = new Set(h.ghosts)
  ctx.pattern = new Set(h.pattern)
  ctx.selection.clear()
  const entry = h.logEntry
  if (entry && state.log.includes(entry)) {
    entry.undone = true
    const bits = []
    const e = (entry.eliminations || []).map((x) => x.cell + ':' + x.digit).join('、')
    const p = (entry.placements || []).map((x) => x.cell + '=' + x.digit).join('、')
    if (e) bits.push('删 ' + e)
    if (p) bits.push('填 ' + p)
    ctx.result = { status: 'undo', techId: entry.techId, label: entry.label, en: entry.en, text: '已撤销：' + entry.label + (bits.length ? '（' + bits.join('，') + '）' : '') + '。盘面与候选已恢复（记录保留并标「已撤销」）。', eliminations: [], placements: [] }
  } else {
    ctx.result = null
  }
  state.notice = null
  renderNotice()
  render()
}

function resetActive() {
  const ctx = activeCtx()
  const id = ctx.id
  const fresh = makeContext(id)
  state.contexts.set(id, fresh)
  state.log = state.log.filter((e) => e.addr !== id)
  state.notice = null
  state.reportText = ''
  state.showReport = false
  setNotice('已重载 ' + id + '（盘面恢复题目最初 + 全标候选；本题记录已清空）', 'info')
  render()
}

function buildReport() {
  const lines = []
  lines.push('数独 · 测试开发页 — 测试链路记录')
  lines.push('构建：' + state.version)
  lines.push('链路：' + state.chainIds.join(' / '))
  lines.push('')
  if (!state.log.length) lines.push('（暂无记录：多选候选框 → 点技巧按钮）')
  state.log.forEach((e, i) => {
    const bits = []
    if ((e.eliminations || []).length) bits.push('删 ' + e.eliminations.map((x) => x.cell + ':' + x.digit).join('、'))
    if ((e.placements || []).length) bits.push('填 ' + e.placements.map((x) => x.cell + '=' + x.digit).join('、'))
    const sel = e.sel.length ? '选 ' + e.sel.length + ' 个候选框（' + e.sel.join(' ') + '）' : '未选候选框（整盘）'
    lines.push('#' + (i + 1) + ' [' + e.addr + '] ' + e.label + '（' + e.en + '）← ' + sel + ' → ' + statusBadge(e.status) + (bits.length ? '：' + bits.join('，') : '') + (e.undone ? '（已撤销）' : ''))
  })
  return lines.join('\n')
}

function copyReport() {
  state.reportText = buildReport()
  state.showReport = true
  render()
  const ta = el.reportText
  let copied = false
  try { ta.focus(); ta.select(); copied = document.execCommand('copy') } catch { copied = false }
  const note = '已生成测试记录（' + state.log.length + ' 步）' + (copied ? '并已复制' : '：可全选/复制下方文本')
  state.notice = { msg: note, tone: copied ? 'ok' : 'info' }
  renderNotice()
}

/* ------------------------------------------------------------------ render */

function renderChain() {
  el.chain.innerHTML = state.chainIds.map((id, i) => {
    const p = PUZZLE_BY_ID.get(id)
    const st = addrStats(id)
    const parts = []
    if (st.elims) parts.push('删 ' + st.elims)
    if (st.places) parts.push('填 ' + st.places)
    const meta = st.tested ? '已测 ' + st.tested + (parts.length ? ' · ' + parts.join(' · ') : '') : (i === state.activeIndex ? '当前' : '待测')
    return '<button type="button" class="addr-chip' + (st.tested ? ' is-tested' : '') + '" role="tab" aria-selected="' + (i === state.activeIndex ? 'true' : 'false') + '" data-dev-addr="' + escapeHtml(id) + '" title="' + escapeHtml(p ? p.title : id) + '"><span class="addr-id">' + escapeHtml(id) + '</span><span class="addr-meta">' + escapeHtml(meta) + '</span></button>'
  }).join('')
  el.presets.innerHTML = '<span class="preset-label">常用：</span>' + PRESETS.map((p) => '<button type="button" class="preset-btn' + (state.chainIds.includes(p.id) ? ' is-in-chain' : '') + '" data-dev-preset="' + escapeHtml(p.id) + '" title="加入链路并切到 ' + escapeHtml(p.id) + '">' + escapeHtml(p.id + ' ' + p.hint) + '</button>').join('')
  el.prev.disabled = state.activeIndex <= 0
  el.next.disabled = state.activeIndex >= state.chainIds.length - 1
}

function renderBoard() {
  const ctx = activeCtx()
  if (!ctx) { el.board.innerHTML = ''; return }
  const puzzle = ctx.puzzle
  el.boardAddr.textContent = ctx.id
  el.boardTitle.textContent = puzzle.title + ' · ' + puzzle.subtitle
  el.givenCount.textContent = String(Object.keys(puzzle.givens).length)
  let candTotal = 0
  for (const cell of ALL_CELLS) candTotal += (ctx.candidates[cell] || []).length
  el.candCount.textContent = String(candTotal)
  el.selCount.textContent = String(ctx.selection.size)
  let html = ''
  for (const cell of ALL_CELLS) {
    const r = +cell[1], c = +cell[3]
    const cls = ['dev-cell']
    if (c === 3 || c === 6) cls.push('br')
    if (r === 3 || r === 6) cls.push('bb')
    if (c === 9) cls.push('edge-r')
    if (r === 9) cls.push('edge-b')
    if (ctx.pattern.has(cell)) cls.push('is-pattern')
    const placed = ctx.values[cell] !== undefined && puzzle.givens[cell] === undefined
    if (placed) cls.push('is-placed')
    let inner = ''
    if (ctx.values[cell] !== undefined) {
      inner = '<span class="dev-val ' + (placed ? 'is-placed' : 'is-given') + '" data-dev-value="' + cell + '"' + (placed ? ' data-dev-placed="1"' : ' data-dev-given="1"') + '>' + ctx.values[cell] + '</span>'
    } else {
      const cands = ctx.candidates[cell] || []
      const ghosts = []
      for (const g of ctx.ghosts) if (g.startsWith(cell + ':')) ghosts.push(Number(g.split(':')[1]))
      let slots = ''
      for (let d = 1; d <= 9; d += 1) {
        if (cands.includes(d)) {
          const key = cell + ':' + d
          const selected = ctx.selection.has(key)
          slots += '<button type="button" class="dev-cand' + (selected ? ' is-selected' : '') + '" data-dev-cand="' + key + '" aria-pressed="' + (selected ? 'true' : 'false') + '" aria-label="' + cell + ' 候选 ' + d + '">' + d + '</button>'
        } else if (ghosts.includes(d)) {
          slots += '<span class="dev-ghost" data-dev-ghost="' + cell + ':' + d + '" aria-label="' + cell + ' 已删候选 ' + d + '">' + d + '</span>'
        } else {
          slots += '<span class="dev-slot" aria-hidden="true"></span>'
        }
      }
      inner = '<span class="dev-cands">' + slots + '</span>'
    }
    html += '<div class="' + cls.join(' ') + '" data-dev-cell="' + cell + '" role="gridcell">' + inner + '</div>'
  }
  el.board.innerHTML = html
}

function renderSelection() {
  const ctx = activeCtx()
  if (!ctx) return
  const keys = [...ctx.selection].sort(byCellDigit)
  el.selChips.innerHTML = keys.map((k) => '<button type="button" class="sel-chip" data-dev-sel="' + escapeHtml(k) + '" title="点此取消该候选框" aria-label="取消选择 ' + escapeHtml(k) + '">' + escapeHtml(k) + '<span class="x" aria-hidden="true">×</span></button>').join('')
  el.selClear.disabled = keys.length === 0
  el.selCount.textContent = String(keys.length)
}

function renderResult() {
  const ctx = activeCtx()
  const r = ctx && ctx.result
  if (!r) { el.result.hidden = true; el.result.innerHTML = ''; el.result.removeAttribute('data-dev-result-status'); el.result.removeAttribute('data-dev-result-tech'); return }
  el.result.hidden = false
  el.result.setAttribute('data-dev-result-status', r.status)
  if (r.techId) el.result.setAttribute('data-dev-result-tech', r.techId); else el.result.removeAttribute('data-dev-result-tech')
  const chips = []
  for (const e of r.eliminations || []) chips.push('<span class="res-chip elim" data-dev-result-elim="' + e.cell + ':' + e.digit + '">删 ' + e.cell + ':' + e.digit + '</span>')
  for (const p of r.placements || []) chips.push('<span class="res-chip place" data-dev-result-place="' + p.cell + '=' + p.digit + '">填 ' + p.cell + '=' + p.digit + '</span>')
  el.result.innerHTML = '<div class="result-head"><span class="result-badge">' + escapeHtml(statusBadge(r.status)) + '</span><span class="result-tech">' + escapeHtml(r.label || '') + '</span>' + (r.en ? '<span class="result-en">' + escapeHtml(r.en) + '</span>' : '') + '</div><div class="result-text" data-dev-result-text>' + escapeHtml(r.text || '') + '</div>' + (chips.length ? '<div class="result-chips">' + chips.join('') + '</div>' : '')
}

function renderLog() {
  const entries = state.log
  el.logCount.textContent = entries.length + ' 步'
  if (!entries.length) {
    el.log.innerHTML = '<li class="log-empty" data-dev-log-empty>还没有记录：多选候选框 → 点技巧按钮（命中即删数/填数；未选候选框＝整盘查找）。</li>'
  } else {
    el.log.innerHTML = entries.map((e, i) => {
      const bits = []
      if ((e.eliminations || []).length) bits.push('<span class="log-elim">删 ' + escapeHtml(e.eliminations.map((x) => x.cell + ':' + x.digit).join('、')) + '</span>')
      if ((e.placements || []).length) bits.push('<span class="log-place">填 ' + escapeHtml(e.placements.map((x) => x.cell + '=' + x.digit).join('、')) + '</span>')
      const sel = e.sel.length ? '选 ' + e.sel.length + ' 个候选框' : '整盘'
      return '<li class="log-entry' + (e.undone ? ' is-undone' : '') + '" data-dev-log-entry data-dev-log-status="' + e.status + '" data-dev-log-addr="' + escapeHtml(e.addr) + '" data-dev-log-tech="' + escapeHtml(e.techId) + '"><span class="log-n">#' + (i + 1) + '</span><span class="log-addr">' + escapeHtml(e.addr) + '</span><span class="log-tech">' + escapeHtml(e.label) + '</span><span class="log-res">' + escapeHtml(statusBadge(e.status)) + '</span>' + bits.join(' ') + '<span class="log-sel">' + escapeHtml(sel) + '</span>' + (e.undone ? '<span class="log-undone-tag">已撤销</span>' : '') + '</li>'
    }).join('')
  }
  el.reportBox.hidden = !state.showReport
  if (state.showReport) el.reportText.value = state.reportText
}

function renderActions() {
  const ctx = activeCtx()
  el.undo.disabled = !ctx || ctx.history.length === 0
}

function render() {
  renderChain()
  renderBoard()
  renderSelection()
  renderResult()
  renderLog()
  renderActions()
}

/* ------------------------------------------------------------------ init */

function initTechGroups() {
  el.techGroups.innerHTML = techButtons.map(([, label, list]) => '<section class="tech-group" data-dev-tech-group><h3 class="tech-group-title">' + escapeHtml(label) + '</h3><div class="tech-btns">' + list.map((t) => {
    const primary = ['swordfish', 'y-wing', 'x-chain', 'x-wing', 'jellyfish', 'skyscraper', 'w-wing'].includes(t.id)
    return '<button type="button" class="tech-btn' + (primary ? ' is-primary' : '') + '" data-dev-tech="' + escapeHtml(t.id) + '" data-dev-tech-zh="' + escapeHtml(t.zh) + '" title="' + escapeHtml(t.en + ' · ' + t.zh + (t.summary ? ' — ' + t.summary : '')) + '">' + escapeHtml(techLabel(t)) + '</button>'
  }).join('') + '</div></section>').join('')
}

function init() {
  const metaVersion = document.querySelector('meta[name="sb-version"]')
  state.version = (metaVersion && metaVersion.getAttribute('content')) || 'dev'
  if (el.version) el.version.textContent = state.version
  const footerCount = $('[data-dev-tech-count]')
  if (footerCount) footerCount.textContent = String(SUPPORTED_TECH_COUNT)

  initTechGroups()
  el.board.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-dev-cand]')
    if (b) toggleCand(b.getAttribute('data-dev-cand'))
  })
  el.techGroups.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-dev-tech]')
    if (b) runTechnique(b.getAttribute('data-dev-tech'))
  })
  el.selChips.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-dev-sel]')
    if (b) toggleCand(b.getAttribute('data-dev-sel'))
  })
  el.selClear.addEventListener('click', clearSelection)
  el.form.addEventListener('submit', (ev) => { ev.preventDefault(); submitAddressInput() })
  el.chain.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-dev-addr]')
    if (b) switchAddress(b.getAttribute('data-dev-addr'))
  })
  el.presets.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-dev-preset]')
    if (b) togglePreset(b.getAttribute('data-dev-preset'))
  })
  el.prev.addEventListener('click', () => { if (state.activeIndex > 0) switchAddress(state.chainIds[state.activeIndex - 1]) })
  el.next.addEventListener('click', () => { if (state.activeIndex < state.chainIds.length - 1) switchAddress(state.chainIds[state.activeIndex + 1]) })
  el.undo.addEventListener('click', undoLast)
  el.reset.addEventListener('click', resetActive)
  el.copy.addEventListener('click', copyReport)

  // Initial chain from URL (/test/Nx36/Nx34/Nx25 or ?addresses= or #/Nx36/Nx34) → default Nx36/Nx34/Nx25.
  const fromUrl = parseTestChainFromUrl(window.location.href)
  const valid = fromUrl.addresses.filter((id) => PUZZLE_BY_ID.has(id))
  const bad = [...fromUrl.unknown, ...fromUrl.addresses.filter((id) => !PUZZLE_BY_ID.has(id))]
  if (valid.length) {
    state.chainIds = valid
    state.contexts = new Map(valid.map((id) => [id, makeContext(id)]))
    el.addrInput.value = valid.join('/')
    state.notice = bad.length ? { msg: '已忽略未识别地址：' + bad.join('、') + '（仅支持内置题号 Nx25–Nx55）', tone: 'info' } : null
  } else {
    state.chainIds = [...DEFAULT_TEST_CHAIN]
    state.contexts = new Map(DEFAULT_TEST_CHAIN.map((id) => [id, makeContext(id)]))
    el.addrInput.value = DEFAULT_TEST_CHAIN.join('/')
    state.notice = bad.length ? { msg: '未识别地址：' + bad.join('、') + '；已使用默认链路 Nx36/Nx34/Nx25', tone: 'error' } : null
  }
  state.activeIndex = 0
  renderNotice()
  try { window.history.replaceState(null, '', window.location.pathname + '?addresses=' + encodeURIComponent(state.chainIds.join('/'))) } catch { /* ignore */ }
  render()
}

init()
