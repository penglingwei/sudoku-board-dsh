// 续二十二 lib 级 Before/After 对照（Nx55 精确用户状态 + Nx25）+ 剩余/环/染色/带鳍鱼
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
const R21 = await import(pathToFileURL('/tmp/sudoku-work2/r21-lib/logic-tools.mjs').href)
const R22 = await import(pathToFileURL('/tmp/sudoku-r12/dsh/plugins/sudoku-board/lib/logic-tools.mjs').href)
const S = (f) => JSON.parse(fs.readFileSync('/tmp/sudoku-work2/' + f, 'utf8'))
const stD21 = S('nx55-d21e5b65.json')   // 22:09 用户盘（r4c4 5 候选，3/9 环）
const stAc = S('nx55-ac963ba1.json')    // 21:52 用户盘（Y-wing r5c5/r5c7/r4c8 仍可删 r4c4:4、r5c9:4）
const st25 = S('nx55-25e10ab2.json')    // 22:18 用户盘（隐数对已用，r4c4/r5c6 = {3,9}，双色 2 组）
const NETS = { 'navy-yellow': 'r2c6:9', 'pine-pink': 'r5c6:3' }
st25.twoNets = { ...NETS }
stD21.twoNets = { ...NETS }
const nx55Start = (() => {
  const givens = {"r1c5":3,"r1c9":6,"r2c1":2,"r2c2":8,"r2c7":7,"r2c8":1,"r3c8":8,"r4c2":2,"r4c6":7,"r5c1":8,"r5c3":5,"r5c4":2,"r5c8":6,"r6c3":9,"r6c5":6,"r6c8":3,"r7c7":8,"r8c2":1,"r8c3":4,"r8c9":9,"r9c1":7,"r9c5":9,"r9c6":5,"r9c7":4}
  return { variant: 'classic', values: givens }
})()
// Nx25 / Nx34 full states from puzzles.js givens
const puz = fs.readFileSync('/tmp/sudoku-r12/web/src/puzzles.js', 'utf8')
function givensOf(id) {
  const m = puz.match(new RegExp('\\{\\s*"id": "' + id + '"[\\s\\S]*?"givens": \\{([\\s\\S]*?)\\}\\s*\\}'))
  const g = {}; for (const mm of m[1].matchAll(/"r(\d)c(\d)":\s*(\d)/g)) g[`r${mm[1]}c${mm[2]}`] = Number(mm[3]); return g
}
const nx25 = { variant: 'classic', values: givensOf('Nx25') }
const nx34 = { variant: 'classic', values: givensOf('Nx34') }

