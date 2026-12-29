# 对抗式产品测试报告 — 数独「逻辑」工具（R32 线上构建）

- 被测对象：`http://127.0.0.1:8808/`（R32 dist，`web/dist`，构建标识 `3957127d97be-dirty`，16:17 构建；`dsh/plugins/sudoku-board/lib/logic-tools.mjs` 15:43 / `techniques.mjs` 15:52）。未修改任何仓库文件、未重启服务；仅写 `/tmp/sudoku-test-agents/adversary/`。
- 方法：真实 Chrome（headless shell，CDP `Input.dispatchMouseEvent` 真实鼠标）+ DOM 读取；另用 `/tmp/sudoku-r32` 的 lib（只读副本 `ref/r32/`）与 `/tmp/sudoku-r33` 的当前 lib 快照（`ref/r33/`，仅供对比，R33 正在被团队修改）做期望值/反例计算。
- 端口纪律：**所有用于结论的浏览器复现都在干净端口上重跑**（默认 19105；探针 19106–19111），逐条 2/2 复跑；`verify.mjs r1` 与 `verify.mjs r2` 两次输出 JSON 逐字段一致（`2/2 identical? true`，`verify-r1.json` / `verify-r2.json`）。早先随机端口（18800–18999）的探索性跑批只用于选题，未作为证据。
- 截图目录：`/tmp/sudoku-test-agents/adversary/out-verify-r1/`、`out-verify-r2/`、`out-tnx25/`、`out-th/`、`out-ring8/`、`out-stale/`、`out-als2/`。复跑脚本：`verify.mjs`、`probe-toast-hits.mjs`、`probe-toast-nx25.mjs`、`probe-ring8.mjs`、`probe-als3.mjs`、`probe-mods.mjs`、`probe-refresh.mjs`、`edge-node.mjs`、`edge-extra.mjs`、`fuzz-oracle.mjs`、`matrix-r32.mjs`。

## 结论速览

| # | 严重度 | 一句话 | 2/2 |
|---|--------|--------|-----|
| BUG-1 | P2 | 撤销 / 重做 / 切页签后，逻辑结果卡与「命中：…」极简标签不消失，仍写「删 r1c3:5（已应用）」，盘面已回退甚至已清空 | ✅ |
| BUG-2 | **P1** | 数链：在已选格上多点选 1 个候选，真命中会被降级为「成立但无可排除」或「未命中」，有效删数（r1c3:5 / r9c2:9）被吞，历史还记一条「成立但无可排除」 | ✅ |
| BUG-3 | P2 | W-Wing「含已填格不否决」只在特定点击顺序成立：先选两空格再点已填格 → 选区被清空只剩已填格 → 「翼」未命中（反向顺序命中） | ✅ |
| BUG-4 | P2 | 数对：选中显性四数组的 4 格 → 只报「显性三数组」并漏删 r8c4:7、r8c7:7（Nx25）；Nx34 选三数组 3 格 → 报「数对」漏删 8 | ✅ |
| BUG-5 | P2 | 切题/导入后的底部 toast 遮住第 9 行候选并吞掉真实点击约 4.6s（1280×720 真点击复现；1280×800/1366×768/1440×900 几何同样覆盖 5 个候选；切题短 toast 在 1280×720 覆盖 4 个候选） | ✅ |
| BUG-6 | P2 | 强链环：点选环上候选节点（而非 8 格）→ 异数链抢先，漏删 r8c1:5；改选 8 格才删 | ✅ |

没有发现 P0（错删真解数字 / 错填非解数字）：随机 fuzz 1512 组选区 × 6 家族，对照 Nx57 等真解，0 条非法删数/填数；矩阵扫描 15 条「漏删/被小技巧顶替」全部有明确解释，无非法删数（见「已核查」）。

---

## BUG-1（P2，2/2）逻辑结果卡不随撤销/重做/切页签清除，仍宣称「已应用」

**步骤（`verify.mjs` S1；1280×720；导入 `r32-wwing-state.json`）**
1. 导入状态（Nx57，37/81 格，含候选/双色网/链）；点「逻辑」页签。
2. 依次点格 `r1c5`（已填 3）、`r3c2`、`r5c3`（选区 3 格）。
3. 点「翼」→ 命中：W-Wing，删 `r1c3:5`（r1c3 候选 [5,7]→[7]；时间轴 `逻辑工具：翼（W翼） → 删 r1c3:5`）。
4. 点信息行「撤销」（Z）。
5. 再点「重做」（B，回到题目最初）。
6. 切到「填数」页签。

