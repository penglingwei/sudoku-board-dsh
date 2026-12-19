#!/usr/bin/env python3
"""logic-auditor independent checks (does not edit any non-audit file).

Part A: parse the 40 clues from .browser/puzzle-def.json coordinates, cross-check
        the arrays quoted in solver/PROTOCOL.md, and check the clue semantics
        against the author's solution + lead's region partition.
Part B: given the fixed solution, independently re-derive k1 / k2 from prefix sums
        and verify the partition constraints (same-region / border) that the clues
        imply, then enumerate all partitions satisfying:
          9 regions of 9 connected cells, each region contains 1..9 exactly once,
          every clue's first/second border position.
        (Z3 encoding written from scratch; this is a second encoding besides
         analysis/logic/partition_uniqueness.py and analysis/solve_regions.py.)

The known solution IS used here, but only for the explicitly-labelled
"solution fixed" sub-question.  It is NOT used as a premise in the initial-state
entailment audit (see audit_entail.py).
"""
import json
import sys
from z3 import *

N = 9
ROOT = '.'
DEF = json.load(open(f'{ROOT}/.browser/puzzle-def.json'))
PUZ = json.load(open(f'{ROOT}/.browser/puzzle.json'))

# ---- quoted data from solver/PROTOCOL.md -----------------------------------
QUOTED = {
    'top':    [20, 19, 3, 8, 7, 11, 12, 13, 20],
    'right':  [12, 17, 8, 5, 9, 14, 11, 19, 16],
    'bottom': [10, 9, 26, 17, 11, 17, 25, 11, 9],
    'left':   [11, 23, 11, 14, 9, 10, 1, 13, 14],
}
QUOTED_SECOND = {('top', 5): 28, ('right', 6): 16, ('bottom', 0): 25, ('left', 5): 17}
# 1-based positions per PROTOCOL text: top c6, right r7, bottom c1, left r6

# ---- 1. parse coordinates ---------------------------------------------------
def parse_clues():
    """Return primary[side][idx], second[side][idx], raw list of (x,y,val)."""
    primary = {s: {} for s in ('top', 'right', 'bottom', 'left')}
    second = {s: {} for s in ('top', 'right', 'bottom', 'left')}
    raw = []
    assert DEF['gridSize'] == 9
    assert DEF['regions'] == [], 'regions is not empty: %r' % (DEF['regions'],)
    assert len(DEF['givenConstraints']) == 1
    gc = DEF['givenConstraints'][0]
    assert gc['type'] == 'cosmeticText', gc['type']
    for seg in gc['segments']:
        assert len(seg['cells']) == 1
        x, y = seg['cells'][0]
        val = int(seg['parameters']['text'])
        if y == -0.5:
            side, idx, layer = 'top', round(x - 0.5), 'primary'
        elif y == -1.5:
            side, idx, layer = 'top', round(x - 0.5), 'second'
        elif x == 9.5:
            side, idx, layer = 'right', round(y - 0.5), 'primary'
        elif x == 10.5:
            side, idx, layer = 'right', round(y - 0.5), 'second'
        elif y == 9.5:
            side, idx, layer = 'bottom', round(x - 0.5), 'primary'
        elif y == 10.5:
            side, idx, layer = 'bottom', round(x - 0.5), 'second'
        elif x == -0.5:
            side, idx, layer = 'left', round(y - 0.5), 'primary'
        elif x == -1.5:
            side, idx, layer = 'left', round(y - 0.5), 'second'
        else:
            raise AssertionError(('unclassified clue coordinate', x, y))
        assert 0 <= idx <= 8, (side, idx)
        d = primary if layer == 'primary' else second
        assert idx not in d[side], ('duplicate', side, idx, layer)
        d[side][idx] = val
        raw.append((x, y, val, side, idx, layer))
    for side in primary:
        assert sorted(primary[side]) == list(range(9)), (side, sorted(primary[side]))
    assert sum(len(v) for v in primary.values()) == 36
    assert sum(len(v) for v in second.values()) == 4
    return primary, second, raw

PRIMARY, SECOND, RAW = parse_clues()

def line_cells(side, idx):
    """Cells from the edge inward: index 0 is the cell adjacent to the clue."""
    if side == 'top':    return [(r, idx) for r in range(9)]
    if side == 'bottom': return [(8 - r, idx) for r in range(9)]
    if side == 'left':   return [(idx, c) for c in range(9)]
    if side == 'right':  return [(idx, 8 - c) for c in range(9)]
    raise AssertionError(side)

