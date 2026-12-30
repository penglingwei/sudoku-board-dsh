// 续三十五（19:56 用户「完成卡片，正向激励」）：完成卡纯函数单测。
// 覆盖：手动填数分类（唯一余数/排除法/假设试填）、逻辑工具标签解析、题目 SE（内置/自定义现场估算）、
// 你的技巧难度=本局时间轴实际使用技巧最大权重、对比结论（更高阶/更简洁/相当/手动）、撤销/重启/回看重放、分享文案。
import assert from 'node:assert/strict'
import { buildFinishCard, parseLogicLabel, classifyManualFill } from '../src/finish-card.js'
import { SE_WEIGHTS, seRate } from '../src/se-rating.js'
import { SE_RATINGS } from '../src/se-ratings.js'

const SOL = '534678912672195348198342567859761423426853791713924856961537284287419635345286179'
const full = {}
for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) full['r' + (r + 1) + 'c' + (c + 1)] = Number(SOL[r * 9 + c])
const givens80 = { ...full }; delete givens80.r1c1
// 71 给定自定义题（44 步逻辑可解？不：唯一解；SE 1.3 singles-only；r5c7 [1,7] 非单数可猜 7 → 自动1 填完）
const GRID71 = `53467891.
672..5348
198342567
8.9761423
426853...
713924856
961537284
287419635
34.286..9`
const givens71 = {}
GRID71.split('\n').forEach((row, ri) => { for (let ci = 0; ci < 9; ci += 1) { const ch = row[ci]; if (ch !== '.') givens71['r' + (ri + 1) + 'c' + (ci + 1)] = Number(ch) } })
const stateOf = (values) => ({ values: { ...values }, candidates: {} })
const mk = (label, state, kind = 'edit') => ({ label, state: stateOf(state), kind })

// 1) 手动填数分类
{
  const single = classifyManualFill(givens80, 'r1c1', 5)
  assert.equal(single.id, 'naked-single'); assert.equal(single.name, '唯一余数'); assert.equal(single.weight, SE_WEIGHTS['naked-single'])
  // 71 给定盘 r5c7：候选 [1,7]（不是单数、也不是隐藏单）→ 假设/试填 8.5
  const guess = classifyManualFill(givens71, 'r5c7', 7)
  assert.equal(guess.id, 'assumption'); assert.equal(guess.name, '假设 / 试填'); assert.equal(guess.weight, SE_WEIGHTS.forcing); assert.equal(guess.assumption, true)
  // 隐藏单：80 给定盘? 用 71 盘 r2c4：候选? 先验证一个隐藏单场景：r1c9 在 71 盘是唯一余数/隐藏单
  const h = classifyManualFill(givens71, 'r1c9', 2)
  assert.ok(h.weight === SE_WEIGHTS['naked-single'] || h.weight === SE_WEIGHTS['hidden-single'] || h.weight === SE_WEIGHTS['hidden-single-box'], JSON.stringify(h))
  assert.equal(classifyManualFill({}, 'r5c7', 3).id, 'assumption', '无候选信息时非单数填数按假设计')
  assert.equal(classifyManualFill({}, 'r5c7', 3).weight, 8.5)
}

// 2) 逻辑工具标签解析
{
  const cases = [
    ['逻辑工具：数链（强链环） → 删 r1c3:5、r8c1:5', '强链环', 6.8],
    ['逻辑工具：数链（X链+1） → 删 r1c3:9、r4c1:9', 'X链', 6.0],
    ['逻辑工具：数链（XY链） → 删 r3c1:7', 'XY链', 6.5],
    ['逻辑工具：数链（异数链） → 删 r3c6:5', '异数环（AIC）', 7.0],
    ['逻辑工具：数链（X环+1） → 删 r1c6:5', 'X环', 6.5],
    ['逻辑工具：数链（摩天楼） → 删 r1c3:5', '摩天楼', 4.4],
    ['逻辑工具：数对（显性数对） → 删 r1c6:5', '显性数对', 3.0],
    ['逻辑工具：数对（隐性数对） → 删 r1c6:5', '隐性数对', 3.4],
    ['逻辑工具：鱼（带鳍三剑鱼） → 删 r9c2:9', '带鳍三剑鱼', 5.4],
    ['逻辑工具：鱼（三剑鱼） → 删 r9c4:4', '三剑鱼', 4.4],
    ['逻辑工具：翼（W-Wing） → 删 r1c3:5', 'W翼', 4.4],
    ['逻辑工具：翼（Y翼） → 删 r3c2:8', 'Y翼', 4.2],
    ['逻辑工具：翼（WXYZ翼） → 删 r3c9:5', 'WXYZ翼', 6.4],
    ['逻辑工具：剩余（宫剩余） → 删 r4c1:9', '宫剩余', 2.2],
    ['逻辑工具：唯一性（UR1） → 删 r1c1:5', 'UR1（唯一矩形 1）', 4.6],
    ['逻辑工具：唯一性（BUG+1） → 填 r1c1=5', 'BUG+1', 5.6],
    ['逻辑工具：排除法 → 填 r1c1=5', '排除法', 1.4],
    ['逻辑工具：唯一余数 → 填 r1c1=5', '唯一余数', 1.0],
  ]
  for (const [label, name, w] of cases) {
    const t = parseLogicLabel(label)
    assert.ok(t, label)
    assert.equal(t.name, name, label)
    assert.equal(t.weight, w, label)
  }
  assert.equal(parseLogicLabel('填 r1c1=5'), null)
}

