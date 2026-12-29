# 续三十二（R32）：grouped 单数链 + 同数字端点 AIC + ALS 完全自动化 + W-Wing 选区修复

> 2026-12-29 15:16–15:36 用户反馈（Nx57 盘 `a635c6d5` / `1bb81ed3`；Mefr ALS 夹具）。
> Before = 线上续三十一 `3957127d97be`（15:21 CST 起；R31 最终 live）；After = 本地续三十二 `3957127d97be-dirty`。

## 1. 用户消息（thread `feishu:oc_7c987747e739324b3b06d0a4cc3f4468:omt_184ba390a20e9c91`）

- **15:16**（`om_x100b7c01aaf054acb2c64c2a34aa9fe`）：Nx57 画了强弱链，问「怎么没找出来这个 9 的 grouped 单数链呢？请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。」
- **15:21**：「ALS还是会跳转到 ALS 自己的子页面吗？ALS 不是说自动组成 ALS 了吗？」
- **15:27**：「可以，grouped加上，但是染色也能判断出来冲突，说明非grouped的异数链也可以判断出来矛盾9，你看看这个路线为什么也没成功」
- **15:28**：「als 就完全自动化，不要跳转到 A/B/C 三组，ALS要求用户把所有格子都选上，无法拆分出A B C就判定失败」
- **15:31**（`17776baedfca78ad16e2a7e341bd30fd`）：「BUG反馈，r3c2 和 r5c3 组成的 w-wings 没判断出来」+ 网页版导出盘面 `1bb81ed3`（导出文本在飞书被截断到 20035 字符，但 values/candidates/givens/selection/twoNets/candColors 完整；已还原为 `web/test/fixtures/r32-wwing-state.json`）。
- **15:36**：「整体框架是搭起来了，但是“逻辑”工具每个工具都需要很多的细节，需要通过测试来保证准确性，既要猜出用户的想法，又不能做得太过，太自作聪明。」

## 2. 修复内容

### 2.1 W-Wing 选区修复（`lib/logic-tools.mjs` `strictInstanceOk` wings 分支）
- **现象**：用户选 `r1c5`(已填 3) + `r3c2` + `r5c3` 点翼 → miss；检测器本身已算出 W-Wing（`r3c2`、`r5c3` 都是 `[3,5]`；3 的强链 `r9c2–r9c3` 行9 或 `r3c1–r6c1` 列1 → 删 `r1c3:5`）。
- **根因**：R28/R30 的严格翼匹配把 `explicitCells` 里不在 `wingAgg` 的格一律否决（防 W 翼顶替摩天楼），但 `r1c5` 是**已填格**（无候选、不可能是翼的格），被误当无关格。
- **修**：`strictInstanceOk` 新增 `filledCells`（调用方由 `state.values` 构造）；wings 分支的 `expSel`/`wingExplicit` 先滤掉已填/给定格；**无关的未填格仍否决**（`r9c9` + r3c2 + r5c3 → miss）。WXYZ 分支同时要求「至少有一个显式未填格且 4 格模式全在」——否则无显式格时会把长度检查跳过，让 WXYZ 借注释顶替 W 翼（`logic-selection-matrix` bug2 `r4c8+双色网` 回归）。

### 2.2 分组单数链（Grouped X-Chain）自动识别（`lib/techniques.mjs` `groupedSingleDigitChains` + `detectXChain`）
- 节点可为单格或同数字的一组格（2+ 格）；强链 = 两端互不重叠、合起来覆盖某单元里该数字的全部候选（组↔单 / 组↔组；同一单元候选拆成互补两组）；弱链 = 两端每格互相看见。
- 只查 **3 链**（强-弱-强）；端点可为单/组；删「同时看见两端所有格」的该数字候选。
- **只在有选区 / 逻辑工具严格模式启用**（`board.includeGrouped`）：`detectTechnique` 见 `options.includeGrouped` 或非空 `options.selection` 时置位；`logic-tools` 严格显式路径传 `includeGrouped: true`；整盘 `find`/无选区不主动报分组链（避免一次报一堆、也保持整盘单数链结果不变）。
- 用户例：选 `r4c2:9` + `r9c5:9`（候选或格）→ X链命中 `r4c2 = r4c6 - {r7c6,r8c6} = r9c5` → 删 `r9c2:9`（只 1 个；不自动扩展 5 链另删 `r5c3:9`）。错数字（`r4c2:7` + `r9c5:8`）→ miss。

