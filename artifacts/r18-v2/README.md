# 续十八（R18）证据 · 测试页改成 `/v2/` 版本预览页（正式页同款 + 逻辑工具 + 地址链路）+ 计时器（可暂停）

用户 2026-12-28 晚反馈：
1. 17:16「测试页应该和正式页基本一样，然后多了数对之类的工具，路径应该是版本号，而不是 test 这个字段」
2. 18:05「加上时间记录，时间可以暂停」

## 身份

- **Before** = 线上 R17 `eb486dc5`（2026-12-28 约 18:09 上线；正式页无计时器、旧 `/test/` 开发页仍在线上）；于 R18 部署前抓取。
- **After** = 本 PR 的 R18 本地构建（`web/dist`，`version dev-*`）；同一台机器 1280×900 浅色、真实鼠标/键盘 CDP 探针 `probe-r18.mjs`。
- 同一脚本 `probe-r18.mjs` 跑 Before（`before`）与 After（`after`）；`testdev` 闭环 29 断言另由 `tool-loop-check.mjs` 覆盖。

## 改动摘要

- **路径 `/test/` → `/v2/`**：`web/build.mjs` 不再构建旧 `web/dev/` 开发页（`dist/test/` 不再产出），改为把正式页同套产物复制到 `dist/v2/`（index/app/styles/changelog/version/manifest/icons/touch 图标）；`web/src/app.js` 按 `location.pathname` `/v2/` 启用预览能力（`IS_V2`）；根 `404.html` 把 `/v2/Nx36/Nx34/Nx25` 深链（及旧 `/test/...`）转到 `<prefix>/v2/?addresses=…`；`lib/test-chain.mjs`、`/sudoku-test` 命令、`web/test/test-chain.test.mjs`、`host.test.mjs` 改 `/v2/`（旧 `/test/` 形式仍兼容解析/重定向）。
- **`/v2/` = 正式页同款 + 逻辑工具**：同一 `App`（顶栏 随机一题/更新日志/说明/导出记录/导出状态/导入题目/GitHub、选关器、导入导出、更新提示、`BoardCard` 棋盘/工具条/时间轴/草稿/进度）+ 品牌「v2 预览」角标；新增「工具」页签（`G`，默认打开，排最前）+ 右侧逻辑工具面板（9 组 18 工具：单数 排除法/唯一余数、数对/三数对/四数对、区块排除法、X翼/三剑鱼/水母、带鳍鱼、XY-Wing/XYZ-Wing/W-Wing、单数链/XY链、简单着色、唯一矩形/BUG+1）；命中时同一条统一历史节点里补全缺失候选（`autoCandidates:'missing'` 同规则，不覆盖已有候选）+ 删候选（`removeOnly`）+ 填数（自动清同行列宫）+ 剪失效标注，标签 `逻辑工具：<工具> → 删 …/填 …（补全缺失候选 N 格）`；模式格紫框 + 结果框（命中技巧/清单/逐条 why）；未命中 / 不在所选（`elsewhere`）/ `inert` 不改盘；Escape/清空所选 清空候选选择。
- **地址链路**：`/v2/?addresses=` 或 404 深链；链路条 chips + 上一题/下一题 + 输入框载入 + `?addresses=` URL 同步；选关/随机仍可用。
- **计时器**（正式页与 `/v2/` 都有，棋盘上方 `.board-bar`）：每题累计用时 `mm:ss` 自动开始；暂停/继续（暂停不计时、继续接着累计）；暂停态与每题用时存 localStorage（刷新保持暂停、换题/刷新不丢）；选关卡片显示「用时 mm:ss」；`beforeunload`/`pagehide`/`visibilitychange` 落盘。
- **手机更新条让位**：≤959px 且更新提示条在屏时 `.board-bar` 收起（`body:has([data-web-update-toast]) .board-bar{display:none}`），保证 `qa` 390×844「更新条 top ≥ 快捷行 bottom」不被新增计时条打破；关闭更新条后恢复。
- **测试**：`testdev` 重写为 `/v2/` 29 断言（计时暂停检查容忍点击暂停间 1 次滴答）；`test-chain`/`host.test` 改 `/v2/`；全量 **31 loops / 537 checks / 0 failed**；plugin 12 套件、web `npm test`、`ui-check --classic` 83/83 全过。

## before-after.png（`probe-r18.mjs`；Before=线上 R17 `eb486dc5` / After=R18 本地）

