# rule-engine 报告（MaEw / Double-Stuffed Crust #1）

> 角色：rule-engine（规则机器）。写入范围：`solver/rule_engine.py`、`solver/state.json`、`solver/reports/rule-engine.md`。
> 配套：`solver/PROTOCOL.md`（共享契约）、`analysis/logic/`（早期草稿/独立复核脚本，非默认前提）、`.agents/skills/sudoku-coach`（UI 命令规范）。
> 当前状态（2026-12-19）：`solver/state.json` 为 **version=9 / accepted_steps=[1,2,3,4,5,6,7,8]**，由 step-001..step-008 依次核对 `solver/audits/step-00N.json` 的 `verdict=accept` 后 `apply` 得到。step-001..008 均已审计 accept 并 apply；当前为最终 state。

---

## 0. 结论速览

- **规则形式化**：9×9 拉丁方阵（仅行/列 1-9，无 3×3 宫）+ 9 个 4-连通 9 格区域（每区 1-9 各一次）+ 40 个外圈提示。主提示 = 从相邻格向内、到**第一道**区域边界为止的连续格数字和；第二提示 = 从同一相邻格向内、累计到**第二道**区域边界为止的数字和（= 第一段 + 第二段）。
- **40 提示核对**：在已知解 + 唯一区域划分下，36 个主提示、4 个第二提示全部成立；第二提示若解释为“只算第二段”、 “只算第一段”或“算到第二道边界之后一格”均不成立（见 §2）。
- **常规 check 默认不读 API solution**；只有显式 `--oracle` 才读取 `.browser/puzzle.json`，且 oracle 输出单独放在 `oracle` 字段，永不改变 `ok/entailed/claim.status`。
- **step-001**：`r7c1=1` 与 `border r7c1|r7c2` 均由 left r7 主提示 1 局部证明 entailed（默认模式 <1s）；`--deep` 用完整 Z3 模型复核：base sat、base_unique=true、两 claim 均 entailed（约 16s）。
- **step-002**：9 条 `same_region` 全部 entailed。默认模式（Z3 state∧¬claim UNSAT）约 6.3s；`--deep` 约 13.9s，base_unique=true。audit accept 后已 apply（→ v3）。
- **step-003**：`r1c3=3`、border `r1c2|r1c3`、border `r1c3|r2c3` 全部 entailed（Z3 state∧¬claim UNSAT，约 5.8s；auditor 另有不依赖连通性的归约证明）。audit accept 后已 apply（→ v4）。
- **step-004**：`same_region {r2c4} ∪ A组`（8 格）entailed（Z3 state∧¬claim UNSAT，约 5.7s）；audit accept 后已 apply（→ v5）。
- **step-005**：`same_region` G 组扩为 9 格（r5c7,r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9）entailed（Z3，约 5.6s）；audit accept 后已 apply（→ v6），K orange 自动记录为完整区域 `regions.orange`。
- **step-006**：G（完整区域 orange）的 11 条外侧邻边 → 11/11 border **local-region** entailed（G 内格与 G 外格必异区；无需 Z3）；apply → v7（borders 3→14）。
- **step-007**：`r7c7=5` → **local-clue** entailed（right r7 主 11 + 第二 16；E 组首段 2 格、G 完整后 r7c7 为单格第二段 ⇒ 5）；apply → v8。
- **step-008**：8 条 `candidate_elim` 全部 Z3 entailed（G 内配对和 + 拉丁/区域；合计 32 个格-数字排除），8 条 `candidate_mark` 均 consistent（local，UI-only）；C ops 8 格全覆盖；apply → **v9**（candidates 8 格、eliminated 8 格/32 格-数字）。
- **最终复跑（v9）**：`validate-state --deep` ok=true（deep sat，11.1–16.4s，负载敏感）；step-001..008 在各自 `based_on` 快照（v1..v8）上复跑：8/8 步 ok=true、entailed=true、applicable=true、ui_ops ok、violations=[]；claim 合计 44 条（36 logical entailed + 8 candidate_mark consistent；0 contradiction/unproven）。
- **区域划分唯一性（固定已知解时）**：独立精确覆盖证明：30 个等式连通分量 → 4 个 9 格分量强制成区 → 其余 26 个分量只有 10 个合法候选区域 → 恰好 1 个精确覆盖 = A..I 的给定划分。
- **整题唯一性（拉丁方阵、区域、提示均未知）**：独立 Z3 全模型（规则 + 40 提示，不含任何已知解）求解得到唯一模型；屏蔽已知 (X,R) 后 UNSAT（v1 编码约 7s，v2 独立编码约 68s）。**去掉连通性后不唯一**（存在反例），所以“4-连通”是题目声明规则中不可缺少的一条。
- **网站**：`puzzle-def` 里 `regions=[]`、`givenConstraints` 只有 1 个 `cosmeticText`；基础规则弹窗只有“拉丁方阵”。网站不校验 9 个区域/40 个和值；外圈数字是装饰文本。网站验收 ≠ 完成混沌数独（见 §7）。

---

## 1. 规则形式化

### 1.1 坐标与方向

- 格：`r1c1`..`r9c9`，r 从上到下 1..9，c 从左到右 1..9；脚本内部用 0-based 下标 `idx=(r-1)*9+(c-1)`。UI 同时兼容短写 `a1`..`i9`（a=第1列，1=第1行，`a1`=r1c1）。
- 边：`rNcM|rNcM'` 表示两个 4-邻接格的公共边；`B` 命令用于画边界。
- 四条边的“向内”方向：
  - 上边（top）：列 c1..c9 对应 hint 在 `(c, -0.5)`；从 `r1cM` 开始，**向下** r 递增。
  - 右边（right）：行 r1..r9 对应 hint 在 `(9.5, r)`；从 `rNc9` 开始，**向左** c 递减。
  - 下边（bottom）：列 c1..c9 对应 hint 在 `(c, 9.5)`；从 `r9cM` 开始，**向上** r 递减。
  - 左边（left）：行 r1..r9 对应 hint 在 `(-0.5, r)`；从 `rNc1` 开始，**向右** c 递增。
- 第二提示位于比主提示再外一层的同一行/列：`top c6=28`（在 `(5.5,-1.5)`，邻格 `r1c6`）、`right r7=16`（`(10.5,6.5)`，邻格 `r7c9`）、`bottom c1=25`（`(0.5,10.5)`，邻格 `r9c1`）、`left r6=17`（`(-1.5,5.5)`，邻格 `r6c1`）。
- 40 个提示数组（c1..c9 / r1..r9，1-based；与 `analysis/solve_regions.py`、`PROTOCOL.md`、`.browser/puzzle-def.json` 一致）：

```
top    主提示 [20, 19, 3, 8, 7, 11, 12, 13, 20]   第二: c6=28
right  主提示 [12, 17, 8, 5, 9, 14, 11, 19, 16]   第二: r7=16
bottom 主提示 [10, 9, 26, 17, 11, 17, 25, 11, 9]  第二: c1=25
left   主提示 [11, 23, 11, 14, 9, 10, 1, 13, 14]  第二: r6=17
```

### 1.2 主提示（第一段）

沿指定方向把该行/列记作 `v0, v1, ..., v8`（`v0` 为紧邻提示的格），`R(v)` 为区域标签。定义第一段长度

```
k1 = min { k in 1..8 : R(v_{k-1}) != R(v_k) }     （若整条线同区，则 k1=9，无边界）
```

主提示要求：

```
sum_{i=0}^{k1-1} digit(v_i) = primary_clue
```

因为每行/每列是 1-9 的排列，沿一条线数字互异且为正，前缀和严格递增，所以给定数字后满足等式的 `k` 至多一个。**关键细节**：是“到第一道边界为止的连续段”，不是“相邻格所在区域在这条线上的全部格”。例如第 3 行区域图为 `A A D D B B C E C`，从右看 `r3c9` 属于 C，但 C 在 c9 后遇 E（c8）结束；第一段只有 c9 一格（右 r3 提示 8，`r3c9=8`），不能把 c7 的 C 也算进去（`r3c7=3`，会使和变 8+3=11）。本实现严格按“连续段/第一道边界”建模。

### 1.3 第二提示（第二段/累计到第二道边界）

“The second set of numbers show the sum of the values starting from the digit in the cell adjacent until it hits the second region border.” 形式化：

