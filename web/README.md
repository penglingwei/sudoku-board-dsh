# 数独网页版 · sudoku-board web

> 在线地址：<https://penglingwei.github.io/sudoku-board-dsh/>  
> 源码：本目录 `web/`（静态页，无后端、无运行时外链资源）；页面核心就是 DSH 插件  
> `dsh/plugins/sudoku-board/client.js` 里的 `BoardCard`（`sidebarMode` 常显工具条）加一层网页外壳。

## 功能

- 完整标注编辑器：**填数 / 候选 / 着色 / 高亮 / 链（含分组超X链）/ 候选色 / 双色（强关系网）/ ALS / 自动1 / 双值 / 多选 / 统一时间轴与撤销 / 重做**，与聊天卡片同一套客户端逻辑。
- **自带 30 道经典 9×9**：原 10 道高难题（宗师练习③–⑤、地狱练习①–⑤、炼狱练习①–②）+ **10 道「奇趣」精选（Nx36–Nx45，2026-12-25 新增）**——每题一个看家技巧（10 题主看家技巧各不相同：基础染色、XY链、X链、剑鱼、带鳍剑鱼、唯一矩形 II、BUG+1、显性四数组、摩天楼〔22 给定·全库最少给定〕、带鳍水母），技巧丰富不重复、无强制链/试数 + **10 道「硬核」（Nx46–Nx55，2026-12-26 新增）**——按默认「全标 + 双值 + 自动1」实际开局验收：自动落子后已知数只 25–31（留 50–56 格）、随后仍需 8–15 步硬技巧、6–9 类、0 步基础染色、≤4 条 XY链、无强制链/试数；只带题面与元信息，**不含答案/技巧路径**。
- **关卡卡片选择器（2026-12-24 新增）**：顶部不再用浏览器原生 `<select>`，而是一枚自定义关卡触发按钮（难度色点 + 当前关卡 + 编号/给定数 + 展开箭头）；点击弹出「选择关卡」卡片弹窗：
  - **多行多列卡片网格**：`repeat(auto-fill, minmax(160px, 1fr))`（桌面 780px 弹窗内 4 列；手机 2 列；更窄自动 1 列），每张卡片显示编号（`Nx25`）、关卡名（`宗师 ③`）、给定数/类型（`24 给定 · 经典 9×9`）、难度点（宗师 3 / 地狱 4 / 炼狱 5 / 奇趣 5 / **硬核 6**，普通档共 5 点、硬核 6 点）与难度色条（宗师蓝 / 地狱橙 / 炼狱红 / 奇趣青绿 / **硬核品红** / 自定义紫）；当前关卡有强调边框 + 浅蓝底 + 右上角 ✓。
  - **按难度/系列筛选**：`全部 / 宗师 / 地狱 / 炼狱 / 奇趣 / 硬核 / 自定义` 胶囊 chip，带数量（30 题时：全部 30 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10 / 硬核 10）；选中「奇趣」时弹窗副标题追加说明「奇趣 = 技巧看点精选（鱼/翼/唯一矩形/四数组/双色链…）」，选中「硬核」时说明「硬核 = 按默认 全标+双值+自动1 开局验收：自动落子后已知数 25–31、仍需 8–15 步硬技巧、0 步基础染色」；自定义题导入后自动出现「自定义」chip 与卡片（`DIY`），可在内置题与自定义题之间来回切换。
  - **为题目增多设计**：卡片网格自动换行；弹窗 `max-height: min(86dvh, 720px)`，头部/筛选/底部固定、中间网格区域独立滚动（`overscroll-behavior: contain`）；**30 题实测（2026-12-26）**：1366×768 下弹窗 780×660、4 列 × 8 行，网格区 464 可见 / 950 总高，内部滚动 486px 可滚到最后一张 Nx55；筛到「奇趣」10 题 = 4 列 × 3 行（360/360）一屏放下；筛到「硬核」10 题 = 4 列 × 3 行、弹窗 780×556、360/360 一屏放下；390×844 弹窗 366×820、2 列 × 15 行、内部滚动 600/1656；「硬核」筛选 2 列 × 5 行、弹窗 366×810、556/556 一屏放下；筛选与数量全部由 `puzzles` 动态计算，不写死题数（旧 10 题时 4×3 一屏放下、11 题在 1024×600 触发滚动的行为保持）。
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
- **发记录 / 发状态（2026-12-26）**：右上角两个按钮——「发记录 Issue」把做题记录（题目/盘面/进度/标注/时间轴/回放 JSON）整理成 Markdown；「发状态 Issue」把当前题目状态（盘面/候选/标注 + 状态 JSON + 一句「求分析/提示」请求）整理成 Markdown；各自打开已预填标题/正文/标签（「做题记录」/「题目状态」）的 GitHub 新建 issue 页面（用当前浏览器登录的 GitHub 账号点一次 Submit 发布）；详见下文「发记录 / 发状态」节。
- **本地持久化**：当前内置/自定义题面、编辑进度与时间轴、选区/多选、编辑器偏好都存在浏览器 `localStorage`；刷新/关页再开可继续（换题不丢草稿）；关卡面板的「做过」标注与已填/候选进度另存 `sudoku-board-web:progress:v1`（本地缓存，不上传）；无后端、不上传盘面。
- **桌面单屏工作台（居中构图，2026-12-24 v3）**：≥960px 宽且 ≥560px 高时页面本身不滚动（`100dvh` app shell）；顶栏一行（品牌 + 关卡触发按钮 + 随机/说明/导出/导入）；下方是**居中的两件套**：左侧正方形棋盘舞台（只放棋盘，无标题/副标题/编号块，棋盘在舞台内四边等距 10px 居中）+ 右侧紧凑工具卡片（内容高度、与棋盘同一水平中线居中）；棋盘 SVG 同时适配可用宽高（`fit` + `preserveAspectRatio`）。
- **桌面：3×3 数字九宫格 + 页签优先**：工具卡片内顺序为 **工具页签（4×2）→ 当前工具选项（1–9 九宫格 + 功能行）→ 状态行 + 5 个快捷动作 → 提示行 → 时间轴 footer**；功能键在下方按宽行排布（高亮：XY/清除；候选：全标/清空/只删；着色/候选色：9 色 3×3 + 全色清除；链：3×2 + 分组；双色：4 个预设色对 2×2；ALS：3×2）。
- **双色 · 4 组色弱友好预设（2026-12-25）**：`夜航蓝/亮黄`（#123F9E / #FFE066，7.2:1）、`深松绿/亮粉`（#0A5544 / #FFC7DE，6.0:1）、`梅紫/嫩绿`（#6B1D5E / #A8F0B8，8.1:1）、`中国红/晴空蓝`（#B91C1C / #C7E8FF，5.1:1）。统一 **A 深色底 + 白字 / B 浅色底 + 深字**（按框底色选字色，不随浅/深主题反转；填充在两种主题使用同一 hex；去色后对比仍 5.1–8.1:1；色弱模拟 ΔE 53–134）；亮黄只做 B、中国红做 A，旧黄/橙不再同明度；`T` 数字键 1–4 选择/切换色对；旧 `twoNets` 起点自动迁移（`blue-orange`→`navy-yellow`、`green-magenta`→`pine-pink`、`purple-yellow`→`plum-green`，`red-sky` 新增；旧别名 `green-purple`/`magenta-lime` 同理）。**颜色对点击优先级（2026-12-26，用户要求「先选中」）**：点未选中的颜色对 → 先设为当前选中（网已显示则保持显示、已隐藏则重新显示；**不再先隐藏**）；再点「已选中且显示中」的颜色对才隐藏该网并清掉选中（起点保留）；点已隐藏的再点 → 显示并选中。插件与网页同一 `client.js`（`twoPairClickState` 纯函数 + `BoardCard.handleTwoPair`）。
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
- **2026-12-26 增补（30 题 + 硬核 + 双色先选中）**：桌面 1366×768 选关弹窗 30 张卡 / 筛选 `全部 30 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10 / 硬核 10`（4 列 × 8 行、网格 464/950、内部滚动 486px 到 Nx55）；点「硬核」→ 10 张卡（Nx46–Nx55、品红难度点 **6 点**/色条、弹窗 780×556、360/360 一屏）；选 `Nx46` → 触发按钮 `硬核 ① Nx46 · 24 给定`（品红点）；**在真实页面点 全标 → 双值 → 自动1（用户默认流程）逐题实测 10 道硬核**：自动1 后已知数 = **29, 29, 25, 26, 29, 31, 28, 31, 30, 30**（对应给定 24/23/24/24/24/24/24/24/24/24 + 自动1 填 5/6/1/2/5/7/4/7/6/6 格），与题库 `openingKnown` 10/10 一致；对照旧奇趣 Nx40 同流程为 46 已知（24+22，见 `hard-before-2026-12-26-nx40-opening-1366-light.png`）；**30 题逐一切换 30/30**（触发按钮/给定数/棋盘/页面 1366×768 不滚）0 runtime/0 console error；390×844 无横向溢出（30 题 2 列 × 15 行内部滚动 600/1656；硬核 10 张 2×5、556/556 一屏）；深色主题硬核为品红暗色（`--lv #f0abfc`、chip/条/点一致）；帮助/页脚 `内置 30 题`。**双色颜色对点击（真浏览器）**：旧构建点已显示但未选中的 navy → 隐藏、只剩 pine 网；新构建同一步 → 选中 navy、**两张网都保持显示**（再点已选中的 navy 才隐藏、清选中），见 `two-priority-{before,after}-after-click-shown-unselected-1366-light.png` + JSON。
- **2026-12-25 增补（20 题 + 奇趣）**：桌面 1366×768 选关弹窗 20 张卡 / 筛选 `全部 20 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10`；点「奇趣」→ 10 张卡（Nx36–Nx45、青绿难度点/色条、无滚动）；选 Nx36 → 触发按钮 `奇趣 ① Nx36 · 24 给定`（青绿点）、24 个给定、棋盘中线居中、页面不滚动；「全部」列表滚动 132px 可点到 Nx45；`奇趣` 卡点 `做过`/进度缓存与旧题一致；继续按钮/关闭/Esc/随机一题正常；390×844 无横向溢出（选关弹窗 2 列 × 10 行、内部滚动，奇趣筛选一屏 10 张）；深色主题下奇趣触发按钮/卡片/色点均为青绿暗色变体；帮助弹窗文案含 20 道 / 奇趣说明、页脚 `内置 20 题`；**内置题切换 20/20 全部渲染正常**（逐题点选：关卡触发按钮/给定数/given 节点数/棋盘无 console error）。`npm test` 新增 `test/puzzles.test.mjs`：20 题构成、顺序、奇趣 10 题题名 ①–⑩、无答案/技巧字段泄露、给定无行列宫重复、全部 20 题独立唯一解。
- **导出回归**：新盘导出（24 给定、history 开始、timeline 1）；候选 → 填数 → 填数 → 撤销 → 回看后导出（`history.nodes` 只含有效路径、`timeline` 5 条含 2 条 `future`、记录撤销 `kind:undo`、当前节点 stateId 与导出 stateId 一致）；勾选每步状态后 `timelineStates` 5 条且可重放；真实聚焦点击「复制给我分析」剪贴板内容与文本框一致且含 fence；下载 `.json` 解析正确；深色导出弹窗非白底；960/1024/1366/1440 桌面下 header 不溢出、导出弹窗打开时页面仍不滚；移动端 390px 三个 header 按钮等宽、导出弹窗在视口内；自定义题（DIY）+ 2 格多选导出携带 `selection`/`view.selectedCells`。
- **插件侧**：`npm test` 全过；默认 `ui-check` `6/60/6 + 3/3 pin + 3/3 sidebar` 全过（客户端仅 webPanel 分支 DOM 变化，DSH 默认渲染路径不变）。

