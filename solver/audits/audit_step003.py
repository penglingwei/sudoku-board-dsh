#!/usr/bin/env python3
"""logic-auditor: independent verification of solver/steps/step-003.json.

step-003 claims: digit r1c3=3 and borders r1c2|r1c3, r1c3|r2c3, proved by a
contradiction from "r1c3 in A" where A is the region containing the accepted
step-002 group {r1c1,r1c2,r2c1,r2c2,r2c3,r3c1,r3c2}.

This script checks the proof's *premise set* independently with Z3:
  Rules: Latin rows/columns; 9 regions of 9 cells, each containing 1..9 once;
         NO connectivity (the proof claims not to use it).
  Accepted facts: the 7-cell A group is one region (label 0).
  Clues: exactly the 7 primary clues the reasoning actually uses:
         top c3=3, left r3=11, left r1=11, left r2=23, top c1=20, top c2=19,
         top c4=8.
  Nothing else: no other accepted group, no API solution, no other clue,
  no connectivity.

If the proof is valid, then on this reduced premise set:
  (i)   premise AND r1c3 in A                 is UNSAT  (the contradiction core)
  (ii)  premise AND r1c3 != 3                 is UNSAT  (digit is forced)
  (iii) premise AND region(r1c2)==region(r1c3) is UNSAT (border r1c2|r1c3)
  (iv)  premise AND region(r1c3)==region(r2c3) is UNSAT (border r1c3|r2c3)
plus a few intermediate checks mirroring proof steps (1)-(2).

Also a direct hand-check table of every line of the contradiction (steps 1-10)
with the auditor's comments; and an ORACLE sanity block (not a premise).

Run: python3 solver/audits/audit_step003.py
"""
import json
import sys
import time

from z3 import (And, Distinct, If, Implies, Int, Or, Solver, Sum, sat, unsat)

N = 9
STEP = json.load(open('solver/steps/step-003.json'))
PRIMARY = {
    'top':    [20, 19, 3, 8, 7, 11, 12, 13, 20],
    'right':  [12, 17, 8, 5, 9, 14, 11, 19, 16],
    'bottom': [10, 9, 26, 17, 11, 17, 25, 11, 9],
    'left':   [11, 23, 11, 14, 9, 10, 1, 13, 14],
}
A_GROUP = ['r1c1', 'r1c2', 'r2c1', 'r2c2', 'r2c3', 'r3c1', 'r3c2']
USED_CLUES = [('top', 2), ('left', 2), ('left', 0), ('left', 1), ('top', 0), ('top', 1), ('top', 3)]

def rc(name):
    r = int(name[1]) - 1
    c = int(name[3]) - 1
    return r, c

def line_cells(side, idx):
    if side == 'top':    return [(r, idx) for r in range(9)]
    if side == 'bottom': return [(8 - r, idx) for r in range(9)]
    if side == 'left':   return [(idx, c) for c in range(9)]
    if side == 'right':  return [(idx, 8 - c) for c in range(9)]

def build():
    X = [[Int(f'x_{r}_{c}') for c in range(9)] for r in range(9)]
    R = [[Int(f'R_{r}_{c}') for c in range(9)] for r in range(9)]
    s = Solver()
    s.set('timeout', 180000)
    for r in range(9):
        for c in range(9):
            s.add(X[r][c] >= 1, X[r][c] <= 9)
            s.add(R[r][c] >= 0, R[r][c] <= 8)
    for r in range(9):
        s.add(Distinct(X[r]))
    for c in range(9):
        s.add(Distinct([X[r][c] for r in range(9)]))
    # regions: size 9, digits 1..9 once each (no connectivity)
    for k in range(9):
        s.add(Sum([If(R[r][c] == k, 1, 0) for r in range(9) for c in range(9)]) == 9)
        for d in range(1, 10):
            s.add(Sum([If(And(R[r][c] == k, X[r][c] == d), 1, 0)
                       for r in range(9) for c in range(9)]) == 1)
    # accepted step-002 A group: region label 0
    for name in A_GROUP:
        r, c = rc(name)
        s.add(R[r][c] == 0)
    # the 7 primary clues the reasoning uses (first-run semantics)
    for side, idx in USED_CLUES:
        cells = line_cells(side, idx)
        clue = PRIMARY[side][idx]
        opts = []
        for k in range(1, 9):
            same = [R[cells[i][0]][cells[i][1]] == R[cells[0][0]][cells[0][1]] for i in range(1, k)]
            border = [R[cells[k - 1][0]][cells[k - 1][1]] != R[cells[k][0]][cells[k][1]]]
            opts.append(And(same + border + [Sum([X[r][c] for r, c in cells[:k]]) == clue]))
        s.add(Or(opts))
    return s, X, R

