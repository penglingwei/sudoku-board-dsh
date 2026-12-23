// Clean-room forcing-net (西尾强制链/强制网, "assume candidate true and propagate")
// extractor for classic 9x9 Sudoku.
//
// This is an independent, readable reimplementation of the propagation that the
// official sudoku.coach engine (jCfXtZb class jX7y, technique jX10o
// "nishio", hint label "Nishio Forcing Chain/Net") performs. It is used to:
//   * cross-check the official bundle's winner on the self-test cases, and
//   * expose the contradiction net in a structured, human-readable form.
//
// It is NOT a full technique ordering engine: the official next hint may be a
// simpler technique (single, pair, fish, AIC, ...) earlier in the registry.
// Use coach-engine.mjs / next-hint.mjs for the official next hint; this module
// only answers "which candidate assumptions lead to a forcing-net contradiction
// and how" under the official ranking heuristic.
//
// Official algorithm (decoded from Zb jX7y.jX52p / jX52e, see docs):
//   * Start candidates are scanned cell-major (cell 0..80, digit 1..9).
//   * BFS over candidate nodes, alternating parity:
//       - TRUE candidate  -> every seen candidate (same-cell other digits +
//         same-digit peers in row/col/box) is queued FALSE (weak links);
//       - FALSE candidate -> for each unit (row, col, box, cell) that has
//         EXACTLY TWO candidates left for the relevant digit (all cell
//         candidates for the cell unit), the other candidate is queued TRUE
//         (strong / conjugate-pair links only);
//       - FALSE candidate -> after queueing, check its 4 units: if every
//         candidate of a unit (same digit in row/col/box, or all candidates of
//         the cell) is already in the FALSE set, record a contradiction entry
//         [start, unit kind, unit candidate set, chain length]; only the first
//         matching unit of that node is recorded (break);
//       - if a node is reached with the opposite parity of an already visited
//         node, the official nishio pass stops the whole search immediately
//         (jXi8 = true; no classic "both true and false" entry is recorded).
//   * chain length = number of distinct cells touched by the FALSE-chains of
//     all candidates of the contradicting unit (jX1wq[3] = jX11.jXpe(jX2mx)).
//   * entries are sorted stably by chain length ascending; the first entry
//     produces the finding, which eliminates the start candidate.
//   * units of a candidate are checked in the order row, column, box, cell.

import { cellName, cellIndex } from './coach-engine.mjs';

const UNITS = (() => {
  const units = [];
  for (let r = 0; r < 9; r++) units.push({ kind: 'row', index: r + 1, cells: Array.from({ length: 9 }, (_, c) => r * 9 + c) });
  for (let c = 0; c < 9; c++) units.push({ kind: 'col', index: c + 1, cells: Array.from({ length: 9 }, (_, r) => r * 9 + c) });
  for (let b = 0; b < 9; b++) {
    const br = Math.floor(b / 3) * 3;
    const bc = (b % 3) * 3;
    const cells = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push((br + r) * 9 + bc + c);
    units.push({ kind: 'box', index: b + 1, cells });
  }
  return units;
})();

const cidOf = (cell, digit) => cell + digit * 81;
const decodeCid = (cid) => ({ cellIndex: cid % 81, digit: Math.floor(cid / 81), cell: cellName(cid % 81) });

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
  return [...set];
}
const PEERS = Array.from({ length: 81 }, (_, i) => peersOf(i));

function unitOf(kind, index) {
  if (kind === 'row') return UNITS[index - 1];
  if (kind === 'col') return UNITS[9 + index - 1];
  return UNITS[18 + index - 1];
}
function cellUnits(i) {
  const r = Math.floor(i / 9);
  const c = i % 9;
  const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
  return [UNITS[r], UNITS[9 + c], UNITS[18 + b]];
}

/**
 * Resolve the effective candidate set exactly like the official hint does.
 *  - mode "full": legal candidates from given values (givens + filled values).
 *  - mode "user": cells with candidate marks use them; cells without marks are
 *    treated as "any digit" (faq + jX13u); candidates contradicting placed
 *    values are cleaned (jXv2).
 */
