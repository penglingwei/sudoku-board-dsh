> 归档：图案工具（链/候选色/双值/双色/ALS/选区）视觉可读性调研（2026-12-27，subagent 调研报告；原始证据 `artifacts/annotation-visual/`）。
> 配套规范：[annotation-visual-spec.md](annotation-visual-spec.md)；静态 lint：`web/test/annotation-spec.test.mjs`（`npm run lint:annotations`）。

# 数独「图案工具」视觉系统：审计 · 改进方案 · Lint 规范 · 方法论（调研报告）

> 2026-12-27 · 只读调研（未改仓库任何文件；全部截图/数据/模拟 after 均在 `/tmp/sudoku-work2/pattern-research/`）
> 审计构建：`web/dist` 2026-12-27 09:47 本地构建（viewBox 578×578、板框 10..568）。仓库 clone 在 10:03–10:04 出现他人未提交改动（`client.js`、`tool-loop-check.mjs`，非本调研）；行号按审计时读到的版本，可能已漂移；结论以 `shots/`、`metrics.json`、`probe3.json` 为准。
> 对象：GitHub Pages 网页版 `web/`（`/tmp/sudoku-board-dsh/web/dist`，2026-12-27 09:47 本地构建）+ 共用同一 `client.js` 的 DSH 聊天卡片 / 右侧栏 `BoardCard`。
> 起因（产品原话）：「顺便就是整个那个图案工具啊，比如链呐什么的，它有什么改进的地方，你也研究一下。就说从视觉上看，给人更方便的看的感觉，同时也不要遮住太多东西最后主要是形成一种规范，比如说lint啊什么的，同时重要的是要整理出一个方法论规范」。
> 本文三件事：① 用真实浏览器 + 真实鼠标事件审计现有标注层的可读性/遮挡/对比/色弱/移动端，并给出带数据的改进方案（P0/P1/P2）；② 把「好读、不遮」变成可执行的不变量与 lint（静态对比/CVD + 真实页面 DOM 几何/层序 + 可选像素）；③ 给出一份可直接落成 `docs/annotation-visual-spec.md` 的方法论规范全文草稿。
> 证据：`shots/`（35 张真机截图：25 张审计/单层/前后对照 + 10 张 before/after DOM mock）、`metrics.json`、`probe3.json`、`contrast.json`、`calc.mjs`；复现脚本 `capture.mjs` / `probe2.mjs` / `probe3.mjs` / `probe4.mjs` / `mock.mjs` / `contrast.mjs`（均只读仓库、自启临时静态服务 + headless Chrome + 真实 `Input.dispatchMouseEvent`）。

---

## 0. TL;DR

**最刺眼的 6 件事（全部有实测数字，非观感）：**

1. **候选色 / 双值 / 双色的小方框太大，几乎填满候选槽**：`box = 19.17` 单位 / 槽 `20.67` 单位 = **92.7%**，相邻方框间隙仅 **1.5 单位 = 2.1px（桌面）/ 0.9px（手机）**；一格 9 个候选全上色时覆盖 **86% 格子面积**（7 个也占 67%）。着色底、高亮底、格线被整体盖住，密集中像「彩色马赛克」。见 `shots/20,21,22`。
2. **链的假遮罩把线切碎，端点圆点 100% 不可见**：`[data-sb-link-dot]` 16/16 全部落在假遮罩/数字/自身字形下面（0 个可见）。同格相邻弱链（如 `1↔2`）被遮罩吃掉 **77.4%**，整条链只剩 **1 段 7 单位**（≈ 1 个短划）可见；同格 `1↔3` 仅 31.4%（2 段×8）；强链双值弧 71%、跨格弱链 73% 可见。见 `shots/06,07`、`probe3.json`、`mock 32/36`。终点圆点是死 DOM，弱链在同格密集格里「点了像没反应」。
3. **深色模式 ALS X/Y 徽标白字压亮琥珀底 = 1.67:1**（`#fff` on `#fbbf24`，8.8 单位 ≈ 12px 桌面 / 5.2px 手机）；同页 Z 红环、目标红框/删除线都清楚，唯独 X/Y 最关键的「受限公共候选」标记不可读。浅色下 `#b45309` 白字 5.02:1 正常。见 `shots/14`（before）vs `36`（after mock）。
4. **双值白框在两个主题下都失真**：浅色 `#fff` 白框放白格上 **填充对比 1.0:1**，只靠 1.1 单位边框（合成对比 **2.6:1**，<3:1），在未着色白格上几乎看不见；深色则纯白 `#fff` 对 `#121922` **17.7:1**，一格格亮白砖非常刺眼（还像输入框/选中块）。见 `shots/21`（浅色几乎隐形）vs `22`（深色刺眼）。
5. **弱链 / 强链在「着色、高亮、选区」底上对比度不足**：浅色弱链橙 `#c7771b` 对白 3.45:1 尚可，但压在高亮底 2.75、选区底 2.8、选区活动底 2.32，压在各种着色底 **1.46–2.53**（红/紫 1.5）；强链蓝 `#0b4fbd` 压在红/紫/品红/蓝/绿/橙着色底 **3.11–4.22**（非文本 3:1 边缘）；深色下强链压黄/青柠着色 2.81/2.87、弱链压黄 3.39。**目前没有任何底色隔离（halo）**。
6. **移动端整块标注被固定 viewBox 等比缩到 0.602×**：弱链线宽 **1.38px**、强链 **1.93px**、端点圆点直径 4.1px、X/Y 徽标文字 **4.2×6px**、`组N` 徽标 8.7×6px、目标删除线 1.56px、候选字 6.3×11px。桌面（1.398×）好看的设计在 390 宽几乎不可读；X/Y 与 组N 基本是色点。见 `probe2.log` ANN 段、`shots/16,18`。

**其余重要发现**：选区与高亮共用同一蓝色系且透明度几乎一样（`.13` vs `.14`），非主选格只靠描边区分；选区填充画在最顶层（idx 693）盖住候选方框/双色网/ALS（选区活动底上双色 A 白字对比 9.42→5.36，仍过 4.5 但方框色相被改）；`着色` 底上候选字对比不足（浅色红/紫 3.52/3.46，深色黄/青柠 3.28/3.35）；同格链弧线**不检查板内边界**（顶行 `r1c4:1↔2` 弧顶 y=11 压到板框 y=10 上、被板框盖掉；更靠边的弧会画到板框外）；候选色是纯色相编码（黄 vs 青柠 protan ΔE 11.4；蓝 vs 紫 deutan 21.6）；密集共存时没有「聚焦当前层/净盘」，ALS 图例桌面 191px、手机 150px；X/Y 徽标在密格可能压到相邻候选。

**Top 3 改进（建议按此顺序做）：**
1. **让方框呼吸 + 双值/深色徽标 token 修正**（P0，改动小、收益最大）：`box = max(12, min(slotW − 3.2, 22))`（槽 92.7%→84.2%，间隙 1.5→3.2 单位 = 4.5px 桌面/1.9px 手机）；白框：浅色边框 `rgba(22,34,54,.56)`（3.87:1）+ 深色 `#e9eef5` 填充（15.2:1，不再纯白刺眼）；深色 X/Y 徽标改深墨 `#16202c`（9.85:1）；着色底上候选字改用主字色（浅色 min 6.98、深色 min 4.86）；目标/dark 细节见 §5。**mock 对比：`shots/30/31`（before）vs `32/33`（after），深色 `34/35` vs `36/37`。**
2. **链的绘制模型升级：板边起止 + 可见端点帽 + 板底 halo + 弧线边界/避让**（P0/P1）：线从「候选盘边」而非「候选中心」起止（端点处不再有假遮罩吃线），端点圆点画在盘边（半径 3.2–3.6），每条链下垫一条 `boardBg` halo（强 6.0/弱 5.6）→ 着色/高亮/选区底上恢复 5.08:1（弱链浅色改 `#a85a0f`）；同格短弧加大外凸或改「盘边→盘边」短弧；基础弧也过 `linkArcInside` 并沿板内走向重路由。效果见 mock `32/36`：同格 `1↔2` 从 1 段 7 单位 → 可见盘边→盘边短弧 + 两端点帽；长弱链在着色/高亮底上不再消失。
3. **「专注当前层」+ 标注最小尺寸护栏**（P1）：给每层包 `<g data-sb-layer>`，切到 链/候选色/双色/ALS 时其余标注层自动降到 ~0.38 不透明度（或提供「专注/净盘」开关，持久化偏好），让正在用的层先被看见；同时用 `vector-effect="non-scaling-stroke"`（线宽恒定 2.6–3.6px）+ 小屏 `annScale≈1.35` 放大徽标/环/删除线，保证 390 宽下 link ≥2px、徽标字高 ≥8px、目标字 ≥10px。见 `shots/12,15`（无聚焦）与 `32/36`（聚焦+缩放后观感）。

**Top lint（详见 §6，建议分两层落地）：**
- **纯函数静态测试**（`web/test/annotation-spec.test.mjs`，<100ms，无浏览器）：token 对比表（所有 fg/bg ≥ 阈值，浅/深两套）；系统语义对（强/弱链、双色 A/B、ALS A/B/C、Z/目标、组 teal/蓝/橙）色弱模拟 ΔE + 「必须声明非颜色冗余通道」；笔画/圆角阶梯；候选色用户对仅 warn。**当前会红**：weak-on-fills 1.46、black-on-amber 1.67、白框浅色边框 2.6、候选字在着色素底 3.28、target-on-tint 4.35。
- **真实页面几何/层序 lint**（`web/scripts/annotation-lint.mjs`，复用 tool-loop-check 的 CDP 驱动；或作为 tool-loop-check 新增一条 `visual` loop，避免多起一次 Chrome）：固定夹具（Nx34 + 全标 + 双值 + 双色×2 + 候选色 9 色 + 同格/跨格/分组链 + ALS + 高亮 + 多选）上断言：层序（Z-01）、方框间隙/覆盖率（OCC-01）、链可见率/分段（OCC-02：同格弱链 ≥0.6，当前 0.226 红）、端点标记不被遮（OCC-03，当前 0/16 红）、弧线避让/板内（OCC-04，当前 8.7 与 y=11 红）、移动端渲染下限（MOB-01：390 宽 link ≥2px、徽标字 ≥8px，当前 1.38/6 红）。建议先落「几何+层序」部分并配**反向验证/ratchet**（把当前已知红项列成基线、只许减），或与 P0 修复同 PR 一起转绿。

**下一两 PR 切分**：PR-A（约 1 天）：方框尺寸 + 双值/深色徽标/着色候选字/选区层序/弱链色 + 静态 spec 测试 + 浏览器 lint 的 OCC-01/LAY/CON/MOB 基础断言（可带 ratchet）。PR-B（约 1–1.5 天）：链重绘（板边起止、端点帽、halo、弧线边界与避让、短弧）+ 移动端标注缩放（non-scaling-stroke + annScale）+ `data-sb-layer` 包组与聚焦/净盘 + 完整 lint + 文档 `docs/annotation-visual-spec.md` + `artifacts/annotation-visual/`。长期：色弱次级编码（候选色图案/双轨）、ALS 图例折叠、像素级 CI（可选）、DSH 侧栏 300px 宽专测、标注透明度/N 档密度偏好。

---

## 1. 范围、对象与局限

**做**：
- 审计全部「图案/标注」层：链（强/弱/分组/起点环/隐藏）、候选色（9 色 + 白）、双值白框、双色网（4 对预设/多网/隐藏）、ALS notation（A/B/C 水印+框、X/Y 金环+徽标、Z 红环、目标红框+删除线+ghost、图例）、着色 fills、高亮（数字/XY/环）、选区/多选/peer 底、矛盾红框、假设徽标（旧层，只做层序核对）。
- 浅色/深色；桌面 1280×900 与手机 390×844；密集共存态；单层态。
- 可执行规范：不变量、lint 分层、阈值、工作量、误报、CI 接线、反向验证。
- 方法论规范全文草稿（§7）。

**不做 / 未覆盖（如实声明）**：
- 未改仓库；after 效果全部是**页面内 DOM 模拟**（`mock.mjs` 仅改 SVG 属性/插入元素，不落盘、不改源码），用于证明改进方向与视觉效果，不是最终实现；after 的数值（如新间隙）由规格计算，非实测新构建。
- 未测真机 iPad/Android/ Safari/DSH 侧栏实际宽度（侧栏更窄，问题比 390 更严重；同一 `client.js`，同一套几何，建议加一条 320–360 宽视口用例）。
- 未做像素级截图对比（§6 只给出可选像素层设计；本文结论来自 DOM 几何 + SVG 属性 + 真实截图人工核对 + WCAG/CVD 计算）。
- 未测大规模性能回归；只从代码路径指出「链路由 `linkFindArc` 在密集盘 O(L×O×D×采样点)」与「链+候选色+双色+ALS 同开时每帧重建」的风险点（§7.10），未做 frame time 剖析。
- 未覆盖 chaos（MaEw）盘面的区域/边界标注（`boundary`、`region fills`）与 9 色着色——它们沿用同一套填写/着色/链/候选色渲染，结论大体适用，但本轮密集夹具用经典 Nx34（含 ALS XY-Wing）。
- 色弱模拟用 Machado 2009 矩阵（severity 1.0）与 ΔE76，是工程近似，不是临床评估；阈值（≥20）是经验值，需与真实用户/可访问性评审校准。

---

## 2. 实测方法（可复现）

