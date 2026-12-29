# 续二十七 证据 · 导入记录（自动识别格式）+ 异数链/强链环选对就删 + 识别信息进历史 + 更新说明面板 + 测试矩阵

日期：2026-12-29 上午（用户 10:41/10:44、10:57、11:11/11:13、11:14 反馈）
PR：#55（合并/部署/live 后回填 §6）

## 1. 用户反馈（原话）

- 10:41「网站的导出记录能不能导入当前网站呢？」；10:44「自动判断导入的数据是什么格式的」。
- 10:57「好多都是识别出来了，但是没有正确触发删数，完善一下测试框架吧」（Nx57 状态 `0600be06`）。
- 11:11 / 11:13「对，我希望识别的简化信息也在历史记录里」「r3c2n5 和 r3c6n2 的异数链，好像错误识别成 X 环了，还没有正确触发删数」。
- 11:14「新需求，“更新”按钮触发的刷新，能不能弹出一个通知面板，说明更新了哪些东西。我想知道究竟实现了什么需求，还有哪些需求没有实现」。

## 2. 根因 / 改了什么

### 2.1 导入（`web/src/record-import.js` + `web/src/app.js`）
- 新增纯函数模块 `record-import.js`：`detectImportPayload` / `findRecordObject` / `cleanGivens` / `sameGivens` / `valuesFromRecord` / `fillsFromRecord` / `recordTimelineInfo`，自动识别 5 类内容：题面（交给原 `parsePuzzleTextAsync`）、导出记录 `.json`（`web-export@1`，含 `timelineStates` 时可连时间轴恢复）、导出记录 `.md`（`web-record@1`，只恢复当前盘面）、导出状态 `.json/.md`（`web-state@1` / DSH `snapshot@1`）、「复制给助手」整段文字（含 `sudoku-board-export` 围栏）。
- `planRecordImport`：能对上内置题（`puzzle`+`givens` 一致）→ 回到原题；否则建自定义 `DIY` 题；`fresh` 不自动补（网页版 fills 不设 fresh；否则 stateId 会变：`0600be06`→`0931393b`）；有 `timelineStates` 时只恢复 `current` 之前节点（回看留下的灰节点不导入并提示 N 个）；无 states 时时间轴 = `开始 → 导入记录（…）`。
- `runImport` 先自动识别再分派；`runImportRecord` 写本机 draft/进度/重置计时并切题；弹窗加「选择 .json / .md 文件」（file input → `runImport`）；全局粘贴对记录/状态文本放行长限制并直接识别；导出记录默认勾选「附带每步完整状态」（`exportIncludeStates=true`），并改文案/说明。
- 限制：只支持经典 9×9（混沌盘/其它变体报不支持）；`.md` 回放与导出状态不含每步状态，时间轴只有 2 节点。

### 2.2 逻辑工具选集/删数修复（`lib/logic-tools.mjs`）
- **旧版 bug**：`runLogicTool` 把「显式选区 + 双色网/注释格」合并后的 `selection` 交给 `detectTechnique`；检测器的 `preferMatches` 按覆盖格数挑最佳实例 → 注释覆盖更广的 **inert** 实例（X环/成鱼/成对）会把真正有删数的 **active** 实例挤掉；随后 `strictInstanceOk` 与家族覆盖又在残缺结果上过滤 → 出现「识别了却没删数」/「显示 inert X环」。
- **新规则**（仅在有显式选区时；注释-only 保留 R22 语义）：
  1. 不再把合并选区交给检测器预筛（`baseOpts` 不带 selection）；所有实例都过 `strictInstanceOk`。
  2. **active 永远优先于 inert**；再按「显式所选格覆盖数」取最佳（注释只在显式选区没覆盖任何 active 实例时兜底）。
  3. 技术级取最高覆盖，保留该技术下覆盖 ≥ max/2 的实例（避免只留一个实例丢别的删数）。
  4. inert 仅当覆盖显式所选格才报（只选已填格 r4c8 + 注释时不再出 inert 数对/鱼；改 miss）。
  5. `x-cycle`：所选候选必须全是环数字或落在环格内（跨数字候选不再把整条链误认成 X环）。
- **AIC/异数链**（`findAicMatches` + `findAicBetween`，只在 `chains` 家族、所选候选含不同数字端点时启用；11:41 用户补充「不整盘自动找，按我选的节点（带双色/链）作条件搜」→ 只选 2 格（未点候选）时，把这两格里的双色/链注释候选也纳入端点池，仍不做整盘枚举）：从所选端点对 BFS 找「强-弱-强…强」交替链；`weakLinked(A,C) && weakLinked(B,C)` 的候选删除；无删数的链不报。r3c2:5 + r3c6:2 → 链 `r3c2:5–r3c2:3–r3c1:3–r6c1:3–r5c3:3–r5c6:3–r5c6:2–r3c6:2` → 删 `r3c6:5`（Nx57 解 r3c6=2）。同数字端点不触发 AIC（仍走 X链/摩天楼/XY链/XY链）。`TECH_SHORT.aic='异数链'`。
- `strictInstanceOk` 带鳍鱼漏 1 格（续二十六）；本轮纳入矩阵/端到端回归。

