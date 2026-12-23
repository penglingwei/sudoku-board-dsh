# Mefr · `71064506` 三引擎「解题候选」对照（2026-12-21）

> 不剧透完整解：本文只列**下一步候选**（删哪些候选 / 落哪些数 / 链怎么走）和推导依据。
> 盘面：`~/.dsh/state/sudoku-board/snapshots/71064506.json`（用户当前盘面；30 个已知数 = 23 个 given + 7 个已填，51 个空格，用户候选 146 个）。
> 拆解细节见 [`sudoku-coach-solver.md`](sudoku-coach-solver.md)（sudoku.coach 官方 hint 引擎）、[`hodoku-solver.md`](hodoku-solver.md)（HoDoKu 求解器）；入口与用法见 [`README.md`](README.md)。

## 0. 一句话结论

**你当前盘面（按用户候选 `71064506`）的三个候选下一步：**

| 引擎 | 下一步候选 | 删 / 落 | 一句话依据 | 层级 / 难度 |
|---|---|---|---|---|
| **sudoku.coach 官方 hint** | **西尾强制链/网**（Nishio Forcing Chain/Net；`jX10o`，`SOLVER_ALGO_NISHIO_REGION`） | **删 `r4c3:7`** | 假设 `r4c3=7` → 3 条强/弱链 → 第 4 行的 5 全假（`r4c2:5`、`r4c3:5`、`r4c4:5`）→ 第 4 行无 5 → 矛盾 | tier 6；官方当前 next hint |
| **HoDoKu** | **ALS XY-Wing**（`0902|axy`） | **删 `r4c3:7`、`r4c3:8`** | `A=r4c1468 {12578}`，`B=r135689c3 {2356789}`，`C=r2c124789 {2345679}`，`X,Y=5,9`，`Z=7,8` → `r4c3<>7, r4c3<>8` | UNFAIR，base score 320 |
| **ours**（本地引擎） | 已实现技巧 `find`：**0 条**；强制链搜索：`r4c1:2`（11 步，格空）、`r8c5:2`（17 步，单元无位置）、`r1c3:2`（18 步）、`r7c9:2`（20 步）… | 删 `r4c1:2` / `r8c5:2` / … | 假设候选为真 → 裸单/隐单传播 → 矛盾；按步数排序 | 自定「步数」排序，**不是**官方技巧序 |

→ **两个「正经」引擎在本盘面都指向 `r4c3`**：官方给 `r4c3:7`（西尾强制链/网）；HoDoKu 一步把 `r4c3:7` 和 `r4c3:8` 一起删掉。官方 `r4c3:7` 之后的 Nishio 候选排序第一也是 `r4c3:8`（同为第 4 行无 5，链长 6）——所以「删 `r4c3:7`（+ 可选 `r4c3:8`）」是目前最干净的下一步。
**我上一轮的 `r4c1:2`（11 步反证）在逻辑上成立、且被本地引擎复核为假，但它不是官方 / HoDoKu 的 next step**：那是我按「最短反证」自己找的临时链，候选集又取自你手删后的盘面，所以和官方对不上——这就是「逻辑不干净」的根源（详见 §6）。

**如果按全量合法候选（只按 30 个已知数、忽略手删候选）**（`--mode full`）：

| 引擎 | 下一步候选 | 删 / 落 | 依据 | 层级 / 难度 |
|---|---|---|---|---|
| **sudoku.coach 官方 hint** | **隐性数对**（Hidden Pair，`jX1be`） | 删 `r4c4:7`、`r6c5:1` | 第 5 宫 {2,5} 只在 `r4c4`、`r6c5` | tier 1 |
| **HoDoKu** | **Locked Candidates Type 1 (Pointing)** | 删 `r2c1:7` | `7 in b3 => r2c1<>7` | MEDIUM，50 |
| **ours `find`** | 15 条：隐性数对、显性数对、区块排除法、剑鱼、Y 翼、XY 链、X 链、基础染色… | 见 §4 | 已实现检测器 | — |

→ 你盘面里**已删的 24 个候选**，绝大多数正是「全量候选」下这些简单技巧 / 强制链的删数（见 §5）；官方在「全量候选」下会先给隐性数对，在「你的候选」下才走到西尾强制链/网。

