# ALS XY-Wing notation（`als` 注解层）

> 2026-12-21 晚；2026-12-22 晨补 **`ALS` 工具页签**（与 填数/双色 并行：`隐藏/显示` + `A/B/C/X/Y/Z/目标` 逐层显隐；有 `als` 记号的盘才出现，快捷键 `A`；图例回到只读并随层变暗/收起）。回答用户：「将 HoDoKu 的 ALS XY-Wings 作为提示，但是要设计对应的 notation 了，目前的插件的 notation 不够适合表达 ALS XY-Wings」；随后用户问「als 记号卡能隐藏吗？…加个隐藏标记的功能，应该 A B C 指定啥的吧」，第一版做成图例 chip 开关后用户纠偏：「我的意思是做成和『填数』『双色』并行的工具不行吗」「名字就叫 ALS」。
>
> 结论：插件新增独立注解层 **`als`（ALS 翼记号）**，用「A/B/C 组框 + X/Y 受限公共候选金框徽标 + Z 红框 + 目标格红框/叉删/幽灵数字 + 图例」表达 ALS XY-Wing；它不改变 `stateId`，与 `links` / `candColors` / `twoNets` / `fills` 正交，由 `sudoku_board apply` 的 `{op:"als",notation}` 写入。首个实例应用在 `71064506` 的 HoDoKu 下一步：删 `r4c3:7`、`r4c3:8`，新卡 `@Mefr#dca55633`（已落地并镜像到 current-card/live）。视觉证据见 `artifacts/ui-card/classic-mefr-als-notation-760.png`、`classic-mefr-als-notation-420.png`、`classic-mefr-als-dark-760.png`、`classic-mefr-als-sidebar-760.png`、`classic-mefr-als-sidebar-420.png`。

## 1. 为什么现有 notation 不够

| 现有层 | 能表达 | 对 ALS XY-Wing 的缺口 |
|---|---|---|
| `links` | 候选到候选的强/弱链（同格两候选、同数 peer 共轭） | ALS 是 **N 格 N+1 候选的集合**，不是单条候选链；HoDoKu 的 `X=5`、`Y=9` 是 **A–C / B–C 两组之间的受限公共候选**（两端各是一个 ALS 组内候选），`Z=7,8` 是 A∩B 的公共候选，且要表达「目标格看见 A/B 中**全部** Z 出现」；links 画不出「组」、没有组字母、没有 Z 语义，也没有删数/矛盾说明。 |
| `candColors` | 候选级背景色方框（含 `white` 双值白框） | 只能给单个候选上色：没有组框/组字母、没有 X/Y/Z 语义、没有目标格/删除线/幽灵；而 `white` 已被 双值 占用、颜色被 候选色/双色 占用，再借色会与现有工具冲突。 |
| `twoNets` | 强关系连通分量双色网（A/B 交替） | 是 BFS 强连通分量，不是「ALS A、B、C + 两个受限公共候选 + Z 删数」；不能表达 Z 的「看见全部出现」与目标格。 |
| `fills` / `colors` | 整格填色 | 属于盘面状态（进 `stateId`；混沌里还是规则声明）、会盖掉候选且不可带语义；ALS 是提示注解，不能进哈希。 |
| `legend` / `notes` | 静态卡片说明 | 是卡片字段，不由 apply/快照携带；无法随 ALS 数据自动生成组/RC/Z/删数/矛盾说明。 |

因此新增 **`als` 注解层 + 专用 SVG 记号 + 动态图例**；不往已有工具里硬塞语义（工具条保持 7/8 页签不变，ALS 记号是 hint/agent 写出的注解，不是手动画的工具）。

## 2. 数据层：`als`

### 2.1 Schema

`als` 是数组（通常 1 条；最多 4 条，可并存多个 ALS XY-Wing 记号），也可在卡片里写单个对象（客户端归一化成数组）：

```json
"als": [{
  "type": "als-xy-wing",
  "groups": {
    "A": { "cells": ["r4c1","r4c4","r4c6","r4c8"], "digits": [1,2,5,7,8] },
    "B": { "cells": ["r1c3","r3c3","r5c3","r6c3","r8c3","r9c3"], "digits": [2,3,5,6,7,8,9] },
    "C": { "cells": ["r2c1","r2c2","r2c4","r2c7","r2c8","r2c9"], "digits": [2,3,4,5,6,7,9] }
  },
  "rc": [
    { "id": "X", "digit": 5, "between": ["A","C"] },
    { "id": "Y", "digit": 9, "between": ["B","C"] }
  ],
  "z": [7,8],
  "targets": [{ "cell": "r4c3", "digits": [7,8] }]
}]
```

字段与语义（与 HoDoKu 的对应）：

- `groups.A/B/C`：三个 ALS，**A、B 是翼，C 是枢纽**（HoDoKu 的 `A/B/C`）。
  - `cells`：行序排序、去重、合法 `rNcM`；`digits`：升序、去重、1–9。
  - **N 格 N+1 候选**；`digits` 必须等于这些格**当前候选的并集**（写记号时校验，见 §2.2）。
  - A/B/C 两两不相交（overlap 的 ALS 无法用单色组框/字母表达；Host 拒绝）。
- `rc`：恰两条，`X` 连 **A–C**、`Y` 连 **B–C**（`between` 默认即 `["A","C"]` / `["B","C"]`；写别的组合会被拒绝）。
  - `digit` ∈ 两侧组的 `digits`；X、Y 数字不同。
  - **受限公共候选（restricted common）** 的语义：该数字在两侧组中的**每一处出现**两两互见（同行/列/宫；混沌为完整同色组）；Host 校验。出现格由当前候选推导（`cells ∈ 组 && 候选含 digit`），不单独存，渲染与图例都从当前候选算。
