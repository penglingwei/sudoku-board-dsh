# 续十·补充：自动1 填入不切换高亮数字（2026-12-27 深夜）

用户 23:42 UTC：

> 另外还有个需求：
> 如果是删除候选数引发的自动填一，填入的某些候选数不切换高亮数字哈。
>
> 现在是自动填一的，会触发高亮切换

## 根因

自动填入（自动1：裸单 / 经典区块唯一位置，级联）会填「当前选中格」或级联里的格子；而**选区驱动的高亮 effect**（`87-board-card.js`：`selectedValueDigit` 变化 → `setHighlightDigit(selectedValueDigit)`）把「选中格变成已填」当成显式填数，于是把高亮跳成自动填入的数字。两种触发路径都中招：

- **A · 删候选引发自动1**：高亮 7 → 开自动1 → 选 r2c6 `{2,3}` → 删候选 `2` → 自动1 填 `r2c6=3`（并级联共 39 格）→ 高亮跳成 **3**。
- **B · 开自动1 整批**：高亮 7 → 选 1 候选格 r3c4 `{6}` → 按 `N` 开自动1 → 填 `r3c4=6`（并级联共 18 格）→ 高亮跳成 **6**。

（旧线上 `b2bd3201b95d` 实测，见 `before/`；填入结果与本次完全相同，只有高亮被切走。）

## 改（`dsh/plugins/sudoku-board/src/87-board-card.js`）

- `noteAutoSingleHighlightSkip(plan)`：自动1 的 plan 若填入了**当前选区最后一格**（`selected`），记录 `{ sig: cell:digit, editor: plan.editor }` 到 `autoHlSkipRef`；自动1 effect（级联/并入任务）与 `handleAutoSingleToggle`（N 开启整批）两条路径都记录。
- 选区高亮 effect 在 sig 变化时先消费 skip：`skip.sig === sig && skip.editor === editor`（同一次自动1 输出）→ 记下 `autoHlSigRef = sig` 但**不调用 `setHighlightDigit`**（高亮保持原数字）。
- 「选中格从已填变空」丢焦点的条件收紧为 `prevDigit === 当前高亮数字`：自动1 填的格从未成为高亮，**撤销自动1 后原高亮（如 7）保留**，不再被清成 0。
- 显式动作不变：填数（`runAction fill` 设高亮）、点已填格（`selectCell` 切高亮）、高亮按钮、清除 照常切换。

## 结果

| 场景 / 步骤 | 旧（线上 `b2bd3201b95d`） | 新（本次） |
| --- | --- | --- |
| A · 开自动1 后（删前） | 高亮 7（`hlV` r3c8,r4c6,r5c2,r6c9,r7c7,r8c3,r9c4） | 高亮 7（同左；开自动1 阶段也不影响高亮） |
| A · 删候选 2 → 自动1 填 r2c6=3 / 共 39 格 | r2c6=3；**高亮 3**（hlV 9 个 3：r1c3,r2c6,r3c7,r4c5,r5c9,r6c1,r7c4,r8c2,r9c8） | r2c6=3；**高亮 7**（hlV 9 个 7：r1c1,r2c5,r3c8,r4c6,r5c2,r6c9,r7c7,r8c3,r9c4，含级联新填的 7） |
| B · 选 r3c4 `{6}` → 开自动1 填 r3c4=6 / 共 18 格 | r3c4=6；**高亮 6**（hlV r3c4,r6c6） | r3c4=6；**高亮 7**（hlV 9 个 7） |
| 撤销自动1 动作后 | 高亮被清成 0（自动1 已把它改成填入的数字，选中格清空时丢弃） | 高亮仍为 7（自动1 填的格不属高亮 → 不丢焦点） |
| 显式动作（C 组） | 填数 5 → 高亮 5；点已填 7 → 高亮 7 | 同左（原行为不变） |

同一场景 A 中，高亮从「9 个 3」回到「9 个 7」；`r2c6` 两边都填 3、`r3c4` 两边都填 6（自动1 填入结果未变）。

## 证据文件

- `auto1-highlight-before-after.png` — 2 列（左=旧 线上 `b2bd3201b95d` / 右=新 本次）× 2 行（A 删候选→自动1 / B 开自动1 整批）+ 状态对照表 + 实现/测试说明。截图 = 棋盘区 780×780 裁剪（2× 缩小）。
- `before/` — 线上旧构建：`A0-hl7.png` `A2-sel.png` `A3-after-del.png` `B0-sel.png` `B2-after-auto1.png` + `results.json` + `probe.log`；`after/` 同名同流程；`crops/` 对比图裁剪。
- `probe-auto1hl.mjs` — 采集脚本（真实鼠标 + 键盘 `2`/`N`；读 `hlDigits`/`hlV`/`hlC`/选区/值/反馈）。
- `（同一 PR #38 / 同一线上构建 `fa485f3d6ba9`；含 `fa485f3d`）：线上 `probe-auto1hl.mjs`（`artifacts/auto1-highlight/live-after/`）：A 删候选 2 → 自动1 填 r2c6=3：`hlDigits` = ['7']（旧 3）、hlV = r1c1,r2c5,r3c8,r4c6,r5c2,r6c9,r7c7,r8c3,r9c4（9 个 7）；B 选 r3c4 开自动1 填 r3c4=6：`hlDigits` = ['7']（旧 6）、hlV = r3c8,r4c6,r5c2,r6c9,r7c7,r8c3,r9c4（9 个 7）；线上 `--only a1hl` 见上（`a1hl` **8 checks / 0 failed**）。`

## 测试

- 新增工具闭环 `a1hl`（8 checks）：A 删候选 2 使 r2c6 自动填 3 → 高亮仍 7 + 合并节点含 `自动1` → 撤销恢复 `{2,3}`、高亮仍 7、选区保留；B 选 1 候选格 r3c4 开自动1 → 填 6、高亮仍 7 → 撤销后格回候选 6、高亮仍 7、选区保留；C 显式填数 5 → 高亮 5、点已填 7 → 高亮 7（原行为不变）。`a1hl` 8/8、`auto1` 11/11、`candhl` 17/17、`quick2` 11/11 全过；全量见 `artifacts/tool-loop/local-report.json` 与 web README。