- **构建/服务**：`/tmp/sudoku-board-dsh/web/dist`（构建于 09:47，未改源码；`web/scripts/tool-loop-check.mjs` 的驱动代码复制为 `driver.mjs`，只把 `DIST` 指到该目录；`python3 -m http.server` 等价静态服务由 `startStaticServer()` 内嵌在脚本里，随机端口，不占 8801/8802/9333）。
- **浏览器**：`/Users/penglingwei/.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell`，headless + CDP：`Emulation.setDeviceMetricsOverride`（1280×900 / 390×844）、`Emulation.setEmulatedMedia('prefers-color-scheme')` 切深色、`Input.dispatchMouseEvent` 真实鼠标点击/修饰键（Ctrl=2）。截图 `Page.captureScreenshot`（手机整页加 `captureBeyondViewport:true`）。
- **夹具**（全部真实点击，非注入状态）：
  1. `Nx34`（地狱练习⑤，23 给定，全标后含 ALS XY-Wing：A=`r3c4{18}`、B=`r2c2{89}`、C=`r2c5{19}`、X=1、Y=9、Z=8、目标=`r3c2:8 / r3c3:8`）。
  2. 密集态 `capture.mjs`：Nx34 → 候选→全标（232 候选）→ 双值 ON（白框自动跟随）→ 双色：夜航蓝/亮黄 起点 `r2c1` 方向 + 深松绿/亮粉 起点 `r2c2` 方向（共 10 个 net 方框）→ 候选色：蓝/红/绿/青柠/紫/橙/黄 6 个（加 net 共 11 个 boxed 候选）→ 链 4 条（同格弱链 5↔1、同格强链双值 1↔9、跨格弱链 `r1c3:1→r1c9:1`、分组强链 `组2@r1c2+r1c7:3 → r1c9:3`）→ ALS 生成 → 高亮 5 → Ctrl+点 `r1c9`、`r3c5` 多选。
  3. 单层态：`bilocal-only`、`two-only`、`candcolor-two`、`links-all`、`als`（在密集态上逐层加，另有 `02/03/04/06/09` 单层图）、`fills+highlight`（默认题 Nx25：r1c1 黄/r1c2 橙/r1c3 蓝着色 + 高亮 5 + 全标 + 9 色候选 + 双值，`19/20/21/22/23`）。
  4. 深色：同一状态（localStorage 草稿保留）切 `prefers-color-scheme: dark` 重载；手机：390×844 重载。
- **测量定义**（脚本在页面里跑，单位说明）：
  - SVG `viewBox = 0 0 578 578`；板框 `rect x=10,y=10,w=558,h=558`；`CELL=62`、`slotW=62/3=20.67` 为**用户单位**。桌面 1280×900 棋盘渲染 808×808 → **1.398 px/单位**；手机 390×844 棋盘 348×348 → **0.602 px/单位**。本文凡「单位」= viewBox 用户单位；「px」= 屏幕 CSS 像素（按所在视口）。
  - 候选槽/方框：`[data-sb-candidate-hit]` 的 `getBBox()` 宽 = slotW；`[data-sb-cand-box]` `getBBox()` 宽 = boxSize；间隙 = slotW − boxSize；覆盖率 = n×boxSize² / 62²。
  - 链遮挡（`probe3.mjs`）：对每条 `[data-sb-link]` 用 `getPointAtLength` 每 1 单位采样，判断采样点是否落在任一 `[data-sb-cand-mask]` / `[data-sb-value]` / `[data-sb-candidate]` 的 `getBBox()` 内（**统一用 `getBBox()`，都是用户单位**；第一次用 `getBoundingClientRect` 与 `getPointAtLength` 混用是错的，已弃用，见 `probe3.json` 为准）；统计 `hiddenMaskFrac`、`hiddenValFrac`、`visibleFrac`（既不在 mask 也不在 value 内）、可见段数 `visibleRuns` 与各段长度、到非端点候选中心的最小距离。
  - 层序：取 overlay `<g>` 的直接子节点数组，记录关键选择器首次出现的下标（后者压前者）。
  - 对比度：WCAG 2.x 相对亮度公式；半透明色先按 alpha 合成为实色；阈值：正文/小字 ≥4.5、大字/粗体 ≥3.0、非文本图形（线/框/环/边）≥3.0；另做 Machado 2009 色弱模拟 + ΔE76。
- **局限**：见 §1。另：`capture.mjs` 的手机整页截图第一次未加 `captureBeyondViewport:true` 导致 844px 以下空白（已修正重拍，`15/17` 为修正后）；`metrics.json` 的 `links-all.visibleFrac` 来自旧（混用坐标）测法，**链遮挡一律引用 `probe3.json`**。

**证据文件**：截图 `shots/`（`00–23` 审计与单层；`24` 手机图例视口；`30–39` mock before/after）；`metrics.json`（层序/几何/ALS/图例/移动端）；`probe3.json`（链遮挡/端点/方框）；`probe2.log`（手机尺寸/图例/ANN）；`contrast.json`（对比/CVD）；`calc.mjs`（候选修复值）；`capture.log`。

---

## 3. 现状与既有守卫盘点

| 关注点 | 现状 | 缺口 |
|---|---|---|
| 语义/数据闭环 | `web/scripts/tool-loop-check.mjs` 19 条闭环（填数/候选/自动1/着色/高亮/链/候选色/双值/双色/ALS/多选/时间轴/重做/导出/导入/linkgroup/update/qa/picker；CI `deploy-web.yml` 在 build 后跑 `npm run check:tools`） | 只断言 DOM 存在/属性/导出/撤销/刷新；**没有任何视觉量**（尺寸、层序、遮挡、对比、可见率）。`dom()` 里有 `candBoxes`/`links`/`als` 字段但只查数量与 label |
| 插件 ui-check | `dsh/plugins/sudoku-board/ui-check/checks.mjs`（2816 行）：像素/矩形/DOM 断言，覆盖边框线宽、frame 尺寸、置顶浮层、移动端选项区高度、焦点等 | 对 `[data-sb-link]`/`[data-sb-cand-box]`/`[data-sb-bilocal-box]`/`[data-sb-two-net]`/`[data-sb-als-*]` 的**标注视觉零断言**（grep 0 命中）；只有边框/框/一般 rect 计数 |
| 静态对比/色弱 | 无 | 无 contrast 表、无 CVD ΔE、无白框/徽标/弱链 token 守卫；深色 X/Y 徽标 1.67:1 因此漏出 |
| 层序 | `renderBoardSvg` 末尾 `overlay=[...]` 是唯一事实来源，但无断言 | 任何数组重排（选区上移等）无测试能咬住；端点在遮罩下这类「序对了但被后层不透明盖住」也测不到 |
| 移动端 | `web/README.md` 有布局实测（棋盘 344、工具卡 191 等），tool-loop `qa` 有部分 | 无「标注渲染尺寸下限」；本轮当前构建手机工具卡实测 317px（y 488–805，tabs 4×2 大按钮；`probe2.log`），不是 README 记的 191px——README 已滞后于当前构建、ALS 态整页 1309px、图例 150px；无验证 |
| 文档/规范 | `docs/touch-stylus-interaction.md`、`docs/sudoku-coach-techniques.md`、`web/README.md`（标注语义描述很细） | 没有一份「标注视觉规范/方法论」；语义散落在 README 与代码注释里；「新增标注层」没有清单 |
| 截图证据 | `artifacts/<topic>/` 约定（touch-stylus、qa-fixes、export、update-notice…） | 无 `artifacts/annotation-visual/`；本轮截图在 `/tmp`，落 PR 时应归档 |

**结论**：语义闭环已很扎实（19 loops / 212 checks），视觉规范是**整块空白**；而本轮 12 个发现里 10 个是「语义正确但视觉失效」——正好是仓库「用户可见结果必须被断言」纪律要补的下一层。

---

## 4. 审计发现（按 用户影响 × 出现频率 排序）

> 每个发现：现象 → 实测 → 根因（`dsh/plugins/sudoku-board/client.js`，行号约值）→ 证据 → 影响。

### F1【P0】候选色/双值/双色方框几乎填满候选槽（92.7%），格内没有留白
- **实测**：`boxW=19.17`、`slotW=20.67`、`gap=1.5` 单位（`probe3.json.boxGeo`；桌面 26.79px 框、2.1px 间隙；手机 11.5px 框、0.9px 间隙）。9 个候选全着色 → 覆盖 62² 格子的 **86.3%**；7 个 → 67.1%。密集中着色填充、高亮 tint、格线只在框与框的 1.5 单位缝里露出。
- **根因**：`buildBoardCandidateBoxes`（~3912）与 `buildBoardCandidateMaskCell`（~3938）、`linkObstacles`（~4437）三处重复 `Math.max(13, Math.min(entry.slotW - 1.5, 22))`；`slotW = 62/3`，所以非紧格永远取 `slotW−1.5`，即 92.7%。紧格（framed，槽 14.67）取 13.17 = **89.8%**，更挤。
- **证据**：`shots/20-candcolor-9palette.png`、`21-candcolor-9palette-plus-bilocal.png`、`22-...-dark.png`、`12/14`；mock after `32/36`（缩到 17.4 后 5/6、1/2/3、1/2/3/5 等成独立色块，格子底色重新可见）。
- **影响**：密集盘第一观感「花/闷」的主要来源；双色 A 深底大块（#123F9E 等）整格近黑蓝；候选色块相邻时色块连成一片，分不清是「一格 9 候」还是「格子着色」；同时掩盖高亮 tint/着色（用户以为高亮/着色没生效）。

### F2【P0】双值白框：浅色几乎隐形、深色纯白刺眼（两主题都失真）
- **实测**：浅色 白框 `#fff` on 白格 fill：**1.0:1**（仅靠 1.1 单位边框 `rgba(22,34,54,.42)` 合成对比 **2.6:1**，<3:1 非文本阈值）；压在高亮底上 1.26:1。深色 `#fff` vs 格 `#121922` = **17.68:1**（页面最高对比元素，超过所有已填数字），边框 2.08:1。**数量**：Nx34+全标单独开双值即出现 **30 个白框**（`bilocal-only` 实测），不是边缘个例。
- **现象**：`shots/21`（浅色）——白格上的 `4/8/9/2/3` 只剩一圈极淡描边，和普通候选几乎无差；`shots/22`（深色）——满盘亮白小砖，抢走数字与高亮，观感像「输入框/选中格」。
- **根因**：`boardCandidateVisual`（~3883）`whiteColor ? '#ffffff' : ...`、`boxStroke` 固定 `rgba(22,34,54,.42)` / 深色 `rgba(15,21,29,.32)`；`candColors` 的 `white` 语义 =「白框」，但「白」未做主题 token 化。
- **证据**：`21` vs `22`；mock after `32`（浅色边框 .56 → 3.87:1，白格上可见）vs `36`（深色 `#e9eef5`，15.16:1，仍清楚但不再刺眼）。
- **影响**：双值自动跟随是高频默认（B 一键、用户默认流程），浅色用户看不出白框含义、深色用户被亮白块淹没。

### F3【P0】链的假遮罩把线切碎；端点圆点 100% 被遮（死 DOM）
- **实测**（`probe3.json`；单位=用户单位，桌面×1.398 / 手机×0.602）：

| 链 | 形状 | 长度 | 被遮罩隐藏 | 线可见 | 可见段 | 屏幕可见总长（桌面/手机） |
|---|---|---|---|---|---|---|
| 同格弱 `r8c9:1↔2`（相邻） | arc | 29.0 | **77.4%** | **22.6%** | 1 段×7 | 9.8px / 4.2px（≈1 个短划） |
| 同格弱 `r8c9:1↔3`（隔一个） | arc | 49.3 | **47.1%** | **31.4%** | 2 段×8 | 21.7px / 9.4px（2 个短划） |
| 同格弱 `r8c9:5↔8` | arc | 29.0 | **71.0%** | **29.0%** | 1 段×9 | 12.6px / 5.4px |
| 同格弱 `r8c9:7↔9` | arc | 49.3 | **47.1%** | **31.4%** | 2 段×8 | 21.7px / 9.4px |
| 同格弱 `r8c9:2↔7`（会避让） | arc | 47.1 | 42.9% | 53.1% | 1 段×26 | 36.4px / 15.7px |
| 同格强（双值 `r2c5:1↔9`） | arc | 64.5 | 27.3% | 71.2% | 1 段×47 | 65.7px / 28.4px |
| 跨格弱 `r1c3:1→r1c4:1` | line | 62.0 | 27.0% | 73.0% | 1 段×46 | 64.3px / 27.8px |
| 分组强 `组2@r1c2+r1c7:3 → r1c9:3` | arc | 331.7 | 3.3%（另值遮挡 23.1%） | 73.6% | 3 段 60/102/83 | 可见 244 单位 |

- **端点圆点**：`[data-sb-link-dot]` 共 16 个（8 条链×2）：**16/16 不可见**（`probe3.json`：15 个 underMask + 1 个 underValue；15 个同时 underGlyph；capture 旧测法同样 15 mask + 1 value）。根因：`linkLayer`（含线+圆点）在 overlay 中 idx 84–85，`cand-mask` idx 96 在其上；圆点 r=3.4、中心正是候选字中心，即使不被 mask 也会被 16 号字字形盖住。
- **根因**：`renderBoardSvg` 的 `maskOut` 画在 `linkParts.layer` 之后（overlay 顺序：… candBoxes → linkParts.layer → maskOut → placedDigits → candOut …）；同格弧 `useArc` 用 `bulge = clamp(16,24,len*0.9)`、只避开「非端点候选」且障碍半径 = plateHalf+3.2，但短弧大部分长度天然落在两端候选的假盘（16×16）内。
- **证据**：`shots/05-link-same-cell-dense.png`、`06-layer-links-all.png`、`07-links-masks-off-experiment.png`（把 mask `fill` 临时改 transparent 后，能看到被切掉的线段与藏在盘下的端点圆点——later 已还原）；mock after `32/36`（盘边端点圆点 + 板边起止）。
- **影响**：同格链是最常用入口（点两个候选）；在候选多的格里，用户点完只看到一两粒橙色小点甚至看不到线（尤其弱链 1.38px 手机 + 1 个短划）；端点圆点纯属无效 DOM/绘制开销。

