# sudoku-board

在聊天里把带标注的数独盘面渲染成一张**原生、可编辑的卡片**：消息正文只是一个 `sudoku-board` Markdown 围栏和一小段 JSON，Client 端把它画成主题自适应（浅/深色）的 SVG 盘面。卡片**静息时保持极简**（标题/副标题 + 一行元信息 + 盘面，无工具栏、无图例）；**focus / hover / 点盘面**时才在盘面下方弹出编辑工具条。工具条固定两行：**上排是选项键（高亮 1–9·XY·清除 / 数字 1–9 / 上下左右方向 / 颜色九色），下排才是功能键（填数·候选·着色·高亮·链·候选色·双色·ALS + 选中信息 + 重做）**；**默认选中「高亮」**（点已填格即高亮该数字，选空格保持高亮；1–9 高亮数字 / XY / 清除）。切到「候选」（W）后按上排 1–9 开关候选，切到「填数」（Q）后按 1–9 填数。支持：

1. **填数**（1–9 / 清除）；
2. **候选**（1–9 开关 / 全标 / 清空 / **只删**；按 W 切换）；
3. **格子颜色**（**始终 9 色**：blue/magenta/green/orange/yellow/red/purple/grey/lime，另加无色；复用卡片 palette/fills 的标签）；
4. **画边界**（选中格后按 上/右/下/左 切换与邻格之间的边界）。

**两类盘面**：
- **混沌构造**（`MaEw`，默认）：未知不规则区域 + 40 个外围和值；需要 9 色填充 + 规范区域边界；工具条 填数/候选/颜色/边界。
- **经典数独**（`variant:"classic"`，`Mefr`）：固定 3×3 宫（自动画粗线）、`givens` 锁定给定（深色加粗、只读）、无外围提示时紧凑方形；工具条为 **填数/候选/着色/高亮/链/候选色** 六页签（无边界；`R` 忽略，`E` 是着色）；用户填数为蓝色、给定为深色；见「经典数独适配」一节。

**最新一张盘面卡还会自动「置顶」**：当它随聊天上滑、盘面被聊天区顶端**遮住约 80%**（只剩底部约 20% 可见）时，才以可编辑浮层固定在聊天区顶部，避免刚滑一点就弹浮层遮住聊天；遮住 60%–80% 为滞回区间不闪烁，滚回直到遮住降到 60% 以下（约 40% 可见）才取消置顶（不遮住下方提示，手机上可同时看提示和盘面）；旧卡片不置顶。**右侧栏「数独」打开并可见时，聊天浮层默认关闭**（同一功能的两个入口互斥；侧栏关闭后恢复置顶）。浮层右上角的收起按钮/收起后的悬浮按钮**与手机端 DSH 侧边栏开关（`@linxin666/dsh-remote-web-ui` 的 whale 按钮）完全同款**：34×34、10px 圆角、平台底色、1px 边框、`0 1px 6px rgba(0,0,0,.25)` 阴影、active 透明度 .72、20px 实心 `currentColor` 数独块图标；**按钮放在浮层精确的右上角，收起/展开是同一位置的同一枚按钮（不跳）**，点它收起/展开，**按住按钮本身也能拖动浮层**；按钮与展开盘面都可拖到整个界面任意位置（含 topbar 上方；`position: fixed` + `document.body` portal，`z-index: 2147483000` 高于 topbar/鲸鱼按钮/弹窗/toast），位置写入 `localStorage`。**点在浮层里直接编辑**：点格子选中 → 浮层下方弹出同一套工具条（选项在上、默认候选、九色、边界、重做），改动实时更新卡片 tag/`已改`；电脑端 `Q/W/E/R` 切换 `填数/候选/颜色/边界`（等同点击四个页签，页签 title/`aria-keyshortcuts` 标出快捷键；侧栏工具条常驻所以未选格也能切），数字键 `1–9` 等价于点击当前工具对应数字（候选切换/填数），`Backspace/Delete/0` 等价于可用的清除按钮（候选模式下对已有数字的格按退格/0 也会删除该数字，按数字键则把数字转成候选）；浮层底部直接放 `记录 / 分析 / 提示` 三个按钮（**没有二级菜单**），可存快照并插入 tag。**浮层支持放大缩小**：`− / +` 按钮、鼠标滚轮/触控板（Ctrl+滚轮缩放）、触摸双指捏合；放大缩小以右上角按钮为锚点；电脑端默认盘面更大（520–640px，随视口自适应）。滚回原卡片自动取消置顶，再滑过时按记住的位置重新置顶。
编辑后，元信息行不显示状态摘要（该行已取消）；8 位指纹 tag 实时更新；点 **记录 / 分析 / 提示** 三个按钮之一，会把**改后的盘面**作为快照 POST 到 Host（`~/.dsh/state/sudoku-board/`）、**同步为共享当前盘（重写 `current-card.json` + 侧栏/live 镜像，其他设备右侧栏约 1.2s 自动跟随；2026-12-23）**，并往输入框插入三类 tag 之一：

```
@MaEw#c4447320:record    # 历史信息记录（只归档）
@MaEw#c4447320:analyze   # 盘面分析（检查是否有不符合逻辑的推导）
@MaEw#c4447320:hint      # 给提示（按当前盘面推下一步）
```

agent 用 `sudoku_board` 工具（或直接读 `~/.dsh/state/sudoku-board/snapshots/<stateId>.json`）取回**改后**的 marks。

**DSH 右侧栏「数独」也已改成同款交互编辑器**（不再加载官网镜像/iframe）：右侧栏与聊天卡片共用同一个 `BoardCard` 组件（默认高亮、选项在上、9 色、三类 tag），只是以 `pinEnabled:false` 渲染、没有置顶，初始盘面从 Host 的当前卡片（`GET /sudoku-board/current-card`）读取；编辑自动实时 POST 到 `/sudoku-board/sidebar`（`~/.dsh/state/sudoku-board/sidebar.json` / `sidebar-<sessionId>.json`），agent 在没有卡片 tag 时用 `sudoku_board({"action":"sidebar"})` 读取当前盘面。旧的 `sudoku-live` 官网镜像插件已停用（`include:sudoku-live: false`），`sudoku_live` 工具不再加载。

- **`/sudoku-test <地址...>`**（2026-12-27 晚（续五）；**2026-12-28 上午（续十二）工具简化聚合**）：打开**测试开发页 `/test/`**（地址链路 `/test/Nx36/Nx34/Nx25` + 简化聚合工具模块：候选多选 → **9 组 18 工具** = 12 单技巧 + 6 聚合（**单数链** = X链/摩天楼/双线风筝/起重机；**数对/三数对/四数对** = 显性+隐性自动判断；**带鳍鱼**；**唯一矩形**；另有 X翼/三剑鱼/水母/XY-Wing/XYZ-Wing/W-Wing/XY链/区块排除法/简单着色/BUG+1/排除法/唯一余数）→ 删数/填数；聚合按钮自动判断实际命中的技巧并在结果/记录写清；覆盖 32 个已实现技巧；交互统一候选多选、未选＝整盘；聚合层 `lib/logic-tools.mjs`）。空输入=默认链路 `Nx36/Nx34/Nx25`；回复公开测试页 URL（`https://penglingwei.github.io/sudoku-board-dsh/test/?addresses=...`）。解析见 `lib/test-chain.mjs`（`parseTestAddressTokens` / `buildTestPageReply`）；与 `/sudoku-fast-think` 一样只读、不写盘面。

## 双色配色（2026-12-25：4 组色弱友好预设，A 深底白字 / B 浅底深字；续二十 20:52–20:59 重调第 2–4 对）

用户反馈旧三组（蓝/橙、绿/品红、紫/黄）颜色太相近（尤其黄/橙），且自己是色弱；四轮预览定稿后替换旧三组为四组新预设：

| # | id | A（深底白字） | B（浅底深字） | 关系 | A/B 对比 | A/B 色差 ΔE |
|---|---|---|---|---|---|---|
| 1 | `navy-yellow` | 夜航蓝 `#123F9E` | 亮黄 `#FFE066` | 蓝/黄 · 深/浅（不变） | 7.22:1 | 134.8 |
| 2 | `pine-pink` | 深绿 `#0A5544` | 亮绿 `#86F58E` | 深绿/亮绿 · 深/浅 | 6.46:1 | 71.9 |
| 3 | `plum-green` | 紫 `#6B24C9` | 亮粉 `#FFB8DC` | 紫/亮粉 · 一暗一亮 | 4.83:1 | 85.5 |
| 4 | `red-sky` | 中国红 `#991B1B` | 晴空蓝 `#7DD3FC` | 红/天蓝 · 深/浅（B 不再近白） | 4.98:1 | 101.9 |

> 旧配色（蓝/橙、绿/品红、紫/黄）已替换；旧 `blue-orange` / `green-magenta` / `purple-yellow` 等 id 仅作为迁移别名保留。

- **统一规则**：A 永远深色底 + 白字，B 永远浅色底 + 深字（按框的 token 选字色，不随浅/深主题反转）；候选框填充在浅/深主题使用同一 hex；A/B 框对比 4.83–7.22:1、A 白字对比 7.72–9.42:1、B 深字对比 9.86–12.61:1（`web/test/annotation-spec.test.mjs` CVD-01 门槛：对比 ≥4.5、ΔE ≥20）。续二十用户（20:52–20:59）：① 夜航蓝/亮黄不动；② 深绿/亮绿；③ 紫/亮粉（紫微微深、不要太深以免接近深蓝；粉亮一点、一暗一亮）；④ 中国红/晴空蓝（旧晴空蓝 `#C7E8FF` 跟白色太像，改明显天蓝 `#7DD3FC`、中国红加深到 `#991B1B` 保对比）。
- **渲染**：`TWO_COLOR_INFO` / `twoColorInfo(token)` 把派生 overlay 的 A/B token（`navy`/`yellow`/`pine`/`pink`/`plum`/`green`/`red`/`sky`）映射到 fill/ink；`boardCandidateVisual` 对带 `twoNetId` 的候选使用自定义 fill + 白字/深字（高亮压在双色框上保留原字色 + accent 描边）；候选色 K 的九色软调色板与双值白框不动。
- **工具栏**：`T` 后数字键 **1–4** 选色对；双色页签恰好 4 个颜色对按钮（无 `清除`）：web 桌面 2×2、手机紧凑 2×2（40px 行、选项区 86px、工具卡仍 191px）、DSH 760 一行 4 个；显示/隐藏、起点、note/feedback 全部使用新 label 与 A/B 名字（`aName`/`bName`）。**颜色对点击优先级（2026-12-26 用户要求「先选中」）**：点未选中的颜色对 → 先把它设为当前选中（网已显示则保持显示、已隐藏则重新显示；不再先隐藏）；只有点「已选中且显示中」的颜色对才隐藏该网并清掉选中（起点保留；再点已隐藏的颜色对 → 重新显示并选中）；点已选中但未设起点的颜色对保持选中、不隐藏。决策抽成纯函数 `twoPairClickState(pairId, selectedPair, hiddenList, twoNets)`（`30-annotations.js`，`__test` 导出；`BoardCard.handleTwoPair` 使用），`test/run.mjs` 单测 + `ui-check --classic` 真浏览器回归。
- **兼容**：`normalizeTwoNets` / `normalizeTwoHidden` / `normalizeEditorState` 把旧 `twoNets` id 归一化（`blue-orange`→`navy-yellow`、`green-magenta`→`pine-pink`、`purple-yellow`→`plum-green`，含旧别名 `green-purple`→`pine-pink`、`magenta-lime`→`plum-green`）；旧 `candColors` 绘制的网络（无 `twoNets`）由 `migrateLegacyTwoNets` 用旧调色板对（blue/orange、green/magenta、purple/yellow；兼容 green/purple、magenta/lime）推断起点并移到新 preset；显式 `twoNets:{}` 不迁移。
- **测试**：`npm test` 全过（build/run/host/classic/vibe/…/lint/host-sync）；`ui-check --classic` **82/82 + 31 图**（`classic-mefr-strongcolor-760.png` 已更新为新色）；默认 MaEw **6/60/6 + 3/3 + 3/3**；web `npm test`、v2/picker/progress/export/mobile compact 回归 + 新双色 web CDP 测试（4 色对、A/B fill/ink、深浅主题、T+3/4 键、导出 canonical `twoNets`、手机 2×2）全过。

## 安装 / 更新

- 插件目录 `dsh/plugins/sudoku-board`；Client 半 `client.js` 注册 `conversation.chat.markdown.fence` 的 `sudoku-board` 围栏；Host 半 `index.js` 提供 `/sudoku-board/snapshot`、`/sudoku-board/health`、`sudoku_board` 工具与 `sudoku-board:guide` 系统提示。
- 在 DSH 里重载插件即可更新 Host（本仓库会话用 `plugin_manager set_plugin` → `include:sudoku-board`，返回 `application: applied`）；**新 Client 代码需要刷新一次 DSH 页面**。
- Host 状态目录：`~/.dsh/state/sudoku-board/`（可用环境变量 `SUDOKU_BOARD_STATE_DIR` 覆盖，测试用）：
  - `snapshots/<stateId>.json`：每个指纹一份快照（`stateId` 是改后 marks 的内容哈希）；
  - `latest.json`：最近一次 tag 点击的快照；
  - `history.jsonl`：每次点击一行（`at/stateId/purpose/ref/summary/...`），追加式。

## 右侧栏同款编辑器（`SidebarBoard`）

- **同款组件**：右侧栏标签「数独」（tab id/kind 仍为 `sudoku-live`，方便 DSH 恢复原标签）由 `sudoku-board/client.js` 注册（`sidebarRightTabs` + `sidebar.right.pane.tab` slot），渲染 `SidebarBoard` → 读取 `GET /sudoku-board/current-card` → `BoardCard`（`draftScope:'sidebar'`、`pinEnabled:false`、`liveSync:true`）。旧的 `dsh/plugins/sudoku-live/` 不再加载（源站镜像/iframe/bridge 已停用）。
- **初始盘面**：`GET /sudoku-board/current-card` 的来源优先级：`~/.dsh/state/sudoku-board/current-card.json`（`{updatedAt, card}`；`POST /sudoku-board/current-card` 更新，当前为 **Mefr 初始盘**：`seed/Mefr.json`，`variant:"classic"`，23 给定、0 候选、3×3 宫、无外围提示，`@Mefr#f66219f4`）→ 若最新 tag 快照比它更新则把快照转回卡片（保留 `variant`/`givens`，values 拆成非给定用户值 + new；chaos 另含 fills/borders/clues/frames）→ 插件 `seed/current-board.json`（仍为 MaEw 12 格起点卡 `@MaEw#262cd200`）兜底。此前 MaEw 完成盘 `@MaEw#07eaa7b5:record`（81/81、55 边界、9 色各 9 格）与旧 20 格逻辑链 `@MaEw#051f8d79` 都仍在快照/历史中，可回溯。
- **实时同步**：`BoardCard` 在 `liveSync` 时把 `makeSnapshot(..., 'live')`（`purpose:'live'`、`ref:@id#stateId:live`、`stateId/values/valuesText/candidates/colors/colorGroups/fills/borders/...`）防抖 180ms POST 到 `POST /sudoku-board/sidebar`（`{sessionId, at, state}`），并每 4s 心跳续期；Host 写 `sidebar.json`（最新）与 `sidebar-<sessionId>.json`。右侧栏的 `记录/分析/提示` 按钮同样保存快照并插入 tag；置顶/收起/拖动在侧栏不启用（`pinEnabled:false`，也不参与聊天卡片的「最新卡」判定 `data-sb-pin-eligible="false"`）。
- **铺满 + 自适应 + 工具按钮常驻**：侧栏卡片横向/纵向都铺满右边栏（无 600px 上限），棋盘用 `preserveAspectRatio="xMidYMid meet"` 填充「宽度或剩余高度」中先到极限的那一边（高侧栏竖向铺满、窄侧栏横向铺满），另一个方向自动缩小、不超出侧栏/屏幕；侧栏不出现纵向/横向滚动。**工具条在右侧栏常驻**（不需要 focus/hover，和聊天卡片的极简静息逻辑不同）；工具条固定为 4 行（选项/提示行、页签行、选中信息+恢复行、说明行）并固定行高，**切换工具或有无选格都不会改变工具条高度，因此不会改变盘面尺寸**；侧栏较宽或桌面端按钮更大（选项/色块 36px 高、页签 32px、恢复 32px；窄侧栏紧凑为 28/26/26）。测试在 760/420/360 宽度下逐项断言：选择前后、digit/color/border/candidate 四工具切换时工具条高度与棋盘绘制尺寸不变；760px 时按钮为大号、420/360px 为紧凑号。**点外部行为（2026-12-22 夜起）**：侧栏与聊天卡片/置顶浮层一致——多选开启、多格选区或高亮激活时点外部/失焦保持选区+多选+高亮（工具条常驻）；普通单格选择（多选关/无高亮）仍清选区。侧栏草稿同样保存 `ui:{selection,multi}`（刷新/采用同 base 的 current-card 后恢复），见「多选持久化」「高亮/多选抗失焦」。
- **右侧栏顶栏（topbar）**：隐藏内部指纹 `@MaEw#<stateId>`（用户无需感知；tag 只出现在快照/Host/插入 payload 里），只保留 `编号 MaEw`、`已改`、`记录/分析/提示`（按钮 title/aria 也不再带 ref）；**单行布局**（编号在左、已改+按钮在右，无第二行/空行）；tag 反馈不再挤在顶栏，而是显示在工具条**固定高度的 note 行**（`[data-sb-toolbar-note]` 内 `[data-sb-tag-feedback]`，优先于工具提示；无反馈/提示时显示 `快捷键 Q/W/E/R 切工具 · 1–9 等同点选数字`，所以不会出现空行）。桌面/宽侧栏按钮大号 32px 高（字号 13px），窄侧栏紧凑 24px 高（字号 11.5px），编号/已改 chip 同步略放大。测试用 `blankBlocks` 通用排版审计扫描顶栏/note 行的可见空叶子块并断言为 0，同时断言 `[data-sb-meta]` 内没有 `[data-sb-tag-feedback]`、note 行文本非空。
- **与聊天浮层互斥**：`SidebarBoard` 可见时写 `localStorage['sudoku-board:sidebar-active']` 心跳（TTL 3.5s，每秒刷新）并广播 `sudoku-board:sidebar-open-changed`；聊天卡片置顶逻辑检测到该标记就默认不显示浮层/悬浮按钮（正在显示的会收起）；侧栏隐藏/关闭/切到别的 tab 时清标记并广播，聊天再按滚动位置恢复置顶。侧栏自身 `pinEnabled:false`，始终不置顶。
- **草稿**：右侧栏草稿 key 带 `sidebar` scope（`sudoku-board:edit:v1:sidebar:<sessionId>:<baseStateId>`），与聊天卡片草稿互不覆盖；刷新后同一 base 会恢复侧栏草稿。
- **agent 读取**：消息带卡片 tag → 以 tag 快照为准；消息**没有** tag 但用户问当前盘面/卡住/下一步 → 先 `sudoku_board({"action":"sidebar"})`（别名 `live`；无状态则让用户打开右侧栏「数独」）；返回 `{ok, source:'sidebar', sessionId, at, ageMs, state, note}`，`state` 是实时 marks（`purpose:'live'`，非 tag 快照）。文件兜底同路径。旧 `sudoku_live`/`~/.dsh/state/sudoku-live/` 不再使用。

## vibe sudoku P0（选区 quote → reference → apply → 新卡；2026-12-20 深夜）

完整调研/设计/分期见根目录 [`docs/vibe-sudoku-fast-think-design.md`](../../../docs/vibe-sudoku-fast-think-design.md)。P0 demo 已实现（Mefr）；**快思考 P1 已接线（2026-12-21，见文末「sudokuagent 快思考」节），自进化 P2 未做**：

- **多选自动引用**：最新聊天卡片（或右侧栏，sessionId 有效时）在「多选」下选 ≥2 格、稳定 420ms 后：先把当前 `state` + `selection` POST `/sudoku-board/reference`（写 `references/<stateId>.json`，不进 history/backtrack），成功后用 `insertQuote` 在输入框插入原子 quote `[r2c1,r2c2@Mefr#<stateId>]`（不自动发送；发送后是 Markdown blockquote）。输入框只有上一个自动 quote 时随选区/盘面更新（`setDraft('')` + 重新 `insertQuote`）；已有正文/其它引用时不改写、不重复。单格选择不自动插。失败时反馈「引用保存失败…」且不插 quote。实现：`client.js` 的 `planSelectionQuote` / `insertSelectionQuoteFor` / `insertSelectionQuoteViaActions` + `BoardCard` 自动引用 effect；`BoardFence`/`SidebarBoard` 注入 `insertSelectionQuote`。
- **最新卡单向 live**：最新聊天卡片编辑时防抖 360ms + 4s 心跳 `POST /sudoku-board/live`（`makeSnapshot(..., 'live')`；侧栏可见时暂停）；Host 写 `live.json`/`live-<sessionId>.json`。供无 tag 命令读“当前盘面”；侧栏仍写 `sidebar`。
- **工具动作**：`sudoku_board` 新增 `reference`（`id` = 8hex 或整段 `[cells@Mefr#…]`；返回 selection+state，缺 reference 时回退 snapshot/匹配的 live/sidebar）、`current`（最新 live/sidebar）、`apply`（`base` + `ops` + `meta`）。`apply` 的 ops：`fill`（自动清 peer 候选）、`clearCell`、`candidate`、`addCandidates`/`removeCandidates`、`autoCandidates(mode: fill|replace)`、`cleanCandidates`、`color`、`candColor`、`link(auto|strong|weak)`、`clearLinks`、`clearCandColors`、`restore`（配 `base=旧 stateId` 撤销）。硬错误（给定/重复/非法 op/无效结构）不落盘；失效候选、盘面原有错误为 warnings；`restore` 的 `undoStateId` 指向被替换的 live 态。实现：`lib/vibe-ops.mjs`（纯状态操作 + 与 Client 一致的 `stateId` 哈希）、`index.js` 的 `applyAction`。
- **新卡回复**：`apply` 成功且 changed/restore → 返回 `card`、`cardFence`（`sudoku-board` fence）、`diff`、`changes`、`warnings`、`stateId`、`tag`、`undoStateId`；主模型回复「简短理由 + cardFence 原样」。Host 同时写 `references/<newStateId>.json`、`current-card.json`、`sidebar*.json`、`live*.json`（侧栏刷新可见）与 `vibe-log.jsonl`（base/ops/meta/changes）。`backtrack` 仍只扫 record/analyze/hint 快照；vibe 撤销走 `apply restore`。
- **guide**：`sudoku-board:guide` 新增“Vibe sudoku (Mefr demo)”段：选区 tag 解析、先读 reference 不用 live 替代、用户指令 vs 推导（技巧先验证）、apply ops、新卡回复、撤销、不剧透；2026-12-21 更新为「Foreground sudokuagent fast-think path (live)」：自动开启条件、`/sudoku-fast-think`、`sudoku_fast_think`、`fast-think-log`、命中/回落矩阵、混名句部分命中、inert、撤销与“不要谎称快路径回答”。
- **测试**：`test/vibe.test.mjs`（quote 计划/插入/替换/跳过/失败；reference 路由；apply 各 ops；硬/软校验；新卡 fence 在 Client 反解析 stateId 与 Host 一致；fill 自动清候选；颜色/候选色/链；undo；current/live；guide）；`ui-check --classic` 追加 8 项 vibe 自动引用检查（`classic-mefr-vibe-autoref-760.png`）。

**P0 边界**：只回新卡（不原地改当前卡/不双向同步）；引用只覆盖“选格 + 当时盘面”，之后改盘或输入正文不会改写引用；带 `base` 时只按 reference/snapshot；假设/分支只读；`:analyze`/`:hint` 行为不变。**P1 更新**：`llm/stream` 快思考、`/sudoku-fast-think`、`sudoku_fast_think` 已接线（见文末）；轨迹/自进化/脚本沙箱仍 P2 未做。

## 候选数着色：背景色小方框 + 双值归 K（white，不覆盖其它色）+ 强关系双色（起始格 + A/B 两色）+ 高亮保持 + 侧栏减边距（2026-12-21 晚）

> **历史记录（2026-12-21 初版）**：当时的双色是「先选起始格 + A/B 两色」；现行为「4 组色弱友好预设 + `twoNets` 起点」，见上一节「双色配色（2026-12-25）」。

用户先后要求：双值格白框 →「我说错了，应该是候选数着色…应该属于着色的逻辑」→「候选数强关系双色着色。候选数着色，应该是一个带背景颜色的小方框」→「双色强关系网…需要指定起始格子，以及用哪两种颜色」→「有其它颜色的格子，双值格就不要再覆盖了」→「右边栏插件，卡片边距再小一点…手机上能看得轻松一点」。终态：

