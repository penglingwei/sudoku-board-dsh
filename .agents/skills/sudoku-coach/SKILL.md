---
name: sudoku-coach
description: 用极简命令驱动 sudoku.coach 游玩页：填数（F）、填候选（C）、画格子颜色（K）、画边界（B），并读取/校验盘面状态。用于 MaEw《Double-Stuffed Crust #1》等混沌数独，以及 Mefr《A Sudoku You'll Never Solve》经典 9×9 数独的记盘/分析/提示/回溯。
---

# sudoku-coach 极简操作

**核心命令只有 4 个**：`F` 填数、`C` 填候选、`K` 画格子颜色、`B` 画边界。辅助 3 个：`I` 初始化、`R` 读盘、`X` 清盘。所有命令都是**幂等 set 语义**（先读当前状态，只点需要变化的格/边），不会因为页面按钮是 toggle 而反删。

## 快速开始

```bash
# 项目根：/Users/penglingwei/Documents/Sudoku
node .agents/skills/sudoku-coach/scripts/sudoku.mjs I            # 打开/接管页面、关弹窗、切多面板（幂等）
node .agents/skills/sudoku-coach/scripts/sudoku.mjs R            # 读盘
node .agents/skills/sudoku-coach/scripts/sudoku.mjs F r7c1=1     # 填数
node .agents/skills/sudoku-coach/scripts/sudoku.mjs B r7c1\|r7c2 # 画边界
```

- `I` 会自己找 CDP：默认端口 `9333`；没有浏览器时自动起 headless Chromium（Node ≥22）。可用 `SUDOKU_CDP_PORT` / `SUDOKU_PROFILE` / `SUDOKU_CHROME_BIN` 覆盖。
- 命令可写全称或单字母：`init/read/clear/fill/cand/color/border` = `I/R/X/F/C/K/B`。
- 默认题：`https://sudoku.coach/zh-cn/s/MaEw`；换题：`I https://sudoku.coach/zh-cn/s/<id>`。

## 命令速查

| 命令 | 语法 | 语义 |
|---|---|---|
| `I` / `init` | `I [url]` | 接管页面，处理 cookie/欢迎/开始/继续弹窗，切到「更多面板布局」，滚到顶。幂等。 |
| `R` / `read` | `R [--json] [--full]` | 输出紧凑盘面：`D:` 9 行（`.`=空）、`C:` 候选、`K:` 颜色（>18 格时只给计数）、`B:` 边界条数。`--json` 给原始结构；`--full` 列出全部颜色分组。 |
| `X` / `clear` | `X` | 清空所有单元格：出数、候选、格子颜色、快速绘画线（走菜单「清空所有单元格」）。 |
| `F` / `fill` | `F <cell>=<digit>`；`F <grid>`；多赋值空格分隔 | 填出数。`<grid>` = 9 行用 `/` 分隔的 81 字符（`.`/`0` 空），整盘覆盖；赋值只改指定格；`=0` 清出数。只对“当前值≠目标”的格动作，已对则跳过。 |
| `C` / `cand` | `C <cell>=<digits>`；多赋值 | 把该格候选设为**恰好** `<digits>`（如 `=129`）；`=` 清空；已有其它候选会被删。格上已有出数时报错，先清出数。 |
| `K` / `color` | `K <color>=<cells>`；`K <cell>=<color>`；`K <map>` | 把指定格颜色设为**恰好**该单色（清旧色再上色）；`none` 清色。`<color>` 可用 `blue purple magenta green grey red lime yellow orange white`，或 `A..I`（= 区域色 1..9）。`<map>` = 9 行 `/` 分隔的 81 字符，`A..I` 映射到同样的 9 色，`.`/`0` 清色，**整盘 exact**。 |
| `B` / `border` | `B <edge>...`；`B <map>`；`B clear` | 画区域边界线。`<edge>` = 两个相邻格 `r1c1|r2c1`（以 `\|` 分隔），默认蓝色；显式形式为**增量/幂等**（已存在同色边跳过）。`<map>` = 9 行 `/` 分隔的区域图，自动在所有相邻异区格之间画线，**整盘 exact replace**（先清旧线）。`B clear` 清全部线。 |

