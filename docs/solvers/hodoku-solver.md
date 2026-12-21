# HoDoKu 求解器拆解 + next-step 候选 harness

> 范围：HoDoKu（`wyzelli/HoDoKu` main，`dist/HoDoKu.jar`，HoDoKu 2.2.4 维护分支；另用 `HoDoKu-2.6.0.jar` 探针复核 user/full 第一命中一致），classic 9×9。
> 产物：[`scripts/solvers/hodoku/`](../../scripts/solvers/hodoku/)（`next-step.mjs`、`java/HodokuNext.java`、`vendor/HoDoKu.jar`、`README.md`）；入口/用法见 [`README.md`](README.md)；与 sudoku.coach 对照见 [`mefr-71064506-candidates.md`](mefr-71064506-candidates.md)。
> 不写完整解；只给 next-step 候选、删数/落子、链/步骤。

## 0. 关键结论（TL;DR）

1. **HoDoKu 没有单独的「Nishio」技巧类型**。它的强制链体系是 `FORCING_CHAIN`（8500，含 Contradiction / Verity 子型）与 `FORCING_NET`（8600，含 Contradiction / Verity），排在 ALS、Nice Loop、鱼、翼、染色等之后；`BRUTE_FORCE`（8900）在最后。
2. **`getHint` 的选择规则 = 按默认 `solverSteps` 顺序逐个技巧试，第一个非空 step 就是 next hint**（`SudokuSolver.java:414/440/458/466`；`Options.solverSteps` 由 `DEFAULT_SOLVER_STEPS` 按 `index` 排序得到，`Options.java:86/804/856`）。
3. **Mefr `71064506`（user = 用户手删后的 146 候选）**：前面的技巧全部不成立 → 第一个命中 **Almost Locked Set XY-Wing**（`ALS_XY_WING`，`0902|axy`，UNFAIR，base score 320）→ 删 **`r4c3:7`、`r4c3:8`**。
   `Almost Locked Set XY-Wing: A=r4c1468 {12578}, B=r135689c3 {2356789}, C=r2c124789 {2345679}, X,Y=5,9, Z=7,8 => r4c3<>7, r4c3<>8`
4. **Mefr `71064506`（full = 只按 30 个已知数重算的 170 候选）**：第一个命中 **Locked Candidates Type 1 (Pointing)**（`LOCKED_CANDIDATES_1`，`0100|lc1`，MEDIUM，base score 50）→ `7 in b3 => r2c1<>7`（删 **`r2c1:7`**）。
5. **和 sudoku.coach 官方不冲突且指向同一格**：官方在 user 候选给 **Nishio Forcing Chain/Net → 删 `r4c3:7`**（第 4 行无 5，6 格网）；HoDoKu 给 ALS XY-Wing → 删 **`r4c3:7` 与 `r4c3:8`**（一步删两个）；官方在 `r4c3:7` 删掉后的下一 Nishio 候选第一也正是 `r4c3:8`。所以两边在本盘面是「同一格、一步删一个 vs 一步删两个、技巧顺序不同」，不是结论矛盾。
6. **HoDoKu 的 Forcing Chain/Net 在本盘面**（若禁用 ALS 等前序技巧才会轮到）：
   - user 候选：`Forcing Chain Contradiction in r1 => r1c2<>6`（4 条链/链长 20；删 `r1c2:6`）；`Forcing Net Verity => r1c4=6`（3 条链/链长 61；落 `r1c4=6`）。
   - full 候选：`Forcing Chain Contradiction in r1 => r1c2<>3`（4 条链/20）；`Forcing Net Verity => r1c4=6`（3 条链/61）。
   - 这些与官方 `jX10o` 的 `r4c3:7` 不是同一条；因为 ALS XY-Wing（320）在默认顺序里早于 Forcing Chain（500）/Net（700），HoDoKu 的 next hint 不会轮到 forcing。
7. **可复现**：`node scripts/solvers/hodoku/next-step.mjs --ref 71064506 --mode user|full --json`；Java driver 直接调用 HoDoKu 类（无 GUI），首次运行自动 `javac` 到 `build/`。

---

## 1. 来源与证据基线

