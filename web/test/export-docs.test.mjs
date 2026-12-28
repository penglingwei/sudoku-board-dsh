import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { BUILTIN_PUZZLES } from '../src/puzzles.js'
import {
  STATE_ASK, formatTimestamp, formatDate, boardLines, candidateList, annotationText,
  buildRecordDoc, buildStateExport,
} from '../src/export-docs.js'

const nx25 = BUILTIN_PUZZLES.find((p) => p.id === 'Nx25')
assert.ok(nx25, 'Nx25 fixture missing')

// Load the real client module (same way the plugin tests do) so the snapshot fixture is
// produced by the same makeSnapshot/editor code the page uses.
const clientSource = readFileSync(new URL('../../dsh/plugins/sudoku-board/client.js', import.meta.url), 'utf8')
let definition = null
const fakeWindow = { __ModuleLoader__: { load(def) { definition = def } } }
vm.runInNewContext(clientSource, { window: fakeWindow, console })
assert.ok(definition, 'client.js registered a module')
const react = { createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false) }) }
const mod = definition.factory((name) => {
  if (name === 'react') return react
  if (name === 'react-dom') return { createPortal: (children) => children }
  throw new Error('unexpected require: ' + name)
})
const { parseSpec, createEditorState, applyEditorAction, editorToModel, makeSnapshot } = mod.__test

const puzzle = { id: nx25.id, title: nx25.title, shortTitle: '宗师 ③', level: nx25.level, givensCount: nx25.givensCount, source: 'builtin' }
const spec = { id: nx25.id, title: nx25.title, subtitle: nx25.subtitle, variant: 'classic', givens: nx25.givens }
const baseModel = parseSpec(JSON.stringify(spec))

/** Pick a few empty cells and fill legal digits (row/col/box safe) so the fixture looks like a real session. */
function buildSession() {
  let ed = createEditorState(baseModel)
  const givens = nx25.givens || {}
  const used = (r, c, d) => {
    for (let i = 0; i < 9; i += 1) {
      if (Number(givens['r' + (r + 1) + 'c' + (i + 1)]) === d) return true
      if (Number(givens['r' + (i + 1) + 'c' + (c + 1)]) === d) return true
    }
    const br = Math.floor(r / 3) * 3; const bc = Math.floor(c / 3) * 3
    for (let rr = br; rr < br + 3; rr += 1) for (let cc = bc; cc < bc + 3; cc += 1) if (Number(givens['r' + (rr + 1) + 'c' + (cc + 1)]) === d) return true
    return false
  }
  const fills = []
  for (let r = 0; r < 9 && fills.length < 3; r += 1) {
    for (let c = 0; c < 9 && fills.length < 3; c += 1) {
      const cell = 'r' + (r + 1) + 'c' + (c + 1)
      if (cell in givens) continue
      let d = 1
      while (d <= 9 && used(r, c, d)) d += 1
      if (d > 9) continue
      ed = applyEditorAction(ed, { type: 'fill', cell, digit: d })
      fills.push({ cell, digit: d })
    }
  }
  let candCell = ''
  for (let r = 0; r < 9 && !candCell; r += 1) for (let c = 0; c < 9 && !candCell; c += 1) {
    const cell = 'r' + (r + 1) + 'c' + (c + 1)
    if (!(cell in givens) && !fills.some((f) => f.cell === cell)) candCell = cell
  }
  if (candCell) {
    ed = applyEditorAction(ed, { type: 'candidate', cell: candCell, digit: 1 })
    ed = applyEditorAction(ed, { type: 'candidate', cell: candCell, digit: 2 })
  }
  return { ed, fills, candCell }
}

