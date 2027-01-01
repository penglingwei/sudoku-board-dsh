# 续五十 · Nx76 当前盘面 `858a5812` 的两处漏识别

用户 2027-01-01 19:41（飞书）：**「r2c3n8 和 r2c4n8 的数链没有找出来，我都加了颜色还没识别出来」**（Nx76 硬核 ㉛ · 状态 `858a5812`：34/81 格、47 格候选 / 114 候选、25 给定、双值白框 84、双色网 `r1c4:7`、高亮 8）。
用户 20:53 追加：**「W-wings 好多没识别出来，判断脚本有问题，你好好查查」**。

## 1. r2c3:8 ↔ r2c4:8 不是同数 X链，而是同数字端点 XY链

- 8 的强链分量：`r2c4:8` 只与 `r1c4:8` 共轭（列 4 / 宫 2）；`r2c3:8` 在分量 `r2c3–r8c3–r8c5–r9c5–r9c1–r6c1–r6c2` 里，与 `r2c4` 无纯 8 强链相连 → **不存在纯 8 的 X链**，选两候选点「数链」旧版只报未命中。
- 真正成立的链是 **XY链**（全双值格，同数字端点 8）：
  `r2c3[7,8] → r8c3[7,8] → r8c5[7,8] → r7c4[3,7] → r2c4[3,8]`
  若 `r2c3` 不是 8（=7）→ `r8c3=8` → `r8c5=7` → `r7c4=3` → `r2c4=8`；故两端至少一个 8。两端同在第 2 行（互见）→ 同时看见两端的 **`r2c8:8`、`r2c9:8` 可删**。
- 旧版根因：`lib/techniques.mjs` `detectXYChain` 的 `dfs` 在中间双值格的「另一候选 == startDigit」时 **只 `evaluate` 收尾、不再延长**；走到 `r8c3` 时 `other=8=startDigit`（2 格链无删数）就停了，走不到 `r8c5 → r7c4 → r2c4`。而 `findAicMatches` 又把「整条链全双值格」的同数字端点交给 XY链（不重复报异数链）→ 数链整体 miss。
- 修（`techniques.mjs` `detectXYChain`）：`other === startDigit` 时先 `evaluate` 收成一条同数字端点 XY链，**同时继续**沿 `startDigit` 延长（`dfs(path, other, startDigit)`，路径不重复、长度 ≤7 边）。修后选 `r2c3:8 + r2c4:8` 点「数链」→ **XY链**，删 `r2c8:8、r2c9:8`。
- 用户「加了颜色」= 双色网 `r1c4:7`：它的强关系连通分量正是强链环（15 格：`r1c4、r2c3、r2c4、r3c6、r6c1、r6c2、r7c1、r7c4、r8c3、r8c5、r8c6、r8c9、r9c1、r9c5、r9c9`），A/B 中 `r2c4:8`=A、`r2c3:8`=B 异色。**选这两候选点「数环」本来就命中强链环**（删 `r1c4:2、r2c8:8、r2c9:8、r9c5:6`）——这也是「数环」与「数链」的分工：环走环、开口链走 XY链；修后数链不再抢环的额外删数，只删 `r2c8:8、r2c9:8`。

## 2. W 翼漏识别：检测器没漏，是「多选/多强链」的严格选区把整组 W 翼否决了

- 独立暴力枚举该盘面全部 W 翼（双值格对 + 任一数字共轭强链，两端分别看见两双值格）并与 `detectWWing` 对照：**23 只完全一致 = 3 只 active + 20 只 inert**；不是检测器漏。
- 3 只 active：`r1c9+r2c3 {7,8}`（8 强链 `r3c2–r3c8` 行 3，或 `r1c4–r2c4` 列 4）→ 删 `r1c2:7、r2c7:7、r2c9:7`；`r1c9+r6c2 {7,8}`（8 强链 `r3c2–r3c8`）→ 删 `r1c2:7`。
- 旧版根因（`lib/logic-tools.mjs` `strictInstanceOk` 翼分支）：
  - 多组 W 翼一起选（如六个 `{7,8}` 双值格 `r1c9、r2c3、r6c1、r6c2、r8c3、r8c5`）：`wingAgg` 只含 active 翼的模式格 `r1c9,r2c3,r6c2,r3c2,r3c8,r1c4,r2c4`（及待删格）；`r6c1/r8c3/r8c5` 只在惰性翼里 → 「显式格超出聚合」把全部 W 翼否掉 → **miss**。
  - 惰性 W 翼同一对双值格常有多条强链（如 `r1c6+r2c6` 有 `r1c7–r2c7` 与 `r1c8–r2c8` 两条；`r6c1+r8c5` 有 4 条）：旧版惰性分支要求额外显式格都落在**单个 4 格模式**内 → 两双值格 + 两条强链 6 格全选 → **miss**。
