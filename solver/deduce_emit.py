#!/usr/bin/env python3
"""deduction-agent: emit step-004..008 from pre-written reasoning once state advances.

Usage: python3 solver/deduce_emit.py <step>
Reads solver/state.json, asserts it reflects all earlier accepted steps, sets
based_on from the current state, writes solver/steps/step-0NN.json.

(The reasoning texts below are the actual proofs; claims are locally proved and
also cross-checked with rule_engine.py check / Z3 fallback. No answer is used.)
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STEPS = os.path.join(ROOT, "solver", "steps")
STATE = os.path.join(ROOT, "solver", "state.json")

STEPS_DEF = {}

# ---------------- step-004 ----------------
A8 = ["r2c4", "r2c3", "r2c2", "r1c2", "r1c1", "r2c1", "r3c1", "r3c2"]
STEPS_DEF[4] = dict(
    expected_accepted=[1, 2, 3],
    title="反证 r2c4∉A（左 r2=23 与区域 A 和 45）⇒ r2c4∈A，A 组扩为 8 格（blue）",
    claims=[{"kind": "same_region", "cells": A8}],
    ui_ops=[{"cmd": "K", "script": "blue=" + ",".join(A8)}],
    reasoning="""【依据】已接受状态（step-001~003）：r7c1=1、border r7c1|r7c2；A 组 7 格 {r1c1,r1c2,r2c1,r2c2,r2c3,r3c1,r3c2} 同属区域 A（step-002）；r1c3=3、r1c3∉A、border r1c2|r1c3、border r1c3|r2c3（step-003）。区域 A 恰 9 格、恰含数字 1-9 各一次（数字互异、和 45）。**本步证明不使用连通性，也不使用答案**；只用拉丁规则（行列互异）+ 主提示定义 + 区域大小 9/1-9 和 45。

【结论】r2c4 ∈ A，即 8 格 {r2c4,r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2} 同属区域 A。本步把 A 的 blue 着色从 7 格扩为 8 格（新增 r2c4），不改变其它颜色/数字/边界。

【反证：假设 r2c4 ∉ A】
(1) 左 r2=23：首段从 r2c1 向右。r2c1,r2c2,r2c3 ∈ A，r2c4 ∉ A，故首段恰为 {r2c1,r2c2,r2c3}，r2c1+r2c2+r2c3 = 23。三个互异数字取自 1-9 且和为 23：若含 9，另两数和 14，互异且 ≤8 只能 8+6 ⇒ {6,8,9}；若不含 9，三数和至多 8+7+6 = 21 < 23。故 {r2c1,r2c2,r2c3} = {6,8,9}，于是 r2c1+r2c2 = 23 − r2c3 ≤ 23 − 6 = 17。
(2) 左 r1=11：r1c1,r1c2 ∈ A，r1c3 ∉ A（step-003），故首段恰 {r1c1,r1c2}，r1c1+r1c2 = 11。
(3) A 的 9 格 = 7 格骨架 ∪ {u,v}（u,v 为 A 中另两格）；记 U = r3c1+r3c2。7 格骨架之和 = (r1c1+r1c2)+(r2c1+r2c2+r2c3)+(r3c1+r3c2) = 11+23+U = 34+U。A 的 9 格数字和 45 ⇒ u+v = 45−(34+U) = 11−U。
(4) 左 r3=11：首段从 r3c1 向右，含 r3c1,r3c2 ∈ A。考察 r3c3、r3c4 是否在 A：
  - 若 r3c3 ∉ A：首段 = {r3c1,r3c2}，和 = U = 11 ⇒ u+v = 11−11 = 0，与 u,v 为格子（数字 ≥1）矛盾。
  - 若 r3c3 ∈ A 且 r3c4 ∉ A：首段 = {r3c1,r3c2,r3c3}，和 U+r3c3 = 11 ⇒ u+v = 11−U = r3c3。但 {u,v} 中一格是 r3c3（u,v 是 A 中骨架外的两格），另一格 w 不是 r3c3，其数字 ≥1，故 u+v = r3c3+w > r3c3，矛盾。
  - 故 r3c3 ∈ A 且 r3c4 ∈ A。A 在骨架外恰两格 ⇒ {u,v} = {r3c3,r3c4}：A = 7 格骨架 ∪ {r3c3,r3c4}，9 格已满；左 r3 首段 = {r3c1,r3c2,r3c3,r3c4}（下一格 r3c5 ∉ A），和 U+r3c3+r3c4 = 11。