### F4【P1】同格基础弧线不检查板内边界 / 避让余量不足
- **实测**：`r1c4:1↔2` 弧 `bbox y=11..20.3`，板框在 `y=10`（stroke 3 → 8.5..11.5）→ 弧顶 y=11 **压在板框描边里，被后画的 outline 盖掉**；若同格两个候选隔一个（弧顶再高 ~3 单位）会到 y≈8.3，**画到板框外的 10px 留白里**。代码上 `useArc` 的 base arc 只在 `linkArcHits(basePts, obstacles)` 命中时才走 `linkFindArc`；`linkArcInside(pts)` 只用于 `linkFindArc` 的候选弧，base 弧从不检查边界。
- **避让余量**：`1↔3` 弧到非端点候选 `r7c9:8` 中心最近 **8.7 单位**（该候选未着色时假盘半宽 8 → 仅 0.7 单位余量；障碍半径名义 11.2，采样命中后仍回退/base 弧通过）；描边半宽 1.15 → 边沿贴/入遮罩。
- **证据**：`probe4.mjs` 输出；代码 `renderBoardSvg` ~4535–4576。截图未单独放（该弧被板框盖住一半，`shots/06` 顶行看不出来——正是问题）。
- **影响**：顶/底行同格链时线被板框「吃掉」一截或跑到板外；密集中弧线擦过别的候选盘边被削。

### F5【P0/P1】弱链/强链压在高亮、选区、着色底上对比不足（无 halo）
- **实测对比**（`contrast.json.links`；阈值：非文本图形 3:1）：
  - 浅色弱链 `#c7771b`：白 3.45 ✓；高亮底 2.75 ✗；选区底 2.80 ✗；选区活动底 2.32 ✗；着色底：蓝 1.82、品红 1.76、绿 1.99、橙 1.99、黄 2.53、红 **1.49**、紫 **1.46**、灰 2.17、青柠 2.24（**全部 <3**）。
  - 浅色强链 `#0b4fbd`：白 7.32 ✓；高亮 5.83 ✓；选区活动 4.92 ✓；着色底：红 3.16、紫 3.11、品红 3.74、蓝 3.86、绿 4.21、橙 4.22（贴 3:1 线，视觉上「蓝压蓝」）。
  - 深色：白底=暗板 `#121922` 强 9.33 / 弱 11.25 ✓；着色底 强：黄 **2.81**、青柠 **2.87**、橙 3.07、绿 3.61；弱：黄 3.39、青柠 3.46、橙 3.70、绿 4.35。
- **根因**：`link` path 只有单一 stroke、`opacity .94`，无底垫；弱链 2.3 单位（手机 1.38px）虚线 `6 5`；`theme.linkWeak` 浅色 `#c7771b` 未针对填充底色。
- **证据**：`contrast.json`；`shots/19-fills-highlight5.png` 可对照（该图无链；mock `32/36` 加了 halo 后长弱链在高亮/着色底上仍连续可读）。
- **建议**：每条链下垫 `boardBg` halo（强 6.0 / 弱 5.6 单位、`stroke-linecap:round`、无虚线），弱链浅色改 `#a85a0f`（对白 5.08、高亮 4.05、选区活动 3.41；叠 halo 后对任何底以 halo 为底 → 5.08）；深色保持 `#ffc46b`（对 halo 11.67）。见 §5 P0-2 / P1-2。

### F6【P0】深色 ALS X/Y 徽标白字压亮琥珀底 1.67:1；浅色 5.02 正常
- **实测**：`contrast.json.als`：dark `#ffffff` on `#fbbf24` = **1.67:1**（8.8 单位字，桌面 12.3px / 手机 5.3px，bold 900；小字需 4.5）；同元素深墨 `#16202c` on `#fbbf24` = **9.85:1**。浅色 `#fff` on `#b45309` = 5.02 ✓。
- **证据**：`shots/14-dense-desktop-dark-board.png`（X/Y 黄底白字发虚）vs mock `36`（深墨 X/Y 清楚）。
- **根因**：`als:rctag` 文字固定 `fill:'#ffffff'`（~4728），badge `fill: rcColor`；`ALS_STYLE.rc = ['#b45309','#fbbf24']`。`group badge` 已做了明暗分色（`dark ? '#0b1f1c' : '#ffffff'`），X/Y 漏了。
- **影响**：X/Y 是 ALS XY-Wing 推理的核心（受限公共候选），深色用户几乎靠位置猜。

### F7【P1】移动端（390 宽，scale 0.602）标注尺寸全面低于可读下限
- **实测**（`probe2.log` ANN；渲染 CSS px）：
  - 候选字：6.3×11px（font 16 单位 → 9.6px）；目标红字 6.9×11；水印 14×23。
  - 链：弱 2.3 单位 → **1.38px**；强 3.2 → **1.93px**；端点圆点 r 3.4 → 直径 **4.1px**；弱虚线 `6 5` 单位 → 3.6/3.0px（几乎连成点）。
  - 徽标：X/Y 文字 **4.2×6px**，badge 7×7px；`组2` 文字 8.7×6px。
  - 目标删除线宽 2.6 单位 → 1.56px。
  - ALS 图例：手机 150px 高 / 2 行，位于工具卡（实测 317px，y 488–805）之下，整页 1309px；桌面 191px / 320 宽。
- **证据**：`shots/16-dense-mobile-light-board.png`、`18-...dark-board.png`、`15-dense-mobile-light-full.png`；对比桌面 `12/14`。
- **影响**：手机上「图案工具」几乎只剩色块与数字；链、X/Y、组N 不可读；而这正是用户希望「视觉上更方便看」的端。
- **建议**：链用 `vector-effect="non-scaling-stroke"`（屏幕恒定：强 3.4px / 弱 2.6px），端点帽屏幕 ≥5px；徽标/环/删除线/目标字在窄屏用 `annScale≈1.35` 放大（X/Y 字 8.8→12.5 单位 → 手机 7.5px；再到 13.5 单位 → 8.1px；目标字 16→19→11.4px）；或整组 `annScale = clamp(1, 1.3, 0.84/scale)`；用 `matchMedia`/`sidebarMode` 传 `compact`，并加 lint 断言（MOB-01）。

### F8【P1】选区 vs 高亮：同色系同强度；选区填充在最顶层盖住标注；两者叠加
- **实测**：层序 `selection` idx **693**、`selection-outline` 695（最高，在 clues/outline 之后）；`candidate` 431、`als` 663–679、`link` 84。选区 fill `rgba(11,79,189,.13)`（非主）/`.24`（主），高亮 `rgba(11,79,189,.14)`——**非主选格与高亮格视觉几乎同色同强度**，仅靠 3.2 单位选区描边区分；密集中高亮 5 会染 22 格（`hlTints=22`），此时选区非主格极易被当成高亮。选区活动底叠加高亮 → 0.38 蓝色；对下方双色 A：白字对比 9.42→**5.36**（深色）/9.42→8.87（浅色），仍 ≥4.5 但方框色相被明显偏移（A 深蓝变亮蓝、B 亮黄变浅黄），削弱「双色 A/B 语义」。
- **证据**：`shots/11-dense-highlight5-multiselect.png`（r1c9 非主选 vs 大量高亮格；r3c5 主选）；`contrast.json.overlays`。
- **建议**：选区 tint 移到 `baseLayer` 之前（`… highlightTints → selectionTint → baseLayer(grid) → alsBg → candBoxes …`），描边保持最顶；非主选 alpha .16、高亮 .12（或选区改紫灰系，若产品允许）；被选且高亮时只留选区 tint（避免 0.38 叠色）。mock `32/36` 已把 selection 移到 boxes 下（选中格数字/方框保持原色，只描边+浅底）。

### F9【P1】`着色` 底上候选字对比不足（浅色红/紫 3.5、深色黄/青柠 3.3）
- **实测**（`contrast.json.fills`）：浅色候选字 `#445063` on SOFT：红 **3.52**、紫 **3.46**、品红 4.17、蓝 4.30（<4.5；桌面 16 单位粗体渲染 22px 算大字 3:1 可过，手机 9.6px 小字不过）；深色候选字 `#c2ccda` on SOFT_DARK：黄 **3.28**、青柠 **3.35**、橙 **3.59**、绿 4.21（<4.5）。已填数字 ok（浅 6.98–12.04；深 4.86–7.67）。
- **根因**：`inkForFill`（~369）只在 `dark && luminance(fill) > .42` 时切深墨；浅色任何着色底都保持弱候选色 `#445063`；深色低亮着色底也保持 `#c2ccda`。
- **建议**：`inkForFill` 对非空着色底直接把 `candidate` 提升为主字色（浅色 `#16202c`，深色 `#f1f5fa`）→ 浅色 min 6.98、深色 min 4.86（≥4.5）；连 `colored`（旧 ink 模式）也一并覆盖。改动 3 行；证据：`contrast.json` + `calc.mjs`。

### F10【P1】密集共存时没有「聚焦当前层 / 净盘」；ALS 图例偏重
- **实测**：密集态同屏：11 个带框候选（5 个双色网候选 + 6 个候选色；`two` 计数 10 = 5 盒×rect+glyph 两节点）+ 4 条链 + 3 个 ALS 组 + 4 个 X/Y 环徽标 + 2 个 Z 环 + 2 个目标 + 22 个高亮 tint + 2 个选区；overlay 512→700+ 子节点。**双值单独开**（Nx34 + 全标）就会生成 **30 个白框**（`bilocal-only` 实测 `candBoxes=30, bilocal=30`）；若与双色/候选色同开，白框只占未着色双值候选。现有隐藏/聚焦只有：链的 隐藏/显示、ALS 图例的 A/B/C/X/Y/Z/target 小 chips（`data-sb-als-legend-*`）；候选色/双色/双值/整体链/ALS 没有「只看这层」或「其它层变淡」。ALS 图例：桌面 `h=191px`（320 宽），手机 `h=150px`（366 宽，占 844 视口 18%；整页 1309px）；图例含 3 行文字（组、RC/Z/目标、矛盾解释），手机换行多。
- **证据**：`shots/12`（全开）vs `06`（仅链）/`09`（仅 ALS）/`20`（仅候选色）——单层都清楚，合起来互相抢；`15` 手机整页。
- **建议**：「专注当前层」：给每层包 `<g data-sb-layer="fills|highlight|selection|candcolor|two|bilocal|links|als|…">`；当激活页签 ∈ {链, 候选色, 双色, ALS} 时，不相关标注层 `opacity .38`（当前层 1，基础数字/高亮/选区不压）；提供 `专注` 开关（默认开、localStorage 记忆）与「净盘」快捷（隐藏除高亮/选区外的全部标注）；反馈行注明。图例：手机默认折叠为一行摘要 `ALS XY-Wing A/B/C · X=1 · Y=9 · Z=8 ⇒ 删 r3c2:8、r3c3:8`（可展开）；桌面压缩到 ≤120px。见 §5 P1-3/P2-1。
- **风险**：自动变淡可能让用户以为标注丢了 → 用「专注」按钮 pressed + note + 首次提示；默认值建议先 on（可选 off 记忆）。

### F11【P2】色弱：候选色/ALS 部分对纯色相依赖；好的范例已有冗余编码
- **实测**（`contrast.json.cvd`，ΔE76，normal → protan/deutan/tritan）：
  - **候选色（仅色相）**：黄 vs 青柠 normal 63.2 → protan **11.4** / deutan 27.6（protan 几乎同色）；蓝 vs 紫 61.4 → deutan **21.6** / protan 41.9；蓝 vs 品红 118.8 → protan/deutan 42.5/42.4；绿 vs 青柠 ~62；红 vs 橙 50.7 → tritan 38.7。候选字始终在（可读），所以不是「看不见」，而是「用户自定义的颜色编码在色弱下失效」。浅色/深色箱内字对比 6.98–12.04 / 5.09–8.03 均 ✓。
  - **ALS**：A 蓝 vs C 紫 normal 107 → deutan **13.1**；但有字母水印 A/C + 图例 + 位置，**冗余通过**。Z 红 vs 目标红 normal 37.7 → protan 21.3（>20 但同色系；Z=圆角环、目标=整格框+删除线+红字 → 形状冗余）。
  - **好的范例**：强/弱链 normal 251 → protan 205 / deutan 223（蓝/橙 + 实/虚 + 粗/细 = 三重冗余）；双色 A/B 4 对：ΔE 237–339（深底白字 vs 浅底深字 = 明度+字色反转，灰阶仍可分）；组 teal vs 强蓝 tritan 24.5 + 组框/环/组N 徽标；双色箱内字 6.47–12.85 ✓。
- **建议**：规范里写死「系统语义禁止单靠色相」；候选色属于用户自由编码 → lint 仅 warn（`yellow↔lime`、`blue↔purple` 提示「色弱难分，可换色或配合位置/候选字」）；长期可给候选色加可选次级编码（如 2–3 种箱形：圆角/切角/双线）或把 9 色重排为 CVD 更稳的 6+3 组。Z/target 可把 Z 环改**圆形**（现在是 20×20 圆角方，与 target 的 20×20 圆角方 + 框 + 删除线略同形）→ 形状差异更明确。
- **证据**：`contrast.json.cvd`；`shots/21/22`（9 色并排）；`14/36`（Z 环 vs target）。

### F12【P2】ALS 细节：X/Y 徽标在密格可能压邻候选；图例冗余文本；目标字在小屏偏小
- **实测/代码**：X/Y badge `11.6×11.6` 放在候选中心 `(+3.4..+15, −14.6..−3)`（~4724）；同格候选槽 20.67，右/上邻候选中心距 20.67 → 徽标右缘到邻候选中心 5.67 单位，邻候选假盘半宽 8 → **会压在邻候选盘/字上**（本夹具 A/B/C 恰好是 2 候选格未触发；密格如 r8c9 若作 ALS 组会压）。徽标字 8.8 单位（桌面 12.3px / 手机 5.3px）。目标字 16 单位（桌面 22px / 手机 9.6px）；`target` 红 on 红 tint（.07）4.35（浅色，<4.5），dark 5.28 ✓；目标帧红压在着色底上会低（红 on SOFT 蓝 2.54 / on 红 2.08）——若用户给目标格上色，红框/红字对比骤降。
- **建议**：X/Y 徽标改为「贴在候选盘外角/盘边」并限制在槽内（或 10.5×10.5 + 字 9.5），lint 断言徽标 bbox 不与**其它**候选盘相交；目标字浅色改 `#c81e1e`（或 tint .04 + 字色 #b91c1c）；目标帧/字加 `boardBg` halo（同链）；Z 环改圆形。图例：把「受限公共候选（r3c4 ↔ r2c5）」压缩成 `X=1 (r3c4↔r2c5)`、`Z=8 (A∩B)`，桌面 ≤120px、手机折叠。

