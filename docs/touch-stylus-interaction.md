# 触控 / 手写笔（pad + stylus）交互体检：问题清单与改进方案

> 2026-12-26 · 调研 + 审计 + 方案文档（初稿时暂未改代码；**Phase 0 已按默认取舍实现并部署，实施记录见 §12**；跟踪 issue #12）。
> 起因：用户「我用 pad 触控笔感觉交互很不丝滑呢？请调研学习整个触控端的 UI 交互设计经验规范，尤其是一些 notebook app，学习一下它们怎么这么丝滑的，先找出一系列问题和改进方案，提一下 issue，不要着急做。这个细节很多，直接开始做肯定很多问题。」
> 同一线程 8 分钟前用户还提了一个具体需求：**「长按多选」不触发「多选」状态（一次性多选），且不是大矩形，而是选到哪个格子就加上哪个格子**（见 §7 专项；已并入 Phase 0 落地，见 §12）。
>
> **2026-12-27 晚（续四）更新**：用户反馈「选中区块的同工、同行、同列有点灰色…整个画面会很乱，我更关注同数字的区块」→ **peer 淡底（同行/同列/同宫；混沌行/列/同色组）已移除**：不再渲染 `[data-sb-peer]`，`theme.peerFill` 删除（`src/70-render-board.js` 的 `peerInfo`/`peerTints`、`src/10-theme.js`）；选中格 rect、合并外轮廓、同数字高亮与其余标注保留。`test/run.mjs` peer 断言改为 `[data-sb-peer]` 恒 0；新增工具闭环 `peer` 6 checks；`ui-check` 加 `peers===0`。下文涉及 peer 淡底/T4 的描述为当时设计史与调研记录。

> 审计对象：GitHub Pages 网页版（`web/`，内置 30 题，main `a978a11` 构建，与线上 `gh-pages@118c068d` 同字节）+ 共用同一 `client.js` 的 DSH 聊天卡 / 右侧栏 `BoardCard`（`dsh/plugins/sudoku-board/`）。实测环境为 headless Chrome 144 的触摸/笔事件模拟（见 §3 局限），**不是真机 iPad**。

## 0. TL;DR

- 当前触控路径是「**先点选、再找工具、再点数字**」的桌面式流程，但平板/笔用户预期的是 notebook app 式「**笔尖一碰就有反馈、拖到哪选到哪、常用动作就在手边、双指就能撤销**」。
- 实测最刺眼的 6 件事：
  1. **长按已填格会把刚建立的选区清空、只亮起「多选」**（fresh 盘：长按 `r4c4=2` 后 `selection=[]`、`多选=true`、高亮切到 2）——`highlight` 切换取消多选框的既有规则与「长按进入多选」互相打架。
  2. **长按后拖动不加格**（长按 `r2c2` 再划到 `r2c3/r2c4/r3c4`，仍只有 `r2c2`）；**多选 ON 时拖动是 6 格大矩形**（`r5c2..r6c4`）。与 sudoku.coach 的「长按/多选拖动 = 逐格加选（路径涂抹）」相反。
  3. **笔/触直接拖过盘面是「死拖」**：多选关时笔拖（Chrome）既不选区也不滚页；触屏拖要么滚页要么无反应。最自然的笔势没有任何效果。
  4. **选区在抬笔（click）后才出现**：笔按下期间 `selection=[]`，抬起后才选中；无按下态/悬停预览/同区高亮，反馈弱、显慢。
  5. **触控目标普遍低于 44pt/48dp**：390/768 宽度下工具页签高 **26px**（「链」仅 27×26）、快捷行 **26px**、时间轴块 **21px**、数字键盘 **40px** 高；1024/1180 下页签 38px、快捷行 36px、顶栏 34px。
  6. **768×1024（iPad 竖屏）快捷行/时间轴在首屏之外**：盘面 722×722 占 `y=158..880`；数字键盘 `y=912..998`、页签 `1004..1030` 勉强在首屏内；**快捷行（撤销/双值/自动1/多选/重做）`y=1036..1062`、note `1066..1082`、时间轴 `1102..1143` 都在 1024 以下**，页面高 1302；想撤销/切多选/看时间轴要滚动，盘面滚走。
- 另有：**双指/手掌误触**（双指按住 500ms → 第二根手指触发长按 → 多选 ON + 选中 `r6c6`）；**多选状态会写进草稿**、平板上没有 Esc 只能点 26px 的小「多选」退出；**没有双指轻点撤销 / 三指重做**；**没有盘面缩放/平移/放大镜**；按钮 `touch-action: auto`，iPad 上双击缩放风险。
- 建议按 **Phase 0（止血：长按一次性多选 + 拖选逐格加选 + 按下即反馈 + 触控目标/768 竖屏布局 + 误触防护）→ Phase 1（手势/缩放/输入流/低延迟）→ Phase 2（可配置/触觉/无障碍/真机矩阵）** 推进；每阶段单独 PR + Before/After + 真机清单。**先请用户确认 §9 的 4 个取舍再开工。**

## 1. 范围与不做的事

**本 issue 要做**：触控/手写笔交互的调研结论、当前实现审计（可复现证据）、按优先级排列的问题清单、每项改进方案与验收标准、分阶段路线图、待确认决策。

**本 issue 不做**：不改任何交互代码（用户明确「不要着急做」）；不把 sudoku.coach 的界面/资源搬进仓库；不替代真机验证（模拟数据只用于定位，不作为最终验收）。

## 2. 调研方法

1. **外部规范与 notebook app 文档**（一手来源，2026-12-26 抓取）：
   - Apple Human Interface Guidelines：Gestures / Apple Pencil and Scribble / Undo and Redo / Feedback / Playing haptics / Designing for iPadOS（`.md` 原文）。
   - Material Design 3：Gestures、States；Material 2 Accessibility（触摸目标 48×48dp、iOS 44×44pt、8dp 间距）。
   - Procreate Handbook：Gestures、Apple Pencil、Actions → Prefs（Gesture Controls / Pencil and Touch Behavior）、Selections。
   - GoodNotes Support：Palm rejection、Undo/Redo gestures、Circle to Lasso、Apple Pencil Hover、Zoom/pan/scroll、Zoom Window、Lasso、Shapes。
   - Notability Support：Writing with Apple Pencil、Settings: Appearances, Tools, & Gestures、Squeeze Gestures。
   - Web 平台：MDN Pointer Events / `touch-action` / `getCoalescedEvents()` / `pointerrawupdate` / `setPointerCapture`。
2. **sudoku.coach 界面实测**（`https://sudoku.coach/en/play/moderate`，headless Chrome 触摸模拟，2026-12-26）：只作为「同类数独工具在触屏/笔上的手势约定」参考（见 §7.2）；未读其源码、未测精确长按阈值。
3. **本应用实测**：`http://127.0.0.1:8801/`（main `a978a11` 的 `web/dist`），headless Chrome 144 + CDP：
   - 触摸：`Emulation.setTouchEmulationEnabled` + `Input.dispatchTouchEvent`（单指/双指）；
   - 笔：`Input.dispatchMouseEvent` with `pointerType:'pen'`（Chrome 会生成 `pointerType:'pen'` 的 pointer 事件 + 兼容 mouse 事件）；
   - 视口：390×844、768×1024、820×1180、1024×768、1180×820；截图为真实渲染（`Page.captureScreenshot`）。
   - 默认盘：Nx25（24 给定，`r1c1` 空、`r4c4=2`、`r5c2=7`、`r2c2/r3c3/r5c5` 空）。
   - 审计脚本为一次性 CDP 脚本（`/tmp/sudoku-work2/audit-touch.mjs`、`audit2.mjs`、`probe-final.mjs`、`probe-lp.mjs`）；关键数据见 §5.2，截图见 `artifacts/touch-stylus/`。

## 3. 局限（先声明，避免把模拟当结论）

- **无真机 iPad / Android 平板 / Windows 平板**：触摸/笔是 CDP 模拟。真实设备的差异至少包括：iPadOS 对 Apple Pencil 的系统级手掌拒绝、Safari 的 pointer 事件/`touch-action`/Pencil hover 行为、Apple Pencil 双击/挤压（网页拿不到）、Android 触控采样率与 `navigator.vibrate`、Windows 笔协议、浏览器地址栏/手势冲突、屏幕刷新率（60/120Hz）与真实延迟。
- 模拟笔事件能验证「代码对 `pointerType:'pen'` 的处理」，但不能验证系统级 palm rejection / Pencil hover 细节。
- 未测 DSH 侧栏/聊天卡在 pad 上的实际布局（共用 `BoardCard`，但外壳是 DSH Web；本文布局数据只针对 GitHub Pages 网页版）。
- 未做正式的性能剖析（frame time / long task）；相关判断基于代码路径与交互实测。
- 结论需在 **Phase 0 前后各做一轮真机验证**（§10.2 清单）。

## 4. 外部调研：notebook app 为什么「丝滑」

### 4.1 八条共性（附来源与我们的差距）

