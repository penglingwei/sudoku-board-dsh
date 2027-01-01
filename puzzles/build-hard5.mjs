#!/usr/bin/env node
/**
 * 硬核第五弹（Nx86–Nx95，2027-01-01）：「加 10 道题，有趣，难度够高」。
 *
 * 定位：10 道全新「纯逻辑高难」经典 9×9——0 强制链、0 回溯（SE 参考分全部由逻辑技巧阶梯算出），
 * 且比第四弹（SE 5.4–6.8 / 体验 6.5–9.2）整体再上一档：SE 参考分 6.8–7.1、体验参考分 8.4–9.5，
 * 由易到难排成 Nx86 → Nx95；10 个主看家技巧互不相同（Y翼 / 双线风筝 / 剑鱼 / 摩天楼 / 第一类唯一矩形 /
 * XY链 / WXYZ翼 / X链 / 强链环 / 带鳍剑鱼）。
 *
 * 口径：
 *   - 唯一解（独立回溯计数，不依赖技巧库）；
 *   - 开局 K = 给定数 + 全标候选后自动1 级联填入数（naked + hidden singles；与客户端 autoSinglePlan 同口径）≤ 31；
 *   - 0 步基础染色、≤2 条 XY 链、无强制链/试数；规范路径（simple-first）非单步 ≥12 步、硬技巧 ≥8 步、硬技巧类数 ≥6；
 *   - 与 Nx25–Nx85 的题面（givens）与解（solution）均不重复；
 *   - 规范路径逐步 replay（每步重新跑 findAllTechniques，不复用求解结果）；SE 由 web/src/se-rating.js 现算并写入 bank。
 *
 * 用法：
 *   node puzzles/build-hard5.mjs --finalize
 *       由内置 CURATED（10 道固定 givensKey）重算并写出 puzzles/hard5-bank.json（不改 classic-bank / served），
 *       然后重生成 web/src/puzzles-extra.js（四弹 40 道）与 web/src/se-ratings.js（70 题）。
 *   node puzzles/build-hard5.mjs --verify
 *       复核 10 道硬核第五弹 + web 内置 70 题（Nx25–Nx34、Nx36–Nx95）结构/唯一解/SE/体验分/无泄露/与旧题不重复。
 *   node puzzles/build-hard5.mjs --hunt [--clues 24] [--seed N] [--max-attempts N] [--max-seconds N]
 *                                [--kmax 31] [--min-se 6.4] [--min-hard 8] [--min-fams 6] [--out file.jsonl]
 *       探索模式：随机 carve → 先算开局 K → 仅对低开局题跑 SE 参考评分与规范逻辑求解 → 记录达标候选；不改题库文件。
 *
 * 来源（2027-01-01）：两轮低开局随机 carve 定向搜索（24 给定为主 + 23/25 给定；共 1,000,000 attempts 上限，
 * 先按 K≤31 过滤，再按 SE 参考分/规范逻辑路径筛选）→ 候选池 → 按 SE/体验分、规范硬步/类数、看家技巧多样性精选 10 道。
 */
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findAllTechniques, TECHNIQUES } from '../dsh/plugins/sudoku-board/lib/techniques.mjs'
import { seRate } from '../web/src/se-rating.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const argNum = (name, dflt) => {
  const i = args.indexOf(name)
  const n = i >= 0 ? Number(args[i + 1]) : NaN
  return Number.isFinite(n) ? n : dflt
}
const argStr = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt }
const MAX_ATTEMPTS = argNum('--max-attempts', 3000)
const MAX_MS = argNum('--max-seconds', 150) * 1000
const T0 = Date.now()

const ROOT = path.resolve(HERE, '..')
const HARD5_PATH = path.join(HERE, 'hard5-bank.json')
const WEB_EXTRA = path.join(ROOT, 'web', 'src', 'puzzles-extra.js')
const WEB_SE = path.join(ROOT, 'web', 'src', 'se-ratings.js')
const BANK_PATHS = ['hard2-bank.json', 'hard3-bank.json', 'hard4-bank.json'].map((f) => path.join(HERE, f))

const CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) CELLS.push('r' + r + 'c' + c)
const RC = (k) => { const m = /^r(\d)c(\d)$/.exec(k); return [Number(m[1]), Number(m[2])] }
const BOX = (r, c) => Math.floor((r - 1) / 3) * 3 + Math.floor((c - 1) / 3)
const IDX = (r, c) => (r - 1) * 9 + (c - 1)
const UNITS = []
for (let r = 1; r <= 9; r += 1) UNITS.push(CELLS.filter((k) => RC(k)[0] === r))
for (let c = 1; c <= 9; c += 1) UNITS.push(CELLS.filter((k) => RC(k)[1] === c))
for (let b = 0; b < 9; b += 1) UNITS.push(CELLS.filter((k) => BOX(...RC(k)) === b))
const PEERS = {}
for (const k of CELLS) {
  const set = new Set()
  for (const u of UNITS) if (u.includes(k)) for (const p of u) if (p !== k) set.add(p)
  PEERS[k] = set
}

const TECH = new Map(TECHNIQUES.map((t) => [t.id, t]))
const BASIC = new Set(['last-digit', 'hidden-single', 'hidden-single-box', 'hidden-single-line', 'naked-single'])
const SIMPLE = new Set(['locked-candidate', 'naked-pair', 'hidden-pair', 'naked-triple', 'hidden-triple', 'naked-quad', 'hidden-quad', 'hidden-groups'])
const BRUTAL = new Set(['xy-chain'])
const CHAINISH = new Set(['xy-chain', 'x-chain', 'simple-coloring', 'crane'])
// 规范 simple-first 优先序（与第四弹一致；已由 Nx76–Nx85 replay 逐题校验）
const PRIORITY = [
  'locked-candidate', 'naked-pair', 'hidden-pair', 'naked-triple', 'hidden-triple', 'naked-quad', 'hidden-quad', 'hidden-groups',
  'x-wing', 'skyscraper', 'two-string-kite', 'y-wing', 'xyz-wing', 'w-wing', 'wxyz-wing',
  'unique-rectangle-1', 'unique-rectangle-2', 'unique-rectangle', 'bug-plus-one',
  'swordfish', 'finned-x-wing', 'simple-coloring', 'x-chain', 'strong-ring', 'x-cycle', 'crane',
  'finned-swordfish', 'jellyfish', 'finned-jellyfish', 'xy-chain',
]

const CN_NUM = ['㊶', '㊷', '㊸', '㊹', '㊺', '㊻', '㊼', '㊽', '㊾', '㊿']
const IDS = ['Nx86', 'Nx87', 'Nx88', 'Nx89', 'Nx90', 'Nx91', 'Nx92', 'Nx93', 'Nx94', 'Nx95']
const LEVEL_DESC = '硬核第五弹：10 道纯逻辑高难有趣硬核（SE 6.8–7.1 / 体验 8.4–9.5 由易到难；0 强制链、0 回溯；23–25 给定；K=27–31；8–15 硬步、6–9 类、0 步基础染色、≤2 条 XY链；10 个主看家技巧互不相同：Y翼/双线风筝/剑鱼/摩天楼/第一类唯一矩形/XY链/WXYZ翼/X链/强链环/带鳍剑鱼）。'