## 触控 / 手写笔（Phase 0，2026-12-26）

- **手势**：长按（鼠标/触摸 500ms，≤6px）＝一次性多选（不触发「多选」按钮、不切高亮）；继续拖动＝按指针经过格逐格加选（不插值、回头不取消；不再拉矩形）；松手保留；下一次普通点/笔点＝重置单选；再长按＝新建一次性选区。**笔**按下即选（`pointerType==='pen'`），按住拖动逐格加选（一次性、不切高亮），笔点已填格仍切该数字高亮。**「多选」ON** 拖动同样逐格加选（鼠标/触摸/笔一致）；`Shift+点击` 仍是桌面矩形纯选择，`Ctrl/Cmd+点击` 纯选择。快速手指拖动＝手动滚页（盘面 `touch-action:none`，滚页在盘面外或按增量滚动最近可滚动祖先/窗口）；鼠标快速拖动不选框。
- **视觉**：选中格浅蓝底（活动格更深）+ 合并外轮廓（相邻格合成一个轮廓）+ 活动格同行/列/宫 peer 淡底；长按/笔拖/多选拖动不切高亮。
- **防误触**：笔优先（笔按下期间及后 ~450ms 忽略 touch）；手掌大接触（`width/height > 56px`）忽略；多指按住第二指取消挂起手势并丢弃两指 click；`pointercancel` 收尾；忽略的 touch 抬起后 520ms 内 click 仍丢弃。
- **布局/触控目标**：`max-width: 959px` 堆叠布局下，顶栏压缩（品牌 + 关卡 + 操作行），盘面 `width: min(100%, calc(100dvh - 350px))`，工具栏触控目标 ≥44px（数字键 46px、页签 44px、快捷行 44px、时间轴 44px、顶栏按钮 44px）；页签手机 4×2、平板（≥600px）单行 8 个；信息行手机两行（选中行 + 5 快捷按钮）、平板一行；手机 note 单行省略、平板完整。`(pointer: coarse)` 下桌面并排布局的页签/快捷行/顶栏/时间轴同样 ≥44px。
- **实测（390×844 / 768×1024 / 820×1180 / 1024×768 / 1180×820）**：390：盘面 112–478、工具栏 488–805（首屏 844 内可完成选格→数字→撤销）；768：盘面 62–736、工具栏 746–1007（首屏 1024 内；时间轴 1015–1079 在下方滚动）；820：工具栏 828–1089（<1180）；1024/1180 并排布局工具栏/时间轴全部在视口内；全部无横向溢出。**Before/After 截图**：`artifacts/touch-stylus/`（Before：`tablet-768x1024-fullpage.png`、`mobile-390x844.png`、`longpress-filled-clears-selection-1024x768.png`、`longpress-drag-adds-nothing-1024x768.png`、`multi-drag-rectangle-1024x768.png`；After：`after-768x1024-firstscreen.png`、`after-390x844-firstscreen.png`、`after-longpress-filled-1024x768.png`、`after-longpress-drag-path-1024x768.png`、`after-multi-drag-paint-1024x768.png`、`after-pen-press-1024x768.png` 等）。
- **未做（Phase 1/2）**：双指轻点撤销/三指轻点重做、盘面双指缩放/平移/双击缩放/放大镜、数字优先/最近工具、可配置项、触觉/动效、真机矩阵。真机（iPad + Apple Pencil / Android 平板）未实测——模拟仅用于定位；完整调研与真机清单见 `docs/touch-stylus-interaction.md` 与 issue #12。

