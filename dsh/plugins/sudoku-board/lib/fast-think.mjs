/**
 * sudokuagent fast-think planner (pure, no fs/network).
 *
 * The Host wires this into the `llm/stream` waterfall: high-confidence Sudoku
 * turns are answered locally by the "sudokuagent" without calling the main
 * model. This module only classifies the user's text and plans the turn
 * (ops/text); the Host resolves state files, applies ops through the same
 * `applyAction` validation path as `sudoku_board({action:'apply'})`, persists
 * the new card and streams the reply.
 *
 * Design rules:
 *  - Only short, high-confidence messages: a selection quote + recognised
 *    technique name (verified on the current candidates), or a built-in
 *    short command (清理失效候选 / 全标候选 / 填 rNcM=d / 删除所选候选 d /
 *    撤销 / 下一步 / 检查).
 *  - Anything else (questions, long prose, unmatched/unsupported techniques,
 *    selection mismatch, missing references, apply failures on techniques)
 *    falls back to the main model.
 *  - A matched technique that is inert (valid pattern, nothing to eliminate)
 *    is answered text-only: "成立，但无可排除项，盘面不变" — never a card.
 *  - No solution reads, no spoilers: only the named technique / one single
 *    step for 下一步 / validation for 检查.
 */
import {
  matchTechniques, resolveTechniques, parseVibeQuote, stripVibeQuotes, parseCell, detectTechnique,
} from './techniques.mjs'

export const FAST_AGENT = 'sudokuagent'
export const FAST_THINK_VERSION = 1
export const FAST_QUESTION_RE = /为什么|为何|怎么|如何|能不能|可不可以|是否|解释|讲解|讲一下|分析|思路|假设|如果|对吗|对不对|哪里|哪一步|吗[？?]?$|[？?]/

/* ------------------------------------------------------------- messages */

/** Text of a DSH message content (string or [{type:'text',text}]). */
export function contentToText(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === 'string') return part
      if (part && typeof part === 'object' && typeof part.text === 'string') return part.text
      return ''
    }).join('')
  }
  if (content && typeof content === 'object' && typeof content.text === 'string') return content.text
  return ''
}

/**
 * Injected user-role messages must never be mistaken for the user's own words.
 * Two classes:
 *  - transparent: appended around the SAME user turn (time/runtime context,
 *    skill catalog, `<system-reminder>` wrappers) → skip and keep looking for
 *    the real user message before them;
 *  - terminal: the request was triggered by this notice, not by a fresh user
 *    message (background job/subagent notices, agent-to-agent messages,
 *    compaction checkpoints) → no fast handling; earlier user text (possibly
 *    already fast-handled once) must not be re-run.
 */
export function injectionKind(text) {
  const t = String(text || '').trim()
  if (t === '') return 'transparent'
  if (/^<system-reminder>/.test(t)) return 'transparent'
  if (/^<runtime-/i.test(t)) return 'transparent'
  if (/^\[system-reminder\]/i.test(t)) return 'transparent'
  if (/^background (?:job|subagent|agent)\b/i.test(t)) return 'terminal'
  if (/^Background (?:job|subagent|agent)\b/.test(t)) return 'terminal'
  if (/^Agent\s+\S+\s+sent a message:/i.test(t)) return 'terminal'
  if (/^This is an automatically generated checkpoint/.test(t)) return 'terminal'
  return null
}

export function isInjectedUserText(text) {
  return injectionKind(text) !== null
}

/**
 * Text of the user message that started this turn, or '' when the request is
 * not a fresh user turn. Scanning from the end:
 *  - the first non-user role (tool result / assistant / system) → '' (tool
 *    continuation or non-user turn);
 *  - a user message with non-text blocks (tool-result/image/…) → '';
 *  - transparent injected user notices are skipped;
 *  - a terminal injected notice (background job/subagent, agent message,
 *    checkpoint) → '' even if an earlier real user text exists;
 *  - the first real user text is the current turn's text.
 */
export function findCurrentUserText(messages) {
  if (!Array.isArray(messages)) return ''
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]
    if (!message || typeof message !== 'object') continue
    if (message.role !== 'user') return '' // tool result / assistant / system after the user turn → continuation, not a fresh user turn
    if (Array.isArray(message.content) && message.content.some((part) => part && typeof part === 'object' && typeof part.type === 'string' && part.type !== 'text')) {
      return '' // tool-result / image / other structured user content → not a plain fresh user text turn
    }
    const text = contentToText(message.content).trim()
    if (text === '') return ''
    const kind = injectionKind(text)
    if (kind === 'transparent') continue
    if (kind === 'terminal') return ''
    return text
  }
  return ''
}