- `z`：**A∩B 的公共候选**里要删的数字（排除 X/Y 的数字）；非空、升序、去重；每个 z 数字在 A、B 都至少出现一次（当前候选）。注意：HoDoKu 的 `Z` 只列「有实际删数」的公共候选；`71064506` 的 A∩B 还共有 `2`，但 `r4c3:2` 已在用户候选里被删，所以 HoDoKu 输出 `Z=7,8`；full 候选下会是 `Z=2,7,8`（见 §5）。
- `targets`：`[{cell,digits}]`，每个 `digit` ⊆ `z`；`cell` 在 A/B 之外（**允许在 C**，对应 HoDoKu "in an ALS-XY candidates may be eliminated from ALS c"）；目标格必须**看见该数字在 A 与 B 中的每一处出现**（同一行/列/宫或同格；混沌：完整同色组/同格）。目标候选允许已经不存在（`removeCandidates` 先执行或此前已删），此时仍保留记号并渲染幽灵叉删——这样「先删候选再加记号」与「先加记号再删」都成立、提示删除后记号不消失。
- 客户端（`client.js` `normalizeEditorAls`）做结构归一化（容错：非法项丢弃）；Host `apply`（`lib/vibe-ops.mjs` `normalizeAlsForWork`）额外做**盘面一致性 + 逻辑健全性**强校验，任一不满足则 `ok:false` 且不落盘（错误带 `ops[i].notation…` 位置）。

### 2.2 Host 校验清单（`apply` 时）

`{op:"als", notation}`：

1. `type` 缺省或 `"als-xy-wing"`；`groups` 含 A/B/C。
2. 每组 `cells` 非空、均为合法空格（不能已填）、有候选标记；`digits` = 这些格当前候选并集；`|digits| = |cells| + 1`。
3. A/B/C 两两不相交。
4. `rc` 恰 X、Y；X 只连 A–C、Y 只连 B–C；数字 ∈ 两侧组 `digits`；X≠Y；两侧都至少有一处出现；两侧出现的所有格两两互见（`peersOf`）。
5. `z` 非空、⊆ A∩B 的 `digits`、不含 X/Y 数字；每个 z 数字在 A、B 都出现。
6. `targets` 非空；目标格合法、未填、不在 A/B（在 C 可以）；digits 非空、⊆ `z`；对每个目标数字，目标格看见 A、B 中该数字全部出现。
7. 通过后规范化并按 `[type, groups A/B/C, rc X/Y, z, targets]` 排序存入 `state.als`。

其它相关 op：

- `{op:"clearAls"}`：清空 `als`（注解变化 → `changed:true` → 出新卡；`stateId` 不变）。
- `{op:"clearTwoNets"}`、`{op:"clearFills"}`：本次为出干净提示卡新增；分别清 `twoNets` / 81 格填色（含 `colors`）。
- `{op:"als", notation}` 为**整体替换**（`notation` 可传对象或数组）；多次给则最后一次生效。
- 记号是注解：**不进 `stateId`**（`computeState` / `stateHashInput` 不含 `als`）；但进 `annotationsSignature` → 只改 `als` 也会被判 `edited`、也返回新卡；进 `snapshot` / `current-card` / `live` / `reference` / draft；`stateSignature` 含 `als`（reference 去重时不会把不同 ALS 注解误判为同一状态）；**不随目标候选删除而 prune**（`pruneEditorAnnotations` / `pruneWorkAnnotations` 只处理 links/candColors；ALS 是 hint，删掉目标候选后仍要显示幽灵）。
- `snapshotToCard` / `buildLiveStateFromSnapshot` / `createEditorState` / `editorToModel` / `normalizeEditorState` / `makeSnapshot` / `applyEditorAction` 全部透传 `als`。

### 2.3 HoDoKu → `als` 自动生成

`scripts/solvers/hodoku/java/HodokuNext.java` 在 `type == SolutionType.ALS_XY_WING` 时多输出 `als` 字段（`alsNotation(st)`）；`next-step.mjs --json` 原样带出，`--text` 增加一行 `als-notation:`；`candidates.mjs` 的 HoDoKu 候选（`--json` 的 `als` 字段 / 人读输出）也带出。

映射（读 HoDoKu `AlsSolver.getAlsXYWingInt` 源码确认）：

| HoDoKu SolutionStep | `als` |
|---|---|
| `getAlses()[0..2]`（添加顺序 a,b,c） | `groups.A/B/C`（`indices`→cells，`candidates`→digits） |
| `getEndoFins()`（RC 数字在两侧组的全部出现） | 按数字归类：只出现在 A、C 两组 → **X**；只出现在 B、C 两组 → **Y**；`rc:[{id,digit,between:[wing,"C"]}]`。出现格在渲染/图例时由当前候选推导，不写入 JSON。 |
| `getFins()` 的不同数字 | `z` |
| `getCandidatesToDelete()` 按格归并 | `targets` |
| `getRestrictedCommons()` | **不可用**：HoDoKu 的 ALS XY-Wing 步骤不往 `restrictedCommons` 写 RC（只有 ALS-XZ/Chain/Death Blossom 写）；RC 从 `endoFins` 反推。 |

`getAlses().size() !== 3`、endoFin 数字连接到意外组合、同一侧多个 RC（双 RC 连接）、缺 X/Y、`z` 或删数为空、删数不在 `fins` 等情况 → 输出 `{"supported":false,"reason":"…"}`（不硬编一个不合法记号；Host 也会再校验一次）。

本盘面输出（`--ref 71064506 --mode user`）：

```
Almost Locked Set XY-Wing: A=r4c1468 {12578}, B=r135689c3 {2356789}, C=r2c124789 {2345679}, X,Y=5,9, Z=7,8 => r4c3<>7, r4c3<>8
```

→ 与 §2.1 JSON 完全一致（`X=5` A–C：r4c4:5 ↔ r2c4:5；`Y=9` B–C：r1c3:9 ↔ r2c2:9）。

`test/fixtures/als-xy-wing-mefr.json` 是已删 `r4c3:7,8` 的卡片 fixture（stateId `dca55633`，无 fills），用于测试与 ui-check；`test/vibe.test.mjs` 从它反推「删前」状态（`71064506`）并测试 `apply`。

## 3. 视觉记号

核心原则：**组 = 框 + 色 + 字母；RC/Z = 候选级小框 + 色；删数 = 目标格框 + 叉删/幽灵；图例把整步逻辑讲完**。颜色 + 字母双编码（不只靠颜色）；A/B/C 组框在候选下层（水印在数字后面），候选环/徽标/目标框/幽灵在候选上层；字号/线宽在 760/420 卡片、右侧栏与暗色下都保持可读。

