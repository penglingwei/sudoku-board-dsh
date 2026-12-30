/**
 * 续三十六：右边栏选题目录 / 切题 / 每题目进度（Nx01–Nx65）Host 集成测试。
 * 覆盖：/puzzles 目录（65 题 + 等级顺序 + SE 参考分 + 进度）；/puzzle GET/POST；
 * 切题写 current-card + sidebar/live 镜像（puzzleSwitch:true）；旧 current-card 响应字段不变；
 * 离开时保存 base 卡 + live state 到 puzzle-progress/<id>.json；返回 restored:true；
 * 题目最初(重做)清存档 / 离开时题目最初不存档；MaEw 等非目录题切走不存档；
 * sudoku_board action=puzzle / switch-puzzle；非法 id / 跨域拒绝。
 */
import assert from 'node:assert'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const pluginDir = fileURLToPath(new URL('../', import.meta.url))
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-board-puzzle-switch-'))
process.env.SUDOKU_BOARD_STATE_DIR = tmpDir

const source = fs.readFileSync(path.join(pluginDir, 'client.js'), 'utf8')
let definition = null
vm.runInNewContext(source, { window: { __ModuleLoader__: { load(def) { definition = def } } }, console })
const mod = definition.factory((name) => {
  if (name === 'react') return { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
  if (name === 'react-dom') return { createPortal: (children) => children }
  throw new Error('unexpected require: ' + name)
})
const T = mod.__test
const host = await import('../index.js')
const routes = []
const tools = []
const ctx = {
  effect(fn) { fn() },
  webServer: { register(o) { routes.push(o); return () => {} } },
  inject(names, cb) { cb({ effect(fn) { fn() }, systemPrompt: { section() { return () => {} } } }) },
  tools: { register(t) { tools.push(t); return () => {} } },
  commands: { register() { return () => {} } },
  on() { return () => {} },
}
host.apply(ctx)
const handler = routes[0].handler
const tool = async (action, args = {}, session = 'sess-pz') => JSON.parse(await tools[0].execute(Object.assign({ action }, args), { agent: { session: { id: session } } }))
async function request(method, url, body, headers = {}) {
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))]
  const req = Readable.from(chunks)
  req.method = method
  req.url = url
  req.headers = Object.assign({ origin: 'http://127.0.0.1:3082', host: '127.0.0.1:3082', 'content-type': 'application/json' }, headers)
  const out = { status: 0, body: '' }
  const res = { writeHead(status) { out.status = status; return res }, end(chunk) { out.body = chunk === undefined ? '' : String(chunk); return res } }
  await handler(req, res)
  return { status: out.status, json: out.body ? JSON.parse(out.body) : null }
}
const get = (u) => request('GET', u)
const post = (u, b, h) => request('POST', u, b, h)
const progressFile = (id) => path.join(tmpDir, 'puzzle-progress', id + '.json')

// 1) catalog: 65 puzzles Nx01–Nx65, level order per picker chips, SE scores
{
  const r = await get('/sudoku-board/puzzles')
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.total, 65)
  assert.equal(r.json.puzzles.length, 65)
  assert.deepEqual(r.json.puzzles.map((p) => p.id), Array.from({ length: 65 }, (_, i) => 'Nx' + String(i + 1).padStart(2, '0')))
  assert.deepEqual(r.json.levels, ['硬核', '奇趣', '炼狱', '地狱', '宗师', '大师', '挑战', '进阶', '中等'])
  for (const p of r.json.puzzles) {
    assert.ok(p.title && p.subtitle, p.id + ' title/subtitle')
    assert.ok(p.level && r.json.levels.includes(p.level), p.id + ' level')
    assert.equal(typeof p.seScore, 'number', p.id + ' seScore')
    assert.ok(p.seScore >= 1 && p.seScore <= 11.9, p.id + ' seScore range')
    assert.ok(p.seLevel, p.id + ' seLevel')
    assert.ok(p.givensCount >= 17, p.id + ' givens')
    assert.ok(p.progress && typeof p.progress.filled === 'number' && typeof p.progress.candidates === 'number' && typeof p.progress.hasProgress === 'boolean', p.id + ' progress')
  }
  assert.equal(r.json.currentId, 'MaEw', 'seed current is not in catalog')
  const nx55 = r.json.puzzles.find((p) => p.id === 'Nx55')
  assert.equal(nx55.level, '硬核'); assert.equal(nx55.seScore, 6.7); assert.equal(nx55.givensCount, 24)
  assert.equal(nx55.progress.hasProgress, false); assert.equal(nx55.progress.filled, 24)
  const nx01 = r.json.puzzles.find((p) => p.id === 'Nx01')
  assert.equal(nx01.level, '中等'); assert.equal(nx01.seScore, 2); assert.equal(nx01.givensCount, 28)
  const nx35 = r.json.puzzles.find((p) => p.id === 'Nx35')
  assert.equal(nx35.level, '地狱'); assert.equal(nx35.givensCount, 24)
}

