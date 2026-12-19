# 逻辑推演线报告（deduction-agent）

**最终状态：`solver/state.json` version=9，accepted_steps=[1,2,3,4,5,6,7,8]；step-001～step-008 全部写入、全部经 `logic-auditor` 审计 `accept`、全部经 `rule-engine` 校验并 apply。** 本报告记录每步的结论、证明、UI 标注、审计/规则机结果，以及未写入 step 的进一步结论与探索限制。

本文件与 `solver/steps/step-001..008.json`、`solver/audits/step-001..008.json`、`solver/state.json` 配套。临时探针/沙箱文件已在收尾时清理；保留的探索/复现脚本为 `solver/deduce_tmp.py`（独立 Z3 探索模型）与 `solver/deduce_emit.py`（step-004～008 的证明文本与生成脚本，默认拒绝覆盖已有 step、拒绝状态未就绪时落盘）。

---

## 0. 方法与隔离声明

- **不使用 API 答案作为前提。** `.browser/puzzle.json` 的 `solution` 字段与 `analysis/` 中「先知道答案」得到的区域划分**只**用于事后 sanity check（在审计报告与本报告单独标注），不进入任何 step 的 `reasoning`；每步 reasoning 只依赖「题面规则 + 40 提示 + 已接受状态」。`solver/deduce_tmp.py` 的探索模型也不把答案作为约束。
- **规则口径**（`solver/PROTOCOL.md` + 题面）：9×9 拉丁方阵（每行/每列 1-9 各一次，无 3×3 宫）；9 个互不重叠的 9 格区域覆盖全盘、每区 1-9 各一次；**区域连通（4-邻接）**。主提示 = 从边缘相邻格沿行/列向内、到第一道区域边界为止（含起点、不含边界后一格）的连续格数字之和；4 个第二提示（top c6=28、right r7=16、bottom c1=25、left r6=17）= 从同一格累计到**第二道**区域边界的数字之和（= 第一段+第二段）。
- **连通性声明**：题面描述只写 “nine irregular 9 celled regions”，未逐字写 connected；`PROTOCOL.md` 的题目事实明确为「9 个**连通** 9 格区域」。审计已确认：固定数字解后若不要求连通，区域划分不唯一（`solver/audits/no_connectivity_counterexamples.json`），故连通性是题目可解性的必要约定。本报告：**step-001～004、006、007、008 的证明均不使用连通性**；只有 **step-005** 显式使用连通性（在其 reasoning 首段声明），用于「G 的唯一第 9 格必须邻接 G0 的 8 格」。
- **UI 调色板约束**：页面 `K` 只有 9 个区域色（blue/purple/magenta/green/grey/red/lime/yellow/orange，或 A..I）。故每步最多给 9 个「已证明同区组」各配唯一合法颜色；同色 = 已证明同区，不同色/未着色均**不**声称异区。rule-engine 的 ui_ops 校验要求每个 `same_region` claim 被某个非-none K 色组完整覆盖，故 step-002 只 claim 了 9 个可着色组（其余 5 组同区仅记录、未 claim、未着色，见 §2.2）。
- **探索/验证工具**：`solver/deduce_tmp.py`（独立 Z3 全模型，从零找模型在 180s 超时；仅作探索）；`rule-engine check`（局部推理 + Z3 fallback；对多数 claim 数秒内判定 state∧¬claim UNSAT）；沙箱 apply（复制 state 到临时文件，按序 apply 全部后续 step 验证 check/apply/UI 全链通过后再等真实 state 更新——沙箱不触碰真实 `state.json`/`steps/`）。**写入 step 的每条 claim 在 reasoning 中都有独立于求解器的局部证明**；rule-engine 因局部推理尚不含「首段格数下界」引理等而走 Z3 fallback 的 claim，auditor 均另做了不依赖 Z3 的逐行复核（或在缩减前提上交叉验证）。

## 1. 记号

- 坐标 `r1c1`..`r9c9`；`rNcM|rNcM'` 表示相邻两格之间的区域边界。
- 「同区组」= 已证明同属一个区域的格子集合；同区关系是等价关系（可传递）。
- 首段 = 主提示对应的从边缘到第一道边界的连续格；其格数记 k₁。第二提示的第二段 = 第一道边界后到第二道边界的连续格；第二段之和 = 第二提示 − 主提示。
- 「区域 A」= 包含 step-002 的 A 组（7 格骨架）的区域，step-004 后扩为 8 格；「G」= 包含 step-002 的 G 组（8 格）的区域，step-005 后为完整 9 格。

## 2. 已写入并接受的 step（001–008）

状态演进：v1 初始空 →(001)→ v2 →(002)→ v3 →(003)→ v4 →(004)→ v5 →(005)→ v6 →(006)→ v7 →(007)→ v8 →(008)→ **v9**。最终 state：values 3 个（r7c1=1、r1c3=3、r7c7=5）；borders 14 条；same_region 29 对（9 个同区组，其中 orange 记为完整区域 9 格）；candidates 8 格；eliminated 8 格（32 个格-数字）。

