#!/usr/bin/env node
/**
 * 硬核（yinghe / hard）精选题库：按用户默认开局「全标候选 + 双值 + 自动1」验收的 10 道硬核经典 9×9。
 *
 * 背景（2026-12-26 用户反馈）：奇趣 10 题虽然技巧丰富，但「默认打开全标/双值/自动1 后，很多题开局就是 40 几个
 * 已知数，再补个染色基本就解决了，其实不是很难」。所以这一批把「开局自动1 之后剩多少格」列为一等筛选条件：
 *   - 开局已知数 K = 给定数 + 全标候选后自动1 级联填入数（naked + hidden singles；与客户端 autoSinglePlan 同口径）；
 *     硬核 K = 25–31（自动1 只填 1–7 格），留 50–56 格给玩家；
 *   - 开局后规范路径仍需 8–15 步硬技巧（6–9 类不同硬技巧、同类 ≤4、0 步基础染色、≤4 条 XY 链、无强制链/试数）；
 *   - 24 给定为主（Nx47 为 23 给定）；10 题主看家技巧各不相同（剑鱼 / X链 / XYZ翼 / 带鳍剑鱼 / W翼 / 摩天楼 /
 *     X翼 / 第一类唯一矩形 / 带鳍X翼 / XY链）。
 *
 * 用法：
 *   node puzzles/build-hard.mjs --finalize
 *       由内置 CURATED 列表（10 道，固定 givensKey）重算并写出 hard-bank.json，合并进 classic-bank.json
 *       （Nx46–Nx55 + served + restock['2026-12-26']）、写 reference/NxNN.json、重新生成 web/src/puzzles.js。
 *   node puzzles/build-hard.mjs --verify
 *       复核 10 道硬核 + 内置 web 30 题：独立唯一解/解一致、逐步 replay 规范路径（findAllTechniques）、
 *       开局 K 与硬核口径、reference 同步、web/src/puzzles.js 无答案泄露、served/restock 记录。
 *   node puzzles/build-hard.mjs --verify --all
 *       另复核全题库 55 题（Nx01–Nx55）在当前检测器下路径 replay 仍成立、未漂移。
 *   node puzzles/build-hard.mjs --hunt [--clues 24] [--seed N] [--max-attempts N] [--max-seconds N]
 *                              [--kmax 32] [--min-hard 8] [--min-fams 6] [--max-steps 40] [--out file.jsonl]
 *       探索模式（低开局硬候选搜索）：随机 carve → 先算全标+自动1 开局 K → 仅对 K≤kmax 的题跑规范求解 →
 *       记录 hard≥min-hard 且硬技巧类数≥min-fams 的候选；不改任何题库文件。
 *
 * 本次硬核 10 题来源（2026-12-26，三轮低开局定向扫描；与 2026-12-25 奇趣扫描对比）：
 *   run-1：72,000 attempts（24 给定 35,000 + 23 给定 21,000 + 22 给定 16,000）→ 24,405 carved；
 *   run-2：80,000 attempts（24 给定 64,000 + 23 给定 16,000）→ 38,761 carved；
 *   run-3：80,000 attempts（24 给定 64,000 + 23 给定 16,000）→ 38,734 carved；
 *   合计 232,000 attempts / 101,900 carved；低开局硬候选 56 条（新扫 49 + 2026-12-25 旧池按新口径复筛 7；去重 54）。
 * 10 题：run-1 2 条（Nx46、Nx55）、run-2 5 条（Nx48、Nx49、Nx51、Nx52、Nx53）、run-3 2 条（Nx50、Nx54）、
 * 旧池复筛 1 条（Nx47，23 给定·0 XY 链）；固化在下方 CURATED（`--finalize` 只从固定 givensKey 重算，不重新随机）。
 * 注意：Nx49/Nx53 使用 2026-12-25 修正后的第一类唯一矩形（UR1）检测器（旧实现会删掉真解数字）。
 */
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findAllTechniques, TECHNIQUES } from '../dsh/plugins/sudoku-board/lib/techniques.mjs'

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

const CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) CELLS.push('r' + r + 'c' + c)
const RC = (k) => { const m = /^r(\d)c(\d)$/.exec(k); return [Number(m[1]), Number(m[2])] }
const BOX = (r, c) => Math.floor((r - 1) / 3) * 3 + Math.floor((c - 1) / 3)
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
const IDX = (r, c) => (r - 1) * 9 + (c - 1)

// ---- technique tiers / solver priority ----
const TECH = new Map(TECHNIQUES.map((t) => [t.id, t]))
const BASIC = new Set(['last-digit', 'hidden-single', 'hidden-single-box', 'hidden-single-line', 'naked-single'])
const SIMPLE = new Set(['locked-candidate', 'naked-pair', 'hidden-pair', 'naked-triple', 'hidden-triple', 'naked-quad', 'hidden-quad', 'hidden-groups'])
const BRUTAL = new Set(['xy-chain'])
// Preference order when several techniques are available at the same stuck state.
const PRIORITY = [
  'locked-candidate', 'naked-pair', 'hidden-pair', 'naked-triple', 'hidden-triple', 'naked-quad', 'hidden-quad', 'hidden-groups',
  'x-wing', 'skyscraper', 'two-string-kite', 'y-wing', 'xyz-wing', 'w-wing',
  'unique-rectangle-1', 'unique-rectangle-2', 'unique-rectangle', 'bug-plus-one',
  'swordfish', 'finned-x-wing', 'simple-coloring', 'x-chain', 'crane',
  'finned-swordfish', 'jellyfish', 'finned-jellyfish', 'xy-chain',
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
      let opts = []
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d
        if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d)
      }
      if (!opts.length) return
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts; if (bn === 1) { r = 9; break } }
    }
    if (br < 0) { count += 1; return }
    const b = BOX(br + 1, bc + 1)
    for (const d of bo) {
      const bit = 1 << d
      grid[IDX(br + 1, bc + 1)] = d
      rows[br] |= bit; cols[bc] |= bit; boxes[b] |= bit
      rec()
      grid[IDX(br + 1, bc + 1)] = 0
      rows[br] &= ~bit; cols[bc] &= ~bit; boxes[b] &= ~bit
      if (count >= limit) return
    }
  }
  rec()
  return count
}