// 3) 80 给定自定义题：手动填唯一余数 → 题目 SE 1.0 / 你的技巧 1.0 / 相当
{
  const m = buildFinishCard({
    entries: [mk('开始', givens80, 'start'), mk('填 r1c1=5', full)],
    current: 1, puzzleId: 'DIY', puzzleLabel: '自定义题目', puzzleLevel: '自定义', givens: givens80, timeMs: 15000,
  })
  assert.equal(m.puzzleScore, 1.0); assert.equal(m.puzzleScoreSource, 'computed')
  assert.equal(m.userScore, 1.0); assert.equal(m.verdict.kind, 'same')
  assert.equal(m.used.length, 1); assert.equal(m.used[0].name, '唯一余数'); assert.equal(m.used[0].count, 1)
  assert.equal(m.timeText, '00:15'); assert.ok(m.puzzleDiffText.includes('SE 1.0')); assert.ok(m.userDiffText.includes('1.0'))
  assert.ok(/手动|唯一余数/.test(m.explain.user))
  assert.ok(m.shareText.includes('自定义题目') && m.shareText.includes('00:15') && m.shareText.includes('题目难度：SE 1.0') && m.shareText.includes('我的技巧难度：1.0') && m.shareText.includes('与标准解难度相当'))
}

// 4) 71 给定自定义题：先猜 r5c7=7（非单数 → 假设/试填 8.5），再自动1 填完 → 题目 SE 1.3 < 8.5 → 挑战成功（更高阶）
{
  const afterGuess = { ...givens71, r5c7: 7 }
  const m = buildFinishCard({
    entries: [mk('开始', givens71, 'start'), mk('填 r5c7=7', afterGuess), mk('自动1：填入 r2c4=1、r9c3=5、r4c2=5 等共 9 格', full)],
    current: 2, puzzleId: 'DIY', puzzleLabel: '自定义题目', puzzleLevel: '自定义', givens: givens71, timeMs: 42000,
  })
  assert.equal(m.puzzleScore, 1.3, '自定义题现场 seRate=1.3')
  assert.equal(m.userScore, 8.5); assert.equal(m.verdict.kind, 'harder'); assert.equal(m.guessCount, 1)
  assert.ok(m.used.some((t) => t.name === '假设 / 试填' && t.weight === 8.5 && t.count === 1))
  assert.ok(m.used.some((t) => /自动1/.test(t.name))); assert.equal(m.auto1Count, 9)
  assert.ok(/挑战成功/.test(m.verdict.title) && /更高阶/.test(m.verdict.text) && /更简单的路/.test(m.verdict.text) && /假设 \/ 试填/.test(m.verdict.text))
  assert.ok(m.shareText.includes('题目难度：SE 1.3') && m.shareText.includes('我的技巧难度：8.5') && /挑战成功/.test(m.shareText))
  assert.ok(m.shareText.length < 260)
}

