# 独立审计报告（logic-auditor）

> 角色：`logic-auditor`（独立审计/反例/交叉验证）。写入范围：`solver/audits/`、`solver/reports/audit.md`。
> 审计对象：`solver/PROTOCOL.md`、`.browser/puzzle-def.json`、`.browser/puzzle.json`、`analysis/solve_regions.py` 与 `analysis/logic/*`、`solver/rule_engine.py`、`solver/state.json`、`solver/steps/step-00N.json`、`solver/reports/rule-engine.md`、`solver/reports/deduction.md`、`.agents/skills/sudoku-coach/`（命令层）。
> 时点：2026-12-19 12:35（Asia/Shanghai）。`solver/state.json` = **version 9 / accepted_steps=[1..8]**（step-001..008 全部 accept+apply；values r1c3=3/r7c1=1/r7c7=5，borders 14 条，same 29 对，`regions.orange`=G 9 格，eliminated 8 格 32 项，candidates 8 格）。step-006/007/008 已按审计 accept 并 apply。`solver/rule_engine.py` 终审 sha256 前缀 `c42801f2…`（12:20 报告已按审计修正）。**本报告 §10/§11 为终审更新，优先于前文对应旧条目。**

## 0. 结论速览

| 对象 | 结论 |
|---|---|
| 规则形式化（40 提示/区域/拉丁/网站校验） | **成立**；提示数组与坐标方向、主提示/第二提示语义均独立复核；第二提示的“累计到第二道边界”是唯一与数据相容的解释 |
| 网站端 | **只校验拉丁方阵**（`regions:[]`、唯一约束 `cosmeticText`、基础规则=拉丁方阵；API 解的 3×3 宫 9 个里 8 个违规）。区域/40 提示不被网站校验，属作者描述规则 |
| `analysis/solve_regions.py` +「已知解固定」层 | **可靠但只在该层**：固定解时区域划分唯一（连通前提）；我独立 Z3 编码、lead 的精确覆盖、固定划分数字唯一均一致。**这是 oracle 层，不能当初始推演前提** |
| 初始状态（不含答案）独立全模型 | 规则+40 提示下（含 4-连通）**整题唯一** (X,R)=(已知解,给定划分)；**去掉连通性则不唯一**（存在另一组成立解，22 格数字不同）；r7c1=1 在无连通时仍被蕴含 |
| step-001 | **accept**：两条 claim 均为局部必然（entailed），非仅 consistent；不用答案/连通/其它提示 |
| step-002（修订版 9 组） | **accept**：9 条 same_region 均为引理闭包分量（entailed）；ui_ops 9 条合法 K 色且互异、全覆盖；未写入的 5 组处理诚实。旧 14 组/14 标签版**未接受**（K 标签不可执行、14 组超 10 色），已由 deduction 修订 |
| step-003 | **accept**：反证 10 步逐行复核成立；缩减前提集（仅 7 条提示 + A 组 + 无连通 + 无答案）Z3 复核 UNSAT |
| step-004 | **accept（已 apply，v5）**：反证 8 步复核成立（计数/分支/隐藏假设均查）；缩减前提集（仅 5 条提示 + A 组 + r1c3∉A + 无连通）Z3 复核 UNSAT；K blue 8 格与 claim 完全一致、无误导 |
| step-005 | **accept（已 apply，v6）**：G0 8 格 + 连通性（显式声明，仅用「z 邻接 G0」）⇒ 第 9 格 r5c7；逐行复核 8 步（5 候选排除、5 条和式含 [z=r5c7]、z([z=r5c7]−1)=0）；不用答案；apply → regions.orange=G 9 格 |
| step-006 | **accept（已 apply，v7）**：G 完整区域 ⇒ 11 条外侧边界；独立重算 G 外邻边恰为这 11 条（不多不少/无重复/端点相邻）；ui B 11 边与 claims 一一对应；rule-engine 11/11 local-region entailed 0.01s |
| step-007 | **accept（待 apply → v8）**：右 r7 主 11+第二 16 + E2 同区 + G 完整 ⇒ 首段 {r7c9,r7c8}（和 11）、第二段 {r7c7}（下一格 r7c6∉G）⇒ r7c7=16−11=5；不用连通（G 完整为已接受事实）/答案；rule-engine local-clue entailed 0.01s；F r7c7=5 一致 |
| `rule_engine.py` | **功能与判定可信**；默认模式不读答案、oracle 完全隔离、局部/Z3 判定与我的独立结论一致。审计提出的 R-1..R-5 已由终版 `c42801f2` 全部落实（见 §10）：R-3 apply 前深检 base（实测全局 UNSAT state 被拒）；R-4 新增 `applicable`（= ok && entailed && based_on.ok && advances）；R-2 同实际色别名用于不同同区组现为 **error**（S7 实测 ok=false）；R-1 非法颜色白名单；R-5 解耦写入文档。未发现新 soundness 问题 |
| `rule-engine.md` | 12:20 版主体准确（与代码/我的独立结果逐项核对）；审计指出 D-1/D-2 三处数值示例**已修正**（r3c7=3→和 11；9/16/17/23/31/34、1/3/12/15/22/30/35、5/11/13/22/30/33/34）；§5.1/§6.1/§9 已记录 applicable/base 深检/alias error；v2 编码耗时 78.8s vs 68.1s 属环境抖动 |
| `deduction.md` | 内容基本与已接受 step 一致；step-002 已更新为 9 组版；step-003/004 证明与审计一致（建议补审计状态/接受状态） |
| 连通性约定 | 题面文字只说 “nine irregular 9 celled regions”，未逐字写 connected；**4-连通是标准流派约定且是唯一解的必要条件**；最终报告必须显式声明（反例见 `../audits/no_connectivity_counterexamples.json`、`../audits/no_connectivity_alt_solution.json`） |

## 1. 独立方法与证据清单（不引用 rule-engine 结论作前提）

复跑脚本（均在 `solver/audits/`；只读 puzzle/protocol 或写 `solver/audits/`）：

| 脚本 | 作用 | 产物 |
|---|---|---|
| `audit_verify.py` | 从 `.browser/puzzle-def.json` 坐标独立解析 40 提示；核对 PROTOCOL 数组；已知解+划分的拉丁/区域/40 提示；第二提示替代解释；**固定解时区域划分唯一性**（独立 Z3，含无连通敏感性） | 标准输出；`no_connectivity_counterexamples.json` 由下脚本生成 |
| `no_connectivity_counterexamples.py` | 枚举无连通划分反例，逐条直接验证 40 提示/区域 | `no_connectivity_counterexamples.json`（12 个反例） |
| `audit_full.py` | **不含答案**的独立全模型：拉丁+9 区(连通可选)+40 提示；检查 `state∧ ¬claim` UNSAT | `audit_full_result.json` |
| `audit_step001.py` | step-001 局部语义 Z3/穷举/ui_ops/推进 | 标准输出 |
| `audit_step002.py` | 从 36 主提示重推 26 条“首段前 k 格同区”、并查集闭包、与 9 条 claim 比较、K 色与 lead 脚本映射 | `audit_step002_output.txt` |
| `audit_step003.py` | step-003 的**缩减前提集** Z3（7 条主提示 + A 组，无连通/无其它组/无答案） | 标准输出 |
| `audit_step004.py` | step-004 的**缩减前提集** Z3（5 条主提示 + A 组 + r1c3∉A，无连通/无其它组/无答案），分支逐条 | 标准输出 |
| `audit_rule_engine_probes.py` | rule-engine 黑盒探针 Q1–Q18、V1–V10、S1–S7 | `rule_engine_probe_results.json`；探针文件在 `probes/`、`probe_states/` |

