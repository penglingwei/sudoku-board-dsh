import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { BUILTIN_PUZZLES } from '../src/puzzles.js'
import {
  ISSUE_LABEL, ISSUE_LABEL_RECORD, ISSUE_LABEL_STATE, ISSUE_REPO_FALLBACK, MAX_ISSUE_URL, STATE_ASK,
  issueRepoFor, formatTimestamp, formatDate, boardLines, annotationText, candidateList,
  newIssueUrl, buildIssueDraft,
} from '../src/issue.js'

const here = fileURLToPath(new URL('.', import.meta.url))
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
  // a couple of candidate marks on an empty cell (if any remains)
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
  ...(session.candCell ? [{ label: '候选 ' + session.candCell + ':1', kind: 'edit' }, { label: '候选 ' + session.candCell + ':2', kind: 'edit' }] : []),
]
const current = entries.length - 1
const history = { entries, current }
const snap = makeSnapshot(baseModel, session.ed, display, 'analyze', history, { selection: [], multi: false })
const sourceUrl = 'https://penglingwei.github.io/sudoku-board-dsh/'
const now = new Date('2026-12-26T15:55:00+08:00')
const view = { mode: 'fill', selectedCells: [], multiMode: false, highlightDigit: 0, edited: true }
const baseInput = { repo: 'penglingwei/sudoku-board-dsh', puzzle, snapshot: snap, entries, current, view, sourceUrl, now }
const draftOf = (extra) => buildIssueDraft({ ...baseInput, ...(extra || {}) })
const urlOf = (d) => new URL(d.url)
const qOf = (d) => urlOf(d).searchParams

// ---- repo resolution -------------------------------------------------------
assert.equal(issueRepoFor({ hostname: 'penglingwei.github.io', pathname: '/sudoku-board-dsh/', search: '' }), 'penglingwei/sudoku-board-dsh')
assert.equal(issueRepoFor({ hostname: 'penglingwei.github.io', pathname: '/sudoku-board-dsh/index.html', search: '?x=1' }), 'penglingwei/sudoku-board-dsh')
assert.equal(issueRepoFor({ hostname: 'alice.github.io', pathname: '/sudoku-board-dsh/', search: '' }), 'alice/sudoku-board-dsh', 'fork on github.io points at the fork repo')
assert.equal(issueRepoFor({ hostname: '127.0.0.1', pathname: '/', search: '' }), ISSUE_REPO_FALLBACK, 'local preview falls back to the canonical repo')
assert.equal(issueRepoFor({ hostname: 'sudoku.example.com', pathname: '/', search: '' }), ISSUE_REPO_FALLBACK, 'custom domain falls back')
assert.equal(issueRepoFor({ hostname: 'penglingwei.github.io', pathname: '/sudoku-board-dsh/', search: '?issueRepo=foo/bar' }), 'foo/bar', '?issueRepo= overrides')
assert.equal(issueRepoFor({ hostname: 'penglingwei.github.io', pathname: '/sudoku-board-dsh/', search: '?issueRepo=bad' }), 'penglingwei/sudoku-board-dsh', 'invalid override ignored')
assert.equal(issueRepoFor(null), ISSUE_REPO_FALLBACK)
assert.equal(issueRepoFor({ hostname: 'penglingwei.github.io', pathname: '/', search: '' }), ISSUE_REPO_FALLBACK, 'user-site root has no repo segment')

// ---- small pure helpers ----------------------------------------------------
assert.match(formatTimestamp(now), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}（UTC[+-]\d{1,2}(:\d{2})?）$/)
// Wall clock is the device's LOCAL time (CI runs in UTC, dev machines in UTC+8): assert against
// the Date's own local getters instead of hard-coding 15:55.
{
  const d = new Date('2026-12-26T15:55:00+08:00')
  const pad = (n) => String(n).padStart(2, '0')
  const localHM = pad(d.getHours()) + ':' + pad(d.getMinutes())
  assert.equal(formatTimestamp(d).includes(' ' + localHM + '（'), true, 'local wall clock ' + localHM)
  assert.equal(formatTimestamp(d).slice(0, 10), d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()))
  // Offset shown must match the device's real UTC offset (UTC+8 here, UTC+0 in CI).
  const off = -d.getTimezoneOffset()
  const wantTz = 'UTC' + (off >= 0 ? '+' : '-') + Math.floor(Math.abs(off) / 60) + (Math.abs(off) % 60 ? ':' + pad(Math.abs(off) % 60) : '')
  assert.equal(formatTimestamp(d).includes('（' + wantTz + '）'), true, 'timezone label ' + wantTz)
}
assert.equal(formatDate(now), formatTimestamp(now).slice(0, 10))
assert.deepEqual(boardLines(snap.valuesText), snap.valuesText.match(/.{9}/g))
assert.equal(boardLines('').length, 9)
assert.equal(boardLines('').every((row) => row === '000000000'), true)
assert.equal(boardLines('12').join(''), '12' + '0'.repeat(79))