**期望**
- 撤销后盘面回到 r1c3=[5,7]，结果卡不应再声称「已应用 / 删 r1c3:5」；重做后盘面已清空候选，旧结果卡更不应存在；切到「填数」页签时不该显示逻辑结果卡。

**实际（两次完全一致）**
- 撤销后：`r1c3=[5,7]`，时间轴新增 `撤销：逻辑工具：翼（W翼） → 删 r1c3:5`；但结果卡仍是 `status=hit / W-Wing / elim=r1c3:5`，正文 `命中（所选候选/格）：W-Wing，删 r1c3:5（已应用）`，极简标签仍是 `命中：W翼`（截图 `out-verify-r1/verify-r1-S1-after-undo.png`、`out-stale/stale-2-after-undo.png`）。
- 重做后：`valuesN=24`（只剩给定）、`candKeys=0`，结果卡仍是 `hit / W-Wing / elim=r1c3:5`，极简标签 `命中：W翼`（截图 `verify-r1-S1-after-reset.png`、`out-stale/stale-3-after-reset.png`）。
- 切到「填数」页签：结果卡仍 `visible:true, status:hit`（`verify-r1-S1-on-digit-tab.png`）。
- 另：`probe-auto1.mjs` 里「自动1 并入」命中后按一次撤销，同样出现旧结果卡残留（`result=hit, elim=r3c2:9 r4c2:9 r9c3:9` 而候选已恢复）。

**根因定位（供修复参考）**
- `src/87-board-card.js:261` `const [toolResult, setToolResult]` 只在 `handleToolRun` 里赋值；`handleUndo`(2163)、`restoreHistory`(2146)、`handleReset`(2425)、`changeMode`、手动编辑都不清 `toolResult`。
- `src/87-board-card.js:2742` `logicResult = webPanel && logicToolsActive && toolResult` 不判断 `mode`，所以任何页签都会渲染。
- 结果卡的「已记入时间轴 · 可撤销」是静态文案，不随历史状态变化。

**建议**：撤销/回看/重做/切题/切页签/新的非逻辑编辑时清空（或把卡改成只读「上次结果」并在撤销后标注已回退）。

---

## BUG-2（P1，2/2）数链：在已选格上多点一个候选，命中被降级为「成立但无可排除」/「未命中」，有效删数被吞

这是「选多了也认」（工具栏说明 `75-render-ui.js:401`）与 R28「选区要有冗余性」的直接反例，且反馈「成立但无可排除」是**不真实**的（盘面明明可删）。两个独立盘面都复现。

### 2a（wwing 状态，摩天楼 → inert）
**步骤（`verify.mjs` S2；导入 `r32-wwing-state.json`；逻辑页签）**
1. 依次点格 `r3c2`、`r9c2`、`r9c9`、`r1c9`（摩天楼 4 格）；点「数链」→ **命中：摩天楼，删 r1c3:5**（r1c3 [5,7]→[7]；时间轴 `逻辑工具：数链（摩天楼） → 删 r1c3:5`）。
2. 撤销。
3. 同样选这 4 格，再点候选 `r1c9:4`（**就在已选格 r1c9 里的一个候选**；工具栏显示「已选 4 格：r3c2 r9c2 r9c9 r1c9 + 已选 1 个候选：r1c9:4」）。
4. 点「数链」。

**期望**：4 个摩天楼格仍全在选区里，额外候选只是冗余 → 仍应命中摩天楼并删 `r1c3:5`（至少不能报「无可排除」）。

**实际（两次一致）**
- 结果 `inert / X环、强链环 / elim=""`；r1c3 仍 `[5,7]`（没删）；r1c3 未变。
- 反馈：`成立但无可排除：X环、强链环（盘面不变；已记入时间轴）`；时间轴追加 `逻辑工具：数链（X环+1） · 成立但无可排除`。
- 截图：`out-verify-r1/verify-r1-S2-extra-cand-inert.png`（可见 4 格 + `r1c9:4` 已选、结果卡写「成立但无可排除：X环、强链环」、r1c3 仍是 5/7）。
- 纯 lib 复现（无注释）：`edge-extra.mjs`：`wwing cells skyscraper4 + key r1c9:4 → inert ["X环","强链环"] elim=[]`；而 `cells only → hit 摩天楼 r1c3:5`。

