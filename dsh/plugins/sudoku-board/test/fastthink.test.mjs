/**
 * sudokuagent fast-think tests:
 * - pure planner classification / fallback rules
 * - fake Host ctx `llm/stream` interception: fast hit (no next()), fallback (next()),
 *   session auto-enable only for sessions with sudoku state, explicit on/off,
 *   real apply via applyAction (new card fence + persisted state), inert text-only,
 *   built-in commands (clean / auto candidates / fill / remove candidates / undo /
 *   next-step / check), write-command local errors, fast-think-log.jsonl entries
 * - /sudoku-fast-think command and sudoku_fast_think tool
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-fastthink-'))
process.env.SUDOKU_BOARD_STATE_DIR = tmpDir
process.env.SUDOKU_FAST_THINK = ''

const { stateIdOfState } = await import('../lib/vibe-ops.mjs')
const { classifyFastText, planFastTurn, findCurrentUserText, isInjectedUserText, FAST_AGENT } = await import('../lib/fast-think.mjs')

const stateDir = tmpDir
const refDir = path.join(stateDir, 'references')
fs.mkdirSync(refDir, { recursive: true })

function mkState({ puzzle = 'Tst', values = {}, candidates = {}, givens = {} } = {}) {
  const state = {
    schema: 'sudoku-board/snapshot@1', puzzle, stateId: '', tag: '', variant: 'classic',
    givens, values, candidates, fills: '', borders: [], frames: [], colors: {}, clues: null,
    title: puzzle + ' · 测试盘', subtitle: '', summary: '',
  }
  state.stateId = stateIdOfState(state)
  state.tag = '@' + puzzle + '#' + state.stateId
  return state
}

/** Fill every other cell with candidate [1] so autoCandidates 'missing' never injects 5s into technique fixtures. */
function fullCandidates(candidates, values = {}, fill = [1]) {
  const out = {}
  for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) {
    const cell = 'r' + r + 'c' + c
    if (values[cell] !== undefined) continue
    out[cell] = candidates[cell] ? candidates[cell].slice() : fill.slice()
  }
  return out
}

function writeLive(session, state) {
  const safe = String(session).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)
  fs.writeFileSync(path.join(stateDir, 'live-' + safe + '.json'), JSON.stringify({ sessionId: session, at: new Date().toISOString(), source: 'test', state }))
}

function writeRef(state, selection, session) {
  fs.writeFileSync(path.join(refDir, state.stateId + '.json'), JSON.stringify({ stateId: state.stateId, puzzle: state.puzzle, selection, sessionId: session, state, at: new Date().toISOString(), source: 'test' }))
}

function liveState(session) {
  const safe = String(session).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)
  return JSON.parse(fs.readFileSync(path.join(stateDir, 'live-' + safe + '.json'), 'utf8')).state
}

function readLog() {
  const file = path.join(stateDir, 'fast-think-log.jsonl')
  if (!fs.existsSync(file)) return []
  return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

// ---- fake Host ctx ---------------------------------------------------------
function makeHost() {
  const streams = []
  const tools = []
  const commands = []
  const disposers = []
  const ctx = {
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d); return d },
    webServer: { register() { return () => {} } },
    inject(_names, fn) {
      fn({
        effect(fn2) { const d = fn2(); if (typeof d === 'function') disposers.push(d); return d },
        systemPrompt: { section() { return () => {} }, prompt: { register() { return () => {} } } },
      })
    },
    tools: { register(def) { tools.push(def); return () => {} } },
    commands: { register(def) { commands.push(def); return () => {} } },
    on(event, fn) { if (event === 'llm/stream') streams.push(fn); return () => {} },
  }
  return { ctx, streams, tools, commands, dispose() { for (const d of disposers) try { d() } catch { /* ignore */ } } }
}

process.env.SUDOKU_BOARD_STATE_DIR = stateDir
const { apply, inject } = await import('../index.js')
assert.ok(Array.isArray(inject) && inject.includes('llm') && inject.includes('commands'), 'plugin injects llm + commands for the fast path')
const host = makeHost()
apply(host.ctx)
assert.equal(host.streams.length, 1, 'llm/stream listener registered')
assert.ok(host.tools.some((t) => t.name === 'sudoku_board'))
const fastTool = host.tools.find((t) => t.name === 'sudoku_fast_think')
assert.ok(fastTool, 'sudoku_fast_think tool registered')
assert.ok(host.commands.some((c) => c.name === 'sudoku-fast-think'), '/sudoku-fast-think command registered')

function messagesWith(text, extra = []) {
  return [
    { role: 'system', content: 'system' },
    { role: 'user', content: [{ type: 'text', text }] },
    ...extra,
  ]
}
function frozenOptions(sessionId, text, extra = []) {
  return Object.freeze({ sessionId, messages: messagesWith(text, extra), provider: 'test', model: 'test' })
}
async function runFast(sessionId, text, extra = []) {
  const options = frozenOptions(sessionId, text, extra)
  let nextCalled = false
  const next = () => (async function* modelFallback() {
    nextCalled = true
    yield { type: 'text-delta', index: 0, text: 'MODEL_FALLBACK' }
    yield { type: 'finish', reason: { kind: 'stop' } }
  })()
  const chunks = []
  for await (const chunk of host.streams[0](options, next)) chunks.push(chunk)
  const out = chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join('')
  return { out, chunks, nextCalled, options }
}

/* ------------------------------------------------------------ pure planner */