| 元素 | 角色色（浅 / 暗） | 画法 | data 属性（测试/调试） |
|---|---|---|---|
| **A 组** | 蓝 `#1d4ed8` / `#93c5fd` | 组内空格：内缩 2.4px 圆角框（2.4px 描边 + 约 11%/17% 淡底）+ 中央 32px 半透明大写 `A` 水印（画在候选之前） | `data-sb-als-group="A"`、`data-sb-als-cell`、`data-sb-als-group-label` |
| **B 组** | 绿 `#15803d` / `#86efac` | 同上，字母 `B` | 同上 |
| **C 组** | 紫 `#7e22ce` / `#d8b4fe` | 同上，字母 `C`（枢纽；与 A/B 不同色） | 同上 |
| **X/Y 受限公共候选** | 金 `#b45309` / `#fbbf24` | 每处出现候选：22×22 金框（浅金底）+ 右上角**实心金徽标**（11.6px，白字 `X`/`Y`）压在框角；不画跨盘连线（避免穿过已填格/候选，关系由图例两端格与同字母徽标表达） | 框：`data-sb-als-rc="X"`、`data-sb-als-rc-candidate="r4c4:5"`、`data-sb-als-rc-group="A"`；徽标：`data-sb-als-rc-tag="X"`；徽标字：`data-sb-als-rc-tag-text` |
| **Z 候选（A∪B）** | 红 `#b91c1c` / `#fca5a5` | A、B 中所有 z 数字候选：20×20 红框（浅红底，2.2px）；**不加 Z 字母**（图例写「红框 · Z=…」，避免 10 个小字挤在盘面上）；10 处 Z 会有 10 个红框，这也是「目标格要看见全部 Z」的直观依据 | `data-sb-als-z="7"`、`data-sb-als-z-candidate="r5c3:7"`、`data-sb-als-z-group` |
| **目标格** | 红 `#dc2626` / `#f87171` | 整格红框（内缩 2、3px、约 7%/14% 淡红底）；目标候选**仍在**：20×20 红框 + 半透明红底 + 重绘红色粗字 + 对角删除线；目标候选**已删**：原位画虚线红框 + 半透明红色「幽灵数字」+ 删除线（提示应用后仍看得到删的是哪两个数） | 目标格：`data-sb-als-target="r4c3"`；每候选：`data-sb-als-target-digit="7"`、`data-sb-als-target-state="present"|"ghost"`；幽灵字：`data-sb-als-target-ghost="7"`；仍在的红字：`data-sb-als-target-glyph="7"`；删除线：`data-sb-als-target-strike="r4c3:7"` |

### 3.1 ALS 工具页签（`data-sb-tool="als"`，与 填数/候选/着色/高亮/链/候选色/双色 并行）＋只读图例

**设计（2026-12-22 晨，两轮）**：第一版把图例 chip 做成开关；用户纠偏：「我的意思是做成和『填数』『双色』并行的工具不行吗」「名字就叫 ALS」。最终版：**工具条新增 `ALS` 页签**（与 双色 并排，位于其后），点它后选项行就是 ALS 标记开关；棋盘下图例**回到只读**（只显示、不点击），随层显隐变暗/收起。

- **页签出现条件**：仅当盘面有 `als` 记号（`alsCount > 0`）时出现（`ALS` 加在 双色 之后；经典盘 7→8 个页签；无 `als` 的普通盘**不变**，不出现空工具；MaEw 仍 8 个）。快捷键 **`A`**（`TOOL_KEY_MAP.a='als'`；`aria-keyshortcuts="A"`；有 ALS 时提示行 `快捷键 Q/W/E/H/L/K/T/A 切工具`，无 ALS 不出现 A）。默认工具仍是 候选（不自动切）；`mode` 为 `als` 时 1–9/0/退格等不作用（仅选项按钮与 A 切换/工具条通用键）。`als` 被清空时若正停在 ALS 页签自动回默认工具。
- **选项行（9 个，`data-sb-option`）**：`als:hide`（`隐藏` / 全隐时变 `显示`；`aria-pressed` = 全隐）＋ `als:A`、`als:B`、`als:C`、`als:X`、`als:Y`、`als:Z`、`als:target`（标签 `A B C X Y Z 目标`；`aria-pressed` = 该层开启）＋ **`als:clear`（`清除`）**。侧栏 420：9 个 → 5 列 × 2 行（`data-sb-options-cols="5"`，固定 86px，切工具棋盘不跳）；卡 760/420：flex-wrap 内；不溢出。
- **`清除`（2026-12-22 加；用户「ALS加上清除按钮」）**：`clearButton('清除','als:clear', alsCount===0, onClearAls)`；效果 = `editor.als = []`（**只**删 ALS 标注层：A/B/C 框/水印、X/Y 金框/徽标、Z 红环、目标框/幽灵/删除线、图例；**不动**候选/填数/候选色/链/双色/假设记录）。`ALS` 页签随之消失（回到 7 页签；若正停在 `als` 页签自动回默认 候选）；`alsLayers` 重置全显；`edited` 变 true（注解签名变，`stateId` 不变）；反馈「已清除 ALS 标注（…）；候选色/链/双色/填数未动；可用「重做」还原」；`重做`（两步）可还原原卡自带的 ALS。`清除` 立即生效、无单独撤销。说明文档：[`als-tool-guide.md`](als-tool-guide.md)。
- **各层语义**（与 §3 视觉一致）：
  - **A / B / C**：该 ALS 组的格子框 + 水印 + **该组里的 X/Y/Z 候选标记**（A 关 → A 的 4 格、A 侧 X `r4c4:5`、A 的 4 个 Z 红环全消失；B 关 → B 的 6 格、B 侧 Y `r1c3:9`、B 的 6 个 Z 红环消失；C 关 → C 的 6 格、C 侧 X `r2c4:5` 与 Y `r2c2:9` 消失；A/B 的 X/Y、Z 保留）。
  - **X / Y**：该 RC 的金框+徽标两侧一起（X 关 → 只隐藏 `r4c4:5`、`r2c4:5`；Y 关 → 只隐藏 `r1c3:9`、`r2c2:9`）；可只关 X 留 Y。
  - **Z**：A、B 中所有 Z 红环（10 个）。
  - **目标**：目标格红框 + 目标候选（幽灵/红字/删除线）。
  - **隐藏 / 显示**：全 7 层 off / on。部分隐藏时仍显示 `隐藏`（点它 = 全部隐藏）；全隐时变 `显示`（pressed），点它 = 全部恢复。