### 2b（chain 状态，X链 → miss）
**步骤（`verify.mjs` S2b；导入 `r32-chain-state.json`）**
1. 点格 `r4c2`、`r9c5`；点「数链」→ **命中：X链、异数链，删 r9c2:9**（r9c2 [3,5,9]→[3,5]）。
2. 撤销。
3. 同样选 `r4c2`、`r9c5`，再点候选 `r3c2:3`（无关候选）。
4. 点「数链」→ **未命中**（`未命中：所选候选组合不构成「数链」`），r9c2 仍 [3,5,9]；无时间轴节点。
- 截图：`out-verify-r1/verify-r1-S2b-extra-cand-miss.png`。
- 纯 lib（`edge-extra.mjs`）：`chain cells r4c2,r9c5 + key r3c2:3 → miss`；`+ key r1c6:4 → inert 强链环`（原 X链 elim r9c2:9 也没了）；`+ key r9c5:8 → miss`；`+ key r4c2:7 → inert X环/强链环`。同一个「加 1 个候选」按点在哪，结果在 hit/inert/miss 间跳。

**期望（依据）**
- 说明文案明写「选多了也认」；R28 用户要求「选区要有冗余性，可能把要删除的候选也选进来」「不要把和选中的候选数无关的链搞进来删数」——冗余应当被容忍/忽略，而不是反过来否决已覆盖的链。
- 2a 的额外候选就在已选格内（r1c9 是摩天楼端格），却让摩天楼被剔除；2b 的格选已覆盖 grouped 链两端 r4c2/r9c5，仍被一个无关候选否决。

**根因定位（`lib/logic-tools.mjs`，R32 15:43）**
- `strictInstanceOk` 数链分支第 468 行：`if (!selectedKeys.some((k) => keyRelevant(k))) return false`——只要选了候选，就必须至少有一个是这条链的节点/待删；否则整条链被拒。2a 中 `r1c9:4` 既非摩天楼节点（只认 `:5`）也非其待删 → 摩天楼被拒；随后 `强链环` 因 `keyHit` 通过且本身无删数 → 只剩 inert。2b 中 `r3c2:3` 让分组的 X链被拒（AIC 因显式格 3 格不触发），于是 miss。
- 注释说明该规则是为防「同格两候选+双色网」被 XY链蹭中抢走 X环/强链环；但实现上把「链格外/已选格上的无关候选」也一起否决了。

**建议**：当 `selectedKeys` 里存在无关候选、但显式格仍覆盖链模式（或另有节点候选）时，忽略无关候选继续判链；至少不能在选中格覆盖完整摩天楼时输出「无可排除」。修后需回归 R24/R28 的「X环/强链环不被 XY链/AIC 抢答」用例。

---

## BUG-3（P2，2/2）W-Wing 含已填格选区修复依赖点击顺序：先选两空格再点已填格 → 选区被清空、翼未命中

**步骤（`verify.mjs` S3；导入 `r32-wwing-state.json`；逻辑页签）**
- 顺序 A：点格 `r3c2`、`r5c3`（两空格，选区 [r3c2,r5c3]）→ 再点已填格 `r1c5`（3）→ 读选区 → 点「翼」。
- 顺序 B（对照）：点格 `r1c5` → `r3c2` → `r5c3` → 点「翼」。

**期望**（R32 变更说明：「W-Wing 选区：已填/给定格是冗余，不应否决真 W 翼（r1c5+r3c2+r5c3 → W-Wing 删 r1c3:5）；无关未填格仍否决」）
- 两种顺序都应命中 W-Wing 删 r1c3:5。

**实际（两次一致）**
- 顺序 A：点 `r1c5` 后选区从 `[r3c2,r5c3]` 变成 `[r1c5]`（高亮 0→3；工具栏显示「已选 1 格：r1c5」），r3c2/r5c3 的蓝色选区消失；点「翼」→ **未命中**（`未命中：所选候选组合不构成「翼」`），无删数、无历史节点。
  - 截图：`out-verify-r1/verify-r1-S3-filled-last-miss.png`（只选中 r1c5，高亮 3，结果卡「未命中」）。
