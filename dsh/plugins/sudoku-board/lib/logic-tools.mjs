/**
 * Logic tools — the simplified, aggregated tool palette used by the /v2/ version preview page
 * (2026-12-28 late night, 续十二; user: 「你简化一下工具哈，聚合一下，但是也设计一下」/
 * 「起重机、摩天轮这些，其实都可以简化成一个按钮…其实也是链」/「那个数对，你就叫数对，
 * 几数对啊，什么显性隐性啊，都工具判断」).
 *
 * 续十九: the web UI now shows 4 family keys (数对/数链/翼/鱼 — LOGIC_FAMILY_TOOLS) + ALS;
 * the 9 groups / 18 granular tools below remain for tests/compat and as family members.
 * 9 groups / 18 aggregate buttons covering every implemented detector (32) in
 * lib/techniques.mjs:
 *   - 单数：排除法 (hidden-single; includes box/line + last-digit cases) / 唯一余数 (naked-single)
 *   - 数对：数对 / 三数对 / 四数对 — each runs BOTH naked + hidden of that size;
 *           the tool decides which one holds (both may hold; both are applied).
 *   - 区块：区块排除法 (locked-candidate)
 *   - 鱼：X翼 (x-wing) / 三剑鱼 (swordfish) / 水母 (jellyfish)
 *   - 带鳍鱼：带鳍鱼 — runs finned X翼 / 三剑鱼 / 水母 together (auto size)
 *   - 翼：XY-Wing (y-wing) / XYZ-Wing (xyz-wing) / W-Wing (w-wing)
 *   - 链：单数链 — X链 (x-chain) + 摩天楼 (skyscraper) + 双线风筝 (two-string-kite) +
 *         起重机 (crane) in ONE button (auto-detects which single-digit chain pattern holds);
 *         XY链 (xy-chain)
 *   - 染色：简单着色 (simple-coloring)
 *   - 唯一性：唯一矩形 (generic unique-rectangle: types 1/2 auto) / BUG+1 (bug-plus-one)
 *
 * `runLogicTool(state, toolId, { selection, includeInert })` runs every constituent
 * detector on the SAME state/selection and returns one combined result:
 *   - matched is true when at least one constituent matched;
 *   - eliminations / placements are the deduped union of the matched techniques
 *     (all valid — the button applies every pattern the tool found);
 *   - techniqueMatches keeps the per-technique breakdown (name / elims / placements /
 *     patternCells / explanation) so the UI can say WHICH technique actually hit
 *     (e.g. 「单数链 → X链、摩天楼」, 「数对 → 显性数对、隐性数对」);
 *   - selection is authoritative (same rules as detectTechnique): when nothing on the
 *     selection matches but a pattern exists elsewhere, matched=false and
 *     foundElsewhere lists the patterns of every constituent detector.
 *
 * Pure ESM, no dependencies beyond the pure technique engine/catalog.
 */
import { getTechnique } from './techniques-catalog.mjs'
import { detectTechnique } from './techniques.mjs'

/**
 * Short display names for techniques that take part in an aggregate tool.
 * (Single-technique buttons show the tool label itself.)
 */
export const TECH_SHORT = {
  'hidden-single': '排除法',
  'naked-single': '唯一余数',
  'x-wing': 'X翼（二阶鱼）',
  'swordfish': '三剑鱼',
  'jellyfish': '水母（四阶鱼）',
  'finned-x-wing': '带鳍 X翼',
  'finned-swordfish': '带鳍三剑鱼',
  'finned-jellyfish': '带鳍水母',
  'y-wing': 'XY-Wing',
  'xyz-wing': 'XYZ-Wing',
  'w-wing': 'W-Wing',
  'x-chain': 'X链',
  'x-cycle': 'X环',
  'strong-ring': '强链环',
  'skyscraper': '摩天楼',
  'two-string-kite': '双线风筝',
  'crane': '起重机',
  'xy-chain': 'XY链',
  'simple-coloring': '简单着色',
  'locked-candidate': '区块排除法',
  'box-remainder': '宫剩余',
  'line-remainder': '行列剩余',
  'group-remainder': 'group剩余',
  'bug-plus-one': 'BUG+1',
  'unique-rectangle-1': '唯一矩形 1',
  'unique-rectangle-2': '唯一矩形 2',
  'naked-pair': '显性数对',
  'hidden-pair': '隐性数对',
  'naked-triple': '显性三数组',
  'hidden-triple': '隐性三数组',
  'naked-quad': '显性四数组',
  'hidden-quad': '隐性四数组',
}

/**
 * The simplified tool palette: 9 groups / 18 buttons.
 * `id` = stable tool id (data-dev-tech / log), `label` = button text,
 * `sub` = tiny second line under the label, `techniques` = detector ids to run,
 * `aggregate` = true when the button merges >1 detectors / auto-detects a type,
 * `hint` = full tooltip explanation.
 */
