#!/usr/bin/env python3
"""Given the region partition of the lead's solution, is the digit grid unique?

Z3 model: 81 digits 1..9; rows/columns all-different; each region all-different;
36 primary prefix-sum clues; 4 second-segment sum clues (clue2 - clue1).
Enumerates all solutions (capped at 2).
"""
from z3 import *
import time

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
PART = """AABBBBCCC
AAAAABCCC
AADDBBCEC
DDDBBFEEC
DFFFFFGEE
DDHFFFGEE
DHHIIIGEE
HHHIIIGGG
HHHIIIGGG""".split()
PART=[[ord(PART[r][c])-ord('A') for c in range(N)] for r in range(N)]
top=[20,19,3,8,7,11,12,13,20]; bottom=[10,9,26,17,11,17,25,11,9]
left=[11,23,11,14,9,10,1,13,14]; right=[12,17,8,5,9,14,11,19,16]
second={('top',5):28,('bottom',0):25,('left',5):17,('right',6):16}
k1={'top':[3,3,1,1,1,3,3,2,4],'bottom':[2,3,4,3,3,3,5,2,2],
    'left':[2,5,2,3,1,2,1,3,3],'right':[3,3,1,1,2,2,2,3,3]}
k2={('top',5):6,('bottom',0):6,('left',5):3,('right',6):3}
def line_cells(side,idx):
    if side=='top': return [(r,idx) for r in range(N)]
    if side=='bottom': return [(8-r,idx) for r in range(N)]
    if side=='left': return [(idx,c) for c in range(N)]
    if side=='right': return [(idx,8-c) for c in range(N)]

X=[[Int(f'x_{r}_{c}') for c in range(N)] for r in range(N)]
s=Solver()
for r in range(N):
    for c in range(N): s.add(X[r][c]>=1, X[r][c]<=9)
for r in range(N): s.add(Distinct(X[r]))
for c in range(N): s.add(Distinct([X[r][c] for r in range(N)]))
for lab in range(9):
    s.add(Distinct([X[r][c] for r in range(N) for c in range(N) if PART[r][c]==lab]))
for side,arr in (('top',top),('bottom',bottom),('left',left),('right',right)):
    for idx in range(9):
        cells=line_cells(side,idx)
        s.add(Sum([X[r][c] for r,c in cells[:k1[side][idx]]])==arr[idx])
        if (side,idx) in second:
            c2=second[(side,idx)]
            s.add(Sum([X[r][c] for r,c in cells[k1[side][idx]:k2[(side,idx)]]])==c2-arr[idx])

t0=time.time(); sols=[]
while len(sols)<2 and s.check()==sat:
    m=s.model()
    mat=[[m.evaluate(X[r][c]).as_long() for c in range(9)] for r in range(9)]
    sols.append(mat)
    s.add(Or([X[r][c]!=mat[r][c] for r in range(N) for c in range(N)]))
print('solutions found:',len(sols),'time',round(time.time()-t0,3))
for i,mat in enumerate(sols,1):
    print('--- solution',i,'equals known?',mat==KNOWN)
    for row in mat: print(''.join(map(str,row)))
if len(sols)==1:
    print('UNIQUE digit solution for the fixed region partition.')
