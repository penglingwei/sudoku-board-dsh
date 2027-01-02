# sudoku.coach 技巧目录 + 快思考脚本工具（中英文名 / 检测器 / CLI）

> 2026-12-21 · 状态：**目录 + 本地检测器 + CLI 已实现**（`lib/techniques-catalog.mjs`、`lib/techniques.mjs`、`scripts/techniques.mjs`、`test/techniques.test.mjs`）；**`llm/stream` 快思考（P1）已接线（2026-12-21 晚）**：`lib/fast-think.mjs` + `index.js` 的 sudokuagent 快路径会调用本工具做 quote+技巧回合的验证/ops（命中活跃 → 本地 apply + 新卡；inert → 纯文本无卡；未命中/仅目录/选区不匹配/问句 → 回落主模型），见根 README「sudokuagent 快思考」与 [`docs/product-fast-think-architecture.md`](product-fast-think-architecture.md)。
> 数据来源：sudoku.coach 教程（`https://sudoku.coach/en/learn/*`、sitemap 45 个 learn 页面）与官方简体中文翻译表 `https://sudoku.coach/transClient/zh-cn.json`（本地镜像备份：`dsh/plugins/sudoku-live/public/sudoku-coach/api/transClient/zh-cn.json`）。英文名/中文名以该翻译表为准；`别名 / 用户术语` 里补了常见中文叫法和用户自己的说法（如「三剑鱼」「三数对」「XY」「XY翼」）。

## 一句话

用户 vibe 时说的是「技巧名 + 选区 + 盘面」；快思考需要一张**本地确定性**的表：
- 看到「三剑鱼 / 三数对 / X-Wing / Swordfish / 摩天楼 / XY-Wing / Y翼 / W翼 / BUG+1 …」能**认出是哪个技巧**（中英文名 + 别名，最长匹配，不把「排除其它候选」里的「排除」误认成排除法）；
- 用**当前候选**（不是答案）验证这个技巧在所选格/盘面上是否成立；
- 成立 → 返回 `eliminations` / `placements` / `patternCells` / **`ops`**（可直接传给 `sudoku_board({action:'apply', base:<stateId>, ops})`）和一句中文依据；不成立 → `matched:false` + 原因，**不改盘**；
- 目录里有、但检测器还没实现的技巧（AIC / 3D Medusa / 空矩形 / UR3–5 / 强制链…）→ `unsupportedTechniques`，快思考回落主模型 / 手动验证。

## 快速开始（快思考入口：`match`）

```bash
cd /Users/penglingwei/Documents/Sudoku/dsh/plugins/sudoku-board

# 1) 最省事：把整条用户消息（含选区 quote）交给脚本；自动读 references/<stateId>.json + 选区 + 当前候选
node scripts/techniques.mjs match --text '> [r4c8,r5c8@Mefr#369e2254]
使用三剑鱼、组成了三数对（排除其它格子候选数）' --json

# 2) 已有 state 文件（快思考自己从 reference/snapshot 读出的 state）：显式 --state + --selection
node scripts/techniques.mjs match --state /tmp/reference.state.json --text '用摩天楼排除' --selection r8c3,r8c7,r2c3,r3c7 --json

# 3) 指定 reference / 当前盘 / 右侧栏
node scripts/techniques.mjs match --ref 369e2254 --text '使用三剑鱼、组成了三数对' --json
node scripts/techniques.mjs match --current --text '唯一余数' --json

# 4) 其它命令
node scripts/techniques.mjs list --text 剑鱼            # 按中英文/别名搜索目录
node scripts/techniques.mjs show 摩天楼                 # 官方中英文名、别名、层级、教程链接、说明
node scripts/techniques.mjs resolve '使用三剑鱼、组成了三数对'   # 只做名称解析
node scripts/techniques.mjs detect skyscraper --ref 369e2254 --json
node scripts/techniques.mjs find --ref 369e2254 --json  # 跑所有已实现检测器（提示/总览，不是完整求解器）
```

`--state` 接受：state 文件、`{state, selection}` 参考文件、`-`（stdin）；`--auto missing|all|none` 控制空候选格是否用已填数字补合法候选（默认 `missing`：只补没有候选标记的格；保留用户手标/旧候选，并在 `warnings.staleCandidates` 里报告与已填冲突的失效候选）；`--clean` 先清掉失效候选再检测；`--selection` 可用 `r1c1,r1c2` / `a1,b2`。环境变量 `SUDOKU_STATE_DIR` 可覆盖 `~/.dsh/state/sudoku-board`。

### `match --json` 返回（快思考契约）