- 顺序 B：选区 3 格，点「翼」→ **命中 W-Wing，删 r1c3:5**（r1c3→[7]）；截图 `verify-r1-S3-reverse-hit.png`。
- 补充（`probe-mods.mjs`）：若用 **Cmd+click** 加 r1c5（纯选区手势），选区保留 3 格、高亮不变，点「翼」→ 命中（`M4 wings after cmd-selected r1c5,r3c2,r5c3`）；若点已填格前高亮已是 3，普通点击是切换成员关系、不会清空。也就是说只有「先空后排、高亮不是该数字、普通点击」这一最自然顺序失败。
- 另：`extra empty r9c9` 仍正确否决（S3.extraEmpty → miss）；`r1c5,r3c2,r5c3`（r1c5 先点）命中——与 R32 单测一致；R32 单测只测了 lib 的 selection 数组，未覆盖 UI 点击顺序。

**根因定位**
- `src/87-board-card.js:1055-1070`：多选状态下普通点击已填格且高亮数字不同 → 高亮切换、`selectedCellsRef=[cell]`、`setSelectedCells([cell])`；随后高亮切换 effect（`:575-584`）对「旧选区」再 `clearSelection({keepMulti:true})`（`skipMultiCancelOnHighlightRef` 只保住新点的格）。
- 这是既有的「高亮切换取消多选」规则；但在逻辑工具页，R32 刚把「已填格算无关冗余」作为 W-Wing 修复点，普通点击已填格却会先把选区清空，两条规则叠加后修复只在特定顺序生效，且未命中反馈没有提示「选区被重置」。

**建议（产品判断）**：在 `logicToolsActive && mode==='tools'` 时，普通点击已填格不触发高亮切换/多选清空（或仅切换高亮但保留选区，选区里已填格在工具判定时本就过滤）；或至少把已填格从「多选清空」里豁免并给出反馈。若保留现规则，请把 R32 修复说明改成「按 r1c5→空格 顺序点击或 Cmd+点击」。

---

## BUG-4（P2，2/2）数对：选中显性四数组 4 格只报「显性三数组」并漏删 7；Nx34 选三数组 3 格报「数对」漏删 8

**步骤（`verify.mjs` S4；1280×720；选关 Nx25）**
1. 选关 `Nx25` → 「候选」页签点「全标候选」→ 等 toast 消失 → 「逻辑」页签。
2. 依次点格 `r8c2`、`r8c3`、`r8c6`、`r8c8`（这 4 格即显性四数组：r8c2{356}、r8c3{367}、r8c6{56}、r8c8{356}，并集 {3,5,6,7}）。
3. 点「数对」。

**期望**（`findAllTechniques` 对 Nx25 同时给出 naked-triple r8c2/r8c6/r8c8={3,5,6} 与 naked-quad r8c2/r8c3/r8c6/r8c8={3,5,6,7}；用户 4 格选的是四数组；R32 `logic-tools.mjs` 注释写明排序意图：选 pattern+待删格时让「原技巧」胜出，如「三数对 vs 四数组」）
- 应命中「显性四数组」，删 `r8c4:5,6,7` 与 `r8c7:3,5,6,7`（至少包含 r8c4:7、r8c7:7）。

**实际（两次一致）**
- 结果 `hit / 显性三数组`，删 `r8c3:3、r8c3:6、r8c4:5、r8c4:6、r8c7:3、r8c7:5、r8c7:6`；**r8c4 仍 [7,8]，r8c7 仍 [1,7]**（7 没删）。
- 注意：它把 `r8c3:3`、`r8c3:6` 删了——r8c3 是用户选中的 4 格之一，只是被当成三数组的待删格。
- 再选 4 格 + 待删格 r8c4、r8c7 一起点「数对」→ 仍是 `显性三数组`、同样漏 7（`probe-quad.mjs`、`out-quad/quad-3-result-with-targets.png`）。
- 截图：`out-verify-r1/verify-r1-S4-naked-quad.png`。
- 同类（纯 lib，`check-nx34.mjs`，未做鼠标复现）：Nx34 选 `r2c1,r2c2,r2c5`（显性三数组 {1,8,9}）→ 报 `显性数对`（r2c1,r2c5={1,9}），删 `r2c2:9`、`r2c7:1,9`、`r2c9:1,9`，漏 `r2c7:8、r2c9:8`；选四数组 `r2c1,r2c2,r2c5,r2c7` → 仍报数对，漏 `r2c9:7,8`。