// 精选 10 题（固定顺序 = Nx86–Nx95 / 硬核练习 ㊶–㊿）。
// gk = 81 位给定串（行优先，0=空）；hook = 本题主打看家技巧（必须出现在规范路径里）；why = 后台看点（勿提前剧透给玩家）。
const CURATED = [
  {
    id: 'Nx86', hook: 'y-wing',
    why: 'K=27 冷开局·Y翼压轴：25 给定 + 自动1 2 格 = K=27（留 54 格）；摩天楼结构 → WXYZ翼（4Y翼）×2 → 强链环 → 双线风筝结构×2 → XYZ翼（弱化Y翼） → W翼 → X翼（二阶鱼） → Y翼；19 步非单步、硬 10 步、8 类、0 步基础染色、0 条 XY链、4 步区块排除；SE 6.8 / 体验 8.4。',
    gk: '800020000400000305090700040000070090070091000020006008000057002000340500030102000',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=27（25 给定 + 自动1 2 格）；SE 6.8 / 体验 8.4；硬 10 / 8 类 / 19 步' },
  },
  {
    id: 'Nx87', hook: 'two-string-kite',
    why: '七类硬招·双线风筝结构收尾：24 给定 + 自动1 6 格 = K=30（留 51 格）；WXYZ翼（4Y翼） → X链（同数链） → 带鳍/退化剑鱼（三阶鱼） → 摩天楼结构 → 剑鱼（三阶鱼） → 强链环 → 双线风筝结构×2；17 步非单步、硬 8 步、7 类、0 步基础染色、0 条 XY链、5 步区块排除；SE 6.8 / 体验 8.6。',
    gk: '270600000906300100000007000003502040000070090400000000005000003080004960000201005',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=30（24 给定 + 自动1 6 格）；SE 6.8 / 体验 8.6；硬 8 / 7 类 / 17 步' },
  },
  {
    id: 'Nx88', hook: 'swordfish',
    why: '剑鱼（三阶鱼）领衔·九类十一硬招：24 给定 + 自动1 6 格 = K=30（留 51 格）；摩天楼结构×2 → XYZ翼（弱化Y翼） → WXYZ翼（4Y翼） → 双线风筝结构 → 剑鱼（三阶鱼） → 带鳍/退化X翼（二阶鱼） → 强链环 → Y翼×2 → XY链（进阶Y翼）；14 步非单步、硬 11 步、9 类、0 步基础染色、1 条 XY链、2 步区块排除；SE 6.8 / 体验 8.9。',
    gk: '040081000002000080000004006000000302000003090026090008081070020000008059050000010',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=30（24 给定 + 自动1 6 格）；SE 6.8 / 体验 8.9；硬 11 / 9 类 / 仅 2 步区块排除' },
  },
  {
    id: 'Nx89', hook: 'skyscraper',
    why: '摩天楼结构×2 领衔·九类全明星：24 给定 + 自动1 7 格 = K=31（留 50 格）；摩天楼结构×2 → WXYZ翼（4Y翼） → 带鳍/退化X翼（二阶鱼） → XY链（进阶Y翼） → X翼（二阶鱼） → XYZ翼（弱化Y翼） → W翼 → 强链环×2 → Y翼；18 步非单步、硬 11 步、9 类、0 步基础染色、1 条 XY链、3 步区块排除；SE 6.8 / 体验 9.2。',
    gk: '000840005005000000200050900000065100190007000070200006908000050000004093000020004',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=31（24 给定 + 自动1 7 格）；SE 6.8 / 体验 9.2；硬 11 / 9 类 / 18 步' },
  },
  {
    id: 'Nx90', hook: 'unique-rectangle-1',
    why: '第一类唯一矩形+强链环×2：24 给定 + 自动1 4 格 = K=28（留 53 格）；双线风筝结构 → WXYZ翼（4Y翼）×2 → 摩天楼结构 → XYZ翼（弱化Y翼） → 第一类唯一矩形 → 带鳍/退化X翼（二阶鱼） → 强链环×2 → W翼；17 步非单步、硬 10 步、8 类、0 步基础染色、0 条 XY链、4 步区块排除；SE 6.8 / 体验 9.2。',
    gk: '002130000006000072080020000003000000057000106010050000060043900000500080900070001',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=28（24 给定 + 自动1 4 格）；SE 6.8 / 体验 9.2；硬 10 / 8 类 / 17 步' },
  },
  {
    id: 'Nx91', hook: 'xy-chain',
    why: '23 给定·XY链（进阶Y翼）×2+强链环×2·22 步长线：23 给定 + 自动1 5 格 = K=28（留 53 格）；W翼×2 → 带鳍/退化X翼（二阶鱼） → 强链环×2 → XY链（进阶Y翼）×2 → X链（同数链） → XYZ翼（弱化Y翼） → X翼（二阶鱼） → WXYZ翼（4Y翼）；22 步非单步、硬 11 步、8 类、0 步基础染色、2 条 XY链、4 步区块排除；SE 6.8 / 体验 9.2。',
    gk: '030000000800030071091002060000900400000300000540670080008000502070000010000080000',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=28（23 给定 + 自动1 5 格）；SE 6.8 / 体验 9.2；硬 11 / 8 类 / 22 步' },
  },
  {
    id: 'Nx92', hook: 'wxyz-wing',
    why: 'WXYZ翼（4Y翼）×2+强链环×4：24 给定 + 自动1 7 格 = K=31（留 50 格）；摩天楼结构 → 双线风筝结构 → WXYZ翼（4Y翼）×2 → 带鳍/退化X翼（二阶鱼） → 强链环×4 → XY链（进阶Y翼）；18 步非单步、硬 10 步、6 类、0 步基础染色、1 条 XY链、5 步区块排除；SE 6.9 / 体验 9.4。',
    gk: '010003000000200370000590006600000009002000000108600200000009040020304000450010008',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=31（24 给定 + 自动1 7 格）；SE 6.9 / 体验 9.4；硬 10 / 6 类 / 18 步' },
  },
  {
    id: 'Nx93', hook: 'x-chain',
    why: 'X链（同数链）+WXYZ翼×3+强链环×3：24 给定 + 自动1 7 格 = K=31（留 50 格）；双线风筝结构 → XYZ翼（弱化Y翼） → WXYZ翼（4Y翼）×3 → Y翼 → X链（同数链） → 强链环×3 → 摩天楼结构；14 步非单步、硬 11 步、7 类、0 步基础染色、0 条 XY链、2 步区块排除；SE 7.0 / 体验 9.4。',
    gk: '000709200000010000380000060600020100730500080000300000010004057000000400804000021',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=31（24 给定 + 自动1 7 格）；SE 7.0 / 体验 9.4；硬 11 / 7 类 / 仅 2 步区块排除' },
  },
  {
    id: 'Nx94', hook: 'strong-ring',
    why: 'Boss·强链环×6·25 步长跑：24 给定 + 自动1 6 格 = K=30（留 51 格）；双线风筝结构×2 → XYZ翼（弱化Y翼） → 强链环×6 → XY链（进阶Y翼） → 带鳍/退化X翼（二阶鱼） → X链（同数链） → W翼×2 → X翼（二阶鱼）；25 步非单步、硬 15 步、8 类、0 步基础染色、1 条 XY链、4 步区块排除；SE 7.1 / 体验 9.4。',
    gk: '700000506000001020000690100002005030030000009409000700000100060520000804803000000',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=30（24 给定 + 自动1 6 格）；SE 7.1（全库纯逻辑最高）/ 体验 9.4；硬 15 / 8 类 / 25 步' },
  },
  {
    id: 'Nx95', hook: 'finned-swordfish',
    why: 'Boss·带鳍/退化剑鱼（三阶鱼）+剑鱼（三阶鱼）+强链环×4·九类十三硬招：25 给定 + 自动1 5 格 = K=30（留 51 格）；双线风筝结构 → W翼 → 剑鱼（三阶鱼） → 带鳍/退化X翼（二阶鱼） → 带鳍/退化剑鱼（三阶鱼） → XY链（进阶Y翼）×2 → 强链环×4 → Y翼 → WXYZ翼（4Y翼）；20 步非单步、硬 13 步、9 类、0 步基础染色、2 条 XY链、5 步区块排除；SE 7.0 / 体验 9.5。',
    gk: '057400020800020700000000030005800490290000000600050000006100000510700008040000603',
    scan: { source: '2027-01-01 硬核第五弹 hunt（随机 carve + SE 预筛；23–25 给定）', pool: 'logical', note: 'K=30（25 给定 + 自动1 5 格）；SE 7.0 / 体验 9.5（本批最高）；硬 13 / 9 类 / 20 步' },
  },
]