function randomSolvedGrid() {
  const grid = new Array(81).fill(0)
  const rows = Array(9).fill(0)
  const cols = Array(9).fill(0)
  const boxes = Array(9).fill(0)
  function rec() {
    let br = -1; let bc = -1; let bo = null; let bn = 10
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
      if (grid[IDX(r + 1, c + 1)]) continue
      const b = BOX(r + 1, c + 1)
      const opts = []
      for (let d = 1; d <= 9; d += 1) {
        const bit = 1 << d
        if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d)
      }
      if (!opts.length) return false
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts }
    }
    if (br < 0) return true
    const b = BOX(br + 1, bc + 1)
    shuffle(bo)
    for (const d of bo) {
      const bit = 1 << d
      grid[IDX(br + 1, bc + 1)] = d
      rows[br] |= bit; cols[bc] |= bit; boxes[b] |= bit
      if (rec()) return true
      grid[IDX(br + 1, bc + 1)] = 0
      rows[br] &= ~bit; cols[bc] &= ~bit; boxes[b] &= ~bit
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
  if (clues > targetClues) return null // could not carve deep enough; skip
  return { solution, puzzle, clues }
}

// ---- human-style logical solver ----
function solveLogical(givens, maxSteps = 10) {
  const values = { ...givens }
  const candidates = {}
  for (const k of CELLS) {
    if (values[k] !== undefined) continue
    const used = new Set()
    for (const p of PEERS[k]) if (values[p] !== undefined) used.add(values[p])
    const list = []
    for (let d = 1; d <= 9; d += 1) if (!used.has(d)) list.push(d)
    candidates[k] = list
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
    const filled = Object.keys(values).length
    if (filled === 81) return { solved: true, path, naked, hidden, values }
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
    // Apply placements first (single fills), then eliminations.
    for (const p of chosen.placements || []) {
      if (values[p.cell] !== undefined) continue
      if (!candidates[p.cell] || !candidates[p.cell].includes(p.digit)) return { solved: false, why: 'bad-placement', path, naked, hidden }
      fill(p.cell, p.digit)
    }
    for (const e of chosen.eliminations || []) {
      if (!candidates[e.cell]) continue
      candidates[e.cell] = candidates[e.cell].filter((d) => d !== e.digit)
    }
    path.push(rec)
    if (path.length > maxSteps) return { solved: false, why: 'too-many-steps', path, naked, hidden }
  }
}

// ---------------------------------------------------------------------------
// 硬核（yinghe / hard）：低开局候选搜索 / 精选固化 / 复核
// ---------------------------------------------------------------------------

const CHAINISH = new Set(['xy-chain', 'x-chain', 'simple-coloring', 'crane'])
const CN_NUM = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩']
const QIQU_IDS = ['Nx36', 'Nx37', 'Nx38', 'Nx39', 'Nx40', 'Nx41', 'Nx42', 'Nx43', 'Nx44', 'Nx45']
const HARD_IDS = ['Nx46', 'Nx47', 'Nx48', 'Nx49', 'Nx50', 'Nx51', 'Nx52', 'Nx53', 'Nx54', 'Nx55']
const OLD_WEB_IDS = ['Nx25', 'Nx26', 'Nx27', 'Nx28', 'Nx29', 'Nx30', 'Nx33', 'Nx34', 'Nx31', 'Nx32']
const HARD_LEVEL_DESC = '硬核：按默认「全标 + 双值 + 自动1」实际开局验收——自动落子后已知数 25–31（留 50–56 格），随后仍需 8–15 步硬技巧、6–9 类不同硬技巧、0 步基础染色、≤4 条 XY 链、无强制链/试数；24 给定为主（含 1 道 23 给定）'
const HARD_MAX_KNOWN = 31   // 开局已知数 K = 给定 + 自动1（naked+hidden）上限：留 ≥50 格
const HARD_MIN_HARD = 8     // 开局后硬技巧步数下限
const HARD_MIN_FAMS = 6     // 不同硬技巧类数下限
const HARD_MAX_REPEAT = 4   // 同一硬技巧重复上限
const HARD_MAX_XY = 4       // XY 链步数上限（10 题中 3 题 0 条、6 题 ≤1 条）
const HARD_MIN_NB = 12      // 非单步总步数下限

