# sudoku-board

在聊天里把带标注的数独盘面渲染成一张**原生、可编辑的卡片**：消息正文只是一个 `sudoku-board` Markdown 围栏和一小段 JSON，Client 端把它画成主题自适应（浅/深色）的 SVG 盘面。卡片**静息时保持极简**（标题/副标题 + 一行元信息 + 盘面，无工具栏、无图例）；**focus / hover / 点盘面**时才在盘面下方弹出编辑工具条。工具条固定两行：**上排是选项键（数字 1–9 / 上下左右方向 / 颜色九色），下排才是功能键（填数·候选·颜色·边界 + 选中信息 + 恢复原盘）**；**默认选中「候选」**，点空格后直接按上排 1–9 开关候选。支持：

1. **填数**（1–9 / 清除）；
2. **候选**（**默认工具**；1–9 开关 / 清空）；
3. **格子颜色**（**始终 9 色**：blue/magenta/green/orange/yellow/red/purple/grey/lime，另加无色；复用卡片 palette/fills 的标签）；
4. **画边界**（选中格后按 上/右/下/左 切换与邻格之间的边界）。

**两类盘面**：
- **混沌构造**（`MaEw`，默认）：未知不规则区域 + 40 个外围和值；需要 9 色填充 + 规范区域边界；工具条 填数/候选/颜色/边界。
- **经典数独**（`variant:"classic"`，`Mefr`）：固定 3×3 宫（自动画粗线）、`givens` 锁定给定（深色加粗、只读）、无外围提示时紧凑方形；工具条为 **填数/候选/着色/高亮/链/候选色** 六页签（无边界；`R` 忽略，`E` 是着色）；用户填数为蓝色、给定为深色；见「经典数独适配」一节。

**最新一张盘面卡还会自动「置顶」**：当它随聊天上滑、盘面被聊天区顶端**遮住约 80%**（只剩底部约 20% 可见）时，才以可编辑浮层固定在聊天区顶部，避免刚滑一点就弹浮层遮住聊天；遮住 60%–80% 为滞回区间不闪烁，滚回直到遮住降到 60% 以下（约 40% 可见）才取消置顶（不遮住下方提示，手机上可同时看提示和盘面）；旧卡片不置顶。**右侧栏「数独」打开并可见时，聊天浮层默认关闭**（同一功能的两个入口互斥；侧栏关闭后恢复置顶）。浮层右上角的收起按钮/收起后的悬浮按钮**与手机端 DSH 侧边栏开关（`@linxin666/dsh-remote-web-ui` 的 whale 按钮）完全同款**：34×34、10px 圆角、平台底色、1px 边框、`0 1px 6px rgba(0,0,0,.25)` 阴影、active 透明度 .72、20px 实心 `currentColor` 数独块图标；**按钮放在浮层精确的右上角，收起/展开是同一位置的同一枚按钮（不跳）**，点它收起/展开，**按住按钮本身也能拖动浮层**；按钮与展开盘面都可拖到整个界面任意位置（含 topbar 上方；`position: fixed` + `document.body` portal，`z-index: 2147483000` 高于 topbar/鲸鱼按钮/弹窗/toast），位置写入 `localStorage`。**点在浮层里直接编辑**：点格子选中 → 浮层下方弹出同一套工具条（选项在上、默认候选、九色、边界、恢复原盘），改动实时更新卡片 tag/`已改`；电脑端 `Q/W/E/R` 切换 `填数/候选/颜色/边界`（等同点击四个页签，页签 title/`aria-keyshortcuts` 标出快捷键；侧栏工具条常驻所以未选格也能切），数字键 `1–9` 等价于点击当前工具对应数字（候选切换/填数），`Backspace/Delete/0` 等价于可用的清除按钮（候选模式下对已有数字的格按退格/0 也会删除该数字，按数字键则把数字转成候选）；浮层底部直接放 `记录 / 分析 / 提示` 三个按钮（**没有二级菜单**），可存快照并插入 tag。**浮层支持放大缩小**：`− / +` 按钮、鼠标滚轮/触控板（Ctrl+滚轮缩放）、触摸双指捏合；放大缩小以右上角按钮为锚点；电脑端默认盘面更大（520–640px，随视口自适应）。滚回原卡片自动取消置顶，再滑过时按记住的位置重新置顶。
编辑后，元信息行不显示状态摘要（该行已取消）；8 位指纹 tag 实时更新；点 **记录 / 分析 / 提示** 三个按钮之一，会把**改后的盘面**作为快照 POST 到 Host（`~/.dsh/state/sudoku-board/`）并往输入框插入三类 tag 之一：

```
@MaEw#c4447320:record    # 历史信息记录（只归档）
@MaEw#c4447320:analyze   # 盘面分析（检查是否有不符合逻辑的推导）
@MaEw#c4447320:hint      # 给提示（按当前盘面推下一步）
```

agent 用 `sudoku_board` 工具（或直接读 `~/.dsh/state/sudoku-board/snapshots/<stateId>.json`）取回**改后**的 marks。

**DSH 右侧栏「数独」也已改成同款交互编辑器**（不再加载官网镜像/iframe）：右侧栏与聊天卡片共用同一个 `BoardCard` 组件（候选默认、选项在上、9 色、三类 tag），只是以 `pinEnabled:false` 渲染、没有置顶，初始盘面从 Host 的当前卡片（`GET /sudoku-board/current-card`）读取；编辑自动实时 POST 到 `/sudoku-board/sidebar`（`~/.dsh/state/sudoku-board/sidebar.json` / `sidebar-<sessionId>.json`），agent 在没有卡片 tag 时用 `sudoku_board({"action":"sidebar"})` 读取当前盘面。旧的 `sudoku-live` 官网镜像插件已停用（`include:sudoku-live: false`），`sudoku_live` 工具不再加载。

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
- **铺满 + 自适应 + 工具按钮常驻**：侧栏卡片横向/纵向都铺满右边栏（无 600px 上限），棋盘用 `preserveAspectRatio="xMidYMid meet"` 填充「宽度或剩余高度」中先到极限的那一边（高侧栏竖向铺满、窄侧栏横向铺满），另一个方向自动缩小、不超出侧栏/屏幕；侧栏不出现纵向/横向滚动。**工具条在右侧栏常驻**（不需要 focus/hover，和聊天卡片的极简静息逻辑不同）；工具条固定为 4 行（选项/提示行、页签行、选中信息+恢复行、说明行）并固定行高，**切换工具或有无选格都不会改变工具条高度，因此不会改变盘面尺寸**；侧栏较宽或桌面端按钮更大（选项/色块 36px 高、页签 32px、恢复 32px；窄侧栏紧凑为 28/26/26）。测试在 760/420/360 宽度下逐项断言：选择前后、digit/color/border/candidate 四工具切换时工具条高度与棋盘绘制尺寸不变；760px 时按钮为大号、420/360px 为紧凑号。**点外部行为不变**：侧栏点外部仍清选区（工具条常驻）；聊天卡片/置顶浮层在 多选/高亮 激活时不清，见「高亮/多选抗失焦」。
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

用户先后要求：双值格白框 →「我说错了，应该是候选数着色…应该属于着色的逻辑」→「候选数强关系双色着色。候选数着色，应该是一个带背景颜色的小方框」→「双色强关系网…需要指定起始格子，以及用哪两种颜色」→「有其它颜色的格子，双值格就不要再覆盖了」→「右边栏插件，卡片边距再小一点…手机上能看得轻松一点」。终态：

