# 续三十五（R35）证据与说明：完成题目自动弹「完成卡」+ 评分口径回答

## 0. 用户原话（2026-12-29 19:56，线程 `omt_184ba390a20e9c91`，trigger `621f78f0aece54c4abca18049d41b8fa`）
> 「现在网站用的那个难度评分是和所用到的技巧有关系吗？
> 比如说我做完之后，网站评估一下我用的策略，盘算下来对应多少评分。如果这个评分比那个解答（就是标准解答）的评分高，那可能是我用了比较高难度的技巧，其实是有简单解的。
> 就类似这样的事情嘛，你给我一个弹窗嘛，就一个是我用了多少时间？然后这个数独是什么难度？然后我的技巧对应什么难度？然后一个分享按钮。
> 就是你设计一下这个卡片，完成卡片，正向激励。」

## 1. 回答：难度评分和所用技巧有关系吗？
- **有，但现在的 SE 参考分是「题目标准难度」，不是按你的实际下法。** 它用已实现的检测器按 SE 参考阶梯（由简到难）模拟一条标准逻辑解：题目参考分 = 该路径里**最难技巧的权重** + 0.1×(该最难技巧多用次数−1)，夹 1.0–11.9。
- 内置 50 题离线预算（4.5–9.9，`web/src/se-ratings.js`）；自定义/导入题在完成卡里用同一 `seRate` 现场估算（实测 80 给定 0ms、easy30 5ms、7+ 约 0.2s）。
- 所以它回答「这题按标准逻辑解有多难」，**不回答**「你用了什么技巧」——完成卡另算一栏「**我的技巧难度**」，按本局时间轴里实际用到的技巧评；两者对比就是用户说的「我的评分 vs 标准解答评分」。
- 口径细节写在完成卡底部（`data-web-finish-explain`）与 update-notes / changelog #c35。

## 2. 完成卡（`web/src/finish-card.js` 纯函数 + `app.js` 弹层）
**触发/关闭**：81 格全对（手动填最后一格 / 自动1 填完 / 逻辑工具完成都走 `isBoardSolved` 同一完成检测）→ 完成停表同时自动弹卡（仅本局 0→1 完成瞬间；mount/switch/刷新已完成盘/切题到已完成盘传 `autoOpen=false` 不自动弹）；关闭后计时条保留「完成卡」按钮可重开（含刷新后）；撤销/改盘回未完成自动关闭并解除完成态；「重做」同样关闭。header inert、Esc/×/关闭/点遮罩关闭、焦点进卡、手机 390×844 不溢出。

**卡片内容**：标题「完成！」（更高阶时「完成！ 硬核挑战成功」/更简洁时「完成！ 比标准解更简洁」）、题目、三栏统计（用时冻结 mm:ss / 题目难度 SE+档位 / 我的技巧难度+档位）、对比结论 + 正向文案、本局技巧 chips（名 + 权重 + 次数）、对比行（题目 SE ↔ 你的技巧；更高阶/更简洁/相当）、计分口径小字、「分享战绩」「关闭」。

**我的技巧难度**（取本局实际用到的技巧最大权重；`buildFinishCard` 先重放时间轴：撤销弹出上一步、重启清空、撤销「重启」恢复重启前栈、回看按当前指针、未来被新操作丢弃）：
- 逻辑工具命中应用的技巧（`逻辑工具：<按钮>（<简称[+N]>） → …` 解析，SE 参考权重）：强链环 6.8、异数环/AIC 7.0、XY链/X环 6.5、X链 6.0、带鳍鱼 5.0–5.6、BUG+1 5.6、UR1 4.6/UR2 5.0/UR 4.8、WXYZ翼 4.6、XYZ翼/W翼 4.4、Y翼 4.2、鱼 4.0–4.6、数对 3.0–3.4/三数对 3.2–3.6/四数对 3.8–4.2、区块排除 2.0、排除法 1.4、唯一余数/最后数 1.0；ALS（构建/按选区推断）= 6.5、剩余类 2.2–2.6（SE 权重表没有的扩展近似，卡片说明写明）。
- 自动1：唯一余数 1.0 / 含区块唯一位置 1.4（独立节点或并入填数后缀 `填 rXcY=d（自动1 N 格·含 M 个区块唯一位置）` 都解析；并入时计数含触发格）。
- 手动填数：在当前（操作前）盘面该格只剩 1 个合法候选 → 唯一余数 1.0；该数字在宫/行列只剩一个位置 → 排除法 1.2（宫）/1.4（行列）；**其余手动非单数填数 → 假设 / 试填 8.5**（填数默认就是假设；对应用户说的“用了高难度技巧/试数、其实有简单解”）。纯手填/无技巧记录 → 不编造技巧分，「全程独立完成」。
- 候选/全标/着色/链/候选色/双色/ALS 清除等标注操作不计技巧分。