## App 图标（2026-12-26「朱砂九宫 / Vermilion Seal」）

用户 2026-12-26 15:27：「我添加到桌面，图标一般般，能给我设计一款好一点的图标吗」「有点特色与设计感」。原站点只有一枚内联 data-URI favicon（通用蓝底九宫格），**没有 `apple-touch-icon`、没有 manifest**——添加到主屏时 iOS 只能回退到截图/通用图标。现改为新设计的「朱砂九宫」图标：

- **设计**：深墨蓝渐变底（`#24477F → #12274D → #071224`，与 App 内墨蓝/朱砂强调色一致）+ 宋体 Black「数」（`#FFF7EA`）压在极淡的 3×3 九宫格与圆角细框上 + 右下角一枚**倾斜 -7° 的朱砂印章**（`#FF855C → #F25432 → #D6351C`），印面是 3×3 九点（九宫）。60px 主屏尺寸下「数」与朱砂印仍清晰；浅/深壁纸都醒目。
- **文件**（`web/icons/`，随 `web/build.mjs` 原样复制进 `web/dist/icons/`）：
  - `icon.svg` — 1024 母版（全出血方形；`<text>` 用 Songti SC，PNG 为准）
  - `icon-maskable.svg` — 安全区变体（内容缩 0.80，全出血底；Android maskable 裁圆/圆角不切内容）
  - `favicon.svg` — 圆角透明边简化版（标签页 16–32px 更清楚；无细框/网格）
  - `apple-touch-icon.png` **180×180**（不透明全出血；iOS 自己加圆角遮罩）→ `<link rel="apple-touch-icon" sizes="180x180">`
  - `icon-192.png` / `icon-512.png`（PWA `any`）、`icon-maskable-512.png`（PWA `maskable`）
  - `favicon-32.png` / `favicon-16.png`（PNG 回退；SVG favicon 优先）
