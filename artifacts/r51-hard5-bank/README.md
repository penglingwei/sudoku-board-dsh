# 硬核第五弹 Nx86–Nx95 · 证据与对照（2027-01-01，续五十一）

> 用户 2027-01-01：「数独网站加 10 道题，有趣，难度够高的题目」→ 10 道全新纯逻辑高难有趣硬核；网页内置 **60→70 题** / 硬核 **40→50 道**。

## 怎么看出变化（Before → After）

![before/after picker](r51-before-after-picker.png)

| | Before（线上续五十 `2a829077e71e`） | After（R51 本批） |
|---|---|---|
| 网页内置 | 60 题 | **70 题** |
| 硬核 | 40 道（Nx46–Nx85） | **50 道（Nx46–Nx95）** |
| 硬核筛选最后几张 | Nx83 / Nx84 / Nx85（SE 6.8 / 体验 9.1–9.2） | Nx92（6.9/9.4）/ Nx93（7.0/9.4）/ Nx94（**7.1**/9.4）/ Nx95（7.0/**9.5**） |
| 选关副标题 | 全部 60 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10 / 硬核 40 | 全部 70 / 宗师 3 / 地狱 5 / 炼狱 2 / 奇趣 10 / **硬核 50** |
| 新题入口 | — | Nx86 硬核 ㊶ · 25 给定 · SE 6.8 / 体验 8.4（K=27 冷开局） |
| 新题压轴 | — | Nx95 硬核 ㊿ · 25 给定 · SE 7.0 / 体验 9.5（九类十三硬招；Nx94 强链环×6 SE 7.1 为全库纯逻辑最高） |
| 线上实测版本 | `2a829077e71e`（续五十上线） | **`6f603a3d9c83`**（PR #78 合并 → deploy `53154280105` success） |

- Before 目录 `before/`：部署前直接抓取线上站点（`https://penglingwei.github.io/sudoku-board-dsh/`，当前为续五十上线版本 `2a829077e71e`；`facts.json`：`sb-version=2a829077e71e`、all 60 / hard 40、末张 Nx85、每张卡 SE/体验分）。
- After 目录 `after/`：用本批本地构建 `web/dist`（基于 main `34f0173`，含续五十 Nx76 修复 + 本批 70 题）抓取（`facts.json`：all 70 / hard 50、末 5 张 Nx91–Nx95 的 SE/体验分、Nx86 与 Nx95 载入 25 给定 · 硬核 ㊶/㊿）；部署后以 `live-after/` 真机复测为准。
- 线上 After 真机复测见 `live-after/`（`version.json` 实测 `6f603a3d9c83`：全部 70 / 硬核 50、末 5 张 Nx91–Nx95、Nx86/Nx95 载入 25 给定；`facts.json` + 截图）。

## 10 题一览（后台上看，勿提前剧透）

| ID | 给定 | 自动1 填 | K | SE | 体验 | 主看家（focus） | 硬步/类 | 看点 |
|---|---|---|---|---|---|---|---|---|
| Nx86 | 25 | 2 | 27 | 6.8 | 8.4 | Y翼 | 10 / 8 | **K=27 冷开局**（25 给定+自动1 2 格、留 54 格）；Y翼压轴，摩天楼+WXYZ×2+强链环+双线风筝×2，8 类 10 硬、19 步、0 XY |
| Nx87 | 24 | 6 | 30 | 6.8 | 8.6 | 双线风筝结构 | 8 / 7 | 七类硬招·双线风筝收尾；WXYZ+X链+带鳍剑鱼+剑鱼+强链环，7 类 8 硬、17 步、0 XY |
| Nx88 | 24 | 6 | 30 | 6.8 | 8.9 | 剑鱼（三阶鱼） | 11 / 9 | **剑鱼领衔·九类十一硬招·仅 2 步区块排除**；摩天楼×2+XYZ翼+WXYZ翼+剑鱼+带鳍X翼+强链环+Y翼×2+XY链 |
| Nx89 | 24 | 7 | 31 | 6.8 | 9.2 | 摩天楼结构 | 11 / 9 | 摩天楼×2 领衔·**九类全明星**；带鳍X翼+XY链+X翼+XYZ翼+W翼+强链环×2+Y翼，11 硬 9 类、18 步 |
| Nx90 | 24 | 4 | 28 | 6.8 | 9.2 | 第一类唯一矩形 | 10 / 8 | **第一类唯一矩形**+强链环×2；双线风筝+WXYZ×2+摩天楼+XYZ翼+带鳍X翼+W翼，10 硬 8 类、17 步、0 XY |
| Nx91 | 23 | 5 | 28 | 6.8 | 9.2 | XY链（进阶Y翼） | 11 / 8 | **23 给定**·XY链×2+强链环×2·**22 步长线**；W翼×2+带鳍X翼+X链+XYZ翼+X翼+WXYZ翼，11 硬 8 类 |
| Nx92 | 24 | 7 | 31 | 6.9 | 9.4 | WXYZ翼（4Y翼） | 10 / 6 | **WXYZ翼×2+强链环×4**；摩天楼+双线风筝+带鳍X翼+XY链，10 硬 6 类、18 步 |
| Nx93 | 24 | 7 | 31 | 7.0 | 9.4 | X链（同数链） | 11 / 7 | **X链+WXYZ翼×3+强链环×3**（SE 7.0）；仅 2 步区块排除、0 XY；双线风筝+XYZ翼+Y翼+摩天楼，11 硬 7 类 |
| Nx94 | 24 | 6 | 30 | 7.1 | 9.4 | 强链环 | 15 / 8 | **Boss·强链环×6·25 步长跑**（SE 7.1 全库纯逻辑最高）；双线风筝×2+XYZ翼+XY链+带鳍X翼+X链+W翼×2+X翼，15 硬 8 类 |
| Nx95 | 25 | 5 | 30 | 7.0 | 9.5 | 带鳍/退化剑鱼（三阶鱼） | 13 / 9 | **Boss·带鳍剑鱼+剑鱼+强链环×4·九类十三硬招**（体验 9.5 本批最高）；双线风筝+W翼+带鳍X翼+XY链×2+Y翼+WXYZ翼，13 硬 9 类 |


- 全 10 题：纯逻辑（0 强制链 / 0 回溯）、唯一解、23–25 给定、K=27–31、硬 8–15 步、6–9 类、0 步基础染色、≤2 条 XY 链；10 个主看家互不相同。
- 难度定位：**全 10 题 SE ≥6.8**（第四弹范围 5.4–6.8，本批最低=第四弹最高）；最高 SE **7.1**（Nx94 强链环×6，全库纯逻辑最高）；体验 **8.4–9.5**（第四弹最高 9.2）。
- 复核：`verify-hard5.txt`（`node puzzles/build-hard5.mjs --verify` PASS）；`hunt-stats.txt`（两轮 hunt 候选池/筛选漏斗）；`test-summary.txt`（`web npm test` 摘要）；`e2e-summary.txt`（`web npm run check:tools` 本地全量摘要）。

## 生成 / 选源

- 两轮低开局随机 carve 定向 hunt（2027-01-01；第一轮 10 workers × 40k attempts 上限、第二轮 10 workers × 60k attempts 上限；目标是 24/24/23/24/25 给定，先算开局 K ≤ 31，再 SE≥6.4 预筛，仅对通过者跑规范逻辑求解）。
- 合并去重后 **1,158 条** 纯逻辑候选完成规范路径评估（全部 0 强制链 / 0 回溯）→ **202 条 SE ≥6.8** → **21 条**规范硬步 ≥8、硬类 ≥6、K≤31、0 染色、同类 ≤4、区块 ≤7、XY ≤2、非单步 ≥12 → 按 10 个不同看家 + 体验分由易到难选 10 条。
- 未选入带鳍水母 / X环 / 第二类唯一矩形 / BUG+1：高 SE（≥6.8）候选里它们只出现在硬步 <8 或含基础染色的题里（候选池 finned-jellyfish 2、UR2 6、BUG+1 2、x-cycle 0，均未过硬步≥8 / 类≥6 且 0 染色门槛）。
- 生成器：`puzzles/build-hard5.mjs`（`--hunt` / `--finalize` / `--verify`）；`hard5-bank.json` 的 `selection` 记录完整口径与来源。

## 验证

- `node puzzles/build-hard5.mjs --verify`：PASS（独立回溯唯一解 10/10；规范路径逐步 replay；与 Nx25–Nx85 题面/解均不重复；`seRate`=bank.se=`SE_RATINGS`；web 40 额外题 / 70 题 / 无泄露）。
- `web npm test`：EXIT 0（16 组；`puzzles-extra` 40 题 / 第五弹 10 道；`se-rating` 70 题 + Nx86–Nx95 抽查）。
- `web/scripts/tool-loop-check.mjs --only picker`：**21 checks, 0 failed**（70 卡、Nx56–Nx95 40 张卡、Nx86/Nx95 载入、硬核 50、SE/体验 70 卡）。
- `web npm run check:tools` 全量本地：**46 loops / 793 checks / 0 failed**（picker 21 checks；其余 loop 不变；摘要见 `e2e-summary.txt`）。
- 插件 `dsh/plugins/sudoku-board`：未改代码（仅 README 文档同步）；插件 `reference/` 与选题目录仍 Nx01–Nx65，未新增 reference/Nx86–Nx95。

## 文件

- 新增：`puzzles/hard5-bank.json`、`puzzles/build-hard5.mjs`、`artifacts/r51-hard5-bank/`（本目录，含 `before/`、`after/`、`live-after/`、`e2e-summary.txt`、`ci-deploy.txt`）。
- 生成：`web/src/puzzles-extra.js`（40 道）、`web/src/se-ratings.js`（70 题）。
- 代码/文案：`web/scripts/gen-puzzles-extra.mjs`、`web/scripts/gen-se-ratings.mjs`、`web/src/app.js`、`web/src/update-notes.js`、`web/index.html`、`web/site.webmanifest`、`web/changelog.html`、`web/scripts/tool-loop-check.mjs`（picker）。
- 测试：`web/test/puzzles-extra.test.mjs`、`web/test/se-rating.test.mjs`。
- 文档：`puzzles/README.md`、`web/README.md`、根 `README.md`、`dsh/plugins/sudoku-board/README.md`、`.agents/skills/sudoku-board-dev/SKILL.md`。

## 上线（2027-01-01 23:04 CST）

- PR [#78](https://github.com/penglingwei/sudoku-board-dsh/pull/78) 合并 `6f603a3d9c835a1ac5efbcfbd266f0da29c2f2c0`（base `34f0173`，含续五十 Nx76 修复）；**Deploy web to GitHub Pages** run [`53154280105`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/53154280105) **success**（14:49:33Z → 15:04:19Z，约 14m46s；`npm test` EXIT 0、build、`check:tools` **46 loops / 793 checks / 0 failed**、publish）。
- 线上 `version.json` / `<meta sb-version>` 实测 **`6f603a3d9c83`**；`live-after/facts.json`：全部 70 卡 / 硬核 50 张；硬核末 10 张 SE/体验 = 6.8/8.4 … 7.1/9.4、7.0/9.5；Nx86 载入 `硬核 ㊶ · 25 给定`、Nx95 载入 `硬核 ㊿ · 25 给定`；页脚「内置 70 题」。
- 上线后回填（根 README / 本 README / `ci-deploy.txt` / `live-after/` / 插件 README / SKILL / puzzles README）只改文档与证据，不触碰 `web/**`，不触发二次部署；最终线上版本仍为 merge `6f603a3d9c83`。

## 未做 / 已知限制

- 未做真机手测（headless 1280×900 真实鼠标 + 单测/E2E 覆盖）。
- 新题只进网页内置；`reference/Nx86–Nx95.json` 未入库、未并入 `classic-bank.json` / `served`（与第三/四弹一致）；右边栏选题目录仍 Nx01–Nx65。
- 全库 70 题里 7+ 仍只有第三弹 Nx73–Nx75 三道；第五弹全为纯逻辑（SE 6.8–7.1），没有新增强制链/回溯示例。
- 第五弹 K=27–31（自动1 填 2–7 格），没有 K=23–26 极冷开局（把 SE 拉到 6.8–7.1 强链环多连的取舍）。
- 未改评分公式/权重/关卡档位（硬核仍 6 点档）。
