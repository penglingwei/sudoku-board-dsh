/**
 * 续三十五（2026-12-29 19:56 用户）：「完成卡片，正向激励」。
 *
 * 用户原话：现在网站的难度评分和用到的技巧有关系吗？做完之后网站评估一下我用的策略对应多少评分；
 * 如果比标准解答的评分高，可能是我用了更高难度的技巧、其实有简单解。弹窗显示：用了多少时间、
 * 这数独是什么难度、我的技巧对应什么难度、一个分享按钮。
 *
 * 口径（与完成卡 UI 的说明一致）：
 *  - 题目难度 = SE 参考分（自算，非官方）：按标准逻辑路径由简到难会用到的最难技巧权重 + 0.1×(多用次数−1)；
 *    内置题用离线预算的 SE_RATINGS，自定义题在卡片里用同一 seRate 现场估算（快：80 给定 0ms、易题 5ms、7+ 约 0.2s）。
 *  - 你的技巧难度 = 本局时间轴里**实际用到**的技巧的最大权重：
 *      · 逻辑工具命中应用的技巧（数链/数对/翼/鱼/剩余/唯一性/ALS…）按 SE 参考权重；
 *      · 自动1（唯一余数 1.0 / 含区块唯一位置 1.4）；
 *      · 手动填数：当前盘面下该格只剩 1 个合法候选 → 唯一余数 1.0；该数字在宫/行列只剩一个位置 → 排除法 1.2–1.4；
 *        其余非单数的手动填数按「假设 / 试填」= 8.5（填数默认就是假设；也覆盖了用户说的“用了更高阶的猜法”场景）；
 *      · ALS 构建/推断 = 6.5；异数环/AIC = 7.0；剩余类 2.2–2.6（SE 权重表没有的扩展近似，卡片说明里写明）。
 *  - 对比：你的技巧难度 > 题目 SE → 用了更高阶技巧（其实有更简单的路）；< → 比标准解更简洁；≈ → 相当。
 *  - 纯手填（未记录到技巧）也如实展示（手动填数 N 步），不编造。
 *
 * 纯函数模块（无 DOM 依赖）：buildFinishCard({ entries, current, puzzleId, puzzleLabel, puzzleLevel, givens, timeMs, timeText, siteUrl })
 * entries/current 来自 BoardCard 的内存时间轴（每条 { label, kind, state, of? }）；先按「撤销/重启/回看」重放出真正生效的操作栈。
 */
import { SE_WEIGHTS, seLevel, seRate } from './se-rating.js'
import { seRatingFor } from './se-ratings.js'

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

function toValueMap(x) {
  const out = {}
  if (!x) return out
  if (typeof x.entries === 'function') {
    for (const [k, v] of x.entries()) { const n = Number(v && typeof v === 'object' ? v.digit : v); if (CELLS.includes(k) && n >= 1 && n <= 9) out[k] = n }
    return out
  }
  for (const k of Object.keys(x)) { const n = Number(x[k] && typeof x[k] === 'object' ? x[k].digit : x[k]); if (CELLS.includes(k) && n >= 1 && n <= 9) out[k] = n }
  return out
}

function legalCandidates(values, cell) {
  const used = new Set()
  for (const p of PEERS[cell]) if (values[p] !== undefined) used.add(values[p])
  const out = []
  for (let d = 1; d <= 9; d += 1) if (!used.has(d)) out.push(d)
  return out
}

function unitCells(cell) {
  const r = Number(cell[1]), c = Number(cell[3])
  const row = [], col = [], box = []
  for (let i = 1; i <= 9; i += 1) { row.push('r' + r + 'c' + i); col.push('r' + i + 'c' + c) }
  const br = Math.floor((r - 1) / 3) * 3 + 1, bc = Math.floor((c - 1) / 3) * 3 + 1
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) box.push('r' + (br + i) + 'c' + (bc + j))
  return { row, col, box }
}

