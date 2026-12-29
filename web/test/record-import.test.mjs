// 续二十七（2026-12-29 10:41–10:44 用户）：导入记录 / 导入状态 —— 自动识别格式的纯函数单测。
// 覆盖：题面文本（puzzle）→ 旧解析；导出记录 .json（带/不带 timelineStates；复制给助手整段文本）；
// 导出记录 .md（```json 回放）；导出状态 .json/.md（web-state@1 / DSH snapshot@1）；坏 JSON → invalid；
// cleanGivens / sameGivens / valuesFromRecord / fillsFromRecord / recordTimelineInfo 边界。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  RECORD_FORMAT, RECORD_MD_FORMAT, STATE_FORMAT, SNAPSHOT_FORMAT,
  detectImportPayload, cleanGivens, sameGivens, valuesFromRecord, fillsFromRecord, recordTimelineInfo,
} from '../src/record-import.js'

const bug2 = JSON.parse(fs.readFileSync(new URL('./fixtures/r27-nx57-bug2.json', import.meta.url), 'utf8'))
const loadJson = (obj) => JSON.stringify(obj)
const fence = (obj, lang = 'json') => '```' + lang + '\n' + JSON.stringify(obj) + '\n```'

// ---- 1) 题面文本 → puzzle（交给原 parsePuzzleText，旧行为不变）----
{
  assert.equal(detectImportPayload('530070000600195000098000060800060003400803001700020006060000280000419005000080079').kind, 'puzzle')
  assert.equal(detectImportPayload('530070000\n600195000\n098000060\n800060003\n400803001\n700020006\n060000280\n000419005\n000080079').kind, 'puzzle')
  assert.equal(detectImportPayload('SCv7_32_...').kind, 'puzzle')
  assert.equal(detectImportPayload('').kind, 'puzzle')
}

// ---- 2) 导出状态（web-state@1）：bug2 用户导出 → state；.md 围栏也可识别 ----
{
  const det = detectImportPayload(loadJson(bug2))
  assert.equal(det.kind, 'state')
  assert.equal(det.format, STATE_FORMAT)
  assert.equal(det.hasStates, false)
  assert.equal(det.recordKind, 'snapshot')
  assert.equal(det.steps, 0)
  assert.equal(det.data.stateId, '0600be06')
  // 导出状态 .md（状态 JSON 嵌在 ```json 里，前后有中文说明）
  const md = '# 题目状态 · Nx57\n\n一些说明\n\n' + fence(bug2) + '\n\n**想请教**：……'
  const detMd = detectImportPayload(md)
  assert.equal(detMd.kind, 'state')
  assert.equal(detMd.format, STATE_FORMAT)
  assert.equal(detMd.data.stateId, '0600be06')
  // DSH snapshot@1 也按 state 兼容
  const snap = Object.assign({}, bug2, { format: SNAPSHOT_FORMAT, tag: '@Nx57#0600be06:analyze', ref: '@Nx57#0600be06:analyze' })
  assert.equal(detectImportPayload(loadJson(snap)).kind, 'state')
  assert.equal(detectImportPayload(loadJson(snap)).format, SNAPSHOT_FORMAT)
}