const session = buildSession()
const display = editorToModel(baseModel, session.ed)
const entries = [
  { label: '开始', kind: 'start' },
  ...session.fills.map((f) => ({ label: '填 ' + f.cell + '=' + f.digit, kind: 'edit' })),
  ...(session.candCell ? [{ label: '候选 +1 ' + session.candCell, kind: 'edit' }, { label: '候选 +2 ' + session.candCell, kind: 'edit' }] : []),
]
const current = entries.length - 1
const history = { entries, current }
const snap = makeSnapshot(baseModel, session.ed, display, 'analyze', history, { selection: [], multi: false })
const sourceUrl = 'https://penglingwei.github.io/sudoku-board-dsh/'
const now = new Date('2026-12-26T18:20:00+08:00')
// Never hard-code a wall-clock string: CI runs in UTC (and users may be in any TZ), so
// expected timestamps/dates come from the same formatTimestamp/formatDate helpers.
const timeText = formatTimestamp(now)
const dateText = formatDate(now)
const view = { mode: 'fill', selectedCells: [], multiMode: false, highlightDigit: 0, edited: true }
const baseInput = { puzzle, snapshot: snap, entries, current, view, sourceUrl, now }
const recordOf = (extra) => buildRecordDoc({ ...baseInput, ...(extra || {}) })
const stateOf = (extra) => buildStateExport({ ...baseInput, ...(extra || {}) })
const fakeAnnot = {
  colors: { r1c1: 'green', r1c2: 'blue' },
  candColors: { r2c2: { 3: 'red', 4: 'blue' }, r2c3: { 5: 'white' } },
  links: [{ from: { cell: 'r1c1', digit: 1 }, to: { cell: 'r1c2', digit: 1 }, kind: 'strong' }, { from: { cell: 'r3c1', digit: 2 }, to: { cell: 'r3c2', digit: 2 }, kind: 'weak' }],
  twoNets: { 'navy-yellow': 'r1c2:4' },
  als: [{ type: 'als-xy-wing' }],
}

// ---- small pure helpers ----------------------------------------------------
assert.match(formatTimestamp(now), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}（UTC[+-]\d{1,2}(:\d{2})?）$/)
{
  const d = new Date('2026-12-26T15:55:00+08:00')
  const pad = (n) => String(n).padStart(2, '0')
  const localHM = pad(d.getHours()) + ':' + pad(d.getMinutes())
  assert.equal(formatTimestamp(d).includes(' ' + localHM + '（'), true, 'local wall clock ' + localHM)
  assert.equal(formatTimestamp(d).slice(0, 10), d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()))
  const off = -d.getTimezoneOffset()
  const wantTz = 'UTC' + (off >= 0 ? '+' : '-') + Math.floor(Math.abs(off) / 60) + (Math.abs(off) % 60 ? ':' + pad(Math.abs(off) % 60) : '')
  assert.equal(formatTimestamp(d).includes('（' + wantTz + '）'), true, 'timezone label ' + wantTz)
}
assert.equal(formatDate(now), formatTimestamp(now).slice(0, 10))
assert.deepEqual(boardLines(snap.valuesText), snap.valuesText.match(/.{9}/g))
assert.equal(boardLines('').length, 9)
assert.equal(boardLines('').every((row) => row === '000000000'), true)
assert.equal(boardLines('12').join(''), '12' + '0'.repeat(79))
assert.equal(candidateList({ candidates: { r9c9: [3, 1], r1c2: [2], r1c5: [9, 1, 5], r2c1: [] } }).map((c) => c.cell + ':' + c.digits.join('')).join(','), 'r1c2:2,r1c5:159,r9c9:13')
assert.deepEqual(candidateList({}), [])
assert.equal(annotationText(fakeAnnot), '着色 2 格 · 候选色 2 个 · 双值白框 1 个 · 链 2 条 · 双色网 1 组 · ALS 1 层')
assert.equal(annotationText({}), '')
assert.ok(STATE_ASK.includes('简单技巧') && STATE_ASK.includes('提示') && STATE_ASK.includes('不用直接给完整答案'))
assert.ok(STATE_ASK.includes('我可能漏看的技巧'))