另：`analysis/logic/*` 与 `analysis/solve_regions.py` 的复跑记录见 §2–§3（这些脚本不进入 rule-engine 默认前提）。

**oracle 使用原则**：API `solution` 与 lead 划分只用于 (a) 带 `ORACLE` 标注的事后 sanity；(b) “已知解固定”子问题（明确标注）；从不作初始状态推演前提。step-001/002/003/004 的审计均有不依赖答案的独立证明/缩减前提 Z3。

## 2. 规则形式化独立复核

### 2.1 40 提示的数据与坐标

从 `puzzle-def.json` 坐标解析（0-based 侧序 c1..c9 / r1..r9）得到 36 主 + 4 第二，与 `PROTOCOL.md` 完全一致：

```
top     [20,19,3,8,7,11,12,13,20]      第二: c6=28
right   [12,17,8,5,9,14,11,19,16]      第二: r7=16
bottom  [10,9,26,17,11,17,25,11,9]     第二: c1=25
left    [11,23,11,14,9,10,1,13,14]     第二: r6=17
```

- 40 个坐标互异，全部映射到不同 `(side,index,layer)`。
- 方向独立确认：top y=-0.5 → r1→r9 向下；bottom y=9.5 → r9→r1 向上；left x=-0.5 → c1→c9 向右；right x=9.5 → c9→c1 向左；第二提示在 y=-1.5 / x=10.5 / y=10.5 / x=-1.5 外层。
- 第二提示仅 4 个且位置正确（top c6、right r7、bottom c1、left r6）。

### 2.2 提示语义与数据排他验证

定义（与题面英文描述一致）：主提示 = 从相邻格向内、到**第一道**区域边界为止的连续格数字和（含起点、不含边界后一格）；第二提示 = 从同一相邻格向内累计到**第二道**边界（= 第一段+第二段）。

用“已知解+给定划分”对 4 种候选解释做排他检查（仅作规则核对，不作默认前提）：

| 第二提示 | 值 | 正确累计（两段） | 只算第二段 | 算到第二边界后一格 | 只算第一段 |
|---|---|---|---|---|---|
| top c6 | 28 | 11+17=**28** ✓ | 17 ✗ | 34 ✗ | 11 ✗ |
| right r7 | 16 | 11+5=**16** ✓ | 5 ✗ | 22 ✗ | 11 ✗ |
| bottom c1 | 25 | 10+15=**25** ✓ | 15 ✗ | 32 ✗ | 10 ✗ |
| left r6 | 17 | 10+7=**17** ✓ | 7 ✗ | 20 ✗ | 10 ✗ |

因此第二提示语义由数据唯一确定；“累计到第二道边界”成立。主提示下 k1 独立复算为 top `[3,3,1,1,1,3,3,2,4]`、right `[3,3,1,1,2,2,2,3,3]`、bottom `[2,3,4,3,3,3,5,2,2]`、left `[2,5,2,3,1,2,1,3,3]`；k2 = 6,3,6,3（top c6,right r7,bottom c1,left r6）。与 `solve_regions.py` 打印值一致。

### 2.3 区域规则、连通性与“混沌”含义

- 9 个区域两两不交并覆盖 81 格；每区 9 格；每区 1-9 各一次；无 3×3 宫（已知解在左上 3×3 含两个 6）。以上与 PROTOCOL/题面描述一致。
- **连通性**：题面英文只写 “nine irregular 9 celled regions”，未逐字写 connected；但“region/不规则区域”按标准 jigsaw 约定要求 4-连通，`PROTOCOL.md` 也把「9 个连通 9 格区域」列为题目事实。独立性审计结论：
  - 固定已知解时，**带连通**划分唯一（1 个）；**不带连通**至少 12 个划分（我枚举的 12 个全部含非连通区域；`no_connectivity_counterexamples.json` 给出 3 个完整样例，分别与 lead 划分差 36/46/20 格，并逐条通过 40 提示/区域数字/9 格校验）。
  - **整题层面**：带连通唯一；不带连通存在另一组成立解（拉丁方阵 + 9 个“每区 9 格 1-9”+ 40 提示，其中 5 个区域非连通），**22 格数字与 published 解不同**（`no_connectivity_alt_solution.json`，如 r2c4=3、r2c5=2、r3c4=9…）。
  - 但 step-001（r7c1=1/border）与 step-002/003/004 的证明**都不使用连通性**；`audit_full` 中 `base_noconn ∧ r7c1≠1` 仍 UNSAT（0.12s）。
  - 结论：连通性不是逻辑上可省的假设，而是使整题唯一、使某些后续论证合法的必要约定。**最终报告须明确声明**（lead 已同意；rule-engine.md §3.3/§4.3 亦有声明）。若有人不承认连通约定，则题目多解且区域划分不唯一（上述反例），但 step-001/002/003/004 的 claims 仍然成立（它们不依赖连通）。

### 2.4 网站端只校验拉丁方阵（独立证据）

1. `puzzle-def.json`：`gridSize=9`、`regions=[]`、`givenConstraints` 仅 1 个 `cosmeticText`（40 个 text segment）；`custom_constraints=true`。
2. 站点 JS（`.browser/js/jCfXtZs-*.js`）：`jX4u`（regions）为空时展示的规则是 `new jX20y(shape)` = “Latin Square”（`jX81z`）；`givenConstraints` 的 `cosmeticText` 类型 `jXy7=true`（cosmetic）不参与判定；region 约束（`jX13a`）在 `regions=[]` 下不存在。
3. 截图 `.browser/shots/initial.png` 的“基础规则”只有「拉丁方阵」。
4. `.browser/puzzle.json` 的 `solution`：是拉丁方阵，但 3×3 宫 **9 个里 8 个违规**（如左上 `[5,6,3,8,9,1,7,4,6]`），故站点不可能在用它校验 3×3 宫；区域/提示也不被校验。
5. 结论：网站能接受任何拉丁方阵（含与作者解不同的）；区域、颜色、边界、40 提示只是解题者自维护的规则/装饰。**验收以 `rule_engine` 的规则模型为准，不以网站“完成”提示为准**。

## 3. 「已知解固定」层审计（oracle 层，不能替代初始推演）

### 3.1 `analysis/solve_regions.py`

- 做法：硬编码 API 解；由前缀和从固定解推出 k1（36 主）与 k2（4 第二）；Z3 建 R/rank，约束区域大小 9、每区 1-9（按固定解数字）、唯一根、rank 连通、标签首次出现序（WLOG）、首段同区+边界、第二段同区+第二边界；枚举解（上限 20）后逐个 block。
- 复跑结果：**3.66s，找到 1 个解，随后 blocking 得 unsat**；输出划分 = PROTOCOL 划分。
- 审计：编码与「固定解+连通」问题忠实；标签首次出现序是 WLOG（任意带标签划分可重命名）；k=9（整线同区）情形因每区 1-9 且线索 <45 不会出现（bounded 分支不丢解）。小瑕疵（不影响结论）：脚本自身不 assert 恰好 1 解（只打印 `total found`），k2>k1 未在脚本内断言（数据 6/3/6/3 均 > k1=3/2/2/2，已被我的独立脚本验证）。
- **定位**：其结论以已知解为输入；不能用于证明“初始状态下 r7c1=1”之类的命题，也不能作为 step 的推理前提。

### 3.2 交叉印证（全部一致）

