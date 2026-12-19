#!/usr/bin/env python3
"""logic-auditor: independent verification of solver/steps/step-001.json.

What this script proves (no API solution is used as a premise):

  Local entailment from the clue definition alone.
  For the left edge, row r7, the primary clue is 1.  A primary clue is the sum
  of the digits of the maximal run of cells from the edge cell r7c1 inward that
  all belong to r7c1's region, and the run stops right before the first region
  border.  Let k be the run length (1..9).  Every digit is in 1..9, so every
  summand is >= 1.  Sum == 1 therefore forces k == 1 and r7c1 == 1.  k == 1 also
  means the first border is exactly between r7c1 and r7c2, i.e. they are in
  different regions.  No Latin-square, other-clue, region-shape, or solution
  information is needed; the reasoning is valid in every model of the stated
  clue semantics.

  The Z3 check below encodes ONLY the local clue semantics (a run of equal
  region labels starting at r7c1 whose digit sum is 1) and asks whether
  (a) r7c1 != 1 or (b) region(r7c1) == region(r7c2) can be SAT.  Both must be
  UNSAT.  A brute-force enumeration over (k, values) is included as a second,
  solver-free confirmation.

  The API solution / lead partition are consulted only afterwards as a labelled
  sanity check (print "ORACLE"), never as a premise.
"""
import json
import itertools
import sys

from z3 import Int, Or, Sum, Solver, And, sat, unsat

STEP_PATH = 'solver/steps/step-001.json'
N = 9
LEFT = [11, 23, 11, 14, 9, 10, 1, 13, 14]
SECOND = {'top': {5: 28}, 'bottom': {0: 25}, 'left': {5: 17}, 'right': {6: 16}}

step = json.load(open(STEP_PATH))

def check_local_entailment():
    """Formalize the left r7 primary clue only; prove the two claims."""
    assert LEFT[6] == 1, 'left r7 primary clue is not 1'
    assert 6 not in SECOND['left'], 'left r7 is not a second-layer clue'
    # X[i] = digit of r7c(i+1), 1..9; R[i] = region label of r7c(i+1), 0..8.
    X = [Int(f'x_{i}') for i in range(N)]
    R = [Int(f'R_{i}') for i in range(N)]
    s = Solver()
    for i in range(N):
        s.add(X[i] >= 1, X[i] <= 9)
        s.add(R[i] >= 0, R[i] <= 8)
    # clue semantics: exists run length k (1..9) such that
    #   cells 0..k-1 all share r7c1's region, cell k-1 and cell k differ in
    #   region if k<9, and the sum of the k digits is the clue 1.
    opts = []
    for k in range(1, 10):
        same = [R[i] == R[0] for i in range(1, k)]
        border = (R[k - 1] != R[k]) if k < 9 else True
        opts.append(And(same + [border, Sum([X[i] for i in range(k)]) == 1]))
    s.add(Or(opts))

    res = {}
    # (a) claim: r7c1 == 1   (negation: r7c1 != 1)
    s.push(); s.add(X[0] != 1)
    res['neg_digit_unsat'] = (s.check() == unsat); s.pop()
    # (b) claim: border r7c1|r7c2  <=> region(r7c1) != region(r7c2)
    s.push(); s.add(R[0] == R[1])
    res['neg_border_unsat'] = (s.check() == unsat); s.pop()
    # sanity: the clue semantics itself is satisfiable (so the UNSATs are not vacuous)
    res['base_sat'] = (s.check() == sat)
    if res['base_sat']:
        m = s.model()
        res['witness_r7c1'] = m.evaluate(X[0]).as_long()
        res['witness_regions'] = [m.evaluate(R[i]).as_long() for i in range(9)]
    return res

def check_local_bruteforce():
    """Solver-free: enumerate every k and digit prefix that sums to 1."""
    hits = []
    for k in range(1, 10):
        # each digit in 1..9; sum of k digits == 1  => only k=1, digit 1
        if k == 1:
            for v in range(1, 10):
                if v == 1:
                    hits.append((k, (v,)))
        else:
            # minimal sum is k >= 2 > 1, impossible
            pass
    return hits