### 2.1 step-001（accept）— 左边 r7 主提示 1 强制 r7c1=1 与边界 r7c1|r7c2

- 文件 `solver/steps/step-001.json`；based_on state_version=1、accepted_steps=0；审计 `solver/audits/step-001.json` **accept**（advances=true，issues=[]）。
- claims：`digit r7c1 = 1`；`border r7c1|r7c2`。ui_ops：`F r7c1=1`；`B r7c1|r7c2`。
- 证明：左边 r7 主提示 = 1。首段含 r7c1、每格 1-9 正整数，和 = 1 只能是「恰 1 格且该格 = 1」。故首段 = {r7c1}、r7c1 = 1；首段在 r7c1 即遇第一道边界 ⇒ 边界在 r7c1|r7c2。若 r7c1 与 r7c2 同区（区域越过 r7c2），首段 ≥2 格、和 ≥ 1+1 = 2 > 1，矛盾。
- 严格性：只用「数字 1-9 为正整数」+ 主提示定义；不涉及区域形状、其它提示、连通性、答案；分支穷尽（首段格数 1 或 ≥2，前者唯一值 1，后者矛盾）。

### 2.2 step-002（accept）— 首段格数下界引理 ⇒ 9 组相邻格同区（9 色骨架）

- 文件 `solver/steps/step-002.json`；based_on state_version=2、accepted_steps=1；审计 `solver/audits/step-002.json` **accept**（9 claims 全 entailed，9 色合法且与 claims 一一对应，advances=true，issues=[]）。
- 引理：任一行/列的首段都在同一行/列上；由拉丁规则，首段各格数字互不相同。k 个互异数字（1-9）之和至多 `9+8+…+(10-k)`：k=1 → 9；k=2 → 17；k=3 → 24；k=4 → 30。所以主提示 S 满足：S>9 ⇒ 首段 ≥2 格；S>17 ⇒ ≥3 格；S>24 ⇒ ≥4 格。首段各格都属于边缘格所在区域，故沿该线的前 2/3/4 格同区。
- 应用（36 个主提示中所有 S>9 的，reasoning 逐条列出 26 条「首段前 k 格同区」）；取传递闭包得 14 个同区组。**本步 claim 并着色的 9 组（9 个合法色、互不重复）**：
  | 颜色 | 组 | 格 | 依据 |
  |---|---|---|---|
  | blue | A | 7 格 r1c1,r1c2,r2c1,r2c2,r2c3,r3c1,r3c2 | 上 c1=20、上 c2=19、左 r1=11、左 r2=23、左 r3=11 |
  | magenta | C | 5 格 r1c8,r1c9,r2c8,r2c9,r3c9 | 上 c9=20、上 c8=13、右 r1=12、右 r2=17 |
  | purple | C2 | 2 格 r1c7,r2c7 | 上 c7=12 |
  | green | B2 | 2 格 r1c6,r2c6 | 上 c6=11 |
  | grey | E1 | 2 格 r6c8,r6c9 | 右 r6=14 |
  | lime | E2 | 2 格 r7c8,r7c9 | 右 r7=11 |
  | orange | G | 8 格 r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9 | 下 c7=25、下 c8=11、右 r8=19、右 r9=16 |
  | yellow | L1 | 4 格 r8c1,r8c2,r9c1,r9c2 | 下 c1=10、左 r8=13、左 r9=14 |
  | red | I1 | 4 格 r6c3,r7c3,r8c3,r9c3 | 下 c3=26 |
- **未写入 claims / 未着色的 5 组**（同一引理同样推得，但因 9 色已用满且 rule-engine 要求每个 `same_region` claim 都被某 K 色完整覆盖，本步不 claim、不着色；绝不表示异区；留给后续有可用颜色时再落盘）：D1={r4c1,r4c2}（左 r4=14）、D2={r6c1,r6c2}（左 r6=10）、I2a={r8c4,r9c4}（下 c4=17）、I2b={r8c5,r9c5}（下 c5=11）、I2c={r8c6,r9c6}（下 c6=17）。其局部证明在本报告 §4.2 记录。
- 证明：每条组内相邻格由同一主提示首段强制同区；组内由同区关系传递闭包合并。不使用连通性/区域形状/答案；与已接受状态无冲突（只新增同区关系）。
- 备注：最初的 14 claims + 14 个自定义 K 标签草稿被 lead 指出 K 标签非法/超过 9 色后，由本版本（9 claims + 9 合法色）替代；审计按修订版 accept。

### 2.3 step-003（accept）— 反证 r1c3∉A ⇒ r1c3=3 与两条边界

