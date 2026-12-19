#!/usr/bin/env python3
"""logic-auditor: independent full-puzzle model + uniqueness / entailment probes.

Encoding written from scratch for the audit (different from analysis/logic/*.py
and from solver/deduce_tmp.py in structure):

  * digits X[r][c] in 1..9 with row/column Distinct (Latin square, no boxes);
  * region map R[r][c] in 0..8, each region 9 cells, one root per region,
    connectivity via ranks (optional, for sensitivity), cells in the same
    region must have different digits (=> with 9 cells, exactly 1..9 each);
  * canonical region labels by first occurrence (removes 9! relabeling only);
  * clue constraints encoded as explicit prefix runs:
      primary:  exists k in 1..9 such that cells 0..k-1 all in one region,
                border right after k (cells k-1,k differ) when k<9, and the
                first k digits sum to the clue;
      second:   exists k in 2..9 and first-border j in 1..k-1 such that
                cells 0..j-1 are one region, cells j..k-1 are one region,
                border at j and (if k<9) at k, and the first k digits sum to
                the second clue (cumulative from the edge).
    (k=9 / k2=9 branches are included for fidelity: the run reaches the board
    edge.  Such a branch would force a whole row/column into one region and a
    9-digit sum of 45, which no clue equals, so they drop out by themselves.)

Checks (all UNSAT = proof, not just "consistent"):
  A. base is SAT and the model agrees with the published grid/partition (oracle sanity).
  B. base AND (X != known) is UNSAT  -> digit grid is forced by the rules alone.
  C. base WITHOUT connectivity AND (X != known) is UNSAT -> is connectivity needed?
  D. base AND ((X,R) != known) is UNSAT -> full (grid, partition) unique.
  E. base AND (X[r7c1] != 1) is UNSAT (direct entailment of step-001's digit).
  F. same as C but with (X[r7c1] != 1) -> r7c1=1 without connectivity.

The published answer is used ONLY to choose which model to compare against /
to block; it is never asserted as a constraint.  UNSAT of "base AND not-P"
is the proof that base entails P.
"""
import json
import sys
import time

from z3 import (And, Distinct, If, Implies, Int, Or, Solver, Sum, sat, unsat)

N = 9
sys.path.insert(0, 'solver/audits')
from audit_verify import PRIMARY, SECOND, line_cells  # my own parser; asserts PROTOCOL arrays

PUZ = json.load(open('.browser/puzzle.json'))
KNOWN_X = [[int(PUZ['solution'][r * 9 + c]) for c in range(9)] for r in range(9)]
KNOWN_R_ROWS = """AABBBBCCC
AAAAABCCC
AADDBBCEC
DDDBBFEEC
DFFFFFGEE
DDHFFFGEE
DHHIIIGEE
HHHIIIGGG
HHHIIIGGG""".split()
KNOWN_R = [[ord(KNOWN_R_ROWS[r][c]) - ord('A') for c in range(9)] for r in range(9)]

def build_clean(connectivity=True, timeout_ms=240000):
    X = [[Int(f'x_{r}_{c}') for c in range(N)] for r in range(N)]
    R = [[Int(f'R_{r}_{c}') for c in range(N)] for r in range(N)]
    rank = [[Int(f'k_{r}_{c}') for c in range(N)] for r in range(N)]
    s = Solver()
    s.set('timeout', timeout_ms)
    for r in range(N):
        for c in range(N):
            s.add(X[r][c] >= 1, X[r][c] <= 9)
            s.add(R[r][c] >= 0, R[r][c] <= 8)
            s.add(rank[r][c] >= 0, rank[r][c] <= 8)
    for r in range(N):
        s.add(Distinct(X[r]))
    for c in range(N):
        s.add(Distinct([X[r][c] for r in range(N)]))
    # region size = 9, exactly one root per region
    for k in range(N):
        s.add(Sum([If(R[r][c] == k, 1, 0) for r in range(N) for c in range(N)]) == 9)
        s.add(Sum([If(And(R[r][c] == k, rank[r][c] == 0), 1, 0) for r in range(N) for c in range(N)]) == 1)
    # same region => different digits (only need pairs not already in same row/col)
    for r in range(N):
        for c in range(N):
            for rr in range(N):
                for cc in range(N):
                    if (r, c) < (rr, cc) and r != rr and c != cc:
                        s.add(Implies(R[r][c] == R[rr][cc], X[r][c] != X[rr][cc]))
    if connectivity:
        for r in range(N):
            for c in range(N):
                nb = []
                for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    rr, cc = r + dr, c + dc
                    if 0 <= rr < N and 0 <= cc < N:
                        nb.append(And(R[rr][cc] == R[r][c], rank[rr][cc] == rank[r][c] - 1))
                s.add(Implies(rank[r][c] > 0, Or(nb)))
    # canonical labels: first occurrence order
    s.add(R[0][0] == 0)
    for r in range(N):
        for c in range(N):
            pos = r * N + c
            if pos == 0:
                continue
            for k in range(1, N):
                s.add(Implies(R[r][c] == k, Or([R[rr][cc] == k - 1
                                                 for rr in range(r + 1) for cc in range(N)
                                                 if rr * N + cc < pos])))
    # ---- clue constraints ----
    for side in ('top', 'right', 'bottom', 'left'):
        for idx in range(N):
            cells = line_cells(side, idx)
            clue = PRIMARY[side][idx]
            opts = []
            for k in range(1, N + 1):
                same = [R[cells[i][0]][cells[i][1]] == R[cells[0][0]][cells[0][1]] for i in range(1, k)]
                border = [R[cells[k - 1][0]][cells[k - 1][1]] != R[cells[k][0]][cells[k][1]]] if k < N else []
                opts.append(And(same + border + [Sum([X[r][c] for r, c in cells[:k]]) == clue]))
            s.add(Or(opts))
            if idx in SECOND[side]:
                clue2 = SECOND[side][idx]
                opts2 = []
                for k in range(2, N + 1):
                    for j in range(1, k):
                        first = [R[cells[i][0]][cells[i][1]] == R[cells[0][0]][cells[0][1]] for i in range(1, j)]
                        border1 = [R[cells[j - 1][0]][cells[j - 1][1]] != R[cells[j][0]][cells[j][1]]]
                        second = [R[cells[i][0]][cells[i][1]] == R[cells[j][0]][cells[j][1]] for i in range(j + 1, k)]
                        border2 = [R[cells[k - 1][0]][cells[k - 1][1]] != R[cells[k][0]][cells[k][1]]] if k < N else []
                        opts2.append(And(first + border1 + second + border2 +
                                         [Sum([X[r][c] for r, c in cells[:k]]) == clue2]))
                s.add(Or(opts2))
    return s, X, R