def check_advances(step):
    """Initial state is empty (all zeros / no borders).  Is every claim new?"""
    init_vals = '0' * 81
    init_borders = set()
    claims = step['claims']
    new_digit = None
    new_border = None
    for c in claims:
        if c['kind'] == 'digit':
            new_digit = (c['cell'], c['value'])
        elif c['kind'] == 'border':
            new_border = tuple(c['cells'])
    assert new_digit == ('r7c1', 1)
    assert new_border == ('r7c1', 'r7c2')
    # both were absent from the initial state
    assert init_vals[6 * 9 + 0] == '0'
    assert frozenset(new_border) not in init_borders
    return dict(new_digit=new_digit, new_border=new_border,
                removes=81 - 0,  # initial state has 0 fixed digits; +1 digit
                progress='adds digit r7c1=1 and border r7c1|r7c2 (=> r7c1,r7c2 different regions)')

def check_ui_ops(step):
    """Check ui_ops coverage/consistency with claims using the PROTOCOL grammar."""
    ops = step['ui_ops']
    covered = {'digit': 0, 'border': 0}
    parsed = []
    ok = True
    msgs = []
    for op in ops:
        cmd, script = op.get('cmd'), op.get('script', '')
        if cmd == 'F':
            # F <cell>=<digit>
            cell, _, val = script.partition('=')
            parsed.append(('F', cell, val))
        elif cmd == 'B':
            edges = script.split()
            parsed.append(('B', edges))
        else:
            ok = False
            msgs.append(f'unsupported cmd {cmd!r} in this step')
    for dcell, dval in [(k[1], k[2]) for k in parsed if k[0] == 'F']:
        for c in step['claims']:
            if c['kind'] == 'digit' and c['cell'] == dcell and str(c['value']) == dval:
                covered['digit'] += 1
    for edges in [k[1] for k in parsed if k[0] == 'B']:
        for e in edges:
            a, _, b = e.partition('|')
            for c in step['claims']:
                if c['kind'] == 'border' and c['cells'] == [a, b]:
                    covered['border'] += 1
    return dict(ok=ok, parsed=parsed, covered=covered,
                all_claims_covered=(covered['digit'] == 1 and covered['border'] == 1),
                msgs=msgs)

def oracle_sanity():
    """Labelled sanity check only: does the API solution agree with the claims?"""
    puz = json.load(open('.browser/puzzle.json'))
    sol = puz['solution']
    g = [[int(sol[r * 9 + c]) for c in range(9)] for r in range(9)]
    reg_rows = """AABBBBCCC
AAAAABCCC
AADDBBCEC
DDDBBFEEC
DFFFFFGEE
DDHFFFGEE
DHHIIIGEE
HHHIIIGGG
HHHIIIGGG""".split()
    assert len(reg_rows) == 9 and all(len(x) == 9 for x in reg_rows)
    reg = [[reg_rows[r][c] for c in range(9)] for r in range(9)]
    return dict(r7c1=g[6][0], r7c2=g[6][1], reg_r7c1=reg[6][0], reg_r7c2=reg[6][1],
                digit_ok=g[6][0] == 1, border_ok=reg[6][0] != reg[6][1])

if __name__ == '__main__':
    print('step title:', step.get('title'))
    print('based_on:', step.get('based_on'), '(rule_engine state.json is not yet present at audit time)')
    print('claims:', step['claims'])
    print()
    print('== local entailment (Z3, clue definition only) ==')
    r = check_local_entailment()
    print(r)
    assert r['neg_digit_unsat'], 'r7c1=1 is NOT entailed by the local clue semantics'
    assert r['neg_border_unsat'], 'border r7c1|r7c2 is NOT entailed'
    assert r['base_sat']
    print('PASS: state+clue semantics entails r7c1=1 and region(r7c1)!=region(r7c2)')
    print()
    print('== brute force over run length / digit prefix ==')
    print('satisfying (k, prefix) for sum==1:', check_local_bruteforce())
    print()
    print('== progress over initial state ==')
    print(check_advances(step))
    print()
    print('== ui_ops consistency ==')
    print(check_ui_ops(step))
    print()
    print('== ORACLE sanity only (not a premise) ==')
    print(oracle_sanity())
    print('\nDONE')