- 文件 `solver/steps/step-003.json`；based_on state_version=3、accepted_steps=2；审计 `solver/audits/step-003.json` **accept**（advances=true，issues=[]）。
- claims：`digit r1c3=3`；`border r1c2|r1c3`；`border r1c3|r2c3`。ui_ops：`F r1c3=3`；`B r1c2|r1c3 r1c3|r2c3`。
- 证明（反证 r1c3∈A；A = step-002 的 7 格组；**不用连通性/答案**）：
  1. 上 c3=3：首段 r1c3,r2c3∈A；若 r3c3∈A 则 ≥3 格和 ≥1+2+3=6>3 矛盾。故 r3c3∉A，首段恰 {r1c3,r2c3}，r1c3+r2c3=3 ⇒ {r1c3,r2c3}={1,2}。
  2. 左 r3=11：首段 r3c1,r3c2∈A、r3c3∉A ⇒ 恰 2 格，r3c1+r3c2=11。
  3. A 恰 9 格、数字 1-9、和 45；此时已含 8 格 r1c1,r1c2,r1c3,r2c1,r2c2,r2c3,r3c1,r3c2；设唯一第 9 格为 z，则 8 格和 = 45−z。
  4. 左 r1=11：首段含 r1c1,r1c2,r1c3，继续到 r1c4 当且仅当 r1c4∈A ⇔ z=r1c4。故 r1c1+r1c2+r1c3 = 11−z·[z=r1c4]。同理左 r2=23：r2c1+r2c2+r2c3 = 23−z·[z=r2c4]。
  5. 8 格和 = 11−z·[z=r1c4] + 23−z·[z=r2c4] + 11 = 45−z·([z=r1c4]+[z=r2c4])；与 45−z 比较 ⇒ z∈{r1c4,r2c4}（恰一）。
  6. 上 c1=20：z∉{r4c1,r4c2}，首段 = {r1c1,r2c1,r3c1}=20；上 c2=19：首段 = {r1c2,r2c2,r3c2}=19。
  7. 8 格和 = 20+19+(r1c3+r2c3) = 42 ⇒ z = 45−42 = 3。
  8. z=r1c4 ⇒ r1c4=3∈A、r2c4∉A；上 c4=8 首段只有 {r1c4}，和应为 8 但 =3，矛盾。
  9. z=r2c4 ⇒ r2c4=3∈A，A 满 ⇒ r2c5∉A；左 r2=23 首段 = r2c1..r2c4 和 23 ⇒ r2c1+r2c2 = 20−r2c3 ∈ {18,19}（r2c3∈{1,2}），但两个互异数字和 ≤ 9+8=17，矛盾。
  10. 故 r1c3∉A。上 c3=3 首段不能含 r2c3（否则 r1c3 与 r2c3∈A 同区 ⇒ r1c3∈A），故首段仅 1 格：r1c3=3、border r1c3|r2c3。又 r1c2∈A、r1c3∉A 相邻 ⇒ border r1c2|r1c3。∎

### 2.4 step-004（accept）— 反证 r2c4∉A ⇒ r2c4∈A，A 组扩为 8 格 blue

- 文件 `solver/steps/step-004.json`；based_on state_version=4、accepted_steps=3；审计 `solver/audits/step-004.json` **accept**（advances=true，issues=[]；auditor 独立逐行复核反证）。
- claims：`same_region` 8 格 [r2c4,r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2]（A 骨架 + r2c4）；ui_ops：`K blue=r2c4,r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2`（blue 由 7 格扩为 8 格；cell 顺序是一条相邻链）。
- 证明（反证 r2c4∉A；**不用连通性/答案**）：
  1. 左 r2=23：首段 r2c1,r2c2,r2c3∈A、r2c4∉A ⇒ 恰 3 格，r2c1+r2c2+r2c3=23。三个互异数字取自 1-9 和为 23 只有 {6,8,9}（含 9 则另两数和 14 只能 8+6；不含 9 则最大 8+7+6=21<23）⇒ r2c1+r2c2 = 23−r2c3 ≤ 23−6 = 17。
  2. 左 r1=11：r1c1,r1c2∈A、r1c3∉A（step-003）⇒ 首段恰 {r1c1,r1c2}=11。
  3. A 的 9 格 = 7 格骨架 ∪ {u,v}（u,v 为骨架外两格）；记 U=r3c1+r3c2。骨架和 = (r1c1+r1c2)+(r2c1+r2c2+r2c3)+(r3c1+r3c2) = 11+23+U = 34+U ⇒ u+v = 45−(34+U) = 11−U。
  4. 左 r3=11：首段从 r3c1 起含 r3c1,r3c2∈A：
     - 若 r3c3∉A：首段 = {r3c1,r3c2} ⇒ U=11 ⇒ u+v=0，与 u,v 为格子（数字 ≥1）矛盾。
     - 若 r3c3∈A 且 r3c4∉A：首段 = {r3c1,r3c2,r3c3} ⇒ U+r3c3=11 ⇒ u+v = 11−U = r3c3；但 {u,v} 含 r3c3 及另一格 w（数字 ≥1）⇒ u+v = r3c3+w > r3c3，矛盾。
     - 故 r3c3,r3c4∈A；{A 骨架外两格} = {r3c3,r3c4} ⇒ A 已满 9 格；左 r3 首段 = {r3c1,r3c2,r3c3,r3c4}（r3c5∉A），和 U+r3c3+r3c4 = 11。
  5. A 满 ⇒ r4c1,r4c2∉A。上 c1=20 首段 = {r1c1,r2c1,r3c1}=20；上 c2=19 首段 = {r1c2,r2c2,r3c2}=19。
  6. 20+19 = (r1c1+r1c2)+(r2c1+r2c2)+(r3c1+r3c2) = 11+(r2c1+r2c2)+U ⇒ U = 28−(r2c1+r2c2)。
  7. 由 4 的满格情形：r3c3+r3c4 = 11−U = 11−28+(r2c1+r2c2) = (r2c1+r2c2)−17 ≤ 17−17 = 0，与 r3c3,r3c4 ≥ 1 矛盾。
  8. 故 r2c4∈A。∎

