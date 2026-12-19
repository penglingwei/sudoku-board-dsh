#!/usr/bin/env python3
"""deduction-agent 的临时探索/核查脚本（不参与 rule-engine，不作为推演前提）。

用途：
  * 用 Z3 独立建模「混沌数独」规则 + 40 提示（不引用 API solution）；
  * 寻找初始状态下被蕴含的 claim，或给出反例；
  * 对已写好的 step 文件做 entailment 自检（base ∧ ¬claim 是否 UNSAT）。

说明：本脚本只用于探索与自检。写入 steps 的每条 claim 都会在 reasoning 中给出
独立（局部/分情况）证明，不把「求解器输出」当作理由。
"""
import sys, json, time, argparse
from z3 import *

N = 9
TOP = [20, 19, 3, 8, 7, 11, 12, 13, 20]
RIGHT = [12, 17, 8, 5, 9, 14, 11, 19, 16]
BOTTOM = [10, 9, 26, 17, 11, 17, 25, 11, 9]
LEFT = [11, 23, 11, 14, 9, 10, 1, 13, 14]
SECOND = {"top": {5: 28}, "bottom": {0: 25}, "left": {5: 17}, "right": {6: 16}}


def line_cells(side, idx):
    if side == "top":
        return [(r, idx) for r in range(N)]
    if side == "bottom":
        return [(8 - r, idx) for r in range(N)]
    if side == "left":
        return [(idx, c) for c in range(N)]
    if side == "right":
        return [(idx, 8 - c) for c in range(N)]
    raise ValueError(side)


def clue_list():
    out = []
    for side, arr in (("top", TOP), ("bottom", BOTTOM), ("left", LEFT), ("right", RIGHT)):
        for idx in range(9):
            out.append((side, idx, arr[idx]))
    return out


# 已知 API 解仅用于最后对照/隔离测试，不进入建模。
API_SOLUTION = """563874291
891235746
746592318
374619825
925487163
287361459
138926574
652148937
419753682""".split()


def build(timeout_ms=0, canonical=True, extra=None):
    """返回 (solver, X, R)。约束只来自规则 + 40 提示。"""
    X = [[Int(f"x_{r}_{c}") for c in range(N)] for r in range(N)]
    R = [[Int(f"R_{r}_{c}") for c in range(N)] for r in range(N)]
    rank = [[Int(f"k_{r}_{c}") for c in range(N)] for r in range(N)]
    s = Solver()
    if timeout_ms:
        s.set("timeout", timeout_ms)

    for r in range(N):
        for c in range(N):
            s.add(X[r][c] >= 1, X[r][c] <= 9)
            s.add(R[r][c] >= 0, R[r][c] <= 8)
            s.add(rank[r][c] >= 0, rank[r][c] <= 8)
    # 拉丁方阵：行、列 1-9 各一次
    for r in range(N):
        s.add(Distinct(X[r]))
    for c in range(N):
        s.add(Distinct([X[r][c] for r in range(N)]))

    # 9 个区域：每区 9 格；同区数字互异（配合 1-9 与 |区|=9 ⇒ 每区恰 1-9 各一次）
    for k in range(9):
        s.add(Sum([If(R[r][c] == k, 1, 0) for r in range(N) for c in range(N)]) == 9)
        s.add(Sum([If(And(R[r][c] == k, rank[r][c] == 0), 1, 0) for r in range(N) for c in range(N)]) == 1)
    for r in range(N):
        for c in range(N):
            for rr in range(N):
                for cc in range(N):
                    if (r, c) < (rr, cc):
                        s.add(Implies(R[r][c] == R[rr][cc], X[r][c] != X[rr][cc]))

    # 连通性：每格 rank>0 ⇒ 存在同区邻居 rank-1；每区恰一个 rank=0 根
    for r in range(N):
        for c in range(N):
            neigh = []
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                rr, cc = r + dr, c + dc
                if 0 <= rr < N and 0 <= cc < N:
                    neigh.append(And(R[rr][cc] == R[r][c], rank[rr][cc] == rank[r][c] - 1))
            s.add(Implies(rank[r][c] > 0, Or(neigh)))

    if canonical:
        s.add(R[0][0] == 0)
        for r in range(N):
            for c in range(N):
                idx = r * N + c
                if idx == 0:
                    continue
                for k in range(1, 9):
                    s.add(Implies(R[r][c] == k,
                                  Or([R[rr][cc] == k - 1 for rr in range(r + 1) for cc in range(N)
                                      if rr * N + cc < idx])))

    # 提示约束
    K1 = {}
    for side, idx, clue in clue_list():
        cells = line_cells(side, idx)
        K = Int(f"K1_{side}_{idx}")
        K1[(side, idx)] = K
        s.add(K >= 1, K <= 8)
        opts = []
        for k in range(1, 9):
            same = [R[cells[i][0]][cells[i][1]] == R[cells[0][0]][cells[0][1]] for i in range(1, k)]
            diff = R[cells[k - 1][0]][cells[k - 1][1]] != R[cells[k][0]][cells[k][1]]
            opts.append(And(K == k, And(same + [diff]),
                            Sum([X[r][c] for r, c in cells[:k]]) == clue))
        s.add(Or(opts))
    for side, mapping in SECOND.items():
        for idx, clue2 in mapping.items():
            cells = line_cells(side, idx)
            K = Int(f"K2_{side}_{idx}")
            s.add(K >= 2, K <= 8)
            opts = []
            for k in range(2, 9):
                second_border_opts = []
                for j in range(1, k):
                    same = [R[cells[i][0]][cells[i][1]] == R[cells[j][0]][cells[j][1]] for i in range(j + 1, k)]
                    diff = R[cells[k - 1][0]][cells[k - 1][1]] != R[cells[k][0]][cells[k][1]]
                    second_border_opts.append(And(K1[(side, idx)] == j, And(same + [diff])))
                opts.append(And(K == k, Or(second_border_opts),
                                Sum([X[r][c] for r, c in cells[:k]]) == clue2))
            s.add(Or(opts))

    if extra is not None:
        extra(s, X, R)
    return s, X, R


def model_to_grid(s, X, R):
    m = s.model()
    vals = [[m.evaluate(X[r][c]).as_long() for c in range(N)] for r in range(N)]
    regs = [[m.evaluate(R[r][c]).as_long() for c in range(N)] for r in range(N)]
    return vals, regs


def fmt_vals(vals):
    return "\n".join("".join(map(str, row)) for row in vals)


def fmt_regs(regs):
    return "\n".join("".join("ABCDEFGHI"[v] for v in row) for row in regs)


def solve_main(args):
    t0 = time.time()
    s, X, R = build(timeout_ms=args.timeout * 1000)
    print("built", len(s.assertions()), "assertions", flush=True)
    res = s.check()
    print("RESULT", res, "time", round(time.time() - t0, 2), flush=True)
    if res == sat:
        vals, regs = model_to_grid(s, X, R)
        print(fmt_vals(vals))
        print("regions:")
        print(fmt_regs(regs))
        print("equals API solution?", vals == [[int(ch) for ch in row] for row in API_SOLUTION])
    else:
        print("reason", s.reason_unknown() if res == unknown else "")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--timeout", type=int, default=120)
    ap.add_argument("--mode", default="solve")
    args = ap.parse_args()
    if args.mode == "solve":
        solve_main(args)
