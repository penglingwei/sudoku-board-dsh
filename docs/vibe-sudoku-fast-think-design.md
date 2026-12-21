# vibe sudoku 与可自进化快思考：调研、需求拆解与设计

> 2026-12-20 · 状态：**调研与设计完成；P0 demo 已实现（见 §0.1）；sudoku.coach 技巧目录 + 检测脚本已实现（2026-12-21）；P1 快思考（`llm/stream` + 内置命令 + 技巧引用 + `/sudoku-fast-think` + `sudoku_fast_think` + 日志）已接线（2026-12-21 晚，见 §0.1 / §4.5）**；P2 自进化（轨迹/配方/审批/回滚）与 `记录`/`回溯` 快命令尚未实现
> 参考对象：`sokonanoda-lang` 的 vibe proof + 快思考、`chess-class` 的选格插 tag + 快判、当前 `sudoku-board` 基础编辑器。
> 一句话：**卡片只管“手”的基础编辑；复杂的事用户在卡片上选格、自动带出引用 tag，然后在 tag 后写一句自己的 vibe；主模型替你验证并操作盘面；重复出现的机械操作/技巧，逐步沉淀为本地快思考脚本，以后不再调主模型。**

---

## 0.1 实现状态（2026-12-20 深夜，P0 demo，Mefr）

已落地（代码在 `dsh/plugins/sudoku-board/`；测试 `test/vibe.test.mjs` + `ui-check` 的 vibe 段）：

- **选区引用**：聊天卡片与右侧栏编辑器多选 ≥2 格 → 420ms 稳定后自动把原子 quote `[r2c1,r2c2@Mefr#<stateId>]` 插入 composer（不自动发送；输入框只有上一个自动 quote 时随选区/盘面更新，已有正文/别的引用时不改写、不重复）。多选从单格起选也可先选中 1 格再点「多选」加选。单格不自动插。
- **引用存储**：插入前 `POST /sudoku-board/reference` 把 `stateId + selection + 完整 state` 写 `references/<stateId>.json`（不进历史/回溯）；`sudoku_board({action:"reference", id})` 读取（接受 stateId 或整段 `[cells@Mefr#…]`，可带 `> `）。失败时不插 quote 并在卡片反馈「引用保存失败…」。
- **当前盘面**：最新聊天卡片单向同步到 `/sudoku-board/live`（`live.json` / `live-<session>.json`；侧栏可见时暂停，侧栏仍写 `sidebar`）；`sudoku_board({action:"current"})` 取最新 live/侧栏。
- **写盘**：`sudoku_board({action:"apply", base, ops, meta})`，支持 `fill`（自动清 peer 候选）、`clearCell`、`candidate`、`addCandidates`/`removeCandidates`、`autoCandidates`（fill/replace）、`cleanCandidates`、`color`、`candColor`、`link`（auto/strong/weak）、`clearLinks`、`clearCandColors`、`restore`（配 `base=旧 stateId` 撤销）。硬校验（给定锁定、重复值、结构）失败不落盘；失效候选/盘面原有问题为 warning；`restore` 用于撤销。返回 `card`、`cardFence`、`diff`、`changes`、`warnings`、`stateId`、`tag`、`undoStateId`。
- **结果落地**：`apply` 成功且 changed → 返回 `cardFence`；主模型回复「简短理由 + 原样 cardFence」→ 新 `sudoku-board` 卡成为最新卡。Host 同时把新状态写 `references/`、`current-card.json`、`sidebar*.json`、`live*.json`（侧栏刷新/重载可见），`vibe-log.jsonl` 记录 base/ops/meta/changes。
- **主模型 guide**：新增 `Vibe sudoku (Mefr demo)` 段（选区 tag 解析、读 reference、用户指令 vs 推导、技巧验证后排除、apply ops、新卡回复、撤销、不剧透；快思考接线后已改为「Foreground sudokuagent fast-think path (live)」段）。
- **快思考 P1 接线（2026-12-21 晚）**：`lib/fast-think.mjs`（纯 planner：`classifyFastText`/`planFastTurn`/`findCurrentUserText`）+ `index.js`（`inject` 加 `commands`/`llm`；`ctx.on('llm/stream')` 拦截 → 本地验证/`applyAction`/短答/新卡 fence，未命中 `yield* next()`；`/sudoku-fast-think on|off|status` 按 session；`sudoku_fast_think` 工具 status/explain/log/enable/disable；`fast-think-sessions.json` + `fast-think-log.jsonl`）。会话默认：显式 on/off 优先，否则有数独状态（live/sidebar/reference 的 sessionId）自动开启，无状态 session（含子代理）不拦截。命中：quote+已实现技巧（活跃→apply+卡；inert→纯文本；混名句部分命中+未命中提示；仅目录/选区不匹配/问句/长文→回落）；内置 `清理失效候选`/`全标候选`/`重标候选`/`填 rNcM=d`/`删除所选候选 d`(quote)/`撤销`/`下一步`/`检查`；写命令校验失败本地报错不回落；技巧 apply 失败/无单数/撤销不安全→回落或本地说明。安全：agent-loop 形状（frozen/purpose/sessionId/messages）+ `findCurrentUserText` 要求末尾第一条非注入消息是 user（tool continuation 不拦）+ abort 直返；无 quote 写命令用 live/sidebar `stateId` 精确 base；不读解/不剧透。真实会话（live `71d5fe47`）`sudoku_fast_think status` 自动开启；`explain` 真实 `87853f95` 三数对 → inert 无卡；插件 reload 激活成功。产品/架构/指标见 [`docs/product-fast-think-architecture.md`](product-fast-think-architecture.md)。
- **测试（实跑 2026-12-21）**：`npm test` 当时 7 文件全过（含 `test/techniques.test.mjs`；**现 8 文件**：+`test/fastthink.test.mjs`）；`test/vibe.test.mjs`（quote 计划/插入/替换/跳过/失败、reference 路由、apply 各 ops、硬/软校验、新卡 fence 在 Client 反解析出的 stateId 与 Host 一致、fill 自动清候选、颜色/候选色/链、undo、current/live、guide 断言）；`ui-check --classic` 追加 8 项 vibe 自动引用检查（live 同步、单格不插、双选插 quote+reference、加选替换、有正文不改写、引用失败反馈、恢复后重试、无错误）；经典总计当时 **45/45 + 10 图**（含失焦 2 项；后 +双值格/高亮保持 → 47/47 + 11 图；现 +候选数着色背景框/双值归 K/强关系双色 → **48/48 + 12 图**）；默认 MaEw 回归 **6 runs/60 checks + 3/3 pin + 3/3 sidebar**。
- **高亮/多选抗失焦（2026-12-21 下午）**：卡片内 `pointerdown` 后的 blur 视为内部焦点移动（`rootPointerRef` 600ms 窗口，覆盖 Safari 点「多选」时 `relatedTarget=null` 的 blur）；`keepEditorState = multiMode || selectedCells.length>1 || highlightDigit!==0`（显式 H+数字、点已填格自动高亮、XY）时 blur/点外部保留选区+多选+高亮、工具条 sticky；普通空格单选与右侧栏保持旧行为（点外仍清）；置顶浮层点外只收工具条、保留多选/高亮状态。`ui-check --classic` 新增 `classic 多选失焦`、`classic 高亮失焦` → 当时 **45/45 + 10 图**（详见根 README「高亮/多选抗失焦」）。
- **候选数着色 = 背景色小方框 + 双值归 K（不覆盖其它色）+ 强关系双色（指定起始格 + A/B 两色）+ 高亮保持 + 右侧栏减边距（2026-12-21 晚）**：用户先要求双值格白框，随后更正「应该是候选数着色…属于着色的逻辑」，再新增「候选数强关系双色着色…带背景颜色的小方框」，再要求「双色强关系网…指定起始格子，以及用哪两种颜色」，又说「有其它颜色的格子，双值格就不要再覆盖了」，最后「右边栏插件，卡片边距再小一点…手机上能看得轻松一点」。终态：① 候选色 K 的 9 色 + `white` 全部渲染为候选数字后的**背景色小方框**（`rect[data-sb-cand-box]` + box-color；浅 `SOFT` 底 + 深字 `#16202c`、暗 `SOFT_DARK` 底 + 浅字 `#f8fafc`；白框白底深字；高亮压框 → 字保可读色 + 框描边 accent）；`candColors` 注解（落快照/current-card/live、剪枝、不改 stateId、`清除` 清全部）。② **双值格**（bi-local/共轭对 = 同一数字在行/列/3×3 宫[混沌行/列/同色区]恰 2 格候选；不是 2 候选格=XY）归 K：`双值`（`candcolor:bilocal`，B 键）只给**未着色**的双值候选写 `white`，**已有其它候选色的跳过保留**（`biLocalWhitePlan`；反馈「保留未覆盖」）；**响应式自动跟随**：开启后盘面/候选变化自动重算（`syncBiLocalWhites` + effect：失双值移除、新双值未着色加白、其它色保留；偏好存 localStorage，已有 white 视为开启；再点/B 关闭并清 white；恢复原盘关自动）；与高亮独立；高亮页签保持 11 选项（1–9 + XY + 清除）；K 选项仍 12 = 9 色 + 双值 + 双色 + 清除。③ **强关系双色**（K → `双色`，`candcolor:two`）：强关系图 = 同格恰 2 候选 bivalue 边 + 同数字共轭边；**必须先选起始格**（无选中→提示不改盘；只涂含起始格内强关系候选的连通分量；多选=并集；`r1c2` 只有 4 入网时选 r1c2 即 r1c2:4 起点）；**A/B 两色可指定**（默认冷蓝+暖橙；信息行/页签行 A/B 小色块 `[data-sb-two-slot]`，**不是 option**；点 A/B 再点色块；同色互换；white 不可选；存 localStorage）；网内覆盖（含白框/旧色），网外与其它起始网保留；pressed=当前起始格网全为 A/B；再点只移除该网 A/B；奇环提示；与高亮/双值独立。④ **右侧栏减边距**：pane `5px 4px 7px`、`sidebarMode` figure `7px 5px 7px` + 圆角 12 + 标题/meta/工具栏收紧；实测 420×700 盘面 360×342.8→394×390.8、760×760 700×428.8→734×476.8。⑤ 高亮保持不变。`ui-check --classic` → **49/49 + 12 图**（`classic 双值格不覆盖其它候选色 + 自动跟随盘面` 覆盖跳过其它色 + 关/开候选自动重算；`classic 强关系双色` 重写为起始格/A-B 换色/多选/高亮独立；截图 `classic-mefr-strongcolor-760.png`、`classic-mefr-sidebar-420.png` 目检）；默认 MaEw 仍 `6/60 + 3/3 + 3/3`（K 仍 12，A/B 非 option）。

**2026-12-21 已实现（快思考执行层的前置部分）**：sudoku.coach 技巧目录 + 本地确定性检测器 + CLI，见 [`docs/sudoku-coach-techniques.md`](sudoku-coach-techniques.md)：`lib/techniques-catalog.mjs`（47 条，官方 EN + 简体中文名 + 别名/用户术语：三剑鱼→Swordfish、三数对→Naked Triple、XY-Wing/XY翼→Y-Wing 等）、`lib/techniques.mjs`（`resolveTechniques` 最长匹配、`buildBoard`、`detectTechnique`、`matchTechniques`、`findAllTechniques`、`parseVibeQuote`；30 个 detector：单数/数组/区块/鱼/带鳍鱼/摩天楼/双线风筝/起重机/染色/X链/XY链/Y翼/XYZ翼/W翼/UR1-2/BUG+1）、`scripts/techniques.mjs`（`match --text '<含 quote 的消息>' --json` → `{matched, matchedTechniques, unmatchedTechniques, unsupportedTechniques, eliminations, placements, patternCells, ops, explanation}`；选区为准；不成立 `ops:[]`；仅目录技巧回落主模型）、`test/techniques.test.mjs`（已入 `npm test`；当时 7 文件，现 8 文件含 `fastthink`）。真实 Mefr 盘「三剑鱼、三数对」例：三数对命中第 8 列 r4c8/r5c8/r6c8、三剑鱼不成立；封闭数组（`87853f95` 选区 r4c8/r5c8/r6c8「三数对」）返回 `matched:true, inert:true, ops:[]`（成立但无可排除项，不 apply），见文档。这层就是 §4.6.4/§4.5.4 要调用的技巧脚本；**2026-12-21 晚已接线**：`llm/stream` 拦截、会话开关、`sudoku_fast_think` 工具、`test/fastthink.test.mjs`（`npm test` 8 文件）均已落地；**轨迹/审批/沙箱/自进化仍 P2 未做**。