- **候选数着色 = 带背景色的小方框**：`候选色`（K）的 9 色 + `white` 全部画在候选数字后的圆角小方框上（`rect[data-sb-cand-box]` + `data-sb-cand-box-color`；字仍 `data-sb-cand-color`）。浅色主题填充 `SOFT`（blue `#86c2f6` / orange `#f7b96b` / …）+ 深色字 `#16202c` + 800；深色主题填充 `SOFT_DARK` + 浅色字 `#f8fafc`；白框恒 `#ffffff` + 深色字。高亮压在带框候选上：字保可读色 + 框描边 accent（`#0b4fbd` / 深 `#93c5fd`，1.8px）；白框+高亮字 accent。候选色仍是 `candColors` 注解（快照/current-card/live、剪枝、不改 stateId）；`清除` 清全部（含 white/蓝/橙/绿…）。
- **候选色 `K` 选项 = 9 色块 + `双值` + `双色` + `清除` = 12 个**（A/B 两色小色块**不是** option，放在信息行/页签行 `[data-sb-two-slot]`，所以 K 仍 12 项、手机 6×2 选项格与固定工具条高度不变）。
- **`双值`（`candcolor:bilocal`；K 内快捷键 `B`）**：**双值格（bi-local / 双位 / 共轭对）= 同一个数字在行 / 列 / 3×3 宫（混沌：行/列/完整同色区）恰好 2 格候选**；不是「候选数只剩 2 个的格」（那是 `XY` / 双候选格）。**不覆盖已有其它候选色**：`biLocalWhitePlan(model, candColors)` → `target`=未着色+已 white，`skipped`=已有其它色；只给 `target` 设 `white` → 白色背景方框（`rect[data-sb-bilocal-box]` 同时带 `data-sb-cand-box`，候选字 `data-sb-bilocal` 深色 `#16202c` 800）；反馈报「N 个已有其它候选色，保留未覆盖」；若全部已有其它色 → 不改盘并反馈。**响应式自动跟随**：开启后（`localStorage['sudoku-board:bilocal-auto:v1']`；已有 white 的盘面/刷新后自动视为开启），任何候选/填数变化都自动重算：失去双值资格的候选移除 white、新成为双值且未着色的候选自动加 white、已有其它候选色的候选跳过保留（`syncBiLocalWhites(editor, model)` 纯函数 + `useEffect([editor, biLocalAuto, base])`，无变化返回原引用不循环）；再点 `双值` / `B` = 关闭自动并移除全部 white（其它色保留）；`恢复原盘` 关闭自动；`清除` 清全部。`aria-pressed` = 自动开启或存在 white；与高亮完全独立（H+4/XY/0、选格/填数/多选不动白框；盘面变化后白框自动更新）。`高亮` 页签保持 **11 选项**（1–9 + XY + 清除），`highlightDigit` 仅 `0/1–9/'xy'`。
- **`双色`（`candcolor:two`）强关系双色着色 — 起始格 + A/B 两色**：节点=候选 `cell:digit`；强关系边=① 同格恰 2 候选（bivalue）② 同一数字在行/列/3×3 宫（混沌：行/列/完整同色区）恰 2 格候选（共轭对）。**必须选起始格**（单选/多选的选中格）：`strongTwoColorPlan(model, startCells, pair)` 只保留包含起始格内强关系候选的连通分量（起始格内强关系候选为根，排序 BFS 交替 pair 两色；孤立候选不涂）；无选中 → 反馈「请先选一个起始格…」不改盘；起始格无强关系候选 → 反馈不改盘；起始格内若只有某个候选参与强关系（如 `r1c2` 只有 4），选该格即等价于以 `r1c2:4` 为起点。**两色可选**：默认 **冷蓝 `blue` + 暖橙 `orange`**（`DEFAULT_TWO_COLORS`）；信息行/页签行出现 **A/B 两个小色块**（`data-sb-two-slot="a"|"b"`，`data-sb-two-color`），点 A 或 B 再点一个色块即设为该槽（同色互换；A/B 不可同色；`white` 不进双色对），存 `localStorage['sudoku-board:two-colors:v1']`；选中槽时 note 提示「双色颜色 A（当前 蓝）…」。**只涂所选起始格可达网**；网内直接覆盖（含白框/其它色，保证 A/B 交替完整）；**网外候选色与其它起始网的着色保留**（不同起始格/多选可各自着色、可并存；`清除` 清全部）；`双色` pressed = 当前选中起始格可达网全部为所选 A/B；再点只移除该网上的 A/B；奇环仍 BFS 上色并提示「奇环（N 条强链两端同色）」。与高亮/双值独立；无快捷键。
- **高亮保持（sticky，保留）**：选空格（单选、多选加选/取消、拖框、长按）不清/不切高亮；只有下一个高亮按钮、填数（→该数字）、选择已填数（→该数字）、清除/0 改/清；清值/撤销回 0（XY 保留）；`Escape` 只清选区/退出多选、保留高亮；失焦/点外保持。`keepEditorState` 含 `highlightDigit !== 0`。
- **右侧栏减边距（盘面更大）**：`SidebarBoard` pane padding `12px 10px 20px` → **`5px 4px 7px`**；`sidebarMode` figure padding `14px 16px 12px` → **`7px 5px 7px`**、圆角 16→**12**、标题下边距 9→**5**；侧栏 meta margin 9→**5**、padding → `large ? 3px 8px : 2px 6px`；工具栏 marginTop 8→**6**。实测经典侧栏 420×700：`svg 360×342.8 → 394×390.8`；760×760：`700×428.8 → 734×476.8`；默认 MaEw 侧栏 `sidebar @760/420/360` 检查全过（固定 4 行、选项格、无溢出）。卡片/浮层（`sidebarMode=false`）边距不变。
- **测试**：`npm test` 8 文件全过。`test/run.mjs`：H 11/K 12、全色背景框、`white` 往返、`biLocalWhitePlan` 跳过其它色、`syncBiLocalWhites`（加白/留其它色/失双值移除/候选变化重算/无变化同引用/无双值清白）、`strongTwoColorPlan` 默认蓝/橙 + 起始格（r1c1 6 节点 / r4c4 2 节点 / r6c6 空）+ 多选 + 自定义绿/紫 + 冲突；`strongTwoColorColorable` 已删；A/B chips 在信息行（不增 option）；`normalizeTwoPair` 默认/同色/white 回退。`test/classic.test.mjs`：白/蓝/橙/绿框、双值跳过 r2c1:7、Mefr 起始格重根（r2c1 5 节点；r5c4 8s 对；r1c3 空）、自定义绿/紫、A/B chips/pressed/回调、快照 stateId 不变。`test/vibe.test.mjs`：`candColor white` Host op + 卡往返。`ui-check --classic` → **`PASS: 49/49 classic checks, 12 screenshots`**：`classic 候选色`（蓝/红背景框）、`classic 双值格（候选色）`、`classic 双值格不覆盖其它候选色 + 自动跟随盘面`（先涂蓝 r3c1:7 再双值 → 蓝保留、仅另一个变白；反馈保留未覆盖；再点只清白框；清除清全部；开启自动后关 r3c2:7 → 2 个旧白框自动移除；r2c1 加 7 → 新双值 r2c1:7 自动变白；恢复候选 → 原 2 白框自动回来；回 K 仍 pressed/note 自动；再点双值关闭自动并清 white）、`classic 强关系双色`（无起始格提示；r1c4 只涂 2 个；多选 r1c4+r3c1 涂 4 个；A/B 改绿/紫；高亮 4 独立；再点取消；A/B 恢复蓝/橙）；截图 `classic-mefr-strongcolor-760.png`（A/B 色块 + 蓝 2/橙 2）、`classic-mefr-bilocal-760.png`、`classic-mefr-sidebar-420.png` 均已目检；默认 MaEw `6/60 + 3/3 pin + 3/3 sidebar` 不变。真机 Safari 未实测（纯 SVG rect + 小按钮）。
- **边界**：双值/双色按当前候选计算（未全标可先说「全标候选」）；写入 `candColors` 后随候选删除/填数剪枝；盘面变化后重标需再点；`双值` 只跳过已有其它**候选色**的候选（cell 填充色与候选色层互不影响）；`双色` 网内覆盖、网外保留、不同起始网可并存，`清除` 一次清空；奇环仅提示，不是逻辑证明。**候选数着色=注解（落快照、不改 stateId）；高亮=视图（不落快照）。**

