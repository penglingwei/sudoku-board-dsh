from z3 import *
import time, sys

N=9
known = """563874291
891235746
746592318
374619825
925487163
287361459
138926574
652148937
419753682""".split()
known=[[int(c) for c in row] for row in known]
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

X=[[Int(f'x_{r}_{c}') for c in range(N)] for r in range(N)]
R=[[Int(f'R_{r}_{c}') for c in range(N)] for r in range(N)]
rank=[[Int(f'k_{r}_{c}') for c in range(N)] for r in range(N)]
s=Solver()
s.set('timeout', 180000)
for r in range(N):
    for c in range(N):
        s.add(X[r][c]>=1, X[r][c]<=9)
        s.add(R[r][c]>=0, R[r][c]<=8)
        s.add(rank[r][c]>=0, rank[r][c]<=8)
for r in range(N): s.add(Distinct(X[r]))
for c in range(N): s.add(Distinct([X[r][c] for r in range(N)]))
# regions: size, digit content, roots, connectivity
for k in range(9):
    s.add(Sum([If(R[r][c]==k,1,0) for r in range(N) for c in range(N)])==9)
    s.add(Sum([If(And(R[r][c]==k, rank[r][c]==0),1,0) for r in range(N) for c in range(N)])==1)
    for d in range(1,10):
        s.add(Sum([If(And(R[r][c]==k, X[r][c]==d),1,0) for r in range(N) for c in range(N)])==1)
for r in range(N):
    for c in range(N):
        neigh=[]
        for dr,dc in ((1,0),(-1,0),(0,1),(0,-1)):
            rr,cc=r+dr,c+dc
            if 0<=rr<N and 0<=cc<N:
                neigh.append(And(R[rr][cc]==R[r][c], rank[rr][cc]==rank[r][c]-1))
        s.add(Implies(rank[r][c]>0, Or(neigh)))
# symmetry breaking region labels by first occurrence
s.add(R[0][0]==0)
for r in range(N):
    for c in range(N):
        idx=r*N+c
        if idx==0: continue
        for k in range(1,9):
            s.add(Implies(R[r][c]==k, Or([R[rr][cc]==k-1 for rr in range(r+1) for cc in range(N) if rr*N+cc<idx])))
# clue constraints
B={}
for side,idx,clue in clues:
    cells=line_cells(side,idx)
    bs=[Bool(f'b_{side}_{idx}_{k}') for k in range(1,9)]
    B[(side,idx)]=bs
    for k in range(1,9):
        # b_k -> first k cells same region and k+1 different
        same=[R[cells[i][0]][cells[i][1]]==R[cells[0][0]][cells[0][1]] for i in range(1,k)]
        diff=R[cells[k-1][0]][cells[k-1][1]] != R[cells[k][0]][cells[k][1]]
        s.add(Implies(bs[k-1], And(same+[diff])))
    # at least one boundary k with sum == clue
    s.add(Or([And(bs[k-1], Sum([X[r][c] for r,c in cells[:k]])==clue) for k in range(1,9)]))
# second clues
for (side,idx),clue2 in second.items():
    cells=line_cells(side,idx)
    bs=B[(side,idx)]
    ds=[Bool(f'd_{side}_{idx}_{k}') for k in range(2,9)]
    for kk,k in enumerate(range(2,9)):
        # d_k -> exists first boundary j<k, cells j+1..k same, k+1 different
        opts=[]
        for j in range(1,k):
            same=[R[cells[i][0]][cells[i][1]]==R[cells[j][0]][cells[j][1]] for i in range(j+1,k)]
            diff=R[cells[k-1][0]][cells[k-1][1]] != R[cells[k][0]][cells[k][1]]
            opts.append(And([bs[j-1]]+same+[diff]))
        s.add(Implies(ds[kk], Or(opts)))
    s.add(Or([And(ds[kk], Sum([X[r][c] for r,c in cells[:k]])==clue2) for kk,k in enumerate(range(2,9))]))
print('built', len(s.assertions()), 'assertions')
t0=time.time()
res=s.check()
print('check result', res, 'time', time.time()-t0, flush=True)
if res==sat:
    m=s.model()
    mat=[[m.evaluate(X[r][c]).as_long() for c in range(9)] for r in range(9)]
    reg=[[m.evaluate(R[r][c]).as_long() for c in range(9)] for r in range(9)]
    for row in mat: print(''.join(map(str,row)))
    print('equals known?', mat==known)
    for row in reg: print(''.join('ABCDEFGHI'[v] for v in row))
