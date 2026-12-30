# 续三十六（R36）证据与说明：右边栏对齐第一批——选择题目（Nx01–Nx65）/ 切题 / 每题目进度 / SE / 做过 / 随机

## 0. 来源
- 2026-12-29 17:24 用户：「数独 dsh 右边栏插件跟 github pages 网页对齐，功能都对齐」→ R34/R35 先做了计时/求解器/完成卡，右边栏对齐顺延。
- 2026-12-30 11:47 用户：「昨天网络断了导致没有开发完的需求还在开发吗？」（trigger `ea5991969328d398daa2dbd7d614cb48`）→ 本批继续兑现右边栏对齐第一块：题库/选关/SE/做过/进度/切题；同时把 11:57 的 ALS/数链/误判需求列为续三十七、12:08 的求解器图片提示列续三十八。
- 本批范围：右边栏「选择题目」+ 切题 + 每题目进度 + `sudoku_board action=puzzle`；未改网页 `web/src/*`（只更新 update-notes/changelog/E2E 断言）。

## 1. Before / After 证据（真实 Chrome，420×780 右侧栏，1280×900 视口）
- **Before** = 线上续三十五 `6e445f08` 的 `client.js`（`before/r35-sidebar-before.png`）：右边栏只有当前题 MaEw + 记录/分析/提示 + 8 个编辑工具；**无「选择题目」按钮、无 Nx01–Nx65 目录、无切题/进度/SE/做过/随机**（`before/facts.json`: `trigger:false, head:false`）。
- **After** = 续三十六本地树（`after/`，同一 seed 盘、同一 420×780 侧栏）：
  - `after/r36-picker-all.png`：顶部「选择题目 Nx55 · 硬核 · SE 6.7 / 已做 1」+ 目录 65 卡（Nx01–Nx65）；9 等级 chips（硬核/奇趣/炼狱/地狱/宗师/大师/挑战/进阶/中等）顺序一致 + 做过 + 全部；每卡含编号/关卡名/等级/SE 参考分/已填 n/81/候选 m/进度条；Nx55 = 硬核 · SE 6.7 · 已填 24/81 · 候选 0。
  - `after/r36-picker-hard.png`：点「硬核」→ 20 卡且全部 `data-sb-puzzle-level=硬核`；`hard` 截图；点「中等」→ 3 卡（Nx01–Nx03）。
  - `after/r36-picker-done.png`：做过筛选（stub 标 Nx56 已做）→ 1 卡 Nx56（已填 30/81 · 候选 12）；全部 → 65。
  - `after/r36-sidebar-nx55.png`：点 Nx55 → POST `/puzzle {id:"Nx55",sessionId:"sess-ui"}`；目录关闭；当前题标签 `Nx55 · 硬核 · SE 6.7`；棋盘重挂为 Nx55（24 给定）；侧栏 live post 为 Nx55/24 值/stateId `76481cb7`；其他设备通过 current-card 轮询跟随（Host 测试覆盖）。
  - `after/r36-sidebar-restored.png`：切 Nx56 → 在 localStorage 放 Nx55 旧草稿（`savedAt:1000`，r1c1=1）→ 切回 Nx55（stub 返回 `restored:true`，updatedAt 更新到 13:00 之后）；`skipStaleDraftGuard` + 题目稳定 scope 生效 → 最新 live post 为 Nx55/25 值/r1c1=1/stateId `ca3fe8ca`（旧草稿恢复 marks+timeline）；若不跳过守卫会被当过期草稿丢弃。
  - `after/r36-sidebar-after-reset.png`：点「重做」→ 时间轴末出现「重启」；`onEditorState` 捕获 → POST `/puzzle-progress {id:"Nx55",clear:true}`（`facts.I.clears=["Nx55"]`）；live post 回到 Nx55/24 值/stateId `76481cb7`。
  - 其它实测：随机一题 switches `["Nx55","Nx56","Nx55","Nx41"]` → 当前 Nx41；Esc 关闭目录；360px 窄侧栏目录 rect 在壳内（`l=310,r=670`，壳 360 宽、vw 980 居中）无横向溢出、65 卡可滚动；× 关闭。
- **对比图**：`r36-before-after-1.png`（左 Before R35 侧栏 / 右 After 选择题目目录）、`r36-picker-restored.png`（左目录 / 右切回 Nx55 草稿恢复）。