## ALS XY-Wing 提示记号（`als`，2026-12-21 晚）

HoDoKu 的 ALS XY-Wing 无法用 links/candColors/twoNets 表达（组/受限公共候选/公共删数/目标「看见全部」），新增独立注解层 `als`（不改 `stateId`；进 snapshot / current-card / live / reference / draft；Host 校验见下）。设计全文：[`docs/solvers/als-notation.md`](../../../docs/solvers/als-notation.md)。

- **JSON**：`als:[{type:"als-xy-wing", groups:{A:{cells,digits},B,C}, rc:[{id:"X",digit:5,between:["A","C"]},{id:"Y",digit:9,between:["B","C"]}], z:[7,8], targets:[{cell:"r4c3",digits:[7,8]}]}]`；`A/B/C` 各 N 格 N+1 候选（= 当前候选并集、三组不交）；`X` 连 A–C、`Y` 连 B–C（两侧出现两两互见）；`z` ⊆ A∩B 且非 RC；targets 在 A/B 外（可在 C）且看见 A/B 中该数字全部出现；目标候选可已删（幽灵）。
- **视觉**：A 蓝 `#1d4ed8`/`#93c5fd`、B 绿 `#15803d`/`#86efac`、C 紫 `#7e22ce`/`#d8b4fe`：组内空格圆角框 + 淡底 + 大字母水印（候选下层）；X/Y：候选金框 `#b45309`/`#fbbf24` + 实心金 X/Y 徽标（候选上层）；Z：A∪B 中 z 候选红框 `#b91c1c`/`#fca5a5`；目标格红框 `#dc2626`/`#f87171` + 目标候选红框/红字/删除线（未删）或虚线红框/幽灵数字/删除线（已删）。棋盘下 `renderAlsLegend` 自动图例：`ALS XY-Wing` + `A r4c1468 {12578}` 等、`X=5 A–C 受限公共候选（r4c4 ↔ r2c4）`、`Y=9 B–C（r1c3 ↔ r2c2）`、`Z=7,8 红框 · A∩B 公共候选（r4c3 看见 A/B 中全部 Z）`、`⇒ 删 r4c3:7、r4c3:8`、矛盾说明；`data-sb-als-group/cell/group-label/rc/rc-candidate/rc-group/rc-tag/rc-tag-text/z/z-candidate/target/target-digit/target-state/target-ghost/target-glyph/target-strike`、`data-sb-als-legend*`。组背景/水印在候选前，RC/Z/目标在候选后；暗色变体见 `ui-check` 断言。
- **ops**：`{op:"als",notation}`（整体替换；对象或数组，≤4 条）、`{op:"clearAls"}`、`{op:"clearTwoNets"}`、`{op:"clearFills"}`（后两个用于干净提示卡）。校验失败 `ok:false` 不落盘；`changes` 含 `ALS 标注：als-xy-wing（4/6/6 格；X=5 Y=9；Z=7,8 → 删 r4c3:7/8）` / `清除 ALS 标注` / `清除双色网`。
- **HoDoKu 生成**：`HodokuNext.alsNotation`（`getAlses()`/`getEndoFins()`/`getFins()`/`getCandidatesToDelete()`；X/Y 从 endoFins 归属反推，双 RC 等输出 `supported:false`）；`next-step.mjs --json` 带 `als`、`--text` 带 `als-notation:`；`candidates.mjs` 人读/`--json` 带出。
- **提示卡（`71064506` → `dca55633`）**：`apply` on `@Mefr#d23164c4:record`：`clearFills, clearLinks, clearCandColors, clearTwoNets, clearAls, removeCandidates r4c3:7/8, als{…}` → `@Mefr#dca55633`（146→144 候选；无旧注解；`undoStateId: d23164c4`）。旧卡/旧快照保留旧注解；清掉的白框在新卡按 `B` 可重标。`current-card`/`live` 已镜像；旧 `sidebar` 刷新载入。
- **实现**：`client.js`：`normalizeEditorAls`/`cloneAls`/`compactCells`/`alsOccurrenceCells`/`alsEliminationPairs`/`renderAlsLegend` + `renderBoardSvg` 两段 + `parseSpec`/`createEditorState`/`applyEditorAction`/`editorToModel`/`normalizeEditorState`/`makeSnapshot`/`annotationsSignature` 透传；`index.js`：`stateSignature`、`snapshotToCard`、`buildLiveStateFromSnapshot`、guide/tool 描述；`lib/vibe-ops.mjs`：`normalizeAlsForWork`、`cloneWork.als`、`buildState`、`diff.als/twoNets`、ops；`lint.mjs` KNOWN_KEYS 加 `twoNets`/`als`；`test/fixtures/als-xy-wing-mefr.json` 为已删候选的卡片 fixture。
- **测试**：`npm test` 9 文件全过（`test/classic.test.mjs` ALS：数据/归一化/非法项/stateId 不变/`annotationsSignature`/snapshot/draft/渲染/图例/暗色；`test/vibe.test.mjs`：反推 `71064506` + 旧注解 `d23164c4`、干净提示卡 apply、fence 往返、persistence、非法记号拒绝、full Z=2,7,8、clear ops）。`ui-check --classic` 新增 4 项 + 5 图 → **`PASS: 58/58 classic checks, 17 screenshots`**：`classic-mefr-als-notation-760.png`（默认）、`-420.png`、`classic-mefr-als-dark-760.png`、`classic-mefr-als-sidebar-760/420.png`；断言包含 16 组框/水印、4 RC 环+徽标、10 Z 环、目标幽灵/删除线、图例文案、独立几何偏差 <1.5px、层序、420 换行/无溢出、暗色六色、侧栏 760/420 不溢出且盘面 ≥180px。
- **限制**：无手动画/删 ALS 的 UI（`clearAls` 或新提示）；用户改盘后记号不自动更新/剪枝（目标幽灵须保留；RC/Z 出现格按当前候选实时推导）；置顶浮层只画记号不显示图例；仅单 RC 的 ALS XY-Wing。

## 界面设计（简约前提）

- **静息态**：`标题/副标题` → `元信息行` → `盘面`。没有常驻工具条、没有弹窗、没有图例/notes（字段仍可选，自定义配色才用）。元信息行**不显示状态摘要**（`进行中 · x/81 格 · 候选 … · 边界 …` 这行字已取消；快照/Host 的 `summary` 字段仍保留给 agent），第一行是 `编号`（编辑后有 `已改` 标记），第二行右对齐是 `@tag` + `记录` `分析` `提示` 三枚小按钮。
- **工具栏只在 focus / hover（或编辑态激活）时出现**：桌面鼠标移入卡片（或键盘 Tab 聚焦）即出现；手机点一下盘面/格子即聚焦出现；**选中、多选或高亮激活时工具条 sticky**——blur / 点卡片外部不再清掉选区与高亮、工具条也不收起（见「高亮/多选抗失焦」）；普通空格单选（无高亮/多选）仍按旧行为：点卡片外部失焦后工具条和选中高亮一起收起，回到极简静息态。
- **工具栏在盘面下方**（不遮挡盘面、不引起盘面跳动），顺序：
  - **上排：选项键**——数字模式 `1–9` + `清除`；候选模式 `1–9` + `清空`；边界模式 `上/右/下/左`；颜色模式 9 个色块 + `无色`；高亮模式 `1–9` + `XY` + `清除`（11 项）；链模式 `强链/弱链/自动/清除`；候选色模式 9 色块 + `双值` + `双色` + `清除`（12 项）。
  - **下排：功能键**——`填数` `候选` `颜色` `边界` `高亮` `链` `候选色` 七个页签（经典盘无 `边界`，`颜色` 标签为 `着色`，共六个）+ 选中格信息（如 `r5c1 · 候选 4` / `r5c1 · = 4`）+ `多选` + `恢复原盘`。快捷键 `Q 填数 / W 候选 / E 颜色(经典: 着色) / R 边界(仅混沌) / H 高亮 / L 链 / K 候选色`。
  - 打开工具条/选中空格时**默认「候选」**；点一格后直接点上面的 1–9 即可开关候选（`1` 的候选键在 1–9 行，不切模式）。