### 坐标、颜色、网格

- 格：`r1c1`..`r9c9`（行 r、列 c），或短写 `a1`..`i9`（`a`=第 1 列，`1`=第 1 行；`a1` = 左上格）。两者等价，输出统一 `r/c`。
- 边：`r1c1|r2c1` 表示两相邻格的公共边（上下或左右相邻均可）。
- 方向：`r1c1` 左上，行向下、列向右；提示方向见规则参考。
- 颜色顺序：`blue, purple, magenta, green, grey, red, lime, yellow, orange, white`；`A..I` 对应前 9 色。题图里的 A..I 区域字母只是映射别名，不是逻辑断言。
- 网格：`563874291/891235746/...`（9 行 × 9 字符，`/` 可换成换行）；也可直接 81 字符无分隔。

## 最省 token 的写法

```bash
# 1) 整盘填解：1 条命令 ≈ 90 字符（对比 81 个 cell=digit 赋值）
F 563874291/891235746/746592318/374619825/925487163/287361459/138926574/652148937/419753682

# 2) 整盘区域着色：1 条命令（区域图 A..I）
K AABBBBCCC/AAAAABCCC/AADDBBCEC/DDDBBFEEC/DFFFFFGEE/DDHFFFGEE/DHHIIIGEE/HHHIIIGGG/HHHIIIGGG

# 3) 整盘区域边界：1 条命令，自动算 55 条内部边并画线（exact replace）
B AABBBBCCC/AAAAABCCC/AADDBBCEC/DDDBBFEEC/DFFFFFGEE/DDHFFFGEE/DHHIIIGEE/HHHIIIGGG/HHHIIIGGG

# 4) 单步逻辑落地：接受 step 后直接按 ui_ops 执行
F r7c1=1
B r7c1|r7c2

# 5) 候选 / 颜色局部改
C r1c1=129
K red=r1c1,r2c1
K none=r1c1
```

- 完整 MaEw 演示：`I` → `X` → `F <解>` → `K <区域图>` → `B <区域图>` → `R`；约 300 字符命令覆盖 81 数字 + 81 着色 + 55 边。
- 比 `r1c1` 更省时用 `a1`（`F a1=5` 6 字符 vs `F r1c1=5` 8 字符）；逻辑协议/`solver` 使用 `r1c1`，脚本两者都收。

## 重要语义与坑

- **顺序**：建议 `I → F → C → K → B → R`；`B` 放最后最稳。脚本在 `F/C/K` 开头会按 `Escape` 退出快速绘画/选择态，但手工在页面上操作时不要边画边选。
- **网站只校验拉丁方阵**：`MaEw` 的 `puzzle-def` 里 `regions:[]`，`givenConstraints` 只有 `cosmeticText`；外圈数字是装饰文本，网站不检查区域/和值；`基础规则` 只有「拉丁方阵」，无 3×3 宫。区域、候选、颜色、边界都要解题者自己维护；不要以为填对拉丁方阵就完成了混沌数独。
- **出数/候选/颜色/线在 UI 层都是 toggle**：脚本已做 set 语义；如果绕过脚本手动点，重按同值会删、同色会删、同线会删。
- **候选只能在没有出数的格上**：`C` 遇到已有出数的格直接报错；先 `F ...=0` 清出数或 `X`。
- **颜色是“单色 exact”**：`K red=r1c1` 会清掉该格原有其它色；`K <map>` 会重设全部 81 格；`K none=...` 清色。
- **边界是装饰线**：默认色 `blueHeavy`；`B` map 只画内部区域边界（不画外框）；`B` 显式边只增/改，不删未列出的线；`B clear` 清全部。
- **`C` 在 step-008 的用法是 UI 工作候选**（`candidate_mark`，consistent），不是逻辑必然；逻辑删除由 `candidate_elim`（32 格-数字）承担。不要把它演示成“这些数都可行”。
- **`X` 不是“重置计时/历史”**：它等价菜单「清空所有单元格」，清所有用户内容但可撤销；要彻底重开用刷新/重新开始（脚本未封装，避免误清进度）。
- **依赖页面版本**：脚本用页面内 `jX3` 状态和 `#jX14q/#jX11o/#jX1cz/#jX2sb` 等 id；站点大改版可能失效，会显式 `ERR:` 报错。细节见 `references/interaction.md`。