**尚未实现（下一步）**：`sudoku_fast_think` 的 `selftest`/`recipes`/`suggest`/`propose`/`approve`/`rollback` 与 `/fast` `/selftest` `/manifest` HTTP 端点；`记录`/`回溯` 内置快命令；`下一步` 的非单数技巧；轨迹聚类、`suggest`/`propose`/`approve`/`rollback`、技巧脚本沙箱（P2）；`backtrack` 仍只扫 record/analyze/hint 快照（vibe 状态用 `apply base=… restore` 撤销）；无原地更新当前卡（P0 新卡模式）；空矩形/WXYZ/3D美杜莎/AIC/UR3–6/强制链 等仅目录技巧仍由主模型 + 本地分析完成（已实现 32 个目录条目/30 个 detector，其余见 `docs/sudoku-coach-techniques.md`）；假设/分支仍只读。右侧栏自动引用也已接上（`SidebarBoard` 注入 `insertSelectionQuote`），但未单独做 UI 自动引用检查（卡片端已覆盖）。

---

## 0. 结论先行

1. **产品形态不变**：仍然是一张聊天里的 `sudoku-board` 卡片（和右侧栏「数独」），保留当前 5 个基础工具（高亮/着色/候选色/强弱链/多选）与填数/候选/撤销原盘/记录分析提示；**不再往卡片里加复杂面板**。
2. **复杂功能走 vibe**：用户在卡片上**多选格子** → 卡片自动把「盘面 + 所选格」作为引用 tag 插进输入框（不自动发送）→ 用户在 tag 后直接写自然语言，例如：
   ```text
   [r3c1,r3c2,r3c3@Mefr#ceb80375] 使用三剑鱼、组成了三数对（排除其它格子候选数）
   ```
   → 主模型读取引用对应的确切盘面与选区，**验证**（技巧/规则/矛盾）→ 通过工具把排除/填数/标注**应用到盘面**，回一张新的盘面卡 + 简短解释；不成立则指出哪里不成立，不改盘。
3. **快思考 = 本地确定性执行层**：在 `llm/stream` 拦截用户回合（与 sokonanoda 快路径同款），把**已固化的机械请求**（精确命令 + 已审批的配方/脚本）在本地执行、验证、回新卡/短答，不调主模型；其余一切交给主模型。
4. **自进化是新增增量**：从 vibe 操作轨迹里发现重复模式（如“三剑鱼/三数对 + 选区 + 排除候选”），由主模型起草配方/脚本 + 回放测试 → 用户确认 → 启用 → 监控；效果不好/用户说“不对” → 降级/禁用/回滚。**不自动启用、不自动改仓库、不泄露完整解**。
5. **与 vibe proof 同构但不同域**：同的是“卡片即状态、每步回卡、快路径保守拦截、本地真判据、状态在用户目录、可观测可自检”；不同的是“输入是「选区引用 + 自由文本」而非卡片内单步、状态是二维盘面、判据是规则校验/求解器而非 Lean 内核、输出是新盘面卡而不是 goal 卡、且多了技巧脚本与自进化”。完整对照见 §3。

---

## 1. 调研

### 1.1 sokonanoda-lang：vibe proof（现状）与快思考骨架

**现状（#299 之后，`docs/proof-track.md`）**

- 证明题是引擎第 4 条轨，卡片内输入框写“一步的自然语言或 tactic”，点【提交】后消息是显式动作 tag：
  `> <proof-id> · 提交这一步\n<自然语言/步骤>`。
- Host 在 `llm/stream` 拦截这类消息 → `lib/proof-flow.mjs`：
  1. 恢复题面/已接受步骤/目标；
  2. 调一次辅助模型（`purpose: 'proof-translate'`，只把自然语言翻成**只追加**的 tactic；输出 `{"step": false}` 或等价 body 就**不改状态**）；
  3. 走真内核 `scripts/soko grade --json` 判卷：有 diagnostic ⇒ rejected 卡（正文回填输入框，不改状态）；无 diagnostic ⇒ 落一步 `proof-save`；闭合 ⇒ `mark-proof`；
  4. 回复**只含卡片**，无 tool call、无“收到”客套、不写工作区；状态只在引擎 state；失败的写阶段不落账，避免假阶段。
- 卡片动作是**显式 tag 驱动**：提交/提示/换题（跳过与换题同义）、反馈（走主模型）、继续做题（纯文本）。**聊天框里的自由文字永远给主模型**；证明步骤只从卡片输入框/动作 tag 进入快路径。
- 快思考骨架（`index.js` + `lib/quiz-proxy.mjs`）：
  - `classifyFast(model, text)` 纯规则分类（正则/状态），`decideFast` 再按“是否有进行中的题/是否显式开局/是否工具续步/是否辅助调用”门控；
  - 命中 → 本地课程引擎（不调模型，不换 provider）；未命中 → `yield* next()`；
  - **做题回合失败绝不回落模型**（#284：模型会自己编同号不同面的题卡），改为重发引擎当前题；只读回合可回落；
  - `/sokonanoda-fast-think on|off|status` 按 session 持久化，**默认关闭**；
  - `sokonanoda_fast_think` 工具：`status` / `explain`（dry-run 分类）/ `log` / `enable` / `disable` / `next` / `answer` 等，供主模型查看快路径状态与决策历史；
  - 决策写 `~/.dsh/state/sokonanoda-dsh/history/decisions.jsonl`，数据不进仓库；
  - 辅助调用（`purpose` 非空）与工具结果续步不会被快路径拦截；用户停止信号优先。

**历史 V1 vibe proof（已删除，`git show 70d51ec0:.../docs/vibe-proof-fastpath.md`）**

- 更早是“聊天框自由文字 → autoTag → 翻译 → 内核 → 自动插 tag”的会话状态机（`lib/vibe-proof.mjs`），后来因“自由文字被误吞成一步”“假阶段”“自动往输入框塞 tag”“退出/提示被当成证明步骤”等问题，在 #299 改为“卡片显式动作 + 单一状态”，`vibe/` 目录与旧题库一并删除（`reports/2026-12-13-proof-track/README.md` 有 before/after 证据）。
- 直接教训：
  1. **自由文本要极其保守**：只有明确动作/明确引用才拦截，其余一律交主模型；宁可漏接，不可误吃。
  2. **不自动插/改用户输入**是伪需求重灾区；引用/标签应当是**用户可见、可删、不自动发送**的。
  3. **只有真判据（内核/规则/求解器）才能改状态**；失败不改状态、不造假阶段。
  4. **单一状态源 + 明确回退点**，不要第二套状态机。

### 1.2 chess-class：选格 → 原子 tag → 用户补话 → 保守快判

- **交互（`plugin/docs/FENCE-SPEC.md`、`plugin/client.js`）**：点棋盘格子/走子 → 输入框插入原子引用 `[Nf6@p1osn]`（`内容@盘面编号`）；**只插 tag、不自动发送**，用户自己补问题；“点格”是讨论的引用，不是回答。tag 可退格整块删除。
- **快思考（`plugin/lib/fast-path.mjs`、`plugin/index.js`）**：
  - 只认“最近一张带 `quiz` 的卡片 + 用户回一手/继续”；答对/继续本地秒回；错答、近似、多手计算线、假设、翻帧探索一律 `next()` 交主模型；模板话不判错；
  - 决策日志 `GET /chess-review/api/fast`、自检 `GET /chess-review/api/selftest`、`FAST_PATH_REV` 内容哈希 + manifest 检查“进程里跑的是不是磁盘上的代码”；快路径改动需重启才生效；
  - 卡片协议是 Markdown fence，不产生工具调用；`quiz` 数据在卡片 JSON 里（`expect`/`ok`/`bad`/`next`/`reveal`）。
- 可借鉴：**原子引用 + 用户补话**的输入形态；**复制 tag 内携带盘面编号**（可定位到哪张卡/哪个盘面）；**只做高置信度快判，其余全交模型**；**自检/版本/日志**三件套。
- 不照搬：题目/答案键写死在卡片里、棋盘专用规则、进度落盘；sudoku 的“技巧名 + 选区”不是预烤答案键能覆盖的。

### 1.3 当前 sudoku-board 的现状与缺口

**已有**

- 聊天 `sudoku-board` 卡：基础编辑（填数/候选/颜色与经典着色/边界/高亮/链/候选色/多选/恢复原盘）+ 必填 tag 按钮（记录/分析/提示）；最新卡自动置顶浮层；右侧栏「数独」同款编辑器，实时 live 同步到 Host `sidebar.json`；`current-card.json` 作为基准卡；快照/`latest.json`/`history.jsonl`；`sudoku_board` 工具（latest/snapshot/sidebar/history/status/backtrack）；Host 校验（经典：给定锁定 + 行列宫重复 + 失效候选；混沌：+ 和值/边界/颜色组）与 `backtrack` 回溯；`lint.mjs`、`npm test`、`ui-check`。
- 已有规则的“手”的复杂度已经收窄：填数自动清同行/列/宫（混沌为行/列/同色区）候选；选中已填数字自动高亮；链支持候选端点 + 显式强/弱/自动；候选色按候选着色；多选可拖框。

**缺口（正是本方案要补的）**

| 缺口 | 现状 | 需要 |
|---|---|---|
| 选区引用 | 多选只用于批量编辑；不会产生引用；聊天里只能手打坐标或 tag 按钮 | 多选 → 自动原子引用 `[cells@Mefr#stateId]`，不自动发送 |
| Agent 写盘 | `sudoku_board` 只读 + backtrack；主模型无法把排除/填数/标注应用到盘面 | `sudoku_board action:"apply"`（ops DSL + 校验 + 新卡）及 `reference` 读取 |
| 状态统一 | 右栏 live 同步；聊天卡编辑只写本地草稿 + 点 tag 才存快照；卡与侧栏可能是两个状态 | 引用 tag 携带 stateId + Host ref 存储；最新卡/侧栏单向同步供无 tag 命令读；结果回一张新卡 |
| 复杂事入口 | 复杂事只能靠主模型口头回答，用户自己改盘；或 `:analyze`/`:hint` tag | 选择 → tag → vibe 文本 → 主模型直接操作 + 解释 |
| 快思考 | 无 sudoku 快路径；`sokonanoda_fast_think` 只覆盖课程 | sudoku 自己的 `llm/stream` 拦截、内置命令、`sudoku_fast_think` 工具、日志/自检 |
| 自进化 | 无 | 轨迹记录 → 技巧/配方聚类 → 脚本 + 测试 → 用户批准 → 启用/监控/回滚 |
| 技巧脚本 | 只有人工写的规则校验/`solver` 资产 | 可扩展的技巧脚本注册表（Swordfish/三数对等），支持从轨迹学习 |
| 解泄露边界 | `:hint` 不念存储解；无“直接做完”通道 | 明确 vibe 边界：推导可验证、默认只给下一步、”直接做完“需显式请求 |
| 参考/自检 | 无快路径诊断 | `/sudoku-board/fast`、`/selftest`、`/manifest`、版本哈希 |

**现有可直接复用的判据/资产**