export const LOGIC_TOOL_GROUPS = [
  {
    id: 'singles', label: '单数', hint: '排除 / 余数',
    tools: [
      { id: 'hidden-single', label: '排除法', sub: 'Hidden Single', techniques: ['hidden-single'], hint: '排除法（Hidden Single）：某数字在一行/列/宫里只剩一个可放的位置 → 填数（最后数等情形也由它覆盖）' },
      { id: 'naked-single', label: '唯一余数', sub: 'Naked Single', techniques: ['naked-single'], hint: '唯一余数（Naked Single）：某空格只剩 1 个候选 → 填数' },
    ],
  },
  {
    id: 'subsets', label: '数对', hint: '显 / 隐判断',
    tools: [
      { id: 'pair', label: '数对', sub: '显 / 隐自动判断', techniques: ['naked-pair', 'hidden-pair'], aggregate: true, hint: '数对（二数对）：自动判断显性数对 / 隐性数对（命中哪个用哪个；都命中都应用）' },
      { id: 'triple', label: '三数对', sub: '显 / 隐自动判断', techniques: ['naked-triple', 'hidden-triple'], aggregate: true, hint: '三数对：自动判断显性三数组 / 隐性三数组' },
      { id: 'quad', label: '四数对', sub: '显 / 隐自动判断', techniques: ['naked-quad', 'hidden-quad'], aggregate: true, hint: '四数对：自动判断显性四数组 / 隐性四数组' },
    ],
  },
  {
    id: 'intersections', label: '区块', hint: '指向 · 声明',
    tools: [
      { id: 'locked-candidate', label: '区块排除法', sub: 'Pointing · Claiming', techniques: ['locked-candidate'], hint: '区块排除法（Locked Candidate）：区块内某数字只出现在同一行/列 → 排除该行/列其余候选；或反之' },
    ],
  },
  {
    id: 'fish', label: '鱼', hint: '二阶~四阶',
    tools: [
      { id: 'x-wing', label: 'X翼（二阶鱼）', sub: 'X-Wing', techniques: ['x-wing'], hint: 'X翼（二阶鱼 / X-Wing）' },
      { id: 'swordfish', label: '三剑鱼', sub: 'Swordfish', techniques: ['swordfish'], hint: '三剑鱼（三阶鱼 / Swordfish）' },
      { id: 'jellyfish', label: '水母（四阶鱼）', sub: 'Jellyfish', techniques: ['jellyfish'], hint: '水母（四阶鱼 / Jellyfish）' },
    ],
  },
  {
    id: 'finned-fish', label: '带鳍鱼', hint: '带鳍 / 退化',
    tools: [
      { id: 'finned', label: '带鳍鱼', sub: 'X翼 / 三剑鱼 / 水母', techniques: ['finned-x-wing', 'finned-swordfish', 'finned-jellyfish'], aggregate: true, hint: '带鳍/退化鱼：自动判断带鳍 X翼 / 带鳍三剑鱼 / 带鳍水母（命中哪个用哪个；都命中都应用）' },
    ],
  },
  {
    id: 'wings', label: '翼', hint: 'XY / XYZ / W',
    tools: [
      { id: 'y-wing', label: 'XY-Wing', sub: 'Y翼', techniques: ['y-wing'], hint: 'XY-Wing（Y翼）：枢轴恰 2 候选，两翼各与枢轴共享一个数字 → 删两翼共同可见的对方数字' },
      { id: 'xyz-wing', label: 'XYZ-Wing', sub: 'XYZ翼', techniques: ['xyz-wing'], hint: 'XYZ-Wing（XYZ翼）：枢轴恰 3 候选，两翼各与枢轴共享 2 个数字 → 删三格共同可见的目标数字' },
      { id: 'w-wing', label: 'W-Wing', sub: 'W翼', techniques: ['w-wing'], hint: 'W-Wing（W翼）：两个双值格含同一数字，中间以强链相连 → 删共同可见的该数字' },
    ],
  },
  {
    id: 'chains', label: '链', hint: '单数链 / XY链',
    tools: [
      { id: 'single-chain', label: '单数链', sub: 'X链 / 摩天楼 / 双线风筝 / 起重机', techniques: ['x-chain', 'skyscraper', 'two-string-kite', 'crane'], aggregate: true, hint: '单数链：把单数字链技巧合成一键——X链 / 摩天楼 / 双线风筝 / 起重机，工具自动判断命中哪个（都命中都应用）' },
      { id: 'xy-chain', label: 'XY链', sub: 'XY-Chain', techniques: ['xy-chain'], hint: 'XY链（XY-Chain）：双值格首尾相接的链，两端共同可见的候选可删' },
      { id: 'x-cycle', label: 'X环', sub: '偶环 / 奇环', techniques: ['x-cycle'], hint: 'X环（X-Cycle）：同一数字的强链环——偶环上异色共同可见的候选可删；偶环无可删时报「成环、无可排除」（不是矛盾）；奇环报同色相冲' },
      { id: 'strong-ring', label: '强链环', sub: 'XY环 / 染色环', techniques: ['strong-ring'], hint: '强链环（XY环/染色环）：双值格 + 共轭对的强关系跨数字成环（含双色网/染色上的闭环）——偶环上同时看见同数字两色的候选可删；无则成环但无可排除；奇环同色相冲' },
    ],
  },
  {
    id: 'coloring', label: '染色', hint: '强链二染色',
    tools: [
      { id: 'simple-coloring', label: '简单着色', sub: 'Simple Coloring', techniques: ['simple-coloring'], hint: '简单着色（Simple Coloring）：同一数字强链二染色，同色相冲→该色全假；异色共同可见→删' },
    ],
  },
  {
    id: 'remainders', label: '剩余', hint: '宫 / 行列 / group',
    tools: [
      { id: 'remainder-box', label: '宫剩余', sub: '宫 → 行/列', techniques: ['box-remainder'], hint: '宫剩余：某数字在一宫只剩 ≥2 个位置且都在同一行/列 → 排除该行/列宫外的该数字' },
      { id: 'remainder-line', label: '行列剩余', sub: '行/列 → 宫', techniques: ['line-remainder'], hint: '行列剩余：某数字在一行/列只剩 ≥2 个位置且都在同一宫 → 排除该宫其它格的该数字' },
      { id: 'remainder-group', label: 'group剩余', sub: '同组剩余', techniques: ['group-remainder'], hint: 'group剩余：同一组 ≥2 个剩余格同时在 ≥2 个单元里都是完整剩余位置 → 同时看见整组的格可排除该数字' },
    ],
  },
  {
    id: 'uniqueness', label: '唯一性', hint: 'UR / BUG+1',
    tools: [
      { id: 'unique-rectangle', label: '唯一矩形', sub: '各类型自动判断', techniques: ['unique-rectangle'], aggregate: true, hint: '唯一矩形（Unique Rectangle）：自动判断各类唯一矩形（一类 / 二类…）并删数' },
      { id: 'bug-plus-one', label: 'BUG+1', sub: 'BUG + 1', techniques: ['bug-plus-one'], hint: 'BUG+1：除一格 3 候选外其余空格皆双值且各单元成对 → 该格填出现 3 次的候选' },
    ],
  },
]