- **jar**：`vendor/HoDoKu.jar`（2,216,641 bytes；`https://raw.githubusercontent.com/wyzelli/HoDoKu/main/dist/HoDoKu.jar`）。该 repo README 说明它是 hobiwan 的 HoDoKu 2.2.0 分支维护版，changelog 到 2.2.4（Build 150, 2022-01-05）。
- **源码**（`wyzelli/HoDoKu` main，`src/`，经 `raw.githubusercontent.com` 拉取；GitHub codeload 慢/截断，单文件 raw 很快）：
  - `src/solver/SudokuSolver.java`、`SudokuStepFinder.java`、`TablingSolver.java`、`ChainSolver.java`、`AlsSolver.java`、`MiscellaneousSolver.java`、`SimpleSolver.java`、`FishSolver.java`、`WingSolver.java`、`ColoringSolver.java`、`UniquenessSolver.java`、`SingleDigitPatternSolver.java`、`BruteForceSolver.java`…
  - `src/sudoku/Options.java`（`DEFAULT_SOLVER_STEPS`、`copyStepConfigs` 排序）、`SolutionType.java`（`getStepConfig` 的父子类型映射）、`SolutionStep.java`、`StepConfig.java`、`Candidate.java`、`Sudoku2.java`…
- **2.6.0 交叉探针**：`HoDoKu-2.6.0.jar` 用同一段 driver 逻辑跑 `71064506` user/full，第一命中与 2.2.4 相同（user = ALS XY-Wing `0902|axy`，del `r4c3:7,r4c3:8`；full = LC1 `0100|lc1`，del `r2c1:7`）。本报告的行号/源码引用均指 `wyzelli/HoDoKu` main 的 2.2.4 快照。
- **driver**：`scripts/solvers/hodoku/java/HodokuNext.java`（见 §7）。不使用 HoDoKu GUI；只调用 `solver.*` / `sudoku.*` 类。

---

## 2. `getHint` 选择规则（源码级）

1. `SudokuSolver.getHint(Sudoku2 sudoku, boolean singlesOnly)`（`SudokuSolver.java:414`）：
   - 暂存/设置 `maxLevel = EXTREME`、`level = EASY`，`setSudoku(sudoku)`，调用私有 `getHint(singlesOnly)`，再恢复现场。
2. 私有 `getHint(boolean singlesOnly)`（`:440`）→ `getHint(singlesOnly, Options.getInstance().solverSteps, false)`（`:458`）。
3. `getHint(boolean, StepConfig[], boolean)`（`:458`）：
   - `for (int i = 0; i < solverSteps.length; i++)`（`:466`）；
   - `if (!solverSteps[i].isEnabled()) continue;`（跳过禁用技巧）；
   - `singlesOnly` 时只允许 `HIDDEN_SINGLE / NAKED_SINGLE / FULL_HOUSE`；
   - `hint = getStepFinder().getStep(type)`（`:487` 附近）；
   - **`hint != null` → `score += baseScore`，若 level/score 不超上限 → `return hint;`**（`:489–510` 的第一个非空即返回）。
4. `Options` 的默认表：
   - `DEFAULT_SOLVER_STEPS`（`Options.java:86`）里的数组顺序**不是**最终顺序（末尾追加了 3170/4010/4030/5330/5360/5650/8450/3120 等条目）；
   - `Options.resetAll()`（或实例初始化）→ `copyStepConfigs(..., noSort=false)` → `Arrays.sort(dest)`（`Options.java:856`），`StepConfig.compareTo`（`StepConfig.java:134`）按 `index` 排序 → **最终顺序 = index 升序**。
   - `enabled=false` 的默认项会被 `getHint` 跳过：Squirmbag/Whale/Leviathan（2500–2700）、Sashimi/部分 Finned 大阶鱼、Death Blossom（6000）、部分 Franken/Mutant 鱼（6300/6400–6600、6900–7200、7300–8400 等）、Kraken Fish（8450）、Template Set/Delete（8700/8800）等；**Forcing Chain（8500）、Forcing Net（8600）、Brute Force（8900）默认 enabled**。