{
  // message extraction skips injected user-role notices, but only accepts a FRESH user turn
  const msgs = [
    { role: 'assistant', content: 'prior answer' },
    { role: 'user', content: [{ type: 'text', text: '> [r1c1,r1c2@Tst#abcd1234]\n三数对' }] },
    { role: 'user', content: [{ type: 'text', text: '<system-reminder>\nTime sampled while preparing turn 1' }] },
    { role: 'user', content: [{ type: 'text', text: '<system-reminder>\nThe available skill catalog changed. ...' }] },
  ]
  assert.equal(findCurrentUserText(msgs), '> [r1c1,r1c2@Tst#abcd1234]\n三数对', 'transparent same-turn notices are skipped')
  // Terminal injected notices: the request is triggered by them, not by the earlier user text (must not re-run a fast turn).
  for (const notice of [
    'background job bash-x finished [status: completed]',
    'Background subagent dev-docs finished and will do no further work unless you send it more.',
    'Agent product-analyst sent a message: hi',
    'This is an automatically generated checkpoint condensing an earlier span',
  ]) {
    assert.equal(isInjectedUserText(notice), true, 'injected: ' + notice.slice(0, 24))
    assert.equal(findCurrentUserText([
      { role: 'user', content: [{ type: 'text', text: '清理失效候选数' }] },
      { role: 'user', content: [{ type: 'text', text: notice }] },
    ]), '', 'terminal notice must not fall through to the earlier user text: ' + notice.slice(0, 24))
  }
  assert.equal(isInjectedUserText('<system-reminder>\nx'), true)
  assert.equal(isInjectedUserText('三数对'), false)
  assert.equal(findCurrentUserText([{ role: 'user', content: '  ' }]), '')
  // Tool continuation: tool result / assistant tool call after the user text → not a fresh turn.
  assert.equal(findCurrentUserText([
    { role: 'user', content: [{ type: 'text', text: '清理失效候选数' }] },
    { role: 'assistant', content: [{ type: 'tool-call', toolName: 'sudoku_board', input: {} }] },
    { role: 'tool', content: [{ type: 'tool-result', text: '{}' }] },
  ]), '', 'tool continuation must not re-use the earlier user text')
  assert.equal(findCurrentUserText([
    { role: 'user', content: [{ type: 'text', text: '清理失效候选数' }] },
    { role: 'assistant', content: [{ type: 'text', text: 'working...' }] },
  ]), '', 'assistant message after user text is not a fresh turn')
  assert.equal(findCurrentUserText([
    { role: 'user', content: [{ type: 'text', text: '清理失效候选数' }] },
    { role: 'user', content: [{ type: 'tool-result', text: '{}' }] },
  ]), '', 'structured tool-result user content is not a plain fresh user text')
}

{
  const c = (text) => classifyFastText(text)
  assert.deepEqual(c('清理失效候选数'), { kind: 'clean-candidates', rule: 'clean-candidates', quote: null, rest: '清理失效候选数' })
  assert.equal(c('清掉冲突候选').kind, 'clean-candidates')
  assert.equal(c('帮我把失效候选清理一下').kind, 'clean-candidates')
  assert.equal(c('全标候选').kind, 'auto-candidates')
  assert.equal(c('全标候选').mode, 'fill')
  assert.equal(c('重新标候选').mode, 'replace')
  assert.equal(c('填 r5c8=9').kind, 'fill')
  assert.deepEqual(c('填 r5c8=9').fills, [{ cell: 'r5c8', digit: 9 }])
  assert.deepEqual(c('r5c8=9, r4c8=1').fills, [{ cell: 'r5c8', digit: 9 }, { cell: 'r4c8', digit: 1 }])
  assert.deepEqual(c('把 r5c8 填成 9').fills, [{ cell: 'r5c8', digit: 9 }])
  assert.deepEqual(c('删除所选候选 8、9').digits, [8, 9])
  assert.deepEqual(c('把所选格的候选 8 删掉').digits, [8])
  assert.equal(c('撤销').kind, 'undo')
  assert.equal(c('回到上一步').kind, 'undo')
  assert.equal(c('下一步').kind, 'next-step')
  assert.equal(c('提示').kind, 'next-step')
  assert.equal(c('检查').kind, 'check')
  // quote-prefixed commands are classified after stripping the quote
  const q = c('> [r4c8,r5c8@Tst#abcd1234]\n删除所选候选 8')
  assert.equal(q.kind, 'remove-candidates')
  assert.deepEqual(q.digits, [8])
  assert.deepEqual(q.quote.cells, ['r4c8', 'r5c5'].slice(0, 1).concat(['r5c8']))
  // technique names need a quote + short non-question rest
  const t = c('> [r4c8,r5c8,r6c8@Tst#abcd1234]\n三数对')
  assert.equal(t.kind, 'technique')
  assert.deepEqual(t.names.map((n) => n.id), ['naked-triple'])
  assert.equal(c('三数对'), null, 'no quote → main model')
  assert.equal(c('> [r4c8,r5c8,r6c8@Tst#abcd1234]\n为什么三数对成立？'), null, 'question → main model')
  assert.equal(c('> [r4c8,r5c8,r6c8@Tst#abcd1234]\n讲一下三数对'), null, 'explain request → main model')
  assert.equal(c('回到之前没错误的盘面'), null, 'backtrack is not a fast command')
  assert.equal(c('随便说点什么'), null)
}

{
  // planner fallbacks without state/reference
  const p = planFastTurn({ text: '三数对', state: null })
  assert.equal(p.fallback, true)
  assert.equal(p.why, 'not-fast')
  const msgs = [{ role: 'user', content: [{ type: 'text', text: '> [r1c1,r1c2@Tst#abcd1234]\n三数对' }] }]
  assert.equal(findCurrentUserText(msgs), '> [r1c1,r1c2@Tst#abcd1234]\n三数对')
}

/* --------------------------------------------------------- host integration */