- **候选数着色 = 带背景色的小方框**：`候选色`（K）的 9 色 + `white` 全部画在候选数字后的圆角小方框上（`rect[data-sb-cand-box]` + `data-sb-cand-box-color`；字仍 `data-sb-cand-color`）。浅色主题填充 `SOFT`（blue `#86c2f6` / orange `#f7b96b` / …）+ 深色字 `#16202c` + 800；深色主题填充 `SOFT_DARK` + 浅色字 `#f8fafc`；白框恒 `#ffffff` + 深色字。高亮压在带框候选上：字保可读色 + 框描边 accent（`#0b4fbd` / 深 `#93c5fd`，1.8px）；白框+高亮字 accent。候选色仍是 `candColors` 注解（快照/current-card/live、剪枝、不改 stateId）；`清除` 清全部（含 white/蓝/橙/绿…）。
- **候选色 `K` 选项 = 9 色块 + `双值` + `双色` + `清除` = 12 个**（A/B 两色小色块**不是** option，放在信息行/页签行 `[data-sb-two-slot]`，所以 K 仍 12 项、手机 6×2 选项格与固定工具条高度不变）。
- **`双值`（`candcolor:bilocal`；快捷键 `X`〔续十七；原 `B`〕）**：**双值格（bi-local / 双位 / 共轭对）= 同一个数字在行 / 列 / 3×3 宫（混沌：行/列/完整同色区）恰好 2 格候选**；不是「候选数只剩 2 个的格」（那是 `XY` / 双候选格）。**不覆盖已有其它候选色**：`biLocalWhitePlan(model, candColors)` → `target`=未着色+已 white，`skipped`=已有其它色；只给 `target` 设 `white` → 白色背景方框（`rect[data-sb-bilocal-box]` 同时带 `data-sb-cand-box`，候选字 `data-sb-bilocal` 深色 `#16202c` 800）；反馈报「N 个已有其它候选色，保留未覆盖」；若全部已有其它色 → 不改盘并反馈。**响应式自动跟随**：开启后（`localStorage['sudoku-board:bilocal-auto:v1']`；已有 white 的盘面/刷新后自动视为开启），任何候选/填数变化都自动重算：失去双值资格的候选移除 white、新成为双值且未着色的候选自动加 white、已有其它候选色的候选跳过保留（`syncBiLocalWhites(editor, model)` 纯函数 + `useEffect([editor, biLocalAuto, base])`，无变化返回原引用不循环）；再点 `双值` / `B` = 关闭自动并移除全部 white（其它色保留）；`重做` 关闭自动；`清除` 清全部。`aria-pressed` = 自动开启或存在 white；与高亮完全独立（H+4/XY/0、选格/填数/多选不动白框；盘面变化后白框自动更新）。`高亮` 页签保持 **11 选项**（1–9 + XY + 清除），`highlightDigit` 仅 `0/1–9/'xy'`。
- **`双色`（`candcolor:two`）强关系双色着色 — 起始格 + A/B 两色**：节点=候选 `cell:digit`；强关系边=① 同格恰 2 候选（bivalue）② 同一数字在行/列/3×3 宫（混沌：行/列/完整同色区）恰 2 格候选（共轭对）。**必须选起始格**（单选/多选的选中格）：`strongTwoColorPlan(model, startCells, pair)` 只保留包含起始格内强关系候选的连通分量（起始格内强关系候选为根，排序 BFS 交替 pair 两色；孤立候选不涂）；无选中 → 反馈「请先选一个起始格…」不改盘；起始格无强关系候选 → 反馈不改盘；起始格内若只有某个候选参与强关系（如 `r1c2` 只有 4），选该格即等价于以 `r1c2:4` 为起点。**两色可选**：默认 **冷蓝 `blue` + 暖橙 `orange`**（`DEFAULT_TWO_COLORS`）；信息行/页签行出现 **A/B 两个小色块**（`data-sb-two-slot="a"|"b"`，`data-sb-two-color`），点 A 或 B 再点一个色块即设为该槽（同色互换；A/B 不可同色；`white` 不进双色对），存 `localStorage['sudoku-board:two-colors:v1']`；选中槽时 note 提示「双色颜色 A（当前 蓝）…」。**只涂所选起始格可达网**；网内直接覆盖（含白框/其它色，保证 A/B 交替完整）；**网外候选色与其它起始网的着色保留**（不同起始格/多选可各自着色、可并存；`清除` 清全部）；`双色` pressed = 当前选中起始格可达网全部为所选 A/B；再点只移除该网上的 A/B；奇环仍 BFS 上色并提示「奇环（N 条强链两端同色）」。与高亮/双值独立；无快捷键。
- **高亮保持（sticky，保留）**：选空格（单选、一次性/多选加选/取消、拖动逐格加选、笔按下）不清/不切高亮；长按/笔拖/多选拖动不切高亮；只有下一个高亮按钮、填数（→该数字）、选择已填数（→该数字）、清除/0 改/清；清值/撤销回 0（XY 保留）；`Escape` 只清选区/退出多选、保留高亮；失焦/点外保持。`keepEditorState` 含 `highlightDigit !== 0`。**高亮切换取消规则（Phase 0）**：只有 `多选` ON 的框会在高亮数字实际变化时被取消（`multiModeRef` → `clearSelection({keepMulti:true})`，多选按钮保持 ON）；一次性/Ctrl/Shift 纯选择（`multi` off）**不**被高亮切换清空——批量填数/候选/着色后选区保留，便于连续操作。
- **删高亮候选后蓝底退场（2026-12-27 深夜（续十），与网页版共用 `client.js`；—续十七已反转：删候选不再移出选区，高亮底只退未选中格的；见下）**：候选模式删数字（1–9 切换 / 只删 / 清空）后，若某选中格因此不再含当前高亮数字（`highlightDigitRef` 1–9），`runAction` 把它从选区移除（`setSelectionState`，保留多选按钮状态与锚点）→ 该格回到普通外观（不再留选中/高亮蓝底）；仍含高亮数字的格、删非高亮数字、高亮关闭时保持选区；撤销恢复候选后高亮底回来（选区保持空）。网页版（GitHub Pages）快捷行另有 CSS 两态修正（选中 = 同底色 + 蓝字，hover 不改底色；见 `web/styles.css` 续十注释与 `web/README.md`）。
- **双色下点非候选数区域 = 正常选中 + 高亮保持（续十四，2026-12-28 下午）**：用户「“双色”的工具下，点击非候选数区域，是否能正常触发高亮和selected呢？现在好像不能触发」→ 续六让双色点空「保持选区不动」；现改为 `selectCell` 的「点空取消高亮」只保留链/候选色，双色空格点击走正常选区：**选中该格**（蓝框/蓝底），高亮保持 sticky 不取消；点已填格仍切高亮+选中；点棋盘空白边距仍保持（不取消/不清选区）；不再提示「请点候选数字」。测试：`hlsw` 双色空白断言更新；证据 `artifacts/r14-ux/`。
- **工具快捷键 QWER + ASDF（续十四，2026-12-28 下午）**：用户「工具快捷键设计成 QWER 和 ASDF 因为它们在键盘相同区域，方便按」→ 经典：`Q 填数 / W 候选 / E 着色 / R 高亮 / A 链 / S 候选色 / D 双色 / F ALS`；混沌：`Q 填数 / W 候选 / E 颜色 / R 高亮 / A 链 / S 候选色 / D 双色` + `T 边界`（ALS 条件出现时 `F`）；旧 `H/L/K/T` 不再切工具（经典 `T` 忽略）。`10-theme.js` `TOOL_SHORTCUTS`（显示顺序/页签不变：填数/候选/颜色/边界/高亮/链/候选色/双色）、`ALS_TOOL_DEF`、`TOOL_KEY_MAP`；`75-render-ui.js` 提示行 `快捷键 Q/W/E/R/A/S/D/F 切工具`（混沌 ` · T 边界`）；`data-sb-tool-key` 角标与 `aria-keyshortcuts` 同步；`ui-check` MaEw `Q/E/T/R/A/S/D/W` + overlay `Q/E/T/R/W`、`test/run.mjs`/`classic.test.mjs`/`assume.test.mjs` 角标/提示/映射同步。
- **盘面去 hover 提示（续十四，2026-12-28 下午）**：用户「鼠标在格子上，hover内容没啥意义，还挡住了盘面，请去掉hover内容」→ `70-render-board.js` 的盘面 SVG 去掉 `<title>{label}</title>` 子节点（原生浏览器 tooltip 不再弹出、不挡盘面）；保留 `role="img"` + `aria-label={label}`（读屏/无障碍名称不变）。原生 tooltip 不进 headless 截图，证据为 DOM 探针（`svg > title` 1→0，aria 保留）+ `artifacts/r14-ux/`。
- **链弧度自适应 + 链撤销只撤链（续十六，2026-12-28 下午）**：用户「竖向的链太弯曲了，稍微弯曲一点，优化一些自适应算法吧」「“链”的撤销，现在不是撤销上一个链，这个超出预期了」「横着的链怎么又没有弧度了呢？横着和竖着的链都要有一点弧度」。`70-render-board.js`：所有链轻弧（同格/短 16..24；跨格/分组默认 `clamp(6..10, 5.5% len)`，更空侧→另一侧→`linkFindArc` 自适应；评分 `bulge+5*tier+2*(T?1:0)` 最小弯曲）：横链干净弦由直线 `L` → `Q` 轻弧 6.8px（无 avoid）；竖链 V3 34→18、Vc1 32→18，仍不穿候选。`87-board-card.js` `handleLinkUndo`：链后夹候选/填数时只回退 links 到上一个链之前（保留其它编辑、prune 失效端点）记 `撤销链：…`；无链可撤不误撤；Z 仍可回退。`web/changelog.html`：顶栏「更新日志」+ 盘下提示 + 说明弹窗三处链接，按时间倒序记录每次更新与「已知未做/另案」，360px 无溢出。测试：web `linkarc` 7（含横链轻弧/被挡自适应）、新 `chainundo` 4；`ui-check` 跨格/分组改弧断言；全量 30/30 loops / 516 checks；证据 `artifacts/r16-arcs/`。
- **竖链绕弧补完（续十五，2026-12-28 下午）**：用户「竖着的链没有弧度，会穿过数字，有歧义」→ 12-27 09:42 链遮挡重绘的「绕不开退回直线」尾巴。`70-render-board.js` `linkFindArc`：垂直弦对称弧（D=4..130）之外加**斜向弧**（切向偏移 T=±24..168）+ **4 档安全距离**（`half+3.2 / +1.4 / +0.45 / max(8.2,half)`，不进候选数字/方框）+ 评分 `bulge + 22*tier + 2*(T?1:0)`；逐档先对称后斜向，全无解才退回。Nx25 同列同数字 450 对里 403 撞候选、221 旧路由穿数字（如 r1c2:2→r3c2:2 到 r2c2:2 距离 0）→ 现在三条竖链全 arc/avoid（最近候选中心 ≥10，框外）。测试：web `linkarc` 4 checks（旧版线上 3/4 红 → 新版 4/4 绿）+ `test/classic.test.mjs` `MfVert`；`ui-check --classic` 83/83；证据 `artifacts/link-vertical/`。默认 `ui-check` 套件 14 条过期断言（续四/九/十二遗留）另案对齐。
- **信息行快捷键重排（Z 撤销 / X 双值 / C 自动1 / V 多选 / B 重做；XY 高亮改 Y）+ 删候选不取消选中（续十七，2026-12-28 晚 17:14–17:17 UTC）**：用户「撤销、双值、自动1、多选、重做，这几个快捷键 z x c v b」+「删除候选数，不要触发当前选中格子的 unfocus」。`87-board-card.js`：① keyHandler 改为 `Z` 撤销 · `X` 双值 · `C` 自动1 · `V` 多选 · `B` 重做（`canReset` 才执行，无操作不记节点）；高亮页签 `Y` 开关 XY（`X` 任意工具 = 双值）；旧 `N`/`B`/`X` 语义失效。`75-render-ui.js`：信息行 5 按钮角标/aria（多选 `V`、重做 `B` 新增角标 + 非对称 padding）与提示行 `Z 撤销 · X 双值 · C 自动1 · V 多选 · B 重做`；XY/双值/高亮 title 同步。② 删除 `syncSelectionAfterEditorChange` 的「失去高亮候选 → 移出选区」规则：删候选（单格/按钮/多选/清空/只删/自动1 侧效应/撤销）不再改变选区——选中格保持选中蓝 + 工具条；高亮底只渲染未选中的同数字候选格，删掉后自然退场；选区只由显式选择 / Escape / 高亮切换（多选时）/ 重做改变。③ 双色颜色对选中态（`web/styles.css` + `75-render-ui.js`）：网页选项白底 `!important` 盖掉内联选中背景、蓝底只绑 `aria-pressed`（已用/显示中）→ 选中不亮；现拆两态——选中（`data-sb-two-active=true`）= 浅蓝底+蓝字（同其它选项/快捷按钮），显示中未选中（`aria-pressed=true` 且非选中）= 白底+蓝边+蓝字（次级）；DSH 选中=实心蓝、显示中未选中=蓝边+蓝字。④ 链/候选色点候选框空白（`87-board-card.js`）：删掉「`glyphTool && 高亮激活` 点空取消高亮+清选区」与棋盘边距取消分支（12-27 PR #28 引入，双色续六/续十四已改、链/候选色遗留）；三字符工具统一：点格子空白=选中该格、高亮保持；点边距保持；点已填格照旧切/关高亮；只有候选数字触发工具动作。测试：`candhl` 重写 21、新增 `quickkeys` 19、`two` 10→13（选中蓝/显示中不混）、`hlsw` 115 改写（链/候选色点空=选中+保高亮）、`toolkeys` 7、quick-key 断言改 `['B','C','V','X','Z']`；全量 31/538；ui-check 83/83；证据 `artifacts/r17-shortcuts/`（`before-after.png`、`pair-blank-before-after.png`、`pair-blank/`）。 线上验证：PR #45 合并 `eb486dc5eadaa228da6a2fefceef46a8467db6be`；deploy run `52271581836` 成功；线上 `version.json` = `eb486dc5eadaa228da6a2fefceef46a8467db6be`（2026-12-28 18:08 UTC+8 左右上线）。线上 `--only quickkeys,candhl,toolkeys,two,hlsw`：**175 checks / 0 failed**（candhl 21、two 13、toolkeys 7、quickkeys 19、hlsw 115，`artifacts/tool-loop/live-r17-loops.json`）；线上 `probe-r17` / `probe-r17b` 复测见 `artifacts/r17-shortcuts/live-after/`、`pair-blank/live-after/`。

- **逻辑工具选集/删除修复 + 异数链 AIC + 识别信息进历史（续二十七，2026-12-29 10:57/11:11/11:13 用户反馈）**：`lib/logic-tools.mjs` ① 有显式选区时不再把「选区+双色网注释」合并交给 `detectTechnique` 的 `preferMatches` 预筛（原来 inert 高覆盖实例如 X环会挤掉 active 强链环 → 0 删数）；改为所有实例过 `strictInstanceOk`，**active 优先于 inert**，按显式所选格覆盖数取最佳（注释仅在显式选区没覆盖任何 active 时兜底；inert 仅当覆盖显式所选格才报 → 只选 r4c8+3 组双色网时数对/鱼/剩余/唯一解 miss，不再 inert）；技术级取最高覆盖并保留覆盖 ≥ max/2 的实例（不丢同技术其它实例的删数）。② `x-cycle`：所选候选须全是环数字或环格内候选（r3c2:5+r3c6:2 不再因 r3c6:2 在 2 的环上误报 X环）。③ 新增 **AIC/异数链**（`findAicMatches`/`findAicBetween`，仅 `chains` 家族且所选候选含不同数字端点）：从端点对 BFS 找强-弱-…-强交替链 → 删同时弱链接两端的候选；r3c2:5+r3c6:2 → 链 `r3c2:5–r3c2:3–r3c1:3–r6c1:3–r5c3:3–r5c6:3–r5c6:2–r3c6:2` → 删 r3c6:5；无删数的链不报；同数字端点不触发（仍走 X链/摩天楼/XY链）；`TECH_SHORT.aic='异数链'`。④ `src/87-board-card.js`（`npm run build:client` 生成 `client.js`）：命中节点标签用简化识别信息（`数链（X链+1）`/`翼（Y翼）`/`唯一解（UR1）`）；`inert` 识别也写入时间轴（`逻辑工具：数链（X环+1） · 成立但无可排除`，同态节点；撤销记 `撤销：…`；反馈注明已记入时间轴）。测试：`web/test/logic-selection-matrix.test.mjs`（6 盘 59/59 active 选区）；`web/scripts/tool-loop-check.mjs` 的 `logicsel`（26 项）/`recordimport`（14 项）；证据 `artifacts/r27-records-and-logic/`。导入功能在 `web/src/record-import.js` + `web/src/app.js`（同上 artifact）。**线上验证**：合并 `10bdc9cb375b5c4fc6ec36457ed7ddf2d736668d` → deploy run `52446483649` success → 线上 `10bdc9cb375b`（12:19 CST 起）；live 复测 7/7 PASS（导入 Nx57 恢复+4 节点、AIC 删 r3c6:5、强链环删 2、历史 `X链+1`、更新说明面板 6/4；Before 线上 R26 对照见 artifact §6 与 `live-after/`）。
- **续三十三（2026-12-29 16:53–17:26 用户反馈 + 产品测试）**：`lib/techniques.mjs` ① `groupedSingleDigitChains` 放开 3/5/7/9 链（两端都须落在所选格；从所选格聚焦；每数字 ≤12 条、链短优先；`detectTechnique`/`match` 传 `selectionCells`）；② `detectStrongRing` 新增 2 格双数字强链环（同单元两数字同两格 + 用户有效强链/两格均选；删两格其它候选 `r1c8:2/r4c8:8`；整盘无链不重复报）；`lib/logic-tools.mjs` ③ `findAicRingMatches` 异数环（`aic-ring`：同格选 ≥2 候选且格候选 >2，强-弱交替偶环 ≤16，A/B 异色删同时见两色；环 `r6c3:5+r6c3:1` → 删 `r4c6:7,r5c1:8,r6c3:2,r6c3:9`；强链环/X环活动删数时不抢答）；④ chains 评分 full-cover +3000（选整条 X链不再被 XY链 顶替、漏删 `r4c1:4`）；⑤ `strictInstanceOk` 选格≥2 覆盖模式/待删格时容忍格内错候选（R20 纯错数字仍 miss）；`src/87-board-card.js` 旧结果卡清理（撤销/重做/回看/手动 commit/切出工具页/新选区非空）；重建 `client.js`；`web/styles.css` 桌面右列顶对齐（BUG-1 面板跳动）+ toast `pointer-events:none`；`puzzles/hard3-bank.json` 10 题（Nx66–Nx75）进 `puzzles-extra.js`（20 题）、`se-ratings.js` 50 题 4.5–9.9；`web/src/app.js` 50 题/30 硬核/地址范围文案。证据 `artifacts/r33-hard3-rings-toolbar/`；产品测试 40/40 题解出 + 5 份报告（已知边界：WXYZ 待删格、四数组报三数组、强链环点节点候选被异数链抢先）。 **线上验证**：合并 `26a8e55f37ea50f001f2b0f5fbcebd2b2068140e` → deploy run `52496660581` success → 线上 `26a8e55f37ea`（18:13 CST 起）→ live 5/5 与本地 After 一致（Before 线上续三十二对照见 artifact §4；`live-after/`）。
- **grouped 单数链 + 同数字端点 AIC + ALS 完全自动化 + W-Wing 选区修复（续三十二，2026-12-29 15:16–15:36 用户反馈）**：`lib/logic-tools.mjs` ① `strictInstanceOk` 新增 `filledCells`（`state.values` 的数字格）：wings 的显式格排除已填/给定格（`r1c5` 已填 3 + `r3c2`/`r5c3` [3,5] → W-Wing 删 `r1c3:5`；无关未填格仍否决；WXYZ 仍要求 4 格模式全在显式未填格，否则 null 过滤会误放 WXYZ）② `findAicBetween` 只有 ≥3 节点才接受目标（直接强链 2 节点不算 AIC、不提前停 BFS）；`findAicMatches` 允许同数字不同格端点（要求链含异数字节点、且非全双值格——全双值归 XY链 不重复报）→ `r4c2:9↔r9c5:9` 删 `r9c2:9`、`r9c3:3↔r9c5:9` 删 `r9c3:9` ③ 严格显式路径 `baseOpts.includeGrouped: true`。`lib/techniques.mjs` ④ 新增 `groupedSingleDigitChains` 并入 `detectXChain`（`board.includeGrouped` 由 `options.includeGrouped` 或非空 `options.selection` 置位）：组↔单/组↔组强链=互补覆盖某单元该数字全部候选；弱链=两端每格互见；只做 3 链、端点可为组；删「看见两端所有格」的该数字候选 → 用户例 `r4c2 = r4c6 - {r7c6,r8c6} = r9c5` 删 `r9c2:9`；整盘无选区不主动报分组链。`src/87-board-card.js` ⑤ ALS 完全自动化：`changeMode('als')` 不再进 A/B/C 构建器；无选区/失败只反馈并留原页（保留选区、不改盘）；成功落标注进 ALS 视图（隐藏/A/B/C/X/Y/Z/目标是图层开关）；`handleAlsClear` 与 `mode==='als' && alsNotationCount===0` effect 对 classic/chaos 都退回 `fallbackMode`。测试：`logic-tools.test` 加续三十二块；`classic.test` 绿；E2E `als` 7/7、`alswxyz` 14/14、`hlsw` 106/106、`hlclick` 57/57（ALS 不再是独立点击工具，从高亮矩阵移除）、`toolkeys` 13/13、`testdev` 37/37、`update` 21/21；全量 38 loops / 690 checks；证据 `artifacts/r32-grouped-aic-als/`。 **线上验证**：合并 `f411532e3e7ad089ff16665e75b776be71a233c6` → deploy run `52480735327` success → 线上 `f411532e3e7a`（16:32 CST 起）→ live 6/6 PASS（Before 线上续三十一对照见 artifact §6；`live-after/`）。
- **SE 风格参考分（续三十一，2026-12-29 14:21 用户选 SE 评分）**：`web/src/se-rating.js` 用已实现检测器做由简到难逻辑求解（`SE_LADDER` 权重升序；每步命中即应用并重来），分 = 用过的最难技巧权重 + 0.1×(该最难技巧多用次数−1)，夹 1.0–11.9、保留 1 位；权重表为社区 SE 档位近似（单数 1.0–1.5、区块 2.0、数组 3.0–4.2、X翼 4.0、XY/XYZ/W/WXYZ 4.2–4.6、带鳍鱼 5.0–5.6、染色 5.0、UR 4.6–5.0、BUG+1 5.6、X链 6.0、XY链/环 6.5–6.8、强制链 8.5、回溯 9.6–11.9；非官方逐字）；逻辑阶梯解不动才用双值格试数/回溯兜底（内置 40 题当前 0 题用到）。`web/scripts/gen-se-ratings.mjs` 生成 `web/src/se-ratings.js`（内置 40 题 Nx25–Nx65，4.5–6.7：Nx36=4.6、Nx57=6.0、Nx25=6.5、Nx41=4.8、Nx42=5.6）。`web/src/app.js` 选关卡片右上 `SE x.x`（`[data-web-picker-rating]`；title/aria 带「SE 参考 x.x（自算非官方；最难技巧、步数）」）；底部说明写明「SE 风格参考分（1.0–11.9，按最难技巧自算，非官方；与关卡标签不一一对应）」。限制：只内置 40 题有分（自选题/导入题不显示）；权重近似非 SE 源码逐字；SE 分与关卡标签不严格单调；真机未手测。测试：`web/test/se-rating.test.mjs`、picker 闭环 14→15 项、全量 38 loops/706 checks；证据 `artifacts/r31-se-rating/`（Before=线上续三十 `feaa43dcaa03` / After=本地续三十一 `5c70ef6c1a17-dirty`）。 **线上验证**：合并 `a99d4d5d21af0e2b34e53ee71de0b920cbccd577` → deploy run `52466573104` success → 线上 `a99d4d5d21af`（14:54 CST 起）→ live 5/5 PASS（Before 线上续三十对照见 artifact §6；`r31-live-after/`）。
- **WXYZ-Wings（4Y翼）+ ALS 按选区自动推断 A/B/C（续三十，2026-12-29 13:33–13:47 用户反馈）**：`lib/techniques.mjs` 新增 `detectWXYZ`（4 格 4 数字 = 两组互不重叠 ALS，2+2 或 1+3，组内格须同一行/列/宫；公共数字恰 2：受限公共数 X + 另一公共数 Z → 删同时看见两组全部 Z 的格；无目标格报 inert「成立但无可排除」）；`wxyz-wing` 目录由仅目录改为已实现（别名含 `WXYZ-Wings`）；`lib/logic-tools.mjs` 的 `wings` 家族加入 `WXYZ-Wing`（翼 = XY-Wing / XYZ-Wing / WXYZ-Wing / W-Wing；WXYZ 严格实例匹配：4 格模式须都被显式选中、额外格只能是该实例待删格、不夹带无关实例）。Nx57 3166aabc 选 r2c4,r2c7,r3c5,r3c6：Before（线上续二十九）翼未命中、r3c9:5 保留；After 命中 WXYZ-Wing 删 r3c9:5（r3c9:1/7、r2c4:9 保留）。`src/30-annotations.js` 新增 `inferAlsXyWing`（按选中格/候选所在格枚举单元内 ALS 并调 `buildAlsXyWing` 推 X/Y/Z/目标；可带目标格/候选；不完整如实未识别）；`src/87-board-card.js` / `75-render-ui.js`：点 ALS 有选区直接按选区推断并落 notation（时间轴「ALS：按选区推断 ALS-XY-Wing：X=… Y=… Z=…」），未识别保留选区进构建器；构建器「生成」(4) 无手动分组时按选区推断、有选区未分组时显示「推断」，手动 A/B/C 分组保留。限制：WXYZ 仅单元内 2+2/1+3（非单元 1+3 如 r3c4:9 暂不自动报）；5Y/VWXYZ、M/S-Wing 未做。测试：`alswxyz` 11/11、classic `inferAlsXyWing` 单测、logic-tools 24/38、矩阵 79/79、全量 38/705；证据 `artifacts/r30-als-and-wxyz/`（Before=线上续二十九 `236fcdd41336` / After=本地续三十 `236fcdd41336-dirty`）。 **线上验证**：合并 `feaa43dcaa03046bf8dca3b270c37c6d4c765957` → deploy run `52464340249` success → 线上 `feaa43dcaa03`（14:38 CST 起）→ live 5/5 PASS（Before 线上续二十九对照见 artifact §6；`r30-live-after/`）。
- **选关打开自动停在当前题卡片（续二十九，2026-12-29 13:03 用户反馈）**：`web/src/app.js` 选关弹层在打开（及切换筛选）时，把 `.picker-scroll`（`[data-web-picker-scroll]`）滚到当前选中卡（`[data-web-picker-card][aria-current="true"]`）竖直居中：`scrollTop = clamp(scrollTop + (cardTop - scrollTopRectTop) - (clientHeight - cardHeight)/2)`；当前题不在筛选结果（如切到「宗师」/没做过的「做过」）则回顶部；切回「全部」重新定位当前卡；自定义题不在内置列表时视为无当前卡回顶部；仅在 open/filter 变化时定位一次，不抢手动滚动；手机 390×844 同。测试：`tool-loop-check.mjs` 的 `picker` 8→**14** 项（Nx57 硬核⑫居中/下一题 Nx58 可见、手滚后重开、硬核/宗师/全部筛选、手机 390）；证据 `artifacts/r29-picker-scroll/`（Before=线上续二十八 `82a0914a4bc1` / After=本地续二十九 `82a0914a4bc1-dirty`；`r29-before-after-1.png` 桌面+手机）；全量 37 loops / 694 checks。 **线上验证**：合并 `45512ce7ef7eb8668e6661080a1fbd38425ac8f2` → deploy run `52456481444` success → 线上 `64756d50dae4`（13:38 CST 起）→ live 6/6 PASS（Before 线上续二十八对照见 artifact §6；`r29-live-after/`）。
- **计时按钮外置 + 逻辑相关程度（摩天楼优先 / 翼不越界 / 冗余选区 / 无关链过滤）+ 逻辑≠求解器 + 独立求解器（续二十八，2026-12-29 11:43–12:26 用户反馈）**：`web/src/app.js` + `web/styles.css` ① 桌面端计时胶囊从右侧工具卡片内移到**卡片外上方居中**（`[data-web-timer-row]` 仍在 `[data-sb-web-right-col]` 内、inRight=false、inCol=true；与卡片间隙 8px；卡片矮约 52px；手机端不变）。② `lib/logic-tools.mjs`：`strictInstanceOk` 增补——**翼**要求显式所选格（≥2 时）与所选候选都落在该翼（聚合）模式格/待删里（选摩天楼 4 个 5 时 W 翼 miss；真 W 翼 6 格、XY-Wing 端点、r4c8+网注释兜底保留）；**链**优先简单链型：摩天楼/双线风筝/起重机的 pattern 全在显式选区且选区格能被其 pattern∪待删格解释时，排除 X链 实例（4 个 5 → 只报摩天楼删 `r1c3:5`）；**鱼**单数字技巧保留错数字判定（鱼身格外无关错数字不认）；**AIC** 端点须不同格（同格两候选不触发 AIC 抢答）；**冗余**：待删候选/格可作为选区多余项，隐藏数对选 `r3c1:6+r3c2:2` → hit 删 4；AIC/X链/强链环/带鳍 X翼/起重机 + 待删项只删各技巧自己的删数；无注释 `r3c2:5+r3c6:5` 不凑链 → miss。③ **不是求解器**：`web/src/solver.js` 新增独立经典 9×9 求解器（MRV+位掩码回溯；按题目给定、给定优先于试填 values；冲突诚实失败；无给定退回当前盘面）；`web/src/app.js` 加「数独求解器（独立入口，不是逻辑工具）」弹层（说明/手机更多入口；只读 81 格/复制/不改盘/仅经典 9×9）；`dsh/plugins/sudoku-board/src/75-render-ui.js` 逻辑面板提示与 `helpParagraphs` 两段明确「逻辑工具不是数独求解器：只按选区识别技巧、没识别到报未命中、不替你求解」；`web/src/update-notes.js` 续二十八。④ 测试：`web/test/solver.test.mjs`；`logic-selection-matrix` 续二十八段（ad310558 摩天楼/翼、冗余/无关链、鱼/起重机/隐藏数对）；`tool-loop-check.mjs` 新闭环 `solver`（7 checks）+ `logicsel` 34（ad310558、隐藏数对选待删候选、X链+待删候选）+ testdev 320 更多面板 8 项；证据 `artifacts/r28-timer-and-redundancy/`（Before=线上续二十七 `10bdc9cb375b` / After=本地 `c400ffba5d4a-dirty`；`r28-before-after-1.png` 计时+摩天楼+翼、`-2.png` 冗余+求解器）；全量 37/37 loops，688 checks，0 failed。限制：B2「模式格全选候选」不保证；AIC 只按端点；求解器仅经典 9×9/只读不自动填盘；真机未手测。 **线上验证**：合并 `82a0914a4bc137e04801e42d7e98cf74d52fe6c7` → deploy run `52453201327` success → 线上 `82a0914a4bc1`（13:12 CST 起）→ live 7/7 PASS（Before 线上续二十七对照见 artifact §6；`r28-live-after/`）。
- **带鳍鱼漏选 1 格也认——Nx57 带鳍三剑鱼「识别了却不删数」修复（续二十六，2026-12-29 10:46 UTC 用户反馈）**：`lib/logic-tools.mjs` `strictInstanceOk`：`family==='fish'` 时带鳍鱼（`inst.fins` 非空 / `finned-fish-*`）允许 `patternCells` 漏选 ≤1 格（漏点鳍格/鱼身 1 格也认；漏 2 格不命中；删数仍严格来自引擎合法实例）；普通鱼仍要求全选；鱼家族 hint 补「带鳍鱼漏选 1 格、如漏点鳍格也认」。Nx57 用户盘（`3166aabc`，8 格带鳍三剑鱼两条实例：鳍 r4c2→删 r5c3:9、鳍 r7c3/r8c3→删 r9c2:9；用户 8 格漏 r4c2、多 r6c9）→ Before inert「成立但无可排除：带鳍三剑鱼」+ 双色网凑出 inert；After hit 删 r9c2:9、r5c3:9。测试：`web/test/fixtures/r26-nx57-finned.json` + `logic-tools.test.mjs`（用户 8 格/全选 8 鱼格/只选 2 格/漏 2 格）；证据 `artifacts/r26-finned-fish/`。**线上验证**：合并 `ffa1562` → deploy run `52437976619` success → 线上 `ffa15627598f`（11:12 CST 起）；live 复测 5/5 PASS（同选区点「鱼」→ hit 删 r9c2:9、r5c3:9；Before 线上 R25 为 inert 带鳍三剑鱼，见 `artifacts/r26-finned-fish/README.md` §6）。
- **逻辑新增「唯一解」工具（唯一矩形 1/2 类 + BUG+1）+ 逻辑键 3×3 + 极简命中「首名+N」（续二十五，2026-12-29 09:56 UTC 用户反馈）**：`lib/logic-tools.mjs` `LOGIC_FAMILY_TOOLS` 增 `unique`（label 唯一解，members `unique-rectangle` + `bug-plus-one`）；`strictInstanceOk` `family==='unique'`：UR 选 4 角 / BUG+1 选 pivot（模式格全在所选格内；多选无关格无妨）；UR 不查候选数字（UR2 `digit` 是额外候选 x）；BUG+1 选候选须含目标数字；结果卡显示 `唯一矩形 1/2` / `BUG+1`，标题 `唯一解 → 唯一矩形 1`。`src/75-render-ui.js` + `web/styles.css`：逻辑键 = 7 键（数对/数链/翼；鱼/剩余/唯一解；ALS）+ 清空所选 + 极简命中 = 6 列网格每项占 2 列 → 3×3（桌面 46px / 手机 42px；清空所选与标签各约 1/3 行同一行）；极简命中改「首名+N」（`命中：X链+1`、`命中：UR1`、`命中：Y翼`；完整名单在 title/详细卡）。测试：`web/test/logic-tools.test.mjs` 家族 5→6 + unique 单测（UR1/UR2/成员含 BUG+1/Nx36 miss）；`tool-loop` toolkeys/testdev/v1tools 家族 7 键，v1tools 30→32（桌面/手机 3×3、唯一解 miss、命中：X链+1）；线上验证：PR #53 合并 `f419c74db8497fab4b6ee94eeac576c043bf749a` → deploy run `52433667115` success（8m35s（run 10:31:00→10:39:35 CST；deploy job 8m31s））→ 线上 `f419c74db849`（2026-12-29 10:40 CST 起）；live U/M 与本地 After 逐项一致（6/6 PASS（U1–U3、M1–M3；compare 脚本首次 U1 误断言点后选区行，修正后 6/6；数据与本地逐项一致），`compare-r25-live.log`）；详见 `artifacts/r25-unique-solver/README.md` §6。证据 `artifacts/r25-unique-solver/`。
- **数链「强链环」漏删修复 + 手机逻辑页同行极简命中策略（续二十四，2026-12-29 09:22–09:36 UTC 用户反馈）**：`lib/techniques.mjs` `detectStrongRing` 改按完整冲突判定——候选与网节点冲突 = 同格互斥（任意两数字）或同数字同单元互见；偶环无同色互见 → 同时看见 A、B 两色即删；一色同色互见 → 该色全部候选 + 所有看见另一色候选的候选全删（5110ff80 共 31 个，含 r2c5:5、r2c5:2）；两色都互见 → 只报自相矛盾不自动删；奇环仍只报相冲。修掉 6ad76ad7 漏删 r5c5:2 与 5110ff80 漏删 r2c5:5（旧版只查「同数字 A/B」→ 只报 inert）。`src/75-render-ui.js` + `87-board-card.js`（`toolResult`→`toolbarInfo`）：逻辑页 tools 行末尾 `[data-sb-logic-hit-mini]` 极简命中策略（`命中：X链、摩天楼` / `命中：Y翼`（XY-Wing）/ `成立：强链环` / `未命中` / `先选候选/格` / `未运行 命中：—`；长名前 2 + `+N`；`role=button`，点击/Enter/Space 平滑滚到同卡 `[data-sb-logic-result]`）；`web/styles.css`：手机 ≤959 六列网格——6 逻辑键各占 2 列（3×2 行）+ 第 3 行「清空所选」占 2 列（约 1/3 行、与键同宽）+ 极简标签占 4 列（约 2/3 行，42px 同高）；桌面三列：清空所选 2 列 + 标签 1 列。测试：`web/test/logic-tools.test.mjs` + 2 夹具（6ad76ad7 删 r5c5:2；5110ff80 删 31 个含 r2c5:5；显性数对 r2c4+r2c8 → r2c5:5）；`tool-loop` v1tools 27→30（桌面 Y翼标签、手机 390 布局/命中/点击滚动）；线上验证：PR #52 合并 `c0e5dc48047ba9a3768f087f736d4b9e1a1ede9f` → deploy run `52428971588` success（8m31s）→ 线上 `c0e5dc48047b`（2026-12-29 10:04 CST 起）；live A/B/M 与本地 After 逐项一致（8/8 PASS（A1–A2、B1–B2、M1–M4），`compare-r24-live.log`）；详见 `artifacts/r24-strong-ring/README.md` §6。证据 `artifacts/r24-strong-ring/`。
- **暂停=灰盘+中间「▶ 继续」按钮 + 退到后台自动暂停（续二十三，2026-12-29 00:34 UTC 用户反馈，web 页为主）**：`web/src/app.js` `pauseTimer/resumeTimer` 共用；覆盖层 portal 进 `[data-sb-web-left]`（只盖盘面卡）+ 灰盘 `filter: grayscale(1) … opacity(.5)` + 居中 `▶ 继续`（桌面 104×54/手机 92×50、自动获焦、对比 8.11:1/暗 8.19:1）；点击恢复计时不选格；`visibilitychange(hidden)`（延迟 160ms）+ `freeze` 自动暂停并持久化（PWA standalone 加 `blur` 兜底；普通 blur 不暂停）；`pagehide/beforeunload` 取消待暂停 → 刷新不误停；回前台不自动继续；`87-board-card.js` 新增可选 `inputBlocked`（web 暂停时传 `timerPaused`）暂停中键盘不改盘，DSH 卡片/侧栏不传、行为不变。验证：全量 tool-loop 34 loops/624 checks、新增 `timerpause` 24；证据 `artifacts/r23-timer-pause/`。
- **「工具」→「逻辑」+ 剩余家族 + 宽容匹配/多选格 + 数链 X环/强链环/染色联动 + 带鳍成鱼 inert（续二十二，2026-12-28 晚 21:43–22:26 UTC 用户反馈）**：`lib/techniques.mjs` 新增 `detectBoxRemainder` / `detectLineRemainder` / `detectGroupRemainder` / `detectXCycle` / `detectStrongRing`（37 techniques）；`lib/techniques-catalog.mjs` 加 5 条（宫剩余/行列剩余/group剩余/X环/强链环）；`lib/logic-tools.mjs` 家族 5 个（新增 `remainders` 组：`remainder-box/line/group`）、chains 加 `x-cycle`/`strong-ring`、`strictInstanceOk` 改宽容匹配（选格/选候选/超集/多余格均认，1 格/错数字仍 miss；X环/强链环认环节点/格）、`runLogicTool` 接 `annotationCandidates/annotationCells`（双色节点/候选色/链端点参与；无显式选区时可用染色选区）；`detectFinnedFish` 成鱼无删数返回 inert 命中。网页端（`src/75-render-ui.js`/`76-logic-tools.js`/`87-board-card.js`）页签改「逻辑」（F）、进逻辑页默认多选、选中行/提示/结果卡/时间轴文案、Escape/清空所选行为。DSH 聊天卡/右侧栏共用 `lib/logic-tools.mjs` 与 `client.js`，无 web 端计时/图标/随机入口变化。**验证**：`web npm test` 全绿（logic-tools 10 groups/23 tools/37 supported + 5 组 R22 断言）；插件 `test/run.mjs` 全绿；本地 tool-loop 33 loops / 600 checks / 0 failed；证据 `artifacts/r22-logic-remainders/`。
- **手机顶栏单行重构 + Selected 不再盖住高亮淡蓝 + 手机功能键 13px + 状态定时器竞态修复（续二十一，2026-12-28 晚 21:30–21:36 UTC 用户反馈）**：用户 21:30「手机端就是棋盘上面这一堆元素（icon 计时 选关卡等等），看起来就很杂乱 不精致…重新重构设计一下」+ 21:34「selected 背景不淡蓝色，但是不要影响“高亮”本身淡蓝色」+ 21:35–21:36「盖住 selected 会把本来淡蓝色的变成白色背景」+ 21:36「另外“工具”里的按钮文字怎么还是很大」。`70-render-board.js`：`highlightTints`（同数字/XY）对所有高亮格都画 `theme.highlightFill`、不再因 selected 写 `none`；`buildBoardCandidateMaskCell` 的 `cellTinted` 不再 `&& !selected`（选中高亮候选格假底板同色 `.14`）；selection 仍只蓝边（fill=none + 合并外轮廓 `#0b4fbd` 3.2）。`web/src/app.js` + `web/styles.css`：≤599 顶栏单行 44px（品牌+计时 | 关卡+随机+更多）、新增 `moreOpen` 「更多」底部 sheet（7 项，inert/焦点/Esc/说明/复制部署 Prompt）、隐藏桌面 7 动作、`/v2/` 隐藏手机 v2 徽标 + 链路一行 33px；≤599 功能键 13px/650、≤959 工具 3 列×2 行 42px；`statusSeq` 让同一条状态的 4.6s 自动清除重新计时（R20 线上 deployprompt 14/15 根因）；`test/run.mjs` 选中高亮断言改为 `.14`+假底板同色；`web/scripts/tool-loop-check.mjs` toolkeys 13 / qa 23 / testdev 35 / v1tools 21 / deployprompt 17 / hlsw 116；全量 33/33 · 593 checks · 0 failed；ui-check --classic 83/83；证据 `artifacts/r21-mobile-header/`。线上验证：PR #49 合并 `e22c9efd5385`；deploy run `52311536281` 成功；线上 `version.json` = `e22c9efd5385`（22:15:35）。线上 `--only toolkeys,quickkeys,testdev,v1tools,deployprompt`：首轮 toolkeys 13 / quickkeys 19 通过，testdev / v1tools / deployprompt 3 组在部署后首轮遇到页面加载超时（CDN 刚切换；`artifacts/tool-loop/r21-live-loops.json`），约 10 分钟后原命令重跑**全部通过**（`artifacts/tool-loop/r21-live-loops-retry.log`）：toolkeys 13 / quickkeys 19 / testdev 35 / v1tools 21 / deployprompt 17，合计 **105 checks / 0 failed**。线上 `probe-r21` 复测（Selected 高亮 `.14` 保留、手机顶栏 44px 单行、/v2/ 链路一行、工具 3×2 13px、更多面板 7 项、320 不溢出）与本地 After 逐项一致，见 `artifacts/r21-mobile-header/live-after/`。。
- **ALS 一级页签去掉 + 工具页签到 ALS 位置（F）+ 计时器就位 + Selected 只蓝框 + 工具先选候选再判定（续二十，2026-12-28 晚 20:14–20:40 UTC 用户反馈）**：`75-render-ui.js` 的 `toolDefs`：`logicTools` 时 = `baseToolDefs + [LOGIC_TOOL_DEF]`（工具最后、`F`；不再拼 `ALS_TOOL_DEF`；`tabActive` 让 ALS 模式下工具页签保持按下）；`76-logic-tools.js` `LOGIC_TOOL_DEF = ['tools','工具','F']`；`87-board-card.js` 键位 `f` 在 `logicToolsActive` 时映射 `tools`（`G` 删除），`fallbackMode` 在网页上回 `tools`；DSH（无 `logicTools`）仍 8 页签 + `F`=ALS。`87` 新增可选 `webRightHeader` prop（网页桌面计时器放在右栏顶部）；`app.js` `matchMedia('(min-width: 960px)')` 决定计时器渲染位置（桌面 → `webRightHeader`；手机 → `.brand-col` 里品牌下方）；`70-render-board.js`：选中 rect `fill:'none'`、只画合并外轮廓蓝边（去除 `theme.selectionFill`/`selectionActiveFill`），高亮淡蓝只给未选中格；工具运行改为 `strictSelection:true` + `selectedCandidates`（`lib/logic-tools.mjs` `strictInstanceOk`：数对/鱼 所选格==模式格且数字匹配、数链/翼 所选格 ⊆ 模式格且 ≥2；空选择返回 `need-selection`），`handleToolRun` 未选候选只出提示卡不跑检测；`toolPattern` 状态与 `data-sb-tool-pattern-cell` 圈格整层删除；命中不再补全缺失候选；结果卡 pill 增「先选候选」。测试：`test/run.mjs` 选中 rect fill=none/outline accent 断言 + 新双色配色断言；`classic.test.mjs` 双色网 B 框 `#86F58E`；`ui-check/run.mjs` 双色 `twoFillOf` 新 hex + 选中只蓝框/ALS 反馈文案；`web/test/logic-tools.test.mjs` strict 段；`web/scripts/tool-loop-check.mjs` toolkeys 13（+工具键统一风格）/ testdev 35（+细粒度 strategy/famTag）/ v1tools 19 / two 14（+4 对配色标签/色块）/ hlsw 选中涂色更新。另：`30-annotations.js` 双色 4 对重调（夜航蓝/亮黄、深绿/亮绿、紫/亮粉、中国红/晴空蓝）；`76-logic-tools.js` 结果卡主标题=细粒度技巧（`data-sb-tool-strategy`）+ 按钮家族名副标签（`data-sb-tool-family`）；`web/styles.css` 工具键与其它选项按钮统一（13px/600/高 46/圆角 10/白底/无渐变/同一小投影，只留小图标）。 线上验证：PR #48 合并 `7ca5d5684564`；deploy run `52303107425` 成功；线上 `version.json` = `7ca5d5684564`（2026-12-28 21:26 UTC+8 起）。线上 `--only toolkeys,quickkeys,testdev,v1tools,deployprompt`：**toolkeys 13 / quickkeys 19 / testdev 35 / v1tools 19 全过；deployprompt 14/15**——唯一失败是「同一条状态提示连续触发时旧 4.6s 定时器提前清掉」的时序竞态（线上 4 次复测 2 红），根因与修复随续二十一上线并加 2 条确定性回归（见续二十一）。线上 `probe-r20` 复测读数见 `artifacts/r20-tools-layout/live-after/` 与 `artifacts/tool-loop/r20-live-loops.json`。。
- **一键复制部署 Prompt + 正式页工具页签 + 5 个工具键（续十九，2026-12-28 晚 18:56–19:16 UTC 用户反馈）**：`BoardCard` 的 `logicTools` prop 由「仅 `/v2/`」扩展为**两页都传**（`{ groups, families, runTool, defaultTools }`；`defaultTools` 仅 `/v2/` 为 true → 正式页默认仍高亮；DSH 聊天卡/右侧栏不传 → 行为完全不变、8 页签）。**工具面板重构**（`src/75-render-ui.js`、`src/76-logic-tools.js`、`src/87-board-card.js`、`lib/logic-tools.mjs`）：不再渲染 9 组 18 按钮面板；工具页签的选项区只放 **5 个主键**（`data-sb-option="family:subsets|chains|wings|fish|als"` + `data-sb-logic-family`，数字键同款 3 列×2 行 + 线性小图标）：**数对**（显/隐数对·三数对·四数对）、**数链**（同数链 X链/摩天楼/双线风筝/起重机 + 异数链 XY链）、**翼**（XY/XYZ/W-Wing）、**鱼**（X翼/三剑鱼/水母 + 带鳍/退化鱼）、**ALS**（切 ALS 页签）；`lib/logic-tools.mjs` 新增 `LOGIC_FAMILY_TOOLS`/`getLogicFamily`/`isLogicFamily`，`runLogicTool` 接受家族 id（`family:true`、`members`、`toolLabel`=键名、`matchedNames`=命中技巧）；**家族级 selection** 按 `patternCells` 最大覆盖取最佳（选 7 格三剑鱼只判三剑鱼；数链只选起点+终点所在格即命中）。命中仍写一条统一历史节点，标签带技巧名：`逻辑工具：数链（X链、摩天楼、XY链） → 删 …`；结果回执卡 `LogicResultView`（`[data-sb-logic-result]` + `data-sb-tool-result/-status/-label/-matched/-elim/-place/-pattern` + why 行），不再有常驻面板；ALS 键 `onToolAls → changeMode('als')`。**部署 Prompt 入口**在 web App（`web/src/deploy-prompt.js`：顶栏/说明弹层/details/页脚 + 一键复制/失败回退），不在 DSH 卡片。**测试**：plugin 12 套件不变；web `test/logic-tools.test.mjs` 家族/端点/误带、`deploy-prompt.test.mjs`、`export-docs.test.mjs` 逻辑工具记录；`tool-loop-check.mjs` 新 `v1tools` 17 / `deployprompt` 15 / `testdev` 30 / `toolkeys` 9 页签+G；本地 33/570、ui-check 83/83。线上验证：PR #47 合并 `8a3ea3970cf4504d068147fdd80ff79943bf23cc`；deploy run `52288226858` 成功；线上 `version.json` = `8a3ea3970cf4504d068147fdd80ff79943bf23cc`（2026-12-28 19:59）。线上 `--only deployprompt,v1tools,testdev,toolkeys,quickkeys`：**88 checks / 0 failed**（toolkeys 7、quickkeys 19、testdev 30、v1tools 17、deployprompt 15，`artifacts/tool-loop/live-r19-loops.json`）；线上 `probe-r19`（正式页 5 键 + 数链回执 + 部署 Prompt 顶栏/说明/页脚/复制态/失败回退 + `/v2/` 5 键）复测见 `artifacts/r19-deploy-prompt/live-after/`。
- **版本预览页 `/v2/` 与逻辑工具面板（续十八，2026-12-28 晚 17:16 / 18:05 UTC 用户反馈：测试页改正式页同款+数对等工具、路径用版本号 + 计时器可暂停）**：`BoardCard` 新增可选 prop **`logicTools = { groups, runTool }`**（仅网页 `/v2/` 传入；DSH 聊天卡/右侧栏不传 → 行为完全不变）：`tools` 页签（快捷键 `G`；仅传 `logicTools` 时存在；`/v2/` 默认 `mode='tools'`；工具页签数字键 1–9 只切高亮、`0/退格` 清空所选、不编辑盘面；`changeMode` 允许 `'tools'`）；候选数字点击在工具页签里改为**多选**（`toolSel` 瞬态 `cell:digit` 列表、`data-sb-tool-cand` 蓝框、Escape/清空所选清除；`handleCandidateTap` 分支；`cardHitEnabled`/`pinHitEnabled` 含 toolsMode）；面板 `LogicToolsPanel`（`src/76-logic-tools.js`：9 组 18 工具按钮 `data-sb-logic-tool`/`data-sb-logic-group`、已选 chip、结果框 `data-sb-tool-result`/`data-sb-tool-status`/`data-sb-tool-matched`/`data-sb-tool-elim`/`data-sb-tool-place`）；`handleToolRun` 调 `logicTools.runTool({variant:'classic', values, candidates}, id, {selection: cells, includeInert})`：命中时在同一历史节点里补全无标记空格的合法候选（`autoCandidates:'missing'` 同规则）→ `removeOnly` 删候选 → `fill` 填数 → `pruneEditorAnnotations`，标签 `逻辑工具：<工具> → 删 …/填 …（补全缺失候选 N 格）`（可撤销/回看）；`elsewhere`/`miss`/`inert` 不改盘；命中/成立模式格用 `toolLayer` 紫框（`data-sb-tool-pattern-cell`）；候选数清空/填数后 `toolSel` 自动剪失效项；`getToolLayer` 视图层缓存。网页 `/v2/` 与正式页同用一套产物；**计时器与地址链路在网页 `app.js` 层**（非插件）。测试：`testdev` 29、（web）`test-chain`/`host.test` 改 `/v2/`；全量 31/537；ui-check 83/83；plugin 12 套件、web `npm test` 全过。 线上验证：PR #46 合并 `4093866ffb2ab965877d37186981eead7ab30677`；deploy run `52276794015` 成功；线上 `version.json` = `4093866ffb2ab965877d37186981eead7ab30677`（2026-12-28 约 18:41 上线（live version `4093866ffb2a`））。线上 `--only testdev,quickkeys`：**48 checks / 0 failed**（quickkeys 19、testdev 29，`artifacts/tool-loop/live-r18-loops.json`）；线上 `probe-r18`（`/` 计时器 + `/v2/` 工具/链路/三剑鱼/下一题）复测见 `artifacts/r18-v2/live-after/`。
- **快捷按钮开启态＝浅蓝底＋蓝字（2026-12-28 凌晨（续十一））**：续十把快捷行做成两态（开启=与未选同底、只改蓝字）；用户要的是开启 = 浅蓝底 + 蓝字、关闭 = 中性底 + 深字、hover 不改（无第三态）。`75-render-ui.js` DSH 卡片/侧栏快捷行（双值/自动1/多选）开启态由实心深蓝 #0b4fbd+白字改为 `--sb-chip-bg`（浅 #e8f1ff / 深 #1a3152）+ `--sb-chip-text`（#0b4a9e / #a9d3ff）+ `--sb-chip-border`；关闭/撤销/重做与工具 tab 不动。Web 版（`web/styles.css`）开启 = `--accent-soft` #edf2ff + `--accent` #1b46b5（深色 #16233b / #7fa9ff）、窄屏开启仍浅蓝。证据 `artifacts/quick-on-lightblue/`（BEFORE/AFTER + DSH 卡片 ui-check 截图）；`quick2` 14 checks；`ui-check --classic` 83/83。
- **自动1 填入不切换高亮（2026-12-27 深夜（续十·补充），与网页版共用 `client.js`）**：自动1（裸单 / 经典区块唯一位置级联；含 N 开启整批）会填当前选中格，选区驱动的高亮 effect 曾把「选中格变成已填」当显式填数 → 高亮跳成自动填入的数字（删候选→自动填 3 时高亮 7→3；开自动1 填 6 时 7→6）。`87-board-card.js`：`noteAutoSingleHighlightSkip(plan)` 记 `{sig: cell:digit, editor: plan.editor}` 到 `autoHlSkipRef`（自动1 effect + N-toggle 两路），高亮 effect 消费 skip 不改高亮；丢焦点条件收紧为 `prevDigit === 当前高亮`（撤销自动1 后高亮保留）；显式填数/点已填格/高亮按钮/清除照常切。
- **右侧栏减边距（盘面更大）**：`SidebarBoard` pane padding `12px 10px 20px` → **`5px 4px 7px`**；`sidebarMode` figure padding `14px 16px 12px` → **`7px 5px 7px`**、圆角 16→**12**、标题下边距 9→**5**；侧栏 meta margin 9→**5**、padding → `large ? 3px 8px : 2px 6px`；工具栏 marginTop 8→**6**。实测经典侧栏 420×700：`svg 360×342.8 → 394×390.8`；760×760：`700×428.8 → 734×476.8`；默认 MaEw 侧栏 `sidebar @760/420/360` 检查全过（固定 4 行、选项格、无溢出）。卡片/浮层（`sidebarMode=false`）边距不变。
- **测试**：`npm test` 8 文件全过。`test/run.mjs`：H 11/K 12、全色背景框、`white` 往返、`biLocalWhitePlan` 跳过其它色、`syncBiLocalWhites`（加白/留其它色/失双值移除/候选变化重算/无变化同引用/无双值清白）、`strongTwoColorPlan` 默认蓝/橙 + 起始格（r1c1 6 节点 / r4c4 2 节点 / r6c6 空）+ 多选 + 自定义绿/紫 + 冲突；`strongTwoColorColorable` 已删；A/B chips 在信息行（不增 option）；`normalizeTwoPair` 默认/同色/white 回退。`test/classic.test.mjs`：白/蓝/橙/绿框、双值跳过 r2c1:7、Mefr 起始格重根（r2c1 5 节点；r5c4 8s 对；r1c3 空）、自定义绿/紫、A/B chips/pressed/回调、快照 stateId 不变。`test/vibe.test.mjs`：`candColor white` Host op + 卡往返。`ui-check --classic` → **`PASS: 49/49 classic checks, 12 screenshots`**：`classic 候选色`（蓝/红背景框）、`classic 双值格（候选色）`、`classic 双值格不覆盖其它候选色 + 自动跟随盘面`（先涂蓝 r3c1:7 再双值 → 蓝保留、仅另一个变白；反馈保留未覆盖；再点只清白框；清除清全部；开启自动后关 r3c2:7 → 2 个旧白框自动移除；r2c1 加 7 → 新双值 r2c1:7 自动变白；恢复候选 → 原 2 白框自动回来；回 K 仍 pressed/note 自动；再点双值关闭自动并清 white）、`classic 强关系双色`（无起始格提示；r1c4 只涂 2 个；多选 r1c4+r3c1 涂 4 个；A/B 改绿/紫；高亮 4 独立；再点取消；A/B 恢复蓝/橙）；截图 `classic-mefr-strongcolor-760.png`（A/B 色块 + 蓝 2/橙 2）、`classic-mefr-bilocal-760.png`、`classic-mefr-sidebar-420.png` 均已目检；默认 MaEw `6/60 + 3/3 pin + 3/3 sidebar` 不变。真机 Safari 未实测（纯 SVG rect + 小按钮）。
- **边界**：双值/双色按当前候选计算（未全标可先说「全标候选」）；写入 `candColors` 后随候选删除/填数剪枝；盘面变化后重标需再点；`双值` 只跳过已有其它**候选色**的候选（cell 填充色与候选色层互不影响）；`双色` 网内覆盖、网外保留、不同起始网可并存，`清除` 一次清空；奇环仅提示，不是逻辑证明。**候选数着色=注解（落快照、不改 stateId）；高亮=视图（不落快照）。**

