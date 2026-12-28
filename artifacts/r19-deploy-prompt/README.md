# 续十九（R19）证据 · 一键复制部署 Prompt + 正式页也有工具页签 + 工具键精简成 5 个（数对 / 数链 / 翼 / 鱼 / ALS）

用户 2026-12-28 晚反馈：
1. 18:56「加一个按钮，一键复制 prompt，给别人的 AI Agent 把项目拉到本地 / 部署成他们自己的 GitHub Pages」
2. 19:02「V1 测试页里头的那个技能工具在哪啊？我看到的最后一个还是 ALS 嘞」「其实 ALS 也能算是一个，比如说 XWings、XYWings 这种的某一个选项」
3. 19:06–19:16「工具现在下面分了很多栏，是因为工具太多了…就数链、ALS、数对这仨吧」「『鱼』这个工具，不管带不带鱼鳍，都包含在这个按键里」「都不用『更多』，你就是这几个键。之前其他工具是放数字啊、颜色啊，咱们就放这几个子工具」「数对、数链、翼、鱼、ALS」「我都点到那个对应的数字的起点跟终点了，那其实数列基本上都能查出来」「这些工具都在历史记录里，以后分析删数的时候用了哪些工具，其实就不用猜了」「现在定下的工具实现尽可能多的例行测试，面向测试的开发」「设计美学，数独里的抖音」

## 身份

- **Before** = 线上 R18 `5314c752`（2026-12-28 约 18:50 上线；正式页 8 页签无工具、无部署 Prompt；`/v2/` 工具页签是 9 组 18 按钮大面板）；于 R19 部署前抓取。
- **After（本地）** = 本 PR 构建的 `web/dist`（`version dev-*`）；同一台机器 1280×900 浅色 + 真实鼠标 CDP 探针 `probe-r19.mjs`。**After（线上）** = 合并部署后 `live-after/`（见文末线上验证）。
- 同一脚本 `probe-r19.mjs` 跑 Before（`before`）与 After（`after`/`live-after`）；`tool-loop-check.mjs` 的 `testdev`（30）/`v1tools`（17）/`deployprompt`（15）另做交互闭环。

## 改动摘要