// 精选 10 题（固定顺序 = Nx46–Nx55 / 硬核练习 ①–⑩）。
// 每条的 gk 是 81 位给定串（行优先，0=空）；hook 是本题主打看家技巧（必须出现在规范路径里）；
// why 是后台看点说明（勿提前剧透给玩家）；scan 记录它的来源（run-1/2/3 分片或 2026-12-25 旧池复筛）。
const CURATED = [
  {
    id: 'Nx46', hook: 'swordfish',
    why: '九类硬招·十二步：开局自动1 只填 5 格（29 已知、留 52 格）；XYZ翼 → XY链 → 双线风筝 → W翼 → 带鳍X翼 → 摩天楼 → 双线风筝 → W翼 → X链 → Y翼 → 剑鱼 → XY链；18 步非单步、9 类硬技巧（每类 ≤2 次）、0 步基础染色、2 条 XY 链、3 步区块排除。',
    gk: '000000102400000690130200080005030068000060000090400000200007030060019040008000000',
    scan: { round: 'run-1', shard: '24-7005', note: '24 给定 + 自动1 5 = 29 已知；H12 / nb18 / 9 类' },
  },
  {
    id: 'Nx47', hook: 'x-chain',
    why: '23 给定·十步无 XY：自动1 填 6 格（29 已知、留 52 格）；Y翼 → 摩天楼 → 双线风筝 → XYZ翼 → X链 → 剑鱼 → W翼×2 → XYZ翼 → 摩天楼；14 步、10 硬、7 类、0 步基础染色、0 条 XY 链、3 步区块排除。2026-12-25 旧池按新口径复筛得到。',
    gk: '130000050000070600060000002009040000000900070000300510008002007010006020920000030',
    scan: { round: 'old-pool', shard: '2026-12-25 verified-pool', note: '23 给定 + 自动1 6 = 29 已知；H10 / nb14 / 7 类 / 0 XY；旧池复筛' },
  },
  {
    id: 'Nx48', hook: 'xyz-wing',
    why: '最冷开局：24 给定 + 自动1 只填 1 格 = 25 已知（留 56 格）；XYZ翼 → W翼 → Y翼 → X链 → XY链 → W翼 → 带鳍X翼 → Y翼（W翼×3、Y翼×2）；17 步、9 硬、6 类、0 步基础染色、1 条 XY 链、4 步区块排除。',
    gk: '000000000027690500008030020000460002000007010405000070080010340000500006004900000',
    scan: { round: 'run-2', shard: '24-8003', note: '24 给定 + 自动1 1 = 25 已知（最冷）；H9 / nb17 / 6 类' },
  },
  {
    id: 'Nx49', hook: 'finned-swordfish',
    why: '自动1 只填 2 格（26 已知、留 55 格）；摩天楼 → 带鳍X翼 → 带鳍剑鱼 → 第一类唯一矩形（UR1）→ W翼 + 4 条 XY 链；16 步、10 硬、7 类、0 步基础染色、4 步区块排除。含 2026-12-25 修正后的 UR1 检测器在真实路径中的一步。',
    gk: '006200501100000009030500000500720800080001070003000004002003000398000000000600200',
    scan: { round: 'run-2', shard: '24-8007', note: '24 给定 + 自动1 2 = 26 已知；H10 / nb16 / 7 类（UR1 + 带鳍剑鱼）' },
  },
  {
    id: 'Nx50', hook: 'w-wing',
    why: '29 已知（自动1 填 5 格、留 52 格）；双线风筝 → 带鳍X翼 → XY链 → X翼 → W翼 → X翼 → Y翼 → XYZ翼 → W翼×2；15 步、10 硬、7 类、0 步基础染色、1 条 XY 链、仅 2 步区块排除。',
    gk: '010900030000030000008106007300000050601090800002060009500000300070001040000800200',
    scan: { round: 'run-3', shard: '24-9006', note: '24 给定 + 自动1 5 = 29 已知；H10 / nb15 / 7 类' },
  },
  {
    id: 'Nx51', hook: 'skyscraper',
    why: '31 已知（自动1 填 7 格、留 50 格）；摩天楼 → 双线风筝 → Y翼 → XYZ翼 → Y翼 → W翼 → 带鳍X翼 → XY链 → 双线风筝 → Y翼（Y翼×3）；13 步、10 硬、7 类、0 步基础染色、1 条 XY 链、仅 2 步区块排除。',
    gk: '008004900500060000047000080020070005806500020000400300350200410000009000000030000',
    scan: { round: 'run-2', shard: '24-8008', note: '24 给定 + 自动1 7 = 31 已知；H10 / nb13 / 7 类' },
  },
  {
    id: 'Nx52', hook: 'x-wing',
    why: '28 已知（自动1 填 4 格、留 53 格）；X翼 → 带鳍X翼×2 → X链 → 双线风筝×2 → XY链 → Y翼；15 步、8 硬、6 类、0 步基础染色、1 条 XY 链、5 步区块排除。',
    gk: '300001002080005040000600000000000400005008120060037000000009300609100250050000070',
    scan: { round: 'run-2', shard: '24-8001', note: '24 给定 + 自动1 4 = 28 已知；H8 / nb15 / 6 类' },
  },
  {
    id: 'Nx53', hook: 'unique-rectangle-1',
    why: '零 XY 链·仅 1 步区块排除：31 已知（自动1 填 7 格、留 50 格，其中 4 格是裸单）；Y翼×3 + XYZ翼 + X链 + 第一类唯一矩形（UR1）+ 双线风筝 + X翼；12 步、8 硬、6 类、0 步基础染色、0 条 XY 链。',
    gk: '007000000002300060300060204000085000600700020003000090080050000109006040006008009',
    scan: { round: 'run-2', shard: '24-8002', note: '24 给定 + 自动1 7 = 31 已知；H8 / nb12 / 6 类 / 0 XY / UR1' },
  },
  {
    id: 'Nx54', hook: 'finned-x-wing',
    why: '十二步八类·长线：30 已知（自动1 填 6 格、留 51 格）；双线风筝×3 + XYZ翼×2 + 带鳍X翼 + X链 + 摩天楼 + W翼 + X翼 + 2 条 XY 链；19 步、12 硬、8 类、0 步基础染色、仅 2 步区块排除。',
    gk: '760004000081000000000030050000052004007000030490000700800000560000270009030069000',
    scan: { round: 'run-3', shard: '24-9007', note: '24 给定 + 自动1 6 = 30 已知；H12 / nb19 / 8 类' },
  },
  {
    id: 'Nx55', hook: 'xy-chain',
    why: 'Boss：15 步硬招、25 步长跑：30 已知（自动1 填 6 格、留 51 格）；双线风筝×3 + Y翼×2 + XYZ翼 + W翼 + 带鳍X翼 + X链×2 + X翼 + 4 条 XY 链；8 类、0 步基础染色、5 步区块排除；适合压轴。',
    gk: '000030006280000710000000080020007000805200060009060030000000800014000009700095400',
    scan: { round: 'run-1', shard: '24-7005', note: '24 给定 + 自动1 6 = 30 已知；H15 / nb25 / 8 类（最长）' },
  },
]

const ROOT = path.resolve(HERE, '..')
const REF_DIR = path.join(ROOT, 'dsh', 'plugins', 'sudoku-board', 'reference')
const BANK_PATH = path.join(ROOT, 'puzzles', 'classic-bank.json')
const HARD_PATH = path.join(ROOT, 'puzzles', 'hard-bank.json')
const WEB_PUZZLES = path.join(ROOT, 'web', 'src', 'puzzles.js')