5. `SudokuStepFinder.getStep(SolutionType type)`（`SudokuStepFinder.java:273`）：按 `solvers[]` 顺序委托；`solvers[]` 初始化见 `:225–239`（`SimpleSolver`、`FishSolver`、`SingleDigitPatternSolver`、`UniquenessSolver`、`WingSolver`、`ColoringSolver`、`ChainSolver`、`AlsSolver`、`MiscellaneousSolver`、`TablingSolver`、`TemplateSolver`、`BruteForceSolver`…）。
6. **强制链/网**（`TablingSolver`）：
   - `getStep(FORCING_CHAIN / FORCING_CHAIN_CONTRADICTION / FORCING_CHAIN_VERITY)`：`withGroupNodes = true; getForcingChains();` 结果 `Collections.sort(steps, tablingComparator); return steps.get(0);`（`TablingSolver.java:351–362`）。
   - `getStep(FORCING_NET / ..._CONTRADICTION / ..._VERITY)`：`getForcingNets()` 同理（`:363–375`）。
   - `getForcingChains()` → `chainsOnly = true` → `doGetForcingChains()`（`:633/699`）；`getForcingNets()` → `chainsOnly = false`（`:642`）；`checkForcingChains()`（`:757`）先生成 Forcing Chain，再按 `isNet()` 迹象把 step 类型改成 `FORCING_NET_CONTRADICTION` / `FORCING_NET_VERITY`（`:896–900`）。
   - 因此一个 `getHint()` 在默认顺序里命中 `FORCING_CHAIN` 时，返回的 `SolutionStep.getType()` 可能是 `FORCING_CHAIN_CONTRADICTION` 或 `FORCING_CHAIN_VERITY`；`SolutionType.getStepConfig(type)` 会把它们映射回 `FORCING_CHAIN` 取难度分（`SolutionType.java:379–383`）。
   - `BRUTE_FORCE` 默认 enabled 且排在 8900；若前面全不成立，hint 会落到 Brute Force（本盘面 full/user 都被更早的技巧截住，不会走到）。
7. **落子 vs 删数**：`SolutionStep.getIndices()/getValues()` 对不同技巧含义不同——Locked Candidates 里是定义域格（如 `indices=[15,16] values=[7]`），不是落子；`type.isSingle()` / `FORCING_*_VERITY` 才是落子。harness 的 `placements` 只在 `type.isSingle()`、`FORCING_CHAIN_VERITY`、`FORCING_NET_VERITY`、`FULL_HOUSE` 时取 `indices/values`；`eliminations` 一律取 `getCandidatesToDelete()`。

---

## 3. 默认顺序（index 升序，enabled 项）

按 `Options.DEFAULT_SOLVER_STEPS` + `index` 排序后的分组（完整表可由 `getStepFinder` 扫/`Options.solverSteps` 导出；`out260` 探针里有 100→8900 全表）：

- **Singles**：100 Full House、200 Naked Single、300 Hidden Single。
- **Intersections**：1000 Locked Pair、1100 Locked Triple、1200 Locked Candidates Type 1 (Pointing)、1210 Locked Candidates Type 2 (Claiming)。
- **Subsets**：1300 Naked Pair、1400 Naked Triple、1500 Hidden Pair、1600 Hidden Triple、2000 Naked Quadruple、2100 Hidden Quadruple。
- **Basic fish**：2200 X-Wing、2300 Swordfish、2400 Jellyfish（2500–2700 Squirmbag/Whale/Leviathan 默认禁用）。
- **其它 HARD 类**：2800 Remote Pair、2900 BUG+1、3000 Skyscraper、3100 2-String Kite、3120 Turbot Fish、3170 Empty Rectangle、3200 W-Wing、3300 XY-Wing、3400 XYZ-Wing。
- **Uniqueness**：3500–4000 Uniqueness Test 1–6、4010 Hidden Rectangle、4020 Avoidable Rectangle Type 1、4030 Type 2。
- **Finned/Sashimi fish**：4100 Finned X-Wing、4200 Sashimi X-Wing、4300 Finned Swordfish、4400 Sashimi Swordfish、4500 Finned Jellyfish、4600 Sashimi Jellyfish、…（部分大阶默认禁用）。
- **Sue de Coq**：1101→ index 5300 附近（`Sue de Coq`；`out260` 里在 5200 之后、Simple Colors 之前命中）。
- **Coloring / Chains**：`Simple Colors`、`Multi Colors`、`X-Chain`、`XY-Chain`（index 54xx 附近）、`Nice Loop/AIC`（5600；含 AIC 子型映射）、`Grouped Nice Loop/AIC`（5650）、`ALS XZ-Rule`（5700）、`ALS XY-Wing`（5800）、`ALS Chain`（5900）。
- **Franken/Mutant fish**：6100 Franken X-Wing、6200 Franken Swordfish、6700/6800 Finned Franken X-Wing/Swordfish（其余默认禁用多）。
- **Forcing**：**8500 Forcing Chain（enabled）**、**8600 Forcing Net（enabled）**。
- **Template**：8700/8800（默认禁用）；**Brute Force**：8900（enabled）。
- 末尾：Incomplete Solution（2147483646，禁用）、Give Up（2147483647，enabled；`getHint` 的 `GIVE_UP` 是最后兜底）。

