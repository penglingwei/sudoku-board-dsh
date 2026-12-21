# MaEw《Double-Stuffed Crust #1》研究：规则 + 极简操作 skill

对象：<https://sudoku.coach/zh-cn/s/MaEw>（作者 Kaylee，难度 5/10，混沌数独）。
本仓库同时交付两条线：

1. **逻辑线**：规则机器 + 单步推演 + 独立审计三角色；规则形式化、40 个外圈提示核对、区域划分/唯一性；8 步初始推演全部独立审计通过（state v9）。
2. **交互线**：一个可加载的 skill `sudoku-coach` + 4 个核心命令（`F` 填数、`C` 填候选、`K` 画格子颜色、`B` 画边界），把整盘落盘/着色/画 55 条区域边界压成几行命令；已在真实页面完整跑通。

演示效果：![MaEw final board](artifacts/MaEw-final.png)（`artifacts/MaEw-final.png`）

---

## 0. 一句话结论

- **网站只校验拉丁方阵**（行/列 1–9；无 3×3 宫）。本题盘面**没有任何预填数**；外圈 40 个数字是 `cosmeticText` 装饰文本，网站不校验区域、不校验和值。真正的规则（9 个 4-连通 9 格区域各含 1–9 + 外圈和值）要解题者自己推、自己画。
- 外圈主提示 = 从边缘相邻格到**第一道区域边界**的连续格之和；4 个第二提示 = 到**第二道边界**的累计和（=第一段+第二段），不是只算第二段。
- 在「固定 API 解 + 区域连通」下，区域划分唯一（A–I）；若**不要求连通**，区域划分不唯一，所以连通性是关键约定（题目文字只说 "irregular 9 celled regions"，未显式写 connected）。
- 初始状态即可严格推出的第一步：left r7 主提示 = 1 ⇒ `r7c1=1` 且 `r7c1|r7c2` 是区域边界（step-001，auditor 独立 accept）。
- 到收尾时：**step-001..008 全部经 logic-auditor 独立 accept 并由规则机 apply**（state v9）：3 个确定数字、14 条已证边界、9 个同区组、G 完整区域、G 内 8 格 32 项候选删除 + 8 格工作候选；每步都有局部证明（step-005 显式声明连通性），不拿答案当前提。
- 4 个核心命令 + 网格/区域图写法：整盘填解、81 格着色、55 条区域边界各 1 条命令；完整演示约 280 字符命令。页面细节（cookie/开始/多面板/toggle/双击/拖拽）全部封装在脚本里。

> 两线已打通：accepted step 的 `ui_ops`（`F/C/K/B`）与 skill 命令同语法；已把 step-001..008 的 `ui_ops` 依次在真实页面执行并读回校验（`artifacts/MaEw-accepted-steps.png`）。

---

## 1. 逻辑线

### 1.1 规则形式化

| 项 | 规则 | 网站是否强制 |
|---|---|---|
| 拉丁方阵 | 每行、每列 1–9 各一次；**无 3×3 宫**（`regions: []`） | ✅ 强制（基础规则只显示「拉丁方阵」；无预填数） |
| 区域 | 9 个区域，每区 9 格，每区 1–9 各一次；区域布局未知；标准约定 4-连通 | ❌ 不编码/不校验（`regions` 为空） |
| 外圈主提示 | 从边缘相邻格沿行/列向内，到第一道区域边界的连续格和（含起点，不含边界后） | ❌ 仅 `cosmeticText` 绘制，不校验 |
| 第二提示（仅 4 个） | 从同一相邻格累计到第二道边界的和（第一段+第二段） | ❌ 同上 |

- 外圈提示数组：top `[20,19,3,8,7,11,12,13,20]`（第二 c6=28）；right `[12,17,8,5,9,14,11,19,16]`（第二 r7=16）；bottom `[10,9,26,17,11,17,25,11,9]`（第二 c1=25）；left `[11,23,11,14,9,10,1,13,14]`（第二 r6=17）。
- 第二提示语义排他核对：top c6=28=11+16（只算第二段 17≠28，多含一格 34≠28）；其余 3 个同理。
- 关键引理（step-002）：首段在同一行/列，数字互异 ⇒ k 格最大和 9/17/24/30；故主提示 >9 ⇒ 首段≥2 格；>17 ⇒ ≥3；>24 ⇒ ≥4。这给出不依赖答案的初始强推进入口。

### 1.2 区域与解（固定 API 解时）

区域唯一划分（A–I）：

```
A A B B B B C C C
A A A A A B C C C
A A D D B B C E C
D D D B B F E E C
D F F F F F G E E
D D H F F F G E E
D H H I I I G E E
H H H I I I G G G
H H H I I I G G G
```

解：

```
563874291
891235746
746592318
374619825
925487163
287361459
138926574
652148937
419753682
```

40 个提示逐条核对（首段长/数字和、第二提示到第二边界长度）见 `.agents/skills/sudoku-coach/references/MaEw-rules.md`。已知解仅作 oracle/sanity check，逻辑推演不得以它为前提；规则机默认模式不读它，`--oracle` 独立输出。

### 1.3 唯一性现状

- **oracle 层（固定已知解）**：固定解 + 连通时区域划分唯一（`analysis/solve_regions.py`；auditor 独立 Z3/精确覆盖复核；`rule_engine --deep` base_unique=true）；固定给定划分时数字解唯一（`auditor/fixed_region_digits.py`）；去掉连通时至少 5 个不同划分（`solver/audits/no_connectivity_counterexamples.json`）⇒ 连通性是关键前提。**这一层不能当作初始推演前提。**
- **初始状态层（不用答案，auditor `audit_full.py` 独立全模型 + rule_engine v1/v2 `--deep`）**：拉丁 + 9 个 4-连通区域 + 40 提示下，**整题解唯一** `(X,R) = (已知解, 给定划分)`；去掉连通则不唯一：存在另一组成立解，22 格数字不同（`solver/audits/no_connectivity_alt_solution.json`）。连通性约定与反例已在 `solver/reports/audit.md` 披露。

### 1.4 三角色与已接受推演

| 角色 | 文件 | 职责 |
|---|---|---|
| **rule-engine**（规则机器） | `solver/rule_engine.py`、`solver/state.json`、`solver/reports/rule-engine.md` | `init` / `validate-state` / `check <step>` / `apply`；默认局部证明→Z3 fallback，`--deep` 完整模型，`--oracle` 只做已知解对照；校验 40 提示/区域/同区/边界/候选/UI ops |
| **deduction-agent**（逻辑推演） | `solver/steps/step-NNN.json`、`solver/reports/deduction.md` | 一次一步；claims（digit/same_region/different_region/border/candidate_elim/candidate_mark）+ reasoning + ui_ops；不用答案作前提 |
| **logic-auditor**（逻辑校验） | `solver/audits/step-NNN.json`、`solver/reports/audit.md` | 独立证明/反例；判 entailed/valid、advances、是否循环/偷用答案；审规则机实现 |

**全部 8 步均已 `auditor verdict=accept` + rule-engine `apply`（state v9 / accepted=[1..8]）**：

| step | 结论 | ui_ops（已落页面） | 依赖/备注 |
|---|---|---|---|
| 001 | `r7c1=1`；`border r7c1\|r7c2` | `F r7c1=1`；`B r7c1\|r7c2` | left r7=1 ⇒ 首段单格 1。无连通/无答案。 |
| 002 | 9 组同区：A(7)=blue、C(5)=magenta、C2(2)=purple、B2(2)=green、E1(2)=grey、E2(2)=lime、G(8)=orange、L1(4)=yellow、I1(4)=red | `K <color>=<9 组>` | 首段互异上界引理（>9⇒≥2 格、>17⇒≥3、>24⇒≥4）。另 5 组 D1/D2/I2a/I2b/I2c 同理由引理成立，但 9 色已满，本步不写 claims/不着色（≠异区）。 |
| 003 | `r1c3=3`；`border r1c2\|r1c3`、`border r1c3\|r2c3` | `F r1c3=3`；`B r1c2\|r1c3 r1c3\|r2c3` | 反证 r1c3∈A + A 组 7 格/区域和 45/首段边界。无连通/无答案。 |
| 004 | A 扩为 8 格（+`r2c4`）同区 | `K blue=r2c4,r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2` | 反证 r2c4∉A；A 满 9 格（+r3c3,r3c4? 见 step reasoning）。无连通/无答案。 |
| 005 | G 完整 9 格区域：`r5c7,r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9` | `K orange=r5c7,...` | **显式使用连通性**（第 9 格必须 4-邻接 G0）+ 提示和方程。state `regions.orange`。 |
| 006 | G 的 11 条外边界（总边界 3→14） | 一条 `B r4c7\|r5c7 r5c6\|r5c7 ... r9c6\|r9c7` | 完整区域直接推出；rule-engine `local-region` entailed，无需 Z3。 |
| 007 | `r7c7=5` | `F r7c7=5` | 右 r7 主 11（E2 首段 2 格）+ 第二 16（G 内 r7c7 单格第二段）⇒ 16−11=5。 |
| 008 | 8 条 `candidate_elim`（32 格-数字）+ 8 条 `candidate_mark`（UI 工作候选） | `C r5c7=1234 r6c7=1234 r8c7=6789 r9c7=6789 r8c9=123678 r9c9=123678 r8c8=234789 r9c8=234789` | G 内 4 配对和 5/9/11/15 ⇒ 仅 3 种配对；candidate_elim 由 Z3 entailed；C/mark 是 UI-only，不宣称必然。 |

> 颜色限制说明：页面只有 9 个有效区域色（+白）。为避免「同色 = 同区」被误读，step-002 没给全部 14 组着色，而是 9 组 ≤9 色、其余仅逻辑说明。若需要全 14 组 claims，可放宽 rule-engine 的 ui_ops coverage（当前要求每条 same_region 有 K 覆盖；见 `solver/reports/rule-engine.md`）。
>
> 后续可继续（尚未落盘，deduction 已探针 entailed、留作报告）：A 完整 9 格 + `r1c4=8`/`r1c5=7` 等；B/C/D/E/F/H/I 各区域等。

---

## 2. 交互线：skill 与命令

### 2.1 Skill 位置

- `.agents/skills/sudoku-coach/SKILL.md`（已进入本会话 skill 目录，可用 `skill` 工具加载）
- 脚本：`.agents/skills/sudoku-coach/scripts/sudoku.mjs`
- 参考：`references/interaction.md`（实现/状态/坑）、`references/static-analysis.md`（源码级静态逆向）、`references/MaEw-rules.md`（规则/区域/提示核对）
- 示例：`examples/MaEw.commands`、`examples/MaEw.sh`
- 产物：`artifacts/MaEw-final.png`、`artifacts/MaEw-state.json`

### 2.2 四个核心命令 + 三个辅助

```bash
S=.agents/skills/sudoku-coach/scripts/sudoku.mjs
node $S I            # 初始化/接管页面：cookie、欢迎、开始、切多面板；幂等
node $S R            # 读盘：D 9行 / C 候选 / K 颜色 / B 边界数
node $S F r7c1=1     # 填数（也支持整盘 grid）
node $S C r1c1=129   # 填候选（exact set；空=清除）
node $S K blue=r1c1  # 格子颜色（exact 单色；A..I 区域色别名）
node $S B r7c1|r7c2  # 画边界（两相邻格的公共边）
node $S X            # 清盘（出数/候选/颜色/线）
```

- 单字母 = 全称：`F=fill`、`C=cand`、`K=color`、`B=border`、`I=init`、`R=read`、`X=clear`。
- 格坐标：`r1c1`..`r9c9` 或短写 `a1`..`i9`（`a`=第 1 列，`1`=第 1 行；`a1`=左上格）。
- `F` 还支持整盘 grid：`F 563874291/891235746/...`（`.`/`0` 空）。
- `K` 还支持区域图：`K AABBBBCCC/...`（`A..I` 映射到 9 色，`.`/`0` 清；整盘 exact）。
- `B` 还支持区域图：`B AABBBBCCC/...`（自动算所有内部异区边，exact replace；MaEw=55 条）；`B clear` 清全部线。显式边为增量/幂等。
- 所有命令 set 语义：先读状态，只对需变化的格/边动作；重跑安全。

### 2.3 Token 简化（实测字符数）

| 任务 | 传统逐格写法 | 本命令 | 字符数 |
|---|---|---|---|
| 整盘 81 格填解 | 81 × `rXcY=d` ≈ 650 字符 | `F 563.../891.../...` | ~91 |
| 整盘 81 格区域着色 | 81 × 赋值或 9 组 cells ≈ 500+ | `K AAB.../...` | ~91 |
| 55 条区域内部边界 | 55 × `rXcY\|rXcY` ≈ 660 字符 | `B AAB.../...` | ~91 |
| 完整演示 | 数百次 UI 操作/长脚本 | `I`+`X`+`F`+`K`+`B`+`R` | **~280 字符** |
| 单步：r7c1=1 + 边界 | 选格/面板/拖拽说明 | `F r7c1=1` + `B r7c1\|r7c2` | 8 + 11 |

整盘演示（真实页面已跑通，输出见 `artifacts/`）：

```bash
node $S I
node $S X
node $S F 563874291/891235746/746592318/374619825/925487163/287361459/138926574/652148937/419753682
node $S K AABBBBCCC/AAAAABCCC/AADDBBCEC/DDDBBFEEC/DFFFFFGEE/DDHFFFGEE/DHHIIIGEE/HHHIIIGGG/HHHIIIGGG
node $S B AABBBBCCC/AAAAABCCC/AADDBBCEC/DDDBBFEEC/DFFFFFGEE/DDHFFFGEE/DHHIIIGEE/HHHIIIGGG/HHHIIIGGG
node $S R
# 输出：ok fill 81 / ok color 81 cells / ok border 55 edges / D 9行解、C:-、K: 81 cells（9色各9）、B: 55
```

### 2.4 交互实现要点（详见 references/interaction.md）

- 盘面是 SVG；状态在 `window.jX3`（`jX3.jXs.jX4.jX4p`：cells / candidates `jX4z` / user colors `jX63` / lines `jXu4`）。坐标 = `.jX3r5` rect + `jX8c` + `jXkh`，每次命令实时读。
- 选格必须真实鼠标事件；Shift+单击多选；面板按钮用 DOM click。快捷方式：
  - `F` = 选格 → 点 `#jX14q` 对应数字（不用键盘数字路由，避开 `jXze` 歧义）；
  - `C` = 选格 → 点 `#jX11o` 数字（exact set：按当前差集删/加；有出数报错）；
  - `K` = 选格 → 清色按钮（索引 11）→ 目标色块；精确单色；
  - `B` = 点 `#jX2sb` 第 2 个工具（lineCorners）→ 每段真实拖拽 → Escape；map 形式先「清空所有线」再画；同色 toggle 已用状态差分规避。
- `multiPadLayout` 默认 false：必须菜单「切换到更多面板布局」；点「更多控制面板」只改 expandedControlGroups，不显示面板（已踩坑）。
- `X` 走菜单「清空所有单元格」：清出数/候选/颜色/线，可撤销；不是重置计时/历史。
- 颜色清色按钮（索引 11）有 <300ms 双击 → 清全盘颜色的坑：脚本只在选中格确有旧色时清色，且两次清色至少间隔 360ms；同格 300ms 内重击也做了 guard。
- 网站不校验区域/提示：填完拉丁方阵/页面无报错≠规则通过；用逻辑线/审计校验。
- 页面版本依赖：用 `jX3` 状态与 `#jX14q/#jX11o/#jX1cz/#jX2sb` 等 id；站点大改版可能失效，脚本会 `ERR:` 报错；`references/static-analysis.md` 记录源码依据。

### 2.5 聊天可编辑卡片 + 三类 tag 快照 `sudoku-board`（DSH Web 插件）