// 1) clean-candidates: live stale state → local clean + new card + fast log
{
  const stale = mkState({
    values: { r1c1: 1, r5c4: 8 },
    candidates: { r5c5: [8, 9], r2c2: [1, 2], r3c3: [3, 4, 5], r1c2: [2, 3] },
  })
  writeLive('s-clean', stale)
  const r = await runFast('s-clean', '清理失效候选数')
  assert.equal(r.nextCalled, false, 'clean is answered locally (no model call)')
  assert.ok(r.out.includes('已清理 2 个失效候选'), 'reply lists removed stale candidates: ' + r.out.slice(0, 160))
  assert.ok(r.out.includes('r5c5:8') && r.out.includes('r2c2:1'), 'removed stale r5c5:8 + r2c2:1')
  assert.ok(r.out.includes('（快思考·清理失效候选）'))
  assert.ok(r.out.includes('```sudoku-board\n'), 'reply includes a new card fence')
  const after = liveState('s-clean')
  assert.notEqual(after.stateId, stale.stateId)
  assert.ok(!(after.candidates.r5c5 || []).includes(8), 'stale 8 removed from live state')
  assert.ok(!(after.candidates.r2c2 || []).includes(1), 'stale 1 removed from live state')
  const entry = readLog().filter((e) => e.sessionId === 's-clean').pop()
  assert.equal(entry.mode, 'fast')
  assert.equal(entry.kind, 'clean-candidates')
  assert.equal(entry.stateIdBefore, stale.stateId)
  assert.equal(entry.stateIdAfter, after.stateId)
  assert.equal(entry.agent, FAST_AGENT)
  // second clean: no stale candidates → no-op text, no card
  const r2 = await runFast('s-clean', '清理失效候选数')
  assert.equal(r2.nextCalled, false)
  assert.ok(r2.out.includes('没有失效候选，盘面不变'), 'no-op clean reply: ' + r2.out.slice(0, 100))
  assert.ok(!r2.out.includes('```sudoku-board'))
  // same-turn runtime/time context after the real user text is skipped
  const r3 = await runFast('s-clean', '清理失效候选数', [
    { role: 'user', content: [{ type: 'text', text: '<system-reminder>\nTime sampled while preparing turn 1' }] },
  ])
  assert.equal(r3.nextCalled, false)
  assert.ok(r3.out.includes('没有失效候选'))
  // A terminal notice (background job / subagent / agent message / checkpoint) after an earlier fast command
  // is a NEW request triggered by the notice: it must go to the model and must NOT re-run the old command.
  const logBefore = readLog().length
  const stateBefore = liveState('s-clean').stateId
  const reTrigger = await runFast('s-clean', '清理失效候选数', [
    { role: 'user', content: [{ type: 'text', text: 'Background subagent dev-docs finished and will do no further work unless you send it more.' }] },
  ])
  assert.equal(reTrigger.nextCalled, true, 'terminal notice request goes to the model, not the fast path')
  assert.equal(reTrigger.out, 'MODEL_FALLBACK')
  assert.equal(readLog().length, logBefore, 'no fast/fallback entry for the old user text')
  assert.equal(liveState('s-clean').stateId, stateBefore, 'old fast command is not re-applied')
  // Same for a plain background-job notice and a checkpoint.
  for (const notice of [
    'background job bash-x finished [status: completed]',
    'This is an automatically generated checkpoint condensing an earlier span',
  ]) {
    const rr = await runFast('s-clean', '清理失效候选数', [{ role: 'user', content: [{ type: 'text', text: notice }] }])
    assert.equal(rr.nextCalled, true, 'terminal notice falls back: ' + notice.slice(0, 24))
    assert.equal(liveState('s-clean').stateId, stateBefore)
  }
}

// 2) technique active: quote + 摩天楼 → local verify + apply + card; no model call
{
  const sky = mkState({ candidates: fullCandidates({ r8c3: [5], r8c7: [5], r2c3: [5], r3c7: [5], r2c9: [5], r3c2: [5] }) })
  writeRef(sky, ['r8c3', 'r8c7', 'r2c3', 'r3c7'], 's-tech')
  const text = '> [r8c3,r8c7,r2c3,r3c7@Tst#' + sky.stateId + ']\n使用摩天楼结构排除'
  const r = await runFast('s-tech', text)
  assert.equal(r.nextCalled, false, 'matched technique is handled locally')
  assert.ok(r.out.includes('摩天楼结构'), 'explanation mentions skyscraper')
  assert.ok(r.out.includes('r2c9:5') && r.out.includes('r3c2:5'), 'explanation lists eliminations')
  assert.ok(r.out.includes('（快思考·摩天楼结构）'), 'source line labels the matched user term')
  assert.ok(r.out.includes('```sudoku-board\n'), 'new card fence appended')
  // verify persisted state via the newest reference for this session
  const refs = fs.readdirSync(refDir).map((n) => JSON.parse(fs.readFileSync(path.join(refDir, n), 'utf8'))).filter((x) => x.sessionId === 's-tech')
  const applied = refs.find((x) => x.stateId !== sky.stateId)
  assert.ok(applied, 'apply persisted a new reference state')
  const cs = applied.state.candidates
  assert.ok(cs.r2c9 === undefined || !cs.r2c9.includes(5), 'r2c9:5 removed from persisted state')
  assert.ok(cs.r3c2 === undefined || !cs.r3c2.includes(5), 'r3c2:5 removed from persisted state')
  assert.ok((cs.r8c3 || []).includes(5), 'pattern candidate r8c3:5 preserved')
  const entry = readLog().filter((e) => e.sessionId === 's-tech').pop()
  assert.equal(entry.mode, 'fast')
  assert.equal(entry.stateIdBefore, sky.stateId)
  assert.equal(entry.stateIdAfter, applied.stateId)
  assert.equal(entry.rule, 'technique:skyscraper')
}

// 2b) tag-with-cells + snapshot-only (no reference file): new 记录/分析/提示 protocol
{
  const tagState = mkState({ values: { r9c9: 9 }, candidates: fullCandidates({ r8c3: [5], r8c7: [5], r2c3: [5], r3c7: [5], r2c9: [5], r3c2: [5] }, { r9c9: 9 }, [9]) })
  fs.mkdirSync(path.join(stateDir, 'snapshots'), { recursive: true })
  fs.writeFileSync(path.join(stateDir, 'snapshots', tagState.stateId + '.json'), JSON.stringify(Object.assign({}, tagState, {
    purpose: 'analyze', purposes: ['analyze'], ref: '@Tst#' + tagState.stateId + ':analyze', selection: ['r8c3', 'r8c7', 'r2c3', 'r3c7'],
    candColors: { r1c1: { '9': 'green' } }, // current key snapshot annotations
    receivedAt: new Date().toISOString(),
  })))
  // A stale same-stateId selection reference (older annotations + old selection): the tag path
  // must use the key snapshot for the board and the tag cells for the selection.
  fs.writeFileSync(path.join(refDir, tagState.stateId + '.json'), JSON.stringify({
    stateId: tagState.stateId, puzzle: 'Tst', selection: ['r1c1'], sessionId: 's-tag',
    state: Object.assign({}, tagState, { candColors: { r1c1: { '9': 'red' } } }), at: new Date(Date.now() - 60000).toISOString(), source: 'test',
  }))
  writeLive('s-tag', tagState) // session already has sudoku state (card live sync) → fast path enabled
  const text = '@Tst#' + tagState.stateId + ':analyze[r8c3,r8c7,r2c3,r3c7]\n使用摩天楼结构排除'
  const r = await runFast('s-tag', text)
  assert.equal(r.nextCalled, false, 'tag-with-cells + technique is handled locally from the snapshot (no reference)')
  assert.ok(r.out.includes('摩天楼结构') && r.out.includes('r2c9:5') && r.out.includes('r3c2:5'), 'tag path matches the skyscraper from snapshots/<stateId>.json')
  assert.ok(r.out.includes('```sudoku-board\n'), 'tag path appends the new card fence')
  const refs = fs.readdirSync(refDir).map((n) => JSON.parse(fs.readFileSync(path.join(refDir, n), 'utf8'))).filter((x) => x.sessionId === 's-tag')
  const applied = refs.find((x) => x.stateId !== tagState.stateId)
  assert.ok(applied, 'tag path persisted the applied state reference')
  assert.deepEqual(applied.selection, ['r2c3', 'r3c7', 'r8c3', 'r8c7'], 'applied reference carries the cells from the tag (canonical order)')
  assert.deepEqual(applied.state.candColors, { r1c1: { '9': 'green' } }, 'tag path took the board/annotations from the key snapshot (green), not the stale same-stateId reference (red)')
  const entry = readLog().filter((e) => e.sessionId === 's-tag').pop()
  assert.equal(entry.mode, 'fast')
  assert.equal(entry.rule, 'technique:skyscraper')
  assert.equal(entry.stateIdBefore, tagState.stateId)
}

