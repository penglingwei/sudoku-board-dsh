#!/usr/bin/env node
// next-hint.mjs — official sudoku.coach next-hint extractor (classic 9x9).
//
// Runs the real sudoku.coach solver bundles (local mirror, same hashes as the
// live /zh-cn/s/Mefr page) inside a Node vm and reproduces the app's two-pass
// hint algorithm (Zf jX2em.jX4a5). No browser / network / npm dependency.
//
// Usage:
//   node scripts/solvers/coach/next-hint.mjs --state <snapshot.json> --mode user|full --json
//   node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --json
//   node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --text
//   node scripts/solvers/coach/next-hint.mjs --list-techniques
//
// --state  snapshot JSON {variant, givens, values, candidates}
//          - mode user: use `candidates` as the user's cell candidate marks
//            (cells without marks are treated by the official engine as "any digit").
//          - mode full: ignore `candidates`; recompute the full legal candidate set
//            from givens + values.
// --ref    snapshot stateId (e.g. 71064506), a tag (@Mefr#71064506:record), or
//          "latest". Reads $SUDOKU_STATE_DIR/snapshots/<id>.json or
//          ~/.dsh/state/sudoku-board/snapshots/<id>.json.
// --mode   user (default) | full
// --json   emit JSON (default action; accepted for compatibility)
// --text   emit a human-readable summary instead of JSON
// --verify add cleanCheck: cross-check the official forcing net with the
//          clean-room implementation in lib/nishio.mjs
// --clean  run the clean-room forcing-net finder only (no official bundle)
// --engine official|clean
// --solution <81 digits> optional official solution (otherwise the engine
//          solves the puzzle itself; identical for a unique-solution puzzle)
// --bundle-dir <dir> override the sudoku.coach mirror dir
// --snapshot-dir <dir> override the snapshot dir for --ref

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  loadOfficialCoach,
  officialNextHint,
  officialNishioEntries,
  listTechniques,
  readSnapshot,
  cellName,
} from './lib/coach-engine.mjs';
import { findForcingNets } from './lib/nishio.mjs';

function parseArgs(argv) {
  const a = { mode: 'user', engine: 'official', json: true, text: false, verify: false };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`missing value for ${t}`);
      return argv[++i];
    };
    switch (t) {
      case '--state': a.state = next(); break;
      case '--ref': a.ref = next(); break;
      case '--mode': a.mode = next(); break;
      case '--json': a.json = true; break;
      case '--text': a.text = true; break;
      case '--verify': a.verify = true; break;
      case '--clean': a.engine = 'clean'; break;
      case '--engine': a.engine = next(); break;
      case '--solution': a.solution = next(); break;
      case '--bundle-dir': a.bundleDir = next(); break;
      case '--snapshot-dir': a.snapshotDir = next(); break;
      case '--list-techniques': a.listTechniques = true; break;
      case '--out': a.out = next(); break;
      case '--compact': a.compact = true; break;
      case '--verbose': a.verbose = true; break;
      case '-h': case '--help': a.help = true; break;
      default:
        throw new Error(`unknown option: ${t}`);
    }
  }
  return a;
}

function snapshotDir(arg) {
  if (arg) return arg;
  if (process.env.SUDOKU_STATE_DIR) return path.join(process.env.SUDOKU_STATE_DIR, 'snapshots');
  return path.join(os.homedir(), '.dsh/state/sudoku-board/snapshots');
}

function refToStateId(ref) {
  const s = String(ref).trim();
  if (/^[0-9a-f]{8}$/i.test(s)) return s.toLowerCase();
  const m = /^@?[A-Za-z0-9_-]+#([0-9a-f]{8})(?::|\b)/i.exec(s);
  if (m) return m[1].toLowerCase();
  return null;
}

