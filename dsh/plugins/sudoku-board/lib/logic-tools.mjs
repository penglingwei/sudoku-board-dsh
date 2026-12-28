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
  'skyscraper': '摩天楼',
  'two-string-kite': '双线风筝',
  'crane': '起重机',
  'xy-chain': 'XY链',
  'simple-coloring': '简单着色',
  'locked-candidate': '区块排除法',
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
    ],
  },
  {
    id: 'coloring', label: '染色', hint: '强链二染色',
    tools: [
      { id: 'simple-coloring', label: '简单着色', sub: 'Simple Coloring', techniques: ['simple-coloring'], hint: '简单着色（Simple Coloring）：同一数字强链二染色，同色相冲→该色全假；异色共同可见→删' },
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
  { id: 'chains', label: '数链', hint: '数链：先点选候选数（只点起点、终点也算）→ 再点它判断所选组合（同数链 X链 / 摩天楼 / 双线风筝 / 起重机 + 异数链 XY链）', members: ['single-chain', 'xy-chain'] },
  { id: 'wings', label: '翼', hint: '翼：先点选候选数（如两翼端点）→ 再点它判断所选组合（XY-Wing / XYZ-Wing / W-Wing）', members: ['y-wing', 'xyz-wing', 'w-wing'] },
  { id: 'fish', label: '鱼', hint: '鱼：先点选候选数（把整条鱼 / 带鳍的候选都点上）→ 再点它判断所选组合（X翼 / 三剑鱼 / 水母，带鳍退化鱼也算鱼）', members: ['x-wing', 'swordfish', 'jellyfish', 'finned'] },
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
 * 使用『鱼』等工具，现在的方案太主动了」— strict candidate-selection matching.
 * `selectedKeys` are the user's selected candidate keys (`cell:digit`), `selCells` their cells,
 * `family` is subsets | chains | wings | fish (or '' for a single technique).
 * Rule: the selected cells must lie on the pattern, and the selection must BE the pattern:
 *   - 数对 / 鱼: selected cells === pattern cells (all pattern cells selected, nothing else);
 *     鱼 additionally requires every selected digit === the fish digit; 数对 requires every
 *     selected digit ∈ the subset's digit set (naked/hidden).
 *   - 数链: selected cells ⊆ pattern cells, at least 2 (start + end endpoints are enough);
 *     every selected digit === the chain digit (X链/摩天楼/双线风筝/起重机/XY链).
 *   - 翼: selected cells ⊆ pattern cells, at least 2 (e.g. the two wing endpoints); the wing
 *     cells are bivalue by construction, so the cells themselves identify the pattern.
 * Anything else is NOT a match (no whole-board fallback, no "elsewhere" hint).
 */
function strictInstanceOk(inst, selectedKeys, selCells, family) {
  if (!inst || !Array.isArray(inst.patternCells)) return false
  const pat = uniq(inst.patternCells)
  if (!pat.length || !selCells.length) return false
  if (!selCells.every((c) => pat.includes(c))) return false
  const digits = selectedKeys.map((k) => Number(String(k).split(':')[1])).filter((d) => Number.isInteger(d))
  const single = inst.digit !== undefined && inst.digit !== null && Number.isFinite(Number(inst.digit))
  const subsetDigits = Array.isArray(inst.digits) ? inst.digits.map(Number) : null
  if (family === 'subsets' || subsetDigits) {
    if (selCells.length !== pat.length || !pat.every((c) => selCells.includes(c))) return false
    if (subsetDigits && subsetDigits.length && !digits.every((d) => subsetDigits.includes(d))) return false
    return true
  }
  if (family === 'fish') {
    if (selCells.length !== pat.length || !pat.every((c) => selCells.includes(c))) return false
    if (single && !digits.every((d) => d === Number(inst.digit))) return false
    return true
  }
  // 数链 / 翼: endpoints (or more pattern cells) are enough, at least two cells.
  if (selCells.length < 2) return false
  if (family === 'wings') return true
  if (single && !digits.every((d) => d === Number(inst.digit))) return false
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
  const strictSelection = options.strictSelection === true
  // 续二十 strict tool mode: NO selection → do nothing (no whole-board detection at all).
  if (strictSelection && !selectedCandidates.length) {
    return {
      ok: true, toolId: tool.id, toolLabel: tool.label, group: tool.group, groupLabel: tool.groupLabel,
      aggregate: Boolean(tool.aggregate), family: Boolean(tool.family), members: Array.isArray(tool.members) ? tool.members.slice() : null,
      status: 'need-selection', matched: false, inert: false, selection: [], selectedCandidates: [], strictSelection: true, wholeBoard: false,
      eliminations: [], placements: [], patternCells: [], techniqueMatches: [], matchedNames: [], matchedIds: [], foundElsewhere: [],
      explanation: '', reason: 'select candidates first', warnings: [], errors: [],
    }
  }
  if (strictSelection) {
    selection = uniq(selectedCandidates.map((k) => String(k).split(':')[0])).sort((a, b) => {
      const ma = /^r([1-9])c([1-9])$/.exec(a) || []; const mb = /^r([1-9])c([1-9])$/.exec(b) || []
      return (Number(ma[1]) - Number(mb[1])) || (Number(ma[2]) - Number(mb[2]))
    })
  }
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
  if (selection.length && tool.family && techniqueMatches.length > 0) {
    const cov = techniqueMatches.map((m) => selection.filter((c) => m.patternCells.includes(c)).length)
    const maxCov = Math.max(...cov)
    let keep = []
    if (maxCov > 0) keep = techniqueMatches.filter((_, i) => cov[i] === maxCov)
    else {
      keep = techniqueMatches.filter((m) => m.eliminations.some((e) => selection.includes(e.cell)) || m.placements.some((p) => selection.includes(p.cell)))
      if (!keep.length) {
        for (const m of techniqueMatches) {
          foundElsewhere.push({ techniqueId: m.techniqueId, names: m.names, patternCells: m.patternCells, eliminations: m.eliminations, placements: m.placements, explanation: m.explanation })
        }
        techniqueMatches.length = 0
      }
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
      const okInsts = insts.filter((inst) => strictInstanceOk(inst, selectedCandidates, selection, family))
      if (!okInsts.length) continue
      strictMatches.push(Object.assign({}, m, {
        eliminations: dedupeElims(okInsts.flatMap((i) => i.eliminations || [])),
        placements: dedupePlacements(okInsts.flatMap((i) => i.placements || [])),
        patternCells: uniq(okInsts.flatMap((i) => i.patternCells || [])),
        explanation: uniq(okInsts.map((i) => i.explanation || '').filter(Boolean)).join('；'),
        matches: okInsts,
      }))
    }
    techniqueMatches.length = 0
    techniqueMatches.push(...strictMatches)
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