## 与逻辑线（solver）对接

逻辑线在 `solver/`：规则机 `rule_engine.py`、状态 `state.json`（当前 v9 / accepted=[1..8]）、单步 `steps/step-001..008.json`、独立审计 `audits/step-001..008.json`、报告 `reports/audit.md`、协议 `PROTOCOL.md`。
- 单步 `ui_ops` 的 `F/C/K/B` 语法与本 skill 一致，可直接执行；已接受的 8 步全部可重放（`examples/MaEw-accepted-steps.sh`）：`F r7c1=1`、`B r7c1|r7c2` → 9 色 K → `F r1c3=3` + 2 条 B → `K blue=8 格` → `K orange=9 格` → 11 条 B → `F r7c7=5` → `C` 8 格。
- 建议流程：`rule_engine.py check step` → `logic-auditor` 审 → `apply` 更新 `solver/state.json` → 用本脚本执行 `ui_ops` → `R` 读回核对（实测 `R --json` 与 `state.json` 逐项一致）。
- 规则、区域图、提示核对、整题唯一性结论见 `references/MaEw-rules.md`；交互细节/静态逆向见 `references/interaction.md`。

## 聊天盘面卡片 `sudoku-board`（显示用，不是操作命令）

## 聊天卡片 `sudoku-board`（可编辑）

要在聊天回复里展示带标注的盘面（而不是写 `F/C/K/B` 去改页面），用 `sudoku-board` Markdown 围栏：Client 端插件 `sudoku-board` 把它画成一张原生卡片。最少只需：

````markdown
```sudoku-board
{"title":"黄区 H · 关键一对","values":{"r7c2":3},"new":{"r7c2":3}}
```
````

- 字段：`title`、`subtitle`、`values`、`new`（蓝字）、`candidates`、`fills`+`palette`（颜色组）、`borders`（`r7c1|r7c2` 显式边）或 `regions`（区域网格自动边界）、`frames`（关键框）、`clues`（含 `second`、`hot` 只强调主提示）、`legend`、`notes`；均可省略。**默认不放 `legend`/`notes`**，靠标题/副标题 + 蓝字/蓝框 + 色块/粗边界 explain itself。完整示例 `dsh/plugins/sudoku-board/examples/hint-H.json`；字段/配色/限制/快照 schema 见 `dsh/plugins/sudoku-board/README.md`。
- 卡片静息时只展示；**focus/hover（手机点盘面）时在盘面下方弹出编辑工具条**：上排是选项键（随页签变化：数字 1–9 / 颜色九色 blue/magenta/green/orange/yellow/red/purple/grey/lime + 无色 / 链的 强链·弱链·自动·清除 / 高亮的 1–9·XY·清除 / 候选色的 九色 + 双值 + 双色 + 清除 / 上下左右边界），下排是功能键（混沌 `填数` `候选` `颜色` `边界` `高亮` `链` `候选色`；经典 `填数` `候选` `着色` `高亮` `链` `候选色`，无 `边界`）+ 选中信息 + `多选` + `重做`；**默认工具为「候选」**（点空格后直接按上排 1–9 开关候选）；点格子选中；编辑后 tag 实时更新（**状态摘要那行字已在 UI 取消**，不再显示 `进行中 · x/81 格 · 候选 … · 边界 …`；快照/Host 的 `summary` 字段仍保留），`重做` 两步确认；草稿按 `(sessionId, 原卡 tag)` 存本机 localStorage。编辑不改原消息围栏。
- **最新一张盘面卡自动置顶（可收起/展开、可拖动、可缩放、顶层、可在浮层里直接编辑）**：当它的盘面随上滑越过聊天滚动区顶边时，Client 用 `ReactDOM.createPortal` 把浮层挂到 `document.body`，`position: fixed`、`z-index:2147483000`（高于手机端 DSH whale 侧栏按钮 2147482999 / topbar / Modal / Toast），默认在滚动区顶部；原位盘面隐藏占位；旧卡不置顶。**若右侧栏「数独」可见/开启，聊天浮层默认关闭**（`localStorage['sudoku-board:sidebar-active']` 心跳，侧栏关闭后恢复）。右上角按钮与手机端 DSH 侧边栏开关（whale 按钮）同款：34×34、10px 圆角、平台底色、1px border-l2、`0 1px 6px rgba(0,0,0,.25)` 阴影、active 透明度 .72、20px 实心 `currentColor` 3×3 数独块图标；按钮位于浮层精确右上角，**收起/展开是同一位置同一枚按钮（不跳）**，按住按钮本身也能拖浮层；**悬浮按钮和展开的盘面都可按住拖动**到整个界面任意处（含 topbar 上方，与 whale 相同 3px 阈值、按钮夹在 4..vw-38/4..vh-38；位置锚点存 `localStorage`「sudoku-board:float-anchor:v1」）。**缩放**：`− 100% +` 按钮（×/÷1.15）、滚轮/Ctrl 滚轮（×/÷1.12）、触摸双指捏合；以右上角按钮为锚点，倍率存「sudoku-board:pin-zoom:v1」；手机默认紧凑，电脑端（宽 ≥1024）默认 520–640px 更大盘面。**record 快回**：收到 `@MaEw#<id>:record` 只读快照并快速确认（状态/变化），不要在该回合展开开发/分析；`sokonanoda_fast_think` 目前只覆盖 quiz 回合，不命中 record tag。

