// 续二十八（12:26 用户）：独立的经典 9×9 数独求解器（与「逻辑」工具分开：逻辑按选区识别技巧，求解器只负责求完整解）。
import assert from 'node:assert/strict'
import { solveClassic } from '../src/solver.js'
import { BUILTIN_PUZZLES } from '../src/puzzles.js'
import { EXTRA_PUZZLES } from '../src/puzzles-extra.js'
const ALL_PUZZLES = BUILTIN_PUZZLES.concat(EXTRA_PUZZLES)

const p57 = ALL_PUZZLES.find((p) => p.id === 'Nx57')
assert.ok(p57, 'Nx57 builtin')
const r57 = solveClassic({}, p57.givens)
assert.equal(r57.ok, true, 'Nx57 solvable: ' + JSON.stringify(r57.reason || ''))
assert.equal(r57.usedGivens, true)
assert.equal(r57.valuesText.length, 81)
assert.match(r57.valuesText, /^[1-9]{81}$/)
// 已知 Nx57 解：r1c3=7, r3c6=2, r8c1=6（与逻辑工具推得的 r3c6:5/r1c3:5 非解一致）
assert.equal(r57.solution.r1c3, 7); assert.equal(r57.solution.r3c6, 2); assert.equal(r57.solution.r8c1, 6)
// 解满足所有给定 + 每行每列每宫 1–9
const check = (sol, givens) => {
  for (const [k, v] of Object.entries(givens || {})) if (sol[k] !== v) return false
  for (let i = 1; i <= 9; i += 1) {
    const row = new Set(), col = new Set(), box = new Set()
    for (let j = 1; j <= 9; j += 1) {
      row.add(sol['r' + i + 'c' + j]); col.add(sol['r' + j + 'c' + i])
      const br = Math.floor((i - 1) / 3) * 3 + 1, bc = Math.floor((i - 1) % 3) * 3 + 1
      const rr = br + Math.floor((j - 1) / 3), cc = bc + ((j - 1) % 3)
      box.add(sol['r' + rr + 'c' + cc])
    }
    if (row.size !== 9 || col.size !== 9 || box.size !== 9) return false
  }
  return true
}
assert.equal(check(r57.solution, p57.givens), true, 'Nx57 solution valid & respects givens')
// 求解器按「题目给定」求解，不按用户可能试填错的 values：把 r1c3 故意填错成 5，仍解出 r1c3=7
const wrongFill = Object.assign({}, p57.givens, { r1c3: 5 })
const rWrong = solveClassic(wrongFill, p57.givens)
assert.equal(rWrong.ok, true); assert.equal(rWrong.solution.r1c3, 7, 'solver uses givens, ignores wrong trial fills')
// 没有 givens（自定义盘只给盘面）时退回当前 values
const rCustom = solveClassic({ r1c1: 5, r1c2: 3, r1c3: 4, r1c4: 6, r1c5: 7, r1c6: 8, r1c7: 9, r1c8: 1, r1c9: 2,
  r2c1: 6, r2c2: 7, r2c3: 2, r2c4: 1, r2c5: 9, r2c6: 5, r2c7: 3, r2c8: 4, r2c9: 8,
  r3c1: 1, r3c2: 9, r3c3: 8, r3c4: 3, r3c5: 4, r3c6: 2, r3c7: 5, r3c8: 6, r3c9: 7 }, null)
assert.equal(rCustom.ok, true, 'no-givens fallback uses current values'); assert.equal(rCustom.usedGivens, false)
// 冲突给定 → 明确失败（不硬凑一个解）
const bad = solveClassic({}, { r1c1: 5, r1c2: 5 })
const rBad = solveClassic(bad.ok ? {} : {}, { r1c1: 5, r1c2: 5 })
assert.equal(rBad.ok, false, 'conflicting givens must fail honestly'); assert.match(rBad.reason, /冲突|无法求解/)
// Nx25 也能解出合法完整解
const p25 = ALL_PUZZLES.find((p) => p.id === 'Nx25')
const r25 = solveClassic({}, p25.givens)
assert.equal(r25.ok, true); assert.equal(check(r25.solution, p25.givens), true, 'Nx25 solution valid')
console.log('web solver: classic 9x9 solver ok (Nx57/Nx25 valid solutions; givens over wrong fills; conflict honest fail; no-givens fallback) — 与逻辑工具分开')
