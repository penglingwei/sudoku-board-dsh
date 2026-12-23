/**
 * Vibe sudoku demo tests:
 * - selection quote helpers (insert / replace only when quote-only / never rewrite typed text)
 * - Host references store + current live + `sudoku_board apply` (ops, validation split, new card hash parity,
 *   auto-clean on fill, undo/restore, colours/links/candColors, missing reference, unknown ops)
 * - card fence produced by apply parses in the real Client to the same stateId.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const pluginDir = fileURLToPath(new URL('../', import.meta.url))
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-vibe-'))
process.env.SUDOKU_BOARD_STATE_DIR = tmpDir

// ---- real Client module ----------------------------------------------------
const source = fs.readFileSync(path.join(pluginDir, 'client.js'), 'utf8')
let definition = null
vm.runInNewContext(source, { window: { __ModuleLoader__: { load(def) { definition = def } } }, console })
const mod = definition.factory((name) => {
  if (name === 'react') return { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
  if (name === 'react-dom') return { createPortal: (children) => children }
  throw new Error('unexpected require: ' + name)
})
const T = mod.__test
function walk(node, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) { node.forEach((child) => walk(child, out)); return out }
  if (node.type || (node.props && Object.keys(node.props).length)) out.push(node)
  if (node.children) walk(node.children, out)
  return out
}
const hasAttr = (node, name) => Boolean(node && node.props && Object.prototype.hasOwnProperty.call(node.props, name))
const seed = JSON.parse(fs.readFileSync(path.join(pluginDir, 'seed', 'Mefr.json'), 'utf8'))
const reference = JSON.parse(fs.readFileSync(path.join(pluginDir, 'reference', 'Mefr.json'), 'utf8'))
const { stateIdOfState, applyOpsToState } = await import('../lib/vibe-ops.mjs')
const alsFixture = JSON.parse(fs.readFileSync(path.join(pluginDir, 'test', 'fixtures', 'als-xy-wing-mefr.json'), 'utf8'))
const alsNotation = alsFixture.als[0]

// ---- build a Mefr snapshot with candidates to eliminate --------------------
const baseModel = T.parseSpec(JSON.stringify(seed))
let editor = T.createEditorState(baseModel)
for (const [cell, digits] of Object.entries({
  r1c2: [2, 3, 6, 8, 9],
  r1c3: [2, 3, 6, 8, 9],
  r2c2: [2, 3, 6, 9],
  r3c3: [3, 6, 9],
  r4c4: [2, 5, 7, 8],
  r8c8: [1, 2, 3, 4, 9],
  r9c8: [1, 2, 3, 4, 7],
})) {
  for (const digit of digits) editor = T.applyEditorAction(editor, { type: 'candidate', cell, digit })
}
const display = T.editorToModel(baseModel, editor)
const baseSnap = T.makeSnapshot(baseModel, editor, display, 'vibe')
assert.equal(baseSnap.puzzle, 'Mefr')
assert.equal(baseSnap.variant, 'classic')
assert.equal(baseSnap.stateId, display.state.stateId)
assert.equal(stateIdOfState(baseSnap), baseSnap.stateId, 'Host state hash matches the Client for a candidates-only Mefr state')
assert.equal(stateIdOfState({ ...baseSnap, fills: 'g......../........./........./........./........./........./........./........./.........', colors: { r1c1: 'green' } }), (() => {
  // colouring a cell changes the hash (fills are part of stateId); the Client agrees.
  const e2 = T.applyEditorAction(editor, { type: 'color', cell: 'r1c1', label: 'g' })
  return T.editorToModel(baseModel, e2).state.stateId
})(), 'Host hash matches the Client for a coloured Mefr state')

// ---- selection quote helpers ----------------------------------------------
const rawA = T.selectionQuoteFor('Mefr', '1234abcd', ['r1c3', 'r1c2']).raw
assert.equal(rawA, '[r1c2,r1c3@Mefr#1234abcd]', 'cells sorted, board tag included')
assert.equal(T.selectionQuoteFor('Mefr', 'bad', ['r1c2']), null)
assert.deepEqual(T.planSelectionQuote('', rawA, ''), { action: 'insert' })
assert.deepEqual(T.planSelectionQuote('> [r1c2,r1c3@Mefr#1234abcd]', rawA, rawA), { action: 'replace' })
assert.equal(T.planSelectionQuote('> [r1c2,r1c3@Mefr#1234abcd]\n\n使用三剑鱼', rawA, rawA).action, 'skip', 'typed vibe text is never rewritten')
assert.equal(T.planSelectionQuote('> [r1c2,r1c3@Mefr#1234abcd]\n\n使用三剑鱼', rawA, '').action, 'skip', 'existing quote + text is not duplicated')
assert.equal(T.planSelectionQuote('> [r1c2@Mefr#deadbeef]', rawA, rawA).action, 'skip', 'another quote is not replaced')
assert.equal(T.planSelectionQuote('> [r1c2,r1c3@Mefr#1234abcd] ', rawA, rawA).action, 'replace', 'trailing whitespace still counts as quote-only')

function fakeInput(initialDraft, opts = {}) {
  const calls = []
  const input = {
    state: { getSnapshot: () => ({ draft: input.draft }) },
    draft: initialDraft,
    canInsertReferences: () => opts.canInsert !== false,
    setDraft(text) { calls.push(['setDraft', text]); input.draft = text },
    insertQuote(text, summary) { calls.push(['insertQuote', text, summary]); input.draft = '> ' + text; return opts.rejectQuote !== true },
    focus() { calls.push(['focus']) },
  }
  return { input, calls }
}
const fakeCtx = (input) => ({
  get(name) {
    if (name === 'sessions') return { binding: (id) => (id === 's-1' ? { ctx: {} } : undefined) }
    if (name === 'conversation') return { input: { for: () => input } }
    return undefined
  },
})
{
  const { input, calls } = fakeInput('')
  const res = T.insertSelectionQuoteFor(fakeCtx(input), 's-1', { raw: rawA, prevTag: '', summary: { label: '数独' } })
  assert.deepEqual(res, { ok: true, inserted: true, replaced: false })
  assert.equal(input.draft, '> ' + rawA)
  assert.ok(calls.some((c) => c[0] === 'insertQuote' && c[1] === rawA))
  assert.ok(calls.some((c) => c[0] === 'focus'))
}
{
  const { input, calls } = fakeInput('> [r1c2,r1c3@Mefr#1234abcd]')
  const rawB = '[r1c2,r1c3,r2c2@Mefr#1234abcd]'
  const res = T.insertSelectionQuoteFor(fakeCtx(input), 's-1', { raw: rawB, prevTag: rawA, summary: { label: '数独' } })
  assert.deepEqual(res, { ok: true, inserted: true, replaced: true }, 'quote-only draft is replaced when the selection grows')
  assert.equal(input.draft, '> ' + rawB)
  assert.ok(calls.some((c) => c[0] === 'setDraft' && c[1] === ''), 'replace clears the old quote first')
}
{
  const { input, calls } = fakeInput('> [r1c2,r1c3@Mefr#1234abcd]\n\n使用三剑鱼')
  const res = T.insertSelectionQuoteFor(fakeCtx(input), 's-1', { raw: '[r1c2@Mefr#1234abcd]', prevTag: rawA, summary: { label: '数独' } })
  assert.equal(res.ok, false)
  assert.equal(res.skipped, true)
  assert.equal(calls.length, 0, 'no setDraft / insertQuote / focus when the user already typed text')
  assert.equal(input.draft, '> [r1c2,r1c3@Mefr#1234abcd]\n\n使用三剑鱼')
}
{
  const { input } = fakeInput('', { rejectQuote: true })
  const res = T.insertSelectionQuoteFor(fakeCtx(input), 's-1', { raw: rawA, prevTag: '', summary: { label: '数独' } })
  assert.equal(res.ok, false)
  assert.match(res.error, /拒绝/)
}
{
  const { input } = fakeInput('', { canInsert: false })
  const res = T.insertSelectionQuoteFor(fakeCtx(input), 's-1', { raw: rawA, prevTag: '', summary: { label: '数独' } })
  assert.equal(res.ok, false)
  assert.match(res.error, /不可编辑/)
}
{
  const inputActions = {
    state: { getSnapshot: () => ({ draft: '> [r1c2,r1c3@Mefr#1234abcd]' }) },
    setDraft(text) { inputActions.state = { getSnapshot: () => ({ draft: text }) } },
    insertQuote(text) { inputActions.inserted = text; inputActions.state = { getSnapshot: () => ({ draft: '> ' + text }) }; return true },
  }
  const res = T.insertSelectionQuoteViaActions(inputActions, '[r1c2,r1c3,r2c2@Mefr#1234abcd]', rawA, { label: '数独' })
  assert.equal(res.ok, true)
  assert.equal(res.replaced, true)
  assert.equal(inputActions.inserted, '[r1c2,r1c3,r2c2@Mefr#1234abcd]')
}

// ---- Host half -------------------------------------------------------------
const host = await import('../index.js')
const routes = []
const tools = []
const guides = []
const ctx = {
  effect(fn) { const dispose = fn(); return dispose },
  webServer: { register(options) { routes.push(options); return () => {} } },
  inject(names, cb) { cb({ effect(fn) { return fn() }, systemPrompt: { section(section) { guides.push(section); return () => {} } } }) },
  tools: { register(tool) { tools.push(tool); return () => {} } },
  commands: { register() { return () => {} } },
  on() { return () => {} },
}
host.apply(ctx)
assert.equal(routes.length, 1)
assert.equal(tools.length, 2)
const handler = routes[0].handler
const tool = tools[0]
async function request(method, url, body) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  const req = Readable.from(chunks)
  req.method = method
  req.url = url
  req.headers = { origin: 'http://127.0.0.1:3082', host: '127.0.0.1:3082', 'content-type': 'application/json' }
  const out = { status: 0, body: '' }
  const res = {
    writeHead(status) { out.status = status; return res },
    end(chunk) { if (chunk !== undefined) out.body += String(chunk); return res },
  }
  await handler(req, res)
  out.json = out.body ? JSON.parse(out.body) : null
  return out
}
const exec = { agent: { session: { id: 's-1' } } }
async function callTool(args) {
  const text = await tool.execute(args, exec)
  return JSON.parse(text)
}
const stateFile = (stateId) => path.join(tmpDir, 'references', stateId + '.json')

// Guide describes vibe + apply + verification + no-spoiler + fast-think boundary.
const guideText = guides[0].text()
for (const needle of ['Vibe sudoku', 'vibe reference', 'reference', 'cardFence', '三剑鱼', 'reveal the complete solution', 'sudokuagent fast-think path', 'sudoku_fast_think', '/sudoku-fast-think', 'fast-think-log.jsonl', 'inert:true', 'falls back to you']) {
  assert.ok(guideText.includes(needle), 'guide mentions ' + JSON.stringify(needle))
}

// Save a selection reference (as the card does on multi-select).
{
  const res = await request('POST', '/sudoku-board/reference', {
    stateId: baseSnap.stateId, puzzle: 'Mefr', selection: ['r1c3', 'r1c2', 'nonsense'], sessionId: 's-1', state: baseSnap,
  })
  assert.equal(res.status, 200)
  assert.equal(res.json.ok, true)
  const stored = JSON.parse(fs.readFileSync(stateFile(baseSnap.stateId), 'utf8'))
  assert.deepEqual(stored.selection, ['r1c2', 'r1c3'], 'selection normalized/sorted, invalid cells dropped')
  assert.equal(stored.state.stateId, baseSnap.stateId)
  assert.equal(stored.sessionId, 's-1')
}
// reference action accepts the whole selection quote tag.
{
  const tag = '[r1c2,r1c3@Mefr#' + baseSnap.stateId + ']'
  const res = await callTool({ action: 'reference', id: tag })
  assert.equal(res.ok, true)
  assert.equal(res.source, 'reference')
  assert.deepEqual(res.selection, ['r1c2', 'r1c3'])
  assert.equal(res.state.stateId, baseSnap.stateId)
  assert.equal(res.state.candidates.r1c2.includes(2), true)
  const taggedBlockquote = await callTool({ action: 'reference', id: '> ' + tag })
  assert.equal(taggedBlockquote.ok, true, 'blockquote-wrapped selection tag resolves too')
  const missing = await callTool({ action: 'reference', id: 'deadbeef' })
  assert.equal(missing.ok, false)
  assert.match(missing.error, /not found/)
}

// apply: eliminate candidates + mark the pattern; returns a new card that parses back to the same stateId.
let firstApply
{
  const res = await callTool({
    action: 'apply', base: baseSnap.stateId,
    ops: [
      { op: 'removeCandidates', cells: ['r1c2', 'r1c3'], digits: [2] },
      { op: 'candColor', cell: 'r1c2', digit: 3, color: 'red' },
      { op: 'link', from: { cell: 'r1c2', digit: 3 }, to: { cell: 'r1c3', digit: 3 }, kind: 'auto' },
    ],
    meta: { intent: 'eliminate', technique: 'swordfish', selection: ['r1c2', 'r1c3'], label: '三剑鱼/三数对' },
  })
  firstApply = res
  assert.equal(res.ok, true, JSON.stringify(res.errors))
  assert.equal(res.changed, true)
  assert.equal(res.restored, false)
  assert.notEqual(res.stateId, baseSnap.stateId)
  assert.equal(res.baseStateId, baseSnap.stateId)
  assert.equal(res.undoStateId, baseSnap.stateId)
  assert.ok(res.changes.some((c) => c === '删候选 r1c2:2'), 'changes list the eliminated candidate')
  assert.ok(res.changes.some((c) => c === '删候选 r1c3:2'))
  assert.ok(res.changes.some((c) => c.startsWith('候选色 r1c2:3')), 'candidate colour recorded')
  assert.ok(res.changes.some((c) => c.startsWith('加链 r1c2:3|r1c3:3') && c.includes('strong')), 'auto link between conjugate candidates is strong')
  assert.equal(res.errors.length, 0)
  assert.equal(typeof res.cardFence, 'string')
  assert.ok(res.cardFence.startsWith('```sudoku-board\n'))
  assert.ok(res.cardFence.endsWith('\n```'))
  // Client parses the card fence to exactly the Host stateId/tag.
  const parsed = T.parseSpec(res.cardFence.replace(/^```sudoku-board\n/, '').replace(/\n```$/, ''))
  assert.equal(parsed.state.stateId, res.stateId, 'new card fence parses back to the Host stateId')
  assert.equal(parsed.state.tag, res.tag)
  assert.equal(parsed.id, 'Mefr')
  assert.equal(parsed.variant, 'classic')
  assert.equal(parsed.values.size, 23, 'no digits were filled/changed')
  assert.equal(parsed.candidates.get('r1c2').includes(2), false)
  assert.deepEqual(parsed.candidates.get('r1c2'), [3, 6, 8, 9])
  assert.deepEqual(parsed.links, [{ from: { cell: 'r1c2', digit: 3 }, to: { cell: 'r1c3', digit: 3 }, kind: 'strong' }])
  assert.deepEqual(parsed.candColors, { r1c2: { '3': 'red' } })
  // Persistent 多选 state follows the board into the new card: the tag/ref selection cells stay marked.
  assert.deepEqual(parsed.selection, ['r1c2', 'r1c3'], 'new card keeps the persistent selection state')
  assert.equal(parsed.multi, true, 'new card keeps 多选 mode')
  assert.equal(parsed.state.stateId, res.stateId, 'selection/multi do not change the stateId')
  // Persisted: reference, current-card, sidebar/live mirror, vibe log.
  assert.equal(fs.existsSync(stateFile(res.stateId)), true)
  const ref = JSON.parse(fs.readFileSync(stateFile(res.stateId), 'utf8'))
  assert.deepEqual(ref.selection, ['r1c2', 'r1c3'])
  assert.equal(ref.state.stateId, res.stateId)
  const currentCard = JSON.parse(fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8'))
  assert.equal(currentCard.card.id, 'Mefr')
  assert.deepEqual(currentCard.card.selection, ['r1c2', 'r1c3'], 'current-card spec carries the persistent selection')
  assert.equal(currentCard.card.multi, true)
  const sidebar = JSON.parse(fs.readFileSync(path.join(tmpDir, 'sidebar.json'), 'utf8'))
  assert.equal(sidebar.state.stateId, res.stateId)
  assert.deepEqual(sidebar.state.selection, ['r1c2', 'r1c3'], 'sidebar live state carries selection')
  assert.equal(sidebar.state.multi, true)
  const live = JSON.parse(fs.readFileSync(path.join(tmpDir, 'live.json'), 'utf8'))
  assert.equal(live.state.stateId, res.stateId)
  assert.deepEqual(live.state.selection, ['r1c2', 'r1c3'], 'live state carries selection')
  assert.equal(live.state.multi, true)
  assert.equal(fs.existsSync(path.join(tmpDir, 'vibe-log.jsonl')), true)
  // The saved reference for the old state is kept for undo.
  assert.equal(fs.existsSync(stateFile(baseSnap.stateId)), true)
  // current action reads the newest state (live mirror).
  const cur = await callTool({ action: 'current' })
  assert.equal(cur.ok, true)
  assert.equal(cur.source, 'card')
  assert.equal(cur.state.stateId, res.stateId)
  // reference action for the new state (saved by apply) returns the full state.
  const newRef = await callTool({ action: 'reference', id: res.stateId })
  assert.equal(newRef.ok, true)
  assert.equal(newRef.source, 'reference')
  assert.equal(newRef.state.stateId, res.stateId)
}

// grouped chain links (Grouped X-Chain / 超X链): Host apply accepts grouped endpoints, validates
// strong/weak over the unit candidates, persists them, and prunes the WHOLE link when any member candidate disappears.
{
  // Use a distinct base stateId: annotation-only applies keep the stateId, and reference
  // files are keyed by stateId (using baseSnap would overwrite its reference for later tests).
  const gEditor = T.applyEditorAction(editor, { type: 'candidate', cell: 'r9c9', digit: 5 })
  const gBaseSnap = T.makeSnapshot(baseModel, gEditor, T.editorToModel(baseModel, gEditor), 'vibe')
  assert.notEqual(gBaseSnap.stateId, baseSnap.stateId, 'grouped base state has a distinct stateId')
  const gRef = await request('POST', '/sudoku-board/reference', { stateId: gBaseSnap.stateId, puzzle: 'Mefr', state: gBaseSnap })
  assert.equal(gRef.status, 200)
  const gFrom = { cells: ['r1c2', 'r1c3'], digit: 3 }
  const gTo = { cells: ['r2c2', 'r3c3'], digit: 3 }
  const grouped = await callTool({
    action: 'apply', base: gBaseSnap.stateId,
    ops: [{ op: 'link', from: gFrom, to: gTo, kind: 'auto' }],
    meta: { intent: 'annotate', technique: 'grouped-x-chain' },
  })
  assert.equal(grouped.ok, true, JSON.stringify(grouped.errors))
  assert.ok(grouped.changes.some((c) => c.startsWith('加链 r1c2+r1c3:3|r2c2+r3c3:3') && c.includes('strong')), 'group↔group strong link covers box-1 3s (4 candidates): ' + JSON.stringify(grouped.changes))
  const parsedG = T.parseSpec(grouped.cardFence.replace(/^```sudoku-board\n/, '').replace(/\n```$/, ''))
  assert.deepEqual(parsedG.links, [{ from: { cells: ['r1c2', 'r1c3'], digit: 3 }, to: { cells: ['r2c2', 'r3c3'], digit: 3 }, kind: 'strong' }], 'card fence carries grouped link endpoints')
  assert.equal(parsedG.state.stateId, gBaseSnap.stateId, 'grouped link annotation does not change stateId')
  const liveG = JSON.parse(fs.readFileSync(path.join(tmpDir, 'sidebar.json'), 'utf8'))
  assert.deepEqual(liveG.state.links, parsedG.links, 'live/sidebar mirror carries grouped links')
  // weak-only grouped link: {r1c2,r1c3} sees r2c2 (all members in box 1), but 4 threes in box 1 → not strong
  const weakOnly = await callTool({ action: 'apply', base: gBaseSnap.stateId, ops: [{ op: 'link', from: gFrom, to: { cell: 'r2c2', digit: 3 }, kind: 'auto' }] })
  assert.equal(weakOnly.ok, true, JSON.stringify(weakOnly.errors))
  assert.ok(weakOnly.changes.some((c) => c.startsWith('加链 r1c2+r1c3:3|r2c2:3') && c.includes('weak')), 'grouped weak-only link auto-classified weak')
  const weakStrong = await callTool({ action: 'apply', base: gBaseSnap.stateId, ops: [{ op: 'link', from: gFrom, to: { cell: 'r2c2', digit: 3 }, kind: 'strong' }] })
  assert.equal(weakStrong.ok, false, 'explicit strong on a weak-only grouped pair is rejected')
  assert.ok(weakStrong.errors.some((e) => /不是强链/.test(e) && /分组强链/.test(e)), 'error explains the grouped strong requirement: ' + JSON.stringify(weakStrong.errors))
  const diffDigit = await callTool({ action: 'apply', base: gBaseSnap.stateId, ops: [{ op: 'link', from: gFrom, to: { cells: ['r2c2', 'r3c3'], digit: 6 }, kind: 'auto' }] })
  assert.equal(diffDigit.ok, false, 'grouped endpoints must share the same digit')
  assert.ok(diffDigit.errors.some((e) => /相同数字/.test(e)), JSON.stringify(diffDigit.errors))
  // pruning: removing one member candidate drops the entire grouped link (not just the member)
  const removed = await callTool({ action: 'apply', base: grouped.stateId, ops: [{ op: 'removeCandidates', cells: ['r1c2'], digits: [3] }] })
  assert.equal(removed.ok, true, JSON.stringify(removed.errors))
  assert.ok(removed.changes.some((c) => c.startsWith('删链 r1c2+r1c3:3|r2c2+r3c3:3')), 'removing a group member prunes the whole grouped link: ' + JSON.stringify(removed.changes))
  const parsedRemoved = T.parseSpec(removed.cardFence.replace(/^```sudoku-board\n/, '').replace(/\n```$/, ''))
  assert.equal(parsedRemoved.links.length, 0, 'no dangling grouped link remains')
}

// hard validation: filling a locked given or a duplicate digit is rejected and nothing is written.
{
  const before = firstApply.stateId
  const given = await callTool({ action: 'apply', base: before, ops: [{ op: 'fill', cell: 'r1c1', digit: 5 }] })
  assert.equal(given.ok, false)
  assert.match(given.errors.join(' '), /locked given/)
  const dup = await callTool({ action: 'apply', base: before, ops: [{ op: 'fill', cell: 'r1c2', digit: 9 }, { op: 'fill', cell: 'r1c3', digit: 9 }] })
  assert.equal(dup.ok, false)
  assert.ok(dup.errors.some((e) => /行.*重复|重复.*行|行/.test(e)), 'duplicate fill reports the row conflict: ' + dup.errors.join(' | '))
  assert.equal((await callTool({ action: 'reference', id: before })).state.stateId, before, 'rejected apply left the base state untouched')
  assert.equal(fs.existsSync(stateFile(before + 'x')), false)
}

// soft validation: a stale candidate is a warning (allowed) unless strict; cleanCandidates removes it.
{
  const addStale = await callTool({ action: 'apply', base: firstApply.stateId, ops: [{ op: 'candidate', cell: 'r1c2', digit: 5, on: true }] })
  assert.equal(addStale.ok, true, JSON.stringify(addStale.errors))
  assert.ok(addStale.warnings.some((w) => w.startsWith('失效候选 r1c2: 5')), 'stale candidate reported as warning: ' + addStale.warnings.join(' | '))
  const cleaned = await callTool({ action: 'apply', base: addStale.stateId, ops: [{ op: 'cleanCandidates' }], meta: { intent: 'clean' } })
  assert.equal(cleaned.ok, true)
  assert.equal(cleaned.warnings.some((w) => w.startsWith('失效候选 r1c2: 5')), false, 'cleanCandidates removes the stale candidate')
  assert.equal((await callTool({ action: 'reference', id: cleaned.stateId })).state.candidates.r1c2.includes(5), false)
}

// fill auto-cleans that digit from peers (classic row/col/box) and preserves unrelated candidates.
{
  const res = await callTool({
    action: 'apply', base: baseSnap.stateId,
    ops: [{ op: 'fill', cell: 'r1c2', digit: 9 }],
    meta: { intent: 'fill' },
  })
  assert.equal(res.ok, true, JSON.stringify(res.errors))
  assert.ok(res.changes.includes('填 r1c2=9'))
  assert.ok(res.changes.includes('删候选 r1c3:9'), 'same-row sibling candidate cleaned')
  assert.ok(res.changes.includes('删候选 r2c2:9'), 'same-box/same-column peer candidate cleaned')
  assert.ok(res.changes.includes('删候选 r3c3:9'), 'same-box peer candidate cleaned')
  assert.equal(res.changes.some((c) => c.startsWith('删候选 r8c8:9')), false, 'non-peer r8c8 keeps candidate 9')
  assert.deepEqual(res.warnings, [], 'the test board is clean, so no stale-candidate warnings')
  const parsed = T.parseSpec(res.cardFence.replace(/^```sudoku-board\n/, '').replace(/\n```$/, ''))
  assert.equal(parsed.state.stateId, res.stateId)
  assert.equal(parsed.values.get('r1c2').digit, 9)
  assert.equal(parsed.candidates.get('r1c2'), undefined, 'filled cell has no candidates')
  assert.deepEqual(parsed.candidates.get('r4c4'), [2, 5, 7, 8])
  assert.deepEqual(parsed.candidates.get('r8c8'), [1, 2, 3, 4, 9])
}

// colours / candColors / links survive a client round-trip and match the hash.
{
  const res = await callTool({
    action: 'apply', base: baseSnap.stateId,
    ops: [
      { op: 'color', cells: ['r1c2', 'r1c3'], color: 'green' },
      { op: 'candColor', cell: 'r1c2', digit: 3, color: 'red' },
      { op: 'candColor', cell: 'r1c2', digit: 2, color: 'white' },
      { op: 'link', from: { cell: 'r1c2', digit: 3 }, to: { cell: 'r1c3', digit: 3 }, kind: 'auto' },
    ],
  })
  assert.equal(res.ok, true, JSON.stringify(res.errors))
  const parsed = T.parseSpec(res.cardFence.replace(/^```sudoku-board\n/, '').replace(/\n```$/, ''))
  assert.equal(parsed.state.stateId, res.stateId)
  assert.equal(parsed.fills[1], '#89d4ac', 'green fill is encoded in the card and matches the Hash input')
  assert.equal(parsed.fills[9 * 0 + 1], '#89d4ac', 'r1c2 green fill')
  assert.deepEqual(parsed.candColors, { r1c2: { '2': 'white', '3': 'red' } }, 'white (双值格 box) and red candidate colours both round-trip; annotations do not change stateId')
  assert.deepEqual(parsed.candColors, { r1c2: { '2': 'white', '3': 'red' } })
  assert.equal(parsed.links.length, 1)
  assert.equal(parsed.links[0].kind, 'strong')
}

// undo: base = previous stateId + restore returns the old board and new card.
{
  const beforeUndo = await callTool({ action: 'current' })
  const undo = await callTool({ action: 'apply', base: firstApply.baseStateId, ops: [{ op: 'restore' }] })
  assert.equal(undo.ok, true, JSON.stringify(undo.errors))
  assert.equal(undo.restored, true)
  assert.equal(undo.changed, true)
  assert.equal(undo.stateId, baseSnap.stateId, 'restore lands on the original stateId')
  assert.equal(undo.undoStateId, beforeUndo.state.stateId, 'undoStateId points at the state we just left (redo path)')
  const parsed = T.parseSpec(undo.cardFence.replace(/^```sudoku-board\n/, '').replace(/\n```$/, ''))
  assert.equal(parsed.state.stateId, baseSnap.stateId)
  assert.deepEqual(parsed.candidates.get('r1c2'), [2, 3, 6, 8, 9])
}

// apply without base uses the newest current state; unknown/missing references and bad ops are rejected.
{
  const res = await callTool({ action: 'apply', ops: [{ op: 'removeCandidates', cells: ['r1c2'], digits: [3] }] })
  assert.equal(res.ok, true, JSON.stringify(res.errors))
  assert.equal(res.baseStateId, baseSnap.stateId, 'no base -> newest reference state')
  const unknown = await callTool({ action: 'apply', base: baseSnap.stateId, ops: [{ op: 'explode' }] })
  assert.equal(unknown.ok, false)
  assert.match(unknown.errors.join(' '), /unknown op "explode"/)
  const empty = await callTool({ action: 'apply', base: baseSnap.stateId, ops: [] })
  assert.equal(empty.ok, false)
  const missing = await callTool({ action: 'apply', base: 'deadbeef', ops: [{ op: 'cleanCandidates' }] })
  assert.equal(missing.ok, false)
  assert.match(missing.errors.join(' '), /no reference or snapshot/)
}

// ALS XY-Wing notation (`als`) + clean hint card: ops, validation, stateId/card round-trip, persistence.
{
  // Pre-elimination board (r4c3 still [5,7,8,9]) built from the ALS fixture + real annotations.
  const preModel = T.parseSpec(JSON.stringify(Object.assign({}, alsFixture, {
    als: undefined,
    candidates: Object.assign({}, alsFixture.candidates, { r4c3: [5, 7, 8, 9] }),
  })))
  assert.equal(preModel.state.stateId, '71064506', 'pre-elimination board hashes to 71064506')
  const preState = T.makeSnapshot(preModel, T.createEditorState(preModel), preModel, 'vibe')
  const annotatedPre = Object.assign({}, preState, {
    fills: '.l......./........./........./y......../.l......./........./........./........./.........',
    colors: { r1c2: 'lime', r4c1: 'yellow', r5c2: 'lime' },
    links: [{ from: { cell: 'r2c2', digit: 9 }, to: { cell: 'r4c2', digit: 9 }, kind: 'weak' }],
    candColors: { r1c2: { '4': 'white' } },
    twoNets: { 'blue-orange': 'r5c4:4' },
  })
  annotatedPre.stateId = stateIdOfState(annotatedPre)
  assert.equal(annotatedPre.stateId, 'd23164c4', 'the annotated pre-state (3 fill cells + same candidates) hashes to d23164c4')
  const savedPre = await request('POST', '/sudoku-board/reference', { stateId: annotatedPre.stateId, puzzle: 'Mefr', selection: [], sessionId: 's-1', state: annotatedPre })
  assert.equal(savedPre.status, 200)

  // Full clean hint: clear old annotations/fills, remove r4c3:7,8, set ALS notation.
  const cleanOps = [
    { op: 'clearFills' }, { op: 'clearLinks' }, { op: 'clearCandColors' }, { op: 'clearTwoNets' }, { op: 'clearAls' },
    { op: 'removeCandidates', cells: ['r4c3'], digits: [7, 8] },
    { op: 'als', notation: alsNotation },
  ]
  const hint = await callTool({ action: 'apply', base: annotatedPre.stateId, ops: cleanOps, meta: { intent: 'hint', technique: 'als-xy-wing', selection: ['r4c3'], label: 'ALS XY-Wing（HoDoKu）' } })
  assert.equal(hint.ok, true, JSON.stringify(hint.errors))
  assert.equal(hint.changed, true)
  assert.equal(hint.restored, false)
  assert.equal(hint.baseStateId, 'd23164c4')
  assert.equal(hint.stateId, 'dca55633', 'new stateId matches the Client fixture (r4c3:7,8 removed, no fills)')
  assert.equal(hint.tag, '@Mefr#dca55633')
  assert.equal(hint.undoStateId, 'd23164c4', 'undo points back to the live annotated board')
  for (const needle of ['删候选 r4c3:7', '删候选 r4c3:8', '着色 r1c2：lime→无', '候选色 r1c2:4：white→无', '清除双色网']) {
    assert.ok(hint.changes.includes(needle), 'changes include ' + JSON.stringify(needle) + ', got ' + JSON.stringify(hint.changes.slice(0, 12)))
  }
  assert.ok(hint.changes.some((c) => c.startsWith('ALS 标注：als-xy-wing（4/6/6 格；X=5 Y=9；Z=7,8 → 删 r4c3:7/8）')), 'changes summarize the ALS notation')
  assert.equal(hint.warnings.length, 0, 'clean apply has no warnings: ' + JSON.stringify(hint.warnings))
  // card fence parses to the same stateId/tag/fields and drops all old annotations.
  const parsed = T.parseSpec(hint.cardFence.replace(/^```sudoku-board\n/, '').replace(/\n```$/, ''))
  assert.equal(parsed.state.stateId, 'dca55633')
  assert.equal(parsed.state.tag, '@Mefr#dca55633')
  assert.deepEqual(parsed.als, [alsNotation], 'card carries the canonical ALS notation')
  assert.deepEqual(parsed.candidates.get('r4c3'), [5, 9], 'target candidates removed in the new card')
  assert.equal(parsed.candidates.get('r4c1').includes(7), true, 'Z candidates in the wings stay')
  assert.equal(parsed.links.length, 0, 'clearLinks removed the old links')
  assert.deepEqual(parsed.candColors, {}, 'clearCandColors removed white/other candidate colours')
  assert.equal(parsed.twoNets, undefined, 'clearTwoNets removed the two-colour nets')
  assert.equal(parsed.fills.every((fill) => fill === null), true, 'clearFills removed the old cell colours')
  assert.equal(parsed.values.size, 30, 'values unchanged (30 placed digits)')
  // rendering after removal: target digits are ghosts; groups/RC/Z marks still derive from current candidates.
  const parsedEd = T.createEditorState(parsed)
  const parsedNodes = walk(T.renderBoardSvg(T.editorToModel(parsed, parsedEd)))
  const pick = (nodes, name) => nodes.filter((node) => hasAttr(node, name))
  assert.equal(pick(parsedNodes, 'data-sb-als-group').length, 16)
  assert.equal(pick(parsedNodes, 'data-sb-als-rc').length, 4)
  assert.equal(pick(parsedNodes, 'data-sb-als-z').length, 10)
  assert.ok(pick(parsedNodes, 'data-sb-als-target-digit').every((node) => node.props['data-sb-als-target-state'] === 'ghost'), 'after removal the target shows ghost ×7 ×8')
  assert.equal(pick(parsedNodes, 'data-sb-als-target-ghost').length, 2)
  // persistence: reference + current-card + sidebar/live mirror all carry als; current/reference resolve it.
  const stored = JSON.parse(fs.readFileSync(stateFile('dca55633'), 'utf8'))
  assert.deepEqual(stored.state.als, [alsNotation], 'vibe reference keeps als')
  assert.equal(stored.state.stateId, 'dca55633')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8')).card.als[0].type, 'als-xy-wing', 'current-card keeps als')
  const liveState = JSON.parse(fs.readFileSync(path.join(tmpDir, 'live.json'), 'utf8')).state
  assert.deepEqual(liveState.als, [alsNotation], 'live mirror keeps als')
  assert.equal(liveState.stateId, 'dca55633')
  const refRead = await callTool({ action: 'reference', id: 'dca55633' })
  assert.equal(refRead.ok, true, JSON.stringify(refRead))
  assert.equal(refRead.state.stateId, 'dca55633')
  assert.deepEqual(refRead.state.als, [alsNotation], 'reference read of the new stateId returns als')
  const curRead = await callTool({ action: 'current' })
  assert.equal(curRead.state.stateId, 'dca55633')
  assert.deepEqual(curRead.state.als, [alsNotation], 'current read returns the als-annotated state')

  // annotation-only apply: als never changes stateId, but still yields a new card + marks it edited via annotations.
  const hintOnly = await callTool({
    action: 'apply', base: annotatedPre.stateId,
    ops: [{ op: 'als', notation: alsNotation }],
    meta: { intent: 'hint', technique: 'als-xy-wing', label: 'ALS XY-Wing' },
  })
  assert.equal(hintOnly.ok, true, JSON.stringify(hintOnly.errors))
  assert.equal(hintOnly.changed, true, 'annotation-only als change produces a card')
  assert.equal(hintOnly.stateId, annotatedPre.stateId, 'als alone does not change the stateId')
  assert.equal(hintOnly.baseStateId, annotatedPre.stateId)
  assert.ok(hintOnly.changes.some((c) => c.startsWith('ALS 标注：als-xy-wing')), 'changes list the ALS notation, got ' + JSON.stringify(hintOnly.changes))
  assert.equal(hintOnly.changes.some((c) => c.includes('删候选')), false, 'no candidate was removed in the annotation-only apply')
  const hintOnlyParsed = T.parseSpec(hintOnly.cardFence.replace(/^```sudoku-board\n/, '').replace(/\n```$/, ''))
  assert.equal(hintOnlyParsed.state.stateId, annotatedPre.stateId)
  assert.deepEqual(hintOnlyParsed.als, [alsNotation], 'als round-trips through the card fence')
  assert.deepEqual(hintOnlyParsed.candidates.get('r4c3'), [5, 7, 8, 9], 'candidates untouched by annotation-only apply')
  const hintOnlyNodes = walk(T.renderBoardSvg(T.editorToModel(hintOnlyParsed, T.createEditorState(hintOnlyParsed))))
  assert.ok(hintOnlyNodes.filter((node) => hasAttr(node, 'data-sb-als-target-digit')).every((node) => node.props['data-sb-als-target-state'] === 'present'), 'before removal, target digits render present + struck')

  // Validation: the notation is checked against the CURRENT candidates + logic; rejects come back ok:false with reasons.
  const badNotation = async (mutate, base, extraOps) => callTool({ action: 'apply', base: base || annotatedPre.stateId, ops: [...(extraOps || []), { op: 'als', notation: mutate(JSON.parse(JSON.stringify(alsNotation))) }] })
  let bad = await badNotation((n) => { n.targets = [{ cell: 'r4c2', digits: [7] }]; return n })
  assert.equal(bad.ok, false)
  assert.match(bad.errors.join(' '), /target r4c2 does not see .*:7; Z elimination is not sound/)
  assert.equal(bad.stateId, undefined, 'failed apply writes nothing')
  bad = await badNotation((n) => { n.groups.A.digits = [1, 2, 5, 7, 8, 9]; return n })
  assert.equal(bad.ok, false)
  assert.match(bad.errors.join(' '), /not an ALS: 4 cells \/ 6 digits/)
  bad = await badNotation((n) => { n.groups.A.digits = [1, 2, 5, 7]; return n })
  assert.equal(bad.ok, false)
  assert.match(bad.errors.join(' '), /not an ALS: 4 cells \/ 4 digits \(need N\+1\)/)
  bad = await badNotation((n) => { n.groups.A.digits = [1, 2, 5, 7, 9]; return n })
  assert.equal(bad.ok, false)
  assert.match(bad.errors.join(' '), /groups\.A digits .* do not match the current candidates/)
  bad = await badNotation((n) => { n.rc[0].between = ['A', 'B']; return n })
  assert.equal(bad.ok, false)
  assert.match(bad.errors.join(' '), /rc\.X must connect A and C/)
  bad = await badNotation((n) => { n.z = [6]; n.targets = [{ cell: 'r4c3', digits: [6] }]; return n })
  assert.equal(bad.ok, false)
  assert.match(bad.errors.join(' '), /z digit 6 must be common to A and B/)
  bad = await badNotation((n) => { n.targets = [{ cell: 'r4c1', digits: [7] }]; return n })
  assert.equal(bad.ok, false)
  assert.match(bad.errors.join(' '), /target r4c1 is inside ALS A/)
  bad = await badNotation((n) => { n.targets = [{ cell: 'r4c3', digits: [6] }]; return n })
  assert.equal(bad.ok, false)
  assert.match(bad.errors.join(' '), /target r4c3 digit 6 is not in z/)
  // X/Y digits must belong to both sides' ALS candidate sets.
  bad = await badNotation((n) => { n.rc[0].digit = 9; return n })
  assert.equal(bad.ok, false)
  assert.match(bad.errors.join(' '), /rc\.X digit 9 is not a candidate of both A and C/)
  // A full-candidate Z (digit 2, target r4c3:2 already absent) is accepted as a notation with a ghost target.
  const fullZ = await badNotation((n) => { n.z = [2, 7, 8]; n.targets = [{ cell: 'r4c3', digits: [2, 7, 8] }]; return n }, 'dca55633')
  assert.equal(fullZ.ok, true, 'Z=2,7,8 is a valid notation on the full-candidate board: ' + JSON.stringify(fullZ.errors))
  const fullZParsed = T.parseSpec(fullZ.cardFence.replace(/^```sudoku-board\n/, '').replace(/\n```$/, ''))
  assert.deepEqual(fullZParsed.als[0].z, [2, 7, 8])
  const fullZNodes = walk(T.renderBoardSvg(T.editorToModel(fullZParsed, T.createEditorState(fullZParsed))))
  assert.equal(fullZNodes.filter((node) => hasAttr(node, 'data-sb-als-target-ghost')).length, 3, 'ghost 2/7/8 for the already-absent target candidate 2')
  // clearAls / clearTwoNets / clearFills are usable on their own (diff/changed/stateId).
  const withAls = applyOpsToState(Object.assign({}, annotatedPre, { als: [alsNotation] }), [{ op: 'clearAls' }], {})
  assert.equal(withAls.ok, true)
  assert.equal(withAls.state.als, undefined)
  assert.equal(withAls.state.stateId, annotatedPre.stateId, 'clearAls keeps stateId')
  assert.equal(withAls.changed, true)
  assert.ok(withAls.changes.includes('清除 ALS 标注'))
  const cleared = applyOpsToState(Object.assign({}, annotatedPre, { als: [alsNotation] }), [{ op: 'clearTwoNets' }, { op: 'clearFills' }, { op: 'clearLinks' }, { op: 'clearCandColors' }], {})
  assert.equal(cleared.ok, true)
  assert.equal(cleared.state.twoNets, undefined)
  assert.equal(cleared.state.links, undefined)
  assert.equal(cleared.state.candColors, undefined)
  assert.equal(cleared.state.fills.replace(/[./]/g, ''), '', 'clearFills empties all 81 fill labels')
  assert.ok(cleared.changes.includes('清除双色网'))
  assert.equal(cleared.state.stateId, '71064506', 'clearing fills drops the 3 fill cells; annotations are outside the hash → 71064506')
}

// selection reference API validation.
{
  const bad = await request('POST', '/sudoku-board/reference', { stateId: 'xyz', state: baseSnap })
  assert.equal(bad.status, 400)
  const mismatch = await request('POST', '/sudoku-board/reference', { stateId: 'deadbeef', state: baseSnap })
  assert.equal(mismatch.status, 400)
  const getMissing = await request('GET', '/sudoku-board/reference?id=deadbeef')
  assert.equal(getMissing.status, 404)
}

// live route: card one-way sync accepts a `purpose:"live"` snapshot; current picks the newest.
{
  const liveSnap = T.makeSnapshot(baseModel, editor, display, 'live')
  const res = await request('POST', '/sudoku-board/live', { sessionId: 's-live', state: liveSnap })
  assert.equal(res.status, 200)
  assert.equal(res.json.stateId, baseSnap.stateId)
  const got = await request('GET', '/sudoku-board/live?sessionId=s-live')
  assert.equal(got.status, 200)
  assert.equal(got.json.state.stateId, baseSnap.stateId)
  const cur = await callTool({ action: 'current' })
  assert.equal(cur.ok, true)
  assert.equal(cur.source, 'card')
}

console.log('sudoku-board vibe: selection quote helpers + reference/live routes + apply ops/validation/new card hash parity/undo + guide OK')