## 2. 实现清单
- **目录**：`dsh/plugins/sudoku-board/lib/puzzle-catalog.mjs`（`scripts/gen-puzzle-catalog.mjs` 从 `reference/Nx01..Nx65.json` + `web/src/se-rating.js seRate` 生成；65 题 id/title/subtitle/level/givensCount/SE/givens；不含答案）；等级顺序 `PUZZLE_LEVEL_ORDER = 硬核/奇趣/炼狱/地狱/宗师/大师/挑战/进阶/中等`。
- **Host**（`index.js`）：`GET /puzzles`（65 题 + levels + currentId + 每题 progress）；`GET /puzzle`（当前或 `?id=Nx55` 预览 card/restored/source/stateId）；`POST /puzzle {id,sessionId}`（校验 Nx01–Nx65；离开存 `puzzle-progress/<id>.json`；写 current-card + sidebar/live 镜像 + `puzzleSwitch:true`；返回 `ok/id/title/card/updatedAt/puzzleSwitch/restored/stateId`；同题 no-op；MaEw/Mefr/导入题不存）；`POST /puzzle-progress {id,clear:true}`；`GET /current-card` 响应旧字段 `card/ok/source/updatedAt` 不变；`sudoku_board` action `puzzle`（别名 `switch-puzzle`）返回同字段 + note，不发 card fence。
- **Client**：`src/90-sidebar.js` 顶部 `选择题目`（`data-sb-puzzle-trigger`）/`data-sb-puzzle-current`/已做计数；目录 `data-sb-puzzle-picker`、`data-sb-puzzle-filter`（9 等级 + 做过 + all）、`data-sb-puzzle-card`（`data-sb-puzzle-level/se/filled/candidates/progress/current`）、`data-sb-puzzle-random/close/count/error`；切题 POST → parseSpec → remount（`puzzleSwitch:true`）；`draftScope:'sidebar:'+(puzzleId)`；`skipStaleDraftGuard`；`onEditorState` 检测 `kind:'restart'` 清存档；`fetchPuzzleSwitch()` 从 `/puzzle` 读标记（不破坏 current-card GET 形状）；挂载/切题/开目录刷新 `/puzzles`。
- **Draft**（`src/80-draft.js`）：`pruneDraftStorage` 保留全部 `sidebar:` 草稿；加载时把旧 `sidebar:<updatedAt>` 草稿/UI 草稿迁移到新题目稳定 key。
- **BoardCard**（`src/87-board-card.js`）：新增 `skipStaleDraftGuard` prop；旧草稿过期守卫在该 prop 为 true 时跳过。
- **Harness**：`ui-check/harness-entry.js` stub 支持 `/puzzles`（可选 `opts.levels` 顺序）、`/puzzle`、`/puzzle-progress`，current-card 响应带 `puzzleSwitch`，`__renderSidebar` 支持 `opts.puzzles/puzzleCards/restoredIds/levels`；新增独立侧栏脚本 `harness/r36-ui-check.mjs`（本次执行 13 项）。
- **测试/文档**：`test/puzzle-switch.test.mjs`（8 组，接入 `npm test`）；update-notes 续三十六；changelog #c36；README、web/README、plugin README、SKILL 11bf；`web/scripts/tool-loop-check.mjs` 更新说明断言随批次（续三十六关键词，保留旧关键词）；E2E loop 数不变（40 loops / 725 checks）。

## 3. 验证记录
- `cd dsh/plugins/sudoku-board && npm test`：EXIT 0（含 `test/puzzle-switch.test.mjs` 8 组；`test/build.test.mjs` client.js 新鲜度通过）。
- 真实 Chrome 侧栏 harness：13 项全过（见 §1 与 `after/facts.json`）；`logs/r36-ui-check.log`。
- `ui-check/run.mjs`：见 `logs/r36-uicheck.log`（若全量运行较慢，本批同时保留原有聊天卡/侧栏测试）。
- `cd web && npm test` + `npm run build` + 全量 `npm run check:tools`：见 PR 与 `logs/`。
- Before/After：真实 Chrome 截图（同 420×780 侧栏、同 1280×900 视口；Before 用 R35 `client.js` 同 harness 渲染）。

## 4. 已知边界 / 下一批
- 右边栏其余网页能力（计时/暂停、完成卡、数独求解器、导入/导出、说明/帮助、更新说明、部署 Prompt、逻辑工具页签）尚未对齐，继续下一批。
- 题库范围：侧栏 Nx01–Nx65（65）；网页选关 50 题（Nx25–Nx34、Nx36–Nx75，无 Nx35）；是否统一待确认。
- 切回恢复 marks/timeline 依赖本机 localStorage 草稿；Host 只存 base card + 最近 live state（用于进度/已做/镜像）；换设备/清缓存回到 base card（该题 live state 仍保留供已填/候选展示）。
- 真机触摸未手测；360px 窄侧栏用真实 Chrome 鼠标验证。
- 11:57 用户新需求（ALS 子菜单「执行」真实删数；数链先画链+标删数+「执行」按钮，染色/强弱链笔记相关性加权；风筝线/摩天楼误报 X+1 与命中策略却无删数）→ 续三十七；12:08 求解器提示图片化 → 续三十八。

## 5. 线上验证（2026-12-30 12:25 CST）
- 合并：PR #65 → merge commit `08c9ac89c60b28af2aa7d76a1e017b0bad440079`；deploy run [`52677134285`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52677134285) **success**：全量 **40 loops / 725 checks / 0 failed**（含 finishcard/timerfinish/alswxyz/deployprompt 等，04:25:37 UTC 发布）。
- 线上 `version.json` = **`08c9ac89c60b`**（builtAt `2026-12-30T04:14:00.410Z`）；`index.html` meta `sb-version=08c9ac89c60b` + `app.js?v=08c9ac89c60b`；live-after 探针 **8/8 PASS**（version/index/app.js/v2/styles + 解码 app.js 含续三十六 update-notes 与「选择题目/切题/Nx01–Nx65」+ `data-sb-puzzle-trigger`/`puzzleSwitch`；见 `live-after/facts.json`）。
- 说明：侧栏选题目/切题逻辑在 DSH 插件 `client.js`/`index.js`（本 PR 已合入仓库 main；DSH 侧栏使用本地插件，需刷新 DSH Web 页面/重载插件后生效）；GitHub Pages 线上为同版本 `08c9ac89c60b` 的网页端（update-notes 续三十六已随本次上线）。
- 证据提交：本批 artifacts/live-after 为合并后回填（artifact-only 提交，不改 `web/**`/`client.js`/`src/**`，不触发重新部署）。
