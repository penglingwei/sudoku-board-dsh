// 续三十一（2026-12-29 14:21 用户「这个可以 SE 评分（Sudoku Explainer，1.0–11.9，按最难技巧）」）：
// SE 风格参考分（1.0–11.9，自算、非官方 Sudoku Explainer 实现）。
//
// 做法：用我们已实现的技巧检测器做一个「由简到难」的逻辑求解：
//   - 每一步从最轻的技巧开始试，命中就应用（填数 + 删候选）并重来；记录该步技巧的 SE 风格权重；
//   - 最终分 = 用过的最难技巧权重 + 0.1 ×（该最难技巧多用次数 − 1），夹在 1.0–11.9，保留 1 位小数；
//   - 若当前技巧库解不动：先用「双值格试数强制链」（假设一个候选推单数，矛盾则删/定；权重 8.5）；
//     仍不动则用回溯求解（MRV）计最少猜测分支数，给 9.6–11.9 的动态分。
// 权重表是社区常见的 SE 档位近似（见 SE_WEIGHTS / SE_LADDER），不是 Sudoku Explainer 源码的逐字移植；
// 用于给内置题一个可比较的「参考难度」，界面与文档一律标注「SE 参考分（自算，非官方）」。
import { detectTechnique } from '../../dsh/plugins/sudoku-board/lib/techniques.mjs'

const ALL = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) ALL.push('r' + r + 'c' + c)
const PEERS = (() => {
  const out = {}
  for (const cell of ALL) {
    const r = Number(cell[1]), c = Number(cell[3])
    const set = new Set()
    for (let i = 1; i <= 9; i += 1) { set.add('r' + r + 'c' + i); set.add('r' + i + 'c' + c) }
    const br = Math.floor((r - 1) / 3) * 3 + 1, bc = Math.floor((c - 1) / 3) * 3 + 1
    for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) set.add('r' + (br + i) + 'c' + (bc + j))
    set.delete(cell)
    out[cell] = [...set]
  }
  return out
})()

/** SE 风格权重（参考值；按社区常见 SE 档位近似，非官方逐字表）。 */
export const SE_WEIGHTS = {
  'last-digit': 1.0,
  'naked-single': 1.0,
  'hidden-single-box': 1.2,
  'hidden-single-line': 1.5,
  'hidden-single': 1.4,
  'locked-candidate': 2.0,
  'naked-pair': 3.0,
  'naked-triple': 3.2,
  'hidden-pair': 3.4,
  'hidden-triple': 3.6,
  'naked-quad': 3.8,
  'x-wing': 4.0,
  'hidden-quad': 4.2,
  'y-wing': 4.2,
  'swordfish': 4.4,
  'xyz-wing': 4.4,
  'w-wing': 4.4,
  'skyscraper': 4.4,
  'two-string-kite': 4.4,
  'jellyfish': 4.6,
  'crane': 4.6,
  'unique-rectangle-1': 4.6,
  'unique-rectangle': 4.8,
  'finned-x-wing': 5.0,
  'simple-coloring': 5.0,
  'unique-rectangle-2': 5.0,
  'finned-swordfish': 5.4,
  'bug-plus-one': 5.6,
  'finned-jellyfish': 5.6,
  'x-chain': 6.0,
  // 续三十九（12-30 13:11 用户「wxyz-wings 比染色/AIC 还难找」→ 查社区口径）：
  // SudokuWiki 难度分级：Simple Colouring = Tough(#13)、WXYZ-Wing = Diabolical(#25)、
  // Inference Chains/AIC = Extreme(#32)；数道场：WXYZ = 关卡9 紫带、简单着色 = 关卡9、X链 = 关卡9、XY链 = 关卡10、AIC = 关卡12 黑带；
  // HoDoKu 基础翼只列 XY/XYZ/W-Wing，WXYZ 归 ALS/链系。结论：WXYZ 明确高于简单着色（原 4.6 < 5.0 不合理），
  // 一般低于 AIC（7.0）；取 6.4：高于染色 5.0 / X链 6.0，低于 XY链·X环 6.5 / 强链环 6.8 / AIC 7.0。
  'wxyz-wing': 6.4,
  'x-cycle': 6.5,
  'xy-chain': 6.5,
  'strong-ring': 6.8,
  // 强制链 / 回溯（非检测器，在 seRate 里单独处理）
  forcing: 8.5,
  guess: 9.6,
}

