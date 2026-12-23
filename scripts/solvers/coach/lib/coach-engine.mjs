// Official sudoku.coach solver/hint engine adapter.
//
// Loads the exact solver bundles served by https://sudoku.coach/zh-cn/s/Mefr
// (and mirrored under dsh/plugins/sudoku-live/public/sudoku-coach/js/):
//   jCfXtZs-*.js  base library (board state, constraint solver, translations)
//   jCfXtZb-*.js  technique registry + hint/step engine (class jX10, forcing nets in jX7y)
//
// The bundles are minified browser/worker scripts. They are executed inside a
// Node `vm` context with the same globals the Web Worker provides (self,
// TR, isString, ...). No browser, no network and no third-party dependency is
// needed.
//
// Public API:
//   loadOfficialCoach(options)              -> { ctx, meta }
//   buildBoard(ctx, snapshot, { mode })     -> { board, ... }
//   officialNextHint(ctx, snapshot, {mode}) -> decoded JSON result (two-pass hint algorithm)
//   officialNishioEntries(ctx, snapshot)    -> all jX1wq contradiction entries of jX10o
//   listTechniques(ctx)                     -> ordered technique table
//   readSnapshot / cellName / cellIndex / decodeCandidateId

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../../../..');

export const DEFAULT_BUNDLE_DIR = path.join(
  REPO_ROOT,
  'dsh/plugins/sudoku-live/public/sudoku-coach',
);

// Zf jX10.jX8ag: techniques that make the hint pass 1 usable even with the
// user's candidate marks cleared (candidate-independent basic steps).
export const TECHNIQUE_BASIC = ['jXv2', 'jX178', 'jXv3', 'jX10j', 'jX51u', 'jX179'];
const BASIC_SET = new Set(TECHNIQUE_BASIC);
// Forcing-chain/net family (jX10o = Nishio Forcing Chain/Net; jX7t4 disabled).
const FORCING_KEYS = new Set(['jX10o', 'jX7t4', 'jXxs', 'jX1wf']);
const UNIT_KIND = { 1: 'cell', 2: 'row', 3: 'col', 4: 'box' };

const quietConsole = { log() {}, warn() {}, error() {}, info() {}, debug() {}, time() {}, timeEnd() {} };
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);

function findBundle(dir, prefix) {
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(prefix) && f.endsWith('.js'))
    .sort();
  if (!files.length) throw new Error(`bundle ${prefix}*.js not found in ${dir}`);
  return path.join(dir, files[0]);
}

function readTranslation(bundleDir, lang) {
  const p = path.join(bundleDir, 'api/transClient', `${lang}.json`);
  return JSON.parse(fs.readFileSync(p, 'utf8')); // { lang, trans: {...} }
}