// 3) inert technique: closed naked triple → matched + inert, text only, no apply, no card
{
  const inert = mkState({ candidates: fullCandidates({ r4c8: [1, 8, 9], r5c8: [8, 9], r6c8: [1, 8] }, {}, [2]) })
  writeRef(inert, ['r4c8', 'r5c8', 'r6c8'], 's-inert')
  const text = '> [r4c8,r5c8,r6c8@Tst#' + inert.stateId + ']\n三数对'
  const r = await runFast('s-inert', text)
  assert.equal(r.nextCalled, false, 'inert matched technique is answered locally')
  assert.ok(r.out.includes('无需排除') || r.out.includes('无可排除项'), 'reply says it holds but is closed: ' + r.out.slice(0, 180))
  assert.ok(!r.out.includes('```sudoku-board'), 'inert pattern never emits a card')
  assert.ok(r.out.includes('（快思考·三数对）'))
  const inertRefs = fs.readdirSync(refDir).map((n) => JSON.parse(fs.readFileSync(path.join(refDir, n), 'utf8'))).filter((x) => x.sessionId === 's-inert')
  assert.equal(inertRefs.length, 1, 'inert pattern persists no new reference state')
  assert.equal(inertRefs[0].stateId, inert.stateId, 'inert pattern does not touch the state')
  assert.equal(fs.existsSync(path.join(stateDir, 'live-s-inert.json')), false, 'inert pattern writes no live card state')
  const entry = readLog().filter((e) => e.sessionId === 's-inert').pop()
  assert.equal(entry.mode, 'fast')
  assert.equal(entry.inert, true)
  assert.equal(entry.card, false)
  assert.equal(entry.stateIdAfter, null)
}

// 4) fallbacks: unsupported technique, unmatched technique, question, missing reference
{
  const sky = mkState({ candidates: fullCandidates({ r8c3: [5], r8c7: [5], r2c3: [5], r3c7: [5], r2c9: [5], r3c2: [5] }) })
  writeRef(sky, ['r8c3', 'r8c7', 'r2c3', 'r3c7'], 's-fb')
  const q = '> [r8c3,r8c7,r2c3,r3c7@Tst#' + sky.stateId + ']\n'
  // unsupported catalog-only technique → next()
  let r = await runFast('s-fb', q + '空矩形')
  assert.equal(r.nextCalled, true, 'unsupported technique falls back to the model')
  assert.equal(r.out, 'MODEL_FALLBACK')
  let entry = readLog().filter((e) => e.sessionId === 's-fb').pop()
  assert.equal(entry.mode, 'fallback')
  assert.equal(entry.why, 'unsupported-technique')
  // named technique that does not hold → next()
  r = await runFast('s-fb', q + '三剑鱼')
  assert.equal(r.nextCalled, true, 'unmatched technique falls back to the model')
  entry = readLog().filter((e) => e.sessionId === 's-fb').pop()
  assert.equal(entry.mode, 'fallback')
  assert.ok(['selection-mismatch', 'technique-not-matched'].includes(entry.why), 'unmatched on selected cells → fallback, got ' + entry.why)
  // question with a quote + technique name → next(), no fallback log entry
  const before = readLog().length
  r = await runFast('s-fb', q + '为什么三数对不成立？')
  assert.equal(r.nextCalled, true, 'questions fall back to the model')
  assert.equal(readLog().length, before, 'non-candidates are not logged as fallback')
  // missing reference → next()
  r = await runFast('s-fb', '> [r1c1,r1c2@Tst#deadbeef]\n三数对')
  assert.equal(r.nextCalled, true)
  entry = readLog().filter((e) => e.sessionId === 's-fb').pop()
  assert.equal(entry.why, 'reference-missing')
}

