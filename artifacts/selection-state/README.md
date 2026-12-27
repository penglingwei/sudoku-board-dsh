# 选中态 / 多选 / 双色点空：按用户预期改 — Before / After 证据（2026-12-27 晚（续六））

## 用户反馈（同线程）

- 18:08 UTC：「双值格、自动多选这些格，我选中它呢，是一个状态，然后鼠标点到其他地方去呢，又是一个颜色。我理解选中它是一个背景变成一个蓝色的状态嘛，但是好像我刚点它的时候它不是蓝色。就说你先查一下，然后你给我描述一下我这个bug的状态」
- 18:21 UTC：「双色这个工具有点改变了状态了吗？就是说我在双色区域如果点到了一个空的无法填色的区域的话，那个高亮会被取消掉，这个不在我的预期内」
- 18:22 UTC：「按照我的预期改，包括前面的双值啊，这些要么是开启，要么是关闭的状态」
- 18:23 UTC：「多选页也很奇怪，就是说有一个闪黑一下的这个动作，选中就是选中，没选中就是没选中，对吧？怎么会有一个深黑的一个状态？」

## 排查结论（Before 旧行为；见 `bug-report/`）

1. **选中不是一种蓝，而是两种**：最后点的那格 `selectionActiveFill rgba(11,79,189,.24)`（主，看着发深/“深黑”），之前选中的 `selectionFill rgba(11,79,189,.13)`（非主，浅）；叠上同数字高亮 `rgba(11,79,189,.14)` 后一格格是 `.24` / `.35` / `.14` 混色。多选里点新格 → 深色跳到新格、旧格变浅（「闪黑一下」「点到别处又是一个颜色」）。
2. **多选 ON 下第一次点已填格只切高亮，不选中**：`未选格`、无选区矩形/外轮廓，格底只有高亮 `.14` 浅蓝 + 蓝环（浅屏/手机上几乎像白色）→「刚点它的时候它不是蓝色」；同格再点一次才 `selected r3c4`。
3. **多选 ON 点不同数字已填格**：切高亮并按「高亮切换取消多选框」清空旧框；被点的格本身也没选中。
4. **双色（two）** 沿用了上一轮「链/候选色/双色 字符工具：点空无候选格 / 有候选格空白 / 棋盘空白边距 = 取消高亮 + 清选区」规则 → 双色里点到空的/无法填色的区域，高亮被取消（用户不在预期内）。

## 改动（After）

- `src/10-theme.js`：`selectionFill` 与 `selectionActiveFill` 统一为同一值（浅 `rgba(11,79,189,.24)`；深 `rgba(134,193,255,.32)`）→ **所有选中格同一种蓝**（`data-sb-selection-primary` 仍标最后选中格，只作逻辑/信息行用，不再有颜色深浅）。
- `src/70-render-board.js`：**选中的格不再叠加同数字/XY 高亮底色**（对应 `[data-sb-highlight]` 节点仍保留属性/环/候选强调，仅 `fill:'none'`；`highlightTints` 缓存键加 `selectedList`）→ 选中格不会因「高亮值格/含高亮候选的空格 vs 其它格」出现 `.24` vs `.35` 两色。
- `src/87-board-card.js`：
  - **多选 ON 点已填格**：同数字＝纯勾选/取消（高亮不变、锚点移到该格）；不同数字（或高亮 0）＝切高亮 + 旧多选框按「高亮切换取消多选」取消 + **点中的格直接成为选中蓝**（`skipMultiCancelOnHighlightRef` 让该次显式选择不被高亮切换 effect 清掉；`selectedCellsRef/anchor/multi` 同步）；始终 `多选` 仍 ON。→ 一次点击＝选中蓝；再点同格＝取消；点另一同数字格＝加选；点不同数字格＝旧框取消、新格选中。
  - **双色（two）点空无候选格 / 有候选格非数字空白 / 棋盘空白边距**：保持高亮（sticky）与选区不变 + 反馈 `双色：请点候选数字（点空不取消高亮，高亮保持 N；点已填格可切高亮）`；`handleBoardBlankClick` 对 two 直接 return。**链/候选色保持原「点空取消高亮」规则**（上一轮用户要求，未改）。
  - 双色点已填格的反馈改为 `已高亮数字 N（可点候选数字；点空不取消高亮）`（不再写「点空白区也可取消」）。
  - 双值/自动1/多选开关本身未改：仍是明确的开启/关闭状态；多选只切多选模式，选中/未选中两态统一蓝。
- 测试：`hlsw` 112→**114 checks**（+2：多选选两空格 fill 都 `.24`；点已填 5 后 r1c1 选中 `.24`、再点空格两格都 `.24`；双色点空/边距保持高亮 4 与选区）；`hlclick` 65（two 反馈文案）；`ui-check` stickyProbe（多选下点已填 5 → 选中 r1c1 `.24`）+ Ctrl 多选纯选择（旧框取消、r1c1 选中、再加两空格 3 格）；`two` 10、`peer` 6。全量 **23/23 loops / 423 checks**；ui-check classic 83/83；插件 `npm test` 12 套件。

## Before / After 对比

