# sudoku-board 交互性能基线（P0）与验收预算

> 脚本：`dsh/plugins/sudoku-board/ui-check/perf.mjs`（`npm run perf`）；命令/指标口径/报告 schema 见
> [`ui-check/README.md`](../dsh/plugins/sudoku-board/ui-check/README.md) 的「交互性能基准与预算」一节。
> 本文是 **P0 基线数字 + 预算表 + P1 前后对比** 的落档。预算常量在 `perf.mjs` 的 `BUDGETS`（每条带 `issue` 与 `note`）；
> `--json` 的 `budgets` 导出全部阈值，`violations` 列出超预算 diff。

- **采集日期**：2026-12-23 晚（P0）
- **基线 client**：`/tmp/sudoku-baseline-plugin/client.js`，sha256 `86c8149fd2feca811bfffb214b41efed0fa697641d628cbc5e0f53c8b8080a14`（P0 开工时的 `client.js` 快照，**不提交**；工作树随后被 P1 并行修改，所以基线采集用 `--client` 指向它）
- **采集环境**：macOS arm64 · Node v24.22.3 · Google Chrome 159.0.8154.113（`--headless=new --disable-gpu`）· 7 样本/交互 · auto1 15 次 · 草稿 9 次 · 重建 3 reps
- **采集命令**（基线）：
  ```bash
  cd dsh/plugins/sudoku-board
  node ui-check/perf.mjs --client /tmp/sudoku-baseline-plugin/client.js \
    --json --out /tmp/sb-work/perf-baseline.json --no-enforce
  ```
- **P1 后对比**：
  ```bash
  node ui-check/perf.mjs --json --out /tmp/sb-work/perf-current-final.json  # 当前工作树 client.js（最终 sha 96b6f08c…）
  # 修改后应 exit 0；若只看数字用 --no-enforce；报告里的 client.sha256 标识被测构建
  ```
- **结论**：77 条预算中 **基线 25 条超预算**（P1 目标）；P1.1 的 5 条、P1.2 的 15 条、P1.3 的 5 条（tick）。
  P1 落地后预算**不放松**（只按 issue 验收目标 + 噪声 headroom 设定；改动 fixture 需重采基线并更新本文）。

## 0. 基线超预算清单（25 项，按 P1 归属）

| P1 | 指标 | 基线 | 预算 | 依据 |
|---|---|---|---|---|
| P1.1 | `autoSinglePlan.zeroFill57.medianMs` | 1.17 ms | ≤1 ms | #3 57 候选格 0 填充 ≤1ms |
| P1.1 | `autoSinglePlan.nx25Full.medianMs` | 9.70 ms | ≤3 ms | #3 全标级联 ≤3ms |
| P1.1 | `autoSinglePlan.nx24Full.medianMs` | 10.84 ms | ≤3 ms | 同上 |
| P1.1 | `autoSinglePlan.nx32Full.medianMs` | 11.84 ms | ≤3 ms | 同上 |
| P1.1 | `autoSinglePlan.nx23Full.medianMs` | 6.42 ms | ≤3 ms | 同上（3 隐藏单，整盘扫描同量级） |
| P1.2 | `interactions.history18.clickEmptyCell.fullDraftWrites.max` | 1 | 0 | #4 纯选区点击 0 次整盘草稿重写 |
| P1.2 | `interactions.history500.clickEmptyCell.fullDraftWrites.max` | 1 | 0 | 同上（500 步） |
| P1.2 | `interactions.history18.clickFilledCell.fullDraftWrites.max` | 1 | 0 | #4 选区/高亮等 UI 状态不重写主草稿 |
| P1.2 | `interactions.history500.clickFilledCell.fullDraftWrites.max` | 1 | 0 | 同上（500 步） |
| P1.2 | `interactions.sideEffects.history18.selectionClick.fullDraftWrites` | 1（108.0 KB） | 0 | #4 纯选区点击不重写整条草稿 |
| P1.2 | `interactions.sideEffects.history500.selectionClick.fullDraftWrites` | 1（1,051.7 KB） | 0 | 同上（500 步） |
| P1.2 | `interactions.sideEffects.history18.selectionClick.fullPosts` | 1（/live 2,872 B） | 0 | #4 纯选区点击不触发整盘快照 POST |
| P1.2 | `interactions.sideEffects.history500.selectionClick.fullPosts` | 1（/live 8,715 B） | 0 | 同上（500 步） |
| P1.2 | `draft.steps500.payloadKB` | 1030.3 KB | ≤300 KB | #4 500 步草稿 ≤300KB 量级 |
| P1.2 | `draft.steps500.stringifyMs.median` | 4.5 ms | ≤3 ms | 300KB 目标下的合理上限（1MB 基线 4–6ms） |
| P1.2 | `sidebar.hidden8s.fetchGets` | 7 | 0 | #4 隐藏/后台 8s：0 GET |
| P1.2 | `sidebar.hidden8s.posts` | 2 | 0 | #4 隐藏/后台 8s：0 POST |
| P1.2 | `sidebar.visible8s.posts` | 2 | 0 | #4 状态未变不发送；心跳 POST 间隔 ≥10s |
| P1.2 | `sidebar.visible8s.heartbeatWrites` | 8 | ≤1 | #4 心跳 ≥10s（8s 窗口 ≤1 次写） |
| P1.2 | `sidebar.selectionClick.fullPosts` | 1（/sidebar 2,443 B） | 0 | #4 侧栏纯选区变化不触发整盘 /sidebar POST |
| P1.3 | `interactions.history18.clickFilledCell.tickMs.median` | 6.6 ms | ≤6 ms | #5 tick 目标 5ms + 1ms 噪声 headroom |
| P1.3 | `interactions.history18.clickEmptyCell.tickMs.median` | 6.1 ms | ≤6 ms | 同上 |
| P1.3 | `interactions.history500.candidateToggle.tickMs.median` | 17.8 ms | ≤12 ms | #5 tick 目标 10ms + 2ms headroom（含 500 步草稿写入） |
| P1.3 | `interactions.history500.fillDigit.tickMs.median` | 17.3 ms | ≤12 ms | 同上 |
| P1.3 | `interactions.history500.undo.tickMs.median` | 15.6 ms | ≤12 ms | 同上 |