export function resolveCandidates(snapshot, mode = 'user') {
  const values = Array(81).fill(0);
  for (const [k, v] of Object.entries(snapshot.values || {})) values[cellIndex(k)] = Number(v);
  const raw = Array.from({ length: 81 }, () => Array(10).fill(false));
  if (mode === 'full') {
    for (let i = 0; i < 81; i++) if (!values[i]) for (let d = 1; d <= 9; d++) raw[i][d] = true;
  } else {
    const marks = {};
    for (const [k, arr] of Object.entries(snapshot.candidates || {})) marks[cellIndex(k)] = new Set(arr.map(Number));
    for (let i = 0; i < 81; i++) {
      if (values[i]) continue;
      const set = marks[i];
      if (!set || set.size === 0) for (let d = 1; d <= 9; d++) raw[i][d] = true;
      else for (const d of set) if (d >= 1 && d <= 9) raw[i][d] = true;
    }
  }
  const cands = Array.from({ length: 81 }, () => Array(10).fill(false));
  for (let i = 0; i < 81; i++) {
    if (values[i]) continue;
    for (let d = 1; d <= 9; d++) {
      if (!raw[i][d]) continue;
      if (!PEERS[i].some((p) => values[p] === d)) cands[i][d] = true;
    }
  }
  return { values, candidates: cands };
}

function cellCandidates(cands, cell) {
  const out = [];
  for (let d = 1; d <= 9; d++) if (cands[cell][d]) out.push(d);
  return out;
}

/** Candidate ids seen by a candidate (same cell other digits + same-digit peers). */
function seenBy(cands, cell, digit) {
  const out = new Set();
  for (let d = 1; d <= 9; d++) if (d !== digit && cands[cell][d]) out.add(cidOf(cell, d));
  for (const p of PEERS[cell]) if (cands[p][digit]) out.add(cidOf(p, digit));
  return [...out].sort((a, b) => a - b);
}

/**
 * Strong partner(s): other candidate when the cell/unit has exactly two candidates.
 * Order matches the official jX1o9 unit list: row, column, box, cell.
 */
function strongPartners(cands, cell, digit) {
  const out = [];
  for (const unit of cellUnits(cell)) {
    const places = unit.cells.filter((c) => cands[c][digit]);
    if (places.length === 2) {
      const other = places[0] === cell ? places[1] : places[1] === cell ? places[0] : null;
      if (other !== null && other !== undefined) {
        out.push({
          cid: cidOf(other, digit),
          via: { kind: unit.kind, index: unit.index, label: `${unit.kind} ${unit.index} has digit ${digit} in exactly two cells (${cellName(cell)}, ${cellName(other)})` },
        });
      }
    }
  }
  // cell: bivalue cell (cell unit is last in jX1o9)
  {
    const ds = cellCandidates(cands, cell);
    if (ds.length === 2) {
      const other = ds[0] === digit ? ds[1] : ds[1] === digit ? ds[0] : null;
      if (other) out.push({ cid: cidOf(cell, other), via: { kind: 'cell', label: `cell ${cellName(cell)} has exactly two candidates (${ds.join(',')})` } });
    }
  }
  return out;
}

function unitBitsetCandidates(cands, kind, index, digit, cell) {
  if (kind === 'cell') return cellCandidates(cands, cell).map((d) => cidOf(cell, d));
  return unitOf(kind, index).cells.filter((c) => cands[c][digit]).map((c) => cidOf(c, digit));
}

/**
 * Official-faithful forcing-net propagation from one assumed-true candidate.
 * Returns findings in discovery order.
 */
