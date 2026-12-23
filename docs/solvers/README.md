# 解题候选：sudoku.coach 官方 hint + HoDoKu + 本地引擎

> 目标：把 **sudoku.coach 官方提示/求解器** 与 **HoDoKu 求解器** 拆出来，和本项目引擎并列成「**解题候选**」——同一盘面（同一候选集）下，各引擎的 next step 是什么、依据/链是什么、按什么顺序排。用来替代我上一轮那种「自己硬找一条最短反证当唯一答案」的做法。
> 不剧透完整解；只输出下一步候选 / 删数 / 落子 / 局部链。

## 快速开始

```bash
# 当前盘面 71064506：user（你的候选）+ full（全量合法候选），三个引擎并列
node scripts/solvers/candidates.mjs --ref 71064506

# 只看当前候选（= sudoku.coach 提示系统使用的候选集），只看官方 + HoDoKu
node scripts/solvers/candidates.mjs --ref 71064506 --mode user --engines coach,hodoku

# 看「全量候选」下各引擎的 next step
node scripts/solvers/candidates.mjs --ref 71064506 --mode full

# 任意快照 / 当前卡 / JSON 输出
node scripts/solvers/candidates.mjs --state /path/to/snapshot.json --mode user --json
node scripts/solvers/candidates.mjs --current --mode user --json
node scripts/solvers/candidates.mjs --ref 71064506 --mode user --json
```

`--ref` 接受 `71064506`、`@Mefr#71064506:record`（tag 形式）或 `latest`；读 `~/.dsh/state/sudoku-board/snapshots/<id>.json`（可用 `SUDOKU_STATE_DIR` 覆盖）。

**本盘面（`71064506`）实跑结论**（详见 [`mefr-71064506-candidates.md`](mefr-71064506-candidates.md)）：

| 候选模式 | sudoku.coach 官方 | HoDoKu | ours |
|---|---|---|---|
| `user`（你的候选 146 个） | **西尾强制链/网**（Nishio，tier 6）→ 删 **`r4c3:7`** | **ALS XY-Wing**（UNFAIR 320）→ 删 **`r4c3:7`、`r4c3:8`** | `find` 0 条；强制链：`r4c1:2`（11 步）…（兜底） |
| `full`（全量 170 个） | **隐性数对**（tier 1）→ 删 `r4c4:7`、`r6c5:1` | **Locked Candidates Type 1 (Pointing)**（MEDIUM 50）→ 删 `r2c1:7` | `find` 15 条（隐性/显性数对、区块、剑鱼、Y 翼…） |

## 目录