const givensToGk = (givens) => CELLS.map((k) => givens[k] || 0).join('')
function parseGk(gk) {
  if (typeof gk !== 'string' || gk.length !== 81 || /[^0-9]/.test(gk)) throw new Error('bad givensKey: ' + gk)
  const givens = {}
  for (let i = 0; i < 81; i += 1) { const d = Number(gk[i]); if (d) givens[CELLS[i]] = d }
  return givens
}

// 开局自动1 的填充数（全标候选 → 裸单 + 隐藏单级联；与客户端 autoSinglePlan 口径一致）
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

// 完整评估：规范 simple-first 路径 + 硬核指标
function analyze(givens) {
  const opening = openingAuto1(givens)
  const res = solveLogical(givens, 48)
  if (!res.solved) return { ok: false, why: res.why || 'stuck', opening, path: res.path }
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
  return {
    ok: true,
    path,
    solution: res.values,
    naked: res.naked,
    hidden: res.hidden,
    opening,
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

// 独立回溯：返回 {count, solution}；solution 为 81 位数字串。用于唯一解独立复核（不依赖 techniques 库）。
function independentSolve(givens, limit = 2) {
  const g = new Array(81).fill(0)
  for (const [k, d] of Object.entries(givens)) { const [r, c] = RC(k); g[IDX(r, c)] = d }
  const rows = Array(9).fill(0)
  const cols = Array(9).fill(0)
  const boxes = Array(9).fill(0)
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const d = g[IDX(r + 1, c + 1)]
    if (!d) continue
    const b = BOX(r + 1, c + 1)
    const bit = 1 << d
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
      const b = BOX(r + 1, c + 1)
      const opts = []
      for (let d = 1; d <= 9; d += 1) { const bit = 1 << d; if (!(rows[r] & bit) && !(cols[c] & bit) && !(boxes[b] & bit)) opts.push(d) }
      if (!opts.length) return
      if (opts.length < bn) { bn = opts.length; br = r; bc = c; bo = opts; if (bn === 1) { r = 9; break } }
    }
    if (br < 0) {
      count += 1
      if (!first) first = cur.join('')
      return
    }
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

// 逐步 replay 规范路径：每一步都重新跑 findAllTechniques（不复用 analyze 的求解结果），
// 核对命中技巧与记录一致、删减/落子数一致、最终 81 格 = 解。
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
      // 唯一解红线（UR1 曾反转删真解数字）：任何一步消去都不得删掉该格的唯一解数字。
      if (solution && Number(solution[IDX(...RC(e.cell))]) === e.digit) return { ok: false, error: `step ${i}: ${chosen.id} eliminates solution digit ${e.cell}:${e.digit}` }
      candidates[e.cell] = candidates[e.cell].filter((d) => d !== e.digit)
    }
  }
  const err = propagate()
  if (err) return { ok: false, error: `after last step: propagate ${err}` }
  if (Object.keys(values).length !== 81) return { ok: false, error: `not complete: ${Object.keys(values).length}/81` }
  return { ok: true, solution: CELLS.map((k) => values[k]).join('') }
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

function buildCurated() {
  const puzzles = CURATED.map((c, i) => {
    const givens = parseGk(c.gk)
    const clues = Object.keys(givens).length
    const indep = independentSolve(givens, 2)
    if (indep.count !== 1) throw new Error(`${c.id}: not unique (count=${indep.count})`)
    const a = analyze(givens)
    if (!a.ok) throw new Error(`${c.id}: not logically solvable (${a.why})`)
    const solStr = CELLS.map((k) => a.solution[k]).join('')
    if (solStr !== indep.solution) throw new Error(`${c.id}: solver solution != independent solution`)
    if (!a.path.some((p) => p.id === c.hook)) throw new Error(`${c.id}: hook ${c.hook} missing from canonical path (${a.path.map((p) => p.id).join(' > ')})`)
    const hookZh = (TECH.get(c.hook) || {}).zh || c.hook
    // signature: 主看家技巧排在最前（显性四数组这类 simple 档 hook 也进 signature/tags），其余按路径顺序
    const signature = [...new Set([c.hook, ...(a.hardFams.length ? a.hardFams : a.allFams)])]
    if (clues < 23 || clues > 24) throw new Error(`${c.id}: clues ${clues} not in 23–24`)
    const K = clues + a.opening.naked + a.opening.hidden
    if (K > HARD_MAX_KNOWN) throw new Error(`${c.id}: opening known ${K} > ${HARD_MAX_KNOWN}`)
    if (a.hard + a.brutal < HARD_MIN_HARD) throw new Error(`${c.id}: hard steps ${a.hard + a.brutal} < ${HARD_MIN_HARD}`)
    if (a.hardFams.length < HARD_MIN_FAMS) throw new Error(`${c.id}: hard families ${a.hardFams.length} < ${HARD_MIN_FAMS}`)
    if (a.maxHardRepeat > HARD_MAX_REPEAT) throw new Error(`${c.id}: hard family repeated ${a.maxHardRepeat} > ${HARD_MAX_REPEAT}`)
    if (a.xyChain > HARD_MAX_XY) throw new Error(`${c.id}: XY-chain steps ${a.xyChain} > ${HARD_MAX_XY}`)
    if (a.coloring !== 0) throw new Error(`${c.id}: canonical path uses simple-coloring (${a.coloring}); 硬核 requires 0 coloring steps`)
    if (a.nb < HARD_MIN_NB) throw new Error(`${c.id}: non-basic steps ${a.nb} < ${HARD_MIN_NB}`)
    return {
      id: c.id,
      level: '硬核',
      givensCount: clues,
      focus: c.hook,
      focusZh: hookZh,
      signature,
      tags: signature.map((id) => (TECH.get(id) || {}).zh || id),
      hook: c.hook,
      hookZh,
      why: c.why,
      grid: gridRows((k) => givens[k] || '.'),
      givens,
      solution: gridRows((k) => a.solution[k]),
      path: a.path,
      stats: {
        nakedSingles: a.naked,
        hiddenSingles: a.hidden,
        nonBasicSteps: a.nb,
        advancedSteps: a.hard,
        simpleSteps: a.simple,
        brutalSteps: a.brutal,
        hardSteps: a.hard + a.brutal,
        openingAuto1: { naked: a.opening.naked, hidden: a.opening.hidden },
        openingKnown: K,
        coloringSteps: a.coloring,
      },
      scan: c.scan,
      title: '经典 9×9 · 硬核练习 ' + CN_NUM[i],
      subtitle: '经典 9×9 · 3×3 宫 · ' + clues + ' 给定 · 唯一解',
    }
  })
  return puzzles
}

