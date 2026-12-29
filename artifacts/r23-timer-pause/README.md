# 续二十三 Before / After：暂停=灰盘+中间「▶ 继续」按钮 · 退到后台自动暂停

- **Before** = 线上续二十二（`version.json` = `e31ed50313bb`，应用 R22；2026-12-29 08:46 CST 抓取，`before/`）；**After** = 续二十三本地构建 `dev-my7zprwx`（`after/`；合并部署后的线上复测读数见 `live-after/` 与 PR 评论）。
- 同一脚本 `probe-r23.mjs`（+ `probe-r23-lib.mjs`）；Nx25 `/v2/`；桌面 1280×900 / 手机 390×844、浅色（另附暗色 `after/d-paused-dark.png`）、真实鼠标 CDP；`before/`、`after/` 内含 `results.json` 与原始截图。
- 对照图：`before-after.png`（1320×3470，5 段 A–E：桌面暂停 / 点盘面中间 / 退到后台 / 手机暂停+点继续 / 读数与验证）。

## 用户反馈（2026-12-29 00:34 UTC+8）

> 「增加两个细节吧，但是我不确定能不能实现啊。就是网页能监测到自己有没有退出到后台吗？包括PWA就添加到主屏幕之后有没有退出到后台？我想这时候计时停掉。另一个需求就是我希望暂停的时候，这个盘面就是灰掉，盘面中间一个按钮继续按钮，这样的话就能显示的提醒用户继续计时」

## 改动

### A. 暂停 = 盘面灰掉 + 中间「▶ 继续」大按钮（手动暂停 / 后台自动暂停同款）

- `web/src/app.js`：
  - 抽出 `pauseTimer(auto)` / `resumeTimer()`（胶囊按钮、覆盖层「继续」按钮、后台自动暂停共用）；`toggleTimerPause()` 变成二者的转发；暂停态照旧持久化 `localStorage['sudoku-board-web:timer-paused:v1']`（暂停后刷新仍暂停并恢复覆盖层；手动暂停刷新语义不变）。
  - 暂停覆盖层用 `ReactDOM.createPortal` 挂进 `[data-sb-web-left]`（BoardCard 的盘面卡；`position:relative`），因此**只盖盘面卡、不盖工具条/顶栏**，桌面/手机自动贴合；暂停时 `.board-host` 加 `is-timer-paused`，`[data-sb-board]` 套 `filter: grayscale(1) saturate(.12) brightness(.97) opacity(.5)`。
  - 覆盖层本身是一个整卡 `<button data-web-timer-paused-overlay>`（`inset:0; z-index:40`，`aria-label="继续计时"`），中间胶囊 `.timer-paused-resume`：`▶ 继续`、`height 54px`（手机 50px）、`border-radius:999px`、`background:var(--accent)` / `color:var(--accent-ink)`（浅色 `#1b46b5`/白 8.11:1；暗色 `#7fa9ff`/`#08101c` 8.19:1）；暂停后自动聚焦覆盖层按钮（`focus({preventScroll:true})`），点任意处（= 按钮）或按 Enter/Space 恢复；点计时胶囊的圆形 ▶ 按钮也能恢复。
  - `[data-web-timer-paused]` 标记在 `.board-host` 上；暂停中状态条：手动「计时已暂停（暂停期间不计时；点「继续」接着累计）」、自动「已退到后台，计时自动暂停（回到页面后点盘面「继续」接着计时）」。
- `web/styles.css`：`.board-host [data-sb-web-left] { position: relative; }` + `.board-host.is-timer-paused …` 灰盘 + `.timer-paused-overlay` / `.timer-paused-resume` / `.timer-paused-play` / `.timer-paused-text` + 暗色覆盖层底 + 手机尺寸。
- `dsh/plugins/sudoku-board/src/87-board-card.js`：新增可选 prop `inputBlocked`（web 暂停时传 `timerPaused`）；`keyHandlerRef` 在 modal 守卫后 `if (inputBlocked) return` —— 暂停中数字键/Z/X/… 不改盘；覆盖层按钮获得焦点后 Enter/Space 仍由原生 button 触发恢复（不被 preventDefault）。DSH 卡片/侧栏不传，行为不变。
- 读数（桌面 Nx25）：Before 暂停 → 无覆盖层、`filter:none`、无按钮；After → 覆盖层 784×784 @(64,105)–(848,889)（盘面卡 786×786 @(63,104)–(849,890)，四边各让 1px 边框）、按钮 104×54 中心 (456,497)=盘面中心、`▶继续` 16.5px/800、radius 999px、对比 8.11:1、自动获焦；暂停 2.3s 秒数 4→4 冻结。

### B. 暂停时点盘面中间：不再穿透到棋盘

- 覆盖层是整卡 button（`pointer-events` 正常，内层 pill `pointer-events:none`），`onClick/onPointerDown/onMouseDown` 都 `stopPropagation` 后 `resumeTimer()`。
- 读数（暂停后点盘面中心一次）：Before → 点击穿到棋盘，`已选 1 格 · r5c5`，paused 仍 true、无覆盖层；After → paused=false（恢复计时）、覆盖层消失/filter none、选中行仍是 `未选候选…`（不选格）、values/候选不变、状态「计时继续」。