// 2) GET /puzzle?id=Nx55 → catalog card + stateId equals Client parseSpec stateId
let nx55Card = null
let nx55StateId = ''
{
  const r = await get('/sudoku-board/puzzle?id=Nx55')
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.id, 'Nx55')
  assert.equal(r.json.restored, false)
  assert.equal(r.json.source, 'catalog')
  nx55Card = r.json.card
  nx55StateId = r.json.stateId
  assert.equal(nx55Card.id, 'Nx55')
  assert.equal(nx55Card.variant, 'classic')
  assert.equal(Object.keys(nx55Card.givens).length, 24)
  const parsed = T.parseSpec(JSON.stringify(nx55Card))
  assert.equal(parsed.state.stateId, nx55StateId, 'Host initial stateId == Client computeState stateId')
  const bad = await get('/sudoku-board/puzzle?id=Nx99')
  assert.equal(bad.status, 404); assert.equal(bad.json.ok, false)
}

// 3) POST /puzzle Nx55: switches, writes current-card (+puzzleSwitch) + sidebar/live mirrors, sidebar/current reflect it
{
  const r = await post('/sudoku-board/puzzle', { id: 'Nx55', sessionId: 'sess-pz' })
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.id, 'Nx55')
  assert.equal(r.json.title, nx55Card.title)
  assert.equal(r.json.card.id, 'Nx55')
  assert.equal(r.json.puzzleSwitch, true)
  assert.equal(r.json.restored, false)
  assert.equal(r.json.stateId, nx55StateId)
  assert.ok(Date.parse(r.json.updatedAt) > 0)
  const cc = JSON.parse(fs.readFileSync(path.join(tmpDir, 'current-card.json'), 'utf8'))
  assert.equal(cc.card.id, 'Nx55'); assert.equal(cc.puzzleSwitch, true); assert.equal(cc.updatedAt, r.json.updatedAt)
  const sb = JSON.parse(fs.readFileSync(path.join(tmpDir, 'sidebar.json'), 'utf8'))
  assert.equal(sb.state.puzzle, 'Nx55'); assert.equal(sb.state.stateId, nx55StateId)
  const live = JSON.parse(fs.readFileSync(path.join(tmpDir, 'live.json'), 'utf8'))
  assert.equal(live.state.puzzle, 'Nx55'); assert.equal(live.state.stateId, nx55StateId)
  // GET /current-card legacy shape unchanged + card updated
  const got = await get('/sudoku-board/current-card')
  assert.deepEqual(Object.keys(got.json).sort(), ['card', 'ok', 'source', 'updatedAt'], 'legacy current-card fields preserved')
  assert.equal(got.json.card.id, 'Nx55'); assert.equal(got.json.updatedAt, r.json.updatedAt)
  // GET /puzzle current → puzzleSwitch true
  const cur = await get('/sudoku-board/puzzle')
  assert.equal(cur.json.id, 'Nx55'); assert.equal(cur.json.puzzleSwitch, true); assert.equal(cur.json.inCatalog, true)
  // tool sidebar/current reflect the new puzzle
  const sd = await tool('sidebar')
  assert.equal(sd.ok, true); assert.equal(sd.state.puzzle, 'Nx55'); assert.equal(sd.state.stateId, nx55StateId)
  const curTool = await tool('current')
  assert.equal(curTool.ok, true); assert.equal(curTool.state.puzzle, 'Nx55')
  // no progress file for pristine Nx55
  assert.equal(fs.existsSync(progressFile('Nx55')), false)
}