### 2.5 step-005（accept）— G 组 8 格 + 连通性 ⇒ 第 9 格只能是 r5c7，G 成为完整 9 格区域

- 文件 `solver/steps/step-005.json`；based_on state_version=5、accepted_steps=4；审计 `solver/audits/step-005.json` **accept**（advances=true，issues=[]）。
- claims：`same_region` 9 格 [r5c7,r6c7,r7c7,r8c7,r9c7,r9c8,r8c8,r8c9,r9c9]；ui_ops：`K orange=r5c7,r6c7,r7c7,r8c7,r9c7,r9c8,r8c8,r8c9,r9c9`（9 格连通同区 ⇒ rule-engine 记入完整区域 `regions.orange`）。
- 证明（**显式使用连通性**「9 个连通 9 格区域」；另用 G0 8 格同区、区域 9 格/1-9 和 45、「主提示 >9 ⇒ 首段 ≥2 格」、拉丁互异；不用答案）：
  1. G0 = {r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9} 同区（step-002）。G 为含 G0 的区域，恰 9 格、数字 1-9；设唯一第 9 格为 z（G = G0 ∪ {z}）。记 a=r6c7,b=r7c7,c=r8c7,d=r8c8,e=r8c9,f=r9c7,g=r9c8,h=r9c9；G0 数字和 = 45−z。
  2. 连通性：z 必 4-邻接 G0；G0 的邻接外格 = {r5c7,r6c6,r6c8,r7c6,r7c8,r7c9,r8c6,r9c6} ⇒ z 属于此集合。
  3. 排除（均用「主提示 >9 ⇒ 首段至少 2 格 ⇒ 前两格同区」）：
     - 右 r6=14 ⇒ r6c9,r6c8 同区。若 z=r6c8 ⇒ r6c8∈G ⇒ r6c9∈G；但 r6c9∉G0 且 r6c9≠z ⇒ 矛盾。故 z≠r6c8。
     - 右 r7=11 ⇒ r7c9,r7c8 同区。若 z=r7c8（或 r7c9）⇒ 该格∈G ⇒ 另一格也∈G；但另一格∉G0 且 ≠z ⇒ 矛盾。故 z∉{r7c8,r7c9}。
     - 下 c6=17 ⇒ r9c6,r8c6 同区。若 z=r8c6（或 r9c6）⇒ 另一格也∈G，矛盾。故 z∉{r8c6,r9c6}。
     - 于是 z∈{r5c7,r6c6,r7c6}；特别地 r7c8,r7c9,r8c6,r9c6∉G。
  4. 提示和（首段在 G 边界终止，位置由 3 确定）：
     - 下 c8=11：首段 = {r9c8,r8c8} ⇒ g+d = 11。
     - 下 c9=9：首段 = {r9c9,r8c9} ⇒ h+e = 9。
     - 右 r8=19：首段 = {r8c9,r8c8,r8c7} ⇒ e+d+c = 19。
     - 右 r9=16：首段 = {r9c9,r9c8,r9c7} ⇒ h+g+f = 16。
     - 下 c7=25：首段含 r9c7,r8c7,r7c7,r6c7；下一格 r5c7∈G 当且仅当 z=r5c7（若 z=r5c7 则再下一格 r4c7∉G 终止）⇒ f+c+b+a + z·[z=r5c7] = 25。
  5. 前两式相加 d+e+g+h = 20；中间两式相加 ⇒ c+f = 35−20 = 15；G0 和 = (a+b)+(c+f)+(d+e+g+h) = (a+b)+35 = 45−z ⇒ a+b = 10−z。
  6. 代入下 c7：(10−z)+15+z·[z=r5c7] = 25 ⇒ z·[z=r5c7] = z ⇒ z = r5c7。
  7. 故 G = G0∪{r5c7} 恰 9 格，是完整区域。∎

