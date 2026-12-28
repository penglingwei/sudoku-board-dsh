/**
 * Host test for sudoku-board: snapshot route, disk layout, tool and guide.
 * Uses a temporary SUDOKU_BOARD_STATE_DIR so the real ~/.dsh state is untouched.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const pluginDir = fileURLToPath(new URL('../', import.meta.url))
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-host-'))
process.env.SUDOKU_BOARD_STATE_DIR = tmpDir

// ---- load the real Client to produce a real edited snapshot ----------------
const source = fs.readFileSync(path.join(pluginDir, 'client.js'), 'utf8')
let definition = null
vm.runInNewContext(source, { window: { __ModuleLoader__: { load(def) { definition = def } } }, console })
const mod = definition.factory((name) => {
  if (name === 'react') return { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
  if (name === 'react-dom') return { createPortal: (children) => children }
  throw new Error('unexpected require: ' + name)
})
const T = mod.__test
const base = T.parseSpec(fs.readFileSync(path.join(pluginDir, 'examples', 'hint-H.json'), 'utf8'))
let editor = T.createEditorState(base)
editor = T.applyEditorAction(editor, { type: 'fill', cell: 'r5c1', digit: 4 })
editor = T.applyEditorAction(editor, { type: 'candidate', cell: 'r1c1', digit: 2 })
const display = T.editorToModel(base, editor)
const snapshot = T.makeSnapshot(base, editor, display, 'analyze')
assert.notEqual(snapshot.stateId, base.state.stateId, 'edited snapshot has a new stateId')
assert.equal(snapshot.ref, '@MaEw#' + snapshot.stateId + ':analyze')
assert.equal(snapshot.edited, true)
assert.equal(snapshot.values.r5c1, 4)
assert.deepEqual(snapshot.candidates.r1c1, [2])

// ---- import the Host half (after env override) ----------------------------
const host = await import('../index.js')
assert.deepEqual(Array.from(host.inject), ['tools', 'webServer', 'commands', 'llm'])

const routes = []
const tools = []
const guides = []
const effects = []
const commands = []
const streams = []
const ctx = {
  effect(fn) { const dispose = fn(); effects.push(dispose) },
  webServer: { register(options) { routes.push(options); return () => {} } },
  inject(names, cb) { cb({ effect(fn) { effects.push(fn()) }, systemPrompt: { section(section) { guides.push(section); return () => {} } } }) },
  tools: { register(tool) { tools.push(tool); return () => {} } },
  commands: { register(command) { commands.push(command); return () => {} } },
  on(event, fn) { if (event === 'llm/stream') streams.push(fn); return () => {} },
}
host.apply(ctx)
assert.equal(routes.length, 1)
assert.equal(routes[0].kind, 'prefix')
assert.equal(routes[0].path, '/sudoku-board')
assert.equal(tools.length, 2)
assert.equal(tools[0].name, 'sudoku_board')
assert.equal(tools[1].name, 'sudoku_fast_think')
assert.equal(commands.length, 2, 'two commands: /sudoku-fast-think + /sudoku-test')
assert.equal(commands[0].name, 'sudoku-fast-think')
assert.equal(commands[1].name, 'sudoku-test')
{
  // /sudoku-test: addresses → public /v2/ preview page URL (default chain Nx36/Nx34/Nx25)
  const r = commands[1].handler({ rawInput: ' Nx36/Nx34' })
  assert.equal(r.kind, 'success')
  assert.match(r.text, /\/v2\/\?addresses=Nx36%2FNx34/)
  assert.match(r.text, /Nx36 \/ Nx34/)
  assert.match(r.text, /候选数字多选/)
  assert.match(r.text, /三剑鱼/)
  const d = commands[1].handler({ rawInput: '' })
  assert.equal(d.kind, 'success')
  assert.match(d.text, /\/v2\/\?addresses=Nx36%2FNx34%2FNx25/, 'empty input → default chain')
  const bad = commands[1].handler({ rawInput: 'Nx36/foo' })
  assert.match(bad.text, /忽略未识别/)
}
assert.equal(streams.length, 1, 'llm/stream fast path listener registered')
assert.equal(guides.length, 1)
assert.equal(guides[0].name, 'sudoku-board:guide')
assert.equal(guides[0].order, 2440)
assert.match(guides[0].text(), /@<id>#<stateId>:<purpose>/)
assert.match(guides[0].text(), /snapshots\/<stateId>\.json/)
assert.match(guides[0].text(), /:analyze/)
assert.match(guides[0].text(), /sudoku_live/)
assert.match(guides[0].text(), /action":"sidebar"/, 'guide explains the right-sidebar live action')
assert.match(guides[0].text(), /sidebar\.json/, 'guide points at the sidebar live file')
assert.equal(typeof tools[0].execute, 'function')

const handler = routes[0].handler

async function request(method, url, body, headers = {}) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  const req = Readable.from(chunks)
  req.method = method
  req.url = url
  req.headers = Object.assign({ origin: 'http://127.0.0.1:3082', host: '127.0.0.1:3082', 'content-type': 'application/json' }, headers)
  const out = { status: 0, body: '' }
  const res = {
    writeHead(status) { out.status = status; return res },
    end(chunk) { out.body = chunk === undefined ? '' : String(chunk); return res },
  }
  await handler(req, res)
  return { status: out.status, json: out.body ? JSON.parse(out.body) : null }
}
async function post(body, headers = {}) { return request('POST', '/sudoku-board/snapshot', body, headers) }
async function postTo(url, body, headers = {}) { return request('POST', url, body, headers) }
async function get(url, headers = {}) { return request('GET', url, undefined, headers) }

// sidebar live state is absent before anything is synced
let missingSidebar = JSON.parse(await tools[0].execute({ action: 'sidebar' }, { agent: { session: { id: 'sess-1' } } }))
assert.equal(missingSidebar.ok, false)
assert.match(missingSidebar.error, /right-sidebar/)

// 1) save snapshot
let res = await post({ purpose: 'analyze', stateId: snapshot.stateId, snapshot })
assert.equal(res.status, 200)
assert.equal(res.json.ok, true)
assert.equal(res.json.ref, snapshot.ref)
const snapFile = path.join(tmpDir, 'snapshots', snapshot.stateId + '.json')
assert.ok(fs.existsSync(snapFile), 'snapshot file written')
const stored = JSON.parse(fs.readFileSync(snapFile, 'utf8'))
assert.equal(stored.stateId, snapshot.stateId)
assert.equal(stored.purpose, 'analyze')
assert.deepEqual(stored.purposes, ['analyze'])
assert.equal(stored.values.r5c1, 4)
assert.ok(stored.receivedAt)
assert.ok(fs.existsSync(path.join(tmpDir, 'latest.json')))
assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'latest.json'), 'utf8')).stateId, snapshot.stateId)
assert.equal(fs.readFileSync(path.join(tmpDir, 'history.jsonl'), 'utf8').trim().split('\n').length, 1)

// 2) same state, another purpose: one snapshot file, purposes accumulated, history appended
const hintSnap = T.makeSnapshot(base, editor, display, 'hint')
res = await post({ purpose: 'hint', stateId: hintSnap.stateId, snapshot: hintSnap })
assert.equal(res.status, 200)
const again = JSON.parse(fs.readFileSync(snapFile, 'utf8'))
assert.deepEqual(again.purposes, ['analyze', 'hint'])
assert.equal(again.purpose, 'hint')
assert.equal(fs.readFileSync(path.join(tmpDir, 'history.jsonl'), 'utf8').trim().split('\n').length, 2)

// 3) unedited card snapshot also works (stateId == base tag)
const plainEditor = T.createEditorState(base)
const plainDisplay = T.editorToModel(base, plainEditor)
const plainSnap = T.makeSnapshot(base, plainEditor, plainDisplay, 'record')
assert.equal(plainSnap.stateId, base.state.stateId)
res = await post({ purpose: 'record', stateId: plainSnap.stateId, snapshot: plainSnap })
assert.equal(res.status, 200)
assert.equal(res.json.ref, base.state.tag + ':record')
// 2026-12-23: 记录 = 同步当前盘 — a record snapshot rewrites current-card + sidebar/live,
// so other devices' sidebars auto-follow the recorded state.
assert.equal(res.json.synced, true, 'record snapshot reports synced:true')
{
  const recCard = JSON.parse(fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8'))
  assert.equal(T.parseSpec(JSON.stringify(recCard.card)).state.stateId, base.state.stateId, 'record sync writes the recorded state as current-card')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'sidebar.json'), 'utf8')).state.stateId, base.state.stateId, 'record sync writes sidebar.json')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'live.json'), 'utf8')).state.stateId, base.state.stateId, 'record sync writes live.json')
}

// 4) validation failures
res = await post({ purpose: 'nope', stateId: snapshot.stateId, snapshot })
assert.equal(res.status, 400)
assert.match(res.json.error, /purpose/)
res = await post({ purpose: 'analyze', stateId: snapshot.stateId, snapshot: Object.assign({}, snapshot, { stateId: 'deadbeef' }) })
assert.equal(res.status, 400)
assert.match(res.json.error, /stateId/)
res = await post({ purpose: 'analyze', stateId: snapshot.stateId, snapshot: Object.assign({}, snapshot, { ref: '@Other#x' }) })
assert.equal(res.status, 400)
assert.match(res.json.error, /ref/)
res = await post({ purpose: 'analyze', stateId: snapshot.stateId, snapshot }, { origin: 'http://evil.example' })
assert.equal(res.status, 403)

// 5) tool
let out = JSON.parse(await tools[0].execute({ action: 'latest' }))
assert.equal(out.ok, true)
assert.equal(out.snapshot.stateId, base.state.stateId, 'latest is the most recent snapshot')
out = JSON.parse(await tools[0].execute({ action: 'snapshot', id: snapshot.stateId }))
assert.equal(out.ok, true)
assert.equal(out.snapshot.values.r5c1, 4)
out = JSON.parse(await tools[0].execute({ action: 'snapshot', id: '@MaEw#' + snapshot.stateId + ':analyze' }))
assert.equal(out.snapshot.stateId, snapshot.stateId)
out = JSON.parse(await tools[0].execute({ action: 'snapshot', id: 'deadbeef' }))
assert.equal(out.ok, false)
assert.match(out.error, /not found/)
out = JSON.parse(await tools[0].execute({ action: 'history', limit: '10' }))
assert.equal(out.history.length, 3)
assert.equal(out.history[0].purpose, 'record', 'history is newest-first')
out = JSON.parse(await tools[0].execute({ action: 'status' }))
assert.equal(out.ok, true)
assert.equal(out.stateDir, tmpDir)
assert.equal(out.snapshots, 2)
assert.equal(out.historyCount, 3)
out = JSON.parse(await tools[0].execute({ action: 'bogus' }))
assert.equal(out.ok, false)

// 6) current-card route: snapshot → card conversion, then state file seed
const seedCard = JSON.parse(fs.readFileSync(path.join(pluginDir, 'seed', 'current-board.json'), 'utf8'))
assert.equal(seedCard.values.r7c1, 1, 'seed current-board.json is the latest board card')
// no current-card → the newest tag snapshot is converted as fallback (record above wrote one;
// remove it to exercise the fallback path)
fs.rmSync(path.join(tmpDir, 'current-card.json'), { force: true })
let resCard = await get('/sudoku-board/current-card')
assert.equal(resCard.status, 200)
assert.equal(resCard.json.ok, true)
assert.equal(resCard.json.source, 'snapshot', 'no state file yet: newest snapshot is used')
assert.equal(resCard.json.card.id, 'MaEw')
const converted = T.parseSpec(JSON.stringify(resCard.json.card))
assert.equal(converted.state.stateId, base.state.stateId, 'snapshot→card conversion restores the same state (new cells, clues, borders, frame)')
let upCard = await postTo('/sudoku-board/current-card', { card: seedCard })
assert.equal(upCard.status, 200)
assert.equal(upCard.json.ok, true)
resCard = await get('/sudoku-board/current-card')
assert.equal(resCard.json.source, 'state')
assert.equal(resCard.json.card.values.r7c1, 1)
assert.deepEqual(resCard.json.card.candidates.r1c1, [5, 7, 9])
const cardBeforeTag = { updatedAt: resCard.json.updatedAt, card: JSON.stringify(resCard.json.card) }
// 2026-12-23: 记录/分析/提示 = 存档 + 同步当前盘 — EVERY tag-button snapshot rewrites
// current-card + sidebar/live mirrors (updatedAt bumps so other sidebars auto-follow).
// (2026-12-22's "tag snapshots never override current-card" rule was about the GET
// fallback; the tag-click POST now explicitly syncs current-card.)
{
  const analyzeSync = await post({ purpose: 'analyze', stateId: snapshot.stateId, snapshot })
  assert.equal(analyzeSync.status, 200, 'analyze sync save: ' + JSON.stringify(analyzeSync.json))
  assert.equal(analyzeSync.json.synced, true, 'analyze snapshot reports synced:true')
  resCard = await get('/sudoku-board/current-card')
  assert.equal(resCard.json.source, 'state', 'analyze sync writes current-card (not just latest)')
  assert.equal(T.parseSpec(JSON.stringify(resCard.json.card)).state.stateId, snapshot.stateId, 'analyze snapshot becomes current-card 1:1')
  assert.notEqual(resCard.json.updatedAt, cardBeforeTag.updatedAt, 'tag sync bumps current-card.updatedAt (auto-follow trigger)')
  assert.equal(resCard.json.card.values.r5c1, 4, 'analyze-synced current-card keeps user fills')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'sidebar.json'), 'utf8')).state.stateId, snapshot.stateId, 'analyze sync mirrors sidebar.json')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'live.json'), 'utf8')).state.stateId, snapshot.stateId, 'analyze sync mirrors live.json')
}
{
  // hint sync: put the seed back first, then a hint snapshot must become current-card
  await postTo('/sudoku-board/current-card', { card: seedCard })
  await new Promise((resolve) => setTimeout(resolve, 5))
  const beforeHint = await get('/sudoku-board/current-card')
  const hintSync = await post({ purpose: 'hint', stateId: hintSnap.stateId, snapshot: hintSnap })
  assert.equal(hintSync.status, 200, 'hint sync save: ' + JSON.stringify(hintSync.json))
  assert.equal(hintSync.json.synced, true, 'hint snapshot reports synced:true')
  resCard = await get('/sudoku-board/current-card')
  assert.equal(resCard.json.source, 'state', 'hint sync writes current-card (not just latest)')
  assert.equal(T.parseSpec(JSON.stringify(resCard.json.card)).state.stateId, hintSnap.stateId, 'hint snapshot becomes current-card 1:1')
  assert.notEqual(resCard.json.updatedAt, beforeHint.json.updatedAt, 'hint sync bumps current-card.updatedAt')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'sidebar.json'), 'utf8')).state.stateId, hintSnap.stateId, 'hint sync mirrors sidebar.json')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'live.json'), 'utf8')).state.stateId, hintSnap.stateId, 'hint sync mirrors live.json')
}
{
  // record sync: re-write seed, then the record snapshot becomes current-card + mirrors
  await postTo('/sudoku-board/current-card', { card: seedCard })
  await new Promise((resolve) => setTimeout(resolve, 5))
  const beforeRecord = await get('/sudoku-board/current-card')
  const recSnap = T.makeSnapshot(base, editor, display, 'record')
  assert.equal(recSnap.stateId, snapshot.stateId, 'same marks → same stateId under the record ref')
  const recSync = await post({ purpose: 'record', stateId: recSnap.stateId, snapshot: recSnap })
  assert.equal(recSync.status, 200, 'record sync save: ' + JSON.stringify(recSync.json))
  assert.equal(recSync.json.synced, true, 'record snapshot reports synced:true')
  resCard = await get('/sudoku-board/current-card')
  assert.equal(resCard.json.source, 'state', 'record sync writes current-card (not just latest)')
  assert.equal(T.parseSpec(JSON.stringify(resCard.json.card)).state.stateId, snapshot.stateId, 'record snapshot becomes current-card 1:1')
  assert.notEqual(resCard.json.updatedAt, beforeRecord.json.updatedAt, 'record sync bumps current-card.updatedAt (auto-follow trigger)')
  assert.equal(resCard.json.card.values.r5c1, 4, 'record-synced current-card keeps user fills')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'sidebar.json'), 'utf8')).state.stateId, snapshot.stateId, 'record sync mirrors sidebar.json')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmpDir, 'live.json'), 'utf8')).state.stateId, snapshot.stateId, 'record sync mirrors live.json')
}
// put the seed card back as current-card for the remaining checks
await postTo('/sudoku-board/current-card', { card: seedCard })
resCard = await get('/sudoku-board/current-card')
assert.equal(resCard.json.card.values.r7c1, 1)
upCard = await postTo('/sudoku-board/current-card', { card: 'nope' })
assert.equal(upCard.status, 400)
upCard = await postTo('/sudoku-board/current-card', { card: seedCard }, { origin: 'http://evil.example' })
assert.equal(upCard.status, 403)

// 7) sidebar live-state POST + tool action + status/health
const liveSnapshot = T.makeSnapshot(base, editor, display, 'live')
assert.equal(liveSnapshot.purpose, 'live')
let sb = await postTo('/sudoku-board/sidebar', { sessionId: 'sess-1', at: Date.now(), state: liveSnapshot })
assert.equal(sb.status, 200)
assert.equal(sb.json.ok, true)
assert.equal(sb.json.stateId, liveSnapshot.stateId)
assert.ok(fs.existsSync(path.join(tmpDir, 'sidebar.json')), 'latest sidebar.json written')
assert.ok(fs.existsSync(path.join(tmpDir, 'sidebar-sess-1.json')), 'per-session sidebar file written')
const sbStored = JSON.parse(fs.readFileSync(path.join(tmpDir, 'sidebar-sess-1.json'), 'utf8'))
assert.equal(sbStored.sessionId, 'sess-1')
assert.equal(sbStored.state.values.r5c1, 4)
let sbOut = JSON.parse(await tools[0].execute({ action: 'sidebar' }, { agent: { session: { id: 'sess-1' } } }))
assert.equal(sbOut.ok, true)
assert.equal(sbOut.source, 'sidebar')
assert.equal(sbOut.state.stateId, liveSnapshot.stateId)
assert.equal(sbOut.state.values.r5c1, 4)
assert.deepEqual(sbOut.state.candidates.r1c1, [2])
assert.equal(sbOut.state.purpose, 'live')
// alias live; another session falls back to the latest sidebar.json
sbOut = JSON.parse(await tools[0].execute({ action: 'live' }, { agent: { session: { id: 'other-session' } } }))
assert.equal(sbOut.ok, true)
assert.equal(sbOut.sessionId, 'sess-1')
assert.equal(sbOut.state.values.r5c1, 4)
sb = await postTo('/sudoku-board/sidebar', { sessionId: 'sess-1', state: Object.assign({}, liveSnapshot, { purpose: 'hint' }) })
assert.equal(sb.status, 400)
assert.match(sb.json.error, /purpose/)
sb = await postTo('/sudoku-board/sidebar', { sessionId: 'sess-1', state: Object.assign({}, liveSnapshot, { valuesText: 'short' }) })
assert.equal(sb.status, 400)
assert.match(sb.json.error, /valuesText/)
sb = await postTo('/sudoku-board/sidebar', { sessionId: 'sess-1', state: liveSnapshot }, { origin: 'http://evil.example' })
assert.equal(sb.status, 403)
out = JSON.parse(await tools[0].execute({ action: 'status' }))
assert.equal(out.sidebar.present, true)
assert.equal(out.sidebar.stateId, liveSnapshot.stateId)
assert.equal(out.currentCardSource, 'state')

// 6) health route
const hreq = Readable.from([])
hreq.method = 'GET'
hreq.url = '/sudoku-board/health'
hreq.headers = { host: '127.0.0.1:3082' }
let hbody = ''
const hres = { writeHead() { return hres }, end(chunk) { hbody = String(chunk || ''); return hres } }
await handler(hreq, hres)
const health = JSON.parse(hbody)
assert.equal(health.ok, true)
assert.equal(health.snapshots, 2)
assert.equal(health.historyLines, 6, 'analyze + hint + record sync above appended three history lines')
assert.equal(health.currentCardSource, 'state')
assert.equal(health.sidebar.present, true)
assert.equal(health.sidebar.stateId, liveSnapshot.stateId)


// 7) tag-with-cells + multi-marking storage architecture
{
  // Re-save an existing state with a multi-selection baked into the tag snapshot.
  const tagCells = ['r2c1', 'r2c2']
  const tagged = Object.assign({}, hintSnap, { selection: tagCells })
  const saveTagged = await post({ purpose: 'hint', stateId: hintSnap.stateId, snapshot: tagged })
  assert.equal(saveTagged.status, 200, 'tagged snapshot saved')
  const storedTagged = JSON.parse(fs.readFileSync(path.join(tmpDir, 'snapshots', hintSnap.stateId + '.json'), 'utf8'))
  assert.deepEqual(storedTagged.selection, tagCells, 'snapshot persists multi-selected cells')
  const histLines = fs.readFileSync(path.join(tmpDir, 'history.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  const taggedHistory = histLines.filter((entry) => entry.stateId === hintSnap.stateId).pop()
  assert.deepEqual(taggedHistory.cells, tagCells, 'history entry records the tag cells (no full board body)')
  assert.ok(!('values' in taggedHistory) && !('candidates' in taggedHistory), 'history stays a compact index')
  // reference action: a tag with cells resolves board from the snapshot + cells from the tag (no reference file needed)
  const refByTag = JSON.parse(await tools[0].execute({ action: 'reference', id: '@MaEw#' + hintSnap.stateId + ':hint[r2c1,r2c2]' }, { agent: { session: { id: 'sess-1' } } }))
  assert.equal(refByTag.ok, true)
  assert.equal(refByTag.source, 'snapshot')
  assert.equal(refByTag.stateId, hintSnap.stateId)
  assert.deepEqual(refByTag.selection, tagCells, 'selection parsed from the tag cells')
  assert.equal(refByTag.state.stateId, hintSnap.stateId, 'board state comes from the key snapshot')
  // pointer reference: a full-state reference identical to a key state is stored without a state body
  const refSave = await postTo('/sudoku-board/reference', { stateId: hintSnap.stateId, puzzle: 'MaEw', selection: ['r1c2', 'r1c3'], state: storedTagged, sessionId: 'sess-1' })
  assert.equal(refSave.status, 200)
  const refFile = JSON.parse(fs.readFileSync(path.join(tmpDir, 'references', hintSnap.stateId + '.json'), 'utf8'))
  assert.equal(refFile.state, undefined, 'identical key board is not duplicated inside the reference file')
  assert.equal(refFile.stateRef, 'snapshots/' + hintSnap.stateId + '.json', 'reference points at the key state')
  assert.deepEqual(refFile.selection, ['r1c2', 'r1c3'])
  const refRead = JSON.parse(await tools[0].execute({ action: 'reference', id: hintSnap.stateId }, { agent: { session: { id: 'sess-1' } } }))
  assert.equal(refRead.ok, true)
  assert.equal(refRead.state.stateId, hintSnap.stateId, 'pointer reference resolves its state from snapshots/**')
  assert.deepEqual(refRead.selection, ['r1c2', 'r1c3'], 'pointer reference keeps its selection')
  const refByQuote = JSON.parse(await tools[0].execute({ action: 'reference', id: '[r2c1,r2c2@MaEw#' + hintSnap.stateId + ']' }, { agent: { session: { id: 'sess-1' } } }))
  assert.deepEqual(refByQuote.selection, tagCells, 'cells in a [cells@Puzzle#stateId] quote override the saved reference selection')
  // stale same-stateId reference vs current key snapshot: tag/quote/bare resolution
  {
    const snapColor = Object.assign({}, storedTagged, { candColors: { r9c9: { '1': 'green' } } })
    await post({ purpose: 'hint', stateId: hintSnap.stateId, snapshot: snapColor })
    await postTo('/sudoku-board/reference', { stateId: hintSnap.stateId, puzzle: 'MaEw', selection: ['r1c1'], state: Object.assign({}, snapColor, { candColors: { r9c9: { '1': 'red' } } }), sessionId: 'sess-1' })
    const staleTag = JSON.parse(await tools[0].execute({ action: 'reference', id: '@MaEw#' + hintSnap.stateId + ':hint[r2c1,r2c2]' }, { agent: { session: { id: 'sess-1' } } }))
    assert.equal(staleTag.ok, true)
    assert.equal(staleTag.source, 'snapshot', 'tag-with-cells resolves the board from the key snapshot, not a stale same-stateId reference')
    assert.equal(staleTag.state.candColors.r9c9['1'], 'green', 'tag/block state carries the current snapshot annotations (green), not the stale reference annotations (red)')
    assert.deepEqual(staleTag.selection, ['r2c1', 'r2c2'], 'tag cells are the selection regardless of source')
    const stalePlain = JSON.parse(await tools[0].execute({ action: 'reference', id: hintSnap.stateId }, { agent: { session: { id: 'sess-1' } } }))
    assert.equal(stalePlain.source, 'snapshot', 'bare stateId also resolves the key snapshot first for the board')
    assert.equal(stalePlain.state.candColors.r9c9['1'], 'green', 'bare stateId board = key snapshot annotations')
    assert.deepEqual(stalePlain.selection, ['r1c1'], 'bare stateId keeps the explicit reference selection (fallback to snapshot.selection only when none)')
    const staleQuote = JSON.parse(await tools[0].execute({ action: 'reference', id: '[r2c1,r2c2@MaEw#' + hintSnap.stateId + ']' }, { agent: { session: { id: 'sess-1' } } }))
    assert.equal(staleQuote.source, 'reference', 'legacy [cells@Puzzle#stateId] quote still prefers its selection reference')
    assert.equal(staleQuote.state.candColors.r9c9['1'], 'red', 'legacy quote uses the selection-time reference annotations')
    assert.deepEqual(staleQuote.selection, ['r2c1', 'r2c2'], 'legacy quote cells still override the saved reference selection')
    // restore the snapshot annotations for the following apply check
    await post({ purpose: 'hint', stateId: hintSnap.stateId, snapshot: storedTagged })
  }
  // apply with a tag-with-cells base: selection is parsed from the tag and carried into the new reference
  const applied = JSON.parse(await tools[0].execute({ action: 'apply', base: '@MaEw#' + hintSnap.stateId + ':hint[r2c1,r2c2]', ops: [{ op: 'candidate', cell: 'r9c9', digit: 7, on: true }] }, { agent: { session: { id: 'sess-1' } } }))
  assert.equal(applied.ok, true, 'apply with a tag-with-cells base: ' + JSON.stringify(applied.errors || []))
  assert.equal(applied.changed, true)
  assert.equal(applied.baseStateId, hintSnap.stateId, 'base stateId resolved from the tag')
  const newRef = JSON.parse(fs.readFileSync(path.join(tmpDir, 'references', applied.stateId + '.json'), 'utf8'))
  assert.deepEqual(newRef.selection, tagCells, 'new vibe reference carries the tag cell selection')
  // 假设/试数 record layer passthrough: snapshot → snapshot/current-card/sidebar/apply
  {
    const seedMefr = JSON.parse(fs.readFileSync(path.join(pluginDir, 'seed', 'Mefr.json'), 'utf8'))
    const aBase = T.parseSpec(JSON.stringify(seedMefr))
    let aEd = T.createEditorState(aBase)
    aEd = T.applyAssumptionAction(aEd, { type: 'assumeFill', cell: 'r1c2', digit: 6 }).editor
    aEd = T.applyAssumptionAction(aEd, { type: 'assumeFill', cell: 'r1c3', digit: 2 }).editor
    aEd = T.applyAssumptionAction(aEd, { type: 'assumeRollback' }).editor
    assert.equal(T.activeAssumptionTrial(aEd), null, 'trial rolled back before saving')
    assert.equal(T.makeSnapshot(aBase, aEd, T.editorToModel(aBase, aEd), 'record').assumptions[0].status, 'undone')
    const aModel = T.editorToModel(aBase, aEd)
    const aSnap = T.makeSnapshot(aBase, aEd, aModel, 'record')
    const aPost = await post({ purpose: 'record', stateId: aSnap.stateId, snapshot: aSnap })
    assert.equal(aPost.status, 200, 'assumption snapshot saved: ' + JSON.stringify(aPost.json))
    assert.equal(aSnap.stateId, aBase.state.stateId, 'rolled-back trial keeps the base stateId')
    assert.equal(aSnap.edited, true, 'record-only edit sets edited=true')
    assert.equal(aSnap.assumptions.length, 1)
    assert.equal(aSnap.assumptions[0].status, 'undone')
    assert.equal(aSnap.assumptions[0].outcome, 'manual')
    assert.deepEqual(aSnap.assumptions[0].steps.map((s) => s.op), ['assume', 'fill', 'rollback'], 'fill + rollback both recorded (not cancelled)')
    const aSnapOut = JSON.parse(await tools[0].execute({ action: 'snapshot', id: aSnap.stateId }, { agent: { session: { id: 'sess-1' } } }))
    assert.equal(aSnapOut.ok, true)
    assert.equal(aSnapOut.snapshot.assumptions.length, 1, 'snapshot route returns the assumptions record')
    assert.equal(aSnapOut.snapshot.assumptions[0].steps.length, 3)
    const aRefOut = JSON.parse(await tools[0].execute({ action: 'reference', id: '@Mefr#' + aSnap.stateId + ':record' }, { agent: { session: { id: 'sess-1' } } }))
    assert.equal(aRefOut.ok, true)
    assert.equal(aRefOut.state.assumptions.length, 1, 'reference/tag state carries the assumptions record')
    assert.equal(T.parseSpec(JSON.stringify({ ...aSnap, id: 'Mefr', givens: seedMefr.givens, variant: 'classic' })).assumptions.length, 1, 'snapshot→card spec → parseSpec keeps assumptions')
    const aLive = T.makeSnapshot(aBase, aEd, aModel, 'live')
    const aSb = await postTo('/sudoku-board/sidebar', { sessionId: 'sess-1', at: Date.now(), state: aLive })
    assert.equal(aSb.status, 200)
    const aSide = JSON.parse(await tools[0].execute({ action: 'sidebar' }, { agent: { session: { id: 'sess-1' } } }))
    assert.equal(aSide.ok, true)
    assert.equal(aSide.state.assumptions.length, 1, 'sidebar live state keeps assumptions')
    const aApplied = JSON.parse(await tools[0].execute({ action: 'apply', base: '@Mefr#' + aSnap.stateId + ':record', ops: [{ op: 'color', cells: ['r9c9'], color: 'green' }] }, { agent: { session: { id: 'sess-1' } } }))
    assert.equal(aApplied.ok, true, 'apply on a base carrying assumptions: ' + JSON.stringify(aApplied.errors || []))
    assert.equal(aApplied.changed, true)
    assert.equal(aApplied.card.assumptions.length, 1, 'apply card keeps the assumptions record')
    assert.equal(aApplied.card.assumptions[0].steps.length, 3)
    const aCardFile = JSON.parse(fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8'))
    assert.equal(aCardFile.card.assumptions.length, 1, 'current-card.json after apply keeps assumptions')
  }

  // cleanup action: bounded store report (small state dir stays intact)
  const clean = JSON.parse(await tools[0].execute({ action: 'cleanup', dryRun: 'true' }, { agent: { session: { id: 'sess-1' } } }))
  assert.equal(clean.ok, true)
  assert.equal(clean.dryRun, true)
  assert.deepEqual(Object.keys(clean.limits).sort(), ['fastLog', 'history', 'references', 'sessionFiles', 'snapshots', 'vibeLog'], 'cleanup reports the store limits')
  assert.equal(clean.history.after, clean.history.before, 'small history untouched')
  assert.ok(clean.snapshots.kept.includes(hintSnap.stateId), 'tagged key state kept')
  const statusAfter = JSON.parse(await tools[0].execute({ action: 'status' }))
  assert.equal(statusAfter.storeLimits.snapshots, 40, 'status exposes store limits')
  assert.ok(statusAfter.referencesCount >= 2, 'status reports reference count')
}

fs.rmSync(tmpDir, { recursive: true, force: true })
console.log('sudoku-board host: snapshot route, state dir, tool, guide, validation, tag-cells/store OK')
