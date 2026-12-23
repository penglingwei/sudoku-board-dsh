#!/usr/bin/env node
/**
 * sudoku-board interaction performance benchmark + budgets (P0 baseline).
 *
 * Measures the CURRENT client.js on the same real-browser harness as ui-check:
 *   - autoSinglePlan       pure Node microbenchmark (0-fill 57-candidate case + full-marked cascades)
 *   - boardScale           SVG element counts + serialized size for 4 crafted mid-game/annotated boards
 *   - interactions         click → React commit tick / frame / draft writes / mutations for
 *                          click-filled, click-empty, candidate toggle, fill digit, 全标候选, 撤销
 *                          under an 18-step and a 500-step history draft
 *   - rebuild              SVG mutation/replacement evidence for selection click / highlight switch /
 *                          tool switch (static base + placed digits must stay untouched)
 *   - draft                18 / 24 / 500-step draft payload KB, JSON.stringify ms, localStorage.setItem ms
 *   - sidebar              8s visible vs 8s hidden (document.hidden + pane display:none) GET/POST/longtask
 *                          + pure selection-click vs edit POSTs
 *
 * Usage:
 *   node ui-check/perf.mjs [--json] [--no-enforce] [--client <path>] [--out <file>]
 *                          [--samples <n>] [--only <sections>] [--chrome <path>] [--keep]
 *
 * The baseline snapshot used for the P0 before/after table is /tmp/sudoku-baseline-plugin
 * (sha256 86c8149f…); --client lets P1.1/P1.2/P1.3 compare a working tree / branch.
 *
 * Exit codes: 0 all budgets met; 1 over-budget (unless --no-enforce) or a runtime error;
 * 2 bad CLI arguments. Budgets encode the P1 acceptance targets (#1–#5); the P0 baseline is
 * expected to violate several of them until P1 lands. No new dependencies; deps/Chrome are
 * reused from ~/.cache/sudoku-board-ui and the system Chrome. Only temp dirs + the harness
 * fetch/localStorage stubs are touched (never ~/.dsh/state).
 */
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import crypto from 'node:crypto'
import vm from 'node:vm'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { Readable } from 'node:stream'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const PLUGIN_ROOT = path.resolve(__dirname, '..')
const WORKSPACE_ROOT = path.resolve(PLUGIN_ROOT, '..', '..', '..')
const DEFAULT_CLIENT = path.join(PLUGIN_ROOT, 'client.js')
const DEFAULT_HOST_DIR = PLUGIN_ROOT
const UI_DIR = __dirname
const BASELINE_CLIENT_SHA256 = '86c8149fd2feca811bfffb214b41efed0fa697641d628cbc5e0f53c8b8080a14'
const DEFAULT_SAMPLES = 7
const DRAFT_ITERATIONS = 9
const AUTO1_ITERATIONS = 15
const FULL_PAYLOAD_BYTES = 1024 // >=1KB = full-board snapshot/draft; a small selection-sync payload stays well under it
const SIDEBAR_ACTIVE_KEY = 'sudoku-board:sidebar-active'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const round2 = (n) => Math.round(Number(n) * 100) / 100

/* ------------------------------------------------------------------- args */

function usage() {
  return [
    'Usage: node dsh/plugins/sudoku-board/ui-check/perf.mjs [options]',
    '',
    'Options:',
    '  --client <file>     client.js to benchmark. Default: ../client.js (this plugin); with --host-dir it follows the host dir unless given.',
    '  --host-dir <dir>    Plugin dir for the Node-side p3 Host run (index.js + lib/ + seed/ + client.js). Default: this plugin.',
    '  --plugin <dir>      Shorthand for --host-dir <dir> (and --client <dir>/client.js when --client is omitted).',
    '  --json              Print one machine-readable JSON report on stdout (no human summary).',
    '  --out <file>        Also write the JSON report to <file> (works with/without --json).',
    '  --samples <n>       Interaction samples per action (>=6, default ' + DEFAULT_SAMPLES + ').',
    '  --no-enforce        Never exit non-zero because of over-budget metrics (still exits on errors).',
    '  --only <list>       Debug: comma list of auto1,scale,interactions,rebuild,draft,sidebar,p2,p3. Default: all.',
    '  --chrome <path>     Chrome/Chromium binary override (also CHROME_PATH).',
    '  --keep              Keep the temp harness dir + Chrome profile and print their paths.',
    '  --help, -h          Show this help.',
    '',
    'Budgets live in BUDGETS inside this file (documented in ui-check/README.md). A P0 baseline',
    'is expected to fail P1/P2/P3-target budgets; run with --no-enforce to capture it.',
    'P2/P3 baseline: --plugin /tmp/sb-work/p23-baseline-plugin --only p2,p3 --json --out <file> --no-enforce',
  ].join('\n')
}

function parseArgs(argv) {
  const opts = {
    client: DEFAULT_CLIENT, clientExplicit: false, hostDir: DEFAULT_HOST_DIR, json: false, out: null,
    samples: DEFAULT_SAMPLES, enforce: true, only: null, chrome: null, keep: false, help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = () => {
      if (i + 1 >= argv.length) throw new Error('missing value for ' + arg)
      i += 1
      return argv[i]
    }
    if (arg === '--client') { opts.client = path.resolve(next()); opts.clientExplicit = true }
    else if (arg === '--host-dir' || arg === '--plugin') opts.hostDir = path.resolve(next())
    else if (arg === '--json') opts.json = true
    else if (arg === '--out') opts.out = path.resolve(next())
    else if (arg === '--samples') {
      const n = Number(next())
      if (!Number.isFinite(n) || n < 6 || n > 50) throw new Error('--samples must be 6..50, got ' + JSON.stringify(arg))
      opts.samples = Math.round(n)
    } else if (arg === '--no-enforce') opts.enforce = false
    else if (arg === '--only') {
      const list = next().split(',').map((s) => s.trim()).filter(Boolean)
      const valid = ['auto1', 'scale', 'interactions', 'rebuild', 'draft', 'sidebar', 'p2', 'p3']
      for (const s of list) if (!valid.includes(s)) throw new Error('--only: unknown section ' + JSON.stringify(s) + ' (valid: ' + valid.join(', ') + ')')
      opts.only = list
    } else if (arg === '--chrome') opts.chrome = next()
    else if (arg === '--keep') opts.keep = true
    else if (arg === '--help' || arg === '-h') opts.help = true
    else throw new Error('unknown option ' + JSON.stringify(arg))
  }
  // P2/P3 baseline convenience: pointing at another plugin dir implies its client.js too
  // unless --client was given explicitly.
  if (!opts.clientExplicit && opts.hostDir !== DEFAULT_HOST_DIR) opts.client = path.join(opts.hostDir, 'client.js')
  return opts
}

/* ------------------------------------------------------ target client in vm */

/**
 * Load the target client.js in a Node vm the same way test/classic.test.mjs does.
 * Returns { T, sha256, bytes, path } where T = client.__test (pure helpers).
 */
function loadTargetClient(clientPath) {
  if (!fs.existsSync(clientPath)) throw new Error('client not found: ' + clientPath)
  const source = fs.readFileSync(clientPath, 'utf8')
  const sha256 = crypto.createHash('sha256').update(source, 'utf8').digest('hex')
  let definition = null
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load(def) { definition = def } } },
    console,
  }, { filename: clientPath })
  if (!definition || typeof definition.factory !== 'function') throw new Error('client.js did not register via window.__ModuleLoader__')
  const mod = definition.factory((name) => {
    if (name === 'react') return { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
    if (name === 'react-dom') return { createPortal: (children) => children }
    throw new Error('unexpected require: ' + name)
  })
  if (!mod || !mod.__test) throw new Error('client.js did not expose __test helpers')
  return { T: mod.__test, sha256, bytes: Buffer.byteLength(source, 'utf8'), path: clientPath }
}

/* ------------------------------------------------------- shared state builders */

/**
 * Replica of the client's private `historyStateOf(editor)` (not exported by __test):
 * the exact per-node state shape persisted in draft.history.entries[].state.
 * Kept in sync with client.js historyStateOf; used only to seed realistic drafts.
 */
function historyStateOf(e) {
  const candidates = {}
  for (const cell of Object.keys(e.candidates || {})) {
    const list = e.candidates[cell]
    if (Array.isArray(list) && list.length > 0) candidates[cell] = list.slice()
  }
  return {
    values: Object.assign({}, e.values || {}),
    fresh: Object.assign({}, e.fresh || {}),
    candidates,
    fills: Array.isArray(e.fills) ? e.fills.slice() : new Array(81).fill(''),
    borders: Array.isArray(e.borders) ? e.borders.slice() : [],
    givens: Object.assign({}, e.givens || {}),
    variant: e.variant || '',
    links: JSON.parse(JSON.stringify(e.links || [])),
    candColors: JSON.parse(JSON.stringify(e.candColors || {})),
    twoNets: JSON.parse(JSON.stringify(e.twoNets || {})),
    als: JSON.parse(JSON.stringify(e.als || [])),
    assumptions: JSON.parse(JSON.stringify(e.assumptions || [])),
  }
}

const COLOR_CYCLE = ['blue', 'magenta', 'green', 'orange', 'yellow', 'red', 'purple', 'grey', 'lime']
// Mefr solution (computed offline by backtracking from reference/Mefr.json givens; the
// reference carries no solution). Only used to pick 19 legal user fills for the mid-game
// display/candidate fixture — never revealed in hints or the report.
const MEFR_SOLUTION = '598673142421598736367142958759231684143786295286954317814327569675819423932465871'

/**
 * Realistic mid-game fixture on real seed/Mefr.json:
 *   42/81 filled (23 givens + 19 user fills, row-major solution cells) · 39 empty cells
 *   full legal candidates in every empty cell (autoCandidatesEditor) · 33 candidate colours.
 * Same 42/39/33 shape as the P0 issue #1 evidence table.
 */
function buildMidGame(T) {
  const seed = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'seed', 'Mefr.json'), 'utf8'))
  const givens = seed.givens
  const filled = { ...givens }
  let added = 0
  for (let i = 0; i < 81 && added < 19; i += 1) {
    const cell = 'r' + (Math.floor(i / 9) + 1) + 'c' + ((i % 9) + 1)
    if (givens[cell] !== undefined) continue
    filled[cell] = Number(MEFR_SOLUTION[i])
    added += 1
  }
  let ed = T.createEditorState(T.parseSpec(JSON.stringify(seed)))
  for (const [cell, digit] of Object.entries(filled)) {
    if (givens[cell] !== undefined) continue
    ed = T.applyEditorAction(ed, { type: 'fill', cell, digit })
  }
  const full = T.autoCandidatesEditor(ed)
  ed = full.editor || full
  // 33 candidate colour boxes: first 33 candidate placements in row-major cell/digit order.
  const cells = Object.keys(ed.candidates).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  let colored = 0
  for (const cell of cells) {
    for (const digit of ed.candidates[cell]) {
      if (colored >= 33) break
      if (!ed.candColors[cell]) ed.candColors[cell] = {}
      ed.candColors[cell][String(digit)] = COLOR_CYCLE[colored % COLOR_CYCLE.length]
      colored += 1
    }
    if (colored >= 33) break
  }
  const card = { ...seed, values: filled, candidates: ed.candidates, candColors: ed.candColors }
  const model = T.parseSpec(JSON.stringify(card))
  // Normalize the editor through the client so the fixture is exactly what a load produces.
  let normalized = T.createEditorState(model)
  if (model.candColors && Object.keys(model.candColors).length) normalized = { ...normalized, candColors: JSON.parse(JSON.stringify(model.candColors)) }
  if (model.twoNets) normalized = { ...normalized, twoNets: JSON.parse(JSON.stringify(model.twoNets)) }
  normalized = { ...normalized, links: (model.links || []).map((l) => JSON.parse(JSON.stringify(l))) }
  const emptyCells = []
  for (let i = 0; i < 81; i += 1) {
    const cell = 'r' + (Math.floor(i / 9) + 1) + 'c' + ((i % 9) + 1)
    if (filled[cell] === undefined) emptyCells.push(cell)
  }
  const userFilled = Object.keys(filled).filter((c) => givens[c] === undefined).sort()
  return { seed, filled, card, stateId: model.state.stateId, editor: normalized, emptyCells, userFilled }
}

/**
 * Build a draft payload (v2) with `steps` history entries on the mid-game editor.
 * Edits are deterministic candidate remove/add pairs so the final board stays near the
 * full-candidate mid-game state; entry[0] = 开始, entry states = historyStateOf(editor).
 * Measured sizes on the P0 baseline: 18 steps ≈ 40 KB, 24 ≈ 53 KB, 500 ≈ 1,055 KB.
 */
function buildDraft(T, mid, steps) {
  const cells = Object.keys(mid.editor.candidates).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const entries = [{ label: '开始', kind: 'start', state: historyStateOf(mid.editor) }]
  let ed = mid.editor
  for (let s = 0; s < steps - 1; s += 1) {
    const cell = cells[Math.floor(s / 2) % cells.length]
    const digit = (mid.editor.candidates[cell] || [1])[0]
    const removing = s % 2 === 0
    ed = T.applyEditorAction(ed, { type: 'candidate', cell, digit, on: !removing })
    entries.push({ label: '候选 ' + (removing ? '−' : '+') + digit + ' ' + cell, kind: 'edit', state: historyStateOf(ed) })
  }
  const history = { entries, current: entries.length - 1 }
  let payload = null
  let format = 'v2'
  // P1.2+ exports T.buildDraftPayload(baseStateId, editor, history) and persists a v3 delta-chain
  // history; when present we measure the CLIENT's real format (the baseline client has no such
  // export, so the P0 baseline snaps to the exact saveDraft v2 shape replicated above).
  if (typeof T.buildDraftPayload === 'function') {
    const built = T.buildDraftPayload(mid.stateId, ed, history)
    payload = built && built.payload && typeof built.payload === 'object' ? built.payload : built
    if (payload && typeof payload === 'object') format = 'v' + (payload.v !== undefined ? payload.v : 3)
  }
  if (!payload || typeof payload !== 'object') {
    payload = { v: 2, base: mid.stateId, editor: ed, savedAt: 1766500000000, history }
    format = 'v2'
  }
  const raw = JSON.stringify(payload)
  return { payload, raw, entries: entries.length, format }
}

/* --------------------------------------------------- autoSinglePlan Node bench */

function mkEditor(values, candidates, extra) {
  return Object.assign({
    variant: 'classic', values, candidates, fresh: {}, fills: new Array(81).fill(''), borders: [],
    givens: {}, candColors: {}, links: [], twoNets: {}, als: [], assumptions: [],
  }, extra || {})
}

/** 57 candidate cells / 0 fills: 24 givens (3–9), every empty cell candidates [1,2]. */
function zeroFillEditor57() {
  const values = {}
  const rows = { 0: [0, 3, 6], 1: [0, 3, 6], 2: [0, 3, 6], 3: [1, 4, 7], 4: [1, 4, 7], 5: [1, 4, 7], 6: [2, 5, 8], 7: [2, 5, 8] }
  for (const r of Object.keys(rows).map(Number)) for (const c of rows[r]) values['r' + (r + 1) + 'c' + (c + 1)] = ((r * 3 + c) % 7) + 3
  const candidates = {}
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const cell = 'r' + (r + 1) + 'c' + (c + 1)
    if (values[cell] === undefined) candidates[cell] = [1, 2]
  }
  return mkEditor(values, candidates)
}

/** Full-marked classic puzzle from reference/<id>.json (Nx23/Nx24/Nx25/Nx32). */
function fullMarkedEditor(T, id) {
  const refPath = path.join(PLUGIN_ROOT, 'reference', id + '.json')
  if (!fs.existsSync(refPath)) throw new Error('missing reference fixture ' + refPath)
  const raw = JSON.parse(fs.readFileSync(refPath, 'utf8'))
  const spec = T.parseSpec(JSON.stringify({ id: raw.id, variant: raw.variant, title: raw.title, givens: raw.givens }))
  const full = T.autoCandidatesEditor(T.createEditorState(spec)).editor
  return { full, givenCount: Object.keys(raw.givens).length }
}

function statsMs(values) {
  const list = values.slice().sort((a, b) => a - b)
  const n = list.length
  const median = n % 2 ? list[(n - 1) / 2] : (list[n / 2 - 1] + list[n / 2]) / 2
  const p90 = list[Math.min(n - 1, Math.ceil(n * 0.9) - 1)]
  const mean = list.reduce((s, v) => s + v, 0) / n
  return { n, median: round2(median), p90: round2(p90), min: round2(list[0]), max: round2(list[n - 1]), mean: round2(mean) }
}

function runAutoSinglePlanBench(T, iterations) {
  const cases = {}
  const defs = [
    { key: 'zeroFill57', title: '57 candidate cells, 0 fills (24 givens 3–9, empty cells [1,2])', expected: { fills: 0, hidden: 0, skipped: 0, candidateCells: 57 }, make: () => zeroFillEditor57() },
    { key: 'nx25Full', title: 'Nx25 全标候选 cascade', expected: { fills: 18, hidden: 12, skipped: 0, candidateCells: 57 }, make: () => fullMarkedEditor(T, 'Nx25').full },
    { key: 'nx24Full', title: 'Nx24 全标候选 cascade', expected: { fills: 11, hidden: 9, skipped: 0, candidateCells: 56 }, make: () => fullMarkedEditor(T, 'Nx24').full },
    { key: 'nx32Full', title: 'Nx32 全标候选 cascade', expected: { fills: 20, hidden: 13, skipped: 0, candidateCells: 58 }, make: () => fullMarkedEditor(T, 'Nx32').full },
    { key: 'nx23Full', title: 'Nx23 全标候选 cascade (3 hidden)', expected: { fills: 3, hidden: 3, skipped: 0, candidateCells: 57 }, make: () => fullMarkedEditor(T, 'Nx23').full },
  ]
  for (const def of defs) {
    const ed = def.make()
    const plan = T.autoSinglePlan(ed)
    const actual = {
      fills: plan.filled.length,
      hidden: plan.filled.filter((f) => f.kind === 'hidden').length,
      skipped: plan.skipped.length,
      candidateCells: Object.keys(ed.candidates || {}).length,
      valuesAfter: Object.keys(plan.editor.values || {}).length,
    }
    const correct = ['fills', 'hidden', 'skipped', 'candidateCells'].every((k) => actual[k] === def.expected[k])
    // Warmup then measured iterations (independent runs; autoSinglePlan does not mutate input).
    for (let i = 0; i < 3; i += 1) T.autoSinglePlan(ed)
    const samplesMs = []
    let stableOk = false
    let stableRef = false
    for (let i = 0; i < iterations; i += 1) {
      const t0 = process.hrtime.bigint()
      const p = T.autoSinglePlan(ed)
      const t1 = process.hrtime.bigint()
      samplesMs.push(Number(t1 - t0) / 1e6)
      if (i === 0) {
        // Idempotence: a second run on the resulting editor must fill nothing more.
        const stable = T.autoSinglePlan(p.editor)
        stableOk = stable.filled.length === 0
        stableRef = stable.editor === p.editor
      }
    }
    const st = statsMs(samplesMs)
    cases[def.key] = {
      title: def.title, expected: def.expected, actual, correct,
      stable: stableOk && stableRef,
      medianMs: st.median, p90Ms: st.p90, minMs: st.min, maxMs: st.max, meanMs: st.mean,
      iterations, samplesMs: samplesMs.map((v) => round2(v)),
    }
  }
  return { ...cases, iterations }
}

/* ----------------------------------------------------------- board-scale fixtures */