**电脑端键盘**：工具条活动时 `Q/W/E/H/L/K` 切 `填数/候选/颜色(经典着色)/高亮/链/候选色`（`R` 仅混沌切边界；等同点击页签，侧栏常驻工具条无需选格）；选格后 `1–9` 等价点击当前工具数字（填数/候选；高亮页签内 `1–9` 高亮数字、`X` 切 XY），`Backspace/Delete/0` 等价当前可用的清除；**候选色 K 内**：`B` 切 `双值`（只给未着色的双值格候选设候选色 white → 白色背景方框；已有其它候选色的候选跳过保留，不覆盖；**开启后自动跟随盘面**：候选/填数变化自动重算白框，失双值即移除、新双值未着色自动加白；再点 `双值`/`B` 关闭自动并移除白框）；`双色` 是独立页签（T）：4 组色弱友好预设色对（夜航蓝/亮黄、深松绿/亮粉、梅紫/嫩绿、中国红/晴空蓝；**A 恒深底白字 / B 恒浅底深字**，对比 5.1–8.1:1），每对各自 1 个候选数起点（`twoNets`）；点颜色对切换该网显示/隐藏（隐藏保留起点，再点恢复；无清除按钮），再点同候选取消该网；点候选可设/换起点（同一强关系网已属别对时移到当前对）；网内覆盖白框/旧色、网外保留；盘面变化自动重算；奇环提示；`清除` 只清非白候选色，保留双色网与双值白框。**高亮/候选色（2026-12-21 晚）**：高亮是 sticky 的——选空格（单选、多选加选/取消、拖框）不清高亮；只有点下一个高亮按钮、填数（→该数字）、选择已填数字（→该数字）、`清除`/`0` 才切/清；`Escape` 只清选区/退出多选、保留高亮。**候选数着色 = 带背景色的小方框**（浅色柔和底+深色字、暗色暗柔和底+浅色字；不是字色）；它是注解（存快照/live、不改 stateId）；`双值`=同一数字在行/列/宫恰 2 格候选（bi-local/共轭对；**不是**候选数=2 的格，那是 `XY`/双候选格）→ 白色背景方框，**不覆盖已有其它候选色**，与高亮独立；`双色`=起始格可达强关系网按 A/B 两色交替（默认蓝/橙；同格 2 候选 + 同数字共轭对强边；奇环会提示；网内覆盖、网外保留；不同起始网可并存）。展开的浮层**不是只读**：点格子选中后浮层内下方弹出同一工具条（选项在功能页签上方、默认候选、六页签、重做），改动实时更新同一 editor / 卡片 tag / 已改；浮层底部直接放 `记录 / 分析 / 提示` **三个按钮（没有二级菜单）**，可直接存快照并插入 tag（反馈在浮层内），**不再跳回原卡**；点浮层外收起工具条（多选/高亮状态保留）；拖动后 320ms 内不误触选格/按钮。

