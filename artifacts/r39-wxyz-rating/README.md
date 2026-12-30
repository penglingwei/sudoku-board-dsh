# 续三十九证据：WXYZ-Wing 难度调研 + SE 权重 4.6→6.4（2026-12-30 下午）

来源：12:19 用户「我怎么感觉 wxyz-wings 比染色 aic链还难找」→ 13:11「你调研一下网上的说法，我个人感觉大概率也是大家的感觉吧」。

## 1. 网上口径（实际抓取，2026-12-30 13:12–13:18 CST）
| 来源 | 简单着色 / 染色 | WXYZ-Wing | AIC / 链 | 结论 |
|---|---|---|---|---|
| **SudokuWiki** `Strategy_Families` + 求解顺序（`sudoku.htm`） | **Tough Strategies**（#13 Simple Colouring） | **Diabolical Strategies**（#25 WXYZ Wing，排在 X-Cycles #17、XY-Chain #18、3D Medusa #19、Jellyfish #20、UR #21–24 之后） | **Extreme Strategies**（#32 Alternating Inference Chains / AIC with Groups/ALSs/URs） | Simple Colouring **<** WXYZ **<** AIC |
| **数道场 sudojo** 技巧页（`/zh/techniques/<slug>`） | 简单着色：**关卡9 · 紫带**；X链：关卡9 · 紫带 | WXYZ-Wing：**关卡9 · 紫带**（策略: 翼；前置 XYZ-Wing） | XY链：关卡10 · 棕带；**AIC：关卡12 · 黑带** | 简单着色 = WXYZ = X链（同为 9 级）；XY链 10 级；AIC 12 级 **>** WXYZ |
| **HoDoKu** 技巧目录（`hodoku.dev/techniques.html`） | Coloring：Simple Colors / Multi Colors（独立章节） | **基础 Wings 只列 XY-Wing / XYZ-Wing / W-Wing，没有 WXYZ-Wing**；WXYZ 属 ALS/链系（ALS-XZ / ALS-XY-Wing / ALS Chain 在靠后的 ALS/Last Resort 章节） | Chains and Loops：X-Chain / XY-Chain / Nice Loop·AIC | WXYZ 不是入门翼类，至少与链/ALS 同档；不是早期技巧 |

**共识判断**：
- 「WXYZ 比简单着色难找」——**成立**：SudokuWiki 把 WXYZ 放在更高一档（Diabolical vs Tough）；HoDoKu 基础翼不收录 WXYZ；数道场两者同为 9 级但 WXYZ 前置 XYZ-Wing（更复杂）。
- 「WXYZ 比 AIC 还难找」——**不是主流口径**：SudokuWiki 把 AIC/Inference Chains 列 Extreme（高于 WXYZ 的 Diabolical）；数道场 AIC 是 12 级黑带（WXYZ 9 级紫带）、HoDoKu 把 AIC 放在 Chains and Loops（与 ALS 并列的高阶）。
- 因此把 WXYZ 从 **4.6** 调到 **6.4**：高于简单着色 5.0、X链 6.0；低于 XY链/X环 6.5、强链环 6.8、AIC 7.0。若体感仍要 WXYZ 高于 AIC，可再上调到 7.2（会再次重算）。

## 2. 权重表变更（`web/src/se-rating.js`）
- Before：`wxyz-wing: 4.6`，阶梯在 `crane(4.6)` 之后、`unique-rectangle-1` 之前；`Simple Colouring 5.0` 排在 WXYZ 之后（所以旧表认为染色更难，正是用户体感相反之处）。
- After：`wxyz-wing: 6.4`，阶梯移到 `x-chain(6.0)` 之后、`x-cycle(6.5)` 之前；`x-chain 6.0 < wxyz 6.4 < x-cycle/xy-chain 6.5 < strong-ring 6.8 < AIC 7.0`；`simple-coloring 5.0 < wxyz 6.4`。
- 完成卡「我的技巧难度」：WXYZ 翼 4.6 → 6.4（`finish-card` 用 `SE_WEIGHTS` + 正则映射）。

