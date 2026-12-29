# 续三十三（R33）证据与说明：长 grouped 链 + 10 道有趣硬核新题 + Nx58 5/7 强链环 / r6c3 异数环 + 产品测试修复

> 日期：2026-12-29 傍晚（16:53–17:26 用户反馈 + 产品测试 agent）
> 本批用户来源：16:53「grouped 单数链只做 3 链这个需求修改一下，用户画的 grouped 链不需要限制 3 链」；16:46/16:48「再出 10 道硬核题目…尽量还是有趣一点，不一定强制 7+」+「7 分以上都是什么题目 / 热门数独网站推荐」；17:17 Nx58 `ba23e814`「r1c8 和 r4c8 这两个 57 相关的强弱环没有识别出来」；17:26 Nx58 `c5d1c3a9`「r6c3n5 和 r6c3n1 组成了异数环，但删数逻辑又错了，r6c3n2 和 r6c3n9 可以删除」；16:54「M/S-Wing、VWXYZ 不加了」；16:45「安排产品测试 agent 用真实鼠标 + 逻辑工具把题全部做完找 bug」。
> 证据图：`artifacts/r33-hard3-rings-toolbar/r33-before-after-1.png`（Before=线上续三十二 `584ff9bef9df` / After=本批）。分项截图：`before/`、`after/`、`live-after/`；探针：`probes/`；产品测试报告：`product-test/`；日志：`logs/`。

## 1. 本批改动（代码/数据/文档）
### 1.1 grouped 单数链不再限 3 链（`dsh/plugins/sudoku-board/lib/techniques.mjs` + `logic-tools.mjs`）
- 需求：用户画的 grouped 链不限于 3 链。实现：`groupedSingleDigitChains` 支持 3/5/7/9 链（强-弱交替、首尾强链；端点可为单格或同数字组），**从所选格聚焦搜索**（只搜含所选候选格的起点/终点，且两端都须落在所选格，分组端点选其格即可）；上限 9 链、每个数字 ≤12 条、收集 ≤40 条后按链短优先。整盘 `find` 不跑分组链（无选区不报）。
- 例（用户 Nx57 状态 `a635c6d5`）：选 `r4c2:9 + r9c5:9` → 除 3 链 `r4c2 = r4c6 - {r7c6,r8c6} = r9c5` 外，也命中同端点 5 链 `r4c2 = r4c6 - r5c4 = {r2c4,r3c4} - r3c5 = r9c5`（仍只删 `r9c2:9`）；选 `r4c2:9 + {r7c3,r8c3,r9c3}:9`（5 链分组终点）→ `r4c2 = r4c6 - {r7c6,r8c6} = r9c5 - r9c2 = {r7c3,r8c3,r9c3}` → **删 `r5c3:9`**；只选 `r4c2:9`、或只选中间格 `r4c2:9+r9c2:9`、或错数字 → 不硬凑。候选/选格皆可；`match`/fast-think 路径也传选区（`selectionCells`）。
- 性能：聚焦后 40 题各取 2 空格选区基准总计 ~2s（单题 <150ms）。

### 1.2 10 道新题「硬核第三弹」Nx66–Nx75（`puzzles/hard3-bank.json`、`web/src/puzzles-extra.js`、`web/src/se-ratings.js`）
- 网页内置 40 → **50 题**；硬核 20 → **30 道**（Nx46–Nx75）；SE 参考分范围 4.5–6.7 → **4.5–9.9**。
- 7 道有趣逻辑硬核（5.4–6.8，各不同主看点）+ 3 道 7 分以上示例：
  | ID | 标题 | SE | 给定 | 看点（主） |
  |---|---|---|---|---|
  | Nx66 | 硬核练习 ㉑ | 5.4 | 24 | 带鳍剑鱼（+UR2、WXYZ翼×3、XYZ翼、带鳍X翼、双线风筝、W翼） |
  | Nx67 | 硬核练习 ㉒ | 5.4 | 25 | WXYZ翼领衔 8 类（+剑鱼、带鳍剑鱼、带鳍X翼、X翼、XYZ翼、双线风筝、W翼） |
  | Nx68 | 硬核练习 ㉓ | 5.6 | 24 | BUG+1 收尾（+Y翼×2、双线风筝、W翼、WXYZ翼×2、X翼） |
  | Nx69 | 硬核练习 ㉔ | 6.0 | 24 | X链压轴（+双线风筝×2、带鳍X翼、X翼、Y翼、W翼、WXYZ翼×2） |
  | Nx70 | 硬核练习 ㉕ | 6.6 | 24 | 第二类唯一矩形 + 带鳍剑鱼 + XY链×2 |
  | Nx71 | 硬核练习 ㉖ | 6.7 | 24 | 摩天楼 + 强链环×2 + XY链×2 |
  | Nx72 | 硬核练习 ㉗ | 6.8 | 24 | 强链环领衔 9 类 12 步 |
  | Nx73 | 硬核练习 ㉘ | **8.5** | 24 | 7+①·单次强制链（前缀 13 步逻辑后卡死） |
  | Nx74 | 硬核练习 ㉙ | **8.5** | 24 | 7+②·单次强制链（前缀 12 步逻辑后卡死） |
  | Nx75 | 硬核练习 ㉚ | **9.9** | 25 | 7+③·回溯（前缀 7 步逻辑 + 1 次强制链 + 2 分支） |