---

## 1. 盘面与两种候选集

- **已知数**：30 个（`valuesText = 500070100001008000000142950000030604100086295000900307004000060670000000900065800`）；其中 23 个 given 锁定，7 个是已填值。
- **用户候选（`--mode user`）**：`snapshot.candidates`，51 个空格、146 个候选。**这是 sudoku.coach 提示系统使用的候选集**（官方 FAQ：提示只看你记录的 cell candidates；没标候选的格子被当作「任何数都可以」）。
- **全量合法候选（`--mode full`）**：由 givens + values 重算，51 个空格、170 个候选；比用户候选多 24 个（= 被手删的 24 个）：`r1c2:3, r1c3:3, r1c8:8, r2c1:7, r2c2:3, r2c2:4, r2c8:4, r4c3:2, r4c4:7, r6c2:4, r6c5:1, r7c2:2, r7c4:7, r7c6:1, r8c4:4, r8c6:1, r8c8:1, r8c8:4, r9c2:2, r9c4:2, r9c4:3, r9c8:1, r9c8:2, r9c8:3`。
- 同一盘面、不同候选集，求解器给出的「下一步」会完全不同——这是之前对不上的核心原因之一。

---

## 2. sudoku.coach 官方 hint：西尾强制链/网 → 删 `r4c3:7`

**拆解来源**：把官方线上同一组 bundle（本地镜像 `dsh/plugins/sudoku-live/public/sudoku-coach/js/jCfXtZs-*.js`、`jCfXtZb-*.js`，与 `https://sudoku.coach/zh-cn/s/Mefr` 同 hash）放进 Node `vm` 里直接运行官方求解器，复现其两段式 hint 选择（`Zf jX2em.jX4a5`）；不是猜的文案。详见 [`sudoku-coach-solver.md`](sudoku-coach-solver.md)。

**官方规则（实测 + 反解）**：

1. **Pass 1** 永远用「全量合法候选」跑一遍；但只有得到 **basic 步**（`jX10.jX8ag` 的 6 个：`jXv2 / jX178 / jXv3 / jX10j / jX51u / jX179`，即 Full House / Naked Single / Hidden Single 等单数类）才采用。
2. 否则 **Pass 2** 用**用户候选**（无候选标记的格 = 任意数）按技巧注册顺序找第一个成立的步骤 → 就是「下一提示」。
3. 本盘面：Pass 1 = `jX1be` 隐性数对（非 basic）→ 忽略；Pass 2 = `jX10o` 西尾强制链/网 → **提示**。

**官方对 `71064506`（user 候选）的输出**：

- 技巧：`jX10o` — 名称 `Nishio Forcing Chain`（西尾强制链）；hint 标签 `Nishio Forcing Chain/Net`（**西尾强制链/强制网**）；tier 6；算法 `SOLVER_ALGO_NISHIO_REGION`。
- 结论：**排除 `r4c3:7`**。
- 官方解释（zh）：`7可以被排除，理由如下。假设为真，区域将无法包含5。`（EN：`7 cannot be true, because if it were the region wouldn't have a place for a 5.`）
- 官方「网」结构（`net`）：
  - `form = unit-no-place`；`unit = row 4`（第 4 行），`digit = 5`；
  - 起点 `assumedTrue = r4c3:7`；
  - 被证伪的候选（`contradictingCandidates`）= **`r4c2:5`、`r4c3:5`、`r4c4:5`**（第 4 行全部 3 个 5）；
  - 链上 6 格（`cellsInvolved = 6`）：`r4c3, r4c2, r4c4, r2c4, r2c2, r2c5`；`chainLength = 6`；
  - 3 条链（官方 `net.chains`，强/弱交替）：
    1. `r4c3:7` 真 → `r4c3:9` 假 → `r4c2:9` 真 → `r4c2:5` 假
    2. `r4c3:7` 真 → `r4c3:5` 假
    3. `r4c3:7` 真 → `r4c3:9` 假 → `r4c2:9` 真 → `r2c2:9` 假 → `r2c5:9` 真 → `r2c5:5` 假 → `r2c4:5` 真 → `r4c4:5` 假

**用人话重写（干净版）**：