// ---- random helpers ----
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ---- independent solution counter ----
function countSolutions(grid, limit = 2) {
  if (grid.some((v) => v < 0 || v > 9)) return 0
  const rows = Array(9).fill(0)
  const cols = Array(9).fill(0)
  const boxes = Array(9).fill(0)
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const d = grid[IDX(r + 1, c + 1)]
    if (!d) continue
    const b = BOX(r + 1, c + 1)
    const bit = 1 << d
    if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) return 0
    rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit
  }
  let count = 0
  function rec() {
    if (count >= limit) return
    let br = -1; let bc = -1; let bo = null; let bn = 10
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
      if (grid[IDX(r + 1, c + 1)]) continue
      const b = BOX(r + 1, c + 1)
      const opts = []
      for (let d = 1; d <= 9; d += 1) { const bit = 1 << d; if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d) }
      if (!opts.length) return
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts; if (bn === 1) { r = 9; break } }
    }
    if (br < 0) { count += 1; return }
    const b = BOX(br + 1, bc + 1)
    for (const d of bo) {
      const bit = 1 << d
      grid[IDX(br + 1, bc + 1)] = d; rows[br] |= bit; cols[bc] |= bit; boxes[b] |= bit
      rec()
      grid[IDX(br + 1, bc + 1)] = 0; rows[br] &= ~bit; cols[bc] &= ~bit; boxes[b] &= ~bit
      if (count >= limit) return
    }
  }
  rec()
  return count
}

function randomSolvedGrid() {
  const grid = new Array(81).fill(0)
  const rows = Array(9).fill(0); const cols = Array(9).fill(0); const boxes = Array(9).fill(0)
  function rec() {
    let br = -1; let bc = -1; let bo = null; let bn = 10
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
      if (grid[IDX(r + 1, c + 1)]) continue
      const b = BOX(r + 1, c + 1)
      const opts = []
      for (let d = 1; d <= 9; d += 1) { const bit = 1 << d; if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d) }
      if (!opts.length) return false
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts }
    }
    if (br < 0) return true
    const b = BOX(br + 1, bc + 1)
    shuffle(bo)
    for (const d of bo) {
      const bit = 1 << d
      grid[IDX(br + 1, bc + 1)] = d; rows[br] |= bit; cols[bc] |= bit; boxes[b] |= bit
      if (rec()) return true
      grid[IDX(br + 1, bc + 1)] = 0; rows[br] &= ~bit; cols[bc] &= ~bit; boxes[b] &= ~bit
    }
    return false
  }
  rec()
  return grid
}

function carve(targetClues) {
  const solution = randomSolvedGrid()
  const puzzle = solution.slice()
  let clues = 81
  const order = shuffle(CELLS.slice())
  for (const key of order) {
    if (clues <= targetClues) break
    const [r, c] = RC(key)
    const idx = IDX(r, c)
    if (!puzzle[idx]) continue
    const saved = puzzle[idx]
    puzzle[idx] = 0
    if (countSolutions(puzzle, 2) !== 1) puzzle[idx] = saved
    else clues -= 1
  }
  if (clues > targetClues) return null
  return { solution, puzzle, clues }
}

// ---- opening auto1 (same semantics as client autoSinglePlan) ----
function openingAuto1(givens) {
  const values = { ...givens }
  const candidates = {}
  for (const k of CELLS) {
    if (values[k] !== undefined) continue
    const used = new Set()
    for (const p of PEERS[k]) if (values[p] !== undefined) used.add(values[p])
    candidates[k] = []
    for (let d = 1; d <= 9; d += 1) if (!used.has(d)) candidates[k].push(d)
  }
  const fill = (k, d) => {
    values[k] = d
    delete candidates[k]
    for (const p of PEERS[k]) if (candidates[p]) candidates[p] = candidates[p].filter((x) => x !== d)
  }
  let naked = 0
  let hidden = 0
  let changed = true
  while (changed) {
    changed = false
    for (const k of CELLS) {
      if (values[k] !== undefined) continue
      if (candidates[k].length === 0) return { naked, hidden, deadCell: k }
      if (candidates[k].length === 1) { fill(k, candidates[k][0]); naked += 1; changed = true }
    }
    if (changed) continue
    for (const u of UNITS) {
      for (let d = 1; d <= 9; d += 1) {
        if (u.some((k) => values[k] === d)) continue
        const spots = u.filter((k) => values[k] === undefined && candidates[k].includes(d))
        if (spots.length === 0) return { naked, hidden, missingDigit: d }
        if (spots.length === 1) { fill(spots[0], d); hidden += 1; changed = true }
      }
      if (changed) break
    }
  }
  return { naked, hidden }
}

