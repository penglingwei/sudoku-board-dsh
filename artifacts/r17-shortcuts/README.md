# 续十七（R17）证据 · 信息行快捷键 Z/X/C/V/B + 删候选不取消选中 + 双色颜色对选中蓝高亮 + 链/候选色点空白=选中该格

用户 2026-12-28 晚 17:14–17:39 UTC 五条反馈：
1. 17:14「撤销、双值、自动1、多选、重做，这几个快捷键 z x c v b」
2. 17:17「删除候选数，不要触发当前选中格子的 unfocus」
3. 17:35「“双色”工具，我选其他颜色对没有触发蓝色高亮呢？要用了这个颜色，才会高亮一下。你是不是又把需求理解错了。各个工具里的选项这么简单的事情怎么做不对呢？选中和没选中的UI永远做不对」
4. 17:37「“链”这个工具也有问题，我点后续框空白的地方，“高亮”的数字直接没了，没有高亮数字了」+「我点空白处，应该是选中该格子才对」
5. 17:39「“链”这个点空白取消“高亮”的bug是怎么引入的呢？」

## 身份

- **Before** = 线上 R16 `b7f454792d1d`（R16 代码 `9a0ca0dc` + docs 回填；2026-12-28 约 14:56 上线）。
- **After** = 本 PR 的 R17 本地构建（`web/dist`，`version dev-*`；同一台机器 1280×900、浅色主题、真实鼠标/键盘 CDP 探针）。
- 两套探针各用同一脚本跑 Before/After：`probe-r17.mjs`（快捷键 + 删候选不 unfocus）、`probe-r17b.mjs`（双色颜色对选中态 + 链/候选色点空白）。

## 改动摘要

- **快捷键重排**（`dsh/plugins/sudoku-board/src/87-board-card.js` keyHandler、`75-render-ui.js`）：信息行 5 个快捷操作 = **Z 撤销 / X 双值（原 B）/ C 自动1（原 N）/ V 多选（新增）/ B 重做（新增）**；5 个按钮都带角标 + `aria-keyshortcuts`；提示行 `Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做`；**XY 高亮从 X 让位到 Y**（仅高亮页签内）；旧 `N` 不再开自动1、`B` 不再是双值；`B` 重做仍是单击一次 = 时间轴末尾「重启」回题目最初（题目最初时无操作）。
- **删候选不 unfocus**（`87-board-card.js`）：删掉 `syncSelectionAfterEditorChange`（失去高亮候选 → 移出选区）及 3 处调用；删候选（单格/按钮/多选/清空/只删/自动1 侧效应/撤销）不再改变选区；高亮底只渲染未选中的同数字候选格（删掉高亮候选后该格蓝底退场、其它同数字格仍高亮）。
- **双色颜色对选中蓝高亮**（`web/styles.css` + `75-render-ui.js`）：网页选项白底 `!important` 盖掉了客户端内联选中背景、蓝底只绑 `aria-pressed`（已用/显示中）→ 选中不亮、用了才亮。现拆两态：**选中（`data-sb-two-active=true`）= 浅蓝底 `#edf2ff` + 蓝字 `#1b46b5`**（同其它工具选项/快捷按钮；未设起点也立即亮、hover 不洗白）；**显示中但未选中（`aria-pressed=true` 且非选中）= 白底 + 蓝边 + 蓝字**（次级状态）。DSH 卡片/侧栏：选中=实心蓝（原样）、显示中未选中=蓝边+蓝字（新增）。
- **链/候选色点候选框空白 = 选中该格 + 高亮保持**（`87-board-card.js`）：删掉「`glyphTool && 高亮激活` → 点空取消高亮+清选区」分支与棋盘空白边距取消分支；链/双色/候选色统一：点格子空白=正常选中该格（蓝）、高亮 sticky；点棋盘空白边距保持高亮+选区；点已填格照旧切/关高亮；只有点候选数字才做工具动作。
- **测试**：`quickkeys` 19（新增）、`candhl` 21（重写）、`two` 10→13（+3：选中蓝/显示中不混）、`hlsw` 115（改写：链/候选色点空=选中该格+高亮保持、边距保持）、`toolkeys` 7；全量 **31 loops / 538 checks / 0 failed**；plugin 12 套件 + web `npm test`；`ui-check --classic` 83/83。

## 根因（17:39 用户问的「链点空白取消高亮怎么引入的」）

1. **链/候选色点空白清高亮** = **2026-12-27 白天 PR #28「高亮切换交互修复」**引入：当时 01:37 用户说「在候选/链/双色这些工具下，点已填格、或点空没有候选数的区域，其实是想切换高亮」，修复把「点空」统一做成「**取消高亮 + 清选区**」并写进 `hlsw` 断言；之后双色在**续六**（18:21「高亮会被取消掉，不在预期内」）与**续十四**（13:29「点非候选区要能选中该格」）两次改成「选中该格 + 高亮保持」，但链/候选色没有跟着改，一直留着「取消高亮」。本次把三个字符工具统一。
2. **双色颜色对选中不蓝** = 网页 `web/styles.css` 的 `.board-host [data-sb-options]:not(...):not(...) > button { background: var(--surface) !important }` 把客户端的内联选中背景 `var(--sb-active-bg)` 盖掉；而软蓝高亮规则绑的是 `[aria-pressed="true"]`（= 已设起点/网显示中，即「用了这个颜色」）→ 选中的颜色对不亮、用了的颜色对才亮。现按状态拆开并提高选择器优先级。