/* ----------------------------------------------------------- classifiers */

const CLEAN_RE = /^(?:请|帮我|麻烦|帮忙|请帮我)?\s*(?:(?:清理|清掉|清除|删掉|删除|去掉)\s*(?:一下|下)?\s*(?:失效|冲突|无效|过期|不合法)\s*(?:的)?\s*候选(?:数)?(?:一下|下|吧)?|把\s*(?:失效|冲突|无效|过期|不合法)\s*(?:的)?\s*候选(?:数)?\s*(?:清理|清掉|清除|删掉|删除|去掉)(?:一下|下|吧)?)[。.!！~～]*$/
const AUTO_RE = /^(?:请|帮我|麻烦|帮忙|请帮我)?\s*(?:(?:全标|补全|补|填充|自动标|自动填|自动补|自动补全|标全|重标|重新标|重算|重新算|覆盖)\s*(?:一下|下)?\s*(?:所有|全部)?\s*(?:的)?\s*候选(?:数)?|把\s*(?:所有|全部)?\s*(?:的)?\s*候选(?:数)?\s*(?:全部)?\s*(?:标全|补全|重标|重新标|重算|重新算|补齐))(?:一下|下|吧)?[。.!！~～]*$/
const FILL_RE = /^(?:请|帮我|麻烦|帮忙|请帮我)?\s*(?:填|填入|填写|落子|放|下|设)?\s*(?:(?:r[1-9]c[1-9]|[a-i][1-9])\s*[=＝]\s*[1-9](?:\s*[，,、;；/／和及与]\s*|\s+)?)+[。.!！~～]*$/i
const FILL_BA_RE = /^(?:请|帮我|麻烦|帮忙|请帮我)?\s*把\s*(r[1-9]c[1-9]|[a-i][1-9])\s*(?:填成|填入|填为|设为|改成|放成|放)\s*([1-9])(?:\s*[，,、;；]\s*)?(?:[。.!！~～]*)$/i
const REMOVE_A_RE = /^(?:请|帮我|麻烦|帮忙|请帮我)?\s*(?:删除|删掉|删|去掉|移除|清除)\s*(?:所选(?:格|格子|的格|中的格)?|选中(?:的)?(?:格|格子)?|选出(?:的)?(?:这|那)?\s*\d*\s*格?|这些格(?:子)?|所选的格(?:子)?)?\s*(?:的)?\s*候选(?:数)?\s*(?:为|是)?\s*([1-9](?:\s*[、,，/／和及与\s]\s*[1-9])*)\s*[。.!！~～]*$/
const REMOVE_B_RE = /^(?:请|帮我|麻烦|帮忙|请帮我)?\s*把\s*(?:所选(?:格|格子|的格|中的格)?|选中(?:的)?(?:格|格子)?|这些格(?:子)?|选出的格(?:子)?)\s*(?:的)?\s*候选(?:数)?\s*(?:为|是)?\s*([1-9](?:\s*[、,，/／和及与\s]\s*[1-9])*)\s*(?:删掉|删除|去掉|删|清除|移除)\s*(?:一下|下|吧)?[。.!！~～]*$/
const UNDO_RE = /^(?:请|帮我|麻烦|帮忙|请帮我)?\s*(?:撤销|撤回|回退|退回|回到上一步|还原上一步|撤销上一步|undo)(?:一下|刚才那步|这一步|上一步)?[。.!！~～]*$/i
const NEXT_RE = /^(?:请|帮我|麻烦|给点|来个)?\s*(?:下一步|提示|下一步怎么走|下一步填什么|下一步该填什么|接下来怎么走|接下来填什么|hint|next)(?:是什么|呢|吧|一下)?[？?。.!！~～]*$/i
const CHECK_RE = /^(?:请|帮我|麻烦)?\s*(?:检查|校验|检查盘面|校验盘面|盘面检查|检查一下|检查下|check)(?:一下|下|盘面|候选|数独)?[。.!！~～]*$/i

function digitsOf(text) {
  return [...new Set((String(text || '').match(/[1-9]/g) || []).map(Number))]
}