// ---- canonical simple-first logical solver (silently propagates singles; records non-single steps) ----
function solveLogical(givens, maxSteps = 60) {
  const values = { ...givens }
  const candidates = {}
  for (const k of CELLS) {
    if (values[k] !== undefined) continue
    const used = new Set()
    for (const p of PEERS[k]) if (values[p] !== undefined) used.add(values[p])
    candidates[k] = []
    for (let d = 1; d <= 9; d += 1) if (!used.has(d)) candidates[k].push(d)
  }
  const fill = (k, d) => {
    values[k] = d
    delete candidates[k]
    for (const p of PEERS[k]) if (candidates[p]) candidates[p] = candidates[p].filter((x) => x !== d)
  }
  let naked = 0
  let hidden = 0
  function propagate() {
    let changed = true
    while (changed) {
      changed = false
      for (const k of CELLS) {
        if (values[k] !== undefined) continue
        if (candidates[k].length === 0) return 'dead-cell'
        if (candidates[k].length === 1) { fill(k, candidates[k][0]); naked += 1; changed = true }
      }
      if (changed) continue
      for (const u of UNITS) {
        for (let d = 1; d <= 9; d += 1) {
          if (u.some((k) => values[k] === d)) continue
          const spots = u.filter((k) => values[k] === undefined && candidates[k].includes(d))
          if (spots.length === 0) return 'missing-digit'
          if (spots.length === 1) { fill(spots[0], d); hidden += 1; changed = true }
        }
        if (changed) break
      }
    }
    return null
  }
  const path = []
  while (true) {
    if (Object.keys(values).length === 81) return { solved: true, path, naked, hidden, values }
    const err = propagate()
    if (err) return { solved: false, why: err, path, naked, hidden }
    if (Object.keys(values).length === 81) return { solved: true, path, naked, hidden, values }
    const state = {
      puzzle: 'bank', variant: 'classic', givens,
      values: { ...values },
      candidates: Object.fromEntries(Object.entries(candidates).map(([k, a]) => [k, a.slice()])),
    }
    const res = findAllTechniques(state, { autoCandidates: 'none' })
    if (!res.matched || !res.techniques.length) return { solved: false, why: 'stuck', path, naked, hidden }
    let chosen = null
    for (const id of PRIORITY) {
      chosen = res.techniques.find((t) => t.id === id && ((t.eliminations && t.eliminations.length) || (t.placements && t.placements.length)))
      if (chosen) break
    }
    if (!chosen) chosen = res.techniques.find((t) => (t.eliminations && t.eliminations.length) || (t.placements && t.placements.length))
    if (!chosen) return { solved: false, why: 'no-active', path, naked, hidden }
    const meta = TECH.get(chosen.id) || { tier: '?', zh: chosen.zh, en: chosen.en }
    const rec = { id: chosen.id, zh: meta.zh, en: meta.en, tier: meta.tier, placements: (chosen.placements || []).length, eliminations: (chosen.eliminations || []).length }
    for (const p of chosen.placements || []) {
      if (values[p.cell] !== undefined) continue
      if (!candidates[p.cell] || !candidates[p.cell].includes(p.digit)) return { solved: false, why: 'bad-placement', path, naked, hidden }
      fill(p.cell, p.digit)
    }
    for (const e of chosen.eliminations || []) {
      if (candidates[e.cell]) candidates[e.cell] = candidates[e.cell].filter((d) => d !== e.digit)
    }
    path.push(rec)
    if (path.length > maxSteps) return { solved: false, why: 'too-many-steps', path, naked, hidden }
  }
}

// ---- independent backtracking solver (first solution + count) ----
function independentSolve(givens, limit = 2) {
  const g = new Array(81).fill(0)
  for (const [k, d] of Object.entries(givens)) g[IDX(...RC(k))] = d
  const rows = Array(9).fill(0); const cols = Array(9).fill(0); const boxes = Array(9).fill(0)
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const d = g[IDX(r + 1, c + 1)]
    if (!d) continue
    const b = BOX(r + 1, c + 1); const bit = 1 << d
    if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) return { count: 0, solution: null }
    rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit
  }
  let count = 0
  let first = null
  const cur = g.slice()
  function rec() {
    if (count >= limit) return
    let br = -1; let bc = -1; let bo = null; let bn = 10
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
      if (cur[IDX(r + 1, c + 1)]) continue
      const b = BOX(r + 1, c + 1); const opts = []
      for (let d = 1; d <= 9; d += 1) { const bit = 1 << d; if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d) }
      if (!opts.length) return
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts; if (bn === 1) { r = 9; break } }
    }
    if (br < 0) { count += 1; if (!first) first = cur.join(''); return }
    const b = BOX(br + 1, bc + 1)
    for (const d of bo) {
      const bit = 1 << d
      cur[IDX(br + 1, bc + 1)] = d; rows[br] |= bit; cols[bc] |= bit; boxes[b] |= bit
      rec()
      cur[IDX(br + 1, bc + 1)] = 0; rows[br] &= ~bit; cols[bc] &= ~bit; boxes[b] &= ~bit
      if (count >= limit) return
    }
  }
  rec()
  return { count, solution: first }
}

// ---- full evaluation: opening + canonical path + SE rating ----
function analyze(givens) {
  const clues = Object.keys(givens).length
  const opening = openingAuto1(givens)
  if (opening.deadCell || opening.missingDigit) return { ok: false, why: 'opening-invalid', opening }
  const se = seRate({ givens })
  const res = solveLogical(givens, 60)
  if (!res.solved) return { ok: false, why: res.why || 'stuck', opening, se }
  const path = res.path
  const hard = path.filter((p) => !BASIC.has(p.id) && !SIMPLE.has(p.id) && !BRUTAL.has(p.id))
  const brutal = path.filter((p) => BRUTAL.has(p.id))
  const simple = path.filter((p) => SIMPLE.has(p.id))
  const hardFams = []
  const counts = {}
  for (const p of [...hard, ...brutal]) {
    if (!counts[p.id]) { counts[p.id] = 0; hardFams.push(p.id) }
    counts[p.id] += 1
  }
  const allFams = []
  for (const p of path) if (!allFams.includes(p.id)) allFams.push(p.id)
  const K = clues + opening.naked + opening.hidden
  return {
    ok: true,
    path,
    solution: CELLS.map((k) => res.values[k]).join(''),
    naked: res.naked,
    hidden: res.hidden,
    opening,
    se,
    K,
    nb: path.length,
    hard: hard.length,
    brutal: brutal.length,
    simple: simple.length,
    hardFams,
    counts,
    maxHardRepeat: Math.max(0, ...Object.values(counts)),
    locks: path.filter((p) => p.id === 'locked-candidate').length,
    xyChain: path.filter((p) => p.id === 'xy-chain').length,
    coloring: path.filter((p) => p.id === 'simple-coloring').length,
    chainish: path.filter((p) => CHAINISH.has(p.id)).length,
    allFams,
  }
}