### 交互卡片 tag：record / analyze / hint（最高优先级）

用户点卡片上的 `记录` / `分析` / `提示` 按钮时，Client 先把**改后的盘面** POST 到 Host 快照（`~/.dsh/state/sudoku-board/`）再插入 tag；消息里出现的 tag 形如：

```
@MaEw#c4447320:record     历史信息记录（只归档）
@MaEw#c4447320:analyze    盘面分析（检查不符合逻辑的推导）
@MaEw#c4447320:hint       给提示（按当前盘面推下一步）
```

处理规则：
1. 用 `sudoku_board({"action":"latest"})` / `{"action":"snapshot","id":"<stateId>"}`，或直接读 `~/.dsh/state/sudoku-board/snapshots/<stateId>.json`（`latest.json`、`history.jsonl` 同目录；`history` 可看每次点击）。**快照是权威数据**，不是原围栏、不是 `sudoku_live`、也不是 `.browser/current-board.json` 的旧盘面。快照字段：`values`、`valuesText`、`candidates`、`colors`/`colorGroups`、`fills`、`borders`、`frames`、`clues`、`summary`、`edited`、`originalTag`、`stateId/tag/ref/purpose`。
2. 若 `snapshots/<stateId>.json` 不存在：告诉用户快照没收到，请再点一次 `记录/分析/提示`；不要拿原卡面的旧 marks 冒充改后盘面。无 `:purpose` 后缀的旧 tag 是历史遗留，也请用户重新点一次。
3. 按 `purpose` 行事（`sudoku-board:guide` 也注入同样规则）：
   - `record`：Host 已把本次点击追加进 `history.jsonl`；可把快照同步进工作区当前盘面记录（如 `.browser/user-state.json` / `.browser/current-board.json` / 历史记录），然后简短确认 `id/stateId/summary` 与变化；**不要主动分析或给提示**。
   - `analyze`：检查用户 marks 是否有不符合逻辑的推导——行列区数字重复；与 40 个主和值/4 个二层和值冲突（完全确定的段）；候选含同行/列/区已填数字、已排除候选（失效/不可能）；边界是否为规范区域边界；颜色是否跨区；若用户附了推理文字则逐步核对。报告“哪些有效、哪些有问题/可疑”，**不泄露未填答案**，不把存储解当作逻辑依据。
   - `hint`：以快照当前盘面为起点，用规则/求解器/本技能推**下一步**（给关键一对/下一步方向，不直接倒出未填答案）；开头说明依据的 `@id#stateId`。若用户同时问“我这样填对吗”，按 analyze 一并核对。
4. 处理完后记住：用户最新盘面 = 该快照（直到下一次 tag 或明确更新）；不要把 `sudoku_live`/旧 `.browser` 状态当最新。

## 经典数独（Mefr，`variant:"classic"`）