function parseFills(text) {
  const fills = []
  const re = /(r[1-9]c[1-9]|[a-i][1-9])\s*[=＝]\s*([1-9])/gi
  let m
  while ((m = re.exec(String(text || ''))) !== null) {
    const cell = parseCell(m[1])
    if (!cell) return null
    fills.push({ cell, digit: Number(m[2]) })
  }
  return fills.length ? fills : null
}

/**
 * Lexical classification only (no state needed). Returns null for anything
 * that should go to the main model.
 */
export function classifyFastText(text) {
  const raw = String(text || '').trim()
  if (raw === '' || raw.length > 700) return null
  // A selection quote can prefix any command (the card inserts it automatically
  // when 2+ cells are selected), so classify the user's own words after stripping
  // the quote; the quote itself is kept for the technique/selection paths.
  const quote = parseVibeQuote(raw)
  const rest = stripVibeQuotes(raw)
  if (rest === '') return null
  let m
  if ((m = UNDO_RE.exec(rest)) !== null) return { kind: 'undo', rule: 'undo', quote, rest }
  if ((m = NEXT_RE.exec(rest)) !== null) return { kind: 'next-step', rule: 'next-step', quote, rest }
  if ((m = CHECK_RE.exec(rest)) !== null) return { kind: 'check', rule: 'check', quote, rest }
  if ((m = CLEAN_RE.exec(rest)) !== null) return { kind: 'clean-candidates', rule: 'clean-candidates', quote, rest }
  if ((m = AUTO_RE.exec(rest)) !== null) {
    const mode = /重标|重新标|重算|重新算|覆盖/.test(rest) ? 'replace' : 'fill'
    return { kind: 'auto-candidates', rule: mode === 'replace' ? 'auto-candidates:replace' : 'auto-candidates:fill', mode, quote, rest }
  }
  if (FILL_BA_RE.test(rest)) {
    const fm = FILL_BA_RE.exec(rest)
    const cell = parseCell(fm[1])
    if (cell) return { kind: 'fill', rule: 'fill', fills: [{ cell, digit: Number(fm[2]) }], quote, rest }
  }
  if (FILL_RE.test(rest)) {
    const fills = parseFills(rest)
    if (fills) return { kind: 'fill', rule: 'fill', fills, quote, rest }
  }
  let rm = REMOVE_A_RE.exec(rest) || REMOVE_B_RE.exec(rest)
  if (rm !== null) {
    const digits = digitsOf(rm[1])
    if (digits.length) return { kind: 'remove-candidates', rule: 'remove-candidates', digits, quote, rest }
  }
  if (quote && rest.length <= 200 && !FAST_QUESTION_RE.test(rest)) {
    const resolved = resolveTechniques(rest)
    if (resolved.unique.length > 0) {
      return {
        kind: 'technique', rule: 'technique:' + resolved.unique.map((t) => t.id).join('+'), quote, rest,
        names: resolved.unique.map((t) => ({ id: t.id, en: t.en, zh: t.zh, terms: t.matchedTerms, supported: t.supported })),
      }
    }
  }
  return null
}

/* --------------------------------------------------------------- helpers */

function sourceLabel(text) {
  const clean = String(text || '').replace(/[（(].*?[)）]/g, '').trim()
  return '（快思考·' + (clean || 'sudokuagent') + '）'
}

function staleWarningNote(warnings) {
  return Array.isArray(warnings) && warnings.some((w) => /stale candidates/.test(String(w)))
    ? '提示：盘面仍有失效候选，可说「清理失效候选」。'
    : ''
}

function techniqueSource(match, names) {
  const labels = []
  for (const t of match.matchedTechniques || []) {
    const term = (t.terms && t.terms[0]) || t.zh || t.id
    if (!labels.includes(term)) labels.push(term)
  }
  if (!labels.length && names && names.length) labels.push(names[0].terms[0] || names[0].zh)
  return '（快思考·' + (labels.join('/') || '技巧') + '）'
}

function unmatchedNote(match) {
  const parts = []
  for (const u of match.unmatchedTechniques || []) {
    const terms = Array.isArray(u.terms) && u.terms.length ? u.terms.join('/') : (u.zh || u.id)
    const why = u.reason === 'technique exists elsewhere, but not on the selected cells'
      ? '所选格不构成该技巧（别处有实例，未应用）'
      : '当前候选上未找到，未应用'
    parts.push(terms + '：' + why)
  }
  return parts.length ? '未命中：' + parts.join('；') + '。' : ''
}