- 7+ 含义：**我们的 SE 参考分里 7+ = 强制链 8.5 / 回溯 9.6–11.9**（现有逻辑阶梯不含 AIC/强制链求解器；Nx73/74/75 无法由纯逻辑阶梯解完，SE 回溯得同解）；Sudoku Explainer 官方口径 7.0+ 通常也是 X-Cycles/AIC/forcing chains，8.x forcing nets，9+ extreme。
- 复核：唯一解（独立回溯计数 10/10 = 1）；仓库 `solver.js` 10/10 同解；`seRate` 与候选 `se` 10/10 精确相等；逻辑 replay（findAllTechniques + 自动单数级联）10/10 终盘一致、不删真解数字；与 Nx25–Nx65 无重复；`puzzles-extra.test` 守卫（20 题、白名单字段、无答案/路径泄露）。
- 后台：`puzzles/hard3-bank.json` 含 solution/path/stats/focus（**不进网页包**）；`Nx73–Nx75` 的 `path` 是卡死前逻辑前缀（不是完整逻辑解；完整 SE 序列在 `stats.seTechniques`）。

### 1.3 Nx58 的 5/7 强链环（`ba23e814`）
- 用户盘面：列 8 的 5 与 7 都只出现在 `r1c8`、`r4c8`（两数字同单元共轭 + 同格互斥）→ 2 格双数字强链环（等价隐性数对）。
- 修复：`detectStrongRing` 新增「2 格双数字强链环」（两数字在同一单元都只出现在同样两格；用户画了这两格之间的有效强链、或两格都在所选格内时命中）→ 删两格内其它候选 `r1c8:2、r4c8:8`。整盘无用户线索不主动报环（由隐性数对负责，不重复）；`数对` 按钮也命中 隐性数对 同删数。
- 用户场景（3 条链 + 残留选区 `r2c6,r9c4`）Before（线上 R32）：`数链` **未命中**；After：`数链` **命中 强链环，删 r1c8:2、r4c8:8**（`before/S1-ring57.png` vs `after/S1-ring57.png`）。

### 1.4 Nx58 的 r6c3 异数环（`c5d1c3a9`）
- 用户盘面：选 `r6c3:5 + r6c3:1` 构成强-弱交替闭环（例：`r6c3:5 = r3c3:5 - r3c3:9 = r3c9:9 - r3c9:5 = r1c8:5 - r1c8:7 = r4c8:7 - r4c1:7 = r5c1:7 - r5c1:1 = r6c3:1 - r6c3:5`，另有 8 节点等长/变体环）；`r6c3:5` 与 `r6c3:1` 异色 → 格内其它候选 `r6c3:2、r6c3:9` 可删（连同 `r4c6:7、r5c1:8`）。
- 修复：`logic-tools.mjs` 新增 `findAicRingMatches`（异数环 / AIC 环 / 连续强弱环）：从用户选中候选出发找强-弱交替偶环（强边 = 双值格 / 同数字共轭对；弱边 = 同格任意两候选 / 同数字互见；环长 ≤16），A/B 异色，删同时看见两色的候选。仅在「同一格选了 ≥2 个候选且该格候选 >2」时启用；强链环/X环已有活动删数时不抢答；选中待删候选（如 `r6c3:2`）仍认；只选待删候选不硬猜。
- Before（线上 R32）：`数链` 只报 **X环（偶环）成立但无可排除**，`r6c3` 仍 `[1,2,5,9]`、无删数；After：`数链` **命中 异数环，删 r4c6:7、r5c1:8、r6c3:2、r6c3:9**（`r6c3` 只剩 `[1,5]`）。见 `before/S2-ring-r6c3.png` vs `after/S2-ring-r6c3.png`、`r33c-probe-*.json`。