// Derive the candidate keys a 双色 net paints (same strong-relation graph as the client:
// bivalue-cell link + conjugate-pair link), from twoNets starts.
function strongComponents(st, starts) {
  const cand = st.candidates || {}, vals = st.values || {}
  const keys = new Set()
  for (const c of Object.keys(cand)) for (const d of cand[c]) keys.add(c + ':' + d)
  const adj = new Map([...keys].map((k) => [k, new Set()]))
  const edge = (a, b) => { if (keys.has(a) && keys.has(b) && a !== b) { adj.get(a).add(b); adj.get(b).add(a) } }
  for (const c of Object.keys(cand)) if (cand[c].length === 2) edge(c + ':' + cand[c][0], c + ':' + cand[c][1])
  const units = []
  for (let r = 1; r <= 9; r++) units.push(Array.from({ length: 9 }, (_, i) => 'r' + r + 'c' + (i + 1)))
  for (let c = 1; c <= 9; c++) units.push(Array.from({ length: 9 }, (_, i) => 'r' + (i + 1) + 'c' + c))
  for (let b = 0; b < 9; b++) { const u = []; for (let r = 1; r <= 3; r++) for (let c = 1; c <= 3; c++) u.push('r' + (Math.floor(b / 3) * 3 + r) + 'c' + ((b % 3) * 3 + c)); units.push(u) }
  for (let d = 1; d <= 9; d++) for (const u of units) { const cells = u.filter((c) => (cand[c] || []).includes(d) && vals[c] === undefined); if (cells.length === 2) edge(cells[0] + ':' + d, cells[1] + ':' + d) }
  const out = new Set()
  for (const s of starts) {
    if (!adj.has(s)) continue
    const seen = new Set([s]); const q = [s]
    while (q.length) { const u = q.shift(); out.add(u); for (const v of adj.get(u)) if (!seen.has(v)) { seen.add(v); q.push(v) } }
  }
  return [...out]
}
function annotationOf(st) {
  const keys = []
  const add = (k) => { if (k && !keys.includes(k)) keys.push(k) }
  for (const c of Object.keys(st.candColors || {})) for (const d of Object.keys(st.candColors[c] || {})) if (st.candColors[c][d] && st.candColors[c][d] !== 'white') add(c + ':' + d)
  const starts = Object.values(st.twoNets || {}).filter(Boolean)
  for (const k of strongComponents(st, starts)) add(k)
  for (const lk of st.links || []) { for (const ep of [lk.from, lk.to]) { if (!ep) continue; if (Array.isArray(ep.cells)) ep.cells.forEach((c) => add(c + ':' + ep.digit)); else if (ep.cell) add(ep.cell + ':' + ep.digit) } }
  const cells = [...new Set(keys.map((k) => k.split(':')[0]))].sort()
  return { annotationCandidates: keys, annotationCells: cells }
}
const call = (lib, tool, state, opts) => {
  try { const r = lib.runLogicTool(state, tool, Object.assign({ strictSelection: true, includeInert: true }, opts)); return { status: r.status, matched: r.matchedNames || [], elim: (r.eliminations || []).map((e) => e.cell + ':' + e.digit), inert: !!r.inert, text: String(r.explanation || r.reason || '').slice(0, 150) } }
  catch (e) { return { error: String(e && e.message || e).slice(0, 120) } }
}
const scenarios = []
function scenario(id, title, fn) { const before = fn(R21), after = fn(R22); scenarios.push({ id, title, before, after }); console.log('##', id, '—', title); console.log('  before(R21):', JSON.stringify(before)); console.log('  after (R22):', JSON.stringify(after)) }

// 1) Y-wing 3 cells only (Nx55 d21e5b65: r5c5{1,4}, r5c7{1,9}, r4c8{4,9}) — R21 handler passed no candidates for cell-only clicks
scenario('ywing-3cells', 'Nx55(ac963ba1: Y-wing r5c5/r5c7/r4c8) 只选 3 格 → 翼（应 XY-Wing 删 r4c4:4、r5c9:4）',
  (lib) => call(lib, 'wings', stAc, { selection: ['r5c5', 'r5c7', 'r4c8'], selectedCandidates: [] }))
// 1b) same with candidates clicked (R21 path)
scenario('ywing-3cands', 'Nx55(ac963ba1) 点 3 个候选 r5c5:1+r5c7:1+r4c8:4 → 翼',
  (lib) => call(lib, 'wings', stAc, { selection: [], selectedCandidates: ['r5c5:1', 'r5c7:1', 'r4c8:4'] }))
// 2) r4c4 3/9 ring (d21e5b65; user 22:09): select r4c4:3 + r4c4:9 → 数链
scenario('ring-d21', 'Nx55(d21e5b65) r4c4:3+r4c4:9 → 数链',
  (lib) => call(lib, 'chains', stD21, { selection: [], selectedCandidates: ['r4c4:3', 'r4c4:9'] }))
// 3) ring on 25e10ab2 (after hidden pair; r4c4/r5c6 bivalue {3,9}) → 数链
scenario('ring-25', 'Nx55(25e10ab2 隐数对后) r4c4:3+r4c4:9 → 数链',
  (lib) => call(lib, 'chains', st25, { selection: [], selectedCandidates: ['r4c4:3', 'r4c4:9'] }))
// 4) colouring only (25e10ab2 twoNets: navy r2c6:9, pine r5c6:3) no selection → 数链
scenario('colouring-25', 'Nx55(25e10ab2) 双色网 2 组、不选格/候选 → 数链（应参考染色）',
  (lib) => { const ann = annotationOf(st25); return call(lib, 'chains', st25, { selection: [], selectedCandidates: [], ...ann }) })
