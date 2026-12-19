# 混沌数独逻辑线协作协议（MaEw / Double-Stuffed Crust #1）

本文件是 `rule-engine`、`deduction-agent`、`logic-auditor` 的共享契约；lead 负责 UI 命令层与最终整合。

## 目录与写入范围（避免并发写冲突）

- `solver/rule_engine.py`、`solver/state.json`、`solver/reports/rule-engine.md`：**rule-engine 独占**。
- `solver/steps/step-NNN.json`、`solver/reports/deduction.md`：**deduction-agent 独占**。
- `solver/audits/step-NNN.json`、`solver/reports/audit.md`：**logic-auditor 独占**。
- `analysis/`：lead 的草稿区（`analysis/solve_regions.py` 等可读，不要改）。
- `.browser/`、`scripts/`、`.agents/skills/`：lead 独占。

## 题目事实

- 9×9；解是拉丁方阵（每行、每列 1-9 各一次）；**无 3×3 宫**。
- 另有 9 个连通的 9 格区域（4-邻接），每区 1-9 各一次；区域布局未知，解题者需自己确定。
- 外圈 40 个提示（36 主 + 4 第二）是装饰文本，网站不校验；逻辑规则如下：
  - 主提示：从该边相邻格开始，沿行/列朝盘面内计数，到**第一道区域边界**为止的连续格数字之和（含起点，不含边界后的格）。
  - 第二提示（仅 top c6=28、right r7=16、bottom c1=25、left r6=17）：从同一相邻格开始，累计到**第二道区域边界**为止的数字之和（即第一段 + 第二段）。
  - 方位：上边向下、下边向上、左边向右、右边向左。
- 坐标：`r1c1`..`r9c9`；`rNcM|rNcM'` 表示两个相邻格之间的边（共享边）。主提示数组 c1..c9：
  - top `[20,19,3,8,7,11,12,13,20]`，second `c6=28`
  - right `[12,17,8,5,9,14,11,19,16]`，second `r7=16`
  - bottom `[10,9,26,17,11,17,25,11,9]`，second `c1=25`
  - left `[11,23,11,14,9,10,1,13,14]`，second `r6=17`
- 已知 API 解（仅供参考/核对，不得作为逻辑推演未经证明的前提）：
  ```
  563874291
  891235746
  746592318
  374619825
  925487163
  287361459
  138926574
  652148937
  419753682
  ```
- 已有一个假设解固定时求出的区域划分（见 `analysis/solve_regions.py`，待 rule-engine 独立复核）：
  ```
  AABBBBCCC
  AAAAABCCC
  AADDBBCEC
  DDDBBFEEC
  DFFFFFGEE
  DDHFFFGEE
  DHHIIIGEE
  HHHIIIGGG
  HHHIIIGGG
  ```
  注意：这是「先知道解」推出来的，不能直接当前提；真实推演需从规则+提示出发。

## 逻辑状态 `solver/state.json`

由 rule-engine 维护/生成；deduction 与 auditor 只读。建议结构（字段可增，但不要改名）：

```json
{
  "version": 1,
  "puzzle": "MaEw",
  "values": "000000000000000000000000000000000000000000000000000000000000000000000000000000000",
  "candidates": {},
  "same_region": [],
  "different_region": [],
  "borders": [],
  "regions": {},
  "accepted_steps": []
}
```

- `values`：81 位字符串，0=空；或 9×9 数组（二选一，保持稳定并写进文档）。
- `candidates`：`{"r1c1":[1,2,3]}`，默认空=未标记；表示当前工作候选（显示用）。
- `same_region`：`[["r1c1","r1c2"], ...]`，已证明「同属一个区域」的格对（传递闭包由规则机维护）。
- `different_region`：`[["r1c1","r2c1"], ...]`，已证明「不同区域」的格对。
- `borders`：`[["r1c1","r2c1"], ...]`，已证明存在的相邻区域边界；等价于相邻 `different_region`，单独保留用于 UI `B`。
- `regions`：可选，`{"A":["r1c1", ...], ...}`；完整确定一个区域时记录。

## 单步推演 `solver/steps/step-NNN.json`

deduction-agent 每次只产出一个 step，必须能独立验证。建议结构：

```json
{
  "step": 1,
  "title": "一句话结论",
  "based_on": {"state_version": 1, "accepted_steps": 0},
  "claims": [
    {"kind": "digit", "cell": "r7c1", "value": 1},
    {"kind": "border", "cells": ["r7c1", "r7c2"]},
    {"kind": "same_region", "cells": ["r1c1", "r1c2"]},
    {"kind": "different_region", "cells": ["r1c1", "r2c1"]},
    {"kind": "candidate_elim", "cell": "r1c1", "digits": [4, 7]},
    {"kind": "candidate_mark", "cell": "r1c1", "digits": [1, 2, 3]}
  ],
  "reasoning": "可核查的推理，含必要的分情况/排除；不要引用 API solution 作为前提。",
  "ui_ops": [
    {"cmd": "F", "script": "r7c1=1"},
    {"cmd": "B", "script": "r7c1|r7c2"},
    {"cmd": "K", "script": "A=r1c1,r1c2"},
    {"cmd": "C", "script": "r1c1=123"}
  ]
}
```