| 行 | 内容 | 关键读数（Before → After） |
|---|---|---|
| A 路径/页面 | 旧 `/test/` vs 新 `/v2/` | Before：`/test/?addresses=…` 旧独立开发页（`[data-dev-board]`、18 个 `data-dev-tech`、3 节点）→ After：`/v2/?addresses=…` 正式页同款（顶栏齐全 + v2 角标 + `工具*` + 9 组 18 工具 + 链路条 + 计时器）；`/test/` fetch 404、`404.html` 接 `/v2/` |
| B 计时器 | 正式页 `/` | Before：无 `[data-web-timer]` → After：`00:0x` 递增 → 暂停（暂停 2.3s 不变，按钮变「继续」）→ 继续（接着累计）；暂停刷新保持、选关卡片用时（testdev 覆盖） |
| C 逻辑工具 | 整盘 数对 + Nx36 三剑鱼 | 数对：status=hit、matched=显性数对、隐性数对、补 57 格候选、删 12 个（r1c6:5…）、紫框 4 格、时间轴 `逻辑工具：数对 → 删 …（补全缺失候选 57 格）`；三剑鱼：选 7 候选 → status=hit、matched=三剑鱼、删 r9c4:4、候选 223→222、紫框 7 格、时间轴 `逻辑工具：三剑鱼 → 删 r9c4:4`、撤销恢复 223 |
| D 地址链路 | `/v2/?addresses=Nx36/Nx34/Nx25` | 3 chips（Nx36 当前）、上一题禁用/下一题可用 → 下一题：当前 Nx34、URL 同步 `?addresses=Nx36%2FNx34%2FNx25`；上一题/chip/输入框载入由 testdev 覆盖 |

原始数据：`before/results.json`、`after/results.json`、`before/*.png`、`after/*.png`。

## 本地验证记录

- **全量首跑**（18:18–18:26，`web/dist` = `dev-my74e5ev`）：`check:tools` **31/31 loops，537 checks，2 failed** — 两条失败均为本次新增交互的边界，不是旧用例回归：
  1. `qa` 390×844「更新条 top ≥ 快捷行 bottom」：新增的 board-bar 把快捷行下推 46px（821 vs 770），更新条（774 起）压到快捷行；修复：≤959px 且更新条在屏时 `.board-bar` 收起（`body:has([data-web-update-toast]) .board-bar{display:none}`），关掉更新条恢复；桌面不变。
  2. `testdev` 计时暂停断言：读 t1 后到点暂停之间可能跨 1 秒（t1=8→t2=9），旧断言 `t2.sec === t1.sec` 过严；改为 `t1.sec ≤ t2.sec ≤ t1.sec+2` 且暂停后 `t3.sec === t2.sec`（t0=6→t1=8→暂停瞬间 9→暂停 2.3s 仍 9）。
- **修复后**（重建 `dev-my74xvq9`）只重跑两条：`--only qa,testdev` = **19 + 29 = 48 checks / 0 failed**（`artifacts/tool-loop/r18-qa-testdev-report.json`）；首跑报告保留在 `artifacts/tool-loop/r18-full-report.json`（2 failed，见上）。
- **其余套件**（同首跑）：`ui-check --classic` **83/83**（`r18-uicheck-classic.json`）；plugin **12 套件**（`r18-plugin-test.log`，PLUGIN_EXIT=0）；web `npm test`（`r18-web-test.log`，含 `test-chain` /2 断言旧 `/test/` 兼容与重定向、`logic-tools` 等全过）；`build.mjs` 自检通过（无 `dist/test`、`v2/app.js` 标记齐全、`404.html` 接 `/v2/`）。
- **合并后**：`deploy-web.yml` 在 main 上再跑一遍全量 `npm test` + `check:tools`（31 loops / 537 checks）后发布；线上 `live-after` 见下。

## 复现命令

```bash
# Before（R17 线上；R18 部署后线上已是 /v2/，旧 /test/ 不再可用，读数见 before/）
node probe-r18.mjs https://penglingwei.github.io/sudoku-board-dsh/ before-dir before
# After（本地 web/dist 静态服务，如 python3 -m http.server 8802 --directory web/dist）
node probe-r18.mjs http://127.0.0.1:8802/ after-dir after
```

## 线上验证（已回填）

- PR #46 合并 `4093866ffb2ab965877d37186981eead7ab30677`；deploy run `52276794015` 成功；线上 `version.json` = `4093866ffb2ab965877d37186981eead7ab30677`（2026-12-28 约 18:41 上线（live version `4093866ffb2a`））。线上 `--only testdev,quickkeys`：**48 checks / 0 failed**（quickkeys 19、testdev 29，`artifacts/tool-loop/live-r18-loops.json`）；线上 `probe-r18`（`/` 计时器 + `/v2/` 工具/链路/三剑鱼/下一题）复测见 `artifacts/r18-v2/live-after/`。

**线上复测读数**：见 `artifacts/r18-v2/live-after/results.json`（线上 After：`/` 计时器 t0→t1→暂停→继续；`/v2/` 工具面板 18 工具/9 组、整盘 数对 status=hit、Nx36 选 7 候选→三剑鱼删 r9c4:4（r9c4_4=false、候选 222）、链路下一题 Nx34）与 `artifacts/tool-loop/live-r18-loops.json`。