// ============================================================================
// 做题记录 Markdown（buildRecordDoc）
// ============================================================================
{
  const d = recordOf()
  assert.equal(d.title, '做题记录：Nx25 宗师 ③ · 27/81 · ' + dateText)
  assert.equal(d.filename, 'sudoku-record-Nx25-' + snap.stateId + '.md')
  assert.ok(d.markdown.startsWith('## 做题记录 · Nx25 宗师 ③\n'))
  assert.ok(d.markdown.endsWith('\n'))
  assert.match(d.markdown, /\| 题目 \| Nx25 · 经典 9×9 · 宗师练习 ③（24 给定，内置题库） \|/)
  assert.ok(d.markdown.includes('| 时间 | ' + timeText + ' |'), 'time row uses local wall clock: ' + timeText)
  assert.match(d.markdown, /\| 进度 \| 进行中 · 27\/81 格（新填 3） · 候选 1 格 \|/)
  assert.match(d.markdown, /\| 时间轴 \| 共 5 步 · 当前第 5 步 \|/)
  assert.ok(d.markdown.includes('`' + snap.stateId + '`'))
  assert.ok(d.markdown.includes(sourceUrl))
  assert.ok(d.markdown.includes('```text\n' + snap.valuesText.match(/.{9}/g).join('\n') + '\n```'), 'board fence')
  assert.ok(d.markdown.includes('**时间轴**（共 5 步 · 当前第 5 步）'))
  assert.ok(d.markdown.includes('1. 填 ' + session.fills[0].cell + '=' + session.fills[0].digit))
  assert.ok(d.markdown.includes('5. 候选 +2 ' + session.candCell))
  assert.ok(d.markdown.includes('**回放 JSON**'))
  assert.ok(!d.markdown.includes('**想请教**'), 'record doc has no ask line')
  const m = /```json\n([\s\S]*?)\n```/.exec(d.markdown)
  assert.ok(m, 'replay JSON fence present')
  const replay = JSON.parse(m[1])
  assert.equal(replay.format, 'sudoku-board/web-record@1')
  assert.equal(replay.stateId, snap.stateId)
  assert.equal(replay.valuesText, snap.valuesText)
  assert.equal(JSON.stringify(replay.givens), JSON.stringify(snap.givens))
  assert.equal(JSON.stringify(replay.candidates), JSON.stringify(snap.candidates))
  assert.equal(replay.puzzleInfo.id, 'Nx25')
  assert.equal(replay.puzzleInfo.source, 'builtin')
  assert.equal(replay.timeline.total, 5)
  assert.equal(replay.timeline.current, 5)
  assert.equal(replay.timeline.futureCount, 0)
  assert.equal(replay.timeline.entries.length, 5)
  assert.deepEqual(replay.timeline.entries.map((e) => e.label), entries.slice(1).map((e) => e.label))
  assert.deepEqual(replay.timeline.entries.map((e) => e.kind), ['edit', 'edit', 'edit', 'edit', 'edit'])
  assert.equal(replay.history.nodes.length, 6)
  assert.equal(replay.history.current, 5)
  assert.equal(replay.view.mode, 'fill')
  assert.equal(replay.view.edited, true)
  assert.equal(JSON.parse(d.replayJson).stateId, snap.stateId)
  assert.equal(JSON.parse(d.replayPretty).stateId, snap.stateId)
}

// future steps (look-back) are marked & counted; undo keeps kind/of
{
  const d = recordOf({ current: 3 })
  assert.match(d.markdown, /\| 时间轴 \| 共 5 步 · 当前第 3 步 · 未来 2 步 \|/)
  assert.ok(d.markdown.includes('**时间轴**（共 5 步 · 当前第 3 步 · 未来 2 步）'))
  assert.ok(d.markdown.includes('4. ' + entries[4].label + '（未来）'))
  assert.ok(d.markdown.includes('5. ' + entries[5].label + '（未来）'))
  assert.ok(!d.markdown.includes('2. ' + entries[2].label + '（未来）'))
  const replay = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(d.markdown)[1])
  assert.equal(replay.timeline.current, 3)
  assert.equal(replay.timeline.futureCount, 2)
  assert.equal(replay.timeline.entries.filter((e) => e.future).length, 2)
}
{
  const es = [{ label: '开始', kind: 'start' }, { label: '填 r1c2=3', kind: 'edit' }, { label: '撤销：填 r1c2=3', kind: 'undo', of: '填 r1c2=3' }]
  const d = recordOf({ entries: es, current: 2 })
  assert.ok(d.markdown.includes('2. 撤销：填 r1c2=3'))
  const replay = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(d.markdown)[1])
  assert.equal(replay.timeline.entries[1].kind, 'undo')
  assert.equal(replay.timeline.entries[1].of, '填 r1c2=3')
}

