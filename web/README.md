# 数独网页版 · sudoku-board web

> 在线地址：<https://penglingwei.github.io/sudoku-board-dsh/>  
> 源码：本目录 `web/`（静态页，无后端、无运行时外链资源）；页面核心就是 DSH 插件  
> `dsh/plugins/sudoku-board/client.js` 里的 `BoardCard`（`sidebarMode` 常显工具条）加一层网页外壳。

## 功能

- 完整标注编辑器：**填数 / 候选 / 着色 / 高亮 / 链（含分组超X链）/ 候选色 / 双色（强关系网）/ ALS / 自动1 / 双值 / 多选 / 统一时间轴与撤销 / 重做**，与聊天卡片同一套客户端逻辑。
- **自带 70 道经典 9×9**：原 10 道高难题（宗师练习③–⑤、地狱练习①–⑤、炼狱练习①–②）+ **10 道「奇趣」精选（Nx36–Nx45，2026-12-25）**——每题一个看家技巧（10 题主看家技巧各不相同：基础染色、XY链、X链、剑鱼、带鳍剑鱼、唯一矩形 II、BUG+1、显性四数组、摩天楼〔22 给定·全库最少给定〕、带鳍水母），技巧丰富不重复、无强制链/试数 + **10 道「硬核」（Nx46–Nx55，2026-12-26）**——按默认「全标 + 双值 + 自动1」实际开局验收：自动落子后已知数只 25–31（留 50–56 格）、随后仍需 8–15 步硬技巧、6–9 类、0 步基础染色、≤4 条 XY链、无强制链/试数 + **10 道「硬核第二弹」（Nx56–Nx65，2026-12-27）**——同低开局口径：自动落子后仍只 25–31 已知，随后 8–12 步硬技巧、6–9 类、0 步基础染色、1–3 条 XY链（含带鳍水母/BUG+1/UR1+带鳍剑鱼等少见组合；10 个主看家技巧互不相同）+ **10 道「硬核第三弹」（Nx66–Nx75，2026-12-29）**——7 道有趣逻辑硬核（SE 5.4–6.8：带鳍剑鱼/WXYZ翼/BUG+1/X链/第二类唯一矩形/摩天楼/强链环）+ 3 道 7+ 示例（Nx73/74 强制链 8.5、Nx75 回溯 9.9）+ **10 道「硬核第四弹」（Nx76–Nx85，2026-12-31）**——10 道纯逻辑有趣硬核（SE 5.4–6.8 / 体验 6.5–9.2 由易到难；0 强制链/0 回溯；含 K=23、K=24 两题自动1 零落子冷开局）+ **10 道「硬核第五弹」（Nx86–Nx95，2027-01-01）**——10 道纯逻辑高难有趣硬核（SE 6.8–7.1 / 体验 8.4–9.5 由易到难；0 强制链/0 回溯；全 10 题 SE ≥6.8，最高 SE 7.1 强链环×6；含 K=27 冷开局与 23 给定）；只带题面与元信息，**不含答案/技巧路径/一招格统计**。
- **关卡卡片选择器（2026-12-24 新增）**：顶部不再用浏览器原生 `<select>`，而是一枚自定义关卡触发按钮（难度色点 + 当前关卡 + 编号/给定数 + 展开箭头）；点击弹出「选择关卡」卡片弹窗：
  - **多行多列卡片网格**：`repeat(auto-fill, minmax(160px, 1fr))`（桌面 780px 弹窗内 4 列；手机 2 列；更窄自动 1 列），每张卡片显示编号（`Nx25`）、关卡名（`宗师 ③`）、给定数/类型（`24 给定 · 经典 9×9`）、难度点（宗师 3 / 地狱 4 / 炼狱 5 / 奇趣 5 / **硬核 6**，普通档共 5 点、硬核 6 点）与难度色条（宗师蓝 / 地狱橙 / 炼狱红 / 奇趣青绿 / **硬核品红** / 自定义紫）；当前关卡有强调边框 + 浅蓝底 + 右上角 ✓。
  - **按难度/系列筛选**：`全部 / 宗师 / 地狱 / 炼狱 / 奇趣 / 硬核 / 自定义` 胶囊 chip，带数量（70 题时：全部 70 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10 / 硬核 50）；选中「奇趣」时弹窗副标题追加说明「奇趣 = 技巧看点精选（鱼/翼/唯一矩形/四数组/双色链…）」，选中「硬核」时说明「硬核 = 按默认 全标+双值+自动1 开局验收：自动落子后已知数 23–31、仍需 8–15 步硬技巧、0 步基础染色」；自定义题导入后自动出现「自定义」chip 与卡片（`DIY`），可在内置题与自定义题之间来回切换。
  - **为题目增多设计**：卡片网格自动换行；弹窗 `max-height: min(86dvh, 720px)`，头部/筛选/底部固定、中间网格区域独立滚动（`overscroll-behavior: contain`）；**30 题实测（2026-12-26）**：1366×768 下弹窗 780×660、4 列 × 8 行，网格区 464 可见 / 950 总高，内部滚动 486px 可滚到最后一张 Nx55；筛到「奇趣」10 题 = 4 列 × 3 行（360/360）一屏放下；筛到「硬核」10 题 = 4 列 × 3 行、弹窗 780×556、360/360 一屏放下；390×844 弹窗 366×820、2 列 × 15 行、内部滚动 600/1656；「硬核」筛选 2 列 × 5 行、弹窗 366×810、556/556 一屏放下；筛选与数量全部由 `puzzles` 动态计算，不写死题数（旧 10 题时 4×3 一屏放下、11 题在 1024×600 触发滚动的行为保持）。
  - **做过标注（本地缓存）**：有本地编辑进度的题在卡片上显示 `做过` 胶囊（难度色点 + 文字）、`已填 N/81`（有候选时追加 `· 候选 M`）与卡片底部 2px 进度条（按已填/81 比例）；`aria-label` 同步播报；弹窗副标题追加 `· 做过 N 道`；筛选区自动出现 `做过 N` 胶囊（只显示有进度的题），全部重置后自动消失。进度缓存存 `localStorage['sudoku-board-web:progress:v1']`（`{puzzleId: {edited:true, filled, candidates, updatedAt}}`），随每次编辑/撤销/重做实时更新；刷新/重开保留；`重做` 回到题目最初或撤销回初始态时该题标注自动移除；重新导入自定义题会清掉旧 `DIY` 标注。
  - **交互**：点卡片立即切换并关闭（底部 toast `已切换：…`）；`Esc` / 点遮罩 / `×` 关闭；打开时焦点落到当前关卡卡片；底部不再有「随机一题」（续二十二 22:47 去掉，避免误点换题丢进度）；筛选状态每次打开重置为「全部」；切换后草稿/进度按题保存不变。
- **续五十三（2027-01-02 下午 · 选关卡片「做过」/✓ 被裁切：卡片重排 + UI 可见性闭环 `uivis`）**：用户 13:05「“做完”这个按钮看不到了…题目面板更新了…UI 没有闭环检测没检测到」→ 线上复现：选关卡片右上角同时挤 体验+SE+做过+✓（~172px > 177px 卡内容宽 150px），`overflow:hidden` 把「做过」裁成一条紫边、✓ 不见；360 手机连普通卡 SE 也裁。修：`web/src/app.js` 卡片重排（顶行 编号+✓ / 做过；体验+SE 独立一行 `.level-card-ratings`；做过胶囊浅底+描边）＋ `web/styles.css`；新增 E2E 第 48 条 **`uivis`（19 checks，~30s，`npm run check:uivis`）**：70 卡 × 1280/1024/390/360 逐元素内容盒审计 + `elementFromPoint` 命中；顶栏无横向溢出；完成态「完成卡」按钮多视口可见可点 + 完成卡弹层行动按钮视口内/可滚到。旧线上反向验证 **FAIL 5/19**、新构建 **PASS 19/19**；`picker` 21 / `finishcard` 11 / `timerfinish` 16 / `qa` 23 保持；证据 `artifacts/r53-picker-done-badge/`。
- **续五十二（2027-01-02 上午 · 翼家族全量排查：Y/XYZ 惰性 + WXYZ/混合多选并集）**：`lib/techniques.mjs` `detectYWing`/`detectXYZWing` 增惰性匹配（`inert:true`，说明列出不能放公共候选的格；`includeInert` 才报，find/nextStepHint/solver 仍 active-only）；`lib/logic-tools.mjs` 翼家族 `strictInstanceOk`/`wingCovered`/评分块：显式选区整只触发的翼（Y/XYZ/WXYZ 全选；W 选双值格对或全选 4 格）互相并入 `wingCovered`，命中实例**全部保留并并集删数**（旧版只留一个技巧：WXYZ 4 格常被 XYZ/Y/W 顶替丢 WXYZ 删数、多条 WXYZ 与 Y+XYZ/W+WXYZ/Y+W 混合选 miss 或丢删数）；active 优先于 inert（选惰性 W 对时若另有 active 翼靠显式选区成立仍报 active；R49/R50 的 inert+双色网注释边界不变）；惰性 Y/XYZ 3 格全选报 inert「成立但无可排除」，2 格/多选无关格仍 miss。测试：`techniques.test`（惰性 Y/XYZ）、`logic-tools.test` 7 组（Nx26 WXYZ 4 格/选候选、两条 WXYZ 8 格、Nx79 Y+XYZ、Nx76 惰性 Y、R22 ring 惰性 XYZ、r27 W+WXYZ、Nx36 XYZ+待删格重叠）、E2E `r52` 16 checks；审计脚本/结果见 `artifacts/r52-wings-audit/`。**Before** main `8152ec18d737` → **After** 本批（PR #79；合并部署后 live-after 见 `artifacts/r52-wings-audit/`）。
- **续五十（2027-01-01 晚上 · Nx76 858a5812：r2c3:8↔r2c4:8 同数字端点 XY链 + W 翼多选/多强链）**：`lib/techniques.mjs` `detectXYChain` 的 dfs 在 `other === startDigit` 时 evaluate 收尾后继续沿 `startDigit` 延长（≤7 边）→ 同数字端点 XY链 `r2c3[7,8] → r8c3[7,8] → r8c5[7,8] → r7c4[3,7] → r2c4[3,8]` 成立，选 `r2c3:8+r2c4:8` 点「数链」→ 预览 XY链 删 `r2c8:8、r2c9:8`（旧版 miss），执行 114→112、撤销回 114；数环（双色网 `r1c4:7` 强链环 删 `r1c4:2、r2c8:8、r2c9:8、r9c5:6`）不变。`lib/logic-tools.mjs` 翼严格选区预计算 `wingCovered`（两双值格都被显式选中的 W 翼 模式∪待删格）：六个 `{7,8}` 双值格（选格或选 8/7 候选）点「翼」→ 预览 W 翼 删 `r1c2:7、r2c7:7、r2c9:7`（旧版 miss），执行 114→111、撤销回 114；惰性 `r1c6+r2c6` + 两条强链 6 格 → inert W 翼（0 删数）；`coverCells` 只对本次选区触发的实例生效（防双色网注释把 active 翼顶进来）；R28 摩天楼 / R32 `r9c9` / R49 `r1c7+r7c8` 边界仍 miss。同数字端点延长只在有显式选区时启用（整盘 find / 求解器 / SE 基线不变，Nx73 7+ 定位与 SE 8.5 保持；fallback 仍用 `r34-nx73-stalled`）。E2E 新增 `r50` 7 checks + `r50w` 8 checks；全量 46 loops / 791 checks；证据 `artifacts/r50-nx76-xychain/`。
- **续四十九（2026-12-31 傍晚 · Nx73 9fe11230 的 W 翼核查 + 惰性 W 翼识别）**：`lib/techniques.mjs` `detectWWing` 增惰性 W 翼匹配（`inert:true` + `pair:[A,B]`；说明列出无候选的共同可见格；默认/`findAllTechniques`/`nextStepHint` 仍只取 active）；`lib/logic-tools.mjs` `strictInstanceOk` 惰性 W 翼要求两个双值格都被选中（或 4 格模式全选）、额外未填显式格在 4 格内，且惰性实例不参与翼聚合格（保留「摩天楼 4 格 / WXYZ 3 格」不被无关 W 翼顶替的边界）；`preferMatches` 惰性 W 翼覆盖按「两个双值格都选中」计（fast-think：选 `r1c7+r7c8` 不误报成立，`foundElsewhere` 指向 `r1c6+r7c8`）。Nx73 当前盘面：`r1c7+r7c8` 不构成 W 翼（无 4/7 强链连接）→ miss；真正成形的是 `r1c6+r7c8`（7 强链 r2c4–r7c4；共同可见格 r1c8/r7c6 已填）→ 选 `r1c6+r7c8`（或 4 格）点翼 → `成立但无可排除：W-Wing`、0 删数、时间轴 `逻辑工具：翼（W翼） · 成立但无可排除`；下一步提示仍隐性数对（第 7 列/第 3 宫 r2c7/r3c7={3,8}）。E2E 新增 `r49` 7 checks；全量 44 loops / 776 checks；证据 `artifacts/r49-nx73-wwing/`。
- **续四十七（2026-12-30 晚上 18:40 · Nx66 数字 4 带鳍三剑鱼：只选鱼身（漏两片鳍）也命中删 r2c5:4）**：`lib/logic-tools.mjs` `strictInstanceOk` 鱼分支放宽——带鳍鱼：鱼身（非鳍格）全选 → 鳍格 0..n 个未选都认；鱼身漏 1 格仍须鳍格全选（R26 语义）；鱼身漏 ≥2 格不认（不自动补全半条鱼）；普通鱼仍要求整条鱼在所选格内。Nx66 用户选区 8 格（6 鱼身 + r3c7 + 已填 r9c9）→ 旧版只报 inert 带鳍 X翼；现在命中「带鳍三剑鱼」删 r2c5:4（候选 143→142，撤销回 143）；4 格仍 inert、2 格仍 miss。`web/test/logic-tools.test.mjs` 加 Nx66 断言 + `web/test/fixtures/r47-nx66-fish.json`；E2E 新增 `r47` 6 checks；全量 **43 loops / 768 checks**；证据 `artifacts/r47-nx66-finned-fish/`。
- **续四十六（2026-12-30 下午 16:06 · Nx65 同格非双值格 AIC/异数环 + 预览保留选区 + 数链须显式选区）**：`lib/logic-tools.mjs` `findAicMatches` 允许「同格且候选 >2」的端点对（双值格仍排除）→ r8c6:1+r8c6:4 异数链删 r8c6:6；`ringAlreadyActive` 改逐实例（有删数且严格匹配选区才压制异数环）；评分加 `activeBonus`/`sameCellAicBonus`，同格端点对跳过 `simpleExplains` → 异数环删 r1c6:6/r7c6:1/r8c6:6（8 链/5 格）；`87-board-card.js` 预览/取消保留选区、执行才清选区（再点结果一致），数链须显式选区（空选区+双色网 → need-selection；数环保留注释兜底）；`web/test/logic-tools.test.mjs` 加 Nx65 断言 + `web/test/fixtures/r46-nx65-fd534ac9.json`；E2E 新增 `r46` 9 checks；全量 **42 loops / 762 checks**；证据 `artifacts/r46-nx65-aic-ring/`。
- **续四十五（2026-12-30 下午 15:07–15:49 · 预览执行按钮 + 已执行状态 + 取消跳转 + 数环/翼预览 + 逻辑键难度排序 + 链预览只画相关链）**：`75-render-ui.js` 预览态极简命中 `[data-sb-logic-hit-mini][data-sb-logic-hit-status="preview"]` 改为真 `<button class="logic-hit-mini logic-hit-exec">`（不覆写底色/边框 → 继承通用白底 tile 规则，与前面工具键同款；内嵌 `.logic-hit-exec-go` 蓝色「执行 ▶」胶囊 + aria「执行：X（点一下直接执行删数）」）；`87-board-card.js` 预览执行结果打 `fromPreview:true` → 绿色「已执行：X ✓」`status="executed"`（`role=status`、`aria-live`、无 `data-sb-tool-execute`）；非预览状态不再绑 `onClick/role/tabIndex`（移除 `showMiniResult`），点击/Enter 不滚动；`styles.css` 新增 preview/executed/hover/dark/手机规则；`logic-tools.mjs` `chainPreview` 扩展到 `rings`（X环/强链环/异数环：links+patternCells+elims）与 `wings`（Y翼/XYZ翼/W翼/WXYZ翼：patternCells+elims）；`87` 预览分支 `isPreviewTool` 覆盖 chains/rings/wings、文案/反馈按家族区分、取消/撤销预览文案通用化；`76` 结果卡 pill 已执行 + 预览提示按家族（链/环/翼）；`75` 逻辑键按难度排序 `TOOL_FAMILY_RANK = ['remainders','subsets','fish','wings','unique','chains','rings']`（ALS/清空所选最后；行1 剩余/数对/鱼、行2 翼/唯一解/数链、行3 数环/ALS/清空所选）。E2E：`r37` 14、`logicsel` 36→39（异数链/数环/翼预览→执行→已执行→撤销）、`v1tools` 32、`testdev` 顺序断言更新、`recordimport` 14、`alswxyz` 14；`client.js` 重建（643KB）； 另修 15:49「数链画出无关链」：`buildChainPreview(techniqueMatches, previewKept)` 贪心只取覆盖新增删数/填数的实例（非分组→更短→原顺序），`87` 预览取 `chainPreview.patternCells` 且 `boardLinksSvg = previewLinksSvg.length ? previewLinksSvg : visibleLinks`（预览链不叠用户旧链）；Nx34 全选候选 6 链/9 模式格 → 3 链/4 模式格。已上线：PR #71 → deploy `52708759939` success（41 loops / 753 checks），live `fc3bda80e1e7`；线上复测通过（`artifacts/r45-execute-button/live-after/`）。
- **续四十–续四十二（2026-12-30 下午 · 数链/数环拆开 + 命中即执行 + 执行/撤销清标注）**：`LOGIC_FAMILY_TOOLS` 新增 `rings`（数环，members x-cycle/strong-ring；`aic-ring` 仅在 rings 触发）；`chains` 仅 single-chain/xy-chain（开口链），AIC open 仍 chains；`filterChainEndpoints` 把数链删数限制为「同时与首尾两端冲突」（AIC 用 endpoints、chain/links 首尾；XY链端点数字=elimination digit）；显式填格/环格+注释时 chains 不再回退注释网；UI 8 逻辑键 3×3 + 极简命中整行（`75-render-ui`/`web/styles.css`）；预览极简标签 `命中：X` 本身是执行按钮（`data-sb-tool-execute="mini"` → `handleLogicExecute`）；ALS 查看态仅 `命中：ALS-XY-Wing`（`als:execute`）；执行后清 notation（`clearLogicPreview`/ALS 清空），预览未执行按 Z 取消识别、执行/ALS 推断后按 Z 撤销并清标注（`87-board-card` handleUndo/handleLogicExecute/handleAlsExecute）。测试 `logic-tools`/`logic-selection-matrix` 79/79/`classic`/E2E `r37` 14、`logicsel` 36、`v1tools` 32 等；证据 `artifacts/r40-ring-execute/`。
- **续三十九（2026-12-30 下午 · WXYZ-Wing 难度调研与 SE 权重修正）**：`SE_WEIGHTS['wxyz-wing'] 4.6 → 6.4`（高于 `simple-coloring 5.0`、`x-chain 6.0`，低于 `xy-chain/x-cycle 6.5`、`strong-ring 6.8`、AIC 7.0），`SE_LADDER` 移到 X链之后；依据 SudokuWiki（Simple Colouring Tough / WXYZ Diabolical / AIC Extreme）、数道场（WXYZ 关卡9 紫带 = 简单着色 = X链；XY链 关卡10；AIC 关卡12 黑带）、HoDoKu（基础翼无 WXYZ）；重算 `src/se-ratings.js` 与 `lib/puzzle-catalog.mjs`（18 题上调：Nx36 4.6→5.4、Nx57 6.0→6.4、Nx32/Nx26/Nx37/Nx59/Nx62/Nx69/Nx61→6.4、Nx66/67/68→6.5、Nx46/63→6.5 等）；`finish-card` WXYZ 4.6→6.4；测试 `se-rating`/`finish-card`/`puzzle-switch`/E2E picker 同步。
- **续三十七/续三十八（2026-12-30 中午 · 逻辑工具执行/预览 + 求解器提示图）**：① ALS 查看/构建工具条新增「执行」（`als:execute`）把 `als.targets` 候选真正删掉（一步时间轴、可撤销、标注保留 ghost）；② 数链命中先预览——盘面画链 + 模式格框 + 待删红框/红线，结果卡「待执行」+「执行 / 取消」，点执行才删；③ 基础链型只报摩天楼/双线风筝/起重机/X链（不再 X链+1），并按用户手画强/弱链（含分组端点）与候选色/双色网做相关性加权（画了分组 X链只报 X链）；④ 其它工具命中的未标记待删候选以幽灵红框/删除线标出并计入删数清单，不再「有策略无删数」；⑤ 求解器下一步提示改为九宫格标注图（`web/src/hint-image.js`：蓝框技巧格、红框/红线待删、绿框/绿字可填、强/弱链、试填错误红框、浅/深色），保留文字/复制并新增「保存提示图」PNG；`nextStepHint` 附带 `links/chainDigit/units`。测试：`web/test/hint-image.test.mjs`、`web/test/logic-tools.test.mjs`（严格链名/标注加权/分组链只报 X链/幽灵）、`web/scripts/tool-loop-check.mjs` 新增 `r37` loop 12 checks、`solver` 17 checks。
- **续三十六（2026-12-30 上午 · 右边栏对齐第一批）**：右边栏插件（`dsh/plugins/sudoku-board/src/90-sidebar.js` + `index.js`）新增「选择题目」（Nx01–Nx65 目录 + 9 等级/做过/全部 chips + SE 参考分 + 已填/候选/进度条 + 随机一题 + 当前题标签）；`POST /sudoku-board/puzzle` 切题写 current-card（`puzzleSwitch:true`）+ sidebar/live 镜像，其他设备跟随；每题目 base 存档 `puzzle-progress/<id>.json`、草稿 scope `sidebar:<puzzleId>`、旧草稿迁移、切题跳过期守卫（返回恢复 marks+timeline）、重做清存档；`sudoku_board action=puzzle`（别名 `switch-puzzle`）；新 `lib/puzzle-catalog.mjs`（`scripts/gen-puzzle-catalog.mjs` 生成 65 题 + SE 参考分）、`test/puzzle-switch.test.mjs`；Harness 侧栏 13 项 + 截图 `artifacts/r36-sidebar-picker/`。本批未改 `web/src/*`（仅 update-notes/changelog/E2E update-notes 断言随批次更新）；网页端功能不变，右边栏其余对齐项（计时/完成卡/求解器/导入导出/说明/更新说明/部署 Prompt/逻辑工具页签）下一批；12-30 11:57 新需求列续三十七。
- **续三十五（2026-12-29 19:56 反馈）**：① **完成卡**：新增 `web/src/finish-card.js`（纯函数 `buildFinishCard({entries,current,puzzleId,puzzleLabel,puzzleLevel,givens,timeMs,siteUrl})` + `parseLogicLabel`/`classifyManualFill`）：重放时间轴（撤销/重启/回看；撤销：重启恢复重启前栈）→ 按本局实际技巧取最大权重（逻辑工具标签解析、自动1、手动填数分类：唯一余数 1.0/排除法 1.2–1.4/非单数=假设·试填 8.5；ALS 6.5、异数环 7.0、剩余 2.2–2.6）；题目 SE：内置 `seRatingFor`，自定义用 `seRate` 现场估算；对比结论（更高阶/更简洁/相当/手动/无评分）+ 分享文案 + 计分说明。`app.js`：`finishCardOpen`/`finishShareNote` + `finishCard` useMemo（读 `liveStateRef.history`/`base.givens`/`timerElapsed`/`active`）；`syncTimerCompletion(solved, autoOpen)` 在 0→1 完成时自动弹卡（mount/switch/刷新/切题传 `autoOpen=false` 不自动弹）；完成态计时条加「完成卡」重开按钮（`data-web-finish-open`）；`shareFinishCard`（navigator.share 或 `copyText` 分享文案）；弹层 `data-web-finish-modal/card/title/time/puzzle-diff/user-diff/verdict/technique/compare/share/close/x`，header inert、Esc、焦点、手机适配；`styles.css` `.finish-*` + `.timer-finish-open`（深浅色）。② 测试：`web/test/finish-card.test.mjs` 8 组（接入 npm test）；E2E 新增 `finishcard` 11 checks；`timerfinish` 14→16 checks（自动弹卡/刷新不自动弹/完成卡入口）；全量 40 loops / 725 checks / 0 failed。Before=线上续三十四 `d567b2266444` / After=本地续三十五 + live-after；`artifacts/r35-finish-card/`。
- **续三十四（2026-12-29 19:03–19:07 反馈）**：① **完成题目自动停止计时（只停表，不灰盘/不继续）**：`app.js` 新增 `timerFinished`（与 `timerPaused` 分开）+ `syncTimerCompletion`；`handleEditorState` 用 `isBoardSolved(ed.values)` 检测 81 格全对 → 冻结用时/保存/显示「已完成」/按钮禁用，不写 paused、不出灰盘/「继续」；完成态后台切换不暂停；撤销/改盘回未完成自动恢复累计（不重置）；mount/switch effect 在计时基准初始化后按当前盘面重新同步（刷新已完成盘面仍停表）；暂停按钮语义不变（灰盘 +「继续」）。`styles.css` `.timer-bar.is-finished`（浅绿胶囊 + 禁用按钮，深浅色）。② **数独求解器 = 当前盘面下一步提示**：新增 `web/src/next-hint.js`（纯函数：`nextStepHint({values,candidates,givens})` + `isBoardSolved`/`checkBoard`/`legalCandidates`）：结构校验（重复/矛盾格）→ 试填与唯一解不符（指出试填格、不泄露正确数字）→ 已完成 → SE 参考阶梯（`SE_LADDER`/`detectTechnique`，autoCandidates missing + cleanCandidates）第一个成立技巧（填/删清单 + explanations）→ 7+ 逻辑卡死回退唯一解一格 → 无给定不硬猜；`openSolver` 读 `liveStateRef` 当前 `editor.values/candidates` + `base.givens`（不再按题目给定吐完整解）；弹层改为技巧/理由/填删 chips（`data-web-solver-result=hint|fallback|wrong|done|invalid`、`data-web-solver-place|elim|wrong`、`data-web-solver-technique`），移除 `data-web-solver-cell` 完整解网格与「复制完整解」→「复制下一步提示」/「复制提示」；帮助/说明/逻辑面板文案同步。③ 测试：`web/test/next-hint.test.mjs` 9 组（接入 `npm test`）；E2E 重写 solver loop（13 checks）+ 新增 timerfinish loop（14 checks）；全量 39 loops / 712 checks / 0 failed。Before 线上续三十三 `519d49520dc8` / After 本地续三十四 + live-after；证据 `artifacts/r34-timer-solver/`。线上：`d567b2266444`（20:20 CST 起；PR 合并 `d567b22664447ceacf7e92bed292e6480293ca17` → deploy [`52517347459`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52517347459) success；live 复测 14/14 与本地 After 一致）。
- **续三十三（2026-12-29 16:53–17:26 反馈 + 产品测试）**：① **grouped 单数链不限 3 链**：`lib/techniques.mjs` 3/5/7/9 链、从所选格聚焦（两端都须落在所选格；分组端点选其格）；`r4c2:9+{r7c3,r8c3,r9c3}:9` → 5 链删 `r5c3:9`；`r4c2:9+r9c5:9` 同端点 3 链 + 5 链（仍删 `r9c2:9`）；只选中间格/单候选/错数字不硬凑。② **10 道硬核第三弹 Nx66–Nx75**：内置 **50 题 / 硬核 30 道**（Nx46–Nx75）；7 道有趣逻辑硬核（5.4–6.8：带鳍剑鱼 / WXYZ翼 / BUG+1 / X链 / 第二类唯一矩形 / 摩天楼 / 强链环）+ 3 道 7+ 示例（Nx73/Nx74 8.5 强制链、Nx75 9.9 回溯）；`se-ratings.js` 50 题 4.5–9.9；`puzzles-extra.js` 读 hard2+hard3 两个 bank（20 题）。③ **Nx58 5/7 强链环**：`detectStrongRing` 2 格双数字环（等价隐性数对；用户画链或选两格/4 候选）→ 数链删 `r1c8:2、r4c8:8`（Before 未命中；无用户线索整盘由数对报，不重复）。④ **Nx58 r6c3 异数环**：`logic-tools.mjs` `findAicRingMatches`（`aic-ring`）：同格选 ≥2 候选且该格候选 >2 → 强-弱交替偶环 ≤16 → A/B 异色删同时见两色；选 `r6c3:5+r6c3:1` 删 `r4c6:7、r5c1:8、r6c3:2、r6c3:9`（Before 只报 X环无可排除）；强链环/X环活动删数时不抢答。⑤ **产品测试修复**：桌面右列改为与棋盘顶对齐（BUG-1 反馈 3s 清空/结果卡/时间轴不再移动按钮；`jump-repro` cardTop 104→104）；旧结果卡随撤销/重做/回看/手动编辑/新选区/切页签清空；chains 整条 X链 full-cover 评分（Nx55 s16 不再被 XY链 顶替、删 `r4c1:4`）；选格+格内错候选容忍；`.status` toast `pointer-events:none`（不再吞第 9 行点击）。已知边界：WXYZ 待删格（PB-1）、显性四数组报三数组、强链环点节点候选被异数链抢先、多实例多选多删但合法（待定调）、Nx35 不在内置（文案已写 `Nx25–Nx34、Nx36–Nx75`）、真机触摸未手测；证据 `artifacts/r33-hard3-rings-toolbar/`。
- **续三十二（2026-12-29 15:16–15:36 反馈）**：① **W-Wing 选区**：`dsh/plugins/sudoku-board/lib/logic-tools.mjs` `strictInstanceOk` 新增 `filledCells`（由 `state.values` 构造），wings 分支显式格先滤已填/给定格（`r1c5` 已填 3 不再否决 `r3c2`/`r5c3` 的 W 翼 → 删 `r1c3:5`）；WXYZ 仍要求 4 格模式全在显式未填格；无关未填格仍 miss。② **分组单数链**：`lib/techniques.mjs` `groupedSingleDigitChains` + `detectXChain`（`board.includeGrouped`：有选区/严格模式才启用；只做 3 链）；`logic-tools` 严格显式路径传 `includeGrouped: true`。③ **同数字端点 AIC**：`findAicMatches` 允许同数字不同格端点（需链含异数字节点且非全双值格，否则归 XY链）；`findAicBetween` 只在 ≥3 节点接受目标。④ **ALS 完全自动化**：`src/87-board-card.js` `changeMode('als')` 不再进构建器，有选区直接 `inferAlsXyWing`，失败/无选区只反馈留原页；`handleAlsClear`/effect 回退 `fallbackMode`（classic 也回退）。⑤ 测试：`web/test/logic-tools.test.mjs` 新增续三十二块 + `test/fixtures/r32-wwing-state.json` / `r32-chain-state.json`；E2E `als` 7、`alswxyz` 14、`hlsw` 106、`hlclick` 57、`toolkeys` 13、`testdev` 37、`update` 21；全量 38 loops / 690 checks；证据 `artifacts/r32-grouped-aic-als/`。
- **续三十一（2026-12-29 14:21 用户选 SE 评分）**：内置 40 题显示 **SE 风格参考分**（1.0–11.9，按最难技巧权重 + 0.1×多用次数−1，自算非官方）：`src/se-rating.js`（逻辑阶梯 + 权重表 + 强制/回溯兜底）+ `scripts/gen-se-ratings.mjs` → `src/se-ratings.js`（范围 4.5–6.7；Nx36=4.6 WXYZ、Nx57=6.0 X链、Nx25=6.5 XY链、Nx41=4.8 UR、Nx42=5.6 BUG+1）；选关卡片右上 `SE x.x` + 悬浮/aria 说明 + 底部「自算非官方/与关卡标签不一一对应」；卡片高度 108px 与续二十九居中不变；`se-rating.test.mjs`、picker 15 项、全量 38 loops/706 checks；证据 `artifacts/r31-se-rating/`。
- **续三十（2026-12-29 13:33–13:47）**：翼加入 **WXYZ-Wing（4Y翼）**——Nx57 3166aabc 选 r2c4,r2c7,r3c5,r3c6 → 命中 WXYZ-Wing 删 r3c9:5（2+2 ALS：A={r2c4,r2c7} {1,5,9}、B={r3c5,r3c6} {2,5,9}，X=9、Z=5；无目标格 inert）；**ALS 按选区自动推断 A/B/C**——选 A/B/C 组格或候选后点 ALS 直接推断并画 notation（X/Y/Z/目标），选区不完整如实报「未识别到」并保留选区，手动分组仍可兜底；新增 `alswxyz` 闭环 11/11、`logic-tools` 24 tools/38 supported、矩阵 79/79、全量 38 loops/705 checks；证据 `artifacts/r30-als-and-wxyz/`。
- **续二十九（2026-12-29 13:03）**：选关打开时自动停在当前正在做的卡片（竖直居中、下一题可见，不再从顶部往下滑）；手滚后重开/切筛选含当前题仍停在当前卡；当前题不在筛选结果回顶部；手机 390 同；picker 闭环 8→14 项；证据 `artifacts/r29-picker-scroll/`。
- **续二十八（2026-12-29 中午）**：① **计时按钮**桌面端移到右侧「工具卡片」外上方居中（不再占卡片内一行；卡片矮约 52px；手机端不变）；② **逻辑工具相关程度**：数链选 4 个 5 的摩天楼 → 只报「摩天楼」删 `r1c3:5`（不再报 X链多删）；翼在同一选区 → miss（不拿无关 W 翼顶替）；冗余选区——把待删候选也选进来仍命中且只删该技巧的删数（隐藏数对选 `r3c1:6+r3c2:2`、AIC/X链/强链环/带鳍 X翼/起重机 + 待删候选或格）；无关候选不驱动链；没识别到就如实 miss（可手动删候选）；③ **不是求解器**：逻辑面板/说明/求解器弹层写明「逻辑工具不是数独求解器」；**独立数独求解器**入口在右上角「说明」与手机「更多 → 数独求解器」——`web/src/solver.js` 按题目给定求完整解，只读/可复制/不改盘，仅经典 9×9；④ 测试：`web/test/solver.test.mjs`、矩阵续二十八回归、`solver` 闭环 7 项；Before/After 证据 `artifacts/r28-timer-and-redundancy/`。
- **载入题目（导入）**：
  - **sudoku.coach 压缩文本**：盘面上 `Ctrl+C`（Copy Sudoku / Copy as sudoku.coach text，`SCv7_32_…`）或 `Copy Puzzle` 的当前状态文本；页面本地解压 base32 + zlib 后取 `givenDigits`（只加载题面，不带你的试填/候选）。
  - **sudoku.coach 81 位题面**：`Ctrl+X`（Copy Sudoku (81 digits)）或任意 81 位串，`1–9` 为给定，`0` / `.` / `-` / `_` 为空格。
  - **9 行网格**：每行 9 格，可带空格、`|`、`+` 分隔，可带 `第1行`/`Row 1` 标签。
  - 支持直接 `Ctrl+V` 粘贴（不在输入框内时）：识别成功自动载入为「自定义题目」；也可点右上角「导入题目」在弹窗里粘贴。
  - 校验：81 格、至少 1 个给定、行列宫无重复给定；拒绝格式错误并给出原因。给定少于 17 个时警告但仍可载入。
  - **不支持**：sudoku.coach 的 `/s/<short>` 分享短链（需要访问其服务器解析；静态页无后端）。请改用盘面上的 `Ctrl+C` / `Ctrl+X` 复制题面；错误提示里也会说明。
  - sudoku.coach 文本的 `16_`（hex）编码可解；`64_` / `62_` 等旧编码暂不支持（当前默认 `32_`）。`SCv2–SCv7` 壳都按 `SCv<ver>_<encoding>_<payload>` 解析。
- **导出带历史记录的盘面**：右上角「导出盘面」→ 生成可发给助手分析/校验的自包含文本：当前盘面（与 DSH `sudoku-board/snapshot@1` 同结构：`puzzle/stateId/tag/ref/summary/givens/values/candidates/colors/fills/borders/links/candColors/twoNets/als/selection/multi/...`）+ `history`（当前有效路径，含撤销节点）+ `timeline`（全部节点索引、当前指针、`future` 灰色未来分支、每步 `stateId`/`filled`/`candidateCells`/`summary`）+ `view`（导出时的工具、选区、多选、高亮、已改）。`复制给我分析` 会连同「请分析校验…」和 ```` ```sudoku-board-export ```` 代码块一起复制；`下载 .json` 存原始 JSON。可选勾选「附带每步完整状态」把每步 editor state 也放进 `timelineStates`，用于逐步骤复核/重放；默认只带时间轴索引（约 3–6KB）。
- **导出记录 / 导出状态（2026-12-26）**：右上角两个按钮——「导出记录」= 原有导出盘面（自包含 JSON：盘面/标注/时间轴/历史，复制给助手或下载 .json / .md 可读记录）；「导出状态」= 当前盘面 + 候选 + 标注 + 完整状态 JSON + 一句「想请教」（求分析/提示，优先简单技巧/可能漏看的技巧，不直接给答案），复制给助手或下载 .md / .json。纯本地导出：不跳 GitHub、不需要登录/网络；详见下文「导出记录 / 导出状态」节。
- **本地持久化**：当前内置/自定义题面、编辑进度与时间轴、选区/多选、编辑器偏好都存在浏览器 `localStorage`；刷新/关页再开可继续（换题不丢草稿）；关卡面板的「做过」标注与已填/候选进度另存 `sudoku-board-web:progress:v1`（本地缓存，不上传）；无后端、不上传盘面。
- **桌面单屏工作台（居中构图，2026-12-24 v3）**：≥960px 宽且 ≥560px 高时页面本身不滚动（`100dvh` app shell）；顶栏一行（品牌 + 关卡触发按钮 + 说明/导出/导入；随机按钮已于续二十二去掉）；下方是**居中的两件套**：左侧正方形棋盘舞台（只放棋盘，无标题/副标题/编号块，棋盘在舞台内四边等距 10px 居中）+ 右侧紧凑工具卡片（内容高度、与棋盘同一水平中线居中）；棋盘 SVG 同时适配可用宽高（`fit` + `preserveAspectRatio`）。
- **桌面：3×3 数字九宫格 + 页签优先**：工具卡片内顺序为 **工具页签（4×2）→ 当前工具选项（1–9 九宫格 + 功能行）→ 状态行 + 5 个快捷动作 → 提示行 → 时间轴 footer**；功能键在下方按宽行排布（高亮：XY/清除；候选：全标/清空/只删；着色/候选色：9 色 3×3 + 全色清除；链：3×2 + 分组；双色：4 个预设色对 2×2；ALS：3×2）。
- **双色 · 4 组色弱友好预设（2026-12-25；续二十 20:52–20:59 用户重调）**：`夜航蓝/亮黄`（#123F9E / #FFE066，7.22:1，ΔE 134.8）、`深绿/亮绿`（#0A5544 / #86F58E，6.46:1，ΔE 71.9；亮绿替代亮绿）、`紫/亮绿`（#6B24C9 / #FFB8DC，4.83:1，ΔE 85.5；微微深的紫 + 亮一点的粉，一暗一亮）、`中国红/晴空蓝`（#991B1B / #7DD3FC，4.98:1，ΔE 101.9；晴空蓝不再近白）。统一 **A 深色底 + 白字 / B 浅色底 + 深字**（按框底色选字色，不随浅/深主题反转；填充在两种主题使用同一 hex；A/B 框对比 4.83–7.22:1，白字/深字对比 7.72–12.61:1）；亮黄只做 B、中国红做 A，旧黄/橙不再同明度；`T` 数字键 1–4 选择/切换色对；旧 `twoNets` 起点自动迁移（`blue-orange`→`navy-yellow`、`green-magenta`→`pine-pink`、`purple-yellow`→`plum-green`，`red-sky` 新增；旧别名 `green-purple`/`magenta-lime` 同理）。**颜色对点击优先级（2026-12-26，用户要求「先选中」）**：点未选中的颜色对 → 先设为当前选中（网已显示则保持显示、已隐藏则重新显示；**不再先隐藏**）；再点「已选中且显示中」的颜色对才隐藏该网并清掉选中（起点保留）；点已隐藏的再点 → 显示并选中。插件与网页同一 `client.js`（`twoPairClickState` 纯函数 + `BoardCard.handleTwoPair`）。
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
- **双色 4 预设实测**：web 1366×768 双色卡 4 对 2×2（每对 157×44，无溢出）、工具卡 412px 单屏不滚；`全标候选` 后 r6c6:5 起点 → navy/yellow 两框 fill `#123F9E`/`#FFE066`、字 `#ffffff`/`#16202c`；r8c6:5 → red/sky 两框 fill `#991B1B`/`#7DD3FC`（续二十前为 `#B91C1C`/`#C7E8FF`）、字 `#ffffff`/`#16202c`；深色主题填充与字色不变；`T`+`3` 选中紫/亮绿、`4` 隐藏/再按显示；导出 `twoNets` 为 canonical `{"navy-yellow":"r6c6:5","red-sky":"r8c6:5"}`；手机 390 双色 2×2（40px 行、选项区 86px、工具卡 191px、棋盘 344、页面 994px）。
- **功能回归**：3×3 九宫格、页签 4×2、5 个快捷动作一行、候选 12 项、着色 9 色 3×3、双色 4 预设 2×2、链 7 项、深色、帮助/导入/导出弹窗、编辑/撤销/草稿、导入 81 位/SCv7/全局粘贴/刷新恢复、10 题切换全部通过；移动端 390×844 无横向溢出、弹窗在视口内。
- **2026-12-26 增补（30 题 + 硬核 + 双色先选中）**：桌面 1366×768 选关弹窗 30 张卡 / 筛选 `全部 30 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10 / 硬核 10`（4 列 × 8 行、网格 464/950、内部滚动 486px 到 Nx55）；点「硬核」→ 10 张卡（Nx46–Nx55、品红难度点 **6 点**/色条、弹窗 780×556、360/360 一屏）；选 `Nx46` → 触发按钮 `硬核 ① Nx46 · 24 给定`（品红点）；**在真实页面点 全标 → 双值 → 自动1（用户默认流程）逐题实测 10 道硬核**：自动1 后已知数 = **29, 29, 25, 26, 29, 31, 28, 31, 30, 30**（对应给定 24/23/24/24/24/24/24/24/24/24 + 自动1 填 5/6/1/2/5/7/4/7/6/6 格），与题库 `openingKnown` 10/10 一致；对照旧奇趣 Nx40 同流程为 46 已知（24+22，见 `hard-before-2026-12-26-nx40-opening-1366-light.png`）；**30 题逐一切换 30/30**（触发按钮/给定数/棋盘/页面 1366×768 不滚）0 runtime/0 console error；390×844 无横向溢出（30 题 2 列 × 15 行内部滚动 600/1656；硬核 10 张 2×5、556/556 一屏）；深色主题硬核为品红暗色（`--lv #f0abfc`、chip/条/点一致）；帮助/页脚 `内置 30 题`。**双色颜色对点击（真浏览器）**：旧构建点已显示但未选中的 navy → 隐藏、只剩 pine 网；新构建同一步 → 选中 navy、**两张网都保持显示**（再点已选中的 navy 才隐藏、清选中），见 `two-priority-{before,after}-after-click-shown-unselected-1366-light.png` + JSON。
- **2026-12-25 增补（20 题 + 奇趣）**：桌面 1366×768 选关弹窗 20 张卡 / 筛选 `全部 20 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10`；点「奇趣」→ 10 张卡（Nx36–Nx45、青绿难度点/色条、无滚动）；选 Nx36 → 触发按钮 `奇趣 ① Nx36 · 24 给定`（青绿点）、24 个给定、棋盘中线居中、页面不滚动；「全部」列表滚动 132px 可点到 Nx45；`奇趣` 卡点 `做过`/进度缓存与旧题一致；继续按钮/关闭/Esc/随机一题正常；390×844 无横向溢出（选关弹窗 2 列 × 10 行、内部滚动，奇趣筛选一屏 10 张）；深色主题下奇趣触发按钮/卡片/色点均为青绿暗色变体；帮助弹窗文案含 20 道 / 奇趣说明、页脚 `内置 20 题`；**内置题切换 20/20 全部渲染正常**（逐题点选：关卡触发按钮/给定数/given 节点数/棋盘无 console error）。`npm test` 新增 `test/puzzles.test.mjs`：20 题构成、顺序、奇趣 10 题题名 ①–⑩、无答案/技巧字段泄露、给定无行列宫重复、全部 20 题独立唯一解。
- **导出回归**：新盘导出（24 给定、history 开始、timeline 1）；候选 → 填数 → 填数 → 撤销 → 回看后导出（`history.nodes` 只含有效路径、`timeline` 5 条含 2 条 `future`、记录撤销 `kind:undo`、当前节点 stateId 与导出 stateId 一致）；勾选每步状态后 `timelineStates` 5 条且可重放；真实聚焦点击「复制给我分析」剪贴板内容与文本框一致且含 fence；下载 `.json` 解析正确；深色导出弹窗非白底；960/1024/1366/1440 桌面下 header 不溢出、导出弹窗打开时页面仍不滚；移动端 390px 三个 header 按钮等宽、导出弹窗在视口内；自定义题（DIY）+ 2 格多选导出携带 `selection`/`view.selectedCells`。
- **插件侧**：`npm test` 全过；默认 `ui-check` `6/60/6 + 3/3 pin + 3/3 sidebar` 全过（客户端仅 webPanel 分支 DOM 变化，DSH 默认渲染路径不变）。

## 触控 / 手写笔（Phase 0，2026-12-26；Phase 0.1 轻点切高亮修复，2026-12-26 晚）

- **Phase 0.1（2026-12-26 晚）：轻点切高亮修复**（用户 20:24：「触屏越改越差了呢，我要点好几下数字才能切换高亮」）：Phase 0 的 `>6px` 手指 / `>5px` 笔漂移即当拖动/滚动并抑制 click，且 500ms 长按不切高亮 → 轻点已填数字带点漂移或稍慢就不切高亮。现：**触摸 14px / 笔 12px 内仍算轻点**（松手合成 tap：选中 + 已填格切高亮；尾随原生 click 丢弃防双触发）；**长按未拖动松手=慢轻点**也切高亮（长按后拖动仍只逐格加选、不切高亮）；多选 ON 拖动阈值同样用 tap slop（漂移内仍走 click 切换成员）；填数/候选页**只选给定格**时 1–9 回退为切高亮（不再全禁用；未选格同理）；选了可填格仍填入/切候选。纯函数 `gestureTapSlop`/`gestureReleaseIsTap` + 单测；`ui-check` 更新 `longPressFilledHl`/classic `phase0`（新增 `driftTap`/`givenDigit`）。证据 `artifacts/touch-stylus/phase01-*`、`before-*`/`after-*`；详见 `docs/touch-stylus-interaction.md` §13。
- **手势（历史，2026-12-27 晚已取消长按多选 → 见「点选优先」节）**：长按（鼠标/触摸 500ms，≤6px）＝一次性多选（不触发「多选」按钮、不切高亮）；继续拖动＝按指针经过格逐格加选（不插值、回头不取消；不再拉矩形）；松手保留；下一次普通点/笔点＝重置单选；再长按＝新建一次性选区。**笔**按下即选（`pointerType==='pen'`），按住拖动逐格加选（一次性、不切高亮），笔点已填格仍切该数字高亮。**「多选」ON** 拖动同样逐格加选（鼠标/触摸/笔一致）；`Shift+点击` 仍是桌面矩形纯选择，`Ctrl/Cmd+点击` 纯选择。快速手指拖动＝手动滚页（盘面 `touch-action:none`，滚页在盘面外或按增量滚动最近可滚动祖先/窗口）；鼠标快速拖动不选框。
- **视觉**：选中格浅蓝底（活动格更深）+ 合并外轮廓（相邻格合成一个轮廓）+ 活动格同行/列/宫 peer 淡底（**2026-12-27 晚（续四）已按用户反馈移除 peer 灰底**，保留选中框/合并外轮廓/同数字高亮）；长按/笔拖/多选拖动不切高亮。
- **防误触**：笔优先（笔按下期间及后 ~450ms 忽略 touch）；手掌大接触（`width/height > 56px`）忽略；多指按住第二指取消挂起手势并丢弃两指 click；`pointercancel` 收尾；忽略的 touch 抬起后 520ms 内 click 仍丢弃。
- **布局/触控目标**：`max-width: 959px` 堆叠布局下，顶栏压缩（品牌 + 关卡 + 操作行），盘面 `width: min(100%, calc(100dvh - 350px))`，工具栏触控目标 ≥44px（数字键 46px、页签 44px、快捷行 44px、时间轴 44px、顶栏按钮 44px）；页签手机 4×2、平板（≥600px）单行 8 个；信息行手机两行（选中行 + 5 快捷按钮）、平板一行；手机 note 单行省略、平板完整。`(pointer: coarse)` 下桌面并排布局的页签/快捷行/顶栏/时间轴同样 ≥44px。
- **实测（390×844 / 768×1024 / 820×1180 / 1024×768 / 1180×820）**：390：盘面 112–478、工具栏 488–805（首屏 844 内可完成选格→数字→撤销）；768：盘面 62–736、工具栏 746–1007（首屏 1024 内；时间轴 1015–1079 在下方滚动）；820：工具栏 828–1089（<1180）；1024/1180 并排布局工具栏/时间轴全部在视口内；全部无横向溢出。**Before/After 截图**：`artifacts/touch-stylus/`（Before：`tablet-768x1024-fullpage.png`、`mobile-390x844.png`、`longpress-filled-clears-selection-1024x768.png`、`longpress-drag-adds-nothing-1024x768.png`、`multi-drag-rectangle-1024x768.png`；After：`after-768x1024-firstscreen.png`、`after-390x844-firstscreen.png`、`after-longpress-filled-1024x768.png`、`after-longpress-drag-path-1024x768.png`、`after-multi-drag-paint-1024x768.png`、`after-pen-press-1024x768.png` 等）。
- **未做（Phase 1/2）**：双指轻点撤销/三指轻点重做、盘面双指缩放/平移/双击缩放/放大镜、数字优先/最近工具、可配置项、触觉/动效、真机矩阵。真机（iPad + Apple Pencil / Android 平板）未实测——模拟仅用于定位；完整调研与真机清单见 `docs/touch-stylus-interaction.md` 与 issue #12。

## 版本检测与刷新通知（2026-12-26 晚；`version.json` + 底部「新版本已就绪」卡片）

用户 23:40：「加上版本检测，如果 github pages 有更新，页面弹出刷新通知（设计好看点）」。

**机制**
- **版本号 = 构建版本**：`web/build.mjs` 计算 `BUILD_VERSION`：CI 用 `SB_BUILD_VERSION=${{ github.sha }}`（`.github/workflows/deploy-web.yml` 的 Build 步骤）取前 12 位；本地用 `git rev-parse --short=12 HEAD`（有未提交改动加 `-dirty`）；兜底时间戳。同一版本号写进三处：`dist/index.html` 的 `<meta name="sb-version" content="…">`（本页版本）、`app.js?v=<版本>` / `styles.css?v=<版本>`（换版本 → 新 URL → 不吃旧缓存）、`dist/version.json`（`{app, version, builtAt}`，发布到 GitHub Pages 的「最新版本」）。构建自检会校验三处一致。
- **检测**（`web/src/update-notice.js` 纯函数 + `app.js` 的 `UpdateNotice` 组件/effect）：页面打开 2.5s 后检查一次，之后每 **45s**、以及 `visibilitychange`（切回前台）/`focus`/`online` 时即时检查；`fetch('./version.json?ts=<now>', {cache:'no-store'})`，6s 超时；`shouldNotifyUpdate({remote, local, dismissed})`：远端非空、≠ 本页版本、且不是用户点过「稍后」的版本才弹。失败（404/500/超时/坏 JSON/离线）一律静默忽略，不弹不报错。
- **通知卡片**（`UpdateNotice` + `styles.css` 的 `.sb-update*`）：固定**右下角**（手机 ≤640px 底部通栏 + `env(safe-area-inset-bottom)`），`z-index` 高于置顶棋盘浮层；白→浅蓝渐变卡片 + 柔光 + 同款蓝白九宫标（圆角瓦片 + 蓝色 ✦ 角标轻脉冲）+ `NEW` 胶囊 + 「新版本已就绪」+ 「刷新即可用上最新版本；做题进度会自动保留。」+ 幽灵「稍后」+ 蓝色渐变主按钮「立即刷新 ↻」；深色主题自动换深色卡片；入场滑入 + 角标轻脉冲；`prefers-reduced-motion` 关动画；`role="status" aria-live="polite"`。
- **稍后**：只在本标签页 `sessionStorage['sudoku-board-web:update-dismissed:v1']` 记住该版本，不重复打扰；出现**更新**版本仍会再弹（`remote !== dismissed`）。
- **立即刷新**：`reloadUrlForVersion(location.href, version)` → 保留当前参数、设 `?v=<新版本>` 后 `location.replace`；新 index 引 `app.js?v=<新版本>` / `styles.css?v=<新版本>` 必拿新资源；做题进度/草稿在 localStorage，自动保留。
- **测试**：`web/test/update-notice.test.mjs`（`npm test` 第 4 组：normalize / shouldNotifyUpdate 同版·新版·已忽略·更新版本·dev/空 / URL 构造 / 忽略读写 / fetch 成功·非 2xx·网络异常·坏 JSON·缺字段·超时 abort·无 fetch）；工具闭环第 18 条 `update`（真实页面 + CDP `Fetch` 拦截 `version.json` 模拟远端更新：同版不弹 / 新版本弹卡片（文案·无障碍·设计·图标·位置）/ 稍后隐藏+记住 / 同版本不再弹 / 更新版本再现 / 真实点击立即刷新 → `?v=` 重载 + 棋盘恢复 + 通知消失 / 500 静默）；本地 19/19 loops / 212 checks（update 后新增 `qa` 产品实测回归 loop）。
- **Before/After 证据**（`artifacts/update-notice/`）：`before-after.png`（Before = 线上 `fe4051b` / `d11f8da9` 部署：无通知；After = 本 PR 构建 + mock `version.json=demo-next-0001`：桌面 1280×900 浅色/深色、手机 390×844、通知卡片特写；同盘面 Nx25 未编辑，真实 Chrome 截图）；`before-desktop-light.png`、`after-desktop-light.png`、`after-desktop-dark.png`、`before-mobile-light.png`、`after-mobile-light.png`、`toast-desktop-light.png`、`toast-desktop-dark.png`。
- **线上验证（2026-12-27 01:01，真实跨部署触发）**：00:55:57 打开的旧页（`9c47b00` 构建，`meta sb-version=9c47b009d29f`）一直不刷新；合并部署 QA PR `227dd751` 生效后，**旧页自动弹出「新版本已就绪」**（`data-web-update-version=227dd751b5e1` = 新部署版本；`artifacts/update-notice/live-real-trigger.png`）→ 真实 GitHub Pages 更新触发链路实测通过（无需 mock）。新部署线上 `index` meta / `app.js?v=` / `version.json` 均为 `227dd751b5e1`；线上 `--only update` 13/13 checks（证据提交 `37dc5bd` 再发布后线上为 `37dc5bd49012`，同内容）。
- **限制 / 注意**：① GitHub Pages CDN 有缓存，部署后 `version.json`/`index.html` 生效约需 30–90s；旧页最多晚一次轮询（约 45s）弹通知，期间点「立即刷新」若 CDN 还没切到新 index 仍可能加载旧版（下次轮询会再弹）。② 仅在标签页打开/切回时检测，不做推送/Service Worker。③ 同一构建重复部署不弹（版本相同）；本地 `npm run build` 的 `-dirty` 版本与线上不同，不会互相误触发（本地服务的 `version.json` 与 meta 同源）。
- **用户侧**：无感——页面开着，等新版本部署后右下角会自动出现「新版本已就绪」，点「立即刷新」即可；进度自动保留。

## 产品实测 QA 与修复（2026-12-27 凌晨；真实用户探索测试 + 11 项修复）

用户 23:56：「另外安排一个产品测试，继续测各种产品 UI 交互的问题（是模拟真人测试，不要假测试）」。→ 两个独立 QA 子代理（桌面 / 手机·触控·深色）用 **真实 Chrome + 真实鼠标 / 键盘 / `Input.dispatchTouchEvent`** 像真人一样探索（不是跑脚本 happy path），产出 **桌面 P0 0 · P1 4 · P2 5 · 待确认 1；手机 P0 1 · P1 1 · P2 5**；报告全文归档 `artifacts/product-test/qa-report.md`（分端：`report-desktop.md` / `report-mobile.md`；精选截图 `artifacts/qa-fixes/`）。

**修复（本 PR）**
- **P0 手机横屏棋盘塌缩（844×390 → 22×22；667×375 → 7×7）**：`@media (max-width:959px) and (max-height:760px)` 短竖屏棋盘改用满宽（不再为放不下的工具条缩小棋盘）；`(max-width:959px) and (max-height:560px)` 极短视口按高度适配；`(max-width:959px) and (min-width:640px) and (orientation:landscape)` 改为**左棋盘 + 右工具卡（可滚动）两栏**（844×390 棋盘 284–294px、667×375 269px；900×800 平板横屏也走两栏）。
- **P1 更新提示条盖住快捷行 + 按钮 31–36px**：≤959px 改为**底部单行紧凑条**（高 62px；top≥快捷行 bottom；390×844 top 774 vs 快捷行 bottom 773）；「稍后 / 立即刷新」`min-height:44px`；弹窗打开时 toast 隐藏（不再盖住说明弹窗的「知道了」）。
- **P1 弹窗不锁焦点 / Tab-Enter 在背后开导入 / Esc 连带清选区**：所有弹窗打开时给 `.app-header` / `.main` / `.app-footer` / `.status` 加 `inert`、焦点移入弹窗、`Esc` 在**捕获阶段**消费且 `stopPropagation`；`client.js` 键盘处理检测 `[data-web-modal]` 直接忽略盘面快捷键（DSH 卡片无此标记不受影响）→ 弹窗内 Esc 只关弹窗、保留多选选区；Tab 焦点不出弹窗；点背后导入按钮位置不会开隐藏弹窗。
- **P1 给定格 + 键盘 1–9 无反应**：`client.js` keyHandler 补 `lockedSelection` 回退（与数字按钮一致：切高亮，不填给定、不进时间轴）。
- **P1 导出状态只读文本框 vs「可在文本框改首句」矛盾**：文本框改可编辑（`stateExportText` state），「复制给助手」/下载 .md 用改后的文本（正文仍是原状态），改首句后闭环断言剪贴板首句=改后内容。
- **P2 导入错误墙（216 条 / 4377px 高把按钮顶飞）**：只列前 8 条 + 「…还有 N 条错误」摘要；错误框 `max-height:168px` 可滚；载入按钮留在视口内。
- **P2 回看后新操作残留旧「后面 N 个保留为灰色」提示 3s**：`commitHistory` 截断未来分支时改为 `已从回看处继续：已丢弃后面的 N 个后续节点（新操作已记入时间轴，可撤销）`。
- **P2 填数选空格时高亮仍在但数字按钮无按下态 / 备注不提**：备注行追加「盘面仍高亮数字 N（选中格时 1–9 用于填入/候选；点已填格或「清除」可改高亮）」。
- **P2 弹层/提示条触控目标 30–36px**：`(pointer:coarse), (max-width:959px)` 下 `.modal-close`、`.picker-chip`、`.picker-random`、`.modal-actions .btn` 全部 ≥44px。
- **P2 帮助「知道了」在 900 高被裁**：`.modal-help` 改 flex 列，正文内部滚动、底部操作区固定可见。
- **P2 导出/状态弹层在短视口（320×568 / 844×390）首屏无操作按钮**：`@media (max-height:720px)` 下 `.modal-export` 改 flex 列：头/元信息/说明/操作区固定，文本域内部滚动（操作区固定可见）。
- **P2 320 顶栏 48px 按钮塞 4 字**：导出记录/导出状态接入既有 `.btn-full/.btn-short` 机制 → ≤599px 显示「记录 / 状态」（随机/导入本来就短标签）→ 320 四键 48×44 文字不溢出。
- **未改 / 待产品确认**：① 2+ 纯选区（Shift/Ctrl，多选 OFF）在高亮切换后**保留**——代码注释称有意，`docs/touch-stylus-interaction.md:115` 与任务口径写应清空，三处口径冲突，待产品定夺（本次未改行为）。② 导入 `81 位 + XYZ` 宽松忽略多余字符、80 位才报错（低优先，已在报告记录）。③ 手机横屏/900×800 两栏中右工具卡变窄，快捷按钮仍可点；极端窄横屏（<640 宽）退化为单列滚动。
- **回归**：新增工具闭环第 19 条 `qa`（19 checks，真实鼠标/键盘/触摸 + CDP 视口/`Fetch` mock）→ 本地 **19/19 loops / 212 checks / 0 failed**（当时；高亮修复后 20/307）；部署 CI 同跑；**线上**（合并 `227dd751` → Deploy run `51978851809` success，gh-pages `ddb91a21`）：线上 `--only qa` **19/19 checks**、`--only update` 13/13 通过（`artifacts/tool-loop/live-qa-report.json`）；证据 `artifacts/qa-fixes/qa-fixes-1.png`（布局与弹层 Before/After 8 组）、`qa-fixes-2.png`（交互与反馈 Before/After 5 组）+ `after/` 原图；报告 `artifacts/product-test/qa-report.md`。

## 高亮切换交互修复 + 例行监测（2026-12-27 白天）

用户 01:37 UTC：「模拟真实的鼠标操作，然后切换高亮啊这些操作，主要是切换高亮。我经常要点很多很多下才能换回去，比如说在其他工具，尤其是候选数啊、链啊、还有什么呢？还有那个双色啊，这些工具下，我点那种已经填好的格子呢？或者说点空没有候选数的区域，我其实是想切换高亮，但是你这边就没有闭环的检。」+ 01:37:48：「点很多下这种，就是在你第一个issue做完之后，就很奇怪，好像做的还是不对，引入了更多的bug呀，给人这种感觉」。→ 真实鼠标探针矩阵复现（旧构建）：**旧行为**下点已填格只 `setHighlightDigit(digit)` 不 toggle（再点同格永远保持）；链/双色/候选色点空无候选格只是选中空格 + 高亮仍卡住（链还给「不是点格子空白」）；ALS 构建器点已填格只报错、高亮完全不动；这些工具里也没有高亮数字按钮/pressed 态 → 想取消/换回只能切到高亮页签点清除，或反复点格，**没有一条闭环断言覆盖**。

**新规则（统一「点已填格 = 点对应高亮数字按钮」）**
- **任意工具**下普通点已填格（非 Ctrl/Cmd/Shift、非拖动）：数字不同 → 高亮切到它；**数字与当前高亮相同且点的是同一锚点格 → 取消高亮（toggle off）；同数字的另一格 → 保持高亮并把锚点移到新格**（**2026-12-27 晚（续三）修正**：旧规则任意同数字格都取消，点预置的多个相同数字忽亮忽灭；`'xy'` 视为不同 → 切到该数字）。点已填格仍选中该格；取消高亮时保留该格选区（不丢选区，继续填数/候选/删除都不受影响）。非高亮工具给绿色反馈：开 → `已高亮数字 N（再点该格取消；点空白区也可取消）`（字符工具带后半句；单元格工具只到「再点该格取消」）；关 → `已取消高亮（再点该格可重新高亮）`；高亮页签靠 pressed 态（无文字，保持原样）。
- **字符工具（链 / 双色 / 候选色）**：只消费候选数字与已填格；**点空无候选格 / 有候选格的非数字空白处（corner 等）/ 棋盘空白边距**（棋盘约 12px 边距；`[data-sb-board]` 空白点击）当高亮激活时 = **取消高亮 + 清空选区** + 反馈 `已取消高亮（点已填格可再切回；点候选数字继续本工具）`（**续十七已反转**：三字符工具统一为点格子空白=选中该格、高亮保持；棋盘边距保持高亮+选区；见「续十七」节）；高亮关闭时维持旧行为（选中格；链仍提示请点候选数字）。**候选数字点击** = 本工具动作（链起点 / 双色起点 / 候选色上色）且**不误切高亮**（高亮保持）；`多选 ON` / Ctrl / Shift 的纯选择点空不清高亮。`ALS 构建器`里：点已填格 = 高亮 toggle + 提示「已填/给定格不能加入组（只点空格）；已高亮数字 N / 已取消高亮」（**不加组**）；点空格仍是加入当前 ALS 组（高亮保持）。
- **单元格工具（高亮 / 填数 / 候选 / 着色 / 混沌边界）**：选空格仍**保持高亮（sticky，不回归）**；仅已填格 toggle / 高亮按钮 / 清除·0 / 填数 / 自动高亮改高亮；`Escape` 仍只清选区/多选；`0`/清除清高亮+选区。边界（chaos）同「非高亮工具」反馈（web 页仅经典 9×9，边界由 DSH ui-check 覆盖）。
- **多选 ON**：同高亮数字的已填格点击 = **纯勾选/取消勾选**（不清高亮、不取消多选框；旧行为保持）；点另一数字的已填格 = 高亮切换 → 按既有「高亮切换取消多选框」清空选区（多选按钮仍 ON）。
- **纯修饰键**：`Ctrl/Cmd+点击`、`Shift+点击`（矩形）永不改高亮、不动多选按钮（保持既有规则，`autoHlSigRef` 抑制）。
- **不变**：高亮仍 view-only（不改 `stateId`/values/candidates/标注/历史）；填数→高亮该数字；填数/候选页未选格或只选给定格时 1–9 仍回退高亮（键盘与按钮一致）；快捷键 H/L/K/T/A/B/N/X（**续十四起工具页签快捷键改为 Q/W/E/R/A/S/D/F，旧 H/L/K/T 不再切工具；续十七：信息行快捷改为 Z 撤销 / X 双值 / C 自动1 / V 多选 / B 重做，XY 高亮改 Y，旧 B/N/X 语义失效**）；`0`/清除；Esc 语义；刷新不持久。
- **实现**：`client.js` `selectCell`（`clickedEntry` 分支：`turningOff = !wasMulti && highlightDigitRef.current === d`，写入 `autoHlSigRef` 防 autoHl effect 反悔；字符工具空区清高亮+清选区）；`handleBoardBlankClick`（挂到卡片/置顶棋盘 `[data-sb-board]` `onClick`，忽略 `[data-cell]` / `[data-sb-candidate-hit]`）；ALS 构建器分支（已填格 toggle + 反馈）；`showFeedback` 文案。

**例行化监测（这次一并补上「很多这种交互」的闭环）**
- 工具闭环新增第 20 条 **`hlsw`（95 checks，真实鼠标，约 46s）**：8 个工具 × [已填格开/关/重开/切 5/切回 4 · 空无候选格（字符工具取消+清选区 / 单元格工具 sticky / ALS 加组且高亮保持）· 棋盘空白边距（字符工具取消）· 整轮 stateId 不变/无历史/given 未动]；Nx25+全标 3 字符工具 × [有候选格空白处取消高亮 · 候选数字动作生效且高亮保持 · stateId 不变]；多选 ON 同数字/异数字；Ctrl/Shift 纯选择；填数给定格键盘 3 开/关。行为变更前旧构建会红：再点已填格（高亮仍 4）、空区（高亮仍 4）、ALS 已填格（高亮 0）。
- **每次部署 CI** 仍跑全量 `npm run check:tools`（现 20/20 loops / 307 checks）；`--only` 支持逗号列表；新增 `npm run check:hl`。
- **每日线上监测**：`.github/workflows/live-monitor.yml`（`schedule` 每日 22:00 UTC = 06:00 CST + `workflow_dispatch`）对已发布 GitHub Pages 跑 `--only hlsw,qa,update`，`LOOP_BOARD_TIMEOUT=45000`，失败即红，报告上传 artifact `live-monitor-report`。
- **回归**：本地 `npm test` + `npm run build` + `npm run check:tools` → **20/20 loops / 307 checks / 0 failed**（约 3.6 分钟）；`--only hlsw` → 95/95；线上：合并 `acada30f`（PR #28）→ Deploy run `52043115612` success（CI 全量 20/20 / 307 checks）；线上（cache-busted）`--only hlsw,qa,update` → **127 checks 全过**（hlsw 95 / qa 19 / update 13；`artifacts/tool-loop/live-hlsw-report.json` / `live-hlsw-run.log`）；当时线上 meta/version=`acada30f4fc7`；UI 版 `ae25ed7d36ac` 上再跑 `--only hlsw` **95/95** 通过（`artifacts/tool-loop/live-hlsw-ui-report.json` / `live-hlsw-ui-run.log`）。
- **Before/After 证据**（`artifacts/highlight-switch/`）：`highlight-switch-before-after.png`（5 组：A 链·双击已填格；B 链·高亮后点空无候选格；C ALS 构建器·点已填格；D 双色·双击已填格；E 双色·高亮后点空；Before = 修复前构建 `9c47b00-dirty` 与线上旧版同逻辑，After = 本 PR 构建 `605697c72ee5-dirty`；真实 CDP 鼠标 1280×900）+ `before/` `after/` 5+5 原图。PR #28。

## 选中格不再画同宫/同行/同列灰底（2026-12-27 晚（续四））

用户 17:32 UTC：「已选中区块的同工、同行、同列呢，有点灰色的感觉，我看到了，但是整个画面就会很乱，因为我更关注的是同数字的区块。你看看是不是那个同工同行同列的那灰色可以去掉？」

- **Before**：选中格的同行 8 + 同列 8 + 同宫 8（去重 20 格；混沌盘行/列/同色组）铺中性灰 `[data-sb-peer]`（`theme.peerFill` 浅 `rgba(120,132,150,.11)` / 深 `rgba(170,185,205,.12)`）；手机小屏上整块棋盘发灰。
- **After**：移除 peer 灰底（`src/70-render-board.js` 删 `peerInfo`/`peerTints`；`src/10-theme.js` 删 `peerFill`）；不再渲染 `[data-sb-peer]`。**保留**：选中格浅蓝 rect + 合并外轮廓（`[data-sb-selection-outline]`）+ 同数字高亮（`[data-sb-highlight]`）/XY/着色/候选色/链/双色/ALS/矛盾红；多选/Ctrl/Shift 同前。
- **测试**：`test/run.mjs` peer 段改为断言 classic/chaos/相邻/不连续/带高亮时 `[data-sb-peer]` 恒 0（保留 outline 4/4/8、选区 rect、同数字高亮断言）；`ui-check phase0` 加 `peers===0`；新增闭环第 22 条 **`peer`（6 checks，约 15s）**：真实鼠标选空格 r1c1 / 已填 r4c4(2) / 已填 r3c6(8) / Ctrl 多选 3 格 + 手机 390×844 真触摸选空格/已填——`[data-sb-peer]=0`、选中框/外轮廓/同数字高亮保留；`hlclick` 65 / `hlsw` 112 / 其余 19 条 220 不变。
- **Before / After 证据**（`artifacts/peer-tint-removed/`）：`peer-tint-before-after.png` — **Before** = 线上 `e5f23dd26a50`（有灰底），**After** = 修复构建 `e5f23dd26a50-dirty`（无灰底）；电脑 1280×900 鼠标（选空格 / 选已填 2 / 选已填 8）+ 手机 390×844 触摸；`before/results.json`、`after/results.json`：Before 全选中态 `peer=20` / After `peer=0`，outline=1、选区、`hlVals` 完全一致。
- **回归**：`npm test` + `npm run build` + `npm run check:tools` → **22/22 loops / 403 checks / 0 failed**（`peer` 6、`hlclick` 65、`hlsw` 112；约 4.5 分钟）；线上验证 （2026-12-27 晚，PR #33 合并 `33d9bf3d` → deploy run `52089859129` 成功 → gh-pages `49ae848b`；线上 `meta sb-version` = `33d9bf3dd095`）：`live-after` 在线上重复同一测试——电脑 1280×900 鼠标（选空格 / 已填 2 / 已填 8）与手机 390×844 触摸全部 `peer=0`（Before 线上旧 `e5f23dd26a50` 为 `peer=20`）；`outline=1`、选区、`hlVals` 与 Before 一致；线上 `--only peer` **6/6 checks 通过**（约 42 秒）；证据 `artifacts/peer-tint-removed/live-after/`、`artifacts/tool-loop/live-v33-peer-report.json`。。

## 首页 GitHub 仓库图标 + 测试开发页 `/test/`（地址链路 + 技巧工具模块）（2026-12-27 晚（续五）；**续十八：`/test/` 已退役 → `/v2/` 版本预览页，见上节**）

用户：17:41 UTC「这样建立一个测试链路的机制：测试网页是一个子网页，然后我再斜杠一下，输入一些地址啥的」；17:46 UTC「测试网页呢，加一个工具模块，把三剑鱼、XYwings、X链这些标准工具做成按钮…我会多选几个候选框，然后点某一个工具，然后就会触发这个工具的删数」「切到这个工具栏，那就是默认就是多选呗」；17:48 UTC「加一个 GitHub 的仓库链接…右上角有一个 GitHub 的 icon」。

- **GitHub 仓库链接**：`web/src/app.js` `.controls` 末尾 `<a class="gh-link" data-web-github-link href="https://github.com/penglingwei/sudoku-board-dsh" target="_blank" rel="noopener noreferrer">` + 内联 octocat SVG（20px，currentColor）；`web/styles.css` `.controls .gh-link` 38×38（≤959px 44×44）、hover accent、focus-visible、深色主题。桌面在顶栏右上角（`right=1260/vw=1280`、`top=11`）；手机 390 在第二行最右（44×44、`right=378`、顶栏仍 94px、无横向溢出）；测试开发页顶栏同一图标 `[data-dev-github]`。
- **测试开发子页 `/test/`**：源码 `web/dev/`（`index.html` + `dev.js` + `dev.css`），`web/build.mjs` 构建到 `dist/test/`（`test/dev.js` 约 102 KB）；另出 `dist/404.html` 做 GitHub Pages 深链兜底。
  - **地址链路**：`/test/?addresses=Nx36%2FNx34%2FNx25`；`/test/Nx36/Nx34/Nx25`（404 兜底 → 同上）；`/test/#/Nx36/Nx34`；地址输入框 `/Nx36/Nx34/Nx25`（`/`、空格、逗号、整条 URL、`?puzzle=` 链接均可）；聊天斜杠 **`/sudoku-test <地址...>`** → 回复测试页链接（默认链路 `Nx36/Nx34/Nx25`）。节点可点切换（独立盘面/选择/撤销栈/记录）、上一题/下一题、常用地址 chips（Nx36 三剑鱼 / Nx34 XY-Wing / Nx25 X链 / Nx49 W-Wing / Nx53 剑鱼X翼 / Nx55 X翼X链）、未知地址提示（仅 Nx25–Nx55）；URL 同步 `?addresses=`。
  - **工具模块（默认候选多选）**：进入即候选多选（点候选框选中/取消，不选格；chips 可单删/清空）；**32 个已实现检测器**按组展示（鱼：三剑鱼/X翼/水母/带鳍；翼：XY-Wing/XYZ-Wing/W-Wing；链：X链/XY链；单数结构：摩天楼/双线风筝/起重机；数组；区块排除法；简单着色；唯一矩形 1/2、BUG+1；单数/余数）。未选候选框时点按钮＝整盘查找。（**续十二**：该 32 个独立按钮已简化聚合为 9 组 18 工具、结果写清实际命中技巧；交互仍统一为候选多选/未选＝整盘；见下节）
  - **点按钮**：`detectTechnique(state, id, {selection: 所选候选框的格, includeInert: true})`（未选：`includeInert:false` 整盘）→ **命中**：应用删数（候选移除 + `[data-dev-ghost]` 红线 + 目标格红字删除线；必要时填数并自动清同行/列/宫同数字候选；模式格 `.is-pattern` 蓝框）+ 结果 `[data-dev-result][data-dev-result-status="hit"]`（命中 + 说明 + 删/填 chips）+ 记录 `[data-dev-log-entry]` + 清空选择；**未在所选** `status="elsewhere"`（列出别处模式/删数，不改盘面；提示清空选择再点＝整盘）；**未命中** `miss` / **成立但无可删可填** `inert` / **未支持** `error` 均不改盘面；**撤销** 恢复盘面/候选/ghost/模式并把记录标「已撤销」；**重载本题** 恢复最初+全标+清本题记录；**复制测试记录** 生成可复制文本（链路/构建/每步选择·结果·删填/已撤销）。
  - **盘面**：与主站同配色（浅/深色），固定 3×3 候选位；给定黑体、填数蓝色 + 淡蓝底；选中候选框蓝底；ghost 红字删除线；手机 390×844 无横向溢出（盘面候选位约 12–13px）。
- **测试**：`web/test/test-chain.test.mjs`（`lib/test-chain.mjs`：地址 token/URL/`/test/` 深链/404 redirect/`/sudoku-test` 回复）；`host.test.mjs` 断言 `/sudoku-test` 命令注册与回复；新增闭环第 23 条 **`testdev`（18 checks，约 22s）**（首页 GitHub 图标几何/href；测试页 3 节点/81 格/候选 223/32 按钮；7 选→三剑鱼删 r9c4:4；撤销；整盘；Nx34 XY-Wing 删 r3c2:8,r3c3:8；Nx25 X链 删 r1c3:9,r4c1:9；未在所选；清空；复制；地址输入 `/Nx49/Nx53` + W-Wing + 重载；未知地址；上一题/下一题；手机触摸 XY-Wing）。**本地实测**：`npm test` + `npm run build` + `npm run check:tools` → **23/23 loops，421 checks，0 failed**（约 5 分钟，`testdev` 18、`peer` 6、`hlclick` 65、`hlsw` 112；续六 `hlsw` +2 后为 423 / `hlsw` 114，见上；`artifacts/tool-loop/local-report.json`、`testdev-report.json`、`local-run.log`）；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）（31 screenshots）；插件 `npm test` 12 套件。
- **Before / After 证据**：`artifacts/github-link/github-link-before-after.png`（Before=线上 `33d9bf3dd095` 无图标 / After 桌面 38×38 `right=1260,top=11` + 手机 44×44 `right=378,top=60`）；`artifacts/test-dev-page/test-dev-before-after.png`（Before=线上 `/test/` GitHub 404 / After 子页 + 7 选→三剑鱼 + Nx34 XY-Wing + 手机触摸）；`artifacts/test-dev-page/{before,after}/` 原图与 `results.json`。
- **线上验证**：（2026-12-27 晚，PR #34 合并 `0af7b2d0` → deploy run `52093710786` 成功 → gh-pages `d72d537e`；线上 `meta sb-version` / `version.json` = `0af7b2d01aad`）：① 深链 `/test/Nx36/Nx34/Nx25` → 404 兜底跳到 `/test/?addresses=Nx36%2FNx34%2FNx25`，页面挂载 Nx36（链路 3 节点）；② 线上 `--only testdev` **18/18 checks 通过**（约 53 秒；`artifacts/tool-loop/live-v34-testdev-report.json`）；③ `live-after`：首页 GitHub 图标桌面 `right=1260/top=11/38×38`、手机 `right=378/top=60/44×44`；测试页 7 选→三剑鱼（候选 223→222、ghost r9c4:4）、Nx34→XY-Wing（232→230、2 ghost）、手机触摸 XY-Wing 命中且 `scrollWidth=390`；证据 `artifacts/test-dev-page/live-after/`、`artifacts/github-link/live-after/`。。

## 选中态统一一种蓝 + 多选下点已填格直接选中 + 双色点空保持高亮（2026-12-27 晚（续六））

> **2026-12-28 下午（续十四）更新**：双色点空从「保持选区不动」改为**选中该格**（高亮仍保持不取消）；点棋盘空白边距仍保持；链/候选色仍「点空取消高亮+清选区」。见上/下节「双色空白处点击恢复选中」。**2026-12-28 晚（续十七，17:37 反馈）再统一**：链/候选色也改为「点格子空白=选中该格+高亮保持、棋盘边距保持」——三字符工具现在完全一致，见「信息行快捷键重排…（续十七）」节。

用户 18:08/18:21/18:22/18:23 UTC：「双值格、自动多选这些格…选中它是一个状态，点到其他地方又是一个颜色…刚点它的时候它不是蓝色」「双色…点到了空的无法填色的区域，高亮会被取消掉，不在我的预期内」「按照我的预期改，包括前面的双值啊，这些要么是开启，要么是关闭的状态」「多选也很奇怪…闪黑一下…选中就是选中，没选中就是没选中…怎么会有深黑的状态」。

- **根因（Before）**：① 选中两种深浅：主选中 `selectionActiveFill rgba(11,79,189,.24)`（最后点的那格）vs 非主 `selectionFill rgba(11,79,189,.13)`；再叠同数字高亮 `rgba(11,79,189,.14)` → 同一选中格可能是 `.13/.14/.24/.35` 混色；多选点新格深色跳走、旧格变浅（“闪黑/深黑”）。② 多选 ON 第一次点已填格只切高亮（`.14` 浅蓝+环、`未选格`、无选区矩形/外轮廓），同格再点才选中。③ 双色（two）沿用「字符工具点空取消高亮 + 清选区」规则。
- **改**：
  - `src/10-theme.js`：`selectionFill` 与 `selectionActiveFill` 统一（浅 `rgba(11,79,189,.24)` / 深 `rgba(134,193,255,.32)`）→ 所有选中格同一种蓝；`data-sb-selection-primary` 仍标最后选中格（逻辑/信息行用），不再有颜色深浅。
  - `src/70-render-board.js`：选中的格不再叠同数字/XY 高亮底色（`[data-sb-highlight]` 节点/环/候选强调保留，对应节点 `fill:'none'`；`highlightTints` 缓存键加 `selectedList`）→ 高亮值格与普通空格选中后同色。
  - `src/87-board-card.js`：多选 ON 点已填格——同数字＝纯勾选/取消（高亮不变、锚点移过去）；不同数字（或高亮 0）＝切高亮 + 旧多选框按「高亮切换取消多选」取消 + **点中的格直接成为选中蓝**（`skipMultiCancelOnHighlightRef` 让该次显式选择不被高亮切换 effect 清掉；`selectedCellsRef/anchor/multi` 同步；`多选` 仍 ON）。双色（two）点空无候选格 / 有候选格非数字空白 / 棋盘空白边距＝**保持高亮与选区不变** + 反馈 `双色：请点候选数字（点空不取消高亮，高亮保持 N；点已填格可切高亮）`；`handleBoardBlankClick` 对 two return；双色点已填格反馈 `已高亮数字 N（再点该格取消；可点候选数字，点空不取消高亮）`。链/候选色保持原「点空取消高亮」规则。双值/自动1/多选开关仍明确开/关。
- **测试**：`hlsw` 112→**114**（+2：多选选两空格 fill 都 `.24`；`多选 ON + 点另一已填格 r3c3(5)` → 旧框取消 + r3c3 选中 `.24`（高亮值格不叠色）+ 再点空格 r1c1 → 两格都 `.24`；双色点空 r2c1 / 有候选格空白 / 棋盘边距 → 保持高亮 4 与选区 + 双色反馈）；`hlclick` 65（two 反馈文案）；`ui-check` stickyProbe（多选下点已填 r1c1=5 → 选中 r1c1 `.24`、再点空 r2c1 → 两格 `.24`）与 Ctrl 多选纯选择（旧框取消、r1c1 选中、再点 2 空格 3 格）更新；`two` 10、`peer` 6。**本地实测**：`npm test` + `npm run build` + `npm run check:tools` → **23/23 loops，423 checks，0 failed**（`hlsw` 114、`hlclick` 65、`testdev` 18、`peer` 6；约 5 分钟）→ `artifacts/tool-loop/local-report.json`、`local-run.log`；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）；插件 `npm test` 12 套件。
- **Before/After 证据**（`artifacts/selection-state/`）：`selection-state-before-after.png` — **Before** = 线上旧构建 `0ed7437910e4`（旧选中逻辑）/ **After** = 本 PR `0ed7437910e4-dirty`；Nx25 全标+双值+自动1+多选 ON，真实鼠标/手机真触摸：两空格选中 fill `[.13,.24]`→`[.24,.24]`；多选第一次点已填 r3c4 未选格→选中 r3c4 `.24`；再点同数字 r6c6 仅 r6c6→r3c4+r6c6 都 `.24`；点不同数字 r1c7 未选格→r1c7 选中 `.24`；双色点空/边距 hl=[]→保持 4（+选区保持）；手机两空格 `.13/.24`→`.24/.24`；`before/results.json` vs `after/results.json`；排查阶段描述图与旧构建探针 `bug-report/`。
- **线上验证**：（2026-12-27 晚（续六），PR #35 合并 `12265181` → deploy run `52097266237` 成功 → gh-pages `8ca01a78`；线上 `meta sb-version` / `version.json` = `12265181e772`）：① 线上 `evidence-selection.mjs --tag live-after`（真实鼠标 1280×900 + 手机 390×844 真触摸）：多选选两空格 r1c1/r1c5 选中 fill 都是 `rgba(11,79,189,.24)`（Before 旧线上 `[.13,.24]`）；多选 ON 第一次点已填 r3c4 → 直接选中 `r3c4 .24`（Before `未选格`）；再点同数字 r6c6 → `[r3c4,r6c6]` 都 `.24`；点不同数字 r1c7 → 旧框清空、`[r1c7] .24`；双色点空 r2c1 → 高亮 4 保持（`hl=[r1c4,r2c8,r6c7,r8c9]`，Before `hl=[]`）+ 选区 r1c4 保持 + 反馈 `双色：…点空不取消高亮…`；双色点棋盘空白边距同样保持 4；手机真触摸两空格都 `.24`、`scrollWidth=390`；证据 `artifacts/selection-state/live-after/`；② 线上 `--only hlsw`：**114/114 checks 通过**（`artifacts/tool-loop/live-v35-hlsw-report.json`）；③ 部署 run 的 headless `check:tools` 全量通过。。

## 「立即刷新」加载反馈：加载态 + 内联启动页 + 已更新确认（2026-12-27 晚（续七））

用户 19:37 UTC：「我点了立即更新按钮呢，应该有个UI说“正在加载中”什么的，反正我点了半天才反应过来。我感觉应该是，其实已经生效了，但是要缓一缓。还是说我理解错了，是本来就是没点到」。

- **排查**（`probe-update.mjs` 线上自然耗时，`artifacts/update-feedback/live-before/`）：点到了且第一次点击就触发 `location.replace(href + '&v=<新版本>')`；旧页在导航开始时立刻被新文档替换，GitHub Pages 现取 `app.js?v=<新版本>` 很慢（实测桌面 5.2s / 手机 7.0s 才挂载棋盘，app.js 响应 4.5–6.9s）→ 期间整页白屏、无任何提示；新版本页面与旧版看起来一样 → 用户以为没点到。
- **改**：
  - `src/update-notice.js`：`UPDATE_RELOADING_KEY='sudoku-board-web:update-reloading:v1'`、`UPDATE_SLOW_MS=6000`、`UPDATE_DONE_MS=2800`、`updateNoticeText(phase)`（idle/loading/slow 文案）、`readReloading/writeReloading`。
  - `src/app.js`：`UpdateNotice` 加载态（`更新中` 胶囊、标题「正在加载新版本…」、副文案「马上就好，做题进度会自动保留，页面会自动刷新。」、主按钮禁用+旋转+「正在加载新版本…」、进度条、稍后隐藏、`aria-busy`）；`refreshForUpdate` 写标记 → 加载态上屏并停留约 0.32–0.4s（rAF×2 + 320ms；80ms 兜底）再导航；6s 未导航 → slow 文案「网络有点慢…」；挂载时移除 `#boot-splash`、清标记、弹 `UpdateDone`（「已更新 · 已更新到最新版本 · 新版本已生效；做题进度已自动保留。」，2.8s 自动消失/点击关闭）；`pageshow persisted` 复位加载态。
  - `index.html`：内联关键 CSS + `#boot-splash`（logo + 「正在加载新版本…」+ 「马上就好，做题进度会自动保留」+ 进度条；浅/深色；减少动效）+ 内联脚本读标记显示 → 新文档一解析就显示（不依赖 app.js）；App 挂载后移除。
  - `styles.css`：`.sb-update-loading` / `.sb-update-spinner` / `.sb-update-btn-spin` / `.sb-update-progress`（indeterminate）/ 禁用主按钮 / `.sb-update-pill-ok` + `.sb-update-check` 绿色确认条 / 深色与 ≤959、≤640 适配。
- **测试**：`update` 闭环 13→**18**（加载态、reloading 标记、启动页、重载后确认条、2.8s 自动消失+手动刷新不重弹）；`test/update-notice.test.mjs` 新增 `updateNoticeText`/`readReloading`/`writeReloading`/常量单测；`qa` 19、`hlsw` 114、`hlclick` 65、`peer` 6、`testdev` 18；全量 **23/23 loops / 428 checks**（约 5 分钟）；ui-check classic 83/83；插件 `npm test` 12 套件。
- **Before/After 证据**（`artifacts/update-feedback/`）：`update-feedback-before-after.png` — **Before** = 旧构建（HEAD `d5c2232` / 线上 `d5c22326748a`）/ **After** = 本 PR 本地构建；slow-server 给 `?v=` 文档 +0.6s、`app.js?v=` +3.5s；Before 0.18s 白屏→白屏到 app.js 到达（线上 5.2s/7.0s）→ 无确认；After 0.18s「更新中·正在加载新版本…」+禁用+进度条 → 0.7s 短暂空白（index 未到）→ 1.5/2.6s 启动页 → 重载后绿色「已更新到最新版本」→ 2.8s 消失；手机真触摸同流程；`live-before/` = 线上自然耗时探针（16 张 + `results.json` + `probe-natural.log`）。
- **线上验证**：（2026-12-27 晚（续七/续八），PR #36 合并 `879ba459` → deploy run `52106838537` 成功 → gh-pages `05b4f13c`；线上 `meta sb-version` / `version.json` = `879ba4598c3c`）：① 线上自然耗时探针 `probe-live-update.mjs`（桌面 1280×900 真实鼠标 + 手机 390×844 真触摸，无 slow-server 人为延迟）：桌面 `170ms toast loading（正在加载新版本…/禁用）；600ms 空白（新 index 未到）；1.2s 启动页（正在加载新版本…）；2.2s 启动页（正在加载新版本…）；3.6s 启动页（正在加载新版本…）；棋盘挂载 6.1s；挂载后 已更新确认条；+3.4s 棋盘`；手机 `170ms toast loading（正在加载新版本…/禁用）；600ms 空白（新 index 未到）；1.2s 启动页（正在加载新版本…）；2.2s 启动页（正在加载新版本…）；3.6s 启动页（正在加载新版本…）；棋盘挂载 5.3s；挂载后 已更新确认条；+3.4s 棋盘`；对照 Before 线上自然耗时（`artifacts/update-feedback/live-before/`）：点击→棋盘桌面 5.2s / 手机 7.0s，期间整页白屏无任何提示、无确认条；② 线上双值格探针 `probe-3state.mjs`：r1c1 底色 未选 `255,255,255` / 高亮 7 未选 `255,255,255`（Before 线上 221,230,246 浅蓝）/ 选中 `197,213,239`；`hlC` 0（Before 4）；高亮 6 候选格 255、已填 6 仍浅蓝+环；③ 线上 `--only update`：**1/1 loop / 18 checks / 0 failed（29.0s）**（`artifacts/tool-loop/live-v36-update-report.json`）。。

## 高亮背景恢复 + 选中的双值格只留一种蓝（2026-12-27 晚（续九），修正续八）

用户 21:16 UTC：「不对不对，就是有相同高亮的话，还是那个格子，包括候选数是包含对应高亮数字的那个格子也要。背景蓝色你知道吗？现在没了」；21:18 UTC：「你是不是哪里理解错了呀？是那种浅灰色，不要你这个，下回好好理解一下需求啊」。

- **续八理解偏了**：把 19:44「双值格三种状态应该就两种」误读成「候选格不要高亮底色」，删掉了候选格/双值格的浅蓝高亮背景（线上 `879ba459`）；用户明确否定——相同高亮时**已填同数字格 + 候选含该数字的格**都要保留浅蓝背景（用户 21:32 确认：是**浅蓝**不是浅灰——旧底色一直是 `highlightFill` 白底上 `221,230,246` 的浅蓝，没有引入任何灰色）。
- **真正的第三态**（旧线上 `12265181` 就有）：**选中的双值格 + 高亮**时，未选中候选的 fake 小方片先铺 `.14` 浅蓝、再被 `.24` 选中蓝盖住 → 6 周围出现更深的蓝 `178,199,234`（同格：底 197 / 6 小块 178 / 7 框 197）；未选中高亮时整格浅蓝 `221,230,246`（6 小方片 222,230,247 ≈ 同底），7 白框留白。所以「两态」= 高亮时**未选浅蓝 / 选中蓝**，不是删掉浅蓝。
- **改**（`src/70-render-board.js`）：
  - `hlInfo`：`hlTintList` 恢复收「已填同数字值格 + 候选含高亮数字的格」（`asValue` 区分；值格另进 `hlValueCells` 画蓝环）。
  - `highlightTints`（续六保留）：未选格 fill=`theme.highlightFill`；选中的格 fill=`none`（不叠浅蓝，保持 `.24` 选中蓝）。
  - `buildBoardCandidateMaskCell(…, selected, …)`：`cellTinted = (hlXYCell || hlMask !== 0) && !selected`；未选高亮时 unboxed 候选 fake 小方片加 `highlightFill` shade（与格底浅蓝同色）；**选中时任何小方片都不加 shade**（白底小方片 + 顶层 `.24` 选中蓝 = 与格底同色 197 → 深块消失）；boxed 候选（双值白框/候选色/双色）保持自身 box fill，不加 fake shade。
  - 不变：已填同数字格浅蓝+蓝环、候选数字 accent 粗体、白框描边 accent、XY 高亮、选中统一 `.24`；纯 view，stateId/历史不变。
- **结果**：高亮时双值格只有两态——未选浅蓝 `221,230,246`（7 白框留白+蓝描边；6 小方片同灰）/ 选中蓝 `197,213,239`（整格一种蓝，无深块）；无高亮时未选白 / 选中蓝；已填同数字格始终浅蓝+蓝环。
- **测试**：`test/run.mjs` 恢复候选格浅蓝 tint 断言（tint 格 = 所有候选含该数字的格；`hlC` 4 / 27；候选数值仍 accent+800）；新增选中态断言（选中格 highlight 节点 fill=none；选中格 unboxed 小方片无 shade 且 mask fill=blank；未选高亮格 shade=highlightFill；选中值格 tint=none 仍带环）；`ui-check` 高亮断言恢复（r2c1 候选格 tint 回来）；`hlsw` 114、`hlclick` 65、`peer` 6、`qa` 19、`update` 18、`two` 10；全量 **23/23 loops / 428 checks**；plugin 12 套件。
- **证据**（`artifacts/hl-restore/`）：`hl-restore-before-after.png` 三列（**旧续六** = 线上 `12265181` 探针 / **续八** = 当前线上 `879ba459` 探针 / **续九** = 本次修复本地构建）+ 像素取样表 + 2× 放大；`old/`、`before/`、`after/` 各 7 张 + `results.json` + `probe.log`；`crops/`；采集脚本 `probe-3state9.mjs`（真实鼠标，同一点击流程）；README。
- **线上验证**：（2026-12-27 晚（续九），PR #37 合并 `4b253a4e` → deploy run `52116126820` 成功 → gh-pages `17ff5f75`；线上 `meta sb-version` / `version.json` = `4b253a4e81c8`）：① 线上 `probe-3state9.mjs`（同 Nx25 流程 + 真实鼠标；`artifacts/hl-restore/live-after/`）：高亮 7 未选 r1c1 格底 **221,230,246**（浅蓝）/ 6 小方片 222,230,247 ≈ 同底 / 7 白框 255,255,255 留白；r2c1 221,230,246；`[data-sb-highlight="candidate"]` = 4（r1c1,r1c5,r2c1,r2c5）；选中 r1c1 + 高亮 7：r1c1 格底 197,213,239 / 6 小方片 **197,213,239** / 7 白框 197,213,239（整格一种蓝，旧续六 178 深块已无）；r2c1 未选高亮 221,230,246；r1c1:6 无 shade（未选 r1c5:2,3/r2c1:6/r2c5:2,3 仍有 .14 shade）；高亮 6 未选 r1c1 221,230,246 / 6 小方片 222,230,247；已填 7 r4c6 221,230,246+环（三版未变）；② 线上 `--only hlsw`：**1/1 loop / 114 checks / 0 failed（223.3s）**（`artifacts/tool-loop/live-v37-hlsw-report.json`）。。

## 快捷按钮开启态＝浅蓝底＋蓝字（两态、hover 不变）（2026-12-28 凌晨（续十一））

- **反馈**（00:16 UTC）：用户「双值格啊、自动填一格啊这些，它们现在是两个状态没错，但是开启的状态不对，开启状态我希望按钮的背景是浅蓝色。你能明白这件事情吗？」→ 续十把「两态」做成了开启 = 与未选同底、只改蓝字；用户要的是开启 = **浅蓝底 + 蓝字**（两态不变：关闭 = 中性底 + 深字；hover 不改变任何一态）。
- **线上旧构建 `e6132be0` 实测**（`artifacts/quick-on-lightblue/before/`）：开启 双值/多选 静止与 hover 都是底 `247,246,242` + 蓝字 `27,70,181`（与关闭同底）；深色开启 = 底 `26,33,42` + 字 `185,210,255`；窄屏开启 = 白底 + 蓝字；DSH 卡片开启 = 实心深蓝 `#0b4fbd` + 白字。
- **改**：
  - `web/styles.css` 快捷行：开启（`[aria-pressed="true"]`，含 `:hover:not(:disabled)` / `:focus-visible`）= **浅蓝底 `--accent-soft` `#edf2ff`（`rgb(237,242,255)`）+ 蓝字 `--accent` `#1b46b5`（`rgb(27,70,181)`）+ 浅蓝描边 `rgba(27,70,181,.34)`**；关闭 = `--surface-soft` `#f7f6f2` + `--ink` `#1b2330`；`:hover` 不再改开启态的底/字/描边（hover 关闭态只加深描边）→ 仍然只有两态。深色：开启 `--accent-soft` `#16233b`（`22,35,59`）+ `--accent` `#7fa9ff`（`127,169,255`），关闭中性深底 `#1a212a` + 浅字 `#e9edf4`。窄屏 ≤959：媒体查询只把关闭态底设为 `--sb-control-bg`（白），开启态保持浅蓝（不再被压回白底）。
  - `dsh/plugins/sudoku-board/src/75-render-ui.js` DSH 卡片/侧栏快捷行：双值/自动1/多选开启态用 `--sb-chip-bg` / `--sb-chip-text` / `--sb-chip-border`（浅 `#e8f1ff` / `#0b4a9e` / `rgba(11,79,189,.26)`；深 `#1a3152` / `#a9d3ff` / `rgba(134,193,255,.38)`），取代实心深蓝+白字（`--sb-active-bg/text`）；关闭/撤销/重做与工具 tab 未动。
- **结果**（`artifacts/quick-on-lightblue/`：Before 线上 `e6132be0` / After 本次；同 Nx25 流程真实鼠标）：A 开启 双值+多选 静止 `247,246,242 → 237,242,255`（文字均 `27,70,181`，未选仍中性底+`27,35,48`）；B hover 开启的多选 = 与静止逐项一致（`237,242,255` / `27,70,181` / 描边不变），hover 关闭只加深描边；C 三项（双值+自动1+多选）开启全为浅蓝底+蓝字；D 全关不变；E 深色开启 底 `26,33,42 → 22,35,59`、字 `185,210,255 → 127,169,255`；F 窄屏 390 开启 底 `255,255,255 → 237,242,255`；G DSH 卡片开启 深蓝实心+白字 → 浅蓝 `#e8f1ff` + 蓝字 `#0b4a9e`（`ui-check --classic` 同序列 `classic-mefr-bilocal-760.png`）。
- **测试**：`quick2` 升为 **14 checks**（初始全关中性与无浅蓝；开启浅蓝底+蓝字；两项/三项开启；hover 开启底/字/描边不变；hover 未选只加深描边；关双值回中性底；窄屏 390 开启浅蓝/关闭白；窄屏 hover 开启仍浅蓝；深色开启 `22,35,59`+`127,169,255` / 关闭 `26,33,42`+`233,237,244`；深色 hover 不变；深色关多选回中性深底）。全量 `check:tools` **26/26 loops / 467 checks / 0 failed**；`ui-check --classic` **83/83**（31 shots）；plugin `npm test`、web `npm test` 通过。
- **证据**（`artifacts/quick-on-lightblue/`）：`quick-on-lightblue-before-after.png`（A–F Web 快捷行 1.7× 裁剪 + G DSH 卡片 ui-check 截图；两列 Before 线上 `e6132be0` / After 本次 + 颜色对照表）；`before/`、`after/`（各 12 张 Q 裁剪 + 5 张整页 + `results.json` + `probe.log`）；`crops/`；`probe-round11.mjs`；README。
- **线上验证**：（2026-12-28 凌晨（续十一），PR #39 合并 `57276c4c` → deploy run `52138413633` 成功 → gh-pages `89c6d057`；线上 `meta sb-version` / `version.json` = `57276c4c063b`）：线上 `probe-round11.mjs`（`artifacts/quick-on-lightblue/live-after/`；同流程真实鼠标）：开启 双值+多选 静止 底 `rgb(237, 242, 255)` + 字 `rgb(27, 70, 181)`（旧 247,246,242）；hover 开启的多选 底 `rgb(237, 242, 255)` + 字 `rgb(27, 70, 181)`（与静止一致，border 不变）；三项开启 底 `rgb(237, 242, 255)` + 字 `rgb(27, 70, 181)`；全关 底 `rgb(247, 246, 242)` + 字 `rgb(27, 35, 48)`；深色开启 底 `rgb(22, 35, 59)` + 字 `rgb(127, 169, 255)`；窄屏 390 开启 底 `rgb(237, 242, 255)` + 字 `rgb(27, 70, 181)`；线上 `--only quick2`：`quick2` **14 checks / 0 failed**（`artifacts/tool-loop/live-v39-quick2-report.json`）。

## 删候选后高亮蓝底退场 + 快捷按钮行只有两态（2026-12-27 深夜（续十））

用户 23:12 UTC：「我在删除候选数的时候，这个候选数肯定一般是高亮那个数字，然后因为删去了之后，这个格子就没有那个高亮数字的话，那这个格子的浅蓝色背景就不需要了」；23:15 UTC：「你看一下多选啊，这一排的按钮，还是会有那种就是选中，然后背景浅蓝和没有选中三个状态。你检查一下，就是选中的是背景不浅蓝，但是文字应该是蓝色了。三种状态不对，就应该是只有两种状态」。

- **排查**（`artifacts/quick-two-states/`：线上 `b2bd3201b95d` 探针 before / 本次 after，真实鼠标）：
  1. **候选删除**：候选页签删数字要先选中格（或点候选数字让格选中）再按 1–9 / 点按钮（或只删 / 清空）；删掉当前高亮数字后，格虽已无该候选，却**仍保持选中** → 蓝底 `197,213,239`（选中蓝）+ 蓝框，用户看到的「浅蓝色背景」就是它。旧：删后选区 `[r1c1]` 仍在；多选批删后 `[r1c1,r1c3,r2c1]` 仍全蓝。
  2. **快捷按钮行**（撤销 / 双值 / 自动1 / 多选 / 重做）：旧 CSS 的 `:hover` 规则（`(0,4,1)`）权重高于 `[aria-pressed="true"]`（`(0,3,1)`）——选中的按钮被 hover（或触摸点按后 hover 残留）时底色从浅蓝 `#edf2ff` 回退为米色 `#f7f6f2`、文字仍蓝；未被 hover 的选中按钮（如旁边的双值）仍是浅蓝底 → 同一个「选中」两种外观，再加未选深字就是 **3 态**（选中 / 背景浅蓝 / 没有选中）。另外「重做」是白/透明底，与其它未选按钮（米色）也不一致。
- **改**：
  - `src/87-board-card.js` `runAction`：候选模式删数字（`candidate` / `clearCandidates`：1–9 切换、只删、清空）后，若某选中格因此**不再含当前高亮数字**（`highlightDigit` 1–9），把它从选区移除（`setSelectionState`，保留多选按钮状态与锚点）→ 该格回到普通白底；仍含高亮数字的格、删非高亮数字、高亮关闭时的删除都保持选区；撤销恢复候选后高亮浅蓝底回来（选区保持空）。
  - `web/styles.css` 快捷行：5 个按钮统一中性底（桌面 `#f7f6f2`；≤959 窄屏白 `--sb-control-bg`；深色 `--surface-soft`）；`[aria-pressed="true"]` 不再设浅蓝底/蓝边，只把文字设为 `--accent`（`#1b46b5`）；`:hover` 不再改底色、只加深描边 `--border-strong` → 按下态 hover 与静止完全一致；重做也与其它同底。选中/未选**只差文字颜色**（蓝 / 深色）两态。
- **结果**：高亮 7 时删掉 7 候选的格自动退出选区（b2 前后：`197,213,239 → 255,255,255`；其它仍含 7 的格继续浅蓝）；多选批删后全部退出选区、`多选` 按钮保持 ON；快捷行：静止与 hover 的选中按钮底色都 = 未选底色 `247,246,242`，文字 `27,70,181`（蓝）vs 未选 `27,35,48`；窄屏 390：5 按钮底 `255,255,255`、仍只差文字色。
- **测试**：新增工具闭环 `candhl`（17 checks：单格删高亮 7 / 删非高亮 6 保留选区 / 点 7 按钮 / 多选批删 / 清空 / 只删 / 撤销恢复 / 高亮关闭保留选区）与 `quick2`（11 checks：初始 5 按钮同底同深字；选中=同底蓝字；hover 选中/未选均不改底色只加深描边；关掉恢复深字；390 窄屏白底仍两态）。既有回归 `candidate` 20、`multi` 10、`timeline` 10、`qa` 19、`peer` 6 全过。
- **证据**（`artifacts/quick-two-states/`）：`quick-two-states-before-after.png` 两列（旧=线上 `b2bd3201b95d` / 新=本次）+ 像素/计算样式表；`before/`、`after/` 各 12 张 + `results.json` + `probe.log`；`crops/`；采集脚本 `probe-round10.mjs`（真实鼠标 + hover）；README。
- **线上验证**：（2026-12-27 深夜（续十），PR #38 合并 `cae13edf`；其后 `fa485f3d`（硬核第二弹）合入 main 含本次改动 → deploy run `52133983826` 成功 → gh-pages `96a58f1e`；线上 `meta sb-version` / `version.json` = `fa485f3d6ba9`）：① 线上 `probe-round10.mjs`（同 Nx25 流程 + 真实鼠标；`artifacts/quick-two-states/live-after/`）：快捷行静止——`双值`/`多选` 选中 bg `rgb(247, 246, 242)` / fg `rgb(27, 70, 181)`（旧 `237,242,255`）；未选 `自动1` bg `rgb(247, 246, 242)` / fg `rgb(27, 35, 48)`；`重做` bg `rgb(247, 246, 242)`（同底）；hover 选中 `多选`：bg `rgb(247, 246, 242)` / fg `rgb(27, 70, 181)`（与静止一致，只描边 `rgba(27, 35, 48, 0.2)`）；窄屏 390：bg `rgb(255, 255, 255)`、选中 fg `rgb(27, 70, 181)`；删 7 后 r1c1：选区 []、`plain`（旧：选区 ['r1c1']、selected 蓝）；多选批删后选区 []、多选按钮仍 true。② 线上 `--only candhl,quick2,a1hl`：**`candhl` **17 checks / 0 failed**、`quick2` **11 checks / 0 failed**、`a1hl` **8 checks / 0 failed****（36 checks / 0 failed，`artifacts/tool-loop/live-v38-targets-report.json`）。

### 续十·补充：自动1 填入不切换高亮数字（2026-12-27 深夜，23:42 UTC 用户反馈：删候选引发的自动填一 / 开自动1 整批填入都不切换高亮）

- **现象**（旧 线上 `b2bd3201b95d`，见 `artifacts/auto1-highlight/before/`）：自动1 填「当前选中格」/级联格时，选区驱动的高亮 effect 把「选中格变成已填」当显式填数 → 高亮跳成自动填入的数字。
  - **A 删候选→自动1**：高亮 7 → 开自动1 → 选 r2c6 `{2,3}` → 删候选 2 → 自动1 填 r2c6=3（并级联共 39 格）→ 旧：高亮 **3**（hlV 9 个 3：r1c3,r2c6,r3c7,r4c5,r5c9,r6c1,r7c4,r8c2,r9c8）；新：高亮仍 **7**（hlV 9 个 7：r1c1,r2c5,r3c8,r4c6,r5c2,r6c9,r7c7,r8c3,r9c4）。
  - **B 开自动1 整批**：高亮 7 → 选 1 候选格 r3c4 `{6}` → 按 N 开自动1（填 18 格）→ 旧：高亮 **6**（hlV r3c4,r6c6）；新：高亮仍 **7**（hlV 9 个 7）。
  - 两种场景填入结果两边完全相同（r2c6=3、r3c4=6）。
- **改**（`src/87-board-card.js`）：`noteAutoSingleHighlightSkip(plan)` 在自动1 填入当前选区最后一格时记录 `{sig: cell:digit, editor: plan.editor}` 到 `autoHlSkipRef`（自动1 effect 级联 + `handleAutoSingleToggle` N 开启两条路径）；选区高亮 effect 在 sig 变化时先消费 skip（`skip.sig===sig && skip.editor===editor` 同一次自动1 输出）→ 记下 sig 但**不调用 `setHighlightDigit`**；「选中格从已填变空」丢焦点条件收紧为 `prevDigit === 当前高亮数字` → 撤销自动1 后高亮仍 7（不再清 0）；显式填数（`runAction fill`）/点已填格（`selectCell`）/高亮按钮/清除照常切。
- **测试**：新增闭环 `a1hl`（8 checks）：A 删候选 2 → r2c6 自动填 3 + 高亮仍 7 + 合并节点含 `自动1` + 撤销候选恢复且高亮仍 7、选区保留；B 选 r3c4 开自动1 → 填 6 + 高亮仍 7 + 撤销后仍 7；C 显式填 5 → 高亮 5、点已填 7 → 高亮 7。`auto1` 11/11 仍过。
- **证据**（`artifacts/auto1-highlight/`）：`auto1-highlight-before-after.png`（2 列 Before 线上 `b2bd3201b95d` / After 本次 × 2 行 A/B + 状态对照表）；`before/`、`after/` 各 5 张 + `results.json` + `probe.log`；`crops/`；`probe-auto1hl.mjs`；README。
- **线上验证**：（同一 PR #38 / 同一线上构建 `fa485f3d6ba9`；含 `fa485f3d`）：线上 `probe-auto1hl.mjs`（`artifacts/auto1-highlight/live-after/`）：A 删候选 2 → 自动1 填 r2c6=3：`hlDigits` = ['7']（旧 3）、hlV = r1c1,r2c5,r3c8,r4c6,r5c2,r6c9,r7c7,r8c3,r9c4（9 个 7）；B 选 r3c4 开自动1 填 r3c4=6：`hlDigits` = ['7']（旧 6）、hlV = r3c8,r4c6,r5c2,r6c9,r7c7,r8c3,r9c4（9 个 7）；线上 `--only a1hl` 见上（`a1hl` **8 checks / 0 failed**）。

## （历史，已由续九修正）双值格「三种状态 → 两种状态」：候选格不再铺高亮浅蓝底（2026-12-27 晚（续八））

用户 19:44 UTC：「你确定都修了吗？比如说双值这个格的那个三种状态应该就两种啊，现在还是三种状态」。续八当时把候选格/双值格的浅蓝高亮背景去掉（`hlTintList` 只收值格、`cellTinted` 不再随数字高亮）；21:16 用户明确否定（「背景…现在没了」）→ 候选格浅蓝背景在续九恢复。续八保留的有效部分：选中的格不叠高亮底色（`highlightTints` fill=none）与候选小方片按选中态处理（续九扩展为 `selected` 时不加 shade）。历史证据见 `artifacts/bilocal-two-states/`（README 已标注被续九修正）。


## `重做` = 时间轴末尾追加「重启」环节（单次点击、取消二次确认）（2026-12-27 晚（续））

用户：「重做应该是在当前的步骤线后面，最后加一个重启的环节。这下重做本身呢，就不需要说再点一次确认。再点一次确认，这个本身呢，也超出了按钮」→ 旧版两步确认（`重做` → `再点一次重做`，文字变长溢出）全部取消，**点一次 `重做` 立即生效**，同时在**当前时间轴末尾追加一个 `重启` 环节**。

- **交互**：`重做` 按钮文字始终是 `重做`（不再变 `再点一次重做`、无 2.5s 自动解除、无加宽/红色确认样式）；一次点击后反馈 `已重做：已在时间轴末尾追加「重启」并回到题目最初（前面的步骤保留，可回看；撤销会记录「撤销：重启」）`；盘面照旧清空本次填数/候选/着色/边界/链/候选色/双色/ALS/选区/多选/高亮/链接隐藏/双色隐藏/自动1/双值自动跟随并回到题目最初（经典盘只剩给定、非经典回卡片初始题面）。
- **时间轴**：在当前时间轴末尾追加一个 `重启` 块（`kind:'restart'`，暗红实线块；`data-sb-history-kind="restart"`；不并入相邻编辑/撤销；连续两次重启也是两个独立块）；**前面的步骤全部保留**；新操作（含回看后点 `重做`）接在 `重启` 之后并丢弃灰色 future 分支。
- **回看 / 前进**：点 `重启` 之前的块 → 盘面回到那一步，`重启` 与更后步骤保留为灰色 future 块；点灰色 `重启` 块 → 前进回题目最初（`重启` 为当前块）。
- **撤销**：`重启` 作为有效操作压入撤销栈 → 共享 `撤销`（Z）追加 `撤销：重启`，盘面退回重启前；再撤销继续往前。重启后继续做题：`… → 重启 → 填 …`，撤销新填数回到 `重启`（题目最初），再撤销才退回重启前。
- **草稿 / 刷新**：不再清草稿——`开始 → … → 重启` 与题目最初盘面保存在草稿里；刷新后时间轴保留、`重启` 为当前块、盘面仍是题目最初；`做过`/进度因 `edited=false` 清除（选关卡片不再标做过）；`重做` 按钮在题目最初禁用，撤销/回看/再编辑后恢复可用。
- **快照 / 导出**：`history.nodes` 保留 `… → 重启` 标签；导出记录 timeline 照常标 future；`stateId` 回到题目最初。
- **测试**：`redo` 闭环重写为 **14 checks**（单次点击即回题目最初、`重启` 追加到末尾且旧步骤保留、草稿保留 + 刷新仍题目最初且时间轴/`重启` 在、回看使 `重启` 变灰 + 点灰 `重启` 前进、`撤销：重启` 退回重启前、导出 `history.nodes`、重启后继续做题 `… → 重启 → 填 …`）；`fill`/`auto1`/`import` 改单次点击并断言 `重启` 块 + 草稿保留；`classic.test` 新增 `重启` 节点测试（effective stack / 块不合并 / 回看 future / `撤销：重启` 弹出 / 快照摘要 / 草稿编解码保留 kind）；`run.mjs` 断言按钮恒为 `重做`、标题说明追加 `重启`、无 armed 样式；`ui-check` 两处 `重做` 断言改单次点击 + `重启` 块 + 草稿保留。
- **Before / After 证据**（`artifacts/redo-timeline/`）：`redo-timeline-before-after.png` — **Before** = 线上旧构建 `cd5d78ae`（点一次只变 `再点一次重做`、不重置；再点后时间轴清回 `开始`、草稿清空）；**After** = 本 PR 构建（点一次立即回题目最初，时间轴 `开始 → … → 重启` 旧步骤保留、`重启` 为当前块；回看时 `重启` 变灰可前进；`撤销` 记 `撤销：重启` 退回重启前）；同一 Nx25 场景（填数+候选+着色 → 重做 → 刷新/回看/撤销），真实 Chrome CDP 鼠标/键盘，桌面浅色 + 窄屏/深色补充。
- **回归**：`npm test` + `npm run build` + `npm run check:tools` → **20/20 loops / 332 checks / 0 failed**（续三新增 `hlclick` 后为 21/21 / 397，见上）；线上验证（run `52057946726` / gh-pages `152ad0da` / 线上 `7644cd53dcd3`）：`live31` 真实 CDP 重做流程与本地一致（点一次 → 24 给定、`开始→填 r1c1=6→重启` 当前、draft 保留；回看 → 25 值+重启灰块；前进/刷新 → 24 值+重启当前；`撤销：重启` → 25 值+3 步）；线上 loop 子集 `--only redo,hlsw,qa,fill,auto1,import`：**6/6 loops / 189 checks / 0 failed**（`fill` 28、`auto1` 11、`redo` 14、`import` 5、`qa` 19、`hlsw` 112；线上约 8 分钟）；证据 `artifacts/redo-timeline/live-after/`、`artifacts/tool-loop/live-v31-report.json`。

## 高亮重复点同数字已填/预置格不再忽亮忽灭（2026-12-27 晚（续三））

用户：「电脑、Pad、手机可能都有这样的问题bug」→ 用真实鼠标探针在线上 `7644cd53` 复现（**与手机胖手指/滚动无关，三端都会**）：点给定 `r2c3(8)` → 高亮 8（5 个 8 全亮）；**再点另一个同数字给定 `r3c6(8)` → 高亮被取消（灭）**；再点又亮 → 点预置的多个相同数字时「有时能切有时不能切」；手机真触摸（续二手掌/滚动修完后）同样复现；候选/链/双色/ALS 构建器全中招。**根因**：PR #30 的「同数字 → toggle off」判断的是 `highlightDigit === d`，不分是不是同一格；与反馈文案「再点该格取消」不一致。

- **锚点规则**（新增 `highlightCellRef`）：点已填格 `d`——当前高亮为 `d` 且点的是**同一锚点格** → 取消；否则 → 高亮 `d`（同数字另一格=保持并把锚点移到新格；不同数字=切换）。`xy` 视为不同；点空保持 sticky；数字/XY 按钮、清除 0、链/双色/候选色点空白边距、重做 → 锚点清空（之后首次点已填格会保持并成为锚点）；填数（含自动1）→ 锚点=所填格；多选 ON 不变（同数字纯勾选/异数字切换并清框）；Ctrl/Cmd/Shift 纯选择不变；ALS 构建器已填格同规则（不加组、不改选区）。
- **测试**：新增工具闭环第 21 条 **`hlclick`（65 checks，约 33s）**：真实鼠标 × 8 工具 —— `r2c3(8)` 高亮 8 → `r3c6(8)` **仍 8** → 再点 `r3c6` 取消；`r1c4(4)→r4c9(8)` 切 8 → 旧格 `r2c3(8)` 仍 8 → 再点 `r2c3` 取消；全程 24 给定 / `steps=0`；非高亮工具反馈「已高亮数字 8（再点该格取消）」/「已取消高亮」（ALS 构建器提示不能加入组、组数 0、不改选区）；填 `r1c1=6` 锚点 → 点空 `r1c2` 保持 6 → 再点 `r1c1` 取消；**Pad 768×1024 + 手机 390×844 真实触摸**（半径 30–32）：`r2c3(8)` → `r3c6(8)` 仍高亮 8、再点 `r3c6` 取消。`hlsw`（112）、`redo`、`qa`、`fill`/`auto1`/`import` 等既有闭环与 `ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标） 继续通过。
- **Before / After 证据**（`artifacts/highlight-samedigit/`）：`highlight-samedigit-before-after.png` — **Before** = 线上 `7644cd53dcd3`；**After** = 修复构建 `7644cd53dcd3-dirty`；电脑 1280×900 鼠标（高亮工具 + 候选工具）、Pad 768×1024 触摸、手机 390×844 触摸：第二次点同数字格 Before 高亮灭 / After 仍高亮 8；再点同一格两边都灭（After 取消 / Before 又亮）；`before/results.json`、`after/results.json`。
- **回归**：`npm test` + `npm run build` + `npm run check:tools` → **21/21 loops / 397 checks / 0 failed**（`hlclick` 65、`hlsw` 112；约 4.5 分钟；续四加 `peer` 后为 22/22 / 403，见上）；线上验证 （2026-12-27 晚，PR #32 合并 `5aaf1915` → deploy run `52060508440` 成功 → gh-pages `96079d4f`；线上 `meta sb-version` = `5aaf1915678e`）：`live-after` 在线上重复同一测试——电脑 1280×900 鼠标（高亮/候选）、Pad 768×1024 触摸、手机 390×844 触摸：第二次点另一同数字 8 格**仍高亮 8**（Before 线上 `7644cd53` 为灭）、再点同一格取消；线上 `--only hlclick` **65/65 checks 通过**（约 3 分 18 秒）；证据 `artifacts/highlight-samedigit/live-after/`、`artifacts/tool-loop/live-v32-hlclick-report.json`。。

## 手机粗手指点已填/给定格高亮切不了修复（2026-12-27 晚（续二））

用户：「我点已经填的，或者填之前预设的那些数字，还是高亮切换不了呢。就是有时候能切换，有时候不能切换。就我手机手指头粗啊」→ 用真实 CDP 触摸（`Input.dispatchTouchEvent`，390×844，`radiusX/radiusY` 接触面积 + 30–40px 手指滚动）复现：**高亮 toggle 逻辑本身正常**，是触屏手势层吃掉了胖手指的点击：

- **胖手指被当手掌忽略**：`PALM_CONTACT_MIN_PX` 56px（≈15mm）< 粗手指接触斑 15–25mm（56–95px）→ 60–68px 接触被判 palm，`gesturePointerDecision` 返回 `ignore`，整次轻点被丢弃；接触面积在 56px 上下浮动 → 「有时能切有时不能切」。修：阈值提到 **140px**（≈37mm；真手掌/脸颊 40–80mm=150–300px 仍忽略；笔优先/多指/掌缘保留）。
- **30–40px 粗手指滚动 = 死区**：旧 `TAP_SLOP_TOUCH=28` 任意方向超过即 `scrollMode`：不轻点也不滚动（首帧丢位移 + 单 move 事件 0 滚动），横滚越过格界也丢。修：`TAP_SLOP_TOUCH=40`；`gestureTouchDragIntent`：仅 `|dy|>40 且 |dy|≥1.2·|dx|` 进手动滚动，横向/斜向 ≤72px 仍轻点，>72px 才放弃；轻点按**按下格**结算（滚过格界仍切 r4c4），滚动进入时补齐 `pointerdown` 以来位移（1:1 跟手：向上 48→scrollY 48、100→100）。
- **聊天卡/置顶浮层 `hint` ReferenceError（ui-check 抓到）**：`renderEditorToolbar` 非 sidebar 布局 note 行用了只在 sidebar 分支声明的 `hint` → 填数/候选模式选已填格且高亮激活时聊天卡卸载；把 `hint` 提到两布局共用（web 走 sidebarMode 不受影响）。
- **验证**：定向探针：接触半径 26/30/34/40/50/60/68（宽 52–136px）点 r4c4 全部选中+高亮 2；72/80（144/160px）仍按手掌忽略；下滚 30/36/40px 仍轻点（高亮 2、不滚），42/48/60/80px 进滚动；横滚 30–70px 轻点、75/90px 放弃；斜滚 [30,38] 轻点、[30,45] 滚动；170×170 手掌忽略；粗手指随机模拟（接触宽 48–72px、滚动 0–42px）旧版 20/28（8 次 palm）→ 新版 **36/36**。`hlsw` 新增 10 条真实触摸断言（102→**112 checks**）：胖手指半径 32 点给定/自己填格、半径 33+滚 8px toggle、38px 下滚/34px 横滚越界仍按按下格切高亮、半径 30+34px 下滚切 5、半径 32+30px 斜滚切 4、170×170 手掌忽略、竖向拖 100px 页面跟手 1:1 滚动且不误切；`run.mjs` 新增 `gestureTouchDragIntent` 与 palm 140 单测；`ui-check` phase0 重写为当前触屏模型并修历史漂移断言（弱链 `#a85a0f`、单次重做等）。
- **Before / After 证据**（`artifacts/touch-highlight/`）：`touch-highlight-before-after.png` — **Before** = 线上旧版 `cd5d78ae`，同一 390×844 真触摸 6 步（半径 30–34、滚动 8–36px）**0/6** 成功（高亮/选区无变化）；**After** = 本 PR 构建 **6/6** 成功，加手掌忽略与 1:1 滚动。`touch-battery-before-after.json` 记录每步前后状态。
- **回归**：`npm test` + `npm run build` + `npm run check:tools` → **20/20 loops / 332 checks / 0 failed**（`hlsw` 单跑 **112 checks**；续三后 21/21 / 397）；线上验证（run `52057946726` / gh-pages `152ad0da` / 线上 `7644cd53dcd3`）：`live31` 同一 6 步真触摸 **6/6** 通过（S1 2 / S2 off / S3 5 / S4 4 / S5 6 / S6 2）、170×170 手掌忽略、竖拖 100px→scrollY 100；`hlsw` 线上 112/112；证据 `artifacts/touch-highlight/live-after/`、`artifacts/tool-loop/live-v31-report.json`。

## 点选优先（取消长按多选/抖动死区）+ 图标 v6.1 小尺寸简化/主屏缓存 -v8（2026-12-27 晚）

用户 11:03–11:08 UTC（PR #30，分支 `agent/sudoku-puzzles-af120ba06859-gesture-v8`）：
- 「网页打开左上角的头像很糊啊，icon很糊，然后添加到主屏幕时候产生的那个图标也不是你这个」
- 「我要某种长按还是怎么着才能切换高亮，是咋回事啊？」「是不是长按多选这个功能和切换高亮是冲突的呀？这个判断有点不对吧？」
- 「不能说我按的时候稍微有一点偏移就会认为是多选，但其实又没有多选，又没有切换高亮。我手啊、鼠标啊总会抖一下，对不对？」
- 「然后我想选那个格子去候选数，也很难选中，要按好久才能切换到我想的那格子。就说如果搞不定，你就去参考网上的那个数独网站好不好？你不要随你感觉写，然后各种判断又是冲突的，整个工具都被你搞坏了」

### A. 点选优先（参考 sudoku.coach 的直觉；干掉自创的长按/阈值判定）

**根因（实测旧构建 `9c47b00-dirty`）**：
- **鼠标 6px 死区**：按下后手抖/移动 >6px → `moved=true` → `finish(null)` + `suppressTrailingClick` 把原生 click 也丢了 → **既不选格也不切高亮**（`compare.json` 旧：`jitterFilled sel=[] hl=[]`、`jitterEmptyCandidate sel=[]`）。「选格子去候选数要按好久」就是它：必须手稳到 <6px 才选中。
- **长按 500ms + 抖动被当成一次性多选**：按住稍久（犹豫/手慢）+ 稍微移动 → 进入 `selectOneShot`/`paintSelectTo` 一次性多选（`多选` 按钮仍是 OFF！）且不切高亮 → 用户体感「被当成多选，但又不是多选，也没切高亮」。
- 触屏 14px 漂移即滚页/丢点；整个手势是自创阈值叠加，和「点已填格=切高亮」互相打架。

**新模型（点选优先，简单可预测）**：
- **鼠标（多选 OFF）**：完全交给浏览器原生 click —— 选格 / 点已填格切高亮 / 再点取消 / Ctrl·Cmd·Shift 纯选择；**没有 pointer capture、没有 6px 死区、没有长按画画**。手抖 9×5px 照样点中。Ctrl/Cmd/Shift 点由 pointerup 合成处理（macOS 会把 Ctrl+click 变成 contextmenu，不再误触右键菜单）。
- **触屏（多选 OFF）**：轻点 = 选格 + 已填格切/取消高亮；**抖动容差 28px**（10–20px 漂移仍是轻点，不再滚页/丢点）；**没有 500ms 计时器**：按住多久松手都算轻点（高亮照样切）；超过 28px 的拖动才是手动滚页。
- **手写笔**：轻点容差 18px；按住拖动 = 一次性逐格加选（不切高亮）；不再有长按计时。
- **多选只由明确入口开启**：`多选` 按钮；桌面 `Ctrl/Cmd+click`、`Shift+click` 矩形；手写笔按住拖动；多选 ON 后拖动 = 逐格加选（鼠标/触屏/笔；拖动阈值即上面的 slop，轻点仍走原生 click 切换）。
- **长按不再触发多选/一次性多选**：按住不动再松手 = 普通点击（选格/切高亮）；`多选` 按钮状态始终真实反映「是否多选」。
- 帮助弹窗 `p-touch` / `p-home` 文案、README/SKILL 同步；旧的「长按 500ms＝一次性多选」「触屏长按进入多选」描述**已作废**（下方历史段保留原文，以本节为准）。

**代码**：`client.js` `gesturePointerDecision`（鼠标/触屏 多选 OFF → `'tap'`；`TAP_SLOP_TOUCH 28 / PEN 18 / MOUSE 24` 仅用于触屏滚动/笔拖/多选拖动；删掉 500ms `press.timer` 与 long-press 分支）、`handleCellPointerDown` 鼠标多选 OFF 提前 return（修饰键走 pointerup 合成）、触屏 tap/scroll 简化分支；`test/run.mjs` 手势单测更新；`web/scripts/tool-loop-check.mjs` `hlsw` 新增 7 条真实鼠标抖动/慢按/候选选格/多选断言（95 → **102 checks**）。

**实测（真实鼠标/触控，旧构建 vs 新构建）**：`artifacts/gesture-fix/compare.json`
| 场景 | 旧 `9c47b00-dirty` | 新 |
|---|---|---|
| 抖动点已填 `r1c4`（按下后漂移 9×5px） | 选区 `[]`、高亮 `[]`（什么都不发生） | 选 `r1c4` + 高亮 4 ✓ |
| 抖动点空格 `r1c1`（候选模式） | 选区 `[]`（选不中） | 选 `r1c1` ✓（随后点候选 3 → `r1c1:3` 已由 `hlsw` 覆盖） |
| 按住 750ms 再松手（不拖动） | 可能被当长按/多选 | 仍算点击：选 `r1c4` + 高亮 4，多选 OFF、不多选 ✓ |
| 触屏轻点已填 + 漂移 14×8 / 按住 150ms + 漂移 −12×10 / 按住 720ms 不拖 | 14px 外滚页不切高亮、长按进一次性多选 | 全部 = 轻点切高亮；`多选` 始终 OFF ✓ |

**回归**：`npm test`（含 `annotation-spec`）通过；`npm run check:tools` 本地 **20/20 loops / 314 checks / 0 failed**（`artifacts/tool-loop/local-report.json`）；`hlsw` 单跑 **102/102**（`artifacts/tool-loop/hlsw-report.json`）；线上 合并 `5daffb53`（PR #30）→ Deploy run `52050575082` success（CI 全量 20/20 / 314 checks；gh-pages `667995ff`）；线上（cache-busted）`index` meta / `version.json` 均 `5daffb53fa61`；`index` 含 `favicon.svg?v=8`、`favicon-32/16?v=8`、unsized + `-v8` 四尺寸 apple-touch、`apple-touch-icon-precomposed.png`、`site.webmanifest?v=8`；品牌标 `./icons/favicon.svg?v=8` 32×32、页面 bg `rgb(244,243,239)`；`-v8` 全部 200（`apple-touch-icon-{180,167,152,120}-v8` 28886/25680/22708/15830 B、`icon-192-v8` 32019、`icon-512-v8` 136300、`icon-maskable-512-v8` 130213、`favicon.svg?v=8` 2343 B、`apple-touch-icon-precomposed`/`-180x180`/根 `apple-touch-icon.png` 200）；`site.webmanifest?v=8`：4 icons 均 `-v8`、background `#f4f3ef` / theme `#1b46b5`；线上真实截图 `artifacts/icon/v8/live-v8-*`；线上 `--only hlsw` **102/102** 通过（`artifacts/tool-loop/live-hlsw-v8-report.json` / `live-hlsw-v8-run.log`）；证据提交再发布同内容（新 sha）。

### B. 图标 v6.1：左上角小尺寸简化 + 主屏图标缓存修复

- **左上角/标签页糊（32px）**：`favicon.svg` 之前是**详细版**（9 个小数字每个仅 3–4px + 细描边 + 星点），缩到 32px 笔画粘连。→ 新增**小尺寸简化版** `favicon.svg`：去掉 9 个小数字与星点，只留 **厚墨线九宫格 + 中心柔蓝格的大蓝 5**（+ 2 颗小星点）；32px/2x 下清晰；`favicon-32/16.png`、左上角 `.brand-mark`（`favicon.svg?v=8`）、DSH 插件 `icon.svg`（36×36）同用简化版；**主屏/大图标仍是完整 9 数字版 `icon.svg`**。旧详细版归档 `artifacts/icon/v6/favicon-detailed.svg`，新简化版 `artifacts/icon/v6/favicon-small.svg`、`artifacts/icon/favicon-v6-small-1024.png`。
- **添加到主屏幕不是新图标**：v5/v6 都复用同一批 URL（`apple-touch-icon-*.png`、`icon-192/512.png`），iOS 旧快捷方式/系统缓存、Android manifest 图标（Chrome 用 manifest 的 `icon-192.png`，不看当前页 `<link>`）继续给旧图。→ 全部换 **`-v8` 新文件名**：`apple-touch-icon-{180,167,152,120}-v8.png`、`icon-192-v8.png`、`icon-512-v8.png`、`icon-maskable-512-v8.png`；`index.html` 增加 **unsized `<link rel="apple-touch-icon">`**、**`apple-touch-icon-precomposed`**、`-v8` 四尺寸；manifest icons 改 `-v8` 文件名 + `?v=8`（background `#f4f3ef` / theme `#1b46b5`）；`build.mjs` 根目录回退同时写 `apple-touch-icon.png`、`apple-touch-icon-180x180.png`、`apple-touch-icon-precomposed.png`；旧名 `apple-touch-icon.png` / `icon-192.png` / `icon-512.png` / `icon-maskable-512.png` 也一并更新为 v6 图（旧缓存兜底）；`favicon`/manifest `?v=8`。
- **用户侧**：删掉旧主屏快捷方式 → **刷新页面** → 重新「添加到主屏幕」；iOS 会沿用旧 WebClip 的图标，旧的不删不会刷新；仍不更新先清 Safari 网站数据（帮助弹窗 `p-home` 已写）。
- **证据**：`artifacts/icon/icon-v8-small-home-before-after.png`（A 左上角 Before=线上 v7 详细版 32px 糊 ↔ After=简化版清晰；B 主屏/manifest Before=v5 旧 URL ↔ After=完整版 `-v8` 新文件名 + 回退）；原图 `artifacts/icon/v8/`（`v8-header-crop*.png`、`v8-1280x900-light.png`、`v8-390x844-light.png`、`favicon-32/16.png`、`apple-touch-icon-180-v8.png`、`icon-192-v8.png`）；线上核验（`-v8` 全部 200、manifest `-v8`、`apple-touch-icon-precomposed`/根回退 200、计算样式品牌标 32×32）见 PR #30 评论。

## UI 刷新 v4「纸墨清朗」+ 图标 v6「卡通棋盘」（2026-12-27 白天）

用户 01:39 UTC：「另外6个图标呢，第五个的那个棋盘格子挺卡通的，不错。不需要卡通人了，你画的卡通人都有点怪怪的，恐怖谷效应」；01:40：「UI 也是要改一下哈。这个方向是可以，但是还是以那个题目为服务，就是说用户做数独都是干干净净的，带点那种很克制的设计，当然也得有设计哈」；01:40:38：「图标这个方向也改进一下」。（PR #29，分支 `agent/sudoku-puzzles-af120ba06859-uiv6`）

### 图标 v6「卡通棋盘 / Playful Board」（当前生效）

- **方向**：只留用户点名的「第 5 个（E 探探）的棋盘格子」——**去掉卡通人/探头/手**（恐怖谷），把棋盘做成主角并精修：白格粗体数字 `4 9 2 / 7 · 5 · 1 / 8 3 6`、中心柔蓝格 + 蓝 5、外框厚墨线 34px 圆角 96、格子圆角 38 + 浅蓝灰描边、**微倾 -5°**、深蓝渐变底（`#4C8DFF → #1645B8`）+ 左上柔光 + 大圆角投影 + 少量星点（奶黄/白）。v5 是「正正的冷蓝九宫」，v6 是「带手绘感的卡通棋盘」——和「干净克制、为题目服务」的 UI 一套：蓝底/白格/墨线/唯一钴蓝 5。
- **统一**：主屏 `icon.svg`（全出血 1024）、`icon-maskable.svg`（同设计 0.82 安全区）、favicon/左上角 `.brand-mark`/DSH 插件 `icon.svg`（36×36）同一幅；favicon 版棋盘更大更粗（812px 棋盘 / 墨线 46 / 数字 114）、圆角透明角，20–34px 也认得出。
- **文件/接入**：`web/icons/icon.svg`、`icon-maskable.svg`、`favicon.svg`；新 **`-v7` 文件名 + `?v=7`** 破 iOS/浏览器缓存（`apple-touch-icon-{180,167,152,120}-v7.png`、`apple-touch-icon.png`、`icon-192/512`、`icon-maskable-512`、`favicon-32/16`；旧 `-v6` 已删并归档 `artifacts/icon/v5/`）；`index.html`、`site.webmanifest`、`build.mjs` 自检同步；`web/src/app.js` 左上角品牌标/更新通知图标 `?v=7` + 帮助文案改成「卡通棋盘」标；`web/scripts/render-icons.mjs` 目标改 `-v7`；`dsh/plugins/sudoku-board/icon.svg` 同源 36×36。
- **重生成**：`node web/scripts/render-icons.mjs`（Chrome + sips；产出 `artifacts/icon/icon-1024.png` 等；已另存 `icon-v6-1024.png` / `favicon-v6-1024.png` / `icon-maskable-v6-1024.png`；v5 母版归档 `artifacts/icon/v5/`）。
- **Before/After 证据**：`artifacts/icon/icon-v6-before-after.png`（Before = v5 蓝白九宫（线上 `227dd751`）↔ After = v6 卡通棋盘：180 主屏 + 34px 页头「数独」真实组合；原图 `artifacts/icon/v6/*.svg`、`icon-v6-1024.png`）。
- **用户侧**：删旧主屏图标 → 重新「添加到主屏幕」（`-v7` 新 URL 取新图；旧快捷方式不删不会刷新）。

### UI v4「纸墨清朗」— 干净、克制、为题目服务，但有设计

- **方向**：不是加卡通/加装饰，而是**做减法 + 提质感**：把冷灰蓝底换成**暖纸**（`#F4F3EF`），墨色文字（`#1B2330`），只保留**一个钴蓝主色**（`#1B46B5`，与图标的深蓝 5 同族）；棋盘是绝对主角——白纸卡片 + **2px 墨线框**（直接呼应 v6 图标的厚墨线棋盘，桌面/深色/横屏都保留）；控件全部「降噪」：页签从实心蓝块改成**安静的文字页签**（激活 = 柔钴蓝底 + 细边 + 钴蓝字）；数字键盘/工具选项 = 白底细边圆角块（激活 = 柔蓝底 + 钴蓝字，不再一片实心蓝）；快捷行透明底细边；主操作只剩「导入题目」一个实心钴蓝（+ 更新通知的立即刷新）。
- **保留不变**：所有布局尺寸/断点（桌面单屏两栏、640–959 横屏两栏、短竖屏满宽、≤599 紧凑工具条、320 短标签、44px 触控目标、toast 62px、弹窗操作区固定）全部沿用；**只做皮肤层覆盖**（`web/styles.css` 末尾「UI refresh v4」块，约 250 行，token + 组件配色/边框/圆角/阴影/字重；不动宽高/栅格/触摸尺寸），因此 20 条工具闭环（含视口/44px/横屏/toast 几何断言）原样通过。
- **深色**：暖墨黑底 `#0B0E13` + `#141920` 卡片 + 柔白墨框（`rgba(233,237,244,.30)`）+ 低饱和面板 + 柔蓝激活态（`#1A2A45` / `#B9D2FF`）。
- **证据**：`artifacts/ui-refresh/ui-refresh-before-after.png`（Before = 线上旧版 `227dd751 / 9c47b00-dirty`（v5 图标 + UI v3 蓝药丸风）↔ After = 本 PR（v6 图标 + UI v4）：桌面 1280×900 浅/深色、手机 390×844、手机横屏 844×390 同题同视口真实截图）+ `before/` `after/` 原图（含候选/链高亮/深色状态）。
- **回归**：`npm test` + `npm run build` + `npm run check:tools` → **20/20 loops / 307 checks / 0 failed**（本地；线上 合并 `ae25ed7d`（PR #29）→ Deploy run `52045062521` success（CI 全量 20/20 / 307 checks；gh-pages `3cd5baf1`）；线上（cache-busted）：`index` meta / `app.js?v=` / `styles.css?v=` / `version.json` 均 `ae25ed7d36ac`；`-v7` 图标全部 200（180/167/152/120 = 28886/25680/22708/15830 B、`favicon.svg?v=7` 3795 B、favicon-32/16、icon-192/512、maskable-512）、`site.webmanifest?v=7` 解析正常（name=数独 · Sudoku Board，4 个图标均 `?v=7`）；`index` 四 apple-touch-icon 指 `-v7`、favicon/manifest `?v=7`；品牌标 `./icons/favicon.svg?v=7` 32×32；线上计算样式：bg `rgb(244,243,239)`、棋盘卡圆角 20px、墨线框 `rgb(27,35,48) 0 0 0 2px`、激活页签 `rgb(237,242,255)` / `rgb(27,70,181)`；真实截图 `artifacts/ui-refresh/live/live-ui-1280x900-{light,dark}.png`、`live-ui-390x844-light.png`；线上 `--only hlsw` **95/95** 通过（`live-hlsw-ui-report.json`））；`index` 图标 `-v7`/`?v=7`、manifest 0 errors、favicon/brand-mark 同一幅；详见 PR #29。

## App 图标（2026-12-27；**当前 = v6「卡通棋盘 / Playful Board」**；v5「蓝白九宫」及更早历史见下）

> **当前生效 = v6**（2026-12-27 白天；见上节「UI 刷新 v4 + 图标 v6」）。下面的 v5/v4 等段落保留为历史。

> **当前生效 = v5**（2026-12-26 晚 23:42 之后）。用户 23:42：「图标和整体风格太不搭了」（v4 绿色 Duolingo 风吉祥物虽可爱，但和 App 的蓝白纸墨界面不搭）→ **回到 App 自己的视觉语言**：蓝色渐变瓦片（与主按钮同款蓝 `#3B7BF0 → #1645B8`）+ 一块干净的 **3×3 数独棋盘**——九个白色圆角格、墨色数字 `4 9 2 / 7 · 1 / 8 3 6`、中心 `5` 用 App 蓝高亮（像被选中的格）；无卡通、无文字标、无印章。60–76px 主屏一眼是「数独 + 蓝白 App」；32px 左上角/16px favicon 也能认成迷你棋盘。
> - **统一**：**主屏图标 `icon.svg`、favicon `favicon.svg`、网页左上角 `.brand-mark`（`<img src="./icons/favicon.svg?v=6">`）、DSH 插件 `icon.svg`（36×36）全是同一幅「蓝白九宫」图**；`.brand-mark` 阴影改蓝色系；maskable 同设计 0.82 安全区。
> - **文件**：`web/icons/icon.svg`（v5 母版、全出血）、`icon-maskable.svg`、`favicon.svg`（圆角蓝瓦片；= favicon + 左上角标 + DSH 图标同源）、`apple-touch-icon-{180,167,152,120}-v6.png`（**新 `-v6` 文件名再破 iOS 主屏图标缓存**；v4 的 `-v5` 已删）、legacy `apple-touch-icon.png`（= 新 180）、`icon-192/512.png`、`icon-maskable-512.png`、`favicon-16/32.png`；站点根 `dist/apple-touch-icon.png` = 新 180；`dsh/plugins/sudoku-board/icon.svg` 同步同一幅图。
> - **接入**：`index.html` 四个 apple-touch-icon 指向 `-v6`、favicon/manifest `?v=6`；`site.webmanifest` 图标 `?v=6`；`build.mjs` 自检同步；`web/src/app.js` 左上角 `.brand-mark` 同图 `<img>`；帮助文案说明图标是蓝色「蓝白九宫」标，与左上角同一标。
> - **重生成**：`node web/scripts/render-icons.mjs`（Chrome + sips；`artifacts/icon/*-1024.png` 更新）。
> - **验证**：`web npm test`、`npm run build` 通过；本地/线上图标 200 且尺寸 180/167/152/120/180；manifest 0 errors（`?v=6`）；`index.html` 四 apple-touch-icon 指向 `-v6` + `?v=6` favicon/manifest；左上角 `.brand-mark` 渲染同一迷你棋盘标（Before/After 截图）。
> - **Before/After 证据**：`artifacts/icon/icon-v5-before-after.png`（Before v4 绿色吉祥物（线上 `72169bdd`）↔ After v5 蓝白九宫：主屏图标 200px、主屏 76px、**网页左上角 Before/After 真实截图**、favicon 32/16、180/120/60；底部 3 个备选方向）；`icon-v5-1024.png`（新母版）、`icon-v5-header.png`（新左上角截图）、`icon-v5-alt-{paper,ink}-1024.png`；旧版存档 `icon-v4-1024.png`（吉祥物）、`icon-v3/v2/v1-1024.png`。
> - **备选方向**（同一「九宫格」思路，未上线，用户点名可秒切）：A 白纸蓝心（白底+蓝格 5，更素）、B 墨蓝奶油（深色系墨蓝底+奶油格）、C 白纸浅格（白底无描边）。默认 = 蓝白九宫。
> - **用户侧**：删除旧主屏图标 → 重新「添加到主屏幕」（新 `-v6` URL 会取新图；旧快捷方式不删不会刷新）。

### v4（2026-12-26 晚 23:16）「数独小方块 / Sudoku Buddy」— 已被 v5 替换

> **v4 说明**（历史；绿色 Duolingo 风吉祥物，因「和整体风格太不搭」被 v5 替换）。用户 23:16：「图标不是颜色的问题，整个推倒重新设计，另外和网页左上角图标统一」、23:19：「图标重新推倒设计」「参考“多邻国”和网上其他数独app吧」→ **不再做「数独」两字竖排/换色**，整枚图标推倒重做：Duolingo 风可爱吉祥物 **「数独小方块 / Sudoku Buddy」**——奶白圆角 **3×3 数独格角色**：中心格一张大眼 + 腮红 + 微笑的脸，周围彩色圆体数字（4 9 2 / 7 · 1 / 8 3 6），挥动的双手 + 橙色小脚；亮绿渐变底（多邻国绿 `#83E63A → #43B302`）+ 柔光 + 星点。手绘 SVG（数字用 Arial Rounded MT Bold，粗圆体），**无任何「数/数独」文字标**，60–76px 主屏一眼是「数独 + 吉祥物」。
> - **统一**：**主屏图标、网页左上角品牌标（`.brand-mark`）、favicon（16/32/SVG）、DSH 插件 `icon.svg` 全是同一幅「数独小方块」图**——左上角原蓝底「数」瓦片改为 `<img class="brand-mark" src="./icons/favicon.svg?v=5">`（CSS 只留尺寸/圆角/阴影；深色主题同图）；favicon 即同一张圆角绿瓦片。
> - **文件**：`web/icons/icon.svg`（v4 母版、全出血）、`icon-maskable.svg`（同设计 0.80 安全区）、`favicon.svg`（圆角绿瓦片；= favicon + 左上角标 + DSH 图标同源）、`apple-touch-icon-{180,167,152,120}-v5.png`（**新 `-v5` 文件名再破 iOS 主屏图标缓存**；v3 的 `-v4` 已删）、legacy `apple-touch-icon.png`（= 新 180）、`icon-192/512.png`、`icon-maskable-512.png`、`favicon-16/32.png`；站点根 `dist/apple-touch-icon.png` = 新 180；`dsh/plugins/sudoku-board/icon.svg` 同步同一幅图（36×36）。
> - **接入**：`index.html` 四个 apple-touch-icon 指向 `-v5`、favicon/manifest `?v=5`；`site.webmanifest` 图标 `?v=5`；`build.mjs` 自检同步；`web/src/app.js` 左上角 `.brand-mark` 改同图 `<img>`；帮助文案说明图标是「数独小方块」吉祥物，与左上角同一标。
> - **重生成**：`node web/scripts/render-icons.mjs`（Chrome + sips；`artifacts/icon/icon-1024.png`、`icon-maskable-1024.png`、`favicon-1024.png` 更新）。
> - **验证**：`web npm test`、`npm run build` 通过；本地/线上 `apple-touch-icon-{180,167,152,120}-v5.png` 200 且尺寸 180/167/152/120；根 `apple-touch-icon.png` 180；manifest 0 errors（`?v=5`）；`index.html` 4 个 apple-touch-icon + `?v=5` favicon/manifest；左上角 `.brand-mark` 加载 `favicon.svg?v=5` 且渲染 32×32（Before/After 实测见证据）。
> - **Before/After 证据**：`artifacts/icon/icon-v4-before-after.png`（Before v3 海蓝竖排 ↔ After v4 数独小方块：主屏图标 200px、主屏 76px、网页左上角 Before（蓝底「数」）↔ After（同一小方块标 + 数独）、favicon 32/16、180/120/60；底部 3 个备选底色）；`icon-v4-1024.png`（新母版）、`icon-v4-alt-{blue,yellow,coral}-1024.png`（备选底色母版）；旧版存档 `icon-v3-1024.png` / `icon-v2-1024.png` / `icon-v1-1024.png`。
> - **备选底色**（同一吉祥物，未上线，用户点名可秒切）：A 数独蓝 `#5AA9FF→#1E5FE0`、B 阳光黄 `#FFE066→#F5A623`、C 珊瑚橙 `#FF9F6B→#F2542D`；默认 = 多邻国绿。
> - **用户侧**：删除旧主屏图标 → 重新「添加到主屏幕」（新 `-v5` URL 会取新图；旧快捷方式不删不会刷新）。

### v3（2026-12-26 晚 22:21）「海蓝 · 数独竖排」— 已被 v4/v5 替换

> **v3 说明**（历史）。用户 22:21：「图标还是不是很好看。」→ v2 米白墨绿虽按「数/独 上下竖排、一样大」做了，但 60px 主屏上偏像文字标签、不够「App 图标」。v3 换更有质感的「海蓝 · 数独竖排」：亮蓝渐变底（`#4C8DFF → #1B46B8`，与 App 内墨蓝/高亮蓝一致）+ 左上柔光 + 极淡 3×3 九宫格线 + 白色粗体「数」「独」上下竖排、同字号（PingFang SC Semibold + 描边 + 柔和投影；60–76px 主屏清晰）；去掉 v2 的内框/纸感。favicon = 同色系圆角蓝瓦片 + 白「数」；maskable = 同设计 0.80 安全区。备选方向（米白墨绿+细九宫格 / 墨绿底米白字 / 深蓝金）见 `artifacts/icon/icon-v3-before-after.png` 底部；用户点名可秒切。
> - **文件**：`web/icons/icon.svg`（v3 母版）、`icon-maskable.svg`、`favicon.svg`、`apple-touch-icon-{180,167,152,120}-v4.png`（**新 `-v4` 文件名再破 iOS 主屏图标缓存**；v3 的 `-v3` 已删）、legacy `apple-touch-icon.png`（= 新 180）、`icon-192/512.png`、`icon-maskable-512.png`、`favicon-16/32.png`；站点根 `dist/apple-touch-icon.png`（= 新 180）。`index.html` 四个 apple-touch-icon 指向 `-v4`、favicon/manifest `?v=4`；`site.webmanifest` 图标 `?v=4`；`build.mjs` 自检同步。
> - **重生成**：`node web/scripts/render-icons.mjs`（Chrome + sips；`artifacts/icon/icon-1024.png`、`icon-maskable-1024.png`、`favicon-1024.png` 一并更新）。
> - **验证**：本地/线上 `apple-touch-icon-{180,167,152,120}-v4.png` 200 且尺寸 180/167/152/120；根 `apple-touch-icon.png` 180；manifest 0 errors（`?v=4`）；`index.html` 4 个 apple-touch-icon + `?v=4` favicon/manifest。
> - **Before/After 证据**：`artifacts/icon/icon-v3-before-after.png`（Before v2 米白墨绿（线上 `f7d5bee`）vs After v3 海蓝：220px 大图、主屏 76px、180/120/60；底部附 3 个备选方向）；`icon-v3-1024.png`（新母版）、`icon-v2-1024.png` / `icon-v1-1024.png`（旧版存档）。
> - **用户侧**：删旧主屏图标 → 重新「添加到主屏幕」（新 `-v4` URL 会取新图；旧快捷方式不删不会刷新）。

### v2（2026-12-26 晚 21:04）「米白墨绿 · 数独竖排」— 已被 v3/v4 替换

> **v2 说明**（历史）。用户 21:04：「图标也不太好，你去找一下那个应用APP吧，比如说数独，上下竖着排，两个字一样大都行。」→ 参考 App Store「数独」类应用（如「数独 – 经典乐趣」的米白底 + 墨绿粗体字），把 **「数」「独」两个字上下竖排、同字号** 放在米白底（`#FFFDF4 → #F6EFD9`）上、墨绿渐变（`#4E6B2E → #3A5322`，PingFang SC Semibold + 描边加粗），去掉朱砂印/九宫格/宋体单字；60px 主屏仍清晰。favicon 改为同色系圆角米白瓦片 + 墨绿「数」（单字 16px 可读）；maskable 为同设计 0.80 安全区；DSH 插件 `icon.svg` 保持原 36px 蓝色数独块（插件内用，非主屏图标）。
> - **文件**：`web/icons/icon.svg`（v2 母版）、`icon-maskable.svg`、`favicon.svg`、`apple-touch-icon-{180,167,152,120}-v3.png`（**新 `-v3` 文件名再破 iOS 主屏图标缓存**；旧 `-180/167/152/120.png` 已删）、legacy `apple-touch-icon.png`（= 新 180）、`icon-192/512.png`、`icon-maskable-512.png`、`favicon-16/32.png`；站点根 `dist/apple-touch-icon.png`（= 新 180）。`index.html` 四个 apple-touch-icon 指向 `-v3`、favicon/manifest `?v=3`；`site.webmanifest` 图标 `?v=3`；`build.mjs` 自检同步。
> - **重生成**：`node web/scripts/render-icons.mjs`（Chrome + sips；`artifacts/icon/icon-1024.png`、`icon-maskable-1024.png`、`favicon-1024.png` 一并更新）。
> - **验证**：本地/线上 `apple-touch-icon-{180,167,152,120}-v3.png` 200 且尺寸 180/167/152/120；根 `apple-touch-icon.png` 180；manifest 0 errors（`?v=3`）；`index.html` 4 个 apple-touch-icon + `?v=3` favicon/manifest。
> - **Before/After 证据**：`artifacts/icon/icon-v2-before-after.png`（旧朱砂九宫 vs 新竖排数独：230px 大图、主屏 76px、180/120/60、favicon 16/32）；`icon-v1-1024.png`（旧母版存档）、`icon-v2-1024.png`（= `icon-1024.png` 新母版）。
> - **用户侧**：删旧主屏图标 → 重新「添加到主屏幕」（新 `-v3` URL 会取新图；旧快捷方式不删不会刷新）。

### v1（2026-12-26 下午）「朱砂九宫 / Vermilion Seal」— 已被 v2/v3/v4 替换

用户 2026-12-26 15:27：「我添加到桌面，图标一般般，能给我设计一款好一点的图标吗」「有点特色与设计感」。原站点只有一枚内联 data-URI favicon（通用蓝底九宫格），**没有 `apple-touch-icon`、没有 manifest**——添加到主屏时 iOS 只能回退到截图/通用图标。现改为新设计的「朱砂九宫」图标：

- **设计**：深墨蓝渐变底（`#24477F → #12274D → #071224`，与 App 内墨蓝/朱砂强调色一致）+ 宋体 Black「数」（`#FFF7EA`）压在极淡的 3×3 九宫格与圆角细框上 + 右下角一枚**倾斜 -7° 的朱砂印章**（`#FF855C → #F25432 → #D6351C`），印面是 3×3 九点（九宫）。60px 主屏尺寸下「数」与朱砂印仍清晰；浅/深壁纸都醒目。
- **文件**（`web/icons/`，随 `web/build.mjs` 原样复制进 `web/dist/icons/`）：
  - `icon.svg` — 1024 母版（全出血方形；`<text>` 用 Songti SC，PNG 为准）
  - `icon-maskable.svg` — 安全区变体（内容缩 0.80，全出血底；Android maskable 裁圆/圆角不切内容）
  - `favicon.svg` — 圆角透明边简化版（标签页 16–32px 更清楚；无细框/网格）
  - `apple-touch-icon-180.png` / `-167.png` / `-152.png` / `-120.png`（不透明全出血；iOS 自己加圆角遮罩；分别对应 iPhone 180 / iPad Pro 167 / iPad 152 / 小屏 120——**iPad 会按 `sizes` 选 152/167**，只给 180 可能被忽略）→ 四个 `<link rel="apple-touch-icon" sizes=...>`；`apple-touch-icon.png` 保留为 180 旧名；站点根另有 `apple-touch-icon.png` 回退（`dist/apple-touch-icon.png`）
  - `icon-192.png` / `icon-512.png`（PWA `any`）、`icon-maskable-512.png`（PWA `maskable`）
  - `favicon-32.png` / `favicon-16.png`（PNG 回退；SVG favicon 优先）
- **接入**：`web/index.html` 增加 favicon 三件、`apple-touch-icon`、`<link rel="manifest" href="./site.webmanifest">`、`apple-mobile-web-app-capable` / `mobile-web-app-capable` / `apple-mobile-web-app-status-bar-style` / `apple-mobile-web-app-title=数独`；新增 `web/site.webmanifest`（`name/short_name=数独`、`start_url:"./"`、`scope:"./"`、`display:"standalone"`、`theme_color:#12274D`、4 个图标）。相对路径 `./icons/...` 在 GitHub Pages 子路径 `/sudoku-board-dsh/` 下解析正确。
- **重生成**：改 `web/icons/*.svg` 后跑 `node web/scripts/render-icons.mjs`（Chrome headless 渲染 1024 母版 + macOS `sips` 缩放；`CHROME_PATH` 可指定 Chrome；脚本自动找 Playwright 缓存里的 `chrome-headless-shell`）。PNG 已入库，构建不依赖 Chrome。
- **同步**：DSH 插件 `dsh/plugins/sudoku-board/icon.svg` 为同款圆角瓦片版（36×36，透明圆角；与 `web/icons/icon.svg` 保持同步）。
- **验证**：本地/线上 `apple-touch-icon.png` 180×180 不透明、`icon-192/512/maskable` 尺寸正确；Chrome `Page.getAppManifest` 解析 **0 errors**，`short_name=数独`、4 icons、`display=standalone`；`index.html` 的 `apple-touch-icon` / `favicon` / `manifest` 链接齐全且全部 200；`web npm test` 与 `npm run build` 通过（构建自检含图标/manifest 存在性）。
- **Before/After 证据**（`artifacts/icon/`）：`before-icon-180.png`（旧通用蓝底九宫格 favicon）、`icon-1024.png`（新母版）、`icon-contact-sheet.png`（180/120/60/40/29px、深色底、maskable 圆裁、favicon 32/16 放大、192）、`homescreen-before-after.png`（模拟主屏浅/深壁纸 Before vs After）、`icon-alternates.png`（已采用 + 备选 A 朱砂红 / 备选 B 斜体 9，`alternate-*.png` 可切换）、`icon-maskable-1024.png`、`favicon-1024.png`。
- **2026-12-26 晚「图标没生效」修复**：用户反馈添加到主屏后图标没生效。原因按最可能排序：① iOS 对已添加的快捷方式缓存旧图标（删掉重加才会重新取）；② iPad 按 `apple-touch-icon` 的 `sizes` 选 152/167，之前只有 180；③ Safari/Android 缓存旧 favicon/manifest。修复：补 180/167/152/120 四尺寸、图标/ favicon / manifest 全部换新 URL（`apple-touch-icon-*.png` 新文件名、`favicon.svg?v=2`、`site.webmanifest?v=2`、manifest 内 `?v=2`）、站点根加 `apple-touch-icon.png` 回退。**用户侧**：删除旧主屏快捷方式 → 重新「添加到主屏幕」；仍不更新就清一下 Safari 网站数据再添加。真机未自动化验证（只能验证 link/尺寸/200/清单）。

## 导出记录 / 导出状态（2026-12-26）

**背景**：2026-12-26 15:41 用户问「github pages 是否支持一个按钮发issue，把我的做题记录发成一个issue，账号就是当前浏览器登录的github账号？」→ 做了「发记录 Issue」；17:24 又要求「那能做成“发题目状态的issue”的按钮吗？一般是分析加提示。比如一些简单技巧没看到等等」→ 加了「发状态 Issue」（PR #15/#17）。**18:12 用户反馈「还是老老实实导出状态和记录吧，这个issue的方式不行」→ 已把 issue 方式整体撤掉**（按钮、预填 URL、回退弹窗、`issue.js`/`issue.test.mjs`、仓库标签「做题记录」「题目状态」均删除），回到纯本地导出：顶栏改为 **「导出记录」+「导出状态」** 两个按钮，不跳 GitHub、不需要登录/网络。历史证据保留在 `artifacts/issue/` 与 README 旧节。

### 交互与内容

- **按钮**：顶栏「导出记录」（`[data-web-export-open]`）与「导出状态」（`[data-web-state-open]`），在「说明」与「导入题目」之间。1024 一行 5 按钮（随机一题/说明/导出记录/导出状态/导入题目）；768 一行 4 按钮；≤599 手机 4 个 66×44 一行（短标签 `随机 / 导出记录 / 导出状态 / 导入`，`btn-full`/`btn-short` 仍用于随机/导入）；**顶栏高度（44/44/94）与首屏页高（768/1238/1054）不变**，无横向溢出。
- **导出状态**（`[data-web-state-modal]`，标题「导出状态（盘面 + 候选 + 标注）」）：
  - 文本 = `请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。`（`STATE_ASK`，可在文本框里改成具体问题）+ Markdown：
    - 表头：题目/时间/进度（进行中/已完成 · 已填 N/81（新填 K）· 候选 M 格）/状态 ID/页面 URL（无时间轴行）；
    - `**当前盘面**` 9×9 文本（1–9 已填/给定，0 空）；
    - `**候选**`（行优先 `r1c5: 1 2` / `r5c5: 2 5 8`；未标候选时提示先「全标候选」）；
    - `**标注**`（有才出现）：着色/候选色/双值白框/链/双色网/ALS 摘要；
    - `**状态 JSON**`（`format: "sudoku-board/web-state@1"`）：**完整 snapshot**（`values`/`valuesText`/`candidates`/`colors`/`fills`/`links`/`candColors`/`twoNets`/`als`/`givens`/`stateId`/…，与 DSH snapshot 兼容）+ `puzzleInfo` + `view`；**不含 `history`/`timeline`**。
  - chips：题号/状态 ID/进度/候选格数/约 KB；按钮：`下载 .md`（`sudoku-state-<id>-<stateId>.md`）、`下载 .json`（`sudoku-state-<id>-<stateId>.json`，pretty 完整状态 JSON）、`关闭`、`复制给助手`（复制文本框全文，按钮变 `已复制 ✓`）。
  - 用途：卡住时复制给助手求分析/提示（例如漏看的简单技巧）；不含时间轴。
- **导出记录**（`[data-web-export-modal]`，标题「导出记录（盘面 + 时间轴/历史）」= 原「导出盘面」）：
  - 文本框 = 原有 `请分析校验以下网页版导出的数独盘面（含历史记录）：` + ```` ```sudoku-board-export ```` 自包含 JSON（完整 snapshot + `history` 有效路径 + `timeline` 全部节点含 `future` 灰色未来步 + `view`；勾选「附带每步完整状态」追加 `timelineStates`）。
  - chips：题号/状态/摘要/时间轴步数/约 KB；按钮：`下载 .md`（`sudoku-record-<id>-<stateId>.md`，可读做题记录：表头/盘面/标注/时间轴（撤销、`（未来）`）/回放 JSON `sudoku-board/web-record@1`）、`下载 .json`（`sudoku-export-<id>-<stateId>.json`，自包含导出）、`关闭`、`复制给助手`。
- **纯本地、无截断**：不再有 GitHub URL 6000 字符上限——状态导出 54 格候选/40 条链/40 候选色也完整保留（单测覆盖）；`.md` 用 minified JSON、`.json` 用 pretty；所有下载用 `Blob` + `a[download]`，复制用 Clipboard API + textarea 回退；无需网络。
- **帮助文案**：`p-export`（导出记录）/`p-export-state`（导出状态）/`p-home`（添加到主屏幕与图标缓存说明）已更新。

### 验证与证据

- **单测**：`web/test/export-docs.test.mjs`（`web npm test`）——`formatTimestamp/formatDate`（TZ 无关）、`boardLines`、`candidateList`（行优先+数字升序）、`annotationText`；**记录文档**：标题/表头/盘面/时间轴（撤销、未来步、空时间轴）/标注/回放 JSON（`web-record@1`：stateId/valuesText/givens/candidates/history/timeline/view）/自定义题/文件名；**状态导出**：`STATE_ASK` 开头、无时间轴/无 history/无 timeline、完整 snapshot 字段（`values`/`fills`/`givens`/`candidates`）、候选 54 格全部保留（不再截断）、重标注全保留、无候选提示、自定义题、文件名/JSON 文件名。
- **本地 CDP 实测**（`web/dist`，1024×768/768×1024/390×844 触摸模拟）：Before（main `f682695`：发记录/发状态 Issue）vs After（导出记录/导出状态）——顶栏 44/44/94、页高 768/1238/1054 不变；1024 五按钮一行、768 四按钮 + 关卡触发 348、390 四按钮 66×44 一行（随机/导出记录/导出状态/导入），无横向溢出；填 3 格 + 5 格候选 + 撤销 → 点「导出状态」：弹窗 820×440、文本 2124 字符（`STATE_ASK` 开头、盘面、5 行候选、完整状态 JSON 含 `values`/`fills`、无时间轴/`history`/`timeline`）、`复制给助手` → 剪贴板内容与文本框逐字一致且按钮变 `已复制 ✓`；`下载 .md`（2506B）与 `下载 .json`（2307B，`web-state@1`，无 history/timeline）落盘校验通过；Esc 关闭。点「导出记录」：文本 6789 字符含 `sudoku-board-export`；`复制给助手` 一致；`下载 .md`（3123B，`web-record@1`，15 步时间轴）与 `下载 .json`（7454B，`web-export@1`，含 timeline/history）落盘校验通过；勾选「附带每步完整状态」→ `timelineStates` 出现（56381 字符）；无 console errors。
- **线上**：2026-12-26 18:28 合并 `8cc5d48`（PR #19）→ 首次 Deploy run `51934513432` 在 `npm test` 失败（`export-docs.test` 硬编码本地时间 `18:20（UTC+8）`，CI 为 UTC；与 PR #15 同类）→ 修复 `4273ca5`（期望时间/日期改用 `formatTimestamp`/`formatDate`；TZ=UTC / Asia/Shanghai / America/Los_Angeles / Pacific/Kiritimati / Pacific/Honolulu 全过）→ Deploy run `51934674907` **success**（gh-pages `2c060082`）→ 线上 <https://penglingwei.github.io/sudoku-board-dsh/> 实测（cache-busted；CDN 传播约 1 分钟）：1024/768/390 顶栏 44/44/94、可见按钮 5/4/4 个（导出记录 76/72/66 + 导出状态 76/72/66；390 短标签 `随机 / 导出记录 / 导出状态 / 导入` 66×44 一行），页高 768/1238/1054、无横向溢出；填 3 格 + 5 格候选 + 撤销 → 点「导出状态」→ 弹窗 2174 字符（`STATE_ASK` 开头、盘面、5 行候选、完整状态 JSON `web-state@1` 含 `values`、无时间轴/`history`/`timeline`、页面行=线上 URL）；`复制给助手` 逐字一致（`已复制 ✓`）；`下载 .md`（2556B）/`下载 .json`（2332B，`web-state@1`，无 history/timeline）落盘校验；Esc 关闭；点「导出记录」→ 6814 字符含 `sudoku-board-export`；复制一致；`下载 .md`（3173B，`web-record@1`，15 步）/`下载 .json`（7479B，`web-export@1`，含 timeline/history）落盘校验；无 console errors。**图标**：线上 index 四个 `apple-touch-icon`（180/167/152/120）+ favicon/manifest `?v=2`；四尺寸 + 根 `apple-touch-icon.png` 均 200 且尺寸 180/167/152/120/180；Chrome `Page.getAppManifest` 0 errors（manifest `?v=2`、图标 `?v=2`）；真机「删旧快捷方式→重加」未自动化（需用户确认）。
- **Before/After 证据**（`artifacts/export/`）：`header-before-after.png`（1024/768/390 顶栏 Before=发记录/发状态 Issue（main `f682695`） vs After=导出记录/导出状态）、`before-*.png` / `after-*.png`、`after-state-modal-1024x768.png`、`after-record-modal-1024x768.png`、下载样例 `sudoku-state-Nx25-*.md/.json`、`sudoku-record-Nx25-*.md`、`sudoku-export-Nx25-*.json`（均为本地实测落盘文件）；`live-export-after-1024x768.png` / `live-export-after-390x844.png` / `live-export-state-modal-1024x768.png` / `live-export-record-modal-1024x768.png` / `live-sudoku-*.md/.json`（线上实测截图与落盘文件）。

### 已知限制 / 注意

- 导出是纯本地行为：内容只留在浏览器/下载文件里，不会上传、不会自动同步到其他设备；需要自己复制到对话/保存文件。
- 状态导出含完整 snapshot，可交给助手分析/校验；`.md` 内嵌 minified JSON，`.json` 为 pretty 版；「想请教」首句是默认句，复制前可在文本框里改成具体问题。
- 记录 `.md` 内嵌的是精简回放（`web-record@1`）；完整 snapshot + 时间轴 + 每步状态在「导出记录 → 下载 .json」或「复制给助手」的 `sudoku-board-export` 里。
- 不再有 issue 相关功能（按钮/回退弹窗/标签均已撤）；若以后仍想做 issue，可参考历史 PR #15/#17 与 `artifacts/issue/`（但静态页仍需用户点一次 Submit）。

## 工具操作「闭环检测」（tool-loop-check，2026-12-26 晚）

用户 22:21：「就是操作呢，各种工具操作你尽量做一些闭环的检测。」→ 新增 `web/scripts/tool-loop-check.mjs`（**2026-12-27 白天：第 20 条 `hlsw` 高亮切换交互矩阵 95 checks**；**续五十三：第 48 条 `uivis` UI 可见性/裁切闭环 19 checks，共 48 条 / 828 checks**；`--only` 支持逗号列表 `--only hlsw,qa,update`；新增 `npm run check:hl`、`npm run check:uivis`；`.github/workflows/live-monitor.yml` 每日 06:00 CST + 手动对线上跑 `hlsw,qa,update` 三条闭环，每次部署 CI 仍跑全量 20/20）：**真实页面 + 真实鼠标/键盘事件**驱动每个工具，按「操作 → 界面可见结果 → 导出状态 JSON → 导出记录 JSON → 撤销 → 回看/前进 → 刷新 → 重做 → 导出/导入」整圈验证；每圈都从 `localStorage.clear()` + 重新加载开始，**不 mock 任何状态**。

**运行**（零 npm 依赖；Node ≥ 22 自带 WebSocket/fetch；自动找 Chrome / Playwright `chrome-headless-shell`，或 `CHROME_PATH=` 指定）：

```bash
cd web && npm run build && npm run check:tools            # 本地：起临时静态服务 + headless Chrome
node scripts/tool-loop-check.mjs --url https://penglingwei.github.io/sudoku-board-dsh/   # 对线上页跑同一套
node scripts/tool-loop-check.mjs --only fill              # 只跑名字含 fill 的闭环（多个用逗号：--only hlsw,qa,update）
node scripts/tool-loop-check.mjs --only hlsw              # 高亮切换矩阵单跑（= npm run check:hl）
node scripts/tool-loop-check.mjs --only uivis             # UI 可见性/裁切闭环单跑（= npm run check:uivis）
node scripts/tool-loop-check.mjs --json --out /tmp/loop.json   # 机器可读报告（--out 落盘）
```

- **CI**：`.github/workflows/deploy-web.yml` 在 `npm run build` 之后、发布 gh-pages 之前执行 `npm run check:tools`（ubuntu-latest 自带 Chrome）；闭环失败 → 不发布。
- **判据**：每条闭环至少覆盖「用户动作 → 可见结果（DOM）」+「导出/记录里的事实」+「撤销/刷新后仍一致」；没有只验链路通的断言。

| # | 闭环（loop） | 断言数 | 验证内容（操作 → DOM → 导出 → 撤销/回看 → 刷新 → 重做） |
| --- | --- | --- | --- |
| 1 | `fill` 填数 | 28 | 候选建好 → 填数 → DOM 值/新填标记、同行候选自动清除 → 导出 values/candidates/stateId → 记录 timeline `填 rXcY=d` → 撤销：值消失、同候选恢复、`撤销：填 …` 记录、撤销仍可用 → 再填 → 刷新持久 + 做过进度 → 重做（单次点击）：回给定、stateId 回基、时间轴末尾追加「重启」且旧步骤保留、草稿保留/进度清空、再刷新仍题目最初且「重启」为当前块 |
| 2 | `candidate` 候选 | 20 | 单点加/取消 → 全标（DOM==导出、不落在已填格）→ 只删：点不存在的数字不新增、点已有数字删除、关掉恢复普通 → 清空（所选格）→ 撤销清空/再撤销只删 → 刷新持久 |
| 3 | `auto1` 自动1 | 11 | 导入简单题 → 全标 → N 触发裸单/区块唯一填入（DOM==导出、`自动1` 节点）→ 撤销整批回退 → 自动1 开着填一格：并入 `填 …（自动1 …）` 单节点、一次撤销整步回退 → 重做后自动1 关闭、回 30 给定、时间轴末尾追加「重启」、草稿保留/进度清空 |
| 4 | `color` 着色 | 10 | 选格上绿/第二格上红 → DOM fill 变化、导出 colors、stateId 变化（fills 属于 stateId）→ 无色只清所选格 → 撤销恢复 → 刷新持久、stateId 稳定 |
| 5 | `highlight` 高亮 | 7 | 点已填格 = 高亮该数字（pressed 同步）→ 点空格 sticky → XY 恰好高亮 2 候选格 → 清除清高亮+选区 → 导出 stateId/values/candidates 不变（view-only）→ 刷新后不持久 |
| 6 | `link` 链 | 14 | 双候选格同格对 → 自动强链；隐藏：DOM 无连线但导出 links 保留；显示恢复；3 候选格同格对 → 显式弱链；非共轭同数字对 → 显式强链被拒并解释、不加链；清除全部链 → 链撤销（选项 6）恢复并记 `撤销：清除全部链` → 刷新 links 持久、stateId 不变 |
| 7 | `candcolor` 候选色 | 7 | 点候选 → 蓝底方框 + 导出 candColors → 换红色 → 清除（框消失、candColors 空）→ 撤销恢复 → 刷新 DOM/导出持久、stateId 不变 |
| 8 | `bilocal` 双值 | 11 | 先给一个双值候选上蓝 → B 开：白框出现、导出 white 集合 == 当前双值集合、蓝色保留不覆盖、stateId 不变 → 填一格后自动跟随重算（无残留白框、DOM==导出）→ B 关：白框全清、蓝色保留 → 再开+刷新：白框/自动跟随持久 |
| 9 | `two` 双色（**续十七：颜色对选中=浅蓝底+蓝字，未设起点也立即亮；显示中未选中=白底+蓝边+蓝字，两态不混；续二十：4 对新配色标签/色块断言**） | 14 | 4 对预设存在 → **进入双色即见选中蓝（夜航蓝浅蓝底 #edf2ff+蓝字 #1b46b5）；点未设起点的深绿立即变蓝（不用等设起点）；设起点/显示中但未选中的夜航蓝=白底+蓝边+蓝字** → 选对+点起点：网络绘制、导出 `twoNets[preset]`、stateId 不变 → 对按钮隐藏（不画但起点保留）→ 显示恢复 → 上手工候选色后 K 清除：只清手工色、双色网/起点保留 → 第二对并存 → 再点起点取消该网（另一网保留）→ 刷新持久 |
| 10 | `als` ALS | 8 | Nx34 全标后搜到 ALS XY-Wing → 构建器 A/B/C 选格（1–2 格组）→ 生成：notation/legend/目标标记渲染、导出 `als[0]`（类型/组/X-Y/Z/目标）、DOM 目标==导出目标、stateId 不变 → 撤销回构建器 → 重建+清除（ALS 页「清除」）→ 再建+刷新：notation/导出持久 |
| 11 | `multi` 多选/选区 | 10 | Ctrl+点 3 格纯选择（多选按钮保持 OFF）、导出 view.selectedCells、stateId 不变 → Escape 清选区 → 多选 ON 点选、draft UI key 写入 → 刷新恢复选区+多选 → 高亮切换取消多选（多选按钮仍 ON）→ 多选下点一格 → Escape 清选区并删 UI key |
| 12 | `timeline` 撤销/回看/前进/截断 | 10 | 3 步操作 → 默认只显示最近 3 块（开始折叠「更早」）→ 点 op1 回看：stateId==op1、后 2 块灰色 future、记录 futureCount=2 → 点灰块前进回 op3 → 回看后新操作截断未来分支 → Z 记 `撤销：…` 并回 op1 → 再 Z 回基、撤销禁用 → 记录 history.nodes 以 `撤销：…` 结尾且 current 指末 |
| 13 | `redo` 重做 | 14 | 填数+着色+链+候选色+双值脏盘 → **单次**点 `重做` 立即生效（无 `再点一次` 确认态/按钮文字不变）：回给定、候选/着色/链/候选色/双值全清、stateId 回基、双值关、重做禁用、反馈含 `重启`/可回看 → 时间轴末尾追加 `重启` 块（kind=restart, current），前面步骤保留（steps = 之前 + 1）→ 草稿保留（时间轴+题目最初）、progress 清除 → 刷新：仍题目最初且 `开始 → … → 重启`、`重启` 为当前块 → 回看 `重启` 前一步：盘面回到那步、`重启` 为灰色 future；点灰色 `重启`：前进回题目最初 → `撤销` 记 `撤销：重启` 并退回重启前（填数/候选/着色/链/候选色恢复）→ 导出 `history.nodes` 保留 `重启` + 以 `撤销：重启` 结尾 → 重启后继续做题：`开始 → 填 e1 → 重启 → 填 e2`（旧步骤保留、`重启` 仍在） |
| 14 | `export` 导出记录/状态 | 7 | 填数+着色+链+候选色+双值后：导出状态 markdown 各节齐全、state JSON 与 DOM 一致、无 history/timeline → 导出记录 fence 可解析、snapshot==导出状态、timeline 条目==DOM 时间轴（含 填/链 标签）、可复制消息头正确 |
| 15 | `import` 导入题目 | 5 | 粘贴 9 行网格 → 自定义题 30 给定、puzzle=DIY → 填数 → 刷新：自定义题+填数持久 → 重做（单次点击）回 30 给定并追加 `重启` 块 |
| 16 | `linkgroup` 链分组（超X链） | 10 | 某单元某数字恰 3 候选格 → 分组 ON 点 2 格成草稿（非起点）→ 再点「分组」提交为分组起点 → 点第 3 格：组↔单强链（导出分组端点 `{cells:[a,b],digit}` ↔ `{cell:c,digit}`）、标签含「组」、stateId 不变 → 链撤销删除并记 `撤销：链 强 …组…` → 重建+刷新：分组链持久 |
| 17 | `picker` 选关/随机/做过 | 21 | 打开 70 题卡片 → 校验 Nx56–Nx95 四十张卡 → 选 Nx56（24 给定）→ 选 Nx75（25 给定）→ 选 Nx85（24 给定、硬核 ㊵）→ 选 Nx86（25 给定、硬核 ㊶）→ 选 Nx95（25 给定、硬核 ㊿）→ 选 Nx26 加载 → 填一格 → 卡片 `data-attempted`/做过/已填数 → 「做过」筛选只剩 Nx26 → 刷新：当前题 + Nx26 做过进度持久；SE/体验分 70 张卡（含第四弹 Nx76 6.5→Nx85 9.2、第五弹 Nx86 8.4→Nx95 9.5）；硬核筛 50 张（含 Nx86–Nx95）；无随机按钮 |
| 19 | `qa` 产品实测回归（2026-12-27 QA 修复） | 19 | 视口切换 CDP `Emulation`：844×390 / 667×375 横屏棋盘 ≥250/240px 且左棋盘右工具两栏、无横向溢出；375×667 短竖屏满宽棋盘 ≥330；320×568 四键短标签（随机/记录/状态/导入）不溢出且 44px；390×844 更新条单行高 ≤72、top ≥ 快捷行 bottom、稍后/立即刷新 44px、可关闭；填数选给定格 + 键盘 3 → 高亮切 3（按钮按下 + 盘面 2 高亮格）且不改盘面/时间轴；选空格后备注「盘面仍高亮数字 3」；导出状态文本框可编辑 + 改首句后「复制给助手」剪贴板为改后文本且含原状态正文；说明弹窗：header/main inert + 焦点入弹窗 + 知道了在 1280×900 内 + 真实 Tab 焦点仍在弹窗 + 点背后导入按钮不会开隐藏导入弹窗 + Esc 只关弹窗并保留多选选区；500 个 `1` 导入错误只列前 8 条 + 还有 N 条 + 载入按钮在视口内；回看后新操作：旧「保留为灰色」提示被「已丢弃后面的 1 个后续节点」替换、future=0 |
| 20 | `hlsw` 高亮切换交互矩阵（2026-12-27，真实鼠标 + 真实触摸；续六：双色点空/边距保持高亮 + 选中统一蓝/多选点已填格直接选中；**续十七：链/候选色点空也=选中该格+高亮保持、三字符工具棋盘边距保持**） | 115 | 8 个工具（highlight / digit / candidate / color / link / two / candcolor / als 构建器）逐一：点已填格 r1c4(4) → 高亮 4（值节点全在 4 上、不改盘面/时间轴）→ **再点同一格 → 取消高亮**（非 highlight 有「已取消高亮」反馈；als 构建器提示不能加入组且组数 0）→ 第三次 → 重新高亮 4 → 点另一已填格 r3c3(5) → 切到 5 → 点 r1c4 → 切回 4；点空无候选格 r2c1：链/双色/候选色 → 取消高亮 + 清选区 + 反馈「取消高亮」，再点棋盘空白边距 → 同样取消；highlight/digit/candidate/color 与 als → 保持高亮 4（sticky；als 把空格加入 A 组且高亮保持）；整轮后 stateId 不变 / 无历史节点 / 24 given 未动。有候选数时（Nx25+全标）：链/双色/候选色点有候选格的非数字空白处（corner）→ 取消高亮清选区；点候选数字 → 工具动作生效（link 起点环 / two 起点+网络 / candcolor 候选色）且高亮仍为 4、stateId 不变。多选 ON：同高亮数字的已填格点击仍算勾选（选区含 r1c4、高亮保持 4）；点另一数字（5）→ 高亮切 5、按「切高亮取消多选」清空选区（多选仍 ON）。Ctrl+click / Shift+click 纯选择不改高亮（多选 OFF、选区含 r3c3 等）。填数 + 给定格选中：键盘 3 → 高亮 3；再按 3 → 取消且不填给定；stateId 不变；**2026-12-27 晚（续二）真实触摸**：390×844 手机视口 + `Input.dispatchTouchEvent`（`radiusX/radiusY` 接触面积）：胖手指半径 32（宽 64）点给定 r4c4=2 → 选中+高亮（旧 56px 手掌阈值会忽略）→ 再点（半径 33+8px 滚动）toggle 熄灭；下滚 38px / 横滚 34px 越界（滚入 r4c5）仍按按下格 r4c4 轻点切高亮（旧 28px 死区会丢）；半径 30+下滚 34px 切 r3c3=5；半径 32+斜滚 30px 切 r1c4=4；自己填的 r1c1 也切到 1；170×170 手掌忽略（不改选区/高亮/盘面）；竖向拖 100px 页面跟手 1:1 滚动（scrollY>40）且不误切
| 21 | `hlclick` 高亮重复点同数字已填/预置格（2026-12-27 晚（续三），真实鼠标 × 8 工具 + Pad/手机真触摸） | 65 | **同数字另一格不再取消高亮**：8 工具逐一 `r2c3(8)→高亮 8 → r3c6(8) 仍 8（旧版灭）→ 再点 r3c6 取消 → r1c4(4)→r4c9(8) 切 8 → 旧格 r2c3(8) 仍 8 → 再点 r2c3 取消`；全程 24 给定/steps=0；非高亮工具反馈「已高亮数字 8（再点该格取消）」/「已取消高亮」，ALS 构建器提示不能加入组且组数 0/不改选区；填 `r1c1=6` 锚点：点空 r1c2 保持 6 → 再点 r1c1 取消；**Pad 768×1024 + 手机 390×844 真实触摸**（半径 30–32）：`r2c3(8)→r3c6(8)` 仍 8、再点 r3c6 取消 |
| 22 | `peer` 选区不再画同宫/同行/同列灰底（2026-12-27 晚（续四），真实鼠标 + 手机真触摸） | 6 | 选空格 r1c1 / 已填 r4c4(2) / 已填 r3c6(8) / Ctrl 多选 3 格 / 手机 390×844 触摸选空格+已填：`[data-sb-peer]` 恒 0（Before 旧版 20 格灰），选中 rect + 合并外轮廓（1）+ 同数字高亮（5 个 2 / 5 个 8）保留；Ctrl 多选 3 格无灰底 |
| 23 | `testdev` 版本预览页 `/v2/` + 逻辑工具 + 地址链路 + 计时器（2026-12-27 续五；续十二 聚合 18 工具；续十八 `/test/`→`/v2/` 同款+工具面板+链路+计时器；**续十九 9 页签/5 键；续二十：8 页签工具最后 F、先选候选再判定（need-selection / 显隐数对 / Nx36 7 候选三剑鱼 / 部分不补全）、计时器右栏上方+手机图标下；续二十四：极简命中标签同行显示、手机 390 布局；续二十五：家族 7 键（加唯一解）**，真实鼠标 + 手机视口） | 36 | 正式页 `/` 8 页签（工具最后 F、默认高亮、无面板/旧节点、计时器在右栏工具条上方且 V1 无 board-bar）+ `/test/` 404 + 404.html 接 `/v2/`；`/v2/` 8 页签默认 `tools*` 最后、5 键+清空、单屏不溢出+计时器在右栏上方+链路条在棋盘上；未选点鱼/数对 → `need-selection` 不改盘/不写时间轴/不圈格；全标后选 `r6c6:5+r8c6:6` → 显性数对删 8 + 时间轴 + 撤销；选 `r1c1:6+r1c1:7` → 错组合 miss 不提示别处；隐数对 `r3c1:4+r3c2:9` 删 4；Nx36 选 7 候选 → 三剑鱼删 r9c4:4、无 pattern 框、撤销；只选 2 鱼格 → miss 不补全；计时暂停/继续/记录/持久；地址链路深链/chips/上一题/下一题/输入载入/URL 同步；手机 390 计时器在图标下、8 页签 5+3、无溢出 |
| 33 | `v1tools` 正式页页签/工具键（续十九 5 键；**续二十：8 页签 工具最后 F、ALS 在工具键里、先选候选再判定、不画 pattern 框、Selected 只蓝框、计时器位置；续二十四：桌面「命中：Y翼」极简标签 + 手机 390 清空所选窄行 + 同行极简命中 + 点标签滚到详细卡；续二十五：唯一解键 + 3×3（7 键+清空+极简命中「首名+N」）+ 唯一解 miss**） | 32 | 默认高亮 8 页签（无 ALS 页签）+ 计时器在右栏工具条上方 + 点工具（最后 F）5 键+清空、无面板/更多；未选点数链/数对 → need-selection；Nx25 全标：单端点 miss → `r3c1:9+r6c3:9` → X链/摩天楼删 r1c3:9+r4c1:9 + 时间轴 + 撤销；错数字 `r3c1:4+r6c3:9` miss；`r6c6:5+r8c6:5` → XY链删 4；Nx34：单翼端点 miss → `r2c5:9+r3c4:8` → XY-Wing 删 r3c2:8+r3c3:8；4 键逐个（数对/数链/鱼 miss、翼 hit）；ALS 经工具键进构建器（tools*）；手机 390 计时器在图标下、8 页签、5 键两行不溢出 |
| 34 | `deployprompt` 一键复制部署 Prompt（续十九） | 15 | 1280 顶栏按钮在 GitHub 左侧同排（x 1088..1214 / gh 1222..1260）→ 点击剪贴板收到 1855 字 Prompt（含 fork --clone --default-branch-only / source[branch]=gh-pages / npm ci+build / localhost:8080 / /v2/ / 不改原仓库）+ 按钮绿「已复制 ✓」+ 状态 + 2.2s 复原 + 盘面 24/`开始` 不动；说明弹层部署区可见、taLen 1855、弹层复制同一份 → 「已复制 ✓」；/v2/ 同款；1024 顶栏隐藏（w=0）弹层可复制；768 顶栏隐藏、页脚按钮+details 都复制、scrollW==768；390 页脚+details 都复制、scrollW==390；失败（writeText 拒绝+execCommand false）→ 状态「复制失败：已打开『说明』…」+ 弹层自动开且部署区在视口（y 397、taLen 1855） |
| 18 | `update` 版本检测/刷新通知（续七：点击加载态+reloading 标记+内联启动页+已更新确认条+自动消失/手动刷新不重弹 +5 checks） | 18 | 读取构建注入的 `<meta sb-version>`（非 dev）→ CDP `Fetch` mock `version.json`：同版本拉取后不弹 → 远端更新：右下角弹出「新版本已就绪」卡片（NEW 胶囊 + 文案 + 进度保留提示 + 稍后/立即刷新 + role=status/aria-live + 固定右下/高 z-index/圆角阴影/渐变主按钮 + 同一 favicon 已加载 + 不溢出视口）→ 点「稍后」：隐藏 + sessionStorage 记住该版本；同版本再检查不重复弹 → 远端又更新：再次弹出 → 点「立即刷新」：真实鼠标点击 → URL 带 `?v=<新版本>` 重新加载、棋盘恢复、通知消失 → `version.json` 500：静默忽略不弹不崩 |
| 24 | `candhl` 删候选不取消选中（续十七，2026-12-28 17:17 用户反馈） | 21 | 全标 → 点已填 7 高亮 7 → 选 r1c1 `{6,7,9}`：删非高亮 6（选区保留）→ 删高亮 7：**仍选中 r1c1**（选区框 1、工具条仍在候选页签）、`r1c1:7` 高亮底退场、其它 7 格仍高亮 → 点 7 按钮删 r2c1:7（仍选中）→ 多选 r1c3,r1c5 批删 7（两格仍选中、多选 ON、Escape 才清）→ 清空 r7c3（仍选中）→ 只删 ON 删 r7c5:7（仍选中）→ 撤销（候选 7+高亮底回来、选区仍在 r7c5）→ 高亮关时删 7（仍选中）→ 自动1 侧效应：高亮 4 选 r2c1 → 自动填 r2c8=4 清 r2c1:4（r2c1 仍选中、无高亮底、自动1 ON）→ 撤销（候选 4+高亮底回来、选区仍在 r2c1） |
| 25 | `quick2` 快捷行两态（2026-12-28 凌晨（续十一）：开启=浅蓝底+蓝字，hover 不变） | 14 | 初始全关：5 按钮同底 `#f7f6f2` 同深字、无浅蓝开启底 → 开双值+多选（静止）：开启=浅蓝底 `237,242,255` + 蓝字 `27,70,181`，未选 3 个=中性底+深字 `27,35,48`（恰两态）→ hover 开启的多选/双值：底色/文字/描边逐项不变（无第三态）→ hover 未选撤销/重做：只加深描边、底色/字不变 → 关双值：回中性底+深字，多选仍浅蓝 → 窄屏 390：开启浅蓝底+蓝字、关闭白底+深字，hover 开启仍浅蓝 → 深色：开启 `22,35,59`+`127,169,255`、关闭 `26,33,42`+`233,237,244`，hover 不变 → 关多选回中性深底 |
| 26 | `a1hl` 自动1 填入不切换高亮（2026-12-27 深夜（续十·补充）） | 8 | 高亮 7 → 开自动1 → 选 2 候选格 r2c6 `{2,3}` 删 2 → 自动1 填 r2c6=3（并级联 39 格）：高亮仍 7（hlV 全 7）+ 合并节点含自动1 + 选区保留 → 撤销：候选恢复 `{2,3}`、高亮仍 7（不清 0）、选区保留；高亮 7 → 选 1 候选格 r3c4 `{6}` → 开自动1（填 18 格）：高亮仍 7 → 撤销：回候选 6、高亮仍 7、选区保留；显式填 5 → 高亮 5、点已填 7 → 高亮 7（原行为不变） |
| 27 | 续十二：/test/ 简化聚合工具组 + 自动1 侧效应蓝底退场（并入 `testdev` / `candhl`） | +16 | `testdev` 18→30：9 组 18 工具/6 聚合、单数链→X链+摩天楼、数对→显性+隐性、三数对、带鳍鱼、单数链未在所选、排除法整盘填 5 格+撤销；`candhl` 17→21：高亮 4 选 r2c1 → 自动1 填 r2c8=4/清 r2c1 的 4 → 选区 []/无蓝底/无高亮底，撤销候选 4 回来、选区仍空 |
| 28 | `cmdclick` Mac Cmd+click 一次性多选（Meta 真实修饰键；续十三）：按下/松开 Cmd 时序 + 已填格高亮保持 + 跨格 + 紧跟普通点击 + 快速连续点 | 12 | 按住 Cmd（Meta=4）点 3 格：3 格入选、多选 OFF、无高亮、stateId 不变 → 提前松 Cmd（press meta=4 / release meta=0）连点 3 格仍全入选（旧版只剩最后 1 格）→ 已填 4 高亮 + 选中 r1c4 时 Cmd+click 已填 8（提前松）：加选 r2c3、高亮仍 4（旧版切 8 且 r1c4 丢选）→ 再 Cmd+click 已选格（提前松）退选（旧版取消不掉）→ 按下后才按 Cmd（press 0 / release 4）仍加选 → 跨格按 r1c1/松 r1c2 后紧跟普通点 r1c3 生效（旧版被 480ms 保护吞掉）→ 快速连点 4 格（hold 10ms）全入选 |
| 29 | `toolkeys` 工具快捷键 QWER + ASDF（经典；续十四 QWER/ASDF；续十七旧 H/L/K/T 失效；**续二十：8 页签 工具最后 F、G 退役、ALS 经工具键、Selected 只蓝框、工具键与 XY/清除同款样式；续二十五：家族 7 键（加唯一解）**） | 13 | 8 页签顺序 填数/候选/着色/高亮/链/候选色/双色/工具 + 角标 `Q W E R A S D F` + aria 一致 + 工具提示「快捷键 F」+ 提示行「快捷键 Q/W/E/R/A/S/D/F 切工具」+ 按 Q..F 依次切（F=工具）+ 旧 G/H/L/K/T 停在填数 + A=链/F=工具 + 工具→ALS 进构建器（tools* 保持按下，无 ALS 页签）/F 回 5 键 + 不改盘/不写时间轴 + Selected 选 r5c5 → rect fill=none、outline #0b4fbd 3.2、全盘无 .24 选中底 + 点 r1c4(4) → 选中格 tint=none、其它 4 仍 .14 淡蓝底 |
| 30 | `linkarc` 链弧度（续十五/十六）：横链、竖链都带轻弧；穿过候选时自适应绕开、弧高尽量小（不穿数字） | 7 | **横链干净弦**（只加 r1c1:1、r1c3:1，r1c2 无候选）→ `shape=arc`、无 `avoid`、弧高 5–11（实测 6.8）、Q 曲线；**横链被 r1c2:1 挡住** → `arc`+`avoid=true`、弧高 12（≤16）、到 r1c2:1 ≥9；**3 条同列竖链**（r1c2:2→r3c2:2、r1c2:6→r4c2:6、r2c2:4→r4c2:4）→ DOM/export 各 3、stateId 不变、时间轴 全标+3 链节点 → 全部 `arc`/`avoid=true`/`Q`、到全部非端点候选中心 ≥8（旧版穿心=0）→ r1c2:2→r3c2:2 到 r2c2:2 ≥9.5 → 弧高自适应：V3 ≤22（R15 大弧 34；新 18）、V2/V5 ≤12（10） |
| 31 | `chainundo` 链撤销只撤链（续十六）：链后夹了填数/候选等非链操作时，链撤销仍回退上一个链并保留其它编辑；无链可撤不误撤别的操作 | 4 | 全标 → 链 r1c2:2→r3c2:2、r1c2:6→r4c2:6 → 候选 +8 r1c1（非链编辑）→ 链撤销 #1：只撤最后一条链、候选 +8 保留、记 `撤销链：链 弱 r1c2:6 — r4c2:6`、反馈「保留之后的其它操作」；#2 只撤第一条链；#3 提示「没有可撤销的链操作」且不新增节点、不误撤候选；统一撤销 Z 回退「撤销链」节点恢复第一条链、候选仍在（旧版线上链撤销误撤 `候选 +8 r1c1`） |
| 32 | `quickkeys` 信息行快捷键 Z 撤销 / X 双值 / C 自动1 / V 多选 / B 重做；XY 高亮改 Y（续十七，2026-12-28 17:14 用户反馈） | 19 | 5 个按钮角标+aria+文字：撤销Z/双值X/自动1C/多选V/重做B；提示行 `Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做`；删候选 → Z 撤销（候选回来、时间轴 `撤销：…`、选区仍在）；X 开双值（白框出现、stateId 不变）再关；高亮页签 Y 开/关 XY（X 不再是 XY，X=双值）；V 开/关多选；C 开/关自动1；旧 N 不触发自动1；B 单次重做（回题目最初、候选清零、`重启` 节点、重做禁用、自动1/双值/多选/选区/高亮全清）；题目最初再按 B 无操作、双值不被旧 B 语义触发 |
| 35 | `timerpause` 续二十三：暂停=灰盘+中间「▶ 继续」按钮；点它/胶囊恢复、不选格不改盘；退到后台（visibilitychange/freeze/standalone blur）自动暂停+回前台仍暂停；刷新不误停；暂停中键盘不改盘 | 24 | 初始无覆盖层/filter none → 手动暂停：灰盘 `grayscale(1)…opacity(.5)` + 覆盖层盖盘面卡（四边 ≤2px）+ 居中 `▶继续`（桌面 104×54；对比 8.11:1；获焦；2.3s 秒数冻结）→ 点覆盖层：恢复计时、不选格、values/候选不变 → hidden 自动暂停（sec 5→5 冻结、灰盘覆盖层、状态「已退到后台…」）→ visible 仍暂停不自动继续 → 点继续恢复（≥ 冻结值+1）→ freeze 暂停；胶囊 ▶ 恢复 → 普通 blur 不暂停；standalone 模拟：blur 暂停+点继续恢复 → 刷新不误停（11→14）；暂停态刷新恢复覆盖层+点继续恢复 → 暂停中按 5 不改盘，继续后 5 填 r1c2 → 手机 390 覆盖层 364×364（盘面卡 366×366）、按钮 92×50 居中、无溢出、点继续恢复 |
| 48 | `uivis` 续五十三：UI 可见性/裁切闭环（真实鼠标 + 几何盒 + 命中测试） | 19 | 选关 70 卡在 1280/1024/390/360 逐元素内容盒审计（编号/✓/做过/标题/难度点/体验/SE/元信息全在卡内、无内部滚动裁切、徽标计数准确；旧版 Nx86 `做过` 426–469 超出卡右 448、✓ 474–494 同样被裁）→ Nx86 滚到选关中间后 `做过`/✓/体验/SE/标题/元信息/难度点都在视口内且 `elementFromPoint` 命中自己（旧版 `做过` 命中整张卡）→ 真实鼠标点整卡切题；顶栏 1280/390/360 无越界/无横向溢出；完成态计时条「完成卡」1280/1024/820/390/360 在胶囊内/视口内/命中自己、点开完成卡弹层、`分享战绩`/`关闭` 1280/390 直接可点（360 弹层内滚到底可点）；全程 `scrollWidth<=innerWidth`；旧线上 FAIL 5/19 → 新构建 PASS 19/19 |

**本地实测**（2027-01-02 下午，续五十三）：`uivis` 19/19（旧线上 `669c79e985e4` 反向验证 5 项失败：选关 1280/1024/390/360 的 做过/✓/SE 越界 + 命中测试命中卡本身）；`picker` 21、`finishcard` 11、`timerfinish` 16、`qa` 23、`picker` 等定向 4/4 loops / 71 checks / 0 failed；全量 CI 48 loops / 828 checks / 0 failed。

**本地实测**（2026-12-28 深夜（续二十），`web/dist` 构建后；续二十 页签 8（工具最后 F）+ 计时器位置 + Selected 只蓝框 + 工具先选候选再判定 + 续十九/十八/十七…）：**33/33 loops，585 checks，0 失败**（`v1tools` 19、`testdev` 35、`toolkeys` 12、`deployprompt` 15、`als` 8、`hlsw` 115、`qa` 19、`quick2` 14…）+ `web npm test`（`logic-tools` strict 段、`annotation-spec` 29 项等）+ plugin 12 套件 + `ui-check --classic` 83/83。

**本地实测**（2026-12-28 深夜（续十九），`web/dist` 构建后；续十九 一键复制部署 Prompt + 正式页工具页签 + 5 键 + 历史/导出逻辑工具记录 + 续十八 /v2/ + 续十七 信息行快捷键 + 续十六 链弧度/链撤销/更新日志 + …）：**33/33 loops，570 checks，0 failed**（新增 `v1tools` 17、`deployprompt` 15；`testdev` 30、`toolkeys` 7 更新；`qa` 19、`quick2` 14 随手机页签 5 列恢复；其余 28 条不变）。

**本地实测**（2026-12-28 深夜（续十八），`web/dist` 构建后；续十八 /v2/ 版本预览页 + 逻辑工具 + 地址链路 + 计时器 + 续十七 信息行快捷键 Z/X/C/V/B + 删候选不取消选中 + 续十六 链弧度/链撤销/更新日志 + 续十五/十四/十三/十二/…）：**31/31 loops，537 checks，0 failed**（`testdev` 29、`two` 13、`quickkeys` 19、`toolkeys` 7、`linkarc` 7、`chainundo` 4、`cmdclick` 12、`a1hl` 8、`candhl` 21、`quick2` 14、`hlsw` 115、`hlclick` 65、`testdev` 30、`qa` 19、`candidate` 20、`multi` 10、`timeline` 10、`linkgroup` 10、`update` 18、`picker` 6、`peer` 6、`redo` 14、`export` 7、`import` 5、`color` 10、`highlight` 7、`link` 14、`candcolor` 7、`bilocal` 11、`two` 10、`als` 8、`inert` 5 等；以 `artifacts/tool-loop/local-report.json` 为准）；`ui-check --classic` **83/83**（31 shots，`artifacts/tool-loop/uicheck-classic-2026-12-28.log`）；plugin `npm test` 12 套件（`plugin-test-2026-12-28.log`）；web `npm test`（`web-test-2026-12-28.log`）。

**设计要点 / 已知限制**
- 断言绑「用户动作 → 可见结果」：点格用真实 CDP 鼠标坐标（空格点格子左上角避开候选命中区；已填格点中心），按钮/页签/色块用真实鼠标点中心，键盘用 window `KeyboardEvent`；打开导出弹窗会清掉普通单选（真实行为），所以需要选区的步骤在读取导出后显式重选。
- 初始题默认 Nx25；`auto1` 用导入的简单题（保证有裸单/区块唯一）；`als` 用 Nx34（全标后含 1 格组 ALS XY-Wing）；其余用 Nx25。
- 覆盖的是 web 静态页（用户主用入口）；DSH 卡片/侧栏另有 `dsh/plugins/sudoku-board/ui-check/`（默认 6 runs/60 checks + classic 98 checks）。chaos 专属工具（边界/颜色区域）不在 web 页（web 只有经典 9×9），由 ui-check 覆盖。
- 这是 headless Chrome 真实事件 + DOM/导出断言，不是真机触屏；真机手势见「触控 / 手写笔」节与 `docs/touch-stylus-interaction.md`。

## 内置 70 题

> 由两部分组成：`web/src/puzzles.js`（前 30 道：原 10 + 奇趣 10 + 硬核第一弹 10）+ `web/src/puzzles-extra.js`（硬核第二弹 10 道 Nx56–Nx65 + 第三弹 10 道 Nx66–Nx75 + 第四弹 10 道 Nx76–Nx85 + 第五弹 10 道 Nx86–Nx95，来自 `puzzles/hard2-bank.json` / `hard3-bank.json` / `hard4-bank.json` / `hard5-bank.json`，共 40 题）。两个文件都只含题面与元信息；`puzzles.test.mjs` 守前 30、`puzzles-extra.test.mjs` 守第二/三/四/五弹。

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
| 31 | Nx56 | 硬核 | 经典 9×9 · 硬核练习 ⑪ | 24 |
| 32 | Nx57 | 硬核 | 经典 9×9 · 硬核练习 ⑫ | 24 |
| 33 | Nx58 | 硬核 | 经典 9×9 · 硬核练习 ⑬ | 24 |
| 34 | Nx59 | 硬核 | 经典 9×9 · 硬核练习 ⑭ | 24 |
| 35 | Nx60 | 硬核 | 经典 9×9 · 硬核练习 ⑮ | 24 |
| 36 | Nx61 | 硬核 | 经典 9×9 · 硬核练习 ⑯ | 24 |
| 37 | Nx62 | 硬核 | 经典 9×9 · 硬核练习 ⑰ | 24 |
| 38 | Nx63 | 硬核 | 经典 9×9 · 硬核练习 ⑱ | 24 |
| 39 | Nx64 | 硬核 | 经典 9×9 · 硬核练习 ⑲ | 24 |
| 40 | Nx65 | 硬核 | 经典 9×9 · 硬核练习 ⑳ | 24 |

**奇趣 10 题（Nx36–Nx45）看点（后台视角，勿提前剧透给玩家）**：① 全明星·无链（X翼/带鳍剑鱼/W翼/基础染色/Y翼/带鳍X翼/摩天楼七招各一次、0 区块排除、0 XY链）；② 双色链三连（基础染色 + X链 + XY链 + XYZ/W/X/Y 翼）；③ X链＋鱼翼（X链/X翼/带鳍X翼/Y翼/XYZ翼、无 XY链）；④ 剑鱼八步全明星（双线风筝/Y翼/XYZ翼/W翼/剑鱼/带鳍X翼/基础染色：8 步 7 类硬技巧全不重复、0 XY 链）；⑤ 带鳍双鱼·零锁零链（带鳍X翼/带鳍剑鱼/XYZ翼/双线风筝/Y翼）；⑥ 唯一矩形 II（双线风筝/W翼/UR2/显性数对/XYZ翼/摩天楼/带鳍X翼：8 步 6 类硬技巧、0 XY 链）；⑦ BUG+1 收尾（摩天楼/X链/带鳍剑鱼/Y翼/W翼/BUG+1、开局自动1 仅填 8 格）；⑧ 四数组（显性三数组→显性四数组 + 风筝×2/带鳍X翼/XYZ翼/XY链）；⑨ 22 给定·翼与鱼无XY（全库最少给定；摩天楼/风筝/Y翼×2/W翼/带鳍X翼/X翼：8 步 7 硬、6 类、0 XY 链）；⑩ 带鳍水母 Boss（10 步硬招、8 类硬技巧、14 步非单步，含四阶鱼带鳍水母）。详细路径与 `why` 见 `puzzles/README.md` / `puzzles/classic-bank.json`。

**硬核 10 题（Nx46–Nx55）看点（后台视角，勿提前剧透给玩家）**：验收口径 = 默认「全标 + 双值 + 自动1」实际开局后 `K = 给定 + 自动1` 仍 ≤31（自动1 只填 1–7 格、留 50–56 格），随后规范路径 8–15 步硬技巧、6–9 类、0 步基础染色、≤4 条 XY链、无强制链/试数；10 题主看家技巧各不相同（剑鱼 / X链 / XYZ翼 / 带鳍剑鱼 / W翼 / 摩天楼 / X翼 / 第一类唯一矩形 / 带鳍X翼 / XY链）。① Nx46 九类硬招·十二步（K=29，自动1 填 5；XYZ翼/XY链/双线风筝/W翼/带鳍X翼/摩天楼/双线风筝/W翼/X链/Y翼/剑鱼/XY链，9 类各 ≤2、0 染色）；② Nx47 23 给定·十步无 XY（K=29，自动1 填 6；Y翼/摩天楼/双线风筝/XYZ翼/X链/剑鱼/W翼×2/XYZ翼/摩天楼，0 XY链）；③ Nx48 最冷开局（K=25，自动1 **只填 1 格**、留 56 格；XYZ翼/W翼/Y翼/X链/XY链/W翼/带鳍X翼/Y翼，9 硬 6 类）；④ Nx49 自动1 只填 2 格·UR1+带鳍剑鱼（K=26；摩天楼/带鳍X翼/带鳍剑鱼/第一类唯一矩形 UR1/W翼 + 4 条 XY链，10 硬 7 类）；⑤ Nx50 29 已知·十步七类（双线风筝/带鳍X翼/XY链/X翼×2/W翼×3/Y翼/XYZ翼，仅 2 步区块排除）；⑥ Nx51 31 已知·十步七类（摩天楼/双线风筝/Y翼×3/XYZ翼/W翼/带鳍X翼/XY链，仅 2 步区块排除）；⑦ Nx52 28 已知·X翼+带鳍X翼+X链（X翼/带鳍X翼×2/X链/双线风筝×2/XY链/Y翼，8 硬 6 类）；⑧ Nx53 零 XY·仅 1 步区块排除（Y翼×3/XYZ翼/X链/UR1/双线风筝/X翼，8 硬 6 类 0 XY链）；⑨ Nx54 十二步八类·长线（双线风筝×3/XYZ翼×2/带鳍X翼/X链/摩天楼/W翼/X翼/2 条 XY链，19 步）；⑩ Nx55 Boss·15 步硬招·25 步长跑（双线风筝×3/Y翼×2/XYZ翼/W翼/带鳍X翼/X链×2/X翼/4 条 XY链，8 类 0 染色）。

**硬核第二弹 10 题（Nx56–Nx65）看点（后台视角，勿提前剧透给玩家）**：① Nx56 25 已知·最冷开局·双线风筝（K=25，自动1 只填 1 格；双线风筝×2/Y翼/带鳍X翼/X翼/W翼/摩天楼/XY链，8 硬 7 类，11 步非单步；一招格 3 个）；② Nx57 第一类唯一矩形 + 带鳍剑鱼 + 双翼（K=26；X翼/双线风筝/UR1/摩天楼/带鳍剑鱼/Y翼/带鳍X翼/W翼/X链/XY链，8 硬 8 类，18 步）；③ Nx58 摩天楼 + 三连 XY链（K=27；X翼/摩天楼/Y翼/带鳍X翼/W翼/XY链×3，9 硬 6 类，18 步；一招格 3 个）；④ Nx59 九类十二步·带鳍水母（K=28；双线风筝×3/Y翼/带鳍X翼/X链×2/带鳍水母/W翼/XYZ翼/摩天楼/XY链，12 硬 9 类，19 步）；⑤ Nx60 Y翼收尾·UR1+带鳍剑鱼·6 步区块排除（K=28；17 步，7 类；一招格 3 个）；⑥ Nx61 BUG+1 收尾·带鳍水母+X链（K=30；11 硬 8 类，14 步）；⑦ Nx62 带鳍X翼 + X链 + W翼（K=30；8 硬 6 类，12 步）；⑧ Nx63 唯一矩形 I + 剑鱼 + 双 XY链（K=31；8 硬 7 类，12 步）；⑨ Nx64 剑鱼 + 双 XY链·19 步·十硬（K=31；10 硬 8 类）；⑩ Nx65 W翼×2 + X链 + 双 XY链（K=31；9 硬 6 类，15 步）。详见 `puzzles/README.md` 与 `puzzles/hard2-bank.json`。

题面来源：前 30 道来自 `puzzles/classic-bank.json`，`web/src/puzzles.js` 由 `node web/scripts/gen-puzzles.mjs` 生成；硬核第二/三/四弹来自 `puzzles/hard2-bank.json` / `hard3-bank.json` / `hard4-bank.json`，`web/src/puzzles-extra.js` 由 `node web/scripts/gen-puzzles-extra.mjs` 生成。两者都**不包含** `solution` / `path` / `focus` / `tags` / `hook` / `why` / `stats` / `oneFill`（`test/puzzles.test.mjs`、`test/puzzles-extra.test.mjs` 与 `node puzzles/build-jiqi.mjs --verify` / `node puzzles/build-hard.mjs --verify --all` 守住白名单字段）。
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

## 硬核第五弹（2027-01-01，Nx86–Nx95）

- 来源：`puzzles/hard5-bank.json`；`web/src/puzzles-extra.js` 由 `web/scripts/gen-puzzles-extra.mjs` 读 hard2+hard3+hard4+hard5 生成（40 题，只含题面/元信息，无答案/路径/统计）；`web/src/se-ratings.js` 重算 70 题。
- 数量：网页 **70 题** = 原 30 题 + 第二弹 10 + 第三弹 10 + 第四弹 10 + 第五弹 10；硬核 **50 道**（Nx46–Nx95）；SE 参考分范围 4.5–9.9（纯逻辑最高 7.1）。
- 触发：2027-01-01 用户「数独网站加 10 道题，有趣，难度够高的题目」→ 10 道**全新纯逻辑高难有趣硬核**（0 强制链、0 回溯）；比第四弹（SE 5.4–6.8 / 体验 6.5–9.2）整体再上一档：**SE 6.8–7.1、体验 8.4–9.5 按 Nx86→Nx95 由易到难**；23–25 给定；K=27–31（自动1 填 2–7 格）；8–15 硬步；6–9 类；0 步基础染色；≤2 条 XY链；10 题主看家技巧互不相同。
- 构成：Nx86 **K=27 冷开局·Y翼**（25 给定+自动1 2 格；8 类 10 硬、19 步、0 XY；SE 6.8 / 体验 8.4）· Nx87 七类硬招·双线风筝收尾（7 类 8 硬、0 XY；6.8 / 8.6）· Nx88 剑鱼领衔·九类十一硬招（仅 2 步区块排除；6.8 / 8.9）· Nx89 摩天楼×2·九类全明星（11 硬 9 类；6.8 / 9.2）· Nx90 第一类唯一矩形+强链环×2（10 硬 8 类；6.8 / 9.2）· Nx91 **23 给定**·XY链×2+强链环×2（22 步、11 硬 8 类；6.8 / 9.2）· Nx92 WXYZ翼×2+强链环×4（SE 6.9；9.4）· Nx93 X链+WXYZ翼×3+强链环×3（SE 7.0；仅 2 步区块排除；9.4）· Nx94 **Boss·强链环×6·25 步长跑**（15 硬 8 类、SE 7.1 全库纯逻辑最高；9.4）· Nx95 **Boss·带鳍剑鱼+剑鱼+强链环×4·九类十三硬招**（13 硬 9 类、体验 9.5 本批最高；SE 7.0）。
- 验收：唯一解 10/10、23–25 给定、K=27–31（全标+双值+自动1 后）、与 Nx25–Nx85 题面/解均不重复、`seRate` 与 `hard5-bank.se` / `SE_RATINGS` 精确一致、规范路径逐步 replay 一致/不删真解数字、`build-hard5 --verify` PASS；全 10 题 `forced=false`。
- 守卫：`test/puzzles-extra.test.mjs`（40 题/第五弹 10 道/10 hook 互异/SE 6.8–7.1/体验由易到难/K/硬步/类数/无重复/无泄露）；`test/se-rating.test.mjs`（70 题；Nx86–Nx95 抽查 + 体验分）；`tool-loop-check` picker（70 卡、Nx86/Nx95 载入、硬核筛 50 张、第五弹 SE/体验分与 Nx86–Nx95 卡片）。

## 硬核第四弹（2026-12-31，Nx76–Nx85）

- 来源：`puzzles/hard4-bank.json`；`web/src/puzzles-extra.js` 由 `web/scripts/gen-puzzles-extra.mjs` 读 hard2+hard3+hard4 生成（30 题，只含题面/元信息，无答案/路径/统计）；`web/src/se-ratings.js` 重算 60 题。
- 数量：网页 **60 题** = 原 30 题 + 第二弹 10 + 第三弹 10 + 第四弹 10；硬核 **40 道**（Nx46–Nx85）；SE 参考分范围 4.5–9.9。
- 触发：12-31 09:17 用户「你再出一些题目」→ 再上 10 道**全新纯逻辑有趣硬核**（0 强制链、0 回溯；SE 5.4–6.8；体验 6.5–9.2 按 Nx76→Nx85 由易到难；23–25 给定；K=23–31；8–11 硬步；6–9 类；0 步基础染色；≤1 条 XY链；10 题主看家技巧互不相同）；没有再加 7+ 示例（第三弹已有 Nx73–Nx75 三道）。
- 构成：Nx76 纯翼鱼无链（带鳍X翼+带鳍剑鱼+X翼；SE 5.4 / 体验 6.5）· Nx77 **K=24 自动1 一格不填**冷开局（X链+WXYZ+带鳍X翼×2+双线风筝×2；9 步区块排除+24 步非单步；5.4 / 6.7）· Nx78 双线风筝+X链（0 XY、仅 2 步区块排除；6.1 / 7.2）· Nx79 X翼+WXYZ（10 硬 6 类、0 链；6.4 / 7.8）· Nx80 **K=23 全库最冷**（23 给定+自动1 0 格、留 58 格；第一类唯一矩形+强链环×2+WXYZ×3；6.5 / 8.1）· Nx81 BUG+1 收尾·8 类 10 硬步（X翼/WXYZ×2/W翼×2/带鳍剑鱼/摩天楼/XYZ翼/双线风筝；6.5 / 8.7）· Nx82 XYZ翼+Y/W翼+强链环+XY链·8 类（6.6 / 8.7）· Nx83 剑鱼领衔·K=25·8 类 11 硬步（带鳍X翼/摩天楼/WXYZ×2/强链环×2/W翼×2/Y翼/XY链；6.8 / 9.1）· Nx84 九类全明星（带鳍剑鱼+带鳍X翼+X翼+强链环+WXYZ+W翼+Y翼+双线风筝+XY链；6.8 / 9.1）· Nx85 UR 双连+强链环+XY链（第一类唯一矩形×2+第二类唯一矩形+带鳍剑鱼+强链环×2+XY链+双线风筝+WXYZ×2；6.8 / 9.2）。
- 验收：唯一解 10/10、23–25 给定、K=23–31（全标+双值+自动1 后）、与 Nx25–Nx75 题面/解均不重复、`seRate` 与 `hard4-bank.se` / `SE_RATINGS` 精确一致、逻辑 replay 终盘一致/不删真解数字、`verify-hard4` PASS；2 题自动1 零落子（Nx77 K=24、Nx80 K=23）、1 题 K=25（Nx83）。
- 守卫：`test/puzzles-extra.test.mjs`（30 题/第四弹/10 hook 互异/体验由易到难/两题零落子冷开局/无答案路径泄露）；`test/se-rating.test.mjs`（60 题；Nx76–Nx85 SE/体验）；`tool-loop-check` picker（60 卡、Nx85 载入 24 给定、硬核筛 40 张、第四弹 SE/体验分与 Nx76–Nx85 卡片）。

## 硬核第三弹（2026-12-29，Nx66–Nx75）

- 来源：`puzzles/hard3-bank.json`；`web/src/puzzles-extra.js` 由 `web/scripts/gen-puzzles-extra.mjs` 读 hard2+hard3+hard4 生成（现 30 题；第三弹上线时为 hard2+hard3 20 题；只含题面/元信息，无答案/路径/统计）。
- 数量：第三弹上线时网页 50 题 = 原 30 题 + 第二弹 10 题 + 第三弹 10 题、硬核 30 道（Nx46–Nx75）；第四弹后网页 **60 题** / 硬核 **40 道**（Nx46–Nx85）；SE 参考分范围 4.5–9.9。
- 构成：7 道有趣逻辑硬核（Nx66 带鳍剑鱼 5.4 / Nx67 WXYZ翼 5.4 / Nx68 BUG+1 5.6 / Nx69 X链 6.0 / Nx70 第二类唯一矩形 6.6 / Nx71 摩天楼 6.7 / Nx72 强链环 6.8）+ 3 道 7+ 示例（Nx73/Nx74 = 8.5 强制链、Nx75 = 9.9 回溯 1 强制链+2 分支；后台 `path` 对 7+ 是卡死前逻辑前缀，完整 SE 序列在 `stats.seTechniques`）。7+ 含义：我们的 SE 参考分里 7+ = 强制链 8.5 / 回溯 9.6–11.9；不是「某个漂亮技巧」而是逻辑用尽后的分岔搜索。
- 验收：唯一解 10/10、24/25 给定、K=25–31（全标+双值+自动1 后）、与 Nx25–Nx65 无重复、`seRate` 与候选 `se` 精确相等、逻辑 replay 终盘一致/不删真解数字；各题主看点/全技巧见硬核第三弹看点（下方）与 `hard3-bank.json`。
- 守卫：`test/puzzles-extra.test.mjs`（现 30 题/第三弹/第四弹/SE/7+ 示例/无答案路径泄露）；`tool-loop-check` picker（现 60 卡、Nx85 载入 24 给定、硬核筛 40 张、SE 5.4/6.8/8.5/8.5/9.9 + 第四弹 Nx76–Nx85）。

**硬核第三弹 10 题看点（后台视角，勿提前剧透）**：Nx66 带鳍剑鱼主看点（另 UR2、WXYZ翼×3、XYZ翼、带鳍X翼、双线风筝、W翼）；Nx67 WXYZ翼领衔 8 类；Nx68 BUG+1 收尾（Y翼×2、双线风筝、W翼、WXYZ翼×2、X翼）；Nx69 X链压轴（双线风筝×2、带鳍X翼、X翼、Y翼、W翼、WXYZ翼×2）；Nx70 第二类唯一矩形 + 带鳍剑鱼 + XY链×2；Nx71 摩天楼 + 强链环×2 + XY链×2；Nx72 强链环领衔 9 类 12 步；Nx73 单次强制链（前缀 13 步逻辑）；Nx74 单次强制链（前缀 12 步）；Nx75 回溯（前缀 7 步 + 1 强制链 + 2 分支）。

## 硬核第二弹（2026-12-27，Nx56–Nx65）

- 来源：`puzzles/hard2-bank.json`；`web/src/puzzles-extra.js` 由 `web/scripts/gen-puzzles-extra.mjs` 生成（只含题面/元信息）。
- 数量：第二弹上线时网页 40 题 = 原 30 题（`puzzles.js`）+ 第二弹 10 题；硬核 20 道（Nx46–Nx65）；后第三/四/五弹增至网页 70 题 / 硬核 50 道（Nx46–Nx95）。
- 验收：唯一解、24 给定、默认「全标+双值+自动1」后 K=25–31（自动1 填 1–7 格、留 50–56 格）、8–12 步硬技巧、6–9 类、0 步基础染色、1–3 条 XY链、无强制链/试数；10 个主看家技巧互不相同。另统计「单格一填 + 自动1 一路推完」的一招格数（本批 3–20、平均 10.0；第一弹 5–31、平均 13.1；均未做到 0）。
- 守卫：`test/puzzles-extra.test.mjs`（结构与 `hard2-bank` 同步、无答案/路径/一招格泄露、给定合法、唯一解、K/硬步/类数/一招格统计）；`tool-loop-check` picker 断言 40 卡 + Nx56 载入 24 给定；`web npm test` 与部署 CI 全量 `check:tools` 验证。

## 逻辑工具简化聚合（/test/ 测试页，2026-12-28 上午（续十二）；**续十八：`/test/` 已退役，18 工具已并入 `/v2/` 正式页同款预览页**）

用户 01:34 UTC「测试页面里的那几个逻辑工具，那个那组，应该推到正式网页吧？我直接正式网页测了」→ 01:41「起重机、摩天轮这些，其实都可以简化成一个按钮…其实也是链，对不对？然后那个数对，你就叫数对，几数对啊，什么显性隐性啊，都工具判断」→ 01:44「你简化一下工具哈，聚合一下，但是也设计一下，还是在测试网页给我搞吧。这个正式网页感觉先别上了，因为感觉这个设计的平衡很难把握哈」→ 01:45「整体交互是统一的…应该现在工具都是选候选数的，对吧？」（确认：统一候选多选、未选＝整盘）。

**范围**：正式网页（主站）不改；只改 `/test/` 测试页 + 新增纯函数聚合层 `dsh/plugins/sudoku-board/lib/logic-tools.mjs`（将来若要推主站可复用）。交互保持统一：**始终选候选数**（点候选框选中/取消，不是选格）；未选＝整盘查找；Escape/清空选择；命中自动应用（ghost + 模式格 + 命中说明）。

- **9 组 18 工具（12 单技巧 + 6 聚合，覆盖全部 32 个已实现技巧）**：`单数` 排除法/唯一余数；`数对` **数对 / 三数对 / 四数对**（各跑显性+隐性，工具自动判断；都命中都应用）；`区块` 区块排除法；`鱼` X翼（二阶鱼）/ 三剑鱼 / 水母（四阶鱼）；`带鳍鱼` **带鳍鱼**（带鳍 X翼/三剑鱼/水母自动判断）；`翼` XY-Wing / XYZ-Wing / W-Wing；`链` **单数链**（X链 + 摩天楼 + 双线风筝 + 起重机合一，自动判断）/ XY链；`染色` 简单着色；`唯一性` **唯一矩形**（各类型自动判断）/ BUG+1。
- **聚合语义**（`runLogicTool`）：同一 state + selection 依次跑组内全部检测器；命中多个 → 删数/填数去重并集；保留每个命中技巧（`matchedNames`/`matchedIds`/`techniqueMatches`），结果/记录/复制报告写清实际命中（`单数链 → X链、摩天楼`、`数对 → 显性数对、隐性数对`）；selection-authoritative：所选不构成模式时 `elsewhere` 汇总各检测器在别处的模式/删数（不改盘面）；`inert`（成立但无可删可填）；整盘查找同旧。
- **界面重设计**：9 组分组行（组名+小提示在左，按钮在右）；按钮两行 = 主名 + 小字副标题（英文名/组成/自动判断）；聚合按钮带「聚合」小标签；结果面板 = 命中 badge + 工具名 + `→` 命中技巧 chips + 删/填 chips + 可滚动「命中说明 N 条」（单技巧显示英文名）；窄屏 390 组标题横排、按钮 44px；深色适配。
- **测试**：新增 `web/test/logic-tools.test.mjs`（9 组 18 工具 / 32 技巧覆盖 / 单数链·数对·带鳍鱼·唯一矩形聚合 / selection/inert/elsewhere / 各盘面校验；已加入 `web npm test`）；`testdev` 18→**30 checks**（9 组 18 工具/6 聚合；Nx36 三剑鱼；Nx25 单数链→X链、摩天楼删 r1c3:9/r4c1:9；Nx34 数对→显性+隐性 11 删；三数对；带鳍鱼；单数链未在所选；排除法整盘填 5 格 + 撤销）；`web npm test`（含 logic-tools）全过；全量 `check:tools` **26/26 loops，485 checks，0 failed**；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）；plugin `npm test` 12 套件。
- **Before / After 证据**（`artifacts/logic-tools-dev/`）：`logic-tools-dev-before-after.png`（Before＝线上 `8ae472f1` 旧 32 按钮/10 组；After＝本次构建；A 初始工具模块、B 三剑鱼结果、C X链→单数链、D 显性数对→数对、E 手机 390 真触摸、F 深色）；`before/`、`after/` 各 8–9 张 + `results.json`；`probe-r12-test-page.mjs`（真实鼠标 + 真触摸；`--mode old|new`）。
- **线上验证**：（2026-12-28 上午（续十二），PR #41 合并 `0d65f90f` → deploy run `52209294939` 成功 → gh-pages `bb79981a5739`；线上 `meta sb-version` / `version.json` = `0d65f90f1946`）：① 线上 `tool-loop-check --only testdev,candhl`：`testdev` **30/30**、`candhl` **21/21**；② 线上 `probe-r12-test-page.mjs`（`artifacts/logic-tools-dev/live-after/`，真实鼠标 + 手机真触摸）：18 工具 / 9 组 / 6 聚合；三剑鱼 `命中：三剑鱼，删 r9c4:4`；单数链 `命中：单数链 → X链、摩天楼，删 r1c3:9、r4c1:9`（chips ['X链', '摩天楼']）；数对 `整盘查找命中（未选候选框）：数对 → 显性数对、隐性数对，删 r2c2:9、r2c7:1、r2c7:9、r2c9:1、r…`（11 删）；手机 390 真触摸 XY-Wing 删 r3c2:8/r3c3:8（scrollW=390）；深色单数链；③ 对比图 `logic-tools-dev-before-after.png`（Before 线上 `8ae472f1` / After 本次）；线上日志 `artifacts/tool-loop/live-v41-testdev-candhl-*.json|log`。

## 高亮候选被自动清理后蓝底退场（续十二 补，2026-12-28 上午 01:56 UTC 用户反馈）

用户「昨天改动的一个地方还需要微调一下…高亮的数字是 4，然后我选了一个候选数框，把 4 给去掉了之后呢，这个框还是被选中的状态。但是这框的背景呢，是淡蓝色没掉」。

- **复现**（线上 `8ae472f1`，Nx25，真实鼠标；`artifacts/hl-auto1-drop/`）：候选 → 全标 → 点已填 4（r1c4）高亮 4 → 选 r2c1（候选 4 6 7）→ 点「自动1」：自动填 r2c8=4 并自动清 r2c1 的候选 4 → 旧版 r2c1 **仍选中、选区蓝底没退**（`[data-sb-selection]` 仍在、`sel=['r2c1']`）；高亮 4 已不在 r2c1，故只剩选区蓝底——与用户描述一致。
- **根因**：续十「删高亮数字 → 蓝底退场」只在 `runAction` 的显式候选删除（`candidate` / `clearCandidates`）里生效；**自动1 填入、填数自动清 peer 候选、全标候选、撤销/回看** 这些侧效应改了候选却没走该规则。
- **改**（`dsh/plugins/sudoku-board/src/87-board-card.js` → 重建 `client.js`）：新增 `syncSelectionAfterEditorChange(next, prev)`，在**所有 editor 变更出口**调用——`commitHistory`（候选/填数/清空/全标/自动1 合并节点/链/候选色/双色/ALS/自动1 非合并节点…）、自动1 合并节点直写、`applyHistoryState`（撤销/回看/前进）：高亮数字 1–9 时，若某选中格「改动前含高亮数字候选、改动后不再含、且**未变成已填格**（填数 / 自动1 填入的格保持选中）」→ 从选区移除（锚点落到最后一个剩余格；多选按钮状态保留）；仍含高亮数字、改动前就没有、高亮关闭时保持选区；显式删候选/多选批删/只删/清空走同一规则（旧 `runAction` 特判已删）。
- **结果**：自动1 后 r2c1 候选 4 被清 → `sel=[]`、无选区蓝底/蓝框、r2c8=4、自动1 仍 ON；撤销后候选 4 回来、选区保持空、r2c1 因含高亮 4 得浅蓝高亮底（普通未选高亮格）。
- **测试**：`candhl` 17→**21 checks**（新增：高亮 4 选 r2c1 → 自动1 填 r2c8=4/清 r2c1 的 4 → 选区 `[]`、无蓝底/蓝框、无高亮底、自动1 仍 ON；撤销候选 4 回来、选区仍空、高亮浅蓝底恢复；原 17 项显式删/多选/清空/只删/高亮关闭保留全过）；`a1hl` 8、`auto1` 11、`candidate` 20、`multi` 10、`timeline` 10、`qa` 19 全过；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）；plugin `npm test` 12 套件；`web npm test` 全过。
- **Before / After 证据**（`artifacts/hl-auto1-drop/`）：`hl-auto1-drop-before-after.png`（Before＝线上 `8ae472f1`；After＝本次构建；A 自动1 前、B 自动1 后、C 撤销 + 状态表）；`before/`、`after/` 各 3 张 + `results.json`；`probe-r12-hlauto1.mjs`（真实鼠标）。
- **线上验证**：（同一 PR #41 / 同一线上构建 `0d65f90f1946`）：线上 `probe-r12-hlauto1.mjs`（`artifacts/hl-auto1-drop/live-after/`，真实鼠标）：自动1 后 `sel=[]`、r2c1 无选区蓝底（`selFills=[]`）、r2c1 候选 `['r2c1:6', 'r2c1:7']`、r2c8=`4`、自动1 `true`（Before 线上 `8ae472f1`：`sel=['r2c1']`、选区蓝底 `rgba(11,79,189,.24)` 仍在）；撤销自动1 后候选 `['r2c1:4', 'r2c1:6', 'r2c1:7']` 回来、选区仍空 `[]`、r2c1 高亮底 `[{'kind': 'candidate', 'fill': 'rgba(11,79,189,.14)'}]`；线上 `--only candhl` 21/21；对比图 `hl-auto1-drop-before-after.png`。

## Mac Command+左键 一次性多选判定修复（续十三，2026-12-28 下午 13:12–13:13 UTC 用户反馈）

用户 13:12–13:13 UTC：「mac」→「mac 的 command + 鼠标左键，触发一次性多选，但是经常会选不上，这个判定bug还没修好吗？为什么闭环测试测不出来」。

- **复现**（Before = 线上 `dae6a93a`；Nx25 全标；真实鼠标 CDP；`artifacts/cmdclick-mac/`）：Mac 上 Cmd 经常比鼠标左键早几毫秒松开——`probe-cmdclick.mjs` 用 press metaKey=4 → release metaKey=0 复现：**A** 高亮 4 + 选中已填 4（r1c4）→ Cmd+click 已填 8（r2c3，提前松 Cmd）：旧版高亮跳 8、选区只剩 `[r2c3]`；**B** 连续 Cmd+click r2c1→r2c2→r2c8（每次提前松）：旧版只剩 `[r2c8]`；**C** 选中 r1c1 → 再 Cmd+click r1c1（提前松）取消：旧版仍 `[r1c1]`；**D** 跨格按 r1c1/松 r1c2 → 紧跟普通点 r1c3：旧版仍 `[r1c1]`（普通点被吞）。
- **根因**：修饰键判定读 `pointerup` 的 `metaKey/ctrlKey/shiftKey`（「点选优先」为 macOS Ctrl+click 的 contextmenu 改成 pointerup 合成）；Cmd 早于左键松开 → `pointerup.metaKey=false` → 被判成普通点击：选区被替换 / 点已填格切高亮并清选区 / 取消选中失效；跨格按/松时尾随 click 不落在格子上，`suppressCellClickRef` 480ms 保护残留，吞掉紧跟普通点击。
- **改**（`87-board-card.js` → 重建 `client.js`）：① `pointerdown` 记下修饰键意图 `modsDown`，pointerup 合成修饰点击用 `modsDown || pointerup`（按下时按着 Cmd/Ctrl/Shift 即算；按下后才按 Cmd 的仍由原生 click 的 pureModifier 兜底）；② 普通鼠标按下时 `clearTrailingClickSuppress()` 清掉残留保护（保护只吞自己那次 pointerup 的 click）；③ 显式删/多选/高亮/Shift 矩形语义不变。
- **为什么旧闭环测不出来**：`multi`/`hlsw` 等旧用例只发 **Ctrl（CDP modifiers=2）**——macOS 上 Ctrl+click 走 contextmenu、没有原生 click；且 `mousePressed`/`mouseReleased` 用同一修饰键。从未测过真实 Mac **Cmd（Meta=4）** 与「按下时按着 Cmd、松开前先放 Cmd」的时序。新增 `cmdclick`（真实 Meta=4 + press/release 修饰键错开 + 跨格 + 紧跟普通点击）：**旧版线上 5/12 红**（`old-live-cmdclick-loop-red.log`）→ **新版 12/12 绿**（`new-local-cmdclick-loop-green.log`）→ 线上部署后 `--only cmdclick` 12/12。
- **Before / After**：`cmdclick-mac-before-after.png`（A–D 4 行×2 列 + 状态表 + 根因/修复/闭环说明）；`before/`、`after/`（各 5 张 + `results.json` + `probe.log`）、`live-after/`；`probe-cmdclick.mjs`。
- **线上验证**：（2026-12-28 下午，PR #42 合并 `81c52fac61f1` → deploy run `52233115525` 成功 → 线上 `version.json` = `81c52fac61f1`）：线上 `--only cmdclick` **12/12 通过**（旧版线上同用例 5/12 红）；线上 `probe-cmdclick.mjs`（`artifacts/cmdclick-mac/live-after/`）A `sel=[r1c4,r2c3]`/`hl=['4']`、B `sel=[r2c1,r2c2,r2c8]`、C `sel=[]`、D `sel=[r1c3]`，与本地一致；日志 `artifacts/cmdclick-mac/live-cmdclick-loop-green.log`

## 双色空白处点击恢复选中 + 快捷键 QWER/ASDF + 去掉盘面 hover 提示（续十四，2026-12-28 下午 13:29–13:43 UTC 用户反馈）

用户 13:29–13:43 UTC：「“双色”的工具下，点击非候选数区域，是否能正常触发高亮和selected呢？现在好像不能触发」「工具快捷键设计成 QWER 和 ASDF 因为它们在键盘相同区域，方便按」「鼠标在格子上，hover内容没啥意义，还挡住了盘面，请去掉hover内容」。

- **复现**（Before = 线上 `81c52fac61f1`；Nx25 全标；真实鼠标 CDP；`artifacts/r14-ux/`）：**A** 双色下高亮 4 + 选已填 4（r1c4）→ 点空格 r2c1 左上角（非候选数）→ 旧版选区仍 `[r1c4]`（空格没选中，只提示「请点候选数字…」），高亮 4；**A2** 高亮 8 + 选 r2c3 时点空格 r2c1 → 同样无反应；**B** 页签角标/提示旧为 `Q W E H L K T A`（经典）/ `Q W E R H L K T` + ALS A（混沌）；**C** 盘面 SVG 带 `<title>经典 9×9 · 宗师练习 ③</title>`，鼠标在任意格子上弹原生 tooltip 挡盘面。
- **改**（`87-board-card.js` / `10-theme.js` / `75-render-ui.js` / `70-render-board.js` → 重建 `client.js` + web）：① 双色：`selectCell` 的「点空取消高亮」分支只保留链/候选色，双色点空走正常选区 → **空格被选中、高亮保持 sticky 不取消**；点已填格仍切高亮+选中；点棋盘空白边距仍保持（不取消高亮、不清选区，延续续六）；不再提示「请点候选数字」。② 快捷键：**经典 Q 填数 · W 候选 · E 着色 · R 高亮 · A 链 · S 候选色 · D 双色 · F ALS**；混沌 `边界` = **T**（经典忽略 T）；旧 H/L/K/T 不再切工具；页签顺序/显示不变，角标/`aria-keyshortcuts`/提示行/帮助弹窗/测试同步。③ hover：盘面 SVG 去掉 `<title>` 子节点（保留 `role="img"` + `aria-label`，读屏名称不变），鼠标在格子上不再弹提示。
- **测试/闭环**：新增 `toolkeys`（**7 checks**：经典 8 工具角标 `Q/W/E/R/A/S/D/F` + aria 一致 + 提示行「快捷键 Q/W/E/R/A/S/D/F 切工具」+ 按键逐一切换 + 旧 H/L/K/T 失效 + A=链/F=ALS + 不编辑盘面）；`hlsw` 114→**115**（+ 盘面 SVG 无 `<title>`、`aria-label` 保留；双色空白断言更新：空格 → 选中该格、高亮仍 4；已填格/边距语义不变）；`qa` 19；`ui-check` MaEw/经典键盘矩阵（`Q/E/T/R/A/S/D/W` + overlay `Q/E/T/R/W` + 提示/角标）同步；`test/run.mjs`、`classic.test.mjs`、`assume.test.mjs` 角标/提示/映射断言同步。**全量 `check:tools`：`30/30 loops，516 checks，0 failed`**。
- **证据**：`artifacts/r14-ux/r14-ux-before-after.png`（A/A2 双色、B 快捷键对照表 + 实测按键、C hover 探针；Before 线上 `81c52fac61f1` / After 本次 / live-after；`before/`、`after/` 各 8 张 + `results.json` + `probe.log`；`probe-r14.mjs`）。**hover 说明**：原生 tooltip 属浏览器 UI，headless 截图不含；Before/After 以 DOM 探针为证（`svg > title` 1→0、`aria-label` 保留同名）。
- **线上验证**：随 PR #43 合并 `8396a0a6` 于 2026-12-28 14:23 上线（deploy `52238095106`）；live-after 探针 `artifacts/r14-ux/live-after/`（双色 A/A2/空白、快捷键角标与按键、hover `svg>title=0` 且 aria 保留、无 console 错误 7 图 + `results.json`）；R16 线上复测 `--only toolkeys,hlsw,cmdclick` 全绿（`artifacts/tool-loop/live-r16-loops.json`：toolkeys 7、hlsw 115、cmdclick 12；R16 线上 live-after 探针 `artifacts/r14-ux/live-after-r16/`），R14 行为在 R15/R16 线上一致。

## 竖着的链不再穿过数字：链遮挡绕弧补完（续十五，2026-12-28 下午 13:53–13:57 UTC 用户反馈）

用户 13:53「竖着的链没有弧度，会穿过数字，有歧义」+ 13:57「把整个对话上下文都扫一遍，我感觉你是前面后面没连起来，需求都漏这漏那的」。重扫全线程：这是 12-27 09:42「链等图案工具视觉可读、不遮数字 + 规范/lint」那条要求里链遮挡绕弧的尾巴——当时只做到「能绕就绕，绕不开退回直线」；后续实现了垂直弦的对称弧（D=4..130），但竖链（同列跨格）穿过中间候选时，垂直方向全是同列/邻列候选，对称弧全部撞障碍 → 退回直线穿数字。

- **复现/统计**（Nx25 全标；`artifacts/link-vertical/`）：同列同数字 450 对 → 403 对直线撞候选；**221 对旧路由无干净弧 → 穿数字**。典型：`r1c2:2→r3c2:2` 直线 `M103 20.33L103 144.33` 到 `r2c2:2` 距离 **0**；`r1c2:6→r4c2:6` 直线到 6 个候选距离 0。旧版只有「垂直弦对称弧」：竖链按垂直方向上下/左右全是同列候选，D=4..130 全撞 → 返回 null → 直线。
- **改**（`70-render-board.js`）：`linkFindArc` ① **斜向弧**：`ctrl = mid + normal·(2D·side) + tangent·(2·T)`，`T=±24..168`（弧峰偏离中点 → 可穿候选间空隙/绕簇）；② **4 档安全距离**（`LINK_TIER_CLEAR`：全量 `half+3.2` → 框外 `+1.4` → 框外 `+0.45` → 框边 `max(8.2, half)`，均不进入候选数字/方框）；③ 评分 `bulge + 22*tier + 2*(T?1:0)`（浅弧优先）；逐档先对称弧再斜向弧，全无解才退回原路径。端点/`data-sb-link-shape`/`data-sb-link-avoid` 不变。
- **结果**（同一组 3 条竖链）：`r1c2:2→r3c2:2` → 小弧 `Q123 82.33` 从 r2c2「2」与「3」之间绕过（最近候选中心 10，方框半宽 8 → 框外 2px）；`r1c2:6→r4c2:6` → 大弧 `Q191.67 14` 右侧绕开（最近 ≥12）；`r2c2:4→r4c2:4` → 小弧 `Q102.33 165`（最近 10）。三条全部 `arc`+`avoid=true`。
- **闭环**：新增 `linkarc` **4 checks**：3 条同列竖链全部 `arc/avoid/Q`；路径到全部非端点候选中心最近距离 ≥8；`r1c2:2→r3c2:2` 到 `r2c2:2` ≥9.5；DOM/export 3 条 + 时间轴 全标+3 链节点 + stateId 不变。**旧版线上 `--only linkarc` → 4 checks 3 failed**（`old-live-linkarc-red.log`）→ 新版 4/4 绿；`classic.test.mjs` 增 `MfVert`（竖链绕弧、`Q`、到 r2c1:2 > 9.8）。全量 `check:tools` **30/30 loops，516 checks，0 failed**。
- **审计对齐（13:57 全线程重扫）**：① 竖链穿数字 = 09:42 链遮挡重绘的「绕不开退回直线」尾巴，非新需求，已补完；② 默认 `ui-check` 套件 14 条过期断言（续四取消长按多选 → `edit`/`sidebar` 仍测长按拖选；续九着色底候选字主字色 → `glyphs`/`dark` 仍期望旧灰/旧深色；续十二重做保留草稿 → `edit` 仍期望 `draftKept=false`）→ 本轮未新增失败（键盘/提示/角标断言全过），另案对齐；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）；③ 双色两次要求合并：18:21「点空不取消高亮」+ 13:29「点非候选数区要触发高亮+选中」→ 空格的空白处=选中该格、高亮保持；已填格=切高亮+选中；棋盘边距保持。
- **证据**：`artifacts/link-vertical/link-vertical-before-after.png`（A 放大 2× 对比、B 全盘对比 + 状态表；Before 线上 `81c52fac61f1` / After 本次 / live-after）；`before.png`、`after.png`、`lb-zoom.png`、`la-zoom.png`、`before-results.json`、`after-results.json`、`probe-linkvert2.mjs`、`old-live-linkarc-red.log`、`new-local-linkarc-green.log`。
- **线上验证**：PR #43 合并 `8396a0a6`，deploy run `52238095106` 成功，2026-12-28 14:23 上线（`version.json`=`8396a0a6`）。live-after：`artifacts/link-vertical/live-after/`（R15 竖链绕弧 `linkvert-r15-live.png/.json`）、`artifacts/r14-ux/live-after/`（双色/快捷键/hover 探针 7 图）、`artifacts/r16-arcs/live-after-r15/`（R15 线上横链仍直线、V3 大弧 34；链撤销误撤候选 `chainundo-before.log`；R16 断言在 R15 线上 2 红 `linkarc-r16-tests-on-r15-red.json`）。R15 上线约 20 分钟后因用户 14:17–14:27 新反馈进入 R16（链弧度自适应 + 链撤销只撤链 + 更新日志），R16 线上验证见续十六段（`artifacts/r16-arcs/` 与 `artifacts/tool-loop/live-r16-loops.json`）。

## 链弧度自适应（横竖都轻弧、竖链别太弯）+ 链撤销只撤链 + 更新日志页（续十六，2026-12-28 下午 14:17–14:27 UTC 用户反馈）

用户 14:17「竖向的链太弯曲了，稍微弯曲一点，优化一些自适应算法吧」+ 14:20「“链”的撤销，现在不是撤销上一个链，这个超出预期了」+ 14:22「横着的链怎么又没有弧度了呢？横着和竖着的链都要有一点弧度」+ 14:27「加一个链接吧，链接到changelog，我想知道每次更新更新了哪些东西，是不是我需要的，有没有漏掉东西」。

- **链形状（`70-render-board.js`）**：**所有链都带轻弧**、不再有直线 `L`。
  - 同格 / 短跨格（<48px）：沿用向外小弧（bulge 16..24），基准弧受阻则自适应。
  - 跨格 / 分组链：默认 `bow = clamp(6..10, len*0.055)`（62→6、124→6.8、186→10）；按 `linkSideOrder`（更空一侧）先试默认弧，碰候选换另一侧；两侧都碰 → `linkFindArc` 自适应（斜向弧 + 4 档安全距离 `half+3.2 / +1.4 / +0.45 / max(8.2,half)`，全程不进候选数字/方框）。评分 `bulge + 5*tier + 2*(T?1:0)`（**弧高优先、最小弯曲**；续十五是 `bulge + 22*tier` 会选大弧）→ `r1c2:6→r4c2:6` 34→18、`r1c1:9→r4c1:9` 32→18、`r2c2:4→r4c2:4` 10；三条竖链到不相关候选中心 ≥9.1、不穿数字。`avoid` 仅当默认弧不可用、走了自适应路由时标 `data-sb-link-avoid="true"`；干净默认弧只有 `shape="arc"`（无 avoid）。
  - 极端兜底：默认弧 + 自适应全无解且直弦干净 → 退回直线；直弦被挡才保留默认弧（可能贴候选），并在 `docs/annotation-visual-spec.md` §12 记为已知限制。
- **链撤销（`87-board-card.js` `handleLinkUndo`）**：链工具「撤销」（选项 6）只回退「链」。最后一步是链编辑（`链 …` / `清除全部链`）→ 仍走统一撤销（记 `撤销：…`）；若链后夹了候选/填数等非链编辑 → 只把 `links` 恢复到最近一次链操作之前（保留后续编辑；失效旧链端点按 `pruneEditorAnnotations` 剪掉），记 `撤销链：<链路标签>` 节点（普通 edit 节点）；无链可撤时提示「没有可撤销的链操作」且不误撤别的操作；信息行撤销/Z 仍可回退 `撤销链` 节点。
- **更新日志页（`web/changelog.html`）**：顶栏「更新日志」按钮（`data-web-changelog-link`，`≤599px` 隐藏以保 320 顶栏 4 键规则）+ 盘面下方提示链接（`data-web-changelog-hint`，全宽度可见）+ 说明弹窗链接（`data-web-changelog-help`）；`build.mjs` 复制 `changelog.html` 到 dist；页内脚本读 `version.json` 显示线上版本；360px 无横向溢出。内容：按时间倒序的每次更新（用户原话/改了什么/验证/上线版本/PR）+ 底部「已知未做/另案」（默认 ui-check 14 条过期断言、链端点帽/同格短链可见比例 OCC-02/03、极密格竖链兜底、混沌自动1 仅裸单、LAY/MOB、网页/侧栏各自保存）。
- **测试**：`linkarc` 4→**7 checks**（横链干净弦 `arc`+无 avoid+弧高 6.8；横链被 r1c2:1 挡住 → adapt 12；竖链 3 条 + 弧高 V3 18≤22/V2,V5 10≤12）；新增 `chainundo` **4 checks**（旧版线上链撤销误撤 `候选 +8 r1c1` → 新版 `撤销链：…` 保留候选 + 无链可撤不误撤 + Z 回退）；`classic.test.mjs` 跨格/分组链断言改弧（`MfVert`/`MfAvoid` 保持）；`ui-check` 跨格/分组链 shape 改 `arc`（`--classic` 83/83）；全量 `check:tools` **30/30 loops，516 checks，0 failed**。
- **证据**：`artifacts/r16-arcs/arcs-changelog-before-after.png`（A 横链 Before 直线→After 轻弧；B 竖链 Before R15 大弧 34/32→After 18/18（同一组 4 链）；C 链撤销 Before 误撤候选→After `撤销链：…` 保留候选（时间轴对比）；D 更新日志：顶栏按钮/说明弹窗/日志页/360 布局）；`probe-horiz.mjs`、`probe-linkvert3.mjs`、`probe-chainundo4.mjs`、`probe-changelog.mjs`、`horiz-live-r15.json`/`horiz-r16.json`、`linkvert-r15-live.*`/`linkvert-r16-slim.*`、`chainundo-before.log`/`chainundo-after.log`、`changelog-shots/`。
- **线上验证**：PR #44 合并 `9a0ca0dc90b7`；deploy run `52242319943` 成功；线上 `version.json`=`9a0ca0dc90b7`（2026-12-28 约 14:56 上线）。线上 `--only linkarc,chainundo,hlsw,toolkeys,cmdclick`：**145 checks，0 failed**（`artifacts/tool-loop/live-r16-loops.json`：linkarc 7、chainundo 4、hlsw 115、toolkeys 7、cmdclick 12，见 `live-r16-loops.log`）。live-after：`artifacts/r16-arcs/live-after/`——横链线上 `arc` 轻弧 6.8px（无 avoid；被 r1c2:1 挡 → `arc`+avoid 12px）；竖链 V3 `r1c2:6→r4c2:6` 弧高 18.0（R15 线上 34）、Vc1 `r1c1:9→r4c1:9` 18.0（R15 32）、V2/V5 10.0/10.0，仍不穿数字；链撤销线上 `撤销链：链 弱 r1c2:6 — r4c2:6`、候选 +8 保留（`chainundo-live-after.log`：3.chainUndo1 {"links":["r1c2:2-r3c2:2"],"blocks":["链 弱 r1c2:6 — r4c2:6","候选 +8 r1c1","撤销链：链 弱 r1c2:6 — r4c2:6"],"feedback":"已撤销链：链 弱 r1c2:6 — r4c2:6（保…）；更新日志页线上 `items=17 gaps=6`、顶栏「更新日志」可见、360 无溢出、版本显示 `9a0ca0dc`（`changelog-shots/`、`changelog-live.log`）。对照：R15 线上用 R16 `linkarc` 断言 2 项红（横链 line、V3=34>22 → `artifacts/r16-arcs/live-after-r15/linkarc-r16-tests-on-r15-red.json`），R16 线上全绿。 随后 docs/证据回填提交再触发一次 deploy：线上版本号变为该 docs 提交 sha（代码与 `9a0ca0dc90b7` 相同），并顺带修复 changelog 目录里 `#r14` 锚点（R16 提交里漏了该 id）；其后文档格式修正提交再措辞一次（线上 `version.json` 取最近一次 main 提交；R16 代码同 `9a0ca0dc90b7`；`changelog.html` 的 `#r14` 锚点已在该回填补上）。

## 导入记录（自动识别格式）+ 异数链 AIC / 强链环选对就删 + 识别信息进历史 + 更新说明面板 + 选区→命中→删数测试矩阵（续二十七，2026-12-29 10:41–11:14 用户反馈）

**用户**：10:41「网站的导出记录能不能导入当前网站呢？」；10:44「自动判断导入的数据是什么格式的」；10:57 Nx57 `0600be06`「好多都是识别出来了，但是没有正确触发删数，完善一下测试框架吧」；11:11/11:13「我希望识别的简化信息也在历史记录里」「r3c2n5 和 r3c6n2 的异数链，好像错误识别成 X 环了，还没有正确触发删数」；11:14「“更新”按钮触发的刷新，能不能弹出一个通知面板，说明更新了哪些东西。我想知道究竟实现了什么需求，还有哪些需求没有实现」。

### 导入（`web/src/record-import.js` + `web/src/app.js`）
- 一个入口自动识别 5 类：题面（sudoku.coach / 81 位 / 9 行网格→原逻辑）、**导出记录 `.json`**（`web-export@1`；有 `timelineStates` 时连时间轴恢复）、**导出记录 `.md`**（`web-record@1`，只恢复当前盘面）、**导出状态 `.json/.md`**（`web-state@1`/DSH `snapshot@1`）、「复制给助手」整段文字；弹窗加「选择 .json / .md 文件」；页面空白处粘贴记录/状态也自动识别。
- 导出记录默认勾选「附带每步完整状态」（`exportIncludeStates=true`）；取消勾选只还原当前盘面。导出状态/`.md` 回放不含每步状态 → 时间轴 `开始 → 导入记录（…）`。
- 回原题判定：`puzzle`/`puzzleInfo.id` 与 `givens` 完全匹配内置题 → 回到该题；否则建 DIY 自定义题。`fresh` 不自动补非给定值（网页版 fills 不设 fresh；否则 stateId 会变：`0600be06`→`0931393b`）；有 `timelineStates` 时只恢复 `current` 之前节点（灰未来节点不导入并提示数量）。
- **Before/After**：同一份导出记录 JSON（4 节点），Before 线上续二十六当题面解析 → 「已载入自定义题目 · 38 给定」DIY（38 值全变给定、候选/双色网/时间轴全丢）；After → 回到 Nx57（38/81 格、43 候选格、3 组双色网 68 色框、时间轴 4 节点：导入记录→逻辑工具：数链（强链环）→填 r2c1=8），刷新保持。`.md`、导出状态、文件选择、坏 JSON 报错、DIY 自定义题记录均有端到端断言。

### 逻辑工具：选对就删（`dsh/plugins/sudoku-board/lib/logic-tools.mjs`）
- 根因：旧版把「显式选区 + 双色网/注释格」合并后交给 `detectTechnique` 的 `preferMatches` 预筛（按覆盖格数挑最佳）——注释覆盖更广的 **inert** 实例（X环/成鱼/成对）会把真正有删数的 **active** 实例挤掉；随后 `strictInstanceOk`/家族覆盖又在残缺结果上过滤。
- 修复：仅在有显式选区时（注释-only 保留 R22 语义）：检测器不预筛；所有实例过 `strictInstanceOk`；**active 永远优先于 inert**；按显式所选格覆盖数取最佳（注释仅在显式选区没覆盖任何 active 时兜底）；技术级取最高覆盖并保留覆盖 ≥ max/2 的实例；inert 仅当覆盖显式所选格才报（只选已填格 r4c8 + 3 组双色网 → 数对/鱼/剩余/唯一解 **miss**，不再 inert；数链/翼仍从注释命中 active 强链环/W-Wing）；`x-cycle` 选中候选须全是环数字或环格内候选（跨数字不再误认）。
- **异数链（AIC）**：`chains` 家族对所选不同数字端点对 BFS 找强-弱-…-强交替链，删同时弱链接两端的候选；r3c2:5 + r3c6:2 → 链 `r3c2:5–r3c2:3–r3c1:3–r6c1:3–r5c3:3–r5c6:3–r5c6:2–r3c6:2` → 删 **r3c6:5**（Nx57 解 r3c6=2）；无删数的链不报；同数字端点不触发（仍走 X链/摩天楼/XY链）。**Before**（线上 R26）：r3c2:5+r3c6:2 → inert「X环」（数字 2 偶环 r3c5/r5c5/r5c6/r3c6）0 删数；**After**：hit「异数链」删 r3c6:5，候选 r3c6 → `2 9`，时间轴 `逻辑工具：数链（异数链） → 删 r3c6:5`。选强链环 8 格 + 3 组双色网：Before inert X环 0 删 → After hit「强链环」删 r1c3:5、r8c1:5。带鳍鱼漏 1 格（续二十六）纳入矩阵/端到端回归。

### 识别信息进历史记录（`dsh/plugins/sudoku-board/src/87-board-card.js` → `npm run build:client`）
- 命中节点简化：`逻辑工具：数链（X链+1） → 删 …`、`翼（Y翼）`、`唯一解（UR1）`（完整名单在详细卡/悬停）；`inert` 识别也记入时间轴/导出记录：`逻辑工具：数链（X环+1） · 成立但无可排除`（同态节点、盘面不变；撤销记 `撤销：…`；反馈注明「已记入时间轴」）。

### 更新说明面板（`web/src/update-notes.js` + `app.js` + `styles.css`）
- 点更新/立即刷新 → 新页面 mount 读到 `update-reloading` 标记 → 自动弹 `[data-web-update-notes-modal]`：这次实现了（6）+ 还没实现/已知限制（4）；可关、可去更新日志；确认条加「更新说明：这次更新了什么？」重开；手工刷新不弹。内容随发布手工维护（`web/src/update-notes.js`）。

### 测试框架
- `web/test/logic-selection-matrix.test.mjs`：6 张真实盘面（Nx57 bug1/bug2、R22 ring、Nx25/Nx34/Nx36）全部 active 技巧「选 pattern（+双色网）→ 家族工具必须 hit 且删数齐全」**59/59**；另钉住 bug2 r4c8+注释不 inert、强链环 8 格必须 hit、AIC r3c2:5+r3c6:2→r3c6:5、X链候选点选、带鳍鱼漏 1 格、R22 注释-only 环仍 inert、同数字端点不报异数链。
- `web/test/record-import.test.mjs`：格式识别/字段归一化/时间轴信息。
- `web/scripts/tool-loop-check.mjs` 新增 `logicsel`（26 项：导入用户盘→r4c8 不 inert→强链环/X链/XY链/W-Wing→AIC→inert 识别进历史→带鳍鱼；每步断言候选真删/时间轴/撤销）与 `recordimport`（14 项：记录 json/复制给助手/.md/状态 json/文件选择/坏 JSON/DIY 记录）；`update` 循环加面板 3 项。`web npm test`、`plugin npm test`、本地全量 tool-loop **36/36 loops，672 checks，0 failed**。
- Before/After 证据 `artifacts/r27-records-and-logic/`（Before=线上续二十六 `ffa15627598f`；After=本地续二十七 `c6636df0-dirty`/代码 `c6636df`；`r27-before-after-1.png` 导入+异数链、`r27-before-after-2.png` 强链环+历史+更新面板）。
- 限制：AIC 只按所选端点找最短链（不整盘枚举；强制链/3D美杜莎/WXYZ翼/UR3–6 未实现）；导入只支持经典 9×9；更新说明手工维护；真机未手测（headless 1280×900 + 单测）。**线上验证**：部署后回填 artifact README §6 / PR #55 comment。

## 带鳍鱼漏选 1 格也认：Nx57 带鳍三剑鱼「识别了却不删数」修复（续二十六，2026-12-29 10:46 UTC 用户反馈）

**用户**：10:46 贴 Nx57 状态 `3166aabc`（37 已填 / 44 候选 / 双值白框 74 / 双色网 2 组）：「带鳍剑鱼识别出来了，但是没有正确删数」。

**复现**：选区 8 格 `r4c6,r6c9,r7c3,r7c6,r7c7,r8c3,r8c6,r8c7` → 点「鱼」。盘面有 8 格带鳍三剑鱼（数字 9）`r4c2,r4c6,r7c3,r7c6,r7c7,r8c3,r8c6,r8c7`，两条有效实例：① 鳍 `r4c2`（宫 4）→ 删 `r5c3:9`；② 鳍 `r7c3,r8c3`（宫 7）→ 删 `r9c2:9`。用户选择 = 7 个鱼格（漏了 `r4c2`）+ `r6c9`。

- **Before**（线上 R25 `f419c74db849`）：结果卡显示「带鳍三剑鱼」但 `inert`「成立但无可排除（盘面不变）」；r9c2/r5c3 候选 `3 5 9` 未变；时间轴只有「开始」。
- **根因**：旧 `strictInstanceOk` 对 `fish` 要求 `patternCells` 全选（含鳍格）→ 两条有效实例因缺 `r4c2` 被滤掉；但双色网 20 格并入选区凑全了其它「成鱼但无可排除」带鳍三剑鱼实例（inert）→ 显示识别了却无删数。
- **修复**：`lib/logic-tools.mjs` `strictInstanceOk` 的 `family==='fish'`：带鳍鱼（`inst.fins` 非空 / `finned-fish-2/3/4`）允许 `patternCells` **漏选 ≤1 格**（漏点鳍格 / 鱼身 1 格也认；每个命中实例本身是盘面合法成立的鱼，删数仍严格来自引擎；漏 2 格仍不命中）；普通鱼（X翼/三剑鱼/水母）仍要求整条鱼全选；鱼家族 hint 补「带鳍鱼漏选 1 格、如漏点鳍格也认」。
- **After**（本地 `c7bf6250f3fe`）：「命中：带鳍三剑鱼，删 r9c2:9、r5c3:9；已记入时间轴，可撤销」；r9c2/r5c3 候选 → `3 5`；时间轴 `逻辑工具：鱼（带鳍三剑鱼） → 删 r9c2:9、r5c3:9`。
- **临时绕过（线上旧版）**：把鳍格 `r4c2` 也选上（凑齐 8 鱼格 `r4c2,r4c6,r7c3,r7c6,r7c7,r8c3,r8c6,r8c7`）再点「鱼」→ 旧版也会命中并删 `r9c2:9、r5c3:9`。
- **测试**：`web/test/fixtures/r26-nx57-finned.json`（= 用户导出盘面裁剪）；`logic-tools.test.mjs` 新增：用户 8 格 → hit 带鳍三剑鱼 `r5c3:9,r9c2:9`；全选 8 鱼格同样；只选 2 格 → miss 无删数；漏 2 格以上 → 不 hit 无删数。`web npm test` 全绿；本地全量 tool-loop 34 loops / 629 checks / 0 failed（`artifacts/tool-loop/r26-full.*`）；Before/After 见 `artifacts/r26-finned-fish/`（Before=线上 R25、After=本地 R26，同 `probe-r26-finned.mjs`）。**线上验证**：部署后回填 artifact README §6 / PR #54 comment。

## 逻辑新增「唯一解」工具（唯一矩形 1/2 类 + BUG+1）+ 逻辑键 3×3 + 极简命中「首名+N」（续二十五，2026-12-29 09:56 UTC 用户反馈）

**用户**：09:56「逻辑里加一个“唯一解”工具，把唯一矩形、bug+1等等情况放进来」。

**改**：
- **「唯一解」家族**（`lib/logic-tools.mjs`）：`LOGIC_FAMILY_TOOLS` 新增 `{ id:'unique', label:'唯一解', hint:'…唯一矩形的 4 角 / BUG+1 的那一格…', members:['unique-rectangle','bug-plus-one'] }`；`strictInstanceOk` 新增 `family==='unique'`：模式格须全在所选格内（UR 选 4 角；BUG+1 选 pivot 那 1 格；多选无关格无妨）；**UR 不查候选数字**（2 类 `digit` 是额外候选数字 x，选地板候选 1/2 不应被拒）；BUG+1 若选了候选须含目标数字（选错候选不命中）。结果卡/时间轴显示具体命中：`唯一矩形 1` / `唯一矩形 2` / `BUG+1`（标题 `唯一解 → 唯一矩形 1`）。范围：把**已实现**的唯一性技巧归入该键（UR 通用检测器自动 1/2 类 + BUG+1）；UR 3–6 等仍未实现，不在本轮。
- **逻辑键 3×3**（`web/styles.css` + `src/75-render-ui.js`）：7 键（数对/数链/翼；鱼/剩余/唯一解；ALS）+ 清空所选 + 极简命中标签 = 6 列网格每项占 2 列 → 3×3（桌面 46px / 手机 ≤959 42px）；清空所选与标签各约 1/3 行、同一行；桌面也从「2 列宽键 ×3 行 + 清空整行」统一为 3×3（与手机同款）。极简命中标签改「首个策略名 + N」：`命中：X链+1`、`命中：UR1`、`命中：Y翼`、`成立：强链环`、`未命中`、`先选候选/格`、`未运行 命中：—`；完整名单在 `title` / 详细卡；点标签仍平滑滚到 `[data-sb-logic-result]`。
- **测试**：`web/test/logic-tools.test.mjs` 家族 5→6（`数对·数链·翼·鱼·剩余·唯一解`）+ `unique` 单测（UR1 选 4 角 hit 删 r3c4:1/2、少一角 miss、选候选 1 hit；UR2 选地板候选 1 hit 删 r1c7:3；成员含 `bug-plus-one` + `unique-rectangle`；Nx36 全标 unique miss、label 正确）。`tool-loop-check.mjs`：`toolkeys`/`testdev`/`v1tools` 家族数组与键数 6→7（opt 7→8）；`v1tools` 30→**32**：桌面 3×3（9 项、同宽、46 高、不溢出、标签「命中：—」）；手机 3×3（7 键 + 清空所选 1/3 行 + 标签 1/3 行同一行、13px/650/42）；手机「唯一解」键可点（Nx25 全标选 r3c1:9+r6c3:9 → miss、label 唯一解、不改盘不写时间轴、选区保留）；手机数链命中 → 标签「命中：X链+1」首屏内、详细卡 `res.b>vh`、点标签 `scrollY` 0→503 完整进首屏、文字不变。

**Before / After**（`artifacts/r25-unique-solver/`；Before = 线上续二十四 `c0e5dc48047b`，10:08 CST 抓；After = 本地续二十五 `ac3b529e6e46`；`probe-r25.mjs` 同脚本）：
- **U（1280×900，Nx56 真实中盘 36 已填；`unique-real-state.json`）**：r4c6/r4c8/r5c6/r5c8 是唯一矩形 1（r4c6={2,4,5}、其余 {2,4}）。Before：6 键，无「唯一解」键，选 4 角盘面不变（r4c6 候选 `2 4 5`）。After：7 键含「唯一解」；选 4 角点「唯一解」→「命中：唯一矩形 1，删 r4c6:2、r4c6:4」；r4c6 候选只剩 `5`；时间轴 `逻辑工具：唯一解（唯一矩形 1） → 删 r4c6:2、r4c6:4`；极简标签 `命中：UR1`。
- **M（390×844，Nx25 全标选 r3c1:9 + r6c3:9）**：Before：6 键 3×2 + 清空所选 111px + 标签 227px「命中：X链、摩天楼」；After：7 键 3×3（含唯一解）+ 清空所选 111px + 标签 111px「命中：X链+1」；先点唯一解 → `label=唯一解 / status=miss`（不改盘/不写时间轴）；再点数链 → 命中 X链、摩天楼；标签 y 584–626 首屏内、详细卡 y 848–1002 首屏 844 下沿外；点标签 scrollY 0→503、详细卡 y 345–499 完整进首屏、文字不变。

**验证**：`web npm test`、插件 `npm test` 通过（`artifacts/tool-loop/r25-web-test.log`、`r25-plugin-test.log`）；定向 `v1tools` **32/32**、`testdev` **36/36**、`toolkeys` **13/13**（`r25-v1tools.log`、`r25-toolkeys-testdev.log`）；本地全量 tool-loop 见 `artifacts/tool-loop/r25-full.{log,json}`（34 loops / **629** checks = R24 627 + v1tools +2）；`ui-check --classic` 见 `r25-uicheck-classic.json`（83/83）。**线上验证**：合并后回填至 `artifacts/r25-unique-solver/README.md` §6 / PR #53 comment（本页不硬编码 R25 版本号，顶栏自动读 `version.json`）。

**限制**：① UR 3–6 与其他唯一性技巧仍未实现（本轮归组已实现的 UR1/2 + BUG+1）；② BUG+1 真实盘面 UI 命中未做 e2e（检测器 R22 已有、家族成员/选区规则有单测；UR1 真实中盘已实测）——后续补 BUG+1 e2e 夹具；③ 「唯一解」须选中模式格（UR 4 角 / BUG+1 那格；多选无关格无妨，少选不命中）；④ 极简标签只显示首名 + N；⑤ 真机未手测（headless 390×844 实测）；⑥ 桌面逻辑键布局由 2 列宽键改为 3×3（与手机统一），快捷键不变。

## 数链「强链环」漏删修复（同格冲突 / 同色互见）+ 手机逻辑页同行极简命中策略（续二十四，2026-12-29 09:16–09:36 UTC 用户反馈）

**用户**：09:16「为什么我点r3的三个数对格子，数对工具失败了」；09:22「r2c5n2和r5c5n6的强弱链识别到了，但是r5c5n2没有被正确删除」；09:25「r2c5的2和4的数链识别到了，但是没有正确删除r2c5的5」；09:31「刚才数链识别出来了，但是删数不对」；09:33「就是你说的这三个漏删的情况，是代码bug是吧」；09:36「“逻辑”工具里的“清空所选”在手机端窄一点，同一行右边就可以显示一个极简的命中的策略“X链”，“Y翼”。因为下面的详细命中卡刚好是另一屏幕，手机上要下滑才能看到。」

**复现 / 根因**（Before = 线上续二十三 `22cbe43f4400`，09:36 CST 抓；真实点击候选 → 数链；`artifacts/r24-strong-ring/`）：
- **6ad76ad7**（双色网 1 组，选 r5c5:2 + r5c5:6）：双色网 A=r2c5:2、B=r5c5:6；r5c5:2 同列看见 r2c5:2（A）、同格看见 r5c5:6（B）→ 两色下都假 → 应删 r5c5:2。旧版只报「成立但无可排除：X环、强链环（盘面不变）」。
- **5110ff80**（选 r2c5:2 + r2c5:4）：r2c5 的 2/4 分属 A/B → 同格 r2c5:5 看见两色 → 应删；且该网一色存在**同色互见**（r9c9:8 与 r7c7:8、r9c5:8）→ 该色全假、另一色全真 → 删该色全部候选 + 看见真色候选的候选 = **31 个**（含 r2c5:5、r2c5:2），r2c5 候选 2/4/5 → 只剩 4、r4c1 6/8 → 只剩 6。旧版只报「成立但无可排除：强链环（盘面不变）」。
- **根因**：`lib/techniques.mjs` `detectStrongRing` 旧删除条件只查「同数字的 A、B 两色都看见」的候选；漏了①同格另一数字互斥（r5c5:2↔r5c5:6、r2c5:5↔r2c5:2/r2c5:4）；②同色互见（色内两候选互见 → 该色全假 + 看见真色者全删）。
- **09:16 r3 数对不是 bug**：r3c4/r3c8/r3c9 并集 {3,4,7} = **显性三数组**（不是数对）；「数对」工具含三数对，按 a8cd68aa 导出盘 + 同选区实测命中 → 删 r3c3:4、r3c5:4、r3c6:3/4/7；未命中最可能是点工具时选区不全（少 r3c9 或 r3c4）或混选 {3,4,7} 之外的候选数字（候选选择不随导出保存）。

**改**：
- **强链环判定**（`dsh/plugins/sudoku-board/lib/techniques.mjs`）：冲突 = 同格互斥（任意两数字）或同数字同单元；偶环无同色互见 → 同时看见 A、B 两色（完整冲突）即删；一色同色互见 → 该色全部候选 + 所有看见另一色候选的候选全删；两色都互见 → 只报自相矛盾不自动删；奇环仍只报相冲。解释文案同步。
- **手机逻辑页布局**（`web/styles.css` + `src/75-render-ui.js` + `src/87-board-card.js` + `client.js`）：≤959 六列网格：6 个逻辑键各占 2 列（3 列 × 2 行）；第 3 行「清空所选」占 2 列（≈ 键宽、约 1/3 行）+ 右侧 `[data-sb-logic-hit-mini]` 占 4 列（≈ 2/3 行），同为 42px 高；桌面三列：清空所选 2 列 + 标签 1 列。标签：`命中：X链、摩天楼` / `命中：Y翼`（`XY-Wing→Y翼`、`W-Wing→W翼`、`XYZ-Wing→XYZ翼`、`X翼（二阶鱼）→X翼`、`水母（四阶鱼）→水母`、`带鳍 X翼→带鳍X翼`、`唯一矩形 1/2→UR1/UR2`、`简单着色→染色`）/ `成立：强链环` / `未命中` / `不在所选：…` / `先选候选/格` / `出错` / 未运行 `命中：—`；长名最多显示前 2 个 + `+N`（完整名单在 `title` 与详细卡）；`role=button`（Enter/Space 同效），点击平滑 `scrollIntoView({block:'center'})` 到同卡 `[data-sb-logic-result]`。
- **测试**：`web/test/logic-tools.test.mjs` 新增 2 夹具（`fixtures/r24-nx56-net-both.json`、`r24-nx56-net-samecolor.json`）：6ad76ad7 选 r5c5 → hit 强链环恰好删 r5c5:2；5110ff80 选 r2c5 / 候选 r2c5:2+r2c5:4 → hit 删 31 个含 r2c5:5、r2c5:2 并校验关键删数；同盘显性数对 r2c4+r2c8 → 删 r2c5:5。`tool-loop-check.mjs` `v1tools` 27→**30**：桌面 Y 翼命中标签「命中：Y翼」（结果卡仍 XY-Wing）；手机 390 逻辑页 6 键 3×2 + 清空所选窄行 + 标签「命中：—」同行；手机 390 数链命中 → 标签「命中：X链、摩天楼」首屏内（y 584–626）、详细卡 `b>vh`（y 848–1002，首屏 844 外）；点标签 → `scrollY` 0→503、详细卡完整进首屏（y 345–499）、标签文字不变。

**验证**：
- `web npm test`、插件 `npm test` 通过（`artifacts/tool-loop/r24-web-test.log`、`r24-plugin-test.log`）。
- `v1tools` **30/30**（`r24-v1tools.log`）；`testdev` **36/36**（`r24-testdev.log`）；全量 tool-loop 见 `r24-full.json`/`r24-full.log`（34 loops / 627 checks）；`ui-check --classic` 见 `r24-uicheck-classic.json`（83/83）。
- **证据**：`artifacts/r24-strong-ring/`（`before-after.png` A/B/M 三段 + `before/`、`after/` 原始截图与 `results-*.json`、`probe-r24.mjs`、`README.md`）。
- **线上验证**：合并后回填至 `artifacts/r24-strong-ring/README.md` §6 / PR #52 comment（本页不再硬编码版本号，页面顶栏自动读 `version.json`）。

**限制**：① 强链环按**当前候选标记**算（缺合法候选时共轭/双值可能是“假强链”；两盘各有未标候选：r3 的 4 是三数组正确排除的，另有 r1c5:6、r3c4:6、r8c9:4/8、r9c8:5 未标；关键推理前建议先全标）；② 同色互见一次删 31 个看起来多（标准 coloring；均经解校验为假）；③ 两色都互见/奇环只报不删；④ 极简标签最多 2 个名字（+N）；⑤ 真机手机/PWA 未人工手测（headless 390×844 实测）。

## 暂停=灰盘+中间「▶ 继续」按钮 + 退到后台（含 PWA 主屏幕）自动暂停（续二十三，2026-12-29 00:34 UTC 用户反馈）

**用户**：00:34「增加两个细节吧，但是我不确定能不能实现啊。就是网页能监测到自己有没有退出到后台吗？包括PWA就添加到主屏幕之后有没有退出到后台？我想这时候计时停掉。另一个需求就是我希望暂停的时候，这个盘面就是灰掉，盘面中间一个按钮继续按钮，这样的话就能显示的提醒用户继续计时」。

**改**：
- **暂停=灰盘+中间「▶ 继续」按钮**（`web/src/app.js` + `web/styles.css` + `src/87-board-card.js`）：
  - `app.js` 抽出 `pauseTimer(auto)` / `resumeTimer()`（胶囊按钮、覆盖层按钮、后台自动暂停共用；`toggleTimerPause` 转发）；暂停态照旧存 `localStorage['sudoku-board-web:timer-paused:v1']`。
  - 覆盖层用 `ReactDOM.createPortal` 挂进 `[data-sb-web-left]`（盘面卡；`position:relative`），只盖盘面卡、不盖工具条/顶栏；整卡 `<button data-web-timer-paused-overlay>`（`inset:0; z-index:40; cursor:pointer`、`aria-label="继续计时"`），中间 `.timer-paused-resume`：`▶ 继续`（桌面 104×54 / 手机 92×50、radius 999px、`background:var(--accent)`/`color:var(--accent-ink)`：浅 `#1b46b5`/白 8.11:1、暗 `#7fa9ff`/`#08101c` 8.19:1）；暂停时 `.board-host.is-timer-paused` + `[data-sb-board]` 灰化 `filter: grayscale(1) saturate(.12) brightness(.97) opacity(.5)`；暂停后自动聚焦覆盖层（`preventScroll`），点任意处或 Enter/Space 恢复；暂停中 `onClick/onPointerDown/onMouseDown` `stopPropagation` 后 `resumeTimer()`（不再穿透到棋盘）。
  - `87-board-card.js` 新增可选 prop `inputBlocked`（web 传 `timerPaused`），`keyHandlerRef` 在 modal 守卫后 `if (inputBlocked) return`：暂停中数字键/Z/X/… 不改盘；DSH 卡片/侧栏不传，行为不变。
- **退到后台自动暂停（visibilitychange/freeze + PWA standalone blur 兜底）**（`web/src/app.js`）：
  - `visibilitychange → hidden`（延迟 160ms）+ `freeze`（Page Lifecycle）→ `pauseTimer(true)` 并持久化；PWA standalone（`display-mode: standalone` / iOS `navigator.standalone`）额外监听 `blur` 兜底；普通浏览器不监听 blur（开弹层/切窗口/开发者工具不误停）。
  - `pagehide`/`beforeunload` 置 `unloading=true` 并取消待执行的 160ms 暂停（Chrome 顺序：beforeunload → pagehide → visibilitychange(hidden)）→ **刷新/站内跳转不误停**（`pagehide` 仍只 `flush` 保存用时）；后台/冻结 → 自动暂停 + 持久化；回到前台**不自动继续**（保持 paused + 灰盘覆盖层，等用户点「继续」）。
  - 初始即 hidden（后台标签页打开）同样走 160ms 延迟自动暂停；暂停态刷新仍暂停并恢复覆盖层 + 获焦。
  - 暂停中状态条：手动「计时已暂停…」、自动「已退到后台，计时自动暂停（回到页面后点盘面「继续」接着计时）」；`help` 的计时段同步说明。
- **读数（Nx25 `/v2/`）**：桌面暂停 Before 无覆盖层/`filter:none`/无按钮；After 覆盖层 784×784（盘面卡 786×786，四边让 1px 边框）、按钮 104×54 中心=盘面中心、对比 8.11:1、自动获焦、2.3s 秒数 4→4；暂停点盘面中心 Before 选中 r5c5 且仍暂停 / After 恢复计时且不选格；hidden 2.3s Before sec 4→7 照走 / After sec 5→5 冻结 + 覆盖层，回前台 Before 继续走 / After 仍暂停 sec 5；freeze Before 照走 / After 暂停；计时中刷新两边都不误停（Before 13→15 / After 11→14）；手机 390：覆盖层 364×364（盘面卡 366×366）、按钮 92×50 中心 (195,284)、无横向溢出 390/390；暗色按钮对比 8.19:1、覆盖层底 `rgba(6,10,16,.38)`。
- **测试**：`scripts/tool-loop-check.mjs` 新增 loop `timerpause` **24 checks**（初始无覆盖层/手动暂停几何+灰化+对比+获焦/暂停冻结/点覆盖层恢复不选格/后台自动暂停+2.3s 冻结+回前台仍暂停/点继续恢复/freeze/胶囊恢复/刷新不误停/暂停态刷新恢复/暂停中按 5 不改盘+继续后恢复/普通 blur 不暂停/standalone 模拟 blur 兜底/手机 390 覆盖层居中+恢复）；测试用覆盖 `document.hidden/visibilityState` + 派发 `visibilitychange`/`freeze`，并用 `Page.addScriptToEvaluateOnNewDocument` 覆写 `matchMedia('(display-mode: standalone)')`/`navigator.standalone` 模拟 PWA standalone。
- **证据**：`artifacts/r23-timer-pause/`（`before-after.png` 5 段 A–E：桌面暂停/点盘面中心/退到后台/手机暂停+继续/读数与验证；Before=线上 R22 `e31ed50313bb`、After=本地 `dev-my7zprwx`；`before/`、`after/` 原始截图+`results.json`、`probe-r23.mjs`、`live-after/`）。
- **本地验证**：本地全量 tool-loop **34 loops / 624 checks / 0 failed**（续二十二 33 loops / 600 checks + `timerpause` 24；`artifacts/tool-loop/r23-full.json`、`r23-full.log`）；`web npm test`、插件 `npm test` 全绿；`ui-check --classic` **83/83**；定向 `testdev` 36 / `v1tools` 27（`r23-timer-regress.log`）。
- **线上验证**：`PR #51 合并 `22cbe43f44006e6d89d26063e844c30d9a2acb72`；deploy run `52422446432` 成功；线上 version = `22cbe43f4400`；live-after probe 与本地 After 逐项一致（12/12，`artifacts/r23-timer-pause/live-after/compare.txt`）+ live `timerpause` 24/24（`artifacts/tool-loop/r23-live-timerpause.log`）；线上 changelog #r23 已复核（续二十三/id=r23/r23-timer-pause 均在）。`
- **限制**：① 真机「添加到主屏幕」PWA 切后台/锁屏未人工手测（自动化覆盖 hidden/visibilityState + 派发 visibilitychange/freeze，并模拟 standalone 验证 blur 兜底；headless 不模拟真实遮挡）；② 刷新/站内跳转不暂停，关闭标签/离开页面只保存用时；③ 回前台不自动继续，需点「继续」；④ 覆盖层只盖盘面卡（顶栏切题/工具条仍可点，盘面点击与键盘被拦）；⑤ 暂停状态与用时仍存本机 localStorage。

## 「工具」→「逻辑」+ 剩余家族（宫/行列/group）+ 逻辑页多选格/宽容匹配 + 数链 X环/强链环/染色联动 + 带鳍成鱼 inert + 计时胶囊圆形图标按钮 + 去掉随机一题 + 图标统一 v9（续二十二，2026-12-28 晚 21:43–22:50 UTC 用户反馈）

**用户**：21:43「加一个“剩余”工具，各种剩余、包括group剩余，都在这个工具下。比如下面这个 r7c9 和 r9c9 的 1 是同一宫同一列，所以能排除其他 c9 的 1」；21:52「Y-wing 选 3 格没认出来」；22:09「r4c4 的 3/9 环数链没识别」；22:18「4 的带鳍二阶鱼没识别出来，c2 和 c7」；22:25「「工具」改名「逻辑」」；22:26「工具的数链等工具，除了考虑我选的格子，也要考虑我的染色和我画的强弱链」；22:40「时间那个「暂停」按钮和那个胶囊不搭…暂停按钮直接就是一个图标嘛，暂停跟继续。然后比如说一个圆的按钮嵌在那个椭圆上面」；22:47「把随机一道题去掉吧，我不小心点到了很烦，没办法恢复」；22:50「现在网站的左上角那个图标是可以的，然后把它同步成我添加到主屏幕时候的桌面图标…所有地方就是一个东西，当然有大小区别哈，多个大小的版本」。

**改**：
- **「工具」→「逻辑」**（`src/76-logic-tools.js`）：`LOGIC_TOOL_DEF = ['tools','逻辑','F']`；内部 key `tools` 不变；`75-render-ui.js` 选中行/提示/`help` 文案同步（「剩余=宫/行列/group 剩余」「先点盘面候选数字或格子多选」）。
- **剩余家族**（`lib/techniques.mjs` `detectBoxRemainder` / `detectLineRemainder` / `detectGroupRemainder` + `lib/logic-tools.mjs` `remainders` 组，第 5 家族键 `remainder-box/line/group`）：<b>宫剩余</b>（宫里的数字只剩 1 格→填；≥2 格同在一行/列→排该行/列其它格）、<b>行列剩余</b>（行/列的某数字只剩 1 格→填；≥2 格同一宫→排该宫其它格）、<b>group剩余</b>（某数字在一个单元里的剩余组 ≥2 格→排除所有同时看见整组的格）。手机 3 列 × 3 行（清空所选全宽独占第 3 行）；`family=remainders` 聚合结果；命中时间轴 `逻辑工具：剩余（宫剩余、group剩余） → 删 …`。
- **逻辑页默认多选格 + 宽容匹配**（`87-board-card.js`、`75-render-ui.js`、`lib/logic-tools.mjs`）：进 tools 页若多选关→自动开（离开恢复）；多选格与多选候选并存，选中行显示「已选 N 格 · …」「已选 N 个候选 · …」或混合；`strictInstanceOk` 放宽：数对/剩余=模式格 ⊆ 选格（或选格 ⊆ 模式）+ 数字匹配；翼=选格∩模式 ≥2 格；数链=选格与链 ∩ ≥2（或链端点在选格内）+ 所选数字全等于链数字；鱼=整条鱼在选格内 + 单数字；X环/强链环还接受环上节点/格。多选了无关格/多选候选/只选格都认；1 格仍 miss；选错数字仍 miss；`runLogicTool` 返回 `annotationCandidates/annotationCells/annotationUsed`。
- **数链加强：X环 + 强链环 + 染色联动**（`detectXCycle`、`detectStrongRing`；`chains` 家族 members 加 `x-cycle`、`strong-ring`）：X环 = 单数字共轭强链环；强链环 = 双值格 + 共轭对组成的跨 ≥2 数字、≥3 格强关系环（XY环/染色环）。偶环有删数报删；无删数 `inertRing`（「成环但无可排除（不是矛盾）」inert 命中，不再 miss）；奇环报同色相冲；`ringNodes` 保留；`handleToolRun` 把非白 `candColors`、`resolveTwoColorLayers` 双色网节点、`links` 两端候选合并为 `annotationCandidates/annotationCells`；无显式选区时用染色/链节点当选区（只选染色/画链也能查）。强链环只用有效强关系（双值格 / 共轭对），弱链不并入。
- **带鳍/退化鱼成鱼 inert**（`detectFinnedFish`）：无删数也返回 `inert:true` 命中（如 4 的行 2/7、覆盖列 5/9、鳍 r7c4+r7c6 宫 8 → 成鱼但无可排除）；5 的带鳍 X翼（鳍 r4c7）仍删 r6c9:5。策略：严格过滤后若同时有 active 与 inert 命中，优先 active（如 7 格三剑鱼不再并列带鳍）。
- **计时胶囊 + 圆形图标按钮**（`web/src/app.js` timerNode + `web/styles.css`）：按钮 `.timer-toggle` 26×26 正圆（radius 50%）、SVG 图标（⏸ 两竖条 / ▶ path）、`aria-label` 暂停计时/继续计时、隐藏 `.timer-toggle-label` 保留「暂停/继续」文本（读屏 & 现状断言）；放在胶囊最右端（固定 `padding-right:4px`，gapRight=4/3）；状态「计时中/已暂停」移到按钮左侧；手机 390：bar 83×30 "999px"，toggle 26×26 radius 50% inside gapRight=3；暂停时 icon=path、aria=继续计时、文字「已暂停」。
- **去掉随机一题**（`web/src/app.js` + `web/styles.css`）：删桌面 `[data-web-random]`、手机 `[data-web-random-mobile]`、选关面板 `[data-web-picker-random]` 与 `randomPuzzle`/`.picker-random`/`.mob-random`；选关面板脚注提示「进度自动保存在本机 · 换题不丢（点上方关卡卡片切换；不提供随机换题，避免误点丢进度）」。
- **图标统一 v9**（`web/icons/*`、`web/index.html`、`web/site.webmanifest`、`web/build.mjs`、`web/src/app.js`）：以 `icons/favicon.svg`（简化品牌标：蓝底 + 微倾厚墨线九宫格 + 中心大蓝 5）为唯一源：favicon.svg/16/32 透明圆角；满版蓝方图（去掉圆角、缩放 0.88）渲染 apple-touch 120/152/167/180-v9、icon-192/512-v9；maskable 512（缩放 0.74 进安全区）；`icon.svg`=满版、`icon-maskable.svg` 同步；legacy 名（apple-touch-icon.png / -180x180 / -precomposed / icon-192/512.png / maskable）全部换新图；根级回退 build 改 v9；manifest & index 全部 `?v=9` / `-v9.png`；旧 `-v8` 文件保留避免旧缓存 404；头像 `brand-mark` 改 `?v=9`；说明 `p-home` 改为「主屏图标与网页左上角品牌标同一套…」。
- **测试**：`web/test/logic-tools.test.mjs` 更新计数（10 groups / 23 tools / 37 techniques / 5 家族）+ 新增 5 组 R22 断言（剩余 宫/行列/group + 合成盘、Nx34 3 格 Y-wing + 1 格 miss + 两翼候选、X环 Nx34 + 数链家族含 X环、fixture `web/test/fixtures/r22-nx55-ring.json` 强链环显式/染色-only + 4 带鳍 inert + 5 带鳍 hit）；`web/scripts/tool-loop-check.mjs`：`toolkeys`/`quickkeys`/`qa`/`picker`/`deployprompt` 改随机/图标/文案断言；`testdev` 36（新增逻辑页改名/多选/计时圆按钮）；`v1tools` 27（逻辑页 6 键 3×3、多选格选中行、剩余宫/行列命中、3 格 Y-wing 命中、计时圆按钮几何/SVG/aria、手机 3×3 42px）；`qa` 320 顶栏无随机；`picker` 无随机按钮；插件 `assume.test.mjs`/`classic.test.mjs` 文案「切页签」。
- **本地实测**（`dev-my7empvb`）：`web npm test` 全绿；插件 `npm test` 全绿；全量 tool-loop **33 loops / 600 checks / 0 failed**。
- **证据**：`artifacts/r22-logic-remainders/`（`before-after.png` 6 段 A–F；Before=线上 R21 `dd02f01daf53`（应用 `e22c9efd5385`）、After=R22；`probe-r22.mjs`、`probe-r22-lib.mjs`、`before/`、`after-local/`、`live-after/`、`r22-lib-probe.json`；`artifacts/tool-loop/r22-full.json`、`r22-lib-probe.json`）。
- **限制**：① 强链环只用有效强关系（双值/共轭），不把弱链/手画弱链当强；② 奇环只报「同色相冲」；③ 带鳍成鱼无删数只报 inert；④ group剩余与宫/行列剩余会并列；单格剩余给填数；⑤ 图标换 v9 文件名，旧主屏快捷方式需删掉重加；⑥ 默认多选只在逻辑页自动开/离开恢复；⑦ DSH 聊天卡/侧栏共用 lib 的逻辑工具（无 web 计时/图标/随机入口）。
- **线上验证**：PR #50 合并 `7ae897c58dab`；deploy run `52323764332` 成功（7m57s；workflow 的 `check:tools` 在构建产物上跑全量 tool-loop **33 loops / 600 checks / 0 failed** 后发布）；线上 `version.json` = `7ae897c58dab`（23:24:02 起）。线上 live 复测：`probe-r22-live.mjs` 与本地 After 逐项一致（9/9：计时圆按钮 26×26/暂停 ▶/无随机、逻辑 6 键 3×3+默认多选、剩余宫/行列命中、Y-wing 3 格 XY-Wing、图标 v9 全部一致；`artifacts/r22-logic-remainders/live-after/` + `compare.txt`）；`--only toolkeys,quickkeys,testdev,v1tools,deployprompt`：**toolkeys 13 / quickkeys 19 / v1tools 27 / deployprompt 17 通过（76 checks）**，`testdev` 在线上 `/v2/` 首屏超时（首轮 + 两次重试均卡在 `v2 page mounted` 20s 超时；同构建 CI 全量 600 checks 通过，本地 36/36；属 CDN 慢/抖动，R21 live 也遇到同类首轮超时）。`artifacts/tool-loop/r22-live-{loops.json,loops.log,testdev-retry*.log,probe.log}`。

## 手机顶栏单行重构 + Selected 不再盖住高亮淡蓝 + 手机功能键 13px + 状态定时器竞态修复（续二十一，2026-12-28 晚 21:30–21:36 UTC 用户反馈）

**用户**：21:30「手机端就是棋盘上面这一堆元素（icon 计时 选关卡等等），看起来就很杂乱 不精致，违反排版原理，你看看怎么样重新重构设计一下」；21:34「selected 背景不淡蓝色，但是不要影响“高亮”本身淡蓝色」；21:35–21:36「现在会盖住牙」「盖住 selected 会把本来淡蓝色的变成白色背景，你查查bug」；21:36「另外“工具”里的按钮文字怎么还是很大」。

**改**：
- **Selected 不再盖住高亮淡蓝**（`dsh/plugins/sudoku-board/src/70-render-board.js`）：`highlightTints`（同数字高亮 + XY）对所有高亮格都画 `theme.highlightFill`（`.14`），不再因 `selectedSet.has(cell)` 写 `fill:none`；`buildBoardCandidateMaskCell` 的 `cellTinted` 不再 `&& !selected`（选中高亮候选格的假底板补同色 `.14`，plate+shade == cell tint）；选中 rect 仍 `fill=none`、只由合并外轮廓画 `#0b4fbd` 3.2px 蓝边（在高亮底色之上）。点已填 r1c4(4)：Before r1c4 tint `none`、pale14=2；After r1c4 `rgba(11,79,189,.14)`、pale14=3；wash24=0。
- **手机（≤599）顶栏单行 44px**（`web/src/app.js` + `web/styles.css`）：`[图标 数独][⏱ 计时 暂停] … [● 关卡胶囊][随机][⋯ 更多]`；`brand-col` 在 ≤599 改水平（计时与品牌同一行，不再吊在图标下方）；新增 `[data-web-random-mobile]`、`[data-web-more-open]` 与 `moreOpen` 状态/「更多」底部 sheet（`[data-web-more-menu]`，7 项 = 说明/导出记录/导出状态/导入题目/复制部署 Prompt/更新日志/GitHub；打开时 `.app-header/.main/.app-footer/.status/.sb-update` inert + 焦点入面板 + Esc/遮罩关闭；说明→说明弹层；复制部署 Prompt→关闭+复制+状态提示）；桌面 7 动作按钮 ≤599 `display:none`（DOM/`data-web-*` 保留，≥600 不变）；`/v2/` 手机隐藏 `.v2-badge`；≤599 地址链路一行 33px 横滑（隐藏文字标签，保留 input aria-label）。
- **手机功能键 13px/650**：≤599 工具 5 键+清空所选、高亮 XY/清除、候选 全标/清空/只删、各页清除从通用 17px 降为 13px/650；≤959 工具页 3 列 × 2 行 42px 高（`grid-template-columns: repeat(3)`、`grid-auto-rows: 42px`、图标 12px）；数字键 1–9 保持 17px。390 读数：工具 Before 17px/600/46、6 列一行、清空所选 sw68/cw50 → After 13px/650/42、3 列 2 行、6 键 sw==cw==109；高亮 XY/清除 17→13px。
- **状态定时器竞态**（`web/src/app.js`）：`const [status,setStatusRaw]` + `statusSeq`；`setStatus = useCallback((msg)=>{setStatusRaw(msg);setStatusSeq(n=>n+1)},[])`；清除 effect 依赖 `[status,statusSeq]`，同一条「已复制部署 Prompt：…」重复触发也重置 4.6s 计时（旧 bug：相同字符串 state 不变 → 旧定时器提前清掉第二次提示；R20 线上 deployprompt 14/15 的根因）。
- **测试**：`web/scripts/tool-loop-check.mjs`：`toolkeys` 13（Selected 蓝框 + 高亮 `.14` 保留在选中格、pale14==hl.length）；`hlsw` 116（r3c3(5)/r3c6(8) 选中后自身仍 `.14`）；`qa` 23（320 单行顶栏 5 类元素/桌面 7 按钮隐藏/棋盘紧贴；更多面板 7 项 × 54px 贴底/焦点/inert/说明跳转/Esc；390 更新条仍不压快捷行）；`testdev` 35（手机 390 /v2/ 计时器与品牌同排、header 44、链路 33 一行、棋盘顶 101、手机只露关卡+随机+更多）；`v1tools` 21（+手机计时器同排 + 高亮 XY/清除 13px/650 数字键 17px + 工具 3×2 42px 13px 不截断）；`deployprompt` 17（+状态定时器确定性回归 + 390「更多」→复制部署 Prompt）；`dsh/plugins/sudoku-board/test/run.mjs` 选中高亮断言改为 `.14` + 候选假底板同色（selected highlighted candidate/value、双值格块）。
- **本地实测**（`dev-my7buzak`）：全量 **33/33 loops · 593 checks · 0 failed**；`web npm test`、plugin `npm test`、`ui-check --classic` 83/83 全过。
- **证据**：`artifacts/r21-mobile-header/`（`before-after.png` 6 段 A–F；Before=线上续二十 `7ca5d568`、After=续二十一本地；`probe-r21.mjs`、`before/`、`after/`、`live-after/`；`after/results.json` 含全部读数）。
- **限制**：本次只改手机（≤599）顶栏与功能键字号；平板 600–959 / 桌面布局与按钮保持原样；「更多」是底部 sheet 非左滑抽屉；`/v2/` 有链路芯片时链路行内横滑。
- **线上验证**：PR #49 合并 `e22c9efd5385`；deploy run `52311536281` 成功；线上 `version.json` = `e22c9efd5385`（22:15:35）。线上 `--only toolkeys,quickkeys,testdev,v1tools,deployprompt`：首轮 toolkeys 13 / quickkeys 19 通过，testdev / v1tools / deployprompt 3 组在部署后首轮遇到页面加载超时（CDN 刚切换；`artifacts/tool-loop/r21-live-loops.json`），约 10 分钟后原命令重跑**全部通过**（`artifacts/tool-loop/r21-live-loops-retry.log`）：toolkeys 13 / quickkeys 19 / testdev 35 / v1tools 21 / deployprompt 17，合计 **105 checks / 0 failed**。线上 `probe-r21` 复测（Selected 高亮 `.14` 保留、手机顶栏 44px 单行、/v2/ 链路一行、工具 3×2 13px、更多面板 7 项、320 不溢出）与本地 After 逐项一致，见 `artifacts/r21-mobile-header/live-after/`。

## 去掉 ALS 一级页签 / 工具页签到 ALS 位置（F）+ 计时器右栏上方/手机图标下 + Selected 只蓝框 + 工具先选候选再判定（续二十，2026-12-28 晚 20:14–20:40 UTC 用户反馈）

**用户**：20:14「测试页里 “ALS” 去掉，然后 “工具”放到 “ALS”的位置，快捷键还是F」；20:16「“电脑端”的时间放到右边的工具栏上面，“手机端”…时间是不是可以卡在“图标”下面。你来规划一下」；20:22「请你把 Selected 的UI改一下， 只是边框变蓝，背景不需要淡蓝色。淡蓝色是用在其他地方的」；20:29「“工具”的逻辑是，先选候选数。我点“鱼” 一下子蓝框框好多格子圈出来，没必要。就是判断用户选的候选数组合能不能使用“鱼”等工具，现在的方案太主动了。 而且这个“蓝框框”还去不掉，UI不好」；20:40「ALS这个一级按钮去掉，因为工具里的二级按钮有了这个了。工具按钮的位置也改到ALS这个位置」。

**改**：
- **页签（网页 8 个，工具最后）**：`75-render-ui.js` `toolDefs = logicTools ? baseToolDefs + [LOGIC_TOOL_DEF] : baseToolDefs + (alsClassic ? [ALS_TOOL_DEF] : [])`；`76-logic-tools.js` `LOGIC_TOOL_DEF = ['tools','工具','F']`。网页（正式页 & `/v2/`）页签 = `填数(Q) 候选(W) 着色(E) 高亮(R) 链(A) 候选色(S) 双色(D) 工具(F)`（混沌 9 个含 边界 T）；ALS 不再占一级页签，仍是工具页签里 5 个键之一（`onToolAls` → `changeMode('als')`，`tabActive('tools')` 在 ALS 模式保持按下；ALS 里再按 F / 点工具页签回 5 键；`handleAlsBuildCancel` / 经典无记号回退 `fallbackMode` = `tools`）；`G` 退役（键位只在 `logicToolsActive` 时把 `f→tools`）。DSH 聊天卡/右侧栏不传 `logicTools`：仍 8 页签 `填数…双色/ALS(F)`。手机 8 页签（360–959 `repeat(5)` → 5+3 两行；600–959 仍 8 列一行）。
- **计时器位置**：`web/src/app.js` 加 `isDesktop = matchMedia('(min-width: 960px)')`；桌面（≥960）把 `timerNode` 作为 `BoardCard` 新可选 prop `webRightHeader` 渲染在 `[data-sb-web-right]` 最顶部（`.web-timer-row`，右对齐，`data-web-timer-row="right"`，在 toolbar 之上；仅 1 个 `[data-web-timer]` 节点）；手机/平板（<960）渲染在头部品牌列 `.brand-col` 里 `.brand` 下方（`data-web-timer-row="brand"`）：600–959 内联（紧凑、隐藏「计时中」）；≤599 绝对定位在图标下空位（`top: calc(100% + 2px)`，宽约 85px）——不新增行、不挤右侧按钮/页签/棋盘（390×844 header 仍 94、棋盘 366、快捷行 bottom 775 不变；320×568 按钮 34px 不溢出）。`boardBar` 只在 `/v2/` 渲染（只剩 `chainBar`）；`--bar-h: 0px` + `.app.has-chain-bar { --bar-h: 44px }` → 正式页桌面 stage 786→830（1280×900），`/v2/` 仍 786（棋盘顶 104）；`.board-bar min-height: 36px`。
- **Selected 只蓝框**：`70-render-board.js` 选中 `rect[data-sb-selection]` 改 `fill: 'none'`（保留节点/`data-sb-selection-cell`/`data-sb-selection-primary` 契约），蓝边框由合并外轮廓 `path[data-sb-selection-outline]` 画（`stroke: theme.accent` `#0b4fbd` / 暗色 `#86c1ff`，`strokeWidth 3.2`，`fill:none`）；`10-theme.js` 删除 `selectionFill`/`selectionActiveFill`。高亮淡蓝底 `highlightFill`（`rgba(11,79,189,.14)`）继续用于未选中高亮格；选中格仍不叠高亮 tint（tint 节点 `fill:'none'`，候选 plate 不加 shade）→ 选中格=白底/原底色+蓝框；`hlsw` 3 条选中涂色断言改为 rect fill=none + outline accent + 全盘无 `.24` 淡蓝底 + `.14` 仍在其它高亮格；plugin `run.mjs` 加同断言。
- **工具先选候选再判定（`strictSelection`）**：`lib/logic-tools.mjs` 新增 `strictInstanceOk` + `runLogicTool(state, tool, { strictSelection:true, selectedCandidates:['r6c6:5','r8c6:6'] })`：① 空选择 → `status:'need-selection'`（不跑任何检测器）；② 数对/鱼：所选格 **===** 模式格（鱼=整条鱼/带鳍的候选格全选；数对=显/隐对两格）且数字匹配（鱼=同一鱼数字；数对=所选候选 ∈ 该数组 digits）；③ 数链：所选格 ⊆ 链模式格且 ≥2（起点+终点足够）、所选数字 === 链数字；④ 翼：所选格 ⊆ 翼模式格且 ≥2（两翼端点）；⑤ 由实例级重建 eliminations/placements/patternCells，无 `foundElsewhere`（不再提示盘面别处）。`87-board-card.js` `handleToolRun`：`selKeys.length===0` → 只设结果卡 `need-selection`「先选候选数…（不选不查找）」+ 提示，不调用 runTool；有选择 → `strictSelection:true, selectedCandidates: selKeys`；命中不再整盘补全缺失候选（`filledMissing` 逻辑删除），只应用该模式的删/填；`toolPattern` 状态与 `70-render-board.js` 的 `data-sb-tool-pattern-cell` 圈格层整层删除（命中后只清 `data-sb-tool-cand` 选中框）；结果卡 pill 增 `need-selection → 先选候选`；别名提示：「未命中：所选候选组合不构成「X」（所选候选上找不到对应模式，盘面不变）」；选中行/提示/note 改为「未选候选（先选候选数，再点工具）」「先点盘面候选数字多选，再点上面工具判断所选组合」；`LOGIC_FAMILY_TOOLS` hints 改为「先点选候选数…」；`p-v2` 帮助同步。ALS 键仍直接进构建器（不走候选选择）。
- **测试**：`toolkeys` 7→12（8 页签 + 角标 QWER/ASDF 工具 F + G 失效 + F=工具 + ALS 经工具键/tools* + Selected 选格只蓝框 & 高亮 .14 仍在别处）；`testdev` 30→35（8 页签/计时器右栏/未选点鱼·数对 need-selection 不改盘不圈格/显性·隐性数对命中+撤销/错组合 miss 不提示别处/全标+Nx36 7 候选三剑鱼/只选 2 鱼格 miss/手机计时器在图标下、8 页签 5+3）；`v1tools` 17→19（8 页签、未选 need-selection、单端点/错数字 miss、端点命中 X链·摩天楼、XY链、翼端点、4 键逐个、ALS 经工具键、手机计时器）；`hlsw` 选中涂色 3 条更新；`als`/`hlsw`/`hlclick` 的 `p.tab('als')` 自动改走 工具→ALS 键（DSH 仍走 ALS 页签）；`web/test/logic-tools.test.mjs` 新增 strict 段（need-selection、显/隐数对、鱼满格/部分/错数字 miss、链/翼端点与错数字 miss、hints）；plugin `test/run.mjs` 加选中断言；`ui-check --classic` 仍 83/83（DSH 不走 logicTools）。
- **证据**：`artifacts/r20-tools-layout/`（`before/`=线上续十九 `517c9a5bd56f`：9 页签 工具 G/ALS F、计时器在棋盘上方、选中淡蓝底、点鱼整盘命中并圈 7 格 pattern；`after/`=续二十本地：8 页签 工具最后 F、计时器右栏上方/手机图标下、选中只蓝框、未选点鱼只出 need-selection 卡不圈格、选显性数对两格命中删 8 且无 pattern 框；`before-after.png`；`probe-r20.mjs`；`live-after/` 线上复测）。
- **20:51 工具键统一风格**：`web/styles.css` 删掉工具页签的蓝渐变/蓝边/蓝字/字距 .02em/额外阴影/单独 11px 圆角；工具 5 键 +「清空所选」与面板里其它选项按钮完全同款（13px / 字重 600 / 高 46 / 圆角 10 / 白底 `rgb(255,255,255)` / 发丝边 `rgba(27,35,48,.13)` / 同文字色 / 字距 normal / 同内边距 `0 4px` / 同 hover）；`tool:clear` 不再是单独染灰；只保留标签前 13px 线性小图标（`color: currentColor; opacity:.62`）。`toolkeys` 新增 1 条计算样式对账断言（6 个工具键 vs `highlight:xy`/`highlight:clear`）。
- **20:52–20:59 双色四对重调**（`30-annotations.js`）：① `navy-yellow` 夜航蓝 `#123F9E` / 亮黄 `#FFE066` 不变；② `pine-pink` 深绿 `#0A5544` / 亮绿 `#86F58E`（亮绿替代亮粉；A 8.77 / B 12.11 / 对比 6.46 / ΔE 71.9）；③ `plum-green` 紫 `#6B24C9` / 亮粉 `#FFB8DC`（微微深的紫、不接近深蓝；亮粉更亮；A 7.72 / B 10.29 / 对比 4.83 / ΔE 85.5）；④ `red-sky` 中国红 `#991B1B` / 晴空蓝 `#7DD3FC`（B 从近白 `#C7E8FF` 调成明显天蓝，A 加深保对比；A 8.31 / B 9.86 / 对比 4.98 / ΔE 101.9）。id/token 不变（`pine/pink`、`plum/green`、`red/sky` 仍作稳定键，旧 `twoNets`/别名继续迁移）；plugin `run.mjs`/`classic.test.mjs`、`ui-check` 双色断言、`tool-loop-check` `two` 新增「4 对标签 + 8 个色块 rgb」断言；`annotation-spec` CVD-01 自动校验 A/B 对比 ≥4.5、ΔE ≥20。
- **20:55 细粒度技巧显性展示**（`76-logic-tools.js`）：结果卡主标题 = 识别到的细粒度技巧 `data-sb-tool-strategy`（`显性数对`/`隐性数对`/`X链、摩天楼`/`XY链`/`XY-Wing`/`三剑鱼`/`带鳍 X翼…`，命中绿色加粗 12.5px），按钮家族名降为小圆角副标签 `data-sb-tool-family`（`数对/数链/翼/鱼`；未命中/未选候选时仍显示家族名）；`data-sb-tool-matched` 保留；文本行仍写「命中（所选候选）：显性数对，删 …」+ whys 逐条技巧说明；时间轴 `逻辑工具：数对（显性数对） → 删 …`、导出记录「逻辑工具记录」（`export-docs.js` 解析 `逻辑工具：<键>（<技巧>） → <删/填>`）不变。`testdev`/`v1tools` 的命中检查加断言：`strategy`/`famTag`（显性数对+数对、隐性数对+数对、三剑鱼+鱼、X链、摩天楼+数链、XY链+数链、XY-Wing+翼）。
- **限制**：工具只判所选候选组合（不再有整盘查找；未标候选先全标/手动标）；鱼要求把整条鱼（含带鳍的鳍格）候选都选上；数链/翼按端点/翼格判（数链数字需一致；翼按所选格）；ALS 仍手工构建；DSH 聊天卡/侧栏仍保留 ALS 页签（`F`）与旧工具页签键位（仅网页改了 F/G）。
- **线上验证**：PR #48 合并 `7ca5d5684564`；deploy run `52303107425` 成功；线上 `version.json` = `7ca5d5684564`（2026-12-28 21:26 UTC+8 起）。线上 `--only toolkeys,quickkeys,testdev,v1tools,deployprompt`：**toolkeys 13 / quickkeys 19 / testdev 35 / v1tools 19 全过；deployprompt 14/15**——唯一失败是「同一条状态提示连续触发时旧 4.6s 定时器提前清掉」的时序竞态（线上 4 次复测 2 红），根因与修复随续二十一上线并加 2 条确定性回归（见续二十一）。线上 `probe-r20` 复测读数见 `artifacts/r20-tools-layout/live-after/` 与 `artifacts/tool-loop/r20-live-loops.json`。

## 一键复制部署 Prompt + 正式页工具页签 + 5 个工具键（续十九，2026-12-28 晚 18:56–19:16 UTC 用户反馈）

用户 18:56「加一个按钮，一键复制 prompt，给别人的 AI Agent 把项目拉到本地 / 部署成他们自己的 GitHub Pages」+ 19:02「V1 测试页里头的那个技能工具在哪啊？我看到的最后一个还是 ALS 嘞」「ALS 也能算是一个，比如说 XWings、XYWings 这种的某一个选项」+ 19:06–19:16「工具下面分了很多栏，是因为工具太多了…就数链、ALS、数对这仨吧」「『鱼』这个工具，不管带不带鱼鳍，都包含在这个按键里」「都不用『更多』，你就是这几个键。之前其他工具是放数字啊、颜色啊，咱们就放这几个子工具」「数对、数链、翼、鱼、ALS」「我都点到那个对应的数字的起点跟终点了，那其实数列基本上都能查出来」「这些工具都在历史记录里，以后分析删数的时候用了哪些工具，其实就不用猜了」「设计美学，数独里的抖音」。

- **部署 Prompt**（`web/src/deploy-prompt.js`，`web/test/deploy-prompt.test.mjs`）：`buildDeployPrompt({ repo, site })` → 27 行 / 1855 字；提示 Agent 用 `gh`：`gh auth status` → `OWNER=$(gh api user --jq .login)` → `gh repo fork penglingwei/sudoku-board-dsh --clone --default-branch-only` → 开 Actions 写权限 → `gh workflow run deploy-web.yml --repo $OWNER/sudoku-board-dsh --ref main` → 配 `pages`（`source[branch]=gh-pages`、`source[path]=/`；已有则 PATCH）→ 等 `pages --jq .status` = `built` 验证 `/` 与 `/v2/`；本地备选 `npm ci && npm run build && python3 -m http.server -d dist 8080`；不改原仓库、不提交密钥、私有仓库 Pages 限制、报告还差哪步。入口：顶栏 `[data-web-deploy-prompt]`（≥1040 且高 ≥560 显示，GitHub 图标左侧；`data-web-deploy-copied` 复制态变绿「已复制 ✓」2.2s 复原）、说明弹层与说明 details 的 `[data-web-deploy-help]`（说明 + 只读 `textarea[data-web-deploy-prompt-text]` + 复制键 + 地址提示）、页脚 `[data-web-deploy-prompt-footer]`（<1040 显示）。复制成功 `setStatus('已复制部署 Prompt：…')`（4.6s 自动消失）；失败 `复制失败：已打开「说明」——请手动全选复制上面的部署 Prompt（或长按文字框选择）` + 自动 `setHelpOpen(true)` 并 90ms 后把弹层里的部署区 `scrollIntoView({block:'center'})`。
- **正式页 `/` 也有工具页签**：`web/src/app.js` 两页都传 `logicTools: { groups: LOGIC_TOOL_GROUPS, families: LOGIC_FAMILY_TOOLS, runTool: runLogicTool, defaultTools: IS_V2 }`；`87-board-card.js` `logicToolsDefault = Boolean(logicTools) && logicTools.defaultTools === true`，`mode` 初始 `logicToolsDefault ? 'tools' : DEFAULT_TOOL`（正式页默认高亮、`/v2/` 默认工具）；两页 9 页签（工具第一 + 8）。
- **5 个工具主键**（`lib/logic-tools.mjs` `LOGIC_FAMILY_TOOLS` + `runLogicTool` 家族；`75-render-ui.js` 工具页签 options 区；`76-logic-tools.js` `LogicResultView`；`87-board-card.js` `data-sb-logic-family`/`onToolAls`/节点带技巧名；`web/styles.css` 续十九段）：
  - `subsets` 数对 = `pair` + `triple` + `quad`（显/隐 数对·三数对·四数对）；`chains` 数链 = `single-chain` + `xy-chain`（同数链 X链/摩天楼/双线风筝/起重机 + 异数链 XY链）；`wings` 翼 = `y-wing`/`xyz-wing`/`w-wing`；`fish` 鱼 = `x-wing`/`swordfish`/`jellyfish` + `finned`（带鳍/退化鱼）；ALS = 切到 ALS 页签（构建器/查看清除，不跑自动检测）。
  - 选项区 = 5 键 + 清空所选，排在数字键同款 3 列×2 行：`data-sb-option="family:subsets|chains|wings|fish|als"` + `data-sb-logic-family`；图标 `.sb-tool-ico`；`data-sb-options-mode="tools"`；旧 `[data-sb-logic-tool]`/`[data-sb-logic-group]`/`[data-sb-logic-tools]` 面板不再渲染（lib 保留 18 细项作家族成员/兼容）。
  - **家族级选择**（`runLogicTool`）：选择非空时在家族内按 `patternCells` 覆盖数取最大者（并列全留；覆盖 0 时看删/填是否落在所选；否则 `elsewhere`）；如选 7 格三剑鱼只判三剑鱼（不误带只擦到 1 格的水母/带鳍 X翼）；数链只选起点+终点所在格即命中对应链（Nx25 `r3c1+r6c3` → X链/摩天楼；Nx34 `r2c1+r3c4` → XY链）。
  - 命中：同一条统一历史节点（补全缺失候选 + `removeOnly` 删候选 + 填数清同行列宫 + 剪失效标注）；节点 `逻辑工具：<键>（<命中技巧>） → 删 …/填 …（补全缺失候选 N 格）`；结果回执卡 `[data-sb-logic-result]`（`data-sb-tool-status`/`-label`/`-matched`/`-elim`/`-place`/`-pattern` + why 行 + 「已记入时间轴 · 可撤销」）；无大面板。
- **历史/导出**：`web/src/export-docs.js` 记录导出在时间轴后新增 `**逻辑工具记录**（每次点工具都自动记下「哪个键 + 判定了哪些技巧 + 删/填了什么」；分析删数时不用猜）` 段（每步 `- 步骤 N：工具 X · 技巧 A、B → 删 …`；`撤销：逻辑工具：…` 单列）；回放 JSON 保留完整 history/timeline 标签；`web/test/export-docs.test.mjs` 覆盖。
- **手机页签 5 列**（`web/styles.css`）：≤959 原 4 列；正式页加第 9 页签后 390×844 变三行把快捷行顶到更新条下 → 360–959px `grid-template-columns: repeat(5, minmax(0,1fr))`（5+4 两行，同续十八 8 页签两行高）；<360 保持 4 列。`qa` 390×844 更新条在屏：`qBottom=775`、toast `top=774`（同续十八）。
- **测试**：`web/test/logic-tools.test.mjs`（4 家族结构/成员/整盘命中/端点只选/误带/elsewhere；`runLogicTool` 家族 `family:true`、`members`、`logicToolHeadline`）；`web/test/deploy-prompt.test.mjs`；`web/test/export-docs.test.mjs`；`tool-loop-check.mjs`：新增 `v1tools` 17（正式页默认高亮/工具 5 键/数链整盘命中+撤销/Nx25 同数链端点/Nx34 异数链端点/翼端点/4 键逐个例行跑/ALS 切页签/手机 390）、`deployprompt` 15（顶栏/弹层/页脚、Prompt 内容、2.2s 复原、盘面不动、`/v2/`、1024/768/390、失败回退）、`testdev` 更新 30（5 键、鱼选 7 格只出三剑鱼、ALS 切页签、手机）、`toolkeys` 更新 9 页签+G；本地全量 **33 loops / 570 checks / 0 failed**；plugin 12 套件、web `npm test`、`ui-check --classic` 83/83 全过。
- **证据**（`artifacts/r19-deploy-prompt/`）：`before-after.png`（Before=线上续十八 `5314c752`：正式页 8 页签无工具/无部署按钮、`/v2/` 9 组 18 按钮大面板、手机页脚无部署；After=续十九：正式页 5 键、数链整盘回执、说明/顶栏/页脚部署 Prompt、`/v2/` 5 键、1024/768/390、失败回退）+ `before/`/`after/`/`live-after/` + `probe-r19.mjs`；本地/线上闭环 JSON 在 `artifacts/tool-loop/r19-*`。
- **线上验证**：PR #47 合并 `8a3ea3970cf4504d068147fdd80ff79943bf23cc`；deploy run `52288226858` 成功；线上 `version.json` = `8a3ea3970cf4504d068147fdd80ff79943bf23cc`（2026-12-28 19:59）。线上 `--only deployprompt,v1tools,testdev,toolkeys,quickkeys`：**88 checks / 0 failed**（toolkeys 7、quickkeys 19、testdev 30、v1tools 17、deployprompt 15，`artifacts/tool-loop/live-r19-loops.json`）；线上 `probe-r19`（正式页 5 键 + 数链回执 + 部署 Prompt 顶栏/说明/页脚/复制态/失败回退 + `/v2/` 5 键）复测见 `artifacts/r19-deploy-prompt/live-after/`。

## 版本预览页 /v2/ + 逻辑工具 + 地址链路 + 计时器（续十八，2026-12-28 晚 17:16 / 18:05 UTC 用户反馈）

用户 17:16「测试页应该和正式页基本一样，然后多了数对之类的工具，路径应该是版本号，而不是 test 这个字段」+ 18:05「加上时间记录，时间可以暂停」。

- **路径 `/test/` → `/v2/`（版本号）**：`web/build.mjs` 不再构建独立开发页（`web/dev/` 已删除，旧 `dist/test/` 不再产出）；构建后把正式页同一套产物复制到 `dist/v2/`（`index.html` / `app.js` / `styles.css` / `changelog.html` / `version.json` / `site.webmanifest` / `icons/` / touch 图标）。`web/src/app.js` 按 `location.pathname` 是否 `/v2/` 启用版本预览能力（`IS_V2`）；根 `404.html` 把 `/v2/<地址...>` 深链转到 `/v2/?addresses=<地址...>`，旧 `/test/<地址...>` 也重定向到 `/v2/`；`dsh/plugins/sudoku-board/lib/test-chain.mjs`、`/sudoku-test` 命令与测试链接全部改 `/v2/`（旧 `/test/` 形式仍可解析，便于旧链接）。
- **页面 = 正式页同款 + 逻辑工具**：`/v2/` 复用同一套 `App`：顶栏（随机一题 / 更新日志 / 说明 / 导出记录 / 导出状态 / 导入题目 / GitHub）、关卡选择器（70 题 + 做过/进度）、导入/导出/更新提示、`BoardCard` 棋盘/工具条/时间轴/草稿/进度全部一致；差异只有：品牌旁「v2 预览」角标；**「工具」页签（快捷键 `G`，默认打开，排在页签最前）** + 右侧「逻辑工具」面板（9 组 18 个：单数 排除法/唯一余数；数对/三数对/四数对；区块排除法；X翼/三剑鱼/水母；带鳍鱼；XY-Wing/XYZ-Wing/W-Wing；单数链/XY链；简单着色；唯一矩形/BUG+1）；顶部地址链路条。
- **逻辑工具交互**（`BoardCard` 新可选 prop `logicTools = { groups, runTool }`，仅 `/v2/` 传入；`runLogicTool` 来自 `lib/logic-tools.mjs`）：工具页签里点盘面**候选数字**多选（蓝框 `data-sb-tool-cand`；不选 = 整盘查找；点格子空白只选中该格、高亮保持；Escape / 0 / 退格 / 清空所选 清空；数字键 1–9 只切高亮、不编辑盘面）→ 点面板工具运行。**命中**时在**同一条统一历史节点**里：（a）给无候选标记的空格补全合法候选（与检测器 `autoCandidates:'missing'` 同规则；不覆盖已有候选/用户标记）、（b）`removeOnly` 删候选、（c）`fill` 填数（自动清同行/列/宫候选）、（d）`pruneEditorAnnotations` 剪失效的链/候选色/双色/ALS；节点文案 `逻辑工具：<工具> → 删 …/填 …（补全缺失候选 N 格）`（可撤销/回看/灰色未来节点正常）；命中模式格紫框（`data-sb-tool-pattern-cell`）；结果框 `data-sb-tool-result` 显示命中技巧（聚合工具列出具体命中的，如 `数对 → 显性数对、隐性数对`）、删/填清单与逐条 why；**未命中 / 不在所选候选**（`elsewhere`：提示盘面其它位置找到哪些）只解释、**不改盘**、不记时间轴、选中候选保留；`inert` 成立但无可删/可填 → 紫框提示、不改盘；`miss`/`error` 结果框说明。
- **地址链路**：`/v2/Nx36/Nx34/Nx25`（404 → `/v2/?addresses=...`）或 `/v2/?addresses=Nx36%2FNx34%2FNx25`；链路条 = 题号 chips（当前高亮，如 `Nx36 · 三剑鱼灵感 · Nx36 · 当前`）+「‹ 上一题 / 下一题 ›」+ 输入框（`Nx36/Nx34/Nx25`）+「载入」；切换/载入时 `history.replaceState` 同步 `?addresses=`；选关器/随机一题仍可用（链路保留）；未知地址显示状态提示；输入框载入的题集若不含当前题 → 切到首个地址。
- **计时器**（正式页 `/` 与 `/v2/` 都有，棋盘上方 `.board-bar`）：显示本题累计用时 `mm:ss`（≥1h 为 `h:mm:ss`），加载即开始；「暂停 / 继续」：暂停期间不计时、再点继续接着累计；暂停态存 `localStorage['sudoku-board-web:timer-paused:v1']`（刷新后仍暂停，不偷偷继续）；每题用时按题存 `localStorage['sudoku-board-web:timer:v1']`（切题保存旧题 / 载入新题，刷新不丢）；选关卡片对已用时的题显示 `· 用时 mm:ss`（`data-timer-ms`）；`beforeunload`/`pagehide`/`visibilitychange` 落盘；暂停/继续有状态提示（`.status`）。桌面布局把 `.board-bar` 计入 `--workspace-h`（`--bar-h: 44px`）保持单屏不滚动；`/v2/` 右栏在棋盘右侧，超高时在栏内滚动（`overflow-y:auto`）。
- **手机更新条让位**：390×844 的 `qa` 约束「更新条 top ≥ 快捷行 bottom」在新增棋盘上方计时条后会失效（快捷行被下推 46px），故 ≤959px 且更新条在屏时 `.board-bar` 收起（`body:has([data-web-update-toast]) .board-bar { display: none; }`），关闭更新条后恢复；桌面不受影响（更新条在底部、字节不动）。
- **测试**：`web/scripts/tool-loop-check.mjs` 第 23 条 `testdev` 重写为 **`/v2/` 版本预览页 29 断言**：正式页 `/` 保持原样（8 页签无工具、顶栏齐全、计时器已在、未暂停）；旧 `/test/` 退役（fetch 404、404.html 接 `/v2/`）；`/v2/` 品牌角标/顶栏同款/9 页签默认工具/9 组 18 工具（id 与 lib 一致）/短标签/1280×900 单屏不溢出/右栏内滚；整盘 数对命中（补全 57 格候选 + 删 12 个 + 紫框 + 时间轴 + 撤销回 0 候选）；候选多选 + 不在所选 `elsewhere` 不改盘+不记节点 + Escape 清空；`Nx36` 全标选 7 候选 → 三剑鱼删 `r9c4:4`（候选 222）+ 撤销回 223；计时 2.3s 递增 / 暂停不变 / 继续接着累计 / 暂停刷新保持 / 选关卡片用时；链路深链 3 节点/下一题/上一题/chip/输入框载入/URL 同步；手机 390×844 无横向溢出；`web/test/test-chain.test.mjs`、`host.test.mjs` 改 `/v2/`（旧 `/test/` 兼容与重定向仍断言）；全量 **31 loops / 537 checks / 0 failed**；`ui-check --classic` 83/83；plugin 12 套件、web `npm test` 全过。
- **证据**（`artifacts/r18-v2/`）：`before-after.png`（Before = 线上 R17 `eb486dc5`：正式页无计时器 + 旧 `/test/` 开发页；After = R18 本地：正式页计时器暂停/继续、`/v2/` 正式页同款+工具面板、整盘 数对、Nx36 三剑鱼、链路下一题）；`before/`、`after/` 截图 + `results.json`；探针 `probe-r18.mjs`。
- **线上验证**：PR #46 合并 `4093866ffb2ab965877d37186981eead7ab30677`；deploy run `52276794015` 成功；线上 `version.json` = `4093866ffb2ab965877d37186981eead7ab30677`（2026-12-28 约 18:41 上线（live version `4093866ffb2a`））。线上 `--only testdev,quickkeys`：**48 checks / 0 failed**（quickkeys 19、testdev 29，`artifacts/tool-loop/live-r18-loops.json`）；线上 `probe-r18`（`/` 计时器 + `/v2/` 工具/链路/三剑鱼/下一题）复测见 `artifacts/r18-v2/live-after/`。

## 信息行快捷键重排（Z/X/C/V/B）+ 删候选不取消选中 + 双色颜色对选中蓝高亮 + 链/候选色点空白=选中该格（续十七，2026-12-28 晚 17:14–17:39 UTC 用户反馈）

用户 17:14「撤销、双值、自动1、多选、重做，这几个快捷键 z x c v b」+ 17:17「删除候选数，不要触发当前选中格子的 unfocus」+ 17:35「“双色”工具，我选其他颜色对没有触发蓝色高亮呢？要用了这个颜色，才会高亮一下…选中和没选中的UI永远做不对」+ 17:37「“链”这个工具也有问题，我点候选框空白的地方，“高亮”的数字直接没了」+「我点空白处，应该是选中该格子才对」+ 17:39「“链”这个点空白取消“高亮”的bug是怎么引入的呢？」。

- **快捷键（`87-board-card.js` keyHandler + `75-render-ui.js`）**：信息行 5 个快捷操作按用户指定重排：**Z 撤销（不变）/ X 双值（原 B）/ C 自动1（原 N）/ V 多选（新增）/ B 重做（新增）**。5 个按钮都带 `data-sb-quick-key` 角标 + `aria-keyshortcuts`（多选 V、重做 B 新增角标与快捷键，padding/角标样式同其它按钮）；提示行写 `Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做`。**XY 高亮从 X 让位到 Y**（高亮页签内 `Y` 开关 XY，X 现在任何工具下都是双值）；旧 `N` 不再开自动1、`B` 不再是双值。`B` 重做仍单击一次 = 时间轴末尾追加「重启」并回题目最初（撤销记 `撤销：重启`），在题目最初按 B 不动作；`X`/`C` 全局开关键任意工具可用，`V` 切换多选；帮助弹窗 / 宿主提示 / README / SKILL 同步。
- **删候选不取消选中（`87-board-card.js`）**：删掉原 `syncSelectionAfterEditorChange` 的「失去高亮候选 → 移出选区」规则（续十/续十二 补 的蓝底退场实现）。现在单格删、点候选按钮删、多选批删、清空、只删 ON、自动1 侧效应清候选、撤销/回看……删掉高亮候选后**选中格仍选中**（选中蓝底 + 选中框 + 工具条不收），不再自动取消选中；高亮底只渲染在**未选中的同数字候选格**（`hlTintList` 按当前候选重算），候选删掉后自然退场，其它仍含该数字的格保持高亮；选区只由显式选择 / Escape / 高亮切换（多选时）/ 重做改变。
- **双色颜色对选中蓝高亮（`web/styles.css` + `75-render-ui.js`）**：根因 = 网页 `styles.css` 的选项白底规则带 `!important`，盖掉了客户端内联的选中背景；而蓝底规则绑的是 `aria-pressed`（= 已设起点/网显示中）→「选中」不亮、「用了这个颜色」才亮。现在拆开：**选中（`data-sb-two-active=true`）= 浅蓝底 `#edf2ff` + 蓝字 `#1b46b5`**（与其它工具选项/快捷按钮同套蓝；未设起点也立即亮、hover 不洗白）；**显示中但未选中（`aria-pressed=true` 且非选中）= 白底 + 蓝边 + 蓝字**（次级状态）；DSH 卡片/侧栏选中=实心蓝（原样）、显示中未选中=蓝边+蓝字（新增）。
- **链/候选色点空白 = 选中该格 + 高亮保持（`87-board-card.js`）**：删掉原「`glyphTool && 高亮激活` → 点空取消高亮+清选区」分支（12-27 白天 PR #28「高亮切换交互修复」引入；双色续六/续十四已改成选中该格+高亮保持，链/候选色遗留未同步）与棋盘空白边距的取消分支；现在三个字符工具统一：**点格子空白 = 正常选中该格（蓝），高亮 sticky 不取消；点棋盘空白边距保持高亮+选区；点已填格照旧切/关高亮；只有点候选数字才做工具动作**；反馈文案「已高亮数字 N（再点该格取消；可点候选数字，点空不取消高亮）」/「链：点候选数字连链…点格子空白只是选中该格、不清高亮」。
- **测试**：`candhl` 重写（21 checks：单格/点按钮/多选/清空/只删/自动1 侧效应删高亮候选 → 选区保留、高亮底退场；撤销恢复候选 + 高亮底面 + 选区仍在）；新增 `quickkeys`（19 checks：5 按钮角标/aria/文字、提示行、Z/X/Y/C/V/B、旧 N/B 失效）；`two` 10→**13**（进入双色即见选中蓝、点未设起点的颜色对立即蓝、选中 vs 显示中不混）；`hlsw` 115 改写（链/候选色点空=选中该格+高亮保持、棋盘边距保持）；`toolkeys` 7；全量 **31/31 loops，538 checks，0 failed**；`ui-check --classic` 83/83（多选/重做按钮文字断言接受 `多选V`/`重做B` 角标）；plugin / web `npm test` 全过。
- **证据**（`artifacts/r17-shortcuts/`）：`before-after.png`（Before 线上 `b7f45479` / After 本次 R17；信息行 5 按钮角标 Before 撤销Z/双值B/自动1N/多选/重做 → After 撤销Z/双值X/自动1C/多选V/重做B；删高亮候选选区变化对比；快捷键按键结果表）；`pair-blank-before-after.png`（双色颜色对：点未设起点的深绿旧=白/悬停灰无蓝 → 新=浅蓝底+蓝字；显示中未选中=白底+蓝边+蓝字；链/候选色点候选框空白：旧=高亮清 0+选区空 → 新=选中 r2c1+高亮仍 22 节点）；原始 JSON `pair-blank/before|after/results.json`、`before|after/results.json`；探针 `probe-r17.mjs`、`probe-r17b.mjs`。
- **线上验证**：PR #45 合并 `eb486dc5eadaa228da6a2fefceef46a8467db6be`；deploy run `52271581836` 成功；线上 `version.json` = `eb486dc5eadaa228da6a2fefceef46a8467db6be`（2026-12-28 18:08 UTC+8 左右上线）。线上 `--only quickkeys,candhl,toolkeys,two,hlsw`：**175 checks / 0 failed**（candhl 21、two 13、toolkeys 7、quickkeys 19、hlsw 115，`artifacts/tool-loop/live-r17-loops.json`）；线上 `probe-r17` / `probe-r17b` 复测见 `artifacts/r17-shortcuts/live-after/`、`pair-blank/live-after/`。

## 已知边界

- **`/v2/` 与正式页的关系**：逻辑工具目前只在 `/v2/` 版本预览页（正式页 `/` 仍无「工具」页签）；两者共用同一份 `app.js`/`client.js`/本机进度与草稿（同题同草稿）；旧 `/test/` 已退役（深链 404 会跳到 `/v2/`）。`/v2/` 的 9 组 18 工具仅经典盘（导入的也是经典 9×9）；逻辑工具「整盘查找」命中时会把无候选标记的空格自动补全合法候选（与检测器同规则，不覆盖已有候选），并记在同一条历史节点里；不生成旧 `/test/` 的 ghost 划线（改用紫框 + 结果框清单）。
- **计时器**：只记录每题累计用时并保存本机；没有单题清零/重置用时按钮、没有历史最佳/多次记录、没有「完成即自动停表」（做到哪算到哪，暂停由你手动点）；倒计时/限时模式未做。
- 只支持经典 9×9（固定 3×3 宫）；不支持混沌/变体/拼图/杀手等 sudoku.coach 其他模式（错误提示会说明）。
- 导入只取 `givenDigits`（题面）；不会载入 sudoku.coach 里的用户进度、候选、着色。
- 内置 70 题答案/逐步提示不显示在网页里；本页没有 `分析/提示` tag 按钮（那是 DSH 聊天侧的能力）。
- 奇趣 10 题是「技巧看点精选」而不是新难度档：难度点同炼狱显示 5 点，但其中几道（③⑤）体感约宗师–地狱；选关可按「奇趣」筛选一次看完 10 道，建议从 ① 全明星开始（0 区块排除、0 XY链），④ 剑鱼八步全明星 / ⑨ 22 给定最特别，⑩ 带鳍水母压轴（14 步）。
- 硬核 40 题（Nx46–Nx85）按用户默认「全标 + 双值 + 自动1」开局验收：自动落子后已知数 25–31（留 50–56 格），0 步基础染色；难度点显示 **6 点**（品红）以区别于 5 点的奇趣/炼狱。第一弹 10 题（Nx46–Nx55）8–15 步硬技巧，其中 ⑩ Nx55 是 15 硬招/25 步 Boss，③ Nx48 自动1 只填 1 格（25 已知）最冷开局；第二弹 10 题（Nx56–Nx65）8–12 步硬技巧、6–9 类、1–3 条 XY链，⑪ Nx56 同为 K=25（自动1 只填 1 格），⑭ Nx59 带鳍水母 + 九类十二步，⑯ Nx61 带鳍水母 + BUG+1 收尾；两批都是「默认流程下真会卡住」的硬核批。
- 未做 SVG 导出/分享链接/自定义题目命名；如需要可另加。
- 关卡选择器当前为「按难度筛选 + 做过筛选 + 自动多列网格 + 弹窗内滚动」；题目规模继续增大（如 50+）时可再加搜索框/收藏/最近练习；自定义题目前只有 1 个槽位（再次导入会覆盖）。
- 「做过」标注按当前本地进度（`edited`）计算：重做回到题目最初或撤销回初始态会移除标注；没有手动清除全部标注的入口（清 `localStorage['sudoku-board-web:progress:v1']` 即可）。
