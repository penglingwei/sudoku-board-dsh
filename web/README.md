# 数独网页版 · sudoku-board web

> 在线地址：<https://penglingwei.github.io/sudoku-board-dsh/>  
> 源码：本目录 `web/`（静态页，无后端、无运行时外链资源）；页面核心就是 DSH 插件  
> `dsh/plugins/sudoku-board/client.js` 里的 `BoardCard`（`sidebarMode` 常显工具条）加一层网页外壳。

## 功能

- 完整标注编辑器：**填数 / 候选 / 着色 / 高亮 / 链（含分组超X链）/ 候选色 / 双色（强关系网）/ ALS / 自动1 / 双值 / 多选 / 统一时间轴与撤销 / 重做**，与聊天卡片同一套客户端逻辑。
- **自带 10 道高难题**（题库中难度最高的 10 道）：宗师练习③–⑤、地狱练习①–⑤、炼狱练习①–②；只带题面与元信息，**不含答案/技巧路径**。
- **关卡卡片选择器（2026-12-24 新增）**：顶部不再用浏览器原生 `<select>`，而是一枚自定义关卡触发按钮（难度色点 + 当前关卡 + 编号/给定数 + 展开箭头）；点击弹出「选择关卡」卡片弹窗：
  - **多行多列卡片网格**：`repeat(auto-fill, minmax(160px, 1fr))`（桌面 780px 弹窗内 4 列；手机 2 列；更窄自动 1 列），每张卡片显示编号（`Nx25`）、关卡名（`宗师 ③`）、给定数/类型（`24 给定 · 经典 9×9`）、难度点（宗师 3 / 地狱 4 / 炼狱 5，共 5 点）与难度色条（宗师蓝 / 地狱橙 / 炼狱红 / 自定义紫）；当前关卡有强调边框 + 浅蓝底 + 右上角 ✓。
  - **按难度筛选**：`全部 / 宗师 / 地狱 / 炼狱 / 自定义` 胶囊 chip，带数量；自定义题导入后自动出现「自定义」chip 与卡片（`DIY`），可在内置题与自定义题之间来回切换。
  - **为题目增多设计**：卡片网格自动换行；弹窗 `max-height: min(86dvh, 720px)`，头部/筛选/底部固定、中间网格区域独立滚动（`overscroll-behavior: contain`）；10 题时桌面 4×3 一屏放下，11 题在 1024×600 下即触发内部滚动，最后一张卡片可滚到并点击；筛选与数量全部由 `puzzles` 动态计算，不写死 10 题。
  - **做过标注（本地缓存）**：有本地编辑进度的题在卡片上显示 `做过` 胶囊（难度色点 + 文字）、`已填 N/81`（有候选时追加 `· 候选 M`）与卡片底部 2px 进度条（按已填/81 比例）；`aria-label` 同步播报；弹窗副标题追加 `· 做过 N 道`；筛选区自动出现 `做过 N` 胶囊（只显示有进度的题），全部重置后自动消失。进度缓存存 `localStorage['sudoku-board-web:progress:v1']`（`{puzzleId: {edited:true, filled, candidates, updatedAt}}`），随每次编辑/撤销/重做实时更新；刷新/重开保留；`重做` 回到题目最初或撤销回初始态时该题标注自动移除；重新导入自定义题会清掉旧 `DIY` 标注。
  - **交互**：点卡片立即切换并关闭（底部 toast `已切换：…`）；`Esc` / 点遮罩 / `×` 关闭；打开时焦点落到当前关卡卡片；底部有「随机一题」；筛选状态每次打开重置为「全部」；切换后草稿/进度按题保存不变。
- **载入题目（导入）**：
  - **sudoku.coach 压缩文本**：盘面上 `Ctrl+C`（Copy Sudoku / Copy as sudoku.coach text，`SCv7_32_…`）或 `Copy Puzzle` 的当前状态文本；页面本地解压 base32 + zlib 后取 `givenDigits`（只加载题面，不带你的试填/候选）。
  - **sudoku.coach 81 位题面**：`Ctrl+X`（Copy Sudoku (81 digits)）或任意 81 位串，`1–9` 为给定，`0` / `.` / `-` / `_` 为空格。
  - **9 行网格**：每行 9 格，可带空格、`|`、`+` 分隔，可带 `第1行`/`Row 1` 标签。
  - 支持直接 `Ctrl+V` 粘贴（不在输入框内时）：识别成功自动载入为「自定义题目」；也可点右上角「导入题目」在弹窗里粘贴。
  - 校验：81 格、至少 1 个给定、行列宫无重复给定；拒绝格式错误并给出原因。给定少于 17 个时警告但仍可载入。
  - **不支持**：sudoku.coach 的 `/s/<short>` 分享短链（需要访问其服务器解析；静态页无后端）。请改用盘面上的 `Ctrl+C` / `Ctrl+X` 复制题面；错误提示里也会说明。
  - sudoku.coach 文本的 `16_`（hex）编码可解；`64_` / `62_` 等旧编码暂不支持（当前默认 `32_`）。`SCv2–SCv7` 壳都按 `SCv<ver>_<encoding>_<payload>` 解析。