```json
{
  "ok": true,
  "source": "quote-ref",
  "stateId": "369e2254",
  "quote": { "cells": ["r4c8","r5c8"], "puzzle": "Mefr", "stateId": "369e2254" },
  "selection": ["r4c8","r5c8"],
  "namedTerms": ["三剑鱼","三数对"],
  "matched": true,
  "inert": false,
  "allNamedMatched": false,
  "selectionMatched": true,
  "matchedTechniques": [{ "id": "naked-triple", "en": "Naked Triple", "zh": "显性三数组", "terms": ["三数对"], "inert": false }],
  "unmatchedTechniques": [{ "id": "swordfish", "en": "Swordfish", "zh": "剑鱼（三阶鱼）", "terms": ["三剑鱼"], "reason": "no occurrence found on the current candidates" }],
  "unsupportedTechniques": [],
  "eliminations": [{ "cell": "r1c8", "digit": 8 }, { "cell": "r1c8", "digit": 9 }, { "cell": "r2c8", "digit": 9 }, { "cell": "r8c8", "digit": 9 }],
  "placements": [],
  "patternCells": ["r4c8","r5c8","r6c8"],
  "ops": [
    { "op": "removeCandidates", "cells": ["r1c8"], "digits": [8] },
    { "op": "removeCandidates", "cells": ["r1c8","r2c8","r8c8"], "digits": [9] }
  ],
  "explanation": "显性三数组：第 8 列的 r4c8、r5c8、r6c8 候选合起来只有 [1,8,9]…排除…",
  "techniques": [ { "id": "naked-triple", "matched": true, "matches": [ … ], "ops": [ … ] }, { "id": "swordfish", "matched": false } ],
  "warnings": ["stale candidates (conflict with placed digits): …"],
  "errors": []
}
```

- `matched`：至少一个被点名的且已实现检测器的技巧在当前候选上成立。`allNamedMatched`：所有被点名的已实现技巧都成立（上例「三剑鱼」不成立 → false）。
- `inert`（**成立但无可排除项**）：选区里的格确实构成合法模式（例如已封闭的显性三数组/数对，或隐性数组），但所在单元其它格已经没有可删候选 → `matched:true`、`inert:true`、`eliminations:[]`、`placements:[]`、`ops:[]`。此时应只回复「三数对成立，但…已无可排除项，盘面不变」，**不要调用 apply，也不要编造排除**；这与 `matched:false`（模式不成立）不同。无选区时惰性模式不参与 `match`/`find`（只报告能产生排除或落子的活跃模式），只有选区覆盖到该模式时才返回。`matchedTechniques[].inert` 同样标记。
- `ops`：`matched:true` 时给快思考直接 `apply`（`base` 用 `stateId`；`{op:'fill'}` 对应唯一余数/排除法/BUG+1 等落子，`{op:'removeCandidates'}` 对应排除）；**不成立时 `ops` 为空数组**，不要改盘。
- `selection` 语义（重要）：**选区为准**。有选区时只采用覆盖选区最多（覆盖全部最好）的匹配；如果技巧在别处成立、但与所选格无关 → `matched:false`、`selectionMatched:false`、`techniques[].foundElsewhere` 列出别处实例，`ops` 为空（让主模型解释“你选的格不构成这个技巧”，而不是偷偷应用别处实例）。无选区时用全部匹配。
- 多技巧句：如「三剑鱼、组成了三数对」会**分别**检测两个技巧；每个技巧的 `matched` / 原因在 `techniques[]` 里。只应用成立且与选区相关的技巧；不成立的要在回复里说明（如「三剑鱼不成立：…；三数对成立：…」）。
- 候选语义：用**用户当前候选**（保留旧快照/手标候选；失效候选只警告，不清掉除非 `--clean`）；不会用答案/求解结果反推。经典 9×9（行/列/3×3 宫）才支持；混沌盘（MaEw，含 `clues`）会返回 `errors` + `matched:false`（用混沌专用推演/主模型）。
- 退出码：`0` 分析完成（即使 `matched:false`）；`1` 状态/IO 错误（如 reference 不存在，JSON 输出 `{ok:false,error}`）；`2` 用法错误。

### 作为模块导入（快思考直接调用，无需子进程）

```js
import { matchTechniques, detectTechnique, findAllTechniques, resolveTechniques } from './lib/techniques.mjs'

const res = matchTechniques({ state, text: userText, selection: quote.cells, autoCandidates: 'missing' })
// res.matched / res.ops / res.eliminations / res.placements / res.explanation / res.unmatchedTechniques / res.unsupportedTechniques
```

`state` 就是 `references/<stateId>.json` 里的 `state` 或快照 state（`values` / `candidates` / `variant` / `givens`）。

## 真实例子（当前 Mefr 盘）

`references/369e2254.json` 的选区是 `r4c8,r5c8`，用户说「使用三剑鱼、组成了三数对（排除其它格子候选数）」：

```bash
node scripts/techniques.mjs match --text '> [r4c8,r5c8@Mefr#369e2254]
使用三剑鱼、组成了三数对（排除其它格子候选数）' --json
```

实际结果：
- **三数对成立**（`显性三数组`）：第 8 列 `r4c8`、`r5c8`、`r6c8` 的候选合起来恰为 `[1,8,9]`（`r6c8` 也属于这三数对，虽然没被选中；选区覆盖 2/3 → 选中该实例）。排除 `r1c8:8`、`r1c8:9`、`r2c8:9`、`r8c8:9`；对应 `ops` 两条 `removeCandidates`。
- **三剑鱼不成立**：当前候选上没有满足条件的 3×3 鱼；`unmatchedTechniques` 会明确给出。回复应说明「三数对成立并排除…；三剑鱼在当前盘面没找到」——只对成立的部分 `apply`。
- 同时 `warnings` 会提示 10 个与已填冲突的失效候选（`r4c4:8`、`r5c2:8`… `r7c9:5` 等）；这不影响三数对（1/8/9）的判断，但回复里可顺带提醒清理。

