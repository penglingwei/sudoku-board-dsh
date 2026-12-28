# 续二十二 Before / After：逻辑页/剩余/多选格 + 数链 X环/强链环 + 计时胶囊圆按钮 + 去随机 + 图标统一 v9

- **Before** = 线上续二十一（R21 应用 `e22c9efd5385`，线上版本 `dd02f01daf53` 含 docs 部署，2026-12-28 23:00 UTC+8 抓取，`before/`）；**After** = 续二十二本地构建 `dev-my7empvb`（`after/`；合并部署后的线上复测读数见 `live-after/` 与 PR 评论）。
- 同一脚本 `probe-r22.mjs`（UI）+ `probe-r22-lib.mjs`（逻辑库）；Nx25/Nx34/Nx55 用户盘；手机 390×844 / 桌面 1280×900、浅色、真实鼠标 CDP。
- 对照图：`before-after.png`（1320×3297，6 段 A–F）；原始截图与读数：`before/`、`after/`（`results.json`）；逻辑库对照：`r22-lib-probe.json`。

## 用户反馈（2026-12-28 21:43–22:50 UTC+8）

1. 21:43「加一个“剩余”工具，各种剩余、包括group剩余，都在这个工具下。比如下面这个 r7c9 和 r9c9 的 1 是同一宫同一列，所以能排除其他 c9 的 1」
2. 21:52「Y-wing 选 3 格没认出来」（Nx55 r5c5/r5c7/r4c8）
3. 22:09「r4c4 的 3/9 环数链没识别」
4. 22:18「4 的带鳍二阶鱼没识别出来，c2 和 c7」
5. 22:25「「工具」改名「逻辑」」
6. 22:26「工具的数链等工具，除了考虑我选的格子，也要考虑我的染色和我画的强弱链」
7. 22:40「时间那个「暂停」按钮和那个胶囊不搭…暂停按钮直接就是一个图标嘛，暂停跟继续。然后比如说一个圆的按钮嵌在那个椭圆上面」
8. 22:47「把随机一道题去掉吧，我不小心点到了很烦，没办法恢复」
9. 22:50「现在网站的左上角那个图标是可以的，然后把它同步成我添加到主屏幕时候的桌面图标…所有地方就是一个东西，当然有大小区别哈，多个大小的版本」

## 改动

### A. 计时胶囊 + 圆形图标按钮（22:40）+ 去掉随机（22:47）
- `web/src/app.js` timer：按钮 `.timer-toggle` 26×26 正圆（radius 50%）+ SVG（⏸ 两竖条 / ▶ path）；`aria-label` 暂停计时/继续计时；`.timer-toggle-label` 视觉隐藏（1px）保留「暂停/继续」给读屏与断言；状态「计时中/已暂停」移到按钮左侧；按钮贴胶囊右端（`padding-right:4px` → gapRight 4/手机 3）。
- 删 `[data-web-random]`（桌面）、`[data-web-random-mobile]`（手机）、`[data-web-picker-random]`（选关面板）与 `randomPuzzle` / `.picker-random`；选关脚注加「不提供随机换题，避免误点丢进度」。
- 读数（390×844 /v2/）：Before 按钮 32×26 radius 8 纯文字、无 SVG/aria、随机图标在（rnd=true）；After 按钮 26×26 radius 50%、SVG（暂停 rect,rect / 继续 path）、aria 暂停计时/继续计时、inside=true gapRight=3、rnd=false；bar 83×30 radius 999px。

### B. 「工具」→「逻辑」+ 剩余家族 + 默认多选格（21:43 / 22:25 / 21:52）
- `76-logic-tools.js` `LOGIC_TOOL_DEF=['tools','逻辑','F']`；`75-render-ui.js` 提示/选中行文案；`87-board-card.js` 进逻辑页自动开多选、离开恢复；选中行显示「已选 N 格 · …」「已选 N 个候选 · …」。
- 逻辑页 6 键（数对/数链/翼/鱼/剩余/ALS）+ 清空所选；手机 3 列 × 3 行（清空所选全宽独占第 3 行）；桌面 3 列 × 3 行。
- `lib/techniques.mjs`：`detectBoxRemainder`（宫剩余：单格→填；≥2 格同一行/列→排该行/列）、`detectLineRemainder`（行列剩余：单格→填；≥2 格同一宫→排该宫）、`detectGroupRemainder`（group剩余：某数字在单元里的剩余组 ≥2 格→排除所有同时看见整组的格）。
- 读数（Nx25 全标，只选格）：r4c7,r4c8 → 剩余 → 宫剩余、group剩余 删 r4c1:9,r4c2:9；r3c1,r3c2 → 行列剩余、group剩余 删 r2c1:4,r2c2:4,r1c1:9,r1c2:9,r1c3:9；合成盘宫9 的 1 剩余组 r7c9+r9c9（同列 9）→ 删 r2c9:1。

### C. 宽容匹配 + 多选格 Y-wing（21:52 / 22:26）
- `lib/logic-tools.mjs` `strictInstanceOk` 放宽：数对/剩余=模式格 ⊆ 选格（或选格 ⊆ 模式）+ 数字；翼=选格∩模式 ≥2；数链=选格与链 ∩ ≥2 或链端点在选格内 + 数字一致；鱼=整条鱼在选格内 + 单数字；X环/强链环认环节点/格；1 格仍 miss；错数字仍 miss。
- 读数（Nx34 全标点 3 格 r2c5,r2c2,r3c4）：Before 多选关 → 未选候选 → need-selection；After 已选 3 格 → 翼 → XY-Wing 删 r3c2:8,r3c3:8；lib 用户盘 ac963ba1 只选 3 格 → hit 删 r4c4:4,r5c9:4（旧 need-selection）。