- **一键复制部署 Prompt**（`web/src/deploy-prompt.js`，单测 `web/test/deploy-prompt.test.mjs`）：`buildDeployPrompt` 27 行 / 1855 字，给 AI 编程 Agent 的中文步骤：`gh auth status` → `OWNER=$(gh api user --jq .login)` → `gh repo fork penglingwei/sudoku-board-dsh --clone --default-branch-only` → 开 Actions 写权限 → `gh workflow run deploy-web.yml --repo $OWNER/sudoku-board-dsh --ref main` → 配 `pages`（`source[branch]=gh-pages`、`source[path]=/`，已有则 PATCH）→ 等 `pages.status=built` 验证 `/` 与 `/v2/`；含本地备选 `git clone … && npm ci && npm run build && python3 -m http.server -d dist 8080`；明确不改原仓库、不提交密钥、私有仓库 Pages 限制、报告还差哪步。入口三处：顶栏 `[data-web-deploy-prompt]`（≥1040×560 显示，GitHub 图标左侧）、说明弹层/说明 details 里的 `[data-web-deploy-help]`（说明 + 只读 textarea + 复制按钮 + 地址提示）、页脚 `[data-web-deploy-prompt-footer]`（<1040 显示）。点击复制成功：按钮变绿「已复制 ✓」2.2s 后复原 + 状态提示（4.6s 自动消失）；失败：提示「复制失败：已打开『说明』——请手动全选复制上面的部署 Prompt…」+ 自动打开说明并滚到 Prompt 区。
- **正式页 `/` 也有「工具」页签**（`web/src/app.js` 两页都传 `logicTools`；`87-board-card.js` 新增 `logicTools.defaultTools`，`/v2/` 默认工具、正式页默认仍高亮）：两页都是 9 页签（工具 + 填数/候选/着色/高亮/链/候选色/双色/ALS）；DSH 卡片/侧栏不传 `logicTools` → 行为不变（8 页签）。
- **工具键精简成 5 个主键**（`lib/logic-tools.mjs` `LOGIC_FAMILY_TOOLS` + `runLogicTool` 家族聚合；`75-render-ui.js` 工具页签选项区；`76-logic-tools.js` 结果回执卡；`87-board-card.js`；`web/styles.css` 续十九段）：
  - **数对** = 显/隐 数对 · 三数对 · 四数对；**数链** = 同数链（X链/摩天楼/双线风筝/起重机）+ 异数链（XY链）；**翼** = XY-Wing / XYZ-Wing / W-Wing；**鱼** = X翼 / 三剑鱼 / 水母 + 带鳍（退化）鱼。
  - 5 个键（数对/数链/翼/鱼/ALS）+ 清空所选，排在原来数字键的 **3 列 × 2 行**网格里（同款圆角 + 线性小图标 + 浅蓝纸墨渐变；清空所选为中性幽灵键）；**不再有 9 组 18 按钮面板，也没有「更多」**（旧细项工具不再显示在网页；lib 保留作家族成员/兼容）。
  - 选择在**家族内**按最大覆盖取最佳（`runLogicTool` 家族级 selection）：如选 7 格三剑鱼只判三剑鱼，不误带只擦到 1 格的水母/带鳍鱼；数链**只选起点 + 终点**（两个候选所在格）即命中对应链（Nx25 同数链 → X链/摩天楼；Nx34 异数链 → XY链）；选错格 → `elsewhere` 不改盘。
  - 命中后同一条统一历史节点（补全缺失候选 + 删候选 + 填数 + 剪失效标注），节点 / 反馈 / 结果回执都写明 **键 + 判定的具体技巧 + 删/填**：`逻辑工具：数链（X链、摩天楼、XY链） → 删 r1c3:9…`；结果回执卡 `LogicResultView`（命中徽标 + 键名 + 技巧名 + 删数 + 逐条 why + 已记入时间轴·可撤销），无面板常驻。
  - ALS 是 5 键之一：点 ALS 切到 ALS 页签（构建器 / 查看清除），不跑自动检测。
- **历史 / 导出**：`web/src/export-docs.js` 导出记录新增「逻辑工具记录」段（每步：工具 + 技巧 + 删/填；撤销行单列），回放 JSON 保留完整标签；以后把过程记录贴给助手，用了哪些工具/技巧不用猜。
- **手机页签 5 列**（`web/styles.css`）：正式页多出第 9 个页签后，≤959 原 4 列会变三行，390×844 把快捷行顶到更新条之下；360–959 改 5 列（5+4 两行，与 R18 8 页签两行同高）；<360 保持 4 列。qa 390×844 开更新条时 `qBottom=775`、toast `top=774`（同 R18）。
- **例行测试**：`web/test/logic-tools.test.mjs` 新增家族结构/成员/整盘/端点选择/误带/elsewhere 断言；`tool-loop-check.mjs` 新增 `v1tools`（17：正式页 5 键、数链整盘、Nx25 同数链端点、Nx34 异数链端点、翼端点、4 键逐个跑、ALS 切页签、手机 390）与 `deployprompt`（15：顶栏/弹层/页脚、Prompt 内容、2.2s 复原、盘面不动、/v2/、1024/768/390、失败回退）；`testdev` 更新为 30（5 键、鱼选 7 格只出三剑鱼、ALS 切页签、手机）；`toolkeys` 更新 9 页签 + G。

## before-after.png（`probe-r19.mjs`；Before=线上 R18 `5314c752` / After=R19 本地）

