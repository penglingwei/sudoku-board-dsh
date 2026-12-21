#!/usr/bin/env node
/**
 * HoDoKu next-step harness (fallback build by lead; see docs/solvers/hodoku-solver.md).
 *
 * Runs the real HoDoKu solver classes (Options / Sudoku2 / SudokuSolver.getHint)
 * via a tiny Java driver and prints the first hint in HoDoKu's default
 * solverSteps order.
 *
 *   node next-step.mjs --state <snapshot.json> --mode user|full --json
 *   node next-step.mjs --ref 71064506 --mode user --text
 *
 * --mode user : start from givens+values (full legal candidates) and delete the
 *               user-deleted candidates (full legal - state.candidates).
 * --mode full : only givens+values (full legal candidates).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATE_DIR = process.env.SUDOKU_STATE_DIR || path.join(os.homedir(), '.dsh', 'state', 'sudoku-board');
const JAR_CANDIDATES = [
  process.env.HODOKU_JAR,
  path.join(__dirname, 'vendor', 'HoDoKu.jar'),
  path.join(__dirname, 'vendor', 'hodoku.jar'),
  '/tmp/hk/HoDoKu.jar',
].filter(Boolean);
const BUILD_DIR = process.env.HODOKU_BUILD || path.join(__dirname, 'build');
const JAVA_SRC = path.join(__dirname, 'java', 'HodokuNext.java');

function parseArgs(argv) {
  const out = { mode: 'user', json: false, text: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '--text') out.text = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--verify' || a === '--no-find') { /* accepted for CLI symmetry */ }
    else if (a.startsWith('--')) { out[a.slice(2)] = argv[i + 1]; i++; }
  }
  return out;
}

const ALL = [];
for (let r = 1; r <= 9; r++) for (let c = 1; c <= 9; c++) ALL.push(`r${r}c${c}`);
const PEERS = new Map();
for (const cell of ALL) {
  const r = +cell[1], c = +cell[3], set = new Set();
  for (let i = 1; i <= 9; i++) { set.add(`r${r}c${i}`); set.add(`r${i}c${c}`); }
  const br = Math.floor((r - 1) / 3) * 3 + 1, bc = Math.floor((c - 1) / 3) * 3 + 1;
  for (let rr = br; rr < br + 3; rr++) for (let cc = bc; cc < bc + 3; cc++) set.add(`r${rr}c${cc}`);
  set.delete(cell);
  PEERS.set(cell, set);
}

function loadState(args) {
  if (args.state) return JSON.parse(fs.readFileSync(args.state, 'utf8'));
  if (args.ref) {
    const m = String(args.ref).match(/([0-9a-f]{8})/i);
    const id = m ? m[1].toLowerCase() : null;
    const cands = [
      path.join(STATE_DIR, 'snapshots', `${id}.json`),
      path.join(STATE_DIR, 'references', `${id}.json`),
    ];
    const f = cands.find((p) => fs.existsSync(p));
    if (!f) throw new Error(`no snapshot/reference for ${id} under ${STATE_DIR}`);
    const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
    return raw.state || raw.card || raw;
  }
  throw new Error('no state given: pass --state <file> or --ref <stateId>');
}

function valuesText(state) {
  const placed = new Map();
  for (const [k, v] of Object.entries(state.givens || {})) placed.set(k, Number(v));
  for (const [k, v] of Object.entries(state.values || {})) placed.set(k, Number(v));
  let s = '';
  for (const cell of ALL) s += placed.has(cell) ? String(placed.get(cell)) : '0';
  return s;
}

function fullLegalCandidates(state) {
  const placed = new Map();
  for (const [k, v] of Object.entries(state.givens || {})) placed.set(k, Number(v));
  for (const [k, v] of Object.entries(state.values || {})) placed.set(k, Number(v));
  const out = new Map();
  for (const cell of ALL) {
    if (placed.has(cell)) continue;
    const used = new Set();
    for (const p of PEERS.get(cell)) if (placed.has(p)) used.add(placed.get(p));
    const set = [];
    for (let d = 1; d <= 9; d++) if (!used.has(d)) set.push(d);
    out.set(cell, set);
  }
  return out;
}

function userDels(state) {
  const full = fullLegalCandidates(state);
  const marks = state.candidates && typeof state.candidates === 'object' ? state.candidates : {};
  const dels = [];
  for (const [cell, legal] of full) {
    if (!(cell in marks)) continue; // no marks = official treats as any digit; don't delete
    const present = new Set((marks[cell] || []).map(Number));
    for (const d of legal) if (!present.has(d)) dels.push(`${cell}:${d}`);
  }
  return dels;
}

function javaTool(name) {
  const explicit = process.env[name === 'java' ? 'JAVA_BIN' : 'JAVAC_BIN'];
  const cands = [
    explicit,
    path.join(process.env.JAVA_HOME || '', 'bin', name),
    `/opt/homebrew/opt/openjdk@21/bin/${name}`,
    `/opt/homebrew/opt/openjdk/bin/${name}`,
    `/usr/local/opt/openjdk/bin/${name}`,
    name,
  ].filter(Boolean);
  for (const c of cands) {
    try {
      const r = spawnSync(c, ['-version'], { encoding: 'utf8' });
      if (r.status === 0 || /openjdk|java version/i.test(String(r.stderr || '') + String(r.stdout || ''))) return c;
    } catch { /* next */ }
  }
  throw new Error('no working java/javac found (try JAVA_HOME=/opt/homebrew/opt/openjdk@21 or JAVA_BIN/JAVAC_BIN)');
}

