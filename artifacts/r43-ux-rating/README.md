# 续四十三 · 体验参考分（多找共识 + 考虑用户体验的评分）

> 用户 12-30 14:02：「你改一下，多找点共识，我感觉数独圈太老气了，统一的评分系统也没有，现有的评分系统也完全不考虑用户体验。」

## 1. 调研：数独圈到底有没有统一评分？现有系统差在哪

| 来源 | 是什么 | 与本需求相关的结论 |
|---|---|---|
| [arXiv:1403.7373](https://arxiv.org/abs/1403.7373) · Radek Pelánek (2014) | 《Difficulty Rating of Sudoku Puzzles: An Overview and Evaluation》——1700+ 题、数百名真人解题数据上评估多种难度指标 | ① 现有指标多是 ad hoc / 凭经验，没有经过系统评估；② 预测**人类用时**最好的是「人解模型」；③ 难度来自两处：**单步逻辑复杂度** + **步骤间依赖结构**（还有没有别的可走步 / 是否被迫顺序推进）；只取「最难技巧」（Serate）只解释一部分；④ Serate 的权重表本身就是作者/工具经验（如 Sudoku Explainer 的 20+ 技巧档位）。 |
| [arXiv:2507.21137](https://arxiv.org/abs/2507.21137) · Arman Eisenkolb-Vaithyanathan (2025, v2 2026) | 《Toward a Universal Characterization of Sudoku Puzzle Difficulty》——对比 5 个网站（NYT、Sudoku.org.uk、Extreme Sudoku、Sudoku of the Day、Sudoku of the Day UK）的难度标签与两套新指标 | ① 目前**没有统一评分**：各站等级是各自口径；② 5 站里 4 站与「**人解 Nishio 步数**（模拟人用 4 种策略 + 试探）」「SAT 子句长度分布（给定数与位置结构）」对齐；③ Extreme Sudoku 是反例：不同等级甚至有**给定格完全相同**的题（构造相同却标不同难度）；④ 论文自己也只能提出 3 档「Universal Easy/Medium/Hard」的启发式分箱——统一标准仍是开放问题；⑤ 人对策略的**使用/卡住次数**比只看技巧名更贴近难度。 |
| [arXiv:1208.0370](https://arxiv.org/abs/1208.0370) · 《The Chaos Within Sudoku》(2012) | 把数独映射成连续动力系统 | 难度与混沌/暂态行为相关，不是单一技巧决定的；**算法难度 ≠ 人类体感**。 |
| [arXiv:1810.03742](https://arxiv.org/abs/1810.03742) · 《Problem Solving at the Edge of Chaos》(2018) | 随机数独的统计力学 | 存在难度峰值/相变；约束临界处最难。 |
| [SudokuWiki Strategy Families](https://www.sudokuwiki.org/Strategy_Families) · 数道场关卡分级 · HoDoKu | 技巧共识底表 | 技巧族大致共识：单数 < 数对/区块 < 鱼 < 翼 < 染色 < 链/环/AIC/ALS；WXYZ 在 SudokuWiki 属 Diabolical、数道场关卡 9 紫带，AIC 属 Extreme/关卡 12 黑带 → **共识仍是 WXYZ < AIC**；但 WXYZ 是 4 格多格翼、找牌成本明显高于单链/染色。 |

**共识结论（为什么不是只给 WXYZ 调一个数）**
1. 数独圈**没有**统一评分，各站/各工具都是经验口径；照搬任何一家都不算「共识」。
2. 但两篇实证论文 + 技巧分级指向同一件事：**难度 = 技巧共识 × 人做起来的负担**——单步有多难 + 要做多少步/卡多少次 + 要不要在大候选里反复找牌。
3. 因此这次不是把某个权重从 6.4 改到 7.x 了事，而是把评分升级成**双轴**：
   - **SE 参考分（技巧共识）**：保持原口径（最难技巧权重 + 0.1×(多用次数−1)），用来和「我的技巧难度」同口径对比；
   - **体验参考分（UX）**：技巧共识 + **体验负担**，按真人做题的卡点/工作量/扫描/找牌成本加权，作为选关与难度展示的主分。

## 2. 实现（`web/src/se-rating.js`）

```
baseScore  = 现有 SE 技巧共识分（1.0–11.9，保留 1 位；WXYZ 6.4 / AIC 7.0 / 强制 8.5 / 回溯 9.6 不变）
uxAdd      = 仅 baseScore ≥ 4.0 时叠加（<4.0 的简单题 uxAdd=0，原分不变）：
  work  = 0.04 × min(steps−1, 15)                 // 连招/总步数负担（≤0.60）
  gates = 0.20 × min(max(0, hardSteps−1), 4)      // 硬技巧（权重≥5.0）卡点次数，首次已计入 base（≤0.80）
  deep  = 0.10 × min(max(0, deepSteps−1), 3)      // 深链/环/AIC（权重≥6.5）步数（≤0.30）
  scan  = 0.30 × clamp((emptyStart−24)/24, 0, 1)  // 开局空格/扫描负担（24 空→0；48+ 空→0.30）
  spot  = max(SE_UX.spot[用过的技巧])             // 找牌成本：WXYZ 0.50 / AIC·AIC环·强制·回溯 0.30 / XY链·强链环 0.25 / X环·简单着色 0.15
  uxAdd = round(work+gates+deep+scan+spot, 1)
uxScore = clamp(1.0, 11.9, round((baseScore + uxAdd)×10)/10)
```

- 数据：`web/scripts/gen-se-ratings.mjs` 重算 `web/src/se-ratings.js`（50 题，新增 `uxScore/uxAdd`）；`dsh/plugins/sudoku-board/scripts/gen-puzzle-catalog.mjs` 重算 `lib/puzzle-catalog.mjs`（Nx01–Nx65，新增 `uxScore/uxAdd/uxLevel`）；`gen-*-check` 测试守住不漂移。
- 展示：
  - **选关卡片**：右上两枚徽标——绿色「体验 x.x」+ 蓝色「SE x.x」；aria 同时带「体验参考 8.2」「SE 参考 6.4」；title 写明 `体验参考 8.2（技巧共识 6.4 + 体验负担 1.8）`；底部说明解释两分来源/自算非官方（`web/src/app.js`、`web/styles.css`）。
  - **完成卡**：新增绿色「体验参考 8.2 · 大师 · 体验参考 8.2（技巧共识 6.4 + 体验负担 1.8；…）」行；原来的「题目难度 SE 6.4」「对比口径」保持不变（`web/src/finish-card.js`、`web/src/app.js`）。
  - **说明 / 更新日志 / README**：写明双轴定义、调研来源与公式（`[data-web-help-rating-note]`，见续四十四分章节）。
- 口径：完成卡判定「更高阶/更简洁/相当」仍用 **SE 技巧共识分 ↔ 我的技巧难度**（同为技巧最大权重）；体验参考分是难度展示/选关辅助，不拿来和用户技巧分混比。

## 3. 校准结果（50 题，`web/src/se-ratings.js`）

| 题 | 关卡 | 技巧共识 SE | 体验参考 UX | uxAdd | 组成（work/gates/deep/scan/spot） | 说明 |
|---|---|---|---|---|---|---|
| Nx25 | 宗师③ | 6.5 | **7.7** | +1.2 | .6/0/0/.3/.25 | XY链，深链找牌 + 长步数 |
| Nx36 | 奇趣① | 5.4 | **6.3** | +0.9 | .6/0/0/.3/0 | 带鳍三剑鱼 |
| Nx41 | 奇趣② | 4.8 | **5.7** | +0.9 | .6/0/0/.3/0 | 唯一矩形 |
| Nx57 | 硬核 | 6.4 | **8.2** | +1.8 | .6/.4/0/.3/.5 | WXYZ：找牌 0.5 + 3 个硬卡点 |
| Nx66 | 硬核 | 6.5 | **8.7** | +2.2 | .6/.8/0/.3/.5 | WXYZ：5 个硬卡点 |
| Nx69 | 硬核 | 6.4 | **8.2** | +1.8 | .6/.4/0/.3/.5 | WXYZ |
| Nx72 | 硬核 | 6.8 | **9.2** | +2.4 | .6/.8/.2/.3/.5 | 强链环 + 7 硬步 + 3 深步 |
| Nx73/74 | 硬核 | 8.5 | **10.7 / 10.6** | +2.2/+2.1 | 强制链 | 试错后仍有多卡点 |
| Nx75 | 硬核 | 9.9 | **11.9** | +2.5 | 回溯 | 触及上限 |

- 范围：技巧共识 4.5–9.9；体验参考 **5.4–11.9**；WXYZ 题（Nx57 8.2 / Nx66 8.7）体验分高于纯 XY链 Nx25（7.7）——把「4 格翼难找 + 硬卡点多」显式算进去，而不是只靠共识权重把 WXYZ 抬到 AIC 之上（共识仍是 WXYZ < AIC，技巧共识分保持 6.4 < 7.0）。
- 简单题（base<4.0）不变：80 给定自定义题 1.0、71 给定自定义题 1.3。

## 4. Before / After（真实页面 1280×900；Before = live 续三十九 `ecc41249f4b0`，After = 本批本地树同场景）

**选关卡片：只显示 SE 技巧分 → 体验参考 + SE 技巧共识双徽标**
![picker](r43-before-after-picker.png)

左：Before 卡片右上只有「SE 6.4」（Nx57）。右：After 绿色「体验 8.2」+ 蓝色「SE 6.4」并列；Nx25 体验 7.7 / Nx66 8.7 / Nx72 9.2 / Nx75 11.9；底部说明解释两分来源。facts：`before/before-facts.json`、`after/after-facts.json`（after：Nx57 ux=体验 8.2 / se=SE 6.4；Nx36 体验 6.3 / SE 5.4；Nx72 体验 9.2 / SE 6.8；Nx75 体验 11.9 / SE 9.9；hint 含「体验参考分」「技巧共识分」）。

**完成卡：只显示 SE 参考分 → 增加体验参考行（对比口径不变）**
![finish](r43-before-after-finishcard.png)

左：Before 只有 题目难度 SE 1.0（自定义题）；无体验行。右：After 保留 SE 1.0 与对比「题目 SE 1.0 ↔ 你的技巧 1.0（相当）」，新增绿色「体验参考 1.0 · 入门 · 体验参考 1.0（技巧共识 1.0；卡点/工作量/扫描/找牌成本，自算非官方）」；说明文字补充体验参考分定义（自定义简单题 uxAdd=0，故数值仍 1.0；内置难题见上表 Nx57 8.2 等）。

## 5. 验证

- `cd web && npm test` → EXIT 0：`se-rating` 新增断言（构造简单题 uxAdd=0；50 题 uxScore∈[score,11.9]、1 位小数、=min(11.9, score+uxAdd)；范围 5.4–11.9；WXYZ Nx57 8.2 > Nx25 7.7；Nx72 9.2；Nx73/74 10.7/10.6；Nx75 11.9；live 与生成表一致；`SE_UX.spot['wxyz-wing'] > aic`）；`finish-card` 新增 Nx57 `puzzleUxScore=8.2 / puzzleUxText=体验参考 8.2 · 大师 / note 含体验负担 1.8`；其余全过。
- E2E 本地：`picker` **18/18**（新增续四十三体验分断言：50 卡 `体验 x.x`、各题值、aria `体验参考 8.2`、title `技巧共识 6.4 + 体验负担 1.8`、底部说明）；`finishcard` **11/11**（新增 `data-web-finish-puzzle-ux`：80 给定 `体验参考 1.0 · 入门`、71 给定 `体验参考 1.3 · 入门`）；全量 **41 loops / 750 checks** 由 deploy `52694916980` 验证（0 failed；本批新增 5 项：picker +1 / solver +3 / als +1）。
- 生成器 `--check`：`gen-se-ratings`、`gen-puzzle-catalog` 均可重跑一致。

## 6. 局限（诚实说明）

- 体验负担的系数（0.04/0.20/0.10/0.30/找牌表）是按两篇论文的**定性结论** + 本站题感定的启发式，不是对 1403.7373 真人数据集的回归拟合（该数据集未随论文公开）；因此它是「自算 UX 向参考分」，不是统一标准，也不宣称能精确预测每个人的用时。
- 「找牌成本」只按技巧族给固定加成（WXYZ 最高），没按具体盘面位置/候选密度逐格算；「依赖结构」用硬卡点次数 + 总步数 + 深链步数近似，未逐层数可走步分支。
- 扫描负担用开局空格数近似（24 空以下 0，48 空以上封顶 0.30）；内置题多为 56–57 空，所以固定 +0.30。
- 完成卡对比仍按技巧共识口径（避免 UX 分与用户技巧分混比）；若想让完成卡也按体验分对比，需要给用户侧也做体验负担模型（另案）。
- 未来可做：开放「体验分怎么算」明细弹层；找牌成本做盘面级估算；用真人用时数据拟合系数。

## 7. 上线验证（deploy 52694916980）

- 功能修订：PR #70 head `8bc30b0f` → merge `dd9e8439ad04`；deploy `52694916980` **success**（41 loops / **750 checks** / 0 failed；含 R43/R44 新增 5 项断言：picker +1、solver +3、als +1）；`version.json` = `dd9e8439ad04`。
- fetch（`live-after/fetch-verify-r43.json`）：`app.js` 928 KB 含 `体验参考`、`data-web-solver-top`、`data-web-help-chapter`、`评分（续四十三）`、`命中：ALS-XY-Wing`/`als:execute`、`数环`（UTF-8 与 `\u` 转义双查）；`changelog.html` 含 `id="c43"`。
- live 探针（`live-after/live-after-facts.json` + `live-after-picker.png`、`live-after-finishcard.png`）：选关卡片双徽标实测 Nx57 体验 8.2 / SE 6.4、Nx66 8.7 / 6.5、Nx72 9.2 / 6.8、Nx25 7.7 / 6.5、Nx36 6.3 / 5.4、Nx75 11.9 / 9.9；aria 含「体验参考 8.2」；完成卡 `[data-web-finish-puzzle-ux]` = 「体验参考 1.0 · 入门 · 体验参考 1.0（技巧共识 1.0；…）」；SE 1.0 对比口径不变。
- 回填：本段/README/`web/changelog.html`（占位 `__LIVE_SHA__/__DEPLOY_ID__` → `dd9e8439ad04`/`52694916980`、断言数 746→**750**、solver 17→**20**）随 artifact/docs 回填提交上线（再次触发部署重新发布静态页，`app.js` 不变；最终 `version.json` = 回填提交 sha，见 PR #70 评论）。
