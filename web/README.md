# 数独网页版 · sudoku-board web

> 在线地址：<https://penglingwei.github.io/sudoku-board-dsh/>  
> 源码：本目录 `web/`（静态页，无后端、无运行时外链资源）；页面核心就是 DSH 插件  
> `dsh/plugins/sudoku-board/client.js` 里的 `BoardCard`（`sidebarMode` 常显工具条）加一层网页外壳。

## 功能

- 完整标注编辑器：**填数 / 候选 / 着色 / 高亮 / 链（含分组超X链）/ 候选色 / 双色（强关系网）/ ALS / 自动1 / 双值 / 多选 / 统一时间轴与撤销 / 重做**，与聊天卡片同一套客户端逻辑。
- **自带 10 道高难题**（题库中难度最高的 10 道）：宗师练习③–⑤、地狱练习①–⑤、炼狱练习①–②；只带题面与元信息，**不含答案/技巧路径**。
- **载入题目（导入）**：
  - **sudoku.coach 压缩文本**：盘面上 `Ctrl+C`（Copy Sudoku / Copy as sudoku.coach text，`SCv7_32_…`）或 `Copy Puzzle` 的当前状态文本；页面本地解压 base32 + zlib 后取 `givenDigits`（只加载题面，不带你的试填/候选）。
  - **sudoku.coach 81 位题面**：`Ctrl+X`（Copy Sudoku (81 digits)）或任意 81 位串，`1–9` 为给定，`0` / `.` / `-` / `_` 为空格。
  - **9 行网格**：每行 9 格，可带空格、`|`、`+` 分隔，可带 `第1行`/`Row 1` 标签。
  - 支持直接 `Ctrl+V` 粘贴（不在输入框内时）：识别成功自动载入为「自定义题目」；也可点右上角「导入题目」在弹窗里粘贴。
  - 校验：81 格、至少 1 个给定、行列宫无重复给定；拒绝格式错误并给出原因。给定少于 17 个时警告但仍可载入。
  - **不支持**：sudoku.coach 的 `/s/<short>` 分享短链（需要访问其服务器解析；静态页无后端）。请改用盘面上的 `Ctrl+C` / `Ctrl+X` 复制题面；错误提示里也会说明。
  - sudoku.coach 文本的 `16_`（hex）编码可解；`64_` / `62_` 等旧编码暂不支持（当前默认 `32_`）。`SCv2–SCv7` 壳都按 `SCv<ver>_<encoding>_<payload>` 解析。
- **导出带历史记录的盘面**：右上角「导出盘面」→ 生成可发给助手分析/校验的自包含文本：当前盘面（与 DSH `sudoku-board/snapshot@1` 同结构：`puzzle/stateId/tag/ref/summary/givens/values/candidates/colors/fills/borders/links/candColors/twoNets/als/selection/multi/...`）+ `history`（当前有效路径，含撤销节点）+ `timeline`（全部节点索引、当前指针、`future` 灰色未来分支、每步 `stateId`/`filled`/`candidateCells`/`summary`）+ `view`（导出时的工具、选区、多选、高亮、已改）。`复制给我分析` 会连同「请分析校验…」和 ```` ```sudoku-board-export ```` 代码块一起复制；`下载 .json` 存原始 JSON。可选勾选「附带每步完整状态」把每步 editor state 也放进 `timelineStates`，用于逐步骤复核/重放；默认只带时间轴索引（约 3–6KB）。
- **本地持久化**：当前内置/自定义题面、编辑进度与时间轴、选区/多选、编辑器偏好都存在浏览器 `localStorage`；刷新/关页再开可继续（换题不丢草稿）；无后端、不上传盘面。
- **桌面单屏工作台**（≥960px 宽且 ≥560px 高）：页面本身不滚动（`100dvh` app shell）；棋盘在左、工具/时间轴在右；棋盘 SVG 同时适配可用宽高（`fit` + `preserveAspectRatio`），工具区内部在极窄高度时才滚动。
- **3×3 数字九宫格**：1–9 按 3 行 × 3 列排列；功能键在下方按宽行排布（高亮：XY/清除；候选：全标/清空/只删；着色/候选色：9 色 3×3 + 全色清除；链：3×2 + 分组；双色：3 条全宽色对；ALS：3×2）。工具页签 4×2；底部 5 个快捷动作（撤销/双值/自动1/多选/重做）等宽一行。
- **夜间模式**：跟随系统 `prefers-color-scheme`；开屏前把 `data-ds-dark-theme` 同步到 `<html>/<body>`，让共享 `client.js` 的 `--sb-*` 变量与页面 token 一起切到深色（修复旧版仅棋盘变暗、按钮仍是白底的问题）；深色下数字键/页签/快捷按钮/弹窗均使用深色控制底色，色块按钮标签改为浅色字并加阴影保证对比度。色块按钮自带中文短标签（蓝/品红/绿/橙/黄/红/紫/灰/黄绿）。
- 响应式：≥960px 宽且 ≥560px 高为桌面双栏单屏；更窄（手机/平板竖屏）或更矮的窗口回退为单列自然滚动（棋盘卡片 → 工具卡片 → 时间轴卡片），并显示「使用说明」折叠区与页脚；390px 手机宽度无横向滚动。

## 设计与适配说明（2026-12-24 重设计）

**问题审计**：
1. 旧版沿用右侧栏单列布局：棋盘在上、工具条在下，1366×768 等常见桌面视口下页面高度约 1046px+，必然出现整页竖向滚动；工具条横排 11–12 个按钮，桌面左侧/下方大量空白。
2. 夜间模式：`client.js` 的暗色控制变量挂在 `body[data-ds-dark-theme]` 下，而独立网页只通过 `prefers-color-scheme` 让棋盘切暗，从未给 body 设该属性 → `--sb-control-bg` 仍是 `#ffffff`，数字键/页签/快捷按钮全白。独立页自己的按钮用媒体查询已变暗，于是出现“棋盘暗、按钮白”的割裂感。