function referenceFor(p) {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']
  const regions = {}
  for (const [idx, letter] of letters.entries()) {
    const br = Math.floor(idx / 3)
    const bc = idx % 3
    const cells = []
    for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) {
      if (Math.floor((r - 1) / 3) === br && Math.floor((c - 1) / 3) === bc) cells.push('r' + r + 'c' + c)
    }
    regions[letter] = cells
  }
  return { id: p.id, variant: 'classic', title: p.title, subtitle: p.subtitle, regions, givens: p.givens }
}

function finalize() {
  const curated = buildCurated()
  const now = new Date().toISOString()
  const hardBank = {
    version: 1,
    kind: 'sudoku-classic-hard-bank',
    description: 'Curated "硬核" classic 9×9 puzzles, selected and verified against the default UI flow (全标候选 + 双值 + 自动1): after the opening auto-single cascade the board still has only 25–31 known digits (50–56 empty cells), then the canonical simple-first solve needs 8–15 hard steps across 6–9 distinct hard technique families, 0 simple-coloring steps, 0–4 XY-chain steps, no forcing chains and no trial-and-error. Answers/paths are kept for the assistant (hints/checks) — do not reveal them to the player.',
    generatedAt: now,
    solver: 'puzzles/build-hard.mjs',
    levels: { 硬核: HARD_LEVEL_DESC },
    selection: {
      opening: '开局已知数 K = 给定数 + 全标候选后自动1 级联填入数（naked + hidden singles；与客户端 autoSinglePlan 同口径，见 openingAuto1）。K 越小，默认开局后留给玩家的空格越多。',
      pool: '三轮低开局定向随机 carve + 规范求解扫描（2026-12-26；24 给定为主 + 少量 23/22 给定；先算开局 K，仅对 K≤32 的题跑规范求解）：run-1 72,000 attempts / 24,405 carved；run-2 80,000 / 38,761；run-3 80,000 / 38,734；合计 232,000 attempts / 101,900 carved。低开局硬候选池 = 新扫 49 条 + 2026-12-25 旧池按新口径复筛 7 条 = 56 条（去重 54）。最终 10 题：9 条来自新扫（run-1: Nx46/Nx55；run-2: Nx48/Nx49/Nx51/Nx52/Nx53；run-3: Nx50/Nx54），1 条（Nx47）为旧池复筛（23 给定·0 XY 链）。',
      criteria: 'unique solution; classic 9×9; 23–24 给定（Nx47 = 23 给定，其余 24）; 全标+自动1 开局后 K = 25–31（实测 29,29,25,26,29,31,28,31,30,30；自动1 只填 1–7 格；留 50–56 格）; 规范路径 12–25 步非单步、8–15 步硬技巧、6–9 类硬技巧（每类 ≤4 次）、0 步基础染色、0–4 条 XY 链、1–5 步区块排除、无强制链/试数; 10 题主看家技巧各不相同（剑鱼 / X链 / XYZ翼 / 带鳍剑鱼 / W翼 / 摩天楼 / X翼 / 第一类唯一矩形 / 带鳍X翼 / XY链）。',
      notes: '与 2026-12-25「奇趣」的区别：奇趣按技巧看点选，开局自动1 后常已有 38–49 个已知数（24 给定 + 14–26 自动落子）；硬核把「开局后已知数」列为一等筛选条件（≤31，即自动1 只填 1–7 格），并按默认 全标+双值+自动1 的体验把硬技巧拉到 8–15 步、0 步基础染色。Nx49/Nx53 使用 2026-12-25 修正后的第一类唯一矩形（UR1）检测器（旧实现会删掉真解数字）。',
      frozen: 'The 10 givensKeys below are frozen in CURATED; --finalize recomputes everything from them (no re-randomization). --hunt 可用同样的「低开局」口径继续探索候选（--kmax/--min-hard/--min-fams/--clues/--out）。',
    },
    puzzles: curated,
  }
  fs.writeFileSync(HARD_PATH, JSON.stringify(hardBank, null, 2) + '\n')

  const bank = JSON.parse(fs.readFileSync(BANK_PATH, 'utf8'))
  const oldIds = new Set(curated.map((p) => p.id))
  bank.puzzles = bank.puzzles.filter((p) => !oldIds.has(p.id)).concat(curated)
  bank.levels = bank.levels || {}
  bank.levels['硬核'] = HARD_LEVEL_DESC
  bank.generated = bank.generated || {}
  bank.generated.levels = bank.generated.levels || {}
  bank.generated.levels['硬核'] = curated.length
  bank.generated.puzzles = bank.puzzles.length
  bank.generated.hard = {
    source: 'puzzles/build-hard.mjs',
    puzzles: curated.length,
    attempts: '232,000 (run-1 72,000 + run-2 80,000 + run-3 80,000; 24-clue main + 23/22-clue probes)',
    carved: '101,900 carved; 56 low-opening hard candidates (49 new + 7 old-pool re-screen), 54 unique',
    note: 'low-opening hard picks: 9 new (run-1: Nx46/Nx55; run-2: Nx48/Nx49/Nx51/Nx52/Nx53; run-3: Nx50/Nx54) + 1 old-pool re-screen (Nx47); frozen as Nx46–Nx55 / 硬核①–⑩ (2026-12-26)',
  }
  bank.served = Array.isArray(bank.served) ? bank.served : []
  bank.servedAt = bank.servedAt || {}
  for (const p of curated) {
    if (!bank.served.includes(p.id)) bank.served.push(p.id)
    if (!bank.servedAt[p.id]) bank.servedAt[p.id] = now
  }
  bank.restock = bank.restock || {}
  bank.restock['2026-12-26'] = {
    source: 'puzzles/build-hard.mjs',
    added: curated.map((p) => p.id),
    note: '新增 10 道「硬核」题（Nx46–Nx55）上线 GitHub Pages 内置题库：按用户默认 全标+双值+自动1 实际开局验收——自动落子后已知数 25–31（留 50–56 格）、随后仍需 8–15 步硬技巧、6–9 类、0 步基础染色、无强制链/试数；已上网页 → 记入 served，避免 DSH 聊天重复发同一题',
  }
  fs.writeFileSync(BANK_PATH, JSON.stringify(bank, null, 2) + '\n')

  for (const p of curated) {
    fs.writeFileSync(path.join(REF_DIR, p.id + '.json'), JSON.stringify(referenceFor(p), null, 2) + '\n')
  }
  // 补齐题库里缺失的 reference（只补缺，不覆盖已有）
  for (const p of bank.puzzles) {
    const f = path.join(REF_DIR, p.id + '.json')
    if (!fs.existsSync(f)) {
      fs.writeFileSync(f, JSON.stringify(referenceFor(p), null, 2) + '\n')
      console.log('  + reference/' + p.id + '.json (补齐缺失)')
    }
  }
  execFileSync(process.execPath, [path.join(ROOT, 'web', 'scripts', 'gen-puzzles.mjs')], { stdio: 'inherit' })
  console.log('\nfinalize OK:')
  for (const p of curated) {
    console.log(`  ${p.id} ${p.title} | ${p.givensCount}给定 +自动1 ${p.stats.openingAuto1.naked + p.stats.openingAuto1.hidden} = ${p.stats.openingKnown} 已知 | nb${p.stats.nonBasicSteps} 硬${p.stats.hardSteps} | ${p.signature.join('/')} | hook=${p.hookZh}`)
  }
}