/** Load the official bundles into a Node vm sandbox. */
export function loadOfficialCoach(options = {}) {
  const bundleDir = options.bundleDir || process.env.COACH_BUNDLE_DIR || DEFAULT_BUNDLE_DIR;
  const zsPath = findBundle(path.join(bundleDir, 'js'), 'jCfXtZs-');
  const zbPath = findBundle(path.join(bundleDir, 'js'), 'jCfXtZb-');
  const zsSrc = fs.readFileSync(zsPath, 'utf8');
  const zbSrc = fs.readFileSync(zbPath, 'utf8');

  const ctx = {
    console: options.verbose ? console : quietConsole,
    performance,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    TextEncoder,
    TextDecoder,
    URL,
    atob,
    btoa,
    Date,
    Math,
    JSON,
    Promise,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    Int32Array,
    Float64Array,
    ArrayBuffer,
    DataView,
    Map,
    Set,
    WeakMap,
    Symbol,
    Reflect,
    Proxy,
    RegExp,
    Error,
    TypeError,
    RangeError,
    navigator: { hardwareConcurrency: 2, clipboard: { writeText: () => Promise.resolve() } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    location: { origin: 'https://sudoku.coach', href: 'https://sudoku.coach/zh-cn/s/Mefr' },
    isString: (x) => typeof x === 'string' || x instanceof String,
    isNumber: (x) => typeof x === 'number',
    isBoolean: (x) => typeof x === 'boolean',
    isFunction: (x) => typeof x === 'function',
  };
  ctx.self = ctx;
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.createContext(ctx);

  vm.runInContext(zsSrc, ctx, { filename: zsPath });
  vm.runInContext(zbSrc, ctx, { filename: zbPath });

  const zh = readTranslation(bundleDir, 'zh-cn');
  const en = readTranslation(bundleDir, 'en');
  ctx.__translations = { 'zh-cn': zh, en };

  // Worker bootstrap equivalent of jCfXtZbs-*.js, plus the shipped play-page
  // defaults ("Consider Candidates: on" -> jX1nu=false, jX1w9=true, jX287=false;
  // see Zb jX32o.jX3d and Zf jX3ej).
  vm.runInContext(
    `
    globalThis.jX3 = {};
    jX3.jX62 = new jXrt(true);
    jX3.jX81w = '#ffffff';
    jX3we();
    jX3.jXq = { theme: 0, colourMode: 0 };
    jX3.jXfl = {};
    jX3.jX62.jXt6 = {
      jX336: false, jX1nu: false, jX1w9: true, jX287: false,
      jX3rl: {}, jXq: jX3.jXq, jXfl: jX3.jXfl,
    };
    `,
    ctx,
  );
  ctx.jX168.jX1lw = zh;

  // Instrument jX7y (forcing chain/net executor) so the winning instance and
  // its contradiction chains can be inspected after the official engine runs.
  const Orig7y = ctx.jX7y;
  ctx.jX7y = function InstrumentedJX7y(...args) {
    const inst = new Orig7y(...args);
    ctx.__lastJX7y = inst;
    return inst;
  };
  ctx.__resetJX7y = () => {
    ctx.__lastJX7y = null;
  };

  return {
    ctx,
    meta: {
      engine: 'sudoku.coach',
      bundleDir,
      zs: { file: path.basename(zsPath), sha256_16: sha256(zsSrc) },
      zb: { file: path.basename(zbPath), sha256_16: sha256(zbSrc) },
      zh,
      en,
    },
  };
}

export function cellName(idx) {
  return `r${Math.floor(idx / 9) + 1}c${(idx % 9) + 1}`;
}

export function cellIndex(name) {
  const m = /^r([1-9])c([1-9])$/.exec(String(name));
  if (!m) throw new Error(`bad cell name: ${name}`);
  return (Number(m[1]) - 1) * 9 + (Number(m[2]) - 1);
}

export function decodeCandidateId(id) {
  const n = Number(id);
  return { cellIndex: n % 81, digit: Math.floor(n / 81), cell: cellName(n % 81) };
}

function peersOf(i) {
  const r = Math.floor(i / 9);
  const c = i % 9;
  const set = new Set();
  for (let x = 0; x < 9; x++) {
    if (x !== c) set.add(r * 9 + x);
    if (x !== r) set.add(x * 9 + c);
  }
  const br = Math.floor(r / 3) * 3;
  const bc = Math.floor(c / 3) * 3;
  for (let rr = br; rr < br + 3; rr++) for (let cc = bc; cc < bc + 3; cc++) {
    const j = rr * 9 + cc;
    if (j !== i) set.add(j);
  }
  return set;
}
const PEERS = Array.from({ length: 81 }, (_, i) => peersOf(i));

/** Read givens/values/candidates out of a sudoku-board snapshot (classic only). */
export function readSnapshot(snapshot, mode = 'user') {
  if (!snapshot || typeof snapshot !== 'object') throw new Error('state must be a JSON object');
  const variant = snapshot.variant || 'classic';
  if (variant !== 'classic') {
    throw new Error(`only classic snapshots are supported by this extractor (got variant=${variant})`);
  }
  const givens = Array.from({ length: 81 }, () => 0);
  const values = Array.from({ length: 81 }, () => 0);
  for (const [k, v] of Object.entries(snapshot.givens || {})) givens[cellIndex(k)] = Number(v);
  for (const [k, v] of Object.entries(snapshot.values || {})) values[cellIndex(k)] = Number(v);
  const candidates = Array.from({ length: 81 }, () => Array(10).fill(false));
  if (mode === 'full') {
    // full legal candidate set recomputed from givens + placed values only;
    // snapshot.candidates is ignored on purpose.
    const rows = Array.from({ length: 9 }, () => new Set());
    const cols = Array.from({ length: 9 }, () => new Set());
    const boxes = Array.from({ length: 9 }, () => new Set());
    for (let i = 0; i < 81; i++) {
      const v = values[i];
      if (!v) continue;
      const r = Math.floor(i / 9);
      const c = i % 9;
      const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      rows[r].add(v);
      cols[c].add(v);
      boxes[b].add(v);
    }
    for (let i = 0; i < 81; i++) {
      if (values[i]) continue;
      const r = Math.floor(i / 9);
      const c = i % 9;
      const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      for (let d = 1; d <= 9; d++) {
        if (!rows[r].has(d) && !cols[c].has(d) && !boxes[b].has(d)) candidates[i][d] = true;
      }
    }
  } else {
    // user mode: exactly the candidate marks saved on the board. Cells without
    // any marks are treated by the official engine as "any digit" (jX13u).
    for (const [k, arr] of Object.entries(snapshot.candidates || {})) {
      const i = cellIndex(k);
      for (const d of arr) if (Number(d) >= 1 && Number(d) <= 9) candidates[i][Number(d)] = true;
    }
  }
  return {
    variant,
    givens,
    values,
    candidates,
    givensText: givens.map((d) => d || 0).join(''),
    valuesText: values.map((d) => d || 0).join(''),
    givensCount: givens.filter(Boolean).length,
    valuesCount: values.filter(Boolean).length,
    candidateCells: candidates.filter((c) => c.slice(1).some(Boolean)).length,
    candidateMarks: candidates.reduce((n, c) => n + c.filter(Boolean).length, 0),
  };
}

/** Build a jX2o board state in the sandbox from snapshot data. */
export function buildBoard(ctx, snapshot, { mode = 'user' } = {}) {
  const data = readSnapshot(snapshot, mode);
  const b = new ctx.jX2o();
  b.jXtf(data.givensText);
  b.jX1ip(data.valuesText);
  for (let i = 0; i < 81; i++) {
    for (let d = 1; d <= 9; d++) if (data.candidates[i][d]) b.jXf[i].jX4z[d] = true;
  }
  return { board: b, ...data };
}

function boardCellsText(board) {
  const cells = [];
  for (let i = 0; i < 81; i++) {
    const c = board.jXf[i];
    const value = c.jX8k !== -1 ? c.jX8k : c.jXjk !== -1 ? c.jXjk : 0;
    const candidates = [];
    for (let d = 1; d <= 9; d++) if (c.jX4z[d]) candidates.push(d);
    cells.push({ cell: cellName(i), value, candidates });
  }
  return cells;
}

function diffBoards(before, after) {
  const eliminated = [];
  const placements = [];
  const additions = [];
  for (let i = 0; i < 81; i++) {
    const b = before.jXf[i];
    const a = after.jXf[i];
    const bVal = b.jX8k !== -1 ? b.jX8k : b.jXjk;
    const aVal = a.jX8k !== -1 ? a.jX8k : a.jXjk;
    if (aVal !== -1 && bVal === -1) placements.push({ cell: cellName(i), digit: aVal });
    for (let d = 1; d <= 9; d++) {
      const bc = !!b.jX4z[d];
      const ac = !!a.jX4z[d];
      if (bc && !ac) {
        if (aVal === d) continue; // placement, not a candidate elimination
        eliminated.push({ cell: cellName(i), digit: d });
      } else if (!bc && ac) {
        additions.push({ cell: cellName(i), digit: d });
      }
    }
  }
  // Split candidate removals into explicit eliminations vs auto-clean of a
  // placed digit (fill always cleans the digit from peers in the same action).
  const auto = new Set();
  for (const p of placements) {
    const pi = cellIndex(p.cell);
    for (const q of PEERS[pi]) auto.add(`${cellName(q)}:${p.digit}`);
    const cell = before.jXf[pi];
    for (let d = 1; d <= 9; d++) if (d !== p.digit && cell.jX4z[d]) auto.add(`${p.cell}:${d}`);
  }
  const eliminations = eliminated.filter((e) => !auto.has(`${e.cell}:${e.digit}`));
  const autoCleaned = eliminated.filter((e) => auto.has(`${e.cell}:${e.digit}`));
  return { eliminations, placements, autoCleaned, candidateAdditions: additions };
}

function translate(ctx, lang, text) {
  const saved = ctx.jX168.jX1lw;
  ctx.jX168.jX1lw = ctx.__translations[lang] || saved;
  try {
    return ctx.TR(text);
  } finally {
    ctx.jX168.jX1lw = saved;
  }
}

function explanationOf(ctx, board, lang) {
  const saved = ctx.jX168.jX1lw;
  ctx.jX168.jX1lw = ctx.__translations[lang] || saved;
  try {
    return board.jX214();
  } finally {
    ctx.jX168.jX1lw = saved;
  }
}

const stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

function decodeBoard(ctx, x) {
  if (!x) return null;
  if (typeof x === 'string') return new ctx.jX2o(x);
  return x;
}

function techniqueMeta(ctx, key) {
  const map = ctx.jX10.jX56;
  const t = map[key];
  if (!t) return { key, name: key, nameZh: key, tier: null };
  return {
    key,
    internal: t.jX2m8,
    category: t.jXnu || null,
    name: t.jX1f,
    nameZh: translate(ctx, 'zh-cn', t.jX1f),
    tier: t.jXmi, // jXmi = tier (0..6; 7 = trial and error)
    subRank: t.jX6m1,
    registrationIndex: t.jX51n,
    defaultEnabled: t.jX3rt,
    lesson: t.jX1o0 || null,
    tags: t.jX1gv || [],
  };
}

function decodeUnit(kind, cells, digit) {
  if (kind === 'cell') return { kind: 'cell', cell: cells[0], cells: [cells[0]] };
  const ci = cells.map(cellIndex);
  const rows = new Set(ci.map((i) => Math.floor(i / 9)));
  const cols = new Set(ci.map((i) => i % 9));
  const boxes = new Set(ci.map((i) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3)));
  if (kind === 'row' && rows.size === 1) {
    const r = [...rows][0];
    const unitCells = Array.from({ length: 9 }, (_, c) => cellName(r * 9 + c));
    return { kind: 'row', index: r + 1, label: `row ${r + 1}`, digit, cells: unitCells };
  }
  if (kind === 'col' && cols.size === 1) {
    const c = [...cols][0];
    const unitCells = Array.from({ length: 9 }, (_, r) => cellName(r * 9 + c));
    return { kind: 'col', index: c + 1, label: `col ${c + 1}`, digit, cells: unitCells };
  }
  if (kind === 'box' && boxes.size === 1) {
    const b = [...boxes][0];
    const br = Math.floor(b / 3) * 3;
    const bc = (b % 3) * 3;
    const unitCells = [];
    for (let r = br; r < br + 3; r++) for (let c = bc; c < bc + 3; c++) unitCells.push(cellName(r * 9 + c));
    return { kind: 'box', index: b + 1, label: `box ${b + 1}`, digit, cells: unitCells };
  }
  return { kind, cells, digit };
}