/** Build the 4 board-scale card specs from seed/Mefr.json + candidate helpers. */
function buildScaleFixtures(T, mid) {
  const seed = mid.seed
  // fresh Mefr 全标候选 (23 givens, 58 empty cells, 224 candidates)
  const freshBase = T.createEditorState(T.parseSpec(JSON.stringify(seed)))
  const freshFull = T.autoCandidatesEditor(freshBase).editor
  const freshCard = { ...seed, candidates: freshFull.candidates }
  const freshModel = T.parseSpec(JSON.stringify(freshCard))
  const freshEd = T.createEditorState(freshModel)

  // fullAnnotated: 30 candColors + 12 valid links + 2 twoNets on the fresh full-marked board.
  const cells = Object.keys(freshEd.candidates).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const candColors = {}
  let colored = 0
  for (const cell of cells) {
    for (const digit of freshEd.candidates[cell]) {
      if (colored >= 30) break
      if (!candColors[cell]) candColors[cell] = {}
      candColors[cell][String(digit)] = COLOR_CYCLE[colored % COLOR_CYCLE.length]
      colored += 1
    }
    if (colored >= 30) break
  }
  // 12 valid links using the client's own relation rules (strong preferred, else weak):
  //  - bivalue cells (two candidates) → strong same-cell link
  //  - same-digit conjugate pairs (exactly 2 candidate positions in a row/col/box) → strong link
  //  - else two same-digit peers → weak link
  let ed = { ...freshEd, candColors: JSON.parse(JSON.stringify(candColors)), links: [] }
  const model = freshModel
  const links = []
  const tryLink = (from, to) => {
    if (links.length >= 12) return
    const res = T.addEditorLink(ed, model, from, to, 'auto')
    if (res && res.editor) { ed = res.editor; links.push(res.link) }
  }
  // bivalue cells first
  for (const cell of cells) {
    if (links.length >= 12) break
    const ds = freshEd.candidates[cell] || []
    if (ds.length === 2) tryLink({ cell, digit: ds[0] }, { cell, digit: ds[1] })
  }
  // conjugate pairs: same digit appears in exactly 2 candidate cells of a row/column/3×3 box
  const units = []
  for (let r = 0; r < 9; r += 1) units.push(Array.from({ length: 9 }, (_, c) => 'r' + (r + 1) + 'c' + (c + 1)))
  for (let c = 0; c < 9; c += 1) units.push(Array.from({ length: 9 }, (_, r) => 'r' + (r + 1) + 'c' + (c + 1)))
  for (let b = 0; b < 9; b += 1) {
    const br = Math.floor(b / 3) * 3
    const bc = (b % 3) * 3
    units.push(Array.from({ length: 9 }, (_, i) => 'r' + (br + Math.floor(i / 3) + 1) + 'c' + (bc + (i % 3) + 1)))
  }
  for (const unit of units) {
    for (let d = 1; d <= 9; d += 1) {
      if (links.length >= 12) break
      const hits = unit.filter((cell) => (freshEd.candidates[cell] || []).indexOf(d) >= 0)
      if (hits.length === 2) tryLink({ cell: hits[0], digit: d }, { cell: hits[1], digit: d })
    }
  }
  // fallback weak links between same-digit peers
  if (links.length < 12) {
    for (let d = 1; d <= 9; d += 1) {
      const hits = cells.filter((cell) => (freshEd.candidates[cell] || []).indexOf(d) >= 0)
      for (let i = 0; i < hits.length && links.length < 12; i += 1) {
        for (let j = i + 1; j < hits.length && links.length < 12; j += 1) {
          if (links.length >= 12) break
          // only try when same row/col/box (otherwise addEditorLink rejects)
          const a = hits[i]; const b = hits[j]
          const sameUnit = (a[1] === b[1] || a[3] === b[3] || (Math.floor((+a[1] - 1) / 3) === Math.floor((+b[1] - 1) / 3) && Math.floor((+a[3] - 1) / 3) === Math.floor((+b[3] - 1) / 3)))
          if (sameUnit) tryLink({ cell: a, digit: d }, { cell: b, digit: d })
        }
      }
    }
  }
  // twoNets: two presets starting on candidates that are part of a strong component.
  const twoNets = {}
  const starts = []
  for (const link of links) {
    if (link.kind === 'strong') { starts.push(link.from.cell + ':' + link.from.digit); starts.push(link.to.cell + ':' + link.to.digit) }
  }
  const uniqStarts = Array.from(new Set(starts))
  if (uniqStarts[0]) twoNets['blue-orange'] = uniqStarts[0]
  if (uniqStarts[Math.min(2, uniqStarts.length - 1)] && uniqStarts[Math.min(2, uniqStarts.length - 1)] !== uniqStarts[0]) twoNets['green-magenta'] = uniqStarts[Math.min(2, uniqStarts.length - 1)]
  else if (uniqStarts[1]) twoNets['green-magenta'] = uniqStarts[1]
  const annotatedCard = { ...freshCard, candColors, links: ed.links, twoNets }
  // validate by parsing
  const annModel = T.parseSpec(JSON.stringify(annotatedCard))
  const annEd = T.createEditorState(annModel)
  const fixtureCheck = {
    links: (annEd.links || []).length,
    strongLinks: (annEd.links || []).filter((l) => l.kind === 'strong').length,
    candColors: Object.values(annEd.candColors || {}).reduce((s, o) => s + Object.keys(o).length, 0),
    twoNets: Object.keys(annEd.twoNets || {}).length,
  }
  return { cards: { midGame: mid.card, fullMarked: freshCard, fullAnnotated: annotatedCard }, fixtureCheck }
}

/* -------------------------------------------------------------- budgets (P0/P1) */

/**
 * Budgets encode the P1 acceptance targets from issues #1–#5 (max-direction; 0 = must be 0).
 * The P0 baseline is expected to violate some of them until P1.1/P1.2/P1.3 land. Timing
 * budgets use medians with headroom; structural counts (GET/POST/writes/KB/nodes) are exact.
 * `unit` is 'ms' | 'KB' | 'count' | 'elements'. `issue` cites the source acceptance line.
 */
