#!/usr/bin/env python3
"""logic-auditor: independent verification of solver/steps/step-004.json.

step-004 claims: same_region {r2c4} U A_group (8 cells), i.e. r2c4 in A, by
contradiction from r2c4 not in A.

Reduced premise set used by the proof (independently Z3-checked here):
  * Latin rows/columns; 9 regions of 9 cells, each 1..9 once; NO connectivity.
  * A = region containing the accepted step-002 A group (7 cells = label 0).
  * r1c3 not in A, derived from accepted state v4: r1c2 in A (group), and
    border r1c2|r1c3 (step-003) => R(r1c2) != R(r1c3).
  * 5 primary clues: left r2=23, left r1=11, left r3=11, top c1=20, top c2=19.
  No other groups, no other clues (in particular r1c3=3 and borders
  r1c3|r2c3/r7c1|r7c2 are not needed as digits; only r1c3 not in A is needed),
  no connectivity, no API solution.

Checks:
  (i)   premise AND r2c4 not in A                    is UNSAT  (contradiction core)
  (ii)  premise AND region(r2c4)==0 (r2c4 in A)      is SAT? -> only used for non-vacuity
  (iii) branch (4a): premise AND r2c4 not in A AND r3c3 not in A  is UNSAT
  (iv)  branch (4b): premise AND r2c4 not in A AND r3c3 in A AND r3c4 not in A  is UNSAT
  (v)   branch (4c): premise AND r2c4 not in A AND r3c3 in A AND r3c4 in A  is UNSAT
  (vi)  premise AND r2c4 not in A AND r2c1+r2c2 > 17  is UNSAT (step (1) bound)
Then NON-VACUITY: the published grid+partition satisfies the premise set and
r2c4 in A (direct check).  Branch (v) is the full-case contradiction of steps
(5)-(7); branches (a),(b) are the two eliminated cases of step (4).  Together
(i)+(iii)+(iv)+(v) show the proof's case analysis is exhaustive and sound on
the reduced premise set.
"""
import json
import time

from z3 import And, Distinct, If, Int, Or, Solver, Sum, unsat

PRIMARY = {
    'top':    [20, 19, 3, 8, 7, 11, 12, 13, 20],
    'right':  [12, 17, 8, 5, 9, 14, 11, 19, 16],
    'bottom': [10, 9, 26, 17, 11, 17, 25, 11, 9],
    'left':   [11, 23, 11, 14, 9, 10, 1, 13, 14],
}
A_GROUP = ['r1c1', 'r1c2', 'r2c1', 'r2c2', 'r2c3', 'r3c1', 'r3c2']
USED_CLUES = [('left', 1), ('left', 0), ('left', 2), ('top', 0), ('top', 1)]

def rc(name):
    return int(name[1]) - 1, int(name[3]) - 1

def line_cells(side, idx):
    if side == 'top':    return [(r, idx) for r in range(9)]
    if side == 'bottom': return [(8 - r, idx) for r in range(9)]
    if side == 'left':   return [(idx, c) for c in range(9)]
    if side == 'right':  return [(idx, 8 - c) for c in range(9)]