**对比与正向激励**：你的技巧 > 题目 SE（差 >0.05）→ `harder`「挑战成功：你用了更高阶的技巧！你用了 X（分），比这道题的标准解（SE Y）更高阶——这题其实有更简单的路，你却硬核推完了！」；< → `simpler`「漂亮：比标准解更简洁！」；≈ → `same`「稳：与标准解难度相当！」；无技巧 → `manual`「全程独立完成！」；自定义题无 SE/无 givens → `rated`「完成！」不比较。

**分享**：`shareFinishCard` 有 `navigator.share` 用系统分享；否则 `copyText(shareText)` 并显示「已复制分享文案 ✓」+ 状态提示。`shareText` 含题目、用时、题目难度、我的技巧难度+前 3 个技巧、结论、站点 URL；不含完整答案。

## 3. Before / After 证据（`r35-before-after-1.png`，1280×900，真实鼠标键盘）
- **Before = 线上续三十四 `d567b2266444`**（R34 最终 live；完成只停表，无完成卡/无完成卡入口）；**After = 本地续三十五改动树**（同题/同操作/同视口；`before/`、`after/` 原始截图，`probes/before-after-facts.json` 机器读数）。
- ① 80 给定自定义题，手动填最后一格 r1c1=5（唯一余数 1.0），自定义题现场 SE=1.0：Before 只有计时「已完成」停表、无卡；After 自动弹卡：用时 00:06、题目难度 SE 1.0 · 入门、我的技巧难度 1.0 · 入门（唯一余数 1.0）、「稳：与标准解难度相当！」、分享战绩/关闭。
- ② 71 给定自定义题（`GRID71`）：全标 → 手动猜 r5c7=7（候选 [1,7] 非单数 → 假设/试填 8.5）→ 自动1 填完（唯一余数 1.0）：Before 只有计时已完成；After 自动弹「完成！ 硬核挑战成功」：题目难度 SE 1.3 · 入门、我的技巧难度 8.5 · 极限（chips：假设 / 试填 8.5、自动1（唯一余数） 1.0）、「挑战成功：你用了更高阶的技巧！…这题其实有更简单的路，你却硬核推完了！」、对比「更高阶 +7.2」。
- ③ 其他行为在 E2E `finishcard`（11 checks）验证：分享复制文案（含题目/用时/题目难度/我的技巧难度/技巧/结论/URL + 已复制提示）、关闭后计时条「完成卡」重开、撤销后入口消失/计时恢复、再次完成再弹、刷新不自动弹但可重开、手机 390×844 不溢出；`timerfinish`（16 checks）验证完成自动弹卡与刷新不弹/入口保留。
- 评分对比分支（更高阶/更简洁/相当/手动/无评分、撤销/重启/回看重放、ALS/自动1 并入、无状态不编造）由 `web/test/finish-card.test.mjs` 8 组覆盖。

## 4. 验证记录
- 单元：`web/test/finish-card.test.mjs` **8 组**通过；已接入 `web/package.json` `npm test`；`cd web && npm test` EXIT 0（含 next-hint/solver/logic-tools/se-rating 等全部）。日志 `logs/r35-webtest.log`、`logs/r35-finish-card-test.log`。
- E2E：新增 `finishcard` **11 checks**；`timerfinish` **14→16 checks**（自动弹卡/刷新不自动弹/完成卡入口）；`auto1` 11 checks、`a1hl` 8 checks 增加 `closeFinishCard()`（自动1 把盘做完会弹完成卡→测试先收卡再撤销/导出，真实用户同样操作）；其余 loops 回归。
  - 本地全量首跑：**38/40 loops · 710 checks · 2 failed**（仅 `auto1`/`a1hl`：完成卡自动弹出遮挡了随后的导出/撤销点击；`logs/r35-e2e-full-prefix.log`）→ 加 `closeFinishCard()` 后重跑 `auto1,a1hl`：**2/2 loops · 19 checks · 0 failed**（`logs/r35-e2e-auto1a1hl.log`）→ 合计 **40 loops / 725 checks / 0 failed**。
  - 定向 `auto1,a1hl,timerfinish,finishcard`：**4/4 loops · 46 checks · 0 failed**（`logs/r35-e2e-targeted.log`）；`finishcard,timerfinish` 27 checks 通过（`logs/r35-e2e-targeted1.log`）。
  - CI deploy run 全量 `check:tools` 结果与日志见 §5 / PR #64 评论（以 CI 绿 + live-after 为准）。