> 注：基线 `tickMs` 包含点击路径上的草稿写入（500 步 v2 草稿 `stringify` 4.5–5.5ms + `setItem` 1.7–2.8ms）与整卡重渲染；
> P1.2 的 v3 草稿 + P1.3 的渲染拆分都会把它压下来。`netTickMs`（不含草稿序列化）基线 18 步 1.8–5.7ms / 500 步 1.6–3.2ms，
> 同一 6/12ms 预算下基线多数已满足（18 步 `clickFilled` 5.7 逼近 6ms）；它是「不含 draft」的对照视图，用于区分 P1.2/1.3 的贡献。

## 1. autoSinglePlan（Node vm；P1.1）

- `zeroFill57`：`test/classic.test.mjs` 同一构造（24 个 3–9 给定 + 每个空格候选 `[1,2]`，57 候选格、无裸单/隐藏单/过期候选）。
- `nx*Full`：`reference/Nx*.json` given → `createEditorState` → `autoCandidatesEditor` 全标后跑 `autoSinglePlan`，同时核对
  expected（fills / hidden / skipped / candidateCells）与幂等（再跑一次同引用、0 填）；不符为硬错误（`errors`，非预算）。
- 3 次 warmup + 15 次计时，中位/p90（p90 取升序第 ceil(0.9·n) 个）。Node 纯 CPU 微基准；同机两次采集差 ≤0.1ms（见 §9）。

| case | baseline median ms | p90 ms | budget | issue | result |
|---|---|---|---|---|---|
| zeroFill57 (57 candidate cells, 0 fills) | 1.17 | 1.5 | ≤1 ms | #3 | **OVER** |
| nx25Full (18 fills / 12 hidden) | 9.7 | 10.04 | ≤3 ms | #3 | **OVER** |
| nx24Full (11 fills / 9 hidden) | 10.84 | 11.2 | ≤3 ms | #3 | **OVER** |
| nx32Full (20 fills / 13 hidden) | 11.84 | 12.08 | ≤3 ms | #3 | **OVER** |
| nx23Full (3 fills / 3 hidden) | 6.42 | 7.12 | ≤3 ms | #3 | **OVER** |

## 2. 盘面规模（P1.3 非回归上限）

从 `seed/Mefr.json` 确定性构造（见 README 的四个 fixture 小节）；计数 `svg.querySelectorAll('*')` 与 `svg.outerHTML.length`。
与 issue #1 临时表里的 537 / 597 / 828 / 998 不是同一份状态/口径（当时临时状态未固化）；本表固定 4 个可复现 fixture，
P1.3 前后对比与 cap 用这 4 组数字。`fullAnnotated` 的 12 条链由 `addEditorLink` 校验（12 强链）、30 个候选色、2 个双色网。

| scenario | SVG elements | figure elements | candidates | hit targets | cand boxes | links | highlight nodes | serialized SVG KB | cap |
|---|---|---|---|---|---|---|---|---|---|
| midGame: Mefr 42/81 + 39 cand cells + 33 candColors (rest) | 404 | 419 | 110 | 0 | 33 | 0 | 0 | 73.2 | ≤650 |
| fullMarked: fresh Mefr 全标候选 (58 cells / 224 cands, rest) | 580 | 595 | 224 | 0 | 0 | 0 | 0 | 103.5 | ≤650 |
| hitLayer: fullMarked + select r1c2 + 链 tab (candidate hit layer) | 805 | 857 | 224 | 224 | 0 | 0 | 0 | 166.9 | ≤900 |
| fullAnnotated: +30 candColors +12 links +2 twoNets + highlight 5 + 候选色 (hit layer) | 979 | 1034 | 224 | 224 | 31 | 12 | 26 | 205.3 | ≤1150 |

## 3. 交互耗时（18 / 500 步草稿；P1.3 tick + P1.2 草稿）

- 草稿预置：`localStorage.setItem('sudoku-board:edit:v1:perf:<baseStateId>', raw)` + `__renderCard(card, 760, {sessionId:'perf', keepStorage:true})`；
  `data-sb-history-count` 断言 = 18 / 500。P0 基线用 v2 草稿（18 步 39.1KB / 500 步 1030.3KB）；P1.2 的 v3 草稿（8.5 / 131.1KB）由
  `T.buildDraftPayload` 生成（脚本自动检测导出；基线无该导出时回退 v2 复刻）。
- 动作与样本协议见 README。字段：`netTick`（点击→commit，剔除草稿序列化）、`tick`（点击→commit+点击路径 effects 落定，含草稿写入）、
  `frame`（点击→首个 rAF，headless 噪声大，仅趋势参考）、`draftWrites`（每样本写入次数/是否 full）、`svg muts`、`base muts`。
- 预算：`tick` 与 `netTick` 均 6ms（18）/ 12ms（500）= issue #5 目标 5/10 + 1–2ms 噪声 headroom；`base muts` 对选择/高亮为 0；
  选择/高亮点击的 `fullDraftWrites.max` = 0（P1.2）。

| history | action | netTick (excl draft) ms median / p90 | tick (incl. click-path effects) ms median / p90 | frame ms median / p90 | draft writes / sample (full) | draft done ms | SVG muts | base muts | budget netTick / tick |
|---|---|---|---|---|---|---|---|---|---|
| 18 | clickFilledCell | 5.7 / 8.7 | 6.6 / 9.6 **OVER** | 7.1 / 36.3 | 1 (1 full) **OVER** | 6.5 | 90 | 0 | ≤6 / ≤6 |
| 18 | clickEmptyCell | 5.2 / 7.1 | 6.1 / 8.1 **OVER** | 6.3 / 8.3 | 1 (1 full) **OVER** | 6 | 2 | 0 | ≤6 / ≤6 |
| 18 | candidateToggle | 3.9 / 7.9 | 5.1 / 9 | 5.3 / 9.3 | 1 (1 full) | 5 | 3 | 0 | ≤6 / ≤6 |
| 18 | fillDigit | 1.8 / 6.8 | 2.4 / 7.9 | 4.9 / 47.9 | 1 (1 full) | 2.3 | 95 | 1 | ≤6 / ≤6 |
| 18 | autoCandidates | 3 / 9.1 | 3.9 / 10.6 | 6.9 / 95.1 | 1 (1 full) | 3.8 | 3 | 0 | ≤6 / ≤6 |
| 18 | undo | 3.7 / 10.8 | 5.3 / 12.3 | 6.2 / 53.3 | 1 (1 full) | 5.2 | 3 | 0 | ≤6 / ≤6 |
| 500 | clickFilledCell | 1.6 / 7.3 | 10.5 / 26.3 | 14.2 / 45.2 | 1 (1 full) **OVER** | 10.4 | 89 | 0 | ≤12 / ≤12 |
| 500 | clickEmptyCell | 2.1 / 11.7 | 11.8 / 31.1 | 21.2 / 38.2 | 1 (1 full) **OVER** | 11.7 | 2 | 0 | ≤12 / ≤12 |
| 500 | candidateToggle | 3.1 / 8.4 | 17.8 / 24.9 **OVER** | 24.5 / 70.6 | 1 (1 full) | 17.8 | 3 | 0 | ≤12 / ≤12 |
| 500 | fillDigit | 3.2 / 7.9 | 17.3 / 25.6 **OVER** | 19.9 / 57.2 | 1 (1 full) | 17.2 | 94 | 1 | ≤12 / ≤12 |
| 500 | autoCandidates | 1.9 / 7.2 | 12 / 28.5 | 24 / 124.5 | 1 (1 full) | 12 | 3 | 0 | ≤12 / ≤12 |
| 500 | undo | 3 / 5.4 | 15.6 / 23.1 **OVER** | 19.5 / 53.8 | 1 (1 full) | 15.6 | 3 | 0 | ≤12 / ≤12 |

