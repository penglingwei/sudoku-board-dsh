#!/usr/bin/env node
/**
 * MaEw 当前盘面逻辑链构建器。
 * 读取 steps 定义 -> 计算每一步后的盘面/候选（基础候选 ∩ 已推出的候选范围）-> 校验最终状态
 * 与当前盘面一致 -> 写出 logic.json 与自包含 index.html。
 *
 * 排序：只依赖题面规则/40 提示 + 当前盘面已标注的区域结构（A/G/H 完整区域、C/D/E 着色组、当前边界）；
 * 不读取 API 答案；额外强制值仅来自本链的局部和值/反例推导（Z3 复核见 verify.py）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))

/* ------------------------------------------------------------------ 规则与题面 */
const CLUES = {
  top: [20, 19, 3, 8, 7, 11, 12, 13, 20],
  right: [12, 17, 8, 5, 9, 14, 11, 19, 16],
  bottom: [10, 9, 26, 17, 11, 17, 25, 11, 9],
  left: [11, 23, 11, 14, 9, 10, 1, 13, 14],
  second: { top: { 6: 28 }, right: { 7: 16 }, bottom: { 1: 25 }, left: { 6: 17 } },
}
// 区域划分（A–I）仅用于候选计算与区域结构说明；其唯一性/定理来自既有 analysis 与已接受步骤，不作为数值推导前提。
const REGION_ROWS = [
  'AABBBBCCC',
  'AAAAABCCC',
  'AADDBBCEC',
  'DDDBBFEEC',
  'DFFFFFGEE',
  'DDHFFFGEE',
  'DHHIIIGEE',
  'HHHIIIGGG',
  'HHHIIIGGG',
]
const REGION_LETTERS = { blue: 'A', magenta: 'C', green: 'D', red: 'E', orange: 'G', yellow: 'H' }
const COLOR_HEX = {
  blue: '#86c2f6', magenta: '#f2a0d2', green: '#89d4ac', red: '#f09088',
  orange: '#f7b96b', yellow: '#f1dd7d', purple: '#b59bf0', grey: '#c5ced9', lime: '#b2de78',
}
const COLOR_NAMES = { blue: '蓝 A', magenta: '品红 C', green: '绿 D', red: '红 E', orange: '橙 G', yellow: '黄 H' }

/* ------------------------------------------------------------------ 坐标工具 */
const C = (r, c) => 'r' + String(r) + 'c' + String(c)
const ALL_CELLS = []
for (let r = 1; r <= 9; r += 1) for (let c = 1; c <= 9; c += 1) ALL_CELLS.push(C(r, c))
const rcOf = (cell) => [Number(cell[1]), Number(cell[3])]
const regionOf = (cell) => { const [r, c] = rcOf(cell); return REGION_ROWS[r - 1][c - 1] }
const regionLetter = (color) => REGION_LETTERS[color]

/* ------------------------------------------------------------------ 起点（前 8 步骨架） */
const BASE_VALUES = { r7c1: 1, r1c3: 3, r7c7: 5 }
const BASE_COLORS = {
  blue: ['r1c1', 'r1c2', 'r2c1', 'r2c2', 'r2c3', 'r3c1', 'r3c2'],
  magenta: ['r1c8', 'r1c9', 'r2c8', 'r2c9', 'r3c9'],
  green: ['r4c1', 'r4c2', 'r5c1', 'r6c1', 'r6c2', 'r7c1'],
  orange: ['r5c7', 'r6c7', 'r7c7', 'r8c7', 'r8c8', 'r8c9', 'r9c7', 'r9c8', 'r9c9'],
  yellow: ['r6c3', 'r7c2', 'r7c3', 'r8c1', 'r8c2', 'r8c3', 'r9c1', 'r9c2', 'r9c3'],
  red: ['r6c8', 'r6c9', 'r7c8', 'r7c9'],
}
const BASE_BORDERS = [
  'r3c1|r4c1', 'r3c2|r4c2', 'r1c2|r1c3', 'r1c3|r2c3', 'r4c7|r5c7', 'r5c3|r6c3', 'r5c6|r5c7', 'r5c7|r5c8',
  'r6c2|r6c3', 'r6c2|r7c2', 'r6c3|r6c4', 'r6c6|r6c7', 'r6c7|r6c8', 'r7c1|r7c2', 'r7c1|r8c1', 'r7c3|r7c4',
  'r7c6|r7c7', 'r7c7|r7c8', 'r7c8|r8c8', 'r7c9|r8c9', 'r8c3|r8c4', 'r8c6|r8c7', 'r9c3|r9c4', 'r9c6|r9c7',
]

/* ------------------------------------------------------------------ 目标：当前盘面（仅作构建校验；不把整解写进产物） */
const TARGET_VALUES = {
  r1c3: 3, r1c4: 8, r1c5: 7, r2c1: 8, r2c2: 9, r2c3: 1,
  r6c1: 2, r6c2: 8, r6c3: 7, r7c1: 1, r7c2: 3, r7c3: 8, r7c7: 5,
  r8c1: 6, r8c2: 5, r8c3: 2, r8c6: 8, r9c1: 4, r9c2: 1, r9c3: 9,
}
const TARGET_COLORS = {
  blue: ['r1c1', 'r1c2', 'r2c1', 'r2c2', 'r2c3', 'r2c4', 'r2c5', 'r3c1', 'r3c2'],
  magenta: ['r1c7', 'r1c8', 'r1c9', 'r2c7', 'r2c8', 'r2c9', 'r3c9'],
  green: ['r4c1', 'r4c2', 'r5c1', 'r6c1', 'r6c2', 'r7c1'],
  orange: ['r5c7', 'r6c7', 'r7c7', 'r8c7', 'r8c8', 'r8c9', 'r9c7', 'r9c8', 'r9c9'],
  yellow: ['r6c3', 'r7c2', 'r7c3', 'r8c1', 'r8c2', 'r8c3', 'r9c1', 'r9c2', 'r9c3'],
  red: ['r6c8', 'r6c9', 'r7c8', 'r7c9'],
}
const TARGET_BORDERS = [
  ...BASE_BORDERS,
  'r1c4|r2c4', 'r1c5|r2c5', 'r1c6|r1c7', 'r2c3|r3c3', 'r2c4|r3c4', 'r2c5|r2c6', 'r2c5|r3c5', 'r2c6|r2c7', 'r3c2|r3c3',
]