function loadState(args) {
  if (args.state) {
    if (!fs.existsSync(args.state)) throw new Error(`state file not found: ${args.state}`);
    return { snapshot: JSON.parse(fs.readFileSync(args.state, 'utf8')), source: args.state };
  }
  if (args.ref) {
    const dir = snapshotDir(args.snapshotDir);
    let file;
    let id = refToStateId(args.ref);
    if (args.ref === 'latest') {
      file = path.join(dir, '../latest.json');
      if (!fs.existsSync(file)) file = path.join(dir, 'latest.json');
    } else if (id) {
      file = path.join(dir, `${id}.json`);
    } else if (fs.existsSync(args.ref)) {
      file = args.ref;
    } else {
      id = refToStateId(args.ref);
    }
    if (!file || !fs.existsSync(file)) {
      throw new Error(
        `snapshot for ref "${args.ref}" not found (looked for ${file || path.join(dir, '<stateId>.json')}). ` +
          'Snapshots can age out of retention (max 40 key states); ask the user to click a 记录/分析/提示 tag button on the card again.',
      );
    }
    return { snapshot: JSON.parse(fs.readFileSync(file, 'utf8')), source: file };
  }
  throw new Error('one of --state <file> or --ref <stateId|tag> is required');
}

function cleanResult(snapshot, args) {
  const res = findForcingNets(snapshot, { mode: args.mode });
  const { effectiveCandidates, ...rest } = res;
  return {
    engine: 'clean-room-forcing-net',
    mode: args.mode,
    technique: 'Nishio Forcing Chain/Net',
    techniqueZh: '西尾强制链/强制网',
    techniqueKey: 'jX10o',
    ok: !!res.chosen,
    chosen: res.chosen,
    findings: res.findings,
    note:
      'Clean-room forcing-net finder only (lib/nishio.mjs). The official next hint may be a different, earlier technique ' +
      '(sweep official = default). It implements the official jX10o propagation (weak peers + exact-2 strong links, ' +
      'unit/cell contradiction, chain length = distinct cells in contradiction chains, stable sort by chain length).',
  };
}

function cleanCheck(snapshot, args, official) {
  const clean = findForcingNets(snapshot, { mode: args.mode });
  const applicable = !!official.ok && ['jX10o', 'jX7t4', 'jXxs', 'jX1wf'].includes(official.techniqueKey);
  const check = {
    applicable,
    note: applicable
      ? 'compared clean-room forcing-net top finding with the official jX10o winner'
      : 'official next hint is not a forcing-net family technique; clean-room forcing-net ranking is reported for reference only',
    officialTechniqueKey: official.techniqueKey || null,
    officialStart: official.start?.candidate || null,
    officialNet: official.net
      ? {
          form: official.net.form,
          unit: official.net.unit?.label || official.net.unit?.cell || null,
          digit: official.net.digit ?? official.net.unit?.digit ?? null,
          chainLength: official.net.chainLength,
          targets: official.net.contradictingCandidates,
        }
      : null,
    cleanTop: clean.chosen
      ? {
          start: clean.chosen.start.candidate,
          kind: clean.chosen.kind,
          unit: clean.chosen.unit?.label || clean.chosen.unit?.cell || null,
          digit: clean.chosen.digit,
          chainLength: clean.chosen.chainLength,
          targets: clean.chosen.targets,
        }
      : null,
    cleanFindings: clean.findings.map((f) => ({
      start: f.start.candidate,
      kind: f.kind,
      unit: f.unit?.label || f.unit?.cell || null,
      digit: f.digit,
      chainLength: f.chainLength,
      targets: f.targets,
    })),
  };
  if (applicable && check.cleanTop && check.officialNet) {
    check.agree =
      check.cleanTop.start === check.officialStart &&
      check.cleanTop.kind === official.net.kind &&
      check.cleanTop.chainLength === official.net.chainLength &&
      (official.net.kind === 'cell' ||
        (check.cleanTop.unit === (official.net.unit?.label || official.net.unit?.cell || null) &&
          check.cleanTop.digit === (official.net.unit?.digit ?? official.net.digit ?? null)));
  }
  return check;
}