- 我的独立 Z3 编码（`audit_verify.py` `partition_models`，与 solve_regions 不同写法）：`connected=True` → **1 个模型**（2.24s）；`connected=False` → ≥12 个（含非连通）。
- `analysis/logic/partition_uniqueness.py`（30 分量→4 个 9 格强制区→10 候选→唯一精确覆盖）：1 解，与 lead 划分一致（0.06s）。
- `analysis/logic/fixed_region_digits.py`（固定划分，仅解数字）：1 解 = 已知解（0.14s）。
- `analysis/logic/full_uniqueness.py 300 --block-region`：屏蔽 (X,R)=(已知解,给定划分) 后 **unsat 8.02s**；默认（只屏蔽 X）**unsat 6.49s**。`full_uniqueness_v2.py 200`（独立编码）：屏蔽 (X,R) 后 **unsat 78.81s**（与 report 的 68.1s 有环境差异，结论一致）。
- 无连通反例：见 §2.3。`full_uniqueness` 的 `--no-connectivity` 对应我的 `C`（SAT）。

## 4. 初始状态层独立验证（不使用答案）

`audit_full.py` 只用题面规则 + 40 提示（拉丁、9 区 9 格 1-9、连通可选、主/第二提示语义；不读 `puzzle.json`，不读 lead 划分），得到：

| 检查 | 结果（我自写编码） | 含义 |
|---|---|---|
| `B` state ∧ X≠known（连通） | **UNSAT**（41.73s） | 数字解唯一（且已知解满足规则 → 必为它） |
| `C` state ∧ X≠known（无连通） | **SAT**（34.97s） | 无连通时数字解不唯一；反例见 `no_connectivity_alt_solution.json` |
| `D` state ∧ (X,R)≠(known,known)（连通） | **UNSAT**（37.87s） | (数字,划分) 整题唯一 |
| `E` state ∧ r7c1≠1（连通） | **UNSAT**（0.24s） | r7c1=1 被规则蕴含（step-001 的独立全模型交叉验证） |
| `F` state ∧ r7c1≠1（无连通） | **UNSAT**（0.12s） | r7c1=1 甚至不依赖连通 |
| `G` state ∧ r7c2≠3（连通） | **UNSAT**（4.12s） | r7c2=3 被蕴含（非局部真值可由 Z3 证明） |

- 一致性（非空真）：已知解 + 已知划分是规则模型（`audit_verify.py` 直接验证拉丁/区域/40 提示/9 区大小与 1-9/连通），故上述 UNSAT 不是“规则无解”导致。
- 结论：**规则+提示（连通约定下）唯一确定 (已知解, 给定划分)**；与 rule-engine 的 `--deep` `base_unique=true`、`full_uniqueness` 两套编码一致（三套独立编码：我的、lead v1、lead v2）。
- 关键区分：这些“唯一性/蕴含”是**模型论证明**（Z3 UNSAT），可用于确认 claim 是被规则蕴含，但不等于人类可读的证明链；step-001/002/003/004 另有独立局部证明（§5）。

## 5. step 审计（逐条见 `solver/audits/step-00N.json`）

| step | 状态 | verdict | claims | 独立审计要点 |
|---|---|---|---|---|
| 001 | accept+applied (v2) | **accept** | digit r7c1=1；border r7c1\|r7c2 | left r7 主提示=1：首段为正整数和=1 ⇒ 恰 1 格且=1 ⇒ 边界 r7c1\|r7c2。局部语义 Z3（`r7c1≠1` UNSAT、`R1=R2` UNSAT、base SAT）+ 穷举 `(k=1,(1,))`。只用正整数值域+提示定义；不用拉丁/区域/连通/其它提示/答案。ui_ops F+B 覆盖；advances。based_on v1 与 `init` 输出一致 |
| 002 | accept+applied (v3) | **accept**（修订版，9 组） | 9 条 same_region（A7、C5、C2、B2、E1、E2、G8、L1、I1） | 引理：首段格同线 ⇒ 数字互异 ⇒ k 格最大和 9/17/24/30 ⇒ S>9/17/24 强制首段≥2/3/4 格。独立从 36 主提示推出 26 条前 k 格同区（全部 S>9 主提示），并查集闭包得 **14 个分量**；9 条 claim 恰为其中 9 个分量（非真子集、互不重叠、总 36 格）；其余 5 个分量 = D1,D2,I2a,I2b,I2c，reasoning 明确说明“同样推出但不写入/不着色、绝不言异区”——诚实。ui_ops 9 条合法命名色、索引互异 {0..8}、与 claim 一一对应；无颜色复用、无未覆盖 claim。不用连通/第二提示/答案。Z3（rule-engine）9/9 entailed 6.94s；我的闭包证明无需 Z3 |
| 003 | accept+applied (v4) | **accept** | digit r1c3=3；border r1c2\|r1c3；border r1c3\|r2c3 | 反证 r1c3∈A 的 10 步逐行复核（见 §5.1）；缩减前提集 Z3：`r1c3∈A` UNSAT 13.2s、`r1c3≠3` UNSAT 5.7s、`R(r1c2)=R(r1c3)` UNSAT 8.8s、`R(r1c3)=R(r2c3)` UNSAT 6.0s；前提只用 7 条主提示 + A 组 + 区域 9 格/1-9/和 45 + 拉丁，**不用连通、不用其它 8 组、不用第二提示、不用答案**。rule-engine 3/3 Z3 entailed 5.79s |
| 004 | 已审 **accept**（未 apply） | **accept** | same_region 8 格（A 组 + r2c4） | 反证 r2c4∉A 的 8 步复核（见 §5.2）；缩减前提集 Z3：`r2c4∉A` UNSAT 28.0s；三分支（r3c3∉A / r3c3∈A∧r3c4∉A / r3c3∈A∧r3c4∈A）各自 UNSAT 3.7/1.3/1.0s；`r2c1+r2c2>17` UNSAT 0.0s；`r2c4∈A` SAT 16.0s（非空真）。前提只用 5 条主提示 + A 组 + r1c3∉A（得自 accepted border r1c2\|r1c3）+ 区域 9 格/和 45 + 拉丁；不用连通/其它组/答案。ui_ops `K blue=8 格` 与 claim 完全一致；blue 从 7 格扩为 8 格、其他颜色不变、未着色格不声称异区。rule-engine 1/1 Z3 entailed 5.87s |

### 5.1 step-003 证明复核要点（对 lead 关心的 a/b/c）

- **(a) 第 4 步的“当且仅当”**：左 r1=11 首段已含 r1c1,r1c2,r1c3（A 内连续）；它能否继续到 r1c4 只取决于 r1c4 是否在 A。A 在“已知 8 格（7 组+r1c3）”外只有唯一第 9 格 z，且 r1c4 不在这 8 格中 ⇒ `r1c4∈A ⇔ z=r1c4`；当 z=r1c4 时 A 已满 9 格 ⇒ r1c5∉A，首段恰 4 格；否则首段恰 3 格。**没有用到 r1c4/r2c4 属于 A 之外的任何额外信息**。左 r2=23 同理。
- **(b) 分支穷尽**：(5) 由 `45−z = 45−z(I1+I2)` 得 `1=I1+I2`（z≠0）⇒ z 恰为 r1c4、r2c4 之一；随后 (8) z=r1c4 矛盾、(9) z=r2c4 矛盾 ⇒ 假设不成立。r3c3∈A/∉A、r1c4∈A/∉A、r2c4∈A/∉A 的“iff”分支均被处理。
- **(c) 无隐藏假设**：没有“未知区域不能含某数”的假设；只用了 A 自身 9 格/1-9/和 45 与行/列互异；r2c1,r2c2 互异（拉丁行 2）给出和 ≤17；没有用连通/其它组/其它提示/答案。`z` 同时指标号与格名（同一格），不产生歧义。
- 结论分支：r1c3∉A 且 r2c3∈A 相邻 ⇒ border r1c3|r2c3；上 c3=3 首段只能 1 格 ⇒ r1c3=3；r1c2∈A 与 r1c3∉A 相邻 ⇒ border r1c2|r1c3。成立。

