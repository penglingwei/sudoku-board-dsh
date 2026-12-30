# 续四十–续四十二证据：数链/数环拆开 + 「命中即执行」（含 ALS）+ 执行/撤销清标注（2026-12-30 下午）

来源（同一用户 13:30 / 13:34 / 13:36 三条）：
- 13:30「我想到数链跟数环能不能分开，这样的话数链我标注了开头跟结尾，如果它确实是一个数链，那你就把数链开头结尾相关的冲突候选数给删掉。我想到的就是超出我预期的删除可能是因为组成了数环」
- 13:34「『执行』按钮做到『命中：起重机』这里，直接把『命中：起重机』给做成按钮。『ALS』也不需要子菜单了，也就是『命中：ALSxxx』然后本身就是按钮，按一下就执行」
- 13:36「点『撤销』应该是撤销这个识别出来的策略。无论是执行完还是撤销，工具产生的 notation 都清掉。」

## 1. 行为变化（Before = 线上 R39 `ecc41249f4b0` / After = 本批本地树）
| 场景 | Before（线上 `ecc41249f4b0`） | After（续四十–四十二） |
|---|---|---|
| 逻辑键 | 7 键：数对/数链/翼/鱼/剩余/唯一解/ALS + 清空所选；极简命中挤在第 3 行（3×3） | **8 键**：数对/数链/**数环**/翼/鱼/剩余/唯一解/ALS + 清空所选 = 3×3；极简命中「命中：—」独占**第 4 行整行**（手机 390 同样 3×3 + 整行） |
| 数链范围 | 数链家族含 X环/强链环/异数环；选环格/填格+双色网点「数链」会报环/混出环的删数 | **数链=开口链**（X链/摩天楼/双线风筝/起重机/XY链/异数链 open）；选环格/填格+双色网点「数链」→ **miss**（不写时间轴）；环归「**数环**」键（X环/强链环/异数环；填格+双色网、8 格强链环、环盘 inert 全走数环） |
| 数链删数 | 数链命中后按检测器整个模式给删数（可能含环/额外删数） | **只删同时与首尾两端冲突的候选**（同格或同数字同行/列/宫互见；AIC 用两端，X链/XY链/摩天楼等用链首尾）；环的额外删数不进数链（Nx25 摩天楼 r3c1:9+r6c3:9 仍只删 r1c3:9、r4c1:9） |
| 数链预览极简标签 | `待执行：摩天楼`（点它只滚到结果卡；卡里才有「执行」按钮） | **`命中：摩天楼` 本身就是按钮**（role=button、`data-sb-tool-execute="mini"`、title「点一下直接执行删数」）；点一下直接删数（不滚卡）；下方结果卡保留「执行 / 取消」 |
| ALS 查看态 | 子菜单 10 项：隐藏/A/B/C/X/Y/Z/目标/执行/清除；要滚到子菜单点「执行」 | **无子菜单**：只剩一个按钮 **`命中：ALS-XY-Wing`**（`als:execute`）；点一下直接删数（时间轴记「执行 ALS 删数：r4c3:7、r4c3:8」） |
| 执行后盘面 | 保留 ghost 红框/删除线、预览链/模式格框、ALS 标注（目标成幽灵/删除线） | **执行后工具 notation 清掉**：无 ghost、无预览链/模式框、无 ALS；未标记的目标候选仍计入删数清单/结果卡「原本未标记」/时间轴注记「目标候选未标记」 |
| 撤销（Z） | 预览未执行时按 Z 会撤上一条盘面历史；执行后撤销恢复盘面但可能残留/回到识别态标注 | 预览未执行按 Z → **取消本次识别**（盘面不变、不新增时间轴、不往回撤盘面）；执行/ALS 推断后按 Z → 撤销该节点并清掉工具标注（ALS 清空、预览/幽灵/模式框全清；时间轴仍记 `撤销：…`）；ALS 执行撤销后不回到识别态标注 |