/**
 * 续十九（2026-12-28 晚 19:06–19:10 user）:「工具现在下面分了很多栏，是因为工具太多了…就数链、ALS、
 * 数对这仨吧…包括什么鱼…『鱼』这个工具，不管带不带鱼鳍，都包含在这个按键里」「都不用『更多』，你就是
 * 这几个键」。
 *
 * 主面板改成少数「家族键」（排在工具页签的数字键位置，不再有下面的分组栏）：
 *   数对 = 数对 / 三数对 / 四数对（显性 + 隐性自动判断）
 *   数链 = 同数链（X链 / 摩天楼 / 双线风筝 / 起重机）+ 异数链（XY链）
 *   翼   = XY-Wing / XYZ-Wing / W-Wing
 *   鱼   = X翼 / 三剑鱼 / 水母 + 带鳍（退化）鱼（带不带鱼鳍都算鱼）
 * ALS 是手动构建 / 查看（切到 ALS 页签），不走自动检测。
 * 细项工具（LOGIC_TOOL_GROUPS 的 18 个）保留在 lib 里给测试 / 兼容，网页不再显示。
 * 数链只选起点 / 终点候选也能查：selection 覆盖 pattern 的首尾格即命中（preferMatches 按覆盖数取最佳）。
 */
export const LOGIC_FAMILY_TOOLS = [
  { id: 'subsets', label: '数对', hint: '数对：先点选候选数（如显性数对的两格）→ 再点它判断所选组合（显性 / 隐性 数对 · 三数对 · 四数对）', members: ['pair', 'triple', 'quad'] },
  { id: 'chains', label: '数链', hint: '数链：先点选候选数或格（起点+终点、多选、环上格都行）→ 判断所选组合（同数链 X链 / 摩天楼 / 双线风筝 / 起重机 + 异数链 XY链 + X环）', members: ['single-chain', 'xy-chain', 'x-cycle', 'strong-ring'] },
  { id: 'wings', label: '翼', hint: '翼：先点选候选数（如两翼端点）→ 再点它判断所选组合（XY-Wing / XYZ-Wing / W-Wing）', members: ['y-wing', 'xyz-wing', 'w-wing'] },
  { id: 'fish', label: '鱼', hint: '鱼：先点选候选数（把整条鱼 / 带鳍的候选都点上；带鳍鱼漏选 1 格、如漏点鳍格也认）→ 再点它判断所选组合（X翼 / 三剑鱼 / 水母，带鳍退化鱼也算鱼）', members: ['x-wing', 'swordfish', 'jellyfish', 'finned'] },
  { id: 'remainders', label: '剩余', hint: '剩余：先点选候选数或格（如一组剩余格 r7c9、r9c9）→ 再点它判断（宫剩余 / 行列剩余 / group剩余）', members: ['remainder-box', 'remainder-line', 'remainder-group'] },
  { id: 'unique', label: '唯一解', hint: '唯一解：先点选候选数或格（唯一矩形的 4 角 / BUG+1 的那一格）→ 判断所选组合（唯一矩形各类型自动判断 + BUG+1）', members: ['unique-rectangle', 'bug-plus-one'] },
]