// no steps yet: no timeline section, table still shows 0 步
{
  const es = [{ label: '开始', kind: 'start' }]
  const d = recordOf({ entries: es, current: 0 })
  assert.ok(!d.markdown.includes('**时间轴**'))
  assert.match(d.markdown, /\| 时间轴 \| 共 0 步 · 当前第 0 步 \|/)
  assert.ok(d.markdown.includes('**回放 JSON**'))
}

// annotations + custom puzzle
{
  const d = recordOf({ snapshot: { ...snap, ...fakeAnnot } })
  assert.ok(d.markdown.includes('**标注**：着色 2 格 · 候选色 2 个 · 双值白框 1 个 · 链 2 条 · 双色网 1 组 · ALS 1 层'))
  const replay = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(d.markdown)[1])
  assert.equal(replay.links.length, 2)
  assert.equal(replay.twoNets['navy-yellow'], 'r1c2:4')
  assert.equal(replay.als.length, 1)
}
{
  const d = recordOf({ puzzle: { id: 'DIY', title: '自定义题目', shortTitle: '自定义题目', givensCount: 24, source: 'custom' } })
  assert.equal(d.title, '做题记录：自定义题目 · 27/81 · ' + dateText)
  assert.ok(d.markdown.startsWith('## 做题记录 · 自定义题目\n'))
  assert.ok(d.markdown.includes('| 题目 | 自定义题目（24 给定，自定义导入） |'))
  assert.equal(d.filename, 'sudoku-record-DIY-' + snap.stateId + '.md')
}

// ============================================================================
// 题目状态导出（buildStateExport）— 当前盘面 + 候选 + 标注 + 完整状态 JSON + 想请教
// ============================================================================
{
  const d = stateOf()
  assert.equal(d.title, '题目状态：Nx25 宗师 ③ · 27/81 · ' + dateText)
  assert.equal(d.filename, 'sudoku-state-Nx25-' + snap.stateId + '.md')
  assert.equal(d.jsonFilename, 'sudoku-state-Nx25-' + snap.stateId + '.json')
  assert.equal(d.stateId, snap.stateId)
  assert.equal(d.candidateCells, 1)
  // message = ask + Markdown
  assert.ok(d.message.startsWith(STATE_ASK + '\n\n## 题目状态 · Nx25 宗师 ③\n'))
  assert.equal(d.markdown, d.message)
  assert.match(d.message, /\| 题目 \| Nx25 · 经典 9×9 · 宗师练习 ③（24 给定，内置题库） \|/)
  assert.ok(d.message.includes('| 时间 | ' + timeText + ' |'), 'time row uses local wall clock: ' + timeText)
  assert.match(d.message, /\| 进度 \| 进行中 · 27\/81 格（新填 3） · 候选 1 格 \|/)
  assert.ok(d.message.includes('`' + snap.stateId + '`'))
  assert.ok(d.message.includes(sourceUrl))
  assert.ok(d.message.includes('```text\n' + snap.valuesText.match(/.{9}/g).join('\n') + '\n```'), 'board fence')
  assert.ok(d.message.includes('**候选**（1 格；`格: 数字…`）'))
  assert.ok(d.message.includes('```text\n' + session.candCell + ': 1 2\n```'), 'candidate list line')
  assert.ok(!d.message.includes('**时间轴**'), 'state export must not carry a timeline section')
  assert.ok(!d.message.includes('| 时间轴 |'), 'state export table has no timeline row')
  assert.ok(!d.message.includes('**回放 JSON**'), 'state export does not talk about record replay JSON')
  assert.ok(d.message.includes('**状态 JSON**（完整 snapshot：盘面 + 候选 + 标注；可交给助手分析/校验）'))
  // state JSON: full snapshot-compatible, no history/timeline
  const m = /```json\n([\s\S]*?)\n```/.exec(d.message)
  assert.ok(m, 'state JSON fence present')
  const st = JSON.parse(m[1])
  assert.equal(st.format, 'sudoku-board/web-state@1')
  assert.equal(st.stateId, snap.stateId)
  assert.equal(st.valuesText, snap.valuesText)
  assert.equal(st.schema, 'sudoku-board/snapshot@1')
  assert.equal(typeof st.values, 'object')
  assert.equal(st.values.r1c1, 6, 'full snapshot values map is carried')
  assert.equal(typeof st.fills, 'string')
  assert.equal(st.fills.length, 89, 'fills row string carried')
  assert.equal(st.givens.r1c4, 4)
  assert.equal(JSON.stringify(st.candidates), JSON.stringify(snap.candidates))
  assert.equal(st.puzzle, 'Nx25')
  assert.equal(st.puzzleInfo.id, 'Nx25')
  assert.equal(st.puzzleInfo.source, 'builtin')
  assert.equal(st.history, undefined, 'state JSON has no history')
  assert.equal(st.timeline, undefined, 'state JSON has no timeline')
  assert.equal(st.view.mode, 'fill')
  assert.equal(st.view.edited, true)
  assert.equal(JSON.parse(d.stateJsonMin).stateId, snap.stateId)
  assert.equal(JSON.parse(d.stateJsonPretty).stateId, snap.stateId)
  assert.equal(d.stateJson.stateId, snap.stateId)
  assert.equal(d.stateJson.history, undefined)
  assert.equal(d.message.includes(d.stateJsonMin), true, 'message embeds the minified state JSON')
}