# coordinate convention sanity: top c1 is r1c1, right r1 is r1c9, bottom c1 is r9c1, left r1 is r1c1
assert line_cells('top', 0)[0] == (0, 0)
assert line_cells('top', 8)[0] == (0, 8)
assert line_cells('right', 0)[0] == (0, 8)
assert line_cells('bottom', 0)[0] == (8, 0)
assert line_cells('left', 0)[0] == (0, 0)
assert line_cells('left', 6)[0] == (6, 0)

def cross_check_quoted():
    problems = []
    for side in ('top', 'right', 'bottom', 'left'):
        got = [PRIMARY[side][i] for i in range(9)]
        if got != QUOTED[side]:
            problems.append(f'primary {side}: parsed {got} != protocol {QUOTED[side]}')
    got_second = {}
    for side in ('top', 'right', 'bottom', 'left'):
        for idx, v in SECOND[side].items():
            got_second[(side, idx)] = v
    if got_second != QUOTED_SECOND:
        problems.append(f'second: parsed {got_second} != protocol {QUOTED_SECOND}')
    return problems

# ---- known solution / partition (oracle, labelled) -------------------------
SOL = PUZ['solution']
assert len(SOL) == 81
G = [[int(SOL[r * 9 + c]) for c in range(9)] for r in range(9)]
KNOWN_R = """AABBBBCCC
AAAAABCCC
AADDBBCEC
DDDBBFEEC
DFFFFFGEE
DDHFFFGEE
DHHIIIGEE
HHHIIIGGG
HHHIIIGGG""".split()
assert len(KNOWN_R) == 9 and all(len(x) == 9 for x in KNOWN_R)
REG = [[KNOWN_R[r][c] for c in range(9)] for r in range(9)]

def check_latin(G):
    for r in range(9):
        assert sorted(G[r]) == list(range(1, 10)), ('row', r + 1, G[r])
    for c in range(9):
        assert sorted(G[r][c] for r in range(9)) == list(range(1, 10)), ('col', c + 1)

def check_partition(REG, G):
    """9 labels, each 9 cells, connected 4-adj, digits 1..9 once."""
    labs = sorted(set(x for row in REG for x in row))
    assert labs == list('ABCDEFGHI'), labs
    for lab in labs:
        cells = [(r, c) for r in range(9) for c in range(9) if REG[r][c] == lab]
        assert len(cells) == 9, (lab, len(cells))
        # connected
        cellset = set(cells)
        seen = {cells[0]}
        stack = [cells[0]]
        while stack:
            r, c = stack.pop()
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                q = (r + dr, c + dc)
                if q in cellset and q not in seen:
                    seen.add(q)
                    stack.append(q)
        assert len(seen) == 9, (lab, 'disconnected', sorted(cellset - seen))
        assert sorted(G[r][c] for r, c in cells) == list(range(1, 10)), (lab, [G[r][c] for r, c in cells])

def run_len_from_edge(side, idx, REG):
    """Number of consecutive cells from the edge that share the first cell's region."""
    cells = line_cells(side, idx)
    first = REG[cells[0][0]][cells[0][1]]
    k = 1
    for j in range(1, 9):
        if REG[cells[j][0]][cells[j][1]] == first:
            k += 1
        else:
            break
    assert k <= 8, ('region covers whole line?', side, idx)
    return k

def check_clues_with_known(G, REG):
    """Check every primary/second clue with the stated semantics against the
    known solution and known partition.  Returns (rows, k1, k2)."""
    rows = []
    k1 = {}
    k2 = {}
    for side in ('top', 'right', 'bottom', 'left'):
        for idx in range(9):
            cells = line_cells(side, idx)
            seq = [G[r][c] for r, c in cells]
            clue = PRIMARY[side][idx]
            run = run_len_from_edge(side, idx, REG)
            s = 0
            hit = None
            for k in range(1, 10):
                s += seq[k - 1]
                if s == clue:
                    hit = k
                    break
                if s > clue:
                    break
            assert hit == run, ('primary', side, idx, clue, 'run', run, 'prefix hit', hit, seq)
            assert hit is not None and hit <= 8
            k1[(side, idx)] = hit
            if idx in SECOND[side]:
                clue2 = SECOND[side][idx]
                # cumulative sum from edge up to just before the SECOND border
                s = 0
                hit2 = None
                for k in range(1, 10):
                    s += seq[k - 1]
                    if s == clue2:
                        hit2 = k
                        break
                    if s > clue2:
                        break
                # second run = cells k1..hit2-1 all in the region of cell k1
                cells2 = line_cells(side, idx)
                reg1 = REG[cells[0][0]][cells[0][1]]
                reg2 = REG[cells2[hit - 1 + 1][0]][cells2[hit - 1 + 1][1]] if hit < 9 else None
                # count second run length from cell index hit onward
                run2 = 1
                for j in range(hit, 8):
                    if REG[cells2[j + 1][0]][cells2[j + 1][1]] == REG[cells2[hit][0]][cells2[hit][1]]:
                        run2 += 1
                    else:
                        break
                assert hit2 == hit + run2, ('second', side, idx, clue2, 'hit2', hit2, 'k1', hit, 'run2', run2, seq)
                assert hit2 <= 8
                assert REG[cells2[hit - 1][0]][cells2[hit - 1][1]] != REG[cells2[hit][0]][cells2[hit][1]]
                # independent recalc: cumulative sum over first hit+run2 cells
                assert sum(seq[:hit + run2]) == clue2
                assert sum(seq[:hit]) == clue
                k2[(side, idx)] = hit2
                rows.append(dict(side=side, idx=idx, clue=clue, k1=hit, hit2=hit2,
                                 k2=hit2, run2=run2, clue2=clue2,
                                 second_only=sum(seq[hit:hit + run2])))
            else:
                rows.append(dict(side=side, idx=idx, clue=clue, k1=hit))
    return rows, k1, k2