**说明 / 产品判断**
- 这些删数本身都合法（未删真解），问题在**漏删**与**选 4 格却报 3 格技巧**。
- R32 对 WXYZ-Wing 明确文档化过「选 4 格、其中一格恰是更简单 XYZ-Wing 的待删格 → 优先报 XYZ-Wing（更简单）；连同待删格一起选才是 WXYZ 完整选区」（`logic-selection-matrix.test.mjs` 注释）。若数对家族也要采用「子集技巧优先」，请把 BUG-4 当预期行为并在提示/文档写明；但当前 `rank` 里 `elimExp*1000`（选中的待删格）让子集技巧压过覆盖全部选格的更高阶集合，与「选 pattern+待删格 → 原技巧胜出」的注释相矛盾，且 Nx25 选 4 格仅得到 3 格技巧，容易被用户当成识别错误。
- 根因：`lib/logic-tools.mjs:884-886` `rank` 中 `elimExp * 1000`（子集三数组把 r8c3 当待删格 → elimExp=3 或 1；四数组 elimExp=2 或 0），加上 `techRel`/`patMiss` 打平后由 elimExp 定胜负。

---

## BUG-5（P2，2/2）切题/导入后的底部 toast 遮住第 9 行候选并吞掉真实点击 ~4.6s

`.status` 是 `position:fixed; bottom:18px; z-index:900`（`web/styles.css:232-237`），文案 4.6s 后消失（`web/src/app.js:806`），没有 `pointer-events:none`。实测它盖在棋盘第 9 行上，命中的候选点击被 toast 吃掉（点完无选区、无反馈）。

### 5a 切题（1280×720）
**步骤（`probe-toast-nx25.mjs`）**
1. 选关 `Nx25` → 候选页签「全标候选」→ 等 toast 消失。
2. 选关切到 `Nx57` → 等 toast 消失。
3. 选关切回 `Nx25`（此时恢复 231 个候选，toast `已切换：宗师 ③ · Nx25`，rect x=559.2–720.8, y=667.9–706）。
4. 立刻点「逻辑」页签（toast 仍在），读被覆盖候选：**4 个**：`r9c7:7@(568,676)`、`r9c7:9@(613,676)`、`r9c8:9@(681,676)`、`r9c9:7@(703,676)`。
5. 真实鼠标点 `r9c7:7` 中心（y=676，在 toast 内）→ `toolCands=[]`，`fb=""`（点击被吞，无任何反馈）。
6. 等 toast 消失（~4.6s）后再点同一点 → `toolCands=["r9c7:7"]`，`fb="已选 1 个候选：r9c7:7（再点上面逻辑判定所选组合）"`。
- 截图：`out-tnx25/toast-nx25-click-swallowed.png`。

### 5b 导入（1280×720；1280×800 / 1366×768 / 1440×900 同样测量到）
**步骤（`probe-toast-hits.mjs`、`probe-toast-click.mjs`）**
1. 导入 `r32-wwing-state.json`（toast `已导入状态：硬核 ⑫ · Nx57 · 37/81 格 · 候选 44 格 · 时间轴仅「开始 → 导入记录」`，rect x=392–888, y=668–706）。
2. 立即点「逻辑」页签，测量候选中心被 toast 覆盖：1280×720 / 1280×800 / 1366×768 / 1440×900 均 **5 个**：`r9c5:8`、`r9c5:9`、`r9c6:7`、`r9c6:8`、`r9c9:8`（1280×720 中心 y=676）。
3. 真实鼠标点 `r9c5:8` 中心 → 无选区、无反馈；等 toast 消失后点同一点 → 选中 `r9c5:8`。
- 截图：`out-th/toast-hits-1280x720-before.png`、`out-tclick/toast-720-click-swallowed.png`（r9c5 底部点击被吞；toast 消失后同点命中 r9c5:8）。
- 键盘快捷键不受影响：toast 可见时按 `Q` 仍从逻辑页签切到填数页签（`probe-toast-click.mjs`）。

**期望**：toast 不应拦截棋盘点击（`pointer-events:none` 或放到棋盘外/不覆盖棋盘）；或至少缩短/避让。
**影响**：切题/导入后 4.6s 内点第 9 行中/右段候选会被静默忽略（用户以为选中了/工具没反应）。手机 390×844 实测 toast 在第 9 行下方（r9 在 y 376–413，toast 在 y 770–826），不重叠。

---

## BUG-6（P2，2/2）强链环：点选环上候选节点 → 异数链抢先，漏删 r8c1:5