| # | 共性做法 | 来源证据 | 我们现状（差距） |
|---|---|---|---|
| 1 | **笔尖落下即响应、无需先切模式**；反馈与笔尖位置直接绑定 | Apple HIG Pencil：「Let people make a mark the moment Apple Pencil touches the screen…avoid requiring people to tap a button or enter a special mode」「Provide visual feedback…directly and immediately manipulate content」；Notability：「tracks the Apple Pencil's position as closely as possible…fast, fluid, and lag-free」；Material 3 Gestures：「UI elements should respond to gestures in real time」 | 选区在**抬笔后的 click** 才出现（§5.2 E1）；按下期间无选区/按下态；长按 500ms 无进度反馈；填数要先点格、再切页签、再点数字 |
| 2 | **笔/指分工 + 手掌拒绝**：笔写/选，手指滚动/缩放或只做手势；palm 可拒绝/可调 | Notability：Palm Detection；写 Pencil 时「One-finger Scrolling」；Procreate：「Disable Touch actions」后手指只做手势、默认手指不画；GoodNotes：Apple Pencil/Logitech Crayon 内置 palm rejection，另有 Stylus & Palm Rejection 灵敏度（Low/Medium/High，High 拒绝一切非笔尖）；HIG：左右手都不遮挡控件 | 无 `pointerType` 分工：笔/指/掌全走同一套 pointerdown/click；双指按住会触发第二指长按→多选+加格（§5.2 F）；无「仅笔/手指手势」偏好 |
| 3 | **手势遵循平台/同类约定**：双指轻点撤销、三指轻点重做（Procreate/GoodNotes/Notability）；三指横滑撤销/重做（Apple 标准）；手势可配置、可关闭 | Procreate：2-finger tap Undo / 3-finger tap Redo、2-finger hold 连续撤销（可调延迟）、Gesture Controls；GoodNotes：「Undo: Double tap with two fingers；Redo: Double tap with three fingers」；Notability：「2 Finger Tap undo / 3 Finger Tap redo」或「3 Finger Swipe left/right」，可自定义、可关 Pinch to Zoom；HIG Gestures/Undo：「Three-finger swipe undo/redo」「Avoid redefining standard gestures」「Avoid conflicting with system UI」 | 只有 26px 的「撤销」按钮与时间轴块；无任何触摸手势撤销/重做；无手势配置；平板上无 Esc/键盘快捷键可用 |
| 4 | **拖动即连续操作，路径按笔尖采样逐格生效**：选择/涂抹沿路径累加，而不是默认拉一个包围矩形；套索/形状/缩放等各有明确手势 | sudoku.coach 实测：长按后拖 `r4c4→r4c5→r4c6→r5c6` 选中这 4 格（L 形，**不是** 4×3 矩形）；快速跳 `r4c4→r4c6→r6c4` 只选 3 格（不插值）；回头不取消；多选开关 ON 时拖动同样逐格加选；Procreate 手势/选区；GoodNotes Lasso/Circle-to-Lasso；Notability 形状/直线「hold to straighten」 | 长按后拖**不加格**（§5.2 B4）；多选 ON 拖 = **包围矩形**（D）；笔/触直接拖盘面 = 死拖/滚页（E3/G）；无套索/框选手势（仅桌面 Shift+点击矩形） |
| 5 | **即时、就地、多通道反馈**：同区/同数字高亮、活动格、合并选区轮廓、按下/拖动状态、悬停预览、触觉 | sudoku.coach：选中格蓝环 + 同行/列/宫米色底 + 同数字高亮 + 连续选区合并轮廓；GoodNotes/Notability：Apple Pencil Hover 预览笔触/工具说明；Notability：形状/吸附/切工具用 Apple Pencil Haptics；Material 3 States：Hover/Focused/Pressed/Dragged 状态；HIG Feedback/Haptics | 只有选中格蓝环（多选每格各一圈）+ 可选高亮数字；**无同行/列/宫 peer 高亮、无悬停格/按下态、无合并选区轮廓**；工具按钮无 pressed/drag 态；无触觉；note 行 11px 小字 |
| 6 | **触控目标够大、主操作在首屏、控件可定制/可收起** | Material 2：48×48dp（Android）/44×44pt（iOS），target 可大于视觉；HIG：tap target 放大、控件别被手挡、左右手、可重排；GoodNotes：Customize the toolbar、Zoom Window；Procreate：QuickMenu、可隐藏侧栏 | 26px 页签/快捷行、21px 时间轴、40px 数字键；768×1024 工具栏在首屏外；无工具栏定制/收起；数字键盘在盘面下方、快速动作在更下方 |
| 7 | **模式少、状态不粘滞、误触可恢复**：一次动作后回到常用态；防误触（可关 pinch zoom / 可关触摸绘制）；撤销深、反馈明确 | Notability：「Disable Pinch to Zoom to stop pinches from zooming your notes by accident」；Procreate：「Disable Touch actions」/「Disable Undo and Redo」/Rapid undo；HIG Undo：「Show the results of an undo or redo」「Let people undo multiple times」；GoodNotes 手势撤销覆盖书写/擦除/移动/对象/套索 | 长按把**持久**「多选」打开（写入草稿 `multi:true`），点外部不退出、`清除/0` 不退出、平板上无 Esc，只能点小「多选」或重做；选格→填数因高亮切换清选区；无防误触开关 |
| 8 | **低延迟/高采样与容错实现**：pointer 事件、`touch-action` 预声明、指针捕获、coalesced/raw 事件、rAF 批量更新、`pointercancel` 处理 | MDN：`touch-action` 在**手势开始前**声明（手势开始后修改无效）、`manipulation` 去掉双击缩放延迟；`getCoalescedEvents()` / `pointerrawupdate` 取高频轨迹；`setPointerCapture` 保持指针；HIG：响应尽量即时 | 选区依赖 `click`；拖动用 `pointermove` 逐点 React setState；未用 `setPointerCapture`/coalesced/`pointerrawupdate`；`touch-action` 仅 SVG 且随多选状态切换（手势中途切换无效）；拖框后 `setTimeout(380)` 抑制尾随 click；无 `pointercancel` 手势状态机（只有 finish） |

### 4.2 参考来源（一手链接）

**平台规范**
- Apple HIG Gestures — https://developer.apple.com/design/human-interface-guidelines/gestures
- Apple HIG Apple Pencil and Scribble — https://developer.apple.com/design/human-interface-guidelines/apple-pencil-and-scribble
- Apple HIG Undo and Redo — https://developer.apple.com/design/human-interface-guidelines/undo-and-redo
- Apple HIG Feedback — https://developer.apple.com/design/human-interface-guidelines/feedback
- Apple HIG Playing haptics — https://developer.apple.com/design/human-interface-guidelines/playing-haptics
- Apple HIG Designing for iPadOS — https://developer.apple.com/design/human-interface-guidelines/designing-for-ipados
- Material 3 Gestures — https://m3.material.io/foundations/interaction/gestures
- Material 3 States — https://m3.material.io/foundations/interaction/states/app-states
- Material 2 Accessibility（Touch targets 48dp / 44pt / 8dp spacing）— https://m2.material.io/design/usability/accessibility.html

**Notebook / 绘画 app**
- Procreate Handbook · Gestures — https://help.procreate.com/procreate/handbook/interface-gestures/gestures
- Procreate Handbook · Apple Pencil — https://help.procreate.com/procreate/handbook/interface-gestures/pencil
- Procreate Handbook · Actions → Prefs（Gesture Controls / Pencil and Touch Behavior / Disable Touch actions / Rapid undo）— https://help.procreate.com/procreate/handbook/actions/actions-preferences
- Procreate Handbook · Selections — https://help.procreate.com/procreate/handbook/selections/selections-interface
- GoodNotes · Configure palm rejection for comfortable writing — https://support.goodnotes.com/hc/en-us/articles/7353727026959-Configure-palm-rejection-for-comfortable-writing
- GoodNotes · Quick gestures for Undo and Redo — https://support.goodnotes.com/hc/en-us/articles/14069931315983-Quick-gestures-for-Undo-and-Redo
- GoodNotes · Select content with the Circle to Lasso pen gesture — https://support.goodnotes.com/hc/en-us/articles/7443556793103-Select-content-with-the-Circle-to-Lasso-pen-gesture
- GoodNotes · Preview Strokes With Apple Pencil Hover on iPad — https://support.goodnotes.com/hc/en-us/articles/9756420431759-Preview-Strokes-With-Apple-Pencil-Hover-on-iPad
- GoodNotes · Zoom, pan, and scroll through pages — https://support.goodnotes.com/hc/en-us/articles/6554036735631-Zoom-pan-and-scroll-through-pages-in-Goodnotes
- GoodNotes · Write with the Zoom Window — https://support.goodnotes.com/hc/en-us/articles/7353756826383-Write-with-the-Zoom-Window
- GoodNotes · Select, Move, and Edit Content With the Lasso Tool — https://support.goodnotes.com/hc/en-us/articles/7353695644175-Select-Move-and-Edit-Content-With-the-Lasso-Tool
- GoodNotes · Draw shapes and build diagrams — https://support.goodnotes.com/hc/en-us/articles/13682939148943-Draw-shapes-and-build-diagrams-in-Goodnotes
- GoodNotes · Using the Eraser with the Samsung S Pen Button on Android — https://support.goodnotes.com/hc/en-us/articles/8373153754639-Using-the-Eraser-with-the-Samsung-S-Pen-Button-on-Android
- Notability · Writing with Apple Pencil（Palm Detection / One-finger Scrolling / Haptics / Double-Tap）— https://support.gingerlabs.com/en-us/articles/16300204-writing-with-apple-pencil
- Notability · Settings: Appearances, Tools, & Gestures（2-finger tap undo / 3-finger tap redo / 3-finger swipe / 可关 pinch zoom / Tap-and-hold Zoom View）— https://support.gingerlabs.com/en-us/articles/16300218-settings-appearances-tools-gestures
- Notability · Squeeze Gestures with Apple Pencil Pro — https://support.gingerlabs.com/en-us/articles/16300052-squeeze-gestures-with-apple-pencil-pro

**Web 平台**
- MDN Pointer events — https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
- MDN `touch-action`（手势开始后修改无效；`manipulation` 去掉双击缩放延迟）— https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action
- MDN `PointerEvent.getCoalescedEvents()` — https://developer.mozilla.org/en-US/docs/Web/API/PointerEvent/getCoalescedEvents
- MDN `pointerrawupdate` — https://developer.mozilla.org/en-US/docs/Web/API/Element/pointerrawupdate_event
- MDN `setPointerCapture()` — https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture

## 5. 当前实现审计

### 5.1 代码路径（`dsh/plugins/sudoku-board/`，网页版复用同一 `client.js`）

| 关注点 | 位置 | 现状 |
|---|---|---|
| 单元格命中 | `src/70-render-board.js:420-423` | 每格 `<rect data-cell>`：`onClick → onSelectCell`、`onPointerDown → onCellPointerDown`、`onContextMenu` 仅 preventDefault；**无 `onPointerMove/Up`、无 pointer capture** |
| SVG `touch-action` | `src/70-render-board.js:1100`、`src/87-board-card.js:1909,2026` | 多选关：`manipulation`（允许平移/双指缩放）；多选开：`none`；其余按钮 `auto` |
| 点选/多选/Ctrl/Shift | `src/87-board-card.js:821-882`（`selectCell`） | 普通 click=单选；Ctrl/Cmd=切换成员；Shift=anchor→clicked 矩形；`multiMode` 时普通 click=切换成员；**修饰键纯选择**（不改多选按钮/高亮） |
| 高亮切换取消多选框 | `src/87-board-card.js:434-444` | 高亮数字实际变化且 `multiModeRef || selected.length>1` → `clearSelection({keepMulti:true})`（清选区、保留多选按钮） |
| 长按（500ms，≤6px） | `src/87-board-card.js:890-978` | 多选关时：pointerdown 起 500ms 计时；触发时把该格加入选区、`multi:true`（**打开多选**）、若该格已填则切高亮；之后 `press.done=true`，移动只 `finish()`（**不加格**）；只吞掉尾随一次 click |
| 多选拖选 | `src/87-board-card.js:884-938` | 仅 `multiMode && !pin` 时：pointerdown 起 `pointermove`；`rangeCells(cell,target)` → **包围矩形**；松手用 `setTimeout(380)` 抑制 click |
| 多选开关 | `src/87-board-card.js:1412-1421` | 切换 `multiMode` 并写 feedback「点格勾选/取消；按住拖动可框选一片；Escape 退出」 |
| 多选/选区持久化 | `src/87-board-card.js:407,485`、`:330-345` | `keepEditorState = multi || selected.length>1 || highlight!==0`（失焦/点外保留）；`saveDraftUi({selection, multi})`；base 的 `selection/multi` 进快照/current-card/live；**长按设的 `multi:true` 会被持久化** |
| 工具栏 | `src/75-render-ui.js`、`web/styles.css` | 页签/选项/快捷行/时间轴；网页版桌面（≥960px 且高≥560）盘面+工具栏左右并排，否则上下堆叠；`@media (max-width:380px)` 再压缩；无 `pointer: coarse` 专用尺寸 |
| 视口/手势 | `web/index.html:5`、`web/styles.css` | `width=device-width, initial-scale=1, viewport-fit=cover`（未禁缩放）；按钮未设 `touch-action`；仅部分元素 `-webkit-tap-highlight-color: transparent`；无 `-webkit-touch-callout`/全局 `user-select` |
| 浮层拖拽/缩放 | `src/87-board-card.js:1787-1840`（pin） | 仅 DSH 聊天卡；3px 阈值；拖后 320ms 抑制 click；未在本次审计范围（网页版无 pin） |

### 5.2 实测数据（Nx25，headless Chrome 144，CDP 触摸/笔模拟）

**A. 长按 / 多选 / 拖选**