**封闭/惰性模式例子（`87853f95`）**：用户在后续盘面选中 `r4c8,r5c8,r6c8`（候选分别为 `[1,8,9]`、`[8,9]`、`[1,8]`）说「三数对」：

```bash
node scripts/techniques.mjs match --text '> [r4c8,r5c8,r6c8@Mefr#87853f95]
三数对' --json
```

结果：**三数对成立**（第 8 列 / 第 6 宫的 `r4c8,r5c8,r6c8` 合起来恰为 `[1,8,9]`），但 `inert:true`、`eliminations:[]`、`ops:[]`——第 8 列其它格候选是 `r1c8 [2,3,4]`、`r2c8 [2,3,7]`、`r8c8 [2,3]`、`r9c8 [2,3,4,7]`，没有 1/8/9；第 6 宫其它格全是已填数字。因此**没有可排除项，盘面不变，不调用 `apply`**。`warnings` 仍提示 `r5c8:8` 与已填 `r5c5=8` 冲突（失效候选）。若巡回到这一轮之前的状态（`369e2254`），同一三数对会排除 `r1c8:8`、`r1c8:9`、`r2c8:9`、`r8c8:9`——这正是上一条例子的 eliminations。

## 目录与覆盖

- **已实现确定性检测器（32 个目录条目 / 30 个 detector）**：
  - 单元：`最后数` last-digit；`排除法` hidden-single（含 `排除法（宫）` / `排除法（行列）` 分范围）+ `唯一余数` naked-single；
  - 数组：`显性数对/三数组/四数组` naked-pair/triple/quad；`隐性数对/三数组/四数组` hidden-pair/triple/quad；`隐性数组` hidden-groups；`跨区数组`（disjoint-groups）仅目录（同区显性数组已由显性三/四数组覆盖）；
  - 交集：`区块排除法` locked-candidate（Pointing 宫→行列；Claiming 行列→宫）；
  - 鱼：`X翼（二阶鱼）` x-wing、`剑鱼（三阶鱼）` swordfish、`水母（四阶鱼）` jellyfish；`带鳍/退化` 的 X翼/剑鱼/水母（finned-x-wing / finned-swordfish / finned-jellyfish，基行/列+鳍同宫，覆盖带鳍与退化形态）；
  - 单数字三链：`摩天楼结构` skyscraper、`双线风筝结构` two-string-kite、`起重机结构` crane（Turbot 强-弱-强，排除 skyscraper/kite 形态）；`基础染色` simple-coloring（共轭对图二染色：同色互见→该色全假；见两色→删）；`X链（同数链）` x-chain（3 链 / 5 链强-弱交替）；
  - 翼：`Y翼` y-wing（= XY-Wing）、`XYZ翼（弱化Y翼）` xyz-wing、`W翼` w-wing、`WXYZ翼（4Y翼）` wxyz-wing（续三十实现；续五十二补 Y/XYZ 惰性 + 多条/混合翼多选并集，见下）；
  - 唯一性：`第一类唯一矩形` / `第二类唯一矩形` / `唯一矩形`（通用，跑已实现的 1/2 类）；`BUG（全双值坟墓）+1` bug-plus-one（严格 BUG 计数检查后落子）；
  - 链：`XY链（进阶Y翼）` xy-chain（双值格链，首尾共享候选）。
- **仅目录（能按中英文名识别，但暂无检测器 → `unsupportedTechniques`，回落主模型/手动验证）**：
  `空矩形` empty-rectangle、`第三/四/五/六类唯一矩形`、`3D美杜莎（进阶染色）` 3d-medusa、`标准链（AIC）` aic、`强制链` forcing-chain、`短强制链` short-forcing-chain、`单元格强制链` cell-forcing-chain、`区域强制链` region-forcing-chain、`强制网` forcing-net、`西尾强制链` nishio、`跨区数组` disjoint-groups。
  其中 AIC 的常见特例已由 `X链 / XY链 / 基础染色 / 摩天楼 / 双线风筝 / 起重机` 覆盖；更一般的候选链、3D 美杜莎、空矩形、强制链/网暂由主模型处理（WXYZ 翼自续三十起已实现：见下）。`find` 只跑已实现检测器，不会把仅目录技巧当成可用。