> 假设 **`r4c3=7`**。
> - 同格：`r4c3:9` 假、`r4c3:5` 假。
> - 第 4 行的 9 只剩 `r4c2:9` 与 `r4c3:9`，而 `r4c3:9` 已假 → **`r4c2=9`**。
> - `r4c2=9` ⇒ 同格 `r4c2:5` 假；又第 2 列同数 → `r2c2:9` 假。
> - 第 2 行的 9 只剩 `r2c2:9` 与 `r2c5:9` → `r2c5=9` ⇒ 同格 `r2c5:5` 假。
> - 第 2 行的 5 只剩 `r2c4:5` 与 `r2c5:5` → `r2c4=5` ⇒ 第 4 列同数 → `r4c4:5` 假。
> - 于是第 4 行的 5（`r4c2:5`、`r4c3:5`、`r4c4:5`）**全部为假** → 第 4 行没有位置放 5，矛盾。
> - 所以 **`r4c3≠7`**，删 `r4c3:7`。

（每一步都是「同格互斥」或「单元内同数字只剩两个位置」的强链，外加同数同单元/同格的弱链；没有试数、没有单数传播、没有分支假设，所以它是一个很短的**强制网**。）

**官方同引擎的候选排序**（`jX1wq` 共 10 条；`net.ranking` / clean-room 复核，按链长稳定升序、起点 cell-major；完整表见 [`sudoku-coach-solver.md`](sudoku-coach-solver.md) §6.5）：

| 起点 | 矛盾单元 | 链长 | 目标 |
|---|---|---|---|
| **`r4c3:7`** | row 4 数字 5 无位置 | 6 | `r4c2:5`, `r4c3:5`, `r4c4:5` |
| `r4c3:8` | row 4 数字 5 无位置 | 6 | 同上 |
| `r4c3:8` | box 4 数字 5 无位置 | 7 | `r4c2:5`, `r4c3:5`, `r6c2:5`, `r6c3:5` |
| `r1c3:2` | cell `r1c8` 无候选 | 8 | `r1c8:2/3/4` |
| `r4c3:7` | cell `r4c1` 无候选 | 9 | `r4c1:2/7/8` |
| … | … | … | … |

**为什么是 `r4c3:7` 而不是并列的 `r4c3:8`、更不是 `r4c1:2`**：
- `r4c3:7` 与 `r4c3:8` 的「行 4 无 5」并列最短（链长 6）；排序只按链长稳定排序，起点按 **cell 优先（r1c1→r9c9）、同格 digit 1→9** 扫描，`r4c3:7` 先于 `r4c3:8` 入列 → 排第一。
- **`r4c1:2` 不在官方 `jX10o` 的 10 条候选里**：官方只走「恰 2 候选」的强链（+ 同格/同数弱链），从 `r4c1:2` 出发按官方规则传播不产生任何单元/格矛盾（clean-room `findForcingNetsFrom` 实测 `[]`）；我的 11 步反证用的是「单数传播（裸单+隐单）」，是另一套东西，所以官方 hint 永远不会给 `r4c1:2`。
- 另外，`jX10o` 是官方 chain/net 的统一入口（注册名 `Nishio Forcing Chain`，显示标签 `Nishio Forcing Chain/Net` = 西尾强制链/强制网）；单独的 `nishioNet`（`jX7t4`，西尾强制网）在官方默认配置里是**禁用**的。所以「西尾强制网」这个中文标题对应的就是 `jX10o` 这条 `unit-no-place` 网。

→ 官方下一步 `r4c3:7` 删掉后，再点提示的 Nishio 候选第一就是 `r4c3:8`（行 4 无 5，链长 6）。

---

## 3. HoDoKu：ALS XY-Wing → 删 `r4c3:7`、`r4c3:8`

**拆解来源**：HoDoKu 2.2.4 / 2.6.0 源码 + jar（`wyzelli/HoDoKu`，`dist/HoDoKu.jar`；源码 `solver/SudokuSolver.java`、`SudokuStepFinder.java`、`TablingSolver.java`、`Options.java`；详见 [`hodoku-solver.md`](hodoku-solver.md)）。`getHint()` 按 `Options.solverSteps` 默认顺序逐个技巧尝试，**第一个非空 step 就是提示**（`FORCING_CHAIN` 8500 / `FORCING_NET` 8600 / `BRUTE_FORCE` 8900 在很后面；ALS XY-Wing 在 `0902|axy`，UNFAIR 320）。

