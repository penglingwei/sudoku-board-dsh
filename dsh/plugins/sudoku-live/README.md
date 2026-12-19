> **⚠️ 已停用（2026-12-19）**：DSH 右侧栏「数独 · MaEw」已改为 `sudoku-board` 插件的同款交互式盘面编辑器（与聊天卡片同一 `BoardCard`：默认候选、选项在上、9 色、三类 tag、实时同步 `sudoku_board({"action":"sidebar"})`，基准盘 `GET /sudoku-board/current-card`，实时态 `~/.dsh/state/sudoku-board/sidebar.json`）。本 `sudoku-live` 插件已 `enabled:false`，不再加载 iframe/镜像路由/`sudoku_live` 工具/`sudoku-live:guide`；`public/sudoku-coach/`、`bridge.js`、`/sudoku-live/*` 与 `~/.dsh/state/sudoku-live/` 仅作历史留档。以下为停用前说明，请勿再按此操作。

# sudoku-live · 数独 · MaEw 实时面板

把 MaEw《Double-Stuffed Crust #1》在 sudoku.coach 的做题页做成本地**离线副本**，挂到 DSH **右侧栏**标签「数独 · MaEw」里；用户在面板里正常做题（出数 / 候选 / 颜色 / 边界），盘面状态自动同步到当前会话，agent 通过只读工具 `sudoku_live` 或状态文件即可感知当前盘面——不必再复制/粘贴状态串。

- **做题入口**：DSH 右侧栏 →「数独 · MaEw」（本地同源 iframe，无跨域问题）。
- **感知方式**：`sudoku_live({"action":"state"})` 只读工具；没有工具时也可读 `~/.dsh/state/sudoku-live/latest.json`（最近一次同步的会话；按会话文件为 `~/.dsh/state/sudoku-live/<sessionId>.json`）。
- **只读**：工具不改盘、不落子；同步的只是用户当前的数字/候选/颜色/线。git 里不保存任何私人进度。

> 个人离线副本说明：`public/sudoku-coach/` 是 sudoku.coach 公开做题页（`https://sudoku.coach/zh-cn/s/MaEw`）及公开资源的本地快照，版权归 sudoku.coach / Jan Feldmann 等原权利人；仅供本机个人离线做题，请勿再分发。原站逻辑除下列离线适配外未改动。

## 离线适配（`scripts/mirror_sudoku.py` 生成）

镜像包含：`index.html`、CSS、4 个 JS bundle、7 个字体、图标/logo、`serviceWorker.js` 桩，以及启动时用到的 8 个公开接口响应（`api/`）。适配点：

1. **静态路径**：`/css/`、`/js/`、`/img/`、`/fonts/`、`/vendor/` 等改写到 `/sudoku-live/play/...`；外部 polyfill 下载为本地 `vendor/polyfill.min.js`；manifest/分析脚本移除或保留为离线无害。
2. **5 处 origin 防篡改**（原站检测在 `*.coach` 域下才启用；本地域会破坏运行）被中和：
   - 两处 `(function(){if(window[jX3xt()]…` / `(function(){if(jX3y0()…`：在本地域会清空 window 属性（连 Babel helper 都被清掉）；
   - `if(!location.origin.endsWith("ach")){Math.min↔Math.max}`；
   - `if(!location.origin.endsWith("ach")){console.log=location.reload;setTimeout=no-op}`；
   - `if(!jX5ay.endsWith(…)){Math.floor=function(){return 1}}`。
3. **路由兼容**：镜像挂在 `/sudoku-live/play/`（无语言段），把 `jX47` 的 URL 解析垫成 `/zh-cn/s/MaEw`；并把语言回退默认从 `en` 改成 `zh-cn`（与原题页面一致）。
4. **接口**：`/beapi/`、`/transClient/`、`/lessonDefinitions/`、`/achievements/` 前缀改写到 `/sudoku-live/play/...`，由 Host 从 `api/` 夹具返回；非关键列表接口（每日一题、快速题、评论等）返回空列表/空对象，避免离线报错。
5. **Service Worker**：换成无 fetch/cache 行为的空桩，防止旧缓存干扰。
6. **bridge**：页面底部注入 `/sudoku-live/bridge.js`（Host 提供），只读 `window.jX3.jXs.jX4.jX4p` 并 postMessage 给父页面；自动点一次「保存」、「开始游戏」和一次性欢迎提示「好的！」（若存在）。
7. **只保留数独功能（简化模式）**：`bridge.js` 注入一段样式并触发 resize 重排——隐藏官方页面的**站点外壳**：左侧导航（首页/战役/游玩/求解/设计/学习/练习/打印/收藏/编辑）、注册/登录、支持我、Discord、社交链接、语言/设置/控制选项/报告错误/条款与页脚；隐藏工具栏里的**汉堡菜单**（新谜题/重新开始/清空/布局切换/帮助）和**全屏**按钮。**保留**：盘面与和值、计时、出数键盘、候选模式、颜色、边界线、撤销/重做、提示（灯泡）、视图切换、删除，以及右侧控制面板；隐藏 160px 导航后自动让盘面和键盘在侧栏里重新居中。窄侧栏下仍走原站移动布局（560px 视口时盘面约 443px；1100px 时 600px）。需要重开/清空用侧栏顶部「重置盘面」。
8. 其余（规则、盘面渲染、解题交互、颜色/线条、候选等）保持原站代码。