带标注的盘面不必以 PNG 或图片链接出现在回复里：`dsh/plugins/sudoku-board/` 把 `sudoku-board` Markdown 围栏里的紧凑 JSON 画成聊天里的原生盘面卡片；现在卡片**可直接在聊天里编辑**（填数 / 候选 / 颜色 / 边界），并可以把改后的盘面存成 Host 快照、插入三类 tag（记录 / 分析 / 提示）。消息正文仍是普通文本围栏；Client 半注册 `conversation.chat.markdown.fence`，Host 半提供快照存储、`sudoku_board` 工具与系统提示。

**界面设计（保持简约）**
- 静息态：`标题/副标题` → `元信息行`（`编号` + 可选 `已改` / `@tag` + `记录` `分析` `提示`；**状态摘要那行字已取消**，`summary` 仍保留在快照/Host/工具返回里）→ `盘面`；**没有常驻工具栏、弹窗、图例、notes**。
- 工具栏只在 **focus / hover（或编辑态激活）** 时出现（桌面移入或 Tab 聚焦；手机点盘面/格子）；普通空格单选失焦即收起、选中一起消失，**多选/高亮激活时失焦或点外部仍保持（工具条 sticky，见「高亮/多选抗失焦」）**。工具栏显示在**盘面下方**（不遮挡、不跳盘面），顺序：**上排是选项键（数字 1–9 / 候选 1–9 / 高亮 1–9·XY / 颜色九色 / 候选色九色 + 双值 + 双色 / 链 强链·弱链·自动 / 上下左右边界），下排是功能页签**（`填数/候选/颜色/高亮/链/候选色`，经典盘为 `填数/候选/着色/高亮/链/候选色`；混沌还含 `边界`）+ 选中格信息 + `多选` + `恢复原盘`。**默认工具是「候选」**，点空格后直接按上排 1–9 开关候选；候选模式下对已有数字的格点 `清空` 或按 `Backspace/Delete/0` 可直接删除该填数，点候选数字则把填数转成该候选；未选格时按键可见但点击无副作用。快捷键 `Q/W/E/(R)/H/L/K` 切工具。
- 单格选择：点格即选中（蓝框）；填数 1–9 / 清除；候选 1–9 开关 / 清空；颜色**始终九色** `blue/magenta/green/orange/yellow/red/purple/grey/lime` + `无色`（复用卡片 palette/fills 标签，自定义色作为第 10 个附加；不含白色）；边界选格后按 `上/右/下/左` 切换与邻格的边。填数清该格候选，并**自动清理同行/同列/同宫（混沌为行/列/同色区）中该数字的候选**；`new` 格编辑后转普通数字。
- **最新盘面自动置顶 + 收起/展开 + 拖动 + 缩放 + 浮层内直接编辑**：只有聊天 DOM 里最新一张 `[data-sb-card][data-sb-pin-eligible="true"]`，当盘面被聊天区顶端遮住 ≥80% 时（已置顶则回落到 60% 以下才取消；60–80% 滞回不闪），以 `ReactDOM.createPortal(..., document.body)` + `position: fixed` + `z-index:2147483000` 挂到顶层（高于手机端 DSH whale 侧栏按钮 2147482999 / topbar / Modal 1000 / Toast 1100）；原位盘面隐藏占位、工具条隐藏。**右上角「数独 · MaEw」侧栏打开并可见时，聊天浮层默认关闭**（`localStorage['sudoku-board:sidebar-active']` 心跳 TTL 3.5s + `sudoku-board:sidebar-open-changed` 广播；侧栏关闭/隐藏后恢复置顶）；侧栏自己永不置顶。浮层右上角收起按钮/收起后的悬浮按钮**与手机端 DSH 侧边栏开关（`dsh-remote-web-ui` 的 whale 按钮）同款**：34×34、10px 圆角、平台底色、1px border-l2、`0 1px 6px rgba(0,0,0,.25)` 阴影、active 透明度 .72、20px 实心 `currentColor` 3×3 数独块图标（`icon.svg` 同步换成同主题 DSH 蓝渐变数独块 36×36）；**浮层顶部有 32px 标题条 `[data-sb-pin-head]`（左侧 `编号 …`），按钮放在浮层 wrapper 的精确 `top:0;right:0`（在标题条右上角），棋盘从按钮下方开始、不再被按钮挡住；收起/展开是同一位置的同一枚按钮（位置逐像素相同，不跳）**；两按钮共用同一 class，测试逐项断言尺寸/圆角/背景/边框/阴影/颜色/图标一致。**收起按钮本身也能拖浮层**（拖动后 320ms 内 click 被抑制不误触收起）；**按钮和展开盘面都可按住自由拖动**到整个界面任意处（含 topbar 上方；与 whale 一致 3px 阈值、按钮夹在 4..vw-38/4..vh-38、Pointer Events、`touch-action:none`、`pointercancel` 不吞点击、松手 320ms 防误触）；两者共享右上角锚点并写入 `localStorage`（`sudoku-board:float-anchor:v1`）。**放大缩小**：底部 `− 100% +` 按钮（×/÷1.15）、滚轮/触控板 Ctrl 滚轮（×/÷1.12）、触摸双指捏合；以右上角按钮为锚点，倍率存 `sudoku-board:pin-zoom:v1`；手机默认紧凑（≤420px、高约可视区 46%），**电脑端（窗口宽 ≥1024）默认更大**（`max(原盘宽, 520)` 至 640px，并留出工具条高度）。**展开的浮层盘面可直接编辑，不再跳回原卡**：点格子 → 浮层内下方弹出同一工具条（选项在功能页签上方、默认候选、9 色+无色、边界、恢复原盘），改动更新同一 editor / 卡片 tag / 已改并写草稿；浮层底部直接放 `记录 / 分析 / 提示` 三个按钮（**无二级菜单**），可直接存快照并插入 tag（反馈显示在浮层内，不挤动滚动位置、不 `scrollIntoView`）。**电脑端键盘**：工具条活动时 `Q/W/E/R` 分别切到 `填数/候选/颜色/边界`（等同点击页签，页签 title/`aria-keyshortcuts` 标注；侧栏常驻工具条未选格也可切）；选格后 `1–9` = 点击当前工具对应数字（填数/候选），`Backspace/Delete/0` = 当前可用的清除按钮；颜色/边界模式数字不生效；输入框/可编辑区/带修饰键/长按重复不拦截。点浮层外收工具条但保留多选/高亮状态（普通单选仍清选中；下次点浮层格重开工具条继续多选）；拖动与点格靠 3px 阈值区分。滚回原卡自动取消置顶/收起/浮层编辑态，再滑过按保存的锚点重新展开置顶；旧卡片被滚过不置顶。
- 每次编辑实时重算 8 位 tag（`@MaEw#c4447320`），并出现 `已改`（状态摘要行不显示；快照 `summary` 仍更新）；`恢复原盘` 需点两次（`再点一次恢复`）防误触。编辑草稿按 `(sessionId, 原卡 tag)` 存 `localStorage`，刷新后同一张卡可恢复；不改原消息围栏。置顶浮层里的编辑与卡片共用同一份状态（点格 → 浮层内工具条；浮层底部 记录/分析/提示 直接存快照/插入 tag，不跳回原卡）。
- 三个 tag 按钮一次点击 = **先 POST 快照成功，再插入 tag**：`@<id>#<stateId>:record|analyze|hint`（chip label `MaEw#<stateId> · 记录/分析/提示`）。快照失败不插 tag 并提示；引用通道不可用则纯文本兜底；插入失败但快照已保存会提示可重试。新增/编辑标签不再有“整行一个大按钮”。

**Host 快照与 agent**
- `POST /sudoku-board/snapshot` 同源校验、校验 `purpose/stateId/ref/puzzle` 后写 `~/.dsh/state/sudoku-board/snapshots/<stateId>.json`、`latest.json`、`history.jsonl`；`GET /sudoku-board/health` 返回计数（含 `currentCardSource`/`sidebar`）。快照含 `values/valuesText/candidates/colors/colorGroups/fills/borders/frames/clues/summary/edited/originalTag/...`，是**改后**盘面的权威数据（不是原围栏、不是右侧栏实时状态）。
- 工具 `sudoku_board`：`latest`（默认）/`snapshot {id}`（接受 stateId 或整段 tag）/`sidebar`（别名 `live`；右侧栏实时状态）/`history {limit}`/`status`；文件 fallback 同路径。系统提示 `sudoku-board:guide`（order 2440）规定：带卡片 tag 时快照为准；无 tag 问当前盘面/卡住时先 `sidebar`；`:record` 只归档/确认；`:analyze` 查行列区重复、和值/二层和值冲突、失效候选、非规范边界、跨区颜色并逐步核对用户推导（不泄露答案）；`:hint` 按当前快照推下一步（不念存储解）。
- **右侧栏「数独 · MaEw」改为同款交互编辑器**：`sudoku-board/client.js` 注册右侧栏 tab（`sidebarRightTabs` + `sidebar.right.pane.tab`，tab id/kind 仍为 `sudoku-live` 以保留原标签位置），渲染 `SidebarBoard` → `GET /sudoku-board/current-card`（`current-card.json` → 最新快照转卡片 → `seed/current-board.json`；当前 seed 为 `@MaEw#262cd200`）→ 同一个 `BoardCard`（`pinEnabled:false`、`liveSync:true`、`draftScope:'sidebar'`、`sidebarMode:true`；默认候选、选项在上、9 色、三类 tag）。**侧栏面板铺满右边栏（去掉 600px 上限）并自适应**：棋盘 SVG 用 `preserveAspectRatio="xMidYMid meet"` 填充「宽度或剩余高度」中先到极限的一边（760px 宽侧栏竖向铺满、420/360 窄侧栏横向铺满），另一个方向自动缩小，不出现横向/纵向溢出或滚动。**顶栏隐藏 `@MaEw#<stateId>` 指纹**（只显示 `编号 MaEw`、`已改`、`记录/分析/提示`；tag 仅保留在快照/插入 payload；单行无空行；tag 反馈显示在工具条固定 note 行，空时显示快捷键提示；桌面/宽侧栏按钮 32px 高，窄侧栏 24px；UI 排版审计 `blankBlocks` 断言顶栏/note 行无空块）。**工具条在侧栏常驻**（不需要 focus/hover），固定 4 行（选项/提示行、页签行、选中信息+恢复行、说明行）且行高固定，**切换工具/有无选格不会改变工具条高度，也不会改变棋盘大小**；侧栏较宽/桌面端按钮更大（760px：选项/色块 36px 高、页签 32px、恢复 32px；420/360px：28/26/26）；`window.innerWidth>=1024` 也按大号渲染；**手机模式选项改大并换行**：数字/候选 40px 高、5 列×2 行（1–5 / 6–9+清除），颜色 5/6 列×2 行，边界 2×2，选项区固定 86px，切工具/选格仍不改工具条高度与棋盘尺寸；侧栏 `Q/W/E/R` 直接切工具且不影响棋盘尺寸。**侧栏可见时写 `sudoku-board:sidebar-active` 心跳（TTL 3.5s）并广播事件，聊天卡片据此默认关闭悬浮窗**；侧栏隐藏/关闭时清标记并广播，聊天恢复置顶；侧栏自身不置顶、不参与聊天「最新卡」判定（`data-sb-pin-eligible="false"`）。编辑防抖 180ms + 4s 心跳 POST `/sudoku-board/sidebar`（写 `sidebar.json` / `sidebar-<sessionId>.json`；`purpose:'live'`）；右侧栏 tag 按钮同样保存快照并插入 composer；侧栏草稿与聊天卡片草稿分开。`POST /sudoku-board/current-card` 可更新侧栏基准卡。**旧 `sudoku-live` 镜像插件已停用（`include:sudoku-live: false`），`sudoku_live` 工具与 `sudoku-live:guide` 不再加载。**

**其它（保留）**
- 图例/注释精简：卡片默认不带 `legend`/`notes`，靠标题/副标题、蓝字+蓝框、色块与粗边界 explain itself；字段仍可选。`examples/hint-H.json` 无图例/notes。
- 用户盘面记录（2026-12-19 更新）：从用户新粘贴的 `SCv7_32_...` 解码并更新：`12` 格已填（H 区 9 格填满 `1–9`，另 `r1c3=3`）、`22` 格候选、`24` 条边界（22 红 + 2 蓝：`r1c2|r1c3`、`r1c3|r2c3`，均为规范区域边界）、色块 40 格（G/H 完整）。H 区相关和值 `top c3=3、bottom c1=10、c2=9、c3=26、left r7=1、r8=13、r9=14` 全部验算通过；候选 `r1c1` 含 `3/4/6`、`r1c2` 含 `3` 是未自动清理的失效旧候选（与已填 `r1c3=3`、`r8c1=6`、`r9c1=4` 冲突）。最新记录：`.browser/user-state.json`（原始 marks，保留失效候选）、`.browser/current-board.json`（校验摘要 + 清理后候选）、`.browser/current-board-card.json`（当前盘面卡片，无图例/notes，tag `@MaEw#884f3abf`）、`.browser/user-state-scv7.txt`（原始串）、`.browser/user-state.before-scv7-update.json`（更新前备份）。
- 修复盘面边框错乱（2026-12-19）：`renderBoardSvg` 曾把同排相邻格画成横线、同列相邻格画成竖线；现同排→竖线、同列→横线，`test/run.mjs` 逐条断言端点、`ui-check` 独立复算；H 卡 22 条边界与原始 line segments/参考图一致。
- 盘面文本 lint：`dsh/plugins/sudoku-board/lint.mjs`（+ `reference/MaEw.json`，不含解答）。读 JSON/Markdown 围栏，先跑真实 `parseSpec`，再查未知字段、MaEw 40 主和值/二层和值/hot、行列区重复、候选与已填冲突、边界是否规范、色块是否跨区、框矩形/同区、已确定和值验算；打印 `id/state/tag`。`node dsh/plugins/sudoku-board/lint.mjs examples/hint-H.json`，`--json` 机读；单测 `test/lint.test.mjs`。
- UI 检测器：`dsh/plugins/sudoku-board/ui-check/run.mjs`。真实 React 19 + `react-dom` portal + esbuild + headless Chrome，760/420 宽度渲染 `BoardFence`（示例 + 合成 fixture），核对布局不溢出、fills、20 网格线+外框、边界方向/端点（独立几何）、frames、数字/候选/提示文本与样式、**元信息行（编号/状态摘要已取消/tag/三按钮/无工具栏静息态）**、**三类 tag 点击（reference 插入 + 快照 POST + 反馈 + 兜底/失败）**、**编辑交互（点格聚焦→工具栏在盘面下→选项在页签上→默认候选→Q/W/E/R 切工具（输入框内不切）→键盘/点击数字→填数/颜色九色/边界→记录带编辑的快照→两步恢复并清草稿）**、**置顶交互（620px 滚动 transcript + 56px 假 topbar/whale 层 z2147482999：body portal z2147483000、默认压顶栏、whale 同款 34×34/10px/阴影/实心数独块按钮；右上角按钮收起/展开同一位置不跳；拖悬浮按钮到 (64,8) 覆盖顶栏、从该处展开、拖动盘面 (+120,+140) 与拖动按钮 (-60,+40) 均移动且 post-drag click 抑制；缩放按钮 115%/100% 与滚轮 112%/100%、右上角按钮不动；浮层内点 r5c1 → 工具条/默认候选/选项在页签上 → candidate:4 → 已改/tag 更新 → 直点 记录保存快照+插入 tag+浮层反馈，全程不滚动不跳转；滚回后卡片保留编辑/已改/tag、再滚过按拖动位置重新置顶且编辑保留、再滚回取消置顶；侧栏激活标记存在时浮层关闭、清标记恢复）**、**桌面置顶（Emulation 1400×900：默认盘宽 520–640 且不出视口、按钮拖动/抑制、收起展开同位置、缩放、浮层内键盘 4=candidate:4、记录不跳转）**、**右侧栏交互（760/420/360 宽：面板铺满侧栏、棋盘按宽度/剩余高度自适应且不溢出；topbar 隐藏 @tag 且单行无空行、按钮大号 32px/紧凑 24px、反馈在固定 note 行（顶栏/棋盘不因选格或记录跳动；`blankBlocks` 空块审计）；工具条常驻；选格前后与 digit/color/border/candidate 切换时工具条高度/棋盘尺寸不变；760 大按钮 vs 420/360 紧凑按钮；实时同步 `sidebar`、候选/9 色/记录 tag、点击外部工具条仍在、侧栏激活标记、不置顶、错误重试）**、页面异常；静息截图 6 张 + 交互截图 `interactive-toolbar-760/420.png` + 置顶/收起截图 `pinned-board-760/420.png`、`pinned-board-mini-760/420.png` + 浮层内编辑截图 `pinned-board-edit-420.png` + 右侧栏截图 `sidebar-board-760/420.png`，均在 `artifacts/ui-card/`。首次自动装依赖到 `~/.cache/sudoku-board-ui`；`CHROME_PATH` 可覆盖。
- 示例：`dsh/plugins/sudoku-board/examples/hint-H.json`（黄区 H 一步提示卡，`@MaEw#acb42510`）；当前盘面卡 `.browser/current-board-card.json` / `dsh/plugins/sudoku-board/seed/current-board.json`（`@MaEw#262cd200`）。字段/设计/快照 schema/右侧栏/限制见 `dsh/plugins/sudoku-board/README.md`。
- 单测：`node dsh/plugins/sudoku-board/test/run.mjs`（解析/编辑器纯函数/snapshot/三类 tag 引用/元信息与工具栏树/边框几何/错误回退）、`test/host.test.mjs`（snapshot 路由/落盘/purposes/history/校验/工具/guide/health）、`test/lint.test.mjs`；`npm test` 一并跑。
- 验证状态：`npm test` 全过；lint H 卡与最新卡 0 error/0 warning；`ui-check` **6 runs × 10 checks = 60 全 PASS** + **3/3 置顶检查（760/420 + 1400×900 桌面）** + **3/3 右侧栏检查（760/420/360）** + `--self-test` 18/18 + 2 张交互截图 + 2 张置顶截图 + 2 张收起态截图 + 1 张浮层编辑截图 + 2 张右侧栏截图；`plugin_manager set_plugin`：`include:sudoku-board` 重新加载 `applied`、`include:sudoku-live` 停用 `applied`；系统提示已更新。真实 DSH 页面里的 focus/点击/输入框 chip 外观、发送后模型文本、真实右侧栏 slot 尺寸/真实 `fetch`、真实 `.scroll` 上的置顶效果仍待刷新页面后确认（本环境不能控制用户页面做真实点击；组件/侧栏/置顶/快照/插入/实时同步已由真实浏览器 harness + fake services 覆盖，Host 路由/落盘/sidebar 工具/当前卡由 fake req/res 单测覆盖）。
- 已安装本地链接；若聊天里还是旧卡片（整行大按钮/无编辑），**刷新当前 DSH 页面**加载新 Client 即可。

