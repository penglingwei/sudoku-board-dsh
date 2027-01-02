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
  'wxyz-wing': 'WXYZ-Wing',
  'x-chain': 'X链',
  'x-cycle': 'X环',
  'strong-ring': '强链环',
  'aic-ring': '异数环',
  'aic': '异数链',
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
    id: 'wings', label: '翼', hint: 'XY / XYZ / WXYZ / W',
    tools: [
      { id: 'y-wing', label: 'XY-Wing', sub: 'Y翼', techniques: ['y-wing'], hint: 'XY-Wing（Y翼）：枢轴恰 2 候选，两翼各与枢轴共享一个数字 → 删两翼共同可见的对方数字' },
      { id: 'xyz-wing', label: 'XYZ-Wing', sub: 'XYZ翼', techniques: ['xyz-wing'], hint: 'XYZ-Wing（XYZ翼）：枢轴恰 3 候选，两翼各与枢轴共享 2 个数字 → 删三格共同可见的目标数字' },
      { id: 'wxyz-wing', label: 'WXYZ-Wing', sub: '4Y翼', techniques: ['wxyz-wing'], hint: 'WXYZ-Wing（WXYZ翼/4Y翼，续三十）：4 格 4 数字的两组 ALS（2+2 或 1+3）由受限公共数 X 相连，Z 为另一公共数 → 删同时看见两组全部 Z 的格；无目标时成立但无可排除' },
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
  // 续四十（12-30 13:30 用户「数链跟数环能不能分开…我标注了开头跟结尾，如果它确实是一个数链，那你就把数链开头结尾相关的冲突候选数给删掉；超出预期的删除可能是因为组成了数环」）：
  // 数链 = 开口链（X链/摩天楼/双线风筝/起重机/XY链/异数链 open），只保留「同时与链首尾两端冲突」的删数；数环 = X环/强链环/异数环（闭环），单独一键。
  { id: 'chains', label: '数链', hint: '数链（开口链）：先点选候选数或格（起点+终点候选，或链上节点）→ 只删「与首尾两端都冲突」的候选（同数链 X链 / 摩天楼 / 双线风筝 / 起重机 + XY链 + 异数链）；若所选组成环，请点「数环」', members: ['single-chain', 'xy-chain'] },
  { id: 'rings', label: '数环', hint: '数环（闭环）：先点选候选数或格（环上的候选/格，或已填格+双色网/链笔记）→ X环 / 强链环 / 异数环；按环的异色/同色规则删数（比数链多出环上的删数）；开口链请点「数链」', members: ['x-cycle', 'strong-ring'] },
  { id: 'wings', label: '翼', hint: '翼：先点选候选数或格（如两翼端点/4 格 WXYZ）→ 再点它判断所选组合（XY-Wing / XYZ-Wing / WXYZ-Wing / W-Wing）', members: ['y-wing', 'xyz-wing', 'wxyz-wing', 'w-wing'] },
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
/* ===== 续三十七：链预览 / 标注相关性打分工具 ===== */

/** Candidate endpoint string from {cell,digit} or "r1c2:3"; grouped → ''. */
function annotationCandKey(value) {
  if (typeof value === 'string') return /^r[1-9]c[1-9]:[1-9]$/.test(value) ? value : ''
  if (value && typeof value === 'object' && /^r[1-9]c[1-9]$/.test(String(value.cell || ''))) {
    const d = Number(value.digit)
    if (Number.isInteger(d) && d >= 1 && d <= 9) return String(value.cell) + ':' + String(d)
  }
  return ''
}
/** Normalise a chain link endpoint to {cell,digit} or {cells,digit} (grouped X-chain node keys like "r7c6,r8c6"). */
function normalizePreviewEndpoint(ep, digitHint) {
  if (typeof ep === 'string') {
    if (/^r[1-9]c[1-9]:[1-9]$/.test(ep)) {
      const [cell, d] = ep.split(':')
      return { cell, digit: Number(d) }
    }
    if (/^r[1-9]c[1-9](,r[1-9]c[1-9])+$/.test(ep) && digitHint !== undefined && digitHint !== null && Number.isFinite(Number(digitHint))) {
      return { cells: ep.split(','), digit: Number(digitHint) }
    }
    // 单数链（X链/塔/风筝/起重机/分组链）的 links.from/to 是格 key（单格 "r4c2" 或分组 "r7c6,r8c6"），数字取 inst.digit。
    if (/^r[1-9]c[1-9]$/.test(ep) && digitHint !== undefined && digitHint !== null && Number.isFinite(Number(digitHint))) {
      return { cell: ep, digit: Number(digitHint) }
    }
    return null
  }
  if (ep && typeof ep === 'object') {
    const d = Number(ep.digit !== undefined ? ep.digit : digitHint)
    if (!Number.isInteger(d) || d < 1 || d > 9) return null
    if (Array.isArray(ep.cells) && ep.cells.length) return { cells: ep.cells.map(String), digit: d }
    if (ep.cell && /^r[1-9]c[1-9]$/.test(String(ep.cell))) return { cell: String(ep.cell), digit: d }
  }
  return null
}
/** Canonical endpoint key for annotation matching: "c:r1c2:3" or "g:r7c6:9,r8c6:9". */
function endpointKey(ep) {
  if (!ep) return ''
  if (ep.cell) return 'c:' + ep.cell + ':' + ep.digit
  if (Array.isArray(ep.cells)) return 'g:' + ep.cells.slice().sort().join(',') + ':' + ep.digit
  return ''
}
/** Normalise a raw link into {kind, from, to} endpoints (candidate objects) or null. */
function normalizePreviewLink(lk, digitHint) {
  if (!lk || typeof lk !== 'object') return null
  const from = normalizePreviewEndpoint(lk.from, digitHint)
  const to = normalizePreviewEndpoint(lk.to, digitHint)
  if (!from || !to) return null
  if (endpointKey(from) === endpointKey(to)) return null
  return { kind: lk.kind === 'strong' ? 'strong' : 'weak', from, to }
}
/** All candidate keys covered by a link endpoint. */
function endpointCandidateKeys(ep) {
  if (!ep) return []
  if (ep.cell) return [ep.cell + ':' + ep.digit]
  if (Array.isArray(ep.cells)) return ep.cells.map((c) => c + ':' + ep.digit)
  return []
}
function linkPairKey(fromEp, toEp) {
  const a = endpointKey(fromEp); const b = endpointKey(toEp)
  return a < b ? a + '|' + b : b + '|' + a
}
/** User-drawn link map: pairKey → Set('strong'|'weak'). From explicit options.annotationLinks or state.links. */
function annotationLinkMapOf(state, options) {
  const map = new Map()
  const src = Array.isArray(options && options.annotationLinks)
    ? options.annotationLinks
    : (Array.isArray(state && state.links) ? state.links : [])
  for (const raw of src) {
    const lk = normalizePreviewLink(raw, raw && raw.digit)
    if (!lk) continue
    const key = linkPairKey(lk.from, lk.to)
    if (!map.has(key)) map.set(key, new Set())
    map.get(key).add(lk.kind)
  }
  return map
}
/** User-coloured / annotated candidate keys (non-white candColors + visible twoNets nodes + link endpoints). */
function annotationColoredSet(state, options, annotationCandidates) {
  const set = new Set()
  if (Array.isArray(options && options.annotationColored)) for (const k of options.annotationColored) { const c = annotationCandKey(k); if (c) set.add(c) }
  if (Array.isArray(annotationCandidates)) for (const k of annotationCandidates) { const c = annotationCandKey(k); if (c) set.add(c) }
  if (!set.size) {
    const cc = state && state.candColors && typeof state.candColors === 'object' ? state.candColors : {}
    for (const cell of Object.keys(cc)) {
      const map = cc[cell]; if (!map || typeof map !== 'object') continue
      for (const d of Object.keys(map)) if (map[d] && map[d] !== 'white') set.add(cell + ':' + Number(d))
    }
  }
  return set
}
/** Instance chain links (normalised endpoints). X链/crane/塔/风筝/XY链/环带 links；AIC 由 chain/ringNodes 推。 */
function instanceChainLinks(inst) {
  const out = []
  const digitHint = inst && inst.digit !== undefined && inst.digit !== null ? Number(inst.digit) : null
  if (inst && Array.isArray(inst.links)) {
    for (const lk of inst.links) {
      const n = normalizePreviewLink(lk, digitHint)
      if (n) out.push(n)
    }
    return out
  }
  if (inst && Array.isArray(inst.chain) && inst.chain.length >= 2) {
    for (let i = 0; i + 1 < inst.chain.length; i += 1) {
      const from = normalizePreviewEndpoint(inst.chain[i], digitHint); const to = normalizePreviewEndpoint(inst.chain[i + 1], digitHint)
      if (from && to) out.push({ kind: i % 2 === 0 ? 'strong' : 'weak', from, to })
    }
    return out
  }
  if (inst && Array.isArray(inst.ringNodes) && inst.ringNodes.length >= 2) {
    const ring = inst.ringNodes
    for (let i = 0; i < ring.length; i += 1) {
      const from = normalizePreviewEndpoint(ring[i], digitHint); const to = normalizePreviewEndpoint(ring[(i + 1) % ring.length], digitHint)
      if (from && to) out.push({ kind: i % 2 === 0 ? 'strong' : 'weak', from, to })
    }
    return out
  }
  return out
}
/** Normalise one raw inst.links entry (without using chain fallback) for preview union. */
function rawInstanceLinks(inst) {
  if (!inst || !Array.isArray(inst.links)) return []
  const digitHint = inst.digit !== undefined && inst.digit !== null ? Number(inst.digit) : null
  const out = []
  for (const lk of inst.links) { const n = normalizePreviewLink(lk, digitHint); if (n) out.push(n) }
  return out
}
/** Relevance score from user annotations: drawn strong/weak links along the instance + coloured chain nodes/elims. */
function instanceAnnotationScore(inst, annCands, annLinkMap) {
  const links = instanceChainLinks(inst)
  let strongHit = 0; let weakHit = 0
  for (const lk of links) {
    const m = annLinkMap.get(linkPairKey(lk.from, lk.to))
    if (!m) continue
    if (m.has('strong')) strongHit += 1
    if (m.has('weak')) weakHit += 1
  }
  const nodeKeys = new Set()
  if (inst && inst.digit !== undefined && inst.digit !== null && Array.isArray(inst.patternCells)) {
    for (const c of inst.patternCells) nodeKeys.add(String(c) + ':' + Number(inst.digit))
  }
  if (inst && Array.isArray(inst.patternCells) && Array.isArray(inst.digits)) {
    for (const c of inst.patternCells) for (const d of inst.digits) nodeKeys.add(String(c) + ':' + Number(d))
  }
  for (const lk of links) { for (const k of endpointCandidateKeys(lk.from)) nodeKeys.add(k); for (const k of endpointCandidateKeys(lk.to)) nodeKeys.add(k) }
  if (inst && Array.isArray(inst.ringNodes)) for (const k of inst.ringNodes) nodeKeys.add(String(k))
  if (inst && Array.isArray(inst.endpoints)) for (const k of inst.endpoints) nodeKeys.add(String(k))
  let colored = 0
  for (const k of nodeKeys) if (annCands.has(k)) colored += 1
  let elimColored = 0
  for (const e of (inst && inst.eliminations) || []) if (annCands.has(e.cell + ':' + e.digit)) elimColored += 1
  return {
    links: links.length, strongHit, weakHit, colored, elimColored,
    score: strongHit * 1200 + weakHit * 700 + colored * 90 + elimColored * 30,
  }
}
/** Union of preview links/patterns/elims for the matched chain techniques (for BoardCard preview overlay). */
function buildChainPreview(techniqueMatches, keptInstances) {
  const links = []
  const seen = new Set()
  const seenLink = new Set()
  const eliminations = dedupeElims((techniqueMatches || []).flatMap((m) => m.eliminations || []))
  const placements = dedupePlacements((techniqueMatches || []).flatMap((m) => m.placements || []))
  let patternCells = uniq((techniqueMatches || []).flatMap((m) => m.patternCells || []))
  // 续四十五（15:49 用户「『数链』会画出和当前删数无关的链…比如『起重机』只需要三条链，但是现在的代码会把其他链画进来」）：
  // 预览只画「与当前删数/填数相关」的链：从 kept 实例里按「非分组优先 → 链更短优先 → 原顺序」贪心挑，
  // 只保留能覆盖至少一个尚未覆盖删数/填数的实例（同一组删数的其它等价/更复杂路线不再并入）；
  // 预览模式格也只取这些实例的并集（不再把其它实例的模式格框进来）。无 kept 信息时退回旧并集（兼容非 strict 调用）。
  const candidates = []
  if (Array.isArray(keptInstances) && keptInstances.length) {
    keptInstances.forEach((x, i) => {
      const inst = x && x.inst ? x.inst : x
      if (!inst) return
      const raw = rawInstanceLinks(inst)
      const lks = raw.length ? raw : instanceChainLinks(inst)
      const elims = (inst.eliminations || []).map((e) => e.cell + ':' + e.digit)
      const places = (inst.placements || []).map((e) => e.cell + '=' + e.digit)
      const grouped = lks.some((lk) => (lk.from && Array.isArray(lk.from.cells)) || (lk.to && Array.isArray(lk.to.cells)))
      candidates.push({ inst, lks, elims, places, grouped, order: i })
    })
  }
  const contributing = candidates.filter((c) => c.elims.length || c.places.length)
  if (contributing.length) {
    contributing.sort((a, b) => (Number(a.grouped) - Number(b.grouped)) || (a.lks.length - b.lks.length) || (a.order - b.order))
    const coveredE = new Set()
    const coveredP = new Set()
    const picked = []
    for (const c of contributing) {
      const addsE = c.elims.some((k) => !coveredE.has(k))
      const addsP = c.places.some((k) => !coveredP.has(k))
      if (!addsE && !addsP) continue
      picked.push(c)
      c.elims.forEach((k) => coveredE.add(k))
      c.places.forEach((k) => coveredP.add(k))
    }
    if (picked.length) {
      patternCells = uniq(picked.flatMap((c) => c.inst.patternCells || []))
      for (const c of picked) {
        for (const lk of c.lks) {
          const key = lk.kind + '|' + linkPairKey(lk.from, lk.to)
          if (seenLink.has(key)) continue
          seenLink.add(key)
          links.push(lk)
        }
      }
      for (const e of eliminations) seen.add(e.cell + ':' + e.digit)
      return { links, eliminations, placements, patternCells }
    }
  }
  for (const m of (techniqueMatches || [])) {
    for (const inst of (m.matches || [])) {
      const raw = rawInstanceLinks(inst)
      const list = raw.length ? raw : instanceChainLinks(inst)
      for (const lk of list) {
        const key = lk.kind + '|' + linkPairKey(lk.from, lk.to)
        if (seenLink.has(key)) continue
        seenLink.add(key)
        links.push(lk)
      }
    }
  }
  for (const e of eliminations) seen.add(e.cell + ':' + e.digit)
  return { links, eliminations, placements, patternCells }
}

function strictInstanceOk(inst, selectedKeys, selCells, family, annotationKeys, aggregateKeys, aggregateCells, explicitCells, filledCells, uiSelCells, coverCells) {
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
  // 续二十八（12:02 用户「选区要有冗余性，可能把要删除的候选也选进来」+ 12:05「不要把和选中的候选数
  // 无关的链搞进来删数」）：把「链节点 / 模式候选」和「该实例的待删候选」分开算：
  //  - selectedKeys 全是链节点或待删候选 → 相关（目标候选被选进来也照删）；
  //  - 链/环格上的错数字（既非节点也非待删）仍不认（保留 R20「错数字 miss」）；
  //  - 环（X环/强链环）更严格：选中的候选必须全在环节点或环待删里（否则 r3c2:5+r3c6:5 之类会凭空
  //    带出环的删数）；链格以外的无关候选只作为冗余容忍、不参与推导；
  //  - AIC 由端点候选单独判定（见 findAicMatches），不套用本函数的数字规则。
  const elimKeys = new Set((inst.eliminations || []).map((e) => e.cell + ':' + e.digit))
  const ringLike = inst.kind === 'x-cycle' || inst.kind === 'strong-ring' || inst.kind === 'aic-ring'
  const nodeKeys = new Set()
  if (ringLike) {
    if (Array.isArray(inst.ringNodes) && inst.ringNodes.length) {
      for (const k of inst.ringNodes) nodeKeys.add(String(k))
    } else if (single) {
      for (const c of pat) nodeKeys.add(c + ':' + Number(inst.digit))
    } else if (subsetDigits) {
      for (const d of subsetDigits) for (const c of pat) nodeKeys.add(c + ':' + Number(d))
    }
  } else if (Array.isArray(inst.endpoints)) {
    for (const k of inst.endpoints) nodeKeys.add(String(k))
  } else {
    if (single) for (const c of pat) nodeKeys.add(c + ':' + Number(inst.digit))
    if (subsetDigits) for (const d of subsetDigits) for (const c of pat) nodeKeys.add(c + ':' + Number(d))
  }
  const aggKeys = aggregateKeys instanceof Set ? aggregateKeys : new Set()
  const keyRelevant = (k) => nodeKeys.has(String(k)) || elimKeys.has(String(k)) || aggKeys.has(String(k))
  // 续二十二：X环 / 强链环（数链的环）—— 选中的候选落在环上，或所选格都在环上 /
  // 环格都在所选格内（染色网包含环）即可；偶环无删数时由引擎作为 inert 命中返回。
  if (ringLike) {
    const ringNodes = Array.isArray(inst.ringNodes) && inst.ringNodes.length ? inst.ringNodes : null
    if (selectedKeys.length) {
      // X环：单数字环——选中的候选落在环节点/环待删上；R22 语义下同时选中双值环格的两个候选
      // （r4c4:3 + r4c4:9）也算（候选所在格是环格）；强链环：选中候选必须全在环节点/环待删里。
      const keysOk = inst.kind === 'x-cycle'
        ? selectedKeys.every((k) => keyRelevant(k) || pat.includes(String(k).split(':')[0]))
        : selectedKeys.every((k) => keyRelevant(k))
      if (!keysOk) return false
    }
    const keyHit = selectedKeys.concat(annKeys).some((k) => {
      if (ringNodes) return ringNodes.includes(String(k))
      const parts = String(k).split(':')
      return pat.includes(parts[0]) && Number(parts[1]) === Number(inst.digit)
    })
    const cellsOk = selCells.length > 0 && (selCells.every((c) => pat.includes(c)) || covers)
    const targetOnly = selectedKeys.length >= 2 && selectedKeys.every((k) => elimKeys.has(String(k)))
    if (inst.kind === 'x-cycle') {
      // 续二十七: X环 is a single-digit ring — the selected candidates must be ring nodes / ring deletions.
      return keyHit || cellsOk || targetOnly
    }
    return keyHit || cellsOk || targetOnly
  }
  // AIC（异数链）：端点都是所选候选；待删候选被选中也不挡（冗余），链格/端点相关即可。
  if (inst.kind === 'aic' || Array.isArray(inst.endpoints)) {
    return overlap >= 1 || selectedKeys.some((k) => keyRelevant(k))
  }
  // 剩余：整组剩余格都在所选格内（可多点别的格）；数字若选了须对得上（或选的是待删候选）。
  if (family === 'remainders' || inst.kind === 'box-remainder' || inst.kind === 'line-remainder' || inst.kind === 'group-remainder') {
    if (!covers) return false
    if (single && digits.length && !digits.includes(Number(inst.digit)) && !selectedKeys.every((k) => elimKeys.has(String(k)))) return false
    return true
  }
  // 数对：模式格都被选中（多选格无妨）；模式格里的候选必须是模式数字或该实例的待删候选
  // （旧版把「选了待删候选」当错数字 miss → 现在按 12:02 用户要求容忍）；模式格外候选容忍。
  if (family === 'subsets' || subsetDigits) {
    if (!covers) return false
    for (const k of selectedKeys) {
      if (pat.includes(String(k).split(':')[0]) && !keyRelevant(k)) return false
    }
    return true
  }
  // 鱼：整条鱼都在所选格内（带鳍鱼允许漏 1 格）；鱼格里的候选须是鱼数字或待删候选；鱼格外候选容忍。
  // 续二十六 (2026-12-29 10:46 用户 Nx57 反馈「带鳍剑鱼识别出来了，但是没有正确删数」): 带鳍鱼漏 ≤1 格即认。
  if (family === 'fish') {
    const isFinned = (Array.isArray(inst.fins) && inst.fins.length > 0) || /^finned-fish-/.test(String(inst.kind || ''))
    if (isFinned) {
      // 续四十七（12-30 18:38 用户 Nx66「这个数字 4 的鱼判断出来了，但是没有正确找到能删的数 r2c5n4」）：
      // 旧版把「鱼鳍格」也当 pattern 必选格，只允许整条鱼漏选 ≤1 格 → 用户选齐鱼身 6 格
      // （r2c6/r2c8/r5c4/r5c8/r8c4/r8c6）而没选两片鳍 r1c6/r3c6 时 missing=2 被拒，只剩 inert 带鳍 X翼（无删数）；
      // 其实带鳍三剑鱼（第 4/6/8 列盖第 2/5/8 行，两鳍都在第 2 宫）→ 删 r2c5:4。
      // 新口径（保留 R26「漏选 1 格也认」且不让只选 2 格的半条鱼凑数）：
      //  - 鱼身（非鳍）全选 → 鳍格 0..n 个未选都认（鳍只是成鱼条件，用户不必点鳍格）；
      //  - 鱼身漏 1 格 → 仅当鳍格全选时认（= 整条鱼只漏 1 格，R26 原语义）；
      //  - 鱼身漏 ≥2 格 → 不认。
      const finSet = new Set(Array.isArray(inst.fins) ? inst.fins : [])
      const fins = pat.filter((c) => finSet.has(c))
      const base = pat.filter((c) => !finSet.has(c))
      const missingBase = base.filter((c) => !selSet.has(c)).length
      const missingFins = fins.filter((c) => !selSet.has(c)).length
      if (missingBase > 1) return false
      if (missingBase === 1 && missingFins > 0) return false
    } else if (!covers) return false
    for (const k of selectedKeys) {
      const cell = String(k).split(':')[0]
      const digit = Number(String(k).split(':')[1])
      if (pat.includes(cell)) {
        if (!keyRelevant(k)) return false
      } else if (!keyRelevant(k)) {
        // 鱼是单数字技巧：鱼格外的候选若是别的数字、又不是该技巧（聚合）的待删候选 → 仍按错数字不认
        // （保留 R20「错数字 miss」：7 格鱼身 + r9c2:5 不应报成鱼；而把鱼待删候选 9/4 选进来是冗余允许的）。
        if (single && digit !== Number(inst.digit)) return false
      }
    }
    return true
  }
  // 翼（续二十八 12:17 用户「翼直接用和选中候选数无关的 W 翼替代，太越界」）：至少 2 个模式格在所选格内；
  // 选中的格/候选还须都落在该翼技巧（聚合）的模式格或待删格里——选摩天楼 4 格时，W 翼只擦到其中 2 格、
  // 另 2 格（r9c9/r1c9）与 W 翼无关，不再拿 W 翼顶替；翼自己的模式格/待删候选（含把待删格/候选也选进来）仍认。
  if (family === 'wings') {
    if (overlap < 2) return false
    // 续三十：WXYZ 翼在盘面上惰性/活动实例都多（4 格 4 数字的 ALS 组合可上千），不能像
    // Y/XYZ/W 翼那样按聚合格放宽；选区必须全部落在该实例自己的 模式格 ∪ 待删格 里，
    // 否则选 r2c4/r2c7/r3c5/r3c6 会把无关实例的删数也带进来。
    // 续三十二（2026-12-29 15:31 用户 Nx57 反馈）：选区里顺手点到已填/给定格（无候选、不可能是翼的格）不该
    // 把真 W 翼否掉（r1c5 已填 3 + r3c2、r5c3 两格 [3,5]）。防「W 翼顶替摩天楼」仍只看未填的显式格：
    // 选摩天楼 4 个空格时它们都未填、仍落在 wingAgg 之外 → 继续拒；已填格只当无关冗余。
    const filledSet = filledCells instanceof Set ? filledCells : new Set()
    const expSel = Array.isArray(explicitCells) ? explicitCells.filter((c) => !filledSet.has(c)) : []
    // 续五十：coverCells（其他被选区覆盖的 W 翼格）只对「本身被这次 W 翼选区覆盖」的实例放行——
    // 两个双值格都在显式选区里（triggered），或至少 2 个显式格落在本翼模式里（保留只选强链两端/部分格的老行为）；
    // 否则「显式选了惰性 W 翼 + 双色网注释」会被注释兜底的 active W 翼抢走（注释格不能把无关 active 翼顶进来）。
    const expSet = new Set(expSel)
    const bivPair = Array.isArray(inst.pair) ? inst.pair.map(String) : []
    const wwTriggered = inst.kind === 'w-wing' && bivPair.length === 2 && bivPair.every((c) => expSet.has(c))
    const expOverlap = expSel.filter((c) => pat.includes(String(c))).length
    const coverEligible = Boolean(coverCells && (wwTriggered || expOverlap >= 2))
    // 续四十九：惰性 W 翼（成立但无可删）数量多（一张盘可十几只），不能按聚合格/重叠 2 格放宽：
    // 必须同时选中该实例的两个双值格（或整只 4 格全选），额外未填显式格也只能在 4 格模式内；
    // 否则「只选 WXYZ 3 格 / 摩天楼 4 格」会被一堆无关惰性 W 翼带成 inert（选中 r1c6+r7c8 才算）。
    if (inst.kind === 'w-wing' && inst.inert) {
      const biv = Array.isArray(inst.pair) ? inst.pair : []
      if (!(biv.length === 2 && biv.every((c) => expSel.includes(c)))) return false
      const own = new Set(pat)
      // 续五十（2027-01-01 20:53 用户 Nx76「W-wings 好多没识别出来」）：一对双值格常有多条强链（多个惰性 W 翼），
      // 用户把两双值格 + 多条强链/或多组 W 翼一起选时，旧版要求额外格全落在「单个 4 格模式」里 → 全 miss。
      // 现在额外格若属于「被选区覆盖的 W 翼」（coverCells：两双值格都被选中的 W 翼 pattern∪待删格并集）也认；
      // 无关格仍拒（保留续四十九防 WXYZ/摩天楼被惰性 W 翼顶替的边界，R32 r9c9 / R28 摩天楼选区仍 miss）。
      const allowed = (c) => own.has(String(c)) || (coverEligible && coverCells.has(String(c)))
      if (expSel.some((c) => !allowed(c))) return false
      if (selectedKeys.some((k) => !allowed(String(k).split(':')[0]))) return false
      return true
    }
    // 续五十一（2027-01-02 11:07 用户「各种翼可能都有问题哦，你都排查一下」）：惰性 Y 翼 / XYZ 翼
    // 与 W / WXYZ 一致：必须把 3 个模式格都显式选上才认（避免只点 2 格被一堆惰性 Y/XYZ 凑中，保 R28/R32 边界）；
    // 额外显式格只允许落在「被选区触发的翼」（coverCells：多选多只翼 / 一条翼 + 它的待删格）里。
    if ((inst.kind === 'y-wing' || inst.kind === 'xyz-wing') && inst.inert) {
      if (!pat.every((c) => expSel.includes(c))) return false
      const own = new Set(pat)
      for (const e of (inst.eliminations || [])) own.add(String(e.cell))
      if (expSel.some((c) => !own.has(c) && !(coverCells && coverCells.has(String(c))))) return false
      if (selectedKeys.some((k) => !own.has(String(k).split(':')[0]) && !(coverCells && coverCells.has(String(k).split(':')[0])))) return false
      return true
    }
    if (inst.kind === 'wxyz-wing') {
      // 4 格模式必须都被显式选上（可再带目标格/候选）；否则「3 个模式格 + 别的格恰好是某实例待删格」的
      // 无关实例也会被带进来。双色网/链等注释格不参与这里的严格覆盖（注释只作兜底线索，不能把 4 格模式补全）。
      // 续三十二：expSel 已去掉已填格；没有显式未填格（例如只选了已填格 r4c8 + 双色网）时绝不认 WXYZ，
      // 否则过滤后 expSel 为空会把「长度检查」跳过、让 WXYZ 借注释顶替 W 翼（bug2 回归）。
      if (!expSel.length || !pat.every((c) => expSel.includes(c))) return false
      const own = new Set(pat)
      for (const e of (inst.eliminations || [])) own.add(String(e.cell))
      // 续五十一：多选多条 WXYZ / WXYZ + 其它翼时，额外显式格/候选可落在 coverCells（被选区触发的翼 模式∪待删格）。
      if (expSel.some((c) => !own.has(c) && !(coverCells && coverCells.has(String(c))))) return false
      if (selectedKeys.some((k) => !own.has(String(k).split(':')[0]) && !(coverCells && coverCells.has(String(k).split(':')[0])))) return false
      return true
    }
    const wingAgg = aggregateCells instanceof Set ? aggregateCells : null
    const wingExplicit = expSel
    // 续五十一：整只模式被显式选上的 Y/XYZ（3/3）或 W（两个双值格都选中 / 4/4）视为「触发」，
    // 额外显式格/候选可落在 coverCells（被选区触发的全部翼 模式∪待删格）——多选不同类型的翼（Y+XYZ、W+WXYZ…）
    // 时，各翼的聚合格不再互相否决；只选 2 格的部分选区仍走旧 wingAgg 口径（保 R28/R32）。
    const yxyzTrig = (inst.kind === 'y-wing' || inst.kind === 'xyz-wing') && pat.every((c) => expSet.has(c))
    const wTrig = inst.kind === 'w-wing' && (wwTriggered || pat.every((c) => expSet.has(c)))
    const wingTrig = yxyzTrig || wTrig
    // 显式选了 2+ 格时，这些格都要落在这个翼技巧的（聚合）模式格/待删格里：选摩天楼 4 格不再被 W 翼顶替；
    // 只点 1 个已填格 + 双色网（r4c8+网）仍允许按注释兜底命中翼（续二十七语义）。
    // 续五十：多组 W 翼连选（如 Nx76 六个 {7,8} 双值格）时，每格都属于某条被选区覆盖的 W 翼（coverCells）；
    // 额外格在 wingAgg 或 coverCells 里都放行；无关格（R32 r9c9 / R28 摩天楼另两格）仍拒。
    const coverOk = (c) => (wingTrig && coverCells && coverCells.has(String(c))) || (inst.kind === 'w-wing' && coverEligible && coverCells.has(String(c)))
    if (wingAgg && wingExplicit.length >= 2 && wingExplicit.some((c) => !wingAgg.has(c) && !coverOk(c))) return false
    // 选了候选时，选中的候选都须在翼模式格内、该翼待删候选、或 coverCells 内（r9c9:5/r1c9:5 与 W 翼无关 → 仍拒）。
    if (selectedKeys.length && wingAgg && selectedKeys.some((k) => !wingAgg.has(String(k).split(':')[0]) && !coverOk(String(k).split(':')[0]) && !keyRelevant(k))) return false
    return true
  }
  // 唯一解（续二十五）：唯一矩形选 4 角、BUG+1 选那 1 格（模式格须全在所选格内；多选无关格无妨）。
  // UR 的 digit 是 2 类里的额外候选数字 x（选的是矩形里的地板候选时不应因数字不符被拒）→ UR 不查数字；
  // BUG+1 若选了候选，须含目标数字（选错候选不命中）。
  if (family === 'unique') {
    if (!covers) return false
    if (inst.kind === 'bug-plus-one' && digits.length && !digits.includes(Number(inst.digit))) return false
    return true
  }
  // 数链（X链/摩天楼/双线风筝/起重机/XY链）：至少 2 个链上格在所选格内；
  // 若选了候选：至少 1 个是链节点/该技巧待删（否则选得不对 → miss，如 R20 错数字 r3c1:4+r6c3:9）；
  // 链格上的其它错数字按「无关多选」容忍、不驱动链——否则选 4 个 5 的摩天楼顺手点到 r9c2:3 时，
  // 摩天楼会被错数字判掉，反而从别处 X链 实例漏出 r9c3:5（12:05「不要把无关链搞进来」）。
  if (overlap < 2) return false
  if (selectedKeys.length) {
    const nonRel = selectedKeys.filter((k) => !keyRelevant(k))
    // 链格外候选（别的实例的节点/无关候选）容忍；链格内的非节点候选：
    //  - 若该格同时选了节点（摩天楼 4 个 5 + r9c2:3）→ 当无关多选容忍；
    //  - 只选错数字/错数字落在没选节点的链格上（R20：r3c1:4 + r6c3:9）→ 不认（诚实 miss）。
    // 至少 1 个所选候选是这条链的节点/待删（否则只选同格两候选 + 双色网注释时会被 XY链 实例蹭中 → 抢掉 X环/强链环）
    if (!selectedKeys.some((k) => keyRelevant(k))) {
      // 续三十三（产品测试 BUG-2）：以「选格」为主（≥2 个所选格覆盖链/模式）时，顺手点到格内错候选只当无关多选；
      // R20 纯选错数字（没有选格，uiSelCells 为空）仍 miss。
      const uiCells = Array.isArray(uiSelCells) ? uiSelCells : []
      if (!(uiCells.length >= 2 && uiCells.filter((c) => pat.includes(c) || keyRelevant(c + ':' + '__')).length >= 2)) {
        // 覆盖判定：所选格落在模式格或该技巧待删格即可（待删格用 elimKeys 的 cell 判断）
        const elimCells = new Set((inst.eliminations || []).map((e) => String(e.cell)))
        if (!(uiCells.length >= 2 && uiCells.filter((c) => pat.includes(c) || elimCells.has(c)).length >= 2)) return false
      }
    }
    const badOnPat = nonRel.filter((k) => pat.includes(String(k).split(':')[0]))
    if (badOnPat.length) {
      const nodeSelected = selectedKeys.filter((k) => nodeKeys.has(String(k)))
      if (!nodeSelected.length) return false
      const nodeCells = new Set(nodeSelected.map((k) => String(k).split(':')[0]))
      if (!badOnPat.every((k) => nodeCells.has(String(k).split(':')[0]))) return false
    }
  }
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
/**
 * 续二十七 (2026-12-29 11:13 user「r3c2n5 和 r3c6n2 的异数链，好像错误识别成 X 环了，还没有正确触发删数」):
 * 异数链 / 标准链（AIC）：用户在盘上点选两端候选（可以是不同数字），若两端之间存在强弱链交替
 * （强-弱-强-…-强）的链，则「两端至少一真」；同时弱链接两端的候选可以删掉。
 * 这里不整盘枚举 AIC（只从用户选中的候选端点出发找最短链），所以不影响既有 X链/XY链/X环/强链环；
 * 仅在「数链」家族、且所选候选里存在不同数字的端点对时启用。
 */
function aicCellOf(k) { return String(k).split(':')[0] }
function aicDigitOf(k) { return Number(String(k).split(':')[1]) }
function aicPeer(a, b) {
  if (a === b) return false
  const r1 = +a[1], c1 = +a[3], r2 = +b[1], c2 = +b[3]
  if (r1 === r2 || c1 === c2) return true
  return Math.floor((r1 - 1) / 3) === Math.floor((r2 - 1) / 3) && Math.floor((c1 - 1) / 3) === Math.floor((c2 - 1) / 3)
}
function buildAicGraph(state) {
  const raw = (state && state.candidates) || {}
  const cands = {}
  const keys = []
  for (const cell of Object.keys(raw)) {
    const ds = (Array.isArray(raw[cell]) ? raw[cell] : []).map(Number).filter((d) => Number.isInteger(d) && d >= 1 && d <= 9)
    if (ds.length) { cands[cell] = ds; for (const d of ds) keys.push(cell + ':' + d) }
  }
  const keySet = new Set(keys)
  const strong = new Map(keys.map((k) => [k, []]))
  const addS = (a, b) => {
    if (!keySet.has(a) || !keySet.has(b) || a === b) return
    if (!strong.get(a).includes(b)) strong.get(a).push(b)
    if (!strong.get(b).includes(a)) strong.get(b).push(a)
  }
  // same-cell bivalue pairs
  for (const cell of Object.keys(cands)) {
    if (cands[cell].length === 2) addS(cell + ':' + cands[cell][0], cell + ':' + cands[cell][1])
  }
  // conjugate pairs per digit per unit
  const units = []
  for (let r = 1; r <= 9; r += 1) { const u = []; for (let c = 1; c <= 9; c += 1) u.push('r' + r + 'c' + c); units.push(u) }
  for (let c = 1; c <= 9; c += 1) { const u = []; for (let r = 1; r <= 9; r += 1) u.push('r' + r + 'c' + c); units.push(u) }
  for (const br of [1, 4, 7]) for (const bc of [1, 4, 7]) {
    const u = []; for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) u.push('r' + (br + i) + 'c' + (bc + j)); units.push(u)
  }
  for (const u of units) {
    for (let d = 1; d <= 9; d += 1) {
      const ks = u.filter((cell) => (cands[cell] || []).includes(d)).map((cell) => cell + ':' + d)
      if (ks.length === 2) addS(ks[0], ks[1])
    }
  }
  const weakLinked = (a, b) => {
    if (a === b) return false
    const ca = aicCellOf(a), cb = aicCellOf(b)
    if (ca === cb) return true
    return aicDigitOf(a) === aicDigitOf(b) && aicPeer(ca, cb)
  }
  const weak = new Map(keys.map((k) => [k, []]))
  for (const a of keys) for (const b of keys) { if (weakLinked(a, b)) weak.get(a).push(b) }
  return { keys, strong, weak, weakLinked }
}
/** Find shortest strong-weak-...-strong AIC between two candidates; returns { chain, eliminations } or null. */
function findAicBetween(graph, A, B) {
  if (A === B) return null
  const startState = A + '|S'
  const parent = new Map([[startState, null]])
  const queue = [[A, 'S', 1]]
  let targetState = null
  while (queue.length && !targetState) {
    const [cur, next, depth] = queue.shift()
    const nbrs = next === 'S' ? graph.strong.get(cur) : graph.weak.get(cur)
    for (const nb of (nbrs || [])) {
      const newNext = next === 'S' ? 'W' : 'S'
      // B may only be entered as an endpoint after a STRONG link (newNext === 'W'); never pass through it.
      // 续三十二：直接一条强链 A—B（2 节点）不算 AIC（那是 X链/共轭对的事，且同数字端点要靠它时不能提前停）；
      // 只有真正 ≥3 节点的强-弱-…-强链才作为 AIC 结果，否则继续 BFS 找更长路径。
      if (nb === B) {
        if (newNext === 'W' && depth + 1 >= 3) { const st = nb + '|' + newNext; if (!parent.has(st)) { parent.set(st, cur + '|' + next); targetState = st } }
        continue
      }
      if (nb === A) continue
      const st = nb + '|' + newNext
      if (parent.has(st)) continue
      parent.set(st, cur + '|' + next)
      queue.push([nb, newNext, depth + 1])
    }
  }
  if (!targetState) return null
  const nodes = []
  let state = targetState
  while (state) {
    nodes.push(state.split('|')[0])
    state = parent.get(state)
  }
  nodes.reverse()
  if (nodes.length < 3 || nodes[0] !== A || nodes[nodes.length - 1] !== B) return null
  const chain = nodes
  const eliminations = []
  for (const c of graph.keys) {
    if (c === A || c === B) continue
    if (graph.weakLinked(A, c) && graph.weakLinked(B, c)) eliminations.push({ cell: aicCellOf(c), digit: aicDigitOf(c) })
  }
  return { chain, eliminations }
}
/**
 * Selected candidate endpoints (different digits) → AIC matches with at least one elimination.
 * 续二十七 11:41 用户补充：「不需要 AIC 整盘自动找，我选的节点一般有『双色』或者『链』你作为条件，
 * 按照这个条件进行搜索 AIC」——仍只从用户所选节点出发（不整盘枚举）；当选的是 2 格（没点候选）时，
 * 把这两格里的双色/链注释候选也纳入端点池（例如 r3c2 + r3c6 两格 + 3 组双色网 → 端点 r3c2:5 与 r3c6:2）。
 */
function findAicMatches(state, selectedCandidates, hint = {}) {
  const endpoints = []
  for (const k of selectedCandidates) if (/^r[1-9]c[1-9]:[1-9]$/.test(String(k)) && !endpoints.includes(String(k))) endpoints.push(String(k))
  const selCells = Array.isArray(hint.selection) ? hint.selection.filter((c) => /^r[1-9]c[1-9]$/.test(String(c))) : []
  const annKeys = Array.isArray(hint.annotationCandidates) ? hint.annotationCandidates.filter((k) => /^r[1-9]c[1-9]:[1-9]$/.test(String(k))) : []
  const digitsOf = (arr) => new Set(arr.map((k) => aicDigitOf(k)))
  let pool = endpoints.slice()
  if (digitsOf(pool).size < 2 && selCells.length >= 2 && selCells.length <= 2 && annKeys.length) {
    for (const k of annKeys) if (selCells.includes(aicCellOf(k)) && !pool.includes(k)) pool.push(k)
  }
  if (pool.length < 2) return []
  const graph = buildAicGraph(state)
  const have = new Set(graph.keys)
  const valid = pool.filter((k) => have.has(k))
  if (valid.length < 2) return []
  const out = []
  const pairs = []
  for (let i = 0; i < valid.length; i += 1) for (let j = i + 1; j < valid.length; j += 1) {
    // 端点须为不同的两格（同格不同数字是双值格内部互斥，不是 AIC 两端；否则 R24 选 r2c5:2+r2c5:4 会被 AIC 抢答）。
    // 续三十二（2026-12-29 15:27 用户 Nx57「染色能判断冲突，非 grouped 的异数链也能推出矛盾 9」）：
    // 端点可以是同数字（如 r4c2:9 ↔ r9c5:9，链经 5、4 的双值格/共轭对 9→5→4→9 绕回来）——原规则只允许不同数字，
    // 把这条 AIC 直接排除了；现在同数字端点也搜，但要求链里至少有一个异数字节点（纯单数字链仍归 X链/摩天楼等）。
    // 续四十五（12-30 16:06 用户 Nx65「r8c6n1 和 r8c6n4 组成…数链…删掉 r8c6n6」）：同格非双值格（候选 >2）
    // 的两个候选也能作 AIC 两端——若它们之间有强-弱-…-强链，则两端至少一真，格内其它候选（r8c6:6）同时看见两端 → 可删。
    // 双值格（候选恰 2）仍排除（那是 XY链/环的事；R24 r2c5:2+r2c5:4 不被 AIC 抢答）。
    const sameCellNonBivalue = (a, b) => aicCellOf(a) === aicCellOf(b) && ((state && state.candidates && state.candidates[aicCellOf(a)] || []).length > 2)
    if (aicCellOf(valid[i]) !== aicCellOf(valid[j]) || sameCellNonBivalue(valid[i], valid[j])) pairs.push([valid[i], valid[j]])
  }
  const seen = new Set()
  for (const [A, B] of pairs) {
    const key = A + '|' + B
    if (seen.has(key)) continue
    seen.add(key)
    const found = findAicBetween(graph, A, B)
    if (!found || !found.eliminations.length) continue
    if (aicDigitOf(A) === aicDigitOf(B)) {
      // 同数字端点：链里须有异数字节点（否则是纯单数字 X链）；且整条链都是双值格时那是 XY链 的活，
      // 交给 XY链 检测器（避免同一链重复报成「异数链」——如 Nx25 r6c6:5↔r8c6:5）。
      if (!found.chain.some((k) => aicDigitOf(k) !== aicDigitOf(A))) continue
      const rawC = (state && state.candidates) || {}
      if (found.chain.every((k) => Array.isArray(rawC[aicCellOf(k)]) && rawC[aicCellOf(k)].length === 2)) continue
    }
    const elimTxt = found.eliminations.map((e) => e.cell + ':' + e.digit).join('、')
    const chainTxt = found.chain.map((k) => k.replace(':', ' ')).join(' - ')
    const cells = uniq(found.chain.map((k) => aicCellOf(k)))
    out.push({
      techniqueId: 'aic', kind: 'aic', digit: null, patternCells: cells, endpoints: [A, B],
      links: found.chain.slice(0, -1).map((k, i) => ({ kind: i % 2 === 0 ? 'strong' : 'weak', from: k, to: found.chain[i + 1] })),
      eliminations: found.eliminations, placements: [],
      explanation: '异数链（AIC）：' + A + ' 与 ' + B + ' 之间强弱链交替（' + chainTxt + '）；首尾至少一真 → 删同时看见两端的 ' + elimTxt,
    })
  }
  // 续二十八（用户 12:02/12:05）：选区冗余但别把无关链搞进来——如果用户把「待删候选」也选进来了，
  // 不要把该待删候选再当端点去搜出别的 AIC（例如 r3c2:5 + r3c6:2 + r3c6:5：r3c6:5 是 r3c2:5/r3c6:2
  // 这条 AIC 的删数，不再拿它当端点）；若过滤后为空则保持原结果。
  if (out.length > 1) {
    const elimAll = new Set(out.flatMap((m) => m.eliminations.map((e) => e.cell + ':' + e.digit)))
    const kept = out.filter((m) => !(m.endpoints || []).some((k) => elimAll.has(k)))
    if (kept.length) return kept
  }
  return out
}

/**
 * 续三十三（2026-12-29 17:26 用户 Nx58 c5d1c3a9「r6c3n5 和 r6c3n1 组成了异数环，但删数逻辑错了，
 * r6c3n2 和 r6c3n9 可以删除」）：异数环（AIC 环 / 连续强弱环 / continuous nice loop）。
 * 强边 = 双值格（同格恰 2 候选）或同数字共轭对（单元里恰 2 处）；弱边 = 同格任意两候选或同数字互见格。
 * 从用户选中的候选出发找「强-弱交替的偶环」（每步换 kind、回到起点且闭环边 kind 与首边不同），
 * 环上 A/B 两色异色：候选 n 若同时看见某 A 与某 B（同格互斥或同数字同单元）→ n 可删；
 * 特别地同一格的两个环候选（如 r6c3:5 与 r6c3:1）异色时，格内其它候选 r6c3:2 / r6c3:9 必删。
 * 只从用户选中候选出发（整盘 find 不跑；链长上限 16）；要求选中的候选都在环上或是环的待删候选。
 */
function findAicRingMatches(state, selectedCandidates, hint = {}) {
  const selected = uniq((selectedCandidates || []).map(String).filter((k) => /^r[1-9]c[1-9]:[1-9]$/.test(k)))
  if (selected.length < 2) return []
  const rawC = (state && state.candidates) || {}
  const values = (state && state.values) || {}
  const nodes = []
  for (const c of Object.keys(rawC)) { if (values[c]) continue; for (const d of rawC[c] || []) nodes.push(c + ':' + d) }
  const nodeSet = new Set(nodes)
  const picked = selected.filter((k) => nodeSet.has(k))
  if (picked.length < 2) return []
  // 只在「用户在同一格里选了 2 个候选、且该格候选 >2」（非双值格：双值格内互斥是强边，X环/强链环/XY链负责）时启用；
  // 避免选 XY链 两个端点/两条同数候选时又被异数环抢答（Nx25 r6c6:5+r8c6:5 仍只报 XY链）。
  const byCell = new Map()
  for (const k of picked) { const c = aicCellOf(k); if (!byCell.has(c)) byCell.set(c, []); byCell.get(c).push(k) }
  const weakSameCell = [...byCell.entries()].some(([c, ks]) => ks.length >= 2 && (rawC[c] || []).length > 2)
  if (!weakSameCell) return []
  const strong = new Map(nodes.map((n) => [n, new Set()]))
  const weak = new Map(nodes.map((n) => [n, new Set()]))
  const add = (m, a, b) => { if (nodeSet.has(a) && nodeSet.has(b) && a !== b) { m.get(a).add(b); m.get(b).add(a) } }
  for (const c of Object.keys(rawC)) {
    if (values[c]) continue
    const cs = (rawC[c] || []).slice().sort((a, b) => a - b)
    if (cs.length === 2) add(strong, c + ':' + cs[0], c + ':' + cs[1])
    for (let i = 0; i < cs.length; i += 1) for (let j = i + 1; j < cs.length; j += 1) add(weak, c + ':' + cs[i], c + ':' + cs[j])
  }
  const ALLC = []; for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) ALLC.push('r' + r + 'c' + c)
  const ALLD = [1, 2, 3, 4, 5, 6, 7, 8, 9]
  const units = []
  for (let r = 1; r <= 9; r += 1) units.push(ALLC.filter((c) => +c[1] === r))
  for (let c = 1; c <= 9; c += 1) units.push(ALLC.filter((x) => +x[3] === c))
  for (let b = 0; b < 9; b += 1) units.push(ALLC.filter((c) => Math.floor((+c[1] - 1) / 3) === Math.floor(b / 3) && Math.floor((+c[3] - 1) / 3) === b % 3))
  for (const d of ALLD) for (const u of units) { const cs = u.filter((c) => !values[c] && (rawC[c] || []).includes(d)); if (cs.length === 2) add(strong, cs[0] + ':' + d, cs[1] + ':' + d) }
  for (const d of ALLD) { const cs = nodes.filter((n) => aicDigitOf(n) === d); for (let i = 0; i < cs.length; i += 1) for (let j = i + 1; j < cs.length; j += 1) if (aicPeer(aicCellOf(cs[i]), aicCellOf(cs[j]))) add(weak, cs[i], cs[j]) }
  const conflict = (a, b) => { if (a === b) return false; const ca = aicCellOf(a); const da = aicDigitOf(a); const cb = aicCellOf(b); const db = aicDigitOf(b); if (ca === cb) return true; return da === db && aicPeer(ca, cb) }
  const maxLen = 16
  const rings = []
  const seenRing = new Set()
  const norm = (ring) => {
    let best = null
    for (const seq of [ring, ring.slice().reverse()]) { let mi = 0; for (let i = 1; i < seq.length; i += 1) if (seq[i] < seq[mi]) mi = i; const rot = seq.slice(mi).concat(seq.slice(0, mi)); const key = rot.join('|'); if (!best || key < best) best = key }
    return best
  }
  for (const start of picked) {
    if (rings.length >= 300) break
    const dfs = (cur, path, lastKind, startKind) => {
      if (rings.length >= 300 || path.length > maxLen) return
      const nextKind = lastKind === 'strong' ? 'weak' : 'strong'
      const adj = nextKind === 'strong' ? strong : weak
      for (const nxt of adj.get(cur) || []) {
        if (nxt === start) {
          if (nextKind !== startKind && path.length >= 4 && path.length % 2 === 0) {
            const key = norm(path)
            if (!seenRing.has(key)) { seenRing.add(key); rings.push(path.slice()) }
          }
          continue
        }
        if (path.includes(nxt)) continue
        dfs(nxt, [...path, nxt], nextKind, startKind)
      }
    }
    dfs(start, [start], 'weak', 'strong')
    dfs(start, [start], 'strong', 'weak')
  }
  const scored = []
  for (const ring of rings) {
    const A = ring.filter((_, i) => i % 2 === 0)
    const B = ring.filter((_, i) => i % 2 === 1)
    const inRing = new Set(ring)
    const elims = []
    for (const n of nodes) {
      if (inRing.has(n)) continue
      if (A.some((a) => conflict(n, a)) && B.some((b) => conflict(n, b))) elims.push(n)
    }
    const elimKeys = new Set(elims)
    if (!picked.every((k) => inRing.has(k) || elimKeys.has(k))) continue
    if (!elims.length) continue
    scored.push({ ring, A, B, elims: elims.map((k) => { const [c, d] = k.split(':'); return { cell: c, digit: Number(d) } }), len: ring.length })
  }
  if (!scored.length) return []
  scored.sort((a, b) => a.len - b.len)
  const minLen = scored[0].len
  const chosen = scored.filter((s) => s.len === minLen).slice(0, 10)
  const out = []
  for (const s of chosen) {
    const chainTxt = s.ring.map((k) => k.replace(':', ' ')).join(' - ')
    const elimTxt = s.elims.map((e) => e.cell + ':' + e.digit).join('、')
    const cells = uniq(s.ring.map((k) => aicCellOf(k))).sort()
    out.push({
      techniqueId: 'aic-ring', kind: 'aic-ring', digit: null, patternCells: cells, ringNodes: s.ring.slice(), endpoints: [],
      links: s.ring.map((k, i) => ({ kind: i % 2 === 0 ? 'strong' : 'weak', from: k, to: s.ring[(i + 1) % s.ring.length] })),
      eliminations: s.elims, placements: [],
      explanation: `异数环（AIC 环 / 连续强弱环）：${chainTxt}（强-弱交替闭环）；环上 A=${s.A.join('、')} / B=${s.B.join('、')} 异色 → 同时看见两色的候选可删：${elimTxt}`,
    })
  }
  return out
}