// annotation summary counts (fake snapshot)
const fakeAnnot = {
  colors: { r1c1: 'green', r1c2: 'blue' },
  candColors: { r2c2: { 3: 'red', 4: 'blue' }, r2c3: { 5: 'white' } },
  links: [{ from: { cell: 'r1c1', digit: 1 }, to: { cell: 'r1c2', digit: 1 }, kind: 'strong' }, { from: { cell: 'r3c1', digit: 2 }, to: { cell: 'r3c2', digit: 2 }, kind: 'weak' }],
  twoNets: { 'navy-yellow': 'r1c2:4' },
  als: [{ type: 'als-xy-wing' }],
}
assert.equal(annotationText(fakeAnnot), '着色 2 格 · 候选色 2 个 · 双值白框 1 个 · 链 2 条 · 双色网 1 组 · ALS 1 层')
assert.equal(annotationText({}), '')

// ---- URL builder -----------------------------------------------------------
{
  const u = newIssueUrl({ repo: 'penglingwei/sudoku-board-dsh', title: '做题记录：Nx25', body: 'a b\nc|d #1', labels: ISSUE_LABEL })
  const parsed = new URL(u)
  assert.equal(parsed.origin + parsed.pathname, 'https://github.com/penglingwei/sudoku-board-dsh/issues/new')
  assert.equal(parsed.searchParams.get('title'), '做题记录：Nx25')
  assert.equal(parsed.searchParams.get('body'), 'a b\nc|d #1')
  assert.equal(parsed.searchParams.get('labels'), ISSUE_LABEL)
  assert.equal(newIssueUrl({ repo: 'not a repo', title: 't', body: 'b' }).startsWith('https://github.com/' + ISSUE_REPO_FALLBACK + '/issues/new?'), true, 'bad repo falls back')
}