### 2.6 step-006（accept）— 完整区域 G ⇒ 11 条边界（B）

- 文件 `solver/steps/step-006.json`；based_on state_version=6、accepted_steps=5；审计 `solver/audits/step-006.json` **accept**（advances=true，issues=[]）；rule-engine check：11/11 border 均 **local-region** 直接 entailed（0.0s）。
- claims：`border` × 11（G 的全部外侧邻边）：r4c7|r5c7、r5c6|r5c7、r5c7|r5c8、r6c6|r6c7、r6c7|r6c8、r7c6|r7c7、r7c7|r7c8、r7c8|r8c8、r8c6|r8c7、r7c9|r8c9、r9c6|r9c7。ui_ops：一条 `B r4c7|r5c7 r5c6|r5c7 r5c7|r5c8 r6c6|r6c7 r6c7|r6c8 r7c6|r7c7 r7c7|r7c8 r7c8|r8c8 r8c6|r8c7 r7c9|r8c9 r9c6|r9c7`。
- 证明：G = {r5c7,r6c7,r7c7,r8c7,r8c8,r8c9,r9c7,r9c8,r9c9} 是完整 9 格区域（step-005 accepted，state.regions.orange）。逐格列出 G 内 9 格的 4-邻格，去掉 G 内互邻，得到外侧邻边恰 11 条：r5c7→r4c7,r5c6,r5c8；r6c7→r6c6,r6c8；r7c7→r7c6,r7c8；r8c7→r8c6；r8c8→r7c8；r8c9→r7c9；r9c7→r9c6（r9c8、r9c9 无外侧边）。G 完整 ⇒ 这些外侧端格均不在 G，必属其它区域 ⇒ 两端异区 ⇒ 边界。不用数字/答案/连通性（连通性只在 step-005 用过）。

### 2.7 step-007（accept）— r7c7 = 5

- 文件 `solver/steps/step-007.json`；based_on state_version=7、accepted_steps=6；审计 `solver/audits/step-007.json` **accept**（advances=true，issues=[]）；rule-engine check：`local-clue` 直接 entailed（"右 r7: second run length 1 and clue2-clue1=5"，0.01s）。
- claims：`digit r7c7 = 5`；ui_ops：`F r7c7=5`。
- 证明（**不用连通性/答案**）：右 r7 主提示 11 = 从 r7c9 向左首段之和；第二提示 16 = 累计到第二道边界之和。step-002 已知 r7c9,r7c8 同区（E2）；step-005/006 已知 G 完整且 r7c7∈G、r7c6∉G、r7c8∉G。故：首段从 r7c9 起含 r7c9,r7c8（同区），下一格 r7c7∈G 与 r7c8 异区（r7c8∉G）⇒ 第一道边界在 r7c8|r7c7，首段 = {r7c9,r7c8}，r7c9+r7c8 = 11。第二段从 r7c7 起，r7c6∉G ⇒ 第二段恰 {r7c7}。累计 16 = 11 + r7c7 ⇒ r7c7 = 5。∎

### 2.8 step-008（accept）— G 内 8 格候选删除 + 工作候选（candidate_mark / C）

- 文件 `solver/steps/step-008.json`；based_on state_version=8、accepted_steps=7；审计 `solver/audits/step-008.json` **accept**（advances=true，issues=[]；8 candidate_elim entailed + 8 candidate_mark consistent 均核对）；rule-engine check（v8）：8/8 candidate_elim **Z3 entailed**、8/8 candidate_mark **consistent (ui-only)**、ui_ops ok、violations=[]、warnings=[]、advances=true（32 个新删除 + 8 格候选 mark）。
- 先由提示和直接得到 G 内 4 组配对和（首段边界位置由 G 完整/step-006 边界确定；**不用连通性/答案**）：
  - 下 c8=11：首段 {r9c8,r8c8} ⇒ r9c8+r8c8 = 11；
  - 下 c9=9：首段 {r9c9,r8c9} ⇒ r9c9+r8c9 = 9；
  - 右 r8=19：首段 {r8c9,r8c8,r8c7} ⇒ r8c9+r8c8+r8c7 = 19；
  - 右 r9=16：首段 {r9c9,r9c8,r9c7} ⇒ r9c9+r9c8+r9c7 = 16；
  - 下 c7=25：首段 {r9c7,r8c7,r7c7,r6c7,r5c7}（r4c7 在 border r4c7|r5c7 外）⇒ 和 25；
  - 右 r8+右 r9：(r8c9+r9c9)+(r8c8+r9c8)+(r8c7+r9c7) = 35 ⇒ r8c7+r9c7 = 35−9−11 = 15；代回下 c7 的 25（含 r7c7=5）⇒ r6c7+r5c7 = 20−15 = 5。
  - 即 P1={r5c7,r6c7} 和 5；P2={r8c9,r9c9} 和 9；P3={r8c8,r9c8} 和 11；P4={r8c7,r9c7} 和 15。