### 已达标项（应写入规范作为正例，避免以后改坏）
- 强/弱链：色相 + 实/虚 + 3.2/2.3 粗细 三重区分，色弱下 ΔE 205+ ✓（只差手机线宽与短弧可见性）。
- 双色 4 对：A 深底白字 / B 浅底深字；A 字 6.47–10.7、B 字 11.34–12.85、A vs B 5.06–8.06；CVD 237+；深色同 hex 不反转，字色随底（`darkOnYellow` 等）✓。
- 候选色箱内字：浅 6.98–12.04 / 深 5.09–8.03 ✓。
- 分组 teal：徽标白字 on `#0f766e` 5.47 ✓ / 深色深字 on `#5eead4` 11.57 ✓；teal vs 强蓝 tritan 24.5 ✓。
- 置顶数字 vs 标注：数字永远在标注之上（mask 96 < value 408 < candidate 431）；高亮环/ALS 目标/组环都只描边不盖字形；已填/用户数字有 `paintOrder:stroke` 白/深 halo（38 号字）✓。
- 核心层序：高亮 tint(20) < grid(42) < ALS bg(66) < candBox(72) < two(78) < 组框(83) < link(84) < mask(96) < value(408) < candidate(431) < ALS fg(663+) < 组环/源环(685/771) < 高亮环(689) < 选区(693) < 选区描边(695) —— 「盒子/线在字下」成立；问题集中在**同一层内相互遮**（F3/F4）与**顶层选区**（F8）。
- 无标注改动 `stateId`、全部可撤销/隐藏/重做语义已在 19 loops 覆盖（不要破坏）。

---

## 5. 改进方案（P0 / P1 / P2）

> 每项：**做什么 / 为什么 / 量化的 before→after / 实现草图（常量/选择器/属性/函数）/ 风险 / 验证**。after 视觉证据均为 DOM mock（`mock.mjs`，`shots/30–39`），不是已实现；数值为按新常数计算。

### P0-1 候选方框缩小并统一尺寸函数（让格子呼吸）
- **What**：三处重复公式收敛为 `candBoxSize(slotW) = Math.max(12, Math.min(slotW - 3.2, 22))`；`linkObstacles` 的 `half` 同步用同一函数；mask 仍 `inset 1` 并跟随 `boxSize`；`candColor` 箱内字与 `tight` 字（13.5）不变。
  - 位置：`client.js` `buildBoardCandidateBoxes`（~3912）、`buildBoardCandidateMaskCell`（~3938）、`linkObstacles`（~4437）；定义放 `10-theme`/工具常量区，供渲染与 lint 共用。
- **Why**：F1。间隙 1.5→3.2 单位；方框 19.17→17.47（槽占比 92.7%→84.5%）；9 候选覆盖 86.3%→71.3%；7 候选 67.1%→55.4%。紧格：槽 14.67，box = max(12, 11.47)=12.0（占 81.8%；原 13.17/89.8%）。
- **Before→After**：`shots/20/21`（before）→`32`（after 浅）/`36`（after 深）；直观：色块变独立 chips，格底色/格线/高亮重新可见。
- **风险**：低。`tight` 格（ALS 组？实际 `frames` 来源）box 12 与 13.5 号字：数字墨宽 ~8–9 单位，仍容得下；若视觉偏小可把 tight box 下限设 12.5。mask 与 obstacle 必须同步（否则链遮挡/路由与方框不一致）→ 用同一 helper，lint OCC-01 检查三者一致。
- **验证**：OCC-01（gap≥3.0、box/slot 0.78–0.86）+ 截图 4 张（浅/深 × 桌面/手机）；tool-loop 的 `candBoxes`/`bilocalBoxes`/`twoNets` 计数不变。

### P0-2 链绘制模型：盘边起止 + 可见端点帽 + 板底 halo + 弧线约束
- **What**（4 个可独立合入的小步，建议同 PR 但分开提交）：
  1. **端点裁剪（trim）**：路径几何仍用候选中心算（弧/直线/避让不变），但最终 `d` 的起点/终点沿路径裁掉 `trim = plateHalf + 1.6`（未着色盘半宽 8 → 9.6；有框 9.58 → 11.2；紧格 6.6→8.2；分组端点 trim=0 或 9.6 均可），用二次贝塞尔弧长采样找裁点（`linkPointAtArc`，每链采样 ~32 点，开销可忽略）。**效果**：端点处线不再穿过假遮罩；同格相邻 `1↔2` 可见段从 7 单位→约 20+ 单位（弧线外凸保留；若裁后过短，对同格短距把 `bulge` 从 `clamp(16,24,len*.9)` 提到 `clamp(18,26,len*1.0)`，保证可见弧 ≥12 单位）。
  2. **端点帽**：删掉中心圆点；在裁后起点/终点画 `circle r=3.4`（分组端点 r=3.0），仍放 `linkLayer`（裁后点在遮罩外；lint 断言帽心到任一 mask 边 ≥2 单位）。颜色 = stroke 色，外圈 1.2 boardBg 描边（沿用现样式）。
  3. **板底 halo**：在每条链 path **之前**插一条同 `d` 的 path：`stroke=theme.boardBg`, `strokeWidth = strong ? 6.2 : 5.6`, `fill:none`, 无 dash, `opacity .92`, `stroke-linecap:round`；**不带** `data-sb-link*`（DOM 统计/测试不变）。强/弱线宽改 `strong 3.2`（不变）、`weak 2.6`（+0.3）；浅色弱链色 `#c7771b → #a85a0f`（对白 5.08；高亮底 4.05；叠选区活动 3.41；有 halo 后任意底=5.08）；深色弱链保持 `#ffc46b`。
  4. **弧线边界与避让**：base 弧也过 `linkArcInside(pts)`；不满足时用 `linkFindArc(a,b,nx,ny,obstacles,4)`（含翻向/内收）或把 `bulge` 减半重试；`linkFindArc` 的 `linkBoard` 改为 `{l:x0+4,r:x0+GRID-4,t:y0+4,b:y0+GRID-4}`；障碍半径 `plateHalf + 4.0`（重采样命中，避免 F4 的 8.7 贴边）；分组质心端点也参与 trim/inside。
- **Why**：F3/F4/F5。after 指标（目标）：所有单格/跨格链 `hiddenMaskFrac ≤ 0.15`、`visibleFrac ≥ 0.80`（同格弧 ≥0.85）；同格相邻 `1↔2` 可见 ≥12 单位（≥1.5 个 dash）；端点帽 16/16 可见（帽心到 mask ≥2 单位）；弧线 bbox 在 `[x0+3, x0+GRID-3]` 内；到非端点候选中心 ≥ plateHalf+2.5（未着色 10.5 / 有框 12.1）。
- **Before→After**：`shots/06/07`（before）→ mock `32/36`（after：顶部弱链长、`1↔2` 短弧两端可见圆点、双值弧两端蓝点；高亮/着色底上仍可读）。
- **风险**：中。① 端点 trim 后线变短：跨格长链几乎不变（裁 9.6/端，62→43 仍 60%+），同格相邻需要更大的外凸（否则只剩点）→ 用 `bulge` 加大 + 若裁后中点距离 <8 则强制 `bulge = 14`；② halo 可能压到端点方框边缘：裁点距盘 1.6 + halo 半宽 2.8 → 越出盘边 1.2 单位，会盖住方框外 1.2 单位的格底（可接受；或 trim 改 2.4）；③ 分组质心 trim/端点帽位置需截图确认；④ 测试只查数量/属性，不检查 `d`，新增 halo 不带 `data-sb-link` 即不污染；若 ui-check 数 path 总数需排查。
- **验证**：OCC-02/03/04；tool-loop 链/分组/撤销/隐藏/刷新；截图 6 张（浅/深 × 桌面/手机）。

### P0-3 主题 token 修正：双值白框、深色 X/Y 徽标、着色底候选字、目标/Z
- **What**：
  1. 白框 token：`BILOCAL_BOX = { light: { fill:'#ffffff', stroke:'rgba(22,34,54,.56)', strokeWidth:1.35 }, dark: { fill:'#e9eef5', stroke:'rgba(15,21,29,.46)', strokeWidth:1.3 } }`（浅色边框 3.87:1；深色填充 15.16:1，仍有别于任何着色/高亮底；`hlMatch` 时仍 accent 描边 1.8）。
  2. 深色 X/Y 徽标字：`fill: dark ? '#16202c' : '#ffffff'`（9.85 / 5.02）；浅色保持。
  3. `inkForFill`：非空着色底 `candidate` = 主字色（浅 `#16202c`，深 `#f1f5fa`；深色 lum>.42 仍走深墨）；min 浅 6.98 / 深 4.86。
  4. 目标字浅色用新 token `targetInk = '#c81e1e'`（或 `target` 框 fillOpacity .07→.05 + 字色 `#b91c1c`）→ 红 tint 上 ≥4.7；深色保持 `#f87171`；Z 环改**圆形**（`r=10`，`fill` 同 .13 / stroke 2.2）与目标方框+删除线拉开形状差；目标/帧若落在着色格上，加 `boardBg` halo（可选，与链共用 helper）。
- **Why**：F2/F6/F9/F11/F12。数值见 §4。改动集中在 `boardCandidateVisual`、`inkForFill`、`ALS_STYLE`/`als:rctag`/`als:z`/`als:target` 几处。注：Nx34+全标单独开双值实测 30 个白框（`bilocal-only`），所以 F2 不是个别边缘格问题。
- **Before→After**：`21/22/14`（before）→ mock `32/36`（after：白框浅色可见、深色柔和；X/Y 深墨清楚；着色底候选变深/变白）。
- **风险**：低。白框深色不再纯白——若产品坚持「白」，可改 `#f4f7fa`（仍 14.4:1）；`inkForFill` 让着色格候选更黑/更白，视觉可能略重，但与已填数字同级、可读优先；Z 改圆形要同步 legend 文案/`data-sb-als-z` 选择器不变。
- **验证**：CON-01/02（纯函数）；截图 4 张；ALS tool-loop（Z 仍 2 个）。

### P1-1 选区/高亮去撞色 + 选区 tint 下沉
- **What**：把 `selection`（2 个 fill rect）从 overlay 末尾移到 `highlightTints` 之后、`baseLayer` 之前（`selection-outline` 仍留最顶）；非主选 fill `rgba(11,79,189,.16)`、主选 `.26`；高亮 tint `.14 → .12`；被选且高亮的格不再叠两层（渲染时跳过该格 highlightTint，或 selection 用 .20 覆盖）；多选/单选行为不变。
- **Why**：F8。after：选中格方框/数字/双色 A/B 不被蓝罩改色；白字 on 双色 A 在选中时仍 9.42/9.4（不再掉到 5.36）；非主选（.16）与高亮（.12）在纯白上有 3% 强度差 + 描边 3.2 单位，更可分；`peer` 仍在其下（`peer < highlight < selection < grid`）。
- **Before→After**：`shots/11` → mock `32/36`（selection 已移到盒下；r3c1/r3c6 选区只描边+浅底，候选/白框不变色）。
- **风险**：低。若测试数 overlay 子节点顺序/选区后于 candidate 需更新；`selection-outline` 仍最顶（`data-sb-selection-outline` 不变）；`data-sb-selection` 仍 2 个 rect。
- **验证**：Z-01/Z-02 + CON overlays；tool-loop `multi` loop（选区/刷新/导出/高亮切换取消）。

### P1-2 标注最小尺寸护栏（移动端/窄侧栏）
- **What**：
  - 链接/端点/删除线/环：`vector-effect="non-scaling-stroke"`，屏幕恒定：强 3.4px、弱 2.6px、端点帽 r 2.8px、删除线 2.6px、环 2.6–3.0px（`vector-effect` 对 `stroke-dasharray` 的换算需实测；若 dash 仍按用户单位缩放，则把 `stroke-dasharray` 改成按端点的 CSS 变量或在窄屏用 `annScale` 调）。**若非缩放描边导致桌面线变细太多**（现 4.47px→3.4px），可设 `strong 3.8px / weak 2.8px`。
  - 徽标/文字：`BoardCard` 用 `matchMedia('(max-width: 959px)')` 或 `sidebarMode` 得 `annScale = narrow ? 1.35 : 1`，传给 `renderBoardSvg(opts.annScale)`；应用于 X/Y badge（11.6→15.7 单位、字 8.8→12.5→手机 7.5px；再取 1.5 时 8.4px）、组徽标（8.6→11.6 单位→手机 7.0px；badge 高 14→17）、目标字 16→20（手机 12px）、目标删除线宽、水印（32→38 可选）。
  - 手机目标：link 线宽 ≥2.0px（实际 2.6/3.4）、端点帽 ≥5px、X/Y 与 组N 字高 ≥8px、目标字 ≥11px、候选字保持 ≥9px（或 16→17 单位）。
- **Why**：F7。before→after：`shots/16/18` → 需在实现后重拍（mock 未模拟 annScale）。
- **风险**：中。`matchMedia` 在 SSR/测试环境需守卫；`vector-effect` 在所有目标浏览器（Chrome/Safari/iOS 15+）支持，但 dash 行为需实测；大徽标可能更压邻格 → 配合 F12 的徽标位置约束；DSH 侧栏/聊天卡宽度不同 → 按容器宽或 `sidebarMode` 也能触发 `annScale`（侧栏 300px 时 `narrow` 恒真）。
- **验证**：MOB-01（390×844 与 320×800 两档）；桌面回归（1280×900 不因 non-scaling 变细丑）；截图 4 张；tool-loop 全量。

