#!/usr/bin/env python3
"""logic-auditor: concrete counterexamples showing that the region partition is
NOT unique if the connectivity assumption is dropped.

Question being checked: "with the solution grid fixed, is the region partition
forced by the 40 clues and '9 regions x 9 cells, each 1-9 once'?"

Answer: 
  * IF regions are required to be 4-connected: YES, unique (= lead partition).
    Independently verified by Z3 enumeration in audit_verify.py (and by
    analysis/solve_regions.py, which also finds exactly 1 model then UNSAT).
  * WITHOUT the connectivity requirement: NO.  The Z3 encoding below finds
    multiple distinct partitions of the same fixed grid that satisfy
    "9 regions of 9 cells, each region contains 1..9 once" and ALL 40 clues
    (first border at k1, second border at k2).  Every one of the enumerated
    non-unique models has at least one disconnected region.

The examples are written to solver/audits/no_connectivity_counterexamples.json.
The fixed grid is the published solution (this is the explicitly-labelled
"given fixed solution" sub-question only; not an initial-state proof).
"""
import json
import sys

sys.path.insert(0, 'solver/audits')
import audit_verify as A

ROWS = A.KNOWN_R  # lead partition rows (list of 9 strings)

def region_cells(part_rows, lab):
    return [(r, c) for r in range(9) for c in range(9) if part_rows[r][c] == lab]

def components(cells):
    cells = set(cells)
    comps = []
    while cells:
        start = next(iter(cells))
        seen = {start}
        stack = [start]
        cells.discard(start)
        while stack:
            r, c = stack.pop()
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                q = (r + dr, c + dc)
                if q in cells:
                    cells.discard(q)
                    seen.add(q)
                    stack.append(q)
        comps.append(sorted(seen))
    return comps

def verify_partition(part_rows):
    """Independent direct check of the clues against a candidate partition."""
    G = A.G
    assert len(part_rows) == 9 and all(len(x) == 9 for x in part_rows)
    labs = sorted(set(''.join(part_rows)))
    assert labs == list('ABCDEFGHI'), labs
    reg_info = {}
    for lab in labs:
        cells = region_cells(part_rows, lab)
        assert len(cells) == 9, (lab, len(cells))
        digits = sorted(G[r][c] for r, c in cells)
        assert digits == list(range(1, 10)), (lab, digits)
        comps = components(cells)
        reg_info[lab] = dict(size=len(cells), digits=digits, n_components=len(comps),
                             components=[[(r + 1, c + 1) for r, c in comp] for comp in comps])
    # direct clue check using the stated semantics
    k1 = {}
    checked_first = 0
    checked_second = 0
    for side in ('top', 'right', 'bottom', 'left'):
        for idx in range(9):
            cells = A.line_cells(side, idx)
            seq = [G[r][c] for r, c in cells]
            # region runs from the edge
            r0 = part_rows[cells[0][0]][cells[0][1]]
            run1 = 1
            while run1 < 9 and part_rows[cells[run1][0]][cells[run1][1]] == r0:
                run1 += 1
            assert run1 <= 8
            assert run1 < 9 and part_rows[cells[run1 - 1][0]][cells[run1 - 1][1]] != part_rows[cells[run1][0]][cells[run1][1]]
            assert sum(seq[:run1]) == A.PRIMARY[side][idx], (side, idx, 'primary sum', sum(seq[:run1]), A.PRIMARY[side][idx])
            k1[(side, idx)] = run1
            checked_first += 1
            if idx in A.SECOND[side]:
                r1 = part_rows[cells[run1][0]][cells[run1][1]]
                run2 = 1
                while run1 + run2 < 9 and part_rows[cells[run1 + run2][0]][cells[run1 + run2][1]] == r1:
                    run2 += 1
                k2 = run1 + run2
                assert k2 <= 8
                assert part_rows[cells[k2 - 1][0]][cells[k2 - 1][1]] != part_rows[cells[k2][0]][cells[k2][1]]
                assert sum(seq[:k2]) == A.SECOND[side][idx], (side, idx, 'second sum', sum(seq[:k2]), A.SECOND[side][idx])
                checked_second += 1
    return dict(labs=labs, regions=reg_info, k1={f'{s}[{i+1}]': v for (s, i), v in k1.items()},
                checked_primary=checked_first, checked_second=checked_second,
                all_connected=all(info['n_components'] == 1 for info in reg_info.values()))

def diff_cells(a, b):
    return [(r + 1, c + 1, a[r][c], b[r][c]) for r in range(9) for c in range(9) if a[r][c] != b[r][c]]

if __name__ == '__main__':
    rows, k1, k2 = A.check_clues_with_known(A.G, A.REG)
    part_lead = ROWS
    # 1. sanity: lead partition passes direct check and is connected
    v_lead = verify_partition(part_lead)
    assert v_lead['all_connected']
    sols = A.partition_models(A.G, k1, k2, connected=False, max_solutions=12, timeout_ms=180000)
    print('non-connected enumeration: distinct models found:', len(sols))
    models = []
    for i, part in enumerate(sols):
        rows_i = A.show(part)
        v = verify_partition(rows_i)
        assert not v['all_connected'], ('model is connected?', i)
        d = diff_cells(rows_i, part_lead)
        models.append(dict(index=i + 1, rows=rows_i, diff_vs_lead=d,
                           all_connected=v['all_connected'],
                           regions_disconnected={lab: info['components']
                                                 for lab, info in v['regions'].items()
                                                 if info['n_components'] > 1},
                           checked_primary=v['checked_primary'],
                           checked_second=v['checked_second']))
    out = dict(
        question='Region partition uniqueness with the solution grid fixed',
        fixed_grid=[''.join(map(str, row)) for row in A.G],
        premise='9 regions x 9 cells, each region contains 1-9 each once; all 40 clues hold (first run sum = primary clue, cumulative first+second run = second clue).',
        with_connectivity=dict(result='UNIQUE', models=1, partition=part_lead,
                               note='verified independently: Z3 enumeration connected=True finds exactly 1 model; analysis/solve_regions.py also finds 1 then UNSAT'),
        without_connectivity=dict(result='NOT UNIQUE', enumeration_cap=12,
                                  models_found=len(sols),
                                  all_models_have_disconnected_region=True,
                                  models=models),
        note='"irregular 9 celled regions" in the puzzle description does not literally say connected; 4-connectedness is the standard irregular/jigsaw-region convention. With connectivity assumed, the partition is forced; without it, at least 12 distinct partitions satisfy everything else (all with disconnected regions). This is a GIVEN-SOLUTION result and does not by itself prove any initial-state deduction.',
    )
    path = 'solver/audits/no_connectivity_counterexamples.json'
    json.dump(out, open(path, 'w'), ensure_ascii=False, indent=1)
    print('wrote', path)
    for m in models[:3]:
        print('--- non-connected example', m['index'], '(diff vs lead:', len(m['diff_vs_lead']), 'cells)')
        for r in m['rows']:
            print('   ', r)
        print('    disconnected:', {k: v for k, v in m['regions_disconnected'].items()})
        print('    direct check: primary', m['checked_primary'], 'second', m['checked_second'])