// 5) 4 finned sashimi (25e10ab2; user 22:18): select 4 candidates r2c5:4,r2c9:4,r7c4:4,r7c5:4,r7c6:4 → 鱼
scenario('finned4-inert', 'Nx55(25e10ab2) 4 的带鳍 X翼（行 2/7、覆盖列 5/9、鳍 r7c4+r7c6）→ 鱼（成鱼无删数）',
  (lib) => call(lib, 'fish', st25, { selection: [], selectedCandidates: ['r2c5:4', 'r2c9:4', 'r7c4:4', 'r7c5:4', 'r7c6:4'] }))
// 5b) 4 sashimi as cells only
scenario('finned4-cells', 'Nx55(25e10ab2) 4 的带鳍 X翼（只选 5 格）→ 鱼',
  (lib) => call(lib, 'fish', st25, { selection: ['r2c5', 'r2c9', 'r7c4', 'r7c5', 'r7c6'], selectedCandidates: [] }))
// 6) 5 finned X-Wing (active) → 鱼
scenario('finned5-hit', 'Nx55(25e10ab2) 5 的带鳍 X翼（行 2/4、覆盖列 5/9、鳍 r4c7）→ 鱼 删 r6c9:5',
  (lib) => call(lib, 'fish', st25, { selection: ['r2c5', 'r2c9', 'r4c5', 'r4c7', 'r4c9'], selectedCandidates: ['r2c5:5', 'r2c9:5', 'r4c5:5', 'r4c7:5', 'r4c9:5'] }))
// 7) 剩余（宫剩余 Nx25: r4c7,r4c8 两格 → 删 r4c1:9,r4c2:9）— R21 has no remainders family
scenario('remainder-box', 'Nx25 只选 r4c7,r4c8 两格 → 剩余（宫剩余，应删 r4c1:9,r4c2:9）',
  (lib) => call(lib, 'remainders', nx25, { selection: ['r4c7', 'r4c8'], selectedCandidates: [] }))
// 8) 剩余（行列剩余 Nx25: r3c1,r3c2 两格 → 删 r2c1:4,r2c2:4,r1c1:9,r1c2:9,r1c3:9）
scenario('remainder-line', 'Nx25 只选 r3c1,r3c2 两格 → 剩余（行列剩余，应删 r2c1:4,r2c2:4,r1c1:9,r1c2:9,r1c3:9）',
  (lib) => call(lib, 'remainders', nx25, { selection: ['r3c1', 'r3c2'], selectedCandidates: [] }))
// 9) group 剩余 synthetic: digit 1 remaining in box9 = {r7c9,r9c9} and col9 = {r7c9,r9c9}; r2c9 also has a 1
const synth = { variant: 'classic', values: {}, candidates: { r1c1: [2], r2c9: [1], r7c9: [1], r9c9: [1], r9c1: [3], r8c1: [4] } }
scenario('remainder-group', '合成盘：数字 1 在第 9 宫的剩余组是 r7c9+r9c9（同列 9），r2c9 也有 1 → group剩余 删 r2c9:1（同时 宫剩余）',
  (lib) => call(lib, 'remainders', synth, { selection: ['r7c9', 'r9c9'], selectedCandidates: [], autoCandidates: 'none' }))
// 10) Nx34 3 cells Y-wing (r2c5,r2c2,r3c4) → 翼
scenario('ywing-nx34-3cells', 'Nx34 只选 3 格 r2c5,r2c2,r3c4 → 翼（应 XY-Wing 删 r3c2:8,r3c3:8）',
  (lib) => call(lib, 'wings', nx34, { selection: ['r2c5', 'r2c2', 'r3c4'], selectedCandidates: [] }))
fs.writeFileSync('/tmp/sudoku-work2/r22-lib-probe.json', JSON.stringify({ generatedAt: new Date().toISOString(), scenarios }, null, 2) + '\n')
console.log('\nwrote r22-lib-probe.json')