/** 技巧关键词 → { id, name, weight }（顺序：先具体后笼统；带鳍鱼在鱼之前）。 */
const TECH_RULES = [
  [/异数环|异数链|AIC/i, 'aic', '异数环（AIC）', 7.0],
  [/强链环/, 'strong-ring', '强链环', SE_WEIGHTS['strong-ring']],
  [/XY链|XY-Chain/i, 'xy-chain', 'XY链', SE_WEIGHTS['xy-chain']],
  [/X环|X-Cycle/i, 'x-cycle', 'X环', SE_WEIGHTS['x-cycle']],
  [/X链|X-Chain/i, 'x-chain', 'X链', SE_WEIGHTS['x-chain']],
  [/摩天楼|Skyscraper/i, 'skyscraper', '摩天楼', SE_WEIGHTS['skyscraper']],
  [/双线风筝|Two-String Kite/i, 'two-string-kite', '双线风筝', SE_WEIGHTS['two-string-kite']],
  [/起重机|Crane/i, 'crane', '起重机', SE_WEIGHTS['crane']],
  [/带鳍.*?三剑鱼|带鳍三剑鱼|Finned Swordfish/i, 'finned-swordfish', '带鳍三剑鱼', SE_WEIGHTS['finned-swordfish']],
  [/带鳍.*?水母|带鳍水母|Finned Jellyfish/i, 'finned-jellyfish', '带鳍水母', SE_WEIGHTS['finned-jellyfish']],
  [/带鳍.*?X翼|带鳍X翼|Finned X-Wing/i, 'finned-x-wing', '带鳍X翼', SE_WEIGHTS['finned-x-wing']],
  [/WXYZ翼|WXYZ-Wing/i, 'wxyz-wing', 'WXYZ翼', SE_WEIGHTS['wxyz-wing']],
  [/XYZ翼|XYZ-Wing/i, 'xyz-wing', 'XYZ翼', SE_WEIGHTS['xyz-wing']],
  [/W翼|W-Wing/i, 'w-wing', 'W翼', SE_WEIGHTS['w-wing']],
  [/Y翼|XY-Wing|Y-Wing/i, 'y-wing', 'Y翼', SE_WEIGHTS['y-wing']],
  [/三剑鱼|Swordfish/i, 'swordfish', '三剑鱼', SE_WEIGHTS['swordfish']],
  [/水母|Jellyfish/i, 'jellyfish', '水母', SE_WEIGHTS['jellyfish']],
  [/X翼|X-Wing/i, 'x-wing', 'X翼', SE_WEIGHTS['x-wing']],
  [/BUG\+1/i, 'bug-plus-one', 'BUG+1', SE_WEIGHTS['bug-plus-one']],
  [/UR2|唯一矩形\s*2|Unique Rectangle.*2/i, 'unique-rectangle-2', 'UR2（唯一矩形 2）', SE_WEIGHTS['unique-rectangle-2']],
  [/UR1|唯一矩形\s*1|Unique Rectangle.*1/i, 'unique-rectangle-1', 'UR1（唯一矩形 1）', SE_WEIGHTS['unique-rectangle-1']],
  [/唯一矩形|Unique Rectangle/i, 'unique-rectangle', '唯一矩形', SE_WEIGHTS['unique-rectangle']],
  [/简单着色|Simple Coloring|染色/i, 'simple-coloring', '简单着色', SE_WEIGHTS['simple-coloring']],
  [/group剩余/, 'remainder-group', 'group剩余', 2.6],
  [/宫剩余/, 'remainder-box', '宫剩余', 2.2],
  [/行列剩余/, 'remainder-line', '行列剩余', 2.4],
  [/剩余/, 'remainder', '剩余', 2.2],
  [/区块排除法|Locked Candidate/i, 'locked-candidate', '区块排除法', SE_WEIGHTS['locked-candidate']],
  [/隐性数对|Hidden Pair/i, 'hidden-pair', '隐性数对', SE_WEIGHTS['hidden-pair']],
  [/显性数对|Naked Pair/i, 'naked-pair', '显性数对', SE_WEIGHTS['naked-pair']],
  [/数对/, 'pair', '数对', SE_WEIGHTS['naked-pair']],
  [/隐性三数组|Hidden Triple/i, 'hidden-triple', '隐性三数组', SE_WEIGHTS['hidden-triple']],
  [/显性三数组|Naked Triple/i, 'naked-triple', '显性三数组', SE_WEIGHTS['naked-triple']],
  [/三数对/, 'triple', '三数对', SE_WEIGHTS['naked-triple']],
  [/隐性四数组|Hidden Quad/i, 'hidden-quad', '隐性四数组', SE_WEIGHTS['hidden-quad']],
  [/显性四数组|Naked Quad/i, 'naked-quad', '显性四数组', SE_WEIGHTS['naked-quad']],
  [/四数对/, 'quad', '四数对', SE_WEIGHTS['naked-quad']],
  [/排除法|Hidden Single/i, 'hidden-single', '排除法', SE_WEIGHTS['hidden-single']],
  [/唯一余数|Naked Single/i, 'naked-single', '唯一余数', SE_WEIGHTS['naked-single']],
  [/最后数|Last Digit/i, 'last-digit', '最后数', SE_WEIGHTS['last-digit']],
  [/单数/, 'single', '单数', SE_WEIGHTS['naked-single']],
  [/唯一解|唯一性|Uniqueness/i, 'uniqueness', '唯一性', SE_WEIGHTS['unique-rectangle']],
  [/ALS/i, 'als', 'ALS', 6.5],
]