### 2.6 右侧栏「数独 · MaEw」改为同款交互编辑器（原 `sudoku-live` 镜像已停用）

- **现状（2026-12-19 晚）**：按用户要求「右边栏里数独插件改成这个版本，不要源码网站版本」——右侧栏 tab 由 `sudoku-board` 插件接管，内容为与聊天卡片相同的可编辑 `BoardCard`（见 2.5 节右侧栏说明）：默认候选、选项在上、9 色、置顶仅聊天最新卡、三类 tag、实时同步 `sudoku_board({"action":"sidebar"})`。基准盘面 `POST/GET /sudoku-board/current-card`，seed/current 为 `@MaEw#262cd200`；`sidebar.json` / `sidebar-<sessionId>.json` 保存实时 marks。
- **停用旧插件**：`include:sudoku-live` 已 `enabled:false`；不再注册 iframe tab、`/sudoku-live/*` 镜像路由、`/sudoku-live/state` 桥接、`open-tab` SSE、`sudoku_live` 工具或 `sudoku-live:guide`。`dsh/plugins/sudoku-live/` 的镜像源码（`public/sudoku-coach/`、`client.js`、`index.js`、`bridge.js`）与 `~/.dsh/state/sudoku-live/` 历史仅留档，不再加载/写入；`scripts/mirror_sudoku.py`、`scripts/mirror_server.mjs` 等生成/探针脚本也仅历史保留。
- **限制/回退**：重新启用旧插件需同时停用 `sudoku-board` 的右侧栏注册（同一 tab id/kind `sudoku-live` 会冲突），并将旧插件 `client.js` 重新启用；当前不需要。原镜像的离线适配/简化样式说明保留在 `dsh/plugins/sudoku-live/README.md` 顶部。

---

## 3. 文件地图

```
README.md                                本文件（总览）
artifacts/
  MaEw-final.png                         完整演示截图（解+区域色+55 边界）
  MaEw-accepted-steps.png                accepted step-001..008 ui_ops 落页面截图
  MaEw-state.json                        演示后页面状态（R --json）
  MaEw-accepted-steps-state.json         accepted steps 落页面后 R --json（与 solver state v9 核对）
  MaEw-solver-state-v9.json              solver/state.json v9 副本
  hint-H.png                             基于用户 SCv7 存档的「黄区 H 一步提示」标注图（scripts/render_hint.py 生成）
scripts/render_hint.py                   生成 hint-H.png 的 HTML/SVG 渲染脚本（开发期）
dsh/plugins/sudoku-board/                DSH Web 插件：可编辑盘面卡片 + 右侧栏同款编辑器（编辑器/置顶/9 色/三类 tag 快照 + Host 存储/current-card/sidebar 实时同步/工具/guide + lint + UI 检测器 + 测试 + seed）
dsh/plugins/sudoku-board/lint.mjs        盘面文本 lint（JSON/Markdown 围栏 → 结构+MaEw 规则校验）
dsh/plugins/sudoku-board/reference/      MaEw 规范和值/区域参考（不含解答）
dsh/plugins/sudoku-board/ui-check/       卡片 UI 检测器（真实 React + headless Chrome，静息/点击/编辑交互断言 + 截图）
dsh/plugins/sudoku-live/                 【已停用留档】原右侧栏离线 sudoku.coach 做题页 + 盘面同步 + sudoku_live 工具（被 sudoku-board 右侧栏取代）
scripts/mirror_sudoku.py                 生成 sudoku-live 离线镜像（历史；停用）
scripts/mirror_server.mjs                镜像/桥接的本地测试服务器（历史；停用）
examples/
  MaEw.commands / MaEw.sh                完整演示命令
  MaEw-accepted-steps.commands / .sh     按 accepted step-001..008 重放 ui_ops
.agents/skills/sudoku-coach/
  SKILL.md                               可加载 skill（命令速查/坑/与 solver 对接）
  scripts/sudoku.mjs                     I/R/X/F/C/K/B 驱动
  references/
    interaction.md                       实现/状态/坐标/坑
    static-analysis.md                   ux-analyst 源码级静态逆向（655 行）
    MaEw-rules.md                        规则/提示表/区域/解/唯一性
solver/
  PROTOCOL.md                            三角色 + state + step + audit + ui_ops 协议
  state.json                             规则机状态（v9 / accepted [1..8]：values、14 borders、29 same pairs、regions.orange、8 格 candidates/eliminated）
  rule_engine.py                         规则机 CLI
  steps/step-001..008.json               8 个单步推演（claims + reasoning + ui_ops）
  audits/step-001..008.json              逐步独立审计（均 verdict=accept）；另有独立模型/探针/反例脚本（audit_full.py、no_connectivity_*.json、rule_engine_probe_results.json 等）
  reports/rule-engine.md                 规则机报告（规则/40 提示/FullModel/entailment/UI 规范/R-2..R-5 修复）
  reports/deduction.md                   推演报告（8 步结论、证明、未写入的后续方向）
  reports/audit.md                       独立审计总报告（含 §10/§11 封版更新、修复复核、最终 state 摘要）
analysis/
  solve_regions.py                       已知解固定时区域唯一性（Z3）
  logic/                                 全题唯一性/独立验证脚本
  ux/interaction-map.md                  交互静态分析原稿
.browser/                                做题时抓的页面数据（puzzle.json、puzzle-def.json、js、zh-cn.json、shots）
scripts/browser.mjs                      开发期 CDP 小工具（截图/求值/拖拽）；skill 运行时不需要
```

---

## 4. 复现与验证

```bash
# 1) 交互（会在 9333 启动/接管 headless Chromium；Node >= 22）
node .agents/skills/sudoku-coach/scripts/sudoku.mjs I
bash examples/MaEw.sh
# 期望：ok fill 81 / ok color 81 cells / ok border 55 edges / D 9行解 / C:- / K: 81 cells (9色各9) / B: 55

# 2) 逻辑规则机
python3 solver/rule_engine.py validate-state
python3 solver/rule_engine.py check solver/steps/step-001.json
python3 solver/rule_engine.py check solver/steps/step-002.json
python3 solver/rule_engine.py check solver/steps/step-001.json --deep   # 完整 Z3，~16s
python3 solver/rule_engine.py check solver/steps/step-001.json --oracle # 仅 sanity，不改 status

# 3) 已知解固定时的区域唯一性
python3 analysis/solve_regions.py
```

验证记录：
- 交互：完整管线在 fresh headless profile（自动启动 Chromium）与已运行 profile 上均通过；`R --json` 核对 81 数字/81 颜色/55 边；重复 `F`/`K`/`B map` 幂等；显式 `B` 幂等；`C` exact-set/清空；`X` 清盘；单字母 alias；`K` 9 色名/`A..I` 别名；`F r7c1=1` + `B r7c1|r7c2` 单步与 8 步 ui_ops 链均已落页面验证。
- **两线一致性核对（实测）**：在空盘上按 step-001..008 顺序执行 `ui_ops` 后，`R --json` 读回与 `solver/state.json` v9 逐项相等：3 个出数（r7c1=1、r1c3=3、r7c7=5）、8 格候选、14 条边界（角点 key 一一对应）、9 个同区组（同区 29 对传递闭包恰好等于 9 个颜色类，blue 8/orange 9/magenta 5/red 4/yellow 4/green 2/grey 2/lime 2/purple 2=38 格，无多无色）；产物 `artifacts/MaEw-accepted-steps-state.json`、`artifacts/MaEw-solver-state-v9.json`。
- 逻辑：`solver/state.json` v9 / accepted=[1..8]，`solver/audits/step-001..008.json` 全部 `verdict=accept`、`advances=true`、`issues=[]`；每一步都有不依赖答案的局部证明（step-005 显式声明连通性）；rule-engine 判定（局部 / Z3 fallback / `--deep`）与 auditor 独立编码一致。
- rule-engine 终态复跑：`validate-state --deep` ok（deep sat 约 11–16s）；step-001..008 在各自 `based_on` 快照 v1..v8 上全部 `ok=true / entailed=true / applicable=true / ui_ops ok / violations=[]`；claim 合计 44 条 = 36 logical entailed（local-clue 3 + local-region 11 + Z3 22）+ 8 `candidate_mark` consistent；0 contradiction/unproven。
- 规则机自身审计：默认模式不读答案、oracle 隔离；发现并修复 R-2（同调色板别名给不同同区组 → error）、R-3（apply 前强制完整模型 base 一致性检查）、R-4/R-5（`applicable = ok && entailed && based_on.ok && advances`）、D-1/D-2 文档数值示例（auditor 复核通过）。
- 审计要点复核：40 提示坐标与语义（数据排他验证）、第二提示「累计到第二道边界」唯一解释、网站只校验拉丁方阵、连通性反例（12 划分反例 + 整题另一解 22 格不同）、固定解区域唯一/固定划分数字唯一、初始状态层整题唯一（auditor `audit_full.py` 独立全模型）。

---

## 5. 限制与未决

- **连通性约定**：题面文字只说 “nine irregular 9 celled regions”，未逐字写 connected；4-连通是标准混沌/锯齿数独约定，且是整题唯一与后续 step-005 的必要前提。去掉连通：至少 5 个区域划分；整题还有另一组成立解（22 格数字不同，5 区非连通）。`solver/reports/audit.md` 已披露。
- **candidate_mark / `C` 的语义**：step-008 的 8 格 `C` 候选是“配对并集”的工作候选（UI-only，consistent 不等于 entailed），不是“这些数都必然可行”；逻辑删除由 8 条 `candidate_elim`（32 格-数字，Z3 entailed）承担。演示/引用时不要读成逻辑必然。
- **step-005 的连通性使用**：仅用「第 9 格必须 4-邻接 G0」；其余步骤不依赖连通性。
- **审计局限**：依赖 Z3 5.3.1 正确性；为降低单编码风险，唯一性/蕴含由多套独立编码（auditor 的、lead 的、rule-engine 的）交叉；step-005 的缩减前提 Z3 查询部分分支 timeout，由手证 + 已发表模型/rule-engine state-v5 Z3 支撑，audit.md 已注明。
- **未写的后续推演**：A 完整 9 格 + `r1c4=8`/`r1c5=7` 等、其他区域形状、完整数字解——deduction 报告仅列为探针 entailed 的后续方向，未写入/未审计，不要当已接受结论。
- **展示限制**：step-002 的 5 个未着色同区组（D1/D2/I2a/I2b/I2c）是 9 色调色板限制，非逻辑否定；要全 14 组 claims 需放宽 rule-engine coverage 或分步着色。
- 颜色仅支持 9 个有效区域色（+白）；不能给 >9 个互不同区组同时唯一着色。
- 边界线是 quickDraw 装饰线（默认蓝色），不是真实 thickBorder；站点本身不校验；颜色/边界都只是解题者自用标注。
- 网站版本/语言变化可能使 `#jX...` id 或菜单文案失效；脚本按当前 zh-cn 版本实现，变更时按 `references/static-analysis.md` 更新选择器。

## 重构（2026-12-19）
- `dsh/plugins/sudoku-board/client.js` 3343 → 2335 行（−1008）：重写工具条/顶栏/置顶浮层/侧栏/BoardCard，抽出公共按钮/样式/行工厂，去掉补丁堆叠；盘面 SVG 用 `useMemo` 缓存、键盘监听只挂一次；全部 `npm test` 与 `ui-check`（60/60、3/3 pin、3/3 sidebar）保持通过。

## 黑夜模式（2026-12-20）
- 棋盘/卡片/工具条/右侧栏/置顶浮层跟随 DSH 深浅色主题（`body[data-ds-dark-theme]`）；重新挑选 9 色浅/深配色提升对比与可辨性；`ui-check` 新增 `dark-mode-760.png` 暗色检测，`npm test` 增加配色对比/深色 SVG 单测。

---

## 当前盘面逻辑链与候选恢复（2026-12-20）

> 历史记录（00:44 时点）：下述 20 格/42 候选盘面后来被 09:22 记录的 12 格基线 `@MaEw#7678caad:record` 取代；当前盘面与「回溯」功能见文末最新一节。