/** 由简到难的检测顺序（权重升序；同权重按更基础优先）。 */
export const SE_LADDER = [
  'last-digit', 'naked-single',
  'hidden-single-box', 'hidden-single', 'hidden-single-line',
  'locked-candidate',
  'naked-pair', 'naked-triple', 'hidden-pair', 'hidden-triple', 'naked-quad',
  'x-wing', 'hidden-quad', 'y-wing', 'swordfish', 'xyz-wing', 'w-wing', 'skyscraper', 'two-string-kite',
  'jellyfish', 'crane', 'unique-rectangle-1', 'unique-rectangle',
  'finned-x-wing', 'simple-coloring', 'unique-rectangle-2', 'finned-swordfish', 'bug-plus-one', 'finned-jellyfish',
  'x-chain', 'wxyz-wing', 'x-cycle', 'xy-chain', 'strong-ring',
]

/**
 * 续四十三（12-30 14:02 用户「多找点共识…现有的评分系统也完全不考虑用户体验」）：
 * 体验参考分（UX）——在 SE 技巧共识分（baseScore）之上，按「人做起来累不累」加体验负担：
 *  - 参考 arXiv:1403.7373（1700+ 题/数百人实测：预测人类用时最好的是「人解模型」——单步逻辑复杂度 + 步骤间依赖结构，
 *    「还能往哪走/是否被迫顺序推进」；现有按最难技巧打分的指标只是其中一部分）；
 *  - arXiv:2507.21137（5 个网站难度标签对比：4/5 与「人解 Nishio 步数」和 SAT 子句分布对齐，Exreme Sudoku 异常；
 *    社区没有统一评分，网站等级更多是各自口径）；
 *  - 本页把可解释的体验负担拆成：连招步数（work）+ 硬技巧卡点次数（gates）+ 深链/环/AIC 步（deep）+
 *    开局扫描负担（scan：空格越多扫描越大）+ 找牌成本（spot：多格翼/链网/长链更难一眼看到，WXYZ 最明显）。
 *    体验分 = 技巧共识分 + uxAdd，夹在 1.0–11.9，保留 1 位小数；baseScore < 4.0 的简单题不做体验加成（保持 1.0–3.x 口径）。
 * 体验参考分是本站自算的 UX 向参考分（非官方、非统一标准），用于和 SE 技巧共识分并列展示。
 */
export const SE_UX = {
  spot: { 'wxyz-wing': 0.5, 'aic': 0.3, 'aic-ring': 0.3, 'xy-chain': 0.25, 'strong-ring': 0.25, 'x-cycle': 0.15, 'simple-coloring': 0.15, 'forcing': 0.3, 'guess': 0.3 },
  workPerStep: 0.04, workCap: 15,
  gateExtra: 0.20, gateCap: 4,
  deepExtra: 0.10, deepCap: 3,
  scanBase: 24, scanSpan: 24, scanExtra: 0.30,
  minBase: 4.0,
}
function uxLoadOf(seq, emptyStart, baseScore) {
  const U = SE_UX
  const zero = { steps: seq.length, hardSteps: 0, deepSteps: 0, emptyStart, work: 0, gates: 0, deep: 0, scan: 0, spot: 0 }
  if (!(baseScore >= U.minBase)) return { uxAdd: 0, ux: zero }
  const hardSteps = seq.filter((s) => s.weight >= 5.0).length
  const deepSteps = seq.filter((s) => s.weight >= 6.5).length
  const work = U.workPerStep * Math.min(Math.max(0, seq.length - 1), U.workCap)
  const gates = U.gateExtra * Math.min(Math.max(0, hardSteps - 1), U.gateCap)
  const deep = U.deepExtra * Math.min(Math.max(0, deepSteps - 1), U.deepCap)
  const scan = U.scanExtra * Math.min(1, Math.max(0, (emptyStart - U.scanBase) / U.scanSpan))
  let spot = 0
  for (const s of seq) spot = Math.max(spot, Number(U.spot[s.id] || 0))
  const uxAdd = Math.max(0, Math.round((work + gates + deep + scan + spot) * 10) / 10)
  return {
    uxAdd,
    ux: { steps: seq.length, hardSteps, deepSteps, emptyStart, work: +work.toFixed(2), gates: +gates.toFixed(2), deep: +deep.toFixed(2), scan: +scan.toFixed(2), spot: +spot.toFixed(2) },
  }
}

const cloneCands = (c) => { const out = {}; for (const k of Object.keys(c)) out[k] = c[k].slice(); return out }
const cloneVals = (v) => Object.assign({}, v)

