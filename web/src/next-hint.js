/**
 * 续三十四（2026-12-29 19:07 用户）：「数独求解器应该是根据当前盘面状态给出下一步的提示」。
 *
 * 独立于「逻辑」工具的纯函数模块：给定当前盘面的已填数字 + 候选标记（+ 题目给定 givens），
 * 给出**下一步提示**（技巧名 / 理由 / 要填的格 / 要删的候选），而不是直接给完整答案。
 *
 * 顺序：
 *  1) 盘面结构校验：同行/列/宫重复、空格无合法候选（矛盾）→ 指出问题格，不给下一步；
 *  2) 有题目给定（内置/经典题）时先求唯一解：当前试填里与解不符的格 → 先提示撤销/清除这些试填；
 *  3) 81 格全对 → 「已完成，无下一步」；
 *  4) 按 SE 参考阶梯（由简到难）在当前盘面+候选上找第一个成立的技巧 → 技巧名 + 引擎说明 + 填/删清单；
 *  5) 逻辑阶梯无单步（7+ 强制链/回溯题）→ 回退为「按唯一解给出一个可填格」的下一步提示（只给一格，不给完整答案）；
 *     没有唯一解可算（无给定且数字不足）时如实说明。
 *
 * 注意：候选标记按「已有标记保留 + 未标候选的格自动补合法候选 + 清理与已填数字冲突的过期候选」
 * 处理（与引擎 buildBoard 的 autoCandidates:'missing', cleanCandidates:true 一致），
 * 这样用户应用提示（删候选/填数）后再打开，会继续给出后面的下一步。
 */
import { detectTechnique } from '../../dsh/plugins/sudoku-board/lib/techniques.mjs'
import { SE_LADDER, SE_WEIGHTS } from './se-rating.js'
import { solveClassic } from './solver.js'

const CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) CELLS.push('r' + r + 'c' + c)
const PEERS = (() => {
  const out = {}
  for (const cell of CELLS) {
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

/** 把 Map / 数组 / 对象统一成 {cell: digit} 或 {cell:[digits]}。 */
function toValueMap(src) {
  const out = {}
  if (!src) return out
  if (typeof src.entries === 'function') {
    for (const [k, v] of src.entries()) {
      const n = Number(v && typeof v === 'object' ? v.digit : v)
      if (/^r[1-9]c[1-9]$/.test(k) && Number.isInteger(n) && n >= 1 && n <= 9) out[k] = n
    }
    return out
  }
  for (const k of Object.keys(src)) {
    const v = src[k]
    const n = Number(v && typeof v === 'object' ? v.digit : v)
    if (/^r[1-9]c[1-9]$/.test(k) && Number.isInteger(n) && n >= 1 && n <= 9) out[k] = n
  }
  return out
}
function toCandMap(src) {
  const out = {}
  if (!src) return out
  if (typeof src.entries === 'function') {
    for (const [k, v] of src.entries()) {
      if (!/^r[1-9]c[1-9]$/.test(k)) continue
      const arr = Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) : [])
      const ds = [...new Set(arr.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 9))]
      if (ds.length) out[k] = ds
    }
    return out
  }
  for (const k of Object.keys(src)) {
    if (!/^r[1-9]c[1-9]$/.test(k)) continue
    const arr = Array.isArray(src[k]) ? src[k] : []
    const ds = [...new Set(arr.map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 9))]
    if (ds.length) out[k] = ds
  }
  return out
}

export function legalCandidates(values, cell) {
  const used = new Set()
  for (const p of PEERS[cell]) if (values[p] !== undefined) used.add(values[p])
  const out = []
  for (let d = 1; d <= 9; d += 1) if (!used.has(d)) out.push(d)
  return out
}

/** 盘面结构校验：重复（行/列/宫）与空格零合法候选（矛盾格）。 */
export function checkBoard(valuesObj) {
  const values = toValueMap(valuesObj)
  const duplicates = []
  for (let r = 1; r <= 9; r += 1) {
    const seen = new Map()
    for (let c = 1; c <= 9; c += 1) {
      const cell = 'r' + r + 'c' + c, d = values[cell]
      if (d === undefined) continue
      if (seen.has(d)) duplicates.push({ kind: 'row', unit: r, digit: d, cells: [seen.get(d), cell] }); else seen.set(d, cell)
    }
  }
  for (let c = 1; c <= 9; c += 1) {
    const seen = new Map()
    for (let r = 1; r <= 9; r += 1) {
      const cell = 'r' + r + 'c' + c, d = values[cell]
      if (d === undefined) continue
      if (seen.has(d)) duplicates.push({ kind: 'col', unit: c, digit: d, cells: [seen.get(d), cell] }); else seen.set(d, cell)
    }
  }
  for (let b = 0; b < 9; b += 1) {
    const seen = new Map()
    const br = Math.floor(b / 3) * 3 + 1, bc = (b % 3) * 3 + 1
    for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) {
      const cell = 'r' + (br + i) + 'c' + (bc + j), d = values[cell]
      if (d === undefined) continue
      if (seen.has(d)) duplicates.push({ kind: 'box', unit: b + 1, digit: d, cells: [seen.get(d), cell] }); else seen.set(d, cell)
    }
  }
  const dead = []
  for (const cell of CELLS) if (values[cell] === undefined && legalCandidates(values, cell).length === 0) dead.push(cell)
  return { values, duplicates, dead }
}