## 2. Before / After 证据（真实页面 1280×900；Before 为线上 R39，After 为本地同页）
- `before/`：`before-tools-keys.png`、`before-chain-preview.png`、`before-chain-executed.png`、`before-ring-on-chain.png`（Nx57 0600be06 选 r4c8 + 3 组双色网 → 点「数链」旧版识别为「强链环」预览）、`before-als-view.png`；facts `before/facts.json`（keys 7/无 rings；preview mini `待执行：摩天楼` 无 exec 属性；executed 仍 `r1c3:9:ghost`/4 模式格/3 链线；ringOnChain=强链环预览；ALS 10 项子菜单、notation 32）。
- `after/`：同场景；facts `after/facts.json`（keys 8 含 `family:rings`；preview mini `命中：摩天楼` status=preview role=button exec=mini；executed lelims=[] pat=[] chainLines=0 且候选已删；ringOnChain=miss「未命中：所选候选组合不构成「数链」」；ringOnRings=hit「强链环」删 r1c3:5、r8c1:5，时间轴 `逻辑工具：数环（强链环） → 删 r1c3:5、r8c1:5`；ALS view opts=['als:execute'] text=`命中：ALS-XY-Wing`；ALS executed notation=0，时间轴含「ALS：按选区推断…」「执行 ALS 删数：r4c3:7、r4c3:8」）。
- 并排对比：
  - `r40-before-after-keys.png`：左 7 键（无「数环」、极简命中在第 3 行）→ 右 8 键（数环 3×3 + 「命中：—」整行第 4 行）。
  - `r40-before-after-chain-preview.png`：左 `待执行：摩天楼`（在 3×3 行内）→ 右 `命中：摩天楼` 整行按钮（预览盘面/红框一致；结果卡文案提示点上方「命中：摩天楼」直接执行）。
  - `r40-before-after-chain-executed.png`：左执行后仍留 ghost 红框/删除线/模式框/链线 → 右执行后盘面干净（无 ghost/无模式框/无链线），时间轴仍记 `逻辑工具：数链（摩天楼） → 删 r1c3:9、r4c1:9`。
  - `r40-before-after-ring.png`（3 联）：左 Before 选 r4c8+双色网点「数链」→ 强链环预览（环在数链里）；中 After 同选点「数链」→ miss；右 After 点「数环」→ 命中强链环删 r1c3:5、r8c1:5，历史 `数环（强链环）`。
  - `r40-before-after-als.png`（3 联）：左 Before 10 项子菜单；中 After 仅 `命中：ALS-XY-Wing` 按钮（标注仍在、候选未删）；右 After 点按钮后标注清空、候选 7/8 已删、时间轴 3 节点。
- 补充（不在截图内、由单测/E2E 断言）：预览未执行按 Z = 取消识别（r37 loop）；撤销执行后 ALS 标注清空（r37 loop）；数环 inert（环盘 r4c4:3+r4c4:9 点「数链」→ miss、点「数环」→ inert X环+强链环，logicsel loop）；Nx34 选 X环 4 格：Before 数链命中「起重机」预览/删 3，After 数链 miss、数环命中 X环（probe 实测）。

## 3. 自动化验证（实际执行）
- `cd web && npm test` → EXIT 0：`logic-tools`（7 families；chains 不含 X环、rings 含；R22/R24/R33 环全走 rings；链/环分离；XY链/分组链/AIC 仍过）、`logic-selection-matrix` **79/79**、`finish-card`、`se-rating`、`hint-image` 等。
- `cd dsh/plugins/sudoku-board && npm test` → EXIT 0（classic ALS 查看态仅 `als:execute`/`命中：ALS-XY-Wing`；puzzle-switch；host-sync 等）。
- E2E 局部（本地 Chrome，全部 PASS）：`r37` **14/14**（含预览→Z 取消识别、点极简「命中：摩天楼」直接执行、执行后 notation=0、撤销清标注、ALS 仅命中按钮/执行清标注/撤销清标注、部分候选盘）；`alswxyz` **14/14**；`logicsel` **36/36**（环走数环、链走数链、X链 8 格/XY链 9 格/strong-ring/双色网全过）；`recordimport` **14/14**（数环强链环入时间轴）；`testdev` **37/37**；`update` **21/21**；`v1tools` **32/32**（8 键 3×3 + 整行命中、手机 390 布局）。全量 41 loops / **750 checks** 由 deploy 验证（R40 批自身为 745；R40 首次部署 40/41 因旧 ALS 用例仍点已删的「清除」子菜单失败，修正用例后随续四十三–续四十四一起上线 —— deploy `52694916980` success 41/41 loops / 750 checks；PR #69 / #70）。
- 本地 `v1tools` 布局：桌面 8 键+清空=3×3 + 极简命中整行第 4 行（10 items / rows 4 / cols 3）；手机 390 8 键+清空=3×3 + 极简命中整行第 4 行（9 buttons + full-width mini，高 42）。