- **导出带历史记录的盘面**：右上角「导出盘面」→ 生成可发给助手分析/校验的自包含文本：当前盘面（与 DSH `sudoku-board/snapshot@1` 同结构：`puzzle/stateId/tag/ref/summary/givens/values/candidates/colors/fills/borders/links/candColors/twoNets/als/selection/multi/...`）+ `history`（当前有效路径，含撤销节点）+ `timeline`（全部节点索引、当前指针、`future` 灰色未来分支、每步 `stateId`/`filled`/`candidateCells`/`summary`）+ `view`（导出时的工具、选区、多选、高亮、已改）。`复制给我分析` 会连同「请分析校验…」和 ```` ```sudoku-board-export ```` 代码块一起复制；`下载 .json` 存原始 JSON。可选勾选「附带每步完整状态」把每步 editor state 也放进 `timelineStates`，用于逐步骤复核/重放；默认只带时间轴索引（约 3–6KB）。
- **本地持久化**：当前内置/自定义题面、编辑进度与时间轴、选区/多选、编辑器偏好都存在浏览器 `localStorage`；刷新/关页再开可继续（换题不丢草稿）；关卡面板的「做过」标注与已填/候选进度另存 `sudoku-board-web:progress:v1`（本地缓存，不上传）；无后端、不上传盘面。
- **桌面单屏工作台（居中构图，2026-12-24 v3）**：≥960px 宽且 ≥560px 高时页面本身不滚动（`100dvh` app shell）；顶栏一行（品牌 + 关卡触发按钮 + 随机/说明/导出/导入）；下方是**居中的两件套**：左侧正方形棋盘舞台（只放棋盘，无标题/副标题/编号块，棋盘在舞台内四边等距 10px 居中）+ 右侧紧凑工具卡片（内容高度、与棋盘同一水平中线居中）；棋盘 SVG 同时适配可用宽高（`fit` + `preserveAspectRatio`）。
- **桌面：3×3 数字九宫格 + 页签优先**：工具卡片内顺序为 **工具页签（4×2）→ 当前工具选项（1–9 九宫格 + 功能行）→ 状态行 + 5 个快捷动作 → 提示行 → 时间轴 footer**；功能键在下方按宽行排布（高亮：XY/清除；候选：全标/清空/只删；着色/候选色：9 色 3×3 + 全色清除；链：3×2 + 分组；双色：4 个预设色对 2×2；ALS：3×2）。
- **双色 · 4 组色弱友好预设（2026-12-25）**：`夜航蓝/亮黄`（#123F9E / #FFE066，7.2:1）、`深松绿/亮粉`（#0A5544 / #FFC7DE，6.0:1）、`梅紫/嫩绿`（#6B1D5E / #A8F0B8，8.1:1）、`中国红/晴空蓝`（#B91C1C / #C7E8FF，5.1:1）。统一 **A 深色底 + 白字 / B 浅色底 + 深字**（按框底色选字色，不随浅/深主题反转；填充在两种主题使用同一 hex；去色后对比仍 5.1–8.1:1；色弱模拟 ΔE 53–134）；亮黄只做 B、中国红做 A，旧黄/橙不再同明度；`T` 数字键 1–4 选择/切换色对；旧 `twoNets` 起点自动迁移（`blue-orange`→`navy-yellow`、`green-magenta`→`pine-pink`、`purple-yellow`→`plum-green`，`red-sky` 新增；旧别名 `green-purple`/`magenta-lime` 同理）。
- **手机端紧凑工具条（2026-12-24 晚，对齐 DSH 右侧栏插件小号布局）**：<960px（手机/竖屏平板）时不再使用 3×3 大九宫格 / 4×2 页签 / 5 个独立快捷按钮，而是采用 DSH 侧栏小号布局——**选项区固定 86px（5/6/2 列 × 2 行 40px 高**：数字/候选/高亮 6 列、着色/候选色 5×2、双色 2 列两行、链 5×2、ALS 5×2；色块保留中文色名标签）→ **页签单行 26px**（8 个全部可见）→ **状态文字 + 撤销/双值/自动1/多选/重做 同一行 26px** → **提示单行 16px 省略**；工具卡总高固定 **191px**（原 462px），切工具/选格不跳棋盘；**390×844 页面高 942px（原 1213px）**、棋盘仍 344×344；360/320 宽度页签与快捷行仍不溢出（≤380px 收紧页签 padding/字号）。桌面（≥960px）完全保留原来的页签优先 + 3×3 九宫格 + 5 个快捷动作；桌面/移动端共用同一套 BoardCard DOM，仅由 CSS 在选择窄屏时恢复 DSH 内联的紧凑布局。
- **夜间模式**：跟随系统 `prefers-color-scheme`；开屏前把 `data-ds-dark-theme` 同步到 `<html>/<body>`，让共享 `client.js` 的 `--sb-*` 变量与页面 token 一起切到深色；深色下数字键/页签/快捷按钮/弹窗/关卡卡片均使用深色控制底色，色块按钮标签改为浅色字并加阴影保证对比度。色块按钮自带中文短标签（蓝/品红/绿/橙/黄/红/紫/灰/黄绿）。
- 响应式：≥960px 宽且 ≥560px 高为桌面居中双栏单屏；更窄（手机/平板竖屏）或更矮的窗口回退为单列自然滚动（棋盘舞台 → 紧凑工具卡片 → 时间轴卡片），并显示「使用说明」折叠区与页脚；390px 手机宽度无横向滚动；关卡弹窗在手机为 2 列卡片、内部滚动。移动端工具卡为 DSH 侧栏小号紧凑布局（见上），不再是 3×3 九宫格。

## 设计与适配说明（2026-12-24 v3：居中工作台 + 关卡卡片）

**v2 的问题审计（用户反馈）**：
1. **左边棋盘没有在中间**：v2 左卡顶部有「经典 9×9 · 宗师练习 ③ / 经典 9×9 · 3×3 宫 · 24 给定 · 唯一解 / 编号 Nx25」三行厚重标题块（约 88px），棋盘只能在剩余区域居中 → 视觉上明显偏下（1366×768 下棋盘 165–731，卡片 62–756，上留白 103px、下留白 25px），头重脚轻；且标题与顶栏选择器、页面品牌重复。
2. **右边很奇怪**：v2 把右栏做成整高面板，工具块在标题与时间轴之间居中、时间轴贴底；1440×900 / 1920×1080 下工具块上下出现 160–280px 空带，像浮在空盒子里；且工具页签在九宫格下方（先看到选项再看到工具），信息层级倒置。
3. **原生 `<select>` 下拉**：浏览器默认列表样式与页面设计语言割裂，10 题尚可、题目增多后长列表难扫；需要专门的关卡卡片列表。

**v3 现代排版落点**：
- **去重与降噪（内容优先）**：棋盘舞台只渲染棋盘（`webLeft` 只含 `[data-sb-board]`，不渲染 header/meta/tag 按钮）；题目身份统一收进顶栏的关卡触发按钮（`● 宗师 ③  Nx25 · 24 给定 ⌄`）；品牌只保留 mark + 「数独」wordmark，去掉 tagline。页面从「卡片里再套标题」变成「顶栏给上下文，舞台只给盘面」。
- **居中构图（CSS 变量 + `min()`，无 JS 测量）**：
  - 桌面 `.app` 定义 `--content-w: min(1240px, 100vw - 40px)`、`--workspace-h: calc(100dvh - 24px - 36px - 10px)`、`--stage: min(var(--workspace-h), calc(var(--content-w) - 350px - 18px))`。
  - 棋盘舞台是 `--stage × --stage` 的正方形卡片（`padding: 10px`，圆角 22px），棋盘 SVG `width/height:100%` + `meet` 填满内框 → 棋盘中心 = 舞台中心，四边留白严格对称（实测上下左右均 11px，含 1px 边框）。
  - 工具卡片 `width: 350px`、**内容高度**（约 499px，随模式 379–499px 变化），`align-self: center`；棋盘舞台与工具卡片作为一组在 `.board-host` 中水平居中，并且**两者共享同一条水平中线**（1366×768 下均为 y=407；1440×900 为 473；1920×1080 为 563；1024×600 为 323）。
  - 实测构图：1366×768 舞台 698×698（x 150–848）、棋盘 676×676、工具卡 350×499（x 866–1216，y 157–657），左右页边距各 150px；1440×900 舞台 830、棋盘 808、工具卡 350×499，页边距各 121px；1920×1080 舞台 872（y 127–999）、棋盘 850、工具卡 350×499，页边距各 340px；1280×720 舞台 650、棋盘 628；1024×600 舞台 530、棋盘 508；960×600 舞台 530、棋盘 508。所有尺寸 `scrollWidth == innerWidth`、`scrollHeight == innerHeight`。
- **紧凑 inspector 卡片（替代整高空栏）**：右栏是一张内容高度的卡片（同圆角 22px/同阴影/同边框），不再拉满整高；工具页签置顶 → 九宫格 → 状态/快捷动作 → 提示 → 时间轴 footer（1px 发丝线分隔）。卡片高度随内容变化但始终与棋盘中线对齐；`max-height: 100%` + `overflow-y: auto` 兜底：长历史展开（13 条）时 1366×768 卡片 545px 仍居中；1024×600 下卡片撑满 530px 并内部滚动 15px，页面仍不滚动、历史可滚到；无「空盒子」。
- **信息层级**：工具页签（4×2）在最上，先选工具再看该工具选项；九宫格 1–9 固定 3×3；功能键宽行；状态行 + 5 个快捷动作一行；提示行；时间轴 footer。各模式工具高度不同（highlight 499 / candidate 466 / color 466 / two 447 / link 447 / als 379），卡片高度与中线自动跟随。
- **关卡卡片选择器**：自定义触发按钮（难度色点 + 关卡名 + 编号/给定 + 箭头，`aria-haspopup="dialog"`/`aria-expanded`）替代原生 select；弹窗 `max-width: 780px`、`max-height: min(86dvh, 720px)`，头部（题目库 eyebrow / 选择关卡 / 动态题数 + 做过数）/ 难度筛选 chips（含 `做过 N`）/ 可滚动卡片网格 / footer（提示 + 随机一题）。卡片 `min-height: 108px`、`auto-fill minmax(160px,1fr)`（桌面 4 列；手机 2 列）；选中态强调边框 + 浅蓝底 + ✓；难度色条与 5 点难度；自定义题卡片 `DIY` + 紫色调；筛选计数动态；打开时焦点落到当前卡片；`Esc`/遮罩/`×` 关闭；`随机一题` 关闭并切换。题目增多时自动换行 + 弹窗内滚动（1024×600 下 11 题即滚动 320/360，最后一张可达）。
- **做过标注与本地进度缓存**：`onEditorState` 回调把当前题的 `edited/filled/candidateCells` 写入 `localStorage['sudoku-board-web:progress:v1']`（`progress` state + ref 同步，避免重复写入）；卡片顶部 `做过` 胶囊（难度色点 + 文字，与选中 ✓ 并排）、meta 显示 `已填 N/81`（有候选追加 `· 候选 M`）、底部 2px 进度条按 `filled/81` 比例；筛选区出现 `做过 N` 胶囊；副标题显示 `做过 N 道`。`edited=false`（重做/撤销回初始）时删除该题条目；重新导入自定义题清 `DIY` 条目；刷新后从 localStorage 恢复标注，草稿恢复后 `onEditorState` 再次确认进度。
- **移动端**：顶栏品牌 → 关卡触发按钮（整行）→ 3 个操作按钮；棋盘舞台（仅棋盘，344×344）→ **紧凑工具卡片（DSH 右侧栏小号布局：选项 86px 两行 → 页签单行 26px → 状态+5 快捷动作同行 26px → 提示单行 16px，总高 191px）** → 时间轴卡片；关卡弹窗 2 列卡片、内部滚动；390×844 无横向溢出，页面高 942px。
- **体积/依赖**：未引入新依赖；纯 CSS 布局 + `BoardCard` 可选 `webPanel` prop（仅 web 传 true；DSH 聊天卡/右侧栏默认不传，DOM 不变）与只读 `data-sb-*` 属性（`data-sb-options-mode`、`data-sb-active-tool`、`data-sb-toolbar-wrap`）。

**导出格式（`sudoku-board/web-export@1`）**：
- 顶层字段 = DSH snapshot 字段（`makeSnapshot` 生成；`stateId` 与同一盘面在 DSH 里算出的哈希一致；`ref` 形如 `@Nx25#<stateId>:analyze`）加上导出元信息（`format`/`exportedAt`/`source`/`note`）。
- `history`: `{nodes:[label...], current}`——**当前有效路径**，与 DSH snapshot 的 history 完全一致（因此回看后的 future 不会混进有效历史；撤销节点保留）。
- `timeline`: `{total, current, futureCount, entries:[{i,label,kind,future,stateId,filled,candidateCells,summary}]}`——编辑器完整时间轴（含回看后保留的灰色未来节点；`kind` = `start|edit|undo`；`future=true` 表示 `i > current`）。每个节点的 `stateId/filled/candidateCells` 便于核对轨迹；`current` 对应节点 `stateId` 必然等于导出 `stateId`。
- `view`: `{mode, selectedCells, multiMode, highlightDigit, edited}`——导出时查看态；2+ 多选或开启多选时 `snapshot.selection`/`multi` 也会带上（与 DSH tag-with-cells 语义一致；普通单格点选点到 header 导出按钮会按点外清选区规则清掉，此时看 `view.selectedCells` 为空；用多选/Ctrl 多选可保留）。
- 可选 `timelineStates.entries`: 与 `timeline.entries` 同索引的完整 editor state（`values/fresh/candidates/fills/borders/links/candColors/twoNets/als/assumptions`）；5 步示例默认约 3.6KB、含每步状态约 18KB；长对局可下载 `.json`，不必整段贴聊天。
- 网页不能写入 DSH Host 的 snapshot 库，所以导出文本自包含；把「复制给我分析」得到的内容直接发到对话里，助手即可按 `analyze` 校验当前盘面/历史（不依赖 Host 的 `@tag` 快照）。下载的 `.json` 去掉代码块外壳，便于归档/回传。
- 自定义题目同样可导出（`puzzle:"DIY"`、`title:"自定义题目"`、`givens` 等）；导出不会修改盘面或触发历史节点。

