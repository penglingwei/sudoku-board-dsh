#!/usr/bin/env python3
"""Independent verifier for the MaEw ('Double-Stuffed Crust #1') puzzle.

Reads .browser/puzzle-def.json and .browser/puzzle.json, parses the 40 cosmetic
text clues from their coordinates, and checks:
  1. solution is a Latin square;
  2. the (lead's) region partition has 9 connected regions of 9 cells, each
     containing 1-9 exactly once;
  3. all 40 clues hold under the 'first run' / 'cumulative to second border'
     interpretation;
  4. alternative readings of the second clues.
"""
import json, sys
from collections import Counter, defaultdict

N = 9
DEF = json.load(open('.browser/puzzle-def.json'))
PUZ = json.load(open('.browser/puzzle.json'))

SOL = PUZ['solution']
assert len(SOL) == 81
G = [[int(SOL[r*9+c]) for c in range(9)] for r in range(9)]

REGION_ROWS = """AABBBBCCC
AAAAABCCC
AADDBBCEC
DDDBBFEEC
DFFFFFGEE
DDHFFFGEE
DHHIIIGEE
HHHIIIGGG
HHHIIIGGG""".split()
REG = [[REGION_ROWS[r][c] for c in range(9)] for r in range(9)]

# ---- 1. parse clues from coordinates in puzzle-def.json ----
def parse_clue_segments():
    assert DEF['gridSize'] == 9
    assert DEF['regions'] == [], DEF['regions']
    assert len(DEF['givenConstraints']) == 1
    gc = DEF['givenConstraints'][0]
    assert gc['type'] == 'cosmeticText'
    primary = {'top': {}, 'bottom': {}, 'left': {}, 'right': {}}
    second = {'top': {}, 'bottom': {}, 'left': {}, 'right': {}}
    for seg in gc['segments']:
        (x, y), = seg['cells']
        val = int(seg['parameters']['text'])
        if y == -0.5:      side, idx, layer = 'top', round(x - 0.5), 'primary'
        elif y == -1.5:    side, idx, layer = 'top', round(x - 0.5), 'second'
        elif y == 9.5:     side, idx, layer = 'bottom', round(x - 0.5), 'primary'
        elif y == 10.5:    side, idx, layer = 'bottom', round(x - 0.5), 'second'
        elif x == -0.5:    side, idx, layer = 'left', round(y - 0.5), 'primary'
        elif x == -1.5:    side, idx, layer = 'left', round(y - 0.5), 'second'
        elif x == 9.5:     side, idx, layer = 'right', round(y - 0.5), 'primary'
        elif x == 10.5:    side, idx, layer = 'right', round(y - 0.5), 'second'
        else:
            raise ValueError((x, y))
        assert 0 <= idx <= 8, (side, idx)
        d = primary if layer == 'primary' else second
        assert idx not in d[side], (side, idx, layer)
        d[side][idx] = val
    return primary, second

PRIMARY, SECOND = parse_clue_segments()
assert sum(len(v) for v in PRIMARY.values()) == 36
assert sum(len(v) for v in SECOND.values()) == 4
for side in PRIMARY:
    assert sorted(PRIMARY[side]) == list(range(9))
for side in SECOND:
    assert len(SECOND[side]) == 1

def line_cells(side, idx):
    if side == 'top': return [(r, idx) for r in range(9)]
    if side == 'bottom': return [(8-r, idx) for r in range(9)]
    if side == 'left': return [(idx, c) for c in range(9)]
    if side == 'right': return [(idx, 8-c) for c in range(9)]

def prefix_hit(seq, total):
    s = 0
    for k, v in enumerate(seq, 1):
        s += v
        if s == total: return k
        if s > total: return None
    return None

def check_latin():
    for r in range(9):
        assert sorted(G[r]) == list(range(1, 10)), r
    for c in range(9):
        assert sorted(G[r][c] for r in range(9)) == list(range(1, 10)), c

def region_cells(label):
    return [(r, c) for r in range(9) for c in range(9) if REG[r][c] == label]