- **单格/多格选择**：点盘面任一格即单选（蓝框高亮）；**多选**：工具条信息行的 `多选` 开关（`[data-sb-multi-toggle]`）开启后，点格＝勾选/取消（不会清空已有选择），**按住拖过盘面＝矩形框选**（鼠标/触摸，`cellFromPoint` 逐格命中；拖框时 SVG `touch-action:none` 不滚页；松手后抑制尾随 click），`Escape` 退出并清空选择；原有的电脑端 `Ctrl/Cmd+点击` 切换、`Shift+点击` 矩形、**鼠标按住 500ms 长按**进入多选（只吞掉尾随 click，之后普通点击=切换选中）、手机端**长触摸 500ms** 也保留；**多选开启或高亮激活时，点盘面外/失焦不清空选区、多选与高亮（工具条保持）**；`0`/`清除` 清高亮+选区；`Escape` 清选区/退出多选但**保留高亮**（2026-12-21 晚起）；普通空格单选（无高亮/多选）仍点盘面外清空。多选时所有选中格都有蓝框（主格无填充、其余浅蓝底），工具条显示 `已选 N 格`；填数/候选切换/清空/颜色/边界/高亮/链/候选色/键盘数字与清除都**批量作用到所有选中格**（链/候选色除外：候选色按候选点击，链按格点选）。不需要先点“编辑”按钮。
- **七种工具**（经典盘六种；`高亮` 为纯视图，其余为盘面/标注编辑）：
  - `填数`：数字 1–9 直接填入（再点 `清除` 清掉；清掉 `new` 格会同时去掉蓝字“新填”标记并减少新填计数）；**填数会在同一步自动清空该格候选，并清掉同行/同列/同宫（经典）或同行/同列/同色区组（混沌）中该数字的候选**——点数字、键盘、多选批量都走同一 `applyEditorAction('fill')`，不会出现“有时消有时不消”；候选被删时其候选色/链由 `pruneEditorAnnotations` 同步剪掉。
  - `候选`：1–9 开关 / `清空` **始终直接显示**（没有“点盘面选一格”“该格已有数字，先在「填数」清除”这两个提示态）；**有数字的格也可以直接操作候选**：点 `清空` 会同时删掉该格由「填数」填入的数字，点任一候选数字会把该数字删掉并转成该候选（再点一次取消），未选格时点按无副作用。填数本身会自动清理同行/列/区（混沌为行/列/同色区）的冲突候选；候选模式仍可手动加回/添加任意数字——若候选表来自粘贴卡或旧快照，历史失效候选仍可能保留，`:analyze` 照常检查。
  - `颜色`（经典盘标签 `着色`）：**始终九色** `blue / magenta / green / orange / yellow / red / purple / grey / lime`（不包含白色；`无色` 清掉）。九色按标准顺序排列；卡片 `palette`/`fills` 里已有的颜色标签会被复用（如 `d`=green、`H`=yellow），其余标准色用 `b m g o y r p e l` 补齐；自定义 palette 颜色（如 `k:#fde2c8`）作为第 10 个附加在末尾。着色后 `fills`/快照 `colors` 使用对应标签/名称。**经典盘的着色是自由标注**（可涂任意格，包括给定），Host 校验忽略、不改规则；混沌盘颜色组仍参与规则校验。
  - `边界`：选中格后出现 `上/右/下/左` 四个方向按钮，分别切换与相邻格之间的边界；出界方向禁用；激活方向高亮。边界条数实时变化（快照 summary 同步更新；UI 不显示状态摘要）。经典盘不提供。
  - `高亮`（快捷键 `H`）：**只有一个共享状态 `highlightDigit`**（`0` 关闭 / `1–9` 高亮数字 / `'xy'` 候选数恰 2 的格）；**11 个选项 = 1–9 + XY + 清除**（`双值`/`双色` 已归候选色 K）。点 1–9 高亮该数字的所有填数（浅蓝 `highlightFill` 底 + 蓝环）与候选含它的格（候选数字改 accent 色加粗）；**点盘面上已填数字的格（给定或用户填数）等价于点对应数字的「高亮」按钮**——切到高亮页签时该数字按钮 `aria-pressed=true`；再点已填格切到新数字；**填数**（填入数字 → 高亮该数字）；**选空格（单选/多选加选/取消/拖框）不清高亮（sticky）**；`0`/清除取消（并清选择）；`Escape` 只清选区/退出多选、保留高亮。**`XY`（快捷键 `X`；候选数恰 2 的格 / 双候选格，绝不叫双值格）**：整格 tint + accent 环，两个候选数字 accent 加粗（`data-sb-highlight="xy"` / `data-sb-highlight-xy="true"`）；单/三候选格不受影响。**抗失焦**：高亮激活时 blur 或点卡片外部不会清掉高亮、选区与工具条（`keepEditorState`）；`0`/`清除` 才清（Escape 保留高亮）。
  - `链`（快捷键 `L`，候选端点）：**直接点候选数字**（命中层 `data-sb-candidate-hit`；先点起点候选，蓝环 `data-sb-link-source`；再点终点候选加链并前移起点，可连续延长；再点起点取消；`清除`/`0` 清空全部链）。选项行为 **`强链` / `弱链` / `自动` / `清除`**：强链=同格恰 2 个候选的格的两个不同数字候选，或同数字在共享行/列/宫（混沌：完整同色组）中恰 2 个候选位置（共轭对）；弱链=同格任意两候选，或同数字互为 peer；`自动` 默认满足强链画强链否则弱链；手动 `强链` 遇到非共轭/非双值格会拒绝并反馈原因（如“共享行/列/宫中有 3 个候选位置”）；`弱链` 对强链对也允许；点第二个候选与起点无关时把起点移到它，便于另起新链。渲染：强链实线蓝 3.2px，弱链虚线橙 2.3px，端点圆点；`data-sb-link`/`data-sb-link-kind`/`data-sb-link-from`/`data-sb-link-to` 带候选 id（如 `r1c4:3`）。链存 `editor.links`，同格不同数字 / 不同格同数字；随快照 `links`、草稿、侧栏 live 保存；候选被删/被填时由 `pruneEditorAnnotations` 自动剪掉失效链；不改 `stateId`。用户盘面候选不全时，强/弱判定以当前候选表为准（必要时先补候选）。
  - `候选色`（快捷键 `K`）：9 色笔刷 + `双值` + `双色` + `清除`（12 选项；A/B 两色小色块在信息行/页签行，不是选项）。先点色块选笔（默认 blue），再直接点盘面候选数字（命中层 `data-sb-candidate-hit`）着色 → **带背景色的小方框**（浅色柔和色 + 深色字；暗色暗柔和色 + 浅色字；`rect[data-sb-cand-box]` / `data-sb-cand-box-color`，字 `data-sb-cand-color`）；再点同色取消、点另一色换色、点 `清除` 清全部（含 white/蓝/橙/绿）。`双值`：给未着色的双值格候选设候选色 `white`（白底方框；**已有其它候选色的候选跳过保留**；同一数字在行/列/宫恰 2 格候选；再点只清 white；`B` 键）。`双色`：先选起始格，按默认蓝/橙（或点 A/B 再点色块换两色）只涂该起始格强关系网（同格 2 候选/同数字共轭对 BFS 交替；网内覆盖、网外保留；再点取消；奇环提示）。存 `editor.candColors`，随快照 `candColors`、草稿、侧栏 live 保存；候选被删/被填时剪掉；高亮压在带框候选上时字保持可读色、框描边 accent；不改 `stateId`。