**当前盘面**（右侧栏 / `~/.dsh/state/sudoku-board/current-card.json` + `sidebar.json`）：**20/81 填数、33 条边界、6 组颜色 44 格（蓝 A 9、品红 C 7、绿 D 6、橙 G 9、黄 H 9、红 E 4）、42 格候选（87 个候选数字，恢复你原候选格范围）**；`stateId = 051f8d79`（tag `@MaEw#051f8d79`）。此前把候选清到 17 格与做题思路不一致，已恢复为 42 个当前空格（19 个原未记候选的空格保持空白）；数值/颜色/边界未改。旧状态备份在 `logic-chain/MaEw-current/backup/`；快照 `884f3abf`、`6fe0888e`、`377b9b8d`、`41a03df8`、`bb1f99ec`、`bfe04edf`、`240e6f7c`、`1ca7d3e4`、`b45b9356`、`24062196`、`f47abeac` 等仍在 Host 快照目录。

**新增逻辑链文档 + 动画盘面**（`logic-chain/MaEw-current/`）：
- `index.html`：自包含 SVG 动画盘面（打开即用；`?step=0..8&cand=active|all|off`；播放/上一步/下一步/键盘 ← → 空格；步骤时间线；本步候选变化；提示高亮；第二提示 ② 标记）。起点是已接受前 8 步骨架（3 个确定数 + 9 同区组 + 24 边界 + 6 色组），逐步动画到当前盘面：
  1. **H 区**：左 r6 第二提示 17 得 r6c3=7；H 区 5 条和值式 + g+h=11 + 行/列/区不重复，3 分支穷举（(2,9)/(9,2) 无解，(3,8) 唯一）→ H 九格全定（+9）。
  2. **A1**：反证 r2c5∈A（A 满 9 格），补蓝 r2c4/r2c5、7 条 A 边界；上 c4=8、c5=7 → r1c4=8、r1c5=7（+2）。
  3. **A2**：A 区方程 r2c1+r2c2=17、q=6；反证排除 9/8 方向 → r2c1=8,r2c2=9,r2c3=1（+3）；同步推出 r1c1=5,r1c2=6,r3c1=7,r3c2=4（强制未填）。
  4. **C**：C2 并入 C（品红 7 格）+ B/C 边界（按当前标注）；左/右 r2 + 行 2 和 ⇒ r2c6=5；r2c7–c9={4,6,7}。
  5. **D**：列 1 剩余 {2,3,9} + 下 c1 第二提示 25 → r6c1=2,r6c2=8（+2）；r4c1/r5c1={3,9}。
  6. **E/G 配对**：行 6 右 14 → 红组 r6c8/c9=[5,9]；行 7 右 11 + 16 与同区去重 → r7c8/c9=[4,7]；G 区 A={r5c7,r6c7}=5→{1,4}、B=15、C=11、D=9，两组配置给出 r8c7–9 / r9c7–9 候选 [7,9]/[3,9]/[3,7]/[6,8]/[2,8]/[2,6]。
  7. **I 区**：行 7/8/9 的 c4–c6 集合 {2,6,9}/{1,4,8}/{3,5,7}；下 c5=11 ⇒ r7c5=2,r8c5=4,r9c5=5；下 c4=17 + 列 4 已有 r1c4=8 排除 (6,8,3) ⇒ r7c4=9,r8c4=1,r9c4=7；下 c6=17 ⇒ r7c6=6,**r8c6=8**,r9c6=3（当前盘面填 r8c6=8，+1；其余 8 格为强制未填）。
  8. **核对**：20 填数、33 边界、44 格颜色、42 候选格；强制未填 13 个（A 4 + r2c6 + I 8）以单候选显示，未替用户落子；候选更新：r2c7–c9 [4,6,7]、r2c6 [5]、r4c2 [7]、r3c6 [1,2,4,6,9]、r1c6 [1,2,4,9] 等。
- `logic.json`：9 步完整状态/候选（我的 42 格 + 全部空格）/提示/推理/强制值；`logic.md`：完整文字版推导、前提与限制；`build.mjs` + `template.html`：生成并断言最终状态 = 当前盘面；`verify.py`：Z3 独立核验固定区域划分 + 规则/提示 + 前序结论 ⇒ 30/30 claims entailed（本链推出的 17 个当前填数：H9+A1 2+A2 3+D2+I1；13 个强制未填：A 区 4 + r2c6 1 + I 区 8；起点 3 数 r7c1/r1c3/r7c7 来自已接受 001–003，不重复计）。
- 前提/边界：区域划分 A–I、C2 并入 C、H 格集、I 区 3×3、部分 D/F 候选范围来自当前盘面标注或既有唯一性/已接受步骤；本链不重证区域划分本身；不读 API 答案、不展开完整解。旧候选 17 格版备份 `backup/current-card.before.json` / `backup/sidebar.before.json`。
- 运行：`cd logic-chain/MaEw-current && node build.mjs && python3 verify.py`；打开 `index.html`。

---

## 回溯功能 + 回到 12 格基线（2026-12-20 09:xx）

- **即时操作**：用户消息 `@MaEw#7678caad:record 能回到这个盘面吗？` → 校验 `7678caad` 无错误后，已把当前盘面恢复到该快照：**12/81 填数、候选 28 格（73 个候选数字）、24 条边界、6 组颜色 40 格（蓝 A 7、品红 C 5、绿 D 6、橙 G 9、黄 H 9、红 E 4）**；`stateId = 7678caad`，`current-card.json` + `sidebar.json`/`sidebar-<sessionId>.json` 均为该快照的 live state（`originalTag @MaEw#7678caad`、`edited:false`），副标题保留 `H 已满；红组 {5,9}/{4,7}；row1 已去 8，并删 r1c1 的 2、r1c2 的 9`。旧 20 格/17 候选侧栏状态仍会给旧页面心跳，**刷新页面后**右侧栏就载入 12 格基线；此前 42 候选逻辑链盘面数据仍在 `logic-chain/MaEw-current/`（`backup/` 有 20/17 旧状态备份）。`7678caad` 与历史 `bfe04edf` 同盘面（12 格/24 边界/40 色格），只是 `r1c1=[5,7,9]`、`r1c2=[2,4,6]` 的候选版本（来自 262 盘面，非错误）。
- **新增“回溯”功能（Host + guide + 测试）**：
  - 触发：以后用户说「回到之前没错误的盘面 / 回溯 / 回到上一个正确的盘面 / 退回到没出错的时候」→ 直接调用 `sudoku_board({"action":"backtrack"})`（别名 `rollback` / `restore`）；若消息带明确 tag 并问“能回到这个盘面吗”则 `id:<tag>`；`"dryRun":"true"` 只预览。规则已写进插件 `sudoku-board:guide`（系统提示）与 `.agents/skills/sudoku-coach/SKILL.md`；重载插件后生效。
  - 选择：Host 扫 `history.jsonl`（每次 `记录/分析/提示` tag 点击的记录）与 `snapshots/`，按时间新→旧，逐快照校验，选**最近一个没错误**的 `record|analyze|hint` 快照；更近的坏 tag 全部跳过并在 `skipped` 里给出错误原因。
  - 校验（不读答案；`reference/MaEw.json` 只给区域+提示）：行/列/区重复数字；颜色组跨区/超 9 格/组内重复；非规范边界/同色内边界；候选失效（同行列区/同色组已填数、已填格候选、非法/重复）；提示和值（满段不符；未满段的可用数字上下界矛盾）。固定参考区域 + 规则/提示，不含解。
  - 恢复：写 `current-card.json` + 右侧栏 live state（`sidebar.json`、`sidebar-<sessionId>.json`）+ `backtrack.json`（最近回溯记录）；不改 `history.jsonl`/`latest.json`/原快照，不新增 tag。`status` 增加 `lastBacktrack`。HTTP：`POST /sudoku-board/backtrack`（same-origin）。
  - 工具返回：`restored{stateId,ref,tag,purpose,summary,filled,candidateCells,border...}`、`skipped[]{ref,stateId,purpose,errors}`、`scanned`、`previous`、`note`；显式坏 tag / 无好快照时 `ok:false` 且不写盘。
  - 测试：新增 `dsh/plugins/sudoku-board/test/backtrack.test.mjs` + `test/fixtures/base-12.json`；验证真实 fixture card↔stateId 往返、dryRun、5 类坏快照全部跳过、新好快照胜出、显式旧好/坏 tag、无好快照不写盘、HTTP 路由、guide 文案。`npm test` 全过（client + host + backtrack + lint）。
  - 历史快照校验结果：无错误 `7678caad、bfe04edf、262cd200、377b9b8d、6fe0888e、884f3abf`；有错误 `f47abeac、24062196、b45b9356、1ca7d3e4、240e6f7c、bb1f99ec、41a03df8`（如 `r2c3=2` 与 `r8c3=2` 同列重复、绿色组 B+D 跨区 12 格/重复 8、失效候选、非规范边界、提示矛盾）。因此自动回溯现在会选 `7678caad`；若之后再记录/分析到有错盘面，会先跳过它再选前一个无错 tag。

---

## Mefr《A Sudoku You'll Never Solve》与插件经典数独适配（2026-12-20 晚）

### 题目理解（`https://sudoku.coach/zh-cn/s/Mefr`）

- **元数据**：`Mefr`，`A Sudoku You'll Never Solve`，作者 **Jeroen De Meyer**，发布者 Curexya，2026-12-20 10:42:28 UTC 发布，difficulty **10**（站内最高档），`custom_constraints:false`。
- **就是标准 9×9 Sudoku**：行、列、**3×3 宫**（`jX4u` 的标准宫编号 1–9 按 3×3 块铺满；`jX2c` 约束为空；`sudoku` 是普通 81 位给定串，不是 SCv7 编码）；**23 个给定**，无外围和值、无 `cosmeticText`、无额外规则（不是 MaEw 的混沌构造）。
- **唯一解**：仅用「23 给定 + 行/列/3×3 宫 1–9 不重复」跑 Z3，`sat` 且与站点 `solution` 完全一致；再屏蔽该解求第二解为 `unsat` → 规则闭合、唯一解，不需要任何隐藏约束。
- **难度特征**（不泄露解/未填数）：仅裸单 + 隐单传播只推出 5 格（28/81）；MRV 回溯需 891 节点 / 890 次试填才出唯一解 → 对人是极端难题，题名/难度 10 属于「看着像普通数独，逻辑推进极难」的类型。给定时分布：行 `[3,2,3,2,3,3,2,2,3]`、列 `[4,1,2,1,3,4,4,2,2]`、宫 `[2,4,2,1,3,4,4,1,2]`；数字 1–9 各 2–3 个。
- 23 给定网格（`.`=空；完整给定/区域存 `dsh/plugins/sudoku-board/reference/Mefr.json`，**不含解**）：

```
5...7.1..
..1..8...
....42.5.
....3...4
1....62..
...9..3.7
..4....6.
67.......
9....58..
```

### 插件适配：`variant:"classic"`（Mefr 是第一个经典盘）

之前插件为 MaEw 混沌构造设计（未知区域靠颜色/边界发现、40 个外围和值、无给定）；经典盘需要相反的几件事，已全部落地：

| 需求 | 实现 |
|---|---|
| 给定锁定 | 卡片/快照新增 `givens`；解析后给定进入 `values`（`isGiven`）、给定格禁止填数/清除/候选，草稿篡改会被还原；选中显示 `r1c1 · 给定 5`，选项/清除禁用；`恢复原盘` 回到只剩给定 |
| 3×3 宫 | `variant:"classic"` 时 SVG 自动画 4 条加粗宫线（`data-sb-box=v3/v6/h3/h6`，2.2px，浅 `#7f93a8`/深 `#6f8299`）；不再是用户可画的区域边界 |
| 无外围提示 | `clues:null` → 紧凑方形 viewBox `0 0 578 578`，无 clue 文本；`BoardCard`/侧栏/浮层/缩放自适应沿用原有机制 |
| 工具条适配 | 初版经典只显示 **填数/候选** 两个页签（无颜色/边界）；`Q/W` 切工具、`E/R` 忽略；无选中时数字选项可点（no-op）、清空禁用；侧栏仍固定 4 行、切工具/选格不改盘面尺寸。后续加入辅助工具后扩为 **填数/候选/着色/高亮/链/候选色** 六页签（`Q/W/E/H/L/K`，`R` 仍忽略；见「数独辅助工具」） |
| 给定/填数区分 | 给定深色加粗 `data-sb-given`；经典用户填数强调色+白描边 `data-sb-user`；预标记 `new` 仍为 `data-sb-new`；`newCells` 不含给定 |
| 状态指纹 | `variant`/`givens` 纳入 `stateId` 哈希（仅非空时写入，旧 MaEw 所有旧 stateId 不变）；快照/live state/current-card 均携带 `variant`/`givens` |
| Host 校验 | `reference/Mefr.json`（只含 3×3 区域、23 给定、题名/作者/来源，无解）；校验给定完整且未改、行列宫重复、候选与同行/列/宫已填冲突、给定上候选；**忽略颜色/边界**（经典里它们只是自由标注）；无 clues 不查和值；`lint.mjs` 同步支持经典 |
| 回溯按题隔离 | 自动回溯按当前题目过滤（刚写的 current-card → 否则最新快照的题目 → 否则 sidebar seed），Mefr 回合不会误恢复 MaEw 旧 tag；显式 `id` 仍可跨题恢复指定 tag |
| 右侧栏/guide/工具 | 右侧栏标题改通用「**数独**」（原「数独 · MaEw」）；`sudoku-board:guide`、工具描述、`sudoku-coach`/`sudoku-board-dev` 技能均加入 classic 规则；`ag` 读取 `@Mefr#<stateId>:record|analyze|hint` |

数据/代码：`reference/Mefr.json`、`seed/Mefr.json`（初始卡：`@Mefr#f66219f4`，23 给定/0 候选/0 边界）、`client.js`、`index.js`、`lint.mjs`、`test/classic.test.mjs`（新增；当时 `npm test` 5 个测试文件，现 8 个）、`ui-check/run.mjs --classic`。

### 验证结果

