# 续三十四（R34）证据与说明：完成题目自动停止计时（只停表）+ 数独求解器改为按当前盘面给下一步提示

## 0. 用户原话（2026-12-29，线程 `omt_184ba390a20e9c91`）
- 19:03 `c7d75c4312b3574da3a84d57b3fce2dd`：「**增加功能，完成题目后，停止计时**」
- 19:04 `55b0b82c6ae5f145038c973d86494fc3`：「**这时候停止计时就不用灰色棋盘和继续按钮了，你要理解“计时”按钮的意义**」
- 19:07 `47e188445882b92b861b9c6db500795f`：「**数独求解器应该是根据当前盘面状态给出下一步的提示**」

三句分开实现：① 81 格全对 → 自动停表并冻结；② 完成停表 ≠ 用户主动暂停——不灰盘、不出「继续」、不进入 paused；「计时」按钮仍是用户主动暂停/继续；③ 求解器按当前盘面（已填 + 候选 + 试填校验）给下一步提示（技巧/理由/填或删），不再直接给完整答案。

## 1. 行为规格（已测）

### A. 完成题目自动停止计时（只停表）
| 场景 | 行为 |
|---|---|
| 81 格全对（81 格 1–9 且行/列/宫无重复） | 计时冻结：`timerFinished=true`、`paused=false`；胶囊 `✓ 已完成 00:15`（`.timer-bar.is-finished`，浅绿）；暂停按钮 **disabled**、aria「已完成，计时已停止」；状态提示「已完成：计时已停止（用时 00:15）」；用时写入本题 `timerMap` |
| 完成态等待 | 秒数冻结（2.3s 不变）；**无** `.timer-paused-overlay`、**无**中间「▶ 继续」；盘面 `filter:none`、`hostPaused=false`（不灰盘） |
| 完成态点计时按钮 | 按钮禁用 → 不进入暂停/不灰盘/无继续；完成态 `visibilitychange hidden` 后退到后台 → 仍 `paused=false`、`finished=true`、无覆盖层；回前台仍停表 |
| 撤销最后一格 / 清除 / 重做回未完成 | `timerFinished=false`、`paused=false`、状态「已完成状态已撤销：计时继续」；从冻结值继续累计（不重置）；按钮恢复「暂停计时」；之后点暂停仍是原语义（灰盘 + 中间「▶ 继续」+ 胶囊「已暂停」），点「继续」恢复 |
| 刷新已完成盘面 | 仍 `finished=true`、`已完成`、按钮禁用、冻结、不灰盘、无继续（mount/switch effect 在计时基准初始化后按当前盘面重新同步） |
| 未完成时手动暂停 | 与续二十三完全一致：灰盘 + 继续 + 后台自动暂停；`timerpause` 24 checks 0 failed 回归 |

实现：`web/src/app.js` 新增 `timerFinished`/`timerFinishedRef`（与 `timerPaused` 分开）+ `syncTimerCompletion`；`handleEditorState` 用 `next-hint.js` 的 `isBoardSolved(ed.values)` 检测完成；`pauseTimer`/`resumeTimer`/`toggleTimerPause` 在 `timerFinished` 时直接返回；tick effect 依赖 `[timerPaused, timerFinished]`；mount/switch effect 在初始化基准后按 `liveStateRef` 当前盘面再同步一次；`runImportRecord` 重置完成态；`styles.css` `.timer-bar.is-finished`（含深色）。

### B. 数独求解器 = 当前盘面下一步提示
新增纯函数 `web/src/next-hint.js`（`nextStepHint({values,candidates,givens})`，另导出 `isBoardSolved`/`checkBoard`/`legalCandidates`）。判定顺序：
1. **盘面结构**：同行/列/宫重复、空格零合法候选（矛盾格）→ `invalid`，指出问题格，要求先撤销/清除；给定被改动 → `invalid`。
2. **试填与唯一解不符**（有 ≥17 个给定、可求唯一解时）：逐格比对当前已填 → `wrong`，列出试填格（如 `r1c3=5`）并建议撤销；**不输出正确数字**（不出现 `r1c3=7`）、不输出技巧/填删。
3. **81 格全对** → `done`（「已完成：81/81 全部正确，没有下一步提示（计时已停止）」）。
4. **逻辑阶梯**：`SE_LADDER` 由简到难（`se-rating.js` 的权重阶梯）+ `lib/techniques.mjs` 的 `detectTechnique`，state = 当前 `values` + 当前候选标记（`autoCandidates:'missing'`：已有标记保留、未标候选的格自动补合法候选；`cleanCandidates:true`：清理与已填数字冲突的过期候选）→ 第一个有填/删的成立技巧 → `hint`：技巧中/英文名 + 引擎 `matches[].explanation`（≤3 条）+ 填/删 chips。
5. **7+ 逻辑卡死**（阶梯无单步）→ `fallback`：报「逻辑阶梯按当前盘面暂未找到单步（本题可能属 7+ 强制链/回溯级）」，从唯一解取**第一个空格**给一格提示（`先填 r2c1=8（来自唯一解；只给这一格，不给完整答案）`）；不展示完整解。
6. **无给定且数字不足、推不出唯一解** → `invalid/no-step`，不硬猜。