| 场景 | 操作 | 实测结果 | 期望（notebook/sudoku.coach 式） |
|---|---|---|---|
| A1 fresh 长按**已填**格 | 高亮 0，长按 `r4c4`（给定 2）700ms | `selection=[]`、`多选=true`、高亮 `highlight:2`；松手仍空选区 | 选中 `r4c4`（一次性多选，多选按钮不变、高亮不切或不清选区） |
| A2 再长按另一已填格 | 高亮 2，长按 `r5c2`（给定 7）700ms | `selection=[]`、`多选=true`、高亮 `highlight:7` | 选中 `r5c2`（或按一次性规则重新锚定） |
| A3 长按**空格** | 长按 `r2c2` 700ms | `selection=[r2c2]`、`多选=true`（按钮亮、写草稿） | 选中 `r2c2`，**不**改多选按钮；一次性 |
| A4 长按后拖动 | 长按 `r2c2` 700ms → 划到 `r2c3`→`r2c4`→`r3c4` | 全程 `selection=[r2c2]`（**不加格**） | 逐格加选：`r2c2,r2c3,r2c4,r3c4`（路径涂抹，非矩形） |
| A5 多选 ON 拖动 | 点多选 → 拖 `r5c2→r5c3→r5c4→r6c4` | `selection=[r5c2,r5c3,r5c4,r6c2,r6c3,r6c4]`（**6 格矩形**） | 逐格加选 4 格（sudoku.coach 同款路径），不是矩形 |
| A6 笔长按空格 | 笔按 `r3c3` 700ms | `selection=[r3c3]`、`多选=true` | 同 A3（一次性，多选不变） |

**B. 笔 / 触直接拖动（多选关）**

| 场景 | 操作 | 实测结果 |
|---|---|---|
| B1 笔点按 | 笔按 `r3c3` 按下期间 / 抬起后 | 按下 90ms、210ms：`selection=[]`；抬起后：`selection=[r3c3]` |
| B2 笔拖动 | 笔按 `r5c2` → 划 `r5c3→r5c4→r6c4` → 抬起 | 选区不变（仍 `[r1c1]`）、`scrollY=0`、无 feedback：**死拖** |
| B3 多选 ON 笔拖动 | 同上但多选开 | 6 格矩形 `[r7c2,r7c3,r7c4,r8c2,r8c3,r8c4]` |
| B4 触屏拖动 | 手指按 `r5c2` → 划到 `r5c5` | 1024×768 下选区不变、`scrollY=0`（死拖）；390 横向拖不滚；**390 纵向拖盘面：`scrollY 0→61`，选区不变**（`touch-action: manipulation` 让浏览器接管滚页） |

**C. 双指 / 误触**

| 场景 | 操作 | 实测结果 |
|---|---|---|
| C1 双指按住 | 手指 1 按 `r4c2`，手指 2 按 `r6c6`，保持 720ms | 第二指触发长按：`selection=[r6c6]`、`多选=true`（第一指计时被清除） |
| C2 双击同一格 | 多选 ON 时快速点 `r2c2` 两次 | 加选→取消（纯 toggle）；无「双击=缩放/选同类」等约定 |

**D. 布局与触控目标（GH Pages，默认 Nx25，工具栏在网页版始终显示）**

| 视口 | 盘面 | 工具栏 | 页面 | 触控目标实测 |
|---|---|---|---|---|
| 1024×768（横屏桌面布局） | 594×594 @ (31,110) | 右侧并排，320×434 @ (669,172) | 1024×768，不滚 | 页签 76×38；快捷行 59×36；顶栏按钮 34 高；时间轴 39×21；数字键 103×46（3×3） |
| 1180×820（横屏桌面布局） | 728×728 @ (42,69) | 右侧 320×434 @ (814,198) | 1180×820，不滚 | 页签 76×38；快捷行 36 高；顶栏 34 高；时间轴 21 高 |
| **768×1024（iPad 竖屏，堆叠布局）** | 722×722 @ (23,158) → 底 880 | `y=901..1092`：数字键 912–998、页签 1004–1030 在首屏内；**快捷行 1036–1062、note 1066–1082、时间轴 1102–1143 超出视口 1024**；页面高 1302 | 需滚动 ~80–280px 才能用撤销/多选/时间轴 | 页签 38×**26**（「链」27×26）；快捷行 40×**26**；时间轴 39×**21**；数字键 117×**40**（6 列）；顶栏 36–38 高 |
| 820×1180（iPad 10.9" 竖屏） | 734×734 @ (43,158) → 底 892 | `y=913..1104`（视口 1180 内可放下）；页面高 1314 | 底部仍多 134px | 页签 38×**26**；快捷行 **26** 高；数字键 117×**40**；时间轴 21 高 |
| 390×844（手机） | 344×344 @ (23,158) | 盘面下方（页面高 942，需滚 98px；工具栏含时间轴在盘面下） | 390×942 | 页签 38×**26**（链 27×26）；快捷行 40×**26**；数字键 54×**40**（6 列）；顶栏 36–38 高；时间轴 39×21 |

> 参考：Material 2 建议 48×48dp（Android）/ 44×44pt（iOS），触摸目标可大于视觉；HIG 建议放大 tap target、控件别被手/笔遮挡。当前 768/820/390 的页签、快捷行、时间轴、顶栏全部低于 44pt；768×1024 首屏放不下「盘面 + 工具栏」。

**E. 截图**（`artifacts/touch-stylus/`；After 未做，均为当前 main 构建）

| 文件 | 内容 |
|---|---|
| `desktop-1024x768.png` | 1024×768 横屏布局（盘面 + 右侧工具栏） |
| `tablet-768x1024-fullpage.png` | 768×1024 整页（1302 高）：盘面占满首屏，工具栏在 `y=901` 起、底被视口截断 |
| `tablet-820x1180-fullpage.png` | 820×1180 整页（1314 高） |
| `mobile-390x844.png` | 390×844 初始：页签/快捷行 26px 高，页面 942 高 |
| `longpress-filled-clears-selection-1024x768.png` | 长按已填 `r4c4=2` 后：`多选` 亮起、**未选格**、高亮切到 2（bug 现场） |
| `longpress-drag-adds-nothing-1024x768.png` | 长按 `r2c2` 后划到 `r2c3/r2c4/r3c4`：仍只选中 `r2c2` |
| `multi-drag-rectangle-1024x768.png` | 多选 ON 拖 `r5c2→r6c4`：6 格大矩形（`已选 6 格 · r6c4`） |
| `pen-hold-empty-1024x768.png` | 笔长按空格 `r3c3`：选中 `r3c3` 且 `多选` 亮起 |

## 6. 问题清单与改进方案

> 优先级：**P0** = 直接让 pad/笔用户觉得「不丝滑/误操作/做不到」；**P1** = 明显落后于 notebook app 的体验；**P2** = 打磨与可配置。每项给「现象/证据 → 根因 → 建议 → 验收」。实现时每项都要有自动化 + 真机验收。

### P0

#### T1. 长按已填格丢选区 + 误开多选（bug）

- **现象/证据**：A1/A2：fresh 高亮 0 时，长按 `r4c4=2` 700ms → `selection=[]`、`多选=true`、高亮切 2；随后长按 `r5c2=7` → `selection=[]`、`多选=true`、高亮切 7。仅当高亮已等于该格数字时才保留选区（`r4c4` 在高亮 2 时重按 → `[r4c4]`）。截图 `longpress-filled-clears-selection-1024x768.png`。
- **根因**：长按回调（`87-board-card.js:950-970`）先 `setSelectionState(next,{multi:true})`（把 `multiModeRef=true`），再对已填格 `setHighlightDigit(digit)`；高亮变化 effect（`:434-444`）看到 `multiModeRef=true` → `clearSelection({keepMulti:true})`，选区被清、多选保持。**「高亮切换取消多选框」规则与「长按=进入多选并选格」互相冲突。**
- **建议**：长按/拖选改为**一次性多选（transient one-shot）**，不写 `multiMode`；长按本身**不切换高亮**（高亮只在普通点已填格/填数/高亮按钮时切）；若保留「长按已填格=高亮该数字」，必须让高亮切换**不取消**由本次长按建立的选区（例如先提交选区、跳过该次取消，或把「取消多选框」限定为「多选按钮 ON 或普通点击触发的多选」）。推荐前者（长按=选择手势，不改变高亮；HIG：避免用同一手势做两件事）。
- **验收**：fresh 高亮 0：长按 `r4c4` → `selection=[r4c4]`、`多选=false`、高亮仍 0；再长按 `r5c2` → 一次性规则（见 T2/§7）；`test/classic` + `ui-check` 新增断言。

#### T2. 长按后拖动不加格；多选 ON 拖动 = 大矩形

- **现象/证据**：A4 长按 `r2c2` 后划 `r2c3→r2c4→r3c4` → 仍 `[r2c2]`（截图 `longpress-drag-adds-nothing-1024x768.png`）；A5 多选 ON 拖 `r5c2→r6c4` → 6 格矩形（`multi-drag-rectangle-1024x768.png`）。sudoku.coach 实测（§7.2）：长按/多选拖动都是**路径逐格加选**，不是矩形。
- **根因**：长按分支在 500ms 后 `press.done=true`，`onMove` 只 `finish()`（`:941-953`）；多选拖选固定用 `rangeCells`（`:912-917`）。
- **建议**：统一「拖动=逐格加选」：
  - 长按（一次性多选）：按下 500ms 后以该格为锚点建立选区；继续拖动时把**指针经过的格**逐个并入选区（`cellFromPoint` + `pointermove`/`coalesced`；不插值，与 sudoku.coach 实测一致；可选「按行/列插值」作为设置）。
  - 多选 ON：拖动同样逐格加选（去掉 `rangeCells` 矩形）；**Shift+点击矩形仅保留为桌面修饰键快捷方式**（不改多选/高亮；文档写明）。
  - 若产品上仍想要矩形框选：放到桌面 Shift+拖动或独立工具，**不要**作为触摸/笔的默认拖动。
- **验收**：长按 `r2c2` 后划 `r2c3/r2c4/r3c4` → 4 格；快速跳 `r4c4→r4c6→r6c4` → 3 格（不插值）；回头不取消；多选 ON 拖 `r5c2→r5c4→r6c4` → 4 格（`r6c2/r6c3` 不选）；Shift+点击仍矩形。

#### T3. 笔/触直接拖盘面是「死拖」

- **现象/证据**：B2 笔拖（多选关）→ 选区不变、无反馈；B4 触屏拖 → 1024 下无反应、可滚页面下滚页。最自然的「笔划过去选一片」完全无效。
- **根因**：多选关时 `handleCellPointerDown` 只起长按计时；`onMove >6px` 直接 `finish()`；`touch-action: manipulation` 让浏览器接管平移；无「笔按下即进入选择/涂抹」路径。
- **建议**（二选一，推荐 A）：
  - **A. 笔优先的直接操作**：`pointerType==='pen'` 按下即选中当前格（按下态/蓝环立即出现）；笔按住拖动 = 逐格加选（一次性多选，不切多选按钮、不改高亮）；笔抬起后选区保留，下一次普通点/笔点重置为单选；`touch-action:none` 覆盖笔（可用 `@media (pointer: coarse)` 或对 SVG 常设 `none`，见 T9/T10 的滚动取舍）。
  - **B. 长按才进入涂抹**：与 sudoku.coach 一致（长按 500ms 后拖动逐格加选）；笔按下但未长按的拖动不选区（若不想让笔误选）。
  - 触屏：建议长按+drag 涂抹；手指直接拖动留给页面滚动/双指手势（或「手指也可选」可配置，见 T16）。
  - 需要定义「一次动作后结束」：下一次普通点/笔点/双指点 = 新单选；Escape/清除 = 清空；填数等切换高亮的动作是否清选区见 T12。
- **验收**：笔按下 0–80ms 内选区/蓝环出现；笔拖 3 格 → 3 格；笔拖松手后选区保持；再点一格 → 单选；触屏长按拖 → 逐格；手指直接拖不误选（或按配置）。

#### T4. 选区/高亮/按下反馈在抬笔后才有；无 peer/同数字高亮、无按下/悬停态、无合并轮廓