/* ------------------------------------------------------------------ 候选格范围：沿用用户此前笔记出现过的候选格（42 个当前空格） */
// 来源：快照 262cd200 / b45b9356 / f47abeac / 当前 118da359 中 candidates 出现过的格子 ∩ 当前空格。
const ACTIVE_CELLS = [
  'r1c1', 'r1c2', 'r1c6', 'r2c4', 'r2c5', 'r2c6', 'r2c7', 'r2c8', 'r2c9',
  'r3c1', 'r3c2', 'r3c3', 'r3c6', 'r4c1', 'r4c2', 'r4c3', 'r5c1', 'r5c2', 'r5c3', 'r5c7',
  'r6c4', 'r6c5', 'r6c6', 'r6c7', 'r6c8', 'r6c9', 'r7c4', 'r7c5', 'r7c6', 'r7c8', 'r7c9',
  'r8c4', 'r8c5', 'r8c7', 'r8c8', 'r8c9', 'r9c4', 'r9c5', 'r9c6', 'r9c7', 'r9c8', 'r9c9',
]

/* ------------------------------------------------------------------ 步骤定义 */
const steps = [
  {
    key: 'base', phase: '起点', title: '起点：已接受的前 8 步骨架',
    summary: '3 个确定数 + 9 个同区组 + G 区/边界/候选；区域结构按当前盘面标注。',
    cluesUsed: [],
    highlights: [],
    reasoning: [
      '规则：9×9 拉丁方阵（每行、每列 1–9）；9 个 <strong>4-连通</strong> 9 格区域（每区 1–9）；无 3×3 宫、无预填数。40 个外圈提示：主提示 = 从边缘相邻格到<strong>第一道区域边界</strong>的连续格和（含起点、不含边界后）；4 个第二提示 = 累计到<strong>第二道边界</strong>（首段+次段）。',
      '已接受步骤 001–003 给出：<code>r7c1=1</code>（左 r7=1）及边界 <code>r7c1|r7c2</code>；<code>r1c3=3</code> 及边界 <code>r1c2|r1c3</code>、<code>r1c3|r2c3</code>。',
      '已接受步骤 002 用「首段互异上界」得 9 个同区组（蓝 A 7 格、品红 C 5 格、C2 2 格、B2 2 格、E1 2 格、E2 2 格、橙 G 9 格、黄 L1 4 格、红 I1 4 格）；004–008 得 A 扩到 8 格、G 完整 9 格与 11 条边界、<code>r7c7=5</code>（右 r7 第二提示 16 = 右 r7 主提示 11 + r7c7）、G 的配对方程与 8 格候选。',
      '起点采用当前盘面已标注的区域结构：蓝 A、黄 H、橙 G 为完整 9 格区域；品红 C 7 格、绿 D 6 格、红 E 4 格是同区组；边界共 24 条（上方列出的 24 条）。<strong>A 区补全和 A/B/C 相关边界由本链推出</strong>；C2 并入 C、H 的格集与 I 的 3×3 下方结构按当前盘面标注采用（其唯一性由既有唯一性证明与已接受步骤支撑，这里不重复证明）。',
      '候选层：沿用你此前记过候选的格子范围（42 个当前空格）。HTML 中可切换「你的候选格」与「全部空格」；候选数字按行/列/区排除 + 本链逐步推出的范围收窄，不替你把单候选直接填成数字。',
    ],
    candidateFacts: {},
  },
  {
    key: 'H', phase: 'H 区', title: '黄色 H 区：9 格和值方程 + 3 分支穷举',
    summary: 'r6c3=7 → H 区 9 格全部确定（+9 格）。',
    cluesUsed: ['left:6', 'left:6s', 'left:8', 'left:9', 'bottom:1', 'bottom:2', 'bottom:3'],
    highlights: ['r6c3', 'r7c2', 'r7c3', 'r8c1', 'r8c2', 'r8c3', 'r9c1', 'r9c2', 'r9c3'],
    fills: { r6c3: 7, r7c2: 3, r7c3: 8, r8c1: 6, r8c2: 5, r8c3: 2, r9c1: 4, r9c2: 1, r9c3: 9 },
    extraDerived: [],
    reasoning: [
      '<strong>先得 r6c3</strong>：左 r6 主提示 10，首段是绿 D 的 r6c1、r6c2（边界 r6c2|r6c3）⇒ <code>r6c1+r6c2=10</code>。左 r6 第二提示 17 累计到第二道边界 r6c3|r6c4，即 10 + r6c3 ⇒ <code>r6c3=7</code>。',
      '把黄 H 的其余 8 格记作 a=r8c1,b=r8c2,c=r8c3,d=r9c1,e=r9c2,f=r9c3,g=r7c2,h=r7c3。由提示读段（边界均已在起点边界中）：<code>a+b+c=13</code>（左 r8=13）、<code>d+e+f=14</code>（左 r9=14）、<code>d+a=10</code>（下 c1=10）、<code>e+b+g=9</code>（下 c2=9）、<code>f+c+h+7=26</code>（下 c3=26）。',
      'H 区和 45：<code>45 − 7 − 13 − 14 = g+h = 11</code>。H 区已用 7（r6c3），行 7 已有 1（r7c1）与 5（r7c7），故 g,h 不能取 1、5、7；和为 11 只能 <code>{2,9}</code> 或 <code>{3,8}</code>。列 3 已有 r1c3=3 ⇒ h≠3，故 (g,h) 只能是 (2,9)、(9,2)、(3,8) 三种。',
      '代入其余五式，在「1–9 不重复」下穷举 6 元组 (a,b,c,d,e,f)：<br><code>(2,9) → 0 解； (9,2) → 0 解； (3,8) → 唯一解 (6,5,2,4,1,9)</code>。',
      '核验：13 ✓、14 ✓、4+6=10 ✓、1+5+3=9 ✓、9+2+8+7=26 ✓、H 区 9 格为 {1..9} ✓。填入 9 格（累计 12 格）。',
    ],
    candidateFacts: {},
  },
  {
    key: 'A1', phase: 'A/C 区', title: '蓝色 A 区补全为 9 格；列 4/5 顶提示定 r1c4、r1c5',
    summary: 'r2c5∈A（反证）→ A 满 9 格，补 7 条边界与 2 格蓝色；r1c4=8、r1c5=7。',
    cluesUsed: ['top:4', 'top:5'],
    highlights: ['r2c4', 'r2c5', 'r1c4', 'r1c5'],
    fills: { r1c4: 8, r1c5: 7 },
    addColors: { blue: ['r2c4', 'r2c5'] },
    addBorders: ['r1c4|r2c4', 'r1c5|r2c5', 'r2c3|r3c3', 'r2c4|r3c4', 'r2c5|r2c6', 'r2c5|r3c5', 'r3c2|r3c3'],
    extraDerived: [],
    reasoning: [
      'A 区 8 格为 r1c1,r1c2,r2c1,r2c2,r2c3,r2c4,r3c1,r3c2（蓝），设第 9 格为 w；由连通性 w 只能接在 A 的外沿（r2c5 或 r3c3 等）。',
      '<strong>w 必在 {r2c5, r3c3}</strong>：若 w 不是 r2c5 也不是 r3c3，则 r2c5∉A、r3c3∉A。左 r2=23 的首段止于 r2c4 ⇒ <code>r2c1+r2c2+r2c3+r2c4=23</code>；左 r3=11 首段止于 r3c2 ⇒ <code>r3c1+r3c2=11</code>。A 区和 45 ⇒ <code>r1c1+r1c2+23+11+w=45</code> ⇒ <code>r1c1+r1c2+w=11</code>；但左 r1=11 首段正是 r1c1+r1c2 ⇒ w=0，矛盾。',
      '<strong>w≠r3c3</strong>：若 w=r3c3，则 r2c5∉A，左 r2 首段 r2c1..r2c4=23；左 r3 首段 r3c1+r3c2+r3c3=11，记 U=r3c1+r3c2=11−r3c3。上 c1=20 与上 c2=19 首段分别为 r1c1,r2c1,r3c1 与 r1c2,r2c2,r3c2 ⇒ <code>20+19 = (r1c1+r1c2) + (r2c1+r2c2) + U</code>。左 r1=11 ⇒ r1c1+r1c2=11 ⇒ <code>r2c1+r2c2 = 28−U = 17+r3c3 ≥ 18</code>，但两个不同数字之和至多 9+8=17，矛盾。',
      '故 <strong>w=r2c5</strong>：A 满 9 格 = {r1c1,r1c2,r2c1–r2c5,r3c1,r3c2}；补蓝 r2c4、r2c5 与 7 条 A 外边界（r1c4|r2c4、r1c5|r2c5、r2c3|r3c3、r2c4|r3c4、r2c5|r2c6、r2c5|r3c5、r3c2|r3c3）。',
      '上 c4=8：首段从 r1c4（B）开始，r2c4∈A 且边界 r1c4|r2c4 ⇒ 首段仅 r1c4 ⇒ <code>r1c4=8</code>。上 c5=7：同理 r1c5（B）/r2c5（A）间有边界 r1c5|r2c5 ⇒ <code>r1c5=7</code>。',
    ],
    candidateFacts: { r2c3: [1], r2c4: [2, 3], r2c5: [2, 3] },
  },
  {
    key: 'A2', phase: 'A/C 区', title: 'A 区数字链：r2c1=8、r2c2=9、r2c3=1；并推出 r1c1/r1c2/r3c1/r3c2',
    summary: 'r2c1=8,r2c2=9,r2c3=1；另推出 r1c1=5,r1c2=6,r3c1=7,r3c2=4（当前盘面未填，候选记为单候选）；r2c4/r2c5={2,3}。',
    cluesUsed: ['left:1', 'left:2', 'left:3', 'top:1', 'top:2'],
    highlights: ['r2c1', 'r2c2', 'r2c3', 'r1c1', 'r1c2', 'r3c1', 'r3c2'],
    fills: { r2c1: 8, r2c2: 9, r2c3: 1 },
    extraDerived: [{ cell: 'r1c1', digit: 5 }, { cell: 'r1c2', digit: 6 }, { cell: 'r3c1', digit: 7 }, { cell: 'r3c2', digit: 4 }],
    reasoning: [
      '左 r2=23 首段 r2c1..r2c5（边界 r2c5|r2c6）⇒ <code>p + q = 23</code>，其中 p=r2c1+r2c2，q=r2c3+r2c4+r2c5。上 c1+c2=39 = (r1c1+r1c2)+(r2c1+r2c2)+(r3c1+r3c2) = 11 + p + 11（左 r1=11、左 r3=11，首段都在 c1–c2）⇒ <code>p=17</code>，<code>q=6</code>。',
      'A 区数字 1–9：p={8,9}，q 的三格为 {1,2,3}。若 r2c1=9,r2c2=8，则上 c1 给 r1c1+r3c1=11、上 c2 给 r1c2+r3c2=11；连同左 r1、左 r3 的 11，四式逼出 r1c1=r3c2 与 r1c2=r3c1（A 区/列重复），矛盾 ⇒ <code>r2c1=8, r2c2=9</code>。',
      '于是 r1c1+r3c1=12，r1c2+r3c2=10。A 区剩余 {4,5,6,7}；行 1 已有 3(r1c3)、8(r1c4)、7(r1c5) ⇒ r1c1,r1c2 不能取 7，和 11 只能 {5,6}。r1c1+r3c1=12 且同列不能同数 ⇒ <code>r1c1=5, r3c1=7</code>；<code>r1c2=6, r3c2=4</code>。',
      '列 3：r1c3=3；H 区填入后列 3 有 r6c3=7、r7c3=8、r8c3=2、r9c3=9，故 r2c3∈{1,2,3} 只能 <code>r2c3=1</code>；于是 r2c4,r2c5={2,3}。',
      '当前盘面已填 <code>r2c1=8,r2c2=9,r2c3=1</code>；另外四个强制值 <code>r1c1=5,r1c2=6,r3c1=7,r3c2=4</code> 你尚未填入，本链以单候选显示，不替你落子。',
    ],
    candidateFacts: { r1c1: [5], r1c2: [6], r3c1: [7], r3c2: [4], r2c4: [2, 3], r2c5: [2, 3] },
  },
  {
    key: 'C', phase: 'A/C 区', title: 'C 组整理与 B/C 边界：r2c6=5；r2c7–r2c9 候选 {4,6,7}',
    summary: 'C2（r1c7,r2c7）并入品红 C → 7 格；补 r1c6|r1c7、r2c6|r2c7 两条边界；推出 r2c6=5、r2c7–c9={4,6,7}（当前未填，候选）。',
    cluesUsed: ['left:2', 'right:2'],
    highlights: ['r2c6', 'r2c7', 'r2c8', 'r2c9', 'r1c7', 'r2c7'],
    fills: {},
    addColors: { magenta: ['r1c7', 'r2c7'] },
    addBorders: ['r1c6|r1c7', 'r2c6|r2c7'],
    extraDerived: [{ cell: 'r2c6', digit: 5 }],
    reasoning: [
      '当前盘面把 C2 组 r1c7,r2c7（step-002 已证同区）与品红 C 组合并，C 组现 7 格；据此补 B/C 边界 <code>r1c6|r1c7</code>、<code>r2c6|r2c7</code>（此处按当前盘面的区域结构整理，不展开独立证明）。',
      '左 r2=23 首段 r2c1..r2c5=23；右 r2=17 首段 r2c7..r2c9=17（边界 r2c6|r2c7）⇒ 行 2 总和 45 给 <code>r2c6 = 45−23−17 = 5</code>。',
      '行 2 已由 A 区用 {1,2,3,8,9}，r2c6=5 ⇒ 剩余数字 {4,6,7} 正好填 r2c7,r2c8,r2c9（和 17 ✓）⇒ 三格候选均为 <code>{4,6,7}</code>。当前盘面未填它们，保持候选。',
      '候选同步：r2c6 收窄为单候选 [5]；r2c7–c9 由旧笔记的 [4,5,7] 更新为 [4,6,7]（5 已定在 r2c6、6 从 B 区剩余回到 C 行）。',
    ],
    candidateFacts: { r2c6: [5], r2c7: [4, 6, 7], r2c8: [4, 6, 7], r2c9: [4, 6, 7], r1c6: [1, 2, 4, 9], r3c6: [1, 2, 4, 6, 9] },
  },
  {
    key: 'D', phase: 'D/F 与 E/G', title: '绿 D 组与第 6 行：r6c1=2、r6c2=8',
    summary: '左 r6 首段 10 + 列 1 剩余 {2,3,9} + 下 c1 第二提示 25 → r6c1=2,r6c2=8；r4c1/r5c1={3,9}。',
    cluesUsed: ['left:6', 'left:6s', 'bottom:1', 'bottom:1s'],
    highlights: ['r6c1', 'r6c2', 'r4c1', 'r5c1'],
    fills: { r6c1: 2, r6c2: 8 },
    extraDerived: [],
    reasoning: [
      '左 r6 首段 r6c1+r6c2=10（绿 D 组，边界 r6c2|r6c3）；由前面 A/H 结果，列 1 已知 r1c1=5、r2c1=8、r3c1=7、r7c1=1、r8c1=6、r9c1=4，已占 {1,4,5,6,7,8} ⇒ r4c1,r5c1,r6c1 是 <code>{2,3,9}</code>。',
      '下 c1 第二提示 25：从下往上 H 首段 r9c1+r8c1=10；第二段到 D 组边界（r3c1|r4c1）为 r7c1+r6c1+r5c1+r4c1 = 1+r6c1+r5c1+r4c1 ⇒ 10+1+r6c1+r5c1+r4c1=25 ⇒ <code>r4c1+r5c1+r6c1=14</code>（=2+3+9 ✓）。',
      'r6c1∈{2,3,9}：若 r6c1=9 ⇒ r6c2=1，与列 2 的 r9c2=1 重复；若 r6c1=3 ⇒ r6c2=7，与行 6 的 r6c3=7 重复。故 <code>r6c1=2, r6c2=8</code>，r4c1,r5c1={3,9}。',
      '按你的候选格范围补回候选：r4c1/r5c1=[3,9]；r4c2 旧笔记 [2,7] 去掉与 D 区 r6c1=2 冲突的 2 ⇒ [7]；r4c3/r5c3/r3c3=[4,5,6]（列 3 剩 {4,5,6}）；r5c2=[2,7]；r6c4–r6c6=[1,3,4,6]。',
    ],
    candidateFacts: {
      r4c1: [3, 9], r4c2: [7], r4c3: [4, 5, 6], r5c1: [3, 9], r5c2: [2, 7], r5c3: [4, 5, 6], r3c3: [4, 5, 6],
      r6c4: [1, 3, 4, 6], r6c5: [1, 3, 4, 6], r6c6: [1, 3, 4, 6],
    },
  },
  {
    key: 'EG', phase: 'D/F 与 E/G', title: '红 E 组配对与橙 G 区配对：候选收窄',
    summary: '红组 r6c8/c9={5,9}、r7c8/c9={4,7}；G 区 A={r5c7,r6c7}={1,4}、B/C/D 两组配置 → 候选 [7,9]/[3,9]/[3,7]/[6,8]/[2,8]/[2,6]。',
    cluesUsed: ['right:6', 'right:7', 'right:7s', 'right:8', 'right:9', 'bottom:7', 'bottom:8', 'bottom:9'],
    highlights: ['r5c7', 'r6c7', 'r6c8', 'r6c9', 'r7c8', 'r7c9', 'r8c7', 'r8c8', 'r8c9', 'r9c7', 'r9c8', 'r9c9'],
    fills: {},
    extraDerived: [],
    reasoning: [
      '<strong>红 E 组</strong>：r6c8,r6c9,r7c8,r7c9 同区。右 r6=14 首段 r6c9+r6c8=14（边界 r6c7|r6c8）；行 6 已有 2,8,7，可用 {1,3,4,5,6,9}，和为 14 只能 <code>{5,9}</code>（{6,8} 的 8 已在行内）⇒ r6c8,r6c9=[5,9]。',
      '右 r7 主提示 11 = r7c9+r7c8（边界 r7c7|r7c8）；第二提示 16 = 11 + r7c7(5) ✓。行 7 已有 1,3,8,5，可用 {2,4,6,7,9}；和为 11 的候选 {2,9} 或 {4,7}。E 区同区已用 9（r6 对）⇒ r7 对不能含 9 ⇒ <code>r7c8,r7c9=[4,7]</code>。',
      '<strong>橙 G 区</strong>（9 格完整区域，和 45，r7c7=5）：下 c7=25 给出 r5c7+r6c7+r7c7+r8c7+r9c7=25；右 r8=19 为 r8c7+c8+c9；右 r9=16 为 r9c7+c8+c9；下 c8=11 为 r8c8+r9c8；下 c9=9 为 r8c9+r9c9。记 A={r5c7,r6c7}、B={r8c7,r9c7}、C={r8c8,r9c8}、D={r8c9,r9c9}。',
      '右 r8 + 右 r9 = 35 覆盖 B∪C∪D；G 区和 45 中余下 A + r7c7 = 10 ⇒ <code>A=5</code>；下 c7=25 ⇒ B+A+5=25 ⇒ <code>B=15</code>；故 C=11、D=9。G 区 9 个数字为 1–9 去 5；A=5 可能 {1,4} 或 {2,3}。若 A={2,3}，余 {1,4,6,7,8,9} 只能 C={4,7}、B={6,9}、D={1,8}；但 C 两格都在列 8，而 r7c8∈{4,7} 也在列 8 → 重复，排除。故 <code>A={1,4}</code>，r5c7,r6c7=[1,4]。',
      '余 {2,3,6,7,8,9} 分给 B(15)、C(11)、D(9) 只有两组：<code>D={2,7}, C={3,8}, B={6,9}</code> 或 <code>D={3,6}, C={2,9}, B={7,8}</code>。结合行 8 已有 6,5,2、行 9 已有 4,1,9 及右 r8=19：配置一得行 8 G=(9,3,7)、行 9 G=(6,8,2)；配置二得行 8 G=(7,9,3)、行 9 G=(8,2,6)。',
      '两配置取并集并去掉行/列已用数 ⇒ 候选：r8c7∈{7,9}、r8c8∈{3,9}、r8c9∈{3,7}；r9c7∈{6,8}、r9c8∈{2,8}、r9c9∈{2,6}。与当前候选一致（保持不动）。',
    ],
    candidateFacts: {
      r5c7: [1, 4], r6c7: [1, 4], r6c8: [5, 9], r6c9: [5, 9], r7c8: [4, 7], r7c9: [4, 7],
      r8c7: [7, 9], r8c8: [3, 9], r8c9: [3, 7], r9c7: [6, 8], r9c8: [2, 8], r9c9: [2, 6],
    },
  },
  {
    key: 'I', phase: 'I 区与收束', title: '下方 I 区 3×3：下 c4/c5/c6 定 r8c6=8（并推出 I 区其余 8 格）',
    summary: '行 7/8/9 的 c4–c6 集合 + 下 c5=11、下 c4=17、下 c6=17 → r7c4=9,r7c5=2,r7c6=6,r8c4=1,r8c5=4,r8c6=8,r9c4=7,r9c5=5,r9c6=3；当前填 r8c6=8。',
    cluesUsed: ['bottom:4', 'bottom:5', 'bottom:6', 'top:4'],
    highlights: ['r7c4', 'r7c5', 'r7c6', 'r8c4', 'r8c5', 'r8c6', 'r9c4', 'r9c5', 'r9c6'],
    fills: { r8c6: 8 },
    extraDerived: [
      { cell: 'r7c4', digit: 9 }, { cell: 'r7c5', digit: 2 }, { cell: 'r7c6', digit: 6 },
      { cell: 'r8c4', digit: 1 }, { cell: 'r8c5', digit: 4 },
      { cell: 'r9c4', digit: 7 }, { cell: 'r9c5', digit: 5 }, { cell: 'r9c6', digit: 3 },
    ],
    reasoning: [
      '行 7：已有 r7c1=1,r7c2=3,r7c3=8,r7c7=5 且 r7c8,r7c9={4,7} ⇒ r7c4,r7c5,r7c6 为剩余 <code>{2,6,9}</code>。',
      '行 8：已有 6,5,2；两种 G 配置下 r8c7–c9 都占 {3,7,9} ⇒ 行 8 的 c4–c6 是 <code>{1,4,8}</code>。行 9：已有 4,1,9；G 三格占 {2,6,8} ⇒ 行 9 的 c4–c6 是 <code>{3,5,7}</code>。',
      '下方 I 区 = r7–r9 的 c4–c6（当前盘面区域结构；左侧 H、右侧 G 边界已在起点边界）；三行的集合合起来正好覆盖 1–9（{2,6,9}+{1,4,8}+{3,5,7}），与 I 区每区 1–9 一致。',
      '下 c5=11：r7c5∈{2,6,9}, r8c5∈{1,4,8}, r9c5∈{3,5,7}；唯一和为 11 的组合是 <code>2+4+5</code>（r7c5=2,r8c5=4,r9c5=5）。',
      '下 c4=17：r7c4∈{6,9}, r8c4∈{1,8}, r9c4∈{3,7}，可行组合仅 (9,1,7) 与 (6,8,3)；(6,8,3) 会使 r8c4=8 与列 4 的 r1c4=8 重复 ⇒ <code>r7c4=9, r8c4=1, r9c4=7</code>。',
      '下 c6=17：各行剩 r7c6=6、r8c6=8、r9c6=3（6+8+3=17 ✓）⇒ <code>r8c6=8</code> 填入当前盘面（累计 20 格）；其余 8 格已强制但未填，以单候选显示。',
    ],
    candidateFacts: {
      r7c4: [9], r7c5: [2], r7c6: [6], r8c4: [1], r8c5: [4], r9c4: [7], r9c5: [5], r9c6: [3],
    },
  },
  {
    key: 'DONE', phase: '核对', title: '当前盘面：20 格 / 33 条边界 / 6 组颜色 / 42 格候选',
    summary: '与当前盘面逐项核对；恢复你原来的候选格范围；列出强制未填值。',
    cluesUsed: [],
    highlights: [],
    fills: {},
    extraDerived: [],
    reasoning: [
      '逐项核对：填数 20 格（起点 3 + H 9 + A1 2 + A2 3 + D 2 + I 1）；边界 33 条（起点 24 + A 7 + B/C 2）；颜色 6 组 44 格：蓝 A 9、品红 C 7、绿 D 6、橙 G 9、黄 H 9、红 E 4。与当前盘面一致。',
      '<strong>强制但当前盘面未填</strong>：r1c1=5、r1c2=6、r3c1=7、r3c2=4、r2c6=5；I 区 r7c4=9、r7c5=2、r7c6=6、r8c4=1、r8c5=4、r9c4=7、r9c5=5、r9c6=3。它们以单候选显示，未替你落子。',
      '<strong>候选层恢复</strong>：你此前的 42 个候选格全部保留（原先被清到 17 格）；19 个你未记候选的空格保持空白（可在 HTML 里切到「全部空格」看完整基础候选）。旧笔记中已过期的数字已更新：r2c7–c9→[4,6,7]、r2c6→[5]、r4c2→[7]、r3c6→[1,2,4,6,9] 等。',
      '未展开/注意：C 组合并、I 区边界、部分 D/F 候选收窄沿用你的盘面标注或笔记范围；A 区补全与 A/B/C 边界、各填数与上述强制值由本链推出。Z3 独立核验（固定区域划分 + 规则/提示）见 <code>verify.py</code>：本链推出的 17 个当前填数与 13 个强制未填值均 entailed（起点 3 数来自已接受 001–003，不重复计）。',
    ],
    candidateFacts: {},
  },
]