/** Reconstruct one ordered candidate chain (root = start candidate -> target). */
function chainPath(node) {
  const nodes = [];
  let cur = node;
  while (cur && cur.jX4c !== undefined && nodes.length < 64) {
    nodes.push(cur);
    const kids = cur.jX7z || [];
    if (!kids.length) break;
    cur = kids[0];
  }
  nodes.reverse();
  return nodes.map((n) => {
    const c = decodeCandidateId(n.jX4c);
    return {
      candidate: `${c.cell}:${c.digit}`,
      cell: c.cell,
      digit: c.digit,
      truth: n.jXei % 2 === 0, // even parity = forced true under the assumption
    };
  });
}

function classifyEdge(prev, next, beforeCells) {
  if (prev.cell === next.cell) return { relation: 'weak', reason: 'same-cell exclusivity' };
  if (prev.digit === next.digit) {
    const a = cellIndex(prev.cell);
    const b = cellIndex(next.cell);
    const ar = Math.floor(a / 9);
    const ac = a % 9;
    const br = Math.floor(b / 9);
    const bc = b % 9;
    const ab = Math.floor(ar / 3) * 3 + Math.floor(ac / 3);
    const bb = Math.floor(br / 3) * 3 + Math.floor(bc / 3);
    const units = [];
    if (ar === br) units.push({ kind: 'row', index: ar + 1 });
    if (ac === bc) units.push({ kind: 'col', index: ac + 1 });
    if (ab === bb) units.push({ kind: 'box', index: ab + 1 });
    for (const u of units) {
      const cells = beforeCells.filter((c) => {
        const i = cellIndex(c.cell);
        const r = Math.floor(i / 9);
        const cl = i % 9;
        const bx = Math.floor(r / 3) * 3 + Math.floor(cl / 3);
        if (u.kind === 'row') return r === u.index - 1;
        if (u.kind === 'col') return cl === u.index - 1;
        return bx === u.index - 1;
      });
      const places = cells.filter((c) => c.candidates.includes(prev.digit)).length;
      if (places === 2) {
        return {
          relation: 'strong',
          reason: `${u.kind} ${u.index}: digit ${prev.digit} has exactly two candidate cells (${prev.cell}, ${next.cell})`,
        };
      }
    }
    return { relation: 'weak', reason: 'same-digit peers (more than two candidate cells in every shared unit)' };
  }
  return { relation: 'unknown', reason: 'not a direct cell/digit link' };
}