> 注：不同 HoDoKu 版本/设置的 `solverSteps` 可能不同（用户可在 GUI 里启用/禁用、改难度）；本 harness 用 `Options.resetAll()` 的默认配置。

---

## 4. Mefr `71064506` 实跑

盘面：30 个已知数（23 givens + 7 手填），51 个空格；`user` 候选 146 个（相对全量 170 个删了 24 个：`r1c2:3,r1c3:3,r1c8:8,r2c1:7,r2c2:3,r2c2:4,r2c8:4,r4c3:2,r4c4:7,r6c2:4,r6c5:1,r7c2:2,r7c4:7,r7c6:1,r8c4:4,r8c6:1,r8c8:1,r8c8:4,r9c2:2,r9c4:2,r9c4:3,r9c8:1,r9c8:2,r9c8:3`）。

### 4.1 user 模式（你的当前候选）：ALS XY-Wing

- 逐技巧扫描（`Probe`：`options.solverSteps` 顺序，enabled 项逐个 `getStep(type)`）——在 ALS XY-Wing 之前**全部不命中**：
  Full House、Naked Single、Hidden Single、Locked Pair、Locked Triple、LC1、LC2、Naked Pair、Naked Triple、Hidden Pair、Hidden Triple、Naked Quadruple、Hidden Quadruple、Swordfish、Turbot Fish、XY-Wing、Finned X-Wing、Finned Swordfish、Finned Jellyfish、Sue de Coq、Simple Colors、Multi Colors、X-Chain、XY-Chain、Nice Loop/AIC、Grouped Nice Loop/AIC、ALS XZ-Rule。
- **第一个命中**：`Almost Locked Set XY-Wing`（`ALS_XY_WING` / `0902|axy`，UNFAIR，base score 320）
  - `eliminations = [r4c3:7, r4c3:8]`；`placements = []`；`chainAnz = 0`（无链式步骤，`toString(2)` 一行）。
  - `toString(2)`（= harness 的 `explanation`）：
    `Almost Locked Set XY-Wing: A=r4c1468 {12578}, B=r135689c3 {2356789}, C=r2c124789 {2345679}, X,Y=5,9, Z=7,8 => r4c3<>7, r4c3<>8`
  - **结构化 `als` 记号**（2026-12-21 晚新增；`HodokuNext.alsNotation`）：`groups.A/B/C` 来自 `getAlses()`（添加顺序 a,b,c），`rc` 从 `getEndoFins()` 反推（`endoFins` 是 RC 数字在两侧组的全部出现；HoDoKu 的 ALS XY-Wing 步骤不写 `restrictedCommons`；只在 A/C 出现→X，只在 B/C 出现→Y），`z` = `getFins()` 的不同数字，`targets` = `getCandidatesToDelete()` 按格归并；`r4c4:5 ↔ r2c4:5` 同列互见、`r1c3:9 ↔ r2c2:9` 同宫互见（`X=5` 连 A–C、`Y=9` 连 B–C）。双 RC 连接/缺 X/Y/无 fins 等不可表达情形输出 `{"supported":false,"reason":…}`。`next-step.mjs --json` 带 `als`；`--text` 多一行 `als-notation: …`；`candidates.mjs` 人读输出也带 `ALS notation:` 行。映射/记号规范见 [`als-notation.md`](als-notation.md)。
  - 三个 ALS（按**你的 user 候选**逐格并集核对，与 HoDoKu 输出一致）：
    - `A = r4c1,r4c4,r4c6,r4c8`（4 格）：r4c1{2,7,8} ∪ r4c4{2,5} ∪ r4c6{1,7} ∪ r4c8{1,8} = **{1,2,5,7,8}**（5 候选，N+1）✓
    - `B = r1c3,r3c3,r5c3,r6c3,r8c3,r9c3`（6 格）：{2,6,8,9}∪{3,6,7,8}∪{3,7}∪{2,5,6,8}∪{2,3,5,8}∪{2,3} = **{2,3,5,6,7,8,9}**（7 候选，N+1）✓
    - `C = r2c1,r2c2,r2c4,r2c7,r2c8,r2c9`（6 格）：{2,3,4}∪{2,6,9}∪{3,5,6}∪{4,7}∪{2,3,7}∪{2,3,6} = **{2,3,4,5,6,7,9}**（7 候选，N+1）✓
    - `X,Y=5,9`，`Z=7,8`；`r4c3` 同时看见 A（同行 4 格）与 B（同列 6 格）里的 `Z=7/8` → `r4c3<>7, r4c3<>8`。
  - 独立复核：`candidates.mjs` 的 ours 搜索也判定 `r4c3=7`（28 步）与 `r4c3=8`（29 步）都会矛盾，即两候选确为假（真解不含它们）。