// 4) edit Nx55 in the sidebar (POST /sidebar live state), leave to Nx56 → progress saved with base card + state
const nx55Parsed = T.parseSpec(JSON.stringify(nx55Card))
const emptyCell = Object.keys(nx55Card.givens).length < 81 ? ['r1c1', 'r1c2', 'r1c3', 'r1c4', 'r1c5', 'r1c6', 'r1c7', 'r1c8', 'r1c9'].find((c) => !(c in nx55Card.givens)) : null
assert.ok(emptyCell, 'Nx55 has an empty cell in row 1')
let ed = T.createEditorState(nx55Parsed)
ed = T.applyEditorAction(ed, { type: 'fill', cell: emptyCell, digit: 1 })
const editSnap = T.makeSnapshot(nx55Parsed, ed, T.editorToModel(nx55Parsed, ed), 'live')
assert.notEqual(editSnap.stateId, nx55StateId)
{
  const ps = await post('/sudoku-board/sidebar', { sessionId: 'sess-pz', state: editSnap })
  assert.equal(ps.status, 200); assert.equal(ps.json.ok, true)
  const pr = await get('/sudoku-board/puzzles?sessionId=sess-pz')
  const p55 = pr.json.puzzles.find((p) => p.id === 'Nx55')
  assert.equal(p55.current, true)
  assert.equal(p55.progress.hasProgress, true, 'current edited puzzle shows progress')
  assert.equal(p55.progress.filled, 25)
  assert.equal(p55.progress.edited, true)
  assert.equal(p55.progress.stateId, editSnap.stateId)

  const sw = await tool('puzzle', { id: 'Nx56' })
  assert.equal(sw.ok, true); assert.equal(sw.id, 'Nx56'); assert.equal(sw.puzzleSwitch, true); assert.equal(sw.restored, false)
  assert.equal(sw.card.id, 'Nx56')
  assert.ok(fs.existsSync(progressFile('Nx55')), 'leaving Nx55 saved puzzle-progress/Nx55.json')
  const saved = JSON.parse(fs.readFileSync(progressFile('Nx55'), 'utf8'))
  assert.equal(saved.id, 'Nx55')
  assert.equal(saved.card.id, 'Nx55'); assert.equal(saved.card.title, nx55Card.title)
  assert.equal(saved.state.puzzle, 'Nx55'); assert.equal(saved.state.stateId, editSnap.stateId)
  assert.equal(saved.state.values[emptyCell], 1)
  assert.equal(saved.stateId, editSnap.stateId)
  assert.equal(fs.existsSync(progressFile('Nx56')), false, 'Nx56 pristine not saved')
  // /puzzles shows saved progress for Nx55 even though current is Nx56
  const pr2 = await get('/sudoku-board/puzzles?sessionId=sess-pz')
  const p55b = pr2.json.puzzles.find((p) => p.id === 'Nx55')
  assert.equal(p55b.current, false)
  assert.equal(p55b.progress.hasProgress, true); assert.equal(p55b.progress.filled, 25); assert.equal(p55b.progress.saved, true)
  // 做过 filter data: only Nx55 has hasProgress
  assert.deepEqual(pr2.json.puzzles.filter((p) => p.progress.hasProgress).map((p) => p.id), ['Nx55'])
  // GET /puzzle?id=Nx55 now reports restored:true with same base card
  const prp = await get('/sudoku-board/puzzle?id=Nx55')
  assert.equal(prp.json.restored, true); assert.equal(prp.json.source, 'saved')
  assert.equal(prp.json.card.id, 'Nx55'); assert.equal(prp.json.card.title, nx55Card.title)
  assert.equal(prp.json.stateId, editSnap.stateId)
}

// 5) switch back to Nx55 → restored:true, base card same, mirrors carry saved live state; then same-id switch is a no-op
{
  const back = await post('/sudoku-board/puzzle', { id: 'Nx55', sessionId: 'sess-pz' })
  assert.equal(back.status, 200); assert.equal(back.json.ok, true)
  assert.equal(back.json.id, 'Nx55'); assert.equal(back.json.puzzleSwitch, true)
  assert.equal(back.json.restored, true, 'saved base restored on return')
  assert.equal(back.json.card.id, 'Nx55'); assert.equal(back.json.card.title, nx55Card.title)
  const parsedBack = T.parseSpec(JSON.stringify(back.json.card))
  assert.equal(parsedBack.state.stateId, nx55StateId, 'base card stateId matches original (draft scope key stable)')
  const sb = JSON.parse(fs.readFileSync(path.join(tmpDir, 'sidebar.json'), 'utf8'))
  assert.equal(sb.state.puzzle, 'Nx55'); assert.equal(sb.state.stateId, editSnap.stateId, 'mirrors carry last progress state')
  const same = await post('/sudoku-board/puzzle', { id: 'Nx55', sessionId: 'sess-pz' })
  assert.equal(same.status, 200); assert.equal(same.json.ok, true)
  assert.equal(same.json.puzzleSwitch, false); assert.equal(same.json.unchanged, true); assert.equal(same.json.restored, true)
}