- **接入**：`web/index.html` 增加 favicon 三件、`apple-touch-icon`、`<link rel="manifest" href="./site.webmanifest">`、`apple-mobile-web-app-capable` / `mobile-web-app-capable` / `apple-mobile-web-app-status-bar-style` / `apple-mobile-web-app-title=数独`；新增 `web/site.webmanifest`（`name/short_name=数独`、`start_url:"./"`、`scope:"./"`、`display:"standalone"`、`theme_color:#12274D`、4 个图标）。相对路径 `./icons/...` 在 GitHub Pages 子路径 `/sudoku-board-dsh/` 下解析正确。
- **重生成**：改 `web/icons/*.svg` 后跑 `node web/scripts/render-icons.mjs`（Chrome headless 渲染 1024 母版 + macOS `sips` 缩放；`CHROME_PATH` 可指定 Chrome；脚本自动找 Playwright 缓存里的 `chrome-headless-shell`）。PNG 已入库，构建不依赖 Chrome。
- **同步**：DSH 插件 `dsh/plugins/sudoku-board/icon.svg` 为同款圆角瓦片版（36×36，透明圆角；与 `web/icons/icon.svg` 保持同步）。
- **验证**：本地/线上 `apple-touch-icon.png` 180×180 不透明、`icon-192/512/maskable` 尺寸正确；Chrome `Page.getAppManifest` 解析 **0 errors**，`short_name=数独`、4 icons、`display=standalone`；`index.html` 的 `apple-touch-icon` / `favicon` / `manifest` 链接齐全且全部 200；`web npm test` 与 `npm run build` 通过（构建自检含图标/manifest 存在性）。
- **Before/After 证据**（`artifacts/icon/`）：`before-icon-180.png`（旧通用蓝底九宫格 favicon）、`icon-1024.png`（新母版）、`icon-contact-sheet.png`（180/120/60/40/29px、深色底、maskable 圆裁、favicon 32/16 放大、192）、`homescreen-before-after.png`（模拟主屏浅/深壁纸 Before vs After）、`icon-alternates.png`（已采用 + 备选 A 朱砂红 / 备选 B 斜体 9，`alternate-*.png` 可切换）、`icon-maskable-1024.png`、`favicon-1024.png`。
- **注意**：iOS 会缓存主屏快捷方式的图标——**已添加到主屏的旧快捷方式需删除后重新「添加到主屏幕」**才会显示新图标（Safari 里刷新网页不会更新主屏图标）。真机 iPad / Android 的「添加到主屏幕」流程未实测（仅验证 link/manifest/尺寸 + 模拟主屏）；Android Chrome 走 manifest（`standalone` + maskable）；iOS 走 `apple-touch-icon`。

## 发记录 / 发状态（做题记录 / 题目状态 → GitHub Issue，2026-12-26）

用户 2026-12-26 15:41：「github pages 是否支持一个按钮发issue，把我的做题记录发成一个issue，账号就是当前浏览器登录的github账号？」→ 首版「发 Issue」= 做题记录（PR #15）。
2026-12-26 17:24 追加：「那能做成“发题目状态的issue”的按钮吗？一般是分析加提示。比如一些简单技巧没看到等等」→ 顶栏拆成两个按钮：**「发记录 Issue」**（做题记录，标签「做题记录」）与 **「发状态 Issue」**（题目状态 + 求分析/提示，标签「题目状态」）。

**结论**：纯静态 GitHub Pages **不能「点一下静默创建」**——GitHub API 要 token，而浏览器里登录 github.com 的会话 cookie 不能跨站用于 API（没有带 cookie 的 CORS 会话认证）；真正零点击需要 OAuth 代理后端（Cloudflare Worker 等，要保管 client secret）或用户自备 fine-grained PAT。本页不引入后端/token，采用 GitHub 官方的**预填新建 issue URL**：点「发 Issue」→ 新标签打开 `https://github.com/<owner>/<repo>/issues/new?title=…&labels=做题记录&body=…`（用当前浏览器登录的 GitHub 账号）→ 用户点一次 **Submit new issue** 发布。除了最后那次提交点击，全程不需要额外登录/配置；未登录时 GitHub 会先跳登录页再回来。

### 交互与内容

- **按钮**：顶栏「发记录 Issue」+「发状态 Issue」（都在「导出盘面」与「导入题目」之间，`[data-web-issue-open][data-web-issue-kind="record"|"state"]`）。桌面 1024 一行 6 个按钮（随机一题/说明/导出盘面/发记录 Issue/发状态 Issue/导入题目）；768 一行 5 个（说明隐藏）；≤599 手机短标签 `随机 / 导出 / 发记录 / 发状态 / 导入`（`btn-full`/`btn-short` 两套文案，5 个按钮各 52×44 一行），**顶栏高度与首屏布局不变**（44/44/94；390 页高 1054、768 页高 1238，与 Before 一致；无横向溢出）。
- **两类 Issue**：
  - **发记录 Issue（做题记录，标签「做题记录」`#F25432`）**：标题 `做题记录：Nx25 宗师 ③ · 27/81 · 2026-12-26`（自定义题为 `做题记录：自定义题目 · N/81 · 日期`）。
  - **发状态 Issue（题目状态，标签「题目状态」`#1D76DB`）**：标题 `题目状态（求分析/提示）：Nx25 宗师 ③ · 27/81 · 2026-12-26`；正文给当前盘面/候选/标注 + 状态 JSON，并带一句 `**想请教**：请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。`（提交前可在 GitHub 页面自行改这句）；**不含时间轴/历史**——卡住时发出来求分析/提示（例如漏看的简单技巧）。
- **做题记录正文**（Markdown）：
  - 表头：题目（编号/名称/给定数/内置题库或自定义导入）、时间（本地时间 + UTC 偏移）、进度（进行中/已完成 · 已填 N/81（新填 K）· 候选 M 格）、时间轴（共 T 步 · 当前第 C 步 · 未来 F 步）、状态 ID、页面 URL；
  - `**当前盘面**`：9×9 文本（1–9 已填/给定，0 为空）；
  - `**标注**`（有才出现）：着色 N 格 · 候选色 N 个 · 双值白框 N 个 · 链 N 条 · 双色网 N 组 · ALS N 层；
  - `**时间轴**`：`1. 填 r1c1=6`、`4. 候选 +1 r1c5`、`6. 撤销：候选 +2 r1c5`…；回看后的未来步标 `（未来）`；`开始` 不占步号；
  - `<details>` 折叠的**回放 JSON**（`format: "sudoku-board/web-issue@1"`）：`puzzleInfo / stateId / valuesText / givens / candidates / colors / candColors / links / twoNets / als / history / timeline / view`——精简版（约 1.2–1.9 KB），足够重放/分析；完整 DSH snapshot（`values` map、`fills` 等）仍在「导出盘面」。