// ---- draft: small session → full record + replay JSON fits ------------------
{
  const d = draftOf()
  assert.equal(d.stage, 'full')
  assert.equal(d.replayIncluded, true)
  assert.equal(d.replayOmitted, false)
  assert.equal(d.truncated, false)
  assert.equal(d.repo, 'penglingwei/sudoku-board-dsh')
  assert.equal(d.label, ISSUE_LABEL)
  assert.ok(d.urlLength <= MAX_ISSUE_URL, 'url ' + d.urlLength + ' should be ≤ ' + MAX_ISSUE_URL)
  assert.equal(d.urlLength, d.url.length)
  // title
  assert.match(d.title, /^做题记录：Nx25 宗师 ③ · \d+\/81 · \d{4}-\d{2}-\d{2}$/)
  assert.ok(d.title.length <= 256)
  // URL params round-trip exactly (GitHub prefill reads title/body/labels)
  const q = qOf(d)
  assert.equal(q.get('title'), d.title)
  assert.equal(q.get('body'), d.body)
  assert.equal(q.get('labels'), ISSUE_LABEL)
  // body sections
  assert.match(d.body, /^## 做题记录 · Nx25 宗师 ③\n/)
  assert.match(d.body, /\| 题目 \| Nx25 · 经典 9×9 · 宗师练习 ③（24 给定，内置题库） \|/)
  assert.match(d.body, /\| 进度 \| 进行中 · 27\/81 格（新填 3） · 候选 1 格 \|/)
  assert.match(d.body, /\| 时间轴 \| 共 5 步 · 当前第 5 步 \|/)
  assert.ok(d.body.includes('`' + snap.stateId + '`'), 'stateId in table')
  assert.ok(d.body.includes(sourceUrl), 'page url in table')
  assert.ok(d.body.includes('```text\n' + snap.valuesText.match(/.{9}/g).join('\n') + '\n```'), 'board fence')
  assert.ok(d.body.includes('**时间轴**（共 5 步 · 当前第 5 步）'))
  assert.ok(d.body.includes('1. 填 ' + session.fills[0].cell + '=' + session.fills[0].digit))
  assert.ok(d.body.includes('5. 候选 ' + session.candCell + ':2'))
  assert.ok(d.body.includes('<details>') && d.body.includes('```json'))
  // replay JSON: parse the fence & verify it carries the snapshot + timeline + view
  const m = /```json\n([\s\S]*?)\n```/.exec(d.body)
  assert.ok(m, 'replay JSON fence present')
  const replay = JSON.parse(m[1])
  assert.equal(replay.format, 'sudoku-board/web-issue@1')
  assert.equal(replay.stateId, snap.stateId)
  assert.equal(replay.valuesText, snap.valuesText)
  assert.equal(replay.puzzleInfo.id, 'Nx25')
  assert.equal(replay.puzzleInfo.source, 'builtin')
  assert.equal(replay.timeline.total, 5)
  assert.equal(replay.timeline.current, 5)
  assert.equal(replay.timeline.futureCount, 0)
  assert.equal(replay.timeline.entries.length, 5)
  assert.deepEqual(replay.timeline.entries.map((e) => e.label), entries.slice(1).map((e) => e.label))
  assert.deepEqual(replay.timeline.entries.map((e) => e.kind), ['edit', 'edit', 'edit', 'edit', 'edit'])
  assert.equal(replay.view.mode, 'fill')
  assert.equal(replay.view.edited, true)
  assert.equal(JSON.parse(d.replayMin).stateId, snap.stateId)
  assert.equal(JSON.parse(d.replayPretty).stateId, snap.stateId)
  assert.equal(d.replayBytes, d.replayMin.length)
}

// ---- future steps (look-back) are marked & counted --------------------------
{
  const d = draftOf({ current: 3 })
  assert.match(d.body, /\| 时间轴 \| 共 5 步 · 当前第 3 步 · 未来 2 步 \|/)
  assert.ok(d.body.includes('**时间轴**（共 5 步 · 当前第 3 步 · 未来 2 步）'))
  assert.ok(d.body.includes('3. ') && d.body.includes('4. '))
  assert.ok(d.body.includes('4. ' + entries[4].label + '（未来）'), 'step 4 is marked future')
  assert.ok(d.body.includes('5. ' + entries[5].label + '（未来）'), 'step 5 is marked future')
  assert.ok(!d.body.includes('2. ' + entries[2].label + '（未来）'), 'current step is not future')
  const replay = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(d.body)[1])
  assert.equal(replay.timeline.current, 3)
  assert.equal(replay.timeline.futureCount, 2)
  assert.equal(replay.timeline.entries.filter((e) => e.future).length, 2)
}

// ---- undo steps keep their label/kind --------------------------------------
{
  const es = [{ label: '开始', kind: 'start' }, { label: '填 r1c2=3', kind: 'edit' }, { label: '撤销：填 r1c2=3', kind: 'undo', of: '填 r1c2=3' }]
  const d = draftOf({ entries: es, current: 2 })
  assert.ok(d.body.includes('2. 撤销：填 r1c2=3'))
  const replay = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(d.body)[1])
  assert.equal(replay.timeline.entries[1].kind, 'undo')
  assert.equal(replay.timeline.entries[1].of, '填 r1c2=3')
}

// ---- no steps yet: no timeline section, still builds -----------------------
{
  const es = [{ label: '开始', kind: 'start' }]
  const d = draftOf({ entries: es, current: 0, snapshot: { ...snap, valuesText: nx25.givens ? snap.valuesText : snap.valuesText } })
  assert.equal(d.stage, 'full')
  assert.equal(d.stats.stepCount, 0)
  assert.ok(!d.body.includes('**时间轴**'))
  assert.match(d.body, /\| 时间轴 \| 共 0 步 · 当前第 0 步 \|/)
}

// ---- annotations summary appears when present ------------------------------
{
  const d = draftOf({ snapshot: { ...snap, ...fakeAnnot } })
  assert.ok(d.body.includes('**标注**：着色 2 格 · 候选色 2 个 · 双值白框 1 个 · 链 2 条 · 双色网 1 组 · ALS 1 层'))
}

// ---- custom puzzle heading / source ----------------------------------------
{
  const d = draftOf({ puzzle: { id: 'DIY', title: '自定义题目', shortTitle: '自定义题目', givensCount: 24, source: 'custom' } })
  assert.match(d.title, /^做题记录：自定义题目 · \d+\/81 · /)
  assert.ok(d.body.startsWith('## 做题记录 · 自定义题目\n'))
  assert.ok(d.body.includes('| 题目 | 自定义题目（24 给定，自定义导入） |'))
}