**纯选区点击副作用**（650ms 窗口，覆盖聊天卡 360ms `/live` debounce 与草稿 effect；`fullDraftWrites` = 主草稿 key 写入且 >1KB；
`fullPosts` = POST body ≥1KB；小选区同步 payload 不计）：

| history | draftWrites | fullDraftWrites | draft bytes | POSTs | full POSTs | POST bytes | GETs | budget fullDraftWrites / fullPosts |
|---|---|---|---|---|---|---|---|---|
| 18 | 1 | 1 **OVER** | 107996 | 1 | 1 **OVER** | 2872 | 0 | 0 / 0 |
| 500 | 1 | 1 **OVER** | 1051728 | 1 | 1 **OVER** | 8715 | 0 | 0 / 0 |

## 4. 重建证据（P1.3）

独立 `midGame` 卡（无草稿、无 sessionId → 无网络）；warmup 后每动作 3 reps，中位/最大；`MutationObserver` 挂在 figure（subtree、
attributes/childList/characterData），前/后按节点 identity 对比。静态层 = `[data-cell]` 填色 rect + 全部 `<line>`（网格/宫/边界）+
`[data-sb-value]` 已填数字；候选层 = `[data-sb-candidate]` 字形。

| action | SVG mutation records | added / removed | replaced SVG nodes | base mutations (max) | candidate glyph muts | replaced base | replaced digit | figure muts | tick / frame ms |
|---|---|---|---|---|---|---|---|---|---|
| selectionClick | 2 | 1 / 1 | 1 | 0 | 0 | 0 | 0 | 2 | 2.2 / 2.3 |
| highlightSwitch | 90 | 22 / 39 | 39 | 0 | 16 | 0 | 0 | 11 | 4.1 / 32.5 |
| toolSwitchBasic | 0 | 0 / 0 | 0 | 0 | 0 | 0 | 0 | 30 | 1.9 / 3.7 |
| toolSwitchToHit | 110 | 110 / 0 | 0 | 0 | 0 | 0 | 0 | 29 | 2 / 9.8 |
| toolSwitchBack | 110 | 0 / 110 | 110 | 0 | 0 | 0 | 0 | 30 | 1.6 / 2.1 |

- 基线结论：`selectionClick` 已经只改 overlay（2 条记录 / 1 个替换 = 选择框）；`highlightSwitch` 改 90 条（39 个高亮遮罩移除、
  22 个新增、16 个候选字 fill 属性）；`toolSwitchBasic` 0 条 SVG（只重建工具栏 30 条 figure 记录）；`toolSwitchToHit` 增加 110 个命中层
  rect（`figMutations` 29）；`toolSwitchBack` 移除 110 个（工具栏重建 30）。
- 预算盯的是「静态底盘/已填数字/候选字节点不被重挂/重挂零替换」：`baseMutations=0`、`replacedBase=0`、`replacedDigit=0`、
  选择与切工具的 `candidateGlyphMutations=0`、选择 `svgMutations ≤12`。基线全部满足（它已经是 React key 复用），P1.3 拆分后不得回退；
  P1.3 的收益主要落在 `tick`/`frame`/`figMutations` 与整卡重渲染（见 §3 与 §8 当前对比）。

## 5. 草稿（P1.2）

- Node 侧 `buildDraft()`：`开始` + 候选 −/+ 成对切换（真实 42 填 / 39 候选格 / 33 候选色题面）；P0 基线 = v2 形状
  `{v:2, base, editor, savedAt, history:{entries, current}}`；P1.2 起若 `T.buildDraftPayload` 导出则用**客户端真实格式**（v3 delta-chain）。
- 页内对同一 payload：`JSON.parse` 一次 → 9 次 `JSON.stringify(payload)` + `localStorage.setItem('perf:draft:<steps>', raw)`，中位/p90；
  `payloadKB = raw.length / 1024`。`observedSavePath` 来自交互样本里真实 `saveDraft()` 的 `setItem`（历史在样本中继续增长，字节数略高于静态 payload）。

| steps | format | entries | payload KB | bytes | JSON.stringify ms (median / p90) | localStorage.setItem ms (median / p90) | budget KB |
|---|---|---|---|---|---|---|---|
| 18 | v2 | 18 | 39.1 | 40039 | 0.3 / 0.9 | 0.1 / 0.3 | ≤55 |
| 24 | v2 | 24 | 51.4 | 52675 | 0.5 / 2.4 | 0.1 / 1 | ≤80 |
| 500 | v2 | 500 | 1030.3 | 1055078 | 4.5 / 7.1 **OVER** | 1.8 / 4.5 | ≤300 **OVER** |

- 基线真实保存路径（编辑样本里观测，28 次写入）：18 步历史增长到 46 条 → 中位 **70.4 KB/次**、`setItem` 0.2ms；500 步（500+28 → 截断 501 条）
  → 中位 **1,056.1 KB/次**、`setItem` 2.95ms（p90 4.8ms）。
- P1.2 后（v3 + 去抖 300–500ms）：点击样本窗口内不再出现草稿写入（去抖在窗口外；`observedSavePath` 为空）；草稿节直接测 v3 payload：
  8.5 / 10.0 / 131.1KB，`stringify` 0.1 / 0.1 / 0.4ms，`setItem` 0.0 / 0.0 / 0.1ms。
- P1.2 目标：500 步 ≤300KB；`stringify ≤3ms`、`setItem ≤4ms`（同 payload 页内）；18 步 ≤55KB、24 步 ≤80KB 为非回归 cap。

