#!/usr/bin/env python3
"""logic-auditor: independent verification of solver/steps/step-002.json.

The step claims 14 `same_region` groups derived from the auditor-relevant
"first-run lower bound" lemma:

  First run of a primary clue = cells from the edge cell inward to (and
  including) the last cell before the first region border.  All run cells lie
  in one row/column and in one region, so by the Latin rule they are pairwise
  distinct digits 1..9.  k distinct digits from 1..9 sum to at most
  9+8+...+(10-k): 9 (k=1), 17 (k=2), 24 (k=3), 30 (k=4).  Therefore
  S > 9  => run has >=2 cells => first 2 cells of the line are same-region;
  S > 17 => >=3 cells;  S > 24 => >=4 cells.

This script (a) parses step-002, (b) derives independently, from the 36
primary clues only, the forced first-k same-region edges, (c) computes the
transitive closure (union-find) of those same-region relations and compares it
with the claimed groups, (d) checks the claimed groups are exactly those
closure components (no missing/extra/merged cells), (e) checks the reasoning
doesn't need second clues / connectivity / the answer, (f) inspects ui_ops
against the lead's command layer (sudoku.mjs accepts only 10 colour tokens /
A..I; 14 distinct groups cannot be coloured distinctly).

No API solution is used as a premise.  The answer/partition is only consulted
as a labelled ORACLE sanity check at the end.
"""
import json
import re
import sys

N = 9
ROOT = '.'
STEP = json.load(open('solver/steps/step-002.json'))
PRIMARY = {
    'top':    [20, 19, 3, 8, 7, 11, 12, 13, 20],
    'right':  [12, 17, 8, 5, 9, 14, 11, 19, 16],
    'bottom': [10, 9, 26, 17, 11, 17, 25, 11, 9],
    'left':   [11, 23, 11, 14, 9, 10, 1, 13, 14],
}
SECOND = {('top', 5): 28, ('right', 6): 16, ('bottom', 0): 25, ('left', 5): 17}
# Direction from the edge inward; index 0 = cell adjacent to the clue.
def line_cells(side, idx):
    if side == 'top':    return [(r, idx) for r in range(9)]
    if side == 'bottom': return [(8 - r, idx) for r in range(9)]
    if side == 'left':   return [(idx, c) for c in range(9)]
    if side == 'right':  return [(idx, 8 - c) for c in range(9)]

def cname(rc):
    return 'r%dc%d' % (rc[0] + 1, rc[1] + 1)

def cell_rc(name):
    m = re.fullmatch(r'r([1-9])c([1-9])', name)
    assert m, name
    return int(m.group(1)) - 1, int(m.group(2)) - 1

def max_sum(k):
    """max sum of k distinct digits from 1..9"""
    return sum(range(10 - k, 10))

def kmin(S):
    """minimum possible first-run length given clue sum S (k in 1..9)."""
    for k in range(1, 10):
        if max_sum(k) >= S:
            return k
    return None

class DSU:
    def __init__(self):
        self.p = {}
    def find(self, x):
        self.p.setdefault(x, x)
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x
    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.p[ra] = rb

def derive_closure():
    """From primary clues only: same-region relations forced by the lemma."""
    dsu = DSU()
    facts = []   # (side, idx, clue, kmin, cells[0..kmin-1])
    for side in ('top', 'right', 'bottom', 'left'):
        for idx in range(9):
            S = PRIMARY[side][idx]
            k = kmin(S)
            cells = line_cells(side, idx)
            run = cells[:k]
            if k >= 2:
                for x in run[1:]:
                    dsu.union(cname(run[0]), cname(x))
                facts.append((side, idx, S, k, [cname(rc) for rc in run]))
    # closure components
    comps = {}
    for cell in [cname((r, c)) for r in range(9) for c in range(9)]:
        comps.setdefault(dsu.find(cell), set()).add(cell)
    groups = [frozenset(v) for v in comps.values() if len(v) > 1]
    return facts, groups

def parse_claimed_groups():
    groups = []
    for i, c in enumerate(STEP['claims']):
        assert c['kind'] == 'same_region', (i, c)
        groups.append((i, [str(x) for x in c['cells']]))
    return groups

def is_connected_chain(cells):
    """apply() chains consecutive claimed cells; check each consecutive pair is
    adjacent (orthogonal), so the chain records a valid connected path."""
    rcs = [cell_rc(x) for x in cells]
    return all(abs(a[0] - b[0]) + abs(a[1] - b[1]) == 1 for a, b in zip(rcs, rcs[1:]))

