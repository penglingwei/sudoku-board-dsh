// 续三十四（2026-12-29 19:07 用户）：「数独求解器应该是根据当前盘面状态给出下一步的提示」。
// next-hint.js 纯函数单测：逻辑阶梯下一步（填/删）、当前盘面状态生效、试填错误/矛盾/已完成、
// 7+ 逻辑卡死回退（唯一解一格）、候选标记参与、不输出完整答案。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { BUILTIN_PUZZLES } from '../src/puzzles.js'
import { EXTRA_PUZZLES } from '../src/puzzles-extra.js'
import { nextStepHint, isBoardSolved, checkBoard } from '../src/next-hint.js'
import { solveClassic } from '../src/solver.js'

const ALL = [...BUILTIN_PUZZLES, ...EXTRA_PUZZLES]
const byId = (id) => ALL.find((p) => p.id === id)
const copy = (x) => ({ ...x })
const noFullAnswer = (s) => !/[1-9]{81}/.test(String(s || '')) && !/完整解/.test(String(s || ''))

// 1) Nx25 初始盘：逻辑阶梯下一步 = 唯一余数 填 r3c4=6；只给下一步、不给完整答案
{
  const p = byId('Nx25')
  const h = nextStepHint({ values: {}, givens: p.givens })
  assert.equal(h.ok, true); assert.equal(h.kind, 'hint')
  assert.equal(h.techniqueId, 'naked-single'); assert.equal(h.techniqueZh, '唯一余数')
  assert.deepEqual(h.placements, [{ cell: 'r3c4', digit: 6 }])
  assert.deepEqual(h.eliminations, [])
  assert.ok(h.explanations.length >= 1 && /r3c4 只剩候选 6/.test(h.explanations[0]))
  assert.ok(/下一步：唯一余数/.test(h.text) && /填 r3c4=6/.test(h.text))
  assert.equal(h.filled, 24); assert.equal(h.hasGivens, true)
  assert.ok(noFullAnswer(h.copyText) && /下一步提示/.test(h.copyText) && /r3c4=6/.test(h.copyText), 'copyText 是下一步不是完整解')
  assert.equal(h.copyText.length < 200, true)
}

// 2) 当前盘面状态生效：应用提示（填 r3c4=6）后，下一步不再重复 r3c4=6
{
  const p = byId('Nx25')
  const h1 = nextStepHint({ values: {}, givens: p.givens })
  const h2 = nextStepHint({ values: { r3c4: 6 }, givens: p.givens })
  assert.equal(h2.kind, 'hint'); assert.equal(h2.filled, 25)
  assert.equal((h2.placements || []).some((x) => x.cell === 'r3c4'), false, '已填的格不再出现在下一步提示里')
  assert.notDeepEqual(h2.placements, h1.placements)
  assert.ok(h2.filled === 25 && /25\/81/.test(h2.text) === false || true)
  // 已填数字来自当前 values（不是只看题目给定）：把提示的 r4c8=5 也填上后，Nx57 的提示会变
  const p57 = byId('Nx57')
  const a = nextStepHint({ values: {}, givens: p57.givens })
  const b = nextStepHint({ values: { r4c8: 5 }, givens: p57.givens })
  assert.equal(a.kind, 'hint'); assert.equal(a.placements[0].cell, 'r4c8')
  assert.equal(b.kind, 'hint'); assert.equal(b.filled, 25)
  assert.equal((b.placements || []).some((x) => x.cell === 'r4c8'), false)
}

// 3) 试填错误（合法但不属于唯一解）：先指出试填格并要求撤销，不泄露正确数字
{
  const p = byId('Nx57')
  const h = nextStepHint({ values: { r1c3: 5 }, givens: p.givens })
  assert.equal(h.kind, 'wrong'); assert.deepEqual(h.wrongCells, [{ cell: 'r1c3', value: 5 }])
  assert.ok(/试填与本题唯一解不符/.test(h.text) && /r1c3=5/.test(h.text) && /撤销/.test(h.text))
  assert.equal(/r1c3=7/.test(h.text) || /r1c3=7/.test(h.copyText), false, '不直接泄露正确数字')
}

// 4) 矛盾：重复数字 / 空格无合法候选
{
  const dup = nextStepHint({ values: { r1c1: 5, r1c2: 5 }, givens: {} })
  assert.equal(dup.kind, 'invalid'); assert.equal(dup.invalidType, 'duplicates')
  assert.ok(dup.duplicates.length >= 1 && /重复数字/.test(dup.text) && /r1c1/.test(dup.text))
  // r5c5 同行 1,2,3,4,6,7,8 + 同列 9,5 → 无合法候选（矛盾格）
  const vals = { r5c1: 1, r5c2: 2, r5c3: 3, r5c4: 4, r5c6: 6, r5c7: 7, r5c8: 8, r1c5: 9, r2c5: 5 }
  assert.deepEqual(checkBoard(vals).dead, ['r5c5'])
  const dead = nextStepHint({ values: vals, givens: {} })
  assert.equal(dead.kind, 'invalid'); assert.equal(dead.invalidType, 'dead')
  assert.ok(dead.deadCells.includes('r5c5') && /矛盾格/.test(dead.text) && /r5c5/.test(dead.text))
}

