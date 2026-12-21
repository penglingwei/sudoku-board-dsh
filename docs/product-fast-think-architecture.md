# 前台 sudokuagent × 后台产品/研发 × 快思考：产品分析与架构

> 2026-12-21 · 面向：用户（§0–§3、§7）与 Lead/实现者（§4–§6、§8）。
> 一句话：**用户在聊天里只面对一个 sudokuagent：高置信的短指令/技巧引用由本地快路径当场验证、改盘、回卡；需要理解与解释的交给主模型；产品分析和研发作为后台 Agent Teams 异步做，不占用户回合。**
> 口径：本文把“应该怎样”和“现在到哪”分开；实现状态以 §8 的核验为准，不把“正在做”写成“已完成”。

## 0. 结论先行

- **产品目标**：用户发出「选区引用 + 技巧名」或一句短命令后，立刻看到可信结果（新卡/短答）；不需要为“清理 10 个失效候选”“三数对排除”等机械动作等一次主模型；需要“为什么/怎么推/这技巧为什么不成”时才进入慢路径。
- **三个核心指标**（口径详见 §5.1）：
  | 指标 | 定义 | P1 目标 |
  |---|---|---|
  | 前台时延 `fast_ms` | `llm/stream` 进入 → 快路径完成（落盘/组答），不含浏览器渲染；日志 `ms` 即此口径 | p50 ≤ 100ms、p95 ≤ 300ms；主模型/端到端另测，不混用 |
  | 本地命中率 `fast_hit_rate` | 在“被识别为快路径候选”的回合里，`mode=fast` 完成 /（`fast`+`error`+`fallback`）；另看 `local_takeover_rate`=(fast+error)/候选回合 | 候选回合 clean hit ≥ 60%；候选回合不调模型 ≥ 75%；低于 50% 不做默认开启扩张 |
  | 零误改 / 回落正确 | `mis_apply`：快路径写入后被下一手撤销/否定/复核为错；`fallback_correctness`：回落时 `next()` 恰好一次、无预写、原文到达主模型 | 验收集 mis_apply=0、fallback=100%；线上出现确认误改即停用对应规则/会话并复盘 |
- **三层分工**（不是三个模型）：
  | 面 | 是谁 | 在用户回合里做什么 | 不做什么 |
  |---|---|---|---|
  | 前台 sudokuagent | 同一 DSH 会话：本地快路径 + 主模型；`FAST_AGENT='sudokuagent'` 是来源标记 | 分类 → 本地验证/落盘/回卡，或回落主模型 | 不读解、不猜自由文本、不因后台任务等待 |
  | 后台 Agent Teams | product-analyst、dev-fastthink、dev-docs、qa-reviewer 等独立会话 | 消费日志/反馈/需求 → 洞察、代码、测试、文档、候选配方 | 不进 `llm/stream`、不改线上盘面、不阻塞回复 |
  | 人 | 用户 / 产品负责人 | 发指令、看卡、否决/撤销；审批默认策略与 P2 固化 | 不需要手工搬运盘面/日志 |

## 1. 产品分析

### 1.1 用户与任务

用户是正在做数独（当前主战场为经典盘 Mefr；MaEw 混沌盘保留旧能力）的玩家，已经用聊天卡片/右侧栏「数独」编辑器手改。用户要的不是“再做一个求解器 App”，而是：① **验证并执行自己想到的技巧**（选格 → 技巧名 → 排除/落子 + 依据，典型说法「使用三剑鱼、组成了三数对（排除其它格子候选数）」）；② **快速整理盘面**（清理失效候选、补全/重算候选、填数、删候选、撤销）；③ **卡住时只拿一步**（下一步/提示，不被剧透整盘解）；④ **不确定时交给“会解释的”**（为什么不成、不支持技巧怎么推、假设/分支）。

用户原话「产品分析和开发放后台，sudokuagent 放前台，快思考加快响应时间」对应的产品承诺就是：**前台只负责“现在这一手”，后台负责“让下一手更聪明”。**

### 1.2 四条主旅程

| 旅程 | 用户动作 | 现在/慢路径 | 快路径（P1） | 何时回落/不改盘 |
|---|---|---|---|---|
| A. 技巧验证 + 执行 | 多选格 → quote 自动进输入框 → 补「三数对/摩天楼/三剑鱼…」→ 发送 | 主模型读 reference → 验证 → `apply` → 解释 + 新卡 | 本地 `matchTechniques` 验证；成立且有 ops → 同一 `apply` 路径改盘回新卡；说明依据 + 来源 | 问句/假设/解释；无 quote；无检测器；选区不构成；apply 被拒；有未支持技巧混入 |
| B. 清理/补全候选 | 直接说「清理失效候选」「全标候选/重标候选」 | 主模型调 `cleanCandidates` / `autoCandidates` → 新卡 | 本地同上 ops；清掉 0 个时不回卡、只回短答 | 无当前盘；apply 失败（如无给定/重复类硬错误则按现有校验） |
| C. 填数/删候选/撤销/下一步/检查 | 「填 r5c9=5」「删除所选候选 8」「撤销」「下一步」「检查」 | 主模型调工具或解释 | 填数/删候选/撤销/检查本地执行；下一步只做最后数/排除法/唯一余数的一步提示，不代填 | 删候选无 quote；下一步没有单数；撤销无法确认当前盘；检查无盘；填数被硬校验拒绝（本地报错，不回落） |
| D. 问“为什么/怎么推”/不支持技巧/假设 | 「为什么三剑鱼不成立？」「空矩形怎么用？」「假设这格是 3」 | 主模型 + 工具只读推理 | **不拦截**；原样交给主模型 | 全部回落；不写盘、不剧透 |

**关键例（真实 Mefr 盘 `369e2254`，选区 `r4c8,r5c8`）**：同一句里「三剑鱼」不成立、「三数对」成立，本地会应用三数对的两条 `removeCandidates`（排除 `r1c8:8`、`r1c8:9`、`r2c8:9`、`r8c8:9`），同时在短答里写「未命中：三剑鱼：当前候选上未找到，未应用」，来源为「（快思考·三数对）」。这不是“只挑好听的报”，而是**只应用被确定性验证且与选区相关的部分，并明说没应用什么**。边界：被点名的技巧里只要有仅目录/unsupported，或**一个都没命中**，整句回落主模型（不会只跑一半却忽略未支持的技巧）。

**关键例（封闭三数对 `87853f95`）**：成立但无可排除项 → 只回「成立，但无可排除项，盘面不变」+ 来源，**不调用 apply、不发新卡**；避免“成立”被误解成“已改盘”。

### 1.3 痛点与价值

| 痛点 | 证据/现状 | 快路径如何解 | 残余风险 |
|---|---|---|---|
| 机械动作也要等主模型，响应以秒计 | 目前竞品/本项目的 vibe 慢路径：读 ref → 验证 → apply → 回卡；尚无本地拦截（本轮接线中） | 本地同步完成；无网络、无模型调用；p95 目标 300ms | 仍需等本地落盘与浏览器渲染；实测基线未采 |
| 焦点/选区易丢，等回复时盘面状态漂移 | 近期多次修焦点失焦（多选/高亮/浮层）、选区 quote 与 live 的同步 | 快路径直接用 quote 的 reference 快照，不依赖“此刻侧栏”；先落盘再回卡 | 无 quote 的短命令仍依赖 live/sidebar；旧标签页心跳可能覆盖 live（P0 已知） |
| 技巧名可能是“用户词汇”，模型可能误判或套用别处实例 | `matchTechniques` 选区为准、foundElsewhere、inert；30 个确定性 detector | 本地按当前候选算；选区不符/不成立不写盘；来源可见 | 仅目录技巧（AIC/3D Medusa/空矩形/WXYZ/UR3–5/强制链等）仍回落主模型 |
| 写错/多改无法安心 | `apply` 硬校验、旧卡保留、新卡回滚；`vibe-log` 记录 | 所有快路径写入复用 `applyAction`；失败原子不落盘；撤销基于日志确认 | 撤销在“手动改过”时只能本地拒绝或回落；跨快/慢撤销尚未统一 |
| 不知道刚才为什么快/慢，产品无法改进 | 无决策日志（本轮新增 `fast-think-log.jsonl`） | 每次候选回合记 fast/fallback/error、规则、原因、耗时、前后 stateId | 日志无阶段耗时/轮转；理由枚举需产品化 |
| 产品分析/开发抢占前台时间 | 这次需求本身就是“分析和开发放后台” | 后台 Agent Teams 异步产出；前台只读已合入结果 | 后台质量参差、任务板未用起来时会反噬 |