```
设第一段长 k1；第二段从 v_{k1} 开始，连续同区到 v_{k2-1}，满足
  k2 = min { k in k1+1..8 : R(v_{k-1}) != R(v_k) }
第二提示要求：
  sum_{i=0}^{k2-1} digit(v_i) = second_clue
等价于：第二段自身数字和 = second_clue - primary_clue。
```

即第二提示是**从相邻格开始、累计到第二道区域边界为止**的和（第一段 + 第二段），而不是只算第二段。

验证（已知解 + 给定划分；仅作规则核对，不是默认前提）：

| 第二提示 | 行/列 | 主提示 | k1 | 第一段数字（和） | 第二提示 | k2 | 第二段数字（和） | 累计和 |
|---|---|---|---|---|---|---|---|---|
| top c6 | 上 c6 | 11 | 3 | 4+5+2 = 11 | 28 | 6 | 9+7+1 = 17 | 11+17 = 28 ✓ |
| right r7 | 右 r7 | 11 | 2 | 4+7 = 11 | 16 | 3 | 5 = 5 | 11+5 = 16 ✓ |
| bottom c1 | 下 c1 | 10 | 2 | 4+6 = 10 | 25 | 6 | 1+2+9+3 = 15 | 10+15 = 25 ✓ |
| left r6 | 左 r6 | 10 | 2 | 2+8 = 10 | 17 | 3 | 7 = 7 | 10+7 = 17 ✓ |

### 1.4 其他解释为什么排除

在给定解/唯一划分下（`analysis/logic/verify.py` 及 `analysis/logic/full_uniqueness.py` 的检查）：

1. **只算第二段**：四行第二段和分别为 17、15、7、5，与第二提示 28、25、17、16 全部不等，失败。
   - 更强地，固定第一段长度后（由主提示和已知解确定），top c6 从 r4c6 起 `9,16,17,23,31,34` 中无 28；bottom c1 从 r7c1 起 `1,3,12,15,22,30,35` 中无 25；right r7 从 r7c7 起 `5,11,13,22,30,33,34` 中无 16——无论第二道边界在哪里都凑不出对应第二提示。
   - left r6 从 c3 起前缀和 `7,10,16,17,21,26,35` 中 17 出现在第 4 个（c3..c6），但若这样定义，第二段得含 c3..c6，与唯一区域划分（r6c3 属 H、r6c4..r6c6 属 F）冲突，也会破坏其他提示/区域约束；故按全局规则也不成立。
2. **只算第一段**：等于主提示 11、10、10、11，与 28、25、17、16 不等。
3. **累计到第二道边界之后一格**：top c6 会多算 r7c6=8 → 36 ≠ 28（其余同理失败）。
4. **整行/列总和 45**：均不等于任何第二提示。
5. 第二提示位置比主提示外移一层，仍对齐同一行/列；其邻格与主提示相同，因此“starting from the digit in the cell adjacent”与主提示共用起点是自洽的。

### 1.5 区域规则与“混沌”含义

- 9 个区域，两两不交，并为 81 格的一个划分。
- 每个区域恰好 9 格，4-邻接**连通**。
- 每个区域包含 1-9 各一次（与拉丁方阵的行/列条件一起，相当于行、列、区域三类 all-different 约束；区域形状未知，需解题者确定）。
- 无 3×3 宫约束；已知解在左上 3×3 里出现两个 6（`563 / 891 / 746`），也证明不是标准数独。

---

## 2. 40 个提示的核对与机器约束

### 2.1 核对表（36 主提示 + 4 第二提示，已知解 + 给定划分）

说明：以下 k1/k2/数字仅用于验证题面与规则解释；默认 rule engine 不假设这些值已知。完整可复跑表见 `python3 analysis/logic/verify.py`（其输出与本表一致）。

**上边（top，c1..c9）**

| 线 | 主提示 | k1 | 首段数字（和） | 第二提示 | k2 | 第二段数字（和） | 累计和 |
|---|---|---|---|---|---|---|---|
| c1 | 20 | 3 | 5+8+7 = 20 | – | – | – | – |
| c2 | 19 | 3 | 6+9+4 = 19 | – | – | – | – |
| c3 | 3 | 1 | 3 = 3 | – | – | – | – |
| c4 | 8 | 1 | 8 = 8 | – | – | – | – |
| c5 | 7 | 1 | 7 = 7 | – | – | – | – |
| c6 | 11 | 3 | 4+5+2 = 11 | 28 | 6 | 9+7+1 = 17 | 28 |
| c7 | 12 | 3 | 2+7+3 = 12 | – | – | – | – |
| c8 | 13 | 2 | 9+4 = 13 | – | – | – | – |
| c9 | 20 | 4 | 1+6+8+5 = 20 | – | – | – | – |

**右边（right，r1..r9）**

| 线 | 主提示 | k1 | 首段数字（和） | 第二提示 | k2 | 第二段数字（和） | 累计和 |
|---|---|---|---|---|---|---|---|
| r1 | 12 | 3 | 1+9+2 = 12 | – | – | – | – |
| r2 | 17 | 3 | 6+4+7 = 17 | – | – | – | – |
| r3 | 8 | 1 | 8 = 8 | – | – | – | – |
| r4 | 5 | 1 | 5 = 5 | – | – | – | – |
| r5 | 9 | 2 | 3+6 = 9 | – | – | – | – |
| r6 | 14 | 2 | 9+5 = 14 | – | – | – | – |
| r7 | 11 | 2 | 4+7 = 11 | 16 | 3 | 5 = 5 | 16 |
| r8 | 19 | 3 | 7+3+9 = 19 | – | – | – | – |
| r9 | 16 | 3 | 2+8+6 = 16 | – | – | – | – |

**下边（bottom，c1..c9，向上）**

| 线 | 主提示 | k1 | 首段数字（和） | 第二提示 | k2 | 第二段数字（和） | 累计和 |
|---|---|---|---|---|---|---|---|
| c1 | 10 | 2 | 4+6 = 10 | 25 | 6 | 1+2+9+3 = 15 | 25 |
| c2 | 9 | 3 | 1+5+3 = 9 | – | – | – | – |
| c3 | 26 | 4 | 9+2+8+7 = 26 | – | – | – | – |
| c4 | 17 | 3 | 7+1+9 = 17 | – | – | – | – |
| c5 | 11 | 3 | 5+4+2 = 11 | – | – | – | – |
| c6 | 17 | 3 | 3+8+6 = 17 | – | – | – | – |
| c7 | 25 | 5 | 6+9+5+4+1 = 25 | – | – | – | – |
| c8 | 11 | 2 | 8+3 = 11 | – | – | – | – |
| c9 | 9 | 2 | 2+7 = 9 | – | – | – | – |

**左边（left，r1..r9，向右）**

| 线 | 主提示 | k1 | 首段数字（和） | 第二提示 | k2 | 第二段数字（和） | 累计和 |
|---|---|---|---|---|---|---|---|
| r1 | 11 | 2 | 5+6 = 11 | – | – | – | – |
| r2 | 23 | 5 | 8+9+1+2+3 = 23 | – | – | – | – |
| r3 | 11 | 2 | 7+4 = 11 | – | – | – | – |
| r4 | 14 | 3 | 3+7+4 = 14 | – | – | – | – |
| r5 | 9 | 1 | 9 = 9 | – | – | – | – |
| r6 | 10 | 2 | 2+8 = 10 | 17 | 3 | 7 = 7 | 17 |
| r7 | 1 | 1 | 1 = 1 | – | – | – | – |
| r8 | 13 | 3 | 6+5+2 = 13 | – | – | – | – |
| r9 | 14 | 3 | 4+1+9 = 14 | – | – | – | – |

k1 汇总（0-based 侧序，对应 c1..c9 / r1..r9）：top `[3,3,1,1,1,3,3,2,4]`，right `[3,3,1,1,2,2,2,3,3]`，bottom `[2,3,4,3,3,3,5,2,2]`，left `[2,5,2,3,1,2,1,3,3]`。

### 2.2 机器约束（作为规则，不依赖已知解）

**主提示**（对每条线，`v0..v8` 为从边到内的格，`R_i` 为区域变量，`X_i` 为数字变量）：

```
为每个 k=1..8 引入布尔 b_k：
  b_k -> (R_0 = R_1 = ... = R_{k-1}) 且 (R_{k-1} != R_k)
约束：
  OR_{k=1..8} ( b_k  AND  X_0 + ... + X_{k-1} = primary_clue )
```