// no candidates → hint to 全标候选 first; candidates ordered row-major + digits ascending
{
  const d = stateOf({ snapshot: { ...snap, candidates: {} } })
  assert.equal(d.candidateCells, 0)
  assert.match(d.message, /\| 进度 \| 进行中 · 27\/81 格（新填 3） · 候选 0 格 \|/)
  assert.ok(d.message.includes('**候选**：未标候选（建议先在页面点「全标候选」后再导出，分析更准）。'))
  assert.ok(!d.message.includes('r1c5: 1 2'))
}
{
  const d = stateOf({ snapshot: { ...snap, candidates: { r9c9: [3, 1], r1c2: [2], r1c5: [9, 1, 5] } } })
  assert.ok(d.message.includes('```text\nr1c2: 2\nr1c5: 1 5 9\nr9c9: 1 3\n```'))
  assert.match(d.message, /\| 进度 \| 进行中 · 27\/81 格（新填 3） · 候选 3 格 \|/)
  assert.equal(d.candidateCells, 3)
}

// annotations + custom puzzle; heavy annotations are all kept (no URL budget anymore)
{
  const d = stateOf({ snapshot: { ...snap, ...fakeAnnot } })
  assert.ok(d.message.includes('**标注**：着色 2 格 · 候选色 2 个 · 双值白框 1 个 · 链 2 条 · 双色网 1 组 · ALS 1 层'))
  const st = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(d.message)[1])
  assert.equal(st.links.length, 2)
  assert.equal(st.twoNets['navy-yellow'], 'r1c2:4')
  assert.equal(st.als.length, 1)
  assert.equal(Object.keys(st.colors).length, 2)
  assert.equal(Object.keys(st.candColors).length, 2)
}
{
  const links = []
  for (let i = 0; i < 40; i += 1) links.push({ from: { cell: 'r' + ((i % 9) + 1) + 'c' + ((i % 8) + 1), digit: (i % 9) + 1 }, to: { cell: 'r' + ((i % 9) + 1) + 'c' + (((i + 1) % 8) + 1), digit: (i % 9) + 1 }, kind: i % 2 ? 'strong' : 'weak' })
  const candColors = {}
  for (let i = 0; i < 40; i += 1) candColors['r' + (Math.floor(i / 9) + 1) + 'c' + ((i % 9) + 1)] = { 1: 'red', 2: 'blue', 3: 'green' }
  const cands = {}
  for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) if ((r + c) % 3 !== 0) cands['r' + r + 'c' + c] = [1, 2, 3, 4, 5, 6, 7]
  const heavy = { ...snap, links, candColors, candidates: cands }
  const d = stateOf({ snapshot: heavy })
  assert.equal(d.candidateCells, 54)
  assert.ok(d.message.includes('**候选**（54 格；`格: 数字…`）'), 'all 54 candidate cells kept (no trimming)')
  assert.equal((d.message.match(/^r\d+c\d+: [\d ]+$/gm) || []).length, 54)
  const st = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(d.message)[1])
  assert.equal(st.links.length, 40)
  assert.equal(Object.keys(st.candColors).length, 40)
  assert.equal(Object.keys(st.candidates).length, 54)
  assert.ok(d.message.length > 6000, 'exports are not bound by the old GitHub URL limit')
}
{
  const d = stateOf({ puzzle: { id: 'DIY', title: '自定义题目', shortTitle: '自定义题目', givensCount: 24, source: 'custom' } })
  assert.equal(d.title, '题目状态：自定义题目 · 27/81 · ' + dateText)
  assert.ok(d.message.includes('## 题目状态 · 自定义题目\n'))
  assert.ok(d.message.includes('| 题目 | 自定义题目（24 给定，自定义导入） |'))
  assert.equal(d.filename, 'sudoku-state-DIY-' + snap.stateId + '.md')
}

