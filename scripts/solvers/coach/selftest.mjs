#!/usr/bin/env node
// selftest.mjs — regression + cross-check tests for scripts/solvers/coach.
//
// Cases (all classic 9x9, puzzle Mefr; snapshots from ~/.dsh/state/sudoku-board/snapshots):
//   1. 71064506 user  -> Nishio Forcing Chain/Net (西尾强制链/强制网), start r4c3:7,
//                        row 4 has no place for 5, chain length 6; eliminates r4c3:7.
//   2. 71064506 full  -> Hidden Pair in box 5 (cells r4c4/r6c5, digits 2/5),
//                        eliminates r4c4:7 and r6c5:1.
//   3. 369e2254 user  -> Naked Single: place r5c8=9 (+ auto-clean 9 from peers).
//   4. 6a03d54b user  -> Finned/Sashimi Swordfish: eliminates r1c2:3, r1c3:3, r2c2:3.
//   5. snapshot evolution 6a03d54b -> 4c8871bc -> b2f333da -> 95afc6ec -> 71064506:
//      every official next hint equals the candidate set the user removed in the next snapshot;
//      on 71064506 the official next hint (r4c3:7) is the step not yet applied.
//   6. clean-room forcing-net finder (lib/nishio.mjs) reproduces the complete official
//      jX10o contradiction list (10 entries on 71064506 user, 4 on full, 8 on 95afc6ec user,
//      2 on 6a03d54b user): start, unit kind, chain length, targets, and the winning entry.
//   7. CLI integration: `next-hint.mjs --state <tmp state.json> --mode user --json`
//      and --mode full on a minimal {variant, givens, values, candidates} file.
//
// Usage: node scripts/solvers/coach/selftest.mjs [--snapshot-dir <dir>] [--verbose]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  loadOfficialCoach,
  officialNextHint,
  officialNishioEntries,
  cellName,
} from './lib/coach-engine.mjs';
import { findForcingNets } from './lib/nishio.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const getArg = (flag, def) => {
  const i = argv.indexOf(flag);
  return i >= 0 ? argv[i + 1] : def;
};
const SNAP_DIR = getArg(
  '--snapshot-dir',
  process.env.SUDOKU_STATE_DIR
    ? path.join(process.env.SUDOKU_STATE_DIR, 'snapshots')
    : path.join(os.homedir(), '.dsh/state/sudoku-board/snapshots'),
);
const VERBOSE = argv.includes('--verbose');

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  if (!cond) failed++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail ? '  -- ' + detail : ''}`);
}
function eqSet(a, b) {
  const A = [...new Set(a)].sort();
  const B = [...new Set(b)].sort();
  return A.length === B.length && A.every((x, i) => x === B[i]);
}
const cand = (e) => `${e.cell}:${e.digit}`;
const loadSnap = (id) => JSON.parse(fs.readFileSync(path.join(SNAP_DIR, `${id}.json`), 'utf8'));

function sortEntries(entries) {
  return entries
    .map((e) => ({ ...e, targets: [...e.targets].sort() }))
    .sort((a, b) => (a.start + a.kind + a.chainLength + a.targets.join(',')).localeCompare(b.start + b.kind + b.chainLength + b.targets.join(',')));
}

function compareOfficialAndCleanNishio(ctx, snapshot, mode, label) {
  const off = officialNishioEntries(ctx, snapshot, { mode });
  const clean = findForcingNets(snapshot, { mode });
  const offN = sortEntries(off.entries.map((e) => ({ start: e.start, kind: e.kind, chainLength: e.chainLength, targets: e.targets })));
  const cleanN = sortEntries(clean.findings.map((f) => ({ start: f.start.candidate, kind: f.kind, chainLength: f.chainLength, targets: f.targets })));
  check(`${label}: clean-room Nishio finding count == official jX1wq (${offN.length})`, offN.length === cleanN.length, `official=${offN.length} clean=${cleanN.length}`);
  check(`${label}: clean-room entries match official (start/kind/length/targets)`, JSON.stringify(offN) === JSON.stringify(cleanN));
  return { off, clean };
}

async function main() {
  const { ctx } = loadOfficialCoach();
  const snap710 = loadSnap('71064506');

  // ---- 1. 71064506 user ----
  {
    const r = officialNextHint(ctx, snap710, { mode: 'user' });
    check('71064506 user: technique = Nishio Forcing Chain/Net', r.ok && r.technique === 'Nishio Forcing Chain/Net' && r.techniqueKey === 'jX10o', `${r.techniqueKey} ${r.technique}`);
    check('71064506 user: zh label = 西尾强制链/强制网', r.techniqueZh === '西尾强制链/强制网', r.techniqueZh);
    check('71064506 user: tier 6, registry name Nishio Forcing Chain', r.tier === 6 && r.techniqueInfo.registryName === 'Nishio Forcing Chain');
    check('71064506 user: start = r4c3:7', r.start?.candidate === 'r4c3:7', JSON.stringify(r.start));
    check('71064506 user: eliminates r4c3:7 only', JSON.stringify(r.eliminations) === JSON.stringify([{ cell: 'r4c3', digit: 7 }]) && r.placements.length === 0, JSON.stringify(r.eliminations));
    check('71064506 user: net = row 4 has no place for 5', r.net?.form === 'unit-no-place' && r.net.kind === 'row' && r.net.unit.index === 4 && r.net.unit.digit === 5, JSON.stringify(r.net && { form: r.net.form, kind: r.net.kind, index: r.net.unit?.index, digit: r.net.unit?.digit }));
    check('71064506 user: contradicting candidates = r4c2:5, r4c3:5, r4c4:5', JSON.stringify(r.net?.contradictingCandidates) === JSON.stringify(['r4c2:5', 'r4c3:5', 'r4c4:5']), JSON.stringify(r.net?.contradictingCandidates));
    check('71064506 user: chainLength 6 / cellsInvolved 6', r.net?.chainLength === 6 && r.net?.cellsInvolved === 6);
    check('71064506 user: 3 chains; r4c4:5 chain = r4c3:7→r4c3:9→r4c2:9→r2c2:9→r2c5:9→r2c5:5→r2c4:5→r4c4:5', r.net?.chains?.length === 3 && JSON.stringify(r.net.chains.find((c) => c.target === 'r4c4:5')?.steps.map((s) => s.candidate + (s.truth ? 'T' : 'F'))) === JSON.stringify(['r4c3:7T', 'r4c3:9F', 'r4c2:9T', 'r2c2:9F', 'r2c5:9T', 'r2c5:5F', 'r2c4:5T', 'r4c4:5F']));
    check('71064506 user: explanationKey = SOLVER_ALGO_NISHIO_REGION', r.explanationKey === 'SOLVER_ALGO_NISHIO_REGION', r.explanationKey);
    check('71064506 user: official zh explanation text', r.explanation === '7可以被排除，理由如下。假设为真，区域将无法包含5。', r.explanation);
    check('71064506 user: pass1 = Hidden Pair (jX1be), non-basic -> fallback to user candidates', r.hintFlow.pass1.techniqueKey === 'jX1be' && r.hintFlow.pass1.basic === false && r.hintFlow.pass2.techniqueKey === 'jX10o' && r.hintFlow.chosenPass === 'userCandidates');
    check('71064506 user: hint label from jXx.jXao = Nishio Forcing Chain/Net', r.meta.jXx.jXao === 'Nishio Forcing Chain/Net');
    const { off, clean } = compareOfficialAndCleanNishio(ctx, snap710, 'user', '71064506 user');
    check('71064506 user: official jX1wq order = clean order (10 entries, first r4c3:7 row)', off.entries.length === 10 && clean.findings.length === 10 && off.entries[0].start === 'r4c3:7' && off.entries[0].kind === 'row' && off.entries[0].chainLength === 6 && clean.findings[0].start.candidate === 'r4c3:7' && clean.findings[0].kind === 'row' && clean.findings[0].chainLength === 6);
    check('71064506 user: clean chain for r4c4:5 equals official', JSON.stringify(clean.chosen.chains.find((c) => c.target === 'r4c4:5')?.steps.map((s) => s.candidate + (s.truth ? 'T' : 'F'))) === JSON.stringify(['r4c3:7T', 'r4c3:9F', 'r4c2:9T', 'r2c2:9F', 'r2c5:9T', 'r2c5:5F', 'r2c4:5T', 'r4c4:5F']));
  }

  // ---- 2. 71064506 full ----
  {
    const r = officialNextHint(ctx, snap710, { mode: 'full' });
    check('71064506 full: technique = Hidden Pair (jX1be, tier 1)', r.techniqueKey === 'jX1be' && r.technique === 'Hidden Pair' && r.tier === 1, `${r.techniqueKey} ${r.technique} tier=${r.tier}`);
    check('71064506 full: eliminates r4c4:7 and r6c5:1', JSON.stringify(r.eliminations) === JSON.stringify([{ cell: 'r4c4', digit: 7 }, { cell: 'r6c5', digit: 1 }]), JSON.stringify(r.eliminations));
    check('71064506 full: pattern cells r4c4,r6c5 digits 2,5', JSON.stringify(r.pattern?.cells) === JSON.stringify(['r4c4', 'r6c5']) && JSON.stringify(r.pattern?.digits) === JSON.stringify([2, 5]), JSON.stringify(r.pattern));
    check('71064506 full: pass1 also jX1be (non-basic) -> pass2 (full candidates) also jX1be', r.hintFlow.pass1.techniqueKey === 'jX1be' && r.hintFlow.pass1.basic === false && r.hintFlow.pass2.techniqueKey === 'jX1be' && r.hintFlow.chosenPass === 'userCandidates');
    check('71064506 full: clean forcing-net entries exist (4) and match official jX1wq', (() => { const { off, clean } = compareOfficialAndCleanNishio(ctx, snap710, 'full', '71064506 full'); return off.entries.length === 4 && clean.findings.length === 4; })());
  }

  // ---- 3. 369e2254 user: Naked Single r5c8=9 (candidate-independent pass 1) ----
  {
    const r = officialNextHint(ctx, loadSnap('369e2254'), { mode: 'user' });
    check('369e2254 user: technique = Naked Single (jX179), pass1 used', r.techniqueKey === 'jX179' && r.technique === 'Naked Single' && r.hintFlow.pass1.basic === true && r.hintFlow.chosenPass === 'fullCandidates' && r.hintFlow.pass2 === null, `${r.techniqueKey} pass=${r.hintFlow.chosenPass}`);
    check('369e2254 user: placement r5c8=9, explicit eliminations empty', JSON.stringify(r.placements) === JSON.stringify([{ cell: 'r5c8', digit: 9 }]) && r.eliminations.length === 0, `${JSON.stringify(r.placements)} / ${JSON.stringify(r.eliminations)}`);
    check('369e2254 user: autoCleaned peer 9s (r1c8:9, r2c8:9, r4c8:9, r8c8:9, r5c2:9, r5c3:9)', eqSet(r.autoCleaned.map(cand), ['r1c8:9', 'r2c8:9', 'r4c8:9', 'r8c8:9', 'r5c2:9', 'r5c3:9']), JSON.stringify(r.autoCleaned));
  }

  // ---- 4. 6a03d54b user: Finned/Sashimi Swordfish ----
  {
    const r = officialNextHint(ctx, loadSnap('6a03d54b'), { mode: 'user' });
    check('6a03d54b user: technique = Finned Swordfish / registry Finned/Sashimi Swordfish (jX28h)', r.techniqueKey === 'jX28h' && r.technique === 'Finned Swordfish' && r.techniqueInfo.registryName === 'Finned/Sashimi Swordfish', `${r.techniqueKey} label=${r.technique} registry=${r.techniqueInfo.registryName}`);
    check('6a03d54b user: eliminates r1c2:3, r1c3:3, r2c2:3', eqSet(r.eliminations.map(cand), ['r1c2:3', 'r1c3:3', 'r2c2:3']), JSON.stringify(r.eliminations));
    const { off, clean } = compareOfficialAndCleanNishio(ctx, loadSnap('6a03d54b'), 'user', '6a03d54b user');
    check('6a03d54b user: official jX1wq has 2 entries (r1c2:3 box1 len9, r1c2:6 box1 len10) = clean', off.entries.length === 2 && off.entries[0].start === 'r1c2:3' && off.entries[0].chainLength === 9 && clean.findings.length === 2 && clean.findings[0].start.candidate === 'r1c2:3' && clean.findings[0].chainLength === 9);
  }

  // ---- 5. snapshot evolution <-> official hints ----
  {
    const chain = ['6a03d54b', '4c8871bc', 'b2f333da', '95afc6ec', '71064506'];
    const snaps = Object.fromEntries(chain.map((id) => [id, loadSnap(id)]));
    const cset = (s) => {
      const m = new Set();
      for (const [k, arr] of Object.entries(s.candidates || {})) for (const d of arr) m.add(`${k}:${d}`);
      return m;
    };
    for (let i = 0; i < chain.length - 1; i++) {
      const a = snaps[chain[i]];
      const b = snaps[chain[i + 1]];
      const r = officialNextHint(ctx, a, { mode: 'user' });
      const removed = [...cset(a)].filter((x) => !cset(b).has(x));
      check(`evolution ${chain[i]} -> ${chain[i + 1]}: official hint (${r.technique}) eliminations == user's next deletion`, eqSet(r.eliminations.map(cand), removed), `hint=${JSON.stringify(r.eliminations)} removed=${JSON.stringify(removed)}`);
    }
    const rLast = officialNextHint(ctx, snaps['71064506'], { mode: 'user' });
    check('evolution 71064506: official next hint eliminates r4c3:7 (user has not deleted it yet)', rLast.eliminations.length === 1 && cand(rLast.eliminations[0]) === 'r4c3:7' && cset(snaps['71064506']).has('r4c3:7'));
    const rFull = officialNextHint(ctx, snaps['71064506'], { mode: 'full' });
    check('evolution 71064506 full: Hidden Pair deletes r4c4:7 + r6c5:1, which the user already removed on the user board', eqSet(rFull.eliminations.map(cand), ['r4c4:7', 'r6c5:1']) && !cset(snaps['71064506']).has('r4c4:7') && !cset(snaps['71064506']).has('r6c5:1'));
  }

  // ---- 6. clean-room vs official Nishio list on 95afc6ec user ----
  compareOfficialAndCleanNishio(ctx, loadSnap('95afc6ec'), 'user', '95afc6ec user');

  // ---- 7. CLI integration with a minimal temp state file ----
  {
    const tmp = path.join(os.tmpdir(), `coach-selftest-${process.pid}.json`);
    fs.writeFileSync(tmp, JSON.stringify({
      variant: 'classic',
      givens: snap710.givens,
      values: snap710.values,
      candidates: snap710.candidates,
    }));
    const cli = path.join(__dirname, 'next-hint.mjs');
    const outUser = JSON.parse(execFileSync(process.execPath, [cli, '--state', tmp, '--mode', 'user', '--json'], { encoding: 'utf8' }));
    check('CLI --state --mode user: Nishio r4c3:7', outUser.ok && outUser.technique === 'Nishio Forcing Chain/Net' && outUser.start?.candidate === 'r4c3:7' && outUser.eliminations.length === 1 && cand(outUser.eliminations[0]) === 'r4c3:7');
    const outFull = JSON.parse(execFileSync(process.execPath, [cli, '--state', tmp, '--mode', 'full', '--json'], { encoding: 'utf8' }));
    check('CLI --state --mode full: Hidden Pair r4c4:7 + r6c5:1 (ignores candidates)', outFull.ok && outFull.techniqueKey === 'jX1be' && eqSet(outFull.eliminations.map(cand), ['r4c4:7', 'r6c5:1']));
    fs.unlinkSync(tmp);
  }

  console.log(`\n${results.length - failed}/${results.length} checks passed${failed ? `, ${failed} FAILED` : ''}`);
  if (VERBOSE) console.log(JSON.stringify(results.filter((r) => !r.ok), null, 2));
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error('selftest crashed:', e);
  process.exit(1);
});
