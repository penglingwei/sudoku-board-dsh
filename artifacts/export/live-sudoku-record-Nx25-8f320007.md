## 做题记录 · Nx25 宗师 ③

| 项目 | 内容 |
| --- | --- |
| 题目 | Nx25 · 经典 9×9 · 宗师练习 ③（24 给定，内置题库） |
| 时间 | 2026-12-26 18:31（UTC+8） |
| 进度 | 进行中 · 27/81 格（新填 3） · 候选 5 格 |
| 时间轴 | 共 15 步 · 当前第 15 步 |
| 状态 ID | `8f320007` |
| 页面 | https://penglingwei.github.io/sudoku-board-dsh/ |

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

**时间轴**（共 15 步 · 当前第 15 步）

1. 填 r1c1=6
2. 填 r1c2=1
3. 填 r1c3=2
4. 候选 +1 r1c5
5. 候选 +2 r1c5
6. 候选 +3 r2c1
7. 候选 +7 r2c1
8. 候选 +4 r3c2
9. 候选 +9 r3c2
10. 候选 +2 r5c5
11. 候选 +5 r5c5
12. 候选 +8 r5c5
13. 候选 +1 r9c9
14. 候选 +6 r9c9
15. 撤销：候选 +6 r9c9

**回放 JSON**（盘面 + 候选 + 标注 + 时间轴；可交给助手分析/校验）

```json
{"format":"sudoku-board/web-record@1","exportedAt":"2026-12-26T10:31:41.594Z","source":{"app":"sudoku-board-web","url":"https://penglingwei.github.io/sudoku-board-dsh/"},"puzzleInfo":{"id":"Nx25","title":"经典 9×9 · 宗师练习 ③","level":"宗师","givensCount":24,"source":"builtin"},"stateId":"8f320007","valuesText":"612400000008000009005008071001207008070900000300000410100300080200090004080001000","givens":{"r1c4":4,"r2c3":8,"r2c9":9,"r3c3":5,"r3c6":8,"r3c8":7,"r3c9":1,"r4c3":1,"r4c4":2,"r4c6":7,"r4c9":8,"r5c2":7,"r5c4":9,"r6c1":3,"r6c7":4,"r6c8":1,"r7c1":1,"r7c4":3,"r7c8":8,"r8c1":2,"r8c5":9,"r8c9":4,"r9c2":8,"r9c6":1},"candidates":{"r1c5":[1,2],"r2c1":[3,7],"r3c2":[4,9],"r5c5":[2,5,8],"r9c9":[1]},"colors":{},"candColors":{},"links":[],"twoNets":{},"als":[],"history":{"nodes":["开始","填 r1c1=6","填 r1c2=1","填 r1c3=2","候选 +1 r1c5","候选 +2 r1c5","候选 +3 r2c1","候选 +7 r2c1","候选 +4 r3c2","候选 +9 r3c2","候选 +2 r5c5","候选 +5 r5c5","候选 +8 r5c5","候选 +1 r9c9","候选 +6 r9c9","撤销：候选 +6 r9c9"],"current":15},"timeline":{"total":15,"current":15,"futureCount":0,"entries":[{"i":1,"label":"填 r1c1=6","kind":"edit","future":false},{"i":2,"label":"填 r1c2=1","kind":"edit","future":false},{"i":3,"label":"填 r1c3=2","kind":"edit","future":false},{"i":4,"label":"候选 +1 r1c5","kind":"edit","future":false},{"i":5,"label":"候选 +2 r1c5","kind":"edit","future":false},{"i":6,"label":"候选 +3 r2c1","kind":"edit","future":false},{"i":7,"label":"候选 +7 r2c1","kind":"edit","future":false},{"i":8,"label":"候选 +4 r3c2","kind":"edit","future":false},{"i":9,"label":"候选 +9 r3c2","kind":"edit","future":false},{"i":10,"label":"候选 +2 r5c5","kind":"edit","future":false},{"i":11,"label":"候选 +5 r5c5","kind":"edit","future":false},{"i":12,"label":"候选 +8 r5c5","kind":"edit","future":false},{"i":13,"label":"候选 +1 r9c9","kind":"edit","future":false},{"i":14,"label":"候选 +6 r9c9","kind":"edit","future":false},{"i":15,"label":"撤销：候选 +6 r9c9","kind":"undo","future":false,"of":"候选 +6 r9c9"}]},"view":{"mode":"candidate","selectedCells":[],"multiMode":false,"highlightDigit":2,"edited":true}}
```