/** 81 格已填且行/列/宫都无重复（完整合法盘）。 */
export function isBoardSolved(values) {
  const c = checkBoard(values)
  return Object.keys(c.values).length === 81 && c.duplicates.length === 0 && c.dead.length === 0
}

function normalizeGivens(givens) {
  return toValueMap(givens)
}

function wrongCells(values, solution) {
  const out = []
  for (const cell of CELLS) {
    if (values[cell] !== undefined && solution[cell] !== undefined && values[cell] !== solution[cell]) out.push({ cell, value: values[cell] })
  }
  return out
}

function copyTextOf(h) {
  const lines = ['数独求解器 · 下一步提示（只读，不改盘面；不是完整答案）']
  if (h.kind === 'hint') {
    lines.push('技巧：' + h.techniqueZh + (h.techniqueEn ? '（' + h.techniqueEn + '）' : ''))
    for (const ex of (h.explanations || [])) lines.push('说明：' + ex)
    if (h.placements && h.placements.length) lines.push('可填：' + h.placements.map((p) => p.cell + '=' + p.digit).join('、'))
    if (h.eliminations && h.eliminations.length) lines.push('可删候选：' + h.eliminations.map((e) => e.cell + ':' + e.digit).join('、'))
  } else if (h.kind === 'fallback') {
    lines.push('逻辑阶梯暂无单步（本题属 7+ 强制链/回溯级）；下一步提示：先填 ' + h.placement.cell + '=' + h.placement.digit + '（来自唯一解；只给这一格，不给完整答案）。')
  } else {
    lines.push(h.text || h.reason || '')
  }
  return lines.join('\n')
}

/**
 * 根据当前盘面状态给出下一步提示。
 * @param {{values?:any, candidates?:any, givens?:any}} input 当前已填 values、当前候选 marks（可缺）、题目 givens（经典题）
 * @returns 结构化 hint：{ ok, kind:'hint'|'fallback'|'wrong'|'done'|'invalid', ... , text, copyText }
 */