// 6) 重做 at 题目最初 clears saved base: POST /puzzle-progress clears; then switching back restores fresh
{
  const clr = await post('/sudoku-board/puzzle-progress', { id: 'Nx55' })
  assert.equal(clr.status, 200); assert.equal(clr.json.ok, true); assert.equal(clr.json.cleared, true)
  assert.equal(fs.existsSync(progressFile('Nx55')), false, 'clear removed puzzle-progress/Nx55.json')
  // 重做后的 live state 回到题目最初（sidebar 推送初始 state）→ /puzzles 当前题 progress 也归零
  const baseEditor = T.createEditorState(nx55Parsed)
  const initSnap = T.makeSnapshot(nx55Parsed, baseEditor, T.editorToModel(nx55Parsed, baseEditor), 'live')
  await post('/sudoku-board/sidebar', { sessionId: 'sess-pz', state: initSnap })
  const pr = await get('/sudoku-board/puzzles?sessionId=sess-pz')
  const p55 = pr.json.puzzles.find((p) => p.id === 'Nx55')
  assert.equal(p55.progress.hasProgress, false, 'after clear + 题目最初 live state: no progress for Nx55')
  assert.equal(p55.progress.atInitial, true)
  const leave = await tool('puzzle', { id: 'Nx57' })
  assert.equal(leave.ok, true); assert.equal(leave.restored, false)
  assert.equal(fs.existsSync(progressFile('Nx55')), false, 'leaving at 题目最初 does not save a base')
  // come back: fresh catalog card (restored:false)
  const back = await tool('puzzle', { id: 'Nx55' })
  assert.equal(back.ok, true); assert.equal(back.puzzleSwitch, true); assert.equal(back.restored, false)
  assert.equal(back.card.title, nx55Card.title)
}

// 7) leaving a non-catalog puzzle (MaEw seed) saves nothing; invalid switches rejected; cross-origin rejected
{
  fs.rmSync(path.join(tmpDir, 'puzzle-progress'), { recursive: true, force: true })
  const r1 = await tool('puzzle', { id: 'Nx01' })
  assert.equal(r1.ok, true); assert.equal(r1.restored, false)
  assert.equal(fs.existsSync(path.join(tmpDir, 'puzzle-progress')), false, 'leaving Nx55? no: current was Nx55 from step 6? ensure no dir if leaving pristine catalog')
  // note: previous current is Nx55 pristine; switching to Nx01 leaves it at initial → no progress dir/file
  const toBad = await tool('puzzle', { id: 'Nx99' })
  assert.equal(toBad.ok, false); assert.match(String(toBad.error), /Nx01–Nx65|unknown/i)
  const badPost = await post('/sudoku-board/puzzle', { id: 'Mefr' })
  assert.equal(badPost.status, 400); assert.equal(badPost.json.ok, false)
  const xo = await post('/sudoku-board/puzzle', { id: 'Nx25' }, { origin: 'https://evil.example' })
  assert.equal(xo.status, 403); assert.equal(xo.json.ok, false)
  const xoClr = await post('/sudoku-board/puzzle-progress', { id: 'Nx25', clear: true }, { origin: 'https://evil.example' })
  assert.equal(xoClr.status, 403)
  // switch to Nx01, leave to Nx02; then switch to MaEw-like non-catalog? no picker for non-catalog; simulate seed by writing current-card MaEw then switch
  const r2 = await post('/sudoku-board/puzzle', { id: 'Nx02' })
  assert.equal(r2.status, 200); assert.equal(r2.json.ok, true)
  // Nx01 left pristine → no save
  assert.equal(fs.existsSync(progressFile('Nx01')), false)
  fs.writeFileSync(path.join(tmpDir, 'current-card.json'), JSON.stringify({ updatedAt: new Date().toISOString(), card: { id: 'MaEw', title: 'MaEw · 当前盘面' } }))
  const r3 = await post('/sudoku-board/puzzle', { id: 'Nx03' })
  assert.equal(r3.status, 200); assert.equal(r3.json.ok, true)
  assert.equal(fs.existsSync(path.join(tmpDir, 'puzzle-progress', 'MaEw.json')), false, 'non-catalog puzzle not saved')
}

// 8) model can switch with action=puzzle / switch-puzzle; returns documented fields and does not require a tag
{
  const sw = await tool('switch-puzzle', { id: 'Nx55' })
  assert.equal(sw.ok, true)
  for (const k of ['ok', 'id', 'title', 'card', 'updatedAt', 'puzzleSwitch', 'restored', 'stateId']) assert.ok(k in sw, 'result has ' + k)
  assert.equal(sw.id, 'Nx55'); assert.equal(sw.puzzleSwitch, true); assert.equal(sw.card.id, 'Nx55')
  assert.match(String(sw.note || ''), /current-card/)
}

console.log('puzzle-switch: 8 groups — catalog 65/levels/SE / get+client stateId parity / switch mirrors+sidebar/current / save progress on leave+restored / same-id no-op / clear+重做+initial-leave / non-catalog+invalid+cross-origin / action=puzzle OK')