/** Pick one strict single-step hint (last digit / hidden single / naked single) without touching the board. */
function nextStepText(state) {
  const order = ['last-digit', 'hidden-single', 'naked-single']
  for (const id of order) {
    let det
    try { det = detectTechnique(state, id, { autoCandidates: 'missing' }) } catch { det = null }
    if (!det || !det.matched || !Array.isArray(det.placements) || !det.placements.length) continue
    const placement = det.placements[0]
    const match = det.matches && det.matches[0]
    const explanation = match && match.explanation ? match.explanation : '唯一余数/排除法：' + placement.cell + ' 只剩候选 ' + placement.digit + '。'
    return '下一步提示（只提示、不代填）：' + explanation + ' 要落子请说「填 ' + placement.cell + '=' + placement.digit + '」。\n\n（快思考·下一步）'
  }
  return null
}

/* --------------------------------------------------------------- planner */

/**
 * Plan one fast turn. `state` is the quoted reference state for technique /
 * quote-based commands, or the current live/sidebar state for plain commands
 * (may be null for clean/auto/fill/undo). Returns:
 *   { fallback: true, why, rule?, detail? }              → Host yields next()
 *   { handled: true, kind, rule, source, text?, ... }    → Host applies/replies
 * For apply decisions: `apply:true`, `ops` non-empty, `base` = 'quote' |
 * 'current' | 'undo' (Host resolves), `baseStateId`, `selection`, `meta`.
 */