- **现象/证据**：B1 笔按下 90/210ms 时 `selection=[]`，抬起后才有；工具按钮无 pressed/dragged 态；选中格仅每格蓝环（多选=多个独立圈）；无同行/列/宫 peer 底色、无同数字高亮（除非另点高亮）；note 行 11px 小字。
- **根因**：选区在 `onClick`（`:420`）；无 pointerdown 选中/按下态；SVG 渲染只有 selection ring；`onMouseEnter/Leave` 仅用于工具条显隐（且 hover 在笔上行为未验证）。
- **建议**：
  - 按下即反馈：`pointerdown` 选中 + 按下态（cell `data-sb-pressed`/`:active` 样式）；`pointerup` 若未拖动则保持；`click` 仅作兼容/键盘。
  - 选中即「关联高亮」：选中格所在行/列/宫淡色 peer tint；选中已填格/同数字候选 → 同数字强调（sudoku.coach 做法；可做成设置，默认开/关由用户定，见 §9）。
  - 活动格（最后选中/锚点）与普通选中格区分（实心/粗环）；连续选区画**合并轮廓**（SVG 路径沿格边），减少「每格一圈」的噪声。
  - 工具按钮：`:active`/`data-pressed` 即时态；长按 500ms 期间给进度反馈（如环/触觉），不要「按了半秒突然变」。
  - 悬停：笔 hover（Apple Pencil 2/Pro 支持）可显示「将选中/将落子」预览；**不**用 hover 触发动作（HIG）；`@media (hover:hover)` 限定 hover 效果，避免触屏粘住。
  - 触觉：Android `navigator.vibrate(8–12ms)` 用于选中/撤销/长按触发（iOS Safari 不支持，忽略）；不滥用（HIG）。
- **验收**：笔按下 → 蓝环/按下态 ≤1 帧；peer/同数字高亮随选区即时更新；多选 4 格显示合并轮廓；按钮按下态可见；`prefers-reduced-motion` 下不抖动。

#### T5. 触控目标过小 + 768×1024 竖屏工具栏在首屏外

- **现象/证据**：D 表：390/768/820：页签 26px 高（「链」27×26）、快捷行 26px、时间轴 21px、数字键 40px、顶栏 34–38px；1024/1180：页签 38、快捷行 36、顶栏 34、时间轴 21。768×1024：盘面底 880、工具栏 901–1092、视口 1024 → **快捷行（撤销/双值/自动1/多选/重做）从 1036 起、时间轴 1102–1143 都在首屏外**，页面 1302 高；截图 `tablet-768x1024-fullpage.png`。390 页面 942 高（需滚 98px）。
- **根因**：`web/styles.css` 仅在 960px 断点切桌面/堆叠；堆叠布局把盘面按宽度撑满（722），工具栏顺排在下面；移动/平板共用 26px 紧凑页签；无 `pointer: coarse` 尺寸；无 `100dvh`/首屏约束。
- **建议**：
  - 触控目标：`@media (pointer: coarse)` 下页签/快捷行/时间轴/顶栏/卡片标签 ≥44px 高（视觉可 36–40，但**命中区 ≥44**，Material 允许 target 大于视觉；间距 ≥8dp）；数字键 ≥44×44；页签字号 ≥12–13px、去掉纯图标化小字。
  - 平板竖屏（约 600–959px）：**首屏 = 盘面 + 主工具**：盘面尺寸 = `min(可用宽, 100dvh − 顶栏 − 数字键盘 − 安全区)`；数字键盘/页签固定/粘在底部或紧贴盘面；时间轴/说明/次要动作（随机/导入/导出/重做）收进折叠/更多；`100dvh` + `env(safe-area-inset-bottom)`；避免整页滚动才能填数。
  - 横屏平板（≥960）：保持左右并排，但页签/快捷行/时间轴命中区 ≥44；工具栏可在盘面旁吸顶。
  - 工具顺序/可达性：数字键盘优先（1–9 大键），页签与快捷行不抢主位；可选「常用动作条」可定制（GoodNotes/Procreate 做法）。
  - 390 手机：首屏内至少「盘面 + 数字键盘 + 页签」；时间轴折叠。
- **验收**：在 390×844、768×1024、820×1180、1024×768、1180×820 下：所有可点控件命中区 ≥44×44（或明确例外，如时间轴 chip 至少 44 高）；768×1024 首屏内可完成「选格 → 点数字 1–9 → 撤销」无需滚动；盘面不因工具栏出现/收起而跳；无横向溢出；`env(safe-area-inset-bottom)` 生效。

#### T6. 多选状态粘滞、平板上无 Esc 退出

- **现象/证据**：A3/A6 长按后 `多选=true` 并写草稿（`:485`）；点外部/失焦保留（`:407` `keepEditorState`）；`清除/0` 只清选区保留多选（`:1010`）；平板上没有 Esc 键，只能点 26px 的「多选」按钮退出；`重做` 才彻底清。用户原话「不触发多选状态，相当于一次性的多选」。
- **根因**：长按复用持久 `multiMode`；无 touch 专用退出路径；`multi` 进草稿/snapshot。
- **建议**：
  - 长按/笔拖 = **一次性多选**：不设 `multiMode`、不写 `multi:true`（选区本身可持久化为 `selection`，`multi:false`）；下一次普通点/笔点 = 新单选；`Escape`/`清除/0` 清空；动作（见 T12）后按规则清/留。
  - 保留 `多选` 按钮的显式持久模式（桌面/批量候选仍有用），但：触摸下点外部或再次点「多选」可退出；或加「退出多选」可见按钮/浮条；`multi:true` 是否进草稿要复核（至少长按不再写）。
  - 触屏下点「多选」按钮保持显式模式，但要给清晰状态（按钮高亮 + 选区信息 + 退出入口）。
- **验收**：长按后 `multi=false`、草稿 `ui.multi=false`；刷新后不复活多选；点外部后仍可单选（若 2+ 选区按持久选区规则保留，`multi=false`）；点「多选」可退出；`Escape` 仍清。

#### T7. 双指 / 手掌误触与无笔优先

- **现象/证据**：C1 双指按住 720ms → 第二指触发长按 → `多选=true` + 选中 `r6c6`；无 `pointerType` 分工、无 palm 判断、无「笔按下时忽略触摸」；无 `setPointerCapture`/`pointercancel` 状态机（长按 timer 只被 pointerup/cancel/move 清）。
- **根因**：`handleCellPointerDown` 对每个 pointer 独立起长按；第二个 pointerdown 只 `clearTimeout(longPressRef.current.timer)` 然后覆盖 `longPressRef.current`（第一指计时被清、第二指接管），无「多指即取消长按」；不区分 `pointerType`；无接触面积（`event.width/height`）判断。
- **建议**：
  - 多指守卫：任一时刻活跃 pointer >1 → 取消长按/拖选（交给双指手势）；双指轻点撤销、三指轻点重做（T8）。
  - 笔优先：记录活跃 pen pointer；`pointerType==='pen'` 按下期间及其后 ~300–500ms 忽略 `touch` 的选中/长按/点击（防止手掌/手指同时落屏）；`pointerType==='touch'` 且接触面积大（`width/height` 阈值，需真机标定）→ 视为掌/掌缘忽略；提供「仅笔选择 / 手指只做手势」偏好（类似 Procreate Disable Touch actions；Notability 写 Pencil 时手指滚动）。
  - `setPointerCapture` + `pointercancel`：手势被系统打断（来电/多任务/通知）时干净收尾，不残留长按/拖选状态；`lostpointercapture` 同。
  - 长按/拖选期间 `preventDefault` + 预先 `touch-action:none`（T9/T10）。
  - 双指缩放/平移若启用，与「双指轻点撤销」区分：位移/缩放阈值 + 时间窗（轻点=两指落屏<250ms 且位移<8px）。
- **验收**：双指按住 ≥700ms 不触发长按/多选/选区；笔按下时手指触屏不改变选区/不高亮；`pointercancel` 后无残留 timer/选区；真机 iPad：手掌/手腕搭屏不产生选区/长按（系统拒绝 + 我们的 touch 忽略双保险）；Android/Windows 真机同样验证。

### P1

#### T8. 没有撤销/重做手势；时间轴/撤销按钮太小

- **证据**：仅「撤销」按钮（390/768 为 40×26；1024 为 59×36）与时间轴块（21px 高）；无手势。Notebook 约定：Procreate 2-finger tap undo / 3-finger tap redo / 2-finger hold rapid undo；GoodNotes 2-finger double tap undo / 3-finger double tap redo；Notability 2-finger tap / 3-finger tap 或 3-finger swipe（可配置）；Apple HIG：3-finger swipe undo/redo 是 iPadOS 标准，勿重定义、勿与系统手势冲突。
- **建议**：在盘面实现 **2-finger tap = 撤销 / 3-finger tap = 重做**（与 Procreate/GoodNotes/Notability 一致；避开 iPadOS 系统三指横滑/四指切换 app 的冲突）；可选 3-finger swipe 模式（设置）；操作后 toast 显示「撤销：填 r4c1=2」并高亮时间轴节点（HIG：show results of undo）；2-finger hold 连续撤销可选（延迟可调）；不与页面滚动/缩放冲突（双指轻点位移阈值）；触屏下时间轴块命中区 ≥44。
- **验收**：2 指轻点 → 撤销 1 步（记录 `撤销：…` 节点）、3 指轻点 → 重做；与双指缩放/平移不冲突；`ui-check` 触摸手势测试；iPad Safari 真机无系统手势冲突；桌面不受影响（Ctrl+Z 仍可用）。

#### T9. 无盘面缩放/平移/双击缩放/放大镜

- **证据**：盘面固定宽度；页面 pinch 会缩放整个页面（`viewport-fit` 未禁缩放）；无双击缩放；无放大镜/zoom window；候选数字在 390 上很小（344/9≈38px 格，9 个候选挤在 38px 内）。
- **建议**：参考 GoodNotes（双指缩放/平移、双击缩放、Zoom Window）/ Notability（Tap and hold to enter Zoom View）/ Procreate（pinch/pan、Quick-Pinch）；至少：
  - 盘面双指 pinch 缩放 + 双指拖平移（或明确「页面缩放 vs 盘面缩放」策略，避免误缩放整页）；双击盘面放大/还原（居中点击格）；缩放后仍保持格命中准确；提供「适应屏幕/100%」。
  - 可选「放大镜/zoom window」：在盘面一角显示当前格的放大候选/数字（对 pad 小屏与候选标注很有用）。
  - `touch-action` 与手势状态机：盘面 `touch-action:none`（自己处理 pan/zoom），页面其余区域可滚；或 `pan-y` 让页面竖滚 + 横向/双指自管；需真机验证 Safari。
- **验收**：双指缩放/平移盘面顺滑（≥60fps 目标）、双击放大/还原；页面不误缩放；缩放后点格/候选/拖选坐标准确；无候选/数字模糊（矢量缩放）。

#### T10. 双击缩放/误触与 hover 行为

- **证据**：`touchActionBtn: auto`（工具按钮）、`touchActionSvg` 随多选切换；`web/index.html` 未禁 user zoom；`-webkit-touch-callout` 未设；`user-select` 仅局部；`onMouseEnter/Leave` 控制 hover（DSH 卡片工具条显隐）；pen hover 在 Chrome 会合成 mouseover/mouseenter（E1 plog）。
- **建议**：
  - 所有可交互控件 `touch-action: manipulation`（去双击缩放延迟/双击缩放），盘面按 T9 自管；`-webkit-tap-highlight-color: transparent`；`user-select:none`；`-webkit-touch-callout:none`（长按不弹系统菜单/放大镜）；`overscroll-behavior` 控制页面回弹。
  - hover 效果包 `@media (hover:hover) and (pointer:fine)`；笔 hover 单独用 `pointerType==='pen'` 处理（预览/工具提示），不触发 mouseenter 式工具栏显隐/闪烁；`pointerleave` 清理。
  - 双击盘面/按钮：明确约定（盘面=缩放；按钮=连点两次即两次操作，不缩放）；测试 iPad 上快速连点数字键不触发页面缩放。
