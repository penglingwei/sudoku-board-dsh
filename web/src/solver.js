/**
 * 续二十八（2026-12-29 12:26 用户）：「逻辑」工具不是数独求解器——它是「按你选中的候选/格识别技巧」。
 * 想要求解器就单独放一个入口：这个模块是独立的经典 9×9 数独求解器（纯函数；只在这里用，不掺进逻辑工具）。
 *
 * solveClassic(values, givens)：
 *  - 优先用题目给定 givens 求解（用户试填错/未确认的 values 不参与——求解器按题目本身算）；
 *  - 若没有 givens（自定义/导入盘只给了盘面），退回用当前 values；
 *  - 仅支持经典 9×9（variant 不是 classic 或带混沌规则时由调用方拦下）。
 * 返回 { ok:true, solution:{r1c1:..}, valuesText:'81 位', clues, usedGivens } 或 { ok:false, reason }。
 */
const CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) CELLS.push('r' + r + 'c' + c)

function cleanGrid(obj) {
  const out = {}
  if (!obj || typeof obj !== 'object') return out
  for (const cell of CELLS) {
    const v = Number(obj[cell])
    if (Number.isInteger(v) && v >= 1 && v <= 9) out[cell] = v
  }
  return out
}

function validClues(grid, clues) {
  const rows = Array.from({ length: 9 }, () => new Set())
  const cols = Array.from({ length: 9 }, () => new Set())
  const boxes = Array.from({ length: 9 }, () => new Set())
  for (const cell of CELLS) {
    const d = grid[cell]
    if (!d) continue
    const r = +cell[1] - 1, c = +cell[3] - 1, b = Math.floor(r / 3) * 3 + Math.floor(c / 3)
    if (rows[r].has(d) || cols[c].has(d) || boxes[b].has(d)) return false
    rows[r].add(d); cols[c].add(d); boxes[b].add(d)
  }
  return true
}

/** Backtracking with bitmasks + MRV; fast enough for 17-clue puzzles. */
export function solveClassic(values, givens) {
  const g = cleanGrid(givens)
  const gCount = Object.keys(g).length
  const v = cleanGrid(values)
  const vCount = Object.keys(v).length
  let grid, clues, usedGivens
  if (gCount >= 17) { grid = Object.assign({}, g); clues = gCount; usedGivens = true }
  else if (vCount >= 17) { grid = Object.assign({}, v); clues = vCount; usedGivens = false }
  else if (gCount > 0) { grid = Object.assign({}, g); clues = gCount; usedGivens = true }
  else return { ok: false, reason: '题面给定不足（至少需要 17 个已知数）或当前没有盘面' }
  if (!validClues(grid, clues)) return { ok: false, reason: '给定数字有冲突（同行/同列/同宫内重复），无法求解' }
  const rows = new Array(9).fill(0), cols = new Array(9).fill(0), boxes = new Array(9).fill(0)
  const bi = (r, c) => Math.floor(r / 3) * 3 + Math.floor(c / 3)
  for (const cell of CELLS) {
    const d = grid[cell]
    if (!d) continue
    const r = +cell[1] - 1, c = +cell[3] - 1, b = bi(r, c), bit = 1 << (d - 1)
    rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit
  }
  let steps = 0
  const solve = () => {
    if (++steps > 400000) return false
    // MRV: pick the empty cell with fewest legal digits
    let best = null, bestMask = 0, bestCount = 10
    for (const cell of CELLS) {
      if (grid[cell]) continue
      const r = +cell[1] - 1, c = +cell[3] - 1, b = bi(r, c)
      const mask = ~(rows[r] | cols[c] | boxes[b]) & 0x1ff
      let cnt = 0, m = mask
      while (m) { m &= m - 1; cnt += 1 }
      if (cnt === 0) return false
      if (cnt < bestCount) { best = cell; bestMask = mask; bestCount = cnt; if (cnt === 1) break }
    }
    if (!best) return true
    const r = +best[1] - 1, c = +best[3] - 1, b = bi(r, c)
    let m = bestMask
    while (m) {
      const bit = m & -m; m ^= bit
      const d = Math.log2(bit | 0) + 1
      grid[best] = d; rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit
      if (solve()) return true
      grid[best] = 0; rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit
    }
    return false
  }
  if (!solve()) return { ok: false, reason: '当前题面在经典规则下无解（给定可能矛盾/不足）' }
  const solution = {}
  let valuesText = ''
  for (const cell of CELLS) { solution[cell] = grid[cell]; valuesText += String(grid[cell]) }
  return { ok: true, solution, valuesText, clues, usedGivens }
}

export default solveClassic