// ---- 3) 导出记录 .json：带 timelineStates → record/withStates；不带 → record 无 states；复制给助手整段文本 ----
const baseSnap = {
  format: RECORD_FORMAT, exportedAt: '2026-12-29T03:10:00.000Z', source: { app: 'sudoku-board-web' },
  puzzle: 'Nx25', puzzleInfo: { id: 'Nx25', title: '宗师 ③', level: '宗师', givensCount: 24, source: 'builtin' },
  variant: 'classic', givens: { r1c1: 5, r1c2: 3 }, values: { r1c1: 5, r1c2: 3, r2c1: 6 }, valuesText: '530000000600000000000000000000000000000000000000000000000000000000000000000000000',
  candidates: { r2c2: [1, 2] }, colors: { r3c3: 'green' }, candColors: { r2c2: { 1: 'red', 2: 'white' } }, links: [], fills: '........./........./........./........./........./........./........./........./.........',
  stateId: '1111aaaa', edited: true,
  history: { nodes: ['开始', '填 r2c1=6', '链 强 r1c1:5 — r1c2:5'], current: 2 },
  timeline: { total: 3, current: 2, futureCount: 0, entries: [
    { i: 0, label: '开始', kind: 'start', future: false },
    { i: 1, label: '填 r2c1=6', kind: 'edit', future: false },
    { i: 2, label: '链 强 r1c1:5 — r1c2:5', kind: 'edit', future: false },
  ] },
  view: { mode: 'digit', selectedCells: ['r1c1'] },
}
const state0 = { values: { r1c1: 5, r1c2: 3 }, fresh: {}, candidates: {}, fills: new Array(81).fill(''), links: [], candColors: {}, twoNets: {}, als: [], borders: [] }
const state1 = { values: { r1c1: 5, r1c2: 3, r2c1: 6 }, fresh: { r2c1: true }, candidates: { r2c2: [1, 2] }, fills: state0.fills, links: [], candColors: { r2c2: { 1: 'red', 2: 'white' } }, twoNets: {}, als: [], borders: [] }
const state2 = { values: state1.values, fresh: state1.fresh, candidates: state1.candidates, fills: state1.fills, links: [{ from: { cell: 'r1c1', digit: 5 }, to: { cell: 'r1c2', digit: 5 }, kind: 'strong' }], candColors: state1.candColors, twoNets: {}, als: [], borders: [] }
{
  const rec = Object.assign({}, baseSnap, { timelineStates: { entries: [
    { i: 0, label: '开始', kind: 'start', state: state0 },
    { i: 1, label: '填 r2c1=6', kind: 'edit', state: state1 },
    { i: 2, label: '链 强 r1c1:5 — r1c2:5', kind: 'edit', state: state2 },
  ] } })
  const det = detectImportPayload(loadJson(rec))
  assert.equal(det.kind, 'record')
  assert.equal(det.format, RECORD_FORMAT)
  assert.equal(det.hasStates, true)
  assert.equal(det.recordKind, 'timeline')
  assert.equal(det.steps, 2)
  assert.equal(det.futureCount, 0)
  // 「复制给助手」整段文本：sudoku-board-export 围栏 + 前后说明
  const msg = '请分析校验以下网页版导出的数独盘面（含历史记录）：\n\n```sudoku-board-export\n' + JSON.stringify(rec) + '\n```\n'
  const detMsg = detectImportPayload(msg)
  assert.equal(detMsg.kind, 'record')
  assert.equal(detMsg.hasStates, true)
  assert.equal(detMsg.data.stateId, '1111aaaa')
  // 不含 timelineStates → record 但 hasStates false
  const noStates = Object.assign({}, baseSnap)
  const detNo = detectImportPayload(loadJson(noStates))
  assert.equal(detNo.kind, 'record')
  assert.equal(detNo.hasStates, false)
  assert.equal(detNo.steps, 2)
  // 回看留下的未来节点（current=1, total=3）
  const withFuture = Object.assign({}, baseSnap, { timeline: { total: 3, current: 1, futureCount: 1, entries: [
    { i: 0, label: '开始', kind: 'start', future: false }, { i: 1, label: '填 r2c1=6', kind: 'edit', future: false }, { i: 2, label: '链 强 r1c1:5 — r1c2:5', kind: 'edit', future: true },
  ] } })
  const detF = detectImportPayload(loadJson(withFuture))
  assert.equal(detF.steps, 2)
  assert.equal(detF.futureCount, 1)
  assert.equal(recordTimelineInfo(withFuture).current, 1)
  assert.equal(recordTimelineInfo(withFuture).futureCount, 1)
}