### 1.5 产品测试 agent + 修复（5 个 agent，真实鼠标 + 逻辑工具）
- 干净重跑（固定 CDP 端口、单隔离）：`play-a` Nx25–Nx34 **10/10**；`play-b` Nx36–Nx44 **9/9**（Nx35 不在网页内置）；`play-c` Nx45–Nx54 **10/10**；`play-d` Nx55–Nx65 **11/11**（Nx57 第 21 步被下面 BUG-1 拦下，用状态导入单独验证末步 WXYZ + 自动1 41 格 → 81/81；修后同一路径应不再拦）；合计 **40/40 题解出、0 错删真解数字、0 错填**；`adversary` 1512 组随机选区 × 6 家族对照真解 **0 非法删数/填数** + 58 场景/552 断言专项。
- 发现并修复：
  1. **BUG-1（P1）工具面板跳动 → 真实鼠标点错工具/丢点击/读旧结果卡**：反馈 3s 自动消失（note 17↔99px）、结果卡出现（+92px）、时间轴增长使垂直居中的右列上移 33–46px（如点鱼→落 ALS/唯一解；点翼→落空容器）。修复：桌面（≥960px）右列改为与棋盘顶对齐（`web/styles.css`：panel `align-items:flex-start`、right-col `align-self:flex-start`），工具栏/选项/按钮 y 坐标稳定；下方 note/结果卡/时间轴只向下生长。验证：`logs/jump-repro-r33.log`（`cardTop 104→104`，fish/wings/unique/als 坐标在反馈消失前后完全一致；Phase B off −70/−55/−45 均正常「翼 miss」）；Before 证据 `product-test/evidence/play-d-B-off30-wrong-tool.png`、`play-d-Nx57-s20-mismatch.png`、`play-a-Nx27-s12-mismatch.png`、`play-c-wrong-tool-fish.png`。
  2. **BUG-2（P2）旧结果卡不随撤销/重做/回看/手动编辑/新选区/切页签失效**：修复：`commitHistory`（普通编辑）、`restoreHistory`、`handleUndo`、`handleReset`、切出工具页签时 `setToolResult(null)`；开始新选区（非空）时清空；命中后自动清空选区不误清结果卡。验证：play-d/play-a/play-c 复核（另见 `product-test/evidence/play-a-stale-after-undo.png`、`play-c-stale-result-card.png`、`adv-stale-result-on-digit-tab.png` Before）。
  3. **BUG-3（P2）数链选整条 X链被 XY链 顶替、漏删 `r4c1:4`**（Nx55 s16：选 `r1c8,r2c5,r2c9,r4c8,r5c2,r5c5`）：chains 评分对「模式格全在显式选区」加 full-cover 权重（+3000）→ 现在报 X链 删 `r4c1:4、r4c9:4、r6c9:4`（均合法）。测试 fixture `web/test/fixtures/r33-nx55-xchain-step.json`。
  4. **BUG-4（P1）选格为主 + 顺手点格内错候选 → 数链从命中变 inert/miss**（如选摩天楼 4 格又点 `r1c9:4`）：`strictInstanceOk` 链分支在「显式选格 ≥2 且覆盖模式/待删格」时把格内错候选当无关多选容忍；R20 纯选错数字（没有选格）仍 miss。
  5. **BUG-5（P2）切题/导入 toast 遮住第 9 行并吞点击 ~4.6s**：`.status` 加 `pointer-events:none`（纯提示文本点击穿透到棋盘）。
  6. **2 格强链环 + 异数环**：见 1.3/1.4（同时是用户 17:17/17:26 反馈）。
- 仍待处理/已知边界（产品测试报告有 repro，本批未改；不阻塞交付）：
  - `play-b` PB-1：WXYZ 加选待删格后删数只减不增（`strictInstanceOk` WXYZ `own` 单实例校验；Nx36 s0 可复现）；PB-2：多实例/多技巧并集多删但全部合法（需产品定调）；PB-3：Nx35 不在网页内置（已在地址/帮助文案写明 `Nx25–Nx34、Nx36–Nx75`）。
  - `adversary`：显性四数组选 4 格被报成三数组（`elimExp*1000` 与子集优先的评分边界）；强链环点节点候选被异数链抢先（漏 `r8c1:5`）；无选区+注释的提示文案；刷新后 toolCands 不保留；W-Wing 先选两空翼再点已填格会按规格切高亮/取消多选（属规格，需先选已填格或 Ctrl 点）。
  - 5 个 agent 的原始报告（含复现步骤/截图/已核对非 bug 清单）：`product-test/{play-a,play-b,play-c,play-d,adversary}.md`。
