# 续二十五 证据 · 逻辑新增「唯一解」工具（唯一矩形 1/2 类 + BUG+1）+ 逻辑键 3×3 + 极简命中（首名+N）

日期：2026-12-29 上午（用户 09:56 UTC 反馈）
PR：#53（合并后补充实际 commit / 部署 run 于本文件末尾「线上验证」与 PR comment）

## 1. 用户反馈与范围

| 时间 | 用户原话 | 本轮做了什么 |
| --- | --- | --- |
| 09:56 | 「逻辑里加一个“唯一解”工具，把唯一矩形、bug+1等等情况放进来」 | 「逻辑」家族新增第 6 个键 **唯一解**（`unique`）：成员 = 已实现的唯一性检测器 `unique-rectangle`（自动判断唯一矩形 1/2 类，别称 UR）与 `bug-plus-one`（BUG+1）；结果卡/时间轴显示具体命中（`唯一矩形 1` / `唯一矩形 2` / `BUG+1`；标题 `唯一解 → 唯一矩形 1`）。 |

范围说明：本轮是**归组 + 入口**（把已实现的唯一性技巧放进「唯一解」键并支持选区严格匹配），没有新写检测器；UR 3–6 类等其他唯一性技巧在 catalog 里仍是未实现（不在本轮）。BUG+1 检测器 R22 已有（本轮只把它纳入「唯一解」并按选区严格匹配）。

## 2. 改动

- **`lib/logic-tools.mjs`**
  - `LOGIC_FAMILY_TOOLS` 末尾新增 `{ id:'unique', label:'唯一解', hint:'唯一解：先点选候选数或格（唯一矩形的 4 角 / BUG+1 的那一格）→ 判断所选组合（唯一矩形各类型自动判断 + BUG+1）', members:['unique-rectangle','bug-plus-one'] }`。
  - `strictInstanceOk` 新增 `family === 'unique'`：
    - 模式格须**全在所选格内**（多选无关格无妨）：唯一矩形选 4 角；BUG+1 选那 1 格（pivot）。
    - 唯一矩形**不做候选数字限制**（2 类的 `digit` 是额外候选数字 x；用户选的是矩形里的地板候选 1/2 时不应因数字不符被拒）。
    - BUG+1 若选了候选，须含目标数字（选错候选不命中）。
  - `matchedLabels` / `logicToolHeadline` 复用已有逻辑：UR 通用检测器按 `matches[].kind` 得 `唯一矩形 1` / `唯一矩形 2`；BUG+1 得 `BUG+1`；家族 headline 为 `唯一解 → …`。
- **`src/75-render-ui.js`**：极简命中标签改为只显示**首个**策略名 + `+N`（`命中：X链+1` / `命中：UR1` / `命中：Y翼`；`data-sb-logic-hit-names` / `title` / 详细卡保留完整名单）——3×3 网格里标签占 1/3 行（111px），「命中：UR1」「命中：X链+1」「命中：Y翼」「成立：强链环」「先选候选/格」都放得下。
- **`web/styles.css`**：逻辑键 = **7 键**（数对/数链/翼；鱼/剩余/唯一解；ALS）+ 清空所选 + 极简命中 = **3×3**（6 列网格每个占 2 列；桌面 46px 高、手机 ≤959 42px 高；清空所选与标签各约 1/3 行、同一行；旧版 6 键 3×2 + 清空整行/宽标签 → 统一 3×3）。桌面不再 2 列宽键，与手机同款 3×3。
- **`web/test/logic-tools.test.mjs`**：家族 5→6（`数对·数链·翼·鱼·剩余·唯一解`）；新增 `unique` 家族单测：
  - UR1：选 4 角 → hit `唯一矩形 1`，删 r3c4:1/r3c4:2；少选一角 → miss；选地板候选 1 → hit；
  - UR2（digit=额外候选 x）：选地板候选 1 → 仍 hit `唯一矩形 2`，删 r1c7:3（不被数字误拒）；
  - 家族成员含 `bug-plus-one` + `unique-rectangle`；Nx36 全标 → `唯一解` miss、label 正确。