/** 续四十：链首尾两端（single 候选）——AIC 用 endpoints；其它链用 links 首尾 / chain 首尾；分组的组端点返回 null。 */
function chainEndpointKeys(inst) {
  if (!inst) return null
  const norm = (ep, digit) => {
    const n = normalizePreviewEndpoint(ep, digit)
    if (!n || n.group || !n.cell || !n.digit) return null
    const d = Number(n.digit)
    return Number.isInteger(d) && d >= 1 && d <= 9 ? n.cell + ':' + d : null
  }
  if (Array.isArray(inst.endpoints) && inst.endpoints.length === 2) {
    const a = norm(inst.endpoints[0], inst.digit); const b = norm(inst.endpoints[1], inst.digit)
    if (a && b) return [a, b]
  }
  // XY链/X链：chain 是格序列，端点候选数字 = inst.digit（XY链的 digit 是待删/两端数字，不是逐格链接数字）。
  const chain = Array.isArray(inst.chain) ? inst.chain : []
  if (chain.length >= 2) {
    const a = norm(chain[0], inst.digit); const b = norm(chain[chain.length - 1], inst.digit)
    if (a && b) return [a, b]
    // 端点/链路含分组（数组或逗号格集）→ 无法归约为两个单候选端点
    const flat = (x) => (Array.isArray(x) ? x.join(',') : String(x))
    if (flat(chain[0]).includes(',') || flat(chain[chain.length - 1]).includes(',')) return null
  }
  // 摩天楼/双线风筝/起重机：links 首尾直接是候选 key（同数字）。
  const links = Array.isArray(inst.links) ? inst.links : []
  if (links.length) {
    const a = norm(links[0].from, inst.digit); const b = norm(links[links.length - 1].to, inst.digit)
    if (a && b) return [a, b]
  }
  return null
}
function candConflictsBoth(cell, digit, a, b) {
  const k = cell + ':' + Number(digit)
  const hits = (ep) => {
    if (k === ep) return false
    const [ec, ed] = ep.split(':')
    if (cell === ec) return true
    if (String(Number(digit)) !== ed) return false
    const r1 = +cell[1], c1 = +cell[3], r2 = +ec[1], c2 = +ec[3]
    if (r1 === r2 || c1 === c2) return true
    return Math.floor((r1 - 1) / 3) === Math.floor((r2 - 1) / 3) && Math.floor((c1 - 1) / 3) === Math.floor((c2 - 1) / 3)
  }
  return hits(a) && hits(b)
}
/** 只保留「同时与链首尾两端冲突」的删数（续四十：数链不再带入环上的额外删数/无关删数）。
 *  2 个所选候选端点且链自身端点未知（如分组端）时，以所选两端为准；其余情况用链自身首尾两端。 */