- **“全隐”判定按实际能画出的记号**：X/Y/Z 只画在 A/B/C 组内，目标层独立。`alsMarksVisible(layers) = A||B||C||target`；`A=B=C=target=off`（即使 X/Y/Z 层开关还亮）即全隐 → `隐藏` 变 `显示`（pressed）+ 图例收成只读提示行。**归一化**：在 `handleAlsToggleLayer` 里，若某次切换后 `!alsMarksVisible(next)`（例如 A/B/C 全关后最后关掉目标），直接把 7 层全置 off，使 `显示` pressed 且 A/B/C/X/Y/Z/目标 选项全部 unpressed（不会出现“全隐但 X/Y/Z 还按着”）；点 `显示` 全置 on。
- **动态说明（工具条 note）**：默认 `ALS：点 A/B/C 显隐该组（格子框/水印 + 该组里的金/红标记）；X/Y 金框、Z 红框、目标红框/幽灵可独立开关；「隐藏」全部隐藏；「清除」删 ALS 标注（不动候选色/链/双色/填数）；显隐只影响显示、不改盘/快照/stateId`；部分隐藏 `ALS：已隐藏 A 组、目标；…；「清除」删 ALS 标注；显隐只影响显示、不改盘/快照`；全隐 `ALS：标记已隐藏（全部层关闭，盘面只剩候选）；点「显示」恢复全部；「清除」删 ALS 标注（不动其它）；显隐只影响显示、不改盘/快照/stateId`。卡片/浮层工具条 note 与侧栏 note 行同源。
- **图例只读（`renderAlsLegend`）**：不再有按钮/`隐藏标记`；每个层 chip 在层关闭时变半透明（`opacity .42`）并带 `data-sb-als-legend-layer="A|B|C|X|Y|Z|target"`、`data-sb-als-legend-on="true|false"`（effective：A/B/C 看本层；X 看 X 层且 A/C 至少一组开；Y 看 Y 层且 B/C 至少一组开；Z 看 Z 层且 A/B 至少一组开；target 看 target 层）。全隐时图例收成一条只读行：`ALS XY-Wing · 标记已隐藏（在「ALS」页签点「显示」恢复）`（根节点 `data-sb-als-hidden="true"`；`data-sb-als-legend-group/rc/z/target/why` 均不渲染；无任何按钮）。
- **仅视图层**：`alsLayers` 在 BoardCard 内存里，不进 draft / snapshot / current-card / live / reference，不改 `stateId`、不产生「已改」、不影响候选数/填数/命中/工具条/选区/置顶缩放；刷新、新卡、新挂载默认全显示。`重做` 重置为全显示；`als` 被清空时也重置。`隐藏` 后卡片/侧栏图例收成一行（盘面变大）；动画无。
- **置顶浮层**：沿用当前 `alsLayers` 画盘面；编辑时工具条同样有 `ALS` 页签与 9 个选项（选中格后才能看到工具条），无图例。触屏下工具条选项沿用既有尺寸（卡片紧凑 / 侧栏 40px 高），不再额外给图例加按钮。

图例行结构（展开态，只读）：

1. **`ALS XY-Wing`** + 三个组 chip：`A r4c1468 {12578}`、`B r135689c3 {2356789}`、`C r2c124789 {2345679}`（HoDoKu 紧凑格写法：同行为 `r4c1468`，同列为 `r135689c3`，否则逗号列表；色块字母 + 文本）。
2. 金 `X` chip：`X=5 A–C 受限公共候选（r4c4 ↔ r2c4）`；金 `Y` chip：`Y=9 B–C 受限公共候选（r1c3 ↔ r2c2）`（出现格由当前候选推导；`↔` 表示互见）。红 `Z` chip：`Z=7,8 红框 · A∩B 公共候选（r4c3 看见 A/B 中全部 Z）`。红 `⇒` chip：`删 r4c3:7、r4c3:8`。
3. 矛盾说明：`若 r4c3 的 Z 为真 ⇒ Z 不在 A、B ⇒ A 必含 X（5）、B 必含 Y（9）⇒ C 同时缺 X、Y（ALS 只能缺 1 个候选）⇒ 矛盾`。

data 属性：图例 `data-sb-als-legend-row="groups"|"links"`、`data-sb-als-legend-title`、`data-sb-als-legend-group="A"`、`data-sb-als-legend-rc="X"`、`data-sb-als-legend-z`、`data-sb-als-legend-target`、`data-sb-als-legend-why`、`data-sb-als-legend-layer`、`data-sb-als-legend-on`、根 `data-sb-als-hidden="true"`（仅全隐提示行）、`data-sb-als-hidden-note`；工具条选项 `data-sb-option="als:hide|als:A|als:B|als:C|als:X|als:Y|als:Z|als:target"`、`aria-pressed`、页签 `data-sb-tool="als"`、`aria-keyshortcuts="A"`。

### 3.2 分层与共存

- 组底色/组框/水印在候选数字**之前**进入 overlay；RC/Z/目标在候选**之后**进入（不会被候选字/既有候选框盖住）；`links` 若同时存在画在 ALS 之后（提示卡默认清掉旧链/旧双色/旧候选色）。
- ALS 只读 `model.candidates` 推导 RC/Z 出现格；目标格幽灵不依赖候选存在。候选被用户后续编辑删掉时，Z/RC 出现格随之减少（记号变旧；不会被自动清除——见 §4 限制）。
- 高亮/选择/多选/工具条/候选命中完全不受影响（overlay 不拦截指针；候选 hit rect 仍在；`data-sb-als-*` 都是 `pointer-events:none` 的绘制节点）。
- 顶栏 `编号 Mefr`、`@Mefr#dca55633` 与 `记录/分析/提示` 按钮照常；快照/草稿/侧栏 live 携带 `als`；`重做` 回到卡片 base（若 base 有 `als` 则保留；要清空用 `apply {op:"clearAls"}` 或新 hint）。
- 标记显隐（`alsLayers`）与上述数据层正交：**不进入** `annotationsSignature` / `edited` / `stateId` / 快照 / 草稿；切换 ALS 页签/点选项不改盘、不抢选区（工具条按钮在 `figure` 内）；卡片/侧栏/置顶浮层共用同一套 `ALS` 选项控件与显隐状态（各自 BoardCard 内存态）。