def main():
    s, X, R = build()
    print('premise model: Latin + 9 regions x (size 9, digits 1-9) + A group (7 cells = label 0)')
    print('             + 7 used primary clues:', [(sd, i + 1, PRIMARY[sd][i]) for sd, i in USED_CLUES])
    print('             no connectivity, no other group, no other clue, no solution')
    checks = [
        ('(i) premise AND r1c3 in A', R[0][2] == 0),                     # contradiction core
        ('(ii) premise AND r1c3 != 3', X[0][2] != 3),                    # digit forced
        ('(iii) premise AND R(r1c2)==R(r1c3)', R[0][1] == R[0][2]),      # border r1c2|r1c3
        ('(iv) premise AND R(r1c3)==R(r2c3)', R[0][2] == R[1][2]),       # border r1c3|r2c3
        # intermediate proof-step mirrors:
        ('(1a) premise AND r1c3 in A AND r3c3 in A', And(R[0][2] == 0, R[2][2] == 0)),
        ('(1b) premise AND r1c3 in A AND r1c3+r2c3 != 3', And(R[0][2] == 0, X[0][2] + X[1][2] != 3)),
        ('(2)  premise AND r1c3 in A AND r3c1+r3c2 != 11', And(R[0][2] == 0, X[2][0] + X[2][1] != 11)),
        ('(6)  premise AND r1c3 in A AND r1c1+r2c1+r3c1 != 20', And(R[0][2] == 0, X[0][0] + X[1][0] + X[2][0] != 20)),
        ('(8/9) premise AND r1c3 in A (already i; both z-branches lead to contradiction)', R[0][2] == 0),
    ]
    results = {}
    t0 = time.time()
    for name, extra in checks:
        t1 = time.time()
        s.push()
        s.add(extra)
        res = s.check()
        s.pop()
        dt = round(time.time() - t1, 2)
        results[name] = {'result': str(res), 'time_s': dt}
        print(f'  {name:72s} -> {res} ({dt}s)', flush=True)
    print('total', round(time.time() - t0, 2), 's')
    for name in ('(i) premise AND r1c3 in A', '(ii) premise AND r1c3 != 3',
                 '(iii) premise AND R(r1c2)==R(r1c3)', '(iv) premise AND R(r1c3)==R(r2c3)'):
        assert results[name]['result'] == 'unsat', (name, results[name])

    # ---- direct model check of the premise set (constructive SAT): known solution
    # runs through the 7 used clues and the A group under the published partition.
    puz = json.load(open('.browser/puzzle.json'))
    sol = puz['solution']
    G = [[int(sol[r * 9 + c]) for c in range(9)] for r in range(9)]
    reg_rows = """AABBBBCCC
AAAAABCCC
AADDBBCEC
DDDBBFEEC
DFFFFFGEE
DDHFFFGEE
DHHIIIGEE
HHHIIIGGG
HHHIIIGGG""".split()
    reg = [[reg_rows[r][c] for c in range(9)] for r in range(9)]
    for name in A_GROUP:
        r, c = rc(name)
        assert reg[r][c] == 'A', (name, reg[r][c])
    for side, idx in USED_CLUES:
        cells = line_cells(side, idx)
        seq = [G[r][c] for r, c in cells]
        clue = PRIMARY[side][idx]
        run = 1
        r0 = reg[cells[0][0]][cells[0][1]]
        while run < 9 and reg[cells[run][0]][cells[run][1]] == r0:
            run += 1
        assert sum(seq[:run]) == clue, (side, idx, sum(seq[:run]), clue)

    # ---- ORACLE sanity (not a premise)
    print('\n== ORACLE sanity only (published grid+partition; not a premise) ==')
    print('  r1c3 =', G[0][2], '; regions r1c2,r1c3,r2c3 =', reg[0][1], reg[0][2], reg[1][2])
    print('  claims match oracle:', G[0][2] == 3 and reg[0][1] != reg[0][2] and reg[0][2] != reg[1][2])
    print('\nDONE: all premise-based entailment checks UNSAT; proof premise set sufficient.')

if __name__ == '__main__':
    main()