### 5.2 step-004 证明复核要点（对 lead 关心的 a/b/c/d）

- **(a) 计数**：A 的 9 格 = 7 格骨架 ∪ {u,v}（**不含 r1c3**，r1c3∉A 由 step-003 已接受）；7 格和 = (r1c1+r1c2)+(r2c1+r2c2+r2c3)+(r3c1+r3c2) = 11+23+U = 34+U（左 r1=11 首段恰 r1c1,r1c2，左 r2=23 在 r2c4∉A 假设下恰 3 格）；u+v = 45−(34+U) = 11−U。计数正确。
- **(b) 分支**：r3c3∉A（首段 2 格，U=11 ⇒ u+v=0 矛盾）；r3c3∈A∧r3c4∉A（首段 3 格，U+r3c3=11 ⇒ u+v=r3c3，但 u+v=r3c3+w 且 w 的数字 ≥1 ⇒ 矛盾，**w>0 明确用到**）；r3c3∈A∧r3c4∈A ⇒ {u,v}={r3c3,r3c4}，A 满，左 r3 首段 4 格。穷尽。随后 A 满 ⇒ r4c1,r4c2∉A ⇒ 上 c1=20、上 c2=19 各 3 格；20+19=11+(r2c1+r2c2)+U ⇒ U=28−(r2c1+r2c2)；于是 r3c3+r3c4=11−U=(r2c1+r2c2)−17≤0（由 (1) 的 ≤17），与数字 ≥1 矛盾。
- **(c) 隐藏假设**：(1) 中 {r2c1,r2c2,r2c3} 三互异且和 23 ⇒ 必含 9（否则 ≤8+7+6=21），含 9 时另两数和 14 且互异 ≤8 ⇒ {8,6}；故 `r2c1+r2c2 = 23−r2c3 ≤ 17`（因 r2c3≥6）。这一步依赖拉丁行 2 互异，合法。无连通/无答案/无其它区域假设。
- **(d) ui_ops**：`K blue=r2c4,r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2` = claim 8 格；蓝色此前（step-002 后 UI）是 7 格 A 组，本步 exact-set 把 blue 设为 8 格（仅新增 r2c4），其它 8 色组不涉及、不被清；蓝色未与其它已证同区组复用；未着色格不被本步断言异区或同区；标题/理由只声称“已证同区组扩为 8 格”，未声称 A 恰 8 格（reasoning 明说 A 是 9 格）。无误导。

## 6. rule_engine 审计

### 6.1 默认模式不读答案 / oracle 隔离（独立验证）

- 代码：`PUZZLE_JSON`/`ORACLE_PARTITION_ROWS` 只在 `oracle_sanity()` 使用，且仅在 `--oracle` 时调用；`apply` 调 `check_step(..., oracle=False)`；`validate-state` 不读 oracle。
- 实证（探针 Q13–Q15）：把 `rule_engine.py` 复制到无 `.browser/` 的目录（`audits/oracle_isolation/`）运行：默认 `check step-001` 结论与原目录**完全相同**（ok/entailed/claim 状态）；`--oracle` 的 oracle 块报告 “oracle data unavailable”，但 `ok/entailed/claims` 不变；原目录 `--oracle` 与不带 oracle 的 `(ok, entailed, claim 状态)` 完全一致，且不带时无 `oracle` 字段。
- `--deep` 的 `base_model` 是 Z3 从规则解出的模型（=已知解+给定划分），不是从 `puzzle.json` 读入；`--oracle` 是独立对照块，永不改 status。
- 结论：**默认模式未偷用答案**；oracle 隔离成立。

### 6.2 形式化编码核对（对照我的独立编码）

- `FullModel`：拉丁行列；9 区 `PbEq(R==k,9)`、每区每 d `PbEq(R==k∧X==d,1)`、唯一 rank=0 根、rank 递减邻居（4-连通）；已知完整区域固定 label 并排斥其余；未知 label 首次出现序规范化；state 的 values/eliminated/same/different/borders 进入约束；`candidates` 不进入逻辑模型（正确：UI 工作标记）。
- 提示编码：主提示 `b_k -> (前 k 格同区) ∧ (R_{k-1}≠R_k)` + `∨_k (b_k ∧ 前 k 格和 = clue)`；第二提示 `d_k -> ∨_{j<k}(b_j ∧ R_j=…=R_{k-1} ∧ R_{k-1}≠R_k)` + `∨_k (d_k ∧ 前 k 格和 = clue2)`。分析：前缀和严格递增 ⇒ 每线至多一个 k 满足和等式；`b_k` 的条件互斥（不同 k 的“首边界”无法同时成立）⇒ 唯一可行 k 即 k1；`d_k` 同理 k2。编码与题面语义等价；k∈1..8 / k2∈2..8 的限制不丢解（k=9/ k2=9 意味着整线同区、和为 45，而全部提示 <45）。
- 与我的独立编码（`audit_full.py`：直接枚举首段/第二段长度；不同的区域数字编码）在唯一性与真值上**一致**（§4 表）；与 lead 的 v1/v2 独立编码一致。
- 未发现编码错误；`state.regions`/canonical 已知区域逻辑经我代码阅读与 V8/V9 校验探针验证（8 格/非连通区域被拒）。

### 6.3 局部推理 soundness

逐条核读 `_clue_analysis`、`forced_different`、`evaluate_claim_local` 及 `analyze_state`：
- `clue≤2 ⇒ 首段 1 格且值=clue`：首段若 ≥2 格则两格同区且在同行/列 ⇒ 互异 ⇒ 和≥3；sound。
- 强制同区前缀 s 的 `sum_bounds`：用“互异 1..9 数字的最小/最大和”；前缀为同区同线格 ⇒ 互异；`min=clue` ⇒ 首段恰 s 格且补出唯一未知值；`all_fixed 且和=clue` ⇒ 边界；sound。
- 第二段：`target=clue2−clue1`；在 k1 已知（首段和必=clue1）时，第二段前缀和/下界/唯一未知补值/边界判定与主提示同构；`start+s2=9` 无第二边界处报错（clue2<45 时不可满足）；sound。
- `forced_different` 五条（完整区域排除外部；同分量同数字冲突；已记不同对；大小和>9；和=9且不连通）均 sound。
- `local_candidates`：去掉 eliminated、同行列固定值（含 clue 强制）、同强制同区分量固定值；是“可能值”的上界（sound 近似）。`candidate_elim` 的 entailed 判定用“局部候选不可行”或 Z3；`candidate_mark` 仅 UI 可行性（明确约定，不称逻辑必然）；`same_region` 仅在“同分量”时 entailed、不把“合并后 9 格”误当强制（正确）；`different_region` 需每对 forced_different。
- state 结构校验覆盖：行列重复、分量重复数字、same/different/border 冲突、区域大小/连通/重复、候选含不可能值、eliminated 与固定值冲突、候选空等。
- 结论：**局部推理未发现不 sound 之处**；局部与 Z3 的分工与文档一致。

### 6.4 探针结果（`rule_engine_probe_results.json`）