**步骤（`verify.mjs` S6 + `probe-ring8.mjs`；导入 `r32-wwing-state.json`；逻辑页签）**
1. 点候选 `r3c2:3` → `r3c2:5` → `r5c3:3` → `r5c3:5`（r3c2/r5c3 是两台 [3,5] 双值格、均在强链环上）；点「数链」→ **命中：异数链，删 r1c3:5**；r8c1 仍 `[5,6]`（r8c1:5 没删）。
2. 对照 A：只点 `r3c2:3`、`r3c2:5` 两候选 → 数链 → `X链、摩天楼`，删 `r1c3:5、r3c1:5、r9c3:5`，r8c1 仍 `[5,6]`。
3. 对照 B：点 8 个环格 `r3c1,r3c2,r5c3,r5c6,r6c1,r6c6,r9c2,r9c3` → 数链 → **强链环，删 r1c3:5、r8c1:5**，r8c1→`[6]`（`out-ring8/ring8-8cells.png`）。
4. 对照 C（纯 lib，`scan-aic.mjs`/`edge-node.mjs` 无注释场景）：只点 `r3c2,r5c3` 两格 → 强链环删 r1c3:5、r8c1:5；但在真实页面（盘面带双色网/链注释）点两格 → `X链`，删 r1c3:5、r3c1:5、r9c3:5，r8c1 仍 `[5,6]`（`probe-cand-extra.mjs` C2）。

**期望**：
- 强链环是已成立的有效结构（对照 B 证实），r8c1:5 是合法可删；R22/R27 语义「选中的候选落在环上即命中强链环」，R32 矩阵测试也要求强链环必须删 r1c3:5、r8c1:5。
- 用户点的是环上的候选节点（r3c2/r5c3 两台双值格的 4 个候选，正是环上的 4 个节点），应命中强链环并删这两个；实际只删 r1c3:5（异数链），r8c1:5 丢失。

**实际（两次一致）**
- 4 候选 → `hit / 异数链 / elim=r1c3:5`；r1c3 [7]，r8c1 [5,6]；时间轴 `逻辑工具：数链（异数链） → 删 r1c3:5`；截图 `out-verify-r1/verify-r1-S6-two-cells.png`。
- 2 候选 → `X链、摩天楼`（r8c1 仍 [5,6]）；截图 `out-verify-r1/verify-r1-S6-one-cell.png`。
- 8 格 → `强链环` 删 r1c3:5、r8c1:5。

**根因定位**
- `lib/logic-tools.mjs`：AIC 在检测器之后追加（`findAicMatches`），显式选区打分 `rank`（884-886 行）把「模式更短 / covExp 更高」的异数链排在 8 格强链环之前，`keptTechs` 只保留最高分技巧（`kept` 只取 maxTech），于是强链环的全部删数被 AIC 的 r1c3:5 顶掉；`strictInstanceOk` 的 ringLike 分支允许 `r3c2:3、r3c2:5、r5c3:3、r5c3:5` 通过（ringNodes），但最终被排序筛掉。
- 真实页面「点两格」与纯 lib（无注释）结果不同，还因为 `handleToolRun` 把 candColors/twoNets/links 的候选并进 `selection`（`87-board-card.js:1952-1970`），改变了环的 `cellsOk/covers` 判定与 overlap。

**建议**：强链环通过 `keyHit` 命中时，不应被同分/更低分的 AIC/X链顶掉（或数链家族对同时命中的环与链取删数并集，至少保留环的 r8c1:5；注意别把无关链带进来——需要和 R24/R27/R28 的「环不被链抢答」一起回归）。

---

## 需要产品判断 / 低置信度（不作为「已确认 bug」计入上表）