- **已改 / 恢复**：编辑后元信息行出现 `已改`；工具条右侧有 `恢复原盘`，点击一次变为 `再点一次恢复`（2.5 秒内再点才真正还原，防误触），还原后 tag 回到卡片原值并清掉本地草稿（状态摘要行本就已取消）。
- **草稿自动保存**：编辑结果按 `(sessionId, 原卡 tag)` 存在本机 `localStorage`（`sudoku-board:edit:v1:…`）；刷新页面后同一张卡会恢复未完成的编辑。只有点三个 tag 按钮才会把当前盘面写入 Host 快照；点 `恢复原盘` 或清掉草稿则回到原卡。
- **最新盘面自动置顶 + 收起/展开 + 自由拖动 + 浮层内直接编辑**：只对聊天区 DOM 里**最后一张** `[data-sb-card][data-sb-pin-eligible="true"]` 生效（右侧栏的 `BoardCard` 是 `data-sb-pin-eligible="false"`，不参与）。监听滚动（最近的可滚动祖先，如 `.scroll`，否则 window）：当最新盘面被聊天可视区顶端**遮住 ≥80%**（`hiddenRatio = (vp.top - board.top) / board.height >= PIN_TRIGGER_RATIO 0.8`；即自然位置上移出视口、只剩底部约 20% 可见）时，才渲染一个 `position: fixed` 的浮层，原位盘面 `visibility:hidden` 占位、工具条隐藏；旧卡片即使被滚过也不置顶。刚露出一点（例如只遮 70%）不弹浮层。
  - **顶层**：浮层通过 `ReactDOM.createPortal` 挂到 `document.body`，`z-index: 2147483000`，高于手机端 DSH 的 topbar/远程 UI（whale 侧栏按钮 `#dshRemoteWhale` 为 `2147482999`）、DSH Modal 1000、Toast/Tooltip 1100，因此也能拖到/展开在 topbar 上方并被命中。
  - **按钮风格 = 手机端 DSH 侧边栏开关（whale 按钮）原样**：参考 `@linxin666/dsh-remote-web-ui/src/client/mobile-adapt.ts` 的 `#dshRemoteWhale` 规则：34×34（`min-width:34px`）、`border-radius:10px`、`background: var(--dsw-alias-bg-module-platform)`、`border:1px solid var(--dsw-alias-border-l2)`、`color: var(--dsw-alias-label-primary)`、`box-shadow:0 1px 6px rgba(0,0,0,.25)`、`:active{opacity:.72}`、`touch-action:none`、`appearance:none`；图标 20px，实心 `currentColor`：一块圆角数独板挖出 3×3 九宫格（`fill-rule="evenodd"`），对应 whale 的实心剪影风格。浮层右上角收起按钮与收起态悬浮按钮共用同一 `.sb-pin-btn` class，测试逐项断言尺寸(34×34)/圆角(10px)/背景/边框(1px l2)/阴影/颜色/图标(20×20) 一致。`icon.svg` 同步换成同主题 DSH 蓝渐变数独块图标（36×36）。
  - **收起/展开（同一按钮、不跳）**：展开时按钮绝对定位在浮层 wrapper 的 `top:0; right:0`（即盘面右上角精确点），悬浮按钮是 34px 锚点左上角 = `anchor - 34`；二者共享右上角锚点，所以收起/展开时按钮位置**逐像素一致**（`collapsed.rect == toggleRectBefore`、`expanded.toggleRect == mini.rect`；贴边夹紧导致面板平移的极端位置除外，测试还覆盖了默认位置和拖动后位置的无跳动）。点浮层右上角图标 → 盘面收起，变成同一位置的悬浮 Sudoku 按钮（`[data-sb-pin-mini]`，`aria-label="展开盘面"` / 浮层按钮 `aria-label="收起盘面"`）；再点悬浮按钮 → 盘面在原锚点展开。没有“取消固定”文字或动作。
  - **按钮也能拖浮层**：展开态的右上角按钮本身是拖动手柄（`onPointerDown` 走 panel drag），按住它拖 ≥3px 移动整个浮层；拖动后的 click 被 320ms 抑制，不会误触收起；短按（不拖）仍收起。工具栏/标签/缩放按钮不触发拖动。
  - **放大缩小**：浮层底部右侧 `− 100% +`（`[data-sb-pin-zoom-out]/[data-sb-pin-zoom-in]/[data-sb-pin-zoom]`）；点击每次 ×/÷1.15（0.5–3 倍，百分比显示）；展开时在浮层上滚轮/触控板（含 Ctrl 捏合）每次 ×1.12 或 ÷1.12；触摸双指捏合按距离比例缩放。缩放只改变盘面宽度（向左/下扩展），右上角按钮锚点不动；倍率存 `localStorage['sudoku-board:pin-zoom:v1']`；宽度同时受视口宽高夹紧。移动端默认沿用紧凑尺寸（≤420px、高度约可视区 46%）；**电脑端（窗口宽 ≥1024px）默认更大**：基础宽度 `max(原卡盘宽, 520)` 但 ≤640px，并按 `(innerHeight - 180)` 留出工具条/提示高度，拖到任意处后同样夹在视口内。
  - **电脑端键盘**：工具条活动时（卡片 focus/hover；浮层内正在编辑；侧栏工具条常驻）按 `Q/W/E/R` 分别切到 `填数/候选/颜色/边界`，与点击页签完全等价——不要求已选格；选格后数字键 `1–9` 与点击当前工具的数字选项完全等价（**填数**→填入该数字；**候选**→切换该候选；颜色/边界模式没有数字选项，按键不生效）；`Backspace/Delete/0` 与当前可用清除按钮等价（填数→清除数字；候选→清空候选）；带 Ctrl/Cmd/Alt、输入框/可编辑区、长按 repeat、浮层未进入编辑态时不拦截。浮层与卡片共用同一套键盘监听。
  - **拖动**：悬浮按钮与展开的盘面都可按住拖动（Pointer Events；鼠标/触摸；`touch-action:none`）；**与 whale 按钮一致**：3px 拖动阈值（`|dx|>3 || |dy|>3` 才算拖动，否则按点击处理）、按钮位置夹在 `4..innerWidth-38` × `4..innerHeight-38`、`pointercancel` 不误吞下一次点击、松手后 320ms 内抑制误触 click；可拖到整个视口任意处（含 topbar 上方）。两者共享一个“右上角锚点”：悬浮按钮即锚点，展开后盘面右上角对齐锚点；拖动展开盘面时更新锚点，收起后悬浮按钮出现在盘面右上角。锚点持久化到 `localStorage`（`sudoku-board:float-anchor:v1`），跨滚动/收起展开/刷新保持；`updatePin` 时若为默认锚点则跟随滚动区顶（`top = 滚动区顶 + 6px`，宽 ≤420px、高约 ≤可视高度 46%，手机约 300–360px）。
  - **浮层内直接编辑（不跳转）**：展开的浮层盘面不是只读——点格子即选中（蓝色选框），浮层下方出现与卡片相同的 `renderEditorToolbar`（**选项行在功能页签上方**、默认 **候选**、9 色+无色、填数/边界/恢复原盘）；点候选/数字/颜色/边界直接改同一份 `editor` 状态，浮层盘面、卡片 `edited`/tag 实时更新，草稿照常写 `localStorage`。浮层底部常驻 `记录 / 分析 / 提示` 三个小按钮（`[data-sb-pin-action]`）：点击用当前编辑状态保存快照、插入 tag（引用失败同样走纯文本兜底），反馈显示在浮层底部（`[data-sb-pin-feedback]`，不挤动卡片元信息行），**不再 `scrollIntoView` 跳回原卡片**。点浮层外（聊天内容）关闭浮层工具条并失焦：普通单选同时清除选中，**多选/高亮激活时保留选区与多选/高亮状态**（见「高亮/多选抗失焦」）；点浮层内的按钮/格子/工具条不会误清选中（文档 pointerdown 忽略 `[data-sb-pin]` 内部）。拖动盘面/空白处与点格靠 3px 阈值区分，拖动后的 click 被抑制；`记录/分析/提示` 与工具栏按钮不触发拖动。收起再展开回到只读视图态（工具条关闭），编辑内容/tag 保留；滚回原卡后卡片显示编辑后的盘面/tag/`已改`。
  - **取消置顶**：已置顶后保持浮层直到被遮住的比例回落到 **60% 以下**（`PIN_RELEASE_RATIO 0.6`，约 40% 可见）；60–80% 是滞回区间，避免卡片工具条显隐/scroll anchoring 引起边界抖动。浮层/悬浮按钮消失、原盘恢复可见；收起态与浮层编辑态重置；再滑到遮住 ≥80% 时按保存的锚点重新以展开态置顶。滚回顶部（遮住比例远小于 60%）一定会取消。不再有“轻点盘面回原卡”的跳转行为。