| 组 | 探针 | 结果（与独立预期一致） |
|---|---|---|
| Q1–Q11 | 假 digit、缺 ui 覆盖、F 冲突、额外 B、非邻接 border、K 涂已知异区、candidate_mark 含不可能值、candidate_mark-only、candidate_elim 局部 entailed、未知 kind、空 claims | 全部符合：假 claim 判 contradiction 且 ok=false；覆盖/冲突/非法 op 使 ui_ops.ok=false→ok=false；candidate_mark-only：claim consistent、ok=true、**entailed=false**（新逻辑） |
| Q12 | 已应用 step-001 对 v2 再 check | based_on mismatch warning、advances=false；**ok/entailed 仍 true**（见 R-4） |
| Q13–Q15 | 无 `.browser` 目录的引擎副本；`--oracle` 对照 | 默认判定不变；oracle 块独立；oracle 不改变 status |
| Q16–Q18 | reject audit、apply dry-run、stale based_on | 全部按预期拒绝/复现 |
| V1–V10 | 假值/同区冲突/列重复/无 border 但可推导/候选不可能/eliminated 冲突/different 无 border(警告)/8 格区/非连通区/局部 ok 但全局 UNSAT | 全部按预期；V10 仅 `--deep` 检出 unsat（3.7s） |
| S1–S7 | r7c2=3 真、r7c2=2 假、r6c1\|r6c2 假 border、candidate_elim、same_region、different_region、K 别名同色 | 全部符合：真 claim Z3 entailed、假 claim Z3 contradiction；S7 见 R-2 |

注：S1–S6 在最终引擎（sha `b6b26bd9…`）上重跑（约 10–15s/条）；S7 在最终引擎上：`ok=true/entailed=true` 且新增 alias warning（见 R-2）。

### 6.5 state v4 与 apply 门

- 当前 `solver/state.json` v4/accepted [1,2,3]：values r1c3=3,r7c1=1；borders r1c2\|r1c3、r1c3\|r2c3、r7c1\|r7c2；same_region 27 对（9 组链式）；regions 空。
- 复现：从 init v1 依次 `apply step-001` → v2、`apply step-002` → v3、`apply step-003 --dry-run` → 结果与当前 state v4 **逐字节一致**；每步 audit=accept、check ok/entailed、基于 accept 审计门。
- `validate-state --deep`：v2 sat 5.76s、v3 sat 6.07s；v4 应同（v4 为 v3+已接受 step-003 事实；被唯一模型满足）。
- 审计门：`apply` 必须先有 accept 审计（或 `--audit`/`--force`）；reject 审计被拒；`based_on` 不匹配被拒；`--dry-run` 不写盘。**但见 R-3**：`apply` 未验证当前 state 的全局一致性。

### 6.6 发现的问题（按严重度）

| ID | 严重度 | 发现 | 证据/复现 | 建议/状态 |
|---|---|---|---|---|
| **R-3** | 中 | **apply/check 的空真风险**：`check` 仅在存在未决 claim（或 `--deep`）时构建 Z3 全模型校验 base；若所有 claim 局部已决定且当前 state “局部一致但全局 UNSAT”，`check` 返回 `ok=true, entailed=true`（state.consistency 仍 `local`），`apply` 的 `chk.ok && chk.entailed` 门可通过并写出新 state（不 deep 校验）。 | 探针 `probes/p_vacuous.json`（claim digit r7c1=1）+ `probe_states/v10_versioned.json`（r7c1=1,r7c2=2，局部 ok、全局 UNSAT）：`check` → ok=true/entailed=true，仅 warning；`apply --dry-run --audit <fake accept>` → ok=true、new_version=4；同 state `validate-state --deep` → unsat。 | 建议 `cmd_apply` 在写盘前对当前 state 做一次 base 一致性检查（`deep_state_check` 或 `check --deep`；已知 state v2/v3 约 6s），unsat/unknown 则拒绝；或明确要求“apply 前须 `validate-state --deep` 通过”。当前 v1–v4 均被唯一模型满足（v2/v3 已实测 sat；v4 由 v3+已接受事实），**没有实际损坏**；但门不严。已报 lead/rule-engine |
| **R-2** | 低-中 | K 颜色别名：`A..I` 与 `blue..orange`、`white` 是同一实际调色板（A=blue, …, I=orange；共 10 个实际色）。引擎按字符串分组，`K A=…` 与 `K blue=…` 会被当作两组不同颜色；虽然双方脚本可执行，但 UI 上两组会被画成**同一实际颜色**，可能暗示两组同区。最终引擎已改为：alias 同色给 **warning**（`K: color labels ['A','blue'] all map to the same palette colour`），`different_region` 覆盖按调色板索引比较；但仍是 warning（ok=true），且未限制“同一步 distinct 实际颜色 ≤10/不同同区组不得共享实际颜色”。 | 探针 `probes/s7_alias2.json`：`K A=r1c1,r1c2` + `K blue=r8c4,r9c4`（两个不同已证同区组）→ ok=true/entailed=true + alias warning。 | 建议把“两个不同 same_region 组使用同一实际调色板索引”升为 error（或至少确保 lead 的规范化/校验按调色板索引去重）；当前 step-002/004 只用命名色且索引互异，**不受影响** |
| **R-4** | 低 | `check` 对“已应用/过期 step”仍可 `ok=true, entailed=true`（基于当前更新的 state 平凡蕴含），仅 `based_on.ok=false` warning + `advances=false`；`check` 的 `ok` 不是“可应用”的充分条件。 | 探针 Q12：step-001 对 v2 再 check。 | `apply` 以 `based_on` 门拒绝（已验证）；建议文档/流水线明确“可应用 = check ok && entailed && based_on.ok && advances”；`rule-engine.md` §5.1 已说明 ok 不要求 entailed，建议补“也不要求基于一致 state/推进” |
| **R-5** | 信息 | `ok` 与 `entailed` 已解耦：candidate-mark-only 步骤 `ok=true, entailed=false`（不冒充逻辑必然，正确），但消费方若只看 `ok` 会误判；`apply` 要求二者同时。 | 探针 Q8、报告 §5.1 | 文档已写；提醒 lead 最终流水线用 `ok && entailed`（`apply` 已如此） |
| **D-1** | 低（文档） | `rule-engine.md` §1.2：“`r3c7=1` 会使和变 9” —— r3c7=**3**（行 3 = 7,4,6,5,9,2,3,1,8）；若把非连续的 c7 也算进 C 段，和是 **11**（3+8），不是 9。结论（第一段只含 c9 一格 8）正确。 | 独立计算：r3c7=3、r3c8=1、r3c9=8 | 改为“r3c7=3 会使和变 11”；rule-engine 负责修正（不在 auditor 写入范围） |
| **D-2** | 低（文档） | `rule-engine.md` §1.4 三条“后缀前缀和”数列有误：top c6 从 r4c6 起应为 `9,16,17,23,31,34`（报告 `…,37,45`）；bottom c1 从 r7c1 起应为 `1,3,12,15,22,30,35`（报告 `…,21,23,…,38,45`）；right r7 从 r7c7 起应为 `5,11,13,22,30,33,34`（报告 `…,24,…,41,44`）。left r6 的 `7,10,16,17,21` 正确。结论（无 28/25/16；17 出现在第 4 个）仍成立。 | 独立计算（见 `audit_verify.py`/本报告 §2.2 同法） | 修正数列；或换成由脚本生成的表 |
| **D-3** | 信息 | 报告耗时与我的复跑有小差异（v2 屏蔽 78.8s vs 68.1s；v1 block-region 8.0s vs 6.4–7.1s；deep step-001 17.7s vs 15.8s）；环境/负载差异，可接受。 | 本报告 §3.2、§5 | 无需修 |
| **R-1** | 已解决 | K 颜色白名单：早期引擎接受任意 label（旧 step-002 的 C2/B2/E1… 会通过 `ui_ops.ok`）；现引擎 `_color_class` 拒绝非法多字符标签（allowed: A..I、10 命名色、none），旧 14 组版会被拒；`K X=…` 也因同区/异区校验报错。 | 代码阅读 + Q6 + rule-engine.md §6.1 | 已解决；auditor 在 step-002 审计时按 lead `sudoku.mjs` 实际映射独立判定（未依赖 engine 的宽松校验） |
| **I-1** | 需披露 | 连通性文字未在题面逐字出现；是唯一解/后续论证的必要约定；无连通反例见 §2.3。 | `no_connectivity_*.json` | 最终报告显式声明“按标准 irregular/jigsaw 4-连通约定”；lead 已同意。 |