// 5) remove-candidates (quote required) + write-command local error (no fallback)
{
  const base = mkState({ candidates: { r4c8: [1, 8, 9], r5c8: [8, 9], r6c8: [1, 8] } })
  writeRef(base, ['r4c8', 'r5c8', 'r6c8'], 's-rm')
  const r = await runFast('s-rm', '> [r4c8,r5c8,r6c8@Tst#' + base.stateId + ']\n删除所选候选 8')
  assert.equal(r.nextCalled, false)
  assert.ok(r.out.includes('已从所选格删除候选 8'), r.out.slice(0, 120))
  assert.ok(r.out.includes('```sudoku-board\n'))
  const refs = fs.readdirSync(refDir).map((n) => JSON.parse(fs.readFileSync(path.join(refDir, n), 'utf8'))).filter((x) => x.sessionId === 's-rm')
  const applied = refs.find((x) => x.stateId !== base.stateId)
  assert.ok(applied, 'remove persisted new state')
  assert.ok(!(applied.state.candidates.r4c8 || []).includes(8))
  assert.ok((applied.state.candidates.r4c8 || []).includes(1) && (applied.state.candidates.r4c8 || []).includes(9))
  assert.ok((applied.state.candidates.r5c8 || []).includes(9))
  assert.ok((applied.state.candidates.r6c8 || []).includes(1))
  // remove without quote → fallback (needs selection)
  let fb = await runFast('s-rm', '删除所选候选 8')
  assert.equal(fb.nextCalled, true, 'remove without a selection quote falls back')
  // no-op remove: selection simply has none of the requested candidates → local no-op text, no card, no model
  const noopState = mkState({ candidates: { r4c8: [1, 2], r5c8: [3, 4] } })
  writeRef(noopState, ['r4c8', 'r5c8'], 's-noop')
  const noopRm = await runFast('s-noop', '> [r4c8,r5c8@Tst#' + noopState.stateId + ']\n删除所选候选 9')
  assert.equal(noopRm.nextCalled, false)
  assert.ok(noopRm.out.includes('所选格没有这些候选，盘面不变'), noopRm.out.slice(0, 120))
  assert.ok(noopRm.out.includes('（快思考·删除所选候选）'))
  assert.ok(!noopRm.out.includes('```sudoku-board\n'), 'no-op remove emits no card')
  const noopEntry = readLog().filter((e) => e.sessionId === 's-noop').pop()
  assert.equal(noopEntry.mode, 'fast', 'no-op success is a fast hit in the log')
  assert.equal(noopEntry.noop, true, 'no-op flag recorded for metrics')
  assert.equal(noopEntry.card, false)
  // no-op fill: cell already holds the digit → local no-op text, no card, no model
  const sameState = mkState({ values: { r5c8: 9 }, candidates: { r4c8: [1, 8], r6c8: [1, 8] } })
  writeLive('s-noop2', sameState)
  const noopFill = await runFast('s-noop2', '填 r5c8=9')
  assert.equal(noopFill.nextCalled, false)
  assert.ok(noopFill.out.includes('填入后盘面没有变化'), noopFill.out.slice(0, 120))
  assert.ok(!noopFill.out.includes('```sudoku-board\n'))
  assert.equal(liveState('s-noop2').stateId, sameState.stateId)
  // successful command with pre-existing stale candidates → warning note passed through, card still returned
  const warnState = mkState({ values: { r1c1: 5 }, candidates: { r2c2: [5, 6], r5c8: [8, 9], r4c8: [1, 8] } })
  writeLive('s-warn', warnState)
  const warnFill = await runFast('s-warn', '填 r5c8=9')
  assert.equal(warnFill.nextCalled, false)
  assert.ok(warnFill.out.includes('已填 r5c8=9'))
  assert.ok(warnFill.out.includes('提示：') && warnFill.out.includes('失效候选'), 'pre-existing stale warning is surfaced: ' + warnFill.out.slice(0, 260))
  assert.ok(warnFill.out.includes('```sudoku-board\n'))
  // invalid fill on a given → local error, NOT a model fallback
  const given = mkState({ values: { r1c1: 5 }, givens: { r1c1: 5 } })
  writeLive('s-err', given)
  const e = await runFast('s-err', '填 r1c1=6')
  assert.equal(e.nextCalled, false, 'write-command validation failure is explained locally')
  assert.ok(e.out.includes('未执行'), 'local error reply: ' + e.out.slice(0, 160))
  assert.ok(!e.out.includes('```sudoku-board\n'), 'failed write emits no card')
  const entry = readLog().filter((x) => x.sessionId === 's-err').pop()
  assert.equal(entry.mode, 'error')
}

// 6) fill + undo: fill creates a card; 撤销 restores the previous live state; manual edits disable auto-undo
{
  const base = mkState({ candidates: { r5c8: [8, 9], r4c8: [1, 8, 9], r6c8: [1, 8] } })
  writeLive('s-undo', base)
  const fill = await runFast('s-undo', '填 r5c8=9')
  assert.equal(fill.nextCalled, false)
  assert.ok(fill.out.includes('已填 r5c8=9'), fill.out.slice(0, 120))
  assert.ok(fill.out.includes('```sudoku-board\n'))
  const afterFill = liveState('s-undo')
  assert.notEqual(afterFill.stateId, base.stateId)
  assert.equal(afterFill.values.r5c8, 9)
  assert.ok(!(afterFill.candidates.r4c8 || []).includes(9), 'fill auto-cleaned 9 from row/box/col peers')
  const undo = await runFast('s-undo', '撤销')
  assert.equal(undo.nextCalled, false)
  assert.ok(undo.out.includes('已撤销'), undo.out.slice(0, 120))
  assert.ok(undo.out.includes('```sudoku-board\n'))
  assert.equal(liveState('s-undo').stateId, base.stateId, 'undo restored the pre-fill state')
  // second undo: nothing safe to undo → local explanation, no model call, no card
  const undo2 = await runFast('s-undo', '撤销')
  assert.equal(undo2.nextCalled, false)
  assert.ok(undo2.out.includes('暂时无法自动撤销'), undo2.out.slice(0, 140))
  assert.ok(!undo2.out.includes('```sudoku-board\n'))
  // manual edit after a fast apply → 撤销 refuses to silently discard it
  const manual = mkState({ values: { r5c8: 9, r4c8: 1 }, candidates: { r6c8: [1, 8] } })
  writeLive('s-undo', manual)
  const undo3 = await runFast('s-undo', '撤销')
  assert.equal(undo3.nextCalled, false, 'ambiguous undo is explained locally, not sent to the model')
  assert.ok(undo3.out.includes('暂时无法自动撤销'), undo3.out.slice(0, 140))
  assert.ok(!undo3.out.includes('```sudoku-board\n'), 'ambiguous undo emits no card')
  assert.equal(liveState('s-undo').stateId, manual.stateId, 'manual edits are preserved')
}

