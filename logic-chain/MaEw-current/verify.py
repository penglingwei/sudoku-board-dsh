#!/usr/bin/env python3
"""独立 Z3 核验：本链每个填数/强制值是否被「固定区域划分 + 拉丁规则 + 40 提示 + 之前已接受的结论」蕴含。

注意：这里固定区域划分（A–I）做核验，仅用于事后机器检查，不是推理前提；
不读取 API 答案。运行：python3 verify.py
"""
import sys
from collections import defaultdict
try:
    import z3
except Exception as exc:  # pragma: no cover
    print('[verify] z3 is required:', exc)
    sys.exit(2)

ROWS = [
    "AABBBBCCC", "AAAAABCCC", "AADDBBCEC", "DDDBBFEEC", "DFFFFFGEE",
    "DDHFFFGEE", "DHHIIIGEE", "HHHIIIGGG", "HHHIIIGGG",
]
def rid(r, c):
    return ROWS[r][c]

CLUES = {
    "top": [20, 19, 3, 8, 7, 11, 12, 13, 20],
    "right": [12, 17, 8, 5, 9, 14, 11, 19, 16],
    "bottom": [10, 9, 26, 17, 11, 17, 25, 11, 9],
    "left": [11, 23, 11, 14, 9, 10, 1, 13, 14],
}
SECOND = {"top": {"6": 28}, "right": {"7": 16}, "bottom": {"1": 25}, "left": {"6": 17}}

def seg(side, i, second_seg=False):
    res = []
    if side in ("top", "bottom"):
        rng = range(1, 10) if side == "top" else range(9, 0, -1)
        step = 1 if side == "top" else -1
        for r in rng:
            res.append((r - 1, i - 1))
            nr = r + step
            if 1 <= nr <= 9 and rid(r - 1, i - 1) != rid(nr - 1, i - 1):
                if not second_seg:
                    break
                second_seg = False
    else:
        rng = range(1, 10) if side == "left" else range(9, 0, -1)
        step = 1 if side == "left" else -1
        for c in rng:
            res.append((i - 1, c - 1))
            nc = c + step
            if 1 <= nc <= 9 and rid(i - 1, c - 1) != rid(i - 1, nc - 1):
                if not second_seg:
                    break
                second_seg = False
    return res

X = [[z3.Int(f"x_{r}_{c}") for c in range(9)] for r in range(9)]
base = z3.Solver()
for r in range(9):
    for c in range(9):
        base.add(X[r][c] >= 1, X[r][c] <= 9)
    base.add(z3.Distinct(X[r]))
for c in range(9):
    base.add(z3.Distinct([X[r][c] for r in range(9)]))
regs = defaultdict(list)
for r in range(9):
    for c in range(9):
        regs[rid(r, c)].append(X[r][c])
for vals in regs.values():
    base.add(z3.Distinct(vals))
for side, arr in CLUES.items():
    for i, total in enumerate(arr, 1):
        base.add(z3.Sum([X[r][c] for r, c in seg(side, i)]) == total)
        if str(i) in SECOND.get(side, {}):
            base.add(z3.Sum([X[r][c] for r, c in seg(side, i, True)]) == SECOND[side][str(i)])

def rc(cell):
    return int(cell[1]) - 1, int(cell[3]) - 1

def entailed(cell, digit, assumed):
    r, c = rc(cell)
    s = z3.Solver()
    s.add(base.assertions())
    for cc, dd in assumed:
        rr, ccc = rc(cc)
        s.add(X[rr][ccc] == dd)
    s.add(X[r][c] != digit)
    return s.check() == z3.unsat

GROUPS = [
    ("H", "黄色 H 区 9 格", [
        ("r6c3", 7), ("r7c2", 3), ("r7c3", 8), ("r8c1", 6), ("r8c2", 5),
        ("r8c3", 2), ("r9c1", 4), ("r9c2", 1), ("r9c3", 9),
    ]),
    ("A1", "A 区补全后的列 4/5 顶提示", [("r1c4", 8), ("r1c5", 7)]),
    ("A2", "A 区第 2 行", [("r2c1", 8), ("r2c2", 9), ("r2c3", 1)]),
    ("D", "第 6 行 D 组", [("r6c1", 2), ("r6c2", 8)]),
    ("I", "I 区第 8 行 c6", [("r8c6", 8)]),
    ("A-extra", "A 区强制未填", [("r1c1", 5), ("r1c2", 6), ("r3c1", 7), ("r3c2", 4)]),
    ("C-extra", "第 2 行 c6 强制未填", [("r2c6", 5)]),
    ("I-extra", "I 区强制未填", [
        ("r7c4", 9), ("r7c5", 2), ("r7c6", 6), ("r8c4", 1), ("r8c5", 4),
        ("r9c4", 7), ("r9c5", 5), ("r9c6", 3),
    ]),
]

def main():
    assumed = []
    total = 0
    failed = []
    for key, label, claims in GROUPS:
        ok = 0
        for cell, digit in claims:
            total += 1
            if entailed(cell, digit, assumed):
                ok += 1
                assumed.append((cell, digit))
            else:
                failed.append((key, cell, digit))
                print(f"[FAIL] {key}: {cell}={digit} 未被已接受前提蕴含")
        print(f"[{'PASS' if ok == len(claims) else 'FAIL'}] {key:7s} {label}: {ok}/{len(claims)} entailed")
    print(f"[verify] total {total - len(failed)}/{total} claims entailed from rules+clues+fixed regions and prior accepted claims")
    if failed:
        print("[verify] failed:", failed)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