/**
 * Extract the contradiction net / chains of a forcing-chain step from the
 * instrumented jX7y instance (jX1wq entries, jXvd.jX36g chains, jXmn candidates).
 */
export function extractForcingNet(ctx, capture, beforeBoard, afterBoard) {
  if (!capture || !capture.jX1wq || !capture.jX1wq.length) return null;
  if (capture.jXlw !== 'jX10o' && capture.jXlw !== 'jXxs') return null;
  const beforeCells = boardCellsText(beforeBoard);
  const entries = capture.jX1wq.map((w) => {
    const [rawStart, rawKind, candSet, chainLen] = w;
    const start = decodeCandidateId(rawStart);
    const allIds = candSet.jX1b ? candSet.jX1b() : [];
    const actualIds = allIds.filter((id) => Math.floor(id / 81) >= 1); // jXmn ∩ jX52y (skip cell digit-0 sentinel)
    const candidates = actualIds.map((id) => decodeCandidateId(id));
    return { rawStart, rawKind, kind: UNIT_KIND[rawKind] || 'unknown', start, candidates, chainLen, allIds };
  });
  // jX52e sorts jX1wq by jX1wq[3] (chain length) before taking the first entry.
  entries.sort((a, b) => a.chainLen - b.chainLen);
  const best = entries[0];
  const chains = [];
  const g = capture.jXvd && capture.jXvd.jX36g ? capture.jXvd.jX36g[best.rawStart] : null;
  for (const c of best.candidates) {
    const targetId = c.cellIndex + c.digit * 81;
    const chain = g ? g[targetId] : null;
    if (!chain) continue;
    const steps = chainPath(chain);
    const links = [];
    for (let i = 1; i < steps.length; i++) {
      links.push({ from: steps[i - 1].candidate, to: steps[i].candidate, ...classifyEdge(steps[i - 1], steps[i], beforeCells) });
    }
    chains.push({
      target: `${c.cell}:${c.digit}`,
      targetCell: c.cell,
      targetDigit: c.digit,
      forcedFalse: true,
      cellsInvolved: new Set(steps.map((s) => s.cell)).size,
      steps,
      links,
    });
  }
  const cellsInvolved = new Set();
  for (const ch of chains) for (const s of ch.steps) cellsInvolved.add(s.cell);

  let unit;
  let targetCandidates;
  if (best.kind === 'cell') {
    const cell = best.candidates.length ? best.candidates[0].cell : best.start.cell;
    unit = decodeUnit('cell', [cell], null);
    targetCandidates = beforeCells[cellIndex(cell)].candidates;
  } else {
    const cells = best.candidates.map((c) => c.cell);
    const digit = best.candidates.length ? best.candidates[0].digit : null;
    unit = decodeUnit(best.kind, cells, digit);
    targetCandidates = chains.map((c) => c.target);
  }
  const assumed = { candidate: `${best.start.cell}:${best.start.digit}`, cell: best.start.cell, digit: best.start.digit };
  const net = {
    form: best.kind === 'cell' ? 'cell-empty' : 'unit-no-place',
    kind: best.kind,
    unit,
    assumedTrue: assumed,
    contradictingCandidates: best.kind === 'cell' ? targetCandidates : chains.map((c) => c.target),
    chains,
    chainLength: best.chainLen, // official jX1wq[3] = distinct cells touched by the contradiction chains
    cellsInvolved: cellsInvolved.size,
    ranking: {
      rule:
        'entries sorted stably by official chain length (jX1wq[3]) ascending; the first one is returned by jX52e. ' +
        'Start candidates are scanned cell-major (cell 0..80, digit 1..9); units of a false candidate are checked row -> column -> box -> cell.',
      entries: entries.map((e) => ({
        start: `${e.start.cell}:${e.start.digit}`,
        kind: e.kind,
        unitIndex: e.kind === 'cell' ? null : e.candidates[0]?.cell ?? null,
        digit: e.kind === 'cell' ? null : e.candidates[0]?.digit ?? null,
        chainLength: e.chainLen,
        targets: e.candidates.map((c) => `${c.cell}:${c.digit}`),
      })),
    },
  };
  net.summaryZh = netSummaryZh(net);
  net.summaryEn = netSummaryEn(net);
  return net;
}