- 前缀和严格递增，所以至多一个 k 能让和等于提示；该 k 必须恰好是第一道边界的位置。
- 所有 40 个提示均 < 45，因此若整条线同区（无边界）则和必为 45、不可能满足，`OR` 自动排除。已知解下最大首段长为 5（bottom c7=25），均有边界。
- 不需要 biconditional：`b_k` 只在真实边界 k 处能成立，`OR` 又强制某个 `b_k` 成立，故唯一可行 k 就是真实首段长度。

**第二提示**（对 4 条带第二提示的线，复用同一组 `b_k`）：

```
为 k=2..8 引入布尔 d_k：
  d_k -> OR_{j=1..k-1} ( b_j AND R_j = R_{j+1} = ... = R_{k-1} AND R_{k-1} != R_k )
约束：
  OR_{k=2..8} ( d_k AND X_0 + ... + X_{k-1} = second_clue )
```

- `d_k` 表示第二道边界在 k 之后（第二段为 `v_j..v_{k-1}`，j 为第一段长）；前缀和递增同样使可行 k 唯一。
- 这直接编码“累计到第二道边界”。若用 `X_j+...+X_{k-1} = second_clue` 则变成“只算第二段”，与题面及已知解不符（§1.4）。
- v2 独立编码（`analysis/logic/full_uniqueness_v2.py`）改用整数变量 `K1,K2` 和 `OR_k (K1=k AND ... AND sum=clue)`，语义相同，用于交叉验证。

**自动化核对结果**：

- `analysis/logic/verify.py`：从 `.browser/puzzle-def.json` 的 40 个坐标独立解析出与 `PROTOCOL.md` 一致的数组，验证已知解为拉丁方阵、给定划分 9 区各 9 格 4-连通且 1-9 各一次、40 个提示全部成立。
- `analysis/logic/full_uniqueness.py` / `full_uniqueness_v2.py`：在完整 Z3 模型（不读已知解）中，40 提示约束与区域约束联立后**唯一解**就是已知解 + 给定划分（见 §4）。
- 默认 `rule_engine.py` 始终用“规则 + 提示”建模型；仅 `--oracle` 读取 `.browser/puzzle.json` 做对照。

---

## 3. 区域约束：状态、实现与局限

### 3.1 `solver/state.json` 结构（字段不改名，新增 `eliminated`）

```json
{
  "version": 9,
  "puzzle": "MaEw",
  "values": "003...0010...0",          // 81 位字符串，0=空；当前 r1c3=3, r7c1=1, r7c7=5
  "candidates": {"r5c7": [1,2,3,4], ...}, // 8 格候选显示（step-008）；不参与逻辑约束
  "eliminated": {"r5c7": [5,6,7,8,9], ...}, // 8 格共 32 个格-数字；建模为 X != d
  "same_region": [["r1c1","r1c2"], ...],// 29 对；传递闭包 = 9 组 + G 9 格
  "different_region": [["r1c2","r1c3"], ...], // 14 条（=borders）
  "borders": [["r1c2","r1c3"], ...],   // 14 条；与相邻 different_region 等价
  "regions": {"orange": ["r5c7", "...", "r9c9"]},  // G 的完整 9 格
  "accepted_steps": [1, 2, 3, 4, 5, 6, 7, 8]
}
```

- `values` 统一为 81 位字符串（也接受 9×9 数组读入，写出始终为字符串）。
- `candidates` 是 UI 工作标记，**不进入**逻辑模型；`candidate_mark` 只用局部可行性校验（见 §5.3）。
- `eliminated` 是额外记录的“已排除候选”；进模型作为 `X_cell != d`，并用于候选/覆盖校验。`apply` 的 `candidate_elim` 会写入它。
- `same_region`/`different_region`/`borders` 存**字符串格对**，按行优先排序归一化。`apply` 对 `same_region` 多项 claim 写成链式相邻对 `(c0,c1),(c1,c2),...`，闭包由 DSU 求；例如 step-002 的 9 组 claim 应用后为 27 对，step-004 后为 28 对，step-005 后为 29 对。
- `regions`：一个 label 出现即表示“完整 9 格区域”；该组格与其余格强制不同区。当前已确认 `orange` = G 的 9 格（step-005）：r5c7,r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9；由 `apply` 对 9 格 K 组自动记录（需 9 格、连通、在 merged-same 分量内）。
- `version` 初始 1；每成功 `apply` 一个 step，`version += 1`；`accepted_steps` 追加 step 号。当前 version=9、accepted_steps=[1,2,3,4,5,6,7,8]（step-001..008 均已 apply）。若继续 step-009，应写 `based_on: {"state_version": 9, "accepted_steps": 8}`。

### 3.2 完整 Z3 模型（用于 `--deep` 与未决 claim 的 fallback）

变量与约束（`FullModel`，`solver/rule_engine.py`）：

- `X[r][c] ∈ 1..9`；每行、每列 `Distinct`（拉丁方阵；无 3×3 宫）。
- `R[r][c] ∈ 0..8`；`rank[r][c] ∈ 0..8`。
- 每个区域 k：`PbEq(R==k, 9)`；`PbEq(rank==0 且 R==k, 1)`（唯一根）；对每个 d=1..9：`PbEq(R==k 且 X==d, 1)`（每区 1-9 各一次）。
- 连通性：`rank>0 -> 存在 4-邻格同区且 rank 小 1`。配合唯一 rank=0 根 ⇒ 每个区域 4-连通；反之任一合法连通划分都可赋予 BFS 深度作为 rank，故不丢解。
- 已知完整区域（`state.regions`）：固定其 9 格为 label 索引 0..m-1；其余 81-9m 格只能取 label m..8；未知 label 按“首次出现序”规范化（首个未知格取 m，首次出现新 label k 要求 k-1 已出现），消除未知区域标签的 m! 置换；若 m=0 即 `R[0][0]=0` + 首次出现序 0..8，与原 `solve_regions.py` 的对称破坏一致。
- 状态 facts：`X` 固定 values；`eliminated -> X!=d`；`same_region -> R 相等`；`different_region/borders -> R 不等`；`candidates` 不进模型。
- 40 提示：§2.2 的 `b_k`/`d_k` 编码（`v1`）；v2 验证脚本用 `K1/K2` 整数编码（`analysis/logic/full_uniqueness_v2.py`），两种独立编码结论一致。

### 3.3 局限与性能

- **全模型较贵**：初始状态下 base SAT 约 4–10s，base uniqueness 约 3–70s（取决于编码与 state 约束；v1 屏蔽 UNSAT 约 6–7s，v2 约 68s；`--deep` step-001 约 16s，step-002 约 14s）。默认 `check` 先用局部推理，未决 claim 才走 Z3；每个 claim 有 `--timeout`（默认 60s），超时标 `unproven`，绝不假称 entailed。
- **连通性必不可少**：若去掉“4-连通”，存在其他拉丁方阵 + 9 个“每区 9 格 1-9”的划分同时满足 40 提示（区域不连通）；`analysis/logic/` 与 auditor 的 `solver/audits/no_connectivity_alt_solution.json` 都给出反例。因此本模型固定 4-连通，并且 `--deep`/fallback 的 UNSAT 证明依赖它。反例也说明 `FullModel` 的 UNSAT 并非“提示约束写得过死”。
- **第二提示语义依赖**：模型按 §1.3 的累计解释；若改用“只算第二段”，则已知解本身都不满足第二提示（§1.4），不是本实现的选择问题。
- **已知完整区域限制**：`state.regions` 的 label 必须 9 格、4-连通、两两不交，且不能与 `same_region` 合并出 >9 格/重复数字；`validate-state` 会报错。未知区域数量 m 时，模型搜索空间随 m 增大而变大；标签规范化为首次出现序（这与 `regions` 的 label 名称无逻辑关系，仅模型内部编号）。
- **局部线索分析是部分推理**：只用确定性的小推理（见 §5.2），不做完整的人类式候选传播；benign 的未决交由 Z3。`validate-state` 默认仅做局部检查；要验证“局部一致但全局 UNSAT”的状态（如 r7c1=1,r7c2=2）须加 `--deep`（实测 3.4s 得 unsat）。
- **默认不依赖分析/答案**：`rule_engine.py` 不读 `analysis/`，不读 `.browser/`（除 `--oracle` 的 `puzzle.json`）；40 提示数组作为题面常量内嵌。已知解/划分只在 `--oracle` 对照块出现。

---