- **浮层内工具栏/多选不丢焦点**：浮层在 `document.body` portal 里，工具按钮不在卡片 `figure` 的 DOM 内；真实点击会把焦点从卡片移到 portal 按钮并触发 figure 的 blur。`onRootBlur` 现在把 `relatedTarget.closest('[data-sb-pin]')` 以及“刚在浮层内 pointerdown（600ms 内）”视为仍在同一编辑器内，**不会清选区或关闭工具条**；点「多选」后 `aria-pressed`/`data-sb-multi-selection` 生效、仍保留当前选区与工具条，再点第二格可加选，Escape 退出多选并收工具条但浮层保持。浮层内反馈（含「多选」提示）走 `pinFeedback`，显示在浮层底部。**2026-12-21 下午补充**：卡片内 pointerdown 后的 blur 由 600ms `rootPointerRef` 窗口视为内部焦点移动（覆盖 Safari 点「多选」时 `relatedTarget=null` 的 blur）；点浮层外只 `setPinEditing(false)` 收工具条、保留多选/高亮/选区，下次点浮层格重开工具条可继续加选——详见下节「高亮/多选抗失焦」。

## 高亮/多选抗失焦（2026-12-21 下午）

- **问题**：聊天卡片/置顶浮层里点工具条（尤其「多选」开关）或在输入框打字/点卡片外时，`figure` 失焦会走 `onRootBlur`/`onDocPointer` 的 `clearSelection()`；Safari/WebKit 点按钮时还可能先以 `relatedTarget=null` 触发 blur 再 click（click 还没落地选区已被清）→ 多选/高亮白点、工具条消失。
- **实现**：
  - `rootPointerRef` + 600ms 窗口：卡片内任意 pointerdown（格、工具选项、「多选」、tag）后的 blur 视为卡片内焦点移动，直接 return，不清选区/工具条；`onDocPointer` 改为 blur 实际持有焦点的元素（工具条按钮），而不是只 blur root。
  - `keepEditorState = multiMode || selectedCells.length>1 || highlightDigit!==0`（显式 `H`+数字、点已填格自动高亮、`XY` 都算）。`onRootBlur`/`onDocPointer` 在非侧栏且 `keepEditorState()` 为真时**不清选区**；`focused=false` 但工具条 sticky：`showToolbar = alwaysShowToolbar || (!pin && (focused || hovered || multiMode || selectedCells.length>0 || highlightDigit!==0))`。点另一格照常加选/切换。
  - **显式清除（2026-12-21 晚更新）**：`0`/`清除` 清高亮+选区并让工具条收起；`Escape` 清选区并退出多选、**保留高亮**（现行；旧「Escape 复位数字高亮」已改，见下节「候选数着色：背景色小方框 + 双值归 K + 强关系双色 + 高亮保持」）；`恢复原盘` 照旧。选空格（单选/多选）不清高亮（sticky）。**普通空格单选**（无高亮/多选）仍按旧行为在 blur/点外清选区并收起工具条。
  - **置顶浮层**：`onDocPointer` 仍 `setPinEditing(false)` 关闭浮层工具条，但保留多选/高亮/选区；下次点浮层格重开工具条并继续多选。**右侧栏不变**：`sidebarMode` 下点外部仍 `clearSelection()`（工具条常驻）。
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
  - `record`：纯历史记录（Host 已记 `history.jsonl`），可同步工作区当前盘面文件；只确认，不主动分析/提示。
  - `analyze`：检查用户 marks/推导是否自洽（行列区重复、与 40 和值/二层和值冲突、候选含已填同行列区数字/失效候选、边界是否规范区域边界、颜色是否跨区；若用户写了推导则逐步核对）；只报有效/无效，不泄露答案。
  - `hint`：按快照当前盘面推下一步；用工作区规则/求解器/`sudoku-coach` 技能；不念存储的解；说明依据的 tag/stateId。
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
node ui-check/run.mjs --classic     # 经典 Mefr：58/58 checks + 17 张截图（card/edit/colour-highlight/links/candcolour/bilocal/strongcolor/ALS notation 760·420·dark·sidebar/pinned/focus/vibe-autoref 等）
node ui-check/run.mjs --self-test   # 18/18 纯几何自测（含旧“横竖颠倒”边界必须被拒绝）
node ui-check/run.mjs --spec ../../../.browser/current-board-card.json --width 760
```

**2026-12-21 晚（ALS notation 后）实跑**：`npm test` 9 个文件全过（client + host + backtrack + classic + vibe + techniques + fastthink + store + lint）；`node ui-check/run.mjs` → `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`（顺手修正 `ui-check/checks.mjs` 链页签旧期望 4→6：链现为 强/弱/自动/隐藏/撤销/清除 6 项）；`node ui-check/run.mjs --classic` → **`PASS: 58/58 classic checks, 17 screenshots`**（+ ALS XY-Wing notation 4 项/5 图：760、420、暗色、侧栏 760/420；`classic-mefr-als-notation-760.png` 等已目检；此前 49/49 + 12 图为更早计数）；`lint.mjs seed/Mefr.json` 0 error/0 warning。

**2026-12-21 较早实跑**：`npm test` 8 个文件全过；`--classic` 49/49 + 12 图（候选数着色背景框/双值归 K 不覆盖其它色/强关系双色起始格+A/B 两色/侧栏减边距 + 失焦/高亮保持；vibe 段：live 同步/单格不插/双选插 quote+reference/加选替换/有正文不改写/reference 失败反馈/恢复重试）。

- **UI 检测器本轮覆盖**：布局/无横向溢出（760/420/360）、fills、20 网格线 + 外框、**边界方向/端点独立几何**、frames、数字/候选/提示文本与位置/颜色、元信息行（编号/状态/tag/三按钮/标题/无工具栏静息态）、**三类 tag 点击**（record/analyze/hint 各自 reference payload + 快照 POST + 反馈；纯文本兜底；插入失败；快照失败；3 秒清除）、**编辑交互**（点格聚焦 → 工具条在盘面下方、**选项行在功能页签上方** → **默认候选**（候选 1–9+清空）→ **Q/W/E/R 切填数/候选/颜色/边界（页签 `aria-keyshortcuts`/title 标注；输入框内按键不切）** → 默认候选 `3` 键盘/点击切换 → 填数模式键盘 `4`/点击 `5` → 颜色/边界 → 状态/tag 实时更新 → 记录 tag 快照含编辑 → 两步恢复原盘并清草稿）、**置顶交互**（2 张卡放在 620px 可滚动 transcript + 56px 假 topbar/whale 层 z2147482999：滚过最新盘面顶 → 仅最新卡在 body portal（z2147483000 > 顶栏层）显示可编辑浮层，压在顶栏上方；原盘/工具条隐藏；浮层底部 3 个直排 tag 按钮（无二级菜单）+ 缩放 `− 100% +`；whale 同款 34×34/10px/1px 边框/阴影/实心数独块图标按钮位于浮层精确右上角；点右上角图标 → 同位置同尺寸悬浮按钮（no-jump 断言）→ 拖到 (64,8) 覆盖顶栏 → 最上层命中、锚点持久化；点它展开（右上角按钮在顶栏上方可命中）；拖动盘面 (+120,+140) 与拖动按钮 (-60,+40) 都能移动浮层、拖动后 click 被抑制；**缩放按钮 115%/100%、滚轮 112%/100% 改变盘宽且右上角按钮不动**；**浮层内点 r5c1 → 工具条（10 选项、默认候选、选项在页签上）→ 点 candidate:4 → 已改/tag 更新 → 直点 记录 → 保存含候选 4 的 edited 快照、插入 `@MaEw#<id>:record`、反馈在浮层、全程不滚动不跳转**；滚回 → 浮层消失、卡片保留编辑；再滚过 → 按拖动位置重新置顶且编辑保留；收起/展开在拖动后的位置仍同一按钮不跳；滚回取消；右侧栏激活标记存在时浮层/悬浮按钮保持关闭、清标记后恢复置顶）、**桌面置顶交互**（`Emulation 1400×900`：默认盘面 520–640px 且不出视口、压在顶栏上方；拖动按钮 (-90,+60) 移动且 click 抑制；收起/展开按钮同位置；缩放 115%/100% 按钮固定；浮层内键盘 `4` = 点 candidate:4、直点 记录不跳转）、**右侧栏交互**（`SidebarBoard` 在 760/420/360 宽侧栏内加载 seed 卡 → 同一 `BoardCard`、`data-sb-pin-eligible="false"`、**工具条常驻**（未选格也直接显示 10 个候选选项，无提示态；数字/候选/颜色/边界按钮始终可见）→ **卡片铺满侧栏、棋盘按宽度/剩余高度自适应铺满且不溢出**（760 竖向铺满、420/360 横向铺满）→ **选格前后与 digit/color/border/candidate 切换时工具条高度、棋盘绘制尺寸不变**；手机选项网格断言（40px 高、≥44px 宽、2 行、5/6/2 列、全部落在 86px 选项区内）；；**topbar 隐藏 @tag（DOM 无 `[data-sb-tag-value]`、meta 文本无 `@MaEw#`）、单行无空行；按钮 760 大号 32px / 420/360 紧凑 24px；tag 反馈在固定 note 行显示（`[data-sb-tag-feedback]` 不在 meta 内，note 非空）；选格/记录/点外后顶栏高度与棋盘尺寸不变；`blankBlocks` 排版审计为 0**；760 大号按钮 (36/32/32) vs 420/360 紧凑 (28/26)；点 `r5c1` 候选 4、涂 purple → 每次编辑 POST `purpose:'live'` → 记录 tag 快照+reference → 点击侧栏外工具条仍在、选中清除；侧栏可见写 `sidebar-active` 标记 → 滚侧栏/滚动不出现置顶浮层；失败状态错误+重试恢复）、页面异常。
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
- **编辑/工具条**：`givens` 锁定：`applyEditorAction` 对给定格的 fill/clearValue/candidate/clearCandidates 全部 no-op；选中给定显示 `r1c1 · 给定 5`，数字/候选选项 disabled、清除 disabled；键盘数字/退格同样不生效；`normalizeEditorState` 会从草稿恢复给定；`恢复原盘` 回到只剩给定的初始态。工具条生成 `填数/候选/着色/高亮/链/候选色` 六个页签（`边界` 不显示；`Q/W/E/H/L/K` 切换、`R` 忽略）；无选中时数字选项仍可点（no-op），清空按钮无选中 disabled（与 MaEw 一致）。经典 `着色` 可涂任意格（含给定），为自由标注，不参与 Host 规则校验。
- **Host 校验**：`validateSnapshot` 识别 classic（reference 的 `variant` 或快照 `variant`）：① 每个给定必须在 `values` 且未被改动；② 行列 + 3×3 宫（reference `regions`；无 reference 时回退标准 3×3 宫）无重复；③ 候选不得在已填格、不得含同行/列/宫已填数；④ **忽略颜色/边界**（不作为区域主张）；⑤ 无 clues 时跳过和值校验。Mefr 初始/用户填数/候选快照均判无错；改给定、删给定、重复填数、失效候选、给定上候选均报错。
- **回溯**：自动回溯按**当前题目**过滤（`currentPuzzleForBacktrack`：刚写过的 `current-card` 优先，否则最新快照的 `puzzle`，否则 sidebar seed），不会在 Mefr 回合误恢复 MaEw 的旧 tag；显式 `id` 仍可跨题恢复指定 tag。`backtrack` 摘要/`skipped` 保留。
- **guide/工具**：`sudoku-board:guide` 已区分 chaos / classic：经典 `analyze` 查给定不变、行列宫重复、失效候选（不把颜色/边界当错误）；`hint` 用标准 Sudoku 规则；回溯说明按题隔离；右侧栏标题从「数独 · MaEw」改为通用「数独」。`sudoku_board` 工具描述/参数同步。
- **测试**：`test/classic.test.mjs` 覆盖数据/参考一致性、hash、3×3 宫线/给定/无 clues SVG、编辑锁定与草稿、自动消候选（行/宫清、无关保留）、工具条（6 页签/给定禁用/Q-W-E-H-L-K/R 忽略）、候选端点链（自动弱链/同格 2 候选强链/共轭强链/手动弱链/非强链拒绝/剪枝/不改 stateId）、候选色（背景色小方框、white 双值白框不覆盖其它色、强关系双色起始格/A-B 两色、快照、剪枝）、快照、Host 校验/回溯（坏给定/缺给定/宫重复/失效候选/给定上候选/装饰忽略/新好快照/恢复 card↔sidebar，含 links/candColors 透传）/跨题隔离；`test/lint.test.mjs` 加 Mefr 经典 lint。`ui-check/run.mjs --classic` 真实 React+Chrome 验证 58 项（含 ALS XY-Wing notation 4 项：组框/水印、RC 徽标、Z 环、目标幽灵、图例、420/暗色/侧栏；23 给定/4 宫线/无 clue、给定锁定、候选/填数/用户蓝色、自动高亮共用状态（选已填 5 后高亮 5 pressed / 选空格保持 / 填入 4 跟随）、E 着色、H 高亮、XY 候选数恰 2 格（r1c4:{3,6} 整格+候选 accent、选空格保持、点已填切数字）、**双值格白框（同一数字行/列/宫恰 2 格候选、非双值不标、B 开关）**、**高亮保持（单选/多选选空格不清、点已填切 5、Escape 保留、0 清）**、链的自动同格 2 候选强链/手动弱链/手动强链/非强链拒绝/0 清除、K 候选色真实鼠标命中、多选点选+拖框、**多选/高亮失焦保持**（Safari 式 `blur(null)` 点 多选 不清选区、点外部保持 多选/高亮/选区/工具条、自动高亮 5 与 XY 保持、0 清、普通空格单选 blur 仍清）、自动消候选、R 忽略、记录快照含 variant/givens、恢复原盘清标注、侧栏 760/420 固定 4 行 + live sync + 记录、**侧栏 420 暗色外边缘/卡片/盘面无白框**、置顶 420 经典 6 页签）+ 17 截图（含 `classic-mefr-bilocal-760.png`、`classic-mefr-strongcolor-760.png`、`classic-mefr-als-notation-760.png`、`classic-mefr-als-notation-420.png`、`classic-mefr-als-dark-760.png`、`classic-mefr-als-sidebar-760/420.png`、`classic-mefr-vibe-autoref-760.png`；侧栏 420 盘面 394×390.8）。