function truthWord(zh, t) {
  return zh ? (t ? '真' : '假') : t ? 'true' : 'false';
}

function netSummaryZh(net) {
  const s = net.assumedTrue;
  const become = (ch) => ch.steps.map((st, i) => (i === 0 ? `${st.candidate} 为真` : `${st.candidate} 为${st.truth ? '真' : '假'}`)).join(' → ');
  const chains = net.chains.map((ch) => `  • ${become(ch)}`).join('\n');
  const u = net.unit;
  let concl;
  if (net.kind === 'cell') {
    const cands = net.contradictingCandidates.join('、');
    concl = `于是 ${u.cell} 的候选 ${cands} 全部为假，该格没有任何候选可填，矛盾。因此假设不成立，排除 ${s.candidate}。`;
  } else {
    const cands = net.contradictingCandidates.join('、');
    concl = `于是 ${u.label} 中数字 ${u.digit} 的全部候选（${cands}）都为假，${u.label} 没有位置可以放 ${u.digit}，矛盾。因此假设不成立，排除 ${s.candidate}。`;
  }
  return `假设 ${s.candidate} 为真（红），沿强/弱链推导：\n${chains}\n${concl}`;
}

function netSummaryEn(net) {
  const s = net.assumedTrue;
  const become = (ch) => ch.steps.map((st, i) => (i === 0 ? `${st.candidate} is true` : `${st.candidate} is ${st.truth ? 'true' : 'false'}`)).join(' → ');
  const chains = net.chains.map((ch) => `  - ${become(ch)}`).join('\n');
  const u = net.unit;
  let concl;
  if (net.kind === 'cell') {
    concl = `So every candidate of ${u.cell} (${net.contradictingCandidates.join(', ')}) is false; the cell would have no candidate left, contradiction. Hence the assumption fails and ${s.candidate} is eliminated.`;
  } else {
    concl = `So every candidate for digit ${u.digit} in ${u.label} (${net.contradictingCandidates.join(', ')}) is false; ${u.label} would have no place for ${u.digit}, contradiction. Hence the assumption fails and ${s.candidate} is eliminated.`;
  }
  return `Assume ${s.candidate} is true (red), then propagate along strong/weak links:\n${chains}\n${concl}`;
}