// 5) 逻辑工具：Nx57（续三十九后 SE 6.4）用强链环 6.8 → 更高阶；Nx25（SE 6.5）用 X链 6.0 → 更简洁；同权重 → 相当（Nx30 SE 6.0 + X链 6.0）
{
  const base = mk('开始', givens80, 'start')
  const harder = buildFinishCard({ entries: [base, mk('逻辑工具：数链（强链环） → 删 r1c3:5、r8c1:5', afterState(givens80, {})), mk('填 r1c1=5', full)], current: 2, puzzleId: 'Nx57', puzzleLabel: 'Nx57', puzzleLevel: '硬核', timeMs: 60000 })
  assert.equal(harder.puzzleScore, 6.4); assert.equal(harder.userScore, 6.8); assert.equal(harder.verdict.kind, 'harder'); assert.ok(harder.used.some((t) => t.name === '强链环' && t.weight === 6.8))
  // 续四十三：完成卡另给体验参考分（技巧共识 + 体验负担）；对比仍按技巧共识口径（puzzleScore=base）
  assert.equal(harder.puzzleUxScore, 8.2); assert.equal(harder.puzzleUxText, '体验参考 8.2 · 大师'); assert.match(harder.puzzleUxNote, /体验参考 8\.2.*技巧共识 6\.4.*体验负担 1\.8/); assert.match(harder.explain.puzzle, /体验参考分/)
  const simpler = buildFinishCard({ entries: [base, mk('逻辑工具：数链（X链） → 删 r1c3:9', afterState(givens80, {})), mk('填 r1c1=5', full)], current: 2, puzzleId: 'Nx25', puzzleLabel: 'Nx25', puzzleLevel: '宗师', timeMs: 90000 })
  assert.equal(simpler.puzzleScore, 6.5); assert.equal(simpler.userScore, 6.0); assert.equal(simpler.verdict.kind, 'simpler'); assert.ok(/更简洁/.test(simpler.verdict.title))
  const same = buildFinishCard({ entries: [base, mk('逻辑工具：数链（XY链） → 删 r3c1:7', afterState(givens80, {})), mk('填 r1c1=5', full)], current: 2, puzzleId: 'Nx21', puzzleLabel: 'Nx21', puzzleLevel: '硬核', timeMs: 1000 })
  // Nx21 不在 SE_RATINGS（Nx25–75）→ 无内置分数、givens80 为 80 给定 → 现场 seRate=1.0，不是 6.5；改用一个真实内置+同分：用 Nx57(6.0) + X链 6.0
  const same2 = buildFinishCard({ entries: [base, mk('逻辑工具：数链（X链） → 删 r1c3:9', afterState(givens80, {})), mk('填 r1c1=5', full)], current: 2, puzzleId: 'Nx30', puzzleLabel: 'Nx30', puzzleLevel: '宗师', timeMs: 1000 })
  assert.equal(same2.puzzleScore, 6.0); assert.equal(same2.userScore, 6.0); assert.equal(same2.verdict.kind, 'same')
  void same
}
function afterState(vals, extra) { return { ...vals, ...extra } }

// 6) 撤销 / 重启 / 撤销：重启 重放
{
  const base = mk('开始', givens80, 'start')
  const logic = mk('逻辑工具：数链（XY链） → 删 r3c1:7', givens80)
  const undo = mk('撤销：逻辑工具：数链（XY链） → 删 r3c1:7', givens80, 'undo'); undo.of = '逻辑工具：数链（XY链） → 删 r3c1:7'
  const fill = mk('填 r1c1=5', full)
  const m = buildFinishCard({ entries: [base, logic, undo, fill], current: 3, puzzleId: 'Nx57', puzzleLabel: 'Nx57', timeMs: 5000 })
  assert.equal(m.userScore, 1.0, '被撤销的 XY链不计入'); assert.equal(m.used.some((t) => t.name === 'XY链'), false); assert.ok(m.used.some((t) => t.name === '唯一余数'))
  // 重启清空之前的技巧
  const restart = mk('重启', givens80, 'restart')
  const m2 = buildFinishCard({ entries: [base, mk('逻辑工具：数链（强链环） → 删 r1c3:5', givens80), restart, fill], current: 3, puzzleId: 'Nx57', puzzleLabel: 'Nx57', timeMs: 5000 })
  assert.equal(m2.userScore, 1.0); assert.equal(m2.used.some((t) => t.name === '强链环'), false)
  // 撤销：重启 → 恢复重启前的栈（强链环又算数）
  const undoRestart = mk('撤销：重启', givens80, 'undo'); undoRestart.of = '重启'
  const m3 = buildFinishCard({ entries: [base, mk('逻辑工具：数链（强链环） → 删 r1c3:5', givens80), restart, undoRestart, fill], current: 4, puzzleId: 'Nx57', puzzleLabel: 'Nx57', timeMs: 5000 })
  assert.equal(m3.userScore, 6.8); assert.ok(m3.used.some((t) => t.name === '强链环' && t.weight === 6.8)); assert.ok(m3.used.some((t) => t.name === '唯一余数'))
}