- **经典 9×9 限定**：`X翼/剑鱼/水母/带鳍鱼/区块/数组` 都依赖 3×3 宫；`MaEw` 这类无宫混沌盘返回错误，不硬套。`Mefr` 经典盘全部适用。
- **候选来源**：默认 `autoCandidates:'missing'` — 只给“没有候选标记”的空格补合法候选；已有候选（哪怕来自旧快照、手标、或包含失效候选）**原样保留**并在 `warnings.staleCandidates` 列出与已填冲突的候选；`--clean` / `cleanCandidates:true` 才清理。这样快思考验证的是“用户眼前的候选”，不会偷偷把用户没标的候选补进来改变结论（除非该格完全没候选标记，这时补全并在 warnings 说明）。
- **不泄露答案 / 不充当完整求解器**：检测器只做被点名技巧的局部模式匹配与排除/落子，不读 API 解、不解完整盘；`find` 仅列当前可用的已实现技巧（按目录顺序），`:hint` 仍只给一步。
- **数组的惰性匹配**：`naked-pair/triple/quad`、`hidden-pair/triple/quad`、`hidden-groups` 检测器会计算 zero-elimination 的封闭数组并标 `inert:true`；默认（无选区 / `find`）只报告有排除的活跃模式；`match` 带选区时会保留与选区相交的惰性模式，因此能区分「所选格确实构成三数对，只是已经没东西可删」和「所选格不是三数对」。当同一选区同时覆盖一个惰性模式和一个活跃模式且覆盖数相同时，优先采用活跃模式；但选区覆盖数更高的惰性模式优先（不把别处的排除套到选区上）。`detect --selection` 同样会报 `inert:true`；`--json` 与人类输出都会标出。
- **翼的惰性匹配与多选并集（续五十二，2027-01-02）**：`Y翼`、`XYZ翼`、`W翼`、`WXYZ翼` 四类都支持惰性——所选格确实构成合法翼模式、但「同时看见两翼/枢轴」的格都已填或没有该候选时，返回 `inert:true`、`eliminations:[]`、`ops:[]`，说明写「结构成立但无可排除（不是矛盾）」；默认（无选区 / `find` / 求解器 / SE）只报 active，`match` 带显式选区（或 `find` 的 `includeInert`）才报惰性匹配。**多选/混合选并集**：工具页选格/选候选时，显式选区整只触发的翼（Y/XYZ/WXYZ 全选 3/3/4 格；W 选同候选的两个双值格对 或全选 4 格）会互相并入允许覆盖范围，命中实例**全部保留并并集各自删数**——选 WXYZ 4 格时若其中 3 格也构成 XYZ/Y 翼，两个翼都报、删数都给出（旧版只报更短翼、丢 WXYZ 删数）；两条 WXYZ 8 格、Y+XYZ、W+WXYZ、Y+W 等混合选同样并集；active 优先于 inert（选惰性 W 对时若另有 active 翼靠显式选区成立，仍报 active；靠双色网/注释兜底的 active 仍须过严格校验，不会抢 inert 选区）。只选部分格子/无关格不凑翼，仍 miss（如 R32 `r9c9+r3c2+r5c3`）。鱼组（X翼/剑鱼/水母/带鳍）单条与单技巧多选仍按覆盖最多的一种报（跨鱼种多选未做并集）。
- **Crane 的边界**：`crane` 检测器按 sudoku.coach 描述（强-弱-强三链、Turbot 家族）实现，并排除 Skyscraper（平行强链+地板线）与 Two-String-Kite（行列强链+宫弱链）形态；极端形状若未被识别，优先归到 `X链`（任何 3/5 链强-弱-强都是有效 X链/AIC 特例）。`crane` 不成立时可用 `x-chain` 复核。
- **fin 鱼的形状**：要求所有鳍格同宫、每条基线至少有 1 个候选落在覆盖线上；覆盖带鳍与退化（sashimi）形态；不要求基线恰 2 候选（所以能覆盖“某基线只靠鳍才成立”的退化形态）。`finned-swordfish`/`finned-jellyfish` 同理。
- **唯一矩形**：四格必须落在 2 行 2 列且恰好 2 宫（致命矩形条件）；UR1 要求三格恰为 `{a,b}`、第四格还有额外候选，**删第四格的 `{a,b}`（保留额外候选）**——若第四格也取 `{a,b}` 就成致命矩形多解（2026-12-25 修正：旧实现删的是额外候选、会删掉真解数字，如 `r4c4=[1,2,4]`、pair `{2,4}`、真解 1 会被误删）；UR2 要求两格为 `{a,b}`、两格恰为 `{a,b,x}`，且两个 x 格至少一个为真，删掉同时看见两个 x 格的 x（不限定必须在同一单元；对角 x 格也可通过共同 peer 删数）。UR3–6 只识别名称。
- **BUG+1**：要求除一格 3 候选外全部空格恰 2 候选，且逐单元逐候选严格满足「已填数字计数 0；目标数字在 pivot 相关单元出现 3 次；其余未填数字出现 2 次」；不满足就返回空（避免把普通三值格误判成 BUG+1）。

## 中英文名速查（官方译名 vs 用户常说）