- **题目**：`Mefr` = 《A Sudoku You'll Never Solve》（Jeroen De Meyer，difficulty 10）——**标准 9×9 数独**：行/列/**3×3 宫** 1–9 不重复；**23 个给定**；无外围和值、无装饰约束、无额外变体（`custom_constraints:false`、`jX2c` 约束为空）；Z3 核验规则闭合且唯一解。给定网格见 `references/Mefr-rules.md`；参考数据 `dsh/plugins/sudoku-board/reference/Mefr.json`（3×3 区域+23 给定，不含解），初始卡 `seed/Mefr.json`。仅单数传播只推 5 格，逻辑极难；不泄露解/未填数。
- **卡片/标签**：`variant:"classic"`、`givens` 锁定（深色加粗）；用户填数蓝色（`data-sb-user`）；3×3 宫粗线自动画；无外围提示 → 紧凑方形盘；六个页签 **填数/候选/着色/高亮/链/候选色**（`Q/W/E/H/L/K` 切换，`R` 忽略；`着色` 是自由标注）；颜色/边界不参与规则校验（若旧数据有，验证时忽略）。tag 形如 **`@Mefr#<stateId>:record|analyze|hint`**；快照/live state 带 `variant`/`givens`/`values`（含给定）/`candidates`/`clues:null`。
- **当前（2026-12-20 晚）**：当前基准盘 = Mefr 初始盘 `@Mefr#f66219f4`（23 给定、0 候选、无边界）；基线记录 `@Mefr#f66219f4:record` 已存 `snapshots/f66219f4.json`/`latest.json`/`history.jsonl`。MaEw 完成盘仍在 `@MaEw#07eaa7b5:record`（可显式回溯）。
- **analyze**：给定必须都在且未被改/删；已填行列宫无重复；候选不得在已填格、不得含同行/列/宫已填数字；不要因颜色组/边界判错（经典里是标注）；无外围和值可查。报有效/无效，不读出未填答案。
- **hint**：按经典规则 + 当前给定/填数/候选推下一步（裸单/隐单/锁定候选/数对/链等），说明依据的 `@Mefr#stateId`；不念存储解，不替用户落子。
- **record**：只归档确认 `id/stateId/summary` 与变化，不主动分析/提示。
- **回溯**：自动回溯按当前题目隔离（Mefr 回合不会误选 MaEw 旧 tag）；若要回 MaEw 完成盘，显式 `id:"@MaEw#07eaa7b5:record"`。细节见 `references/Mefr-rules.md`。

## 回溯：回到之前没错误的盘面（backtrack）

用户说「回到之前没错误的盘面 / 回溯 / 回到上一个正确的盘面 / 退回到没出错的时候」时：
- 直接调 `sudoku_board({"action":"backtrack"})`（别名 `rollback`/`restore`）。Host 会从 `history.jsonl`（`记录/分析/提示` tag 点击记录）与 `snapshots/` 里按时间从新到旧找 **`record|analyze|hint`** 快照，逐个做错误校验（行列区重复、提示和值矛盾、失效候选、非规范边界、颜色跨区/超 9 格/重复等；`reference/MaEw.json` 仅区域+提示，不读答案），选**最近的没错误**的盘面，写回 `current-card.json` + 右侧栏 live state（`sidebar.json`/`sidebar-<sessionId>.json`）。
- 若用户消息里带明确 tag 且问“能回到这个盘面吗”（如 `@MaEw#7678caad:record`、`@Mefr#<stateId>:record`），传 `id:"<tag>"` 精确校验并恢复；`dryRun:"true"` 只预览。显式快照有错 / 找不到任何无错快照时 `ok:false` 且不改盘。
- **按题隔离**：自动回溯只扫当前题目（刚写过的 current-card → 否则最新快照的题目 → 否则 sidebar seed）；Mefr 回合不会自动恢复 MaEw 旧 tag（反之亦然）；显式 `id` 可跨题。
- 返回 `restored`（ref/stateId/summary/…）、`skipped`（被跳过的较新坏 tag 及 errors）、`previous`；回复说明恢复到的 tag/stateId/summary、跳过了哪些较新坏盘面（简短原因），并提醒**刷新页面**让右侧栏重新载入 `current-card`（旧页心跳可能还写旧状态）。只读校验/回溯不要重填盘面或拿当前坏 sidebar 覆盖；不要读取/念出存储解。
## DSH 右侧栏实时盘面（同款交互编辑器；无 tag 时先读它）

