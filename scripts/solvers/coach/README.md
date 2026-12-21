# scripts/solvers/coach — sudoku.coach 官方 next-hint 提取器

用 Node 直接加载 `dsh/plugins/sudoku-live/public/sudoku-coach/js/` 里的官方压缩 bundle
（`jCfXtZs-*.js` + `jCfXtZb-*.js`，与 live `/zh-cn/s/Mefr` 同 hash），在 `vm` 沙箱中复现
sudoku.coach 的 **两遍 hint 算法**（Zf `jX2em.jX4a5`），输出官方 next hint 的结构化 JSON。
不联网、不需要浏览器、无第三方依赖。

详细拆解见 [`docs/solvers/sudoku-coach-solver.md`](../../../docs/solvers/sudoku-coach-solver.md)。

## 命令

```bash
# 用户候选盘面（snapshot 的 candidates；没有候选标记的格按“任意数字”处理）
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --json

# 全量合法候选（忽略 snapshot.candidates，由 givens + values 重算）
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode full --json

# 任意 snapshot 文件（{variant, givens, values, candidates}）
node scripts/solvers/coach/next-hint.mjs --state /path/to/state.json --mode user --json

# 人类可读摘要 / 带 clean-room 交叉校验 / 只跑 clean-room forcing-net
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --text
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --verify --json
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --clean --json

# 技巧注册表（注册顺序 / tier / 默认启用）
node scripts/solvers/coach/next-hint.mjs --list-techniques --text   # 或 --json

# 自测（42 项断言：Mefr 71064506 user/full + 369e2254 + 6a03d54b + 演化链 + clean-room 对照 + CLI）
node scripts/solvers/coach/selftest.mjs
```

`--ref` 接受 8 位 stateId、tag（`@Mefr#71064506:record` / `@Mefr#71064506:analyze[r2c1,r2c8]`）或 `latest`，
从 `~/.dsh/state/sudoku-board/snapshots/<id>.json` 读取（可用 `--snapshot-dir` 或 `SUDOKU_STATE_DIR` 覆盖）。

## 输出（`--json`，节选 / 完整字段见报告）

```json
{
  "engine": "sudoku.coach",
  "mode": "user",
  "ok": true,
  "technique": "Nishio Forcing Chain/Net",
  "techniqueZh": "西尾强制链/强制网",
  "techniqueKey": "jX10o",
  "techniqueInfo": { "internal": "nishio", "registryName": "Nishio Forcing Chain", "tier": 6, "subRank": 10, "registrationIndex": 64, "defaultEnabled": true },
  "tier": 6,
  "start": { "candidate": "r4c3:7", "cell": "r4c3", "digit": 7 },
  "eliminations": [{ "cell": "r4c3", "digit": 7 }],
  "placements": [],
  "autoCleaned": [],
  "explanationKey": "SOLVER_ALGO_NISHIO_REGION",
  "explanation": "7可以被排除，理由如下。假设为真，区域将无法包含5。",
  "explanationHtml": "<span class='jX341' style='background-color: #f77c7c'>7</span>可以被排除，理由如下。假设为真，<span class='jX341' style='background-color: #f7c67c'></span>区域将无法包含5。",
  "net": {
    "form": "unit-no-place",
    "kind": "row",
    "unit": { "kind": "row", "index": 4, "label": "row 4", "digit": 5, "cells": ["r4c1", "...", "r4c9"] },
    "assumedTrue": { "candidate": "r4c3:7", "cell": "r4c3", "digit": 7 },
    "contradictingCandidates": ["r4c2:5", "r4c3:5", "r4c4:5"],
    "chains": [ { "target": "r4c2:5", "steps": [ { "candidate": "r4c3:7", "truth": true }, "...", { "candidate": "r4c2:5", "truth": false } ], "links": [ { "from": "r4c3:7", "to": "r4c3:9", "relation": "weak" }, "... strong ..." ] }, "..." ],
    "chainLength": 6,
    "cellsInvolved": 6,
    "summaryZh": "假设 r4c3:7 为真（红），沿强/弱链推导：..."
  },
  "chain": { "chains": ["..."], "chainLength": 6 },
  "pattern": null,
  "hintFlow": {
    "pass1": { "techniqueKey": "jX1be", "technique": "Hidden Pair", "basic": false },
    "pass2": { "techniqueKey": "jX10o", "technique": "Nishio Forcing Chain" },
    "chosenPass": "userCandidates",
    "chosenTechniqueKey": "jX10o"
  },
  "raw": { "jX5nv": "jX10o", "jX3fb": 1, "meta": { "jX2g": "jX10o", "jX67": "SOLVER_ALGO_NISHIO_REGION", "jX86": ["..."], "jXaf": [5], "jXaq": [27, 28, 29, 36, 37, 38, 45, 46, 47], "jXa4": [596], "jX31": 78, "jX4s": 300 } }
}
```

- 消除类技巧：`eliminations` = 显式删数；落子类：`placements` = 落子，`autoCleaned` = 落子触发的自动清理（同数 peers + 落子格其他候选），`eliminations` 不含自动清理。
- `--mode full` 时忽略输入 `candidates`，由 `givens + values` 重算全量合法候选。
- `--verify` 额外给出 `cleanCheck`（官方 jX10o 解与 `lib/nishio.mjs` 净室实现是否一致；`agree` 字段）。
- 出错（快照不存在 / 非 classic / 无解等）时输出 `{ok:false, error}` 并以退出码 2 结束。

## 模块

| 文件 | 作用 |
|---|---|
| `next-hint.mjs` | CLI 入口（`--state/--ref/--mode/--json/--text/--verify/--clean/--list-techniques`） |
| `lib/coach-engine.mjs` | 在 Node `vm` 加载官方 Zs+Zb bundle；构造 `jX2o` 盘面；复现两遍 hint 算法；解码 technique/eliminations/placements/net/explanation；导出 `officialNishioEntries`、`listTechniques` |
| `lib/nishio.mjs` | 净室强制网（Nishio）实现：与官方 `jX7y.jX52p/jX52e` 相同的强/弱链传播、单元/格矛盾、链长与排序；用于交叉校验与结构化链输出 |
| `selftest.mjs` | 42 项断言自测（见报告 §8） |

## 局限（详见报告 §9）

- 仅 classic 9×9（`variant:"classic"`）；chaos/变种约束的 board state 未构造。
- 官方 bundle 在 `vm` 中运行；只复现 hint 路径（Zf `jX2em.jX4a5`），不是浏览器端全 UI。未在真实浏览器 UI 里点击验证（但 bundle/翻译/label 与 live 页面同源同 hash）。
- 非 forcing 类技巧只输出 `pattern`（cells/digits/高亮区，来自 `jXx.jXa4/jXaf/jXaq`），没有逐技巧的结构化语义；强迫族（`jX10o/jXxs/jX1wf/jX7t4`）才有完整 `net/chains/links`。
- clean-room `nishio.mjs` 只实现强制网；官方 next hint 的权威来源始终是官方 engine。