// 7) auto-candidates (全标候选 / 重标候选)
{
  const base = mkState({ values: { r1c1: 5 }, candidates: { r2c2: [5, 8, 9], r1c2: [3, 4] } })
  writeLive('s-auto', base)
  const r = await runFast('s-auto', '全标候选')
  assert.equal(r.nextCalled, false)
  assert.ok(r.out.includes('已补全候选'), r.out.slice(0, 100))
  assert.ok(r.out.includes('```sudoku-board\n'))
  const after = liveState('s-auto')
  assert.ok(!(after.candidates.r2c2 || []).includes(5), 'stale 5 removed by clean step')
  assert.ok((after.candidates.r2c2 || []).includes(8) && (after.candidates.r2c2 || []).includes(9), 'legal 8/9 kept')
  assert.ok(Object.keys(after.candidates).length > 20, 'empty cells got legal candidates filled')
  assert.ok(after.candidates.r1c2 && after.candidates.r1c2.includes(4), 'existing legal candidates preserved')
  // 重标候选 on an already-canonical board is a local no-op (no card)
  const repNoop = await runFast('s-auto', '重新标候选')
  assert.equal(repNoop.nextCalled, false)
  assert.ok(repNoop.out.includes('候选已经是合法状态，盘面不变'), repNoop.out.slice(0, 100))
  assert.ok(!repNoop.out.includes('```sudoku-board\n'))
  // replace mode on a sparse/stale board rewrites every empty cell's candidates locally
  const sparse = mkState({ values: { r1c1: 5 }, candidates: { r2c2: [8, 9], r1c2: [3, 4] } })
  writeLive('s-auto2', sparse)
  const rep = await runFast('s-auto2', '重新标候选')
  assert.equal(rep.nextCalled, false)
  assert.ok(rep.out.includes('已重新标注候选'), rep.out.slice(0, 100))
  assert.ok(rep.out.includes('```sudoku-board\n'))
  const afterRep = liveState('s-auto2')
  assert.ok(afterRep.candidates.r2c2.includes(8) && afterRep.candidates.r2c2.includes(1) && afterRep.candidates.r2c2.includes(9), 'replace refills legal candidates on r2c2')
  assert.ok(!afterRep.candidates.r2c2.includes(5), 'replace drops the stale 5 at r2c2')
  assert.ok(afterRep.candidates.r1c2.includes(6), 'replace adds missing legal candidates to r1c2')
  assert.ok(Object.keys(afterRep.candidates).length > 60, 'replace fills candidates for empty cells')
}

// 8) next-step (one strict single, no fill) and check
{
  // col 1 filled 1..8 → r9c1 is the last digit 9; empty cells auto-fill legally
  const values = {}
  for (let r = 1; r <= 8; r += 1) values['r' + r + 'c1'] = r
  const base = mkState({ values })
  writeLive('s-next', base)
  const r = await runFast('s-next', '下一步')
  assert.equal(r.nextCalled, false, 'a simple single is answered locally as a hint')
  assert.ok(r.out.includes('下一步提示') && r.out.includes('r9c1') && r.out.includes('9'), 'one-step hint names r9c1=9: ' + r.out.slice(0, 200))
  assert.ok(r.out.includes('（快思考·下一步）'))
  assert.ok(!r.out.includes('```sudoku-board\n'), 'hint does not modify the board')
  assert.equal(liveState('s-next').stateId, base.stateId, 'hint is read-only')
  // no simple single → fallback to the model
  const deep = mkState({ candidates: { r1c1: [1, 2], r1c2: [1, 2], r2c1: [1, 2], r2c2: [1, 2] } })
  writeLive('s-next2', deep)
  const fb = await runFast('s-next2', '下一步')
  assert.equal(fb.nextCalled, true, 'no single → next-step falls back to the model')
  assert.equal(readLog().filter((e) => e.sessionId === 's-next2').pop().why, 'no-simple-step')

  const checkState = mkState({ values: { r1c1: 1 }, candidates: { r2c2: [2, 3] } })
  writeLive('s-check', checkState)
  const c = await runFast('s-check', '检查')
  assert.equal(c.nextCalled, false)
  assert.ok(c.out.includes('盘面检查通过'), c.out.slice(0, 140))
  assert.ok(c.out.includes('（快思考·检查）'))
  assert.ok(!c.out.includes('```sudoku-board\n'))
  // stale state → check reports issues locally (no model call, no card)
  const bad = mkState({ values: { r1c1: 1 }, candidates: { r1c2: [1, 2] } })
  writeLive('s-check2', bad)
  const c2 = await runFast('s-check2', '检查')
  assert.equal(c2.nextCalled, false)
  assert.ok(c2.out.includes('盘面检查发现') && c2.out.includes('失效候选'), c2.out.slice(0, 200))
  assert.ok(!c2.out.includes('```sudoku-board\n'))
}