function renderText(r) {
  const lines = [];
  lines.push(`engine: ${r.engine}   mode: ${r.mode}`);
  if (!r.ok) {
    lines.push(`error: ${r.error}`);
    return lines.join('\n');
  }
  lines.push(`technique: ${r.technique} (${r.techniqueZh})  key=${r.techniqueKey}  tier=${r.tier}`);
  if (r.hintFlow) {
    lines.push(`hint flow: chosenPass=${r.hintFlow.chosenPass}  pass1=${r.hintFlow.pass1?.techniqueKey || '-'} (basic=${r.hintFlow.pass1?.basic})  pass2=${r.hintFlow.pass2?.techniqueKey || '-'}`);
  }
  lines.push(`eliminations: ${r.eliminations.map((e) => `${e.cell}:${e.digit}`).join(' ') || '(none)'}`);
  lines.push(`placements:   ${r.placements.map((e) => `${e.cell}=${e.digit}`).join(' ') || '(none)'}`);
  if (r.autoCleaned?.length) lines.push(`autoCleaned:  ${r.autoCleaned.map((e) => `${e.cell}:${e.digit}`).join(' ')}`);
  if (r.start) lines.push(`start: ${r.start.candidate}`);
  if (r.net) {
    lines.push(`net: ${r.net.form} — ${r.net.unit?.label || r.net.unit?.cell} digit=${r.net.digit ?? r.net.unit?.digit ?? '-'} chainLength=${r.net.chainLength} targets=${r.net.contradictingCandidates.join(',')}`);
    if (r.net.summaryZh) lines.push(r.net.summaryZh);
  }
  if (r.pattern) {
    lines.push(`pattern: cells=${r.pattern.cells.join(',') || '-'} digits=${r.pattern.digits.join(',') || '-'}`);
  }
  lines.push(`explanation (official zh): ${r.explanation}`);
  if (r.explanationEn) lines.push(`explanation (en): ${r.explanationEn}`);
  if (r.cleanCheck) {
    lines.push(`cleanCheck: applicable=${r.cleanCheck.applicable} agree=${r.cleanCheck.agree ?? 'n/a'} cleanTop=${r.cleanCheck.cleanTop ? `${r.cleanCheck.cleanTop.start} ${r.cleanCheck.cleanTop.kind} len=${r.cleanCheck.cleanTop.chainLength}` : '-'}`);
  }
  return lines.join('\n');
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.log(JSON.stringify({ ok: false, error: e.message }));
    process.exit(2);
  }
  if (args.help) {
    const src = fs.readFileSync(new URL(import.meta.url), 'utf8');
    console.log(src.split('\n').slice(1, 32).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return;
  }
  try {
    if (args.listTechniques) {
      const { ctx } = loadOfficialCoach({ bundleDir: args.bundleDir, verbose: args.verbose });
      const table = listTechniques(ctx);
      if (args.text) {
        for (const t of table) {
          console.log(`${String(t.order).padStart(2)} ${t.key.padEnd(7)} tier=${t.tier} ${String(t.subRank).padStart(2)} enabled=${t.defaultEnabled ? 'Y' : 'n'} ${t.category || '-'} | ${t.name} / ${t.nameZh}`);
        }
      } else {
        console.log(JSON.stringify(table, null, 2));
      }
      return;
    }
    const { snapshot, source } = loadState(args);
    let out;
    if (args.engine === 'clean') {
      out = cleanResult(snapshot, args);
    } else {
      const { ctx, meta } = loadOfficialCoach({ bundleDir: args.bundleDir, verbose: args.verbose });
      out = officialNextHint(ctx, snapshot, { mode: args.mode, solution: args.solution });
      out.bundle = { zs: meta.zs, zb: meta.zb };
      out.state = { source, puzzle: snapshot.puzzle || null, stateId: snapshot.stateId || null, savedAt: snapshot.savedAt || null };
      if (args.verify) out.cleanCheck = cleanCheck(snapshot, args, out);
    }
    if (args.out) fs.writeFileSync(args.out, JSON.stringify(out, null, 2) + '\n');
    if (args.text) console.log(renderText(out));
    else console.log(JSON.stringify(out, null, args.compact ? 0 : 2));
  } catch (e) {
    const payload = { ok: false, engine: 'sudoku.coach', error: e.message };
    if (args && args.text) console.log(`error: ${e.message}`);
    else console.log(JSON.stringify(payload, null, 2));
    process.exit(2);
  }
}

main();