## 4. 独立复核：唯一性结论（多层）

以下来自 `analysis/logic/` 的独立脚本 + `solver/audits/` 的独立审计；它们**不作为** rule engine 默认前提，只作为规则正确性的证据。

### 4.1 固定已知解：区域划分唯一

`analysis/logic/partition_uniqueness.py`（精确覆盖，不依赖 `solve_regions.py`，也不依赖 Z3）：

1. 由固定解 + 40 提示的前缀和，推出每条线 k1（36 个主提示）与 k2（4 个第二提示）。
2. 转为等式/不等式约束：首段（及第二段）内格同区；边界两侧异区。
3. 等式图给出 **30 个分量**；其中 4 个分量大小恰为 9（A、C、G、H），因区域大小=9，它们**必为完整区域**；且各自数字恰为 1-9。
4. 剩余 26 个分量、45 格。枚举所有“9 格、由整分量组成、数字 1-9 各一次、4-连通、不含不等约束内部对”的候选区域，共 **10 个**（B、B'、D、D'、E、F、F'、F''、F'''、I；其中 E、I 各只有唯一候选覆盖其某些格）。
5. 精确覆盖 45 格：唯一解 `{B, D, E, F, I}`（具体：B 是唯一覆盖 (1,3)/(1,4) 的候选；B 强制后排除 B' 及含 (4,4) 的 F'''；E、I 强制后排除与 E 重叠的 F'、F''；F 强制后排除含 (5,3) 的 D'；余下 D）。合并 A,C,G,H 即得给定划分。

> 结论：固定已知解时，9 个 4-连通 9 格区域且每区 1-9 的划分**唯一**。与 `analysis/solve_regions.py`、auditor 的 `audit_verify.py`（独立 Z3 编码）一致；未发现多解。

### 4.2 固定给定划分：数字解唯一

`analysis/logic/fixed_region_digits.py`：固定划分，Z3 只解 81 个数字（行/列/区域 all-different + 36 主提示和 + 4 第二段和）。枚举（上限 2 解）得 **1 解 = 已知解**，耗时 0.177s。

### 4.3 拉丁方阵、区域、提示均未知：整题唯一

- 模型：§3.2 的完整规则 + 40 提示；**不输入已知解/划分**。
- v1（`analysis/logic/full_uniqueness.py`，rank 连通 + `b_k/d_k`）：
  - 无屏蔽：sat，找出的正是已知解 + 给定划分，约 6.6s；
  - 屏蔽已知 (X,R)：**UNSAT**，约 6.4–7.1s（入口 `solver/rule_engine.py check step-001 --deep` 也给出 base_unique=true）。
- v2（`analysis/logic/full_uniqueness_v2.py`，整数 K1/K2 + 单流连通 + 成对区域数字约束，独立重写）：
  - 无屏蔽：sat，找到已知解，72.7s；
  - 屏蔽已知 (X,R)：**UNSAT**，68.1s（耗时对负载敏感；auditor 同环境复跑约 78.8s）。
- auditor 的独立全模型（`solver/audits/audit_full.py`）结果：`B_grid_unique_connected=true`、`D_full_unique_connected=true`、`C_grid_unique_no_connectivity=false`。
- **结论**：在形式化规则（拉丁方阵、9 个 4-连通 9 格区域各 1-9、40 提示、第二提示累计语义）下，整题（数字 + 区域划分）**唯一**；唯一解即已知解 + 给定划分。此结论由两套独立 Z3 编码 + 精确覆盖/固定划分验证交叉支持。
- **去掉连通性则不再唯一**：`no_connectivity` 的反例同时满足拉丁、9 区每区 9 格 1-9、40 提示；故题面“连通”不可省略（也与规则弹窗/描述一致）。
- **“已知解”在推理中的角色**：
  - 默认 rule engine 求解/证明中**不使用**已知解；`check step-001..008` 的 claim 全部由规则+当前 state 的模型/局部证明得出（step-001/006/007 纯局部；step-002/003/004/005/008 的 logical claim 为 Z3 `state∧¬claim` UNSAT；step-008 candidate_mark 为 local UI 检查）。
  - 已知解仅用于：(a) `--oracle` 对照；(b) §4.1/4.2 的“固定解/固定划分”唯一性验证（明确标注为 oracle/后验）；(c) 与 `PROTOCOL.md` 中已知解核对。
  - 若有人只用已知解去“验证”区域划分，会漏掉“无解/多解”问题；本报告用 §4.3 的规则-only 模型补上了这一点。

### 4.4 剩余不确定性/边界

- 唯一性结论依赖规则形式化：第二提示=累计到第二道边界；区域=4-连通；数字/行/列 1-9（无宫）；不引入额外规则。若换解释，结论需重算；§1.4 已表明“只算第二段”既不合题面也不合已知解。
- 全模型 UNSAT 依赖 Z3 正确性；我们以两套独立编码（v1/v2）+ auditor 独立模型交叉验证降低编码错误风险。局部证明（如 step-001）另有独立数学论证。
- 若要求“只凭人手逐步推演”耗时较长；rule engine 的定位是机器验证/判定，不生成人类可读的完整分步证明（step-001 的局部证明是例外，可读）。

---

## 5. entailment 方法

### 5.1 状态与输出语义

`check` 输出顶层：`ok`、`entailed`、`violations`、`warnings`、`claims`、`ui_ops`、`state`、`advances`、`based_on`、`mode`、`applicable`（`--oracle` 时另有独立 `oracle`）。

每个 `claim` 的 `status`：

| status | 含义 | 判定 |
|---|---|---|
| `entailed` | 当前 state 下必真 | `state ∧ ¬claim` UNSAT（局部证明或 Z3） |
| `contradiction` | 当前 state 下必假 | `state ∧ claim` UNSAT |
| `consistent` | 与 state 相容但未被蕴含 | 两者均 SAT；输出 `counterexample`（¬claim 模型） |
| `unproven` | 未能判定（超时/未启用 Z3/模型未知） | 不冒充 entailed |

- `entailed`（顶层）= 所有逻辑 claim（非 `candidate_mark`）均 `entailed`，且没有 contradiction/unproven，且 candidate_mark 均 consistent；若步骤只有 candidate_mark，则 `entailed=false`（UI 工作标记不是逻辑必然）。
- `ok` = 无 `violations`、UI 校验通过、state 有效、有 claims；**不要求** `entailed`，也**不要求** `based_on` 一致或 `advances`（例如 candidate-mark-only 步骤可 `ok=true, entailed=false`；过期 step-001 对 v2 再 check 可 `ok=true, entailed=true` 但 `based_on.ok=false, advances=false`）。**因此 `ok` 不是“可应用”的充分条件**（R-4/R-5）。
- `applicable`（R-4/R-5 新增）= `ok && entailed && based_on.ok && advances`。这是“可作为 apply 候选”的必要条件；`apply` 实际还额外要求：(a) 审计 `verdict=="accept"`（或 `--audit`/`--force`）；(b) 当前 state 的完整模型 base 一致性为 sat（R-3，`--force` 也不绕过）；(c) `based_on` 与当前 state 一致、`advances=true`（这两项可被 `--force` 覆盖，audit 也可被覆盖；全局一致性不可）。
- `candidate_mark` 不参与逻辑 entailment；其状态为 `consistent`（局部可行）或 `contradiction`（含局部不可能值）；永不输出 `entailed`。
- `based_on` 不匹配：`check` 记 `warnings`、`based_on.ok=false`，不阻断判定；`apply` 拒绝（除非 `--force`）。
- 重复/无新增：`advances.advances=false` 时给 warning（`ok/entailed` 仍可能为 true，但 `applicable=false`，`apply` 拒绝除非 `--force`）。
- **可应用流水线**：`check ok && entailed && based_on.ok && advances` → auditor accept → `apply`（内部再做当前 state 全局 base sat 检查 + 重新 check）→ 更新 state/version。`validate-state --deep` 可作为额外预检。

### 5.2 局部推理（默认快路径；sound，不循环）

`check` 先做结构校验 + 局部推理；能决定的 claim 不启动 Z3。

状态局部结构：