## 3. 重算结果（`web/src/se-ratings.js` 50 题 / `lib/puzzle-catalog.mjs` 65 题；18 题上调，无下调）
| 题 | Before | After | 说明 |
|---|---|---|---|
| Nx36 | 4.6 wxyz-wing | **5.4 finned-swordfish** | 阶梯调整后带鳍三剑鱼(5.4)先解出（仍比旧 4.6 高） |
| Nx57 | 6.0 x-chain | **6.4 wxyz-wing** | 用 X链后仍需 WXYZ → 取较高 6.4 |
| Nx66/Nx67/Nx68 | 5.4/5.4/5.6 | **6.5 wxyz-wing** | 硬核第三弹也用到 WXYZ |
| Nx69 | 6.0 x-chain | **6.4 wxyz-wing** | |
| Nx26 / Nx32 / Nx51 | 4.6 | **6.4 wxyz-wing** | |
| Nx34 / Nx45 | 4.7 crane | **6.4 wxyz-wing** | |
| Nx37 / Nx59 / Nx62 | 6.0 x-chain | **6.4 wxyz-wing** | |
| Nx61 | 5.6 finned-jellyfish | **6.4 wxyz-wing** | |
| Nx46 / Nx63 | 5.4 / 4.7 | **6.5 wxyz-wing** | |
| Nx50 | 5.0 finned-x-wing | **6.4 wxyz-wing** | |
其余 32 题分数不变（Nx25 6.5、Nx41 4.8、Nx42 5.6、Nx65 6.5、Nx70 6.6、Nx71 6.7、Nx72 6.8、Nx73/74 8.5、Nx75 9.9 等）；范围仍 4.5–9.9。

## 4. Before / After（选关卡片 SE 数值；真实页面截图）
- **Before**（线上 `08c9ac89c60b`，旧权重；真实线上页 1280×900）：`before/before-picker-qiqu.png`、`before/before-picker-hard.png`；facts `before/facts.json` —— 奇趣筛选 **Nx36 = SE 4.6**、Nx37 = SE 6.0、Nx45 = SE 4.7；硬核 **Nx57 = SE 6.0**、Nx66 = SE 5.4、Nx69 = SE 6.0。
- **After**（续三十九本地树，同视口/同筛选/同滚动）：`after/after-picker-qiqu.png`、`after/after-picker-hard.png`；facts `after/facts.json` —— 奇趣 **Nx36 = SE 5.4**、Nx37 = 6.4、Nx45 = 6.4；硬核 **Nx57 = SE 6.4**、Nx66 = 6.5、Nx69 = 6.4；未受影响的卡（Nx39 4.6、Nx40 5.4、Nx41 4.8、Nx42 5.6、Nx43 6.5、Nx44 5.0、Nx72 6.8、Nx73 8.5）保持不变。
- 并排对比：`r39-before-after-qiqu.png`（奇趣 10 卡：左 Before / 右 After）、`r39-before-after-hard.png`（硬核 Nx57/Nx66/Nx69/Nx72/Nx73 附近）。
- 完成卡：WXYZ 翼技巧难度 4.6→6.4（`finish-card.test.mjs` 断言；逻辑为纯函数权重映射，无独立截图）。

## 5. 自动化验证
- `cd web && npm test` EXIT 0：`se-rating`（权重断言 WXYZ > simple-coloring/X-chain 且 < XY-chain；Nx36/Nx32/Nx57/Nx66–69 抽查；范围 4.5–9.9）、`finish-card`（WXYZ 6.4；Nx57 6.4；Nx30+X链同分）、`logic-selection-matrix 79/79`、`hint-image` 等。
- `cd dsh/plugins/sudoku-board && npm test` EXIT 0：`puzzle-switch`（65 题目录/SE；Nx55 6.7 不变）、`classic` 等。
- E2E `--only picker` 17/17（选关卡片 SE：Nx57 6.4 / Nx36 5.4 / Nx66 6.5 / Nx25 6.5 / Nx72 6.8 / Nx73–75 8.5/8.5/9.9；aria `SE 参考 6.4`）；全量 E2E 在 R39 deploy run 验证。

## 6. 结论 / 待确认
- 已按共识实现：WXYZ 4.6→6.4（> 染色 5.0、> X链 6.0，< XY链/X环 6.5、强链环 6.8、AIC 7.0）。
- 若仍觉得 WXYZ 比 AIC 难找：可再调到 7.2（高于 AIC 7.0）并重算，等一句确认。


## 7. 线上验证（2026-12-30 13:42 CST）
- PR #68 合并 `ecc41249f4b0d48f0c2c85f8c01b34d5fdc37489` → deploy run [`52687125198`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52687125198) **success**：全量 **41 loops / 741 checks / 0 failed**（含 `picker` 17 checks），05:42:55 UTC 发布 `Deploy web from ecc4124`。
- 线上 `version.json` = **`ecc41249f4b0`**（builtAt `2026-12-30T05:30:24.777Z`）；Chrome 线上实测（`live-after/facts.json` + `live-after/r39-live-picker-*.png`，1280×900，奇趣/硬核筛选）：奇趣 **Nx36 = SE 5.4**、Nx37 = 6.4、Nx45 = 6.4；硬核 **Nx57 = SE 6.4**、Nx66 = 6.5、Nx69 = 6.4；未变项 Nx39 4.6 / Nx40 5.4 / Nx41 4.8 / Nx42 5.6 / Nx43 6.5 / Nx44 5.0 / Nx72 6.8 / Nx73 8.5 ✓ 与本地 After 一致。