const GROUP_BY_ID = new Map(LOGIC_TOOL_GROUPS.map((g) => [g.id, g]))
const TOOL_BY_ID = new Map()
for (const group of LOGIC_TOOL_GROUPS) {
  for (const tool of group.tools) TOOL_BY_ID.set(tool.id, Object.assign({ group: group.id, groupLabel: group.label }, tool))
}
const FAMILY_BY_ID = new Map()
for (const fam of LOGIC_FAMILY_TOOLS) {
  const techniques = []
  const memberLabels = []
  for (const mid of fam.members) {
    const t = TOOL_BY_ID.get(mid)
    if (!t) continue
    memberLabels.push(t.label)
    for (const id of t.techniques) if (!techniques.includes(id)) techniques.push(id)
  }
  FAMILY_BY_ID.set(fam.id, Object.assign({ group: 'family', groupLabel: '聚合', aggregate: true, family: true }, fam, { techniques, memberLabels }))
}

/** Resolve one tool by id (undefined when unknown). */
export function getLogicTool(id) {
  return TOOL_BY_ID.get(String(id || ''))
}

/** Resolve one family aggregate by id (subsets / chains / wings / fish). */
export function getLogicFamily(id) {
  return FAMILY_BY_ID.get(String(id || ''))
}

/** True when `id` is a family aggregate (数对 / 数链 / 翼 / 鱼). */
export function isLogicFamily(id) {
  return FAMILY_BY_ID.has(String(id || ''))
}

/** All tools flattened (in palette order). */
export function allLogicTools() {
  return [...TOOL_BY_ID.values()]
}

/** Every detector id reachable through the palette (expanded for display/debug). */
export function logicToolTechniqueIds() {
  const out = []
  for (const tool of TOOL_BY_ID.values()) for (const id of tool.techniques) if (!out.includes(id)) out.push(id)
  return out
}

/** Dedupe cell:digit-style objects keeping first occurrence order. */
function dedupeElims(list) {
  const seen = new Set()
  const out = []
  for (const e of list || []) {
    if (!e || !e.cell || !e.digit) continue
    const k = e.cell + ':' + e.digit
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ cell: e.cell, digit: e.digit })
  }
  return out
}

function dedupePlacements(list) {
  const seen = new Set()
  const out = []
  for (const p of list || []) {
    if (!p || !p.cell || !p.digit) continue
    const k = p.cell + '=' + p.digit
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ cell: p.cell, digit: p.digit })
  }
  return out
}

function uniq(list) {
  const out = []
  for (const x of list || []) if (!out.includes(x)) out.push(x)
  return out
}

/** Short display name(s) for one matched technique result. */
function matchedLabels(techId, det) {
  let names = []
  if (techId === 'unique-rectangle') {
    const kinds = []
    for (const m of det.matches || []) {
      if (m && m.kind && !kinds.includes(m.kind)) kinds.push(m.kind)
    }
    for (const k of kinds) if (TECH_SHORT[k]) names.push(TECH_SHORT[k])
    if (!names.length) names = [TECH_SHORT[techId] || (det.zh || techId)]
  } else {
    names = [TECH_SHORT[techId] || det.zh || techId]
  }
  return names
}

function joinedExplanation(det) {
  const texts = []
  for (const m of det.matches || []) {
    const t = m && typeof m.explanation === 'string' ? m.explanation.trim() : ''
    if (t && !texts.includes(t)) texts.push(t)
  }
  return texts.join('；')
}