- **验收**：iPad Safari 连点数字/页签不缩放页面；长按盘面不弹系统菜单/选字；pen hover 不导致工具栏闪烁/遮挡；桌面 hover 行为不变。

#### T11. 输入流：选格 → 切页签 → 点数字；默认高亮；无最近工具/数字优先；触屏无键盘快捷键

- **证据**：390/768 下页签 26px 高且排在数字键盘下方（堆叠时顺序为数字键盘→页签→信息行）；默认页签「高亮」；填数要选格→点「填数」→点数字；候选同理；数字键盘 1–9 与高亮/填数/候选共用（取决于当前页签）；平板无 Q/W/E 快捷键；无「最近使用的工具/数字」。
- **建议**：
  - 数字优先 / 选择优先可选（sudoku.coach 有 `Selection First / Number First` 设置）：选择优先=先选格再点数字；数字优先=先点数字再点格；触屏默认哪种由用户定（见 §9）。
  - 触屏默认/记忆最近工具与最近数字；数字键盘常驻（不随页签消失，或至少 1–9 常驻）；填数/候选切换做成明显分段控件；高亮数字与「填入数字」视觉区分（避免把高亮当填数）。
  - 页签/选项布局：触屏上数字键盘为主、页签为次；把「高亮/着色/候选色/双色/链/ALS」等标注工具收进「标注」二级或横向滚动 tab，减少主屏 8 个 26px 小 tab。
  - 键盘快捷键仍保留给桌面；触屏不依赖。
- **验收**：390/768 下从「点格」到「填入数字」≤2 次触控（选格→数字，若数字优先则相反）；最近工具/数字生效；页签切换不导致布局跳动；用户可在设置里切换选择优先/数字优先。

#### T12. 一次性多选/选区的状态语义与持久化

- **证据**：选区/多选/高亮三套状态互相影响（高亮切换清多选框；`keepEditorState`；草稿 `ui:{selection,multi}`；快照 `selection/multi`；`apply` 携带；tag 带 cells）；长按写 `multi:true`；填数因高亮切换清选区（`runAction` 改高亮 → effect 清）；候选 toggle 保留选区；Escape 清并删草稿 ui。
- **建议**：在 T1/T2/T3 方案里写死状态机：
  - 三种「多选来源」：显式 `多选` 模式（`multi:true`，持久）；修饰键（Ctrl/Shift，纯选择，`multi` 不变）；**一次性多选**（长按/笔拖，`multi` 不变，不持久为 `multi:true`；选区本身可持久化为 `selection`，2+ 格按现有规则进草稿/快照/tag；1 格一次性不落盘）。
  - 结束条件：普通点/笔点（新单选）；Escape/清除/0；`重做`；切题/应用新卡；动作后：填数等切换高亮的动作是否清选区——建议**批量动作后保留选区**（让用户能连续填/删同一批格），若保留则高亮切换不再清「一次性/修饰键」选区；若按现有「高亮切换清多选框」则至少不要清一次性选区。**此项需产品决定（§9）**。
  - 文档/测试：`persistentSelectionState`、`makeSnapshot`、tag cells、apply、sidebar/live、draft 恢复；`multi` 与 `selection` 组合（0/1/2+ 格；`multi:false` + 2 格 = 纯选择/一次性）。
- **验收**：长按/笔拖后 `multi=false`；刷新后选区按规则保留、`多选` 不亮；tag 带所选格；apply 新卡保留 `selection/multi`；填数/候选后行为符合约定；旧草稿/快照兼容。

#### T13. 低延迟/高采样/性能

- **证据**：选区依赖 `click`；`pointermove` 逐次 `setSelectionState`（React setState + rerender）；未用 coalesced/`pointerrawupdate`/`setPointerCapture`；拖框用 380ms `setTimeout` 抑制 click；无 pointercancel 状态机；无 frame 预算。
- **建议**：
  - 输入：`pointerdown` 选中/开始手势；`setPointerCapture`；`pointermove` + `getCoalescedEvents()`（若可用）批量取点；`pointerrawupdate` 仅用于高保真涂抹（需 feature detect；MDN 标注非 Baseline，Safari 支持需核实）；`pointerup`/`pointercancel`/`lostpointercapture` 收尾；去掉 380ms 抑制，改用「本次手势已处理 pointerdown → 忽略紧随 click」的短窗（或 `event.preventDefault()` on pointerdown + 不依赖 click）。
  - 渲染：拖选/涂抹时按 rAF 合并选区更新（每帧最多一次 setState），或直接更新 SVG 选区层（`data-sb-selection`）并在帧末提交 state；候选/数字层继续用现有 cache；避免每个 pointermove 都重建整盘（现有 P1.3 缓存保持）。
  - 手势期间 `preventDefault` + 预设 `touch-action`；避免滚动/双击缩放打断。
  - 性能预算：拖选 10 格/60fps 下无 long task >50ms；用现有 perf 基线（`docs/perf-baseline.md`）扩展 pointer 场景；记录到 issue/PR。
- **验收**：拖选/涂抹 60fps 采样（headless CDP trace 或 PerformanceObserver）；快速划 9 格不丢格（coalesced 采样）；无 `setTimeout` 竞态；`pointercancel` 后状态干净。

### P2

#### T14. DSH 侧栏 / 聊天卡（共用 BoardCard）

- 共用 `client.js`：侧栏 420/760 紧凑布局、聊天卡（工具条 hover/focus 显隐、tag 按钮 22px 高、pin 浮层 3px 拖动/320ms 抑制、pin 缩放）。
- 建议：T1–T7 在 `BoardCard` 内实现即同时覆盖；另审：聊天卡工具条在笔 hover/触摸下的显隐与布局跳动；tag 按钮 22px 高（触控目标）；pin 浮层拖拽/缩放手势与盘面选择冲突；侧栏 420 下页签/数字键尺寸。
- 验收：DSH 默认 MaEw / classic `ui-check`（760/420）+ pin/sidebar 检查不回归；真机 DSH 侧栏在 pad 上可用。

#### T15. 视觉/动效/触觉打磨

- 合并选区轮廓、活动格强调、选中过渡（≤120ms，`prefers-reduced-motion` 关闭）、按下/拖动状态、toast 位置（靠近手指/盘面，不遮挡）、触觉（Android vibrate；iOS 无）、笔 hover 预览。
- 验收：视觉回归截图；reduce-motion；暗色主题；对比度。

#### T16. 可配置项（localStorage，可恢复默认）

- 笔/指分工（仅笔选择 / 手指也可选 / 手指只手势）；palm 灵敏度/忽略触摸；拖选=逐格/矩形；选择优先/数字优先；双指撤销/三指重做开关；缩放/双击缩放；触觉开关；工具栏顺序/隐藏。
- 参考：Procreate Gesture Controls / Disable Touch actions；GoodNotes Stylus & Palm Rejection；Notability 手势与 pinch zoom 开关。设置 UI 放「说明」弹窗或独立设置页；持久化 + 恢复默认。
- 验收：每项开关生效且刷新保留；默认值经真机验证。

#### T17. 可发现性 / 帮助

- 触屏手势速查（长按拖选、双指撤销、三指重做、双指缩放、双击缩放、手掌放置）；首次进入提示（可关）；笔 hover 工具说明；帮助弹窗更新（当前 `web/src/app.js` 帮助是桌面键盘视角）。
- HIG：自定义手势要 discoverable / easy to learn / 不是唯一路径（按钮仍保留）。
- 验收：帮助文案与实现一致；`ui-check`/web test 检查帮助内容。

#### T18. 无障碍 / 左右手 / 分屏

- 左右手：工具栏可切左/右/底部；控件不被手遮挡（HIG）；分屏/台前调度宽度 320–1366 自适应；横竖屏切换保持选区/工具；VoiceOver/键盘可达；`prefers-reduced-motion`；大字号；对比度；`env(safe-area-inset-*)`。
- 验收：320/390/600/768/820/1024/1180/1366 × 横竖；横竖切换不丢选区；键盘/读屏可用。

#### T19. 真机测试矩阵与自动化

- 设备：iPad（9.7/10.2/10.9/Air/Pro）+ Apple Pencil 1/2/Pro（Safari）；Android 平板 + S Pen/通用笔（Chrome）；Windows 平板（Edge/Chrome）；桌面 Chrome/Safari/Firefox 回归。
- 自动化：把本次 CDP 触摸/笔脚本沉淀进 `web/test/` 或 `ui-check`（`--touch` 模式）：长按已填/空格、拖选路径、多选拖选、笔按下/拖/抬起、双指误触、双指撤销、缩放、布局与触控目标断言；截图 Before/After。
- 真机清单：palm 搭屏、快速连续点数字、边缘手势、通知打断（pointercancel）、横竖切换、分屏、Safari 地址栏收缩、Apple Pencil hover/双击（网页可拿到的部分）、120Hz 手感、延迟主观评分（1–5）与录屏。
- 验收：Phase 0/1 各一轮真机清单签字 + 录屏；已知不可用项（如网页拿不到 Pencil 双击/挤压、iOS 无 vibrate）写进帮助/issue。

## 7. 专项：「长按多选」= 一次性、逐格加选（用户 2026-12-26 12:35 需求）

### 7.1 需求原文

> 「我希望"长按多选"但是不触发"多选"状态，相当于一次性的多选，然后"长按多选"不是大矩形，而是选到哪个格子就加上哪个格子。如果没听懂，可以研究 sudoku.coach 的界面」

### 7.2 sudoku.coach 实测记录（2026-12-26，`/en/play/moderate`，headless Chrome 触摸模拟；第三方界面，仅作交互参考）

| 手势 | 结果 |
|---|---|
| 单指轻点 `r4c4` | 单选 `r4c4`（蓝环）；同行/列/宫米色 peer 高亮；无持久「多选」按钮亮起 |
| 按住 `r4c4` 850ms（不移动） | 仅 `r4c4` 蓝环（按下期间已选中）；**没有**多选状态/按钮变化 |
| 按住后拖 `r4c4→r4c5→r4c6→r5c6` | 选中 `r4c4,r4c5,r4c6,r5c6`（L 形路径，**不是** 4×3 矩形）；相邻格边合并成连续蓝轮廓 |
| 快速跳 `r4c4→r4c6→r6c4`（每步一次 move） | 只选中 `r4c4,r4c6,r6c4`（**不插值**，只加指针所在格） |
| 路径回头 `r4c4→r4c5→r4c4→r6c4` | `r4c4,r4c5,r6c4`（回头**不取消**已选） |
| 松手后 | 多选选区**保留**；下一次普通轻点 `r4c5` → 变单选 `r4c5`（一次性结束） |
| 已有选区后再长按 `r2c2` 拖 `r2c3` | 选区**替换**为 `r2c2,r2c3`（每次长按=新的一次性选区） |
| 轻点已选中的 `r4c4`（长按拖选后） | 变单选 `r4c4`（普通点=重置单选，不 toggle） |
| 工具栏 `Toggle Multi-Cell-Selection`（独立开关） | 开启后：轻点累加（`r1c1`、`r3c2`、`r3c3` 逐个加入，已有 `r5c2..r6c4` 保留）；拖动 `r5c2→r5c3→r5c4→r6c4` → 选中这 4 格（**仍是路径，不是矩形**） |
| 矩形框选 | sudoku.coach 触摸/笔路径里**没有**包围矩形框选（桌面 Shift/Ctrl+点击=逐个加选/选同类） |

