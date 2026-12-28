# 续二十一 Before / After：手机顶栏单行重构 + Selected 不再盖住高亮淡蓝 + 手机功能键 13px + 状态定时器竞态修复

- **Before** = 线上续二十 `7ca5d5684564`（2026-12-28 21:49 UTC+8 抓取，`before/`）；**After** = 续二十一本地构建 `dev-my7buzak`（`after/`；合并部署后的线上复测读数见 PR 评论与 `live-after/`）。
- 同一脚本 `probe-r21.mjs`、同题 **Nx25**、1280×900 / 390×844 / 360×800 / 320×568、浅色、真实鼠标 CDP（`Input.dispatchMouseEvent`）。
- 对照图：`before-after.png`（1320×5155，6 段 A–F）；原始截图与读数：`before/`、`after/`（`results.json`）。

## 用户反馈（2026-12-28 21:30–21:36 UTC+8）

1. 21:30「手机端就是棋盘上面这一堆元素（icon 计时 选关卡等等），看起来就很杂乱 不精致，违反排版原理，你看看怎么样重新重构设计一下」
2. 21:34「selected 背景不淡蓝色，但是不要影响“高亮”本身淡蓝色」
3. 21:35「现在会盖住牙」+ 21:36「盖住 selected 会把本来淡蓝色的变成白色背景，你查查bug」
4. 21:36「另外“工具”里的按钮文字怎么还是很大」

## 改动

### A. Selected 不再盖住高亮淡蓝（21:34–21:36）
- `dsh/plugins/sudoku-board/src/70-render-board.js`：
  - `highlightTints`（同数字高亮 + XY 高亮）对**所有**高亮格都画 `theme.highlightFill`（`rgba(11,79,189,.14)`），不再因 `selectedSet.has(cell)` 写成 `fill:none`；选中 rect 仍 `fill=none`，只由合并外轮廓画蓝边 `#0b4fbd` 3.2px（画在高亮底色之上）。
  - `buildBoardCandidateMaskCell`：`cellTinted = hlXYCell || hlMask !== 0`（不再 `&& !selected`），选中高亮候选格的假底板也补同色 `.14`（plate+shade == cell tint，不出现白块）。
  - 语义：selection = 仅蓝边框；高亮自己的淡蓝底与选区无关（选中格若是高亮格，保留 `.14` 淡蓝 + 蓝框；选中普通格仍是白底 + 蓝框；不再有任何 `.24` 选中底）。
- 读数：点已填 r1c4(4)（选中 + 高亮 4）— Before：r1c4 `none`、pale14=2；After：r1c4 `rgba(11,79,189,.14)`、pale14=3（= 全部高亮格）；sel rect `fill=none`、outline `#0b4fbd` 3.2、wash24=0。
- 测试：`toolkeys`（Selected 蓝框 + 高亮 .14 保留在选中格、pale14==hl.length）、`hlsw`（r3c3(5) / r3c6(8) 选中后自身仍 .14；pale14==高亮格数）、plugin `test/run.mjs`（selected highlighted candidate/value tint == highlightFill + 候选假底板 shade；双值格块同改）。

### B. 手机顶栏单行重构 + 「更多」底部面板（21:30）
- `web/src/app.js`：
  - `.app-header` 在 ≤599 变成**一行**：品牌（图标+数独）/ 计时胶囊（与品牌同一行）｜关卡胶囊 + 随机图标键 + 更多(⋯) 图标键。
  - 新「更多」底部 sheet（`moreOpen` + `[data-web-more-menu]`）：7 项 = 使用说明与快捷键 / 导出记录 / 导出状态 / 导入题目 / 复制部署 Prompt / 更新日志 / GitHub 仓库；打开时 `.app-header/.main/.app-footer/.status/.sb-update` inert、焦点进 sheet、Esc/遮罩关闭；点「说明」关面板开说明弹层；点「复制部署 Prompt」关面板即复制并提示。
  - 手机端桌面动作按钮（更新日志/说明/导出记录/导出状态/导入题目/复制部署 Prompt/GitHub）全部 `display:none`（`data-web-*` 仍在 DOM，桌面/平板照旧），改由「更多」承接。
  - `/v2/`：手机隐藏品牌「v2 预览」小徽标（桌面仍显示，省宽度让顶栏保持一行）；`v2-badge` 在 ≤599 隐藏。
- `web/styles.css`：
  - ≤599 顶栏：`header` 44px 单行；品牌 28px 图标 + 16px 数独；计时胶囊 30px 高（含暂停）；关卡胶囊 max 124px、隐藏 `Nx25 · 24 给定` meta（title/aria-label 仍全）；随机/更多 36×36；≤339 隐藏「数独」文字、缩到 34×34、关卡胶囊再收紧。
  - `/v2/` 地址链路：≤599 一行（33px）横滑；隐藏「地址链路/未设链路」文字标签，保留输入框 aria-label；芯片/上一题/下一题/输入/载入同排。
  - 「更多」面板：底部 sheet（`border-radius:20px 20px 0 0`，贴底，390×480，7 行 × 54px，行内 label 14px/650 + 说明 11px muted + 箭头；`:focus` 无焦点描边）。