- 由 `same_region` + `regions` 构造 DSU 强制同区分量；`comp_size`、分量内固定数字集合、已知完整区域标记（完整区域分量与任何其他分量必不同区）。
- 分量间强制不同区（`forced_different`）的充分条件：一方是已知完整区域；两分量共享同一固定数字；存在状态不同的对；两分量大小和 >9；大小和 =9 且并集不连通。
- 局部候选 `local_candidates(cell)`：从 1..9 去掉 `eliminated`、同行/同列固定数字（含局部 clue 强制值）、同强制同区分量的固定数字；固定格则候选为单值。
- 局部线索推理（`_clue_analysis`）：
  - 强制同区前缀长度 s（沿边向内连续同组分量）。
  - **clue=1/2**：由于行/列数字互异，两格和 ≥1+2=3；故首段只能 1 格，`v0=clue` 且首边界在 `v0|v1`。这是 step-001 的全部依据（与状态无关的题面定理）。
  - 前缀 s 已全固定：和 = clue 且 s<9 ⇒ 边界在 s-1|s；和 < clue 且该边已强制不同 ⇒ 矛盾；和 < clue 且边未知（本实现不强行外推同区，仅交由 Z3）。
  - 前缀 s 最小可能和 = clue（s<9，固定值 + 最小未用数字）⇒ 边界在 s-1|s；若仅一个未知格可推出其值。
  - 已知首段长 k1（由边界或和等式）⇒ 校验/单未知补值/上下界；第二提示在 k1 已知时同理处理第二段（累计和 = clue2；第二段和 = clue2-clue1）。
  - 这些均只产生“必然”的一步结论并记录来源（`forced_values`/`forced_borders`）；若与状态冲突则 state 报错。
- 例（step-005 后）：G 的 9 格被 K 记录为完整区域 `regions.orange`。右 r7 主提示 11、第二提示 16：从右看 r7c9,r7c8 同属 E（首段 2 格，边界 r7c8|r7c7），第二段 r7c7 属 G；G 完整后 r7c7 是单格第二段（r7c7|r7c6 为边界，r7c6 属 I），故累计 16、第一段 11 ⇒ 第二段 16−11=5 只能由 r7c7=5 提供——v6 的局部线索分析已自动推出 `r7c7=5`（notes/derived），step-007 的 digit 被 local-clue 直接判 entailed（无需 Z3）；v7/v8 均保持。这是“完整区域/边界已知 → 第二提示局部可算”的例子。
- 局部 claim 判定：
  - `digit`：已固定/被 clue 强制 → entailed 或 contradiction；不在局部候选 → contradiction；局部候选仅剩该值 → entailed；否则 unresolved。
  - `border`：非邻接 → contradiction；同分量 → contradiction；`forced_borders` 或 `forced_different` → entailed；否则 unresolved。
  - `same_region`：同分量 → entailed；任一对强制不同 / 合并后 >9 格 / 合并后 9 格不连通 → contradiction；否则 unresolved（注意：合并分量大小和=9 本身**不足以**强制同区，因为两个分量仍可能分别属于两个区域——故不据此判 entailed）。
  - `different_region`：任一对同分量 → contradiction；所有对强制不同 → entailed；否则 unresolved。
  - `candidate_elim`：格已固定/强制 v：v 在列 → contradiction，否则 entailed；否则若所有列出的数字都不在局部候选 → entailed；否则 unresolved（交由 Z3 做完整蕴含）。
  - `candidate_mark`：局部可行（含 `eliminated`/同行列/同区固定数字）→ consistent；否则 contradiction；不查全局唯一解（见 §5.3）。
- 局部候选/状态校验：行/列固定值重复；同分量重复数字；`same_region` 与 `different_region/borders` 冲突；区域大小/连通/数字；`candidates` 含局部不可能值；`eliminated` 与固定值冲突；空局部候选等 → `validate-state` errors。

### 5.3 candidate_mark 的边界（重要约定）

- `candidate_mark` 是 **UI 工作标记**，不是逻辑断言；因此其“可能”按**当前状态局部约束**判断（未固定、未被 `eliminated`、同行列/同区无该固定数字），**不**按“整题唯一解”判断。否则在唯一解题中任何多候选标记都会因“全局只有真值可能”被拒，违背 protocol 的 `candidate_mark` 用途（`C r1c1=123` 示例）。
- “不能把已被排除的值标回来”落实为：不能标 `state.eliminated` 的值、不能标与固定值/同行列/同区固定数字冲突的值、不能与 `candidate_elim` 已排除值冲突；`apply` 会维护 `eliminated` 与 `candidates`。
- `candidate_elim` 则按**完整逻辑蕴含**检查（默认局部不可行即 entailed；否则 Z3 证明 state∧∨(x=d) UNSAT）；因为 protocol 要求“这些候选在该格逻辑上不可能（必须被蕴含）”。
- `--deep` 目前不对 candidate_mark 追加强制全局约束；其 status 仍 consistent/contradiction。若未来需要，可加“全局 possible digits”信息字段而不改变 UI 语义。

### 5.4 Z3 fallback / `--deep` 流程

当存在非 candidate_mark 的 unresolved claim，或 `--deep`：

1. 构建 `FullModel`（§3.2）；先 `base = state` 检查：base sat/unsat/unknown。
   - base unsat ⇒ state 不一致：`state.consistency="unsat"`、`state.ok=false`、violation；未决 claims 记 `unproven`（不把矛盾状态下的空真当 entailed）；不继续判 claim。
   - base unknown ⇒ 记录 warning；未决 claims 可能 remain unproven。
2. 对每个待判 claim（默认 unresolved；`--deep` 时全部逻辑 claim）：
   - `state ∧ ¬P` UNSAT ⇒ **entailed**（`proof_method="z3"`）；
   - 否则 `state ∧ P` UNSAT ⇒ **contradiction**（附 counterexample = 满足 state 且 ¬P 的模型；若存在）；
   - 两者 SAT ⇒ **consistent**（附 counterexample (`¬P` 模型) 与 witness (`P` 模型)）；
   - 任一 unknown ⇒ 尝试 unique-base fallback。
3. unique-base fallback：若 `state` 存在已知满足模型 M，检查 `state ∧ (X,R)≠M` 是否 UNSAT。若 UNSAT（唯一模型），直接在 M 上评估 claim：
   - P 在 M 真 ⇒ entailed（`proof_method="z3-unique-base"`）；P 假 ⇒ contradiction（附 M 作为反例）。
   - 这避免了为每条 claim 重复做全局唯一性证明；`--deep` 会显式输出 `base_unique`。
4. `--deep` 额外：对全部逻辑 claim 做 Z3 判定，并与局部状态对比；若局部与 Z3 结论不一致，记 `unproven` + violation（保守；实测未出现）。`state.consistency="sat"`，`state.deep` 含 `base_status/base_unique/base_time_s/unique_time_s/claims`。
5. 反例/witness 模型输出为 `{"values":"81 位","regions":["ABCDEFGHI 9 行"]}`；区域标签是模型内部规范化编号（已知完整区域按 label 排序映射到 0..m-1，未知区域按首次出现序），仅表示划分关系。

`--no-z3` 或 z3 不可用：未决 claim → `unproven`（不冒充）；局部已决 claim 仍给结论。

### 5.5 oracle 隔离

- `--oracle` 仅用于 `check`（当前实现）：在正常判定完成后，读取 `.browser/puzzle.json` 的 `solution` 与 `analysis` 推导的给定划分，逐 claim 输出 `oracle_truth`、`detail`、`solver_status_consistent_with_oracle`；与 solver 冲突时只写 `oracle.warnings`。
- 默认模式：代码路径从不读取 `PUZZLE_JSON`；`oracle` 字段不存在。auditor 的 Q13/Q15 已验证：把 engine 复制到没有 `.browser/puzzle.json` 的目录，默认 check 结论不变、`--oracle` 的 oracle 块报 `oracle data unavailable` 但 `ok/entailed/status` 不变；正常 `--oracle` 与不带 oracle 的 `(ok,entailed,claims status)` 完全一致。
- `--oracle` 不参与 `apply`（`apply` 调 `check_step(..., oracle=False)`）；也不被 `validate-state` / `apply` 使用。
- `--oracle` 的划分来源标注为 lead 的 analysis（`analysis/solve_regions.py`）；它只作 sanity，不用于默认模型或 `stage` 逻辑。

### 5.6 实测（当前环境：Python 3.15，z3 `get_version_string()=5.3.1`，macOS）