**价值**：对用户是“快 + 敢信 + 可撤销”；对产品是“用日志找下一批该固化的命令/别名/检测器”；对系统是“零模型调用的确定性回合”，不花该轮 token，也不引入第二个前台 agent。

### 1.4 P1 MVP 能力表（快 vs 慢）

| 能力 | P1 本地快答 | 回落/不做 |
|---|---|---|
| 带选区 quote 的技巧 | 已支持且与选区相关：`matched` 且有 ops → apply + 新卡；`inert` → 纯文字「成立但无可排除项」；多技巧句中命中部分应用、未命中部分明说未应用 | 无 quote；仅目录技巧；选区不相关；全部未命中；问句/假设/长解释；apply 被拒；缺 reference |
| 内置短命令 | 清理失效候选；全标候选（clean + fill）；重标候选（replace）；填 `rNcM=d`（可多个/`a1=5`/「把 rNcM 填成 d」）；删除所选候选 d（需 quote）；撤销/回到上一步；下一步/提示；检查 | 格式不纯、夹问句、长句；无当前盘；下一步无单数；撤销状态不匹配；无 quote 的删候选 |
| 答案 / 状态 | 只给被应用技巧的依据、未命中说明、失效候选提示、检查摘要、一步提示；成功写入 → 与原 `apply` 相同的 `cardFence` + 镜像；文本只读/无变化 → 无卡 | 为什么/怎么推/完整解释/分支/假设/完整解一律主模型；不改盘不发卡 |
| 记录/回溯 | `记录` 仍由卡片 tag 按钮完成（不进快路径）；`回溯` 暂不做快命令 | 「回到之前没错误的盘面」/「回溯」交主模型 + `backtrack`；`撤销` 仅最近一次改盘 |
| 自进化 | 无（P2） | 轨迹→建议→草稿→回放→人工批准→启用→回滚；后台研发不自动上线 |

### 1.5 非目标（P1 明确不做）

- 新卡片面板/新 App/自动候选和提示面板（此前已收窄）；不原地更新当前卡（仍回新卡）。
- 让快路径“猜”自由文本或长句；不拦截询问、假设、分支、证明式解释。
- 不把完整解/未填数字写进回复、日志或候选；本地 `下一步` 只给一步。
- 混沌盘（MaEw 等有 clues 的变体）不做本地技巧检测；遇到即回落。
- 不自动把 trace/盘面/脚本入仓、上传；不自动启用 P2 配方；后台不自动合并/发布。
- 不承诺“快路径覆盖所有技巧”；P1 先保证“错的绝不改、该慢的慢得清楚”。

## 2. 架构

### 2.1 总览

