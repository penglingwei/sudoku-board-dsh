# /test/ 逻辑工具简化聚合（续十二 · 2026-12-28 上午）

用户 01:34–01:45 UTC：先要「推到正式网页」，随后「起重机、摩天轮这些其实都可以简化成一个按钮…其实也是链」「那个数对，你就叫数对，几数对啊，什么显性隐性啊，都工具判断」，最后定「还是在测试网页给我搞吧，正式网页感觉先别上了」；并确认工具统一选候选数（未选＝整盘）。

- **改动**：`/test/` 工具模块 32 个独立按钮 / 10 组 → **9 组 18 工具**（12 单技巧 + 6 聚合，覆盖全部 32 个已实现技巧）；聚合按钮自动判断命中哪个并在结果/记录写清（单数链 → X链、摩天楼；数对 → 显性数对、隐性数对；带鳍鱼 → 带鳍 X翼/三剑鱼/水母；唯一矩形 → 各类型）；纯函数聚合层 `dsh/plugins/sudoku-board/lib/logic-tools.mjs`；`web/dev/dev.js|dev.css|index.html`；主站（正式网页）未改。
- **Before / After**（`logic-tools-dev-before-after.png`）：**Before** = 线上 `8ae472f1`（旧 32 按钮 / 10 组）；**After** = 本次构建（真实鼠标 + 手机真触摸）。A 桌面初始工具模块；B 三剑鱼结果；C 旧「X链」→ 新「单数链」；D 旧「显性数对」→ 新「数对」；E 手机 390 真触摸；F 深色。
- **目录**：`before/`（线上旧版：8 张 + `results.json` + `probe.log`）、`after/`（本次本地：8 张 + `results.json` + `probe.log`）、`live-after/`（线上新版验证）、`probe-r12-test-page.mjs`（`--base <url> --dir <out> --tag before|after --mode old|new`；真实鼠标/触摸）。
- **测试**：`testdev` **30 checks**（含 9 组 18 工具/6 聚合、单数链聚合、数对聚合、三数对、带鳍鱼、单数链未在所选、排除法填 5 格 + 撤销）；`web/test/logic-tools.test.mjs`；`web npm test` / plugin `npm test` / `ui-check --classic` 83/83；全量 `check:tools` 26/26 loops / 485 checks。
