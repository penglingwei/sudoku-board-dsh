/**
 * P3 Host sync tests: atomic/deduped writes + single live channel, conditional GET
 * (ETag / 304 / tiny `?since=`), idle cleanup (deferred, flushable), and the new
 * read-only GET /sidebar route. Uses a temp SUDOKU_BOARD_STATE_DIR; never touches
 * ~/.dsh/state.
 */
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { Readable } from 'node:stream'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const pluginDir = fileURLToPath(new URL('../', import.meta.url))
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-host-sync-'))
process.env.SUDOKU_BOARD_STATE_DIR = tmpDir

// ---- real Client snapshot fixture (same minimal vm loader as host.test) ------------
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
function buildState(fills) {
  let editor = T.createEditorState(base)
  for (const [cell, digit] of fills) editor = T.applyEditorAction(editor, { type: 'fill', cell, digit })
  const display = T.editorToModel(base, editor)
  return { editor, display }
}
const built = buildState([['r5c1', 4], ['r5c2', 2]])
const snapshot = T.makeSnapshot(base, built.editor, built.display, 'record')
const liveState = T.makeSnapshot(base, built.editor, built.display, 'live')
const liveState2 = T.makeSnapshot(base, buildState([['r5c1', 4], ['r5c2', 2], ['r5c3', 6]]).editor, T.editorToModel(base, buildState([['r5c1', 4], ['r5c2', 2], ['r5c3', 6]]).editor), 'live')
assert.equal(liveState.purpose, 'live')
assert.notEqual(liveState.stateId, liveState2.stateId)

// ---- Host half --------------------------------------------------------------------
const host = await import('../index.js')
assert.equal(typeof host.hostRuntimeStats, 'function', 'exports hostRuntimeStats')
assert.equal(typeof host.resetHostRuntimeStats, 'function', 'exports resetHostRuntimeStats')
assert.equal(typeof host.flushScheduledCleanup, 'function', 'exports flushScheduledCleanup')
assert.equal(host.HOST_IDLE_CLEANUP_MS, 1500, 'idle cleanup delay exported (>= 1s)')
const routes = []
const tools = []
const guides = []
const ctx = {
  effect(fn) { const dispose = fn(); return dispose },
  webServer: { register(options) { routes.push(options); return () => {} } },
  inject(names, cb) { cb({ effect(fn) { fn() }, systemPrompt: { section(section) { guides.push(section); return () => {} } } }) },
  tools: { register(tool) { tools.push(tool); return () => {} } },
  commands: { register() { return () => {} } },
  on() { return () => {} },
}
host.apply(ctx)
assert.equal(routes.length, 1)
assert.equal(tools[0].name, 'sudoku_board')
const handler = routes[0].handler
const roughTool = tools[0]

// plugin load cleanup runs immediately (not deferred)
assert.equal(host.hostRuntimeStats().cleanupRuns, 1, 'plugin load cleanup ran immediately once')
assert.equal(host.hostRuntimeStats().cleanupScheduled, 0, 'plugin load cleanup was not scheduled as idle work')
host.resetHostRuntimeStats()

async function request(method, url, body, headers = {}) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  const req = Readable.from(chunks)
  req.method = method
  req.url = url
  req.headers = Object.assign({ origin: 'http://127.0.0.1:3082', host: '127.0.0.1:3082', 'content-type': 'application/json' }, headers)
  const out = { status: 0, headers: {}, text: '' }
  const res = {
    writeHead(status, hdrs) { out.status = status; out.headers = hdrs || {}; return res },
    end(chunk) { out.text = chunk === undefined ? '' : String(chunk); return res },
  }
  await handler(req, res)
  let json = null
  try { json = out.text ? JSON.parse(out.text) : null } catch { json = null }
  return { status: out.status, headers: out.headers, text: out.text, bytes: Buffer.byteLength(out.text), json }
}
const post = (url, body, headers) => request('POST', url, body, headers)
const get = (url, headers) => request('GET', url, undefined, headers)
const listTmpFiles = () => fs.readdirSync(tmpDir)
function jsonFilesUnder(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...jsonFilesUnder(full))
    else if (/\.json$/.test(entry.name)) out.push(full)
  }
  return out
}