| 行 | 内容 | 关键读数（Before → After） |
|---|---|---|
| A 正式页一键复制 | 顶栏按钮 + 复制态 | Before：正式页 8 页签、无 `[data-web-deploy-prompt]`、说明无部署区 → After：顶栏「复制部署 Prompt」在 GitHub 左侧（x 1088..1214 / GitHub 1222..1260，y 13/11）；点击后剪贴板收到 1855 字（含 `gh repo fork --clone --default-branch-only`、`source[branch]=gh-pages`、`npm ci`+`npm run build`、`http://localhost:8080/`、`/v2/`）；按钮变绿「已复制 ✓」+ 状态提示；2.2s 后复原；盘面 24 给定 / 时间轴 `['开始']` 不变 |
| B 说明弹层部署区 | 只读 textarea + 复制 | Before：说明弹层滚到底无部署区 → After：部署区可见（taLen 1855，head「你是一个 AI 编程 Agent…」），提示 `<用户名>.github.io/sudoku-board-dsh/`；点弹层复制 → 同一份 Prompt、按钮「已复制 ✓」 |
| C 工具页签 | `/v2/` 9 组 18 按钮 → 5 键 | Before：工具* 默认，9 组（`singles=2, subsets=3, intersections=1, fish=3, finned-fish=1, wings=3, chains=2, coloring=1, uniqueness=2`），18 工具，`opts=['tool:clear:dis']`，无部署按钮 → After：5 键 `['family:subsets','family:chains','family:wings','family:fish','family:als']` + `tool:clear:dis`，labels `['数对','数链','翼','鱼','ALS','清空所选']`，无旧工具节点/无面板 |
| D 数链一键命中（正式页） | 5 键 + 结果回执 | After：点「数链」（整盘）→ hit，matched `X链、摩天楼、XY链`，删 10 个（r1c3:9、r4c1:9、r1c6:5…），补 57 格候选，pattern 6 格；时间轴 `逻辑工具：数链（X链、摩天楼、XY链） → 删 …`；回执卡 + 紫框；撤销回 24 给定/0 候选（testdev/v1tools 覆盖） |
| E 响应式 | 手机 390 / 768 / 1024 | 1024：顶栏按钮隐藏（w=0），说明弹层可复制（1855）；768：顶栏隐藏、页脚「复制部署 Prompt」可见且可复制、说明 details 可复制；390：顶栏隐藏、页脚按钮可见可复制、说明 details 可复制、scrollW==390；复制失败：状态「复制失败：已打开『说明』…」+ 弹层自动打开且部署区在视口内（y 397，taLen 1855） |

## 本地验证

- 全量 `node scripts/tool-loop-check.mjs`（本地 `web/dist`）：**33 loops / 570 checks / 0 failed**（见 `artifacts/tool-loop/r19-full.json`）。
- `dsh/plugins/sudoku-board`：`npm test` 12 套件通过（`artifacts/tool-loop/r19-plugin-test.log`）；`ui-check --classic` 83/83（`artifacts/tool-loop/r19-uicheck-classic.json`）。
- `web npm test`：deploy-prompt / logic-tools（含 4 家族 + 端点链）/ export-docs（逻辑工具记录）/ 视觉规范 29 项通过（`artifacts/tool-loop/r19-web-test.log`）。

## 线上验证（已回填）

- PR #47 合并 `8a3ea3970cf4504d068147fdd80ff79943bf23cc`；deploy run `52288226858` 成功；线上 `version.json` = `8a3ea3970cf4504d068147fdd80ff79943bf23cc`（2026-12-28 19:59）。线上 `--only deployprompt,v1tools,testdev,toolkeys,quickkeys`：**88 checks / 0 failed**（toolkeys 7、quickkeys 19、testdev 30、v1tools 17、deployprompt 15，`artifacts/tool-loop/live-r19-loops.json`）；线上 `probe-r19`（正式页 5 键 + 数链回执 + 部署 Prompt 顶栏/说明/页脚/复制态/失败回退 + `/v2/` 5 键）复测见 `artifacts/r19-deploy-prompt/live-after/`。

**线上复测读数**：见 `artifacts/r19-deploy-prompt/live-after/results.json`（线上 After：顶栏复制 1855 字 Prompt → 已复制 ✓ → 2.2s 复原、盘面 24/`开始` 不动；说明弹层部署区 1855 字 + 复制；正式页 `tools*` 5 键、数链 hit `X链、摩天楼、XY链` 删 10 个；`/v2/` 5 键；1024/768/390 响应式；失败回退）与 `artifacts/tool-loop/live-r19-loops.*`。
