# 经典数独题库（后台）

`classic-bank.json` 是为「再来一道」准备的后台题库：**34 道经典 9×9**（中等 3 / 进阶 7 / 挑战 2 / 大师 10 / 宗师 5 / 地狱 5 / 炼狱 2），全部由 `build-bank.mjs`、`build-master.mjs`、`build-supreme.mjs`、`build-hell.mjs`、`build-inferno.mjs` 生成并校验：

- 每道题有**唯一解**（独立回溯计数）；
- 每道题都能只靠逻辑推进解完（不靠猜）：先用 单候选/唯一候选（裸单/隐藏单），卡住后按
  区块排除/数对/数组 → 鱼/翼/染色/唯一矩形/BUG → 链 的顺序用插件自带的
  `lib/techniques.mjs` 检测器走通；
- 按**实际需要的非单步技巧**分级：`中等`（仅区块/数对/数组）、`进阶`（需要至少一个鱼/翼/染色/UR/BUG+1）、`挑战`（XY链或 3+ 个进阶技巧步骤）、`大师`（24–26 给定；至少 4 步进阶/XY链硬步骤、3 种以上不同进阶技巧、5–8 步非单步）、`宗师`（23–25 给定；至少 5 步硬步骤、4 种以上不同进阶技巧、6–9 步非单步）、`地狱`（22–24 给定；至少 5 步硬步骤、7–9 步非单步、4 种以上硬技巧，且至少含一步链/染色/XY链）、`炼狱`（21–23 给定；至少 6 步硬步骤，或 5 步含 XY链 + ≥2 步链/染色；7–9 步非单步）；
- 全部题目原文、答案、逐步技巧路径、统计都在 `classic-bank.json` 里；**答案/focus/tags 不要提前发给玩家**。

## 题库一览（后台视角）