/** Turn one raw engine result into our JSON structure. */
function summarizeResult(ctx, rawRes, capture) {
  if (!rawRes) return { ok: false, error: 'NO_RESULT' };
  if (rawRes.jX156) return { ok: false, error: rawRes.jX156 };
  const key = rawRes.jX5nv;
  const tm = techniqueMeta(ctx, key);
  const before = decodeBoard(ctx, rawRes.jXe1);
  const after = decodeBoard(ctx, rawRes.jX15h);
  const diff = diffBoards(before, after);
  const x = before.jXx;
  const isForcing = FORCING_KEYS.has(key);
  const displayLabel = x.jXao || tm.name; // hint header = TR(jX10.jX1wg(board)) = jXx.jXao || jX56[key].jX1f
  const explanationZhHtml = explanationOf(ctx, before, 'zh-cn');
  const explanationEnHtml = explanationOf(ctx, before, 'en');
  const result = {
    ok: true,
    technique: displayLabel,
    techniqueZh: translate(ctx, 'zh-cn', displayLabel),
    techniqueKey: key,
    techniqueInfo: {
      ...tm,
      registryName: tm.name,
      registryNameZh: tm.nameZh,
      hintLabel: displayLabel,
      hintLabelZh: translate(ctx, 'zh-cn', displayLabel),
    },
    tier: tm.tier,
    explanationKey: x.jX67 || null,
    explanation: stripHtml(explanationZhHtml),
    explanationHtml: explanationZhHtml,
    explanationEn: stripHtml(explanationEnHtml),
    explanationEnHtml,
    eliminations: diff.eliminations,
    placements: diff.placements,
    autoCleaned: diff.autoCleaned,
    candidateAdditions: diff.candidateAdditions,
    meta: {
      jXx: {
        jX2g: x.jX2g,
        jXao: x.jXao,
        jX67: x.jX67,
        jX86: x.jX86,
        jXaf: x.jXaf,
        jXaq: x.jXaq,
        jXa4: x.jXa4,
        jX31: x.jX31,
        jX4s: x.jX4s,
      },
    },
    raw: { jX5nv: key, jX3fb: rawRes.jX3fb, meta: x },
  };
  if (isForcing) {
    const net = extractForcingNet(ctx, capture, before, after);
    result.net = net;
    result.chain = net ? { chains: net.chains, chainLength: net.chainLength } : null;
    if (net) result.start = net.assumedTrue;
    else if (Array.isArray(x.jXa4) && x.jXa4.length) {
      const c = decodeCandidateId(x.jXa4[0]);
      result.start = { candidate: `${c.cell}:${c.digit}`, cell: c.cell, digit: c.digit };
    } else result.start = null;
    result.pattern = null;
  } else {
    result.start = null;
    result.chain = null;
    result.net = null;
    const cells = Array.isArray(x.jXa4)
      ? x.jXa4.map((c) => cellName(Number(c))).filter((c) => /^r[1-9]c[1-9]$/.test(c))
      : [];
    const digits = Array.isArray(x.jXaf) ? x.jXaf.map(Number).filter((n) => n >= 1 && n <= 9) : [];
    const regionCells = Array.isArray(x.jXaq) ? x.jXaq.map((c) => cellName(Number(c))).filter((c) => /^r[1-9]c[1-9]$/.test(c)) : [];
    result.pattern = {
      cells,
      digits,
      regionCells,
      // group region cells into 9-cell units when possible (e.g. hidden pair box)
      units: regionCells.length && regionCells.length % 9 === 0
        ? Array.from({ length: regionCells.length / 9 }, (_, k) => ({ cells: regionCells.slice(k * 9, k * 9 + 9) }))
        : regionCells.length
          ? [{ cells: regionCells }]
          : [],
      raw: { jXaf: x.jXaf, jXaq: x.jXaq, jXa4: x.jXa4 },
    };
  }
  return result;
}