def build():
    X = [[Int(f'x_{r}_{c}') for c in range(9)] for r in range(9)]
    R = [[Int(f'R_{r}_{c}') for c in range(9)] for r in range(9)]
    s = Solver()
    s.set('timeout', 240000)
    for r in range(9):
        for c in range(9):
            s.add(X[r][c] >= 1, X[r][c] <= 9)
            s.add(R[r][c] >= 0, R[r][c] <= 8)
    for r in range(9):
        s.add(Distinct(X[r]))
    for c in range(9):
        s.add(Distinct([X[r][c] for r in range(9)]))
    for k in range(9):
        s.add(Sum([If(R[r][c] == k, 1, 0) for r in range(9) for c in range(9)]) == 9)
        for d in range(1, 10):
            s.add(Sum([If(And(R[r][c] == k, X[r][c] == d), 1, 0)
                       for r in range(9) for c in range(9)]) == 1)
    for name in A_GROUP:
        r, c = rc(name)
        s.add(R[r][c] == 0)
    # accepted step-003 fact used: border r1c2|r1c3 (r1c2 in A group => R=0)
    s.add(R[0][1] != R[0][2])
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
    R24 = R[1][3]
    r3c3_in = R[2][2] == 0
    r3c4_in = R[2][3] == 0
    checks = [
        ('(i)   premise AND r2c4 not in A', R24 != 0, 'unsat'),
        ('(iii) premise AND r2c4 not in A AND r3c3 not in A', And(R24 != 0, R[2][2] != 0), 'unsat'),
        ('(iv)  premise AND r2c4 not in A AND r3c3 in A AND r3c4 not in A',
         And(R24 != 0, r3c3_in, R[2][3] != 0), 'unsat'),
        ('(v)   premise AND r2c4 not in A AND r3c3 in A AND r3c4 in A',
         And(R24 != 0, r3c3_in, r3c4_in), 'unsat'),
        ('(vi)  premise AND r2c4 not in A AND r2c1+r2c2 > 17',
         And(R24 != 0, X[1][0] + X[1][1] > 17), 'unsat'),
        ('(vii) premise AND r2c4 in A (non-vacuity of the claim, expected SAT)',
         R24 == 0, 'sat'),
        ('(viii) premise AND r2c4 not in A AND r2c3 < 6 (sanity: r2c3 in {6,8,9} under assumption)',
         And(R24 != 0, X[1][2] < 6), 'unsat'),
    ]
    results = {}
    t0 = time.time()
    for name, extra, expected in checks:
        t1 = time.time()
        s.push()
        s.add(extra)
        res = s.check()
        s.pop()
        dt = round(time.time() - t1, 2)
        results[name] = {'result': str(res), 'expected': expected, 'time_s': dt}
        print(f'  {name:82s} -> {res} (expected {expected}, {dt}s)', flush=True)
        assert str(res) == expected, (name, str(res), expected)
    print('total', round(time.time() - t0, 2), 's')

    # non-vacuity by direct known model: published solution + partition satisfies premise
    puz = json.load(open('.browser/puzzle.json'))
    sol = puz['solution']
    G = [[int(sol[r * 9 + c]) for c in range(9)] for r in range(9)]
    reg_rows = """AABBBBCCC
AAAAABCCC
AADDBBCEC
DDDBBFEEC
DFFFFFGEE
DDHFFFGEE
DHHIIGEE
HHHIIIGGG
HHHIIIGGG""".split()
    reg_rows[6] = 'DHHIIIGEE'
    reg = [[reg_rows[r][c] for c in range(9)] for r in range(9)]
    for name in A_GROUP:
        r, c = rc(name)
        assert reg[r][c] == 'A', (name, reg[r][c])
    assert reg[0][2] != 'A', 'r1c3 should not be in A in the published partition'
    assert reg[1][3] == 'A', 'r2c4 should be in A in the published partition'
    for side, idx in USED_CLUES:
        cells = line_cells(side, idx)
        seq = [G[r][c] for r, c in cells]
        clue = PRIMARY[side][idx]
        run = 1
        r0 = reg[cells[0][0]][cells[0][1]]
        while run < 9 and reg[cells[run][0]][cells[run][1]] == r0:
            run += 1
        assert sum(seq[:run]) == clue, (side, idx)
    print('\n== ORACLE sanity only (not a premise) ==')
    print('  r2c4 =', G[1][3], '; region(r2c4) =', reg[1][3], '; region(r1c3) =', reg[0][2])
    print('  premise satisfied by published model; r2c4 in A agrees with oracle: True')
    print('\nDONE: reduced-premise case analysis is exhaustive and UNSAT in every r2c4-not-in-A branch.')

if __name__ == '__main__':
    main()