function propagateFrom(cands, startCell, startDigit) {
  const startCid = cidOf(startCell, startDigit);
  const trueSet = new Set();
  const falseSet = new Set();
  const parentTrue = new Map(); // cid -> parent true cid (for FALSE nodes)
  const parentFalse = new Map(); // cid -> parent false cid (for TRUE nodes)
  const queue = [{ cid: startCid, truth: true }];
  parentTrue.set(startCid, null); // root marker
  const findings = [];
  let stopAll = false;

  const pathTo = (cid) => {
    const chain = [];
    let cur = cid;
    let guard = 0;
    while (cur !== null && cur !== undefined && guard++ < 128) {
      chain.push(cur);
      if (cur === startCid) break;
      if (parentTrue.has(cur) && parentTrue.get(cur) !== null) cur = parentTrue.get(cur);
      else if (parentFalse.has(cur)) cur = parentFalse.get(cur);
      else break;
    }
    chain.reverse();
    return chain.map((id) => {
      const c = decodeCid(id);
      return { candidate: `${c.cell}:${c.digit}`, cell: c.cell, digit: c.digit };
    });
  };

  while (queue.length && !stopAll) {
    const { cid, truth } = queue.shift();
    const cell = cid % 81;
    const digit = Math.floor(cid / 81);
    if (truth) {
      if (trueSet.has(cid)) continue;
      trueSet.add(cid);
      if (falseSet.has(cid)) {
        // official: jX52a && jX290 contains jX4c inside TRUE branch -> jXi8 = true (stop everything)
        stopAll = true;
        break;
      }
      for (const p of seenBy(cands, cell, digit)) {
        if (falseSet.has(p)) continue;
        if (!parentTrue.has(p)) parentTrue.set(p, cid);
        queue.push({ cid: p, truth: false });
      }
    } else {
      if (falseSet.has(cid)) continue;
      falseSet.add(cid);
      if (trueSet.has(cid)) {
        stopAll = true;
        break;
      }
      // 1) unit contradiction check for each of its 4 units; record first match only
      const unitChecks = [
        ...cellUnits(cell).map((u) => ({ kind: u.kind, index: u.index })),
        { kind: 'cell', index: cell },
      ];
      for (const u of unitChecks) {
        const ids = unitBitsetCandidates(cands, u.kind, u.index, digit, cell);
        if (ids.length && ids.every((x) => falseSet.has(x))) {
          // chain length = distinct cells touched by the false-chains of all unit candidates
          const cells = new Set();
          const chains = [];
          for (const x of ids) {
            const steps = pathTo(x);
            for (const s of steps) cells.add(s.cell);
            chains.push({ target: `${cellName(x % 81)}:${Math.floor(x / 81)}`, steps: steps.map((s, i) => ({ ...s, truth: i % 2 === 0 })) });
          }
          findings.push({
            start: { candidate: `${cellName(startCell)}:${startDigit}`, cell: cellName(startCell), digit: startDigit },
            kind: u.kind,
            form: u.kind === 'cell' ? 'cell-empty' : 'unit-no-place',
            unit: u.kind === 'cell'
              ? { kind: 'cell', cell: cellName(u.index), label: `cell ${cellName(u.index)}`, cells: [cellName(u.index)] }
              : { kind: u.kind, index: u.index, label: `${u.kind} ${u.index}`, digit, cells: unitOf(u.kind, u.index).cells.map(cellName) },
            digit: u.kind === 'cell' ? null : digit,
            targets: ids.map((x) => `${cellName(x % 81)}:${Math.floor(x / 81)}`),
            chains,
            cellsInvolved: cells.size,
            chainLength: cells.size,
            trigger: `${cellName(cell)}:${digit}`,
          });
          break; // official breaks the unit loop after the first recorded unit
        }
      }
      // 2) strong-link propagation: exactly-two candidate regions only
      for (const sp of strongPartners(cands, cell, digit)) {
        const q = sp.cid;
        if (trueSet.has(q)) continue;
        if (!parentFalse.has(q)) parentFalse.set(q, cid);
        queue.push({ cid: q, truth: true });
      }
    }
  }
  return { findings, stopAll };
}

/**
 * Find all forcing-net contradictions on a board and rank them like the official
 * Nishio engine: stable sort by chain length (distinct cells touched by the
 * contradiction chains); ties keep discovery order (start candidates scanned
 * cell-major, digit ascending; units row -> column -> box -> cell).
 *
 * @returns {{chosen: object|null, findings: object[], allFindings: object[], effectiveCandidates: boolean[81][10]}}
 */
export function findForcingNets(snapshot, { mode = 'user' } = {}) {
  const { values, candidates } = resolveCandidates(snapshot, mode);
  const discovered = [];
  let stopAll = false;
  const starts = [];
  for (let cell = 0; cell < 81 && !stopAll; cell++) {
    if (values[cell]) continue;
    for (let d = 1; d <= 9 && !stopAll; d++) {
      if (!candidates[cell][d]) continue;
      const res = propagateFrom(candidates, cell, d);
      discovered.push(...res.findings);
      stopAll = res.stopAll;
    }
  }
  // jX1wq.sort((a,b) => a[3]-b[3]) -- stable sort by chain length only
  const sorted = discovered
    .map((f, i) => ({ f, i }))
    .sort((a, b) => a.f.chainLength - b.f.chainLength || a.i - b.i)
    .map((x) => x.f);
  // dedupe by (start, kind, unit, digit)
  const seen = new Set();
  const unique = [];
  for (const f of sorted) {
    const k = `${f.start.candidate}|${f.kind}|${f.unit?.kind || ''}|${f.unit?.index ?? f.unit?.cell ?? ''}|${f.digit ?? ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    unique.push(f);
  }
  return { chosen: unique[0] || null, findings: unique, effectiveCandidates: candidates };
}

/** Debug helper: run the official-style propagation from one assumed-true candidate. */
export function findForcingNetsFrom(snapshot, cell, digit, { mode = 'user' } = {}) {
  const { values, candidates } = resolveCandidates(snapshot, mode);
  const ci = cellIndex(cell);
  if (values[ci]) return { stopAll: false, findings: [] };
  if (!candidates[ci][digit]) return { stopAll: false, findings: [] };
  return propagateFrom(candidates, ci, digit);
}