// ---- medium-long timeline (110 steps): full timeline readable, replay dropped, still fits
{
  const many = [{ label: '开始', kind: 'start' }]
  for (let i = 1; i <= 110; i += 1) {
    const cell = 'r' + ((i % 9) + 1) + 'c' + (((i * 3) % 9) + 1)
    many.push({ label: (i % 7 === 0 ? '撤销：填 ' : '填 ') + cell + '=' + ((i % 9) + 1), kind: i % 7 === 0 ? 'undo' : 'edit' })
  }
  const d = draftOf({ entries: many, current: 110 })
  assert.equal(d.stage, 'no-replay', 'replay JSON dropped first; got ' + d.stage)
  assert.equal(d.replayIncluded, false)
  assert.equal(d.replayOmitted, true)
  assert.equal(d.truncated, false)
  assert.equal(d.timelineShown, 110)
  assert.equal(d.timelineTotal, 110)
  assert.ok(d.urlLength <= MAX_ISSUE_URL, 'url ' + d.urlLength)
  assert.ok(d.body.includes('110. '))
  assert.ok(!d.body.includes('<details>'))
  assert.ok(d.body.includes('回放 JSON 较长已省略'))
  assert.equal(qOf(d).get('body'), d.body)
  // the clipboard payload still has the full timeline
  const replay = JSON.parse(d.replayPretty)
  assert.equal(replay.timeline.entries.length, 110)
  assert.equal(replay.timeline.total, 110)
}

// ---- huge timeline (400 long steps): trimmed to recent N, still fits & keeps the end
{
  const many = [{ label: '开始', kind: 'start' }]
  for (let i = 1; i <= 400; i += 1) {
    many.push({ label: '填 r' + ((i % 9) + 1) + 'c' + (((i * 3) % 9) + 1) + '=' + ((i % 9) + 1) + '（自动1 44 格·含 4 个区块唯一位置）', kind: 'edit' })
  }
  const d = draftOf({ entries: many, current: 400 })
  assert.ok(['recent', 'minimal'].includes(d.stage), 'expected recent/minimal, got ' + d.stage)
  assert.equal(d.truncated, true)
  assert.equal(d.replayIncluded, false)
  assert.ok(d.urlLength <= MAX_ISSUE_URL, 'url ' + d.urlLength + ' stage ' + d.stage)
  assert.ok(d.timelineShown < 400)
  assert.ok(d.body.includes('记录较长'))
  assert.ok(!d.body.includes('<details>'))
  assert.equal(qOf(d).get('body'), d.body)
  if (d.stage === 'recent') {
    assert.ok(d.timelineShown >= 1)
    assert.ok(d.body.includes('仅列最近 ' + d.timelineShown + ' 步'))
    assert.ok(d.body.includes('400. ' + many[400].label), 'latest step kept')
    assert.ok(d.body.includes((400 - d.timelineShown + 1) + '. '), 'first shown step numbered from original index')
    assert.ok(!d.body.includes('1. ' + many[1].label), 'oldest step dropped')
  }
  const replay = JSON.parse(d.replayPretty)
  assert.equal(replay.timeline.entries.length, 400, 'clipboard replay keeps all 400 steps')
  assert.equal(replay.timeline.total, 400)
}

// ---- tiny maxUrl forces the minimal stage ----------------------------------
{
  const d = draftOf({ maxUrl: 700 })
  assert.equal(d.stage, 'minimal')
  assert.equal(d.timelineShown, 0)
  assert.equal(d.truncated, true)
  assert.equal(d.replayIncluded, false)
  assert.ok(!d.body.includes('**时间轴**'))
  assert.ok(d.body.includes('时间轴与回放 JSON 已省略'))
  assert.ok(d.body.includes('**当前盘面**'))
  assert.equal(qOf(d).get('body'), d.body)
}


// ============================================================================
// 题目状态（kind: 'state'）— 当前盘面 + 候选 + 标注 + 状态 JSON + 求分析/提示
// ============================================================================
assert.equal(ISSUE_LABEL_RECORD, '做题记录')
assert.equal(ISSUE_LABEL_STATE, '题目状态')
assert.equal(ISSUE_LABEL, '做题记录')
assert.equal(candidateList({ candidates: { r9c9: [3, 1], r1c2: [2], r1c5: [9, 1, 5], r2c1: [] } }).map((c) => c.cell + ':' + c.digits.join('')).join(','), 'r1c2:2,r1c5:159,r9c9:13')
assert.deepEqual(candidateList({}), [])