- `npm test`：client + host + backtrack + classic + **vibe** + techniques + fastthink + lint 全过（当时 7 个；现 8 个，含 `test/fastthink.test.mjs`）。
- MaEw 回归：`node ui-check/run.mjs` → `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`，`dark` 通过。
- 经典 UI（真实 React 19 + Chrome）：`node ui-check/run.mjs --classic` → **`PASS: 49/49 classic checks, 12 screenshots`**：23 给定/4 宫线/无 clue、给定锁定（点击/键盘/编辑后仍锁）、候选/填数/用户蓝色、Q/W/E/H/L/K 切页签 + R 忽略、`着色` 绿块涂 r1c2 与给定 r1c1、`高亮` H+4（3 给定 + 用户填数 + 1 候选，4 环、候选 accent）、**高亮共用状态**（选中给定 r1c1=5 自动点亮三个 5 且高亮页 5 pressed；选空格保持高亮（sticky）；填入 r1c2=4 自动点亮四个 4；高亮模式点已填 r1c2=4/r1c1=5 等价于点 高亮 4/5；XY 只点亮 r1c4:{3,6} 且两候选 accent、选空格保持、点已填切到 5、再点 XY 切回、0 清空；**高亮保持**：单选/多选选空格不清高亮、点已填切 5、取消勾选保持、Escape 保留、0 清）、**链**（`强链/弱链/自动/清除` 四按钮；自动 + 同格 2 候选强链 r1c4:3–r1c4:6；手动弱链 r2c1:4–r2c2:4 虚线橙；手动强链 r3c1:7–r3c2:7 实线蓝；非共轭强链被拒并提示 3 个候选位置；0 清空）、`候选色` 真实鼠标命中候选 → 背景色小方框（蓝框 `#86c2f6` / 红框 `#f09088` + 深色字 `#16202c`）、再点取消/清除；**双值格**（K → 双值：同一数字在行/列/宫恰 2 格候选 → 候选色 white 白色背景方框；已有其它候选色的候选跳过保留；B 开关；H+4/0 不影响；再点取消）；**双值格不覆盖其它色 + 自动跟随盘面**（先涂蓝再点双值：蓝保留、其余白框；再点只清白框；清除清全部；开启自动后候选变化自动重算：关 r3c2:7 清 2 个旧白框、r2c1 加 7 自动白 r2c1:7、恢复后原白框自动回来）；**强关系双色**（K → 双色：先选起始格——r1c4 只涂 2 个候选、r3c1 只涂另 2 个、多选 r1c4+r3c1 涂满 4 个；A/B 两色默认蓝 `#86c2f6`/橙 `#f7b96b`，点 A/B 再点色块可改绿/紫；H+4/0 不影响；再点取消）、`多选` 开关 + 点选两格批量着色 + 拖框 r1c1→r1c3、**多选/高亮抗失焦**（`多选` 的 Safari 式 `pointerdown → blur(null)` 不清选区，点外部保持 多选/选区/工具条、再加选 r2c2、Escape 才清；`H+4`/点已填 r1c1 自动高亮 5/`H+X` 的 XY 在 blur/点外部后保持高亮+工具条、`0` 才清；对照：普通空格单选失焦仍清）、**自动消候选**（填 r3c3=7 清掉 r3c1/r3c2 的 7 与 r3c3 的 4，无关候选保留）、记录快照（`variant:"classic"`、23 `givens`、`values` 含填数、`newCells:[]`、可选 `links`/`candColors`）、两步恢复原盘清标注、侧栏 760/420（6 页签、固定 4 行、无溢出、live sync 带 `variant/givens`、记录反馈在 note 行）、置顶 420（经典盘 6 页签 + 3 个 tag 按钮）、**侧栏 420 暗色**（外边缘 `rgb(21,21,23)`、卡片 `rgb(25,33,44)`、盘面 `rgb(15,21,29)`，无白框）、**vibe 自动引用**（最新卡单向 `/live`、单格不插 quote、多选 r2c1+r2c2 自动插 `> [r2c1,r2c2@Mefr#…]` + `/reference`、加选 r2c3 原地替换不重复、有正文后改选不改写/不重插、`/reference` 失败不插 quote 并反馈、恢复后重试成功）。截图：
  - `artifacts/ui-card/classic-mefr-card-760.png`
  - `artifacts/ui-card/classic-mefr-edit-760.png`
  - `artifacts/ui-card/classic-mefr-colour-highlight-760.png`
  - `artifacts/ui-card/classic-mefr-links-760.png`
  - `artifacts/ui-card/classic-mefr-candcolor-760.png`
  - `artifacts/ui-card/classic-mefr-sidebar-760.png`
  - `artifacts/ui-card/classic-mefr-sidebar-420.png`
  - `artifacts/ui-card/classic-mefr-pinned-420.png`
  - `artifacts/ui-card/classic-mefr-dark-sidebar-420.png`
  - `artifacts/ui-card/classic-mefr-vibe-autoref-760.png`
- `lint.mjs seed/Mefr.json --verbose`：0 error / 0 warning。

### 顺手修复：手机/右侧栏暗色白边（2026-12-20 晚）

- **现象**：右侧栏插件在 `body[data-ds-dark-theme]` 下卡片外边缘仍是浅色/白色。
- **根因**：`SidebarBoard` 外层背景引用了 DSH 不存在的 `--dsw-alias-bg-primary`，回退成 `#f4f6fa`；DSH 的真实应用底/右栏 token 是 `--dsw-alias-bg-base`（暗色 `rgb(21,21,23)`）。旧 ui-check harness 自造了 `--dsw-alias-bg-primary`，所以没测出来。
- **修复**：`SidebarBoard` 用 `useDarkTheme()` + `var(--dsw-alias-bg-base, #f4f6fa/#151517)`；harness 镜像真实 token（浅 `#ffffff` / 暗 `#151517`），删除伪造 token；新增 `--classic` 侧栏 420 暗色断言（外边缘/卡片/盘面均为暗色、无白框、无溢出）+ 截图 `classic-mefr-dark-sidebar-420.png`。
- **验证**：`ui-check --classic` 19/19 + 6 图（当时）；后续新增辅助工具后扩为 33/33 + 9 图（链重构后再次更新）；失焦修复后 45/45 + 10 图；后 47/47 + 11 图（+双值格/高亮保持 2 项）；**现为 48/48 + 12 图**（候选数着色改背景色小方框、双值移入候选色 K、+强关系双色、+高亮保持；见「候选数着色 = 背景色小方框 + 双值归 K + 强关系双色 + 高亮保持」；随后双值跳过其它色 + 起始格/A-B 两色 + 侧栏减边距 → **49/49 + 12 图**，见该节更新）；默认 MaEw 回归 `6 runs, 60 checks, 6 screenshots, 3/3 pin, 3/3 sidebar`；`npm test` 全过。

### 数独辅助工具（2026-12-20 晚，按反馈收窄后实施）

竞品调研见 [`docs/complex-sudoku-assist-design.md`](docs/complex-sudoku-assist-design.md)。完整辅助面板（自动候选/单数、撤销重做、假设分支、笔记/日志）实现一版后，用户反馈「功能过于复杂、没看懂」，且面板挡盘面，遂**整体回退**，只做 5 个直接工具，全部在盘面下方原工具栏位置，不遮挡盘面：

- **高亮 `H`**：点 1–9 高亮该数字的所有填数（浅蓝底 + 蓝环）与含该候选的格（候选数字变蓝加粗）；**点一个已经填入数字的格（给定或用户填数）等价于点对应的「高亮」数字按钮**，选中已填格后切到「高亮」页签，对应数字按钮就是 pressed；再点已填格可切到新数字，填入数字 → 高亮该数字；**选空格（单选/多选/取消）不清高亮（sticky）**；`0`/清除取消（同时清选择）；`Escape` 只清选区/退出多选、保留高亮；纯视图，不写快照/不改 stateId。**高亮页签共 11 个选项**：1–9 + `XY` + `清除`（`双值`/`双色` 属于候选色 K，不在高亮）。**XY**：点亮所有候选数恰好剩 2 个的格（整格 tint+环、两个候选用 accent），选空格保持 XY，点已填格切到该数字；`X` 键切换 XY。数字高亮与 XY 共用一个 `highlightDigit` 状态（`0/1-9/'xy'`）。
- **着色 `E`**：经典盘现在也提供 9 色 + `无色`（经典标签叫「着色」），给格子涂自由颜色（仅标注；Host 校验不当作规则；`fills` 属于盘面状态，所以着色会改 `stateId`，与原 MaEw 颜色一致）。
- **候选色 `K`**：9 色笔刷 + `双值` + `双色` + `清除`（12 选项）；点色块选笔，再直接点盘面上的候选数字着色（**带背景色的小方框**，浅色方框用柔和色 + 深色字、深色主题用暗柔和色 + 浅色字；再点同色取消）；`双值`=给所有双值格候选设候选色 `white`（白色背景方框；同一数字在行/列/宫恰 2 格候选，不是 2 候选格；B 键）；`双色`=先选起始格、A/B 两色（默认蓝/橙，点 A/B 再点色块换）只涂该格强关系网（同格 2 候选/同数字共轭对 BFS 交替；网内覆盖、网外保留）；`双值` 不覆盖已有其它候选色；用标准色名（含 white）存 `candColors`，预览/快照/侧栏实时同步都保留，不改 stateId。
- **填数自动消候选**：每次填数（点数字/键盘/多选批量）都会在**同一步**里清掉同行、同列、同宫（经典）或同行、同列、同色区组（混沌）中该数字的候选；同一格候选也清掉。不再出现“有时候消、有时候不消”。候选被删时相关候选色与链同步剪掉。当前候选表若来自粘贴卡/旧快照仍可能有历史失效候选，`:analyze` 仍会检查。
- **链 `L`（点候选数字画链，强弱可选）**：按 `L` 后**直接点候选数字**（盘面 3×3 小数字，命中区为该候选的 1/3 格）——先点起点候选（蓝色圆环），再点终点候选加链并前移起点，可连续延长；再点起点取消；`0`/清除清空。工具栏选项为 **`强链` / `弱链` / `自动` / `清除`**：
  - **强链（实线蓝、加粗）**：同格恰 2 个候选的两个候选（不同数字），或同数字在同行/列/宫（混沌为完整同色组）中恰有 2 个候选位置（共轭对）；
  - **弱链（虚线橙）**：同格任意两个候选，或同数字互为 peer；
  - **自动**（默认）：满足强链条件就画强链，否则弱链；
  - 手动点 `强链` 但该对按当前候选不满足强链时**拒绝并说明原因**（例如“同行/列/宫中有 3 个候选位置”），不会画错；`弱链` 对强链对也允许。起点与第二个候选完全不相关时把起点移到新候选，方便另起一条链。
  链存 `links`（端点可同格不同数字），候选被删/被填时自动剪掉；不改 stateId。
- **多选**：工具条信息行新增 `多选` 开关（`[data-sb-multi-toggle]`）。开启后：点格＝勾选/取消，**按住拖过盘面＝矩形框选**（触摸/鼠标均支持），`Escape` 退出并清选择；原有 `Ctrl/Cmd+点击`、`Shift+点击` 矩形、500ms 长按多选保留。批量填数/候选/着色/清空照旧作用到全部选中格。
- **经典盘**：`填数/候选/着色/高亮/链/候选色` 六页签（无边界；`R` 忽略），快捷键 `Q/W/E/H/L/K`；`着色`/`候选色`/`链` 均为自由标注，Host 校验不报错，但快照/current-card/侧栏 live 会携带 `links` / `candColors`，`:analyze` 不当作规则错误，`:hint` 可参考用户画的链。
- **快照/实时状态**：`links` / `candColors` 是可选字段；`stateId` 仍只由盘面数字/候选/格子颜色/边界/框/提示等规则数据决定，画链/候选色/高亮**不改 stateId**（候选色统一为背景色小方框：9 色 + `white` 双值格白框 + 强关系双色 A/B 两色（默认 blue/orange；可点 A/B 再点色块换））；只改标注时 `edited` 仍为 true、tag 不变。`lint` 已允许这两个字段；Host `snapshotToCard` / `buildLiveStateFromSnapshot` 透传给侧栏与恢复。
- **测试**：`npm test` 全过（`test/run.mjs` 新增候选端点链/双值格强链/显式强弱/自动清理/候选色/多选/自动高亮渲染断言；`test/classic.test.mjs` 新增经典六页签 + 候选端点链 + 自动清候选 + 快照断言；`test/vibe.test.mjs` 见下一节）；`node ui-check/run.mjs --classic` **45/45 + 10 图**（当时；现 48/48 + 12 图，含高亮共用状态/XY 双候选格、候选数着色背景框/双值归 K 白框（不覆盖其它色）/强关系双色（起始格+A/B 两色）/高亮保持/侧栏减边距、链的候选点击/自动同格 2 候选强链/手动弱链与强链/错误拒绝、填数自动消候选、真实鼠标候选色、拖框多选、**多选/高亮失焦保持 2 项**、暗色侧栏、vibe 自动引用 8 项）；默认 `node ui-check/run.mjs` **6 runs/60 checks/6 图 + 3/3 pin + 3/3 sidebar**。

### sudoku.coach 技巧目录 + 快思考脚本工具（2026-12-21）

- **学自 sudoku.coach 教程**：从官网 sitemap 的 45 个 learn 页面 + 官方简体中文翻译表 `transClient/zh-cn.json` 整理出 **47 条技巧**（EN 官方名 + 中文官方译名 + 常见别名/用户术语 + 层级 + 教程链接 + 中英文说明）。官方译名例：`X-Wing` = X翼（二阶鱼）、`Swordfish` = 剑鱼（三阶鱼）、`Jellyfish` = 水母（四阶鱼）、`Hidden Single` = 排除法、`Naked Single` = 唯一余数、`Naked Triple` = 显性三数组、`Skyscraper` = 摩天楼结构、`Two-String-Kite` = 双线风筝结构、`Y-Wing` = Y翼（XY-Wing 是常见别名）、`W-Wing` = W翼、`BUG+1` = BUG（全双值坟墓）+1、`X-Chain` = X链（同数链）、`XY-Chain` = XY链（进阶Y翼）…
- **用户术语别名**：「三剑鱼」→ `swordfish`；「三数对」→ `naked-triple`（显性三数组）；「XY-Wing / XY翼」→ `y-wing`；「二阶鱼/三阶鱼/四阶鱼」「带鳍/退化」「显性数对/三数组/四数组」「隐性数对/三数组/四数组」「唯余」「区块」「摩天楼」「双线风筝」「起重机」「唯一矩形」「BUG+1」「标准链/AIC」「强制链/强制网」「西尾强制链」等都可解析；**最长匹配**避免「三数对」同时命中「数对」、「排除其它候选」里的「排除」不误命中排除法。
- **确定性检测器（32 个目录条目 / 30 个 detector）**：最后数、排除法（宫/行列）、唯一余数、显性/隐性数对/三数组/四数组、隐性数组、区块排除法（Pointing/Claiming）、X翼/剑鱼/水母、带鳍/退化 X翼/剑鱼/水母、摩天楼、双线风筝、起重机（Turbot 三链）、基础染色、X链（3/5 链强-弱-强）、XY链、Y翼、XYZ翼、W翼、唯一矩形 1/2 类（+通用入口）、BUG+1。**仅目录**（识别名字、暂无检测器 → `unsupportedTechniques` 回落主模型）：空矩形、WXYZ翼、UR3–6、3D美杜莎、AIC、强制链/短强制链/单元格强制链/区域强制链/强制网、西尾强制链、跨区数组。
- **脚本工具**：`dsh/plugins/sudoku-board/lib/techniques-catalog.mjs`（目录）、`lib/techniques.mjs`（检测器 + `matchTechniques`/`detectTechnique`/`findAllTechniques`/`resolveTechniques`/`parseVibeQuote`）、`scripts/techniques.mjs`（CLI）；**快思考入口**：
  ```bash
  node dsh/plugins/sudoku-board/scripts/techniques.mjs match --text '> [r4c8,r5c8@Mefr#369e2254]
  使用三剑鱼、组成了三数对（排除其它格子候选数）' --json
  ```
  自动从 `--text` 里的选区 quote 读 `references/<stateId>.json` + 选区，用**当前候选**验证点名技巧；返回 `{matched, allNamedMatched, selectionMatched, matchedTechniques, unmatchedTechniques, unsupportedTechniques, eliminations, placements, patternCells, ops, explanation, warnings, errors}`；`ops` 可直接给 `sudoku_board({action:'apply', base:<stateId>, ops})`；不成立时 `ops:[]`、不落盘。选区为准：技巧在别处成立但不在所选格 → `matched:false` + `foundElsewhere`。也支持 `--ref <stateId>` / `--state <file|->` / `--current` / `--selection` / `--auto missing|all|none` / `--clean`；子命令 `list/show/resolve/detect/match/find`；`SUDOKU_STATE_DIR` 可覆盖状态目录。混沌盘（MaEw 有 clues）明确拒绝；经典 9×9 适用。