- 修（`logic-tools.mjs`）：
  - 严格选路预计算 `wingCovered`：凡「两个双值格都在显式选区里」的 W 翼（active+inert）把其 模式格∪待删格 并起来；
  - `strictInstanceOk` 翼分支：显式格/所选候选只要落在 `wingAgg` 或 `wingCovered` 即放行；但 `coverCells` **只对本次选区自己触发的实例放行**（两双值格都被选，或至少 2 个显式格落在本翼模式里）——否则「显式选惰性 W 翼 + 双色网注释」会被注释兜底的 active 翼抢走（`r1c6..r2c8` 仍应报 inert，而不是 `r1c9+r2c3`）。
  - 边界不变：R28 摩天楼 4 格选区 → 翼仍 miss；R32 `r9c9 + r3c2 + r5c3` → 仍 miss（`r9c9` 不属被触发的 W 翼）；R49 `r1c7+r7c8` 等 → 仍 miss。
- 修后：六个 `{7,8}` 双值格（选格或选 8/7 候选）点「翼」→ **W 翼** 预览，删 `r1c2:7、r2c7:7、r2c9:7`（3 条 active 翼并集）；执行 `114→111`，时间轴 `逻辑工具：翼（W翼） → 删 r1c2:7、r2c7:7、r2c9:7`；撤销回 114。惰性 `r1c6+r2c6 + 两条强链` 6 格 → **inert W-Wing**（0 删数、候选 114、`逻辑工具：翼（W翼） · 成立但无可排除`）。

## 3. 作用域：整盘 find / 求解器 / SE 基线不变（不静默改 Nx73 定位）

同数字端点 XY链 的「other==startDigit 继续延长」**只在有显式选区时启用**（数链/翼等严格选区、带选区的 `match` / 工具调用）。整盘 `find` / `nextStepHint` / `seRate` 保持旧口径；否则 Nx73（第三弹 7+ 强制链题，SE 8.5 / 体验 10.7）会被这条链降成 6.6/8.9 的普通 XY链题，题库定位、SE 表与 hard3-bank 说明都要连带重做——本轮只修用户选区里的漏识别，不静默改题目难度定位；fallback 回归仍用 `r34-nx73-stalled`（Nx74 卡死态只用于临时排查，未入库）。

## 4. 下一步提示（给用户；不剧透完整答案）

按当前候选（`858a5812`）从最简单开始：

1. **唯一余数**：`r9c4` 只剩候选 6 → **填 `r9c4=6`**。
2. 之后阶梯（可选）：唯一余数 `r4c4=2` → 最后数（第 5 宫）`r4c5=6` → 排除法（第 2 宫）`r1c5=2` → 排除法（第 1 行）`r1c7=4` → 排除法（第 3 宫）`r2c7=6` → 唯一余数 `r2c6=1` → 唯一余数 `r1c6=6` → 排除法（第 3 宫）`r1c8=1` → 排除法（第 1 行）`r1c2=3` → W 翼（`r2c5、r3c7=[5,7]`，7 强链 `r1c4–r1c9`）删 `r2c8:5、r2c9:5、r3c5:5、r2c9:7、r3c5:7` → …
3. 用户点名的 `r2c3:8↔r2c4:8`：**XY链** 删 `r2c8:8、r2c9:8`；或按双色网点「数环」→ 强链环 删 `r1c4:2、r2c8:8、r2c9:8、r9c5:6`（都成立；数链/数环分工不变）。
4. 用户盘面有 3 只 active W 翼（`r1c9+r2c3` 两条强链、`r1c9+r6c2` 一条）→ 删 `r1c2:7、r2c7:7、r2c9:7`；`r1c4–r2c4` 与 `r3c2–r3c8` 这两条 8 强链都在；候选标记本身合法、无 stale（与 Nx76 解一致）。