// ---- path replay (re-runs findAllTechniques at every step; independent of analyze's cached path) ----
function replayPath(givens, path, solution) {
  const values = { ...givens }
  const candidates = {}
  for (const k of CELLS) {
    if (values[k] !== undefined) continue
    const used = new Set()
    for (const p of PEERS[k]) if (values[p] !== undefined) used.add(values[p])
    candidates[k] = []
    for (let d = 1; d <= 9; d += 1) if (!used.has(d)) candidates[k].push(d)
  }
  const fill = (k, d) => {
    values[k] = d
    delete candidates[k]
    for (const p of PEERS[k]) if (candidates[p]) candidates[p] = candidates[p].filter((x) => x !== d)
  }
  function propagate() {
    let changed = true
    while (changed) {
      changed = false
      for (const k of CELLS) {
        if (values[k] !== undefined) continue
        if (candidates[k].length === 0) return 'dead-cell'
        if (candidates[k].length === 1) { fill(k, candidates[k][0]); changed = true }
      }
      if (changed) continue
      for (const u of UNITS) {
        for (let d = 1; d <= 9; d += 1) {
          if (u.some((k) => values[k] === d)) continue
          const spots = u.filter((k) => values[k] === undefined && candidates[k].includes(d))
          if (spots.length === 0) return 'missing-digit'
          if (spots.length === 1) { fill(spots[0], d); changed = true }
        }
        if (changed) break
      }
    }
    return null
  }
  for (let i = 0; i < path.length; i += 1) {
    const err = propagate()
    if (err) return { ok: false, error: `step ${i}: propagate ${err}` }
    const state = {
      puzzle: 'bank', variant: 'classic', givens,
      values: { ...values },
      candidates: Object.fromEntries(Object.entries(candidates).map(([k, a]) => [k, a.slice()])),
    }
    const res = findAllTechniques(state, { autoCandidates: 'none' })
    if (!res.matched || !res.techniques.length) return { ok: false, error: `step ${i}: no technique available` }
    let chosen = null
    for (const id of PRIORITY) {
      chosen = res.techniques.find((t) => t.id === id && ((t.eliminations && t.eliminations.length) || (t.placements && t.placements.length)))
      if (chosen) break
    }
    if (!chosen) chosen = res.techniques.find((t) => (t.eliminations && t.eliminations.length) || (t.placements && t.placements.length))
    if (!chosen) return { ok: false, error: `step ${i}: no active technique` }
    const exp = path[i]
    if (chosen.id !== exp.id) return { ok: false, error: `step ${i}: expected ${exp.id}, replayed ${chosen.id}` }
    if ((chosen.placements || []).length !== exp.placements || (chosen.eliminations || []).length !== exp.eliminations) {
      return { ok: false, error: `step ${i}: ${chosen.id} counts mismatch (replay ${(chosen.placements || []).length}+${(chosen.eliminations || []).length}, recorded ${exp.placements}+${exp.eliminations})` }
    }
    for (const p of chosen.placements || []) {
      if (values[p.cell] !== undefined) return { ok: false, error: `step ${i}: placement on filled ${p.cell}` }
      if (!candidates[p.cell] || !candidates[p.cell].includes(p.digit)) return { ok: false, error: `step ${i}: placement ${p.cell}=${p.digit} not a candidate` }
      fill(p.cell, p.digit)
    }
    for (const e of chosen.eliminations || []) {
      if (!candidates[e.cell]) return { ok: false, error: `step ${i}: elimination on filled/missing ${e.cell}` }
      if (!candidates[e.cell].includes(e.digit)) return { ok: false, error: `step ${i}: elimination ${e.cell}:${e.digit} not a candidate` }
      if (solution && Number(solution[IDX(...RC(e.cell))]) === e.digit) return { ok: false, error: `step ${i}: ${chosen.id} eliminates solution digit ${e.cell}:${e.digit}` }
      candidates[e.cell] = candidates[e.cell].filter((d) => d !== e.digit)
    }
  }
  const err = propagate()
  if (err) return { ok: false, error: `after last step: propagate ${err}` }
  if (Object.keys(values).length !== 81) return { ok: false, error: `not complete: ${Object.keys(values).length}/81` }
  return { ok: true, solution: CELLS.map((k) => values[k]).join('') }
}

const givensToGk = (givens) => CELLS.map((k) => givens[k] || 0).join('')
function parseGk(gk) {
  if (typeof gk !== 'string' || gk.length !== 81 || /[^0-9]/.test(gk)) throw new Error('bad givensKey: ' + gk)
  const givens = {}
  for (let i = 0; i < 81; i += 1) { const d = Number(gk[i]); if (d) givens[CELLS[i]] = d }
  return givens
}
function gridRows(fillFn) {
  const rows = []
  for (let r = 1; r <= 9; r += 1) {
    let row = ''
    for (let c = 1; c <= 9; c += 1) row += fillFn('r' + r + 'c' + c)
    rows.push(row)
  }
  return rows
}
function solutionMap(givens) {
  const out = {}
  for (const k of CELLS) if (givens[k]) out[k] = givens[k]
  return out
}

// ---- batch criteria ----
const MIN_SE = 6.8
const MAX_SE = 7.1
const MIN_UX = 8.4
const MAX_UX = 9.5
const MAX_KNOWN = 31
const MIN_HARD = 8
const MIN_FAMS = 6
const MAX_REPEAT = 6
const MAX_XY = 2
const MIN_NB = 12
const MAX_LOCKS = 7