### P1-3 「专注当前层 / 净盘」图层聚焦 + `data-sb-layer` 包组
- **What**：
  - 把 overlay 的各数组包进命名 `<g data-sb-layer="...">`：`base`（对称/高亮/选区 tint/grid）、`als-bg`、`candcolor`（candBoxes，按 `data-sb-cand-box-color`/`data-sb-two-net`/`data-sb-bilocal-box` 原子性同层）、`links`（组框+链+halo+端点帽）、`masks`、`digits`（placed）、`candidates`（glyph+hits）、`als-fg`（rc/z/target）、`link-overlay`（组环/徽标/源环）、`rings`、`assume/contradiction`、`clues/outline`、`selection-outline`。
  - `focus` 状态（默认 `'auto'`，localStorage `sudoku-board:annotation-focus:v1`）：激活工具 = `link` → 仅 `links` 保持 1，其余标注组 `opacity .38`；`candcolor`/`two` → `candcolor` 保持 1（含 nets/white 全部候选盒，因为它们都是「候选背景」），`links`/`als-fg`  .38；`als` → `als-bg/als-fg/link-overlay`（组环）1，其它 .38；`highlight`/`digit`/`candidate`/`color`/`border` → 不压（全部 1）或只压非当前（建议不压，保持默认）。基础层（数字、候选字、选中描边、矛盾）永不压。`净盘`：一键把可选标注组全设 `opacity 0`（或 0.12），保留高亮/选区/矛盾/数字。
  - UI：`专注` 开关放在 tabs 行末尾或 note 行前（手机 8 tabs 已满 → 建议放在 info 行 `多选` 与 `重做` 之间做 icon-only 28×26，或 tabs 行右侧独立小按钮；320 宽需实测）；`净盘` 可用眼睛 icon/长按?（避免新键位冲突；可只用 `专注` 一个开关 + 面板内「全部显示」）；首次切换给 note 提示「专注：已淡化其它标注层」。
- **Why**：F10。before→after：`shots/12`（全开互相抢）→ 预期「链模式」下 ALS/候选色/双色退到 38%，链 + 数字 + 高亮突出（与单层 `06` 接近但仍有上下文）；`09`（ALS 模式）。
- **风险**：中。① 改变 overlay 结构（包 `<g>`）：需排查 ui-check 的 svg 子结构/rect 计数断言（`g > *` 查询用 `querySelectorAll` 不受影响；直接 `overlay.children` 计数会变）；② 自动变淡可能被误解为丢失 → 用 pressed 态+note+可关；③ 性能：`opacity` 组无重绘额外成本；④ 焦点切换不应改 `stateId`/草稿/历史（纯视图，可放 editor view 或组件 state；刷新保持偏好）。
- **验证**：LAY-01（focus 组 opacity）；工具切换后截图 4 张；tool-loop 全量（尤其 ALS legend 隐藏/显示、链隐藏、导出）；`prefers-reduced-motion` 无动画即可。

### P2-1 ALS 收尾：徽标位置/尺寸、Z 圆形、图例压缩
- **What**：X/Y 徽标 11.6→10.5 且锚在候选盘外角（`pt.x + 4.6, pt.y - 15.6`）并 clamp 到槽内，不与邻候选盘相交；Z 环圆形 r=10；图例压缩：`X=1 · A–C (r3c4↔r2c5)`、`Y=9 · B–C (r2c2↔r2c5)`、`Z=8 · A∩B → 删 r3c2:8、r3c3:8`；手机默认折叠一行摘要 + 展开；桌面 ≤120px。
- **Why**：F12/F11；图例 191→~110px、手机 150→~64px（折叠）；减少长文本抢注意力。
- **风险**：低；改 legend 文案需同步 tool-loop 对 legend 的断言（只查行数/data 属性，文本正则 `/ALS/` 等）；保持 `data-sb-als-legend-*` 结构供现有测试。
- **验证**：ALS loop 全过；截图对比；X/Y 徽标 bbox 与其它候选盘不相交（OCC-06）。

### P2-2 候选色色弱提示与（可选）次级编码
- **What**：先做 lint warn（yellow/lime、blue/purple 等 ΔE<20 对）；规范声明「候选色是用户编码，非系统语义，不保证色弱可辨」；长期：为 9 色增加可选「图案/边型」次级通道（如 2–3 种箱形），或把 9 色排成 6 个 CVD 安全主色 + 3 个扩展色并在色块上加短中文标签（工具条色块已有中文标签：蓝/品红/绿/橙/黄/红/紫/灰/黄绿——可复用为「箱角 1 字」但会压字，需评估）。
- **Why**：F11；不阻塞前两个 PR。
- **风险**：次级编码会加噪 → 必须可选，默认关。

### P2-3 图例/说明的一般规则（写进规范）
- 每层只保留一个「图例出口」：ALS 图例、链的隐藏/清除按钮、双色 pair 按钮本身即图例（A/B 色块+色名）；候选色 9 色块即图例；不要新增长说明行。`note` 只放当前动作反馈（已有）。
- 所有带文字徽标最小 9px 屏幕字高（桌面）/8px（手机）；不带文字的色块必须配一个 ≥3:1 的边框或相邻形状（避免「白框 1:1」类问题）。

---

## 6. 标准与可执行 Lint 提案

### 6.1 设计原则（为什么不只做像素/只做静态）
- **静态纯函数**（最便宜、最稳、最先红）：所有颜色/对比/色弱/笔画阶梯/阈值放一份 `annotation-spec` 数据，用 Node 直接算；不需要浏览器，进 `npm test`（<100ms）。能咬住「深色 X/Y 徽标 1.67」「弱链压红 1.49」「候选字压黄 3.28」「白框浅色 2.6」这类 token/公式错误。
- **浏览器 DOM/几何**（真实渲染，必须）：层序、遮盖、可见率、端点位置、弧线边界、移动端渲染尺寸——这些只有真渲染 + 真几何才知道（例如 F3 端点圆点「序对但被后层盖住」、F4 base 弧越界、F7 0.602× 缩放）。复用 `tool-loop-check` 的 CDP 驱动与真实点击夹具。
- **像素层**（可选、非门禁）：真正「用户看到的像素」需要栅格化；建议先做 `artifacts/annotation-visual/` 的 before/after 人工+截图；需要自动时用 `Page.captureScreenshot` + 纯 Node PNG 解码（zlib，无依赖）或 Chrome canvas 采样；只用于「候选字墨迹/线像素实际可见」抽检，阈值宽松、易误报，不进必须门禁，作为 `--pixel` 可选步骤。
- **ratchet 与反向验证**（仓库纪律）：lint 不能「声明了但咬不住」。每个断言配一条 mutation 反例（改坏 → 必须红）：box 回到 19.17、X/Y 字改回白、弱链换回 #c7771b 无 halo、端点帽移回 mask 下、base 弧去掉 inside 检查、手机 line 改回 2.3 非缩放。PR 描述附「反例变红」输出；已知未修项列 `KNOWN_FAIL` 白名单并只许减少（或与修复同 PR 直接转绿）。

### 6.2 不变量清单（ID / 规则 / 阈值 / 测法 / 当前状态 / 工作量 / 误报）

**A. 静态（`web/test/annotation-spec.test.mjs` + `web/scripts/annotation-spec.mjs`，~0.5 天）**

| ID | 不变量 | 阈值/规则 | 测法/实现 | 当前 | 误报 |
|---|---|---|---|---|---|
| `TOK-01` | 视觉 token 单一来源：注释语义色/线宽/箱尺寸/圆角/字级在 spec 表声明，DOM 渲染属性必须相等 | 逐项相等（允许 ±0.05） | spec 导出 `TOKENS`；浏览器 lint 读实际 `fill/stroke/stroke-width/font-size/rx` 对比；静态测试只测表自身合法 | 无 spec | 低 |
| `CON-01` | 文本/数字/徽标字可读：所有 前景×背景 对满足阈值 | 小字/候选/徽标 ≥4.5；大字（≥18.66px bold 或 ≥24px）≥3.0；非文本（线/框/环/边）≥3.0 | `contrast.mjs` 同款函数；表驱动，每个主题各算；背景含白/暗板、高亮底、选区底、各着色底、盒子底 | 红：weak-on-fill 1.46–2.53；dark X/Y 1.67；白框浅边 2.6；候选 on 着色 3.28–4.30；target-on-tint 4.35 | 低（公式确定） |
| `CON-02` | 必须同时通过 light/dark 两套；半透明先合成再算 | 同上 | 同上 | 同 CON-01 | 低 |
| `CVD-01` | 系统语义绝不单靠色相：每对语义色 ΔE 或声明非颜色冗余通道（实/虚、粗细、形状、字母、明度） | 无冗余对：protan/deutan/tritan 均 ≥20；有冗余：≥10 且登记通道 | Machado 2009 + ΔE76；`SYSTEM_PAIRS` 表含 `redundancy` 字段 | 红（无冗余声明）：候选色 yellow/lime 11.4、blue/purple 21.6（仅警告）；ALS A/C deutan 13.1 有字母→通过；Z/target 21.3 形状→通过 | 中（阈值经验值；只 warn 用户调色对） |
| `TOK-02` | 笔画/圆角/字号阶梯单调且在范围内 | 网格 1 < 弱链 2.6 < 强链 3.2 < 边框 4.6；环 1.9–3.0；徽标字 8.8–13；圆角 3.6–12 | 表内断言 | 当前弱 2.3/强 3.2 通过；手机实际 1.38/1.93 由 MOB-01 管 | 低 |
| `CONTENT-01` | 图例/标签完整性：每层必需字段（ALS: A/B/C cells+digits、X/Y、Z、target、why；链: kind/from/to；双色: pair/start；候选色: 色名）| 渲染文本含必需片段 | 复用 tool-loop 导出检查 + 新增 legend 正则 | 已覆盖部分（tool-loop） | 低 |

**B. 真实页面几何/层序（`web/scripts/annotation-lint.mjs`，复用 `driver.mjs`/抽 `web/scripts/lib/board-driver.mjs`；或作为 `tool-loop-check` 新 loop `visual`；~1–1.5 天）**

| ID | 不变量 | 阈值/规则 | 测法 | 当前 | 误报 |
|---|---|---|---|---|---|
| `Z-01` | 层序（底→顶）：`highlightTint/selectionTint < grid < alsBg < candBox < links(组框<halo<线<端点帽) < masks < values < candidates < alsFg < groupOverlay/source < highlightRings < selectionOutline`；`clues/outline` 在 rings 之后、selectionOutline 之前 | overlay 子节点下标单调；按 `data-sb-layer` 组更稳 | 真实 DOM 取 `overlay.children` 下标（或 `data-sb-layer` 顺序）断言；`selection` tint 必须 `< candBox` | 红：selection 693 > candidate 431；link-dot 85 < mask 96（dot 被盖） | 低（只查顺序） |
| `OCC-01` | 候选盒呼吸：`gap = slotW − boxW ≥ 3.0`；`boxW/slotW ∈ [0.78, 0.86]`；密格（≥7 候选）盒覆盖 ≤ 0.60?（7×17.47²/62²=55.4% 通过；旧 67.1 红） | 同左 | `getBBox` 量 hit/box；断言 mask 尺寸 = box−2；obstacle half 同步（可由链避让实测间接验） | 红：gap 1.5、box/slot 0.927 | 低 |
| `OCC-02` | 链自身可见：单/跨格 `visibleFrac ≥ 0.80`、`hiddenMaskFrac ≤ 0.15`；同格相邻 ≥0.75；`visibleRuns ≤ 2`；每段 ≥ 6 单位（弱 dash 一个周期）；分组链 `hiddenValueFrac ≤ 0.30` | 同左（1 单位采样） | `getPointAtLength` × `getBBox`（`probe3.mjs` 实现在 lint 里复用） | 红：同格 0.226/0.29/0.314；跨格 0.73；强 0.712 | 中（弧长/避让会变；阈值留裕量） |
| `OCC-03` | 端点标记可见：每条单/跨链 2 个端点帽；帽心距任一 mask 边 ≥2 单位、不在任何 value/candidate 字形 bbox 内；DOM 位置在 masks 之后（或在 link 层但几何外） | 同左 | 取 `[data-sb-link-cap]`（新；或复用 dot 改名）中心，点到 mask 矩形距离；`elementsFromPoint` 补充 | 红：0/16 可见（现 dot 在 mask 下） | 低 |
| `OCC-04` | 弧线/直线不越板、不贴候选：链路 bbox 在板框内（±1.5）；中心线到任一非端点候选中心 ≥ `plateHalf + 2.5`；到非端点假盘边 ≥ 0（不穿 mask） | 同左 | 采样点 vs 板框 rect；到候选中心距离；vs 假盘 bbox | 红：`r1c4:1↔2` 弧顶 y=11 < 板框上边+3；`1↔3` 到 `r7c9:8` 8.7 < 10.5 | 中（避让算法更新后重定；只对非端点） |
| `OCC-05` | 标注不压候选墨迹（字形级）：除 ALS 目标字/删除线外，任何徽标/环/帽不得覆盖候选字墨迹（用候选字 bbox 或命中区近似） | 交叠面积 ≤ 15% 或 0（分元素） | 徽标 bbox ∩ 候选字 bbox；X/Y 与邻候选盘 | 当前大概率红（X/Y 徽标压邻盘）→ 随 P2-1 修 | 中（bbox 非墨迹，偏保守） |
| `OCC-06` | 白框/候选盒有边界：浅色白框边框对比 ≥3:1 或与格底差 ≥ ΔL；深色白框填充对比 ≤ 12:1（防刺眼）且 ≥6:1 | 浅 ≥3；深 6–12 | 读实际 fill/stroke 合成算对比 | 红：浅 2.6；深 17.7 | 低 |
| `LAY-01` | 专注层：focus 激活时当前层 opacity=1，其余标注层 `.30–.45`；基础数字/候选/高亮/选区不受影响；可一键恢复 | 同左 | 读组 `opacity`/computed；截图 | 未实现（新增） | 低 |
| `MOB-01` | 390×844（及 320×800 DSH 侧栏）：链渲染线宽 ≥2.0px；端点帽直径 ≥5px；X/Y 字高 ≥8px；组徽标 ≥8px；目标字 ≥10px；候选字 ≥9px；无横向滚动 | 同左 | `getBoundingClientRect`/computed（`vector-effect` 时读 `getComputedStyle(...).strokeWidth` 仍为 CSS px；非缩放读 `getBoundingClientRect` 对 line 不可靠 → 用 `strokeWidth * scale` 计算，若 `vector-effect` 用 CSS 值） | 红：1.38/4.1/6/6/11/9.6 | 中（CSS px vs 用户单位需按实际取；`getTotalLength`/bbox 仍用户单位） |
| `MOB-02` | 手机整页：ALS 图例≤ 90px（折叠）或展开不遮工具卡；无横向溢出；工具卡/棋盘尺寸与无 ALS 时差 ≤ 2px（图例在下方不挤棋盘） | 同左 | 布局 rect 对比 | 当前图例 150px；工具卡/棋盘不变（✓） | 低 |
| `LAY-02` | 性能守卫（可选）：密集夹具下切层/增删链后 SVG 重算 ≤ 200ms（或相对基线比值）；`linkFindArc` 调用次数上限 | 结构计数/比值 | `performance.now` 包住点击；只作趋势 | 未测 | 中（共享 runner 墙钟不稳；用结构计数或 3 次中位） |