def alternative_readings(G, REG):
    """Try plausible alternative readings of the second clue and show they fail."""
    out = []
    ok = True
    for (side, idx), clue2 in QUOTED_SECOND.items():
        cells = line_cells(side, idx)
        seq = [G[r][c] for r, c in cells]
        run = run_len_from_edge(side, idx, REG)
        # A: second-only segment sum == clue2 ?
        run2 = 1
        for j in range(run, 8):
            if REG[cells[j + 1][0]][cells[j + 1][1]] == REG[cells[run][0]][cells[run][1]]:
                run2 += 1
            else:
                break
        a = sum(seq[run:run + run2])
        # B: cumulative through the cell AFTER the second border
        b = sum(seq[:run + run2 + 1]) if run + run2 < 8 else None
        # C: cumulative through first border only (i.e. same as primary)
        c = sum(seq[:run])
        out.append((side, idx, clue2, dict(second_only=a, through_cell_after_second_border=b,
                                           first_run_only=c,
                                           stated_cumulative=sum(seq[:run + run2]))))
    return out

# ---- 2. independent Z3 uniqueness of partition given fixed solution --------
def partition_models(G, k1map, k2map, connected=True, max_solutions=2, timeout_ms=120000):
    """Enumerate (up to max_solutions) region partitions consistent with the
    fixed digits, the rule set and the clue-implied first/second border
    positions.  Encoding written from scratch for this audit."""
    R = [[Int(f'R_{r}_{c}') for c in range(9)] for r in range(9)]
    rank = [[Int(f'D_{r}_{c}') for c in range(9)] for r in range(9)]
    s = Solver()
    s.set('timeout', timeout_ms)
    for r in range(9):
        for c in range(9):
            s.add(R[r][c] >= 0, R[r][c] <= 8)
            s.add(rank[r][c] >= 0, rank[r][c] <= 8)
            # each region contains 1..9 once => cells sharing a region have distinct digits
            for r2 in range(9):
                for c2 in range(9):
                    if (r2, c2) <= (r, c):
                        continue
                    if r2 == r or c2 == c:
                        continue  # already different rows/cols -> digits differ by Latin
                    s.add(Implies(R[r][c] == R[r2][c2], G[r][c] != G[r2][c2]))
    for k in range(9):
        s.add(Sum([If(R[r][c] == k, 1, 0) for r in range(9) for c in range(9)]) == 9)
        s.add(Sum([If(And(R[r][c] == k, rank[r][c] == 0), 1, 0)
                   for r in range(9) for c in range(9)]) == 1)
    if connected:
        for r in range(9):
            for c in range(9):
                nbrs = []
                for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    rr, cc = r + dr, c + dc
                    if 0 <= rr < 9 and 0 <= cc < 9:
                        nbrs.append(And(R[rr][cc] == R[r][c], rank[rr][cc] == rank[r][c] - 1))
                s.add(Implies(rank[r][c] > 0, Or(nbrs)))
    # canonical labels by first occurrence: label k may appear only after k-1 appeared
    s.add(R[0][0] == 0)
    for r in range(9):
        for c in range(9):
            pos = r * 9 + c
            if pos == 0:
                continue
            for k in range(1, 9):
                s.add(Implies(R[r][c] == k, Or([R[rr][cc] == k - 1
                                                 for rr in range(r + 1) for cc in range(9)
                                                 if rr * 9 + cc < pos])))
    # clue equalities / borders derived from prefix sums of the fixed digits
    def first_border(side, idx):
        cells = line_cells(side, idx)
        seq = [G[r][c] for r, c in cells]
        clue = PRIMARY[side][idx]
        tot = 0
        for k in range(1, 10):
            tot += seq[k - 1]
            if tot == clue:
                return k
            assert tot < clue, ('prefix overshoot, clue impossible', side, idx)
        raise AssertionError(('no prefix hit', side, idx))

    for side in ('top', 'right', 'bottom', 'left'):
        for idx in range(9):
            cells = line_cells(side, idx)
            k = k1map[(side, idx)]
            assert k == first_border(side, idx)
            for j in range(1, k):
                s.add(R[cells[j][0]][cells[j][1]] == R[cells[0][0]][cells[0][1]])
            if k < 9:
                s.add(R[cells[k - 1][0]][cells[k - 1][1]] != R[cells[k][0]][cells[k][1]])
            if (side, idx) in QUOTED_SECOND:
                k2 = k2map[(side, idx)]
                assert k2 > k
                for j in range(k + 1, k2):
                    s.add(R[cells[j][0]][cells[j][1]] == R[cells[k][0]][cells[k][1]])
                if k2 < 9:
                    s.add(R[cells[k2 - 1][0]][cells[k2 - 1][1]] != R[cells[k2][0]][cells[k2][1]])
    sols = []
    while len(sols) < max_solutions and s.check() == sat:
        m = s.model()
        sols.append([[m.evaluate(R[r][c]).as_long() for c in range(9)] for r in range(9)])
        s.add(Or([R[r][c] != sols[-1][r][c] for r in range(9) for c in range(9)]))
    return sols