(5) A 已满 ⇒ r4c1 ∉ A、r4c2 ∉ A。上 c1=20：首段从 r1c1 向下含 r1c1,r2c1,r3c1 ∈ A，在 r4c1 ∉ A 处终止 ⇒ 首段 = {r1c1,r2c1,r3c1}，和 20。上 c2=19 同理：首段 = {r1c2,r2c2,r3c2}，和 19。
(6) 20+19 = (r1c1+r2c1+r3c1)+(r1c2+r2c2+r3c2) = (r1c1+r1c2)+(r2c1+r2c2)+(r3c1+r3c2) = 11+(r2c1+r2c2)+U ⇒ U = 28−(r2c1+r2c2)。
(7) 由 (4) 满格情形：r3c3+r3c4 = 11−U = 11−28+(r2c1+r2c2) = (r2c1+r2c2)−17。由 (1) r2c1+r2c2 ≤ 17 ⇒ r3c3+r3c4 ≤ 0，与 r3c3,r3c4 是数字 ≥1 矛盾。
(8) 故假设不成立：**r2c4 ∈ A**。∎

【一致性/推进】只新增 r2c4 与 A 的同区关系（A 组 7→8 格），不新增/修改数字与边界；与 step-001~003 无冲突；blue 色组 8 格均在同一已证明同区组内（A 的 7 格 + 本步 r2c4）。""",
)

# ---------------- step-005 ----------------
G9 = ["r5c7", "r6c7", "r7c7", "r8c7", "r9c7", "r9c8", "r8c8", "r8c9", "r9c9"]
STEPS_DEF[5] = dict(
    expected_accepted=[1, 2, 3, 4],
    title="G 组 8 格 + 连通性 + 提示和 ⇒ 第 9 格只能是 r5c7，G 成为完整 9 格区域（orange）",
    claims=[{"kind": "same_region", "cells": G9}],
    ui_ops=[{"cmd": "K", "script": "orange=" + ",".join(G9)}],
    reasoning="""【依据】已接受状态（step-001~004）：r7c1=1、border r7c1|r7c2；A 组 8 格同区；r1c3=3 及两条边界；G 组 8 格（orange，step-002）{r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9} 同属一个区域，记为 G。**本步显式使用连通性**（PROTOCOL/题设：9 个**连通** 9 格区域，4-邻接；不假设连通时区域划分不唯一，见审计反例）。其余只用：区域恰 9 格且数字 1-9 各一次（和 45、互异）、主提示定义、拉丁规则。不使用答案。

【结论】G 的第 9 格（唯一不在 G0 的 G 格）只能是 r5c7，故 G = {r5c7,r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9} 恰 9 格，是完整区域。本步 claims 声明这 9 格同区；K 用 orange 给 9 格着色（rule-engine 将记录完整区域）。

【证明】记 G0 = {r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9}（8 格，已知同区）。G 是包含 G0 的区域，恰 9 格且数字为 1-9。设 G 中唯一不在 G0 的格为 z（即 G = G0 ∪ {z}）。记 a=r6c7, b=r7c7, c=r8c7, d=r8c8, e=r8c9, f=r9c7, g=r9c8, h=r9c9；G0 的 8 格数字和 = a+b+c+d+e+f+g+h = 45 − z。
(1) 连通性：z 必须 4-邻接 G0。G0 的邻接外格为：r5c7（邻 r6c7）、r6c6（邻 r6c7）、r6c8（邻 r6c7）、r7c6（邻 r7c7）、r7c8（邻 r7c7 与 r8c8）、r7c9（邻 r8c9）、r8c6（邻 r8c7）、r9c6（邻 r9c7）。故 z ∈ {r5c7,r6c6,r6c8,r7c6,r7c8,r7c9,r8c6,r9c6}。
(2) 用「主提示 > 9 ⇒ 首段至少 2 格（单格数字 ≤9）⇒ 沿该线前两格同区」排除 5 个候选：
  - 右 r6=14：从 r6c9 向左首段 ≥2 格 ⇒ r6c9 与 r6c8 同区。若 z=r6c8，则 r6c8∈G，与它同区的 r6c9 也在 G；但 r6c9∉G0 且 r6c9≠z，故 r6c9∉G，矛盾。所以 z≠r6c8。
  - 右 r7=11：从 r7c9 向左首段 ≥2 格 ⇒ r7c9 与 r7c8 同区。若 z=r7c8，则 r7c8∈G，与它同区的 r7c9∈G；但 r7c9∉G0 且 r7c9≠z，矛盾。若 z=r7c9，同理 r7c8∈G，但 r7c8∉G0 且 r7c8≠z，矛盾。所以 z∉{r7c8,r7c9}。
  - 下 c6=17：从 r9c6 向上首段 ≥2 格 ⇒ r9c6 与 r8c6 同区。若 z=r8c6，则 r8c6∈G ⇒ r9c6∈G，但 r9c6∉G0 且 r9c6≠z，矛盾。若 z=r9c6，同理 r8c6∈G，矛盾。所以 z∉{r8c6,r9c6}。
  于是 z ∈ {r5c7, r6c6, r7c6}。特别地：r7c8,r7c9,r8c6,r9c6 均不在 G。