- **`web/scripts/tool-loop-check.mjs`**：`toolkeys`/`testdev`/`v1tools` 家族数组 6→7；`testdev` 键数 6→7、opt 7→8；`v1tools` 30→**32**：
  - 桌面（1280）：7 键 + 清空所选 + 标签 = 3×3、同宽、高 46、不溢出、未运行标签「命中：—」；
  - 手机（390）：7 键 + 清空所选 + 标签 = 3×3（13px/650、高 42、不截断；清空所选 ≈1/3 行 + 标签 ≈1/3 行同一行）；
  - 手机 `唯一解` 键可点：Nx25 全标选 r3c1:9 + r6c3:9 → 唯一解 miss（label=唯一解、「所选候选组合不构成「唯一解」」；不改盘、不写时间轴、选区保留）；
  - 手机 数链命中 → 标签「命中：X链+1」（首个策略名 +N）、首屏内、详细卡首屏下沿外、点标签 scrollY 0→503 完整进首屏。

## 3. Before / After 证据

**Before = 线上续二十四 `c0e5dc48047b`（2026-12-29 10:08 CST 抓取；PR #52 已合并）**；**After = 本地续二十五 `ac3b529e6e46`（代码 commit `ac3b529`）**。同一脚本 `probe-r25.mjs`；截图 `before/{U,M}-before.png`、`after/{U,M,M-after-click}-after.png`、读数 `results-*.json`、汇总图 `before-after.png`。

- **U（1280×900，Nx56 真实中盘 36 已填；`unique-real-state.json`）**：r4c6/r4c8/r5c6/r5c8 构成唯一矩形（r4c6={2,4,5}、其余 {2,4}，2/4 是该矩形地板数字，5 是额外候选 = UR Type 1）。
  - Before（R24）：逻辑键 = 6 个（数对/数链/翼/鱼/剩余/ALS），**没有「唯一解」键**；选 4 角 → 无结果、盘面不变；r4c6 候选 `2 4 5`。
  - After（R25）：逻辑键 = 7 个，含「唯一解」；选 4 角（`已选 4 格 · r4c6 r4c8 r5c6 r5c8`）→ 点「唯一解」→ 反馈「命中：唯一矩形 1，删 r4c6:2、r4c6:4；已记入时间轴，可撤销」；r4c6 候选 `2 4 5` → 只剩 `5`；结果卡：命中 · 唯一矩形 1 · 唯一解；时间轴 `逻辑工具：唯一解（唯一矩形 1） → 删 r4c6:2、r4c6:4`；极简标签 `命中：UR1`。
- **M（390×844，Nx25 全标 → 选 r3c1:9 + r6c3:9 → 先点唯一解（miss）→ 再点数链 = X链、摩天楼）**：
  - Before（R24）：键 3×2（6 个）+ 清空所选 111px + 标签 227px「命中：X链、摩天楼」；标签 y 584–626、详细卡 y 848–1002。
  - After（R25）：键 3×3（7 个，含唯一解）+ 清空所选 111px + 标签 111px「命中：X链+1」；唯一解先点 → 结果卡 label 唯一解 / status miss / 不改盘不写时间轴；随后数链命中；标签 y 584–626（首屏内）、详细卡 y 848–1002（首屏 844 下沿外）；点标签 scrollY 0→503、详细卡 y 345–499 完整进首屏、标签文字不变。

## 4. 验证（本轮实际跑过）

- `web npm test`：PASS（`artifacts/tool-loop/r25-web-test.log`）。
- 插件 `npm test`：PASS（`r25-plugin-test.log`）。
- 定向 tool-loop：`v1tools` **32/32**（`r25-v1tools.log`）、`testdev` **36/36** + `toolkeys` **13/13**（`r25-toolkeys-testdev.log`）。
- 全量 tool-loop（本地，`--url http://127.0.0.1:8802/`，构建 `ac3b529e6e46` / 代码 `ac3b529`）：**34/34 loops，629 checks，0 failed**（`artifacts/tool-loop/r25-full.log`、`r25-full.json` 为从日志解析的摘要；R24 为 34 loops / 627 checks，本批 v1tools 30→32 共 +2）。CI deploy 的 `check:tools` 在构建产物上再跑同一套（见 §6）。
- `ui-check --classic`：**83/83 checks，0 failed，selfTest ok**（`artifacts/tool-loop/r25-uicheck-classic.json`；与 R24 同 83/83）。

