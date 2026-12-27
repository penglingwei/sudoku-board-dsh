# 手机粗手指点已填/给定格高亮切不了 — Before / After 证据

用户反馈（2026-12-27 晚（续二），约 12:10 UTC）：
> 「我点已经填的，或者填之前预设的那些数字，还是高亮切换不了呢。就是有时候能切换，有时候不能切换。就我手机手指头粗啊」

## 根因（真实 CDP 触摸复现，390×844 手机视口）

1. **胖手指被当成手掌整下忽略**：旧 `PALM_CONTACT_MIN_PX = 56` CSS px（≈15mm）。粗手指接触斑 15–25mm = 56–95px → `isPalmTouch` 把 60–68px 的接触判为 palm → `gesturePointerDecision` 返回 `ignore` → 整次轻点被丢弃（不选中、不切高亮、无反馈）。接触面积在 56px 上下浮动 → 「有时候能切、有时候不能切」。随机粗手指模拟（接触宽 48–72px、滚动 0–40px）旧版 28 次失败 8 次（全是 palm，成功率 71%）。
2. **30–40px 粗手指滚动 = 死区**：旧 `TAP_SLOP_TOUCH = 28` 任意方向超过即进 `scrollMode`：既不轻点也不滚动（进入时 `lastY=y` 丢掉前 28px；单个 move 事件后无 dy → 整段滚 0px），横滚越过格界同样被吞 → 手指按下去滚 30–40px 时什么都没发生。
3. **聊天卡 / 置顶浮层 `hint` ReferenceError（ui-check 抓到）**：`renderEditorToolbar` 非 sidebar 布局的 `highlightCue` note 行引用了只在 sidebar 分支声明的 `hint`；填数/候选模式选已填格且高亮激活时聊天卡直接卸载（web 页走 `sidebarMode` 不受影响）。

修：`PALM_CONTACT_MIN_PX 56→140`；`TAP_SLOP_TOUCH 28→40`；新增 `gestureTouchDragIntent`（仅 `|dy|>40 且 |dy|≥1.2·|dx|` 进滚动；横向/斜向 ≤72px 仍轻点；>72px 放弃）；轻点按 pointerdown 格结算；滚动进入时补齐自 pointerdown 的位移（1:1 跟手）；`hint` 提到两布局共用。

## 对比

**Before**：线上旧构建 `cd5d78ae`；**After**：本 PR 本地构建 `7260121-dirty`。
同一固定 6 步真触摸序列（`Input.dispatchTouchEvent`，`radiusX/radiusY` 接触面积 + 手指滚动；390×844 mobile DPR2；Nx25，先填 r1c1=6，给定 r4c4=2 / r3c3=5 / r1c4=4）：

| 步 | 操作 | Before（cd5d78ae） | After（本 PR） |
| --- | --- | --- | --- |
| S1 | 接触半径 32（宽 64px）点给定 r4c4=2 | 高亮 none、选区 []（被当手掌忽略） | 高亮 2、选区 r4c4 |
| S2 | 再点 r4c4（半径 32 + 8px 滚动） | 无变化（仍 none/[]） | 取消高亮（none）、选区 r4c4（toggle 正常） |
| S3 | 半径 30 + 下滚 36px 点 r3c3=5 | 无变化（手掌阈值 + 28px 死区） | 高亮 5、选区 r3c3（38px 滚仍算轻点，页面不滚） |
| S4 | 半径 34 + 横滚 34px 点 r1c4=4 | 无变化 | 高亮 4、选区 r1c4（滚过格界仍按按下格结算，不是 r1c5） |
| S5 | 半径 32 + 10px 滚动点自己填的 r1c1=6 | 无变化 | 高亮 6、选区 r1c1 |
| S6 | 半径 33 + 斜滚 34px 点 r4c4=2 | 无变化 | 高亮 2、选区 r4c4 |
| 合计 | 6 步 | **0/6** | **6/6** |
| 手掌 | 170×170 点 r3c3 | 忽略（不改选区/高亮/盘面） | 忽略（不变） |
| 竖向滚 | 拖 100px（r4c4 起手） | scrollY 50（丢前 28px），不误触点击 | scrollY 100（1:1 跟手），不误触点击/不改高亮/选区 |