| 路径 | 内容 |
|---|---|
| [`scripts/solvers/candidates.mjs`](../../scripts/solvers/candidates.mjs) | 统一「解题候选」CLI：加载 state → 按 `user`/`full` 模式跑 `ours` / `coach` / `hodoku` → 归一化输出（人类可读 / `--json`） |
| [`scripts/solvers/ours/forcing.mjs`](../../scripts/solvers/ours/forcing.mjs) | 本地引擎附加项：assume-true→单数传播→矛盾的强制链搜索（`nishio` = 单元无位置；`forcing-chain` = 格空/重复）+ 反证落子 |
| [`scripts/solvers/coach/`](../../scripts/solvers/coach/) | sudoku.coach 官方 bundle 拆解：`next-hint.mjs`（真正跑官方压缩 bundle，Node `vm`；`--state/--ref`、`--mode user\|full`、`--json/--text`、`--verify`、`--list-techniques`）、`lib/coach-engine.mjs`、`lib/nishio.mjs`（clean-room 强制网，交叉校验）、`selftest.mjs`（42/42）、`README.md` |
| [`scripts/solvers/hodoku/`](../../scripts/solvers/hodoku/) | HoDoKu jar harness：`next-step.mjs`（`--state/--ref`、`--mode user\|full`、`--json/--text`、ALS XY-Wing 自动输出 `als` 记号）、`java/HodokuNext.java`（调 `Options`/`Sudoku2`/`SudokuSolver.getHint`；`alsNotation` 从 alses/endoFins/fins/candidatesToDelete 生成记号）、`vendor/HoDoKu.jar`（2.2.4 维护分支，GPL）、`README.md`；首次运行自动 `javac` 到 `build/` |
| [`docs/solvers/sudoku-coach-solver.md`](sudoku-coach-solver.md) | 官方 hint 引擎拆解：两遍 pass、68 技巧表/顺序、Nishio BFS/链/高亮/文案、Mefr 实跑、快照演化、局限 |
| [`docs/solvers/hodoku-solver.md`](hodoku-solver.md) | HoDoKu 求解器拆解：`getHint`/`solverSteps` 顺序、ALS XY-Wing / Forcing Chain·Net、Mefr user/full 实跑、构建/运行、局限 |
| [`docs/solvers/mefr-71064506-candidates.md`](mefr-71064506-candidates.md) | 本次盘面的三引擎候选对照 + 干净版 Nishio 推导 + 快照演化 ↔ 官方提示 + 我上一轮哪里不干净；ALS XY-Wing 提示卡落地记录 |
| [`docs/solvers/als-notation.md`](als-notation.md) | **ALS XY-Wing notation（`als` 注解层）**：为什么 links/candColors/twoNets 不够、JSON schema 与 Host 校验、HoDoKu→`als` 映射、A/B/C + X/Y + Z + 目标幽灵的视觉记号与图例、**`ALS` 工具页签**（与 填数/双色 并行，有 `als` 记号才出现，快捷键 `A`；`隐藏/显示` + `A/B/C/X/Y/Z/目标` 逐层显隐 + **`清除`**（只清 ALS 标注）；图例只读并随层变暗/收起；显隐仅视图不改盘/stateId，清除改注解不改 stateId）、apply ops、限制、`71064506` 逻辑核对、测试/截图清单 |
| [`docs/solvers/als-tool-guide.md`](als-tool-guide.md) | **ALS 工具使用说明（带图，2026-12-22）**：当前 ALS 工具能做什么/不能做什么（查看/分层显隐/清除，不是构建器）、记号从哪来、三步用法（打开 → 9 个选项读盘 → 验证/应用/收尾）、`隐藏` vs `清除` vs `重做`、420/侧栏/置顶、FAQ、限制与下一步；嵌 `classic-mefr-als-*.png` 截图 |

## 三个引擎

### 1) `coach` — sudoku.coach 官方 hint（`scripts/solvers/coach/next-hint.mjs`）

- **怎么来的**：本地镜像 `dsh/plugins/sudoku-live/public/sudoku-coach/js/jCfXtZb-*.js`（技巧注册 + hint/step 引擎）与 `jCfXtZs-*.js`（盘面/约束求解）与线上 `https://sudoku.coach/zh-cn/s/Mefr` 同 hash；用 Node `vm` 提供 worker 全局（`self/TR/...`）直接执行官方 bundle，不是重写。
- **官方 hint 两遍算法**（`Zf jX2em.jX4a5`）：
  - Pass 1 永远清空候选（= 全量合法候选）跑；只有得到 **basic**（`jXv2/jX178/jXv3/jX10j/jX51u/jX179`：删数/最后数/排除法/唯一余数）才采用；
  - 否则 Pass 2 用**所选候选模式**（`user` = 你的候选标记；无标记的格按「任意数」；`full` = 全量）按注册顺序取第一个有 finding 的启用技巧。
- **本盘面**：`user` → Pass1 Hidden Pair（非 basic，忽略）→ Pass2 `jX10o` Nishio Forcing Chain/Net（西尾强制链/强制网）→ 删 `r4c3:7`（row 4 无 5，6 格网）；`full` → Hidden Pair 删 `r4c4:7, r6c5:1`。
- **输出**：`technique`/`techniqueZh`/`techniqueKey`/`tier`/`eliminations`/`placements`/`start`/`pattern`（非 forcing 类）/`net`（官方网 + `chains`（强/弱链）+ `summaryZh`/`summaryEn` + `ranking`）/`hintFlow`（pass1/pass2/chosenPass）/`explanation`（官方 zh 文案，保留原样）/`explanationEn`/`cleanCheck`（`--verify` 时）。

### 2) `hodoku` — HoDoKu 求解器（`scripts/solvers/hodoku/`）

