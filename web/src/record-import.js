/**
 * 导入记录 / 导入状态的格式自动识别（续二十六，2026-12-29 10:41–10:44 用户反馈：
 * 「网站的导出记录能不能导入当前网站呢？」「自动判断导入的数据是什么格式的」）。
 *
 * 纯函数、无 DOM：识别粘贴/选择的文本是什么格式，并把导出记录/状态里的盘面字段
 * 规范化成可交给 BoardCard 编辑器（normalizeEditorState）的形态；随 app.js 一起构建。
 *
 * 支持（自动识别，无需用户选格式）：
 *   1. 题面文本：sudoku.coach 压缩文本 / 81 位题面 / 9 行网格（交给原 parsePuzzleText）。
 *   2. 导出记录 .json（`sudoku-board/web-export@1`：…snapshot + history + timeline + view
 *      + 可选 timelineStates 每步完整状态）—— 可连时间轴一起恢复；
 *   3. 导出记录 .md（`sudoku-board/web-record@1` 回放 JSON 嵌在 ```json 代码块里）——
 *      只恢复当前盘面（回放 JSON 不含每步状态）；
 *   4. 导出状态 .json / .md（`sudoku-board/web-state@1`；以及 DSH `sudoku-board/snapshot@1`）——
 *      恢复当前盘面/候选/标注，时间轴为「开始 → 导入记录（盘面快照）」；
 *   5. 「复制给助手」的整段文本（`sudoku-board-export` / ```json 代码块包着记录 JSON）也可直接粘贴。
 * 都不是时返回 kind:'puzzle'，交给原题面解析（保持旧行为不变）。
 */

export const RECORD_FORMAT = 'sudoku-board/web-export@1'
export const RECORD_MD_FORMAT = 'sudoku-board/web-record@1'
export const STATE_FORMAT = 'sudoku-board/web-state@1'
export const SNAPSHOT_FORMAT = 'sudoku-board/snapshot@1'

const CELL_RE = /^r[1-9]c[1-9]$/
const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const tryJson = (s) => { try { const v = JSON.parse(s); return isObj(v) ? v : null } catch { return null } }

/** 导出记录/状态的关键特征：有盘面字段（values/valuesText）+ 至少一个记录元字段。 */
export function looksLikeRecord(obj) {
  if (!isObj(obj)) return false
  const f = String(obj.format || '')
  if (/^sudoku-board\/(web-export|web-record|web-state|snapshot)@/.test(f)) return true
  const hasValues = isObj(obj.values) || typeof obj.valuesText === 'string'
  const hasMeta = isObj(obj.givens) || isObj(obj.candidates) || isObj(obj.puzzleInfo) || isObj(obj.timeline) || Boolean(obj.stateId) || Boolean(obj.puzzle) || Array.isArray(obj.timeline)
  return hasValues && hasMeta
}

/**
 * 从任意文本里找出记录 JSON 对象：优先 ``` 代码块（记录 .md / 导出状态 .md / 复制给助手的
 * sudoku-board-export 围栏），其次整段 JSON，最后首 `{` 到末 `}` 的子串。
 */
export function findRecordObject(text) {
  const src = String(text || '')
  const cands = []
  const add = (s) => { const t = String(s || '').trim(); if (t && !cands.includes(t)) cands.push(t) }
  for (const m of src.matchAll(/```[A-Za-z0-9_-]*[ \t]*\r?\n([\s\S]*?)```/g)) add(m[1])
  add(src)
  const i = src.indexOf('{'); const j = src.lastIndexOf('}')
  if (i >= 0 && j > i) add(src.slice(i, j + 1))
  for (const c of cands) {
    const obj = tryJson(c)
    if (obj && looksLikeRecord(obj)) return obj
  }
  return null
}

/**
 * 自动判断一段文本是什么：
 *   { kind:'record'|'state', format, data, source:'record', hasStates, recordKind }
 *   { kind:'puzzle' }  → 交给原题面解析（sudoku.coach / 81 位 / 9 行网格）
 *   { kind:'invalid', reason } → 看起来像 JSON 但不是导出记录/状态，给明确报错而不是题面解析错误
 */
