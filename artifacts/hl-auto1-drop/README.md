# 自动1 侧效应清掉高亮候选后蓝底退场（续十二 补 · 2026-12-28 上午）

用户 01:56 UTC：「昨天改动的一个地方还需要微调一下…高亮的数字是 4，然后我选了一个候选数框，把 4 给去掉了之后呢，这个框还是被选中的状态。但是这框的背景呢，是淡蓝色没掉」。

- **复现**（Before = 线上 `8ae472f1`；Nx25；真实鼠标）：候选 → 全标 → 点已填 4（r1c4）高亮 4 → 选 r2c1（候选 4 6 7）→ 点「自动1」：自动填 r2c8=4 并自动清 r2c1 的候选 4 → 旧版 r2c1 **仍选中、选区蓝底 `rgba(11,79,189,.24)` 没退**。
- **根因**：续十「删高亮数字 → 蓝底退场」只在 `runAction` 的显式候选删除里；自动1 填入 / 填数自动清 peer / 全标 / 撤销回看等侧效应没走该规则。
- **改**：`src/87-board-card.js` 新增 `syncSelectionAfterEditorChange(next, prev)`，在 `commitHistory`、自动1 合并节点直写、`applyHistoryState` 等所有 editor 变更出口调用；选中格「曾含高亮数字候选、现在不含、且未变已填格」→ 自动退出选区（保留多选状态；填数/自动1 填入的格保持选中）；仍含高亮数字 / 本来就不含 / 高亮关闭时保持选区。
- **After**：自动1 后 r2c1 → `sel=[]`、无选区蓝底/蓝框、r2c8=4、自动1 仍 ON；撤销后候选 4 回来、选区保持空、r2c1 因含高亮 4 得浅蓝高亮底（普通未选高亮格）。
- **Before / After**（`hl-auto1-drop-before-after.png`）：**Before** = 线上 `8ae472f1`；**After** = 本次构建（真实鼠标）。A 自动1 前；B 自动1 后；C 撤销自动1；底部状态表。
- **目录**：`before/`、`after/`（各 3 张 + `results.json` + `probe.log`）、`live-after/`、`probe-r12-hlauto1.mjs`。
- **测试**：`candhl` 17→**21 checks**（+ 自动1 侧效应退场 + 撤销）；`a1hl` 8、`auto1` 11、`candidate` 20、`multi` 10、`timeline` 10、`qa` 19 全过；`ui-check --classic` 83/83；全量 `check:tools` 26/26 loops / 485 checks。