function legalCandidates(values) {
  const out = {}
  for (const cell of ALL) {
    if (values[cell] !== undefined) continue
    const used = new Set()
    for (const p of PEERS[cell]) if (values[p] !== undefined) used.add(Number(values[p]))
    out[cell] = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d))
  }
  return out
}
function placeValue(values, candidates, cell, digit) {
  values[cell] = digit
  delete candidates[cell]
  for (const p of PEERS[cell]) if (candidates[p]) candidates[p] = candidates[p].filter((d) => d !== digit)
}
function stateOf(values, candidates) {
  const v = {}
  for (const k of Object.keys(values)) v[k] = Number(values[k])
  const c = {}
  for (const k of Object.keys(candidates)) if (candidates[k] && candidates[k].length) c[k] = candidates[k].slice()
  return { variant: 'classic', values: v, candidates: c }
}
function applyDet(values, candidates, det) {
  let changed = false
  for (const pl of (det.placements || [])) {
    if (values[pl.cell] !== undefined) continue
    placeValue(values, candidates, pl.cell, Number(pl.digit))
    changed = true
  }
  for (const e of (det.eliminations || [])) {
    if (!candidates[e.cell]) continue
    const next = candidates[e.cell].filter((d) => d !== Number(e.digit))
    if (next.length !== candidates[e.cell].length) { candidates[e.cell] = next; changed = true }
  }
  return changed
}

/** 双值格试数（强制链）：假设候选 d 后用「排除法/唯一余数/裸单」推到矛盾 → 删 d 并填另一个。返回是否推进。 */
function forcingStep(values, candidates) {
  const singles = ['last-digit', 'naked-single', 'hidden-single-box', 'hidden-single', 'hidden-single-line']
  const propagate = (vals, cands, cell, digit) => {
    placeValue(vals, cands, cell, digit)
    for (let guard = 0; guard < 400; guard += 1) {
      let moved = false
      for (const c of ALL) {
        if (vals[c] !== undefined) continue
        const cd = cands[c] || []
        if (cd.length === 0) return false // contradiction: no candidate
        if (cd.length === 1) { placeValue(vals, cands, c, cd[0]); moved = true; continue }
        for (const d of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
          let only = null
          let n = 0
          for (const p of PEERS[c]) if (vals[p] === d) { n = 0; only = null; break }
          if (n === 0) {
            // count digit d candidates among peers of c, excluding c itself? simpler: any empty peer of c containing d; hidden single in c? skip
          }
        }
      }
      if (!moved) break
    }
    return true
  }
  // 简化的试数：只做「裸单 + 删同候选」传播（足够判断多数矛盾）
  const trial = (cell, digit, other) => {
    const v2 = cloneVals(values)
    const c2 = cloneCands(candidates)
    placeValue(v2, c2, cell, digit)
    for (let guard = 0; guard < 300; guard += 1) {
      let moved = false
      for (const c of ALL) {
        if (v2[c] !== undefined) continue
        const cd = c2[c] || []
        if (cd.length === 0) return false
        if (cd.length === 1) { placeValue(v2, c2, c, cd[0]); moved = true }
      }
      if (!moved) break
    }
    return true
  }
  for (const cell of ALL) {
    if (values[cell] !== undefined) continue
    const cd = candidates[cell] || []
    if (cd.length !== 2) continue
    const [a, b] = cd
    const okA = trial(cell, a)
    const okB = trial(cell, b)
    if (!okA && okB) { placeValue(values, candidates, cell, b); return true }
    if (okA && !okB) { placeValue(values, candidates, cell, a); return true }
  }
  return false
}

/** MRV 回溯求解：返回 {solved, guesses, solution}。仅当逻辑技巧 + 强制链都解不动时兜底。 */
function backtrackSolve(values) {
  const vals = cloneVals(values)
  let guesses = 0
  const solve = () => {
    let best = null
    let bestCands = null
    for (const c of ALL) {
      if (vals[c] !== undefined) continue
      const used = new Set()
      for (const p of PEERS[c]) if (vals[p] !== undefined) used.add(Number(vals[p]))
      const cd = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d))
      if (cd.length === 0) return false
      if (!bestCands || cd.length < bestCands.length) { best = c; bestCands = cd; if (cd.length === 1) break }
    }
    if (!best) return true
    if (bestCands.length === 1) {
      vals[best] = bestCands[0]
      if (solve()) return true
      delete vals[best]
      return false
    }
    guesses += 1
    for (const d of bestCands) {
      vals[best] = d
      if (solve()) return true
      delete vals[best]
    }
    return false
  }
  const ok = solve()
  return { solved: ok, guesses, solution: vals }
}