| 用户常说 / 别名 | sudoku.coach 中文官方译名 | English 官方名 | id |
|---|---|---|---|
| 三剑鱼、剑鱼、三阶鱼、3阶鱼 | 剑鱼（三阶鱼） | Swordfish | swordfish |
| 三数对、显性三数对、三数组 | 显性三数组 | Naked Triple | naked-triple |
| 二阶鱼、X翼 | X翼（二阶鱼） | X-Wing | x-wing |
| 四阶鱼、四剑鱼 | 水母（四阶鱼） | Jellyfish | jellyfish |
| 带鳍X翼、退化X翼、带鳍二阶鱼 | 带鳍/退化X翼（二阶鱼） | Finned/Sashimi X-Wing | finned-x-wing |
| 带鳍剑鱼、退化剑鱼、带鳍三阶鱼 | 带鳍/退化剑鱼（三阶鱼） | Finned/Sashimi Swordfish | finned-swordfish |
| 摩天楼、摩天大楼 | 摩天楼结构 | Skyscraper | skyscraper |
| 双线风筝、双风筝 | 双线风筝结构 | Two-String-Kite | two-string-kite |
| 起重机、吊车 | 起重机结构 | Crane | crane |
| XY-Wing、XY翼、Y翼 | Y翼 | Y-Wing | y-wing |
| XYZ翼、弱化Y翼 | XYZ翼（弱化Y翼） | XYZ-Wing | xyz-wing |
| W翼 | W翼 | W-Wing | w-wing |
| 空矩形 | 空矩形 | Empty Rectangle | empty-rectangle |
| 基础染色、单数染色 | 基础染色 | Simple Coloring | simple-coloring |
| 显性数对、裸对、数对 | 显性数对 | Naked Pair | naked-pair |
| 隐性数对、隐藏数对 | 隐性数对 | Hidden Pair | hidden-pair |
| 显性四数组、四数对 | 显性四数组 | Naked Quadruple | naked-quad |
| 隐性三/四数组、隐藏三/四数组 | 隐性三数组 / 隐性四数组 | Hidden Triple / Hidden Quadruple | hidden-triple / hidden-quad |
| 区块排除、区块、宫区块、行列区块、Pointing/Claiming | 区块排除法 | Locked Candidate | locked-candidate |
| 排除法（宫） / 排除法（行列） | 排除法（宫） / 排除法（行列） | Hidden Single (Box) / (Line) | hidden-single-box / hidden-single-line |
| 隐藏单数、隐性单数 | 排除法 | Hidden Single | hidden-single |
| 唯一候选数、唯余、裸单 | 唯一余数 | Naked Single | naked-single |
| 最后数、尾数 | 最后数 | Last Digit | last-digit |
| X链、同数链、单数链 | X链（同数链） | X-Chain | x-chain |
| XY链、进阶Y翼 | XY链（进阶Y翼） | XY-Chain | xy-chain |
| 3D美杜莎、美杜莎 | 3D美杜莎（进阶染色） | 3D Medusa | 3d-medusa |
| 标准链、AIC、交替推理链 | 标准链（AIC） | AIC / Alternating Inference Chain (AIC) | aic |
| 强制链、强制网、短强制链、单元格/区域强制链 | 强制链 / 强制网 / 短强制链 / 单元格强制链 / 区域强制链 | Forcing Chain / Net / Short / Cell / Region | forcing-chain / forcing-net / short-forcing-chain / cell-forcing-chain / region-forcing-chain |
| 西尾强制链 | 西尾强制链 | Nishio Forcing Chain | nishio |
| 唯一矩形、致命矩形、UR、第一/二/三/四/五/六类 | 唯一矩形 / 第一类…第六类 | Unique Rectangle / Type 1–6 | unique-rectangle / unique-rectangle-1…6 |
| BUG、BUG+1、全双值坟墓 | BUG（全双值坟墓）+1 | BUG+1 | bug-plus-one |
| 跨区数组、不交组 | 跨区数组 | Disjoint Groups | disjoint-groups |

> 注意：sudoku.coach 官方把 XY-Wing 归到 **Y-Wing / Y翼**（教程页 `y-wing`）；「XY翼 / XY-Wing」是常见叫法，已作为别名。用户说「XY」有时指 **Y翼/XY链**，也可能指本次新增的 **高亮 XY（候选数只剩两个的格）**——高亮 XY 是视图功能（`highlight:xy`），不是技巧检测；两者不要混提。

## 完整目录（自动生成自 `lib/techniques-catalog.mjs`，47 条）

