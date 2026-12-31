# 续四十八 · 硬核第四弹 Nx76–Nx85（网页 60 题 / 硬核 40 道）

> 用户 12-31 09:17：「你再出一些题目」
> 交付：10 道全新纯逻辑有趣硬核 Nx76–Nx85（0 强制链、0 回溯；SE 5.4–6.8 / 体验 6.5–9.2 由易到难；23–25 给定、K=23–31；含 K=23 全库最冷、K=24 自动1 一格不填两题冷开局）。

## 10 题一览（后台视角，勿提前剧透给玩家）

| ID | 题名 | 给定 | 自动1 填 | K | SE | 体验 | 主看家（focus） | 硬步 / 类 | 看点 |
|---|---|---|---|---|---|---|---|---|---|
| Nx76 | 硬核 ㉛ | 25 | 4 | 29 | 5.4 | 6.5 | 带鳍 X翼 | 8 / 6 | 纯翼鱼无链：带鳍X翼+带鳍剑鱼+X翼，W翼×3/双线风筝/Y翼，0 XY、18 步非单步 |
| Nx77 | 硬核 ㉜ | 24 | **0** | **24** | 5.4 | 6.7 | X链 | 8 / 6 | **自动1 一格不填**冷开局（留 57 格）；9 步区块排除+24 步非单步；X链+WXYZ+带鳍X翼×2+双线风筝×2 |
| Nx78 | 硬核 ㉝ | 24 | 7 | 31 | 6.1 | 7.2 | 双线风筝 | 8 / 6 | 双线风筝+X链；仅 2 步区块排除、0 XY |
| Nx79 | 硬核 ㉞ | 24 | 5 | 29 | 6.4 | 7.8 | X翼 | 10 / 6 | X翼+WXYZ；0 链、仅 2 步区块排除 |
| Nx80 | 硬核 ㉟ | **23** | **0** | **23** | 6.5 | 8.1 | 第一类唯一矩形 | 10 / 6 | **K=23 全库最冷**（23 给定+自动1 0 格、留 58 格）；UR1+强链环×2+WXYZ×3+Y翼×2 |
| Nx81 | 硬核 ㊱ | 24 | 7 | 31 | 6.5 | 8.7 | BUG+1 | 10 / 8 | BUG+1 收尾·8 类：X翼+WXYZ×2+W翼×2+带鳍剑鱼+摩天楼+XYZ翼+双线风筝，0 XY |
| Nx82 | 硬核 ㊲ | 25 | 3 | 28 | 6.6 | 8.7 | XYZ翼 | 10 / 8 | XYZ翼+Y翼×2+带鳍X翼+WXYZ×2+双线风筝+W翼+强链环+XY链；仅 2 步区块排除 |
| Nx83 | 硬核 ㊳ | 24 | 1 | 25 | 6.8 | 9.1 | 剑鱼 | 11 / 8 | 剑鱼领衔·K=25；带鳍X翼+摩天楼+WXYZ×2+强链环×2+W翼×2+Y翼+XY链 |
| Nx84 | 硬核 ㊴ | 24 | 2 | 26 | 6.8 | 9.1 | 带鳍剑鱼 | 9 / 9 | **九类全明星**：带鳍剑鱼+带鳍X翼+X翼+强链环+WXYZ+W翼+Y翼+双线风筝+XY链，9 步 9 类全不重复 |
| Nx85 | 硬核 ㊵ | 24 | 2 | 26 | 6.8 | 9.2 | XY链 | 10 / 7 | **UR 双连**：第一类唯一矩形×2+第二类唯一矩形+带鳍剑鱼+强链环×2+XY链+双线风筝+WXYZ×2；21 步非单步，本题最硬 |

- 10 题主看家互不相同：带鳍X翼 / X链 / 双线风筝 / X翼 / 第一类唯一矩形 / BUG+1 / XYZ翼 / 剑鱼 / 带鳍剑鱼 / XY链；0 步基础染色；≤1 条 XY 链；体验分 Nx76 6.5 → Nx85 9.2 严格由易到难。
- 两题自动1 零落子：**Nx77（K=24）**、**Nx80（K=23，全库最冷）**；Nx83 K=25（自动1 只填 1 格）。
- 没有 7+ 强制链/回溯（第三弹已有 Nx73–Nx75 三道 8.5/8.5/9.9）；未改评分公式、权重或关卡档位。

## Before / After（选关「硬核」筛选：30 张 → 40 张）