### 6.7 rule-engine 报告逐项核对（`solver/reports/rule-engine.md`）

- §1 形式化/§2 提示表/§3 状态与 FullModel/§4 唯一性/§5 entailment 语义/§6 UI 规范/§7 网站：与代码及我的独立结果**一致**（除 D-1、D-2 数值示例）。
- §4.1 精确覆盖（30 分量 → 4 个 9 格强制区 A/C/G/H → 10 候选 → 1 精确覆盖）：我复跑 `partition_uniqueness.py` 一致（分量数 30、强制 4、候选 10、cover 1）。§4.2 `fixed_region_digits.py` 1 解 = 已知解（我复跑 0.14s）。§4.3 v1 `--block-region` unsat 8.0s、v2 78.8s（我复跑）；其“无屏蔽 sat 找已知解”未复跑但由我的 B/D 与 `validate-state --deep` 间接支持。§4.4 边界声明诚实。
- §5.6 探针表：我按最终引擎重跑 Q1–Q18、V1–V10、S1–S7，结果与表及报告所述 Q8/S7 调整一致。
- §8/§9 与 PROTOCOL/analysis 关系、已知事项陈述准确（state 现 v4；step-004 待 apply）。

## 7. 对 lead 最终汇总/演示的建议

1. **最终报告必须写清三层**：(i) 网站层只校验拉丁方阵（验收≠解题）；(ii) 规则层=拉丁+9 个 4-连通 9 格区域(1-9)+40 提示（主/第二累计语义），连通性为标准约定且不可省；(iii) 唯一性结论分“已知解固定层”（solve_regions/精确覆盖/固定划分数字唯一）与“初始状态层”（我的独立全模型 B/D + rule-engine v1/v2 + `--deep`）：**初始状态层才是逻辑结论**，oracle 层只作核对。
2. 演示/引用 step 时以 `solver/audits/step-00N.json` 的 **verdict=accept** 为准；step-004 已 accept，待 apply 到 v5。
3. 若引用 rule-engine.md 的数值示例，先等 rule-engine 修正 D-1/D-2；核心结论不受影响。
4. 流水线：`check ok && entailed`，再用 `apply`（含 based_on 门）；建议 rule-engine 补 R-3 的 apply 前 base 深检。
5. 连通性反例可引用 `solver/audits/no_connectivity_counterexamples.json`（3 个划分样例）与 `no_connectivity_alt_solution.json`（整题另一解，22 格不同；5 区非连通）。

## 8. 复现命令

```bash
cd /Users/penglingwei/Documents/Sudoku
# 规则/40 提示/固定解层
python3 solver/audits/audit_verify.py
python3 solver/audits/no_connectivity_counterexamples.py
python3 analysis/solve_regions.py
python3 analysis/logic/partition_uniqueness.py
python3 analysis/logic/fixed_region_digits.py
python3 analysis/logic/full_uniqueness.py 300 --block-region
python3 analysis/logic/full_uniqueness_v2.py 200
# 初始状态层（不含答案；约 2 分钟）
python3 solver/audits/audit_full.py
# step 独立复核
python3 solver/audits/audit_step001.py
python3 solver/audits/audit_step002.py
python3 solver/audits/audit_step003.py     # ~43s
python3 solver/audits/audit_step004.py     # ~51s
# rule-engine 黑盒探针
python3 solver/audits/audit_rule_engine_probes.py quick
python3 solver/audits/audit_rule_engine_probes.py slow
# rule-engine 官方命令（当前 state）
python3 solver/rule_engine.py validate-state --deep
python3 solver/rule_engine.py check solver/steps/step-00N.json
```

## 9. 声明与限制

- 本报告的 UNSAT/蕴含结论依赖 Z3 5.3.1 的正确性；为降低单编码错误风险，唯一性/蕴含结论由我的独立编码（`audit_full.py`）、lead 的两套独立编码（v1/v2）与局部证明交叉支持。step-001/002/003/004 均有不依赖 Z3 的局部证明（step-001/002 完全无求解器；step-003/004 的手工反证经 auditor 逐行复核并另用缩减前提 Z3 交叉）。
- “整题唯一”的结论以 4-连通为规则前提（§2.3）；不承认连通约定时题面多解（反例已给出）。
- 审计对 rule-engine 的行为测试是抽样探针 + 代码阅读，不是形式化验证；未覆盖所有输入组合，但关键路径（真/假/未决 claim、候选、颜色、边界、state 校验、apply 门、oracle 隔离、无答案默认模式）均实测。
- 审计时 rule-engine 仍在迭代（hash `b6b26bd9…`）；若其后有代码改动，应重跑 §8 命令。step-004 审计后 state 将变为 v5；本报告 §6.5 的 v4 描述以审计时点为准。


---

## 10. 更新（12:30，覆盖前文对应旧条目）

### 10.1 state / 已接受步进展

- `solver/state.json` 于终审时点 = **v7 / accepted=[1,2,3,4,5,6]**：values r1c3=3,r7c1=1；borders 14 条（r1c2|r1c3、r1c3|r2c3、r7c1|r7c2 + step-006 的 G 的 11 条外边界）；same_region 29 对（A 组 8 格链、G 组 9 格链、其余 7 组）；`regions.orange` = G 9 格。`apply` 自 `c42801f2` 起每次先 `deep_state_check` 当前 state（约 6–36s）。
- 复现/门：重放 v1+step-001..004 == state v5（逐字节）；`apply step-005 --dry-run`（audit accept）→ v6：same 28→29 对（新增 r5c7-r6c7）、`regions.orange`=9 格；`apply step-006` → v7（borders 3→14）；审计过程中另验证 reject 审计被拒、stale based_on 被拒、全局 UNSAT state 被 apply 拒（R-3）、`--dry-run` 不写盘。
- `validate-state --deep`：v2 sat 5.76s、v3 sat 6.07s；v1 由已知解/划分满足；v4–v7 由已接受事实序列 + 唯一模型满足（v7 与唯一模型一致：G 完整、11 边界、r7c7=5 尚待 F）。**当前状态一致**。

### 10.2 step-005 审计（accept；详见 `solver/audits/step-005.json`）

- claims：`same_region` 9 格 [r5c7,r6c7,r7c7,r8c7,r9c7,r9c8,r8c8,r8c9,r9c9]；ui_ops `K orange=9 格`。
- 逐行复核：显式声明并仅用连通性于「第 9 格 z 必须 4-邻接 G0」；G0 外邻格 = {r5c7,r6c6,r6c8,r7c6,r7c8,r7c9,r8c6,r9c6}；右 r6=14、右 r7=11、下 c6=17 三对「前两格同区」排除 r6c8,r7c8,r7c9,r8c6,r9c6；余 {r5c7,r6c6,r7c6}；下 c8=11、下 c9=9、右 r8=19、右 r9=16、下 c7=25（含 `+z·[z=r5c7]` 项）⇒ d+e+g+h=20、c+f=15、a+b=10−z；代入得 `z([z=r5c7]−1)=0` ⇒ z=r5c7（z∈1..9）。不用第二提示/答案/其它组；只用 8 条主提示 + G0 + 区域 9 格/1-9/和 45 + 连通。
- 交叉：rule-engine `check` 0.01s 无法局部判此步（旧）→ 终版 Z3 entailed 5.47s（此前实测）；`apply --dry-run` → v6 `regions.orange`=9 格；审计 `audit_step005.py` 缩减前提（拉丁 + 9 个 4-连通 9 格 1-9 区 + G0 + 8 主提示，无其它组/提示/答案）：`premise ∧ r5c7∉G` **UNSAT 136.7s**；SAT 非空真查询在该编码下 240s 超时（unknown），改由已发表模型构造性验证前提可满足（见 `solver/audits/audit_step005_output.txt`）；其余分支检查因耗时未跑，分支正确性由手证 + rule-engine state v5 Z3 反证支持。
- 结论：claims 必然（entailed）；advances：r5c7 加入 G 组（same 28→29；完整区域建立）；ui orange 9 格=claim 集合、旧 8 格扩为 9 格、其它色不变、未着色不声称异区。verdict **accept**。