| 中文名（sudoku.coach 官方译名） | English | id | 别名 / 用户术语 | 检测器 |
|---|---|---|---|---|
| **最后数** | Last Digit | `last-digit` | 最后一位 · 最后一个数 · 尾数 · lastdigit | ✅ 已实现 |
| **排除法** | Hidden Single | `hidden-single` | 隐藏单数 · 隐性单数 · 隐藏单 · 宫排除 · 行列排除 · 唯一候选 · Cross-Hatching | ✅ 已实现 |
| **排除法（宫）** | Hidden Single (Box) | `hidden-single-box` | Hidden Single Box · 宫排除法 · 宫排除 · 宫内排除 | ✅ 已实现 |
| **排除法（行列）** | Hidden Single (Line) | `hidden-single-line` | Hidden Single Line · 行列排除法 · 行列排除 | ✅ 已实现 |
| **唯一余数** | Naked Single | `naked-single` | 唯一候选数 · 唯一候选 · 唯余 · 裸单 · 唯一数 · 单值格 | ✅ 已实现 |
| **隐性数对** | Hidden Pair | `hidden-pair` | 隐藏数对 · 隐含数对 · 隐数对 | ✅ 已实现 |
| **显性数对** | Naked Pair | `naked-pair` | 显性对 · 裸对 · 显性数对（裸对） · 数对 · 二数对 | ✅ 已实现 |
| **隐性三数组** | Hidden Triple | `hidden-triple` | 隐性三数对 · 隐藏三数组 · 隐含三数组 · 隐三数对 · 隐三数组 | ✅ 已实现 |
| **隐性四数组** | Hidden Quadruple | `hidden-quad` | Hidden Quad · 隐性四数对 · 隐藏四数组 · 隐四数组 · 隐四数对 | ✅ 已实现 |
| **显性三数组** | Naked Triple | `naked-triple` | 显性三数对 · 显性三连对 · 裸三 · 三数组 · 三数对 · 三连对 | ✅ 已实现 |
| **显性四数组** | Naked Quadruple | `naked-quad` | Naked Quad · 显性四数对 · 裸四 · 四数组 · 四数对 | ✅ 已实现 |
| **隐性数组** | Hidden Groups | `hidden-groups` | 隐藏数组 · 隐性数组（三/四） · 隐数组 | ✅ 已实现 |
| **区块排除法** | Locked Candidate | `locked-candidate` | Locked Candidates · 区块排除 · 区块摒除 · 锁定候选 · 锁定候选数 · 宫区块 · 行列区块 · Pointing · Claiming · Pointing Pair · Pointing Triple · Box/Line Reduction · 区块 | ✅ 已实现 |
| **跨区数组** | Disjoint Groups | `disjoint-groups` | Disjoint Group · 不交组 · 跨区数组（Disjoint Groups） | — 仅目录 |
| **X翼（二阶鱼）** | X-Wing | `x-wing` | X Wing · X翼 · 二阶鱼 · 二阶鱼结构 · 二翼 · 2阶鱼 · X-Wing（二阶鱼） · xwing | ✅ 已实现 |
| **剑鱼（三阶鱼）** | Swordfish | `swordfish` | 剑鱼 · 三剑鱼 · 三阶鱼 · 三阶鱼结构 · 三剑鱼（剑鱼） · 3阶鱼 · 三叉鱼 | ✅ 已实现 |
| **水母（四阶鱼）** | Jellyfish | `jellyfish` | 水母 · 四阶鱼 · 四阶鱼结构 · 4阶鱼 · 四剑鱼 | ✅ 已实现 |
| **带鳍/退化X翼（二阶鱼）** | Finned/Sashimi X-Wing | `finned-x-wing` | Finned X-Wing · Sashimi X-Wing · Finned X Wing · 带鳍X翼 · 退化X翼 · 带鳍/退化X翼 · 带鳍X翼（二阶鱼） · 退化X翼（二阶鱼） · 带鳍二阶鱼 · 退化二阶鱼 · 鳍X翼 | ✅ 已实现 |
| **带鳍/退化剑鱼（三阶鱼）** | Finned/Sashimi Swordfish | `finned-swordfish` | Finned Swordfish · Sashimi Swordfish · 带鳍剑鱼 · 退化剑鱼 · 带鳍/退化剑鱼 · 带鳍剑鱼（三阶鱼） · 退化剑鱼（三阶鱼） · 带鳍三阶鱼 · 退化三阶鱼 · 带鳍三剑鱼 · 退化三剑鱼 | ✅ 已实现 |
| **带鳍/退化水母（四阶鱼）** | Finned/Sashimi Jellyfish | `finned-jellyfish` | Finned Jellyfish · Sashimi Jellyfish · 带鳍水母 · 退化水母 · 带鳍/退化水母 · 带鳍水母（四阶鱼） · 退化水母（四阶鱼） · 带鳍四阶鱼 · 退化四阶鱼 | ✅ 已实现 |
| **摩天楼结构** | Skyscraper | `skyscraper` | 摩天楼 · 摩天大楼 · 大厦 | ✅ 已实现 |
| **双线风筝结构** | Two-String-Kite | `two-string-kite` | Two String Kite · Two-String Kite · 双线风筝 · 双绳风筝 · 双风筝 · 风筝结构 | ✅ 已实现 |
| **起重机结构** | Crane | `crane` | 起重机 · 吊车 · Turbot Crane · Turbot | ✅ 已实现 |
| **空矩形** | Empty Rectangle | `empty-rectangle` | 空心矩形 · ER | — 仅目录 |
| **基础染色** | Simple Coloring | `simple-coloring` | Simple Colouring · 简单染色 · 单数染色 · 染色法 · 基础着色 · 单色染色 · Simple Color | ✅ 已实现 |
| **X链（同数链）** | X-Chain | `x-chain` | X Chain · X链 · 同数链 · 单数链 · X链（同数） · X-Chain（同数链） | ✅ 已实现 |
| **XY链（进阶Y翼）** | XY-Chain | `xy-chain` | XY Chain · XY链 · 进阶Y翼 · XY链（Y翼链） · XY链（XY-Chain） | ✅ 已实现（续五十：同数字端点 XY链——中间格 other==startDigit 时继续延长，如 r2c3:8↔r2c4:8；仅在显式选区调用时启用，整盘 find/求解器/SE 基线不变） |
| **Y翼** | Y-Wing | `y-wing` | Y Wing · XY-Wing · XY Wing · XY翼 · XY-Wing（XY翼） · Y形翼 · Y翼（XY-Wing） · XY翼（Y翼） | ✅ 已实现 |
| **XYZ翼（弱化Y翼）** | XYZ-Wing | `xyz-wing` | XYZ Wing · XYZ翼 · 弱化Y翼 · XYZ-Wing（XYZ翼） · XYZ翼（XYZ-Wing） | ✅ 已实现 |
| **W翼** | W-Wing | `w-wing` | W Wing · W-Wing（W翼） | ✅ 已实现（续四十九：惰性无删数也识别为「成立但无可排除」；find/下一步提示仍只取 active；续五十：多组 W 翼/同一对双值格多条强链连选一起识别，见 coverCells） |
| **WXYZ翼（4Y翼）** | WXYZ-Wing | `wxyz-wing` | WXYZ Wing · WXYZ翼 · WXYZ-Wings · 4Y翼 · 4-Y-Wing · WXYZ翼（WXYZ-Wing） | ✅ 已实现（续三十：2+2/1+3 单元内 ALS；无目标格 inert） |
| **唯一矩形** | Unique Rectangle | `unique-rectangle` | 唯一矩形（通用） · 唯一矩形通用 · 致命矩形 · UR | ✅ 已实现 |
| **第一类唯一矩形** | Unique Rectangle Type 1 | `unique-rectangle-1` | Unique Rectangle (Type 1) · UR Type 1 · UR1 · 唯一矩形第一类 · 唯一矩形（第一类） · 标准型唯一矩形 · 第一类唯一矩形（标准型） | ✅ 已实现 |
| **第二类唯一矩形** | Unique Rectangle Type 2 | `unique-rectangle-2` | Unique Rectangle (Type 2) · UR Type 2 · UR2 · 唯一矩形第二类 · 唯一矩形（第二类） · 待定数型唯一矩形 · 第二类唯一矩形（待定数型） | ✅ 已实现 |
| **第三类唯一矩形** | Unique Rectangle Type 3 | `unique-rectangle-3` | Unique Rectangle (Type 3) · UR Type 3 · UR3 · 唯一矩形第三类 · 唯一矩形（第三类） · 待定数组型唯一矩形 · 第三类唯一矩形（待定数组型） | — 仅目录 |
| **第四类唯一矩形** | Unique Rectangle Type 4 | `unique-rectangle-4` | Unique Rectangle (Type 4) · UR Type 4 · UR4 · 唯一矩形第四类 · 唯一矩形（第四类） | — 仅目录 |
| **第五类唯一矩形** | Unique Rectangle Type 5 | `unique-rectangle-5` | Unique Rectangle (Type 5) · UR Type 5 · UR5 · 唯一矩形第五类 · 唯一矩形（第五类） | — 仅目录 |
| **第六类唯一矩形** | Unique Rectangle Type 6 | `unique-rectangle-6` | Unique Rectangle (Type 6) · UR Type 6 · UR6 · 唯一矩形第六类 · 唯一矩形（第六类） | — 仅目录 |
| **BUG（全双值坟墓）+1** | BUG+1 | `bug-plus-one` | BUG +1 · BUG · BUG (Binary Universal Grave) · BUG（全双值坟墓） · 全双值坟墓 · 双值坟墓 · BUG+1（全双值坟墓） · Bug+1 · Binary Universal Grave | ✅ 已实现 |
| **3D美杜莎（进阶染色）** | 3D Medusa | `3d-medusa` | 3D-Medusa · 3D美杜莎 · 美杜莎 · 3D Medusa（美杜莎） | — 仅目录 |
| **标准链（AIC）** | AIC | `aic` | Alternating Inference Chain · Alternating Inference Chain (AIC) · 标准链 · 标准链 (AIC) · 交替推理链 · AIC链 · AIC（标准链） | — 仅目录 |
| **强制链** | Forcing Chain | `forcing-chain` | Forcing Chains · 强制链/强制网 · Forcing Chain/Net · 强制链（1格） · 强制链（2格） · 强制链（3格） | — 仅目录 |
| **短强制链** | Short Forcing Chain | `short-forcing-chain` | Short Forcing Chain (1-3 Cells) · Short Forcing Chain (4 Cells) · Short Forcing Chain (5 Cells) · 强制链（1-3格） · 强制链（4格） · 强制链（5格） · 短链 | — 仅目录 |
| **单元格强制链** | Cell Forcing Chain | `cell-forcing-chain` | Cell/Region Forcing Chain · 单元格/区域强制链 · Cell Forcing Chain (2) · Cell Forcing Chain (3) · Cell Forcing Chain (4) | — 仅目录 |
| **区域强制链** | Region Forcing Chain | `region-forcing-chain` | Region Forcing Chain (2) · Region Forcing Chain (3) · Region Forcing Chain (4) | — 仅目录 |
| **强制网** | Forcing Net | `forcing-net` | Forcing Nets · 强制链网 | — 仅目录 |
| **西尾强制链** | Nishio Forcing Chain | `nishio` | Nishio · Nishio Forcing Net · 西尾强链 · 西尾 | — 仅目录 |

