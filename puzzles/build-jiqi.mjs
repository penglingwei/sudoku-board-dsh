#!/usr/bin/env node
/**
 * 奇趣（jiqi）精选题库：给「有意思」的经典 9×9 题做候选搜索、固化入库与复核。
 *
 * 与 build-bank / build-master / build-supreme / build-hell / build-inferno 同口径的
 * 随机 carve + 规范逻辑求解（simple-first PRIORITY，见 puzzles/build-hell.mjs），但目标不同：
 * 奇趣不追求「更难」，而是「有看头」——每道题一个主打看家技巧（鱼/翼/唯一矩形/四数组/双色链…），
 * 而且整条规范路径技巧丰富、不重复、不靠试数/强制链。
 *
 * 用法：
 *   node puzzles/build-jiqi.mjs --finalize
 *       由内置 CURATED 列表（10 道，固定 givensKey）重算并写出 jiqi-bank.json，
 *       合并进 classic-bank.json（Nx36–Nx45 + served + restock；硬核 Nx46–Nx55 归 build-hard.mjs）、写 reference/NxNN.json、
 *       重新生成 web/src/puzzles.js（node web/scripts/gen-puzzles.mjs）。
 *   node puzzles/build-jiqi.mjs --verify
 *       复核 10 道奇趣 + 内置 web 30 题（旧10+奇趣10+硬核10）：独立唯一解/解一致、逐步 replay 规范路径（findAllTechniques）、
 *       reference 同步、web/src/puzzles.js 无答案泄露、served 记录。
 *   node puzzles/build-jiqi.mjs --hunt [--clues 23|24] [--seed N] [--max-attempts N] [--max-seconds N] [--out file.jsonl]
 *       探索模式：随机 carve + 规范逻辑求解，输出候选池 JSONL（候选筛选口径与本次 943 条候选池一致：
 *       rare 技巧或 nb 5–14 且 hard≥2 且 ≥4 种非单步技巧）；不会改任何题库文件。
 *
 * 本次奇趣 10 题来源（两轮 ≈10 万次随机 carve + simple-first 求解）：
 *   初扫（lead）：24 给定 seeds 101–104 ×5000 + 23 给定 seeds 201–204 ×5000 = 40,000 次 → 943 条候选池；
 *   二轮补扫：hunter-rich（23/24 给定 8k attempts 分片 + 5,000 次 22 给定探测）+ hunter-rare（稀有钩子定向探针）
 *     ≈ 6 万次 → 合并去重约 2,700 条已评分候选、104 条独立验证。
 * 再按「每题一个不同主看家技巧 + 路径技巧丰富/不重复 + 无强制链/试数 + 0–3 区块排除 + ≤1 XY 链」精选 10 条，
 * 固化在下方 CURATED（`--finalize` 只从固定 givensKey 重算，不重新随机）；其中 3 条来自二轮池
 * （④ Nx39 剑鱼八步全明星、⑥ Nx41 富 UR2、⑨ Nx44 22 给定·翼与鱼无XY），其余 7 条来自初扫池。
 * 稀有钩子结论、UR1 检测器修正等见 puzzles/README.md 与根 README 的 2026-12-25 段。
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

function rate(givens) {
  const path0 = solveLogical(givens, 10)
  if (!path0.solved) return { ok: false, why: path0.why, path: path0.path }
  const simple = path0.path.filter((p) => SIMPLE.has(p.id))
  const brutal = path0.path.filter((p) => BRUTAL.has(p.id))
  const advanced = path0.path.filter((p) => !SIMPLE.has(p.id) && !BRUTAL.has(p.id) && !BASIC.has(p.id))
  if (!simple.length && !advanced.length && !brutal.length) return { ok: false, why: 'singles-only' }
  if (path0.path.length > 9 || advanced.length > 5) return { ok: false, why: 'tedious' }
  // 地狱: >=5 hard steps, 7-9 non-basic steps, >=4 hard families, and at least
  // one chain/coloring/XY-chain step (not just wings/fish).
  const hard = advanced.length + brutal.length
  if (hard < 5) return { ok: false, why: 'hard-steps<5' }
  if (path0.path.length < 7 || path0.path.length > 9) return { ok: false, why: 'length' }
  if (brutal.length > 2 || advanced.length > 7) return { ok: false, why: 'too-many' }
  const diff = [...new Set([...advanced, ...brutal].map((p) => p.id))]
  if (diff.length < 4) return { ok: false, why: 'low-variety' }
  const chainish = path0.path.filter((p) => ['xy-chain', 'x-chain', 'simple-coloring', 'crane'].includes(p.id)).length
  if (chainish < 1) return { ok: false, why: 'no-chain' }
  const level = '地狱'
  const focusPool = brutal.length ? brutal : advanced.length ? advanced : simple
  const primary = focusPool[0]
  const signature = focusPool.map((p) => p.id).filter((v, i, a) => a.indexOf(v) === i)
  return {
    ok: true, level, primary: primary.id, primaryZh: primary.zh,
    signature, path: path0.path, naked: path0.naked, hidden: path0.hidden,
    solution: path0.values,
    advancedCount: advanced.length, simpleCount: simple.length, brutalCount: brutal.length,
    hardCount: hard,
  }
}


// ---------------------------------------------------------------------------
// 奇趣（jiqi）：候选搜索 / 精选固化 / 复核
// ---------------------------------------------------------------------------

const RARE = new Set([
  'swordfish', 'jellyfish', 'finned-jellyfish', 'crane',
  'unique-rectangle', 'unique-rectangle-1', 'unique-rectangle-2',
  'hidden-quad', 'naked-quad', 'hidden-groups',
  'bug-plus-one', 'x-chain', 'simple-coloring', 'finned-swordfish',
])
const CHAINISH = new Set(['xy-chain', 'x-chain', 'simple-coloring', 'crane'])
const CN_NUM = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩']
const QIQU_IDS = ['Nx36', 'Nx37', 'Nx38', 'Nx39', 'Nx40', 'Nx41', 'Nx42', 'Nx43', 'Nx44', 'Nx45']
const OLD_WEB_IDS = ['Nx25', 'Nx26', 'Nx27', 'Nx28', 'Nx29', 'Nx30', 'Nx33', 'Nx34', 'Nx31', 'Nx32']
// 2026-12-26：网页内置 30 题 = 旧 10 + 奇趣 10 + 硬核 10（Nx46–Nx55，由 build-hard.mjs 固化/复核）
const HARD_WEB_IDS = ['Nx46', 'Nx47', 'Nx48', 'Nx49', 'Nx50', 'Nx51', 'Nx52', 'Nx53', 'Nx54', 'Nx55']
const JIQI_LEVEL_DESC = '奇趣：每题一个主打看家技巧（鱼/翼/唯一矩形/四数组/双色链…），规范路径 6–14 步非单步、≥4 步硬技巧、≥4 种不同硬技巧、不靠强制链/试数；23–24 给定'

// 精选 10 题（固定顺序 = Nx36–Nx45 / 奇趣练习 ①–⑩）。
// 每条的 gk 是 81 位给定串（行优先，0=空）；hook 是本题主打看家技巧（必须出现在规范路径里）；
// why 是后台看点说明（勿提前剧透给玩家）；scan 记录它在 40,000 次扫描候选池里的来源。
const CURATED = [
  {
    id: 'Nx36', hook: 'simple-coloring',
    why: '全明星·无链：0 次区块排除、0 条 XY 链，七步硬技巧全是不同招式——X翼 → 带鳍剑鱼 → W翼 → 基础染色 → Y翼 → 带鳍X翼 → 摩天楼（另含隐性/显性数对各一）。',
    gk: '000200680501700090000000004004000100030000029000004053160030000020001040005020000',
    scan: { shard: 'big-24-103', seed: 103, clues: 24, attempt: 79 },
  },
  {
    id: 'Nx37', hook: 'xy-chain',
    why: '双色链三连：XY链 + X链 + 基础染色同场，另配 XYZ翼/W翼/X翼/Y翼；7 种硬技巧各一次、11 步非单步——最适合用「双色」与「链」工具推演的一题。',
    gk: '060000180004960000098002000010080003005000094002050001400106005000000008000000020',
    scan: { shard: 'big-24-104', seed: 104, clues: 24, attempt: 2802 },
  },
  {
    id: 'Nx38', hook: 'x-chain',
    why: 'X链＋鱼翼工坊：X链 + X翼 + 带鳍X翼 + Y翼 + XYZ翼（23 给定、8 步、无 XY 链）——节奏轻快但五步硬招各不相同。',
    gk: '200003070001460089900102400000050100003001000700000000000690050040000000502000000',
    scan: { shard: 'big-23-201', seed: 201, clues: 23, attempt: 1522 },
  },
  {
    id: 'Nx39', hook: 'swordfish',
    why: '剑鱼八步全明星：双线风筝 → Y翼 → XYZ翼 → W翼 → 剑鱼（三阶鱼，3 处排除）→ 带鳍X翼 → 基础染色（另 1 次区块排除）；8 步 7 类硬技巧全不重复，0 XY链。',
    gk: '200000970000000500000870000010040730608900000030005100000050400000620050061000002',
    scan: { pool: 'round-2', via: 'hunter-rich', bucket: 'no-xy', note: '24 给定 8 步 7 硬 7 家族全不同、0 XY、1 锁' },
  },
  {
    id: 'Nx40', hook: 'finned-swordfish',
    why: '带鳍双鱼·零锁零链：带鳍X翼 + 带鳍剑鱼 + XYZ翼 + 双线风筝 + Y翼，6 步全硬招、无重复、无区块排除、无 XY 链——干净利落的「鱼与翼」小品。',
    gk: '000000207008092000003000000074008005080003001010604002000000000500400700000075038',
    scan: { shard: 'big-24-101', seed: 101, clues: 24, attempt: 3136 },
  },
  {
    id: 'Nx41', hook: 'unique-rectangle-2',
    why: '唯一矩形 II：双线风筝 → W翼 → 第二类唯一矩形（唯一性删 3 处）→ 显性数对 → XYZ翼 → 摩天楼 → 带鳍X翼（另 1 次区块排除）；8 步 6 类硬技巧全不重复、0 XY链。',
    gk: '563014000000800000700005100405000700030000800000506000000020004006000020080073060',
    scan: { pool: 'round-2', via: 'hunter-rich', bucket: 'no-xy', note: '24 给定 8 步 6 硬 6 家族全不同、0 XY、1 锁' },
  },
  {
    id: 'Nx42', hook: 'bug-plus-one',
    why: 'BUG+1 收尾：开局自动1 只填 8 格；随后 摩天楼 → X链 → 带鳍剑鱼 → Y翼 → W翼 → 全双值坟墓 +1（BUG+1 直接落子），6 种硬技巧无重复、无 XY 链。',
    gk: '000900000050306090200000500000704908001030000080050002108500003070000000005008006',
    scan: { shard: 'big-24-104', seed: 104, clues: 24, attempt: 4851 },
  },
  {
    id: 'Nx43', hook: 'naked-quad',
    why: '四数组：显性三数组 → 显性四数组（4 处排除）连击，再有双线风筝 ×2、带鳍X翼、XYZ翼，并以 XY链 收束；23 给定、10 步。',
    gk: '000030000008000039000002006709000000053000004020600000004010020007500080090407300',
    scan: { shard: 'big-23-202', seed: 202, clues: 23, attempt: 3634 },
  },
  {
    id: 'Nx44', hook: 'skyscraper',
    why: '22 给定·翼与鱼无 XY（全库最少给定）：区块排除 → 摩天楼 → 双线风筝 → Y翼 → W翼 → 带鳍X翼 → X翼 → Y翼；8 步 7 硬、6 类硬技巧（Y翼 ×2，其余各一次）、0 XY链。',
    gk: '000006000086090005091000002005040900010000030700100800000000006000003780400000020',
    scan: { pool: 'round-2', via: 'hunter-rich', bucket: 'no-xy (22-given probe)', note: '22 给定探测（168 carved / 143 solved）中唯一 hard≥4 的稀货' },
  },
  {
    id: 'Nx45', hook: 'finned-jellyfish',
    why: '带鳍水母（Boss）：10 步硬招、8 类硬技巧——双线风筝 → X翼 → XYZ翼 → 带鳍X翼 → Y翼 → W翼 → 带鳍水母（四阶鱼，本次唯一）→ XY链 → X翼 → Y翼，全程 14 步非单步；带鳍鱼与四阶鱼齐全，适合压轴。',
    gk: '300070090000020000710003805060000700008000002000004050040068000070900400200500008',
    scan: { shard: 'big-24-103', seed: 103, clues: 24, attempt: 914 },
  },
]

const ROOT = path.resolve(HERE, '..')
const REF_DIR = path.join(ROOT, 'dsh', 'plugins', 'sudoku-board', 'reference')
const BANK_PATH = path.join(ROOT, 'puzzles', 'classic-bank.json')
const JIQI_PATH = path.join(ROOT, 'puzzles', 'jiqi-bank.json')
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

// 完整评估：规范 simple-first 路径 + 奇趣指标（maxSteps 默认 16；--all 复核硬核 17–25 硬步题时放宽）
function analyze(givens, maxSteps = 16) {
  const opening = openingAuto1(givens)
  const res = solveLogical(givens, maxSteps)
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
function replayPath(givens, path) {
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
    if (clues < 22 || clues > 24) throw new Error(`${c.id}: clues ${clues} not in 22–24`)
    return {
      id: c.id,
      level: '奇趣',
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
      },
      scan: c.scan,
      title: '经典 9×9 · 奇趣练习 ' + CN_NUM[i],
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
  const jiqiBank = {
    version: 1,
    kind: 'sudoku-classic-jiqi-bank',
    description: 'Curated "奇趣" classic 9×9 puzzles: each has a distinct featured technique (fish / wings / UR / quad / coloring-chains) and a rich, varied, non-brute-force canonical simple-first solve path. Answers/paths are kept for the assistant (hints/checks) — do not reveal them to the player.',
    generatedAt: now,
    solver: 'puzzles/build-jiqi.mjs',
    levels: { 奇趣: JIQI_LEVEL_DESC },
    selection: {
      pool: 'Round 1 (lead): 40,000 attempts — 24-clue seeds 101–104 + 23-clue seeds 201–204, 5000 each → 943 logged candidates. Round 2: ~60,000 further attempts (hunter-rich: 8k-attempt shards at 23/24 givens + a 5,000-attempt 22-clue probe; hunter-rare: ~7,000 targeted rare-hook probes); merged/deduped ~2,700 scored candidates, 104 independently verified. 3 of the final 10 come from round 2 (Nx39/Nx41/Nx44), 7 from round 1.',
      criteria: 'unique solution; canonical simple-first path (same PRIORITY solver as build-hell); 22–24 givens (chosen: 22×1, 23×2, 24×7); 6–14 non-basic steps (chosen: 6–14); ≥4 hard steps (chosen: 5–10); ≥4 distinct hard families (chosen: 4–8); hard family repeated ≤2; ≤1 XY-chain (chosen: 7 of 10 have 0); 0–3 locked-candidate steps; a standout hook per puzzle — 10 distinct hooks: simple-coloring / xy-chain / x-chain / swordfish / finned-swordfish / unique-rectangle-2 / bug-plus-one / naked-quad / skyscraper / finned-jellyfish',
      rareNotes: 'No canonical-path candidate was found for plain jellyfish, hidden-quad, hidden-groups or generic UR; crane is structurally preempted by x-chain in PRIORITY. UR1 detector was inverted (eliminated the pair-partner extras / the true solution digit); fixed 2026-12-25 and not used in this curated set (naked-quad + UR2 kept instead). Zero-opening (auto1 fills 0) was not found at 23–24 givens.',
      frozen: 'The 10 givensKeys below are frozen in CURATED; --finalize recomputes everything from them (no re-randomization).',
    },
    puzzles: curated,
  }
  fs.writeFileSync(JIQI_PATH, JSON.stringify(jiqiBank, null, 2) + '\n')

  const bank = JSON.parse(fs.readFileSync(BANK_PATH, 'utf8'))
  const oldIds = new Set(curated.map((p) => p.id))
  bank.puzzles = bank.puzzles.filter((p) => !oldIds.has(p.id)).concat(curated)
  bank.levels = bank.levels || {}
  bank.levels['奇趣'] = JIQI_LEVEL_DESC
  bank.generated = bank.generated || {}
  bank.generated.levels = bank.generated.levels || {}
  bank.generated.levels['奇趣'] = curated.length
  bank.generated.puzzles = bank.puzzles.length
  bank.generated.jiqi = {
    source: 'puzzles/build-jiqi.mjs',
    puzzles: curated.length,
    attempts: '~100000 (round 1: 40,000; round 2: ~53,000 hunter-rich incl. 22-clue probe + ~7,000 hunter-rare probes)',
    candidates: '943 round-1 logged + round-2 pool; ~2,700 merged scored; 104 independently verified',
    note: 'curated picks: 7 from round-1 pool + 3 from round-2 pool (Nx39 swordfish 8-step all-star, Nx41 rich UR2, Nx44 22-given wings+fish); frozen as Nx36–Nx45 / 奇趣①–⑩ (2026-12-25)',
  }
  bank.served = Array.isArray(bank.served) ? bank.served : []
  bank.servedAt = bank.servedAt || {}
  for (const p of curated) {
    if (!bank.served.includes(p.id)) bank.served.push(p.id)
    if (!bank.servedAt[p.id]) bank.servedAt[p.id] = now
  }
  bank.restock = bank.restock || {}
  const added = curated.map((p) => p.id)
  bank.restock['2026-12-25'] = {
    source: 'puzzles/build-jiqi.mjs',
    added,
    note: '新增 10 道「奇趣」精选（Nx36–Nx45）上线 GitHub Pages 内置题库；每题一个看家技巧（鱼/翼/唯一矩形/四数组/BUG+1/双色链/带鳍水母），已发/已上网页 → 记入 served，避免 DSH 聊天重复发同一题',
  }
  fs.writeFileSync(BANK_PATH, JSON.stringify(bank, null, 2) + '\n')

  for (const p of curated) {
    fs.writeFileSync(path.join(REF_DIR, p.id + '.json'), JSON.stringify(referenceFor(p), null, 2) + '\n')
  }
  // 顺手补齐题库里缺失的 reference（2026-12-25 发现 Nx28–Nx31 从未写入；只补缺，不覆盖已有）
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
    console.log(`  ${p.id} ${p.title} | ${p.givensCount}给定 nb${p.stats.nonBasicSteps} 硬${p.stats.hardSteps} ${p.signature.join('/')} | hook=${p.hookZh} | open${p.stats.openingAuto1.naked + p.stats.openingAuto1.hidden}`)
  }
}

async function verify() {
  const failures = []
  const check = (cond, msg) => { if (!cond) failures.push(msg) }
  const bank = JSON.parse(fs.readFileSync(BANK_PATH, 'utf8'))
  const jiqi = JSON.parse(fs.readFileSync(JIQI_PATH, 'utf8'))
  const webMod = await import('file://' + WEB_PUZZLES + '?t=' + Date.now())
  const builtin = webMod.BUILTIN_PUZZLES
  const byId = new Map(bank.puzzles.map((p) => [p.id, p]))
  const genSrc = fs.readFileSync(path.join(ROOT, 'web', 'scripts', 'gen-puzzles.mjs'), 'utf8')
  const genIds = [...genSrc.matchAll(/'Nx\d\d'/g)].map((m) => m[0].slice(1, -1))
  const expectedWeb = [...OLD_WEB_IDS, ...QIQU_IDS, ...HARD_WEB_IDS]

  // 1) 题库结构
  check(bank.puzzles.length === bank.generated.puzzles, `bank.generated.puzzles ${bank.generated.puzzles} != puzzles.length ${bank.puzzles.length}`)
  const dup = bank.puzzles.map((p) => p.id).filter((id, i, a) => a.indexOf(id) !== i)
  check(dup.length === 0, 'bank duplicate ids: ' + dup.join(','))
  check(jiqi.puzzles.length === 10, 'jiqi-bank should have 10 puzzles, got ' + jiqi.puzzles.length)
  check(JSON.stringify(jiqi.puzzles) === JSON.stringify(bank.puzzles.filter((p) => QIQU_IDS.includes(p.id))), 'jiqi-bank.json puzzles differ from classic-bank.json 奇趣 entries')

  // 2) 奇趣 10 题：逐题独立唯一解/解一致、规范路径重放、hook、reference、served
  QIQU_IDS.forEach((id, i) => {
    const p = byId.get(id)
    if (!p) { failures.push(`${id}: missing from classic-bank.json`); return }
    check(p.level === '奇趣', `${id}: level ${p.level}`)
    check(p.title === '经典 9×9 · 奇趣练习 ' + CN_NUM[i], `${id}: title ${p.title}`)
    check(p.givensCount === Object.keys(p.givens).length, `${id}: givensCount mismatch`)
    check(p.givensCount >= 22 && p.givensCount <= 24, `${id}: givensCount ${p.givensCount}`)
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
      check(a.hardFams.length >= 4, `${id}: only ${a.hardFams.length} distinct hard families`)
      check(a.nb === p.stats.nonBasicSteps, `${id}: nonBasicSteps ${p.stats.nonBasicSteps} != ${a.nb}`)
      check(a.hard + a.brutal === p.stats.hardSteps, `${id}: hardSteps mismatch`)
      check(a.naked === p.stats.nakedSingles && a.hidden === p.stats.hiddenSingles, `${id}: singles mismatch`)
      check(p.stats.openingAuto1 && p.stats.openingAuto1.naked === a.opening.naked && p.stats.openingAuto1.hidden === a.opening.hidden, `${id}: openingAuto1 mismatch`)
      check(a.maxHardRepeat <= 2, `${id}: hard family repeated ${a.maxHardRepeat} times`)
      check(a.xyChain <= 1, `${id}: ${a.xyChain} XY-chains`)
      check(a.nb >= 6 && a.nb <= 14, `${id}: non-basic steps ${a.nb} outside 6–14`)
      check(a.hard + a.brutal >= 4, `${id}: hard steps ${a.hard + a.brutal} < 4`)
      check(a.locks <= 3, `${id}: locked-candidate steps ${a.locks} > 3`)
      const rp = replayPath(givens, p.path)
      check(rp.ok, `${id}: path replay failed: ${rp.error}`)
      if (rp.ok) check(rp.solution === p.solution.join(''), `${id}: replay solution != bank solution`)
      check(p.why && p.why.length > 10, `${id}: missing why`)
      check(p.focus === p.hook, `${id}: focus != hook`)
    }
    check(bank.served.includes(id), `${id}: not in served`)
    check(Boolean(bank.servedAt && bank.servedAt[id]), `${id}: servedAt missing`)
    // reference 文件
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

  // 2b) --all：复核全题库（Nx01–Nx55）的存储路径在当前检测器下逐步 replay 仍成立、唯一解与 solution 一致
  //     （UR1 检测器 2026-12-25 修正后，用这条确认老题规范路径没有漂移）。
  if (args.includes('--all')) {
    let allOk = 0
    for (const p of bank.puzzles) {
      const ind = independentSolve(p.givens, 2)
      check(ind.count === 1, `${p.id}: independent solution count ${ind.count}`)
      check(ind.solution === p.solution.join(''), `${p.id}: independent solution != bank solution`)
      const rp = replayPath(p.givens, p.path)
      check(rp.ok, `${p.id}: stored path no longer replays: ${rp.error}`)
      if (rp.ok) {
        check(rp.solution === p.solution.join(''), `${p.id}: replay solution != bank solution`)
        allOk += 1
      }
      // 硬核题非单步 17–25 步（总步数可 >16）→ 放宽到 64 步再对规范路径
      const a2 = analyze(p.givens, 64)
      check(a2.ok, `${p.id}: analyze not solved (${a2.why})`)
      if (a2.ok) check(JSON.stringify(a2.path) === JSON.stringify(p.path), `${p.id}: canonical path drifted: ${a2.path.map((x) => x.id).join('>')} vs stored ${p.path.map((x) => x.id).join('>')}`)
    }
    console.log(`  --all: ${allOk}/${bank.puzzles.length} bank puzzles replayed OK`)
  }

  // 3) web/src/puzzles.js 与 gen-puzzles 同步 + 无答案泄露 + 30 题（旧10+奇趣10+硬核10；奇趣在这里验唯一解，硬核由 build-hard.mjs 验）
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
      for (const bad of ['solution', 'path', 'focus', 'focusZh', 'tags', 'grid', 'stats', 'hook', 'why']) check(!(bad in wp), `web ${wp.id}: leaks ${bad}`)
      check(fs.existsSync(path.join(REF_DIR, wp.id + '.json')), `web ${wp.id}: missing reference file`)
      if (bp.level === '奇趣') check(independentSolve(wp.givens, 2).count === 1, `web ${wp.id}: not unique`)
    }
  }
  check(Object.keys(bank.generated.levels || {}).length >= 5 && bank.generated.levels['奇趣'] === 10, 'bank.generated.levels 奇趣 != 10')
  check(bank.restock && bank.restock['2026-12-25'] && bank.restock['2026-12-25'].added.length === 10, 'bank.restock 2026-12-25 missing')
  for (const p of bank.puzzles) {
    check(fs.existsSync(path.join(REF_DIR, p.id + '.json')), `bank ${p.id}: missing reference/${p.id}.json`)
  }

  if (failures.length) {
    console.error('FAIL: verify-bank — ' + failures.length + ' problem(s):')
    for (const f of failures) console.error('  ✗ ' + f)
    process.exit(1)
  }
  console.log(`PASS: build-jiqi verify — 10 奇趣 (unique/independent solution, canonical path replay via findAllTechniques, hook, stats, opening, reference) + web 30 built-ins (order/fields/no-leak/reference) + served/restock OK`)
  const lines = QIQU_IDS.map((id) => {
    const p = byId.get(id)
    return `${p.id} ${p.title.replace('经典 9×9 · ', '')} | ${p.givensCount}给定 | nb${p.stats.nonBasicSteps} 硬${p.stats.hardSteps} | 开局自动1 ${p.stats.openingAuto1.naked + p.stats.openingAuto1.hidden} | hook=${p.hookZh} | ${p.signature.join(' / ')}`
  })
  for (const l of lines) console.log('  ' + l)
}

function hunt() {
  const outIdx = args.indexOf('--out')
  const outFile = outIdx >= 0 ? args[outIdx + 1] : null
  const cluesArg = argNum('--clues', 0)
  const seedArg = argNum('--seed', Math.floor(Math.random() * 1e9) + 1)
  let st = seedArg >>> 0
  Math.random = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296 }
  const outLines = []
  let attempts = 0
  let carved = 0
  let solved = 0
  let logged = 0
  while (attempts < MAX_ATTEMPTS && Date.now() - T0 < MAX_MS) {
    attempts += 1
    const target = cluesArg || [23, 24][Math.floor(Math.random() * 2)]
    const made = carve(target)
    if (!made) continue
    carved += 1
    const givens = {}
    for (const k of CELLS) { const [r, c] = RC(k); const d = made.puzzle[IDX(r, c)]; if (d) givens[k] = d }
    const a = analyze(givens)
    if (!a.ok) continue
    solved += 1
    const rare = a.allFams.filter((f) => RARE.has(f))
    const rich = a.nb >= 5 && a.nb <= 14 && a.hard + a.brutal >= 2 && a.allFams.length >= 4
    if (!rare.length && !rich) continue
    logged += 1
    const rec = {
      gk: givensToGk(givens),
      clues: made.clues,
      nb: a.nb,
      hard: a.hard,
      brutal: a.brutal,
      hardFams: a.hardFams,
      allFams: a.allFams,
      locks: a.locks,
      xyChain: a.xyChain,
      maxHardRepeat: a.maxHardRepeat,
      openingAuto1: a.opening.naked + a.opening.hidden,
      rare,
      path: a.path.map((p) => p.id + '-' + p.eliminations + '/' + p.placements),
    }
    const line = JSON.stringify(rec)
    if (outFile) outLines.push(line)
    else console.log(line)
  }
  if (outFile) fs.writeFileSync(outFile, outLines.join('\n') + (outLines.length ? '\n' : ''))
  console.error(`hunt: seed=${seedArg} clues=${cluesArg || '23/24'} attempts=${attempts} carved=${carved} solved=${solved} logged=${logged} ms=${Date.now() - T0}${outFile ? ' -> ' + outFile : ''}`)
}

if (args.includes('--finalize')) finalize()
else if (args.includes('--verify')) await verify()
else hunt()