- `index.js` 的 `validateSnapshot` 思路（给定不变、行列宫重复、失效候选、混沌和值/边界/颜色组）与 `lint.mjs`；`solver/`（MaEw 规则机/逻辑链）、`reference/Mefr.json`（3×3 宫 + 给定，不含解）；`examples/`、`seed/`、`docs/`、`ui-check` 的浏览器 harness 与快照/工具测试。
- 注意：`reference/Mefr.json` 不含解；本方案里任何求解只从当前盘面/规则推出，不把私存完整解下发给前端或输出。

---

## 2. 需求拆解

### 2.1 用户故事（从用户原话出发）

- **US-1 技巧验证 + 排除**：用户在一张卡上多选 `r3c1,r3c2,r3c3`（组成了三剑鱼/三数对的格），输入框自动出现 `[r3c1,r3c2,r3c3@Mefr#ceb80375]`；用户补一句“使用三剑鱼、组成了三数对（排除其它格子候选数）”并发送；AI 校验技巧是否成立 → 成立则把应排除的候选从盘面删掉（可顺带标注技巧格），回一张新卡 + 简短理由；不成立则说明缺了哪一格/哪一列/被哪个候选挡住，不改盘。
- **US-2 普通 vibe 操作**：用户只选一格或不选，直接问“这格为什么是 5”“下一步提示”“帮我把这列候选清掉”“把选中的候选 3 都删掉”“把这条链画出来”“假设这格是 3 会怎样”（假设可能先只解释，不改盘）。AI 能答就答；需要改盘就通过 `apply` 做并回新卡。
- **US-3 逐步固化为快思考**：用户多次用同样的说法/技巧（例如“三剑鱼/三数对排除候选”）；系统在轨迹里发现重复，提示“这个可以固化成快思考：三剑鱼（已复现 4 次，测试通过）；回复「固化」启用 / 忽略”；启用后，同说法 + 选区 + 盘面条件满足时**本地脚本直接执行并回新卡**，不再调用主模型；失败/不满足前提 → 回落主模型。
- **US-4 纠错与回退**：AI 排除错了/填错了 → 用户说“不对/撤销/回到上一步” → 回到上一张卡/上一次好盘面；对学会的配方说“不对” → 记录负反馈，必要时自动禁用/回滚。
- **US-5 透明与可控**：用户能问“现在快思考会什么”“刚才那条为什么没走快思考”“有哪些可以固化”；能启停会话级快思考，能查看/删除/禁用学到的配方；知道这次是 AI 还是本地脚本处理的（简短来源提示，不喧宾夺主）。

### 2.2 三层职责（边界先定死）

| 层 | 谁 | 负责 | 不负责 |
|---|---|---|---|
| **卡片（手）** | `BoardCard`/`SidebarBoard` | 基础编辑、选区、多选自动引用 tag、记录/分析/提示按钮、恢复原盘、置顶/侧栏、盘面渲染 | 自动候选/自动单数/求解/提示面板/分支/链工作台/笔记等复杂 UI |
| **vibe sudoku（慢）** | 主模型 + Host 工具 | 理解选区 + 自然语言、查盘面、推理/技巧验证、解释、把操作落到盘面（`apply`）、回新卡；起草新配方/脚本 | 不绕过校验乱改；不输出完整解；不猜自由文本为快命令 |
| **快思考（快）** | Host 本地层 + 已审批配方/脚本 | 精确命令/已固化配方的本地识别、执行、校验、回新卡/短答；日志/自检/建议 | 不处理未匹配的自由文本；不自动启用新学配方；不要求主模型参与 |

> 一句话：**“能只手做的”留在卡片；“需要脑子/判断的”交给 vibe；“已经重复且可判定”的沉淀给快思考。**

### 2.3 功能需求