- 若禁用 ALS 系后继续扫（同一默认顺序）：
  - `ALS Chain` 不命中；
  - **Forcing Chain**（8500）命中：`Forcing Chain Contradiction in r1 => r1c2<>6`，`del=[r1c2:6]`，`chainAnz=4 chainLen=20`（4 条链：`r1c2=6→r1c2<>2`；`r1c2=6→r1c2<>4→r5c2=4→r5c2<>3→r5c3=3→r9c3<>3→r9c3=2→r1c3<>2`；`r1c2=6→r1c2<>4→r1c8=4→r1c8<>2`；`r1c2=6→r3c23<>6→r3c9=6→r3c9<>8→r1c9=8→r1c9<>2`）；
  - **Forcing Net**（8600）命中：`Forcing Net Verity => r1c4=6`，`indices=[3] values=[6]`（落 `r1c4=6`），`chainAnz=3 chainLen=61`。
- 结论：**HoDoKu 默认 next hint = ALS XY-Wing，删 `r4c3:7` 与 `r4c3:8`**。

### 4.2 full 模式（只按 30 个已知数）：Locked Candidates Type 1 (Pointing)

- 逐技巧扫描：在 LC1 之前只有 Full House / Naked Single / Hidden Single / Locked Pair / Locked Triple，均不命中；
- **第一个命中**：`Locked Candidates Type 1 (Pointing)`（`LOCKED_CANDIDATES_1` / `0100|lc1`，MEDIUM，base score 50）
  - `indices=[15,16] values=[7]`（定义域：盒 3 里 7 只在 `r2c7`/`r2c8` 两格），`del=[r2c1:7]`；
  - `toString(2)`：`Locked Candidates Type 1 (Pointing): 7 in b3 => r2c1<>7` → **删 `r2c1:7`**。
- 之后（同一顺序，若继续扫）还会依次命中：LC2 Claiming（`7 in r3 => r2c1<>7`）、Naked Pair、Naked Triple、Hidden Pair、Hidden Quadruple、Swordfish、Turbot Fish、XY-Wing（`4/7/1 in r46c6,r5c4 => r6c5,r78c6<>1`）、Finned X-Wing、Finned Swordfish、Finned Jellyfish、Sue de Coq、Simple Colors、Multi Colors、X-Chain、XY-Chain、Nice Loop/AIC、Grouped Nice Loop/AIC、**ALS XZ-Rule**（`r2c1<>7`）、**ALS XY-Wing**（full 下 `Z=2,7,8` → `r4c3<>2, r4c3<>7, r4c3<>8`）、ALS Chain、Franken X-Wing、Franken Swordfish、Finned Franken X-Wing/Swordfish、**Forcing Chain**（`r1c2<>3`，4 链/20）、**Forcing Net**（`Forcing Net Verity => r1c4=6`，3 链/61）——但 `getHint` 在第一个命中 LC1 就返回了。
- 对照 user 模式：ALS XY-Wing 的 `A/B/C` 集合不变，但 `r4c3:2` 在 user 候选里已被手删，所以 user 下只删 `r4c3:7, r4c3:8`（`Z=7,8`）；full 下 `r4c3:2` 还在，就一起删 `r4c3:2,7,8`（`Z=2,7,8`）。**只要 LC1（MEDIUM 50）在 full 顺序里最靠前，HoDoKu 的 next hint 就选它。**

