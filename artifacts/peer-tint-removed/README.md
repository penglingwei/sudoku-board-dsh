# 选中格不再画同宫 / 同行 / 同列灰底（peer tint）— Before / After 证据

用户反馈（2026-12-27 晚（续四），17:32 UTC）：
> 「已选中区块的同工、同行、同列呢，有点灰色的感觉，我看到了，但是整个画面就会很乱，因为我更关注的是同数字的区块。你看看是不是那个同工同行同列的那灰色可以去掉？」

## 根因 / 改动

- **Before**：Phase 0 T4 给选中格的同行 8 + 同列 8 + 同宫 8（去重 20 格；混沌盘为行/列/同色组）铺一层中性灰淡底：`[data-sb-peer]` rect，`theme.peerFill` = 浅色 `rgba(120,132,150,.11)` / 深色 `rgba(170,185,205,.12)`；本意是「这格看见哪些格」。叠在整盘上（尤其手机 390 宽）显得整屏发灰，用户更关注**同数字高亮**。
- **After**：**移除 peer 灰底**——`src/70-render-board.js` 删除 `peerInfo`/`peerTints` 及 overlay 中的 `...peerTints`；`src/10-theme.js` 删除浅/深色 `peerFill`；不再渲染任何 `[data-sb-peer]`。
- **保留不变**：选中格浅蓝 rect（`data-sb-selection`，活动格更深 `selectionActiveFill`）+ 合并外轮廓（`data-sb-selection-outline`）+ 同数字高亮（`data-sb-highlight="value"`）/XY/着色/候选色/链/双色/ALS/矛盾红；多选/Ctrl/Shift 纯选择同前。
- **测试**：`test/run.mjs` peer 段改为断言 classic / chaos / 相邻 / 不连续 / 带高亮时 `[data-sb-peer]` 恒 0，同时保留 outline 段数（4/4/8）、选区 rect 与同数字高亮节点断言；`ui-check phase0` 加 `peers === 0`（lpFilledAfter / driftTap / penDown）；新增工具闭环第 22 条 **`peer`（6 checks）**：真实鼠标选空格 r1c1 / 已填 r4c4(2) / 已填 r3c6(8) / Ctrl 多选 3 格 + 手机 390×844 真触摸选空格/已填——`[data-sb-peer]=0`、选中框/外轮廓/同数字高亮保留。

## 对比

**Before** = 线上旧构建 `e5f23dd26a50`；**After** = 修复构建 `e5f23dd26a50-dirty`（同源码本地 `web/dist`）。Nx25 盘面；真实 Chrome CDP 鼠标（1280×900）/ 真触摸（390×844，半径 30）。

| 场景 | 操作 | Before | After |
| --- | --- | --- | --- |
| 电脑 1280×900 鼠标 | 选空格 r1c1 | `peer=20`（r1c2–r1c9 + r2c1/r2c2/r2c3 + r3c1/r3c2/r3c3 + r4c1–r9c1 灰底）；outline=1；无高亮 | `peer=0`；outline=1；无高亮（其余一致） |
| 同上 | 选已填 r4c4(2) | `peer=20`（同行 r4c1–c3/c5–c9 + 同列 r1c4–r3c4/r5c4–r9c4 + 同宫 r5c5/r5c6/r6c4–r6c6）+ 高亮 2（r4c4,r8c1）；整屏发灰 | `peer=0`；高亮 2（r4c4,r8c1）+ 选中框/outline 不变 |
| 同上 | 选已填 r3c6(8) | `peer=20` + 高亮 8（5 个 8） | `peer=0`；高亮 8（5 个 8）不变 |
| 手机 390×844 触摸 | 点已填 r4c4(2) | `peer=20` + 高亮 2 | `peer=0`；高亮 2 保留 |
| 同上 | 点空格 r1c1 | `peer=20` | `peer=0` |

`results.json`：`before/`、`after/`；DOM 对照：Before peer=20（所有选中态）/ After peer=0；outline=1、选区、`hlVals` 两侧完全一致。

![peer tint before/after](peer-tint-before-after.png)

## 采集

`evidence-peer.mjs`（本地 /tmp，未入库）：真实 CDP `Input.dispatchMouseEvent`（桌面）/ `Input.dispatchTouchEvent`（手机，`radiusX/radiusY`），截图 1280×900 / 390×844（DPR2）；桌面面板裁到棋盘区域（x40–880, y50–900）以便看清灰底差异。

## 线上验证（2026-12-27 晚，PR #33）

- 合并：PR #33（`33d9bf3dd095c036df9c85d86e2e401880d4bcce`）→ deploy run `52089859129` 成功 → gh-pages `49ae848b`；线上 `meta sb-version` / `version.json` = `33d9bf3dd095`（旧 `e5f23dd26a50`）。
- `live-after`（`evidence-peer.mjs --tag live-after --url https://penglingwei.github.io/sudoku-board-dsh/`，17:48:37–17:49:09 CST）：线上新构建同一测试——桌面选空格 r1c1 / 已填 r4c4(2) / 已填 r3c6(8) 与手机触摸：全部 `peer=0`（Before 线上旧 `e5f23dd26a50` 为 `peer=20`）；`outline=1`、选区、`hlVals`（filled2 = r4c4,r8c1；filled8 = 5 个 8）与 Before 完全一致；截图/数据 `live-after/`。
- 线上 `--only peer`：**6/6 checks / 0 failed**（约 42 秒；`artifacts/tool-loop/live-v33-peer-report.json`、`live-v33-peer-run.log`）。

## 限制

- 只移除了选中格的同行/同列/同宫（混沌：行/列/同色组）灰底；同数字高亮仍需用户开启高亮（或点已填格自动高亮该数字）——这是用户说的「更关注同数字」的保留项；若以后想恢复可选 peer 淡底（设置项）需另做。
- 混沌盘（MaEw）的 same-colour group 灰底随 peer 一起移除；`test/run.mjs` 的 chaos 断言覆盖 `[data-sb-peer]=0`。