function matchTech(text) {
  for (const [re, id, name, weight] of TECH_RULES) if (re.test(text)) return { id, name, weight }
  return null
}

/** 解析「逻辑工具：<按钮标签>（<简称[+N]>） → …」的标签。 */
export function parseLogicLabel(label) {
  const s = String(label || '')
  if (!s.startsWith('逻辑工具：')) return null
  const body = s.slice('逻辑工具：'.length).trim()
  const m = body.match(/^([^（→·]+?)(?:（([^）]+)）)?\s*(?:→|·|$)/)
  const base = (m && m[1] ? m[1] : '').trim()
  const shortRaw = (m && m[2] ? m[2] : '').trim()
  // 注意：BUG+1 本身以 +1 结尾，不能当成「+N 个同时命中的技巧」剥掉
  const short = (/^BUG\+1$/i.test(shortRaw) ? shortRaw : shortRaw.replace(/\+\d+$/, '')).trim()
  for (const probe of [short, base]) {
    if (!probe) continue
    const t = matchTech(probe)
    if (t) return t
  }
  return null
}

/** 手动填数分类：唯一余数 1.0 / 排除法 1.2–1.4 / 假设·试填 8.5。 */
export function classifyManualFill(preValues, cell, digit) {
  const pre = toValueMap(preValues)
  if (pre[cell] !== undefined) return { id: 'manual', name: '手动填数', weight: null, manual: true }
  const legal = legalCandidates(pre, cell)
  const d = Number(digit)
  if (!legal.includes(d)) return { id: 'manual', name: '手动填数', weight: null, manual: true }
  if (legal.length === 1) return { id: 'naked-single', name: '唯一余数', weight: SE_WEIGHTS['naked-single'] }
  const units = unitCells(cell)
  for (const [kind, cells] of [['row', units.row], ['col', units.col], ['box', units.box]]) {
    const spots = cells.filter((x) => pre[x] === undefined && legalCandidates(pre, x).includes(d))
    if (spots.length === 1 && spots[0] === cell) {
      const w = kind === 'box' ? SE_WEIGHTS['hidden-single-box'] : (kind === 'row' || kind === 'col' ? SE_WEIGHTS['hidden-single'] : SE_WEIGHTS['hidden-single-line'])
      return { id: 'hidden-single', name: '排除法', weight: w }
    }
  }
  return { id: 'assumption', name: '假设 / 试填', weight: SE_WEIGHTS.forcing, assumption: true }
}