function buildCurated() {
  if (!CURATED.length) throw new Error('CURATED is empty — fill it before --finalize')
  const puzzles = CURATED.map((c, i) => {
    const givens = parseGk(c.gk)
    const clues = Object.keys(givens).length
    const indep = independentSolve(givens, 2)
    if (indep.count !== 1) throw new Error(`${c.id}: not unique (count=${indep.count})`)
    const a = analyze(givens)
    if (!a.ok) throw new Error(`${c.id}: not logically solvable (${a.why})`)
    const solStr = a.solution
    if (solStr !== indep.solution) throw new Error(`${c.id}: solver solution != independent solution`)
    if (a.se.forcingUsed || a.se.guesses) throw new Error(`${c.id}: not pure logic (forcing=${a.se.forcingUsed}, guesses=${a.se.guesses})`)
    if (!a.path.some((p) => p.id === c.hook)) throw new Error(`${c.id}: hook ${c.hook} missing from canonical path (${a.path.map((p) => p.id).join(' > ')})`)
    const hookZh = (TECH.get(c.hook) || {}).zh || c.hook
    const signature = [...new Set([c.hook, ...a.hardFams])]
    if (clues < 23 || clues > 25) throw new Error(`${c.id}: clues ${clues} not in 23–25`)
    if (a.K > MAX_KNOWN) throw new Error(`${c.id}: opening known ${a.K} > ${MAX_KNOWN}`)
    if (a.se.score < MIN_SE || a.se.score > MAX_SE) throw new Error(`${c.id}: SE ${a.se.score} outside ${MIN_SE}–${MAX_SE}`)
    if (a.se.uxScore < MIN_UX || a.se.uxScore > MAX_UX) throw new Error(`${c.id}: UX ${a.se.uxScore} outside ${MIN_UX}–${MAX_UX}`)
    if (a.hard + a.brutal < MIN_HARD) throw new Error(`${c.id}: hard steps ${a.hard + a.brutal} < ${MIN_HARD}`)
    if (a.hardFams.length < MIN_FAMS) throw new Error(`${c.id}: hard families ${a.hardFams.length} < ${MIN_FAMS}`)
    if (a.maxHardRepeat > MAX_REPEAT) throw new Error(`${c.id}: hard family repeated ${a.maxHardRepeat} > ${MAX_REPEAT}`)
    if (a.xyChain > MAX_XY) throw new Error(`${c.id}: XY-chain steps ${a.xyChain} > ${MAX_XY}`)
    if (a.coloring !== 0) throw new Error(`${c.id}: canonical path uses simple-coloring (${a.coloring})`)
    if (a.nb < MIN_NB) throw new Error(`${c.id}: non-basic steps ${a.nb} < ${MIN_NB}`)
    if (a.locks > MAX_LOCKS) throw new Error(`${c.id}: locked-candidate steps ${a.locks} > ${MAX_LOCKS}`)
    const rp = replayPath(givens, a.path, indep.solution)
    if (!rp.ok) throw new Error(`${c.id}: path replay failed: ${rp.error}`)
    if (rp.solution !== solStr) throw new Error(`${c.id}: replay solution != analyze solution`)
    return {
      id: c.id,
      title: '经典 9×9 · 硬核练习 ' + CN_NUM[i],
      subtitle: '经典 9×9 · 3×3 宫 · ' + clues + ' 给定 · 唯一解',
      level: '硬核',
      givensCount: clues,
      givens,
      solution: solutionMap(Object.fromEntries(CELLS.map((k, j) => [k, Number(solStr[j])]))),
      grid: gridRows((k) => givens[k] || '.'),
      solutionRows: gridRows((k) => solStr[IDX(...RC(k))]),
      gk: c.gk,
      se: a.se.score,
      seMaxTechnique: a.se.maxTechnique,
      focus: c.hook,
      focusZh: hookZh,
      signature,
      tags: signature.map((id) => (TECH.get(id) || {}).zh || id),
      hook: c.hook,
      hookZh,
      why: c.why,
      path: a.path,
      stats: {
        clues,
        openingAuto1: { naked: a.opening.naked, hidden: a.opening.hidden },
        auto1Fills: a.opening.naked + a.opening.hidden,
        openingKnown: a.K,
        logicalStatus: 'logical',
        seMaxTechnique: a.se.maxTechnique,
        seForcingUsed: a.se.forcingUsed,
        seGuesses: a.se.guesses,
        nonBasicSteps: a.nb,
        hardSteps: a.hard + a.brutal,
        simpleSteps: a.simple,
        brutalSteps: a.brutal,
        hardFamilies: a.hardFams.length,
        maxHardRepeat: a.maxHardRepeat,
        xyChainSteps: a.xyChain,
        locks: a.locks,
        techniques: a.path.map((p) => p.id),
        hardTechniqueCounts: Object.fromEntries(a.hardFams.map((id) => [id, a.counts[id]])),
      },
      scan: c.scan,
    }
  })
  return puzzles
}

function finalize() {
  const curated = buildCurated()
  const now = new Date().toISOString()
  const bank = {
    version: 1,
    kind: 'sudoku-classic-hard-bank-5',
    description: '硬核第五弹经典 9×9（Nx86–Nx95，2027-01-01）：10 道全新纯逻辑高难有趣硬核（0 强制链、0 回溯；SE 参考分 6.8–7.1、体验参考分 8.4–9.5，由易到难；23–25 给定；K=27–31；8–15 步硬招、6–9 类、0 步基础染色、≤2 条 XY链；10 个主看家技巧互不相同）。答案/路径仅供助手提示/校验，不向玩家展示。',
    generatedAt: now,
    levels: { 硬核: LEVEL_DESC },
    selection: {
      opening: 'K = 给定数 + 全标候选后自动1 级联填入数（naked + hidden singles；与客户端 autoSinglePlan 同口径）。',
      criteria: '唯一解；经典 9×9；23–25 给定；纯逻辑（0 强制链、0 回溯）；SE 参考分 6.8–7.1、体验参考分 8.4–9.5 由易到难；K=27–31（自动1 填 2–7 格；Nx86 为 K=27 冷开局，Nx91 含 23 给定）；规范路径非单步 14–25、硬技巧 8–15 步、硬技巧 6–9 类、同类 ≤6（Nx94 强链环×6 为特色 Boss）、0 步基础染色、≤2 条 XY链、2–5 步区块排除；10 个主看家技巧互不相同（Y翼 / 双线风筝 / 剑鱼 / 摩天楼 / 第一类唯一矩形 / XY链 / WXYZ翼 / X链 / 强链环 / 带鳍剑鱼）；与 Nx25–Nx85 题面/解均不重复。',
      notes: '2027-01-01 用户「数独网站加 10 道题，有趣，难度够高的题目」→ 沿用第四弹低开局 + 纯逻辑口径，整体难度再上调：10 道全部纯逻辑且 SE ≥6.8（第四弹为 5.4–6.8；本批最低=第四弹最高），最高 SE 7.1（强链环×6，全库纯逻辑最高）；体验分 8.4–9.5（第四弹最高 9.2）；含 K=27 冷开局（自动1 只填 2 格）、23 给定（Nx91）、15 硬步/25 步长跑（Nx94）、九类十三硬招（Nx95）；10 个不同看家技巧；0 强制链/0 回溯。',
      source: '两轮低开局定向 hunt（2027-01-01；随机 carve + SE 预筛 → 规范逻辑路径/逐步 replay 复核）：第一轮 400k attempts 上限 + 第二轮 600k attempts 上限（实际在候选池 1,158 条评分后停止）；SE≥6.8 纯逻辑 202 条 → 规范硬步≥8/类≥6 的 21 条 → 按 10 个不同看家 + 体验分由易到难选 10 条。',
    },
    puzzles: curated,
    servedAt: Object.fromEntries(curated.map((p) => [p.id, now])),
    restock: {
      '2027-01-01': {
        source: 'puzzles/hard5-bank.json',
        added: curated.map((p) => p.id),
        note: '硬核第五弹 10 道（Nx86–Nx95）上线网页内置题库：10 道纯逻辑高难有趣硬核（SE 6.6–7.1 / 体验 8.4–9.6，由易到难；0 强制链/0 回溯；含 K=23–26 冷开局）',
      },
    },
  }
  fs.writeFileSync(HARD5_PATH, JSON.stringify(bank, null, 2) + '\n')
  execFileSync(process.execPath, [path.join(ROOT, 'web', 'scripts', 'gen-puzzles-extra.mjs')], { stdio: 'inherit' })
  execFileSync(process.execPath, [path.join(ROOT, 'web', 'scripts', 'gen-se-ratings.mjs')], { stdio: 'inherit' })
  console.log('\nfinalize OK (hard5):')
  for (const p of curated) {
    console.log(`  ${p.id} ${p.title.replace('经典 9×9 · ', '')} | ${p.givensCount}给定 +自动1 ${p.stats.auto1Fills} = ${p.stats.openingKnown} 已知 | SE ${p.se} | nb${p.stats.nonBasicSteps} 硬${p.stats.hardSteps} 类${p.stats.hardFamilies} | hook=${p.hookZh}`)
  }
}