## 4. 提示卡流程与限制

**干净提示卡**（`71064506` 实例，`sudoku_board apply` 一次完成）：

```json
{
  "base": "@Mefr#d23164c4:record",
  "ops": [
    {"op":"clearFills"}, {"op":"clearLinks"}, {"op":"clearCandColors"},
    {"op":"clearTwoNets"}, {"op":"clearAls"},
    {"op":"removeCandidates","cells":["r4c3"],"digits":[7,8]},
    {"op":"als","notation":{ "...": "§2.1" }}
  ],
  "meta": {"intent":"hint","technique":"als-xy-wing","source":"hodoku","label":"ALS XY-Wing（HoDoKu）","selection":["r4c3"]}
}
```

结果：`stateId` `d23164c4` → **`dca55633`**（候选 146→144；fills 清零；links/candColors/twoNets 清空；`als` 写入；`undoStateId: d23164c4`）；`baseStateId` 记录 `d23164c4`（旧卡/旧注解仍在历史与 `references/d23164c4.json`，可 `apply base=undoStateId ops:[{op:"restore"}]` 回退）。

**为什么同时删候选**：`r4c3:7,8` 的删除让 `stateId` 变化，新状态在 reference/live/current-card 中独立可寻址且撤销可靠；同时目标格渲染幽灵 `×7 ×8`，即使删了也完整展示「删什么、为什么」。若只要「只标注不删」，去掉 `removeCandidates` 即可（`als` 单独也会 `changed:true` 出新卡；但 `stateId` 不变——若 base 没有 key snapshot，undo 的 `undoStateId` 会与新状态同 id，旧注解版需从旧卡/快照恢复；因此提示卡建议与删数一起落）。

**旧注解处理**：`71064506` 上原本有旧链填色 3 格（lime/yellow）、8 条 links、67 个双值白框（candColors white）、2 个双色网（twoNets）；提示卡清空这些旧层，只留 `als` + 候选，避免蓝/橙/绿/品红双色网、白框与 A/B/C 组色、金/红框互相干扰（旧卡 `d23164c4` 仍保留全部旧注解，可随时回看/恢复）。清掉的白框可在新卡按 `B`（双值）重新生成。

**限制 / 未做**：

- 记号来源：agent/工具脚本 `apply op als`；**经典盘 UI 构建器**（2026-12-22 下午新增，见 §8）：`ALS` 页签在经典盘常驻——无 `als` 记号时是构建器（只选 A/B/C 三组格子 → 自动 digits/X/Y/Z/目标并画出；草稿预览 `data-sb-als-draft-*`、不进数据）；有记号时是显隐/清除视图（`隐藏/显示` + `A/B/C/X/Y/Z/目标` + `清除`，见 §3.1）。混沌盘仍只在带 `als` 记号时出现 `ALS` 页签（只显隐/清除）。也可用 `apply {op:"clearAls"}`（或新提示整体替换；最多并存 4 条）。用法图解：[`als-tool-guide.md`](als-tool-guide.md)。
- **经典盘 `ALS` 页签常驻**（8 页签；快捷键 `A` 始终可用）：空盘/清除后 = 构建器（6 选项：`A 组/B 组/C 组/生成/清空/取消`，数字键 1–6；点格加入/移出当前组）；有记号且不在构建 = 9 个显隐/清除选项。混沌盘保持条件出现（有记号 8→9 页签）。
- 用户编辑候选/填数后记号不会自动 prune/更新（不同于 links/candColors）：它是提示注解，目标幽灵必须保留；RC/Z 出现格按当前候选实时推导，旧记号可能变旧 → 重新 `apply` 或 `clearAls`。
- 置顶浮层不显示图例；选中格编辑时工具条同样有 `ALS` 页签与 9 个选项（沿用当前 `alsLayers` 显隐；要开关也可滚回卡片/侧栏）。右侧栏显示 ALS 页签与只读图例（760/420 已验证不溢出；420 侧栏带完整图例时盘面约 230px 宽仍可用；在 `ALS` 页签点 `隐藏` 后图例收成一条提示行，盘面会变大；若嫌小也可展开卡片/放大浮层）。图例只读、无按钮，所以没有触屏按钮尺寸问题；工具条选项沿用既有尺寸（侧栏 40px 高 / 卡片紧凑）。
- 仅支持单 RC 的 ALS XY-Wing（X 一条 A–C、Y 一条 B–C；每侧单数字）；双 RC 连接、ALS-XZ、ALS Chain 等映射为 `supported:false`，留给后续扩展（数据层 `type` 可扩展）。
- 与 `links`/`candColors`/`twoNets` 同存时视觉上可能拥挤（ALS 不做冲突规避；提示卡默认清旧层）；`stateId` 仍不含 `als`。

## 5. `71064506` 逻辑核对（用户候选）

- A = `r4c1,r4c4,r4c6,r4c8`（4 格）候选并集 `{1,2,5,7,8}` = 5 = N+1，且 `r4c4` 是 5 在 A 的唯一位置。
- B = `r1c3,r3c3,r5c3,r6c3,r8c3,r9c3`（6 格）并集 `{2,3,5,6,7,8,9}` = 7；`r1c3` 是 9 在 B 的唯一位置。
- C = `r2c1,r2c2,r2c4,r2c7,r2c8,r2c9`（6 格）并集 `{2,3,4,5,6,7,9}` = 7；`r2c4` 是 5 在 C 的唯一位置、`r2c2` 是 9 在 C 的唯一位置。
- X=5（A–C）：A 侧 `r4c4:5`、C 侧 `r2c4:5`，同列 4 互见 ⇒ restricted；Y=9（B–C）：B 侧 `r1c3:9`、C 侧 `r2c2:9`，同宫 1 互见 ⇒ restricted。
- Z=7：A `r4c1:7,r4c6:7`；B `r3c3:7,r5c3:7`；目标 `r4c3` 同行看见前者、同列看见后者。Z=8：A `r4c1:8,r4c8:8`；B `r1c3:8,r3c3:8,r6c3:8,r8c3:8`；同样全被 `r4c3` 看见。
- 证明：若 `r4c3` 的 Z（7 或 8）为真 ⇒ Z 不能在 A/B 任何出现格（都被 `r4c3` 看见）⇒ A 只剩 4 个候选填 4 格，必含 5（X）⇒ `r4c4=5` ⇒ C 的 `r2c4:5` 假；B 只剩 6 个候选填 6 格，必含 9（Y）⇒ `r1c3=9` ⇒ C 的 `r2c2:9` 假；C 原本 6 格 7 候选，同时缺 5、9 ⇒ 只剩 5 个候选填 6 格 ⇒ 矛盾。故 `r4c3≠7`、`r4c3≠8`。
- 为什么 Z 不含 2：A∩B 还有 2（A：`r4c1:2,r4c4:2`；B：`r1c3:2,r6c3:2,r8c3:2,r9c3:2`），目标 `r4c3` 也看见全部，但 `r4c3:2` 在用户候选里已被删，没有可删对象；HoDoKu 的 `Z` 只列有实际删数的数字，所以 `Z=7,8`。full 候选下 `r4c3:2` 存在 → `Z=2,7,8`，删 `r4c3:2,7,8`；Host 校验接受 `z:[2,7,8]` + `targets:[{r4c3,[2,7,8]}]`（`r4c3:2` 渲染为幽灵，`test/vibe.test.mjs` 有断言）。