**重设计落点**：
- **单屏不滚动**（桌面）：`.app` 固定 `100dvh`、`overflow: hidden`；header 只保留品牌/选题/随机/说明/导入一行；`main` 用 flex 撑满剩余高度；棋盘卡片与右侧面板同高。棋盘区域 flex 填充，SVG 用 `width/height:100%` + `preserveAspectRatio="xMidYMid meet"` 等比适配（高度受限时居中留白、宽度受限时满宽），不产生滚动条。
- **棋盘左 / 工具右**：棋盘列 `minmax(0, 1fr)`，工具列固定 `350px`（960–1179px 宽时仍 350，1024 宽下棋盘仍有 ~520px 可视尺寸）；右侧为一张与棋盘卡片同顶同底、同高的整高「工具」面板（`18px` 圆角/同阴影/同边框），内部依次是：顶部「工具」标题 → 工具区（三组键 + 页签 + 状态/快捷动作 + 提示）→ 底部时间轴；ALS 图例/备注若出现则放在工具区与时间轴之间。
- **右侧竖向对齐规范**（2026-12-24 二次调整）：对比过四种方案——(a) 右栏顶对齐（旧版，底部大片留白）、(b) 工具+时间轴整体悬浮居中（上下等留白但悬浮感强）、(c) 整高面板内工具顶对齐、时间轴贴底（中段空）、(d) 整高面板内「工具」居中 + 时间轴贴底。采用 **(d)**：
  - 右栏与棋盘卡片**同高、同顶、同底**，两列构成一个矩形工作区；顶部「工具」标签（带强调色圆点）与左卡标题同一内边距起点，形成左右对称的标题基线。
  - 工具区用 `margin-block: auto` 在「工具」标题与底部时间轴之间**精确竖向居中**；时间轴贴底并以 1px 发丝线与上方分隔（像 inspector footer）。
  - 溢出安全：flex 自动外边距只在有剩余空间时吸收空位；当窗口很矮/内容超高时自动归零，工具区从标题下方开始排列、由右栏内部滚动承接，**不会裁掉顶部**，整页仍不滚动。
  - 实测（1366×768）：工具块 186–621（高 435），标题底 92 → 工具顶 94px、工具底 → 时间轴顶 95px（居中误差 1px），时间轴 716–746 贴底；1440×900 两段间距 160/161px；1024×600 紧凑到 10/11px 且不溢出；1280×720、960×600、1920×1080 同样无滚动。
  - 移动端不套用整高面板：右栏恢复透明容器 + 工具卡片/时间轴卡片堆叠，「工具」标题隐藏。
- **工具面板信息层级**：设备/模式页签 4×2 → 当前工具选项（数字九宫格 + 功能行）→ 状态行 + 5 个快捷动作 → 提示行。数字 1–9 固定 3×3 键盘语义（1–3 / 4–6 / 7–9），和常见数字键盘/九宫格一致；各工具的功能键放最后一行，避免 11–12 个按钮挤成一横排。
- **减少页面级文案占用**：桌面隐藏页脚、保存提示和折叠说明，改为 header「说明」按钮打开弹窗（Esc/点遮罩关闭）；操作反馈改为不占布局的底部 toast（4.6s 自动消失）；因此单屏高度不被提示文本挤压。
- **移动端保留原有滚动流**：单列 棋盘卡片 → 工具卡片 → 时间轴卡片；同样 3×3 键盘；显示使用说明/页脚。桌面断点同时要求高度 ≥560px，过矮窗口回退单列滚动，避免控件被裁切。
- **体积/依赖**：未引入新依赖；纯 CSS 布局 + `BoardCard` 新增可选 `webPanel` prop（仅 web 传 true；DSH 聊天卡/右侧栏默认不传，DOM 不变）与两个只读 `data-sb-*` 属性（`data-sb-options-mode`、`data-sb-active-tool`）供样式挂钩。