```text
用户（卡片/右侧栏）─ 发送 `> [r4c8,r5c8@Mefr#369e2254]` + 用户词 ─► DSH 会话（同一 session）
  │ agent-loop 组装的 llm/stream 请求（冻结、purpose 空）
  ▼
sudokuagent 前台（index.js 拦截；不另起 agent）
  ├─ 快路径：lib/fast-think.mjs 纯规划 → executeFastDecision
  │    classifyFastText → planFastTurn → applyAction/落盘 → 短答(+cardFence) → fast-think-log
  │    命中：本地直答；未命中/回落：yield* next()（不改盘、不预写；fallback 日志）
  ├─ 主模型（慢）：reference/current → 推理/解释 → sudoku_board apply → 短理由+卡
  ├─ 单一状态：references / current-card / live / sidebar / vibe-log / snapshots
  └─ 开关/观测：fast-think-sessions.json / fast-think-log.jsonl
后台 Agent Teams（独立会话；不在用户回合关键路径上；看日志/产出经 Lead 评审合入）
  product-analyst → 洞察/优先级/验收；dev-fastthink/dev-docs → 代码/测试/文档；qa-reviewer → 独立复核
```

快命中：`llm/stream` 监听器直接 `yield` 本地 chunk，**不调用 LLM adapter、不产生 tool call**；新卡由同一 `applyAction` 生成，`cardFence` 原样输出。
回落：`yield* next()` 进入原主模型链路；快路径在回落前不做任何写盘（唯一可能写的是 apply 之后的 fast 日志；apply 失败不写状态）。

### 2.2 状态文件（`~/.dsh/state/sudoku-board/`，本机；不进仓库）

| 文件 | 写入者 | 作用 | 关键约定 |
|---|---|---|---|
| `references/<stateId>.json` | 客户端选区稳定后 `POST /reference`；`applyAction` 写 pre-vibe/vibe | quote 的精确盘面 + 选区；快/慢路径读 | 有 quote 时**只信它**，不用 sidebar/live 替代；缺失 → 回落 |
| `current-card.json`、`live*.json`、`sidebar*.json` | 客户端 live 同步、`applyAction` 镜像 | 无 quote 时的当前盘；右侧栏刷新可见 | 最新卡单向同步；旧标签页心跳可能写回旧状态（P0 已知限制） |
| `vibe-log.jsonl` | 每次 `apply`（快/慢） | 记录 base/state/ops/meta/changes；撤销依据 | 快路径 `撤销` 扫本 session 最近一次非 restore 记录，且要求 live stateId == 其 `stateId` |
| `fast-think-sessions.json` | `/sudoku-fast-think on/off`、`sudoku_fast_think` enable/disable | 每 session 显式开关 | `schema: sudoku-board/fast-think-sessions@1`；显式值覆盖 auto |
| `fast-think-log.jsonl` | 快路径每次候选回合 | 决策/回落/错误、耗时、前后 stateId、短预览 | 仅本机；追加式；当前无轮转；不写完整盘面 |
| `snapshots/`、`latest.json`、`history.jsonl` | 卡片 tag 按钮 | 记录/分析/提示快照；`backtrack` 数据源 | 快路径状态**不是** tag 快照；`backtrack` 仍只扫这三类 |
| `fast/`（P2 规划） | 后台/主模型 | `traces.jsonl`、`suggestions.json`、`recipes/`、`scripts/`、`aliases.json`、`manifest.json` | 用户批准才启用；不自动上线 |

### 2.3 后台链路如何“不阻塞”且“有产出”

```text
信号（fast-think-log 的 fallback why / 用户“不对”/ 手工反复操作 / 测试缺口 / 用户反馈）
  → product-analyst 归并（证据/影响面/验收）→ 任务板（owner/写作用域/依赖）
  → dev-* 实现+自测 → qa-reviewer 独立复核 → Lead 单写合并/回归/更新文档
  → 上线后日志/反馈验证；无效则回滚或降级为“仅建议”
```

后台只产出**可审阅的变更**（代码/测试/文档/候选配方），不直接改动前台状态文件或生产开关；每条产出带证据（命令、输出、日志样例、失败反例）。前台不查询后台进度；后台任务慢，不影响当轮回复。

## 3. 前台/后台分工与 Agent Teams 运行方式

### 3.1 角色

| 角色 | 归属 | 负责 | 建议写作用域 | 明确不做 |
|---|---|---|---|---|
| Lead / sudoku-agent | 前台 + 集成 | 用户回合、优先级、最终答复；单写 `index.js`/集成；验收 | `index.js`、`GUIDE`、最终合入；本轮 Lead 直接实现 fast path | 不在用户回合等后台；不自行宣布“已完成” |
| product-analyst | 后台 | 用户旅程/痛点、MVP/非目标、指标与验收、风险与决策建议、用户可读文档 | 仅 `docs/product-fast-think-architecture.md`（本次） | 不改代码/测试/运行状态；不替 Lead 做发布决定 |
| dev-fastthink | 后台 | `lib/fast-think.mjs`（planner 规则/新命令/别名）、对应单测；新 detector 时与 techniques owner 协作 | `lib/fast-think.mjs`、`test/fastthink.test.mjs`、`lib/techniques*.mjs`+`test/techniques.test.mjs`（与 Lead 约定后） | 不改 `index.js` 的集成/默认策略；不自动启用配方 |
| dev-docs | 后台 | README/设计文档/状态与计数更新、用户说明 | `README.md`、`docs/vibe-sudoku-fast-think-design.md`、`docs/sudoku-coach-techniques.md`、插件 README（按文件认领） | 不改行为代码；不夸大未验证结果 |
| qa-reviewer | 后台 | 独立复核：测试矩阵、边界/回归、日志与性能抽检、验收签字 | 只读代码/日志；可写 `docs/qa/*` 或测试报告；如需补测试先认领测试文件 | 不替作者改实现；不签未跑过的项 |
| 人与用户 | 前台之外 | 默认策略/上线审批、P2 固化批准、优先级、看汇总；必要时手动改盘/撤销 | 无代码写入 | 不需要看 Agent 过程噪声 |

### 3.2 任务生命周期（共享任务板）

1. **Backlog**：Lead/product-analyst 建任务，写清目标、非目标、验收证据、写作用域、依赖（`blocked_by`）。
2. **Ready**：依赖满足、写作用域无冲突；**任务就绪不会自动唤醒 owner**，Lead 用 `send_message` 通知；owner 以当前 revision `claim`。
3. **Implement/Test**：在认领范围内改；自测命令与结果写回任务/交付物；遇到跨域需求先 `release` 或拆任务，不抢写。
4. **Review**：qa-reviewer 独立复跑；重点查“回落路径是否真的 next()”“无预写”“无卡/有卡边界”“误拦/误改”。作者不能自签。
5. **Integrate**：Lead 单写合并；按 §5 跑回归/冒烟；更新状态文档；未过门槛不合入。
6. **Measure**：上线后按日志看命中率/时延/fallback why/撤销；结果回到 Backlog 或 P2 固化候选。

**本轮真实并行快照**：Lead 实现 fast path 并同步 README/设计文档；dev-docs 负责失焦修复与计数；product-analyst 只写本文档；**qa-reviewer 尚未独立介入、任务板尚无任务**（靠消息协调）。这是“能跑”但不是“可复制”的状态，下一步应把实现/复核登记成任务并补独立 QA。

### 3.3 写作用域与交接物（硬规则）

- **一个文件同一时刻一个写者**；`index.js` 由 Lead 单写；`lib/fast-think.mjs` 与 `test/fastthink.test.mjs` 由 dev-fastthink（或本轮 Lead）单写；文档按文件认领，避免多人同时改 README。
- 后台**不写** `~/.dsh/state/sudoku-board/` 的生产文件（references/current-card/live/sidebar/fast-think-sessions）；只读日志/盘面做分析；测试用临时 `SUDOKU_BOARD_STATE_DIR`。
- 后台不 git commit/push、不自动启用配方、不改默认开关；涉及用户可见承诺的改动需 Lead/人确认。
- 交接物最小集：① 变更说明/决策记录（为何、影响谁、非目标）；② 测试证据（精确命令 + 输出摘要/失败反例）；③ 风险与回滚；④ 用户可读的一段更新（由 Lead 决定是否发）。代码/测试本身走正常 diff；分析类落 `docs/` 或任务评论，不塞进用户聊天。

### 3.4 什么必须留在前台 / 可以放后台

| 必须前台（用户回合内，本地/主模型） | 可以后台（异步、不阻塞） |
|---|---|
| 意图分类的安全门（问句/假设/长度/quote 校验） | 会话日志分析、fallback 原因排行、误改复盘 |
| 选区权威、基准盘选择、`apply` 校验与落盘、cardFence、撤销判断 | 新 detector / 别名 / 命令配方 / 回放测试 / 文档 |
| 短答与来源、失败解释、不剧透、用户可见状态 | 指标看板、验收脚本、QA 清单、发布说明 |
| 会话开关、`/sudoku-fast-think`、工具查询、日志写入 | 默认策略建议（决定仍由 Lead/人做）、P2 固化审批材料 |
| **任何写盘/改默认/启用配方** | 研究、对齐、草案、评审意见 |

## 4. 快思考详细设计

### 4.1 资格门控（eligibility）

- **请求形态**：`isLoopRequestShape(options)`：`options.purpose === undefined`、`Array.isArray(messages) && messages.length>0`、`sessionId` 非空字符串、`Object.isFrozen(options)`（loop 组装的冻结请求）。手写/辅助调用（`purpose` 非空）不拦截。
- **用户回合 / 注入分类**：`findCurrentUserText(messages)` 从末尾向前：非 `user` role（tool result/assistant/system）、带非 text 块（tool-result/image）、空文本 → `''`；`injectionKind(text)` 把 user-role 注入分两类：**transparent**（`<system-reminder>`/`<runtime-*>`/`[system-reminder]`，如时间/runtime/skill 目录）同一回合内跳过继续找真实 user；**terminal**（`background job…`、`Background subagent…`、`Agent … sent a message:`、checkpoint）→ 直接 `''`（请求由通知触发，**不回落更早的 user 文本，也不重放旧快命令**）。取第一条真实用户文本，否则 `next()`。**工具续步/assistant-after-user/结构化 tool-result/terminal 通知均有测试**；`isLoopRequestShape` 仍只查 frozen/purpose/sessionId/messages 形状。
- **会话开关**：`/sudoku-fast-think on|off|status`、`sudoku_fast_think enable/disable` 写 `fast-think-sessions.json`；显式 on/off 覆盖 auto。未显式设置时：`sessionHasSudokuState(session)` 为真才 auto-on（per-session `live-*`/`sidebar-*`、全局 `live`/`sidebar` 且 `sessionId` 匹配、或该 session 的 reference）；**无任何数独状态的 subagent 会话不会自动开启**。环境变量 `SUDOKU_FAST_THINK=off|0` 全局关闭。
- **取消**：`options.signal?.aborted === true` 时不接管、不回落、不发 chunk、不写 fast 日志（已测）。规划/apply 是同步段，abort 不会在中间插入；abort 发生在 apply 之后时状态已落盘、是否渲染由 DSH 取消语义决定——P2 若引入异步配方脚本需重新评估。
- **错误**：分类/规划/执行抛异常 → `yield* next()`；只有“内置写命令的校验失败”走本地解释（不回落），以下 §4.3 为准。

### 4.2 分类优先级（`lib/fast-think.mjs` 实际顺序）

`classifyFastText(raw)`：先去 quote 得 `rest`（`parseVibeQuote` + `stripVibeQuotes`），`rest` 为空则不是候选；按**锚定正则**依次匹配，命中即返回；否则技巧；再否则 `null`：

1. 命令类：`undo`（撤销/撤回/回退/回到上一步/undo）→ `next-step`（下一步/提示/下一步怎么走/接下来怎么走/hint/next）→ `check`（检查/校验/盘面检查/check）→ `clean-candidates`（清理/清掉/删除…失效/冲突/无效/过期候选）→ `auto-candidates`（全标/补全/补/填充/自动补…候选=`fill`；重标/重新标/重算/覆盖…候选=`replace`）→ `fill`（`r5c9=5`、`a1=5` 可多个、「把 r5c9 填成 5」）→ `remove-candidates`（删除/去掉…候选 8、9，可选「所选/选中/这些格」）。
2. 技巧：**仅当有 quote**、`rest.length ≤ 200`、`!FAST_QUESTION_RE.test(rest)` 且 `resolveTechniques(rest)` 命中至少一个名字 → `technique`；无 quote 的技巧名直接 `null`（不是候选、不写 fallback 日志）。
3. 其余 `null` → 主模型。

**问题/假设门**：`FAST_QUESTION_RE` 含「为什么/为何/怎么/如何/能不能/是否/解释/讲解/分析/思路/假设/如果/对吗/…？」。它只在技巧分支生效；命令分支靠锚定正则天然拒绝长句/问句（但「下一步怎么走」被显式视为提示命令）。任何“为什么/怎么推/假设”都不写盘。

### 4.3 决策表（P1 实际行为）

**A. 技巧分支**（必带 quote；先 `loadReference(quote.stateId)`，缺失 → fallback `reference-missing`；用 `matchTechniques({state: ref.state, text: raw, selection: quote.cells, autoCandidates:'missing'})`）：

| 条件 | 动作 | 回复/卡片 | 日志 |
|---|---|---|---|
| 存在 `unsupportedTechniques` | 不执行，回落主模型 | 原文 + 状态不变 | `fallback`, `why=unsupported-technique` |
| `matched:true`，`ops.length>0` | `applyAction({base: quoteStateId, ops, meta})`；若 `ok:false` → 回落 `apply-failed` | `explanation`（+ 未命中说明 + 失效候选提示）+ 来源 + `cardFence`；有改动才带卡 | `fast`；`apply-failed` 记 `fallback` |
| `matched:true`，`inert:true` 或 `ops:[]` | **不调用 apply** | `explanation` + 未命中/失效提示 + 来源；无卡 | `fast`, `inert:true`, `card:false` |
| `matched:true` 但部分点名技巧未命中（`allNamedMatched:false`，无 unsupported） | 仅应用 matched 的 ops | 说明 matched + 「未命中：…未应用」；来源只列 matched 名 | `fast` |
| `matched:false`（选区不相关/当前候选不成立/盘面错） | 不执行，回落主模型 | 原文 + 状态不变 | `fallback`, `why=selection-mismatch` 或 `technique-not-matched`（或 `board-error`） |
| 问句/假设/解释/长句 | 不是候选 | 主模型 | 不记（`not-fast`） |

> 说明：**混名句当前是“部分命中本地”**，不是严格全命中回落；「三剑鱼不成立 + 三数对成立」会本地执行并明说未应用三剑鱼。若产品更看重“一个不成立就整体交主模型解释”，这是可调的策略（见 §6 R3），需要同步改 planner 测试与文案。

**B. 命令与只读分支**：

| 输入 | 前置/基准 | ops / 行为 | 结果/失败 | 日志 |
|---|---|---|---|---|
| 清理失效候选 | base=quote；否则本会话 live/sidebar；无本会话盘面 → 回落 `no-state` | `[cleanCandidates]` | 有变更 → 新卡 +「已清理 N 个…」；无变更 → 短答无卡；apply 失败 →「未执行：…」本地报错 | `fast`（no-op 时 `noop:true`）/`error`/`fallback` |
| 全标候选 | 同上 | `[cleanCandidates, autoCandidates fill]` | 有变更 → 新卡 +「已补全候选（N 处改动）」；无变更短答；失败本地报错 | 同上 |
| 重标候选/重新算候选 | 同上 | `[autoCandidates replace]` | 同上，文案「已重新标注候选」 | 同上 |
| 填 `rNcM=d`（可多个） | base=quote 或本会话 live/sidebar；无本会话盘面 → 回落 `no-state` | `fill` 逐个（给定/重复/非法由 apply 拒绝） | 成功 → 新卡 +「已填 …」；拒绝 → 本地「未执行：<原因>」、无卡、不回落 | `fast`（no-op 时 `noop:true`）/`error`/`fallback` |
| 删除所选候选 d | **必须有 quote 且 quote 有格**；否则回落 `no-selection` | `removeCandidates{cells: quote.cells, digits}` | 有变更 → 新卡；无该候选 → 短答无卡；失败本地报错 | `fast`（no-op 时 `noop:true`）/`error`/`fallback` |
| 撤销/回到上一步 | 查 `vibe-log` 最近非 restore 记录；要求本会话 live `stateId` == 该记录 `stateId`（无本会话盘面/手工改盘/第二次撤销 → 本地说明，不回落） | `[{op:'restore'}]`，base=上一状态 | 成功 → 新卡 +「已撤销，回到 …」；无安全目标 →「暂时无法自动撤销…」短答无卡 | `fast`/`error`（apply 失败本地报错） |
| 下一步/提示 | 取 quote 的 state，或当前 live/sidebar | 只读：`last-digit` → `hidden-single` → `naked-single`，取第一个 placement；**不填盘、不写盘** | 有 → 一步提示 + 「要落子请说『填 x=y』」；无单数 → 回落 `no-simple-step`；无盘 → `no-state` | `fast`/`fallback` |
| 检查 | quote 的 state 或当前 live/sidebar | `validateSnapshot`，列出前 8 条问题；不写盘 | 通过 →「盘面检查通过…」；有问题 →「盘面检查发现 N 个问题：…」；无盘 → 回落 | `fast`/`fallback` |
| 其它/自由文本/问句 | — | 不拦截 | `next()` | 不记 |

### 4.4 选区权威与 base 选择

- quote 是**选区+盘面**的原子引用：`[cells@Puzzle#stateId]`（可带 `> `）。有 quote 时：Host 读 `references/<stateId>.json`；技巧/删除候选以 `quote.cells` 为选区、以该 state 为基准；不拿 sidebar/live 替代；缺失 → 回主模型。
- 无 quote 的短命令：取 `loadLiveState(session)`（per-session 优先，回退全局 `live`），否则 `loadSidebar(session)` 作为 `state`；`next-step`/`check` 用这份 state。
- 无 quote 写命令的 base（已收紧）：`fastCurrentState(session)` 只认**本会话** per-session live/sidebar，或全局 live/sidebar 且 `sessionId` 匹配；不回退别的 session、不选最新 reference。`runFastTurn` 用它解析 state；无本会话盘面时写命令 → fallback `no-state`。`executeFastDecision` 的 base 顺序 = `decision.baseStateId`（quote）→ `baseId`（本会话 stateId）→ 无 base 则本地「未执行：没有找到当前盘面…」；**不再 fallback 到 `'current'`**。`explain` 与 `fastUndoBase`（无本会话盘面即拒绝）同样走本会话口径。已有 `s-race`（最新 reference 比 live 新仍用 live）、`s-nostate`（不写别会话/全局盘）回归。
- 撤销不使用 quote 作 base：`fastUndoBase` 以 `vibe-log` + 当前 live 为准，防止把旧引用盘当“上一步”。
- 旧卡：quote 仍指向选格当时盘面；之后主模型/侧栏改盘不会改 quote；用户继续在新卡/侧栏操作时，旧 quote 可能过期——过期 quote 的缺失/不一致走回落或重选提示，不猜。

### 4.5 候选与失效候选处理

- 技巧检测用**当前候选**；`autoCandidates:'missing'` 只对“完全没有候选标记的格”按已填数字补合法候选用于检测，**不把补齐结果写回盘面**；已有手标/旧候选保留，冲突的失效候选只进入 `warnings`，不因技巧验证被静默清掉。
- 技巧路径的短答会带 `stale candidates` 提示：「提示：盘面仍有失效候选，可说『清理失效候选』。」命令路径中，`清理失效候选` 才真正删；`全标候选` 先 `cleanCandidates` 再 `autoCandidates fill`；`重标候选` 用 `replace` 重算（明确覆盖手标，属用户显式命令）。
- **no-op 语义**：若 `apply` 成功但 `changed:false`（例如检测基于补出的候选、而实际盘面没有这些候选；或删的候选本不存在），不发卡、不改盘；命令路径回「没有失效候选/没有这些候选/填入后盘面没有变化/候选已是合法状态」；技巧 no-op 回 `prefix` + **「盘面没有变化，未生成新卡。」**。日志记 `mode:'fast'` + `noop:true` + `card:false`。测试：`s-noop`（删除不存在的候选 9）、`s-noop2`（已填同一数字）、`s-auto`（全标后重标 no-op）。
- **warning 透传**：`apply` 成功且 `result.warnings` 非空时，`fastWarningsNote` 在短答里追加一行「提示：…」（最多 2 条、每条截 120 字；技巧路径跳过失效候选提示以免与 match 提示重复）；仍返回新卡。测试 `s-warn`：填 r5c8=9 成功 + 原有 `r2c2:5` 失效候选 → 短答含「提示：…失效候选」+ 新卡。`检查` 仍列出 `validateSnapshot` 的全部问题（含失效候选），可用于看完整清单。
- 选区的权威性优先于“别处存在更漂亮的模式”：`matchTechniques` 的 selection 语义保证不把别处实例的排除套到选区上；选区覆盖的惰性模式优先于别处活跃实例。

### 4.6 时延预算

| 阶段 | 目标 p50 / p95 | 实际承担 | 备注 |
|---|---|---|---|
| 取文本/去 quote/分类 | ≤ 2ms / ≤ 5ms | 同步正则 + 技巧名解析 | 不读盘 |
| 读 reference/live + 技巧验证 | ≤ 8ms / ≤ 20ms | `loadReference` + 单个/少数 `matchTechniques`（只跑点名技巧） | 不做全量 `findAllTechniques`；经典盘 9×9 |
| apply + validate + 组卡 | ≤ 10ms / ≤ 20ms | `applyAction`/`applyOpsToState`/`validateSnapshot` | 复用现有单一路径 |
| 落盘（refs/current-card/live/sidebar/vibe-log/fast log） | ≤ 20ms / ≤ 50ms | 同步写多个小 JSON/JSONL | 先落盘成功再回卡；若 p95 超预算先查这里 |
| 组回复 + 首个 chunk | ≤ 5ms / ≤ 20ms | `synthesizeTextChunks`（160 字/片） | 落盘成功后才开始 yield |
| **本地命中合计** | **≤ 100ms / ≤ 300ms** | 以上相加，留余量 | **服务端口径**；当前日志只有总 `ms`，需要阶段计时时再加 |
| 主模型基线 / 端到端首见 | 待实测 | 慢路径 / 浏览器渲染 | 与 `fast_ms` 分开报；不能拿“服务端 100ms”当“用户 100ms” |

- `test/fastthink.test.mjs` 验证的是正确性，不是性能；性能验收需在真实 host 上采 ≥30 次命中样本（经典盘），同时记 fallback 的开销（`fallback` 日志的 `ms` 只是回落决策耗时，**不是**主模型时延）。
- 若实测 p95 > 300ms：优先看同步落盘次数、首块是否过早/过晚、`matchTechniques` 是否被误用于全量检测；不通过“先回卡后落盘”换速度（会破坏可撤销/一致性）。

### 4.7 回复模板（当前实现实际生成）

- 来源行：`（快思考·<label>）`；技巧用命中用户术语（如 `（快思考·摩天楼结构）`、`（快思考·三数对）`）；命令用固定标签（清理失效候选/全标候选/填数/撤销/下一步/检查）。来源在正文与卡之间，卡在最后，不抢正文。
- 技巧有改动：`<match.explanation>` + 可选的 `未命中：…未应用。` + 可选的 `提示：盘面仍有失效候选，可说「清理失效候选」。` → 空行 → `（快思考·三数对）` → 空行 → 原样 `cardFence`。例：摩天楼成立时说明会列出排除 `r2c9:5`、`r3c2:5`，尾随来源 `（快思考·摩天楼结构）` 与新卡。
- 技巧 inert/无 ops：`<成立说明>`（如「三数对成立，…已无可排除项…」）→ 空行 → 来源；**无卡**。
- 清理/补全/重标/填数/删候选：`已清理 2 个失效候选：r5c5:8、r2c2:1。` / `没有失效候选，盘面不变。`；`已补全候选（N 处改动）。` / `已重新标注候选（N 处改动）。`；`已填 r5c8=9。` / `未执行：<apply 错误>。`；`已从所选格删除候选 8（1 处改动）。`。无变化时回「盘面不变/没有这些候选」；均带来源与（有改动时）卡。
- 撤销/下一步/检查：`已撤销，回到 <stateId>。`；不可撤销时回「暂时无法自动撤销：…请说明要撤销到哪一步，或说『回溯』回到历史 tag」；`下一步提示（只提示、不代填）：<解释> 要落子请说「填 rNcM=d」。`；`盘面检查通过：没有发现给定/重复/候选冲突。` 或 `盘面检查发现 N 个问题：` + 最多 8 条。
- 所有成功**改动**的 `cardFence` 必须原样来自 `applyAction`，不手写/不二次编辑；无改动、只读、失败一律无卡。

### 4.8 什么时候绝对不 apply

问句/假设/解释/“怎么推/为什么/假设…会怎样”；无 quote 的技巧；选区不相关；仅目录技巧；`matched:false`；`inert:true` 或无 ops；apply 被硬校验拒绝；`changed:false`；`下一步`/`检查`（只读）；`撤销` 找不到安全目标；任何异常/不确定。原则：**宁可回落主模型，不可错改；宁可无卡，不可假卡。**

### 4.9 撤销 / 记录 / 回溯

- `撤销`（快路径）：从 `vibe-log.jsonl` 取本 session 最近一条非 restore 的 `apply`，当前 live `stateId` 必须等于该条 `stateId`；`base=entry.baseStateId, ops:[{op:'restore'}]`，走 `applyAction`，生成新卡并镜像；不满足则本地说明（不回落）。这使**最近一次主模型 apply 也可被快路径撤销**，前提是盘面没再被手动改；第二次「撤销」因 live 已变/上一条是 restore 而本地拒绝。
- 记录/回溯：卡片 tag 按钮与旧快照不变，快路径回合不自动生成 `@puzzle#stateId:record`；`backtrack` 只扫 record/analyze/hint 快照，不扫 vibe/fast 状态；「回到之前没错误的盘面/回溯」不是快命令，交主模型调用 `sudoku_board({action:'backtrack'})`。`撤销`（最近一手）与 `回溯`（历史检查点）语义必须区分。
- P2 建议：`apply` 结果/`vibe-log` 记录 `undoStateId`（含 restore 后的 undo 目标），统一快/慢撤销与 redo；当前 `fastUndoBase` 的“跳过 restore + live 校验”是 P1 安全折中。

### 4.10 会话开关、工具与日志

- 人类命令：`/sudoku-fast-think`（status）、`/sudoku-fast-think on|off|status`；status 展示本会话开/关、自动/手动来源、用法，不触发模型。默认策略：无显式设置时有数独状态的会话 auto-on；显式 on/off 优先；无状态 subagent 不 auto；`SUDOKU_FAST_THINK=off` 全局 kill。
- 工具 `sudoku_fast_think`（主模型/用户在慢回合询问时用）：`status`（策略 + 最近 6 条日志）、`explain`（对给定文本 dry-run：候选？quote/技巧名/预计本地或回落原因；`describeFastCandidate` + `planFastTurn`，不执行）、`log`（最近 N 条，1–100）、`enable`/`disable`（当前会话）。**不提供** 直接执行/改盘；`selftest`/`suggest`/`propose` 等属 P2。
- 日志（`fast-think-log.jsonl`，实际字段）：`at, agent:'sudokuagent', version:1, sessionId, mode:'fast'|'fallback'|'error', kind, rule, why?, detail?, text（前 80 字）, ms, stateIdBefore, stateIdAfter, inert, card, noop, chars?`。`mode=error` 是命令 apply 被拒（本地说明、无模型）；`mode=fast` 含 noop/inert/有卡；`noop` 标记 `changed:false` 的本地成功（`fast-noop` 结果）；`mode=fallback` 仅候选但回落（`not-fast` 不记）。
- 当前缺口：无阶段耗时（仅总 `ms`）、无轮转/上限、`why` 在 fast 成功时不记（不需要）、`explain` 不读 `fast-think-log` 的统计（只列最近条目）；隐私上 `text` 截 80 字、盘面只存 stateId；P2 加轮转/导出/删除与 trace 负反馈。
- P2 扩展（未做）：`fast/traces.jsonl`（fast/慢 apply/只读/反馈）、`suggest` 聚类、`propose` 草稿+回放、`approve/reject/enable/disable/rollback`、从 trace 学别名/配方、负反馈自动禁用（如连续 2 次/负反馈率 >25%）、沙箱（无网络/无 fs/超时）。

### 4.11 安全与不剧透

- **不读解**：快路径只用 `techniques.mjs` 的候选/规则与 `validateSnapshot`；不调用求解器；`下一步` 只跑最后数/排除法/唯一余数，取一个 placement；`检查` 只校验；`explain` 只做模式匹配。无完整解输出面。
- **不静默改盘**：仅显式短命令/带 quote 的成立技巧；问句/假设被分类门挡掉；任何 `apply` 失败不落盘；无完全把握 → `next()`。
- **不误改**：选区为准；`inert` 不 apply；no-op 无卡；`applyAction` 的给定锁定/重复/非法 coordinates/候选/链校验全部生效；技巧 apply 失败回落主模型；命令失败本地明示。
- **不吞消息**：回落只 `yield* next()` 一次；不预写状态；用户取消信号优先（abort 已测：不调模型、无 chunk、无 fast 日志）。
- **隐私/隔离**：状态/日志在 `~/.dsh/state/sudoku-board/`，不自动入仓/上传；日志只留前 80 字与 stateId；快路径按 `sessionId` 找 live/sidebar/reference，不跨会话取盘（`fastCurrentState` 只认本会话；`fastUndoBase` 无本会话盘即拒绝）；quote 仍按 stateId 权威，reference 的 `sessionId` 用于审计；跨 session 引用是否应直接拒绝待产品拍板。P2 加保留期/清理/导出/关闭日志。

### 4.12 为什么前台能“不花模型 token”

快路径在 `llm/stream` 的 waterfall 中直接 `yield` 文本 chunk（`synthesizeTextChunks`：`block-start` → `text-delta` → `block-end` → `finish`），**不调用 `next()` 到 adapter**，所以没有推理请求、没有工具调用、没有第二个 agent/模型；只消耗本地 CPU 与磁盘 I/O。省下的是该回合的主模型生成；会话消息仍按正常 assistant 消息提交，下一轮慢模型会看到它，因此“省当轮 token”不等于“以后永远不花”。后台 Agent Teams 的 token 另计，且应设预算/WIP 上限，不与前台节省混算；P1 可先用 `fast-think-log` 统计命中次数，乘以基线模型耗时/成本估算价值（待埋点）。

## 5. 度量与验收

### 5.1 指标定义与采集

| 指标 | 公式/口径 | 数据源 | P1 目标/说明 |
|---|---|---|---|
| `fast_ms` | 进入 `llm/stream` 监听 → 快路径完成（apply/persist/组答）；日志 `ms` 当前在 yield 前记 | `fast-think-log` | p50 ≤100ms、p95 ≤300ms；不含浏览器渲染；样本 ≥30 个真实命中 |
| `e2e_first_visible_ms` | 用户点发送 → 首段文字/新卡可见（浏览器测量） | 前端/手动计时（待埋点） | P1 先记录基线，不设硬门槛；与 `fast_ms` 分列 |
| `model_ms` | 主模型路径同起点 → 最后 chunk（或首 token 另列） | 慢路径/日志（待埋点） | 基线待测；`fallback` 日志的 `ms` 仅回落决策耗时，**不可当 model_ms** |
| `fast_hit_rate` | `count(mode=fast)` / `count(mode ∈ {fast, error, fallback})`；候选回合计 | `fast-think-log` | P1 ≥60%；`not-fast`（问句等）不在分母；低于 50% 不扩大默认开启 |
| `local_takeover_rate` | `count(fast or error)` / 候选回合 | 同上 | P1 ≥75%；体现“没调模型”的比例 |
| `fallback_correctness` | 回落回合 `next()` 恰好一次、无预写、无卡、原文到达；测试+日志 `why` | fake-stream 测试 + 日志 | 100%；每个 `why` 可解释（reference-missing/unsupported-technique/selection-mismatch/technique-not-matched/no-simple-step/no-selection/apply-failed…） |
| `mis_apply` | 快路径写入后：下一手 `撤销`/「不对/错了」/人工复核判错；或确定性 ops 与指令不符 | `fast-think-log`+`vibe-log`+会话；P1 用 `undo_after_fast` 近似，P2 trace 精确 | 验收/测试 = 0；线上确认 1 例即停用对应规则并复盘；不接受“命中率换误改” |
| 辅助 | `error_rate`、`noop_rate`、`inert_rate`、`fallback why` TopN、p95 by kind | 日志 | 周度跟踪；`error` 高看格式/盘面，`fallback` 高看别名/检测器/训练 |

### 5.2 日志字段（当前实际 vs 建议）

- 已落：`at`、`agent`（`sudokuagent`）、`version`（1）、`sessionId`、`mode`（fast/fallback/error）、`kind`、`rule`、`why`/`detail`（回落/错误）、`text`（前 80 字）、`ms`、`stateIdBefore`、`stateIdAfter`、`inert`、`card`、`chars`。
- 建议 P1.5/P2：`quoteStateId`、`selectionCount`、`fallbackStage`、`warnings` 数、阶段耗时 `msPlan/msApply/msPersist`、`textHash`；轮转（如 2000 条/5MB）；trace 另存 `fast/traces.jsonl`（含反馈/接受度）。不要写完整盘面/完整解。

### 5.3 测试矩阵

| 层 | 必测用例 | 现状（2026-12-21 09:13 核验） |
|---|---|---|
| Planner 单测 | 分类顺序/锚定；技巧需 quote；问句/假设；unsupported/未命中/选区不符；混名句部分命中 + 未命中提示；unsupported 混入整句回落；inert 无卡；no-op；apply 失败；撤销/下一步/检查 | 已覆盖命令/quote/问句/inert/unsupported/单技巧/**混名句部分命中**/删除无 quote/填给定报错/撤销（含手工改盘后拒绝）/全标/重标/下一步/检查；**no-op 已补**：删除不存在的候选 9（`s-noop`，ops 非空但无可删 → 无卡 + `noop:true`）、已填同一数字（`s-noop2`）、全标后重标（`s-auto`）；warning 透传（`s-warn`） |
| Fake `llm/stream` 集成 | 命中 → 不调 `next()`、无模型 chunk、新卡/reference/live/镜像正确；回落 → `next()` 一次且无预写；关闭/辅助 `purpose`/非冻结 → `next()`；**工具续步 → `next()`**；**terminal 通知不重放旧命令**；**abort**；日志/错误 | 已覆盖命中、回落、开关、辅助、非冻结、auto-on/subagent、**工具续步（tool result/assistant-after-user/结构化 tool-result）**、**terminal 通知（background job/Background subagent/Agent … sent a message:/checkpoint 后置 → next()，旧命令不重跑、fast 日志/live 不变）**、**abort（不调模型、无 chunk、无 fast 日志）**、混名句、填给定报错、**s-race 竞态仍用 live**、**s-nostate 无本会话盘不跨会话写**、**技巧 apply-failed 回退且不落盘**、**选区不匹配回落**、**手工改盘后撤销不误删** |
| 真实状态/卡片 | `cardFence` 经 Client 反解析 stateId 与 Host 一致；新卡可继续编辑/选格；侧栏刷新可见；旧卡保留；无变更无卡；撤销回原盘；失败无半落盘 | `apply`/vibe/techniques 旧测试覆盖；**fast 专属真机 UI 冒烟未做**（经典 45/45、默认 6 runs/60 checks 是旧能力回归，不能替代 fast 验证） |
| 回归 | `npm test` 全部测试文件；`ui-check` 默认/经典；旧 tag/`backtrack`/`:analyze`/`:hint` 不变 | **product-analyst 实跑 `npm test`：8 文件全过**（含 `fastthink`）；`ui-check` 未跑 fast 场景；最终以集成时再跑为准 |
| 安全/隐私 | 不输出解/未填全盘；`下一步` 单步；日志不写完整盘面；跨 session 不串盘；环境变量 kill；默认 auto 不误开 subagent | 部分覆盖（subagent、auto-on）；解泄露/跨 session 引用/日志内容需补 |

### 5.4 验收标准

**P1 验收清单（以下全部有证据才算完成）：**
1. 接线：`llm/stream` 在 loop 用户回合命中即本地回；回落/关闭/辅助/工具续步/abort 均 `next()`；`/sudoku-fast-think`、`sudoku_fast_think` 可用；`fast-think-sessions.json`、`fast-think-log.jsonl` 落盘。
2. 正确：`apply` 全走 `applyAction`；有改动必带原样 `cardFence`、无改动/只读/失败无卡；inert 不 apply；选区权威；混名句说明未命中；命令失败本地解释；`撤销` 仅安全时执行。
3. 安全：无解泄露；无“问句/假设”改盘；`reference-missing`/`unsupported`/`selection-mismatch`/`apply-failed` 回落且无预写；`no-quote` 删候选不误删。
4. 证据：planner 单测 + fake-stream（含工具续步/abort/混名句/apply-failed）+ 真实 UI 冒烟（quote→技巧→新卡→撤销；clean；inert 无卡；回落）；`npm test` 纳入 fastthink 并全过；旧 `ui-check` 回归（如跑）；文档（README/GUIDE/设计状态）与实际一致。
5. 度量：采 ≥30 个本地命中样本 `fast_ms`；输出 hit/fallback/error 计数与 Top fallback why；`fast_ms` p95 ≤300ms、mis_apply=0、fallback 100%；否则不宣称达标。
6. 默认策略：auto-on 仅限有数独状态的会话；显式 off 立即生效；环境变量可全局关；subagent 不自动开。

**当前状态（Lead 收尾对齐，09:15）**：1 的代码与单测已过；2 的代码路径/混名句/unsupported/inert/填数失败/apply-failed/选区不符/手工改盘撤销均有测试；**no-op 文案/无卡/`noop:true` 日志 + warning 透传已实现并测试**（`s-noop`/`s-noop2`/`s-warn`）；3 的无解泄露（无读解路径）、跨 session 引用（按 stateId 权威，未硬拒）、日志内容（只记 rule/stateId/ms/前 80 字）仍无独立评审；4 的 `npm test` **8 文件全过**（Lead 09:15 复跑），**真机 UI 冒烟未做**；5 的 fake Host no-op clean 30 次 p50 0.27ms/p95 0.67ms 仅是本地微基准，**不算真实回合/端到端时延**；6 已实现/测试（auto-on、explicit on/off；真实会话 `status` 自动开启与 `explain` inert 由 Lead 实测；`explain` lossless JSON 已修）。结论：**可称“P1 内置快路径已接线、8 文件测试全过、真实会话自动开启与 explain 已核”；不可称“P1 验收完成/已实测提速”**。

**P2（自进化，先设计后做）：** trace 收集（fast/慢 apply/只读/反馈）→ `suggest` 给出重复模式（≥3 次、≥2 个不同 state、接受率 ≥80%、无负反馈）→ 主模型草案 + 回放/反例测试 → **用户明确批准** → 启用 → 监控/负反馈 → 自动禁用/回滚。验收沿用设计：3–5 条模拟轨迹可建议；审批后同输入本地命中；异盘面/前提不满足回落；负反馈/回滚生效；脚本沙箱无网络/无 fs/超时；不自动改仓库。

### 5.5 节奏

- 每次集成后：跑 §5.4 的证据项；抽 10 条 `fast-think-log`（fast/fallback/error 各若干）人工核对；有 `mis_apply` 或 fallback 异常先停规则再修。
- 每周：`fallback why` TopN → 别名/新检测器/新命令候选；`error` 归类到格式/校验/盘面；性能样本更新；隐私/留存检查。
- 后台产能：任务板 WIP 上限（如每人 1–2 个）、每个变更必须带测试/反例/复核；无独立 QA 的改动不得改默认策略。

## 6. 风险、开放问题与决策建议

| # | 风险/开放问题 | 现状/证据 | 建议/决策 |
|---|---|---|---|
| R1 | 工具续步 / 后台通知误拦（**已修+回归**） | `findCurrentUserText`：非 user role、结构化 tool-result → `''`；`injectionKind` 分 transparent（跳过）与 terminal（`background job`/`Background subagent`/`Agent … sent a message:`/checkpoint → `''`，不回落旧 user 文本）；测试覆盖 tool continuation、assistant-after-user、结构化 tool-result、4 种 terminal 通知 + 旧命令不重跑；abort 另测 | 保持；真实 DSH 通知文案变化时先补 `injectionKind`/测试；不得退回“只向前找 user”或把 terminal 当 transparent |
| R2 | 无 quote 写命令 base / 跨会话（**已修+回归**） | `fastCurrentState` 只认本会话 live/sidebar；无盘 → `no-state` 回落；`executeFastDecision` 不再 fallback `'current'`；`fastUndoBase` 同样本会话校验；`s-race`/`s-nostate` 已测 | 风险关闭；后续重构保持“无本会话盘面不写盘、不借别会话盘”，并保留 s-race/s-nostate 回归 |
| R3 | 混名句“部分命中本地”策略（**已定**） | 已确认：matched 部分应用 + `未命中：…未应用`；**任一被点名技巧 unsupported，或一个都没命中 → 整句回落**；测试覆盖“三数对 + 三剑鱼”部分命中 | 保留并明说未命中；风险是用户觉得“解释太浅/为什么没做三剑鱼” → 在短答里已有未命中行；若负反馈集中，再评估“混名句全回落”，用日志/反馈决定 |
| R4 | 技巧 no-op 文案 / 补候选语义（**已修+测试**） | `autoCandidates:'missing'` 可能把未标候选当可删项；实际无可删时 `changed:false`；现技巧 no-op 文案 = `prefix` + 「盘面没有变化，未生成新卡。」，命令 no-op 各有明确文案；`changed:false` 永不回卡；`s-noop`/`s-noop2`/`s-auto` 测试；日志 `noop:true` | 保持；若后续出现技巧 active-but-noop，可加“可先全标候选”提示；当前常识路径已有明确文案 |
| R5 | 撤销边界 | `fastUndoBase` 依赖 `vibe-log` + 本会话 live stateId 精确匹配；restore 跳过；手工改盘/第二次撤销 → 本地拒绝（已测）；无本会话盘 → 拒绝 | P1 保持“只撤销最近一次且盘面精确匹配”；补“主模型 apply 后撤销”用例；P2 记录 `undoStateId` 统一快/慢与 redo |
| R6 | 默认 auto-on 范围/真实会话验证 | auto 依据 per-session live/sidebar/ref；显式 on 对空会话生效但无盘命令回落 `no-state`；subagent 无状态不 auto；显式 off/环境变量 kill 已测；真实会话 `status` 自动开启、`explain` 87853f95 inert 已核（Lead 实测） | 保持“显式 off 最高优先 + 环境变量 kill + subagent 不 auto”；真机再跑一轮 UI/日志观察误拦；`not-fast` 不记 fallback |
| R7 | 后台质量 / 独立复核 | 本轮 QA 未独立、任务板未登记；Lead 实现 + 文档；**文档已同步**（根 README/插件 README/design/SKILL/techniques + 本文；`npm test` 8 文件全过由 Lead + product-analyst 各自实跑）；**真机 UI/日志抽样/独立复核未做** | 发布后按 §5.4 补 UI 冒烟 + 30 样本 + 独立复核；未跑 UI 不写 UI 通过 |
| R8 | 指标基线缺失 | 无真实 `fast_ms`/`model_ms`/命中率/e2e 样本；fake Host no-op clean 30 次 p50 0.27ms/p95 0.67ms 只是无写盘微基准；日志只有总 `ms`、无轮转 | 先采 30+ 真实命中样本再谈“快 X 倍”；日志加阶段耗时/轮转；`model_ms` 另埋点；不要用 fake/服务端预算当端到端成绩 |
| R9 | 命令成功但既有盘面错误被忽略（**已修+测试**） | `applyAction` 的 warnings 现经 `fastWarningsNote` 追加到短答（`提示：…`，≤2 条、每条 ≤120 字；技巧跳过失效候选避免重复）；`s-warn` 测试：填 r5c8=9 + 原有 `r2c2:5` 失效候选 → 短答提示 + 新卡；`检查` 仍列全部 | 保持；如需更短可改为“另有 N 条，可发检查”（当前已带具体警告，信息更足） |
| R10 | 记录/回溯/快慢撤销语义 | `撤销` 本地；`回溯/回到之前没错误的盘面` 回落主模型；`记录` 仍是 tag；快路径不生成 tag 快照 | 文案/指南明确三者区别；别把 `backtrack` 纳入快路径除非明确设计；P2 再评估“记录/回溯”快命令 |
| R11 | 隐私/日志增长；仅经典盘/仅目录内技巧 | `text` 前 80 字写本地日志；无轮转；reference 200 条；混沌盘拒绝；AIC 等仅目录 | 本地-only；P1 加轮转/上限/清理说明，P2 导出/删除/关闭日志；P1 遇目录外/混沌盘明确回落，不假称支持；按 fallback why 补 detector/别名 |

**Top 3（给 Lead 的收尾建议）**：
1. **R3 + R4 + R9（信任语义）**：混名句的“未命中”、no-op 的“盘面不变”、命令的 warnings 必须让用户一眼读懂；否则快反而伤信任。
2. **R7 + R8（证据门槛）**：独立复核 + 真机 UI 冒烟 + 采基线；文档已同步但仍需最终 diff 核对；没有这些不能对外说“P1 验收完成/快了多少”。
3. **R5 + R2 + R6（边界回归）**：手动改盘后撤销、reference 比 live 新、真实会话 auto-on 误拦，三项各补一个回归/观察再扩大默认范围。

## 7. 附录

### 7.1 关键文件

| 路径 | 角色 |
|---|---|
| `dsh/plugins/sudoku-board/lib/fast-think.mjs` | 纯 planner：`classifyFastText`、`planFastTurn`、`nextStepText`、`describeFastCandidate`、`findCurrentUserText`、`FAST_AGENT`/`FAST_THINK_VERSION` |
| `dsh/plugins/sudoku-board/index.js` | 接线：`isLoopRequestShape`、`sessionHasSudokuState`、`fastSessionState`、`appendFastLog`、`fastUndoBase`、`executeFastDecision`、`runFastTurn`、`ctx.on('llm/stream')`、`/sudoku-fast-think`、`sudoku_fast_think`、`sudoku_board`、`applyAction`、`validateSnapshot`、`GUIDE` |
| `dsh/plugins/sudoku-board/lib/techniques.mjs` / `-catalog.mjs` | 47 条目录、30 个 detector、`resolveTechniques`/`matchTechniques`/`parseVibeQuote`/`stripVibeQuotes` |
| `dsh/plugins/sudoku-board/lib/vibe-ops.mjs` | `applyOpsToState`、`stateIdOfState`（单一写盘/哈希实现） |
| `dsh/plugins/sudoku-board/scripts/techniques.mjs` | 本地 CLI（`match/list/show/resolve/detect/find`），调试/复现 |
| `dsh/plugins/sudoku-board/test/fastthink.test.mjs` + `{techniques,vibe,classic,host,backtrack,lint}.test.mjs`、`ui-check/run.mjs` | fast planner/fake-stream 集成（新增）与旧能力/UI 回归 |
| `docs/product-fast-think-architecture.md` | 本文（产品/架构答案） |
| `docs/vibe-sudoku-fast-think-design.md` | P1/P2 需求与详细设计（状态可能滞后，以 §8 核验为准） |
| `docs/sudoku-coach-techniques.md` | 技巧目录/检测器/CLI 契约与限制 |

### 7.2 命令与契约速查

```bash
# 测试（当前 package.json 含 8 个测试文件；fastthink 已于 09:04 加入）
cd dsh/plugins/sudoku-board && npm test

# 技巧验证 / 复现
node scripts/techniques.mjs match --text '> [r4c8,r5c8@Mefr#369e2254] 使用三剑鱼、组成了三数对（排除其它格子候选数）' --json

# 运行状态
tail -n 20 ~/.dsh/state/sudoku-board/fast-think-log.jsonl; cat ~/.dsh/state/sudoku-board/fast-think-sessions.json
```

- quote：`[cells@Puzzle#stateId]`（可带 `> `；cells 可空用于无选区引用；技巧/删候选必须非空）。
- `apply` 结果：`{ok, changed, stateId, undoStateId, diff, changes, warnings, errors, card, cardFence}`；`cardFence` 原样返回。
- `matchTechniques` 关键：`matched`、`inert`、`allNamedMatched`、`matchedTechniques`、`unmatchedTechniques`、`unsupportedTechniques`、`ops`、`selectionMatched`/`foundElsewhere`、`warnings`；选区为准；`inert` 无 ops。
- planner 返回：`{fallback:true, why, rule?, detail?}` 或 `{handled:true, kind, rule, apply?, textOnly?, inert?, ops?, base, baseStateId, selection?, source, text?, meta?}`；Host 的 `executeFastDecision` 负责 base/undo/apply/日志/卡片。
- 状态目录：`~/.dsh/state/sudoku-board/`（`SUDOKU_BOARD_STATE_DIR` 可覆盖；测试用临时目录）。`fast-think-sessions.json`/`fast-think-log.jsonl` 为 P1 新文件；`references/`、`live*.json`、`sidebar*.json`、`vibe-log.jsonl` 沿用 P0。

### 7.3 实现状态对齐（核验时点：2026-12-21 09:13 CST；以实际 `git status`/测试为准）

| 项 | 状态 | 证据/说明 |
|---|---|---|
| P0 vibe + 技巧引擎 | **已落地** | P0 `apply/reference`/新卡/撤销/镜像（`test/vibe.test.mjs`、`applyAction`）；47 目录/32 支持/30 detector（`test/techniques.test.mjs`）；经典 UI 45/45、默认 6/60（来自 README，非本文件实跑） |
| `lib/fast-think.mjs` + `index.js` 接线 | **已提交（本轮收尾 commit；HEAD 见 `git log`）** | planner（`classifyFastText`/`planFastTurn`/`nextStepText`/`findCurrentUserText`/`injectionKind`/`describeFastCandidate`）；`llm/stream`、`/sudoku-fast-think`、`sudoku_fast_think`、`fast-think-sessions.json`、`fast-think-log.jsonl`；R1/R2 已修；no-op/warnings 已修；`GUIDE` 已更新；`package.json` 含 8 文件；插件 disable→enable、真实会话 `status` 自动开启、`explain` 87853f95 inert、`explain` clean（无 quote 输出）已核（Lead 实测） |
| `test/fastthink.test.mjs` | **已提交（本轮收尾 commit）** | 覆盖 planner/命令/问句/inert/unsupported/混名句/工具续步/terminal 通知/abort/s-race/s-nostate/apply-failed/选区不匹配/手工改盘撤销/撤销/下一步/检查/auto-on/subagent/`/sudoku-fast-think`/`sudoku_fast_think`/日志/`explain` lossless/**no-op（s-noop/s-noop2）与 warning 透传（s-warn）** |
| 测试实跑 | **8 文件全过** | `cd dsh/plugins/sudoku-board && npm test`：client/host/backtrack/classic/vibe/techniques/fastthink/lint 全过（product-analyst 09:13 复跑；Lead 09:11 也跑过）；`fastthink.test.mjs` 单独跑亦过 |
| 文档 | **已同步** | 根 README/插件 README/design doc/SKILL/techniques doc 已更新 8 文件、P1 状态、安全边界、延迟口径、transparent/terminal 注入、no-op/warnings；`README.md` 已写“P1 更新/已接线”，无旧状态句 |
| 真机 UI fast 冒烟 / 真实时延 | **未做** | 经典 45/45、默认 6 runs/60 checks 是旧功能回归；fake Host no-op clean 30 次 p50 0.27ms/p95 0.67ms 不是真实回合；无端到端计时样本 |
| P2 自进化 | **未开始** | trace/suggest/propose/approve/rollback/sandbox/别名；设计见 design doc §4.6 |

**本次并行实况**：Lead 实现 fast path、收尾修复（R1/R2、transparent vs terminal 注入、no-op 文案、warnings 透传、`explain` lossless JSON）并同步文档/提交；dev-docs 更新失焦修复/计数；product-analyst 编写本文件、代码审阅 R1/R2/R3 并实跑 `npm test`。本文件由 product-analyst 主写，§4.5/§5.3/§6(R4/R9)/§7.3/§8 由 Lead 在收尾时按最终实现对齐。**无独立 qa-reviewer 签字、任务板未登记任务**。对外口径：**P1 内置快路径已接线、8 文件测试全过、真实会话自动开启与 `explain` 已核（Lead 实测）**；真机 UI/延迟采样/独立 QA 未做前，**不说“验收完成/提速倍数”**。