- 测试事故与纠正（如实）：首轮并行跑时 5 个 agent 的 CDP 调试端口随机落在 18800–18999 发生撞端口 → 两个 driver 共用同一 Chrome 页面互相点击/导航，出现「鱼→ALS」「唯一解顶替翼」等假异常；play-d 首先定位。已把 harness 默认端口改为 `20000+pid%20000` 并让各 agent 用固定独立端口（19101–19105）重跑；旧随机端口轮全部作废（保留在报告「污染/版本备注」），干净轮重跑后除上面的真 bug 外均 0 anomaly。

## 2. 改动文件
- `dsh/plugins/sudoku-board/lib/techniques.mjs`（长 grouped 链聚焦搜索 + 2 格双数字强链环 + `selectionCells`/`match` 传选区）
- `dsh/plugins/sudoku-board/lib/logic-tools.mjs`（chains full-cover 评分、选格+错候选容忍、AIC 环 `aic-ring` / 异数环、`TECH_SHORT`、`ringLike`）
- `dsh/plugins/sudoku-board/src/87-board-card.js` + 重建 `dsh/plugins/sudoku-board/client.js`（旧结果卡清理；选区新签 effect）
- `web/styles.css`（桌面右列顶对齐；toast `pointer-events:none`）
- `web/src/app.js`（50 题/30 硬核文案、Nx66–Nx75、地址范围文案）、`web/src/update-notes.js`（续三十三）
- `web/src/puzzles-extra.js`（20 题，生成脚本改读 hard2+hard3 bank）、`web/scripts/gen-puzzles-extra.mjs`、`web/scripts/gen-se-ratings.mjs`、`web/src/se-ratings.js`（50 题 4.5–9.9）
- `puzzles/hard3-bank.json`（新题库，含答案/路径，不进网页包）；`web/scripts/tool-loop-check.mjs`（picker 50/30/Nx75/SE；alswxyz 5 链）
- 测试/fixtures：`web/test/logic-tools.test.mjs`（续三十三块）、`web/test/puzzles-extra.test.mjs`（20 题/第三弹）、`web/test/se-rating.test.mjs`（50 题/7+ 示例）；`web/test/fixtures/{r33-ring-state,r33-ring2-state,r33-nx55-xchain-step}.json`

## 3. 验证（本批实际跑的命令与结果）
- `cd web && npm test`：**EXIT 0**（含 logic-tools 续三十三块、logic-selection matrix 79/79、puzzles-extra 20 题、se-rating 50 题、classic 等）；日志 `logs/r33-web-npmtest.log`。
- `cd dsh/plugins/sudoku-board && npm test`：**EXIT 0**（build/host/backtrack/classic/lint/等）；日志 `logs/r33-plugin-test.log`；`client.js` 已重建 606260 bytes。
- E2E：最终构建（含 BUG-2 client 修复）`--only testdev` 37/37、`--only update,picker,update` 等 target 全过（`logs/r33-e2e-targeted.log`、`logs/r33-e2e-testdev.log`）；全量 `node web/scripts/tool-loop-check.mjs`：**38/38 loops · 692 checks · 0 failed**（`EXIT=0`；`logs/r33-e2e-full.log`；picker 17 含 Nx75 载入 25 给定+硬核筛 30 张；alswxyz 14 含 5 链；`update` 21、`testdev` 37、`v1tools` 32、`hlsw` 106、`hlclick` 57…）。
- 探针：`probes/`（Before=线上续三十二 `584ff9bef9df`；After=本地 R33；live-after=最终线上）。
- 线上验证：见 §4（live-after 截图/`logs/live-probe.log`）。
- **限制**：Before/After 拾取了用户两条 Nx58 导出（`ba23e814` 17:17 完整导出；`c5d1c3a9` 17:26 状态 JSON）；后者为 17:26 时刻状态，非完整时间轴；用户 `ba23e814` 导出被飞书 20035 字截断（`timeline` 只到 i=41），`history`（61 节点）完整；盘面合法性以当前盘 + 真解核对（34 值全等于真解、givens 未动、无 stale 候选；历史中的删数/填数逐条核对未删真解数字）。
- 产品测试覆盖面：真实 Chrome + 真实鼠标（CDP Input）逻辑做题 Nx25–Nx34 / Nx36–Nx65 全 40 题（干净轮）；每个工具命中/删数/填数均与本地检测器 & 真解核对；另含空选区、错数字、错工具、多选/已填格/给定格、撤销/重做/回看/刷新、自动1 并入、双值/双色/ALS/带鳍鱼/翼/链/异数环专项与 1512 组 fuzz。