- **真实 Mefr 盘实测**（`references/369e2254.json`，选区 `r4c8,r5c8`）：`match` 命中**三数对**——第 8 列 `r4c8,r5c8,r6c8 = {1,8,9}`，排除 `r1c8:8`、`r1c8:9`、`r2c8:9`、`r8c8:9`（`ops` 两条 `removeCandidates`）；**三剑鱼不成立**（当前候选没有 3×3 鱼）→ `allNamedMatched:false`，回复只对成立的三数对 `apply` 并说明三剑鱼没找到；`warnings` 同时列出 10 个与已填冲突的失效候选。
- **惰性/封闭模式（成立但无可排除项）**：`references/87853f95.json`（选区 `r4c8,r5c8,r6c8`，候选 `[1,8,9]`/`[8,9]`/`[1,8]`）说「三数对」→ `matched:true, inert:true, allNamedMatched:true, eliminations:[], placements:[], ops:[]`（第 8 列其它格已无 1/8/9、第 6 宫其它格全填）；回复「三数对成立，但已无可排除项，盘面不变」，**不调用 `apply`**；`warnings` 提示 `r5c8:8` 与已填 `r5c5=8` 冲突。`naked/hidden pair/triple/quad/hidden-groups` 支持惰性匹配：无选区或 `find` 只报有排除的活跃模式；带选区时保留与选区相交的惰性模式；同覆盖优先活跃、选区覆盖优先于别处实例，避免把别处的排除套到选区上。
- **验证**：当时 `npm test` **7 个测试文件全过**（新增 `test/techniques.test.mjs`：目录/译名/别名解析、全部已实现检测器的合成盘断言（含带鳍鱼不误删鳍宫外、摩天楼双向、BUG+1 完整 81 格构造、基础染色同色冲突/见两色、XY链）、选区严格性、`match` 多技巧句、`--auto`/失效候选、混沌盘拒绝、仅目录回落、CLI JSON 契约/quote 自动加载/缺 reference 退出码）；真实 Mefr reference 手工验证见上。默认/经典 UI 测试不受影响（`6 runs/60 checks + 3/3 pin + 3/3 sidebar`；`--classic` 当时 43/43 → 失焦修复后 45/45 + 10 图）。**现 `npm test` 8 个文件**（+`test/fastthink.test.mjs`）。
- **P1 更新（2026-12-21 晚）**：`llm/stream` 快思考拦截、会话开关、`sudoku_fast_think` 工具已接线，见下节；**仍未做**：轨迹聚类/`suggest`/`propose`/`approve`/`rollback`、从 trace 学习新别名（P2 自进化）、`记录`/`回溯` 内置快命令、原地更新当前卡。原脚本/库现在是快路径的确定性执行层。详见 [`docs/sudoku-coach-techniques.md`](docs/sudoku-coach-techniques.md)。

### sudokuagent 快思考（前台）+ 产品分析/开发（后台）（2026-12-21 晚）

用户需求：「**产品分析和开发放后台，sudokuagent 放前台，快思考加快响应时间**」。落地为「前台一个 sudokuagent + 后台 Agent Teams 异步产出」：

- **前台 sudokuagent**：插件在 `llm/stream` 拦截高置信度数独回合，本地完成「解析 → 技巧/命令验证 → `applyAction` 校验落盘 → 新卡/短答」，**不调主模型**；主模型作为慢路径/回落。`agent:'sudokuagent'` 是来源标记（日志与 `（快思考·…）` 来源行）。
- **后台 Agent Teams**：`product-analyst` 产出 [`docs/product-fast-think-architecture.md`](docs/product-fast-think-architecture.md)（产品分析、用户旅程、指标、前后台分工、决策表/延迟预算、风险）；`dev-docs` 更新抗失焦/计数文档；Lead 实现与集成。后台会话不进 `llm/stream`、不改线上盘面、不阻塞用户回合。
- **新增文件**：`dsh/plugins/sudoku-board/lib/fast-think.mjs`（纯 planner：`classifyFastText` / `planFastTurn` / `findCurrentUserText` / `isInjectedUserText` / `describeFastCandidate`）；`test/fastthink.test.mjs`（planner + fake Host `llm/stream` 集成）；状态 `fast-think-sessions.json` + `fast-think-log.jsonl`（`~/.dsh/state/sudoku-board/`）。
- **Host 接线**（`index.js`）：`inject` 加 `commands`/`llm`；`ctx.on('llm/stream', …)` 返回 async generator（命中 `yield* synthesizeTextChunks(reply)`，未命中 `yield* next()`）；`/sudoku-fast-think on|off|status`（按 session 持久化）；`sudoku_fast_think` 工具（`status`/`explain`/`log`/`enable`/`disable`）。
- **会话策略**：显式 on/off 优先；未显式设置时，**已有数独状态**（本会话 live/sidebar 或该 session 的 reference）自动开启，否则关闭；子代理会话没有数独状态 → 不拦截；`SUDOKU_FAST_THINK=off` 可全局关。
- **命中范围**：
  - **引号 + 技巧**：脚本 `matched:true` 且活跃 → 本地 `apply`（`removeCandidates`/`fill`）→ 依据 + 未命中提示 + 新卡 fence；`inert:true` → 纯文本「成立，但无可排除项，盘面不变」，**不 apply、无卡**；`matched:false`/选区不匹配/仅目录（`unsupportedTechniques`）/问句/长文 → 回落主模型。**混名句**（三剑鱼+三数对）：至少一个命中且都已实现 → 应用命中项并写「未命中：三剑鱼：当前候选上未找到，未应用」；若含仅目录/unsupported 或全不中 → 整句回落。
  - **内置短命令**：`清理失效候选`、`全标候选`、`重标候选`、`填 rNcM=d`（可多个；`把 rNcM 填成 d`）、`删除所选候选 3、5`（需 quote；`把所选格的候选 3 删掉`）、`撤销`、`下一步`/`提示`（仅 last-digit / hidden-single / naked-single 一步提示，不代填）、`检查`。
  - **写命令校验失败**（如改给定/重复）本地报「未执行：…」，不回落；**技巧 apply 失败**回落主模型；`撤销` 仅在「当前 live 恰为最近一次非 restore apply 的结果」时自动执行，否则本地说明「暂时无法自动撤销」，不误删手工改动；`下一步` 无单数时回落。
- **安全/正确性**：仅拦截 agent-loop 请求（`purpose===undefined`、frozen、含 sessionId/messages）；`findCurrentUserText` 要求从末尾跳过**同一回合的透明注入**（`<system-reminder>`、time-context、skill catalog、`<runtime-…>`）后**第一条非注入消息必须是 user** → tool continuation / assistant-after-user / 结构化 tool-result 不拦截；**终止型注入**（`background job …`、`Background subagent … finished`、`Agent … sent a message:`、compaction checkpoint）视为由通知触发的新请求 → 直接 `''`，绝不回退到更早的真实 user 文本重跑已快思考过的命令；`signal.aborted` 直接返回（不回落、无 chunk）；无 quote 写命令**只读本会话**的 live/sidebar（不跨会话、不回落全局 live）并以该 `stateId` 为精确 `base`，不让 `current` 误选更新的旧 reference；本会话无盘面 → 回落主模型（不写别的会话盘面）；无 quote 的 `删除所选候选`/问句/无仅目录技巧回落；不读解、不剧透；日志只记规则/stateId/ms/前 80 字。
- **验证**：`npm test` **8 个测试文件全过**。`test/fastthink.test.mjs` 覆盖：planner 分类/回落/惰性/混名、no-op（删除不存在候选/已填同数字/重标无改动 → 无卡 + 日志 `noop:true`）、成功命令透传既有失效候选 warning（短答 `提示：…` + 新卡）、fake `llm/stream` 命中不调 `next()`、未命中/问句/仅目录/缺 reference/选区不匹配/apply-failed/工具续步/abort 回落或直返、终止型通知不重跑旧快命令（真实 `Background subagent …`/`Agent … sent a message:`/checkpoint 形态）、真实 `apply` 落盘 + 新卡 fence + 引用/实时状态更新、clean/fill/remove/auto/undo/next/check、写命令本地错误、「最新 reference 比 live 新」竞态下仍用 live、无本会话盘面不跨会话写、手工改盘后撤销不误删、子代理会话不拦截、显式 on/off、`/sudoku-fast-think` 命令、`sudoku_fast_think` 工具、日志字段（含 `noop`）；`host/backtrack/classic/vibe` 测试的 fake ctx 同步 fast path。本机 fake Host 无写盘 no-op clean 30 次 **p50 0.27ms / p95 0.67ms**（不含浏览器渲染；真实回合 `ms` 以 `fast-think-log.jsonl` 为准）。真实当前会话（live `71d5fe47`）`sudoku_fast_think status` 报「自动开启」；`explain` 真实 reference `87853f95` 三数对 → 「成立但无可排除项，无卡」；插件 disable→enable 激活成功。快思考轮 UI 未改（当时经典 `45/45 + 10 图`）；随后双值格/高亮保持 → `47/47 + 11 图`；再后来候选数着色改背景色小方框、双值移入候选色 K、新增强关系双色 → `48/48 + 12 图`；再 +双值跳过其它色/双色起始格+A/B 两色/侧栏减边距 → **`49/49 + 12 图`**、默认仍 `6/60 + 3/3 pin + 3/3 sidebar`。
- **边界/后续**：P2 自进化（轨迹 → 候选配方 → 用户确认 → 启用/回滚）、`记录`/`回溯` 快命令、`下一步` 的非单数技巧、更细的指标采集（product 文档 §5）仍待做；真实用户回合的第一次快路径命中会在 `fast-think-log.jsonl` 留下 `mode:"fast"` 记录，可据此看实测延迟与命中率。产品与架构详见 [`docs/product-fast-think-architecture.md`](docs/product-fast-think-architecture.md)；实现细节与后续见 [`docs/vibe-sudoku-fast-think-design.md`](docs/vibe-sudoku-fast-think-design.md)。

### 解题候选：sudoku.coach 官方 hint + HoDoKu 拆解（2026-12-21 晚）

用户指出「强制链/反证逻辑不干净」，要求拆 HoDoKu / sudoku.coach 求解器、都作为**解题候选**。落地：

- **`scripts/solvers/coach/next-hint.mjs`**：Node `vm` 直接跑官方 bundle（与线上同 hash 的本地镜像 `dsh/plugins/sudoku-live/public/sudoku-coach/`），复现官方两遍 hint（Pass1 全量候选只取 basic；否则 Pass2 在 user/full 候选盘面按注册顺序取第一个 finding）；`--mode user|full`、`--verify`（clean-room 强制网交叉校验，10/10 一致）、`--list-techniques`、`selftest.mjs` 42/42；拆解见 [`docs/solvers/sudoku-coach-solver.md`](docs/solvers/sudoku-coach-solver.md)。
- **`scripts/solvers/hodoku/`**：HoDoKu jar/源码 harness（`next-step.mjs` 或等价入口）：`getHint()` 按 `Options.solverSteps` 默认顺序取第一个非空技巧；拆解见 [`docs/solvers/hodoku-solver.md`](docs/solvers/hodoku-solver.md)。
- **`scripts/solvers/candidates.mjs`**：三引擎并列「解题候选」CLI（`coach` / `hodoku` / `ours`），`--ref 71064506 --mode user|full`；`ours` = `lib/techniques.mjs find` + `scripts/solvers/ours/forcing.mjs`（assume-true 单数传播强制链，仅兜底/复核），不再单凭自找「最短反证」当答案。
- **本盘面 `71064506`**：`user` 候选下官方 = **西尾强制链/网（Nishio Forcing Chain/Net，`jX10o`）→ 删 `r4c3:7`**（row 4 无 5，6 格网：`r4c3:7→r4c3:9F→r4c2:9T→…→r4c4:5F`，3 条链，目标 `r4c2:5/r4c3:5/r4c4:5`）；HoDoKu = **ALS XY-Wing → 删 `r4c3:7, r4c3:8`**；`r4c1:2`（我的 11 步「格空」反证）**不在官方 `jX10o` 候选里**。`full` 候选下官方 = 隐性数对 → 删 `r4c4:7, r6c5:1`；HoDoKu = Locked Candidates Pointing → 删 `r2c1:7`。快照演化（`6a03d54b→4c8871bc→b2f333da→95afc6ec→71064506`）逐条对上官方提示（Finned Swordfish → AIC `r4c3:2` → AIC `r7c2:2` → AIC `r9c2:2` → Nishio `r4c3:7`）。
- **文档**：[`docs/solvers/README.md`](docs/solvers/README.md)（入口/三引擎/候选模式/hint 约定）、[`docs/solvers/mefr-71064506-candidates.md`](docs/solvers/mefr-71064506-candidates.md)（本盘面三引擎对照 + 干净版 Nishio 推导 + 我上一轮哪里不干净）。不剧透完整解。

### HoDoKu ALS XY-Wing 作为提示 + 专属 notation（`als` 注解层，2026-12-21 晚）

用户选择把 **HoDoKu 的 ALS XY-Wing 作为下一步提示**，并指出插件现有 notation（links / candColors / twoNets）表达不了 ALS XY-Wing；因此新增独立注解层 **`als`**（A/B/C 组 + X/Y 受限公共候选 + Z + 目标格）。设计、schema、Host 校验、HoDoKu 映射、视觉规范与限制全文见 [`docs/solvers/als-notation.md`](docs/solvers/als-notation.md)。

- **数据层**：`als:[{type:"als-xy-wing", groups:{A:{cells,digits},B,C}, rc:[{id:"X",digit,between:["A","C"]},{id:"Y",digit,between:["B","C"]}], z:[…], targets:[{cell,digits}]}]`；**注解**（不进 `stateId`；进 snapshot / current-card / live / reference / draft / `annotationsSignature`；不随目标候选删除而 prune——提示应用后幽灵叉删仍要显示）。Host `apply` 强校验：每组 N 格 N+1 候选且 `digits` = 当前候选并集、三组不交；X 只连 A–C / Y 只连 B–C 且两侧出现两两互见；z ⊆ A∩B 且非 RC；目标格在 A/B 外（可在 C）且看见 A/B 中该数字**全部**出现；目标候选允许已删。新 ops：`{op:"als",notation}`、`clearAls`、`clearTwoNets`、`clearFills`（后两个为干净提示卡新增）。
- **视觉记号**（A 蓝 / B 绿 / C 紫；金 X/Y；红 Z/目标；暗色有亮色变体；`data-sb-als-*` 供测试）：A/B/C 组内空格画圆角框 + 淡底 + 大字母水印（在候选**下层**）；X/Y 每处出现候选画金框 + 右上角**实心金 X/Y 徽标**（在候选**上层**；不画跨盘线，位置由图例两端格 + 同字母徽标表达）；A∪B 中 Z 数字候选画红框（10 处）；目标格红框，已删目标候选画虚线红框 + 幽灵数字 + 红色删除线（未删则红字 + 删除线）；棋盘下自动图例 `A r4c1468 {12578}` / `B r135689c3 {2356789}` / `C r2c124789 {2345679}`、`X=5 A–C 受限公共候选（r4c4 ↔ r2c4）`、`Y=9 B–C（r1c3 ↔ r2c2）`、`Z=7,8 红框`、`⇒ 删 r4c3:7、r4c3:8`、矛盾说明。工具条 7/8 页签不变（ALS 是 hint/agent 注解，不新增手工具；清除用 `clearAls` 或新提示；最多并存 4 条）。
- **HoDoKu 自动生成**：`HodokuNext.alsNotation` 从 `getAlses()`/`getEndoFins()`/`getFins()`/`getCandidatesToDelete()` 输出 `als`（ALS XY-Wing 步骤的 `restrictedCommons` 为空，X/Y 由 endoFins 归属反推：只在 A/C → X=5，只在 B/C → Y=9）；`next-step.mjs --text` 多一行 `als-notation:`；`candidates.mjs` 人读/JSON 带出；不可表达（双 RC 等）输出 `{"supported":false,"reason":…}`。本盘面：`A=r4c1468 {12578}, B=r135689c3 {2356789}, C=r2c124789 {2345679}, X=5 (A–C), Y=9 (B–C), Z=7,8 → 删 r4c3:7、r4c3:8`。
- **提示卡已落地**：`sudoku_board apply` on `@Mefr#d23164c4:record` → `clearFills, clearLinks, clearCandColors, clearTwoNets, clearAls, removeCandidates r4c3:7/8, als{…}` → **新卡 `@Mefr#dca55633`**（候选 146→144；旧链③填色/8 链/67 双值白框/2 双色网清空；只留 `als` + 干净候选；`undoStateId: d23164c4`；旧卡/旧快照保留全部旧注解，`apply base=d23164c4 ops:[{op:"restore"}]` 可回退）。目标格渲染幽灵 `×7 ×8`，提示应用后记号仍完整；`current-card`/`live` 已写 `dca55633`，旧 `sidebar` 刷新后载入。
- **逻辑**（用户候选）：若 `r4c3` 的 Z=7 或 8 为真 ⇒ Z 不在 A/B（`r4c3` 看见 A/B 中全部 Z 出现）⇒ A 必含 X=5（`r4c4=5`）⇒ C 的 `r2c4:5` 假；B 必含 Y=9（`r1c3=9`）⇒ C 的 `r2c2:9` 假；C 6 格 7 候选同时缺 5、9 → 只剩 5 候选填 6 格 ⇒ 矛盾。`Z` 不含 2：`r4c3:2` 已在 user 候选里被手删（full 下 `Z=2,7,8`，记号/校验同样支持；`r4c3:2` 渲染幽灵）。
- **文档/测试**：[`docs/solvers/als-notation.md`](docs/solvers/als-notation.md)、[`docs/solvers/README.md`](docs/solvers/README.md)、[`docs/solvers/hodoku-solver.md`](docs/solvers/hodoku-solver.md)、[`docs/solvers/mefr-71064506-candidates.md`](docs/solvers/mefr-71064506-candidates.md)；`npm test` 9 文件全过（`test/classic.test.mjs`：ALS 数据/归一化/非法项/注解不改 stateId/渲染 16 组+4 RC+10 Z+幽灵/未删红字/暗色/图例；`test/vibe.test.mjs`：从 fixture 反推 `71064506`、带旧注解 `d23164c4`、干净提示卡 apply→`dca55633`、卡/reference/live/current 带 `als`、各类非法记号拒绝、full `Z=2,7,8`、`clearAls`/`clearTwoNets`/`clearFills`）；`ui-check --classic` 新增 4 项 ALS 检查 + 5 张截图（760/420/暗色/侧栏 760/420）→ **现 `PASS: 58/58 classic checks, 17 screenshots`**（`classic-mefr-als-notation-760.png` 等已目检；此前各节里的 `49/49 + 12 图` 为更早计数）；默认 MaEw 仍 `6 runs/60 checks/6 图 + 3/3 pin + 3/3 sidebar`（顺手修正 `ui-check/checks.mjs` 链页签旧期望 4→6：链现为 强/弱/自动/隐藏/撤销/清除 6 项，默认回归恢复全过；`--classic` 58/58 + 17 图实跑见上）。
- **限制**：无手动画 ALS 的 UI；用户改候选/填数后记号不会自动更新/剪枝（幽灵须保留；RC/Z 出现格按当前候选实时推导，旧记号可能变旧 → 重新 apply / `clearAls`）；置顶浮层只画盘面记号、不显示图例（卡片/侧栏有图例）；仅单 RC 的 ALS XY-Wing。