(3) 由 r7c8,r7c9,r8c6,r9c6 ∉ G 及 G0 全部在 G，下列首段恰好终止于 G 的边界：
  - 下 c8=11：首段从 r9c8 向上 = {r9c8,r8c8}（下一格 r7c8∉G）⇒ g+d = 11。
  - 下 c9=9：首段从 r9c9 向上 = {r9c9,r8c9}（下一格 r7c9∉G）⇒ h+e = 9。
  - 右 r8=19：首段从 r8c9 向左 = {r8c9,r8c8,r8c7}（下一格 r8c6∉G）⇒ e+d+c = 19。
  - 右 r9=16：首段从 r9c9 向左 = {r9c9,r9c8,r9c7}（下一格 r9c6∉G）⇒ h+g+f = 16。
  - 下 c7=25：首段从 r9c7 向上含 r9c7,r8c7,r7c7,r6c7；下一格 r5c7 ∈ G 当且仅当 z=r5c7。若 z=r5c7，首段含 r5c7 且下一格 r4c7∉G（G=G0∪{r5c7}）终止；若 z≠r5c7，r5c7∉G，首段在 r6c7 终止。故 f+c+b+a + z·[z=r5c7] = 25。
(4) 前两式相加：d+e+g+h = (g+d)+(h+e) = 11+9 = 20。
    中间两式相加：(e+d+c)+(h+g+f) = 19+16 = 35 ⇒ c+f = 35 − (d+e+g+h) = 15。
    G0 的和 = (a+b)+(c+f)+(d+e+g+h) = (a+b)+15+20 = (a+b)+35；又 = 45−z ⇒ a+b = 10−z。
(5) 代入下 c7 方程：(a+b)+(c+f)+z·[z=r5c7] = (10−z)+15+z·[z=r5c7] = 25−z+z·[z=r5c7] = 25 ⇒ z·[z=r5c7] = z。因 z>0 ⇒ [z=r5c7]=1，即 z = r5c7。
(6) 故 G = G0 ∪ {r5c7}，恰 9 格，是完整区域。∎

【一致性/推进】新增 r5c7 与 G0 同区，使 G 由 8 格同区组变成完整 9 格区域；与已接受数字/边界/同区均无冲突（r5c7 未定，未出现在既有边界/同区中；orange 原 8 格扩为 9 格，r5c7 邻接 r6c7 保证连通）。""",
)

# ---------------- step-006 ----------------
G_BORDER_EDGES = [
    ("r4c7", "r5c7"), ("r5c6", "r5c7"), ("r5c7", "r5c8"), ("r6c6", "r6c7"),
    ("r6c7", "r6c8"), ("r7c6", "r7c7"), ("r7c7", "r7c8"), ("r7c8", "r8c8"),
    ("r8c6", "r8c7"), ("r7c9", "r8c9"), ("r9c6", "r9c7"),
]
STEPS_DEF[6] = dict(
    expected_accepted=[1, 2, 3, 4, 5],
    title="完整区域 G（9 格）⇒ 其 11 条外侧邻边均为区域边界（B）",
    claims=[{"kind": "border", "cells": list(e)} for e in G_BORDER_EDGES],
    ui_ops=[{"cmd": "B", "script": " ".join(a + "|" + b for a, b in G_BORDER_EDGES)}],
    reasoning="""【依据】step-005 已接受：G = {r5c7,r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9} 是一个完整的 9 格区域（该区域恰有这 9 格，不多不少）。规则：每个格恰属一个区域；若两相邻格分属不同区域，则它们之间是区域边界。