function passSummary(ctx, p) {
  if (!p) return null;
  const r = p.res || null;
  if (!r) return { ok: false, error: 'NO_RESULT' };
  if (r.jX156) return { ok: false, error: r.jX156 };
  const tm = techniqueMeta(ctx, r.jX5nv);
  return {
    ok: true,
    techniqueKey: r.jX5nv,
    technique: tm.name,
    techniqueZh: tm.nameZh,
    tier: tm.tier,
    basic: BASIC_SET.has(r.jX5nv),
  };
}

/**
 * Run the official two-pass hint algorithm and decode everything into JSON.
 *
 * Zf jX2em.jX4a5 (hint init) logic replicated:
 *   pass 1: clone current board, jX288() clears ALL candidate marks -> solver
 *           rebuilds full legal candidates (jX13u fills every empty-mark cell
 *           with 1..9, jXv2 cleans against placed digits = "full candidates").
 *   pass 1 is used iff it returns a basic step (jX10.jX8ag):
 *     jXv2 eliminateCandidates, jX178 lastDigit, jXv3/jX10j/jX51u hidden single,
 *     jX179 naked single.
 *   otherwise pass 2 runs on the selected candidate-mode board (user marks in
 *   mode "user", full candidates in mode "full") and its first finding wins.
 */