- 改动文件：`web/src/finish-card.js`（新）、`web/src/app.js`、`web/styles.css`、`web/src/update-notes.js`、`web/changelog.html`、`web/test/finish-card.test.mjs`（新）、`web/package.json`、`web/scripts/tool-loop-check.mjs`、`README.md`、`web/README.md`、`dsh/plugins/sudoku-board/README.md`、`.agents/skills/sudoku-board-dev/SKILL.md`（11be）、本 artifact。
- 未改 `lib/techniques.mjs` / `lib/logic-tools.mjs` / 插件客户端 `client.js`；「逻辑」工具、求解器、计时停表语义不变。

## 5. 线上验证（live-after，已回填）
- 合并：PR [#64](https://github.com/penglingwei/sudoku-board-dsh/pull/64) → merge commit **`6e445f083395418658af3ac0ab960e6d8c3f889f`**（20:49 CST）；部署 run [`52524208137`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52524208137) **success** → 线上 `version.json` = **`6e445f083395`**（21:03 CST 起）。
- 线上 live-after：`r35-capture.mjs https://penglingwei.github.io/sudoku-board-dsh/ live-after` + `EXPECT_VERSION=6e445f08 node probe-r35-live.mjs` → **9/9 PASS**（`probes/live-after.json`、`logs/live-probe.log`、`live-after/`）：
  - ① 80 给定自定义题：填最后一格 → 自动弹卡；用时 mm:ss、题目难度 `SE 1.0 · 入门`、我的技巧难度 `1.0 · 入门`（唯一余数 1.0）、判定 same「稳：与标准解难度相当！」、计时已完成停表；
  - ② 71 给定自定义题：猜 r5c7=7（假设/试填 8.5）+ 自动1 填完 → 自动弹「完成！ 硬核挑战成功」；`SE 1.3 · 入门` vs `8.5 · 极限`、chips「假设 / 试填 8.5」「自动1（唯一余数） 1.0」、判定 harder、对比「更高阶 +7.2」；
  - ③ `version.json == 6e445f08`、changelog 含 `#c35`/续三十五/完成卡/我的技巧难度/假设·试填/更高阶 且无占位符、meta 线上信息回填、index meta 与 version 一致、与本地 After 关键读数一致。
- CI（deploy run `52524208137`）：web/plugin `npm test` 通过；`check:tools` 全量 **40 loops / 725 checks / 0 failed**；`Publish to gh-pages` 成功；run **success**。摘要 `logs/r35-ci-e2e-summary.log`。
- 回填提交仅含 `artifacts/`（+ 根目录 probe 脚本移入 `probes/`），不触发重新部署；live 版本以 `version.json` 为准。

## 6. 已知边界（如实）
- 「我的技巧难度」按本局时间轴可记录的操作统计：心里想但没在逻辑工具/自动1/填数里体现的技巧不会被算入；纯手填单数仍按唯一余数/排除法，手动非单数按假设/试填 8.5。
- 状态导入/刷新后时间轴从导入/开始起算（草稿保留的完整时间轴含状态可重放；缺失状态的旧草稿只统计可追溯标签，手动填数不编造）。
- 手动删错/删多候选导致逻辑工具未命中时按实际命中计；多技巧同时命中（简称 `+N`）按首项权重。
- 题目 SE 是自算参考分（非官方 Sudoku Explainer 实现）；自定义题现场 `seRate` 正常 ≤0.3s、极端自定义盘可能更慢。
- 分享为系统分享或复制文案，未生成图片卡；真机触摸未手测。
- 右边栏插件对齐（含计时/完成卡/求解器/题库/SE/导入导出）顺延为续三十六；续三十三待处理项沿用。