## 6. 侧栏同步与空闲（P1.2；420×760 侧栏，8s 窗口）

- 可见 8s：渲染后等 900ms（初始 GET + 180ms 初始 live 推送 + 轮询稳定）→ 重置计数器 → 8s + 120ms flush。读 `fetch` 包装
  （`fetchGets` / `posts` / `fullPosts` / `postBytes`）与 storage 包装（`heartbeatWrites` = `sudoku-board:sidebar-active` 写次数）。
- 隐藏 8s：重置 → `#sidebar-shell.style.display='none'` + 覆写 `document.hidden`/`document.visibilityState` 为 hidden +
  派发 `visibilitychange`（**两种可见性信号同时置隐藏**，P1.2 用任一判断都生效；`paneRect` 记录为 0×0）→ 8s + 120ms flush →
  恢复 display/属性并再派发 `visibilitychange`，等 900ms（恢复对齐在探针窗口外）。
- 纯选区（恢复可见后）：重置 → 点侧栏空格 `r4c1` → 650ms（覆盖 180ms debounce）；编辑：重置 → 点 `r4c2` → 候选页签 →
  点 `candidate:<第一候选>` → 700ms。`otherKeyWrites` 统计非主草稿、非心跳的 setItem（P1.2 的 `sudoku-board:edit-ui:v1:*` 小 key）。

| window | GET /current-card | POSTs (full) | POST bytes | heartbeat writes | draft writes | total storage ops | long tasks >50ms | budget |
|---|---|---|---|---|---|---|---|---|
| visible 8s (no edits) | 7 | 2 (2) **OVER** | 4886 | 8 **OVER** | 0 | 8 | 0 | GET ≤9; POST 0; heartbeat ≤1 |
| hidden 8s (doc.hidden + pane display:none) | 7 **OVER** | 2 (2) **OVER** | 4886 | 0 | 0 | 2 | 0 | GET 0; POST 0; heartbeat 0; longtask 0 |

**侧栏选区 vs 编辑探针**（`fullPosts` = POST body ≥1KB；`otherKeyWrites` = 小 UI key，P1.2 允许）：

| probe (650–700ms window) | POSTs (full) | POST bytes | draft writes (full) | draft bytes | other key writes (UI key) | heartbeat writes | budget |
|---|---|---|---|---|---|---|---|
| selection click (empty cell) | 1 (1) **OVER** | 2443 | 0 (0) | 0 | 0 | 1 | fullPosts 0; fullDraftWrites 0 |
| edit (candidate toggle) | 1 (1) | 2479 | 1 (1) | 6316 | 0 | 1 | fullPosts ≤2; fullDraftWrites ≤1 |

## 7. 预算与 P1 分工

- **预算位置**：`perf.mjs` 的 `BUDGETS`；`--json` 的 `budgets`（全部 77 条：`max / direction:'max' / unit / target / issue / note`）。
- **原则**（issue #1/#2）：先量再改；不改业务/DOM/数据契约；**不为了变绿抬预算**——预算 = issue 验收目标（+ 噪声 headroom 或非回归 cap）。
  绝对值 ms 受同机并行任务影响：计时预算看 7 样本中位（可 `--samples 9` 更稳）+ p90 参考；结构计数（GET/POST/写入/KB/节点/mutation）是精确判据。
- **P1.1**：§1 的 5 条 auto1 预算。落地后当前 `client.js` 实测 0.10–0.13 / 1.03–1.14 / 0.84–0.94 / 1.18–1.28 / 0.38–0.44ms（多次采集，见 §8）。
- **P1.3**：§2 元素 cap（不回退）、§4 静态层不被重挂（必须保持 0）、§3 `tick/netTick` 6/12ms、`frame` 相对基线下降。
- **P1.2**：§5 500 步 ≤300KB + stringify/setItem；§6 隐藏 8s 0/0、可见 8s 无编辑 0 POST 且心跳 ≤1、纯选区 0 full POST/0 整盘草稿；
  聊天卡 §3 纯选区/高亮点击 `fullDraftWrites.max=0` 与 §3 sideEffects `fullDraftWrites=0`、`fullPosts=0`。
- **不放进 `npm test`**：`perf.mjs` 约 90–120s 且依赖系统 Chrome；`npm run perf` 单独跑。`npm test`/`ui-check` 计数不变。

## 8. P1 合入后当前对比（P1.1 + P1.3 + P1.2 + 最终 delta）

- **最终 `client.js`**：sha256 `96b6f08c203e1ff72a064dd99fe8a2ec12a52e47da179864e757fae8a1927a39`（2026-12-24 00:15 版本；P1.1 auto1 优化 + P1.3 渲染拆分 + P1.2 草稿 v3/去抖 + 选区 UI key + 侧栏可见性门控/心跳/同步 + 最终 delta：`loadDraft` 载入时顺带清理过期的 `sudoku-board:edit:v1:*` key（干净盘面也执行）；不改渲染/auto1/同步/草稿格式）。
- **最终采集（默认 enforce）**：`node ui-check/perf.mjs --json --out /tmp/sb-work/perf-current-final.json` → **exit 0、`ok: true`、`violations: []`（77/77 预算全过）**，`durationMs 91001`，`errors: []`。
  同样参数加 `--client /tmp/sudoku-baseline-plugin/client.js` 即基线（25/77 超预算）。
- **与上一版 `329ddf65…`（`/tmp/sb-work/perf-current-prev-329ddf65.json`）对比**：结构计数完全一致（boardScale 404/580/805/979；rebuild 静态层 0、SVG mutation 记录 2 / 90 / 0 / +110 / −110；draft 8.5 / 10.0 / 131.1KB；sidebar 可见 GET 7/POST 0/心跳 0、隐藏 0/0/0/0、选区 POST 0、编辑 POST 1 + 草稿 4,542B；auto1 expected + 幂等全 true）。
  数值差异仅在噪声内：auto1 中位 0.10 / 1.10 / 0.94 / 1.28 / 0.43ms（上一版 0.10 / 1.11 / 0.87 / 1.22 / 0.40，差 ≤0.07ms）；点击 `tick` 18 步 0.8–5.5ms、500 步 2.0–5.3ms（上一版 0.6–1.6 / 0.5–1.7，均 ≤6/12；本次 `fillDigit` 18 步 5.5ms 最接近 6ms cap，p90 6.2）；`sidebar.edit` 探针 `fetchGets` 0 vs 1（轮询相位，不预算）。
