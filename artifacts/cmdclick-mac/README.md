# Mac Command+左键 一次性多选判定修复（续十三 · 2026-12-28 下午）

用户 13:12–13:13 UTC：「mac 的 command + 鼠标左键，触发一次性多选，但是经常会选不上，这个判定bug还没修好吗？为什么闭环测试测不出来」。

- **复现**（Before = 线上 `dae6a93a`；Nx25 全标候选；真实鼠标 CDP）：Mac 上 Cmd 经常比鼠标左键早松开几毫秒——按下时 `pointerdown.metaKey=4`、松开时 `pointerup.metaKey=0`（`probe-cmdclick.mjs` 用 press meta=4 → release meta=0 复现）。旧版修饰键判定读的是 `pointerup` 的 metaKey → 被当成**普通点击**：
  - **A** 高亮 4 + 选中已填 4（r1c4）→ Cmd+click 已填 8（r2c3，提前松 Cmd）：旧版高亮跳到 8、选区只剩 `[r2c3]`（r1c4 丢选）；新版 `[r1c4, r2c3]`、高亮仍 4。
  - **B** 连续 Cmd+click r2c1 → r2c2 → r2c8（每次提前松 Cmd）：旧版只剩 `[r2c8]`；新版 `[r2c1, r2c2, r2c8]`。
  - **C** 选中 r1c1 → 再 Cmd+click r1c1（提前松 Cmd）取消：旧版仍 `[r1c1]`（取消不掉）；新版 `[]`。
  - **D** 跨格按/松（按 r1c1 / 松 r1c2）→ 紧跟普通点 r1c3：旧版尾随 click 保护残留吞掉普通点，仍 `[r1c1]`；新版 `[r1c3]`。
- **改**（`dsh/plugins/sudoku-board/src/87-board-card.js` → 重建 `client.js`）：① `pointerdown` 记下修饰键意图 `modsDown`，pointerup 合成修饰点击用 `modsDown || pointerup`（按下时按着 Cmd/Ctrl/Shift 即算修饰点击；按下后才按 Cmd 的仍由原生 click 的 pureModifier 兜底）；② 普通鼠标按下时清掉残留的尾随 click 保护（`clearTrailingClickSuppress`），保护只吞自己那次 pointerup 的 click；③ 显式删/多选/高亮/Shift 矩形语义不变。
- **为什么闭环没测出来**：旧 `multi`/`hlsw` 只用 **Ctrl（CDP modifiers=2）**（macOS 上 Ctrl+click 走 contextmenu、无原生 click），且 `mousePressed`/`mouseReleased` 用同一个修饰键；从未测过真实 Meta（Cmd=4）与「按下时按着 Cmd、松开前先放 Cmd」的时序。新增 `cmdclick` 闭环（真实 Meta=4 + press/release 错开 + 跨格 + 紧跟普通点击）：**旧版线上 5/12 红**（`old-live-cmdclick-loop-red.log`）→ **新版 12/12 绿**（`new-local-cmdclick-loop-green.log`）。
- **Before / After**：`cmdclick-mac-before-after.png`（4 行×2 列 + 状态表 + 根因/修复/闭环说明）；`before/`、`after/`（各 5 张 + `results.json`）、`live-after/`（部署后线上复拍，线上 `81c52fac61f1`）、`live-version.json`、`live-cmdclick-loop-green.log`（线上 `--only cmdclick` 12/12）；`probe-cmdclick.mjs`；`probe.log`。