// ---- 4) 导出记录 .md（回放 JSON 嵌在 ```json，format web-record@1，无 timelineStates）----
{
  const replay = {
    format: RECORD_MD_FORMAT, puzzleInfo: baseSnap.puzzleInfo, stateId: '1111aaaa', valuesText: baseSnap.valuesText,
    givens: baseSnap.givens, candidates: baseSnap.candidates, colors: baseSnap.colors, candColors: baseSnap.candColors,
    links: [], twoNets: {}, als: [], history: baseSnap.history, timeline: baseSnap.timeline, view: baseSnap.view,
  }
  const md = '# 数独做题记录 · Nx25\n\n## 回放 JSON\n\n' + fence(replay) + '\n'
  const det = detectImportPayload(md)
  assert.equal(det.kind, 'record')
  assert.equal(det.format, RECORD_MD_FORMAT)
  assert.equal(det.hasStates, false)
  assert.equal(det.steps, 2)
  assert.equal(valuesFromRecord(det.data).r2c1, 6)
  assert.equal(valuesFromRecord(det.data).r9c9, undefined)
  const info = recordTimelineInfo(det.data)
  assert.equal(info.total, 3)
  assert.equal(info.current, 2)
  assert.equal(info.withStates, false)
}

// ---- 5) 坏 JSON / 非记录 JSON → invalid（明确报错，不落到题面解析）----
{
  const bad = detectImportPayload('{"foo":1,"bar":[1,2]}')
  assert.equal(bad.kind, 'invalid')
  assert.ok(/不像数独导出记录\/状态/.test(bad.reason))
  assert.equal(detectImportPayload('[1,2,3]').kind, 'invalid')
  assert.equal(detectImportPayload('not json, just words').kind, 'puzzle')
  assert.equal(detectImportPayload('{"values":{"r1c1":5},"puzzle":"Nx25"}').kind, 'state', '记录特征兼容未标注 format 的盘面 JSON')
}

// ---- 6) cleanGivens / sameGivens / valuesFromRecord / fillsFromRecord 边界 ----
{
  assert.deepEqual(cleanGivens({ r1c1: 5, r1c2: '3', r1c3: 0, r1c4: 10, bad: 1, r2c2: 'x' }), { r1c1: 5, r1c2: 3 })
  assert.equal(sameGivens({ r1c1: 5, r2c2: 3 }, { r2c2: '3', r1c1: '5' }), true)
  assert.equal(sameGivens({ r1c1: 5 }, { r1c1: 6 }), false)
  assert.equal(sameGivens({ r1c1: 5 }, { r1c1: 5, r2c2: 1 }), false)
  // values 优先；无 values 时用 valuesText（81 位，0/非数字=空）
  assert.deepEqual(valuesFromRecord({ values: { r1c1: 5, r2c2: 9 }, valuesText: '1'.repeat(81) }), { r1c1: 5, r2c2: 9 })
  assert.deepEqual(valuesFromRecord({ valuesText: '500000000000000000000000000000000000000000000000000000000000000000000000000000009' }), { r1c1: 5, r9c9: 9 })
  assert.deepEqual(valuesFromRecord({ values: { bad: 5, r1c1: 0 } }), {})
  // fills：优先 fills 串（9 行 `/` 分隔，字符为颜色 key）；否则 colors（颜色名 → key）
  const colorOptions = [{ key: 'g', name: '绿色' }, { key: 'b', name: '蓝色' }]
  const fillsStr = 'g......../........./....b..../........./........./........./........./........./.........'
  const f1 = fillsFromRecord({ fills: fillsStr }, colorOptions)
  assert.equal(f1[0], 'g'); assert.equal(f1[(2 * 9) + 4], 'b'); assert.equal(f1[80], '')
  const f2 = fillsFromRecord({ colors: { r1c1: '绿色', r3c5: '蓝色', r4c4: '未知色' } }, colorOptions)
  assert.equal(f2[0], 'g'); assert.equal(f2[(2 * 9) + 4], 'b'); assert.equal(f2[(3 * 9) + 3], ''); assert.equal(f2[80], '')
  assert.deepEqual(fillsFromRecord({}, []).length, 81)
  assert.deepEqual(recordTimelineInfo({}).entries, [])
  assert.equal(recordTimelineInfo({ timeline: { entries: [{ i: 0, label: '开始', kind: 'start' }] } }).steps, 0)
}

console.log('web record-import: auto-detect (puzzle / web-export@1 with+without timelineStates / web-record@1 .md / web-state@1 .json+.md / snapshot@1 / bad JSON) + givens/values/fills/timeline helpers ok')