右侧栏「数独」（原「数独 · MaEw」，标签标题已通用化）已改为**与聊天卡片同款的可编辑 `BoardCard`**（不是 `sudoku.coach` 官网镜像；旧 `sudoku-live` 插件与 `sudoku_live` 工具已停用）。它从 `GET /sudoku-board/current-card` 载入当前基准盘（当前为 Mefr 初始盘 `seed/Mefr.json`；旧 MaEw seed 仍为 `@MaEw#262cd200`），编辑自动防抖/心跳 POST `/sudoku-board/sidebar`。优先顺序：
- 消息里有卡片 tag（`@MaEw#<stateId>:record|analyze|hint`）→ **以 tag 快照为准**（`sudoku_board latest/snapshot` 或快照文件），不要用侧栏状态覆盖。
- 右侧栏「数独」与聊天浮层是同一功能的两个入口：**侧栏可见时聊天浮层默认关闭**；侧栏工具条常驻（不需 focus/hover），固定行高不随工具切换/记录反馈改变盘面大小；侧栏顶栏隐藏 `@MaEw#<stateId>`/`@Mefr#<stateId>` 指纹（只显示 编号/已改/记录/分析/提示；单行无空行；大号按钮 32px；tag 反馈显示在工具条固定 note 行）；面板铺满侧栏并自适应（宽/高先到极限者），桌面/宽侧栏用大号按钮；侧栏内键盘数字同样生效。经典盘侧栏只显示 填数/候选 两个页签，note 显示 `快捷键 Q/W 切工具`。
- 消息里**没有** tag、但用户问当前盘面/卡住/下一步 → 先 `sudoku_board({"action":"sidebar"})`（别名 `live`；文件 `~/.dsh/state/sudoku-board/sidebar.json`、`sidebar-<sessionId>.json`）。返回 `{ok, source:'sidebar', sessionId, at, ageMs, state}`；`state` 是实时 marks（`purpose:'live'`、`stateId/tag/ref/originalTag/edited/values/valuesText/candidates/colors/colorGroups/fills/borders/clues/summary`；经典盘另有 `variant:"classic"`、`givens`；`originalTag` 是侧栏基准卡 tag）。若返回 `ok:false`/无状态，让用户打开右侧栏标签「数独」再问。
- 侧栏的 `记录/分析/提示` 按钮也会保存 tag 快照并插 tag 到输入框；用户点过的 tag 优先。
- 侧栏与聊天卡片是两个独立编辑实例（各有草稿；侧栏不参与聊天置顶/最新卡判定）；两者不一致时以用户最后操作/点击的 tag 为准，并在回答里说明依据的是哪一份（tag stateId 或 sidebar stateId）。
- 详见 `dsh/plugins/sudoku-board/README.md` 的「右侧栏同款编辑器」；旧镜像说明仅留档在 `dsh/plugins/sudoku-live/README.md` 顶部（已停用）。

## SCv7 盘面串更新

- 用户可能直接粘贴新的 `SCv7_32_...` 盘面串（在官方站做题时；离线镜像已停用，以下解码方法仅历史参考；现在优先让用户在聊天卡片/右侧栏同款编辑器里直接做，或从侧栏 `sidebar`/tag 快照读当前 marks）。旧镜像解码方法：页面里 `const S = jX2o.jXc8(scv7)`；`S.jXf` 的每格 `jX8k`=数字、`jX4z`=候选、`jX63`=颜色名；`S.jXu4`=按 `x/y=>x'/y'` 的线（`v.colour` 为 `redHeavy`/`blueHeavy` 等）；格对换算见 `.agents/skills/sudoku-coach/references/static-analysis.md` 或本次记录。当前最新记录：`.browser/current-board-card.json`（最新重发卡：12 格、候选 28 格、边界 24 条、palette 9 色、**tag `@MaEw#262cd200`**；由最新快照 `@MaEw#377b9b8d` + 应用 `r1c1` 去 2、`r1c2` 去 9 得到；已含 `r1c1` 补 5、去 8 与 `r1c2` 去 7/8、红组 `{5,9}`/`{4,7}`、row7 `c4–c6={2,6,9}`、row6 `c4–c6={1,3,4,6}`）。Host 快照 `884f3abf`、`6fe0888e`、`377b9b8d` 仍在；`.browser/user-state.json`/`.browser/current-board.json` 是较早的 12 格原始 SCv7 记录（旧候选已清理）。
- 下一步推理以最新快照或 `.browser/current-board-card.json` 的当前盘面为准；H 区相关和值已验算；`solver/state.json` 仍是旧的逻辑状态（只有 r7c1/r1c3/r7c7 与 G 区候选），不要把它当用户当前盘面（需要时再同步/重算）。