## 6. 代码落点 / 测试 / 验证

**Client（`dsh/plugins/sudoku-board/client.js`）**：`ALS_STYLE`/`ALS_GROUP_IDS`/`ALS_LAYER_KEYS`、`alsAllLayers`/`normalizeAlsLayers`/`alsAnyLayerVisible`/`alsMarksVisible`、`normalizeEditorAls`/`cloneAls`/`compactCells`/`alsOccurrenceCells`/`alsEliminationPairs`、`parseSpec`（`als`）、`createEditorState`/`applyEditorAction`/`editorToModel`/`normalizeEditorState`/`makeSnapshot`/`annotationsSignature`、`renderBoardSvg` 的 ALS 背景/前景两段（`opts.alsLayers` 逐层过滤；缺省=全显）、`renderAlsLegend`（只读图例：层关变半透明 `data-sb-als-legend-layer/on`；effective 判定；全隐只读提示行 `data-sb-als-hidden`）、`TOOL_SHORTCUTS` + `ALS_TOOL_DEF=['als','ALS','A']` + `TOOL_KEY_MAP.a='als'`、`renderEditorToolbar`（`alsCount>0` 时在 双色 后加 `ALS` 页签；`mode==='als'` 8 选项 `als:hide|als:A..C|als:X..Z|als:target` + 动态 note + `/A` 提示）、BoardCard（`alsLayers` 内存态、`handleAlsToggleLayer`（无可画记号时归一化全 off）/`handleAlsHideAll`/`handleAlsShowAll`、`changeMode`/effect/key 对 `als` 的守卫、`重做`/`als` 清空时重置；工具条/置顶透传）、导出 `normalizeEditorAls, cloneAls, compactCells, alsOccurrenceCells, alsEliminationPairs, alsRoleColor, ALS_GROUP_IDS, ALS_LAYER_KEYS, alsAllLayers, normalizeAlsLayers, alsAnyLayerVisible, alsMarksVisible, renderAlsLegend`。

**Host（`index.js`）**：`stateSignature` keys 加 `als`；`snapshotToCard` / `buildLiveStateFromSnapshot` 带 `als`；工具描述 / `GUIDE` / ops schema 文案（`als`, `clearAls`, `clearTwoNets`, `clearFills`；ALS notation 段落）。

**`lib/vibe-ops.mjs`**：`cloneWork.als`、`buildState`、`diff.als`/`diff.twoNets`、`changes`（`ALS 标注：als-xy-wing（4/6/6 格；X=5 Y=9；Z=7,8 → 删 r4c3:7/8）`、`清除 ALS 标注`、`清除双色网`）、`normalizeAlsForWork`（§2.2 校验）、ops `als`/`clearAls`/`clearTwoNets`/`clearFills`、supported 列表、`__test.normalizeAlsForWork`。

**`lint.mjs`**：`KNOWN_KEYS` 加 `twoNets`、`als`（card 可携带；不做盘面强校验——由 Host apply 校验）。

**HoDoKu harness**：`scripts/solvers/hodoku/java/HodokuNext.java`（`alsNotation`）、`next-step.mjs`（`--text` 的 `als-notation:` 行）、`candidates.mjs`（`als` 字段 + 人读 `ALS notation:` 行）。

**测试**：