export function detectImportPayload(text) {
  const src = String(text || '')
  const obj = findRecordObject(src)
  if (obj) {
    const f = String(obj.format || '')
    let kind = 'state'
    if (f === RECORD_FORMAT || f === RECORD_MD_FORMAT) kind = 'record'
    else if (f === STATE_FORMAT || f === SNAPSHOT_FORMAT) kind = 'state'
    else if (obj.timeline) kind = 'record'
    const timeline = isObj(obj.timeline) ? obj.timeline : null
    const stateEntries = isObj(obj.timelineStates) && Array.isArray(obj.timelineStates.entries) ? obj.timelineStates.entries : null
    const hasStates = Boolean(stateEntries && stateEntries.length && stateEntries.every((e) => e && isObj(e.state)))
    const entries = timeline && Array.isArray(timeline.entries) ? timeline.entries : (stateEntries || [])
    const steps = Math.max(0, entries.length - 1)
    return {
      kind,
      format: f || '(未标注 format 的盘面 JSON)',
      data: obj,
      source: 'record',
      hasStates,
      recordKind: kind === 'record' ? 'timeline' : 'snapshot',
      steps,
      futureCount: timeline && Number.isFinite(Number(timeline.futureCount)) ? Math.max(0, Number(timeline.futureCount)) : 0,
    }
  }
  const trimmed = src.trim()
  if (/^[{[]/.test(trimmed)) {
    return { kind: 'invalid', reason: '这段 JSON 不像数独导出记录/状态（缺少 values / valuesText / givens 等盘面字段）；请用页面「导出记录」或「导出状态」导出的文件。' }
  }
  return { kind: 'puzzle' }
}

/** 规范化给定（r1c1 → 1–9）；非法项丢弃。 */
export function cleanGivens(raw) {
  const out = {}
  if (!isObj(raw)) return out
  for (const cell of Object.keys(raw)) {
    if (!CELL_RE.test(cell)) continue
    const d = Number(raw[cell])
    if (Number.isInteger(d) && d >= 1 && d <= 9) out[cell] = d
  }
  return out
}

/** 两组给定是否完全一致（同格同数）。 */
export function sameGivens(a, b) {
  const ka = Object.keys(a || {}).sort(); const kb = Object.keys(b || {}).sort()
  if (ka.length !== kb.length) return false
  for (let i = 0; i < ka.length; i += 1) {
    if (ka[i] !== kb[i] || Number(a[ka[i]]) !== Number(b[ka[i]])) return false
  }
  return true
}

/** 从记录/状态取盘面值（values 对象优先，其次 valuesText 81 位 0/1–9）。 */
export function valuesFromRecord(obj) {
  const out = {}
  if (isObj(obj && obj.values)) {
    for (const cell of Object.keys(obj.values)) {
      if (!CELL_RE.test(cell)) continue
      const d = Number(obj.values[cell])
      if (Number.isInteger(d) && d >= 1 && d <= 9) out[cell] = d
    }
    return out
  }
  const text = String((obj && obj.valuesText) || '').replace(/[^0-9]/g, '')
  if (text.length === 81) {
    for (let i = 0; i < 81; i += 1) {
      const d = Number(text[i])
      if (d >= 1 && d <= 9) out['r' + (Math.floor(i / 9) + 1) + 'c' + ((i % 9) + 1)] = d
    }
  }
  return out
}

/**
 * 从记录/状态还原 81 格填色 label 数组（editor.fills 的形态）：
 *   优先 snapshot.fills（9 行 × 9 字，`/` 分隔，`.` 为空，字符为颜色 key）；
 *   其次 snapshot.colors（cell → 颜色名或 key；按 colorOptions 的 name→key 映射）。
 */
export function fillsFromRecord(obj, colorOptions) {
  const out = new Array(81).fill('')
  if (!isObj(obj)) return out
  const opts = Array.isArray(colorOptions) ? colorOptions : []
  const keyByName = new Map(opts.map((o) => [String(o.name), String(o.key)]))
  const keyByKey = new Map(opts.map((o) => [String(o.key), String(o.key)]))
  if (typeof obj.fills === 'string' && obj.fills.replace(/\//g, '').length === 81) {
    const flat = obj.fills.replace(/\//g, '')
    for (let i = 0; i < 81; i += 1) {
      const ch = flat[i]
      if (!ch || ch === '.') continue
      out[i] = keyByKey.get(ch) || ch
    }
    return out
  }
  if (isObj(obj.colors)) {
    for (const cell of Object.keys(obj.colors)) {
      if (!CELL_RE.test(cell)) continue
      const name = String(obj.colors[cell] || '')
      if (!name) continue
      const key = keyByName.get(name) || keyByKey.get(name)
      if (!key) continue
      const m = /^r([1-9])c([1-9])$/.exec(cell)
      out[(Number(m[1]) - 1) * 9 + (Number(m[2]) - 1)] = key
    }
  }
  return out
}

/**
 * 记录里的时间轴信息（不做编辑器归一化）：返回 entries（label/kind/future）、current、steps、
 * 是否带每步状态、以及 future 数量。timeline.entries 是导出时的全部节点；timelineStates.entries
 * 与它同索引、每项带完整 editor state（导出记录勾选「附带每步完整状态」时才有）。
 */
export function recordTimelineInfo(obj) {
  const o = isObj(obj) ? obj : {}
  const tl = isObj(o.timeline) ? o.timeline : null
  const rawEntries = tl && Array.isArray(tl.entries) ? tl.entries : []
  const rawStates = isObj(o.timelineStates) && Array.isArray(o.timelineStates.entries) ? o.timelineStates.entries : []
  const stateByIndex = new Map(rawStates.map((e) => [Number(e && e.i), e]))
  const entries = rawEntries.map((e, idx) => ({
    i: Number.isFinite(Number(e && e.i)) ? Number(e.i) : idx,
    label: String((e && e.label) || '修改'),
    kind: e && e.kind === 'undo' ? 'undo' : e && e.kind === 'start' ? 'start' : e && e.kind === 'restart' ? 'restart' : 'edit',
    future: Boolean(e && e.future),
  }))
  const total = entries.length
  const curRaw = tl && Number.isFinite(Number(tl.current)) ? Number(tl.current) : Math.max(0, total - 1)
  const current = Math.max(0, Math.min(Math.max(0, total - 1), curRaw))
  const withStates = entries.length > 0 && entries.every((e) => { const st = stateByIndex.get(e.i); return Boolean(st && isObj(st.state)) })
  return {
    entries,
    current,
    total,
    steps: Math.max(0, total - 1),
    futureCount: Math.max(0, total - 1 - current),
    withStates,
    stateEntries: entries.map((e) => stateByIndex.get(e.i) || null),
  }
}