**对 `71064506`（user 候选）的输出**：

- 第一个命中：**Almost Locked Set XY-Wing（`0902|axy`，UNFAIR，base score 320）**
- 删：**`r4c3:7`、`r4c3:8`**
- `toString(2)`：
  `Almost Locked Set XY-Wing: A=r4c1468 {12578}, B=r135689c3 {2356789}, C=r2c124789 {2345679}, X,Y=5,9, Z=7,8 => r4c3<>7, r4c3<>8`
- 含义：A = `r4c1,r4c4,r4c6,r4c8`（4 格 5 候选）、B = `r1c3,r3c3,r5c3,r6c3,r8c3,r9c3`（6 格 7 候选）、C = `r2c1,r2c2,r2c4,r2c7,r2c8,r2c9`（6 格 7 候选）；`r4c3` 同时看见 A 里的 `Z=7/8`，故 `r4c3` 不能是 7 或 8。

**对 `71064506`（full 候选）的输出**：

- 第一个命中：**Locked Candidates Type 1 (Pointing)**（`0100|lc1`，MEDIUM，base score 50）→ `7 in b3 => r2c1<>7`：**删 `r2c1:7`**。
- 之后按顺序还会命中：Claiming（同样 `r2c1<>7`）、Naked Pair、Naked Triple、Hidden Pair、Hidden Quadruple、Swordfish、Turbot Fish、XY-Wing、Finned X-Wing / Swordfish / Jellyfish、Sue de Coq、Simple/Multi Colors、X-Chain、XY-Chain、Nice Loop/AIC、Grouped Nice Loop/AIC、ALS XZ、ALS XY-Wing（`r4c3:7,8`）、ALS Chain、Forcing Chain、Forcing Net…（`HoDoKu` 没有单独叫「Nishio」的技巧类型；它的 Forcing Chain / Forcing Net 在 8500 / 8600）。

→ **两个引擎在 user 候选上一致指向 `r4c3`**：官方删 `r4c3:7`；HoDoKu 的 ALS XY-Wing 一步删 `r4c3:7` 与 `r4c3:8`（并且官方在 `r4c3:7` 之后的下一候选也是 `r4c3:8`）。差别是「用哪个技巧/一步删几个」和「技巧顺序」，不是结论冲突。

---

## 4. ours（本地引擎）：find + 强制链搜索

- **已实现技巧 `find`**
  - user 候选：**0 条**（`lib/techniques.mjs` 的 47 个目录里已实现的检测器都不成立；ALS XY-Wing / Nishio 不在已实现检测器里）。
  - full 候选：**15 条**：隐性数对、显性数对、隐性四数组、显性三数组、隐性数组、区块排除法、剑鱼、带鳍/退化 X 翼 / 剑鱼 / 水母、起重机、基础染色、X 链、XY 链、Y 翼（完整输出用 `candidates.mjs --mode full --engines ours` 查看）。其删数并集基本覆盖你已删的 24 个候选。
- **强制链 / 西尾式反证搜索**（`scripts/solvers/ours/forcing.mjs`）：对每个候选「假设为真 → 裸单 + 隐单传播 → 矛盾」，按步数排序：
  - user 候选共 42 条；最短：**`r4c1:2`（11 步，`r5c4` 无候选，非单元无位置型）**、`r8c5:2`（17 步，宫 4 无 4）、`r1c3:2`（18 步，列 8 无 7）、`r7c9:2`（20 步，宫 7,4 无 8）、`r8c4:3`（20 步，格空）…；`r4c3:7`（28 步，宫 2 无 9）、`r4c3:8`（29 步，`r4c4` 无候选）也在列表里。
  - full 候选共 64 条；最短：`r1c8:8`（3 步）、`r8c8:1`（3 步）、`r9c8:1`（3 步）、`r6c5:1`（4 步）…（正是你盘面里已删的多数候选）。
  - 另：反证落子（假设候选为假 → 矛盾）：user 候选下 `r4c3=9`、`r9c3=2`（38/44 步，很长；仅作参考）。