- **人读复跑（默认 enforce）**：`node ui-check/perf.mjs` → **exit 0、`ALL BUDGETS MET ✓`**（sha `96b6f08c…`，`durationMs 90983`）；auto1 0.13 / 1.14 / 0.94 / 1.28 / 0.44ms；`tick` 18 步 0.7–3.3ms、500 步 1.7–4.9ms（`netTick` 同值）；draft 8.5 / 10.0 / 131.1KB；sidebar 可见 GET 7/POST 0/心跳 0、隐藏 0/0/0/0、选区 POST 0、编辑 POST 1 + 草稿 4,542B。日志 `/tmp/sb-work/perf-final-human.log`。
- 说明：P1.2 落地那次的 `329ddf65…` 采集与改动几乎同时（运行开始后 `client.js` 才停止变化）；`client.sha256` 记录的是实际被测构建。之后 `prune-on-load` 的最终 delta 无渲染/auto1/同步/草稿格式变化，本次重采确认数字一致（见上）。

| metric | P0 baseline | current | budget |
|---|---|---|---|
| auto1 `zeroFill57` median ms | 1.17 | 0.1 | ≤1 |
| auto1 `nx25Full` median ms | 9.7 | 1.1 | ≤3 |
| auto1 `nx24Full` median ms | 10.84 | 0.94 | ≤3 |
| auto1 `nx32Full` median ms | 11.84 | 1.28 | ≤3 |
| auto1 `nx23Full` median ms | 6.42 | 0.43 | ≤3 |
| boardScale `midGame` svgElements | 404 | 404 | ≤650 |
| boardScale `fullMarked` svgElements | 580 | 580 | ≤650 |
| boardScale `hitLayer` svgElements | 805 | 805 | ≤900 |
| boardScale `fullAnnotated` svgElements | 979 | 979 | ≤1150 |
| interactions 18 `clickFilledCell` tick / netTick ms | 6.6 / 5.7 | 4.7 / 4.7 | ≤6/≤12 |
| interactions 18 `clickEmptyCell` tick / netTick ms | 6.1 / 5.2 | 0.8 / 0.8 | ≤6/≤12 |
| interactions 18 `candidateToggle` tick / netTick ms | 5.1 / 3.9 | 4.6 / 4.6 | ≤6/≤12 |
| interactions 18 `fillDigit` tick / netTick ms | 2.4 / 1.8 | 5.5 / 5.5 | ≤6/≤12 |
| interactions 18 `autoCandidates` tick / netTick ms | 3.9 / 3 | 5.4 / 5.4 | ≤6/≤12 |
| interactions 18 `undo` tick / netTick ms | 5.3 / 3.7 | 4.6 / 4.6 | ≤6/≤12 |
| interactions 500 `clickFilledCell` tick / netTick ms | 10.5 / 1.6 | 4.7 / 4.7 | ≤6/≤12 |
| interactions 500 `clickEmptyCell` tick / netTick ms | 11.8 / 2.1 | 2.1 / 2.1 | ≤6/≤12 |
| interactions 500 `candidateToggle` tick / netTick ms | 17.8 / 3.1 | 5.3 / 5.3 | ≤6/≤12 |
| interactions 500 `fillDigit` tick / netTick ms | 17.3 / 3.2 | 2.9 / 2.9 | ≤6/≤12 |
| interactions 500 `autoCandidates` tick / netTick ms | 12 / 1.9 | 2.4 / 2.4 | ≤6/≤12 |
| interactions 500 `undo` tick / netTick ms | 15.6 / 3 | 2 / 2 | ≤6/≤12 |
| rebuild `selectionClick` svgMuts / replacedSvg | 2 / 1 | 2 / 1 | base 0 |
| rebuild `highlightSwitch` svgMuts / replacedSvg | 90 / 39 | 90 / 39 | base 0 |
| rebuild `toolSwitchBasic` svgMuts / replacedSvg | 0 / 0 | 0 / 0 | base 0 |
| rebuild `toolSwitchToHit` svgMuts / replacedSvg | 110 / 0 | 110 / 0 | base 0 |
| rebuild `toolSwitchBack` svgMuts / replacedSvg | 110 / 110 | 110 / 110 | base 0 |
| draft steps18 payloadKB / stringify ms | 39.1 / 0.3 | 8.5 / 0 | cap |
| draft steps24 payloadKB / stringify ms | 51.4 / 0.5 | 10 / 0 | cap |
| draft steps500 payloadKB / stringify ms | 1030.3 / 4.5 | 131.1 / 0.4 | ≤300 / ≤3 |
| sidebar visible8s GET / POST / heartbeat | 7 / 2 / 8 | 7 / 0 / 0 | ≤9 / 0 / ≤1 |
| sidebar hidden8s GET / POST / heartbeat / longtask | 7 / 2 / 0 / 0 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| sidebar selection-click POSTs full / fullDraftWrites / otherKeyWrites | 1 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / — |
| sidebar edit POSTs (full) / draftWrites (full) / otherKeyWrites | 1 (1) / 1 (1) / 0 | 1 (1) / 1 (1) / 0 | ≤2 / ≤1 / — |
| chat selection side effects 18/500: fullDraftWrites / fullPosts | 1 / 1; 1 / 1 | 0 / 0; 0 / 0 | 0 / 0 |

**读表要点**

- **P1.1**：auto1 5 项 0.10 / 1.10 / 0.94 / 1.28 / 0.43ms（基线 1.17 / 9.70 / 10.84 / 11.84 / 6.42；人读复跑 0.13 / 1.14 / 0.94 / 1.28 / 0.44）——全部达标且 expected 行为/幂等核对通过。
- **P1.3 + P1.2 草稿**：18 步点击 `tick` 0.8–5.5ms（人读复跑 0.7–3.3；基线 2.4–6.6）；500 步 2.0–5.3ms（人读复跑 1.7–4.9；基线 10.5–17.8，含 1MB 草稿写入）。
  `netTick` 与 `tick` 几乎相等（草稿写入已移出点击路径/由静态子组件隔离）；`frame` 仍受 headless 帧调度影响（噪声大，不设预算）。
- **P1.3 重建**：静态层指标（`baseMutations` / `replacedBase` / `replacedDigit` / 选择与切工具的 `candidateGlyphMutations`）保持 0；
  SVG mutation 记录数不变（`selectionClick 2`、`highlightSwitch 90`、`toolSwitchToHit +110`、`toolSwitchBack -110`——这些是 overlay/命中层的必要改动），
  但 `tick` 明显下降（两次采集：选择 2.2→0.5–0.9、高亮 4.1→0.9–1.2、切工具 1.9→0.5–1.7 / 2.0→1.8–2.7 / 1.6→0.9–1.1）；`figMutations` 仍为 29–30（工具栏 tab/选项重建，未纳入预算）。