> 「检测器 ✅」= `detect`/`match`/`find` 会做确定性模式匹配；「仅目录」= 只做名称解析，`match` 归入 `unsupportedTechniques` 并提示回落。`hidden-single-box/line` 复用 `hidden-single` 检测器（按单元类型过滤）；`unique-rectangle` 通用条目跑已实现的 UR1/UR2；`hidden-groups` 跑隐性 2/3/4 数组。

## 测试

`test/techniques.test.mjs`（已加入 `npm test`；当时 7 个文件、现 8 个含 `fastthink` 全过）覆盖：
- 目录：47 条均有 id/EN/中文名/别名/层级/教程链接/中英文说明；官方译名核对（X翼（二阶鱼）、剑鱼（三阶鱼）、排除法、唯一余数、摩天楼结构、Y翼、BUG（全双值坟墓）+1…）；中英文/别名解析（三剑鱼、三数对、XY-Wing→Y翼、UR/第一类…、排除法（宫）…）；「排除其它候选」不误识别为排除法；`parseVibeQuote`/`stripVibeQuotes`。
- 检测器：最后数、排除法（宫/行列范围）、唯一余数、显性/隐性 2/3/4 数组与隐性数组、区块 Pointing/Claiming、X-Wing/Swordfish/Jellyfish、带鳍 X-Wing/Swordfish/Jellyfish（含“鳍宫外不删”反例）、摩天楼（两种方向）、双线风筝、X链、Y翼/XYZ翼/WXYZ翼（4Y翼）/W翼、UR1/UR2、BUG+1（完整 81 格双解构造 + 破坏条件反例）、基础染色（同色冲突 + 见两色）、XY链（4 格链 + 落子）、候选自动补全/失效候选警告/--clean、混沌盘拒绝、未知/仅目录技巧。
- `match`：选区覆盖优先、选区不在 pattern → `matched:false + foundElsewhere`、技巧不成立 → 不产 ops、多技巧句不成立/成立、仅目录技巧 → `unsupportedTechniques`、`find`、`makeOps` 分组。
- CLI：`resolve/list/show/match --state/--ref/quote 自动加载/detect/find`、JSON 契约、缺 reference → 退出码 1 + JSON error。
- 真实 Mefr reference 的「三剑鱼/三数对」例子（`369e2254`：三数对命中并排除、三剑鱼不成立）与封闭三数对例子（`87853f95`：`matched:true, inert:true, ops:[]`，并验证同选区下不会误用别处的活跃三数对、无选区时活跃实例照常返回）手工验证。
- 惰性模式：封闭三数对（显性/隐性）、无选区时过滤、`find` 不列惰性模式、选区覆盖优先于别处活跃实例、活跃模式与惰性模式同覆盖时优先活跃、CLI 的 `inert` JSON 与人类输出。