- **题目状态正文**（Markdown）：
  - 表头：题目/时间/进度（进行中/已完成 · 已填 N/81（新填 K）· 候选 M 格）/状态 ID/页面 URL（无时间轴行）；
  - `**想请教**`：默认求分析/提示句（见上，`STATE_ASK`）；
  - `**当前盘面**`：9×9 文本（1–9 已填/给定，0 为空）；
  - `**候选**`（按行优先排序；`格: 数字…`，如 `r1c5: 1 2` / `r5c5: 2 5 8`；未标候选时提示「建议先在页面点「全标候选」后再发，分析更准」）；
  - `**标注**`（有才出现）：着色/候选色/双值白框/链/双色网/ALS 摘要；
  - `<details>` 折叠的**题目状态 JSON**（`format: "sudoku-board/web-issue-state@1"`）：`puzzleInfo / stateId / valuesText / givens / candidates / colors / candColors / links / twoNets / als / view`（无 `history`/`timeline`；约 1.3–1.9 KB）；完整 DSH snapshot 仍在「导出盘面」。
- **长度上限与自动降级**：GitHub `/issues/new` 对 URL 长度有硬上限（2026-12-26 实测：URL **6075 → 302 正常**、**6475 → 500**、**9075 → 414**；含 title/labels/body；取 **6000** 为上限）。按 URL 编码后的真实长度依次尝试：
  - 做题记录：① 全量正文 + 回放 JSON；② 全量正文、省略回放 JSON（完整回放 JSON 会自动尝试复制到剪贴板，可直接粘贴到 issue 末尾；也可用「导出盘面」）；③ 只列最近 N 步时间轴（二分找最大 N，保留最新步与原始步号，并注明「仅列最近 N 步（共 T 步）」）；④ 最小正文（题目 + 盘面 + 统计 + 说明）。实测 6 步记录 = 4810–4860 字符（含回放）；110 步左右省略回放；400 步长标签降为最近 N 步。
  - 题目状态：① 全量正文（盘面 + 全部候选 + 标注 + 想请教）+ 状态 JSON；② 省略状态 JSON（完整状态 JSON 自动复制到剪贴板）；③ 候选只列前 N 格（二分最大 N，注明「仅列前 N 格（共 M 格）」）；④ 最小正文（题目 + 盘面 + 想请教 + 说明）。实测 5 格候选 + 3 填 + 撤销 = 4007 字符（含状态 JSON）；重标注/多候选时按上述顺序降级。
- **弹窗被拦截**：`window.open` 返回 `null` 时弹出「发 Issue · 弹窗被拦截」回退弹窗（`[data-web-issue-modal]`）：显示 类型（做题记录/题目状态）/题号/进度/时间轴步数或候选格数/是否含 JSON/链接长度 chips、目标仓库与标签、`复制链接` 与 `打开 GitHub 新建 Issue` 链接按钮；`Esc`/×/点遮罩关闭。正常点击时直接开新标签并 toast「已打开 GitHub 新建 Issue（做题记录/题目状态）：用当前浏览器登录的 GitHub 账号点 Submit 发布。」
- **目标仓库**：`issueRepoFor(location)`——GitHub Pages 项目页 `<owner>.github.io/<repo>/` → `owner/repo`（fork 部署后自动指向 fork）；本地预览/自定义域名回退 `penglingwei/sudoku-board-dsh`；`?issueRepo=owner/repo` 可覆盖（如 `?issueRepo=alice/my-fork`）。**当前浏览器账号需对目标仓库有写权限**，否则 GitHub 显示 404（可在 fork 上部署或改 `?issueRepo=`）。
- **标签**：仓库已建 `做题记录`（`#F25432`）与 `题目状态`（`#1D76DB`）；发记录带 `labels=做题记录`、发状态带 `labels=题目状态`，提交后自动打标。

### 验证与证据

- **单测**：`web/test/issue.test.mjs`（已加入 `web npm test`）——repo 解析（github.io/fork/本地/自定义域名/`?issueRepo`/非法值）、`newIssueUrl` 参数 round-trip；**做题记录**：小记录 → 全量+回放（URL ≤ 6000、title/body/labels 回读一致、回放 JSON 可解析且字段齐全）、未来步 `（未来）` 与计数、撤销 `kind/of`、空时间轴、标注摘要、自定义题标题/来源、110 步 → 省略回放但保留全部时间轴、400 步长标签 → 只列最近 N 步且保留最新步/原始步号、`maxUrl` 极小 → 最小正文；**题目状态**：标题 `题目状态（求分析/提示）：…`、标签 `题目状态`、`**想请教**` 默认句、无时间轴/无 `history`/无 `timeline`、候选按行优先+数字升序（`r1c2: 2` / `r1c5: 1 5 9` / `r9c9: 1 3`）、无候选提示「全标候选」、标注摘要+状态 JSON 字段、自定义题、重标注 → 省略状态 JSON（完整 JSON 仍在剪贴板）、54 格候选 → `trim-candidates`（`仅列前 N 格` + 省略计数 + 剪贴板保留全部候选）与 `minimal`、`maxUrl` 极小 → 最小正文；所有阶段 `body` 与 URL 参数逐字一致。
- **本地 CDP 实测**（`web/dist`，1024×768/768×1024/390×844，触摸模拟）：
  - 首版（PR #15）：顶栏高度 Before=After（44/44/94），390 四个可见按钮 66×44 一行、768 四个按钮 + 关卡触发一行、1024 五个按钮一行；填 `r1c1=6,r1c2=1,r1c3=2` + 候选 `r1c5:1,2` + 撤销 → 点「发 Issue」→ URL **4810 字符**；`window.open=()=>null` → 回退弹窗 + Esc；`?issueRepo=alice/my-fork` 生效。
  - 本版（发记录/发状态）：Before（main `31e3cb7`，单「发 Issue」）vs After——顶栏高度 44/44/94 不变、页高 768/1238/1054 不变；1024 六个按钮（发记录 Issue 99 + 发状态 Issue 99，一行）、768 五个按钮 + 关卡触发 223（一行）、390 五个可见按钮 52×44 一行（随机/导出/发记录/发状态/导入），无横向溢出；填 3 格 + 5 格候选（`r1c5:1,2`、`r2c1:3,7`、`r3c2:4,9`、`r5c5:2,5,8`、`r9c9:1`，撤销掉 `r9c9:6`）→ 点「发状态 Issue」→ URL **4007 字符**（title `题目状态（求分析/提示）：Nx25 宗师 ③ · 27/81 · 2026-12-26`、labels `题目状态`、含 `**想请教**`、5 行候选、无时间轴、状态 JSON 格式 `web-issue-state@1`）；点「发记录 Issue」→ title `做题记录：…`、labels `做题记录`、含时间轴；`window.open=()=>null` 点发状态 → 回退弹窗 chips `类型 题目状态 / 题号 Nx25 / 进行中 · 27/81 / 候选 5 格 / 含状态 JSON / 链接 4007 字符`、链接存在、Esc 关闭；无 console errors。