export function officialNextHint(ctx, snapshot, { mode = 'user', solution } = {}) {
  if (mode !== 'user' && mode !== 'full') throw new Error(`mode must be user|full (got ${mode})`);
  const built = buildBoard(ctx, snapshot, { mode });
  const cur = built.board;
  const ep = cur.jX1c();
  ep.jX5nu();
  const fe = ep.jX1c();
  fe.jX288();
  const solArg = solution === undefined ? undefined : Array.from(solution).map(Number);

  const runPass = (board) => {
    ctx.__resetJX7y();
    const res = ctx.jX3.jX62.jXxp(board, false, false, true, undefined, solArg);
    const capture = ctx.__lastJX7y;
    ctx.__resetJX7y();
    return { res, capture };
  };

  const pass1 = runPass(fe);
  const p1 = pass1.res;
  const p1Basic = !!p1 && !p1.jX156 && BASIC_SET.has(p1.jX5nv);
  let chosenPass = 'fullCandidates';
  let chosen = pass1;
  let pass2 = null;
  if (!p1Basic) {
    pass2 = runPass(ep);
    chosenPass = 'userCandidates';
    chosen = pass2;
  }
  const chosenRes = chosen ? chosen.res || null : null;
  const decoded = summarizeResult(ctx, chosenRes, chosen ? chosen.capture : null);
  const p1s = passSummary(ctx, pass1);
  const p2s = pass2 ? passSummary(ctx, pass2) : null;

  return {
    engine: 'sudoku.coach',
    mode,
    ...decoded,
    hintFlow: {
      rule:
        'Pass 1 always runs with candidate marks cleared (jX288 -> full legal candidates). ' +
        'Pass 1 is used only if it yields a basic step (jX10.jX8ag: ' +
        TECHNIQUE_BASIC.join(', ') +
        '); otherwise pass 2 runs on the ' +
        (mode === 'user' ? 'user candidate marks (cells without marks = any digit)' : 'full candidate board') +
        ' and its first finding is the hint.',
      pass1: p1s,
      pass2: p2s,
      chosenPass,
      chosenTechniqueKey: decoded.techniqueKey || null,
      chosenTechnique: decoded.technique || null,
    },
    input: {
      givensCount: built.givensCount,
      valuesCount: built.valuesCount,
      candidateCells: built.candidateCells,
      candidateMarks: built.candidateMarks,
      candidatesMode: mode,
    },
  };
}

/**
 * All contradiction entries of the official Nishio pass (jX7y.jX1wq) on a board.
 * Each entry: {start, kind, digit, chainLength, targets (actual candidates),
 * unitCandidates (jX52y geometric unit slice), rawStart}.
 */
export function officialNishioEntries(ctx, snapshot, { mode = 'user' } = {}) {
  const built = buildBoard(ctx, snapshot, { mode });
  const ep = built.board.jX1c();
  ep.jX5nu();
  ctx.__resetJX7y();
  const solver = new ctx.jX10(ep.jX1c(), false, false, true, true, undefined);
  const step = solver.jXxp(false, ['jX10o']);
  const inst = ctx.__lastJX7y;
  ctx.__resetJX7y();
  if (!inst || inst.jXlw !== 'jX10o') return { found: null, entries: [] };
  const entries = inst.jX1wq.map((w) => {
    const [rawStart, rawKind, candSet, chainLen] = w;
    const startC = decodeCandidateId(rawStart);
    const allIds = candSet.jX1b ? candSet.jX1b() : [];
    const actual = allIds.filter((id) => Math.floor(id / 81) >= 1 && inst.jXmn.jX73(id));
    const candidates = actual.map((id) => decodeCandidateId(id));
    return {
      start: `${startC.cell}:${startC.digit}`,
      kind: UNIT_KIND[rawKind],
      digit: candidates.length ? candidates[0].digit : null,
      chainLength: chainLen,
      targets: candidates.map((c) => `${c.cell}:${c.digit}`),
      unitCandidates: allIds.filter((id) => Math.floor(id / 81) >= 1).map((id) => `${cellName(id % 81)}:${Math.floor(id / 81)}`),
    };
  });
  return { found: step ? step.jX4o : null, entries };
}

/** Ordered technique registry (jX10.jXhg / jX10.jX56), with defaults from jX3rt. */
export function listTechniques(ctx) {
  const order = ctx.jX10.jXhg;
  const map = ctx.jX10.jX56;
  return order.map((key, i) => {
    const t = map[key];
    return {
      order: i,
      key,
      internal: t.jX2m8,
      category: t.jXnu || null,
      name: t.jX1f,
      nameZh: translate(ctx, 'zh-cn', t.jX1f),
      tier: t.jXmi, // jXmi: 0..6; 7 = trial and error
      subRank: t.jX6m1,
      registrationIndex: t.jX51n,
      defaultEnabled: t.jX3rt,
      tags: t.jX1gv || [],
      lesson: t.jX1o0 || null,
    };
  });
}