## 下一步（P1/P2）

1. 把 `matchTechniques` 接到 `llm/stream` 快思考拦截：会话开关、命中 → 本地 `apply`（`base`=quote stateId）→ 回新卡/短答 + 一行来源；未命中/仅目录/选区不符 → 回落主模型；记录 `decisions.jsonl`。
2. 补检测器：`空矩形`、`3D美杜莎`、`AIC`（通用候选链）、`UR3–5`、强制链/网（WXYZ 翼已实现；5Y/VWXYZ、M/S-Wing 未做）；`Crane` 若需严格形状可对照教程补专用检测。
3. 轨迹/配方：`suggest`/`propose`/`approve`/`rollback`；把用户术语（如「三数对」「三剑鱼」）沉淀进 `aliases.json`（当前已内置常见别名，但还没做从 trace 学习新词）。


## 与快思考（sudokuagent）的接线（2026-12-21）

`lib/fast-think.mjs` 的 `planFastTurn` 在「quote + 技巧名」分支调用 `matchTechniques({state, text, selection, autoCandidates:'missing'})`：
- `matched:true` 且活跃、`ops` 非空 → Host 调 `applyAction({base: quote.stateId, ops, meta})`，回复 = `explanation` + 未命中提示 + 可选失效候选提示 + `（快思考·术语）` + `cardFence`；
- `matched:true, inert:true` → 只回文字（`explanation` + `（快思考·术语）`），**不 apply、无卡**；
- `matched:false`、选区不匹配、含 `unsupportedTechniques`（仅目录）、问句/长文、reference 缺失、apply 失败 → 整句回落主模型；日志 `mode:'fallback'` + `why`；
- 混名句：至少一个已实现技巧命中 → 本地应用命中项，并在回复写「未命中：<术语>：…」；只要有点名技巧属于仅目录/unsupported 或全不中 → 整句回落（不静默忽略未支持项）；
- 日志：`fast-think-log.jsonl`（`mode, kind, rule, ms, stateIdBefore, stateIdAfter, inert, card, why` 等）；`sudoku_fast_think({action:'explain', text})` 可 dry-run 看候选/plan（不落盘）；`test/fastthink.test.mjs` 覆盖上述分支。