- **首版线上（发记录）**：2026-12-26 16:00 合并 `445b0e9`（PR #15）→ 首次 Deploy run `51918596393` 在 `npm test` 失败（`issue.test` 硬编码本地 15:55，CI 为 UTC；修复 `3c11c76` 改为对比本地 getter/真实偏移，TZ=UTC/Asia/Shanghai/America/Los_Angeles 均过）→ 重跑 run `51918698411` **success**（gh-pages `c12e973c`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 实测（cache-busted）：1024/768/390 顶栏 44/44/94、可见按钮 5/4/4 个（390 短标签 `随机/导出/发 Issue/导入` 66×44 一行），无横向溢出、页高 768/1238/1054 与 Before 一致；填 `r1c1=6,r1c2=1,r1c3=2` + 候选 `r1c5:1,2` + 撤销 → 点「发 Issue」→ 打开 `https://github.com/penglingwei/sudoku-board-dsh/issues/new?...` **4860 字符**（title `做题记录：Nx25 宗师 ③ · 27/81 · 2026-12-26`、labels `做题记录`、6 步、含回放 JSON、页面行=线上 URL）；`window.open=()=>null` → 回退弹窗（chips 正确、链接存在）、Esc 关闭；无 console errors。线上生成 URL 无登录 GET → **302 到登录页**（URL 被 GitHub 接受，非 500/414）。用**同一份线上正文**经 `gh` 以 `penglingwei` 建真实 issue **#16** → 截图 `artifacts/issue/issue-rendered-on-github.png`（表格/盘面代码块/时间轴/回放 `<details>`/标签「做题记录」渲染正常，`issue-body-live.md` 为原文）→ 验证后已删除（`gh issue view 16` → 不存在）。真实登录态下点 Submit 未自动化（需用户 GitHub 会话）。
- **线上（发状态）**：2026-12-26 17:34 合并 `6d9162e`（PR #17）→ Deploy run `51928910444` **success**（gh-pages `c38c2af2`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 实测（cache-busted；GitHub Pages CDN 传播：部署后首轮探针仍拿到旧 `app.js`，约 1 分钟后新 `app.js` 生效，已重测）：1024/768/390 顶栏 44/44/94、可见按钮 6/5/5 个（发记录 Issue 99 / 发状态 Issue 99；390 短标签 52×44 一行），无横向溢出；768 页高 1238、390 全新页高 1054（与 Before 一致；带 13 步草稿时 1103 是历史条换行）；填 3 格 + 5 格候选 + 撤销 → 点「发状态 Issue」→ URL **4057 字符**（title `题目状态（求分析/提示）：Nx25 宗师 ③ · 27/81 · 2026-12-26`、labels `题目状态`、含 `**想请教**`、5 行候选、无时间轴、状态 JSON `web-issue-state@1`、页面行=线上 URL）；点「发记录 Issue」→ title `做题记录：…`、labels `做题记录`、含时间轴（2498 字符）；`window.open=()=>null` 点发状态 → 回退弹窗 chips `类型 题目状态 / 题号 Nx25 / 进行中 · 27/81 / 候选 5 格 / 含状态 JSON / 链接 4057 字符`、链接存在、Esc 关闭；无 console errors。线上生成 URL 无登录 GET → **302 到登录页**（被 GitHub 接受）。用同一份线上状态正文经 `gh` 以 `penglingwei` 建真实 issue **#18** → 截图 `artifacts/issue/state-issue-rendered-on-github.png`（表格/想请教/盘面/候选/状态 JSON/标签「题目状态」渲染正常，`state-issue-body-live.md` 为原文）→ 验证后已删除（`gh issue view 18` → 不存在）。真实登录态下点 Submit 未自动化（需用户 GitHub 会话）。
- **Before/After 证据**（`artifacts/issue/`）：
  - 首版：`header-before-after.png`（无「发 Issue」→ 单「发 Issue」）、`before-*.png`/`after-*.png`、`after-issue-fallback-1024x768.png`、`issue-rendered-on-github.png`（真实 issue 渲染，验证后已删除）、`issue-body-live.md`、`live-after-*.png`、`live-fallback-1024x768.png`。
  - 本版（发记录/发状态）：`state-header-before-after.png`（1024/768/390 顶栏 Before=单「发 Issue」（main `31e3cb7`） vs After=「发记录 Issue」+「发状态 Issue」）、`state-before-*.png` / `state-after-*.png`（整页）、`state-after-fallback-1024x768.png`（发状态被拦截回退弹窗 + 已填 3 格/5 格候选背景）、`state-issue-rendered-on-github.png`（线上生成的状态 issue 在真实 GitHub 渲染，验证后已删除）、`state-issue-body-live.md`、`live-state-after-*.png`、`live-state-fallback-1024x768.png`。

### 已知限制 / 注意