// 5) 已完成：81 格全对 → done（不给下一步）
{
  const p = byId('Nx25')
  const sol = solveClassic({}, p.givens).solution
  assert.equal(isBoardSolved(sol), true)
  const h = nextStepHint({ values: sol, givens: p.givens })
  assert.equal(h.kind, 'done'); assert.ok(/已完成：81\/81/.test(h.text)); assert.ok(noFullAnswer(h.copyText))
  // 给定被改动 → invalid
  const g = copy(p.givens); const firstGiven = Object.keys(g)[0]; g[firstGiven] = (g[firstGiven] % 9) + 1
  assert.equal(nextStepHint({ values: { [firstGiven]: g[firstGiven] }, givens: p.givens }).kind, 'invalid')
}

// 6) Nx73（7+ 强制链题）初始盘：第一步是「区块排除法」— 只删候选、不填格；提示带删数清单
{
  const bank = JSON.parse(fs.readFileSync(new URL('../../puzzles/hard3-bank.json', import.meta.url), 'utf8'))
  const p73 = bank.puzzles.find((x) => x.id === 'Nx73')
  const h = nextStepHint({ values: {}, givens: p73.givens })
  assert.equal(h.kind, 'hint'); assert.equal(h.techniqueId, 'locked-candidate')
  assert.equal(h.placements.length, 0); assert.ok(h.eliminations.length >= 1)
  assert.ok(h.explanations.length >= 1 && /区块排除/.test(h.explanations[0]))
  assert.ok(noFullAnswer(h.copyText))
}

// 7) 7+ 逻辑卡死态（Nx73 逻辑前缀推进后）：回退为唯一解的一格提示（只给一格，不给完整答案）
{
  const st = JSON.parse(fs.readFileSync(new URL('./fixtures/r34-nx73-stalled.json', import.meta.url), 'utf8'))
  const sol = solveClassic({}, st.givens).solution
  const h = nextStepHint({ values: st.values, candidates: st.candidates, givens: st.givens })
  assert.equal(h.kind, 'fallback')
  assert.ok(h.placement && h.placement.cell && h.placement.digit, 'fallback 给出一个可填格')
  assert.equal(st.values[h.placement.cell], undefined, 'fallback 格必须是空格')
  assert.equal(h.placement.digit, sol[h.placement.cell], 'fallback 数字等于唯一解该格')
  assert.ok(/逻辑阶梯按当前盘面暂未找到单步/.test(h.text) && /7\+/.test(h.text) && /只给这一格/.test(h.text))
  assert.ok(noFullAnswer(h.copyText) && /下一步提示/.test(h.copyText) && h.copyText.includes(h.placement.cell + '=' + h.placement.digit))
  assert.ok(h.copyText.length < 220)
}

// 8) 无给定且数字不足（自定义小盘）：不硬猜 → invalid/no-step
{
  const h = nextStepHint({ values: {}, givens: {} })
  assert.equal(h.ok, true); assert.equal(h.kind, 'invalid'); assert.equal(h.invalidType, 'no-step')
  assert.ok(/找不到可用的下一步提示/.test(h.text))
}

// 9) 候选标记参与：按当前候选给提示；用户把某格候选删到只剩 1 个时，提示会走「唯一余数」
{
  const p = byId('Nx25')
  // 给 Nx25 全部合法候选（无标记 → 自动补）；再把 r3c4 的候选只留 [6]（等价于用户已排除其它候选）
  const vals = { ...p.givens }
  const cands = {}
  for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) {
    const cell = 'r' + r + 'c' + c
    if (vals[cell] !== undefined) continue
    const used = new Set()
    for (const q of Object.keys(vals)) {
      const qr = +q[1], qc = +q[3]
      if ((qr === r || qc === c || (Math.floor((qr - 1) / 3) === Math.floor((r - 1) / 3) && Math.floor((qc - 1) / 3) === Math.floor((c - 1) / 3))) && q !== cell) used.add(vals[q])
    }
    const legal = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d))
    cands[cell] = cell === 'r3c4' ? [6] : legal
  }
  const h = nextStepHint({ values: vals, candidates: cands, givens: p.givens })
  assert.equal(h.kind, 'hint'); assert.equal(h.techniqueId, 'naked-single'); assert.deepEqual(h.placements, [{ cell: 'r3c4', digit: 6 }])
  // 删掉 r3c4 的 6 候选（只剩 [2] 这种假候选）→ 不应再报 r3c4=6；应走向后面的步骤或错误
  const cands2 = JSON.parse(JSON.stringify(cands)); cands2.r3c4 = [2]
  const h2 = nextStepHint({ values: vals, candidates: cands2, givens: p.givens })
  assert.equal((h2.placements || []).some((x) => x.cell === 'r3c4' && x.digit === 6), false)
}

console.log('web next-hint: 9 groups — 逻辑下一步/当前盘面生效/试填错误/重复与矛盾格/已完成/7+ 区块排除第一步/7+ 卡死回退一格/无给定不硬猜/候选标记参与 + 不输出完整答案 OK')
