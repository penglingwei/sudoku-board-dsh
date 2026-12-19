#!/usr/bin/env python3
"""Independent re-encoding of the full puzzle.

Differences from full_uniqueness.py:
  * clue boundary positions are Int variables K1/K2 (instead of 8 booleans per line);
  * region digit content is encoded pairwise: cells of the same region never share
    a digit (combined with |region|=9 and Latin rows/cols -> each region has 1-9);
  * connectivity is encoded as a unit flow from one root per region through
    4-neighbour edges inside the region (instead of rank/spanning-tree depth).
"""
from z3 import *
import time, sys

N=9
KNOWN = """563874291
891235746
746592318
374619825
925487163
287361459
138926574
652148937
419753682""".split()
KNOWN=[[int(c) for c in row] for row in KNOWN]
KNOWN_R = """AABBBBCCC
AAAAABCCC
AADDBBCEC
DDDBBFEEC
DFFFFFGEE
DDHFFFGEE
DHHIIIGEE
HHHIIIGGG
HHHIIIGGG""".split()
KNOWN_R=[[ord(KNOWN_R[r][c])-ord('A') for c in range(N)] for r in range(N)]
top=[20,19,3,8,7,11,12,13,20]; bottom=[10,9,26,17,11,17,25,11,9]
left=[11,23,11,14,9,10,1,13,14]; right=[12,17,8,5,9,14,11,19,16]
second={('top',5):28,('bottom',0):25,('left',5):17,('right',6):16}

def line_cells(side, idx):
    if side=='top': return [(r,idx) for r in range(N)]
    if side=='bottom': return [(8-r,idx) for r in range(N)]
    if side=='left': return [(idx,c) for c in range(N)]
    if side=='right': return [(idx,8-c) for c in range(N)]
clues=[]
for c in range(9): clues.append(('top',c,top[c]))
for c in range(9): clues.append(('bottom',c,bottom[c]))
for r in range(9): clues.append(('left',r,left[r]))
for r in range(9): clues.append(('right',r,right[r]))

def build(timeout_ms=300000, block=True):
    X=[[Int(f'x_{r}_{c}') for c in range(N)] for r in range(N)]
    R=[[Int(f'R_{r}_{c}') for c in range(N)] for r in range(N)]
    # one root boolean per cell; connectivity enforced per region via flow
    root=[[Bool(f'root_{r}_{c}') for c in range(N)] for r in range(N)]
    # flow f[k][u->v], k region, for each directed adjacency
    edges=[]
    for r in range(N):
        for c in range(N):
            for dr,dc,nm in ((1,0,'D'),(0,1,'R')):
                rr,cc=r+dr,c+dc
                if rr<N and cc<N:
                    edges.append(((r,c),(rr,cc)))
                    edges.append(((rr,cc),(r,c)))
    f={}
    s=Solver()
    s.set('timeout', timeout_ms)
    for r in range(N):
        for c in range(N):
            s.add(X[r][c]>=1, X[r][c]<=9)
            s.add(R[r][c]>=0, R[r][c]<=8)
    for r in range(N): s.add(Distinct(X[r]))
    for c in range(N): s.add(Distinct([X[r][c] for r in range(N)]))
    # region sizes = 9 and exactly one root per region
    for k in range(9):
        s.add(Sum([If(R[r][c]==k,1,0) for r in range(N) for c in range(N)])==9)
        s.add(Sum([If(And(R[r][c]==k, root[r][c]),1,0) for r in range(N) for c in range(N)])==1)
    # pairwise region digit no-repeat (cells in different rows and columns)
    for r1 in range(N):
        for c1 in range(N):
            for r2 in range(r1+1,N):
                for c2 in range(N):
                    if c2==c1: continue
                    s.add(Implies(R[r1][c1]==R[r2][c2], X[r1][c1]!=X[r2][c2]))
    # flow variables
    for k in range(9):
        for u,v in edges:
            f[(k,u,v)]=Int(f'f_{k}_{u[0]}_{u[1]}_{v[0]}_{v[1]}')
            s.add(f[(k,u,v)]>=0, f[(k,u,v)]<=8)
            s.add(Implies(f[(k,u,v)]>0, And(R[u[0]][u[1]]==k, R[v[0]][v[1]]==k)))
    # net flow at every cell for every region
    for k in range(9):
        for r in range(N):
            for c in range(N):
                inflow=[]; outflow=[]
                for u,v in edges:
                    if v==(r,c): inflow.append(f[(k,u,v)])
                    if u==(r,c): outflow.append(f[(k,u,v)])
                net=Sum(inflow)-Sum(outflow)
                s.add(Implies(And(R[r][c]==k, root[r][c]), net==-8))
                s.add(Implies(And(R[r][c]==k, Not(root[r][c])), net==1))
                s.add(Implies(R[r][c]!=k, net==0))
    # canonical region labels by first occurrence
    s.add(R[0][0]==0)
    for r in range(N):
        for c in range(N):
            idx=r*N+c
            if idx==0: continue
            for k in range(1,9):
                s.add(Implies(R[r][c]==k, Or([R[rr][cc]==k-1 for rr in range(r+1) for cc in range(N) if rr*N+cc<idx])))
    # clues with K1/K2 ints
    K1={}
    for side,idx,clue in clues:
        cells=line_cells(side,idx)
        K=Int(f'K1_{side}_{idx}')
        K1[(side,idx)]=K
        s.add(K>=1, K<=8)
        opts=[]
        for k in range(1,9):
            same=[R[cells[i][0]][cells[i][1]]==R[cells[0][0]][cells[0][1]] for i in range(1,k)]
            diff=R[cells[k-1][0]][cells[k-1][1]] != R[cells[k][0]][cells[k][1]]
            opts.append(And(K==k, And(same+[diff]), Sum([X[r][c] for r,c in cells[:k]])==clue))
        s.add(Or(opts))
    for (side,idx),clue2 in second.items():
        cells=line_cells(side,idx)
        K=Int(f'K2_{side}_{idx}')
        s.add(K>=2, K<=8)
        opts=[]
        for k in range(2,9):
            second_border_opts=[]
            for j in range(1,k):
                same=[R[cells[i][0]][cells[i][1]]==R[cells[j][0]][cells[j][1]] for i in range(j+1,k)]
                diff=R[cells[k-1][0]][cells[k-1][1]] != R[cells[k][0]][cells[k][1]]
                second_border_opts.append(And(K1[(side,idx)]==j, And(same+[diff])))
            opts.append(And(K==k, Or(second_border_opts), Sum([X[r][c] for r,c in cells[:k]])==clue2))
        s.add(Or(opts))
    if block:
        s.add(Or([X[r][c]!=KNOWN[r][c] for r in range(N) for c in range(N)] +
                 [R[r][c]!=KNOWN_R[r][c] for r in range(N) for c in range(N)]))
    return s,X,R

if __name__=='__main__':
    timeout=int(sys.argv[1]) if len(sys.argv)>1 else 300
    block = '--no-block' not in sys.argv
    print('v2 timeout',timeout,'block',block, flush=True)
    s,X,R=build(timeout*1000, block)
    t0=time.time()
    res=s.check()
    print('RESULT',res,'time',round(time.time()-t0,2), flush=True)
    if res==sat:
        m=s.model()
        for r in range(N): print(''.join(str(m.evaluate(X[r][c]).as_long()) for c in range(N)))
        print('regions:')
        for r in range(N): print(''.join('ABCDEFGHI'[m.evaluate(R[r][c]).as_long()] for c in range(N)))