### 2.3 识别信息进历史记录（`dsh/plugins/sudoku-board/src/87-board-card.js` → `build:client` 生成 `client.js`）
- 命中节点标签用简化识别信息（与极简 chip 同源：紧凑名、首名+N）：`逻辑工具：数链（X链+1） → 删 …`、`逻辑工具：翼（Y翼） → 删 …`、`逻辑工具：唯一解（UR1） → 删 …`；完整名单仍在地详细卡/悬停。
- 新增 `appendHistoryNote`：`inert`（成立但无可排除）识别也记入时间轴 + 导出记录：`逻辑工具：数链（X环+1） · 成立但无可排除`（盘面不变、同态节点；撤销记 `撤销：…`；反馈注明「已记入时间轴」）。命中但无可应用项同样记 note。
- 注意：改的是 `src/*.js` 源并 `npm run build:client`；`client.js` 由 18 个源模块拼接（build 测试会拦 stale）。

### 2.4 更新说明面板（`web/src/update-notes.js` + `app.js` + `styles.css`）
- `UPDATE_NOTES`：本批「这次实现了（6 条）」/「还没实现 / 已知限制（4 条）」；`build` 打进 app.js。
- 更新刷新流（`refreshForUpdate` 写 `update-reloading` 标记）→ 新页面 mount 读到 `wasReloading` → 弹 `[data-web-update-notes-modal]` 面板（列表 + 查看更新日志 + 知道了；Esc/×/点背景关闭；页面 inert）；确认条保留并加「更新说明：这次更新了什么？」可重开；手工刷新不再弹。`updateNotesOpen` 状态提前到 `anyModal` 之前（避免 TDZ 崩溃）。
- 限制：内容随发布手工维护；确认条只显示约 2.8s；无自动生成。

## 3. 测试框架（新增）

- `web/test/logic-selection-matrix.test.mjs`：6 张真实盘面（Nx57 bug1/bug2、R22 ring、Nx25、Nx34、Nx36）→ 全部 active 技巧选 pattern（+双色网）→ 对应家族工具必须 hit 且删数齐全（**59/59**）；另钉住「选两格 r3c2+r3c6 + 3 组双色网 → 异数链删 r3c6:5；无注释 → miss（不整盘搜）」；另钉住 bug2 r4c8+注释不 inert、强链环 8 格 must hit、AIC r3c2:5+r3c6:2→r3c6:5、X链候选点选、带鳍鱼漏 1 格、R22 注释-only 环仍 inert、同数字端点不报异数链。
- `web/test/record-import.test.mjs`：格式识别/字段归一化/时间轴信息单测。
- `web/scripts/tool-loop-check.mjs` 新增 `logicsel`（26 项：含异数链候选端点/两格+双色网端点/inert 识别进历史）与 `recordimport`（14 项）真实页面闭环；`update` 循环 +3 项验证面板；既有 `v1tools`/`testdev` 更新为简化历史标签（`X链+1`/`Y翼`/`宫剩余+1` 等）。
- `web npm test`：全绿；`plugin npm test`：全绿（含 build-client stale 检查）；全量本地 tool-loop：见 §5。

## 4. Before / After

**Before = 线上续二十六 `ffa15627598f`**（R26，11:12 CST 起；真实 live URL）；**After = 本地续二十七 `c6636df0-dirty`**（代码 `c6636df`，本轮改动未提交时构建）；同一 `probe-r27-evidence.mjs`、1280×900、同盘/同操作（Before 的 bug2 盘用同一份 localStorage 草稿载入；After 用导入/同草稿）。

| 场景 | Before（线上 R26 `ffa15627598f`） | After（本地 R27） |
| --- | --- | --- |
| ① 粘贴导出记录 .json（4 节点、Nx57 0600be06） | 当题面解析 → 「已载入自定义题目 · 38 给定」DIY：38 值全变给定，候选/双色网/时间轴全丢（块仅「开始」） | 自动识别为导出记录 → 回到 Nx57（38/81 格 · 43 候选格）、3 组双色网（68 色框）、时间轴 4 节点（导入记录→逻辑工具→填 r2c1=8）；刷新保持 |
| ② 点候选 r3c2:5 + r3c6:2（或只选 r3c2、r3c6 两格 + 双色/链）→ 数链（Nx57 bug2 + 3 组双色网） | **inert「X环」**（数字 2 偶环 r3c5/r5c5/r5c6/r3c6）；r3c6 候选仍 `2 5 9`；0 删数；无逻辑节点 | **hit「异数链」删 r3c6:5**；r3c6 候选 → `2 9`；时间轴 `逻辑工具：数链（异数链） → 删 r3c6:5` |
| ③ 选强链环 8 格 + 3 组双色网 → 数链 | **inert「X环」**；r1c3:5/r8c1:5 仍在；0 删数 | **hit「强链环」删 r1c3:5、r8c1:5**；时间轴记 `逻辑工具：数链（强链环） → 删 r1c3:5、r8c1:5` |
| ④ Nx25 选 r3c1:9 + r6c3:9 → 数链历史块 | `逻辑工具：数链（X链、摩天楼） → 删 r1c3:9、r4c1:9` | `逻辑工具：数链（X链+1） → 删 r1c3:9、r4c1:9`（简化识别信息） |
| ⑤ 更新刷新后的到达页 | 只有「已更新到最新版本」确认条（无说明面板） | 自动弹「更新说明 · 续二十七」：这次实现了（6）+ 还没实现/已知限制（4）；确认条带「更新说明」重开按钮 |
| ⑥ 只选已填格 r4c8 + 3 组双色网 → 数对/鱼 | inert 数对/带鳍三剑鱼（识别了但 0 删数） | **miss**（不再靠注释凑 inert）；数链/翼仍从注释命中 active 强链环/W-Wing |
| ⑧ 只选 r3c2、r3c6 两格（不点候选）+ 3 组双色网 → 数链 | 旧版看注释凑 inert X环（0 删数） | 按两格里的双色/链候选推端点 r3c2:5/r3c6:2 → hit 异数链 删 r3c6:5；无注释则不整盘搜（miss） |
| ⑦ 环盘 r4c4:3 + r4c4:9 → 数链 | inert X环、强链环（盘面不变，不进历史） | inert X环+强链环，**盘面不变但时间轴记 `逻辑工具：数链（X环+1） · 成立但无可排除`**；撤销记录 |