// 7) ALS 构建 / 自动1 并入填数 / 只走标注（无技巧） / 状态缺失（手动未记录）
{
  const base = mk('开始', givens80, 'start')
  const als = buildFinishCard({ entries: [base, mk('构建 ALS XY-Wing：X=5 Y=7 Z=3', givens80), mk('自动1：填入 r1c1=5、r2c2=3 等共 4 格（含 2 个区块唯一位置：…）', full)], current: 2, puzzleId: 'DIY', givens: givens80, timeMs: 3000 })
  assert.equal(als.userScore, 6.5, 'ALS 6.5 > 自动1 1.4'); assert.ok(als.used.some((t) => t.name === 'ALS XY-Wing' && t.weight === 6.5)); assert.equal(als.auto1Count, 4); assert.ok(als.used.some((t) => /含区块唯一位置/.test(t.name) && t.weight === 1.4))
  // 并入填数的自动1 后缀：填 r1c1=5（自动1 3 格·含 1 个区块唯一位置）
  const merged = buildFinishCard({ entries: [base, mk('填 r1c1=5（自动1 3 格·含 1 个区块唯一位置）', full)], current: 1, puzzleId: 'DIY', givens: givens80, timeMs: 3000 })
  assert.equal(merged.userScore, 1.4); assert.equal(merged.auto1Count, 4); assert.equal(merged.manualCount, 0)
  // 只有着色/候选 → 无技巧 → 手动结论
  const manual = buildFinishCard({ entries: [base, mk('着色 r1c1 绿', givens80), mk('候选 r1c1 1/2', givens80), mk('填 r1c1=5', full)], current: 3, puzzleId: 'DIY', givens: givens80, timeMs: 3000 })
  assert.equal(manual.userScore, 1.0, '手动单数仍算唯一余数')
  // 状态缺失：手动填数无法分类 → 未记录技巧 → 手动结论，不编造
  const noState = buildFinishCard({ entries: [{ label: '开始', kind: 'start' }, { label: '填 r1c1=5', kind: 'edit' }], current: 1, puzzleId: 'DIY', givens: givens80, timeMs: 3000 })
  assert.equal(noState.userScore, null); assert.equal(noState.verdict.kind, 'manual'); assert.equal(noState.manualCount, 1); assert.ok(/全程独立完成/.test(noState.verdict.title)); assert.ok(/手动填数 1 步/.test(noState.verdict.text))
  // 只手动非单数（无自动1）：8.5 vs 1.3 → 更高阶
  const onlyGuess = buildFinishCard({ entries: [{ label: '开始', kind: 'start', state: stateOf(givens71) }, { label: '填 r5c7=7', kind: 'edit', state: stateOf({ ...givens71, r5c7: 7 }) }], current: 1, puzzleId: 'DIY', givens: givens71, timeMs: 3000 })
  assert.equal(onlyGuess.userScore, 8.5); assert.equal(onlyGuess.verdict.kind, 'harder')
  // 无 givens / 不足 17：题目难度未评分 → rated 结论
  const rated = buildFinishCard({ entries: [base, mk('填 r1c1=5', full)], current: 1, puzzleId: 'X', givens: {}, timeMs: 3000 })
  assert.equal(rated.puzzleScore, null); assert.equal(rated.verdict.kind, 'rated'); assert.ok(/未评 SE 参考分/.test(rated.verdict.text))
}

// 8) 内置题离线 SE 与 seRate 一致（抽查），自定义 71 盘现场估算 = 1.3
{
  const r71 = seRate({ values: givens71 }); assert.equal(r71.score, 1.3)
  const r57 = seRate({ values: { ...givens80 } }); assert.equal(r57.score, 1.0)
  assert.equal(SE_RATINGS.Nx57.score, 6.4)
}

console.log('web finish-card: 8 groups — 手动填数分类/逻辑标签解析/80给定相当/71给定猜+自动1更高阶/逻辑更高阶·更简洁·相当/撤销重启重放/ALS·自动1·无状态·无评分/SE一致 OK')
