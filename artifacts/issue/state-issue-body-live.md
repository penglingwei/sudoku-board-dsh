## 题目状态 · Nx25 宗师 ③

| 项目 | 内容 |
| --- | --- |
| 题目 | Nx25 · 经典 9×9 · 宗师练习 ③（24 给定，内置题库） |
| 时间 | 2026-12-26 17:35（UTC+8） |
| 进度 | 进行中 · 27/81 格（新填 3） · 候选 5 格 |
| 状态 ID | `8f320007` |
| 页面 | https://penglingwei.github.io/sudoku-board-dsh/ |

**想请教**：请分析当前盘面并给下一步提示（优先简单技巧 / 我可能漏看的技巧）；不用直接给完整答案，也不用直接替我填数。

**当前盘面**（1–9 已填/给定，0 为空）

```text
612400000
008000009
005008071
001207008
070900000
300000410
100300080
200090004
080001000
```

**候选**（5 格；`格: 数字…`）

```text
r1c5: 1 2
r2c1: 3 7
r3c2: 4 9
r5c5: 2 5 8
r9c9: 1
```

<details>
<summary>题目状态 JSON（盘面 + 候选 + 标注；可交给助手分析/校验）</summary>

```json
{"format":"sudoku-board/web-issue-state@1","exportedAt":"2026-12-26T09:35:32.368Z","source":{"app":"sudoku-board-web","url":"https://penglingwei.github.io/sudoku-board-dsh/"},"puzzleInfo":{"id":"Nx25","title":"经典 9×9 · 宗师练习 ③","level":"宗师","givensCount":24,"source":"builtin"},"stateId":"8f320007","valuesText":"612400000008000009005008071001207008070900000300000410100300080200090004080001000","givens":{"r1c4":4,"r2c3":8,"r2c9":9,"r3c3":5,"r3c6":8,"r3c8":7,"r3c9":1,"r4c3":1,"r4c4":2,"r4c6":7,"r4c9":8,"r5c2":7,"r5c4":9,"r6c1":3,"r6c7":4,"r6c8":1,"r7c1":1,"r7c4":3,"r7c8":8,"r8c1":2,"r8c5":9,"r8c9":4,"r9c2":8,"r9c6":1},"candidates":{"r1c5":[1,2],"r2c1":[3,7],"r3c2":[4,9],"r5c5":[2,5,8],"r9c9":[1]},"colors":{},"candColors":{},"links":[],"twoNets":{},"als":[],"view":{"mode":"candidate","selectedCells":["r9c9"],"multiMode":false,"highlightDigit":2,"edited":true}}
```
</details>