- `test/classic.test.mjs`：ALS 数据/归一化（单对象、非法项丢弃、类型/非 ALS/重叠/RC 组合/z/target 校验）；`compactCells`；注解不改 `stateId`、`annotationsSignature`/`edited`/snapshot/draft/`applyEditorAction`/`pruneEditorAnnotations` 保留；渲染 16 组框+水印、4 RC 环+徽标、10 Z 环、目标框 + 幽灵 ×7×8（已删）/红字+叉删（未删）、暗色配色、无 `als` 无节点；图例文本/属性/矛盾句；**ALS 工具（2026-12-22 晨）**：`ALS_LAYER_KEYS/alsAllLayers/normalizeAlsLayers/alsMarksVisible` 语义、`renderBoardSvg` 逐层过滤（默认=全显；A/B/C off 分别隐藏该组格 + 该侧 X/Y/Z；X/Y/Z/target 独立；组合过滤；全关 0 记号）；**只读图例**：无按钮、`data-sb-als-legend-layer/on` 的 effective 逻辑（A off → A 暗、X/Y/Z 仍亮；A+B off → Z 暗；A/B/C off → X/Y/Z 暗、target 亮；X 单独 off；target 单独 off）、全隐/`A=B=C=target off`（X/Y/Z 仍 on）→ compact 只读行、无 options 向后兼容；**工具栏 ALS 页签**：有 `alsCount` 时 tabs 8 个（7 + `ALS`，双色之后）、无 `alsCount` 仍 7 个且无 ALS 选项；ALS 8 选项键/标签/`aria-pressed`/回调；全隐 → `显示` pressed + 各层 unpressed + note `标记已隐藏`；部分隐藏 → 仍 `隐藏`、note 列 `已隐藏 A 组、目标`；`A=B=C=target off`（X/Y/Z on）→ `显示` pressed；侧栏 `data-sb-options-cols="5"`（8 项 5×2）；有 ALS 时提示 `Q/W/E/H/L/K/T/A`，无 ALS 时仍 `Q/W/E/H/L/K/T`。
- `test/vibe.test.mjs`：从 fixture 反推 `71064506`，保存带旧 fills/links/candColors/twoNets 的 `d23164c4`；`als` 单改（不改 stateId、出卡、`changes`、present 红字）；干净提示卡（clear 四层 + 删 `r4c3:7,8` + `als` → `dca55633`，`undoStateId d23164c4`，卡 fence 解析、幽灵渲染、reference/current-card/live/current 带 `als`）；非法记号拒绝（target 看不见、digits 不匹配、RC 组合、z 不在 A∩B、target 在 A、target digit 不在 z、X digit 9 不在 A/C）；full `Z=2,7,8` 合法且 3 幽灵；`clearAls`/`clearTwoNets`/`clearFills` 单独行为与 changes。
- `test/classic.test.mjs` 已有 + `npm test` 9 文件全过（2026-12-22 晨实跑）。
- **`ui-check --classic` → `PASS: 60/60 classic checks, 20 screenshots`**（2026-12-22 晨最终版：ALS notation 4 项/5 图不变；标记工具 2 项/3 图改为 `ALS` 工具页签版：`classic-mefr-als-hidden-760.png`、`classic-mefr-als-hide-groups-760.png`、`classic-mefr-als-hidden-420.png`；ALS 卡现在 8 个页签，非 ALS 经典卡仍 7 个，MaEw 仍 8 个）：
  - `classic ALS XY-Wing notation`（760）：标签 `@Mefr#dca55633`、23 给定 + 7 手填、144 候选、`r4c3` 仅 5/9；16 组框/16 水印字母（A4/B6/C6）；4 RC 环+徽标（X: r4c4:5 A, r2c4:5 C；Y: r1c3:9 B, r2c2:9 C）；10 Z 环（枚举全部候选）；目标框/幽灵 7,8/删除线；只读图例 3 组 + 2 RC + Z + 删数 + 矛盾句（无按钮）；独立几何偏差 <1.5px（组框居中格、RC 环居中候选、幽灵环居中幽灵字、目标框居中 r4c3）；层序（组框/水印在候选前，Z 环在候选后）；无横向溢出。截图 `classic-mefr-als-notation-760.png`。
  - `@420`：记号与图例全在、图例在卡内换行、无横向溢出、tag 不变。截图 `classic-mefr-als-notation-420.png`。
  - 暗色：A/B/C `#93c5fd/#86efac/#d8b4fe`、RC `#fbbf24`、Z `#fca5a5`、target/ghost/strike `#f87171`。截图 `classic-mefr-als-dark-760.png`。
  - 侧栏 760/420：16 组 + 4 RC + 10 Z + 2 幽灵 + 只读图例在侧栏内、图例不超出、盘面 ≥180px；8 页签一行（420）；**同项内还验证 ALS 工具**：点 `ALS` 页签 → 8 选项（`data-sb-options-cols="5"` 5×2 固定高度）、无溢出、**切工具盘面宽高不变**（固定工具条行）；`隐藏` → 0 记号 + 只读提示行在侧栏内 + `显示` pressed、盘面仍可用/变大、无溢出；`显示` → 16/4/10/2 恢复、盘面尺寸回到原值、`隐藏` label 复原、无溢出。截图 `classic-mefr-als-sidebar-760.png`、`classic-mefr-als-sidebar-420.png`。
  - **`classic ALS tool tab (760)`**：初始只读图例（0 按钮、3 组 + 2 RC + 1 why）、全部层 on；选 `r4c8` 打开工具条 → 8 页签（末位 `ALS`，标签序列 `填数/候选/着色/高亮/链/候选色/双色/ALS`），默认仍 候选；点 `ALS` 页签 → 9 选项 `隐藏 A B C X Y Z 目标 清除`，默认 `隐藏` unpressed + 7 层 pressed，note 含 `点 A/B/C` 与 `只影响显示`，盘面尺寸/tag/编辑态不变；键盘 `W` → 候选、`A` → ALS；点 `隐藏` → 记号 0、图例收成只读提示行（`data-sb-als-hidden="true"`、无按钮、高度变小、文案指向 `「ALS」页签`）、`隐藏` 变 `显示` pressed、7 层 unpressed、note `标记已隐藏`、tag/`edited`/候选 144/填数 30/给定 23/`r4c3:5,9`/盘面宽高不变；点 `显示` → 16/4/10/2 全恢复；A off → 12 格（B+C）/3 RC（A 侧 `r4c4:5` 隐藏）/6 Z（A 的 4 环隐藏）/目标+幽灵在、A 选项 unpressed、图例 A 暗而 X/Y/Z 仍亮；A off + X off → 仅 Y 两处（RC 2）、图例 X 暗；再点 X 恢复；A off + 目标 off → 目标框/幽灵/删除线 0、B/C 与 Z 在、图例目标暗；A 恢复；B off → 10 格 A+C/3 RC（B 侧 Y 隐藏）/A 的 4 Z；B+C off → 仅 A 4 格/1 RC/4 Z、图例 Y 暗；A+B+C off（目标仍亮）→ 组/RC/Z 0、仅目标+幽灵、X/Y/Z 选项仍 pressed 但图例 X/Y/Z 暗、`隐藏` 仍 `隐藏`；再关目标 → 归一化全 off、图例收成提示行、`显示` pressed；点 `显示` → 全恢复；X/Y/Z/目标单独 off 各自只隐藏对应记号（X→2 RC、Y→2 RC、Z→10 环、目标→幽灵/删除线），图例对应 chip 变暗；全程无溢出、tag/`edited`/候选不变。截图 `classic-mefr-als-hidden-760.png`、`classic-mefr-als-hide-groups-760.png`。
  - **`classic ALS tool tab @420`**：选格开工具条 → 8 页签；点 `ALS` → 8 选项在卡内排布（`optionsH ≤ 100`、无横向溢出、盘面尺寸不变）；点 `隐藏` → 0 记号 + 只读提示行 + `显示` pressed，提示行宽 ≤ 卡宽、无溢出、图例变矮、盘面尺寸不变；Escape 清选区后截图；重开/点 `显示` → 16/4/10/2 全恢复、`隐藏` 复原、无溢出、tag/编辑态/盘面尺寸不变。截图 `classic-mefr-als-hidden-420.png`。
  - 非 ALS 回归：`classic` 页面其余 52 项仍按 7 页签断言；默认 MaEw `PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`（ALS 页签条件出现，不影响 MaEw）。