function filterChainEndpoints(inst, selectedCandidates) {
  const ends = chainEndpointKeys(inst)
  let a = ends ? ends[0] : null
  let b = ends ? ends[1] : null
  if ((!a || !b) && Array.isArray(selectedCandidates) && selectedCandidates.length === 2 && /^r[1-9]c[1-9]:[1-9]$/.test(String(selectedCandidates[0])) && /^r[1-9]c[1-9]:[1-9]$/.test(String(selectedCandidates[1]))) {
    a = String(selectedCandidates[0]); b = String(selectedCandidates[1])
  }
  if (!a || !b) return inst
  const elims = (inst.eliminations || []).filter((e) => candConflictsBoth(e.cell, e.digit, a, b))
  return Object.assign({}, inst, { eliminations: elims })
}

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
  // 续三十三：用户显式点选的格（不含由候选/注释推导出的格）——用于「选格为主 + 顺手点错候选」容忍判定。
  const uiSelectedCells = uniq(selection.filter((c) => /^r[1-9]c[1-9]$/.test(String(c))))
  const selectedCandidates = Array.isArray(options.selectedCandidates) ? options.selectedCandidates.filter((k) => /^r[1-9]c[1-9]:[1-9]$/.test(String(k))) : []
  // 续二十二 (22:26 user「除了考虑我选的格子，也要考虑我的染色和我画的强弱链」):
  // annotationCandidates = 双色网染到的候选 + 非白候选色 + 画的链两端候选（由调用方算好）。
  // 显式没选时，拿它们当选区（按染色/链分析）；显式选了时与显式选区并起来（都考虑）。
  const annotationCandidates = Array.isArray(options.annotationCandidates) ? options.annotationCandidates.filter((k) => /^r[1-9]c[1-9]:[1-9]$/.test(String(k))) : []
  const annotationCells = Array.isArray(options.annotationCells) ? options.annotationCells.filter((c) => /^r[1-9]c[1-9]$/.test(String(c))) : annotationCandidates.map((k) => String(k).split(':')[0])
  const strictSelection = options.strictSelection === true
  let previewKept = null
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
  // 续二十七: with an EXPLICIT selection, call detectors without selection and decide in
  // strictInstanceOk scoring below (detector-level preferMatches on the annotation-merged
  // selection could drop real active instances / pick higher-coverage inert ones).
  // Annotation-only selection keeps the old detector-scoped path (R22 ring-from-coloring semantics).
  const annotationOnly = strictSelection && explicitSelection.length === 0
  // 续三十二：严格显式选区（点选数链起点/终点）也启用分组单数链（与 X链同属 x-chain 检测器）；
  // 整盘（非严格、无选区）不启用，保持原整盘匹配（find/旧测试不变）。
  // 续三十三：严格显式路径把显式格作为分组链的 focus（从所选格出发、链上须含 ≥2 所选格；长度不再限 3 链）。
  const baseOpts = strictSelection && !annotationOnly ? { includeInert, includeGrouped: true, selectionCells: explicitSelection } : (selection.length ? { selection, includeInert } : { includeInert })
  // 续五十：只选同一格的两个候选（如 r4c4:3+r4c4:9 双值格对 / R46 同格非双值格对）是「环 / 异数链端点」信号，
  // 不是开口链端点；此时不让同数字端点 XY链 延长（保持 R40「环盘选双值格对 → 数链 miss」与 R46 AIC 口径）。
  const sameCellPairExact = selectedCandidates.length === 2 && String(selectedCandidates[0]).split(':')[0] === String(selectedCandidates[1]).split(':')[0]
  if (sameCellPairExact) baseOpts.allowSameDigitContinuation = false
  // Optional detector overrides (mainly for unit tests with sparse candidate maps;
  // the /v2/ preview page always passes full candidate maps so the engine defaults apply).
  if (options.autoCandidates !== undefined) baseOpts.autoCandidates = options.autoCandidates
  if (options.cleanCandidates !== undefined) baseOpts.cleanCandidates = Boolean(options.cleanCandidates)
  // 续三十七：用户染色/双色网/画的强弱链 → 相关性打分（链类在同等显式覆盖下优先用户标注的那条）。
  const annCands = annotationColoredSet(state, options, annotationCandidates)
  const annLinkMap = annotationLinkMapOf(state, options)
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
  // 续二十七/三十二: AIC/异数链（开口链）— only for the 数链 family, from candidate endpoints (different digits, or same digit when the chain leaves the digit via bivalue links).
  if (tool.id === 'chains' && (selectedCandidates.length >= 2 || (explicitSelection.length >= 2 && explicitSelection.length <= 2))) {
    try {
      const aicRaw = findAicMatches(state, selectedCandidates, { selection: explicitSelection, annotationCandidates })
      if (aicRaw.length) {
        techniqueMatches.push({
          techniqueId: 'aic', zh: '异数链',
          names: [TECH_SHORT.aic],
          patternCells: uniq(aicRaw.flatMap((m) => m.patternCells)),
          eliminations: dedupeElims(aicRaw.flatMap((m) => m.eliminations)),
          placements: [],
          explanation: uniq(aicRaw.map((m) => m.explanation)).join('；'),
          matches: aicRaw,
        })
      }
    } catch (err) { /* AIC is additive; never break the existing chain tools */ }
  }
  // 续三十三/续四十：异数环（AIC 环 / 连续强弱环）——只属于「数环」家族（闭环），不再混进「数链」。
  // 若强链环/X环已经给出活动删数（R24 同色强链环、2 格双数字环等），不再让异数环抢答/重复报。
  if (tool.id === 'rings') {
    // 续四十五（12-30 16:06 用户 Nx65「r8c6n1 和 r8c6n4 组成异数环…只报 X环 成立但无可排除」）：
    // 原实现按「原始命中里有没有带删数的强链环/X环」就跳过异数环——但那些强链环可能根本不匹配当前显式选区
    // （Nx65 选 r8c6:1+r8c6:4 时 raw strong-ring 的环都不含这两个候选；严格过滤后只剩 inert X环，异数环却被提前跳过）。
    // 修：只有「严格匹配当前选区/候选」的 active 强链环/X环 才压制异数环；否则照常让异数环参与评分。
    const filledCellsR = new Set(Object.keys((state && state.values) || {}))
    const ringAlreadyActive = techniqueMatches.some((m) => {
      if (!(m.techniqueId === 'strong-ring' || m.techniqueId === 'x-cycle')) return false
      // 注意要看「具体实例」是否有删数/填数：technique 级并集可能有删数，但匹配当前选区的实例却是 inert（偶环无删数）。
      return (m.matches || []).some((inst) => {
        if (!((inst.eliminations || []).length || (inst.placements || []).length)) return false
        if (!strictSelection || annotationOnly) return true
        return strictInstanceOk(inst, selectedCandidates, selection, 'rings', annotationCandidates, undefined, undefined, explicitSelection, filledCellsR, uiSelectedCells)
      })
    })
    try {
      const ringRaw = ringAlreadyActive ? [] : findAicRingMatches(state, selectedCandidates, { selection: explicitSelection, annotationCandidates })
      if (ringRaw.length) {
        techniqueMatches.push({
          techniqueId: 'aic-ring', zh: '异数环',
          names: ['异数环'],
          patternCells: uniq(ringRaw.flatMap((m) => m.patternCells)),
          eliminations: dedupeElims(ringRaw.flatMap((m) => m.eliminations)),
          placements: [],
          explanation: uniq(ringRaw.map((m) => m.explanation)).join('；'),
          matches: ringRaw,
        })
      }
    } catch (err) { /* ring search is additive; never break existing tools */ }
  }
  // Family aggregates (数对/数链/翼/鱼): the selected cells are authoritative ACROSS the whole family —
  // keep only the constituents covering the most selected cells (e.g. 7 selected swordfish cells → 三剑鱼,
  // not a 水母/带鳍 X翼 that merely grazes one of them); if nothing touches the selection, report elsewhere.
  if (coverCells.length && tool.family && techniqueMatches.length > 0 && (!strictSelection || annotationOnly)) {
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
  // selected candidate combination exactly (see strictInstanceOk).
  // 续二十七: explicit-selection path (new scoring) vs annotation-only path (old behavior).
  if (strictSelection && annotationOnly) {
    const family = tool.family ? tool.id : (tool.group || '')
    const strictMatches = []
    for (const m of techniqueMatches) {
      const insts = Array.isArray(m.matches) ? m.matches : []
      const filledCells = new Set(Object.keys((state && state.values) || {}).filter((c) => { const v = state.values[c]; const d = v && typeof v === 'object' ? v.digit : v; return Number(d) >= 1 && Number(d) <= 9 }))
      const okInsts = insts.filter((inst) => strictInstanceOk(inst, selectedCandidates, selection, family, annotationCandidates, undefined, undefined, undefined, filledCells))
      if (!okInsts.length) continue
      strictMatches.push(Object.assign({}, m, {
        eliminations: dedupeElims(okInsts.flatMap((i) => i.eliminations || [])),
        placements: dedupePlacements(okInsts.flatMap((i) => i.placements || [])),
        patternCells: uniq(okInsts.flatMap((i) => i.patternCells || [])),
        explanation: uniq(okInsts.map((i) => i.explanation || '').filter(Boolean)).join('；'),
        matches: okInsts,
      }))
    }
    let strictFinal = strictMatches
    if (strictFinal.length > 1) {
      const active = strictFinal.filter((m) => (m.eliminations && m.eliminations.length) || (m.placements && m.placements.length))
      if (active.length) strictFinal = active
    }
    techniqueMatches.length = 0
    techniqueMatches.push(...strictFinal)
    foundElsewhere.length = 0
  } else if (strictSelection) {
    const family = tool.family ? tool.id : (tool.group || '')
    const explicitCells = explicitSelection
    // 续三十二：已填/给定格（无候选）不参与翼的「无关显式格」否决（见 strictInstanceOk wings 分支）。
    const filledCells = new Set(Object.keys((state && state.values) || {}).filter((c) => { const v = state.values[c]; const d = v && typeof v === 'object' ? v.digit : v; return Number(d) >= 1 && Number(d) <= 9 }))
    const annCells = uniq(annotationCells.concat(annotationCandidates.map((k) => String(k).split(':')[0])))
    // 续五十/五十一：翼家族多选覆盖（见 strictInstanceOk coverCells）——把「被显式选区触发」的翼（active+inert）
    // 的 模式格∪待删格 并起来：
    //   · W 翼：两个双值格都在显式选区里（或整只 4 格全选）；
    //   · Y 翼 / XYZ 翼：3 个模式格全选；
    //   · WXYZ 翼：4 个模式格全选。
    // 多选多条同/不同类翼 / 一条翼 + 待删格 / 带注释的多强链时，额外格只有落在这个并集里才放行（无关格仍拒）。
    const wingCovered = new Set()
    if (family === 'wings') {
      const expSelSet = new Set(explicitCells.filter((c) => !filledCells.has(c)))
      for (const m of techniqueMatches) {
        for (const inst of (Array.isArray(m.matches) ? m.matches : [])) {
          const patW = (inst.patternCells || []).map(String)
          let trig = false
          if (inst.kind === 'w-wing') {
            const pairW = Array.isArray(inst.pair) ? inst.pair.map(String) : []
            trig = (pairW.length === 2 && pairW.every((c) => expSelSet.has(c))) || (patW.length > 0 && patW.every((c) => expSelSet.has(c)))
          } else if (inst.kind === 'y-wing' || inst.kind === 'xyz-wing' || inst.kind === 'wxyz-wing') {
            trig = patW.length > 0 && patW.every((c) => expSelSet.has(c))
          }
          if (!trig) continue
          for (const c of patW) wingCovered.add(c)
          for (const e of (inst.eliminations || [])) wingCovered.add(String(e.cell))
        }
      }
    }
    // 续二十八：技术级「相关覆盖」——该技巧所有命中实例的 (模式格 ∪ 待删格) 里有多少落在显式选区；
    // 用来在「选 pattern+待删格/待删候选」时让原技巧胜过恰好也成立的其它技巧（如三数对 vs 四数组），
    // 也用于链类让 X链/起重机 胜过并列的强链环（不把无关链带进来）。
    const techRel = new Map()
    const techAggElim = new Map()
    for (const m of techniqueMatches) {
      const cells = new Set()
      const aggElimKeys = new Set()
      for (const inst of (Array.isArray(m.matches) ? m.matches : [])) {
        for (const c of (inst.patternCells || [])) cells.add(String(c))
        for (const e of (inst.eliminations || [])) { cells.add(String(e.cell)); aggElimKeys.add(String(e.cell) + ':' + String(e.digit)) }
      }
      techRel.set(m.techniqueId, explicitCells.filter((c) => cells.has(c)).length)
      techAggElim.set(m.techniqueId, selectedCandidates.filter((k) => aggElimKeys.has(String(k))).length)
    }
    // 续四十五（Nx65 r8c6:1+r8c6:4）：同一格（候选 >2，非双值格）选了 2 个候选 = AIC/异数环的端点选择信号；
    // 此时单数字简单链（X链/摩天楼/起重机）只是「擦到同一格里的一个节点」，不应把 AIC 挤掉。
    const selByCell = new Map()
    for (const k of selectedCandidates) { const c = aicCellOf(k); if (!selByCell.has(c)) selByCell.set(c, []); selByCell.get(c).push(k) }
    const sameCellPairSel = [...selByCell.entries()].some(([c, ks]) => ks.length >= 2 && ((state && state.candidates && state.candidates[c]) || []).length > 2)
    const allInsts = []
    for (const m of techniqueMatches) {
      const insts = Array.isArray(m.matches) ? m.matches : []
      // 续二十八：同一技巧的待删候选并集——选了该技巧的待删候选时，某个实例的链格/模式格上出现
      // 另一个实例的待删候选也照认（例如 XY链 多个实例 + 用户把 7 个待删候选都选进来）。
      const aggKeys = new Set()
      const aggCells = new Set()
      for (const inst of insts) {
        // 续四十九：惰性 W 翼数量多，不参与「聚合相关格」——否则一堆惰性形态会把无关格算进
        // 翼聚合范围，让 active W 翼/其它翼在「摩天楼 4 格」等选区上被误判命中。
        if (inst.kind === 'w-wing' && inst.inert) continue
        for (const c of (inst.patternCells || [])) aggCells.add(String(c))
        for (const e of (inst.eliminations || [])) { aggKeys.add(String(e.cell) + ':' + String(e.digit)); aggCells.add(String(e.cell)) }
      }
      for (const inst of insts) {
        if (!strictInstanceOk(inst, selectedCandidates, selection, family, annotationCandidates, aggKeys, aggCells, explicitSelection, filledCells, uiSelectedCells, wingCovered)) continue
        const pat = Array.isArray(inst.patternCells) ? inst.patternCells : []
        const active = Boolean((inst.eliminations && inst.eliminations.length) || (inst.placements && inst.placements.length))
        const covExp = explicitCells.filter((c) => pat.includes(c)).length
        const covAnn = annCells.filter((c) => pat.includes(c)).length
        // 续二十八 冗余性 + 相关性排序：
        //  - 用户选了候选：环/链类先看显式格覆盖，再看「选中候选里有多少是该实例的待删候选」（selElim）
        //    → 选 X链 节点+待删候选时，X链 胜过恰好并列覆盖的强链环；★「无关链」不因并列被带进来。
        //  - 只选格：数对/鱼/剩余类看「选区格落在 模式∪待删格 的数量」（relExp）→ 多选待删格时原技巧仍胜出；
        //    链类看显式覆盖 + 待删格（elimExp）+ 更短模式（patSize）→ X链/起重机胜过并列的环。
        const elimCells = new Set((inst.eliminations || []).map((e) => String(e.cell)))
        const elimKeys = new Set((inst.eliminations || []).map((e) => e.cell + ':' + e.digit))
        const elimExp = explicitCells.filter((c) => elimCells.has(c) && !pat.includes(c)).length
        const relExp = explicitCells.filter((c) => pat.includes(c) || elimCells.has(c)).length
        const selElim = selectedCandidates.filter((k) => elimKeys.has(String(k))).length
        const patSize = pat.length
        const patMiss = pat.filter((c) => !explicitCells.includes(c)).length
        // 冗余相关性排序（续二十八）：技术相关覆盖 → 选中的待删候选数（用户把要删的候选也选进来）
        // → 选中的待删格数（用户把要删的格也选进来）→ 模式格被选区覆盖程度（patMiss 越小越优先，
        // 如 带鳍X翼 的 5 格全在选区 vs 带鳍三剑鱼 多出未选格）→ 显式格覆盖 → 更短模式。
        const baseRel = (techRel.get(m.techniqueId) || 0) * 1000000 + (techAggElim.get(m.techniqueId) || 0) * 5000 + selElim * 200
        // 鱼：模式格覆盖（covExp）与「未选的模式格」（patMiss）优先于待删格数——矩阵只选鱼 pattern 时，
        // 带鳍三剑鱼的 pattern 多出若干未选格而带鳍 X翼 的 4 个待删格恰好都在选区内；不能因此让 X翼 抢走。
        // 其它家族（数对/链/翼/唯一解/剩余）：待删格/待删候选被选中（elimExp/selElim）优先，保证
        // 「把要删的格/候选也选进来」时原技巧仍胜出；链类再看显式格覆盖与模式未选格。
        // 续三十三（2026-12-29 17:21 play-d 产品测试 Nx55）：选中整条 X链（6/6 模式格全覆盖）时，
        // 另一条 XY链实例只因它的待删格 r4c8 恰是 X链自己的模式格而 elimExp=1（+1000），
        // 压过 X链 covExp=6（+600）→ 整条 X链被丢弃、漏删 r4c1:4。修：链类里「模式格全在显式选区内」
        // 加 full-cover 权重（3000），整条被选中的链/环优先于只擦到部分选区的实例；仍不会带出无关实例。
        const fullCoverBonus = (family === 'chains' || family === 'rings') && patMiss === 0 ? 3000 : 0
        // 续三十七：用户画的强/弱链 + 染色/双色网/链端候选的相关性加权（显式覆盖为主，标注用来在并
        // 列候选里偏向用户正在看的那条链；也用于在多个简单链型间选更符合意图的那个）。
        const ann = instanceAnnotationScore(inst, annCands, annLinkMap)
        const annBonus = family === 'chains' || family === 'rings' ? ann.score : Math.round(ann.score * 0.25)
        // 续四十五（12-30 16:06 用户 Nx65）：有效删数/填数（active）优先于「成立但无可排除」的 inert 形状
        // （例：选 r8c6:1+r8c6:4 时，X环 inert 只擦到格；异数环/AIC 有删数 r8c6:6 → 应报异数环，不再被 inert X环挤掉）。
        const activeBonus = active ? 20000 : 0
        // 同格非双值格的 AIC 端点对：明确是异数链选择 → 压过只是擦到同格一个节点的 X链/起重机。
        const sameCellAic = inst.kind === 'aic' && Array.isArray(inst.endpoints) && inst.endpoints.length === 2 && aicCellOf(inst.endpoints[0]) === aicCellOf(inst.endpoints[1]) && inst.endpoints.every((k) => selectedCandidates.includes(String(k))) && ((state && state.candidates && state.candidates[aicCellOf(inst.endpoints[0])]) || []).length > 2
        const sameCellAicBonus = sameCellAic ? 50000 : 0
        const rank = family === 'fish'
          ? baseRel + covExp * 1000 - patMiss * 1500 + elimExp * 300 - patSize * 5 + annBonus + activeBonus
          : baseRel + elimExp * 1000 + covExp * 100 - patMiss * 500 - patSize * 5 + fullCoverBonus + annBonus + activeBonus + sameCellAicBonus
        allInsts.push({ techId: m.techniqueId, meta: m, inst, active, covExp, covAnn, rank, relExp, selElim, elimExp, patSize, ann })
      }
    }
    // 续二十八 12:17（用户：r3c2/r9c2/r9c9/r1c9 的「摩天楼」被判成 X链，简单技巧被复杂的替代）：
    // 当更简单的链型（摩天楼/双线风筝/起重机）的 pattern 全在显式选区里、且选区格都能被它的
    // pattern∪待删格解释（候选也都在它的 pattern 格/待删里）时，优先报简单技巧，不再用 X链 顶替/加删数；
    // 选 X链 整条链（多出几个链格）时简单技巧解释不了整个选区 → 仍报 X链。
    const SIMPLE_CHAIN_IDS = new Set(['skyscraper', 'two-string-kite', 'crane'])
    const SIMPLE_CHAIN_PRIORITY = ['skyscraper', 'two-string-kite', 'crane']
    let simpleExplains = new Set()
    if (family === 'chains' && !sameCellPairSel && (explicitCells.length > 0 || selectedCandidates.length > 0)) {
      // 续三十七（用户：风筝线/摩天楼等基础被判断成「X+1」；只标开头/结尾节点本来就会多解）：
      // 以前要求简单链型 pattern 全部被显式选中，只选起点+终点时永远不满足 → X链 与 摩天楼 并列、
      // 极简标签成了「X链+1」。现在只要「显式选区（格/候选）能被简单链型完整解释」——选中的格都在
      // 它的 pattern（或待删格）里、选中的候选都是它的数字/待删候选——就当简单链型命中，只用简单链型
      // 作为结果（不再并列 X链/AIC/异环）；用户选整条更长的 X链（多出链格）时简单链解释不了 → 仍报 X链。
      for (const x of allInsts) {
        if (!SIMPLE_CHAIN_IDS.has(x.techId) || !x.active) continue
        const pat = Array.isArray(x.inst.patternCells) ? x.inst.patternCells : []
        const eCells = new Set((x.inst.eliminations || []).map((e) => String(e.cell)))
        const eKeys = new Set((x.inst.eliminations || []).map((e) => e.cell + ':' + e.digit))
        if (!pat.length) continue
        // 至少 2 个显式所选格/待删格落在该简单链上（只选 1 格 + 双色网注释时不算简单链解释——仍按注释走强链环等）。
        if (explicitCells.filter((c) => pat.includes(c) || eCells.has(c)).length < 2) continue
        // 其它链候选实例的格/候选：用来区分「简单链解释不了的链格」和「顺手多选的无关格/候选」。
        // 例如只选起点+终点 + 一个无关候选 r1c1:4 → 无关候选忽略，简单链仍解释选区；
        // 选了整条更长 X链（多出的链格属于 X链实例）→ 简单链解释不了 → 仍报 X链。
        const otherCells = new Set()
        const otherKeys = new Set()
        for (const o of allInsts) {
          if (o === x) continue
          for (const c of (o.inst.patternCells || [])) otherCells.add(String(c))
          for (const e of (o.inst.eliminations || [])) { otherCells.add(String(e.cell)); otherKeys.add(e.cell + ':' + e.digit) }
        }
        if (explicitCells.some((c) => !pat.includes(c) && !eCells.has(c) && otherCells.has(c))) continue
        const simpleDigit = x.inst.digit !== undefined && x.inst.digit !== null ? Number(x.inst.digit) : null
        // 先找出「属于这条简单链」的所选候选：同格/待删且数字对得上。
        const correctCells = new Set()
        for (const k of selectedCandidates) {
          if (eKeys.has(k)) { correctCells.add(String(k).split(':')[0]); continue }
          const [cell, d] = String(k).split(':')
          if (pat.includes(cell) && (simpleDigit === null || Number(d) === simpleDigit)) correctCells.add(cell)
        }
        let bad = false
        for (const k of selectedCandidates) {
          if (eKeys.has(k)) continue
          const [cell, d] = String(k).split(':')
          if (pat.includes(cell) && (simpleDigit === null || Number(d) === simpleDigit)) continue
          // 续三十三：以选格/节点为主时，顺手点到同一格里的错候选（格内正确节点已选）只当无关多选。
          if (correctCells.has(cell) && pat.includes(cell)) continue
          if (otherKeys.has(k) || otherCells.has(cell)) { bad = true; break }
          // 完全无关的候选（不在任何链实例上）忽略
        }
        if (bad) continue
        simpleExplains.add(x.techId)
      }
    }
    // 续五十一（2027-01-02 11:07 用户「各种翼可能都有问题哦，你都排查一下」）：
    // 翼家族多选/识别收口——
    //  1) 显式选区整只触发某条翼（Y/XYZ 3/3；W 两双值格或 4/4；WXYZ 4/4）时，保留**全部被触发的实例**
    //     （不再按 technique 最高分只留一个技巧）：多选两条同/不同类翼（Y+XYZ、W+WXYZ、多个 WXYZ…）都并集删数；
    //  2) 有触发实例时优先 active（有效删数）> inert（成立但无可排除）；若只有 inert 触发则报 inert（含 Y/XYZ 惰性）；
    //  3) 触发 WXYZ 4 格时，落在其 4 格模式里的更短触发翼（Y/XYZ/W：如 XYZ 恰好是 WXYZ 的 3 格）不再抢答/重复报，
    //     让「选 WXYZ 4 格」稳定报 WXYZ（旧版会被 XYZ-Wing 用第 4 格当待删格顶替，WXYZ 自己的删数丢掉）；
    //  4) 没有任何整只触发的翼（只选 2 格的部分选区 / 注释兜底）→ 保持旧的部分选区评分逻辑（保 R28/R32/R22 边界）。
    let wingKept = []
    if (family === 'wings') {
      const expTrigSet = new Set(explicitCells.filter((c) => !filledCells.has(c)))
      const fullPat = (x) => (x.inst.patternCells || []).length > 0 && x.inst.patternCells.every((c) => expTrigSet.has(String(c)))
      const pairTrig = (x) => x.inst.kind === 'w-wing' && Array.isArray(x.inst.pair) && x.inst.pair.length === 2 && x.inst.pair.every((c) => expTrigSet.has(String(c)))
      // 续五十一：触发实例全部保留并集删数——选 WXYZ 4 格时，若其中某 3 格同时构成 XYZ/Y 翼，也把它的合法删数
      // 一并给出（不再像旧版那样只留一个技巧、丢掉 WXYZ 或更短翼的删数）；选 XYZ 3 格 + 待删格恰好凑成 WXYZ 4 格
      // 时同理，两个翼都成立、并集删数都不丢。若只想看 WXYZ 自己的删数，模式/待删格可对照结果卡说明。
      const wingTrigOf = (x) => {
        const k = x.inst.kind
        if (k === 'wxyz-wing' || k === 'y-wing' || k === 'xyz-wing') return fullPat(x)
        if (k === 'w-wing') return fullPat(x) || pairTrig(x)
        return false
      }
      const trigs = allInsts.filter(wingTrigOf)
      const activeTrigs = trigs.filter((x) => x.active)
      const inertTrigs = trigs.filter((x) => !x.active)
      let pick = activeTrigs
      if (!pick.length && inertTrigs.length) {
        // 只有惰性翼被整只触发时：若另有**有效删数**的翼（active）靠显式选区通过严格校验（例如选的两格
        // 恰是某条惰性 W 翼的双值格对、同时又是另一条 active W 翼的强链两端），仍按 active 优先交给通用评分；
        // 注释兜底出来的 active（R49/R50 的 inert+双色网）在严格校验就已被拒，不会在这里抢答。
        const activeAny = allInsts.filter((x) => x.active && (x.covExp > 0 || x.selElim > 0))
        if (!activeAny.length) pick = inertTrigs
      }
      if (pick.length) wingKept = pick
    }
    let kept = []
    if (wingKept.length) {
      kept = wingKept
    } else {
    let pool = allInsts
    if (simpleExplains.size) {
      const simpleActive = allInsts.filter((x) => simpleExplains.has(x.techId) && x.active)
      if (simpleActive.length) pool = simpleActive
    }
    const activePool = pool.filter((x) => x.active)
    if (activePool.length) pool = activePool
    // Scoring: explicit selection first; if the explicit selection touches none of the active
    // instances (e.g. user clicked a filled cell / unrelated cells + has 双色网), fall back to
    // annotation coverage. Inert-only matches with an explicit selection must at least cover
    // one explicitly selected cell — otherwise they are reported as 「不在所选」/ elsewhere.
    let scored = pool
    const explicitActive = activePool.filter((x) => x.covExp > 0)
    if (activePool.length) {
      if (explicitActive.length) scored = activePool.map((x) => ({ x, score: x.rank }))
      // 续四十：数链 = 开口链，只在显式选区真正落在链实例上时命中；显式选了填格/环格（不在任何开口链模式里）时
      // 不回退到注释网（否则「填格 + 双色网」会把环盘凑成无关 X链；环归「数环」）。数环/翼/鱼等仍保留注释兜底。
      else if (family === 'chains') scored = []
      else scored = activePool.filter((x) => x.covAnn > 0).map((x) => ({ x, score: x.covAnn }))
    } else {
      scored = pool.map((x) => ({ x, score: x.covExp })).filter((y) => y.score > 0)
    }
    kept = []
    if (scored.length) {
      const techBest = new Map()
      for (const y of scored) if (!techBest.has(y.x.techId) || y.score > techBest.get(y.x.techId)) techBest.set(y.x.techId, y.score)
      const maxTech = Math.max(...techBest.values())
      const keptTechs = new Set([...techBest.entries()].filter(([, c]) => c === maxTech).map(([t]) => t))
      // 续二十八：选中的技巧保留其全部通过严格校验的实例（不再按 half 阈值砍掉小实例 → 不丢其它实例的删数）；
      // 显式有效命中时，不带入完全不沾显式选区的同技巧实例（避免注释-only 实例的额外删数）。
      const isExplicitScored = explicitActive.length > 0
      kept = scored.filter((y) => keptTechs.has(y.x.techId) && (!isExplicitScored || y.x.covExp > 0 || y.x.selElim > 0)).map((y) => y.x)
      // 续三十七：简单链型已能解释选区时，不再并列其它简单链型：按相关性/覆盖排名（同分按
      // 摩天楼→双线风筝→起重机）只保留最优的一个简单链型，避免极简标签出现第二个名字。
      if (simpleExplains.size && kept.length) {
        const simpleKept = kept.filter((x) => simpleExplains.has(x.techId))
        if (simpleKept.length) {
          const bestRank = Math.max(...simpleKept.map((x) => x.rank))
          const bestTechs = simpleKept.filter((x) => x.rank === bestRank)
          const prio = (x) => { const i = SIMPLE_CHAIN_PRIORITY.indexOf(x.techId); return i < 0 ? 99 : i }
          bestTechs.sort((a, b) => prio(a) - prio(b))
          const winTech = bestTechs[0].techId
          kept = kept.filter((x) => x.techId === winTech)
        }
      }
    }
    // 续四十：数链 = 开口链，只保留「与链首尾两端都冲突」的删数（filterChainEndpoints）；数环走 rings 家族，不受此限。
    if (kept.length && family === 'chains') {
      kept = kept.map((x) => {
        const inst = filterChainEndpoints(x.inst, selectedCandidates)
        const eliminations = (inst.eliminations || [])
        const active = eliminations.length > 0 || (inst.placements || []).length > 0
        return Object.assign({}, x, { inst, active })
      })
      // 过滤后若全部实例都没有删数/填数，但原实例是成立（inert）：保留 inert 识别（例如两端成立但无可删）。
    }
    }
    previewKept = kept.slice()
    if (!kept.length) {
      // strict selection mode: no whole-board "elsewhere" hints (R20 contract) — nothing fits → miss.
      techniqueMatches.length = 0
    } else {
      const byTech = new Map()
      for (const x of kept) {
        if (!byTech.has(x.techId)) byTech.set(x.techId, { meta: x.meta, insts: [] })
        byTech.get(x.techId).insts.push(x.inst)
      }
      const strictFinal = []
      for (const [techId, g] of byTech) {
        const insts = g.insts
        const names = matchedLabels(techId, { matches: insts, zh: g.meta.zh })
        strictFinal.push(Object.assign({}, g.meta, {
          names,
          eliminations: dedupeElims(insts.flatMap((i) => i.eliminations || [])),
          placements: dedupePlacements(insts.flatMap((i) => i.placements || [])),
          patternCells: uniq(insts.flatMap((i) => i.patternCells || [])),
          explanation: uniq(insts.map((i) => i.explanation || '').filter(Boolean)).join('；'),
          matches: insts,
        }))
      }
      const order = new Map(techniqueMatches.map((m, i) => [m.techniqueId, i]))
      strictFinal.sort((a, b) => (order.get(a.techniqueId) ?? 99) - (order.get(b.techniqueId) ?? 99))
      techniqueMatches.length = 0
      techniqueMatches.push(...strictFinal)
      foundElsewhere.length = 0
    }
  }
  if (strictSelection) foundElsewhere.length = 0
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
    // 续三十七：数链预览（盘面画链 + 标删数 + 执行按钮都用这一份；链类才有 links）。
    // 续四十五（15:37 用户「『数环』和『翼』也实现成类似『数链』和『ALS』一样的模式，先显示笔记和执行按钮」）：
    // 数环（X环/强链环/异数环：有环 links）与翼（Y翼/XYZ翼/W翼/WXYZ翼：模式格 + 待删候选；无 links）同样先出预览，
    // 点「执行/命中：X 执行 ▶」才真正删数；预览覆盖层复用同一份 { links, patternCells, eliminations, placements }。
    chainPreview: (tool.id === 'chains' || tool.group === 'chains' || tool.id === 'single-chain' || String(tool.id).indexOf('chain') >= 0
      || tool.id === 'rings' || tool.group === 'rings' || tool.id === 'wings' || tool.group === 'wings')
      ? buildChainPreview(techniqueMatches, previewKept)
      : null,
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
