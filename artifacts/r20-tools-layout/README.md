# 续二十（R20）Before / After 证据：页签 / 计时器 / Selected / 工具判定

**用户反馈（2026-12-28 晚 20:14–20:40 UTC，同一线程）**

1. 20:14「测试页里 “ALS” 去掉，然后 “工具”放到 “ALS”的位置，快捷键还是F」
2. 20:16「“电脑端”的时间放到右边的工具栏上面，“手机端”…时间是不是可以卡在“图标”下面。你来规划一下」
3. 20:22「请你把 Selected 的UI改一下， 只是边框变蓝，背景不需要淡蓝色。淡蓝色是用在其他地方的」
4. 20:29「“工具”的逻辑是，先选候选数。我点“鱼” 一下子蓝框框好多格子圈出来，没必要。就是判断用户选的候选数组合能不能使用“鱼”等工具，现在的方案太主动了。而且这个“蓝框框”还去不掉，UI不好」
5. 20:40「ALS这个一级按钮去掉，因为工具里的二级按钮有了这个了。工具按钮的位置也改到ALS这个位置」

**这一版改了什么**

- **页签（网页 8 个）**：正式页 `/` 与 `/v2/` 都是 `填数(Q) 候选(W) 着色(E) 高亮(R) 链(A) 候选色(S) 双色(D) 工具(F)`——ALS 一级页签去掉；`工具` 页签放原来 ALS 的位置（最后），快捷键 `F`（`G` 退役）。ALS 是工具页签里的第 5 个键（点它进 ALS 构建/查看，工具页签保持按下；再按 F / 点工具回 5 键）。DSH 聊天卡/右侧栏不变（仍 8 页签、`F`=ALS）。
- **计时器**：电脑端（≥960px）在右栏工具条上方（`[data-sb-web-right]` 顶部 `.web-timer-row`、右对齐）；手机/平板在左上角图标下面（600–959 在品牌列内、≤599 绝对定位在图标下空位；不新增行、不挤右侧按钮/页签/棋盘）；`/v2/` 棋盘上方只留地址链路条；V1 无 board-bar → 1280×900 棋盘 stage 786→830。
- **Selected 只蓝框**：选中格 rect `fill=none`（去掉 `rgba(11,79,189,.24)` 淡蓝底），只留合并外轮廓蓝边（`#0b4fbd` 3.2px；暗色 `#86c1ff`）；选中格不叠高亮淡蓝；淡蓝底（`.14`）仍用于未选中的高亮格。
- **工具先选候选再判定**：未选候选点 数对/数链/翼/鱼 → `need-selection` 卡「先选候选数…（不选不查找）」，不查整盘、不补候选、不改盘、不写时间轴、不圈格；有选择时 `strictSelection` + `selectedCandidates` 严格判定（数对/鱼 所选格==模式格：显/隐数对两格、三剑鱼 7 格；数链 起点+终点同数字即可；翼 两翼端点；单端点/错数字/无关格/部分格 → miss，不提示盘面别处）；`data-sb-tool-pattern-cell` 圈格整层删除；不再自动补全缺失候选；ALS 键仍直接进构建器。

**Before / After 读图**