/* ------------------------------------------------------------------ 构建状态与候选 */
const rgbCache = new Map()
function rgb(hex) {
  if (rgbCache.has(hex)) return rgbCache.get(hex)
  const h = hex.replace('#', '')
  const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  rgbCache.set(hex, v)
  return v
}
function baseCandidates(cell, values) {
  const [r, c] = rcOf(cell)
  const region = regionOf(cell)
  const used = new Set()
  for (const [other, digit] of Object.entries(values)) {
    if (other === cell) continue
    const [or, oc] = rcOf(other)
    if (or === r || oc === c || regionOf(other) === region) used.add(digit)
  }
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d))
}
function cloneState(s) {
  return {
    values: { ...s.values },
    colors: Object.fromEntries(Object.entries(s.colors).map(([k, v]) => [k, [...v]])),
    borders: [...s.borders],
    facts: Object.fromEntries(Object.entries(s.facts).map(([k, v]) => [k, [...v]])),
  }
}
function edgeKey(a, b) {
  return [a, b].sort((x, y) => {
    const [xr, xc] = rcOf(x); const [yr, yc] = rcOf(y)
    return xr * 9 + xc - (yr * 9 + yc)
  }).join('|')
}
function applyStep(state, def) {
  const next = cloneState(state)
  for (const [cell, digit] of Object.entries(def.fills || {})) {
    if (next.values[cell] !== undefined) throw new Error('duplicate fill ' + cell)
    next.values[cell] = digit
  }
  for (const [color, cells] of Object.entries(def.addColors || {})) {
    next.colors[color] = next.colors[color] || []
    for (const cell of cells) {
      if (next.colors[color].includes(cell)) continue
      for (const [otherColor, otherCells] of Object.entries(next.colors)) {
        if (otherColor !== color && otherCells.includes(cell)) throw new Error('cell already colored ' + cell + ' ' + otherColor)
      }
      next.colors[color].push(cell)
    }
  }
  const borders = new Set(next.borders)
  for (const edge of def.addBorders || []) {
    const [a, b] = edge.split('|')
    if (!ALL_CELLS.includes(a) || !ALL_CELLS.includes(b)) throw new Error('bad border ' + edge)
    borders.add(edgeKey(a, b))
  }
  next.borders = [...borders]
  for (const [cell, allowed] of Object.entries(def.candidateFacts || {})) next.facts[cell] = [...allowed]
  return next
}
function candidatesFor(state, cells) {
  const out = {}
  for (const cell of cells) {
    if (state.values[cell] !== undefined) continue
    const base = baseCandidates(cell, state.values)
    const allowed = state.facts[cell]
    const list = allowed ? base.filter((d) => allowed.includes(d)) : base
    if (list.length === 0) throw new Error('empty candidates for ' + cell)
    out[cell] = list
  }
  return out
}
function snapshotOf(state, step) {
  const empty = ALL_CELLS.filter((c) => state.values[c] === undefined)
  const active = ACTIVE_CELLS.filter((c) => state.values[c] === undefined)
  const candActive = candidatesFor(state, active)
  const candAll = candidatesFor(state, empty)
  return {
    values: Object.fromEntries(Object.entries(state.values).sort((a, b) => ALL_CELLS.indexOf(a[0]) - ALL_CELLS.indexOf(b[0]))),
    colors: Object.fromEntries(Object.entries(state.colors).map(([k, v]) => [k, [...v].sort((a, b) => ALL_CELLS.indexOf(a) - ALL_CELLS.indexOf(b))])),
    borders: [...state.borders].sort(),
    candidates: candActive,
    candidatesAll: candAll,
    valuesCount: Object.keys(state.values).length,
    borderCount: state.borders.length,
    candidateCells: active.length,
    candidateDigits: Object.values(candActive).reduce((n, l) => n + l.length, 0),
  }
}