function ensureBuilt(jar) {
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  const cls = path.join(BUILD_DIR, 'HodokuNext.class');
  const need = !fs.existsSync(cls) || (fs.existsSync(JAVA_SRC) && fs.statSync(JAVA_SRC).mtimeMs > fs.statSync(cls).mtimeMs);
  if (!need) return;
  const javac = javaTool('javac');
  const r = spawnSync(javac, ['-cp', jar, '-d', BUILD_DIR, JAVA_SRC], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`javac failed: ${(r.stderr || r.stdout || '').slice(0, 800)}`);
}

function usage() {
  return `HoDoKu next-step harness
Usage: node next-step.mjs --state <snapshot.json> --mode user|full [--json|--text]
       node next-step.mjs --ref <stateId> --mode user|full [--json|--text]
Env: HODOKU_JAR (default vendor/HoDoKu.jar), JAVA_BIN, JAVAC_BIN, HODOKU_BUILD.`;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log(usage()); return; }
  const state = loadState(args);
  const mode = args.mode === 'full' ? 'full' : 'user';
  const jar = JAR_CANDIDATES.find((p) => fs.existsSync(p));
  if (!jar) throw new Error(`HoDoKu.jar not found (looked: ${JAR_CANDIDATES.join(', ')}; set HODOKU_JAR)`);
  ensureBuilt(jar);
  const java = javaTool('java');
  const vals = valuesText(state);
  const dels = mode === 'user' ? userDels(state) : [];
  const r = spawnSync(java, ['-cp', `${jar}${path.delimiter}${BUILD_DIR}`, 'HodokuNext', '--values', vals, '--mode', mode, '--dels', dels.join(',')], { encoding: 'utf8', timeout: 300000 });
  const out = String(r.stdout || '').trim();
  if (r.status !== 0 && !out) throw new Error(`HodokuNext failed: ${(r.stderr || '').slice(0, 1000)}`);
  let data;
  try { data = JSON.parse(out.split('\n').filter((l) => l.trim().startsWith('{')).pop()); }
  catch (e) { throw new Error(`cannot parse HodokuNext output: ${out.slice(0, 400)} / ${(r.stderr || '').slice(0, 400)}`); }
  data.engine = 'hodoku';
  data.mode = mode;
  data.state = { valuesText: vals, delsCount: dels.length };
  const compact = (cells) => {
    const list = (cells || []).slice().sort((a, b) => cellIdx(a) - cellIdx(b));
    if (!list.length) return '';
    const parsed = list.map((c) => [Number(c[1]), Number(c[3])]);
    if (parsed.every((p) => p[0] === parsed[0][0])) return `r${parsed[0][0]}c${parsed.map((p) => p[1]).join('')}`;
    if (parsed.every((p) => p[1] === parsed[0][1])) return `r${parsed.map((p) => p[0]).join('')}c${parsed[0][1]}`;
    return list.join(',');
  };
  const cellIdx = (c) => (Number(c[1]) - 1) * 9 + (Number(c[3]) - 1);
  const als = data.als;
  let alsLine = 'als: (none)';
  if (als && als.groups) {
    const g = als.groups;
    const x = (als.rc || []).find((r) => r.id === 'X');
    const y = (als.rc || []).find((r) => r.id === 'Y');
    const tgt = (als.targets || []).map((t) => `${t.cell}:${(t.digits || []).join('/')}`).join(', ');
    alsLine = `als-notation: A=${compact(g.A.cells)} {${g.A.digits.join('')}}  B=${compact(g.B.cells)} {${g.B.digits.join('')}}  C=${compact(g.C.cells)} {${g.C.digits.join('')}}  X=${x ? x.digit : '?'} (A–C)  Y=${y ? y.digit : '?'} (B–C)  Z=${(als.z || []).join(',')} → 删 ${tgt}`;
  } else if (als && als.supported === false) {
    alsLine = `als-notation: unsupported (${als.reason || 'n/a'})`;
  }
  const text = [
    `engine: hodoku   mode: ${mode}`,
    `technique: ${data.technique || '-'}  (${data.techniqueKey || '-'})  ${data.difficultyLevel || ''} base=${data.difficulty ?? '-'}`,
    `eliminations: ${(data.eliminations || []).map((e) => `${e.cell}:${e.digit}`).join(', ') || '(none)'}`,
    `placements: ${(data.placements || []).map((e) => `${e.cell}=${e.digit}`).join(', ') || '(none)'}`,
    `chain: anz=${data.chain?.chainAnz ?? 0} len=${data.chain?.chainLength ?? 0}`,
    alsLine,
    `explanation: ${data.explanation || ''}`,
  ].join('\n');
  if (args.text) process.stdout.write(text + '\n');
  else process.stdout.write(JSON.stringify(data, null, 2) + '\n');
}

try { main(); } catch (e) { console.error('hodoku next-step: ' + (e && e.message || e)); process.exit(1); }