const stateInput = { ...baseInput, kind: 'state' }
const stateDraftOf = (extra) => buildIssueDraft({ ...stateInput, ...(extra || {}) })

// ---- state: small session → full state + state JSON fits --------------------
{
  const d = stateDraftOf()
  assert.equal(d.kind, 'state')
  assert.equal(d.label, '题目状态')
  assert.equal(d.stage, 'full')
  assert.equal(d.replayIncluded, true)
  assert.equal(d.replayOmitted, false)
  assert.equal(d.truncated, false)
  assert.equal(d.timelineTotal, 0)
  assert.equal(d.candidateCells, 1)
  assert.equal(d.candidatesShown, 1)
  assert.ok(d.urlLength <= MAX_ISSUE_URL, 'state url ' + d.urlLength + ' should be ≤ ' + MAX_ISSUE_URL)
  assert.match(d.title, /^题目状态（求分析\/提示）：Nx25 宗师 ③ · \d+\/81 · \d{4}-\d{2}-\d{2}$/)
  assert.ok(d.title.length <= 256)
  const q = qOf(d)
  assert.equal(q.get('title'), d.title)
  assert.equal(q.get('body'), d.body)
  assert.equal(q.get('labels'), '题目状态')
  assert.equal(q.get('labels') === ISSUE_LABEL_RECORD, false, 'state issue uses the 题目状态 label, not 做题记录')
  // body: state only — no timeline/history sections
  assert.match(d.body, /^## 题目状态 · Nx25 宗师 ③\n/)
  assert.match(d.body, /\| 题目 \| Nx25 · 经典 9×9 · 宗师练习 ③（24 给定，内置题库） \|/)
  assert.match(d.body, /\| 进度 \| 进行中 · 27\/81 格（新填 3） · 候选 1 格 \|/)
  assert.ok(d.body.includes('`' + snap.stateId + '`'))
  assert.ok(d.body.includes(sourceUrl))
  assert.ok(d.body.includes('**想请教**：' + STATE_ASK))
  assert.ok(STATE_ASK.includes('简单技巧') && STATE_ASK.includes('提示') && STATE_ASK.includes('不用直接给完整答案'))
  assert.ok(d.body.includes('```text\n' + snap.valuesText.match(/.{9}/g).join('\n') + '\n```'), 'board fence')
  assert.ok(d.body.includes('**候选**（1 格；`格: 数字…`）'))
  assert.ok(d.body.includes('```text\n' + session.candCell + ': 1 2\n```'), 'candidate list line')
  assert.ok(!d.body.includes('**时间轴**'), 'state issue must not carry a timeline section')
  assert.ok(!d.body.includes('| 时间轴 |'), 'state issue table has no timeline row')
  assert.ok(!d.body.includes('回放 JSON'), 'state issue does not talk about record replay JSON')
  // state JSON: compact state, no history/timeline
  const m = /```json\n([\s\S]*?)\n```/.exec(d.body)
  assert.ok(m, 'state JSON fence present')
  const replay = JSON.parse(m[1])
  assert.equal(replay.format, 'sudoku-board/web-issue-state@1')
  assert.equal(replay.stateId, snap.stateId)
  assert.equal(replay.valuesText, snap.valuesText)
  // snap comes from the vm realm (client.js), replay from JSON.parse in this realm: compare structurally
  assert.equal(JSON.stringify(replay.givens), JSON.stringify(snap.givens))
  assert.equal(JSON.stringify(replay.candidates), JSON.stringify(snap.candidates))
  assert.equal(replay.puzzleInfo.id, 'Nx25')
  assert.equal(replay.puzzleInfo.source, 'builtin')
  assert.equal(replay.history, undefined, 'state JSON has no history')
  assert.equal(replay.timeline, undefined, 'state JSON has no timeline')
  assert.equal(replay.view.mode, 'fill')
  assert.equal(replay.view.edited, true)
  assert.equal(JSON.parse(d.replayMin).stateId, snap.stateId)
  assert.equal(JSON.parse(d.replayPretty).stateId, snap.stateId)
  assert.equal(d.replayBytes, d.replayMin.length)
}

// ---- state: no candidates → hint to 全标候选 first --------------------------
{
  const d = stateDraftOf({ snapshot: { ...snap, candidates: {} } })
  assert.equal(d.stage, 'full')
  assert.equal(d.candidateCells, 0)
  assert.equal(d.candidatesShown, 0)
  assert.match(d.body, /\| 进度 \| 进行中 · 27\/81 格（新填 3） · 候选 0 格 \|/)
  assert.ok(d.body.includes('**候选**：未标候选（建议先在页面点「全标候选」后再发，分析更准）。'))
  assert.ok(!d.body.includes('r1c5: 1 2'))
}

// ---- state: candidate order is row-major + digits ascending ----------------
{
  const d = stateDraftOf({ snapshot: { ...snap, candidates: { r9c9: [3, 1], r1c2: [2], r1c5: [9, 1, 5] } } })
  assert.ok(d.body.includes('```text\nr1c2: 2\nr1c5: 1 5 9\nr9c9: 1 3\n```'))
  assert.match(d.body, /\| 进度 \| 进行中 · 27\/81 格（新填 3） · 候选 3 格 \|/)
  assert.equal(d.candidateCells, 3)
}

// ---- state: annotations summary + custom puzzle + ask line ----------------
{
  const d = stateDraftOf({ snapshot: { ...snap, ...fakeAnnot } })
  assert.ok(d.body.includes('**标注**：着色 2 格 · 候选色 2 个 · 双值白框 1 个 · 链 2 条 · 双色网 1 组 · ALS 1 层'))
  const replay = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(d.body)[1])
  assert.equal(replay.links.length, 2)
  assert.equal(replay.twoNets['navy-yellow'], 'r1c2:4')
  assert.equal(replay.als.length, 1)
}
{
  const d = stateDraftOf({ puzzle: { id: 'DIY', title: '自定义题目', shortTitle: '自定义题目', givensCount: 24, source: 'custom' } })
  assert.match(d.title, /^题目状态（求分析\/提示）：自定义题目 · \d+\/81 · /)
  assert.ok(d.body.startsWith('## 题目状态 · 自定义题目\n'))
  assert.ok(d.body.includes('| 题目 | 自定义题目（24 给定，自定义导入） |'))
}

