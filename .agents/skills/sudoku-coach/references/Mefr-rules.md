# Mefr —《A Sudoku You'll Never Solve》规则与数据参考

- **链接**：<https://sudoku.coach/zh-cn/s/Mefr>（`https://sudoku.coach/beapi/get-sudoku/Mefr` 返回原始题面；页面 `mainInitData.specificSudoku` 同内容）。
- **元数据**：`sudoku_id: Mefr`；`name: A Sudoku You'll Never Solve`；`author: Jeroen De Meyer`；`host_name: Curexya`；`difficulty: 10`；`custom_constraints: false`；`published_date_utc: 2026-12-20 10:42:28`；`sudoku` 为普通 81 位给定串（非 SCv7 编码）。
- **规则**：**标准 9×9 Sudoku** —— 每行、每列、每个 **3×3 宫** 恰含 1–9；**无**外围和值/装饰文本/额外约束（`jX2c` 为空；解析后 `jX4u` 是标准 3×3 宫编号 1–9 的 81 格映射；不是 MaEw 的混沌区域）。`custom_constraints:false`。
- **给定**：23 个。网格（`.`=空；完整 map 见 `dsh/plugins/sudoku-board/reference/Mefr.json` 的 `givens`）：

```
5...7.1..
..1..8...
....42.5.
....3...4
1....62..
...9..3.7
..4....6.
67.......
9....58..
```

- **唯一性/难度核验**（只用 `reference/Mefr.json` 的规则/给定，不把解写进卡/快照）：
  - Z3：23 给定 + 行/列/3×3 宫 `Distinct` → `sat`，模型与站点 `solution` 一致；加「至少一格不同」再解 → `unsat`（唯一解）。**不需要任何隐藏约束**。
  - 单数传播（裸单+隐单）只推出 5 格（28/81）；MRV 回溯 891 节点 / 890 次试填出唯一解 → 对人是极端难题；题名/难度 10 指逻辑难度，不是题面不完整。
  - 给定分布：行 `[3,2,3,2,3,3,2,2,3]`、列 `[4,1,2,1,3,4,4,2,2]`、宫 `[2,4,2,1,3,4,4,1,2]`；数字 1–9 各 2–3 个。
  - **不要把站点 `solution` 抄进卡片/快照/参考/回复。**

## 插件数据与文件

- `dsh/plugins/sudoku-board/reference/Mefr.json`：`id/variant:"classic"/regions`（A–I 各 3×3 宫 9 格）/`givens`（23）/题名/作者/来源/日期。**不含解、不含 clues**。
- `dsh/plugins/sudoku-board/seed/Mefr.json`：初始卡（`id:"Mefr"`, `variant:"classic"`, `title`, `subtitle`, `givens`）；解析为 23 给定、0 候选、`stateId f66219f4`、tag `@Mefr#f66219f4`。
- 当前基准盘（2026-12-20 晚切换）：`current-card.json` / `sidebar*.json` = Mefr 初始盘；基线记录 `@Mefr#f66219f4:record`（`snapshots/f66219f4.json`、`latest.json`、`history.jsonl`）。
- 旧 MaEw 完成盘保留在 `@MaEw#07eaa7b5:record`；显式 `sudoku_board({"action":"backtrack","id":"@MaEw#07eaa7b5:record"})` 可恢复（自动回溯按当前题目隔离，不会自动跨题）。
- 经典盘工具条只显示 **填数/候选**（`Q/W` 切换；`E/R` 忽略）；无外围提示（`clues:null`）→ 紧凑方形盘；3×3 宫线自动画（`data-sb-box`）；`givens` 深色加粗且只读；用户填数偏蓝（`data-sb-user`）；颜色/边界在经典里隐藏且校验时忽略。
- 快照/live state 额外字段：`variant:"classic"`、`givens`、`clues:null`；`values` 含给定，`newCells` 不含给定；`stateId` 哈希包含 `variant`/`givens`。
- 校验（Host `validateSnapshot` / `backtrack` / `lint.mjs`）：给定必须齐全且未改；行列/3×3 宫无重复；候选不在已填格且不含同行/列/宫已填数；不给颜色/边界报错；无 clues 不查和值。
- 测试：`dsh/plugins/sudoku-board/test/classic.test.mjs`；`ui-check/run.mjs --classic`（18 checks + 5 截图）；`lint.mjs seed/Mefr.json`。

## 回复规则（Mefr）

- tag `@Mefr#<stateId>:record|analyze|hint` 以快照为权威，不用侧栏或原围栏覆盖。
- `analyze`：只报给定/填数/候选的逻辑问题；颜色/边界标注不判错；不泄露未填数/解。
- `hint`：按经典规则推下一步（单数/锁定候选/数对/链等），说明依据快照；不念存储解、不替用户落子。
- `record`：只确认归档与变化，不主动分析/提示。
- `回溯`：自动按 Mefr 最近无错 tag；指定 tag 用 `id`；报告恢复/跳过原因并提醒刷新右侧栏。