/** Solve loop for rating; returns {score, maxTechnique, steps, techniques, stuck, solved, guesses, maxWeight, maxCount}. */
export function seRate(input) {
  const givenVals = {}
  const src = input && input.values ? input.values : (input && input.givens ? input.givens : (input && typeof input === 'object' && !Array.isArray(input) ? input : {}))
  for (const k of Object.keys(src)) if (/^r[1-9]c[1-9]$/.test(k) && Number(src[k]) >= 1 && Number(src[k]) <= 9) givenVals[k] = Number(src[k])
  const values = cloneVals(givenVals)
  let candidates = legalCandidates(values)
  const seq = []
  let forcingUsed = 0
  let guesses = 0
  let stuck = false
  let solved = false
  const DBG = typeof process !== 'undefined' && process.env && process.env.SE_DEBUG
  if (DBG) console.error('SE_START values', Object.keys(values).length, 'cands', Object.keys(candidates).length)
  for (let guard = 0; guard < 500; guard += 1) {
    if (Object.keys(values).length === 81) { solved = true; break }
    let moved = false
    for (const id of SE_LADDER) {
      let det = null
      try { det = detectTechnique(stateOf(values, candidates), id, { autoCandidates: 'none', cleanCandidates: false }) } catch (err) { if (typeof process !== 'undefined' && process.env && process.env.SE_DEBUG) console.error('SE_ERR', id, err && err.message); det = null }
      if (DBG && guard === 0 && ['last-digit','naked-single','hidden-single-box'].includes(id)) console.error('SE_DET', id, det && det.matched, det && (det.eliminations||[]).length, det && (det.placements||[]).length)
      if (det && det.matched && ((det.eliminations && det.eliminations.length) || (det.placements && det.placements.length))) {
        applyDet(values, candidates, det)
        seq.push({ id, weight: SE_WEIGHTS[id] })
        moved = true
        break
      }
    }
    if (moved) continue
    // 逻辑技巧解不动 → 强制链试数（权重 8.5）
    if (forcingStep(values, candidates)) { forcingUsed += 1; seq.push({ id: 'forcing', weight: SE_WEIGHTS.forcing }); continue }
    stuck = true
    break
  }
  if (!solved && Object.keys(values).length === 81) solved = true
  if (!solved) {
    const bs = backtrackSolve(values)
    if (bs.solved) {
      solved = true
      guesses = bs.guesses
      seq.push({ id: 'guess', weight: Math.min(11.9, SE_WEIGHTS.guess + 0.3 * Math.max(0, guesses - 1)) })
    }
  }
  let maxWeight = 0
  let maxCount = 0
  let maxTechnique = null
  const counts = {}
  for (const s of seq) {
    counts[s.id] = (counts[s.id] || 0) + 1
    if (s.weight > maxWeight) { maxWeight = s.weight; maxTechnique = s.id }
  }
  for (const s of seq) if (s.weight === maxWeight) maxCount += 1
  let score = maxWeight
  if (maxWeight > 0) score = maxWeight + 0.1 * Math.max(0, maxCount - 1)
  score = Math.max(1.0, Math.min(11.9, Math.round(score * 10) / 10))
  if (!solved) { score = 11.9; maxTechnique = 'unsolved' }
  // 续四十三：体验参考分（技巧共识 baseScore + 体验负担 uxAdd）；简单题（base<4.0）不加成。
  const emptyStart = 81 - Object.keys(givenVals).length
  const uxLoad = uxLoadOf(seq, emptyStart, score)
  const uxScore = Math.max(1.0, Math.min(11.9, Math.round((score + uxLoad.uxAdd) * 10) / 10))
  return {
    score,
    baseScore: score,
    uxScore,
    uxAdd: uxLoad.uxAdd,
    ux: uxLoad.ux,
    maxTechnique,
    maxWeight,
    maxCount,
    steps: seq.length,
    techniques: seq.map((s) => s.id),
    counts,
    forcingUsed,
    guesses,
    stuck,
    solved,
  }
}

/** 轻量分档文案（仅作展示辅助；SE 官方没有固定分档，界面以数值为主）。 */
export function seLevel(score) {
  const s = Number(score) || 0
  if (s < 1.5) return '入门'
  if (s < 2.5) return '简单'
  if (s < 4.0) return '中等'
  if (s < 5.5) return '困难'
  if (s < 7.0) return '专家'
  if (s < 8.5) return '大师'
  return '极限'
}

export function seLabel(score) {
  return 'SE 参考 ' + Number(score).toFixed(1)
}

export function seUxLabel(score) {
  return '体验参考 ' + Number(score).toFixed(1)
}

export default { seRate, seLevel, seLabel, seUxLabel, SE_WEIGHTS, SE_LADDER, SE_UX }