async function verify() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }
  const bank = JSON.parse(fs.readFileSync(BANK_PATH, 'utf8'))
  const hard = JSON.parse(fs.readFileSync(HARD_PATH, 'utf8'))
  const webMod = await import('file://' + WEB_PUZZLES + '?t=' + Date.now())
  const builtin = webMod.BUILTIN_PUZZLES
  const byId = new Map(bank.puzzles.map((p) => [p.id, p]))
  const genSrc = fs.readFileSync(path.join(ROOT, 'web', 'scripts', 'gen-puzzles.mjs'), 'utf8')
  const genIds = [...genSrc.matchAll(/'Nx\d\d'/g)].map((m) => m[0].slice(1, -1))
  const expectedWeb = [...OLD_WEB_IDS, ...QIQU_IDS, ...HARD_IDS]

  // 1) 题库结构
  check(bank.puzzles.length === 55, `bank should have 55 puzzles, got ${bank.puzzles.length}`)
  check(bank.puzzles.length === bank.generated.puzzles, `bank.generated.puzzles ${bank.generated.puzzles} != puzzles.length ${bank.puzzles.length}`)
  const dup = bank.puzzles.map((p) => p.id).filter((id, i, a) => a.indexOf(id) !== i)
  check(dup.length === 0, 'bank duplicate ids: ' + dup.join(','))
  check(hard.puzzles.length === 10, 'hard-bank should have 10 puzzles, got ' + hard.puzzles.length)
  check(JSON.stringify(hard.puzzles) === JSON.stringify(bank.puzzles.filter((p) => HARD_IDS.includes(p.id))), 'hard-bank.json puzzles differ from classic-bank.json 硬核 entries')
  check(JSON.stringify(HARD_IDS) === JSON.stringify(bank.puzzles.filter((p) => p.level === '硬核').map((p) => p.id)), '硬核 ids in bank: ' + bank.puzzles.filter((p) => p.level === '硬核').map((p) => p.id).join(','))
  check(new Set(hard.puzzles.map((p) => p.hook)).size === 10, '硬核 focus/hook techniques are not 10 distinct: ' + hard.puzzles.map((p) => p.hook).join(','))

  // 2) 硬核 10 题：独立唯一解/解一致、规范路径重放、开局 K 口径、看家技巧、reference、served
  const ks = []
  const hs = []
  HARD_IDS.forEach((id, i) => {
    const p = byId.get(id)
    if (!p) { failures.push(`${id}: missing from classic-bank.json`); return }
    check(p.level === '硬核', `${id}: level ${p.level}`)
    check(p.title === '经典 9×9 · 硬核练习 ' + CN_NUM[i], `${id}: title ${p.title}`)
    check(p.givensCount === Object.keys(p.givens).length, `${id}: givensCount mismatch`)
    check(p.givensCount >= 23 && p.givensCount <= 24, `${id}: givensCount ${p.givensCount}`)
    check(p.subtitle.includes(p.givensCount + ' 给定'), `${id}: subtitle ${p.subtitle}`)
    const givens = p.givens
    const indep = independentSolve(givens, 2)
    check(indep.count === 1, `${id}: independent solution count ${indep.count} != 1`)
    check(indep.solution === p.solution.join(''), `${id}: independent solution != bank solution`)
    const a = analyze(givens)
    check(a.ok, `${id}: analyze failed ${a.why}`)
    if (a.ok) {
      check(JSON.stringify(a.path) === JSON.stringify(p.path), `${id}: re-solved canonical path differs from bank path`)
      check(a.path.some((s) => s.id === p.hook), `${id}: hook ${p.hook} missing from canonical path`)
      check(p.focus === p.hook, `${id}: focus != hook`)
      check(a.hardFams.length >= HARD_MIN_FAMS, `${id}: only ${a.hardFams.length} distinct hard families`)
      check(a.nb === p.stats.nonBasicSteps, `${id}: nonBasicSteps ${p.stats.nonBasicSteps} != ${a.nb}`)
      check(a.hard + a.brutal === p.stats.hardSteps, `${id}: hardSteps mismatch`)
      check(a.naked === p.stats.nakedSingles && a.hidden === p.stats.hiddenSingles, `${id}: singles mismatch`)
      check(p.stats.openingAuto1 && p.stats.openingAuto1.naked === a.opening.naked && p.stats.openingAuto1.hidden === a.opening.hidden, `${id}: openingAuto1 mismatch`)
      const open = a.opening.naked + a.opening.hidden
      const K = p.givensCount + open
      ks.push(K); hs.push(a.hard + a.brutal)
      check(K === p.stats.openingKnown, `${id}: openingKnown stats ${p.stats.openingKnown} != ${K}`)
      check(K <= HARD_MAX_KNOWN, `${id}: opening known ${K} > ${HARD_MAX_KNOWN}`)
      check(K >= 25, `${id}: opening known ${K} < 25`)
      check(open <= 7, `${id}: auto1 opening fills ${open} > 7`)
      check(a.hard + a.brutal >= HARD_MIN_HARD, `${id}: hard steps ${a.hard + a.brutal} < ${HARD_MIN_HARD}`)
      check(a.nb >= HARD_MIN_NB, `${id}: non-basic steps ${a.nb} < ${HARD_MIN_NB}`)
      check(a.maxHardRepeat <= HARD_MAX_REPEAT, `${id}: hard family repeated ${a.maxHardRepeat} times`)
      check(a.xyChain <= HARD_MAX_XY, `${id}: ${a.xyChain} XY-chains`)
      check(a.coloring === 0, `${id}: ${a.coloring} simple-coloring steps (硬核 requires 0)`)
      check((p.stats.coloringSteps ?? 0) === 0, `${id}: stats.coloringSteps != 0`)
      check(a.locks <= 5, `${id}: locked-candidate steps ${a.locks} > 5`)
      const rp = replayPath(givens, p.path, indep.solution)
      check(rp.ok, `${id}: path replay failed: ${rp.error}`)
      if (rp.ok) check(rp.solution === p.solution.join(''), `${id}: replay solution != bank solution`)
      check(p.why && p.why.length > 10, `${id}: missing why`)
    }
    check(bank.served.includes(id), `${id}: not in served`)
    check(Boolean(bank.servedAt && bank.servedAt[id]), `${id}: servedAt missing`)
    const refFile = path.join(REF_DIR, id + '.json')
    if (!fs.existsSync(refFile)) failures.push(`${id}: reference/${id}.json missing`)
    else {
      const ref = JSON.parse(fs.readFileSync(refFile, 'utf8'))
      check(ref.id === id && ref.variant === 'classic', `${id}: reference id/variant`)
      check(JSON.stringify(ref.givens) === JSON.stringify(givens), `${id}: reference givens differ from bank`)
      check(ref.title === p.title && ref.subtitle === p.subtitle, `${id}: reference title/subtitle differ`)
      const regionCells = Object.values(ref.regions || {}).flat()
      check(regionCells.length === 81 && new Set(regionCells).size === 81, `${id}: reference regions not a 81-cell partition`)
    }
  })
  // 硬核整体口径（10 题一起看）
  if (ks.length === 10 && hs.length === 10) {
    const avgK = ks.reduce((x, y) => x + y, 0) / 10
    const avgH = hs.reduce((x, y) => x + y, 0) / 10
    check(avgK <= 29, `avg opening known ${avgK.toFixed(2)} > 29`)
    check(ks.filter((k) => k <= 30).length >= 8, `only ${ks.filter((k) => k <= 30).length} puzzles with K <= 30`)
    check(avgH >= 10, `avg hard steps ${avgH.toFixed(2)} < 10`)
    check(hs.filter((h) => h >= 10).length >= 7, `only ${hs.filter((h) => h >= 10).length} puzzles with hard >= 10`)
    check(HARD_IDS.filter((id) => byId.get(id) && byId.get(id).givensCount === 23).join(',') === 'Nx47', '23-given 硬核 puzzle should be Nx47')
  }

  // 2b) --all：复核全题库（Nx01–Nx55）的存储路径在当前检测器下逐步 replay 仍成立、唯一解一致、路径未漂移
  //     （含 2026-12-25 UR1 修正后的 Nx49/Nx53 UR1 路径）。
  if (args.includes('--all')) {
    let allOk = 0
    for (const p of bank.puzzles) {
      const ind = independentSolve(p.givens, 2)
      check(ind.count === 1, `${p.id}: independent solution count ${ind.count}`)
      check(ind.solution === p.solution.join(''), `${p.id}: independent solution != bank solution`)
      const rp = replayPath(p.givens, p.path, ind.solution)
      check(rp.ok, `${p.id}: stored path no longer replays: ${rp.error}`)
      if (rp.ok) {
        check(rp.solution === p.solution.join(''), `${p.id}: replay solution != bank solution`)
        allOk += 1
      }
      const a2 = analyze(p.givens)
      check(a2.ok, `${p.id}: analyze not solved (${a2.why})`)
      if (a2.ok) check(JSON.stringify(a2.path) === JSON.stringify(p.path), `${p.id}: canonical path drifted: ${a2.path.map((x) => x.id).join('>')} vs stored ${p.path.map((x) => x.id).join('>')}`)
    }
    console.log(`  --all: ${allOk}/${bank.puzzles.length} bank puzzles replayed OK`)
  }

  // 3) web/src/puzzles.js 与 gen-puzzles 同步 + 无答案泄露 + 30 题都可解（唯一解）
  check(Array.isArray(builtin) && builtin.length === 30, `web BUILTIN_PUZZLES length ${builtin && builtin.length} != 30`)
  if (Array.isArray(builtin)) {
    check(JSON.stringify(builtin.map((p) => p.id)) === JSON.stringify(expectedWeb), `web ids/order mismatch: ${builtin.map((p) => p.id).join(',')}`)
    check(JSON.stringify(genIds) === JSON.stringify(expectedWeb), `gen-puzzles IDS mismatch: ${genIds.join(',')}`)
    for (const wp of builtin) {
      const bp = byId.get(wp.id)
      if (!bp) { failures.push(`web ${wp.id}: missing from bank`); continue }
      check(wp.title === bp.title && wp.subtitle === bp.subtitle && wp.level === bp.level && wp.givensCount === bp.givensCount, `web ${wp.id}: meta differs from bank`)
      check(JSON.stringify(wp.givens) === JSON.stringify(bp.givens), `web ${wp.id}: givens differ from bank`)
      check(JSON.stringify(Object.keys(wp).sort()) === JSON.stringify(['givens', 'givensCount', 'id', 'level', 'subtitle', 'title']), `web ${wp.id}: unexpected exported fields ${Object.keys(wp).join(',')}`)
      for (const bad of ['solution', 'path', 'focus', 'focusZh', 'tags', 'grid', 'stats', 'hook', 'why', 'scan']) check(!(bad in wp), `web ${wp.id}: leaks ${bad}`)
      check(fs.existsSync(path.join(REF_DIR, wp.id + '.json')), `web ${wp.id}: missing reference file`)
      if (bp.level === '硬核') check(independentSolve(wp.givens, 2).count === 1, `web ${wp.id}: not unique`)
    }
  }
  check(Object.keys(bank.generated.levels || {}).length >= 6, 'bank.generated.levels missing tiers')
  check(bank.generated.levels['奇趣'] === 10, 'bank.generated.levels 奇趣 != 10')
  check(bank.generated.levels['硬核'] === 10, 'bank.generated.levels 硬核 != 10')
  check(bank.restock && bank.restock['2026-12-25'] && bank.restock['2026-12-25'].added.length === 10, 'bank.restock 2026-12-25 missing')
  check(bank.restock && bank.restock['2026-12-26'] && bank.restock['2026-12-26'].added.length === 10, 'bank.restock 2026-12-26 missing')
  check(bank.levels && /硬核/.test(bank.levels['硬核'] || ''), 'bank.levels 硬核 missing')
  for (const p of bank.puzzles) {
    check(fs.existsSync(path.join(REF_DIR, p.id + '.json')), `bank ${p.id}: missing reference/${p.id}.json`)
  }

  if (failures.length) {
    console.error('FAIL: verify-hard — ' + failures.length + ' problem(s):')
    for (const f of failures) console.error('  ✗ ' + f)
    process.exit(1)
  }
  console.log(`PASS: build-hard verify — 10 硬核 (K=25–31 opening known, 8–15 hard steps, 6–9 families, 0 coloring; independent solution + step replay + reference) + web 30 built-ins (order/fields/no-leak/reference) + served/restock OK`)
  for (const id of HARD_IDS) {
    const p = byId.get(id)
    const open = p.stats.openingAuto1.naked + p.stats.openingAuto1.hidden
    console.log(`  ${p.id} ${p.title.replace('经典 9×9 · ', '')} | ${p.givensCount}给定 +自动1 ${open} = ${p.stats.openingKnown} 已知（留 ${81 - p.stats.openingKnown} 格） | nb${p.stats.nonBasicSteps} 硬${p.stats.hardSteps} | 0 染色 | hook=${p.hookZh} | ${p.signature.join(' / ')}`)
  }
}

