# HoDoKu next-step harness（`scripts/solvers/hodoku/`）

把 **HoDoKu** 的真实求解器（`Options` / `Sudoku2` / `SudokuSolver.getHint`）包成「next-step 候选」入口：按 HoDoKu 默认 `solverSteps` 顺序，返回第一个成立技巧（含删数/落子/链/难度）。拆解见 [`docs/solvers/hodoku-solver.md`](../../../docs/solvers/hodoku-solver.md)。

## 用法

```bash
# 当前 Mefr 盘面 71064506（user = 用户手删后的候选；full = 只按 30 个已知数的全量候选）
node scripts/solvers/hodoku/next-step.mjs --ref 71064506 --mode user --json
node scripts/solvers/hodoku/next-step.mjs --ref 71064506 --mode full --json
node scripts/solvers/hodoku/next-step.mjs --ref 71064506 --mode user --text

# 任意快照 / 临时 state 文件
node scripts/solvers/hodoku/next-step.mjs --state /path/to/state.json --mode user --json

# 在统一「解题候选」CLI 里调用（默认就会找本目录的 next-step.mjs）
node scripts/solvers/candidates.mjs --ref 71064506 --mode user --engines hodoku
```

`--mode user`：从 `givens + values` 得到全量合法候选，再删掉 `state.candidates` 里没有的候选（= 用户手删的 24 个；无候选标记的格按官方/本地约定不删）。`--mode full`：忽略 `candidates`。

## 输出（JSON）

```json
{
  "engine": "hodoku", "mode": "user", "ok": true,
  "technique": "Almost Locked Set XY-Wing", "techniqueKey": "ALS_XY_WING",
  "difficultyLevel": "UNFAIR", "difficulty": 320,
  "eliminations": [{"cell": "r4c3", "digit": 7}, {"cell": "r4c3", "digit": 8}],
  "placements": [],
  "chain": {"chainAnz": 0, "chainLength": 0, "chains": [], "text": "Almost Locked Set XY-Wing: ..."},
  "explanation": "Almost Locked Set XY-Wing: A=r4c1468 {12578}, ... => r4c3<>7, r4c3<>8",
  "state": {"valuesText": "...", "delsCount": 24}
}
```

- `technique` / `techniqueKey` / `difficulty`（base score）/ `difficultyLevel`：HoDoKu `SolutionType` + `SolutionType.getStepConfig(type)`。
- `eliminations`：`getCandidatesToDelete()`（`Candidate.index/value` → `rNcM`）。
- `placements`：仅当 `type.isSingle()` 或 Forcing Chain/Net **Verity** 等真正落子步时取 `getIndices()/getValues()`（Locked Candidates 等技巧的 `indices/values` 是定义域，不是落子，已过滤）。
- `chain`：`getChainAnz()/getChainLength()`、逐条 `getForcingChainString`（`getChains()` 长度做了保护）、`toString(2)`。
- `--text`：人读摘要；`--json`（默认）：上面 JSON。

## 依赖 / 运行环境

- `vendor/HoDoKu.jar`（2,216,641 bytes，来自 `wyzelli/HoDoKu` 的 `dist/HoDoKu.jar`，HoDoKu 2.2.4 维护分支；GPL 开源，仅本机使用）。可用 `HODOKU_JAR=/path/to/HoDoKu.jar` 覆盖。
- `java`/`javac`：脚本自动找能用的 JDK（`JAVA_HOME`、`JAVA_BIN`/`JAVAC_BIN`、`/opt/homebrew/opt/openjdk@21/bin`、`/opt/homebrew/opt/openjdk/bin`、`/usr/local/opt/openjdk/bin`、`PATH` 上的 `java`）。本机 PATH 上的 `java` 是坏 stub，故优先 Homebrew 的 OpenJDK 21。
- 首次运行会把 `java/HodokuNext.java` 编译到 `build/`（`javac -cp vendor/HoDoKu.jar -d build java/HodokuNext.java`），之后复用；`HODOKU_BUILD` 可改目录。`build/` 不入 git。
- 不依赖 HoDoKu 的 Swing GUI：Java driver 只调用 `solver.*` / `sudoku.*` API（`Options.resetAll()` → `Sudoku2.setSudoku` → `delCandidate`（user）→ `SudokuSolver.setSudoku` → `getHint(s, false)`）。
- 只支持 classic 9×9；不改盘；不输出完整解。

## 本盘面（`71064506`）实跑

| 候选模式 | 第一个命中（= next hint） | 删 / 落 | 难度 |
|---|---|---|---|
| `user`（146 候选） | **ALS XY-Wing**（`ALS_XY_WING`，`0902|axy`） | 删 `r4c3:7`、`r4c3:8`（`placements=[]`） | UNFAIR，base 320 |
| `full`（170 候选） | **Locked Candidates Type 1 (Pointing)**（`LOCKED_CANDIDATES_1`，`0100|lc1`） | 删 `r2c1:7`（`7 in b3 => r2c1<>7`） | MEDIUM，base 50 |

与 sudoku.coach 官方对照、以及为何一个删 `r4c3:7/+:8` 另一个删 `r2c1:7`，见 [`docs/solvers/mefr-71064506-candidates.md`](../../../docs/solvers/mefr-71064506-candidates.md)。