- 这些**都是合法**的（每一步传播都由程序复核；`r4c3:7`、`r4c3:8` 确为假），但排序是「步数」，不是官方/HoDoKu 的技巧顺序；所以它们只适合当**兜底候选**，不该取代官方/HoDoKu 的 next step。

---

## 5. 快照演化 ↔ 官方提示（为什么你盘面长这样）

你的盘面候选是一路按**官方 sudoku.coach 提示**删过来的（把每个快照喂给官方 hint 引擎，和下一份快照的差异逐一对上）：

| 快照 | 时间 | 官方 next hint（user 候选） | 删的候选 | 下一份快照里正好少了 |
|---|---|---|---|---|
| `6a03d54b` | 12:53 | Finned/Sashimi Swordfish（带鳍/退化剑鱼，tier 4）— `pattern cells=r1c2,r1c3,r2c2 digits=3` | `r1c2:3, r1c3:3, r2c2:3` | `4c8871bc`（13:14） |
| `4c8871bc` | 13:14 | Alternating Inference Chain / AIC（标准链，tier 5）— `r4c3:2` | `r4c3:2` | `b2f333da`（13:49） |
| `b2f333da` | 13:49 | AIC — `r7c2:2` | `r7c2:2` | `95afc6ec`（14:58） |
| `95afc6ec` | 14:58 | AIC — `r9c2:2` | `r9c2:2` | `71064506`（15:31） |
| **`71064506`** | 15:31 | **Nishio Forcing Chain/Net（西尾强制链/强制网）— `r4c3:7`** | `r4c3:7`（待删） | — |

→ 所以你看到的官方「需要用到西尾强制网」**不是** `r4c1:2`，也不是全量候选下的 Hidden Pair；是**你的当前候选集**上的 **`r4c3:7`**。我之前拿 `r4c1:2` 当唯一答案，既没对齐你的候选集（我把手删候选当成了前提），也没对齐官方的技巧选择顺序，所以看起来「不干净」。
（更早的 18 个已删候选——`r1c8:8, r8c8:1, r9c8:1, r6c5:1, r7c6:1, r8c6:1, r9c4:2, r9c8:2, r9c8:3, r2c1:7, r4c4:7, r9c4:3, r8c4:4, r8c8:4, r2c8:4, r7c4:7, r6c2:4, r2c2:4`——正是全量候选下简单技巧（隐性/显性数对、区块、剑鱼、Y 翼、染色…）与最短强制链能删的候选；它们来自你更早的步骤，不影响当前 next hint。）

---

## 6. 为什么我上一轮的逻辑不干净（自查）

1. **候选集混用**：我在你手删后的候选上找反证，但又把结论当成「官方应该给的下一步」；官方 hint 在 **user 候选**上按技巧顺序找的是 `r4c3:7`，全量候选上给的是 Hidden Pair。两者都不是 `r4c1:2`。
2. **自定排序代替技巧体系**：我的 `r4c1:2` 是「所有候选里反证步数最短」的搜索结果（11 步、格空型）；官方/HoDoKu 不是按这个排序——官方先尝试单数类（全量），再按技巧注册顺序找到 Nishio（`r4c3:7`）；HoDoKu 先命中 ALS XY-Wing（`r4c3:7,8`）。更直接地说：**在官方 `jX10o` 的候选列表里根本没有 `r4c1:2` 这一条**（官方只走恰 2 候选强链，`r4c1:2` 推不出它的矛盾）；我拿一条官方根本不会产生的链去对官方，自然对不上。
3. **「步数短」≠「逻辑干净」**：`r4c1:2` 的链是 9 个被迫落子 + 1 次格空，包含 4 个隐单、5 个裸单，需要逐个核；官方 Nishio 只有 3 条强/弱链、6 个格，全部是共轭对/同格互斥，**不需要单数传播**，可一眼验证——这才叫干净的强制网。
4. **叙述错误**：之前我说 `r2c2=9`、`r6c5=2`「已经是」——它们只在假设 `r4c1=2` 下成立；说「同行不能有两个真」也不准确（准确是：同格任意两候选不能同真；同行/列/宫同数字不能同真）。这些错误已经在新引擎里用结构化链替代。
5. **没有给候选清单**：正确做法是把官方、HoDoKu、本地引擎的候选并列（现在 `candidates.mjs` 就是干这个），说明各自候选集/技巧/链，让你选，而不是把一条临时反证当答案。