**C. 像素层（可选 `--pixel`，不进必须门禁；~0.5–1 天）**
- 用 `Page.captureScreenshot`（clip=board，scale=1/2）+ 纯 Node PNG 解码（`zlib.inflateSync` + 反滤波，~60 行）或页面内 SVG→canvas；抽检：
  - `PIX-01` 候选字墨迹像素在方框底上可读：字 bbox 内深/浅像素占比与对比；白框浅色边框像素与白格差异 ≥3:1。
  - `PIX-02` 链像素可见：沿 `getPointAtLength` 采样，在 mask 外区域应出现 stroke 色像素（弱链按 dash 期望 ~55% 覆盖）；当前同格短链会红。
  - `PIX-03` 层序像素：端点帽位置颜色 = stroke（不是 boardBg）。
- 误报高（抗锯齿/子像素/缩放）；只作为截图证据或 `--pixel` 诊断，不作为 CI 必须门禁。

### 6.3 CI 接线与文件落点
- 新增 `web/scripts/annotation-spec.mjs`（纯数据+对比/CVD/几何 helper；无依赖，可被 Node 测试与浏览器脚本 import）。
- 新增 `web/test/annotation-spec.test.mjs` → 加进 `web/package.json` 的 `npm test`（`node test/import.test.mjs && … && node test/annotation-spec.test.mjs`）；CI `deploy-web.yml` 的 `npm test` 步骤自动跑。
- 新增 `web/scripts/annotation-lint.mjs`（复用 `driver.mjs`；建议把 `tool-loop-check.mjs` 的 Chrome/CDP/Page 抽到 `web/scripts/lib/board-driver.mjs`，两脚本共用；或先在 `annotation-lint.mjs` 内复制最小驱动，避免大改 tool-loop）。`web/package.json` 加 `"lint:annotations": "node scripts/annotation-lint.mjs"`；`deploy-web.yml` 在 `check:tools` 后加一步（或并入 `check:tools` 作为新 loop，省一次 Chrome 启动；更推荐**并入 tool-loop-check 的 `visual` loop**，约 +8–12s，CI 总时长可控）。
- 截图证据：`artifacts/annotation-visual/`（before/after 浅/深/桌面/手机 + mock 对比 + lint 输出 JSON）；`web/README.md` 增「标注视觉规范与 lint」小节；新文档 `docs/annotation-visual-spec.md`（§7 草稿）；`.agents/skills/sudoku-board-dev/SKILL.md` 需求模式库追加一行（「标注视觉 = 不变量 + ui-check/annotation-lint 断言 + 泛化自查」）。
- 反向验证：提交内附「mutation 反例 → lint 红」清单（至少 4 条：box、徽标字色、端点帽位置、弱链无 halo/强链越界）；实现后先跑红基线再修绿。

### 6.4 为什么这些阈值（可辩护性）
- 对比：WCAG 2.x AA（小字 4.5 / 大字 3.0 / 非文本 3.0）是业界最低共识；色弱 ΔE≥20 是 deutan/protan 工程经验（ΔE76 下 10 已可辨但紧，20 留裕量）；白框深色上限 12:1 是为了「不喧宾夺主」（当前 17.7 已超过已填数字）。
- 遮挡：同格可见段 ≥ 一个弱链 dash 周期（11 单位 → 裁后 ≥12 单位）保证「至少一个完整短划」；`hiddenMaskFrac ≤ .15` 与 `.3` 端点盘的几何一致（trim 后理论 0，留路由擦边裕量）。
- 移动：2px 线宽 ≈ 1.5–2 CSS px 的最低可辨；8px 汉字高是 9px 字号的最小可读（12px 字 × 0.6 缩放 ≈ 7.2px 偏小 → 目标 8px+）；候选字 9.6px 是数独候选可接受的底线（常规 10–12px）。
- 误报策略：几何类阈值带 10–20% 裕量；只对「精确可算」的（对比、bbox 包含、距离）设硬红；对「采样/路由」类先 warn 后再升红；色弱用户对 warn。

---

## 7. 方法论规范全文草稿（建议落 `docs/annotation-visual-spec.md`）

> 下面可直接作为文档正文；括号内为本文证据/建议值，实现时按最终 PR 校正。

# 数独标注视觉规范（Annotation Visual Spec）

> 版本：v0.1（2026-12-27 草案）· 适用：`dsh/plugins/sudoku-board` 的 `BoardCard`（聊天卡、右侧栏、置顶浮层）与 `web/` 网页版；覆盖经典/混沌两族。
> 配套：`web/scripts/annotation-lint.mjs`（几何）、`web/test/annotation-spec.test.mjs`（对比/色弱/token）、`artifacts/annotation-visual/`（证据）。

## 1. 范围与非目标
- **在范围内**：链（强/弱/分组/源环/隐藏）、候选色（9 色 + white）、双值白框、双色网（4 预设/多网/隐藏）、ALS 记法（A/B/C、X/Y、Z、目标、图例）、着色 fills、高亮（数字/XY/环）、选区/多选/peer 底、矛盾红框、假设徽标、图例/徽标/提示。
- **不在范围内**：题目语义正确性（由 `tool-loop-check`、`validateSnapshot`、lint.mjs 管）；时间轴/导出/选区交互规则（由对应测试管）；图标/页面外壳；sudoku.coach 等外部界面的复刻。
- **目标**：① 数字永远第一可读；② 标注「一眼看懂、尽量不遮」；③ 同一语义跨工具/主题/端一致；④ 每条规则可测。**非目标**：更多工具、更多默认可见的元素、炫技动效。

## 2. 核心原则（7 条，冲突时按序）
1. **数字优先（Digits first）**：已填数字与候选字墨迹永不被标注覆盖（唯一例外：ALS 目标字/删除线是有意替换候选字，且仍保持字形大小与可读对比）。任何标注不得降低数字/候选字的对比度（候选 ≥4.5、已填 ≥4.5/大字 3.0）。
2. **关系冗余（Never colour alone）**：系统语义的关系/强度至少两种通道：色相 + 线型/粗细/形状/字母/明度/位置。强/弱链 = 蓝实粗 / 橙虚细；双色 = 深底白字 / 浅底深字 + 成对色名；ALS = 色 + 字母水印/徽标 + 图例；分组 = teal + 框/环/组N；方向/端点 = 端点帽/源环/箭头形。用户自选编码（候选色、着色）不在此列，但必须保证字仍可读并标注局限。
3. **层级递减（Weight ladder）**：底色 < 文字 < 关系线 < 标记/徽标 < 选中描边。每层的视觉重量预算：tint 不透明度 ≤ .26（叠加不超过 .38 且不得落在字上）；箱填充面积 ≤ 格 72%；线宽：弱 2.6 < 强 3.2 < 边框 4.6；徽标字 ≥8.8 单位（移动端 ≥8px 屏幕）。非当前关注层可退到 .38。
4. **克制默认（Restraint by default）**：新层默认不出现（双值 B、双色起点、ALS 生成、链点击才产生）；同一时刻只保留一个「进行中」提示（源环、分组草稿、覆盖/冲突反馈）；旧提示自动消失；隐藏/清除/重做/切题不留残影；不新增常驻说明行。
5. **让盘面呼吸（Whitespace budget）**：候选盒之间 ≥3 单位间隙；同格短链 ≥12 单位可见；手机/桌面同一套比例（不靠缩到不可读来塞下）；图例/面板不得挤动棋盘（固定区/折叠）；一层只留一个图例出口。
6. **同构可预测（Consistency）**：同一语义同色同形：accent 蓝 = 选中/当前关注（强链、源环、高亮环、选区描边——均为「当前」语义）；红 = 消除/矛盾/目标；金 = 受限公共候选（X/Y）；teal = 分组；深蓝/深绿/深紫/深红 + 浅黄/粉/绿/蓝 = 双色 A/B；白箱 = 双值。token 单一来源；浅/深/移动同一语义。
7. **一切可测（Lintable）**：每条规则要么有自动断言（静态/几何/像素），要么在「已知限制」登记并说明原因；改标注 = 改实现 + 改断言 + 改证据（before/after 四图：浅/深 × 桌面/手机）。没有断言的规范视为愿望。

> 冲突裁决：数字可读 > 关系可辨 > 颜色准确 > 整洁；若一条改进降低任何数字对比或让一条链 <1 个 dash 可见，则不做或改设计。

## 3. 视觉 token 与语义表
（单一来源：`annotation-spec`；下表为现行/建议值，实现时以 spec 为准）
- **底/板**：light `#ffffff` / `#121922`；板框 `#1a2330` 3 单位 / `#d9e1ea` 3；格线 `#bcc7d4` 1 / `#334253` 1；宫线 `#7f93a8` 2.2 / `#6f8299` 2.2。
- **字**：已填/给定 `#16202c` 38 号 800（用户填额外白 halo 4）/ 深 `#f1f5fa`；候选 `#445063` 16 号 700 / 深 `#c2ccda`；着色底上候选 = 主字色；**候选盒内字** light `#16202c`、dark `#f8fafc`（双色 A 型 `#ffffff`，B 型 `#16202c`）。
- **强调/选中**：accent `#0b4fbd` / `#86c1ff`；选区 tint `.16/.26`（浅）/`.18/.32`（深）；高亮 tint `.12`/`.18`；peer `.11`/`.12`；高亮/选区/环共用 accent 仅作「当前」。
- **关系**：强链 `#0b4fbd` 3.2 实 / `#86c1ff` 3.2；弱链 `#a85a0f` 2.6 虚 `6 5` / `#ffc46b` 2.6 虚；halo = 板底色，强 6.2 / 弱 5.6；端点帽 r=3.4 同线色+板底描边 1.2；分组 teal `#0f766e` / `#5eead4`（框 2、环 1.9 r9.2、徽标 14 高 字 8.6，浅白字 5.47 / 深墨字 11.57）。
- **候选盒**：`color` 9 色 + `white`；尺寸 `candBoxSize(slotW)=max(12,min(slotW−3.2,22))`；圆角 `min(5, box*0.27)`；边框 1.1（高亮 1.8 accent；白框浅 `.56`/深 `.46`，宽 1.3–1.35）；箱内字 16/紧格 13.5；填充 9 色 light `SOFT` / dark `SOFT_DARK`；white light `#fff` / dark `#e9eef5`；双色 A/B 4 对（夜航蓝 `#123F9E`+白字 / 亮黄 `#FFE066`+深字；深松绿 `#0A5544` / 亮粉 `#FFC7DE`；梅紫 `#6B1D5E` / 嫩绿 `#A8F0B8`；中国红 `#B91C1C` / 晴空蓝 `#C7E8FF`；7.2/6.0/8.1/5.1）。
- **ALS**：A `#1d4ed8`/`#93c5fd`；B `#15803d`/`#86efac`；C `#7e22ce`/`#d8b4fe`；X/Y 金 `#b45309`/`#fbbf24`（徽标字：浅白 / **深墨 `#16202c`**；环 r11，徽标 10.5×10.5 字 9.5）；Z 红 `#b91c1c`/`#fca5a5`（圆形环 r10）；目标 `#dc2626`/`#f87171`（浅目标字 `#c81e1e`）；水印 32 号 900，浅 .22 / 深 .30；A/B/C 格 tint 浅 .11 / 深 .17；目标底 tint 浅 .05 / 深 .14。
- **着色**：SOFT 9 + white（**注意：white 在着色里是「无色」**，与候选色 `white`（双值白框）同名不同义——文档必须写清；`fills` 的 white → 清空）；SOFT_DARK 9 个；已填字 light 全主字色（min 6.98）、dark 对 `SOFT_DARK` min 4.86。
- **层序 token**：见 §4。**尺寸阶梯**：1（格线）< 1.1–1.35（盒边）< 1.8–2.2（环）< 2.2–2.6（组/弱链）< 2.8–3.2（高亮环/强链/选区描边）< 3.0–3.2（目标框/板框）< 4.6（区域边框）< 5–6（链 halo）。圆角：盒 `4–5`、组框 `10`、目标/ALS 格 `8`、徽标 `3.6–6`。