- **P1.2 草稿**：v3 8.5 / 10.0 / 131.1KB（基线 39.1 / 51.4 / 1030.3）；500 步 `stringify` 4.5→0.4ms、`setItem` 1.8→0.1ms。
  `observedSavePath` 在当前构建为空：草稿写入已去抖到点击样本窗口（~50–100ms）之外，因此真实保存写入不在 `P.measure` 窗口内出现；
  草稿节改为直接对 v3 payload 测 `stringify`/`setItem`（及交互 side-effect 探针里的 `fullDraftWrites`）。
- **P1.2 选区/侧栏**：聊天卡纯选区点击 650ms 窗口 `draftWrites 0 / fullDraftWrites 0 / posts 0 / fullPosts 0`（仅 1 次小 UI key `otherWrites:1`）；
  侧栏可见 8s 无编辑 `GET 7 / POST 0 / 心跳写入 0`；隐藏 8s `GET 0 / POST 0 / 心跳 0 / longTask 0`（`totalStorageOps 1` 为隐藏时清理
  `sidebar-active` key 的 remove）；侧栏纯选区点击 `POST 0 / fullPosts 0 / draft 0`；编辑仍 `POST 1（full）+ 主草稿 1（4,542B）`。

## 9. 重复性与方差

同机两次独立采集（同一基线 client，`--client /tmp/sudoku-baseline-plugin/client.js --no-enforce`，串行）：

| 指标 | 第 1 次（`perf-baseline.json`） | 第 2 次（`perf-baseline-run2.json`） |
|---|---|---|
| auto1 zeroFill57 / nx25 / nx24 / nx32 / nx23（median ms） | 1.24 / 9.71 / 11.09 / 11.98 / 6.05 | 1.17 / 9.66 / 10.97 / 11.72 / 6.09 |
| 18 步净 tick `clickFilled` / `candidateToggle` / `undo`（netTick median ms） | 5.7 / 3.9 / 3.7 | 4.6 / 5.2 / 3.8 |
| 500 步 `tick` 中位范围（含草稿写入，ms） | 10.5–17.8 | 14.0–22.9 |
| 当前 P1 构建多次采集 `tick` 中位（18 / 500 步） | 0.6–1.6 / 0.5–1.7（`perf-current-prev-329ddf65.json`） | 1.3–4.9 / 1.0–5.7（`perf-default.log`）；最终 sha `96b6f08c…`：0.8–5.5 / 2.0–5.3（`perf-current-final.json`）、0.7–3.3 / 1.7–4.9（`perf-final-human.log`） |
| 重建 `selectionClick` / `highlightSwitch` / `toolSwitchToHit` SVG records | 2 / 90 / 110 | 2 / 90 / 110 |
| 草稿 18 / 24 / 500 KB | 39.1 / 51.4 / 1030.3 | 39.1 / 51.4 / 1030.3 |
| 侧栏 可见 8s GET/POST/心跳；隐藏 8s GET/POST | 6 / 2 / 8；7 / 2 | 7 / 2 / 8；7 / 2 |
| 超预算项数 | 25（最终 tick 6/12 口径） | 22（旧 tick 12/35 口径；该次 `fillDigit` 净 tick 偶发 7.2ms） |

结论：
- **结构计数完全可重复**（节点数、GET/POST、KB、草稿字节、mutation 记录、auto1 结果/幂等）。
- **Node auto1** 方差 ≤0.1ms；`zeroFill57` 基线 1.17–1.28ms（>1ms 稳定）。
- **交互 ms** 方差约 ±1–2ms（18 步）/±3–5ms（500 步，含阻塞草稿写入与同机负载）；`frame`/p90 受负载影响最大（headless 无 GPU，
  偶发 30–100ms 帧延迟，已按 p90 仅参考、预算只看中位）。因此 18 步 5ms 目标设 6ms budget、500 步 10ms 目标设 12ms budget；
  若 P1 后 `tick` 中位偶发超 6/12ms，先 `--samples 9` 复跑并对照同机 `netTick`、p90 与 `rebuild` 再判断。
- 采集时若同机有并行 Chrome/构建任务，ms 会整体偏高（本次 P0 采集期间工作树正被 P1 并行修改）；基线数字可复现，比较时以
  `--client` 同机先后两次采集为准。

## 10. 完整预算表（77 条：阈值 / 基线 / 结果 / 依据 / 说明）

### autoSinglePlan（#3 P1.1）

| metric | budget | baseline | result | issue | note |
|---|---|---|---|---|---|
| `autoSinglePlan.zeroFill57.medianMs` | ≤1 ms | 1.17 | **OVER** | #3 | 57 candidate cells / 0 fills ≤1ms (median of 15 Node runs) |
| `autoSinglePlan.nx25Full.medianMs` | ≤3 ms | 9.7 | **OVER** | #3 | full-marked 18-fill cascade ≤3ms |
| `autoSinglePlan.nx24Full.medianMs` | ≤3 ms | 10.84 | **OVER** | #3 | full-marked 11-fill cascade ≤3ms |
| `autoSinglePlan.nx32Full.medianMs` | ≤3 ms | 11.84 | **OVER** | #3 | full-marked 20-fill cascade ≤3ms |
| `autoSinglePlan.nx23Full.medianMs` | ≤3 ms | 6.42 | **OVER** | #3 | full-marked 3 hidden-single cascade ≤3ms (same full-board scan as the 18–20 cases) |

### boardScale（#5 P1.3 非回归上限）

| metric | budget | baseline | result | issue | note |
|---|---|---|---|---|---|
| `boardScale.midGame.svgElements` | ≤650 elements | 404 | pass | #5 | 42/81 + 39 candidate cells + 33 candColors at rest: non-regression cap (P0 ≈ 404) |
| `boardScale.fullMarked.svgElements` | ≤650 elements | 580 | pass | #5 | 全标候选 fresh Mefr (58 cells / 224 candidates) at rest: non-regression cap (P0 ≈ 580) |
| `boardScale.hitLayer.svgElements` | ≤900 elements | 805 | pass | #5 | full-marked + candidate hit layer (链 mode): non-regression cap (P0 ≈ 805) |
| `boardScale.fullAnnotated.svgElements` | ≤1150 elements | 979 | pass | #5 | hit layer + 30 candColors + 12 links + twoNets + highlight: non-regression cap (P0 ≈ 1000) |