## before-after.png（`probe-r17.mjs`；Before=线上 `b7f45479` / After=R17 本地）

| 行 | 内容 | 关键读数（Before → After） |
|---|---|---|
| A 信息行 | 5 按钮角标 + 提示行 | Before `撤销Z / 双值B / 自动1N / 多选(无键) / 重做(无键)`，提示 `… B 双值 · N 自动1 · Z 撤销` → After `撤销Z / 双值X / 自动1C / 多选V / 重做B`，提示 `… Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做` |
| B 删高亮候选 | 高亮 7、选 r1c1 删 6、7 | Before 选区 `[]`/0 框、工具条 `未选格`（unfocus）→ After 选区 `[r1c1]`/1 框、工具条 `r1c1 · 候选 9`、r1c1:7 高亮底退场、其它 7 格高亮 22 节点保持 |
| C 按键 | 高亮页签 `X`/`Y`；候选页签 `C`/`N`/`V`/`B` | Before：X=XY、Y=无、N=自动1、C=无、V=无、B=双值；After：X=双值（白框 19、XY 未按下）、Y=XY（2 节点）、C=自动1（填后 42 格）、N=无、V=多选、B=重做（回题目最初、`重启` 节点、重做按钮灰） |

原始数据：`before/results.json`、`after/results.json`。

## pair-blank-before-after.png（`probe-r17b.mjs`；Before=线上 `b7f45479` / After=R17 本地）

| 行 | 内容 | 关键读数（Before → After） |
|---|---|---|
| A 双色颜色对选中 | 进入双色页签；点未设起点的 深松绿/亮粉；设起点后选另一对 | Before：选中 深松绿 active=true 但 bg `rgb(247,246,242)`/白、字深色（无蓝）；已显示网的 夜航蓝点在「选中」也白/悬停底，蓝底反而在「已用」的 深松绿（`aria-pressed=true`）→ After：选中 深松绿 = bg `rgb(237,242,255)` + 蓝字 `rgb(27,70,181)`；未选中的 夜航蓝白底；「显示中未选中」的 深松绿 = 白底 + 蓝字 + 蓝边；选中 夜航蓝 = 浅蓝底+蓝字 |
| B 链/候选色点空白 | 高亮 4 → 链/候选色 → 点 r2c1 候选格空白处（非候选数字） | Before：高亮 22→0、选区 `[r1c4]`→`[]`、0 选中框、反馈「已取消高亮…」→ After：选中 `[r2c1]`/1 框、高亮仍 22 节点、selected `r2c1 · 候选 4 6 7`、无「已取消高亮」；候选色同样 22 保持、`[r2c1]`/1 框；棋盘空白边距保持 |

原始数据：`pair-blank/before/results.json`、`pair-blank/after/results.json`。

## 复现命令

```bash
# Before（线上 R16 已不再在线；结果见 before/ 与 pair-blank/before/）
node probe-r17.mjs  https://penglingwei.github.io/sudoku-board-dsh/ before-dir before
node probe-r17b.mjs https://penglingwei.github.io/sudoku-board-dsh/ before-dir before
# After（本地 web/dist 静态服务，如 python3 -m http.server 8802 --directory web/dist）
node probe-r17.mjs  http://127.0.0.1:8802/ after-dir after
node probe-r17b.mjs http://127.0.0.1:8802/ after-dir after
```

## 线上验证（已回填）

- PR #45 合并 `eb486dc5eadaa228da6a2fefceef46a8467db6be`；deploy run `52271581836` 成功；线上 `version.json` = `eb486dc5eadaa228da6a2fefceef46a8467db6be`（2026-12-28 18:08 UTC+8 左右上线）。线上 `--only quickkeys,candhl,toolkeys,two,hlsw`：**175 checks / 0 failed**（candhl 21、two 13、toolkeys 7、quickkeys 19、hlsw 115，`artifacts/tool-loop/live-r17-loops.json`）；线上 `probe-r17` / `probe-r17b` 复测见 `artifacts/r17-shortcuts/live-after/`、`pair-blank/live-after/`。

**线上复测读数**：`artifacts/tool-loop/live-r17-loops.json`（`175 checks / 0 failed`）；`live-after/results.json`（After 线上版：按钮 `撤销Z/双值X/自动1C/多选V/重做B`、删高亮候选后 `selection:['r1c1']`、按键 X=双值/Y=XY/C=自动1/V=多选/B=重做）、`pair-blank/live-after/results.json`（线上：选中 pair `bg=rgb(237,242,255)`/`fg=rgb(27,70,181)`；链/候选色空白点后选中 `r2c1`、高亮仍 22 节点）。