// 8a) base correctness:
//  - a newer reference of the same session must NOT override this session's live board for no-quote commands
//  - explicit-on session without its own board → no-state fallback (never writes another session's live card)
//  - technique apply failure → fallback (no write, no card)
//  - pattern only elsewhere → selection-mismatch fallback
{
  const liveA = mkState({ values: { r1c1: 1 }, candidates: { r1c2: [1, 2], r3c3: [3, 4] } })
  writeLive('s-race', liveA)
  // Newer reference for the same session with a completely different board; at is newer than live.
  const refB = mkState({ values: { r9c9: 9 }, candidates: fullCandidates({ r9c8: [9, 8] }) })
  fs.writeFileSync(path.join(refDir, refB.stateId + '.json'), JSON.stringify({ stateId: refB.stateId, puzzle: refB.puzzle, selection: [], sessionId: 's-race', state: refB, at: new Date(Date.now() + 60000).toISOString(), source: 'test' }))
  const r = await runFast('s-race', '清理失效候选数')
  assert.equal(r.nextCalled, false, 'clean uses the live board, not the newer reference')
  assert.ok(r.out.includes('已清理 1 个失效候选'), r.out.slice(0, 140))
  const after = liveState('s-race')
  assert.equal(after.values.r1c1, 1, 'live board values preserved')
  assert.equal(after.values.r9c9, undefined, 'newer reference board was not used as base')
  assert.ok(after.candidates.r1c2 && after.candidates.r1c2.includes(2) && !after.candidates.r1c2.includes(1), 'stale 1 cleaned from live r1c2')
  assert.ok(after.candidates.r3c3.includes(3) && after.candidates.r3c3.includes(4), 'unrelated live candidates preserved')
  // explicit on for a session with no board of its own: no cross-session write, fallback to model
  const globalBefore = fs.existsSync(path.join(stateDir, 'live.json')) ? fs.readFileSync(path.join(stateDir, 'live.json'), 'utf8') : ''
  const cmd = host.commands.find((c) => c.name === 'sudoku-fast-think')
  assert.equal(cmd.handler({ agent: { session: { id: 's-nostate' } }, rawInput: 'on' }).kind, 'success')
  const ns = await runFast('s-nostate', '清理失效候选数')
  assert.equal(ns.nextCalled, true, 'no-state session falls back instead of touching another board')
  assert.equal(readLog().filter((e) => e.sessionId === 's-nostate').pop().why, 'no-state')
  assert.equal(fs.existsSync(path.join(stateDir, 'live-s-nostate.json')), false)
  const globalAfter = fs.existsSync(path.join(stateDir, 'live.json')) ? fs.readFileSync(path.join(stateDir, 'live.json'), 'utf8') : ''
  assert.equal(globalAfter, globalBefore, 'another session/global live state untouched')
  // technique apply failure (stale naked single creates a duplicate) → fallback, no write
  const bad = mkState({ values: { r1c1: 5 }, candidates: fullCandidates({ r1c2: [5] }, { r1c1: 5 }, [9]) })
  writeRef(bad, ['r1c2'], 's-applyfail')
  const af = await runFast('s-applyfail', '> [r1c2@Tst#' + bad.stateId + ']\n唯一余数')
  assert.equal(af.nextCalled, true, 'failed technique apply falls back to the model')
  assert.equal(readLog().filter((e) => e.sessionId === 's-applyfail').pop().why, 'apply-failed')
  assert.equal(fs.existsSync(path.join(stateDir, 'live-s-applyfail.json')), false, 'failed technique apply writes nothing')
  const refsAf = fs.readdirSync(refDir).map((n) => JSON.parse(fs.readFileSync(path.join(refDir, n), 'utf8'))).filter((x) => x.sessionId === 's-applyfail')
  assert.equal(refsAf.length, 1, 'no new reference persisted on failed apply')
  // swordfish exists only on rows 1–3/cols 1–3, selected cell is elsewhere → selection-mismatch fallback
  const fish5 = {}
  for (const cell of ['r1c1', 'r1c2', 'r1c3', 'r2c1', 'r2c2', 'r2c3', 'r3c1', 'r3c2', 'r3c3']) fish5[cell] = [5]
  fish5.r9c9 = [8]
  const fish = mkState({ candidates: fullCandidates(fish5, {}, [9]) })
  writeRef(fish, ['r9c9'], 's-mismatch')
  const mm = await runFast('s-mismatch', '> [r9c9@Tst#' + fish.stateId + ']\n三剑鱼')
  assert.equal(mm.nextCalled, true, 'pattern elsewhere than the selected cells falls back')
  assert.equal(readLog().filter((e) => e.sessionId === 's-mismatch').pop().why, 'selection-mismatch')
}

// 8b) mixed names: matched technique applies locally + unmatched named technique is reported (partial hit)
{
  const mixed = mkState({ candidates: fullCandidates({ r1c1: [2, 3], r1c2: [2, 4], r1c3: [3, 4], r1c4: [2, 3, 4, 5] }) })
  writeRef(mixed, ['r1c1', 'r1c2', 'r1c3'], 's-mixed')
  const r = await runFast('s-mixed', '> [r1c1,r1c2,r1c3@Tst#' + mixed.stateId + ']\n使用三剑鱼、组成了三数对（排除其它格子候选数）')
  assert.equal(r.nextCalled, false, 'matched naked triple is applied locally even though the other named technique does not hold')
  assert.ok(r.out.includes('未命中：三剑鱼'), 'unmatched named technique is reported: ' + r.out.slice(0, 260))
  assert.ok(r.out.includes('r1c4:2') && r.out.includes('r1c4:3') && r.out.includes('r1c4:4'), 'naked triple eliminations from r1c4 are in the explanation')
  assert.ok(r.out.includes('```sudoku-board\n'))
  const refs = fs.readdirSync(refDir).map((n) => JSON.parse(fs.readFileSync(path.join(refDir, n), 'utf8'))).filter((x) => x.sessionId === 's-mixed')
  const applied = refs.find((x) => x.stateId !== mixed.stateId)
  assert.ok(applied, 'partial hit persisted a new state')
  assert.deepEqual(applied.state.candidates.r1c4, [5], 'r1c4 keeps only 5 after removing 2/3/4')
}

// 8c) integration safety: forwarded tool continuation is not intercepted; aborted turn returns nothing
{
  const base = mkState({ values: { r1c1: 1 }, candidates: { r5c5: [8, 9] } })
  writeLive('s-cont', base)
  // Simulate a fallback turn where the model called a tool: the next request ends with a tool result.
  const continuation = Object.freeze({
    sessionId: 's-cont',
    messages: [
      { role: 'user', content: [{ type: 'text', text: '清理失效候选数' }] },
      { role: 'assistant', content: [{ type: 'tool-call', toolName: 'sudoku_board', input: {} }] },
      { role: 'tool', content: [{ type: 'tool-result', text: '{"ok":true}' }] },
    ],
  })
  let nextCalled = false
  const next = () => (async function* () { nextCalled = true; yield { type: 'text-delta', index: 0, text: 'MODEL_CONTINUATION' } })()
  const chunks = []
  for await (const c of host.streams[0](continuation, next)) chunks.push(c)
  assert.equal(nextCalled, true, 'tool continuation always goes to the model')
  assert.equal(chunks.filter((c) => c.type === 'text-delta').map((c) => c.text).join(''), 'MODEL_CONTINUATION')
  // Aborted turn: never fall back to the model and produce no reply.
  const aborted = Object.freeze({ sessionId: 's-cont', messages: messagesWith('清理失效候选数'), signal: { aborted: true } })
  nextCalled = false
  const abortChunks = []
  for await (const c of host.streams[0](aborted, next)) abortChunks.push(c)
  assert.equal(nextCalled, false, 'aborted turn does not call the model')
  assert.equal(abortChunks.length, 0, 'aborted turn emits no chunks')
}