// =====================================================================================
// 1) Snapshot POST: tag sync writes current-card + mirrors through the batch writer;
//    automatic cleanup is deferred (no cleanup on the request path).
// =====================================================================================
let res = await post('/sudoku-board/snapshot', { purpose: 'record', stateId: snapshot.stateId, snapshot })
assert.equal(res.status, 200)
assert.equal(res.json.ok, true)
assert.equal(res.json.synced, true, 'tag snapshot syncs current-card')
assert.equal(res.json.stateId, snapshot.stateId)
{
  const st = host.hostRuntimeStats()
  assert.equal(st.cleanupScheduled, 1, 'snapshot POST scheduled an idle cleanup')
  assert.equal(st.cleanupRuns, 0, 'cleanup did NOT run on the request path')
  assert.ok(st.writes >= 5, 'mirror batch wrote current-card + sidebar/live (writes=' + st.writes + ')')
  assert.ok(st.atomicWrites >= 1, 'writes are atomic renames')
}
assert.equal(fs.existsSync(path.join(tmpDir, 'current-card.json')), true)
assert.equal(fs.existsSync(path.join(tmpDir, 'sidebar.json')), true)
assert.equal(fs.existsSync(path.join(tmpDir, 'live.json')), true)
{
  const cardNow = JSON.parse(fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8'))
  assert.equal(cardNow.card.id, 'MaEw')
  assert.equal(typeof cardNow.updatedAt, 'string')
}

// =====================================================================================
// 2) Conditional GET /current-card: ETag + If-None-Match → 304; ?since → tiny; legacy
//    fields untouched on 200; changing the card invalidates the ETag.
// =====================================================================================
const full = await get('/sudoku-board/current-card')
assert.equal(full.status, 200)
assert.deepEqual(Object.keys(full.json).sort(), ['card', 'ok', 'source', 'updatedAt'], 'legacy current-card fields preserved')
assert.equal(full.json.ok, true)
assert.equal(full.json.source, 'state')
assert.match(String(full.headers.etag), /^"[0-9a-f]{16}"$/, 'strong quoted ETag header')
assert.ok(full.bytes > 500, 'full current-card body is the whole card (got ' + full.bytes + ' B)')
const etag1 = full.headers.etag
const updatedAt1 = full.json.updatedAt
{
  host.resetHostRuntimeStats()
  const notModified = await get('/sudoku-board/current-card', { 'if-none-match': etag1 })
  assert.equal(notModified.status, 304, 'matching If-None-Match → 304')
  assert.equal(notModified.text, '', '304 has an empty body')
  assert.equal(notModified.headers.etag, etag1, '304 still carries the ETag')
  assert.equal(host.hostRuntimeStats().conditionalHits, 1)
  assert.equal(host.hostRuntimeStats().writes, 0, 'conditional GET writes nothing')
  const stale = await get('/sudoku-board/current-card', { 'if-none-match': '"0000000000000000"' })
  assert.equal(stale.status, 200, 'stale If-None-Match → full 200')
  assert.equal(stale.json.card.id, 'MaEw')
  assert.equal(host.hostRuntimeStats().conditionalMisses, 1)
  const listForm = await get('/sudoku-board/current-card', { 'if-none-match': '"deadbeefdeadbeef", ' + etag1 })
  assert.equal(listForm.status, 304, 'If-None-Match list form matches → 304')
  const tiny = await get('/sudoku-board/current-card?since=' + encodeURIComponent(updatedAt1))
  assert.equal(tiny.status, 200)
  assert.deepEqual(tiny.json, { ok: true, unchanged: true, updatedAt: updatedAt1 }, '?since match → tiny unchanged body')
  assert.ok(tiny.bytes <= 100, 'tiny unchanged body is ≤100 B (got ' + tiny.bytes + ' B vs full ' + full.bytes + ' B)')
  assert.equal(tiny.headers.etag, etag1, 'tiny reply still carries the ETag')
  assert.equal(host.hostRuntimeStats().unchangedHits, 1)
  const tinyStale = await get('/sudoku-board/current-card?since=1999-01-01T00:00:00.000Z')
  assert.equal(tinyStale.status, 200)
  assert.equal(tinyStale.json.card.id, 'MaEw', '?since mismatch → full 200')
}
// POST /current-card keeps its response shape; the ETag changes with the new card
const newCard = { id: 'MefrP3', variant: 'classic', title: 'P3 card', givens: { r1c1: 5, r2c2: 3 } }
res = await post('/sudoku-board/current-card', { card: newCard })
assert.equal(res.status, 200)
assert.deepEqual(Object.keys(res.json).sort(), ['ok', 'updatedAt'], 'POST /current-card response unchanged')
{
  const after = await get('/sudoku-board/current-card', { 'if-none-match': etag1 })
  assert.equal(after.status, 200, 'old ETag no longer matches after the card changed')
  assert.equal(after.json.card.id, 'MefrP3')
  assert.notEqual(after.headers.etag, etag1, 'ETag changes with the card')
  const tinyOld = await get('/sudoku-board/current-card?since=' + encodeURIComponent(updatedAt1))
  assert.equal(tinyOld.status, 200)
  assert.equal(tinyOld.json.card.id, 'MefrP3', 'old ?since also returns the full new card')
}

// =====================================================================================
// 3) Single live channel: POST /sidebar + POST /live share persistLiveState; identical
//    repeat POSTs skip all writes (inode/mtime unchanged); changed state writes once.
// =====================================================================================
host.resetHostRuntimeStats()
res = await post('/sudoku-board/sidebar', { sessionId: 'sess-p3', at: Date.now(), state: liveState })
assert.equal(res.status, 200)
assert.equal(res.json.ok, true)
assert.equal(res.json.stateId, liveState.stateId)
const sbFile = path.join(tmpDir, 'sidebar-sess-p3.json')
const sbGlobal = path.join(tmpDir, 'sidebar.json')
const statSb1 = fs.statSync(sbFile)
const statGlobal1 = fs.statSync(sbGlobal)
const writesAfterFirst = host.hostRuntimeStats().writes
{
  const repeat = await post('/sudoku-board/sidebar', { sessionId: 'sess-p3', at: Date.now(), state: liveState })
  assert.equal(repeat.status, 200)
  assert.equal(repeat.json.ok, true)
  const st = host.hostRuntimeStats()
  assert.equal(st.writes, writesAfterFirst, 'identical /sidebar POST writes nothing')
  assert.ok(st.skippedWrites >= 1, 'identical /sidebar POST counted as skipped')
  assert.equal(fs.statSync(sbFile).ino, statSb1.ino, 'per-session sidebar file not rewritten (same inode)')
  assert.equal(fs.statSync(sbGlobal).ino, statGlobal1.ino, 'global sidebar mirror not rewritten (same inode)')
}
{
  const changed = await post('/sudoku-board/sidebar', { sessionId: 'sess-p3', at: Date.now(), state: liveState2 })
  assert.equal(changed.status, 200)
  assert.equal(changed.json.stateId, liveState2.stateId)
  assert.notEqual(fs.statSync(sbFile).ino, statSb1.ino, 'changed state rewrites the per-session file atomically (new inode)')
  assert.equal(JSON.parse(fs.readFileSync(sbFile, 'utf8')).state.stateId, liveState2.stateId)
}
// /live goes through the same channel (per-session + global mirror) and skips repeats
res = await post('/sudoku-board/live', { sessionId: 'card-p3', state: liveState })
assert.equal(res.status, 200)
assert.equal(res.json.ok, true)
const liveFile = path.join(tmpDir, 'live-card-p3.json')
const liveGlobal = path.join(tmpDir, 'live.json')
const statLive1 = fs.statSync(liveFile)
const statLiveGlobal1 = fs.statSync(liveGlobal)
{
  const w = host.hostRuntimeStats().writes
  const repeat = await post('/sudoku-board/live', { sessionId: 'card-p3', state: liveState })
  assert.equal(repeat.status, 200)
  assert.equal(host.hostRuntimeStats().writes, w, 'identical /live POST writes nothing')
  assert.equal(fs.statSync(liveFile).ino, statLive1.ino, 'live per-session file not rewritten')
  assert.equal(fs.statSync(liveGlobal).ino, statLiveGlobal1.ino, 'global live mirror not rewritten')
}

// =====================================================================================
// 4) GET /sidebar (new read-only mirror) + GET /live: legacy fields + ETag/304/tiny.
// =====================================================================================
{
  const sb = await get('/sudoku-board/sidebar?sessionId=sess-p3')
  assert.equal(sb.status, 200)
  assert.equal(sb.json.ok, true)
  assert.equal(sb.json.source, 'sidebar')
  assert.equal(sb.json.sessionId, 'sess-p3')
  assert.equal(typeof sb.json.at, 'string')
  assert.equal(typeof sb.json.ageMs, 'number')
  assert.equal(sb.json.state.stateId, liveState2.stateId)
  assert.match(String(sb.headers.etag), /^"[0-9a-f]{16}"$/)
  const sb304 = await get('/sudoku-board/sidebar?sessionId=sess-p3', { 'if-none-match': sb.headers.etag })
  assert.equal(sb304.status, 304)
  assert.equal(sb304.text, '')
  const sbTiny = await get('/sudoku-board/sidebar?sessionId=sess-p3&since=' + encodeURIComponent(sb.json.at))
  assert.deepEqual(sbTiny.json, { ok: true, unchanged: true, updatedAt: sb.json.at })
  const sbFallback = await get('/sudoku-board/sidebar?sessionId=unknown-session')
  assert.equal(sbFallback.status, 200, '/sidebar falls back to the global mirror for unknown sessions')
  assert.equal(sbFallback.json.state.stateId, liveState2.stateId)
  // unknown session falls back to the global live mirror (legacy loadLiveState behaviour)
  const missing = await get('/sudoku-board/live?sessionId=nope')
  assert.equal(missing.status, 200)
  assert.equal(missing.json.ok, true)
  assert.equal(missing.json.sessionId, 'card-p3')
  const lv = await get('/sudoku-board/live?sessionId=card-p3')
  assert.equal(lv.status, 200)
  assert.equal(lv.json.source, 'card')
  assert.equal(lv.json.sessionId, 'card-p3')
  assert.equal(lv.json.state.stateId, liveState.stateId)
  const lv304 = await get('/sudoku-board/live?sessionId=card-p3', { 'if-none-match': lv.headers.etag })
  assert.equal(lv304.status, 304)
  assert.equal(lv304.text, '')
  const lvTiny = await get('/sudoku-board/live?sessionId=card-p3&since=' + encodeURIComponent(lv.json.at))
  assert.deepEqual(lvTiny.json, { ok: true, unchanged: true, updatedAt: lv.json.at })
  // a changed live state invalidates the ETag
  await post('/sudoku-board/live', { sessionId: 'card-p3', state: liveState2 })
  const lvNew = await get('/sudoku-board/live?sessionId=card-p3', { 'if-none-match': lv.headers.etag })
  assert.equal(lvNew.status, 200, 'old live ETag no longer matches after a new state is posted')
  assert.equal(lvNew.json.state.stateId, liveState2.stateId)
}

// =====================================================================================
// 5) Atomic writes: no temp leftovers, every JSON file parses (readers never see torn
//    writes), history.jsonl lines parse.
// =====================================================================================
{
  const names = listTmpFiles()
  const leftovers = names.filter((name) => name.indexOf('.tmp-') >= 0)
  assert.deepEqual(leftovers, [], 'no atomic-write temp files left behind')
  const allJson = jsonFilesUnder(tmpDir)
  assert.ok(allJson.length >= 8, 'state dir has the expected JSON files (' + allJson.length + ')')
  for (const file of allJson) {
    assert.doesNotThrow(() => JSON.parse(fs.readFileSync(file, 'utf8')), 'valid JSON: ' + path.relative(tmpDir, file))
  }
  const histLines = fs.readFileSync(path.join(tmpDir, 'history.jsonl'), 'utf8').trim().split('\n').filter(Boolean)
  for (const line of histLines) assert.doesNotThrow(() => JSON.parse(line), 'valid history line')
}

// =====================================================================================
// 5b) Fresh Host instance (restart / another process) on the same state dir: an identical
//     /sidebar POST is a no-op on disk (content+session dedupe), no file rewritten.
// =====================================================================================
{
  const fixture = path.join(os.tmpdir(), 'sudoku-board-p3-fresh-' + String(process.pid) + '.json')
  fs.writeFileSync(fixture, JSON.stringify({ sessionId: 'sess-p3', state: liveState2 }))
  // /sidebar currently holds liveState2 for sess-p3 (from section 3); a fresh module
  // instance posts the same state and must not rewrite sidebar-sess-p3.json / sidebar.json.
  const beforePer = fs.statSync(path.join(tmpDir, 'sidebar-sess-p3.json'))
  const beforeGlobal = fs.statSync(path.join(tmpDir, 'sidebar.json'))
  const child = `
    import { Readable } from 'node:stream'
    import fs from 'node:fs'
    const host = await import(${JSON.stringify('file://' + path.join(pluginDir, 'index.js'))})
    const routes = []
    const ctx = { effect(fn) { fn(); return () => {} }, webServer: { register(o) { routes.push(o); return () => {} } }, inject(n, cb) { cb({ effect(fn) { fn() }, systemPrompt: { section() { return () => {} } } }) }, tools: { register() { return () => {} } }, commands: { register() { return () => {} } }, on() { return () => {} } }
    host.apply(ctx)
    const fixture = JSON.parse(fs.readFileSync(process.env.FRESH_FIXTURE, 'utf8'))
    const body = JSON.stringify(fixture)
    const req = Readable.from([Buffer.from(body)])
    req.method = 'POST'; req.url = '/sudoku-board/sidebar'; req.headers = { origin: 'http://127.0.0.1:3082', host: '127.0.0.1:3082', 'content-type': 'application/json' }
    const out = { status: 0, text: '' }
    await routes[0].handler(req, { writeHead(s, h) { out.status = s; out.headers = h || {}; return this }, end(c) { out.text = c === undefined ? '' : String(c); return this } })
    const st = host.hostRuntimeStats()
    process.stdout.write(JSON.stringify({ status: out.status, body: JSON.parse(out.text), writes: st.writes, skippedWrites: st.skippedWrites }))
  `
  const raw = execFileSync(process.execPath, ['--input-type=module', '-e', child], { encoding: 'utf8', env: Object.assign({}, process.env, { SUDOKU_BOARD_STATE_DIR: tmpDir, FRESH_FIXTURE: fixture }) })
  fs.rmSync(fixture, { force: true })
  const result = JSON.parse(raw)
  assert.equal(result.status, 200)
  assert.equal(result.body.ok, true)
  assert.equal(result.body.stateId, liveState2.stateId)
  assert.equal(result.writes, 0, 'fresh instance: identical /sidebar POST performs 0 file writes (on-disk content+session dedupe)')
  assert.ok(result.skippedWrites >= 2, 'fresh instance: both mirror files counted as skipped')
  const afterPer = fs.statSync(path.join(tmpDir, 'sidebar-sess-p3.json'))
  const afterGlobal = fs.statSync(path.join(tmpDir, 'sidebar.json'))
  assert.equal(afterPer.ino, beforePer.ino, 'fresh instance: per-session sidebar file not rewritten (same inode)')
  assert.equal(afterPer.mtimeMs, beforePer.mtimeMs, 'fresh instance: per-session sidebar mtime unchanged')
  assert.equal(afterGlobal.ino, beforeGlobal.ino, 'fresh instance: global sidebar mirror not rewritten')
}

// =====================================================================================
// 6) Idle cleanup: over-limit store is NOT pruned on the request path; it is pruned by
//    the coalesced idle timer / flushScheduledCleanup(); cleanup action flushes + runs.
// =====================================================================================
{
  // seed an over-limit store: 45 fake snapshots referenced by 130 appended history lines
  const snapDir = path.join(tmpDir, 'snapshots')
  fs.mkdirSync(snapDir, { recursive: true })
  const baseTime = Date.parse('2026-12-23T00:00:00.000Z')
  for (let i = 1; i <= 45; i += 1) {
    const id = 'f' + String(i).padStart(7, '0')
    fs.writeFileSync(path.join(snapDir, id + '.json'), JSON.stringify({
      stateId: id, puzzle: 'Mefr', purpose: 'record', ref: '@Mefr#' + id + ':record', tag: '@Mefr#' + id,
      receivedAt: new Date(baseTime + i * 1000).toISOString(), state: { stateId: id },
    }, null, 2) + '\n')
  }
  const histFile = path.join(tmpDir, 'history.jsonl')
  const seeded = []
  for (let i = 0; i < 130; i += 1) {
    const id = 'f' + String((i % 45) + 1).padStart(7, '0')
    seeded.push(JSON.stringify({ at: new Date(baseTime + (i + 100) * 1000).toISOString(), stateId: id, purpose: 'record', ref: '@Mefr#' + id + ':record', tag: '@Mefr#' + id }))
  }
  fs.appendFileSync(histFile, seeded.join('\n') + '\n')
  const histBefore = fs.readFileSync(histFile, 'utf8').trim().split('\n').filter(Boolean).length
  const snapBefore = fs.readdirSync(snapDir).filter((n) => /^[0-9a-f]{8}\.json$/.test(n)).length
  assert.ok(histBefore > 120, 'seeded history over limit (' + histBefore + ')')
  assert.ok(snapBefore >= 45, 'seeded snapshots over limit (' + snapBefore + ')')
  host.resetHostRuntimeStats()
  // snapshot POST schedules a force cleanup but returns before it runs
  const postRes = await post('/sudoku-board/snapshot', { purpose: 'record', stateId: snapshot.stateId, snapshot })
  assert.equal(postRes.status, 200)
  {
    const st = host.hostRuntimeStats()
    assert.equal(st.cleanupRuns, 0, 'no cleanup ran inside the request handler (idle-deferred)')
    assert.ok(st.cleanupScheduled >= 1, 'cleanup scheduled for idle time')
    assert.equal(st.cleanupFlushed, 0)
    const histNow = fs.readFileSync(histFile, 'utf8').trim().split('\n').filter(Boolean).length
    assert.equal(histNow, histBefore + 1, 'history not trimmed on the request path')
    const snapNow = fs.readdirSync(snapDir).filter((n) => /^[0-9a-f]{8}\.json$/.test(n)).length
    assert.equal(snapNow, snapBefore, 'snapshots not pruned on the request path')
  }
  const report = host.flushScheduledCleanup()
  assert.ok(report && typeof report === 'object', 'flushScheduledCleanup returns the cleanup report')
  assert.ok(report.history.removed >= 10, 'flushed cleanup trimmed history (removed ' + report.history.removed + ')')
  assert.ok(report.snapshots.removed.length >= 4, 'flushed cleanup pruned old snapshots (removed ' + report.snapshots.removed.length + ')')
  {
    const st = host.hostRuntimeStats()
    assert.equal(st.cleanupRuns, 1, 'idle cleanup ran once after flush')
    assert.equal(st.cleanupFlushed, 1)
    assert.equal(host.flushScheduledCleanup(), null, 'nothing left pending after flush')
    const histAfter = fs.readFileSync(histFile, 'utf8').trim().split('\n').filter(Boolean).length
    assert.ok(histAfter <= 120 && histAfter >= 100, 'history trimmed to within the store limit (120); got ' + histAfter)
    const snapAfter = fs.readdirSync(snapDir).filter((n) => /^[0-9a-f]{8}\.json$/.test(n)).length
    assert.ok(snapAfter <= 42, 'snapshots bounded by the store limit + protected keys (' + snapAfter + ')')
    assert.ok(snapAfter < snapBefore, 'old snapshots pruned')
  }
  // `cleanup` tool action: flushes pending idle work + runs immediately, reports ok
  const scheduled = await post('/sudoku-board/sidebar', { sessionId: 'sess-p3', at: Date.now(), state: liveState })
  assert.equal(scheduled.status, 200)
  const act = JSON.parse(await roughTool.execute({ action: 'cleanup' }, { agent: { session: { id: 'sess-p3' } } }))
  assert.equal(act.ok, true)
  assert.equal(typeof act.history.before, 'number')
  const dry = JSON.parse(await roughTool.execute({ action: 'cleanup', dryRun: 'true' }, { agent: { session: { id: 'sess-p3' } } }))
  assert.equal(dry.ok, true)
  assert.equal(dry.dryRun, true)
}

// =====================================================================================
// 7) Throttled (non-force) idle cleanup: a fresh 60s window skips the scan cheaply.
// =====================================================================================
{
  // lastCleanupAt was just set by the cleanup action/flush; a non-force /sidebar write
  // schedules a cleanup that must be skipped by the 60s throttle when it runs.
  host.resetHostRuntimeStats()
  const r = await post('/sudoku-board/sidebar', { sessionId: 'sess-p3', at: Date.now(), state: liveState2 })
  assert.equal(r.status, 200)
  const rep = host.flushScheduledCleanup()
  assert.equal(rep, null, 'non-force cleanup inside the 60s throttle window is skipped')
  const st = host.hostRuntimeStats()
  assert.equal(st.cleanupRuns, 0)
  assert.ok(st.cleanupSkipped >= 1, 'throttled cleanup counted as skipped')
}

fs.rmSync(tmpDir, { recursive: true, force: true })
console.log('sudoku-board host-sync: conditional GET (ETag/304/tiny) + atomic/deduped writes + single live channel + idle cleanup + GET /sidebar OK')