---

## 5. 与 sudoku.coach 官方对照

| | sudoku.coach 官方 hint（`next-hint.mjs`） | HoDoKu（`next-step.mjs`） |
|---|---|---|
| **user 候选** | Pass1 Hidden Pair（非 basic）忽略 → Pass2 **Nishio Forcing Chain/Net（`jX10o`，tier 6，西尾强制链/强制网）**：假定 `r4c3=7`，3 条强/弱链（6 格）→ 第 4 行的 5 全假 → **删 `r4c3:7`** | 前序技巧全不中 → **ALS XY-Wing（`ALS_XY_WING`，UNFAIR 320）** → **删 `r4c3:7`、`r4c3:8`** |
| **full 候选** | **Hidden Pair（`jX1be`，tier 1）**：宫 5 {2,5} 在 r4c4/r6c5 → 删 `r4c4:7`、`r6c5:1` | **Locked Candidates Type 1 (Pointing)**（`LOCKED_CANDIDATES_1`，MEDIUM 50）：7 in b3 → **删 `r2c1:7`** |
| **后续** | `r4c3:7` 之后 Nishio 候选第一 = `r4c3:8`（row 4 无 5，len 6） | 禁用 ALS 后才轮到 Forcing Chain（user：`r1c2<>6`；full：`r1c2<>3`）→ Forcing Net Verity `r1c4=6` |

**要点**：
- user 候选下两者都指向 **`r4c3` 的候选**：官方一次删 `r4c3:7`（下一步 `r4c3:8`），HoDoKu 一步删 `{r4c3:7, r4c3:8}`；不是同一技巧，也不是同一「删数个数」，但结论相互覆盖（`r4c3:7` 共同；HoDoKu 多给 `r4c3:8`，正好是官方下一候选）。
- 差异来源是**技巧顺序**：官方先 Pass1 单数类（全量）→ Pass2 按 `jXhg` 顺序（Hidden Pair 在 user 盘面 0 删数被跳过；AIC 等不中；`jX10o` Nishio 命中）；HoDoKu 按 `solverSteps`（LC/鱼/翼/染色/链/ALS…）→ user 盘面 ALS XY-Wing 命中；full 盘面 LC1 命中。
- HoDoKu 没有叫「Nishio」的类型；其 Forcing Chain/Net 是 8500/8600，位于 ALS（5800）之后，所以在默认顺序里被 ALS XY-Wing「截胡」。若用户/报告要「西尾强制网」，看 sudoku.coach 侧；HoDoKu 侧对应的是 Forcing Chain / Forcing Net（本盘面会先出 ALS）。

---

## 6. 局限 / 未验证