**Before** = 线上旧构建 `0ed7437910e4`（= PR #34 代码 `0af7b2d0` + 文档提交；旧选中逻辑）；**After** = 本 PR 构建 `0ed7437910e4-dirty`；Nx25，候选→全标，双值 ON，自动1 ON（填入 18 格），多选 ON；真实 Chrome CDP 鼠标（1280×900）/ 手机真触摸（390×844）。

| # | 场景 | Before | After |
| --- | --- | --- | --- |
| 1 | 多选 ON 选两空格 r1c1 / r1c5 | 选中 fill `[.13, .24]`（r1c1 浅、r1c5 深） | 两格都 `.24`（同一种蓝） |
| 2 | 多选 ON 第一次点已填 r3c4(=6) | `selection=[]`（未选格）；只高亮 6（`.14` 浅蓝+环） | `selection=[r3c4]`，fill `.24`（选中蓝）+ 高亮 6；信息 `r3c4 · = 6` |
| 3 | 再点同数字已填 r6c6(=6) | `selection=[r6c6]`（r3c4 未选中） | `selection=[r3c4, r6c6]`，两格都 `.24` |
| 4 | 点不同数字已填 r1c7(=8) | 高亮切 8、旧框清空、`selection=[]`（r1c7 未选中） | 高亮切 8、旧框清空、`selection=[r1c7]` `.24`（点中的格选中） |
| 5 | 双色（T）点空无候选格 r2c1 | 高亮 4 被取消（`hl=[]`）、选区清空、`未选格`、反馈 `已取消高亮…` | 高亮 4 保持（r1c4/r2c8/r6c7 仍亮+环）、选区 r1c4 保持；反馈 `双色：…点空不取消高亮…` |
| 6 | 双色点棋盘空白边距 | 高亮 4 被取消（`hl=[]`） | 高亮 4 保持（`hl=[r1c4,r2c8,r6c7]`）+ 双色反馈 |
| 7 | 手机 390×844 真触摸多选选两空格 | `[.13, .24]` | 两格都 `.24`；无横向溢出 |

![selection state before/after](selection-state-before-after.png)

- 原图 + DOM 数据：`before/`、`after/`（`sel-desktop-*-{0..6}.png`、`sel-phone-*-1-two-empty.png`、`results.json`）；手机全页见 `sel-phone-*`。
- 排查阶段发给用户的 bug 状态描述图 + 旧构建探针日志：`bug-report/selection-bug-description-18-19.png`、`bug-report/probe3-old-build.log`。
- 采集脚本 `evidence-selection.mjs`（真实 CDP 鼠标/触摸，非 mock）。

## 限制 / 说明

- 选中 fill 统一 `.24`；若单元格有**着色 fills**（自定义填色）或假设层，选中蓝会叠在其上（既有着色语义保留），不视为「选中色不一致」。
- 高亮值格/含高亮候选格在选中时不再叠高亮底色，但**高亮蓝环/候选强调字**仍保留 → 高亮信息不丢。
- 双色点空只保持高亮/选区、不改起点/网络；要取消高亮用 高亮页签「清除」/ 数字键 0 / 退格，或点已填格切换/取消。
- 链（link）/候选色（candcolor）仍按上一轮规则「点空取消高亮 + 清选区」；若也要改成保持，需用户确认（本轮只改双色，按 18:21 反馈）。
- 全量 23/23·423 与 ui-check 83/83 见 `artifacts/tool-loop/` 与文末 live 节。


## 线上验证（2026-12-27 晚（续六），PR #35）

- 合并：PR #35（`12265181e7720554433bb4a8bf3d39801c8e73db`）→ deploy run `52097266237` **success** → gh-pages `8ca01a78`；线上 `meta sb-version` / `version.json` = `12265181e772`（旧 `0ed7437910e4`）。
- 线上 `evidence-selection.mjs --tag live-after`（真实鼠标 + 手机 390×844 真触摸；脚本同 Before/After）：
  - `twoEmpty`：`selFills = [rgba(11,79,189,.24), rgba(11,79,189,.24)]`（Before 旧线上 `[.13,.24]`）；`已选 2 格 · r1c5`。
  - `firstFilled`：`selection=[r3c4 .24]`（Before `[]`/`未选格`）+ 高亮 `[r3c4,r6c6]`；`sameDigit`：`[r3c4,r6c6]` 都 `.24`；`diffDigit`：`[r1c7] .24`（旧框清空）。
  - `twoBlank`：`selection=[r1c4 .24]`、`hlVals=[r1c4,r2c8,r6c7,r8c9]`（Before `hl=[]`）、反馈 `双色：请点候选数字（点空不取消高亮，高亮保持 4；点已填格可切高亮）`；`twoMargin`：`hlVals` 同样保持 4；`deviceAfter` 无横向溢出。
  - 手机真触摸：`[r1c1:.24, r1c5:.24*]`、`scrollWidth=390`。
  - 截图 + `results.json`：`live-after/`（`sel-desktop-live-after-0..6.png`、`sel-phone-live-after-1-two-empty.png`）。
- 线上 `--only hlsw`：**114/114 checks 通过** → `artifacts/tool-loop/live-v35-hlsw-report.json`、`live-v35-hlsw-run.log`。
- 部署 workflows 的 headless `check:tools` 全量通过（`Tool closed-loop checks (headless Chrome): completed success`）。
