# MaEw《Double-Stuffed Crust #1》研究：规则 + 极简操作 skill

**高亮切换交互修复 + 例行监测（2026-12-27 白天）**：用户 01:37 UTC「我经常要点很多很多下才能换回去……在候选数/链/双色这些工具下，我点已填好的格子、或点空没有候选数的区域，其实是想切换高亮；很多这种交互你都得加上例行化的监测」+「第一个 issue 做完之后好像引入了更多 bug」→ 真实鼠标矩阵复现：旧版点已填格只切不 toggle（再点同格永远保持）、链/双色/候选色点空只选格不清高亮、ALS 构建器点已填格只报错；现统一：**任意工具点已填格 = 点对应高亮数字按钮（再点同数字取消；换数字切换）**；**链/双色/候选色点空无候选格/非数字空白/棋盘空白边距 = 取消高亮 + 清选区**（候选数字仍是工具动作且不误切高亮；ALS 构建器已填格=切高亮不加组）；多选 ON 同数字格仍算勾选、异数字切高亮按规则清多选框；Ctrl/Shift 纯选择不改高亮；选空格 sticky/键盘回退/0 清除不变。新增工具闭环第 20 条 **`hlsw`**（95 checks，真实鼠标，8 工具 × 开关/切换/空区/ALS + 多选 + 修饰键 + 键盘）→ 本地 **20/20 loops / 307 checks**；`--only` 支持逗号列表；`.github/workflows/live-monitor.yml` 每日 06:00 CST 对线上跑 `hlsw,qa,update`；证据 `artifacts/highlight-switch/highlight-switch-before-after.png`（Before=`9c47b00-dirty` 旧逻辑 vs After）。详见 [web/README.md](web/README.md)「高亮切换交互修复 + 例行监测」节。

**UI v4「纸墨清朗」+ 图标 v6「卡通棋盘」（2026-12-27 白天）**

**点选优先 + 图标 v6.1（2026-12-27 晚，11:03 UTC 用户反馈）**：用户「手啊、鼠标啊总会抖一下…稍微有一点偏移就认为是多选，但其实又没有多选，又没有切换高亮」「选那个格子去候选数也很难选中，要按好久」「不要随你感觉写…参考网上的数独网站」→ **参考 sudoku.coach，删掉自创的长按/阈值判定**：鼠标 多选 OFF 完全交给原生 click（无 6px 死区、无长按画画；手抖 9×5px 照常选格/切高亮）；触屏轻点容差 28px、按住多久松手都算轻点（无 500ms 计时器）、>28px 才滚页；手写笔 18px/笔拖一次性加选；**多选只由「多选」按钮、Ctrl/Cmd·Shift、手写笔拖动开启**（`多选` 状态始终真实）；旧构建实测抖动点击 `sel=[] hl=[]` → 新 `sel r1c4 + 高亮 4`；`hlsw` 95→**102** 条真实鼠标断言。同时修图标：**左上角/标签页**换**小尺寸简化版**（去掉挤在 32px 里的 9 个小数字，厚墨线九宫格 + 大蓝 5，清晰）；**主屏/manifest** 全部换 **`-v8` 新文件名** + `apple-touch-icon-precomposed` / `-180x180` / 根目录回退 / unsized link（旧图标被 iOS 旧快捷方式或 Android manifest 缓存）——删旧快捷方式、刷新后重加。证据 `artifacts/icon/icon-v8-small-home-before-after.png`、`artifacts/gesture-fix/compare.json`；PR #30。详见 [web/README.md](web/README.md)「点选优先 + 图标 v6.1」节。：用户「第五个的棋盘格子挺卡通的，不错。不需要卡通人了，你画的卡通人都有点怪怪的，恐怖谷效应」「UI 也是要改一下哈……还是以题目为服务，干干净净、克制、有设计」「图标这个方向也改进一下」→ **图标 v6**：只留 E 的棋盘格子并精修（去掉小人/手/探头；厚墨线 34px 圆角外框 + 9 白格粗体数字 + 中心柔蓝格蓝 5 + 微倾 -5° + 深蓝渐变/柔光/投影/星点）；favicon 版棋盘更大更粗；主屏/左上角/favicon/DSH 统一，`-v7` 文件名 + `?v=7` 破缓存；**UI v4**：暖纸底 `#F4F3EF` + 墨色 + 唯一钴蓝主色 + **棋盘 2px 墨线框**（呼应图标）+ 安静文字页签/白底细边键盘/柔蓝激活态/透明快捷行——只做皮肤层覆盖，布局/44px/横屏/短屏/toast 几何全不变；证据 `artifacts/icon/icon-v6-before-after.png`、`artifacts/ui-refresh/ui-refresh-before-after.png`（Before=线上 `227dd751` v5+UIv3 ↔ After）；PR #29。详见 [web/README.md](web/README.md)「UI 刷新 v4 + 图标 v6」节。

**`重做` = 时间轴末尾追加「重启」环节（2026-12-27 晚（续），约 12:00 UTC 用户反馈）**：用户「重做应该是在当前的步骤线后面，最后加一个重启的环节。这下重做本身呢，就不需要说再点一次确认。再点一次确认，这个本身呢，也超出了按钮」→ 取消两步确认（`重做` → `再点一次重做`，按钮文字变长还溢出），**点一次 `重做` 立即生效**：按钮文字始终 `重做`（无确认态/无 2.5s 计时器/无加宽样式），盘面照旧清空本次填数/候选/着色/边界/链/候选色/双色/ALS/选区/多选/高亮/链接隐藏/双色隐藏/自动1/双值自动跟随并回到题目最初（经典盘只剩给定、非经典回卡片初始题面），同时**在当前时间轴末尾追加一个 `重启` 节点**（`kind:'restart'`，暗红实线块，不并入相邻编辑/撤销，`data-sb-history-kind="restart"`）；**前面的步骤全部保留**——点旧块可回看（`重启` 与更后步骤成为灰色 future 块，点灰色 `重启` 块可前进回题目最初）；`重启` 是有效操作：`撤销`（Z）会记入 `撤销：重启` 并把盘面退回重启前（再撤销继续往前走）；重启后继续做题，新操作接在 `重启` 之后（`… → 重启 → 填 …`）；**时间轴/草稿保留**（`开始 → … → 重启` 刷新后仍在、盘面仍是题目最初、`重启` 为当前块；`做过`/progress 因盘面回初始而清除）；回看时点 `重做` = 新操作，丢弃后面的灰色分支再追加新的 `重启`；`canReset` 仍为「当前盘面 ≠ 题目最初」，重启后按钮禁用，撤销/回看/再编辑后恢复可用；快照/导出 `history.nodes` 保留 `… → 重启` 标签。实现：`client.js` `handleReset` / `historyBlocks` / `HistoryBarView` / `encodeDraftHistory`·`decodeDraftHistory` / 草稿 effect；同步 `src/*.js` 并 `npm run build:client` 重新生成 `client.js`（`test/build.test.mjs` 字节一致）。测试：`tool-loop` `redo` 闭环重写为 14 断言（单次点击、时间轴追加/旧步骤保留、草稿保留+刷新、回看/前进、`撤销：重启` 退回重启前、重启后继续做题+导出 nodes）；`fill`/`auto1`/`import` 改单次点击并断言 `重启` 节点与草稿保留；`classic.test` 新增 `重启` 节点测试（effective stack 压栈、块不合并、回看 future、`撤销：重启` 弹出、快照摘要、草稿编解码保留 kind）；`run.mjs` 断言按钮文字恒为 `重做`、标题说明追加 `重启`、无 armed 样式；`ui-check` 两处 `重做` 断言改单次点击 + `重启` 块 + 草稿保留。顺带修 `classic.test` 两条历史漂移断言（给定格数字键高亮 fallback、暗色白框 `#e9eef5`）；Before/After 证据见 `artifacts/redo-timeline/`（线上旧版 `cd5d78ae` 两次确认+清空时间轴 vs 本 PR 单次点击+`开始→填→重启`+回看/刷新/撤销）。 **线上验证**（2026-12-27 晚，run 52057946726 / gh-pages 152ad0da / 线上 `7644cd53dcd3`）：`live31` 真实 CDP 重做流程与本地一致——点一次 → 24 给定、时间轴 `开始→填 r1c1=6→重启`（当前）、draft 保留；回看/前进/刷新/`撤销：重启` 全部符合（`artifacts/redo-timeline/live-after/`）。


**手机粗手指点已填/给定格高亮切不了修复（2026-12-27 晚（续二），约 12:10 UTC 用户反馈）**：用户「我点已经填的，或者填之前预设的那些数字，还是高亮切换不了呢。就是有时候能切换，有时候不能切换。就我手机手指头粗啊」→ 用真实 CDP 触摸（`Input.dispatchTouchEvent`，390×844 手机视口，带 `radiusX/radiusY` 接触面积 + 30–40px 手指滚动）复现：高亮 toggle 逻辑本身没错（中心轻点连续 3 次开/关/开都正常），问题出在**触屏手势层把胖手指的点击吃掉了**——3 个根因：
1. **胖手指被当成手掌整下忽略**：`PALM_CONTACT_MIN_PX = 56` CSS px（≈15mm），而粗手指接触斑 15–25mm（56–95px）很常见；`isPalmTouch` 把 60–68px 的接触判为 palm → `gesturePointerDecision` 返回 `ignore` → 整次轻点被丢弃（不选中、不切高亮、无反馈）。随机粗手指模拟（接触宽 48–72px、滚动 0–40px）旧版 28 次失败 8 次（全是 palm；成功率 71%），且接触面积在 56px 上下浮动 → 正是「有时候能切有时候不能切」。修：`PALM_CONTACT_MIN_PX = 140`（≈37mm；真实手掌/脸颊 40–80mm=150–300px 仍被忽略；笔优先/多指取消/掌缘保留）；80×60 / 100×80 的胖手指不再误判。
2. **30–40px 粗手指滚动 = 死区**：旧 `TAP_SLOP_TOUCH = 28` 且**任意方向**超过就进 `scrollMode`：既不轻点（不切高亮）也不滚动（`scrollMode` 首帧 `lastY=y` 后无 dy，且进入时丢掉前 28px；单 move 事件时整段 0 滚动）→ 胖手指按下去滚动 30–40px（或横滚越过格界）时什么都没发生。修：`TAP_SLOP_TOUCH = 40`；新增纯函数 `gestureTouchDragIntent(dx,dy)`：`|dy|>40 且 |dy|≥1.2·|dx|` 才算竖向滚动（`scroll`），横向/斜向 ≤72px 仍算轻点（`pending`），>72px 的非滚动拖拽才放弃（`abandon`）；轻点始终按**按下格**（pointerdown cell）结算，所以手指滚动越过格界（如 r4c4 滚进 r4c5）仍切换/取消 r4c4 的高亮；竖向滚动进入时把 `pointerdown` 以来的位移一次性补上（1:1 跟手；旧版一轮 48px 拖拽滚 0px，现在滚 48px、100px→100px；顶部向下拖按 clamp 0 且不误触轻点）。
3. 顺带修 **ui-check 抓到的聊天卡真 bug**：`renderEditorToolbar` 非 sidebar（聊天卡 / 置顶浮层）布局里，`highlightCue` 的 note 行引用了只在 sidebar 分支声明的 `hint` → 填数/候选模式选已填格且高亮激活时聊天卡 `ReferenceError: hint is not defined` 直接卸载（web 页走 `sidebarMode` 不触发，所以线上网页版正常；DSH 聊天卡/置顶浮层会中招）；把 `hint` 提到两布局共用。
- **验证**：真实触摸定向探针（390×844）：给定 r4c4 接触半径 26/30/34/40/50/60/68（宽 52–136px）全部选中+高亮 2；72/80（144/160px）仍按手掌忽略；下滚 30/36/40px 仍轻点（高亮 2、页面不滚），42/48/60/80px 进滚动（不切高亮；向上 48px→scrollY 48、100px→100）；横滚 30–70px 仍轻点、75/90px 放弃；斜滚 [30,38] 轻点、[30,45] 进竖向滚动；手掌 170×170 忽略；粗手指随机模拟修复后 **36/36** 成功（接触宽 48–72px、滚动 0–42px；修复前 28 次 8 败）。`hlsw` 闭环新增 **10 条真实触摸断言**（102→**112 checks**）：胖手指半径 32（宽 64）点给定/自己填的格、半径 33+8px 滚动 toggle、38px 下滚/34px 横滚越界仍按按下格切高亮、半径 30+34px 下滚切 5、半径 32+30px 斜滚切 4、170×170 手掌忽略、竖向拖 100px 页面 1:1 滚动且不误切；`run.mjs` 新增 `gestureTouchDragIntent`/palm 140 单测；`ui-check` phase0 改写为当前触屏模型（按住 250–640ms 不选中；松手慢轻点→高亮；手指拖动=不涂抹；胖手指 80×80 仍可点、170×170 手掌忽略；笔拖 2 格+填 9 选区保留），并修 `classic.test`/`ui-check` 历史漂移断言。证据：`artifacts/touch-highlight/`（Before=线上旧版 `cd5d78ae`，After=本 PR 构建；同一 390×844 真触摸 6 步：旧版 **0/6**、新版 **6/6** + 面板图）。限制：真机矩阵（iOS Safari / Android Chrome 真机接触面积上报差异）未实测；若某设备把 `width/height` 按设备像素上报可能需再标定 140px 阈值；若指尖中心整个落在相邻空格（离目标格中心 >半格）仍按设计选中空格并保持高亮（sticky），但 30–40px 滚动与粗接触不再丢点击。 **线上验证**（run 52057946726 / gh-pages 152ad0da / 线上 `7644cd53dcd3`）：同一 6 步真触摸 **6/6** 通过（S1 高亮 2 / S2 取消 / S3 高亮 5 / S4 高亮 4 / S5 自己填的 r1c1 高亮 6 / S6 高亮 2），170×170 手掌忽略，竖拖 100px→scrollY 100（`artifacts/touch-highlight/live-after/`）。


**高亮重复点同数字已填/预置格不再忽亮忽灭（2026-12-27 晚（续三），约 12:51 UTC 用户反馈）**：用户「电脑、Pad、手机可能都有这样的问题bug」→ 用真实鼠标探针在线上 `7644cd53` 复现（**与手机胖手指/滚动无关，三端都会**）：任意工具点给定 `r2c3(8)` → 高亮 8；**再点另一个同数字给定格 `r3c6(8)` → 高亮被取消（灭）**；再点又亮 → 点预置的多个相同数字时「有时能切有时不能切」；手机真触摸（续二修完手掌/滚动后）同样复现；候选/链/双色/ALS 构建器全中招。**根因**：PR #30 的「同数字 → toggle off」判断的是 `highlightDigit === d`，不分是不是同一格；与反馈文案「再点该格取消」不一致。**修**：新增高亮锚点 `highlightCellRef`（最后一次设置/保持高亮的已填格）——**点同一格 → 取消；点另一格（同数字）→ 保持高亮并把锚点移到新格；不同数字 → 切换**；`xy` 视为不同；多选 ON 行为不变（同高亮数字纯勾选/异数字切换并清多选框）；点空保持 sticky；填数把锚点设为所填格（再点该格取消；点空保持）；数字按钮 / XY / 清除 0 / 链·双色·候选色点空白 / 重做 把锚点清空（之后首次点已填格保持并成为锚点）；ALS 构建器已填格同规则（切高亮、不加组、不改选区）；键盘/自动1/自动高亮等其它路径同步维护锚点。**测试**：新增工具闭环第 21 条 **`hlclick`（65 checks）**——真实鼠标 × 8 工具：`r2c3(8)→r3c6(8)` 保持 8、再点 `r3c6` 取消、`r1c4(4)→r4c9(8)→旧格 r2c3(8)` 仍 8、再点 `r2c3` 取消、全程不改盘面/时间轴；填 `r1c1=6` 锚点/点空保持/再点取消；**Pad 768×1024 + 手机 390×844 真实触摸**（半径 30–32）同数字另格保持、同格取消；`hlsw`（112）与既有测试继续通过。**证据**：`artifacts/highlight-samedigit/`（Before=线上 `7644cd53`，After=本 PR 构建；电脑 1280×900 鼠标、候选工具、Pad、手机：第二次点同数字格 Before 高亮灭 / After 仍高亮 8；再点同一格两边都灭）。总闭环 **21/21 loops / 397 checks**；ui-check classic 83/83；线上验证 （2026-12-27 晚，PR #32 合并 `5aaf1915` → deploy run `52060508440` 成功 → gh-pages `96079d4f`；线上 `meta sb-version` = `5aaf1915678e`）：`live-after` 在线上重复同一测试——电脑 1280×900 鼠标（高亮/候选）、Pad 768×1024 触摸、手机 390×844 触摸：第二次点另一同数字 8 格**仍高亮 8**（Before 线上 `7644cd53` 为灭）、再点同一格取消；线上 `--only hlclick` **65/65 checks 通过**（约 3 分 18 秒）；证据 `artifacts/highlight-samedigit/live-after/`、`artifacts/tool-loop/live-v32-hlclick-report.json`。。


**选中格不再画同宫/同行/同列灰底（2026-12-27 晚（续四），约 17:32 UTC 用户反馈）**：用户「已选中区块的同工、同行、同列呢，有点灰色的感觉，我看到了，但是整个画面就会很乱，因为我更关注的是同数字的区块。你看看是不是那个同工同行同列的那灰色可以去掉？」→ 旧版（Phase 0 T4）给选中格的同行 8 + 同列 8 + 同宫 8（去重 20 格；混沌盘为行/列/同色组）铺一层中性灰淡底 `[data-sb-peer]`（`theme.peerFill` = 浅 `rgba(120,132,150,.11)` / 深 `rgba(170,185,205,.12)`），本意是回答「这格看见哪些格」；用户认为整屏发灰、更关注**同数字高亮** → **移除 peer 灰底**：`src/70-render-board.js` 删 `peerInfo`/`peerTints` 与 overlay 项、`src/10-theme.js` 删 `peerFill`，不再渲染 `[data-sb-peer]`；**保留**选中格浅蓝 rect（`data-sb-selection`）+ 合并外轮廓（`data-sb-selection-outline`）+ 同数字高亮（`data-sb-highlight`）/XY/着色/候选色/链/双色/ALS/矛盾红；多选/Ctrl/Shift 纯选择同前。**测试**：`test/run.mjs` peer 段改为断言 classic/chaos/相邻/不连续/带高亮时 `[data-sb-peer]` 恒 0，同时保留 outline 段数（4/4/8）、选区 rect 与同数字高亮节点断言；`ui-check phase0` 加 `peers===0`（lpFilledAfter / driftTap / penDown）；新增工具闭环第 22 条 **`peer`（6 checks）**：真实鼠标选空格 r1c1 / 已填 r4c4(2) / 已填 r3c6(8) / Ctrl 多选 3 格 + 手机 390×844 真触摸选空格/已填——`[data-sb-peer]=0`、选中框/外轮廓/同数字高亮保留。**证据**：`artifacts/peer-tint-removed/`（Before=线上 `e5f23dd26a50` 有灰底 vs After=本 PR 无灰底；电脑 1280×900 鼠标三种选中态 + 手机 390×844 触摸；`before/`、`after/` results.json：Before peer=20 全选中态 / After peer=0，outline/选区/hlVals 一字不差）。总闭环 **22/22 loops / 403 checks**（续五加 `testdev` 后 23/23 / 421）；ui-check classic 83/83；线上验证 （2026-12-27 晚，PR #33 合并 `33d9bf3d` → deploy run `52089859129` 成功 → gh-pages `49ae848b`；线上 `meta sb-version` = `33d9bf3dd095`）：`live-after` 在线上重复同一测试——电脑 1280×900 鼠标（选空格 / 已填 2 / 已填 8）与手机 390×844 触摸全部 `peer=0`（Before 线上旧 `e5f23dd26a50` 为 `peer=20`）；`outline=1`、选区、`hlVals` 与 Before 一致；线上 `--only peer` **6/6 checks 通过**（约 42 秒）；证据 `artifacts/peer-tint-removed/live-after/`、`artifacts/tool-loop/live-v33-peer-report.json`。。


**首页 GitHub 仓库图标 + 测试开发页 `/test/`（地址链路 + 技巧工具模块）（2026-12-27 晚（续五），约 17:41–17:48 UTC 用户反馈；**续十八：`/test/` 已退役 → `/v2/` 版本预览页，见上**）**：
1. **GitHub 仓库链接**（用户「加一个 GitHub 的仓库链接…右上角有一个 GitHub 的 icon」）：顶栏最右新增标准 octocat 图标按钮 `a.gh-link[data-web-github-link]`（内联 octocat SVG 20px；`href=https://github.com/penglingwei/sudoku-board-dsh`、`target=_blank`、`rel=noopener noreferrer`、`aria-label/title` 含仓库名；桌面 38×38、`right=1260/vw=1280`、`top=11` 右上角；≤959px 44×44，手机 390 顶栏第二行最右 `right=378`、顶栏仍 94px 两行、无横向溢出；hover accent、focus-visible、深色主题）；`web/dev/index.html` 测试页顶栏同一图标 `[data-dev-github]`（← 返回数独 旁）。
2. **测试开发子页 `/test/`**（用户「测试网页是一个子网页…输入一些地址」「把三剑鱼、XYwings、X链这些标准工具做成按钮；多选几个候选框→点某个工具→触发删数；切到这个工具栏默认就是多选」）：`web/dev/`（`index.html`+`dev.js`+`dev.css`）构建到 `dist/test/`；独立顶栏（← 返回数独 + GitHub 图标）、纸墨清朗浅/深配色；**不写主站 localStorage/进度/快照**。
   - **地址链路**：地址输入 `/Nx36/Nx34/Nx25`（`/`、空格、逗号分隔；也接受整条 URL、`?addresses=`、`#/Nx36/Nx34`、地址栏深链 `/test/Nx36/Nx34/Nx25` 经 GitHub Pages `404.html` 兜底 → `/test/?addresses=...`）；聊天斜杠命令 **`/sudoku-test <地址...>`**（`dsh/plugins/sudoku-board/index.js`；空=默认链路；回复测试页链接+用法）；节点可点切换（每节点独立盘面/选择/撤销栈/记录）、上一题/下一题、常用 chips（Nx36 三剑鱼 / Nx34 XY-Wing / Nx25 X链 / Nx49 W-Wing / Nx53 剑鱼X翼 / Nx55 X翼X链）、未知地址提示（仅 Nx25–Nx55）；URL 同步 `?addresses=`。默认链路 **Nx36 → Nx34 → Nx25**（分别有 三剑鱼 / XY-Wing / X链）。
   - **工具模块（默认候选多选）**：`候选多选 · 开`——点候选框＝选中/取消（可多选，不是选格）；chips 单删/清空；**32 个已实现检测器**按鱼/翼/链/单数结构/数组/区块/染色/唯一性/带鳍鱼/单数余数分组（三剑鱼、X翼、水母、XY-Wing、XYZ-Wing、W-Wing、X链、XY链、摩天楼、双线风筝、起重机、简单着色、显/隐性数组、区块排除法、唯一矩形 1/2、BUG+1、带鳍鱼、最后数/排除法/唯一余数…；与 fast-think 同一 `lib/techniques.mjs` 引擎）；未选候选框时点按钮＝**整盘查找**。
   - **点技巧按钮**：按所选候选框的格做 selection-authoritative 校验（同 `match --selection` 语义）→ **命中**：自动删数（移除候选 + 红线 ghost + 目标格红字删除线；必要时填数并自动清同行/列/宫同数字候选；模式格蓝框；结果面板「命中 + 说明 + 删/填 chips」；清空选择；记录；可撤销/恢复 + 记录标「已撤销」）；**未在所选**（技巧在别处存在→列出位置/删数、不改盘面、不删数；提示清空选择再点＝整盘）；**未命中 / 成立但无可删可填 / 未支持** 均明确提示且不改盘面。`重载本题` 恢复最初+全标+清本题记录；`复制测试记录` 生成含链路/版本/每步选择·结果·删填/已撤销 的文本；记录/结果/状态均有 `data-dev-*` 属性。
   - **测试**：`web/test/test-chain.test.mjs`（地址 token/URL/`/test/` 深链/404 redirect/`/sudoku-test` 回复）；`test/run.mjs` 不变；`host.test.mjs` 断言 `/sudoku-test` 注册与回复；新增工具闭环第 23 条 **`testdev`（18 checks，约 22s）**：首页 GitHub 图标位置/href、测试页加载 3 节点/81 格/候选 223/32 按钮、7 选→三剑鱼 删 r9c4:4、撤销、整盘查找、Nx34 XY-Wing 删 r3c2:8,r3c3:8、Nx25 X链 删 r1c3:9,r4c1:9、未在所选、清空选择、复制记录、地址输入 `/Nx49/Nx53` + W-Wing + 重载、未知地址、上一题/下一题、手机 390×844 真触摸 XY-Wing；总 **23/23 loops / 421 checks**（续六 `hlsw` +2 后 423）；ui-check classic 83/83；证据 `artifacts/test-dev-page/`、`artifacts/github-link/`（Before=线上 `33d9bf3dd095` 无图标/404；After=本 PR，真实 CDP 鼠标+触摸）。线上验证 （2026-12-27 晚，PR #34 合并 `0af7b2d0` → deploy run `52093710786` 成功 → gh-pages `d72d537e`；线上 `meta sb-version` / `version.json` = `0af7b2d01aad`）：① 深链 `/test/Nx36/Nx34/Nx25` → 404 兜底跳到 `/test/?addresses=Nx36%2FNx34%2FNx25`，页面挂载 Nx36（链路 3 节点）；② 线上 `--only testdev` **18/18 checks 通过**（约 53 秒；`artifacts/tool-loop/live-v34-testdev-report.json`）；③ `live-after`：首页 GitHub 图标桌面 `right=1260/top=11/38×38`、手机 `right=378/top=60/44×44`；测试页 7 选→三剑鱼（候选 223→222、ghost r9c4:4）、Nx34→XY-Wing（232→230、2 ghost）、手机触摸 XY-Wing 命中且 `scrollWidth=390`；证据 `artifacts/test-dev-page/live-after/`、`artifacts/github-link/live-after/`。。


**选中态统一一种蓝 + 多选下点已填格直接选中 + 双色点空保持高亮（2026-12-27 晚（续六），约 18:08–18:23 UTC 用户反馈）**：用户「双值格、自动多选这些格…选中它是一个状态，然后鼠标点到其他地方去呢，又是一个颜色…刚点它的时候它不是蓝色」「多选也很奇怪…闪黑一下…选中就是选中，没选中就是没选中…怎么会有深黑的状态」「双色…点到了空的无法填色的区域，高亮会被取消掉，不在我的预期内」「按照我的预期改，包括前面的双值啊，这些要么是开启，要么是关闭的状态」。**排查**（`artifacts/selection-state/bug-report/` 描述图 + 旧构建探针）：① 选中两种深浅——主选中 `rgba(11,79,189,.24)`（最后点的那格，看着发深/“深黑”）vs 非主 `rgba(11,79,189,.13)`（浅），再叠同数字高亮 `.14` → 选中后点别处由深变浅；② 多选 ON 第一次点已填格只切高亮（`未选格`，`.14` 浅蓝+环），同格再点才变选中蓝；③ 双色沿用「字符工具点空取消高亮」规则。**改**：`src/10-theme.js` `selectionFill` = `selectionActiveFill`（浅 `.24` / 深 `.32`）→ 所有选中格同一种蓝；`src/70-render-board.js` 选中的格不再叠同数字/XY 高亮底色（`[data-sb-highlight]` 节点/环/候选强调保留，仅 `fill:'none'`；`highlightTints` 键加 `selectedList`）；`src/87-board-card.js` 多选 ON 点已填格：同数字＝勾选/取消（高亮不变、锚点移过去），不同数字（或高亮 0）＝切高亮 + 旧多选框按「高亮切换取消多选」取消 + **点中的格直接成为选中蓝**（`skipMultiCancelOnHighlightRef` 让该次显式选择不被 effect 清掉；`多选` 仍 ON）；**双色（T）** 点空无候选格 / 有候选格非数字空白 / 棋盘空白边距＝**保持高亮与选区不变** + 反馈 `双色：请点候选数字（点空不取消高亮…）`；链/候选色保持上一轮「点空取消高亮」规则；双值/自动1/多选开关仍明确开/关。**测试**：`hlsw` 112→**114**（+2：多选选两空格 fill 都 `.24`；点已填 5 后 r1c1 选中 `.24`、再点空格两格都 `.24`；双色点空/边距保持高亮 4 与选区）、`hlclick` 65（two 反馈文案）、`two` 10、`peer` 6；`ui-check` stickyProbe（多选下点已填 5→选中 r1c1 fill `.24`；再点空格两格 `.24`）与 Ctrl 多选纯选择（旧框取消、r1c1 选中、再点 2 空格 3 格）更新；全量 **23/23 loops / 423 checks**（续七 `update` 13→18 后 428）；ui-check classic 83/83；插件 `npm test` 12 套件；证据 `artifacts/selection-state/`（Before=线上旧构建 `0ed7437910e4` / After=本 PR `0ed7437910e4-dirty`：两空格、第一次点已填、再点同数字、点不同数字、双色点空/边距、手机真触摸；`before/results.json` vs `after/results.json`）。线上验证 （2026-12-27 晚（续六），PR #35 合并 `12265181` → deploy run `52097266237` 成功 → gh-pages `8ca01a78`；线上 `meta sb-version` / `version.json` = `12265181e772`）：① 线上 `evidence-selection.mjs --tag live-after`（真实鼠标 1280×900 + 手机 390×844 真触摸）：多选选两空格 r1c1/r1c5 选中 fill 都是 `rgba(11,79,189,.24)`（Before 旧线上 `[.13,.24]`）；多选 ON 第一次点已填 r3c4 → 直接选中 `r3c4 .24`（Before `未选格`）；再点同数字 r6c6 → `[r3c4,r6c6]` 都 `.24`；点不同数字 r1c7 → 旧框清空、`[r1c7] .24`；双色点空 r2c1 → 高亮 4 保持（`hl=[r1c4,r2c8,r6c7,r8c9]`，Before `hl=[]`）+ 选区 r1c4 保持 + 反馈 `双色：…点空不取消高亮…`；双色点棋盘空白边距同样保持 4；手机真触摸两空格都 `.24`、`scrollWidth=390`；证据 `artifacts/selection-state/live-after/`；② 线上 `--only hlsw`：**114/114 checks 通过**（`artifacts/tool-loop/live-v35-hlsw-report.json`）；③ 部署 run 的 headless `check:tools` 全量通过。。


**「立即刷新」加载反馈：点击加载态 + 内联启动页 + 已更新确认（2026-12-27 晚（续七），约 19:37 UTC 用户反馈）**：用户「我点了立即更新按钮呢，应该有个UI说“正在加载中”什么的，反正我点了半天才反应过来。我感觉应该是，其实已经生效了，但是要缓一缓。还是说我理解错了，是本来就是没点到」。**排查**（`probe-update.mjs` 线上自然耗时，`artifacts/update-feedback/live-before/`）：确实点到了、第一次点击就触发重载；旧页在开始导航时立刻消失，GitHub Pages 现取 `app.js?v=<新版本>` 很慢（点击→棋盘：**桌面 5.2s / 手机 7.0s**，其中 app.js 响应 4.5–6.9s），这 5–7 秒整页白屏、没有任何提示；新版本页面又和旧版看起来一样 → 反复点。**改**：① `src/update-notice.js` `updateNoticeText`（idle/loading/slow 文案）+ `readReloading/writeReloading` + `UPDATE_SLOW_MS=6000` / `UPDATE_DONE_MS=2800`；② `src/app.js`：点击瞬间旧页 toast 变加载态（`更新中` 胶囊 + 「正在加载新版本…」+ 副文案 + 主按钮禁用/旋转/「正在加载新版本…」+ 进度条 + 稍后隐藏 + `aria-busy`），先上屏约 0.32–0.4s 再 `location.replace`（6s 未导航 → slow 文案兜底）；写 `sessionStorage` 标记；重载后移除启动页、清标记、弹 `UpdateDone`「已更新到最新版本」（约 2.8s 自动消失/点击关闭）；`pageshow persisted` 复位；③ `index.html` 内联关键 CSS + `#boot-splash`（logo + 「正在加载新版本…」+ 「马上就好，做题进度会自动保留」+ 进度条；浅/深色/减少动效）+ 内联脚本读标记 → **`app.js` 到达前就显示**，App 挂载后移除；④ `styles.css` 加载/spinner/进度条/禁用/done 绿色确认条/深色/手机适配。**测试**：`update` 闭环 13→**18 checks**（加载态、reloading 标记、启动页、重载后确认条、自动消失+手动刷新不再弹）；`update-notice.test.mjs` 新增文案/标记单测；`qa` 19、`hlsw` 114、`hlclick` 65、`peer` 6、`testdev` 18 全过；全量 **23/23 loops / 428 checks**；ui-check classic 83/83；插件 `npm test` 12 套件；证据 `artifacts/update-feedback/`（Before=旧构建 HEAD `d5c2232` / 线上 `d5c22326748a`；After=本 PR；slow-server 匹配时间线：Before 0.18s 白屏 → 白屏到 app.js 到达、无确认；After 0.18s 加载态 → 0.7s 短暂空白（index 未到）→ 1.5/2.6s 启动页 → 重载后绿色确认条；含手机真触摸与线上 Before 自然耗时探针）。线上验证 （2026-12-27 晚（续七/续八），PR #36 合并 `879ba459` → deploy run `52106838537` 成功 → gh-pages `05b4f13c`；线上 `meta sb-version` / `version.json` = `879ba4598c3c`）：① 线上自然耗时探针 `probe-live-update.mjs`（桌面 1280×900 真实鼠标 + 手机 390×844 真触摸，无 slow-server 人为延迟）：桌面 `170ms toast loading（正在加载新版本…/禁用）；600ms 空白（新 index 未到）；1.2s 启动页（正在加载新版本…）；2.2s 启动页（正在加载新版本…）；3.6s 启动页（正在加载新版本…）；棋盘挂载 6.1s；挂载后 已更新确认条；+3.4s 棋盘`；手机 `170ms toast loading（正在加载新版本…/禁用）；600ms 空白（新 index 未到）；1.2s 启动页（正在加载新版本…）；2.2s 启动页（正在加载新版本…）；3.6s 启动页（正在加载新版本…）；棋盘挂载 5.3s；挂载后 已更新确认条；+3.4s 棋盘`；对照 Before 线上自然耗时（`artifacts/update-feedback/live-before/`）：点击→棋盘桌面 5.2s / 手机 7.0s，期间整页白屏无任何提示、无确认条；② 线上双值格探针 `probe-3state.mjs`：r1c1 底色 未选 `255,255,255` / 高亮 7 未选 `255,255,255`（Before 线上 221,230,246 浅蓝）/ 选中 `197,213,239`；`hlC` 0（Before 4）；高亮 6 候选格 255、已填 6 仍浅蓝+环；③ 线上 `--only update`：**1/1 loop / 18 checks / 0 failed（29.0s）**（`artifacts/tool-loop/live-v36-update-report.json`）。。

**高亮背景恢复 + 选中的双值格只留一种蓝（2026-12-27 晚（续九），21:16–21:18 UTC 用户反馈；修正续八）**：用户 21:16「不对不对，就是有相同高亮的话，还是那个格子，包括候选数是包含对应高亮数字的那个格子也要。背景蓝色你知道吗？现在没了」+ 21:18「你是不是哪里理解错了呀？是那种浅灰色，不要你这个，下回好好理解一下需求啊」。**续八理解偏了**：19:44「双值格三种状态应该就两种」被误读成「候选格不要高亮底色」，于是删掉了候选格/双值格的浅蓝背景（线上 `879ba459`）；用户明确否定——相同高亮时**已填同数字格 + 候选含该数字的格**都要保留浅蓝背景（用户 21:32 确认：是**浅蓝**不是浅灰——旧底色一直是 `highlightFill` 白底上 `221,230,246` 的浅蓝，没有引入任何灰色）。**真正的第三态**（旧线上 `12265181`）：**选中的双值格 + 高亮**时，未选中候选的 fake 小方片先铺 `.14` 浅蓝、再被 `.24` 选中蓝盖住 → 6 周围出现更深的小方块 `178,199,234`（同一格：底 197 / 6 小块 178 / 7 框 197）。**续九最终实现**（`src/70-render-board.js`）：① `hlTintList` 恢复收「已填同数字值格 + 候选含高亮数字的格」——`[data-sb-highlight="candidate"]` 节点回来；未选 fill=`highlightFill`（值格另有蓝环），选中的格 fill=`none`（不叠浅蓝，保持 `.24` 选中蓝）；② `buildBoardCandidateMaskCell(…, selected, …)`：`cellTinted = (hlXYCell || hlMask !== 0) && !selected` —— 未选高亮时 unboxed 候选小方片加 `highlightFill` shade（与格底浅蓝同色，不留白/深块）；**选中时小方片不加 shade**（白底小方片 + 顶层选中蓝 `.24` = 与格底同色 197）→ 深块消失；boxed 候选（双值白框/候选色/双色）不加 fake shade。**结果：高亮时双值格只有两态——未选浅蓝 `221,230,246`（7 白框留白+蓝描边；6 小方片 222,230,247 ≈ 同底）/ 选中蓝 `197,213,239`（整格同一种蓝，无深块）；无高亮时未选白 / 选中蓝**；已填同数字格始终浅蓝+蓝环；候选数字 accent 粗体 / 白框蓝描边 / XY 高亮 / 选中统一 `.24` 不变。**测试**：`test/run.mjs` 恢复候选格浅蓝 tint 断言（tint 格=所有候选含该数字的格 + `hlC` 4/27 等）并新增选中态断言（选中格 highlight fill=none；选中格小方片无 shade 且 mask fill=blank；未选格 shade=highlightFill；选中值格 tint=none 仍带环）；`ui-check` 高亮断言恢复（r2c1 候选格 tint 回来）；`hlsw` 114、`hlclick` 65、`peer` 6、`qa` 19、`update` 18、`two` 10；全量 **23/23 loops / 428 checks**。**证据** `artifacts/hl-restore/`：`hl-restore-before-after.png` 三列（旧续六 `12265181` / 当前线上续八 `879ba459` / 本次续九）+ 像素取样表 + 2× 放大；`old/`（续六）、`before/`（续八）、`after/`（续九本地）原图+`results.json`+probe log。线上验证 （2026-12-27 晚（续九），PR #37 合并 `4b253a4e` → deploy run `52116126820` 成功 → gh-pages `17ff5f75`；线上 `meta sb-version` / `version.json` = `4b253a4e81c8`）：① 线上 `probe-3state9.mjs`（同 Nx25 流程 + 真实鼠标；`artifacts/hl-restore/live-after/`）：高亮 7 未选 r1c1 格底 **221,230,246**（浅蓝）/ 6 小方片 222,230,247 ≈ 同底 / 7 白框 255,255,255 留白；r2c1 221,230,246；`[data-sb-highlight="candidate"]` = 4（r1c1,r1c5,r2c1,r2c5）；选中 r1c1 + 高亮 7：r1c1 格底 197,213,239 / 6 小方片 **197,213,239** / 7 白框 197,213,239（整格一种蓝，旧续六 178 深块已无）；r2c1 未选高亮 221,230,246；r1c1:6 无 shade（未选 r1c5:2,3/r2c1:6/r2c5:2,3 仍有 .14 shade）；高亮 6 未选 r1c1 221,230,246 / 6 小方片 222,230,247；已填 7 r4c6 221,230,246+环（三版未变）；② 线上 `--only hlsw`：**1/1 loop / 114 checks / 0 failed（223.3s）**（`artifacts/tool-loop/live-v37-hlsw-report.json`）。。

**删候选后高亮蓝底退场 + 快捷按钮行只有两态（2026-12-27 深夜（续十），23:12–23:15 UTC 用户反馈）**：用户 23:12「我在删除候选数的时候，这个候选数肯定一般是高亮那个数字，然后因为删去了之后，这个格子就没有那个高亮数字的话，那这个格子的浅蓝色背景就不需要了」；23:15「你看一下多选啊，这一排的按钮，还是会有那种就是选中，然后背景浅蓝和没有选中三个状态。你检查一下，就是选中的是背景不浅蓝，但是文字应该是蓝色了。三种状态不对，就应该是只有两种状态」。**排查**（`artifacts/quick-two-states/`，线上 `b2bd3201b95d` 探针）：① 候选删除要先选中格（或点候选格选中）再按数字/点按钮，删掉高亮数字后格仍**选中** → 蓝底 `197,213,239`（选中蓝）+ 蓝框仍在；用户看到的「浅蓝底」其实是选中底（格内已无高亮数字）；② 快捷行（撤销/双值/自动1/多选/重做）旧 CSS 的 `:hover` 规则 `(0,4,1)` 权重高于 `[aria-pressed=true]` `(0,3,1)`：选中的按钮被 hover（或触摸点按后 hover 残留）时底色从浅蓝 `#edf2ff` 回退成中性米色 `#f7f6f2`、文字仍蓝，而旁边没被 hover 的选中按钮仍是浅蓝底 → 同一个「选中」出现两种外观（再加未选深字 = 三态）；且重做是白/透明底，与其它未选按钮（米色）不一致。**改**：① `src/87-board-card.js` `runAction`：候选模式删数字（`candidate` / `clearCandidates`：1–9 切换、只删、清空）后，若某选中格因此**不再含当前高亮数字**，把它从选区移除（`setSelectionState`，保留多选按钮状态与锚点）→ 该格回到普通白底；仍含高亮数字的格、删非高亮数字、高亮关闭时的删除都保持选区；撤销恢复候选后高亮浅蓝底回来（选区保持空）。（**续十二 补**：该规则已扩到**所有**候选变化出口——自动1 填入/自动清候选、填数自动清 peer、全标候选、撤销/回看；见上）② `web/styles.css` 快捷行：5 个按钮统一中性底（桌面 `#f7f6f2`；≤959 窄屏白 `--sb-control-bg`；深色主题 `--surface-soft`）；`[aria-pressed=true]` **不再设浅蓝底/蓝边**，只把文字设为 `--accent` 蓝（`#1b46b5`）；`:hover` 不再改底色、只加深描边 `--border-strong`（按下态 hover 与静止完全一致）→ 选中/未选只差文字颜色（蓝 / 深色）两态；重做也与其它同底。**结果**：高亮时删掉高亮数字候选的格自动取消选中（蓝底退场；其它仍含该数字的格继续浅蓝），多选批删后全部退出选区、多选按钮保持 ON；快捷行静止与 hover 都只有「蓝字选中 / 深字未选」两态。**测试**：新增工具闭环 `candhl`（17 checks）与 `quick2`（11 checks，含 390 宽窄屏）；证据 `artifacts/quick-two-states/`（Before 线上 `b2bd3201b95d` / After 本次；对比图 + 像素/计算样式表）。

**自动1 填入不切换高亮数字（2026-12-27 深夜（续十·补充），23:42 UTC 用户反馈）**：用户「另外还有个需求：如果是删除候选数引发的自动填一，填入的某些候选数不切换高亮数字哈。现在是自动填一的，会触发高亮切换」。**根因**：自动1（裸单 / 经典区块唯一位置，级联）会填「当前选中格」/级联格；选区驱动的高亮 effect 把「选中格变成已填」当成显式填数（`selectedValueDigit` → `setHighlightDigit`），于是高亮被自动填入的数字抢走——线上 `b2bd3201b95d` 实测：A 删候选（高亮 7、自动1 ON、选 r2c6 `{2,3}` 删 2 → 自动1 填 r2c6=3 共 39 格）后高亮跳成 **3**（9 个 3 高亮）；B 选 1 候选格 r3c4 `{6}` 后按 N 开自动1（填 18 格）后高亮跳成 **6**。**改**（`87-board-card.js`）：① `noteAutoSingleHighlightSkip(plan)`：自动1 plan 若填入了当前选区最后一格，记录 `{sig: cell:digit, editor: plan.editor}` 到 `autoHlSkipRef`（自动1 effect 与 N-toggle 两条路径）；② 选区高亮 effect 在 sig 变化时先消费 skip（`skip.sig===sig && skip.editor===editor`，同一次自动1 输出）→ 记下 sig 但**不改高亮**；③ 「选中格从已填变空」只在 `prevDigit === 当前高亮数字` 时才丢焦点 → 撤销自动1 后原高亮保留（不再清成 0）；④ 显式填数 / 点已填格 / 高亮按钮 / 清除照常切。**结果**：A 高亮仍 7（9 个 7 高亮，r2c6 仍填 3）；B 高亮仍 7（r3c4 仍填 6）；撤销后仍 7；显式填 5 / 点已填 7 照常切。**测试**：新增工具闭环 `a1hl`（8 checks）；证据 `artifacts/auto1-highlight/`（Before 线上 / After 本次；2×2 对比图 + 状态表）。

**快捷按钮开启态＝浅蓝底＋蓝字（2026-12-28 凌晨（续十一），00:16 UTC 用户反馈；修正续十）**：用户 00:16「双值格啊、自动填一格啊这些，它们现在是两个状态没错，但是开启的状态不对，开启状态我希望按钮的背景是浅蓝色。你能明白这件事情吗？」→ 续十把「两态」做成了开启与未选同底、只把文字改蓝；用户要的是开启 = **浅蓝底 + 蓝字**（两态依旧：关闭 = 中性底 + 深字；hover 不改底色、没有第三态）。**改**：① `web/styles.css` 快捷行开启（`[aria-pressed="true"]`，含 `:hover:not(:disabled)` / `:focus-visible`）= **浅蓝底 `--accent-soft` `#edf2ff`（237,242,255）+ 蓝字 `--accent` `#1b46b5`（27,70,181）+ 浅蓝描边 `rgba(27,70,181,.34)`**，关闭 = `--surface-soft` + `--ink`；hover 开启逐项不变（底/字/描边），hover 关闭只加深描边；深色开启 `#16233b`（22,35,59）+ `#7fa9ff`（127,169,255）；窄屏 ≤959 只把关闭态底设白（`--sb-control-bg`），开启态保持浅蓝。② `dsh/plugins/sudoku-board/src/75-render-ui.js` DSH 卡片/侧栏快捷行：双值/自动1/多选开启由实心深蓝+白字改为 **浅蓝底 `--sb-chip-bg`（`#e8f1ff` / 深色 `#1a3152`）+ 蓝字 `--sb-chip-text`（`#0b4a9e` / `#a9d3ff`）+ 浅蓝描边 `--sb-chip-border`**；关闭/撤销/重做与工具 tab 不变。**结果**（线上旧 `e6132be0` → 本次）：开启 双值/多选/自动1（1/2/3 项）与 hover 均 浅蓝底 `237,242,255` + 蓝字 `27,70,181`（旧：中性底 `247,246,242` + 蓝字）；全关 = 中性底 + 深字 `27,35,48`；深色 开启 `22,35,59`+`127,169,255`；窄屏 开启 `237,242,255`+`27,70,181`；DSH 卡片 开启 `#e8f1ff`+`#0b4a9e`（旧 `#0b4fbd`+白字）。**测试**：`quick2` 升为 14 checks；全量 **26/26 loops / 467 checks**；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）（31 shots）；plugin/web tests 通过；证据 `artifacts/quick-on-lightblue/`（Before 线上 `e6132be0` / After 本次；Web A–F 行 + DSH 卡片 G 行对比图 + 颜色表）。**线上验证（续十一，PR #39）**：（2026-12-28 凌晨（续十一），PR #39 合并 `57276c4c` → deploy run `52138413633` 成功 → gh-pages `89c6d057`；线上 `meta sb-version` / `version.json` = `57276c4c063b`）：线上 `probe-round11.mjs`（`artifacts/quick-on-lightblue/live-after/`；同流程真实鼠标）：开启 双值+多选 静止 底 `rgb(237, 242, 255)` + 字 `rgb(27, 70, 181)`（旧 247,246,242）；hover 开启的多选 底 `rgb(237, 242, 255)` + 字 `rgb(27, 70, 181)`（与静止一致，border 不变）；三项开启 底 `rgb(237, 242, 255)` + 字 `rgb(27, 70, 181)`；全关 底 `rgb(247, 246, 242)` + 字 `rgb(27, 35, 48)`；深色开启 底 `rgb(22, 35, 59)` + 字 `rgb(127, 169, 255)`；窄屏 390 开启 底 `rgb(237, 242, 255)` + 字 `rgb(27, 70, 181)`；线上 `--only quick2`：`quick2` **14 checks / 0 failed**（`artifacts/tool-loop/live-v39-quick2-report.json`）。

**逻辑工具简化聚合（/test/ 测试页，2026-12-28 上午（续十二），01:34–01:45 UTC 用户反馈；**续十八：`/test/` 已退役，18 工具并入 `/v2/` 版本预览页**）**：用户 01:34「测试页面里的那几个逻辑工具，那个那组，应该推到正式网页吧？我直接正式网页测了」→ 01:41「起重机、摩天轮这些，其实都可以简化成一个按钮…其实也是链，对不对？然后那个数对，你就叫数对，几数对啊，什么显性隐性啊，都工具判断」→ 01:44「你简化一下工具哈，聚合一下，但是也设计一下，还是在测试网页给我搞吧。这个正式网页感觉先别上了，因为感觉这个设计的平衡很难把握哈」→ 01:45「整体交互是统一的…应该现在工具都是选候选数的，对吧？」（已确认：统一候选多选、未选＝整盘）。**正式网页（主站）不改**；只在 `/test/` 简化聚合 + 重新设计工具模块。**改**：① 新增纯函数聚合层 `dsh/plugins/sudoku-board/lib/logic-tools.mjs`：`LOGIC_TOOL_GROUPS` 9 组 18 工具 = 12 单技巧 + 6 聚合（单数链 = X链+摩天楼+双线风筝+起重机；数对/三数对/四数对 = 显性+隐性自动判断；带鳍鱼 = 带鳍 X翼/三剑鱼/水母；唯一矩形 = 各类型），覆盖全部 32 个已实现技巧；`runLogicTool` 对同一 state/selection 跑组内全部检测器，命中多个就合并（删数/填数去重并集），并保留每个命中技巧（`matchedNames`/`matchedIds`/`techniqueMatches`），selection-authoritative（未在所选时汇总各处 foundElsewhere）、inert、整盘查找语义同旧；`logicToolHeadline` 生成「单数链 → X链、摩天楼」标题。② `web/dev/dev.js` 改用聚合层：按钮 `单数链/数对/三数对/四数对/带鳍鱼/唯一矩形` + 12 个单技巧；命中/未在所选/成立无可删/未命中/撤销文案写清实际命中技巧；记录/复制报告写 `单数链 → X链、摩天楼`；`data-dev-tech-kind="aggregate|single"`、`data-dev-result-*`（headline/matched/kind/why）等测试钩子。③ `web/dev/index.html` + `dev.css` 重新设计工具模块：9 组分组行（组名+小提示在左，两行按钮在右：主名+小字副标题），聚合按钮带「聚合」标签；结果面板 = 命中 badge + 工具名 + `→ 命中技巧 chips` + 删/填 chips + 可滚动「命中说明 N 条」；窄屏 390 组标题横排、按钮 44px；深色主题适配。**验证**：本地 `check:tools` **26/26 loops，485 checks，0 failed**；`testdev` 18→**30 checks**（9 组 18 工具/6 聚合；Nx36 三剑鱼；Nx25 单数链 → X链、摩天楼 删 r1c3:9/r4c1:9；Nx34 数对 → 显性数对、隐性数对 11 删；三数对；带鳍鱼；单数链未在所选；排除法整盘填 5 格 + 撤销）；`web/test/logic-tools.test.mjs`（9 组 18 工具 / 32 技巧覆盖 / 单数链·数对·带鳍鱼·唯一矩形聚合 / selection/inert/elsewhere / 各盘面校验，已加入 `web npm test`）；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）、plugin `npm test` 12 套件、web tests 全过；证据 `artifacts/logic-tools-dev/`（Before＝线上 `8ae472f1` / After 本次；对比图 `logic-tools-dev-before-after.png`：A 初始工具模块、B 三剑鱼结果、C X链→单数链、D 显性数对→数对、E 手机 390 真触摸、F 深色；`before/`、`after/`、`live-after/`、`probe-r12-test-page.mjs`）。**线上验证**：（2026-12-28 上午（续十二），PR #41 合并 `0d65f90f` → deploy run `52209294939` 成功 → gh-pages `bb79981a5739`；线上 `meta sb-version` / `version.json` = `0d65f90f1946`）：① 线上 `tool-loop-check --only testdev,candhl`：`testdev` **30/30**、`candhl` **21/21**；② 线上 `probe-r12-test-page.mjs`（`artifacts/logic-tools-dev/live-after/`，真实鼠标 + 手机真触摸）：18 工具 / 9 组 / 6 聚合；三剑鱼 `命中：三剑鱼，删 r9c4:4`；单数链 `命中：单数链 → X链、摩天楼，删 r1c3:9、r4c1:9`（chips ['X链', '摩天楼']）；数对 `整盘查找命中（未选候选框）：数对 → 显性数对、隐性数对，删 r2c2:9、r2c7:1、r2c7:9、r2c9:1、r…`（11 删）；手机 390 真触摸 XY-Wing 删 r3c2:8/r3c3:8（scrollW=390）；深色单数链；③ 对比图 `logic-tools-dev-before-after.png`（Before 线上 `8ae472f1` / After 本次）；线上日志 `artifacts/tool-loop/live-v41-testdev-candhl-*.json|log`。。

**高亮候选被自动清理后蓝底退场（续十二 补，2026-12-28 上午 01:56 UTC 用户反馈）**：用户「昨天改动的一个地方还需要微调一下…高亮的数字是 4，然后我选了一个候选数框，把 4 给去掉了之后呢，这个框还是被选中的状态。但是这框的背景呢，是淡蓝色没掉」。**复现**（线上 `8ae472f1`，Nx25，真实鼠标；`artifacts/hl-auto1-drop/`）：候选→全标→点已填 4（r1c4）高亮 4→选 r2c1（候选 4 6 7）→点自动1：自动填 r2c8=4 并自动清 r2c1 的候选 4 → 旧版 r2c1 **仍选中、选区蓝底没退**（选区 `['r2c1']`、`[data-sb-selection]` 仍在）。**根因**：续十「删高亮数字 → 蓝底退场」只在 `runAction` 的显式候选删除（candidate/clearCandidates）里生效；自动1 填入、填数自动清 peer 候选、全标候选、撤销/回看这些侧效应改了候选却没走该规则。**改**：`src/87-board-card.js` 新增 `syncSelectionAfterEditorChange(next, prev)`，在所有 editor 变更出口调用（`commitHistory`、自动1 合并节点直写、`applyHistoryState`）；高亮 1–9 时，选中格「改动前含高亮数字候选、改动后不再含、且未变成已填格（填数/自动1 填入的格保持选中）」→ 自动移出选区（锚点落到最后剩余格，多选按钮状态保留）；仍含高亮数字、本来就不含、高亮关闭时保持选区；显式删候选/多选批删/只删/清空走同一规则（旧 `runAction` 特判删除）。**结果**：自动1 后 r2c1 候选 4 被清 → `sel=[]`、无选区蓝底/蓝框、r2c8=4、自动1 仍 ON；撤销后候选 4 回来、选区保持空、r2c1 因含高亮 4 得浅蓝高亮底（普通未选高亮格）。**测试**：`candhl` 17→**21 checks**（+ 自动1 侧效应退场 + 撤销）；`a1hl` 8、`auto1` 11、`candidate` 20、`multi` 10、`timeline` 10、`qa` 19 全过；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）；证据 `artifacts/hl-auto1-drop/`（对比图 `hl-auto1-drop-before-after.png`：A 自动1 前、B 自动1 后、C 撤销；状态表；`before/`、`after/`、`live-after/`、`probe-r12-hlauto1.mjs`）。**线上验证**：（同一 PR #41 / 同一线上构建 `0d65f90f1946`）：线上 `probe-r12-hlauto1.mjs`（`artifacts/hl-auto1-drop/live-after/`，真实鼠标）：自动1 后 `sel=[]`、r2c1 无选区蓝底（`selFills=[]`）、r2c1 候选 `['r2c1:6', 'r2c1:7']`、r2c8=`4`、自动1 `true`（Before 线上 `8ae472f1`：`sel=['r2c1']`、选区蓝底 `rgba(11,79,189,.24)` 仍在）；撤销自动1 后候选 `['r2c1:4', 'r2c1:6', 'r2c1:7']` 回来、选区仍空 `[]`、r2c1 高亮底 `[{'kind': 'candidate', 'fill': 'rgba(11,79,189,.14)'}]`；线上 `--only candhl` 21/21；对比图 `hl-auto1-drop-before-after.png`。。

**Mac Command+左键 一次性多选判定修复（续十三，2026-12-28 下午 13:12–13:13 UTC 用户反馈）**：用户 13:12「mac」+ 13:13「mac 的 command + 鼠标左键，触发一次性多选，但是经常会选不上，这个判定bug还没修好吗？为什么闭环测试测不出来」。**复现**（线上 `dae6a93a`，Nx25 全标，真实鼠标 CDP；`artifacts/cmdclick-mac/`）：Mac 上 Cmd 经常比鼠标左键早几毫秒松开——`pointerdown` metaKey=4、`pointerup` metaKey=0：① 高亮 4 + 选中已填 4（r1c4）→ Cmd+click 已填 8（r2c3，提前松 Cmd）：旧版高亮跳到 8、选区只剩 `[r2c3]`（r1c4 丢选）；② 连续 Cmd+click r2c1→r2c2→r2c8（每次提前松）：旧版只剩 `[r2c8]`；③ 选中 r1c1 → 再 Cmd+click r1c1（提前松）取消：旧版仍 `[r1c1]`；④ 跨格按 r1c1/松 r1c2 → 紧跟普通点 r1c3：旧版 480ms 尾随 click 保护残留吞掉普通点，仍 `[r1c1]`。**根因**：修饰键判定读的是 `pointerup` 的 `metaKey/ctrlKey/shiftKey`（点选优先那轮为 macOS Ctrl+click 的 contextmenu 改成 pointerup 合成）；Cmd 早于左键松开 → 被判成普通点击（选区被替换 / 点已填格切高亮并清选区 / 取消选中失效）；跨格按/松时尾随 click 不落在格子上 → 保护残留。**改**（`87-board-card.js` → 重建 `client.js`）：① `pointerdown` 记下修饰键意图 `modsDown`，pointerup 合成修饰点击用 `modsDown || pointerup`（按下时按着 Cmd/Ctrl/Shift 即算；按下后才按 Cmd 的仍由原生 click 的 pureModifier 兜底）；② 普通鼠标按下时清掉残留尾随 click 保护（`clearTrailingClickSuppress`）；③ 显式删/多选/高亮/Shift 矩形语义不变。**为什么闭环没测出来**：旧 `multi`/`hlsw` 只发 Ctrl（CDP modifiers=2；macOS 上 Ctrl+click 走 contextmenu 没有原生 click），且 `mousePressed`/`mouseReleased` 用同一修饰键 → 从未测真实 Mac Cmd（Meta=4）与「按下时按着 Cmd、松开前先放 Cmd」时序。新增 `cmdclick` 闭环（真实 Meta=4 + press/release 错开 + 跨格 + 紧跟普通点击）：旧版线上 **5/12 红** → 新版 **12/12 绿**；全量 `check:tools` **27/27 loops，497 checks，0 failed**；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）、plugin `npm test` 12 套件、web `npm test` 全过；证据 `artifacts/cmdclick-mac/`（`cmdclick-mac-before-after.png` 4 行×2 列 + 状态表；before=`dae6a93a` / after 本次 / live-after；`old-live-cmdclick-loop-red.log`、`new-local-cmdclick-loop-green.log`、`probe-cmdclick.mjs`）。**线上验证**：（2026-12-28 下午，PR #42 合并 `81c52fac61f1` → deploy run `52233115525` 成功 → 线上 `version.json` = `81c52fac61f1`）：线上 `--only cmdclick` **12/12 通过**（旧版线上同用例 5/12 红）；线上 `probe-cmdclick.mjs`（`artifacts/cmdclick-mac/live-after/`）A `sel=[r1c4,r2c3]`/`hl=['4']`、B `sel=[r2c1,r2c2,r2c8]`、C `sel=[]`、D `sel=[r1c3]`，与本地一致；日志 `artifacts/cmdclick-mac/live-cmdclick-loop-green.log`。

**双色空白处点击恢复选中 + 工具快捷键 QWER/ASDF + 去掉盘面 hover 提示（续十四，2026-12-28 下午 13:29–13:43 UTC 用户反馈）**：用户 13:29 两条「“双色”的工具下，点击非候选数区域，是否能正常触发高亮和selected呢？现在好像不能触发」「工具快捷键设计成 QWER 和 ASDF 因为它们在键盘相同区域，方便按」+ 13:43「鼠标在格子上，hover内容没啥意义，还挡住了盘面，请去掉hover内容」。**复现**（Before=线上 `81c52fac61f1`；Nx25 全标；真实鼠标 CDP；`artifacts/r14-ux/`）：① 双色下高亮 4+选已填 4（r1c4）后点空格 r2c1 左上角（非候选数）→ 旧版选区不变（空格没选中，只提示「请点候选数字…」）；高亮 8+选 r2c3 同理；② 页签角标/提示仍是 `Q W E H L K T A`（H/L/K/T 不在左手基准排）；③ 盘面 SVG 带 `<title>经典 9×9 · 宗师练习 ③</title>`，鼠标在任意格子上弹出原生 tooltip 挡盘面。**改**：① `selectCell` 的「点空取消高亮」分支只保留链/候选色；双色点空走正常选区 → 选中该格、高亮保持 sticky 不取消（点已填格仍切高亮+选中；点棋盘空白边距仍保持不取消/不清选区，延续续六）；② 快捷键改为 **Q 填数 · W 候选 · E 着色/颜色 · R 高亮 · A 链 · S 候选色 · D 双色 · F ALS · T 边界（仅混沌；经典忽略）**——左手两排 QWER+ASDF；旧 H/L/K/T 不再切工具（`T` 在混沌改为边界）；页签顺序不变，角标/`aria-keyshortcuts`/提示/帮助/测试同步；③ 盘面 SVG 去掉 `<title>`（保留 `role="img"`+`aria-label`，hover 不再弹提示、读屏名称不变）。**测试**：新增 `toolkeys` 7 checks（经典 8 工具角标 `Q/W/E/R/A/S/D/F` + aria + 提示 + 按键切换 + 旧键失效）+ `hlsw` 114→115（+ 盘面 SVG 无 `<title>`、aria 保留；双色空白断言更新：空格→选中该格+高亮保持）+ `ui-check` MaEw/经典键盘矩阵同步；全量 `check:tools` **30/30 loops，516 checks，0 failed**；`ui-check` 默认+`--classic`、plugin/web `npm test` 全过；证据 `artifacts/r14-ux/`（`r14-ux-before-after.png`：A/A2 双色、B 快捷键对照表、C hover 探针；before=`81c52fac61f1` / after 本次 / live-after；`probe-r14.mjs`）。**线上验证**：随 PR #43 合并 `8396a0a6` 于 2026-12-28 14:23 上线（deploy `52238095106`）；live-after 探针 `artifacts/r14-ux/live-after/`（双色 A/A2/空白、快捷键角标与按键、hover `svg>title=0` 且 aria 保留、无 console 错误 7 图 + `results.json`）；R16 线上复测 `--only toolkeys,hlsw,cmdclick` 全绿（`artifacts/tool-loop/live-r16-loops.json`：toolkeys 7、hlsw 115、cmdclick 12；R16 线上 live-after 探针 `artifacts/r14-ux/live-after-r16/`），R14 行为在 R15/R16 线上一致。。
**竖着的链不再穿过数字：链遮挡绕弧补完（续十五，2026-12-28 下午 13:53–13:57 UTC 用户反馈）**：用户 13:53「竖着的链没有弧度，会穿过数字，有歧义」+ 13:57「你把整个对话上下文都扫一遍，我感觉你是前面后面没连起来，需求都漏这漏那的」。**重扫全线程后的结论**：这不是新需求，是 12-27 09:42「链等图案工具视觉可读、不遮数字 + 规范/lint」那条要求里链遮挡绕弧的尾巴——当时只做到「能绕就绕，绕不开退回直线」；15:42 的调研/规范把「链遮挡重绘（端点/halo/弧线）」列为下一批，后续「追加 10」实现了垂直弦的对称二次弧（D=4..130），但**竖链（同列跨格）穿过中间候选时，垂直方向全是同列/邻列候选，对称弧全部撞障碍 → 找不到干净弧 → 退回直线，直接穿过候选数字**（假底板只把线截在数字处，看起来像穿过/连到该数字）。**统计**（Nx25 全标，同列同数字 450 对）：403 对直线撞候选，其中 **221 对旧路由无干净弧 → 穿数字**（如 r1c2:2→r3c2:2、r1c2:6→r4c2:6）。**改**（`70-render-board.js`）：弧线搜索加 ① **斜向弧**（控制点沿弦切向偏移 T=±24..168，弧峰可偏离中点穿候选间空隙/绕簇）；② **4 档安全距离**（全量 +3.2 → 框外 +1.4 → 框外 +0.45 → 框边/8.2，均不进入候选数字/方框）；③ 评分 = 弧高 + 22×档位 + 斜向小罚（浅弧优先）；全档都无解才退回原路径；端点/`data-sb-link-shape="arc"`/`data-sb-link-avoid="true"` 不变。**闭环**：新增 `linkarc` 4 checks（3 条同列竖链 → 全部 arc/avoid/Q + 路径到所有非端点候选中心距离 ≥8 + r1c2:2→r3c2:2 到 r2c2:2 ≥9.5；**旧版线上 3/4 红**、新版 4/4 绿）+ `classic.test.mjs` `MfVert` 单测；全量 `check:tools` **30/30 loops，516 checks，0 failed**；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）；plugin/web `npm test` 全过；证据 `artifacts/link-vertical/`（`link-vertical-before-after.png`：放大 + 全盘 + 状态表；before=`81c52fac61f1` / after 本次 / live-after；`probe-linkvert2.mjs`、`old-live-linkarc-red.log`、`new-local-linkarc-green.log`）。**同时对齐的审计发现**：默认 `ui-check` 套件有 14 条过期断言（续四取消长按多选、续九着色底候选字主字色、续十二重做保留草稿后未同步 → 一跑就红，本轮未新增失败），另案对齐；双色 18:21「点空不取消高亮」+ 13:29「点非候选数区要触发高亮+选中」合并为「空格=选中该格+高亮保持；已填格=切高亮+选中；边距保持」。**线上验证**：PR #43 合并 `8396a0a6`，deploy run `52238095106` 成功，2026-12-28 14:23 上线（`version.json`=`8396a0a6`）。live-after：`artifacts/link-vertical/live-after/`（R15 竖链绕弧 `linkvert-r15-live.png/.json`）、`artifacts/r14-ux/live-after/`（双色/快捷键/hover 探针 7 图）、`artifacts/r16-arcs/live-after-r15/`（R15 线上横链仍直线、V3 大弧 34；链撤销误撤候选 `chainundo-before.log`；R16 断言在 R15 线上 2 红 `linkarc-r16-tests-on-r15-red.json`）。R15 上线约 20 分钟后因用户 14:17–14:27 新反馈进入 R16（链弧度自适应 + 链撤销只撤链 + 更新日志），R16 线上验证见续十六段（`artifacts/r16-arcs/` 与 `artifacts/tool-loop/live-r16-loops.json`）。
**链弧度自适应（横竖都轻弧、竖链别太弯）+ 链撤销只撤链 + 更新日志链接（续十六，2026-12-28 下午 14:17–14:27 UTC 用户反馈）**：用户 14:17「竖向的链太弯曲了，稍微弯曲一点，优化一些自适应算法吧」+ 14:20「“链”的撤销，现在不是撤销上一个链，这个超出预期了」+ 14:22「横着的链怎么又没有弧度了呢？横着和竖着的链都要有一点弧度」+ 14:27「加一个链接吧，链接到changelog，我想知道每次更新更新了哪些东西，是不是我需要的，有没有漏掉东西」。**改**：① 链形状（`70-render-board.js`）：**所有链都带轻弧**、不再有直线 `L`——同格/短链保持向外小弧（16..24），跨格/分组链默认 `bow = clamp(6..10, 5.5% 长度)`（62px→6、124px→6.8、186px→10），先取更空一侧、不干净换另一侧；两侧默认弧都碰候选才走自适应路由（斜向弧 + 4 档安全距离），评分改 `bulge + 5*tier + 2*(T?1:0)`（弧高优先、最小弯曲；续十五是 `22*tier` 会选大弧）→ `r1c2:6→r4c2:6` 弧高 34→18、`r1c1:9→r4c1:9` 32→18、`r2c2:4→r4c2:4` 10→10；三条竖链仍到不相关候选中心 ≥9.1、不穿数字（`r1c2:2→r3c2:2` 10、`r1c2:6→r4c2:6` ≥9.1、`r2c2:4→r4c2:4` 10）。② 链撤销（`87-board-card.js` `handleLinkUndo`）：链工具撤销只回退「链」——最后一步是链编辑仍走统一撤销（`撤销：…`）；若链后夹了候选/填数等非链编辑，只把 `links` 恢复到最近一次链操作之前（保留后续编辑、失效旧链端点按 `pruneEditorAnnotations` 剪掉），记 `撤销链：<链路标签>` 节点；无链可撤时提示且不误撤别的操作；信息行撤销/Z 仍可回退 `撤销链` 节点。③ 更新日志：新增 `web/changelog.html`（顶栏「更新日志」按钮 + 盘面下方提示 + 说明弹窗三处链接；≤599px 顶栏隐藏该按钮、保留盘面下方链接；`build.mjs` 复制到 dist），按时间倒序记录每次更新的用户原话/改动/验证/上线版本，并列出「已知未做/另案」；顶栏/页面 `version.json` 联动显示线上版本；360px 无横向溢出。**测试**：新增 `chainundo` 4 checks（旧版线上链撤销误撤 `候选 +8 r1c1` → 新版 `撤销链：…` 保留候选）、`linkarc` 扩到 7 checks（横链干净弦 arc+轻弧 6.8 无 avoid；被 `r1c2:1` 挡住 → 自适应 12；竖链 3 条 + 弧高 V3≤22、V2/V5≤12）；`MfVert`/`MfAvoid`/跨格弧断言更新；全量 `check:tools` **30/30 loops，516 checks，0 failed**；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）（跨格/分组链 shape 改 arc 断言）；plugin/web `npm test` 全过；证据 `artifacts/r16-arcs/`（`arcs-changelog-before-after.png`、`probe-horiz.mjs`、`probe-linkvert3.mjs`、`probe-chainundo4.mjs`、`probe-changelog.mjs`、before/after json+logs、`changelog-shots/`）。**线上验证**：PR #44 合并 `9a0ca0dc90b7`；deploy run `52242319943` 成功；线上 `version.json`=`9a0ca0dc90b7`（2026-12-28 约 14:56 上线）。线上 `--only linkarc,chainundo,hlsw,toolkeys,cmdclick`：**145 checks，0 failed**（`artifacts/tool-loop/live-r16-loops.json`：linkarc 7、chainundo 4、hlsw 115、toolkeys 7、cmdclick 12，见 `live-r16-loops.log`）。live-after：`artifacts/r16-arcs/live-after/`——横链线上 `arc` 轻弧 6.8px（无 avoid；被 r1c2:1 挡 → `arc`+avoid 12px）；竖链 V3 `r1c2:6→r4c2:6` 弧高 18.0（R15 线上 34）、Vc1 `r1c1:9→r4c1:9` 18.0（R15 32）、V2/V5 10.0/10.0，仍不穿数字；链撤销线上 `撤销链：链 弱 r1c2:6 — r4c2:6`、候选 +8 保留（`chainundo-live-after.log`：3.chainUndo1 {"links":["r1c2:2-r3c2:2"],"blocks":["链 弱 r1c2:6 — r4c2:6","候选 +8 r1c1","撤销链：链 弱 r1c2:6 — r4c2:6"],"feedback":"已撤销链：链 弱 r1c2:6 — r4c2:6（保…）；更新日志页线上 `items=17 gaps=6`、顶栏「更新日志」可见、360 无溢出、版本显示 `9a0ca0dc`（`changelog-shots/`、`changelog-live.log`）。对照：R15 线上用 R16 `linkarc` 断言 2 项红（横链 line、V3=34>22 → `artifacts/r16-arcs/live-after-r15/linkarc-r16-tests-on-r15-red.json`），R16 线上全绿。 随后 docs/证据回填提交再触发一次 deploy：线上版本号变为该 docs 提交 sha（代码与 `9a0ca0dc90b7` 相同），并顺带修复 changelog 目录里 `#r14` 锚点（R16 提交里漏了该 id）；其后文档格式修正提交再措辞一次（线上 `version.json` 取最近一次 main 提交；R16 代码同 `9a0ca0dc90b7`；`changelog.html` 的 `#r14` 锚点已在该回填补上）。。


**数链「强链环」漏删修复（r5c5:2 / r2c5:5 等 31 个）+ 手机逻辑页同行极简命中策略（续二十四，2026-12-29 09:16–09:36 UTC 用户反馈）**：用户 09:22「r2c5n2和r5c5n6的强弱链识别到了，但是r5c5n2没有被正确删除」、09:25「r2c5的2和4的数链识别到了，但是没有正确删除r2c5的5」、09:31/09:33「就是你说的这三个漏删的情况，是代码bug是吧」。**复现 / 根因**（`artifacts/r24-strong-ring/`，Before=线上 `22cbe43f4400`）：旧 `detectStrongRing` 只检查「同数字的 A、B 两色都看见」的候选，漏了**同格另一数字互斥**（6ad76ad7：双色网 A=r2c5:2、B=r5c5:6，r5c5:2 同列看见 A、同格看见 B → 应删；旧版只报「成立但无可排除」盘面不变）与**同色互见**（5110ff80：r2c5 的 2/4 分属 A/B → 同格 r2c5:5 应删；且该网一色 r9c9:8 与 r7c7:8、r9c5:8 同色互见 → 该色全假 + 看见真色者全删 = 31 个含 r2c5:5、r2c5:2；旧版同样 inert）。**改**：① 强链环按完整冲突（同格互斥或同数字同单元）判定；偶环无同色互见 → 看见 A、B 两色即删；一色同色互见 → 删该色全部 + 看见另一色者；两色都互见/奇环仍只报不相冲不自动删。② 09:16 的 r3 三格（r3c4/r3c8/r3c9 并集 {3,4,7}）是显性三数组不是数对、也不是 bug（「数对」含三数对，实测命中并删 r3c3:4、r3c5:4、r3c6:3/4/7；未命中最可能选区不全或混选 {3,4,7} 之外候选数字）。③ 手机逻辑页（用户 09:36）：「清空所选」从独占整行收窄到约 1/3 行（与逻辑键同宽），同一行右侧显示极简命中策略 `命中：X链、摩天楼` / `命中：Y翼` / `成立：强链环` / `未命中` / `先选候选/格`（未运行 `命中：—`，长名最多 2 个 +`+N`）；点标签平滑滚到下方详细命中卡（390×844 实测：标签 y=584–626 首屏内，详细卡 y=848–1002 在首屏下沿外，点后 scrollY 0→503、卡进首屏 y=345–499）；桌面同布局（清空所选 2/3 行 + 标签 1/3 行）。**验证**：`web npm test`、插件 `npm test`；逻辑工具单测新增 2 夹具（6ad76ad7 / 5110ff80）与 r5c5:2、r2c5:5 等 31 个删数断言；`v1tools` 30/30、`testdev` 36/36；本地全量 tool-loop **34 loops / 627 checks / 0 failed**（`artifacts/tool-loop/r24-full.{log,json}`）、`ui-check --classic` **83/83**（`r24-uicheck-classic.json`）；Before/After 见 `artifacts/r24-strong-ring/before-after.png`。**限制**：强链环按当前候选标记算（缺合法候选时可能假强链；本两盘各有未标候选，关键推理前建议先全标）；同色互见一次删 31 个看起来多（均经解校验为假）；两色都互见/奇环仍只报不删；极简标签最多 2 个名字；真机未手测。**线上验证**：PR #52 合并 `c0e5dc48047ba9a3768f087f736d4b9e1a1ede9f` → deploy run `52428971588` **success（8m31s）**，CI `check:tools` 全量 **34/34 loops / 627 checks / 0 failed** → 线上 `version.json` = **`c0e5dc48047b`**（2026-12-29 10:04 CST 起）；live 复测 `probe-r24.mjs` 与本地 After 逐项一致（8/8 PASS（A1–A2、B1–B2、M1–M4）；`artifacts/r24-strong-ring/live-after/`、`compare-r24-live.log`）；线上 changelog 已复核（id="r24"×1 / id="c24"×1 / 续二十四×5 / id="r23" 在 / 22cbe43f4400×3 / live probe 12/12 + live timerpause 24/24×1）；live 读数补记于 main docs commit（main 上续二十四 live 回填 commit（PR #52 之后；见 PR #52 comment 与 git log））。

**暂停=灰盘+中间「▶ 继续」按钮 + 退到后台（含 PWA 主屏幕）自动暂停（续二十三，2026-12-29 00:34 UTC 用户反馈）**：用户「网页能监测到自己有没有退出到后台吗？包括 PWA 添加到主屏幕之后有没有退出到后台？我想这时候计时停掉」「暂停的时候盘面灰掉，盘面中间一个按钮继续按钮，提醒用户继续计时」。**改**：① **暂停 = 盘面灰掉 + 覆盖层盖住盘面卡 + 中间蓝色「▶ 继续」大按钮**（桌面 104×54 / 手机 92×50、居中、自动获焦；盘面 `filter: grayscale(1) … opacity(.5)`；点按钮或计时胶囊 ▶ 恢复；恢复不选格/不改盘）；② **退到后台自动暂停**：`visibilitychange(hidden)` + `freeze`（Page Lifecycle），PWA standalone 另加 `blur` 兜底（普通浏览器不监听 blur）；延迟 160ms 生效并在 `pagehide/beforeunload` 取消 → **刷新/站内跳转不误停**（刷新继续计时）；回前台**不自动继续**（保持灰盘+继续按钮）；暂停中 BoardCard `inputBlocked` 拦盘面键盘；③ 暂停态刷新仍暂停并恢复覆盖层 + 获焦；④ 限制：真机 PWA 主屏未人工手测（自动化用 visibilitychange/freeze + standalone 模拟）、刷新不暂停、回前台不自动继续。验证：本地全量 tool-loop **34 loops / 624 checks / 0 failed**（新增 `timerpause` 24 checks）、`web npm test` + 插件 `npm test` 全绿、`ui-check --classic` 83/83；Before/After 证据 `artifacts/r23-timer-pause/`（`before-after.png` 5 段 A–E，Before=线上 R22 `e31ed50313bb`、After=本地 `dev-my7zprwx`；`probe-r23.mjs`、`before/`、`after/`、`live-after/`）；线上验证：PR #51 合并 `22cbe43f44006e6d89d26063e844c30d9a2acb72`，deploy run `52422446432` 成功，线上版本 `22cbe43f4400`；live-after 与本地逐项一致（12/12）+ live `timerpause` 24/24；线上 changelog #r23 已复核（续二十三/id=r23/r23-timer-pause 均在）。

**「工具」→「逻辑」+ 剩余家族（宫/行列/group）+ 逻辑页多选格/宽容匹配 + 数链 X环/强链环/染色联动 + 带鳍成鱼 inert + 计时胶囊圆形图标按钮 + 去掉随机一题 + 图标统一 v9（续二十二，2026-12-28 晚 21:43–22:50 UTC 用户反馈）**：用户 21:43「加一个“剩余”工具，各种剩余、包括group剩余，都在这个工具下。比如下面这个 r7c9 和 r9c9 的 1 是同一宫同一列，所以能排除其他 c9 的 1」+ 21:52「Y-wing 选 3 格没认出来」+ 22:09「r4c4 的 3/9 环数链没识别」+ 22:18「4 的带鳍二阶鱼没识别出来，c2 和 c7」+ 22:25「「工具」改名「逻辑」」+ 22:26「工具的数链等工具，除了考虑我选的格子，也要考虑我的染色和我画的强弱链」+ 22:40「时间那个「暂停」按钮和那个胶囊不搭…暂停按钮直接就是一个图标嘛，暂停跟继续。然后比如说一个圆的按钮嵌在那个椭圆上面」+ 22:47「把随机一道题去掉吧，我不小心点到了很烦，没办法恢复」+ 22:50「现在网站的左上角那个图标是可以的，然后把它同步成我添加到主屏幕时候的桌面图标…所有地方就是一个东西，当然有大小区别哈，多个大小的版本」。**改**：① 页签「工具」→「逻辑」（角标 F 不变）；② 新增「剩余」家族（宫剩余/行列剩余/group剩余；手机 3×3 布局、清空所选独占一行）：单格剩余→填，多格剩余→排（宫→行/列、行列→宫、group→所有同时看见整组的格）；③ 逻辑页默认开多选、离开恢复；只选格/多选格/多选候选/多选多余格都认（宽容匹配：数对/剩余=覆盖+数字；翼=覆盖≥2格；数链=重叠≥2格+数字一致；鱼=整条鱼在选格内+单数字；1 格仍 miss）；④ 数链加入 X环 + 强链环（双值格+共轭对；偶环有删报删、无删 inert「成环但无可排除」、奇环报同色相冲）；双色网节点/候选色/链端点与选区合并为查找范围（不选格只靠染色也能查）；⑤ 带鳍/退化鱼成鱼无删数也报 inert「成鱼但无可排除」；⑥ 计时胶囊 + 26×26 圆形图标按钮（⏸/▶，嵌胶囊右端，aria-label 与隐藏 label 保读屏）；⑦ 删桌面/手机/选关面板的「随机一题」；⑧ 图标统一 v9：主屏/PWA 改用左上角同一简化品牌标（favicon 16/32、apple-touch 120/152/167/180、icon-192/512、maskable-512；旧 -v8 保留防 404；说明同步）。**验证**：本地 `web npm test`（37 techniques/23 tools/10 groups/5 家族 + 5 组 R22 断言）与 plugin `npm test` 全绿；全量 tool-loop 33 loops / 600 checks / 0 failed；线上 live 复核 线上版本 `7ae897c58dab`（deploy run `52323764332` 成功，7m57s；CI 含全量 tool-loop 33 loops / 600 checks 通过）→ live 复测：`probe-r22-live` 与本地 After 逐项一致（9/9，`live-after/compare.txt`）；`--only toolkeys,quickkeys,testdev,v1tools,deployprompt` 中 toolkeys 13 / quickkeys 19 / v1tools 27 / deployprompt 17 通过（76 checks），testdev 在线上 /v2/ 首屏加载超时（首轮 + 两次重试；CDN 慢，同构建 CI 全量 600 checks 已通过）。**证据**：`artifacts/r22-logic-remainders/`（`before-after.png` 6 段 A–F；Before=线上 R21 `dd02f01daf53` / 应用 `e22c9efd5385`、After=R22；`probe-r22.mjs`、`probe-r22-lib.mjs`、`r22-lib-probe.json`；`artifacts/tool-loop/r22-full.json`）。**限制**：强链环只用有效强关系（不把弱链当强）；奇环只报相冲；group剩余与宫/行列剩余会并列；图标旧快捷方式需删掉重加。

**手机顶栏单行重构 + Selected 不再盖住高亮淡蓝 + 手机功能键 13px + 状态定时器竞态修复（续二十一，2026-12-28 晚 21:30–21:36 UTC 用户反馈）**：用户 21:30「手机端就是棋盘上面这一堆元素（icon 计时 选关卡等等），看起来就很杂乱 不精致，违反排版原理，你看看怎么样重新重构设计一下」+ 21:34「selected 背景不淡蓝色，但是不要影响“高亮”本身淡蓝色」+ 21:35–21:36「现在会盖住牙」「盖住 selected 会把本来淡蓝色的变成白色背景，你查查bug」+ 21:36「另外“工具”里的按钮文字怎么还是很大」。**改**：① **Selected 不再盖住高亮淡蓝**：`70-render-board.js` 的高亮 tint（同数字/XY）不再因选中写成 `fill:none`——选中格若本身是高亮格，保留 `rgba(11,79,189,.14)` 淡蓝 + 蓝框（选中高亮候选格的假底板也补同色 `.14`，不出现白块）；选中 rect 仍 `fill=none`、只画合并外轮廓蓝边 `#0b4fbd` 3.2px；普通选中格仍白底 + 蓝框；无 `.24` 选中底。点 r1c4(4)：Before r1c4 tint `none`、pale14=2 → After r1c4 `.14`、pale14=3。② **手机（≤599）顶栏收成一行 44px**：`[图标 数独][⏱ 计时 暂停] … [● 关卡胶囊][随机][⋯ 更多]`；计时与品牌同一行（不再吊在图标下与按钮行错位）；桌面 7 个动作（更新日志/说明/导出记录/导出状态/导入题目/复制部署 Prompt/GitHub）全部隐藏、收进**「更多」底部面板**（7 项 × 54px；打开时页面 inert + 焦点入面板；点说明→说明弹层；点复制部署 Prompt→复制+提示；Esc/遮罩关闭）；`/v2/` 手机隐藏「v2 预览」徽标，地址链路从 2 行收成 1 行 33px 横滑；390×844 header 94→44、棋盘顶 116→62；`/v2/` 棋盘顶 175→101；320×568 棋盘顶 116→62 不溢出；平板 768 保持原布局。③ **手机功能键 13px/650**：通用选项 17px 让工具 6 键挤 6 列、`清空所选` 被裁切；≤599 功能键（工具 5 键+清空所选、高亮 XY/清除、候选 全标/清空/只删、各页清除）统一 13px/650，工具页 3 列 × 2 行 42px 高（图标 12px），数字键 1–9 保持 17px 大键；清空所选 sw==cw==109 不截断。④ **状态提示 4.6s 自动清除竞态**（R20 线上 deployprompt 14/15 根因）：同一条「已复制部署 Prompt：…」连续 `setStatus` 时 React state 不变 → effect 不重跑、旧定时器把第二次提示提前清掉；改 `statusSeq` 每次 `setStatus` 自增、effect 依赖 `[status,statusSeq]` 重置计时；deployprompt 加 2 条确定性回归（顶栏复制→自动复原→立刻再复制，距第一次 >4.8s 状态仍在；手机「更多」面板复制），15→17 checks。⑤ **验证**：全量 tool-loop **33/33 loops · 593 checks · 0 failed**（续二十 585 +8）；web/plugin `npm test` 全过（plugin `test/run.mjs` 选中高亮断言改 `.14`+假底板同色）；ui-check --classic 83/83；Before=线上续二十 `7ca5d568`/After=续二十一，证据 `artifacts/r21-mobile-header/`（`before-after.png` 6 段 A–F、`probe-r21.mjs`、`before/`、`after/`、`live-after/`）。PR #49 合并 `e22c9efd5385`；deploy run `52311536281` 成功；线上 `version.json` = `e22c9efd5385`（22:15:35）。线上 `--only toolkeys,quickkeys,testdev,v1tools,deployprompt`：首轮 toolkeys 13 / quickkeys 19 通过，testdev / v1tools / deployprompt 3 组在部署后首轮遇到页面加载超时（CDN 刚切换；`artifacts/tool-loop/r21-live-loops.json`），约 10 分钟后原命令重跑**全部通过**（`artifacts/tool-loop/r21-live-loops-retry.log`）：toolkeys 13 / quickkeys 19 / testdev 35 / v1tools 21 / deployprompt 17，合计 **105 checks / 0 failed**。线上 `probe-r21` 复测（Selected 高亮 `.14` 保留、手机顶栏 44px 单行、/v2/ 链路一行、工具 3×2 13px、更多面板 7 项、320 不溢出）与本地 After 逐项一致，见 `artifacts/r21-mobile-header/live-after/`。

**ALS 一级页签去掉 + 工具页签到 ALS 位置（F）+ 计时器就位 + Selected 只蓝框 + 工具先选候选再判定（续二十，2026-12-28 晚 20:14–20:40 UTC 用户反馈）**：用户 20:14「测试页里「ALS」去掉，然后「工具」放到「ALS」的位置，快捷键还是 F」+ 20:16「电脑端的时间放到右边的工具栏上面，手机端…时间是不是可以卡在图标下面」+ 20:22「Selected 的UI…只是边框变蓝，背景不需要淡蓝色。淡蓝色是用在其他地方的」+ 20:29「工具的逻辑是，先选候选数…我点鱼一下子蓝框框好多格子圈出来…就是判断用户选的候选数组合能不能使用鱼等工具…蓝框框还去不掉」+ 20:40「ALS 这个一级按钮去掉，因为工具里的二级按钮有了这个了；工具按钮的位置也改到 ALS 这个位置」。**改**：① 网页（正式页与 `/v2/`）页签改为 8 个：`填数/候选/着色/高亮/链/候选色/双色/工具`——ALS 不再是独立页签（它是工具页签里的第 5 个键：点它进 ALS 构建/查看，工具页签保持按下），`工具` 页签移到原 ALS 位置（最后），快捷键 `F`（`G` 退役）；DSH 聊天卡/右侧栏不传 `logicTools` 仍 8 页签（`F`=ALS）。② 计时器：电脑端放到右栏工具条上方（`[data-sb-web-right]` 顶部 `.web-timer-row`，右对齐）；手机端卡在左上角图标下面（600–959 在品牌列内、≤599 绝对定位在图标下空位，不新增行、不挤按钮/页签/棋盘）；`/v2/` 棋盘上方只留地址链路条；V1 无 board-bar → 1280×900 棋盘 stage 786→830 仍在视口内。③ Selected 只蓝边框：`data-sb-selection` rect `fill=none`，只留合并外轮廓蓝边（`#0b4fbd` 3.2px；暗色 `#86c1ff`），选中格不叠高亮淡蓝；淡蓝底（`.14`）继续用于未选中的高亮格。④ 工具改为「先选候选数，再点工具」：未选候选点 数对/数链/翼/鱼 → 不运行（`need-selection` 卡「先选候选数…（不选不查找）」），不查整盘、不补候选、不改盘、不写时间轴、不圈格；有选择时只按所选候选组合严格判定（`strictSelection` + `selectedCandidates`）：数对/鱼要选全模式格（鱼=整条 7 格三剑鱼；数对=显/隐对两格），数链只点起点+终点（同数字）即可、单端点/错数字/无关格 → miss，翼=两翼端点；未命中只答「所选候选组合不构成「X」（盘面不变）」，不再提示盘面别处；`data-sb-tool-pattern-cell` 圈格整层删除（命中后只清所选候选框）；不再自动补全缺失候选（先全标/自标）。ALS 键仍直接进构建器。⑤ 测试：`toolkeys` 13、`testdev` 35、`v1tools` 19、`two` 14、`hlsw` 更新选中涂色断言、`logic-tools.test.mjs` 加 strict（need-selection/满格鱼/数对、链/翼端点、错数字/部分选择 miss）、plugin `run.mjs` 选中只蓝框断言 + `classic.test.mjs` 双色配色；本地全量 `33 loops / 585 checks / 0 failed`。⑥ **工具键统一风格（20:51 用户：「数对/数链/鱼这些按钮怎么风格和其它的按钮不一样…字都大一圈」）**：`web/styles.css` 工具页签 5 键 +「清空所选」回归通用选项按钮样式（13px/600/高 46/圆角 10/白底/发丝边/无渐变/同一小投影/字距 normal），只保留标签前的小线性图标（跟随文字色、略淡）；不再蓝渐变/蓝边/加宽字距。⑦ **双色四对配色（20:52–20:59 用户）**：① 夜航蓝/亮黄不变；② 深绿/亮绿（`#0A5544`/`#86F58E`，亮绿替代亮粉）；③ 紫/亮粉（`#6B24C9`/`#FFB8DC`：微微深的紫、别太深以免接近深蓝 + 亮一点的粉，一暗一亮）；④ 中国红/晴空蓝（`#991B1B`/`#7DD3FC`：晴空蓝调成明显看得出的天蓝，不再近白）。统一 A 深底白字 / B 浅底深字，A/B 对比 4.8–7.2:1、ΔE 72–135、白字/深字对比 7.7–12.6；id/token 不变（旧 `twoNets` 继续兼容）。⑧ **细粒度技巧在 UI/历史里显性展示（20:55 用户：「工具识别出来的细粒度策略，在 UI 或历史里显示出来」）**：结果卡主标题改为识别到的细粒度技巧（`显性数对`/`隐性数对`、`X链、摩天楼`、`XY链`、`XY-Wing`、`三剑鱼`/`带鳍 X翼…`），按钮家族名降为副标签（`数对/数链/翼/鱼`）；同一次命中多个全部列出；时间轴 `逻辑工具：数对（显性数对） → 删 …` 与导出记录「逻辑工具记录」照旧带技巧名（`data-sb-tool-strategy`/`data-sb-tool-family` 可测）。证据 `artifacts/r20-tools-layout/`（Before=线上续十九 `517c9a5bd56f`，After=续二十本地/线上）。**线上验证（续二十）**：PR #48 合并 `7ca5d5684564`；deploy run `52303107425` 成功；线上 `version.json` = `7ca5d5684564`（2026-12-28 21:26 UTC+8 起）。线上 `--only toolkeys,quickkeys,testdev,v1tools,deployprompt`：**toolkeys 13、quickkeys 19、testdev 35、v1tools 19 全过（86 checks / 0 failed）**；**deployprompt 14/15** —— 唯一失败项是「连续复制同一条提示时，4.6s 自动清除被上一次定时器提前清掉」的时序竞态（线上 4 次复测 2 红；本地全量同样偶发、单跑又过），不是本次功能问题；根因与修复（`statusSeq`）随**续二十一**上线，并补了 2 条确定性回归。线上 `probe-r20` 复测（8 页签 工具最后 F / 计时器右栏上方 + 手机图标下 / Selected 只蓝框 / 未选点鱼 need-selection 不圈格 / 选显性数对两格命中删 8 无 pattern 框 / 双色四对 / 策略主标题）与原始读数见 `artifacts/r20-tools-layout/live-after/`、`artifacts/tool-loop/r20-live-loops.json`。

**一键复制部署 Prompt + 正式页工具页签 + 5 个工具键（数对/数链/翼/鱼/ALS）（续十九，2026-12-28 晚 18:56–19:16 UTC 用户反馈）**：用户 18:56「加一个按钮，一键复制 prompt，给别人的 AI Agent 把项目拉到本地 / 部署成他们自己的 GitHub Pages」+ 19:02「V1 测试页里头的那个技能工具在哪啊？我看到的最后一个还是 ALS 嘞」「ALS 也能算是一个，比如说 XWings、XYWings 这种的某一个选项」+ 19:06–19:16「工具下面分了很多栏，是因为工具太多了…就数链、ALS、数对这仨吧」「『鱼』这个工具，不管带不带鱼鳍，都包含在这个按键里」「都不用『更多』，你就是这几个键。之前其他工具是放数字啊、颜色啊，咱们就放这几个子工具」「我都点到那个对应的数字的起点跟终点了，那其实数列基本上都能查出来」「这些工具都在历史记录里，以后分析删数的时候用了哪些工具，其实就不用猜了」「设计美学，数独里的抖音」。**改**：① **部署 Prompt**：`web/src/deploy-prompt.js`（27 行 / 1855 字）给 AI 编程 Agent 的步骤（`gh auth status` → `OWNER=$(gh api user --jq .login)` → `gh repo fork penglingwei/sudoku-board-dsh --clone --default-branch-only` → 开 Actions 写权限 → `gh workflow run deploy-web.yml --repo $OWNER/sudoku-board-dsh --ref main` → 配 `pages`（`source[branch]=gh-pages`/`source[path]=/`，已有 PATCH）→ 等 `pages.status=built` 验证 `/` 与 `/v2/`；本地备选 `npm ci && npm run build && python3 -m http.server -d dist 8080`；不改原仓库/不提交密钥/私有仓库 Pages 限制/报告还差哪步）；三处入口：顶栏「复制部署 Prompt」（≥1040×560，GitHub 左侧）、说明弹层/details 只读 textarea + 复制键 + 地址提示、页脚「复制部署 Prompt」（<1040 显示）；成功变绿「已复制 ✓」2.2s 复原 + 状态提示，失败提示「复制失败：已打开『说明』…」并自动开说明滚到 Prompt 区。② **正式页 `/` 也有「工具」页签**（两页都传 `logicTools`；正式页默认仍高亮、`/v2/` 默认工具；DSH 卡片/侧栏不传 → 8 页签不变）。③ **工具键只剩 5 个**：**数对 / 数链 / 翼 / 鱼 / ALS**（+清空所选），排在原来数字键的 3 列×2 行位置（同款圆角 + 线性小图标 + 浅蓝纸墨渐变；无 9 组 18 按钮面板、无「更多」；旧细项不再显示，lib 保留）；家族聚合：数对=显/隐数对·三数对·四数对；数链=同数链（X链/摩天楼/双线风筝/起重机）+异数链（XY链）；翼=XY/XYZ/W-Wing；鱼=X翼/三剑鱼/水母+带鳍（退化）鱼；ALS=切 ALS 页签；家族内按最大覆盖取最佳（选 7 格三剑鱼只判三剑鱼），**数链只选起点+终点即命中**；命中一条统一历史节点（补全缺失候选+删+填+剪标注）+ 结果回执卡（命中徽标/键名/技巧/删数/why/可撤销）。④ **历史/导出记录写明工具+技巧**：节点 `逻辑工具：数链（X链、摩天楼、XY链） → 删 r1c3:9…`；导出记录新增「逻辑工具记录」段（工具+技巧+删/填；撤销行单列）。⑤ **手机页签 5 列**（360–959px，9 页签两行使更新条不压快捷行；`qa` 390×844 `qBottom=775`/toast top 774 同续十八）。⑥ **测试**：`web/test/logic-tools.test.mjs` 家族结构/整盘/端点/误带/elsewhere；`web/test/deploy-prompt.test.mjs`；`web/test/export-docs.test.mjs` 逻辑工具记录；`tool-loop-check.mjs` 新增 `v1tools` 17、`deployprompt` 15、`testdev` 更新 30（鱼选 7 格只出三剑鱼、ALS 切页签、手机）、`toolkeys` 更新 9 页签+G；本地全量 **33 loops / 570 checks / 0 failed**；plugin 12 套件、web `npm test`、`ui-check --classic` 83/83 全过；证据 `artifacts/r19-deploy-prompt/`（Before=线上续十八 `5314c752` 无工具/无部署按钮+`/v2/` 9 组面板 / After=续十九 5 键+回执+部署 Prompt 三入口+手机）。PR #47 合并 `8a3ea3970cf4504d068147fdd80ff79943bf23cc`；deploy run `52288226858` 成功；线上 `version.json` = `8a3ea3970cf4504d068147fdd80ff79943bf23cc`（2026-12-28 19:59）。线上 `--only deployprompt,v1tools,testdev,toolkeys,quickkeys`：**88 checks / 0 failed**（toolkeys 7、quickkeys 19、testdev 30、v1tools 17、deployprompt 15，`artifacts/tool-loop/live-r19-loops.json`）；线上 `probe-r19`（正式页 5 键 + 数链回执 + 部署 Prompt 顶栏/说明/页脚/复制态/失败回退 + `/v2/` 5 键）复测见 `artifacts/r19-deploy-prompt/live-after/`。

**版本预览页 `/v2/`（正式页同款 + 逻辑工具 + 地址链路）+ 计时器（可暂停）（续十八，2026-12-28 晚 17:16 / 18:05 UTC 用户反馈）**：用户 17:16「测试页应该和正式页基本一样，然后多了数对之类的工具，路径应该是版本号，而不是 test 这个字段」+ 18:05「加上时间记录，时间可以暂停」。**改**：① **`/test/` → `/v2/`（版本号）**：`web/build.mjs` 不再构建旧独立开发页（`web/dev/` 删除、`dist/test/` 不再产出），改为把正式页同一套产物复制到 `dist/v2/`（`index.html`/`app.js`/`styles.css`/`changelog.html`/`version.json`/`icons/`）；`web/src/app.js` 按 `/v2/` 路径启用预览能力；根 `404.html` 把 `/v2/Nx36/Nx34/Nx25` 深链（及旧 `/test/...`）转到 `/v2/?addresses=…`；`lib/test-chain.mjs` 与 `/sudoku-test` 命令链接改 `/v2/`（旧 `/test/` 形式仍可解析）；`/test/` 退役（fetch 404）。② **`/v2/` = 正式页同款 + 逻辑工具**：同一套 App/顶栏（随机一题/更新日志/说明/导出记录/导出状态/导入题目/GitHub）/选关器/导入导出/更新提示/`BoardCard` 棋盘/工具条/时间轴/草稿/进度 + 品牌旁「v2 预览」角标；新增 **「工具」页签（`G`，默认打开，排最前）** 与右侧 **9 组 18 个逻辑工具**（`lib/logic-tools.mjs`：单数·排除法/唯一余数；数对/三数对/四数对；区块排除法；X翼/三剑鱼/水母；带鳍鱼；XY-Wing/XYZ-Wing/W-Wing；单数链/XY链；简单着色；唯一矩形/BUG+1）。工具页签里点盘面候选数字多选（蓝框 `data-sb-tool-cand`；不选 = 整盘查找；点空白只选格、高亮保持；Escape/清空所选 清除；数字键 1–9 只切高亮）→ 点工具即运行：命中时在**同一条统一历史节点**里补全无标记空格的合法候选（`autoCandidates:'missing'` 同规则）+ 删候选（`removeOnly`）+ 填数（自动清同行列宫）+ 剪失效标注，节点 `逻辑工具：<工具> → 删 …/填 …（补全缺失候选 N 格）`（可撤销/回看）；模式格紫框、结果框列命中技巧（聚合工具列具体命中的，如 `数对 → 显性数对、隐性数对`）/删填清单/逐条 why；未命中 / 不在所选（`elsewhere`，提示盘面其它位置找到哪些）只解释不改盘、不记时间轴；`inert` 成立但无可删/可填只提示。③ **地址链路条**：chips（当前高亮）+ 上一题/下一题 + 输入框（`Nx36/Nx34/Nx25`）载入 + `?addresses=` URL 同步；选关/随机仍可用。④ **计时器**（正式页与 `/v2/` 都有，棋盘上方 `.board-bar`）：每题累计用时 `mm:ss` 自动开始；「暂停/继续」暂停期间不计时、继续接着累计；暂停态刷新保持（`sudoku-board-web:timer-paused:v1`）；每题用时按题保存（`sudoku-board-web:timer:v1`，换题/刷新不丢），选关卡片显示 `· 用时 mm:ss`。⑤ 测试：`testdev` 重写为 `/v2/` **29 断言**（正式页原样、`/test/` 404、`/v2/` 顶栏/9 页签/18 工具/单屏不溢出、整盘 数对、候选多选+Nx36 三剑鱼删 r9c4:4+撤销、不在所选不改盘、计时暂停/继续/刷新/卡片用时、链路深链/下一题/上一题/chip/输入框/URL、手机 390 无溢出）；`test-chain`/`host.test` 改 `/v2/`；`ui-check --classic` 83/83；全量 **31 loops / 537 checks / 0 failed**；plugin 12 套件、web `npm test` 全过；证据 `artifacts/r18-v2/`（Before=线上 R17 `eb486dc5` 无计时器+旧 `/test/` / After=R18 `/v2/`+计时器）。**线上验证**：PR #46 合并 `4093866ffb2ab965877d37186981eead7ab30677`；deploy run `52276794015` 成功；线上 `version.json` = `4093866ffb2ab965877d37186981eead7ab30677`（2026-12-28 约 18:41 上线（live version `4093866ffb2a`））。线上 `--only testdev,quickkeys`：**48 checks / 0 failed**（quickkeys 19、testdev 29，`artifacts/tool-loop/live-r18-loops.json`）；线上 `probe-r18`（`/` 计时器 + `/v2/` 工具/链路/三剑鱼/下一题）复测见 `artifacts/r18-v2/live-after/`。

**信息行快捷键重排（Z 撤销 / X 双值 / C 自动1 / V 多选 / B 重做；XY 高亮改 Y）+ 删候选不再取消选中 + 双色颜色对选中蓝高亮 + 链/候选色点空白=选中该格（续十七，2026-12-28 晚 17:14–17:39 UTC 用户反馈）**：用户 17:14「撤销、双值、自动1、多选、重做，这几个快捷键 z x c v b」+ 17:17「删除候选数，不要触发当前选中格子的 unfocus」+ 17:35「“双色”工具，我选其他颜色对没有触发蓝色高亮呢？要用了这个颜色，才会高亮一下…选中和没选中的UI永远做不对」+ 17:37「“链”这个工具也有问题，我点候选框空白的地方，“高亮”的数字直接没了」+「我点空白处，应该是选中该格子才对」+ 17:39「“链”这个点空白取消“高亮”的bug是怎么引入的呢？」。**改**：① 快捷键（`87-board-card.js` keyHandler + `75-render-ui.js`）：信息行 5 个快捷操作按用户指定重排——**Z 撤销（不变）/ X 双值（原 B）/ C 自动1（原 N）/ V 多选（新增）/ B 重做（新增）**；5 个按钮都带 `data-sb-quick-key` 角标 + `aria-keyshortcuts`（多选 V、重做 B 新增角标/快捷键，样式同其它按钮）；提示行改为 `Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做`；**XY 高亮从 X 让位到 Y**（高亮页签内 `Y` 开关 XY；X 现在任何工具下都 = 双值）；旧 `N` 不再开自动1、`B` 不再是双值；`B` 重做仍单击一次 = 时间轴末尾追加「重启」并回题目最初（题目最初按 B 无操作）。帮助弹窗 / 宿主提示 / README / SKILL 同步。② 删候选不 unfocus（`87-board-card.js`：删掉原 `syncSelectionAfterEditorChange` 的「失去高亮候选 → 移出选区」规则）：单格删、点候选按钮删、多选批删、清空、只删 ON、自动1 侧效应（填同数字自动清候选）、撤销/回看……删掉高亮候选后**选中格仍选中**（选中蓝底 + 选中框 + 工具条不收），不再自动取消选中；高亮底只渲染在**未选中的同数字候选格**（`hlTintList` 按当前候选重算），候选删掉后自然退场，其它仍含该数字的格保持高亮；选区只由显式选择 / Escape / 高亮切换（多选时）/ 重做改变。③ 双色颜色对选中态（`web/styles.css` + `75-render-ui.js`）：网页 `styles.css` 的「选项白底 `!important`」把客户端内联的选中背景盖掉了，而亮点规则绑的是 `aria-pressed`（= 已设起点/网显示中）→ 「选中」不亮、「用了这个颜色」才亮；现在拆开状态：**选中（`data-sb-two-active=true`）= 浅蓝底+蓝字**（与其它工具选项/快捷按钮同套蓝，未设起点也立即亮）；**显示中但未选中（`aria-pressed=true` 且非选中）= 白底+蓝边+蓝字**（次级状态）；hover 不再把选中态洗白；DSH 卡片/侧栏选中=实心蓝（原样）、显示中未选中=蓝边+蓝字（新增）。④ 链/候选色点空白（`87-board-card.js`）：删掉原「`glyphTool && 高亮激活` 时点空取消高亮+清选区」分支与棋盘边距取消分支（12-27 白天 PR #28 引入；双色续六/续十四已改、链/候选色遗留），三个字符工具统一为**点格子空白=正常选中该格（蓝）、高亮 sticky；点棋盘空白边距保持高亮+选区；点已填格照旧切/关高亮；只有点候选数字才做工具动作**；反馈文案改为「已高亮数字 N（再点该格取消；可点候选数字，点空不取消高亮）」/「链：点候选数字连链……点格子空白只是选中该格、不清高亮」。⑤ 测试：`candhl` 重写为 21 断言（单格/多选/清空/只删/自动1 侧效应：删高亮候选后选区保留、高亮底退场、撤销恢复候选+高亮底+选区仍在）；新增 `quickkeys` 19 断言（5 按钮角标/aria/文字、提示行、Z 撤销、X 双值、Y XY、C 自动1、V 多选、B 重做、旧 N/B 失效）；`toolkeys` 7；`two` 10→13 断言（进入双色即见选中蓝、点未设起点的颜色对立即蓝、选中 vs 显示中不混）；`hlsw` 115 断言改写（链/候选色点空=选中该格+高亮保持、棋盘边距保持）；全量 **31 loops / 538 checks / 0 failed**；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）；plugin/web 测试全过；证据 `artifacts/r17-shortcuts/`（`before-after.png` + `pair-blank-before-after.png` + `pair-blank/` 原始数据）。 **线上验证**：PR #45 合并 `eb486dc5eadaa228da6a2fefceef46a8467db6be`；deploy run `52271581836` 成功；线上 `version.json` = `eb486dc5eadaa228da6a2fefceef46a8467db6be`（2026-12-28 18:08 UTC+8 左右上线）。线上 `--only quickkeys,candhl,toolkeys,two,hlsw`：**175 checks / 0 failed**（candhl 21、two 13、toolkeys 7、quickkeys 19、hlsw 115，`artifacts/tool-loop/live-r17-loops.json`）；线上 `probe-r17` / `probe-r17b` 复测见 `artifacts/r17-shortcuts/live-after/`、`pair-blank/live-after/`。


**（历史，已由续九修正）双值格「三种状态 → 两种状态」（2026-12-27 晚（续八），约 19:44 UTC）**：用户「你确定都修了吗？比如说双值这个格的那个三种状态应该就两种啊，现在还是三种状态」。续八当时把候选格/双值格的浅蓝高亮背景去掉（`hlTintList` 只收值格、`cellTinted` 不再随数字高亮），21:16 用户明确否定（「背景…现在没了」）→ 候选格浅蓝背景在续九恢复；续八中保留的有效部分：选中的格不叠高亮底色（`highlightTints` fill=none）与候选小方片按选中态处理（续九扩展为 `selected` 时不加 shade）。历史证据见 `artifacts/bilocal-two-states/`（README 已标注被续九修正）。


**线上验证（续十，PR #38）**：（2026-12-27 深夜（续十），PR #38 合并 `cae13edf`；其后 `fa485f3d`（硬核第二弹）合入 main 含本次改动 → deploy run `52133983826` 成功 → gh-pages `96a58f1e`；线上 `meta sb-version` / `version.json` = `fa485f3d6ba9`）：① 线上 `probe-round10.mjs`（同 Nx25 流程 + 真实鼠标；`artifacts/quick-two-states/live-after/`）：快捷行静止——`双值`/`多选` 选中 bg `rgb(247, 246, 242)` / fg `rgb(27, 70, 181)`（旧 `237,242,255`）；未选 `自动1` bg `rgb(247, 246, 242)` / fg `rgb(27, 35, 48)`；`重做` bg `rgb(247, 246, 242)`（同底）；hover 选中 `多选`：bg `rgb(247, 246, 242)` / fg `rgb(27, 70, 181)`（与静止一致，只描边 `rgba(27, 35, 48, 0.2)`）；窄屏 390：bg `rgb(255, 255, 255)`、选中 fg `rgb(27, 70, 181)`；删 7 后 r1c1：选区 []、`plain`（旧：选区 ['r1c1']、selected 蓝）；多选批删后选区 []、多选按钮仍 true。② 线上 `--only candhl,quick2,a1hl`：**`candhl` **17 checks / 0 failed**、`quick2` **11 checks / 0 failed**、`a1hl` **8 checks / 0 failed****（36 checks / 0 failed，`artifacts/tool-loop/live-v38-targets-report.json`）。；自动1 不切高亮部分：（同一 PR #38 / 同一线上构建 `fa485f3d6ba9`；含 `fa485f3d`）：线上 `probe-auto1hl.mjs`（`artifacts/auto1-highlight/live-after/`）：A 删候选 2 → 自动1 填 r2c6=3：`hlDigits` = ['7']（旧 3）、hlV = r1c1,r2c5,r3c8,r4c6,r5c2,r6c9,r7c7,r8c3,r9c4（9 个 7）；B 选 r3c4 开自动1 填 r3c4=6：`hlDigits` = ['7']（旧 6）、hlV = r3c8,r4c6,r5c2,r6c9,r7c7,r8c3,r9c4（9 个 7）；线上 `--only a1hl` 见上（`a1hl` **8 checks / 0 failed**）。


> **网页版（GitHub Pages）**：<https://penglingwei.github.io/sudoku-board-dsh/> — 右侧栏数独编辑器独立成静态页（同一套 `client.js` `BoardCard`）：完整标注工具条 + 统一时间轴，内置 40 道高难题（原 10 道：宗师③–⑤、地狱①–⑤、炼狱①–②；+ 10 道「奇趣」精选 Nx36–Nx45，每题一个看家技巧；+ 10 道「硬核」Nx46–Nx55，按默认 全标+双值+自动1 开局验收：自动落子后 25–31 已知、8–15 步硬招、0 步基础染色；+ 10 道「硬核第二弹」Nx56–Nx65，同低开局口径：自动1 后 25–31 已知、8–12 步硬招、6–9 类、1–3 条 XY链），支持粘贴 sudoku.coach 题面（`Ctrl+C` 压缩文本 / `Ctrl+X` 81 位 / 9 行网格）与直接 `Ctrl+V` 载入；进度存浏览器本地。**2026-12-24 视图重设计（v3 居中工作台）**：桌面单屏不滚动——顶栏一行（品牌 + 关卡触发按钮 + 操作），下方居中两件套：左侧正方形棋盘舞台（只放棋盘、四边等距居中，去掉厚重标题块）+ 右侧内容高度工具卡片（页签优先 → 3×3 九宫格 → 状态/快捷动作 → 提示 → 时间轴 footer，与棋盘同一水平中线）；**关卡卡片选择器**：点顶栏关卡按钮弹出多行多列卡片列表（按难度筛选、数量动态、选中态、自定义题卡片、随机一题；题目增多自动换行 + 弹窗内滚动），不再用原生 `<select>`；**做过标注**：有本地编辑进度的题在卡片上标 `做过` + `已填 N/81`（含候选数）+ 底部进度条，支持 `做过 N` 筛选，进度缓存于 `localStorage['sudoku-board-web:progress:v1']`（重做/撤销回初始自动移除）；真实深色模式、移动端单列滚动（工具条采用与 DSH 右侧栏小号一致的紧凑布局：选项 5/6/2 列 × 2 行 40px、固定 86px 区域，页签单行 26px，状态+快捷动作同行 26px，提示单行省略；工具卡 462→191px，390×844 页面 1213→942px，桌面仍保留页签优先 + 3×3 九宫格）；**双色 4 组色弱友好预设（2026-12-25；**续二十 20:52–20:59 用户重调**）：夜航蓝/亮黄（不变）、深绿/亮绿、紫/亮粉、中国红/晴空蓝（晴空蓝不再近白）；统一 **A 深底白字 / B 浅底深字**（去色后对比仍 5.1–8.1:1，色弱模拟 ΔE 53–134），亮黄只做 B、中国红做 A；`T`+1–4 选色对，旧 `twoNets` 起点自动迁移。**导出盘面**：右上角「导出盘面」生成与 DSH snapshot 同结构的自包含 JSON（含 `history` 有效路径、`timeline` 全部节点与灰色未来分支、可选每步完整状态），复制后直接发到对话即可分析校验。**导出记录 / 导出状态（2026-12-26 晚）**：用户反馈 issue 方式不行后已撤掉「发记录/发状态 Issue」，顶栏改为「导出记录」+「导出状态」两个纯本地导出按钮（不跳 GitHub、不用登录/网络）：导出记录＝原导出盘面（自包含 JSON：盘面/标注/时间轴/历史，复制给助手或下载 .json/.md 可读记录）；导出状态＝当前盘面 + 候选 + 标注 + 完整状态 JSON + 一句「想请教」（求分析/提示，优先简单技巧/可能漏看的技巧，不直接给答案），复制给助手或下载 .md/.json。详见 [web/README.md](web/README.md)「导出记录 / 导出状态」节。**图标「没生效」修复**：补 180/167/152/120 多尺寸 apple-touch-icon（iPad 选 152/167）+ 换新 URL/`?v=2` 破缓存 + 站点根回退；旧主屏快捷方式需删除后重加。**触屏轻点切高亮修复（2026-12-26 晚，Phase 0.1）**：用户反馈「触屏越改越差了呢，我要点好几下数字才能切换高亮」——Phase 0 把 >6px 手指 / >5px 笔的漂移当拖动/滚动并抑制 click、500ms 长按不切高亮，导致轻点带点漂移或慢点时不切高亮；现触摸 14px / 笔 12px 内仍算轻点（松手合成 tap：选中 + 切高亮），长按未拖动=慢轻点也切高亮（长按拖动仍只加选、不切）；填数/候选页只选给定格时数字键回退为高亮（不再全禁用）。详见 [web/README.md](web/README.md) 触控节与 `docs/touch-stylus-interaction.md` §13。**产品实测 QA + 11 项修复（2026-12-27 凌晨）**：用户「安排一个产品测试，继续测各种产品 UI 交互的问题（是模拟真人测试，不要假测试）」→ 两个独立 QA 子代理（桌面 / 手机·触控·深色）用真实 Chrome + 真实鼠标/键盘/触摸事件探索，发现桌面 P0 0 / P1 4 / P2 5、手机 P0 1 / P1 1 / P2 5 → 修复：**P0 手机横屏棋盘塌缩（844×390 22×22 → 294×294 左棋盘右工具两栏）**、**P1 更新提示盖快捷行/按钮过小 → ≤959px 单行紧凑条 + 44px 按钮 + 弹窗时隐藏**、弹窗 inert/焦点/Esc 保选区、给定格键盘 1–9 回退高亮、导出状态文本框可编辑、导入错误墙封顶、回看截断反馈替换、高亮备注、弹层 44px 触控目标、帮助/导出弹窗短视口固定操作区、320 顶栏短标签；新增工具闭环第 19 条 `qa`（19 checks）→ **19/19 loops / 212 checks**；报告 `artifacts/product-test/qa-report.md`、Before/After `artifacts/qa-fixes/qa-fixes-{1,2}.png`。详见 [web/README.md](web/README.md)「产品实测 QA 与修复」节。**版本检测 + 「新版本已就绪」刷新通知（2026-12-26 晚 23:40）**：用户「加上版本检测，如果 github pages 有更新，页面弹出刷新通知（设计好看点）」→ 构建把版本号写进 `<meta sb-version>` + `version.json`（CI 用 git sha）；页面打开 2.5s / 每 45s / 切回前台/聚焦/联网拉 `version.json`（no-store），版本不同 → 右下角（手机底部通栏）弹「新版本已就绪」卡片（同款蓝白九宫标 + 蓝色 ✦ 角标 + NEW 胶囊 + 蓝色渐变「立即刷新 ↻」+ 幽灵「稍后」；深色主题/减少动效适配）；「稍后」本标签记住该版本，更新版本再提醒；「立即刷新」带 `?v=<新版本>` 重载且 `app.js?v=`/`styles.css?v=` 同步换 URL 不吃旧缓存，进度自动保留；失败静默。新增 `web/src/update-notice.js` + 单测 + 工具闭环第 18 条 `update`（18/18 loops / 193 checks）；证据 `artifacts/update-notice/before-after.png`。详见 [web/README.md](web/README.md)「版本检测与刷新通知」节。**App 图标 v5「蓝白九宫 / Paper Grid」（2026-12-26 晚 23:42）**：用户「图标和整体风格太不搭了」（v4 绿色吉祥物被否）→ 回到 App 自己的蓝白纸墨语言：蓝色渐变瓦片 + 3×3 白色圆角九宫格 + 墨色数字 4 9 2 / 7 · 1 / 8 3 6 + 中心蓝格 5（高亮格），无卡通/无文字标；主屏图标、网页左上角品牌标、favicon、DSH 图标统一同一幅「蓝白九宫」；备选方向（白纸蓝心/墨蓝奶油/白纸浅格）见 `artifacts/icon/icon-v5-before-after.png` 底部；图标换 `-v6` 文件名 + `?v=6` 破缓存。详见 [web/README.md](web/README.md) App 图标节。**App 图标 v4「数独小方块 / Sudoku Buddy」（2026-12-26 晚 23:16）**：用户「图标不是颜色的问题，整个推倒重新设计，另外和网页左上角图标统一」「参考“多邻国”和网上其他数独app吧」→ 推倒重做：Duolingo 风吉祥物——奶白 3×3 数独格角色（中心格大眼+腮红+微笑、周围彩色圆体数字 4 9 2 / 7 · 1 / 8 3 6、挥手+橙脚）在亮绿底上；**主屏图标 / 网页左上角品牌标 / favicon / DSH 图标统一为同一幅图**（左上角原蓝底「数」瓦片换成同一吉祥物标）；图标换 `-v5` 文件名 + `?v=5` 破缓存；备选底色（数独蓝/阳光黄/珊瑚橙）见 `artifacts/icon/icon-v4-before-after.png` 底部，点名可秒切。详见 [web/README.md](web/README.md) App 图标节。**工具操作「闭环检测」（2026-12-26 晚 22:21；后扩到 20 条）**：用户说「就是操作呢，各种工具操作你尽量做一些闭环的检测」→ 新增 `web/scripts/tool-loop-check.mjs`（`npm run check:tools`，进部署 CI）：真实鼠标/键盘驱动 20 条闭环（填数/候选/自动1/着色/高亮/链/候选色/双值/双色/ALS/多选/时间轴/重做/导出/导入/链分组/选关/版本检测刷新通知/产品实测回归/**高亮切换矩阵**），每条都验「操作 → DOM → 导出状态 → 导出记录 → 撤销 → 回看/前进 → 刷新 → 重做」；本地 20/20 loops / 307 checks / 0 failed；另加每日线上监测 `live-monitor.yml`（`hlsw,qa,update`）。详见 [web/README.md](web/README.md)「工具操作闭环检测」节。**App 图标 v3（2026-12-26 晚 22:21）**：用户说「图标还是不是很好看」→ 从 v2 米白墨绿换成「海蓝 · 数独竖排」：亮蓝渐变底 + 柔光 + 淡 3×3 九宫格 + 白色粗体「数」「独」上下竖排、同字号（60px 主屏更像 App 图标，与 App 内蓝色一致）；favicon 蓝底白「数」；图标换 `-v4` 文件名 + `?v=4` 破缓存；备选方向（米白墨绿+细格 / 墨绿底 / 深蓝金）在 `artifacts/icon/icon-v3-before-after.png` 底部，用户点名可秒切。源码与设计/构建说明见 [web/README.md](web/README.md) App 图标节。仓库已按用户要求于 2026-12-24 改为 Public。

对象：<https://sudoku.coach/zh-cn/s/MaEw>（作者 Kaylee，难度 5/10，混沌数独）。
本仓库同时交付两条线：

1. **逻辑线**：规则机器 + 单步推演 + 独立审计三角色；规则形式化、40 个外圈提示核对、区域划分/唯一性；8 步初始推演全部独立审计通过（state v9）。
2. **交互线**：一个可加载的 skill `sudoku-coach` + 4 个核心命令（`F` 填数、`C` 填候选、`K` 画格子颜色、`B` 画边界），把整盘落盘/着色/画 55 条区域边界压成几行命令；已在真实页面完整跑通。

演示效果：![MaEw final board](artifacts/MaEw-final.png)（`artifacts/MaEw-final.png`）

---

## 0. 一句话结论

- **网站只校验拉丁方阵**（行/列 1–9；无 3×3 宫）。本题盘面**没有任何预填数**；外圈 40 个数字是 `cosmeticText` 装饰文本，网站不校验区域、不校验和值。真正的规则（9 个 4-连通 9 格区域各含 1–9 + 外圈和值）要解题者自己推、自己画。
- 外圈主提示 = 从边缘相邻格到**第一道区域边界**的连续格之和；4 个第二提示 = 到**第二道边界**的累计和（=第一段+第二段），不是只算第二段。
- 在「固定 API 解 + 区域连通」下，区域划分唯一（A–I）；若**不要求连通**，区域划分不唯一，所以连通性是关键约定（题目文字只说 "irregular 9 celled regions"，未显式写 connected）。
- 初始状态即可严格推出的第一步：left r7 主提示 = 1 ⇒ `r7c1=1` 且 `r7c1|r7c2` 是区域边界（step-001，auditor 独立 accept）。
- 到收尾时：**step-001..008 全部经 logic-auditor 独立 accept 并由规则机 apply**（state v9）：3 个确定数字、14 条已证边界、9 个同区组、G 完整区域、G 内 8 格 32 项候选删除 + 8 格工作候选；每步都有局部证明（step-005 显式声明连通性），不拿答案当前提。
- 4 个核心命令 + 网格/区域图写法：整盘填解、81 格着色、55 条区域边界各 1 条命令；完整演示约 280 字符命令。页面细节（cookie/开始/多面板/toggle/双击/拖拽）全部封装在脚本里。

> 两线已打通：accepted step 的 `ui_ops`（`F/C/K/B`）与 skill 命令同语法；已把 step-001..008 的 `ui_ops` 依次在真实页面执行并读回校验（`artifacts/MaEw-accepted-steps.png`）。

---

## 1. 逻辑线

### 1.1 规则形式化

| 项 | 规则 | 网站是否强制 |
|---|---|---|
| 拉丁方阵 | 每行、每列 1–9 各一次；**无 3×3 宫**（`regions: []`） | ✅ 强制（基础规则只显示「拉丁方阵」；无预填数） |
| 区域 | 9 个区域，每区 9 格，每区 1–9 各一次；区域布局未知；标准约定 4-连通 | ❌ 不编码/不校验（`regions` 为空） |
| 外圈主提示 | 从边缘相邻格沿行/列向内，到第一道区域边界的连续格和（含起点，不含边界后） | ❌ 仅 `cosmeticText` 绘制，不校验 |
| 第二提示（仅 4 个） | 从同一相邻格累计到第二道边界的和（第一段+第二段） | ❌ 同上 |

- 外圈提示数组：top `[20,19,3,8,7,11,12,13,20]`（第二 c6=28）；right `[12,17,8,5,9,14,11,19,16]`（第二 r7=16）；bottom `[10,9,26,17,11,17,25,11,9]`（第二 c1=25）；left `[11,23,11,14,9,10,1,13,14]`（第二 r6=17）。
- 第二提示语义排他核对：top c6=28=11+16（只算第二段 17≠28，多含一格 34≠28）；其余 3 个同理。
- 关键引理（step-002）：首段在同一行/列，数字互异 ⇒ k 格最大和 9/17/24/30；故主提示 >9 ⇒ 首段≥2 格；>17 ⇒ ≥3；>24 ⇒ ≥4。这给出不依赖答案的初始强推进入口。

### 1.2 区域与解（固定 API 解时）

区域唯一划分（A–I）：

```
A A B B B B C C C
A A A A A B C C C
A A D D B B C E C
D D D B B F E E C
D F F F F F G E E
D D H F F F G E E
D H H I I I G E E
H H H I I I G G G
H H H I I I G G G
```

解：

```
563874291
891235746
746592318
374619825
925487163
287361459
138926574
652148937
419753682
```

40 个提示逐条核对（首段长/数字和、第二提示到第二边界长度）见 `.agents/skills/sudoku-coach/references/MaEw-rules.md`。已知解仅作 oracle/sanity check，逻辑推演不得以它为前提；规则机默认模式不读它，`--oracle` 独立输出。

### 1.3 唯一性现状

- **oracle 层（固定已知解）**：固定解 + 连通时区域划分唯一（`analysis/solve_regions.py`；auditor 独立 Z3/精确覆盖复核；`rule_engine --deep` base_unique=true）；固定给定划分时数字解唯一（`auditor/fixed_region_digits.py`）；去掉连通时至少 5 个不同划分（`solver/audits/no_connectivity_counterexamples.json`）⇒ 连通性是关键前提。**这一层不能当作初始推演前提。**
- **初始状态层（不用答案，auditor `audit_full.py` 独立全模型 + rule_engine v1/v2 `--deep`）**：拉丁 + 9 个 4-连通区域 + 40 提示下，**整题解唯一** `(X,R) = (已知解, 给定划分)`；去掉连通则不唯一：存在另一组成立解，22 格数字不同（`solver/audits/no_connectivity_alt_solution.json`）。连通性约定与反例已在 `solver/reports/audit.md` 披露。

### 1.4 三角色与已接受推演

| 角色 | 文件 | 职责 |
|---|---|---|
| **rule-engine**（规则机器） | `solver/rule_engine.py`、`solver/state.json`、`solver/reports/rule-engine.md` | `init` / `validate-state` / `check <step>` / `apply`；默认局部证明→Z3 fallback，`--deep` 完整模型，`--oracle` 只做已知解对照；校验 40 提示/区域/同区/边界/候选/UI ops |
| **deduction-agent**（逻辑推演） | `solver/steps/step-NNN.json`、`solver/reports/deduction.md` | 一次一步；claims（digit/same_region/different_region/border/candidate_elim/candidate_mark）+ reasoning + ui_ops；不用答案作前提 |
| **logic-auditor**（逻辑校验） | `solver/audits/step-NNN.json`、`solver/reports/audit.md` | 独立证明/反例；判 entailed/valid、advances、是否循环/偷用答案；审规则机实现 |

**全部 8 步均已 `auditor verdict=accept` + rule-engine `apply`（state v9 / accepted=[1..8]）**：

| step | 结论 | ui_ops（已落页面） | 依赖/备注 |
|---|---|---|---|
| 001 | `r7c1=1`；`border r7c1\|r7c2` | `F r7c1=1`；`B r7c1\|r7c2` | left r7=1 ⇒ 首段单格 1。无连通/无答案。 |
| 002 | 9 组同区：A(7)=blue、C(5)=magenta、C2(2)=purple、B2(2)=green、E1(2)=grey、E2(2)=lime、G(8)=orange、L1(4)=yellow、I1(4)=red | `K <color>=<9 组>` | 首段互异上界引理（>9⇒≥2 格、>17⇒≥3、>24⇒≥4）。另 5 组 D1/D2/I2a/I2b/I2c 同理由引理成立，但 9 色已满，本步不写 claims/不着色（≠异区）。 |
| 003 | `r1c3=3`；`border r1c2\|r1c3`、`border r1c3\|r2c3` | `F r1c3=3`；`B r1c2\|r1c3 r1c3\|r2c3` | 反证 r1c3∈A + A 组 7 格/区域和 45/首段边界。无连通/无答案。 |
| 004 | A 扩为 8 格（+`r2c4`）同区 | `K blue=r2c4,r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2` | 反证 r2c4∉A；A 满 9 格（+r3c3,r3c4? 见 step reasoning）。无连通/无答案。 |
| 005 | G 完整 9 格区域：`r5c7,r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9` | `K orange=r5c7,...` | **显式使用连通性**（第 9 格必须 4-邻接 G0）+ 提示和方程。state `regions.orange`。 |
| 006 | G 的 11 条外边界（总边界 3→14） | 一条 `B r4c7\|r5c7 r5c6\|r5c7 ... r9c6\|r9c7` | 完整区域直接推出；rule-engine `local-region` entailed，无需 Z3。 |
| 007 | `r7c7=5` | `F r7c7=5` | 右 r7 主 11（E2 首段 2 格）+ 第二 16（G 内 r7c7 单格第二段）⇒ 16−11=5。 |
| 008 | 8 条 `candidate_elim`（32 格-数字）+ 8 条 `candidate_mark`（UI 工作候选） | `C r5c7=1234 r6c7=1234 r8c7=6789 r9c7=6789 r8c9=123678 r9c9=123678 r8c8=234789 r9c8=234789` | G 内 4 配对和 5/9/11/15 ⇒ 仅 3 种配对；candidate_elim 由 Z3 entailed；C/mark 是 UI-only，不宣称必然。 |

> 颜色限制说明：页面只有 9 个有效区域色（+白）。为避免「同色 = 同区」被误读，step-002 没给全部 14 组着色，而是 9 组 ≤9 色、其余仅逻辑说明。若需要全 14 组 claims，可放宽 rule-engine 的 ui_ops coverage（当前要求每条 same_region 有 K 覆盖；见 `solver/reports/rule-engine.md`）。
>
> 后续可继续（尚未落盘，deduction 已探针 entailed、留作报告）：A 完整 9 格 + `r1c4=8`/`r1c5=7` 等；B/C/D/E/F/H/I 各区域等。

---

## 2. 交互线：skill 与命令

### 2.1 Skill 位置

- `.agents/skills/sudoku-coach/SKILL.md`（已进入本会话 skill 目录，可用 `skill` 工具加载）
- 脚本：`.agents/skills/sudoku-coach/scripts/sudoku.mjs`
- 参考：`references/interaction.md`（实现/状态/坑）、`references/static-analysis.md`（源码级静态逆向）、`references/MaEw-rules.md`（规则/区域/提示核对）
- 示例：`examples/MaEw.commands`、`examples/MaEw.sh`
- 产物：`artifacts/MaEw-final.png`、`artifacts/MaEw-state.json`

### 2.2 四个核心命令 + 三个辅助

```bash
S=.agents/skills/sudoku-coach/scripts/sudoku.mjs
node $S I            # 初始化/接管页面：cookie、欢迎、开始、切多面板；幂等
node $S R            # 读盘：D 9行 / C 候选 / K 颜色 / B 边界数
node $S F r7c1=1     # 填数（也支持整盘 grid）
node $S C r1c1=129   # 填候选（exact set；空=清除）
node $S K blue=r1c1  # 格子颜色（exact 单色；A..I 区域色别名）
node $S B r7c1|r7c2  # 画边界（两相邻格的公共边）
node $S X            # 清盘（出数/候选/颜色/线）
```

- 单字母 = 全称：`F=fill`、`C=cand`、`K=color`、`B=border`、`I=init`、`R=read`、`X=clear`。
- 格坐标：`r1c1`..`r9c9` 或短写 `a1`..`i9`（`a`=第 1 列，`1`=第 1 行；`a1`=左上格）。
- `F` 还支持整盘 grid：`F 563874291/891235746/...`（`.`/`0` 空）。
- `K` 还支持区域图：`K AABBBBCCC/...`（`A..I` 映射到 9 色，`.`/`0` 清；整盘 exact）。
- `B` 还支持区域图：`B AABBBBCCC/...`（自动算所有内部异区边，exact replace；MaEw=55 条）；`B clear` 清全部线。显式边为增量/幂等。
- 所有命令 set 语义：先读状态，只对需变化的格/边动作；重跑安全。

### 2.3 Token 简化（实测字符数）

| 任务 | 传统逐格写法 | 本命令 | 字符数 |
|---|---|---|---|
| 整盘 81 格填解 | 81 × `rXcY=d` ≈ 650 字符 | `F 563.../891.../...` | ~91 |
| 整盘 81 格区域着色 | 81 × 赋值或 9 组 cells ≈ 500+ | `K AAB.../...` | ~91 |
| 55 条区域内部边界 | 55 × `rXcY\|rXcY` ≈ 660 字符 | `B AAB.../...` | ~91 |
| 完整演示 | 数百次 UI 操作/长脚本 | `I`+`X`+`F`+`K`+`B`+`R` | **~280 字符** |
| 单步：r7c1=1 + 边界 | 选格/面板/拖拽说明 | `F r7c1=1` + `B r7c1\|r7c2` | 8 + 11 |

整盘演示（真实页面已跑通，输出见 `artifacts/`）：

```bash
node $S I
node $S X
node $S F 563874291/891235746/746592318/374619825/925487163/287361459/138926574/652148937/419753682
node $S K AABBBBCCC/AAAAABCCC/AADDBBCEC/DDDBBFEEC/DFFFFFGEE/DDHFFFGEE/DHHIIIGEE/HHHIIIGGG/HHHIIIGGG
node $S B AABBBBCCC/AAAAABCCC/AADDBBCEC/DDDBBFEEC/DFFFFFGEE/DDHFFFGEE/DHHIIIGEE/HHHIIIGGG/HHHIIIGGG
node $S R
# 输出：ok fill 81 / ok color 81 cells / ok border 55 edges / D 9行解、C:-、K: 81 cells（9色各9）、B: 55
```

### 2.4 交互实现要点（详见 references/interaction.md）

- 盘面是 SVG；状态在 `window.jX3`（`jX3.jXs.jX4.jX4p`：cells / candidates `jX4z` / user colors `jX63` / lines `jXu4`）。坐标 = `.jX3r5` rect + `jX8c` + `jXkh`，每次命令实时读。
- 选格必须真实鼠标事件；Shift+单击多选；面板按钮用 DOM click。快捷方式：
  - `F` = 选格 → 点 `#jX14q` 对应数字（不用键盘数字路由，避开 `jXze` 歧义）；
  - `C` = 选格 → 点 `#jX11o` 数字（exact set：按当前差集删/加；有出数报错）；
  - `K` = 选格 → 清色按钮（索引 11）→ 目标色块；精确单色；
  - `B` = 点 `#jX2sb` 第 2 个工具（lineCorners）→ 每段真实拖拽 → Escape；map 形式先「清空所有线」再画；同色 toggle 已用状态差分规避。
- `multiPadLayout` 默认 false：必须菜单「切换到更多面板布局」；点「更多控制面板」只改 expandedControlGroups，不显示面板（已踩坑）。
- `X` 走菜单「清空所有单元格」：清出数/候选/颜色/线，可撤销；不是重置计时/历史。
- 颜色清色按钮（索引 11）有 <300ms 双击 → 清全盘颜色的坑：脚本只在选中格确有旧色时清色，且两次清色至少间隔 360ms；同格 300ms 内重击也做了 guard。
- 网站不校验区域/提示：填完拉丁方阵/页面无报错≠规则通过；用逻辑线/审计校验。
- 页面版本依赖：用 `jX3` 状态与 `#jX14q/#jX11o/#jX1cz/#jX2sb` 等 id；站点大改版可能失效，脚本会 `ERR:` 报错；`references/static-analysis.md` 记录源码依据。

### 2.5 聊天可编辑卡片 + 三类 tag 快照 `sudoku-board`（DSH Web 插件）

带标注的盘面不必以 PNG 或图片链接出现在回复里：`dsh/plugins/sudoku-board/` 把 `sudoku-board` Markdown 围栏里的紧凑 JSON 画成聊天里的原生盘面卡片；现在卡片**可直接在聊天里编辑**（填数 / 候选 / 颜色 / 边界），并可以把改后的盘面存成 Host 快照、插入三类 tag（记录 / 分析 / 提示）。消息正文仍是普通文本围栏；Client 半注册 `conversation.chat.markdown.fence`，Host 半提供快照存储、`sudoku_board` 工具与系统提示。

**界面设计（保持简约）**
- 静息态：`标题/副标题` → `元信息行`（`编号` + 可选 `已改` / `@tag` + `记录` `分析` `提示`；**状态摘要那行字已取消**，`summary` 仍保留在快照/Host/工具返回里）→ `盘面`；**没有常驻工具栏、弹窗、图例、notes**。
- 工具栏只在 **focus / hover（或编辑态激活）** 时出现（桌面移入或 Tab 聚焦；手机点盘面/格子）；普通空格单选失焦即收起、选中一起消失，**多选/高亮激活时失焦或点外部仍保持（工具条 sticky，见「高亮/多选抗失焦」）**。工具栏显示在**盘面下方**（不遮挡、不跳盘面），顺序：**上排是选项键（数字 1–9 / 候选 1–9 + 全标 + 清空 + 只删 / 高亮 1–9·XY / 颜色九色 / 候选色九色 + 双值 + 双色 / 链 强链·弱链·自动 / 上下左右边界），下排是功能页签**（`填数/候选/颜色/高亮/链/候选色`，经典盘为 `填数/候选/着色/高亮/链/候选色`；混沌还含 `边界`）+ 选中格信息 + `多选` + `重做`。**默认工具是「候选」**，点空格后直接按上排 1–9 开关候选；候选模式下对已有数字的格点 `清空` 或按 `Backspace/Delete/0` 可直接删除该填数，点候选数字则把填数转成该候选；未选格时按键可见但点击无副作用；**候选页签的 `全标` 按钮**（`candidate:fillAll`，在 1–9 与 清空 之间）不依赖选格：按当前填数给每个空格填上全部合法候选（经典排除同行/列/宫已填数字；混沌排除行/列/同色区组），覆盖原有候选标记、剪掉失效候选色/链，记为一个时间轴节点 `全标候选`（可共享撤销；开着自动1时会并入该任务）。快捷键 `Q/W/E/(R)/H/L/K` 切工具。
- 单格选择：点格即选中（蓝框）；填数 1–9 / 清除；候选 1–9 开关 / 全标（全填合法候选）/ 清空 / **只删**（开关：开启后 1–9 只删已有候选、绝不新增；清空只清候选；已填格不转换；全标仍可补全；未选格时数字仍是高亮；localStorage 记住）；**删掉当前高亮数字的候选后，该格自动取消选中（蓝底退场；仍含高亮数字、删非高亮数字、高亮关闭时保持选区——续十；自动1/自动清候选等侧效应同样退场——续十二 补）**；颜色**始终九色** `blue/magenta/green/orange/yellow/red/purple/grey/lime` + `无色`（复用卡片 palette/fills 标签，自定义色作为第 10 个附加；不含白色）；边界选格后按 `上/右/下/左` 切换与邻格的边。填数清该格候选，并**自动清理同行/同列/同宫（混沌为行/列/同色区）中该数字的候选**；`new` 格编辑后转普通数字。
- **最新盘面自动置顶 + 收起/展开 + 拖动 + 缩放 + 浮层内直接编辑**：只有聊天 DOM 里最新一张 `[data-sb-card][data-sb-pin-eligible="true"]`，当盘面被聊天区顶端遮住 ≥80% 时（已置顶则回落到 60% 以下才取消；60–80% 滞回不闪），以 `ReactDOM.createPortal(..., document.body)` + `position: fixed` + `z-index:2147483000` 挂到顶层（高于手机端 DSH whale 侧栏按钮 2147482999 / topbar / Modal 1000 / Toast 1100）；原位盘面隐藏占位、工具条隐藏。**右上角「数独 · MaEw」侧栏打开并可见时，聊天浮层默认关闭**（`localStorage['sudoku-board:sidebar-active']` 心跳 TTL 3.5s + `sudoku-board:sidebar-open-changed` 广播；侧栏关闭/隐藏后恢复置顶）；侧栏自己永不置顶。浮层右上角收起按钮/收起后的悬浮按钮**与手机端 DSH 侧边栏开关（`dsh-remote-web-ui` 的 whale 按钮）同款**：34×34、10px 圆角、平台底色、1px border-l2、`0 1px 6px rgba(0,0,0,.25)` 阴影、active 透明度 .72、20px 实心 `currentColor` 3×3 数独块图标（`icon.svg` 同步换成同主题 DSH 蓝渐变数独块 36×36）；**浮层顶部有 32px 标题条 `[data-sb-pin-head]`（左侧 `编号 …`），按钮放在浮层 wrapper 的精确 `top:0;right:0`（在标题条右上角），棋盘从按钮下方开始、不再被按钮挡住；收起/展开是同一位置的同一枚按钮（位置逐像素相同，不跳）**；两按钮共用同一 class，测试逐项断言尺寸/圆角/背景/边框/阴影/颜色/图标一致。**收起按钮本身也能拖浮层**（拖动后 320ms 内 click 被抑制不误触收起）；**按钮和展开盘面都可按住自由拖动**到整个界面任意处（含 topbar 上方；与 whale 一致 3px 阈值、按钮夹在 4..vw-38/4..vh-38、Pointer Events、`touch-action:none`、`pointercancel` 不吞点击、松手 320ms 防误触）；两者共享右上角锚点并写入 `localStorage`（`sudoku-board:float-anchor:v1`）。**放大缩小**：底部 `− 100% +` 按钮（×/÷1.15）、滚轮/触控板 Ctrl 滚轮（×/÷1.12）、触摸双指捏合；以右上角按钮为锚点，倍率存 `sudoku-board:pin-zoom:v1`；手机默认紧凑（≤420px、高约可视区 46%），**电脑端（窗口宽 ≥1024）默认更大**（`max(原盘宽, 520)` 至 640px，并留出工具条高度）。**展开的浮层盘面可直接编辑，不再跳回原卡**：点格子 → 浮层内下方弹出同一工具条（选项在功能页签上方、默认候选、9 色+无色、边界、重做），改动更新同一 editor / 卡片 tag / 已改并写草稿；浮层底部直接放 `记录 / 分析 / 提示` 三个按钮（**无二级菜单**），可直接存快照并插入 tag（反馈显示在浮层内，不挤动滚动位置、不 `scrollIntoView`）。**电脑端键盘**：工具条活动时 `Q/W/E/R` 分别切到 `填数/候选/颜色/边界`（等同点击页签，页签 title/`aria-keyshortcuts` 标注；侧栏常驻工具条未选格也可切）；选格后 `1–9` = 点击当前工具对应数字（填数/候选），`Backspace/Delete/0` = 当前可用的清除按钮；颜色/边界模式数字不生效；输入框/可编辑区/带修饰键/长按重复不拦截。点浮层外收工具条但保留多选/高亮状态（普通单选仍清选中；下次点浮层格重开工具条继续多选）；拖动与点格靠 3px 阈值区分。滚回原卡自动取消置顶/收起/浮层编辑态，再滑过按保存的锚点重新展开置顶；旧卡片被滚过不置顶。
- 每次编辑实时重算 8 位 tag（`@MaEw#c4447320`），并出现 `已改`（状态摘要行不显示；快照 `summary` 仍更新）；`重做` 点一次立即在时间轴末尾追加「重启」并回到题目最初（前面的步骤保留，可回看/撤销；无二次确认、按钮文字不变；见 2026-12-27 晚（续））。编辑草稿按 `(sessionId, 原卡 tag)` 存 `localStorage`，刷新后同一张卡可恢复；不改原消息围栏。置顶浮层里的编辑与卡片共用同一份状态（点格 → 浮层内工具条；浮层底部 记录/分析/提示 直接存快照/插入 tag，不跳回原卡）。
- 三个 tag 按钮一次点击 = **先 POST 快照成功，再插入 tag**：`@<id>#<stateId>:record|analyze|hint`（chip label `MaEw#<stateId> · 记录/分析/提示`）。**三个按钮都是「存档 + 同步当前盘」**（2026-12-23）：Host 保存快照的同时把该状态写为 `current-card.json` + 侧栏/live 镜像，其他设备右侧栏约 1.2s 自动跟随；记录方侧栏忽略自己引起的一次 updatedAt 变化以保住本地时间轴。快照失败不插 tag 并提示；引用通道不可用则纯文本兜底；插入失败但快照已保存会提示可重试。新增/编辑标签不再有“整行一个大按钮”。

**Host 快照与 agent**
- `POST /sudoku-board/snapshot` 同源校验、校验 `purpose/stateId/ref/puzzle` 后写 `~/.dsh/state/sudoku-board/snapshots/<stateId>.json`、`latest.json`、`history.jsonl`；`GET /sudoku-board/health` 返回计数（含 `currentCardSource`/`sidebar`）。快照含 `values/valuesText/candidates/colors/colorGroups/fills/borders/frames/clues/summary/edited/originalTag/...`，是**改后**盘面的权威数据（不是原围栏、不是右侧栏实时状态）。
- 工具 `sudoku_board`：`latest`（默认）/`snapshot {id}`（接受 stateId 或整段 tag）/`sidebar`（别名 `live`；右侧栏实时状态）/`history {limit}`/`status`；文件 fallback 同路径。系统提示 `sudoku-board:guide`（order 2440）规定：带卡片 tag 时快照为准；无 tag 问当前盘面/卡住时先 `sidebar`；`:record` 只归档/确认；`:analyze` 查行列区重复、和值/二层和值冲突、失效候选、非规范边界、跨区颜色并逐步核对用户推导（不泄露答案）；`:hint` 按当前快照推下一步（不念存储解）。
- **右侧栏「数独 · MaEw」改为同款交互编辑器**：`sudoku-board/client.js` 注册右侧栏 tab（`sidebarRightTabs` + `sidebar.right.pane.tab`，tab id/kind 仍为 `sudoku-live` 以保留原标签位置），渲染 `SidebarBoard` → `GET /sudoku-board/current-card`（`current-card.json` → 最新快照转卡片 → `seed/current-board.json`；当前 seed 为 `@MaEw#262cd200`）→ 同一个 `BoardCard`（`pinEnabled:false`、`liveSync:true`、`draftScope:'sidebar'`、`sidebarMode:true`；默认候选、选项在上、9 色、三类 tag）。**侧栏面板铺满右边栏（去掉 600px 上限）并自适应**：棋盘 SVG 用 `preserveAspectRatio="xMidYMid meet"` 填充「宽度或剩余高度」中先到极限的一边（760px 宽侧栏竖向铺满、420/360 窄侧栏横向铺满），另一个方向自动缩小，不出现横向/纵向溢出或滚动。**顶栏隐藏 `@MaEw#<stateId>` 指纹**（只显示 `编号 MaEw`、`已改`、`记录/分析/提示`；tag 仅保留在快照/插入 payload；单行无空行；tag 反馈显示在工具条固定 note 行，空时显示快捷键提示；桌面/宽侧栏按钮 32px 高，窄侧栏 24px；UI 排版审计 `blankBlocks` 断言顶栏/note 行无空块）。**工具条在侧栏常驻**（不需要 focus/hover），固定 4 行（选项/提示行、页签行、选中信息+恢复行、说明行）且行高固定，**切换工具/有无选格不会改变工具条高度，也不会改变棋盘大小**；侧栏较宽/桌面端按钮更大（760px：选项/色块 36px 高、页签 32px、恢复 32px；420/360px：28/26/26）；`window.innerWidth>=1024` 也按大号渲染；**手机模式选项改大并换行**：数字/候选 40px 高、5 列×2 行（1–5 / 6–9+清除），颜色 5/6 列×2 行，边界 2×2，选项区固定 86px，切工具/选格仍不改工具条高度与棋盘尺寸；侧栏 `Q/W/E/R` 直接切工具且不影响棋盘尺寸。**侧栏可见时写 `sudoku-board:sidebar-active` 心跳（TTL 3.5s）并广播事件，聊天卡片据此默认关闭悬浮窗**；侧栏隐藏/关闭时清标记并广播，聊天恢复置顶；侧栏自身不置顶、不参与聊天「最新卡」判定（`data-sb-pin-eligible="false"`）。编辑防抖 180ms + 4s 心跳 POST `/sudoku-board/sidebar`（写 `sidebar.json` / `sidebar-<sessionId>.json`；`purpose:'live'`）；右侧栏 tag 按钮同样保存快照并插入 composer；侧栏草稿与聊天卡片草稿分开。`POST /sudoku-board/current-card` 可更新侧栏基准卡。**旧 `sudoku-live` 镜像插件已停用（`include:sudoku-live: false`），`sudoku_live` 工具与 `sudoku-live:guide` 不再加载。**

**其它（保留）**
- 图例/注释精简：卡片默认不带 `legend`/`notes`，靠标题/副标题、蓝字+蓝框、色块与粗边界 explain itself；字段仍可选。`examples/hint-H.json` 无图例/notes。
- 用户盘面记录（2026-12-19 更新）：从用户新粘贴的 `SCv7_32_...` 解码并更新：`12` 格已填（H 区 9 格填满 `1–9`，另 `r1c3=3`）、`22` 格候选、`24` 条边界（22 红 + 2 蓝：`r1c2|r1c3`、`r1c3|r2c3`，均为规范区域边界）、色块 40 格（G/H 完整）。H 区相关和值 `top c3=3、bottom c1=10、c2=9、c3=26、left r7=1、r8=13、r9=14` 全部验算通过；候选 `r1c1` 含 `3/4/6`、`r1c2` 含 `3` 是未自动清理的失效旧候选（与已填 `r1c3=3`、`r8c1=6`、`r9c1=4` 冲突）。最新记录：`.browser/user-state.json`（原始 marks，保留失效候选）、`.browser/current-board.json`（校验摘要 + 清理后候选）、`.browser/current-board-card.json`（当前盘面卡片，无图例/notes，tag `@MaEw#884f3abf`）、`.browser/user-state-scv7.txt`（原始串）、`.browser/user-state.before-scv7-update.json`（更新前备份）。
- 修复盘面边框错乱（2026-12-19）：`renderBoardSvg` 曾把同排相邻格画成横线、同列相邻格画成竖线；现同排→竖线、同列→横线，`test/run.mjs` 逐条断言端点、`ui-check` 独立复算；H 卡 22 条边界与原始 line segments/参考图一致。
- 盘面文本 lint：`dsh/plugins/sudoku-board/lint.mjs`（+ `reference/MaEw.json`，不含解答）。读 JSON/Markdown 围栏，先跑真实 `parseSpec`，再查未知字段、MaEw 40 主和值/二层和值/hot、行列区重复、候选与已填冲突、边界是否规范、色块是否跨区、框矩形/同区、已确定和值验算；打印 `id/state/tag`。`node dsh/plugins/sudoku-board/lint.mjs examples/hint-H.json`，`--json` 机读；单测 `test/lint.test.mjs`。
- UI 检测器：`dsh/plugins/sudoku-board/ui-check/run.mjs`。真实 React 19 + `react-dom` portal + esbuild + headless Chrome，760/420 宽度渲染 `BoardFence`（示例 + 合成 fixture），核对布局不溢出、fills、20 网格线+外框、边界方向/端点（独立几何）、frames、数字/候选/提示文本与样式、**元信息行（编号/状态摘要已取消/tag/三按钮/无工具栏静息态）**、**三类 tag 点击（reference 插入 + 快照 POST + 反馈 + 兜底/失败）**、**编辑交互（点格聚焦→工具栏在盘面下→选项在页签上→默认候选→Q/W/E/R 切工具（输入框内不切）→键盘/点击数字→填数/颜色九色/边界→记录带编辑的快照→两步恢复并清草稿）**、**置顶交互（620px 滚动 transcript + 56px 假 topbar/whale 层 z2147482999：body portal z2147483000、默认压顶栏、whale 同款 34×34/10px/阴影/实心数独块按钮；右上角按钮收起/展开同一位置不跳；拖悬浮按钮到 (64,8) 覆盖顶栏、从该处展开、拖动盘面 (+120,+140) 与拖动按钮 (-60,+40) 均移动且 post-drag click 抑制；缩放按钮 115%/100% 与滚轮 112%/100%、右上角按钮不动；浮层内点 r5c1 → 工具条/默认候选/选项在页签上 → candidate:4 → 已改/tag 更新 → 直点 记录保存快照+插入 tag+浮层反馈，全程不滚动不跳转；滚回后卡片保留编辑/已改/tag、再滚过按拖动位置重新置顶且编辑保留、再滚回取消置顶；侧栏激活标记存在时浮层关闭、清标记恢复）**、**桌面置顶（Emulation 1400×900：默认盘宽 520–640 且不出视口、按钮拖动/抑制、收起展开同位置、缩放、浮层内键盘 4=candidate:4、记录不跳转）**、**右侧栏交互（760/420/360 宽：面板铺满侧栏、棋盘按宽度/剩余高度自适应且不溢出；topbar 隐藏 @tag 且单行无空行、按钮大号 32px/紧凑 24px、反馈在固定 note 行（顶栏/棋盘不因选格或记录跳动；`blankBlocks` 空块审计）；工具条常驻；选格前后与 digit/color/border/candidate 切换时工具条高度/棋盘尺寸不变；760 大按钮 vs 420/360 紧凑按钮；实时同步 `sidebar`、候选/9 色/记录 tag、点击外部工具条仍在、侧栏激活标记、不置顶、错误重试）**、页面异常；静息截图 6 张 + 交互截图 `interactive-toolbar-760/420.png` + 置顶/收起截图 `pinned-board-760/420.png`、`pinned-board-mini-760/420.png` + 浮层内编辑截图 `pinned-board-edit-420.png` + 右侧栏截图 `sidebar-board-760/420.png`，均在 `artifacts/ui-card/`。首次自动装依赖到 `~/.cache/sudoku-board-ui`；`CHROME_PATH` 可覆盖。
- 示例：`dsh/plugins/sudoku-board/examples/hint-H.json`（黄区 H 一步提示卡，`@MaEw#acb42510`）；当前盘面卡 `.browser/current-board-card.json` / `dsh/plugins/sudoku-board/seed/current-board.json`（`@MaEw#262cd200`）。字段/设计/快照 schema/右侧栏/限制见 `dsh/plugins/sudoku-board/README.md`。
- 单测：`node dsh/plugins/sudoku-board/test/run.mjs`（解析/编辑器纯函数/snapshot/三类 tag 引用/元信息与工具栏树/边框几何/错误回退）、`test/host.test.mjs`（snapshot 路由/落盘/purposes/history/校验/工具/guide/health）、`test/lint.test.mjs`；`npm test` 一并跑。
- 验证状态：`npm test` 全过；lint H 卡与最新卡 0 error/0 warning；`ui-check` **6 runs × 10 checks = 60 全 PASS** + **3/3 置顶检查（760/420 + 1400×900 桌面）** + **3/3 右侧栏检查（760/420/360）** + `--self-test` 18/18 + 2 张交互截图 + 2 张置顶截图 + 2 张收起态截图 + 1 张浮层编辑截图 + 2 张右侧栏截图；`plugin_manager set_plugin`：`include:sudoku-board` 重新加载 `applied`、`include:sudoku-live` 停用 `applied`；系统提示已更新。真实 DSH 页面里的 focus/点击/输入框 chip 外观、发送后模型文本、真实右侧栏 slot 尺寸/真实 `fetch`、真实 `.scroll` 上的置顶效果仍待刷新页面后确认（本环境不能控制用户页面做真实点击；组件/侧栏/置顶/快照/插入/实时同步已由真实浏览器 harness + fake services 覆盖，Host 路由/落盘/sidebar 工具/当前卡由 fake req/res 单测覆盖）。
- 已安装本地链接；若聊天里还是旧卡片（整行大按钮/无编辑），**刷新当前 DSH 页面**加载新 Client 即可。

### 2.6 右侧栏「数独 · MaEw」改为同款交互编辑器（原 `sudoku-live` 镜像已停用）

- **现状（2026-12-19 晚，2026-12-22 默认工具改高亮）**：按用户要求「右边栏里数独插件改成这个版本，不要源码网站版本」——右侧栏 tab 由 `sudoku-board` 插件接管，内容为与聊天卡片相同的可编辑 `BoardCard`（见 2.5 节右侧栏说明）：默认高亮、选项在上、9 色、置顶仅聊天最新卡、三类 tag、实时同步 `sudoku_board({"action":"sidebar"})`。基准盘面 `POST/GET /sudoku-board/current-card`，seed/current 为 `@MaEw#262cd200`；`sidebar.json` / `sidebar-<sessionId>.json` 保存实时 marks。
- **停用旧插件**：`include:sudoku-live` 已 `enabled:false`；不再注册 iframe tab、`/sudoku-live/*` 镜像路由、`/sudoku-live/state` 桥接、`open-tab` SSE、`sudoku_live` 工具或 `sudoku-live:guide`。`dsh/plugins/sudoku-live/` 的镜像源码（`public/sudoku-coach/`、`client.js`、`index.js`、`bridge.js`）与 `~/.dsh/state/sudoku-live/` 历史仅留档，不再加载/写入；`scripts/mirror_sudoku.py`、`scripts/mirror_server.mjs` 等生成/探针脚本也仅历史保留。
- **限制/回退**：重新启用旧插件需同时停用 `sudoku-board` 的右侧栏注册（同一 tab id/kind `sudoku-live` 会冲突），并将旧插件 `client.js` 重新启用；当前不需要。原镜像的离线适配/简化样式说明保留在 `dsh/plugins/sudoku-live/README.md` 顶部。

---

## 3. 文件地图

```
README.md                                本文件（总览）
artifacts/
  MaEw-final.png                         完整演示截图（解+区域色+55 边界）
  MaEw-accepted-steps.png                accepted step-001..008 ui_ops 落页面截图
  MaEw-state.json                        演示后页面状态（R --json）
  MaEw-accepted-steps-state.json         accepted steps 落页面后 R --json（与 solver state v9 核对）
  MaEw-solver-state-v9.json              solver/state.json v9 副本
  hint-H.png                             基于用户 SCv7 存档的「黄区 H 一步提示」标注图（scripts/render_hint.py 生成）
scripts/render_hint.py                   生成 hint-H.png 的 HTML/SVG 渲染脚本（开发期）
dsh/plugins/sudoku-board/                DSH Web 插件：可编辑盘面卡片 + 右侧栏同款编辑器（编辑器/置顶/9 色/三类 tag 快照 + Host 存储/current-card/sidebar 实时同步/工具/guide + lint + UI 检测器 + 测试 + seed）
dsh/plugins/sudoku-board/lint.mjs        盘面文本 lint（JSON/Markdown 围栏 → 结构+MaEw 规则校验）
dsh/plugins/sudoku-board/reference/      MaEw 规范和值/区域参考（不含解答）
dsh/plugins/sudoku-board/ui-check/       卡片 UI 检测器（真实 React + headless Chrome，静息/点击/编辑交互断言 + 截图）
dsh/plugins/sudoku-live/                 【已停用留档】原右侧栏离线 sudoku.coach 做题页 + 盘面同步 + sudoku_live 工具（被 sudoku-board 右侧栏取代）
scripts/mirror_sudoku.py                 生成 sudoku-live 离线镜像（历史；停用）
scripts/mirror_server.mjs                镜像/桥接的本地测试服务器（历史；停用）
examples/
  MaEw.commands / MaEw.sh                完整演示命令
  MaEw-accepted-steps.commands / .sh     按 accepted step-001..008 重放 ui_ops
.agents/skills/sudoku-coach/
  SKILL.md                               可加载 skill（命令速查/坑/与 solver 对接）
  scripts/sudoku.mjs                     I/R/X/F/C/K/B 驱动
  references/
    interaction.md                       实现/状态/坐标/坑
    static-analysis.md                   ux-analyst 源码级静态逆向（655 行）
    MaEw-rules.md                        规则/提示表/区域/解/唯一性
solver/
  PROTOCOL.md                            三角色 + state + step + audit + ui_ops 协议
  state.json                             规则机状态（v9 / accepted [1..8]：values、14 borders、29 same pairs、regions.orange、8 格 candidates/eliminated）
  rule_engine.py                         规则机 CLI
  steps/step-001..008.json               8 个单步推演（claims + reasoning + ui_ops）
  audits/step-001..008.json              逐步独立审计（均 verdict=accept）；另有独立模型/探针/反例脚本（audit_full.py、no_connectivity_*.json、rule_engine_probe_results.json 等）
  reports/rule-engine.md                 规则机报告（规则/40 提示/FullModel/entailment/UI 规范/R-2..R-5 修复）
  reports/deduction.md                   推演报告（8 步结论、证明、未写入的后续方向）
  reports/audit.md                       独立审计总报告（含 §10/§11 封版更新、修复复核、最终 state 摘要）
analysis/
  solve_regions.py                       已知解固定时区域唯一性（Z3）
  logic/                                 全题唯一性/独立验证脚本
  ux/interaction-map.md                  交互静态分析原稿
.browser/                                做题时抓的页面数据（puzzle.json、puzzle-def.json、js、zh-cn.json、shots）
scripts/browser.mjs                      开发期 CDP 小工具（截图/求值/拖拽）；skill 运行时不需要
```

---

## 4. 复现与验证

```bash
# 1) 交互（会在 9333 启动/接管 headless Chromium；Node >= 22）
node .agents/skills/sudoku-coach/scripts/sudoku.mjs I
bash examples/MaEw.sh
# 期望：ok fill 81 / ok color 81 cells / ok border 55 edges / D 9行解 / C:- / K: 81 cells (9色各9) / B: 55

# 2) 逻辑规则机
python3 solver/rule_engine.py validate-state
python3 solver/rule_engine.py check solver/steps/step-001.json
python3 solver/rule_engine.py check solver/steps/step-002.json
python3 solver/rule_engine.py check solver/steps/step-001.json --deep   # 完整 Z3，~16s
python3 solver/rule_engine.py check solver/steps/step-001.json --oracle # 仅 sanity，不改 status

# 3) 已知解固定时的区域唯一性
python3 analysis/solve_regions.py
```

验证记录：
- 交互：完整管线在 fresh headless profile（自动启动 Chromium）与已运行 profile 上均通过；`R --json` 核对 81 数字/81 颜色/55 边；重复 `F`/`K`/`B map` 幂等；显式 `B` 幂等；`C` exact-set/清空；`X` 清盘；单字母 alias；`K` 9 色名/`A..I` 别名；`F r7c1=1` + `B r7c1|r7c2` 单步与 8 步 ui_ops 链均已落页面验证。
- **两线一致性核对（实测）**：在空盘上按 step-001..008 顺序执行 `ui_ops` 后，`R --json` 读回与 `solver/state.json` v9 逐项相等：3 个出数（r7c1=1、r1c3=3、r7c7=5）、8 格候选、14 条边界（角点 key 一一对应）、9 个同区组（同区 29 对传递闭包恰好等于 9 个颜色类，blue 8/orange 9/magenta 5/red 4/yellow 4/green 2/grey 2/lime 2/purple 2=38 格，无多无色）；产物 `artifacts/MaEw-accepted-steps-state.json`、`artifacts/MaEw-solver-state-v9.json`。
- 逻辑：`solver/state.json` v9 / accepted=[1..8]，`solver/audits/step-001..008.json` 全部 `verdict=accept`、`advances=true`、`issues=[]`；每一步都有不依赖答案的局部证明（step-005 显式声明连通性）；rule-engine 判定（局部 / Z3 fallback / `--deep`）与 auditor 独立编码一致。
- rule-engine 终态复跑：`validate-state --deep` ok（deep sat 约 11–16s）；step-001..008 在各自 `based_on` 快照 v1..v8 上全部 `ok=true / entailed=true / applicable=true / ui_ops ok / violations=[]`；claim 合计 44 条 = 36 logical entailed（local-clue 3 + local-region 11 + Z3 22）+ 8 `candidate_mark` consistent；0 contradiction/unproven。
- 规则机自身审计：默认模式不读答案、oracle 隔离；发现并修复 R-2（同调色板别名给不同同区组 → error）、R-3（apply 前强制完整模型 base 一致性检查）、R-4/R-5（`applicable = ok && entailed && based_on.ok && advances`）、D-1/D-2 文档数值示例（auditor 复核通过）。
- 审计要点复核：40 提示坐标与语义（数据排他验证）、第二提示「累计到第二道边界」唯一解释、网站只校验拉丁方阵、连通性反例（12 划分反例 + 整题另一解 22 格不同）、固定解区域唯一/固定划分数字唯一、初始状态层整题唯一（auditor `audit_full.py` 独立全模型）。

---

## 5. 限制与未决

- **连通性约定**：题面文字只说 “nine irregular 9 celled regions”，未逐字写 connected；4-连通是标准混沌/锯齿数独约定，且是整题唯一与后续 step-005 的必要前提。去掉连通：至少 5 个区域划分；整题还有另一组成立解（22 格数字不同，5 区非连通）。`solver/reports/audit.md` 已披露。
- **candidate_mark / `C` 的语义**：step-008 的 8 格 `C` 候选是“配对并集”的工作候选（UI-only，consistent 不等于 entailed），不是“这些数都必然可行”；逻辑删除由 8 条 `candidate_elim`（32 格-数字，Z3 entailed）承担。演示/引用时不要读成逻辑必然。
- **step-005 的连通性使用**：仅用「第 9 格必须 4-邻接 G0」；其余步骤不依赖连通性。
- **审计局限**：依赖 Z3 5.3.1 正确性；为降低单编码风险，唯一性/蕴含由多套独立编码（auditor 的、lead 的、rule-engine 的）交叉；step-005 的缩减前提 Z3 查询部分分支 timeout，由手证 + 已发表模型/rule-engine state-v5 Z3 支撑，audit.md 已注明。
- **未写的后续推演**：A 完整 9 格 + `r1c4=8`/`r1c5=7` 等、其他区域形状、完整数字解——deduction 报告仅列为探针 entailed 的后续方向，未写入/未审计，不要当已接受结论。
- **展示限制**：step-002 的 5 个未着色同区组（D1/D2/I2a/I2b/I2c）是 9 色调色板限制，非逻辑否定；要全 14 组 claims 需放宽 rule-engine coverage 或分步着色。
- 颜色仅支持 9 个有效区域色（+白）；不能给 >9 个互不同区组同时唯一着色。
- 边界线是 quickDraw 装饰线（默认蓝色），不是真实 thickBorder；站点本身不校验；颜色/边界都只是解题者自用标注。
- 网站版本/语言变化可能使 `#jX...` id 或菜单文案失效；脚本按当前 zh-cn 版本实现，变更时按 `references/static-analysis.md` 更新选择器。

## 重构（2026-12-19）
- `dsh/plugins/sudoku-board/client.js` 3343 → 2335 行（−1008）：重写工具条/顶栏/置顶浮层/侧栏/BoardCard，抽出公共按钮/样式/行工厂，去掉补丁堆叠；盘面 SVG 用 `useMemo` 缓存、键盘监听只挂一次；全部 `npm test` 与 `ui-check`（60/60、3/3 pin、3/3 sidebar）保持通过。

## 黑夜模式（2026-12-20）
- 棋盘/卡片/工具条/右侧栏/置顶浮层跟随 DSH 深浅色主题（`body[data-ds-dark-theme]`）；重新挑选 9 色浅/深配色提升对比与可辨性；`ui-check` 新增 `dark-mode-760.png` 暗色检测，`npm test` 增加配色对比/深色 SVG 单测。

---

## 当前盘面逻辑链与候选恢复（2026-12-20）

> 历史记录（00:44 时点）：下述 20 格/42 候选盘面后来被 09:22 记录的 12 格基线 `@MaEw#7678caad:record` 取代；当前盘面与「回溯」功能见文末最新一节。

**当前盘面**（右侧栏 / `~/.dsh/state/sudoku-board/current-card.json` + `sidebar.json`）：**20/81 填数、33 条边界、6 组颜色 44 格（蓝 A 9、品红 C 7、绿 D 6、橙 G 9、黄 H 9、红 E 4）、42 格候选（87 个候选数字，恢复你原候选格范围）**；`stateId = 051f8d79`（tag `@MaEw#051f8d79`）。此前把候选清到 17 格与做题思路不一致，已恢复为 42 个当前空格（19 个原未记候选的空格保持空白）；数值/颜色/边界未改。旧状态备份在 `logic-chain/MaEw-current/backup/`；快照 `884f3abf`、`6fe0888e`、`377b9b8d`、`41a03df8`、`bb1f99ec`、`bfe04edf`、`240e6f7c`、`1ca7d3e4`、`b45b9356`、`24062196`、`f47abeac` 等仍在 Host 快照目录。

**新增逻辑链文档 + 动画盘面**（`logic-chain/MaEw-current/`）：
- `index.html`：自包含 SVG 动画盘面（打开即用；`?step=0..8&cand=active|all|off`；播放/上一步/下一步/键盘 ← → 空格；步骤时间线；本步候选变化；提示高亮；第二提示 ② 标记）。起点是已接受前 8 步骨架（3 个确定数 + 9 同区组 + 24 边界 + 6 色组），逐步动画到当前盘面：
  1. **H 区**：左 r6 第二提示 17 得 r6c3=7；H 区 5 条和值式 + g+h=11 + 行/列/区不重复，3 分支穷举（(2,9)/(9,2) 无解，(3,8) 唯一）→ H 九格全定（+9）。
  2. **A1**：反证 r2c5∈A（A 满 9 格），补蓝 r2c4/r2c5、7 条 A 边界；上 c4=8、c5=7 → r1c4=8、r1c5=7（+2）。
  3. **A2**：A 区方程 r2c1+r2c2=17、q=6；反证排除 9/8 方向 → r2c1=8,r2c2=9,r2c3=1（+3）；同步推出 r1c1=5,r1c2=6,r3c1=7,r3c2=4（强制未填）。
  4. **C**：C2 并入 C（品红 7 格）+ B/C 边界（按当前标注）；左/右 r2 + 行 2 和 ⇒ r2c6=5；r2c7–c9={4,6,7}。
  5. **D**：列 1 剩余 {2,3,9} + 下 c1 第二提示 25 → r6c1=2,r6c2=8（+2）；r4c1/r5c1={3,9}。
  6. **E/G 配对**：行 6 右 14 → 红组 r6c8/c9=[5,9]；行 7 右 11 + 16 与同区去重 → r7c8/c9=[4,7]；G 区 A={r5c7,r6c7}=5→{1,4}、B=15、C=11、D=9，两组配置给出 r8c7–9 / r9c7–9 候选 [7,9]/[3,9]/[3,7]/[6,8]/[2,8]/[2,6]。
  7. **I 区**：行 7/8/9 的 c4–c6 集合 {2,6,9}/{1,4,8}/{3,5,7}；下 c5=11 ⇒ r7c5=2,r8c5=4,r9c5=5；下 c4=17 + 列 4 已有 r1c4=8 排除 (6,8,3) ⇒ r7c4=9,r8c4=1,r9c4=7；下 c6=17 ⇒ r7c6=6,**r8c6=8**,r9c6=3（当前盘面填 r8c6=8，+1；其余 8 格为强制未填）。
  8. **核对**：20 填数、33 边界、44 格颜色、42 候选格；强制未填 13 个（A 4 + r2c6 + I 8）以单候选显示，未替用户落子；候选更新：r2c7–c9 [4,6,7]、r2c6 [5]、r4c2 [7]、r3c6 [1,2,4,6,9]、r1c6 [1,2,4,9] 等。
- `logic.json`：9 步完整状态/候选（我的 42 格 + 全部空格）/提示/推理/强制值；`logic.md`：完整文字版推导、前提与限制；`build.mjs` + `template.html`：生成并断言最终状态 = 当前盘面；`verify.py`：Z3 独立核验固定区域划分 + 规则/提示 + 前序结论 ⇒ 30/30 claims entailed（本链推出的 17 个当前填数：H9+A1 2+A2 3+D2+I1；13 个强制未填：A 区 4 + r2c6 1 + I 区 8；起点 3 数 r7c1/r1c3/r7c7 来自已接受 001–003，不重复计）。
- 前提/边界：区域划分 A–I、C2 并入 C、H 格集、I 区 3×3、部分 D/F 候选范围来自当前盘面标注或既有唯一性/已接受步骤；本链不重证区域划分本身；不读 API 答案、不展开完整解。旧候选 17 格版备份 `backup/current-card.before.json` / `backup/sidebar.before.json`。
- 运行：`cd logic-chain/MaEw-current && node build.mjs && python3 verify.py`；打开 `index.html`。

---

## 回溯功能 + 回到 12 格基线（2026-12-20 09:xx）

- **即时操作**：用户消息 `@MaEw#7678caad:record 能回到这个盘面吗？` → 校验 `7678caad` 无错误后，已把当前盘面恢复到该快照：**12/81 填数、候选 28 格（73 个候选数字）、24 条边界、6 组颜色 40 格（蓝 A 7、品红 C 5、绿 D 6、橙 G 9、黄 H 9、红 E 4）**；`stateId = 7678caad`，`current-card.json` + `sidebar.json`/`sidebar-<sessionId>.json` 均为该快照的 live state（`originalTag @MaEw#7678caad`、`edited:false`），副标题保留 `H 已满；红组 {5,9}/{4,7}；row1 已去 8，并删 r1c1 的 2、r1c2 的 9`。旧 20 格/17 候选侧栏状态仍会给旧页面心跳，**刷新页面后**右侧栏就载入 12 格基线；此前 42 候选逻辑链盘面数据仍在 `logic-chain/MaEw-current/`（`backup/` 有 20/17 旧状态备份）。`7678caad` 与历史 `bfe04edf` 同盘面（12 格/24 边界/40 色格），只是 `r1c1=[5,7,9]`、`r1c2=[2,4,6]` 的候选版本（来自 262 盘面，非错误）。
- **新增“回溯”功能（Host + guide + 测试）**：
  - 触发：以后用户说「回到之前没错误的盘面 / 回溯 / 回到上一个正确的盘面 / 退回到没出错的时候」→ 直接调用 `sudoku_board({"action":"backtrack"})`（别名 `rollback` / `restore`）；若消息带明确 tag 并问“能回到这个盘面吗”则 `id:<tag>`；`"dryRun":"true"` 只预览。规则已写进插件 `sudoku-board:guide`（系统提示）与 `.agents/skills/sudoku-coach/SKILL.md`；重载插件后生效。
  - 选择：Host 扫 `history.jsonl`（每次 `记录/分析/提示` tag 点击的记录）与 `snapshots/`，按时间新→旧，逐快照校验，选**最近一个没错误**的 `record|analyze|hint` 快照；更近的坏 tag 全部跳过并在 `skipped` 里给出错误原因。
  - 校验（不读答案；`reference/MaEw.json` 只给区域+提示）：行/列/区重复数字；颜色组跨区/超 9 格/组内重复；非规范边界/同色内边界；候选失效（同行列区/同色组已填数、已填格候选、非法/重复）；提示和值（满段不符；未满段的可用数字上下界矛盾）。固定参考区域 + 规则/提示，不含解。
  - 恢复：写 `current-card.json` + 右侧栏 live state（`sidebar.json`、`sidebar-<sessionId>.json`）+ `backtrack.json`（最近回溯记录）；不改 `history.jsonl`/`latest.json`/原快照，不新增 tag。`status` 增加 `lastBacktrack`。HTTP：`POST /sudoku-board/backtrack`（same-origin）。
  - 工具返回：`restored{stateId,ref,tag,purpose,summary,filled,candidateCells,border...}`、`skipped[]{ref,stateId,purpose,errors}`、`scanned`、`previous`、`note`；显式坏 tag / 无好快照时 `ok:false` 且不写盘。
  - 测试：新增 `dsh/plugins/sudoku-board/test/backtrack.test.mjs` + `test/fixtures/base-12.json`；验证真实 fixture card↔stateId 往返、dryRun、5 类坏快照全部跳过、新好快照胜出、显式旧好/坏 tag、无好快照不写盘、HTTP 路由、guide 文案。`npm test` 全过（client + host + backtrack + lint）。
  - 历史快照校验结果：无错误 `7678caad、bfe04edf、262cd200、377b9b8d、6fe0888e、884f3abf`；有错误 `f47abeac、24062196、b45b9356、1ca7d3e4、240e6f7c、bb1f99ec、41a03df8`（如 `r2c3=2` 与 `r8c3=2` 同列重复、绿色组 B+D 跨区 12 格/重复 8、失效候选、非规范边界、提示矛盾）。因此自动回溯现在会选 `7678caad`；若之后再记录/分析到有错盘面，会先跳过它再选前一个无错 tag。

---

## Mefr《A Sudoku You'll Never Solve》与插件经典数独适配（2026-12-20 晚）

### 题目理解（`https://sudoku.coach/zh-cn/s/Mefr`）

- **元数据**：`Mefr`，`A Sudoku You'll Never Solve`，作者 **Jeroen De Meyer**，发布者 Curexya，2026-12-20 10:42:28 UTC 发布，difficulty **10**（站内最高档），`custom_constraints:false`。
- **就是标准 9×9 Sudoku**：行、列、**3×3 宫**（`jX4u` 的标准宫编号 1–9 按 3×3 块铺满；`jX2c` 约束为空；`sudoku` 是普通 81 位给定串，不是 SCv7 编码）；**23 个给定**，无外围和值、无 `cosmeticText`、无额外规则（不是 MaEw 的混沌构造）。
- **唯一解**：仅用「23 给定 + 行/列/3×3 宫 1–9 不重复」跑 Z3，`sat` 且与站点 `solution` 完全一致；再屏蔽该解求第二解为 `unsat` → 规则闭合、唯一解，不需要任何隐藏约束。
- **难度特征**（不泄露解/未填数）：仅裸单 + 隐单传播只推出 5 格（28/81）；MRV 回溯需 891 节点 / 890 次试填才出唯一解 → 对人是极端难题，题名/难度 10 属于「看着像普通数独，逻辑推进极难」的类型。给定时分布：行 `[3,2,3,2,3,3,2,2,3]`、列 `[4,1,2,1,3,4,4,2,2]`、宫 `[2,4,2,1,3,4,4,1,2]`；数字 1–9 各 2–3 个。
- 23 给定网格（`.`=空；完整给定/区域存 `dsh/plugins/sudoku-board/reference/Mefr.json`，**不含解**）：

```
5...7.1..
..1..8...
....42.5.
....3...4
1....62..
...9..3.7
..4....6.
67.......
9....58..
```

### 插件适配：`variant:"classic"`（Mefr 是第一个经典盘）

之前插件为 MaEw 混沌构造设计（未知区域靠颜色/边界发现、40 个外围和值、无给定）；经典盘需要相反的几件事，已全部落地：

| 需求 | 实现 |
|---|---|
| 给定锁定 | 卡片/快照新增 `givens`；解析后给定进入 `values`（`isGiven`）、给定格禁止填数/清除/候选，草稿篡改会被还原；选中显示 `r1c1 · 给定 5`；给定格 1–9 只作高亮 fallback（2026-12-27），不可改盘；`重做` 在时间轴末尾追加「重启」并回到只剩给定（前面的步骤保留，可回看/撤销） |
| 3×3 宫 | `variant:"classic"` 时 SVG 自动画 4 条加粗宫线（`data-sb-box=v3/v6/h3/h6`，2.2px，浅 `#7f93a8`/深 `#6f8299`）；不再是用户可画的区域边界 |
| 无外围提示 | `clues:null` → 紧凑方形 viewBox `0 0 578 578`，无 clue 文本；`BoardCard`/侧栏/浮层/缩放自适应沿用原有机制 |
| 工具条适配 | 初版经典只显示 **填数/候选** 两个页签（无颜色/边界）；`Q/W` 切工具、`E/R` 忽略；无选中时数字选项可点（no-op）、清空禁用；侧栏仍固定 4 行、切工具/选格不改盘面尺寸。后续加入辅助工具后扩为 **填数/候选/着色/高亮/链/候选色** 六页签（`Q/W/E/H/L/K`，`R` 仍忽略；见「数独辅助工具」） |
| 给定/填数区分 | 给定深色加粗 `data-sb-given`；经典用户填数强调色+白描边 `data-sb-user`；预标记 `new` 仍为 `data-sb-new`；`newCells` 不含给定 |
| 状态指纹 | `variant`/`givens` 纳入 `stateId` 哈希（仅非空时写入，旧 MaEw 所有旧 stateId 不变）；快照/live state/current-card 均携带 `variant`/`givens` |
| Host 校验 | `reference/Mefr.json`（只含 3×3 区域、23 给定、题名/作者/来源，无解）；校验给定完整且未改、行列宫重复、候选与同行/列/宫已填冲突、给定上候选；**忽略颜色/边界**（经典里它们只是自由标注）；无 clues 不查和值；`lint.mjs` 同步支持经典 |
| 回溯按题隔离 | 自动回溯按当前题目过滤（刚写的 current-card → 否则最新快照的题目 → 否则 sidebar seed），Mefr 回合不会误恢复 MaEw 旧 tag；显式 `id` 仍可跨题恢复指定 tag |
| 右侧栏/guide/工具 | 右侧栏标题改通用「**数独**」（原「数独 · MaEw」）；`sudoku-board:guide`、工具描述、`sudoku-coach`/`sudoku-board-dev` 技能均加入 classic 规则；`ag` 读取 `@Mefr#<stateId>:record|analyze|hint` |

数据/代码：`reference/Mefr.json`、`seed/Mefr.json`（初始卡：`@Mefr#f66219f4`，23 给定/0 候选/0 边界）、`client.js`、`index.js`、`lint.mjs`、`test/classic.test.mjs`（新增；当时 `npm test` 5 个测试文件，现 8 个）、`ui-check/run.mjs --classic`。

### 验证结果

- `npm test`：client + host + backtrack + classic + **vibe** + techniques + fastthink + lint 全过（当时 7 个；现 8 个，含 `test/fastthink.test.mjs`）。
- MaEw 回归：`node ui-check/run.mjs` → `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`，`dark` 通过。
- 经典 UI（真实 React 19 + Chrome）：`node ui-check/run.mjs --classic` → **`PASS: 49/49 classic checks, 12 screenshots`**：23 给定/4 宫线/无 clue、给定锁定（点击/键盘/编辑后仍锁）、候选/填数/用户蓝色、Q/W/E/H/L/K 切页签 + R 忽略、`着色` 绿块涂 r1c2 与给定 r1c1、`高亮` H+4（3 给定 + 用户填数 + 1 候选，4 环、候选 accent）、**高亮共用状态**（选中给定 r1c1=5 自动点亮三个 5 且高亮页 5 pressed；选空格保持高亮（sticky）；填入 r1c2=4 自动点亮四个 4；高亮模式点已填 r1c2=4/r1c1=5 等价于点 高亮 4/5；XY 只点亮 r1c4:{3,6} 且两候选 accent、选空格保持、点已填切到 5、再点 XY 切回、0 清空；**高亮保持**：单选/多选选空格不清高亮、点已填切 5、取消勾选保持、Escape 保留、0 清）、**链**（`强链/弱链/自动/清除` 四按钮；自动 + 同格 2 候选强链 r1c4:3–r1c4:6；手动弱链 r2c1:4–r2c2:4 虚线橙；手动强链 r3c1:7–r3c2:7 实线蓝；非共轭强链被拒并提示 3 个候选位置；0 清空）、`候选色` 真实鼠标命中候选 → 背景色小方框（蓝框 `#86c2f6` / 红框 `#f09088` + 深色字 `#16202c`）、再点取消/清除；**双值格**（K → 双值：同一数字在行/列/宫恰 2 格候选 → 候选色 white 白色背景方框；已有其它候选色的候选跳过保留；B 开关；H+4/0 不影响；再点取消）；**双值格不覆盖其它色 + 自动跟随盘面**（先涂蓝再点双值：蓝保留、其余白框；再点只清白框；清除清全部；开启自动后候选变化自动重算：关 r3c2:7 清 2 个旧白框、r2c1 加 7 自动白 r2c1:7、恢复后原白框自动回来）；**强关系双色**（K → 双色：先选起始格——r1c4 只涂 2 个候选、r3c1 只涂另 2 个、多选 r1c4+r3c1 涂满 4 个；A/B 两色默认蓝 `#86c2f6`/橙 `#f7b96b`，点 A/B 再点色块可改绿/紫；H+4/0 不影响；再点取消）、`多选` 开关 + 点选两格批量着色 + 拖框 r1c1→r1c3、**多选/高亮抗失焦**（`多选` 的 Safari 式 `pointerdown → blur(null)` 不清选区，点外部保持 多选/选区/工具条、再加选 r2c2、Escape 才清；`H+4`/点已填 r1c1 自动高亮 5/`H+X` 的 XY 在 blur/点外部后保持高亮+工具条、`0` 才清；对照：普通空格单选失焦仍清）、**自动消候选**（填 r3c3=7 清掉 r3c1/r3c2 的 7 与 r3c3 的 4，无关候选保留）、记录快照（`variant:"classic"`、23 `givens`、`values` 含填数、`newCells:[]`、可选 `links`/`candColors`）、两步重做清标注、侧栏 760/420（6 页签、固定 4 行、无溢出、live sync 带 `variant/givens`、记录反馈在 note 行）、置顶 420（经典盘 6 页签 + 3 个 tag 按钮）、**侧栏 420 暗色**（外边缘 `rgb(21,21,23)`、卡片 `rgb(25,33,44)`、盘面 `rgb(15,21,29)`，无白框）、**vibe 自动引用**（最新卡单向 `/live`、单格不插 quote、多选 r2c1+r2c2 自动插 `> [r2c1,r2c2@Mefr#…]` + `/reference`、加选 r2c3 原地替换不重复、有正文后改选不改写/不重插、`/reference` 失败不插 quote 并反馈、恢复后重试成功）。截图：
  - `artifacts/ui-card/classic-mefr-card-760.png`
  - `artifacts/ui-card/classic-mefr-edit-760.png`
  - `artifacts/ui-card/classic-mefr-colour-highlight-760.png`
  - `artifacts/ui-card/classic-mefr-links-760.png`
  - `artifacts/ui-card/classic-mefr-candcolor-760.png`
  - `artifacts/ui-card/classic-mefr-sidebar-760.png`
  - `artifacts/ui-card/classic-mefr-sidebar-420.png`
  - `artifacts/ui-card/classic-mefr-pinned-420.png`
  - `artifacts/ui-card/classic-mefr-dark-sidebar-420.png`
  - `artifacts/ui-card/classic-mefr-vibe-autoref-760.png`
- `lint.mjs seed/Mefr.json --verbose`：0 error / 0 warning。

### 顺手修复：手机/右侧栏暗色白边（2026-12-20 晚）

- **现象**：右侧栏插件在 `body[data-ds-dark-theme]` 下卡片外边缘仍是浅色/白色。
- **根因**：`SidebarBoard` 外层背景引用了 DSH 不存在的 `--dsw-alias-bg-primary`，回退成 `#f4f6fa`；DSH 的真实应用底/右栏 token 是 `--dsw-alias-bg-base`（暗色 `rgb(21,21,23)`）。旧 ui-check harness 自造了 `--dsw-alias-bg-primary`，所以没测出来。
- **修复**：`SidebarBoard` 用 `useDarkTheme()` + `var(--dsw-alias-bg-base, #f4f6fa/#151517)`；harness 镜像真实 token（浅 `#ffffff` / 暗 `#151517`），删除伪造 token；新增 `--classic` 侧栏 420 暗色断言（外边缘/卡片/盘面均为暗色、无白框、无溢出）+ 截图 `classic-mefr-dark-sidebar-420.png`。
- **验证**：`ui-check --classic` 19/19 + 6 图（当时）；后续新增辅助工具后扩为 33/33 + 9 图（链重构后再次更新）；失焦修复后 45/45 + 10 图；后 47/47 + 11 图（+双值格/高亮保持 2 项）；**现为 48/48 + 12 图**（候选数着色改背景色小方框、双值移入候选色 K、+强关系双色、+高亮保持；见「候选数着色 = 背景色小方框 + 双值归 K + 强关系双色 + 高亮保持」；随后双值跳过其它色 + 起始格/A-B 两色 + 侧栏减边距 → **49/49 + 12 图**，见该节更新）；默认 MaEw 回归 `6 runs, 60 checks, 6 screenshots, 3/3 pin, 3/3 sidebar`；`npm test` 全过。

### 数独辅助工具（2026-12-20 晚，按反馈收窄后实施）

竞品调研见 [`docs/complex-sudoku-assist-design.md`](docs/complex-sudoku-assist-design.md)。完整辅助面板（自动候选/单数、撤销重做、假设分支、笔记/日志）实现一版后，用户反馈「功能过于复杂、没看懂」，且面板挡盘面，遂**整体回退**，只做 5 个直接工具，全部在盘面下方原工具栏位置，不遮挡盘面：

- **高亮 `H`**：点 1–9 高亮该数字的所有填数（浅蓝底 + 蓝环）与含该候选的格（整格浅蓝底 `highlightFill` + 候选数字变蓝加粗；双值白框留白+蓝描边；**选中的格只保留一种选中蓝 `.24`，不叠高亮浅蓝，候选小方片无深色块**；**删掉高亮数字的候选后该格自动取消选中，不再留蓝底（续十；仍含高亮数字的格继续浅蓝）**）；**点一个已经填入数字的格（给定或用户填数）等价于点对应的「高亮」数字按钮**，选中已填格后切到「高亮」页签，对应数字按钮就是 pressed；再点已填格可切到新数字，填入数字 → 高亮该数字；**选空格（单选/多选/取消）不清高亮（sticky）**；`0`/清除取消（同时清选择）；`Escape` 只清选区/退出多选、保留高亮；纯视图，不写快照/不改 stateId。**高亮页签共 11 个选项**：1–9 + `XY` + `清除`（`双值`/`双色` 属于候选色 K，不在高亮）。**XY**：点亮所有候选数恰好剩 2 个的格（整格 tint+环、两个候选用 accent），选空格保持 XY，点已填格切到该数字；`X` 键切换 XY。数字高亮与 XY 共用一个 `highlightDigit` 状态（`0/1-9/'xy'`）。
- **着色 `E`**：经典盘现在也提供 9 色 + `无色`（经典标签叫「着色」），给格子涂自由颜色（仅标注；Host 校验不当作规则；`fills` 属于盘面状态，所以着色会改 `stateId`，与原 MaEw 颜色一致）。
- **候选色 `K`**：9 色笔刷 + `双值` + `双色` + `清除`（12 选项）；点色块选笔，再直接点盘面上的候选数字着色（**带背景色的小方框**，浅色方框用柔和色 + 深色字、深色主题用暗柔和色 + 浅色字；再点同色取消）；`双值`=给所有双值格候选设候选色 `white`（白色背景方框；同一数字在行/列/宫恰 2 格候选，不是 2 候选格；B 键）；`双色`=先选起始格、A/B 两色（默认蓝/橙，点 A/B 再点色块换）只涂该格强关系网（同格 2 候选/同数字共轭对 BFS 交替；网内覆盖、网外保留）；`双值` 不覆盖已有其它候选色；用标准色名（含 white）存 `candColors`，预览/快照/侧栏实时同步都保留，不改 stateId。
- **填数自动消候选**：每次填数（点数字/键盘/多选批量）都会在**同一步**里清掉同行、同列、同宫（经典）或同行、同列、同色区组（混沌）中该数字的候选；同一格候选也清掉。不再出现“有时候消、有时候不消”。候选被删时相关候选色与链同步剪掉。当前候选表若来自粘贴卡/旧快照仍可能有历史失效候选，`:analyze` 仍会检查。
- **链 `L`（点候选数字画链，强弱可选）**：按 `L` 后**直接点候选数字**（盘面 3×3 小数字，命中区为该候选的 1/3 格）——先点起点候选（蓝色圆环），再点终点候选加链并前移起点，可连续延长；再点起点取消；`0`/清除清空。工具栏选项为 **`强链` / `弱链` / `自动` / `清除`**：
  - **强链（实线蓝、加粗）**：同格恰 2 个候选的两个候选（不同数字），或同数字在同行/列/宫（混沌为完整同色组）中恰有 2 个候选位置（共轭对）；
  - **弱链（虚线橙）**：同格任意两个候选，或同数字互为 peer；
  - **自动**（默认）：满足强链条件就画强链，否则弱链；
  - 手动点 `强链` 但该对按当前候选不满足强链时**拒绝并说明原因**（例如“同行/列/宫中有 3 个候选位置”），不会画错；`弱链` 对强链对也允许。起点与第二个候选完全不相关时把起点移到新候选，方便另起一条链。
  链存 `links`（端点可同格不同数字），候选被删/被填时自动剪掉；不改 stateId。
- **多选 / 触控 / 笔（Phase 0，2026-12-26；长按部分 2026-12-27 晚已取消 → 见「点选优先」节）**：**长按＝一次性多选**（不触发 `多选` 状态/不写 `multi:true`；按下/拖动期间不切高亮；Phase 0.1 起未拖动松手=慢轻点会切高亮）：鼠标/触摸按住 500ms 后以该格新建选区，继续拖动＝按指针经过格**逐格加选**（不插值、回头不取消；不再拉矩形），松手保留；下一次普通点/笔点＝重置单选；长按已填格不再被「高亮切换取消多选框」清空（旧 bug 已修）。**笔按下即选**（`pointerType==='pen'`）：按下当前格立即出选区/轮廓，按住拖动逐格加选（一次性、不切高亮），笔点已填格仍经 click 切高亮。**`多选` 开关**仍是持久 state：点格勾选/取消；**按住拖动＝逐格加选**（鼠标/触摸/笔一致，不再拉矩形）；`Escape` 退出并清选择。**Shift+点击矩形**保留为电脑端纯选择快捷方式；`Ctrl/Cmd+点击` 纯选择；普通点已填格仍切高亮。**触屏**：长按后拖动涂抹加选；快速手指拖动＝手动滚页（盘面 `touch-action:none`）；鼠标快速拖动不选框。**防误触**：笔优先（笔按下期间及后 ~450ms 忽略 touch）、手掌大接触（`width/height > 56px`）忽略、多指按住第二指取消挂起手势并丢弃两指 click、`pointercancel` 收尾、忽略 touch 抬起后 520ms 内 click 丢弃。**视觉**：选中格浅蓝底（活动格更深）+ **合并外轮廓** `[data-sb-selection-outline]` + 活动格同行/列/宫（混沌：行/列/同色组）**peer 淡底** `[data-sb-peer]`（**2026-12-27 晚（续四）已移除 peer 淡底**：用户反馈整屏发灰、更关注同数字高亮；保留选区 rect/合并外轮廓/同数字高亮）。**高亮切换规则**：只有 `多选` ON 的框会在高亮数字实际变化时取消（多选按钮保持 ON）；一次性/Ctrl/Shift 纯选择**不**被高亮切换清空——填数/候选/着色后选区保留。**持久化**：一次性/修饰键选区 2+ 格存草稿 `ui:{selection,multi:false}`、快照/current-card/live `selection`+`multi:false`、tag `[cells]`、`apply` 携带；1 格一次性瞬态；`多选` 按钮状态才是持久 `multi`。`清除/0` 清高亮+选区；`Escape` 清选区/退出多选保留高亮；普通空格单选仍点外清空。详见文末「2026-12-26 晚：触控 / 手写笔 Phase 0」与 `docs/touch-stylus-interaction.md`。
- **经典盘**：网页 8 页签 `填数/候选/着色/高亮/链/候选色/双色/工具`（续二十：ALS 一级页签去掉；`工具` 页签放原来 ALS 的位置（最后）、快捷键 `F`；ALS 是工具页签里的第 5 个键，点它进 ALS 构建/查看；DSH 聊天卡/右侧栏不传 `logicTools` 仍 8 页签：填数/候选/着色/高亮/链/候选色/双色/ALS（`F`=ALS）；无边界；`T` 在经典盘忽略），快捷键 **`Q/W/E/R/A/S/D/F`**（续十四改 + 续二十 `F` = 工具、`G` 退役；DSH 仍 `F` = ALS；混沌盘 `边界` = `T`）；信息行快捷：**`Z` 撤销 / `X` 双值 / `C` 自动1 / `V` 多选 / `B` 重做**（续十七改；XY 高亮 = `Y`，高亮页签内）；工具页签只有 5 个主键 数对/数链/翼/鱼/ALS（+清空所选）；**续二十起先选候选数再点工具（不选不查找、只判所选候选组合、命中不圈整盘 pattern 框、不自动补候选）**，见续二十；`着色`/`候选色`/`链`/`双色`/`ALS` 均为自由标注，Host 校验不报错，但快照/current-card/侧栏 live 会携带 `links` / `candColors`，`:analyze` 不当作规则错误，`:hint` 可参考用户画的链。
- **快照/实时状态**：`links` / `candColors` 是可选字段；`stateId` 仍只由盘面数字/候选/格子颜色/边界/框/提示等规则数据决定，画链/候选色/高亮**不改 stateId**（候选色统一为背景色小方框：9 色 + `white` 双值格白框 + 强关系双色 A/B 两色（默认 blue/orange；可点 A/B 再点色块换））；只改标注时 `edited` 仍为 true、tag 不变。`lint` 已允许这两个字段；Host `snapshotToCard` / `buildLiveStateFromSnapshot` 透传给侧栏与恢复。
- **测试**：`npm test` 全过（`test/run.mjs` 新增候选端点链/双值格强链/显式强弱/自动清理/候选色/多选/自动高亮渲染断言；`test/classic.test.mjs` 新增经典六页签 + 候选端点链 + 自动清候选 + 快照断言；`test/vibe.test.mjs` 见下一节）；`node ui-check/run.mjs --classic` **45/45 + 10 图**（当时；现 48/48 + 12 图，含高亮共用状态/XY 双候选格、候选数着色背景框/双值归 K 白框（不覆盖其它色）/强关系双色（起始格+A/B 两色）/高亮保持/侧栏减边距、链的候选点击/自动同格 2 候选强链/手动弱链与强链/错误拒绝、填数自动消候选、真实鼠标候选色、拖框多选、**多选/高亮失焦保持 2 项**、暗色侧栏、vibe 自动引用 8 项）；默认 `node ui-check/run.mjs` **6 runs/60 checks/6 图 + 3/3 pin + 3/3 sidebar**。

### sudoku.coach 技巧目录 + 快思考脚本工具（2026-12-21）

- **学自 sudoku.coach 教程**：从官网 sitemap 的 45 个 learn 页面 + 官方简体中文翻译表 `transClient/zh-cn.json` 整理出 **47 条技巧**（EN 官方名 + 中文官方译名 + 常见别名/用户术语 + 层级 + 教程链接 + 中英文说明）。官方译名例：`X-Wing` = X翼（二阶鱼）、`Swordfish` = 剑鱼（三阶鱼）、`Jellyfish` = 水母（四阶鱼）、`Hidden Single` = 排除法、`Naked Single` = 唯一余数、`Naked Triple` = 显性三数组、`Skyscraper` = 摩天楼结构、`Two-String-Kite` = 双线风筝结构、`Y-Wing` = Y翼（XY-Wing 是常见别名）、`W-Wing` = W翼、`BUG+1` = BUG（全双值坟墓）+1、`X-Chain` = X链（同数链）、`XY-Chain` = XY链（进阶Y翼）…
- **用户术语别名**：「三剑鱼」→ `swordfish`；「三数对」→ `naked-triple`（显性三数组）；「XY-Wing / XY翼」→ `y-wing`；「二阶鱼/三阶鱼/四阶鱼」「带鳍/退化」「显性数对/三数组/四数组」「隐性数对/三数组/四数组」「唯余」「区块」「摩天楼」「双线风筝」「起重机」「唯一矩形」「BUG+1」「标准链/AIC」「强制链/强制网」「西尾强制链」等都可解析；**最长匹配**避免「三数对」同时命中「数对」、「排除其它候选」里的「排除」不误命中排除法。
- **确定性检测器（32 个目录条目 / 30 个 detector）**：最后数、排除法（宫/行列）、唯一余数、显性/隐性数对/三数组/四数组、隐性数组、区块排除法（Pointing/Claiming）、X翼/剑鱼/水母、带鳍/退化 X翼/剑鱼/水母、摩天楼、双线风筝、起重机（Turbot 三链）、基础染色、X链（3/5 链强-弱-强）、XY链、Y翼、XYZ翼、W翼、唯一矩形 1/2 类（+通用入口）、BUG+1。**仅目录**（识别名字、暂无检测器 → `unsupportedTechniques` 回落主模型）：空矩形、WXYZ翼、UR3–6、3D美杜莎、AIC、强制链/短强制链/单元格强制链/区域强制链/强制网、西尾强制链、跨区数组。
- **脚本工具**：`dsh/plugins/sudoku-board/lib/techniques-catalog.mjs`（目录）、`lib/techniques.mjs`（检测器 + `matchTechniques`/`detectTechnique`/`findAllTechniques`/`resolveTechniques`/`parseVibeQuote`）、`scripts/techniques.mjs`（CLI）；**快思考入口**：
  ```bash
  node dsh/plugins/sudoku-board/scripts/techniques.mjs match --text '> [r4c8,r5c8@Mefr#369e2254]
  使用三剑鱼、组成了三数对（排除其它格子候选数）' --json
  ```
  自动从 `--text` 里的选区 quote 读 `references/<stateId>.json` + 选区，用**当前候选**验证点名技巧；返回 `{matched, allNamedMatched, selectionMatched, matchedTechniques, unmatchedTechniques, unsupportedTechniques, eliminations, placements, patternCells, ops, explanation, warnings, errors}`；`ops` 可直接给 `sudoku_board({action:'apply', base:<stateId>, ops})`；不成立时 `ops:[]`、不落盘。选区为准：技巧在别处成立但不在所选格 → `matched:false` + `foundElsewhere`。也支持 `--ref <stateId>` / `--state <file|->` / `--current` / `--selection` / `--auto missing|all|none` / `--clean`；子命令 `list/show/resolve/detect/match/find`；`SUDOKU_STATE_DIR` 可覆盖状态目录。混沌盘（MaEw 有 clues）明确拒绝；经典 9×9 适用。
- **真实 Mefr 盘实测**（`references/369e2254.json`，选区 `r4c8,r5c8`）：`match` 命中**三数对**——第 8 列 `r4c8,r5c8,r6c8 = {1,8,9}`，排除 `r1c8:8`、`r1c8:9`、`r2c8:9`、`r8c8:9`（`ops` 两条 `removeCandidates`）；**三剑鱼不成立**（当前候选没有 3×3 鱼）→ `allNamedMatched:false`，回复只对成立的三数对 `apply` 并说明三剑鱼没找到；`warnings` 同时列出 10 个与已填冲突的失效候选。
- **惰性/封闭模式（成立但无可排除项）**：`references/87853f95.json`（选区 `r4c8,r5c8,r6c8`，候选 `[1,8,9]`/`[8,9]`/`[1,8]`）说「三数对」→ `matched:true, inert:true, allNamedMatched:true, eliminations:[], placements:[], ops:[]`（第 8 列其它格已无 1/8/9、第 6 宫其它格全填）；回复「三数对成立，但已无可排除项，盘面不变」，**不调用 `apply`**；`warnings` 提示 `r5c8:8` 与已填 `r5c5=8` 冲突。`naked/hidden pair/triple/quad/hidden-groups` 支持惰性匹配：无选区或 `find` 只报有排除的活跃模式；带选区时保留与选区相交的惰性模式；同覆盖优先活跃、选区覆盖优先于别处实例，避免把别处的排除套到选区上。
- **验证**：当时 `npm test` **7 个测试文件全过**（新增 `test/techniques.test.mjs`：目录/译名/别名解析、全部已实现检测器的合成盘断言（含带鳍鱼不误删鳍宫外、摩天楼双向、BUG+1 完整 81 格构造、基础染色同色冲突/见两色、XY链）、选区严格性、`match` 多技巧句、`--auto`/失效候选、混沌盘拒绝、仅目录回落、CLI JSON 契约/quote 自动加载/缺 reference 退出码）；真实 Mefr reference 手工验证见上。默认/经典 UI 测试不受影响（`6 runs/60 checks + 3/3 pin + 3/3 sidebar`；`--classic` 当时 43/43 → 失焦修复后 45/45 + 10 图）。**现 `npm test` 8 个文件**（+`test/fastthink.test.mjs`）。
- **P1 更新（2026-12-21 晚）**：`llm/stream` 快思考拦截、会话开关、`sudoku_fast_think` 工具已接线，见下节；**仍未做**：轨迹聚类/`suggest`/`propose`/`approve`/`rollback`、从 trace 学习新别名（P2 自进化）、`记录`/`回溯` 内置快命令、原地更新当前卡。原脚本/库现在是快路径的确定性执行层。详见 [`docs/sudoku-coach-techniques.md`](docs/sudoku-coach-techniques.md)。

### sudokuagent 快思考（前台）+ 产品分析/开发（后台）（2026-12-21 晚）

用户需求：「**产品分析和开发放后台，sudokuagent 放前台，快思考加快响应时间**」。落地为「前台一个 sudokuagent + 后台 Agent Teams 异步产出」：

- **前台 sudokuagent**：插件在 `llm/stream` 拦截高置信度数独回合，本地完成「解析 → 技巧/命令验证 → `applyAction` 校验落盘 → 新卡/短答」，**不调主模型**；主模型作为慢路径/回落。`agent:'sudokuagent'` 是来源标记（日志与 `（快思考·…）` 来源行）。
- **后台 Agent Teams**：`product-analyst` 产出 [`docs/product-fast-think-architecture.md`](docs/product-fast-think-architecture.md)（产品分析、用户旅程、指标、前后台分工、决策表/延迟预算、风险）；`dev-docs` 更新抗失焦/计数文档；Lead 实现与集成。后台会话不进 `llm/stream`、不改线上盘面、不阻塞用户回合。
- **新增文件**：`dsh/plugins/sudoku-board/lib/fast-think.mjs`（纯 planner：`classifyFastText` / `planFastTurn` / `findCurrentUserText` / `isInjectedUserText` / `describeFastCandidate`）；`test/fastthink.test.mjs`（planner + fake Host `llm/stream` 集成）；状态 `fast-think-sessions.json` + `fast-think-log.jsonl`（`~/.dsh/state/sudoku-board/`）。
- **Host 接线**（`index.js`）：`inject` 加 `commands`/`llm`；`ctx.on('llm/stream', …)` 返回 async generator（命中 `yield* synthesizeTextChunks(reply)`，未命中 `yield* next()`）；`/sudoku-fast-think on|off|status`（按 session 持久化）；`sudoku_fast_think` 工具（`status`/`explain`/`log`/`enable`/`disable`）。
- **会话策略**：显式 on/off 优先；未显式设置时，**已有数独状态**（本会话 live/sidebar 或该 session 的 reference）自动开启，否则关闭；子代理会话没有数独状态 → 不拦截；`SUDOKU_FAST_THINK=off` 可全局关。
- **命中范围**：
  - **引号 + 技巧**：脚本 `matched:true` 且活跃 → 本地 `apply`（`removeCandidates`/`fill`）→ 依据 + 未命中提示 + 新卡 fence；`inert:true` → 纯文本「成立，但无可排除项，盘面不变」，**不 apply、无卡**；`matched:false`/选区不匹配/仅目录（`unsupportedTechniques`）/问句/长文 → 回落主模型。**混名句**（三剑鱼+三数对）：至少一个命中且都已实现 → 应用命中项并写「未命中：三剑鱼：当前候选上未找到，未应用」；若含仅目录/unsupported 或全不中 → 整句回落。
  - **内置短命令**：`清理失效候选`、`全标候选`、`重标候选`、`填 rNcM=d`（可多个；`把 rNcM 填成 d`）、`删除所选候选 3、5`（需 quote；`把所选格的候选 3 删掉`）、`撤销`、`下一步`/`提示`（仅 last-digit / hidden-single / naked-single 一步提示，不代填）、`检查`。
  - **写命令校验失败**（如改给定/重复）本地报「未执行：…」，不回落；**技巧 apply 失败**回落主模型；`撤销` 仅在「当前 live 恰为最近一次非 restore apply 的结果」时自动执行，否则本地说明「暂时无法自动撤销」，不误删手工改动；`下一步` 无单数时回落。
- **安全/正确性**：仅拦截 agent-loop 请求（`purpose===undefined`、frozen、含 sessionId/messages）；`findCurrentUserText` 要求从末尾跳过**同一回合的透明注入**（`<system-reminder>`、time-context、skill catalog、`<runtime-…>`）后**第一条非注入消息必须是 user** → tool continuation / assistant-after-user / 结构化 tool-result 不拦截；**终止型注入**（`background job …`、`Background subagent … finished`、`Agent … sent a message:`、compaction checkpoint）视为由通知触发的新请求 → 直接 `''`，绝不回退到更早的真实 user 文本重跑已快思考过的命令；`signal.aborted` 直接返回（不回落、无 chunk）；无 quote 写命令**只读本会话**的 live/sidebar（不跨会话、不回落全局 live）并以该 `stateId` 为精确 `base`，不让 `current` 误选更新的旧 reference；本会话无盘面 → 回落主模型（不写别的会话盘面）；无 quote 的 `删除所选候选`/问句/无仅目录技巧回落；不读解、不剧透；日志只记规则/stateId/ms/前 80 字。
- **验证**：`npm test` **8 个测试文件全过**。`test/fastthink.test.mjs` 覆盖：planner 分类/回落/惰性/混名、no-op（删除不存在候选/已填同数字/重标无改动 → 无卡 + 日志 `noop:true`）、成功命令透传既有失效候选 warning（短答 `提示：…` + 新卡）、fake `llm/stream` 命中不调 `next()`、未命中/问句/仅目录/缺 reference/选区不匹配/apply-failed/工具续步/abort 回落或直返、终止型通知不重跑旧快命令（真实 `Background subagent …`/`Agent … sent a message:`/checkpoint 形态）、真实 `apply` 落盘 + 新卡 fence + 引用/实时状态更新、clean/fill/remove/auto/undo/next/check、写命令本地错误、「最新 reference 比 live 新」竞态下仍用 live、无本会话盘面不跨会话写、手工改盘后撤销不误删、子代理会话不拦截、显式 on/off、`/sudoku-fast-think` 命令、`sudoku_fast_think` 工具、日志字段（含 `noop`）；`host/backtrack/classic/vibe` 测试的 fake ctx 同步 fast path。本机 fake Host 无写盘 no-op clean 30 次 **p50 0.27ms / p95 0.67ms**（不含浏览器渲染；真实回合 `ms` 以 `fast-think-log.jsonl` 为准）。真实当前会话（live `71d5fe47`）`sudoku_fast_think status` 报「自动开启」；`explain` 真实 reference `87853f95` 三数对 → 「成立但无可排除项，无卡」；插件 disable→enable 激活成功。快思考轮 UI 未改（当时经典 `45/45 + 10 图`）；随后双值格/高亮保持 → `47/47 + 11 图`；再后来候选数着色改背景色小方框、双值移入候选色 K、新增强关系双色 → `48/48 + 12 图`；再 +双值跳过其它色/双色起始格+A/B 两色/侧栏减边距 → **`49/49 + 12 图`**、默认仍 `6/60 + 3/3 pin + 3/3 sidebar`。
- **边界/后续**：P2 自进化（轨迹 → 候选配方 → 用户确认 → 启用/回滚）、`记录`/`回溯` 快命令、`下一步` 的非单数技巧、更细的指标采集（product 文档 §5）仍待做；真实用户回合的第一次快路径命中会在 `fast-think-log.jsonl` 留下 `mode:"fast"` 记录，可据此看实测延迟与命中率。产品与架构详见 [`docs/product-fast-think-architecture.md`](docs/product-fast-think-architecture.md)；实现细节与后续见 [`docs/vibe-sudoku-fast-think-design.md`](docs/vibe-sudoku-fast-think-design.md)。

### 解题候选：sudoku.coach 官方 hint + HoDoKu 拆解（2026-12-21 晚）

用户指出「强制链/反证逻辑不干净」，要求拆 HoDoKu / sudoku.coach 求解器、都作为**解题候选**。落地：

- **`scripts/solvers/coach/next-hint.mjs`**：Node `vm` 直接跑官方 bundle（与线上同 hash 的本地镜像 `dsh/plugins/sudoku-live/public/sudoku-coach/`），复现官方两遍 hint（Pass1 全量候选只取 basic；否则 Pass2 在 user/full 候选盘面按注册顺序取第一个 finding）；`--mode user|full`、`--verify`（clean-room 强制网交叉校验，10/10 一致）、`--list-techniques`、`selftest.mjs` 42/42；拆解见 [`docs/solvers/sudoku-coach-solver.md`](docs/solvers/sudoku-coach-solver.md)。
- **`scripts/solvers/hodoku/`**：HoDoKu jar/源码 harness（`next-step.mjs` 或等价入口）：`getHint()` 按 `Options.solverSteps` 默认顺序取第一个非空技巧；拆解见 [`docs/solvers/hodoku-solver.md`](docs/solvers/hodoku-solver.md)。
- **`scripts/solvers/candidates.mjs`**：三引擎并列「解题候选」CLI（`coach` / `hodoku` / `ours`），`--ref 71064506 --mode user|full`；`ours` = `lib/techniques.mjs find` + `scripts/solvers/ours/forcing.mjs`（assume-true 单数传播强制链，仅兜底/复核），不再单凭自找「最短反证」当答案。
- **本盘面 `71064506`**：`user` 候选下官方 = **西尾强制链/网（Nishio Forcing Chain/Net，`jX10o`）→ 删 `r4c3:7`**（row 4 无 5，6 格网：`r4c3:7→r4c3:9F→r4c2:9T→…→r4c4:5F`，3 条链，目标 `r4c2:5/r4c3:5/r4c4:5`）；HoDoKu = **ALS XY-Wing → 删 `r4c3:7, r4c3:8`**；`r4c1:2`（我的 11 步「格空」反证）**不在官方 `jX10o` 候选里**。`full` 候选下官方 = 隐性数对 → 删 `r4c4:7, r6c5:1`；HoDoKu = Locked Candidates Pointing → 删 `r2c1:7`。快照演化（`6a03d54b→4c8871bc→b2f333da→95afc6ec→71064506`）逐条对上官方提示（Finned Swordfish → AIC `r4c3:2` → AIC `r7c2:2` → AIC `r9c2:2` → Nishio `r4c3:7`）。
- **文档**：[`docs/solvers/README.md`](docs/solvers/README.md)（入口/三引擎/候选模式/hint 约定）、[`docs/solvers/mefr-71064506-candidates.md`](docs/solvers/mefr-71064506-candidates.md)（本盘面三引擎对照 + 干净版 Nishio 推导 + 我上一轮哪里不干净）。不剧透完整解。

### HoDoKu ALS XY-Wing 作为提示 + 专属 notation（`als` 注解层，2026-12-21 晚）

用户选择把 **HoDoKu 的 ALS XY-Wing 作为下一步提示**，并指出插件现有 notation（links / candColors / twoNets）表达不了 ALS XY-Wing；因此新增独立注解层 **`als`**（A/B/C 组 + X/Y 受限公共候选 + Z + 目标格）。设计、schema、Host 校验、HoDoKu 映射、视觉规范与限制全文见 [`docs/solvers/als-notation.md`](docs/solvers/als-notation.md)。

- **数据层**：`als:[{type:"als-xy-wing", groups:{A:{cells,digits},B,C}, rc:[{id:"X",digit,between:["A","C"]},{id:"Y",digit,between:["B","C"]}], z:[…], targets:[{cell,digits}]}]`；**注解**（不进 `stateId`；进 snapshot / current-card / live / reference / draft / `annotationsSignature`；不随目标候选删除而 prune——提示应用后幽灵叉删仍要显示）。Host `apply` 强校验：每组 N 格 N+1 候选且 `digits` = 当前候选并集、三组不交；X 只连 A–C / Y 只连 B–C 且两侧出现两两互见；z ⊆ A∩B 且非 RC；目标格在 A/B 外（可在 C）且看见 A/B 中该数字**全部**出现；目标候选允许已删。新 ops：`{op:"als",notation}`、`clearAls`、`clearTwoNets`、`clearFills`（后两个为干净提示卡新增）。
- **视觉记号**（A 蓝 / B 绿 / C 紫；金 X/Y；红 Z/目标；暗色有亮色变体；`data-sb-als-*` 供测试）：A/B/C 组内空格画圆角框 + 淡底 + 大字母水印（在候选**下层**）；X/Y 每处出现候选画金框 + 右上角**实心金 X/Y 徽标**（在候选**上层**；不画跨盘线，位置由图例两端格 + 同字母徽标表达）；A∪B 中 Z 数字候选画红框（10 处）；目标格红框，已删目标候选画虚线红框 + 幽灵数字 + 红色删除线（未删则红字 + 删除线）；棋盘下自动图例 `A r4c1468 {12578}` / `B r135689c3 {2356789}` / `C r2c124789 {2345679}`、`X=5 A–C 受限公共候选（r4c4 ↔ r2c4）`、`Y=9 B–C（r1c3 ↔ r2c2）`、`Z=7,8 红框`、`⇒ 删 r4c3:7、r4c3:8`、矛盾说明。工具条 7/8 页签不变（ALS 是 hint/agent 注解，不新增手工具；清除用 `clearAls` 或新提示；最多并存 4 条）。
- **ALS 工具页签 + 清除 + 带图说明（2026-12-22，回答用户「als 记号卡能隐藏吗？…加个隐藏标记的功能，应该 A B C 指定啥的吧」；第一版做成图例 chip 开关后用户纠偏「我的意思是做成和『填数』『双色』并行的工具不行吗」「名字就叫 ALS」）**：工具条新增 **`ALS` 页签**（与 填数/候选/着色/高亮/链/候选色/双色 并行，排在 双色 之后；**只在盘面有 `als` 记号时出现**，普通盘 7/8 页签不变、不出现空工具；快捷键 `A`；默认工具仍 候选）。选中后选项行 **9 个**（2026-12-22 追加 **`清除`**：只清 ALS 标注层，不动候选/填数/候选色/链/双色/假设记录；页签消失、`已改` 亮、`重做` 可还原；详见 [`docs/solvers/als-tool-guide.md`](docs/solvers/als-tool-guide.md)）：**`隐藏`/`显示`**（全 7 层；全隐时 label 变 `显示` 且 pressed）+ **`A` `B` `C`**（隐藏/显示该组：格子框+水印+该组里的 X/Y/Z 标记）+ **`X` `Y`**（金框+徽标两侧一起）+ **`Z`**（A/B 中 10 个红环）+ **`目标`**（目标红框+幽灵/红字/删除线）；`data-sb-option="als:hide|als:A|…|als:target"`、`aria-pressed`。`隐藏` 后盘面 0 个 ALS 记号，**图例回到只读并收成一行** `ALS XY-Wing · 标记已隐藏（在「ALS」页签点「显示」恢复）`（`data-sb-als-hidden`）；部分层关闭时图例仍展开、对应 chip 变半透明（`data-sb-als-legend-layer/on`，effective：X 需 A/C 至少一组开、Y 需 B/C、Z 需 A/B）。**全隐判定按实际能画出的记号**：X/Y/Z 只画在组内，`A=B=C=目标=off` 即全隐；切到该状态时归一化为 7 层全 off（`显示` pressed、各层选项 unpressed），再点 `显示` 全开。**纯视图**：`alsLayers` 在 BoardCard 内存（不进 draft/snapshot/current-card/live/stateId、不产生「已改」、不影响候选/填数/命中/工具条/选区/置顶缩放），刷新/新卡/新挂载默认全显，`重做`/`als` 清空重置；置顶浮层沿用显隐（编辑时工具条也有 ALS 页签/选项，无图例）；420 侧栏 8 页签一行、9 选项 5×2 固定高度（切工具盘面不跳），带完整图例盘面约 230px，`隐藏` 后图例收一行盘面变大。
- **HoDoKu 自动生成**：`HodokuNext.alsNotation` 从 `getAlses()`/`getEndoFins()`/`getFins()`/`getCandidatesToDelete()` 输出 `als`（ALS XY-Wing 步骤的 `restrictedCommons` 为空，X/Y 由 endoFins 归属反推：只在 A/C → X=5，只在 B/C → Y=9）；`next-step.mjs --text` 多一行 `als-notation:`；`candidates.mjs` 人读/JSON 带出；不可表达（双 RC 等）输出 `{"supported":false,"reason":…}`。本盘面：`A=r4c1468 {12578}, B=r135689c3 {2356789}, C=r2c124789 {2345679}, X=5 (A–C), Y=9 (B–C), Z=7,8 → 删 r4c3:7、r4c3:8`。
- **提示卡已落地**：`sudoku_board apply` on `@Mefr#d23164c4:record` → `clearFills, clearLinks, clearCandColors, clearTwoNets, clearAls, removeCandidates r4c3:7/8, als{…}` → **新卡 `@Mefr#dca55633`**（候选 146→144；旧链③填色/8 链/67 双值白框/2 双色网清空；只留 `als` + 干净候选；`undoStateId: d23164c4`；旧卡/旧快照保留全部旧注解，`apply base=d23164c4 ops:[{op:"restore"}]` 可回退）。目标格渲染幽灵 `×7 ×8`，提示应用后记号仍完整；`current-card`/`live` 已写 `dca55633`，旧 `sidebar` 刷新后载入。
- **逻辑**（用户候选）：若 `r4c3` 的 Z=7 或 8 为真 ⇒ Z 不在 A/B（`r4c3` 看见 A/B 中全部 Z 出现）⇒ A 必含 X=5（`r4c4=5`）⇒ C 的 `r2c4:5` 假；B 必含 Y=9（`r1c3=9`）⇒ C 的 `r2c2:9` 假；C 6 格 7 候选同时缺 5、9 → 只剩 5 候选填 6 格 ⇒ 矛盾。`Z` 不含 2：`r4c3:2` 已在 user 候选里被手删（full 下 `Z=2,7,8`，记号/校验同样支持；`r4c3:2` 渲染幽灵）。
- **2026-12-22 追加**：用户「ALS加上清除按钮。请问我现在怎么使用 ALS 工具呢？能加上一个说明吗？带图像的最好」→ 1) `ALS` 选项行 9 个：`隐藏/显示` + `A/B/C` + `X/Y` + `Z` + `目标` + **`清除`**（只清 `als` 标注层：A/B/C 框/水印、X/Y 金框/徽标、Z 红环、目标/幽灵/删除线、图例；不动候选/填数/候选色/链/双色/假设记录；`ALS` 页签消失回 7 页签 + 默认 候选；`已改` 亮；`stateId` 不变；`重做` 两步还原原卡 ALS；`清除` 立即生效无单独撤销）。2) 带图使用说明 [`docs/solvers/als-tool-guide.md`](docs/solvers/als-tool-guide.md)（嵌入 760/420/隐藏/清除截图：能做什么/不是构建器、记号从哪来、9 选项逐项、三步用法、`隐藏` vs `清除` vs `重做`、FAQ、限制/下一步）；`ui-check --classic` 现 **62/62 + 23 图**（新增 `classic-mefr-als-cleared-760.png`：清除后 ALS 0 记号/无图例/7 页签/候选 10 选项，候选色绿框 + 弱链保留，`已改` 亮 + 反馈；`重做` 后 16/4/10/2 与 ALS 页签回来、`已改` 灭；760 探针另加 r1c2:4 绿框 + 弱链作为“只清 ALS”证据）；`npm test` 10 文件全过（classic 单测 9 选项/`清除` 回调/tooltip；UI 9 选项 5×2）。
- **快捷键角标（2026-12-22 追加，用户「工具右上角加上对应什么快捷键，比如『填数』对应 Q」）**：每个工具页签右上角加小字快捷键 **`data-sb-tool-key`**（填数 Q / 候选 W / 着色·颜色 E / 边界 R / 高亮 H / 链 L / 候选色 K / 双色 T / ALS A；**续十四（2026-12-28 下午）改为 Q 填数 / W 候选 / E 着色·颜色 / R 高亮 / A 链 / S 候选色 / D 双色 / F ALS / T 边界〔仅混沌〕**——QWER+ASDF 两排，旧 H/L/K/T 不再切工具），信息行 **`假设` / `双值`** 也加 **`data-sb-quick-key`** S/B；`keyBadge` 是真实 `span[aria-hidden]`、绝对定位在按钮右上角（`position:relative` + 非对称 padding，不增加高度/点击区域，紧凑 8px / 大号 9px，active 继承文字色、opacity .66）；不占位、不改点击/选项；按钮文本现在含徽标字符（如 `填数Q`、`假设S`），测试取标签要读直接文本节点（`childNodes` 文本）或 `data-sb-tool-key`；`ui-check` 在 ALS 760 断言 8 页签 keys `Q/W/E/H/L/K/T/A` + 标签仍为 `填数…ALS`，假设 760/420 断言 `假设[S]`/`双值[B]`；单测 `classic.test.mjs`/`run.mjs`/`assume.test.mjs` 覆盖；计数不变 **62/62 + 23 图**（截图已带角标）；`npm test` 10 文件全过。
- **文档/测试**：[`docs/solvers/als-notation.md`](docs/solvers/als-notation.md)、[`docs/solvers/als-tool-guide.md`](docs/solvers/als-tool-guide.md)、[`docs/solvers/README.md`](docs/solvers/README.md)、[`docs/solvers/hodoku-solver.md`](docs/solvers/hodoku-solver.md)、[`docs/solvers/mefr-71064506-candidates.md`](docs/solvers/mefr-71064506-candidates.md)；`npm test` 10 文件全过（`test/classic.test.mjs`：ALS 数据/归一化/非法项/注解不改 stateId/渲染 16 组+4 RC+10 Z+幽灵/未删红字/暗色/图例/**标记层逐层过滤 + 只读图例 effective 变暗/全隐提示行 + ALS 页签条件出现（7 vs 8 tabs）/8 选项/`隐藏`↔`显示`/部分隐藏 note/全隐归一化/侧栏 5×2 列/`/A` 提示**；`test/vibe.test.mjs`：从 fixture 反推 `71064506`、带旧注解 `d23164c4`、干净提示卡 apply→`dca55633`、卡/reference/live/current 带 `als`、各类非法记号拒绝、full `Z=2,7,8`、`clearAls`/`clearTwoNets`/`clearFills`）；`ui-check --classic` 在 ALS notation 4 项/5 图基础上新增 **2 项 ALS 工具页签检查 + 4 张截图**（含 `classic-mefr-als-cleared-760.png`）（并在侧栏 760/420 项内验证 ALS 页签/8 选项 5×2/切工具盘面不跳/`隐藏`→提示行/`显示`→恢复）（`classic-mefr-als-hidden-760.png`、`classic-mefr-als-hide-groups-760.png`、`classic-mefr-als-hidden-420.png`）→ **2026-12-22 现 `PASS: 62/62 classic checks, 23 screenshots`**（含假设模式 2 项/2 图、ALS 清除 1 图；此前 60/60 + 20 图、58/58 + 17 图、49/49 + 12 图为更早计数）；默认 MaEw 仍 `6 runs/60 checks/6 图 + 3/3 pin + 3/3 sidebar`（链页签期望已修正 4→6）。
- **限制**：无手动画/删 ALS 的 UI（有 `ALS` 工具页签做显隐；清除用 `clearAls` 或新提示）；用户改候选/填数后记号不会自动更新/剪枝（幽灵须保留；RC/Z 出现格按当前候选实时推导，旧记号可能变旧 → 重新 apply / `clearAls`）；置顶浮层不显示图例（编辑时工具条有 ALS 页签/选项，沿用当前显隐）；420 侧栏带完整图例时盘面约 230px 宽，ALS 页签点 `隐藏` 后图例收一行盘面变大；仅单 RC 的 ALS XY-Wing。

### 假设 / 试数模式（`assumptions` 注解层，2026-12-22）

用户看完强制链解释后问：「强制网本质就是假设法之后遇到矛盾了。请问能加上假设法的工具吗？其实就是特殊的“填数”工具，只是撤销也带记录，填充和撤销在记录里不是抵消」。按推荐默认落地（用户回「听你的」）：

- **入口**：信息行/页签行在 `双值` 前新增 `假设` 开关（`data-sb-assume-toggle`，快捷键 `S`；**不是新页签**：普通盘仍 7/8 页签、带 ALS 仍 8/9；快捷提示 `…切工具 · B 双值 · S 假设`）。开启后自动切到 `填数` 页签，选项变为 **1–9 + 撤销 + 撤销假设**（11 项；关闭时仍 `1–9 + 清除` 10 项）；`Backspace/Delete/0` 清除所选填数（计 `clear` 步骤，可撤销）；`重做` 一并清掉记录并退出假设模式；关掉开关且无进行中假设即回普通填数。
- **特殊填数语义**：假设模式里 1–9 填的是「假设/推导数」——没有进行中的假设时第一次填数开始一条 trial（单元格非给定即可；自动清同行/列/宫或混沌同色区里该数字的候选，与填数一致）；之后 1–9 都是这条 trial 的推导填数（`fill`）；`撤销` 回退最后一步（填/清），`撤销假设` 一键回到 trial 开始前的盘面（values + candidates + 注释都还原）；多选时一次只对主格生效并在反馈里说明。
- **视觉**：假设填入的数紫色（`data-sb-assume="assume"` + 右上角 `假` 徽标）；trial 内推导填入的数紫色浅一档（`data-sb-assume="derive"` + `推` 徽标）；trial 格淡紫底（`data-sb-assume-tint`）；`reverse` 游戏：普通填数/用户填数仍是蓝色，不受影响。撤销/回退后盘面不画任何假设记号。
- **自动矛盾检测**（每次 trial 操作后）：① `duplicate`：同行/列/宫（混沌：行/列/同色组）出现重复数字 → 冲突格红圈 + 淡红底；② `no-candidates`：trial 开始前有候选标记的格，现在候选被清空 → 红圈；③ `no-place`：某单元（行/列/宫；混沌行/列/同色组）里所有剩余空格在 trial 开始时都有候选标记，且某数字已无处可放 → 该单元剩余空格红色虚线框。候选相关判定只统计 trial 开始时带候选标记的格（新盘未标候选时不会误报）；被显式 `clear` 的空格不会误报 `no-candidates`。note 行显示 `假设中 r1c2=6（N 步 · 矛盾：第1行数字 5 重复：r1c1、r1c2）`。
- **append-only 假设记录（填充和撤销不抵消）**：`assumptions: [{id, status:"active"|"contradiction"|"undone", outcome?:"contradiction"|"manual", start:{cell,digit}, steps:[…], base?}]`。`steps` 依次追加 `assume` / `fill` / `clear` / `undo{of}` / `rollback{reason,detail?}` / `contradiction{kind,cells,detail,…}` / `resolved`；`撤销` 追加 `undo`、`撤销假设` 追加 `rollback`，不删除也不抵消先前事件；多条 trial 依次累积（`a1`, `a2`, …；最多 24 条）。`base` 只在 trial 进行中保存（撤销/回退与刷新后继续撤销的还原点），关闭后删除。
- **持久化/agent**：`assumptions` 是注解层（**不进 `stateId`**；但 trial 进行中的 `values` 含假设填数，所以进行中的 stateId 会变；回退后回到原 stateId）。随 `snapshots/`、`current-card.json`、`sidebar*.json`、`live*.json`、`references/`、草稿与 `apply` 结果往返（Host `snapshotToCard`/`buildLiveStateFromSnapshot`/`stateSignature`/`vibe-ops` 均已透传；`validateSnapshot` 忽略该注解）。`assumptions` 记录本身也算 `edited`（回退后 tag 回到原 stateId、仍显示 `已改`）。点 记录/分析/提示 时：进行中的 trial 快照带假设填数 + `base`；回退后的快照带原 stateId + 完整记录（含矛盾与撤销事件），agent 可据此看到「试了什么、推到哪、矛盾是什么、如何撤销」。`重做` 会清掉记录。
- **测试**：`npm test` 10 文件全过（新增 `test/assume.test.mjs`：reducer/矛盾/撤销/回退/append-only 记录/`stateId` 不变/`makeSnapshot`/`parseSpec`/`normalizeEditorState`/`renderBoardSvg`/toolbar；`test/host.test.mjs`：snapshot→snapshot/reference/current-card/sidebar/apply 都保留 `assumptions`）；`ui-check --classic` **62/62 + 23 图**（新增 760/420 两项 + `classic-mefr-assume-760.png`、`classic-mefr-assume-420.png`、`classic-mefr-als-cleared-760.png`：假设开关/11 选项/假推角标/自动消候选 144→132→122/撤销后回到 a1 盘面/撤销假设后回到原 stateId+记录/`记录` 快照含 a1 四步/重复红圈 `r1c1,r1c2`/a2 矛盾记录/关闭后回 10 选项；420 信息行与 11 选项 fit 无溢出）；默认 MaEw 回归不变（6 runs/60 checks/6 图 + pin/sidebar）。
- **边界/限制**：一次只支持一条进行中的 trial（trial 中再填 1–9 是推导填数，不是第二条假设；要换假设先 `撤销假设`）；不做自动传播/自动填单（手动填 + 自动消候选 + 自动报矛盾；需要第 18 步强制链请用 `docs/solvers` 的工具或手动推）；trial 进行中切到其它工具可正常编辑，但只有假设模式的填/清计步与可撤销（回退仍会还原到 trial 前 base）；多选只取主格；`撤销假设` 后盘面回 base 但记录保留，需要清记录用 `重做`；刷新后的单步撤销由 `base + steps` 重放重建（要求 trial 内只有假设模式的填/清步骤；期间若混入其它工具编辑，重放可能与当前盘面有偏差，此时用 `撤销假设` 最稳）。

### 候选数着色 = 背景色小方框 + 双值归 K（white，不覆盖其它色）+ 强关系双色（指定起始格 + 两色）+ 高亮保持 + 右侧栏减边距（2026-12-21 晚）

用户先后要求：①「标注所有双值格，可以加白色背景方框…」；②更正「我说错了，应该是候选数着色。现在这个ui是对的，但是应该属于着色的逻辑」；③「另外新增功能，候选数强关系双色着色。候选数着色，应该是一个带背景颜色的小方框。」；④「双色强关系网的功能，我需要指定起始格子，以及用哪两种颜色对吧」；⑤「有其它颜色的格子，双值格就不要再覆盖了。」；⑥「右边栏插件，卡片边距再小一点，这样盘面能再大一圈，手机上能看得轻松一点」。另有前一条高亮保持「多选的时候高亮不要被消除掉…」。落地如下：

- **候选数着色统一为「带背景色的小方框」**（不只是双值格）：`候选色`（K）的 9 个色块 + `white` 全部画成候选数字后的圆角小方框（`rect[data-sb-cand-box]`，`data-sb-cand-box-color` 标色名；`data-sb-cand-color` 标在字上）。浅色主题：方框填充 = `SOFT` 柔和色（blue `#86c2f6` / orange `#f7b96b` / red `#f09088`…），字用深色 `#16202c` + 800；深色主题：方框填充 = `SOFT_DARK` 暗柔和色（blue `#244f86` / orange `#9f4f1c`…），字用浅色 `#f8fafc`；白框恒 `#ffffff` + 深色字。高亮（数字/XY）压在带框候选上时，字保持可读色、方框描边改 accent（`#0b4fbd` / 深色 `#93c5fd`，1.8px），白框+高亮仍用 accent 字；整格 tint/环仍由高亮层负责。**候选色语义不变**：`candColors` 逐候选存储（`{cell:{digit:name}}`），既存快照/current-card/侧栏 live，候选被删/被填时剪掉，`:analyze` 忽略、不改 `stateId`；`清除` 清全部候选色（含白/蓝/橙/绿…）。
- **双值格（bi-local / 双位 / 共轭对）归入候选色，且不覆盖其它颜色**：定义仍是**同一个数字**在**行 / 列 / 3×3 宫**（混沌盘为行/列/同色区）中恰好只有 **2 格候选** → 这两格的该候选数字是双值格；**不是**「候选数只剩 2 个的格」（那是 `XY` / 双候选格）。`候选色`（K）页签在 9 色块与 `清除` 之间新增 **`双值`**（`data-sb-option="candcolor:bilocal"`；K 选项 9+**双值+双色**+清除 = **12**，不新增选项），快捷键 **`B`**（在 K 模式）。**已有其它候选色的候选直接跳过、保留原色，不再被白色覆盖**（`biLocalWhitePlan`：`target` = 未着色 + 已 white；`skipped` = 已有其它色）；只给未着色的双值格候选设候选色 `white` → 白色背景方框（`rect[data-sb-bilocal-box]` 同时带 `data-sb-cand-box`、`fill:#ffffff`；候选字 `data-sb-bilocal` 深色 `#16202c` + 800）；反馈会报「N 个已有其它候选色，保留未覆盖」。候选级、不整格填色、落 `candColors` 注解（快照/live 带 white，`stateId` 不变）；**响应式自动跟随**：开启 `双值` 后（偏好存 `localStorage['sudoku-board:bilocal-auto:v1']`，已有 white 的盘面/刷新后自动视为开启），盘面**任何候选/填数变化**都会自动重算白框：失去双值资格的候选自动移除 white、新成为双值且未着色的候选自动加 white、已有其它候选色的候选仍跳过保留（`syncBiLocalWhites` 纯函数 + `useEffect`，无变化时返回原引用不循环）；再点 `双值` 或按 `B` = 关闭自动跟随并移除全部 white（其它色保留）；`重做` 也会关闭自动；`清除` 清全部。`aria-pressed` = 自动开启或存在 white。与 `高亮` 完全独立：H+4/XY/0、选格/填数/多选不会清掉或覆盖白框；`高亮` 页签保持 **11 选项**（1–9 + XY + 清除），`highlightDigit` 仅 `0/1–9/'xy'`。
- **强关系双色着色（候选色 K → `双色`）：指定起始格 + 指定 A/B 两色**：`candcolor:two`（K 选项第 11 个）构建**强关系图**：节点 = 每个候选 `cell:digit`；强关系边 = ① 同格恰 2 候选的两个候选（bivalue）；② 同一数字在某行/列/3×3 宫（混沌：行/列/完整同色区）恰 2 格候选的两个位置（共轭对）。**必须先选起始格**（点选或 多选 的选中格；`r1c2` 里只有 4 参与强关系时，选 r1c2 = 以 r1c2:4 为起点）：只对**包含所选起始格内强关系候选的连通分量**按排序节点 BFS 交替涂两色（每个起始格内候选都是根，先到先得；孤立候选不涂）；**没选起始格** → 反馈「请先选一个起始格…」且不落盘；起始格内没有强关系候选 → 反馈且不改。**两色可指定**：默认 **冷蓝 `blue` + 暖橙 `orange`**（默认值见 `DEFAULT_TWO_COLORS`；对比清楚、色弱友好）；K 无选中时信息行/页签行出现 **A / B 两个小色块**（`[data-sb-two-slot="a"|"b"]`，不是 option，K 仍 12 项、手机 6×2 选项格不变）：点 A 或 B 再点一个色块即把该色设为该槽（同色互换；A/B 不能同色；`white` 只留给双值，不可选入双色对）；设置会存 `localStorage['sudoku-board:two-colors:v1']`；`双色` 按钮 title/note 显示 `A=蓝 / B=橙`。着色结果把所选起始格**可达的强关系网**写成 A/B 两色候选色（如蓝/橙背景框）；**网内覆盖**（含原有白框/其它候选色；强关系网必须完整交替，所以网内不跳过），**网外候选色/其它起始网的着色保留**；不同起始格/多选多个起始格可各自着色（并集）；`双色` pressed = 当前选中起始格可达网全部为所选 A/B 两色；再点只移除该网上的 A/B（网外与其它颜色保留）；`清除` 清全部；奇环仍 BFS 上色并在反馈/note 提示「奇环（N 条强链两端同色）」。与 `高亮`/`双值` 独立；无快捷键。用户示例：当前盘面 `r1c2:4` 起点 → 蓝 15 / 橙 13 共 28 个候选（`r1c2:4` 蓝，`r1c8:4`/`r2c1:4` 橙，`r2c7:4` 蓝…），网外 29 个白色双值格方框保留（已通过 `apply` 落到真实盘面 6a298aa0 供目检）。
- **高亮保持（sticky，保留）**：选空格（单选、一次性/多选加选、拖动逐格加选、笔按下、取消勾选）不清/不切高亮；长按/笔拖/多选拖动不切高亮；只有下一个高亮按钮、填数（→该数字）、选择已填数（→该数字）、`0`/清除 改/清；清值/撤销使值消失 → 回 0（XY 保留）；`Escape` 只清选区/退出多选、保留高亮；失焦/点外保持。高亮切换只取消 `多选` ON 的框；一次性/Ctrl/Shift 纯选择跨高亮切换保留（Phase 0）。
- **右侧栏减边距、盘面再大一圈**：右侧栏 `[data-sb-sidebar="ready"]` 外层 padding `12px 10px 20px` → **`5px 4px 7px`**；`sidebarMode` 卡片 padding `14px 16px 12px` → **`7px 5px 7px`**、圆角 16→**12**、标题下边距 9→**5**；侧栏 meta 条 margin `0 0 9px`→`0 0 5px`、padding 5/6→**2–3px**；工具栏上边距 8→**6**。实测：经典侧栏 420×700 盘面 `svg 360×342.8 → 394×390.8`（+34px 宽、+48px 高；约占屏宽 94%），760×760 侧栏 `svg 700×428.8 → 734×476.8`；卡片更贴边，手机窄栏盘面明显更大；紧凑/大号工具条固定 4 行、选项格、`多选` 等布局不变（默认 MaEw `sidebar @760/420/360` 和经典 sidebar 检查全过）。
- **验证**：`npm test` 8 文件全过（`test/run.mjs`：H 11、K 12、全色背景框、`white` 往返、`biLocalWhitePlan` 跳过其它色、`syncBiLocalWhites`（未着色加白/已有其它色保留/失双值移除/候选变化重算/无变化同引用/无双值移除全部 white）、`strongTwoColorPlan` 起始格/多选/空起点/自定义 pair、7 边奇环冲突、A/B chips 在信息行且 K 仍 12 项；`test/classic.test.mjs`：白/蓝/橙/绿框、候选色互斥、Mefr 强图起始格重根（r2c1 → 5 节点；r5c4 → 8s 对；r1c3 → 空）与自定义绿/紫、A/B chips/pressed/回调、快照 stateId 不变；`test/vibe.test.mjs`：`candColor white` Host op + 卡往返）。真实浏览器 `node ui-check/run.mjs --classic` → **`PASS: 49/49 classic checks, 12 screenshots`**（+`classic 双值格不覆盖其它候选色`；`classic 强关系双色` 重写为：无起始格提示、选 r1c4 只涂 2 个候选（r3c1/r3c2 不涂）、多选 r1c4+r3c1 涂满 4 个、A/B 改绿/紫、高亮 4 独立、再点取消；`classic 双值格（候选色）` 保留；`classic 候选色` 验蓝/红背景框；截图 `classic-mefr-strongcolor-760.png`（r1c4+r3c1 起始、蓝 2/橙 2、A/B 色块）、`classic-mefr-bilocal-760.png`、`classic-mefr-candcolor-760.png`、`classic-mefr-sidebar-420.png`（394×390.8）均已目检）。默认 MaEw 仍 `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`（K 期望仍 `colorOptions+2 = 12`；A/B 不是 option）。真机 Safari 未实测（纯 SVG rect + 小按钮，无新 API）。
- **边界/注意**：双值/双色按**当前候选**计算（未全标时可先说「全标候选」）；写入 `candColors` 后在候选被删/被填时自动剪枝；盘面变化后要重标需再点（双色对同一选中起始格再点=取消、再点=按新网重算；双值再点=取消、再点=重算）；`双值` 只跳过**已有其它候选色**的候选（不跳过 cell 填充色；cell 着色与候选色层互不影响）；`双色` 网内会覆盖（含白框/其它色，保证 A/B 交替完整），网外保留；不同起始网的 A/B 着色可并存，`清除` 一次清空（含 white/其它候选色）；奇环冲突只是着色提示，不是逻辑证明。**候选数着色 = 注解（落快照、不改 stateId）；高亮 = 视图（不落快照）。**

### 高亮/多选抗失焦：focus 丢了也不失效（2026-12-21 下午）

- **现象**：聊天卡片/置顶浮层里点工具条（尤其「多选」开关）或点输入框/卡片外时，`figure` 失焦会清掉选区/多选状态、工具条随之收起；Safari/WebKit 点工具条按钮时还可能先以 `relatedTarget=null` 触发 `blur`（click 还没落地），旧 `onRootBlur`/`onDocPointer` 直接 `clearSelection()` → 多选/高亮白点。
- **修复**：
  - **卡片内 pointerdown 后的 blur 视为内部焦点移动**：`rootPointerRef` + 600ms 窗口——点「多选」/工具选项/格子/tag 后的 blur 不再清选区或工具条，Safari 式 `pointerdown → blur(null) → click` 能正常完成多选切换。
  - **高亮/多选激活时工具条 sticky、失焦不丢**：`keepEditorState = multiMode || selectedCells.length > 1 || highlightDigit !== 0`（显式 `H`+数字、点已填格自动高亮、`XY` 都算）。`blur` 或点卡片外部时保留选区 + 多选 + 高亮，`focused=false` 但工具条继续显示（`showToolbar = alwaysShowToolbar || (!pin && (focused || hovered || multiMode || selectedCells.length > 0 || highlightDigit !== 0))`）；点另一格照常加选/切换，`onDocPointer` 改为 blur 实际持有焦点的元素（工具条按钮）而不是只 blur root。
  - **显式清除路径（2026-12-21 晚更新）**：`0`/`清除` 清高亮+选区；`Escape` 清选区并退出多选、**保留高亮**（现行；旧「Escape 复位数字高亮」已改，见「候选数着色 = 背景色小方框 + 双值归 K + 强关系双色 + 高亮保持」）；`重做` 照旧。选空格（单选/多选）不清高亮（sticky）。**普通空格单选**（无高亮/多选）仍按旧行为：blur/点外部清选区、工具条收起（回归对照）。
  - **置顶浮层**：点外部只关闭浮层工具条（`pinEditing=false`），保留多选/高亮/选区状态；下次点浮层格重开工具条并继续多选。**右侧栏保持旧行为**：点外部仍清选区（工具条常驻）。
- **测试**：经典 UI `43 → 45` 项，新增 `classic 多选失焦`（选 r2c1 → 点「多选」的 pointerdown + `figure.blur()` 不清选区 → 切多选 → 点外部保持 多选/选区/工具条 → 再加选 r2c2 → Escape 才清；对照：普通空格单选 r1c3 失焦仍清）与 `classic 高亮失焦`（`H+4`、选已填 r1c1 自动高亮 5、`H+X` 的 XY 在 blur/点外部后保持高亮+工具条，`0` 才清）；`--classic` 当时 **`PASS: 45/45 classic checks, 10 screenshots`**（后 +双值格/高亮保持 2 项 → 47/47 + 11 图；+候选色背景框/双值归 K/强关系双色 → 48/48 + 12 图；再 +双值不覆盖其它色/起始格+A/B 两色/侧栏减边距 → **49/49 + 12 图**）；默认 MaEw 回归 `6 runs/60 checks/6 图 + 3/3 pin + 3/3 sidebar` 不变；`npm test` 当时 7 个文件全过 / 现 8 个（+fastthink）。本文早先各节引用的 `19/19`、`33/33`、`43/43` 均为当时值，当前经典套件以 `47/47 + 11 图` 为准；真机 Safari 未实测（harness 用 `pointerdown + figure.blur()` 模拟 `relatedTarget=null` 的 blur）。

### 高亮共用状态 + XY 双候选格高亮 + 浮层标题条 / 悬浮窗 80% 触发（2026-12-21 早）

- **高亮共用状态（点已填数 = 点对应「高亮」按钮）**：【2026-12-27 白天更新：此「点已填格」改为**按钮式 toggle**；**2026-12-27 晚（续三）修正：同数字仅「再点同一格」取消，同数字的另一格保持高亮（锚点移到新格）、不同数字切换、`'xy'` 切数字**；**链/双色/候选色**里点空无候选格 / 非数字空白 / 棋盘空白边距 = 取消高亮+清选区（**续十七修正**：三字符工具统一为点格子空白=选中该格+高亮保持、棋盘空白边距保持高亮+选区）；**ALS 构建器**已填格 = 切高亮不加组；多选 ON 同数字格仍=纯勾选；详见「2026-12-27 白天：高亮切换交互修复」节；下面旧文保留为当时设计史】高亮只保留一个 `highlightDigit` 状态：`0` 关闭、`1–9` 高亮该数字、`'xy'` 高亮候选数恰 2 的格（XY/双候选格；早期文档曾叫双值格，**2026-12-21 晚起「双值格」专指 bi-local**：同一数字在行/列/宫恰 2 格候选，见「候选数着色 = 背景色小方框 + 双值归 K + 强关系双色 + 高亮保持」）。点盘面上已填数字的格 = 点了对应的「高亮」数字按钮：高亮状态立刻变成该数字，切到「高亮」页签时对应数字按钮 `aria-pressed=true`；再点已填数字格会切换状态；**填入/清除所选格时状态跟随**（选中空格填入 4 → 状态变 4；清空 → 0）。选中空格**保持**当前高亮（2026-12-21 晚起 sticky；此前会清数字高亮）；`'xy'`/`'bilocal'` 是模式视图，选中空格时保持；点已填格会切到该数字；清除/0 同时清选择并回到 0。键盘在「高亮」页签内按 `X` 等价于点 XY。旧代码的隐式 `selectedValueDigit` 自动高亮 fallback 已删除，只有一个状态来源，卡片/置顶浮层/右侧栏一致。
- **XY 高亮（候选数只剩两个的格子）**：「高亮」页签新增 `XY` 选项（当时 11 个选项 = 1–9 + XY + 清除；双值曾短暂作为高亮第 12 项，2026-12-21 晚已移回候选色 K；高亮现仍 11 个），高亮所有**未填且当前候选数恰好为 2** 的格：整格浅蓝 tint + accent 环，且该格的两个候选数字用 accent 加粗（`data-sb-highlight="xy"`、`data-sb-highlight-xy="true"`、环 `data-sb-highlight-ring`）。单候选/三候选格不受影响；`data-sb-highlight-digit` 不出现。`XY` 再点取消；`0`/清除清空；切回数字/填入/点已填格共享同一状态。
- **浮层顶部标题条（悬浮按钮不再挡格）**：展开的置顶浮层顶部增加 32px 标题条 `[data-sb-pin-head]`（左侧 `编号 Mefr`、右上角仍是 34×34 whale 按钮），棋盘从按钮下方开始；按钮仍在浮层精确右上角（收起/展开仍逐像素同一位置、不跳），但不再覆盖 r1c9/r1c1 等任何格（测试断言 `toggleOverlapsCells === false` 且 `toggle.bottom <= board.top`）；默认 420/760/1400 布局下浮层高度仍在限制内。
- **验证**：`npm test` 当时 7 个文件全过 / 现 8 个（+fastthink）；默认 MaEw `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`；经典 Mefr `PASS: 45/45 classic checks, 10 screenshots`（本节当时 43/43，后 +失焦 2 项 → 47/47 + 11 图 → 现 48/48 + 12 图；本节新增：选中已填数字后切高亮页按钮 pressed、空选清除（当时；现改为 sticky 保持，见「候选数着色 = 背景色小方框 + 双值归 K + 强关系双色 + 高亮保持」节）、高亮模式点已填 r1c2=4/r1c1=5 等价于点 高亮 4/5、XY 只点亮 r1c4:{3,6} 且两个候选 accent、选空格保持 XY、点已填切到 5、XY 再切回、0 清空；经典/桌面 pin 与经典置顶浮层含标题条无挡格 + 浮层内点已填 r1c1=5 后 H 按 5）。

### 悬浮窗触发改为「遮住 80% 再弹出」+ 浮层多选失焦修复（2026-12-21 早）

- **现象 1（触发太敏感）**：盘面刚滚出顶部一点就弹浮动窗，遮住聊天。**修复**：`updatePin` 改为按遮住比例判定：`hiddenRatio = (vp.top - board.top) / board.height`；未置顶时 `hiddenRatio >= 0.8` 才显示浮层（盘面被遮住 80%，只剩底部约 20% 可见），已置顶后 `hiddenRatio >= 0.6` 保持、`< 0.6` 才释放（20% 滞回 ≈ 80–120px，覆盖工具条显隐/scroll anchoring 位移，防止边界闪烁）；滚回顶部一定释放。删除旧 `PIN_TRIGGER=8` / `PIN_RELEASE_GAP=220`。**测试**：默认 pin 流程按 covered ratio 覆盖 74% 不 pin、88% pin、60–80% 带内连续保持 1（不闪）、52% 释放、释放后 70% 不再 pin、90% 重新 pin、回顶 0；经典/桌面 pin 流程改为滚到遮住 ~90%。
- **验证**：默认 MaEw `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`（pin 检查含 80% 触发/滞回 + `pinMultiProbe`）；`--classic` 本节当时 `45/45 + 10 图`（后 +双值格/高亮保持 → 47/47 + 11 图；现 48/48 + 12 图）；`npm test` 当时 7 个文件全过 / 现 8 个。
- **现象 2（浮层里点「多选」失去 focus、工具条消失）**：浮层在 `document.body` portal 里，工具按钮不在卡片 `figure` DOM 内；真实点击把焦点从 figure 移到 portal 按钮，触发 `onRootBlur(relatedTarget=button)`。旧逻辑用 `root.contains(relatedTarget)` 判 false → `setFocused(false); clearSelection()`；`renderPinnedBoard` 只在 `opts.editing && selCells.length > 0` 时渲染工具条，选区一空工具条整条消失。程序化 `.click()` 不迁移焦点，所以旧测试没抓到。**修复**：`onRootBlur` 把 `relatedTarget.closest('[data-sb-pin]')` 视为仍在同一编辑器内（并加 600ms 内浮层内 pointerdown 兜底，覆盖点到 span/标签等不可聚焦元素）；`renderPinnedBoard` frame pointerdown 通知 `onPinPointerDown`；`handleMultiToggle` 的提示在浮层内走 `pinFeedback`（文案按 pin 改为“点格勾选/取消；Escape 退出”）。**回归**：pin 流程新增 `pinMultiProbe`：点 r5c1 开工具条 → `多选.focus()` 模拟真实焦点迁移（断言选区 1、工具条仍在）→ `.click()` 后 `aria-pressed=true`、`data-sb-multi-selection=true`、选区仍 1、工具条仍在、提示出现在浮层 → 再点 r1c2 加选 2 格且工具条仍在 → Escape 清选区/收工具条但浮层仍置顶；全程无 CDP 异常。

### vibe sudoku + 可自进化快思考（2026-12-20 晚设计；P0 demo 已落地；快思考 P1 已于 2026-12-21 接线，自进化 P2 待做）

用户提出新方向：**卡片只保留当前基础编辑**，复杂功能由用户在聊天里“vibe sudoku”让主模型代做；并构建**可自进化快思考**，从 vibe 操作中把机械性的事逐渐沉淀为本地脚本；参考 `sokonanoda-lang` 的 vibe proof 与 `chess-class` 的选格插 tag。完整调研/需求/设计见 [`docs/vibe-sudoku-fast-think-design.md`](docs/vibe-sudoku-fast-think-design.md)。

#### P0 demo 怎么用（Mefr，2026-12-20 深夜已实现）

1. 刷新页面（新 client bundle + guide 生效）。在**最新 Mefr 卡片**或右侧栏「数独」里打开「多选」（或直接 Ctrl/Cmd+点击；触屏用「多选」按钮，2026-12-27 晚起长按不再进多选）并选 **2 个以上格子**。
2. 约 0.4s 后，输入框自动出现引用 tag（**不自动发送**）：`> [r2c1,r2c2@Mefr#<stateId>]`；同时该刻的盘面 + 选区已保存到 Host `references/<stateId>.json`。继续加选/改盘且尚未输入正文时，引用会跟着更新；一旦你在 tag 后打了字，再改选区**不会**改写你的引用/正文；输入框里已有别的引用时不重复插。
3. 在 tag 后直接写你的 vibe（自然语言），例如 `使用三剑鱼、组成了三数对（排除其它格子候选数）`；也可以不选格直接说 `补全候选`、`清理失效候选`、`下一步`、`这格为什么是 5` 等（无 tag 时主模型读最新卡片 live / 侧栏 live）。
4. 发送 → 主模型先读 `sudoku_board({action:"reference", id:"<stateId>"})`，按当前候选**验证**你说的技巧；成立才 `sudoku_board({action:"apply", base, ops, meta})` 把排除/填数/着色/候选色/链落到盘面；不成立会指出哪里不成立且不改盘。有盘面变更时回复 = 简短理由 + **新盘面卡**（旧卡留历史；新卡成为最新卡）。
5. 撤销：直接说「撤销/回到上一步」；主模型用 `apply` 的 `base=<undoStateId>` + `ops:[{op:"restore"}]` 回旧盘。`backtrack` 仍只回 record/analyze/hint 快照。

**已实现**：多选自动引用 quote（卡片 + 侧栏）、`/reference` 存储、最新卡单向 `/live` 同步、`sudoku_board` 的 `reference`/`current`/`apply` 动作、ops（fill/clearCell/candidate/addCandidates/removeCandidates/autoCandidates/cleanCandidates/color/candColor/link/clearLinks/clearCandColors/restore）、硬校验/软警告、新卡 `cardFence`、undo、guide、`test/vibe.test.mjs`、`ui-check --classic` vibe 段；**P1 快思考（`llm/stream` + 内置命令 + 技巧引用 + `/sudoku-fast-think` + `sudoku_fast_think` + 日志，2026-12-21）已接线**（见「sudokuagent 快思考」节）。**未实现**：轨迹/自进化/技巧脚本沙箱（P2）、`记录`/`回溯` 快命令、原地更新当前卡。设计要点与后续分期见文档 §0.1 / §4.5–4.6 / §5。

**设计要点**：

- **交互协议（选格引用）**：多选格子 → 卡片自动把原子引用 `[r3c1,r3c2,r3c3@Mefr#ceb80375]` 插入输入框（不自动发送，可删；有正文时不静默改；单格/无选区可选）；用户在 tag 后写 vibe，如 `使用三剑鱼、组成了三数对（排除其它格子候选数）`。对齐 chess-class 的 `[Nf6@p1osn]`，tag 同时带选格 + 盘面 stateId；Host 另存 references（不进历史/回溯）。
- **Vibe 慢路径（主模型）**：读 reference 的盘面 + 选区 → 验证技巧/推导 → 调新工具 `sudoku_board({action:"apply", ops, meta})` 落盘（硬校验/软警告/diff/新 stateId）→ 回简短理由 + 新盘面卡；只问答/不成立则不改盘。不泄露完整解；用户指令 vs 推导分开。
- **结果落地**：P0 推荐“新盘面卡”（每步回一张新卡，旧卡留历史可回溯，与 vibe proof 每步回卡同构；免双向 live 同步）；侧栏/current-card 镜像写，刷新可见；原地更新/实时同步列为 P1 备选。
- **快思考（本地）**：`llm/stream` 拦截用户回合（同 sokonanoda/chess 骨架），只吃精确命令 + 已启用配方/脚本；未命中/工具续步/辅助调用一律回落主模型；会话开关；`sudoku_fast_think` 工具（status/explain/log/recipes/suggest/propose/approve/rollback/selftest）+ `/fast` `/selftest` `/manifest`。首批内置：全标候选、清理失效候选、填 rXcY=Z、删除所选候选、撤销/回到上一步；第二批：下一步/提示、检查、记录、回溯。**（2026-12-21 落地：首批 + 下一步/检查已接入；`/sudoku-fast-think` 为会话开关；`记录`/`回溯` 与 P2 自进化/`suggest`/`propose` 等仍待做。）**
- **自进化（新增）**：`apply`/快路径/只读问答/反馈 → `traces.jsonl` → 聚类（重复说法/技巧 + 稳定 ops）→ 建议 → 生成 recipe（声明式）或技巧脚本（如三剑鱼/三数对，基于当前 `state+selection` 重算，不硬编码历史 ops）+ 回放测试/反例 → **用户明确说“固化/记住”才启用** → 监控命中/负反馈（“不对/撤销”超阈值自动禁用/回滚）；脚本沙箱无网络/无 fs/超时；轨迹/脚本只存本机 `~/.dsh/state`，不自动入仓。
- **需求 × 相同/不同**：同的是“卡片即状态、显式入口、快路径保守拦截、真判据才改状态、自由文本归主模型、用户目录、可观测/自检”；不同的是“输入=选区引用+自由文本（非卡片内单步）、状态=二维盘面+手改共存、判据=规则校验/求解器（非 Lean 内核）、输出=新盘面卡、用户指令≠逻辑推导、技巧脚本、解泄露约束、并发/UI 不变量”；自进化为 proof/chess 都没有的新增项。逐项对照见文档 §3。
- **待拍板**（文档 §6）：结果落地 A 新卡（推荐）/B 原地；选区 tag 格式与触发（推荐 `[cells@Mefr#stateId]`、多选≥2 自动、不自动发送）；快思考默认开/关与拦截范围；固化审批（推荐用户明确确认）；“直接做完/完整解”边界；`三剑鱼/三数对` 具体指代与首批技巧；vibe 主战场卡片 vs 侧栏；轨迹/脚本留存与导出。

### 当前在线状态（切换后）

- `current-card.json` + `sidebar.json`/`sidebar-session-06257597-…json` 已切到 **Mefr 初始盘**（`seed/Mefr.json`，`stateId f66219f4`，`variant:"classic"`，23 给定、3×3 宫、无 clues）；**刷新页面**后右侧栏「数独」即显示 Mefr 初始盘。
- 同时把初始盘写为基线记录 **`@Mefr#f66219f4:record`**（快照 `snapshots/f66219f4.json`、`latest.json`、`history.jsonl`）；在此之后点 `记录/分析/提示` 的 tag 形如 `@Mefr#<stateId>:<purpose>`，自动回溯只在 Mefr 内选最近无错快照。
- 之前的 MaEw 完成盘仍在 `@MaEw#07eaa7b5:record`（`snapshots/07eaa7b5.json`；81/81、55 边界、9 色各 9 格）。要回到 MaEw 完成盘：`sudoku_board({"action":"backtrack","id":"@MaEw#07eaa7b5:record"})`（或直接在消息里给该 tag），刷新页面即可；旧 MaEw 其它基线/逻辑链数据均未删除。
- 旧打开的页面若还心跳旧状态，刷新即可让右侧栏载入 `current-card` 的 Mefr 初始盘。

### 2026-12-22 下午：统一历史 / 共享撤销 / 自动1 / 快捷键角标 / 数字键 / 双值·双色跟随 / ALS 清除 + 带图说明

用户连续反馈后的最终形态（覆盖上文较早的「假设」开关方案）：

- **ALS 清除 + 使用说明**：`ALS` 选项行 9 个（`隐藏/显示 + A/B/C + X/Y + Z + 目标 + 清除`）；`清除` 只删 `als` 标注层（A/B/C、X/Y、Z、目标/幽灵/图例；不动候选/填数/候选色/链/双色；`ALS` 页签消失、回默认 候选；`已改` 亮、`stateId` 不变；`重做` 还原）。带图说明 [`docs/solvers/als-tool-guide.md`](docs/solvers/als-tool-guide.md)（760/420/隐藏/清除/历史截图）。
- **工具快捷键角标**：每个工具页签右上角小字 `data-sb-tool-key`（填数 Q / 候选 W / 着色·颜色 E / 边界 R / 高亮 H / 链 L / 候选色 K / 双色 T / ALS A）；快速按钮 `data-sb-quick-key`：双值 B、自动1 N、撤销 Z（原 假设 S 已移除）。
- **工具内按钮数字键响应**（`toolNumericCommand`，单测覆盖全部映射；快捷键为续十四新键）：着色 E 1–9/0 无色；候选色 S 1–9/0 清除；高亮 R 1–9/X/0；链 A 1 强链 2 弱链 3 自动 4 隐藏 5 清除（0 同清除）；双色 D 1/2/3 蓝橙/绿品红/紫黄；ALS F 1 隐藏/显示 2 A 3 B 4 C 5 X 6 Y 7 Z 8 目标 9 清除（0 同清除）；边界 T 1–4 上右下左；填数/候选 1–9 + 0。按钮 title/note 带映射。修掉 `colorOptions` 作用域 bug（键处理器改用 `base.colorOptions`）。UI 回归 `classic 数字键工具响应`。
- **自动1**：`双值` 旁按钮（`data-sb-autosingle-toggle`，`N`）——候选只剩 1 个的格自动填入并级联（`autoSinglePlan`：同 `填数` 自动清同数字候选；与已填数字冲突的旧候选跳过并计入 `skipped`）；一次批量记 1 个历史节点；关掉不填；`重做` 熄灭；内存级、不写快照/localStorage。UI 回归 `classic 自动1`。
- **双值 / 双色跟随修复**：① `loadBiLocalAuto` 现在只要盘面已有 white 白框就返回 true（此前 localStorage 存过 `0` 会让有白框的盘不自动跟随——用户报「双值不响应填数」的根因）；② 双色网本来就由当前候选实时推导；补 `mefr-whites-twonets.json` UI 回归：填 r4c3=5 → stale 白框 r1c3:9/r4c2:9 移除、蓝网 36→35、绿网 10→0；再填 r5c4=4 → 蓝网 0；共享撤销恢复 35。
- **统一历史 / 共享撤销 / 填数=假设**：去掉 `假设` 按钮、S 键、`assumeOn/assumeMode` 状态与 `撤销假设`；`填数` 选项回到 `1–9 + 清除`，信息行原 `假设` 位置改为 **`撤销`**（`data-sb-undo`，`Z`，`undoDisabled` 在起点禁用）。**所有工具**（填数清/填、候选、着色、边界、链添加/清除、候选色、双色起点/取消、ALS 清除、双值白框、自动1 批量）都 `commitHistory(label)` 进同一条内存时间轴；`链` 不再有自己的撤销选项（选项 5 个）；`假设` 的旧 reducer/snapshot `assumptions` 仅保留读取旧快照，新操作不再生成。时间轴 `data-sb-history`（工具条下，`开始` + 节点；侧栏始终保留一行；点节点 `restoreHistory` 回退/前进，后节点 `data-sb-history-future` 变淡保留；在旧节点上新操作截断未来；`重做` 重置）；快照 `history: {nodes:[标签], current}`（只存标签+指针，不存盘面快照；`edited` 不再仅因历史而亮；`已改` 仍按盘面/注解差异）。**限制**：时间轴内存级，刷新/重开后从当前盘面重新开始（标签记录随快照保留）；重复填数不自动红圈（旧 active `assumptions` 仍按旧规则显示）。
- **测试**：`npm test` 10 文件全过（classic：自动1 `autoSinglePlan`、数字键映射、链 5 选项 + 共享撤销、`edited` 等；assume：旧 reducer 保留 + 新工具栏无假设/共享撤销断言；run：链/共享撤销；host/vibe/backtrack/lint 等）；`ui-check --classic` → **`PASS: 65/65 classic checks, 23 screenshots`**（假设 2 项/2 图 → 统一历史 2 项/2 图 `classic-mefr-history-760.png`、`-420.png`；链撤销 → 共享撤销；新增 `自动1`、`双值/双色 reactivity`；ALS 清除图 `classic-mefr-als-cleared-760.png`）；默认 MaEw → **`PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`**；`lint.mjs seed/Mefr.json` 0/0；`ui-check --self-test` 18/18。插件已 reload（GUIDE 更新：统一历史/自动1/共享撤销/双值修复；旧 `assumptions` 段落标为 legacy）。

### 2026-12-22 下午追加：ALS 构建器（只指定 A/B/C 三组格子，其余自动补全）

用户：「我希望把 ALS 设计成我能使用的工具，你看看我需要指定什么信息，剩下的就能自动补全」。落地：

- **经典盘 `ALS` 页签常驻**（以前只在有 `als` 记号时出现；清除后页签消失，用户找不到工具）：**无记号 = 构建器**，有记号 = 原 9 项显隐/清除视图；混沌盘保持条件出现（有记号才出现，只显隐/清除）。经典盘工具页签 7 → **8**（`Q/W/E/H/L/K/T/A`；`A` 始终可用；提示行 `/A`）。
- **最小输入 = A/B/C 三组格子**：进入 `ALS` → 点 `A 组`(1) → 逐个点盘面空格（加入当前组，再点移出；预览蓝 A / 绿 B / 紫 C 框 + 大字母，有效实线、无效虚线；信息行实时 `A 4 格·5 候 ✓ / B 6 格·7 候 ✓ / C 6 格·7 候 ✗`）→ `B 组`(2) → `C 组`(3) → `生成`(4)。另有 `清空`(5/0)、`取消`(6/Escape)；三组都有格后 `生成` 才可点。**不需要指定 digits / X / Y / Z / 目标 / 删数，也不需要画出记号**。
- **自动补全**（`buildAlsXyWing`）：每组 `digits` = 该组候选并集（必须 N 格 N+1 候，否则报“不是 ALS”不落盘）；`X`=A–C 受限公共候选、`Y`=B–C（两组中出现两两互见、X≠Y）；`Z`=A∩B 去 X/Y 后有目标可删的数字；目标格=A/B 之外、已有该 Z 候选、且看见 A/B 中该数字全部出现处的空格（C 可作目标）；图例、矛盾句、目标/幽灵、历史节点全部自动生成。已知 HoDoKu 例精确复现：A `{12578}` / B `{2356789}` / C `{2345679}` → X=5、Y=9、Z=7,8、删 `r4c3:7,8`。多组合法 X/Y 自动选总删数最多者并说明共 N 个；非 ALS/重叠/无受限公共候选/无目标都给出具体原因且不改盘。
- **生成 = 只加 `als` 注解**（不改候选/填数/`stateId`；`已改` 因注解差而亮；`r4c3:7,8` 仍在候选→自行点掉/agent 删，删后变幽灵）；进统一时间轴 1 个节点（`构建 ALS XY-Wing：X=5 Y=9 Z=7,8`），共享撤销/时间线可回退/前进；`清除` 只清 ALS 标注后经典盘直接变回构建器；`重做`（单次点击，时间轴末尾追加「重启」）还原原卡。
- **测试**：`test/classic.test.mjs` 新增构建器纯函数（已知例精确复现/非 ALS/空/重叠/无目标/预览/数字键）+ 8 页签/构建器工具栏断言；`ui-check --classic` 新增 **`classic ALS 构建器 (760)`** 1 项 + 截图 `classic-mefr-als-build-760.png`（点格选 A/B/C → 预览 → 无效 C 报错不落盘 → 生成 16 组/4 RC/10 Z/r4c3:7,8 + 图例 → 清除回构建器 → 撤销/重做 → 数字键 2/5/6）；`--classic` 基线更新为 **`PASS: 66/66 classic checks, 24 screenshots`**；默认 MaEw 仍 **`6 runs / 60 checks / 6 screenshots + 3/3 pin + 3/3 sidebar`**；`npm test` 10 文件全过；欢迎指南更新 [`docs/solvers/als-tool-guide.md`](docs/solvers/als-tool-guide.md) §0（最小输入/自动补全/操作/边界 + 构建器截图）与 [`docs/solvers/als-notation.md`](docs/solvers/als-notation.md) §8。
- **限制**：仅经典 9×9 的 ALS XY-Wing（三组 ALS）；多 X/Y 组合暂不能手选；目标格自动按“当前已有候选”找；不支持 ALS-XZ/Chain/Death Blossom/双 RC；混沌盘无构建器。

### 2026-12-22 傍晚追加：无合法候选自动标红 + 时间轴 UX（近期块/折叠/聚合/记录撤销）+ 冲突盘回溯

用户连续反馈：「基于 c011a802 增加功能，没有候选数（存在矛盾）的各自自动标红色」→「“无候选”三个字可以取消了，UI 能够 speak for itself」→「手动点时间轴是消去历史记录的撤销；点撤销按钮是在时间轴上增加“撤销”操作（有记录的撤销）；当前盘面是尝试 6 报错，这是一次有效探索」→「时间轴记录从开始到现在的所有操作；相同操作聚合（撤销3）；只展现近期几个操作块，其他步骤缩进时间轴里」→「回退到上一个面板，还没有冲突的版本」。

- **无合法候选自动标红（经典盘，派生视图）**：空格按当前 values 排除行/列/3×3 宫后**没有任何 1–9 合法数字** = 死格/矛盾格 → 自动**红框 + 淡红底**（亮 `#dc2626` / `rgba(220,38,38,.16)`；暗 `#f87171` / `rgba(248,113,113,.22)`），**纯红无文字/无徽标**（按用户要求去掉「无候选」三字）。`contradictionCellsForModel` 每帧从当前 values 重算：随填/清/撤销/自动1 自动增删；不进快照/`stateId`/`已改`/历史；合法但仅未标候选的格不误红；新盘不红；混沌盘跳过。c011a802 的 `r8c8`、`r9c3` 即自动红两格（截图 `classic-mefr-nocand-760.png`）。
- **Host 校验/回溯识别冲突格**：`validateSnapshot` 对经典盘增加 `无合法候选（矛盾）: rNcM（行/列/宫已排除 1–9 全部数字）` → `:analyze`/检查会报；`apply` 不会新引入死格（既有死格按 preExisting 提示）；`backtrack` 会跳过含冲突格的快照。c011a802 两次 record 均被跳过，回到上一个无冲突 tag `@Mefr#dca55633:record`（30/81；c011a802 记录仍保留在历史/快照里，探索不丢）。
- **时间轴语义（用户拍板）**：
  - **点时间轴旧块 = 消去历史的撤销**：回到该块状态并**删除后面所有记录**（无前进/重做、无 future 节点；不记入历史）。`restoreHistory` 截断 `entries`；反馈“已回到：…（已消去后面 N 个历史节点，不记入历史）”。
  - **共享「撤销」(Z) = 有记录的撤销**：不删历史，而是追加 `撤销：<被操作>` 节点（`kind:'undo'`，如 `撤销：清除 ALS 标注`、`撤销：填 r1c2=6`），盘面回到上一个“有效操作”状态；重放规则：普通编辑入栈、undo 节点出栈；连续撤销继续往回走；新编辑在剩余栈上继续；有效栈回到起点时按钮禁用。失败/矛盾尝试（如填 6）和「撤销」都留在解题记录里。
- **时间轴 UX（更丰富、从开始记录全部操作）**：
  - 所有操作从本卡「开始」起全部入时间轴（安全上限 500 步；`HISTORY_MAX=500`）；**草稿持久化完整时间轴**（同一卡/session 刷新后仍可回退/展开）；快照仍只带 `history:{nodes,current}` 标签+当前指针。
  - **相同操作聚合**：连续撤销合并 `撤销 ×N`（如 `撤销 ×2`）；连续相同标签编辑合并 `标签 ×N`；块 tooltip 列出合并的每一步（`historyBlocks`）。
  - **只展示近期 3 个操作块**（`HISTORY_RECENT_BLOCKS=3`），其余折叠为 `更早 N 条 ▾`（N=折叠记录数，含开始）；点它展开全部（`收起较早 ▴`）可再次收起；展开/收起纯视图。当前块高亮；撤销块虚线边框；点聚合块跳到其最后一条。`开始` 在展开/记录少时可见；点「开始」= 清空全部历史回初始盘。
  - 截图：折叠态 `classic-mefr-history-760.png`（`时间轴 · 共 8 步` + `更早 6 条 ▾` + 近期 3 块）；展开聚合态 `classic-mefr-history-blocks-760.png`（`开始` → … → `撤销 ×2`）；420 窄卡 `classic-mefr-history-420.png` 不溢出。
- **测试**：`npm test` 10 文件全过（classic 新增：`contradictionCellsForModel`/红框渲染/无文字/暗色/不误红/chaos 跳过/c011a802 精确 r8c8,r9c3；Host backtrack `bad00006` 死格被跳过；history helpers 重放/聚合/`撤销 ×2`/45 步保留；`alsBuild` 无回归）；`ui-check --classic` 新增 `classic 无合法候选自动标红` 1 项 + 截图，`统一历史 (760)` 重写（折叠/展开/聚合/撤销记录/点旧块消历史/新分支）、`@420`、`ALS 构建器`、`链` 共享撤销断言更新 → **`PASS: 67/67 classic checks, 26 screenshots`**；默认 MaEw 仍 **6 runs / 60 checks / 6 screenshots + 3/3 pin + 3/3 sidebar**；lint 0/0；self-test 18/18。插件已 reload；`backtrack` 已把当前 live 盘面回退到 `@Mefr#dca55633:record`（刷新页面加载）。
- **限制**：时间轴逐卡/逐 session；换新卡从新卡「开始」计（快照只保留标签，不跨卡带状态）；草稿受 localStorage 容量限制（超出时仅内存保留）；无合法候选标红仅经典 9×9；`撤销` 只撤销有效操作，已撤销操作要重做请用旧块（会消去历史）或重新操作；点旧块会永久删除后续历史（确认提示/无二次确认，按用户“消去历史”语义）。

#### 回退后旧草稿不复活（同轮补丁）

`backtrack` 写回 `current-card` 后，为避免刷新时本地草稿把冲突盘面又带回来：草稿升级 `v:2`（带 `savedAt` + 时间轴）并忽略旧 `v:1`；Sidebar 草稿 scope 带 `current-card.updatedAt`；`BoardCard` 有草稿时对比 `/current-card` 的 `updatedAt`，服务器更新（回退/apply）则丢弃过期草稿回到基础卡。c011a802 旧草稿不会被加载；刷新后右侧栏/卡片均加载恢复的 `dca55633`。

### 2026-12-22 夜：自动1 增加「区块唯一位置」（hidden single）

用户：「自动1，请把 单个区块只剩1个位置可填的数字也填上（同一宫，同一行，同一列）」。

- `autoSinglePlan(editor)` 现在做两类自动填入：① 单候选格（naked single：剩余候选恰 1 个）；② **经典盘的区块唯一位置（hidden single）**：同一 3×3 宫 / 同一行 / 同一列里，某个数字 1–9 只剩 **1 个合法候选位置**（该数字只出现在一个空格的候选标记里）→ 把该数字填进该格。
- 顺序：先扫单候选格（行优先），没有单候选格时再扫区块唯一位置（行 → 列 → 宫，数字 1–9）；每填一格立刻自动清同行/列/宫该数字候选并继续推导到稳定。一次批量（可混合两类）仍只记 1 个时间轴节点。
- 判定基准是**当前候选标记**（与单候选格一致，先全标候选更准）；与已填数字冲突的 stale 候选：单候选格跳过并提示，区块唯一位置统计时不计入。**混沌盘只填单候选格**（区域/同色组可能未发现完整，不做隐藏单）。
- 反馈/历史标签：`自动1：填入 r1c1=9、r1c2=7、r1c3=8、r5c5=1 等共 7 格（含 3 个区块唯一位置：同一宫/行/列只剩 1 格可填）`；开启时同样注明“含 N 个区块唯一位置”。`撤销` 后一次性跳过不立即重填；关闭/重做行为不变。
- 说明：当前记录 `63b8ea79` 盘面按候选标记既无单候选格也无区块唯一位置（自动1 开启暂无可填）；后续出现隐藏单会自动填。
- 测试：单测新增行/列/宫隐藏单、混合级联、stale 不计入、chaos 不启用、消息格式；UI 新增 `classic 自动1 区块唯一位置`（合成 7 格盘：行 r1c1=9 / 列 r1c2=7 / 宫 r5c5=1 隐藏 + 4 格单候选级联；一个时间轴节点；Z 记录撤销并恢复 14 候选）；classic **68/68 + 26 图**；默认 MaEw 6/60/6 + 3/3 + 3/3；`npm test` 10 文件全过；lint 0/0；self-test 18/18。

### 2026-12-22 深夜：自动1 结果并入触发它的任务（一个节点、一次撤销）

用户：`@Mefr#e98c890f:record "自动1" 能不能算到前一个“填r4c1=2"的任务里？`

- **语义**：自动1 是某次手动操作（填数/候选增删等）的后续推导 → 结果**并入该操作的同一个时间轴节点**，不再单独多一个 `自动1` 块：
  - 节点状态 = 操作 + 自动1 结果；标签追加简短后缀：`填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）`（无隐藏单时 `（自动1 N 格）`；`autoSingleSummary` / `autoSingleMergedLabel` 纯函数；重复合并不叠加后缀）。
  - 反馈：`自动1：填入 r4c4=5、r4c3=9…；已并入「填 r4c1=2」任务（撤销一次整步回退）`。
  - **一次「撤销」回退整步**：记录 `撤销：填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）`；不再需要两次撤销。
  - 显式按 `N` 开启自动1 触发的批次仍单独成节点 `自动1：填入 …`（见 `classic 自动1 区块唯一位置`）；没有前置编辑节点的自动1 也单独成节点。
  - 旧快照（`e98c890f` / `63b8ea79` 等）里已记录的历史按原样保留、不改写；新操作按新规则合并（刷新加载新 client 后生效）。
- **实现**：`client.js` 自动1 effect 在 `autoSinglePlan` 有填入时检查当前节点：`kind==='edit'` 且 label 不以 `自动1：` 开头 → 直接改当前 `cur.state = historyStateOf(plan.editor)`、`cur.label = autoSingleMergedLabel(cur.label, plan.filled)`、`setEditor(plan.editor)`、`setHistoryVersion++`，不 `commitHistory`；否则走原 `commitHistory(plan.editor, '自动1：填入 …')`。`autoSingleSummary`/`autoSingleMergedLabel` 在 `__test` 导出。
- **测试**：单测新增 `autoSingleSummary`（空/纯单候选/含隐藏）、`autoSingleMergedLabel`（含隐藏/纯单候选/重复合并替换/空）、合并节点的一次撤销重放与 `historyBlocks` 单块；UI 新增 `classic 自动1 并入触发任务`（2×2 `[1,2]` 盘：N 开启无可填 → `填 r1c1=1` 触发自动1 `r1c2=2` → 单节点 `填 r1c1=1（自动1 1 格）`，无单独自动1 块；Z 一次 → `撤销：填 r1c1=1（自动1 1 格）`、恢复 8 候选、undo 禁用）。classic **69/69 + 26 图**；默认 MaEw 6/60/6 + 3/3 + 3/3；`npm test` 10 文件；lint 0/0；self-test 18/18。

### 2026-12-22 深夜追加 2：右侧栏自动跟随 current-card（apply/backtrack 后无需刷新）+ 双色/双值重算

用户：①「右边栏插件为什么没对应更新？」②「双色格为什么没有根据盘面自动更新？」

- **根因（已核对状态文件）**：三数对快思考 apply 在 18:17:07 写入 `current-card.json` / `live.json`（`79a6e52b`，`r4c2` 去掉 8）；但打开的右侧栏是一个**独立实时编辑器**，只在挂载时读一次 `current-card`，随后每 4 秒/编辑防抖把自己的 editor 状态 POST 到 `/sudoku-board/sidebar`；它在 18:17:44、18:20:16 把旧盘 `e98c890f` 写回 `sidebar.json`（`r4c2 [2,5,8,9]`）。所以聊天卡片是新盘，右侧栏停在旧盘；右侧栏里的双色/双值叠加是从它自己那份旧候选推导的，看起来「没跟盘面更新」。
- **修复：右侧栏自动跟随**（`client.js` `SidebarBoard`）：
  - `SIDEBAR_FOLLOW_POLL_MS = 1200`；当 `load.status === 'ready'` 时每 1.2s GET `/sudoku-board/current-card`；若响应的 `updatedAt` 与当前加载的 `updatedAt` 不同（apply/backtrack/fast-think 写入）→ `setLoad({status:'ready', model, text, updatedAt})`，立刻采用新盘。
  - `BoardCard` 的 `key` 改为 `stateId + ':' + updatedAt` → 新盘强制重挂载；`draftScope` 已带 `sidebar:<updatedAt>`；所有派生叠加（**双值白框** `syncBiLocalWhites`、**双色网** `resolveTwoColorLayers`）在采用新候选后按新盘重算（stale 白框自动剔除、双色网重新推导）。
  - 自己的侧栏编辑只 POST `/sidebar`、不改 `current-card.updatedAt`，所以轮询**不会**覆盖本地编辑/时间轴/草稿；只有服务器真的写了新的 current-card（apply/backtrack）才切到新盘（服务器权威）。
  - harness：`window.__sidebarState.updatedAt`；stub 响应带 `updatedAt`；`__renderSidebar(...,{updatedAt})` 可设置；新增 `classic sidebar 自动跟随 current-card` UI check（T0 盘：8 候选/4 网/4 白框；自己填 r1c1=2 存活 1.6s 轮询；T1 服务端新盘 r1c2:2+r3c4:6 去掉 → 2200ms 内采用：r1c1 清空、6 候选、双色网 4→3、白框 4→2、stale 白框剔除、live post 同步新候选）。classic **70/70 + 26 图**。
- **关于「双色格没根据盘面更新」**：分两层——
  1. **右侧栏**：盘面本身是旧盘 `e98c`（`r4c2` 还有 8），双色/双值是它的派生叠加，自然按旧候选画；自动跟随修好后会随新盘重算。
  2. **聊天卡片新盘 `79a6e52b`**：脚本核对旧/新盘的双色解析结果：71 个着色候选、48 个网节点、**0 差异**；去 `r4c2:8` 没改变任何强关系（`r4c2` 原本 4 候选，8 不是单元共轭，也不是同格强对）。双值白框 68→69（新增 `r4c1:8`：第 4 行 8 只剩 `r4c1/r4c8` 两格），但 `r4c1:8` 同时在蓝/橙网里，按规则**双色网覆盖候选色**（含白框）→ 仍显示蓝/橙，白框不可见。所以新盘的双色叠加按规则本就不变，不是没更新；若以后移除了该网/起点，白框会显示出来。
- 说明：旧侧栏标签需要**刷新一次**加载带自动跟随的新 client；刷新后侧栏从 current-card `79a6e52b` 载入（`r4c2 [2,5,9]`），并自动重算双色/双值；当前 `sidebar.json` 可能仍被旧标签心跳写成 `e98c`，刷新后新侧栏的 liveSync 会写回新盘。时间轴会从新盘「开始」重新计（`e98c` 的探索历史在快照里）。

### 2026-12-22 深夜追加 3：候选「全标」+ 多选持久化 state（非一次性）

用户两连问：①「“候选”功能增加一个把候选数全填上的功能（排除同区域的已填元素）」②「多选应该是持久化的state，而不是一次性的」。

- **候选「全标」**（`client.js` `autoCandidatesEditor` + `candidate:fillAll`）：
  - 候选页签选项 1–9 + **`全标`** + `清空`（共 **11** 个；默认 MaEw 侧栏手机选项网格由 5 列变 6 列×2 行，420/360 仍不溢出；760 一行）。
  - 算法：遍历 81 格，跳过已填/给定；对每个空格收集同行/同列（经典再加 3×3 宫；混沌用同色区组）的已填数字，合法候选 1–9 中排除它们，**覆盖**该格候选（旧候选/失效候选一并清掉）；已填格不保留候选；死格（无合法候选）记数并在反馈提示。
  - 结果：`{editor: pruneEditorAnnotations(next), changed, emptyCells, candidateCells, candidateDigits, deadCells}`；候选色/链按新候选剪枝（`双值` 白框按既有规则跟随、`双色` 网派生重算）；不改填数、不改 `stateId` 之外的东西（候选变化本就会改 stateId）。第二次调用无变化返回原 editor。
  - 操作：无需选格；`commitHistory(res.editor, '全标候选')`，反馈 `已全标候选：N 格 / M 个候选（已排除同行/列/宫已填数字；覆盖原有候选）`；时间轴节点 `全标候选`，共享 `Z` → `撤销：全标候选`；自动1 开启时作为后果并入同一节点（如 `全标候选（自动1 N 格）`）；候选页签 `全标` 在盘面填满（81 值）时禁用。
  - 单测：`classic.test.mjs` 用 Mefr seed 断言 58 空格/224 候选、r1c2 `[2,3,4,6,8,9]`、r1c4 `[3,6]`、给定无候选；旧候选/失效候选被覆盖；候选色/链剪枝、twoNets 保留；混沌同色组 vs 经典宫差异；工具栏 11 选项；完整盘禁用。UI `classic 候选「全标」`：合成盘 `{r1c1:5,r2c2:3,r5c5:7}` → 78 空格/644 候选，r1c2 排除 3/5、r1c4 8 候、r5c4 排除 7；fill 后反馈/tag/edited/时间轴，Z 恢复 0 候选与原 tag。
- **多选持久化 state**：
  - 语义：`多选/选区` 是一等持久状态（非一次性）。`persistentSelectionState(cells, multiMode)` → `{selection, multi}`：`multi` 记录多选模式；`selection` 在 `multi` 开（任意格数，含 0/1）或标记 ≥2 格时保存（按行优先排序去重），普通单格点击（多选关）为瞬态、不落盘/快照。
  - 草稿：`loadDraft/saveDraft` v2 增加可选 `ui:{selection,multi}`（旧 v2 无 ui 兼容；保存条件 `edited || history>1 || ui.multi || ui.selection.length`；无编辑时仅选区/多选也会写草稿；`Escape`/清空后无编辑则删草稿，不复活）。`BoardCard` 初始化先读草稿 `ui`，否则读卡片 `base.selection/base.multi`；`selectedCellsRef`/`multiModeRef` 同步，`selectAnchorRef` 取末格。刷新同卡/同 session 恢复选区+多选模式+工具条。
  - 状态字段：`makeSnapshot(..., ui)` 写 `snapshot.multi`（显式布尔）+ `snapshot.selection`（可选）；`stateId` **不含**；live/sidebar 实时同步、tag 快照都带上；`tag-with-cells` 仍只在 ≥2 格时把格子塞进 tag（`[r1c2,r1c3,r1c4]`），多选开+1 格时保持 plain tag 但快照 `selection` 仍记录该格；`snapshot.selection`/`multi` 可为旧快照兼容推断（旧快照有 selection 无 multi → 视为多选开）。
  - 卡片/快照/Host：`parseSpec` 接受可选 `selection:[]`（校验 rNcM、去重排序）与 `multi:bool`（缺省且 selection≥2 视为 true）；`normalizeSelectedCells`/`persistentSelectionState` 入 `__test`；`snapshotToCard`/`buildLiveStateFromSnapshot` 透传 `selection`/`multi`；`applyAction` 把 base（tag/选区引用/state/live）的选区/多选带进新 state/card/current-card/live（`carrySelection`/`carryMulti`），不改 `stateId`/校验；快思考 apply 同样受益。
  - Sticky：`keepEditorState()`（多选开/多格/高亮）在**右侧栏**也生效——点外部/失焦不再清多选/选区/工具条；普通单格（多选关/无高亮）仍点外清。`清除/0` 高亮清除改为 `clearSelection({keepMulti:true})`（清选区但保留多选模式）；`Escape`/`重做`/收起浮层/ALS 构建仍显式清选区并退出多选。
  - 测试：`test/classic.test.mjs` 持久化单测（parseSpec 规范化/stateId 不变/非法报错；`persistentSelectionState` 各情形；makeSnapshot 多选/0 格/2 格/单格瞬态/tag plain+单格；`selectionCellsForTag` 不变）；`test/vibe.test.mjs` apply 后新卡 `selection`/`multi` 与 current-card/sidebar/live 透传；`ui-check/run.mjs --classic` 新 `classic 多选持久化 state`（3 格 + 多选 → 草稿 ui；`keepStorage` 刷新恢复；点外保持；记录 tag 带 `[r1c2,r1c3,r1c4]`、快照 `selection`+`multi:true` 且选区不丢；Escape 清并删草稿；再刷新不复活；普通单格不落盘）；默认 MaEw 触摸多选后点外部保留多选/选区（旧「点外清空」断言已改），侧栏 420/360 候选 6 列×2 行；harness `__renderCard`/`__renderSidebar` 支持 `{keepStorage:true}` 复用 localStorage 测刷新。
- **计数**：classic **73/73 + 26 图**（追加 4 的规则后）；默认 MaEw 6/60/6 + 3/3 pin + 3/3 sidebar；`npm test` 10 文件全过；lint 0/0；self-test 18/18。
- **备注（BuXb 难度题分析）**：sudoku.coach daily 2026-12-14 `BuXb` difficulty 9（当前盘）用本项目 30 个技巧检测器模拟：基础/数组/区块/鱼/翼/染色/链走完会卡在 48 空格，仅剩 XY-Chain 等仍无法做完 → 基本需要 AIC/强制链/3D Medusa/试数这类长链（用户所说的“无聊技巧”）；最近的 12-20(8)、12-19(7)、12-13(6)、12-18(5)、12-17(4) 均可只用数组/区块/鱼/翼/摩天楼等完成。可随时换题。

### 2026-12-22 深夜追加 4：Ctrl/Shift 多选纯选择 + 高亮切换取消多选框

用户：「加一些规则细节：电脑端ctrl不要触发“多选”按钮state的切换（如果是关闭，那就保持关闭状态），也不要触发“高亮”数字切换； 然后高亮的数如果有切换（无论是什么方式切换的高亮数），多选的框都取消。」

- **修饰键纯选择**（`client.js` `selectCell`）：`Ctrl/Cmd+click`（切换成员）、`Shift+click`（anchor→clicked 矩形）都是纯选择手势：
  - **不切换 `多选` 按钮 state**：Ctrl/Shift 分支 `multi = wasMulti`（原来 `wasMulti || next.length>1`）；关闭时保持关闭，开启时保持开启；只有 `[data-sb-multi-toggle]` 按钮（及触摸长按进入多选）改变多选模式。Ctrl 点击成员/取消照旧；Shift 矩形照旧；`wasMulti` 普通点击仍在多选开启时切换成员。
  - **不切换高亮数字**：`pureModifier = ctrlKey || metaKey || shiftKey`；命中时在提交选前把 `autoHlSigRef` 设为新选区签名（阻止 autoHl effect 切高亮）且不调用 `setHighlightDigit(clickedEntry.digit)`；普通点已填格仍按原规则切高亮。Ctrl/Shift 点已填格只加/减选区，高亮不变。
- **高亮切换取消多选框**（新 effect `[highlightDigit]`）：`lastHighlightValueRef` 记录上次值；实际变化（`prev !== highlightDigit`）且 `multiModeRef.current || selectedCellsRef.current.length > 1` → `clearSelection({keepMulti:true})`（清空选区/多选框，不改 `多选` 按钮 state；普通单格多选关的选区保持原样）。覆盖所有切换方式：H 1–9/XY 按钮、无选格数字键、普通点已填格、填数（`runAction`）、自动高亮 effect、`清除/0`（其自身也清选区）、旧假设 fill 等。取消只影响多选框；`多选` 开+0 格时无框可清，模式保留。
- **测试**：新 classic UI `classic Ctrl 多选纯选择 + 高亮切换取消多选框`（`MfRule` givens `{r1c1:5,r2c2:3,r5c5:7}`）：
  1) 单 r1c2 → Ctrl+点 r1c1/r5c5/r1c3：4 格 boxes、`multiPressed=false`/figureMulti false、高亮仍 0（无 highlight nodes）；selected span `data-sb-multi-selection=true`/`已选 4 格`；
  2) H+4：高亮 0→4，4 个 Ctrl 多选框全部取消（cells 0），多选仍 off；
  3) 点 多选 开 + 3 空格，普通点已填 r1c1=5：高亮 4→5，多选框取消（0 格），`multiPressed=true` 保持；
  4) 再选 r2c1/r2c3 两框 + H+4：高亮 5→4，框取消，多选仍 on；
  5) 多选 on 时 Ctrl+点 r2c2=3：加入选区（r2c1+r2c2），高亮保持 4、多选保持 on；
  6) 填数 q→9 填 r2c1=9：高亮 4→9，框取消，`multiPressed=true`，高亮 r2c1。
  - 默认 MaEw edit 流程 `selInfo` 增 `multiPressed`，`checks.mjs` 断言 Ctrl 后 `multiPressed=false`、Shift 矩形后仍 `false`（长按进入多选仍 true；Escape false）；默认 `6/60/6 + 3/3 + 3/3` 保持（检查项数不变）。
- **计数**：classic **73/73 + 26 图**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；`npm test` 10 文件；lint 0/0；self-test 18/18。GUIDE/README/SKILL/ui-check README 同步。


### 2026-12-22 深夜追加 6：「重做」= 回到题目最初（不是 undo/redo）+ 快照不再顶替 current-card

用户先要求「给我加一个重做的按钮，可能哪里我不小心点错了」，随后澄清「重做按钮是不是错了，我的意思是重做应该恢复到题目最初」。此前误把「重做」实现成撤销的反向（redo 栈 / Y / Shift+Z 重做节点）——已全部撤掉；时间轴仍只有 `撤销`（Z，记录式撤销）与点旧节点消去历史（无 redo），并把原来的「恢复原盘」按钮正式改为 **`重做`**。

- **重做语义（`client.js`，2026-12-22 深夜版；已被 2026-12-27 晚（续）的「时间轴末尾追加 `重启` 节点 + 单次点击」取代——下文的两次确认/时间轴回 `开始`/清草稿仅作历史）**：`重做` 两步确认（第一次变为 `再点一次重做` 并提示 `再点一次「重做」确认：将清空本次所有填数/候选/标注与时间轴，恢复到题目最初盘面`；2.5s 不点自动解除；第二次反馈 `已重做：已恢复到题目最初盘面（本次填数/候选/标注与时间轴已清空）`）。重置：清空所有填数/候选/着色/边界/链/候选色/双色网/ALS/旧假设、时间轴回 `开始`、选区/多选/高亮/链接隐藏/双色隐藏、自动1、双值 auto-follow、草稿。
  - **经典盘 = 只剩固定 given**（`puzzleInitial` 由 `initial.givens` 构造；即使卡片底座是从最新快照转来的卡、已带用户填数/候选/候选色，也全部剥掉；`tag` 变回纯 given 的 stateId，如 BuXb → `@BuXb#6b428d9e`）。
  - **非经典/混沌卡 = 回到卡片初始题面**（`initial`，保留 seed/题面）。
  - `canReset = !atPuzzleInitial`：重做按钮在「当前盘面 != 题目最初」时即可用（即使 `edited=false`，因为快照底座本身不是题目最初）；重置后 `edited=false`（`已改` 消失）、按钮禁用；`atPuzzleInitial` 由 `displayModel.stateId === puzzleInitialModel.stateId` 且 `annotationsSignature(editor) === annotationsSignature(puzzleInitial)` 判定。
  - **刷新保持题目最初**：若底座本身带进度（`baseAtPuzzleInitial=false`）而重做后到达题目最初，草稿 effect 仍保存该清空态（`!baseAtPuzzleInitial && atPuzzleInitial`）而不是删除草稿，避免刷新后从快照底座复活；普通底座（底座=题目最初）重做仍清草稿。之后填数/撤销以题目最初为 `开始` 状态。（2026-12-27 晚（续）起：重做保留时间轴与草稿，`开始 → … → 重启` 在刷新后仍在；仅 `做过` 进度因盘面回初始而清除。）
- **快照不再顶替 current-card（`index.js` `loadCurrentCard`，auto-follow 根因修复）**：旧逻辑在 `latest.json` 比 `current-card.json` 新时让 GET `/current-card` 返回 `snapshotToCard(latest)`。于是右栏点 `分析/记录/提示` 保存快照后，轮询 GET `/current-card` 发现 `updatedAt` 变了 → 侧栏 auto-follow 重挂载：时间轴/历史被清空，快照（带用户进度）变成新的底座卡；之后 `重做/原盘` 只会回到这个快照而回不到题目最初。现改为：**存在 `current-card.json` 时始终返回它（source `state`）；只有没有 current-card 文件时才回退最新快照（转卡）/ seed**。`current-card` 仅由 `apply` / `backtrack` / `POST /current-card` 改变；`记录/分析/提示` 只影响 `latest.json`，不再触发侧栏重载。
- **当前实况**：BuXb 盘面在用户点 `分析`（`968b072e`，33 格/48 候选/60 白框）后曾因旧逻辑被 auto-follow 当底座；已把 `current-card.json` 迁移为该快照转出的卡（`updatedAt = 2026-12-22T13:25:15.088Z`，`stateId 968b072e`，含 33 值/候选/白框），保留用户可见盘面与草稿 scope；用户当前实时状态 `3295e186`（33 格、48 候选、60 白框、history `开始 + 4 步候选−2`）继续由 sidebar 草稿保存。刷新后右侧栏显示该盘；**重做** 两次即回到 28 个给定的题目最初 `@BuXb#6b428d9e`。用户当前实时状态/草稿未重置；测试用的临时 state 目录未触碰。
- **测试**：`ui-check/run.mjs --classic` 新增 `classic 重做 = 题目最初（快照底卡）`（合成 `MfRestart`：givens `{r1c1:5,r2c2:3,r5c5:7}` + values `{r1c2:2,r3c1:4}` + candidates `{r4c1:[1,6],r8c8:[7]}` + candColors `{r4c1:{'6':'green'}}`；底座 `@MfRestart#1e89f7dc` 5 值/3 候选/1 绿框且 `edited=false` 时重做可用；第一次点击只 arm + 提示且盘不变；第二次 → 3 给定/0 候选/0 候选色、`@MfRestart#3e69ce72`、`edited=false`、重做禁用、时间轴隐藏；`keepStorage` 刷新仍为题目最初而非快照；随后填 r1c2=2 → 已改/重做可用/时间轴出现；Z → 回到 3 给定并禁用）。`classic 重做`（Mefr 空底座）与 `classic 自动1`、`classic ALS tool tab` 的 reset 断言全部改为题目最初（自动1 熄灭/23 给定/0 候选；ALS tab 留作构建器）。`test/host.test.mjs` 增回归：保存更新的 tag 快照后 GET `/current-card` 仍为 `state`、`updatedAt` 不变；host.test 计数相应 +1（health.historyLines 4）。`test/run.mjs` / `ui-check/checks.mjs` 断言 `重做` 按钮文案、首次 `再点一次重做` + 提示、二次 `已重做` 反馈。
- **计数（当时）**：classic **`PASS: 74/74 classic checks, 26 screenshots`**；默认 MaEw **`PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`**；`npm test` 10 文件全过；`lint seed/Mefr.json` 0/0；`ui-check --self-test` 18/18。GUIDE/READMEs/SKILL 同步；插件 reload 后需刷新一次加载新前端（右侧栏 968b072e 盘与草稿保留）。


### 2026-12-22 深夜追加 7：强弱链选项行增加「撤销」第 6 项 + 数字键 6

用户：「强弱链增加撤销键」。

- **`client.js` 链工具**：选项从 5 → **6**：`强链(1) 弱链(2) 自动(3) 隐藏(4) 清除(5) 撤销(6)`；新增 `data-sb-option="link:undo"`（`clearButton('撤销','link:undo', !linkCanUndo, …)`），标题说明「数字键 6；与信息行撤销/Z 共用统一历史；仅选起点时取消起点」；notes/tooltip 同步（`数字键 1 强链 2 弱链 3 自动 4 隐藏 5 清除 6 撤销`）。
- **语义（统一历史，不另建 redo/私有栈）**：`handleLinkUndo`（`onUndoLink`）先看 `historyEffectiveStack(historyRef.current)` 顶节点：若顶是链编辑（`链 强/弱 …` 或 `清除全部链`）且历史可退 → 调 `handleUndo()`（追加 `撤销：链 …` / `撤销：清除全部链` 记录，恢复链集合，undo 后 `linkFrom` 清空）；否则若只是选了起点 `linkFrom` → 取消起点（反馈 `已取消链起点`，不记时间轴）；否则若历史可退 → 调共享 `handleUndo()`（与信息行撤销相同）；否则反馈 `没有可撤销的链操作`。旧 `linkHistoryRef`/`linkUndoCount`/`pushLinkHistory` 死代码移除；`linkCanUndo` 改为 `Boolean(linkFrom) || historyCanUndo(historyRef.current)`（随 `historyVersion` 重渲染）。数字键 6 在链模式 → `toolNumericCommand('link','6') = {type:'link-undo'}` → 条件满足时 `handleLinkUndo()`。1–5 与 0/Backspace/Delete=清除 不变。
- **测试**：`test/run.mjs` 链工具栏选项 6 + `撤销` 标签/启用/`onUndoLink` 调用；空链/无起点/隐藏等禁用断言；`test/classic.test.mjs` 选项 6 + 数字键 1–6（7、8 → null）；`ui-check/checks.mjs` 默认链页签选项数 5→6；`ui-check/run.mjs` 现有链/数字键测试更新（`自动` 默认、选项 6、`link:undo`；数字键 5 清除 → 6 撤销恢复 → 5 再清 → Z 恢复 → 5 再清）；新增 classic UI **`classic 链撤销`**（合成 `MfLinkUndo` givens `{r1c1:5,r2c2:3,r5c5:7}` + candidates `{r1c2:[1,2], r1c3:[1,2]}`）：初始 6 选项/撤销禁用 → 只点起点后启用、点击取消起点且不记节点 → 加 `r1c2:1 — r1c2:2` 强链后点撤销 → 0 链 + 时间轴 `撤销：链 强 r1c2:1 — r1c2:2` + 禁用 → 再加链按 `6` 同样撤销（bar count 5，`撤销：链 …`）→ 加链后 `清除` → 链撤销恢复 1 条 + `撤销：清除全部链`（count 8）→ 再点撤销回退被恢复的链 → `撤销 ×2` 聚合（count 9）。链撤销的反馈与共享撤销相同：`已撤销：链 …（已记入时间轴…）`。
- **计数**：classic **75/75 + 26 图**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**（链选项数期望 6）；`npm test` 10 文件；lint 0/0；self-test 18/18。GUIDE/READMEs/SKILL 同步；插件 reload 后刷新一次。


### 2026-12-22 深夜追加 8：强弱链线/端点画在候选数与填数下面（不遮数字）

用户：「强弱链请放到候选数下面，不要遮住候选数」。

- **根因**：`renderBoardSvg` 把所有层 push 进同一个 `overlay` 数组，链的 path/dot 在候选循环（`model.candidates.forEach`）与 ALS 前景之后才 push → SVG 后绘制盖在候选数字上（同格弧线尤其明显）。只把链放到候选盒下面又会令双值白框/候选色盒挡住同格弧线。
- **修复**：候选渲染拆成 `candBoxLayer`（背景盒）与 `candGlyphLayer`（数字+命中层）；ALS 背景移到填数前（只画空格，视觉不变）；ALS 前景保持在候选数字后。装配顺序：底色/填充/网格/框/边框/框线 → ALS 背景/草稿 → **候选背景盒** → **链线+端点圆点** → 填数/假设徽章 → **候选数字+命中层** → ALS 前景 → 空心起点环 → XY 环/选区/外框。结果：链线/端点绝不盖住填数或候选数字（数字在最上层可读），又在候选色盒/双值白框**之上**，所以白框上的同格弧线/端点仍然可见；链线在格底色/网格/框上仍可见。起点空心环仍画在候选层上方（半径 8.6 只框住所选候选、不填充），在白框上仍可见。不改变数据、stateId 或点击命中。
- **测试**：`test/classic.test.mjs` 链渲染断言：所有 `[data-sb-link]` 路径与 `[data-sb-link-dot]`（3 链×2 点）位于首个 `[data-sb-candidate]` 与首个 `[data-sb-value]` 之前；`[data-sb-link-source]` 位于候选之后（候选层上方）；带候选色的 `coloredEd` 渲染中首个 `[data-sb-cand-box]` 位于首个 link path 之前（`boxes < links < digits`）。`ui-check/run.mjs` `classic 链撤销`（合成卡加 `candColors:{r1c2:{1:'green'}}`）探针 `linkBelowDigits` / `linkAboveBoxes` / `sourceAboveDigits`（`compareDocumentPosition`）。
- **视觉**：重新生成 `artifacts/ui-card/classic-mefr-links-760.png` 等截图人工检查弧线/直线与候选数字的叠放。
- **计数**：classic **75/75 + 26 图**（断言加在现有检查内，无新增项）；默认 **6/60/6 + 3/3 + 3/3**（未受影响，代码路径同一渲染；默认套件重跑）；npm 10 文件；lint 0/0；self-test 18/18。GUIDE/READMEs/SKILL 同步；reload 后刷新一次。


### 2026-12-22 深夜追加 9：候选数「假的背景方框」（链不碰数字的遮挡层）

用户：「候选数加一个假的背景方框，这样就不会被链挡住了」。

- **做法**：候选数字本身不再直接压在链线上；每个候选加一个**不持久化的假背景方框** `path[data-sb-cand-mask]`（纯视图，不是候选色 `candColors`，不进快照/stateId/历史，不是 `<rect>` 以免破坏 81 格/框线 `<rect>` 计数）：有真候选色/双值白框的候选，假框复制真框填充色并向内缩 1px（保留真框描边），`data-sb-cand-mask-kind="box"`；无色候选画约 16px（窄格 13px）的圆角方块，填充=该格背景色 `cellFills`，`data-sb-cand-mask-kind="cell"`；若该格有高亮/XY 底色，再叠一个同形状的 `theme.highlightFill` 遮罩 `path[data-sb-cand-mask-shade]`，保持与周围底色一致。层序：候选真框 → 链线/端点圆点 → **假背景框** → 填数/假设徽章 → 候选数字+命中层 → ALS 前景 → 起点空心环 → XY 环/选区/外框。链线因此在每个候选数字周围被干净截断；`MfLinkUndo` 截图 `artifacts/ui-card/classic-mefr-link-masks-760.png` 可见绿框候选(1)与无色候选(2)都被假框护住。
- **测试**：`test/classic.test.mjs` 每个候选一个 mask、kind/fill/无描边、`links < masks < candidate glyph`、boxed mask fill=真框 fill（`coloredEd` 的 r2c1:4 绿色框）、`data-sb-cand-box` 数不变；`ui-check/run.mjs` `classic 链撤销` 探针 `masks/linkBelowMasks/masksBelowDigits/boxedMask`（4 个 mask、r1c2:1 green box mask=box/同 fill/在真框后与字前、r1c2:2 mask=cell、仅 1 个真框）。

### 2026-12-22 深夜追加 10：链用弧线绕开不相关候选数

用户：「链能用弧线绕开不相关的候选数吗？」→ 已实现（最佳努力，有干净弧线才绕；绕不开时退回原路径，仍由假背景框截断）。

- **2026-12-28 续十六更新**：跨格链不再保持直线——所有链都带轻弧（默认 6–10px），只有默认弧碰候选时才走绕行/自适应；评分改为 `bulge + 5*tier + 2*(T?1:0)`（弧高优先）。下文的“未受阻的跨格链仍 shape=line”已被替换为轻弧 `shape=arc`（无 `data-sb-link-avoid`），直线 `L` 仅作极端兜底。
- **障碍**：所有候选格点（除该链两端点）的“板+间距”半径 = 假框/真框半宽 + 3.2px（无色 16/2=8→11.2；有候选色/双值框用真框半宽≈9.58→12.78；窄格 13/2=6.5→9.7）。直线弦/原自动弧只要与任一不相关候选障碍相交（链线会穿过其方框），即改画**二次贝塞尔弧线**绕开：`M a Q ctrl b`；控制点 `ctrl = mid + normal(side) * 2D`（弧顶偏移 D）；两侧都尝试，优先离棋盘边界空间大的一侧，D 从 4 到 130（整数）选**最小可行**；弧线采样折线（约 6px 步长）全程必须在棋盘内（边距 3px）且与所有候选障碍距离 ≥ 半径。找不到干净弧线 → 保留原直线/自动弧（假背景框仍截断链线）。绕行路径加 `data-sb-link-avoid="true"`、`data-sb-link-shape="arc"`；未受阻的跨格链仍 `shape="line"`，同格/短链仍自动弧 `shape="arc"`。两端点圆点、强弱样式（强=粗蓝实线、弱=橙虚线）、命中层、`stateId`、快照均不变。
- **测试**：`test/classic.test.mjs` 新增 `MfAvoid`（givens `r5c5:9`；candidates `r1c1:[1], r1c2:[1,2,3], r1c3:[1]`）：`r1c1:1→r1c3:1` 自动判弱链（1 在行/宫出现 3 次），直线被 r1c2 的 1/2/3 挡住 → 输出 `M20.33 20.33Q82.33 66.33 144.33 20.33`（弧顶向下 23px 绕开），端点与候选坐标一致，弧线采样到 r1c2:1/2/3 的最小距离均 >9.8（不被 16px 假框+3.2 线宽碰到）。`ui-check/run.mjs` 新检查 **`classic 链弧线绕开不相关候选数`**（合成 `MfAvoid`；L + 点 r1c1:1、r1c3:1 → 1 条弱链、`shape=arc/avoid=true`、Q 路径、端点精确、弧顶 >20px、到 r1c2 三候选最小距离 >9.8；截图 `classic-mefr-link-avoid-760.png`）。
- **计数**：classic **76/76 + 28 screenshots**（新增 1 check、第 27 张 `classic-mefr-link-masks-760.png`、第 28 张 `classic-mefr-link-avoid-760.png`）；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**（重跑确认）；`npm test` 10 文件；lint 0/0；self-test 18/18。GUIDE/READMEs/SKILL 同步；reload 后刷新一次。

### 2026-12-22 深夜追加 11：默认工具改为「高亮」

用户：「我决定，把默认工具改成“高亮”」。

- `client.js` `DEFAULT_TOOL` `'candidate'` → `'highlight'`。新卡片 / 新右侧栏 / 重置/取消 ALS 构建器回到默认时均为「高亮」页签：`1–9 + XY + 清除`（11 项）；点已填格 = 点该数字高亮，选空格/多选/框选/长按保持高亮（sticky），`Escape` 只清选区/多选保留高亮，`0`/清除 清高亮+选区。候选仍按 `W`/候选页签（`1–9 + 全标 + 清空`），填数按 `Q`/填数；未选格时填数/候选的数字键高亮语义不变。
- 测试：`test/run.mjs` 断言 `DEFAULT_TOOL === 'highlight'`；`ui-check` 默认套件默认页签断言改高亮（pinned/sidebar/ready 同步；`ready` 便签接受高亮说明或快捷键提示）；经典套件初始/ALS 打开/无 ALS 卡/取消构建器/420 断言改高亮，并给原本直接点候选按钮的流程（给定锁定、自动高亮共用状态、自动1、全标、ALS 清除、侧栏 live 同步）先按 `W` 切候选；`全标`、`自动1` 等流程按新默认先切候选。默认套件 **6/60/6 + 3/3 + 3/3**；经典 **76/76 + 28 截图**；`npm test` 10 文件、lint 0/0、self-test 18/18。
- 文档：`index.js` guide default tool 描述、插件 README 顶部当前行为与 changelog、`ui-check/README.md` 断言说明同步更新；P1 题库与题目卡片（`puzzles/`）不在本次改动范围，仍可用。

### 2026-12-23 上午：候选「只删」开关 + 题库扩到 32 道（大师/宗师/地狱/炼狱）

用户：「候选数内加个开关，只删除数。我现在这种策略只需要删除候选数」；并反馈「太简单了」「地狱炼狱啥的感觉都没啥问题」。

- **候选「只删」开关**：候选页签第 12 个选项按钮 `只删`（`data-sb-option="candidate:deleteOnly"`，`aria-pressed`，`data-sb-candidate-delete-only`；localStorage `sudoku-board:candidate-delete-only:v1` 默认关，重做不重置）。开启后：选格时 1–9 只从空格删除已有候选、不新增；格内无该候选是 no-op（无历史节点）；已填格不转换/不清值（只选已填格时 1–9/清空禁用）；清空只清候选标记（`candidatesOnly`）；全标仍可补全；未选格时 1–9 仍是高亮；多选只删命中的格，历史标签据实记 `候选 −d rNcM` / `候选 −d 多格×N`。关闭后恢复原 toggle。实现：`applyEditorAction` 增 `removeOnly`/`candidatesOnly` 分支；`actionLabel` 按实际命中格数；toolbar/State/localStorage/键盘/主卡+浮层+侧栏 props 透传；guide 同步。测试：`test/run.mjs` 新 reducer/toolbar 断言，`test/classic.test.mjs`/`assume.test.mjs` 候选选项 11→12；`ui-check --classic` 新 `classic 候选「只删」开关` + 截图 `classic-mefr-cand-deleteonly-760.png`（**77/77 + 29 screenshots**；默认套件仍 **6/60/6 + 3/3 + 3/3**；npm 10 文件、lint 0/0、self-test 18/18）。
- **题库补货**：`puzzles/` 从 17 扩到 **32 道**：新增 大师⑥–⑩（Nx18–Nx22，25 给定、4 硬步骤）、宗师①–⑤（Nx23–Nx27，23–25 给定、5 硬步骤、6–9 步非单步），以及 **地狱①–③**（Nx28–Nx30，23–24 给定、9 步非单步、5–6 硬步骤，含 X链/XY链）与 **炼狱①–②**（Nx31–Nx32，23 给定、8 步非单步、5–6 硬步骤，XY链收尾）；全部唯一解 + 逻辑可解 + 无重复，参考文件 Nx01–Nx32 齐备。当前已出：Nx12/Nx11/Nx04/Nx08/Nx13/Nx14；剩余 26 道（含硬题 18：大师 8、宗师 5、地狱 3、炼狱 2）。补货规则：硬题 ≤3 道时再跑 `build-master` / `build-supreme` / `build-hell` / `build-inferno` 并合并。生成器：`puzzles/build-master.mjs`、`build-supreme.mjs`、`build-hell.mjs`、`build-inferno.mjs`；README 已同步。

### 2026-12-23 下午：记录 / 分析 / 提示 = 存档 + 同步当前盘（跨设备统一）

用户先反馈「手机 record 之后电脑打开的题目是另一个状态」，随后明确「我希望 record 就是同步的意思」「“记录”“分析”“提示”都应该有记录和同步的意思」。

- **Host**（`index.js` `/snapshot` POST）：三个 tag 按钮保存快照后统一调用 `writeCurrentStateMirror(record, snapshotToCard(record), body.sessionId, now)` → 重写 `current-card.json` + `sidebar*.json` + `live*.json`；响应 `synced:true`（失败 `syncWarning`）；GET `/current-card` fallback 规则不变（12-22 的「tag 不顶替 current-card」现在只约束 GET fallback/非 tag 写入）。
- **Client**（`client.js`）：三个 tag 反馈追加 `· 已同步当前盘（其他设备侧栏会自动跟随）`；快照 payload 带 `sessionId`；侧栏 `self-sync guard`（`followedAtRef`/`selfSyncRef`/`onTagSyncStart/Cancel`）：侧栏自己点 tag 引起的 current-card updatedAt 变化只推进跟踪、不重挂，保留本地时间轴/盘面（5s 安全超时；失败/Host `synced:false` 取消）；其他设备或聊天卡 tag 的更新照常自动跟随。时间轴不随 current-card 迁移（其他设备从「开始」起算；快照/latest 仍有 history 标签）。
- **测试**：host 单测覆盖 analyze/hint/record 三种同步（current-card + sidebar + live + updatedAt bump + 同 stateId + history 6 行）；backtrack 单测先验证 record 同步再清镜像；UI harness 模拟 Host `synced:true` + updatedAt bump；默认 `checkClicks` 三个 tag 反馈都含 `已同步当前盘`；经典侧栏记录测试扩为 self-sync，并新增 `classic sidebar 分析/提示 also 存档+同步当前盘`（轮询后时间轴/r1c2 保持）；外部 current-card 仍由 2b 自动跟随覆盖。计数：classic **78/78 + 29 screenshots**；默认 **6/60/6 + 3/3 + 3/3**；`npm test` 10 文件；lint 0/0；self-test 18/18。文档：guide、两个 README、ui-check README、SKILL 同步。


### 2026-12-23 晚：时间轴回看保留灰色 future + 链「分组」端点（Grouped X-Chain / 超X链）

用户两项连续要求：①「我时间轴点回前面的步骤，后面的步骤先变灰可不可以，不要直接删掉这些操作」→ ②（Nx30 完成后）「其中 grouped 的 X 链在现有工具下无法完成标注，你想想怎么增加功能」→「应该加一个 grouped 的状态按钮就好了吧，然后 UI 设计一下」。

- **时间轴（非破坏性回看）**：点旧块只回看：盘面回到该节点，后面的历史 entry 全部保留并显示为**灰色 future 块**（`data-sb-history-future="true"`，opacity .42 + grayscale(1)，仍可点）；**点灰色块 = 前进**恢复该步（之后仍灰）；**只有新操作（编辑/记录式撤销）才截断 future 分支**；`撤销` 栈只看 active path（`entries[0..current]`），所以从 `开始` 回看时撤销禁用；快照 `history` 只输出 active path（future 标签留在编辑器/草稿时间轴）；展开状态跨点击保持。反馈：`已回到：…（后面 N 个历史节点保留为灰色，可点灰色节点前进；新操作会丢弃后面的节点）` / `已前进到：…（恢复保留的后续步骤…）`。新截图 `artifacts/ui-card/classic-mefr-history-future-760.png`；`history-760/blocks-760/420` 重拍。
- **链「分组」状态按钮（第 7 项，数字键 7）**：`分组` 开启后点同数字候选组成**分组草稿**（虚线青框 + 成员青环 + `组N` 徽标；实时预览，可移出成员）；再按 `分组` 提交为**链端点**：无起点→分组起点（accent 框）；有起点→按当前强/弱/自动连 `单↔组 / 组↔组`（无效保留草稿并说明；`Escape` 取消草稿/起点）；初始按 7 开启、空/1 成员再按退出。**强链**=两端互不重叠且合起来恰好覆盖某行/列/宫（混沌：行/列/同色区组）里该数字全部候选（如 `组3@r1c4+r1c5` + `r1c2:3` 行1 / + `r3c5:3` 宫2）；**弱链**=一端每个候选都与另一端每个候选互见；自动优先强；显式强在弱-only 分组被拒。端点模型 `{cell,digit}` / `{cells:[...],digit}`；存 `links`（snapshot/current-card/live/draft），不改 `stateId`；任一成员候选消失则整条分组 link 剪掉；时间轴 label `链 强 组3@r1c4+r1c5 — r3c5:3`；`apply`/`vibe-ops` 的 `link` op 同样支持分组端点。渲染：青框在链层、成员环/徽标/源框在候选数字之上且 `pointer-events:none`；链线接分组质心。新截图 `artifacts/ui-card/classic-mefr-links-grouped-760.png`。
- **实现/测试**：`client.js`、`lib/vibe-ops.mjs`、`index.js` GUIDE、`test/classic.test.mjs`、`test/vibe.test.mjs`、`test/run.mjs`、`ui-check/checks.mjs`、`ui-check/run.mjs`、`ui-check/README.md`、插件 README。**计数**：`npm test` 10 文件全过；`ui-check --classic` **79/79 + 31 screenshots**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；lint 0/0；self-test 18/18。

### 2026-12-24 凌晨：sudoku-board 性能 P0–P1（issue #1 / #2–#5：基准、auto1、渲染拆分、草稿与同步门控）

右侧栏/交互卡顿的结构性重构第一批（不推倒重写；编辑规则/标注模型/stateId/snapshot schema/DOM 契约/31 张截图不变）：

- **P0 基准与预算（#2）**：`dsh/plugins/sudoku-board/ui-check/perf.mjs`（`npm run perf`，`--json/--client/--no-enforce/--only/--samples/--out`）+ `docs/perf-baseline.md`；77 条预算覆盖 auto1、盘面元素（404/580/805/979）、交互 tick/netTick/提交/DOM mutation/静态层重建、草稿 KB/stringify/setItem、侧栏可见/隐藏 8s GET/POST/心跳/纯选区/编辑。基线（`86c8149f…`）25/77 超预算；P1 后 77/77 通过、exit 0。
- **P1.1 autoSinglePlan（#3）**：位掩码 + 预计算 peers/单元 + 隐藏单候选计数 + 逐次填数增量更新行/列/宫 bitset；裸单优先、classic 隐藏单行→列→宫 1–9、chaos 只裸单、stale 跳过且不计隐藏位置；auto1 effect 缓存 plan。旧实现 oracle 对拍：33/33 真实题、27/27 幂等、3000 classic + 1000 chaos fuzz 0 mismatch。**9.7–11.8ms → 0.10–1.22ms；0 填充 1.17 → 0.10ms**（≤1/≤3ms）。
- **P1.3 渲染拆分（#5）**：不拆 DOM；`renderBoardSvg(model, {cache})` 按 section 缓存 React 元素（依赖不变返回同一 element → React bailout；无 cache 输出不变）+ 分层缓存（底格/宫线/候选底盒/链/候选 glyph+假遮罩+hit/落子/ALS/环/矛盾/clue/选区）+ BoardCard 派生量 useMemo + memo 视图 `EditorToolbarView`/`MetaRowView`/`AlsLegendView`/`HistoryBarView` + 稳定 hit 调度。`rebuild-probe` 50/50 DOM 快照逐属性一致；element-factory 调用选中 522→69、点已填+高亮 568.5→263、切高亮 508→258、切工具点 665→67、链→高亮 557→68、链分组 605→57、候选色笔刷 608→51、Ctrl 多选 571→71；静态层 mutation 仍 0；`tick` 18 步 6.1–6.6→0.6–4.9ms、500 步 10.5–17.8→1.0–5.7ms（`netTick` 0.5–5.7ms）。
- **P1.2 草稿与侧栏同步（#4）**：草稿 **v3 delta-chain**（首条全量 + 后续字段级 diff）：18/24/500 步 **8.5/10.0/131.1KB**（v2 39.1/51.4/1030.3KB），500 步全部往返一致；选区/多选拆到 `<1KB` 独立 `edit-ui:v1:` key；主草稿 360ms 防抖 + pagehide/visibilitychange/unmount flush；纯选区 **0 整盘草稿写 / 0 整盘 POST**；配额三级降级（全量→最近 80 步→editor-only）仍恢复当前盘面；加载清理旧 base/scope key。可见性门控 `sidebarPaneVisible`/`boardLiveVisible`：隐藏 8s **0 GET / 0 POST / 0 心跳**，恢复可见立即对齐；心跳 10s（未变不发）、TTL 15s；可见空闲 8s GET 7 / POST 0 / 心跳 0；`/sidebar`、`/live` 防抖 200/260ms + 签名跳过；Host 重复相同 POST 不重写、cleanup 延后。测试：`test/classic.test.mjs` 草稿 v3 单测块；`ui-check --classic` 新增 `classic P1.2 草稿 v3 + 选区小 key + 刷新恢复 + 配额降级`、`classic P1.2 侧栏同步门控`；harness `__setSidebarHidden` + 非 keepStorage 先卸载旧卡再清存储。
- **计数**：`npm test` 10 文件全过；`ui-check --classic` **81/81 + 31 截图**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；self-test 18/18；lint 0/0；`node ui-check/perf.mjs` **77/77、exit 0**。文档：`ui-check/README.md`、`docs/perf-baseline.md`、插件 README、本 README。

### 2026-12-24 凌晨（二）：sudoku-board P2 + P3（issue #7/#8）— 多卡监听/主题单例、client 模块化、Host 原子/去重写与条件 GET

P0–P1（#6）之后把父 issue #1 的剩余两阶段做完：

- **P2 #7**：主题 store 单例（1 个 `MutationObserver` + 1 个 `matchMedia`；`THEME_CSS+PIN_BUTTON_CSS` 单例注入 head 一个 `<style data-sb-theme-css data-sb-pin-style>`）；`useIsLatestCard` 共享 registry，pin 的 scroll/resize/orientation/rAF 只挂最新卡，`wheel`/pinch 只在置顶时挂，`keydown`/`document pointerdown` 只在卡片有焦点/选区/编辑态时挂；草稿 flush 共享 1 组 pagehide/beforeunload/visibilitychange；`useLivePush` 单管道统一 `/live`（仅最新卡）与 `/sidebar`；draft/live 同步抽成 `src/80-draft.js`/`src/82-sync.js`，`HistoryBarView` 复用 `historyDerived` 派生，根部回调稳定化。8 卡实测：`<style>`/theme MO/interval 8→1/1/1；window listeners scroll 8→1、keydown 8→0、cards-changed 16→2、sidebar-open-changed 8→1、pagehide/beforeunload 8→1；document pointerdown 8→0、visibilitychange 16→2；空闲 20 keydown+20 pointerdown 调用 160+320→**0+0**；聚焦卡只有它响应；非最新卡 pin 监听 77→0；卸载 leftover 0/0/0。
- **P3 #8**：`client.js` 由 `scripts/build-client.mjs` 从 `src/` 16 个有序 fragment 生成（domain/render/ui/sync；单文件 DSH client 契约不变；`--check` + `test/build.test.mjs`；`npm run build:client`）。Host：`writeStateText/Json/Files` 原子写 + 内容去重 + 批量写；`persistLiveState` 单通道（fresh-instance 相同 POST 2→0 重写）；条件 GET（`ETag`+`Last-Modified`；`If-None-Match`/`If-Modified-Since` → 304 0B；`?since` → 67B tiny；200 字段不变；新增只读 `GET /sidebar?sessionId=`；`GET /current-card`/`GET /live` 同）；客户端轮询带 `If-None-Match`、304/unchanged 不解析；自动 cleanup 合并为 unref idle timer（1500ms；请求路径 0 清理；`flushScheduledCleanup()`/`hostRuntimeStats()`；`cleanup` action/加载仍立即）。
- **计数**：`npm test` **12 文件**（+`test/build.test.mjs`、`test/host-sync.test.mjs`）；`ui-check --classic` **82/82 + 31 截图**（+`classic P2 多卡监听/主题单例/键盘与置顶门控` + P3 304 断言）；默认 **6/60/6 + 3/3 + 3/3**；self-test 18/18；lint 0/0；perf **114 条预算**（77 + P2 24 + P3 13）最终全过（p23 基线新增 37 条中 25 条超）；51/51 张截图逐字节一致（确定性基线：截图前鼠标归位；旧基线里 2 张 ALS/nocand 静息截图带偶发 hover 工具栏已消除并随本 PR 更新）；rebuild/sync probe 回归一致。文档：`ui-check/README.md`、`docs/perf-p2-p3.md`、`docs/perf-baseline.md` 指针、本 README、插件 README、GUIDE。


### 2026-12-25：新增 10 道「奇趣」精选题（Nx36–Nx45）上线 GitHub Pages（网页内置 20 题）+ 补齐 Nx28–Nx31 reference + 修 UR1 检测器反转 bug

用户：「github pages 题目我做到 Nx34 了。你能再加 10 道有意思的题目吗？无聊的就不用加了」。反馈脉络：太简单（Nx08）/「一个双色染色就解决了」（Nx13）/「两个染色搞定」（Nx14）/ 大师段位太简单 / 厌恶「无聊的超级复杂强弱链强弱环」「硬找西尾强制链」——所以要的不是「更难」，而是**每题有看头、技巧丰富、不靠试数**。落地为新的 **奇趣** 档（网页关卡选择器新增青绿色「奇趣」筛选 chip，10 题 Nx36–Nx45）：

- **题目**：`puzzles/jiqi-bank.json`（精选原稿，与 `classic-bank.json` 中 Nx36–Nx45 一致）+ `puzzles/build-jiqi.mjs`（`CURATED` 固定 10 条 givensKey；`--finalize` 从固定 givens 重算入库、写 reference、合并 served/restock、重建 `web/src/puzzles.js`；`--hunt` 可继续探索候选；`--verify` 复核，`--verify --all` 复核全题库 45 题路径不漂移；**不随机重跑题库**）。来源：与 `build-hell.mjs` 同口径的随机 carve + simple-first 规范求解扫描，两轮共约 10 万次随机尝试——初扫 40,000 次（24 给定 seeds 101–104 ×5000 + 23 给定 seeds 201–204 ×5000）→ 943 条候选池；二轮补扫约 6 万次（hunter-rich：23/24 给定 8k 分片 + 5,000 次 22 给定探测；hunter-rare：稀有钩子定向探针）；合并去重约 2,700 条已评分候选、104 条独立验证。再人工精选 10 条：**每题一个不同主看家技巧**（基础染色 / XY链 / X链 / 剑鱼 / 带鳍剑鱼 / 唯一矩形 II / BUG+1 / 显性四数组 / 摩天楼 / 带鳍水母，10 个各不相同；7 条来自初扫、3 条来自二轮），规范路径 22–24 给定、6–14 步非单步、5–10 步硬技巧、4–8 类硬技巧、每种硬技巧 ≤2 次、≤1 条 XY 链（10 题里 7 题 0 条）、区块排除 0–3 步、无强制链/试数。10 题：① Nx36 全明星·无链（7 硬招各一次、0 区块排除、0 XY 链）；② Nx37 双色链三连（XY链 + X链 + 基础染色 + XYZ/W/X/Y 翼，11 步）；③ Nx38 X链＋鱼翼（无 XY 链）；④ Nx39 剑鱼八步全明星（双线风筝/Y翼/XYZ翼/W翼/剑鱼/带鳍X翼/基础染色，8 步 7 类全不同、0 XY）；⑤ Nx40 带鳍双鱼·零锁零链（带鳍X翼/带鳍剑鱼/XYZ翼/风筝/Y翼）；⑥ Nx41 唯一矩形 II（风筝/W翼/UR2/显性数对/XYZ翼/摩天楼/带鳍X翼，8 步 6 类、0 XY）；⑦ Nx42 BUG+1 收尾（摩天楼/X链/带鳍剑鱼/Y翼/W翼/BUG+1，开局自动1 仅填 8 格）；⑧ Nx43 四数组（三数组→四数组连击 + 鱼翼链）；⑨ Nx44 **22 给定**·翼与鱼无XY（全库最少给定；7 硬、6 类、0 XY）；⑩ Nx45 带鳍水母 Boss（**带鳍水母 = 四阶鱼**，10 硬招 / 8 类硬技巧 / 14 步非单步）。`served` 记入 Nx36–Nx45（网页与 DSH 共用题库，避免聊天重复发同一题）；`restock['2026-12-25']` 记录。
- **稀有钩子结论**（写进 `jiqi-bank.json` / `puzzles/README.md`）：规范 simple-first 路径里未找到纯水母 / 隐性四数组 / 隐性数组 / 通用唯一矩形（起重机被 X 链优先级结构性抢占）；`hidden-groups`、通用 UR 被更高优先级检测器覆盖；`unique-rectangle-1` 见下条。
- **修 UR1 检测器反转 bug（2026-12-25）**：`lib/techniques.mjs` 的 `detectUniqueRectangle1` 把「删第四格的额外候选」当成 UR1，实际应删第四格的 pair（否则致命矩形多解）——旧实现会删掉该格真解数字（复现：`200000400000530800000000637080007009000080060020005040160300000700050000034008000`，r4c4 候选 `[1,2,4]`、pair `{2,4}`、真解 1，旧实现删 `r4c4:1`）。修正为 `pair.map(...)` + 说明文案；`test/techniques.test.mjs` 原用例钉的是错误结果，现改为删 `{1,2}` 保留 3，并加真实盘面形状回归（`{2,4}` pair/第四格 `[1,2,4]` → 只删 2、4，不删 1）；`docs/sudoku-coach-techniques.md` 补 UR1 语义。**回归**：全插件 `npm test` 12 文件全过；`build-jiqi --verify --all` 复核全题库 45 题在修正后路径 replay 不漂移（45/45）；UR1 修正后可跑出「UR1 + 带鳍剑鱼 + XY链」等 3 条 canonical 路径候选（hunter-rare 验证），但本批 10 题未使用 UR1（保留显性四数组与 UR2）。
- **Web（GitHub Pages）**：`gen-puzzles.mjs` IDS = 旧 10 + 新 10 = 20 题；`app.js` 增 `奇趣` 档（`LEVEL_ORDER` 追加 `奇趣`；`LEVEL_TONE.奇趣='qiqi'`；`LEVEL_DOTS.奇趣=5`；`shortTitle` 把 `奇趣练习 ①` → `奇趣 ①`；帮助文案 20 题 + 奇趣说明；页脚 `内置 20 题`；选关弹窗副标题在选中奇趣时解释「奇趣 = 技巧看点精选（鱼/翼/唯一矩形/四数组/双色链…）」）；`styles.css` 增 `.level-tone-qiqi`（亮 `#0f766e` / 暗 `#5eead4`，色条+难度点+触发按钮+chip）；`index.html` meta description 同步。旧 10 题顺序/进度缓存/「做过」标注不变。
- **补齐 reference 缺口**：发现 `reference/Nx28.json`–`Nx31.json` 此前从未入库（题库有题、`reference/` 缺文件，而 `Nx28–Nx31` 都在网页 10 题里）；`build-jiqi --finalize` 从题库给定按同一格式补齐（只补缺），并新增 `Nx36–Nx45` → 共 47 个 reference 文件。`--verify` 现在核对**全题库** reference 齐全 + 奇趣 10 题 reference 内容与题库一致。
- **测试/守卫**：`web/test/puzzles.test.mjs`（`npm test` 第二段）：20 题构成/顺序、奇趣 10 题名 ①–⑩、给定数 22–24 且 22 给定仅 Nx44 / 23 给定仅 Nx38+Nx43、白名单字段（`solution/path/focus/focusZh/tags/grid/stats/hook/why` 均不得泄露到网页）、给定无行/列/宫重复、全部 20 题独立唯一解；`node puzzles/build-jiqi.mjs --verify`：奇趣 10 题独立唯一解 + 解一致、逐步 replay 规范路径（`findAllTechniques` 每步命中与删减/落子数核对）、hook 必在路径中、stats/openingAuto1 与重算一致、≤2 同类/≤1 XY/≤3 区块排除、`jiqi-bank`==`classic-bank` 奇趣段、`gen-puzzles` 与 `web/src/puzzles.js` 同步、无泄露、reference 齐全、served/restock/generated.levels；`--verify --all` 额外 45/45 全题库 replay + 路径未漂移。**结果**：`--verify --all` PASS；插件 `npm test` PASS；web `npm test` PASS；`npm run build` 通过（app.js 518 KB）；`classic-bank.json` 45 题、reference 47 个；`server`/CDP 线上验证见下。
- **线上验证（合并 → 部署 → headless Chrome CDP 实测线上 `https://penglingwei.github.io/sudoku-board-dsh/`，gh-pages `25834654` = main `05e8f64`）**：`gh-pages` 的 `index.html`/`app.js`/`styles.css` 与本地构建 **sha256 逐字节一致**（`42c49ca7…` / `1b0855b7…` / `28b03e05…`）；运行时 **0 exception / 0 console error**；1366×768 选关弹窗 780×660、20 张卡、chips `全部 20 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10`、「全部」网格 464 可见 / 596 总高（内部滚动可到 Nx45）；「奇趣」筛选 10 张（Nx36–Nx45，青绿难度点 5 点/色条、`aria-label` ⑨ `奇趣 ⑨ · Nx44 · 22 给定`、⑩ `奇趣 ⑩ · Nx45 · 24 给定`）360/360 一屏，副标题含「奇趣 = 技巧看点精选（鱼/翼/唯一矩形/四数组/双色链…）」；选 Nx36 → 触发按钮 `奇趣 ① Nx36 · 24 给定`（青绿点）、24 给定、棋盘居中、页面 `scrollWidth×scrollHeight = 1366×768`；20 题逐一切换 → 触发按钮/给定数/棋盘/页面尺寸全部正确；深色 `data-ds-dark-theme` → 背景 `rgb(10,13,18)`、奇趣 chip/卡片青绿暗色变体；390×844：全部 20 题 2 列 × 10 行内部滚动 600/1106、无横向溢出（`scrollWidth=390`），奇趣筛选 10 张一屏 556/556，Nx45 页面触发 `奇趣 ⑩ Nx45 · 24 给定`；1 个脚本断言初次比对失败是测试期望字符串少空格（`宗师③` vs 实际 `宗师 ③`），修正口径后 20/20 通过。**Before/After 证据**（`artifacts/web-redesign/`，同一场景 1366×768 / 390×844 / 浅色+深色）：**Before**（基线 = 线上 `gh-pages` 构建自 `615f107`，main `38c22fd`）：`picker-before-2026-12-25-1366-light.png`（10 题 / 4 chips：全部 10 / 宗师 3 / 地狱 5 / 炼狱 2）、`picker-before-2026-12-25-1366-dark.png`、`picker-before-2026-12-25-390-light.png`；**After**（**部署后线上 `gh-pages@25834654`（main `05e8f64`）实测截图**；线上三件资产与本地构建逐字节一致，见上）：`picker-after-2026-12-25-1366-light.png`（20 题 / 5 chips：+ 奇趣 10）、`picker-after-2026-12-25-qiqu-1366-light.png`（奇趣 10 题筛选）、`picker-after-2026-12-25-1366-dark.png`、`picker-after-2026-12-25-qiqu-1366-dark.png`、`picker-after-2026-12-25-390-all.png`（2 列 × 10 行内部滚动）、`picker-after-2026-12-25-qiqu-390-light.png`（奇趣 10 题一屏）、`nx36-qiqu-1366-light.png`（选中 Nx36：`奇趣 ① Nx36 · 24 给定`）、`nx44-22given-1366-light.png`（选中 Nx44：`奇趣 ⑨ Nx44 · 22 给定`）、`nx45-qiqu-390-light.png`（Nx45 手机）。
- **文档**：`puzzles/README.md`（45 题 / 奇趣档定义 / 10 行看点 / build-jiqi 用法 / 补货记录 / 稀有钩子结论）、`web/README.md`（20 题表 / 奇趣筛选与青绿配色 / 20 题弹窗滚动实测 / 新增验证）、`docs/sudoku-coach-techniques.md`（UR1 语义）、本 README、`.agents/skills/sudoku-board-dev/SKILL.md`。

### 2026-12-26：按默认开局「全标 + 双值 + 自动1」新增 10 道「硬核」题（Nx46–Nx55，网页内置 30 题）+ 双色颜色对点击「先选中」优先

用户反馈（2026-12-26 09:03）：「我做到了 Nx40。我一般默认打开"全标" "双值" "自动1"，你的很多题目基本上开头就是40几个已知数了。 然后加个染色，基本上就解决了。其实不是很难。」+「再给我出10道题」。两件事一起做：新一批 10 题按**用户真实默认开局**重新定标准（并新增「硬核」档）；同时按用户要求把「双色」颜色对点击优先级改成「先选中」。

#### 1) 复盘：奇趣为什么在默认流程下显得软

- 奇趣（Nx36–Nx45）按「每题一个看家技巧、路径丰富」选，但**开局自动1 落子没有作为筛选条件**：24 给定 + 全标后自动1 级联填 14–26 格 → 默认开局后立刻 38–49 个已知数（旧 10 题更高）。真机实测奇趣⑤ Nx40：全标 → 双值 → 自动1 后 **46 已知**（24 给定 + 22 自动填；`hard-before-2026-12-26-nx40-opening-1366-light.png`）——玩家面对的空格只剩 35 个，之后 5–6 步硬招体感自然不难。
- **硬核的标准**：把「全标候选后自动1 级联填入数」算作开局（`openingAuto1`，与客户端 `autoSinglePlan` 同口径；`K = 给定数 + 自动1 填格数`），只保留 **K ≤ 31**（自动1 只填 1–7 格、留 50–56 格）且开局后规范路径仍需 **8–15 步硬技巧、6–9 类不同硬技巧（同类 ≤4）、0 步基础染色、0–4 条 XY 链、无强制链/试数、12–25 步非单步**的题；24 给定为主（Nx47 为 23 给定）；10 题主看家技巧各不相同（剑鱼 / X链 / XYZ翼 / 带鳍剑鱼 / W翼 / 摩天楼 / X翼 / 第一类唯一矩形 / 带鳍X翼 / XY链）。
- **来源**：三轮低开局定向随机 carve + 规范求解扫描（2026-12-26；先算开局 K，仅对 K≤32 的题跑规范求解）——run-1 72,000 attempts / 24,405 carved（24 给定 35,000 + 23 给定 21,000 + 22 给定 16,000）、run-2 80,000 / 38,761、run-3 80,000 / 38,734，合计 **232,000 attempts / 101,900 carved** → 低开局硬候选池 56 条（新扫 49 + 2026-12-25 旧池按新口径复筛 7；去重 54）→ 人工精选 10 条：9 条来自新扫（run-1: Nx46/Nx55；run-2: Nx48/Nx49/Nx51/Nx52/Nx53；run-3: Nx50/Nx54），1 条（Nx47，23 给定·0 XY）为旧池复筛。固化在 `puzzles/build-hard.mjs` 的 `CURATED`（`--finalize` 只从固定 givensKey 重算、不重新随机；`--hunt` 可按同一低开局口径继续探索；`--verify --all` 复核全库 55 题）。

| # | 编号 | 给定 | K（=给定+自动1） | 自动1 填 | 硬步 / 非单步 | 硬技巧类 | XY链 / 染色 | 主看家 / 看点 |
|---|---|---|---|---|---|---|---|---|
| ① | Nx46 | 24 | 29 | 5 | 12 / 18 | 9 | 2 / 0 | 剑鱼·九类硬招十二步（XYZ翼 → XY链 → 双线风筝 → W翼 → 带鳍X翼 → 摩天楼 → 双线风筝 → W翼 → X链 → Y翼 → 剑鱼 → XY链；每类 ≤2） |
| ② | Nx47 | 23 | 29 | 6 | 10 / 14 | 7 | 0 / 0 | X链·23 给定十步无 XY（Y翼 → 摩天楼 → 双线风筝 → XYZ翼 → X链 → 剑鱼 → W翼×2 → XYZ翼 → 摩天楼） |
| ③ | Nx48 | 24 | **25** | **1** | 9 / 17 | 6 | 1 / 0 | XYZ翼·最冷开局（自动1 只填 1 格，留 56 格；W翼×3、Y翼×2） |
| ④ | Nx49 | 24 | 26 | 2 | 10 / 16 | 7 | 4 / 0 | 带鳍剑鱼·UR1（摩天楼 → 带鳍X翼 → 带鳍剑鱼 → **第一类唯一矩形 UR1** → W翼 + 4 条 XY链） |
| ⑤ | Nx50 | 24 | 29 | 5 | 10 / 15 | 7 | 1 / 0 | W翼·十步七类（双线风筝 → 带鳍X翼 → XY链 → X翼 → W翼 → X翼 → Y翼 → XYZ翼 → W翼×2；仅 2 步区块排除） |
| ⑥ | Nx51 | 24 | 31 | 7 | 10 / 13 | 7 | 1 / 0 | 摩天楼·31 已知十步七类（摩天楼 → 双线风筝 → Y翼×3 → XYZ翼 → W翼 → 带鳍X翼 → XY链；仅 2 步区块排除） |
| ⑦ | Nx52 | 24 | 28 | 4 | 8 / 15 | 6 | 1 / 0 | X翼·X翼+带鳍X翼×2+X链（双线风筝×2、XY链、Y翼） |
| ⑧ | Nx53 | 24 | 31 | 7 | 8 / 12 | 6 | 0 / 0 | 第一类唯一矩形·零 XY 仅 1 步区块排除（Y翼×3 + XYZ翼 + X链 + UR1 + 双线风筝 + X翼） |
| ⑨ | Nx54 | 24 | 30 | 6 | 12 / 19 | 8 | 2 / 0 | 带鳍X翼·十二步八类长线（双线风筝×3 + XYZ翼×2 + 带鳍X翼 + X链 + 摩天楼 + W翼 + X翼 + 2 XY链） |
| ⑩ | Nx55 | 24 | 30 | 6 | **15 / 25** | 8 | 4 / 0 | XY链·Boss（15 步硬招/25 步长跑；双线风筝×3 + Y翼×2 + XYZ翼 + W翼 + 带鳍X翼 + X链×2 + X翼 + 4 XY链） |

- 汇总：K = 25,26,28,29,29,29,30,30,31,31（自动1 填 1–7 格；留 50–56 格）；硬步 8–15（7 题 ≥10）；硬技巧 6–9 类；**10/10 规范路径 0 步基础染色**；XY 链 0–4（3 题 0 条、6 题 ≤1 条）；区块排除 1–5 步。Nx49/Nx53 使用 2026-12-25 修正后的 UR1 检测器（旧实现会删真解数字）。
- **真机默认流程实测（10/10）**：在真实网页（本地构建与部署后线上同字节）逐题点 `全标 → 双值 → 自动1`，数 `[data-sb-value]`：**Nx46 29、Nx47 29、Nx48 25、Nx49 26、Nx50 29、Nx51 31、Nx52 28、Nx53 31、Nx54 30、Nx55 30**，与题库 `openingKnown` 完全一致（自动1 实际只填 5/6/1/2/5/7/4/7/6/6 格）；对照 Nx40 旧奇趣 46 已知。Nx46 实测反馈原文：「自动1 已开启：填入 r4c1=7、r8c2=2、r8c4=8、r7c7=8 等共 5 格（含 4 个区块唯一位置）」。

#### 2) 网页（GitHub Pages）内置 30 题 + 新「硬核」档

- `web/scripts/gen-puzzles.mjs` IDS = 原 10 + 奇趣 10 + 硬核 10 = **30**；`web/src/app.js` 增 `硬核` 档（`LEVEL_ORDER` 追加 `硬核`；`LEVEL_TONE.硬核='yinghe'`；`LEVEL_DOTS.硬核=6`，卡片点循环 `Math.max(5, dots)` → 硬核卡显示 **6 点**；`shortTitle` `硬核练习 → 硬核`；帮助文案 30 题 + 硬核说明；页脚 `内置 30 题`；选关副标题在硬核筛选时说明「硬核 = 按默认 全标+双值+自动1 开局验收：自动落子后已知数 25–31、仍需 8–15 步硬技巧、0 步基础染色」）；`styles.css` `.level-tone-yinghe`（亮 `#a21caf` / soft `#fbe9ff` / ink `#86198f`；暗 `#f0abfc` / `#2d1633` / `#f5d0fe`）；`index.html` meta；`web/test/puzzles.test.mjs` 30 题（顺序 + 级别构成 `宗师3/地狱5/炼狱2/奇趣10/硬核10` + 硬核题名 ①–⑩ + 23 给定仅 Nx47/其余 24 + 白名单/无泄露/给定合法/唯一解）。
- 实测（本地 1366×768 / 390×844，headless CDP）：选关 **30 卡 / 6 chips** `全部 30 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10 / 硬核 10`；桌面弹窗 780×660、4 列 × 8 行、网格区 464 可见 / 950 总高（内部滚动 486px 到 Nx55）；「硬核」筛选 10 卡 4 列 × 3 行、弹窗 780×556、360/360 一屏放下（6 点品红）；深色弹窗 30 卡 + 硬核筛选 10 卡（品红暗色 `#f0abfc`）；手机 390×844：全部 30 卡 2 列 × 15 行（600/1656 内部滚动）、硬核 10 卡 2×5（556/556 一屏）、弹窗 366×820，无横向溢出；30 题逐一切换 30/30（触发按钮/给定数/棋盘/桌面 1366×768 不滚）；**0 runtime / 0 console error**。

#### 3) 「双色」颜色对点击优先级改成「先选中」（插件与网页同一 `client.js`）

用户（2026-12-26 09:22）：「插件和 github pages 有个逻辑改一下："双色" 有被选中的颜色对和选中的颜色对，现在的状态是没有被选中的颜色对被点击时，先"隐藏"而不是"先被选中"，我希望优先级改成"先选中"」。

- **旧行为**：每个颜色对按钮同时管「显示/隐藏」；点已显示但**未被选中**的颜色对 → 先隐藏它（起点保留）；只有隐藏/未设起点的才「显示并选中」。所以有两张网都在时，想切换当前选中对，第一下会把它的网藏掉。
- **新行为（先选中 > 隐藏）**：`twoPairClickState(pairId, selectedPair, hiddenList, twoNets)`（`src/30-annotations.js`，`__test` 导出）统一决策，`BoardCard.handleTwoPair` 使用：
  - 点**未被选中**的颜色对 → **先选中它**（网已显示则保持显示、已隐藏则重新显示；**不隐藏**）；
  - 点**已选中且显示中**的颜色对 → 才隐藏该网并清掉选中（起点保留；再点已隐藏的颜色对 → 重新显示并选中）；
  - 点已选中但未设起点/未显示的颜色对 → 保持选中（没有可隐藏的网）；起点候选点击与取消、同组件移网、隐藏偏好 localStorage 均不变。
- 工具栏 title/note/feedback 文案同步（「已选中并显示中…再点此隐藏」「显示中…点此先选中它（选中后再点才隐藏）」「已选中「X」双色网（起点保留显示…再点该颜色对才隐藏）」「已显示并选中…」；note：「点未选中的颜色对先选中它（网已显示则保持显示、已隐藏则重新显示）；再点已选中且显示中的才隐藏」「已隐藏 N 个颜色对（点颜色对显示并选中，起点保留）」）；插件 README 与网页帮助同步。
- **测试**：`test/run.mjs` 新增 6 条 `twoPairClickState` 单测（已显示未选中→select 不隐藏；已选中显示中→hide+清选中；已隐藏未选中→显示并选中；未设起点→选中；已选中未设起点→保持选中；旧 id 归一 `blue-orange`→`navy-yellow`）+ 更新渲染断言；`test/classic.test.mjs` 同步；`ui-check/run.mjs --classic` 双色流程按新优先级重写（已显示未选中的 navy 被点 → 选中且两网都在；再点才隐藏；已选中未设起点的 pine 被点 → 保持选中；真实 React 浏览器）→ **82/82 + 31 图**；插件 `npm test` 12 文件全过；`client.js` 重建（web 直接复用，同一份逻辑）。
- **真机 Before/After（Nx25 全标后：navy 起点 r1c2:1、pine 起点 r3c1:4；点已显示但未选中的 navy）**：旧构建 → 隐藏 navy（只剩 pine 网 2 框，active 仍 pine；`two-priority-before-after-click-shown-unselected-1366-light.png`）；新构建 → **选中 navy、两张网都在**（3 navy + 2 pine 框，navy active、pine 仍显示；`two-priority-after-after-click-shown-unselected-1366-light.png`），再点已选中的 navy 才隐藏并清选中（`…-after-second-click-…`；旧构建则重新显示并选中）。同名 JSON 状态记录在各目录。

#### 4) 线上证据与验证

- `node puzzles/build-jiqi.mjs --verify --all`（奇趣 + 全库 55 题）与 `node puzzles/build-hard.mjs --verify --all` **PASS**：硬核 10 题独立唯一解/解一致、逐步 replay 规范路径（每步 `findAllTechniques` 命中/删减/落子数一致；replay 另断言**任何一步消去都不删唯一解数字**）、开局 K/自动1 口径、6–9 类/0 染色/≤4 XY/≤4 同类/8–15 硬步/12+ 非单步、10 个主看家技巧互不相同、reference 齐全、served/restock['2026-12-26']、web 30 题顺序/字段白名单/无泄露/唯一解；`--all` 全库 **55/55** replay 不漂移（含 Nx49/Nx53 的 UR1 路径）。`classic-bank.json` 55 题、`hard-bank.json` 10 题、reference 57 个（Nx01–Nx55 + MaEw/Mefr）。
- 插件 `npm test` 12 文件全过；`ui-check --classic` **82/82 + 31 图**；web `npm test`（30 题守卫）与 `npm run build` 通过。
- **Before/After 视觉证据**（`artifacts/web-redesign/`，同一场景 1366×768 / 390×844 / 浅+深色；Before = 线上 20 题旧构建 `gh-pages@25834654`/main `05e8f64`→证据 `194fcf3`；After = 本次 30 题部署 `gh-pages@118c068d`（main `88944c38`，部署 run `51879103919` → pages build `51879163891`；线上三件资产与本地构建 sha256 逐字节一致）：
  - Before：`hard-before-2026-12-26-1366-light.png`（20 题 4 chips 全部 20/宗师 3/地狱 5/炼狱 2/奇趣 10）、`hard-before-2026-12-26-1366-dark.png`、`hard-before-2026-12-26-390-all.png`、`hard-before-2026-12-26-nx40-opening-1366-light.png`（旧奇趣⑤：全标+自动1 后 **46 已知**）、`two-priority-before-*.png`（旧双色：点未选中的已显示对 → 先隐藏）。
  - After：`hard-after-2026-12-26-1366-light.png`（30 题 6 chips 含品红「硬核 10」）、`hard-after-2026-12-26-hard-1366-light.png`（硬核 10 卡：6 点品红、Nx46–Nx55、副标题说明）、`hard-after-2026-12-26-hard-1366-dark.png`、`hard-after-2026-12-26-1366-dark.png`、`hard-after-2026-12-26-390-all.png`、`hard-after-2026-12-26-hard-390-light.png`、`hard-after-nx46-default-opening-1366-light.png`（29 已知：24 给定+自动1 5 格）、`hard-after-nx47-default-opening-1366-light.png`（23 给定+6=29）、`hard-after-nx48-default-opening-1366-light.png`（最冷：24+1=25 已知）、`hard-after-nx55-default-opening-1366-light.png`（Boss 30 已知）、`hard-after-nx46-390-light.png`、`two-priority-after-*.png`（新双色：先选中、两网都在；再点才隐藏）。
- **线上验证**（2026-12-26 09:42 合并 `88944c38` → `Deploy web to GitHub Pages` run `51879103919` success（gh-pages `118c068d`）→ `pages build and deployment` run `51879163891` success；线上 <https://penglingwei.github.io/sudoku-board-dsh/>）：fetch 线上 `index.html`/`app.js`/`styles.css` 与本地构建 **sha256 逐字节一致**（`26ddf7cf1f…` / `78fbcee054…` / `12495d9325…`；2633 / 536259 / 49264 B）；CDP 在线上重复 `verify-after2` **30/30**（30 卡 / 6 chips、硬核 10 卡 6 点品红、默认 全标+双值+自动1 逐题实测 10/10 = 29,29,25,26,29,31,28,31,30,30、30 题切换 30/30、深色/手机 390、**0 runtime error**；唯一 console error 为浏览器自动请求 `/favicon.ico` 的 404——页面图标用内联 data URI，旧构建同样如此，无功能影响）；`two-priority after` 线上 **3/3**（点已显示未选中的 navy → 先选中、两网都在；再点已选中的才隐藏并清选中）；After 截图全部为部署后**线上实测**（与本地构建同字节；证据提交为本提交）。
- **文档**：`puzzles/README.md`（55 题 / 硬核档定义 / 10 行看点 / build-hard 用法与三路扫描 / 补货记录）、`web/README.md`（30 题表 / 硬核档 6 点品红 / 30 题弹窗滚动实测 / 双色先选中 / 验证）、`dsh/plugins/sudoku-board/README.md`（双色先选中 / `twoPairClickState`）、`docs/sudoku-coach-techniques.md`（UR1 语义）、本 README、`.agents/skills/sudoku-board-dev/SKILL.md`。

### 2026-12-26 晚：触控 / 手写笔 Phase 0（pad + 笔：一次性逐格加选、按下即选、同区高亮/合并轮廓、触控布局与防误触）

用户（2026-12-26 12:35/12:43）：「长按多选不触发多选状态、不是大矩形，选到哪个格子就加哪个格子」+「pad 触控笔交互不丝滑，先调研 notebook app、列问题与方案、提 issue，不要着急做」。先交付调研 + issue #12 + `docs/touch-stylus-interaction.md`（14:26 用户问「方案定了吗」→ 4 个取舍按默认定稿；14:29「开工」）。Phase 0 落地（PR #13，分支 `agent/sudoku-puzzles-af120ba06859-p0`，合并 `3d9b688`）：

- **一次性逐格加选（T1/T2/T6）**：长按（鼠标/触摸 500ms，≤6px）＝一次性多选——不触发 `多选` 按钮（不写 `multi:true`/草稿）、不切高亮；继续拖动＝按指针经过格**逐格加选**（`paintSelectionAdd`，不插值、回头不取消；不再拉矩形），松手保留；下一次普通点/笔点＝重置单选；再长按＝新建一次性选区。**长按已填格不再被高亮切换清空**（旧 bug：fresh 高亮 0 长按 `r4c4=2` → `selection=[]`、`多选=true`、高亮 2；现在 `[r4c4]`、多选 OFF、高亮 0）。`多选` ON 拖动同样逐格加选（鼠标/触摸/笔一致）；`Shift+点击` 矩形仅桌面保留；`Ctrl/Cmd+点击` 纯选择。
- **笔按下即选（T3/T4）**：`pointerType==='pen'` 按下当前格立即出选区/轮廓（无需长按/模式）；按住拖动逐格加选（一次性、不切高亮）；松手保留；笔点已填格仍经 click 切该数字高亮；笔拖/长按拖动尾随 click 被抑制（`suppressTrailingClick` 单计时器：长按 fire 的计时器不会清掉松手重新武装的抑制）。
- **触摸滚动/防误触（T3/T7）**：盘面 `touch-action:none`（否则长按后拖会被浏览器滚页抢走；实测 Before 长按后纵拖 scrollY 0→61、选区不动）；快速手指拖动＝手动滚页（`scrollTargetFor` 最近可滚动祖先/窗口 + `scrollBy`）；鼠标快速拖动不选框。笔优先（笔按下期间及后 450ms 忽略 touch）；手掌大接触（`width/height > 56px`）忽略；多指按住第二指取消挂起手势并丢弃两指 click；忽略 touch 抬起后 520ms 内 click 丢弃；`pointercancel` 收尾。
- **视觉（T4 基础版）**：选中格浅蓝底（活动格更深 `selectionActiveFill`）+ **合并外轮廓** `[data-sb-selection-outline]`（相邻格合成一个轮廓；不连续各自轮廓）+ 活动格同行/列/宫（混沌：行/列/同色组）**peer 淡底** `[data-sb-peer]`（**2026-12-27 晚（续四）已移除**：用户反馈灰底让画面乱、更关注同数字高亮；保留选区 rect/合并外轮廓/同数字高亮）；长按/笔拖/多选拖不切高亮。
- **高亮切换规则（默认取舍 3）**：只有 `多选` ON 的框会在高亮数字实际变化时取消（`highlightDigit` effect 只看 `multiModeRef`；多选按钮保持 ON）；一次性/Ctrl/Shift 纯选择（`multi` off）**不**被高亮切换清空——填数/候选/着色后选区保留（如一次性 2 格填 9 → 两格都填 9、选区保留、9 高亮；多选 ON 仍按旧规则清框）。持久化沿用：2+ 格一次性选区按 `selection`+`multi:false` 进草稿/快照/current-card/live/tag `[cells]`/`apply`；1 格一次性瞬态；`多选` 按钮状态才是持久 `multi`。
- **触控目标 ≥44 与首屏（T5）**：`max-width:959px` 堆叠布局重排——顶栏压缩（390 手机：关卡一行 + 3 按钮等宽一行；768 平板：品牌+关卡+按钮一行）；盘面 `width: min(100%, calc(100dvh - 350px))`；数字键 46px、页签 44px、快捷行 44px、时间轴 44px、顶栏按钮 44px；页签手机 4×2 / 平板单行 8 个；信息行手机两行 / 平板一行；手机 note 单行省略、平板完整。`(pointer:coarse)` 下 1024/1180 并排布局的页签/快捷行/顶栏/时间轴也 ≥44px。实测：390×844 盘面 112–478、工具栏 488–805（首屏内可完成选格→数字→撤销）；768×1024 盘面 62–736、工具栏 746–1007（快捷行 915–959、note 965–997；时间轴 1015–1079 在下方滚动）；820×1180 工具栏 828–1089；1024×768 工具栏 155–609、时间轴 617–670；1180×820 工具栏 181–635、时间轴 643–696；全部无横向溢出。
- **测试**：`npm test` 12 文件全过（`test/run.mjs` 新增 `paintSelectionAdd`/`isPalmTouch`/`gesturePointerDecision` 与 renderer peer/合并轮廓/`touch-action` 单测（**续四起 peer 断言改为 `[data-sb-peer]` 恒 0**））；`ui-check` 默认 MaEw **6 runs/60 checks/6 图 + 3/3 pin + 3/3 sidebar**（长按已填/空格、长按拖动、候选批量、多选 ON 切换+着色、侧栏触摸均按新语义重写并过）；`ui-check --classic` **83/83 classic checks + 31 图**（`classic 多选` 拖动改逐格；`classic Ctrl 多选纯选择 + 高亮切换规则（Phase 0）` H+4 保留 4 格；新增 `phase0 触控/笔手势` 11 场景：长按已填/拖动路径/笔按下即选/笔拖/笔点已填/双指/手掌/多选拖/一次性填数保留/Ctrl 跨 H+4/Shift 矩形）；`web npm run build` 通过。
- **Before/After 视觉证据**（`artifacts/touch-stylus/`，同场景 1024×768 / 768×1024 / 390×844 / 1180×820，headless Chrome 触摸/笔模拟）：
  - Before（`a978a11`）：`longpress-filled-clears-selection-1024x768.png`（长按已填 → 未选格 + 多选亮 + 高亮 2）、`longpress-drag-adds-nothing-1024x768.png`、`multi-drag-rectangle-1024x768.png`（6 格矩形）、`tablet-768x1024-fullpage.png`（快捷行/时间轴在 1024 以下）、`mobile-390x844.png`、`desktop-1024x768.png`。
  - After（本 PR 构建）：`after-longpress-filled-1024x768.png`（选中 r4c4 + peer 淡底 + 多选 OFF + 高亮 0；**彼时截图含 peer 淡底，续四已移除**）、`after-longpress-drag-path-1024x768.png`（L 路径合并轮廓 + peer）、`after-multi-drag-paint-1024x768.png`（多选 ON 拖 4 格路径）、`after-pen-press-1024x768.png`（笔按下即选）、`after-768x1024-firstscreen.png`、`after-768x1024-selection.png`、`after-390x844-firstscreen.png`、`after-1024x768-firstscreen.png`、`after-1180x820-firstscreen.png`。
- **线上验证**：2026-12-26 15:09 合并 `3d9b688`（PR #13）→ `Deploy web to GitHub Pages` run `51913296900` success（gh-pages `89135bec`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/>（cache-busted）CDP 触摸/笔实测：长按已填 `r4c4` → `[r4c4]`/多选 OFF/高亮 0/outline 1/peers 20；长按拖 `r2c2→r2c3→r2c4→r3c4` → 4 格；多选 ON 拖 `r5c2→r5c3→r5c4→r6c4` → 4 格（非矩形）/多选 ON；笔按 `r3c3` 按下即 `[r3c3]`、抬起 click 后高亮 5；双指/手掌 80px → 空选区；390/768/820/1024/1180 布局与触控目标（44/46）与本地一致、无横向溢出；线上 `app.js` 542,022 B / `styles.css` 56,637 B 含 `paintSelectionAdd`/`gesturePointerDecision`/`selection-outline`/`100dvh - 350px`。线上 After 截图：`live-after-768x1024.png`、`live-after-390x844.png`（与本地 After 同字节）。
- **限制**：数据来自 headless Chrome 144 触摸/笔模拟（非真机）；iPad + Apple Pencil / Android 平板 / Windows 平板真机（Safari `touch-action:none` + pointer 行为、Pencil hover/双击/挤压、palm 叠加、56px 接触阈值标定、手动滚页手感、120Hz）未验证。未做（Phase 1/2）：双指轻点撤销/三指轻点重做、盘面双指缩放/平移/双击缩放/放大镜、数字优先/最近工具、coalesced/`pointerrawupdate`/rAF 性能、DSH 侧栏/卡细项、触觉/动效、设置项、手势速查、左右手/分屏、真机矩阵。完整调研/清单/验收见 `docs/touch-stylus-interaction.md` §12 与 issue #12。

### 2026-12-26 晚：App 图标重设计「朱砂九宫 / Vermilion Seal」

用户 15:27：「我添加到桌面，图标一般般，能给我设计一款好一点的图标吗」「有点特色与设计感」。原站点只有一枚内联 data-URI favicon（通用蓝底九宫格），**没有 `apple-touch-icon` / manifest**——添加到主屏时 iOS 只能回退到截图或通用图标。本次新增/替换（PR #14，分支 `agent/sudoku-puzzles-af120ba06859-icon`，合并 `f0ce2ae`）：

- **设计**：深墨蓝渐变底（`#24477F → #12274D → #071224`）+ 宋体 Black「数」（`#FFF7EA`）压在极淡 3×3 九宫格与圆角细框上 + 右下角**倾斜 -7° 的朱砂印章**（`#FF855C → #F25432 → #D6351C`，印面 3×3 九点＝九宫）。60px 主屏尺寸下「数」与朱砂印仍清晰；浅/深壁纸都醒目；与 App 内墨蓝/朱砂强调色一致。备选两稿（A 朱砂红底、B 斜体 9 + 琥珀笔触）保留在 `artifacts/icon/icon-alternates.png`，可一句话切换。
- **资产**（`web/icons/`，随构建进 `web/dist/icons/`）：`icon.svg`（1024 母版）、`icon-maskable.svg`（安全区 0.80）、`favicon.svg`（圆角透明边简化版）、`apple-touch-icon.png` 180×180（不透明）、`icon-192.png`、`icon-512.png`、`icon-maskable-512.png`、`favicon-32.png`、`favicon-16.png`；新增 `web/site.webmanifest`（`short_name=数独`、`display=standalone`、`theme_color=#12274D`、4 图标）；`web/index.html` 接入 favicon 三件 + `apple-touch-icon` + manifest + `apple-mobile-web-app-*` 元信息；`web/build.mjs` 复制 `icons/` + manifest 并自检；`web/scripts/render-icons.mjs` 可一键重生成（Chrome 渲染 + `sips` 缩放）；DSH 插件 `icon.svg` 同步为同款圆角瓦片。
- **Before / After**（`artifacts/icon/`）：
  - Before：`before-icon-180.png`（旧通用蓝底九宫格 favicon；当时无 apple-touch-icon/manifest，iOS 添加到主屏只能回退到截图/通用图标）。
  - After：`icon-1024.png`（母版）、`icon-contact-sheet.png`（180/120/60/40/29px + 深色底 + maskable 圆裁 + favicon 32/16 放大 + 192）、`homescreen-before-after.png`（模拟主屏浅/深壁纸 Before vs After）、`icon-alternates.png`（已采用 + 备选 A/B）、`icon-maskable-1024.png`、`favicon-1024.png`。
- **验证**：`web npm test` 通过；`web npm run build` 通过（dist 含 `icons/` 7 文件 + `site.webmanifest`，构建自检通过）；本地/线上资源全部 200、尺寸/alpha 核对（180 不透明、192、512、maskable 512、favicon 32/16 透明）；Chrome `Page.getAppManifest` 解析 **0 errors**、`display=standalone`、4 icons；`index.html` 的 apple-touch-icon/favicon/manifest 链接齐全；`npm test`（插件 12 文件）未受影响（未改 client.js）。
- **线上验证**：2026-12-26 15:40 合并 `f0ce2ae`（PR #14）→ `Deploy web to GitHub Pages` run `51916681411` success（gh-pages `56e10aa5`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 资源全部 200 且与本地构建**同字节**（`index.html` 3081B、`site.webmanifest` 854B、`apple-touch-icon.png` 180×180 32,416B、`icon-192`/`icon-512`/`icon-maskable-512`/`favicon-32`/`favicon-16`/`favicon.svg`/`icon.svg`）；线上 `index.html` 含 favicon 三件 + `apple-touch-icon` + manifest + `apple-mobile-web-app-*`；Chrome 线上 `Page.getAppManifest` **0 errors**（`short_name=数独`、`display=standalone`、`theme_color=#12274D`、4 icons，manifest URL 为线上地址）。
- **限制/提醒**：真机 iPad / Android 的「添加到主屏幕」流程未实测（只验证 link/manifest/尺寸 + 模拟主屏）；**iOS 缓存主屏快捷方式图标——已添加的旧快捷方式要删除后重新「添加到主屏幕」**；`icon.svg` 的「数」用 Songti SC（macOS/iOS），其他系统看 PNG（已入库为准）；备选稿未入库为正式图标，可随时换。

### 2026-12-26 晚：发 Issue（把做题记录发成 GitHub Issue，用当前浏览器登录的 GitHub 账号）

用户 15:41：「github pages 是否支持一个按钮发issue，把我的做题记录发成一个issue，账号就是当前浏览器登录的github账号？」（PR #15，分支 `agent/sudoku-puzzles-af120ba06859-issue`，合并 `445b0e9`（测试修复 `3c11c76`））

- **可行性结论**：GitHub Pages 纯静态，**不能点一下静默创建 issue**——GitHub API 需要 token，浏览器里登录 github.com 的会话 cookie 不能跨站用于 API（没有带 cookie 的 CORS 会话认证）；真正零点击要 OAuth 代理后端或用户自备 fine-grained PAT。本次采用 GitHub 官方**预填新建 issue URL**：点「发 Issue」→ 新标签打开 `https://github.com/<owner>/<repo>/issues/new?title=…&labels=做题记录&body=…`（用当前浏览器登录的 GitHub 账号）→ 用户点一次 **Submit new issue** 发布；未登录会先跳登录页。零后端、零 token、零额外配置。
- **按钮**：顶栏「发 Issue」（`[data-web-issue-open]`，位于「导出盘面」与「导入题目」之间）；1024 一行 5 按钮、768 一行 4 按钮、≤599 手机短标签 `随机 / 导出 / 发 Issue / 导入`（`btn-full`/`btn-short`）仍一行 44px；**顶栏高度与首屏布局不变**（390 页高 1054、768 页高 1238，与 Before 一致；无横向溢出）。
- **记录内容**：标题 `做题记录：Nx25 宗师 ③ · 27/81 · 2026-12-26`；正文 = 题目/时间/进度（含新填）/时间轴/状态 ID/页面 + 当前盘面 9×9 + 标注摘要（着色/候选色/双值白框/链/双色网/ALS）+ 时间轴（撤销、`（未来）` 步）+ `<details>` 回放 JSON（`sudoku-board/web-issue@1` 精简格式：`valuesText/givens/candidates/colors/candColors/links/twoNets/als/history/timeline/view`，约 1.2–1.9KB）。完整 DSH snapshot 仍在「导出盘面」。
- **长度上限与自动降级**：GitHub `/issues/new` URL 实测上限（**6075 → 302 正常；6475 → 500；9075 → 414**；取 6000）：① 全量 + 回放 JSON；② 省略回放 JSON（完整回放 JSON 自动尝试复制到剪贴板，可粘贴到 issue 末尾）；③ 只列最近 N 步（二分最大 N，保留最新步/原始步号）；④ 最小正文。实测 6 步记录 4810 字符（含回放）；110 步省略回放；400 步长标签降为最近 N 步。
- **弹窗被拦截回退**：`window.open` 返回 null 时弹「发 Issue · 弹窗被拦截」弹窗（chips：题号/进度/时间轴/是否含回放/链接长度；目标仓库与标签；`复制链接` + `打开 GitHub 新建 Issue` 链接；Esc/×/遮罩关闭）。
- **目标仓库 / 标签**：`<owner>.github.io/<repo>/` → `owner/repo`（fork 部署自动指向 fork）；本地/自定义域名回退 `penglingwei/sudoku-board-dsh`；`?issueRepo=owner/repo` 可覆盖。仓库已建标签 `做题记录`（`#F25432`）。当前浏览器账号需对目标仓库有写权限（否则 GitHub 404）。
- **验证**：`web npm test`（新增 `test/issue.test.mjs`：repo 解析、URL round-trip、长度上限、4 级降级、回放 JSON 字段、未来步/撤销/自定义题/标注/空时间轴、`maxUrl` 极小）；本地 CDP 实测（1024/768/390 顶栏布局与 Before 对比、填 3 格+候选+撤销 → 点按钮打开 4810 字符 URL、回退弹窗、`?issueRepo` 覆盖）；线上：2026-12-26 16:00 合并 `445b0e9`（PR #15）→ 首次 Deploy run `51918596393` 在 `npm test` 失败（`issue.test` 硬编码本地 15:55，CI 为 UTC；修复 `3c11c76` 改为对比本地 getter/真实偏移，TZ=UTC/Asia/Shanghai/America/Los_Angeles 均过）→ 重跑 run `51918698411` **success**（gh-pages `c12e973c`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 实测（cache-busted）：1024/768/390 顶栏 44/44/94、可见按钮 5/4/4 个（390 短标签 `随机/导出/发 Issue/导入` 66×44 一行），无横向溢出、页高 768/1238/1054 与 Before 一致；填 `r1c1=6,r1c2=1,r1c3=2` + 候选 `r1c5:1,2` + 撤销 → 点「发 Issue」→ 打开 `https://github.com/penglingwei/sudoku-board-dsh/issues/new?...` **4860 字符**（title `做题记录：Nx25 宗师 ③ · 27/81 · 2026-12-26`、labels `做题记录`、6 步、含回放 JSON、页面行=线上 URL）；`window.open=()=>null` → 回退弹窗（chips 正确、链接存在）、Esc 关闭；无 console errors。线上生成 URL 无登录 GET → **302 到登录页**（URL 被 GitHub 接受，非 500/414）。用**同一份线上正文**经 `gh` 以 `penglingwei` 建真实 issue **#16** → 截图 `artifacts/issue/issue-rendered-on-github.png`（表格/盘面代码块/时间轴/回放 `<details>`/标签「做题记录」渲染正常，`issue-body-live.md` 为原文）→ 验证后已删除（`gh issue view 16` → 不存在）。真实登录态下点 Submit 未自动化（需用户 GitHub 会话）。
- **Before/After 证据**（`artifacts/issue/`）：`header-before-after.png`（1024/768/390 顶栏 Before=无「发 Issue」（main `6ed909a`） vs After）、`before-*.png` / `after-*.png`、`after-issue-fallback-1024x768.png`、`issue-rendered-on-github.png`（线上记录 → 真实 GitHub issue 渲染；验证后已删除）、`issue-body-live.md`、`live-after-1024x768.png`、`live-after-390x844.png`、`live-fallback-1024x768.png`。
- **限制**：不是零点击（最后 Submit 需用户在 GitHub 页面点）；需浏览器已登录 GitHub 且有写权限；从主屏独立窗口跳 GitHub 可能未带登录态（建议 Safari 标签页发）；内容随 URL 发给 GitHub、无后端/无统计；无法更新已有 issue（每次新 issue）；未在真实登录态下自动化点 Submit（需用户会话；已验证 URL 参数/长度/未登录重定向 + 同正文真实 issue 渲染）。

### 2026-12-26 晚：发状态 Issue（题目状态 + 求分析/提示）— 顶栏拆成「发记录 Issue」+「发状态 Issue」

用户 17:24：「那能做成“发题目状态的issue”的按钮吗？一般是分析加提示。比如一些简单技巧没看到等等」（PR #17，分支 `agent/sudoku-puzzles-af120ba06859-state`，合并 `6d9162e`；接在「发记录 Issue」PR #15 之后）。

- **两个按钮**：顶栏「发记录 Issue」（`[data-web-issue-open][data-web-issue-kind="record"]`，做题记录，标签「做题记录」）与「发状态 Issue」（`[data-web-issue-kind="state"]`，题目状态，标签「题目状态」）；1024 一行 6 按钮、768 一行 5 按钮、≤599 手机短标签 `随机 / 导出 / 发记录 / 发状态 / 导入`（5 个 52×44 一行）；**顶栏高度（44/44/94）与首屏页高（768/1238/1054）不变**，无横向溢出。
- **发状态 Issue（题目状态 + 求分析/提示）**：标题 `题目状态（求分析/提示）：Nx25 宗师 ③ · 27/81 · 2026-12-26`；正文 = 题目/时间/进度/状态 ID/页面 + `**想请教**：请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。`（提交前可在 GitHub 页面改成具体问题）+ 9×9 当前盘面 + `**候选**`（按行优先 `r1c5: 1 2`…；未标候选时提示先「全标候选」）+ 标注摘要 + `<details>` 题目状态 JSON（`sudoku-board/web-issue-state@1`：valuesText/givens/candidates/colors/candColors/links/twoNets/als/view，无 history/timeline，约 1.3–1.9KB）。**不含时间轴**——卡住时发出来让助手分析/提示（例如漏看的简单技巧）；完整做题过程用「发记录 Issue」。
- **长度上限与降级**：仍按 URL 编码后 ≤6000（实测 6075 正常/6475→500/9075→414）。发状态：① 全量 + 状态 JSON；② 省略状态 JSON（完整 JSON 自动复制到剪贴板）；③ 候选只列前 N 格（二分最大 N，注明「仅列前 N 格（共 M 格）」）；④ 最小正文。实测 3 填 + 5 格候选 + 撤销 = **4007 字符**（含状态 JSON）；重标注（40 链/40 候选色）→ 省略 JSON；54 格候选 → trim-candidates / minimal（单测覆盖）。
- **弹窗被拦截回退**：发状态同样有回退弹窗（chips：类型 题目状态/题号/进度/候选 N 格/含状态 JSON/链接长度；目标仓库/标签；复制链接 + 打开链接；Esc/×/遮罩关闭）。
- **验证**：`web npm test`（`issue.test` 新增题目状态 9 组断言：标题/标签/想请教/无时间轴/候选排序/无候选提示/标注/自定义题/重标注省略 JSON/54 格候选 trim+minimal/极小 maxUrl）；本地 CDP 实测（Before main `31e3cb7` 单「发 Issue」vs After 两按钮：顶栏 44/44/94、页高不变；填 3 格 + 5 格候选 + 撤销 → 发状态 URL 4007 字符、title/labels/body/候选/无时间轴/状态 JSON 正确；发记录 URL 2473 字符、含时间轴；回退弹窗 + Esc；无 console errors）；线上：2026-12-26 17:34 合并 `6d9162e`（PR #17）→ Deploy run `51928910444` **success**（gh-pages `c38c2af2`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 实测（cache-busted；GitHub Pages CDN 传播：部署后首轮探针仍拿到旧 `app.js`，约 1 分钟后新 `app.js` 生效，已重测）：1024/768/390 顶栏 44/44/94、可见按钮 6/5/5 个（发记录 Issue 99 / 发状态 Issue 99；390 短标签 52×44 一行），无横向溢出；768 页高 1238、390 全新页高 1054（与 Before 一致；带 13 步草稿时 1103 是历史条换行）；填 3 格 + 5 格候选 + 撤销 → 点「发状态 Issue」→ URL **4057 字符**（title `题目状态（求分析/提示）：Nx25 宗师 ③ · 27/81 · 2026-12-26`、labels `题目状态`、含 `**想请教**`、5 行候选、无时间轴、状态 JSON `web-issue-state@1`、页面行=线上 URL）；点「发记录 Issue」→ title `做题记录：…`、labels `做题记录`、含时间轴（2498 字符）；`window.open=()=>null` 点发状态 → 回退弹窗 chips `类型 题目状态 / 题号 Nx25 / 进行中 · 27/81 / 候选 5 格 / 含状态 JSON / 链接 4057 字符`、链接存在、Esc 关闭；无 console errors。线上生成 URL 无登录 GET → **302 到登录页**（被 GitHub 接受）。用同一份线上状态正文经 `gh` 以 `penglingwei` 建真实 issue **#18** → 截图 `artifacts/issue/state-issue-rendered-on-github.png`（表格/想请教/盘面/候选/状态 JSON/标签「题目状态」渲染正常，`state-issue-body-live.md` 为原文）→ 验证后已删除（`gh issue view 18` → 不存在）。真实登录态下点 Submit 未自动化（需用户 GitHub 会话）。
- **Before/After 证据**（`artifacts/issue/`）：`state-header-before-after.png`（1024/768/390 顶栏 Before=单「发 Issue」（main `31e3cb7`） vs After=「发记录 Issue」+「发状态 Issue」）、`state-before-*.png` / `state-after-*.png`、`state-after-fallback-1024x768.png`、`state-issue-rendered-on-github.png`（线上状态记录 → 真实 GitHub issue 渲染；验证后已删除）、`state-issue-body-live.md`、`live-state-after-*.png`、`live-state-fallback-1024x768.png`。
- **限制**：同「发记录」——不是零点击（Submit 需在 GitHub 页面点一次）；需已登录 GitHub 且对目标仓库有写权限；主屏独立窗口跳 GitHub 可能未带登录态（建议 Safari 标签页发）；内容随 URL 发给 GitHub、无后端/无统计；无后端不能更新已有 issue；真实登录态 Submit 未自动化；状态 JSON 为精简格式（完整 snapshot 用「导出盘面」）；「想请教」是默认句，可在提交前自行修改。

### 2026-12-26 晚：撤掉 issue 方式 → 「导出记录 / 导出状态」+ 修复添加到主屏图标不生效

用户 18:12：「还是老老实实导出状态和记录吧，这个issue的方式不行」；18:19 追加：「图标也没生效」（PR #19，分支 `agent/sudoku-puzzles-af120ba06859-export`，合并 `8cc5d48` + 测试修复 `4273ca5`）。

**一、导出记录 / 导出状态（issue 方式整体撤掉）**
- 撤掉：`发记录 Issue` / `发状态 Issue` 按钮、GitHub 预填 URL / 回退弹窗 / `issue.js` / `issue.test.mjs`、仓库标签「做题记录」「题目状态」；历史证据留在 `artifacts/issue/` 与 README 旧节。
- 顶栏：**「导出记录」+「导出状态」**（在「说明」与「导入题目」之间）；1024 一行 5 按钮、768 一行 4 按钮、390 四个 66×44 一行（短标签 `随机 / 导出记录 / 导出状态 / 导入`）；顶栏高度（44/44/94）与首屏页高（768/1238/1054）不变、无横向溢出。**不跳 GitHub、不需要登录或网络、无 URL 长度上限/截断。**
- **导出状态**（`[data-web-state-modal]`，标题「导出状态（盘面 + 候选 + 标注）」）：文本 = `请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。`（可在文本框里改成具体问题）+ Markdown：题目/时间/进度/状态 ID/页面 + 9×9 盘面 + `**候选**`（行优先 `r1c5: 1 2`…；未标候选提示先全标）+ 标注摘要 + `**状态 JSON**`（`sudoku-board/web-state@1`：**完整 snapshot** `values/valuesText/candidates/colors/fills/links/candColors/twoNets/als/givens/…` + `puzzleInfo` + `view`，**无 history/timeline**）。按钮：`下载 .md`、`下载 .json`（pretty 完整状态 JSON）、`关闭`、`复制给助手`（按钮变 `已复制 ✓`）。适合卡住时发给助手求分析/提示。
- **导出记录**（`[data-web-export-modal]`，标题「导出记录（盘面 + 时间轴/历史）」= 原「导出盘面」）：文本框 = 原 `请分析校验…` + `sudoku-board-export` 自包含 JSON（完整 snapshot + history + timeline + view；勾选「附带每步完整状态」加 `timelineStates`）；新增 `下载 .md`（可读做题记录：表头/盘面/时间轴（撤销、`（未来）`）/回放 JSON `sudoku-board/web-record@1`）、`下载 .json`（`sudoku-export-<id>-<stateId>.json`）、`关闭`、`复制给助手`。
- 帮助文案（`p-export`/`p-export-state`/`p-home`）同步；`web/src/export-docs.js` 纯函数 + `web/test/export-docs.test.mjs`（记录文档 + 状态导出，含 54 格候选/40 链/40 候选色全保留不截断）。

**二、图标没生效修复（添加到主屏）**
- 可能原因：① iOS 对已添加的快捷方式缓存旧图标（必须删除后重加）；② iPad 按 `apple-touch-icon` 的 `sizes` 选 152/167，之前只给 180；③ Safari/Android 缓存旧 favicon/manifest。
- 修复：补 `apple-touch-icon-180/167/152/120.png` 四尺寸（`index.html` 四个 `<link rel="apple-touch-icon" sizes=...>`）；图标换新文件名 + `favicon.svg?v=2` / `favicon-32.png?v=2` / `favicon-16.png?v=2` / `site.webmanifest?v=2` + manifest 图标 `?v=2` 破缓存；站点根加 `apple-touch-icon.png` 回退（`dist/apple-touch-icon.png`）；`render-icons.mjs`/`build.mjs` 自检同步；帮助加「添加到主屏幕」说明。
- **用户侧**：删除旧主屏快捷方式 → 重新「添加到主屏幕」；仍不更新就清一下 Safari 网站数据再添加（真机无法自动化验证，只验证了 link/尺寸/200/清单）。

**验证**
- `web npm test`：import / puzzles / **export-docs.test** 全过；`web npm run build` 通过（app.js 546 KB / index 3732 B / dist 含 `apple-touch-icon.png` 根回退 + 13 个 icons）。
- 本地 CDP（Before main `f682695` vs After）：顶栏 44/44/94、页高 768/1238/1054 不变；1024 五按钮 / 768 四按钮 + 关卡触发 348 / 390 四按钮 66×44 一行；填 3 格 + 5 格候选 + 撤销 → 导出状态弹窗 820×440、文本 2124 字符（`STATE_ASK` 开头、盘面、5 行候选、完整状态 JSON 含 `values`/`fills`、无时间轴/history/timeline）；`复制给助手` 内容与文本框逐字一致、按钮变 `已复制 ✓`；下载 `.md` 2506B / `.json` 2307B（`web-state@1`）落盘校验；导出记录文本 6789 字符、`复制给助手` 一致、下载 `.md` 3123B（`web-record@1`，15 步）/`.json` 7454B（`web-export@1`，含 timeline/history）落盘校验；勾选附带每步状态 → `timelineStates`（56381 字符）；Esc 关闭；无 console errors。
- 图标：本地/线上 `apple-touch-icon-180/167/152/120.png` 与根 `apple-touch-icon.png` 200 且尺寸正确；`index.html` 四个 apple-touch-icon + `?v=2` favicon/manifest；Chrome `Page.getAppManifest` 0 errors（manifest URL 带 `?v=2`、图标 `?v=2`）。
- 线上：2026-12-26 18:28 合并 `8cc5d48`（PR #19）→ 首次 Deploy run `51934513432` 在 `npm test` 失败（`export-docs.test` 硬编码本地时间 `18:20（UTC+8）`，CI 为 UTC；与 PR #15 同类）→ 修复 `4273ca5`（期望时间/日期改用 `formatTimestamp`/`formatDate`；TZ=UTC / Asia/Shanghai / America/Los_Angeles / Pacific/Kiritimati / Pacific/Honolulu 全过）→ Deploy run `51934674907` **success**（gh-pages `2c060082`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 实测（cache-busted；CDN 传播约 1 分钟）：1024/768/390 顶栏 44/44/94、可见按钮 5/4/4 个（导出记录 76/72/66 + 导出状态 76/72/66；390 短标签 `随机 / 导出记录 / 导出状态 / 导入` 66×44 一行），页高 768/1238/1054、无横向溢出；填 3 格 + 5 格候选 + 撤销 → 点「导出状态」→ 弹窗 2174 字符（`STATE_ASK` 开头、盘面、5 行候选、完整状态 JSON `web-state@1` 含 `values`、无时间轴/`history`/`timeline`、页面行=线上 URL）；`复制给助手` 逐字一致（`已复制 ✓`）；`下载 .md`（2556B）/`下载 .json`（2332B，`web-state@1`，无 history/timeline）落盘校验；Esc 关闭；点「导出记录」→ 6814 字符含 `sudoku-board-export`；复制一致；`下载 .md`（3173B，`web-record@1`，15 步）/`下载 .json`（7479B，`web-export@1`，含 timeline/history）落盘校验；无 console errors。**图标**：线上 index 四个 `apple-touch-icon`（180/167/152/120）+ favicon/manifest `?v=2`；四尺寸 + 根 `apple-touch-icon.png` 均 200 且尺寸 180/167/152/120/180；Chrome `Page.getAppManifest` 0 errors（manifest `?v=2`、图标 `?v=2`）；真机「删旧快捷方式→重加」未自动化（需用户确认）。
- **Before/After 证据**（`artifacts/export/`）：`header-before-after.png`（1024/768/390 顶栏 Before=发记录/发状态 Issue（main `f682695`） vs After=导出记录/导出状态）、`before-*.png` / `after-*.png`、`after-state-modal-1024x768.png`、`after-record-modal-1024x768.png`、落盘样例 `sudoku-state-*.md/.json`、`sudoku-record-*.md`、`sudoku-export-*.json`；线上 `live-export-*.png`、`live-sudoku-*.md/.json`。

**限制**：导出纯本地（不上传/不自动同步）；状态 `.md` 内嵌 minified JSON、`.json` 为 pretty 完整状态 JSON；记录 `.md` 内嵌精简回放（`web-record@1`），完整 snapshot/每步状态用 `.json` 或 `sudoku-board-export`；「想请教」默认句可在文本框改；图标修复真机（iPad 删旧快捷方式重加）需用户确认，无法自动化。

### 2026-12-26 晚：触屏轻点切换高亮修复（Phase 0.1）

用户 20:24：「触屏越改越差了呢，我要点好几下数字才能切换高亮」（PR #20，分支 `agent/sudoku-puzzles-af120ba06859-tap`，合并 `03977368`；接在 Phase 0 / PR #13 之后）。

**复现与根因**（Before = 当前线上 main `c61f9e9`，headless Chrome CDP 触摸/笔模拟，768×1024）：
- Phase 0 把触摸 `>6px` 漂移当滚动、笔 `>5px` 漂移当拖选，并在松手时 `suppressTrailingClick` 抑制原生 click；500ms 长按只做一次性选中、不切高亮 → **轻点已填数字时只要手指/笔漂移一点（或稍慢 >500ms）就不切高亮**，要连点好几下直到某次刚好不漂移/够快（Pre-Phase-0 `d1a11c0` 同样手势 +9px / 560ms / 笔 +8px 都能切高亮，确认是 Phase 0 回归）。
- 另：填数/候选页选中**给定格**时 1–9 全被 `lockedSelection` 禁用（点了没反应、高亮不变）——用户点数字想切高亮时同样像「点不动」。
- 实测 Before（`c61f9e9`）：轻点 r1c4 +9px → 无高亮无选区；慢点 r2c3 540ms → 无高亮（只选中）；笔点 r7c1 +8px → 无高亮（只选中）；填数页点给定 r1c4 后点数字 3 → 高亮仍 4、10 个按钮禁用。
- 实测 After：分别 → 高亮 4 + 选中 r1c4 / 高亮 8 + 选中 r2c3 / 高亮 1 + 选中 r7c1 / 高亮 3（给定格不可改→数字键回退为高亮）；长按拖动（r4c4→r4c5→r4c6）仍只加选 3 格不切高亮；快速拖动仍滚页（scrollY 24–32）；多选 ON 拖动仍逐格加选；候选色/链的候选点击不受影响（+7px 漂移仍上色/设起点）。

**改动**
- `client.js` 新增纯函数 `gestureTapSlop(pointerType)`（touch 14 / pen 12 / mouse 6）、`gestureReleaseIsTap({scrollMode, dragged, moved})`（`!scrollMode && !dragged && !moved`）；导出 `__test` 并加单测。
- 触摸/鼠标 long-press 分支：移动阈值用 `gestureTapSlop`；长按后拖动到其它格记 `dragged=true`；松手时若 `gestureReleaseIsTap` → **合成 tap**：`selectCell(cell, …)`（选中；已填格切高亮）+ `suppressTrailingClick(480)` 丢弃尾随原生 click（不会双触发）；否则照旧抑制/`preventDefault`。长按未拖动松手=慢轻点 → 选中 + 切高亮；长按后拖动仍只加选、不切高亮。
- 笔分支：`pen-paint` 阈值 5→12px；松手 `moved=false` → 合成 tap（选中 + 切高亮）；`moved=true` 才拖选并抑制 click（按下即选不变）。
- 多选 ON `multi-paint`：拖动阈值同样用 tap slop（漂移 ≤14px 仍走 click 切换成员，不会因 paint 只加不删而无法取消选中）。
- 工具栏：`highlightFallback = selCount === 0 || lockedSelection`——填数/候选页未选格**或只选了给定格**时 1–9 = 切高亮（不再禁用；标题注明「所选为给定格，不可改；点数字切换高亮」）；选了可填格时仍填入/切候选（原行为）。候选页 `只删` 的「filled-only 禁用」保持。
- 帮助加 `p-touch`（触屏/手写笔手势速查：轻点漂移容差、慢点、长按拖动、多选、数字键回退）。
- `ui-check` 更新：默认 MaEw `longPressFilledHl` 期望 `highlight:7`（慢轻点切高亮）；classic `phase0` 新增 `driftTap`（+9px 仍切高亮）、`givenDigit`（给定格 + 数字键回退高亮）、`lpFilledAfter.hl='highlight:2'`（长按未拖动松手切高亮）。

**验证**
- `dsh/plugins/sudoku-board/test/run.mjs`：新增 `gestureTapSlop` / `gestureReleaseIsTap` / 给定格数字键回退单测（全过）；`web npm run build` 通过（app.js 547 KB）。
- 本地 CDP（Before `c61f9e9` vs After）：上表 4 个场景 + 长按拖动/滚页/多选/候选/边界（touch +12 轻点、+17 滚页；笔 +10 轻点、+16 拖选；对角线 8+8 轻点；滚页后立刻轻点；连续 4 个 +8px 轻点；390×844 +9px 轻点与 540ms 慢点）全过；无 console errors。
- `ui-check`：默认 MaEw 6 runs/60 checks + pin + sidebar 全过；`--classic` 全过（含新增 phase0.1 断言）。
- 线上：2026-12-26 21:0x 合并 `03977368`（PR #20）→ Deploy run `51951620629` **success**（gh-pages `576117a8`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/>（cache-busted；CDN 约 1 分钟生效）实测：轻点已填 `r1c4=4` +9px 手指漂移 → `highlight:4` + 选中 r1c4；慢点 `r2c3=8` 540ms → `highlight:8` + 选中 r2c3；笔点 `r7c1=1` +8px → `highlight:1` + 选中 r7c1；填数页点给定 `r1c4` 再点数字 3 → `digit:3`（高亮 3，r1c4 仍 4）；长按 600ms 后拖 `r4c4→r4c5→r4c6` → 3 格选区、无高亮；盘面快拖 40px → scrollY 24、无选区/高亮；无 console errors。线上 After 截图 `live-after-{tap-drift,slow-tap,pen-drift,given-then-digit3}-768x1024.png`、读数 `phase01-live-after-state.json`。
- **Before/After 证据**（`artifacts/touch-stylus/`）：`phase01-before-after.png`（4 行 Before/After 对比：轻点 +9px 漂移 / 慢点 540ms / 笔 +8px 漂移 / 填数页给定格+数字 3）、`before-*-768x1024.png` / `after-*-768x1024.png`、`phase01-before-state.json` / `phase01-after-state.json`（`pressed/sel/disabled/hl/scrollY` 原始读数；Before 为 main `c61f9e9` 构建，After 为本 PR 构建）；线上 `live-after-*.png`、`phase01-live-after-state.json`。

**限制 / 注意**
- 仍是 headless Chrome 触摸/笔事件模拟；真机（iPad Safari + Apple Pencil）未实测——阈值 14px/12px 为基线，真机手感若需再调只改 `TAP_SLOP_TOUCH/PEN` 两个常量。
- 长按**未拖动**松手现在会切高亮（慢轻点），与 Phase 0「长按不切高亮」的差异仅限「未拖动」；长按后拖动仍不切高亮（一次性加选）。长按 500ms 内不松手仍不切高亮（拖动中高亮保持）。
- 填数/候选页选中**可填格**时数字键仍是填入/切候选（不是高亮）；只有未选格或只选给定格时回退为高亮。`只删` 开启 + 只选已填格时数字键仍禁用（避免把填数转候选），未改。

### 2026-12-26 晚：图标重做 v2「米白墨绿 · 数独竖排」

用户 21:04：「图标也不太好，你去找一下那个应用APP吧，比如说数独，上下竖着排，两个字一样大都行。」（PR #21，分支 `agent/sudoku-puzzles-af120ba06859-icon2`，合并 `d94fecd9`；替换当天下午的 v1「朱砂九宫」）。

- **参考**：App Store「数独」类应用图标（实测搜索 `数独`，如「数独 – 经典乐趣」：米白底 `#FBF7E6` + 墨绿粗体「数独」+ SUDOKU；其余多为九宫格数字）。按用户要求改成 **「数」「独」上下竖排、两个字一样大**：米白渐变底 `#FFFDF4 → #F6EFD9` + 墨绿渐变 `#4E6B2E → #3A5322`（PingFang SC Semibold + 描边加粗；60px 主屏仍清晰）；去掉朱砂印/九宫格/宋体单字。favicon = 同色系圆角米白瓦片 + 墨绿「数」（16/32px 可读）；maskable = 同设计 0.80 安全区。
- **缓存**：图标换 `apple-touch-icon-{180,167,152,120}-v3.png` 新文件名（旧 `-180/167/152/120.png` 删除；legacy `apple-touch-icon.png` 与站点根 `apple-touch-icon.png` 更新为新图）；`index.html` 四个 apple-touch-icon 指向 `-v3`、favicon/manifest `?v=3`；`site.webmanifest` 图标 `?v=3`；`build.mjs` 自检同步；`render-icons.mjs` 重新生成全部 PNG + `artifacts/icon/*-1024.png`。
- **用户侧**：删除旧主屏图标 → 重新「添加到主屏幕」（旧快捷方式不删不会刷新；新 `-v3` URL 会取新图）。
- **验证**：`web npm test` 通过、`npm run build` 通过（dist 含 `apple-touch-icon-180-v3.png` 等 + 根 `apple-touch-icon.png`）；本地/线上图标 200 且尺寸 180/167/152/120/180；manifest 0 errors（`?v=3`）；`index.html` 4 个 apple-touch-icon + `?v=3` favicon/manifest；线上：2026-12-26 21:5x 合并 `d94fecd9`（PR #21）→ Deploy run `51953175642` **success**（gh-pages `23a705a5`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/>（cache-busted，CDN 约 1 分钟生效）实测：`index.html` 四个 `apple-touch-icon` 指向 `apple-touch-icon-{180,167,152,120}-v3.png` + `favicon.svg?v=3` / `favicon-32.png?v=3` / `favicon-16.png?v=3` / `site.webmanifest?v=3`；四尺寸 + 根 `apple-touch-icon.png` 均 200 且尺寸 180/167/152/120/180；Chrome `Page.getAppManifest` 0 errors（manifest `?v=3`、图标 `?v=3`）；真机「删旧主屏图标→重加」需用户操作（不可自动化）。
- **Before/After 证据**（`artifacts/icon/`）：`icon-v2-before-after.png`（Before 旧朱砂九宫（main `cecd4ab`）vs After 米白墨绿竖排数独：230px 大图、主屏 76px 模拟、180/120/60、favicon 16/32）、`icon-v2-1024.png`（新母版）、`icon-v1-1024.png` / `icon-v1-apple-touch-180.png`（旧图标存档）、`apple-touch-icon-152.png` / `-167.png`（新 iPad 尺寸）。
- **说明**：仍为真机不可自动化验证（删旧快捷方式→重加需用户操作）；参考 App 图标只作风格参照，未复制其素材（自绘 SVG：纯色渐变 + 系统字体「数」「独」）。

### 2026-12-26 晚 22:21：图标重做 v3「海蓝 · 数独竖排」

用户 22:21：「图标还是不是很好看。」（PR #22，分支 `agent/sudoku-puzzles-af120ba06859-icon3`，合并 `53a48cc8`；替换 21:04 的 v2「米白墨绿」）。

- **为什么再换**：v2 按「数/独 上下竖排、一样大」做了米白+墨绿，但 60px 主屏上像文字标签、不够「App 图标」；v1 朱砂九宫又太花。v3 取中间：亮蓝渐变底 `#4C8DFF → #1B46B8`（与 App 内墨蓝/高亮蓝一致）+ 左上柔光 + 极淡 3×3 九宫格线 + 白色粗体「数」「独」上下竖排、同字号（PingFang SC Semibold + 描边 + 柔和投影；60–76px 清晰）；无内框/印章/纸感。favicon = 同色系圆角蓝瓦片 + 白「数」；maskable = 同设计 0.80 安全区。
- **备选方向**（`artifacts/icon/icon-v3-before-after.png` 底部，未上线）：A 米白墨绿+细九宫格、B 墨绿底米白字、C 深蓝金；用户点名编号可秒切。
- **缓存**：`apple-touch-icon-{180,167,152,120}-v4.png` 新文件名（v3 的 `-v3` 已删；legacy `apple-touch-icon.png` 与站点根 `apple-touch-icon.png` 更新为新图）；`index.html` 四个 apple-touch-icon 指向 `-v4`、favicon/manifest `?v=4`；`site.webmanifest` 图标 `?v=4`；`build.mjs` 自检同步；`render-icons.mjs` 重新生成全部 PNG + `artifacts/icon/*-1024.png`。
- **用户侧**：删除旧主屏图标 → 重新「添加到主屏幕」（新 `-v4` URL 取新图；旧快捷方式不删不会刷新）。
- **验证**：`web npm test`、`npm run build` 通过；本地/线上图标 200 且尺寸 180/167/152/120/180；manifest 0 errors（`?v=4`）；`index.html` 4 个 apple-touch-icon + `?v=4` favicon/manifest；线上：2026-12-26 22:4x 合并 `53a48cc8`（PR #22）→ Deploy run `51961394573` **success**（gh-pages `33973e4e`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/>（cache-busted）实测：`index.html` 四个 `apple-touch-icon` 指向 `apple-touch-icon-{180,167,152,120}-v4.png` + `favicon.svg?v=4` / `favicon-32.png?v=4` / `favicon-16.png?v=4` / `site.webmanifest?v=4`；四尺寸 + 根 `apple-touch-icon.png` 均 200 且尺寸 180/167/152/120/180；Chrome `Page.getAppManifest` 0 errors（manifest `?v=4`、图标 `?v=4`）；真机「删旧主屏图标→重加」需用户操作（不可自动化）。
- **Before/After 证据**（`artifacts/icon/`）：`icon-v3-before-after.png`（Before v2 米白墨绿（线上 `f7d5bee`）vs After v3 海蓝：220px 大图、主屏 76px、180/120/60、3 个备选）；`icon-v3-1024.png`（新母版）、`icon-v2-1024.png` / `icon-v1-1024.png`（旧版存档）。

### 2026-12-26 晚：工具操作「闭环检测」（tool-loop-check，17 条闭环 / 180 断言）

用户 22:21：「就是操作呢，各种工具操作你尽量做一些闭环的检测。」（PR #23，分支 `agent/sudoku-puzzles-af120ba06859-loops`，合并 `610374b0`）。

- **做法**：`web/scripts/tool-loop-check.mjs`（`cd web && npm run check:tools`；零 npm 依赖，Node ≥ 22 + Chrome/Chromium/Playwright headless shell）用**真实鼠标/键盘事件**驱动构建后的静态页，每条闭环从 `localStorage.clear()` + 刷新开始，按「操作 → 界面可见结果（DOM）→ 导出状态 JSON → 导出记录 JSON → 撤销 → 回看/前进 → 刷新 → 重做 → 导出/导入」整圈断言；不 mock 状态。也支持 `--url <线上页>`、`--only <loop>`、`--json`、`--out`。
- **17 条闭环 / 180 断言**：填数(28) · 候选(20) · 自动1(11) · 着色(10) · 高亮(7) · 链(14) · 候选色(7) · 双值(11) · 双色(10) · ALS(8) · 多选(11) · 时间轴(10) · 重做(6) · 导出(7) · 导入(5) · 链分组(10) · 选关/随机/做过(6)。逐条验证内容见 [web/README.md](web/README.md)「工具操作闭环检测」节。
- **CI**：`.github/workflows/deploy-web.yml` 在 build 之后、发布 gh-pages 之前跑 `npm run check:tools`；闭环失败则不发布。
- **本地实测**：**17/17 loops，180 checks，0 failed**（约 2.5 分钟）→ `artifacts/tool-loop/local-report.json`、`local-run.log`；线上：2026-12-26 23:07 合并 `610374b0`（PR #23）→ Deploy run `51964576291` **success**（含新增步骤 **Tool closed-loop checks (headless Chrome)** ✓；gh-pages `7df765e4`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 用 `node web/scripts/tool-loop-check.mjs --url https://penglingwei.github.io/sudoku-board-dsh/` 实测：**17/17 loops，180 checks，0 failed**（约 8.5 分钟，`artifacts/tool-loop/live-report.json` / `live-run.log`）。CI 的 `check:tools` 门禁在 ubuntu-latest 上同样全过（同一轮 deploy 内 build 后、发布前执行）。
- **测试期间修掉的断言问题**（非产品 bug，记录以免再踩）：导出弹窗会清普通单选（选区相关步骤读导出后要重选）；候选「清空」按所选格生效（无选区时禁用）；「着色」改 fills → 属于 stateId（链/候选色/双色/ALS 才不进 stateId）；时间轴默认只显示最近 3 块（开始折叠进「更早」）；ALS legend 行是 HTML 不在 SVG 内；`data-sb-highlight-xy` 有辅助节点需按 cell 去重；分组链撤销后分组模式会重置。
- **已知限制**：headless Chrome 真实事件 + DOM/导出断言，不是真机触屏（真机手势见 `docs/touch-stylus-interaction.md`）；覆盖 web 静态页；chaos 专属工具（边界/颜色区域）与 DSH 卡片/侧栏由 `dsh/plugins/sudoku-board/ui-check/` 覆盖。

### 2026-12-26 晚 23:16：图标推倒重做 v4「数独小方块 / Sudoku Buddy」（Duolingo 风吉祥物，与网页左上角/favicon/DSH 统一）

用户 23:16：「图标不是颜色的问题，整个推倒重新设计，另外和网页左上角图标统一」；23:19：「图标重新推倒设计」「参考“多邻国”和网上其他数独app吧」。（PR #24，分支 `agent/sudoku-puzzles-af120ba06859-icon4`，合并 `d57392fa`；替换 22:21 的 v3「海蓝 · 数独竖排」）

- **推倒重做**：v1 朱砂九宫（太花）→ v2 米白墨绿竖排（像文字标签）→ v3 海蓝竖排（仍被否：「不是颜色的问题」）→ **v4 不再用文字标**：Duolingo 风吉祥物 **「数独小方块 / Sudoku Buddy」**——奶白圆角 3×3 数独格角色（中心格大眼+腮红+微笑的脸；周围彩色圆体数字 4 9 2 / 7 · 1 / 8 3 6；挥动的双手 + 橙色小脚），亮绿渐变底（多邻国绿 `#83E63A→#43B302`）+ 柔光 + 星点；手绘 SVG（数字 Arial Rounded MT Bold 粗圆体）；无「数/数独」文字；60–76px 主屏一眼是「数独 + 吉祥物」。
- **统一**：**主屏图标、网页左上角品牌标 `.brand-mark`、favicon、DSH 插件 `icon.svg` 全是同一幅「数独小方块」图**——左上角原蓝底「数」瓦片改为 `<img class="brand-mark" src="./icons/favicon.svg?v=5">`（CSS 只留尺寸/圆角/阴影；深色主题同图）；favicon 即同一张圆角绿瓦片；DSH 插件 36×36 同步同图。
- **缓存**：`apple-touch-icon-{180,167,152,120}-v5.png` 新文件名（v3 的 `-v4` 已删；legacy `apple-touch-icon.png` 与站点根 `apple-touch-icon.png` 更新）；`index.html` 四个 apple-touch-icon 指向 `-v5`、favicon/manifest `?v=5`；`site.webmanifest` 图标 `?v=5`；`build.mjs` 自检同步；`render-icons.mjs` 重生成全部 PNG + `artifacts/icon/*-1024.png`。
- **备选底色**（同一吉祥物，未上线，用户点编号可秒切）：A 数独蓝、B 阳光黄、C 珊瑚橙（母版 `artifacts/icon/icon-v4-alt-{blue,yellow,coral}-1024.png`；默认多邻国绿）。
- **用户侧**：删除旧主屏图标 → 重新「添加到主屏幕」（新 `-v5` URL 取新图；旧快捷方式不删不会刷新）。
- **验证**：`web npm test`、`npm run build` 通过；本地/线上图标 200 且尺寸 180/167/152/120/180；manifest 0 errors（`?v=5`）；`index.html` 4 个 apple-touch-icon + `?v=5` favicon/manifest；左上角 `.brand-mark` 实际渲染同一吉祥物标（Before/After 截图）；线上：2026-12-26 23:33 合并 `d57392fa`（PR #24）→ Deploy run `51968147209` **success**（含 Tool closed-loop checks ✓；gh-pages `4a57a4f7`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 实测：index 四个 `apple-touch-icon` 指向 `-v5` + `favicon.svg?v=5` / `favicon-32.png?v=5` / `favicon-16.png?v=5` / `site.webmanifest?v=5`；四尺寸 + 根 `apple-touch-icon.png` + favicon 16/32 均 200 且尺寸 180/167/152/120/180；Chrome `Page.getAppManifest` **0 errors**（`?v=5`、图标 `?v=5`）；左上角 `.brand-mark` = `<img src="./icons/favicon.svg?v=5">` 实际渲染 34×34（1024 原图），与主屏图标同一幅「数独小方块」（线上截图 `artifacts/icon/live-after-header.png`）；真机「删旧主屏图标→重加」需用户操作（不可自动化）。
- **Before/After 证据**（`artifacts/icon/`）：`icon-v4-before-after.png`（Before v3 海蓝竖排（线上 `ac47c1b`）↔ After v4 数独小方块：主屏图标、主屏 76px、网页左上角 Before/After、favicon 32/16、180/120/60、3 个备选底色）；`icon-v4-1024.png`（新母版）、`icon-v4-alt-{blue,yellow,coral}-1024.png`；旧版存档 `icon-v3-1024.png` / `icon-v2-1024.png` / `icon-v1-1024.png`。

### 2026-12-26 晚 23:42：图标 v5「蓝白九宫 / Paper Grid」（回到 App 自己的蓝白纸墨风格；主屏 / 左上角 / favicon / DSH 统一）

用户 23:42：「图标和整体风格太不搭了」（v4 绿色 Duolingo 风吉祥物被否）。（PR #25，分支 `agent/sudoku-puzzles-af120ba06859-icon5`，合并 `d11f8da9`；替换 23:16 的 v4「数独小方块」）

- **回到 App 自己的视觉语言**：蓝色渐变瓦片（与主按钮同款蓝 `#3B7BF0→#1645B8`）+ 一块干净的 **3×3 数独棋盘**——九个白色圆角格、墨色数字 `4 9 2 / 7 · 1 / 8 3 6`、中心 `5` 用 App 蓝高亮（像被选中的格）；无卡通、无文字标、无印章；60–76px 主屏一眼是「数独 + 蓝白 App」，32px 左上角/16px favicon 认成迷你棋盘。
- **统一**：主屏图标 `icon.svg`、favicon `favicon.svg`、网页左上角 `.brand-mark`（`<img src="./icons/favicon.svg?v=6">`，阴影改蓝色系）、DSH 插件 `icon.svg`（36×36）全是同一幅「蓝白九宫」图；maskable 同设计 0.82 安全区。
- **备选方向**（同一九宫格思路，未上线，点名可秒切）：A 白纸蓝心（更素）、B 墨蓝奶油（深色系）、C 白纸浅格（无描边）；默认蓝白九宫；母版 `icon-v5-alt-{paper,ink}-1024.png` 等。
- **缓存**：`apple-touch-icon-{180,167,152,120}-v6.png` 新文件名（v4 的 `-v5` 已删；legacy 与站点根更新）；`index.html` 四个 apple-touch-icon 指向 `-v6`、favicon/manifest `?v=6`；`build.mjs` 自检同步；`render-icons.mjs` 重生成 PNG + `artifacts/icon/*-1024.png`。
- **用户侧**：删除旧主屏图标 → 重新「添加到主屏幕」（新 `-v6` URL 取新图；旧快捷方式不删不会刷新）。
- **验证**：`web npm test`、`npm run build` 通过；本地/线上图标 200 且尺寸 180/167/152/120/180；manifest 0 errors（`?v=6`）；`index.html` 四 apple-touch-icon 指向 `-v6` + `?v=6` favicon/manifest；左上角 `.brand-mark` 渲染同一迷你棋盘标（Before/After 截图）；线上：2026-12-26 23:48 合并 `d11f8da9`（PR #25）→ Deploy run `51970602366` **success**（gh-pages `fe22c686`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 实测：index 四个 `apple-touch-icon` 指向 `-v6` + `favicon.svg?v=6` / `favicon-32.png?v=6` / `favicon-16.png?v=6` / `site.webmanifest?v=6`；四尺寸 + 根 `apple-touch-icon.png` + favicon 16/32 均 200 且尺寸 180/167/152/120/180；Chrome `Page.getAppManifest` **0 errors**（`?v=6`、图标 `?v=6`）；左上角 `.brand-mark` = `<img src="./icons/favicon.svg?v=6">` 实际渲染 34×34（1024 原图），与主屏图标同一幅「蓝白九宫」（线上截图 `artifacts/icon/icon-v5-live-header.png`）；真机「删旧主屏图标→重加」需用户操作。
- **Before/After 证据**（`artifacts/icon/`）：`icon-v5-before-after.png`（Before v4 绿色吉祥物（线上 `72169bdd`）↔ After v5 蓝白九宫：主屏图标、主屏 76px、网页左上角 Before/After、favicon 32/16、180/120/60、3 备选）；`icon-v5-1024.png`（新母版）、`icon-v5-header.png`、`icon-v5-alt-{paper,ink}-1024.png`；旧版存档 `icon-v4-1024.png`（吉祥物）/ `icon-v3/v2/v1-1024.png`。

### 2026-12-26 晚 23:40：版本检测 + 「新版本已就绪」刷新通知（旧页自动发现 GitHub Pages 更新）

用户 23:40：「加上版本检测，如果 github pages 有更新，页面弹出刷新通知（设计好看点）」。（PR #26，分支 `agent/sudoku-puzzles-af120ba06859-update`，合并 `9c47b009`）

- **版本号**：`web/build.mjs` 生成 `BUILD_VERSION`（CI `SB_BUILD_VERSION=${{ github.sha }}` 前 12 位；本地 `git rev-parse --short=12 HEAD` + `-dirty`；兜底时间戳），同时写入 `dist/index.html` 的 `<meta name="sb-version">`、`app.js?v=` / `styles.css?v=`（换版本 → 新 URL）、`dist/version.json`（`{app, version, builtAt}`，随 gh-pages 发布）；构建自检三处一致。
- **检测**：打开 2.5s 后检查一次、之后每 45s、切回前台 / 聚焦 / 联网即时检查；`fetch('./version.json?ts=…', {cache:'no-store'})` 6s 超时；远端版本 ≠ 本页版本 → 弹通知；失败（404/500/超时/坏 JSON/离线）静默忽略。
- **通知设计**：右下角浮层（手机 ≤640px 底部通栏 + safe-area）；白→浅蓝渐变卡片 + 柔光 + 同款蓝白九宫标（圆角瓦片 + 蓝色 ✦ 角标轻脉冲）+ `NEW` 胶囊 + 「新版本已就绪」+「刷新即可用上最新版本；做题进度会自动保留。」+ 幽灵「稍后」+ 蓝色渐变「立即刷新 ↻」；深色主题自动换深色卡片；入场滑入；`prefers-reduced-motion` 关动画；`role="status" aria-live="polite"`。
- **稍后**：只在本标签页 `sessionStorage` 记住该版本（不重复打扰）；出现更新版本仍会再弹。**立即刷新**：`?v=<新版本>` 重载（新 index 引 `app.js?v=<新版本>` / `styles.css?v=<新版本>` 不吃旧缓存），进度/草稿在 localStorage 自动保留。
- **文件**：`web/src/update-notice.js`（纯函数：normalize / shouldNotifyUpdate / URL / dismissed / fetchRemoteVersion，可单测）、`web/test/update-notice.test.mjs`（`npm test` 第 4 组）、`web/src/app.js`（`UpdateNotice` + 检测 effect）、`web/styles.css`（`.sb-update*`）、`web/build.mjs`、`web/index.html`（`<meta sb-version>`）、`.github/workflows/deploy-web.yml`（`SB_BUILD_VERSION`）、`web/scripts/tool-loop-check.mjs`（CDP 事件监听 + 第 18 条闭环 `update`，CDP `Fetch` mock `version.json`）。
- **验证**：`web npm test`（含 update-notice 单测）通过；`npm run build` 通过（meta/index/version.json 一致）；本地工具闭环 **19/19 loops / 212 checks / 0 failed**（`--only update` 13 checks：同版不弹 / 弹卡片（文案·无障碍·设计·图标·位置）/ 稍后隐藏+记住 / 同版不再弹 / 更新版本再现 / 真实点击立即刷新 → `?v=` 重载 + 棋盘恢复 + 通知消失 / 500 静默；当时 18/18 → 后加 `qa` loop 共 19/212）；本地真实 Chrome 截图 Before/After（浅色/深色/手机）。**线上真实跨部署触发（2026-12-27 01:01）**：00:55:57 打开的旧页（`9c47b00` 构建，meta `9c47b009d29f`）一直不刷新 → 合并部署 QA PR `227dd751` 生效后，**旧页自动弹出「新版本已就绪」**，`data-web-update-version=227dd751b5e1`（= 新部署版本），截图 `artifacts/update-notice/live-real-trigger.png`；新部署线上 `index` meta / `app.js?v=` / `version.json` 均为 `227dd751b5e1`；线上 `--only update` **13/13 checks** 通过；合并 `9c47b009` → Deploy run `51974571269` success（gh-pages `4e8611fc`）。（注：证据提交 `37dc5bd` 也触发了一次同内容再发布 → Deploy run `51980752422` success、gh-pages `c57f7808`，线上 `version`/`meta`=`37dc5bd49012`；之后 main 上任意提交都会以新 sha 重建同内容，线上版本号随之更新，行为不变。）
- **Before/After 证据**（`artifacts/update-notice/`）：`before-after.png`（Before = 线上 `fe4051b` / `d11f8da9` 部署：无通知；After = 本 PR 构建 + mock `version.json=demo-next-0001`：桌面 1280×900 浅色/深色、手机 390×844、通知卡片特写；同盘面 Nx25 未编辑）；`before-desktop-light.png`、`after-desktop-light.png`、`after-desktop-dark.png`、`before-mobile-light.png`、`after-mobile-light.png`、`toast-desktop-light.png`、`toast-desktop-dark.png`。
- **限制**：① GitHub Pages CDN 缓存：部署后 `version.json`/`index.html` 生效约 30–90s；旧页最多晚一次轮询（45s）弹通知，若点刷新时 CDN 仍为旧 index 会下次再提示。② 仅页面开着/切回时检测（无推送/Service Worker）。③ 同构建重复部署不弹；本地 `-dirty` 构建与线上版本不同，不误触发。
- **用户侧**：页面开着即可——新版本部署后右下角自动出现「新版本已就绪」，点「立即刷新」；进度自动保留；点「稍后」只在本标签页本次不打扰。

### 2026-12-27 晚（11:03–11:08 UTC 用户反馈）：点选优先（取消长按多选/抖动死区）+ 图标 v6.1 小尺寸简化 & 主屏缓存 -v8

用户：「网页打开左上角的头像很糊啊，icon很糊，然后添加到主屏幕时候产生的那个图标也不是你这个」「我要某种长按还是怎么着才能切换高亮，是咋回事啊？」「是不是长按多选这个功能和切换高亮是冲突的呀？这个判断有点不对吧？」「不能说我按的时候稍微有一点偏移就会认为是多选，但其实又没有多选，又没有切换高亮。我手啊、鼠标啊总会抖一下，对不对？」「然后我想选那个格子去候选数，也很难选中，要按好久才能切换到我想的那格子。就说如果搞不定，你就去参考网上的那个数独网站好不好？你不要随你感觉写，然后各种判断又是冲突的，整个工具都被你搞坏了」。（PR #30，分支 `agent/sudoku-puzzles-af120ba06859-gesture-v8`）

- **点选优先（参考 sudoku.coach；删掉自创长按/阈值判定）**：
  - 旧构建实测（`9c47b00-dirty`，`artifacts/gesture-fix/compare.json`）：鼠标按下后漂移 **9×5px** → `sel=[] hl=[]`（什么都不发生；6px 死区 + 丢原生 click）；候选模式抖动点空格 → `sel=[]`（「选格子很难选中，要按好久」）；按住 ~500ms+轻微移动 → 一次性多选（`多选` 按钮仍 OFF）且不切高亮（「被当成多选，但又不是多选，也没切高亮」）。
  - 新模型：**鼠标（多选 OFF）= 原生 click**（选格 / 点已填格切/取消高亮 / Ctrl·Cmd·Shift 纯选择；无 pointer capture、无死区、无长按画画；Ctrl/Cmd/Shift 由 pointerup 合成，macOS Ctrl+click 不再弹右键菜单）；**触屏（多选 OFF）**：轻点=选格+已填格切/取消高亮，抖动容差 **28px**，**无 500ms 计时器**（按住多久松手都算轻点），>28px 才手动滚页；**手写笔**：轻点容差 18px，按住拖动=一次性逐格加选（不切高亮）；**多选只由** `多选` 按钮、桌面 `Ctrl/Cmd+click`、`Shift+click` 矩形、手写笔拖动开启；多选 ON 后拖动=逐格加选。长按不再触发多选；旧的「长按 500ms＝一次性多选 / 触屏长按进入多选」描述作废（历史段保留原文）。
  - 改后实测：抖动点已填 `r1c4` → 选 `r1c4` + 高亮 4；抖动点空格 `r1c1`（候选）→ 选中（再点候选 3 → `r1c1:3`）；按住 750ms 松手 → 仍=点击（选 `r1c4` + 高亮 4、多选 OFF）；触屏轻点 +14×8 漂移 / 按住 150ms + 漂移 −12×10 / 按住 720ms 不拖 → 全部=轻点切高亮、`多选` OFF。
  - 代码：`client.js` `gesturePointerDecision`（鼠标/触屏 多选 OFF → `'tap'`；`TAP_SLOP_TOUCH 28 / PEN 18 / MOUSE 24` 仅用于触屏滚动/笔拖/多选拖动；删 500ms `press.timer` 与 long-press 分支）、`handleCellPointerDown` 鼠标多选 OFF 提前 return + 修饰键 pointerup 合成、触屏 tap/scroll 简化分支；`test/run.mjs` 手势单测更新；`hlsw` 新增 7 条真实鼠标抖动/慢按/候选选格/多选断言（95→102）；帮助弹窗 `p-touch` 改写。
- **图标 v6.1（小尺寸简化 + 主屏缓存）**：
  - 左上角/标签页糊：详细版 `favicon.svg`（9 个小数字 3–4px + 细边 + 星点）缩到 32px 糊 → **小尺寸简化版**：去掉小数字/星点，厚墨线九宫格 + 中心柔蓝格大蓝 5；`favicon-32/16`、`.brand-mark`（`favicon.svg?v=8`）、DSH 插件 36×36 用简化版；主屏/大图标仍完整 9 数字版 `icon.svg`；旧详细版归档 `artifacts/icon/v6/favicon-detailed.svg`，新简化版 `favicon-small.svg` + `favicon-v6-small-1024.png`。
  - 主屏不是新图标：v5/v6 复用旧 URL（apple-touch / icon-192/512）→ 系统缓存/旧快捷方式/Android manifest 继续旧图 → 全部换 **`-v8`** 新文件名（`apple-touch-icon-{180,167,152,120}-v8.png`、`icon-192-v8`、`icon-512-v8`、`icon-maskable-512-v8`）+ unsized link + `apple-touch-icon-precomposed` + `-180x180` + 根目录回退（build 写 `apple-touch-icon.png` / `-180x180` / `-precomposed`）；manifest icons 换 `-v8` 文件名 + `?v=8`，background `#f4f3ef` / theme `#1b46b5`；旧名文件也更新为 v6 图兜底；`favicon/manifest ?v=8`、`build.mjs` 自检同步；帮助 `p-home` 写明删旧快捷方式→刷新→重加、仍不更新清 Safari 网站数据。
  - 用户侧：主屏旧快捷方式必须删掉重加（iOS 沿用旧 WebClip 图标）；Android 重加即取 manifest `-v8` 新图。
- **证据**：`artifacts/icon/icon-v8-small-home-before-after.png`（A 左上角 Before=线上 v7 详细版 32px 糊 ↔ After=简化版清晰；B 主屏/manifest Before=v5 旧 URL ↔ After=完整版 `-v8` 新名 + 回退）+ 原图 `artifacts/icon/v8/`；`artifacts/gesture-fix/compare.json`（旧/新真实鼠标对比）；`web/README`「点选优先 + 图标 v6.1」节。
- **回归**：`npm test`（含 `annotation-spec`）通过；`npm run check:tools` 本地 **20/20 loops / 314 checks / 0 failed**；`hlsw` 单跑 102/102；线上 合并 `5daffb53`（PR #30）→ Deploy run `52050575082` success（CI 全量 20/20 / 314 checks；gh-pages `667995ff`）；线上（cache-busted）`index` meta / `version.json` 均 `5daffb53fa61`；`index` 含 `favicon.svg?v=8`、`favicon-32/16?v=8`、unsized + `-v8` 四尺寸 apple-touch、`apple-touch-icon-precomposed.png`、`site.webmanifest?v=8`；品牌标 `./icons/favicon.svg?v=8` 32×32、页面 bg `rgb(244,243,239)`；`-v8` 全部 200（`apple-touch-icon-{180,167,152,120}-v8` 28886/25680/22708/15830 B、`icon-192-v8` 32019、`icon-512-v8` 136300、`icon-maskable-512-v8` 130213、`favicon.svg?v=8` 2343 B、`apple-touch-icon-precomposed`/`-180x180`/根 `apple-touch-icon.png` 200）；`site.webmanifest?v=8`：4 icons 均 `-v8`、background `#f4f3ef` / theme `#1b46b5`；线上真实截图 `artifacts/icon/v8/live-v8-*`；线上 `--only hlsw` **102/102** 通过（`artifacts/tool-loop/live-hlsw-v8-report.json` / `live-hlsw-v8-run.log`）；证据提交再发布同内容（新 sha）。

### 2026-12-27 白天（续）：图标 v6「卡通棋盘」+ UI v4「纸墨清朗」

用户 01:39 UTC：「另外6个图标呢，第五个的那个棋盘格子挺卡通的，不错。不需要卡通人了，你画的卡通人都有点怪怪的，恐怖谷效应」；01:40：「UI 也是要改一下哈。这个方向是可以，但是还是以那个题目为服务，就是说用户做数独都是干干净净的，带点那种很克制的设计，当然也得有设计哈」；01:40:38：「图标这个方向也改进一下」。（PR #29，分支 `agent/sudoku-puzzles-af120ba06859-uiv6`）

- **图标 v6「卡通棋盘 / Playful Board」**（当前生效）：只留用户点名的第 5 个（E）棋盘格子——去掉所有卡通人/探头/手（恐怖谷）；白格粗体数字 `4 9 2 / 7 · 5 · 1 / 8 3 6` + 中心柔蓝格蓝 5、厚墨线 34px 圆角外框、格圆角 38、微倾 -5°、深蓝渐变底 + 柔光 + 大圆角投影 + 少量星点；favicon 版棋盘更大更粗（812 / 墨线 46 / 字 114）圆角透明角，20–34px 也认得出；**主屏 `icon.svg` / maskable 0.82 / favicon / 左上角 `.brand-mark` / DSH 插件 36×36 同一幅**；`-v7` 文件名 + `?v=7` 破缓存（旧 `-v6` 删，v5 归档 `artifacts/icon/v5/`）；帮助文案/更新通知图标/`render-icons.mjs` 同步；`dsh/plugins/sudoku-board/icon.svg` 同源。
- **UI v4「纸墨清朗」**：不是加卡通——做减法 + 提质感：暖纸底 `#F4F3EF`、墨色 `#1B2330`、唯一钴蓝 `#1B46B5`（与图标蓝 5 同族）；棋盘白纸卡片 + **2px 墨线框**（呼应 v6 图标）；页签改安静文字页签（激活 = 柔钴蓝底 + 细边 + 钴蓝字，不再实心蓝墙）；键盘/选项白底细边（激活 = 柔蓝）；快捷行透明细边；只有「导入题目」/「立即刷新」是实心钴蓝。深色：暖墨黑 `#0B0E13` + `#141920` 卡片 + 柔白墨框 + 柔蓝激活。**只做皮肤覆盖**（`web/styles.css` 末尾「UI refresh v4」块，不动宽高/栅格/触摸尺寸）→ 20 条闭环（横屏两栏/44px/短屏/toast 几何）全部保持。
- **回归**：`npm test` + `npm run build` + `npm run check:tools` → 本地 **20/20 loops / 307 checks / 0 failed**；线上 合并 `ae25ed7d`（PR #29）→ Deploy run `52045062521` success（CI 全量 20/20 / 307 checks；gh-pages `3cd5baf1`）；线上（cache-busted）：`index` meta / `app.js?v=` / `styles.css?v=` / `version.json` 均 `ae25ed7d36ac`；`-v7` 图标全部 200（180/167/152/120 = 28886/25680/22708/15830 B、`favicon.svg?v=7` 3795 B、favicon-32/16、icon-192/512、maskable-512）、`site.webmanifest?v=7` 解析正常（name=数独 · Sudoku Board，4 个图标均 `?v=7`）；`index` 四 apple-touch-icon 指 `-v7`、favicon/manifest `?v=7`；品牌标 `./icons/favicon.svg?v=7` 32×32；线上计算样式：bg `rgb(244,243,239)`、棋盘卡圆角 20px、墨线框 `rgb(27,35,48) 0 0 0 2px`、激活页签 `rgb(237,242,255)` / `rgb(27,70,181)`；真实截图 `artifacts/ui-refresh/live/live-ui-1280x900-{light,dark}.png`、`live-ui-390x844-light.png`；线上 `--only hlsw` **95/95** 通过（`live-hlsw-ui-report.json`）。
- **Before/After 证据**：`artifacts/icon/icon-v6-before-after.png`（Before = v5 蓝白九宫（线上 `227dd751`）↔ After = v6 卡通棋盘：180 主屏 + 34px 页头「数独」）+ `artifacts/icon/v6/*.svg` + `icon-v6-1024.png`；`artifacts/ui-refresh/ui-refresh-before-after.png`（Before = 线上旧版 `227dd751 / 9c47b00-dirty`（v5 + UI v3 蓝药丸风）↔ After = 本 PR（v6 + UI v4）：1280×900 浅/深色、390×844、844×390 横屏同题同视口真实截图）+ `before/` `after/` 原图。

### 2026-12-27 白天：高亮切换交互修复（各工具 toggle / 空区取消）+ 例行化监测

用户 01:37 UTC：「还有就是你模拟真实的鼠标操作，然后切换高亮啊这些操作，主要是切换高亮。我经常要点很多很多下才能换回去，比如说在其他工具，尤其是候选数啊、链啊、还有什么呢？还有那个双色啊，这些工具下，我点那种已经填好的格子呢？或者说点空没有候选数的区域，我其实是想切换高亮，但是你这边就没有闭环的检。……这种类似吧，很多这种交互，你都得加上例行化的监测」；01:37:48：「点很多下这种，就是在你第一个issue做完之后，就很奇怪，好像做的还是不对，引入了更多的bug呀，给人这种感觉」。（PR #28，分支 `agent/sudoku-puzzles-af120ba06859-highlight`）

- **真实鼠标复现（旧逻辑，`9c47b00-dirty` 构建）**：点已填格只 `setHighlightDigit(d)` —— 再点同格永远保持（不 toggle）；链/双色/候选色里点空无候选格只是选中空格、高亮仍卡住（链还给「请直接点候选数字…不是点格子空白」）；ALS 构建器点已填格只报「不能加入组」、高亮完全不动；这些工具内既无高亮数字按钮/pressed 态、也无「点空白取消」入口 → 想取消/换回只能切到高亮页签点清除或乱点；且工具闭环 19 条里**没有任何一条断言覆盖**（只有高亮页签的 sticky/XY/清除）。→ 用户体感「点很多下」「第一个 issue 后引入更多 bug」。
- **修复规则**：
  - **任意工具点已填格 = 点对应高亮数字按钮**：不同数字 → 切换；**同数字且同一格 → 取消（toggle off）；同数字的另一格 → 保持高亮并把取消锚点移到新格**（**2026-12-27 晚（续三）修正**：旧规则任意同数字格都取消 → 点预置的多个相同数字时忽亮忽灭；现在反馈文案「再点该格取消」字面成立；锚点见 `highlightCellRef`，同格取消仍保留该格选区）；`'xy'` 视为不同 → 切数字；点已填格仍选中该格；非高亮工具给文字反馈（`已高亮数字 N（再点该格取消…）` / `已取消高亮（再点该格可重新高亮）`）。
  - **链/双色/候选色**：高亮激活时，普通点空无候选格 / 有候选格的非数字空白处 / 棋盘空白边距 = **取消高亮 + 清空选区** + `已取消高亮（点已填格可再切回；点候选数字继续本工具）`（**续十七已反转**：三字符工具统一为点格子空白=选中该格、高亮保持；棋盘边距保持高亮+选区；见「续十七」）；候选数字点击 = 工具动作（链起点 / 双色起点 / 候选色）且高亮保持；多选 ON / Ctrl / Shift 纯选择不清；高亮关闭时维持旧行为。**ALS 构建器**：点已填格 = 切高亮（不加组）+ 提示；点空格仍加入 ALS 组、高亮保持。
  - **单元格工具（高亮/填数/候选/着色/边界）**：选空格仍保持高亮 sticky；`0`/清除清高亮+选区；`Escape` 只清选区/多选；键盘回退（未选格或只选给定格 1–9 = 高亮）不变。
  - **多选 ON**：同高亮数字的已填格仍=纯勾选（不清高亮/不清多选框）；异数字=切高亮并按「高亮切换取消多选框」清选区（多选按钮仍 ON）；**Ctrl/Cmd/Shift 纯选择**永不改高亮。
  - 不改 `stateId`/盘面/候选/标注/历史；高亮仍 view-only。
- **例行化监测**：新增工具闭环第 20 条 **`hlsw`（95 checks，真实鼠标，约 46s）**——8 工具（highlight/digit/candidate/color/link/two/candcolor/als）× 已填格开/关/重开/换 5/切回 4 + 空无候选格（字符工具取消+清选区；单元格工具 sticky；ALS 加组保持）+ 棋盘空白边距取消 + stateId/历史/given 不变；Nx25+全标 3 字符工具 × 有候选格空白处取消 + 候选数字动作且高亮保持；多选 ON 同/异数字；Ctrl/Shift 纯选择；填数给定格键盘 3 开/关。`--only` 支持逗号列表（`--only hlsw,qa,update`）；新增 `npm run check:hl`；新增 `.github/workflows/live-monitor.yml` 每日 22:00 UTC（06:00 CST）+ 手动对线上跑 `hlsw,qa,update`（`LOOP_BOARD_TIMEOUT=45000`，失败即红、报告 artifact）；每次部署 CI 仍跑全量。
- **回归**：`npm test` + `npm run build` + `npm run check:tools` → 本地 **20/20 loops / 307 checks / 0 failed**（约 3.6 分钟；`hlsw` 单跑 95/95 / 46s）；线上：合并 `acada30f`（PR #28）→ Deploy run `52043115612` success（CI 全量 20/20 / 307 checks）；线上（cache-busted）`--only hlsw,qa,update` → **127 checks 全过**（hlsw 95 / qa 19 / update 13；`artifacts/tool-loop/live-hlsw-report.json` / `live-hlsw-run.log`）；当时线上 meta/version=`acada30f4fc7`；UI 版 `ae25ed7d36ac` 上再跑 `--only hlsw` **95/95** 通过（`artifacts/tool-loop/live-hlsw-ui-report.json` / `live-hlsw-ui-run.log`）。
- **Before/After 证据**（`artifacts/highlight-switch/highlight-switch-before-after.png` + `before/`/`after/` 各 5 张，真实 CDP 鼠标 1280×900）：A 链·双击已填格（旧：仍高亮 4；新：取消+反馈）；B 链·高亮后点空无候选格（旧：仍高亮 4+选中空+r2c1；新：取消+清选区+反馈）；C ALS 构建器·点已填格（旧：只报错无高亮；新：切高亮+提示不加组）；D 双色·双击已填格；E 双色·高亮后点空。Before = 修复前构建 `9c47b00-dirty`（线上旧版同逻辑），After = 本 PR 构建 `605697c72ee5-dirty`。

### 2026-12-27 凌晨：产品实测 QA（真实用户探索测试）+ 11 项交互/布局修复

用户 23:56：「另外安排一个产品测试，继续测各种产品 UI 交互的问题（是模拟真人测试，不要假测试）」。（PR #27，分支 `agent/sudoku-puzzles-af120ba06859-qa`，合并 `227dd751`）

- **测试方式**：两个独立 QA 子代理（桌面 1280×900/1440×900 真实鼠标键盘；手机 320–844 宽 + 横屏 + 平板 + 真实 `Input.dispatchTouchEvent` + 深色）用真实 Chrome 像真人一样探索，不写 happy-path 脚本、不 mock 状态；发现即复现 ≥2 次并截图。报告全文 `artifacts/product-test/qa-report.md`（+ `report-desktop.md` / `report-mobile.md`）。
- **发现**：桌面 **P0 0 · P1 4 · P2 5 · 待确认 1**；手机 **P0 1 · P1 1 · P2 5**（共 17 条 + 1 待产品确认）。Top：横屏棋盘 22×22；更新提示盖快捷行/按钮 31–36px；导出状态只读却提示可编辑；弹窗不锁焦点（Tab+Enter 在背后开导入、Esc 连清选区）；给定格键盘 1–9 无反应；导入 216 条错误墙；回看截断后旧提示残留；填数选空格高亮无按下态/备注不提；320 顶栏 48px 塞 4 字；帮助「知道了」/导出按钮在短视口被裁；弹层触控 30–36px。
- **修复（11 项，详见 `web/README.md`「产品实测 QA 与修复」）**：① 横屏/短屏布局（≤760 高短竖屏满宽棋盘；≤560 极端视口按高适配；640–959 宽横屏改「左棋盘 + 右工具卡滚动」两栏，844×390 294px、667×375 269px、900×800 也两栏）；② 更新条 ≤959 单行紧凑（高 62px、top≥快捷行 bottom、按钮 44px）+ 弹窗打开时隐藏；③ 弹窗 inert + 焦点入弹窗 + Esc 捕获阶段消费 + client.js 检测 `[data-web-modal]` 忽略盘面快捷键 + 真实 Tab 焦点锁弹窗；④ 给定格键盘 1–9 回退高亮（client.js）；⑤ 导出状态文本框可编辑（复制/下载 .md 用改后文本）；⑥ 导入错误封顶前 8 条 + 「还有 N 条」+ 错误框可滚；⑦ `commitHistory` 截断未来时替换旧「保留为灰色」提示为「已丢弃后面的 N 个后续节点」；⑧ 高亮备注「盘面仍高亮数字 N」；⑨ 弹层/提示 44px 触控目标；⑩ 帮助弹窗 flex（正文内滚、知道了固定）；⑪ 导出/状态弹层短视口固定操作区 + 320 短标签（记录/状态）。
- **未改 / 待产品确认**：2+ 纯选区（Shift/Ctrl 且多选 OFF）在高亮切换后保留——代码注释称有意，`docs/touch-stylus-interaction.md:115` 与任务口径写应清空，三处口径冲突，待定夺；导入 `81 位+XYZ` 宽松忽略多余字符（低优先）；极端窄横屏（<640 宽）退化为单列滚动。
- **回归**：工具闭环新增第 19 条 `qa`（19 checks；CDP 视口切换 + 真实鼠标/键盘/触摸 + `Fetch` mock 更新条）：横屏 844×390/667×375 棋盘与两栏、375×667 满宽、320 短标签、390×844 更新条不压快捷行+44px+可关、给定格键盘高亮、备注提示、导出状态编辑+复制、说明弹窗 inert/Tab/背后点击/Esc 保多选、导入错误封顶、回看截断反馈替换 → 本地 **19/19 loops / 212 checks / 0 failed**（`artifacts/tool-loop/local-report.json` / `local-run.log`）。
- **Before/After 证据**：`artifacts/qa-fixes/qa-fixes-1.png`（布局与弹层 8 组：横屏 844×390、390×844 更新条、900×800 更新条、375×667、320 顶栏、320 导出弹层、说明弹窗、768×1024 更新条）；`qa-fixes-2.png`（交互与反馈 5 组：导出状态可编辑、给定格键盘高亮、高亮备注、导入错误封顶、回看截断反馈）；`before/` = QA 报告旧构建截图，`after/` = 本 PR 构建真实截图；`artifacts/product-test/qa-report.md` = 完整报告。
- **线上验证**（2026-12-27 01:0x）：合并 `227dd751`（PR #27）→ Deploy run `51978851809` **success**（CI 内 `check:tools` 全量 19/19 loops / 212 checks 通过；gh-pages `ddb91a21`）→ 线上（cache-busted）实测：`index` meta `sb-version=227dd751b5e1`、`app.js?v=227dd751b5e1`、`version.json.version=227dd751b5e1` 一致（证据提交 `37dc5bd` 再发布后线上为 `37dc5bd49012`，同内容）；**线上 `--only qa` 19/19 checks 通过**（横屏 844×390/667×375 棋盘与两栏、375×667 满宽、320 短标签、390×844 更新条不压快捷行+44px+可关、给定格键盘 3 切高亮、备注、导出状态可编辑+复制、说明弹窗 inert/Tab/背后点击/Esc 保多选、导入错误封顶、回看截断反馈替换；`artifacts/tool-loop/live-qa-report.json`）；**线上 `--only update` 13/13 checks 通过**（`artifacts/tool-loop/live-update-report.json`）；旧页跨部署自动弹通知真实触发见上节 `live-real-trigger.png`；线上新布局 844×390 截图见 After 证据。完整线上 `--url` 全量 19 条本次因网络较慢未重跑（本地与部署 CI 全量通过；PR #23 时线上全量 17/17）。

### 2026-12-27 深夜：硬核第二弹（Nx56–Nx65，网页 40 题）+「一招制敌」统计

用户完成 Nx50 后反馈：「这个一招制敌呀，出题的时候发现了吗 也还行吧，再出点题目」。先查「一招制敌」：默认开局（全标候选 + 自动1）后 29 已知、52 空；用户选中的 `r2c2=4` 一填，自动1 会连填 51 格（48 裸单 + 3 隐藏单）直接 81/81——确实是一招到底。硬核第一弹 10 题都存在这种「单格一填 + 自动1 一路推完」的格（26,10,10,5,9,6,15,5,14,31；合计 131、平均 13.1、最少 5、最多 31），不是 Nx50 独有；出题验收里的「无强制链/试数」只约束规范路径（Nx50 仍需 15 步非单步 / 10 硬 / 7 类），没有把「单格假设是否一路推完」当作筛选条件，因此当时未专门发现/规避。Nx50 的 `r6c1:8` 双色起点并非制敌招：假设 `r6c1=8` 会推到 79 格并在 `r4c9`/`r6c6` 无候选；`r6c1=4` 才是 9 个一招格之一。

- **第二弹 10 题**（`puzzles/hard2-bank.json`，Nx56–Nx65 / 硬核练习 ⑪–⑳）：2026-12-27 两轮低开局定向 hunt——24 给定 6×12,000 + 4×12,000 attempts、23 给定 20,000 attempts（无候选）→ 11 条候选 → 剔除 1 条含 simple-coloring → 10 选。口径：唯一解、24 给定、K=25–31（实测 25,26,27,28,28,30,30,31,31,31；自动1 填 1–7 格、留 50–56 格）、非单步 11–19 步、硬技巧 8–12 步、6–9 类、同类 ≤3、0 步基础染色、1–3 条 XY链、2–6 步区块排除、无强制链/试数；10 个主看家技巧互不相同（双线风筝 / 唯一矩形 I / 摩天楼 / 带鳍水母 / Y翼 / BUG+1 / 带鳍X翼 / 剑鱼 / X翼 / W翼）。亮点：⑪ Nx56 同为 K=25、自动1 只填 1 格；⑭ Nx59 带鳍水母 + 九类十二步（19 步）；⑯ Nx61 带鳍水母 + BUG+1 收尾；⑫ Nx57 与 ⑮ Nx60 含 UR1+带鳍剑鱼；⑰ Nx62 带鳍X翼 + X链 + W翼；⑬ Nx58 摩天楼 + 3 条 XY链；⑱⑲⑳ 为 K=31 的 12–19 步收尾组。**一招格**：3,10,3,6,3,8,18,16,20,13（合计 100、平均 10.0、最少 3、最多 20），比第一弹少一些，但仍未能做到 0。
- **网页集成**：新增 `web/src/puzzles-extra.js`（由 `web/scripts/gen-puzzles-extra.mjs` 从 `hard2-bank.json` 生成，只含题面/元信息，无答案/路径/一招格统计）；`web/src/app.js` 用 `ALL_PUZZLES = [...BUILTIN_PUZZLES, ...EXTRA_PUZZLES]` 合并，原 30 题文件与 `puzzles.test.mjs` 不动，新增 `web/test/puzzles-extra.test.mjs` 守第二弹；网页内置 40 题（硬核 20 道），选关筛选 `全部 40 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10 / 硬核 20`；`tool-loop-check` picker 断言 30→40 并加 Nx56 载入校验；`reference/Nx56–Nx65.json` 已补齐（DSH/校验用）。尚未并入 `classic-bank.json` / `served`（先作为网页第二弹；后续要并入再走 `build-hard` 合并/复核）。
- **验证**：`cd web && npm test`（含新 `puzzles-extra.test.mjs`）与 `npm run build` 通过；部署 CI 跑全量 `check:tools`（含 40 卡 picker 与 Nx56 载入）与线上验证；`node puzzles/build-jiqi.mjs --verify --all`、`node puzzles/build-hard.mjs --verify --all` 复核原 55 题不受影响（上批验证 PASS）。线上验证回填见下。


