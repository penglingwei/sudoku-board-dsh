# 续十六：链弧度自适应（横竖都轻弧、竖链别太弯）+ 链撤销只撤链 + 更新日志页（2026-12-28 晚）

用户 14:17–14:27 UTC 连续反馈：
- 「竖向的链太弯曲了，稍微弯曲一点，优化一些自适应算法吧」
- 「“链”的撤销，现在不是撤销上一个链，这个超出预期了」
- 「横着的链怎么又没有弧度了呢？横着和竖着的链都要有一点弧度」
- 「加一个链接吧，链接到changelog，我想知道每次更新更新了哪些东西，是不是我需要的，有没有漏掉东西」

**Before = 线上 R15 `8396a0a6`（续十四+续十五）**；**After = 本次 R16**（合并后 live-after 见 `live-after/`）。

- **横链**（`horiz-before-r15.json` / `horiz-after-r16.json`，`z-horiz-before.png` / `z-horiz-after.png`）：干净弦 `r1c1:1→r1c3:1` Before `line` `M20.33 20.33L144.33 20.33`（bulge 0）→ After `arc` `Q82.33 33.97`（bulge 6.8，无 `avoid`）。被 `r1c2:1` 挡住时两版都是 `arc`+`avoid=true`、bulge 12、到候选中心 12。
- **竖链**（`vertical-before-r15.json` / `vertical-after-r16.json`，`z-vert-before.png` / `z-vert-after.png`；Nx25 全标 4 条同列链）：`r1c2:6→r4c2:6` bulge **34→18**（`Q191.67 14`→`Q159.67 86`）；`r1c1:9→r4c1:9` **32→18**（`Q-2.33 274.67`→`Q25.67 202.67`）；`r1c2:2→r3c2:2` 10、`r2c2:4→r4c2:4` 10 不变；4 条仍 `arc`+`avoid=true`，到不相关候选中心最近 ≥9.1（方框半宽 8 → 框外；不穿数字）。评分 `bulge + 5×tier + 2×(T?1:0)`（R15 是 `22×tier`）。
- **链撤销**（`chainundo-before.log` / `chainundo-after.log`）：同样操作「2 条链 → 候选 `+8 r1c1` → 链撤销」。Before：`撤销：候选 +8 r1c1`（误撤候选；links 仍 2；候选 c8=false）；After：`撤销链：链 弱 r1c2:6 — r4c2:6`（links 1；候选 c8=true；保留其它操作）；再撤 → 撤第 1 条；第 3 次 → `没有可撤销的链操作` 不误撤；Z 回退 `撤销链` 节点恢复第 1 条链、候选仍在。
- **更新日志**（`changelog-shots/`、`probe-changelog.mjs`）：顶栏 `data-web-changelog-link`（Before 顶栏无此按钮，见 `tb-before.png`；After 见 `tb-after.png`）+ 盘下 `data-web-changelog-hint` + 说明弹窗 `data-web-changelog-help` → `changelog.html`（17 条更新 + 6 条「已知未做/另案」；顶部显示线上版本；360px `scrollWidth=360`；360 顶栏仍 4 键、日志按钮隐藏、盘下链接可见）。
- **线上复拍**：`live-after-r15/` = R15 线上（R16 部署前）：竖链 4 链大弧 `linkvert-r15-live.png/.json`、横链直线 `horiz-live-r15.*`、链撤销误撤 `chainundo-before.log`、用 R16 断言跑 R15 线上 → `linkarc-r16-tests-on-r15-red.json`（7 checks 2 failed：横链 line、V3 34>22）；`live-after/` = R16 线上复拍（部署后：`horiz-after.png`、`linkvert-after.png`、`chainundo-after.log`、`linkarc+chainundo+hlsw+toolkeys+cmdclick` 线上闭环、`changelog-live.png`、`version.json`）。
- **R16 线上复测**（`live-after/`；线上 `9a0ca0dc`）：`--only linkarc,chainundo,hlsw,toolkeys,cmdclick` = **145/145 checks**；横链轻弧 6.8（`horiz-live-after.*`）、被 r1c2:1 挡 12；竖链 V3 18、Vc1 18、V2/V5 10（`linkvert-live-after.*`，不穿数字）；链撤销 `撤销链：…` 保留候选 +8（`chainundo-live-after.log`）；更新日志页线上 items=17 gaps=6、360 无溢出（`changelog-shots/`、`changelog-live.log`）；`version.json` 入库。
- **证据图**：`arcs-changelog-before-after.png`（A 横链、B 竖链 4 链+表、C 链撤销时间轴对比表、D 更新日志页/顶栏/360、验证/闭环）。生成脚本 `/tmp/sudoku-work2/make-r16-sheet.py`（不入库；产物即 PNG）。
- **闭环**：web `check:tools` **30/30 loops，516 checks，0 failed**（`linkarc` 7：横链干净弦 6.8、横链被挡 12、竖链 3 条、V3≤22、V2/V5≤12；`chainundo` 4；`hlsw` 115、`qa` 19、`toolkeys` 7 等）；`classic.test.mjs` 跨格/分组改弧断言、`MfAvoid`/`MfVert` 保持；`ui-check --classic` 83/83；plugin 12 套件、web `npm test` 全过。原始报告：`artifacts/tool-loop/local-r16-report.json`、`local-r16-run.log`、`uicheck-classic-r16.*`。