1. **无选区 + 盘面有双色网/链**：点「数对/数链/鱼」不提示「先选」，而是拿注释当选区跑并可能报「成立但无可排除」+ 记时间轴（`probe-nosel.mjs`：wwing 状态无选区点「数对」→ inert 显性数对、隐性数对；点「数链」→ inert 强链环；点「鱼」→ inert 带鳍 X翼；chain 状态点「数链/鱼」→ inert 强链环/带鳍三剑鱼；均不改盘面）。这是 R22「注释-only」语义（矩阵测试第 5 条明确保留），但文案仍写「所选候选/格上成立」，且说明文案说「不选不查找」，用户会困惑。建议至少在无显式选区时把提示改成「按盘面染色/链分析」。
2. **多选状态（toolCands）刷新丢失**：`probe-refresh.mjs`：选 2 格 + 1 候选 → 刷新后 `tab=highlight`、格选区 `["r3c2","r5c3"]` 恢复、`multi=true` 恢复，但候选选择 `r3c2:3` 丢失（源码注释写明 candidate multi-select 是 transient view state）。格选区+多选持久化符合规格；若产品希望候选选择也刷新保留，需另存。
3. **切题往返的选区恢复**：`probe-select-misc.mjs` E：在逻辑页选 `r3c2,r5c3`（此时已有一次 inert 结果）→ 切 Nx25 → 切回 Nx57：选区 `[r3c2,r5c3]`、`multi=true` 恢复（符合草稿持久化），`toolResult` 清空（因为重挂载），`toolCands` 不保留。
4. **重做后多选关闭**：S1 重做后 `multi=false`（仍在逻辑页签）。规格写明「重做清除 选区/多选」，符合；但逻辑页的自动多选只在进入时触发，用户重做后需手动再开多选。已记录，非 bug。
5. **Shift+click / Cmd+click 落在候选数字上**：`probe-mods.mjs`：逻辑页签里 Shift+click 候选 `r5c3:5` 是切候选（不拉矩形选区），Cmd+click 候选 `r3c2:3` 是加候选（不是加格）；落在格空白处时 Shift 矩形（r3c2→r5c3 选中 6 格）、Cmd 加格均正常，且高亮不变、多选按钮状态不变（填数页 Cmd 选两格 `multi=false` 保持）。规格说修饰键是「纯选区手势」，逻辑页里「点候选=选候选」优先可解释为设计，但 Shift 矩形起止点落在候选上会变成候选选择，值得确认是否预期。
6. **R32 分组链「只做 3 链」**：R32 `techniques.mjs` 调 `groupedSingleDigitChains(board, digit, 3, 8)`；R33 正在改为 9 链 + focus（`ref/r33` 与线上 diff 已在变）。按任务说明这是 R33 要放开的能力，未计为 R32 bug；但注意 R32 注释写「链形仍为强-弱-强 或 强-弱-强-弱-强」，实际 5 链不会命中（若 3 链以内不存在但 5 链存在，会 miss 或只命中短子链）。

---

## 已核查、不是 bug（含证据）