- 配对枚举：G 的 9 数字为 1-9，r7c7=5 已用，其余 8 数字 {1,2,3,4,6,7,8,9} 恰被 P1..P4 分成四对。逐项枚举（P1 和 5 ∈ {{1,4},{2,3}}；P2 和 9 ∈ {{1,8},{2,7},{3,6}}；P3 和 11 ∈ {{3,8},{4,7},{2,9}}；P4 和 15 ∈ {{6,9},{7,8}}）只有 3 种完整分法：
  (i) P1={1,4}, P2={2,7}, P3={3,8}, P4={6,9}；
  (ii) P1={1,4}, P2={3,6}, P3={2,9}, P4={7,8}；
  (iii) P1={2,3}, P2={1,8}, P3={4,7}, P4={6,9}。
  无其它（验证：P1={1,4} 余 {2,3,6,7,8,9}；P2={2,7} 则 P3={3,8},P4={6,9}；P2={3,6} 则 P3={2,9},P4={7,8}；P1={2,3} 余 {1,4,6,7,8,9}，P2 只能 {1,8}，P3={4,7},P4={6,9}）。
- 候选结论（在 3 种分法中一致）：
  - `candidate_elim` × 8（逻辑删除，被蕴含）：r5c7、r6c7 删 {5,6,7,8,9}；r8c7、r9c7 删 {1,2,3,4,5}；r8c8、r9c8 删 {1,5,6}；r8c9、r9c9 删 {4,5,9}（共 32 个格-数字）。
  - `candidate_mark` × 8（UI 工作标记，不宣称必然；每个标记数字都在上述分法中可出现）：r5c7、r6c7 → {1,2,3,4}；r8c7、r9c7 → {6,7,8,9}；r8c8、r9c8 → {2,3,4,7,8,9}；r8c9、r9c9 → {1,2,3,6,7,8}。
  - ui_ops：`C r5c7=1234 r6c7=1234 r8c7=6789 r9c7=6789 r8c9=123678 r9c9=123678 r8c8=234789 r9c8=234789`（与 candidate_mark 完全一致、不含任何被删数字、均为局部可行值、不含已填 r7c7）。
- 说明：C 只是工作候选显示；逻辑断言以 `candidate_elim` 为准。与 state v8 无冲突；apply 后 state v9 的 candidates=8 格、eliminated=8 格。

## 3. 沙箱/探针已验证 entailed、但**未落盘**的进一步结论（按 lead 要求不再开新 step）

以下均以 step-001～004 已接受为前提、**不用连通性/答案**；已在较早 state 上用 rule-engine 探针确认 entailed（全盘唯一 ⇒ 真命题被蕴含），并在沙箱按序 apply 验证可执行；按 lead「008 后不再开新 step」的指示，仅记录于此供后续继续。

### 3.1 A 完整 9 格：r2c5 ∈ A

- 结论：r2c5∈A，A = {r1c1,r1c2,r2c1,r2c2,r2c3,r2c4,r2c5,r3c1,r3c2} 为完整 9 格区域（blue 9 格；同区 9 格 claim + `K blue=9 格` 可使其被 rule-engine 记为 `regions.blue`）。
- 证明（step-004 后 A 已有 8 格，设最后 1 格为 w；记 U=r3c1+r3c2）：
  - 左 r2=23：若 w=r2c5 则首段 r2c1..r2c5 和 23；否则 r2c5∉A，首段 r2c1..r2c4 和 23。
  - 左 r3=11：若 w=r3c3 则首段 r3c1,r3c2,r3c3 和 11（U+w=11）；否则 r3c3∉A，首段 r3c1,r3c2 和 11（U=11）。
  - A 总和 45：骨架 7 格和 = 11+(r2c1+r2c2+r2c3)+U。
    * w=r2c5：r2c1..r2c5=23 ⇒ A 和 = 11+23+U = 34+U = 45 ⇒ U=11，可行。
    * w=r3c3：r2c1..r2c4=23，U+w=11 ⇒ A 和 = 11+23+U+w = 45，可行。
    * w∉{r2c5,r3c3}：r2c1..r2c4=23，U=11；A 和 = 11+(23−r2c4)+U+r2c4+w = 45+w ≠45，矛盾。
    故 w∈{r2c5,r3c3}。
  - 排除 w=r3c3：此时 A = 骨架 ∪ {r2c4,r3c3}，故 r4c1,r4c2∉A、r3c4∉A、r1c3∉A。上 c1=20 首段 = r1c1,r2c1,r3c1；上 c2=19 首段 = r1c2,r2c2,r3c2；左 r3=11 首段 = r3c1,r3c2,r3c3 ⇒ U=11−r3c3。于是 20+19 = (r1c1+r1c2)+(r2c1+r2c2)+U = 11+(r2c1+r2c2)+U ⇒ r2c1+r2c2 = 28−U = 17+r3c3 ≥ 18 > 17（两互异数字和至多 9+8），矛盾。
  - 故 w=r2c5，r2c5∈A，A 恰 9 格为完整区域；左 r3=11 ⇒ r3c1+r3c2=11。