- `claim.kind` 语义：
  - `digit`：该格必须是该值。
  - `border`：两个相邻格之间存在区域边界（蕴含 `different_region`）。
  - `same_region`：列出的格同属一个区域（应连通；非相邻需由路径连接）。
  - `different_region`：列出的格不同区域（相邻时可直接给 `border`）。
  - `candidate_elim`：这些候选在该格逻辑上不可能（必须被蕴含）。
  - `candidate_mark`：仅 UI 工作标记，不宣称逻辑必然；但仍必须与「该格可能值」相容（不能把已被排除的值标回来）。
- `ui_ops` 只使用最小命令集（lead 实现）：
  - `F <cell>=<digit>` 填数（0/空=清除）
  - `C <cell>=<digits>` 设置候选（如 `C r1c1=123`；空=清除）
  - `K <color>=<cells>` 设格子颜色（区域标识，如 `K A=r1c1,r1c2` 或 `K blue=...`，最终以 lead SKILL 为准）
  - `B <edge> ...` 画边界（如 `B r1c1|r1c2 r2c1|r2c2`）
  - 多个 op 可合并；`ui_ops` 应覆盖 claims 的可视化（同区同色、边界画线、数字/候选落盘）。
- 推演要求：**不得循环论证**；不得把「答案如此」当理由；分情况需验证所有分支；一步应比当前状态严格增加信息（或明确说明是整理性步骤且仍推进）。

## 规则机 `solver/rule_engine.py`

至少提供：

```
python3 solver/rule_engine.py init
python3 solver/rule_engine.py validate-state [--state solver/state.json]
python3 solver/rule_engine.py check solver/steps/step-001.json
python3 solver/rule_engine.py apply solver/steps/step-001.json   # 可选：仅 audit=accept 后由 lead/rule-engine 调用
```

`check` 输出 JSON（stdout 可解析），至少含：

```json
{"ok": true, "entailed": true, "violations": [], "warnings": [], "claims": [{"index":0,"kind":"digit","status":"entailed|consistent|contradiction|unproven","reason":"..."}]}
```

- **本地规则检查**：数独行列冲突、候选与数字冲突、区域大小/连通/重复数字、已知边界/同区关系矛盾、提示与已知边界/数字的一致性。
- ** entailment / 反例**：如果只检查「不矛盾」，不足以称逻辑推演；对每个 claim 应尽量判定 `state ∧ ¬claim` 是否 UNSAT（证明必然），或给出反例模型。规则机可用 Z3（已安装），也可用求解搜索；完整题目建模成本高时，至少对局部 claim 给出可复现证明或明确标 `consistent`/`unproven`，由 auditor 复核。
- **UI 接口**：把 `ui_ops` 规范化/校验（命令语法与 claims 一致）；后续 lead 的 `sudoku.mjs` 会消费这些 ops，实现页面同步。
- 已知解不得作为 `check` 的隐藏前提；若要用于 sanity check，请显式标记为 `oracle` 模式并单独输出。

## 审计 `solver/audits/step-NNN.json`

logic-auditor 独立审核后写：

```json
{
  "step": 1,
  "verdict": "accept | reject | revise",
  "checks": [
    {"index": 0, "kind": "digit", "valid": true, "reason": "独立核验..."}
  ],
  "advances": true,
  "progress": "本步新增了哪些确定信息；为什么不是复述",
  "issues": [],
  "suggested_fix": ""
}
```

审核要点：claim 是否真的由规则+当前状态推出；是否偷偷用了未证明前提/答案；分情况是否穷尽；是否与当前状态冲突；是否真推进（新增确定信息、缩小搜索空间）；UI ops 是否与 claims 一致；是否重复已有结论。auditor 必须自己验证（独立建模/反例搜索/手工推演均可），不能只复述 rule-engine 的输出；若 rule-engine 标 `unproven`，auditor 需判断 deduction 的证明是否成立。

## 验收目标（本轮）

1. rule-engine：规则机可运行；`validate-state` 对初始状态通过；`check` 至少能验证并证明一个真实初始步；写明 40 提示的机器可读约束与区域约束实现/局限；给出 `ui_ops` 规范。
2. deduction-agent：从初始状态给出至少 1 个**真实、非平凡、可推进**的 step（优先 `r7c1=1` + 相邻边界这类强制结论，但不限于此；若能继续给后续 step 更好）；所有 step 经 auditor accept；不使用 API 解作前提。
3. logic-auditor：至少完成对首个 step 的独立审计；并复核 rule-engine 的规则形式化/关键 claim 是否成立；对「瞎编/循环/不推进」明确 reject。
4. 最终由 lead 把 accepted step 的 `ui_ops` 映射到页面命令，并在真实页面演示（填数/候选/颜色/边界）。

## 沟通

- 每个 agent 完成后向 lead 发关键结论与文件路径；需要其他角色配合时先写文件再 message lead 转达。
- 不要抢写别人的文件；有冲突以 lead 协调为准。