【结论】G 的每条外侧邻边（G 内格与 G 外相邻格之间的公共边）都是区域边界，共 11 条：
r4c7|r5c7、r5c6|r5c7、r5c7|r5c8、r6c6|r6c7、r6c7|r6c8、r7c6|r7c7、r7c7|r7c8、r7c8|r8c8、r8c6|r8c7、r7c9|r8c9、r9c6|r9c7。

【证明】逐格列出 G 内 9 格的 4-邻格，去掉仍在 G 内的邻格，剩下的外侧邻格与对应边为：
- r5c7 的邻格 r4c7, r5c6, r5c8, r6c7；其中 r6c7∈G，故边界 r4c7|r5c7、r5c6|r5c7、r5c7|r5c8。
- r6c7 的邻格 r5c7, r6c6, r6c8, r7c7；其中 r5c7,r7c7∈G，故边界 r6c6|r6c7、r6c7|r6c8。
- r7c7 的邻格 r6c7, r7c6, r7c8, r8c7；其中 r6c7,r8c7∈G，故边界 r7c6|r7c7、r7c7|r7c8。
- r8c7 的邻格 r7c7, r8c6, r8c8, r9c7；其中 r7c7,r8c8,r9c7∈G，故边界 r8c6|r8c7。
- r8c8 的邻格 r7c8, r8c7, r8c9, r9c8；其中 r8c7,r8c9,r9c8∈G，故边界 r7c8|r8c8。
- r8c9 的邻格 r7c9, r8c8, r9c9；其中 r8c8,r9c9∈G，故边界 r7c9|r8c9。
- r9c7 的邻格 r8c7, r9c6, r9c8；其中 r8c7,r9c8∈G，故边界 r9c6|r9c7。
- r9c8 的邻格 r8c8, r9c7, r9c9；全在 G 内，无外侧边。
- r9c9 的邻格 r8c9, r9c8；全在 G 内，无外侧边。
去重共 11 条边。每条边的 G 外端格都不在 G 这 9 格中；由于 G 已是完整区域（恰 9 格），G 外格必属其它区域，故每条边两端异区，即区域边界。∎

【一致性/推进】11 条均为新边界（现有 borders 仅 r7c1|r7c2），且不与任何已证明同区对冲突（外侧格均不在 G，未与 G 内格同区）；不涉及数字/K/F/C。""",
)

# ---------------- step-007 ----------------
STEPS_DEF[7] = dict(
    expected_accepted=[1, 2, 3, 4, 5, 6],
    title="右 r7 主提示 11 + 第二提示 16，配合 E2 同区与完整区域 G ⇒ r7c7 = 5",
    claims=[{"kind": "digit", "cell": "r7c7", "value": 5}],
    ui_ops=[{"cmd": "F", "script": "r7c7=5"}],
    reasoning="""【依据】已接受状态：step-002 的 E2 组 {r7c8,r7c9} 同区（右 r7=11>9 ⇒ 首段至少 2 格）；step-005 的完整区域 G = {r5c7,r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9}（r7c7∈G，r7c6∉G，r7c8∉G）；step-006 的边界含 r7c6|r7c7、r7c8|r8c8。提示：右 r7 主提示 11 = 从 r7c9 向左、到第一道边界为止的首段之和；右 r7 第二提示 16 = 从 r7c9 起累计到第二道边界的和（= 第一段 + 第二段）。**本步不使用连通性、不使用答案**。

【结论】r7c7 = 5。

【证明】沿第 7 行从右端 r7c9 向左看：
(1) 首段从 r7c9 起。r7c9 与 r7c8 同区（E2，step-002），而 r7c7 ∈ G 与 r7c8 ∉ G（G 完整，恰 9 格，不含 r7c8）异区，故 r7c8 与 r7c7 之间是第一道边界（亦见 step-006 边界 r7c8|r8c8 等；这里由 r7c7∈G、r7c8∉G 得 r7c7,r7c8 异区）。因此首段恰为 {r7c9,r7c8}，其和 = 主提示 11：r7c9 + r7c8 = 11。
(2) 第二段从第一道边界后的第一格 r7c7 起。r7c7 ∈ G，r7c6 ∉ G（G 完整，不含 r7c6），故第二段恰为 {r7c7} 一格（下一格 r7c6 已异区，是第二道边界）。
(3) 第二提示 16 = 首段 + 第二段 = (r7c9 + r7c8) + r7c7 = 11 + r7c7 ⇒ r7c7 = 16 − 11 = 5。∎