- Before = 线上续十九 `517c9a5bd56f`（20:42 UTC 抓取）；After = 续二十本地构建（`web/dist`，`version dev-*`）。同一 `probe-r20.mjs`、同题（Nx25 / Nx36）、同视口（1280×900、390×844、768×1024）、浅色；真实鼠标 CDP 点击。
- `before/`、`after/`：`d-v1-sel`（选中 r5c5）、`d-v1-hl`（点 r1c4 高亮 4）、`d-v1-tools`、`d-v1-fish`（未选候选点鱼）、`d-v1-als`（点 ALS 键）、`d-v2`、`d-v2-fish`、`d-v2-subset`（全标后选 r6c6:5+r8c6:6 点数对）、`m-v1`、`m-v2`（390×844）、`t-v1`（768×1024）+ `results.json`。
- `before-after.png`：6 段对照（A 页签/计时器/Selected；B 未选点鱼；C 选对组合才命中；D 手机/平板；E ALS 经工具键；验证条）。
- 关键读数：Before V1 tabs `tools:G … als:F`、timer y=60（棋盘上方）、选中 fill `rgba(11,79,189,.24)` wash24=1、未选点鱼 hit `带鳍 X翼/带鳍三剑鱼/带鳍水母` pat=19、ALS→`als*`、双色 4 对 `夜航蓝/亮黄 · 深松绿/亮粉 · 梅紫/嫩绿 · 中国红/晴空蓝`（晴空蓝 rgb(199,232,255) 近白）；After V1 tabs `digit:Q … tools:F`、timer row=right y=214（工具栏顶 266）、选中 fill `none` wash24=0、未选点鱼 `need-selection` pat=0、ALS→`tools*`（A/B/C 构建器）、双色 4 对 `夜航蓝/亮黄 · 深绿/亮绿 · 紫/亮粉 · 中国红/晴空蓝`（深绿 rgb(10,85,68)/亮绿 rgb(134,245,142)；紫 rgb(107,36,201)/亮粉 rgb(255,184,220)；中国红 rgb(153,27,27)/晴空蓝 rgb(125,211,252)）；After `/v2/` 选两格点数对 → hit `显性数对` 删 8、pat=0、结果卡主标题 `显性数对`（`data-sb-tool-strategy`）+ 副标签 `数对`（`data-sb-tool-family`），Before 无这两节点（matched=显性数对、显性三数组）；手机 After timer row=brand y=75（品牌底 73，按钮左 102）。
- 后续追加（同轮 20:51–20:59 用户反馈，已含在本版）：
  - **工具键统一风格**：工具 5 键 +「清空所选」与其它选项按钮同款（13px/600/高 46/圆角 10/白底/无渐变/同 hover），只留小图标；`d-v1-tools`/`d-v1-fish` 可见；`toolkeys` 加计算样式对账（13 checks）。
  - **双色四对重调**：`d-v1-two`（Before 旧四对 vs After 新四对）；① 夜航蓝/亮黄不变；② 深绿/亮绿 `#0A5544`/`#86F58E`；③ 紫/亮粉 `#6B24C9`/`#FFB8DC`；④ 中国红/晴空蓝 `#991B1B`/`#7DD3FC`（晴空蓝不再近白）；`two` 加 4 对标签+8 个色块断言（14 checks）；plugin `run.mjs`/`classic.test.mjs`、`ui-check`、`annotation-spec` CVD-01 同步。
  - **细粒度技巧显性展示**：`d-v2-subset` 结果卡主标题=「显性数对」+ 副标签「数对」；时间轴 `逻辑工具：数对（显性数对） → 删 …`；`testdev`/`v1tools` 加 strategy/famTag 断言（显性/隐性数对、X链、摩天楼、XY链、XY-Wing、三剑鱼）。
- 本地验证：`toolkeys` 13、`testdev` 35、`v1tools` 19、`two` 14、`hlsw` 115、`qa` 19、`quick2` 14、`hlclick` 65、`als` 8、`deployprompt` 15；全量 33 loops / 585 checks / 0 failed；`web npm test`；plugin 12 套件；`ui-check --classic` 83/83。

## 线上验证（合并后回填）

- PR #48 合并 `7ca5d5684564`；deploy run `52303107425` 成功；线上 `version.json` = `7ca5d5684564`（2026-12-28 21:26 UTC+8 起）。线上 `--only toolkeys,quickkeys,testdev,v1tools,deployprompt`：**toolkeys 13 / quickkeys 19 / testdev 35 / v1tools 19 全过；deployprompt 14/15**——唯一失败是「同一条状态提示连续触发时旧 4.6s 定时器提前清掉」的时序竞态（线上 4 次复测 2 红），根因与修复随续二十一上线并加 2 条确定性回归（见续二十一）。线上 `probe-r20` 复测读数见 `artifacts/r20-tools-layout/live-after/` 与 `artifacts/tool-loop/r20-live-loops.json`。

**线上复测读数**：见 `artifacts/r20-tools-layout/live-after/results.json`（与本地 After 一致：V1 tabs 8 个 工具最后 F、timer row=right/tbTop 之上、sel fill=none + outline 3.2、未选点鱼 need-selection pat=0、V2 选显性数对命中 strategy=显性数对 famTag=数对 pat=0、双色四对、V2 subset 显性数对）；线上 `tool-loop --only toolkeys,quickkeys,testdev,v1tools,deployprompt` 原始输出见 `artifacts/tool-loop/r20-live-loops.json`。