def main():
    facts, expected_groups = derive_closure()
    print('== Lemma derivation from 36 primary clues ==')
    print('max sums: k=1..4 ->', [max_sum(k) for k in (1, 2, 3, 4)])
    print('kmin thresholds: S>9 -> k>=2; S>17 -> k>=3; S>24 -> k>=4')
    print('forced same-region facts (S>9 primaries):', len(facts))
    for side, idx, S, k, run in facts:
        print(f'  {side:6s} [{idx+1}] S={S:2d} -> k>={k}: {",".join(run)}')
    print('DSU components with >=2 cells:', len(expected_groups))
    for g in sorted(expected_groups, key=lambda g: min(g)):
        print('  ', sorted(g, key=lambda x: (int(x[1]), int(x[3]))))

    # --- compare against claims ---
    claimed = parse_claimed_groups()
    print('\n== Compare claims against independently derived closure ==')
    claimed_sets = []
    claimed_key = {}
    for i, cells in claimed:
        s = frozenset(cells)
        claimed_sets.append((i, s))
        # each claimed group must equal one closure component (not a proper subset:
        # a proper subset would drop cells that the same lemma already proves same)
        comp = [g for g in expected_groups if s <= g]
        exact = any(s == g for g in expected_groups)
        chain_ok = is_connected_chain(cells)
        print(f'  claim[{i:2d}] n={len(cells)} connected_chain={chain_ok} exact_component={exact} '
              f'cells={cells}')
        assert exact, ('claim does not equal a closure component', i, sorted(s))
        assert chain_ok, ('claim cells are not an adjacent chain', i, cells)
        claimed_key[s] = i
    assert len(claimed_sets) == len({s for _, s in claimed_sets}), 'duplicate claimed groups'
    all_claimed = set().union(*[s for _, s in claimed_sets])
    all_expected = set().union(*expected_groups)
    assert all_claimed <= all_expected, ('claimed cells not in the derived closure',
                                         sorted(all_claimed - all_expected))
    omitted = [g for g in expected_groups if g not in claimed_key]
    print('  claims =', len(claimed), 'closure components; total claimed cells =', len(all_claimed),
          '; omitted closure components =', len(omitted))
    for g in sorted(omitted, key=lambda g: min(g)):
        print('   omitted:', sorted(g, key=lambda x: (int(x[1]), int(x[3]))))
    print('  each cell appears in at most one claimed group:',
          len(all_claimed) == sum(len(s) for _, s in claimed_sets))

    # --- ui_ops: legal lead-script colors, distinct, exact match to claims ---
    print('\n== ui_ops: lead-script color mapping and claim coverage ==')
    COLORS = ['blue', 'purple', 'magenta', 'green', 'grey', 'red', 'lime', 'yellow', 'orange', 'white']
    REGION = list('ABCDEFGHI')
    def resolve(tok):
        t = tok.strip().lower()
        if t in COLORS:
            return COLORS.index(t)
        if t in [x.lower() for x in REGION]:
            return [x.lower() for x in REGION].index(t)
        return None
    seen_idx = {}
    covered = set()
    for op in STEP['ui_ops']:
        assert op['cmd'] == 'K', op
        for tok in op['script'].split():
            label, cells = tok.split('=', 1)
            idx = resolve(label)
            cs = frozenset(cells.split(','))
            print(f'  K {label:8s} -> color index {idx}  cells={sorted(cs)}')
            assert idx is not None, ('unresolvable color token for lead sudoku.mjs', label)
            assert idx not in seen_idx, ('color reused across groups', label, seen_idx.get(idx))
            seen_idx[idx] = label
            assert cs in claimed_key, ('K group is not a claimed group', sorted(cs))
            covered.add(cs)
    assert covered == {s for _, s in claimed_sets}, 'not every claim is covered by exactly one K op'
    print('  all', len(STEP['ui_ops']), 'K colors legal & distinct (indices:', sorted(seen_idx), ')')
    print('  every claim covered by exactly its K op; no unclaimed K group: OK')
    print('  omitted groups are NOT painted and NOT claimed different: OK')

    # --- claims partition is disjoint; check each cell appears once ---
    counter = {}
    for _, cells in claimed:
        for x in cells:
            counter[x] = counter.get(x, 0) + 1
    assert max(counter.values()) == 1
    print('  each cell appears in at most one claimed group: OK; total cells =', len(counter))

    # --- no second clue needed for these facts? ---
    used_second = []
    for side, idx, S, k, run in facts:
        # a fact derived from a primary clue on a line that also has a second
        # clue still only needs the primary clue; note it for the report
        if (side, idx) in SECOND:
            used_second.append((side, idx + 1, S))
    print('\n== Second-clue lines touched by primary facts ==')
    print('  (primary clue alone suffices; second clues not used):', used_second)

    # --- ORACLE sanity only (not a premise) ---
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
    bad = []
    for i, s in claimed_sets:
        labels = {reg[cell_rc(x)[0]][cell_rc(x)[1]] for x in s}
        if len(labels) != 1:
            bad.append((i, sorted(labels)))
    print('\n== ORACLE sanity only (published grid + lead partition; NOT a premise) ==')
    print('  claimed groups all inside one published region:', not bad, bad)
    # observed k1 per primary (oracle) to show the lemma thresholds are tight
    def run_len(side, idx):
        cells = line_cells(side, idx)
        r0 = reg[cells[0][0]][cells[0][1]]
        k = 1
        while k < 9 and reg[cells[k][0]][cells[k][1]] == r0:
            k += 1
        return k
    tight = []
    for side in ('top', 'right', 'bottom', 'left'):
        for idx in range(9):
            S = PRIMARY[side][idx]
            k = kmin(S)
            if k >= 2:
                actual = run_len(side, idx)
                tight.append((side, idx + 1, S, 'kmin', k, 'oracle_k1', actual, 'ok', actual >= k))
    print('  oracle actual first-run length vs lemma lower bound:')
    for t in tight:
        print('   ', t)
    assert all(t[-1] for t in tight)

if __name__ == '__main__':
    main()