## ALS XY-Wing 提示记号（`als`，2026-12-21 晚）

HoDoKu 的 ALS XY-Wing 无法用 links/candColors/twoNets 表达（组/受限公共候选/公共删数/目标「看见全部」），新增独立注解层 `als`（不改 `stateId`；进 snapshot / current-card / live / reference / draft；Host 校验见下）。设计全文：[`docs/solvers/als-notation.md`](../../../docs/solvers/als-notation.md)。

- **JSON**：`als:[{type:"als-xy-wing", groups:{A:{cells,digits},B,C}, rc:[{id:"X",digit:5,between:["A","C"]},{id:"Y",digit:9,between:["B","C"]}], z:[7,8], targets:[{cell:"r4c3",digits:[7,8]}]}]`；`A/B/C` 各 N 格 N+1 候选（= 当前候选并集、三组不交）；`X` 连 A–C、`Y` 连 B–C（两侧出现两两互见）；`z` ⊆ A∩B 且非 RC；targets 在 A/B 外（可在 C）且看见 A/B 中该数字全部出现；目标候选可已删（幽灵）。
- **视觉**：A 蓝 `#1d4ed8`/`#93c5fd`、B 绿 `#15803d`/`#86efac`、C 紫 `#7e22ce`/`#d8b4fe`：组内空格圆角框 + 淡底 + 大字母水印（候选下层）；X/Y：候选金框 `#b45309`/`#fbbf24` + 实心金 X/Y 徽标（候选上层）；Z：A∪B 中 z 候选红框 `#b91c1c`/`#fca5a5`；目标格红框 `#dc2626`/`#f87171` + 目标候选红框/红字/删除线（未删）或虚线红框/幽灵数字/删除线（已删）。棋盘下 `renderAlsLegend` 自动图例：`ALS XY-Wing` + `A r4c1468 {12578}` 等、`X=5 A–C 受限公共候选（r4c4 ↔ r2c4）`、`Y=9 B–C（r1c3 ↔ r2c2）`、`Z=7,8 红框 · A∩B 公共候选（r4c3 看见 A/B 中全部 Z）`、`⇒ 删 r4c3:7、r4c3:8`、矛盾说明；`data-sb-als-group/cell/group-label/rc/rc-candidate/rc-group/rc-tag/rc-tag-text/z/z-candidate/target/target-digit/target-state/target-ghost/target-glyph/target-strike`、`data-sb-als-legend*`。组背景/水印在候选前，RC/Z/目标在候选后；暗色变体见 `ui-check` 断言。
- **ALS 工具页签（2026-12-22 晨；同日追加 `清除` + 带图使用说明）**：工具条新增 **`ALS` 页签**（与 填数/候选/着色/高亮/链/候选色/双色 并行，排在 双色 之后；**仅当盘面有 `als` 记号时出现**；快捷键 `A`；默认工具 高亮）。选项行 9 个：**`隐藏`/`显示`**（全 7 层；全隐时变 `显示` 且 pressed）+ **`清除`**（只清 ALS 标注层：A/B/C、X/Y、Z、目标/幽灵；不动候选/填数/候选色/链/双色/假设记录；清除后 ALS 页签消失、回默认 候选、`已改` 亮；`重做` 可还原；无单独撤销）+ **`A`/`B`/`C`**（该组格子框+水印+该组里的 X/Y/Z 候选标记）+ **`X`/`Y`**（两侧金框+徽标）+ **`Z`**（A/B 中红环）+ **`目标`**（目标红框+幽灵/红字/删除线）；`data-sb-option="als:hide|als:A|als:B|als:C|als:X|als:Y|als:Z|als:target|als:clear"`、`aria-pressed`（`清除` 是动作无 pressed、`title` 说明只清 ALS）；note 动态说明（默认/部分隐藏列出层名/全隐；提到「清除」）。**全隐判定按实际可画出的记号**：X/Y/Z 只画在 A/B/C 组内，故 `A=B=C=目标=off` 即全隐；切到该状态时归一化为 7 层全 off（`显示` pressed、各层 unpressed），点 `显示` 全开。**图例回到只读**（无按钮）：关掉的层 chip 变半透明（`data-sb-als-legend-layer/on`；effective：X 需 A/C、Y 需 B/C、Z 需 A/B 至少一组开），全隐时收成一行 `ALS XY-Wing · 标记已隐藏（在「ALS」页签点「显示」恢复）`（根 `data-sb-als-hidden="true"`，无 chips/why）。**纯视图**：`alsLayers` 在 BoardCard 内存（默认全显；不进 draft/snapshot/current-card/live/stateId、不产生「已改」、不影响候选/填数/命中/工具条/选区/缩放）；`重做`/`als` 清空时重置；刷新/新卡默认全显；置顶浮层沿用显隐（编辑时工具条也有 ALS 页签/选项，无图例）；420 侧栏 8 页签一行、9 选项 5×2（`data-sb-options-cols="5"`，固定 86px）；卡片 420 选项一行、页签换行；侧栏提示有 ALS 时 `Q/W/E/H/L/K/T/A 切工具`。
- **ops**：`{op:"als",notation}`（整体替换；对象或数组，≤4 条）、`{op:"clearAls"}`、`{op:"clearTwoNets"}`、`{op:"clearFills"}`（后两个用于干净提示卡）。校验失败 `ok:false` 不落盘；`changes` 含 `ALS 标注：als-xy-wing（4/6/6 格；X=5 Y=9；Z=7,8 → 删 r4c3:7/8）` / `清除 ALS 标注` / `清除双色网`。
- **HoDoKu 生成**：`HodokuNext.alsNotation`（`getAlses()`/`getEndoFins()`/`getFins()`/`getCandidatesToDelete()`；X/Y 从 endoFins 归属反推，双 RC 等输出 `supported:false`）；`next-step.mjs --json` 带 `als`、`--text` 带 `als-notation:`；`candidates.mjs` 人读/`--json` 带出。
- **提示卡（`71064506` → `dca55633`）**：`apply` on `@Mefr#d23164c4:record`：`clearFills, clearLinks, clearCandColors, clearTwoNets, clearAls, removeCandidates r4c3:7/8, als{…}` → `@Mefr#dca55633`（146→144 候选；无旧注解；`undoStateId: d23164c4`）。旧卡/旧快照保留旧注解；清掉的白框在新卡按 `B` 可重标。`current-card`/`live` 已镜像；旧 `sidebar` 刷新载入。
- **实现**：`client.js`：`normalizeEditorAls`/`cloneAls`/`compactCells`/`alsOccurrenceCells`/`alsEliminationPairs`/`renderAlsLegend` + `renderBoardSvg` 两段 + `parseSpec`/`createEditorState`/`applyEditorAction`/`editorToModel`/`normalizeEditorState`/`makeSnapshot`/`annotationsSignature` 透传；`index.js`：`stateSignature`、`snapshotToCard`、`buildLiveStateFromSnapshot`、guide/tool 描述；`lib/vibe-ops.mjs`：`normalizeAlsForWork`、`cloneWork.als`、`buildState`、`diff.als/twoNets`、ops；`lint.mjs` KNOWN_KEYS 加 `twoNets`/`als`；`test/fixtures/als-xy-wing-mefr.json` 为已删候选的卡片 fixture。
- **测试**：`npm test` 10 文件全过（`test/classic.test.mjs` ALS：数据/归一化/非法项/stateId 不变/`annotationsSignature`/snapshot/draft/渲染/图例/暗色/**标记层：`ALS_LAYER_KEYS`/`alsAllLayers`/`normalizeAlsLayers`/`alsAnyLayerVisible`/`alsMarksVisible`、`renderBoardSvg({alsLayers})` 逐层过滤；只读图例：无按钮/`data-sb-als-legend-layer/on` effective 变暗/全隐只读行/`A=B=C=target off` 判全隐/无 options 兼容；ALS 工具：无 `alsCount` 7 页签、有 `alsCount` 8 页签（`ALS` 标签/`aria-keyshortcuts=A`）、9 选项键/标签/`aria-pressed`/回调（含 `als:clear` 清除）、`隐藏`↔`显示`、部分隐藏 note 列层名、`A=B=C=target off` → `显示` pressed、侧栏 5 列、`/A` 提示**；`test/vibe.test.mjs`：反推 `71064506` + 旧注解 `d23164c4`、干净提示卡 apply、fence 往返、persistence、非法记号拒绝、full Z=2,7,8、clear ops）。`ui-check --classic` → **`PASS: 62/62 classic checks, 23 screenshots`**（2026-12-22 当前；含假设模式 + ALS 清除 + 快捷键角标）：ALS notation 4 项/5 图（`classic-mefr-als-notation-760.png`、`-420.png`、`classic-mefr-als-dark-760.png`、`classic-mefr-als-sidebar-760/420.png`）+ ALS 工具页签 2 项/4 图（`classic-mefr-als-hidden-760.png`、`classic-mefr-als-hide-groups-760.png`、`classic-mefr-als-hidden-420.png`、`classic-mefr-als-cleared-760.png`；侧栏 760/420 项内另验证 ALS 页签/9 选项 5×2/切工具盘面不跳/`隐藏`→提示行/`显示`→恢复）；断言包含 16 组框/水印、4 RC 环+徽标、10 Z 环、目标幽灵/删除线、只读图例（0 按钮）、独立几何偏差 <1.5px、层序、420 换行/无溢出、暗色六色、侧栏 760/420 不溢出且盘面 ≥180px；ALS 工具验证 8 页签/9 选项（含清除）、`W`/`A` 快捷键、清除只清 ALS 层（页签消失/候选色+链保留/已改亮/重做还原）、隐藏→0 记号+只读提示行+`显示` pressed、盘面尺寸/tag/候选/编辑态不变、显示→全恢复、A off（12 格/3 RC/6 Z + 图例 A 暗 X/Y/Z 亮）、A off+X off（仅 Y 2 处）、B/B+C/A+目标序列（仅目标→全隐归一化）、X/Y/Z/目标独立（2/2/10/0）、图例 effective 变暗、420 选项/提示行 fit 无溢出。
- **限制**：无手动画 ALS 的 UI；`ALS` 页签做显隐 + **`清除`**（只删 `als` 层；无单独撤销，`重做` 或重新 apply 还原）；用户改盘后记号不自动更新/剪枝（目标幽灵须保留；RC/Z 出现格按当前候选实时推导）；置顶浮层不显示图例（编辑时工具条有 ALS 页签/选项，沿用当前显隐）；420 侧栏带完整图例时盘面约 230px 宽，ALS 页签点 `隐藏` 后图例收一行盘面变大；仅单 RC 的 ALS XY-Wing。

## 假设 / 试数模式（`assumptions`，2026-12-22）

> ALS 工具（含 `清除`）的带图使用说明见 [`docs/solvers/als-tool-guide.md`](../../../docs/solvers/als-tool-guide.md)。

### 快捷键角标（2026-12-22）

- 每个工具页签右上角加对应小字 **`data-sb-tool-key`**：填数 `Q`、候选 `W`、着色/颜色 `E`、边界 `R`（MaEw）、高亮 `H`、链 `L`、候选色 `K`、双色 `T`、ALS `A`；信息行 `假设` / `双值` 右上角也加 **`data-sb-quick-key`** `S` / `B`。
- 真实 `span[aria-hidden]` 绝对定位在按钮右上角（按钮 `position:relative`；非对称 padding 给角标让位，不增宽/高/点击区；紧凑 8px、大号 9px，色继承、opacity .66）。不改标签点击/选项/标题（`title` 本来写「（快捷键 X）」）。
- 按钮 `textContent` 因此含角标字母（`填数Q`、`假设S`）；测试取标签名用直接文本节点（`childNodes` 文本）或读 `data-sb-tool-key`/`data-sb-quick-key`。`ui-check` ALS 760 断言 8 页签键 `Q/W/E/R/A/S/D/F` + 标签仍 `填数…ALS`；假设 760/420 断言 `假设[S]` / `双值[B]`；单测 `classic.test.mjs` / `run.mjs`（MaEw `Q/W/E/R/H/L/K/T` + `S/B`）/ `assume.test.mjs` 覆盖。计数不变：`ui-check --classic` **62/62 + 23 图**、默认 MaEw **6 runs/60 checks/6 图 + 3/3 + 3/3**；截图已带角标。

按用户「强制网本质就是假设法之后遇到矛盾…其实就是特殊的‘填数’工具，只是撤销也带记录，填充和撤销在记录里不是抵消」落地：

- **入口**：信息行/页签行在 `双值` 前新增 **`假设`** 开关（`data-sb-assume-toggle`，快捷键 `S`；**不是新页签**，页签数不变）；开启后切到 `填数` 页签，选项为 **1–9 + 撤销 + 撤销假设**（11 项；关闭时仍 `1–9 + 清除` 10 项）。`Backspace/Delete/0` 清所选填数（可撤销）；`重做` 清记录并退出；关开关且无进行中假设即回普通填数。
- **语义**：第一次填 1–9 开始 trial（`assume`，自动清 peer 同数字候选，与填数一致）；之后 1–9 是 trial 内推导填数（`fill`）；`撤销` 回退最后一步并追加 `undo`；`撤销假设` 还原 trial 前盘面（values/candidates/注释）并追加 `rollback`。**填充与撤销/回退事件都留在 `steps`，不抵消**；多条 trial 累积为 `a1`, `a2`, …（≤24）。
- **视觉**：`data-sb-assume="assume"|"derive"` 紫色数字 + `假`/`推` 角标 + 淡紫底（`data-sb-assume-tint`）；`data-sb-assume-contradiction="duplicate"|"no-candidates"|"no-place"` 红圈（`no-place` 虚线框）；无矛盾/回退后不画假设记号。暗色有对应亮紫/红变体。
- **自动矛盾**：① 行/列/宫（混沌：行/列/同色组）重复数字；② trial 前有候选标记的格现在无候选；③ 单元（剩余空格在 trial 前都有候选标记）某数字无处放。候选相关判定只看 trial base 里有候选标记的格，新盘未标候选不误报；显式 `clear` 的空格不误报 `no-candidates`。note 显示 `假设中 r1c2=6（N 步 [· 矛盾：…]）`。
- **记录层**：`assumptions`（注解，不进 `stateId`；但进行中 trial 的填数在 `values` 里所以 stateId 会变，回退后回原 stateId）；schema `{id,status,outcome?,start,steps,base?}`；`base` 仅在 active 时保留（刷新后可继续 `撤销`/`撤销假设`），回退后删除；记录本身计入 `edited`；随 snapshot/current-card/live/reference/draft/`apply` 往返；`validateSnapshot` 忽略该注解；`重做` 清记录。
- **agent**：`docs/sudoku-board:guide` 与工具描述已说明 `assumptions` 的读取（active 的填数是假设、不是最终结论；undone 的盘面已回 base；矛盾事件可用于核对）。
- **测试**：`test/assume.test.mjs`（reducer/矛盾/undo/rollback/append-only/snapshot/parse/normalize/render/toolbar）、`test/host.test.mjs`（snapshot/reference/current-card/sidebar/apply 透传）；`ui-check --classic` 现 **`PASS: 62/62 classic checks, 23 screenshots`**，新增 `classic-mefr-assume-760.png`、`classic-mefr-assume-420.png`、`classic-mefr-als-cleared-760.png`；`npm test` 现 10 文件全过。默认 MaEw 回归仍 `6 runs/60 checks/6 screenshots + 3/3 pin + 3/3 sidebar`。
- **限制**：同时只有一条进行中 trial（trial 内再填是推导填数；换假设先 `撤销假设`）；不自动传播单数（手动填 + 自动消候选 + 自动报矛盾）；trial 中切其它工具的编辑不计入/不可单步撤销（回退仍还原到 base；刷新后单步撤销按 `base + steps` 重放，混合编辑时用 `撤销假设` 最稳）；多选只取主格。

## 界面设计（简约前提）

- **静息态**：`标题/副标题` → `元信息行` → `盘面`。没有常驻工具条、没有弹窗、没有图例/notes（字段仍可选，自定义配色才用）。元信息行**不显示状态摘要**（`进行中 · x/81 格 · 候选 … · 边界 …` 这行字已取消；快照/Host 的 `summary` 字段仍保留给 agent），第一行是 `编号`（编辑后有 `已改` 标记），第二行右对齐是 `@tag` + `记录` `分析` `提示` 三枚小按钮。
- **工具栏只在 focus / hover（或编辑态激活）时出现**：桌面鼠标移入卡片（或键盘 Tab 聚焦）即出现；手机点一下盘面/格子即聚焦出现；**选中、多选或高亮激活时工具条 sticky**——blur / 点卡片外部不再清掉选区与高亮、工具条也不收起（见「高亮/多选抗失焦」）；普通空格单选（无高亮/多选）仍按旧行为：点卡片外部失焦后工具条和选中高亮一起收起，回到极简静息态。
- **工具栏在盘面下方**（不遮挡盘面、不引起盘面跳动），顺序：
  - **上排：选项键**——数字模式 `1–9` + `清除`；候选模式 `1–9` + `全标` + `清空` + `只删`（12 项，只删为开关）；边界模式 `上/右/下/左`；颜色模式 9 个色块 + `无色`；高亮模式 `1–9` + `XY` + `清除`（11 项）；链模式 `强链/弱链/自动/隐藏/清除/撤销/分组`（7 项；7=分组）；候选色模式 9 色块 + `双值` + `双色` + `清除`（12 项）。
  - **下排：功能键**——`填数` `候选` `颜色` `边界` `高亮` `链` `候选色` `双色` 八个页签（经典盘无 `边界`、`颜色` 标签为 `着色`，并常驻 `ALS`，共八个）+ 选中格信息（如 `r5c1 · 候选 4` / `r5c1 · = 4`）+ `多选` + `重做`。快捷键（续十四，左手两排）**`Q 填数 / W 候选 / E 颜色(经典: 着色) / R 高亮 / A 链 / S 候选色 / D 双色 / F ALS`**；混沌 `T 边界`。
  - 打开工具条/选中空格时**默认「高亮」**（1–9 高亮数字 / XY 候选双数格 / 清除）；点一格后直接点上面的 1–9 即高亮该数字，点已填格自动高亮其数字，选空格保持高亮。要开关候选按 `W`（候选），要填数按 `Q`（填数）。
- **单格/多格选择（Phase 0，2026-12-26）**：点盘面任一格即单选（合并轮廓蓝框 + 活动格浅蓝底 + 同行/列/宫 peer 淡底，`[data-sb-peer]`；混沌为行/列/同色组）；**长按 = 一次性多选（不触发 `多选` 按钮/不写 `multi:true`）**：鼠标/触摸按住 500ms（≤6px）以该格新建选区、**不切高亮**；继续拖动＝按指针经过的格**逐格加选**（`paintSelectionAdd`，不插值、回头不取消；`cellFromPoint` 命中），松手保留；下一次普通点/笔点＝重置单选；再长按＝新建一次性选区。**笔（`pointerType==='pen'`）按下即选**（无需长按/模式）：按下当前格立刻出现选区/轮廓，按住拖动逐格加选（一次性、不切高亮），松手保留；笔点已填格仍经 click 切到该数字高亮。**`多选` 开关（持久 state）**：点格＝勾选/取消；**按住拖动＝逐格加选**（不再拉矩形；鼠标/触摸/笔一致）；`Escape` 退出并清选择。**Shift+点击矩形**保留为电脑端快捷方式（纯选择：不改多选按钮、不切高亮）；`Ctrl/Cmd+点击` 切换成员（纯选择）。**触屏**：长按 500ms 后拖动＝涂抹加选；**快速手指拖动＝手动滚页**（盘面 `touch-action:none`，防止浏览器抢走长按手势；`scrollTargetFor` 找最近可滚动祖先/窗口，`scrollBy` 增量）；鼠标快速拖动不选框（无矩形）。**防误触**：笔优先——笔按下期间及之后 ~450ms 忽略 touch；手掌大接触（`width/height > 56px`，`isPalmTouch`，真机需标定）忽略；多指按住 → 第二指取消挂起手势且两指 click 都被丢弃；`pointercancel` 收尾；忽略的 touch 在抬起后 520ms 内 click 仍被丢弃。**持久化**：一次性/修饰键选区 2+ 格存草稿 `ui:{selection,multi:false}`、快照/current-card/live 的 `selection` + `multi:false`、tag `[cells]`、`apply` 携带；1 格一次性瞬态不落盘；`多选` 按钮状态才是持久 `multi`。**批量动作**：填数/候选/着色/清空作用到全部选中格；填数切换高亮后一次性/修饰键选区保留（多选 ON 时旧规则：清多选框、多选按钮保持 ON）。**视觉**：选中格浅蓝底（主格更深 `selectionActiveFill`）+ 合并外轮廓路径 `[data-sb-selection-outline]`（相邻格合成一个轮廓；不连续各自轮廓）；peer 淡底 `peerFill`；`0`/清除清高亮+选区；`Escape` 清选区/退出多选保留高亮；普通空格单选（无高亮/多选）仍点外清空。
不需要先点“编辑”按钮。
- **多选持久化 state（2026-12-22 夜）**：`persistentSelectionState(cells, multiMode)` → `{selection, multi}`；多选开（任意格数）或标记 ≥2 格时保存选区（行优先去重），普通单格（多选关）瞬态不落盘。草稿 v2 增可选 `ui:{selection,multi}`（`loadDraft/saveDraft`，无编辑只选区也保存；Escape/清空无编辑则删草稿）；`BoardCard` 初始化优先草稿 ui，否则卡片 `base.selection/base.multi`。`makeSnapshot(..., ui)` 写 `snapshot.multi`（显式布尔）+ `snapshot.selection`（可选），live/sidebar/tag 快照都带，**不进 `stateId`**；`parseSpec` 接受 `selection`/`multi`（校验 rNcM、去重排序；缺省且 ≥2 格视为多选）；`snapshotToCard`/`buildLiveStateFromSnapshot` 透传；`applyAction` 把 base 的选区/多选带进新 state/card/current-card/live（快思考 apply 同样）；tag-with-cells 仍只对 ≥2 格追加 `[cells]`，多选开+1 格保持 plain tag 但 `snapshot.selection` 记录该格。**sticky**：`keepEditorState()`（多选开/多格/高亮）在右侧栏也生效（点外/失焦不清选区+多选+工具条）；`清除/0` 只清高亮+选区、保留多选模式；`Escape` 显式清选区+退出多选+删草稿。
- **七种工具**（经典盘六种；`高亮` 为纯视图，其余为盘面/标注编辑）：
  - `填数`：数字 1–9 直接填入（再点 `清除` 清掉；清掉 `new` 格会同时去掉蓝字“新填”标记并减少新填计数）；**填数会在同一步自动清空该格候选，并清掉同行/同列/同宫（经典）或同行/同列/同色区组（混沌）中该数字的候选**——点数字、键盘、多选批量都走同一 `applyEditorAction('fill')`，不会出现“有时消有时不消”；候选被删时其候选色/链由 `pruneEditorAnnotations` 同步剪掉。
  - `候选`：1–9 开关 / **`全标`**（给每个空格填上全部合法候选：经典排除同行/列/宫已填数字，混沌排除行/列/同色组；覆盖旧候选、剪失效候选色/链；无需选格；一个时间轴节点 `全标候选`；盘面填满时禁用） / `清空` **始终直接显示**（没有“点盘面选一格”“该格已有数字，先在「填数」清除”这两个提示态） / **`只删`**（开关，localStorage 记住；开启后选格时 1–9 只删除已有候选、绝不新增；已填格不转换/不清值，候选键与清空禁用，键 0 也不清填数；清空只清候选标记；全标仍可补全；未选格时 1–9 仍是高亮；多选时只删命中的格并据实记 `候选 −d rNcM` / `候选 −d 多格×N`；无命中的点击不建历史节点；关闭恢复可加可删）；**有数字的格也可以直接操作候选**：点 `清空` 会同时删掉该格由「填数」填入的数字，点任一候选数字会把该数字删掉并转成该候选（再点一次取消），未选格时点按无副作用。填数本身会自动清理同行/列/区（混沌为行/列/同色区）的冲突候选；候选模式仍可手动加回/添加任意数字——若候选表来自粘贴卡或旧快照，历史失效候选仍可能保留，`:analyze` 照常检查。
  - `颜色`（经典盘标签 `着色`）：**始终九色** `blue / magenta / green / orange / yellow / red / purple / grey / lime`（不包含白色；`无色` 清掉）。九色按标准顺序排列；卡片 `palette`/`fills` 里已有的颜色标签会被复用（如 `d`=green、`H`=yellow），其余标准色用 `b m g o y r p e l` 补齐；自定义 palette 颜色（如 `k:#fde2c8`）作为第 10 个附加在末尾。着色后 `fills`/快照 `colors` 使用对应标签/名称。**经典盘的着色是自由标注**（可涂任意格，包括给定），Host 校验忽略、不改规则；混沌盘颜色组仍参与规则校验。
  - `边界`：选中格后出现 `上/右/下/左` 四个方向按钮，分别切换与相邻格之间的边界；出界方向禁用；激活方向高亮。边界条数实时变化（快照 summary 同步更新；UI 不显示状态摘要）。经典盘不提供。
  - `高亮`（快捷键 `R`）：**只有一个共享状态 `highlightDigit`**（`0` 关闭 / `1–9` 高亮数字 / `'xy'` 候选数恰 2 的格）；**11 个选项 = 1–9 + XY + 清除**（`双值`/`双色` 已归候选色 K）。点 1–9 高亮该数字的所有填数（浅蓝 `highlightFill` 底 + 蓝环）与候选含它的格（整格浅蓝 `highlightFill` 底 + 候选数字改 accent 色加粗；双值白框留白+蓝描边；**选中的格只保留一种选中蓝 `.24`、不叠高亮浅蓝，选中时候选小方片无深色 shade**；高亮时双值格只有「未选浅灰 / 选中蓝」两态）；**点盘面上已填数字的格（给定或用户填数）等价于点对应数字的「高亮」按钮**——切到高亮页签时该数字按钮 `aria-pressed=true`；再点已填格切到新数字；**填数**（填入数字 → 高亮该数字）；**选空格（单选/多选加选/取消/拖框）不清高亮（sticky）**；`0`/清除取消（并清选择）；`Escape` 只清选区/退出多选、保留高亮。**`XY`（快捷键 `X`；候选数恰 2 的格 / 双候选格，绝不叫双值格）**：整格 tint + accent 环，两个候选数字 accent 加粗（`data-sb-highlight="xy"` / `data-sb-highlight-xy="true"`）；单/三候选格不受影响。**抗失焦**：高亮激活时 blur 或点卡片外部不会清掉高亮、选区与工具条（`keepEditorState`）；`0`/`清除` 才清（Escape 保留高亮）。
  - `链`（快捷键 `A`，候选端点）：**直接点候选数字**（命中层 `data-sb-candidate-hit`；先点起点候选，蓝环 `data-sb-link-source`；再点终点候选加链并前移起点，可连续延长；再点起点取消；`清除`/`0` 清空全部链）。选项行为 **`强链` / `弱链` / `自动` / `隐藏` / `清除` / `撤销` / `分组`**（7 项；数字键 1–6 不变，7=分组；分组=Grouped X-Chain/超X链 的分组端点状态按钮，详见文末 2026-12-23 晚）；强链=同格恰 2 个候选的格的两个不同数字候选，或同数字在共享行/列/宫（混沌：完整同色组）中恰 2 个候选位置（共轭对）；弱链=同格任意两候选，或同数字互为 peer；`自动` 默认满足强链画强链否则弱链；手动 `强链` 遇到非共轭/非双值格会拒绝并反馈原因（如“共享行/列/宫中有 3 个候选位置”）；`弱链` 对强链对也允许；点第二个候选与起点无关时把起点移到它，便于另起新链。渲染：强链实线蓝 3.2px，弱链虚线橙 2.3px，端点圆点；`data-sb-link`/`data-sb-link-kind`/`data-sb-link-from`/`data-sb-link-to` 带候选 id（如 `r1c4:3`）。链存 `editor.links`，同格不同数字 / 不同格同数字；随快照 `links`、草稿、侧栏 live 保存；候选被删/被填时由 `pruneEditorAnnotations` 自动剪掉失效链；不改 `stateId`。用户盘面候选不全时，强/弱判定以当前候选表为准（必要时先补候选）。
  - `候选色`（快捷键 `S`）：9 色笔刷 + `双值` + `双色` + `清除`（12 选项；A/B 两色小色块在信息行/页签行，不是选项）。先点色块选笔（默认 blue），再直接点盘面候选数字（命中层 `data-sb-candidate-hit`）着色 → **带背景色的小方框**（浅色柔和色 + 深色字；暗色暗柔和色 + 浅色字；`rect[data-sb-cand-box]` / `data-sb-cand-box-color`，字 `data-sb-cand-color`）；再点同色取消、点另一色换色、点 `清除` 清全部（含 white/蓝/橙/绿）。`双值`：给未着色的双值格候选设候选色 `white`（白底方框；**已有其它候选色的候选跳过保留**；同一数字在行/列/宫恰 2 格候选；再点只清 white；`B` 键）。`双色`：独立页签（T）；4 组色弱友好预设色对（夜航蓝/亮黄、深松绿/亮粉、梅紫/嫩绿、中国红/晴空蓝；A 恒深底白字 / B 恒浅底深字）；每对各自 1 个候选数起点（`twoNets`），点颜色对「先选中」：点未选中的颜色对先选中它（已显示的保持显示、已隐藏的重新显示，不先隐藏），再点已选中且显示中的颜色对才隐藏该网并清掉选中（隐藏保留起点，无清除按钮；再点已隐藏的再显示并选中），再点同候选取消；网内覆盖白框/旧色、网外保留；盘面变化自动重算、奇环提示；详见「双色配色（2026-12-25）」一节。候选色存 `editor.candColors`、随快照/草稿/侧栏 live 保存；双色起点存 `twoNets`（不改 `stateId`）；高亮压在带框候选上时字保持可读色、框描边 accent。
- **已改 / 恢复**：编辑后元信息行出现 `已改`；工具条右侧有 `重做`，点击一次变为 `再点一次重做`（2.5 秒内再点才真正还原，防误触），还原后 tag 回到卡片原值并清掉本地草稿（状态摘要行本就已取消）。
- **草稿自动保存**：编辑结果按 `(sessionId, 原卡 tag)` 存在本机 `localStorage`（`sudoku-board:edit:v1:…`）；刷新页面后同一张卡会恢复未完成的编辑。只有点三个 tag 按钮才会把当前盘面写入 Host 快照；点 `重做` 或清掉草稿则回到原卡。
- **最新盘面自动置顶 + 收起/展开 + 自由拖动 + 浮层内直接编辑**：只对聊天区 DOM 里**最后一张** `[data-sb-card][data-sb-pin-eligible="true"]` 生效（右侧栏的 `BoardCard` 是 `data-sb-pin-eligible="false"`，不参与）。监听滚动（最近的可滚动祖先，如 `.scroll`，否则 window）：当最新盘面被聊天可视区顶端**遮住 ≥80%**（`hiddenRatio = (vp.top - board.top) / board.height >= PIN_TRIGGER_RATIO 0.8`；即自然位置上移出视口、只剩底部约 20% 可见）时，才渲染一个 `position: fixed` 的浮层，原位盘面 `visibility:hidden` 占位、工具条隐藏；旧卡片即使被滚过也不置顶。刚露出一点（例如只遮 70%）不弹浮层。
  - **顶层**：浮层通过 `ReactDOM.createPortal` 挂到 `document.body`，`z-index: 2147483000`，高于手机端 DSH 的 topbar/远程 UI（whale 侧栏按钮 `#dshRemoteWhale` 为 `2147482999`）、DSH Modal 1000、Toast/Tooltip 1100，因此也能拖到/展开在 topbar 上方并被命中。
  - **按钮风格 = 手机端 DSH 侧边栏开关（whale 按钮）原样**：参考 `@linxin666/dsh-remote-web-ui/src/client/mobile-adapt.ts` 的 `#dshRemoteWhale` 规则：34×34（`min-width:34px`）、`border-radius:10px`、`background: var(--dsw-alias-bg-module-platform)`、`border:1px solid var(--dsw-alias-border-l2)`、`color: var(--dsw-alias-label-primary)`、`box-shadow:0 1px 6px rgba(0,0,0,.25)`、`:active{opacity:.72}`、`touch-action:none`、`appearance:none`；图标 20px，实心 `currentColor`：一块圆角数独板挖出 3×3 九宫格（`fill-rule="evenodd"`），对应 whale 的实心剪影风格。浮层右上角收起按钮与收起态悬浮按钮共用同一 `.sb-pin-btn` class，测试逐项断言尺寸(34×34)/圆角(10px)/背景/边框(1px l2)/阴影/颜色/图标(20×20) 一致。`icon.svg` 同步换成同主题 DSH 蓝渐变数独块图标（36×36）。
  - **收起/展开（同一按钮、不跳）**：展开时按钮绝对定位在浮层 wrapper 的 `top:0; right:0`（即盘面右上角精确点），悬浮按钮是 34px 锚点左上角 = `anchor - 34`；二者共享右上角锚点，所以收起/展开时按钮位置**逐像素一致**（`collapsed.rect == toggleRectBefore`、`expanded.toggleRect == mini.rect`；贴边夹紧导致面板平移的极端位置除外，测试还覆盖了默认位置和拖动后位置的无跳动）。点浮层右上角图标 → 盘面收起，变成同一位置的悬浮 Sudoku 按钮（`[data-sb-pin-mini]`，`aria-label="展开盘面"` / 浮层按钮 `aria-label="收起盘面"`）；再点悬浮按钮 → 盘面在原锚点展开。没有“取消固定”文字或动作。
  - **按钮也能拖浮层**：展开态的右上角按钮本身是拖动手柄（`onPointerDown` 走 panel drag），按住它拖 ≥3px 移动整个浮层；拖动后的 click 被 320ms 抑制，不会误触收起；短按（不拖）仍收起。工具栏/标签/缩放按钮不触发拖动。
  - **放大缩小**：浮层底部右侧 `− 100% +`（`[data-sb-pin-zoom-out]/[data-sb-pin-zoom-in]/[data-sb-pin-zoom]`）；点击每次 ×/÷1.15（0.5–3 倍，百分比显示）；展开时在浮层上滚轮/触控板（含 Ctrl 捏合）每次 ×1.12 或 ÷1.12；触摸双指捏合按距离比例缩放。缩放只改变盘面宽度（向左/下扩展），右上角按钮锚点不动；倍率存 `localStorage['sudoku-board:pin-zoom:v1']`；宽度同时受视口宽高夹紧。移动端默认沿用紧凑尺寸（≤420px、高度约可视区 46%）；**电脑端（窗口宽 ≥1024px）默认更大**：基础宽度 `max(原卡盘宽, 520)` 但 ≤640px，并按 `(innerHeight - 180)` 留出工具条/提示高度，拖到任意处后同样夹在视口内。
  - **电脑端键盘**：工具条活动时（卡片 focus/hover；浮层内正在编辑；侧栏工具条常驻）按 `Q/W/E/R/A/S/D/F` 分别切到 `填数/候选/着色(颜色)/高亮/链/候选色/双色/ALS`（混沌 `T` 边界；经典 `T` 忽略），与点击页签完全等价——不要求已选格；选格后数字键 `1–9` 与点击当前工具的数字选项完全等价（**填数**→填入该数字；**候选**→切换该候选；颜色/边界模式没有数字选项，按键不生效）；`Backspace/Delete/0` 与当前可用清除按钮等价（填数→清除数字；候选→清空候选）；带 Ctrl/Cmd/Alt、输入框/可编辑区、长按 repeat、浮层未进入编辑态时不拦截。浮层与卡片共用同一套键盘监听。
  - **拖动**：悬浮按钮与展开的盘面都可按住拖动（Pointer Events；鼠标/触摸；`touch-action:none`）；**与 whale 按钮一致**：3px 拖动阈值（`|dx|>3 || |dy|>3` 才算拖动，否则按点击处理）、按钮位置夹在 `4..innerWidth-38` × `4..innerHeight-38`、`pointercancel` 不误吞下一次点击、松手后 320ms 内抑制误触 click；可拖到整个视口任意处（含 topbar 上方）。两者共享一个“右上角锚点”：悬浮按钮即锚点，展开后盘面右上角对齐锚点；拖动展开盘面时更新锚点，收起后悬浮按钮出现在盘面右上角。锚点持久化到 `localStorage`（`sudoku-board:float-anchor:v1`），跨滚动/收起展开/刷新保持；`updatePin` 时若为默认锚点则跟随滚动区顶（`top = 滚动区顶 + 6px`，宽 ≤420px、高约 ≤可视高度 46%，手机约 300–360px）。
  - **浮层内直接编辑（不跳转）**：展开的浮层盘面不是只读——点格子即选中（蓝色选框），浮层下方出现与卡片相同的 `renderEditorToolbar`（**选项行在功能页签上方**、默认 **高亮**、9 色+无色、填数/候选/高亮/边界/重做）；点候选/数字/颜色/边界直接改同一份 `editor` 状态，浮层盘面、卡片 `edited`/tag 实时更新，草稿照常写 `localStorage`。浮层底部常驻 `记录 / 分析 / 提示` 三个小按钮（`[data-sb-pin-action]`）：点击用当前编辑状态保存快照、插入 tag（引用失败同样走纯文本兜底），反馈显示在浮层底部（`[data-sb-pin-feedback]`，不挤动卡片元信息行），**不再 `scrollIntoView` 跳回原卡片**。点浮层外（聊天内容）关闭浮层工具条并失焦：普通单选同时清除选中，**多选/高亮激活时保留选区与多选/高亮状态**（见「高亮/多选抗失焦」）；点浮层内的按钮/格子/工具条不会误清选中（文档 pointerdown 忽略 `[data-sb-pin]` 内部）。拖动盘面/空白处与点格靠 3px 阈值区分，拖动后的 click 被抑制；`记录/分析/提示` 与工具栏按钮不触发拖动。收起再展开回到只读视图态（工具条关闭），编辑内容/tag 保留；滚回原卡后卡片显示编辑后的盘面/tag/`已改`。
  - **取消置顶**：已置顶后保持浮层直到被遮住的比例回落到 **60% 以下**（`PIN_RELEASE_RATIO 0.6`，约 40% 可见）；60–80% 是滞回区间，避免卡片工具条显隐/scroll anchoring 引起边界抖动。浮层/悬浮按钮消失、原盘恢复可见；收起态与浮层编辑态重置；再滑到遮住 ≥80% 时按保存的锚点重新以展开态置顶。滚回顶部（遮住比例远小于 60%）一定会取消。不再有“轻点盘面回原卡”的跳转行为。
- **浮层内工具栏/多选不丢焦点**：浮层在 `document.body` portal 里，工具按钮不在卡片 `figure` 的 DOM 内；真实点击会把焦点从卡片移到 portal 按钮并触发 figure 的 blur。`onRootBlur` 现在把 `relatedTarget.closest('[data-sb-pin]')` 以及“刚在浮层内 pointerdown（600ms 内）”视为仍在同一编辑器内，**不会清选区或关闭工具条**；点「多选」后 `aria-pressed`/`data-sb-multi-selection` 生效、仍保留当前选区与工具条，再点第二格可加选，Escape 退出多选并收工具条但浮层保持。浮层内反馈（含「多选」提示）走 `pinFeedback`，显示在浮层底部。**2026-12-21 下午补充**：卡片内 pointerdown 后的 blur 由 600ms `rootPointerRef` 窗口视为内部焦点移动（覆盖 Safari 点「多选」时 `relatedTarget=null` 的 blur）；点浮层外只 `setPinEditing(false)` 收工具条、保留多选/高亮/选区，下次点浮层格重开工具条可继续加选——详见下节「高亮/多选抗失焦」。

## 高亮/多选抗失焦（2026-12-21 下午）

- **问题**：聊天卡片/置顶浮层里点工具条（尤其「多选」开关）或在输入框打字/点卡片外时，`figure` 失焦会走 `onRootBlur`/`onDocPointer` 的 `clearSelection()`；Safari/WebKit 点按钮时还可能先以 `relatedTarget=null` 触发 blur 再 click（click 还没落地选区已被清）→ 多选/高亮白点、工具条消失。
- **实现**：
  - `rootPointerRef` + 600ms 窗口：卡片内任意 pointerdown（格、工具选项、「多选」、tag）后的 blur 视为卡片内焦点移动，直接 return，不清选区/工具条；`onDocPointer` 改为 blur 实际持有焦点的元素（工具条按钮），而不是只 blur root。
  - `keepEditorState = multiMode || selectedCells.length>1 || highlightDigit!==0`（显式 `H`+数字、点已填格自动高亮、`XY` 都算）。`onRootBlur`/`onDocPointer` 在 `keepEditorState()` 为真时**不清选区/多选**——**2026-12-22 夜起右侧栏同样适用**（多选/多格/高亮时点外不清）；`focused=false` 但工具条 sticky：`showToolbar = alwaysShowToolbar || (!pin && (focused || hovered || multiMode || selectedCells.length>0 || highlightDigit!==0))`。点另一格照常加选/切换。
  - **显式清除（2026-12-22 夜更新）**：`0`/`清除` 清高亮+选区并让工具条收起（多选开着则保留多选模式）；`Escape` 清选区并退出多选、**保留高亮**、同时移除草稿 ui；`重做` 照旧。选空格（单选/多选）不清高亮（sticky）。**普通空格单选**（无高亮/多选）仍按旧行为在 blur/点外清选区并收起工具条。
  - **置顶浮层**：`onDocPointer` 仍 `setPinEditing(false)` 关闭浮层工具条，但保留多选/高亮/选区；下次点浮层格重开工具条并继续多选。**右侧栏（2026-12-22 夜更新）**：与卡片同规则——`keepEditorState()` 为真时点外/失焦保持选区/多选/高亮；普通单格仍点外清；工具条常驻。
- **测试**：`ui-check --classic` 新增 `classic 多选失焦`（Safari 式 `pointerdown → blur(null)` → 点「多选」保留 r2c1 选区与工具条；点外部保持 多选/选区/工具条；再加选 r2c2；Escape 清；对照普通空格单选 r1c3 + blur 仍清）与 `classic 高亮失焦`（`H+4` 4 值/4 环、选已填 r1c1=5 自动高亮 3 值/3 环+选区、`H+X` 的 XY r1c4+环在 blur/点外部后保持，`0` 清空）；本节当时 **45/45 + 10 图**，后 +双值格/高亮保持 → 47/47 + 11 图；再 +候选数着色背景框/双值归 K/强关系双色 → **现 48/48 + 12 图**；默认 MaEw 6/60 + 3/3 + 3/3 不变，`npm test` 当时 7 文件 / 现 8 文件（+fastthink）全过。真机 Safari 未实测（harness 用 `pointerdown + figure.blur()` 模拟）。

## 三类 tag 与快照

- tag 格式：`@<id>#<stateId>:<purpose>`，`purpose ∈ record | analyze | hint`。`stateId` 由**改后**的 `id + values（含 isNew）+ candidates + fills/colors + borders + borderColor + frames + clues` 做 FNV-1a 得到 8 位 hex；任何盘面编辑都会变，`title/subtitle/legend/notes/status` 不变。未编辑时点击得到 `@MaEw#<原指纹>:record` 等；编辑后才点击则显示改后的指纹。
- **点击不是只插 tag**：Client 先 `POST /sudoku-board/snapshot`（`{purpose, stateId, snapshot}`），Host 校验 `stateId`、`purpose` 与 `snapshot.ref` 一致后落盘，返回 `{ok:true}`；**快照保存成功后才尝试插入 tag**。因此：
  - 快照失败 → 显示 `快照保存失败：…（tag 未插入）`，不插任何 tag；
  - 快照成功但引用通道不可用 → 降级纯文本插入 `ref + ' '`，显示 `已插入纯文本 tag ✓`（快照已存）；
  - 两者都失败 → `插入失败：…（快照已保存）`，可重点击重试（重复快照幂等，`history.jsonl` 再记一行）。
- 引用 chip：走 DSH 的 `conversation.input.addReferences([{source:'reference', ref, label, clipboardText}])`；label 如 `MaEw#c4447320 · 分析`；发出去模型收到 `@MaEw#c4447320:analyze`。
- 快照内容（`schema: 'sudoku-board/snapshot@1'`）：`puzzle`、`stateId`、`tag`（无后缀）、`ref`（带后缀）、`purpose`、`summary`、`originalTag`、`edited`、`newCells`、`values`、`valuesText`（81 位 0=空）、`candidates`、`colors`、`colorGroups`、`fills`、`borders`（cell 对）、`frames`、`clues`（40 主 + 二层 + hot）、`borderColor`、`title`/`subtitle`、`savedAt`；可选标注层 `links`（`[{from:{cell,digit},to:{cell,digit},kind:'strong'|'weak'}]`；两端点可同格不同数字或不同格同数字）与 `candColors`（`{r1c2:{"4":"red"}}`，标准色名）。Host 另加 `receivedAt`、`purposes`（同指纹被点过哪些类型）。**标注层不参与 `stateId` 哈希**；只改标注时 `edited` 仍为 true、tag 指纹不变，`snapshotToCard`/`buildLiveStateFromSnapshot` 原样透传（旧卡没有这两个字段不受影响）。
- **agent 行为（`sudoku-board:guide` 已注入系统提示）**：
  - 消息里出现 `@…:record|analyze|hint` → 调 `sudoku_board({"action":"latest"})` 或 `{"action":"snapshot","id":"<stateId>"}`（或读文件）；**不要**用原围栏或 `sudoku_live` 覆盖；找不到快照就请用户再点一次。
  - `record`：历史记录 **+ 同步当前盘**（Host 已记 `history.jsonl`，并把该状态写为 `current-card.json` + 侧栏/live 镜像，其他设备侧栏自动跟随）；只确认，不主动分析/提示。
  - `analyze`：检查用户 marks/推导是否自洽（行列区重复、与 40 和值/二层和值冲突、候选含已填同行列区数字/失效候选、边界是否规范区域边界、颜色是否跨区；若用户写了推导则逐步核对）；只报有效/无效，不泄露答案；与 `record` 一样，点击时已存档并同步当前盘。
  - `hint`：按快照当前盘面推下一步；用工作区规则/求解器/`sudoku-coach` 技能；不念存储的解；说明依据的 tag/stateId；与 `record` 一样，点击时已存档并同步当前盘。
- **右侧栏 `sudoku_live` 是独立、可选的数据源**；`sudoku-live` 的系统提示已改为：带卡片 tag/snapshot 时用 `sudoku_board`，仅在用户用右栏镜像做题且没有卡片 tag 时才用 `sudoku_live`。

## 用法（围栏）

````markdown
```sudoku-board
{"id":"MaEw","title":"黄区 H · 关键一对","new":{"r7c2":3,"r7c3":8}}
```
````

- 流式输出期间显示普通代码块；结束后变成卡片。
- JSON 写错不会拖垮槽位：卡片位置显示可读错误与原始围栏文本。
- 完整示例见 [`examples/hint-H.json`](examples/hint-H.json)（无图例/无 notes；靠标题/副标题 + 蓝框蓝字 + 色块/粗边界 explain itself）。当前用户盘面示例在仓库 `.browser/current-board-card.json`。
- 卡片编辑不会写回围栏；如需把某次编辑固化进新卡片，由 agent 按快照重生一张新的 `sudoku-board` 围栏。

## JSON 字段

所有字段都可省略（`{"title":"空盘"}` 或 `{}` 都能渲染）；未知字段忽略。

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | string | **题目编号**，如 `"MaEw"`；1–32 个 `A-Za-z0-9_-` 字符，默认 `MaEw` |
| `status` | string | 可选状态文字（≤80 字，如 `"卡住：黄区 H 待定"`）；不写时按盘面自动给 `空盘 / 进行中 / 已完成`；文字不计入指纹，但编辑后仍保留（若写了 `status`） |
| `title` / `subtitle` | string | 卡片头部标题 / 副标题（静态） |
| `alt` | string | SVG 的无障碍说明（默认取 `title`） |
| `width` | number | 卡片最大宽度，320–760，默认 600 |
| `values` | object 或 string | 已填数字（黑字）；对象 `{"r6c3":7}`，或 `"r6c3=7 r7c1=1"` / 81 格盘面。编辑后成为当前盘面的数字 |
| `new` | object 或 string | 本步新填数字（蓝字 + 白描边）；编辑该格后转为普通数字并减少新填计数 |
| `candidates` | object 或 string | 候选，`{"r5c7":"1234"}` 或 `"r5c7=1234"`；编辑后成为当前盘面候选 |
| `fills` | string | 9 行 × 9 列 `/` 分隔的底色格；`.` 为空；编辑后成为当前颜色 |
| `palette` | object | `fills` 单字符 → 颜色名或 `#hex`；同时决定工具条的颜色选项（按写入顺序）。不写时：`A–I` 内置区域色，短标签 `b m g o y r p e l w` 对应 blue/magenta/green/orange/yellow/red/purple/grey/lime/white |
| `borders` | string / array | 显式粗边界，`"r7c1|r7c2 r6c2|r7c2"`；只接受正交相邻两格（同排相邻 → 竖线；同列相邻 → 横线）；编辑后可增删 |
| `borderColor` | string | 粗边界颜色，默认 `#b23a30`；**编辑只改边集合，不改颜色**（当前只支持单一 `borderColor`；原卡片若用多种线色（如蓝/红），快照的 `borders` 保留全部边但卡片统一按 `borderColor` 绘制） |
| `regions` | string | 可选 9×9 区域字母网格；相邻异区自动加边界；**初始**视觉与 `borders` 合并；编辑时按合并后的边集合增删（快照/显示不回写 `regions`） |
| `frames` | array | 关键框，`[{"cells":"r7c2,r7c3","color":"#1055c2"}]`；画在外接圆角矩形上，`inset` 0–24 默认 5；框住候选格时候选自动缩进；**静态标注，不随编辑移动**，也不计入编辑后的快照 `frames` 之外的内容变化（计入指纹） |
| `clues` | object | 外围提示：`top/right/bottom/left` 各 9 个（0/null 为空）；`second` 第二层提示如 `{"top":{"6":28}}`；`hot` 为蓝色强调的主提示名；静态 |
| `legend` | array | **可选**图例（默认不放）：`color`/`line`/`outline` 之一 + `label`；只在自定义配色/非标准符号时用 |
| `notes` | string / array | **可选**底部小字注释；默认不加 |
| `als` | array（或单对象） | **ALS XY-Wing 提示记号**（注解层，2026-12-21 晚）：`[{type:"als-xy-wing", groups:{A:{cells,digits},B,C}, rc:[{id:"X",digit,between:["A","C"]},{id:"Y",digit,between:["B","C"]}], z:[…], targets:[{cell,digits}]}]`；渲染 A/B/C 组框+水印、金 X/Y 徽标、红 Z 框、目标格红框+幽灵叉删、棋盘下图例；不改 `stateId`；详见 [`docs/solvers/als-notation.md`](../../../docs/solvers/als-notation.md) 与本文件「ALS XY-Wing 提示记号」节 |

### 颜色

- 底色：`blue #d3e9fb`、`magenta #f7dcf5`、`green #d2efd9`、`orange #fce6ca`、`yellow #fbf5bd`、`red #f9dada`、`purple #e5dcf8`、`grey #e4e8ec`、`lime #e6f6c8`、`white #ffffff`，或任意 `#rgb`/`#rrggbb`。
- 强色：`red #b23a30`、`blue #1055c2`、`green #1c8a57`、`orange #c47a16`、`purple #6a46c4`、`grey #6b7686`、`black #1f2836`，或任意 `#hex`。
- 卡片外框/标题/元信息文字用 DSH 主题 token；盘面固定白底；工具条用浅蓝底 + 主题文字，深色主题下也跟随文字/卡片 token（工具条底色为固定淡蓝透明，若深色主题对比不佳可再调 `rgba`）。

### 格名

- `r7c2` = 第 7 行第 2 列；也可写 `b7`（列字母 a–i + 行号）。
- `borders` 两端必须正交相邻；`frames` 可框任意一组格（取外接矩形）。

## Host 半（`index.js`）

- `POST /sudoku-board/snapshot`：同源校验；body ≤1MB；校验 `purpose`、`stateId`（8 位小写 hex）、`snapshot.stateId/puzzle/ref`；写 `snapshots/<id>.json`、`latest.json`，追加 `history.jsonl`；返回 `{ok, stateId, purpose, tag, ref, stored}`；错误 400/403/500 JSON。
- `GET /sudoku-board/current-card`：返回 `{ok, card, source:'state'|'snapshot'|'seed', updatedAt}`，供右侧栏加载（状态文件优先；最新 tag 快照比它新则用快照转卡片；否则 seed）。`POST /sudoku-board/current-card` `{card}` 同源写 `{updatedAt, card}` 到 `current-card.json`（agent/维护者更新侧栏基准盘面用）。
- `POST /sudoku-board/sidebar`：同源；body `{sessionId, at, state}`；校验 `state.stateId`(8hex)、`purpose==='live'`、`values`、`valuesText` 81 位；写 `sidebar.json` 与 `sidebar-<sessionId>.json`；返回 `{ok, stateId, summary, at}`。`GET /sudoku-board/health` 追加 `currentCardSource` 与 `sidebar` 摘要（present/sessionId/at/ageMs/stateId/summary/edited）。
- 工具 `sudoku_board`：`action = latest | snapshot(id) | sidebar（别名 live） | current | reference(id) | apply(base, ops, meta) | history(limit) | status | backtrack`；`id` 可为 `c4447320` 或整段 tag `@MaEw#c4447320:analyze`；返回 `{ok:true, snapshot|state|history|...}` JSON 字符串；无快照/无侧栏状态时返回 `{ok:false,error:…}`。`sidebar` 按 `exec.agent.session.id` 优先读 `sidebar-<session>.json`，否则 `sidebar.json`。
- 系统提示 `sudoku-board:guide`（order 2440）描述 tag 语义、三类行为、右侧栏同款编辑器与 vibe sudoku P0（选区引用 → reference → 验证 → apply → 新卡；`sudoku_live` 已退役）。
- vibe 路由/文件：`POST/GET /sudoku-board/reference`、`POST/GET /sudoku-board/live`；`references/<stateId>.json`、`live.json`、`live-<sessionId>.json`、`vibe-log.jsonl`。
- 文件 fallback：`~/.dsh/state/sudoku-board/snapshots/<stateId>.json`、`latest.json`、`history.jsonl`、`sidebar.json`、`sidebar-<sessionId>.json`、`current-card.json`、插件 `seed/current-board.json`（agent 读文件即可，不依赖工具是否可见）。

## 示例 / 当前盘面

- `examples/hint-H.json`：黄区 H 一步提示卡，`@MaEw#24ac54dd`；无图例/notes。
- `.browser/current-board-card.json`：用户当前盘面（2026-12-19 重新发给用户的最新卡；12 格、H 完整、候选 28 格、边界 24 条；已应用 row1 提示 `r1c1` 去 2、`r1c2` 去 9；tag `@MaEw#262cd200`；palette 9 色）。Host 里此前快照 `884f3abf`（当前盘面）、`6fe0888e`（补 5）、`377b9b8d`（补候选/红组/row7）仍在；`.browser/current-board.json` / `.browser/user-state.json` 是对应 12 格前的历史记录。

## 检测与验证

```bash
# 纯 Node 单测（client + host + lint；不建浏览器）
cd dsh/plugins/sudoku-board && npm test
# 或分别：
node test/run.mjs          # parse / editor 纯函数 / snapshot / 3 类 tag / 工具栏与元信息树 / 边框几何 / 错误回退
node test/host.test.mjs    # /snapshot 路由、落盘、幂等 purposes、history、校验、工具、guide、health
node test/backtrack.test.mjs  # 回溯：校验/自动选择/恢复 current-card+sidebar/显式 tag/dryRun/无好快照
node test/classic.test.mjs # Mefr 经典数独：givens 锁定/3×3 宫线/SVG/编辑/快照/Host 校验/回溯隔离
node test/lint.test.mjs    # 盘面文本 lint（MaEw + 经典 Mefr givens/宫/装饰忽略）

# 盘面文本 lint（默认无参数 = H 示例；可从仓库根用插件相对路径）
node lint.mjs examples/hint-H.json --verbose
node lint.mjs ../../../.browser/current-board-card.json --json

# 真浏览器 UI 检测器（React 19 + esbuild + headless Chrome；首次自动装依赖到 ~/.cache/sudoku-board-ui）
node ui-check/run.mjs               # MaEw 回归：6 runs × 10 checks = 60 checks + 3/3 置顶 + 3/3 右侧栏 + 6 静息 + 交互/置顶/收起/编辑/侧栏/暗色截图
node ui-check/run.mjs --classic     # 经典 Mefr：60/60 checks + 20 张截图（card/edit/colour-highlight/links/candcolour/bilocal/strongcolor/ALS notation 760·420·dark·sidebar + ALS tool tab hidden/groups/hidden-420/pinned/focus/vibe-autoref 等）
node ui-check/run.mjs --self-test   # 18/18 纯几何自测（含旧“横竖颠倒”边界必须被拒绝）
node ui-check/run.mjs --spec ../../../.browser/current-board-card.json --width 760
```

**2026-12-22 晨（ALS 工具页签后，最终版）实跑**：`npm test` 9 文件全过；`node ui-check/run.mjs --classic` → **`PASS: 60/60 classic checks, 20 screenshots`**（ALS notation 4 项/5 图 + ALS 工具页签 2 项/3 图：`classic-mefr-als-hidden-760.png`（ALS 页签 `显示` pressed + 干净盘面 + 只读提示行）、`classic-mefr-als-hide-groups-760.png`（ALS 页签 `隐藏` + A off + 图例 A 暗）、`classic-mefr-als-hidden-420.png`（420 选项/页签换行 + 提示行 fit）；已目检）；`node ui-check/run.mjs` 默认 MaEw 回归 `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`（ALS 页签只在有 `als` 的盘出现，非 ALS 板 7/8 页签不变）。

**2026-12-21 晚（ALS notation 后）实跑**：`npm test` 9 个文件全过（client + host + backtrack + classic + vibe + techniques + fastthink + store + lint）；`node ui-check/run.mjs` → `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`（顺手修正 `ui-check/checks.mjs` 链页签旧期望 4→6：链现为 强/弱/自动/隐藏/撤销/清除 6 项）；`node ui-check/run.mjs --classic` → **`PASS: 58/58 classic checks, 17 screenshots`**（+ ALS XY-Wing notation 4 项/5 图：760、420、暗色、侧栏 760/420；`classic-mefr-als-notation-760.png` 等已目检；此前 49/49 + 12 图为更早计数）；`lint.mjs seed/Mefr.json` 0 error/0 warning。

**2026-12-21 较早实跑**：`npm test` 8 个文件全过；`--classic` 49/49 + 12 图（候选数着色背景框/双值归 K 不覆盖其它色/强关系双色起始格+A/B 两色/侧栏减边距 + 失焦/高亮保持；vibe 段：live 同步/单格不插/双选插 quote+reference/加选替换/有正文不改写/reference 失败反馈/恢复重试）。

- **UI 检测器本轮覆盖**：布局/无横向溢出（760/420/360）、fills、20 网格线 + 外框、**边界方向/端点独立几何**、frames、数字/候选/提示文本与位置/颜色、元信息行（编号/状态/tag/三按钮/标题/无工具栏静息态）、**三类 tag 点击**（record/analyze/hint 各自 reference payload + 快照 POST + 反馈；纯文本兜底；插入失败；快照失败；3 秒清除）、**编辑交互**（点格聚焦 → 工具条在盘面下方、**选项行在功能页签上方** → **默认候选**（候选 1–9+清空）→ **Q/W/E/R 切填数/候选/颜色/边界（页签 `aria-keyshortcuts`/title 标注；输入框内按键不切）** → 默认候选 `3` 键盘/点击切换 → 填数模式键盘 `4`/点击 `5` → 颜色/边界 → 状态/tag 实时更新 → 记录 tag 快照含编辑 → 两步重做并清草稿）、**置顶交互**（2 张卡放在 620px 可滚动 transcript + 56px 假 topbar/whale 层 z2147482999：滚过最新盘面顶 → 仅最新卡在 body portal（z2147483000 > 顶栏层）显示可编辑浮层，压在顶栏上方；原盘/工具条隐藏；浮层底部 3 个直排 tag 按钮（无二级菜单）+ 缩放 `− 100% +`；whale 同款 34×34/10px/1px 边框/阴影/实心数独块图标按钮位于浮层精确右上角；点右上角图标 → 同位置同尺寸悬浮按钮（no-jump 断言）→ 拖到 (64,8) 覆盖顶栏 → 最上层命中、锚点持久化；点它展开（右上角按钮在顶栏上方可命中）；拖动盘面 (+120,+140) 与拖动按钮 (-60,+40) 都能移动浮层、拖动后 click 被抑制；**缩放按钮 115%/100%、滚轮 112%/100% 改变盘宽且右上角按钮不动**；**浮层内点 r5c1 → 工具条（10 选项、默认候选、选项在页签上）→ 点 candidate:4 → 已改/tag 更新 → 直点 记录 → 保存含候选 4 的 edited 快照、插入 `@MaEw#<id>:record`、反馈在浮层、全程不滚动不跳转**；滚回 → 浮层消失、卡片保留编辑；再滚过 → 按拖动位置重新置顶且编辑保留；收起/展开在拖动后的位置仍同一按钮不跳；滚回取消；右侧栏激活标记存在时浮层/悬浮按钮保持关闭、清标记后恢复置顶）、**桌面置顶交互**（`Emulation 1400×900`：默认盘面 520–640px 且不出视口、压在顶栏上方；拖动按钮 (-90,+60) 移动且 click 抑制；收起/展开按钮同位置；缩放 115%/100% 按钮固定；浮层内键盘 `4` = 点 candidate:4、直点 记录不跳转）、**右侧栏交互**（`SidebarBoard` 在 760/420/360 宽侧栏内加载 seed 卡 → 同一 `BoardCard`、`data-sb-pin-eligible="false"`、**工具条常驻**（未选格也直接显示 10 个候选选项，无提示态；数字/候选/颜色/边界按钮始终可见）→ **卡片铺满侧栏、棋盘按宽度/剩余高度自适应铺满且不溢出**（760 竖向铺满、420/360 横向铺满）→ **选格前后与 digit/color/border/candidate 切换时工具条高度、棋盘绘制尺寸不变**；手机选项网格断言（40px 高、≥44px 宽、2 行、5/6/2 列、全部落在 86px 选项区内）；；**topbar 隐藏 @tag（DOM 无 `[data-sb-tag-value]`、meta 文本无 `@MaEw#`）、单行无空行；按钮 760 大号 32px / 420/360 紧凑 24px；tag 反馈在固定 note 行显示（`[data-sb-tag-feedback]` 不在 meta 内，note 非空）；选格/记录/点外后顶栏高度与棋盘尺寸不变；`blankBlocks` 排版审计为 0**；760 大号按钮 (36/32/32) vs 420/360 紧凑 (28/26)；点 `r5c1` 候选 4、涂 purple → 每次编辑 POST `purpose:'live'` → 记录 tag 快照+reference → 点击侧栏外工具条仍在、选中清除；侧栏可见写 `sidebar-active` 标记 → 滚侧栏/滚动不出现置顶浮层；失败状态错误+重试恢复）、页面异常。
- **早先实跑**：`npm test`（`test/run.mjs` + `test/host.test.mjs` + `test/lint.test.mjs`）全过；`lint.mjs examples/hint-H.json ../../../.browser/current-board-card.json --verbose` 0 error/0 warning；`ui-check` `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks` + 2 张 `interactive-toolbar-*.png` + 2 张 `pinned-board-*.png` + 2 张 `pinned-board-mini-*.png` + 1 张 `pinned-board-edit-420.png` + 2 张 `sidebar-board-760/420.png`；`--self-test` 18/18。截图在 `artifacts/ui-card/`。
- **未验证/边界**：真实 DSH 页面里的 focus/点击/输入框 chip 外观、发送后模型文本、右侧栏 slot 实际宽度/高度与真实 `fetch` 路由（本环境无法控制用户页面做真实点击；已由真实 React 19 + Chrome harness 与 fake DSH services 覆盖组件/侧栏/置顶/快照/插入参数，真实 Host 路由/侧栏落盘/sidebar 工具以 fake req/res 单测 + DSH `set_plugin` applied 验证）；刷新页面后请打开右侧栏「数独」确认同款编辑器出现，并依次点一下盘面格、切各类工具（含高亮/链/候选色）、点三次 tag 确认。

## 回溯（backtrack，2026-12-20 新增）

- **触发**：用户说「回到之前没错误的盘面 / 回溯 / 回到上一个正确的盘面 / 退回到没出错的时候」→ 调 `sudoku_board({"action":"backtrack"})`（别名 `rollback`、`restore`）；若消息带明确 tag 并要求回到那个盘面（如 `@MaEw#7678caad:record 能回到这个盘面吗`）→ 传 `id`（整段 tag 或 8 位 stateId）。`dryRun:"true"` 只预览选择与跳过原因，不写文件。`sudoku-board:guide` 已写入该触发规则；只有用户明确要求回溯时才执行。
- **选择**：Host 扫 `history.jsonl`（每次 `record/analyze/hint` tag 点击都记录，镜像聊天里的 tag）与 `snapshots/`（兜底未进 history 的快照），按时间**从新到旧**逐个校验；取**最近的没错误**快照。只有 `record|analyze|hint` 类型参与。
- **校验（不读答案）**：`reference/MaEw.json` 只提供区域划分与 40 条提示（不含解）。错误项：
  1. 填入值不是 1–9；行/列/区域重复数字；
  2. 颜色组跨规范区域、超过 9 格、组内重复填数；
  3. 边界不是相邻格、位于同一规范区域内部（非规范边界）、位于同一颜色组内部；
  4. 候选：已填格仍有候选、非 1–9/重复、含同行/列/区/同色组已填数字（失效候选）；
  5. 提示：已填满的首段/第二累计段和值不符；未填满时用该行/列可用数字上下界判断「范围矛盾 / 可用数字不足」。
  其它题面没有 reference 时退化为通用检查（行列重复、候选同行列/同色冲突、颜色组 >9/重复、边界同色内）。已知历史快照分类：无错误 `7678caad、bfe04edf、262cd200、377b9b8d、6fe0888e、884f3abf`；有错误 `f47abeac、24062196、b45b9356、1ca7d3e4、240e6f7c、bb1f99ec、41a03df8`（如 `r2c3=2/r8c3=2` 同列重复、绿色组把 B+D 跨区合并 12 格、重复 8、失效候选、非规范边界等）。
- **恢复动作**：把选中快照转为卡片写 `current-card.json`（保留其 values/candidates/fills/borders/clues/colors/副标题），并写右侧栏 live state 到 `sidebar.json` + `sidebar-<sessionId>.json`（`purpose:"live"`、`originalTag` = 选中 tag、`edited:false`、`valuesText` 81 位、`colorGroups`），再写 `backtrack.json`（最近一次回溯的 ref/stateId/previous/summary）。**不改** `history.jsonl`/`latest.json`/原快照文件，不新增 tag。旧页面仍开着时它的心跳可能继续写旧 `sidebar.json`；刷新页面后侧栏从 `current-card.json` 载入恢复盘面（`current-card.updatedAt` 新于 `latest.json`，所以即使最新 tag 是坏的也不影响）。
- **工具返回**：`{ok, dryRun, restored:{stateId, ref, tag, purpose, at, summary, filled, candidateCells, candidateDigits, colorCells, borders, restoredAt?}, skipped:[{stateId, ref, purpose, at, errors:[...]}], scanned, previous?, note?}`；显式 `id` 有错时 `{ok:false, error:'snapshot ... has errors; not restored', errors}` 且不写盘；无可用快照/全有错时 `{ok:false, error, skipped}` 且不写盘。`status` 增加 `lastBacktrack`。
- **HTTP**：`POST /sudoku-board/backtrack`（same-origin；body `{id?, dryRun?, sessionId?}`）与工具同逻辑；`GET /sudoku-board/health` 不变。
- **测试**：`node test/backtrack.test.mjs`（已加入 `npm test`）：真实 fixture `test/fixtures/base-12.json`（`7678caad`）走通 card↔stateId 哈希往返；dryRun 不写盘；新坏快照（重复值/颜色跨区/失效候选/非规范边界/提示冲突）全部跳过并报错；新好快照胜出；显式指定旧好快照/坏快照；无好快照失败不改盘；HTTP 路由；guide/tool 文案。`npm test` 现为 client + host + backtrack + lint 四个文件。

## 经典数独适配（`variant:"classic"`，Mefr；2026-12-20）

- **数据**：Mefr = 标准 9×9 Sudoku（行列 + 3×3 宫；`custom_constraints:false`、无外围提示/装饰约束），**23 个给定**、唯一解。`reference/Mefr.json` 只含 `regions`（A–I = 3×3 宫）、`givens`、题名/作者/来源，**不含解**；`seed/Mefr.json` 是初始卡（`id:"Mefr"`, `variant:"classic"`, `title`, `subtitle`, `givens`）。`lint.mjs` 对 Mefr 用同一 reference 检查给定完整且未被改、行列宫重复、候选冲突；颜色/边界当自由标注、不报错。
- **卡片/快照 schema 新增**：`variant:"classic"`、`givens:{cell:digit}`。快照/ live state 原样携带（`snapshotToCard` 还原时给定放回 `givens`，`values`/`new` 只留非给定；`newCells` 永不含给定）。`stateId` 指纹在存在 `variant`/`givens` 时把它俩纳入哈希（旧 MaEw 卡/快照无这两个字段 → 旧 `stateId` 全部不变）。
- **渲染**：`variant:"classic"` 在 9×9 网格上额外画 4 条粗线（v3/v6/h3/h6，`data-sb-box`，`theme.box` 浅 `#7f93a8` / 深 `#6f8299`，2.2px）；给定数字加粗 + `data-sb-given` + 深色墨；经典模式下**非给定填数**用强调色 + 白描边 + `data-sb-user`（`new` 预先标记仍为 `data-sb-new`），与给定一眼可分。无 `clues` 时用紧凑方形 viewBox `0 0 578 578`、无外围提示；颜色/区域边界为空，不画可编辑边界。
- **编辑/工具条**：`givens` 锁定：`applyEditorAction` 对给定格的 fill/clearValue/candidate/clearCandidates 全部 no-op；选中给定显示 `r1c1 · 给定 5`，数字/候选选项 disabled、清除 disabled；键盘数字/退格同样不生效；`normalizeEditorState` 会从草稿恢复给定；`重做` 回到只剩给定的初始态。工具条生成 `填数/候选/着色/高亮/链/候选色` 六个页签（`边界` 不显示；`Q/W/E/H/L/K` 切换、`R` 忽略）；无选中时数字选项仍可点（no-op），清空按钮无选中 disabled（与 MaEw 一致）。经典 `着色` 可涂任意格（含给定），为自由标注，不参与 Host 规则校验。
- **Host 校验**：`validateSnapshot` 识别 classic（reference 的 `variant` 或快照 `variant`）：① 每个给定必须在 `values` 且未被改动；② 行列 + 3×3 宫（reference `regions`；无 reference 时回退标准 3×3 宫）无重复；③ 候选不得在已填格、不得含同行/列/宫已填数；④ **忽略颜色/边界**（不作为区域主张）；⑤ 无 clues 时跳过和值校验。Mefr 初始/用户填数/候选快照均判无错；改给定、删给定、重复填数、失效候选、给定上候选均报错。
- **回溯**：自动回溯按**当前题目**过滤（`currentPuzzleForBacktrack`：刚写过的 `current-card` 优先，否则最新快照的 `puzzle`，否则 sidebar seed），不会在 Mefr 回合误恢复 MaEw 的旧 tag；显式 `id` 仍可跨题恢复指定 tag。`backtrack` 摘要/`skipped` 保留。
- **guide/工具**：`sudoku-board:guide` 已区分 chaos / classic：经典 `analyze` 查给定不变、行列宫重复、失效候选（不把颜色/边界当错误）；`hint` 用标准 Sudoku 规则；回溯说明按题隔离；右侧栏标题从「数独 · MaEw」改为通用「数独」。`sudoku_board` 工具描述/参数同步。
- **测试**：`test/classic.test.mjs` 覆盖数据/参考一致性、hash、3×3 宫线/给定/无 clues SVG、编辑锁定与草稿、自动消候选（行/宫清、无关保留）、工具条（8 页签/给定禁用/Q-W-E-R-A-S-D-F/T 忽略）、候选端点链（自动弱链/同格 2 候选强链/共轭强链/手动弱链/非强链拒绝/剪枝/不改 stateId）、候选色（背景色小方框、white 双值白框不覆盖其它色、强关系双色起始格/A-B 两色、快照、剪枝）、快照、Host 校验/回溯（坏给定/缺给定/宫重复/失效候选/给定上候选/装饰忽略/新好快照/恢复 card↔sidebar，含 links/candColors 透传）/跨题隔离；`test/lint.test.mjs` 加 Mefr 经典 lint。`ui-check/run.mjs --classic` 真实 React+Chrome 验证 62 项（含 ALS XY-Wing notation 4 项 + ALS 工具页签 2 项 + 假设模式 2 项：组框/水印、RC 徽标、Z 环、目标幽灵、只读图例、420/暗色/侧栏、ALS 页签条件出现（8 页签）/9 选项（含清除/键位角标）、隐藏→干净盘面+只读提示行+`显示` pressed、显示恢复、A/B/C 逐组、X/Y/Z/目标独立、图例同步变暗、A 快捷键、全隐归一化、视图态不改盘/编辑态、420 选项/提示行 fit；23 给定/4 宫线/无 clue、给定锁定、候选/填数/用户蓝色、自动高亮共用状态（选已填 5 后高亮 5 pressed / 选空格保持 / 填入 4 跟随）、E 着色、H 高亮、XY 候选数恰 2 格（r1c4:{3,6} 整格+候选 accent、选空格保持、点已填切数字）、**双值格白框（同一数字行/列/宫恰 2 格候选、非双值不标、B 开关）**、**高亮保持（单选/多选选空格不清、点已填切 5、Escape 保留、0 清）**、链的自动同格 2 候选强链/手动弱链/手动强链/非强链拒绝/0 清除、K 候选色真实鼠标命中、多选点选+拖框、**多选/高亮失焦保持**（Safari 式 `blur(null)` 点 多选 不清选区、点外部保持 多选/高亮/选区/工具条、自动高亮 5 与 XY 保持、0 清、普通空格单选 blur 仍清）、自动消候选、R 忽略、记录快照含 variant/givens、重做清标注、侧栏 760/420 固定 4 行 + live sync + 记录、**侧栏 420 暗色外边缘/卡片/盘面无白框**、置顶 420 经典 6 页签）+ 23 截图（含 `classic-mefr-bilocal-760.png`、`classic-mefr-strongcolor-760.png`、`classic-mefr-als-notation-760.png`、`classic-mefr-als-notation-420.png`、`classic-mefr-als-dark-760.png`、`classic-mefr-als-sidebar-760/420.png`、`classic-mefr-als-hidden-760.png`、`classic-mefr-als-hide-groups-760.png`、`classic-mefr-als-hidden-420.png`、`classic-mefr-vibe-autoref-760.png`；侧栏 420 盘面 394×390.8）。

## 暗色主题：右侧栏外边缘（2026-12-20 修复）

- **根因**：`SidebarBoard` 外层误用不存在的 `--dsw-alias-bg-primary` → 回退浅色 `#f4f6fa`；真实 DSH 应用底/右栏用 `--dsw-alias-bg-base`（暗色 `rgb(21,21,23)`）。harness 旧先伪造了前者，默认/经典浅色检查与旧暗色 chat-only 检查都未覆盖「暗色下的侧栏外边缘」。
- **修复**：`const dark = useDarkTheme(); const SIDEBAR_BG = dark ? 'var(--dsw-alias-bg-base, #151517)' : 'var(--dsw-alias-bg-base, #f4f6fa)'`（loading/error/ready 三态共用）；ui-check harness 的 `:root` / `body[data-ds-dark-theme]` 改为真实 `--dsw-alias-bg-base`（`#ffffff` / `#151517`），删除伪造 `--dsw-alias-bg-primary`。
- **回归**：`--classic` 新增「sidebar 420 dark」：外边缘 `rgb(21,21,23)`、figure `rgb(25,33,44)`、board `rgb(15,21,29)`，亮度阈值、无白/浅色、无溢出；截图 `artifacts/ui-card/classic-mefr-dark-sidebar-420.png`。默认 MaEw 回归与 `npm test` 仍全过。
- **复杂辅助的取舍**：竞品调研见 [`docs/complex-sudoku-assist-design.md`](../../../docs/complex-sudoku-assist-design.md)。完整辅助面板（自动候选/单数、撤销重做、假设分支、笔记/日志）实现一版后用户反馈太复杂、挡盘面，已回退；最终只保留并实施 5 个直接工具：**高亮、着色（经典盘）、候选色、强弱链、多选**。设计文档中的其余项未实施，勿按它继续堆面板。

## 限制

- 编辑是浏览器侧工作副本：不写回消息围栏、不改Host 盘面；保存快照的方式是点 `记录/分析/提示`（三者都会保存快照并同步当前盘；vibe 用 `apply` 产生新卡/mirror）；未点前只有本机 `localStorage` 草稿（同一浏览器/同一卡片）。
- 支持单选/多选（长按一次性逐格加选、笔按下即选/拖动加选、`多选` ON 逐格加选、Ctrl/Shift 纯选择、Shift+点击矩形）；无逐步撤销栈/重做（`重做` 是整卡回退；vibe 用 `apply restore` 或 `backtrack` 回 tag 快照）；键盘支持 `1–9`（等价点击当前工具数字）与 `Backspace/Delete/0`（等价清除按钮），不支持方向键移动选中格/快捷键切工具；`重做` 是两步确认的整卡回退，不是逐步撤销。
- `frames` / `clues` / `title` / `subtitle` / `legend` / `notes` 静态；编辑只影响 `values/new/candidates/fills/borders`。
- 填数/候选/颜色/边界不阻止用户做出“错误”标记（和真实做题一样）；一致性由 `analyze` tag 或 lint 检查。
- 边界只支持单一 `borderColor`；原卡多色边界（如蓝/红）会在卡片里同色显示。
- 浮层与悬浮按钮是 body portal + `position: fixed`、`z-index: 2147483000`，会覆盖 topbar/鲸鱼按钮/弹窗/聊天内容；拖到任意处后固定在视口坐标（不再跟随滚动）；`localStorage` 锚点按浏览器持久化（清站点数据/换浏览器重置）；默认（未拖动）时 `top = 滚动视口顶 + 6px`。只有聊天里最新一张 `sudoku-board` 卡会置顶，旧卡不置顶。
- 浮层内编辑使用与卡片**同一份 editor 状态**（不是独立副本）：浮层里改的候选/数字/颜色/边界/记录 tag 会立刻反映到那张卡片和草稿；收起/滚回后保留。浮层内没有 `编号`/`已改` 元信息行（只有底部 3 个 tag 按钮 + 编辑时出现的 已改 小徽章），底部 tag 反馈与卡片元信息行反馈是分开的（避免浮层操作挤动聊天滚动位置）；点击浮层外会关闭浮层内工具条（普通单选同时取消选中；多选/高亮激活时保留选区与状态，下次点浮层格重开工具条继续多选）；重新置顶/收起展开默认是查看态，需再点格才弹出工具条。展开浮层带工具条时高度会增加（可能超过 62% 滚动区），但仍固定在最上层、可拖动/收起。
- 拖动阈值 3px（与 whale 按钮一致）；拖动松手后 320ms 内的 click 被抑制，防止误触选格/展开/收起；拖动/按钮用 Pointer Events（现代手机/桌面浏览器支持）；不支持键盘拖动（键盘仍可 Enter/Space 展开、收起）。`pointercancel` 不吞下一次点击；触摸长按/系统手势下的手感未在真机验证。
- 右侧栏 `BoardCard` 的置顶禁用（不渲染浮层/悬浮按钮）；侧栏可见时聊天浮层也会默认关闭（`sudoku-board:sidebar-active` 心跳标记，TTL 3.5s；若浏览器/宿主让侧栏 DOM 不可见但未卸载，心跳仍按可见性判断；侧栏关闭/隐藏后聊天恢复置顶）。`BoardCard` 在侧栏的键盘数字同样生效（工具条常驻 + 选格即可）。侧栏工具条固定 4 行，切换工具不会改变行高/盘面；但侧栏容器极矮/极窄时（如高度 < ~380px）盘面会被压得很小；760px 宽时按钮为大号，420/360 为紧凑号；桌面上 `window.innerWidth >= 1024` 也让按钮按大号渲染。
- 浮层缩放：触摸双指捏合/滚轮/按钮已实现并有按钮+滚轮自动化断言，双指捏合与 Ctrl+滚轮真实手感未真机验证；缩放上限受当前视口宽高夹紧（`PIN_ZOOM_MAX=3` 仅为倍率上限）；带工具条编辑时放大到接近视口上限可能让浮层底部超出视口，需缩小/收起。右侧栏激活标记/缩放倍率/锚点都存在 `localStorage`（清站点数据重置；换标签页/设备不共享）。
- 极窄宽度（<360px）下盘面会缩得较小；候选约 7px；置顶盘面在手机约 300–330px 宽（受视口高度约束）；浮层内工具条在 268px 窄浮层里选项会换行，浮层变高，可拖动/收起；右侧栏窄屏（420/360）选项为 40px 高、5/6 列两行网格（数字 1–5 / 6–9+清除，颜色 5/6 列，边界 2×2），按钮宽约 54–66px、不会溢出；无“点盘面选一格/该格已有数字”提示态，按钮始终直接显示。
- 默认工具是「高亮」（2026-12-22 晚由「候选」调整；点 1–9 高亮该数字、XY 高亮候选数恰 2 的格、清除/0 取消）；要填数字按 `Q` 或点「填数」页签，要开关候选按 `W` 或点「候选」页签。有数字的格在候选模式可直接按候选数字转换。
- 右侧栏与聊天卡片是**两个独立编辑实例**：同一 base tag 下各有草稿/编辑状态；侧栏编辑只自动同步 sidebar 实时状态，聊天卡片编辑只通过 tag 快照保存；两者共享同一 Host 快照库。若同时编辑两边，以用户最后点击 tag/最新操作的一份为准。
- 右侧栏 `current-card` 的 seed 由 `~/.dsh/state/sudoku-board/current-card.json` / 插件 `seed/current-board.json` 决定；发送全新卡片后若要让右侧栏基准跟上，需更新 `current-card.json`（`POST /sudoku-board/current-card`）或依赖最新快照自动回退（快照转卡片对非矩形 frames 只能还原外接矩形；当前用户卡无 frames；classic 卡片保留 variant/givens）。
- **浮层按钮: 真实点击焦点迁移**：浮层在 body portal 里，卡片 root 的 `onBlur` 会收到 `relatedTarget` = 浮层按钮；不能用 `root.contains` 判断而应额外认 `[data-sb-pin]`/浮层内 pointerdown，否则点「多选」或其它工具按钮会清选区、工具条消失（`.click()` 程序化点击不迁移焦点，harness 必须 `button.focus()` 后再 `click()` 才能复现）。
- **焦点/失焦边界**：抗失焦只覆盖聊天卡片与置顶浮层；右侧栏保持点外部清选区的旧行为（工具条常驻）。Safari/WebKit 的 `blur(relatedTarget=null)` 由 harness 用 `pointerdown` + `figure.blur()` 模拟，未在真机 Safari 验证；真实输入法/软键盘弹出导致的 blur 未单独测试（同走 `rootPointerRef`/`keepEditorState` 路径）。「普通空格单选」是刻意保留的旧行为（无高亮/无多选时 blur/点外仍清）。
- **vibe P0 边界**：多选自动引用只在最新聊天卡或右侧栏（sessionId 有效）生效；引用保存失败不插 quote；输入框已有正文/其它引用时不改写；P0 只回新卡，不原地更新；`backtrack` 不扫 vibe 状态；快思考 P1 已接线（见文末），自进化 P2 待做；当前工具只允许在 `apply` 里用上述 ops，不支持任意分支/假设落盘。
- **经典模式边界**：`variant` 目前只实现 `classic`（固定 3×3 宫 + 给定锁定 + 隐藏颜色/边界）；其它经典变体（对角线、反马、锯齿宫等）无 UI/校验支持。经典校验只查给定/行列宫/候选/提示（如将来有 clues），不查唯一解、不读答案；颜色/边界在 classic 被故意忽略，不能作为区域结论。经典卡片上的 `new` 预标记仍按 MaEw 语义显示 `data-sb-new`，普通用户填数用 `data-sb-user` 蓝色样式；`newCells` 不含给定、也不含普通键入（沿用 MaEw 编辑器语义）。右侧栏标题已改为通用「数独」，不再随题目切换文字。
- 旧的 `sudoku-live` 镜像插件已停用；`dsh/plugins/sudoku-live/` 文件与 `~/.dsh/state/sudoku-live/` 历史仍在仓库/磁盘，不再加载或写入。`sudoku_live` 工具与 `sudoku-live:guide` 不再出现在会话里（若旧页面缓存未刷新，请刷新 DSH 页面）。

## 实现与性能（2026-12-19 重构）
- `client.js` 由 3343 行压到 **2335 行（−1008 行，约 −30%）**，功能/DOM 属性/样式/交互不变（`npm test` + `ui-check` 60/60 + 3/3 pin + 3/3 sidebar 全过）。
- 重构方式：去掉补丁式重复——`renderEditorToolbar` 用共享 `PILL`/选项工厂与单行样式重建；`renderMetaRow` 与置顶标签栏共用 `tagButton`；`renderPinnedBoard`/`renderPinnedMini` 合并缩放/标签/布局辅助；`SidebarBoard` 压缩宽高监听/活跃心跳/加载错误态；`BoardCard` 合并重复反馈、拖拽、长按、键盘与渲染逻辑；SVG 渲染放进纯函数 `renderBoardSvg`（右侧栏/浮层/卡片共用）。
- 性能：`BoardCard` 的盘面 SVG 用 `React.useMemo` 缓存（仅盘面/选中/工具条可见性/侧栏模式变化才重建，hover、焦点、切工具、反馈、置顶状态不再重建 160+ SVG 节点）；键盘监听只挂一次（通过 ref 读最新 handler，不再随每次编辑/选中重新订阅）；共享按钮/样式工厂减少每次渲染的重复对象与闭包；右侧栏与浮层共用同一套轻量渲染函数。

## 深浅色主题与配色（2026-12-20）
- **黑夜模式**：棋盘/卡片/工具条/右侧栏/置顶浮层跟随 DSH 主题（`body[data-ds-dark-theme]` / `html color-scheme`，无宿主时回退 `prefers-color-scheme`）；`BoardCard` 用 `useDarkTheme()` 监听切换，SVG 用 JS 主题对象重绘，chrome 用 `THEME_CSS` 的 `--sb-*` CSS 变量即时换肤。手动验证可给 `body` 加 `data-ds-dark-theme`。
- **重新挑选的 9 色填充**（浅/深各一套，深浅互映；`fills`/快照仍存颜色名，不影响语义）：
  - 浅色：blue `#86c2f6`、magenta `#f2a0d2`、green `#89d4ac`、orange `#f7b96b`、yellow `#f1dd7d`、red `#f09088`、purple `#b59bf0`、grey `#c5ced9`、lime `#b2de78`；
  - 深色：blue `#244f86`、magenta `#7a3470`、green `#24664a`、orange `#9f4f1c`、yellow `#7d6a14`、red `#8c3a3d`、purple `#583a9c`、grey `#48525f`、lime `#4a7526`；
  - 白/自定义色：深色下白色映射为空格底色，自定义浅色自动压暗；若填充仍偏亮（自定义），单元格文字自动切深色墨。
- **对比度**：浅色填充对数字最低约 7:1；深色填充对浅色粗体数字最低约 4.86:1（≥4.5），候选对空盘 10.9:1，提示对深色板底 9.85:1；深色网格 `#334253`、外框 `#d9e1ea`、边界默认提亮为 `#ff9186`，框架/线条/强色统一用 `strongForTheme()` 提亮；`R/G` 色与 `yellow/lime` 在深色下分别偏橙/橄榄以保持可辨。
- **注意**：配色 hex 参与 `stateId` 指纹（`fills`/borderColor/frames 都是 mark 的一部分），换色后同一盘面的 `stateId` 会变化；旧快照按老 stateId 仍可读取，新点击/记录生成新 tag。
- **检测器**：`ui-check` 新增 `dark @ 760px`：切 `body[data-ds-dark-theme]` + 暗色 DSH token fixture，断言 81 格填充、数字/候选/提示/网格/边界/外框颜色、卡片/工具条/按钮深色底与对比度，并输出 `artifacts/ui-card/dark-mode-760.png`；`npm test` 新增主题映射、自定义色压暗、双向对比度与深色 SVG 单测。


## sudoku.coach 技巧目录 + 快思考脚本（2026-12-21）

- **目录**：`lib/techniques-catalog.mjs` — 47 条 sudoku.coach 教程技巧，含官方 English + 简体中文名（取自 `transClient/zh-cn.json`：`X-Wing`=X翼（二阶鱼）、`Swordfish`=剑鱼（三阶鱼）、`Hidden Single`=排除法、`Naked Single`=唯一余数、`Naked Triple`=显性三数组、`Skyscraper`=摩天楼结构、`Y-Wing`=Y翼、`W-Wing`=W翼、`BUG+1`=BUG（全双值坟墓）+1…）、常见别名/用户术语（三剑鱼→swordfish；三数对→naked-triple；XY-Wing/XY翼→y-wing；二阶鱼/三阶鱼/四阶鱼；带鳍/退化；显性/隐性数对/三数组/四数组…）、tier、教程 URL、中英文说明、检测器支持标记。
- **引擎**：`lib/techniques.mjs` — 纯 ESM、无依赖；`buildBoard`（state → 经典 9×9 盘面；保留用户候选，失效候选只警告，`autoCandidates:'missing'` 只补没有候选标记的空格；混沌盘拒绝）、`resolveTechniques`（最长匹配扫描自由文本）、`resolveTechniqueName`、`detectTechnique`、`matchTechniques`/`runTechniqueMatch`、`findAllTechniques`、`parseVibeQuote`、`makeOps`。已实现 30 个 detector：最后数、排除法（宫/行列）、唯一余数、显性/隐性 2/3/4 数组、隐性数组、区块 Pointing/Claiming、X翼/剑鱼/水母、带鳍/退化 X翼/剑鱼/水母、摩天楼、双线风筝、起重机、基础染色、X链（3/5 链）、XY链、Y翼、XYZ翼、W翼、唯一矩形 1/2 类（+通用）、BUG+1；仅目录：空矩形、WXYZ、UR3–6、3D美杜莎、AIC、强制链/强制网/短/单元格/区域、西尾、跨区数组（`unsupportedTechniques`，回落主模型）。
- **CLI（快思考入口）**：`scripts/techniques.mjs` — `match --text '<含 [cells@Puzzle#stateId] 的消息>' --json` 自动加载 `references/<stateId>.json` + 选区，验证点名技巧，返回 `{matched, allNamedMatched, selectionMatched, matchedTechniques, unmatchedTechniques, unsupportedTechniques, eliminations, placements, patternCells, ops, explanation, warnings}`；`ops` 可直接给 `apply`（`base`=quote 的 stateId）。不成立 → `ops:[]`；选区为准（覆盖选区最多的匹配；技巧只在别处成立 → `matched:false` + `foundElsewhere`）。也支持 `--ref/--state/--current/--selection/--auto missing|all|none/--clean`；子命令 `list/show/resolve/detect/match/find`；`SUDOKU_STATE_DIR` 覆盖状态目录；退出码 0 分析完成 / 1 状态错误 / 2 用法错误。
- **真实例子**：`match --text '> [r4c8,r5c8@Mefr#369e2254]
使用三剑鱼、组成了三数对（排除其它格子候选数）' --json` → 三数对（第 8 列 r4c8,r5c8,r6c8 = [1,8,9]）成立，排除 r1c8:8、r1c8:9、r2c8:9、r8c8:9；三剑鱼不成立（`unmatchedTechniques`）；warnings 报 10 个失效候选。回复只应用成立部分并说明三剑鱼未找到。
- **惰性/封闭模式**：`naked/hidden pair/triple/quad`、`hidden-groups` 检测器也计算零排除的封闭数组并标 `inert:true`；无选区或 `find` 只报活跃模式；`match` 带选区时若所选格构成合法但闭环的数组（如 `87853f95` 的 `r4c8,r5c8,r6c8` 三数对 `{1,8,9}`），返回 `matched:true, inert:true, eliminations:[], ops:[]`，并说明「成立，但无可排除项，盘面不变」——快思考不应调用 `apply`，也不应把别处的活跃实例套到选区上（选区覆盖数优先；同覆盖时活跃优先；无选区时才报别处活跃实例）。`warnings` 仍报 `r5c8:8` 失效候选。
- **测试**：`test/techniques.test.mjs` 已加入 `npm test`（当时 7 文件；现 8 文件，+`test/fastthink.test.mjs`）；覆盖目录译名/别名、所有 detector 合成盘断言、BUG+1 完整 81 格构造、基础染色、XY链、选区严格性、惰性数组（封闭三数对 matched+inert+空 ops、无选区过滤、选区覆盖优先、活跃/惰性同覆盖优先活跃）、多技巧句、仅目录回落、混沌盘拒绝、CLI 契约与 quote 自动加载；`docs/sudoku-coach-techniques.md` 有完整中英文对照表、检测器语义、快思考 JSON 契约与限制。`llm/stream` 快思考拦截 **P1 已接入**（见下节）。


## sudokuagent 快思考（`llm/stream` 前台直答；P1 已接线，2026-12-21）

> 产品分析/架构/指标见 [`docs/product-fast-think-architecture.md`](../../../docs/product-fast-think-architecture.md)；设计见 [`docs/vibe-sudoku-fast-think-design.md`](../../../docs/vibe-sudoku-fast-think-design.md)；技巧/JSON 契约见 [`docs/sudoku-coach-techniques.md`](../../../docs/sudoku-coach-techniques.md)。

- **定位**：前台只有一个 sudokuagent = 本地快路径 + 主模型慢路径。高置信度数独短回合在 `llm/stream` 被本地拦截：解析 → 技巧/命令验证 → 与 `sudoku_board apply` **同一个 `applyAction`** 校验/落盘 → 短答 + 新卡 fence（或仅文字），**不调主模型**；其余回落主模型（`yield* next()`）。
- **文件**：`lib/fast-think.mjs`（纯 planner：`classifyFastText`、`planFastTurn`、`findCurrentUserText`、`isInjectedUserText`、`describeFastCandidate`；无 fs/网络）；`index.js`（`llm/stream` hook、`synthesizeTextChunks`、`runFastTurn`/`executeFastDecision`、会话/日志/命令/工具）；`test/fastthink.test.mjs`；状态 `~/.dsh/state/sudoku-board/fast-think-sessions.json`（`{schema, sessions:{<sessionId>: true|false}}`）与 `fast-think-log.jsonl`（每次 fast/fallback/error 一行：`at, agent:'sudokuagent', mode, kind, rule, ms, stateIdBefore, stateIdAfter, inert, card, noop, why, detail?, text(前80字)`；no-op 成功记 `mode:'fast', noop:true, card:false`）。
- **会话开关**：`/sudoku-fast-think on | off | status`（按 session 持久化）；`sudoku_fast_think({action:'enable'|'disable'|'status'|'explain'|'log', text?, limit?})`。默认策略：显式 on/off 优先；未显式设置时，**有数独状态**的 session（本会话 `live-<session>.json` / `sidebar-<session>.json`，或 `references/*.json` 的 `sessionId` 匹配）自动开启；没有数独状态的 session（含子代理）不拦截；`SUDOKU_FAST_THINK=off|0` 全局关闭。
- **触发资格**（`isLoopRequestShape`）：`purpose === undefined`、`messages` 非空数组、`sessionId` 非空字符串、`Object.isFrozen(options)`（agent-loop 请求被 `markAgentLoopRequest(Object.freeze(...))`）；辅助调用/非 loop 不拦截。`findCurrentUserText` 从 messages 末尾：**透明注入**（`<system-reminder>`、time-context、skill catalog、`<runtime-…>`）跳过；**终止型注入**（`background job …`、`Background subagent … finished`、`Agent … sent a message:`、compaction checkpoint）→ 返回空（请求由通知触发，不能回退到更早的 user 文本重跑旧快命令；真实本会话已见 `Background subagent … finished` / `Agent … sent a message:` 形态）；**第一条非注入消息必须是 user**；tool continuation（末尾 tool/assistant/结构化 tool-result）不拦截。`signal.aborted` → 直接返回（不回落模型、不输出 chunk、不写 fast 日志）。
- **命中范围**：
  | 输入 | 行为 |
  |---|---|
  | `> [cells@Puzzle#stateId]` + 已实现技巧名（三数对/三剑鱼/摩天楼/…，短句且无问句） | `matchTechniques` 验证；**活跃** → `apply` 返回的 `ops`（`removeCandidates`/`fill`）→ 依据 + 未命中提示 + `（快思考·术语）` + 新卡 fence；**inert** → 纯文本「成立，但无可排除项，盘面不变」，无 `apply`、无卡 |
  | 同上但 `matched:false` / 选区不匹配 / 仅目录技巧（`unsupportedTechniques`）/ 问句（为什么/怎么/分析/假设/？）/ 长文 | 整句回落主模型；日志 `mode:'fallback'` + `why`（`technique-not-matched` / `selection-mismatch` / `unsupported-technique` / `reference-missing` …）；非候选不写日志 |
  | 混名句（三剑鱼 + 三数对，只有三数对成立） | 应用命中项，回复写明「未命中：三剑鱼：当前候选上未找到，未应用」；若含仅目录/unsupported 或全不中 → 整句回落 |
  | `清理失效候选`（含「清掉冲突候选」「把失效候选清理一下」） | 本地 `cleanCandidates`；有改动 → 新卡 + 列出删掉的候选；0 改动 → 纯文本「没有失效候选，盘面不变」；成功且 `result.warnings` 非空（如盘面还有其它失效候选）→ 短答追加 `提示：…`（≤2 条、每条 ≤120 字） |
  | `全标候选` / `重标候选` | `全标`=`cleanCandidates`+`autoCandidates(fill)`（合并合法候选）；`重标`=`autoCandidates(replace)`（重写全部空格候选）；无改动纯文本 |
  | `填 rNcM=d` / `rNcM=d, ...` / `把 rNcM 填成 d` | 本地 `fill`（自动清 peer 候选）；硬校验失败（改给定/重复）→ 本地「未执行：…」，**不回落** |
  | `删除所选候选 3、5` / `把所选格的候选 3 删掉`（需 quote） | 本地 `removeCandidates` 到选区；无 quote → 回落 |
  | `撤销` / `回到上一步` | 仅当 live 恰为最近一次非 restore `apply` 的结果（`vibe-log` 校验）→ `apply base=旧 stateId, ops:[restore]` 回旧卡；否则本地「暂时无法自动撤销…」不误删手工改动（无记录/手工改过/连续撤销均如此） |
  | `下一步` / `提示` | 仅 `last-digit` / `hidden-single` / `naked-single` 找一步；回复「下一步提示（只提示、不代填）…」；**不填盘、无卡**；无单数 → 回落 |
  | `检查` / `校验` | `validateSnapshot`（classic：给定/重复/失效候选；chaos：提示和/边界/颜色组等）→ 文字汇总，不改盘、不回落 |
- **base 解析**：quote 命令用 `quote.stateId`（读 `references/<stateId>.json`）；无 quote 的写命令/`下一步`/`检查` **只读本会话**的 live/sidebar（`fastCurrentState`：per-session 文件或全局文件 sessionId 匹配；不跨会话、不回落全局 live）并用该 `stateId` 精确作为 `base`（不让 `resolveApplyBase('current')` 选到比 live 更新的旧 reference）；本会话没有盘面 → 写命令 `no-state` 回落主模型（不写别的会话盘面）；`撤销` 走 `vibe-log` + 本会话 live 安全校验。
- **日志/观测**：`sudoku_fast_think({action:'log'})` 或 `fast-think-log.jsonl`；`explain` 可 dry-run 分类并显示 plan（不落盘、不调模型）。当前会话实测：live `71d5fe47` → status「自动开启」；`explain` `r4c8,r5c8,r6c8@Mefr#87853f95` 三数对 → 「成立但无可排除项，无卡」。
- **测试**：`test/fastthink.test.mjs`（已入 `npm test`，`npm test` 现 **8 文件**）：planner 分类/命令/问句/回落/混名/inert；fake Host ctx `llm/stream` 命中不调 `next()`、未命中/问句/仅目录/缺 reference fallback、真实 apply 落盘 + 新卡 fence、clean/fill/remove/auto/undo/next/check、写命令本地错误、子代理无状态不拦截、显式 on/off、tool continuation/assistant-after-user/结构化 tool-result/abort、`/sudoku-fast-think` 命令、`sudoku_fast_think` 工具、日志字段；以及「最新 reference 比 live 新」竞态仍用 live、无本会话盘面不跨会话写（no-state 回落）、技巧 apply-failed 回落、选区不匹配回落、手工改盘后撤销不误删、终止型通知（真实 `Background subagent …` / `Agent … sent a message:` / checkpoint 形态）不重跑旧快命令、no-op（删除不存在候选 9 / 已填同数字 / 重标无改动 → 无卡 + 日志 `noop:true`）、成功命令透传既有失效候选 warning（短答 `提示：…` + 新卡）；`host/backtrack/classic/vibe` 测试 fake ctx 已同步（tools=2、commands/on）。本机 fake Host no-op clean 30 次 p50 0.27ms / p95 0.67ms（不含浏览器；真实 `ms` 看日志）。
- **限制/后续**：不读完整解、不猜自由文本、不拦截无 quote 的技巧名；`下一步` 只覆盖单数（更复杂提示回落主模型）；`记录`/`回溯` 快命令未做（`回溯` 仍由主模型调 `sudoku_board backtrack`）；P2 轨迹/自进化配方、`suggest`/`propose`/`approve`/`rollback`、脚本沙箱未做；真实浏览器端到端延迟与命中率待首个真实 fast 回合后由日志统计；Safari/移动端不受影响（无 client 改动）。

### 2026-12-22 下午：统一历史 / 共享撤销 / 自动1 / 快捷键角标 / 数字键 / 双值·双色跟随 / ALS 清除

> 本节覆盖上文较早的「假设」开关设计（`假设` 按钮/S 键/`撤销假设` 已移除；`assumptions` reducer 与旧快照字段保留读取）。

- **ALS 清除 + 带图说明**：`ALS` 选项 9 个（+`清除`，只删 `als` 层；`ALS` 页签消失回 7 页签 + 候选；`已改` 亮；`重做` 还原；不动候选色/链/双色/填数）；说明见 [`docs/solvers/als-tool-guide.md`](../../../docs/solvers/als-tool-guide.md)；UI 截图 `classic-mefr-als-cleared-760.png`。
- **快捷键角标**：`data-sb-tool-key`（Q/W/E[/R]/H/L/K/T/A）；`data-sb-quick-key`：双值 B、自动1 N、撤销 Z（S 已移除）。
- **数字键**：`toolNumericCommand`（高亮/着色/候选色/链/双色/ALS/边界/填数/候选）；`base.colorOptions` 修复；`ui-check` 实测回归。
- **自动1**：`autoSinglePlan`（填/级联/冲突跳过）；按钮 `data-sb-autosingle-toggle` 位于 双值 后、多选 前；N 键；内存级；`重做` 关；批量记 1 历史节点。
- **双值/双色跟随**：`loadBiLocalAuto` 有白框即视为开启（修 localStorage 0 覆盖 bug）；双色仍实时推导；`ui-check` 用 `mefr-whites-twonets.json` 验证填数/二次填数/共享撤销。
- **统一历史**：BoardCard `historyRef`（`entries:[{label,state}]`, `current`；`HISTORY_MAX=30`，内存）；`commitHistory(next,label)` / `amendHistory`（双值自动白框跟随只改当前节点）/ `restoreHistory` / `handleUndo`；所有工具编辑都走 commit（填数/清值、候选/清空、着色/无色、边界、链添加/清除、候选色/清除、双色起点/取消、ALS 清除、双值白框开关、自动1 批量）；`链` 撤销选项移除（选项：强链/弱链/自动/隐藏/清除）；信息行 `撤销`（`data-sb-undo`,`aria-keyshortcuts=Z`,`undoDisabled` 由 `current===0`）替代原 `假设`；时间轴 `data-sb-history`（`data-sb-history-node/current/future/label`；侧栏始终显示，卡片≥2 节点显示）；`commit` 从旧节点截断未来；`重做` 重置历史与 `skipAutoSingleRef`；`edited` 不再含 `historyDirty`；snapshot `history:{nodes:[label],current}`（仅标签+指针）；`makeSnapshot(..., history)` 5 参数（live/tag 传 `historyRef.current`）；`handleReset` 重置；旧手写 `假设` 按钮/模式/AST 全部移除（`assumeMode` 不再传给 toolbar/pinned）。
- **测试**：`npm test` 10 文件全过；`ui-check --classic` **65/65 + 23 图**（新增：统一历史 760/420 各 1 项 + 截图；自动1；双值/双色 reactivity；链/共享撤销改写；假设 2 项移除）；默认 MaEw **6/60/6 + 3/3 + 3/3**；`lint` 0/0；self-test 18/18。
- **已知限制**：时间轴仅内存（刷新/重开从当前盘面重新开始；快照只留 `history` 标签记录，不能跨刷新回退）；重复填数不自动标红/不写 `assumptions`（旧 active trial 仍渲染旧红圈/假推）；自动1 开关内存级；置顶浮层有共享撤销按钮但没有时间轴条。

### 2026-12-22 下午追加：ALS 构建器（经典盘常驻 `ALS` 页签；只选 A/B/C 三组格子）

> 用户：「我希望把 ALS 设计成我能使用的工具，你看看我需要指定什么信息，剩下的就能自动补全」。

- **页签**：经典盘 `toolDefs` 始终含 `ALS`（7→8；`hint` `/A`；`changeMode`/A 键允许无 ALS；`handleAlsClear` 经典盘保持 `mode='als'`、`setAlsBuild(null)` → 自动显示空构建器；混沌盘仍 `alsCount>0` 条件出现，9 页签）。
- **状态**：BoardCard `alsBuild`（`{active:'A'|'B'|'C', groups:{A,B,C}}` 或 null）；`alsBuildActive = isClassic && mode==='als' && (alsBuild!==null || alsNotationCount===0)`；`alsBuildInfo`（`alsBuildGroupInfo`）；`alsDraftRender`（`path[data-sb-als-draft-group/cell/valid]` + `text[data-sb-als-draft-label]`）；有标记时 `useEffect` 清草稿；`restoreHistory` 到有 `als` 状态清草稿。
- **交互**：构建器内 `selectCell` 拦截为 `handleAlsBuildCell`（点空格 toggle 当前组；已填格报错；不改变选区/高亮）；`handleCellPointerDown` 构建器直接 return（不拖选/长按）；`changeMode('als')` 无记号时 `clearSelection()` + 初始化草稿 + `setFocused(true); focusRoot()` 保持工具条；`Escape` 取消构建；数字键 `alsBuildCommand`（1/2/3 组，4 生成，5/0 清空，6 取消）在 ALS 分支优先于视图映射（视图映射保持 1 隐藏 2 A…8 目标 9 清除不变）；`__test` 导出 `alsBuildGroupInfo/buildAlsXyWing/alsBuildCommand`。
- **自动补全**：`buildAlsXyWing(editor, groups)` 纯函数：ALS N+1 校验、空/填/候选/重叠校验 → 受限公共候选（所有出现两两互见 row/col/box）→ 枚举 (X,Y) → Z=公共 A∩B 去 X/Y 且有目标格 → 目标= A/B 外空格 + 已有该候选 + 看见 A/B 全部出现 → 选删数最多组合，返回 `{ok,notation,combos,xCandidates,yCandidates,eliminations}` 或 `{ok:false,message}`。
- **工具栏**：`mode==='als' && (alsBuildOn || alsCount===0)` → 6 选项 `als:group:A/B/C`（pressed=当前写入组）、`als:generate`（三组都非空才 enabled）、`als:clearDraft`、`als:cancelBuild`；`selectedText` 改为 `ALS 构建 · 当前 X 组 · A n格·m候 ✓/✗…`；note 动态提示；有记号时仍是原 9 选项（`als:hide/A/B/C/X/Y/Z/target/clear` 不变）。`alsBuild`/`onAlsBuild*` 透传 `renderPinnedBoard`；pinned 工具条条件 `selCells.length>0 || opts.alsBuild`，SVG 传 `alsDraft`。
- **生成**：`commitHistory(next, '构建 ALS XY-Wing：X=… Y=… Z=…')`；反馈含组/ RC / Z / 删数 / 多组合说明；仅注解（`stateId` 不变、候选不变、`edited` 依赖注解差）；`清除` 反馈说明经典盘变构建器。
- **测试**：`classic.test.mjs`：经典 8 tabs（无 ALS 也 8；`ALSA`/A key/`/A` hint）；构建器 6 选项/disabled/回调/信息行/5 列网格；`buildAlsXyWing` 已知例精确复现 + 非 ALS/空/重叠/无目标；`alsBuildCommand`；draft 渲染 16 框/有效/无效虚线/字母/无 committed 记号；`run.mjs`/`assume.test.mjs` 8 tabs + `/A`；`ui-check --classic` **66/66 + 24 图**（新 `classic ALS 构建器 (760)` + `classic-mefr-als-build-760.png`；sidebar classic 8 tabs、pinned 8 tabs、ALS 清除→构建器、历史检查更新）；默认 MaEw **6/60/6 + 3/3 + 3/3**；`npm test` 10 文件全过。
- **限制**：仅 classic；只 ALS XY-Wing；多 X/Y 组合自动选删数最多；目标须当前有候选；预览/草稿不持久化不进快照；混沌盘无构建器。

### 2026-12-22 傍晚追加：无合法候选自动标红 + 时间轴块/聚合/折叠 + 记录撤销 + 冲突盘回溯

> 本节的「点旧块 = 永久删后续」语义已被 **2026-12-23 晚「时间轴回看保留灰色 future」** 取代：现在点旧块只回看、后面步骤变灰可点前进，只有新操作才丢弃未来分支（详见文末）。

- **红格（`contradictionCellsForModel`）**：经典盘空格排除行/列/宫后无 1–9 可填 → `renderBoardSvg` 自动叠加红框+淡红底（`path[data-sb-contradiction][data-sb-contradiction-cell]`；亮 `#dc2626`/`rgba(220,38,38,.16)`，暗 `#f87171`/`rgba(248,113,113,.22)`；**无文字/徽标**；`kind` = `no-candidates`/`stale-candidates`）。派生视图不进 editor/snapshot/stateId/edited/history；`__test` 导出。fixture `mf-...` 不；新增 `test/fixtures/mefr-nocand-c011a802.json`（c011a802；stateId 仍为 c011a802）→ r8c8、r9c3 红。
- **Host 校验（index.js `validateSnapshot`）**：经典盘死格报 `无合法候选（矛盾）: rNcM（行/列/宫已排除 1–9 全部数字）`；`bad00006` 回归；`backtrack` 跳过 c011a802 回到 dca55633。
- **时间轴（client.js）**：
  - 模块：`HISTORY_MAX=500`；`historyEffectiveStack/historyCanUndo/historyUndoTarget/historyBlocks/HISTORY_RECENT_BLOCKS=3`（`__test` 导出）；`commitHistory` 记 `kind:'edit'`；`handleUndo` 追加 `{label:'撤销：'+undoneLabel, kind:'undo', state:...}`；`restoreHistory(i)` 截断 `entries.slice(0,i+1)`（消去历史）并 `setHistoryExpanded(false)`；`applyHistoryState` 统一恢复（`skipAutoSingleRef`、ALS 草稿清理、linkFrom/resetArmed）；`undoDisabled = !historyCanUndo(...)`。
  - 草稿持久化：`loadDraft` 返回 `{editor, history}`（v2 起点；旧 v1 无 history 时以当前盘为开始）；`saveDraft(..., history)` 存 `{v:2, base, editor, history:{entries,current}}`；保存条件 `edited || entries.length>1`；effect 依赖 `historyVersion`；`handleReset` 重置 `{kind:'start'}` + `setHistoryExpanded(false)`。
  - UI：`historyBar` 改 title `时间轴 · 共 N 步`（`data-sb-history-title`；bar attrs：count=entries、steps=entries-1、blocks、current、expanded、hidden）；近期 3 块 + `更早 N 条 ▾`/`收起较早 ▴`（`data-sb-history-older`、`aria-expanded`）；块按钮 `data-sb-history-block`（firstIndex）、`data-sb-history-node`（target last entry index）、`data-sb-history-label`（聚合标签 `撤销 ×N` / `label ×N`）、`data-sb-history-kind`（start/edit/undo）、`data-sb-history-block-count`、`data-sb-history-current`；撤销块虚线边框；`title` 说明点击会消去后面记录；移除 future/dim。
  - 反馈：撤销 `已撤销：<op>（已记入时间轴；想消去记录可点时间轴节点）`；点块 `已回到：…（已消去后面 N 个历史节点，不记入历史）`；点当前块提示；`已回到「开始」…`。
  - `loadDraft`/`saveDraft` 调用签名更新；`BoardCard` `loadedDraftRef`、`historyExpanded` state。
- **测试**：`npm test` 10 文件全过；classic 单测：红格（合成死格/候选清空不误红/暗色/chaos/不写快照/c011a802）、history helpers（聚合/撤销×2/重放/45 步保留）、backtrack 死格跳过；`ui-check --classic` **67/67 + 26 图**（新 `classic-mefr-nocand-760.png`、`classic-mefr-history-blocks-760.png`；`classic-mefr-history-760.png`/`-420.png` 更新；builder/link/420/760 撤销断言更新）；默认 MaEw **6/60/6 + 3/3 + 3/3**；lint 0/0；self-test 18/18。
- **限制**：逐卡/session 时间轴；草稿 quota 失败仅内存；红格仅 classic；点旧块永久删后续记录（按用户语义）；无脑重做请用旧块（会截断）或重新操作。

#### 回退后旧草稿不复活（2026-12-22 傍晚补丁）

- 本地草稿格式升级到 `v:2`：`{v:2, base, editor, savedAt, history:{entries,current}}`；`loadDraft` **忽略 v1 草稿**（旧客户端遗留），避免刷新后被旧草稿覆盖。
- Sidebar 草稿 scope 改为 `sidebar:<current-card.updatedAt>`（`SidebarBoard` 保存 `load.updatedAt`）→ `apply`/`backtrack` 改写 current-card 后，旧 sidebar 草稿不再命中。
- `BoardCard` 仅在加载到草稿时 fetch `/sudoku-board/current-card`；若 `updatedAt > savedAt`（回退/apply 发生在草稿保存之后），丢弃草稿并回到基础卡，反馈「已加载服务器最新盘面（旧的本地草稿已过期，已丢弃）」；离线/失败保留草稿。快照/`backtrack` 后刷新不再被旧本地草稿复活。
- 测试：classic UI 67/67 + 26 图、默认 6/60/6 + 3/3 + 3/3（harness 每次 render 清 localStorage，无草稿 → 不打网络）；`npm test` 10 文件全过。

### 2026-12-22 夜追加：自动1 = 单候选格 + 区块唯一位置（hidden single，经典盘）

- `autoSinglePlan`：先 naked single（行优先）；没有时扫 classic 的 units（row 1..9 → col 1..9 → box 1..9，digit 1..9）：某 digit 在当前候选标记中只出现于单位内 **1 个空格**（且该位置不 stale）→ 填；每次 fill 自动清同行/列/宫候选并 cascade。stale 标记不计入位置；stale 单候选仍进 `skipped`。混沌盘 `units=[]`，只做单候选。`filled` 中隐藏单条目带 `{cell,digit,kind:'hidden',unit:'row 1'|'col 2'|'box 5'}`；naked 条目保持 `{cell,digit}`（旧测试不变）。
- `autoSingleMessage`：末尾在 hidden>0 时追加 `（含 N 个区块唯一位置：同一宫/行/列只剩 1 格可填）`；`skipped` 文案不变。开启/关闭/无可填反馈同步提到区块唯一位置；tooltip 更新。
- 当前 `63b8ea79` 盘面（30/81，候选 51 格/144 标记）经脚本核对：按标记 0 单候选、0 区块唯一；按合法候选也 0 隐藏单 → auto1 开启暂无可填（符合预期；不会误填）。
- 测试：`test/classic.test.mjs` 自动1 区块新增 row/col/box、混合、stale、chaos、message 用例；`ui-check` 新增 `classic 自动1 区块唯一位置`（合成盘 `candidates:{r1c1:[8,9],r1c2:[7,8],r1c3:[7,8],r5c5:[1,2],r5c8:[1,2],r8c5:[1,2],r8c8:[1,2]}` → 7 填入：行隐藏 r1c1=9、列隐藏 r1c2=7、宫隐藏 r5c5=1 + 4 单候选；feedback/label 含 3 个区块唯一位置；Z 记录撤销；无溢出）。classic **68/68 + 26 图**；默认 MaEw 6/60/6 + 3/3 + 3/3；npm test 10 文件；lint 0/0；self-test 18/18。
- 限制：隐藏单以候选标记为准（未标候选的格不会被发现；先“全标候选”）；仅经典 9×9；一次批量一个历史节点；撤销后一次性跳过不立即重填。

### 2026-12-22 深夜追加：自动1 并入触发任务（auto1 consequence merge）

- 需求：用户记录 `@Mefr#e98c890f:record` 后问「自动1 能不能算到前一个“填 r4c1=2”的任务里？」。
- `autoSingleSummary(filled)`：`自动1 N 格` / `自动1 N 格·含 K 个区块唯一位置`（K=hidden 数）；`autoSingleMergedLabel(label, filled)`：`<label>（自动1 N 格[·含 K 个区块唯一位置]）`，重复合并用正则替换旧后缀不叠加；空 fills 原样返回。两者进 `__test`。
- 自动1 effect：有 fills 时取 `h.entries[h.current]`；`canMerge = currentIsLast && cur.kind==='edit' && !/^自动1[：:]/.test(curLabel)`。可合并 → `cur.state=historyStateOf(plan.editor)`、`cur.label=autoSingleMergedLabel(curLabel, plan.filled)`、`editorRef/setEditor`、`setHistoryVersion++`、清 `resetArmed/linkFrom`、feedback `自动1：填入 …；已并入「<原 label>」任务（撤销一次整步回退）`；否则 `commitHistory(plan.editor, '自动1：填入 …')`（显式 N 开启 / 无前置编辑节点保留独立节点）。
- 效果：`填 r4c1=2` + 自动1 44 格（含 4 隐藏单）→ 单节点 `填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）`；撤销一次 → `撤销：填 r4c1=2（自动1 44 格·含 4 个区块唯一位置）`，回到填之前；不再出现 `自动1：填入…` 独立块；旧快照历史不改写。
- 测试：classic **69/69 + 26 图**（新 `classic 自动1 并入触发任务`：2×2 [1,2] 盘；N 开启无填 → 填 r1c1=1 触发 r1c2=2 → bar count 2/steps 1/labels `[开始, 填 r1c1=1（自动1 1 格）]`、feedback 已并入；Z 一次 → count 3/current 2、labels 加 `撤销：填 r1c1=1（自动1 1 格）`、8 候选恢复、undo 禁用）；单测 helpers + 合并节点撤销重放；默认 MaEw 6/60/6 + 3/3 + 3/3；npm test 10 文件；lint 0/0；self-test 18/18。
- 注意：用户 live e98c890f 的旧历史已有独立 `自动1` 节点，保持原样；刷新后当前盘面仍 e98c890f（current-card 已同步），时间轴从当前盘面重新开始，之后的操作按新规则合并。

### 2026-12-22 深夜追加 2：SidebarBoard 自动跟随 current-card（修「右边栏没对应更新」）

- 现象：fast-think 三数对 apply 写 current-card/live `79a6e52b`（r4c2 去 8）；打开着的右栏独立编辑器心跳把旧盘 `e98c890f` 写回 `/sidebar`（18:17:44、18:20:16），右栏整块（含双色/双值）停在旧盘。
- 实现：`client.js` 模块常量 `SIDEBAR_FOLLOW_POLL_MS = 1200`（加在 `SIDEBAR_ACTIVE_KEY` 后）；`SidebarBoard` 增加 `loadRef`，`load.status==='ready'` 时 `setInterval(check, 1200)` GET `/sudoku-board/current-card`；`nextUpdatedAt && nextUpdatedAt !== curUpdatedAt` → `setLoad({status:'ready', model: parseSpec(text), text, updatedAt:nextUpdatedAt})`；`BoardCard key = load.model.state.stateId + ':' + String(load.updatedAt || '')`；`draftScope='sidebar:'+updatedAt`（已有）。失败/离线 catch 后下 tick 重试；响应无 updatedAt（旧 host / harness 默认）不触发。
- 自己编辑（POST /sidebar）不改 current-card.updatedAt → 轮询不重载；仅服务器 apply/backtrack/POST current-card 才切盘（服务器权威）。采用后 BoardCard 重挂载 → `biLocalAuto` sync 白框、`resolveTwoColorLayers` 重算双色网。
- harness：`window.__sidebarState = {currentCard, gets, posts, mode, updatedAt:''}`；stub GET 返回 `updatedAt`；`__renderSidebar(card,{updatedAt})` 设置；既有测试无 updatedAt → ''，不触发。
- UI 新 check `classic sidebar 自动跟随 current-card`（760）：
  - `baseCard`: givens `{r9c9:9}`, candidates `{r1c1:[1,2],r1c2:[1,2],r3c3:[5,6],r3c4:[5,6]}`, candColors 全 white, twoNets `{'navy-yellow':'r1c1:1'}`, `updatedAt:'2026-12-22T10:00:00.000Z'`。初始：values 1（r9c9）、candidates 8、`text[data-sb-two-net]` 4（r1c1/r1c2）、`text[data-sb-bilocal]` 4（r3c3/r3c4；r1 被网覆盖）、red 0、overflow 0。
  - 自己编辑：clickCell r1c1 (root `[data-sb-sidebar="ready"]`) → `q` → `2` → 等 1600ms（>1200 poll）：r1c1=2、values 2、candidates 5、red 0、gets 增长、最后 live post values.r1c1===2（轮询不覆盖）。
  - 服务器更新：`__sidebarState.currentCard = newCard`（candidates r1c2:[1], r3c4:[5]；candColors 保留 r1c1:2/r3c3:6 white 由 sync 清理）, `updatedAt='2026-12-22T10:00:05.000Z'`；等 2200ms：r1c1 null、values 1、candidates 6、twoNet 3、bilocal 2（stale white r3c3:6 / r1c1:2 被 sync 去掉）、red 0、gets 增长；最后 live post：candidates.r1c2=[1], r3c4=[5]；candColors.r3c3={5:'white'}（无 6）、r1c1={1:'white'}（无 2）。
- 计数：classic **70/70 + 26 图**；默认 MaEw 6/60/6 + 3/3 + 3/3；npm test 10；lint 0/0；self-test 18/18。
- 双色未变核对（给用户解释）：旧 e98c vs 新 79a6e52b：`resolveTwoColorLayers` colors 71/71 相同、owner 48/48、diff 0；`biLocalKeys` 68→69（+r4c1:8，但蓝网覆盖 → 渲染为蓝/橙）；r4c2:8 不在强关系图（r4c2 四候选；8 非行/列/宫共轭）。所以新盘「双色格」按规则没有变化，不是没更新；右栏的「没变化」主要是整盘旧了。

### 2026-12-22 深夜追加 3：候选「全标」+ 多选持久化 state（非一次性）

- 用户：①「“候选”功能增加一个把候选数全填上的功能（排除同区域的已填元素）」②「多选应该是持久化的state，而不是一次性的」。
- **候选「全标」**：`client.js` `autoCandidatesEditor(editor)` 纯函数；候选页签 `candidate:fillAll`（文案 `全标`，位于 1–9 与 清空 之间，共 11 项）。遍历空格，排除同行/列（经典 + 3×3 宫；混沌 + 同色区组）已填数字，得到全部合法候选并**覆盖**该格候选；已填格无候选；死格记 `deadCells`。`pruneEditorAnnotations` 剪失效候选色/链；`双色` 网派生重算、`双值` 白框自动跟随；不改填数/给定。`BoardCard` `handleFillAllCandidates`：无变化反馈 `无需改动`；有变化 `commitHistory(..., '全标候选')` + 反馈 `已全标候选：N 格 / M 个候选（已排除同行/列/宫已填数字；覆盖原有候选）`；自动1 开启时并入同一节点；盘面填满时按钮禁用；不依赖选格。`renderEditorToolbar` 新 prop `onFillAllCandidates` 透传卡片/浮层/侧栏。`__test` 导出 `autoCandidatesEditor`。
- **多选持久化**：`normalizeSelectedCells` / `persistentSelectionState(cells, multi)`（多选开或 ≥2 格保存；普通单格瞬态）；草稿 v2 可选 `ui:{selection,multi}`（`loadDraft`/`saveDraft`；`BoardCard` 初始优先草稿 ui 否则 `base.selection/multi`；`selectedCellsRef`/`multiModeRef` 同步；草稿保存条件含 ui；`Escape`/清空后无编辑删草稿）；`makeSnapshot(..., ui)` 写 `snapshot.multi`/`snapshot.selection`，`snapshot/live/current-card` 携带，`stateId` 不含；`parseSpec` 解析 `selection`/`multi`（校验/排序；缺省且 ≥2 推断 true；显式 false 保留）；`snapshotToCard`/`buildLiveStateFromSnapshot` 透传；`applyAction` 用 `carrySelection`/`carryMulti` 把 base/tag/选区引用的选区与多选带进新 state/card/current/live；`sidebar` 点外/失焦改为 `keepEditorState()` 保留（与卡片一致）；`清除/0` 用 `clearSelection({keepMulti:true})`；`Escape` 仍退出多选。
- **测试**：`test/classic.test.mjs` 新 `全标候选` 与 `持久化多选` 单测块；`test/vibe.test.mjs` apply 后新卡/current/sidebar/live 携带 selection+multi；`ui-check/run.mjs --classic` 新 `classic 候选「全标」`（合成 `{r1c1:5,r2c2:3,r5c5:7}`：78 格/644 候选、局部排除、时间轴 `全标候选`、Z 恢复）与 `classic 多选持久化 state`（3 格+多选草稿、刷新 `keepStorage` 恢复、点外保持、记录 tag `[r1c2,r1c3,r1c4]` + 快照 selection/multi、Escape 清并删草稿、普通单格不持久化）；默认 MaEw 触摸多选点外改为保留 2 格+多选；侧栏 420/360 候选选项改 6 列×2 行；harness `__renderCard`/`__renderSidebar` 加 `{keepStorage:true}`。经典候选 11 项、默认/侧栏/浮层选项计数同步（测试里 candidate 10→11）。
- 计数：classic **73/73 + 26 图**（含 `classic Ctrl 多选纯选择 + 高亮切换取消多选框`）；默认 MaEw 6/60/6 + 3/3 + 3/3；`npm test` 10 文件；lint 0/0；self-test 18/18。GUIDE/README/SKILL 同步。

### 2026-12-22 深夜追加 4：Ctrl/Shift 纯选择 + 高亮切换取消多选框

- 用户规则：电脑端 Ctrl 不触发「多选」按钮 state 切换（关闭保持关闭）、不触发高亮数字切换；高亮数有任何切换（任何方式）→ 多选的框全部取消。
- `client.js`：`selectCell` 的 `pureModifier = ctrlKey || metaKey || shiftKey`；Ctrl/Cmd 分支与 Shift 分支均 `multi = wasMulti`（不再 `|| next.length>1`）；`pureModifier` 时提交选区前把 `autoHlSigRef` 设为新选区签名并跳过 `setHighlightDigit(clickedEntry.digit)`；普通点击仍按原逻辑。新增 `lastHighlightValueRef` + `useEffect([highlightDigit])`：值实际变化且 `multiModeRef.current || selectedCellsRef.current.length > 1` → `clearSelection({ keepMulti: true })`；覆盖 H/XY、无选格数字键、普通点已填格、填数、自动高亮、0/清除。多选按钮 state 不由修饰键/高亮切换改变；单格普通选区（多选关）高亮切换仍保留。
- `ui-check/run.mjs` 新 `classic Ctrl 多选纯选择 + 高亮切换取消多选框`（`MfRule` givens `{r1c1:5,r2c2:3,r5c5:7}`；Ctrl 点 2 已填+1 空 → 4 boxes、多选 off、高亮 0；H+4 → 0 boxes；多选 on+3 空格+普通点 r1c1=5 → 高亮 5、0 boxes、mode on；2 boxes+H+4 → 0 boxes、mode on、高亮 4；Ctrl 点 given r2c2=3 → 2 boxes、高亮仍 4、mode on；填 r2c1=9 → 高亮 9、0 boxes、mode on）；默认 `selInfo` 加 `multiPressed`，`checks.mjs` 断言 Ctrl/Shift 后按钮仍 false（长按 true；Escape false）。
- 计数：classic **73/73 + 26 图**；默认 6/60/6 + 3/3 + 3/3；npm 10；lint 0/0；self-test 18/18。GUIDE/READMEs/SKILL 同步。


## 2026-12-22 深夜追加 6：`重做` = 回到题目最初 + 快照不再顶替 current-card（auto-follow 修复）

- **重做**（原按钮文案「恢复原盘」改为「重做」）：两步确认（`重做` → `再点一次重做`，2.5s 超时；首击提示；二击反馈 `已重做：已恢复到题目最初盘面…`）。`puzzleInitial`：**经典盘只保留固定 `givens`**（底座若是带用户填数/候选/候选色/ALS 的快照卡，也被剥空；tag 变回纯给定 stateId）；非经典盘回到卡片初始题面。同时清空填数/候选/着色/边界/链/候选色/双色/ALS/时间轴（回 `开始`）/选区/多选/高亮/链接隐藏/双色隐藏/自动1/双值自动跟随/草稿，`已改` 消失、重做按钮禁用（`canReset = !atPuzzleInitial`，盘面不是题目最初时即使 `edited=false` 也启用）。经典快照底卡重做到题目最初后草稿保存该清空态（`!baseAtPuzzleInitial && atPuzzleInitial`），刷新不会回到快照底座；底座=题目最初时仍清草稿。之后新操作/撤销从 `开始`=题目最初起算。
- **current-card 优先级修复（`index.js` `loadCurrentCard`）**：存在 `current-card.json` 时 GET `/current-card` 永远返回该卡（source `state`）；`latest.json` 仅在没有 current-card 文件时作为回退转卡。`记录/分析/提示` 保存的 tag 快照不再顶替 current-card → 不会让右侧栏 auto-follow 误判 `updatedAt` 变化而重挂载/清空时间轴/把带进度的快照变成底座。`current-card` 只随 `apply`/`backtrack`/`POST /current-card` 更新。**（2026-12-23 下午更新：`记录/分析/提示` 三个 tag 按钮改为「存档 + 同步当前盘」，tag 点击 POST 显式写 current-card；本节「tag 快照不顶替 current-card」只对 GET fallback 与非 tag 写入继续生效。）**
- **测试**：`ui-check --classic` 新 `classic 重做 = 题目最初（快照底卡）` 1 项（`MfRestart` 底座 `@MfRestart#1e89f7dc` 5 值/3 候选/1 绿框 → 两次重做 → 3 给定/0 候选/0 色 `@MfRestart#3e69ce72`/edited false/按钮禁用；`keepStorage` 刷新保持题目最初；之后填数/撤销从题目最初起算），`classic 重做`（空底座）/`自动1`/`ALS tool tab` reset 断言更新；`test/host.test.mjs` 加「新 tag 快照不覆盖已有 current-card、`updatedAt` 不变」回归（historyLines 期望 3→4）；`test/run.mjs`、`ui-check/checks.mjs` 更新 `重做` 文案/武装文案/反馈断言。
- **计数（当时）**：classic **74/74 + 26 图**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；`npm test` 10 文件；lint 0/0；self-test 18/18。GUIDE/READMEs/SKILL 同步。


## 2026-12-22 深夜追加 7：链选项行加「撤销」第 6 项（数字键 6）

- 用户：「强弱链增加撤销键」。`client.js` 链选项变为 6 个：**强链(1) 弱链(2) 自动(3) 隐藏(4) 清除(5) 撤销(6)**；新增 `clearButton('撤销','link:undo', !linkCanUndo, …)`，`linkCanUndo = Boolean(linkFrom) || historyCanUndo(historyRef.current)`（旧 `linkHistoryRef/linkUndoCount/pushLinkHistory` 移除）；notes 加 `数字键 … 6 撤销`。
- `handleLinkUndo`（`onUndoLink`）：顶有效历史是 `链 …`/`清除全部链` → `handleUndo()`（追加 `撤销：链 …`/`撤销：清除全部链`，恢复链）；仅在选起点（顶非链编辑）→ 取消起点、不记历史；否则有历史 → 共享 `handleUndo()`；否则提示无可撤销。数字键 6 → `{type:'link-undo'}` → `handleLinkUndo`（`linkFrom || historyCanUndo` 时）；1–5、0/Backspace/Delete=清除 不变。
- 测试：`test/run.mjs`（选项 6、撤销标签/禁用/`onUndoLink`、空链/隐藏/仅起点）、`test/classic.test.mjs`（工具栏 6 选项、`toolNumericCommand` 1–6）、`ui-check/checks.mjs` 链选项数 6、`ui-check/run.mjs` 现有链/数字键断言更新（5 清除 → 6 撤销恢复 → Z 共享撤销等）+ 新 `classic 链撤销`（`MfLinkUndo`：起点取消不记节点；加 `r1c2:1 — r1c2:2` 强链 → 撤销 → `撤销：链 强 …`；数字键 6；清除 → 撤销恢复 1 链 + `撤销：清除全部链`；再撤销 → `撤销 ×2`）。GUIDE/READMEs/SKILL 同步。
- **计数**：classic **75/75 + 26 图**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；`npm test` 10 文件；lint 0/0；self-test 18/18。


## 2026-12-22 深夜追加 8：强弱链层移到数字下面（不遮候选数）

用户：「强弱链请放到候选数下面，不要遮住候选数」。

- `renderBoardSvg`：候选拆为 `candBoxLayer`（背景盒）与 `candGlyphLayer`（数字+命中层）；ALS 背景移到填数前（只画空格，视觉不变）。装配：底色/网格/框 → ALS 背景 → **候选背景盒** → **链线+端点** → 填数/假设徽章 → **候选数字+命中** → ALS 前景 → 空心起点环 → XY 环/选区。链线/端点在候选盒之上（白框/候选色盒不挡同格弧线），但在填数与候选数字之下（不盖任何数字）。`linkSource` 空心起点环留在候选层上方（半径 8.6，仅框住所选候选，不填充）。
- 测试：`test/classic.test.mjs` 顺序断言（link path + dots 都在首个 value/candidate 前、候选色盒在 link 前；source ring 在候选后）；`ui-check/run.mjs` `classic 链撤销` 探针 `linkBelowDigits` / `linkAboveBoxes` / `sourceAboveDigits`（`compareDocumentPosition`）。
- **计数**：classic 75/75 + 26 图；默认 6/60/6 + 3/3 + 3/3；npm 10 文件；lint 0/0；self-test 18/18。


## 2026-12-22 深夜追加 9：候选数假背景方框（链不碰数字）

用户：「候选数加一个假的背景方框，这样就不会被链挡住了」。

- 每个候选加不持久化遮罩 `path[data-sb-cand-mask]`：有真框（候选色/双值白框）→ 复制框填充、向内缩 1px 保留描边，`data-sb-cand-mask-kind="box"`；无色 → 约 16px（窄格 13）圆角方块填格底色 `cellFills`，`kind="cell"`；有高亮/XY 底色时再叠同形状 `theme.highlightFill` 遮罩 `data-sb-cand-mask-shade`。**不用 `<rect>`**（保持棋盘 `<rect>` 计数）。层序：真候选框 → 链线/端点 → 假框 → 填数/假设 → 候选数字+命中层 → ALS 前景 → source ring → XY/选区/外框。仅视图，不进 `candColors`/快照/stateId。

## 2026-12-22 深夜追加 10：链弧线绕开不相关候选数

用户：「链能用弧线绕开不相关的候选数吗？」

- `client.js` 链路径：`linkObstacles`（除两端点外所有候选格点，半径 = 板/假框半宽 + 3.2）；先判直线弦或原自动弧（同格/短链）是否碰障碍；碰则 `linkFindArc` 两侧搜索最小 D（4..130，控制点 `mid + n*side*2D`，二次弧 `Q`），用采样折线 + 点到线段距离校验全程在棋盘内（边距 3）且不碰任何障碍；优先更空的一侧；找不到则保留原路径（假框仍截断）。绕行加 `data-sb-link-avoid="true"`、`shape="arc"`；未受阻跨格链仍直线 `shape="line"`，同格/短链仍自动弧。
- 测试：`test/classic.test.mjs` `MfAvoid`（自动弱链被 r1c2 三候选挡住 → Q 弧 `M20.33 20.33Q82.33 66.33 144.33 20.33`，端点精确，采样距 r1c2 三候选 >9.8）；`ui-check/run.mjs` 新 `classic 链弧线绕开不相关候选数` + 截图 `classic-mefr-link-avoid-760.png`；`classic 链撤销` 加 `classic-mefr-link-masks-760.png`。
- **计数**：classic **76/76 + 28 screenshots**；默认 6/60/6 + 3/3 + 3/3；npm 10；lint 0/0；self-test 18/18。


## 2026-12-22 深夜追加 11：默认工具改为「高亮」

用户：「我决定，把默认工具改成“高亮”」。

- `client.js` 的 `DEFAULT_TOOL` 从 `'candidate'` 改为 `'highlight'`：新卡片 / 新右侧栏 / 重置/取消 ALS 构建器回到默认时均落在「高亮」页签；选项行为 `1–9 + XY + 清除`（11 项）。默认高亮保持原有语义：点已填格 = 点对应数字高亮；选空格 / 多选 / 框选 / 长按保持高亮（sticky）；`Escape` 只清选区/多选，保留高亮；`0`/清除 清高亮+选区。
- 候选仍是 `W`/候选页签：`1–9 + 全标 + 清空`，点击/键盘切换与自动清候选逻辑不变；填数仍是 `Q`/填数。数字键在「填数/候选」且未选格时仍触发对应数字高亮（同一共享状态）。
- 测试更新：`test/run.mjs` 断言 `DEFAULT_TOOL === 'highlight'`；`ui-check` 默认套件 `select`/`ready`/pinned/sidebar 断言默认高亮（`ready` 便签接受高亮工具说明或快捷键提示）；经典套件新增默认高亮断言，并在原本直接点候选按钮的流程里先按 `W` 切到候选（给定锁定、自动高亮、自动1、全标、ALS 取消、侧栏 live 同步等）；`sidebar 760` 允许默认高亮工具便签。全量 UI 断言与截图数不变（默认 **6/60/6 + 3/3 + 3/3**；经典 **76/76 + 28 图**）。
- 文档：`index.js` guide 的 default tool 描述同步改为高亮；本 README 顶部当前行为同步更新。


## 2026-12-23 上午：候选「只删」开关

用户：「候选数内加个开关，只删除数。我现在这种策略只需要删除候选数」（配合 全标候选 → 只删候选 的做题流程）。

- `client.js`：候选选项行新增第 12 个按钮 **`只删`**（`data-sb-option="candidate:deleteOnly"`，`data-sb-candidate-delete-only`，`aria-pressed`）；偏好持久化到 `localStorage['sudoku-board:candidate-delete-only:v1']`（默认关；`重做` 不重置，刷新/新卡保留）。
- 开启后行为：选格状态下 1–9 只从所选空格删除已有候选，**不新增**；格内无该候选 → 同引用 no-op（不记历史）；已填格（含给定）不转换、不清值；只选已填格时 1–9/清空禁用；`清空` 只清候选标记、不动填数；`全标` 仍可补全（策略需要）；未选格时 1–9 仍是高亮。关闭后恢复原 toggle（可加可删、已填格可转候选）。
- 历史标签：`只删` 走 `{type:'candidate', removeOnly:true}`；标签按**实际命中格数**记 `候选 −d rNcM` / `候选 −d 多格×N`（多选里有的格没有该候选时只算命中的）；`{type:'clearCandidates', candidatesOnly:true}` 标签同样按实际有候选的格数。一般模式标签/行为不变。
- 单元测试：`test/run.mjs` 新增 reducer（removeOnly 仅删已有/缺候选 no-op/已填格不动/清空只清候选）与 toolbar（12 选项、只删 pressed/attr、数字/清空 action 带 flag、已填格禁用、无选格仍高亮、关闭恢复原 action）；`test/classic.test.mjs`/`test/assume.test.mjs` 候选选项数 11→12 并加 `candidate:deleteOnly`。
- UI：`classic 候选「只删」开关`（`MfDel`：default off→on 持久化/反馈/note；缺候选 9 点击+键盘 no-op；删 2 → `候选 −2 r1c2`；多选 3 格删 4 → `候选 −4 多格×3`；取消一格后删 1 仅命中 r1c2 → `候选 −1 r1c2`；已填 r3c3=6 候选键/清空禁用、键 0 不清填数；无选格 5 高亮 r1c1；关闭后 +9 → `候选 +9 r1c2`）；截图 `classic-mefr-cand-deleteonly-760.png`；默认/侧栏/置顶/经典其它计数同步 12 选项。
- 文档：`index.js` guide、本 README、根 README、`ui-check/README.md` 同步。


## 2026-12-23 下午：记录 / 分析 / 提示 = 存档 + 同步当前盘（跨设备统一）

用户先问「为什么我手机上的 record 之后，电脑打开的题目是另一个状态，不是统一的吗？」，随后明确：「我希望 record 就是同步的意思」，最后补充：「哦，“记录”“分析”“提示”都应该有记录和同步的意思」。此前 `记录/分析/提示` 只存快照 + 插 tag，不写 `current-card`；跨设备时另一台设备的右侧栏仍跟旧的 `current-card`，于是看到「另一个状态」。

- **Host（`index.js` `/snapshot` POST）**：所有三个 tag 按钮的快照保存后，都用 `snapshotToCard(record)` + `writeCurrentStateMirror(record, card, body.sessionId, now)` 重写 `current-card.json` + `sidebar.json`/`sidebar-<session>.json` + `live.json`/`live-<session>.json`；响应新增 `synced: true`（失败时 `syncWarning`，快照仍保留）。GET `/current-card` 的 fallback 规则不变（存在 current-card 就返回它；无 current-card 才用最新快照转卡）——2026-12-22 的「tag 快照不顶替 current-card」现在只约束 GET fallback 与非 tag 写入；tag 点击 POST 是显式同步。
- **Client（`client.js`）**：
  - 三个 tag 按钮反馈都追加 ` · 已同步当前盘（其他设备侧栏会自动跟随）`；`handleTag` 在快照 payload 里带 `sessionId`（侧栏 / 会话 id），Host 用于按会话写镜像。
  - **侧栏 self-sync guard**：在侧栏里点 记录/分析/提示 会让 Host 改写 current-card（updatedAt 变化），轮询若直接采用会重挂 BoardCard、丢掉本地时间轴。`SidebarBoard` 新增 `followedAtRef` + `selfSyncRef` + `onTagSyncStart/Cancel`：侧栏 tag 点击开始时标记；轮询看到下一次 updatedAt 变化时若为 self-sync 则只推进 `followedAtRef` 不 remount（5s 安全超时；保存失败或 Host `synced:false` 则取消标记）。其他设备/聊天卡 tag 的更新没有 self 标记 → 正常自动跟随。
  - 时间轴仍不随 current-card 迁移：其他设备侧栏采用记录盘面后时间轴从「开始」起算；快照/latest 保留 history 标签，原设备草稿/时间轴仍在。
- **测试**：`test/host.test.mjs` 查三种 tag（analyze/hint/record）都写 current-card + sidebar + live、`synced:true`、updatedAt bump、`stateId` 一致、历史行数 6；`test/backtrack.test.mjs` 先断言 record 同步再清镜像，保持 dryRun/回溯断言；单测全过（`npm test` 10 文件）。`ui-check/harness-entry.js` 模拟 Host：任意 tag 快照返回 `{ok:true, synced:true}` 并 bump `__sidebarState.updatedAt`；`checks.mjs` 三个 tag 反馈都断言含 `已同步当前盘`；经典套件 `classic sidebar 记录 = 同步当前盘` 扩展为记录 + 新增 `classic sidebar 分析/提示 also 存档+同步当前盘`（self-sync guard：cur 时间轴/r1c2 保持、poll 后不重挂；外部 current-card 仍由 2b 覆盖自动跟随）。计数：classic **78/78 + 29 screenshots**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；lint 0/0；self-test 18/18。
- **文档**：`index.js` guide（输入协议 / current-card 优先级 / `:record`、`:analyze`、`:hint` 三条）、根 README、ui-check README、SKILL 同步。


## 2026-12-23 晚：时间轴回看保留灰色 future + 链「分组」状态按钮（Grouped X-Chain / 超X链）

### 1) 时间轴回看：后面的步骤先变灰，不删除（用户）

用户：「我时间轴点回前面的步骤，后面的步骤先变灰可不可以，不要直接删掉这些操作。」

- **语义（新）**：点时间轴旧块 = **非破坏性回看**：盘面恢复到该块状态，后面所有 entry 留在时间轴里，渲染为**灰色 future 块**（`data-sb-history-future="true"`、`opacity:.42` + `grayscale(1)`、`cursor:pointer`、虚线边框；tooltip 提示「后续步骤（灰色）：…；点此前进并恢复该步骤」）。
  - **点灰色 future 块 = 前进**：恢复到该步；它之后的 entry 仍保持灰色；current 之后的 entry 数记录在 bar 的 `data-sb-history-future-count`；反馈 `已前进到：…（恢复保留的后续步骤，后面还有 N 步灰色）`。
  - **新操作（编辑或记录式撤销）才会截断未来分支**：`commitHistory` / `handleUndo` 从 `current` 之后丢弃 future 再追加；反馈会注明「已丢弃后面的 N 个后续节点」（撤销）；这正是「先变灰、继续编辑才丢弃」。
  - **点旧块回看**：反馈 `已回到：…（后面 N 个历史节点保留为灰色，可点灰色节点前进；新操作会丢弃后面的节点）`；`开始` 同理保留全部后续（`已回到「开始」（后面 N 个历史节点保留为灰色…）`）。
  - **撤销栈只看 active path**：`historyEffectiveStack` 只重放 `entries[0..current]`；`historyCanUndo`/`historyUndoTarget` 忽略 future（所以在 `开始` 且后面有灰色步骤时，撤销按钮仍禁用）；`historyFutureCount` 导出。连续撤销仍聚合 `撤销 ×N`（future 里也照常聚合）。
  - **快照 history 只带 active path**：`historySummary` 只输出 `entries.slice(0, current+1)` 的 labels + current；灰色 future 标签只保留在编辑器/草稿时间轴里（草稿 v2 仍保存完整 entries/current，刷新后 future 保留且默认展开）。
  - **展开状态**：点块不再 `setHistoryExpanded(false)`（保持展开，避免点了旧块后它被折回「更早」里）；首次加载草稿若 current 不在末尾则默认展开。
  - 计算：`historyBlocks` 仍按完整 entries 聚合；`isFuture = block.firstIndex > current`；灰色块保持可点（`aria-current` 仅当前块）。
- **测试**：`test/classic.test.mjs` 新增 future 单测（`historyFutureCount`、active stack 忽略 future（含 future undo 节点）、`historyUndoTarget`、`historySummary` 截断、`current=0` 撤销禁用、重放到 undo 节点）；`ui-check/run.mjs --classic` 重写 760 统一历史检查：8 步后点 node3 → **count 10 不降、current 3、6 个灰色 future 块**（样式 opacity≤.45+grayscale+pointer、`futureLabels` 完整）；点灰色 node6 前进（future 3）；在 node6 填 r1c2=6 → future 截断为 8 条；Z×2 → `撤销 ×2`（count 10/blocks 9）；点 `开始` → 10 条/current 0/9 个灰色 future（8 个块）+ 初始盘面 + 撤销禁用；再填 r4c8=8 → 2 条/future 0；ALS 构建器测试点旧「构建」块改为保留 5 条/current 1（灰色未来），之后清除再截断；新截图 `classic-mefr-history-future-760.png`（旧 `history-760/blocks-760/420` 重拍）。

### 2) 链工具「分组」状态按钮：Grouped X-Chain / 超X链（用户）

用户（Nx30 完成后）：「其中 grouped 的 X 链在现有工具下无法完成标注，你想想怎么增加功能」→「应该加一个 grouped 的状态按钮就好了吧，然后 UI 设计一下。」

- **按钮**：链选项行新增第 7 项 **`分组`**（`data-sb-option="link:grouped"`、`aria-pressed`、`data-sb-link-grouped`、`data-sb-group-draft-count`；数字键 **7**；`toolNumericCommand('link','7')={type:'link-grouped'}`；1–6 语义不变）。未分组时 label `分组`；分组草稿 n>0 时 label `分组 N`。
- **交互**（一个状态按钮 + 现有候选点击）：
  1. 按 `分组`（或 7）→ 进入分组构建状态（`aria-pressed=true`）；反馈说明。
  2. 点候选 glyph：同数字候选加入/移出**分组草稿**（另一数字被拒绝并提示；点回成员移出；草稿空时继续点开始新组）。草稿实时预览：**虚线青框**（`stroke-dasharray:5 4`）围住成员候选、每个成员候选一圈青色 member ring、右上角 `组N` 徽标（1 个成员也预览 `组1`）；`linkSource` 若已有起点则不丢。
  3. 再按 `分组`：
     - 草稿 ≥2 且**无起点** → 提交为**分组起点**（青色实线框 + accent 外框；`data-sb-link-source="group:<id>"`、`data-sb-link-source-group="true"`；反馈 `分组起点 组3@…`）。
     - 草稿 ≥2 且**有起点** → 用当前 `强链/弱链/自动` 建一条 `起点 → 组` 的链（组↔组 / 单↔组 / 组↔单），起点前移到该组；标签/时间轴 `链 强 组3@r1c4+r1c5 — r3c5:3`；关系无效则**保留草稿**并说明原因；重复对拒绝；`addEditorLink` 报错不改盘。
     - 草稿 0/1 → 退出分组并清空草稿。
  - `Escape` / `清除` / `隐藏` / 链撤销 / 切换工具 / 撤销回退 / 重做 都清分组状态；`分组` ON 时点应用「撤销」先取消分组草稿/退出（不记历史）；`linkCanUndo` 含分组状态。
  - 点候选时若已隐藏链会自动显示（沿用）。
- **数据模型**：endpoint 从 `{cell,digit}` 扩展为 `{cell,digit}`（单）或 `{cells:[...],digit}`（分组，2+ 同数字、行优先排序）。`links: [{from,to,kind}]`；`normalizeEditorLinks`/`cloneLinks`/`pruneEditorAnnotations`/`annotationsSignature`/render/parseSpec 全支持；snapshot/current-card/live/草稿原样保存；不改 `stateId`、不改候选/填数；`apply` 的 `link` op 与 `lib/vibe-ops.mjs`（`linkEndInfo/canLink/linkKindOf/diffWork/pruneWorkAnnotations`）接受 `{cells,digit}` 端点并做同样的分组强/弱校验。**剪枝**：分组 link 任一成员候选被删/填 → 整条 link 删除（不缩组）。
- **关系定义**（`linkRelation`；单↔单原逻辑保持不变）：
  - 两端都含分组时：必须同数字；两端 cells 互不重叠；每个 cell 都要在空格且含该候选。
  - **弱链**：一端每个候选都与另一端每个候选「同行/列/宫（混沌：同行/列/同色区）」互见（all pairs peer）。
  - **强链**：两端候选并集恰好等于某个行/列/宫（混沌：行/列/同色区组）里该数字的**全部**候选（无多余、无遗漏；两端正好把该单元的数量分完）。因此 `组3@r1c4+r1c5` 与 `r1c2:3`（行1）或 `r3c5:3`（宫2）为强链；`组` 与 `r4c4:3` 既不弱（r1c5 看不见 r4c4）也不强 → 报错并解释；`自动` 优先强，显式 `强链` 在弱-only 分组上被拒（错误含「分组强链要求」），`弱链` 在强链上允许。
  - 强链 ⇒ 弱链（同一单元内所有格互为 peer）。
- **视觉（UI 设计）**：
  - **分组底框**：在链层（候选底盒之上、数字之下）用青色 `#0f766e`（暗 `#5eead4`）圆角框围住成员候选 plate 的 bbox + 极淡填充；draft 虚线；link/source 实线；`path[data-sb-link-group][data-sb-link-group-candidates][data-sb-link-group-role][data-sb-link-group-count][data-sb-link-group-draft]`。
  - **成员环 + 组N 徽标**：候选层之上（`pointer-events:none`，不挡候选点击）每个成员候选一圈青环 `circle[data-sb-link-group-member][data-sb-link-group-id][data-sb-link-group-role]`；组 bbox 右上角 `组N` 青色胶囊徽标（`path[data-sb-link-group-badge]` + `text[data-sb-link-group-badge-text]`，亮底白字/暗底深字）。成员分散时环仍标出准确成员。
  - **分组起点**：源分组额外套 accent 圆角框（`data-sb-link-source="group:<id>"`、`data-sb-link-source-group="true"`）；单起点仍是原空心圆环。
  - **链线**：仍为强=实线蓝 / 弱=虚线橙（沿用），端点改为接到**分组质心**（成员候选点平均；`data-sb-link-from/to` 用 `r1c4+r1c5:3` 形式，`data-sb-link-from-group/to-group="true"`、`-from/to-candidates` 列出成员）；路由避开非端点候选（端点成员全排除）；分组链走直线或避障弧。
  - **时间轴**：分组 label 用 `组3@r1c4+r1c5`（如 `链 强 组3@r1c4+r1c5 — r3c5:3`，长 label 在时间轴内省略号 + title 全文）。
  - 实拍：`artifacts/ui-card/classic-mefr-links-grouped-760.png`（3 条链：组↔组强、组→单弱、单→组强；3 个分组框/6 环/3 个 `组2` 徽标；源分组一框）；`classic-mefr-history-future-760.png`（灰色 future 时间轴）。
- **测试**：`test/classic.test.mjs` grouped 单测块（行/宫/组↔组强、弱-only、不同数字/重叠/无关系/显式强拒绝、`addEditorLink`、clone/normalize、整组剪枝、渲染 attrs 顺序/分组帧/环/徽标/source/draft、stateId 不变、snapshot/parse 往返）；`test/vibe.test.mjs` Host grouped apply（组↔组强、弱-only auto、显式强拒绝、不同数字拒绝、删成员整链剪枝、stateId 不变、live 镜像）；`ui-check/run.mjs --classic` 新 `classic 链分组端点` 项（7 选项、按 7 开/关、2 成员草稿→提交源、组↔组强、组→单弱、单→组强（先画无效组验证保留草稿+解释，再改成员）、3 links/3 frames/6 rings/3 徽标、时间轴 grouped labels、Escape 取消草稿不动链、无溢出）；默认 MaEw 链选项数 6→7；`ui-check/README.md` 同步。
- **文档**：`index.js` GUIDE（链段 + 时间轴段 + apply link op）已同步。
- **计数**：`npm test` 10 文件全过；`ui-check --classic` **79/79 + 31 截图**；默认 MaEw **6/60/6 + 3/3 + 3/3**；self-test 18/18；lint 0/0。

### 2026-12-24 凌晨：性能 P0–P1（issue #1 / #2–#5）

针对右侧栏/交互卡顿的一次有边界重构（不推倒重写；编辑规则/标注模型/stateId/snapshot schema/DOM 契约/31 张截图全部不变）：**P0 固化基准与预算 → P1.1 `autoSinglePlan` → P1.3 盘面渲染拆分 → P1.2 草稿与侧栏同步门控**。

- **P0 基准与预算（#2）**：新增 `ui-check/perf.mjs`（`npm run perf`；`--client/--json/--out/--samples/--no-enforce/--only/--keep`）+ `docs/perf-baseline.md`（77 条预算与 P0 基线实测）。指标：autoSinglePlan（0 填充 / Nx23/24/25/32 全标级联）、盘面元素（404/580/805/979）、交互耗时（18 & 500 步历史：tick/netTick/React 提交/DOM mutation/静态层重建计数；点击已填/空格/候选开关/填数/全标/撤销）、草稿（18/24/500 步 KB/stringify/setItem）、侧栏（可见 vs 隐藏 8s GET/POST/心跳/longtask + 纯选区/编辑）、重建静态层计数。**P0 基线 25/77 超预算；P1 后 77/77 通过**（`node ui-check/perf.mjs` exit 0）。
- **P1.1 autoSinglePlan（#3）**：位掩码 + 预计算 peers/单元（`AUTO_*` 常量）、隐藏单候选计数、逐次填数增量更新行/列/宫 bitset；裸单优先（行优先）→ classic 隐藏单（行→列→宫，1–9）→ 级联；stale 冲突跳过且不计入隐藏单位置；chaos 只裸单。auto1 effect 增加 plan 缓存（同 editor 稳定引用/ toggle-on 已 plan 不重算；关闭时零计算）。oracle 对拍（旧实现）：33/33 真实题、27/27 幂等、3000 classic + 1000 chaos fuzz 0 mismatch；Nx25 18/12、Nx24 11/9、Nx32 20/13、Nx23 3/3 与末尾级联全部一致。**9.7–11.8ms → 0.10–1.22ms；0 填充 1.17 → 0.10ms**（目标 ≤1 / ≤3ms）。
- **P1.3 盘面渲染拆分（#5）**：不拆 DOM/组件树，`renderBoardSvg(model, {cache})` 按 section 缓存 React 元素数组（依赖不变返回同一 element 引用 → React bailout；无 cache 时输出与旧版一致）；静态底盘/候选底盒/链层/候选 glyph+假遮罩+hit（按 cell，保持 glyph→hit 交错顺序）/落子/ALS/环/矛盾/clue/选区分层缓存；BoardCard 派生量（双色网/候选色计数/可见链/选区/双值/时间轴 blocks/canUndo/futureCount/annotationsSig/toolbar props/ALS 构建器）useMemo；新增 memo 视图 `EditorToolbarView`（稳定 actions + shallow memo）/`MetaRowView`/`AlsLegendView`/`HistoryBarView`；候选 hit 调度稳定。`rebuild-probe`：50/50 归一化 DOM 快照逐属性一致；element-factory 调用选中 522→69、点已填+高亮 568.5→263、切高亮 508→258、切工具（候选色）665→67、链→高亮 557→68、链分组 605→57、候选色笔刷 608→51、Ctrl 多选 571→71；静态层 mutation 仍 0（选中 2 / 高亮 90 / 切命中层 ±110）；`tick` 18 步 6.1–6.6→0.6–4.9ms、500 步 10.5–17.8→1.0–5.7ms（`netTick` 均为 0.5–5.7ms，≤5/≤10 目标）。
- **P1.2 草稿与侧栏同步（#4）**：
  - 草稿 **v3 delta-chain**（首条全量 state + 后续字段级 diff；`draftDeltaCache` 复用）：18/24/500 步 **8.5 / 10.0 / 131.1 KB**（v2 39.1/51.4/1030.3 KB），stringify 0.1/0.1/0.4–0.5ms；500 步全部解码往返一致；v2 兼容/v1 拒绝/坏链只丢时间轴。
  - 选区/多选拆到小 key `sudoku-board:edit-ui:v1:*`（{selection,multi}，<1KB；普通单选不落盘）；主草稿 360ms 防抖 + pagehide/visibilitychange/unmount flush；纯选区点击 **0 次整盘草稿写、0 次整盘 POST**（普通单选不写；2+ 格/多选 on 仅写 1 次 <1KB 小 key）；配额三级降级（全量 → 最近 80 步 → editor-only；仍失败静默）且刷新仍恢复当前盘面；加载时清理旧 base/scope 草稿 key（保留当前 + 最近 4 个）；`重做` 语义不变。
  - 可见性门控：`sidebarPaneVisible`（document.hidden/visibilityState + 面板几何/样式/祖先）+ `boardLiveVisible`；不可见时轮询/心跳/liveSync 全停（隐藏 8s：**GET 0 / POST 0 / 心跳 0**）；恢复可见立即对齐（GET + current-card 变化才 adopt）；心跳 10s（状态未变不写/不发）、标记 TTL 15s；可见空闲 8s：GET 7 / POST 0 / 心跳 0；`/sidebar`、`/live` 推送 200/260ms 防抖 + 10s 心跳 + 签名跳过 + 失败清签名重试；编辑 1 次 POST + 1 次草稿。Host `saveSidebarState` 相同内容重复 POST 跳过写两份文件；cleanup 仍 60s 节流并延后到响应之后。
  - **测试**：`test/classic.test.mjs` 新增草稿 v3 单测块（roundtrip/undo 栈、500 步 ≤300KB、fill-heavy、v2 兼容、坏链、UI key 分离、配额 3 级降级、prune/load-time prune）；`ui-check --classic` 新增 `classic P1.2 草稿 v3 + 选区小 key + 刷新恢复 + 配额降级` 与 `classic P1.2 侧栏同步门控` 两项；harness 新增 `window.__setSidebarHidden`；非 keepStorage 渲染先卸载旧卡再清存储。
- **计数**：`npm test` 10 文件全过；`ui-check --classic` **81/81 + 31 截图**；默认 MaEw **6/60/6 + 3/3 pin + 3/3 sidebar**；self-test 18/18；lint 0/0；`node ui-check/perf.mjs` **77/77、exit 0**（P0 基线 25 项超预算）。文档：`ui-check/README.md`、`docs/perf-baseline.md`、本 README、根 README 同步；无新依赖；不改 `stateId`/snapshot schema/GUIDE。

### 2026-12-24 凌晨（二）：P2 + P3（issue #7/#8）— 多卡监听/主题单例、client 模块化、Host 原子/去重写与条件 GET

P0–P1 之后的收尾两阶段；编辑规则/标注/stateId/schema/视觉与 31 张截图零变化。

- **P2（#7）多卡/长会话结构开销**：
  - **主题单例**：`themeStore` 共享 1 个 `MutationObserver`（body+html）+ 1 个 `matchMedia`（无订阅时断开）；`THEME_CSS + PIN_BUTTON_CSS` 单例注入 `<head>` 的 `<style id="sudoku-board-theme-css" data-sb-theme-css data-sb-pin-style>`（不再每卡/每 portal 一个 `<style>`）。
  - **监听按需**：`useIsLatestCard` 共享 registry（1 对 `cards-changed`/`sidebar-open-changed` 监听 + 最新卡变更广播），只有最新卡挂 pin 的 `scroll`/`resize`/`orientationchange`、rAF、置顶时的 `wheel`/pinch（`pointerdown/move/up/cancel`）；`keydown` 只在 `showToolbar`/pin editing/link 草稿/ALS builder 时挂；`document pointerdown` 只在有焦点/悬停/选区/多选/置顶编辑/armed reset/pin/ALS 状态时挂；草稿 flush 共享 1 组 `pagehide`/`beforeunload`/`visibilitychange`。
  - **单一 live 推送管道**：`useLivePush` 统一 `/live`（仅最新卡，隐藏/侧栏编辑暂停）与 `/sidebar`（仅面板可见）：防抖 200/260ms + 10s 心跳 + 签名跳过 + 失败重试 + 可见性/信号门控；非最新卡 0 interval。
  - **状态/组件边界**：draft/live 同步抽入 `src/80-draft.js`、`src/82-sync.js`；`HistoryBarView` 复用 `historyDerived.blocks/futureCount`；根部 focus/hover 回调稳定化。
  - **8 卡实测（baseline → after）**：`<style>` 8→**1**；theme `MutationObserver` 8→**1**；active `setInterval` 8→**1**；window listeners：scroll 8→1、resize 8→1、orientationchange 8→1、wheel 8→0、pointerdown 8→0、keydown 8→0、cards-changed 16→2、sidebar-open-changed 8→1、pagehide/beforeunload 8/8→1/1；document pointerdown 8→0、visibilitychange 16→2；空闲 20 keydown + 20 pointerdown 调用 **160+320 → 0+0**；聚焦非最新卡 10+10 事件只调 10+10；非最新卡 pin 监听 77→**0**；卸载后 listeners/intervals/observers **0**；4 卡 dark 切换由单 observer 完成。`rebuild`/`sync` probe 与 51/51 张截图逐字节一致（确定性基线：截图前鼠标归位；旧基线里 2 张 ALS/nocand 静息截图带偶发 hover 工具栏已消除并随本 PR 更新）。
- **P3（#8）client 模块化 + Host 同步/清理**：
  - **`src/` 模块化**：`client.js` 由 `scripts/build-client.mjs` 从 16 个有序 fragment 生成（`00-preamble`/`10-theme`/`20-parse`/`30-annotations`/`40-auto-single`/`45-history`/`50-links`/`60-editor-model`/`70-render-board`/`75-render-ui`/`80-draft`/`82-sync`/`85-card-parts`/`87-board-card`/`90-sidebar`/`95-apply`/`99-exports`，共享同一 module-factory closure，零依赖；保持 DSH 单文件 `client.js` 契约）；`npm run build:client`、`--check`、`test/build.test.mjs`（确定性/顺序/逐字/无 import-export/`node --check`/脚本接线）。
  - **Host 写入层**：`writeStateText/Json/Files` 原子写（`${file}.tmp-${pid}-${seq}` + rename）+ 内容去重（逐字节比较磁盘目标；跨重启生效）+ 同请求批量写；`saveSidebarState`/`saveLiveState` 共用 `persistLiveState` 单通道（per-session + global 镜像；fresh-instance 相同 POST **2→0** 重写）。
  - **条件 GET**：`ETag` + `Last-Modified`；`If-None-Match`/`If-Modified-Since` → **304 空 body**（完整 200 1,619B → 0B）；`?since` → **67B** tiny `{ok:true,unchanged:true,updatedAt}`（无 card/state）；旧校验 → 200 新卡；`GET /current-card`/`GET /live` 字段保持 + 新增只读 `GET /sidebar?sessionId=`（`ok/source:'sidebar'/sessionId/at/ageMs/state`，fallback global）。客户端轮询带 `If-None-Match`，304/unchanged 不解析不 adopt；auto-follow/self-sync 不变。
  - **cleanup 空闲化**：自动清理合并为单个 unref idle timer（`HOST_IDLE_CLEANUP_MS=1500`，不在请求路径执行；force/keepStateIds 合并；60s 非 force 节流保留）；`flushScheduledCleanup()` + `hostRuntimeStats()/resetHostRuntimeStats()`；`cleanup` action 非 dryRun 先 flush；插件加载/`scripts/cleanup.mjs` 仍立即。Seed 50 快照/150 历史 → POST 后仍 51/151（请求路径 0 清理）→ flush 后 40/118。
  - **测试**：`test/host-sync.test.mjs`（条件 GET/304/tiny/旧校验、同进程+fresh 子进程相同 POST 0 写、原子写/无 tmp/JSON 全解析、idle cleanup 延迟/flush/action/节流、`GET /sidebar`/`/live`）；`test/build.test.mjs`；`--classic` 新增 `classic P2 多卡监听/主题单例/键盘与置顶门控` + P3 304 断言 → **82/82 + 31 截图**；默认 **6/60/6 + 3/3 + 3/3**；`npm test` **12 文件**；self-test 18/18；lint 0/0；perf **114 条预算**（77 + P2 24 + P3 13）：p23 基线（P1 合入态）新增 37 条中 25 条超 → 最终 **114/114**。
- 文档：`ui-check/README.md`（P2/P3 基准/落地两节）、`docs/perf-p2-p3.md`、`docs/perf-baseline.md` 指针、本 README、根 README、GUIDE（条件 GET/空闲 cleanup 一句）。