### 7.3 现状 vs 目标

| 维度 | 现在（本应用） | 用户期望（≈ sudoku.coach） |
|---|---|---|
| 长按是否改「多选」按钮/持久状态 | 是：`multi=true`，写草稿 | **否**：一次性，`multi` 不变、不持久 |
| 长按已填格 | 选区被清空 + 高亮切换（T1 bug） | 选中该格；不丢选区 |
| 长按后拖动 | 不加格（A4） | 指针经过的格逐个加入（路径涂抹） |
| 多选 ON 拖动 | 包围矩形（A5） | 同样逐格加选（若保留显式多选模式） |
| 松手后 | 多选保持 ON；点外部仍多选；无 Esc 退出 | 选区保留；下一次普通点=单选；无持久多选状态 |
| 再次长按 | 若已多选，则变拖框 | 开始新的一次性选区（替换） |

### 7.4 建议方案（并入 Phase 0）

1. **状态**：新增「一次性多选」来源标记（例如 `selectionMode: 'oneShot' | 'modifier' | 'multi' | null`，或 ref `oneShotRef`；不写进 `multi`，不写草稿 `ui.multi`；选区本身按现有 `selection` 规则持久化，`multi:false`）。`multi` 按钮只由 `[data-sb-multi-toggle]` 改变（与 Ctrl/Shift 纯选择一致）。
2. **手势**：
   - 长按 500ms（≤6px）→ 以该格为锚点**新建**一次性选区（替换旧选区）；**不切高亮**；继续拖动 → `cellFromPoint` 逐格并入（不插值；用 coalesced 采样提高跟手；回头不取消）；松手保留选区。
   - 笔：按 T3 方案 A（按下即选中，拖动逐格加选）或 B（长按后拖）；**不切多选按钮、不切高亮**。
   - 多选 ON：轻点 toggle 不变；拖动从 `rangeCells` 矩形改为**逐格加选**（与长按统一；如要矩形仅保留桌面 Shift+点击）。
   - 下一次普通点/笔点：`selectCell` 走单选（`wasMulti=false` 且非 Ctrl/Shift/非一次性延续）→ 重置为单选；Ctrl/Shift 仍纯选择；多选 ON 时普通点仍 toggle。
   - `Escape`/清除/0：清选区（多选按钮保持原状，若 ON 则仍 ON）；`重做` 清。
3. **高亮规则**：长按/笔拖/拖选**不改高亮**；高亮切换是否取消选区：仅取消「显式多选 ON」的框，或保留现有规则但**排除**本次手势自己建立的一次性选区（推荐：长按/笔拖不切高亮，问题自然消失；普通点已填格仍切高亮并按现有规则处理）。
4. **动作后**：填数/候选/着色/清空作用于全部选中格；填数会切高亮——按 §9 决策：建议**批量动作后保留选区**（一次性多选也保留），用户可继续对同批格操作；或按现有规则清多选但不清一次性。需在实现前定死并写测试。
5. **持久化/同步**：`selection` 2+ 格进草稿/快照/current-card/live/tag（`multi` 按真实按钮状态）；`apply` 携带；长按不写 `multi:true`；1 格一次性不落盘；刷新后 `multi` 不亮。
6. **验收**（自动化 + 真机）：
   - 长按已填 `r4c4`（fresh 高亮 0）→ `selection=[r4c4]`、`multi=false`、高亮 0；再长按 `r5c2` → 新一次性选区 `[r5c2]`（替换）或按「拖选」规则；不出现空选区 + 多选亮。
   - 长按 `r2c2` + 划 `r2c3→r2c4→r3c4` → 4 格；快速跳 `r4c4→r4c6→r6c4` → 3 格；回头不取消；松手保留；下一次点 `r1c1` → 单选 `r1c1`。
   - 多选 ON 拖 `r5c2→r5c4→r6c4` → 4 格（非 6 格矩形）；轻点 toggle 仍工作；Shift+点击仍矩形（桌面）。
   - 长按后 `multi=false`、草稿 `ui.multi=false`；刷新不复活多选；tag 带 cells；apply 新卡 `selection` 保留、`multi:false`。
   - 双指按住不触发长按/一次性选区（T7）；手掌搭屏不选格。
   - `ui-check` 新增触摸/笔测试 + `test/classic` 状态机单测（纯函数化手势决策，类似 `twoPairClickState`）。

## 8. 分阶段路线图（建议，待确认）

> 每阶段一个 PR（或小 PR 序列），都带 Before/After 截图 + 真机清单；不要一次全做（用户：「这个细节很多，直接开始做肯定很多问题」）。

**Phase 0 — 止血 + 用户已提需求（预计 1–2 个 PR）**
- T1 长按已填格 bug；T2/T3/T6/§7 一次性多选 + 拖选逐格加选 + 笔直接拖选；T4 按下即反馈 + peer/同数字高亮 + 合并轮廓（先做基础版）；T5 触控目标 ≥44 + 768×1024 首屏布局；T7 多指/笔优先/palm 基础守卫；T10 touch-action/callout/hover 基础。
- 目标：pad 上「笔点即选、拖哪选哪、长按一次性、填数不用滚屏、双指不误触」；长按多选需求落地。
- 验收：自动化（CDP/ui-check）+ iPad/Android 真机一轮 + 录屏。

**Phase 1 — 手势/输入流/低延迟（1–2 个 PR）**
- T8 双指撤销/三指重做；T9 盘面缩放/平移/双击缩放（+ 可选放大镜）；T11 数字优先/选择优先 + 最近工具/数字 + 触屏工具布局；T12 状态机定稿与持久化；T13 coalesced/pointerrawupdate/rAF/性能预算；T10 余下。

**Phase 2 — 打磨/可配置/无障碍（1–2 个 PR）**
- T14 DSH 侧栏/卡；T15 视觉/触觉；T16 设置项；T17 帮助/可发现性；T18 左右手/分屏/无障碍；T19 真机矩阵与自动化沉淀。

**建议先做的「最小可感知」组合**：T1 + §7 长按一次性/逐格加选 + T4 按下即选/peer 高亮 + T5 768 竖屏/触控目标。做完这一组，pad 手感就会有质变；其余按反馈排。

## 9. 待确认决策（请用户/产品拍板）

1. **笔/指分工**：推荐「**笔 = 选择/编辑；手指 = 滚动/缩放 + 双指撤销/三指重做**」（Notability/Procreate 默认），手指也可编辑做成可选；还是「手指也可直接选/拖（仅双指手势保留）」？（影响 T3/T7/T9 的实现与测试）
2. **拖选语义**：是否把「多选 ON 拖动」也从矩形改成**逐格加选**（与长按统一；矩形只留桌面 Shift+点击）？还是保留多选 ON 的矩形、仅长按改逐格？
3. **动作后选区**：填数/候选/着色后是否保留选区（便于连续操作）？若保留，需放宽「高亮切换取消多选框」规则；若不保留，一次性多选只对「候选/着色/链/候选色」等不改高亮的批量动作有用。
4. **手势与缩放**：撤销/重做用「双指轻点/三指轻点」（Procreate/GoodNotes/Notability 习惯，避开 iPadOS 三指横滑）还是「三指横滑」（Apple 标准）？盘面是否要双指缩放/平移 + 双击缩放 + 放大镜（GoodNotes Zoom Window 式）？平板竖屏是否强制「盘面+数字键盘」一屏（需压缩盘面）？

（其余细节可在实现 PR 里按本文默认建议推进。）

## 10. 验证与测试计划

### 10.1 自动化（可落地到 `web/test` / `ui-check`）

- **纯函数**：把手势决策抽成纯函数（参考 `twoPairClickState` 的写法）：`touchGesturePlan(...)`（长按/拖选/多选/笔优先/双指守卫/一次性状态）→ 单测覆盖状态机。
- **CDP 触摸/笔**（headless Chrome，`Input.dispatchTouchEvent` / `Input.dispatchMouseEvent pointerType:'pen'`）：
  - 长按已填/空格/拖选路径/快速跳/回头/松手/下一次点/再次长按；
  - 多选 ON 拖选逐格；Shift+点击矩形（桌面）；Ctrl 纯选择；
  - 笔按下即选、笔拖逐格、笔抬起、笔+手指同时落屏、双指按住、双指轻点撤销、三指轻点重做、pointercancel；
  - 布局：390/768/820/1024/1180 触控目标 ≥44、768 首屏可达、无横向溢出；
  - 持久化：草稿 `ui.multi=false`、刷新、tag cells、apply、sidebar/live。
- **回归**：现有 `test/run.mjs`、`test/classic.test.mjs`、`ui-check --classic`（82/82）、`ui-check` 默认 MaEw、web `puzzles.test`；重点防回归：Ctrl/Shift 纯选择、高亮切换取消多选框、`多选` 持久模式、快照/tag/apply、侧栏自动跟随、pin。
- **性能**：拖选/涂抹 60fps 采样；无 long task >50ms；对比现有 perf 基线。

### 10.2 真机清单（每阶段一轮）

- 设备：iPad（至少 1 台 + Apple Pencil；如可能 iPadOS Safari 最新）+ Android 平板（S Pen/通用笔）+ Windows 平板；桌面 Chrome/Safari 回归。
- 必测：手掌/手腕搭屏、快速连点数字、笔拖选/长按、双指撤销/三指重做、双指缩放/平移、页面滚动、通知/多任务打断、横竖切换、分屏/台前调度、Safari 地址栏收缩、Apple Pencil hover/双击（可拿到的部分）、120Hz 手感、主观延迟评分、误触次数。
- 记录：录屏 + 每项 pass/fail + 已知不可用项（网页拿不到 Pencil 双击/挤压、iOS 无 vibrate 等）。

## 11. 附录：复现与数据

- 审计环境：macOS 26（Darwin arm64）、Chrome Headless 144.0.7559.20（`chrome-headless-shell`）、CDP；本地 `python3 -m http.server 8801` 服务 `web/dist`（main `a978a11` 构建；`index.html`/`app.js`/`styles.css` 与线上 `gh-pages@118c068d` sha256 一致）。
- 关键选择器：盘面 `figure svg[data-sb-svg]`（600/594/722/344 px 等）、格 `[data-cell="rNcM"]`、选区 `[data-sb-selection]`、多选 `[data-sb-multi-toggle]`、高亮选项 `[data-sb-option^="highlight:"]`、工具页签 `[data-sb-tool]`、选项 `[data-sb-options] > button`、快捷行 `[data-sb-toolbar-info] > button`、时间轴 `[data-sb-history] button`（或 `开始` 块）。
- 复现要点：
  - 长按：`Input.dispatchTouchEvent touchStart` 于格中心，`sleep(700)`，读状态；`touchEnd`。
  - 拖选：`touchStart` 后每格 `touchMove` + 120–160ms；`touchEnd`。
  - 笔：`Input.dispatchMouseEvent`（`mousePressed/mouseMoved/mouseReleased`，`pointerType:'pen'`，`button:'left'`，`buttons` 1/0）。
  - 双指：`touchStart` 两次（第二点加入 `touchPoints` 数组，id 1/2）。
  - 尺寸：`getBoundingClientRect()`；`getComputedStyle(svg).touchAction`。
- 原始数据：`/tmp/sudoku-work2/audit/audit.json`、`/tmp/sudoku-work2/audit2/audit2.json`（一次性审计产物，未入库；关键数值已写入 §5.2）；截图见 `artifacts/touch-stylus/`。
- 注：截图中的 `多选` 亮起/高亮数字/选区状态来自连续测试序列的残留（如 A4 截图高亮 2 来自前一步 A1），不影响结论；A1/A2 的 bug 在 fresh 页面单独复现（`probe-final.mjs`：fresh `hl:0` → 长按 `r4c4` → `sel:[], multi:true, hl:highlight:2`）。