## 4. 线上信息（发布后回填）

- PR [#61](https://github.com/penglingwei/sudoku-board-dsh/pull/61) 合并：merge commit **`26a8e55f37ea50f001f2b0f5fbcebd2b2068140e`**（18:01 CST）→ deploy run [`52496660581`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52496660581) **success** → 线上 `version.json` **`26a8e55f37ea`**（18:13 CST 起）。本次 docs-live 提交后线上版本号更新为该文档提交，运行行为与 `26a8e55f37ea50f001f2b0f5fbcebd2b2068140e` 相同。
- Live 复测：`PROBE_BASE=https://penglingwei.github.io/sudoku-board-dsh/ PROBE_TAG=live node probe-r33.mjs` 与 `node probe-r33c.mjs`（`live-after/`、`logs/live-probe.log`、`probes/r33*-probe-live.json`；**5/5 与本地 After 一致**）：
  - ① grouped 长链：选 `r4c2:9 + {r7c3,r8c3,r9c3}:9` → 数链命中 X链 5 链删 `r5c3:9`（Before 只删 r9c2:9）；
  - ② Nx58 5/7 强链环：`ba23e814` 盘（3 条链 + 选区 r2c6,r9c4）数链命中 强链环 删 `r1c8:2、r4c8:8`（Before 未命中）；
  - ③ Nx58 r6c3 异数环：选 `r6c3:5+r6c3:1` 数链命中 异数环 删 `r4c6:7、r5c1:8、r6c3:2、r6c3:9`（Before 只报 X环无可排除）；
  - ④ 选关：50 题 / 硬核 30 张 / Nx66–Nx75 / SE 5.4–9.9；
  - 与本地 After 逐项一致（Before 线上续三十二 `584ff9bef9df` 对照见 `r33-before-after-1.png`）。
- 线上 `changelog.html` 复核：`#c33`/续三十三/grouped/Nx66–Nx75/强链环/异数环/产品测试 均在；`待回填`/`__R33` 占位符 0。
- CI（deploy run `52496660581`）：web/plugin `npm test` 通过；`check:tools` 全量 **38 loops / 692 checks**，0 failed；`Publish to gh-pages` 成功；run **success**。
- 文档：本 artifact + root README / web README / plugin README / SKILL 11bc / changelog #r33 线上信息回填（docs-live 提交）；`live-after/`、`logs/r33-e2e-full.log`、`logs/live-probe.log` 入库。

## 5. 延伸：7 分以上题目 & 热门数独网站（回复用户用）
- 7+ 题目（按我们的 SE 参考分）：强制链 8.5（如 Nx73/Nx74：逻辑推进 12–13 步后卡死，需要「假设某候选成立 → 推矛盾」一次）或回溯 9.6–11.9（如 Nx75：1 次强制链还不够，需要 2 个分支回溯）。它们通常不是「某一个漂亮技巧」，而是「逻辑工具用尽后的分岔搜索」。
- Sudoku Explainer 口径参考：7.0–7.5 X-Cycles/AIC/forcing chains；8.0–8.5 forcing chains/nets；9.0+ extreme（多分支/试数）。
- 热门网站（基于公开资料与社区常见引用，未实时抓取流量排名）：
  - **sudoku.coach**（免费、现代体验；有 SE 风格难度评分与技巧教程；本项目的技巧目录大多对照它的教程）https://sudoku.coach/
  - **SudokuWiki**（sudoku-wiki.com；经典解析器/逐步提示，自家 1–11 难度分，适合看技巧原理）https://www.sudoku-wiki.com/
  - **sudoku.com**（Easybrain；最大众化的 App/网页，Easy/Medium/Hard/Expert 标签，适合日常刷题）https://sudoku.com/
  - **NYT Sudoku**（纽约时报；每日 Easy/Medium/Hard，界面干净）https://www.nytimes.com/puzzles/sudoku
  - **Reddit r/sudoku**（社区讨论、找难题、看别人怎么解）https://www.reddit.com/r/sudoku/
  - **HoDoKu / Enjoy Sudoku / SudoCue**（偏进阶玩家/研究者的开源或老牌求解器，支持自定义技巧集与难度评分）