`openSolver` 改为读 `liveStateRef.current` 的 `editor.values` + `editor.candidates` + `base.givens`（合并 `parsed.model.state.values` 兜底）；弹层改为下一步提示（`data-web-solver-result = hint | fallback | wrong | done | invalid`，`data-web-solver-technique`、`data-web-solver-place`、`data-web-solver-elim`、`data-web-solver-wrong`），移除 81 格完整解网格（原 `data-web-solver-cell`）与「复制完整解（81 位）」；按钮「复制下一步提示」/「复制提示」复制 `copyText`（下一步文本，非 81 位答案）；说明弹层/手机「更多 → 数独求解器」入口、Esc 关闭、只读不改盘不变；「逻辑」工具不是求解器的文案保留。

## 2. Before / After 证据（`r34-before-after-1.png`，1280×900，真实鼠标键盘）
- **Before = 线上续三十三 `519d49520dc8`**（R33 最终 live，18:31 CST 起）；**After = 本地续三十四改动树**（同题/同操作/同视口；`before/`、`after/` 原始截图，`probes/before-after-facts.json` 机器读数）。
- ① 完成停表：Before 填完最后一格仍「⏱ 计时中 00:16」，2.1s 后 00:18（继续走秒）；After `✓ 已完成 00:15`，2.1s 后仍 00:15，按钮禁用、状态「已完成：计时已停止」。
- ② 完成停表 ≠ 暂停：Before 完成后点计时按钮 → 灰盘 + 中间「▶ 继续」（paused=true、overlay=true、filter grayscale）；After 完成态按钮禁用、无灰盘/无继续/无覆盖层；撤销回 80 格后点计时按钮仍正常暂停（灰盘 + ▶ 继续）——「计时」按钮仍是用户主动暂停/继续。
- ③ Nx25 求解器：Before 标题「数独求解器（独立入口，不是逻辑工具）」+ 81 格完整解 +「复制完整解（81 位）」；After「数独求解器 · 下一步提示」→「下一步：唯一余数（Naked Single）→ 填 r3c4=6」+「r3c4 只剩候选 6」+ meta 24/81；cells=0、fullAnswer=false。
- ④ Nx57 试填 r1c3=5：Before 仍给 81 格完整解（忽略试填）；After `wrong`：试填 r1c3=5 与唯一解不符、先撤销；无技巧/填删、不出现 r1c3=7；撤销回 24 格后 → `hint` 唯一余数 填 r4c8=5。
- ⑤ Nx73 卡死态（`web/test/fixtures/r34-nx73-stalled.json`，38 格 + 43 候选）：Before 81 格完整解；After `fallback`「逻辑阶梯暂无单步」→ 只给一格 `r2c1=8`（不展示完整答案）。
- ⑥ 补充：Nx73 初始盘第一步 = 区块排除法（只删 7 候选，不填格）；候选标记参与（r3c4 候选只留 6 → 唯一余数；删掉 6 → 不硬报 r3c4=6）。

## 3. 验证记录
- **单元测试**：`web/test/next-hint.test.mjs` 9 组通过（逻辑下一步/当前盘面生效/试填错误/重复与矛盾格/已完成/7+ 区块排除第一步/7+ 卡死回退一格/无给定不硬猜/候选标记参与 + 不输出完整答案）；已接入 `web/package.json` `npm test`；`cd web && npm test` EXIT 0（含既有 solver/logic-tools/se-rating 等全部）；plugin `npm test` 见 `logs/`。
- **E2E**：`solver` loop 重写 **13 checks**（说明文案/入口、Nx25 提示+无完整解+只读、复制提示、当前盘面推进 r3c4=6→25/81 新下一步、Nx57 试填错误+复制、撤销恢复、Nx73 卡死回退一格+复制、手机更多入口、逻辑面板文案）；新增 `timerfinish` loop **14 checks**（80 给定导入→计时中、走秒、填最后一格→已完成/冻结/按钮禁用/无灰盘无继续、完成态点按钮不暂停、完成后退后台不暂停、回前台仍停表、撤销恢复累计、手动暂停仍灰盘+继续、再完成、刷新仍停表+冻结）；`timerpause` **24 checks** 回归不变；全量 **39 loops / 712 checks / 0 failed**（`logs/r34-e2e-full.log`）。
- **线上 live-after**：见 `live-after/` 与 `probes/live-after.json`、`logs/live-probe.log`；`version.json`/`changelog.html` 复核见 README 末尾。
- **额外定向验证**：最终 dist 重建后定向 E2E `solver,timerfinish,timerpause` → **3 loops / 51 checks / 0 failed**（`logs/r34-e2e-targeted-final.log`）；切题到已完成盘（A 完成 6s → 切 Nx25 计时中 9→11s → 切回 A 仍已完成冻结 6s，不被 Nx25 用时污染，`logs/dbg-r34-switch.log`）；`全标 + 自动1` 填最后一格同样触发自动停表（`finished=true/已完成/冻结/无覆盖层`，`logs/dbg-r34-auto1.log`，前一次未全标时自动1无裸单可填、不会误触发）。
- **改动文件**：`web/src/next-hint.js`（新）、`web/src/app.js`、`web/styles.css`、`web/src/update-notes.js`、`web/changelog.html`、`web/test/next-hint.test.mjs`（新）、`web/test/fixtures/r34-nx73-stalled.json`（新）、`web/scripts/tool-loop-check.mjs`、`web/package.json`、`README.md`、`web/README.md`、`dsh/plugins/sudoku-board/README.md`、`.agents/skills/sudoku-board-dev/SKILL.md`（11bd）、本 artifact。
- 未改 `lib/techniques.mjs` / `lib/logic-tools.mjs` / 插件客户端 `client.js`；逻辑工具/链接口与 DSH 插件行为不变。