### 2.3 同数字端点 AIC（异数链）（`lib/logic-tools.mjs` `findAicBetween` / `findAicMatches`）
- **根因**：`findAicMatches` 端点对过滤要求 `digitA !== digitB && cellA !== cellB`——`r4c2:9 ↔ r9c5:9` 两端同为 9 被直接跳过；X链又不支持分组 → 两条路都漏。
- **修**：允许**不同格**的任意端点对（含同数字）；同数字端点要求链里含异数字节点、且不能整条都是双值格（那是 XY链 的活，避免同一链重复报「异数链」）。`findAicBetween` 只在路径 ≥3 节点（强-弱-…-强）时接受目标；直接一条强链 A—B 不再提前终止 BFS。
- 用户例：`r4c2:9 ↔ r9c5:9` → `r4c2 9 - r4c6 9 - r4c6 4 - r1c6 4 - r1c6 5 - r3c5 5 - r3c5 9 - r9c5 9`（9→5→4→9；含用户画的 `r3c5:5—r3c5:9`、`r4c2:9—r4c6:9`）→ 删 `r9c2:9`。另一条 `r9c3:3 ↔ r9c5:9`（经 3→8→9）→ 删 `r9c3:9`。
- `chains` 家族选 `r4c2:9 + r9c5:9` → `matchedIds: ['x-chain','aic']`、`matchedNames: ['X链','异数链']`、删 `r9c2:9`（两条路同结论；UI 主报 X链 + 异数链并列出）。

### 2.4 ALS 完全自动化（`src/87-board-card.js`）
- `changeMode('als')`：classic 且无 ALS 标注时——
  - 无选区：只反馈「ALS：请先把 A/B/C 三组的所有格（或每格至少一个候选）选上，再点 ALS 自动推断；拆不出 A/B/C 三组就判定失败（不再手动分组）」，**留在原页**；
  - 有选区：`inferAlsXyWing`；成功 → 落标注并进入 ALS 视图（annotation + `als:hide/A/B/C/X/Y/Z/目标/清除` 图层开关）；失败 → 反馈 `ALS 判定失败：<原因>；需把 A/B/C 三组的所有格都选上…`，**留在原页、保留选区、不改盘**。
  - 不再调用 `setAlsBuild`，不再跳 A/B/C 三组构建器（`als:group:*`/`als:generate`/`als:clearDraft`/`als:cancelBuild` 运行时不再出现；旧构建器组件与测试辅助仍保留作内部/兼容，但无入口）。
- 无标注时 `mode==='als'` 的 effect 对 classic/chaos 都退回 `fallbackMode`（tools）；`handleAlsClear` 清除后也退回上一工具页并提示「再选好 A/B/C 三组所有格后点 ALS 可重新推断」；撤销/重做使标注消失时同样回退（不留在 ALS 页变构建器）。
- 成功后的 A/B/C 选项是**图层显隐**（不是分组）；回复中已向用户说明。

## 3. Before / After 证据

`r32-before-after-1.png`（1320×2606，真实 Chrome + 真实鼠标、1280×900；Before=线上续三十一 `3957127d97be`，After=本地 R32 `3957127d97be-dirty`）：

| # | 场景 | Before（线上续三十一） | After（本地续三十二） |
|---|---|---|---|
| ① | W-Wing：选 `r1c5`(已填 3)+`r3c2`+`r5c3` → 翼 | **未命中**（「所选候选组合不构成翼」）；W-Wing 被已填格否决 | **命中 W-Wing，删 `r1c3:5`**；候选 102→101；不是 WXYZ |
| ② | grouped 链/AIC：选 `r4c2:9`+`r9c5:9` → 数链 | **未命中**（「所选候选组合不构成数链」） | **命中 X链、异数链，删 `r9c2:9`**；候选 106→105；分组链 `r4c2 = r4c6 - {r7c6,r8c6} = r9c5` |
| ③ | ALS：只选 A 组 4 格 → 点 ALS | **跳进 A/B/C 构建页**（`als:group:A/B/C`、`als:generate`、`als:clearDraft`、`als:cancelBuild`） | **判定失败，留在工具页**（反馈 `ALS 判定失败：未识别到 ALS-XY-Wing…`；保留 4 格选区；无 `als:group`/`als:generate` 选项） |
| ④ | ALS：选 A/B/C 全部 16 格 → 点 ALS | 自动推断成功（notation 53、legend 2、A4/B6/C6、X=5 Y=9 Z=7,8） | 同样成功（成功路径不变；图层开关；清除/撤销回工具页；刷新保持） |

- `before/` 与 `after/` 各含 `W/G/F/A` 四张 1280×900 截图；`r32-probe-before.json` / `r32-probe-after.json` 为逐项读数（`activeTab`、`options`、`selection`、`notation`、`legend`、`cands`、`fb`、`result`）。
- 探针：`probe-r32.mjs`（真实 Chrome；Before 对线上 `https://penglingwei.github.io/sudoku-board-dsh/`，After 对本地 `web/dist`）。
- 备注：网页导入成功后的固定 toast（`.status`，底部约 4s）会盖住 `r9c5` 的候选点击；探针/E2E 已等 toast 消失再点（真实用户等 toast 消失即可；不是产品 bug）。

## 4. 测试