### 3.2 A 完整后的直接推论（探针 entailed）

- r1c4∉A、r2c4∈A 相邻 ⇒ border r1c4|r2c4；上 c4=8 首段只有 r1c4 ⇒ **r1c4=8**。
- r1c5∉A、r2c5∈A 相邻 ⇒ border r1c5|r2c5；上 c5=7 首段只有 r1c5 ⇒ **r1c5=7**。
- A 的 9 格数字 1-9：r2c1+r2c2 = 17 ⇒ {r2c1,r2c2}={8,9}；r2c3+r2c4+r2c5 = 23−17 = 6 ⇒ {r2c3,r2c4,r2c5}={1,2,3}；{r1c1,r1c2,r3c1,r3c2}={4,5,6,7}。
- 行 1 已用 3(r1c3),8(r1c4),7(r1c5) ⇒ r1c1+r1c2=11 且不取 7,8 ⇒ {r1c1,r1c2}={5,6}，{r3c1,r3c2}={4,7}。
- 上 c1=20：r1c1+r2c1+r3c1=20；若 r2c1=9 则 r1c1+r3c1=11，但 {5,6}+{4,7} 两两和为 9,12,10,13，无 11 ⇒ r2c1=8、r2c2=9；于是 r1c1+r3c1=12 ⇒ 只有 5+7 ⇒ **r1c1=5,r1c2=6,r3c1=7,r3c2=4**。r2c3∈{1,2}（列 3 已有 r1c3=3）。
- A 的 11 条外侧边中 2 条已由 step-003 给出（r1c2|r1c3、r1c3|r2c3），另 9 条新边界：r2c3|r3c3、r1c4|r2c4、r2c4|r3c4、r1c5|r2c5、r2c5|r3c5、r2c5|r2c6、r3c1|r4c1、r3c2|r4c2、r3c2|r3c3。
- 探针（在较早 state 上）：digit r1c4=8、r1c5=7、r2c1=8、r2c2=9、r1c1=5、r1c2=6、r3c1=7、r3c2=4，及 candidate_elim r2c3 不取 {3,4,5,6,7,8,9}，均 entailed。

### 3.3 其他可继续方向

- G 的方程还有：r8c7+r9c7=15、r5c7+r6c7=5、r8c8+r9c8=11、r8c9+r9c9=9；由 step-008 的 3 种分法可继续与相邻提示（右 r6=14、右 r7=11 第二段、下 c6=17 等）联合，尝试定出更多数字或边界。
- 其余同区组（C=5、C2=2、B2=2、E1/E2=2、L1=4、I1=4、D1/D2=2、I2a/b/c=2）需与相邻提示做分情况；D1/D2 与 r7c1 所在区域的关系、I1 与 L1 是否同区（答案中同属一区，但本推演未证明）等仍是未完成点。
- 未写入 step 的「仅答案/求解器为真」事实不作为推演前提：完整区域划分、最终 81 格数字解。

## 4. 探索记录与限制

- `solver/deduce_tmp.py` 的独立 Z3 全模型从零找模型 180s 超时（编码较朴素）；rule-engine 的 FullModel 能在数秒内给出模型/判定 claim 蕴含，因此后续 claim 的 entailment 自检以 `rule_engine.py check` 探针为准；但写进 step 的每条结论仍以独立局部证明为准。
- 沙箱演练：把真实 `state.json` 复制到临时文件，按序 apply 全部后续 step（临时 audit accept），验证 check/apply/UI/state 校验全链通过后才等真实 state 更新并落盘；沙箱文件已清理，未触碰真实 state。
- 连通性敏感性：不假设连通时区域划分不唯一（auditor 反例）；因此 step-005 显式声明连通性，其余全部 step 不用连通性。
- 审计与 rule-engine 的迭代：step-002 因 K 颜色白名单/9 色上限改为 9 claims+9 合法色；step-005 通过 auditor 对连通性的独立核对；step-008 的 candidate_elim（Z3 entailed）与 candidate_mark（consistent, ui-only）/C 一致性均被审计确认。

## 5. 状态版本对照（最终）