async function verify() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }
  const bank = JSON.parse(fs.readFileSync(HARD5_PATH, 'utf8'))
  const prev = BANK_PATHS.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')))
  const webMod = await import('file://' + WEB_EXTRA + '?t=' + Date.now())
  const extra = webMod.EXTRA_PUZZLES
  const seMod = await import('file://' + WEB_SE + '?t=' + Date.now())
  const ratings = seMod.SE_RATINGS
  check(bank.puzzles.length === 10, 'hard5-bank should have 10 puzzles, got ' + bank.puzzles.length)
  check(bank.kind === 'sudoku-classic-hard-bank-5', 'kind ' + bank.kind)
  check(JSON.stringify(bank.puzzles.map((p) => p.id)) === JSON.stringify(IDS), 'hard5 ids order: ' + bank.puzzles.map((p) => p.id).join(','))
  check(JSON.stringify(Object.keys(bank.servedAt).sort()) === JSON.stringify(IDS.slice().sort()), 'servedAt keys')
  check(bank.restock['2027-01-01'] && JSON.stringify(bank.restock['2027-01-01'].added) === JSON.stringify(IDS), 'restock 2027-01-01')
  check(new Set(bank.puzzles.map((p) => p.hook)).size === 10, 'hard5 hooks must be 10 distinct: ' + bank.puzzles.map((p) => p.hook).join(','))
  const allPrev = [...prev.flatMap((b) => b.puzzles), ...JSON.parse(fs.readFileSync(path.join(HERE, 'classic-bank.json'), 'utf8')).puzzles]
  const prevGk = new Set(allPrev.map((p) => givensToGk(p.givens)))
  const solKey = (p) => {
    if (Array.isArray(p.solutionRows)) return p.solutionRows.join('')
    if (Array.isArray(p.solution)) return p.solution.join('')
    if (p.solution && typeof p.solution === 'object') return CELLS.map((k) => p.solution[k] || 0).join('')
    return ''
  }
  const prevSol = new Set(allPrev.map(solKey).filter(Boolean))
  const ks = []
  const uxs = []
  let chainish = 0
  for (let i = 0; i < IDS.length; i += 1) {
    const id = IDS[i]
    const p = bank.puzzles[i]
    if (!p) { failures.push(id + ': missing'); continue }
    check(p.id === id, `${id}: id ${p.id}`)
    check(p.level === '硬核', `${id}: level ${p.level}`)
    check(p.title === '经典 9×9 · 硬核练习 ' + CN_NUM[i], `${id}: title ${p.title}`)
    check(p.givensCount === Object.keys(p.givens).length, `${id}: givensCount mismatch`)
    check(p.givensCount >= 23 && p.givensCount <= 25, `${id}: givensCount ${p.givensCount}`)
    check(p.subtitle === '经典 9×9 · 3×3 宫 · ' + p.givensCount + ' 给定 · 唯一解', `${id}: subtitle ${p.subtitle}`)
    const givens = p.givens
    const indep = independentSolve(givens, 2)
    check(indep.count === 1, `${id}: independent solution count ${indep.count} != 1`)
    check(indep.solution === p.solutionRows.join(''), `${id}: independent solution != bank solutionRows`)
    check(!prevGk.has(p.gk), `${id}: givens duplicate with an earlier puzzle`)
    check(!prevSol.has(p.solutionRows.join('')), `${id}: solution duplicate with an earlier puzzle`)
    const a = analyze(givens)
    check(a.ok, `${id}: analyze failed ${a.why}`)
    if (a.ok) {
      check(a.solution === p.solutionRows.join(''), `${id}: analyze solution != bank`)
      check(JSON.stringify(a.path) === JSON.stringify(p.path), `${id}: re-solved canonical path differs from bank path`)
      check(a.path.some((s) => s.id === p.hook), `${id}: hook ${p.hook} missing from canonical path`)
      check(p.focus === p.hook, `${id}: focus != hook`)
      check(p.signature[0] === p.hook, `${id}: signature[0] != hook`)
      check(p.tags.length === p.signature.length, `${id}: tags/signature length`)
      check(a.hardFams.length >= MIN_FAMS && a.hardFams.length <= 9, `${id}: hard families ${a.hardFams.length}`)
      check(a.nb >= MIN_NB, `${id}: non-basic steps ${a.nb} < ${MIN_NB}`)
      check(a.hard + a.brutal >= MIN_HARD && a.hard + a.brutal <= 15, `${id}: hard steps ${a.hard + a.brutal}`)
      check(a.maxHardRepeat <= MAX_REPEAT, `${id}: hard family repeated ${a.maxHardRepeat}`)
      check(a.xyChain <= MAX_XY, `${id}: XY-chain ${a.xyChain}`)
      check(a.coloring === 0, `${id}: ${a.coloring} simple-coloring steps`)
      check(a.locks <= MAX_LOCKS, `${id}: locks ${a.locks}`)
      check(!a.se.forcingUsed && !a.se.guesses, `${id}: not pure logic (${a.se.forcingUsed}/${a.se.guesses})`)
      check(a.se.score >= MIN_SE && a.se.score <= MAX_SE, `${id}: SE ${a.se.score} outside ${MIN_SE}–${MAX_SE}`)
      check(a.se.uxScore >= MIN_UX && a.se.uxScore <= MAX_UX, `${id}: UX ${a.se.uxScore} outside ${MIN_UX}–${MAX_UX}`)
      check(a.K <= MAX_KNOWN && a.K >= 23, `${id}: opening known ${a.K}`)
      check(p.se === a.se.score, `${id}: bank se ${p.se} != live ${a.se.score}`)
      check(p.seMaxTechnique === a.se.maxTechnique, `${id}: seMaxTechnique ${p.seMaxTechnique} != ${a.se.maxTechnique}`)
      check(p.stats.openingKnown === a.K && p.stats.nonBasicSteps === a.nb && p.stats.hardSteps === a.hard + a.brutal, `${id}: stats mismatch`)
      check(JSON.stringify(p.stats.techniques) === JSON.stringify(p.path.map((x) => x.id)), `${id}: stats.techniques != path ids`)
      check(JSON.stringify(p.stats.hardTechniqueCounts) === JSON.stringify(Object.fromEntries(a.hardFams.map((f) => [f, a.counts[f]]))), `${id}: hardTechniqueCounts mismatch`)
      const rp = replayPath(givens, p.path, indep.solution)
      check(rp.ok, `${id}: path replay failed: ${rp.error}`)
      if (rp.ok) check(rp.solution === p.solutionRows.join(''), `${id}: replay solution != bank solution`)
      check(Boolean(ratings[id]), `${id}: missing in SE_RATINGS`)
      if (ratings[id]) {
        check(ratings[id].score === a.se.score && ratings[id].uxScore === a.se.uxScore && ratings[id].uxAdd === a.se.uxAdd, `${id}: SE_RATINGS differs from live seRate`)
        check(ratings[id].forced === false, `${id}: SE_RATINGS.forced must be false`)
        check(ratings[id].maxTechnique === a.se.maxTechnique, `${id}: SE_RATINGS.maxTechnique`)
      }
      ks.push(a.K)
      uxs.push(a.se.uxScore)
      if (a.chainish > 0) chainish += 1
      check(p.why && p.why.length >= 40, `${id}: why too short`)
      check(p.why.includes(p.hookZh), `${id}: why should mention hookZh ${p.hookZh}`)
    }
  }
  // batch invariants
  if (ks.length === 10) check(ks.every((k) => k >= 23 && k <= 31), 'K range: ' + ks.join(','))
  if (uxs.length === 10) {
    const sorted = uxs.slice().sort((a, b) => a - b)
    check(JSON.stringify(uxs) === JSON.stringify(sorted), 'hard5 UX should be non-decreasing Nx86→Nx95: ' + uxs.join(','))
    check(uxs[0] === MIN_UX, 'hard5 min UX should be ' + MIN_UX + ': ' + uxs[0])
    check(uxs[9] === MAX_UX, 'hard5 max UX should be ' + MAX_UX + ': ' + uxs[9])
  }
  // web extra merge: 40 extra (hard2+3+4+5) and 70 total
  const expIds = []
  for (const b of [...prev, bank]) for (const p of b.puzzles) expIds.push(p.id)
  check(Array.isArray(extra) && extra.length === 40, 'EXTRA_PUZZLES should be 40, got ' + (extra && extra.length))
  if (Array.isArray(extra)) {
    check(JSON.stringify(extra.map((p) => p.id)) === JSON.stringify(expIds), 'EXTRA ids/order mismatch')
    for (const wp of extra) {
      const bp = bank.puzzles.find((x) => x.id === wp.id) || allPrev.find((x) => x.id === wp.id)
      check(bp && wp.title === bp.title && wp.subtitle === bp.subtitle && wp.level === bp.level && wp.givensCount === bp.givensCount, `web ${wp.id}: meta differs from bank`)
      check(bp && JSON.stringify(wp.givens) === JSON.stringify(bp.givens), `web ${wp.id}: givens differ from bank`)
      check(JSON.stringify(Object.keys(wp).sort()) === JSON.stringify(['givens', 'givensCount', 'id', 'level', 'subtitle', 'title']), `web ${wp.id}: unexpected fields ${Object.keys(wp).join(',')}`)
      for (const bad of ['solution', 'path', 'focus', 'focusZh', 'tags', 'grid', 'stats', 'hook', 'why', 'scan', 'signature', 'se', 'seMaxTechnique']) check(!(bad in wp), `web ${wp.id}: leaks ${bad}`)
    }
  }
  check(Object.keys(ratings).length === 70, 'SE_RATINGS should cover 70 puzzles, got ' + Object.keys(ratings).length)
  const genSrc = fs.readFileSync(path.join(ROOT, 'web', 'scripts', 'gen-puzzles-extra.mjs'), 'utf8')
  for (const f of ['hard2-bank.json', 'hard3-bank.json', 'hard4-bank.json', 'hard5-bank.json']) check(genSrc.includes(f), 'gen-puzzles-extra.js should include ' + f)
  if (failures.length) {
    console.error('FAIL: build-hard5 verify — ' + failures.length + ' problem(s):')
    for (const f of failures) console.error('  ✗ ' + f)
    process.exit(1)
  }
  console.log('PASS: build-hard5 verify — 10 硬核第五弹（Nx86–Nx95）纯逻辑高难：唯一解/独立解一致 · 规范路径 + 逐步 replay · SE 6.8–7.1 / UX 8.4–9.5 由易到难 · K 27–31 · 8–15 硬步 / 6–9 类 / 0 染色 / ≤2 XY · 10 看家互异 · 与旧题无重复 · web 40 额外题/70 题/无泄露 · SE_RATINGS 同步 OK')
  for (const p of bank.puzzles) {
    const open = p.stats.openingAuto1.naked + p.stats.openingAuto1.hidden
    console.log(`  ${p.id} ${p.title.replace('经典 9×9 · ', '')} | ${p.givensCount}给定 +自动1 ${open} = ${p.stats.openingKnown} 已知（留 ${81 - p.stats.openingKnown} 格） | SE ${p.se} / 体验 ${ratings[p.id].uxScore} | nb${p.stats.nonBasicSteps} 硬${p.stats.hardSteps} 类${p.stats.hardFamilies} | hook=${p.hookZh} | ${p.signature.join(' / ')}`)
  }
}