/* ------------------------------------------------------------------ 校验候选合法性 */
function validateCandidates(state, cands) {
  for (const [cell, list] of Object.entries(cands)) {
    if (state.values[cell] !== undefined) throw new Error('candidate on filled cell ' + cell)
    if (!list.length || list.some((d) => !Number.isInteger(d) || d < 1 || d > 9)) throw new Error('bad candidate list ' + cell)
    if (new Set(list).size !== list.length) throw new Error('duplicate candidate ' + cell)
    const [r, c] = rcOf(cell); const region = regionOf(cell)
    for (const [other, digit] of Object.entries(state.values)) {
      if (other === cell) continue
      const [or, oc] = rcOf(other)
      if ((or === r || oc === c || regionOf(other) === region) && list.includes(digit)) {
        throw new Error('candidate ' + list + ' at ' + cell + ' conflicts with ' + other + '=' + digit)
      }
    }
  }
}

/* ------------------------------------------------------------------ 逐步骤构建 */
const built = []
let state = {
  values: { ...BASE_VALUES },
  colors: Object.fromEntries(Object.entries(BASE_COLORS).map(([k, v]) => [k, [...v]])),
  borders: [...BASE_BORDERS],
  facts: {},
}
let prevSnapshot = null
for (let i = 0; i < steps.length; i += 1) {
  const def = steps[i]
  if (i > 0) state = applyStep(state, def)
  if (i === 0) {
    // base step: fills/addColors/addBorders in base are already in state; candidateFacts empty
    if (Object.keys(def.fills || {}).length) throw new Error('base step should not fill')
  }
  const snap = snapshotOf(state, def)
  validateCandidates(state, snap.candidates)
  validateCandidates(state, snap.candidatesAll)
  if (!prevSnapshot) {
    built.push({ ...def, index: i, ...snap })
  } else {
    built.push({ ...def, index: i, ...snap })
  }
  prevSnapshot = snap
}