### interactions（#5 P1.3 / #4 P1.2）

| metric | budget | baseline | result | issue | note |
|---|---|---|---|---|---|
| `interactions.history18.clickFilledCell.tickMs.median` | ≤6 ms | 6.6 | **OVER** | #5 | click filled cell (highlight) tick, 18-step ≤6ms (target 5 + 1ms noise headroom) |
| `interactions.history18.clickEmptyCell.tickMs.median` | ≤6 ms | 6.1 | **OVER** | #5 | click empty cell (selection) tick, 18-step ≤6ms |
| `interactions.history18.candidateToggle.tickMs.median` | ≤6 ms | 5.1 | pass | #5 | candidate toggle tick, 18-step ≤6ms |
| `interactions.history18.fillDigit.tickMs.median` | ≤6 ms | 2.4 | pass | #5 | fill digit tick, 18-step ≤6ms |
| `interactions.history18.autoCandidates.tickMs.median` | ≤6 ms | 3.9 | pass | #5 | 全标候选 tick, 18-step ≤6ms |
| `interactions.history18.undo.tickMs.median` | ≤6 ms | 5.3 | pass | #5 | unified 撤销 tick, 18-step ≤6ms |
| `interactions.history500.clickFilledCell.tickMs.median` | ≤12 ms | 10.5 | pass | #5 | click filled cell tick, 500-step ≤12ms (target 10 + 2ms noise headroom) |
| `interactions.history500.clickEmptyCell.tickMs.median` | ≤12 ms | 11.8 | pass | #5 | click empty cell tick, 500-step ≤12ms |
| `interactions.history500.candidateToggle.tickMs.median` | ≤12 ms | 17.8 | **OVER** | #5 | candidate toggle tick, 500-step ≤12ms |
| `interactions.history500.fillDigit.tickMs.median` | ≤12 ms | 17.3 | **OVER** | #5 | fill digit tick, 500-step ≤12ms |
| `interactions.history500.autoCandidates.tickMs.median` | ≤12 ms | 12 | pass | #5 | 全标候选 tick, 500-step ≤12ms |
| `interactions.history500.undo.tickMs.median` | ≤12 ms | 15.6 | **OVER** | #5 | unified 撤销 tick, 500-step ≤12ms |
| `interactions.history18.clickFilledCell.netTickMs.median` | ≤6 ms | 5.7 | pass | #5 | click→commit excluding draft serialization, 18-step ≤6ms (target 5 + 1ms headroom) |
| `interactions.history18.clickEmptyCell.netTickMs.median` | ≤6 ms | 5.2 | pass | #5 | click→commit excluding draft serialization, 18-step ≤6ms |
| `interactions.history18.candidateToggle.netTickMs.median` | ≤6 ms | 3.9 | pass | #5 | click→commit excluding draft serialization, 18-step ≤6ms |
| `interactions.history18.fillDigit.netTickMs.median` | ≤6 ms | 1.8 | pass | #5 | click→commit excluding draft serialization, 18-step ≤6ms |
| `interactions.history18.autoCandidates.netTickMs.median` | ≤6 ms | 3 | pass | #5 | click→commit excluding draft serialization, 18-step ≤6ms |
| `interactions.history18.undo.netTickMs.median` | ≤6 ms | 3.7 | pass | #5 | click→commit excluding draft serialization, 18-step ≤6ms |
| `interactions.history500.clickFilledCell.netTickMs.median` | ≤12 ms | 1.6 | pass | #5 | click→commit excluding draft serialization, 500-step ≤12ms (target 10 + 2ms headroom) |
| `interactions.history500.clickEmptyCell.netTickMs.median` | ≤12 ms | 2.1 | pass | #5 | click→commit excluding draft serialization, 500-step ≤12ms |
| `interactions.history500.candidateToggle.netTickMs.median` | ≤12 ms | 3.1 | pass | #5 | click→commit excluding draft serialization, 500-step ≤12ms |
| `interactions.history500.fillDigit.netTickMs.median` | ≤12 ms | 3.2 | pass | #5 | click→commit excluding draft serialization, 500-step ≤12ms |
| `interactions.history500.autoCandidates.netTickMs.median` | ≤12 ms | 1.9 | pass | #5 | click→commit excluding draft serialization, 500-step ≤12ms |
| `interactions.history500.undo.netTickMs.median` | ≤12 ms | 3 | pass | #5 | click→commit excluding draft serialization, 500-step ≤12ms |
| `interactions.history18.clickEmptyCell.fullDraftWrites.max` | ≤0 count | 1 | **OVER** | #4 | pure selection click writes 0 full draft payloads (18-step history) |
| `interactions.history500.clickEmptyCell.fullDraftWrites.max` | ≤0 count | 1 | **OVER** | #4 | pure selection click writes 0 full draft payloads (500-step history) |
| `interactions.history18.clickFilledCell.fullDraftWrites.max` | ≤0 count | 1 | **OVER** | #4 | filled-cell click (selection+highlight only) writes 0 full draft payloads (18-step) |
| `interactions.history500.clickFilledCell.fullDraftWrites.max` | ≤0 count | 1 | **OVER** | #4 | filled-cell click writes 0 full draft payloads (500-step) |
| `interactions.history18.clickEmptyCell.baseMutations.max` | ≤0 count | 0 | pass | #5 | selection click must not mutate cells/grid/placed digits |
| `interactions.history500.clickEmptyCell.baseMutations.max` | ≤0 count | 0 | pass | #5 | selection click must not mutate cells/grid/placed digits (500-step) |
| `interactions.history18.clickFilledCell.baseMutations.max` | ≤0 count | 0 | pass | #5 | highlight switch must not mutate cells/grid/placed digits |
| `interactions.history500.clickFilledCell.baseMutations.max` | ≤0 count | 0 | pass | #5 | highlight switch must not mutate cells/grid/placed digits (500-step) |
| `interactions.sideEffects.history18.selectionClick.fullDraftWrites` | ≤0 count | 1 | **OVER** | #4 | pure selection click: 0 full draft writes in the 650ms window |
| `interactions.sideEffects.history500.selectionClick.fullDraftWrites` | ≤0 count | 1 | **OVER** | #4 | pure selection click: 0 full draft writes in the 650ms window (500-step) |
| `interactions.sideEffects.history18.selectionClick.fullPosts` | ≤0 count | 1 | **OVER** | #4 | pure selection click: 0 full-board /live or /sidebar POSTs (payload ≥1KB) in the 650ms window |
| `interactions.sideEffects.history500.selectionClick.fullPosts` | ≤0 count | 1 | **OVER** | #4 | pure selection click: 0 full-board POSTs (payload ≥1KB) in the 650ms window (500-step) |