/** 重放时间轴（从开始/最近一次重启起，按 active path 到 current；撤销节点弹出上一步；撤销：重启恢复重启前栈）。 */
function activeOps(entries, current) {
  const list = Array.isArray(entries) ? entries : []
  const cur = Math.max(0, Math.min(list.length - 1, Number.isFinite(current) ? current : list.length - 1))
  let stack = []
  let curState = list[0] ? list[0].state : null
  let restartSaved = null
  for (let i = 0; i <= cur; i += 1) {
    const e = list[i] || {}
    const kind = e.kind || 'edit'
    if (kind === 'start') { stack = []; curState = e.state || null; restartSaved = null; continue }
    if (kind === 'restart') { restartSaved = { stack: stack.slice(), curState }; stack = []; curState = e.state || null; continue }
    if (kind === 'undo') {
      if (String(e.of || '').replace(/^撤销：/, '') === '重启' && restartSaved) { stack = restartSaved.stack; curState = restartSaved.curState; restartSaved = null }
      else { stack.pop(); curState = e.state || null }
      continue
    }
    stack.push({ label: String(e.label || ''), preState: curState, state: e.state || null })
    curState = e.state || null
  }
  return { stack, curState }
}

function addTech(map, tech) {
  if (!tech || tech.weight === null || tech.weight === undefined) return
  const key = tech.id + '|' + tech.name
  const cur = map.get(key)
  if (cur) cur.count += 1
  else map.set(key, { id: tech.id, name: tech.name, weight: tech.weight, count: 1 })
}

/** 解析自动1 标签（独立节点或并入填数的后缀），返回 { hidden, count }。 */
function parseAuto1(label) {
  const merged = label.match(/自动1 (\d+) 格(?:·含 (\d+) 个区块唯一位置)?/)
  if (merged) return { hidden: Number(merged[2] || 0), count: Number(merged[1] || 0) }
  const hiddenM = label.match(/区块唯一位置/)
  const total = label.match(/等共 (\d+) 格/)
  const cells = label.match(/r[1-9]c[1-9]=[1-9]/g) || []
  const count = total ? Number(total[1]) : cells.length
  return { hidden: hiddenM ? (Number((label.match(/含 (\d+) 个区块唯一位置/) || [])[1] || 1)) : 0, count }
}

/**
 * 生成完成卡数据模型。
 * @param {{entries:Array, current:number, puzzleId?:string, puzzleLabel?:string, puzzleLevel?:string, givens?:object, timeMs?:number, timeText?:string, siteUrl?:string}} input
 */