【一致性/推进】新增数字 r7c7=5。它与 G 内已有信息不冲突：由 step-006 的候选配对关系（G 的 9 格为 1-9，r7c7=5 时 r5c7+r6c7=5 等）恰是后续候选步骤的基础；也与第 7 行、第 7 列其它已定数字（仅 r7c1=1）不冲突。F 只填本 claim 的数字。""",
)

# ---------------- step-008 ----------------
G_ELIM = {
    "r5c7": ([5, 6, 7, 8, 9], "1234"),
    "r6c7": ([5, 6, 7, 8, 9], "1234"),
    "r8c7": ([1, 2, 3, 4, 5], "6789"),
    "r9c7": ([1, 2, 3, 4, 5], "6789"),
    "r8c9": ([4, 5, 9], "123678"),
    "r9c9": ([4, 5, 9], "123678"),
    "r8c8": ([1, 5, 6], "234789"),
    "r9c8": ([1, 5, 6], "234789"),
}
STEPS_DEF[8] = dict(
    expected_accepted=[1, 2, 3, 4, 5, 6, 7],
    title="G 区域配对和（r5c7+r6c7=5、r8c7+r9c7=15、r8c8+r9c8=11、r8c9+r9c9=9）+ r7c7=5 ⇒ G 内 8 格候选删除与 C 候选显示",
    claims=([{"kind": "candidate_elim", "cell": c, "digits": d} for c, (d, _) in G_ELIM.items()] +
            [{"kind": "candidate_mark", "cell": c, "digits": [int(ch) for ch in keep]} for c, (_, keep) in G_ELIM.items()]),
    ui_ops=[{"cmd": "C", "script": " ".join("%s=%s" % (c, keep) for c, (_, keep) in G_ELIM.items())}],
    reasoning="""【依据】step-005 已接受：G = {r5c7,r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9} 是完整 9 格区域，数字为 1-9（互异、和 45）；step-006 已接受 G 的 11 条边界；step-007 已接受 r7c7=5。**本步不使用连通性、不使用答案**；只用 G 完整、提示定义、r7c7=5 与数字互异。

【先由提示和直接得到 G 内 4 组配对和】（首段边界位置由 step-006 的边界 / G 完整确定）
- 下 c7=25：从 r9c7 向上，首段 = r9c7,r8c7,r7c7,r6c7,r5c7（5 格均属 G；下一格 r4c7 在 border r4c7|r5c7 之外）⇒ r9c7+r8c7+r7c7+r6c7+r5c7 = 25；r7c7=5 ⇒ r9c7+r8c7+r6c7+r5c7 = 20。
- 下 c8=11：从 r9c8 向上，首段 = {r9c8,r8c8}（r7c8 在 border r7c8|r8c8 外）⇒ r9c8+r8c8 = 11。
- 下 c9=9：从 r9c9 向上，首段 = {r9c9,r8c9}（r7c9 在 border r7c9|r8c9 外）⇒ r9c9+r8c9 = 9。
- 右 r8=19：从 r8c9 向左，首段 = {r8c9,r8c8,r8c7}（r8c6 在 border r8c6|r8c7 外）⇒ r8c9+r8c8+r8c7 = 19。
- 右 r9=16：从 r9c9 向左，首段 = {r9c9,r9c8,r9c7}（r9c6 在 border r9c6|r9c7 外）⇒ r9c9+r9c8+r9c7 = 16。
把右 r8 与右 r9 两式相加：35 = (r8c9+r9c9) + (r8c8+r9c8) + (r8c7+r9c7)；代入下 c9 的 9 与下 c8 的 11 ⇒ r8c7+r9c7 = 35−9−11 = 15。
再代回下 c7 的等式 r9c7+r8c7+r6c7+r5c7 = 20 ⇒ r6c7+r5c7 = 20−15 = 5。
于是得到 4 组配对和（都恰为 G 中两格之和）：
  P1 = {r5c7, r6c7}：和为 5；
  P2 = {r8c9, r9c9}：和为 9；
  P3 = {r8c8, r9c8}：和为 11；
  P4 = {r8c7, r9c7}：和为 15。