截图/读数：`before/`、`after/`（`import-*.png`、`aic-*.png`、`ring-*.png`、`history-*.png`、`update-*.png`、`results.json`）；汇总图 `r27-before-after-1.png`（①②）、`r27-before-after-2.png`（③④⑤）+ `.jpg`。

## 5. 验证（本轮实际跑过）

- `web npm test`：全绿（含 `logic-tools`（带鳍鱼 4 例 + 原 10 组）、`record-import`、`logic-selection-matrix` 59/59；`r27-web-test.log`）。
- `plugin npm test`：全绿（含 `build-client --check`、store/lint/host-sync 等；`r27-plugin-test.log`）。
- 本地全量 tool-loop：**36/36 loops，672 checks，0 failed**（`artifacts/tool-loop/r27-full.log`、`r27-full.json`；含新增 `logicsel` 23 项、`recordimport` 14 项；`v1tools`/`testdev`/`update`/`qa` 全过）。
- 证据脚本：`probe-r27-evidence.mjs`（Before live / After local，After 构建 `858a4738f4e9-dirty`）— 见 §4 表；`before/results.json`、`after/results.json`。
- 分项 targeted 日志（`artifacts/tool-loop/`）：`r27-logicsel.log`（26/26）、`r27-recordimport.log`（14/14）、`r27-update.log`（21/21）、`r27-v1tools.log`（32/32）、`r27-qa.log`（23/23）。
- Live 复测：见 §6。

## 6. 线上验证（2026-12-29 12:19 CST）

- PR #55 合并：merge commit **`10bdc9cb375b5c4fc6ec36457ed7ddf2d736668d`**；deploy run [`52446483649`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52446483649) **success**（job `deploy`；本地全量 36/36 loops / 672 checks；run 内无独立 check job）。
- 线上 `version.json`：`ffa15627598f` → **`10bdc9cb375b`**（12:19 CST 起）。
- Live 复测（`probe-r27-evidence.mjs --base https://penglingwei.github.io/sudoku-board-dsh/ --tag live --out r27-evidence/live-after`；`live-after/` + `live-compare.log`；**7/7 PASS**）：
  - 导入记录 .json：回调 Nx57「已导入记录 … 38/81 格 · 43 候选格 · 时间轴 4 节点」；3 组双色网恢复；blocks 含 `逻辑工具：数链（强链环） → 删 r1c3:5、r8c1:5`、`填 r2c1=8`。Before 线上 R26（`ffa15627598f`）：同一 JSON 被当题面 → DIY「38 给定」、时间轴仅「开始」。
  - 异数链：`r3c2:5 + r3c6:2` → hit「异数链」删 `r3c6:5`（r3c6:5 消失），时间轴 `逻辑工具：数链（异数链） → 删 r3c6:5`。Before：inert「X环」0 删数、r3c6:5 仍在。
  - 强链环 8 格 + 3 组双色网：hit「强链环」删 `r1c3:5、r8c1:5`（两候选消失）。Before：inert「X环」0 删数、候选仍在。
  - 历史简化：Nx25 `r3c1:9 + r6c3:9` → 时间轴块 `逻辑工具：数链（X链+1） → 删 r1c3:9、r4c1:9`。Before：`数链（X链、摩天楼）`。
  - 更新说明面板：reload 标记后自动弹「更新说明 · 续二十七」（实现 6 / 未实现 4；确认条带重开按钮）。Before：只有已更新确认条。
  - 与本地 After 逐项一致；`compare-r27-live.log` 全 PASS（7/7）。
- 线上 `changelog.html` 复核：见 PR #55 live comment。
- 文档：live 读数补记于 main docs-live 提交（本 README / 根 README / plugin README / SKILL 11aw / `live-after/` / `live-compare.log` / `artifacts/tool-loop/r27-*.log`）。