### D. 数链 X环 / 强链环 / 染色联动 + 带鳍成鱼 inert（22:09 / 22:18 / 22:26）
- `lib/techniques.mjs`：`detectXCycle`（单数字共轭强链环）、`detectStrongRing`（双值格+共轭对；跨 ≥2 数字 ≥3 格）；偶环有删报删、无删 `inertRing`（inert 命中「成环但无可排除」）、奇环报同色相冲；`detectFinnedFish` 成鱼无删数也返回 `inert:true`；`strict` 后 active 优先于 inert tie（7 格三剑鱼不再并列带鳍）。
- `lib/logic-tools.mjs`：`chains` 家族加 `x-cycle`/`strong-ring`；`runLogicTool` 接 `annotationCandidates/annotationCells`；`87-board-card.js` 把非白 `candColors`、双色网节点、`links` 端点并入查找。
- 读数：d21e5b65 r4c4:3+r4c4:9 → Before miss / After inert「X环、强链环」；25e10ab2 双色 2 组无选区 → Before need-selection / After inert「强链环」；4 带鳍 X翼（行 2/7、列 5/9、鳍 r7c4+r7c6）→ Before miss / After inert「带鳍 X翼」成鱼但无可排除；5 带鳍 X翼 → 两版均 hit 删 r6c9:5。

### E. 图标统一 v9（22:50）
- `web/icons/*`：以 `favicon.svg`（简化品牌标：蓝底 + 微倾厚墨线九宫格 + 中心大蓝 5）为唯一源：favicon.svg/16/32（透明圆角）；apple-touch 120/152/167/180-v9 与 icon-192/512-v9（满版蓝方图，内容缩 0.88）；icon-maskable-512-v9（缩 0.74 进安全区）；legacy 名与根级回退全换新图；`icon.svg`=满版、`icon-maskable.svg` 同步；`-v9`/`?v=9`；旧 `-v8` 保留防 404。
- `web/index.html` 被换为主屏/ap PWA 使用简化标：apple-touch 120/152/167/180-v9、icon 192/512-v9、maskable-512-v9；`brand-mark` 也 v9。
- 读数：Before brand `favicon.svg?v=8`、apple `-v8`、manifest `-v8`；After brand `?v=9`、apple `-v9`、manifest `-v9` 且 180/512 PNG 尺寸 180×180 / 512×512 可加载。

## 验证

- `web npm test`：全绿（logic-tools 10 groups / 23 tools / 37 techniques / 5 家族 + 5 组 R22 断言；fixture `web/test/fixtures/r22-nx55-ring.json`）。
- 插件 `npm test`：全绿（`assume`/`classic` 文案「切页签」）。
- 本地全量 tool-loop：**33 loops / 600 checks / 0 failed**（`artifacts/tool-loop/r22-full.json`、`r22-full.log`；首轮 600 checks / 1 failed 仅因 v1tools 手机断言仍要求已删除的随机图标，改断言后单独重跑 v1tools 27/27、随后全量重跑全绿；首轮日志保留 `r22-full-run1.log`）。
- 定向：`r22-targeted.log`（toolkeys 13 / quickkeys 19 / qa 23 / picker 8 / deployprompt 17 / testdev 36）、`v1tools` 27（`r22-v1tools.log`）；`ui-check --classic` **83/83**（`artifacts/tool-loop/r22-uicheck-classic.json`）。
- 线上 R22 部署后 live 复核：**线上版本 `7ae897c58dab`（deploy run `52323764332` 成功，7m57s；CI 含全量 tool-loop 33 loops / 600 checks 通过）→ live 复测：`probe-r22-live` 与本地 After 逐项一致（9/9，`live-after/compare.txt`）；`--only toolkeys,quickkeys,testdev,v1tools,deployprompt` 中 toolkeys 13 / quickkeys 19 / v1tools 27 / deployprompt 17 通过（76 checks），testdev 在线上 /v2/ 首屏加载超时（首轮 + 两次重试；CDN 慢，同构建 CI 全量 600 checks 已通过）**。`live-after/`（`results.json`、`compare.txt`、`probe.log`）、`artifacts/tool-loop/r22-live-loops.json`、`r22-live-loops.log`、`r22-live-testdev-retry*.log`。

## 已知限制

1. 强链环只用有效强关系（双值格 + 共轭对），不把弱链/手画弱链当强关系；用户画的 `links` 只作为选区/候选范围参与，不并入强关系图。
2. 奇环只报「同色相冲」，不替代全局矛盾检测。
3. 带鳍/退化鱼「成鱼但无可排除」只报 inert（不删数）；不是漏识别。
4. group剩余 = 单元剩余组（≥2 格）→ 排除所有同时看见整组的格，与宫/行列剩余并列；单格剩余给填数。
5. 默认多选只在逻辑页自动开、离开恢复；其它页签多选保持原状。
6. 图标换 v9 文件名（`?v=9` / `-v9.png`），系统按 URL 缓存主屏图标——旧快捷方式需删掉后重新添加；旧 -v8 保留只为旧缓存不 404。