---

## 7. 怎么把三引擎当「解题候选」用

```bash
# 当前盘面（71064506）：user + full 两种候选集、三个引擎
node scripts/solvers/candidates.mjs --ref 71064506

# 只看当前候选（官方提示系统同一候选集）与用户最关心的两个引擎
node scripts/solvers/candidates.mjs --ref 71064506 --mode user --engines coach,hodoku

# 看看官方 / HoDoKu / 本地引擎在「全量候选」下各自的 next step
node scripts/solvers/candidates.mjs --ref 71064506 --mode full

# 机器可读
node scripts/solvers/candidates.mjs --ref 71064506 --mode user --json
```

输出（人类可读）会按候选模式列出每个引擎的：技巧名、删/落、依据（官方 = 官方式链/网 + `net.ranking` 候选排序；HoDoKu = 难度/score + `toString`；ours = `find` + 强制链步数/解释），并标注 `不可用` 而不是静默跳过。`--json` 给结构化结果（见 [`README.md`](README.md)）。

**以后 hint / 下一步的约定**：
- 有 tag / 盘面时，优先跑 `candidates.mjs --ref <stateId> --mode user`；
- 先列 **sudoku.coach 官方** 与 **HoDoKu** 的候选（两者不一致时都列出 + 说明差异：候选集/技巧顺序/一步删几个）；
- `ours` 的强制链只作为兜底 / 复核（例如确认某候选确实矛盾），不再单凭它下结论；
- 用户要求落盘时才 `apply`；落盘前不要剧透完整解。

---

## 8. 局限与说明

- **sudoku.coach 官方 hint 引擎**：通过 Node `vm` 运行官方 bundle 复现（与线上同 hash 的本地镜像）；`net.summaryZh`/`chains` 的「强/弱链」是对官方 net 数据的可读解码；官方 UI 实际只给模板文案 + 候选着色（起点所在 box 高亮、失败行/格标色），不给这段文字链。`r4c3:7` 的 `net.unit = row 4`、目标 `r4c2:5,r4c3:5,r4c4:5` 已由官方 bundle 与 clean-room 复算一致（`cleanCheck.agree=true`，10/10 条 `jX1wq` 一致）。官方 bundle 未在真实浏览器里逐 UI 点击验证（静态/同源 bundle 推断）；仅支持 classic 9×9；非 forcing 类只输出 `pattern`（无逐技巧语义）；clean-room 仅覆盖强制网，用作交叉校验，不是 next-hint 权威。`r4c3:7` 的官方解释模板省略了「第 4 行」（原文「区域将无法包含5」），行/格由高亮承载，`net.summaryZh` 是补充的可读展开。
- **HoDoKu**：`hoDoKu` 的 `getHint()` 是「默认顺序第一个命中」；本盘面 user 模式第一个命中是 ALS XY-Wing，full 模式是 Locked Candidates Pointing。若关闭 ALS，下一档是 Forcing Chain Contradiction `r1c2<>6`（user 模式）/ `r1c2<>3`（full 模式）等；再往后 Forcing Net Verity `r1c4=6`。HoDoKu 的 ALS XY-Wing 删 `r4c3:7` 与官方 `r4c3:7` 一致；`r4c3:8` 由官方 `r4c3:7` 之后的下一 Nishio 候选（row 4 无 5，len 6）对应。
- **ours**：`find` 的 47 技巧目录里 Nishio/强制链只有目录项、没有检测器；`forcing.mjs` 是独立搜索（按步数排序），不是官方实现。full 模式下 `find` 的 15 条与官方/HoDoKu 的简单技巧互补（例如隐性数对在 full 下与官方一致删 `r4c4:7, r6c5:1`）。
- `r4c3:7` / `r4c3:8` 都是**真解之外的候选**（已被程序复核为假）；本文不给出真值/完整解。

---

## 9. ALS XY-Wing 提示卡 + `als` notation（2026-12-21 晚）

用户选择把 **HoDoKu 的 ALS XY-Wing 作为提示**，并指出插件现有 notation（links / candColors / twoNets）不足以表达 ALS XY-Wing；因此新增独立注解层 `als`（设计、schema、视觉记号、校验、限制见 [`als-notation.md`](als-notation.md)）。落地：