def show(part, label=''):
    names = 'ABCDEFGHIJKLMNOP'
    return [''.join(names[x] for x in row) for row in part]

if __name__ == '__main__':
    print('== Part A: clue parsing ==')
    problems = cross_check_quoted()
    print('quoted-array mismatches:', problems or 'NONE')
    for side in ('top', 'right', 'bottom', 'left'):
        print(f'  {side:6s} primary {[PRIMARY[side][i] for i in range(9)]}')
    print('  second:', {f'{s}[{i+1}]': v for (s, i), v in sorted(QUOTED_SECOND.items())})
    print('  total clues:', len(RAW), 'segments; unique coords:', len(set((x, y) for x, y, *_ in RAW)))
    print('  raw coordinates: every clue coordinate maps to a distinct (side,index,layer):',
          len(set((s, i, lay) for *_, s, i, lay in RAW)) == 40)

    print('\n== Part B: known solution + lead partition sanity (oracle for this sub-question only) ==')
    check_latin(G)
    print('  solution 81 chars, Latin square: OK')
    check_partition(REG, G)
    print('  lead partition: 9 labels x 9 cells, each 4-connected, each has digits 1-9 once: OK')
    rows, k1, k2 = check_clues_with_known(G, REG)
    print('  all 36 primary + 4 secondary clues hold under stated semantics: OK')
    print('  k1 by side:')
    for side in ('top', 'right', 'bottom', 'left'):
        print(f'    {side:6s}', [k1[(side, i)] for i in range(9)])
    print('  second clues: k1, k2, second-segment-only sum:')
    for side, idx in sorted(QUOTED_SECOND, key=lambda t: ('top', 'right', 'bottom', 'left').index(t[0])):
        r = [x for x in rows if x['side'] == side and x['idx'] == idx][0]
        print(f"    {side}[{idx+1}] clue1={r['clue']} k1={r['k1']} clue2={r['clue2']} k2={r['k2']} "
              f"second-only={r['second_only']} (cumulative={r['clue2']})")
    print('  alternative second-clue readings (all should mismatch clue2):')
    for side, idx, clue2, dims in alternative_readings(G, REG):
        print(f'    {side}[{idx+1}] clue2={clue2}: {dims}')

    print('\n== Part C: partition uniqueness GIVEN the fixed solution (my own Z3 encoding) ==')
    sols = partition_models(G, k1, k2, connected=True, max_solutions=2, timeout_ms=180000)
    print('  connected=True: models found (cap 2):', len(sols))
    for i, part in enumerate(sols):
        print(f'  model {i+1}:'); [print('    ' + row) for row in show(part)]
    sols_nc = partition_models(G, k1, k2, connected=False, max_solutions=3, timeout_ms=120000)
    print('  connected=False (sensitivity check): models found (cap 3):', len(sols_nc))
    for i, part in enumerate(sols_nc):
        print(f'  model {i+1}:'); [print('    ' + row) for row in show(part)]
    print('\n  DONE')