/**
 * 续二十 (2026-12-28 20:29 user): 「工具的逻辑是，先选候选数…就是判断用户选的候选数组合能不能
 * 使用『鱼』等工具，现在的方案太主动了」 — selection-scoped matching.
 *
 * 续二十一/二十二 (21:43–22:17 user): 「所有工具都灵活一点，也支持处理“多选格”…默认开启多选
 * 候选数和多选格」「只能选开头跟结尾，我如果多选了，它就识别不出来了，是吧？那这个不行…要有一
 * 点灵活度」「r4c4 的 3 和 9 以及它们的染色组成环了，但是点数链没有识别出来」→ 宽容匹配：
 *   - selCells = 选中的格（点格/点候选都算）；selDigits = 选中候选的数字集合。
 *   - 数对：模式格都在所选格内（多选了格不影响）；若选了候选，所选数字至少有一个属于该数组
 *     （选错数字/只选 1 格不命中）。
 *   - 鱼：整条鱼（含带鳍的鳍格）都在所选格内；若选了候选，所选数字须含鱼数字。
 *   - 翼：所选格至少覆盖模式里的 2 格（两翼端点、3 格含枢轴、再多点无关格都认）。
 *   - 数链（X链/摩天楼/双线风筝/起重机/XY链）：所选格至少覆盖链上 2 格（起点+终点或更多）；
 *     若选了候选，所选数字须都等于链数字（错数字仍 miss）。
 *   - 剩余（宫剩余/行列剩余/group剩余）：所选格须覆盖整组剩余格（可多点别的格）；若选了候选，
 *     所选数字须含该数字。
 *   - X环：选中的候选（同数字、落在环上）或所选格（都在环上）命中；偶环无删数时返回 inert
 *     「成环无可排除」（不报 miss / 不当矛盾）；奇环报同色相冲。
 * 严格模式仍不整盘查找、不提示别处；选得不够（1 格/单端点/只 2 个鱼格）或数字明显不对 → miss。
 */
function strictInstanceOk(inst, selectedKeys, selCells, family, annotationKeys) {
  if (!inst || !Array.isArray(inst.patternCells)) return false
  const pat = uniq(inst.patternCells)
  if (!pat.length || !selCells.length) return false
  const digits = uniq(selectedKeys.map((k) => Number(String(k).split(':')[1])).filter((d) => Number.isInteger(d)))
  const single = inst.digit !== undefined && inst.digit !== null && Number.isFinite(Number(inst.digit))
  const subsetDigits = Array.isArray(inst.digits) ? inst.digits.map(Number) : null
  const selSet = new Set(selCells)
  const covers = pat.every((c) => selSet.has(c))
  const annKeys = Array.isArray(annotationKeys) ? annotationKeys : []
  const overlap = selCells.filter((c) => pat.includes(c)).length
  // 续二十二：X环 / 强链环（数链的环）—— 选中的候选落在环上，或所选格都在环上 /
  // 环格都在所选格内（染色网包含环）即可；偶环无删数时由引擎作为 inert 命中返回。
  if (inst.kind === 'x-cycle' || inst.kind === 'strong-ring') {
    const ringNodes = Array.isArray(inst.ringNodes) && inst.ringNodes.length ? inst.ringNodes : null
    const keyHit = selectedKeys.concat(annKeys).some((k) => {
      if (ringNodes) return ringNodes.includes(String(k))
      const parts = String(k).split(':')
      return pat.includes(parts[0]) && Number(parts[1]) === Number(inst.digit)
    })
    const cellsOk = selCells.length > 0 && (selCells.every((c) => pat.includes(c)) || covers)
    if (inst.kind === 'x-cycle') {
      const digitsHit = digits.length === 0 || digits.includes(Number(inst.digit))
      return digitsHit && (keyHit || cellsOk)
    }
    return keyHit || cellsOk
  }
  // 剩余：整组剩余格都在所选格内（可多点别的格）；数字若选了须对得上。
  if (family === 'remainders' || inst.kind === 'box-remainder' || inst.kind === 'line-remainder' || inst.kind === 'group-remainder') {
    if (!covers) return false
    if (single && digits.length && !digits.includes(Number(inst.digit))) return false
    return true
  }
  // 数对：模式格都被选中（多选格无妨）；选错数字（与数组数字无交集）不命中。
  if (family === 'subsets' || subsetDigits) {
    if (!covers) return false
    // 选错数字（所选候选里有不属于该数组的数字）不命中；多选格（未选候选）无妨。
    if (digits.length && subsetDigits && subsetDigits.length && !digits.every((d) => subsetDigits.includes(d))) return false
    return true
  }
  // 鱼：整条鱼都在所选格内；选了候选时须全是鱼数字（单数字技巧；多选格无妨）。
  // 续二十六 (2026-12-29 10:46 用户 Nx57 反馈「带鳍剑鱼识别出来了，但是没有正确删数」):
  // 带鳍鱼（finned-fish-2/3/4）允许漏选 1 格——用户常把鱼身/鳍格漏点一个（例如只选了 7 格鱼身、
  // 没点鳍格 r4c2）；旧版要求含鳍格在内的全部 patternCells 都被选中 → 真正有删数的带鳍鱼被滤掉，
  // 只剩双色网注释凑出来的「成鱼但无可排除」inert 命中。现在带鳍鱼只要 patternCells 漏 ≤1 格即认
  // （每个命中实例本身是盘面上合法成立的鱼，删数仍严格来自引擎；漏选 1 格不会凭空造出模式）。
  if (family === 'fish') {
    const isFinned = (Array.isArray(inst.fins) && inst.fins.length > 0) || /^finned-fish-/.test(String(inst.kind || ''))
    if (isFinned) {
      const missing = pat.filter((c) => !selSet.has(c)).length
      if (missing > 1) return false
    } else if (!covers) return false
    if (single && digits.length && !digits.every((d) => Number(d) === Number(inst.digit))) return false
    return true
  }
  // 翼：至少 2 个模式格在所选格内（两翼端点、3 格含枢轴、再多点别的格都认）。
  if (family === 'wings') return overlap >= 2
  // 唯一解（续二十五）：唯一矩形选 4 角、BUG+1 选那 1 格（模式格须全在所选格内；多选无关格无妨）。
  // UR 的 digit 是 2 类里的额外候选数字 x（选的是矩形里的地板候选时不应因数字不符被拒）→ UR 不查数字；
  // BUG+1 若选了候选，须含目标数字（选错候选不命中）。
  if (family === 'unique') {
    if (!covers) return false
    if (inst.kind === 'bug-plus-one' && digits.length && !digits.includes(Number(inst.digit))) return false
    return true
  }
  // 数链（X链/摩天楼/双线风筝/起重机/XY链）：至少 2 个链上格在所选格内；若选了候选须同链数字。
  if (overlap < 2) return false
  if (single && digits.length && !digits.every((d) => Number(d) === Number(inst.digit))) return false
  return true
}