| 编号 | 级别 | 给定 | 主要看点（后台，勿剧透） | 步数 |
|---|---|---|---|---|
| Nx01 | 中等 | 28 | 区块排除法 | 1 |
| Nx02 | 中等 | 29 | 显性数对 | 1 |
| Nx03 | 中等 | 30 | 区块排除法 | 1 |
| Nx04 | 进阶 | 29 | 摩天楼结构 | 5 |
| Nx05 | 进阶 | 26 | X翼（二阶鱼） | 2 |
| Nx06 | 进阶 | 27 | Y翼 | 3 |
| Nx07 | 进阶 | 30 | W翼 | 4 |
| Nx08 | 进阶 | 27 | 双线风筝结构 + Y翼 | 3 |
| Nx09 | 进阶 | 29 | 带鳍/退化X翼（二阶鱼） | 2 |
| Nx10 | 进阶 | 28 | BUG（全双值坟墓）+1 | 2 |
| Nx11 | 挑战 | 29 | XY链（进阶Y翼） | 4 |
| Nx12 | 挑战 | 26 | 双线风筝结构 + 带鳍/退化X翼 + Y翼 | 5 |
| Nx13 | 大师 | 26 | 显性数对 ×2 + 区块排除 + 隐性数对 + 摩天楼 + Y翼 + W翼 + BUG+1（开局自动1 仅填 11 格） | 8 |
| Nx14 | 大师 | 24 | 区块排除 + 显性数对 ×2 + 双线风筝 ×2 + 带鳍/退化X翼 + Y翼 | 7 |
| Nx15 | 大师 | 24 | 区块排除 ×2 + Y翼 ×2 + 摩天楼 + W翼 | 6 |
| Nx16 | 大师 | 25 | 显性数对 + 摩天楼 + 带鳍/退化X翼 + XY链 + Y翼 | 5 |
| Nx17 | 大师 | 25 | 区块排除 + X翼 + 摩天楼 + Y翼 + XYZ翼 | 5 |
| Nx18 | 大师 | 25 | 区块排除 ×2 + 摩天楼 + W翼 + XYZ翼 + 隐性数对 ×2 + W翼（开局自动1 只填 12 格） | 8 |
| Nx19 | 大师 | 25 | 区块排除 + 显性数对 + 双线风筝 + W翼 + XY链 + W翼 | 6 |
| Nx20 | 大师 | 25 | 区块排除 + X翼 + 双线风筝 + XYZ翼 + 区块排除 + 隐性数对 + 摩天楼 | 7 |
| Nx21 | 大师 | 25 | 双线风筝 + XYZ翼 + 带鳍X翼 + 显性数对 + 区块排除 + 摩天楼 | 6 |
| Nx22 | 大师 | 25 | 区块排除 + W翼 + Y翼 + 摩天楼 + 区块排除 + 显性数对 + BUG+1 | 7 |
| Nx23 | 宗师 | 24 | 区块排除 ×2 + 显性数对 + Y翼 + X翼 + 摩天楼 + 区块排除 + X翼 + W翼（开局自动1 只填 3 格） | 9 |
| Nx24 | 宗师 | 25 | 区块排除 + 显性数对 + 隐性数对 + 带鳍X翼 + X链 + 摩天楼 + 区块排除 + W翼 ×2（自动1 只填 11 格） | 9 |
| Nx25 | 宗师 | 24 | 区块排除 + 显性数对 ×2 + 双线风筝 ×2 + XYZ翼 + 基础染色 + XY链 | 8 |
| Nx26 | 宗师 | 24 | 区块排除 + X翼 + 显性数对 + 基础染色 ×2 + W翼 + 区块排除 + XY链 | 8 |
| Nx27 | 宗师 | 23 | 区块排除 + 摩天楼 + 双线风筝 + Y翼 + 区块排除 + Y翼 + W翼 | 7 |
| Nx28 | 地狱 | 23 | 区块排除 + 隐性数对 + XYZ翼 + 带鳍X翼 + X链 + 区块排除 + W翼 + 带鳍剑鱼 + XY链 | 9 |
| Nx29 | 地狱 | 24 | 区块排除 + 显性数对 + 摩天楼 + Y翼 + W翼 + XY链 + XYZ翼 + W翼 + 显性三数组 | 9 |
| Nx30 | 地狱 | 24 | 区块排除 + 显性数对 ×2 + 摩天楼 + 双线风筝 + W翼 + 带鳍X翼 + X链 + 区块排除 | 9 |
| Nx31 | 炼狱 | 23 | 区块排除 + 显性数对 + 摩天楼 + 双线风筝 + W翼 + 摩天楼 + 基础染色 + XY链 | 8 |
| Nx32 | 炼狱 | 23 | 显性数对 + 隐性数对 + X翼 + X链 + Y翼 + 区块排除 + W翼 + XY链 | 8 |
| Nx33 | 地狱 | 23 | 区块排除（14 排除）+ 双线风筝 + XYZ翼 + 显性数对 + 区块排除 + XY链 ×2 + 带鳍X翼（2026-12-24 补货） | 8 |
| Nx34 | 地狱 | 23 | 区块排除 + 显性数对 + 显性三数组 + 摩天楼 + 双线风筝 + 带鳍X翼 + X链 + XY链（2026-12-24 补货） | 8 |

推荐上题顺序：**先中等热身**（Nx03 → Nx02 → Nx01），再进阶（Nx05 → Nx06 → Nx07 → Nx09 → Nx10 → Nx08；可按玩家兴致换顺序），再挑战（Nx11 → Nx12），觉得太简单再上 **大师**（Nx15 → Nx16 → Nx17 → Nx18 → Nx19 → Nx20 → Nx21 → Nx22 → Nx13 → Nx14 按玩家反馈灵活），然后 **宗师**（Nx23 → Nx24 → Nx25 → Nx26 → Nx27），再 **地狱**（Nx28 → Nx29 → Nx30 → Nx33 → Nx34）、**炼狱**（Nx31 → Nx32）。`served` 记录已发出的编号，避免重复（以 `classic-bank.json` 的 `served` 为准；2026-12-24 已发 Nx33）。

## 出题（给玩家）步骤