### 10.3 step-006 审计（accept；详见 `solver/audits/step-006.json`）

- claims：11 条 border；ui_ops 一条 `B` 11 边。独立重算 G 的 4-邻外侧边：恰 11 条，与 claims 集合及 B 边集合完全一致（无缺/无多/无重复/端点相邻/每边恰一 G 端）；r9c8、r9c9 无外侧邻格；r7c8|r8c8 去重一次。reasoning 逐格邻格表与重算一致。
- 蕴含：G 完整区域（state v7 `regions.orange`）⇒ G 外格属其它区域 ⇒ 相邻异区 ⇒ 边界；不用数字/拉丁/提示/连通（连通已在 step-005 用于得 G）/答案。rule-engine 11/11 `local-region` entailed 0.01s；advances：borders 3→14；`applicable=true`。verdict **accept**（已 apply → v7）。

### 10.4 step-007 审计（accept；详见 `solver/audits/step-007.json`）

- claim：digit r7c7=5；ui_ops `F r7c7=5`。
- 复核：右 r7 主提示=11、第二提示=16；E2={r7c8,r7c9} 同区（accepted step-002/state same pair）；G 完整（accepted step-005/state regions.orange）⇒ r7c7∈G、r7c6∉G、r7c8∉G ⇒ 首道边界在 r7c8|r7c7 ⇒ 首段={r7c9,r7c8}，和=11；第二段从 r7c7 起，r7c6∉G ⇒ 第二段={r7c7}；累计 11+r7c7=16 ⇒ r7c7=5。穷举 (a,b,c)∈1..9，a+b=11,a+b+c=16 的 8 组解均 c=5（纯算术唯一）。
- 连通/答案：本步推理不用连通、不用答案；但「G 完整」是 step-005（用连通性）的已接受事实，step-007 通过 accepted state 继承，审计已说明。只用 right r7 两条提示 + E2 + G 成员关系；不用其它组/提示。
- 交叉：rule-engine `check` `local-clue` entailed 0.01s（“右 r7: second run length 1 and clue2-clue1=5”），advances [r7c7,5]，`applicable=true`；`based_on` v7 一致。ui_ops `F r7c7=5` 覆盖 claim、与 state 局部候选一致（r7c7 空、行 7 仅 r7c1=1、列 7 无定值、G 无定值）。verdict **accept**（待 apply → v8）。

### 10.5 rule-engine 修改复核（终版 `c42801f2`；12:20 报告）

| 审计项 | 修改后复核结果 |
|---|---|
| **R-3** apply 前 base 深检 | `apply` 先 `deep_state_check` 当前 state；实测全局 UNSAT 但局部 ok 的探针 state（r7c1=1,r7c2=2，versioned）→ `check` 仍 ok/entailed=true 但 `applicable=false`；`apply --dry-run --audit fake accept` 被拒：`current state is not globally consistent (full model status='unsat')`，`base_state_consistency.status='unsat'`（36.15s）。`--force` 不绕过全局一致性（报告 §5.1/§6）。**已修** |
| **R-4** 可应用判据 | `check` 新增 `applicable = ok && entailed && based_on.ok && advances`；`apply` 另要求 accept 审计 + based_on + advances（可 --force）+ state 全局一致（不可 --force）。Q12 类 stale 场景 → applicable=false。**已修** |
| **R-2** K 别名实际同色 | 终版实测 `probes/s7_alias2.json`（`K A=r1c1,r1c2` + `K blue=r8c4,r9c4`，两个不同已证同区组）：`ui_ops.ok=false`，violation `different same-region groups use the same actual palette colour 'blue' via labels ['A','blue']; UI would paint them identically`；`ok=false`、`entailed=true`（两 claim 本身仍真，Z3）；报告 §6.1/§9 已说明。同一组仅冗余别名只 warning。**已修**（error） |
| **R-5** ok/entailed 解耦 | candidate-mark-only：ok=true、entailed=false、applicable=false；`apply` 要求 ok && entailed，故不通过。文档 §5.1 明确。**已缓释** |
| **D-1/D-2** 报告数值 | 12:20 版已改：r3c7=3→`8+3=11`；top c6 `9,16,17,23,31,34`；bottom c1 `1,3,12,15,22,30,35`；right r7 `5,11,13,22,30,33,34`；left r6 原正确。**已修** |
| **R-1** 颜色白名单 | 仍有效（C2/B2/E1… 非法 → error）；当前步骤仅用合法命名色。**已解决** |
| **D-3** 耗时差异 | 环境抖动（v2 78.8s vs 68.1s；v1 block 8.0s；deep 17.7s）；可接受 |

补充实测：`check step-006` 11/11 local-region entailed 0.01s、`applicable=true`；`check step-007` 1/1 local-clue entailed 0.01s、`applicable=true`；`apply step-005 --dry-run` 产出 v6 `regions.orange` 9 格、same 29 对；`check step-002` 旧版 14 claims+9 K 会因非法 label + 缺覆盖被拒（deduction 已改 9 组版，当前 accepted）。

### 10.6 前文旧条目的覆盖关系

- §6.6 表中 R-2/R-3/R-4/R-5/D-1/D-2 的“发现”行保留为审计发现记录；**状态以 §10.5 为准：全部已修/已缓释**。R-1 已解决、I-1（连通性声明）仍为最终报告必须披露项。
- §9 “审计时 rule-engine 仍在迭代…”：终审 hash `c42801f2…`；若其后代码再变，应重跑 §8 命令。
- step-008（G 内 8 格 candidate_elim + candidate_mark + C）在本报告时点**尚未落盘**；若落盘需按：candidate_elim 每条须 state ∧ claim UNSAT（非仅局部）、candidate_mark 须与“可能值”相容（局部可行，绝非逻辑必然）、C 与 candidate_mark 完全一致、不把 C/候选当逻辑必然、`advances` 与 `applicable` 核对。审计将写入 `solver/audits/step-008.json` 并更新本报告。

### 10.7 最终建议（更新）

1. 最终报告三层区分 + 连通性声明不变（§2.3/§7）。
2. step-001..007 均 accept；step-006/007 已/待 apply（v7→v8）。演示用 `ui_ops`：001 F+B；002 9 色 K；003 F+2B；004 K blue 8 格；005 K orange 9 格；006 B 11 边；007 F r7c7=5。
3. 引用 `rule-engine.md` 用 12:20 版（D 已修）；流水线用 `applicable` 或直接 `apply`（R-3/R-4 已修）。
4. 剩余待办：step-008（candidate_elim/mark+C）审计；若继续扩展，注意候选类 claim 的“局部可行 vs 全局真值”边界（rule-engine.md §5.3 已约定）。
5. 独立证据文件：`solver/audits/`（step-001..007、audit_full_result.json、no_connectivity_*.json、rule_engine_probe_results.json、audit_step005_output.txt 等）。