export function planFastTurn({ text, state = null, stateId = null, selection = [] } = {}) {
  const raw = String(text || '').trim()
  const candidate = classifyFastText(raw)
  if (!candidate) return { fallback: true, why: 'not-fast' }
  const sel = Array.isArray(selection) ? selection.slice() : []
  const quoteStateId = candidate.quote ? candidate.quote.stateId : null
  const quoteCells = candidate.quote ? candidate.quote.cells.slice() : []
  const effectiveSelection = sel.length ? sel.slice() : quoteCells
  const effectiveState = state || null
  const effectiveStateId = quoteStateId || stateId || null
  const base = quoteStateId ? 'quote' : 'current'
  const baseStateId = quoteStateId || null

  if (candidate.kind === 'technique') {
    if (!candidate.quote) return { fallback: true, why: 'no-selection', rule: candidate.rule }
    if (!effectiveState || !effectiveSelection.length) return { fallback: true, why: 'no-reference-state', rule: candidate.rule }
    let match
    try {
      match = matchTechniques({ state: effectiveState, text: raw, selection: effectiveSelection, autoCandidates: 'missing' })
    } catch (error) {
      return { fallback: true, why: 'match-error', rule: candidate.rule, detail: String(error && error.message ? error.message : error) }
    }
    if (match.errors && match.errors.length) return { fallback: true, why: 'board-error', rule: candidate.rule, detail: match.errors.join('; ') }
    if (match.unsupportedTechniques && match.unsupportedTechniques.length) {
      return { fallback: true, why: 'unsupported-technique', rule: candidate.rule, detail: match.explanation }
    }
    if (!match.matched) {
      return {
        fallback: true,
        why: match.selectionMatched === false ? 'selection-mismatch' : 'technique-not-matched',
        rule: candidate.rule,
        detail: match.explanation || match.reason || '',
      }
    }
    const source = techniqueSource(match, candidate.names)
    const note = unmatchedNote(match)
    const staleNote = staleWarningNote(match.warnings)
    const prefix = [match.explanation, note, staleNote].filter(Boolean).join('\n')
    if (match.inert || !Array.isArray(match.ops) || match.ops.length === 0) {
      return {
        handled: true, kind: 'technique', rule: candidate.rule, textOnly: true, inert: Boolean(match.inert),
        text: [prefix, source].filter(Boolean).join('\n\n'),
        source, match, named: candidate.names,
      }
    }
    const hasFill = match.ops.some((op) => op && op.op === 'fill')
    return {
      handled: true, kind: 'technique', rule: candidate.rule, apply: true, ops: match.ops,
      base, baseStateId, selection: effectiveSelection, source, prefix, match, named: candidate.names,
      meta: {
        intent: hasFill ? 'place' : 'eliminate',
        technique: match.matchedTechniques.map((t) => t.id),
        techniqueTerms: match.namedTerms,
        selection: effectiveSelection,
        label: match.matchedTechniques.map((t) => t.zh || t.id).join(' + '),
        agent: FAST_AGENT,
        fastThink: true,
      },
    }
  }

  if (candidate.kind === 'clean-candidates') {
    const source = '（快思考·清理失效候选）'
    return {
      handled: true, kind: 'clean-candidates', rule: 'clean-candidates', apply: true,
      ops: [{ op: 'cleanCandidates' }], base, baseStateId, selection: effectiveSelection, source,
      meta: { intent: 'clean', label: '清理失效候选', agent: FAST_AGENT, fastThink: true, ...(effectiveSelection.length ? { selection: effectiveSelection } : {}) },
    }
  }

  if (candidate.kind === 'auto-candidates') {
    const label = candidate.mode === 'replace' ? '重标候选' : '全标候选'
    const source = '（快思考·' + label + '）'
    const ops = candidate.mode === 'replace'
      ? [{ op: 'autoCandidates', mode: 'replace' }]
      : [{ op: 'cleanCandidates' }, { op: 'autoCandidates', mode: 'fill' }]
    return {
      handled: true, kind: 'auto-candidates', rule: candidate.rule, apply: true, ops, mode: candidate.mode,
      base, baseStateId, selection: effectiveSelection, source,
      meta: { intent: 'auto-candidates', mode: candidate.mode, label, agent: FAST_AGENT, fastThink: true },
    }
  }

  if (candidate.kind === 'fill') {
    const source = '（快思考·填数）'
    return {
      handled: true, kind: 'fill', rule: 'fill', apply: true,
      ops: candidate.fills.map((f) => ({ op: 'fill', cell: f.cell, digit: f.digit })),
      fills: candidate.fills.map((f) => ({ ...f })), base, baseStateId, selection: effectiveSelection, source,
      meta: { intent: 'fill', label: '填数', agent: FAST_AGENT, fastThink: true },
    }
  }

  if (candidate.kind === 'remove-candidates') {
    if (!candidate.quote || !quoteCells.length) return { fallback: true, why: 'no-selection', rule: 'remove-candidates' }
    const source = '（快思考·删除所选候选）'
    return {
      handled: true, kind: 'remove-candidates', rule: 'remove-candidates', apply: true,
      ops: [{ op: 'removeCandidates', cells: quoteCells, digits: candidate.digits }],
      digits: candidate.digits, base: 'quote', baseStateId: quoteStateId, selection: quoteCells, source,
      meta: { intent: 'remove-candidates', digits: candidate.digits, selection: quoteCells, label: '删除所选候选 ' + candidate.digits.join('、'), agent: FAST_AGENT, fastThink: true },
    }
  }

  if (candidate.kind === 'undo') {
    const source = '（快思考·撤销）'
    return {
      handled: true, kind: 'undo', rule: 'undo', apply: true, undo: true,
      ops: [{ op: 'restore' }], base: 'undo', baseStateId: null, selection: [], source,
      meta: { intent: 'undo', label: '撤销', agent: FAST_AGENT, fastThink: true },
    }
  }

  if (candidate.kind === 'next-step') {
    if (!effectiveState) return { fallback: true, why: 'no-state', rule: 'next-step' }
    const text = nextStepText(effectiveState)
    if (!text) return { fallback: true, why: 'no-simple-step', rule: 'next-step' }
    return { handled: true, kind: 'next-step', rule: 'next-step', textOnly: true, text, source: '（快思考·下一步）' }
  }

  if (candidate.kind === 'check') {
    if (!effectiveState) return { fallback: true, why: 'no-state', rule: 'check' }
    return {
      handled: true, kind: 'check', rule: 'check', check: true, textOnly: true, state: effectiveState,
      source: '（快思考·检查）', ...(quoteStateId ? { baseStateId: quoteStateId } : {}),
    }
  }

  return { fallback: true, why: 'not-fast' }
}

/** Human-readable one-line preview for the sudoku_fast_think explain action. */
export function describeFastCandidate(text) {
  const c = classifyFastText(text)
  if (!c) return { candidate: false, rule: '', kind: '' }
  return {
    candidate: true, kind: c.kind, rule: c.rule,
    quote: c.quote ? { cells: c.quote.cells, puzzle: c.quote.puzzle, stateId: c.quote.stateId } : null,
    names: c.names ? c.names.map((n) => ({ id: n.id, terms: n.terms, supported: n.supported })) : undefined,
    fills: c.fills, digits: c.digits, mode: c.mode,
  }
}

export { sourceLabel }