// record vs state: different title/heading/body
{
  const r = recordOf()
  const st = stateOf()
  assert.notEqual(r.title, st.title)
  assert.ok(r.title.startsWith('做题记录：'))
  assert.ok(st.title.startsWith('题目状态：'))
  assert.ok(r.markdown.includes('**时间轴**') && !st.message.includes('**时间轴**'))
  assert.ok(st.message.startsWith(STATE_ASK) && !r.markdown.includes(STATE_ASK))
  assert.equal(JSON.parse(r.replayJson).format, 'sudoku-board/web-record@1')
  assert.equal(JSON.parse(st.stateJsonMin).format, 'sudoku-board/web-state@1')
}

// 续十九（2026-12-28 晚 19:14 user）: logic-tool steps carry 工具 + 自动判定的技巧 + 删/填 in the history label;
// the exported record lists them in a dedicated 逻辑工具记录 section so analysis never has to guess.
{
  const toolEntries = [
    { label: '开始', kind: 'start' },
    { label: '填 r4c1=2', kind: 'edit' },
    { label: '逻辑工具：数链（X链、摩天楼） → 删 r1c3:9、r4c1:9', kind: 'edit' },
    { label: '逻辑工具：数对（显性数对、隐性数对） → 删 r1c6:5（补全缺失候选 57 格）', kind: 'edit' },
    { label: '撤销：逻辑工具：数对（显性数对、隐性数对） → 删 r1c6:5（补全缺失候选 57 格）', kind: 'undo', of: '逻辑工具：数对（显性数对、隐性数对） → 删 r1c6:5（补全缺失候选 57 格）' },
    { label: '逻辑工具：鱼（三剑鱼） → 删 r9c4:4', kind: 'edit' },
  ]
  const toolHistory = { nodes: toolEntries.map((e) => e.label), current: 5 }
  const r = buildRecordDoc({ ...baseInput, entries: toolEntries, current: 5, snapshot: { ...snap, history: toolHistory } })
  assert.ok(r.markdown.includes('**逻辑工具记录**（每次点工具都自动记下「哪个键 + 判定了哪些技巧 + 删/填了什么」；分析删数时不用猜）'), 'logic-tool section header')
  assert.ok(r.markdown.includes('- 步骤 2：工具 数链 · 技巧 X链、摩天楼 → 删 r1c3:9、r4c1:9'), 'chains line')
  assert.ok(r.markdown.includes('- 步骤 3：工具 数对 · 技巧 显性数对、隐性数对 → 删 r1c6:5（补全缺失候选 57 格）'), 'subsets line')
  assert.ok(r.markdown.includes('- 步骤 4：撤销：逻辑工具：数对（显性数对、隐性数对） → 删 r1c6:5（补全缺失候选 57 格）'), 'undo line')
  assert.ok(r.markdown.includes('- 步骤 5：工具 鱼 · 技巧 三剑鱼 → 删 r9c4:4'), 'fish line')
  const tl = JSON.parse(r.replayJson).timeline.entries
  assert.equal(tl.length, 5)
  assert.ok(tl.some((e) => /^逻辑工具：数链（X链、摩天楼）/.test(e.label)), 'replay JSON keeps the tool+technique label')
  assert.deepEqual(JSON.parse(r.replayJson).history.nodes, toolHistory.nodes)
  assert.ok(!recordOf().markdown.includes('**逻辑工具记录**'), 'no logic-tool steps → no section')
}

console.log('PASS: export-docs.test — record doc / state export / candidates / annotations / custom / full snapshot / 逻辑工具记录')