1. 从 `classic-bank.json` 取一道未 `served` 的题；把它的 `id` 写入 `served`。
2. 构造卡片（**只给题面，不给 `solution`/`focus`/`tags`**）：
   ```json
   {"id":"Nx02","title":"经典 9×9 · 中等练习 ②","subtitle":"经典 9×9 · 3×3 宫 · 29 给定 · 唯一解","variant":"classic","givens":{...}}
   ```
3. 更新右侧栏基准：`POST http://127.0.0.1:3082/sudoku-board/current-card`，body `{"card": <上面的卡片>}`（右侧栏轮询 auto-follow 新 `updatedAt`，约 1.2 秒切到新题；旧完成盘快照/tag 仍在历史里可回溯）。
4. 在回复里贴 ```sudoku-board 围栏（同一卡片 JSON）；玩家即可在新卡片上做题，旧卡保留。
5. 玩家点 `记录/分析/提示` 后会生成新快照/tag；`:analyze`/`:hint` 用 `classic-bank.json` 的 `solution`（后台）核对，不泄露答案；如果题目被 `重做` 或改动了给定，以快照的 `givens` 为准。

`reference/Nx01.json … Nx32.json` 已写入插件，含 3×3 宫区域和给定（无答案），供 Host 校验/回溯识别经典盘。

## 重新生成

```bash
node puzzles/build-bank.mjs --max-attempts 2500 --max-seconds 120    # 中等/进阶/挑战 -> classic-bank.json
node puzzles/build-master.mjs --max-attempts 2000 --max-seconds 120  # 大师 -> master-bank.json（再合并进 classic-bank）
node puzzles/build-supreme.mjs --max-attempts 5000 --max-seconds 180 # 宗师 -> supreme-bank.json（再合并进 classic-bank）
node puzzles/build-hell.mjs --max-attempts 8000 --max-seconds 150     # 地狱 -> hell-bank.json（再合并）
node puzzles/build-inferno.mjs --max-attempts 12000 --max-seconds 200 # 炼狱 -> inferno-bank.json（再合并）
```

`build-bank.mjs` / `build-master.mjs` / `build-supreme.mjs` / `build-hell.mjs` / `build-inferno.mjs` 都是随机生成器（每次重跑会得到另一批题并覆盖各自输出文件）；**题库已固定，平时不要重跑**。`build-master.mjs` 要求：24–26 给定、硬步骤（进阶+XY链）≥4、非单步 5–8 步、至少 3 种不同进阶技巧；`build-supreme.mjs` 要求：23–25 给定、硬步骤≥5、非单步 6–9 步、至少 4 种不同进阶技巧。2026-12-24 补货记录：因玩家反馈「大师段位太简单」，重跑 `build-hell.mjs`（8000 attempts）生成 2 道新地狱题，追加为 Nx33（地狱④）/ Nx34（地狱⑤）并补 `reference/Nx33.json`、`reference/Nx34.json`；原 Nx28–Nx30 保留，Nx33 已发、Nx34 备用；`hell-bank.json` 为本次新批原稿；`inferno-bank.json` 未变动（旧 2 题保留）。

`master-bank.json` / `supreme-bank.json` / `hell-bank.json` / `inferno-bank.json` 是生成原稿，合并入 `classic-bank.json` 时按难度重排为 Nx18–Nx22（大师⑥–⑩）、Nx23–Nx27（宗师①–⑤）、Nx28–Nx30（地狱①–③）、Nx31–Nx32（炼狱①–②）；`master-bank.batch1.json` 是第一批大师题（已并入 Nx13–Nx17）的存档。**补货规则**：当未出的硬题（大师+宗师+地狱+炼狱）≤3 道时，重跑对应生成器并把新题追加进 `classic-bank.json`、补 `reference/NxNN.json`。脚本会：
- 随机终盘 → 挖到 26–30 个给定，逐格检查唯一解；
- 用 `lib/techniques.mjs` 的逻辑路径求解并分级；
- 过滤掉纯单步题、逻辑解不动的题、步骤过多的题；尽量让每道进阶题的主要技巧/签名不重复；
- 写出 `classic-bank.json`（每接受一道即落盘）。