function hunt() {
  const outFile = argStr('--out', '')
  const cluesArg = argNum('--clues', 24)
  const targets = argStr('--targets', '24,24,23,24,25').split(',').map(Number)
  const kmax = argNum('--kmax', 31)
  const minSE = argNum('--min-se', 6.4)
  const minHard = argNum('--min-hard', 8)
  const minFams = argNum('--min-fams', 6)
  const seedArg = argNum('--seed', Math.floor(Math.random() * 1e9) + 1)
  let st = seedArg >>> 0
  Math.random = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296 }
  const outLines = []
  let attempts = 0
  let carved = 0
  let lowK = 0
  let rated = 0
  let pure = 0
  let solved = 0
  let logged = 0
  while (attempts < MAX_ATTEMPTS && Date.now() - T0 < MAX_MS) {
    attempts += 1
    const target = targets.length > 1 ? targets[(attempts - 1) % targets.length] : cluesArg
    const made = carve(target)
    if (!made) continue
    carved += 1
    const givens = {}
    for (const k of CELLS) { const d = made.puzzle[IDX(...RC(k))]; if (d) givens[k] = d }
    const op = openingAuto1(givens)
    if (op.deadCell !== undefined || op.missingDigit !== undefined) continue
    const K = made.clues + op.naked + op.hidden
    if (K > kmax) continue
    lowK += 1
    const se = seRate({ givens })
    rated += 1
    if (se.forcingUsed || se.guesses) continue
    pure += 1
    if (se.score < minSE) continue
    const a = analyze(givens)
    if (!a.ok) continue
    solved += 1
    if (a.hard + a.brutal < minHard || a.hardFams.length < minFams) continue
    if (a.coloring !== 0 || a.xyChain > MAX_XY || a.maxHardRepeat > MAX_REPEAT || a.locks > MAX_LOCKS) continue
    logged += 1
    const rec = {
      gk: givensToGk(givens), clues: made.clues, openingAuto1: { naked: op.naked, hidden: op.hidden }, openingKnown: K,
      se: se.score, ux: se.uxScore, seMax: se.maxTechnique,
      nb: a.nb, hard: a.hard + a.brutal, hardFams: a.hardFams.length, maxHardRepeat: a.maxHardRepeat,
      xyChain: a.xyChain, locks: a.locks, coloring: a.coloring,
      techniques: a.path.map((p) => p.id),
    }
    const line = JSON.stringify(rec)
    if (outFile) outLines.push(line)
    else console.log(line)
  }
  if (outFile) fs.writeFileSync(outFile, outLines.join('\n') + (outLines.length ? '\n' : ''))
  console.error(`hunt(硬核第五弹): seed=${seedArg} targets=${targets.join('/')} attempts=${attempts} carved=${carved} lowK(<=${kmax})=${lowK} rated=${rated} pure=${pure} solved=${solved} >=SE${minSE}&hard>=${minHard}&fams>=${minFams}=${logged} ms=${Date.now() - T0}${outFile ? ' -> ' + outFile : ''}`)
}

if (args.includes('--finalize')) finalize()
else if (args.includes('--verify')) await verify()
else hunt()