- **数链错数字**：`edge-node.mjs` Nx25 选候选 `r3c1:4` + `r6c3:9` → `miss`；`cells r3c1+r6c3` 只选 2 格（不选候选）→ `hit X链、摩天楼`（覆盖链上 2 格，符合「起点+终点」语义）；`r3c1:9+r7c3:9` → miss。
- **W-Wing 选区**：`r1c5,r3c2,r5c3`（r1c5 先点）→ hit W-Wing 删 r1c3:5；加无关空格 `r9c9` → miss（`verify` S3.extraEmpty、`logic-tools.test` 一致）；只选 `r3c2,r5c3` → hit；Cmd+click 加 r1c5 → hit；额外无关「未填」格在翼家族里仍否决（符合 R28「不拿 W 翼顶替摩天楼」）。R32 点选顺序问题见 BUG-3。
- **多选候选/单格/同格两候选**：`edge-node.mjs`：单格 `r6c6` 数对 → miss；同格两候选 `r3c2:3+r3c2:5` 数链 → 强链环（R22/R24 语义：同格两候选可作环节点，不作 AIC 端点）；`r3c2:3+r3c2:5` + 双色网 → 命中环。均在合法删数范围内。
- **数对/鱼/剩余允许多选无关格**：`matrix-r32.mjs` 1490 例：额外无关空格对 subsets/fish/remainders 命中无影响（规格：「模式格都在所选格内（多选了格不影响）」「可多点别的格」）；翼家族额外无关空格否决（R28）。`pat+filled` 对 subsets/fish/remainders/unique 均不否决（仅 WXYZ 因「4 格模式须全在显式未填格」+「更简单 XYZ 优先」出现已知行为）。
- **矩阵扫描的 193 条「异常」**：除上面列出的 BUG-2/4/6 相关项外，其余是预期语义（额外无关格对 subsets/fish/remainders 容忍；WXYZ 子集优先；链多格容忍）——已逐类核对，未发现非法删数。
- **随机 fuzz（`fuzz-oracle.mjs`）**：Nx25/Nx34/Nx36/Nx55/Nx57 全候选 + chain/wwing 两用户盘，1512 组随机选区（单格/多格/候选/混合）× 6 家族 → `bad=0`：没有任何删数删到真解数字、没有任何填数与真解不符。
- **自动1 并入逻辑任务（Nx25）**：`probe-auto1.mjs`：全标 → 自动1 开（填 18 格，独立节点）→ 选 r6c2,r6c3,r7c2,r7c3 点「鱼」→ 命中 X翼 删 r3c2:9、r4c2:9、r9c3:9；自动1 继续填 r3c1=9、r3c2=4（2 格，含 2 个区块唯一位置），合并为一个节点：`逻辑工具：鱼（X翼） → 删 r3c2:9、r4c2:9、r9c3:9（自动1 2 格·含 2 个区块唯一位置）`；反馈带「已并入…（撤销一次整步回退）」；按一次撤销回到 42 格、r3c1/r3c2 恢复空、r3c2 候选 [2,3,4,9] 恢复，时间轴 `撤销：逻辑工具：鱼（X翼）→ …（自动1 2 格…）`；结果卡此时残留旧「已应用」（BUG-1 的一例）。
- **结果卡删数与实际盘面一致**：S1/S3/S4/S6 中 `data-sb-tool-elim` 列出的删数与 r1c3/r8c4/r8c7/r9c2 实际候选变化一一对应；自动1 例子亦然；未发现「卡上删了但盘面没删」或反之（BUG-2 是卡上为空且盘面没删）。
- **撤销/重做/回看/选关**：一次撤销恢复删数；重做追加 `重启` 回题目最初（经典盘只剩给定、候选清空、多选关，符合规格）；`撤销：重启` 能恢复；打开选关弹窗期间选区保留，切题回来恢复格选区（`probe-select-misc.mjs` E）。切题/回看/重做时结果卡残留 = BUG-1。
- **ALS 自动流程（r30 夹具）**：`probe-als.mjs`、`probe-als2.mjs`、`probe-als3.mjs`（3/3）：无选区点 ALS → 提示「请先把 A/B/C 三组的所有格…选上」，留逻辑页、无改动；只选 A 组 4 格 → `ALS 判定失败：未识别到 ALS-XY-Wing…`、留逻辑页、`alsNot=0`、无历史；3 格/8 格 → 同样失败反馈；16 格全选 → `已按选区推断 ALS XY-Wing：A 4 格 / B 6 格 / C 6 格；X=5（A–C）、Y=9（B–C）、Z=7,8 → 删 r4c3:7、r4c3:8（标注层，不改候选/填数/stateId；可撤销）`，`alsNot=53`、legend=2、时间轴 `ALS：按选区推断 ALS-XY-Wing：X=5 Y=9 Z=7,8`，工具条变为 ALS 视图（隐藏/A/B/C/X/Y/Z/target/清除）；清除 → 标注消失、回逻辑家族键（无旧 A/B/C builder）、无填数/候选改动；撤销清除 → 标注恢复；再撤销 ALS → 标注清零、留逻辑页、时间轴 `撤销 ×2`。未发现旧 builder 回跳或残留选组。
- **逻辑工具切页签/干跑**：`Escape` 清格选区+候选选区、保留多选（逻辑页）；无选区点「数链」在无注释盘（Nx25）应走「先选候选数或格」need-selection（有注释盘按 R22 走注释，见待判断 1）；`tool:clear` 清两者。
- **命中后自动清选区**：命中后 `sel=[]`、`toolCands=[]`、`multi` 保持开（S1/S2/S3 一致）。
- **玩通式回归**：其余 agent 的 play 循环覆盖 happy path；本次不重复。

---

## 复跑方式

```bash
cd /tmp/sudoku-test-agents/adversary
node verify.mjs r1        # 约 2 分钟；输出 verify-r1.json + out-verify-r1/*.png
node verify.mjs r2        # 对照复跑；两次 JSON 逐字段一致
node fuzz-oracle.mjs      # 1512 组随机选区 → bad=0
node probe-toast-hits.mjs # 导入 toast 覆盖候选（4 档视口）
node probe-toast-nx25.mjs # 切题 toast 覆盖 + 真点击被吞
node probe-ring8.mjs      # 8 格 → 强链环 r1c3:5 + r8c1:5 对照
node probe-refresh.mjs / probe-als3.mjs / probe-mods.mjs
```
（`ref/r32/` 是 `/tmp/sudoku-r32/dsh/plugins/sudoku-board/lib/{techniques,logic-tools,techniques-catalog}.mjs` 与 `web/src/puzzles*.js` 的只读副本；`ref/r33/` 是 17:05 左右的 R33 快照，仅用于确认 R32→R33 差异只在 grouped chain。）