## 4. 分层与 z-order 规范（底 → 顶）
0. `fills`（格子着色，最底，`rect[data-cell]` 的 fill）
1. `peer` 淡底 → `highlight` 淡底 → `selection` 淡底（tint 层，均在格线之下；**选区 tint 不再盖数字/方框**）
2. `grid` 细格/宫线/区域边框/`frames`
3. `alsBg`（A/B/C 格 tint 0.11/0.17 + 水印 + 目标格底，水印在候选与链下）
4. `candBoxes`（候选色 / 双值白框 / 双色网；**双色覆盖候选色、白框不覆盖其它色**）
5. `links`：组框 → halo → 链线 → 端点帽（端点帽可同时在 masks 之后，只要几何在盘外）
6. `masks`（假候选盘；必须覆盖对应盒/盘，尺寸与盒一致；链经过处切掉）
7. `placedDigits`（给定/用户/新填/假设；用户填带板底 halo）
8. `candidateGlyphs + hits`（候选字最高于所有底/线/盒；命中区透明）
9. `alsFg`：X/Y 环+徽标、Z 环、目标框/删除线/红字（**唯一允许替换候选字墨迹的层**；ghost 虚线保留可读）
10. `groupOverlay`：组环、组N 徽标、组源框、链源环（只描边/小徽标，不覆盖字形）
11. `highlightRings`（X 环/数字环）
12. `assume/contradiction`（旧假设徽标/矛盾红框——矛盾格无合法候选/仅非法候选）
13. `clues + boardOutline`
14. `selectionOutline`（最顶，3.2 单位 accent；只描边）
- **硬规则**：数字/候选字之上只允许 9/10/11/12/14 这类「细描边/小徽标/有意替换」；任何填充层不得在字上；任何徽标不得压其它候选字（X/Y 徽标位置受约束）；选区 tint 在 4 之下，选区描边在 14；隐藏某层 = 整组不渲染或 opacity 0（不残留命中/占位）。
- 每层包 `<g data-sb-layer="…">`（供聚焦/隐藏/lint/导出调试）；层组不得改变现有 `data-sb-*` 查询结果与计数。

## 5. 各工具规范

### 5.1 链（links）
- **编码**：强 = 实线粗（3.2 单位，浅 `#0b4fbd`/深 `#86c1ff`）；弱 = 虚线（2.6 单位，`6 5`，浅 `#a85a0f`/深 `#ffc46b`）；线 + halo（板底色 6.2/5.6）；端点帽 r3.4 在线色 + 板底 1.2 描边；同格/短距（<48 单位）自动弧；分组端点 = teal 框/环/`组N` 徽标 + 直线/避让弧；源 = accent 环（单）或 accent 框（组）；`隐藏` 整层不画（links 保留，偏好持久化）；草稿虚线 teal。
- **起止**：线从**候选盘边**（`plateHalf+1.6`）起止；端点帽画在盘边、必须在所有遮罩/字形之外；分组端点从质心起止（trim 9.6）；不得从字心起止、不得让帽/线压字。
- **路由**：同格弧外凸 18–26 单位（短弧加大以保证可见 ≥12 单位）；跨格直连或弧；避让所有**非端点**候选盘（半径 `plateHalf+4.0`，采样检查）；所有弧（含 base）留在板框内（`x0+4..x0+GRID−4`）；到非端点候选中心 ≥ `plateHalf+2.5`；不许穿过/压任何非端点假盘边；线可穿过已填数字下方（数字优先）与着色格（halo 保证可读）。
- **可见率验收**：单/跨格 `visibleFrac ≥ .80`、`hiddenMaskFrac ≤ .15`；同格相邻 ≥ .75；可见段 ≤2 且每段 ≥6（分组可 3 段、每段 ≥10）；端点帽 2/链可见。
- **交互**：点候选=端点/起点（沿用）；强/弱/自动显式；非法强链拒绝并解释；点源取消；清除/隐藏/撤销/重做按现有语义。

### 5.2 候选色（candColors）
- **编码**：候选字后的**背景色小方框**（9 色 + white）；箱尺寸见 §3；字用深/浅墨保持 ≥5:1；边框 1.1（高亮时 1.8 accent）；不整格填色、不改字色；用户自定义语义，非规则声明。
- **布局**：盒间隙 ≥3 单位；盒内字居中；不与邻盒重叠；着色/高亮 tint 在盒周围可见（≥30% 格面积在 7 候选中仍露底）。
- **覆盖/清除**：双色网覆盖网内候选色（网外保留）；白框（双值）只加在未着色候选；K `清除` 只清非白候选色，不动白框/双色网/双色起点；候选被删/被填自动剪枝；`stateId` 不变。
- **色弱**：仅色相；lint warn 黄/青柠、蓝/紫；文档标明；不强制次级编码。
- **验收**：候选色值/白框/双色网导出往返；CON-01（箱内字 ≥4.5）；OCC-01；CVD 警告。

### 5.3 双值（white 候选色，B）
- **编码**：同数字在行/列/宫（混沌：行/列/同色区）恰 2 格的候选 → 白框；是「共轭对」不是「格 2 候选」（后者 XY）。**不是**高亮项。
- **token**：浅 fill `#fff` + 边框 `rgba(22,34,54,.56)` 1.35（3.87:1）；深 fill `#e9eef5` + 边框 `rgba(15,21,29,.46)` 1.3（15.16:1）；字 `#16202c` / `#16202c`（白框内始终深墨；高亮时 accent 字 + 边框 1.8）；与候选色/双色箱同尺寸。
- **自动跟随**：开 = 有白框或 B 键；盘面/候选变化重算白框（失效移除、新双值未着色加白、已有其它色保留）；再按 B/双值关 → 清全部白框；重做关；K 清除不动；偏好持久化。
- **验收**：`bilocal` loop 全过；CON-01/OCC-06（浅 ≥3、深 6–12）。

### 5.4 双色网（twoNets）
- **编码**：强关系连通分量（bivalue 格内 2 候选边 + 同数字共轭对边）；根=A 深底白字，B 浅底深字；4 对预设（A/B 对比 5.1–8.1，CVD 237+）；每对 1 起点；多网并存，重叠后者（navy-yellow → pine-pink → plum-green → red-sky）胜；网覆盖候选色/白框，网外保留；隐藏保留起点；点起点取消；无 清除 按钮；K 清除不动；重做清；孤立/奇环反馈。
- **验收**：`two` loop；A/B 箱内字 ≥4.5（6.47+ / 11.3+）；A/B 对 ΔE ≥20 且明度差 ≥5:1；重叠优先级有测试。

### 5.5 ALS 记法（als）
- **编码**：A/B/C = 色框+淡 tint（.11/.17）+ 大字水印（32 号 900，.22/.30，在候选/链下）；X/Y = 金环 r11 + 金徽标（字 X/Y；浅白/深墨；徽标 10.5×10.5 字 9.5，锚在候选盘外角且不压邻候选）；Z = 红**圆形**环 r10（A/B 内 Z 候选）；目标 = 红圆角框（3 单位）+ 红字（浅 `#c81e1e`/深 `#f87171`，16→19 单位）+ 删除线（2.6）+ ghost 保留（虚线环+淡字），目标字替换候选字；图例在板下：≤2 行桌面、手机默认折叠一行摘要+展开。
- **层**：水印/格 tint 在链/盒下；X/Y/Z/目标在候选字上（仅描边/替换）；图例用 `data-sb-als-legend-*` 可切换 A/B/C/X/Y/Z/target 可见性（隐藏时对应图形/文字一起隐藏，图例 chip 半透明）。
- **验收**：`als` loop；CON（badge 深墨 9.85 / 浅白 5.02；水印/目标字 ≥4.5；目标帧/字在着色底需 halo 或禁着色）；OCC-05（徽标不压邻候选）；图例高度预算。

### 5.6 着色（fills）
- **编码**：整格浅色底（9 色；white=无色）；是**注解**（经典里忽略规则含义；混沌里是区域线索，由边界/区域校验管）；已填字/候选字在其上必须可读（候选=主字色；已填≥4.86 dark / 6.98 light）；候选盒/链 halo/白框/双色网在其上正常；不遮数字。
- **验收**：CON（候选 on fill ≥4.5 两主题）；着色 loop；LINK halo 检查（弱/强 on fill 以 halo 计 5.08/7.32）。

### 5.7 高亮（highlight，视图层）
- 一个共享状态（0 / 1–9 / 'xy'）；不落盘/不进 stateId；数字高亮 = 含该数字（值或候选）的格 tint + 该数字候选字 accent + 已填值 accent 环；XY = 恰 2 候选的格 tint + accent 环 + 两候选 accent；清除/0 清高亮+选区；选空格/多选保持；点已填格=切数字；填数→高亮该数；Escape 只清选区/多选。
- **视觉**：tint `.12`（比选区非主 `.16` 更浅）+ 环 2.8；高亮是「关注」不是「选中」；与选区叠加时只显一层 tint（选区优先）；不得压候选盒边框/字。
- **验收**：`highlight`/`multi` loop；选区 vs 高亮在纯白上的 tint 差 ≥0.04 或描边/形状明确（lint 可读 computed fill）；截图 4 张。

### 5.8 选区 / 多选 / peer
- 选区 tint（非主 `.16` / 主 `.26`）+ 每格 1.5 内缩圆角底 + 合并外轮廓 3.2 accent（相邻合并）；tint 在网格之下、方框之下（不盖标注色）；描边最顶；多选/长按/Ctrl/Shift 规则沿用（见 README/触控文档）；peer 底恒在 highlight/selection 之下；无选区无 peer。
- 验收：`multi`/`qa` loops；Z-01；对比（选中格内候选/白字 ≥4.5）。

### 5.9 矛盾 / 假设（既有层）
- 矛盾红：空且无合法数字 → 红框 3.2 + 红底（浅 `rgba(220,38,38,.16)` / 深 `rgba(248,113,113,.22)`），无文字；在候选字下（矛盾格本无合法候选/仅非法候选），框在候选上可见；不落盘；不做新样式。假设（旧 `assumptions`）：紫徽标 假/推 + 紫 tint/环 + 矛盾红；只读兼容，不再新增。

## 6. 组合与覆盖规则（同一格同时有多层时）
| 组合 | 规则 | 视觉结果 |
|---|---|---|
| 候选色 × 双色 | 双色覆盖网内候选色；网外保留候选色 | 网内 A/B 色，网外原色 |
| 双值 × 候选色 | 只给未着色双值候选加白；已有色的保留 | 白框不覆盖其它色；B 开启时保留已画蓝/红… |
| 双值 × 双色 | 双色网覆盖白框（网内）；网外白框保留 | 网内 A/B；网外白 |
| 候选色 × 着色 | 盒在格子着色之上；盒外露着色底 | 彩盒 + 底色；候选字仍可读 ≥4.5 |
| 链 × 候选色/双色/白框 | 链在盒之上、遮罩在链之上；盒内不穿字；盒外路线可过 | 线在盒上可见，端点在盘边，盒内字形干净 |
| 链 × 着色/高亮/选区 | 线 + halo 在其上；halo 为板底 | 线对比回到 5.08/7.32（弱/强） |
| ALS × 候选色/双色 | 候选盒在 ALS 格 tint/水印之上；X/Y/Z/目标在候选字上 | 水印在盒下；金/红标记在字上（描边/替换） |
| ALS × 链 | 链在水印上、在 X/Y/Z/目标下；组环/源环在 ALS 下?（现 groupOverlay 在 alsFg 之后） | 链穿过组格可见；徽标/环压线但不压字 |
| 高亮 × 选区 | tint 只显选区（或选 .26+.12 但不得叠 .38）；描边选区 | 选中格 = 选区底+选区边；高亮只留在未选格 |
| 高亮 × 候选盒 | 盒内字/边框变 accent，底仍盒色；不叠 tint 在字上 | 高亮 5 的候选盒看得到 accent 边/字 |
| 选区 × 候选盒 | 选区 tint 在盒下；描边在顶 | 方框保持本色；选中格有边 |
| 矛盾 × 其它 | 红框最上（除选区描边）；格无合法候选 | 红框+红底清楚；不与徽标争 |

**优先级（同格填充）**：选区 tint < 高亮 tint < 着色底 < ALS 格 tint < 候选盒（双色 > 白/候选色）< 链 < 遮罩 < 字 < 关系徽标/环 < 选区描边。
**完成定义**：任何组合都不允许「白框白底（1:1）」「弱链压红（1.5）」「白字压亮橙（1.67）」「徽标字 <8px 手机」「端点帽被 mask 盖」出现。

## 7. 色弱与深色
- 系统语义对必须过 CVD：强/弱、双色 A/B、A/B/C 组、X/Y vs Z vs 目标、分组 teal vs 蓝/橙；不达标必须登记非颜色冗余通道（实/虚、粗细、字母、形状、明度、位置）。
- 深色不是简单反色：每个 token 有 light/dark 两值；箱内字随底（双色固定深/浅底+白/深字，不随主题反转）；徽标字随底色（深色金底用深墨）；白框深色不用纯白（`#e9eef5`）；着色深色用低亮 SOFT_DARK（候选字=主字色）。
- 所有 CON/CVD 断言两主题都跑；截图证据 4 张（浅/深 × 桌面/手机）+ 关键对特写。

## 8. 响应式（手机 / 侧栏 / 桌面）
- 桌面 1280×900：比例 1.398×（viewBox 单位→px）；线宽 3.2/2.6 单位 → 4.47/3.63px；候选 16 单位 → 22.4px；X/Y 字 12.3px。
- 手机 390×844 / 侧栏 ~320：比例 0.602×；**最小屏幕尺寸**：链 强 3.4px / 弱 2.6px（non-scaling-stroke）；端点帽直径 ≥5.6px；X/Y 与 组N 字高 ≥8px（annScale 1.35–1.5）；目标字 ≥11px；删除线 ≥2.2px；候选字 ≥9px；盒间隙 ≥1.9px（3.2 单位）。
- 布局：图例/工具卡不得挤棋盘（棋盘尺寸在有无 ALS/图例时不变；手机图例折叠）；无横向溢出；触控目标（沿用触控文档 ≥44px）；320/360 不溢出。
- 验收：MOB-01/02；截图 390×844 浅/深 + 320×800 侧栏。

