#!/usr/bin/env node
/**
 * sudoku.coach techniques CLI — a deterministic script tool for fast-think.
 *
 *   node scripts/techniques.mjs list [--text <query>] [--json]
 *   node scripts/techniques.mjs show <name> [--json]
 *   node scripts/techniques.mjs resolve <text> [--json]
 *   node scripts/techniques.mjs detect <name> --state <file|->|--ref <stateId>|--current [--selection r1c1,...] [--json]
 *   node scripts/techniques.mjs match --text <text|-> [--ref <stateId>|--state <file|->|--current] [--selection ...] [--json]
 *   node scripts/techniques.mjs find [--ref ...|--state ...|--current] [--json]
 *
 * `match` is the fast-think entry point: it understands the user's 中文/English
 * technique names (三剑鱼 / 三数对 / X-Wing / Swordfish / 摩天楼 / XY-Wing …),
 * extracts a vibe selection quote `[cells@Puzzle#stateId]` from the text, loads
 * the exact board from ~/.dsh/state/sudoku-board/references/<stateId>.json,
 * runs the named detectors on it and returns `{matched, ops, eliminations,
 * placements, patternCells, explanation, ...}`. `ops` is ready for
 * `sudoku_board({action:'apply', base:<stateId>, ops})`.
 *
 * Environment: SUDOKU_STATE_DIR overrides ~/.dsh/state/sudoku-board.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  TECHNIQUES, resolveTechniques, resolveTechniqueName, listTechniques, parseCellList,
  detectTechnique, matchTechniques, findAllTechniques, parseVibeQuote, stripVibeQuotes,
} from '../lib/techniques.mjs'

const STATE_DIR = process.env.SUDOKU_STATE_DIR || path.join(os.homedir(), '.dsh', 'state', 'sudoku-board')

function usage() {
  return `sudoku.coach techniques (fast-think script)

Usage:
  node scripts/techniques.mjs list [--text <query>] [--json]
  node scripts/techniques.mjs show <name> [--json]
  node scripts/techniques.mjs resolve <text...> [--json]
  node scripts/techniques.mjs detect <name> [--state <file|-> | --ref <stateId|tag> | --current | --sidebar]
                                           [--selection r1c1,r2c2] [--auto missing|all|none] [--clean] [--json] [--compact]
  node scripts/techniques.mjs match --text <text|-> [--state ... | --ref ... | --current | --sidebar]
                                     [--selection ...] [--auto ...] [--clean] [--json] [--compact]
  node scripts/techniques.mjs find [--state ... | --ref ... | --current | --sidebar] [--json] [--compact]

match: resolves 中文/English technique names in the text, auto-detects a selection
quote [cells@Puzzle#stateId] (loads references/<stateId>.json), verifies the named
technique(s) on the current candidates and prints {matched, ops, eliminations,
placements, patternCells, explanation, ...}. Selection is authoritative: when a
selection is present, only patterns touching the selected cells are applied, and
a technique that exists elsewhere is reported as unmatched (foundElsewhere).
Exit code: 0 analysis done (even if matched=false), 1 state/IO error, 2 usage error.
`
}

function parseArgs(argv) {
  const out = { _: [], flags: {} }
  const takes = new Set(['text', 'state', 'ref', 'selection', 'auto', 'variant', 'state-dir', 'format'])
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json' || a === '--compact' || a === '--clean' || a === '--current' || a === '--sidebar' || a === '--help' || a === '-h' || a === '--no-selection') {
      out.flags[a.replace(/^--?/, '')] = true
    } else if (a.startsWith('--')) {
      const key = a.slice(2)
      if (takes.has(key)) {
        const val = argv[i + 1]
        if (val === undefined) throw new UsageError('missing value for --' + key)
        out.flags[key] = val
        i += 1
      } else {
        out.flags[key] = true
      }
    } else out._.push(a)
  }
  return out
}

class UsageError extends Error {}

function emitJson(obj, flags) {
  process.stdout.write(JSON.stringify(obj, null, flags.compact ? 0 : 2) + '\n')
}

function die(msg, flags, code = 1) {
  if (flags && flags.json) emitJson({ ok: false, matched: false, error: msg, reason: msg }, flags)
  else process.stderr.write('ERR: ' + msg + '\n')
  process.exit(code)
}

function readStdin() {
  try { return fs.readFileSync(0, 'utf8') } catch { return '' }
}

function readJsonFile(file) {
  let raw
  try { raw = fs.readFileSync(file, 'utf8') } catch (err) { throw new Error('cannot read ' + file + ': ' + err.message) }
  try { return JSON.parse(raw) } catch (err) { throw new Error('invalid JSON in ' + file + ': ' + err.message) }
}

function unwrapState(obj) {
  if (!obj || typeof obj !== 'object') return { state: obj, selection: [], stateId: null, puzzle: null }
  if (obj.state && typeof obj.state === 'object' && obj.values === undefined) {
    return { state: obj.state, selection: Array.isArray(obj.selection) ? obj.selection : [], stateId: obj.stateId || obj.state.stateId || null, puzzle: obj.puzzle || obj.state.puzzle || null }
  }
  if (obj.card && typeof obj.card === 'object' && obj.values === undefined) return { state: obj.card, selection: [], stateId: null, puzzle: obj.card.puzzle || null }
  if (obj.values !== undefined || obj.valuesText !== undefined) return { state: obj, selection: Array.isArray(obj.selection) ? obj.selection : [], stateId: obj.stateId || null, puzzle: obj.puzzle || null }
  return { state: obj, selection: [], stateId: null, puzzle: null }
}

function extractStateId(spec) {
  const s = String(spec || '').trim()
  if (/^[0-9a-fA-F]{8}$/.test(s)) return s.toLowerCase()
  const m = /#([0-9a-fA-F]{8})\b/.exec(s)
  if (m) return m[1].toLowerCase()
  const m2 = /([0-9a-fA-F]{8})/.exec(s)
  return m2 ? m2[1].toLowerCase() : null
}

function loadReference(stateId, preferSnapshot = false) {
  const id = extractStateId(stateId)
  if (!id) return null
  const refFile = path.join(STATE_DIR, 'references', id + '.json')
  const snapFile = path.join(STATE_DIR, 'snapshots', id + '.json')
  // Tag-with-cells (`@Puzzle#id:analyze[cells]`) → the key snapshot is the current board
  // (a same-stateId selection reference may carry stale annotations). A legacy quote
  // `[cells@Puzzle#id]` keeps preferring its saved reference.
  const candidates = preferSnapshot ? [snapFile, refFile] : [refFile, snapFile]
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue
    const obj = readJsonFile(file)
    const u = unwrapState(obj)
    if (!u.state) continue // lightweight reference pointer → fall through to snapshots/<id>.json
    return { state: u.state, selection: u.selection, stateId: id, puzzle: u.puzzle || u.state.puzzle || null, source: file }
  }
  return null
}

function loadCurrent(which) {
  if (which === 'sidebar') {
    for (const f of ['sidebar.json', 'live.json', 'latest.json']) {
      const file = path.join(STATE_DIR, f)
      if (!fs.existsSync(file)) continue
      const u = unwrapState(readJsonFile(file))
      if (u.state && u.state.values !== undefined) return { state: u.state, selection: [], stateId: u.state.stateId || null, puzzle: u.state.puzzle || null, source: file }
    }
    return null
  }
  for (const f of ['current-card.json', 'live.json', 'sidebar.json', 'latest.json']) {
    const file = path.join(STATE_DIR, f)
    if (!fs.existsSync(file)) continue
    const u = unwrapState(readJsonFile(file))
    if (u.state && u.state.values !== undefined) return { state: u.state, selection: [], stateId: u.state.stateId || null, puzzle: u.state.puzzle || null, source: file }
  }
  return null
}

function resolveStateAndSelection(flags, text) {
  const quote = parseVibeQuote(text)
  let loaded = null
  let source = ''
  if (flags.state) {
    const raw = flags.state === '-' ? readStdin() : fs.readFileSync(flags.state, 'utf8')
    let obj
    try { obj = JSON.parse(raw) } catch (err) { throw new Error('invalid state JSON: ' + err.message) }
    const u = unwrapState(obj)
    loaded = { ...u, source: flags.state === '-' ? '<stdin>' : flags.state }
    source = 'state'
  } else if (flags.ref) {
    loaded = loadReference(flags.ref)
    if (!loaded) throw new Error('reference/snapshot not found for ' + flags.ref + ' in ' + STATE_DIR + ' (re-select the cells or re-open the card)')
    source = 'ref'
  } else if (flags.current || flags.sidebar) {
    loaded = loadCurrent(flags.sidebar ? 'sidebar' : 'current')
    if (!loaded) throw new Error('no current/sidebar state found in ' + STATE_DIR)
    source = flags.sidebar ? 'sidebar' : 'current'
  } else if (quote) {
    loaded = loadReference(quote.stateId, Boolean(quote.purpose))
    if (!loaded) throw new Error('reference not found for quote stateId ' + quote.stateId + ' in ' + STATE_DIR + ' (no references/ or snapshots/ file; click a tag on the card)')
    source = 'quote-ref'
  } else {
    throw new Error('no state given: pass --ref <stateId>, --state <file|->, --current, or include a [cells@Puzzle#stateId] quote / @Puzzle#stateId:analyze[cells] tag in --text')
  }
  let selection = []
  if (flags['no-selection']) selection = []
  else if (flags.selection) selection = parseCellList(flags.selection)
  else if (quote && quote.cells.length) selection = quote.cells
  else if (loaded.selection && loaded.selection.length) selection = parseCellList(loaded.selection)
  return { loaded, quote, selection, source }
}

function commonOptions(flags) {
  const opts = {}
  if (flags.auto) {
    if (!['missing', 'all', 'none'].includes(flags.auto)) throw new UsageError('--auto must be missing|all|none')
    opts.autoCandidates = flags.auto
  }
  if (flags.clean) opts.cleanCandidates = true
  if (flags.variant) opts.variant = flags.variant
  return opts
}

/* --------------------------------------------------------------- commands */