G 的 9 个数字为 1..9；r7c7=5 已占用 5，其余 8 个数字 {1,2,3,4,6,7,8,9} 恰好被 P1..P4 分成四对（每格只属一对）。
【穷举配对】在 {1,2,3,4,6,7,8,9} 中：
  - P1 和 5：只能 {1,4} 或 {2,3}；
  - P2 和 9：只能 {1,8}、{2,7}、{3,6}（{4,5} 含已用的 5）；
  - P3 和 11：只能 {3,8}、{4,7}、{2,9}（{5,6} 含 5）；
  - P4 和 15：只能 {6,9} 或 {7,8}。
逐项枚举（先定 P1 再看余数）只有 3 种完整分法：
  (i) P1={1,4}, P2={2,7}, P3={3,8}, P4={6,9}；
  (ii) P1={1,4}, P2={3,6}, P3={2,9}, P4={7,8}；
  (iii) P1={2,3}, P2={1,8}, P3={4,7}, P4={6,9}。
验证无遗漏：P1={1,4} 时余 {2,3,6,7,8,9}；P2 取 {2,7} 则余 {3,6,8,9}，P3 只能 {3,8}、P4={6,9}；P2 取 {3,6} 则余 {2,7,8,9}，P3 只能 {2,9}、P4={7,8}。P1={2,3} 时余 {1,4,6,7,8,9}；P2 只能 {1,8}，余 {4,6,7,9}，P3={4,7}、P4={6,9}。P1 无其它可能。
【候选结论】在上述 3 种分法中，每对可能出现的数字集合为：
  - P1={r5c7,r6c7} ⊆ {1,2,3,4} ⇒ r5c7,r6c7 不取 {5,6,7,8,9}；
  - P4={r8c7,r9c7} ⊆ {6,7,8,9} ⇒ r8c7,r9c7 不取 {1,2,3,4,5}；
  - P3={r8c8,r9c8} ⊆ {2,3,4,7,8,9} ⇒ r8c8,r9c8 不取 {1,5,6}；
  - P2={r8c9,r9c9} ⊆ {1,2,3,6,7,8} ⇒ r8c9,r9c9 不取 {4,5,9}。
这些是逻辑删除（必被规则蕴含）；C 把 8 格候选显示为剩余可能集合（工作候选显示，恰好等于上述可能集合；不把已删数字标回，不断言剩余数字都必然可行）。8 条 candidate_mark 只是把这 8 格的「工作候选」显示同步进状态/UI（与 C 完全一致）；它们不宣称「必然」，真正被规则蕴含的是 8 条 candidate_elim。每个被标记的候选数字都属于上述可能集合（且在三种配对分法中确实可出现），故与「该格可能值」相容。
【一致性/推进】8 条 candidate_elim 都是新删除（32 个格-数字组合）；C 与 candidate_mark 只作用于未填数字的 8 格（r7c7=5 已填，不在 C 中）；与已接受状态无冲突。""",
)


def main():
    if len(sys.argv) != 2:
        print("usage: deduce_emit.py <4|5|6|7|8>")
        sys.exit(2)
    n = int(sys.argv[1])
    d = STEPS_DEF[n]
    state = json.load(open(STATE))
    accepted = state.get("accepted_steps", [])
    assert accepted == d["expected_accepted"], (
        "state not ready for step %d: accepted_steps=%r expected=%r" % (n, accepted, d["expected_accepted"]))
    out = {
        "step": n,
        "title": d["title"],
        "based_on": {"state_version": state["version"], "accepted_steps": len(accepted)},
        "claims": d["claims"],
        "reasoning": d["reasoning"],
        "ui_ops": d["ui_ops"],
    }
    path = os.path.join(STEPS, "step-%03d.json" % n)
    assert not os.path.exists(path), "refusing to overwrite %s" % path
    json.dump(out, open(path, "w"), ensure_ascii=False, indent=2)
    print("wrote", path, "based_on", out["based_on"], "claims", len(out["claims"]))


if __name__ == "__main__":
    main()