重新生成镜像：`python3 scripts/mirror_sudoku.py`（快速，主要从 sudoku.coach 拉公开资源；约 3.2 MiB，44 个文件）。

## 打开与做题

装好并刷新 DSH 页面后：

1. 展开右侧栏（聊天标题栏右侧的展开按钮）；
2. 在右侧栏的「+ / 指南」里选 **数独 · MaEw**；
3. 首次进面板会自动跳过 cookie 提示和题目介绍，直接看到空盘（40 个外圈提示 + 9×9 格）。
4. 正常做题；面板顶部会显示 `● 已感知盘面 HH:MM:SS`（绿色表示 Host 已收到最新盘面）。bridge 每 0.7 秒采样，变化立即推；父页面把变化立即 POST，相同盘面也会约每 2.6 秒心跳一次，通常 1 秒内同步。右上角「重置盘面」会先弹确认（离线副本不保存进度，重置即回空盘）。
5. 卡住时直接对 agent 说「卡住了 / 下一步怎么走」；agent 调 `sudoku_live({"action":"state"})` 读当前盘面，不需要你复制任何东西。

也可以让 agent 调 `sudoku_live({"action":"open"})`（或 `state` 时未找到状态）让 Host 发 `open-tab` SSE 自动展开当前会话的「数独 · MaEw」标签。标签本身 `keepMounted: true`，切换会话/标签不会丢盘（同一页面生命周期内）。

## 状态格式（工具返回）

```json
{
  "source": "sudoku-live right sidebar (local offline mirror)",
  "puzzle": "MaEw",
  "syncedAt": "2026-12-19T06:52:00.000Z",
  "grid": "........./........./........./........./........./........./........./........./.........",
  "values": "000000000000000000000000000000000000000000000000000000000000000000000000000000000",
  "candidates": { "r5c7": [1,2,3,4] },
  "colors": { "r7c1": ["blue"] },
  "lines": ["r7c1|r7c2"],
  "lineColors": { "r7c1|r7c2": "blueHeavy" }
}
```

- `values`：81 字符，`0` 空；`grid` 是每 9 个字符 `/` 分隔的易读版。
- `candidates`：`rXcY` → 升序候选数字数组（用户维护的候选，不等于逻辑可行集）。
- `colors`：用户颜色组，色名如 `blue/orange/yellow/...`；`lines` / `lineColors`：用户画的装饰边界线（`rXcY|rXcY`）。
- 不包含解答/题解；规则、区域、提示和工作区推演资料在 `.agents/skills/sudoku-coach/` 与 `solver/`。

`~/.dsh/state/sudoku-live/latest.json` 同步写入最新一份 `{sessionId, at, state}`（best-effort；按 session 也有同名文件），Host 重启后会从这些文件恢复内存态；这也是没有工具时的兜底读取路径。删掉该目录即可清除缓存。

## Agent 侧

- 系统提示注入 `sudoku-live:guide`：遇到「看当前盘面/卡住了/下一步」先调 `sudoku_live({"action":"state"})`；只读；不直接念答案；提示按逻辑推。
- 卡片 tag vs 实时盘面：消息里的交互卡片 tag 形如 `@MaEw#1a2b3c4d:record|analyze|hint`（由 `sudoku-board` 卡片的 记录/分析/提示 按钮插入），属于 `sudoku-board` 的快照存储——用 `sudoku_board` 工具或 `~/.dsh/state/sudoku-board/snapshots/<stateId>.json` 解析，**不要**用 `sudoku_live` 覆盖卡片快照；`sudoku_live` 只描述右侧栏镜像（用户在那做题且没有卡片 tag/快照时用它）。两者都有且不一致时说明按哪份推演。交互卡片已自足，右侧栏插件不再是必需。
- 工具 `sudoku_live`：`state`（默认；没状态时先发 `open-tab` 并等 4 秒）、`open`、`status`。
- **本会话可用性**：系统提示 guide 在 Host `apply` 后立即生效（实测已出现在当前会话）；工具按 DSH 的每步工具目录注册，通常当前会话下一步即可调用 `sudoku_live`，无需刷新/新会话。但**右侧栏 UI** 是 Client 模块，需要刷新页面一次才会出现。若工具未出现，刷新页面或开新会话；兜底：agent 可直接读 `~/.dsh/state/sudoku-live/latest.json`。