- **HoDoKu harness 自动生成记号**：`HodokuNext.java` 的 `alsNotation` 输出 `{type:"als-xy-wing", groups:{A,B,C}, rc:[X=5 A–C, Y=9 B–C], z:[7,8], targets:[{r4c3,[7,8]}]}`；`next-step.mjs --text` 增 `als-notation:` 行；`candidates.mjs` 带 `als`/`ALS notation:` 行。
- **提示卡**：`sudoku_board apply` on `@Mefr#d23164c4:record`（直播盘，带旧链③填色/8 链/67 双值白框/2 双色网）→ ops `clearFills, clearLinks, clearCandColors, clearTwoNets, clearAls, removeCandidates r4c3:7/8, als{…}` → 新卡 **`@Mefr#dca55633`**（候选 146→144；无 fills/links/candColors/twoNets，只有 `als`；`undoStateId: d23164c4`）。旧卡 `d23164c4`/旧快照 `71064506` 保留全部旧注解；`apply base=d23164c4 ops:[{op:"restore"}]` 可回退（另见 `vibe-log.jsonl`）。当前盘面提示从 `71064506` 的 `user` 候选 → 删 `r4c3:7`、`r4c3:8`，已落盘；`current-card`/`live` 已镜像 `dca55633`，`sidebar` 旧标签页刷新后会载入新 current-card。
- **视觉**（截图 `artifacts/ui-card/classic-mefr-als-notation-760.png`、`-420.png`、`classic-mefr-als-dark-760.png`、`classic-mefr-als-sidebar-760/420.png`）：A 蓝 / B 绿 / C 紫组框 + 组字母水印；X=5 金框+`X` 徽标在 `r4c4:5`(A)、`r2c4:5`(C)；Y=9 金框+`Y` 徽标在 `r1c3:9`(B)、`r2c2:9`(C)；A∪B 中 7/8 共 10 个红框（Z）；`r4c3` 红框 + 幽灵 `×7 ×8`（已删；虚线环+删除线）；图例：`A r4c1468 {12578}` / `B r135689c3 {2356789}` / `C r2c124789 {2345679}`、`X=5 A–C (r4c4↔r2c4)`、`Y=9 B–C (r1c3↔r2c2)`、`Z=7,8 红框`、`⇒ 删 r4c3:7、r4c3:8`、矛盾说明。
- **ALS 工具页签（2026-12-22 晨，最终版）**：有 `als` 记号的盘工具条多一个 **`ALS` 页签**（与 填数/双色 并行、排在 双色 后；快捷键 `A`；普通盘不出现），选项行 8 个：`隐藏/显示` + `A` `B` `C` + `X` `Y` `Z` `目标`——`隐藏` 一键清空盘面全部 ALS 记号并把只读图例收成 `标记已隐藏（在「ALS」页签点「显示」恢复）` 一行；A/B/C 连带该组里的 X/Y/Z 标记；纯视图（BoardCard 内存态、不改盘/`stateId`/快照/编辑态；`恢复原盘`/`als` 清空重置；刷新/新卡默认显示）；图例回到只读（层关变暗）；全隐判定按实际可画记号（A/B/C+目标全关），切到全隐时归一化为 7 层全 off；侧栏 8 页签一行、8 选项 5×2；420 侧栏带完整图例盘面约 230px、`隐藏` 后图例收一行盘面变大。截图 `classic-mefr-als-hidden-760.png`、`classic-mefr-als-hide-groups-760.png`、`classic-mefr-als-hidden-420.png`；`ui-check --classic` 现 `60/60 + 20 图`。
- **逻辑**：若 `r4c3` 的 Z=7 或 8 为真 → Z 不在 A/B（目标格看见全部出现）→ A 必含 5（`r4c4=5`）→ C 的 `r2c4:5` 假；B 必含 9（`r1c3=9`）→ C 的 `r2c2:9` 假；C 6 格 7 候选同时缺 5、9 → 5 候选填 6 格矛盾。故删 `r4c3:7,8`。`Z` 不含 2 是因为 `r4c3:2` 已在 user 候选中被手删（full 下 `Z=2,7,8`，记号/校验同样支持）。