## 5. Before / After 证据

- **Before** = 本地 R49 基线构建 `b56ff4ca23ec`（commit `b56ff4c` = 线上 main `8609d3118317` 的 tree 镜像，`git rev-parse HEAD^{tree}` 与远端 main tree 一致 `e6daccddea88…`；线上 main 今日 `app.js` 下载 ~12KB/s 过慢，故用同 tree 基线构建截图）。X 翼/数链/W 翼相关代码与线上 R49 完全相同。
- **After** = 本批本地工作树构建 `b56ff4ca23ec-dirty`（`dsh/plugins/sudoku-board/lib/techniques.mjs` + `lib/logic-tools.mjs` 修复；真实 Chrome 1280×900、真实鼠标点击，`probe-r50.mjs` / `probe-r50-wwing.mjs`，同 fixture `web/test/fixtures/r50-nx76-858a5812.json`）。
- 并排图：`r50-before-after-chains.png`（数链选区）、`r50-before-after-wwing.png`（W 翼六格选区）。

### 数链（选候选 `r2c3:8 + r2c4:8` 点「数链」）

| 操作 | Before `b56ff4ca23ec` | After 本批 |
|---|---|---|
| 选 `r2c3:8 + r2c4:8` 点数链 | **miss**（未命中；候选 114；无时间轴节点） | **预览 XY链** 删 `r2c8:8、r2c9:8`；`命中：XY链 执行 ▶` |
| 执行 | — | 候选 114→**112**；时间轴 `逻辑工具：数链（XY链） → 删 r2c8:8、r2c9:8`；`已执行：XY链 ✓` |
| 撤销 | — | 候选回 **114**；`撤销：逻辑工具：数链（XY链） → 删 r2c8:8、r2c9:8` |
| 同两候选点数环 | 预览强链环 删 `r1c4:2、r2c8:8、r2c9:8、r9c5:6` | **不变**（同删数） |
| 选格 `r2c3 + r2c4` 点数链 | 预览 XY链 删 `r2c8:5`（旧链，没含 8 链） | 预览 XY链 删 `r2c8:8、r2c9:8、r2c8:5`（新链 + 旧链合法删数） |
| 求解器下一步提示 | 唯一余数 `r9c4=6` | **不变**（唯一余数 `r9c4=6`） |

### W 翼（同盘，点「翼」）

| 选区 | Before `b56ff4ca23ec` | After 本批 |
|---|---|---|
| 六个 `{7,8}` 双值格 `r1c9、r2c3、r6c1、r6c2、r8c3、r8c5` | **miss** | **预览 W 翼** 删 `r1c2:7、r2c7:7、r2c9:7`；`命中：W翼 执行 ▶` |
| 同上，执行 / 撤销 | — | 114→**111**；时间轴 `逻辑工具：翼（W翼） → 删 r1c2:7、r2c7:7、r2c9:7`；撤销回 114 |
| 六个 8 候选 `r1c9:8、r2c3:8、r6c1:8、r6c2:8、r8c3:8、r8c5:8` | **miss** | **预览 W 翼** 删 `r1c2:7、r2c7:7、r2c9:7` |
| 惰性：`r1c6、r2c6` + 两条 1 强链 `r1c7–r2c7`、`r1c8–r2c8` 六格 | **miss** | **inert W-Wing**（0 删数；候选 114；`逻辑工具：翼（W翼） · 成立但无可排除`） |

## 6. 测试与验证

- `dsh/plugins/sudoku-board/test/techniques.test.mjs`：同数字端点 XY链（`r2c3:8↔r2c4:8` 经 `r8c3/r8c5/r7c4`，删 `r2c8:8、r2c9:8`；旧版 matched=false 反向验证过）。
- `web/test/logic-tools.test.mjs`：Nx76 `858a5812` fixture（R50 块：数链/数环/候选/选格/提示 + W 翼六格/六候选/惰性多强链/带双色网注释不抢 active/边界 R32 仍 miss）。
- `web/test/next-hint.test.mjs`：fallback 仍用 `r34-nx73-stalled.json`（整盘口径不变，Nx73 仍为 7+ 卡死）。
- `web/scripts/tool-loop-check.mjs`：新增 `r50`（7 checks：数链预览/执行/撤销/数环/提示）+ `r50w`（8 checks：W 翼六格/六候选/执行/撤销/惰性六格）；`solver` loop 的 fallback 仍用 `r34-nx73-stalled`。
- 全量：见 PR / 上线记录（`web npm test`、plugin `npm test`、E2E 46 loops / 791 checks）。