/**
 * Run one aggregated logic tool on a classic state.
 *
 * @param {{variant?:string, values:object, candidates:object}} state
 * @param {string} toolId  a tool id from LOGIC_TOOL_GROUPS
 * @param {{selection?: string[], includeInert?: boolean}} [options]
 *   selection = selected cells (row-major); when omitted/empty the tool looks at the
 *   whole board. includeInert defaults to true when a selection is given, else false
 *   (same semantics as the old test page / `match --selection`).
 * @returns {object} combined result (see file header); `status` is one of
 *   hit | inert | elsewhere | miss | error.
 */
export function runLogicTool(state, toolId, options = {}) {
  const tool = getLogicTool(toolId) || getLogicFamily(toolId)
  if (!tool) {
    return {
      ok: false, toolId: String(toolId || ''), toolLabel: '', aggregate: false, status: 'error',
      matched: false, inert: false, eliminations: [], placements: [], patternCells: [],
      techniqueMatches: [], matchedNames: [], matchedIds: [], foundElsewhere: [],
      explanation: '', reason: 'unknown logic tool: ' + String(toolId || ''), warnings: [], errors: ['unknown logic tool'],
    }
  }
  let selection = Array.isArray(options.selection) ? options.selection.filter(Boolean) : []
  const selectedCandidates = Array.isArray(options.selectedCandidates) ? options.selectedCandidates.filter((k) => /^r[1-9]c[1-9]:[1-9]$/.test(String(k))) : []
  // 续二十二 (22:26 user「除了考虑我选的格子，也要考虑我的染色和我画的强弱链」):
  // annotationCandidates = 双色网染到的候选 + 非白候选色 + 画的链两端候选（由调用方算好）。
  // 显式没选时，拿它们当选区（按染色/链分析）；显式选了时与显式选区并起来（都考虑）。
  const annotationCandidates = Array.isArray(options.annotationCandidates) ? options.annotationCandidates.filter((k) => /^r[1-9]c[1-9]:[1-9]$/.test(String(k))) : []
  const annotationCells = Array.isArray(options.annotationCells) ? options.annotationCells.filter((c) => /^r[1-9]c[1-9]$/.test(String(c))) : annotationCandidates.map((k) => String(k).split(':')[0])
  const strictSelection = options.strictSelection === true
  // 续二十 strict tool mode: NO selection → do nothing (no whole-board detection at all).
  // 续二十二: 选区 = 点选的格（多选格）∪ 所选候选所在的格（candidate multi-select 也保留）。
  if (strictSelection && !selectedCandidates.length && !selection.length && !annotationCandidates.length && !annotationCells.length) {
    return {
      ok: true, toolId: tool.id, toolLabel: tool.label, group: tool.group, groupLabel: tool.groupLabel,
      aggregate: Boolean(tool.aggregate), family: Boolean(tool.family), members: Array.isArray(tool.members) ? tool.members.slice() : null,
      status: 'need-selection', matched: false, inert: false, selection: [], selectedCandidates: [], strictSelection: true, wholeBoard: false,
      eliminations: [], placements: [], patternCells: [], techniqueMatches: [], matchedNames: [], matchedIds: [], foundElsewhere: [],
      explanation: '', reason: 'select candidates or cells first', warnings: [], errors: [],
    }
  }
  // Coverage for the family aggregate prefers the user's EXPLICIT selection when present
  // (colouring/links then don't out-vote what they clicked); annotation-only uses annotation cells.
  const explicitSelection = strictSelection
    ? uniq(selection.concat(selectedCandidates.map((k) => String(k).split(':')[0])))
    : selection.slice()
  if (strictSelection) {
    selection = uniq(selection.concat(annotationCells, selectedCandidates.map((k) => String(k).split(':')[0]))).sort((a, b) => {
      const ma = /^r([1-9])c([1-9])$/.exec(a) || []; const mb = /^r([1-9])c([1-9])$/.exec(b) || []
      return (Number(ma[1]) - Number(mb[1])) || (Number(ma[2]) - Number(mb[2]))
    })
  }
  const coverCells = explicitSelection.length ? explicitSelection : selection
  const includeInert = strictSelection ? true : (options.includeInert !== undefined ? Boolean(options.includeInert) : selection.length > 0)
  const baseOpts = selection.length ? { selection, includeInert } : { includeInert }
  // Optional detector overrides (mainly for unit tests with sparse candidate maps;
  // the /v2/ preview page always passes full candidate maps so the engine defaults apply).
  if (options.autoCandidates !== undefined) baseOpts.autoCandidates = options.autoCandidates
  if (options.cleanCandidates !== undefined) baseOpts.cleanCandidates = Boolean(options.cleanCandidates)
  const techniqueMatches = []
  const foundElsewhere = []
  const warnings = []
  const errors = []
  for (const techId of tool.techniques) {
    let det
    try {
      det = detectTechnique(state, techId, baseOpts)
    } catch (err) {
      errors.push(techId + ': ' + String(err && err.message ? err.message : err))
      continue
    }
    if (!det) continue
    if (Array.isArray(det.warnings)) for (const w of det.warnings) if (!warnings.includes(w)) warnings.push(w)
    if (!det.supported) {
      errors.push(techId + ' is not supported by the detector engine')
      continue
    }
    if (det.matched) {
      const names = matchedLabels(techId, det)
      techniqueMatches.push({
        techniqueId: techId,
        names,
        zh: det.zh || '',
        en: det.en || '',
        eliminations: dedupeElims(det.eliminations),
        placements: dedupePlacements(det.placements),
        patternCells: uniq(det.patternCells || []),
        explanation: joinedExplanation(det),
        count: det.count || 0,
        matches: det.matches || [],
      })
      continue
    }
    if (det.selectionMatched === false && Array.isArray(det.foundElsewhere)) {
      for (const fe of det.foundElsewhere) {
        foundElsewhere.push({
          techniqueId: techId,
          names: matchedLabels(techId, det),
          patternCells: uniq(fe.patternCells || []),
          eliminations: dedupeElims(fe.eliminations),
          placements: dedupePlacements(fe.placements),
          explanation: joinedExplanation(det),
        })
      }
    }
  }
  // Family aggregates (数对/数链/翼/鱼): the selected cells are authoritative ACROSS the whole family —
  // keep only the constituents covering the most selected cells (e.g. 7 selected swordfish cells → 三剑鱼,
  // not a 水母/带鳍 X翼 that merely grazes one of them); if nothing touches the selection, report elsewhere.
  if (coverCells.length && tool.family && techniqueMatches.length > 0) {
    const cov = techniqueMatches.map((m) => coverCells.filter((c) => m.patternCells.includes(c)).length)
    const maxCov = Math.max(...cov)
    let keep = []
    if (maxCov > 0) keep = techniqueMatches.filter((_, i) => cov[i] === maxCov)
    else {
      keep = techniqueMatches.filter((m) => m.eliminations.some((e) => coverCells.includes(e.cell)) || m.placements.some((p) => coverCells.includes(p.cell)))
      if (!keep.length) {
        for (const m of techniqueMatches) {
          foundElsewhere.push({ techniqueId: m.techniqueId, names: m.names, patternCells: m.patternCells, eliminations: m.eliminations, placements: m.placements, explanation: m.explanation })
        }
        techniqueMatches.length = 0
      }
    }
    // Prefer ACTIVE patterns (delete/place) over inert shapes when both tie on the best coverage
    // (e.g. a 7-cell swordfish + finned inert shapes covering the same selection → 三剑鱼 only).
    if (!strictSelection && keep.length > 1) {
      const active = keep.filter((m) => (m.eliminations && m.eliminations.length) || (m.placements && m.placements.length))
      if (active.length) keep = active
    }
    if (keep.length && keep.length < techniqueMatches.length) techniqueMatches.splice(0, techniqueMatches.length, ...keep)
  }
  // 续二十 strict candidate-selection mode: filter down to instances that match the user's
  // selected candidate combination exactly (see strictInstanceOk); drop any "elsewhere" hints.
  if (strictSelection) {
    const family = tool.family ? tool.id : (tool.group || '')
    const strictMatches = []
    for (const m of techniqueMatches) {
      const insts = Array.isArray(m.matches) ? m.matches : []
      const okInsts = insts.filter((inst) => strictInstanceOk(inst, selectedCandidates, selection, family, annotationCandidates))
      if (!okInsts.length) continue
      strictMatches.push(Object.assign({}, m, {
        eliminations: dedupeElims(okInsts.flatMap((i) => i.eliminations || [])),
        placements: dedupePlacements(okInsts.flatMap((i) => i.placements || [])),
        patternCells: uniq(okInsts.flatMap((i) => i.patternCells || [])),
        explanation: uniq(okInsts.map((i) => i.explanation || '').filter(Boolean)).join('；'),
        matches: okInsts,
      }))
    }
    // After selection-scoped filtering, prefer ACTIVE (delete/place) matches over inert ties
    // (e.g. a real 三剑鱼 / XY链 that touches the selection beats an inert 成鱼/环 shape).
    let strictFinal = strictMatches
    if (strictFinal.length > 1) {
      const active = strictFinal.filter((m) => (m.eliminations && m.eliminations.length) || (m.placements && m.placements.length))
      if (active.length) strictFinal = active
    }
    techniqueMatches.length = 0
    techniqueMatches.push(...strictFinal)
    foundElsewhere.length = 0
  }
  const matched = techniqueMatches.length > 0
  const eliminations = dedupeElims(techniqueMatches.flatMap((m) => m.eliminations))
  const placements = dedupePlacements(techniqueMatches.flatMap((m) => m.placements))
  const patternCells = uniq(techniqueMatches.flatMap((m) => m.patternCells))
  // Names: single-technique tools speak with the button's own label (e.g. 三剑鱼);
  // aggregate tools list the specific techniques that actually hit.
  const matchedNames = tool.aggregate ? uniq(techniqueMatches.flatMap((m) => m.names)) : [tool.label]
  const matchedIds = uniq(techniqueMatches.map((m) => m.techniqueId))
  const inert = matched && eliminations.length === 0 && placements.length === 0
  let status = 'miss'
  if (matched) status = inert ? 'inert' : 'hit'
  else if (foundElsewhere.length) status = 'elsewhere'
  if (errors.length && !matched && !foundElsewhere.length) status = 'error'
  const explanation = techniqueMatches.map((m) => m.explanation).filter(Boolean).join('；')
  const reason = status === 'miss'
    ? (strictSelection ? 'selected candidates do not form a ' + String(tool.label || tool.id) + ' pattern' : 'no matching pattern on the current candidates' + (selection.length ? ' / selected candidates' : ''))
    : ''
  return {
    ok: status !== 'error',
    toolId: tool.id,
    toolLabel: tool.label,
    group: tool.group,
    groupLabel: tool.groupLabel,
    aggregate: Boolean(tool.aggregate),
    family: Boolean(tool.family),
    members: Array.isArray(tool.members) ? tool.members.slice() : null,
    status,
    matched,
    inert,
    selection,
    selectedCandidates: selectedCandidates.slice(),
    annotationCandidates: annotationCandidates.slice(),
    annotationCells: annotationCells.slice(),
    annotationUsed: annotationCandidates.length > 0 || annotationCells.length > 0,
    strictSelection,
    wholeBoard: selection.length === 0,
    eliminations,
    placements,
    patternCells,
    techniqueMatches,
    matchedNames,
    matchedIds,
    foundElsewhere,
    explanation,
    reason,
    warnings,
    errors,
  }
}

/** Convenience: formatted one-line summary of the matched techniques, e.g. 「单数链 → X链、摩天楼」. */
export function logicToolHeadline(result) {
  if (!result || !result.toolLabel) return ''
  const names = Array.isArray(result.matchedNames) ? result.matchedNames : []
  if (result.aggregate && names.length) {
    return result.toolLabel + ' → ' + names.join('、')
  }
  return result.toolLabel
}