/* ------------------------------------------------------------------ 最终校验（对照当前盘面） */
const final = built[built.length - 1]
const assert = (cond, msg) => { if (!cond) throw new Error('CHECK FAILED: ' + msg) }
assert(final.valuesCount === 20, 'final values count ' + final.valuesCount)
assert(JSON.stringify(final.values) === JSON.stringify(Object.fromEntries(Object.entries(TARGET_VALUES).sort((a, b) => ALL_CELLS.indexOf(a[0]) - ALL_CELLS.indexOf(b[0])))), 'final values mismatch')
const sortedColors = Object.fromEntries(Object.entries(TARGET_COLORS).sort().map(([k, v]) => [k, [...v].sort()]))
assert(JSON.stringify(Object.fromEntries(Object.entries(final.colors).sort())) === JSON.stringify(sortedColors), 'final colors mismatch')
assert(JSON.stringify(final.borders) === JSON.stringify([...TARGET_BORDERS].sort()), 'final borders mismatch: ' + JSON.stringify(final.borders.filter((b) => !TARGET_BORDERS.includes(b))))
assert(JSON.stringify(Object.keys(final.candidates)) === JSON.stringify([...ACTIVE_CELLS].sort((a, b) => ALL_CELLS.indexOf(a) - ALL_CELLS.indexOf(b))), 'candidate cell coverage mismatch')
for (const cell of Object.keys(TARGET_VALUES)) assert(!Object.keys(final.candidates).includes(cell), 'filled cell in active candidates: ' + cell)

