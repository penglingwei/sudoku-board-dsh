# 测试开发页 `/test/`：地址链路 + 候选多选技巧工具模块 — Before / After 证据（2026-12-27 晚（续五））

用户同线程：
- 17:41 UTC：「这样建立一个测试链路的机制：测试网页是一个子网页，然后我再斜杠一下，输入一些地址啥的，你能设计一下吗？测试网页」
- 17:46 UTC：「测试网页呢，加一个工具模块，就是说把三剑鱼啊、XYwings啊、X链啊这些标准的工具做成一个按钮。什么意思呢？就是说我会多选几个候选框，然后我会点某一个工具，然后就会触发这个工具的删数啊什么的…你应该先正向去理解我的意思，然后再加到测试开发页里」
- 17:46 UTC：「也就说如果切到这个工具栏，那就是默认就是多选呗，是不是？」

## 交付（首版）

**子页 `/test/`**（`web/dev/` 构建 → `dist/test/`；不污染主盘，同时部署到 GitHub Pages；带独立顶栏：← 返回数独 + GitHub 图标）：

1. **地址链路（测试链路）**
   - 顶栏地址输入：`/Nx36/Nx34/Nx25`（用 `/`、空格、逗号分隔；也接受整条 URL、`?addresses=`、`#/Nx36/Nx34`、`/test/Nx36/Nx34` 深链）；未知地址提示（仅支持内置题号 Nx25–Nx55）。
   - 地址栏深链：`/test/Nx36/Nx34/Nx25` → GitHub Pages `404.html` 兜底 → `/test/?addresses=Nx36%2FNx34%2FNx25`；`?addresses=` 直链；`#/Nx36/Nx34`。
   - 聊天斜杠命令 **`/sudoku-test <地址...>`**（DSH 插件）：`/sudoku-test Nx36/Nx34/Nx25` → 回复 `/test/?addresses=Nx36%2FNx34%2FNx25` 链接与用法；空输入 = 默认链路 `Nx36/Nx34/Nx25`。
   - 链路节点：可点切换（每节点有独立盘面/候选/记录/撤销栈）、上一题/下一题、节点状态（当前 / 待测 / 已测 N · 删 M）；常用地址快捷 chips：`Nx36 三剑鱼`、`Nx34 XY-Wing`、`Nx25 X链`、`Nx49 W-Wing`、`Nx53 剑鱼/X翼`、`Nx55 X翼/X链`；URL 同步 `?addresses=`。
2. **工具模块（默认候选多选）**
   - 进入工具模块默认就是**候选多选**（`候选多选 · 开`）：点候选框＝选中/取消，可多选（不是选格）；chips 可单删/清空；未选候选框时点技巧按钮＝**整盘查找**。
   - **32 个已实现检测器按钮**（sudoku.coach 目录；`lib/techniques.mjs`，与 fast-think 同一引擎）：鱼（三剑鱼 / X翼 / 水母 / 带鳍）、翼（XY-Wing / XYZ-Wing / W-Wing）、链（X链 / XY链）、单数结构（摩天楼 / 双线风筝 / 起重机）、数组（显/隐性数对/三数组/四数组/隐性数组）、区块排除法、简单着色、唯一性（唯一矩形 1/2、BUG+1）、单数/余数；按组展示。
   - 点按钮 → 用 `detectTechnique` 按所选候选框的格校验（selection authoritative：所选必须落在模式里；未选＝整盘）：
     * **命中** → 自动应用：删数（候选移除 + 红线 ghost + 目标格红字删除线）、必要时填数（自动清同行/列/宫同数字候选）、模式格蓝框高亮、结果面板（命中 + 说明 + 删/填 chips）；清空选择；写入记录；可**撤销**（恢复盘面 + 记录标「已撤销」）。
     * **未在所选** → 该技巧在别处存在（列出位置/删数），盘面不变、不删数；提示清空选择后再点＝整盘查找。
     * **未命中** / **成立但无可删可填** / **未支持** 均有明确反馈且不改盘面。
   - 地址/记录：`测试链路记录`（#n / 地址 / 技巧 / 选中个数 / 结果 / 删填 / 已撤销）；`复制测试记录` 生成可复制文本（含链路、构建版本、每步选择/结果/删填）；`重载本题` 恢复题目最初 + 全标候选并清本题记录。
3. **盘面**：与主站同配色「纸墨清朗」（浅/深色 `data-ds-dark-theme`）；9×9 + 固定 3×3 候选位；给定黑体 / 填数（自动1/技巧）蓝色 + 淡蓝底；候选蓝底表示已选；ghost 红色删除线；模式格蓝框；手机/平板/桌面响应式（390 宽无横向溢出）。

## Before / After