- **版本差异**：`vendor/HoDoKu.jar` 是 `wyzelli/HoDoKu` main 的 2.2.4 维护分支；`HoDoKu-2.6.0.jar` 只做了 user/full 第一命中交叉复核（一致），未逐行比对 2.6.0 源码；HoDoKu 官方原版（SourceForge 2.3.2）未单独跑（其源码/下载在本机较难取；接口应相同，但默认 `solverSteps` 可能有差异）。
- **默认配置**：harness 用 `Options.resetAll()`（默认 `solverSteps`、默认启用/禁用）；用户若在 GUI 改过技巧开关/难度阈值/训练模式，命中会变。`getHint` 只返回**一条** next step；不输出 solution path/后续步骤（避免剧透完整解）。
- **不验证盘面合法性**：`Sudoku2.setSudoku`/`delCandidate` 假定输入 values/candidates 合法；本盘面 `checkSudoku()=true`、候选含真解（`status=VALID`）。错误输入行为未覆盖（HoDoKu 的校验/状态 API 未包装进 harness）。
- **未在 HoDoKu GUI 里逐点击验证**：harness 直接调用 `getHint`（与 GUI「提示」按钮同一入口 `SudokuSolver.getHint`）；`indices/values` 语义按 `type.isSingle()`/Verity 过滤，属实现级判断（对 lock/fish 等已在 `out260` 探针核对过不是落子）。
- **ALS XY-Wing 的「X,Y / Z」解释**：`toString(2)` 只给 `X,Y=5,9` 不区分哪条连 A–C / B–C；harness 按 `endoFins` 单元格归属确定 `X=5 (A–C)`、`Y=9 (B–C)`（`als-notation.md` §2.3）。删数 `r4c3:7`/`r4c3:8` 已用本地反证搜索独立确认。记号只覆盖单 RC 的 ALS XY-Wing；双 RC/ALS-XZ/ALS Chain 等留给后续（`supported:false`）。
- **只支持 classic 9×9**；不支持 chaos（MaEw）的未知区域/颜色/和值。
- `vendor/HoDoKu.jar` 是 GPL 开源二进制（HoDoKu），仅本机工具用途；若要公开分发请遵循其许可。`build/` 为生成物不入 git；首次运行需本机有 JDK（`javac`/`java`）。

---

## 7. Harness 构建 / 运行

```bash
# 1) 直接跑（首次自动 javac；需要本机 JDK；自动找 openjdk@21/bin 等）
node scripts/solvers/hodoku/next-step.mjs --ref 71064506 --mode user --json
node scripts/solvers/hodoku/next-step.mjs --ref 71064506 --mode full --json
node scripts/solvers/hodoku/next-step.mjs --ref 71064506 --mode user --text

# 2) 任意 state 文件（snapshot 形状：{variant, givens, values, candidates}）
node scripts/solvers/hodoku/next-step.mjs --state /path/to/state.json --mode user --json

# 3) 手工重编译（可选）
/opt/homebrew/opt/openjdk@21/bin/javac -cp scripts/solvers/hodoku/vendor/HoDoKu.jar \
  -d scripts/solvers/hodoku/build scripts/solvers/hodoku/java/HodokuNext.java
```

- `next-step.mjs`：读 state → 拼 81 位 `values`（givens+values 合并）→ `user` 模式把「全量合法候选 − state.candidates」列为 `--dels`（无候选标记的格不删）→ `java ... HodokuNext --values <81> --mode user|full --dels <...>` → 解析 JSON、补 `engine/mode/state` → 输出。
- `java/HodokuNext.java`：`Options.resetAll()`；`Sudoku2.setSudoku(values)`；user 模式逐条 `delCandidate`；`SudokuSolver.setSudoku(s)`；`SolutionStep st = solver.getHint(s, false)`；输出 `technique/techniqueKey/difficulty/difficultyLevel/eliminations/placements/chain/als/explanation`。`placements` 仅 `isSingle()`/Verity/Full House 时取 `indices/values`（Locked Candidates 的 `indices/values` 是定义域，不是落子）；`chain` 对 `getChains()` 长度做保护（某些技巧 `chainAnz` 与 list 长度不一致）；`als` 仅 `ALS_XY_WING` 步骤计算（`alsNotation`：`getAlses()`/`getEndoFins()`/`getFins()`/`getCandidatesToDelete()` → A/B/C、X/Y、Z、targets；其它技巧为 `null`）。
- 依赖：`vendor/HoDoKu.jar`（已随仓库；可用 `HODOKU_JAR` 覆盖）、JDK（`JAVA_HOME`/`JAVA_BIN`/`JAVAC_BIN`/`/opt/homebrew/opt/openjdk@21/bin` 等；本机 PATH 上的 `java` 是坏 stub）。
- 自测：`candidates.mjs --ref 71064506 --mode user --engines hodoku` 与 `--mode full` 应分别输出 ALS XY-Wing（`r4c3:7,r4c3:8`）与 LC1（`r2c1:7`）；另 `369e2254`（旧快照）应命中 Naked/Hidden Single 一类（可作第二 case）。