/* ------------------------------------------------------------------ 生成数据 */
const meta = {
  title: 'MaEw《Double-Stuffed Crust #1》· 当前盘面逻辑链',
  subtitle: '从前 8 步骨架 + 当前盘面区域标注，推到当前 20 格 / 33 条边界 / 6 组颜色 / 42 格候选',
  puzzle: 'MaEw',
  generatedAt: new Date().toISOString(),
  clues: CLUES,
  edgeLabels: {
    top: '上', right: '右', bottom: '下', left: '左',
  },
  regionMap: REGION_ROWS.join('/'),
  colorHex: COLOR_HEX,
  colorNames: COLOR_NAMES,
  regionLetters: REGION_LETTERS,
  activeCells: ACTIVE_CELLS,
  assumptions: [
    '规则：9×9 拉丁方阵；9 个 4-连通 9 格区域（每区 1–9）；无 3×3 宫、无预填数。40 提示：主提示到第一道边界；4 个第二提示累计到第二道边界。',
    '起点 = 已接受 step-001–008 的骨架（r7c1=1、r1c3=3、r7c7=5；9 个同区组；G 完整/边界/候选）；区域颜色/边界按当前盘面标注（A 蓝 7→9、C 品红 5→7、D 绿 6、E 红 4、G 橙 9、H 黄 9）。A 区补全与 A/B/C 边界由本链推出；C2 并入 C、I 区 3×3 结构按当前标注采用。',
    '数值结论只用局部和值/配对/反证；Z3 核验见 verify.py（仅作事后机器复核，不参与推理）。不读取 API 答案；不展开完整解。',
    '候选层：按用户此前候选笔记覆盖的 42 个当前空格恢复；候选 = 行/列/区排除 ∩ 本链已推出的范围（单候选 = 强制但当前未填）。HTML 可切换显示全部空格的完整基础候选；19 个原未记候选的空格保持空白。',
  ],
  notes: [
    '强制但当前未填：r1c1=5,r1c2=6,r3c1=7,r3c2=4,r2c6=5；r7c4=9,r7c5=2,r7c6=6,r8c4=1,r8c5=4,r9c4=7,r9c5=5,r9c6=3。',
    '候选更新：r2c7–c9 旧 [4,5,7] → [4,6,7]；r2c6 → [5]；r4c2 旧 [2,7] → [7]；r3c6 旧笔记 [1,4] 缺实际可行数字 → 基础/更新为 [1,2,4,6,9]；r1c6 → [1,2,4,9]。',
    '此前将候选清到 17 格与当前求解思路不一致；本页恢复原候选格范围（42 格）并给出逻辑收窄后的集合。',
  ],
}
const data = {
  meta,
  steps: built.map((s) => ({
    index: s.index,
    key: s.key,
    phase: s.phase,
    title: s.title,
    summary: s.summary,
    reasoning: s.reasoning,
    cluesUsed: s.cluesUsed || [],
    highlights: s.highlights || [],
    fills: s.fills || {},
    extraDerived: s.extraDerived || [],
    addColors: s.addColors || {},
    addBorders: s.addBorders || [],
    candidateFacts: s.candidateFacts || {},
    values: s.values,
    colors: s.colors,
    borders: s.borders,
    candidates: s.candidates,
    candidatesAll: s.candidatesAll,
    valuesCount: s.valuesCount,
    borderCount: s.borderCount,
    candidateCells: s.candidateCells,
    candidateDigits: s.candidateDigits,
  })),
  final: {
    valuesCount: final.valuesCount,
    borderCount: final.borderCount,
    candidateCells: final.candidateCells,
    candidateDigits: final.candidateDigits,
    colorCells: Object.values(final.colors).reduce((n, v) => n + v.length, 0),
    candidates: final.candidates,
  },
}

fs.writeFileSync(path.join(HERE, 'logic.json'), JSON.stringify(data, null, 2) + '\n')
const template = fs.readFileSync(path.join(HERE, 'template.html'), 'utf8')
const jsonForHtml = JSON.stringify(data).replace(/</g, '\\u003c').replace(/-->/g, '--\\u003e')
if (!template.includes('__LOGIC_DATA__')) throw new Error('template placeholder missing')
fs.writeFileSync(path.join(HERE, 'index.html'), template.replace('__LOGIC_DATA__', jsonForHtml))

console.log('[logic-chain] built', built.length, 'steps; final', final.valuesCount, 'values,', final.borderCount, 'borders,', final.candidateCells, 'candidate cells /', final.candidateDigits, 'digits; active cells', ACTIVE_CELLS.length)
console.log('[logic-chain] wrote', path.join(HERE, 'logic.json'), 'and index.html')