| 测试 | 命令/条件 | 结果 |
|---|---|---|
| 初始 state 校验 | `init` 后 `validate-state`（state v1 全空） | ok=true, errors=[]；局部线索已推出 r7c1=1、border r7c1\|r7c2（notes） |
| step-001 默认 | `check solver/steps/step-001.json`（对 v1） | ok=true, entailed=true；两 claim 均 entailed（local-clue）；<1s |
| step-001 deep | `check step-001 --deep`（对 v1） | ok/entailed=true；base sat、base_unique=true；约 15.8s（base 9.42s + unique 4.94s） |
| step-001 oracle | `--oracle`（对 v1） | oracle_truth 均 true；与 solver 一致；不改 status |
| step-001 apply | `apply step-001`（audit accept） | state v2, accepted=[1], values r7c1=1, border/diff r7c1\|r7c2 |
| step-002 默认 | `check step-002`（对 v2） | ok=true, entailed=true；9/9 same_region entailed（Z3）；约 6.3s；ui_ops ok |
| step-002 deep | `check step-002 --deep`（对 v2） | ok/entailed=true；base sat、base_unique=true；约 13.9s（base 4.94s + unique 2.93s） |
| step-002 apply | `apply step-002`（audit accept，sha256 核对） | state v3, accepted=[1,2], 27 same_region 对, border 保持；`validate-state` ok |
| step-003 默认 | `check step-003`（对 v3） | ok=true, entailed=true；3/3 entailed（Z3）；约 5.8s；ui_ops ok（F + 两条 B） |
| step-003 apply | `apply step-003`（audit accept，sha256 核对） | state v4, accepted=[1,2,3], r1c3=3, 3 borders；`validate-state` ok |
| step-004 默认 | `check step-004`（对 v4） | ok=true, entailed=true；1/1 same_region entailed（Z3，A 组扩为 8 格含 r2c4）；约 5.7s；K blue=... 覆盖通过 |
| step-004 apply | `apply step-004`（audit accept，sha256 核对） | state v5, accepted=[1,2,3,4], same_region 28 对（A 组 8 格闭包）；`validate-state` ok |
| step-005 默认 | `check step-005`（对 v5） | ok=true, entailed=true, applicable=true；1/1 same_region entailed（Z3，G 9 格）；约 5.6s；K orange=9 格通过 |
| step-005 apply | `apply step-005`（audit accept，sha256 核对；R-3 生效） | state v6, accepted=[1,2,3,4,5], regions.orange=G 9 格, same_region 29 对；base sat（空闲 5.8s/并发 25.6s）；`validate-state` ok |
| step-006 默认 | `check step-006`（对 v6） | ok=true, entailed=true, applicable=true；11/11 border **local-region** entailed；CPU<1s；B 11 条覆盖通过 |
| step-006 apply | `apply step-006`（audit accept，sha256 核对） | state v7, accepted=[1..6], borders/different 14；base sat；`validate-state` ok |
| step-007 默认 | `check step-007`（对 v7） | ok=true, entailed=true, applicable=true；1/1 digit **local-clue** entailed（r7c7=5）；0.02s |
| step-007 apply | `apply step-007`（audit accept，sha256 核对） | state v8, accepted=[1..7], values r7c7=5；base sat 3.86s；`validate-state` ok |
| step-008 默认 | `check step-008`（对 v8） | ok=true, entailed=true, applicable=true；8 candidate_elim Z3 entailed + 8 candidate_mark consistent；约 5.1s（另一轮 2.6s）；C ops 覆盖通过 |
| step-008 apply | `apply step-008`（audit accept，sha256 核对） | state v9, accepted=[1..8], candidates 8 格, eliminated 8 格/32 格-数字；base sat 4.98s；`validate-state` ok |
| **最终汇总（v9）** | `validate-state --deep`；step-001(v1)..008(v8) 各 `check` | validate-deep ok=true, deep sat 11.09s；8 步全部 ok=true、entailed=true、applicable=true、ui_ops ok、violations=[]；step-001 0.0s、step-002 7.98s、step-003 6.54s、step-004 6.39s、step-005 6.74s、step-006 0.0s、step-007 0.0s、step-008 2.61s |
| 真值非局部 digit | `r1c1=5`（v2） | entailed（Z3 state∧¬claim UNSAT），约 5.5s |
| 假值 digit | `r1c1=4`（v2） | contradiction（附反例模型），约 5.1s |
| 真值非局部 same_region | `r1c1,r1c2` | entailed（Z3），约 4.8s；K A=r1c1,r1c2 覆盖通过 |
| 真值非局部 border | `r7c1|r8c1`（v2） | entailed（Z3），约 7.3s |
| 假 border | `r7c2|r7c3`（v2） | contradiction（Z3），约 7.9s |
| candidate_mark | `r1c1=23`，C r1c1=23 | consistent（UI-only）；ok=true, entailed=false（若只有该 claim） |
| candidate_elim 局部 | `r7c1=[2,3,4]`，C r7c1=1 | entailed（格被 clue 强制 1）；ok=true |
| 局部/全局一致校验 | `validate-state` on V10（r7c1=1,r7c2=2） | 局部 ok=true；`--deep` 3.4s 得 unsat → ok=false |
| 全解 state | 已知解+9 区域 | 局部 ok=true；`--deep` sat 0.8s |
| R-3 反例测试 | `apply --state v10 --dry-run --force`（v10 局部 ok 但全局 UNSAT） | 拒绝：`current state is not globally consistent (full model status='unsat')`；base 4.57s |

auditor 的 `solver/audits/audit_rule_engine_probes.py` 在 2026-12-19 12:05 的跑批（最新结果见 `solver/audits/rule_engine_probe_results.json`，共 38 个 probe）中，Q1–Q18、V1–V10、S1–S7 的断言均符合其预期：

- Q8（仅 candidate_mark 的步骤）：`ok=true, entailed=false, claim.status=consistent`；这是“ok 与 entailed 解耦”的结果，仍不把 UI 标记当逻辑必然。
- K 颜色白名单（见 §6.2）：旧 step-002 的 `C2/B2/E1/E2/L1/I1/I2*/D1/D2` 标签会被拒；当前 step-002 的合法颜色通过。auditor S6 的 `K a=r1c1 b=r1c3` 以“单字母兼容”只给 warning、仍 `ui_ops.ok=true`；Q6 的 `K X=...` 因已知异区对仍报错。
- S7 颜色别名（按 lead/audit R-2 已升级为 error）：`A` 与 `blue` 是同一调色板索引 0。若同一步用两个别名把**不同的已证同区组**涂成同一实际颜色，现在 `ui_ops` 直接报 error（`K: different same-region groups use the same actual palette colour 'blue' via labels ['A', 'blue']; UI would paint them identically`），`ok=false`；`different_region` 的 K 覆盖判断也按**调色板索引**比较。S7 在 12:05 旧跑批中是 `ok=true + warning`；R-2 后应改为 `ui_ops.ok=false/ok=false`（auditor 若重跑 S7 请按新预期）。同一实际颜色的多个别名若只覆盖同一同区组则仅 warning。

---

## 6. UI ops 规范与校验

语法以 `sudoku-coach` SKILL 为准；`solver` 内 claim 坐标统一 `r1c1`..`r9c9`，UI 同时接受短写 `a1`..`i9`（a=第 1 列，1=第 1 行）。每个 op 为 `{"cmd":"F|C|K|B","script":"..."}`；script 可含多个空格分隔的 token（多赋值/多边界/多颜色）。规则机输出 `ui_ops.normalized` 供 lead 执行参考，原始 `ui_ops` 仍可直接交给 `sudoku.mjs`。

### 6.1 命令

| cmd | 语法（cell 可 `rNcM` 或 `a1`..`i9`） | 语义 |
|---|---|---|
| `F` | `F r7c1=1`；`F r1c1=0`（或 `=`）清；`F <81 字符 grid>` 或 `F <9 行用 / 连接>`；多 token 空格分隔 | 填数/清数；整盘 grid 只对当前值不同者生效（SKILL 幂等） |
| `C` | `C r1c1=123`；`C r1c1=` 清；多 token | 设置该格候选为恰好这些数字（或清空） |
| `K` | `K blue=r1c1,r1c2`；`K A=r1c1,r1c2`；`K r1c1=red`（transposed）；`K none=r1c1`；`K <81 字符区域图>`（A..I，`.`/`0` 清） | 设单色（exact），`none` 清色；颜色白名单见下 |
| `B` | `B r7c1|r7c2 ...`；`B <81 字符区域图>`（9 行 `/`）；`B clear` | 画边界线；区域图会对所有相邻异区格画线；`clear` 清全部 |

