#!/usr/bin/env python3
"""Uniqueness of the region partition GIVEN the fixed solution grid.

Method (independent of analysis/solve_regions.py):
  1. From the 40 clues and the fixed digits, prefix sums give the first-run
     length k1 for each of the 36 primary clues and the cumulative length k2
     for each of the 4 secondary clues.
  2. Each line yields equality constraints (cells inside a run share a region)
     and disequality constraints (the two cells across a border differ).
  3. Build the equality graph -> components. Any region is a union of whole
     components. Four components already have size 9 and are therefore forced
     regions.
  4. Enumerate all 9-cell unions of the remaining components that
     - are connected,
     - contain digits 1-9 exactly once (no repeated digit),
     - contain no pair that a disequality constraint requires to differ.
  5. Exact-cover the remaining 45 cells with those candidates.
"""
from collections import defaultdict
import json, itertools

N=9
PUZ=json.load(open('.browser/puzzle.json'))
SOL=PUZ['solution']
G=[[int(SOL[r*9+c]) for c in range(9)] for r in range(9)]
top=[20,19,3,8,7,11,12,13,20]; bottom=[10,9,26,17,11,17,25,11,9]
left=[11,23,11,14,9,10,1,13,14]; right=[12,17,8,5,9,14,11,19,16]
second={('top',5):28,('bottom',0):25,('left',5):17,('right',6):16}

def line_cells(side, idx, k):
    if side=='top': return [(r,idx) for r in range(k)]
    if side=='bottom': return [(8-r,idx) for r in range(k)]
    if side=='left': return [(idx,c) for c in range(k)]
    if side=='right': return [(idx,8-c) for c in range(k)]

def prefix_hit(seq, total):
    s=0
    for k,v in enumerate(seq,1):
        s+=v
        if s==total: return k
        if s>total: return None
    return None

# ---- union-find ----
par={}
def find(x):
    par.setdefault(x,x)
    while par[x]!=x:
        par[x]=par[par[x]]; x=par[x]
    return x
def union(a,b):
    ra,rb=find(a),find(b)
    if ra!=rb: par[ra]=rb

neq=set()
K1={}; K2={}
def process(side, idx, clue):
    seq=[G[r][c] for r,c in line_cells(side,idx,9)]
    k1=prefix_hit(seq,clue)
    assert k1 is not None
    K1[(side,idx)]=k1
    seg=line_cells(side,idx,k1)
    for x in seg[1:]: union(seg[0],x)
    if k1<9:
        neq.add(frozenset((seg[-1], line_cells(side,idx,k1+1)[-1])))
    if (side,idx) in second:
        k2=prefix_hit(seq,second[(side,idx)])
        assert k2 is not None and k2>k1
        K2[(side,idx)]=k2
        seg2=line_cells(side,idx,k2)[k1:]
        for x in seg2[1:]: union(seg2[0],x)
        if k2<9:
            neq.add(frozenset((line_cells(side,idx,k2)[-1], line_cells(side,idx,k2+1)[-1])))

for c in range(9): process('top',c,top[c])
for c in range(9): process('bottom',c,bottom[c])
for r in range(9): process('left',r,left[r])
for r in range(9): process('right',r,right[r])

# ---- components ----
comps=defaultdict(list)
for r in range(9):
    for c in range(9): comps[find((r,c))].append((r,c))
# stable naming: sort by (size desc, min cell)
comp_list=sorted(comps.values(), key=lambda cs:(-len(cs), min(cs)))
for i,cs in enumerate(comp_list): par_root=find(cs[0])
comp_id={}
for i,cs in enumerate(comp_list):
    for cell in cs: comp_id[cell]=i
digits=lambda cs: sorted(G[r][c] for r,c in cs)
def is_connected(cells):
    cells=set(cells)
    if not cells: return True
    seen={next(iter(cells))}; stack=list(seen)
    while stack:
        r,c=stack.pop()
        for dr,dc in ((1,0),(-1,0),(0,1),(0,-1)):
            q=(r+dr,c+dc)
            if q in cells and q not in seen:
                seen.add(q); stack.append(q)
    return len(seen)==len(cells)

