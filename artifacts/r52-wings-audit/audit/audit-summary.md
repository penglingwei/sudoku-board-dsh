# R52 翼家族全量审计结果（2027-01-02）

审计对象：翼组 4 类（`y-wing` / `xyz-wing` / `wxyz-wing` / `w-wing`），逻辑实现 = 本批 `dsh/plugins/sudoku-board/lib/techniques.mjs` + `logic-tools.mjs`。
盘面集：`detect-audit.mjs` 的 `states()` = 92 个经典 9×9 状态（fixture 状态：原始候选 + 同值全候选；60 道内置题：givens + 全标候选）。

脚本与日志：
- `detect-audit.mjs`：加载 fixture / 生成全候选状态。
- `brute-wxyz.mjs`：暴力枚举全部 WXYZ 4 格模式（独立于检测器）→ `brute-wxyz.log`。
- `audit-single.mjs`：每个 active/inert 实例测 6 类选区 → `audit-single.log`。
- `audit-multi2.mjs`：同种两条 / 混合两条实例并集选区 → `audit-multi.log`。
- `audit-inert-yxyz.mjs`：惰性 Y/XYZ 单只 3 格 / 两只惰性并集 / 边界 → `audit-inert-yxyz.log`。
- `audit-fish.mjs`：顺带核对鱼组（X翼/剑鱼/水母/带鳍）→ `audit-fish.log`。

## 检测器 vs 暴力枚举

| 项 | 结果 |
|---|---|
| WXYZ 全部实例（active+inert） | **brute total 3014, missing 0, extra 0**（检测器完整正确） |
| W 翼（R50 暴力枚举对照） | 23/23（active+inert；本轮单条/多选/惰性复核保持） |
| Y / XYZ 公式 | 枢轴/两翼/公共候选/可见性逐条核对正确（无漏/无多） |

## 单实例选区（`audit-single.log`）

| 选区类型 | 修复后 | 说明 |
|---|---|---|
| 全选模式格 `allCells` | **391 ok / 0 fail** | active 报删数；inert 报 inert |
| 选模式内全部候选 `allCands` | **391 ok / 0 fail** | 选候选与选格一致 |
| 每格首候选 `oneCand` | **391 ok / 0 fail** | 每格 1 个候选也定位到格模式 |
| 模式 + 待删格 `patPlusElim` | **391 ok / 0 fail** | 旧版 16 例被 WXYZ 抢/丢 XYZ 删数 → 0 |
| 任意 2 格 `twoCells` | 479 ok / 1738 fail（预期） | 其中 1618 = WXYZ 需 4 格（2 格不构成，miss 正确）；其余为 2 格恰构成更短翼（Y/XYZ/W）或惰性 W 对，属歧义选区；W 两双值格对仍命中 W |
| 惰性 W/WXYZ 4 格 `inertAllCells` | 1781 ok / 188 fail（预期） | 188 例选区同时含 active 更短翼/另一 active WXYZ → active 优先命中（有效删数优先），非漏报 |

## 多选/混合选区（`audit-multi.log`）

| 组合 | 修复后 |
|---|---|
| 同种：Y / XYZ / WXYZ / W 两条并选 | 7 / 4 / **632** / 22 → 全部 ok，0 miss，0 partial |
| 混合：Y+XYZ | 2 ok |
| 混合：Y+WXYZ | 43 ok |
| 混合：Y+W | 1 ok |
| 混合：XYZ+WXYZ | 108 ok |
| 混合：XYZ+W | 1 ok |
| 混合：WXYZ+W | 21 ok |
| 合计 | 同种 **665/665**、混合 **176/176**，两条实例的删数并集全部包含（0 miss / 0 partial） |

## 惰性 Y/XYZ（`audit-inert-yxyz.log`）

- 单只惰性 Y / XYZ 3 格全选 → **135/135** 报 inert（0 fail）；2 格 / 3 格+无关格 → miss。
- 惰性两只并集 350 组：**318** 报 inert；另 32 组选区同时整只触发 active W 对 → 按 active 优先命中 W（有效删数），符合预期。
- 边界：R28 Sky 4 格 miss；R32 r9c9+r3c2+r5c3 miss；R28 r4c8 miss。

## 鱼组顺带核对（`audit-fish.log`，未改逻辑）

- 单条全选 `cells` **441/441**；模式+待删格 `plusE` **441/441**。
- 同种两条并选 404 组：**384** 全并集、20 组 partial（更大鱼/带鳍鱼覆盖，只报覆盖最多者）。
- 跨鱼种混合 1115 组：**235** 全并集、880 组 partial（同上；无 miss）。
- 结论：鱼组单条与单技巧选区无回归；跨鱼种/多条多选仍是「取覆盖最多的一种」，未做并集（本轮只改翼组）。