## 暗色主题：右侧栏外边缘（2026-12-20 修复）

- **根因**：`SidebarBoard` 外层误用不存在的 `--dsw-alias-bg-primary` → 回退浅色 `#f4f6fa`；真实 DSH 应用底/右栏用 `--dsw-alias-bg-base`（暗色 `rgb(21,21,23)`）。harness 旧先伪造了前者，默认/经典浅色检查与旧暗色 chat-only 检查都未覆盖「暗色下的侧栏外边缘」。
- **修复**：`const dark = useDarkTheme(); const SIDEBAR_BG = dark ? 'var(--dsw-alias-bg-base, #151517)' : 'var(--dsw-alias-bg-base, #f4f6fa)'`（loading/error/ready 三态共用）；ui-check harness 的 `:root` / `body[data-ds-dark-theme]` 改为真实 `--dsw-alias-bg-base`（`#ffffff` / `#151517`），删除伪造 `--dsw-alias-bg-primary`。
- **回归**：`--classic` 新增「sidebar 420 dark」：外边缘 `rgb(21,21,23)`、figure `rgb(25,33,44)`、board `rgb(15,21,29)`，亮度阈值、无白/浅色、无溢出；截图 `artifacts/ui-card/classic-mefr-dark-sidebar-420.png`。默认 MaEw 回归与 `npm test` 仍全过。
- **复杂辅助的取舍**：竞品调研见 [`docs/complex-sudoku-assist-design.md`](../../../docs/complex-sudoku-assist-design.md)。完整辅助面板（自动候选/单数、撤销重做、假设分支、笔记/日志）实现一版后用户反馈太复杂、挡盘面，已回退；最终只保留并实施 5 个直接工具：**高亮、着色（经典盘）、候选色、强弱链、多选**。设计文档中的其余项未实施，勿按它继续堆面板。