## 5. 限制 / 后续

1. 「唯一解」目前归入**已实现**的唯一性技巧：唯一矩形（1/2 类自动；`unique-rectangle` 通用检测器）+ BUG+1；**UR 3–6 类、其他唯一性技巧（如 UR 3/4/5 链式延伸、隐藏唯一性等）尚未实现**，不在本轮（catalog 里仍为未实现/仅名称）。
2. 选区须覆盖模式格：唯一矩形选 4 角、BUG+1 选那 1 格（多选无关格无妨；少选不命中，不整盘乱套）。
3. BUG+1 的真实盘面 UI 命中本轮没有现成中盘 + 未构造 e2e 夹具（BUG+1 检测器 R22 已有、`unique` 家族成员/严格选区规则已由单测覆盖；UR1/UR2 已有单测 + UR1 真实中盘 UI 实测）。**BUG+1 在「唯一解」键下的实盘命中建议后续补一个 e2e 夹具**。
4. 极简标签只显示首个策略名 + `+N`（完整名单在 `title` / 详细卡）；真机手机 / 主屏 PWA 未人工手测（headless Chrome 390×844 实测）。
5. 界面变化：桌面逻辑键从「2 列宽键 × 3 行 + 清空整行」变为「3 列 × 3 行（7 键 + 清空所选 + 极简命中）」；键盘快捷键不变（Q/W/E/R/A/S/D/F 等）。

## 6. 线上验证

- PR #53 合并 commit：`f419c74db8497fab4b6ee94eeac576c043bf749a`；deploy run [`52433667115`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52433667115) **success（8m35s（run 10:31:00→10:39:35 CST；deploy job 8m31s））**；workflow `check:tools` 在构建产物上跑全量 **34/34 loops / 629 checks / 0 failed**；线上 `version.json` = **`f419c74db849`**（2026-12-29 10:40 CST 起）。
- Live Before/After 复测（`probe-r25.mjs`，同脚本；Before=线上续二十四 `c0e5dc48047b`，live=上线后 `f419c74db849`；`live-after/` + `compare-r25-live.log`）：**6/6 PASS（U1–U3、M1–M3；compare 脚本首次 U1 误断言点后选区行，修正后 6/6；数据与本地逐项一致）**。
  - U（1280×900，Nx56 中盘 UR1）：线上有「唯一解」键；选 4 角 → 命中唯一矩形 1，删 r4c6:2、r4c6:4；r4c6 候选 → `5`；极简标签 `命中：UR1`（与本地 After 一致）。
  - M（390×844）：7 键 3×3 + 清空所选 111px + 标签 111px「命中：X链+1」；唯一解先点 → label 唯一解 / status miss；数链命中；标签首屏内、详细卡 y 848–1002 首屏下沿外；点标签 scrollY 0→503、详细卡 y 345–499 完整进首屏；与本地 After 几何一致（±2px）。
- compare 脚本首跑 U1 误断言「点后选区行 = 前选区『已选 4 格』」（实际点后选区行显示「未选候选」；U2 已独立证明 U 的反馈/候选/时间轴/结果卡与本地一致）→ 5/6；修正 U1 断言（`clicked===true`；U2 加 `sel` 比对）后重跑 **6/6**，数据未变（`deploy-and-compare.log` 末尾保留两次输出）。
- 线上 `changelog.html` 已复核：id="r25"=1 / id="c25"=1 / 续二十五=6 / r24live_c0e5=4 / r24_live8=1（`live-changelog-r25.html`）。
- 本轮 live 读数补记于 main docs commit（main 上续二十五 live 回填 commit（本 commit，PR #53 之后））；本目录 `live-after/` 已入 main。
- R24 live 回填：PR #52 合并 `c0e5dc48047ba9a3768f087f736d4b9e1a1ede9f` → deploy `52428971588` success（8m31s；CI 34/627）→ 线上 `c0e5dc48047b`；live 8/8；docs commit `4db3ceba2441b7499d4021d61ec0c5f88f30d5a9`。