## 12. Phase 0 实施记录（2026-12-26 晚）

> 用户 14:29「开工」确认按默认取舍实施 Phase 0；分支 `agent/sudoku-puzzles-af120ba06859-p0`，PR 见 issue #12。本节记录实际落地、实测 Before/After、测试与遗留；Phase 1/2 未做。

### 12.1 范围（已实现）

| 项 | 状态 | 落地 |
|---|---|---|
| T1 长按已填格丢选区 + 误开多选 | ✅ | 长按/笔拖改为**一次性选区**（不写 `multi`、不切高亮）；`highlightDigit` effect 只清 `多选` ON 的框；fresh 长按 `r4c4=2` → `[r4c4]`、多选 OFF、高亮 0 |
| T2 长按后拖动不加格 / 多选拖动大矩形 | ✅ | 统一 `paintSelectionAdd` 逐格加选（长按拖、笔拖、多选 ON 拖；不插值、回头不取消）；Shift+点击矩形仅桌面保留 |
| T3 笔/触直接拖盘面死拖 | ✅ | 笔：按下即选 + 拖动逐格加选（一次性、不切高亮）；触摸：长按 500ms 后拖动加选；快速手指拖动 = 手动滚页（`touch-action:none` + `scrollBy` 最近可滚动祖先/窗口）；鼠标快速拖动不选框 |
| T4 按下即选 / peer / 合并轮廓 | ✅ 基础版（**peer 淡底 2026-12-27 晚（续四）已按用户反馈移除**） | 笔按下即出选区；选中即活动格同行/列/宫（混沌：行/列/同色组）peer 淡底 `[data-sb-peer]`（**已移除**：`[data-sb-peer]` 不再渲染，`peerFill` 删除；保留选区 rect/合并外轮廓/同数字高亮）；合并外轮廓 `[data-sb-selection-outline]`（相邻格 4 段、不连续各自轮廓）；活动格更深填充 `selectionActiveFill`；工具按钮 `:active` 态已有 |
| T5 触控目标过小 + 768 竖屏首屏 | ✅ | 390/768/820 堆叠布局：顶栏压缩、盘面 `min(100%, 100dvh − 350px)`、数字键 46px、页签 44px、快捷行 44px、时间轴 44px、顶栏按钮 44px；页签手机 4×2 / 平板单行 8 个；信息行手机两行 / 平板一行；手机 note 单行省略。`(pointer: coarse)` 下 1024/1180 并排布局的页签/快捷行/顶栏/时间轴也 ≥44px |
| T6 多选粘滞 / 平板无 Esc | ✅ | 长按/笔拖不写 `multi:true`；草稿 `ui.multi=false`；2+ 格一次性选区按 `selection` 持久化（刷新恢复、`多选` 不亮）；下一次普通点/笔点=单选；1 格一次性瞬态；`Escape`/清除/0 清 |
| T7 双指/手掌误触、无笔优先 | ✅ 基础版 | `gesturePointerDecision`：笔按下期间及后 450ms 忽略 touch；手掌大接触（`width/height > 56px`）忽略；多指按住第二指取消挂起手势并丢弃两指 click；忽略 touch 抬起后 520ms 内 click 丢弃；`pointercancel` 收尾；`suppressTrailingClick` 单计时器避免「长按 fire 计时器」清掉「松手重新武装」的抑制 |
| T10 双击缩放/误触/hover | ◐ 基础 | SVG `touch-action:none` + `user-select:none` + `-webkit-touch-callout:none` + `onContextMenu` preventDefault；按钮/链接 `touch-action:manipulation`；hover 门控留 Phase 1 |
| T8/T9/T11–T19 | ⏳ | 双指撤销/三指重做、盘面缩放/平移/放大镜、输入流、coalesced/rAF、可配置、触觉、DSH 侧栏/卡细节、真机矩阵 → Phase 1/2 |

### 12.2 关键实现

- `src/60-editor-model.js`：纯函数 `paintSelectionAdd(current, targets)`、`isPalmTouch(pointerType, width, height)`、`gesturePointerDecision({pointerType, palm, multiMode, penActive, penRecent, activeTouchCount})`（`PALM_CONTACT_MIN_PX = 56`）；`99-exports.js` 导出；`test/run.mjs` 单测。
- `src/87-board-card.js`：`handleCellPointerDown` 重写为 gesture 状态机（`multi-paint` / `pen-paint` / `long-press` / `ignore`）；`selectOneShot`、`paintSelectTo`、`suppressAutoHighlightFor`（长按/笔拖/多选拖不切高亮）、`suppressTrailingClick`、`ignoreClicksFor`、`scrollTargetFor`；`selectCell` 增加 `ignoreClickUntilRef` 守卫；`highlightDigit` effect 只清 `multiModeRef`；`handleMultiToggle` 文案更新；`touchAction:'none'`。
- `src/70-render-board.js`：`peerInfo`/`peerTints`（`[data-sb-peer]`，在 highlight 前、baseLayer 前；**2026-12-27 晚（续四）已删除**）；`selection` 改为填充 rect（`data-sb-selection`，主格 `selectionActiveFill`）+ `selectionOutlinePath()` 合并轮廓（`[data-sb-selection-outline]`）；SVG `touch-action:none`、`userSelect/WebkitUserSelect/WebkitTouchCallout:none`、`onContextMenu`。
- `src/10-theme.js`：`selectionActiveFill`、`peerFill`（浅/深色；**续四已删 `peerFill`**）。
- `src/75-render-ui.js`：多选 tooltip 改为「按住拖动逐格加选（不再拉矩形）」。
- `web/styles.css`：`@media (pointer: coarse)` 桌面并排 ≥44；`max-width:959px` 触控堆叠布局（顶栏压缩、盘面高度上限、46/44px 控件、页签/信息行网格、手机单行 note）；`touch-action:manipulation` 控件。
- 行为语义：`multi` 仍只由 `多选` 按钮（及 `Escape`）改变；长按/笔拖/多选 ON 拖动都不写 `multi:true`；一次性/修饰键 2+ 格按 `persistentSelectionState` 落 `selection`+`multi:false`；tag cells 仍 2+；`apply`/草稿/快照/侧栏 live 沿用既有通道。高亮切换只清 `多选` ON 的框；一次性/Ctrl/Shift 纯选择跨 H/XY/填数保留。

### 12.3 实测 Before/After（headless Chrome 144 + CDP；`web/dist`，main `a978a11` → 本 PR 构建）

| 场景 | Before（`a978a11`） | After（Phase 0） |
|---|---|---|
| fresh 长按已填 `r4c4=2` 700ms | `selection=[]`、`多选=true`、高亮 `2` | `selection=[r4c4]`、`多选=false`、高亮 `0`、outline 1、peers 20 |
| 长按 `r2c2` 后划 `r2c3→r2c4→r3c4` | `[r2c2]`（不加格） | `[r2c2,r2c3,r2c4,r3c4]`（L 路径） |
| 多选 ON 拖 `r5c2→r5c3→r5c4→r6c4` | 6 格矩形（含 r6c2/r6c3） | 4 格路径 `[r5c2,r5c3,r5c4,r6c4]` |
| 笔按 `r3c3` 按下期间 | `selection=[]` | `selection=[r3c3]`（按下即选） |
| 笔拖 `r3c3→r3c4→r3c5` | 无选区/死拖 | 3 格路径、不切高亮、松手保留、尾随 click 抑制 |
| 笔点已填 `r4c4` | click 后 `[r4c4]` + 高亮 2 | 按下即 `[r4c4]`；click 后高亮 2（保持） |
| 双指按住 720ms（r4c2 + r6c6） | 第二指触发长按 → `[r6c6]`、`多选=true` | `selection=[]`、`多选=false`（两指 click 均丢弃） |
| 手掌 80px 接触 750ms | —（旧逻辑会当触摸选中/长按） | 忽略；抬起 click 丢弃，`selection=[]` |
| 390 纵向快拖盘面 | scrollY 0→61、无选区 | scrollY 0→65、无选区（手动滚页） |
| 390 长按后纵向拖盘面 | scrollY 0→61、选区不变 | 选区 `[r5c5,r4c5,r3c5]`、scrollY 0（涂抹） |
| 多选 ON + 一次性 2 格 + 填 9 | 高亮切换清多选框 | 一次性选区保留；多选 ON 仍按旧规则清框 |
| 390×844 首屏 | 页面 942 高；页签/快捷行 26px；数字键 40px | 盘面 112–478、工具栏 488–805（<844）；页签 44、快捷 44、数字键 46、顶栏 44 |
| 768×1024 首屏 | 盘面 158–880；快捷行 1036–1062、时间轴 1102–1143 在 1024 以下；页签 26px | 盘面 62–736、工具栏 746–1007（快捷行 915–959、note 965–997）；时间轴 1015–1079 在下方滚动；页签 44、快捷 44、数字键 46 |
| 820×1180 | 工具栏 913–1104；页签 26px | 盘面 62–818、工具栏 828–1089；时间轴 1097–1161（<1180）；页签 44 |
| 1024×768（coarse） | 页签 38、快捷行 36、顶栏 34、时间轴 21 | 页签 44、快捷行 44、顶栏 44、时间轴 44；盘面 594；工具栏 155–609；时间轴 617–670（视口内） |
| 1180×820（coarse） | 同上 | 盘面 720；工具栏 181–635；时间轴 643–696；全部视口内 |

> 说明：Before 截图来自 `a978a11` 构建（`artifacts/touch-stylus/` 中无 `after-` 前缀的旧图）；After 截图来自本 PR 构建（`after-*.png`）。真实 iPad / Android 平板未实测，见 §12.5。

### 12.4 测试与证据

- `npm test`（12 文件）全过；`test/run.mjs` 新增 Phase 0 单测：`paintSelectionAdd`（并集/去重/回访）、`isPalmTouch`（阈值/笔/鼠标/未知几何）、`gesturePointerDecision`（笔/触/鼠 × 多选/笔优先/多指/手掌）、renderer（peer 20/19、混沌 16、合并轮廓 `M` 段数 4/8、无选区 0、SVG touch-action/callout/contextmenu）。
- `ui-check` 默认 MaEw：**6 runs / 60 checks / 6 screenshots + 3/3 pin + 3/3 sidebar**（长按已填/空格一次性、长按拖动路径、候选批量、多选 ON 切换+着色、侧栏触摸一次性+拖动、Escape/点外持久化均重写断言并过）。
- `ui-check --classic`：**83/83 classic checks + 31 screenshots（新增 `phase0 触控/笔手势` 后 83 项；`classic 多选` 拖动改逐格加选、`classic Ctrl 多选纯选择 + 高亮切换规则（Phase 0）`、`phase0 触控/笔手势` 全过）**（`classic 多选` 拖动改逐格加选；`classic Ctrl 多选纯选择 + 高亮切换规则（Phase 0）`：H+4 保留 Ctrl 选区；新增 `phase0 触控/笔手势` 覆盖 11 个场景）。
- `web`：`npm run build` 通过；`web/test` 纯测试未改（import/puzzles）；CDP 布局/手势实测见 §12.3（脚本为一次性审计脚本，未入库；截图入库）。
- **Before/After 截图**（`artifacts/touch-stylus/`）：
  - Before：`longpress-filled-clears-selection-1024x768.png`、`longpress-drag-adds-nothing-1024x768.png`、`multi-drag-rectangle-1024x768.png`、`tablet-768x1024-fullpage.png`、`mobile-390x844.png`、`desktop-1024x768.png`。
  - After：`after-longpress-filled-1024x768.png`、`after-longpress-drag-path-1024x768.png`、`after-multi-drag-paint-1024x768.png`、`after-pen-press-1024x768.png`、`after-768x1024-firstscreen.png`、`after-768x1024-selection.png`、`after-768x1024-fullpage.png`、`after-390x844-firstscreen.png`、`after-390x844-fullpage.png`、`after-1024x768-firstscreen.png`、`after-1180x820-firstscreen.png`、`live-after-768x1024.png`、`live-after-390x844.png`（线上部署后截图）。