## 4. 设计取舍 / 已知边界
- 数链只保留「同时与链首尾两端冲突」的候选：分组链端（多格组）无法归约为两个单候选端点时仍沿用检测器按组端逻辑给出的删数；AIC/XY链/普通 X链/摩天楼/风筝/起重机均为单候选端点，严格按两端过滤（XY链两端数字 = elimination digit）。
- 「数环」的删数沿用既有环形逻辑（X环偶环异色/强链环同色互见/异数环异色），没有另造新环规则；环盘 inert 仍进时间轴（可撤销）。
- 预览未执行按 Z 取消识别不产生历史节点（识别本身未写入时间轴）；`链` 工具的撤销选项（数字键 6）在预览时同走该逻辑。
- 非预览类逻辑工具（数对/鱼/翼/剩余/唯一解/着色等）命中即自动执行（旧行为），执行后同样清掉工具 notation；未标记目标仍计入删数清单与历史注记。
- ALS 构建器仅保留给非网页经典卡无标注时的旧入口；网页/侧栏点 ALS 仍按选区自动推断；查看态不再提供分层/隐藏/清除子菜单（撤销或重做可清）。

## 6. 上线验证（live-after）

- 功能随 **PR #70（续四十三–续四十四）** 部署：head `8bc30b0f` → merge `dd9e8439ad04`，deploy `52694916980` **success**（41 loops / **750 checks** / 0 failed）；`version.json` = `dd9e8439ad04`。（R40 首次部署 `52691690984` 40/41 失败根因=旧 `als` 用例仍点已删子菜单，见 PR #69/#70。）
- live 探针（真实线上页 1280×900；`live-after/live-after-facts.json` + `live-after-*.png`）：
  - 逻辑键 8 个含 `family:rings`（subsets/chains/rings/wings/fish/remainders/unique/als + clear）。
  - 数链预览：mini「命中：摩天楼」`exec=mini`、`role=button`、title「点一下直接执行删数…」；`lelims=['r1c3:9:present','r4c1:9:present']`、`pat=4`、`lines=3`；点 mini 执行后 `lelims=[]/pat=[]/lines=0`，结果卡「已执行（摩天楼）：删 r1c3:9、r4c1:9；已记入时间轴，可撤销（标注已清除）」，时间轴 `逻辑工具：数链（摩天楼） → 删 r1c3:9、r4c1:9`。
  - 环盘 r4c8+nets：点「数链」→ `miss 未命中…所选候选组合不构成「数链」`（时间轴仍只有 `开始/导入记录`）；点「数环」→ `hit 强链环，删 r1c3:5、r8c1:5`，时间轴 `逻辑工具：数环（强链环） → 删 r1c3:5、r8c1:5`。
  - ALS：查看态 `opts=['als:execute']`、按钮文案「命中：ALS-XY-Wing」、notation=32；点按钮执行后 notation=0、时间轴含 `执行 ALS 删数：r4c3:7、r4c3:8`。
- 结论：R40–R42 功能在 live 上与本地产物一致；本目录 `after/` 截图来自 R40 本地构建，live 截图见 `live-after/`。