## 限制

- 编辑是浏览器侧工作副本：不写回消息围栏、不改Host 盘面；保存快照的方式是点 `记录/分析/提示`（vibe 用 `apply` 产生新卡/mirror）；未点前只有本机 `localStorage` 草稿（同一浏览器/同一卡片）。
- 支持单选/多选（多选开关/Ctrl/Shift/长按/拖框）；无逐步撤销栈/重做（`恢复原盘` 是整卡回退；vibe 用 `apply restore` 或 `backtrack` 回 tag 快照）；键盘支持 `1–9`（等价点击当前工具数字）与 `Backspace/Delete/0`（等价清除按钮），不支持方向键移动选中格/快捷键切工具；`恢复原盘` 是两步确认的整卡回退，不是逐步撤销。
- `frames` / `clues` / `title` / `subtitle` / `legend` / `notes` 静态；编辑只影响 `values/new/candidates/fills/borders`。
- 填数/候选/颜色/边界不阻止用户做出“错误”标记（和真实做题一样）；一致性由 `analyze` tag 或 lint 检查。
- 边界只支持单一 `borderColor`；原卡多色边界（如蓝/红）会在卡片里同色显示。
- 浮层与悬浮按钮是 body portal + `position: fixed`、`z-index: 2147483000`，会覆盖 topbar/鲸鱼按钮/弹窗/聊天内容；拖到任意处后固定在视口坐标（不再跟随滚动）；`localStorage` 锚点按浏览器持久化（清站点数据/换浏览器重置）；默认（未拖动）时 `top = 滚动视口顶 + 6px`。只有聊天里最新一张 `sudoku-board` 卡会置顶，旧卡不置顶。
- 浮层内编辑使用与卡片**同一份 editor 状态**（不是独立副本）：浮层里改的候选/数字/颜色/边界/记录 tag 会立刻反映到那张卡片和草稿；收起/滚回后保留。浮层内没有 `编号`/`已改` 元信息行（只有底部 3 个 tag 按钮 + 编辑时出现的 已改 小徽章），底部 tag 反馈与卡片元信息行反馈是分开的（避免浮层操作挤动聊天滚动位置）；点击浮层外会关闭浮层内工具条（普通单选同时取消选中；多选/高亮激活时保留选区与状态，下次点浮层格重开工具条继续多选）；重新置顶/收起展开默认是查看态，需再点格才弹出工具条。展开浮层带工具条时高度会增加（可能超过 62% 滚动区），但仍固定在最上层、可拖动/收起。
- 拖动阈值 3px（与 whale 按钮一致）；拖动松手后 320ms 内的 click 被抑制，防止误触选格/展开/收起；拖动/按钮用 Pointer Events（现代手机/桌面浏览器支持）；不支持键盘拖动（键盘仍可 Enter/Space 展开、收起）。`pointercancel` 不吞下一次点击；触摸长按/系统手势下的手感未在真机验证。
- 右侧栏 `BoardCard` 的置顶禁用（不渲染浮层/悬浮按钮）；侧栏可见时聊天浮层也会默认关闭（`sudoku-board:sidebar-active` 心跳标记，TTL 3.5s；若浏览器/宿主让侧栏 DOM 不可见但未卸载，心跳仍按可见性判断；侧栏关闭/隐藏后聊天恢复置顶）。`BoardCard` 在侧栏的键盘数字同样生效（工具条常驻 + 选格即可）。侧栏工具条固定 4 行，切换工具不会改变行高/盘面；但侧栏容器极矮/极窄时（如高度 < ~380px）盘面会被压得很小；760px 宽时按钮为大号，420/360 为紧凑号；桌面上 `window.innerWidth >= 1024` 也让按钮按大号渲染。
- 浮层缩放：触摸双指捏合/滚轮/按钮已实现并有按钮+滚轮自动化断言，双指捏合与 Ctrl+滚轮真实手感未真机验证；缩放上限受当前视口宽高夹紧（`PIN_ZOOM_MAX=3` 仅为倍率上限）；带工具条编辑时放大到接近视口上限可能让浮层底部超出视口，需缩小/收起。右侧栏激活标记/缩放倍率/锚点都存在 `localStorage`（清站点数据重置；换标签页/设备不共享）。
- 极窄宽度（<360px）下盘面会缩得较小；候选约 7px；置顶盘面在手机约 300–330px 宽（受视口高度约束）；浮层内工具条在 268px 窄浮层里选项会换行，浮层变高，可拖动/收起；右侧栏窄屏（420/360）选项为 40px 高、5/6 列两行网格（数字 1–5 / 6–9+清除，颜色 5/6 列，边界 2×2），按钮宽约 54–66px、不会溢出；无“点盘面选一格/该格已有数字”提示态，按钮始终直接显示。
- 默认工具是「候选」；要填数字需点「填数」页签（本轮按用户要求调整）；有数字的格在候选模式会提示先清除数字。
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