### 候选数着色 = 背景色小方框 + 双值归 K（white，不覆盖其它色）+ 强关系双色（指定起始格 + 两色）+ 高亮保持 + 右侧栏减边距（2026-12-21 晚）

用户先后要求：①「标注所有双值格，可以加白色背景方框…」；②更正「我说错了，应该是候选数着色。现在这个ui是对的，但是应该属于着色的逻辑」；③「另外新增功能，候选数强关系双色着色。候选数着色，应该是一个带背景颜色的小方框。」；④「双色强关系网的功能，我需要指定起始格子，以及用哪两种颜色对吧」；⑤「有其它颜色的格子，双值格就不要再覆盖了。」；⑥「右边栏插件，卡片边距再小一点，这样盘面能再大一圈，手机上能看得轻松一点」。另有前一条高亮保持「多选的时候高亮不要被消除掉…」。落地如下：

- **候选数着色统一为「带背景色的小方框」**（不只是双值格）：`候选色`（K）的 9 个色块 + `white` 全部画成候选数字后的圆角小方框（`rect[data-sb-cand-box]`，`data-sb-cand-box-color` 标色名；`data-sb-cand-color` 标在字上）。浅色主题：方框填充 = `SOFT` 柔和色（blue `#86c2f6` / orange `#f7b96b` / red `#f09088`…），字用深色 `#16202c` + 800；深色主题：方框填充 = `SOFT_DARK` 暗柔和色（blue `#244f86` / orange `#9f4f1c`…），字用浅色 `#f8fafc`；白框恒 `#ffffff` + 深色字。高亮（数字/XY）压在带框候选上时，字保持可读色、方框描边改 accent（`#0b4fbd` / 深色 `#93c5fd`，1.8px），白框+高亮仍用 accent 字；整格 tint/环仍由高亮层负责。**候选色语义不变**：`candColors` 逐候选存储（`{cell:{digit:name}}`），既存快照/current-card/侧栏 live，候选被删/被填时剪掉，`:analyze` 忽略、不改 `stateId`；`清除` 清全部候选色（含白/蓝/橙/绿…）。
- **双值格（bi-local / 双位 / 共轭对）归入候选色，且不覆盖其它颜色**：定义仍是**同一个数字**在**行 / 列 / 3×3 宫**（混沌盘为行/列/同色区）中恰好只有 **2 格候选** → 这两格的该候选数字是双值格；**不是**「候选数只剩 2 个的格」（那是 `XY` / 双候选格）。`候选色`（K）页签在 9 色块与 `清除` 之间新增 **`双值`**（`data-sb-option="candcolor:bilocal"`；K 选项 9+**双值+双色**+清除 = **12**，不新增选项），快捷键 **`B`**（在 K 模式）。**已有其它候选色的候选直接跳过、保留原色，不再被白色覆盖**（`biLocalWhitePlan`：`target` = 未着色 + 已 white；`skipped` = 已有其它色）；只给未着色的双值格候选设候选色 `white` → 白色背景方框（`rect[data-sb-bilocal-box]` 同时带 `data-sb-cand-box`、`fill:#ffffff`；候选字 `data-sb-bilocal` 深色 `#16202c` + 800）；反馈会报「N 个已有其它候选色，保留未覆盖」。候选级、不整格填色、落 `candColors` 注解（快照/live 带 white，`stateId` 不变）；**响应式自动跟随**：开启 `双值` 后（偏好存 `localStorage['sudoku-board:bilocal-auto:v1']`，已有 white 的盘面/刷新后自动视为开启），盘面**任何候选/填数变化**都会自动重算白框：失去双值资格的候选自动移除 white、新成为双值且未着色的候选自动加 white、已有其它候选色的候选仍跳过保留（`syncBiLocalWhites` 纯函数 + `useEffect`，无变化时返回原引用不循环）；再点 `双值` 或按 `B` = 关闭自动跟随并移除全部 white（其它色保留）；`恢复原盘` 也会关闭自动；`清除` 清全部。`aria-pressed` = 自动开启或存在 white。与 `高亮` 完全独立：H+4/XY/0、选格/填数/多选不会清掉或覆盖白框；`高亮` 页签保持 **11 选项**（1–9 + XY + 清除），`highlightDigit` 仅 `0/1–9/'xy'`。
- **强关系双色着色（候选色 K → `双色`）：指定起始格 + 指定 A/B 两色**：`candcolor:two`（K 选项第 11 个）构建**强关系图**：节点 = 每个候选 `cell:digit`；强关系边 = ① 同格恰 2 候选的两个候选（bivalue）；② 同一数字在某行/列/3×3 宫（混沌：行/列/完整同色区）恰 2 格候选的两个位置（共轭对）。**必须先选起始格**（点选或 多选 的选中格；`r1c2` 里只有 4 参与强关系时，选 r1c2 = 以 r1c2:4 为起点）：只对**包含所选起始格内强关系候选的连通分量**按排序节点 BFS 交替涂两色（每个起始格内候选都是根，先到先得；孤立候选不涂）；**没选起始格** → 反馈「请先选一个起始格…」且不落盘；起始格内没有强关系候选 → 反馈且不改。**两色可指定**：默认 **冷蓝 `blue` + 暖橙 `orange`**（默认值见 `DEFAULT_TWO_COLORS`；对比清楚、色弱友好）；K 无选中时信息行/页签行出现 **A / B 两个小色块**（`[data-sb-two-slot="a"|"b"]`，不是 option，K 仍 12 项、手机 6×2 选项格不变）：点 A 或 B 再点一个色块即把该色设为该槽（同色互换；A/B 不能同色；`white` 只留给双值，不可选入双色对）；设置会存 `localStorage['sudoku-board:two-colors:v1']`；`双色` 按钮 title/note 显示 `A=蓝 / B=橙`。着色结果把所选起始格**可达的强关系网**写成 A/B 两色候选色（如蓝/橙背景框）；**网内覆盖**（含原有白框/其它候选色；强关系网必须完整交替，所以网内不跳过），**网外候选色/其它起始网的着色保留**；不同起始格/多选多个起始格可各自着色（并集）；`双色` pressed = 当前选中起始格可达网全部为所选 A/B 两色；再点只移除该网上的 A/B（网外与其它颜色保留）；`清除` 清全部；奇环仍 BFS 上色并在反馈/note 提示「奇环（N 条强链两端同色）」。与 `高亮`/`双值` 独立；无快捷键。用户示例：当前盘面 `r1c2:4` 起点 → 蓝 15 / 橙 13 共 28 个候选（`r1c2:4` 蓝，`r1c8:4`/`r2c1:4` 橙，`r2c7:4` 蓝…），网外 29 个白色双值格方框保留（已通过 `apply` 落到真实盘面 6a298aa0 供目检）。
- **高亮保持（sticky，保留）**：选空格（单选、多选加选、拖框、长按、取消勾选）不清/不切高亮；只有下一个高亮按钮、填数（→该数字）、选择已填数（→该数字）、`0`/清除 改/清；清值/撤销使值消失 → 回 0（XY 保留）；`Escape` 只清选区/退出多选、保留高亮；失焦/点外保持。
- **右侧栏减边距、盘面再大一圈**：右侧栏 `[data-sb-sidebar="ready"]` 外层 padding `12px 10px 20px` → **`5px 4px 7px`**；`sidebarMode` 卡片 padding `14px 16px 12px` → **`7px 5px 7px`**、圆角 16→**12**、标题下边距 9→**5**；侧栏 meta 条 margin `0 0 9px`→`0 0 5px`、padding 5/6→**2–3px**；工具栏上边距 8→**6**。实测：经典侧栏 420×700 盘面 `svg 360×342.8 → 394×390.8`（+34px 宽、+48px 高；约占屏宽 94%），760×760 侧栏 `svg 700×428.8 → 734×476.8`；卡片更贴边，手机窄栏盘面明显更大；紧凑/大号工具条固定 4 行、选项格、`多选` 等布局不变（默认 MaEw `sidebar @760/420/360` 和经典 sidebar 检查全过）。
- **验证**：`npm test` 8 文件全过（`test/run.mjs`：H 11、K 12、全色背景框、`white` 往返、`biLocalWhitePlan` 跳过其它色、`syncBiLocalWhites`（未着色加白/已有其它色保留/失双值移除/候选变化重算/无变化同引用/无双值移除全部 white）、`strongTwoColorPlan` 起始格/多选/空起点/自定义 pair、7 边奇环冲突、A/B chips 在信息行且 K 仍 12 项；`test/classic.test.mjs`：白/蓝/橙/绿框、候选色互斥、Mefr 强图起始格重根（r2c1 → 5 节点；r5c4 → 8s 对；r1c3 → 空）与自定义绿/紫、A/B chips/pressed/回调、快照 stateId 不变；`test/vibe.test.mjs`：`candColor white` Host op + 卡往返）。真实浏览器 `node ui-check/run.mjs --classic` → **`PASS: 49/49 classic checks, 12 screenshots`**（+`classic 双值格不覆盖其它候选色`；`classic 强关系双色` 重写为：无起始格提示、选 r1c4 只涂 2 个候选（r3c1/r3c2 不涂）、多选 r1c4+r3c1 涂满 4 个、A/B 改绿/紫、高亮 4 独立、再点取消；`classic 双值格（候选色）` 保留；`classic 候选色` 验蓝/红背景框；截图 `classic-mefr-strongcolor-760.png`（r1c4+r3c1 起始、蓝 2/橙 2、A/B 色块）、`classic-mefr-bilocal-760.png`、`classic-mefr-candcolor-760.png`、`classic-mefr-sidebar-420.png`（394×390.8）均已目检）。默认 MaEw 仍 `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`（K 期望仍 `colorOptions+2 = 12`；A/B 不是 option）。真机 Safari 未实测（纯 SVG rect + 小按钮，无新 API）。
- **边界/注意**：双值/双色按**当前候选**计算（未全标时可先说「全标候选」）；写入 `candColors` 后在候选被删/被填时自动剪枝；盘面变化后要重标需再点（双色对同一选中起始格再点=取消、再点=按新网重算；双值再点=取消、再点=重算）；`双值` 只跳过**已有其它候选色**的候选（不跳过 cell 填充色；cell 着色与候选色层互不影响）；`双色` 网内会覆盖（含白框/其它色，保证 A/B 交替完整），网外保留；不同起始网的 A/B 着色可并存，`清除` 一次清空（含 white/其它候选色）；奇环冲突只是着色提示，不是逻辑证明。**候选数着色 = 注解（落快照、不改 stateId）；高亮 = 视图（不落快照）。**

### 高亮/多选抗失焦：focus 丢了也不失效（2026-12-21 下午）

- **现象**：聊天卡片/置顶浮层里点工具条（尤其「多选」开关）或点输入框/卡片外时，`figure` 失焦会清掉选区/多选状态、工具条随之收起；Safari/WebKit 点工具条按钮时还可能先以 `relatedTarget=null` 触发 `blur`（click 还没落地），旧 `onRootBlur`/`onDocPointer` 直接 `clearSelection()` → 多选/高亮白点。
- **修复**：
  - **卡片内 pointerdown 后的 blur 视为内部焦点移动**：`rootPointerRef` + 600ms 窗口——点「多选」/工具选项/格子/tag 后的 blur 不再清选区或工具条，Safari 式 `pointerdown → blur(null) → click` 能正常完成多选切换。
  - **高亮/多选激活时工具条 sticky、失焦不丢**：`keepEditorState = multiMode || selectedCells.length > 1 || highlightDigit !== 0`（显式 `H`+数字、点已填格自动高亮、`XY` 都算）。`blur` 或点卡片外部时保留选区 + 多选 + 高亮，`focused=false` 但工具条继续显示（`showToolbar = alwaysShowToolbar || (!pin && (focused || hovered || multiMode || selectedCells.length > 0 || highlightDigit !== 0))`）；点另一格照常加选/切换，`onDocPointer` 改为 blur 实际持有焦点的元素（工具条按钮）而不是只 blur root。
  - **显式清除路径（2026-12-21 晚更新）**：`0`/`清除` 清高亮+选区；`Escape` 清选区并退出多选、**保留高亮**（现行；旧「Escape 复位数字高亮」已改，见「候选数着色 = 背景色小方框 + 双值归 K + 强关系双色 + 高亮保持」）；`恢复原盘` 照旧。选空格（单选/多选）不清高亮（sticky）。**普通空格单选**（无高亮/多选）仍按旧行为：blur/点外部清选区、工具条收起（回归对照）。
  - **置顶浮层**：点外部只关闭浮层工具条（`pinEditing=false`），保留多选/高亮/选区状态；下次点浮层格重开工具条并继续多选。**右侧栏保持旧行为**：点外部仍清选区（工具条常驻）。