| 编号 | 需求 | 层 | 优先级 | 验收（可测） |
|---|---|---|---|---|
| FR-1 | **基础编辑不回退**：保留填数/候选/着色/高亮/链/候选色/多选/边界/恢复原盘/记录分析提示；不新增复杂面板 | 卡片 | P0 | `--classic` **49/49**（原 33 + vibe 8 + 失焦 2 + 双值格/高亮保持 2 + 强关系双色 1 + 双值不覆盖其它色 1）、默认 6 runs/60 checks 不变；卡片尺寸/工具条不变量通过 |
| FR-2 | **多选自动引用 tag**：选择稳定后把 `[cells@Mefr#stateId]` 原子插入输入框；不自动发送；可一键删除；多选才自动（单格可选显式引用），不覆盖已输入正文 | 卡片/Client | P0 | 多选 3 格 → 输入框出现 quote（含 stateId/cells）；改选/改盘在无正文时更新；有正文时不篡改；发送原文含完整 tag；清空/删除后不重插；不把卡/盘面顶动 |
| FR-3 | **引用状态**：自动引用时 Host 保存该 stateId 的精确盘面+选区（ref，不进历史/回溯）；`sudoku_board` 可读；缺失时可回落 live（仅当 stateId 匹配） | Host | P0 | 选格后即使盘面继续改/刷新，`reference` 仍返回选格时的值；缺失给出错误 |
| FR-4 | **vibe 输入协议**：`[cells@board]` / `[@board]` + 自由文本；无 tag 的精确短命令也可走；文本可含技巧名、坐标、候选、操作动词、指代“这些格”；不要求固定句式 | Host/模型 | P0 | 解析函数单测：tag+文本、纯文本、quote `>` 前缀、多 tag/多格/非法格；guide 能据此读 ref + 选区 |
| FR-5 | **vibe 慢路径执行**：主模型读 ref → 识别意图/技巧 → 验证 → 只读回答或 `apply` 改盘 → 回短解释 +（如有改动）新盘面卡 | 模型+Host | P0 | 假 LLM 集成测试：三剑鱼例成立 → 排除 ops + 新卡 + 解释；不成立 → 不改盘 + 说明原因；只问答 → 不改盘 |
| FR-6 | **`apply` 操作与校验**：ops DSL（fill/candidate/clear/着色/候选色/链/自动候选/清理）；硬约束（给定锁定、范围、重复值）报错；软问题（失效候选）警告；`dryRun`；返回 diff/stateId/新卡；写入 refs/current-card；atomics 可回退 | Host | P0 | 每个 op 单测 + 校验矩阵；冲突指令拒绝；部分失败不半落盘；`backtrack`/撤销可回到上一好盘 |
| FR-7 | **结果落地**：P0 推荐“新盘面卡”（最新卡）+ 短解释；`current-card`/侧栏镜像同步（刷新可见）；**P1 可选**原地更新/实时同步 | 模型/Client | P0/P1 | 回复后新卡出现且可继续编辑/多选；旧卡保留可回溯；侧栏刷新/（P1）自动跟随 |
| FR-8 | **快思考分类/决策/执行**：`llm/stream` 拦截用户回合；只匹配精确命令/已启用配方；未命中/工具续步/辅助调用/空文本直接 `next()`；会话开关 | Host | P1 ✅ | 假请求单测：命中不调模型；未命中/续步不拦截；开关关时不拦截；日志有决策（`test/fastthink.test.mjs`） |
| FR-9 | **内置快命令**：首批 `全标候选`、`清理失效候选`、`填 r5c9=5`、`删除所选候选 X`、`撤销/回到上一步`，第二批 `下一步/提示`（本地唯一余数/隐藏单数）、`检查`、`记录`、`回溯` 等 | Host | P1 部分 ✅ | 首批 + 重标候选 + 下一步/检查已实现并单测；**`记录`/`回溯` 未做**；每条命令：本地执行结果与预期一致；不调模型；失败给明确提示或回落 |
| FR-10 | **自进化闭环**：轨迹记录 → 聚类/候选 → 主模型起草 recipe/script + 回放测试 → 用户确认 → 启用 → 统计/负反馈 → 禁用/回滚；支持用户私人术语映射 | Host+模型 | P2 | 3 条模拟轨迹 → `suggest` 给出候选；`propose` 生成草稿+测试；`approve` 后同输入本地命中；模拟“不对”自动/手动禁用；回滚恢复 |
| FR-11 | **可观测/工具**：`sudoku_fast_think`（status/explain/log/recipes/suggest/propose/approve/reject/disable/rollback/selftest）；HTTP `/sudoku-board/fast`、`/selftest`、`/manifest`；日志/轨迹文件 | Host | P1 部分 ✅ | 已实现 status/explain/log/enable/disable + `fast-think-log.jsonl` + `/sudoku-fast-think on|off|status`；**recipes/suggest/propose/approve/rollback/selftest 与 HTTP 观测端点未做** |
| FR-12 | **安全/剧透/回退**：不输出完整解；不自动启用未审批脚本；脚本在沙箱内无网络/无 fs/超时；不改仓库；失败不改状态；用户可随时停/撤销 | 全层 | P0–P2 | 反向测试：脚本访问 fs/网络被拒；完整解不出现在回复/日志；越权/坏 ops 拒绝；回滚/禁用有效 |
| FR-13 | **多题/多端/并发**：classic + chaos 都可用（先 Mefr 后 MaEw）；会话内有效；卡片/侧栏/引用不串题；引用 stateId 与 puzzle 校验；新旧 tag 兼容 | Host | P0/P1 | 跨题 tag 拒绝/不误用；多 session 隔离；旧快照/tag/backtrack 全回归 |
| FR-14 | **测试/回归/文档**：单测、快路径 selftest、假 LLM/假流集成、UI 交互、trace 回放；README/skill/guide 同步 | 全层 | P0–P2 | `npm test` **8 文件全过**（2026-12-21 含 classic/vibe/techniques/**fastthink**）；`ui-check` 原检查全过 + 新引用/新卡检查（经典 49/49 + 12 图）；selftest 通过（P1 内建命令/技巧由 `test/fastthink.test.mjs` 覆盖；`selftest` 动作/HTTP 未做） |

### 2.4 非功能需求

- **延迟**：命中快思考 ≤ ~300ms（本地解析+校验+组卡）；不调模型、不调网络；主路径不因快思考检测明显变慢。
- **确定性/可回放**：同一盘面 + 选区 + 文本 + 配方版本 → 同一 ops/结果；配方/脚本带版本/哈希；轨迹可回放测试。
- **隐私**：盘面、轨迹、学到的脚本/术语只存本机 `~/.dsh/state/sudoku-board/`；不自动写仓库、不上传；可删/可导出。
- **安全**：不泄露完整解；不自动学习/启用；用户明确指令才改盘；一切改动可撤销/回溯；脚本沙箱无网络/无文件/限时。
- **兼容**：现有快照/`@id#stateId:purpose` tag/`backtrack`/侧栏/置顶/暗色/UI 尺寸不变量全部保持。
- **可维护**：纯函数优先（classify/parse/ops/validate），Host/Client 共享解析规则（不在两端各写一套正则）；guide 与工具描述一致。

### 2.5 明确不做（本轮/本方案）

- 不在卡片里加自动候选/提示/分支/链工作台/笔记面板（用户已否决）。
- 不做独立 App/独立站点；不做以图搜题/OCR。
- 不自动把用户盘面/轨迹/脚本提交到 GitHub；不自动修改插件源码。
- 不把完整解自动填满（除非用户显式“直接做完”，见 §6 待拍板）。
- 不让快思考“猜”自由文本；不做无引用、无命令的大范围自动拦截。
- 不做真正的在线双人/多端实时协作（P0 不做双向 live 同步）。

---

## 3. 需求 × 有相同有不同

### 3.1 与 vibe proof（sokonanoda-lang 现状）逐项对照

| # | 需求维度 | vibe proof 现状 | vibe sudoku 本方案 | 判定 | 设计落点 |
|---|---|---|---|---|---|
| 1 | **产品目标** | 自然语言证明步骤 → 翻 tactic → 内核判卷 → 目标卡推进 | 选区 + 自然语言技巧/操作 → 校验/求解 → 新盘面卡推进 | **同构、不同域** | 都“卡片即状态、每步回卡”；sudoku 回盘面卡 |
| 2 | **输入形态** | 卡片内输入框写一步 + 按钮（提交/提示/换题/反馈） | 多选格子自动插 `[cells@Mefr#stateId]` + 用户在 tag 后写 vibe；另有精确短命令 | **不同** | 新增选区原子引用；不要求卡片加输入框 |
| 3 | **自由文本归属** | 聊天自由文字永远给主模型；证明步骤只从卡片动作 tag 进快路径 | 带选区引用 tag 或精确命令 → 快路径/主模型；其余自由文字 → 主模型 | **同一原则，不同识别** | 引用 tag 是“显式动作”；快路径只吃明确引用/命令/已审批配方 |
| 4 | **状态与回退** | 引擎 `proof_body/stage`；每阶段内核已判；`proof-rewind` | 盘面 marks/stateId + `refs`/`snapshots`；撤销/回溯；用户手改与 AI 写共存 | **不同** | 新卡携带新 state；旧卡保留；`backtrack` 复用 |
| 5 | **判据/真相** | Lean 内核严格 entailed；翻译器只产出候选、不判定 | 规则校验 + 求解器/技巧校验；区分“用户指令”与“推导”；颜色/链/候选色是标注 | **不同** | `apply` 硬校验；推导必须验证；标注不参与规则判定 |
| 6 | **输出** | goal/rejected/note 卡 + 诊断；无工具调用、无工作区写 | 新盘面卡 + 短解释/diff；只读问答不改盘；不泄露完整解 | **不同** | 新卡模式；解释+变更；解保护 |
| 7 | **慢路径** | 主模型处理自由文本/反馈；翻译器是辅助调用 | 主模型 vibe：读 ref/live → 识别技巧 → 验证 → `apply` → 解释；可起草脚本 | **不同** | `sudoku_board apply/reference` + guide |
| 8 | **快路径骨架** | `llm/stream` + `classifyFast`/`decideFast` + 本地引擎；会话开关；辅助调用/工具续步不拦 | 同骨架；本地配方注册表 + 内置命令 + 学到的配方/脚本；选区/技巧参数 | **相同骨架，不同规则** | 独立 `sudoku_fast_think`；独立 session 开关 |
| 9 | **快路径边界** | 固定动作集合（字母/开始/证明动作…）；非步骤/非法不吞 | 精确命令 + 已审批配方；不匹配/不满足前提 → 主模型；内置命令失败 → 明确错误 | **相同原则** | 保守分类；fallback 策略按配方类型 |
| 10 | **自进化** | **无**（翻译器规则/题库靠人改代码；#303 等是人工修 prompt/规则） | 轨迹 → 聚类 → 生成 recipe/script → 回放测试 → 用户批准 → 启用 → 监控/禁用/回滚 | **新增（核心增量）** | §4.6 自进化闭环 |
| 11 | **可观测/自检** | `decisions.jsonl`、`fast_think` 工具、`explain`/`log`、测试 | 同 + 轨迹/配方/建议/审批/沙箱/版本；`/fast`、`/selftest`、`/manifest` | **同 + 扩展** | 独立工具 + HTTP 诊断 + 版本哈希 |
| 12 | **解/剧透** | 无“答案泄露”问题（证明步骤即答案） | 有私存求解能力/完整解；必须默认只给下一步/解释，禁止输出完整解 | **不同（新增约束）** | solver 内部；输出策略；测试反向断言 |
| 13 | **并发/多端** | 无并发编辑；状态只在引擎 | 卡片/侧栏/选区/Agent/快路径都可能写；需一致性/冲突处理 | **不同** | P0 以“新卡携带状态”规避双向同步；P1 再做侧栏镜像/实时 |
| 14 | **UI 约束** | 卡片流式渲染、按钮手感、卡片不跳 | 盘面尺寸/工具条 4 行/置顶不变量；自动引用不挤动盘面/不抢焦点异常 | **不同** | 引用插入单独测试；不新增面板 |
| 15 | **数据/隐私** | 用户目录；不写仓库；不写工作区 | 同；轨迹/脚本/术语本地；不自动入仓 | **相同** | `~/.dsh/state/sudoku-board/{refs,fast}` |

**一句话总结**：`vibe proof` 教给我们的不是“把证明题翻译成 sudoku”，而是 **“卡片即状态 + 显式引用/动作进入快路径 + 真判据才改状态 + 自由文本归主模型 + 保守回落 + 可观测自检”**；而 sudoku 需要自己解的是 **“选区引用协议、盘面 ops 与校验、结果落地（新卡）、技巧脚本/自进化的批准与安全”**。

### 3.2 借鉴矩阵（sokonanoda / chess-class / 当前 sudoku）

| 来源 | 直接借鉴 | 不照搬/需改造 |
|---|---|---|
| **sokonanoda vibe proof** | `llm/stream` 用户回合拦截；classify→decide→execute 分层；会话开关；失败/非命中回落；做题回合不回落（写操作同理）；单状态源；`*_fast_think` 工具（status/explain/log/enable/disable）；日志/自检；无工具调用、只回卡片；辅助调用/工具续步守卫 | proof 题面/引擎/翻译器/`proof-*` 状态；卡片内输入框（sudoku 用引用 tag + 聊天框）；“默认关闭”是否沿用需拍板；证明的严格 entailed 判据（sudoku 是规则/求解/标注混合） |
| **chess-class** | 选格 → 原子 quote（`[内容@盘面]`）；只插 tag、不自动发送；tag 自带盘面编号；快判只做高置信度、其余交模型；`/api/fast`、`/api/selftest`、`FAST_PATH_REV` + manifest；`insertQuote` 的 quote/summary 用法 | quiz 预烤答案/选择题/进度落盘；棋盘专用规则；固定动作集合（sudoku 要可扩展配方/脚本） |
| **当前 sudoku-board** | 基础编辑/多选/自动高亮/自动清候选/显式链；`validateSnapshot`/`lint`/`backtrack`；快照/tag/`current-card`/侧栏 live；guide + 工具；`ui-check` harness；暗色/置顶/响应式不变量 | 只读工具需加 `apply/reference`；卡与侧栏 live 不统一需补；`@id#stateId:purpose` 标签与“选区引用”并存需在 guide/解析里区分 |

### 3.3 相同点清单（可直接做成共用约定）

1. **快路径只在用户回合起点拦截**；工具续步、辅助调用、空文本、停止信号一律不拦。
2. **显式入口**：只有“带选区引用 tag”、“精确命令/已审批配方”才可能本地处理；其余 → 主模型。
3. **判定在本地**：规则/求解器/技巧校验（proof 的内核位置由 board validator + solver 占据）。
4. **失败不造假**：未命中/不满足前提/异常 → 回落主模型或明确错误；不写半截状态。
5. **单一状态源 + 可回退**：新卡/refs/snapshots；不允许快路径有第二套隐藏状态。
6. **回复轻**：无“好的/收到”客套、无多余工具行；正文简短 +（有变更）新卡。
7. **数据在用户目录，不进仓库/不写工作区**。
8. **可观测/自检**：决策日志、`explain`、selftest、版本哈希。
9. **卡片是主界面**：不引入独立 app；复杂 UI 不回流卡片。

### 3.4 不同点清单（必须特化，别硬套 proof）

1. **输入**：sudoku 是“选区引用 + 自由文本”（多选 2+ 格），不是“卡片内单步文本框”；读取选区是语义的一部分（“这些格”）。
2. **状态**：二维盘面 + 候选/标注/快照；用户手改与 AI 写交替；状态随卡片/引用走。
3. **判据**：没有 Lean 内核；有的是规则校验、求解器、技巧模式验证。**用户指令 ≠ 逻辑推导**：用户可要求任意标注/假设，硬约束仅结构/给定/冲突；AI 推导的排除/落子必须有依据；失效候选只是 warning；技巧名不轻信（必须验）。
4. **输出**：新盘面卡（或只读文字），不是 goal/rejected 卡；要处理“盘面变/不变”、diff、新 stateId、选区失效。
5. **“vibe”的内容更宽**：技巧识别（三剑鱼/三数对）、解释、检查、批量标注、假设、求下一步；proof 核心是“翻译一步”。
6. **自进化是新增**：proof 没有从轨迹学习；sudoku 要从用户说法/技巧/选区/ops 中沉淀配方与脚本，需要接受度信号、回放测试、审批、沙箱、负反馈/回滚。
7. **解泄露**：sudoku 必须抑制完整解输出；proof 无此约束。
8. **并发/UI**：sudoku 有卡片/侧栏/自动引用注入/置顶/移动端等不变量；proof 卡片交互更单一。

---

## 4. 设计

### 4.1 总体形态（一次 vibe 的完整旅程）

```text
用户在多选模式选中 r3c1,r3c2,r3c3（或拖框选中）
        │  选择稳定 250ms（有正文/已发送则不再改）
        ▼
输入框自动出现原子引用： [r3c1,r3c2,r3c3@Mefr#ceb80375]
        │  不自动发送；用户可在后面打字；退格整块删除
        ▼
用户输入：使用三剑鱼、组成了三数对（排除其它格子候选数）  → 发送
        │
        ├── 快思考匹配（精确命令/已启用配方/已固化技巧脚本）──命中──► 本地执行（校验→ops→新卡/短答）
        │                                                                不调模型
        └── 未命中 ─► 主模型（vibe sudoku）
                        读 reference（ceb80375 的盘面 + 选区）
                        → 验证技巧/推理
                        → 不成立：文字说明，不改盘
                        → 成立：sudoku_board.apply(ops) → 新 stateId + 新卡
                        → 回复：简短理由 + 新盘面卡（最新卡）
                        → 记录 trace（文本/选区/技巧/ops/结果）
```

**回复形态**：有盘面变更 → 一句/几句解释 + `sudoku-board` fence 新卡；仅问答/提示 → 纯文本（或加标注时新卡）；不输出完整解。

**用户的日常**：在最新卡上继续编辑/多选；旧卡留在历史里可回溯；右侧栏作为镜像（P0 刷新可见，P1 可自动跟随）。

### 4.2 引用协议：选择 → tag → vibe

#### 4.2.1 tag 语法

推荐（与 chess `[Nf6@p1osn]` 同构）：

```text
[<cells>@<boardTag>]          例：[r3c1,r3c2,r3c3@Mefr#ceb80375]
[<cell>@<boardTag>]           单格（可选）：[r5c9@Mefr#ceb80375]
[@<boardTag>]                 整盘（无选区）
```

- `<boardTag>` 复用现有 `@<puzzle>#<stateId>`（`stateId` 是当前编辑 marks 的 8 位哈希）。
- 选区 cells 用 `rNcM`，升序去重，逗号分隔；不在盘面上的格丢弃。
- 经 `insertQuote` 发送时，消息里可能以 Markdown blockquote 包裹（`> [r3c1,...@Mefr#...]`）；解析器/guide 都接受可选的 `> ` 前缀。
- **与现有 tag 并存**：`@Mefr#<stateId>:record|analyze|hint` 不变（记录/分析/提示按钮）；`[cells@Mefr#<stateId>]` 是“vibe 选区引用”。guide 要明确区分；现有 `normalizeStateId` 的正则锚定结尾（`/#([0-9a-f]{8})(?::(record|analyze|hint))?$/`），提取不了方括号里的 stateId → 需要新增 `parseVibeRef`（提取 cells + puzzle/stateId + rest），`sudoku_board`/guide 以它为准，现有 `@…` tag 的解析保持不变。
- 若用户手打 `@Mefr#<stateId>` + 文本（无选区）也接受为“整盘 vibe 引用”，走同一解析；没有 tag 的精确短命令按“当前 live 盘面”执行。

#### 4.2.2 什么时候自动插入 / 更新

- **触发**：多选稳定（≥2 格；拖框/长按/Ctrl/Shift/多选开关都算），400ms 防抖后插入；单格不自动插（避免每次点格都污染输入框）；如需要单格引用，提供显式“引用”按钮/快捷键（P1，可先手打坐标）。
- **插入**：作为原子 quote（优先 `inputActions.insertQuote(rawTag, summary)`，summary 如 `3 格 · r3c1,r3c2,r3c3` / `Mefr#ceb80375`）；失败退化为 `insertText` / `addReferences`；追加一个空格并把光标放到后面，**不自动发送**。
- **更新规则**：
  1. 输入框里只有 auto quote（无用户正文）时，选区/盘面变化 → 更新/替换该 quote（或移除后重插），保持一个引用；
  2. 用户已经在后面打了正文 → **不静默改引用**（意义的锚点已定）；用户改选/改盘后再输入时，由用户决定删旧引用/重选（或提示“引用已过期，重新选择可更新”）；
  3. 用户手动删除引用 → 本次选择不再自动重插（直到下一次新的选择）；
  4. 一次只维护一个“自动引用”；用户自己插的其它 tag 不动。
- **宿主能力**：卡片与右侧栏都要能插到当前会话 composer。卡片已有 `inputActions`；右侧栏通过 `sessions.binding(sessionId)` + `conversation.input.for` 解析（与 `insertBoardTagFor` 同路），补一个 `insertSelectionQuoteFor` 帮助函数。
- **实现注意**：`insertQuote` 的 quote 是文本块引用，是否支持原地替换需要 spike；若 DSH 无“按 id 替换 quote”的 API，则 P0 用“只在无正文时 `setDraft` 替换/或者直接追加新 quote”，保证不破坏已有正文；测试必须覆盖“有正文时选择变化不篡改输入”。

#### 4.2.3 选区引用时保存什么

- 自动引用产生时调用 `POST /sudoku-board/reference`：
  ```json
  { "stateId": "ceb80375", "puzzle": "Mefr", "selection": ["r3c1","r3c2","r3c3"],
    "state": { ...完整 live state: values/candidates/colors/fills/borders/links/candColors/variant/givens... } }
  ```
  写 `~/.dsh/state/sudoku-board/references/<stateId>.json`（幂等 upsert，LRU 上限如 200；**不写 history、不参与 backtrack**；若同 stateId 已有 snapshot 可复用/仍保存 reference 以免污染）。
- 解析顺序：`reference` → `snapshot` → `sidebar/live`（仅当 stateId 匹配）；拿不到 → 明确错误（“引用对应的盘面已过期/未保存，请重新选格”）。
- 这样即使发消息前盘面又改了、刷新了、或切换了卡，`ceb80375` 仍指向用户当初选格时看到的那一盘。

### 4.3 状态模型与结果落地

#### 4.3.1 目标状态源

| 数据 | 内容 | 写入者 | 说明 |
|---|---|---|---|
| `current-card.json` | 基准卡（几何/题面/givens/seed/values/candidates…） | Host / `apply` / `backtrack` / POST | 现有 |
| `snapshots/<stateId>.json` | 记录/分析/提示快照 | tag 按钮 | 现有；backtrack 只扫这些 |
| `references/<stateId>.json` | 选区引用时刻的盘面 + selection | 自动引用 | 新增；不进回溯 |
| `sidebar.json` / `sidebar-<session>.json` | 右栏 live 状态 | 右栏实时同步 | 现有 |
| `live`（新增或复用 `sidebar` 加 `source/updatedAt`） | “当前盘面”（最新卡或侧栏最近一次） | 最新卡单向同步 / 侧栏 | 供无 tag 命令/主模型读“当前”；按 session+puzzle 隔离 |
| `fast/*` | traces / recipes / scripts / settings | 快路径 | 见 §4.6 |
| `current-card` 与 `sidebar` 镜像 | `apply` 后可写 | Host | 让刷新后的侧栏看到新盘（P0 可选） |

> **P0 关键取舍：结果落地用“新卡片”**（详见 §4.3.2）。因此不需要 Host→浏览器推送/双向同步；浏览器发起的引用/草稿仍走现有路径；`apply` 只负责产生新卡 + ref + 镜像文件。

#### 4.3.2 结果落地：方案 A（推荐 P0）vs 方案 B（P1）

| | **A. 新盘面卡（card-carried state）** | **B. 原地更新** |
|---|---|---|
| 形态 | 每次有盘面变更的 vibe 回复 = 解释 + 新 `sudoku-board` 卡（最新卡）；旧卡留历史 | 当前卡/侧栏直接刷新为新状态，不产生新卡 |
| 状态源 | 新卡带新 state；Host 存 reference/snapshot；`stateId` 变化 | Host `live` 为唯一真相；客户端订阅（轮询/SSE） |
| 工程 | 复用 fence/卡片/backtrack；无双向同步、无冲突合并；与 proof “每步回卡”同构 | 需要 Host→Client 推送、冲突/草稿/选区/置顶/侧栏镜像；改动大、风险高 |
| UX | 聊天里多一张大卡；用户在新卡上继续；旧卡可回看/回溯 | 聊天干净、原地继续；但需要解决“正在编辑时被远端覆盖”的体验 |
| P0/P1 | **P0 推荐**；先验证 Vibe/选区引用/apply/快思考闭环 | **P1** 可选优化；在同一状态模型上增加轮询/推送与冲突策略 |

**推荐路径**：P0 先用 A 跑通端到端（用户多选 → tag → vibe → 新卡 → 继续），同时把 `apply` 的 state 写到 `references` + `current-card` + `sidebar.json`，保证刷新后右侧栏/新卡都能看到；P1 再评估“原地更新/侧栏自动跟随”（`GET /live?since=rev` 轮询或 SSE；与卡片草稿/选区冲突策略）——不在 P0 引入双向 live 同步的复杂度。

#### 4.3.3 最新卡的单向同步（无 tag 命令 / “当前盘面”）

- 用户可能不发选区引用，直接说“全标候选”“下一步”“填 r5c9=5”。这时需要知道“当前盘面”：
  - 最新卡在编辑时（debounce ~500ms/关键操作后）把 `{stateId,puzzle,state,updatedAt,source:'card'}` POST `/sudoku-board/live`；侧栏已有 live 同步（追加 `source:'sidebar'`）。
  - `sudoku_board({action:"live"})` 返回当前 session 最近的 live（card > sidebar，或按时间）；`apply` 无显式 base 时用 live 的 stateId/state。
  - 引用优先：带 `[cells@board]` 时只以引用/reference 为准，不被 live 覆盖。
- 旧卡不参与 live 同步（只有最新卡/聚焦卡写）；避免旧卡草稿覆盖当前盘。切到另一题（MaEw/Mefr）时按 puzzle 隔离 live。
- 结果写新卡后，新卡挂载即同步为 live；侧栏镜像通过写 `sidebar.json`/`current-card` 更新（P0 刷新可见）。

### 4.4 Vibe 慢路径（主模型）

#### 4.4.1 工具改动

`sudoku_board` 保留现有 action，新增：

- `action: "reference"` `{id}`：返回 `references/<stateId>`（或 snapshot/live 兜底），含 `state`、`selection`、`puzzle`、`stateId`、`source`；缺失给明确错误。
- `action: "apply"`：
  ```json
  {
    "action": "apply",
    "base": "ceb80375",        // 可选；stateId 或 "latest"/"live"；默认引用/live
    "ops": [ ... ],
    "meta": { "intent": "eliminate", "technique": "swordfish", "label": "三剑鱼/三数对", "selection": ["r3c1","r3c2","r3c3"] },
    "dryRun": false
  }
  ```
  校验 → 生成新 state（新 stateId）→ 保存 reference/current-card/sidebar 镜像 → 返回：
  ```json
  {
    "ok": true, "baseStateId": "ceb80375", "stateId": "ab12cd34",
    "card": { ...新 card spec... }, "cardFence": "```sudoku-board\n{...}\n```",
    "diff": { "filled": ["r5c9=5"], "candidatesRemoved": [["r2c4",5]], "candidatesAdded": [], "notes": [...] },
    "warnings": ["r7c2 的候选 4 与已填 r7c3=4 冲突"],
    "errors": []
  }
  ```
  - 有 `errors` → 不写任何状态（`ok:false`）；`warnings` 不阻断（除非显式 `strict`）。
  - `meta` 是给自进化用的结构化标签（技法/意图/选区/用户术语），不参与判定；agent 应尽量填。
  - `cardFence` 可直接由模型原样贴入回复；guide 要求：有盘面变化时把 `card` 放进 `sudoku-board` fence 回复，不重复手写 81 格数据。
  - 成功后 `latest`/`history` 是否更新？建议 `apply` 写 reference + current-card/sidebar，但**不**自动成为 `@…:record`（不污染回溯列表）；若用户随后点记录，再按正常快照流程存。回退：`backtrack` 仍以 record/analyze/hint 快照为准；vibe 自己的回退用专门的 `undo`（见 4.5/4.6）或 `references` 里上一好状态。需要明确“撤销”目标（见 §6）。
- 既有 action 不变；guide 补充：带 `[cells@Mefr#stateId]` 选区引用时，**先 `reference` 再推理**；不要用 sidebar 覆盖 snapshot/ref 的权威；用户说“这些格”时以选区为准。

#### 4.4.2 ops DSL（首批）

| op | 参数 | 语义 / 校验 |
|---|---|---|
| `fill` | `cell`, `digit` | 填数；给定格报错；自动清该格候选 + 同行/列/宫（混沌行/列/同色区）该数字候选（与编辑器 `fill` 同语义）；重复值→error |
| `clearFill` | `cell`（可数组） | 清填数（给定报错，候选不动） |
| `candidate` | `cell`, `digit`, `on`（默认 true） | 加/删候选；已填格先? 与编辑器一致：填数格可转候选；校验 1–9；删除不存在→no-op/警告 |
| `removeCandidates` | `cells`, `digits` | 只删这些格的这些候选（不动填数）；删除不存在的候选 → 忽略/警告 |
| `clearCell` | `cells` | 清填数 + 候选（给定格报错；等价编辑器“清空”语义） |
| `color` | `cell`(s), `color`（名字/''） | 格子着色；经典/混沌自由标注；名字必须在色板 |
| `candColor` | `cell`, `digit`, `color` | 候选着色；颜色名/'' 清除 |
| `link` | `from{digit,cell}`, `to{digit,cell}`, `kind` auto/strong/weak | 候选端点链；自动/显式；校验同编辑器（peer、共轭/双值格、去重） |
| `clearLinks` | — | 清链（可带 cells 删除端点） |
| `autoCandidates` | `mode`: fill（只补空格）/ replace（重算全部空格） | 按当前已填数字生成合法候选；**确定性由规则生成**，不是猜测；`replace` 会覆盖手工候选 → 必须显式选择并返回警告 |
| `cleanCandidates` | — | 删除与已填数字冲突的候选、已填格上的候选；保留合法但“不完整”的候选；链/候选色同步剪枝 |
| `clearSelection`? | — | 不改盘；选区由新卡不保留或重置 |
| `assume`?（P2） | `cell`, `digit`, `scope` | 假设分支：不进正式盘，生成 `hypothesis` 卡/不写 state；P2 再定义 |

- **校验矩阵**（`apply` 的 `validate`）：
  - 硬错误（不落盘）：经典给定被改/被清；单元格/数字/颜色/链参数非法；填数后同一行/列/宫出现重复（经典）；混沌：和值/区域/颜色组规则（若当前盘已完整/可判）；同一步 ops 自相矛盾（如对同一格既 fill 又 clear）。
  - 软警告（可落盘，返回 `warnings`）：候选与已填 digit 冲突（失效候选，用户可能故意保留）；候选缺失/覆盖不全；链端点候选被同时删除；预测“下一步”找不到简单步骤等（不落盘的情况）。
  - 标注（颜色/候选色/链）：不参与规则对错（与现有 Host 校验一致），只校验形状/范围。
  - **推导与指令分开**：`meta.intent = 'user-edit'`（用户明说“填/删/标成…”）时只做硬校验；`meta.intent = 'deduce'/'technique'` 时 agent 应先验证逻辑（如 Swordfish 模式、唯一余数、隐藏单数）再 `apply`；`apply` 可选 `verify: 'technique'` 让 Host 调本地技巧脚本复核（P2 用学到的脚本；P0 靠 agent + 规则/求解器）。P0 先要求 agent 在推理中验证并在回复里给依据；Host 负责结构校验 + 回归。
  - `strict:true` 时 warnings 也阻断（默认 false）。

#### 4.4.3 主模型工作流（写进 `sudoku-board:guide`）

1. 若用户消息含 `[cells@Mefr#stateId]`：解析选区 + stateId → `sudoku_board({action:"reference", id})`；**不要**用 sidebar/live 替代（除非用户说“现在盘面”）。
2. 若含 `@Mefr#stateId:purpose`（记录/分析/提示）：沿用既有 analyze/hint/record 规则（快照为准）。
3. 理解文本：技巧名（三剑鱼/三数对/X-Wing…）、坐标、候选、动作（排除/填/删/标/解释/检查/假设）。不确定时先问一句或只解释不改盘。
4. 推导：用本地求解器/技巧验证（必要可调用工作区 `solver`/脚本；P0 可由 agent 心算 + 明确写依据；P2 由技巧 script 验证）；**不泄露完整解**。
5. 需改盘：`sudoku_board({action:"apply", base: stateId, ops, meta})`；返回 `card`/`cardFence`；回复 = 简短理由（技巧/排除依据/差异）+ 新卡 fence；如果 `warnings` 中有用户该知道的，简短提一句。
6. 不需要改盘：文字回答（可建议“要我把这些排除应用吗？”）；若用户要求标注（颜色/链/候选色），这些也是盘面变化 → `apply` + 新卡。
7. 失败：`apply` 报错/无变化 → 说明原因，不改盘；**不要**用手改新卡数据绕过（新卡由 Host 生成）。
8. 记录 trace：`apply` 自动记；纯回答由 Host 的 user-turn log 记录（至少 text/selection/stateId）供 `suggest` 分析。

#### 4.4.4 例子：用户原话走一遍

```text
> [r3c1,r3c2,r3c3@Mefr#ceb80375]
使用三剑鱼、组成了三数对（排除其它格子候选数）
```

- 主模型：读 `reference(ceb80375)`；选区 `r3c1,r3c2,r3c3`；读当前候选。
- 验证“三剑鱼/三数对”到底指哪个技巧（用户术语；必要时按候选结构匹配）：例如检查某数字在三行/三列中是否恰好占三格形成鱼，或某三格是否构成三数对；**若不成立**，回复“r3c2 的候选 7 还出现在 r8c2，三剑鱼不成立”，不改盘。
- 成立：`apply` 删除应排除的候选（如 `candidate(cell, digit, on:false)` × N），可同时给技巧格加 `candColor` 标注（例如红/蓝）帮助用户看；返回新卡 + 解释“排除 r2c4≠5、r5c5≠5（三剑鱼成立：…）”。
- 用户看到新卡；若想回退，说“撤销/不对”；这个 turn 的 trace 记录 `technique: swordfish`、`selection`、`ops`。
- 重复 N 次后：`suggest` 给出“三剑鱼/三数对”候选；用户说“固化” → 生成/启用技巧脚本；下次同样输入命中快路径：本地校验 + 排除 + 新卡 + 一行依据，不调主模型。

### 4.5 快思考（本地）

> **实现状态（2026-12-21 晚）**：P1 内置快路径已接线，实际实现见 `lib/fast-think.mjs` + `index.js`（`llm/stream` hook、`/sudoku-fast-think`、`sudoku_fast_think`、`fast-think-sessions.json`/`fast-think-log.jsonl`）与 [`docs/product-fast-think-architecture.md`](product-fast-think-architecture.md) §4；本节为设计原文，与实现的差异（默认自动开启策略、`记录`/`回溯` 未做、P2 未做）以 §0.1 与产品文档为准。
#### 4.5.1 拦截与分类

- **拦截点**：`sudoku-board/index.js` 里 `ctx.on('llm/stream', ...)`（与 sokonanoda/chess 同款），只在：
  - 插件启用；session 开启快思考（默认策略见 §6）；请求是 agent-loop 用户回合（`purpose` 空、messages 末条为 user、非工具续步、非辅助调用）；`options.sessionId` 有值；
  - 命中 `classifySudokuFast` 才接管；否则 `yield* next()`。
- **分类输入**：`{text, ref?:{cells, boardId, stateId}, liveState?, sessionId}`。纯函数：
  1. `parseVibeRef(text)`：抽 `[cells@board]`（可含 `>` 前缀/多 tag/空格），返回 `{cells, puzzle, stateId, rest}`；`rest` 为去掉引用后的正文；无引用时 `rest=text`。
  2. `classifyCommand(rest)`：精确命令/正则（全标候选、清理候选、填 r5c9=5、下一步/提示、撤销/回到上一步、检查、记录、回溯、删除所选候选 X、把所选染成绿…）。仅匹配高置信度短句或固定句式；长句/问句/带“为什么/怎么/讲一下/假设”等 → 不匹配。
  3. `matchRecipe(rest, selection, state)`：已启用 recipe/script 的 triggers（用户术语/别名）+ 选区/盘面前提。
  4. 无命中 → `null`（主模型）。
- **防护**：不拦辅助调用（`purpose` 非空）/tool 续步；不拦正在生成中的助手消息；用户取消信号优先；异常一律 fallback（除非是内置写命令校验失败 → 明确错误回复，不调模型）。
- **与其它快路径共存**：sokonanoda 快路径只匹配课程消息，sudoku 只匹配 sudoku 引用/命令；两者都应快速 `return next()` 给对方；在真实测试中验证同一 session 内两类消息互不误拦（或按插件顺序；若冲突，各自检查引用/状态是否匹配）。
- **开关**：`/sudoku-fast-think on|off|status`（按 session 持久化；默认建议见 §6）；`sudoku_fast_think({action:'enable'|'disable'})` 供模型在用户要求时切换。

#### 4.5.2 内置命令（P1，先 5–8 条）

| 输入（示例） | 规则 | 行为 | 失败 |
|---|---|---|---|
| `全标候选` / `补全候选` | `command:auto-candidates` | 按当前盘已填数字生成合法候选（不覆盖已有标注？策略：`fill` 只补空缺格 / `replace` 重算；默认补空 + 删除失效；规则在 recipe 里写清）→ 新卡 | 无盘 → 提示 |
| `清理失效候选` / `清掉冲突候选` | `command:clean-candidates` | 删除与已填冲突/已填格上的候选、链/候选色剪枝 → 新卡（若变了） | 无变化 → 短答 |
| `填 r5c9=5` / `r5c9=5` | `command:fill` | 解析单格/多格 `rNcM=数字`；校验给定/重复；应用（自动清同行列宫候选）→ 新卡 | 冲突/给定/格式错 → 解释，不改盘 |
| `删除所选候选 3`（带选区 tag） | `command:remove-candidate` | 选区格删除候选 digit（可多个：`3、5`）→ 新卡 | 不存在/无选区 → 提示/回落 |
| `撤销` / `回到上一步` | `command:undo` | 回到本次 vibe 前/上一张好卡（基于 turn 记录的 pre-state/ref；见 §4.6.2）→ 新卡 | 无可撤销 → 提示 |
| `下一步` / `提示`（P1 第二批） | `command:next-step` | 本地 solver 找唯一余数/隐藏单数（只给一步）→ 文字 + 可选标注新卡；**不直接填**（除非用户说“填上/落子”） | 无简单步骤 → 回落主模型或短答“本地只会单数，交给模型” |
| `检查` / `校验`（P1 第二批） | `command:check` | 规则校验/候选失效/重复汇总 → 文字/小卡；不改盘 | — |
| `记录` / `回溯`（P1 第二批） | 复用 tag/backtrack | 记录当前盘/回溯最近好盘 | — |

> 上述“填/删除候选”是**写命令**：校验失败不回落模型（避免模型重试出歧义），直接本地说明；`下一步` 只读且非确定，找不到可回落模型。

#### 4.5.3 已学习配方/脚本

- **配方（recipe，声明式，P2 先行）**：
  ```json
  {
    "id": "fill-cell",
    "kind": "recipe",
    "status": "enabled",
    "triggers": ["填 {cell}={digit}", "把 {cell} 填成 {digit}", "{cell}={digit}"],
    "requiresSelection": false,
    "params": { "cell": "r[1-9]c[1-9]", "digit": "[1-9]" },
    "ops": [{ "op": "fill", "cell": "{cell}", "digit": "{digit}" }],
    "verify": "hard",
    "fallback": "model"
  }
  ```
  - 参数抽取（正则/模板）→ ops 模板 → 校验 → 执行；不需要代码。
  - 适合：填数、删除所选候选、着色、候选色、给所选格加/删候选、批量清候选、记录/回溯等。
- **技巧脚本（script，P2/P3）**：用于“技巧名 + 选区 + 盘面 → 排除/落子”的复杂模式（三剑鱼/三数对等），见 §4.6.4。
- **匹配顺序**：内置命令 → 用户已批准且已启用的配方（按 specificity/触发长度/优先级）→ 技巧脚本；有多个候选时选最具体（最长匹配/requiresSelection 优先）；若结果不唯一/有歧义 → 回落主模型。
- **失败策略**：
  - 内置写命令：前提不满足 → 本地解释错误（不调模型）。
  - 已学配方（写）：前提不满足（如模式校验失败）→ 默认 **回落主模型**（让模型解释为什么/换种方式）；若脚本内部报错/超时 → 记录错误、降级统计、回落主模型。
  - 已学只读配方（如提示）：找不到 → 回落主模型。
  - 连续失败/负反馈超阈值 → 自动禁用并在 `status` 标出；用户可重新启用或回滚版本。

#### 4.5.4 回复与来源

- 命中快路径：直接 `yield` 普通 assistant 文本（含可选新卡 fence）；**无 tool call**；不写客套；可带一行极短来源：“（快思考·三剑鱼）”/“（本地·全标候选）”。是否显示由策略决定；建议对**学到的配方/脚本**显示来源，内置命令可用“（快思考）”。
- 记录 `decisions.jsonl`：`{ts, sessionId, mode:'fast', rule, recipeId?, ms, chars, stateIdBefore/After, fallback, why}`；未命中但被分类为“疑似快路径候选”时记 `mode:'fallback'`（用于后续 learning，如“下一步”本地不会 → 模型）。
- 错误/异常：`fallback` 记录；主模型回复照常；不向用户暴露堆栈。

### 4.6 自进化闭环

#### 4.6.1 循环

```text
vibe turn（主模型）──► trace（文本/选区/技巧标签/ops/前后 stateId/耗时/结果）
       ▲                                    │
       │                                    ▼
  用户批准/否决 ◄── 建议（suggest） ◄── 聚类：重复说法/技巧 + 稳定 ops 模式
       │                                    │
       ▼                                    ▼
  recipe/script 草稿 + 回放测试（traces/反例） ──► 用户确认 ──► 启用（快路径）
       ▲                                                            │
       └──── 监控：命中率/失败/负反馈（“不对/撤销”）──► 降级/禁用/回滚 ┘
```

#### 4.6.2 轨迹（trace）记录

**来源**

1. `apply` 调用：`baseStateId`, `stateId`, `ops`, `diff`, `meta`（intent/technique/selection），`userText`（Host 在 `llm/stream` 记住的该 session 最近一条用户文本）、`selection`（从引用 tag 解析或 meta）、`model: 'main'`。
2. 快路径执行：`rule/recipeId`, `mode:'fast'|'fallback'`, `why`, `ms`。
3. 纯回答（不改盘）：user-turn 文本 + 引用/选区 + stateId（无 ops）；用于发现“下一步/提示/解释”类重复。
4. 用户反馈/撤销：下一个用户轮（“不对/撤销/回到上一步”/`undo`/`backtrack`）或手动改盘；标记上一条 trace 的 `accepted`/`undo`。

**存储**：`~/.dsh/state/sudoku-board/fast/traces.jsonl`（追加，轮转/上限如 2000 条；大 state 存 stateId + 差异，完整盘面在 refs/snapshots 里按 stateId 取；必要时存轻量 hash/候选快照）。**用户目录、不自动入仓、可清空/导出。**

**trace 字段（示例）**

```json
{
  "id": "t-20261220-...",
  "ts": "2026-12-20T15:30:00.000Z",
  "sessionId": "...", "puzzle": "Mefr", "variant": "classic",
  "userText": "使用三剑鱼、组成了三数对（排除其它格子候选数）",
  "ref": { "stateId": "ceb80375", "selection": ["r3c1","r3c2","r3c3"] },
  "route": "slow",
  "intent": "eliminate",
  "technique": "swordfish",
  "techTerms": ["三剑鱼","三数对"],
  "ops": [
    { "op": "candidate", "cell": "r2c4", "digit": 5, "on": false },
    { "op": "candidate", "cell": "r5c5", "digit": 5, "on": false }
  ],
  "preStateId": "ceb80375", "postStateId": "ab12cd34",
  "valid": true, "warnings": [],
  "accepted": true, "undo": "none",
  "latencyMs": 1840,
  "model": "main"
}
```

**接受度**：优先用显式（用户说“对/固化”或下一个动作继续用同一技巧）；隐式：`undo/backtrack`、下一轮手动改回、`accepted:false` 标记。若无法判断，`accepted:null`，不参与正向晋级；负向信号（撤销/手动改回/“不对”）优先。

#### 4.6.3 从轨迹到配方（P2 先行）

- **聚类**：按 `(intent, technique/techTerms 规范化, ops 形状, requiresSelection)` 分组；统计出现次数、不同 state 数、成功率/负反馈。规范化用户文本：去标点/空格、同义词、参数占位（数字/坐标）。
- **候选条件（建议，可配置）**：
  - 重复 ≥ 3 次（不同盘面/不同参数）且成功/接受率 ≥ 80%，无撤销/负反馈；
  - ops 模式可由模板参数化（或可交给脚本从盘面重算）；
  - 触发短语足够具体（不包含“为什么/怎么/如果/假设/可能”等）；
  - 有可回放的测试样例与反例（至少 1 个“不应命中”的反例）。
- **建议展示**：`sudoku_fast_think({action:"suggest"})` 或被问“有什么可以固化”时，给候选：名称、次数、证据（stateId/文本样例）、建议 kind、风险等级；请用户确认（“回复「固化」启用 / 「忽略」”）。
- **批准**：用户明确说“固化/记住/启用” → `approve`；**绝不自动启用**。可先 `shadow`（记录 would-hit 但不接管，需有后续模型结果才能对比；P2 可先只做回放，不搞线上 shadow）。
- **用户术语**：同一技巧用户可能说“三剑鱼/三数对/剑鱼”；术语表 `aliases.json` 记录 `[{term:'三剑鱼', technique:'swordfish'}, ...]`；首次由模型/用户确认；之后快路径按别名触发。新术语也可从 trace 的 `techTerms` 学习。

**配方示例（声明式）**；**技巧脚本建议**：对于“技巧名 + 选区 + 盘面 → 排除"这类，声明式 ops 模板不够（需从当前候选计算），应生成**脚本**：

```json
{
  "id": "swordfish-elim",
  "kind": "script",
  "status": "draft",
  "triggers": ["三剑鱼", "三数对", "剑鱼", "Swordfish"],
  "requiresSelection": true,
  "source": "scripts/swordfish-elim.mjs",
  "contract": {
    "input": "{ state, selection, text, helpers }",
    "output": "{ matched: boolean, ops: [...], explanation: string, warnings?: string[] } | null"
  },
  "tests": [
    { "name": "swordfish hits and eliminates", "input": { "stateId": "...", "selection": [...], "text": "使用三剑鱼..." }, "expect": { "matched": true, "ops": [ ... ] } },
    { "name": "not a swordfish -> no ops", "input": { "stateId": "...", "selection": [...], "text": "使用三剑鱼..." }, "expect": { "matched": false } },
    { "name": "off-pattern selection -> no ops", "input": { ... }, "expect": { "matched": false } }
  ],
  "stats": { "hits": 0, "fallbacks": 0, "negatives": 0 },
  "version": 1,
  "approvedBy": "user"
}
```

> 关键：脚本**不能回放历史 ops**（历史盘面不同则错）；必须基于当前 `state + selection` 重新验证模式并计算排除。测试要同时覆盖命中与不命中/异盘面；回放 trace 时用 `preState` 重算并比对 `ops` 等价/结果有效。

#### 4.6.4 技巧脚本沙箱与安全

- **存放**：用户学到的脚本在 `~/.dsh/state/sudoku-board/fast/scripts/`；内置/随插件发布的在插件目录（如 `fast/`）；`manifest.json` 记录版本/哈希/启用状态/测试结果。
- **运行**：独立 worker/子进程；`vm`/受限上下文或 Node 子进程 + `--experimental-permission` 之类的最小权限（具体实现待 spike）；**无网络、无 fs、无 `process`/`require`/`import` 任意模块**；只暴露纯函数 helpers（读 state、候选、peer、单元、验证器、solver 只读、格式化）；超时（如 200ms–1s）；输出必须为 JSON `{matched, ops, explanation, warnings}`；ops 必须再过 `apply` 校验后才能落盘。
- **生成/提交**：主模型通过 `sudoku_fast_think({action:"propose", ...})` 提交草稿（trigger/别名/源码/测试/说明），或写草稿文件再 `test`；Host 写 `drafts/`；`test` 在沙箱跑测试 + 回放样本；通过后进入 `pending-approval`；用户确认才 `approve`（状态 `enabled`，加载进注册表）；`rollback` 回到上一版本或禁用。
- **版本/哈希**：脚本源哈希；`manifest` 报告 loaded vs disk；改动需重载；selftest 对已启用脚本跑测试。
- **不自动入仓**：用户学到的脚本在 state 目录；想沉淀进仓库需用户/开发者显式搬运并走 code review（不自动 commit）。
- **测试/回放**：见 §4.6.3；反例必须包括“不是该技巧”“选区不是该模式”“盘面已变（stateId 变化）”等；`next-step` 类脚本还要断言不输出完整解。

#### 4.6.5 反馈与退役

- 负反馈来源：用户下一条说“不对/错了/撤销/不是这个/回到上一步”；`backtrack`/`undo` 回到该 fast turn 之前；用户手动改回同样 ops；或显式 `sudoku_fast_think({action:'feedback', recipeId, ok:false})`。
- 规则（建议）：单次负反馈 → 记 `negatives+1` 并在 `status` 提示；同配方连续 2 次/负反馈率 > 25%（样本≥4）→ 自动禁用，后续同输入回落主模型；`status`/`suggest` 显示原因；用户可 `enable` 重新启用或 `rollback` 到旧版/删除。
- 正向：命中且未被撤销/继续使用 → `hits+1`；用于统计“省了多少模型调用/耗时”。
- 学习暂停：用户可 `/sudoku-fast-think off` 或 `sudoku_fast_think({action:'disable'})`；全局关闭时只记录 trace（不接管）。

### 4.7 安全、验证与“不剧透”

| 类别 | 规则 |
|---|---|
| **硬校验（拒绝且不落盘）** | 给定格被填/清/改（经典）；非法坐标/数字/颜色/链端点；同一行/列/宫重复填数（经典）；ops 自相矛盾；引用 stateId 不存在/不匹配；脚本输出结构非法；脚本超时/越权 |
| **软警告（可落盘，提示）** | 失效候选（与已填 peer 数字冲突）；候选不全/不在候选表；链/候选色在候选变化后被剪掉；“全标候选”覆盖已有手工候选（默认可选 replace 策略） |
| **自由标注** | 格子颜色（经典/混沌各自语义按既有：经典自由、混沌规则）、候选色、链：不参与规则对错；`apply` 仍校验形状/范围 |
| **用户指令 vs 推导** | 用户明确“填/删/标” → 只做硬校验（以及必要的冲突警告）；AI 推导（技巧/排除/下一步）→ 必须基于当前盘面验证逻辑后再 `apply`；技巧名不轻信；不成立不改盘；无法验证则只解释/给建议 |
| **假设/分支** | P0 不写入正式盘（模型只做口头推演或问用户是否要试试）；P2 若做 `assume`，走独立 `hypothesis` 卡/临时状态，不污染 refs/backtrack；不自动改正式盘 |
| **完整解** | 不在回复中输出未填数字的完整解、不输出“下一步之后的全部答案”；solver 可在内部完整求解用于验证，但输出只限：单步/技巧/被排除候选/解释；快脚本禁止把完整解放入 explanation/ops；用户显式“直接做完/给我答案”是待拍板项（§6），即便允许也应明确确认且不默认 |
| **可回退** | `apply` 保留 `preStateId`/ref；`undo`/`backtrack` 可回；新卡旧卡都在聊天历史；旧卡可继续编辑/回退；`backtrack` 只扫 record/analyze/hint 快照（不被 vibe 引用污染） |
| **权限/隐私** | 不自动写仓库/不自动 commit；轨迹/脚本/术语本机；不向外部发盘面；`GET /sudoku-board/fast` 等本地诊断可关；不把用户盘面写入公开快照（除用户主动点记录） |

### 4.8 可观测与自检（参考 chess/sokonanoda）

- **工具 `sudoku_fast_think`**（模型可调用，也用于用户问“快思考现在会什么/刚才为什么没走”）：
  - `status`：快思考开/关（全局/本 session）、内置命令数、已启用配方/脚本数、最近决策、命中/回落/负反馈统计、待审批建议；
  - `explain` `{text}`：dry-run 解析（tag/选区/命令/匹配 recipe 或 null），含原因；
  - `log` `{limit}`：最近决策；
  - `recipes`：已学/内置列表（状态、触发、统计、版本）；
  - `suggest`：聚类给出候选 + 证据样例；
  - `propose`：把 agent 起草的 recipe/script + 测试写入草稿（不启用）；`test` 跑测试/回放；`approve` / `reject` / `enable` / `disable` / `rollback` / `feedback`；
  - `selftest`：对内置命令 + 已启用配方/脚本跑样例；返回通过数/版本。
- **HTTP 诊断**：`GET /sudoku-board/fast?limit=`（最近决策）、`GET /sudoku-board/selftest`、`GET /sudoku-board/manifest`（loaded/disk 哈希、版本、active recipes、tests、issues）；与 chess 的 `api/fast`/`selftest` 同思路；只本机/同源。
- **日志**：`fast/decisions.jsonl`（fast/fallback/why/ms）、`fast/traces.jsonl`、`fast/errors.log`；上限/轮转。
- **版本**：`FAST_PATH_REV` = 源码内容哈希；manifest 比较运行中与磁盘；测试脚本/README 写清“改完需重载/重启”，并在 selftest 回显版本。
- **UI**：不做新的快思考面板（保持极简）；用户通过对话/工具/接口查看；如需卡片内小标记，仅限“（快思考）”一行，且不改变卡片布局。

### 4.9 数据/工具/文件布局（建议）

**新增/改动文件**

- 插件 Host：`lib/vibe-ref.mjs`（parse/format/ref store）、`lib/ops.mjs`（ops DSL + apply/validate/card 生成；尽量复用既有校验）、`lib/fast-think.mjs`（classify/match/sandbox/recipes/traces/manifest/selftest）、`index.js`（routes/tools/`llm/stream`/commands）、`guide` 更新。
- 插件 Client：`client.js` 选区→quote 自动插入、最新卡 live 单向同步、多选状态防抖、`insertSelectionQuote` 帮助函数；侧栏支持；不改盘面布局/工具条。
- 状态目录：
  ```text
  ~/.dsh/state/sudoku-board/
    snapshots/ latest.json history.jsonl current-card.json sidebar*.json backtrack.json  (现有)
    references/<stateId>.json          # 选区引用 / vibe 可读状态（新增）
    live.json 或 sidebar*.json (source/updatedAt)  # 当前盘（新增字段/文件）
    fast/
      settings.json                    # session 开关、阈值
      traces.jsonl                     # vibe 轨迹
      decisions.jsonl                  # 快路径决策
      suggestions.json                 # 待确认候选
      aliases.json                     # 用户术语/别名
      recipes/<id>.json                # 声明式配方
      scripts/<id>.mjs                 # 已批准技巧脚本
      drafts/                          # 草稿（待审批）
      manifest.json                    # 版本/哈希/启用/测试
  ```
- **`sudoku_board` 工具**：新增 `reference`、`apply`（及可选 `live`）；既有 action 不变；工具描述/guide 更新；返回 `cardFence` 避免模型手写大卡。
- **命令**：`/sudoku-fast-think on|off|status`（或 `/vibe-sudoku-fast on|off`；名称待定），按 session 持久化；`sudo` 不需要。
- **路由**：`POST /sudoku-board/reference`、`POST /sudoku-board/live`、`GET /sudoku-board/reference?id=`、`GET /sudoku-board/live?sessionId=`、`GET /sudoku-board/fast`、`GET /sudoku-board/selftest`、`GET /sudoku-board/manifest`；同源校验；写操作幂等键（stateId）防重。
- **Client 输入 helper**：`insertSelectionQuoteFor(ctx, sessionId, rawTag, summary)`（卡片 + 侧栏共用；优先 `insertQuote`/`addReferences`；失败退 `insertText`/`setDraft`）。

### 4.10 与现有 UI 不变量的关系

- 不新增工具栏/面板/输入框；工具条 4 行、盘面尺寸、置顶浮层、暗色、侧栏 760/420/360、多选拖框等原检查必须继续通过。
- 自动引用影响的是 **composer**（输入框），不是卡片布局；但插入 quote/聚焦要避免把盘面/卡片顶动、避免抢占用户正在输入的光标；输入框已有内容/正在 IME 时不插；选区变化只在“无正文”时更新。
- 新卡回复是普通 `sudoku-board` fence；现有流式/置顶/暗色/大小逻辑沿用；模型/快路径返回的卡片 JSON 必须经过 lint/解析/校验，前端坏卡仍 fail open。
- `ui-check` 新增测试点：多选→quote 内容/原子性/不自动发送/有正文不篡改/删除；卡与侧栏的引用；新卡出现后的置顶/尺寸；禁用快思考时消息走主模型。

---

## 5. 分期与验收

### P0 — Vibe 闭环（选区引用 + reference + apply + 新卡）
**交付**
- 多选自动 quote `[cells@Mefr#stateId]`（含无正文更新/有正文不篡改/删除规则；卡片可用，侧栏尽量）；
- `POST /reference` + `sudoku_board({action:'reference'})`；最新卡→Host live 单向同步；
- `sudoku_board({action:'apply'})`：ops DSL + 校验 + diff + 新卡/cardFence + refs/current-card/sidebar 镜像；
- guide/工具描述：选区引用、apply、新卡回复格式、默认只验证/解释不改盘 vs 明确操作才改盘、不剧透；
- 假 LLM/集成测试：用户原话例（成立→排除+新卡；不成立→不改盘+说明）；`npm test` + `--classic` + 默认 UI 回归。
**验收**：用户在多选 3 格后输入“使用三剑鱼…排除候选”，主模型能读到确切盘面/选区，验证后把排除应用到盘面并回新卡；不成立时不改盘；旧卡/回溯/基础编辑不受影响。

### P1 — 内置快思考 + 诊断
- `llm/stream` 快路径 + `classify/decide` + session 开关（默认策略拍板）；
- 内置命令首批：`全标候选`、`清理失效候选`、`填 rXcY=Z`、`删除所选候选 X`、`撤销/回到上一步`；第二批 `下一步/提示`、`检查`、`记录`、`回溯`；
- `sudoku_fast_think` 工具（status/explain/log/selftest/enable/disable）、`/fast` `/selftest` `/manifest`、决策日志；
- 失败/回落/负反馈处理；假流集成验证“命中不调模型、未命中/续步不拦、关闭不拦”。
**验收**：上述内置命令本地 300ms 级完成并回新卡/短答；不调主模型（日志/计数验证）；未命中正常交给主模型；会话开关生效；旧行为无回归。

### P2 — 自进化：声明式配方 + 回放 + 审批
- trace 记录（apply/快路径/只读/反馈）；`suggest` 聚类；`propose/test/approve/reject/enable/disable/rollback`；
- 声明式配方（填数/删除候选/着色/候选色/清候选/记录等）从轨迹生成 + 测试；别名/用户术语；
- 负反馈自动禁用；`status` 统计；`fastSelfTest` 回放。
**验收**：模拟 3–5 条“删除所选候选 3”“填 r5c9=5”等轨迹 → `suggest` 给出候选 → `approve` 后同输入走本地且结果正确；不同盘面/不满足前提回落主模型；负反馈禁用；回滚有效。

### P3 — 技巧脚本（三剑鱼/三数对试点）+ 沙箱
- 技巧脚本沙箱、生命周期、测试/反例；`swordfish`/`naked-triple`（或用户确认的术语）首个试点；
- 从“三剑鱼/三数对 + 选区”trace 生成/审批/启用；本地验证 + 排除 + 新卡；不成立回落主模型；
- 版本/清单/回滚；selftest；安全审计（无网络/fs/解泄露）；可选原地更新/侧栏实时（方案 B）另评。
**验收**：用户原话示例在固化后本地命中、正确排除、不调模型；异盘面/选区不匹配时回落主模型且不误改盘；脚本越权/超时/完整解测试被拒；禁用后恢复走主模型。

> 建议先做 P0 的“一次真实端到端”（多选 3 格 → tag → 写“三剑鱼…” → 主模型验证 → 新卡），拿到手感后再决定 P1 默认开关与 P2 学习节奏。**不要在 P0 同时做双向 live 同步/自进化脚本**，避免一次引入过多变量。

---

## 6. 需要拍板的问题（带推荐）

1. **结果怎么落地**：A 新盘面卡（推荐 P0；同 proof 每步回卡；工程稳）vs B 原地更新当前卡/侧栏（顺滑但需实时同步/冲突策略，建议 P1）。
2. **选区引用形态与触发**：推荐 `[cells@Mefr#stateId]`（对齐 chess `[Nf6@p1osn]`，原子 quote、不自动发送）；自动插只在多选 ≥2 格且输入框无正文时更新；单格不自动（或加显式“引用”按钮）；右侧栏是否也自动插（建议 P0 卡片先，侧栏 P1）。
3. **快思考默认开关与拦截范围**：推荐 **默认开启（仅在存在数独盘面/引用的会话）**，且只匹配精确命令/已审批配方；其余全交主模型；`/sudoku-fast-think off` 可关。若更保守可沿用 sokonanoda“默认关、需 `/sudoku-fast-think on`”。
4. **自进化批准方式**：推荐“系统建议 → 用户明确说‘固化/记住’才启用”；脚本必须先通过回放测试/反例 + 用户确认；不自动启用、不自动改仓库。用户是否需要“自动启用低风险声明式配方”（不建议）？
5. **“帮你做”的边界**：默认“用户明确要求操作/排除/填数 → 改盘；只是问‘为什么/怎么推’ → 只解释不改盘”；“下一步/提示”本地只给提示不自动填；**“直接做完/给我完整解”** 是否允许（若允许：需显式请求 + 二次确认/不默认、不泄露其他格？）——推荐默认禁止/仅显式确认后逐步做。
6. **首批技巧/术语**：`三剑鱼`、`三数对` 具体指代（Swordfish / Naked Triple / 其他）请确认；首批内置命令与技巧优先级；是否先只做 Mefr 经典，MaEw 混沌后续。
7. **轨道与侧栏**：vibe 主战场是否就是聊天卡片（侧栏保持手编/镜像，P1 再统一 live）；若两边都常用，需要明确谁写 live、如何冲突。
8. **隐私/留存**：轨迹/脚本只存本机 `~/.dsh/state`（推荐）；保留多少条/何时清理；是否允许一键导出；是否允许把成熟技巧脚本经人工 review 入库。

---

## 7. 参考索引

- **sokonanoda-lang（当前）**
  - `dsh/plugins/sokonanoda-dsh/docs/proof-track.md`：§1 原则（单一状态/一个判据/显式动作/聊天自由文字归主模型/穿插默认关闭/不写工作区）；§4 服务层交互（动作协议、提交链路、失败语义）；§8 转证明快速通道；§10.3/10.6/10.8 踩坑（自由文字误吞、按钮自动发送、流式卡片）。
  - `dsh/plugins/sokonanoda-dsh/lib/proof-flow.mjs`：`parseProofAction`/`classifyProofFast`，翻译（`purpose:'proof-translate'`）+ `soko grade` + 卡片。
  - `dsh/plugins/sokonanoda-dsh/index.js`：`decideFast`（约 761 行）、`llm/stream` 快路径（约 1655 行）、`sokonanoda_fast_think`（约 1044 行）、`/sokonanoda-fast-think`（约 1789 行）。
  - `dsh/plugins/sokonanoda-dsh/lib/quiz-proxy.mjs`：`classifyFast`（约 3089 行）、`classifyProofFast`。
  - `dsh/README.md` 178–201：快思考/证明卡/代码题/侧栏面板摘要；`dsh/plugins/sokonanoda-dsh/README.md`。
  - `reports/2026-12-13-proof-track/README.md`：Before/After 真机证据（自由文字被吞→假阶段；After 卡片显式动作、自由文字走主模型、无 autoTag）。
  - 历史 V1：`git show 70d51ec0:dsh/plugins/sokonanoda-dsh/docs/vibe-proof-fastpath.md`；`git log --oneline --all -- dsh/plugins/sokonanoda-dsh/lib/vibe-proof.mjs`；#299 删除（`2a9dd2fc`）。
  - 当前 HEAD：`049c6f41`（2026-12-20）。
- **chess-class**
  - `plugin/docs/FENCE-SPEC.md`：交互（点格 → `[e4]` 插输入框；`[Nf6@p1osn]`；不自动发送）；`quiz` 快判；快思考边界。
  - `plugin/lib/fast-path.mjs`：`decideFast` 保守分支（错答/近似/多手/假设/翻帧 → 模型）；`diag`；`FAST_PATH_REV`。
  - `plugin/client.js`：`writeTag`/`insertQuote` 原子 tag、`withBoard`（`@盘面编号`）。
  - `plugin/index.js`：`llm/stream` 快路径（约 840 行）、`fastLog`、`/api/fast`、`/api/selftest`、`buildManifest`。
  - `AGENTS.md` 160–170：快判规则与自检；当前 HEAD `2be8d0e`。
- **本项目**
  - `dsh/plugins/sudoku-board/client.js`：`BoardCard`、`renderEditorToolbar`、`insertBoardTagFor`、`SidebarBoard`、多选/选区、`applyEditorAction`。
  - `dsh/plugins/sudoku-board/index.js`：快照/current-card/sidebar 路由、`validateSnapshot`、`backtrack`、`GUIDE`、`sudoku_board` 工具。
  - `docs/complex-sudoku-assist-design.md`：上一轮复杂辅助的调研（为什么收窄/哪些不做）。
  - `solver/`、`reference/Mefr.json`、`examples/`、`test/`、`ui-check/`：判据/资产/测试。