- **怎么来的**：HoDoKu（`wyzelli/HoDoKu`，`dist/HoDoKu.jar` / 2.2.4+ 源码；`solver/SudokuSolver.java`、`solver/SudokuStepFinder.java`、`solver/TablingSolver.java`、`sudoku/Options.java`）；`getHint()` 按 `Options.solverSteps` 的默认顺序逐个技巧尝试，**第一个非空 step 就是提示**。默认顺序大致：Full House → Naked/Hidden Single → Locked Pair/Triple → Locked Candidates 1/2 → Naked/Hidden Pair/Triple/Quad → X-Wing/Swordfish/Jellyfish → Remote Pair → BUG+1 → Skyscraper/2-String Kite/Turbot Fish/Empty Rectangle → W/XY/XYZ-Wing → Uniqueness 1–6/Hidden/Avoidable Rectangle → Finned/Sashimi fish → Sue de Coq → Simple/Multi Colors → X/XY-Chain → Nice Loop/AIC → Grouped NL/AIC → ALS XZ/XY-Wing/Chain → Franken/Finned/Mutant fish… → **Forcing Chain (8500) → Forcing Net (8600)** → Template → **Brute Force (8900)**；后面还有追加的 Grouped Nice Loop、Empty Rectangle、Hidden/Avoidable Rectangle、Simple/Multi Colors、Kraken Fish、Turbot Fish 等（排序见报告）。
- **本盘面**：`user` → 前面技巧均不命中 → **ALS XY-Wing**（`0902|axy`，UNFAIR 320）：`A=r4c1468 {12578}, B=r135689c3 {2356789}, C=r2c124789 {2345679}, X,Y=5,9, Z=7,8` → 删 `r4c3:7`、`r4c3:8`；`full` → **Locked Candidates Type 1 (Pointing)**（`0100|lc1`，MEDIUM 50）：`7 in b3 => r2c1<>7`。
- **注意**：HoDoKu 没有单独叫「Nishio」的类型；它的 Forcing Chain / Forcing Net 在 8500 / 8600，排在 ALS XY-Wing（320）之后。所以同是「用户候选」，HoDoKu 先给 ALS XY-Wing（一步删 `r4c3:7`+`r4c3:8`），官方给 Nishio `r4c3:7`；两者指向同一格，官方下一步的下一候选也是 `r4c3:8`。
- **输出**：`technique`/`techniqueEn`/`difficulty`（base score）/`eliminations`/`placements`/`chain`（step 的 chain/steps）/`explanation`/`raw`；ALS XY-Wing 步骤另带 **`als` 结构化记号**（`groups A/B/C` + `rc X/Y` + `z` + `targets`；从 `getAlses()`/`getEndoFins()`/`getFins()`/`getCandidatesToDelete()` 反推，`restrictedCommons` 在 XY-Wing 步骤里为空；不可表达时 `{"supported":false,"reason":…}`）。映射与视觉记号见 [`als-notation.md`](als-notation.md)。

### 3) `ours` — 本地引擎（`candidates.mjs` 内联 + `scripts/solvers/ours/forcing.mjs`）

- `find`：本项目 `dsh/plugins/sudoku-board/lib/techniques.mjs` 的已实现检测器（47 技巧目录里已实现的一部分；Nishio/ALS/强制链等为 catalog-only）。`user` 0 条；`full` 15 条。
- `forcing`：对每个候选 assume-true → 裸单 + 隐单传播 → 首个矛盾；按步数排序（`nishio` = 单元无位置；`forcing-chain` = 格空/重复）；另给 assume-false → 矛盾的落子候选。
- 定位：**复核 / 兜底**。它验证 `r4c3:7`、`r4c3:8` 确实为假（28/29 步），但它按「步数」自定排序、不含官方恰 2 候选强链规则，也不含 ALS XY-Wing；`r4c1:2`（11 步）在官方 `jX10o` 候选里根本不存在。不要拿它当唯一答案。

## 候选模式：`user` vs `full`

- `--mode user`：用 `state.candidates`（你的候选标记；没标的格按「任意数字」）。**sudoku.coach 提示系统**的工作方式（官方 FAQ：删数技巧依赖你输入的候选数；提示只看 cell candidates，不看宫候选）。
- `--mode full`：忽略 `candidates`，由 `givens + values` 重算全量合法候选；近似「官方 solver / 只按已知数的 HoDoKu」。
- 两者可以差很多：`71064506` 里 `user` 146 个候选、`full` 170 个（你手删了 24 个）；官方在 `full` 给 Hidden Pair（删 `r4c4:7,r6c5:1`），在 `user` 给 Nishio（删 `r4c3:7`）。**报候选时必须说清是哪种候选集**，否则就会像上一轮那样对不上。