const BUDGETS = [
  // ---- autoSinglePlan (issue #3 P1.1) ----
  { metric: 'autoSinglePlan.zeroFill57.medianMs', max: 1, unit: 'ms', issue: '#3', note: '57 candidate cells / 0 fills ≤1ms (median of ' + AUTO1_ITERATIONS + ' Node runs)' },
  { metric: 'autoSinglePlan.nx25Full.medianMs', max: 3, unit: 'ms', issue: '#3', note: 'full-marked 18-fill cascade ≤3ms' },
  { metric: 'autoSinglePlan.nx24Full.medianMs', max: 3, unit: 'ms', issue: '#3', note: 'full-marked 11-fill cascade ≤3ms' },
  { metric: 'autoSinglePlan.nx32Full.medianMs', max: 3, unit: 'ms', issue: '#3', note: 'full-marked 20-fill cascade ≤3ms' },
  { metric: 'autoSinglePlan.nx23Full.medianMs', max: 3, unit: 'ms', issue: '#3', note: 'full-marked 3 hidden-single cascade ≤3ms (same full-board scan as the 18–20 cases)' },

  // ---- board scale: non-regression caps (P1.3 must not grow the element tree) ----
  { metric: 'boardScale.midGame.svgElements', max: 650, unit: 'elements', issue: '#5', note: '42/81 + 39 candidate cells + 33 candColors at rest: non-regression cap (P0 ≈ 404)' },
  { metric: 'boardScale.fullMarked.svgElements', max: 650, unit: 'elements', issue: '#5', note: '全标候选 fresh Mefr (58 cells / 224 candidates) at rest: non-regression cap (P0 ≈ 580)' },
  { metric: 'boardScale.hitLayer.svgElements', max: 900, unit: 'elements', issue: '#5', note: 'full-marked + candidate hit layer (链 mode): non-regression cap (P0 ≈ 805)' },
  { metric: 'boardScale.fullAnnotated.svgElements', max: 1150, unit: 'elements', issue: '#5', note: 'hit layer + 30 candColors + 12 links + twoNets + highlight: non-regression cap (P0 ≈ 1000)' },

  // ---- interactions: click → React commit tick ----
  // Issue #5 target: 18-step ≤5ms, 500-step ≤10ms (median, excluding draft/network). Budgets add
  // ~1–2ms headroom for shared-machine noise: 6ms / 12ms. Two views of the same click:
  //   tickMs    = click → React commit + click-path effects settled (includes any draft write
  //               until P1.2 moves it off the click path; MutationObserver batch time)
  //   netTickMs = click → React commit, excluding the draft JSON.stringify + localStorage write
  //               (big-stringify start; equals tickMs when there is no draft serialization)
  // Baseline `tickMs` exceeds 6/12 (draft v2 write on the click path); after P1.2/P1.3 both views
  // are ~2–8ms. Baseline netTickMs is 2–7ms (18-step; candidateToggle/undo/fill hover around 5ms).
  { metric: 'interactions.history18.clickFilledCell.tickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'click filled cell (highlight) tick, 18-step ≤6ms (target 5 + 1ms noise headroom)' },
  { metric: 'interactions.history18.clickEmptyCell.tickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'click empty cell (selection) tick, 18-step ≤6ms' },
  { metric: 'interactions.history18.candidateToggle.tickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'candidate toggle tick, 18-step ≤6ms' },
  { metric: 'interactions.history18.fillDigit.tickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'fill digit tick, 18-step ≤6ms' },
  { metric: 'interactions.history18.autoCandidates.tickMs.median', max: 6, unit: 'ms', issue: '#5', note: '全标候选 tick, 18-step ≤6ms' },
  { metric: 'interactions.history18.undo.tickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'unified 撤销 tick, 18-step ≤6ms' },
  { metric: 'interactions.history500.clickFilledCell.tickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'click filled cell tick, 500-step ≤12ms (target 10 + 2ms noise headroom)' },
  { metric: 'interactions.history500.clickEmptyCell.tickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'click empty cell tick, 500-step ≤12ms' },
  { metric: 'interactions.history500.candidateToggle.tickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'candidate toggle tick, 500-step ≤12ms' },
  { metric: 'interactions.history500.fillDigit.tickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'fill digit tick, 500-step ≤12ms' },
  { metric: 'interactions.history500.autoCandidates.tickMs.median', max: 12, unit: 'ms', issue: '#5', note: '全标候选 tick, 500-step ≤12ms' },
  { metric: 'interactions.history500.undo.tickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'unified 撤销 tick, 500-step ≤12ms' },
  { metric: 'interactions.history18.clickFilledCell.netTickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 18-step ≤6ms (target 5 + 1ms headroom)' },
  { metric: 'interactions.history18.clickEmptyCell.netTickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 18-step ≤6ms' },
  { metric: 'interactions.history18.candidateToggle.netTickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 18-step ≤6ms' },
  { metric: 'interactions.history18.fillDigit.netTickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 18-step ≤6ms' },
  { metric: 'interactions.history18.autoCandidates.netTickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 18-step ≤6ms' },
  { metric: 'interactions.history18.undo.netTickMs.median', max: 6, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 18-step ≤6ms' },
  { metric: 'interactions.history500.clickFilledCell.netTickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 500-step ≤12ms (target 10 + 2ms headroom)' },
  { metric: 'interactions.history500.clickEmptyCell.netTickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 500-step ≤12ms' },
  { metric: 'interactions.history500.candidateToggle.netTickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 500-step ≤12ms' },
  { metric: 'interactions.history500.fillDigit.netTickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 500-step ≤12ms' },
  { metric: 'interactions.history500.autoCandidates.netTickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 500-step ≤12ms' },
  { metric: 'interactions.history500.undo.netTickMs.median', max: 12, unit: 'ms', issue: '#5', note: 'click→commit excluding draft serialization, 500-step ≤12ms' },
  // selection clicks must not rewrite the full draft (issue #4 P1.2 / #5)
  { metric: 'interactions.history18.clickEmptyCell.fullDraftWrites.max', max: 0, unit: 'count', issue: '#4', note: 'pure selection click writes 0 full draft payloads (18-step history)' },
  { metric: 'interactions.history500.clickEmptyCell.fullDraftWrites.max', max: 0, unit: 'count', issue: '#4', note: 'pure selection click writes 0 full draft payloads (500-step history)' },
  { metric: 'interactions.history18.clickFilledCell.fullDraftWrites.max', max: 0, unit: 'count', issue: '#4', note: 'filled-cell click (selection+highlight only) writes 0 full draft payloads (18-step)' },
  { metric: 'interactions.history500.clickFilledCell.fullDraftWrites.max', max: 0, unit: 'count', issue: '#4', note: 'filled-cell click writes 0 full draft payloads (500-step)' },
  // static base + placed digits untouched while selecting / highlighting (issue #5 P1.3)
  { metric: 'interactions.history18.clickEmptyCell.baseMutations.max', max: 0, unit: 'count', issue: '#5', note: 'selection click must not mutate cells/grid/placed digits' },
  { metric: 'interactions.history500.clickEmptyCell.baseMutations.max', max: 0, unit: 'count', issue: '#5', note: 'selection click must not mutate cells/grid/placed digits (500-step)' },
  { metric: 'interactions.history18.clickFilledCell.baseMutations.max', max: 0, unit: 'count', issue: '#5', note: 'highlight switch must not mutate cells/grid/placed digits' },
  { metric: 'interactions.history500.clickFilledCell.baseMutations.max', max: 0, unit: 'count', issue: '#5', note: 'highlight switch must not mutate cells/grid/placed digits (500-step)' },
  // dedicated selection-click side-effect probe (600ms window, catches debounced full POSTs)
  { metric: 'interactions.sideEffects.history18.selectionClick.fullDraftWrites', max: 0, unit: 'count', issue: '#4', note: 'pure selection click: 0 full draft writes in the 650ms window' },
  { metric: 'interactions.sideEffects.history500.selectionClick.fullDraftWrites', max: 0, unit: 'count', issue: '#4', note: 'pure selection click: 0 full draft writes in the 650ms window (500-step)' },
  { metric: 'interactions.sideEffects.history18.selectionClick.fullPosts', max: 0, unit: 'count', issue: '#4', note: 'pure selection click: 0 full-board /live or /sidebar POSTs (payload ≥1KB) in the 650ms window' },
  { metric: 'interactions.sideEffects.history500.selectionClick.fullPosts', max: 0, unit: 'count', issue: '#4', note: 'pure selection click: 0 full-board POSTs (payload ≥1KB) in the 650ms window (500-step)' },

  // ---- rebuild evidence: static base / placed digits / candidate glyph nodes untouched ----
  { metric: 'rebuild.selectionClick.baseMutations.max', max: 0, unit: 'count', issue: '#5', note: 'selection click: 0 mutations on [data-cell]/grid lines/placed digits' },
  { metric: 'rebuild.selectionClick.replacedBase.max', max: 0, unit: 'count', issue: '#5', note: 'selection click: 0 base DOM nodes unmounted/replaced' },
  { metric: 'rebuild.selectionClick.replacedDigit.max', max: 0, unit: 'count', issue: '#5', note: 'selection click: 0 candidate glyph nodes unmounted/replaced' },
  { metric: 'rebuild.selectionClick.candidateGlyphMutations.max', max: 0, unit: 'count', issue: '#5', note: 'selection click: 0 candidate glyph mutations' },
  { metric: 'rebuild.selectionClick.svgMutations.max', max: 12, unit: 'count', issue: '#5', note: 'selection click changes only the selection overlay (P0 baseline 2 records; cap 12)' },
  { metric: 'rebuild.highlightSwitch.baseMutations.max', max: 0, unit: 'count', issue: '#5', note: 'highlight switch: 0 mutations on [data-cell]/grid lines/placed digits' },
  { metric: 'rebuild.highlightSwitch.replacedBase.max', max: 0, unit: 'count', issue: '#5', note: 'highlight switch: 0 base DOM nodes unmounted/replaced' },
  { metric: 'rebuild.highlightSwitch.replacedDigit.max', max: 0, unit: 'count', issue: '#5', note: 'highlight switch: 0 candidate glyph nodes unmounted/replaced' },
  { metric: 'rebuild.toolSwitchBasic.baseMutations.max', max: 0, unit: 'count', issue: '#5', note: 'tool switch (highlight→candidate): static base/digits untouched' },
  { metric: 'rebuild.toolSwitchBasic.replacedBase.max', max: 0, unit: 'count', issue: '#5', note: 'tool switch: 0 base nodes replaced' },
  { metric: 'rebuild.toolSwitchToHit.baseMutations.max', max: 0, unit: 'count', issue: '#5', note: 'tool switch to 候选色 (hit layer appears): static base untouched' },
  { metric: 'rebuild.toolSwitchToHit.replacedBase.max', max: 0, unit: 'count', issue: '#5', note: 'tool switch to 候选色: 0 base nodes replaced' },
  { metric: 'rebuild.toolSwitchToHit.replacedDigit.max', max: 0, unit: 'count', issue: '#5', note: 'tool switch to 候选色: 0 candidate glyph nodes replaced' },
  { metric: 'rebuild.toolSwitchToHit.candidateGlyphMutations.max', max: 0, unit: 'count', issue: '#5', note: 'tool switch to 候选色: 0 candidate glyph mutations' },
  { metric: 'rebuild.toolSwitchBack.baseMutations.max', max: 0, unit: 'count', issue: '#5', note: 'tool switch 候选色→highlight: static base untouched' },
  { metric: 'rebuild.toolSwitchBack.replacedBase.max', max: 0, unit: 'count', issue: '#5', note: 'tool switch back: 0 base nodes replaced' },

  // ---- draft size + page-side cost (issue #4 P1.2, issue #1) ----
  { metric: 'draft.steps18.payloadKB', max: 55, unit: 'KB', issue: '#4', note: '18-step draft payload non-regression cap (P0 baseline ≈ 39 KB)' },
  { metric: 'draft.steps24.payloadKB', max: 80, unit: 'KB', issue: '#4', note: '24-step draft payload non-regression cap (P0 baseline ≈ 51 KB)' },
  { metric: 'draft.steps500.payloadKB', max: 300, unit: 'KB', issue: '#4', note: '500-step draft ≤300KB target (P0 baseline ≈ 1,030 KB)' },
  { metric: 'draft.steps500.stringifyMs.median', max: 3, unit: 'ms', issue: '#4', note: '500-step JSON.stringify ≤4ms with a ≤300KB payload (P0 ≈ 5.5ms at 1MB)' },
  { metric: 'draft.steps500.setItemMs.median', max: 4, unit: 'ms', issue: '#4', note: '500-step localStorage.setItem ≤4ms with a ≤300KB payload (P0 ≈ 2–5ms at 1MB)' },

  // ---- sidebar sync / idle (issue #4 P1.2) ----
  { metric: 'sidebar.hidden8s.fetchGets', max: 0, unit: 'count', issue: '#4', note: 'hidden 8s: 0 GET /current-card (both document.hidden + pane display:none)' },
  { metric: 'sidebar.hidden8s.posts', max: 0, unit: 'count', issue: '#4', note: 'hidden 8s: 0 POSTs' },
  { metric: 'sidebar.hidden8s.heartbeatWrites', max: 0, unit: 'count', issue: '#4', note: 'hidden 8s: 0 sidebar-active heartbeat writes' },
  { metric: 'sidebar.hidden8s.longTasks', max: 0, unit: 'count', issue: '#4', note: 'hidden 8s: 0 long tasks (>50ms)' },
  { metric: 'sidebar.visible8s.posts', max: 0, unit: 'count', issue: '#4', note: 'visible 8s with no edits: no full heartbeat POST when state is unchanged (P0 posts 2× at 4s/8s)' },
  { metric: 'sidebar.visible8s.heartbeatWrites', max: 1, unit: 'count', issue: '#4', note: 'visible 8s: heartbeat interval ≥10s → ≤1 sidebar-active write (P0 writes every 1s ≈ 8)' },
  { metric: 'sidebar.visible8s.fetchGets', max: 9, unit: 'count', issue: '#4', note: 'visible 8s polling non-regression cap: ≤9 GETs keeps follow latency ≤2s (1.2s poll)' },
  { metric: 'sidebar.selectionClick.fullPosts', max: 0, unit: 'count', issue: '#4', note: 'sidebar pure selection change: 0 full-board POSTs (payload ≥1KB) in 650ms (P0 posts 1 full snapshot)' },
  { metric: 'sidebar.selectionClick.fullDraftWrites', max: 0, unit: 'count', issue: '#4', note: 'sidebar pure selection change: 0 full draft payload writes' },
  { metric: 'sidebar.edit.fullPosts', max: 2, unit: 'count', issue: '#4', note: 'sidebar edit still syncs within 650ms: 1–2 full POSTs allowed (P0 1)' },
  { metric: 'sidebar.edit.fullDraftWrites', max: 1, unit: 'count', issue: '#4', note: 'sidebar edit persists the draft at most once in the 700ms window' },

  // ---- P2: multi-card / long session, deterministic structural counts (no absolute-ms gates) ----
  { metric: 'p2.styles.styleNodes', max: 1, unit: 'nodes', issue: 'P2', note: '8 chat cards: ONE shared <style data-sb-theme-css> (+ at most 1 pin style) instead of per-card <style> (baseline 8)' },
  { metric: 'p2.styles.themeStyleNodes', max: 1, unit: 'nodes', issue: 'P2', note: '8 chat cards: theme CSS injected once (baseline 8)' },
  { metric: 'p2.styles.pinStyleNodes', max: 1, unit: 'nodes', issue: 'P2', note: 'pin button CSS is not duplicated per card (idle 0; pinned overlay at most 1)' },
  { metric: 'p2.observers.themeObservers', max: 1, unit: 'observers', issue: 'P2', note: '8 chat cards: ONE shared theme MutationObserver (baseline 8; body+html each)' },
  { metric: 'p2.intervals.active', max: 1, unit: 'intervals', issue: 'P2', note: '8 chat cards with sessionId: ONE live heartbeat setInterval total (baseline 8 = one 10s heartbeat per card)' },
  { metric: 'p2.intervals.liveHeartbeat', max: 1, unit: 'intervals', issue: 'P2', note: 'active 10s live-sync heartbeat intervals ≤1 for 8 cards (baseline 8)' },
  { metric: 'p2.listeners.window.scroll', max: 1, unit: 'listeners', issue: 'P2', note: 'scroll (pin scheduler): latest card / shared controller only (baseline 8 = every card)' },
  { metric: 'p2.listeners.window.resize', max: 1, unit: 'listeners', issue: 'P2', note: 'resize (pin scheduler): ≤ latest card set (baseline 8)' },
  { metric: 'p2.listeners.window.orientationchange', max: 1, unit: 'listeners', issue: 'P2', note: 'orientationchange (pin scheduler): ≤ latest card set (baseline 8)' },
  { metric: 'p2.listeners.window.wheel', max: 1, unit: 'listeners', issue: 'P2', note: 'wheel zoom (pin): ≤ latest card / pinned overlay only (baseline 8)' },
  { metric: 'p2.listeners.window.pointerdown', max: 1, unit: 'listeners', issue: 'P2', note: 'window pointerdown (pin pinch gesture): ≤ latest card / pinned only (baseline 8)' },
  { metric: 'p2.listeners.window.pointermove', max: 1, unit: 'listeners', issue: 'P2', note: 'window pointermove (pin pinch gesture): ≤1 (baseline 8)' },
  { metric: 'p2.listeners.window.pointerup', max: 1, unit: 'listeners', issue: 'P2', note: 'window pointerup (pin pinch gesture): ≤1 (baseline 8)' },
  { metric: 'p2.listeners.window.pointercancel', max: 1, unit: 'listeners', issue: 'P2', note: 'window pointercancel (pin pinch gesture): ≤1 (baseline 8)' },
  { metric: 'p2.listeners.window.cardsChanged', max: 2, unit: 'listeners', issue: 'P2', note: 'sudoku-board:cards-changed: pin scheduler + latest-card live sync (baseline 9 = 8 + latest)' },
  { metric: 'p2.listeners.window.sidebarOpenChanged', max: 1, unit: 'listeners', issue: 'P2', note: 'sudoku-board:sidebar-open-changed: pin scheduler on latest / shared only (baseline 8)' },
  { metric: 'p2.idle.keydown.total', max: 0, unit: 'invocations', issue: 'P2', note: 'all 8 cards idle: 20 keydown events must invoke 0 card/window listeners (baseline 8×20=160)' },
  { metric: 'p2.idle.pointerdown.total', max: 0, unit: 'invocations', issue: 'P2', note: 'all 8 cards idle: 20 pointerdown events on non-card area must invoke 0 listeners (baseline 8 doc + 8 window = 16×20=320)' },
  { metric: 'p2.focused.keydown.total', max: 20, unit: 'invocations', issue: 'P2', note: 'one focused card (index 1, non-latest): 20 keydown events invoke exactly the focused card handler 1×20 (baseline 8×20=160)' },
  { metric: 'p2.focused.pointerdown.total', max: 20, unit: 'invocations', issue: 'P2', note: 'one focused card: 20 pointerdown events inside it invoke exactly its handler 1×20 (baseline 16×20=320)' },
  { metric: 'p2.pin.nonLatestListeners', max: 0, unit: 'listeners', issue: 'P2', note: 'pin-related window listeners (scroll/resize/orientationchange/wheel/pointer*/cards-changed/sidebar-open-changed) on non-latest cards = 0 (baseline 70 = 7×10; 8-vs-7 card differential)' },
  { metric: 'p2.unmount.leftoverListeners', max: 0, unit: 'listeners', issue: 'P2', note: 'unmounting all 8 cards removes every wrapped window/document listener (cleanup guard)' },
  { metric: 'p2.unmount.leftoverIntervals', max: 0, unit: 'intervals', issue: 'P2', note: 'unmounting all 8 cards clears every setInterval (cleanup guard)' },
  { metric: 'p2.unmount.leftoverObservers', max: 0, unit: 'observers', issue: 'P2', note: 'unmounting all 8 cards disconnects every MutationObserver (cleanup guard)' },

  // ---- P3: Host sync / conditional GET / write skipping / deferred cleanup / atomic writes ----
  { metric: 'p3.currentCard.fullBytes', max: 2048, unit: 'bytes', issue: 'P3', note: 'GET /current-card full 200 body non-regression cap for the seed current-board card (baseline ≈ 1.5 KB; measured + reported)' },
  { metric: 'p3.currentCard.notModifiedFailures', max: 0, unit: '0/1', issue: 'P3', note: 'conditional GET (If-None-Match / If-Modified-Since) must return 304 with a 0-byte body (baseline: 200 full)' },
  { metric: 'p3.currentCard.sinceBytes', max: 256, unit: 'bytes', issue: 'P3', note: 'GET /current-card?since=<current updatedAt> returns a tiny unchanged body (baseline ignores since → full body)' },
  { metric: 'p3.currentCard.sinceTinyFailures', max: 0, unit: '0/1', issue: 'P3', note: '?since=<current> must be 200, ≤256 B and carry no full card (baseline fails)' },
  { metric: 'p3.currentCard.mismatchFailures', max: 0, unit: '0/1', issue: 'P3', note: 'non-matching validator → full 200 (guards against an always-304 shortcut; baseline passes)' },
  { metric: 'p3.currentCard.staleCondFailures', max: 0, unit: '0/1', issue: 'P3', note: 'after POST /current-card changes a card, old validators → full 200 with the new updatedAt (baseline passes)' },
  { metric: 'p3.currentCard.staleSinceFailures', max: 0, unit: '0/1', issue: 'P3', note: 'after POST /current-card changes a card, old ?since → full 200 with the new card (baseline passes)' },
  { metric: 'p3.sidebarSync.sameProcessRewrites', max: 0, unit: 'files', issue: 'P3', note: 'identical POST /sidebar twice in one process: 0 file rewrites (P1.2 in-memory dedupe; same inode+mtime)' },
  { metric: 'p3.sidebarSync.freshInstanceRewrites', max: 0, unit: 'files', issue: 'P3', note: 'identical POST /sidebar after a fresh module instance (host restart) on the same state dir: 0 rewrites of sidebar.json + sidebar-<sess>.json (baseline rewrites both = 2)' },
  { metric: 'p3.cleanup.prunedOnRequest', max: 0, unit: '0/1', issue: 'P3', note: 'over-limit store (50 snapshots / 150 history) + snapshot POST: cleanup must NOT run on the request path (right after response the store is still over limits; baseline prunes to 40/118 immediately)' },
  { metric: 'p3.cleanup.flushFailures', max: 0, unit: '0/1', issue: 'P3', note: 'after flushScheduledCleanup() the deferred cleanup prunes to the 40/120 limits (baseline has no export but already pruned → passes)' },
  { metric: 'p3.atomic.tmpLeftovers', max: 0, unit: 'files', issue: 'P3', note: 'no *.tmp* / *.part leftovers in the state dir after atomic writes' },
  { metric: 'p3.atomic.invalidJsonFiles', max: 0, unit: 'files', issue: 'P3', note: 'every *.json and *.jsonl line in the state dir still parses after atomic writes/cleanup' },
]

/* ------------------------------------------------- P2 multi-card entry extra */

// Appended to the generated harness entry (same module scope as root/React/BoardFence/settle).
const P2_ENTRY_EXTRA = `
// perf P2: render N chat cards in one page, each with sessionId so live-sync heartbeat effects run.
window.__perfRenderCards = async function (spec, width, opts) {
  const text = typeof spec === 'string' ? spec : JSON.stringify(spec)
  const w = Number(width) > 0 ? Number(width) : 760
  const cardCount = opts && Number(opts.cards) > 0 ? Number(opts.cards) : 8
  const sessionId = opts && opts.sessionId ? String(opts.sessionId) : 'sess-p2'
  state.render += 1
  window.__insertedTags = []
  window.__tagMode = 'ok'
  window.__snapshots = []
  window.__snapshotMode = 'ok'
  try { root.render(null) } catch (e) {}
  await new Promise((r) => setTimeout(r, 40))
  try { window.localStorage.clear() } catch (e) {}
  if (Array.isArray(window.__errors)) window.__errors.length = 0
  try { window.scrollTo(0, 0) } catch (e) {}
  const cards = []
  for (let i = 0; i < cardCount; i += 1) {
    cards.push(React.createElement('div', {
      key: 'p2-chat-' + String(i), className: 'chat', 'data-perf-card': String(i),
      style: { width: w + 'px', margin: '0 auto 14px' },
    }, React.createElement(BoardFence, {
      key: 'p2-card-' + String(i), code: text, streaming: false, insertBoardTag, inputActions, sessionId,
    })))
  }
  root.render(React.createElement('div', { key: 'p2-run-' + String(state.render), id: 'perf-p2-scroller', style: { padding: '16px 0' } }, cards))
  await settle()
  await new Promise((r) => setTimeout(r, 380))
  await settle()
  return { ok: true, requested: cardCount, cards: document.querySelectorAll('[data-sb-card]').length }
}
window.__perfUnmountCards = async function () {
  try { root.render(null) } catch (e) {}
  await settle()
  await new Promise((r) => setTimeout(r, 180))
}
`

/* -------------------------------------------------------- browser-side helpers */

function ensureDeps() {
  const depsRoot = process.env.SUDOKU_UI_DEPS ? path.resolve(process.env.SUDOKU_UI_DEPS) : path.join(os.homedir(), '.cache', 'sudoku-board-ui')
  const nodeModules = path.join(depsRoot, 'node_modules')
  const missing = ['react', 'react-dom', 'esbuild'].filter((pkg) => !fs.existsSync(path.join(nodeModules, pkg, 'package.json')))
  if (missing.length > 0) throw new Error('missing cached UI deps in ' + nodeModules + ' (' + missing.join(', ') + '); run `node ui-check/run.mjs` once to install them (perf.mjs never installs dependencies)')
  return { depsRoot, nodeModules }
}

function findChrome(explicit) {
  const candidates = []
  if (explicit) candidates.push(explicit)
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH)
  if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    candidates.push('/Applications/Chromium.app/Contents/MacOS/Chromium')
    candidates.push('/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary')
    candidates.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge')
  }
  try {
    const pwCache = path.join(os.homedir(), '.cache', 'ms-playwright')
    for (const entry of fs.readdirSync(pwCache).sort()) {
      if (entry.startsWith('chromium_headless_shell-')) {
        candidates.push(path.join(pwCache, entry, 'chrome-headless-shell'))
        candidates.push(path.join(pwCache, entry, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'))
        candidates.push(path.join(pwCache, entry, 'chrome-headless-shell-mac-x64', 'chrome-headless-shell'))
        candidates.push(path.join(pwCache, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'))
      }
      if (entry.startsWith('chromium-')) {
        candidates.push(path.join(pwCache, entry, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'))
        candidates.push(path.join(pwCache, entry, 'chrome-mac-arm64', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'))
        candidates.push(path.join(pwCache, entry, 'chrome-linux', 'chrome'))
        candidates.push(path.join(pwCache, entry, 'chrome-linux64', 'chrome'))
      }
    }
  } catch { /* no playwright cache */ }
  for (const c of candidates) {
    try { if (c && fs.existsSync(c) && fs.statSync(c).isFile()) return c } catch { /* next */ }
  }
  throw new Error('No Chrome/Chromium binary found. Set CHROME_PATH or pass --chrome <path>. Tried: ' + candidates.join(', '))
}

function freePort() {
  return new Promise((resolve, reject) => {
    let attempts = 0
    const once = () => {
      attempts += 1
      const srv = net.createServer()
      srv.unref()
      srv.once('error', (err) => { if (attempts < 12) once(); else reject(err) })
      srv.listen(0, '127.0.0.1', () => {
        const port = srv.address().port
        srv.close(() => { if (port === 9350 || port === 9222 || port === 3082) once(); else resolve(port) })
      })
    }
    once()
  })
}

function buildHarness({ deps, tmpRoot, clientPath }) {
  const entryPath = path.join(tmpRoot, 'entry.js')
  const template = fs.readFileSync(path.join(UI_DIR, 'harness-entry.js'), 'utf8')
  const replaced = template.replace("'__SUDOKU_CLIENT_MODULE__'", JSON.stringify(clientPath))
  if (replaced === template) throw new Error('harness-entry.js placeholder not found')
  // P2 needs N chat cards with a sessionId (so every card's draft/live-sync effects run);
  // append a small helper in the same module scope instead of editing harness-entry.js.
  const entry = replaced + P2_ENTRY_EXTRA
  fs.writeFileSync(entryPath, entry)
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>sudoku-board perf harness</title>
<style>
  :root {
    --dsw-alias-bg-base: #ffffff;
    --dsw-alias-card-fill: #ffffff;
    --dsw-alias-border-l3: rgba(127,127,127,.28);
    --dsw-alias-label-primary: #1b2230;
    --dsw-alias-label-secondary: #5f6b7c;
    --dsw-alias-bg-module-platform: #ffffff;
    --dsw-alias-border-l2: rgba(0,0,0,.12);
  }
  body[data-ds-dark-theme] {
    --dsw-alias-bg-base: #151517; --dsw-alias-card-fill: #19212c; --dsw-alias-border-l3: rgba(190,205,225,.24);
    --dsw-alias-label-primary: #eef3f9; --dsw-alias-label-secondary: #aebacb; --dsw-alias-bg-module-platform: #202a37; --dsw-alias-border-l2: rgba(190,205,225,.24);
    background: #151517; color: #eef3f9;
  }
  html, body { margin: 0; padding: 0; }
  body {
    background: #f4f5f7;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  #page { padding: 20px 0 28px; }
  .chat { margin: 0 auto; background: #ffffff; box-sizing: border-box; padding: 16px; border-radius: 14px; box-shadow: 0 0 0 1px #e2e6eb; }
</style>
<script>
  window.__errors = [];
  window.addEventListener('error', function (e) { window.__errors.push('error: ' + (e.message || (e.error && e.error.message) || String(e.error || 'unknown'))); });
  window.addEventListener('unhandledrejection', function (e) { window.__errors.push('unhandledrejection: ' + (e.reason && e.reason.message ? e.reason.message : String(e.reason))); });
  window.__ModuleLoader__ = { load: function (def) { window.__sudokuDef = def; } };
</script>
</head>
<body>
<div id="page"><div id="root"></div></div>
<script src="bundle.js"></script>
</body>
</html>
`
  fs.writeFileSync(path.join(tmpRoot, 'index.html'), html)
  const requireDeps = createRequire(path.join(deps.depsRoot, 'package.json'))
  const esbuild = requireDeps('esbuild')
  return esbuild.build({
    entryPoints: [entryPath], bundle: true, format: 'iife', platform: 'browser', target: ['chrome100'],
    outfile: path.join(tmpRoot, 'bundle.js'), nodePaths: [deps.nodeModules],
    define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent', absWorkingDir: tmpRoot,
  }).then(() => ({ htmlPath: path.join(tmpRoot, 'index.html'), bundleBytes: fs.statSync(path.join(tmpRoot, 'bundle.js')).size }))
}

async function launchChrome(chromePath, port, profileDir) {
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--disable-default-apps', '--mute-audio', '--hide-crash-restore-bubble', '--window-size=1000,1300',
    '--force-device-scale-factor=1', '--remote-debugging-port=' + String(port), '--remote-allow-origins=*',
    '--user-data-dir=' + profileDir,
  ]
  if (typeof process.getuid === 'function' && process.getuid() === 0) args.push('--no-sandbox')
  args.push('about:blank')
  const child = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe'], detached: true })
  let stderr = ''
  child.stderr.on('data', (chunk) => { stderr = (stderr + String(chunk)).slice(-4000) })
  child.on('error', () => {})
  return { child, getStderr: () => stderr }
}

async function waitForCdp(port, child, getStderr, timeoutMs = 20000) {
  const start = Date.now()
  let last = ''
  while (Date.now() - start < timeoutMs) {
    if (child.exitCode !== null) throw new Error('Chrome exited before CDP was ready (code ' + String(child.exitCode) + '): ' + getStderr().slice(-600))
    try {
      const res = await fetch('http://127.0.0.1:' + String(port) + '/json/version')
      if (res.ok) return await res.json()
    } catch (err) { last = err && err.message ? err.message : String(err) }
    await sleep(100)
  }
  throw new Error('Chrome did not expose CDP on port ' + String(port) + ' within ' + String(timeoutMs) + 'ms (' + last + '): ' + getStderr().slice(-600))
}

async function findPageTarget(port) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const list = await (await fetch('http://127.0.0.1:' + String(port) + '/json/list')).json()
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) return page
    } catch { /* retry */ }
    await sleep(100)
  }
  throw new Error('Chrome exposed no page target on port ' + String(port))
}

class CDP {
  constructor(ws) {
    this.ws = ws
    this.nextId = 1
    this.pending = new Map()
    this.errorEvents = []
    ws.addEventListener('message', (ev) => {
      let msg
      try { msg = JSON.parse(ev.data) } catch { return }
      if (msg.id) {
        const p = this.pending.get(msg.id)
        if (!p) return
        this.pending.delete(msg.id)
        if (msg.error) p.reject(new Error(String(msg.error.code) + ': ' + String(msg.error.message)))
        else p.resolve(msg.result)
        return
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails || {}
        const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown exception'
        this.errorEvents.push({ source: 'exception', text: String(desc).slice(0, 1200) })
      } else if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'assert')) {
        const text = (msg.params.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type || ''))).join(' ')
        this.errorEvents.push({ source: 'console.' + msg.params.type, text: text.slice(0, 1200) })
      }
    })
    ws.addEventListener('close', () => {
      for (const p of this.pending.values()) p.reject(new Error('CDP websocket closed'))
      this.pending.clear()
    })
  }
  send(method, params = {}) {
    const id = this.nextId
    this.nextId += 1
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      try { this.ws.send(JSON.stringify({ id, method, params })) } catch (err) { this.pending.delete(id); reject(err) }
    })
  }
}

async function evalAsync(cdp, expression) {
  const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
  if (res.exceptionDetails) {
    const d = res.exceptionDetails
    const detail = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown'
    throw new Error('page JS exception: ' + String(detail).split('\n').slice(0, 6).join(' | '))
  }
  return res.result ? res.result.value : undefined
}

/* ---------------------------------------------------- page-side probe (installed once) */

const PAGE_INSTALL = `(() => {
  if (window.__perf && window.__perf.ready) return true;
  const P = window.__perf = { ready: true, storage: [], fetches: [], longtasks: [], bigStringify: [] };
  const round = (n) => Math.round(Number(n) * 100) / 100;
  // JSON.stringify wrapper: records large serializations (>=4096 chars = draft payloads, not small
  // labels) so P.measure can locate the start of saveDraft's payload serialization and report
  // netTickMs = click to React commit, excluding the draft JSON.stringify + localStorage write.
  const origStringify = JSON.stringify;
  JSON.stringify = function () {
    const t = performance.now();
    const out = origStringify.apply(this, arguments);
    const e = performance.now();
    if (typeof out === 'string' && out.length >= 4096) P.bigStringify.push({ start: t, end: e, bytes: out.length });
    return out;
  };
  // storage wrapper: records key/bytes/ms/end-time for every set/remove (draft + heartbeat + UI)
  const origSet = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) { const t = performance.now(); origSet.call(this, k, v); const e = performance.now(); P.storage.push({ op: 'set', key: String(k), bytes: String(v).length, ms: e - t, at: e }); };
  const origRemove = Storage.prototype.removeItem;
  Storage.prototype.removeItem = function (k) { const t = performance.now(); origRemove.call(this, k); const e = performance.now(); P.storage.push({ op: 'remove', key: String(k), bytes: 0, ms: e - t, at: e }); };
  // fetch wrapper: records method/url/bytes for every request (sits above harness-entry's stub)
  const origFetch = window.fetch;
  P.origFetch = origFetch;
  window.fetch = function (url, init) {
    const method = String((init && init.method) || 'GET').toUpperCase();
    const body = init && init.body ? String(init.body) : '';
    P.fetches.push({ url: String(url), method: method, bytes: body.length, at: performance.now() });
    return origFetch.apply(this, arguments);
  };
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) P.longtasks.push({ start: e.startTime, dur: e.duration }); }).observe({ entryTypes: ['longtask'] });
  } catch (e) { /* longtask unsupported */ }
  P.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  P.reset = () => { P.storage.length = 0; P.fetches.length = 0; P.longtasks.length = 0; P.bigStringify.length = 0; };
  P.settle = async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 0));
  };
  P.root = (scope) => (scope ? document.querySelector(scope) : document.querySelector('figure'));
  P.bySel = (sel, scope) => { const root = P.root(scope); return root ? root.querySelector(sel) : null; };
  P.clickEl = (sel, scope) => { const el = P.bySel(sel, scope); if (!el) throw new Error('missing element ' + sel); el.click(); return el; };
  P.clickCell = (cell, scope) => {
    const el = P.bySel('[data-cell="' + cell + '"]', scope);
    if (!el) throw new Error('missing cell ' + cell + ' in ' + (scope || 'figure'));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  };
  P.press = (key, code) => { window.dispatchEvent(new KeyboardEvent('keydown', { key: key, code: code || ('Key' + String(key).toUpperCase()), bubbles: true, cancelable: true })); };
  P.firstCand = (cell, scope) => {
    const root = P.root(scope);
    const g = root ? root.querySelector('[data-sb-candidate^="' + cell + ':"]') : null;
    return g ? String(g.getAttribute('data-sb-candidate')).split(':')[1] : null;
  };
  const BASE_SEL = '[data-cell], line, [data-sb-value]';
  const DIGIT_SEL = '[data-sb-candidate]';
  P.classify = (el) => {
    if (!el || el.nodeType !== 1) return 'other';
    if (el.matches('[data-cell]') || el.tagName === 'line' || el.matches('[data-sb-value]')) return 'base';
    if (el.matches('[data-sb-candidate]')) return 'candidate';
    if (el.matches('[data-sb-cand-box]')) return 'candbox';
    if (el.matches('[data-sb-cand-mask], [data-sb-cand-mask-shade]')) return 'mask';
    if (el.matches('[data-sb-candidate-hit]')) return 'hit';
    if (el.matches('[data-sb-highlight], [data-sb-highlight-ring]')) return 'highlight';
    if (el.matches('[data-sb-selection]')) return 'selection';
    if (el.matches('[data-sb-link], [data-sb-link-dot], [data-sb-two-net], [data-sb-link-group]')) return 'link';
    if (el.tagName === 'g') return 'group';
    return 'other';
  };
  const countIn = (node, sel) => (node && node.nodeType === 1 ? (node.matches(sel) ? 1 : 0) + node.querySelectorAll(sel).length : 0);
  /**
   * One measured interaction: waits for settle, resets counters, installs a
   * MutationObserver on the card figure (attributes + childList + characterData),
   * runs fn(), then waits for the next frame + a timer turn + 25ms so React's
   * concurrent commit and passive effects (draft write, live debounce timer start)
   * have run. Returns tick (commit observed), frame (first rAF), settle, draft,
   * network, mutation and longtask summaries; all sample objects are plain JSON.
   */
  P.measure = async (fn) => {
    await P.settle();
    await P.sleep(30);
    const root = document.querySelector('figure');
    if (!root) throw new Error('measure: no figure');
    const svg = root.querySelector('svg[data-sb-svg]');
    P.reset();
    const before = svg ? Array.from(svg.querySelectorAll('*')) : [];
    const muts = [];
    let firstMutAt = null;
    let lastMutAt = null;
    const mo = new MutationObserver((recs) => {
      const now = performance.now();
      if (firstMutAt === null) firstMutAt = now;
      lastMutAt = now;
      for (const r of recs) {
        const inSvg = Boolean(svg && (r.target === svg || svg.contains(r.target)));
        const targetEl = r.target && r.target.nodeType === 1 ? r.target : (r.target ? r.target.parentElement : null);
        const added = r.addedNodes ? Array.from(r.addedNodes) : [];
        const removed = r.removedNodes ? Array.from(r.removedNodes) : [];
        muts.push({
          inSvg: inSvg, type: r.type, el: targetEl, targetClass: targetEl ? P.classify(targetEl) : 'other',
          added: added.length, removed: removed.length,
          addedBase: added.reduce((s, n) => s + countIn(n, BASE_SEL), 0),
          removedBase: removed.reduce((s, n) => s + countIn(n, BASE_SEL), 0),
          addedDigit: added.reduce((s, n) => s + countIn(n, DIGIT_SEL), 0),
          removedDigit: removed.reduce((s, n) => s + countIn(n, DIGIT_SEL), 0),
        });
      }
    });
    mo.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    let rafAt = null;
    const rafP = new Promise((res) => requestAnimationFrame(() => { rafAt = performance.now(); res(); }));
    const t0 = performance.now();
    fn();
    const syncEnd = performance.now();
    await rafP;
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => setTimeout(r, 25));
    const settleAt = performance.now();
    mo.disconnect();
    const after = svg ? Array.from(svg.querySelectorAll('*')) : [];
    const afterSet = new Set(after);
    const replaced = before.filter((el) => !afterSet.has(el));
    const replacedBase = replaced.filter((el) => el.matches && el.matches(BASE_SEL)).length;
    const replacedDigit = replaced.filter((el) => el.matches && el.matches(DIGIT_SEL)).length;
    const svgMuts = muts.filter((m) => m.inSvg);
    const figMuts = muts.filter((m) => !m.inSvg);
    const byType = (t) => svgMuts.filter((m) => m.type === t).length;
    const sum = (arr, key) => arr.reduce((s, m) => s + m[key], 0);
    const mutatedNodes = new Set(svgMuts.map((m) => m.el).filter(Boolean)).size;
    const baseMutations = svgMuts.filter((m) => m.targetClass === 'base' || m.addedBase > 0 || m.removedBase > 0).length;
    const candidateGlyphMutations = svgMuts.filter((m) => m.targetClass === 'candidate' || m.addedDigit > 0 || m.removedDigit > 0).length;
    // storage / draft
    const draftWrites = P.storage.filter((s) => s.op === 'set' && s.key.indexOf('sudoku-board:edit:v1:') === 0);
    const otherWrites = P.storage.filter((s) => !(s.op === 'set' && s.key.indexOf('sudoku-board:edit:v1:') === 0));
    const draftDone = draftWrites.length ? Math.max.apply(null, draftWrites.map((s) => s.at)) - t0 : null;
    // network requests started in this window
    const posts = P.fetches.filter((f) => f.method === 'POST');
    const live = posts.filter((f) => f.url.indexOf('/live') >= 0);
    const side = posts.filter((f) => f.url.indexOf('/sidebar') >= 0);
    const gets = P.fetches.filter((f) => f.method === 'GET' && f.url.indexOf('/current-card') >= 0);
    const lts = P.longtasks.filter((e) => e.start + e.dur >= t0);
    const bigS = P.bigStringify.slice();
    const stringifyStart = bigS.length ? Math.min.apply(null, bigS.map((x) => x.start)) : null;
    const tickObserved = (firstMutAt !== null ? firstMutAt : rafAt) - t0;
    const netTick = stringifyStart !== null ? Math.min(tickObserved, stringifyStart - t0) : tickObserved;
    return {
      tickMs: round(tickObserved),
      netTickMs: round(netTick),
      syncMs: round(syncEnd - t0),
      frameMs: round(rafAt - t0),
      settleMs: round(settleAt - t0),
      stringify: { calls: bigS.length, bytes: bigS.reduce((s, x) => s + x.bytes, 0), ms: round(bigS.reduce((s, x) => s + (x.end - x.start), 0)), startMs: stringifyStart === null ? null : round(stringifyStart - t0) },
      draft: {
        writes: draftWrites.length,
        fullWrites: draftWrites.filter((s) => s.bytes > 1024).length,
        bytes: draftWrites.reduce((s, w) => s + w.bytes, 0),
        setMs: round(draftWrites.reduce((s, w) => s + w.ms, 0)),
        doneMs: draftDone === null ? null : round(draftDone),
        otherWrites: otherWrites.length,
      },
      posts: { live: live.length, sidebar: side.length, gets: gets.length, fullPosts: posts.filter((p) => p.bytes >= 1024).length, bytes: posts.reduce((s, p) => s + p.bytes, 0) },
      mutations: {
        svg: svgMuts.length, fig: figMuts.length,
        attributes: byType('attributes'), childList: byType('childList'), characterData: byType('characterData'),
        added: sum(svgMuts, 'added'), removed: sum(svgMuts, 'removed'),
        replacedSvg: replaced.length, replacedBase: replacedBase, replacedDigit: replacedDigit,
        base: baseMutations, candidateGlyph: candidateGlyphMutations, mutatedNodes: mutatedNodes,
        firstAtMs: firstMutAt === null ? null : round(firstMutAt - t0),
        lastAtMs: lastMutAt === null ? null : round(lastMutAt - t0),
      },
      longTasks: { count: lts.length, totalMs: round(lts.reduce((s, e) => s + e.dur, 0)) },
    };
  };
  return true;
})()`

/* --------------------------------------------------- interaction page script */

const INTERACTIONS_FN = `async (cfg) => {
  const P = window.__perf;
  const sleep = P.sleep;
  const f = () => document.querySelector('figure');
  const opt = (key) => { const b = f().querySelector('[data-sb-option="' + key + '"]'); if (!b) throw new Error('missing option ' + key); return b; };
  const tab = (key) => { const b = f().querySelector('[data-sb-tool="' + key + '"]'); if (!b) throw new Error('missing tab ' + key); return b; };
  const out = { samples: {}, sideEffects: {} };
  const push = async (name, fn) => { const s = await P.measure(fn); (out.samples[name] = out.samples[name] || []).push(s); };
  // warmup: first click can pay one-off style/layout/font costs; never measured
  P.clickCell(cfg.filledA); await sleep(110);
  P.clickCell(cfg.emptyA); await sleep(120);
  P.clickCell(cfg.emptyB); await sleep(120);
  // 1) click filled cells (alternating two different digits -> highlight switches every sample)
  for (let i = 0; i < cfg.samples; i += 1) { const cell = i % 2 === 0 ? cfg.filledA : cfg.filledB; await push('clickFilledCell', () => P.clickCell(cell)); }
  // 2) click empty cells (selection moves between two empty cells; highlight sticky)
  for (let i = 0; i < cfg.samples; i += 1) { const cell = i % 2 === 0 ? cfg.emptyA : cfg.emptyB; await push('clickEmptyCell', () => P.clickCell(cell)); }
  // 3) candidate toggle: select candCell, candidate tool, toggle one fixed candidate digit off/on
  P.clickCell(cfg.candCell); await sleep(130);
  tab('candidate').click(); await sleep(170);
  const candDigit = P.firstCand(cfg.candCell) || cfg.candDigit;
  if (!candDigit) throw new Error('no candidate digit in ' + cfg.candCell);
  for (let i = 0; i < cfg.samples; i += 1) { await push('candidateToggle', () => { opt('candidate:' + candDigit).click(); }); }
  // 4) fill digit: digit tool; before each sample select a fresh empty cell, then click one legal digit option
  tab('digit').click(); await sleep(160);
  for (let i = 0; i < cfg.samples; i += 1) {
    const cell = cfg.fillCells[i];
    P.clickCell(cell); await sleep(100);
    const d = P.firstCand(cell);
    if (!d) throw new Error('no candidate digit in fill cell ' + cell);
    await push('fillDigit', () => { opt('digit:' + d).click(); });
    await sleep(60);
  }
  // 5) 全标候选: candidate tool; before each sample select a fresh empty cell and remove one candidate
  //    (outside the measured call) so the 全标 click always changes the board.
  tab('candidate').click(); await sleep(160);
  for (let i = 0; i < cfg.samples; i += 1) {
    const cell = cfg.autoCells[i];
    P.clickCell(cell); await sleep(100);
    const d = P.firstCand(cell);
    if (!d) throw new Error('no candidate digit in auto cell ' + cell);
    opt('candidate:' + d).click(); await sleep(170);
    await P.settle();
    await push('autoCandidates', () => { opt('candidate:fillAll').click(); });
    await sleep(60);
  }
  // 6) unified 撤销: repeated recorded undos (history effective stack is deep enough: 18 / 500)
  for (let i = 0; i < cfg.samples; i += 1) {
    await push('undo', () => { const b = f().querySelector('[data-sb-undo]'); if (!b) throw new Error('no undo button'); if (b.disabled) throw new Error('undo disabled at sample ' + i); b.click(); });
  }
  // Dedicated pure-selection side-effect probe (650ms window covers the 360ms chat live-sync debounce,
  // the draft effect and a possible full POST). Resets counters, clicks an empty cell, waits.
  await P.settle(); await sleep(420);
  P.reset();
  const t0 = performance.now();
  P.clickCell(cfg.emptyA);
  await sleep(650);
  const draftRaw = P.storage.filter((s) => s.op === 'set' && s.key.indexOf('sudoku-board:edit:v1:') === 0);
  const otherRaw = P.storage.filter((s) => !(s.op === 'set' && s.key.indexOf('sudoku-board:edit:v1:') === 0));
  const fetchRaw = P.fetches.slice();
  const postRaw = fetchRaw.filter((x) => x.method === 'POST');
  const lts = P.longtasks.filter((e) => e.start + e.dur >= t0);
  out.sideEffects.selectionClick = {
    windowMs: 650,
    draftWrites: draftRaw.length, fullDraftWrites: draftRaw.filter((s) => s.bytes > 1024).length, draftBytes: draftRaw.reduce((s, w) => s + w.bytes, 0), otherWrites: otherRaw.length,
    posts: postRaw.length, fullPosts: postRaw.filter((p) => p.bytes >= 1024).length, postBytes: postRaw.reduce((s, p) => s + p.bytes, 0),
    livePosts: postRaw.filter((p) => p.url.indexOf('/live') >= 0).length, sidebarPosts: postRaw.filter((p) => p.url.indexOf('/sidebar') >= 0).length,
    gets: fetchRaw.filter((x) => x.method === 'GET' && x.url.indexOf('/current-card') >= 0).length,
    longTasks: lts.length,
    postUrls: postRaw.map((p) => p.url.replace(/^https?:\\/\\/[^/]+/, '')),
  };
  return out;
}`

/* --------------------------------------------------------- rebuild page script */

const REBUILD_FN = `async (cfg) => {
  const P = window.__perf;
  const sleep = P.sleep;
  const out = {};
  // warmup + establish highlight 9 / toolbar open
  P.clickCell(cfg.filledA); await sleep(110);
  P.clickCell(cfg.emptyA); await sleep(130);
  P.clickCell(cfg.emptyB); await sleep(130);
  P.clickCell(cfg.emptyA); await sleep(130);
  // selection click: selection currently on emptyA; move between emptyB/emptyA
  const sel = [];
  for (let i = 0; i < cfg.reps; i += 1) { const c = i % 2 === 0 ? cfg.emptyB : cfg.emptyA; sel.push(await P.measure(() => P.clickCell(c))); }
  out.selectionClick = sel;
  // highlight switch: click filled cell B (digit B) then filled cell A (digit A), alternating
  const hl = [];
  for (let i = 0; i < cfg.reps; i += 1) { const c = i % 2 === 0 ? cfg.filledB : cfg.filledA; hl.push(await P.measure(() => P.clickCell(c))); }
  out.highlightSwitch = hl;
  // toolbar open (select an empty cell); highlight stays sticky
  P.clickCell(cfg.emptyA); await sleep(150);
  // tool switch (no hit layer): highlight -> candidate; reset via digit tab outside the measured call
  const basic = [];
  for (let i = 0; i < cfg.reps; i += 1) {
    const d = P.bySel('[data-sb-tool="digit"]'); if (d) { d.click(); await sleep(110); }
    basic.push(await P.measure(() => { P.bySel('[data-sb-tool="candidate"]').click(); }));
  }
  out.toolSwitchBasic = basic;
  // tool switch adding the candidate hit layer: digit -> candcolor (候选色)
  const toHit = [];
  for (let i = 0; i < cfg.reps; i += 1) {
    P.bySel('[data-sb-tool="digit"]').click(); await sleep(120);
    toHit.push(await P.measure(() => { P.bySel('[data-sb-tool="candcolor"]').click(); }));
  }
  out.toolSwitchToHit = toHit;
  // tool switch removing the hit layer: candcolor -> highlight
  const back = [];
  for (let i = 0; i < cfg.reps; i += 1) {
    P.bySel('[data-sb-tool="candcolor"]').click(); await sleep(120);
    back.push(await P.measure(() => { P.bySel('[data-sb-tool="highlight"]').click(); }));
  }
  out.toolSwitchBack = back;
  return out;
}`

/* ----------------------------------------------------------- scale page script */

const SCALE_FN = `async (cfg) => {
  const P = window.__perf;
  const sleep = P.sleep;
  const count = () => {
    const f = document.querySelector('figure');
    const svg = f.querySelector('svg[data-sb-svg]');
    return {
      svgElements: svg.querySelectorAll('*').length,
      figureElements: f.querySelectorAll('*').length,
      svgTexts: svg.querySelectorAll('text').length,
      candidates: svg.querySelectorAll('[data-sb-candidate]').length,
      hitTargets: svg.querySelectorAll('[data-sb-candidate-hit]').length,
      candBoxes: svg.querySelectorAll('[data-sb-cand-box]').length,
      links: svg.querySelectorAll('[data-sb-link]').length,
      highlights: svg.querySelectorAll('[data-sb-highlight], [data-sb-highlight-ring]').length,
      selection: svg.querySelectorAll('[data-sb-selection]').length,
      serializedSvgBytes: svg.outerHTML.length,
      serializedFigureBytes: f.outerHTML.length,
    };
  };
  const render = async (card) => {
    localStorage.clear();
    P.reset();
    const res = await window.__renderCard(card, 760);
    if (!res || !res.ok) throw new Error('__renderCard failed');
    await sleep(380);
    const tagEl = document.querySelector('[data-sb-tag-value]');
    return tagEl ? tagEl.textContent : null;
  };
  const out = {};
  const midTag = await render(cfg.cards.midGame);
  out.midGame = count();
  const freshTag = await render(cfg.cards.fullMarked);
  out.fullMarked = count();
  await render(cfg.cards.fullMarked);
  P.clickCell('r1c2'); await sleep(150);
  P.clickEl('[data-sb-tool="link"]'); await sleep(240);
  out.hitLayer = count();
  await render(cfg.cards.fullAnnotated);
  P.clickCell('r1c1'); await sleep(150);
  P.clickCell('r1c2'); await sleep(150);
  P.clickEl('[data-sb-tool="candcolor"]'); await sleep(240);
  out.fullAnnotated = count();
  out.tags = { midGame: midTag, fullMarked: freshTag, fullAnnotated: (document.querySelector('[data-sb-tag-value]') || {}).textContent || null };
  return out;
}`

/* --------------------------------------------------------------- draft page script */

const DRAFT_FN = `async (cfg) => {
  const out = {};
  for (const item of cfg.drafts) {
    const raw = item.raw;
    const payload = JSON.parse(raw);
    const key = 'perf:draft:' + item.steps;
    try { localStorage.removeItem(key); } catch (e) {}
    // warmup
    JSON.stringify(payload);
    localStorage.setItem(key, raw);
    const stored = localStorage.getItem(key);
    const stringifyMs = [];
    const setItemMs = [];
    for (let i = 0; i < cfg.iterations; i += 1) {
      let t = performance.now();
      JSON.stringify(payload);
      stringifyMs.push(performance.now() - t);
      t = performance.now();
      localStorage.setItem(key, raw);
      setItemMs.push(performance.now() - t);
    }
    const readBack = localStorage.getItem(key);
    try { localStorage.removeItem(key); } catch (e) {}
    out['steps' + item.steps] = {
      payloadBytes: raw.length,
      payloadKB: Math.round((raw.length / 1024) * 10) / 10,
      storedBytes: stored ? stored.length : 0,
      readBackOk: readBack === raw,
      entries: item.entries,
      stringifyMs: stringifyMs,
      setItemMs: setItemMs,
    };
  }
  return out;
}`

/* ------------------------------------------------------------- sidebar page script */

const SIDEBAR_FN = `async (cfg) => {
  const P = window.__perf;
  const sleep = P.sleep;
  const S = window.__sidebarState;
  const out = {};
  const fetchSummary = (since) => {
    const list = P.fetches.filter((f) => f.at >= since);
    const posts = list.filter((f) => f.method === 'POST');
    return {
      fetchGets: list.filter((f) => f.method === 'GET' && f.url.indexOf('/current-card') >= 0).length,
      posts: posts.length,
      fullPosts: posts.filter((f) => f.bytes >= 1024).length,
      postBytes: posts.reduce((s, f) => s + f.bytes, 0),
      livePosts: posts.filter((f) => f.url.indexOf('/live') >= 0).length,
      sidebarPosts: posts.filter((f) => f.url.indexOf('/sidebar') >= 0).length,
    };
  };
  const storageSummary = (since) => {
    const list = P.storage.filter((s) => s.at >= since);
    const sets = list.filter((s) => s.op === 'set');
    const drafts = sets.filter((s) => s.key.indexOf('sudoku-board:edit:v1:') === 0);
    return {
      heartbeatWrites: sets.filter((s) => s.key === ${JSON.stringify(SIDEBAR_ACTIVE_KEY)}).length,
      totalStorageOps: list.length,
      storageSets: sets.length,
      draftWrites: drafts.length,
      fullDraftWrites: drafts.filter((s) => s.bytes > 1024).length,
      draftBytes: drafts.reduce((s, w) => s + w.bytes, 0),
      otherKeyWrites: sets.filter((s) => s.key.indexOf('sudoku-board:edit:v1:') !== 0 && s.key !== ${JSON.stringify(SIDEBAR_ACTIVE_KEY)}).length,
    };
  };
  const longtaskSummary = (since) => {
    const l = P.longtasks.filter((e) => e.start + e.dur >= since);
    return { count: l.length, totalMs: Math.round(l.reduce((s, e) => s + e.dur, 0) * 100) / 100 };
  };
  const reset = () => { S.gets = 0; S.posts.length = 0; P.reset(); };
  const rendered = await window.__renderSidebar(cfg.card, { width: 420, height: 760 });
  if (!rendered || !rendered.ok) throw new Error('__renderSidebar failed: ' + JSON.stringify(rendered || null));
  // let the initial load GET + initial live debounce (180ms) + polling settle before measuring
  await sleep(900);

  // ---- visible 8s (no edits; state unchanged) ----
  reset();
  let t0 = performance.now();
  await sleep(8000);
  await sleep(120);
  const visF = fetchSummary(t0);
  const visS = storageSummary(t0);
  out.visible8s = Object.assign({
    stubGets: S.gets, stubPosts: S.posts.length,
    fetchGets: visF.fetchGets, posts: visF.posts, fullPosts: visF.fullPosts, postBytes: visF.postBytes, livePosts: visF.livePosts, sidebarPosts: visF.sidebarPosts,
    heartbeatWrites: visS.heartbeatWrites, totalStorageOps: visS.totalStorageOps, storageSets: visS.storageSets,
    draftWrites: visS.draftWrites, fullDraftWrites: visS.fullDraftWrites, draftBytes: visS.draftBytes,
  }, { longTasks: longtaskSummary(t0).count, longTaskMs: longtaskSummary(t0).totalMs });

  // ---- hidden 8s: BOTH document.hidden/visibilityState=hIDDEN AND pane not visible ----
  // P1.2 can gate on either signal: document.hidden/visibilityState getters are overridden and a
  // visibilitychange event is dispatched (visibilitychange only); the pane's ancestor
  // #sidebar-shell gets display:none so getBoundingClientRect()=0x0, offsetParent=null and
  // visibleNow()-style geometry checks also report hidden. See ui-check/README.md.
  reset();
  const shell = document.getElementById('sidebar-shell');
  const prevDisplay = shell ? shell.style.display : '';
  if (shell) shell.style.display = 'none';
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  t0 = performance.now();
  await sleep(8000);
  await sleep(120);
  const hidF = fetchSummary(t0);
  const hidS = storageSummary(t0);
  const pane = document.querySelector('#sidebar-shell [data-sb-sidebar]');
  const paneRect = pane ? (function () { const r = pane.getBoundingClientRect(); return { width: Math.round(r.width), height: Math.round(r.height), left: Math.round(r.left), top: Math.round(r.top) }; })() : null;
  out.hidden8s = Object.assign({
    hidden: document.hidden, visibilityState: document.visibilityState, paneRect: paneRect,
    stubGets: S.gets, stubPosts: S.posts.length,
    fetchGets: hidF.fetchGets, posts: hidF.posts, fullPosts: hidF.fullPosts, postBytes: hidF.postBytes, livePosts: hidF.livePosts, sidebarPosts: hidF.sidebarPosts,
    heartbeatWrites: hidS.heartbeatWrites, totalStorageOps: hidS.totalStorageOps, storageSets: hidS.storageSets,
    draftWrites: hidS.draftWrites, fullDraftWrites: hidS.fullDraftWrites, draftBytes: hidS.draftBytes,
  }, { longTasks: longtaskSummary(t0).count, longTaskMs: longtaskSummary(t0).totalMs });

  // restore visibility (leave the pane visible again for the selection/edit probes)
  if (shell) shell.style.display = prevDisplay || '';
  try { delete document.hidden } catch (e) {}
  try { delete document.visibilityState } catch (e) {}
  document.dispatchEvent(new Event('visibilitychange'));
  await sleep(900); // let any resume refresh / heartbeat settle outside the measured windows

  // ---- pure selection change: click an empty cell, wait 650ms (covers 180ms sidebar debounce) ----
  reset();
  t0 = performance.now();
  P.clickCell('r4c1', '#sidebar-shell');
  await sleep(650);
  const selF = fetchSummary(t0);
  const selS = storageSummary(t0);
  out.selectionClick = Object.assign({
    stubPosts: S.posts.length, stubGets: S.gets,
    fetchGets: selF.fetchGets, posts: selF.posts, fullPosts: selF.fullPosts, postBytes: selF.postBytes, livePosts: selF.livePosts, sidebarPosts: selF.sidebarPosts,
    heartbeatWrites: selS.heartbeatWrites, totalStorageOps: selS.totalStorageOps, otherKeyWrites: selS.otherKeyWrites,
    draftWrites: selS.draftWrites, fullDraftWrites: selS.fullDraftWrites, draftBytes: selS.draftBytes,
  }, { longTasks: longtaskSummary(t0).count });

  // ---- edit: select another empty cell, candidate tool, toggle one candidate, wait 700ms ----
  reset();
  await sleep(60);
  P.clickCell('r4c2', '#sidebar-shell'); await sleep(170);
  P.clickEl('[data-sb-tool="candidate"]', '#sidebar-shell'); await sleep(170);
  const d = P.firstCand('r4c2', '#sidebar-shell');
  if (!d) throw new Error('sidebar edit probe: no candidate in r4c2');
  const optEl = P.bySel('[data-sb-option="candidate:' + d + '"]', '#sidebar-shell');
  if (!optEl) throw new Error('sidebar edit probe: no candidate option ' + d);
  t0 = performance.now();
  optEl.click();
  await sleep(700);
  const edF = fetchSummary(t0);
  const edS = storageSummary(t0);
  out.edit = Object.assign({
    stubPosts: S.posts.length, stubGets: S.gets,
    fetchGets: edF.fetchGets, posts: edF.posts, fullPosts: edF.fullPosts, postBytes: edF.postBytes, livePosts: edF.livePosts, sidebarPosts: edF.sidebarPosts,
    heartbeatWrites: edS.heartbeatWrites, totalStorageOps: edS.totalStorageOps, otherKeyWrites: edS.otherKeyWrites,
    draftWrites: edS.draftWrites, fullDraftWrites: edS.fullDraftWrites, draftBytes: edS.draftBytes,
  }, { longTasks: longtaskSummary(t0).count });
  out.meta = { width: 420, height: 760, initial: { gets: rendered.gets, posts: rendered.posts }, hiddenSimulation: 'document.hidden/visibilityState overridden + visibilitychange dispatched; #sidebar-shell display:none' };
  return out;
}`

/* ------------------------------------------------------ aggregation / flat map */

function statsOf(samples, pick) {
  const values = samples.map(pick).filter((v) => typeof v === 'number' && Number.isFinite(v))
  if (!values.length) return { median: 0, p90: 0, max: 0 }
  const st = statsMs(values)
  return { median: st.median, p90: st.p90, max: st.max }
}

const SAMPLE_FIELDS = [
  ['tickMs', (s) => s.tickMs],
  ['netTickMs', (s) => s.netTickMs],
  ['frameMs', (s) => s.frameMs],
  ['settleMs', (s) => s.settleMs],
  ['syncMs', (s) => s.syncMs],
  ['draftWrites', (s) => s.draft.writes],
  ['fullDraftWrites', (s) => s.draft.fullWrites],
  ['draftBytes', (s) => s.draft.bytes],
  ['draftDoneMs', (s) => (s.draft.doneMs === null ? 0 : s.draft.doneMs)],
  ['draftSetMs', (s) => s.draft.setMs],
  ['svgMutations', (s) => s.mutations.svg],
  ['figMutations', (s) => s.mutations.fig],
  ['svgAdded', (s) => s.mutations.added],
  ['svgRemoved', (s) => s.mutations.removed],
  ['replacedSvg', (s) => s.mutations.replacedSvg],
  ['replacedBase', (s) => s.mutations.replacedBase],
  ['replacedDigit', (s) => s.mutations.replacedDigit],
  ['baseMutations', (s) => s.mutations.base],
  ['candidateGlyphMutations', (s) => s.mutations.candidateGlyph],
  ['mutatedSvgNodes', (s) => s.mutations.mutatedNodes],
  ['longTasks', (s) => s.longTasks.count],
]

function summarizeSamples(samples) {
  const out = {}
  for (const [key, pick] of SAMPLE_FIELDS) out[key] = statsOf(samples, pick)
  return out
}

/** Flatten numeric leaves under `metrics` into the `baseline` map (skips arrays, booleans, strings, null). */
function flattenNumeric(obj, prefix, out) {
  for (const key of Object.keys(obj || {})) {
    const value = obj[key]
    const next = prefix ? prefix + '.' + key : key
    if (typeof value === 'number' && Number.isFinite(value)) out[next] = value
    else if (value && typeof value === 'object' && !Array.isArray(value)) flattenNumeric(value, next, out)
  }
  return out
}


/* ----------------------------------------------------------- P2 page scripts */

// P2 instrumentation: installed right before the 8-card render (after all other browser
// sections, so wrapping adds no overhead to the click/scale timing sections). Patches:
//   EventTarget.addEventListener/removeEventListener -> wrap window/document listeners,
//     keep a registry (active vs removed) and count invocations for the dispatch probes;
//   MutationObserver -> count live theme observers; setInterval/clearInterval -> live count.
const P2_INSTALL = `(() => {
  if (window.__p2 && window.__p2.installed) return true;
  const S = window.__p2 = {
    installed: true, active: false, counting: false, calls: {},
    listeners: [], wraps: [], observers: { created: 0, active: 0, records: [] },
    intervals: [], intervalMap: new Map(),
  };
  S.resetCalls = () => { S.calls = {}; };
  S.resetAll = () => {
    S.listeners = []; S.wraps = []; S.observers = { created: 0, active: 0, records: [] };
    S.intervals = []; S.intervalMap = new Map(); S.calls = {};
  };
  const normType = (t) => String(t).replace('sudoku-board:', '').replace(/-([a-z])/g, (m, c) => c.toUpperCase());
  S.normType = normType;
  // --- EventTarget listeners (window/document only; React's root delegation is on #root)
  const ET = EventTarget.prototype;
  const origAdd = ET.addEventListener;
  const origRemove = ET.removeEventListener;
  ET.addEventListener = function (type, fn, opts) {
    if (!S.active || typeof fn !== 'function' || (this !== window && this !== document)) return origAdd.call(this, type, fn, opts);
    const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
    const tname = this === window ? 'window' : 'document';
    for (const w of S.wraps) {
      if (!w.removed && w.target === this && w.type === type && w.capture === capture && w.fn === fn) return origAdd.call(this, type, fn, opts);
    }
    const rec = { target: tname, type: String(type), key: normType(type), capture: Boolean(capture), seq: S.listeners.length + 1, removed: false };
    const wrapper = function () {
      if (S.counting) {
        const k = rec.target + '|' + rec.key;
        S.calls[k] = (S.calls[k] || 0) + 1;
        S.calls.total = (S.calls.total || 0) + 1;
      }
      return fn.apply(this, arguments);
    };
    const w = { target: this, type: String(type), capture: Boolean(capture), fn, wrapper, rec, removed: false };
    S.wraps.push(w);
    S.listeners.push(rec);
    return origAdd.call(this, type, wrapper, opts);
  };
  ET.removeEventListener = function (type, fn, opts) {
    if (S.wraps.length) {
      const capture = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      for (const w of S.wraps) {
        if (w.removed || w.target !== this || w.type !== String(type) || w.capture !== Boolean(capture) || w.fn !== fn) continue;
        w.removed = true; w.rec.removed = true;
        return origRemove.call(this, type, w.wrapper, opts);
      }
    }
    return origRemove.call(this, type, fn, opts);
  };
  // --- MutationObserver (theme observers)
  const OrigMO = window.MutationObserver;
  if (typeof OrigMO === 'function') {
    const PerfMO = class extends OrigMO {
      constructor(cb) {
        super(cb);
        const rec = { targets: [], disconnected: false };
        this.__p2rec = rec;
        S.observers.created += 1; S.observers.active += 1; S.observers.records.push(rec);
      }
      observe(target, options) {
        const rec = this.__p2rec;
        if (rec) rec.targets.push(target === document.body ? 'body' : (target === document.documentElement ? 'html' : 'other'));
        return super.observe(target, options);
      }
      disconnect() {
        const rec = this.__p2rec;
        if (rec && !rec.disconnected) { rec.disconnected = true; S.observers.active = Math.max(0, S.observers.active - 1); }
        return super.disconnect();
      }
    };
    window.MutationObserver = PerfMO;
  }
  // --- setInterval / clearInterval (live heartbeat)
  const origSetInterval = window.setInterval.bind(window);
  const origClearInterval = window.clearInterval.bind(window);
  window.setInterval = function (fn, ms) {
    const id = origSetInterval(fn, ms);
    const rec = { id: id, ms: Number(ms) || 0, cleared: false };
    S.intervals.push(rec); S.intervalMap.set(id, rec);
    return id;
  };
  window.clearInterval = function (id) {
    const rec = S.intervalMap.get(id);
    if (rec) { rec.cleared = true; S.intervalMap.delete(id); }
    return origClearInterval(id);
  };
  return true;
})()`

const P2_FN = `async (cfg) => {
  const P = window.__perf;
  const S = window.__p2;
  const sleep = P.sleep;
  // initialize every tracked type with 0 so a clamped-to-zero listener still shows up as a
  // numeric metric (a missing key would silently skip its budget in buildBudgetReport).
  const WIN_KEYS = ['scroll', 'resize', 'orientationchange', 'wheel', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'keydown', 'touchstart', 'cardsChanged', 'sidebarOpenChanged', 'pagehide', 'beforeunload'];
  const DOC_KEYS = ['pointerdown', 'visibilitychange', 'keydown', 'touchstart', 'scroll', 'wheel', 'pointermove', 'pointerup', 'pointercancel'];
  const collect = () => {
    const out = { window: {}, document: {}, total: 0 };
    for (const k of WIN_KEYS) out.window[k] = 0;
    for (const k of DOC_KEYS) out.document[k] = 0;
    for (const r of S.listeners) {
      if (r.removed || !out[r.target]) continue;
      out[r.target][r.key] = (out[r.target][r.key] || 0) + 1;
      out.total += 1;
    }
    return out;
  };
  const observers = () => ({ active: S.observers.active, created: S.observers.created, observeCalls: S.observers.records.reduce((s, r) => s + r.targets.length, 0) });
  const intervalState = () => {
    const act = S.intervals.filter((r) => !r.cleared);
    const byMs = {};
    for (const r of act) byMs[String(r.ms)] = (byMs[String(r.ms)] || 0) + 1;
    return { active: act.length, liveHeartbeat: byMs['10000'] || 0, byMs: byMs };
  };
  const styles = () => ({
    themeStyleNodes: document.querySelectorAll('style[data-sb-theme-css]').length,
    pinStyleNodes: document.querySelectorAll('style[data-sb-pin-style]').length,
    styleNodes: document.querySelectorAll('style[data-sb-theme-css], style[data-sb-pin-style]').length,
  });
  const key = (k) => new KeyboardEvent('keydown', { key: k, code: 'Digit' + k, bubbles: true, cancelable: true });
  const pd = (target, x, y) => {
    let ev;
    try { ev = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse', pointerId: 1, isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 1 }); }
    catch (e) { ev = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 }); }
    target.dispatchEvent(ev);
  };
  const countTarget = (prefix) => {
    const out = { total: 0, window: 0, document: 0 };
    for (const [k, v] of Object.entries(S.calls)) {
      if (k === 'total') continue;
      const parts = k.split('|');
      if (parts[1] !== prefix) continue;
      out.total += v;
      if (parts[0] === 'window') out.window += v;
      else if (parts[0] === 'document') out.document += v;
    }
    out.other = out.total - out.window - out.document;
    return out;
  };
  // Dispatch on a real target so the event follows the real path (target -> ... -> window):
  // idle keys target document.body (like typing in the composer); focused keys target the
  // focused figure/descendant so a card-level or window-level handler both see them.
  const dispatchKeydowns = (n, target) => {
    const t = target || document.body;
    S.resetCalls(); S.counting = true;
    for (let i = 0; i < n; i += 1) t.dispatchEvent(key(String((i % 9) + 1)));
    S.counting = false;
    return countTarget('keydown');
  };
  const pu = (target, x, y) => {
    let ev;
    try { ev = new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerType: 'mouse', pointerId: 1, isPrimary: true, clientX: x, clientY: y, button: 0, buttons: 0 }); }
    catch (e) { ev = new MouseEvent('pointerup', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 0 }); }
    target.dispatchEvent(ev);
  };
  // pointerdown + pointerup pairs (no click): closes press/drag trackers so cleanup is realistic.
  const dispatchPointerdowns = (n, targetFn) => {
    S.resetCalls(); S.counting = true;
    for (let i = 0; i < n; i += 1) {
      const t = targetFn(i); const x = 80 + (i % 5) * 10; const y = 80 + (i % 5) * 10;
      pd(t, x, y); pu(t, x, y);
    }
    S.counting = false;
    return countTarget('pointerdown');
  };
  const out = {};
  // ---- 8 cards, all idle ------------------------------------------------------------
  S.resetAll(); S.active = true;
  const r8 = await window.__perfRenderCards(cfg.card, cfg.width || 760, { cards: 8, sessionId: cfg.sessionId });
  await sleep(80);
  out.cards = r8.cards;
  out.stylesIdle = styles();
  out.observersIdle = observers();
  out.intervalsIdle = intervalState();
  out.listeners = collect();
  out.idle = {
    events: { keydown: 20, pointerdown: 20 },
    keydown: dispatchKeydowns(20, document.body),
    pointerdown: dispatchPointerdowns(20, () => document.body),
  };
  await sleep(140);
  // ---- focused card: activate non-latest card index 1 through a real pointerdown on its
  // figure (onRootPointerDown sets focused + focuses the root; a bare .focus() does not fire
  // focus events reliably in headless Chrome when the window itself is unfocused). Then send
  // 20 keydown to the focused element and 20 pointerdown+pointerup on a cell inside the card.
  const figs = Array.from(document.querySelectorAll('[data-sb-card]'));
  const targetFig = figs[1] || figs[0];
  const beforeFocus = collect();
  pd(targetFig, 6, 6); pu(targetFig, 6, 6);
  await sleep(260);
  await P.settle();
  let focusOk = false;
  try { focusOk = document.activeElement === targetFig || targetFig.contains(document.activeElement); } catch (e) { focusOk = false; }
  const afterFocus = collect();
  out.focus = { cardIndex: 1, focusOk: focusOk, added: afterFocus, addedCount: afterFocus.total - beforeFocus.total };
  const cell = targetFig.querySelector('[data-cell="r1c1"]') || targetFig.querySelector('[data-cell]') || targetFig;
  const keyTarget = (document.activeElement && (document.activeElement === targetFig || targetFig.contains(document.activeElement))) ? document.activeElement : targetFig;
  out.focused = {
    events: { keydown: 20, pointerdown: 20 },
    keydown: dispatchKeydowns(20, keyTarget),
    pointerdown: dispatchPointerdowns(20, () => cell),
  };
  await sleep(140);
  out.focus.stillFocused = (() => { try { return targetFig.contains(document.activeElement) || document.activeElement === targetFig; } catch (e) { return false; } })();
  // ---- unmount: cleanup check (listeners/intervals/observers/styles)
  await window.__perfUnmountCards();
  out.unmount = {
    leftoverListeners: S.listeners.filter((r) => !r.removed).length,
    leftoverIntervals: S.intervals.filter((r) => !r.cleared).length,
    leftoverObservers: S.observers.active,
    leftoverStyles: styles().styleNodes,
  };
  // ---- 7 cards differential → contribution of one latest card vs per-card (non-latest) listeners
  S.resetAll(); S.active = true;
  await window.__perfRenderCards(cfg.card, cfg.width || 760, { cards: 7, sessionId: cfg.sessionId });
  await sleep(80);
  out.listeners7 = collect();
  out.styles7 = styles();
  out.observers7 = observers();
  out.intervals7 = intervalState();
  await window.__perfUnmountCards();
  out.unmount7 = {
    leftoverListeners: S.listeners.filter((r) => !r.removed).length,
    leftoverIntervals: S.intervals.filter((r) => !r.cleared).length,
    leftoverObservers: S.observers.active,
  };
  S.active = false;
  return out;
}`

const P2_PIN_WINDOW_TYPES = ['scroll', 'resize', 'orientationchange', 'wheel', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'cardsChanged', 'sidebarOpenChanged']

async function runP2(cdp, mid, opts) {
  await evalAsync(cdp, P2_INSTALL)
  const raw = await evalAsync(cdp, '(' + P2_FN + ')(' + JSON.stringify({ card: mid.card, width: 760, sessionId: 'sess-p2' }) + ')')
  if (!raw || !raw.listeners) throw new Error('p2: page returned no listener registry')
  // Differential 8 vs 7 cards: count8 - count7 = per-non-latest-card contribution;
  // non-latest total = 7 × perCard (latest card's own listeners are identical in both renders).
  const perTypePerCard = {}
  const perTypeNonLatest = {}
  let nonLatest = 0
  for (const type of P2_PIN_WINDOW_TYPES) {
    const c8 = (raw.listeners.window && raw.listeners.window[type]) || 0
    const c7 = (raw.listeners7.window && raw.listeners7.window[type]) || 0
    const per = c8 - c7
    perTypePerCard[type] = per
    perTypeNonLatest[type] = 7 * per
    nonLatest += 7 * per
  }
  return {
    cards: raw.cards,
    styles: raw.stylesIdle,
    observers: { themeObservers: raw.observersIdle.active, created: raw.observersIdle.created, observeCalls: raw.observersIdle.observeCalls },
    intervals: { active: raw.intervalsIdle.active, liveHeartbeat: raw.intervalsIdle.liveHeartbeat, byMs: raw.intervalsIdle.byMs },
    listeners: raw.listeners,
    idle: raw.idle,
    focused: {
      cardIndex: raw.focus.cardIndex,
      // booleans become 1/0 so they appear in the flattened report / baseline table
      focusOk: raw.focus.focusOk ? 1 : 0,
      stillFocused: raw.focus.stillFocused ? 1 : 0,
      addedOnFocus: raw.focus.addedCount,
      keydown: raw.focused.keydown,
      pointerdown: raw.focused.pointerdown,
    },
    pin: { nonLatestListeners: nonLatest, perTypePerCard, perTypeNonLatest },
    unmount: raw.unmount,
    listeners7: raw.listeners7,
    unmount7: raw.unmount7,
  }
}

/* ------------------------------------------------------------------- sections */

async function runScale(cdp, scaleFixtures) {
  const raw = await evalAsync(cdp, '(' + SCALE_FN + ')(' + JSON.stringify({ cards: scaleFixtures.cards }) + ')')
  const construction = {
    midGame: 'seed/Mefr.json + 19 legal user fills (42/81) + full legal candidates in 39 empty cells (110 candidates) + 33 candidate colours; rendered at rest (default 高亮 tool, toolbar closed)',
    fullMarked: 'seed/Mefr.json + 全标候选 (23 givens, 58 empty cells, 224 candidates); rendered at rest',
    hitLayer: 'same full-marked board + mousedown selection on empty r1c2 + click 链 tab → candidate hit layer (224 hit rects) generated',
    fullAnnotated: 'same full-marked board + 30 candidate colours + 12 valid links + 2 twoNets (blue-orange / green-magenta) + click filled r1c1 (highlight 5) + select r1c2 + 候选色 mode (hit layer)',
  }
  const out = {}
  for (const key of ['midGame', 'fullMarked', 'hitLayer', 'fullAnnotated']) {
    out[key] = { construction: construction[key], ...raw[key] }
  }
  out.fixtureCheck = scaleFixtures.fixtureCheck
  out.tags = raw.tags
  return out
}

async function runInteractions(cdp, mid, opts) {
  const filledA = 'r1c2' // user-filled 9
  const filledB = 'r1c4' // user-filled 6
  const emptyA = 'r4c1'
  const emptyB = 'r4c2'
  const candCell = 'r4c3'
  // fill cells: empty cells in rows 7–9, cols 4–9 (no shared unit with candCell r4c3 → candidate toggle stays valid)
  const fillCells = mid.emptyCells.filter((c) => Number(c[1]) >= 7 && Number(c[3]) >= 4).slice(0, opts.samples + 2)
  if (fillCells.length < opts.samples) throw new Error('not enough fill cells in fixture: ' + fillCells.length)
  // autoCandidates cells: empty cells outside rows 7–9 and not used by selection/candidate probes
  const reserved = new Set([emptyA, emptyB, candCell, ...fillCells])
  const autoCells = mid.emptyCells.filter((c) => Number(c[1]) <= 6 && !reserved.has(c)).slice(0, opts.samples + 2)
  if (autoCells.length < opts.samples) throw new Error('not enough autoCandidates cells in fixture: ' + autoCells.length)
  const cfg = { samples: opts.samples, filledA, filledB, emptyA, emptyB, candCell, candDigit: '2', fillCells, autoCells }
  const results = { sideEffects: {} }
  const observed = {}
  const histories = [
    ['history18', buildDraft(mid.T, mid, 18)],
    ['history500', buildDraft(mid.T, mid, 500)],
  ]
  for (const [label, draft] of histories) {
    // seed the draft into localStorage then render the SAME card with keepStorage:true + sessionId 'perf'.
    // The chat-card draft key is sudoku-board:edit:v1:<sessionId>:<baseStateId>.
    const draftKey = 'sudoku-board:edit:v1:perf:' + mid.stateId
    await evalAsync(cdp, 'localStorage.clear(); localStorage.setItem(' + JSON.stringify(draftKey) + ', ' + JSON.stringify(draft.raw) + '); true')
    const renderRes = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(JSON.stringify(mid.card)) + ', 760, { sessionId: "perf", keepStorage: true })')
    if (!renderRes || !renderRes.ok) throw new Error('__renderCard failed for ' + label)
    await sleep(650) // mount, draft load, initial timers settle
    const info = await evalAsync(cdp, '(() => { const f = document.querySelector("figure"); const bar = f.querySelector("[data-sb-history]"); return { tag: (f.querySelector("[data-sb-tag-value]") || {}).textContent || null, historyCount: bar ? bar.getAttribute("data-sb-history-count") : null, draftKeyPresent: Object.keys(localStorage).indexOf(' + JSON.stringify(draftKey) + ') >= 0 }; })()')
    if (String(info.historyCount) !== String(draft.entries)) throw new Error(label + ': draft history not loaded (historyCount=' + info.historyCount + ', expected ' + draft.entries + ')')
    const raw = await evalAsync(cdp, '(' + INTERACTIONS_FN + ')(' + JSON.stringify(cfg) + ')')
    const actions = {}
    for (const [name, samples] of Object.entries(raw.samples)) actions[name] = { samples: samples.length, ...summarizeSamples(samples) }
    // observed real draft save-path writes (bytes + setItem ms) for edit actions; used by draft.observedSavePath
    const editNames = ['candidateToggle', 'fillDigit', 'autoCandidates', 'undo']
    const bytes = []
    const setMs = []
    for (const name of editNames) for (const smp of (raw.samples[name] || [])) if (smp.draft && smp.draft.writes > 0) { bytes.push(smp.draft.bytes); setMs.push(smp.draft.setMs) }
    observed[label] = bytes.length ? { source: 'real saveDraft() localStorage.setItem calls observed during candidateToggle/fillDigit/autoCandidates/undo samples (history grows during the run)', writes: bytes.length, medianBytes: statsMs(bytes).median, setItemMs: statsMs(setMs) } : null
    results[label] = { draftEntries: draft.entries, draftBytes: draft.raw.length, info, ...actions }
    results.sideEffects[label] = { selectionClick: raw.sideEffects.selectionClick }
  }
  return { results, observed }
}

function rebuildSummary(raw, reps) {
  const out = {}
  for (const [name, samples] of Object.entries(raw)) {
    const agg = summarizeSamples(samples)
    out[name] = { reps: samples.length, ...agg, samples: samples.map((s) => ({ tickMs: s.tickMs, frameMs: s.frameMs, mutations: s.mutations })) }
  }
  return out
}

async function runRebuild(cdp, mid, opts) {
  const reps = Math.min(3, Math.max(1, opts.samples - 4))
  const cfg = { reps, filledA: 'r1c2', filledB: 'r1c4', emptyA: 'r4c1', emptyB: 'r4c2' }
  await evalAsync(cdp, 'localStorage.clear(); true')
  const renderRes = await evalAsync(cdp, 'window.__renderCard(' + JSON.stringify(JSON.stringify(mid.card)) + ', 760)')
  if (!renderRes || !renderRes.ok) throw new Error('__renderCard failed for rebuild section')
  await sleep(650)
  const raw = await evalAsync(cdp, '(' + REBUILD_FN + ')(' + JSON.stringify(cfg) + ')')
  return { reps, ...rebuildSummary(raw, reps), note: 'fresh mid-game card, no draft, no sessionId (no network); MutationObserver on the card figure, node identity checked before/after each action; base = [data-cell] fills + grid/box/border lines + [data-sb-value] placed digits; candidate glyphs = [data-sb-candidate]; reps=' + reps }
}

async function runDraftSection(cdp, drafts, opts) {
  const cfg = { iterations: DRAFT_ITERATIONS, drafts: [{ steps: 18, raw: drafts[18].raw, entries: drafts[18].entries }, { steps: 24, raw: drafts[24].raw, entries: drafts[24].entries }, { steps: 500, raw: drafts[500].raw, entries: drafts[500].entries }] }
  const raw = await evalAsync(cdp, '(' + DRAFT_FN + ')(' + JSON.stringify(cfg) + ')')
  const out = {}
  for (const steps of [18, 24, 500]) {
    const r = raw['steps' + steps]
    out['steps' + steps] = {
      payloadBytes: r.payloadBytes,
      payloadKB: r.payloadKB,
      entries: r.entries,
      format: drafts[steps].format,
      note: 'draft payload ' + drafts[steps].format + (drafts[steps].format === 'v2' ? ' (P0 baseline saveDraft shape {v:2, base, editor, savedAt, history:{entries, current}} replicated in perf.mjs)' : " (serialized by the client's own buildDraftPayload)") + '; 开始 + ' + (r.entries - 1) + ' candidate-toggle history nodes; page-side JSON.parse once + JSON.stringify / localStorage.setItem measured over ' + DRAFT_ITERATIONS + ' iterations on this exact payload (key perf:draft:<steps>)',
      stringifyMs: statsMs(r.stringifyMs),
      setItemMs: statsMs(r.setItemMs),
      storedBytes: r.storedBytes,
      readBackOk: r.readBackOk,
      stringifySamples: r.stringifyMs.map((v) => round2(v)),
      setItemSamples: r.setItemMs.map((v) => round2(v)),
    }
  }
  // Observed real save-path writes (candidate/fill/auto/undo) for 18/500 are attached by the caller.
  return out
}

async function runSidebar(cdp, mid) {
  await evalAsync(cdp, 'localStorage.clear(); true')
  const raw = await evalAsync(cdp, '(' + SIDEBAR_FN + ')(' + JSON.stringify({ card: mid.card }) + ')')
  return raw
}

/* ---------------------------------------------------------------- report / output */

/* --------------------------------------------------------- P3 Host sync (Node) */

// Host-side sync measurement in a throwaway SUDOKU_BOARD_STATE_DIR (never ~/.dsh/state).
// Uses the plugin checkout at --host-dir (default: this plugin; baseline: the frozen
// /tmp/sb-work/p23-baseline-plugin dir) so P3 can be compared before/after. New P3
// exports (hostRuntimeStats / resetHostRuntimeStats / flushScheduledCleanup) are used
// only when present (typeof guard) so the same section runs on the pre-P3 baseline.
//
// Scenarios:
//   current-card  full GET 200 bytes; If-None-Match/If-Modified-Since -> 304 + 0-byte body;
//                 ?since=<updatedAt> -> tiny body; wrong validator -> full 200;
//                 after POSTing a new card: old validators / old since -> full 200 again.
//   sidebarSync   identical POST /sidebar twice: same process (in-memory dedupe already in
//                 P1.2 -> 0 rewrites) and on a fresh module instance sharing the state dir
//                 (baseline rewrites both files; P3 must skip on-disk -> 0).
//   cleanup       seed 50 snapshots + 150 history lines (over the 40/120 limits), POST a
//                 snapshot, observe right after the response: baseline prunes on the
//                 request path; P3 defers (store still over limits). flushScheduledCleanup()
//                 (or a short wait when absent) must then prune to the limits.
//   atomic        after all operations: no *.tmp* files left in the state dir; every
//                 remaining *.json / *.jsonl parses.
const P3_CLEANUP_SEED_SNAPSHOTS = 50
const P3_CLEANUP_SEED_HISTORY = 150

function p3Stat(file) {
  try { const st = fs.statSync(file); return { ino: st.ino, mtimeMs: st.mtimeMs, size: st.size } } catch (error) { return null }
}
function p3Rewritten(a, b) {
  if (!a || !b) return 1
  return (a.ino !== b.ino || a.mtimeMs !== b.mtimeMs) ? 1 : 0
}
function p3Walk(dir, base, out) {
  let entries = []
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch (error) { return out }
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) p3Walk(full, base, out)
    else out.push(path.relative(base, full))
  }
  return out
}

async function runP3(opts) {
  const hostDir = path.resolve(opts.hostDir || DEFAULT_HOST_DIR)
  const indexPath = path.join(hostDir, 'index.js')
  const hostClientPath = path.join(hostDir, 'client.js')
  if (!fs.existsSync(indexPath)) throw new Error('p3: index.js not found in ' + hostDir)
  if (!fs.existsSync(hostClientPath)) throw new Error('p3: client.js not found in ' + hostDir)
  const loadedHostClient = loadTargetClient(hostClientPath)
  const T = loadedHostClient.T
  const indexSource = fs.readFileSync(indexPath, 'utf8')
  const indexSha256 = crypto.createHash('sha256').update(indexSource, 'utf8').digest('hex')

  // Snapshot body for the tag/snapshot POST (built with the host dir's own client helpers).
  const seed = JSON.parse(fs.readFileSync(path.join(hostDir, 'seed', 'Mefr.json'), 'utf8'))
  const model = T.parseSpec(JSON.stringify(seed))
  let editor = T.createEditorState(model)
  editor = T.applyEditorAction(editor, { type: 'fill', cell: 'r2c1', digit: 4 })
  editor = T.applyEditorAction(editor, { type: 'candidate', cell: 'r2c2', digit: 2 })
  const display = T.editorToModel(model, editor)
  const snap = T.makeSnapshot(model, editor, display, 'record')
  const snapshotBody = { purpose: 'record', stateId: snap.stateId, snapshot: snap }
  const card = JSON.parse(fs.readFileSync(path.join(hostDir, 'seed', 'current-board.json'), 'utf8'))
  const card2 = Object.assign({}, card, { subtitle: String(card.subtitle || card.title || '') + ' · P3' })
  const liveState = {
    stateId: 'deadbeef', purpose: 'live', values: { r1c1: 5 },
    valuesText: '5' + '.'.repeat(80), summary: '进行中 · 1/81 格 · 候选 0 格 · 边界 0 条', edited: false,
  }
  const sidebarBody = { sessionId: 'sess-p3', state: liveState }

  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-perf-p3-'))
  const prevEnv = process.env.SUDOKU_BOARD_STATE_DIR
  process.env.SUDOKU_BOARD_STATE_DIR = stateDir

  const mkCtx = () => {
    const routes = []
    const ctx = {
      effect(fn) { const dispose = fn(); return typeof dispose === 'function' ? dispose : () => {} },
      webServer: { register(options) { routes.push(options); return () => {} } },
      inject(names, cb) { cb({ effect(fn) { fn() }, systemPrompt: { section() { return () => {} } } }) },
      tools: { register() { return () => {} } },
      commands: { register() { return () => {} } },
      on() { return () => {} },
    }
    return { ctx, routes }
  }
  const makeHandler = (routes) => {
    if (!routes.length || typeof routes[0].handler !== 'function') throw new Error('p3: host did not register a webServer route')
    return routes[0].handler
  }
  // Fake req/res pair equivalent to test/host.test.mjs, but capturing headers + exact bytes.
  const makeRequest = (handler) => async (method, url, body, headers) => {
    const out = { status: 0, headers: {}, body: '' }
    const res = {
      statusCode: 0,
      writeHead(status, hdrs) {
        out.status = status
        if (hdrs && typeof hdrs === 'object') for (const [k, v] of Object.entries(hdrs)) out.headers[String(k).toLowerCase()] = v
        return res
      },
      setHeader(k, v) { out.headers[String(k).toLowerCase()] = v; return res },
      getHeader(k) { return out.headers[String(k).toLowerCase()] },
      removeHeader(k) { delete out.headers[String(k).toLowerCase()]; return res },
      end(chunk) {
        if (chunk !== undefined && chunk !== null && !(typeof chunk === 'object' && chunk !== null && !Buffer.isBuffer(chunk))) {
          out.body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
        }
        return res
      },
      write(chunk) { out.body += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk); return res },
      on() { return res },
    }
    const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
    req.method = method
    req.url = url
    req.headers = Object.assign({ origin: 'http://127.0.0.1:3082', host: '127.0.0.1:3082', 'content-type': 'application/json' }, headers || {})
    await handler(req, res)
    if (!out.status && res.statusCode) out.status = res.statusCode
    let json = null
    try { json = out.body ? JSON.parse(out.body) : null } catch (error) { json = null }
    return { status: out.status, headers: out.headers, body: out.body, bytes: Buffer.byteLength(out.body), json }
  }

  try {
    // ---- main host instance -----------------------------------------------------------
    const main = mkCtx()
    const host = await import(pathToFileURL(indexPath).href + '?perf-p3=' + Date.now())
    if (typeof host.apply !== 'function') throw new Error('p3: host index.js did not export apply(ctx)')
    host.apply(main.ctx)
    const request = makeRequest(makeHandler(main.routes))
    const hostExports = {
      hostRuntimeStats: typeof host.hostRuntimeStats === 'function',
      resetHostRuntimeStats: typeof host.resetHostRuntimeStats === 'function',
      flushScheduledCleanup: typeof host.flushScheduledCleanup === 'function',
    }
    if (hostExports.resetHostRuntimeStats) { try { host.resetHostRuntimeStats() } catch (error) { /* ignore */ } }

    // ---- current-card: full / conditional / ?since ------------------------------------
    const pc = await request('POST', '/sudoku-board/current-card', { card })
    const full = await request('GET', '/sudoku-board/current-card')
    const updatedAt = (full.json && full.json.updatedAt) || ''
    const etag = String(full.headers.etag || full.headers['x-etag'] || '')
    const lastModified = String(full.headers['last-modified'] || '')
    const condHeaders = {}
    if (etag) condHeaders['if-none-match'] = etag
    if (lastModified) condHeaders['if-modified-since'] = lastModified
    else if (updatedAt) condHeaders['if-modified-since'] = new Date(Date.parse(updatedAt)).toUTCString()
    const cond = await request('GET', '/sudoku-board/current-card', undefined, condHeaders)
    const mismatchHeaders = {
      'if-none-match': '"perf-not-matching-etag"',
      'if-modified-since': new Date(Math.max(0, Date.parse(updatedAt || '') - 60000)).toUTCString(),
    }
    const mismatch = await request('GET', '/sudoku-board/current-card', undefined, mismatchHeaders)
    const sinceUrl = '/sudoku-board/current-card?since=' + encodeURIComponent(updatedAt)
    const since = await request('GET', sinceUrl)
    // change the current card, then the old validators / old since must return the full new card
    await sleep(12)
    const pc2 = await request('POST', '/sudoku-board/current-card', { card: card2 })
    const updatedAt2 = (pc2.json && pc2.json.updatedAt) || ''
    const staleCond = await request('GET', '/sudoku-board/current-card', undefined, condHeaders)
    const staleSince = await request('GET', sinceUrl)
    const fullNonEmpty = full.bytes > 200
    const currentCard = {
      fullStatus: full.status,
      fullBytes: full.bytes,
      fullSource: (full.json && full.json.source) || '',
      etagPresent: etag ? 1 : 0,
      lastModifiedPresent: lastModified ? 1 : 0,
      conditionalStatus: cond.status,
      conditionalBytes: cond.bytes,
      conditionalHeadersSent: Object.keys(condHeaders).length,
      notModifiedFailures: (cond.status === 304 && cond.bytes === 0) ? 0 : 1,
      mismatchStatus: mismatch.status,
      mismatchBytes: mismatch.bytes,
      mismatchFailures: (mismatch.status === 200 && mismatch.bytes >= Math.floor(full.bytes * 0.8)) ? 0 : 1,
      sinceStatus: since.status,
      sinceBytes: since.bytes,
      sinceHasCard: since.json && since.json.card ? 1 : 0,
      sinceTinyFailures: (since.status === 200 && since.bytes <= 256 && !(since.json && since.json.card)) ? 0 : 1,
      staleCondStatus: staleCond.status,
      staleCondBytes: staleCond.bytes,
      staleCondFailures: (staleCond.status === 200 && staleCond.bytes >= Math.floor(full.bytes * 0.8) && updatedAt2 && updatedAt2 !== updatedAt) ? 0 : 1,
      staleSinceStatus: staleSince.status,
      staleSinceBytes: staleSince.bytes,
      staleSinceFailures: (staleSince.status === 200 && staleSince.bytes >= Math.floor(full.bytes * 0.8) && staleSince.json && staleSince.json.card && staleSince.json.updatedAt === updatedAt2) ? 0 : 1,
      postOk: (pc.status === 200 && pc2.status === 200 && updatedAt2 && updatedAt2 !== updatedAt) ? 1 : 0,
    }

    // ---- sidebar identical POST: same process + fresh module instance -------------------
    const sidebarFile = path.join(stateDir, 'sidebar.json')
    const sidebarPerFile = path.join(stateDir, 'sidebar-sess-p3.json')
    const sp1 = await request('POST', '/sudoku-board/sidebar', sidebarBody)
    const st1 = { main: p3Stat(sidebarFile), per: p3Stat(sidebarPerFile) }
    await sleep(20)
    const sp2 = await request('POST', '/sudoku-board/sidebar', sidebarBody)
    const st2 = { main: p3Stat(sidebarFile), per: p3Stat(sidebarPerFile) }
    const sameProcessRewrites = p3Rewritten(st1.main, st2.main) + p3Rewritten(st1.per, st2.per)
    // fresh module instance on the same state dir (simulates a host restart / old client retry):
    const second = mkCtx()
    const host2 = await import(pathToFileURL(indexPath).href + '?perf-p3-fresh=' + Date.now())
    host2.apply(second.ctx)
    const request2 = makeRequest(makeHandler(second.routes))
    await sleep(20)
    const sp3 = await request2('POST', '/sudoku-board/sidebar', sidebarBody)
    const st3 = { main: p3Stat(sidebarFile), per: p3Stat(sidebarPerFile) }
    const freshInstanceRewrites = p3Rewritten(st1.main, st3.main) + p3Rewritten(st1.per, st3.per)
    const sidebarSync = {
      sameProcessStatus: sp2.status,
      sameProcessRewrites,
      sameProcessUnchanged: sp2.json && sp2.json.unchanged === true ? 1 : 0,
      freshInstanceStatus: sp3.status,
      freshInstanceRewrites,
      filesCompared: 2,
    }

    // ---- cleanup-on-request: seed over-limit store, POST snapshot, read before/after flush
    const snapDir = path.join(stateDir, 'snapshots')
    fs.mkdirSync(snapDir, { recursive: true })
    for (let i = 0; i < P3_CLEANUP_SEED_SNAPSHOTS; i += 1) {
      const id = 'a' + i.toString(16).padStart(7, '0')
      fs.writeFileSync(path.join(snapDir, id + '.json'), JSON.stringify({
        stateId: id, puzzle: 'Mefr', ref: '@Mefr#' + id + ':record', purpose: 'record',
        receivedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), values: {},
      }, null, 2) + '\n')
    }
    let historyText = ''
    for (let i = 0; i < P3_CLEANUP_SEED_HISTORY; i += 1) {
      const id = 'a' + (i % P3_CLEANUP_SEED_SNAPSHOTS).toString(16).padStart(7, '0')
      historyText += JSON.stringify({ at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), stateId: id, purpose: 'record', ref: '@Mefr#' + id + ':record', puzzle: 'Mefr' }) + '\n'
    }
    fs.writeFileSync(path.join(stateDir, 'history.jsonl'), historyText)
    const countStore = () => {
      let snapshots = 0
      try { snapshots = fs.readdirSync(snapDir).filter((name) => /^[0-9a-f]{8}\.json$/.test(name)).length } catch (error) { snapshots = 0 }
      let history = 0
      try { history = fs.readFileSync(path.join(stateDir, 'history.jsonl'), 'utf8').split('\n').filter(Boolean).length } catch (error) { history = 0 }
      return { snapshots, history }
    }
    const seeded = countStore()
    if (hostExports.resetHostRuntimeStats) { try { host.resetHostRuntimeStats() } catch (error) { /* ignore */ } }
    const snapPost = await request('POST', '/sudoku-board/snapshot', snapshotBody)
    const afterPost = countStore()
    const prunedOnRequest = (afterPost.snapshots < seeded.snapshots + 1 || afterPost.history < seeded.history + 1) ? 1 : 0
    const deferredAfterPost = (afterPost.snapshots > 40 || afterPost.history > 120) ? 1 : 0
    let flushPresent = hostExports.flushScheduledCleanup ? 1 : 0
    const flushFn = hostExports.flushScheduledCleanup ? host.flushScheduledCleanup : (typeof host2.flushScheduledCleanup === 'function' ? host2.flushScheduledCleanup : null)
    if (flushFn) {
      try { await Promise.resolve(flushFn.call(host)) } catch (error) { /* recorded via counts */ }
    } else {
      // baseline has no deferred cleanup: give any timer a moment so the read is fair
      await sleep(80)
    }
    await sleep(80)
    const afterFlush = countStore()
    const cleanup = {
      seededSnapshots: seeded.snapshots,
      seededHistory: seeded.history,
      snapPostStatus: snapPost.status,
      afterPostSnapshots: afterPost.snapshots,
      afterPostHistory: afterPost.history,
      prunedOnRequest,
      deferredAfterPost,
      flushExportPresent: flushPresent,
      afterFlushSnapshots: afterFlush.snapshots,
      afterFlushHistory: afterFlush.history,
      flushFailures: (afterFlush.snapshots > 40 || afterFlush.history > 120) ? 1 : 0,
    }

    // ---- atomic writes + JSON integrity -------------------------------------------------
    // Scan the whole state dir for leftover temp files (P3 atomic write = tmp + rename).
    const allFiles = p3Walk(stateDir, stateDir, [])
    const tmpLeftovers = allFiles.filter((name) => /\.tmp/i.test(name) || /(^|\/)tmp[-.]/i.test(path.basename(name)) || /\.(part|partial|swp)$/i.test(name)).length
    let invalidJsonFiles = 0
    for (const rel of allFiles) {
      const full = path.join(stateDir, rel)
      let text = ''
      try { text = fs.readFileSync(full, 'utf8') } catch (error) { invalidJsonFiles += 1; continue }
      if (/\.json$/.test(rel)) {
        try { JSON.parse(text) } catch (error) { invalidJsonFiles += 1 }
      } else if (/\.jsonl$/.test(rel)) {
        for (const line of text.split('\n').filter(Boolean)) {
          try { JSON.parse(line) } catch (error) { invalidJsonFiles += 1; break }
        }
      }
    }
    const atomic = {
      tmpLeftovers,
      invalidJsonFiles,
      stateFiles: allFiles.length,
      currentCardParses: (() => { try { const c = JSON.parse(fs.readFileSync(path.join(stateDir, 'current-card.json'), 'utf8')); return c && c.card ? 1 : 0 } catch (error) { return 0 } })(),
      sidebarParses: (() => { try { const c = JSON.parse(fs.readFileSync(sidebarFile, 'utf8')); return c && c.state ? 1 : 0 } catch (error) { return 0 } })(),
    }

    // ---- optional P3 runtime stats ------------------------------------------------------
    let statsMain = null
    let statsFresh = null
    if (hostExports.hostRuntimeStats) { try { statsMain = host.hostRuntimeStats() } catch (error) { statsMain = null } }
    if (typeof host2.hostRuntimeStats === 'function') { try { statsFresh = host2.hostRuntimeStats() } catch (error) { statsFresh = null } }
    const runtimeStats = { available: (hostExports.hostRuntimeStats || typeof host2.hostRuntimeStats === 'function') ? 1 : 0, main: statsMain, fresh: statsFresh }

    return {
      host: { dir: hostDir, indexSha256, indexBytes: Buffer.byteLength(indexSource, 'utf8'), exports: hostExports },
      currentCard,
      sidebarSync,
      cleanup,
      atomic,
      runtimeStats,
      hostClient: { sha256: loadedHostClient.sha256, bytes: loadedHostClient.bytes },
    }
  } finally {
    if (prevEnv === undefined) delete process.env.SUDOKU_BOARD_STATE_DIR
    else process.env.SUDOKU_BOARD_STATE_DIR = prevEnv
    try { fs.rmSync(stateDir, { recursive: true, force: true }) } catch (error) { /* ignore */ }
  }
}

function buildBudgetReport(metrics, budgets, only) {
  const flat = flattenNumeric(metrics, '', {})
  const violations = []
  const evaluated = []
  for (const b of budgets) {
    const top = b.metric.split('.')[0]
    if (only && !only.includes(top === 'autoSinglePlan' ? 'auto1' : top)) continue
    if (!(b.metric in flat)) continue // section skipped via --only
    const cur = flat[b.metric]
    const delta = round2(cur - b.max)
    evaluated.push(b.metric)
    if (cur > b.max) violations.push({ metric: b.metric, current: cur, budget: b.max, delta, unit: b.unit, issue: b.issue, note: b.note })
  }
  // `baseline` = curated flat metric values: every budgeted metric + the medians/p90s used
  // in the before/after tables. `metrics` keeps the full per-field detail.
  const baseline = {}
  for (const b of budgets) if (b.metric in flat) baseline[b.metric] = flat[b.metric]
  const extra = [
    /^autoSinglePlan\.[A-Za-z0-9]+\.(medianMs|p90Ms)$/,
    /^boardScale\.(midGame|fullMarked|hitLayer|fullAnnotated)\.(svgElements|figureElements|candidates|hitTargets|candBoxes|links|serializedSvgBytes)$/,
    /^interactions\.history(18|500)\.[A-Za-z]+\.[A-Za-z]+\.(median|p90)$/,
    /^interactions\.sideEffects\.history(18|500)\.selectionClick\.(draftWrites|fullDraftWrites|draftBytes|posts|fullPosts|postBytes|livePosts|sidebarPosts|longTasks)$/,
    /^rebuild\.[A-Za-z]+\.(svgMutations|figMutations|svgAdded|svgRemoved|replacedSvg|replacedBase|replacedDigit|baseMutations|candidateGlyphMutations|mutatedSvgNodes|tickMs|frameMs)\.(median|p90|max)$/,
    /^draft\.steps(18|24|500)\.(payloadKB|payloadBytes)$/,
    /^draft\.steps(18|24|500)\.(stringifyMs|setItemMs)\.(median|p90)$/,
    /^sidebar\.(visible8s|hidden8s)\.(fetchGets|posts|fullPosts|postBytes|livePosts|sidebarPosts|heartbeatWrites|totalStorageOps|storageSets|draftWrites|longTasks)$/,
    /^sidebar\.(selectionClick|edit)\.(posts|fullPosts|postBytes|livePosts|sidebarPosts|heartbeatWrites|totalStorageOps|otherKeyWrites|draftWrites|fullDraftWrites|draftBytes|longTasks)$/,
    /^p2\.(listeners|listeners7)\.(window|document)\.[A-Za-z]+$/,
    /^p2\.(idle|focused)\.(keydown|pointerdown)\.(window|document|other|total)$/,
    /^p2\.(unmount|unmount7)\.(leftoverListeners|leftoverIntervals|leftoverObservers|leftoverStyles)$/,
    /^p2\.pin\.(nonLatestListeners|perTypePerCard\.[A-Za-z]+|perTypeNonLatest\.[A-Za-z]+)$/,
    /^p2\.(cards|focused\.(focusOk|stillFocused|addedOnFocus))$/,
    /^p2\.(styles\.(themeStyleNodes|pinStyleNodes|styleNodes)|observers\.(themeObservers|created|observeCalls)|intervals\.(active|liveHeartbeat))$/,
    /^p2\.intervals\.byMs\.[0-9]+$/,
    // p3 detail leaves (runtimeStats is intentionally excluded: it only exists after P3,
    // so keeping it out keeps the `baseline` map key-compatible between baseline and final).
    /^p3\.(currentCard|sidebarSync|cleanup|atomic)\./,
  ]
  for (const [key, value] of Object.entries(flat)) {
    if (key in baseline) continue
    if (extra.some((re) => re.test(key))) baseline[key] = value
  }
  return { flat, baseline, violations, evaluated }
}

function fmtBudgetLine(b, cur) {
  const curTxt = cur === undefined ? 'n/a' : String(cur)
  return '  ' + b.metric + ' = ' + curTxt + ' ' + b.unit + ' (budget ≤ ' + b.max + '; ' + b.issue + ')'
}

function printHuman(report) {
  const m = report.metrics
  const L = []
  L.push('sudoku-board perf benchmark' + (report.client.isBaseline ? '  [P0 baseline client]' : '  [client ' + report.client.sha256.slice(0, 12) + ']'))
  L.push('  client : ' + report.client.path)
  L.push('  sha256 : ' + report.client.sha256)
  if (report.env.chrome) L.push('  chrome : ' + report.env.chrome)
  L.push('  samples: interactions ' + report.env.samples + ' / action; auto1 ' + report.env.auto1Iterations + ' iters; draft ' + report.env.draftIterations + ' iters; rebuild ' + report.env.rebuildReps + ' reps')
  L.push('  time   : ' + report.durationMs + ' ms   generatedAt ' + report.generatedAt)
  L.push('')
  if (m.autoSinglePlan) {
    L.push('autoSinglePlan (Node vm, ms)')
    for (const [key, c] of Object.entries(m.autoSinglePlan)) {
      if (!c || typeof c !== 'object' || !('medianMs' in c)) continue
      L.push('  ' + key.padEnd(11) + ' median ' + String(c.medianMs).padStart(5) + '  p90 ' + String(c.p90Ms).padStart(5) + '  [' + c.actual.fills + ' fills / ' + c.actual.hidden + ' hidden / ' + c.actual.skipped + ' skipped]' + (c.correct ? '' : '  !! expected ' + JSON.stringify(c.expected) + ' actual ' + JSON.stringify(c.actual)))
    }
    L.push('')
  }
  if (m.boardScale) {
    L.push('board scale (SVG elements)')
    for (const key of ['midGame', 'fullMarked', 'hitLayer', 'fullAnnotated']) {
      const s = m.boardScale[key]
      L.push('  ' + key.padEnd(13) + ' svg ' + String(s.svgElements).padStart(4) + '  figure ' + String(s.figureElements).padStart(4) + '  cands ' + String(s.candidates).padStart(3) + '  hit ' + String(s.hitTargets).padStart(3) + '  boxes ' + String(s.candBoxes).padStart(3) + '  links ' + String(s.links).padStart(2) + '  svgKB ' + (s.serializedSvgBytes / 1024).toFixed(1))
    }
    L.push('')
  }
  if (m.interactions) {
    L.push('interactions (median / p90 ms; netTick = click→React commit excl. draft serialization; tick = click→commit+effects settled incl. any draft write; frame = click→first rAF; draftW = per-sample draft writes)')
    for (const hist of ['history18', 'history500']) {
      const h = m.interactions[hist]
      L.push('  ' + hist + '  (draft ' + (h.draftBytes / 1024).toFixed(1) + ' KB / ' + h.draftEntries + ' entries)')
      for (const [name, a] of Object.entries(h)) {
        if (!a || typeof a !== 'object' || !a.tickMs) continue
        L.push('    ' + name.padEnd(17) + ' netTick ' + String(a.netTickMs.median).padStart(5) + '/' + String(a.netTickMs.p90).padStart(5) + '  tick ' + String(a.tickMs.median).padStart(5) + '/' + String(a.tickMs.p90).padStart(5) + '  frame ' + String(a.frameMs.median).padStart(5) + '/' + String(a.frameMs.p90).padStart(5) + '  draftW ' + a.draftWrites.median + ' (full ' + a.fullDraftWrites.max + ')  svgMuts ' + a.svgMutations.median + '  baseMuts ' + a.baseMutations.max)
      }
      const se = m.interactions.sideEffects[hist].selectionClick
      L.push('    selectionClick side-effects (650ms): draftWrites ' + se.draftWrites + ' (full ' + se.fullDraftWrites + ', ' + se.draftBytes + ' B)  posts ' + se.posts + ' (full ' + se.fullPosts + ', ' + se.postBytes + ' B; live ' + se.livePosts + ', sidebar ' + se.sidebarPosts + ')  gets ' + se.gets)
    }
    L.push('')
  }
  if (m.rebuild) {
    L.push('rebuild evidence (reps; SVG mutation records / replaced svg nodes / base mutations / digit mutations & replacements)')
    for (const name of ['selectionClick', 'highlightSwitch', 'toolSwitchBasic', 'toolSwitchToHit', 'toolSwitchBack']) {
      const r = m.rebuild[name]
      if (!r) continue
      L.push('  ' + name.padEnd(17) + ' svgMuts ' + String(r.svgMutations.median).padStart(4) + '  added ' + String(r.svgAdded.median).padStart(3) + ' removed ' + String(r.svgRemoved.median).padStart(3) + ' replacedSvg ' + String(r.replacedSvg.median).padStart(3) + '  baseMuts ' + r.baseMutations.max + '  replacedBase ' + r.replacedBase.max + '  digitMuts ' + r.candidateGlyphMutations.median + '  replacedDigit ' + r.replacedDigit.max + '  figMuts ' + r.figMutations.median)
    }
    L.push('')
  }
  if (m.draft) {
    L.push('draft (page-side JSON.parse once + JSON.stringify / localStorage.setItem; format per row = client payload format)')
    for (const steps of [18, 24, 500]) {
      const d = m.draft['steps' + steps]
      L.push('  ' + String(steps).padStart(3) + ' steps [' + (d.format || 'v2') + ']: ' + String(d.payloadKB).padStart(7) + ' KB  stringify ' + String(d.stringifyMs.median).padStart(5) + ' ms (p90 ' + d.stringifyMs.p90 + ')  setItem ' + String(d.setItemMs.median).padStart(5) + ' ms (p90 ' + d.setItemMs.p90 + ')')
    }
    if (m.draft.observedSavePath) {
      for (const [k, v] of Object.entries(m.draft.observedSavePath)) {
        L.push('  observed real ' + k + ': ' + (v.bytes / 1024).toFixed(1) + ' KB per write; setItem ms median ' + v.setItemMs.median)
      }
    }
    L.push('')
  }
  if (m.sidebar) {
    const s = m.sidebar
    L.push('sidebar sync (8s windows, 420px)')
    L.push('  visible : GET ' + s.visible8s.fetchGets + '  POST ' + s.visible8s.posts + ' (' + s.visible8s.postBytes + ' B)  heartbeatWrites ' + s.visible8s.heartbeatWrites + '  longTasks ' + s.visible8s.longTasks)
    L.push('  hidden  : GET ' + s.hidden8s.fetchGets + '  POST ' + s.hidden8s.posts + ' (' + s.hidden8s.postBytes + ' B)  heartbeatWrites ' + s.hidden8s.heartbeatWrites + '  longTasks ' + s.hidden8s.longTasks + '  [sim: hidden=' + s.hidden8s.hidden + '/' + s.hidden8s.visibilityState + ', pane ' + JSON.stringify(s.hidden8s.paneRect) + ']')
    L.push('  selection click (650ms): POST ' + s.selectionClick.posts + ' (full ' + s.selectionClick.fullPosts + ', ' + s.selectionClick.postBytes + ' B)  draftWrites ' + s.selectionClick.draftWrites + '  fullDraftWrites ' + s.selectionClick.fullDraftWrites + '  otherKeyWrites ' + s.selectionClick.otherKeyWrites)
    L.push('  edit (700ms)           : POST ' + s.edit.posts + ' (full ' + s.edit.fullPosts + ', ' + s.edit.postBytes + ' B)  draftWrites ' + s.edit.draftWrites + ' (' + s.edit.draftBytes + ' B, full ' + s.edit.fullDraftWrites + ')  otherKeyWrites ' + s.edit.otherKeyWrites)
    L.push('')
  }
  if (m.p2) {
    const p = m.p2
    const winList = Object.entries(p.listeners.window).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', ')
    const docList = Object.entries(p.listeners.document).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v).join(', ')
    const pinPer = Object.entries(p.pin.perTypePerCard).filter(([, v]) => v).map(([k, v]) => k + ' ' + v).join(', ')
    L.push('p2 multi-card (8 chat cards, sessionId live-sync, idle)')
    L.push('  cards ' + p.cards + '  styles: theme ' + p.styles.themeStyleNodes + ' / pin ' + p.styles.pinStyleNodes + '  themeObservers ' + p.observers.themeObservers + '  intervals ' + p.intervals.active + ' (liveHeartbeat ' + p.intervals.liveHeartbeat + ')')
    L.push('  listeners window: ' + (winList || '-'))
    L.push('  listeners document: ' + (docList || '-'))
    L.push('  idle      20 keydown: ' + p.idle.keydown.total + ' (window ' + p.idle.keydown.window + ' / document ' + p.idle.keydown.document + ')   20 pointerdown: ' + p.idle.pointerdown.total + ' (window ' + p.idle.pointerdown.window + ' / document ' + p.idle.pointerdown.document + ')')
    L.push('  focused   card #' + p.focused.cardIndex + ': 20 keydown: ' + p.focused.keydown.total + ' (window ' + p.focused.keydown.window + ' / document ' + p.focused.keydown.document + ')   20 pointerdown: ' + p.focused.pointerdown.total + ' (window ' + p.focused.pointerdown.window + ' / document ' + p.focused.pointerdown.document + ')   focusOk ' + p.focused.focusOk + ' stillFocused ' + p.focused.stillFocused)
    L.push('  pin non-latest listeners: ' + p.pin.nonLatestListeners + ' (per non-latest card: ' + (pinPer || 'none') + ')')
    L.push('  unmount leftovers: listeners ' + p.unmount.leftoverListeners + ', intervals ' + p.unmount.leftoverIntervals + ', observers ' + p.unmount.leftoverObservers + '  [7-card: ' + p.unmount7.leftoverListeners + '/' + p.unmount7.leftoverIntervals + '/' + p.unmount7.leftoverObservers + ']')
    L.push('')
  }
  if (m.p3) {
    const p = m.p3
    const cc = p.currentCard
    const ss = p.sidebarSync
    const cl = p.cleanup
    const at = p.atomic
    L.push('p3 host sync (host dir ' + p.host.dir + '; index sha ' + p.host.indexSha256.slice(0, 12) + '; client sha ' + p.hostClient.sha256.slice(0, 12) + ')')
    L.push('  current-card: full 200 ' + cc.fullBytes + ' B (status ' + cc.fullStatus + ', etag ' + cc.etagPresent + ', last-modified ' + cc.lastModifiedPresent + '); conditional -> ' + cc.conditionalStatus + ' / ' + cc.conditionalBytes + ' B (notModifiedFailures ' + cc.notModifiedFailures + '); mismatch -> ' + cc.mismatchStatus + ' / ' + cc.mismatchBytes + ' B (failures ' + cc.mismatchFailures + ')')
    L.push('                ?since -> ' + cc.sinceStatus + ' / ' + cc.sinceBytes + ' B, hasCard ' + cc.sinceHasCard + ' (tinyFailures ' + cc.sinceTinyFailures + '); stale cond/since -> ' + cc.staleCondBytes + '/' + cc.staleSinceBytes + ' B (failures ' + cc.staleCondFailures + '/' + cc.staleSinceFailures + ')')
    L.push('  sidebar identical POST: same-process rewrites ' + ss.sameProcessRewrites + ' (unchanged flag ' + ss.sameProcessUnchanged + '); fresh-instance rewrites ' + ss.freshInstanceRewrites + ' of ' + ss.filesCompared + ' files')
    L.push('  cleanup: seeded ' + cl.seededSnapshots + ' snapshots / ' + cl.seededHistory + ' history -> right after POST ' + cl.afterPostSnapshots + '/' + cl.afterPostHistory + ' (prunedOnRequest ' + cl.prunedOnRequest + ', deferred ' + cl.deferredAfterPost + '); flush export ' + cl.flushExportPresent + '; after flush ' + cl.afterFlushSnapshots + '/' + cl.afterFlushHistory + ' (flushFailures ' + cl.flushFailures + ')')
    L.push('  atomic: tmp leftovers ' + at.tmpLeftovers + ', invalid JSON ' + at.invalidJsonFiles + ', state files ' + at.stateFiles + ', currentCardParses ' + at.currentCardParses + '/1, sidebarParses ' + at.sidebarParses + '/1')
    if (p.runtimeStats && p.runtimeStats.available) L.push('  runtime stats: ' + JSON.stringify(p.runtimeStats.main || p.runtimeStats.fresh))
    L.push('')
  }
  // Budget table: group violations first
  L.push('budgets: ' + report.budgetSummary.checked + ' checked (' + report.budgetSummary.total + ' defined), ' + report.violations.length + ' violated')
  if (report.violations.length) {
    L.push('')
    L.push('OVER BUDGET (' + report.violations.length + '):')
    for (const v of report.violations) {
      L.push('  [OVER] ' + v.metric)
      L.push('         current ' + v.current + ' ' + v.unit + '  budget ≤ ' + v.budget + ' ' + v.unit + '  delta +' + v.delta + '  (' + v.issue + ')')
      L.push('         ' + v.note)
    }
  }
  if (report.errors && report.errors.length) {
    L.push('')
    L.push('ERRORS (' + report.errors.length + '):')
    for (const e of report.errors) L.push('  [ERROR] ' + e.section + ': ' + e.message)
  }
  if (!report.violations.length && !(report.errors && report.errors.length)) {
    L.push('')
    L.push('ALL BUDGETS MET ✓')
  }
  L.push('')
  L.push('report: ' + (report.ok ? 'ok' : 'not ok') + (report.enforced ? '' : ' (--no-enforce: over-budget does not set exit code)'))
  console.log(L.join('\n'))
}

/* ---------------------------------------------------------------------- main */

async function main() {
  let opts
  try { opts = parseArgs(process.argv.slice(2)) } catch (err) {
    console.error('perf: ' + err.message)
    console.error('')
    console.error(usage())
    process.exit(2)
  }
  if (opts.help) { console.log(usage()); process.exit(0) }
  const only = opts.only
  const wants = (name) => !only || only.includes(name)
  const startedAt = Date.now()
  const errors = []
  let interactionObserved = null
  const report = {
    generatedAt: new Date().toISOString(),
    tool: 'sudoku-board perf benchmark (P0-P3)',
    client: null,
    host: null,
    env: { node: process.version, platform: process.platform + ' ' + process.arch, samples: opts.samples, auto1Iterations: AUTO1_ITERATIONS, draftIterations: DRAFT_ITERATIONS, rebuildReps: null, chrome: null, hostDir: opts.hostDir },
    durationMs: 0,
    metrics: {},
    baseline: {},
    budgets: {},
    violations: [],
    errors,
    ok: false,
    enforced: opts.enforce,
  }
  try {
    // 1) Node-side: load target client + fixtures + autoSinglePlan microbench
    const loaded = loadTargetClient(opts.client)
    const T = loaded.T
    report.client = { path: loaded.path, sha256: loaded.sha256, bytes: loaded.bytes, isBaseline: loaded.sha256 === BASELINE_CLIENT_SHA256, baselineSha256: BASELINE_CLIENT_SHA256 }
    const mid = buildMidGame(T)
    mid.T = T
    const drafts = { 18: buildDraft(T, mid, 18), 24: buildDraft(T, mid, 24), 500: buildDraft(T, mid, 500) }
    if (wants('auto1')) {
      try {
        report.metrics.autoSinglePlan = runAutoSinglePlanBench(T, AUTO1_ITERATIONS)
      } catch (err) { errors.push({ section: 'auto1', message: err && err.message ? err.message : String(err) }) }
    }
    // 2) Browser sections
    const browserSections = ['scale', 'interactions', 'rebuild', 'draft', 'sidebar', 'p2'].filter(wants)
    if (browserSections.length) {
      const deps = ensureDeps()
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-perf-harness-'))
      const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sudoku-perf-profile-'))
      let child = null
      let cdp = null
      let ws = null
      try {
        const built = await buildHarness({ deps, tmpRoot, clientPath: loaded.path })
        const chromePath = findChrome(opts.chrome)
        const port = await freePort()
        const launched = await launchChrome(chromePath, port, profileDir)
        child = launched.child
        const version = await waitForCdp(port, child, launched.getStderr)
        report.env.chrome = chromePath + (version.Browser ? ' (' + version.Browser + ')' : '')
        const pageTarget = await findPageTarget(port)
        ws = new WebSocket(pageTarget.webSocketDebuggerUrl)
        await new Promise((resolve, reject) => {
          ws.addEventListener('open', resolve, { once: true })
          ws.addEventListener('error', () => reject(new Error('CDP websocket failed to open')), { once: true })
        })
        cdp = new CDP(ws)
        await cdp.send('Page.enable')
        await cdp.send('Runtime.enable')
        await cdp.send('Log.enable')
        await cdp.send('Page.navigate', { url: pathToFileURL(built.htmlPath).href })
        let ready = false
        for (let i = 0; i < 160 && !ready; i += 1) {
          try { ready = (await evalAsync(cdp, 'typeof window.__renderCard === "function" && window.__cardReady === true')) === true } catch { /* still loading */ }
          if (!ready) await sleep(80)
        }
        if (!ready) throw new Error('harness did not become ready' + (cdp.errorEvents.length ? ': ' + cdp.errorEvents.map((e) => e.text).join(' | ') : ''))
        await evalAsync(cdp, PAGE_INSTALL)

        if (wants('scale')) {
          try {
            const fixtures = buildScaleFixtures(T, mid)
            report.metrics.boardScale = await runScale(cdp, fixtures)
          } catch (err) { errors.push({ section: 'scale', message: err && err.message ? err.message : String(err) }) }
        }
        if (wants('interactions')) {
          try {
            const ir = await runInteractions(cdp, mid, opts)
            report.metrics.interactions = ir.results
            interactionObserved = ir.observed
          } catch (err) { errors.push({ section: 'interactions', message: err && err.message ? err.message : String(err) }) }
        }
        if (wants('rebuild')) {
          try {
            report.env.rebuildReps = Math.min(3, Math.max(1, opts.samples - 4))
            report.metrics.rebuild = await runRebuild(cdp, mid, opts)
          } catch (err) { errors.push({ section: 'rebuild', message: err && err.message ? err.message : String(err) }) }
        }
        if (wants('draft')) {
          try {
            report.metrics.draft = await runDraftSection(cdp, drafts, opts)
          } catch (err) { errors.push({ section: 'draft', message: err && err.message ? err.message : String(err) }) }
        }
        if (wants('sidebar')) {
          try {
            report.metrics.sidebar = await runSidebar(cdp, mid)
          } catch (err) { errors.push({ section: 'sidebar', message: err && err.message ? err.message : String(err) }) }
        }
        if (wants('p2')) {
          try {
            report.metrics.p2 = await runP2(cdp, mid, opts)
          } catch (err) { errors.push({ section: 'p2', message: err && err.message ? err.message : String(err) }) }
        }
        // Page errors are diagnostics; the game client logs nothing on these paths, so surface them.
        if (cdp.errorEvents.length) {
          report.pageErrors = cdp.errorEvents.slice(0, 10)
        }
        if (opts.keep) console.log('perf: kept harness ' + tmpRoot + ' and profile ' + profileDir)
      } finally {
        try { if (ws && ws.readyState === 1) ws.close() } catch { /* ignore */ }
        try { if (child && child.pid) { try { process.kill(-child.pid, 'SIGKILL') } catch { try { child.kill('SIGKILL') } catch { /* ignore */ } } } } catch { /* ignore */ }
        await sleep(150)
        if (!opts.keep) {
          for (const dir of [tmpRoot, profileDir]) {
            try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 }) } catch { /* best effort */ }
          }
        }
      }
    }
    // 3) Node-side: P3 Host sync / conditional GET / write skipping / deferred cleanup / atomic
    if (wants('p3')) {
      try {
        const p3 = await runP3(opts)
        report.metrics.p3 = p3
        report.host = { dir: p3.host.dir, indexSha256: p3.host.indexSha256, indexBytes: p3.host.indexBytes, clientSha256: p3.hostClient.sha256 }
      } catch (err) { errors.push({ section: 'p3', message: err && err.message ? err.message : String(err) }) }
    }
  } catch (err) {
    errors.push({ section: 'main', message: err && err.stack ? String(err.stack).split('\n').slice(0, 6).join(' | ') : String(err) })
  }

  // Observed real saveDraft() writes during the measured edit clicks (bytes + setItem ms medians).
  if (report.metrics.draft && interactionObserved) {
    const observed = {}
    for (const [hist, label] of [['history18', 'steps18'], ['history500', 'steps500']]) {
      if (interactionObserved[hist]) observed[label] = interactionObserved[hist]
    }
    if (Object.keys(observed).length) report.metrics.draft.observedSavePath = observed
  }

  // Budgets
  const budgetMap = {}
  for (const b of BUDGETS) budgetMap[b.metric] = { max: b.max, direction: 'max', unit: b.unit, target: b.max, issue: b.issue, note: b.note }
  const { flat, baseline, violations, evaluated } = buildBudgetReport(report.metrics, BUDGETS, only)
  report.baseline = baseline
  report.budgets = budgetMap
  report.violations = violations
  report.budgetSummary = { checked: evaluated.length, total: BUDGETS.length, violated: violations.length }
  report.ok = violations.length === 0 && errors.length === 0
  report.enforced = opts.enforce
  report.durationMs = Date.now() - startedAt
  // autoSinglePlan correctness / idempotence is a hard failure (not a budget): surface clearly.
  const auto1 = report.metrics.autoSinglePlan
  if (auto1) {
    const bad = Object.entries(auto1).filter(([k, c]) => c && typeof c === 'object' && 'correct' in c && (!c.correct || !c.stable))
    if (bad.length) {
      errors.push({ section: 'auto1', message: 'behavior mismatch in ' + bad.map(([k, c]) => k + ' (correct=' + c.correct + ', stable=' + c.stable + ', actual=' + JSON.stringify(c.actual) + ')').join('; ') })
      report.ok = false
    }
  }
  // page errors (uncaught exceptions in the page) are also hard failures
  if (report.pageErrors && report.pageErrors.length) {
    errors.push({ section: 'page', message: report.pageErrors.map((e) => e.source + ': ' + e.text).join(' | ').slice(0, 600) })
    report.ok = false
  }

  if (opts.out) {
    try {
      fs.mkdirSync(path.dirname(opts.out), { recursive: true })
      fs.writeFileSync(opts.out, JSON.stringify(report, null, 2) + '\n')
    } catch (err) {
      errors.push({ section: 'out', message: 'could not write ' + opts.out + ': ' + (err && err.message ? err.message : String(err)) })
      report.ok = false
    }
  }
  if (opts.json) console.log(JSON.stringify(report, null, 2))
  else printHuman(report)

  const overBudget = violations.length > 0
  if (errors.length > 0) process.exit(1)
  if (overBudget && opts.enforce) process.exit(1)
  process.exit(0)
}

main().catch((err) => {
  console.error('perf: fatal: ' + (err && err.stack ? err.stack : String(err)))
  process.exit(1)
})