## 局限

- 只感知在**本插件右侧栏**里的做题；在浏览器原站或其他标签做的进度不会同步。
- 简化模式隐藏了官方汉堡菜单（因此没有官方的「重新开始/清空所有单元格/新谜题」入口）；重开/清空请点侧栏顶部「重置盘面」（会确认，且离线副本不保存进度）。「新谜题/战役/求解/设计/学习/练习/打印/收藏/编辑」等非本页功能已隐藏，也不再可点。
- 同一个 session 在多个浏览器标签页同时打开侧栏时，各页面的心跳会交替覆盖同一份盘面状态（后到者生效）；请只在一个标签页里做题。
- 离线副本不联网保存：评论、成就、每日一题、快速题、账号/排行榜等均为空数据或不可用；刷新 iframe/整页后盘面会回到空盘（`latest.json` 只保存最近同步快照，不回填页面；原站自己的存档机制在离线域下不可用）。
- 侧栏很窄时原站会切到移动/单面板布局；属正常自适应，但空间较紧。建议侧栏宽度留 ~520px 以上。
- `/zh-cn/s/MaEw[/]` 两个精确路由被该插件占用（原站应用会把 iframe 地址 pushState 成它）；在浏览器地址栏直接打开它会全屏显示镜像。若与其他路径冲突，可去掉这两个路由并给 bridge 加 history 改写。
- 自动点「保存」「开始游戏」只针对该页面当前语言/结构的按钮文本来匹配；如果站点改版，可能需要手动点一下开始。
- 镜像生成依赖 sudoku.coach 公开接口与资源当前结构；站点大改后需重跑/更新 `scripts/mirror_sudoku.py` 的适配点。
- 简化模式（`bridge.js` 里的 `#jXpc`、`.jXcg`、`.jX503`、`.jX6vy` 等选择器）基于当前镜像快照的混淆 class/id；重新爬取或站点改版后要按新 DOM 更新这些选择器，并用 `artifacts/mirror-simplified-560.png` 那样的窄宽度截图复核。
- 不提供自动落子/自动求解；只做盘面感知。需要自动操作页面仍用 `sudoku-coach` skill 的独立 CDP 脚本。

## 验证状态（交付时）

- 独立 UI/UX 审核（`live-review` 子代理）：未发现 blocker；其 major 建议（重置清盘需确认、磁盘恢复态不能当实时盘面、SSE 同源校验）已修复；多标签覆盖、`/zh-cn/s/MaEw` 全局别名、`latest.json` 为全局最近会话已在「局限」/文档里写明。
- 镜像：`python3 scripts/mirror_sudoku.py` 成功（44 个文件 / 3.17 MiB）；headless Chromium 直接打开 `/sudoku-live/play/`：`jX4p` 就绪、600×600 盘面、40 个提示、9×9 网格与 20 条网格线正常渲染（对比了线上同页 DOM/截图与 `jXdi`/`jX8c` 几何）。
- iframe + bridge：在测试页 `/test-parent` 嵌入同源 iframe，自动点击后盘面渲染；bridge 持续 postMessage（观察 66 次），父页 POST `/sudoku-live/state`，服务端读到 81 位全 0 values / 空 candidates / 空 colors / 空 lines —— 状态链路端到端通过。
- Host 冒烟（不依赖 DSH 的 fake ctx + 本地 HTTP）：`/sudoku-live/play/` 与 `/zh-cn/s/MaEw` 均注入 bridge、`beapi/get-version` 返回纯文本版本、CSS 200、bridge 路由 200、未知列表接口回 `[]`；POST 合法 state → 200，非法 values → 400；`sudoku_live state` 返回 live:true 且候选去重排序、颜色/线条原样、`values` 正确；`status`/`open`（panels=0 提示）/无状态会话提示均符合预期。
- 已确认 Host 在真实 DSH 中激活：系统提示 `sudoku-live:guide` 已出现在当前会话（`set_plugin` 重载后由 `tools.register`/`systemPrompt` 生效）。
- **简化模式实测**：560px 视口（接近右侧栏）：左侧导航 `display:none`，主区 560px，盘面 443×443，工具栏仅剩 5 个按钮（撤销/重做/提示/视图/删除，`jX503` 汉堡与 `jX6vy` 全屏隐藏），欢迎提示 0 个，状态同步仍正常（15 次 post）；1100px iframe 下盘面 600×600。截图 `artifacts/mirror-simplified-560.png`。
- **未验证**：DSH 真实页面里的右侧栏 UI 加载、iframe 内的实际点击（非空盘面同步）、SSE `open-tab` 与 `sudoku_live` 工具在现有会话里的实际调用；`cordis_inspect` 的 Client 查询在本环境 10s 超时（同 sudoku-board）。安装后请在刷新后的页面里确认；若面板未出现，见「Agent 侧」与 README 末尾。