**导出格式（`sudoku-board/web-export@1`）**：
- 顶层字段 = DSH snapshot 字段（`makeSnapshot` 生成；`stateId` 与同一盘面在 DSH 里算出的哈希一致；`ref` 形如 `@Nx25#<stateId>:analyze`）加上导出元信息（`format`/`exportedAt`/`source`/`note`）。
- `history`: `{nodes:[label...], current}`——**当前有效路径**，与 DSH snapshot 的 history 完全一致（因此回看后的 future 不会混进有效历史；撤销节点保留）。
- `timeline`: `{total, current, futureCount, entries:[{i,label,kind,future,stateId,filled,candidateCells,summary}]}`——编辑器完整时间轴（含回看后保留的灰色未来节点；`kind` = `start|edit|undo`；`future=true` 表示 `i > current`）。每个节点的 `stateId/filled/candidateCells` 便于核对轨迹；`current` 对应节点 `stateId` 必然等于导出 `stateId`。
- `view`: `{mode, selectedCells, multiMode, highlightDigit, edited}`——导出时查看态；2+ 多选或开启多选时 `snapshot.selection`/`multi` 也会带上（与 DSH tag-with-cells 语义一致；普通单格点选点到 header 导出按钮会按点外清选区规则清掉，此时看 `view.selectedCells` 为空；用多选/Ctrl 多选可保留）。
- 可选 `timelineStates.entries`: 与 `timeline.entries` 同索引的完整 editor state（`values/fresh/candidates/fills/borders/links/candColors/twoNets/als/assumptions`）；5 步示例默认约 3.6KB、含每步状态约 18KB；长对局可下载 `.json`，不必整段贴聊天。
- 网页不能写入 DSH Host 的 snapshot 库，所以导出文本自包含；把「复制给我分析」得到的内容直接发到对话里，助手即可按 `analyze` 校验当前盘面/历史（不依赖 Host 的 `@tag` 快照）。下载的 `.json` 去掉代码块外壳，便于归档/回传。
- 自定义题目同样可导出（`puzzle:"DIY"`、`title:"自定义题目"`、`givens` 等）；导出不会修改盘面或触发历史节点。

**验证**（headless Chrome CDP，改版后）：
- 1366×768 / 1440×900 / 1280×720 / 1024×700 / 1024×600 / 960×600 / 1280×650 / 1920×1080：`scrollWidth == innerWidth`、`scrollHeight == innerHeight`（页面不滚），棋盘左/工具右，右侧无横向溢出，棋盘可视尺寸 422–899px。
- 数字九宫格：`highlight:1..9` 为 3 行 × 3 列；candidate 为 9 键 + 3 功能键；color/candcolor 为 9 色块 3×3 + 清除；two 为 3 条全宽；tabs 4×2；快捷动作 5×1。
- 右侧对齐（1366×768 / 1440×900 / 1920×1080 / 1280×720 / 1024×600 / 960×600）：右栏与左卡 top/bottom 完全一致；工具块在标题与时间轴之间上下间距误差 ≤1px；时间轴贴底；各模式（highlight/candidate/color/two/link/als）工具高度变化时仍居中；1024×600 下仍不出现右栏滚动；移动端右栏恢复透明、标题隐藏。
- 真实鼠标坐标：点击缩放后的棋盘格（`rect[data-cell]` 屏幕中心）能选中；点击九宫格键能切高亮；点击已填给定格会切到该数字高亮。
- 暗色：`body[data-ds-dark-theme]` 生效，键盘键 `#1b2430`、页签 `#19212c`（surface-soft）、卡片 `#141a22`、页面 `#0a0d12`，无白色按钮；深色色块标签为浅色字；导入弹窗/说明弹窗/textarea 均深色。
- 导入回归：81 位、`SCv7_32_` 压缩文本、全局粘贴、错误提示、刷新恢复题面 + 草稿、切换 10 题；移动端 390×844 无横向溢出、弹窗在视口内。
- 导出回归：新盘导出（24 给定、history 开始、timeline 1）；候选 → 填数 → 填数 → 撤销 → 回看后导出（`history.nodes` 只含有效路径、`timeline` 5 条含 2 条 `future`、记录撤销 `kind:undo`、当前节点 stateId 与导出 stateId 一致、未来填充/撤销状态可区分）；勾选每步状态后 `timelineStates` 5 条且可重放；真实聚焦点击「复制给我分析」剪贴板内容与文本框一致且含 fence；下载 `.json` 文件解析正确；深色导出弹窗非白底；960/1024/1366/1440 桌面下 header 5 个按钮不溢出、导出弹窗打开时页面仍不滚；移动端 390px 三个 header 按钮等宽、导出弹窗在视口内；自定义题（DIY）+ 2 格多选导出携带 `selection`/`view.selectedCells`。
- 插件侧 `npm test` 全过；`ui-check` 回归见提交记录/运行日志（客户端仅增加可选 prop 与 data 属性，默认渲染路径不变）。