- **线上验证**：2026-12-26 15:09 合并 `3d9b688`（PR #13）→ `Deploy web to GitHub Pages` run `51913296900` success（gh-pages `89135bec`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/>（cache-busted）CDP 触摸/笔实测：长按已填 `r4c4` → `[r4c4]`/多选 OFF/高亮 0/outline 1/peers 20；长按拖 `r2c2→r2c3→r2c4→r3c4` → 4 格；多选 ON 拖 `r5c2→r5c3→r5c4→r6c4` → 4 格（非矩形）/多选 ON；笔按 `r3c3` 按下即 `[r3c3]`、抬起 click 后高亮 5；双指/手掌 80px → 空选区；390/768/820/1024/1180 布局与触控目标（44/46）与本地一致、无横向溢出；线上 `app.js` 542,022 B / `styles.css` 56,637 B 含 `paintSelectionAdd`/`gesturePointerDecision`/`selection-outline`/`100dvh - 350px`。线上 After 截图：`live-after-768x1024.png`、`live-after-390x844.png`（与本地 After 同字节）。

### 12.5 已知限制 / 真机待验证 / Phase 1–2

- **未真机验证**：以上均为 headless Chrome 144 触摸/笔事件模拟（`Emulation.setTouchEmulationEnabled` 使 `(pointer:coarse)` 生效；笔用 CDP `pointerType:'pen'` / 合成 PointerEvent）。真机需复核：iPadOS Safari 对 `touch-action:none` + 合成 pointer 的行为、Apple Pencil 按下/拖动/悬停/双击（网页拿不到双击/挤压）、系统级 palm rejection 与我们的 touch 忽略叠加、Android/Windows 平板 `width/height` 接触面积阈值（56px 基线需标定）、Safari 地址栏/手势与手动滚页手感、120Hz 延迟。
- **手指在盘面上拖**：按默认取舍「手指=滚动/手势」——盘面 `touch-action:none`，快拖由脚本 `scrollBy`（无惯性）；长按后拖是涂抹。滚页在盘面外仍原生。Phase 1 可做双指平移/缩放/惯性。
- **未做**：T8 双指轻点撤销/三指轻点重做；T9 盘面缩放/平移/双击缩放/放大镜；T11 数字优先/最近工具/工具栏重排；T12 更多边界（例如多选 ON 填数后是否也保留选区——目前沿用旧规则清框）；T13 coalesced/`pointerrawupdate`/rAF/性能预算；T14 DSH 侧栏/卡细项（tag 22px 等）；T15 触觉/动效；T16 设置；T17 帮助/手势速查（帮助文案仍是桌面视角）；T18 左右手/分屏/无障碍；T19 真机矩阵与 CDP 脚本沉淀。
- **边界**：`palm` 阈值 56px 为基线；`width/height=0/1` 的浏览器不触发 palm 判断（依赖系统 palm rejection 或 `pointerType` 笔优先）。长按/笔拖后的 1 格一次性选区是瞬态（失焦/点外会清）；2+ 格按持久选区保留（`multi:false`）。`pointerType` 缺失按鼠标处理。


---

## 13. Phase 0.1（2026-12-26 晚）：轻点切换高亮修复

**用户 20:24**：「触屏越改越差了呢，我要点好几下数字才能切换高亮」。Phase 0 上线（15:09）后约 5 小时反馈；定位为 Phase 0 的 tap 判定回归 + 填数/候选页给定格数字键禁用。

### 13.1 复现与根因（Before = main `c61f9e9`；After = 本 PR）

| 场景（768×1024，CDP 触摸/笔） | Before `c61f9e9` | After |
|---|---|---|
| 轻点已填 `r1c4=4`，手指漂移 **+9px** | `pressed=[] sel=[]`（>6px 被当滚动 → 抑制 click → 不切高亮） | `highlight:4` + `sel=[r1c4]`（14px 内仍算轻点） |
| 慢点已填 `r2c3=8`，按住 **540ms** | `pressed=[] sel=[r2c3]`（长按只做一次性选中、不切高亮） | `highlight:8` + `sel=[r2c3]`（长按未拖动=慢轻点，松手切高亮） |
| 触控笔轻点 `r7c1=1`，漂移 **+8px** | `pressed=[] sel=[r7c1]`（>5px 当拖选 → 抑制 click → 不切高亮） | `highlight:1` + `sel=[r7c1]`（笔 12px 内仍算轻点） |
| 填数页：点给定 `r1c4=4`，再点数字 **3** | `pressed=[digit:4]`，`disabled=10`（1–9 全禁用，高亮仍 4） | `pressed=[digit:3]`（给定格不可改 → 数字键回退为高亮） |
| 长按 600ms 后拖 `r4c4→r4c5→r4c6` | `sel=3 格`、无高亮 | 同左（长按拖动仍只加选、不切高亮） |
| 盘面快速拖 40px | 滚页（scrollY 32）、无选区/高亮 | 同左（scrollY 24–32） |

- **回归确认**：Pre-Phase-0 `d1a11c0` 同样手势（+9px 轻点 / 560ms 慢点 / 笔 +8px）都能切高亮；Phase 0 引入 `touch-action:none` + 手动滚页 + 长按 + `suppressTrailingClick` 后，漂移 >6px（手指）/ >5px（笔）即进入滚动/拖选并丢弃 click；500ms 长按只做一次性选中、不切高亮 → 用户必须连点好几下直到某次刚好不漂移/够快。另：填数/候选页选中给定格时 1–9 全被 `lockedSelection` 禁用（点了没反应）。
- 其他边界实测（After）：touch +12px 轻点 ✓ / +17px 滚页 ✓；笔 +10px 轻点 ✓ / +16px 拖选 ✓；对角线 8+8px 轻点 ✓；滚页后立刻轻点 ✓；连续 4 个 +8px 轻点（r1c4→r2c3→r3c3→r3c6）最后高亮 8 ✓；390×844 +9px 轻点、540ms 慢点 ✓；候选色 +7px 漂移仍上色、链 +7px 仍设起点 ✓；多选 ON 漂移轻点仍能取消成员、拖动仍逐格加选 ✓。

### 13.2 实现（`dsh/plugins/sudoku-board/client.js`）

- 纯函数：`TAP_SLOP_TOUCH=14`、`TAP_SLOP_PEN=12`、`TAP_SLOP_MOUSE=6`；`gestureTapSlop(pointerType)`；`gestureReleaseIsTap({scrollMode, dragged, moved}) = !scrollMode && !dragged && !moved`（导出 `__test`）。
- 触摸/鼠标 long-press 分支：移动阈值用 `gestureTapSlop`（touch 14 / mouse 6）；长按后拖到其它格记 `dragged=true`；松手时若 `gestureReleaseIsTap` → **合成 tap**：`selectCell(cell, {ctrlKey, metaKey, shiftKey})`（选中；已填格切高亮）+ `suppressTrailingClick(480)` 丢弃尾随原生 click；否则照旧 `suppressTrailingClick(520)` + `preventDefault`。效果：轻点（含 ≤14px 漂移）与**长按未拖动**（慢轻点）都切高亮；长按后拖动仍只加选、不切高亮。
- 笔 `pen-paint`：阈值 5→12px；松手 `moved=false` → 合成 tap（选中 + 切高亮）；`moved=true` → 拖选并抑制 click；按下即选不变。
- 多选 ON `multi-paint`：拖动阈值同样用 tap slop（≤14px 仍走 click 切换成员——paint 只加不删，漂移不应让「取消选中」失效）。
- 工具栏：`highlightFallback = selCount === 0 || lockedSelection`；填数/候选页 1–9 在未选格**或只选给定格**时 `onHighlight(d)`、不再禁用，标题注明「所选为给定格，不可改；点数字切换高亮」；选可填格时仍 `onAction`（填/候选）；候选页 `只删` + filled-only 的禁用保持（单测断言）。
- 帮助 `p-touch`（触屏/手写笔手势速查）；`ui-check` 更新：默认 MaEw `longPressFilledHl` 期望 `highlight:7`；classic `phase0` 新增 `driftTap`（+9px 轻点 → 高亮 2）、`givenDigit`（给定 r4c4 + 数字 6 → 高亮 6、r4c4 仍 2）、`lpFilledAfter.hl='highlight:2'`。

### 13.3 测试与证据

- `test/run.mjs`：`gestureTapSlop`（14/12/6、未知按 mouse）、`gestureReleaseIsTap`（轻点/拖动/滚动/拖选/长按未拖动=慢轻点/长按拖动=非轻点）、给定格数字键回退（填数/候选：给定格 → onHighlight 且不 onAction；可填格仍 onAction；`aria-pressed` 跟随高亮；标题含「给定格」）全过；`npm test` 全过。
- `ui-check`：默认 MaEw **6 runs / 60 checks / 6 图 + 3/3 pin + 3/3 sidebar** 全过（`longPressFilledHl=highlight:7`）；`ui-check --classic` **全过**（含 `phase0` 新增断言）。
- `web npm run build` 通过（app.js 547 KB）。
- **Before/After**（`artifacts/touch-stylus/`）：`phase01-before-after.png`（4 行对比：轻点 +9px / 慢点 540ms / 笔 +8px / 填数页给定格+数字 3）、`before-*-768x1024.png` / `after-*-768x1024.png`、`phase01-before-state.json` / `phase01-after-state.json`、线上 `live-after-*.png` / `phase01-live-after-state.json`。Before = main `c61f9e9` 构建；After = 本 PR 构建。
- **线上**：2026-12-26 21:0x 合并 `03977368`（PR #20）→ Deploy run `51951620629` **success**（gh-pages `576117a8`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/>（cache-busted；CDN 约 1 分钟生效）实测：轻点已填 `r1c4=4` +9px 手指漂移 → `highlight:4` + 选中 r1c4；慢点 `r2c3=8` 540ms → `highlight:8` + 选中 r2c3；笔点 `r7c1=1` +8px → `highlight:1` + 选中 r7c1；填数页点给定 `r1c4` 再点数字 3 → `digit:3`（高亮 3，r1c4 仍 4）；长按 600ms 后拖 `r4c4→r4c5→r4c6` → 3 格选区、无高亮；盘面快拖 40px → scrollY 24、无选区/高亮；无 console errors。线上 After 截图 `live-after-{tap-drift,slow-tap,pen-drift,given-then-digit3}-768x1024.png`、读数 `phase01-live-after-state.json`。

### 13.4 限制 / 真机

- 仍为 headless Chrome 触摸/笔模拟；真机 iPad Safari + Apple Pencil 未实测。阈值 14px/12px 为基线，真机若偏紧/偏松只改 `TAP_SLOP_TOUCH/PEN` 常量。
- 语义修订（相对 Phase 0）：长按**未拖动**松手=慢轻点 → 会切高亮（选中仍保留）；长按后拖动仍不切高亮。Phase 0 的 §7.4「长按不切高亮」按此理解为「长按拖动期间/拖动加选不切高亮」。
- 填数/候选页选中可填格时数字键仍填入/切候选（不是高亮）；`只删` + filled-only 仍禁用数字键（避免把填数转候选）；未改。