![touch highlight before/after](touch-highlight-before-after.png)

## 定向探针（After 构建，390×844）

- 接触半径 26/30/34/40/50/60/68（宽 52–136px）点 r4c4：全部选中 + 高亮 2；72/80（144/160px）：按手掌忽略（选区/高亮不变）。
- 下滚：30/36/40px 仍轻点（高亮 2、scrollY 0）；42/48/60/80px 进滚动（不切高亮；从顶部向下滚按 clamp 0；向上 48px → scrollY 48，100px → scrollY 100）。
- 横滚：30/40/50/60/70px 仍轻点；75/90px 放弃（不选中、不滚、不切高亮）。
- 斜滚：[30,38] 轻点；[30,45] 进竖向滚动（|dy| 45>40 且 45≥36）。
- 旧版对照：半径 30（宽 60）即被 palm 忽略；30–40px 漂移/滚动整段丢失（高亮/选区/scrollY 都不变）。

## 数据与文件

- `before/results.json`、`after/results.json`：完整逐步状态（含高亮 prev/want/got、选区、palm、scroll）。
- `touch-battery-before-after.json`：上面 6 步的紧凑汇总。
- `before/touch-before-S1|S3|S5|palm|scroll.png`、`after/touch-after-S1|S3|S5|palm|scroll.png`：390×844 全页原图（DPR2）。
- 采集脚本：`evidence-capture.mjs`（本地 /tmp，未入库；真实 CDP 触摸事件 + 真实鼠标）。

## 线上验证（2026-12-27 晚）

- 合并后的部署：PR #31 merge `7644cd53` → deploy run `52057946726` 成功 → gh-pages `152ad0da`；线上 `meta sb-version` / `version.json` / `.build-info.json` = `7644cd53dcd3`（旧线上为 `cd5d78aeda24`）；线上 `app.js` 含新 `gestureTouchDragIntent`。
- `live31`（`evidence-capture.mjs --tag live31 --url https://penglingwei.github.io/sudoku-board-dsh/`，12:44–12:47 CST）在线上重复同一 6 步真触摸：**6/6** 通过——S1 r4c4 prev —→2 sel r4c4（半径 32，宽 64px）；S2 2→off（半径 32+8px 滚）；S3 r3c3 —→5（半径 30+下滚 36px）；S4 r1c4 —→4（半径 34+横滚 34px 越界仍按按下格）；S5 自己填的 r1c1 —→6（半径 32+12px 滚）；S6 r4c4 —→2（半径 33+斜滚 34px）；170×170 手掌 → 选区/高亮不变；竖向拖 100px → scrollY 100 且不误切。
- 线上截图与数据：`live-after/touch-after-{S1,S3,S5,palm,scroll}.png`、`live-after/results.json`。

## 限制

- 触摸用 CDP `Input.dispatchTouchEvent` 的 `radiusX/radiusY` 模拟接触面积；真机（iOS Safari / Android Chrome 的 `PointerEvent.width/height` 上报口径）未实测；若某设备按设备像素上报可能需再标定 140px 阈值。
- 若指尖中心整个落在相邻空格（离目标格中心 >半格），仍按设计选中空格并保持高亮（sticky）；本次修的是胖手指接触被当手掌、30–40px 滚动死区、滚动越界丢点击。
- 「看起来点中了但高亮没切」若因目标格被选中为空（更靠中心偏移 > 半格）仍可能发生；可在真机反馈后再评估是否加粗粒度的最近已填格吸附（会与「选空格保持高亮」设计冲突，未做）。