**验证**（headless Chrome CDP，2026-12-24 v3 改版后）：
- **构图/居中**：1366×768 / 1440×900 / 1920×1080 / 1280×720 / 1024×600 / 960×600 全部 `scrollWidth == innerWidth`、`scrollHeight == innerHeight`；棋盘舞台与工具卡中线误差 ≤1px；棋盘在舞台内四边留白对称（11/11/11/11）；舞台/棋盘/工具卡尺寸见上；960×600 下 header 4 个按钮 + 关卡触发不溢出（触发 232px，按钮组 291px 间距）。
- **模式与长历史**：highlight/candidate/color/two/link/als 六种模式工具卡高度 379–499px 均与棋盘中线对齐、时间轴在卡内、页面不滚；连续 12 次填数 + 展开「更早」后 1366×768 工具卡 545px 居中、历史可见；1024×600 工具卡 530px 内部滚动 15px、页面仍不滚、历史可滚到；1440×900 工具卡 545px 居中。
- **关卡卡片选择器**：无原生 `<select>`；触发按钮显示当前关卡/编号/给定；弹窗 1366×768 为 780×556、4 列 × 3 行（10 张，177×108）；筛选 全部 10 / 宗师 3 / 地狱 5 / 炼狱 2，点击后分别 10/3/5/2 张；选中卡 `aria-current=true`、唯一 `.is-selected`、打开时焦点落在当前卡；点卡切换并关闭 + toast；重开筛选重置、选中更新；`Esc`/遮罩/`×` 关闭；底部随机一题切换并关闭；导入自定义后 11 张卡 + 自定义 chip + DIY 卡片，可在内置/自定义间来回切换；深色弹窗/卡片/触发按钮均深色；1024×600 弹窗 780×516、网格 320/360 内部滚动、最后一张卡可达；390×844 触发按钮 366×38、弹窗 366×820、2 列 × 6 行（164×102）、内部滚动 600/666、点卡切换并关闭、无横向溢出。
- **做过标注/本地缓存**：新盘无 `做过` 胶囊/无 `做过` 筛选/无卡片标记；填 `r1c2=2` 后缓存 `{Nx25:{edited:true,filled:25,candidates:0}}`，卡片 `做过` + `已填 25/81` + 进度条 31% + `aria-label` 播报，`做过 1` 筛选只显示 Nx25，副标题 `做过 1 道`；切到 Nx26 只加候选 `r2c1:5` → `已填 24/81 · 候选 1`、`做过 2`；刷新后两题标注与草稿保留；`重做` Nx25 → 标注/进度条消失、`做过 1`；Nx26 撤销回初始 → 缓存清空、`做过` 筛选消失；自定义题 `DIY` 编辑后标 `做过`，重新导入后旧 `DIY` 标注清除；移动端 390×844 卡片 `做过` + `已填 25/81` 不溢出、无横向滚动。
- **手机紧凑工具条实测**：390×844 highlight/candidate 选项 6 列（6+5 / 6+6）、color 5×2、two 2 列（2+1）、link 5×2、als 5×1、digit 5×2，全部 40px 行高、选项区固定 86px；页签 8 个单行 26px、最后页签右缘 354 < 工具卡内缘 369（无裁切）；信息行 26px、5 个快捷动作同一行（最后按钮右缘 368 ≤ 369）；提示行 16px nowrap 省略；工具卡各模式恒 191px，棋盘恒 344×344、页面恒 942px；360/320 下页签（最后右缘 283）与快捷动作均不溢出（320 时信息行右缘 298 ≤ 299、棋盘 274、页面 906px）；移动端交互回归：选格 → 40px 候选按钮加候选 → 撤销（时间轴记录）→ 多选/链 7 项/ALS 构建器 6 项标签均不溢出；桌面 1366×768 仍 3×3 九宫格 + 4×2 页签 + 单屏不滚动。
- **双色 4 预设实测**：web 1366×768 双色卡 4 对 2×2（每对 157×44，无溢出）、工具卡 412px 单屏不滚；`全标候选` 后 r6c6:5 起点 → navy/yellow 两框 fill `#123F9E`/`#FFE066`、字 `#ffffff`/`#16202c`；r8c6:5 → red/sky 两框 fill `#B91C1C`/`#C7E8FF`、字 `#ffffff`/`#16202c`；深色主题填充与字色不变；`T`+`3` 选中梅紫/嫩绿、`4` 隐藏/再按显示；导出 `twoNets` 为 canonical `{"navy-yellow":"r6c6:5","red-sky":"r8c6:5"}`；手机 390 双色 2×2（40px 行、选项区 86px、工具卡 191px、棋盘 344、页面 994px）。
- **功能回归**：3×3 九宫格、页签 4×2、5 个快捷动作一行、候选 12 项、着色 9 色 3×3、双色 4 预设 2×2、链 7 项、深色、帮助/导入/导出弹窗、编辑/撤销/草稿、导入 81 位/SCv7/全局粘贴/刷新恢复、10 题切换全部通过；移动端 390×844 无横向溢出、弹窗在视口内。
- **导出回归**：新盘导出（24 给定、history 开始、timeline 1）；候选 → 填数 → 填数 → 撤销 → 回看后导出（`history.nodes` 只含有效路径、`timeline` 5 条含 2 条 `future`、记录撤销 `kind:undo`、当前节点 stateId 与导出 stateId 一致）；勾选每步状态后 `timelineStates` 5 条且可重放；真实聚焦点击「复制给我分析」剪贴板内容与文本框一致且含 fence；下载 `.json` 解析正确；深色导出弹窗非白底；960/1024/1366/1440 桌面下 header 不溢出、导出弹窗打开时页面仍不滚；移动端 390px 三个 header 按钮等宽、导出弹窗在视口内；自定义题（DIY）+ 2 格多选导出携带 `selection`/`view.selectedCells`。
- **插件侧**：`npm test` 全过；默认 `ui-check` `6/60/6 + 3/3 pin + 3/3 sidebar` 全过（客户端仅 webPanel 分支 DOM 变化，DSH 默认渲染路径不变）。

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
- 关卡选择器当前为「按难度筛选 + 做过筛选 + 自动多列网格 + 弹窗内滚动」；题目规模继续增大（如 50+）时可再加搜索框/收藏/最近练习；自定义题目前只有 1 个槽位（再次导入会覆盖）。
- 「做过」标注按当前本地进度（`edited`）计算：重做回到题目最初或撤销回初始态会移除标注；没有手动清除全部标注的入口（清 `localStorage['sudoku-board-web:progress:v1']` 即可）。