- **不是零点击**：最后一步「Submit new issue」必须在 GitHub 页面由用户点击（静态页无法代提交）；这是 GitHub Pages 的边界，不是偷懒。若以后接受一个小后端（Cloudflare Worker + GitHub App/OAuth）或用户自备 fine-grained PAT（`issues:write`，存 localStorage），可做真正一键直建；本次未引入（避免 token/secret 托管）。
- **登录态**：需要浏览器已登录 GitHub 且对目标仓库有写权限；从主屏独立窗口（standalone）打开时跳转 GitHub 可能未带 Safari 登录态——建议在 Safari 标签页打开本页再发（或先在 Safari 登录 GitHub）。未在真实登录态下自动化点 Submit（需用户会话）；已验证 URL 参数/长度、未登录重定向、同正文真实 issue 的渲染。
- **内容在 URL 里**：点击时才跳 GitHub，内容只随 URL 发给 GitHub（无后端、无统计）；记录长时正文会精简（见降级），完整数据用剪贴板回放 JSON 或「导出盘面」。
- **无后端 → 无法编辑/更新已有 issue**：每次发都是新 issue；重复点击会产生多条记录。
- 回放 JSON / 状态 JSON 是精简格式（`web-issue@1` / `web-issue-state@1`），不是完整 DSH snapshot；DSH 侧要完整 snapshot 请用「导出盘面」。
- 题目状态 issue 的「想请教」是默认一句（优先简单技巧/漏看的技巧、不要直接给完整答案）；可在 GitHub 提交前改成具体问题（如「卡在哪一步」「想练什么技巧」）。

## 内置 30 题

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
| 11 | Nx36 | 奇趣 | 经典 9×9 · 奇趣练习 ① | 24 |
| 12 | Nx37 | 奇趣 | 经典 9×9 · 奇趣练习 ② | 24 |
| 13 | Nx38 | 奇趣 | 经典 9×9 · 奇趣练习 ③ | 23 |
| 14 | Nx39 | 奇趣 | 经典 9×9 · 奇趣练习 ④ | 24 |
| 15 | Nx40 | 奇趣 | 经典 9×9 · 奇趣练习 ⑤ | 24 |
| 16 | Nx41 | 奇趣 | 经典 9×9 · 奇趣练习 ⑥ | 24 |
| 17 | Nx42 | 奇趣 | 经典 9×9 · 奇趣练习 ⑦ | 24 |
| 18 | Nx43 | 奇趣 | 经典 9×9 · 奇趣练习 ⑧ | 23 |
| 19 | Nx44 | 奇趣 | 经典 9×9 · 奇趣练习 ⑨ | 22 |
| 20 | Nx45 | 奇趣 | 经典 9×9 · 奇趣练习 ⑩ | 24 |
| 21 | Nx46 | 硬核 | 经典 9×9 · 硬核练习 ① | 24 |
| 22 | Nx47 | 硬核 | 经典 9×9 · 硬核练习 ② | 23 |
| 23 | Nx48 | 硬核 | 经典 9×9 · 硬核练习 ③ | 24 |
| 24 | Nx49 | 硬核 | 经典 9×9 · 硬核练习 ④ | 24 |
| 25 | Nx50 | 硬核 | 经典 9×9 · 硬核练习 ⑤ | 24 |
| 26 | Nx51 | 硬核 | 经典 9×9 · 硬核练习 ⑥ | 24 |
| 27 | Nx52 | 硬核 | 经典 9×9 · 硬核练习 ⑦ | 24 |
| 28 | Nx53 | 硬核 | 经典 9×9 · 硬核练习 ⑧ | 24 |
| 29 | Nx54 | 硬核 | 经典 9×9 · 硬核练习 ⑨ | 24 |
| 30 | Nx55 | 硬核 | 经典 9×9 · 硬核练习 ⑩ | 24 |

**奇趣 10 题（Nx36–Nx45）看点（后台视角，勿提前剧透给玩家）**：① 全明星·无链（X翼/带鳍剑鱼/W翼/基础染色/Y翼/带鳍X翼/摩天楼七招各一次、0 区块排除、0 XY链）；② 双色链三连（基础染色 + X链 + XY链 + XYZ/W/X/Y 翼）；③ X链＋鱼翼（X链/X翼/带鳍X翼/Y翼/XYZ翼、无 XY链）；④ 剑鱼八步全明星（双线风筝/Y翼/XYZ翼/W翼/剑鱼/带鳍X翼/基础染色：8 步 7 类硬技巧全不重复、0 XY 链）；⑤ 带鳍双鱼·零锁零链（带鳍X翼/带鳍剑鱼/XYZ翼/双线风筝/Y翼）；⑥ 唯一矩形 II（双线风筝/W翼/UR2/显性数对/XYZ翼/摩天楼/带鳍X翼：8 步 6 类硬技巧、0 XY 链）；⑦ BUG+1 收尾（摩天楼/X链/带鳍剑鱼/Y翼/W翼/BUG+1、开局自动1 仅填 8 格）；⑧ 四数组（显性三数组→显性四数组 + 风筝×2/带鳍X翼/XYZ翼/XY链）；⑨ 22 给定·翼与鱼无XY（全库最少给定；摩天楼/风筝/Y翼×2/W翼/带鳍X翼/X翼：8 步 7 硬、6 类、0 XY 链）；⑩ 带鳍水母 Boss（10 步硬招、8 类硬技巧、14 步非单步，含四阶鱼带鳍水母）。详细路径与 `why` 见 `puzzles/README.md` / `puzzles/classic-bank.json`。