// ---- state: heavy annotations → full JSON no longer fits → no-json stage, still fits
{
  const links = []
  for (let i = 0; i < 40; i += 1) {
    links.push({ from: { cell: 'r' + ((i % 9) + 1) + 'c' + ((i % 8) + 1), digit: (i % 9) + 1 }, to: { cell: 'r' + ((i % 9) + 1) + 'c' + (((i + 1) % 8) + 1), digit: (i % 9) + 1 }, kind: i % 2 ? 'strong' : 'weak' })
  }
  const candColors = {}
  for (let i = 0; i < 40; i += 1) candColors['r' + (Math.floor(i / 9) + 1) + 'c' + ((i % 9) + 1)] = { 1: 'red', 2: 'blue', 3: 'green' }
  const heavy = { ...snap, links, candColors }
  const d = stateDraftOf({ snapshot: heavy })
  assert.equal(d.stage, 'no-json', 'heavy state JSON should be dropped; got ' + d.stage + ' url ' + d.urlLength)
  assert.equal(d.replayIncluded, false)
  assert.equal(d.replayOmitted, true)
  assert.equal(d.truncated, false)
  assert.equal(d.candidatesShown, 1)
  assert.ok(d.urlLength <= MAX_ISSUE_URL, 'url ' + d.urlLength)
  assert.ok(d.body.includes('状态 JSON 较长已省略'))
  assert.ok(!d.body.includes('<details>'))
  assert.ok(d.body.includes('**想请教**：' + STATE_ASK))
  assert.ok(d.body.includes('r1c5: 1 2'), 'candidate list stays complete in no-json stage')
  const replay = JSON.parse(d.replayPretty)
  assert.equal(replay.links.length, 40)
  assert.equal(replay.format, 'sudoku-board/web-issue-state@1')
  assert.equal(Object.keys(replay.candColors).length, 40)
}