K 合法颜色：`blue purple magenta green grey red lime yellow orange white` 或 `A..I`（=区域色 1..9）或 `none`。调色板顺序为 `blue, purple, magenta, green, grey, red, lime, yellow, orange, white`；`A..I` 分别是前 9 色的别名（`A=blue, B=purple, C=magenta, D=green, E=grey, F=red, G=lime, H=yellow, I=orange`）。`C2/B2/E1/E2/L1/I1/I2a/I2b/I2c/D1/D2` 等**非法**（rule engine 报 `illegal color label`）。单字母颜色（如 auditor probe 的 `a`/`b`/`X`）按兼容处理：只给 warning，不算 error；但 K 组本身的同区/异区一致性仍会校验（如 `K X=r7c1,r7c2` 因 border claim 判错）。若同一步出现多个**不同字符串但同调色板索引**的颜色标签（如 `A` 与 `blue`），且它们覆盖不同的已证同区组，则 **error**（R-2；`different same-region groups use the same actual palette colour`）；若只覆盖同一同区组，给 warning（冗余别名）。`different_region` 覆盖校验按调色板索引比较。`K <map>` 的字符合法集：`A..I`/`a..i` 与 `.`/`0`。`B <map>` 同理，仅对相邻异标签格加边。

### 6.2 `ui_ops` 校验/覆盖规则（与 claims 的一致性）

- **F**
  - token 语法；cell 合法；digit 0..9；多 token 可合并。
  - 每个 `digit` claim 必须有 F op 且值相同（缺失/不同 → error）。
  - F 设置非零值必须被 digit claim 或 state 固定值（或局部 clue 强制值）支持；否则 error。F 清 0 不能清固定/claim 的格；否则 error。
- **C**
  - token 语法；digits 1..9 无重复；`=` 空表示清空。
  - 每个 `candidate_mark` claim 必须有 C op 且 digits 集合相等（缺失/不等 → error）。
  - 参与校验的 C 值必须是局部可行值（不能含局部不可能/已排除/与固定值冲突的数字）；否则 error。
  - `candidate_elim`：若状态已有该格 `candidates`，必须有 C op 更新且不得包含被排除数字（否则 error）；若尚无候选显示，可无 C op（warning）；若有 C op 则不包含被排除数字。
- **K**
  - 颜色合法（见上）；同一格在一组 op 内不能同时归两个颜色；颜色组内格必须在“state 同区闭包 + 本步 same_region claims”的同一分量里（不能把未证同区的格涂成同色）；颜色组不能包含已知不同区/border 的对；同一分量不能被涂成不同颜色。
  - **R-2 调色板别名**：`A..I` 与 `blue..orange` 是同一实际颜色的两种写法（共 10 个实际色）。同一实际调色板索引不得用于**两个不同的已证同区组**（否则 UI 会把它们画成同色，误暗示同区）→ error；同一实际颜色的多个别名若只覆盖同一个同区组 → warning。
  - 每个 `same_region` claim 的 cells 必须被**某个非-none 颜色组**完整包含（否则 error）；`K none=...` 仅清色，不覆盖 same_region。
- **B**
  - 每条边 token 必须两格相邻；非相邻 → parse error；`B <map>` 生成所有相邻异标签边。
  - 每条 B 边必须被 state 已有 border/different、本步 border/adjacent different_region claim、或局部规则强制边界（`forced_borders`/`forced_different`）支持；否则 error（如 Q4 的额外 `r5c1|r5c2`）。
  - 每个 `border` claim 必须有 B op；adjacent 的 `different_region` claim 也必须有 B op；非相邻 `different_region` 需两格被涂不同颜色（否则 error）。`B clear` 语法接受但当前 step 校验不建模（warning）。
- **其他**
  - 空 `ui_ops`：若 claims 需要可视化，覆盖校验会报缺失。
  - `ui_ops.normalized` 输出规范化后的 ops（F/C/K/B）；对简单 cell/edge 形式与原始等价；map 形式可能在 normalized 中保留/按解析结果输出（仅供 lead 参考）。

### 6.3 示例

```json
"claims": [
  {"kind": "digit", "cell": "r7c1", "value": 1},
  {"kind": "border", "cells": ["r7c1", "r7c2"]}
],
"ui_ops": [
  {"cmd": "F", "script": "r7c1=1"},
  {"cmd": "B", "script": "r7c1|r7c2"}
]
```

合法且通过：step-001、step-002（9 组 same_region 各配一个 `K <合法颜色>=cells`；9 个颜色互不重复覆盖）。

非法示例（应被 `ui_ops.ok=false` 拦下）：
- `F r7c1=2` 与 claim `r7c1=1` 冲突；
- `B r7c1|r7c2 r5c1|r5c2` 中第二条无依据；
- `K X=r7c1,r7c2` 与 border 冲突（且把未证同区/异区对涂同色）；
- `K C2=r1c1,r1c2` 非法颜色名；
- 缺 F/B/K/C 覆盖。

---

## 7. 网站实际校验 vs 题目规则（坑）

证据：
- `.browser/puzzle-def.json`：`gridSize=9`、`regions=[]`，`givenConstraints` 只有一个 `cosmeticText`（40 个文本片段）；没有区域定义，也没有 sum/边界/region 约束类型。
- `.browser/shots/initial.png`：规则弹窗“基础规则”只有一项“拉丁方阵”；描述文本给出区域与两套外圈数字含义；预览图里外圈数字只是文本，无区域线。
- `.browser/puzzle.json`：`custom_constraints=true`，`solution` 字段给出内置解，`description` 为上述英文描述。
- 已知解在左上 3×3 出现重复 6，故不是标准数独（无宫）；网站规则确实只是拉丁方阵。

因此：

1. **网站端能校验/提示的部分**：行、列 1-9（拉丁方阵）；以及可能把提交盘面与 `solution` 比对。它**没有** 9 个区域的数据，也不解释 40 个外圈数字，无法校验区域划分、边界、每区 1-9、和值约束。
2. **解题者必须满足的规则**：拉丁方阵 + 9 个 4-连通 9 格区域（每区 1-9 各一次）+ 40 提示（主/第二累计语义）；区域划分本身是隐藏结构，需要自己求出来。
3. **坑**：
   - 只填一个拉丁方阵（哪怕不是内置解）可能被网站判“完成/正确”，但完全不是混沌数独的解；外圈数字和隐藏区域网站不检查。
   - 只把内置解抄进盘面也不等于完成逻辑题：区域划分仍需确定；网站不会验证。
   - `candidates`/`K`/`B` 在网站 UI 层只是显示/装饰（颜色、边界线可自由画），不参与网站校验；必须由 `rule_engine` 独立校验。
   - 不要用 3×3 宫规则；不要以为第二提示只算第二段；不要把“相邻格所在区域在该行的所有格”都算进第一段（见 §1.2 的 C 重现例子）。
   - 若仅按“不矛盾”验收推演步骤，会把 `consistent` 当 `entailed`；本引擎对逻辑 claim 必须 `state ∧ ¬claim` UNSAT 才标 entailed，`consistent` 附反例模型，`unproven` 不冒充。

---

## 8. 文件、CLI 与复现

### 8.1 交付文件

- `solver/rule_engine.py`：规则机（本文件）；默认不读 API 解。
- `solver/state.json`：当前 **version=9**、accepted_steps=[1,2,3,4,5,6,7,8]（values: r1c3=3, r7c1=1, r7c7=5；borders/different_region 14 条；same_region 29 对；regions={"orange": G 的 9 格}；candidates 8 格；eliminated 8 格共 32 格-数字）。
- `solver/reports/rule-engine.md`：本报告。
- 参考/草稿（lead 可读）：`analysis/logic/{verify.py,partition_uniqueness.py,fixed_region_digits.py,full_uniqueness.py,full_uniqueness_v2.py}`；`solver/audits/*` 为 auditor 所有。

### 8.2 CLI

```bash
python3 solver/rule_engine.py init [--state PATH] [--force]        # 写初始 state（version=1，values 全空）
python3 solver/rule_engine.py validate-state [--state PATH] [--deep] [--timeout 60]
python3 solver/rule_engine.py check solver/steps/step-00N.json [--state PATH]
        [--deep] [--oracle] [--no-z3] [--timeout 60] [--wait SECONDS]
python3 solver/rule_engine.py apply solver/steps/step-00N.json [--state PATH]
        [--audit PATH] [--dry-run] [--force] [--deep] [--timeout 60]
```