**硬核 10 题（Nx46–Nx55）看点（后台视角，勿提前剧透给玩家）**：验收口径 = 默认「全标 + 双值 + 自动1」实际开局后 `K = 给定 + 自动1` 仍 ≤31（自动1 只填 1–7 格、留 50–56 格），随后规范路径 8–15 步硬技巧、6–9 类、0 步基础染色、≤4 条 XY链、无强制链/试数；10 题主看家技巧各不相同（剑鱼 / X链 / XYZ翼 / 带鳍剑鱼 / W翼 / 摩天楼 / X翼 / 第一类唯一矩形 / 带鳍X翼 / XY链）。① Nx46 九类硬招·十二步（K=29，自动1 填 5；XYZ翼/XY链/双线风筝/W翼/带鳍X翼/摩天楼/双线风筝/W翼/X链/Y翼/剑鱼/XY链，9 类各 ≤2、0 染色）；② Nx47 23 给定·十步无 XY（K=29，自动1 填 6；Y翼/摩天楼/双线风筝/XYZ翼/X链/剑鱼/W翼×2/XYZ翼/摩天楼，0 XY链）；③ Nx48 最冷开局（K=25，自动1 **只填 1 格**、留 56 格；XYZ翼/W翼/Y翼/X链/XY链/W翼/带鳍X翼/Y翼，9 硬 6 类）；④ Nx49 自动1 只填 2 格·UR1+带鳍剑鱼（K=26；摩天楼/带鳍X翼/带鳍剑鱼/第一类唯一矩形 UR1/W翼 + 4 条 XY链，10 硬 7 类）；⑤ Nx50 29 已知·十步七类（双线风筝/带鳍X翼/XY链/X翼×2/W翼×3/Y翼/XYZ翼，仅 2 步区块排除）；⑥ Nx51 31 已知·十步七类（摩天楼/双线风筝/Y翼×3/XYZ翼/W翼/带鳍X翼/XY链，仅 2 步区块排除）；⑦ Nx52 28 已知·X翼+带鳍X翼+X链（X翼/带鳍X翼×2/X链/双线风筝×2/XY链/Y翼，8 硬 6 类）；⑧ Nx53 零 XY·仅 1 步区块排除（Y翼×3/XYZ翼/X链/UR1/双线风筝/X翼，8 硬 6 类 0 XY链）；⑨ Nx54 十二步八类·长线（双线风筝×3/XYZ翼×2/带鳍X翼/X链/摩天楼/W翼/X翼/2 条 XY链，19 步）；⑩ Nx55 Boss·15 步硬招·25 步长跑（双线风筝×3/Y翼×2/XYZ翼/W翼/带鳍X翼/X链×2/X翼/4 条 XY链，8 类 0 染色）。

题面来源：`puzzles/classic-bank.json`；`web/src/puzzles.js` 由 `node web/scripts/gen-puzzles.mjs`（或 `npm run gen:puzzles`）生成，**不包含** `solution` / `path` / `focus` / `tags` / `hook` / `why`（`test/puzzles.test.mjs` 与 `node puzzles/build-jiqi.mjs --verify` / `node puzzles/build-hard.mjs --verify --all` 守住白名单字段）。  
注意：仓库已按用户要求于 2026-12-24 改为公开仓库，`puzzles/classic-bank.json` 仍含答案/路径；网页包不读取它，仅构建时生成题面。若后续不想公开答案，可再把题库加密/移出主分支。

## 开发 / 构建

```bash
cd web
npm install
npm test                    # 导入解析器单测（81 位 / 9 行网格 / SCv7_32_ 压缩文本 / 错误路径）
npm run build               # 生成 web/dist/{index.html,app.js,styles.css,site.webmanifest,icons/,.nojekyll}
python3 -m http.server 8877 -d web/dist   # 本地预览 http://127.0.0.1:8877/
```

- **改编辑器行为**：改 `dsh/plugins/sudoku-board/src/*.js` 后先在其目录 `npm run build:client`（`node scripts/build-client.mjs`）生成 `client.js`，再 `cd web && npm run build`；`web/build.mjs` 直接打包 `../../dsh/plugins/sudoku-board/client.js`。
- 页面外壳在 `web/src/app.js`（选题、导入弹窗、全局粘贴、草稿 scope）；导入解析在 `web/src/import.js`；样式在 `web/styles.css`；`web/src/puzzles.js` 由 `web/scripts/gen-puzzles.mjs` 生成。
- `web/build.mjs` 产出静态文件（`index.html` + `app.js` + `styles.css` + `site.webmanifest` + `icons/`）+ `.nojekyll`，并自检图标/manifest 随构建存在；产物不提交到 `main`（`.gitignore` 忽略 `web/dist/`、`web/node_modules/`）。图标源/导出在 `web/icons/`（重生成：`node web/scripts/render-icons.mjs`）。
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
- 内置 30 题答案/逐步提示不显示在网页里；本页没有 `分析/提示` tag 按钮（那是 DSH 聊天侧的能力）。
- 奇趣 10 题是「技巧看点精选」而不是新难度档：难度点同炼狱显示 5 点，但其中几道（③⑤）体感约宗师–地狱；选关可按「奇趣」筛选一次看完 10 道，建议从 ① 全明星开始（0 区块排除、0 XY链），④ 剑鱼八步全明星 / ⑨ 22 给定最特别，⑩ 带鳍水母压轴（14 步）。
- 硬核 10 题按用户默认「全标 + 双值 + 自动1」开局验收：自动落子后已知数 25–31（留 50–56 格），8–15 步硬技巧、0 步基础染色；难度点显示 **6 点**（品红）以区别于 5 点的奇趣/炼狱；其中 ⑩ Nx55 是 15 硬招/25 步 Boss，③ Nx48 自动1 只填 1 格（25 已知）最冷开局；它是「默认流程下真会卡住」的硬核批，不是新机制。
- 未做 SVG 导出/分享链接/自定义题目命名；如需要可另加。
- 关卡选择器当前为「按难度筛选 + 做过筛选 + 自动多列网格 + 弹窗内滚动」；题目规模继续增大（如 50+）时可再加搜索框/收藏/最近练习；自定义题目前只有 1 个槽位（再次导入会覆盖）。
- 「做过」标注按当前本地进度（`edited`）计算：重做回到题目最初或撤销回初始态会移除标注；没有手动清除全部标注的入口（清 `localStorage['sudoku-board-web:progress:v1']` 即可）。