export function buildFinishCard(input = {}) {
  const entries = Array.isArray(input.entries) ? input.entries : []
  const current = input.current
  const { stack, curState } = activeOps(entries, current)
  const techMap = new Map()
  let manualCount = 0
  let guessCount = 0
  let auto1Count = 0
  const otherOps = []

  for (const op of stack) {
    const label = op.label
    if (/^逻辑工具：/.test(label)) {
      const t = parseLogicLabel(label)
      if (t) addTech(techMap, t)
      else otherOps.push(label)
      continue
    }
    if (/^ALS[：:]|^构建 ALS/.test(label)) { addTech(techMap, { id: 'als', name: 'ALS XY-Wing', weight: 6.5 }); continue }
    if (/^自动1：/.test(label)) {
      const a = parseAuto1(label)
      auto1Count += a.count || 1
      addTech(techMap, { id: a.hidden > 0 ? 'auto1-hidden' : 'auto1-naked', name: a.hidden > 0 ? '自动1（含区块唯一位置）' : '自动1（唯一余数）', weight: a.hidden > 0 ? SE_WEIGHTS['hidden-single'] : SE_WEIGHTS['naked-single'] })
      continue
    }
    const fill = label.match(/^填 (r[1-9]c[1-9])=([1-9])/)
    if (fill) {
      if (/（自动1 \d+ 格/.test(label)) {
        const a = parseAuto1(label)
        auto1Count += (a.count || 0) + 1
        addTech(techMap, { id: a.hidden > 0 ? 'auto1-hidden' : 'auto1-naked', name: a.hidden > 0 ? '自动1（含区块唯一位置）' : '自动1（唯一余数）', weight: a.hidden > 0 ? SE_WEIGHTS['hidden-single'] : SE_WEIGHTS['naked-single'] })
      } else {
        manualCount += 1
        const pre = op.preState || (stack.indexOf(op) > 0 ? stack[stack.indexOf(op) - 1].state : null)
        const t = pre ? classifyManualFill((pre && pre.values) || {}, fill[1], fill[2]) : { id: 'manual', name: '手动填数（未记录技巧）', weight: null, manual: true }
        if (t.assumption) guessCount += 1
        addTech(techMap, t)
      }
      continue
    }
    // 候选/全标/着色/链/候选色/双色/清除等标注或辅助操作：不计入技巧
    otherOps.push(label)
  }

  const used = [...techMap.values()].sort((a, b) => (b.weight - a.weight) || (b.count - a.count) || a.name.localeCompare(b.name))
  const userScore = used.length ? Math.max(...used.map((t) => t.weight)) : null
  const top = used[0] || null

  // 题目 SE 参考分：内置题用离线预算；自定义/导入题用同一 seRate 现场估算（givens ≥17）
  let puzzleScore = null
  let puzzleUxScore = null
  let puzzleMax = null
  let puzzleScoreSource = ''
  const stored = input.puzzleId ? seRatingFor(input.puzzleId) : null
  if (stored && Number.isFinite(Number(stored.score))) {
    puzzleScore = Number(stored.score); puzzleMax = stored.maxTechnique || null; puzzleScoreSource = 'stored'
    puzzleUxScore = Number.isFinite(Number(stored.uxScore)) ? Number(stored.uxScore) : puzzleScore
  } else if (input.givens && Object.keys(input.givens).length >= 17) {
    try {
      const r = seRate({ values: input.givens })
      if (r && Number.isFinite(Number(r.score))) {
        puzzleScore = Number(r.score); puzzleMax = r.maxTechnique || null; puzzleScoreSource = 'computed'
        puzzleUxScore = Number.isFinite(Number(r.uxScore)) ? Number(r.uxScore) : puzzleScore
      }
    } catch { /* ignore */ }
  }

  const timeMs = Number.isFinite(Number(input.timeMs)) ? Math.max(0, Number(input.timeMs)) : 0
  const timeText = input.timeText || (() => {
    const s = Math.floor(timeMs / 1000); const m = Math.floor(s / 60); const h = Math.floor(m / 60)
    const ss = String(s % 60).padStart(2, '0')
    return h > 0 ? h + ':' + String(m % 60).padStart(2, '0') + ':' + ss : String(m).padStart(2, '0') + ':' + ss
  })()
  const puzzleLabel = String(input.puzzleLabel || input.puzzleId || '数独')
  const puzzleLevel = String(input.puzzleLevel || '')
  const puzzleScoreText = puzzleScore !== null ? 'SE ' + puzzleScore.toFixed(1) + ' · ' + seLevel(puzzleScore) : '未评分'
  // 续四十三：体验参考分（技巧共识 + 体验负担；与 SE 并列展示，不改变对比口径——对比仍按技巧共识既有口径）。
  const puzzleUxText = puzzleUxScore !== null ? '体验参考 ' + puzzleUxScore.toFixed(1) + ' · ' + seLevel(puzzleUxScore) : ''
  const puzzleUxNote = puzzleUxScore !== null && puzzleScore !== null
    ? '体验参考 ' + puzzleUxScore.toFixed(1) + '（技巧共识 ' + puzzleScore.toFixed(1) + (puzzleUxScore - puzzleScore > 0.05 ? ' + 体验负担 ' + (puzzleUxScore - puzzleScore).toFixed(1) : '') + '；卡点/工作量/扫描/找牌成本，自算非官方）'
    : ''
  const puzzleDiffText = puzzleScore !== null
    ? puzzleScoreText + (puzzleLevel ? ' · ' + puzzleLevel : '')
    : (puzzleLevel || '未评分')
  const userDiffText = userScore !== null ? userScore.toFixed(1) + ' · ' + seLevel(userScore) : '未记录技巧'

  // 对比 / 正向激励
  let verdict
  if (userScore === null) {
    verdict = {
      kind: 'manual',
      title: '全程独立完成！',
      text: manualCount > 0
        ? '这局没有用逻辑工具/自动1 记录技巧（手动填数 ' + String(manualCount) + ' 步）——按本局实际记录不计技巧分，独立推演完成就是最棒的！'
        : '这局没有可统计的技巧记录——独立完成就是最棒的！',
      share: '全程独立完成',
    }
  } else if (puzzleScore !== null) {
    const diff = Math.round((userScore - puzzleScore) * 10) / 10
    if (diff > 0.05) {
      verdict = {
        kind: 'harder',
        title: '挑战成功：你用了更高阶的技巧！',
        text: '你用了 ' + (top ? top.name : '高阶技巧') + '（' + userScore.toFixed(1) + '），比这道题的标准解（SE ' + puzzleScore.toFixed(1) + '）更高阶——这题其实有更简单的路，你却硬核推完了！',
        share: '挑战成功：用了比标准解更高阶的技巧，这题其实有更简单的路',
      }
    } else if (diff < -0.05) {
      verdict = {
        kind: 'simpler',
        title: '漂亮：比标准解更简洁！',
        text: '你的技巧难度 ' + userScore.toFixed(1) + ' 低于题目 SE ' + puzzleScore.toFixed(1) + '——用更基础/更巧的技巧就搞定了这道题！',
        share: '比标准解更简洁，用更基础的技巧就搞定了',
      }
    } else {
      verdict = {
        kind: 'same',
        title: '稳：与标准解难度相当！',
        text: '你的技巧难度 ' + userScore.toFixed(1) + ' ≈ 题目 SE ' + puzzleScore.toFixed(1) + '，走的是标准难度的解法。',
        share: '与标准解难度相当',
      }
    }
  } else {
    verdict = {
      kind: 'rated',
      title: '完成！',
      text: '本局技巧难度 ' + userScore.toFixed(1) + '（' + seLevel(userScore) + '）——自定义题未评 SE 参考分，无法与标准解比较。',
      share: '完成！技巧难度 ' + userScore.toFixed(1),
    }
  }

  const siteUrl = String(input.siteUrl || 'https://penglingwei.github.io/sudoku-board-dsh/')
  const shareLines = [
    '我在数独 ' + puzzleLabel + ' 用时 ' + timeText + ' 完成！',
    '题目难度：' + (puzzleScore !== null ? 'SE ' + puzzleScore.toFixed(1) + '（' + seLevel(puzzleScore) + '）' : '未评分') + (puzzleLevel ? ' · ' + puzzleLevel : ''),
    userScore !== null
      ? '我的技巧难度：' + userScore.toFixed(1) + '（' + seLevel(userScore) + '）' + (used.length ? ' · ' + used.slice(0, 3).map((t) => t.name + (t.count > 1 ? '×' + t.count : '')).join('、') : '')
      : '我的技巧：手动推演（' + String(manualCount) + ' 步，未用逻辑工具）',
    verdict.share,
    siteUrl,
  ]

  return {
    timeText, timeMs,
    puzzleLabel, puzzleLevel, puzzleScore, puzzleUxScore, puzzleMax, puzzleScoreSource, puzzleDiffText, puzzleScoreText, puzzleUxText, puzzleUxNote,
    userScore, userDiffText, used, top, manualCount, guessCount, auto1Count, otherOpsCount: otherOps.length,
    verdict,
    shareText: shareLines.join('\n'),
    siteUrl,
    explain: {
      puzzle: '题目难度 = SE 参考分（技巧共识，自算非官方：标准逻辑路径最难技巧权重 + 0.1×(多用次数−1)）+ 体验参考分（再叠加卡点/工作量/扫描/找牌成本，自算 UX 向参考）；完成卡对比仍按技巧共识口径。',
      user: '我的技巧难度 = 本局时间轴实际用到的技巧最大权重：逻辑工具命中技巧、自动1、手动单数填数（唯一余数 1.0 / 排除法 1.2–1.4）；手动非单数填数按「假设 / 试填」8.5；纯手填不编造。',
      weights: '权重沿用 SE 参考权重；异数环（AIC）7.0、ALS 6.5、剩余类 2.2–2.6 为扩展近似；同技巧多次只计最大权重、列表显示次数。',
    },
  }
}

export default { buildFinishCard, parseLogicLabel, classifyManualFill }