export function nextStepHint(input = {}) {
  const cur = toValueMap(input.values)
  const giv = normalizeGivens(input.givens)
  const givCount = Object.keys(giv).length
  const curCands = toCandMap(input.candidates)
  // 当前盘面 = 题目给定 + 当前已填（正常 classic 的 values 已含给定；这里合并以兼容只传 values:{} + givens 的调用/测试）。
  // 给定格若与当前 values 不一致 → 直接报「给定被改动」而不是悄悄覆盖。
  let givenTouched = []
  const merged = { ...giv }
  for (const k of Object.keys(cur)) {
    if (giv[k] !== undefined && giv[k] !== cur[k]) givenTouched.push(k)
    else merged[k] = cur[k]
  }
  const hasGivens = givCount >= 17
  const base = { ok: true, kind: 'invalid', filled: Object.keys(merged).length, hasGivens, givensCount: givCount }
  const done = (extra) => ({ ...base, ...extra, copyText: '' })
  const finish = (extra) => { const h = { ...base, ...extra }; h.copyText = copyTextOf(h); return h }
  if (givenTouched.length) {
    return finish({ kind: 'invalid', invalidType: 'given-changed', text: '题目给定格与当前盘面不一致（' + givenTouched.slice(0, 4).join('、') + '）；请重做/重新载入题目后再试。' })
  }

  // 1) 结构错误：重复 / 矛盾格
  let struct
  try { struct = checkBoard(merged) } catch (err) { return done({ kind: 'invalid', text: '盘面读取失败：' + String(err && err.message ? err.message : err), reason: '盘面读取失败' }) }
  if (struct.duplicates.length) {
    const txt = struct.duplicates.slice(0, 4).map((x) => (x.kind === 'row' ? '第 ' + x.unit + ' 行' : x.kind === 'col' ? '第 ' + x.unit + ' 列' : '第 ' + x.unit + ' 宫') + ' 数字 ' + x.digit + ' 重复（' + x.cells.join(' / ') + '）').join('；')
    return finish({ kind: 'invalid', invalidType: 'duplicates', duplicates: struct.duplicates, text: '当前盘面有重复数字：' + txt + '；先撤销/清除冲突的试填，再看下一步。' })
  }
  if (struct.dead.length) {
    return finish({ kind: 'invalid', invalidType: 'dead', deadCells: struct.dead, text: '当前盘面出现矛盾格：' + struct.dead.slice(0, 5).join('、') + ' 已无合法候选（行/列/宫已排除 1–9）；先撤销/清除造成矛盾的试填，再看下一步。' })
  }

  // 2) 有 givens 时求唯一解（用于试填校验/完成判定/回溯级兜底）
  let solution = null
  if (hasGivens) {
    try { const r = solveClassic({}, giv); if (r && r.ok) solution = r.solution } catch { solution = null }
  }
  const wrong = solution ? wrongCells(struct.values, solution) : []

  // 3) 81 格全填
  if (Object.keys(struct.values).length === 81) {
    if (!solution || wrong.length === 0) return finish({ kind: 'done', text: '已完成：81/81 全部正确，没有下一步提示（计时已停止）。' })
    return finish({ kind: 'wrong', wrongCells: wrong, text: '81 格已填满，但有 ' + wrong.length + ' 格与本题唯一解不符：' + wrong.slice(0, 6).map((w) => w.cell + '=' + w.value).join('、') + (wrong.length > 6 ? ' 等' : '') + '；先撤销/清除这些试填。' })
  }

  // 4) 当前试填与唯一解不符 → 先提示撤销（在错误试填上找“下一步”没有意义）
  if (wrong.length) {
    return finish({ kind: 'wrong', wrongCells: wrong, text: '当前盘面有 ' + wrong.length + ' 格试填与本题唯一解不符：' + wrong.slice(0, 6).map((w) => w.cell + '=' + w.value).join('、') + (wrong.length > 6 ? ' 等' : '') + '；下一步建议：先用撤销/清除去掉这些试填，再看下一步提示。' })
  }

  // 5) 逻辑阶梯：当前盘面 + 当前候选（已有标记保留、未标自动补合法、清理过期）
  const state = { variant: 'classic', values: struct.values, candidates: curCands }
  for (const id of SE_LADDER) {
    let det = null
    try { det = detectTechnique(state, id, { autoCandidates: 'missing', cleanCandidates: true }) } catch { det = null }
    if (!det || !det.matched || det.inert) continue
    const placements = (det.placements || []).map((p) => ({ cell: p.cell, digit: Number(p.digit) }))
    const eliminations = (det.eliminations || []).map((e) => ({ cell: e.cell, digit: Number(e.digit) }))
    if (!placements.length && !eliminations.length) continue
    const exps = []
    for (const m of (det.matches || [])) if (m && m.explanation && !exps.includes(m.explanation)) exps.push(m.explanation)
    const explanations = exps.slice(0, 3)
    // 续三十八：提示图用的链信息（链类才带 links/chain/digit；其它技巧只用 patternCells/删/填）。
    const activeMatches = (det.matches || []).filter((m) => m && (((m.eliminations || []).length) || ((m.placements || []).length)))
    const m0 = activeMatches[0] || (det.matches || [])[0] || null
    const hintLinks = m0 && Array.isArray(m0.links) ? m0.links.map((lk) => ({ kind: lk.kind, from: lk.from, to: lk.to })) : []
    const hintChainDigit = m0 && m0.digit !== undefined && m0.digit !== null ? Number(m0.digit) : null
    const hintUnits = m0 && Array.isArray(m0.units) ? m0.units.slice(0, 6).map((u) => ({ kind: u.kind, index: u.index })) : []
    const techniqueZh = det.zh || id
    const techniqueEn = det.en || ''
    const weight = SE_WEIGHTS[id] || 0
    const parts = []
    if (placements.length) parts.push('填 ' + placements.map((p) => p.cell + '=' + p.digit).join('、'))
    if (eliminations.length) parts.push('删 ' + eliminations.map((e) => e.cell + ':' + e.digit).join('、'))
    return finish({
      kind: 'hint', techniqueId: id, techniqueZh, techniqueEn, weight,
      placements, eliminations, patternCells: det.patternCells || [], explanations,
      links: hintLinks, chainDigit: hintChainDigit, units: hintUnits,
      text: '下一步：' + techniqueZh + (techniqueEn ? '（' + techniqueEn + '）' : '') + (parts.length ? ' → ' + parts.join('；') : '') + (explanations.length ? '。' + explanations[0] : ''),
      source: 'logic-ladder',
    })
  }

  // 6) 逻辑阶梯无单步：7+ 强制链/回溯题 → 回退为唯一解的一个可填格（只给一格）
  if (!solution) {
    try { const r = solveClassic({}, struct.values); if (r && r.ok) solution = r.solution } catch { solution = null }
  }
  if (solution) {
    const empty = CELLS.find((c) => struct.values[c] === undefined)
    const d = solution[empty]
    return finish({
      kind: 'fallback', placement: { cell: empty, digit: d }, fallbackCell: empty,
      text: '逻辑阶梯按当前盘面暂未找到单步（本题可能属 7+ 强制链/回溯级）；下一步提示：先填 ' + empty + '=' + d + '（来自唯一解；只给这一格，不给完整答案）。',
      source: 'solution-fallback',
    })
  }

  return finish({ kind: 'invalid', invalidType: 'no-step', text: '按当前盘面找不到可用的下一步提示：没有题目给定可推唯一解，逻辑阶梯也没有单步；可先填一些数字或载入完整题目后再试。' })
}

export default { nextStepHint, isBoardSolved, checkBoard, legalCandidates }