### rebuild（#5 P1.3）

| metric | budget | baseline | result | issue | note |
|---|---|---|---|---|---|
| `rebuild.selectionClick.baseMutations.max` | ≤0 count | 0 | pass | #5 | selection click: 0 mutations on [data-cell]/grid lines/placed digits |
| `rebuild.selectionClick.replacedBase.max` | ≤0 count | 0 | pass | #5 | selection click: 0 base DOM nodes unmounted/replaced |
| `rebuild.selectionClick.replacedDigit.max` | ≤0 count | 0 | pass | #5 | selection click: 0 candidate glyph nodes unmounted/replaced |
| `rebuild.selectionClick.candidateGlyphMutations.max` | ≤0 count | 0 | pass | #5 | selection click: 0 candidate glyph mutations |
| `rebuild.selectionClick.svgMutations.max` | ≤12 count | 2 | pass | #5 | selection click changes only the selection overlay (P0 baseline 2 records; cap 12) |
| `rebuild.highlightSwitch.baseMutations.max` | ≤0 count | 0 | pass | #5 | highlight switch: 0 mutations on [data-cell]/grid lines/placed digits |
| `rebuild.highlightSwitch.replacedBase.max` | ≤0 count | 0 | pass | #5 | highlight switch: 0 base DOM nodes unmounted/replaced |
| `rebuild.highlightSwitch.replacedDigit.max` | ≤0 count | 0 | pass | #5 | highlight switch: 0 candidate glyph nodes unmounted/replaced |
| `rebuild.toolSwitchBasic.baseMutations.max` | ≤0 count | 0 | pass | #5 | tool switch (highlight→candidate): static base/digits untouched |
| `rebuild.toolSwitchBasic.replacedBase.max` | ≤0 count | 0 | pass | #5 | tool switch: 0 base nodes replaced |
| `rebuild.toolSwitchToHit.baseMutations.max` | ≤0 count | 0 | pass | #5 | tool switch to 候选色 (hit layer appears): static base untouched |
| `rebuild.toolSwitchToHit.replacedBase.max` | ≤0 count | 0 | pass | #5 | tool switch to 候选色: 0 base nodes replaced |
| `rebuild.toolSwitchToHit.replacedDigit.max` | ≤0 count | 0 | pass | #5 | tool switch to 候选色: 0 candidate glyph nodes replaced |
| `rebuild.toolSwitchToHit.candidateGlyphMutations.max` | ≤0 count | 0 | pass | #5 | tool switch to 候选色: 0 candidate glyph mutations |
| `rebuild.toolSwitchBack.baseMutations.max` | ≤0 count | 0 | pass | #5 | tool switch 候选色→highlight: static base untouched |
| `rebuild.toolSwitchBack.replacedBase.max` | ≤0 count | 0 | pass | #5 | tool switch back: 0 base nodes replaced |

### draft（#4 P1.2）

| metric | budget | baseline | result | issue | note |
|---|---|---|---|---|---|
| `draft.steps18.payloadKB` | ≤55 KB | 39.1 | pass | #4 | 18-step draft payload non-regression cap (P0 baseline ≈ 39 KB) |
| `draft.steps24.payloadKB` | ≤80 KB | 51.4 | pass | #4 | 24-step draft payload non-regression cap (P0 baseline ≈ 51 KB) |
| `draft.steps500.payloadKB` | ≤300 KB | 1030.3 | **OVER** | #4 | 500-step draft ≤300KB target (P0 baseline ≈ 1,030 KB) |
| `draft.steps500.stringifyMs.median` | ≤3 ms | 4.5 | **OVER** | #4 | 500-step JSON.stringify ≤4ms with a ≤300KB payload (P0 ≈ 5.5ms at 1MB) |
| `draft.steps500.setItemMs.median` | ≤4 ms | 1.8 | pass | #4 | 500-step localStorage.setItem ≤4ms with a ≤300KB payload (P0 ≈ 2–5ms at 1MB) |

### sidebar（#4 P1.2）

| metric | budget | baseline | result | issue | note |
|---|---|---|---|---|---|
| `sidebar.hidden8s.fetchGets` | ≤0 count | 7 | **OVER** | #4 | hidden 8s: 0 GET /current-card (both document.hidden + pane display:none) |
| `sidebar.hidden8s.posts` | ≤0 count | 2 | **OVER** | #4 | hidden 8s: 0 POSTs |
| `sidebar.hidden8s.heartbeatWrites` | ≤0 count | 0 | pass | #4 | hidden 8s: 0 sidebar-active heartbeat writes |
| `sidebar.hidden8s.longTasks` | ≤0 count | 0 | pass | #4 | hidden 8s: 0 long tasks (>50ms) |
| `sidebar.visible8s.posts` | ≤0 count | 2 | **OVER** | #4 | visible 8s with no edits: no full heartbeat POST when state is unchanged (P0 posts 2× at 4s/8s) |
| `sidebar.visible8s.heartbeatWrites` | ≤1 count | 8 | **OVER** | #4 | visible 8s: heartbeat interval ≥10s → ≤1 sidebar-active write (P0 writes every 1s ≈ 8) |
| `sidebar.visible8s.fetchGets` | ≤9 count | 7 | pass | #4 | visible 8s polling non-regression cap: ≤9 GETs keeps follow latency ≤2s (1.2s poll) |
| `sidebar.selectionClick.fullPosts` | ≤0 count | 1 | **OVER** | #4 | sidebar pure selection change: 0 full-board POSTs (payload ≥1KB) in 650ms (P0 posts 1 full snapshot) |
| `sidebar.selectionClick.fullDraftWrites` | ≤0 count | 0 | pass | #4 | sidebar pure selection change: 0 full draft payload writes |
| `sidebar.edit.fullPosts` | ≤2 count | 1 | pass | #4 | sidebar edit still syncs within 650ms: 1–2 full POSTs allowed (P0 1) |
| `sidebar.edit.fullDraftWrites` | ≤1 count | 1 | pass | #4 | sidebar edit persists the draft at most once in the 700ms window |

---

> **P2/P3（多卡/长会话 + Host 同步）** 的基线、预算（+37 条 → 总 114 条）与最终对比见 [`perf-p2-p3.md`](perf-p2-p3.md)；
> 本文的 P0/P1 数字、77 条预算与阈值保持不变。