function hunt() {
  const outFile = argStr('--out', '')
  const cluesArg = argNum('--clues', 24)
  const kmax = argNum('--kmax', 32)
  const minHard = argNum('--min-hard', 8)
  const minFams = argNum('--min-fams', 6)
  const maxSteps = argNum('--max-steps', 40)
  const seedArg = argNum('--seed', Math.floor(Math.random() * 1e9) + 1)
  let st = seedArg >>> 0
  Math.random = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296 }
  const outLines = []
  let attempts = 0
  let carved = 0
  let lowK = 0
  let solved = 0
  let logged = 0
  while (attempts < MAX_ATTEMPTS && Date.now() - T0 < MAX_MS) {
    attempts += 1
    const made = carve(cluesArg)
    if (!made) continue
    carved += 1
    const givens = {}
    for (const k of CELLS) { const [r, c] = RC(k); const d = made.puzzle[IDX(r, c)]; if (d) givens[k] = d }
    const op = openingAuto1(givens)
    if (op.deadCell !== undefined || op.missingDigit !== undefined) continue
    const K = made.clues + op.naked + op.hidden
    if (K > kmax) continue
    lowK += 1
    const res = solveLogical(givens, maxSteps)
    if (!res.solved) continue
    solved += 1
    const path = res.path
    const brutal = path.filter((p) => BRUTAL.has(p.id))
    const hardOnly = path.filter((p) => !BASIC.has(p.id) && !SIMPLE.has(p.id) && !BRUTAL.has(p.id))
    const hard = [...hardOnly, ...brutal]
    const fams = hard.map((p) => p.id)
    const famSet = [...new Set(fams)]
    if (hard.length < minHard || famSet.length < minFams) continue
    logged += 1
    const counts = {}
    for (const f of fams) counts[f] = (counts[f] || 0) + 1
    const rec = {
      gk: givensToGk(givens),
      clues: made.clues,
      openingAuto1: { naked: op.naked, hidden: op.hidden },
      openingKnown: K,
      solution: CELLS.map((k) => res.values[k] || 0).join(''),
      nb: path.length,
      hard: hard.length,
      brutal: brutal.length,
      hardFams: famSet,
      counts,
      maxHardRepeat: Math.max(0, ...Object.values(counts)),
      locks: path.filter((p) => p.id === 'locked-candidate').length,
      xyChain: path.filter((p) => p.id === 'xy-chain').length,
      coloring: path.filter((p) => p.id === 'simple-coloring').length,
      path: path.map((p) => p.id),
    }
    const line = JSON.stringify(rec)
    if (outFile) outLines.push(line)
    else console.log(line)
  }
  if (outFile) fs.writeFileSync(outFile, outLines.join('\n') + (outLines.length ? '\n' : ''))
  console.error(`hunt(硬核): seed=${seedArg} clues=${cluesArg} attempts=${attempts} carved=${carved} lowK(<=${kmax})=${lowK} solved=${solved} logged=${logged} ms=${Date.now() - T0}${outFile ? ' -> ' + outFile : ''}`)
}

if (args.includes('--finalize')) finalize()
else if (args.includes('--verify')) await verify()
else hunt()