---

## 11. 封版更新（12:31，step-008 与最终 state）

### 11.1 step-008 审计（accept；详见 `solver/audits/step-008.json`；本步取代 §10.6 末条“尚未落盘”）

- 文件：`solver/steps/step-008.json`（sha256 `147e3595…`）；`based_on {state_version:8, accepted_steps:7}` 与 state v8 一致。
- claims：8 条 `candidate_elim` + 8 条 `candidate_mark`；ui_ops 一条 `C r5c7=1234 r6c7=1234 r8c7=6789 r9c7=6789 r8c9=123678 r9c9=123678 r8c8=234789 r9c8=234789`。
- **配对和推导（我独立复核）**：G 完整 + r7c7=5 + 首段边界：下 c7=25 首段 = {r9c7,r8c7,r7c7,r6c7,r5c7}（r4c7∉G）⇒ r9c7+r8c7+r6c7+r5c7=20；下 c8=11 ⇒ r9c8+r8c8=11；下 c9=9 ⇒ r9c9+r8c9=9；右 r8=19 ⇒ r8c9+r8c8+r8c7=19；右 r9=16 ⇒ r9c9+r9c8+r9c7=16。右 r8+右 r9 = 35 = (r8c9+r9c9)+(r8c8+r9c8)+(r8c7+r9c7) = 9+11+(r8c7+r9c7) ⇒ r8c7+r9c7=15；代回下 c7 ⇒ r5c7+r6c7=5。四个配对 P1={r5c7,r6c7}=5、P2={r8c9,r9c9}=9、P3={r8c8,r9c8}=11、P4={r8c7,r9c7}=15 互不相交并覆盖 r7c7 外 8 格；G 余下数字恰 {1,2,3,4,6,7,8,9}。
- **穷举完整（我独立递归枚举复算）**：恰 **3** 种完整配对——(i) P1={1,4},P2={2,7},P3={3,8},P4={6,9}；(ii) P1={1,4},P2={3,6},P3={2,9},P4={7,8}；(iii) P1={2,3},P2={1,8},P3={4,7},P4={6,9}。各对可能数字并集：P1={1,2,3,4}、P2={1,2,3,6,7,8}、P3={2,3,4,7,8,9}、P4={6,7,8,9}；补集 = 各格 candidate_elim 集，逐格与 claims **完全一致**；candidate_mark = 并集（补集之补），逐格与 claims/C op **完全一致**。
- **candidate_elim 确被蕴含**：任一 state v8 模型 ⇒ 3 种配对之一 ⇒ 该格数字 ∈ 并集 ⇒ 被删数字不可能；rule_engine Z3 8/8 entailed（state v8 ∧ claim UNSAT，4.19s）。证明不依赖连通性（G 完整为已接受事实）、不用答案、只用 5 条主提示（下 c7/c8/c9、右 r8/r9）+ r7c7=5 + 区域 1-9。
- **candidate_mark 只是 UI 工作标记**：8 条 `consistent`（ui-only），不计逻辑必然；标记数字均为状态 v8 局部可能（8 格未填；行/列/G 分量固定数字只有 5 且均不在标记内；标记与 eliminated 不交）；C 与 candidate_mark 逐格一致、不含任何被删数字、不作用于已填的 r7c7。注意：标记集是“配对并集”而非全局唯一真值（真解每格只取一个数字）；reasoning 明说“不断言剩余数字都必然可行”，诚实；不得把 C 读成逻辑必然。
- advances：state v8 eliminated={}、candidates={} → 新增 32 项逻辑删除 + 8 格候选工作集（`new_eliminations=32, candidate_ui_changes=8`）；不冲突（8 格未填、无被删数字为已有值、无 C 含被删数字）。
- 校验：rule_engine `check step-008` → ok=true、entailed=true、applicable=true、violations=[]、warnings=[]、ui_ops.ok=true（C 与 marks/elim 一致）；`apply --dry-run`（audit accept）→ **new_version=9**、base_state_consistency=sat、eliminated 8 格（32 项）、candidates 8 格、same 29 对、values 不变。verdict **accept**（待 apply → v9）。

### 11.2 rule-engine 修复复核（终版 `c42801f2`；12:20 报告）

- **R-3 已修**：`apply` 写盘前 `deep_state_check` 当前 state；探针（r7c1=1,r7c2=2，局部 ok / 全局 unsat）→ `check` ok/entailed=true 但 `applicable=false`；`apply --dry-run --audit fake accept` 被拒：`current state is not globally consistent (full model status='unsat')`，`base_state_consistency.status=unsat`（36.15s）；`--force` 不绕过。
- **R-4 已修**：`check` 增 `applicable = ok && entailed && based_on.ok && advances`；`apply` 另要求 accept 审计 + based_on + advances（可 --force）+ state 全局一致（不可 --force）。
- **R-2 已修（error）**：`probes/s7_alias2.json`（`K A=r1c1,r1c2` + `K blue=r8c4,r9c4`，两个不同已证同区组）→ `ui_ops.ok=false`，violation `different same-region groups use the same actual palette colour 'blue' via labels ['A','blue']; UI would paint them identically`，`ok=false`、`entailed=true`（claims 本身仍真）；同一组仅别名只 warning；`different_region` 覆盖按调色板索引比较。
- **D-1/D-2 已修**：12:20 报告：r3c7=3→`8+3=11`；top c6 `9,16,17,23,31,34`；bottom c1 `1,3,12,15,22,30,35`；right r7 `5,11,13,22,30,33,34`；left r6 原正确。**已核对当前报告文本（grep 0 处旧值）**。
- **R-1/R-5**：R-1 白名单仍在（非法 K 标签 error；旧 14 组版被拒）；R-5 解耦写入 §5.1（candidate-mark-only：ok=true/entailed=false/applicable=false）。
- 终版复核命令：`check step-005`（Z3 5.47s entailed）、`check step-006`（11/11 local-region 0.01s）、`check step-007`（local-clue 0.01s）、`check step-008`（8 candidate_elim Z3 + 8 candidate_mark ui-only，4.19s）、`apply step-008 --dry-run`（v9）；`validate-state --deep` 当前 v8 由唯一模型满足。

### 11.3 最终 state 摘要与交付

- **state v9 / accepted [1..8]**（终审时点，step-001..008 全部 accept+apply）：values r1c3=3, r7c1=1, r7c7=5；borders 14；same_region 29；regions.orange=G 9 格；eliminated 8 格/32 项；candidates 8 格（与 step-008 的 C/候选一致）。`apply step-008 --dry-run` 曾验证 v9 与上述完全一致；audit 接受后已正式 apply。
- 已接受且经独立审计的步：001（digit r7c1=1, border r7c1|r7c2）、002（9 组 same_region + 9 色 K）、003（r1c3=3, 2 borders）、004（A 8 格 + K blue）、005（G 9 格 + K orange，用连通）、006（11 条 G 外边界）、007（r7c7=5）、008（8 格逻辑候选删除 + UI 工作候选 + C）。
- 审计文件：`solver/audits/step-001..008.json`、`audit_full_result.json`、`no_connectivity_counterexamples.json`、`no_connectivity_alt_solution.json`、`rule_engine_probe_results.json`、`audit_step005_output.txt`、`audit_step002_output.txt` 及脚本。
- 未发现未解决问题；最终报告仍须披露 I-1（连通性是约定且不可省；无连通反例两件套）与 candidate_mark/C 的 UI-only 语义（不得读成逻辑必然/全局可行）。全部 8 步已 accept 且 state v9 已落盘；审计线收尾。