- **测试**：经典 UI `43 → 45` 项，新增 `classic 多选失焦`（选 r2c1 → 点「多选」的 pointerdown + `figure.blur()` 不清选区 → 切多选 → 点外部保持 多选/选区/工具条 → 再加选 r2c2 → Escape 才清；对照：普通空格单选 r1c3 失焦仍清）与 `classic 高亮失焦`（`H+4`、选已填 r1c1 自动高亮 5、`H+X` 的 XY 在 blur/点外部后保持高亮+工具条，`0` 才清）；`--classic` 当时 **`PASS: 45/45 classic checks, 10 screenshots`**（后 +双值格/高亮保持 2 项 → 47/47 + 11 图；+候选色背景框/双值归 K/强关系双色 → 48/48 + 12 图；再 +双值不覆盖其它色/起始格+A/B 两色/侧栏减边距 → **49/49 + 12 图**）；默认 MaEw 回归 `6 runs/60 checks/6 图 + 3/3 pin + 3/3 sidebar` 不变；`npm test` 当时 7 个文件全过 / 现 8 个（+fastthink）。本文早先各节引用的 `19/19`、`33/33`、`43/43` 均为当时值，当前经典套件以 `47/47 + 11 图` 为准；真机 Safari 未实测（harness 用 `pointerdown + figure.blur()` 模拟 `relatedTarget=null` 的 blur）。

### 高亮共用状态 + XY 双候选格高亮 + 浮层标题条 / 悬浮窗 80% 触发（2026-12-21 早）

- **高亮共用状态（点已填数 = 点对应「高亮」按钮）**：高亮只保留一个 `highlightDigit` 状态：`0` 关闭、`1–9` 高亮该数字、`'xy'` 高亮候选数恰 2 的格（XY/双候选格；早期文档曾叫双值格，**2026-12-21 晚起「双值格」专指 bi-local**：同一数字在行/列/宫恰 2 格候选，见「候选数着色 = 背景色小方框 + 双值归 K + 强关系双色 + 高亮保持」）。点盘面上已填数字的格 = 点了对应的「高亮」数字按钮：高亮状态立刻变成该数字，切到「高亮」页签时对应数字按钮 `aria-pressed=true`；再点已填数字格会切换状态；**填入/清除所选格时状态跟随**（选中空格填入 4 → 状态变 4；清空 → 0）。选中空格**保持**当前高亮（2026-12-21 晚起 sticky；此前会清数字高亮）；`'xy'`/`'bilocal'` 是模式视图，选中空格时保持；点已填格会切到该数字；清除/0 同时清选择并回到 0。键盘在「高亮」页签内按 `X` 等价于点 XY。旧代码的隐式 `selectedValueDigit` 自动高亮 fallback 已删除，只有一个状态来源，卡片/置顶浮层/右侧栏一致。
- **XY 高亮（候选数只剩两个的格子）**：「高亮」页签新增 `XY` 选项（当时 11 个选项 = 1–9 + XY + 清除；双值曾短暂作为高亮第 12 项，2026-12-21 晚已移回候选色 K；高亮现仍 11 个），高亮所有**未填且当前候选数恰好为 2** 的格：整格浅蓝 tint + accent 环，且该格的两个候选数字用 accent 加粗（`data-sb-highlight="xy"`、`data-sb-highlight-xy="true"`、环 `data-sb-highlight-ring`）。单候选/三候选格不受影响；`data-sb-highlight-digit` 不出现。`XY` 再点取消；`0`/清除清空；切回数字/填入/点已填格共享同一状态。
- **浮层顶部标题条（悬浮按钮不再挡格）**：展开的置顶浮层顶部增加 32px 标题条 `[data-sb-pin-head]`（左侧 `编号 Mefr`、右上角仍是 34×34 whale 按钮），棋盘从按钮下方开始；按钮仍在浮层精确右上角（收起/展开仍逐像素同一位置、不跳），但不再覆盖 r1c9/r1c1 等任何格（测试断言 `toggleOverlapsCells === false` 且 `toggle.bottom <= board.top`）；默认 420/760/1400 布局下浮层高度仍在限制内。
- **验证**：`npm test` 当时 7 个文件全过 / 现 8 个（+fastthink）；默认 MaEw `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`；经典 Mefr `PASS: 45/45 classic checks, 10 screenshots`（本节当时 43/43，后 +失焦 2 项 → 47/47 + 11 图 → 现 48/48 + 12 图；本节新增：选中已填数字后切高亮页按钮 pressed、空选清除（当时；现改为 sticky 保持，见「候选数着色 = 背景色小方框 + 双值归 K + 强关系双色 + 高亮保持」节）、高亮模式点已填 r1c2=4/r1c1=5 等价于点 高亮 4/5、XY 只点亮 r1c4:{3,6} 且两个候选 accent、选空格保持 XY、点已填切到 5、XY 再切回、0 清空；经典/桌面 pin 与经典置顶浮层含标题条无挡格 + 浮层内点已填 r1c1=5 后 H 按 5）。

### 悬浮窗触发改为「遮住 80% 再弹出」+ 浮层多选失焦修复（2026-12-21 早）

- **现象 1（触发太敏感）**：盘面刚滚出顶部一点就弹浮动窗，遮住聊天。**修复**：`updatePin` 改为按遮住比例判定：`hiddenRatio = (vp.top - board.top) / board.height`；未置顶时 `hiddenRatio >= 0.8` 才显示浮层（盘面被遮住 80%，只剩底部约 20% 可见），已置顶后 `hiddenRatio >= 0.6` 保持、`< 0.6` 才释放（20% 滞回 ≈ 80–120px，覆盖工具条显隐/scroll anchoring 位移，防止边界闪烁）；滚回顶部一定释放。删除旧 `PIN_TRIGGER=8` / `PIN_RELEASE_GAP=220`。**测试**：默认 pin 流程按 covered ratio 覆盖 74% 不 pin、88% pin、60–80% 带内连续保持 1（不闪）、52% 释放、释放后 70% 不再 pin、90% 重新 pin、回顶 0；经典/桌面 pin 流程改为滚到遮住 ~90%。
- **验证**：默认 MaEw `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`（pin 检查含 80% 触发/滞回 + `pinMultiProbe`）；`--classic` 本节当时 `45/45 + 10 图`（后 +双值格/高亮保持 → 47/47 + 11 图；现 48/48 + 12 图）；`npm test` 当时 7 个文件全过 / 现 8 个。
- **现象 2（浮层里点「多选」失去 focus、工具条消失）**：浮层在 `document.body` portal 里，工具按钮不在卡片 `figure` DOM 内；真实点击把焦点从 figure 移到 portal 按钮，触发 `onRootBlur(relatedTarget=button)`。旧逻辑用 `root.contains(relatedTarget)` 判 false → `setFocused(false); clearSelection()`；`renderPinnedBoard` 只在 `opts.editing && selCells.length > 0` 时渲染工具条，选区一空工具条整条消失。程序化 `.click()` 不迁移焦点，所以旧测试没抓到。**修复**：`onRootBlur` 把 `relatedTarget.closest('[data-sb-pin]')` 视为仍在同一编辑器内（并加 600ms 内浮层内 pointerdown 兜底，覆盖点到 span/标签等不可聚焦元素）；`renderPinnedBoard` frame pointerdown 通知 `onPinPointerDown`；`handleMultiToggle` 的提示在浮层内走 `pinFeedback`（文案按 pin 改为“点格勾选/取消；Escape 退出”）。**回归**：pin 流程新增 `pinMultiProbe`：点 r5c1 开工具条 → `多选.focus()` 模拟真实焦点迁移（断言选区 1、工具条仍在）→ `.click()` 后 `aria-pressed=true`、`data-sb-multi-selection=true`、选区仍 1、工具条仍在、提示出现在浮层 → 再点 r1c2 加选 2 格且工具条仍在 → Escape 清选区/收工具条但浮层仍置顶；全程无 CDP 异常。

### vibe sudoku + 可自进化快思考（2026-12-20 晚设计；P0 demo 已落地；快思考 P1 已于 2026-12-21 接线，自进化 P2 待做）

用户提出新方向：**卡片只保留当前基础编辑**，复杂功能由用户在聊天里“vibe sudoku”让主模型代做；并构建**可自进化快思考**，从 vibe 操作中把机械性的事逐渐沉淀为本地脚本；参考 `sokonanoda-lang` 的 vibe proof 与 `chess-class` 的选格插 tag。完整调研/需求/设计见 [`docs/vibe-sudoku-fast-think-design.md`](docs/vibe-sudoku-fast-think-design.md)。

#### P0 demo 怎么用（Mefr，2026-12-20 深夜已实现）

1. 刷新页面（新 client bundle + guide 生效）。在**最新 Mefr 卡片**或右侧栏「数独」里打开「多选」（或直接 Ctrl/Cmd+点击；触屏长按）并选 **2 个以上格子**。
2. 约 0.4s 后，输入框自动出现引用 tag（**不自动发送**）：`> [r2c1,r2c2@Mefr#<stateId>]`；同时该刻的盘面 + 选区已保存到 Host `references/<stateId>.json`。继续加选/改盘且尚未输入正文时，引用会跟着更新；一旦你在 tag 后打了字，再改选区**不会**改写你的引用/正文；输入框里已有别的引用时不重复插。
3. 在 tag 后直接写你的 vibe（自然语言），例如 `使用三剑鱼、组成了三数对（排除其它格子候选数）`；也可以不选格直接说 `补全候选`、`清理失效候选`、`下一步`、`这格为什么是 5` 等（无 tag 时主模型读最新卡片 live / 侧栏 live）。
4. 发送 → 主模型先读 `sudoku_board({action:"reference", id:"<stateId>"})`，按当前候选**验证**你说的技巧；成立才 `sudoku_board({action:"apply", base, ops, meta})` 把排除/填数/着色/候选色/链落到盘面；不成立会指出哪里不成立且不改盘。有盘面变更时回复 = 简短理由 + **新盘面卡**（旧卡留历史；新卡成为最新卡）。
5. 撤销：直接说「撤销/回到上一步」；主模型用 `apply` 的 `base=<undoStateId>` + `ops:[{op:"restore"}]` 回旧盘。`backtrack` 仍只回 record/analyze/hint 快照。

**已实现**：多选自动引用 quote（卡片 + 侧栏）、`/reference` 存储、最新卡单向 `/live` 同步、`sudoku_board` 的 `reference`/`current`/`apply` 动作、ops（fill/clearCell/candidate/addCandidates/removeCandidates/autoCandidates/cleanCandidates/color/candColor/link/clearLinks/clearCandColors/restore）、硬校验/软警告、新卡 `cardFence`、undo、guide、`test/vibe.test.mjs`、`ui-check --classic` vibe 段；**P1 快思考（`llm/stream` + 内置命令 + 技巧引用 + `/sudoku-fast-think` + `sudoku_fast_think` + 日志，2026-12-21）已接线**（见「sudokuagent 快思考」节）。**未实现**：轨迹/自进化/技巧脚本沙箱（P2）、`记录`/`回溯` 快命令、原地更新当前卡。设计要点与后续分期见文档 §0.1 / §4.5–4.6 / §5。

**设计要点**：

- **交互协议（选格引用）**：多选格子 → 卡片自动把原子引用 `[r3c1,r3c2,r3c3@Mefr#ceb80375]` 插入输入框（不自动发送，可删；有正文时不静默改；单格/无选区可选）；用户在 tag 后写 vibe，如 `使用三剑鱼、组成了三数对（排除其它格子候选数）`。对齐 chess-class 的 `[Nf6@p1osn]`，tag 同时带选格 + 盘面 stateId；Host 另存 references（不进历史/回溯）。
- **Vibe 慢路径（主模型）**：读 reference 的盘面 + 选区 → 验证技巧/推导 → 调新工具 `sudoku_board({action:"apply", ops, meta})` 落盘（硬校验/软警告/diff/新 stateId）→ 回简短理由 + 新盘面卡；只问答/不成立则不改盘。不泄露完整解；用户指令 vs 推导分开。
- **结果落地**：P0 推荐“新盘面卡”（每步回一张新卡，旧卡留历史可回溯，与 vibe proof 每步回卡同构；免双向 live 同步）；侧栏/current-card 镜像写，刷新可见；原地更新/实时同步列为 P1 备选。
- **快思考（本地）**：`llm/stream` 拦截用户回合（同 sokonanoda/chess 骨架），只吃精确命令 + 已启用配方/脚本；未命中/工具续步/辅助调用一律回落主模型；会话开关；`sudoku_fast_think` 工具（status/explain/log/recipes/suggest/propose/approve/rollback/selftest）+ `/fast` `/selftest` `/manifest`。首批内置：全标候选、清理失效候选、填 rXcY=Z、删除所选候选、撤销/回到上一步；第二批：下一步/提示、检查、记录、回溯。**（2026-12-21 落地：首批 + 下一步/检查已接入；`/sudoku-fast-think` 为会话开关；`记录`/`回溯` 与 P2 自进化/`suggest`/`propose` 等仍待做。）**
- **自进化（新增）**：`apply`/快路径/只读问答/反馈 → `traces.jsonl` → 聚类（重复说法/技巧 + 稳定 ops）→ 建议 → 生成 recipe（声明式）或技巧脚本（如三剑鱼/三数对，基于当前 `state+selection` 重算，不硬编码历史 ops）+ 回放测试/反例 → **用户明确说“固化/记住”才启用** → 监控命中/负反馈（“不对/撤销”超阈值自动禁用/回滚）；脚本沙箱无网络/无 fs/超时；轨迹/脚本只存本机 `~/.dsh/state`，不自动入仓。
- **需求 × 相同/不同**：同的是“卡片即状态、显式入口、快路径保守拦截、真判据才改状态、自由文本归主模型、用户目录、可观测/自检”；不同的是“输入=选区引用+自由文本（非卡片内单步）、状态=二维盘面+手改共存、判据=规则校验/求解器（非 Lean 内核）、输出=新盘面卡、用户指令≠逻辑推导、技巧脚本、解泄露约束、并发/UI 不变量”；自进化为 proof/chess 都没有的新增项。逐项对照见文档 §3。
- **待拍板**（文档 §6）：结果落地 A 新卡（推荐）/B 原地；选区 tag 格式与触发（推荐 `[cells@Mefr#stateId]`、多选≥2 自动、不自动发送）；快思考默认开/关与拦截范围；固化审批（推荐用户明确确认）；“直接做完/完整解”边界；`三剑鱼/三数对` 具体指代与首批技巧；vibe 主战场卡片 vs 侧栏；轨迹/脚本留存与导出。

### 当前在线状态（切换后）

- `current-card.json` + `sidebar.json`/`sidebar-session-06257597-…json` 已切到 **Mefr 初始盘**（`seed/Mefr.json`，`stateId f66219f4`，`variant:"classic"`，23 给定、3×3 宫、无 clues）；**刷新页面**后右侧栏「数独」即显示 Mefr 初始盘。
- 同时把初始盘写为基线记录 **`@Mefr#f66219f4:record`**（快照 `snapshots/f66219f4.json`、`latest.json`、`history.jsonl`）；在此之后点 `记录/分析/提示` 的 tag 形如 `@Mefr#<stateId>:<purpose>`，自动回溯只在 Mefr 内选最近无错快照。
- 之前的 MaEw 完成盘仍在 `@MaEw#07eaa7b5:record`（`snapshots/07eaa7b5.json`；81/81、55 边界、9 色各 9 格）。要回到 MaEw 完成盘：`sudoku_board({"action":"backtrack","id":"@MaEw#07eaa7b5:record"})`（或直接在消息里给该 tag），刷新页面即可；旧 MaEw 其它基线/逻辑链数据均未删除。
- 旧打开的页面若还心跳旧状态，刷新即可让右侧栏载入 `current-card` 的 Mefr 初始盘。