- 读数（390×844）：header 94→44（行数 2→1）；棋盘顶 116→62（-54px）；顶栏可见按钮：Before 选关 276×44 + 随机/记录/状态/导入 4 键 + GitHub（导出/状态/GitHub 都露）→ After 关卡 74×36 + 随机 36 + 更多 36；桌面 7 按钮 `hiddenVis=[]`。`/v2/`：header 94→44 + chain 49(2 行)→33(1 行) → 棋盘顶 175→101（-74px）。320×568：header 94→44、棋盘顶 116→62，图标 12..40 / 计时 45..129 / 关卡 171..232 / 随机 236..270 / 更多 274..308，全部在 header 内不重叠、无横向溢出。768 平板保持原布局（仅计时器仍在品牌列内）。

### C. 手机功能键字号统一（21:36「工具里的按钮文字怎么还是很大」）
- 根因：`@media (max-width:959px)` 的通用选项按钮规则把所有 `[data-sb-option]` 抬到 **17px/700/46px**（跟数字键一样），`link`/`two`/`als`/颜色另有 11–13px 规则；手机工具页 6 键挤成一行 6 列、`清空所选` 被裁切（sw 68 > cw 50），看起来就是“字还是很大”。
- 修：≤599 功能键统一 `13px / 650`（工具 5 键 + 清空所选；高亮 XY/清除；候选 全标/清空/只删；各页清除），数字键 1–9 保持 17px 大键（与桌面同一层级：数字大键 / 功能键 13px 小标签）；工具页 `3 列 × 2 行、42px 行高`（≤959 全段），图标 12px；`清空所选` sw==cw==109 不再截断。
- 读数（390）：工具 Before 17px/600/46、6 列 1 行、清空所选 sw68/cw50 → After 13px/650/42、3 列 2 行、6 键 sw==cw==109；高亮 XY/清除 17→13px/650；数字键 17px 不变。

### D. 顺带修：状态提示 4.6s 自动清除的定时器竞态（R20 线上 deployprompt 唯一失败项）
- 现象：`deployprompt` 线上 14/15（4 次复测 2 红、本地全量偶发、单跑又过）：顶栏复制（t0）→ 2.2s 自动复原 → 开说明弹层点复制（t0+~4.4s，同一条「已复制部署 Prompt：…」）→ 旧 4.6s 定时器把 `status` 清空 → 断言红。
- 根因：`setStatus('已复制部署 Prompt：…')` 第二次传相同字符串，React state 不变 → `useEffect([status])` 不重跑，旧定时器保留。
- 修：`web/src/app.js` `statusSeq` 每次 `setStatus` 自增（`setStatusRaw` + `setStatusSeq`），effect 依赖 `[status, statusSeq]` 重置 4.6s 计时；清除仍走 `setStatusRaw('')`。
- 回归：`deployprompt` 新增 2 条（顶栏复制→自动复原→立刻再复制，距第一次 >4.8s 时状态仍在；390 「更多」面板 → 复制部署 Prompt），15→17 checks；并把手机端「复制部署 Prompt」路径纳入测试。

## 验证

- 全量 `tool-loop-check`：**33/33 loops · 593 checks · 0 failed**（`artifacts/tool-loop/r21-full.json`；续二十 585 → +8：toolkeys 13、qa 23、testdev 35、v1tools 21、deployprompt 17、hlsw 116；quick2 14、hlclick 65、peer 6、quickkeys 19 等全过）。
- `web npm test` 全过（`artifacts/tool-loop/r21-web-test.log`）；`dsh/plugins/sudoku-board npm test` 全过（`artifacts/tool-loop/r21-plugin-test.log`）；`ui-check --classic` 全过（`classic.checks` 全部 ok；`artifacts/tool-loop/r21-uicheck-classic.json`）。
- 线上回归（合并部署后）：见 PR 评论与 `live-after/`（同 `probe-r21.mjs` + `tool-loop-check --only toolkeys,quickkeys,testdev,v1tools,deployprompt`）。

## 复跑

```bash
# 全量本地（静态服务需先起在 8802，或省略 --url 由脚本自起）
node web/scripts/tool-loop-check.mjs --url http://127.0.0.1:8802/ --json

# Before/After（对线上或本地同一脚本）
node artifacts/r21-mobile-header/probe-r21.mjs https://penglingwei.github.io/sudoku-board-dsh/ /tmp/r21-after after
```

## 线上验证（续二十一）

- PR #49 合并 `e22c9efd5385`；deploy run `52311536281` 成功；线上 `version.json` = `e22c9efd5385`（22:15:35）。线上 `--only toolkeys,quickkeys,testdev,v1tools,deployprompt`：首轮 toolkeys 13 / quickkeys 19 通过，testdev / v1tools / deployprompt 3 组在部署后首轮遇到页面加载超时（CDN 刚切换；`artifacts/tool-loop/r21-live-loops.json`），约 10 分钟后原命令重跑**全部通过**（`artifacts/tool-loop/r21-live-loops-retry.log`）：toolkeys 13 / quickkeys 19 / testdev 35 / v1tools 21 / deployprompt 17，合计 **105 checks / 0 failed**。线上 `probe-r21` 复测（Selected 高亮 `.14` 保留、手机顶栏 44px 单行、/v2/ 链路一行、工具 3×2 13px、更多面板 7 项、320 不溢出）与本地 After 逐项一致，见 `artifacts/r21-mobile-header/live-after/`。
- 线上复测读数：`live-after/results.json`（Selected 高亮 `.14` 保留；手机 390/320 顶栏 44px 单行、棋盘顶 62/101、更多面板 7 项、工具 3×2 13px、高亮 XY/清除 13px 数字键 17px；`/v2/` 链路 33px 一行）与 `artifacts/tool-loop/r21-live-loops.json`。