function cmdList(flags, rest) {
  const query = flags.text || rest.join(' ') || ''
  const items = listTechniques(query)
  if (flags.json) return emitJson({ ok: true, query, count: items.length, techniques: items }, flags)
  const pad = (s, n) => { s = String(s); return s + ' '.repeat(Math.max(0, n - [...s].length)) }
  console.log(pad('id', 24) + pad('中文名', 26) + pad('English', 36) + pad('tier', 10) + 'detector')
  for (const t of items) console.log(pad(t.id, 24) + pad(t.zh, 26) + pad(t.en, 36) + pad(t.tier, 10) + (t.supported ? 'yes' : '—'))
  console.log(`\n${items.length}/${TECHNIQUES.length} techniques; use "show <name>" for aliases/definition/tutorial.`)
}

function cmdShow(flags, rest) {
  const name = rest.join(' ')
  if (!name) throw new UsageError('show needs a technique name/id')
  const found = resolveTechniqueName(name)
  if (!found.length) throw new Error('unknown technique: ' + JSON.stringify(name))
  if (flags.json) return emitJson({ ok: true, matches: found.map((t) => ({ ...t, detectorImplemented: t.supported })) }, flags)
  for (const t of found) {
    console.log(`\n${t.zh}  /  ${t.en}  [${t.id}]`)
    console.log('aliases : ' + t.aliases.join(' | '))
    console.log('tier    : ' + t.tier + ' · ' + t.group)
    console.log('detector: ' + (t.supported ? 'implemented' : 'not implemented (catalog only → fast-think falls back to model)'))
    console.log('tutorial: ' + t.tutorial)
    console.log('中文    : ' + t.summary)
    console.log('English : ' + t.summaryEn)
  }
}