- stdout 为单个 JSON；exit code 0 表示 `ok=true`，1 表示 `ok=false`（解析错误同样输出 JSON）。
- `check` 默认：局部决定 + 未决走 Z3；`--deep` 强制所有逻辑 claim 走 Z3 并报告 base 唯一性；`--no-z3` 仅局部；`--oracle` 只追加独立 oracle 块；`--wait` 可选轮询 step 文件。
- `apply` 门（R-3/R-4）：默认自动找 `solver/audits/step-NNN.json`；存在则要求 `verdict=="accept"`，否则要求 `--audit PATH` 或 `--force`；**写盘前强制对当前 state 做完整模型 base 一致性检查**（sat 才继续；unsat/unknown 直接拒绝，`--force` 也不绕过）；`based_on` 必须匹配当前 state、`advances=true`（这两项可被 `--force` 覆盖）；`check` 必须 `ok && entailed`（`--force` 不绕过该判定）；`--dry-run` 只输出新 state 不写盘但同样执行 base 一致性与 check。当前 state 经 step-001..008 八次 apply 得 v9（最终态）。
- 重置到初始：`python3 solver/rule_engine.py init --force`（会清空已接受步骤/进度；非必要不要用）。

### 8.3 复现命令

```bash
python3 solver/rule_engine.py validate-state
python3 solver/rule_engine.py check solver/steps/step-001.json --state solver/audits/probe_states/state_v1.json
python3 solver/rule_engine.py check solver/steps/step-001.json --state solver/audits/probe_states/state_v1.json --deep
python3 solver/rule_engine.py check solver/steps/step-002.json --state /tmp/v2state.json   # 或 apply 前 state v2
python3 solver/rule_engine.py check solver/steps/step-002.json --state /tmp/v2state.json --deep
python3 solver/rule_engine.py check solver/steps/step-001.json --state solver/audits/probe_states/state_v1.json --oracle
python3 analysis/logic/verify.py
python3 analysis/logic/partition_uniqueness.py
python3 analysis/logic/fixed_region_digits.py
python3 analysis/logic/full_uniqueness.py 300 --block-region   # 注：analysis 脚本，非 solver 交付
```

> 复跑 step-002..008 的 `--state` 需用 apply 之前的 v2..v8 快照（当前 `solver/state.json` 已是 v9；可分别从 v1 重放或 `--dry-run` 验证）。若继续 step-009 应基于 v9/accepted_steps=8。

---

## 9. 与既有结论的关系/差异

- **与 `analysis/solve_regions.py`**：给定解下区域划分唯一、40 提示成立——独立复核**一致**。我们的精确覆盖证明（§4.1）不依赖该脚本；另外补充了“固定划分数字唯一”“整题唯一”“无连通性不唯一”的验证。
- **与 `PROTOCOL.md`**：坐标/提示数组/描述语义一致；`state.json` 字段保持 `version/puzzle/values/candidates/same_region/different_region/borders/regions/accepted_steps`，新增 `eliminated`（仅扩展）。
- **与原分析任务“规则报告”**：`analysis/logic/` 保留为草稿与独立验证；本报告是 rule-engine 角色的正式交付，包含规则机实现、entailment 边界、UI 规范与当前 state 状态。
- **当前已知事项**：
  - `state.json` 已是 v9（accepted=[1,2,3,4,5,6,7,8]）；若继续 step-009 其 `based_on` 应为 v9/accepted_steps=8；旧 based_on 的步骤 `check` 只给 warning、`apply` 会拒绝（可用 --state 快照复跑）。
  - K 非法颜色（C2/B2 等）现在会被 `ui_ops` 校验拒绝；旧版 14-claim step-002 未 apply（auditor 也未 accept）；当前已 accept 的 9-claim 版已 apply。
  - `--deep` 耗时数秒到数十秒；常规快速验证用默认 `check`（step-001 局部 <1s；step-002 Z3 约 6s）。
  - 全题唯一性依赖规则形式化与 Z3 正确性；如果你（lead）需要，我可以再增加“规则 only 的逐步人类可读证明”或把 `--deep` 结果缓存到报告；当前不缓存。

### 9.1 审计反馈处理（`solver/reports/audit.md`：R-2/R-3/R-4/R-5/D-1/D-2/D-3）

| 项 | 审计意见 | 处理 | 验证 |
|---|---|---|---|
| R-3 | `apply` 未验证当前 state 全局一致，局部一致但全局 UNSAT 时可空真通过 | `cmd_apply` 在 check 前强制对当前 state 跑完整模型 base 一致性（`deep_state_check`）；unsat/unknown 拒绝，`--force` 不绕过；结果写入输出 `base_state_consistency` | 反例 v10（r7c1=1,r7c2=2 局部 ok、全局 UNSAT）：`apply --state v10 --dry-run --force` 返回 `ok=false`、`current state is not globally consistent (full model status='unsat')`；base 4.57s。正常 apply step-005/006/007/008 均先 sat 再写盘 |
| R-2 | `A`/`blue` 同实际调色板只 warning | `validate_ui_ops` 增加：同一实际调色板索引用于两个不同 merged-same 组 → **error**；同一实际颜色的多个别名若只覆盖同一同区组 → warning；`different_region` K 覆盖按调色板索引比较 | S7（K A=r1c1,r1c2 + K blue=r8c4,r9c4）现 `ui_ops.ok=false`、`ok=false`（`different same-region groups use the same actual palette colour 'blue' via labels ['A','blue']`）；旧 12:05 探针的 S7 expected 为 ok=true，按 R-2 已变；step-002/004/005/008 使用的命名色索引互异，不受影响 |
| R-4/R-5 | `ok` 不是可应用充分条件；文档明确 | `check` 新增 `applicable = ok && entailed && based_on.ok && advances` 与 `applicable_requires`；`apply` 额外要求 `advances=true`（`--force` 可越过 audit/based_on/advances，不可越过 base 全局一致性与 check ok&&entailed）；§5.1/§8.2 已写清“可应用流水线” | 过期 step-001 对 v2：ok=true, entailed=true, based_on.ok=false, advances=false, applicable=false；apply 以 based_on 拒绝（Q18）；Q12 仍 ok=true 但 applicable=false。candidate-only：ok=true, entailed=false, applicable=false |
| D-1 | §1.2 r3c7 笔误 | 改为 `r3c7=3`、和变 `8+3=11` | 与行3（7,4,6,5,9,2,3,1,8）、划分 C/E/C 对齐 |
| D-2 | §1.4 三条后缀前缀和数列错误 | 改为 top c6 从 r4c6 `9,16,17,23,31,34`；bottom c1 从 r7c1 `1,3,12,15,22,30,35`；right r7 从 r7c7 `5,11,13,22,30,33,34`；left r6 从 c3 `7,10,16,17,21,26,35`，并修正 r6c3∈H、r6c4..c6∈F | 结论（无 28/25/16；17 在第 4 个）不变 |
| D-3 | 耗时波动（v2 78.8s vs 68.1s 等） | 已在 §4.3 注记耗时对负载敏感；本次多 agent 并发下 apply base 25.6s、空闲 5.8s | 无需修；本报告保留实测区间 |

**终稿验证记录（2026-12-19 12:30 左右）**

- `validate-state --deep`（v9）：`ok=true`, `errors=[]`, `warnings=[]`；deep `status=sat`，11.09s（首次）/16.4s（收尾复跑）（模型即已知解+给定划分；仅用于确认 state 非空真）。
- 终态 `solver/state.json`：version=9, accepted_steps=[1,2,3,4,5,6,7,8]；values 3 个固定（r1c3=3,r7c1=1,r7c7=5）；candidates 8 格；eliminated 8 格共 32 个格-数字；same_region 29 对；different/borders 14 条；regions.orange 9 格。
- step-001..008 复跑（各自 `based_on` 快照）：全部 `ok=true`、`entailed=true`、`applicable=true`、`ui_ops.ok=true`、`violations=[]`；claim 合计 44 条：36 条 logical entailed（local-clue 3、local-region 11、Z3 22）+ 8 条 candidate_mark consistent；0 contradiction、0 unproven。
- 审计 accept 文件：`solver/audits/step-001.json`..`step-008.json` 均 `verdict=accept`（step-008 16/16 checks valid）；apply 时逐一核对 step sha256 与 audit.artifact.sha256 一致。