### C. 退到后台（含 PWA 主屏幕）自动暂停

- `web/src/app.js` 新增生命周期 effect（`[]` 注册一次）：
  - **`visibilitychange` → hidden**：延迟 160ms 后自动暂停（`pauseTimer(true)`，持久化暂停态）。切标签页、切 App、锁屏、PWA 切后台都会触发；打开/恢复时若页面初始为 hidden（后台标签页打开）也走同一路径。
  - **`freeze`**（Page Lifecycle）：页面被冻结时也自动暂停。
  - **导航/刷新不误停**：`pagehide` / `beforeunload` 置 `unloading=true` 并取消待执行的 160ms 暂停（Chrome 顺序：`beforeunload → pagehide → visibilitychange(hidden)`；真实切后台没有 pagehide）。所以刷新 / 站内跳转不会把计时停掉（刷新继续累计）；`pagehide` 仍只由原 `flush` 保存用时。
  - **回到前台不自动继续**：保持 paused + 灰盘覆盖层，等用户点「继续」；隐藏期间秒数冻结、回前台仍冻结。
  - **普通浏览器不监听 `blur`**（开弹层/切窗口/开发者工具不误停）；仅 **PWA standalone**（`matchMedia('(display-mode: standalone)')` 或 iOS `navigator.standalone`）额外监听 `blur` 兜底（兼容部分 iOS 主屏切后台只给 blur 的情况）；standalone 下 `blur` 同样只触发 `pauseTimer(true)`。
- 读数（桌面，派发 `visibilitychange`/`freeze`）：hidden 后 0.7s Before paused=false/sec 4 → After paused=true/sec 5 + 灰盘覆盖层；hidden 2.3s Before 4→7（照走 +3）→ After 5→5（冻结 +0）；回前台 Before 仍走 sec 8 / After 仍 paused 覆盖层 sec 5；freeze Before 仍在走 sec 8 / After paused sec 6 + 覆盖层；计时中刷新 Before 13→15 / After 11→14（都不误停）；暂停态刷新 After 仍暂停 + 覆盖层恢复 + 获焦，点它恢复计时。
- PWA standalone 模拟（`Page.addScriptToEvaluateOnNewDocument` 覆写 matchMedia/navigator.standalone）：初始计时中；`window blur` → 自动暂停 + 灰盘覆盖层；点继续恢复；普通页面 `window blur` → 不暂停。自动化 loop `timerpause` 24 checks 全绿。

## 验证

- `web npm test`：全绿；插件 `npm test`：全绿。
- 本地全量 tool-loop：**34 loops / 624 checks / 0 failed**（续二十二 33 loops / 600 checks + 新增 `timerpause` 24 checks；`artifacts/tool-loop/r23-full.json`、`r23-full.log`）。
- 定向回归：`testdev` 36/36、`v1tools` 27/27（`r23-timer-regress.log`）；`timerpause` 24/24（`r23-timerpause.log`）。
- 插件 `ui-check --classic`：**83/83、31 张截图、selfTest ok**（`artifacts/tool-loop/r23-uicheck-classic.json`）。
- 本地 `probe-r23`：After 读数见 `after/results.json`；线上 R22 Before 见 `before/results.json`。
- 线上部署后复测：PR #51 合并 `22cbe43f44006e6d89d26063e844c30d9a2acb72`（`22cbe43f4400`）→ deploy run `52422446432` 成功 → live-after probe 与本地 After 逐项一致（12/12，`live-after/compare.txt`、`live-after/results.json`、live 截图；`probe-r23.mjs` 同脚本）→ live `timerpause` 24/24（`artifacts/tool-loop/r23-live-timerpause.log`）→ 线上 `changelog.html` 已复核（续二十三/id=r23/r23-timer-pause 均在）。

## 已知限制

1. **真机「添加到主屏幕」PWA 切后台/锁屏未人工手测**：自动化在 headless Chrome 用覆盖 `document.hidden/visibilityState` + 派发 `visibilitychange`/`freeze` 验证，并用 `display-mode: standalone` 模拟验证 blur 兜底；headless 不模拟真实标签页遮挡/锁屏。PWA standalone 与普通页共用同一套 `visibilitychange` 标准 API（iOS 13+ / Android Chrome）；旧 iOS 若只给 `pagehide`/`blur`，standalone 的 `blur` 兜底会暂停，`pagehide` 按「离开页面」处理。
2. **刷新/站内跳转不暂停**（只保存用时）；关闭标签/离开页面同理（后台中关闭会先由 visibilitychange 暂停并持久化，重开仍是暂停覆盖层）。
3. 自动暂停后回前台**不自动继续**（用户需点盘面「继续」或胶囊 ▶）；若希望回前台自动续计时，需要另定策略。
4. 暂停覆盖层只盖盘面卡：顶栏（关卡切换/更多/更新日志）与工具条仍可点；盘面点击/键盘被拦（BoardCard `inputBlocked`），但切题等顶栏操作不拦。
5. 暂停状态与用时照旧按浏览器 `localStorage` 保存（换设备/清站点数据不保留）。