## 9. 性能
- 标注层变更不得让主编辑循环掉帧：切工具/选格 <16ms 级；加链/改候选重绘（含路由）在密集夹具（232 候选 + 10 链）中位 ≤100ms（趋势，用结构计数/中位，不用绝对毫秒写死；perf 门禁按仓库纪律）。
- 路由复杂度：`linkFindArc` 对每条链 O(2×127×点数×障碍)，密集时 10 链 × 200 候选 ≈ 数百万次距离计算/次渲染 → 建议：障碍按单元/网格分桶或先粗筛（bbox 预筛已有），缓存「链路几何」（links/hash/candidates 变才重算，`cacheGet` 已按 `[model, theme, opts.links, opts.linkSource, opts.linkGroupDraft, baseInfo, dark]` 缓存；注意 `baseInfo` 含 `model` 每次编辑会变 → 链几何在填数/候选变化时重算，可接受但应测）。候选盒/mask/glyph 已按 cell 缓存。
- 标注层隐藏/专注用 opacity（不重建 DOM/不重算几何，除非隐藏整层）；像素/截图只在测试。

## 10. 可测不变量与 lint 清单
见 §6.2 表（TOK/CON/CVD/Z/OCC/LAY/MOB/PIX）；规范与 lint 的对应关系：
- 每条「不得/必须」必须落到至少一个 ID；没有 ID 的句子移到「已知限制」。
- 阈值变更必须同 PR 改 spec + 测试 + 反例；`KNOWN_FAIL` 只许缩短。
- 每个标注 PR 必跑：`npm test`（静态）+ `npm run lint:annotations`（或 tool-loop 的 visual loop）+ `npm run check:tools`（语义闭环）+ 四主题/端截图对比（浅/深 × 桌面/手机）；改共享 token 时再跑 `ui-check`。

## 11. 方法论：怎么新增一个标注层（7 步）+ 评审清单
1. **定义语义与持久化**：是规则声明还是自由注解？字段名、是否进 `stateId`（注解一律不进）、快照/current-card/live/导出/草稿是否带、旧数据迁移（如旧 twoNets/假设）、清除/隐藏/重做/撤销语义、与选区/高亮关系。先写进 README 语义段。
2. **选通道**：从「底色 / 填充盒 / 线 / 环/框 / 徽标/字 / 形状」里选最少够用的；颜色从语义表取未占用含义（红=消除、金=RC、teal=分组、accent=当前、深/浅对=双色）；确定冗余通道（色弱）；查 CON/CVD 对新对是否达标。
3. **放进层序**：按 §4 选层；不允许把填充放字上、不允许在候选字上叠不透明/半透明填充；若必须替换字（如目标），声明「glyph replacement」例外并加删除线/ghost。
4. **定 token 与预算**：把颜色/尺寸/圆角/字/透明度加进 `annotation-spec`；算 light/dark 对比；算桌面/手机渲染 px（×1.398 / ×0.602，含 annScale）；算面积/间隙预算（盒/线/徽标）；图例出口（只一个，长度预算）。
5. **定默认与交互**：默认关还是开（新层默认关；已有层变更需产品确认）；一键隐藏/清除；进行中提示 ≤1；反馈文案 ≤ 一行（note）；不改 `stateId`；偏好存 localStorage 要版本化。
6. **写断言**：静态（CON/CVD/TOK）+ 几何（Z/OCC/LAY/MOB）+ 语义闭环（tool-loop 新 loop 或扩展）+ 反例 mutation；补截图（before/after 四图）与 `artifacts/annotation-visual/`；更新 `README`/`SKILL` 模式库。
7. **评审**：按下方清单过一遍；用户可见变化需产品/用户确认默认与颜色（尤其「新颜色/新常驻元素/自动变淡」）。

**评审清单（每个标注 PR 逐条勾）**
- [ ] 数字优先：我有没有让任何已填/候选字变暗、被盖、被替换？对比数值？（CON-01/02）
- [ ] 遮挡预算：新层在密格/满候选/多链/ALS/双色/选区同时存在时，线与帽可见吗？盒间隙、端点帽、弧线边界？（OCC-01–06）
- [ ] 层序：新层在 §4 的哪一层？会不会盖字/被后层盖？选区/高亮关系？（Z-01）
- [ ] 色弱/深色：颜色对 ΔE？浅/深两套都算了吗？有没有非颜色冗余？（CVD-01）
- [ ] 手机/侧栏：390 与 320 下字高/线宽 ≥ 下限？图例/面板挤不挤棋盘？无横向滚动？（MOB-01/02）
- [ ] 默认克制：新层默认可见吗？是否加了一个常驻图例/说明？能不能一键关？进行中提示是否只有一个、会自动消失？
- [ ] 语义闭环：清除/隐藏/撤销/重做/刷新/导出/导入/选区持久化/自动跟随/覆盖规则都测了吗？`stateId` 不变？
- [ ] 证据：before/after 四图 + lint 输出 + 反例红；截图归档 `artifacts/annotation-visual/`；文档/README/SKILL 同步。
- [ ] 回归：`npm test` + `check:tools`（+ `ui-check` 若动 DOM 结构）；旧的 `KNOWN_FAIL` 没增加。

## 12. 已知限制（必须诚实登记）
1. 候选色 9 色仅色相编码：黄/青柠 protan ΔE 11.4、蓝/紫 deutan 21.6；不保证色弱可辨（字仍可读）；候选色是用户自由编码，不是系统语义。
2. 链端点/徽标受候选字尺寸约束：同格相邻在满候选格仍需外凸弧；极端密格（9 候选）弧可能被迫绕行/拉长，可见长度低于目标时 lint 报警并截图说明，不静默。
3. 双色与 ALS/候选色叠加到 4 层以上时，视觉仍可能偏满（专注层/净盘是主要缓解）；不承诺「无限叠加仍清爽」。
4. 候选色 `white`（双值白框）与着色 `white`（无色）同名不同义；导出/导入/文档需醒目标注（现有 README 已写，规范再强调）。
5. 移动端 `annScale` 假设窄屏 = `matchMedia(max-width:959px)` 或 `sidebarMode`；DSH 聊天卡在桌面窄列（如 520px）时按侧栏规则走；iframe/容器查询未覆盖时以容器宽度为准（需实测）。
6. 像素级 CI 不做必须门禁（抗锯齿/字体差异）；对比/CVD 用公式与 Machado 近似，不等于真实用户测试；未做真实色弱/低视力用户评测。
7. 真机（iOS Safari/Android/触屏笔）未测；DSH 侧栏真实宽度、深色宿主主题同步未在本轮实测（本文数据为网页版 + headless Chromium `chromium_headless_shell-1217`）。
8. 性能只做定性/代码路径分析，未做帧时间/trace；密集夹具的链路由耗时需在实现 PR 里量（按仓库「不用绝对毫秒」纪律用结构计数/比值）。
9. 着色底上的红色目标/蓝/紫概率低（用户自选），CON 对「目标红 on 着色」暂记例外或加 halo 后再纳入硬红；候选色/双色在 chaos 的完整区域语义未单独审计。

## 13. 演进路线
- **P0（当前）**：方框呼吸、白框/深色徽标/着色候选字/目标-Z/选区层序 token 修正；静态 spec + 基础几何 lint。
- **P1**：链重绘（板边起止/端点帽/halo/弧边界/短弧）；移动端 annScale + non-scaling-stroke；`data-sb-layer` + 专注/净盘；完整 OCC/LAY/MOB lint + 反例 + `artifacts/annotation-visual/`；本规范落 `docs/annotation-visual-spec.md`。
- **P2**：ALS 徽标位置/图例折叠；候选色色弱次级编码（可选）；像素抽检 `--pixel`；DSH 侧栏 300–360 宽专测；性能缓存/路由分桶；标注透明度/密度偏好（克制/标准/详细三档）；chaos 区域/边界标注专项审计。
- **长期**：把「标注视觉」并入发布前 QA 清单（每次用户可见标注变化跑 annotation-lint + 四图）；（可选）用户可导出色弱/高对比主题；与 sudoku.coach 等外部界面的习惯对齐评审（不搬资源）。

---

## 8. 落地切分：本 session / 下一两 PR vs 长期

**建议本次会话（或紧接着的 PR-A，约 1 天，风险低、可独立回退）**
1. `annotation-spec` + `web/test/annotation-spec.test.mjs`：CON/CVD/TOK 纯函数测试；先以当前 token 跑出红基线（expected-red 列表：weak-on-fill、dark badge、white border、cand-on-fill、target tint），修完整改。
2. 渲染 token 修复（`client.js`）：P0-1 方框尺寸 helper 三处统一；P0-3 白框/深色 X/Y/着色候选字/目标-Z；P1-1 选区 tint 下移 + 高亮/选区透明度区分。约 10–15 行改动 + 常量；`tool-loop-check` 应全过。
3. `web/scripts/annotation-lint.mjs` 或 tool-loop 新 loop：先落 Z-01（层序）、OCC-01（gap/覆盖）、CON 读 DOM 实际值、MOB-01（当前红 → 修复后绿）；OCC-02/03/04 随 PR-B 链重绘一起转绿。
4. 证据：`artifacts/annotation-visual/`（before/after 浅/深/桌面/手机；用真实构建，不是 mock）；`web/README.md` 增小节；`SKILL.md` 模式库追加一条。

**PR-B（约 1–1.5 天）：链重绘 + 移动端 + 专注层**
1. 链：trim 起止 + 端点帽 + halo + 弱链色/宽 + base 弧边界/避让/短弧；端点帽/ halo 不带 `data-sb-link*`（或新增 `data-sb-link-cap`/`data-sb-link-halo` 并更新测试）；`probe3` 指标目标见 §5 P0-2。
2. 移动端：`non-scaling-stroke`（先实测 dash 行为）+ `annScale`（`matchMedia`/`sidebarMode`）；MOB-01 转绿。
3. 图层：`data-sb-layer` 包组 + 专注/净盘开关 + 持久化；LAY-01；截图四图（链模式/ALS 模式/净盘）。
4. 完整 `annotation-lint`（OCC-02/03/04/05、Z、LAY、MOB）+ 反例 4 条 + 文档 `docs/annotation-visual-spec.md`（§7）+ 截图归档。
5. 若时间允许：ALS 徽标位置/Z 圆形/图例压缩（P2-1）。

**长期/暂不做**
- 候选色次级编码/色弱主题、像素 CI 门禁、性能分桶缓存、chaos 区域/边界专项、DSH 侧栏真机、标注密度三档偏好、外部 UI 对照评审。
- 不做的：新增默认常驻的图例/说明行；把候选色改成只改字色；把选区/高亮合并成同一状态；默认关掉双值/自动跟随（用户既定流程）；为「更好看」放大/加粗所有标注（与「不遮」冲突）。

**需要产品/用户拍板的 4 个取舍**
1. 选区 tint 下沉 + 非主选 .16/高亮 .12（或选区改紫灰系）——是否接受与高亮区分方式变化？
2. 「专注当前层」默认开还是关？自动淡化其它层（可关）是否可接受？UI 放 tabs 行还是 info 行（手机 8 tabs 已满）？
3. 双值白框深色改 `#e9eef5`（不再纯白）、浅色边框加深（.56）——「白框」语义是否仍成立？
4. 候选色 9 色是否接受「色弱仅警告、不强制次级编码」；长期是否要图案/双轨？

---

## 9. 附录：证据清单与复现

- **截图索引**（`/tmp/sudoku-work2/pattern-research/shots/`）：
  - 审计/单层：`00/01-base-board`、`02-layer-bilocal`、`03-layer-two-nets`、`04-layer-candcolor-two-nets`、`05-link-same-cell-dense`、`06-layer-links-all`、`07-links-masks-off-experiment`、`08-als-draft`、`09-layer-als-only-on-dense`、`10-dense-highlight5`、`11-dense-highlight5-multiselect`、`19-fills-highlight5`、`20-candcolor-9palette`、`21-candcolor-9palette-plus-bilocal`、`22-...-dark`。
  - 密集整页/板：`12-dense-desktop-light-full`、`13-dense-desktop-dark-full`、`14-dense-desktop-dark-board`、`15-dense-mobile-light-full`、`16-dense-mobile-light-board`、`17-dense-mobile-dark-full`、`18-dense-mobile-dark-board`、`23-candcolor-dark-full`、`24-mobile-legend-viewport`。
  - mock before/after：`30/31`（before 浅）、`32/33`（after 浅）、`34/35`（before 深）、`36/37`（after 深）、`38/39`（before/after 手机）。
- **数据**：`metrics.json`、`probe3.json`、`contrast.json`、`probe2.log`、`capture.log`、`mock.log`；`calc.mjs`（建议值对比）。
- **脚本**：`driver.mjs`（复制自 `web/scripts/tool-loop-check.mjs` 的 Chrome/CDP/Page 驱动，指向本地 dist）、`capture.mjs`、`probe2.mjs`、`probe3.mjs`、`probe4.mjs`、`mock.mjs`、`contrast.mjs`。运行：`CHROME_PATH=/Users/penglingwei/.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell node <script>`（随机端口 + 临时 profile；只读仓库）。
- **关键复现口径**：箱尺寸/间隔 = `getBBox`；链遮挡 = `getPointAtLength` 1 单位采样 vs mask/value/candidate `getBBox`（`probe3.json`）；层序 = overlay 子节点下标；手机尺寸 = `getBoundingClientRect` / `scale = boardW/578`；对比/CVD = `contrast.mjs`（WCAG + Machado 2009 + ΔE76）。
- **落 PR 时**：把 `shots/` 精选（before/after 四图 + 关键特写）复制到 `artifacts/annotation-visual/`，脚本按仓库习惯放 `web/scripts/`（共享驱动抽到 `web/scripts/lib/`），数据 JSON 一并归档。