// ---- state: very many candidates → trim-candidates / minimal via maxUrl scan
{
  const cands = {}
  for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) {
    if ((r + c) % 3 === 0) continue // 54 cells with 7 candidates each
    cands['r' + r + 'c' + c] = [1, 2, 3, 4, 5, 6, 7]
  }
  const many = { ...snap, candidates: cands }
  const total = Object.keys(cands).length
  const seen = new Set()
  let trim = null
  let minimal = null
  for (let max = 1600; max <= 5200; max += 100) {
    const d = stateDraftOf({ snapshot: many, maxUrl: max })
    seen.add(d.stage)
    assert.equal(qOf(d).get('body'), d.body, 'body round-trips at maxUrl ' + max)
    if (d.stage === 'trim-candidates') {
      if (!trim) trim = { d, max }
      assert.ok(d.urlLength <= max, 'trim url ' + d.urlLength + ' ≤ ' + max)
      assert.equal(d.truncated, true)
      assert.equal(d.replayIncluded, false)
      assert.ok(d.candidatesShown >= 1 && d.candidatesShown < total)
      assert.ok(d.body.includes('**候选**（' + total + ' 格 · 仅列前 ' + d.candidatesShown + ' 格；`格: 数字…`）'))
      assert.ok(d.body.includes('…（还有 ' + (total - d.candidatesShown) + ' 格候选已省略）'))
      assert.ok(d.body.includes('候选仅列前 ' + d.candidatesShown + ' 格（共 ' + total + ' 格）'))
      const replay = JSON.parse(d.replayPretty)
      assert.equal(Object.keys(replay.candidates).length, total, 'clipboard state JSON keeps every candidate cell')
    }
    if (d.stage === 'minimal') {
      if (!minimal) minimal = { d, max }
      assert.equal(d.candidatesShown, 0)
      assert.equal(d.replayIncluded, false)
      assert.ok(d.body.includes('候选列表与状态 JSON 已省略（共 ' + total + ' 格候选）'))
      assert.ok(!d.body.includes('**候选**（'))
      assert.ok(d.body.includes('**当前盘面**'))
      assert.ok(d.body.includes('**想请教**：' + STATE_ASK))
    }
  }
  assert.ok(seen.has('full') || seen.has('no-json'), 'full/no-json should appear for large maxUrl; stages=' + [...seen].join(','))
  assert.ok(trim, 'trim-candidates stage should be reachable; stages=' + [...seen].join(','))
  assert.ok(minimal, 'minimal stage should be reachable; stages=' + [...seen].join(','))
  if (trim) {
    // candidate lines listed are the first N row-major cells, in order
    const listed = candidateList(many).slice(0, trim.d.candidatesShown).map((it) => it.cell + ': ' + it.digits.join(' '))
    assert.ok(trim.d.body.includes('```text\n' + listed.join('\n') + '\n…（还有 ' + (total - trim.d.candidatesShown) + ' 格候选已省略）\n```'))
  }
}

// ---- state: tiny maxUrl → minimal state ------------------------------------
{
  const d = stateDraftOf({ maxUrl: 700 })
  assert.equal(d.stage, 'minimal')
  assert.equal(d.candidatesShown, 0)
  assert.equal(d.truncated, true)
  assert.equal(d.replayIncluded, false)
  assert.ok(d.body.includes('**想请教**：' + STATE_ASK))
  assert.ok(d.body.includes('**当前盘面**'))
  assert.ok(d.body.includes('题目状态较长：候选列表与状态 JSON 已省略'))
  assert.ok(!d.body.includes('<details>'))
  assert.equal(qOf(d).get('body'), d.body)
}

// ---- record vs state: same session, different issue kind/label/body --------
{
  const r = draftOf()
  const st = stateDraftOf()
  assert.equal(r.kind, 'record')
  assert.equal(st.kind, 'state')
  assert.equal(r.label, '做题记录')
  assert.equal(st.label, '题目状态')
  assert.notEqual(r.title, st.title)
  assert.ok(r.title.startsWith('做题记录：'))
  assert.ok(st.title.startsWith('题目状态（求分析/提示）：'))
  assert.ok(r.body.includes('**时间轴**') && !st.body.includes('**时间轴**'))
  assert.ok(st.body.includes('**想请教**') && !r.body.includes('**想请教**'))
  assert.equal(r.replayIncluded, true)
  assert.equal(st.replayIncluded, true)
  assert.equal(JSON.parse(r.replayMin).format, 'sudoku-board/web-issue@1')
  assert.equal(JSON.parse(st.replayMin).format, 'sudoku-board/web-issue-state@1')
}

console.log('PASS: issue.test — repo/url/length/fitting/replay/timeline/custom/annotations/state')