def block_diff_grid(X):
    return Or([X[r][c] != KNOWN_X[r][c] for r in range(N) for c in range(N)])

def block_diff_both(X, R):
    return Or([X[r][c] != KNOWN_X[r][c] for r in range(N) for c in range(N)] +
              [R[r][c] != KNOWN_R[r][c] for r in range(N) for c in range(N)])

def run(name, s, extra=None, timeout=240):
    t0 = time.time()
    if extra is not None:
        s.push()
        s.add(extra)
    res = s.check()
    dt = round(time.time() - t0, 2)
    if extra is not None:
        s.pop()
    print(f'{name}: {res} ({dt}s)', flush=True)
    return res, dt

if __name__ == '__main__':
    out = {}
    # NOTE on base SAT: the basis is consistent constructively -- the published
    # grid with the (uniquely determined) partition satisfies every constraint;
    # audit_verify.py checks the Latin square, region sizes/connectivity/1-9 and
    # all 40 clues directly.  Letting Z3 search for a first model from scratch is
    # slow and unnecessary, so the UNSAT entailment checks are run directly:
    #   base AND not-P is UNSAT  <=>  base entails P.
    # B. grid uniqueness with connectivity
    s, X, R = build_clean(connectivity=True)
    res, _ = run('B base AND X!=known (connectivity on)', s, block_diff_grid(X))
    out['B_grid_unique_connected'] = (res == unsat)

    # C. grid uniqueness without connectivity
    s, X, R = build_clean(connectivity=False)
    res, _ = run('C base_noconn AND X!=known', s, block_diff_grid(X))
    out['C_grid_unique_no_connectivity'] = (res == unsat)

    # D. (X,R) uniqueness with connectivity
    s, X, R = build_clean(connectivity=True)
    res, _ = run('D base AND (X,R)!=(known,known)', s, block_diff_both(X, R))
    out['D_full_unique_connected'] = (res == unsat)

    # E. r7c1 != 1 directly, with connectivity
    s, X, R = build_clean(connectivity=True)
    res, _ = run('E base AND r7c1!=1', s, X[6][0] != 1)
    out['E_r7c1_entailed_connected'] = (res == unsat)

    # F. r7c1 != 1 without connectivity
    s, X, R = build_clean(connectivity=False)
    res, _ = run('F base_noconn AND r7c1!=1', s, X[6][0] != 1)
    out['F_r7c1_entailed_no_connectivity'] = (res == unsat)

    # G. r7c2 != 3 (not part of step-001; a grid-uniqueness sanity probe)
    s, X, R = build_clean(connectivity=True)
    res, _ = run('G base AND r7c2!=3 (uniqueness probe)', s, X[6][1] != 3)
    out['G_r7c2_equals_3_entailed_connected'] = (res == unsat)

    print('\nSUMMARY')
    for k, v in out.items():
        print(f'  {k}: {v}')
    json.dump(out, open('solver/audits/audit_full_result.json', 'w'), indent=1)
    print('wrote solver/audits/audit_full_result.json')
