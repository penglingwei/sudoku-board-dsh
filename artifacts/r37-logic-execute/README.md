# 续三十七证据：ALS「执行」+ 数链预览/执行/取消 + 基础链名 + 标注相关性 + 幽灵删数（2026-12-30 中午）

来源：11:57 用户「ALS 子菜单里加一个执行按钮；数链先显式画出来结果再执行；按染色/强弱链笔记做相关性加权；风筝线/摩天楼误报 X+1；判断出策略却没有删数」。

## Before / After
- **Before（线上基线 `08c9ac89c60b`，续三十六 deploy `52677134285`）**：`before/r37-chain-before-live.png`（真实线上页；Nx25 全标后选 r3c1:9 + r6c3:9 → 点「数链」**立即自动删数**，没有预览/执行/取消；结果卡报 `X链、摩天楼`、时间轴 `逻辑工具：数链（X链+1） → 删 r1c3:9、r4c1:9`；`before/live-facts.json` 记录 `exec:false, cancel:false, matched:"X链、摩天楼", cand1:false, cand2:false`）。
- **After（本地树，续三十七）**：`after/r37-chain-preview.png`（同一选区 → **只报「摩天楼」**；盘面画出 3 条链 + 4 个模式格框 + 2 个待删红框/红线；结果卡「待执行」+ 执行/取消；**r1c3:9/r4c1:9 仍未删**）、`after/r37-chain-executed.png`（点执行后才删；时间轴 `逻辑工具：数链（摩天楼） → 删 r1c3:9、r4c1:9`；已删位置 ghost 红框/删除线保留到下次编辑）。
- 并排对比：`r37-before-after-chain.png`（左=Before 线上自动删除+`X链、摩天楼`；右=After 预览不动盘+只见「摩天楼」+执行/取消）。
- ALS 执行：`after/r37-als-generated.png`（r30 fixture 16 格 → 推断 ALS，工具条出现「执行」，r4c3 仍含 7/8）、`after/r37-als-executed.png`（点执行后 r4c3 的 7/8 删除；时间轴 `执行 ALS 删数：r4c3:7、r4c3:8`；ALS 标注保留）。

## 自动化验证
- `cd dsh/plugins/sudoku-board && npm test`（含 puzzle-switch 8 组）EXIT 0。
- `cd web && npm test`（含 logic-tools 10 组、logic-selection-matrix 79/79、hint-image 等）EXIT 0。
- `node web/scripts/tool-loop-check.mjs --only r37` → **12 checks / 0 failed**：数链预览不自动删/链线 3+模式格 4+红框 2/执行后删 2 + 历史 `逻辑工具：数链（摩天楼）→ 删 …`/幽灵删除线/撤销恢复/取消不改盘/ALS 推断→执行→撤销/部分候选盘幽灵删数（不再无删数）。
- 适配回归：`--only logicsel` 34/34、`--only recordimport` 14/14、`--only v1tools` 32/32（旧断言按续三十七新语义更新：摩天楼、自动点执行、移动端标签 `命中：摩天楼`）。
- 全量 E2E：本地全量 `tool-loop-check.mjs` 共 **741 checks**；首轮 40/41 loops（唯一失败是 `alswxyz` 里 grouped 链旧断言仍按「自动删」，已改为「预览→执行」并把技巧说明 `whys` 带入执行结果；修后 `--only alswxyz` 14/14、`--only r37` 12/12）；其余 40 loops 全过（含 solver 17、v1tools 32、logicsel 34、recordimport 14、hlsw 106）。CI deploy 运行全量作为最终门禁（结果见 PR 评论与 `live-after/`）。

## 说明 / 边界
- 数链预览显示本次命中集合（同一策略多实例/多策略并列时为其并集）；想只执行某一条链可取消后只选该链的起点+终点或节点再跑。
- ALS 执行只删 `targets` 中仍存在的候选；未标目标不会新增（只删不增）；标注保留到「清除」/新推断。
- 求解器提示图（续三十八）见 `artifacts/r38-solver-image/`。


## 6. 线上验证（2026-12-30 13:26 CST）
- 合并：PR #66 → merge commit `98a99816`；首次 deploy run [`52683057131`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52683057131) 在 E2E 12 分钟超时上限处被截断（日志：已跑 40 loops 全 PASS，含 solver 17、v1tools 32、testdev 37、alswxyz 14、deployprompt 17；05:11:26 后仅剩 r37 loop 未跑）→ PR #67（merge `8d031bc0`）把 deploy-web E2E `timeout-minutes: 12 → 18`。
- 重跑 deploy run [`52684988663`](https://github.com/penglingwei/sudoku-board-dsh/actions/runs/52684988663) **success**：全量 **41 loops / 741 checks / 0 failed**（含 r37 12 checks、solver 17 checks），05:26:34 UTC 发布 `Deploy web from 8d031bc`。
- 线上 `version.json` = **`8d031bc0c0b6`**（builtAt `2026-12-30T05:14:06.952Z`）；fetch 探针 **8/8 PASS**（version/index meta/app.js 解码含续三十七–续三十九 update-notes + `data-web-solver-image`/`data-web-solver-save-image`/`data-sb-tool-execute`/`als:execute`/幽灵/九宫格标注；`live-after/facts-fetch.json`）。
- Chrome 线上实测（`live-after/facts-browser.json`）：Nx25 求解器提示图已加载（424×498、绿框 `r3c4=6`、保存按钮）；数链 `r3c1:9`+`r6c3:9` → **预览**（`status:preview`、只报「摩天楼」、3 链线 + 4 模式格 + 2 待删红框 `r1c3:9`/`r4c1:9` 均为 present、候选未删）→ 点执行后 `status:hit/executed:true`、候选删掉 + 幽灵状态 + 时间轴 `逻辑工具：数链（摩天楼） → 删 r1c3:9、r4c1:9`；截图 `live-after/r37r38-live-*.png`。