- 默认 MaEw ui-check：`PASS: 6 runs, 60 checks, 6 screenshots, 3/3 pin checks, 3/3 sidebar checks`。

**真机验证**：`apply` 已落盘（`dca55633`；current-card/live 含 `als`；sidebar 仍为旧 `d23164c4`，刷新页面后会载入新 current-card）；插件已用 `plugin_manager set_plugin include:sudoku-board` 重新加载（`application:"applied"`，新的 guide/工具描述生效）。用户浏览器若未自动热更 `client.js`，刷新一次即可看到 A/B/C 框与图例；旧卡仍在历史，`undo` 可回 `d23164c4`。**2026-12-22 晨 ALS 工具页签（最终版）**只改 `client.js`（Host 未改）：`client-hmr` 会 stat-poll 到 `client.js` 变更并热换（卡片重新挂载、默认全显）；若页面仍是旧图例/旧 7 页签，刷新一次即可。`@Mefr#dca55633` 卡片/侧栏此时应有 8 个页签（末位 `ALS`）、选格/已有选区后点 `ALS`（或按 `A`）出现 `隐藏 A B C X Y Z 目标`；`stateId`/快照不变；`PASS: 60/60 classic checks, 20 screenshots`、`npm test` 9 文件、默认 MaEw 回归均已实跑。


> 2026-12-22 追加：`ALS` 工具新增 **`清除`** 选项（只清 ALS 标注层；页签消失；`重做` 还原）+ 带图使用说明 [`als-tool-guide.md`](als-tool-guide.md)。工具选项 9 个；`ui-check --classic` 现 **65/65 + 23 图**（新增 `classic-mefr-als-cleared-760.png`；2026-12-22 下午统一历史/自动1/数字键/双值修复后计数；假设模式 2 项已由统一历史 2 项替代）。

## 8. 2026-12-22 下午追加：ALS 构建器（经典盘常驻 `ALS` 页签）

> 用户：「我希望把 ALS 设计成我能使用的工具，你看看我需要指定什么信息，剩下的就能自动补全」。

- **最小输入 = A/B/C 三组格子**（只要指定哪几格属于 A、B、C；不需要指定 digits/X/Y/Z/目标）。
  - 交互：`ALS` 页签 → `A 组`(1) 点 A 格 → `B 组`(2) 点 B 格 → `C 组`(3) 点 C 格 → `生成`(4)；点空格加入当前组、再点移出；不用多选/选格。`清空`(5)/`取消`(6)/Escape。
  - 预览：`path[data-sb-als-draft-group][data-sb-als-draft-cell][data-sb-als-draft-valid]` + `text[data-sb-als-draft-label]`（A 蓝 / B 绿 / C 紫）；有效实线、无效虚线；信息行实时 `A 4 格·5 候 ✓ / B 6 格·7 候 ✓ / C 6 格·7 候 ✗`。
- **自动补全规则**（`buildAlsXyWing(editor, groups)` 纯函数，客户端导出 `__test`）：
  1. 每组 `digits` = 组内候选并集（排序去重），必须 `|digits| = |cells|+1`；格必须为空且已有候选；三组互不重叠。
  2. `X` = A∩C 中受限公共候选（两组中该数字出现的所有格两两互见 row/col/box）；`Y` = B∩C 同理；X≠Y。
  3. 枚举 (X,Y)：`Z` = A∩B 中去掉 X/Y 后、**至少有一个目标格**的数字。
  4. 目标格 = A/B 之外的空格、**当前含该 Z 候选**、且看见 A、B 中该数字的**全部**出现格（C 内也允许）；`targets` 按格合并 digits，`z` 只含真有目标的数字。
  5. 多组合法 (X,Y)：自动选总删数最多者（并列取较小 X、Y），反馈 `共 N 个合法 X/Y 组合，已自动选…`；返回 `combos/xCandidates/yCandidates/eliminations`。
  6. 失败原因明确且**不写数据**：不是 ALS、已填格、无候选、重叠、A–C/B–C 无受限公共候选、缺 X/Y、无可删目标；草稿保留。
- **写入**：`handleAlsBuildGenerate` 把 `als:[notation]` 写进 editor，`commitHistory(next, '构建 ALS XY-Wing：X=… Y=… Z=…')`；仅注解（不改候选/填数/`stateId`；`edited` 因注解差而亮）；`清除` 只清 `als`，经典盘停留 `ALS` 页签变成空构建器（`mode` 仍 `als`、8 页签；`edited` 回到初始则灭）；共享撤销/时间轴可回退/前进；`取消`/Escape 回默认工具。
- **渲染**：生成后与 agent apply 的记号完全相同（16 组框/4 金 X/Y/10 Z/目标 7,8/图例）；草稿预览与 ALS 记号分开属性，不进快照/`stateId`/`edited`。
- **测试**：`test/classic.test.mjs` 构建器纯函数（已知 HoDoKu 例精确复现 X=5/Y=9/Z=7,8/r4c3；非 ALS/空/重叠/无目标/预览/数字键） + 构建器/空盘 8 页签工具栏；`ui-check --classic` 新增 **`classic ALS 构建器 (760)`** 1 项 + `classic-mefr-als-build-760.png`（点格选 A/B/C → 预览 → 无效 C 报错不落盘 → 生成 X=5/Y=9/Z=7,8/r4c3:7,8 + 图例 → 清除回构建器 → 共享撤销/重做 → 2/5/6 数字键）。当前 `ui-check --classic` **66/66 + 24 图**；默认 MaEw 仍 **6 runs/60 checks/6 图 + 3/3 pin + 3/3 sidebar**；`npm test` 10 文件全过。
- **限制**：经典 9×9；只 ALS XY-Wing；多 X/Y 组合暂不能手选；目标格自动按“当前已有候选”找；混沌盘无构建器（保持条件页签/只显隐清除）。