function cmdResolve(flags, rest) {
  const text = flags.text || rest.join(' ')
  if (!text) throw new UsageError('resolve needs text')
  const r = resolveTechniques(text)
  if (flags.json) return emitJson({ ok: true, text, normalized: r.normalized, terms: r.matches, techniques: r.unique.map((t) => ({ id: t.id, en: t.en, zh: t.zh, terms: t.matchedTerms, supported: t.supported })) }, flags)
  if (!r.matches.length) { console.log('未识别到 sudoku.coach 技巧名：' + JSON.stringify(text)); return }
  console.log('识别到：' + r.unique.map((t) => `${t.matchedTerms.join('/')} → ${t.zh}（${t.en} / ${t.id}，${t.supported ? '可检测' : '仅目录'}）`).join('；'))
}

function printEls(res, flags) {
  if (res.placements && res.placements.length) console.log('placements : ' + res.placements.map((p) => `${p.cell}=${p.digit}`).join(', '))
  if (res.eliminations && res.eliminations.length) console.log('eliminate  : ' + res.eliminations.map((e) => `${e.cell}≠${e.digit}`).join(', '))
  if (res.patternCells && res.patternCells.length) console.log('pattern    : ' + res.patternCells.join(', '))
  if (res.ops && res.ops.length) console.log('ops        : ' + JSON.stringify(res.ops))
}