## 内置 10 题

| # | 编号 | 级别 | 题名 | 给定 |
|---|---|---|---|---|
| 1 | Nx25 | 宗师 | 经典 9×9 · 宗师练习 ③ | 24 |
| 2 | Nx26 | 宗师 | 经典 9×9 · 宗师练习 ④ | 24 |
| 3 | Nx27 | 宗师 | 经典 9×9 · 宗师练习 ⑤ | 23 |
| 4 | Nx28 | 地狱 | 经典 9×9 · 地狱练习 ① | 23 |
| 5 | Nx29 | 地狱 | 经典 9×9 · 地狱练习 ② | 24 |
| 6 | Nx30 | 地狱 | 经典 9×9 · 地狱练习 ③ | 24 |
| 7 | Nx33 | 地狱 | 经典 9×9 · 地狱练习 ④ | 23 |
| 8 | Nx34 | 地狱 | 经典 9×9 · 地狱练习 ⑤ | 23 |
| 9 | Nx31 | 炼狱 | 经典 9×9 · 炼狱练习 ① | 23 |
| 10 | Nx32 | 炼狱 | 经典 9×9 · 炼狱练习 ② | 23 |

题面来源：`puzzles/classic-bank.json`；`web/src/puzzles.js` 由 `node web/scripts/gen-puzzles.mjs`（或 `npm run gen:puzzles`）生成，**不包含** `solution` / `path` / `focus` / `tags`。  
注意：仓库已按用户要求于 2026-12-24 改为公开仓库，`puzzles/classic-bank.json` 仍含答案/路径；网页包不读取它，仅构建时生成题面。若后续不想公开答案，可再把题库加密/移出主分支。

## 开发 / 构建

```bash
cd web
npm install
npm test                    # 导入解析器单测（81 位 / 9 行网格 / SCv7_32_ 压缩文本 / 错误路径）
npm run build               # 生成 web/dist/{index.html,app.js,styles.css,.nojekyll}
python3 -m http.server 8877 -d web/dist   # 本地预览 http://127.0.0.1:8877/
```

- **改编辑器行为**：改 `dsh/plugins/sudoku-board/src/*.js` 后先在其目录 `npm run build:client`（`node scripts/build-client.mjs`）生成 `client.js`，再 `cd web && npm run build`；`web/build.mjs` 直接打包 `../../dsh/plugins/sudoku-board/client.js`。
- 页面外壳在 `web/src/app.js`（选题、导入弹窗、全局粘贴、草稿 scope）；导入解析在 `web/src/import.js`；样式在 `web/styles.css`；`web/src/puzzles.js` 由 `web/scripts/gen-puzzles.mjs` 生成。
- `web/build.mjs` 产出三件静态文件 + `.nojekyll`；产物不提交到 `main`（`.gitignore` 忽略 `web/dist/`、`web/node_modules/`）。
- 需要 `DecompressionStream` 解码 sudoku.coach 压缩文本：Chrome 80+ / Edge 80+ / Safari 16.4+ / Firefox 113+；旧浏览器仍可用 81 位题面或 9 行网格导入。`npm test` 在 Node 22/24 下也验证压缩文本路径。

## 发布（GitHub Pages）

- Pages 源：`gh-pages` 分支的根目录（项目页 URL：`https://penglingwei.github.io/sudoku-board-dsh/`）。
- 自动部署：`.github/workflows/deploy-web.yml` 在 `main` 上改动 `web/**`、`puzzles/classic-bank.json`、`client.js`/`src/**` 时构建并 force-push 到 `gh-pages`；也可手动 `workflow_dispatch`。
- 手动部署：
  ```bash
  cd web && npm ci && npm test && npm run build
  # 把 web/dist/* 推到 gh-pages 分支根目录（含 .nojekyll）
  ```
- 首次手动发布脚本（本地）：在临时目录 `git init -b gh-pages`、复制 `web/dist`、commit、`git push --force <origin> gh-pages`。

## 已知边界

- 只支持经典 9×9（固定 3×3 宫）；不支持混沌/变体/拼图/杀手等 sudoku.coach 其他模式（错误提示会说明）。
- 导入只取 `givenDigits`（题面）；不会载入 sudoku.coach 里的用户进度、候选、着色。
- 内置 10 题答案/逐步提示不显示在网页里；本页没有 `分析/提示` tag 按钮（那是 DSH 聊天侧的能力）。
- 未做 SVG 导出/分享链接/自定义题目命名；如需要可另加。
