# 双色空白处点击恢复选中 + 快捷键 QWER/ASDF + 去掉盘面 hover 提示（续十四 · 2026-12-28 下午）

用户 13:29–13:43 UTC 三条：
1. 「“双色”的工具下，点击非候选数区域，是否能正常触发高亮和selected呢？现在好像不能触发」
2. 「工具快捷键设计成 QWER 和 ASDF 因为它们在键盘相同区域，方便按」
3. 「鼠标在格子上，hover内容没啥意义，还挡住了盘面，请去掉hover内容」

Before = 线上 `81c52fac61f1`（续十三 Cmd+click 修复后）；After = 本次构建；Nx25 全标候选；真实鼠标 CDP（`probe-r14.mjs`；`before/`、`after/` 各 8 张 + `results.json` + `probe.log`；`live-after/` 部署后线上复拍）。

- **A 双色点空格空白处**（`two_setup` → `two_emptyClick`）：高亮 4 + 选已填 4（r1c4）→ 点空格 r2c1 左上角（非候选数）：Before 选区仍 `[r1c4]`（只提示「请点候选数字…」）；After 选区 `[r2c1]`、高亮仍 4。**A2**（高亮 8 + 选 r2c3 时点空格 r2c1）：Before 仍 `[r2c3]`/高亮 8；After `[r2c1]`/高亮 8。已填格仍切高亮+选中；棋盘边距保持（延续续六）。
- **B 快捷键**（`keys_tabs`、`keys_pressed`）：Before 角标 `Q W E H L K T A`、提示 `快捷键 Q/W/E/H/L/K/T/A 切工具`、`r` 无效/`a`=ALS；After 角标 `Q W E R A S D F`、提示 `快捷键 Q/W/E/R/A/S/D/F 切工具 · B 双值 · N 自动1 · Z 撤销`、`r→highlight, a→link, s→candcolor, d→two, f→als, q→digit, w→candidate, e→color`，旧 `h/l/k/t` 不再切工具（经典 T 边界忽略；混沌 T=边界）。
- **C hover**：Before `svg > title` = 1（文本 `经典 9×9 · 宗师练习 ③`，悬停任意格弹原生 tooltip）；After = 0，`aria-label` 保留同名；`cellTitleAttr` 为空。原生 tooltip 是浏览器 UI、headless 截图不含 → 以 DOM 探针为证（`before/results.json` vs `after/results.json` 的 `hover` 字段），截图行仅证明盘面本身未变。
- **证据汇总**：`r14-ux-before-after.png`（A/A2 双色、B 角标对照 + 按键表、C hover 探针 + 状态表 + 根因/修复/测试）；探针 `probe-r14.mjs`；线上验证：`live-after/results.json`（部署后复拍）+ `artifacts/tool-loop/live-r14-*.log`。
- **改**：`87-board-card.js`（双色 blank 走正常选区）、`10-theme.js`/`75-render-ui.js`（快捷键映射/提示）、`70-render-board.js`（去 `<title>`）、`web/src/app.js`（帮助文案）；测试 `toolkeys` 7 + `hlsw` 115 + `ui-check`/plugin tests 同步。

## 线上验证（R15 `8396a0a6` / R16 `9a0ca0dc`）
- `live-after/`：R15 线上（2026-12-28 14:23 上线后）`probe-r14.mjs --base live` 复拍 7 张（双色 A/A2/空白、快捷键角标/按键、hover 探针）；`live-keys-full.png` 可见 `Q W E R A S D F` 角标，`live-hover-cell.png` 探针 `svg > title = 0` 且 aria 保留。
- 线上闭环：R16 线上 `--only cmdclick,toolkeys,hlsw,linkarc` 见 `artifacts/r16-arcs/live-after/`（R14 三项在 R15 线上与 R16 线上一致）。