function cmdDetect(flags, rest) {
  const name = rest.join(' ')
  if (!name) throw new UsageError('detect needs a technique name/id')
  const text = flags.text || ''
  const { loaded, selection, source } = resolveStateAndSelection(flags, text)
  const res = detectTechnique(loaded.state, name, { ...commonOptions(flags), selection: selection.length ? selection : undefined })
  if (flags.json) return emitJson({ ok: true, source, selection, ...res }, flags)
  console.log(`${res.zh || name} / ${res.en || ''} [${res.id || '?'}] — ${res.matched ? `${res.count} match(es)` : 'not matched'}${res.inert ? ' · inert (成立，但无可排除项)' : ''}${res.digit ? ' · digit ' + res.digit : ''}`)
  if (res.reason) console.log('reason     : ' + res.reason)
  if (res.matched) printEls(res, flags)
  for (const m of res.matches || []) console.log('  · ' + m.explanation)
  for (const w of res.warnings || []) console.log('warning    : ' + w)
}

function cmdMatch(flags, rest) {
  let text = flags.text
  if (!text && rest.length) text = rest.join(' ')
  if (text === '-') text = readStdin()
  if (!text) throw new UsageError('match needs --text "<user message>" (or --text - for stdin)')
  const { loaded, quote, selection, source } = resolveStateAndSelection(flags, text)
  const res = matchTechniques({ state: loaded.state, text, selection, ...commonOptions(flags) })
  if (flags.json) return emitJson({ ok: true, source, stateId: loaded.stateId || loaded.state.stateId || null, quote: quote ? { cells: quote.cells, puzzle: quote.puzzle, stateId: quote.stateId } : null, selection, ...res }, flags)
  console.log(`matched=${res.matched}${res.inert ? '  inert=true (成立，但无可排除项)' : ''}  named=[${res.namedTerms.join(', ')}]  matchedTechniques=[${res.matchedTechniques.map((t) => t.id + ':' + t.zh + (t.inert ? '(inert)' : '')).join(', ')}]`)
  console.log('source     : ' + source + (loaded.stateId || loaded.state.stateId ? ' #' + (loaded.stateId || loaded.state.stateId) : '') + (selection.length ? ' ; selection=' + selection.join(',') : ''))
  if (res.matched) printEls(res, flags)
  if (res.explanation) console.log('explanation: ' + res.explanation)
  if (!res.matched && res.reason && res.reason !== res.explanation) console.log('reason     : ' + res.reason)
  for (const t of res.unmatchedTechniques || []) console.log('unmatched  : ' + t.id + ' — ' + t.reason)
  for (const t of res.unsupportedTechniques || []) console.log('unsupported: ' + t.id + ' — ' + t.reason)
  for (const w of res.warnings || []) console.log('warning    : ' + w)
  for (const e of res.errors || []) console.log('error      : ' + e)
}

function cmdFind(flags) {
  const { loaded, selection, source } = resolveStateAndSelection(flags, flags.text || '')
  const res = findAllTechniques(loaded.state, commonOptions(flags))
  if (flags.json) return emitJson({ ok: true, source, stateId: loaded.stateId || loaded.state.stateId || null, selection, ...res }, flags)
  if (!res.matched) { console.log('未发现已实现检测器的技巧。' + (res.reason ? ' ' + res.reason : '')); return }
  console.log(`发现 ${res.techniques.length} 类可用技巧：`)
  for (const t of res.techniques) {
    console.log(`\n${t.zh} / ${t.en} [${t.id}] ×${t.count}${t.placements.length ? ' → 填 ' + t.placements.map((p) => p.cell + '=' + p.digit).join(',') : ''}${t.eliminations.length ? ' → 排除 ' + t.eliminations.map((e) => e.cell + '≠' + e.digit).join(',') : ''}`)
    if (t.matches && t.matches[0]) console.log('  ' + t.matches[0].explanation)
  }
  for (const w of res.warnings || []) console.log('warning: ' + w)
}

/* -------------------------------------------------------------------- main */

function main() {
  let parsed
  try { parsed = parseArgs(process.argv.slice(2)) } catch (err) {
    process.stderr.write('ERR: ' + err.message + '\n\n' + usage()); process.exit(2)
  }
  const { _, flags } = parsed
  const cmd = _[0] || 'help'
  const rest = _.slice(1)
  if (flags.help || cmd === 'help' || cmd === '--help') { process.stdout.write(usage()); return }
  try {
    switch (cmd) {
      case 'list': cmdList(flags, rest); break
      case 'show': cmdShow(flags, rest); break
      case 'resolve': cmdResolve(flags, rest); break
      case 'detect': cmdDetect(flags, rest); break
      case 'match': case 'fast': cmdMatch(flags, rest); break
      case 'find': cmdFind(flags, rest); break
      default: throw new UsageError('unknown command: ' + cmd)
    }
  } catch (err) {
    if (err instanceof UsageError) { process.stderr.write('ERR: ' + err.message + '\n\n' + usage()); process.exit(2) }
    die(err && err.message ? err.message : String(err), flags, 1)
  }
}

main()