- `web/test/logic-tools.test.mjs`：新增续三十二块（12+ 断言）——W-Wing 含已填格 `r1c5` / 已填 `r1c1` 命中、无关空格 `r9c9` 仍 miss；分组链端点/选格/错数字/整盘 Nx34 不变；同数字 AIC `r4c2:9+r9c5:9`（X链+异数链，删 `r9c2:9`）与 `r9c3:3+r9c5:9`（仅异数链，删 `r9c3:9`）；Nx25 纯双值格同数字端点仍只报 XY链。`web npm test` 绿（含 logic-tools / logic-selection-matrix 79/79 / se-rating / solver 等）。
- `dsh/plugins/sudoku-board/test/classic.test.mjs`：绿（内部构建器 helper 与直接渲染测试保留；运行时不可达）。
- E2E（`web/scripts/tool-loop-check.mjs`）：`als` 7/7（自动推断/撤销/清除/刷新、无 `als:group` 选项）；`alswxyz` 14/14（C 不完整失败→补齐成功；F W-Wing 含已填格；G grouped 链）；`hlsw` 106/106、`hlclick` 57/57（ALS 不再是独立点击工具，从高亮矩阵移除）；`toolkeys` 13/13、`testdev` 37/37、`update` 21/21（续三十二更新说明 ≥6/≥4）；全量见 §6。
- 本地全量（`r32-e2e-full.log`）：**38/38 loops / 690 checks / 0 failed**。说明：首轮全量（`r32-e2e-full-firstrun.log`）为 37/38 loops、690 checks、1 failed——唯一失败是 v1tools 断言把无选区时的 `tool:clear` 写死成启用态（实际为 `tool:clear:dis`，历史步骤数也非 0）；改断言后 v1tools 单跑 32/32，全量重跑 38/38 / 690 checks 全绿。
- 未改计数：supported 38 / tools 24 / 家族 6 / matrix 79/79 / picker 15 / se-rating 40 题。

## 5. 限制 / 没做

- 分组链只做 3 链（强-弱-强），且只在有选区/逻辑工具严格模式启用；整盘 `find` 不主动报分组链；更长分组链/强制链不自动。
- 同数字端点 AIC 仍只从所选端点出发（不整盘枚举）；纯单数字链归 X链/摩天楼，纯双值格链归 XY链，不重复报。
- ALS 不搜索/不硬猜：A/B/C 里只要有一格没选上就无法拆分 → 判定失败；带目标格/目标候选可选；依赖当前候选（建议先全标）；成功页的 A/B/C 是图层开关。
- W-Wing 只忽略已填/无候选冗余格；无关的未填格仍否决（保留 R28/R30 边界）。
- 仍未做：M/S-Wing、VWXYZ、WXYZ 非单元 1+3（`r3c4:9`）；SE 权重是社区档位近似；真机触摸未手测。
- 飞书导出文本被截断（20035 字符）导致 1bb81ed3 的 timeline/history 尾部不完整；当前盘面（values/candidates/givens/twoNets/candColors/selection）完整，分析按当前候选做。

## 6. 线上验证（16:32 CST）

- PR #60 合并：merge commit **`f411532e3e7ad089ff16665e75b776be71a233c6`** → deploy run [`52480735327`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52480735327) **success** → 线上 `version.json` `3957127d97be` → **`f411532e3e7a`**（16:32 CST 起）。
- Live 复测（`PROBE_BASE=https://penglingwei.github.io/sudoku-board-dsh/ PROBE_TAG=live node probe-r32.mjs`；`live-after/` + `live-compare.log`；**6/6 PASS**）：
  - ① W-Wing：选 `r1c5`(已填 3)+`r3c2`+`r5c3` → 翼命中 W-Wing 删 `r1c3:5`（候选 102→101，非 WXYZ）；
  - ② grouped 链 + 同数字端点 AIC：选 `r4c2:9`+`r9c5:9` → 数链命中 X链、异数链，分组链 `r4c2 = r4c6 - {r7c6,r8c6} = r9c5` 删 `r9c2:9`（仅 1 个；候选 106→105）；
  - ③ ALS 只选 A 组 4 格 → 判定失败，留工具页、保留 4 格选区、无 `als:group` 构建器选项、0 notation；
  - ④ ALS 16 格 → 自动推断落标注（notation 53、legend 2、X=5 Y=9 Z=7,8；选项为图层开关）；
  - 与本地 After 逐项一致（Before 线上续三十一 `3957127d97be`：W 未命中、数链未命中、ALS 跳构建器；截图对照见 `r32-before-after-1.png`）。
- 线上 `changelog.html` 复核：`#c32`/续三十二/grouped/AIC/ALS 均在；`待回填`/`__R32` 占位符 0。
- CI（deploy run `52480735327`）：web/plugin `npm test` 通过；`check:tools` 全量 **38 loops / 690 checks**，0 failed；`Publish to gh-pages` 成功；run **success**。
- 文档：本 artifact + root README / web README / plugin README / SKILL 11bb / changelog #r32 线上信息回填（docs-live 提交）；`live-after/`、`live-compare.log` 入库。
