from z3 import *
import sys, time

sol = """563874291
891235746
746592318
374619825
925487163
287361459
138926574
652148937
419753682""".split()
grid = [[int(c) for c in row] for row in sol]
N=9

top=[20,19,3,8,7,11,12,13,20]
bottom=[10,9,26,17,11,17,25,11,9]
left=[11,23,11,14,9,10,1,13,14]
right=[12,17,8,5,9,14,11,19,16]

def prefix_depth(seq, clue):
    s=0
    for k,v in enumerate(seq):
        s+=v
        if s==clue: return k+1
        if s>clue: return None
    return None

kt=[prefix_depth([grid[r][c] for r in range(9)], top[c]) for c in range(9)]
kb=[prefix_depth([grid[r][c] for r in range(8,-1,-1)], bottom[c]) for c in range(9)]
kl=[prefix_depth(grid[r], left[r]) for r in range(9)]
kr=[prefix_depth(list(reversed(grid[r])), right[r]) for r in range(9)]
K2={('top',5):prefix_depth([grid[r][5] for r in range(9)], 28),
    ('bottom',0):prefix_depth([grid[r][0] for r in range(8,-1,-1)], 25),
    ('left',5):prefix_depth(grid[5], 17),
    ('right',6):prefix_depth(list(reversed(grid[6])), 16)}

R=[[Int(f"R_{r}_{c}") for c in range(N)] for r in range(N)]
rank=[[Int(f"D_{r}_{c}") for c in range(N)] for r in range(N)]
s=Solver()
for r in range(N):
    for c in range(N):
        s.add(R[r][c]>=0, R[r][c]<9)
        s.add(rank[r][c]>=0, rank[r][c]<=8)

# region sizes and digit content
for k in range(9):
    s.add(Sum([If(R[r][c]==k,1,0) for r in range(N) for c in range(N)])==9)
    for d in range(1,10):
        s.add(Sum([If(And(R[r][c]==k, grid[r][c]==d),1,0) for r in range(N) for c in range(N)])==1)
    # exactly one root
    s.add(Sum([If(And(R[r][c]==k, rank[r][c]==0),1,0) for r in range(N) for c in range(N)])==1)

# connectivity ranks
for r in range(N):
    for c in range(N):
        neigh=[]
        for dr,dc in [(1,0),(-1,0),(0,1),(0,-1)]:
            rr,cc=r+dr,c+dc
            if 0<=rr<N and 0<=cc<N:
                neigh.append(And(R[rr][cc]==R[r][c], rank[rr][cc]==rank[r][c]-1))
        s.add(Implies(rank[r][c]>0, Or(neigh)))

# symmetry breaking: labels appear in increasing order of first occurrence
s.add(R[0][0]==0)
for r in range(N):
    for c in range(N):
        idx=r*N+c
        if idx==0: continue
        for k in range(1,9):
            s.add(Implies(R[r][c]==k, Or([R[rr][cc]==k-1 for rr in range(r+1) for cc in range(N) if rr*N+cc < idx])))

# first clue constraints
for c in range(9):
    for r in range(kt[c]): s.add(R[r][c]==R[0][c])
    s.add(R[kt[c]-1][c]!=R[kt[c]][c])
    for r in range(8,8-kb[c],-1): s.add(R[r][c]==R[8][c])
    s.add(R[8-kb[c]+1][c]!=R[8-kb[c]][c])
for r in range(9):
    for c in range(kl[r]): s.add(R[r][c]==R[r][0])
    s.add(R[r][kl[r]-1]!=R[r][kl[r]])
    for c in range(8,8-kr[r],-1): s.add(R[r][c]==R[r][8])
    s.add(R[r][8-kr[r]+1]!=R[r][8-kr[r]])

# second clue constraints (two segments from edge; exactly one internal border before K2)
# top col 5
c=5; k1=kt[5]; k2=K2[('top',5)]
for r in range(k1): s.add(R[r][c]==R[0][c])
for r in range(k1,k2): s.add(R[r][c]==R[k1][c])
s.add(R[k2-1][c]!=R[k2][c])
# bottom col 0
c=0; k1=kb[0]; k2=K2[('bottom',0)]
for r in range(8,8-k1,-1): s.add(R[r][c]==R[8][c])
for r in range(8-k1,8-k2,-1): s.add(R[r][c]==R[8-k1][c])
s.add(R[8-k2+1][c]!=R[8-k2][c])
# left row 5
r=5; k1=kl[5]; k2=K2[('left',5)]
for c in range(k1): s.add(R[r][c]==R[r][0])
for c in range(k1,k2): s.add(R[r][c]==R[r][k1])
s.add(R[r][k2-1]!=R[r][k2])
# right row 6
r=6; k1=kr[6]; k2=K2[('right',6)]
for c in range(8,8-k1,-1): s.add(R[r][c]==R[r][8])
for c in range(8-k1,8-k2,-1): s.add(R[r][c]==R[r][8-k1])
s.add(R[r][8-k2+1]!=R[r][8-k2])

print('kt',kt); print('kb',kb); print('kl',kl); print('kr',kr); print('K2',K2, flush=True)

sols=[]
t0=time.time()
while len(sols)<20 and s.check()==sat:
    m=s.model()
    mat=[[m.evaluate(R[r][c]).as_long() for c in range(N)] for r in range(N)]
    sols.append(mat)
    print(f'--- solution {len(sols)} at {time.time()-t0:.1f}s')
    for row in mat: print(''.join('ABCDEFGHI'[x] for x in row))
    # block
    s.add(Or([R[r][c]!=mat[r][c] for r in range(N) for c in range(N)]))
print('total found', len(sols), 'last check', s.check() if len(sols)<20 else 'cap')