## 7. 复跑

```bash
# 本地静态服务（先 cd web && npm run build）
python3 -m http.server 8811 --directory web/dist
# Before（基线 worktree，如 /tmp/sudoku-r50-base 对应 b56ff4ca23ec）/ After（当前工作树）
BASE=http://127.0.0.1:8811/ OUT=/tmp/r50-after TAG=after node artifacts/r50-nx76-xychain/probe-r50.mjs
BASE=http://127.0.0.1:8811/ OUT=/tmp/r50-ww-after TAG=after node artifacts/r50-nx76-xychain/probe-r50-wwing.mjs
# 全量 E2E（自动起静态服务 + headless Chrome；约 14 分钟）
cd web && node scripts/tool-loop-check.mjs
```

facts：`before/before-facts.json`（XY）/`before/before-wwing-facts.json`（W 翼）/`after/after-facts.json`/`after/after-wwing-facts.json`。

### 线上 Before（live-before，21:50 CST 部署前抓取，R49 `8609d3118317`）

- 部署前用同 `probe-r50-live.mjs` 对线上 R49 真机抓取（`version=8609d3118317`，`live-before/live-before-facts.json`）：选候选 r2c3:8+r2c4:8 点「数链」→ **miss**（候选 114、无时间轴）；六个 `{7,8}` 双值格 / 六个 8 候选点「翼」→ **miss**；惰性 r1c6+r2c6+两强链 6 格点「翼」→ **miss**；数环 → 预览强链环 删 r1c4:2、r2c8:8、r2c9:8、r9c5:6；下一步提示 → 唯一余数 r9c4=6（与本地基线 `before/` 一致；线上真实复现用户两次反馈）。

## 8. 线上真机复测（live-after）

- 部署：PR #76 合并 `2a829077e71ef990e3cfb306f34d8008c5ce6a95` → `Deploy web to GitHub Pages` run `53147140760` success（46 loops / 791 checks）；线上 `version.json` = `2a829077e71e`（与 merge 一致）。
- 同 `probe-r50-live.mjs`（合并版：数链 + W 翼 + 惰性 + 提示，一次加载；`BASE=https://penglingwei.github.io/sudoku-board-dsh/ OUT=<输出目录> TAG=live-after node artifacts/r50-nx76-xychain/probe-r50-live.mjs`，fixture 相对脚本 `../../web/test/fixtures/r50-nx76-858a5812.json`）在线上复测（1280×900 真实 Chrome 鼠标；线上 app.js 当日下载较慢，等待 240s）：
  - 选候选 `r2c3:8 + r2c4:8` 点「数链」→ **预览 XY链 删 r2c8:8、r2c9:8**（`命中：XY链 执行 ▶`）；数环 → 预览强链环 删 r1c4:2、r2c8:8、r2c9:8、r9c5:6；选格 `r2c3+r2c4` → XY链 删 r2c8:8、r2c9:8、r2c8:5
  - 六个 `{7,8}` 双值格（选格）点「翼」→ **预览 W 翼 删 r1c2:7、r2c7:7、r2c9:7**；六个 8 候选 → 同删数
  - 惰性 `r1c6+r2c6 + 两条 1 强链` 6 格点「翼」→ **inert W-Wing**（0 删数；候选 114；时间轴 `逻辑工具：翼（W翼） · 成立但无可排除`）
  - 数独求解器下一步提示 → **唯一余数 r9c4=6**（不变）
- 证据：`live-after/live-after-facts.json`（`version` = `2a829077e71e`）、`live-after-chains-cands.png`、`live-after-rings-cands.png`、`live-after-chains-cells.png`、`live-after-wwing-cells.png`、`live-after-wwing-cands.png`、`live-after-wwing-inert.png`、`live-after-hint.png`、`probe-r50-live.mjs`。
- 回填：本 commit（父 = merge）只改根 `README.md`、`artifacts/r50-nx76-xychain/README.md`、`probe-r50-live.mjs`、`live-before/*`、`live-after/*`（不含 `web/**`，不触发部署）；功能代码与 merge 完全相同，最终线上仍为 `2a829077e71e`。