| step | based_on | 主要新增 | 审计 | state 结果 |
|---|---|---|---|---|
| 001 | state v1, accepted 0 | digit r7c1=1；border r7c1\|r7c2 | **accept** | v2 |
| 002 | state v2, accepted 1 | 9 组同区（9 合法色 K）；另 5 组同区仅记录、未 claim/未着色 | **accept** | v3（same_region 27 对） |
| 003 | state v3, accepted 2 | digit r1c3=3；border r1c2\|r1c3、r1c3\|r2c3 | **accept** | v4（borders 3） |
| 004 | state v4, accepted 3 | A 组扩为 8 格（+r2c4），K blue=8 格 | **accept** | v5（same 28 对） |
| 005 | state v5, accepted 4 | G 完整 9 格区域（r5c7∈G，显式用连通性），K orange=9 格 | **accept** | v6（regions.orange，same 29 对） |
| 006 | state v6, accepted 5 | G 的 11 条边界（B） | **accept** | v7（borders 14） |
| 007 | state v7, accepted 6 | digit r7c7=5 | **accept** | v8（values +r7c7=5） |
| 008 | state v8, accepted 7 | G 内 8 格 candidate_elim（32 删除）+ 8 candidate_mark + C 候选 | **accept** | **v9**（candidates 8 格、eliminated 8 格） |

最终 `solver/state.json`（v9）：`values` r7c1=1、r1c3=3、r7c7=5；`borders` 14 条（r7c1|r7c2、r1c2|r1c3、r1c3|r2c3 + G 的 11 条）；`same_region` 29 对（blue 8 格、orange 9 格=完整区域、magenta 5、purple 2、green 2、grey 2、lime 2、yellow 4、red 4）；`regions.orange` 9 格；`candidates` 8 格；`eliminated` 8 格（32 个格-数字）；`accepted_steps` [1..8]。

## 6. 给 lead 的 UI 落地摘要（按 accepted step 顺序执行 ui_ops 即得当前页面状态）

- step-001：`F r7c1=1`；`B r7c1|r7c2`
- step-002：9 条 K：`K blue=r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2`（等价 7 格 A）、`K magenta=r3c9,r2c9,r2c8,r1c8,r1c9`、`K purple=r1c7,r2c7`、`K green=r1c6,r2c6`、`K grey=r6c8,r6c9`、`K lime=r7c8,r7c9`、`K orange=r6c7,r7c7,r8c7,r9c7,r9c8,r8c8,r8c9,r9c9`、`K yellow=r8c1,r8c2,r9c2,r9c1`、`K red=r6c3,r7c3,r8c3,r9c3`
- step-003：`F r1c3=3`；`B r1c2|r1c3 r1c3|r2c3`
- step-004：`K blue=r2c4,r2c3,r2c2,r1c2,r1c1,r2c1,r3c1,r3c2`（blue 扩到 8 格）
- step-005：`K orange=r5c7,r6c7,r7c7,r8c7,r9c7,r9c8,r8c8,r8c9,r9c9`（orange 扩到 9 格=完整区域）
- step-006：`B r4c7|r5c7 r5c6|r5c7 r5c7|r5c8 r6c6|r6c7 r6c7|r6c8 r7c6|r7c7 r7c7|r7c8 r7c8|r8c8 r8c6|r8c7 r7c9|r8c9 r9c6|r9c7`
- step-007：`F r7c7=5`
- step-008：`C r5c7=1234 r6c7=1234 r8c7=6789 r9c7=6789 r8c9=123678 r9c9=123678 r8c8=234789 r9c8=234789`
- 若完整按序执行：页面应显示 3 个出数（r7c1=1、r1c3=3、r7c7=5）、14 条边界、9 个着色组共 38 格着色（blue 8 + magenta 5 + purple 2 + green 2 + grey 2 + lime 2 + orange 9 + yellow 4 + red 4 = 38；未着色 43 格）、8 格候选。其余 5 个同区组（D1/D2/I2a/b/c，共 10 格）因调色板限制未着色、未 claim（见 §2.2）。
- 注：step-002 的 ui_ops 写的是各组的相邻链顺序（与 claim cells 一致）；如页面按集合着色，顺序无影响；step-004/005 的 K 是对同色组的 8/9 格重设（幂等）。

## 7. 关键结论一句话

从全空盘 + 40 提示 + 规则出发，8 步真实推演（全部 auditor accept、rule-engine check entailed、apply 入 state v9）：**r7c1=1 与边界 r7c1|r7c2 → 用「首段格数下界」建立 9 个同区骨架（含 A 7 格、G 8 格）→ 反证 r1c3∉A 得 r1c3=3 及两条边界 → 反证 r2c4∈A（A 扩 8 格）→ G 的 8 格 + 连通性唯一定出第 9 格 r5c7，G 成完整区域 → 得 G 的 11 条边界 → 由右 r7 两条提示得 r7c7=5 → G 的配对和穷举得 8 格 32 个候选删除并显示工作候选**。全程未把 API 答案当作前提；连通性仅在 step-005 显式使用；其余证明均为可手工核查的局部/反证/穷举。