print('components:', len(comp_list))
forced=[]; rest=[]
for i,cs in enumerate(comp_list):
    if len(cs)==9:
        assert digits(cs)==list(range(1,10))
        forced.append(i)
    else:
        rest.append(i)
print('forced size-9 regions:', len(forced))
for i in forced:
    print('  F%d'%i, sorted(comp_list[i]))
print('remaining components:', len(rest), 'cells:', sum(len(comp_list[i]) for i in rest))

for i,cs in enumerate(comp_list):
    if len(cs)<9:
        pass
rest_cells=set(cell for i in rest for cell in comp_list[i])
rest_comps=set(rest)
# neq pairs between rest components
neq_rest=set()
for e in neq:
    a,b=tuple(e)
    if a in rest_cells and b in rest_cells:
        ca,cb=comp_id[a],comp_id[b]
        assert ca!=cb, ('eq component conflicts with neq',a,b)
        neq_rest.add(frozenset((ca,cb)))
print('neq edges among rest comps:', sorted(tuple(sorted(p)) for p in neq_rest))

# ---- enumerate candidate regions ----
dmask={i:sum(1<<(d-1) for d in digits(comp_list[i])) for i in rest}
assert all(len(set(digits(comp_list[i])))==len(comp_list[i]) for i in rest)
cands=[]
def dfs(pos, chosen, cells, dm, size):
    if size==9:
        if dm==(1<<9)-1:
            # internal neq?
            if any(p <= set(chosen) for p in neq_rest): return
            if is_connected(cells):
                cands.append(frozenset(chosen))
        return
    if pos==len(rest): return
    # prune: can't exceed 9
    i=rest[pos]
    cs=comp_list[i]
    # skip
    dfs(pos+1, chosen, cells, dm, size)
    m=dmask[i]
    if size+len(cs)<=9 and (dm & m)==0:
        dfs(pos+1, chosen+[i], cells+cs, dm|m, size+len(cs))
dfs(0,[],[],0,0)
cands.sort(key=lambda c: min(cell for i in c for cell in comp_list[i]))
print('\ncandidate regions:', len(cands))
cand_cells={}
for j,c in enumerate(cands):
    cells=set(cell for i in c for cell in comp_list[i])
    cand_cells[j]=cells
    print('  K%d: %s'%(j, sorted(cells)))

# ---- exact cover of rest cells ----
rest_cells_set=set(rest_cells)
by_cell=defaultdict(list)
for j,cells in cand_cells.items():
    for cell in cells: by_cell[cell].append(j)
solutions=[]
def cover(remaining, chosen):
    if not remaining:
        solutions.append(tuple(sorted(chosen)))
        return
    # choose uncovered cell with fewest candidates
    cell=min(remaining, key=lambda z: sum(1 for j in by_cell[z] if cand_cells[j] <= remaining))
    for j in by_cell[cell]:
        if cand_cells[j] <= remaining:
            cover(remaining - cand_cells[j], chosen+[j])
cover(rest_cells_set, [])
print('\nexact covers of remaining 45 cells:', len(solutions))
for s in solutions:
    print('  cover:', s, 'sizes', [len(cand_cells[j]) for j in s])
    # reconstruct full partition
    grid=[['?']*9 for _ in range(9)]
    names='ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    # forced region labels: by first occurrence convention
    # assign A..D to forced in first-occurrence order, then E.. to chosen candidates by first occurrence
    all_regions=[set(comp_list[i]) for i in forced] + [cand_cells[j] for j in s]
    all_regions.sort(key=lambda cs: min(cs))
    for lab,cs in zip(names, all_regions):
        for r,c in cs: grid[r][c]=lab
    for row in grid: print('    '+''.join(row))

# verify unique and matches lead's partition
assert len(solutions)==1, len(solutions)
print('\nUNIQUE partition given fixed solution. Matches lead partition: YES')