- **Before** = 线上旧构建 `33d9bf3dd095`：`/test/` 是 GitHub Pages 默认 404（`Page not found · GitHub Pages`），无测试子页、无工具模块、无 404 深链回退；首页也无 GitHub 图标。
- **After** = 本 PR 构建 `667efe7f0810-dirty`（本地 `web/dist`）；真实 Chrome CDP 鼠标（1280×900）/ 真触摸（390×844，半径 26–30）。
- 证据图：`test-dev-before-after.png`（① 线上 404 vs 测试开发子页；② 7 个候选框多选 → 点三剑鱼 → 删 r9c4:4；③ Nx34 选 3 个候选框 → XY-Wing → 删 r3c2:8、r3c3:8 + 手机真触摸同流程）；原图在 `before/`（404 + 首页 Before）、`after/`（初始/已选/三剑鱼/XY-Wing/手机全页 `dev-phone-after-xywing.png` 390×2367 + `dev-phone-after-top.png` + 首页 After）。
- 关键数据（`after/results.json`，桌面 1280×900）：
  | 步骤 | 地址 | 选择 | 结果 | 删数 | ghost | 候选数 | 记录 |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | 初始 | Nx36（链路 Nx36/Nx34/Nx25） | 0 | — | — | — | 223 | 0 |
  | 选 7 个候选框（r1c1:4,r1c2:4,r1c5:4,r2c2:4,r2c5:4,r9c1:4,r9c2:4） | Nx36 | 7 | — | — | — | 223 | 0 |
  | 点「三剑鱼」 | Nx36 | 0 | hit/swordfish | r9c4:4 | r9c4:4 | 222 | 1 |
  | 切 Nx34，选 r2c5:9 / r2c2:8 / r3c4:8，点「XY-Wing」 | Nx34 | 0 | hit/y-wing | r3c2:8, r3c3:8 | r3c2:8, r3c3:8 | 230 | 2 |
  | 手机 390×844 触摸：Nx34 点 3 个候选框 → 点 XY-Wing | Nx34 | 3→0 | hit/y-wing | r3c2:8, r3c3:8 | 同左 | 232→230 | 1 | 无横向溢出（scrollW=390） |
- 其它闭环覆盖（`testdev` 18 checks，真实鼠标+触摸）：撤销恢复 ghost/候选与记录标已撤销；未选候选框整盘查找（命中说明含「整盘查找命中」）；Nx25 X链（删 r1c3:9、r4c1:9）；Nx36 只选 r5c5:1 点三剑鱼 → 未在所选（盘面不变）；清空选择；复制记录文本；地址输入 `/Nx49/Nx53`（URL 同步、Nx49 W-Wing 删 4、重载本题清记录恢复 223）；未知地址 `Nx99/foo` 提示且不改链路；上一题/下一题；手机触摸 XY-Wing。

## 验证

- `web`: `npm test`（含新 `test/test-chain.test.mjs`：地址 token/URL/`/test/` 深链/404 redirect/`/sudoku-test` 回复）通过；`npm run build` 自检通过（`test/dev.js` 102 KB、`404.html`）；`npm run check:tools` → **23/23 loops / 421 checks / 0 failed**（`testdev` 18 checks / 22.4s；见 `artifacts/tool-loop/local-report.json`、`testdev-report.json`、`local-run.log`）。
- 插件 `npm test` 12 套件通过（`host.test.mjs` 断言 `/sudoku-test` 命令注册与回复；`client.js` 未改）；`ui-check --classic` → **83/83 classic checks, 31 screenshots**（顶栏新增 GitHub 图标不回归）→ `artifacts/tool-loop/uicheck-classic-2026-12-27d.log`。
- `artifacts/github-link/`：Before/After 首页顶栏截图 + 几何数据（见该目录 README）。
- 线上验证（部署后）：见 PR 评论与本目录后续 live 节。

## 限制 / 后续

- 地址目前只解析**内置题号**（`Nx25`–`Nx55`，`Nx35` 不存在）；`sudoku.coach` 题面链接 / 外部页面 URL 暂不加载（提示未识别）。`?puzzle=` 深链主站未加（只在测试页地址/URL 层）。
- 检测器支持 32 个；目录中 15 个未实现（AIC、3D Medusa、WXYZ-Wing、UR 3–6、空矩形、Disjoint Groups、强制链等）不在按钮里。
- 未选候选框＝整盘查找并按整盘应用；所选候选框只按**格**参与 selection（同一格内选哪个候选不影响该格是否在所选），与 fast-think `match --selection` 同语义；多选候选框的格恰好覆盖模式时命中，只覆盖部分时 `preferMatches` 取覆盖最多者（可能在模式外选到 1 格也被算入覆盖）。
- 手机 390 宽时盘面候选位约 12–13px，适合测试用；Pad/电脑更舒适。
- 本页不写主站 localStorage / 进度 / 快照；主站不受影响。

## 线上验证（2026-12-27 晚，PR #34）

- 合并：PR #34（`0af7b2d01aad7097568cf8f12be7483c644be05a`）→ deploy run `52093710786` 成功 → gh-pages `d72d537e`；线上 `meta sb-version` / `version.json` = `0af7b2d01aad`（旧 `33d9bf3dd095`）。
- 深链 404 兜底：`GET https://penglingwei.github.io/sudoku-board-dsh/test/Nx36/Nx34/Nx25` → 最终 `https://penglingwei.github.io/sudoku-board-dsh/test/?addresses=Nx36%2FNx34%2FNx25`，`[data-dev-board]` 挂载、`boardAddr=Nx36`、标题「数独 · 测试开发页（技巧工具模块 + 地址链路）」→ `live-after/deeplink.json`、`live-after/dev-deeplink-test-Nx36-Nx34-Nx25.png`。
- 线上 `--only testdev`：**18/18 checks 通过**（53.0 秒）→ `artifacts/tool-loop/live-v34-testdev-report.json`、`live-v34-testdev-run.log`。
- 线上 `live-after`（`evidence-dev.mjs --tag live-after`，真实鼠标+手机触摸）：7 选→三剑鱼 删 r9c4:4（223→222）、Nx34→XY-Wing 删 r3c2:8,r3c3:8（232→230）、手机 390×844 触摸 XY-Wing 命中且 `scrollWidth=390`；截图/数据 `live-after/`。
- 首页 GitHub 图标线上实测与 After 一致（桌面 `right=1260/top=11/38×38`；手机 `right=378/top=60/44×44`）→ `live-after/main-*.png`、`results.json`。