## 作为「hint / 下一步」的约定

1. 盘面来源：有 tag/quote → 读 `snapshots/<stateId>.json`（`--ref`）；无 tag → `--current` / sidebar；不要猜。
2. 先跑 `node scripts/solvers/candidates.mjs --ref <id> --mode user`（默认 `both` 也行，但给用户看时先说清 user/full）。
3. 输出顺序：先 **sudoku.coach 官方**（当前提示系统的 next hint），再 **HoDoKu**（不同技巧体系/顺序），再 **ours**（兜底/复核）；不一致时说明原因（候选集不同 / 技巧顺序不同 / 一步删几个不同），不要合并成一句含糊的「下一步」。
4. 强制网/链要**结构 + 人话**都给：起点、被证伪的候选/单元、每一步是强链（恰 2 候选共轭）还是弱链（同格/同数），以及可读版推导（`coach` 的 `net.summaryZh` 已给）。不要只说「试出来矛盾」。
5. **ALS XY-Wing 作为提示**：用 `als` 记号落卡（`apply {op:"als",notation}`；需要干净提示卡时先 `clearFills/clearLinks/clearCandColors/clearTwoNets/clearAls` + `removeCandidates`；视觉与校验见 [`als-notation.md`](als-notation.md)）。当前盘面首个 ALS XY-Wing 提示卡：`@Mefr#dca55633`（删 `r4c3:7,8`，A/B/C、X=5、Y=9、Z=7,8）。卡片/侧栏工具条（有 `als` 记号时）多一个 **`ALS` 页签**，可 `隐藏/显示` 或逐层开关 A/B/C、X/Y、Z、目标；图例只读并随层变暗/收起（仅视图，不改盘/快照；见 §3.1）。
5. 用户要求才 `apply`；不改盘不剧透完整解。若用户问「为什么/怎么推」，按候选清单解释，不要动盘。
6. 落盘时（如用户选 `r4c3:7` 或 `r4c3:7+r4c3:8`）：`sudoku_board({action:'apply', base:'@Mefr#<stateId>:...', ops:[{op:'removeCandidates', cells:['r4c3'], digits:[7,8]}, ...]})`；不要手工造卡。

## 复现 / 自测

```bash
# 官方 bundle 拆解自测（42/42：两遍 pass、技巧顺序、Nishio 10 条、快照演化、clean-room 校准…）
node scripts/solvers/coach/selftest.mjs

# 官方 next hint（user / full）
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --text
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --verify --json | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["net"]["summaryZh"])'

# HoDoKu harness（见 scripts/solvers/hodoku/README.md）
node scripts/solvers/hodoku/next-step.mjs --ref 71064506 --mode user --json

# 三引擎并列
node scripts/solvers/candidates.mjs --ref 71064506
```

## 局限

- 两个引擎都只支持 classic 9×9（不支持 chaos/MaEw 的未知区域/和值/颜色约束）；本工具只读盘面/候选、不改盘。
- `coach`：官方 bundle 在 Node `vm` 中运行（非浏览器真实点击）；两遍 pass 行为与官方代码一致、42 项自测 + 10/10 Nishio 条目与 clean-room 一致；`net.summaryZh` 等可读展开是我们加的，不是官方原文（官方原文保留在 `explanation`/`explanationHtml`）。非 forcing 类只解出 `pattern`（不逐个技巧展开链）。
- `hodoku`：`getHint()` 取默认 `solverSteps` 第一个命中；不同版本/配置（启用/禁用技巧、难度阈值）会改变第一个命中；harness 默认等价于 HoDoKu 默认配置；更多细节见报告。
- `ours`：`find` 的检测器覆盖有限（没有 ALS XY-Wing、Nishio、绝大多数 forcing 技巧）；`forcing` 是自实现搜索，只适合复核/兜底；`forcing` 的「步数」不是官方难度。
- 候选集是「用户当前盘面」；若用户手删过候选（如 `71064506`），官方 hint 与全量求解器可能给出完全不同的 next step —— 这属于预期，不是 bug。
- 不输出完整解；验证仅用程序/唯一解做布尔核验，不落盘、不剧透。