// 9) session policy: auto-enable only for sessions with sudoku state; explicit on/off; subagent safety
{
  const base = mkState({ values: { r1c1: 1 }, candidates: { r5c5: [8, 9] }, })
  writeLive('s-auto-on', base)
  // a subagent-like session with no live/sidebar/reference files: even a quoted technique + reference id is not intercepted
  const sky = mkState({ candidates: fullCandidates({ r8c3: [5], r8c7: [5], r2c3: [5], r3c7: [5], r2c9: [5], r3c2: [5] }) })
  writeRef(sky, ['r8c3', 'r8c7', 'r2c3', 'r3c7'], 's-tech') // belongs to s-tech, not s-sub
  const subText = '> [r8c3,r8c7,r2c3,r3c7@Tst#' + sky.stateId + ']\n摩天楼'
  const sub = await runFast('s-sub', subText)
  assert.equal(sub.nextCalled, true, 'subagent session without sudoku state is never auto-enabled')
  assert.equal(readLog().filter((e) => e.sessionId === 's-sub').length, 0)
  // explicit on for a fresh session enables the fast path; explicit off disables an auto-enabled session
  const cmd = host.commands.find((c) => c.name === 'sudoku-fast-think')
  const inv = (sid, rawInput) => ({ agent: { session: { id: sid } }, rawInput })
  assert.equal(cmd.handler(inv('s-fresh', 'status')).kind, 'success')
  assert.ok(cmd.handler(inv('s-fresh', 'status')).text.includes('已关闭'))
  assert.equal(cmd.handler(inv('s-fresh', 'on')).kind, 'success')
  writeLive('s-fresh', base)
  // clean (base has no stale candidates → no-op) should now be handled locally
  const fresh = await runFast('s-fresh', '清理失效候选数')
  assert.equal(fresh.nextCalled, false, 'explicit on enables a session without prior sudoku state')
  assert.ok(fresh.out.includes('没有失效候选'))
  assert.equal(cmd.handler(inv('s-auto-on', 'off')).kind, 'success')
  const off = await runFast('s-auto-on', '清理失效候选数')
  assert.equal(off.nextCalled, true, 'explicit off disables the auto-enabled session')
  assert.equal(cmd.handler(inv('s-auto-on', 'on')).kind, 'success')
  const on = await runFast('s-auto-on', '清理失效候选数')
  assert.equal(on.nextCalled, false, 'explicit on re-enables')
  // non-agent-loop requests / non-frozen options / auxiliary purposes are never intercepted
  let nextCalled = false
  const next = () => (async function* () { nextCalled = true; yield { type: 'text-delta', index: 0, text: 'MODEL' } })()
  for await (const _ of host.streams[0]({ purpose: 'session-title', sessionId: 's-auto-on', messages: messagesWith('清理失效候选数') }, next)) { /* drain */ }
  assert.equal(nextCalled, true, 'purpose != undefined is not intercepted')
  nextCalled = false
  const unfrozen = { sessionId: 's-auto-on', messages: messagesWith('清理失效候选数') }
  for await (const _ of host.streams[0](unfrozen, next)) { /* drain */ }
  assert.equal(nextCalled, true, 'non-frozen options are not intercepted')
  nextCalled = false
  const nonLoop = Object.freeze({ sessionId: 's-auto-on', purpose: 'aux', messages: messagesWith('清理失效候选数') })
  for await (const _ of host.streams[0](nonLoop, next)) { /* drain */ }
  assert.equal(nextCalled, true, 'auxiliary purpose is not intercepted')
}

// 10) sudoku_fast_think tool: status / explain / log / enable / disable
{
  const base = mkState({ values: { r1c1: 1 }, candidates: { r3c4: [2, 3], r5c5: [8] } })
  writeLive('s-tool', base)
  const exec = (sid) => ({ agent: { session: { id: sid } } })
  let r = await fastTool.execute({ action: 'status' }, exec('s-tool'))
  assert.equal(r.ok, true)
  assert.equal(r.enabled, true)
  assert.equal(r.auto, true)
  assert.ok(r.logPath.endsWith('fast-think-log.jsonl'))
  r = await fastTool.execute({ action: 'explain', text: '清理失效候选数' }, exec('s-tool'))
  assert.equal(r.ok, true)
  assert.equal(r.candidate, true)
  assert.equal(r.kind, 'clean-candidates')
  assert.equal(r.plan.fallback, false)
  r = await fastTool.execute({ action: 'explain', text: '为什么这个候选失效？' }, exec('s-tool'))
  assert.equal(r.candidate, false)
  const sky = mkState({ candidates: fullCandidates({ r8c3: [5], r8c7: [5], r2c3: [5], r3c7: [5], r2c9: [5], r3c2: [5] }) })
  writeRef(sky, ['r8c3', 'r8c7', 'r2c3', 'r3c7'], 's-tool')
  r = await fastTool.execute({ action: 'explain', text: '> [r8c3,r8c7,r2c3,r3c7@Tst#' + sky.stateId + ']\n摩天楼' }, exec('s-tool'))
  assert.equal(r.candidate, true)
  assert.equal(r.kind, 'technique')
  assert.equal(r.plan.fallback, false)
  assert.equal(r.plan.opsCount, 1)
  r = await fastTool.execute({ action: 'explain', text: '> [r8c3,r8c7,r2c3,r3c7@Tst#' + sky.stateId + ']\n空矩形' }, exec('s-tool'))
  assert.equal(r.candidate, true)
  assert.equal(r.plan.fallback, true)
  assert.equal(r.plan.why, 'unsupported-technique')
  r = await fastTool.execute({ action: 'disable' }, exec('s-tool'))
  assert.equal(r.ok, true)
  assert.equal(r.enabled, false)
  let nextCalled = false
  const next = () => (async function* () { nextCalled = true; yield { type: 'text-delta', index: 0, text: 'MODEL' } })()
  for await (const _ of host.streams[0](frozenOptions('s-tool', '清理失效候选数'), next)) { /* drain */ }
  assert.equal(nextCalled, true, 'disable via tool disables the fast path')
  r = await fastTool.execute({ action: 'enable' }, exec('s-tool'))
  assert.equal(r.enabled, true)
  r = await fastTool.execute({ action: 'log', limit: 5 }, exec('s-tool'))
  assert.equal(r.ok, true)
  assert.ok(Array.isArray(r.entries))
}

host.dispose()
fs.rmSync(tmpDir, { recursive: true, force: true })
console.log('sudoku-board fast-think: planner + llm/stream interception + local apply/card/inert/fallback + commands/tool OK')
