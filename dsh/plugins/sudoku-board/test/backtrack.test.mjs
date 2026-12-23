/**
 * Host tests for the "回溯" (backtrack) feature.
 * - validates saved record/analyze/hint snapshots for errors (duplicates, stale candidates,
 *   non-canonical borders, colour groups crossing regions, clue conflicts);
 * - auto-selects the most recent error-free tag snapshot and restores current-card + sidebar;
 * - explicit id restore / dryRun / no-error-free paths.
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
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-backtrack-'))
process.env.SUDOKU_BOARD_STATE_DIR = tmpDir
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ---- real Client module for card → state hash checks ----------------------
const source = fs.readFileSync(path.join(pluginDir, 'client.js'), 'utf8')
let definition = null
vm.runInNewContext(source, { window: { __ModuleLoader__: { load(def) { definition = def } } }, console })
const mod = definition.factory((name) => {
  if (name === 'react') return { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
  if (name === 'react-dom') return { createPortal: (children) => children }
  throw new Error('unexpected require: ' + name)
})
const T = mod.__test
const fixture = JSON.parse(fs.readFileSync(path.join(pluginDir, 'test', 'fixtures', 'base-12.json'), 'utf8'))

function paletteFromSnapshot(snapshot) {
  const labels = String(snapshot.fills || '').replace(/[\/\n]/g, '')
  const palette = {}
  for (let index = 0; index < Math.min(81, labels.length); index += 1) {
    const label = labels[index]
    if (!label || label === '.') continue
    const cell = 'r' + String(Math.floor(index / 9) + 1) + 'c' + String((index % 9) + 1)
    const color = snapshot.colors && snapshot.colors[cell]
    if (!palette[label] && typeof color === 'string' && color !== '') palette[label] = color
  }
  return palette
}
function cardFromSnapshot(snapshot) {
  return {
    id: snapshot.puzzle || 'MaEw',
    title: snapshot.title || 'MaEw · 当前盘面',
    subtitle: snapshot.subtitle || '',
    clues: snapshot.clues,
    values: snapshot.values,
    candidates: snapshot.candidates,
    fills: snapshot.fills,
    palette: paletteFromSnapshot(snapshot),
    borders: (snapshot.borders || []).join(' '),
    borderColor: snapshot.borderColor || '#b23a30',
  }
}
const parsedFixture = T.parseSpec(JSON.stringify(cardFromSnapshot(fixture)))
assert.equal(parsedFixture.state.stateId, '7678caad', 'fixture card round-trips to the saved stateId')
assert.equal(parsedFixture.values.size, 12)
assert.equal(parsedFixture.candidates.size, 28)
assert.equal(parsedFixture.borders.size, 24)

// ---- Host half -------------------------------------------------------------
const host = await import('../index.js')
const routes = []
const tools = []
const guides = []
const effects = []
const ctx = {
  effect(fn) { const dispose = fn(); effects.push(dispose) },
  webServer: { register(options) { routes.push(options); return () => {} } },
  inject(names, cb) { cb({ effect(fn) { effects.push(fn()) }, systemPrompt: { section(section) { guides.push(section); return () => {} } } }) },
  tools: { register(tool) { tools.push(tool); return () => {} } },
  commands: { register() { return () => {} } },
  on() { return () => {} },
}
host.apply(ctx)
assert.equal(tools.length, 2)
assert.equal(tools[0].name, 'sudoku_board')
const tool = tools[0]
const handler = routes[0].handler
assert.match(tool.description, /backtrack/)
assert.match(tool.description, /error-free/)
assert.match(guides[0].text(), /回溯/)
assert.match(guides[0].text(), /回到之前没错误的盘面/)
assert.match(guides[0].text(), /action":"backtrack"/)
assert.match(guides[0].text(), /dryRun/)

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
const post = (body, headers) => request('POST', '/sudoku-board/snapshot', body, headers)
const postTo = (url, body, headers) => request('POST', url, body, headers)
const get = (url) => request('GET', url)

function snapshotFor(stateId, purpose, mutate) {
  const snapshot = JSON.parse(JSON.stringify(fixture))
  snapshot.stateId = stateId
  snapshot.tag = '@MaEw#' + stateId
  snapshot.ref = '@MaEw#' + stateId + ':' + purpose
  snapshot.purpose = purpose
  snapshot.purposes = [purpose]
  delete snapshot.receivedAt
  if (mutate) mutate(snapshot)
  return snapshot
}
async function save(snapshot, purpose) {
  const res = await post({ purpose: purpose || snapshot.purpose, stateId: snapshot.stateId, snapshot })
  assert.equal(res.status, 200, 'save snapshot ' + snapshot.stateId + ': ' + JSON.stringify(res.json))
  assert.equal(res.json.ok, true)
  return res.json
}
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(tmpDir, file), 'utf8'))
const currentCard = () => readJson('current-card.json').card
const sidebarFile = () => readJson('sidebar.json')
const run = async (args, sessionId) => JSON.parse(await tool.execute(args, { agent: { session: { id: sessionId || 'sess-backtrack' } } }))

// 1) only a good snapshot (real fixture, real stateId) → auto backtrack restores it
await save(snapshotFor('7678caad', 'record'), 'record')
assert.equal(fs.readFileSync(path.join(tmpDir, 'history.jsonl'), 'utf8').trim().split('\n').length, 1)
// 2026-12-23: 记录 = 同步当前盘 — a record POST writes current-card + sidebar/live mirrors.
// Assert that, then clear the mirrors so the dryRun/restore checks below still start clean.
assert.equal(fs.existsSync(path.join(tmpDir, 'current-card.json')), true, 'record sync writes current-card')
assert.equal(currentCard().candidates.r1c1.join(','), '5,7,9', 'record sync writes the recorded board into current-card')
assert.equal(sidebarFile().state.stateId, '7678caad', 'record sync writes sidebar.json')
for (const file of ['current-card.json', 'sidebar.json', 'live.json', 'sidebar-sidebar.json', 'live-sidebar.json', 'sidebar-sess-backtrack.json', 'live-sess-backtrack.json']) fs.rmSync(path.join(tmpDir, file), { force: true })

let out = await run({ action: 'status' })
assert.equal(out.ok, true)
assert.equal(out.snapshots, 1)
assert.equal(out.lastBacktrack, null)

// dryRun selects but writes nothing
out = await run({ action: 'backtrack', dryRun: 'true' })
assert.equal(out.ok, true)
assert.equal(out.dryRun, true)
assert.equal(out.restored.stateId, '7678caad')
assert.equal(out.restored.ref, '@MaEw#7678caad:record')
assert.equal(out.restored.purpose, 'record')
assert.equal(out.restored.filled, 12)
assert.equal(out.restored.candidateCells, 28)
assert.equal(out.restored.borders, 24)
assert.deepEqual(out.skipped, [])
assert.equal(fs.existsSync(path.join(tmpDir, 'current-card.json')), false, 'dryRun must not write current-card')
assert.equal(fs.existsSync(path.join(tmpDir, 'sidebar.json')), false, 'dryRun must not write sidebar')

// actual restore
out = await run({ action: 'backtrack' })
assert.equal(out.ok, true)
assert.equal(out.dryRun, false)
assert.equal(out.restored.stateId, '7678caad')
assert.equal(out.previous, null)
assert.equal(out.skipped.length, 0)
assert.match(out.note, /刷新/)
assert.equal(fs.existsSync(path.join(tmpDir, 'backtrack.json')), true)
const card = currentCard()
const parsedCard = T.parseSpec(JSON.stringify(card))
assert.equal(parsedCard.state.stateId, '7678caad', 'restored card parses back to the same hash')
assert.equal(parsedCard.values.size, 12)
assert.equal(parsedCard.candidates.size, 28)
assert.equal(parsedCard.borders.size, 24)
assert.equal(card.candidates.r1c1.join(','), '5,7,9')
assert.equal(card.subtitle, fixture.subtitle)
const live = sidebarFile()
assert.equal(live.sessionId, 'sess-backtrack')
assert.equal(live.state.purpose, 'live')
assert.equal(live.state.stateId, '7678caad')
assert.equal(live.state.originalTag, '@MaEw#7678caad')
assert.equal(live.state.edited, false)
assert.equal(live.state.values.r7c1, 1)
assert.equal(Object.keys(live.state.candidates).length, 28)
assert.equal(live.state.valuesText.length, 81)
assert.equal(Object.keys(live.state.colorGroups).length, 6)
assert.ok(fs.existsSync(path.join(tmpDir, 'sidebar-sess-backtrack.json')), 'per-session sidebar state written')
const sb = await run({ action: 'sidebar' }, 'sess-backtrack')
assert.equal(sb.ok, true)
assert.equal(sb.state.stateId, '7678caad')
assert.equal(Object.keys(sb.state.candidates).length, 28)
assert.equal(fs.readFileSync(path.join(tmpDir, 'history.jsonl'), 'utf8').trim().split('\n').length, 1, 'backtrack does not append tag history')
out = await run({ action: 'status' })
assert.equal(out.lastBacktrack.stateId, '7678caad')
assert.equal(out.currentCardSource, 'state')

// 2) newer broken snapshots are skipped; newest error-free remains 7678caad
await sleep(5)
const badCases = [
  { id: 'badd0001', purpose: 'record', mutate: (s) => { s.values.r2c3 = 2 }, expect: /列 3 重复数字 2/ },
  { id: 'badd0002', purpose: 'analyze', mutate: (s) => { s.colors.r1c3 = 'green'; s.colorGroups.green.push('r1c3') }, expect: /跨区域/ },
  { id: 'badd0003', purpose: 'hint', mutate: (s) => { s.candidates.r1c1 = [1, 5, 7, 9] }, expect: /失效候选 r1c1: 1/ },
  { id: 'badd0004', purpose: 'record', mutate: (s) => { s.borders.push('r1c1|r1c2') }, expect: /非规范边界 r1c1\|r1c2/ },
  { id: 'badd0005', purpose: 'analyze', mutate: (s) => { s.values.r1c3 = 4 }, expect: /主提示不符: top 3 提示 3/ },
]
for (const item of badCases) {
  await save(snapshotFor(item.id, item.purpose, item.mutate), item.purpose)
  await sleep(3)
}
out = await run({ action: 'backtrack', dryRun: 'true' })
assert.equal(out.ok, true)
assert.equal(out.restored.stateId, '7678caad', 'skips every newer broken snapshot')
assert.equal(out.skipped.length, 5)
assert.equal(out.scanned, 6)
for (const item of badCases) {
  const skipped = out.skipped.find((entry) => entry.stateId === item.id)
  assert.ok(skipped, 'skipped ' + item.id)
  assert.ok(skipped.errors.some((message) => item.expect.test(message)), item.id + ' error should include ' + item.expect + '; got ' + JSON.stringify(skipped.errors))
}
out = await run({ action: 'backtrack' })
assert.equal(out.ok, true)
assert.equal(out.restored.stateId, '7678caad')
assert.equal(out.skipped.length, 5)
assert.equal(currentCard().candidates.r1c1.join(','), '5,7,9')

// explicit broken tag refused, current card untouched
const beforeBad = fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8')
out = await run({ action: 'backtrack', id: '@MaEw#badd0001:record' })
assert.equal(out.ok, false)
assert.match(out.error, /has errors/)
assert.match(out.errors.join(' '), /重复/)
assert.equal(fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8'), beforeBad)

// 3) a newer error-free snapshot wins (real hash computed via the Client)
const good2 = snapshotFor('placeholder', 'record', (s) => { s.candidates.r1c1 = [5, 7] })
const good2Snap = snapshotFor('placeholder', 'record', (s) => { s.candidates.r1c1 = [5, 7] })
const good2Parsed = T.parseSpec(JSON.stringify(cardFromSnapshot(good2Snap)))
assert.notEqual(good2Parsed.state.stateId, '7678caad')
const good2Id = good2Parsed.state.stateId
good2.stateId = good2Id
good2.tag = '@MaEw#' + good2Id
good2.ref = '@MaEw#' + good2Id + ':record'
await save(good2, 'record')
out = await run({ action: 'backtrack' })
assert.equal(out.ok, true)
assert.equal(out.restored.stateId, good2Id)
assert.equal(out.skipped.length, 0, 'newest snapshot itself is error-free')
assert.equal(currentCard().candidates.r1c1.join(','), '5,7')
assert.equal(T.parseSpec(JSON.stringify(currentCard())).state.stateId, good2Id)

// explicit older good tag still restores it, ignoring newer snapshots
out = await run({ action: 'backtrack', id: '@MaEw#7678caad:record' })
assert.equal(out.ok, true)
assert.equal(out.restored.stateId, '7678caad')
assert.equal(currentCard().candidates.r1c1.join(','), '5,7,9')
assert.equal(T.parseSpec(JSON.stringify(currentCard())).state.stateId, '7678caad')
assert.equal(readJson('backtrack.json').stateId, '7678caad')
assert.equal(readJson('backtrack.json').previous.stateId, good2Id)
assert.equal(sidebarFile().state.stateId, '7678caad')

// 4) HTTP route mirrors the tool action (dryRun + same-origin)
let res = await postTo('/sudoku-board/backtrack', { dryRun: true })
assert.equal(res.status, 200)
assert.equal(res.json.ok, true)
assert.equal(res.json.restored.stateId, good2Id, 'newest good snapshot is good2')
res = await postTo('/sudoku-board/backtrack', { dryRun: true }, { origin: 'http://evil.example' })
assert.equal(res.status, 403)

// 5) when no error-free snapshot exists → ok:false and nothing overwritten
const beforeFailure = fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8')
for (const file of fs.readdirSync(path.join(tmpDir, 'snapshots'))) {
  if (file === '7678caad.json' || file === good2Id + '.json') fs.rmSync(path.join(tmpDir, 'snapshots', file))
}
out = await run({ action: 'backtrack' })
assert.equal(out.ok, false)
assert.match(out.error, /no error-free snapshot found/)
assert.equal(out.skipped.length, 5)
assert.equal(fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8'), beforeFailure, 'failed backtrack leaves current-card untouched')

// 6) no tag snapshots at all → clear error
fs.rmSync(path.join(tmpDir, 'snapshots'), { recursive: true, force: true })
fs.rmSync(path.join(tmpDir, 'history.jsonl'), { force: true })
out = await run({ action: 'backtrack' })
assert.equal(out.ok, false)
assert.match(out.error, /no record\/analyze\/hint snapshots found/)

fs.rmSync(tmpDir, { recursive: true, force: true })
console.log('sudoku-board host: backtrack validation / selection / restore / dryRun / route OK')