## 4. 已知边界（如实）
- 完成态「计时」按钮**禁用**：不能暂停一个已停的表；重新计时需撤销/清除使盘面回未完成（自动恢复累计，不重置）；「重做」回题目最初同样恢复累计（沿用旧行为，不重置本题累计用时）。
- 「下一步」只读提示，无「一键应用」按钮；应用后在盘面操作再打开会继续给后面的下一步。
- 7+ 逻辑卡死回退会显示唯一解的一格数字（明示「7+ 强制链/回溯级」「只给这一格，不给完整答案」）；无给定且不足 17 个已知数时推不出唯一解 → 不硬猜、如实说明。
- 提示的候选口径：已有候选标记保留 + 未标候选的格自动补合法候选 + 清理与已填数字冲突的过期候选；用户手动删错/删多候选可能漏掉本可识别的技巧（此时走回退或如实说明，不编造）。
- 右边栏插件与网页功能对齐（题库/50 题/SE 分/导入导出/求解器等）仍待下一轮（续三十五）；本批只改网页端计时与求解器。
- 续三十三已列仍待处理：显性四数组被报成三数组、强链环点节点候选被异数链抢先、无选区+注释提示文案、刷新后 toolCands 不保留、WXYZ 待删格、多实例多删但合法、Nx35 不在网页内置、真机触摸未手测、M/S-Wing/VWXYZ 按用户 16:54 不加。

## 5. 线上验证（live-after）
- PR [#62](https://github.com/penglingwei/sudoku-board-dsh/pull/62) 合并：merge commit **`d567b22664447ceacf7e92bed292e6480293ca17`**（20:08 CST）→ deploy run [`52517347459`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52517347459) **success** → 线上 `version.json` **`d567b2266444`**（20:20 CST 起）。
- Live 复测：`node /tmp/sudoku-work2/r34-capture.mjs https://penglingwei.github.io/sudoku-board-dsh/ live-after` + `EXPECT_VERSION=d567b2266444 node probe-r34-live.mjs`（`live-after/`、`logs/live-probe.log`、`probes/live-after.json`；**14/14 与本地 After 一致**）：
  - ① 求解器 Nx25 → `hint` 唯一余数 填 r3c4=6；无完整解网格/81 位答案；板仍 24 格只读；
  - ② Nx57 试填 r1c3=5 → `wrong` 先报试填与唯一解不符/建议撤销，不出现 r1c3=7；
  - ③ Nx73 卡死态（38 格）→ `fallback` 只给一格 `r2c1=8`（非完整答案）；
  - ④ 完成计时：填最后一格 → `finished=true`/`已完成`/按钮禁用/冻结/无灰盘无继续；完成态点按钮不暂停；撤销回 80 格 → `计时中` 并自动续计；与本地 After 读数一致。
- 线上 `changelog.html` 复核：`#c34`/续三十四/完成题目自动停止计时/下一步提示/r3c4=6/已完成状态已撤销 均在；`待回填`/`__R34` 占位符 0。
- CI（deploy run `52517347459`）：web/plugin `npm test` 通过；`check:tools` 全量 **39 loops / 712 checks**，0 failed；`Publish to gh-pages` 成功；run **success**。
- 文档：本 artifact + root README / web README / plugin README / SKILL 11bd / changelog #r34 线上信息回填（docs-live 提交，触发第二次 deploy；文档回填后最终 live = 回填提交，`logs/live-probe-final.log` 复核 `version.json`/`changelog.html`）；`live-after/`、`logs/r34-e2e-full.log`、`logs/live-probe.log` 入库。