- **Before** = 线上 R47 `eed88e81adcd`（2026-12-31 09:38–09:39 CST 实测）：选关「全部 50 / 硬核 30」；硬核末段 Nx66–Nx75（最后一张 Nx75，硬核 ㉚）；无 Nx76–Nx85。
- **After** = 本批本地构建（`eed88e81adcd-dirty`，同 1280×900、同浅色、默认无草稿）：选关「全部 60 / 硬核 40」；硬核末段 Nx70–Nx85（新增 Nx76–Nx85，硬核 ㉛–㊵，SE 5.4–6.8 / 体验 6.5–9.2）；选关副标题追加「Nx76–Nx85 为 2026-12-31 第四弹：10 道纯逻辑有趣硬核 5.4–6.8 / 体验 6.5–9.2 由易到难，含 K=23/K=24 零落子冷开局」；页脚「内置 60 题」。

![before/after picker](r48-before-after-picker.png)

- Before 原始：`before/before-picker-hard-end.png`（另 `before-picker-all-top.png`、`before-picker-hard-top.png`、`before-picker-all-end.png`；facts：`before/before-facts.json`：all 50 / hard 30 / last Nx75）。
- After 原始：`after/after-picker-hard-end.png`（`after-picker-hard4.png` 以 Nx76 起头显示 Nx76–Nx85；`after-picker-all-top.png`、`after-picker-hard-top.png`、`after-picker-all-end.png`；facts：`after/after-facts.json`：all 60 / hard 40 / newIds Nx76–Nx85）。
- After 盘面载入：`after/after-board-nx85.png`（顶部标签「硬核 ㊵ · Nx85 · 24 给定」，24 给定 0 候选）、`after/after-board-nx80-k23.png`（「硬核 ㉟ · Nx80 · 23 给定」，K=23 全库最冷）。

## 生成与验证

- 来源：R48 新扫 14 组定向 hunt（`/tmp/sudoku-r48-hunt/`）共 **277,480 attempts** → 29 条新候选；与 R33 未用逻辑池 85 条对照 → 合并去重 114 条 → 人工 10 选（全部来自本次新扫）；统计见 `hunt-stats.txt`。
- `verify-hard4` PASS（`verify-hard4.txt`）：独立回溯唯一解 10/10、与 Nx25–Nx75 题面/解无重复、`seRate` 实时重算 = 候选 `se`、规范逻辑路径逐步 replay 终盘一致且不删真解数字、硬步 8–11/类 6–9/SE 5.4–6.8/无染色/≤1 XY、10 hook 互异、两题自动1 零落子。
- `web npm test`：全绿（`puzzles-extra.test` 30 题 / 第四弹 10 hook / 体验由易到难 / 两题零落子冷开局；`se-rating.test` 60 题 / Nx76–Nx85 抽查）。
- E2E `picker`：18 → **19 checks**（60 卡、Nx56–Nx85 30 张、Nx85 载入 24 给定/硬核 ㊵、硬核 40 张、SE/体验 60 卡 + 第四弹 Nx76–Nx85、无随机按钮、做过/刷新/居中）；本地全量 `tool-loop-check`：**43/43 loops · 769 checks · 0 failed**（`e2e-summary.txt`）；上线记录见下。
- 线上 After（deploy 后补）：见 `live-after/` 与 PR 评论。

## 线上真机复测（live-after）

- 上线：PR #74 合并 `30779dec69a2` → deploy `52882365169` **success**（43 loops / 769 checks / 0 failed）；live-after 于 2026-12-31 10:11 CST 对线上 <https://penglingwei.github.io/sudoku-board-dsh/> 真机复测（`meta sb-version` / facts：`30779dec69a2`；回填文档 commit 后 `version.json` = 最终 main head，功能代码同 merge commit）。
- 实测（1280×900 / 浅色 / 默认无草稿 / 清空 localStorage）：选关「全部 **60** / 硬核 **40**」；硬核末段 Nx70–Nx85（新增 Nx76–Nx85，硬核 ㉛–㊵）；Nx85 载入 24 给定、顶部「硬核 ㊵ · Nx85 · 24 给定」；Nx80 载入 23 给定、顶部「硬核 ㉟ · Nx80 · 23 给定」；无 Nx75 之后缺卡/错位；SE/体验分与 `se-ratings.js` 一致（Nx76 体验 6.5 … Nx85 9.2）。
- 证据：`live-after/live-after-picker-all-top.png`、`live-after-picker-hard-end.png`（Nx70–Nx85）、`live-after-picker-hard4.png`（Nx76 起）、`live-after-board-nx85.png`、`live-after-board-nx80-k23.png`、`live-after-facts.json`。
- 既有功能回归：deploy 工作流同轮跑 `web npm test` + 全量 `check:tools` 43 loops / 769 checks 全绿；live-after 选关/切题无 JS 报错（与本地 E2E 一致）。