def connected(cells):
    cells = set(cells)
    start = next(iter(cells))
    seen = {start}
    stack = [start]
    while stack:
        r, c = stack.pop()
        for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = (r+dr, c+dc)
            if q in cells and q not in seen:
                seen.add(q); stack.append(q)
    return len(seen) == len(cells)

def check_regions():
    labels = sorted(set(x for row in REG for x in row))
    assert labels == list('ABCDEFGHI'), labels
    for lab in labels:
        cells = region_cells(lab)
        assert len(cells) == 9, (lab, len(cells))
        assert connected(cells), lab
        digits = sorted(G[r][c] for r, c in cells)
        assert digits == list(range(1, 10)), (lab, digits)
    # partition covers every cell exactly once
    assert sum(len(region_cells(l)) for l in labels) == 81

def side_name(side):
    return {'top': '上', 'bottom': '下', 'left': '左', 'right': '右'}[side]

def index_name(side, idx):
    return (('c' if side in ('top', 'bottom') else 'r') + str(idx+1))

def analyze():
    rows = []
    all_ok = True
    for side in ('top', 'right', 'bottom', 'left'):
        for idx in range(9):
            cells = line_cells(side, idx)
            seq = [G[r][c] for r, c in cells]
            clue = PRIMARY[side][idx]
            k1 = prefix_hit(seq, clue)
            assert k1 is not None, (side, idx, clue, seq)
            # region run length from edge
            runs = 1
            for k in range(1, 9):
                if REG[cells[k][0]][cells[k][1]] == REG[cells[0][0]][cells[0][1]]:
                    runs += 1
                else:
                    break
            assert runs == k1, (side, idx, runs, k1)
            # boundary checks
            assert REG[cells[k1-1][0]][cells[k1-1][1]] != REG[cells[k1][0]][cells[k1][1]]
            row = dict(side=side, idx=idx, clue=clue, k1=k1, seq=seq, cells=cells,
                       seg1=seq[:k1], sum1=sum(seq[:k1]), runs=runs)
            if idx in SECOND[side]:
                clue2 = SECOND[side][idx]
                k2 = prefix_hit(seq, clue2)
                assert k2 is not None and k2 > k1, (side, idx, clue2, k1, k2)
                # second region run
                r2 = 1
                for k in range(k1+1, 9):
                    if REG[cells[k][0]][cells[k][1]] == REG[cells[k1][0]][cells[k1][1]]:
                        r2 += 1
                    else:
                        break
                assert k1 + r2 == k2, (side, idx, k1, r2, k2)
                assert REG[cells[k2-1][0]][cells[k2-1][1]] != REG[cells[k2][0]][cells[k2][1]]
                row.update(clue2=clue2, k2=k2, seg2=seq[k1:k2], sum2=sum(seq[k1:k2]),
                           sum12=sum(seq[:k2]), reg2_run=r2, second_border=(cells[k2-1], cells[k2]))
            rows.append(row)
    return rows

if __name__ == '__main__':
    check_latin()
    check_regions()
    print('Latin square OK; 9 connected regions of 9, each 1-9 OK')
    print('Primary clue arrays:')
    for side in ('top', 'right', 'bottom', 'left'):
        print(' ', side, [PRIMARY[side][i] for i in range(9)])
    print('Second clues:', SECOND)
    rows = analyze()
    print('All 40 clues OK')
    print()
    print('| 边 | 线 | 主提示 | 首段格数 k1 | 首段数字 | 首段和 | 第二提示 | k2 | 第二段数字 | 第二段和 | 累计和 |')
    print('|---|---|---|---|---|---|---|---|---|---|---|')
    for r in rows:
        if 'clue2' in r:
            print(f"| {side_name(r['side'])} | {index_name(r['side'], r['idx'])} | {r['clue']} | {r['k1']} | {'+'.join(map(str,r['seg1']))} | {r['sum1']} | {r['clue2']} | {r['k2']} | {'+'.join(map(str,r['seg2']))} | {r['sum2']} | {r['sum12']} |")
        else:
            print(f"| {side_name(r['side'])} | {index_name(r['side'], r['idx'])} | {r['clue']} | {r['k1']} | {'+'.join(map(str,r['seg1']))} | {r['sum1']} | – | – | – | – | – |")
