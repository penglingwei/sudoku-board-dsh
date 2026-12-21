# sudoku.coach 求解器 / 提示系统拆解 & Nishio 强制网复现

> 范围：classic 9×9（Mefr），官方 bundle `jCfXtZs-*` / `jCfXtZb-*` / `jCfXtZf-*`（与 live `https://sudoku.coach/zh-cn/s/Mefr` 同 hash，2026-12-21 核对）。
> 产物：本文 + [`scripts/solvers/coach/`](../../scripts/solvers/coach/)（`next-hint.mjs`、`lib/coach-engine.mjs`、`lib/nishio.mjs`、`selftest.mjs`、`README.md`）。
> 不写完整解；只给下一步候选、链/网、删数/落子。

---

## 0. 关键结论（TL;DR）

1. **官方 next hint（用户盘面 `71064506`，user 候选）= `Nishio Forcing Chain/Net`（`jX10o`；提示标题 `jXao="Nishio Forcing Chain/Net"` → 中文「西尾强制链/强制网」； técnica 注册名 `jX1f="Nishio Forcing Chain"` → 「西尾强制链」），tier 6。**
   - **起点候选：`r4c3:7`（假设为真，红）**；**矛盾：第 4 行（row 4）没有位置放 5**（`jX9p=2`，digit `5`，链长 `jX46=6`，涉及 6 格）。
   - **删数：仅 `r4c3:7`**；无落子。
   - 三条矛盾链（官方 `jX1vd.jX36g[596]` 原样解码）：
     - `r4c3:7` ⇒ `r4c3:9` 假 →（宫 4 的 9 仅 r4c2/r4c3）`r4c2:9` 真 → `r4c2:5` 假
     - `r4c3:7` ⇒ `r4c3:5` 假
     - `r4c3:7` ⇒ `r4c3:9` 假 → `r4c2:9` 真 →（列 2 的 9 同数弱链）`r2c2:9` 假 →（行 2 的 9 仅 r2c2/r2c5）`r2c5:9` 真 → `r2c5:5` 假 →（行 2 的 5 仅 r2c4/r2c5）`r2c4:5` 真 →（列 4 的 5 仅 r2c4/r4c4）`r4c4:5` 假
     - 于是 row 4 的 5 候选 `r4c2:5 / r4c3:5 / r4c4:5` 全假 ⇒ row 4 无 5 可放 ⇒ 假设失败 ⇒ 排除 `r4c3:7`。
   - 官方 zh 解释（`jX67="SOLVER_ALGO_NISHIO_REGION"`）：`7可以被排除，理由如下。假设为真，区域将无法包含5。`（其中「7」是红底 span，「区域」位置是空的橙底 span；区域/格由棋盘高亮承载，详见 §6.4）。
2. **官方 next hint（`71064506`，full 全量合法候选）= `Hidden Pair`（`jX1be`，tier 1）**：宫 5（`jXaq` = r4c4..r6c6）里数字 `{2,5}` 只出现在 `r4c4`、`r6c5` 两格（`jXa4=["30","49"]`）⇒ **删 `r4c4:7`、`r6c5:1`**。用户盘面早已删掉这两个候选，所以 Hidden Pair 在 user 候选上 0 删数、不触发；官方 hint 才继续走到 `jX10o` Nishio。
3. **为什么 user 模式是 Nishio 而 full 模式是 Hidden Pair——官方 hint 是「两遍」算法**（Zf `jX2em.jX4a5`）：
   - Pass 1 永远在**清空候选标记**的盘面上跑（`jX288` → 引擎把空格按「任意数字」重算成**全量合法候选**）。只有 Pass 1 返回 **basic 类**（`jX10.jX8ag`：`jXv2` 删数、`jX178` 最后数、`jXv3/jX10j/jX51u` 排除法、`jX179` 唯一余数）才直接采用。
   - 否则回退 Pass 2：在所选候选模式（user=用户候选；full=全量）盘面上跑，取**第一个有 finding 的启用技巧**。
   - 因此 `71064506` user：Pass 1 = Hidden Pair（非 basic）→ 回退 user 盘面 → 最早触发的是 `jX10o`（order 63）；`71064506` full：Pass 1 = Hidden Pair → 回退 full 盘面 → 仍是 Hidden Pair（order 16）。
4. **快照演化 ↔ 官方提示逐条对得上**（用户一直在照官方 hint 删候选）：
   | 快照（savedAt） | 官方 next hint | 官方删数 | 下一快照正好少了 |
   |---|---|---|---|
   | `6a03d54b`（12:53） | Finned Swordfish（`jX28h`，tier 4） | `r1c2:3, r1c3:3, r2c2:3` | `4c8871bc` |
   | `4c8871bc`（13:14） | AIC（`jXrk`，tier 5） | `r4c3:2` | `b2f333da` |
   | `b2f333da`（13:49） | AIC（`jXrk`） | `r7c2:2` | `95afc6ec` |
   | `95afc6ec`（14:58） | AIC（`jXrk`） | `r9c2:2` | `71064506` |
   | **`71064506`（15:31）** | **Nishio Forcing Chain/Net（`jX10o`）** | **`r4c3:7`** | （下一步，用户尚未删） |
   | `71064506` full | Hidden Pair（`jX1be`） | `r4c4:7, r6c5:1` | 用户盘面已删 |
5. **Nishio 判定是「精确 2 候选强链」的异步 BFS**（不是任意「最后余一」闭包）：真候选 → 所有同格/同数 peer 假；假候选 → 仅当该格/该数在单元内**恰好剩 2 个候选**时，另一候选真；假候选处理时检查其 row/col/box/cell 四个单元：若该单元相关候选**全部已假** → 记录矛盾条目 `[start, kind, 单元 bitset, 链长]`；链长 = 所有矛盾候选的假链涉及的**不同格数**。条目按链长稳定升序，取第一条。
6. **为什么选 `r4c3:7` 而不是 `r4c3:8` 或别的**：user 盘面 `jX1wq` 共 10 条：`r4c3:7 row len6` 与 `r4c3:8 row len6` 并列最短；起点扫描按**格优先（cell 0..80，再 digit 1..9）**，`r4c3:7` 先于 `r4c3:8` 被发现，稳定排序后排第一。`r4c3:8` 还有 box len7、col len12；`r1c3:2 cell len8`；`r4c3:7/8` 的 cell 型（`r4c1` 空）len9；`r1c2:6 box len10`；`r4c3:7 col len10`；`r1c3:2 row len11`。更早的 `r4c1:2`（lead 的广义 assume-true 搜索里 11 步的「r5c4 无候选」型）**不在 `jX10o` 的 `jX1wq` 里**：官方规则只走恰 2 候选强链，从 `r4c1:2` 传播不产生单元/格矛盾（clean-room 复现同样为 0 条、且不触发 stop）。
7. **`jX10o` 同时是 chain/net 统一入口**：`jX10o` 注册名 `Nishio Forcing Chain`，finding 的显示标签 `jXx.jXao="Nishio Forcing Chain/Net"`；`jX7t4`（`nishioNet`，西尾强制网）默认**禁用**（`jX3rt=false`）、`r9YWing` 也默认禁用；其余 66 项默认启用。提示标题取 `jXx.jXao || jX56[key].jX1f`，所以用户看到的标题是「西尾强制链/强制网」。
8. **可复现**：`node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user|full --json` 直接跑官方压缩 bundle（Node `vm`，无浏览器/网络/依赖）；`--verify` 用净室实现交叉校验（`agree:true`，10/10 条目与链一致）；`selftest.mjs` 42/42 通过。

---

## 1. 证据基线：bundle、偏移、符号

本地镜像/线上页面同一组 bundle（`js/` 下文件，单行压缩；下表 offset 为原始文件字符偏移）：

| 文件 | 大小 | 关键符号（offset） |
|---|---|---|
| `jCfXtZs-1776367508519.js` | 962,206 B | `key:"jX288"` 388123（清空候选层）；`key:"jX13u"` 371875（`jX2o` 层）/ 637042（`jX91` 填充候选层）；`key:"jXxp"` 955621（solver 封装）；`TRGetFallback` 872875 / `TR` 873408（翻译/占位替换）；`key:"jX1nw"` 951422（全盘求解分析入口） |
| `jCfXtZb-1776367508519.js` | 296,704 B | `key:"jX3rs"` 22054（技巧注册表构造）；`jX72("jX10o"` 29414、`jX72("jX7t4"` 29511、`jX72("jXxs"` 29611、`jX72("jX1wf"` 29753; `_defineProperty(jX10,"jXhg"` 35270、`"jX56"` 35320（注册顺序数组/映射）；`key:"jX8ag"` 34713（basic 判定）；`function jX10(` 10792（step/hint 生成器）；`key:"jXxp"` 16596（next-step 主循环）；`key:"jX2h"` 30375（解释里的彩色 span）；`var jX7y=` 50421（强制链/网执行器）；`key:"jX52p"` 60028（BFS 传播）；`key:"jX52e"` 71105（Nishio 结果整理）；`key:"jX368"` 59960；`key:"jX52f"` 76142（cell/region forcing 分支）；`jX1wq.push([jXpi` 66926（矛盾条目入队）；`this.jX1wq.sort` 70093（按链长升序）；`key:"jX1ob"` 95434（链着色）；`key:"jX1wg"` 30039（finding 名称 = `jXao || jX1f`） |
| `jCfXtZf-1776367508519.js` | 1,287,419 B | `var jX2em=` 635490（提示 UI 控制器）；`key:"jX4a5"` 635933（`InitHints` 两遍 hint）；`jX29=jX3.jXs.jX4.jX29` 636376；`jX2ep=jX5.jX1c()` 636894；`jX2ep.jX5nu()` 636911；`jX3fe=jX2ep.jX1c()` 636925；`jX3fe.jX288()` 636944；`jX3.jX62.jXxp(jX3fe` 636981；`!(jX1w.jX156\|\|!jX10.jX8ag(jX1w.jX5nv))` 637076、`jX10.jX8ag(jX1w.jX5nv)` 637089；`jX3.jX62.jXxp(jX2ep` 637159；`jX10.jX1wg(jX1w.jXe1)` 638386（Show all Steps 列表）；`key:"jX4ae"` 642103（`ShowNextHint`）；`"Show all Steps to next Single"` 643338；`HINT_SYSTEM_FAQ` 643538；`jX3.jX62=new jXrt(false)` 1273215；`"Consider Candidates:"` 556598（调试面板，可切 jX1nu/jX1w9） |
| `jCfXtZbs-1776367508519.js` | 410 B | worker 启动：`importScripts(Zs); importScripts(Zb); jX3={jX62:new jXrt(true)}; jX3we()` |

> 说明：以上 offset 均由 Python 在原始单行 bundle 上实测；Zb 行号对应 prettier 格式化后的 `/tmp` 副本（仅用于阅读，不在仓库）。
> 线上核对：`curl https://sudoku.coach/zh-cn/s/Mefr` 的页面引用 `js/jCfXtZb-1776367508519.js`、`jCfXtZbs-...`、`jCfXtZf-...`、`jCfXtZs-...`，与本地镜像文件名一致；页面 `mainInitData.specificSudoku` 内含 `sudoku`（= 23 个 given 的 81 字符串）与 `solution`。

---

## 2. 运行方式

```bash
# 1) 官方 next hint（用户候选 / 全量候选）
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --json
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode full --json

# 2) 任意 snapshot 文件（{variant, givens, values, candidates}；full 模式忽略 candidates）
node scripts/solvers/coach/next-hint.mjs --state /tmp/state.json --mode user --json

# 3) 文本摘要 / 交叉校验 / 只跑 clean-room / 技巧表
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --text
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --verify --json
node scripts/solvers/coach/next-hint.mjs --ref 71064506 --mode user --clean --json
node scripts/solvers/coach/next-hint.mjs --list-techniques --text

# 4) 自测
node scripts/solvers/coach/selftest.mjs
```

`--ref` 接受 8 位 stateId、`@Mefr#71064506:record` / `@Mefr#71064506:analyze[r2c1,r2c8]` tag、或 `latest`。
`--state` 直接读快照 JSON；`--mode user` 用 `candidates`（没有候选标记的格按官方 FAQ/`jX13u` 语义视为「任意数字」，并在 `jXv2` 清理与落子冲突的候选）；`--mode full` 完全忽略 `candidates`，由 `givens + values` 重算合法候选。

实际输出（`71064506 --mode user --text`）：

```
engine: sudoku.coach   mode: user
technique: Nishio Forcing Chain/Net (西尾强制链/强制网)  key=jX10o  tier=6
hint flow: chosenPass=userCandidates  pass1=jX1be (basic=false)  pass2=jX10o
eliminations: r4c3:7
placements:   (none)
start: r4c3:7
net: unit-no-place — row 4 digit=5 chainLength=6 targets=r4c2:5,r4c3:5,r4c4:5
假设 r4c3:7 为真（红），沿强/弱链推导：
  • r4c3:7 为真 → r4c3:9 为假 → r4c2:9 为真 → r4c2:5 为假
  • r4c3:7 为真 → r4c3:5 为假
  • r4c3:7 为真 → r4c3:9 为假 → r4c2:9 为真 → r2c2:9 为假 → r2c5:9 为真 → r2c5:5 为假 → r2c4:5 为真 → r4c4:5 为假
于是 row 4 中数字 5 的全部候选（r4c2:5、r4c3:5、r4c4:5）都为假，row 4 没有位置可以放 5，矛盾。因此假设不成立，排除 r4c3:7。
explanation (official zh): 7可以被排除，理由如下。假设为真，区域将无法包含5。
explanation (en): 7 cannot be true, because if it were the region wouldn't have a place for a 5.
```

---

## 3. 官方架构与 hint 调用链

### 3.1 资源分工

- **Zs**（`jCfXtZs`）：基础库。`jX2o` 盘面状态（`jXf[]` 每格：`jX8k` 用户填数、`jXjk` 给定/固定数、`jX4z[d]` 格候选、`jX9i[d]` 候选色、`jXss[d]` 格色……）、`jXmd` 单元、`jX91` 历史/撤销、约束求解器 `jXv1`、盘面序列化 `SCv7_...`、翻译 `TR`、`jXrt`（worker 调度/直调封装）、`jX32o`（按页面模式 `jX1j` 的 solver 开关：`jX1nu`/`jX1w9`/`jX287`）。
- **Zb**（`jCfXtZb`）：**技巧注册表 + 步/提示生成器**。`jX10` = step generator（`jXxp` 选下一个技巧；`jX8ag` basic 判定；`jX56/jXhg` 注册表；`jX1wg` 名称；`jX2h` 彩色 span；`jX28j` tier）；`jX7y` = forcing chain/net 执行器（含 Nishio）；各 `jX72(...)` 注册的 `cb` 函数是各技巧 detector。
- **Zbs**：worker 入口：`importScripts(Zs); importScripts(Zb); self.jX3={jX62:new jXrt(true)}; jX3we()`。
- **Zf**（`jCfXtZf`）：主应用（UI/路由/工作线程池）。`jX3.jX62 = new jXrt(false)`（1273215）是客户端调度器：有 worker 时把 `[method, ...args, nonce, settings]` `postMessage` 给 Zbs worker；worker 侧 `jXrt(true).onmessage` 直接以 Zs/Zb 中的同名方法执行并 `postMessage` 结果。`jX2em` 是提示控制器（`jX4a5` 初始化提示、`jX4ae` 下一条、`jXfw` 渲染弹窗）。

### 3.2 hint 路径（Zf `jX2em.jX4a5`，offset 635933）

关键片段（去混淆后的等价伪码；真实代码见 Zf 635933–637200）：

```js
// jX4a5()  —— 用户点“提示 / Show Next Hint”
jX5  = 当前盘面 (jX3.jXs.jX4.jXg.jX2t())
jX29 = jX3.jXs.jX4.jX29          // 当前题目的预存 solution（可选；worker 里 jX10 构造函数据此跳过求解）
jX2ep = jX5.jX1c();  jX2ep.jX5nu()   // 克隆 + 初始化颜色层
jX3fe = jX2ep.jX1c(); jX3fe.jX288()  // 再克隆，并清空全部候选标记(jX4z/jXid)
jX1w  = await jX3.jX62.jXxp(jX3fe, false, false, true, jX2eo, jX29)   // Pass 1（清候选→全量）
this.jX5 = jX3fe
if (!(jX1w.jX156 || !jX10.jX8ag(jX1w.jX5nv))) {          // 无错误 且 是 basic
   // 采用 Pass 1 结果；跳到展示（case 7）
} else {
   jX1w = await jX3.jX62.jXxp(jX2ep, false, false, true, jX2eo, jX29) // Pass 2（所选候选模式）
}
this.jX2g  = jX1w.jX5nv                  // 技巧 key
this.jX12g = jX1w.jXe1                   // 带 finding 元数据的“操作前”盘面（jXx 在此）
this.jX3fb = jX1w.jX3fb
this.jXlb  = TR(jX1w.jX156, ...)         // 错误文案（若有）
...
// 展示：标题 = TR("TIP_LOOK_FOR_ALGO", TR(jX10.jX1wg(this.jX12g)))  → “考虑 <技巧名>.”
//       正文 = jX3ff + 解释(jX12g.jX214()) + 了解更多链接
```

`jXxp` 的 worker 接口（Zs `key:"jXxp"` 53406 / 955621）：`(jX5, jX2m2=false, jX10l=false, jX1gp=false, jXj3=undefined, jX29=undefined)`；worker 分支里：

```js
var jXb4 = new jX10(jX5, jX2m2, jX10l, jX1gp, true, jX29);  // jX10 = Zb step generator
if (jXb4.jXgb < 1)      jX1w = { jX156:"ERROR_SUDOKU_NO_SOLUTION" }
else if (jXb4.jXgb > 1 && !jX1gp) jX1w = { jX156:"ERROR_SUDOKU_NOT_UNIQUE" }
else if (jXb4.jX289)    jX1w = { jX156:"ERROR_SUDOKU_ALREADY_ERRORS", jXe1, jX1nv }
else {
  var jX6e6 = jXb4.jXxp(false, jXj3);      // 真正的“下一技巧”扫描
  if (!jX6e6) jX1w = { jX156: jX5.jX10n() ? "ERROR_SUDOKU_ALREADY_SOLVED" : "ERROR_SUDOKU_NOT_ENOUGH_TECHNIQUES" }
  else jX1w = { jX5nv: jX6e6.jX4o, jXe1: jXb4.jXg.jX6bm(), jX15h: jXb4.jXg.jXp7(), jX3fb: 1 }
}
```

- `jX10` 构造（Zb 10792 / pretty 637）会先做：读设置、`new jX91(盘面)` 历史、`jX5.jX51c()`（保留 given + 用户值/候选层、清临时色层）、求唯一解 `jXv1.jX1nt`、**用解校验用户候选** `jX35o(solution, board)`（若某格候选不含解数 → `jX289=true` → `ERROR_SUDOKU_ALREADY_ERRORS`，`SOLVER_ERRORS_CANNOT_USE_CANDIDATES`），再 `jX3rn(board)`（已填格候选=其值）、`jXg.jX13u()`、`jXxp(true)`（仅跑 `jXv2` 删数清理）。`71064506` 的用户候选含解数（`jX1nv=[]`），不会报错。
- 本仓库的 `lib/coach-engine.mjs` 就是直接调用 **同一个 worker 接口**：`ctx.jX3.jX62.jXxp(board, false, false, true, undefined, solArg)`，其中 `ctx.jX3.jX62 = new jXrt(true)`。
- 设置：真实 app 在 play 页面（`jX3.jX1j="jXau"`）下 `jX32o` 默认 `{jX1nu:false, jX1w9:true, jX287:false}`（Zs 52556 附近；`jX1nu=true` 仅 construct 模式 `"jX85"`）；调试面板 "Consider Candidates: On/Off"（Zf 556598 起）可同时切 `jX1nu`/`jX1w9`（Zf 33530-33536）。我们按默认 play 设置构造 `jXt6`。
- 注意：**hint 调用不带 `jXw={jXls:...}`**，因此 hint 使用 `jX10` 的默认选择（`new jX1gq()`，即 `jX3rt`）；`localStorage.solverSelection`（`jX1yr`）只影响“求解器/分析”调用 `jX1nw(..., {jXls: jX3.jX1yr})`（Zf 2662 附近），不影响提示按钮。

### 3.3 结果对象（`jX1w` / 盘面 `jXx`）

`jX1w.jXe1` 是带 finding 元数据的“操作前”盘面（`jXx` 字段），`jX1w.jX15h` 是应用该步后的盘面（worker 侧会 `jX52(true)` 序列化，客户端再 `jX2o.jXc8` 反序列化）。`jXx` 字段：

| 字段 | 含义 |
|---|---|
| `jX2g` | 技巧 key（如 `jX10o` / `jX1be` / `jXrk`） |
| `jXao` | 自定义显示名（forcing 类有值，如 `"Nishio Forcing Chain/Net"`；普通技巧空串） |
| `jX67` | 解释模板 key（如 `SOLVER_ALGO_NISHIO_REGION`、`SOLVER_ALGO_HIDDEN_GROUP`） |
| `jX86` | 模板参数（`jX2h` 生成的彩色 span、数字等） |
| `jXaf` | 高亮/涉及的数字（cell 型 nishio 时 = 失败单元内的数字集合） |
| `jXaq` | 高亮格（“Look in these regions”；nishio 为起点格所在 **box** 的 9 格） |
| `jXa4` | 关键格/候选：普通技巧是 cell 索引字符串/数字（如 Hidden Pair `["30","49"]`、AIC `[29]`）；forcing 类是 **start 候选 id**（`cell + digit*81`，如 `596` = `r4c3:7`） |
| `jX31` / `jX4s` | 评分/权重（`jX31` 难度分，`jX4s` 技巧分组权重；Nishio `300`） |

`jX214()`（Zs 19977/pretty）：`TR(jX67, ...jX86)`，再把 `jX2c.jX5u` 里带 `jX1h` token 的引用替换为 `jXhs()` 的 HTML。对 `jX10o`/`jX1be`，`jX2c.jX5u` 为空（`links count: 0`），解释文本就是模板 + 彩色 span。

---

## 4. 技巧注册表与执行顺序

### 4.1 注册表结构

- 构造：`jX10.jX3rs(true/false)`（Zb 22054 / pretty 1340；返回数组/对象）→ 静态字段 `_defineProperty(jX10,"jX72"..., "jX72", "jX56")`（Zb 35270/35320）：
  - `jX10.jXhg` = 有序 key 数组（**执行/扫描顺序** = 注册顺序）；
  - `jX10.jX56[key]` = `{jXk:key, jX2m8:内部名, jX6m1:jX13w, jXmi:jX1gu, jXnu:分类, jX1o0:教程id, jX1f:英文名, cb:detector, jX1gv:tags, jX51n:注册序号, jX3rt:默认启用}`。
- 默认启用：`jX1gq.jX3vw()` 用每个条目的 `jX3rt`（`jX72` 的最后一个参数）初始化 `jXd0`；`jX2ao()` 可被 `localStorage.solverSelection` 覆盖（仅分析求解器用；提示不用）。
- **默认禁用仅 2 项**：`r9YWing`（9-Y-Wing）与 `jX7t4`（`nishioNet`，西尾强制网）。`jX10k`（Trial and Error）默认启用但 `jXxp` 在 `jX4o==="jX10k"` 时返回 `null`、构造函数里 `if (jX4o==="jX10k" && this.jX17a) jXxr = jX51o(...)` 特殊处理，且 `jX51g`（全盘 solve）里才用。
- **tier** = `jXmi`（0..7；`jX10.jX28j` 取值，7=试数法）；`jX6m1` = 子档/章节（1..10，对应 CSS 色 `--jXcs-N`）；`jX51n` = 注册序号（= order+1）。
- `jX10.jX8ag`（Zb 34713）：basic 集合 = `jXv2`(eliminateCandidates), `jX178`(lastDigit), `jXv3`(hiddenSingleBox), `jX10j`(hiddenSingleLine), `jX51u`(hiddenSingleVariantRegion), `jX179`(nakedSingle)。
- `jX10.jX35t`（`tags` 含 `jX1o1`）：唯一性相关（UR/BUG），若局面有唯一性约束或解数>1（`jXgb>1`）则跳过；`jX3ru`（`jXv6`）= 变体/杀手类。

### 4.2 选择逻辑（`jX10.jXxp`，Zb 16596 / pretty 993）

```js
for (var jX1wa in jX10.jXhg) {          // 注册顺序遍历
  t = jX10.jX56[jX4o];
  if (!this.jXls.jXd0[jX4o]) continue;   // 未启用则跳过
  if (jXj3 !== undefined && !jXj3.includes(jX4o)) continue; // 可选过滤（selftest 用）
  if (!jX51m && jX4o === "jXv2") continue; // jX51m=true 时只跑 jXv2
  if (t.jX35t() && (hasUniqueness || this.jXgb > 1)) continue;
  // jX3z: 分析模式可提前中止（不是 hint 默认路径）
  xr = t.cb(this.jX8, jXo, jX2m6);       // 跑 detector，得到 findings[]
  if (xr.length === 0) continue;
  f = xr[0];
  if (f.jX3t.jXkw(jXo.jX5) && jX4o !== "jX10k") continue; // 空步/无变化跳过
  if (f.jX3t 与 solution 不一致) { ... 自检失败, return null; } // 仅 jXgb===1 时校验
  // 应用 f 到历史（this.jXg.jX8s），打上 jXx 元数据（jX2g/jX13q/jX31/jX4s）
  return { jX4o: t, jX3rq: +jX1wa, jX31: f.jX31 || 999, jX4s: f.jX4s };
}
return null;
```

要点：
- **选第一个 `xr.length > 0` 的启用技巧**（`xr[0]` 即该技巧返回的第一个 finding；每个 detector 内部有自己的排序）。
- 返回的 `jXe1` = `jXg.jX6bm()`（倒数第二个历史盘面，带 `jXx`）；`jX15h` = `jXg.jXp7()`（最后盘面，即应用后）。
- `jXxp(true)` 是构造末尾的“只跑 `jXv2`”清理（删与已填数冲突的候选）。

### 4.3 完整技巧表（`jX10.jXhg` 顺序；`--list-techniques --text` 原样）

`order` 为 `jXhg` 下标（0 起），`tier`=`jXmi`，`sub`=`jX6m1`，`on`=`jX3rt`。

| # | key | internal | 英文名 | 中文名 | tier | sub | on |
|---|---|---|---|---|---|---|---|
| 0 | `jXv2` | eliminateCandidates | Eliminate Candidates | 删数 | 0 | 1 | Y |
| 1 | `jX178` | lastDigit | Last Digit | 最后数 | 0 | 1 | Y |
| 2 | `jX7st` | killerCombinationsSingles | Killer Combination Singles | 杀手数独组合余数 | 0 | 1 | Y |
| 3 | `jXv3` | hiddenSingleBox | Hidden Single (Box) | 排除法（宫） | 0 | 1 | Y |
| 4 | `jX10j` | hiddenSingleLine | Hidden Single (Line) | 排除法（行列） | 0 | 2 | Y |
| 5 | `jX51u` | hiddenSingleVariantRegion | Hidden Single (Variant Region) | 排除法（变种区域） | 0 | 2 | Y |
| 6 | `jX8a0` | nonconsecutiveSimple | Nonconsecutive | 非连续约束 | 0 | 2 | Y |
| 7 | `jX7su` | killerCombinationsSimple | Killer Combinations | 杀手数独组合 | 0 | 3 | Y |
| 8 | `jX179` | nakedSingle | Naked Single | 唯一余数 | 0 | 3 | Y |
| 9 | `jX3rr` | genericAdditionalRulesElimination | Variant Constraint | 变种数独约束 | 0 | 3 | Y |
| 10 | `jX7sv` | inniesOutiesSimple | Innies / Outies | 凹凸排除 | 0 | 3 | Y |
| 11 | `jX8a1` | nonconsecutiveLockedCandidatesTwoCells | Nonconsecutive Locked Candidates (2) | 非连续锁定候选数 (2) | 0 | 3 | Y |
| 12 | `jX8a2` | nonconsecutiveLockedCandidatesThreeCells | Nonconsecutive Locked Candidates (3) | 非连续锁定候选数 (3) | 0 | 3 | Y |
| 13 | `jX8a3` | nonconsecutiveTwoCellCandidates | Nonconsecutive Bi-Value | 非连续双值 | 0 | 3 | Y |
| 14 | `jX8a4` | nonconsecutiveThreeCellCandidates | Nonconsecutive Tri-Value | 非连续三值 | 0 | 3 | Y |
| 15 | `jX7sw` | inniesOutiesSimpleAllCombinations | Innies / Outies (Mixed Region Types) | 凹凸排除（混合区域类型） | 0 | 3 | Y |
| 16 | `jX1be` | hiddenPair | Hidden Pair | 隐性数对 | 1 | 4 | Y |
| 17 | `jX13s` | nakedPair | Naked Pair | 显性数对 | 1 | 4 | Y |
| 18 | `jX28d` | lockedCandidate | Locked Candidate | 区块排除法 | 1 | 4 | Y |
| 19 | `jX7sx` | killerCombinationsAdvanced | Killer Combinations (Advanced) | 杀手数独组合（进阶） | 1 | 4 | Y |
| 20 | `jX7sy` | inniesOutiesCageSplit | Cage Split | 分割杀手框 | 1 | 5 | Y |
| 21 | `jX1bf` | hiddenTriple | Hidden Triple | 隐性三数组 | 1 | 5 | Y |
| 22 | `jX1bg` | nakedTriple | Naked Triple | 显性三数组 | 1 | 5 | Y |
| 23 | `jX7sz` | inniesOutiesAdvanced | Innies / Outies (Advanced) | 凹凸排除（进阶） | 1 | 5 | Y |
| 24 | `jX7t0` | killerCombinationLockedCandidate | Killer Combination Locked Candidate | 杀手框区块 | 1 | 5 | Y |
| 25 | `jX8a5` | genericAdditionalRulesEliminationFallback | Variant Constraint | 变种数独约束 | 1 | 5 | Y |
| 26 | `jX28e` | algoXWing | X-Wing | X翼（二阶鱼） | 2 | 6 | Y |
| 27 | `jX7t1` | variantForcingChain3Cells | Short Forcing Chain (1-3 Cells) | 强制链（1-3格） | 2 | 6 | Y |
| 28 | `jX2ma` | swordfish | Swordfish | 剑鱼（三阶鱼） | 2 | 6 | Y |
| 29 | `jX2mb` | skyscraper | Skyscraper | 摩天楼结构 | 2 | 6 | Y |
| 30 | `jX28f` | twoStringKite | Two-String-Kite | 双线风筝结构 | 2 | 6 | Y |
| 31 | `jX2mc` | crane | Crane | 起重机结构 | 2 | 6 | Y |
| 32 | `jX7t2` | variantForcingChain4Cells | Short Forcing Chain (4 Cells) | 强制链（4格） | 2 | 6 | Y |
| 33 | `jX2md` | algoYWwing | Y-Wing | Y翼 | 3 | 7 | Y |
| 34 | `jX28g` | algoXWingFinned | Finned/Sashimi X-Wing | 带鳍/退化X翼（二阶鱼） | 3 | 7 | Y |
| 35 | `jX2me` | xyzWing | XYZ-Wing | XYZ翼（弱化Y翼） | 3 | 7 | Y |
| 36 | `jX1bh` | hiddenQuadruple | Hidden Quadruple | 隐性四数组 | 3 | 7 | Y |
| 37 | `jX1bi` | nakedQuadruple | Naked Quadruple | 显性四数组 | 3 | 7 | Y |
| 38 | `jX2mf` | emptyRectangle | Empty Rectangle | 空矩形 | 3 | 7 | Y |
| 39 | `jX2mg` | algoWWing | W-Wing | W翼 | 3 | 7 | Y |
| 40 | `jX2mh` | uniqueRectangleType1 | Unique Rectangle Type 1 | 第一类唯一矩形 | 3 | 7 | Y |
| 41 | `jX2mi` | uniqueRectangleType2 | Unique Rectangle Type 2 | 第二类唯一矩形 | 3 | 7 | Y |
| 42 | `jX2mj` | uniqueRectangleType3 | Unique Rectangle Type 3 | 第三类唯一矩形 | 3 | 7 | Y |
| 43 | `jX2mk` | uniqueRectangleType4 | Unique Rectangle Type 4 | 第四类唯一矩形 | 3 | 7 | Y |
| 44 | `jX2ml` | uniqueRectangleType5 | Unique Rectangle Type 5 | 第五类唯一矩形 | 3 | 7 | Y |
| 45 | `jX28h` | swordfishFinned | Finned/Sashimi Swordfish | 带鳍/退化剑鱼（三阶鱼） | 4 | 8 | Y |
| 46 | `jX2mm` | jellyfish | Jellyfish | 水母（四阶鱼） | 4 | 8 | Y |
| 47 | `jX1nz` | bug | BUG (Binary Universal Grave) | BUG（全双值坟墓） | 4 | 8 | Y |
| 48 | `jXml` | simpleColoring | Simple Coloring | 基础染色 | 4 | 8 | Y |
| 49 | `jXte` | algoXChain | X-Chain | X链（同数链） | 4 | 8 | Y |
| 50 | `jX28i` | groupedXChain | Grouped X-Chain | 超X链 | 4 | 8 | Y |
| 51 | `r4YWing` | algo4YWing | 4-Y-Wing (WXYZ-Wing) | 4Y翼（WXYZ翼） | 4 | 8 | Y |
| 52 | `jX1we` | jellyfishFinned | Finned/Sashimi Jellyfish | 带鳍/退化水母（四阶鱼） | 4 | 8 | Y |
| 53 | `jX7t3` | variantForcingChain5Cells | Short Forcing Chain (5 Cells) | 强制链（5格） | 4 | 8 | Y |
| 54 | `r5YWing` | algo5YWing | 5-Y-Wing | 5Y翼 | 5 | 9 | Y |
| 55 | `jXrj` | algo3dMedusa | 3D Medusa | 3D美杜莎（进阶染色） | 5 | 9 | Y |
| 56 | `jXv7` | algoXYChain | XY-Chain | XY链（进阶Y翼） | 5 | 9 | Y |
| 57 | `r6YWing` | algo6YWing | 6-Y-Wing | 6Y翼 | 5 | 9 | Y |
| 58 | `jXrk` | aic | Alternating Inference Chain (AIC) | 标准链 (AIC) | 5 | 9 | Y |
| 59 | `jX6nj` | groupedAIC | Grouped Alternating Inference Chain (AIC) | 超标准链（AIC） | 5 | 9 | Y |
| 60 | `r7YWing` | algo7YWing | 7-Y-Wing | 7Y翼 | 5 | 9 | Y |
| 61 | `r8YWing` | algo8YWing | 8-Y-Wing | 8Y翼 | 5 | 9 | Y |
| 62 | `r9YWing` | algo9YWing | 9-Y-Wing | 9Y翼 | 5 | 9 | **N** |
| 63 | `jX10o` | nishio | Nishio Forcing Chain | 西尾强制链 | 6 | 10 | Y |
| 64 | `jX7t4` | nishioNet | Nishio Forcing Net | 西尾强制网 | 6 | 10 | **N** |
| 65 | `jXxs` | cellAndRegionForcingChain | Cell/Region Forcing Chain | 单元格/区域强制链 | 6 | 10 | Y |
| 66 | `jX1wf` | cellAndRegionForcingNet | Cell/Region Forcing Net | 单元格/区域强制网 | 6 | 10 | Y |
| 67 | `jX10k` | trialAndError | Trial and Error | 试数法 | 7 | — | Y |

> 注：表中英文名是 `jX56[key].jX1f`（注册名），中文名是 `TR(jX1f)`；提示标题用 `jXx.jXao || jX1f`（如 `jX10o` 的 `jXao="Nishio Forcing Chain/Net"` → 中文「西尾强制链/强制网」；`jX28h` 的 `jXao="Finned Swordfish"`，而注册名是 `Finned/Sashimi Swordfish`）。`jX51n` = order+1（如 `jX1be` 注册序号 17，`jX10o` 为 64）。

### 4.4 技巧 key 速查（本报告出现过的）

| key | 注册名 / 中文 | tier | 说明 |
|---|---|---|---|
| `jXv2` | Eliminate Candidates / 删数 | 0 | 删除与已填数冲突的候选（自动清理）；`jXxp(true)` 专用 |
| `jXv3` / `jX10j` / `jX51u` | Hidden Single (Box/Line/Variant) / 排除法 | 0 | 宫内/行列/变种区域唯一位置出数 |
| `jX179` | Naked Single / 唯一余数 | 0 | 格内唯一候选出数 |
| `jX1be` | Hidden Pair / 隐性数对 | 1 | 单元内两数只落两格 → 两格其余候选排除 |
| `jX28h` | Finned/Sashimi Swordfish / 带鳍/退化剑鱼（三阶鱼） | 4 | 鱼 + 鳍；6a03d54b 的 next hint |
| `jXrk` | Alternating Inference Chain (AIC) / 标准链 (AIC) | 5 | 强弱交替链；4c8871bc/b2f333da/95afc6ec 的 next hint |
| `jX10o` | Nishio Forcing Chain / 西尾强制链（标签：Nishio Forcing Chain/Net / 西尾强制链/强制网） | 6 | 本文 §6 主角 |
| `jXxs` / `jX1wf` | Cell/Region Forcing Chain/Net / 单元格/区域强制链/网 | 6 | 同族（`jX7y` 另一模式） |
| `jX7t4` | Nishio Forcing Net / 西尾强制网 | 6 | `jX10o` 的 net-only 变体；**默认禁用** |

---

## 5. next-hint 两遍算法与 FAQ 对照

### 5.1 机制（Zf `jX2em.jX4a5` + FAQ）

| 情况 | 行为 | 代码 |
|---|---|---|
| 任意提示 | 先克隆当前盘面 → `jX5nu()` → 再克隆 → **`jX288()` 清空全部候选** → 跑 Pass 1 | Zf 636894/636911/636925/636944 |
| Pass 1 返回**无错误且 basic**（`jX10.jX8ag` = `jXv2/jX178/jXv3/jX10j/jX51u/jX179`） | 直接采用 Pass 1 结果（与用户候选无关的「出数/自动删数」步） | Zf 637015–637050、`jX8ag`（Zb 34713） |
| Pass 1 返回高级技巧（非 basic）或错误 | **回退 Pass 2**：用所选候选模式盘面（user / full）再跑，取第一个 finding | Zf 637159 |
| Pass 2 仍错误 | 显示错误文案；`jX4a4=true` 时允许「Ok, let me correct that」 | Zf 63690–63730 |

- **Pass 1 为什么等于“全量合法候选”**：`jX288()`（Zs 388123 / pretty 21254）对每格 `jX1ct()` + `jX13t()` 清空 `jX4z`（格候选）与 `jXid`（宫候选）；随后 `jX10` 构造函数末尾 `jX91.jX13u()`（Zs 637042 / pretty 37001，`_fFillAllCellCandidates`）对**没有任何候选标记**的格 `jX2ue(i)` 填入 1..9，再由 `jXxp(true)` 的 `jXv2` 删去与已填数冲突的候选 → 正是「只按当前 values 推的全量合法候选」。完整解数校验仍用 solution（`jXw` 自检）。
- **Pass 2 的用户候选语义**：与 FAQ 一致——<br>
  `HINT_SYSTEM_FAQ`（`api/transClient/zh-cn.json`）：<br>
  > 「提示需要**全标**……假设使用排除法或唯一余数法即可出数那么它不会依赖候选数。但是对于**删数**的技巧，提示系统的确需要依赖您输入的候选数。」<br>
  > 「假设一个单元格里没有填单元格候选数，那么提示系统会默认您认为任何数都可以填入这个单元格。」<br>
  > 「为什么一直向我显示同一个技巧？……假设提示一直在显示某个数对，那么你必须将这个数对所影响的所有单元格内的候选数进行正确的删数，来告诉提示您已经发现并处理完了这个数对。」
  对应实现：`jX13u` 只给「无候选标记」的格补 1..9（已有候选的格保持用户标记）；`jXv2` 清理与落子冲突的候选。宫候选（`jXid`）不参与 hint（`jX52c` 只读 `jX4z`）。
- `jX5nu()` 只是重置颜色/链接层（`jX3w=new jXjt(); jXd3=new jXli()`），不影响候选。
- 调试 “Consider Candidates” 开关（Zf 556598 起）：On→`jX1nu=true, jX1w9=true`；Off→both false。`jX1nu` 的作用是求解时是否从当前 values（而非仅 givens）求解（`jX10` 构造函数 `if (!jX1nu) jX51d.jX10m()`），`jX1w9` 控制是否在 `jX10` 内再 `jX288()`。默认 play 配置 `jX1nu=false, jX1w9=true` 已实测与 hint 行为一致。
- “显示直到下一个出数的所有提示”（`Show all Steps to next Single`，Zf 643338）：`jX3fc=true` 后走 `jX4a5` 的循环（case 11-14），反复 `jXxp` 并把每步 `jXe1.jX214()` 与 `jX10.jX1wg(jXe1)` 收集；本报告聚焦普通单次 Hint。

### 5.2 各快照实跑结果（`next-hint.mjs`，user / full）

| 快照 | 模式 | Pass 1（清候选=全量） | Pass 2（所选候选） | 采用 | 结果 |
|---|---|---|---|---|---|
| `f66219f4`（23 格） | user/full | `jXv3` Hidden Single (Box) **basic** | 不跑 | fullCandidates | 出数 `r3c4=1` |
| `ceb80375`（25 格） | user/full | `jXv3` Hidden Single (Box) **basic** | 不跑 | fullCandidates | 出数 `r5c9=5` |
| `369e2254`（27 格） | user/full | `jX179` Naked Single **basic** | 不跑 | fullCandidates | 出数 `r5c8=9`；autoCleaned 6 个 9 |
| `6a03d54b`（30 格） | user | `jX1be` Hidden Pair | `jX28h` Finned Swordfish | userCandidates | 删 `r1c2:3, r1c3:3, r2c2:3` |
| `6a03d54b` | full | `jX1be` Hidden Pair | `jX1be` Hidden Pair | userCandidates | 删 `r4c4:7, r6c5:1` |
| `4c8871bc` | user | `jX1be` | `jXrk` AIC | userCandidates | 删 `r4c3:2` |
| `b2f333da` | user | `jX1be` | `jXrk` AIC | userCandidates | 删 `r7c2:2` |
| `95afc6ec` | user | `jX1be` | `jXrk` AIC | userCandidates | 删 `r9c2:2` |
| `71064506` | user | `jX1be` | **`jX10o` Nishio Forcing Chain/Net** | userCandidates | 删 `r4c3:7` |
| `71064506` | full | `jX1be` | `jX1be` Hidden Pair | userCandidates | 删 `r4c4:7, r6c5:1` |

说明：
- `full` 模式下 Pass 1 与 Pass 2 的盘面同为全量候选，所以 `71064506 full` 两次都是 `jX1be`；由于 `jX1be` 非 basic，代码仍会跑 Pass 2（`pass2=jX1be`），最终结果相同。`user` 模式下 Pass 1 的 `jX1be` 同样是全量候选上的 Hidden Pair，但 Pass 2 换到用户候选后该 Hidden Pair 已无删数可做（见 §6.6），于是走到 `jX10o`。
- `369e2254` 等 basic 情况下 Pass 2 不执行（`hintFlow.pass2=null`）；`eliminations` 为空、`placements` 为落子、`autoCleaned` 列出自动清理的候选（如 `r1c8:9` 等）。
- 4c8871bc / b2f333da / 95afc6ec 的 AIC：`jXa4` 为关键格（`[29]=r4c3`、`[55]=r7c2`、`[73]=r9c2`），`jXaf=[2]`，`jX67="SOLVER_ALGO_AIC"`；`parrern.cells` 对应这些格，`regionCells` 是 `jXaq` 高亮区域（36/45 格）——不是链数据，仅高亮。

---

## 6. Nishio Forcing Chain/Net（`jX10o`）深挖与 Mefr 实跑

### 6.1 注册、命名、入口

- 注册（Zb 29414）：`jX72("jX10o","nishio","forcing-chain-types","Nishio Forcing Chain",jX6no,"nishio",["jXlt"],true)`；
  紧随其后：`jX72("jX7t4","nishioNet","forcing-chain-types","Nishio Forcing Net",jX6np,undefined,["jXlt"],false)`。
- detector：
  - `jX6no(jX8,jXo,jX16)` → `new jX7y(jX8, jXo, jX16, false, false, "jX10o").jX3g()`（`jX1o6=false`：非 net-only；`jX10s=false`；`jXlw="jX10o"`；`jX10t=undefined`、`jX1bm=undefined`）。
  - `jX6np(...)` → `new jX7y(..., false, true, "jX10o").jX3g()`（`jX1o6=true`，net-only；默认禁用）。
  - `jXxs`/`jX1wf` 走同一 `jX7y` 的 `"jXxs"` 模式（`jX52f` 分支）。
- `jX7y` 构造（Zb 50421 / pretty 3270）：根据 `jXlw` 设 `jXky` 模式（`jX10o`→`jX3s8=8`），`jX1o6` 决定 `jXvd/jX1wq` 取自 `jXo.jX7q.jX6oa`（net）还是 `jX6ob`（非 net）。`jX9c()` 流程：`jX52c()`（收集候选 `jXmn` 与已填格 `jX1wu`）→ `jX52d()`（构建强链图 `jX28t/jX1wr`、`jXxw`）→ `jX368(true)`（= `jX52p(true)`，BFS 传播）→ `jX52e()`（整理 `jX1wq` 成 findings）。
- 提示标题：`jX10.jX1wg(board)`（Zb 30039）→ `board.jXx.jXao || jX56[key].jX1f`。`jX52e` 为 `jX10o` 设置 `jXao = "Nishio Forcing Chain/Net"`（或 `Short Forcing Chain/Net (N Cells)` 当 `jX1bm`），`jX67` 三选一：
  - `jX9p === jX9h.jX1x1 (=1)` → `SOLVER_ALGO_NISHIO_CELL`（格无候选）；
  - 否则 → `SOLVER_ALGO_NISHIO_REGION`（单元无位置）；
  - 二链相交型（`jX1wp` 第二循环）→ `SOLVER_ALGO_NISHIO`。

### 6.2 数据结构与链表示

- 候选 id：`cid = cell + digit*81`（cell 0..80 行优先；`jX7x.jXrn` 等；`jX52e` 中 `jX298 % 81` 为格、`floor(jX298/81)` 为数字；`jXa4=[596]` ⇒ `596%81=29`=r4c3，`floor(596/81)=7`）。
- 链节点 `jXxy`（Zb 6120 附近）：`{jX4c: 候选 id, jX145: bool, jX7z: 子链[], jXei: 奇偶}`；`jXei = max(child.jXei) + (jX145?0:1)`。根节点 `new jXxy([], cid, false)` → `jXei=0`。`jX29g()` 展开 `jX145=true` 的包装链。`jX1ob` 着色时用 `jXei % 2` 判定真假。
- 每次起点运行在 `jX2s.jX36g[startCid]` 上存：`jX17f[false 候选 cid] = 假链`、`jXju[true 候选 cid] = 真链`（`jX52p` 里 `jX17f = jX2s.jX36g[jXpi] = []`、`jXju = jX2s.jX3sk[jXpi] = []`）。
- `jX1wq` 条目：`[jXpi(起点 cid), jX9p(单元类型 1=cell/2=row/3=col/4=box), jX2nb(单元候选 bitset), jX46(链长=涉及格数)]`（push 于 Zb 66926）。
  - 单元类型常量来自 `jX9h`（Zs 47086 附近）：`jX1x1=1(cell), jX4up=2(row), jX4uq=3(col), jX4ur=4(box), jX7ps=5(variant region)`。
  - `jX2nb` = 该单元「几何上的候选位」：对 row/col/box 是 `unit.cells × 该数字`（含非候选格，故 9 个）；对 cell 是 `cell × 0..9`。实际参与矛盾的候选 = `jXmn ∩ jX2nb`（`jXmn` 是 `jX52c` 收集的所有格候选）。例：row 4 5 的 `jX2nb` = r4c1:5..r4c9:5（9 个），实际候选 = `r4c2:5, r4c3:5, r4c4:5`。
  - `jX46` = `jX11.jXpe(jX2mx)`：`jX2mx` 是「单元内每个候选的假链（`jX1oa(jX17f[cid])`，递归收集链上所有 cid）所涉及的格」的去重计数 → **不同格数**，不是 BFS 步数。
- 强链图：`jX52d` 预计算 `jX1wr`（弱/强?）与 `jX28t`、`jXxw` 等；但 `jX52p` 的传播实际由节点直接计算（见下）。`jX36b/jX36c`、`jX6ol` 等更多用于 AIC/链类（`jX10s` 等）。

### 6.3 传播算法（`jX7y.jX52p`，Zb 60028 / pretty 3848；我们逐行核对并与 clean-room 对照）

对每个起点候选 `S`（`jX2n8=[S]`，初始 parity=true；起点真链 `new jXxy([], S, false)`）：

```
while queue not empty (BFS, FIFO):
  (cid, truth) = pop
  if truth:
      if cid in trueVisited: continue
      trueVisited.add(cid); trueSet.add(cid)            // jX52r / jX52q
      if cid in falseSet:  STOP ALL (jXi8=true)          // 官方：对 jX10o 直接停止整个扫描，不记 classic 条目
      for p in weakPeers(cid):                          // 同格其他候选 + 同行/列/宫同数字候选
          if p in falseSet: continue
          if p 尚无假链: 假链[p] = 真链[cid] + p
          push (p, truth=false)
  else:
      if cid in falseVisited: continue
      falseVisited.add(cid); falseSet.add(cid)           // jX52s / jX290
      if cid in trueSet: STOP ALL (jXi8=true)
      // (1) 单元矛盾检查：单元顺序 row -> col -> box -> cell
      for (kind,index) in [row(cell), col(cell), box(cell), cell(cell)]:
          U = unitCandidates(kind,index,digit_of_cid)   // row/col/box: 该数字的几何 9 格位; cell: 该格 0..9
          if U 非空 且 U 中所有实际候选都已 in falseSet:
              记录 jX1wq: [S, kind, U, 不同格数(union of 假链 for U∩jXmn)]
              break                                      // 每个 false 节点最多记 1 条
      // (2) 强链传播：仅“恰有 2 个候选”的单元/格
      for unit in [row, col, box, cell]:
          if unit 中相关候选数 == 2:
              other = 另一个候选
              if other in trueSet: continue
              if other 尚无真链: 真链[other] = (假链[cid] 的链) ... 
              push (other, truth=true)
```

关键点（与常见「强制链闭包」的差异）：
1. **只有恰 2 候选才产生强推**（`jX1bo = (jXmn ∩ unit) \ {cid}` 是 singleton，`jX52t()` 判「恰好 1 位」；见 Zb 67381 附近 `jX36h.jX142(jXmn).jX2d(_mbm810CurRegion,true).jXc6(jX4c)`、`.jX52t()`）。不是「其余全假 ⇒ 剩一为真」。`r4c4:5` 因此不会因「行 4 只剩它」被推真，而是由 `r2c4:5` 真经列 4 强链推假。
2. **单元矛盾 = 该单元相关候选全部在 falseSet**（Zb 66288 附近：`jX36h.jX142(jXmn).jX2d(jX2nb,true).jX95(jX290...).jXag()`）。注意 `jX36h` 在 false 分支被 `jX142(jXmn)` 重新赋值为全体候选集合（`jX142` 是拷贝/赋值，不是交集）。
3. **减少条目**：每个 false 节点最多记 1 条（break 单元循环）；同一 (start, unit) 可能只在特定节点触发；最后 `jX1wq.sort((a,b)=>a[3]-b[3])`（Zb 70093）按链长**稳定升序**。
4. **停止**：真节点已在 falseSet 或假节点已在 trueSet → `jXi8=true`，**整个起点扫描停止**（不是只停该起点）；`jX52e` 随即处理已有条目。对 `jX10o` 不提交 classic 型条目（`jX369` 是给别的模式用的）。
5. **扫描顺序**：外层 `for jX1t=0..80`（cell），内层 `for jX1k=1..9`（digit），仅当 `jXmn` 含该候选；`jXmn.jX73(jX1k*jX38 + jX1t)`。每遇到一个 false 节点，单元顺序 row→col→box→cell；`jX1o9` 的构建顺序即 `[row, col, box, cell]`（Zs 47070 附近 `jX1bn.push(row); jX32g.push(2); push(col); push(3); push(box); push(4); push(cell); push(1)`）。
6. **`jX52e` 出结果**：`for w of jX1wq (已排序)`：`jX298=start, jX9p=kind, jX52y=unitBitset`；遍历 `jXmn ∩ jX52y` 的候选，取 `jXvd.jX36g[start][cid]` 链，求链上格并集 `jX36m`、链长和 `jX36n`、涉及数字 bitset `jX36o`；若该 step 已见过（`jX1o.zX1wm`）则继续；生成 finding：`jX41=[[startCell,startDigit]]`（唯一删数）、`jX92=[]`、`jX31 = floor(jXy3(jX36n, 3, 18, 76, 81))`（Zs `jX11.jXy3`：`x<3→76`，`x>18→81`，否则 `((x-3)/15)*5+76`；本例 `jX36n = 3+1+7 = 11`（三条链的 `jX10w()` 长度和）→ `floor(78.67)=78`，与输出 `jX31=78` 一致）、`jX4s=300`；`jXaf=bits(jX36o)`（=数字集合，本例 `[5]`）、`jXa4=[jX298]`（起点）、`jXaq=boxCells(startCell)`（起点所在宫 9 格，**注意不是失败单元**；本例 row 4 失败但 `jXaq` 高亮 box 4：27,28,29,36,37,38,45,46,47）、`jXao="Nishio Forcing Chain/Net"`、`jX67=kind===1?NISHIO_CELL:NISHIO_REGION`、`jX86=[红 span(起点数字), 橙 span(空), 失败数字]`；再 `jX1ob` 给各链上的候选着色（见 §6.4），最后把 `jX52y` 单元内的格（几何 9 格）标橙、起点格标红、起点候选标红。
7. **`!jX16` 第一次命中即返回**（`if (!this.jX16 && this.jX37.length > 0) return;`）→ 每技巧只返回**排序后的第一条**。

### 6.4 显示层（颜色/高亮/解释模板）

- `jX1ob(jXn, chain, true)`（Zb 95434）：BFS 沿链回溯着色，`jXar = jX36z ? "lime" : "orange"` → **lime=真、orange=假**（同一候选被不同链染成不同色时变 `blue`，`jX1o6`/`jX1x0` 等仅用于 net；本例无 blue）。起点格 `r4c3:7` 最后被 `jX57(jX36l,"red")` 与 `jX87("red")` 覆盖为红色。
- 本例 finding 盘面（`jXe1`）实际着色：
  - 红：`r4c3` 格、`r4c3:7`（redHeavy）；
  - 橙（假）：`r4c3:5`、`r4c3:9`、`r4c2:5`、`r2c2:9`、`r2c5:5`、`r4c4:5`；以及 row 4 的 9 个格（`jX87("orange")` 格底色，来自 `jX52y` 的几何格：27..35）；
  - 青绿（真）：`r4c2:9`、`r2c5:9`、`r2c4:5`。
- 解释模板（`zh-cn.json`）：
  - `SOLVER_ALGO_NISHIO_REGION` = 「`{{0}}可以被排除，理由如下。假设为真，{{1}}区域将无法包含{{2}}。`」
  - `SOLVER_ALGO_NISHIO_CELL` = 「`{{0}}可以被排除，理由如下。假设为真，{{1}}单元格将没有候选数。`」
  - `SOLVER_ALGO_NISHIO` = 「`假设{{0}}为真，那么所有的{{1}}候选数都不为真，并且所有的{{2}}候选数都为真。<p></p>{{3}}同时为真且不为真，矛盾。所以{{0}}可以被排除。<p></p>（可能的{{4}}候选数在这个过程中参与了不止一条链。）`」
  - 英：`{{0}} cannot be true, because if it were the {{1}} region wouldn't have a place for a {{2}}.` / `... it would empty the {{1}} cell.`
- 实际渲染（71064506 user）：
  - `jX86 = [ "<span class='jX341' style='background-color:#f77c7c'>7</span>", "<span class='jX341' style='background-color:#f7c67c'></span>", 5 ]`
  - `explanation`（去 HTML）= `7可以被排除，理由如下。假设为真，区域将无法包含5。`（`{{0}}` 红底「7」= 起点数字；`{{1}}` 是空的橙底 span——官方模板本身没把起点格/失败行 name 写进文本，靠棋盘高亮 + 面板的 "考虑数字5。/ 考虑以下区域：" 呈现；`jX2c.jX5u` 为空，`jX214` 没有额外 token 替换）。因此本工具额外生成 `net.summaryZh/summaryEn`（我们自己的自然语言展开，非官方文案）把起点格、链与失败单元写清；报告与 README 以 `net.summaryZh` 形式给出。
  - 提示面板头部（Zf case 17）：`TR("TIP_LOOK_FOR_ALGO", TR(jX1wg(e1)))` → `考虑 西尾强制链/强制网.`；`jXaf=[5]` → `考虑数字5。`；`jXaq` → `考虑以下区域：` + 高亮 box 4 的 9 格。

### 6.5 Mefr `71064506`（user）实跑：为什么是 `r4c3:7` / row 4 无 5

**输入**：30 格已知（23 givens + 7 手填），51 格候选，共 146 个候选标记；相对全量合法候选，用户删了 24 个：
`r1c2:3 r1c3:3 r1c8:8 r2c1:7 r2c2:3 r2c2:4 r2c8:4 r4c3:2 r4c4:7 r6c2:4 r6c5:1 r7c2:2 r7c4:7 r7c6:1 r8c4:4 r8c6:1 r8c8:1 r8c8:4 r9c2:2 r9c4:2 r9c4:3 r9c8:1 r9c8:2 r9c8:3`
（无「用户多了全量没有的候选」；候选均含真解，`jX1nv=[]`，无 stale/错误）。

**为什么不是更早的技巧**：在 user 候选盘面上按 `jXhg` 逐技巧探测（`solver.jXxp(false, [t])`，仅启用的 66 项 + 跳过 jXv2），**只有 3 个技巧有 finding**：

| 顺序 | key | 内部名 | tier | jX31 | jX4s |
|---|---|---|---|---|---|
| 63 | `jX10o` | nishio | 6 | 78 | 300 |
| 65 | `jXxs` | cellAndRegionForcingChain | 6 | 88 | 500 |
| 66 | `jX1wf` | cellAndRegionForcingNet | 6 | 88 | 700 |

`jX10o` 最靠前 → 选中。尤其：`jX1be` Hidden Pair（order 16）在 user 盘面上**成立但 0 删数**：box 5 的 `{2,5}` 仍只在 `r4c4`/`r6c5`，但用户已把这两格的其余候选删光（`r4c4` 只剩 2,5；`r6c5` 只剩 2,5），没有可删项，detector 返回空 → 被跳过（这正是 FAQ「一直显示同一技巧，直到你完成删数」的机制）。`r4c4:7` 与 `r6c5:1` 已在 24 个已删候选里。

**`jX10o` 的全部 10 条 `jX1wq`（已按 `jX46` 稳定升序；官方原样 + clean-room 对照一致）**：

| # | 起点 | 类型 | 单元 | 数字 | 链长(格数) | 实际矛盾候选（jXmn∩jX2nb） |
|---|---|---|---|---|---|---|
| 1 | `r4c3:7` | row | row 4 | 5 | 6 | r4c2:5, r4c3:5, r4c4:5 |
| 2 | `r4c3:8` | row | row 4 | 5 | 6 | r4c2:5, r4c3:5, r4c4:5 |
| 3 | `r4c3:8` | box | box 4 | 5 | 7 | r4c2:5, r4c3:5, r6c2:5, r6c3:5 |
| 4 | `r1c3:2` | cell | r1c8（空） | — | 8 | r1c8:2, r1c8:3, r1c8:4 |
| 5 | `r4c3:7` | cell | r4c1（空） | — | 9 | r4c1:2, r4c1:7, r4c1:8 |
| 6 | `r4c3:8` | cell | r4c1（空） | — | 9 | r4c1:2, r4c1:7, r4c1:8 |
| 7 | `r1c2:6` | box | box 1 | 2 | 10 | r1c2:2, r1c3:2, r2c1:2, r2c2:2 |
| 8 | `r4c3:7` | col | col 2 | 5 | 10 | r4c2:5, r6c2:5, r7c2:5 |
| 9 | `r1c3:2` | row | row 2 | 2 | 11 | r2c1:2, r2c2:2, r2c8:2, r2c9:2 |
| 10 | `r4c3:8` | col | col 3 | 5 | 12 | r4c3:5, r6c3:5, r8c3:5 |

- 排序只按链长；#1 与 #2 同为 6 → 稳定排序保持发现顺序；起点扫描 cell-major：cell 29（r4c3）的候选按 digit 升序（5→7→8→9），`r4c3:7` 先于 `r4c3:8` 入列；`r4c3:5`、`r4c3:9` 无矛盾；`r4c1:2/7/8` 作为起点不产生任何条目（见 §0.6）。
- 另外：`r4c3:7` 的条目出现顺序（row len6 → cell len9 → col len10）与单元检查顺序 row→col→box→cell 及 BFS 到达顺序一致。

**选中条目（#1）的三条链**（与官方 `jXvd.jX36g[596]` 解码完全一致；`T`=真/lime，`F`=假/orange）：

1. target `r4c2:5`：`r4c3:7 T → r4c3:9 F → r4c2:9 T → r4c2:5 F`
   - `r4c3:7 → r4c3:9`：同格互斥（weak）
   - `r4c3:9 → r4c2:9`：strong（row 4 的 9 仅 r4c2/r4c3；box 4 的 9 也仅这两格）
   - `r4c2:9 → r4c2:5`：同格互斥（weak）
2. target `r4c3:5`：`r4c3:7 T → r4c3:5 F`（同格 weak）
3. target `r4c4:5`：`r4c3:7 T → r4c3:9 F → r4c2:9 T → r2c2:9 F → r2c5:9 T → r2c5:5 F → r2c4:5 T → r4c4:5 F`
   - `r4c2:9 → r2c2:9`：同列 2 的 9（weak；列 2 的 9 还有 r1c2:9，三处，非共轭）
   - `r2c2:9 → r2c5:9`：strong（row 2 的 9 仅 r2c2/r2c5）
   - `r2c5:9 → r2c5:5`：同格互斥（weak；cell r2c5 = {5,9}）
   - `r2c5:5 → r2c4:5`：strong（row 2 的 5 仅 r2c4/r2c5）
   - `r2c4:5 → r4c4:5`：strong（col 4 的 5 仅 r2c4/r4c4）
- 结论：`r4c2:5, r4c3:5, r4c4:5`（row 4 的全部 5 候选）全假 ⇒ row 4 无 5 ⇒ 假设 `r4c3:7` 假 ⇒ **删 `r4c3:7`**。
- 链长校验：`{r4c3,r4c2} ∪ {r4c3} ∪ {r4c3,r4c2,r2c2,r2c5,r2c4,r4c4} = 6` 格 ✓ `jX46=6`；`jXaf=[5]`（失败数字集合）；`jXa4=[596]`（r4c3:7）；`jXaq=[27..47 的 box 4 9 格]`（起点所在宫，高亮用）。

> 用户自己在这份快照里画的 `links: r2c2:9 —(weak)→ r4c2:9 —(strong)→ r4c3:9` 以及 `twoNets: blue-orange r5c4:4, green-magenta r2c4:5` 只是编辑器注释层；官方 hint 引擎不读取它们（`jX4z/jXmn` 不含 links/candColors），但这条 `r2c2:9/r4c2:9/r4c3:9` 的弱/强关系恰好也是官方网里的边，说明用户手工链与官方链在思路上一致。

### 6.6 Mefr `71064506`（full）与 Hidden Pair

- full 盘面（仅按 23 givens + 30 已知数重算合法候选）下，`jX1be` 在 order 16 首次命中；逐技巧扫描（full）显示在它之前没有任何启用技巧产生 finding；之后还会命中 naked pair(17)、locked candidate(18)、naked triple(22)、swordfish(28)、finned X-Wing(34)、hidden quadruple(36)、W-Wing(39)、finned swordfish(45)、simple coloring(48)、X-chain(49)、grouped X-chain(50)、finned jellyfish(52)… 但按顺序取第一个 = Hidden Pair。
- 细节：box 5（r4c4,r4c5,r4c6,r5c4,r5c5,r5c6,r6c4,r6c5,r6c6）里，数字 2 与 5 都只出现在 `r4c4`、`r6c5` 两格 → 两格被 {2,5} 占满；`r4c4` 其余候选 {7}、`r6c5` 其余候选 {1} 被删（`eliminations=[r4c4:7, r6c5:1]`；`pattern.cells=[r4c4,r6c5]`、`pattern.digits=[2,5]`、`regionCells`=box5 9 格；`jXa4=["30","49"]`、`jXaf=["2","5"]`、`jXaq=[30,31,32,39,40,41,48,49,50]`、`jX31=20`、`jX4s=70`）。
- 用户盘面里 `r4c4` 候选 = `[2,5]`、`r6c5` 候选 = `[2,5]`（7 与 1 已删）→ Hidden Pair 在 user 盘面上无删数，故 user 模式才走到 `jX10o`。这解释了 `71064506` user/full 的差异，也是 FAQ「删数技巧依赖用户候选」的实例。
- full 盘面下 `jX10o` 自身仍有 4 条 `jX1wq`（clean-room 与官方一致）：`r1c8:8 col/box len3`、`r1c2:3 box len10`、`r1c2:6 box len19`；它们排在 `jX1be` 之后，不会成为 next hint。full 盘面 nishio 最短起点 `r1c8:8`（lead 的「r1c8:8 3 步」）确实存在，但被更早的 Hidden Pair 压住。

### 6.7 快照演化 ↔ 官方提示（强证据链）

用户保存的经典快照（`~/.dsh/state/sudoku-board/snapshots/`）与官方 next hint（`--mode user`）逐一对齐：

| 快照 | savedAt | 30 格/候选 | 官方 next hint（key/名称/tier） | 官方删数 | 下一个快照实际删掉的候选 | 对齐 |
|---|---|---|---|---|---|---|
| `6a03d54b` | 12:53 | 30 / 51 格 | `jX28h` Finned Swordfish / 带鳍剑鱼, tier 4 | r1c2:3, r1c3:3, r2c2:3 | `4c8871bc`：同 3 个 | ✓ |
| `4c8871bc` | 13:14 | 30 / 51 | `jXrk` AIC / 标准链(AIC), tier 5 | r4c3:2 | `b2f333da`：r4c3:2 | ✓ |
| `b2f333da` | 13:49 | 30 / 51 | `jXrk` AIC | r7c2:2 | `95afc6ec`：r7c2:2 | ✓ |
| `95afc6ec` | 14:58 | 30 / 51 | `jXrk` AIC | r9c2:2 | `71064506`：r9c2:2 | ✓ |
| `71064506` | 15:31 | 30 / 51 | **`jX10o` Nishio Forcing Chain/Net, tier 6** | **r4c3:7** | （下一步，尚未删） | 待用户操作 |
| `71064506` full | — | 30 / 全量 | `jX1be` Hidden Pair, tier 1 | r4c4:7, r6c5:1 | user 盘面已删（+ 其它 22 个早期删数） | ✓ |

说明：6a03d54b 之前的 18 个已删候选对应更早的提示/更早快照（早期快照未全部保留在 snapshots 中，最早保留的 `f66219f4`/`ceb80375`/`369e2254` 是 23–27 格阶段，其 hint 都是 basic 出数：r3c4=1、r5c9=5、r5c8=9；更早的删数不在本仓库保留范围内）。4 个连续跳转的删数集合与官方 hint 的 `eliminations` **逐元素相等**（selftest 断言）。

---

## 7. clean-room 强制网实现与校准（`lib/nishio.mjs`）

- 目的：不依赖压缩 bundle 也能给出强制网候选与结构化链；用于交叉校验官方 `jX10o`。
- 有效候选：`resolveCandidates(snapshot, mode)`——full=由 values 推合法候选；user=有标记的格用标记，无标记格视为 1..9，再删与已填数冲突候选（复现 `jX13u`+`jXv2`）。
- 传播：与 §6.3 一致（真→所有 weak peer 假；假→仅在「恰 2 候选」的 cell/row/col/box 推另一候选真；假节点按 row→col→box→cell 检查单元全假矛盾并记第一条；真/假冲突则整轮停止；起点 cell-major、digit 升序；`chainLength` = 矛盾候选假链的格并集；按 `chainLength` 稳定排序；取第一）。
- **一次真实的校准教训（也回答 lead 的 row 2 vs row 4 疑问）**：
  - 最初版本按「单元内其余候选全假 ⇒ 剩下那个为真」（广义闭包）传播，得到矛盾在 **row 2（第 2 行）**：`r4c2:5 假 + r4c3:5 假 ⇒ r4c4:5 真`，然后 `r2c4:5 假`、`r2c5:5 假` → row 2 无 5。**这是错的**（不是官方算法）。
  - 官方 `jX52p` 的假节点**只在单元恰好 2 候选时才推真**（`jX52t` 判 singleton；`jX52d` 的强链图也只建 2 候选关系）。所以 `r4c2:5` 假不会把 `r4c4:5` 推真；`r4c4:5` 假来自 `r2c4:5 真`（col 4 的 5 仅 r2c4/r4c4），`r2c4:5 真` 来自 `r2c5:5 假`（row 2 的 5 仅 r2c4/r2c5），`r2c5:5 假` 来自 `r2c5:9 真`（bivalue cell），`r2c5:9 真` 来自 `r2c2:9 假`（row 2 的 9 仅 r2c2/r2c5）。**失败单元是 row 4，不是 row 2**；`r4c2:5` 假、`r4c3:5` 假、`r4c4:5` 假。官方 finding 的 `jX9p=2`（row）、`jX2nb`=row 4×digit 5、`jX86[2]=5`、`jXa4=[596]=r4c3:7`、`jXaq`=r4c3 所在 box 4 高亮，以及官方链 dump 全部一致。`op5` 的 `net: row 4` 正确；早先 `probe_nishio` 的 `row2` 是旧 clean-room 的过传播 bug，已修复。
  - 修复后：71064506 user 的 10 条与官方 `jX1wq` **逐条一致**（起点/类型/链长/实际矛盾候选/顺序）；选中链 `r4c4:5` 的 8 个节点与官方逐个相同（含 T/F 奇偶）；`6a03d54b` user（2 条）、`71064506` full（4 条，含 len 19 那条的强链路径差异也随 `strongPartners` 顺序修正后一致）、`95afc6ec` user（8 条）全部一致。`selftest.mjs` 以官方 `officialNishioEntries` 与 clean 结果做集合/顺序比较。
- 另一细节：官方 `[start, kind, jX52y, len]` 的 `jX52y` 是几何单元位集（row 4 的 5 = r4c1..r4c9:5 共 9 个位，含非候选格），实际矛盾候选是 `jXmn ∩ jX52y`；clean 输出的是实际候选。`officialNishioEntries` 已按此交集返回 `targets`，`unitCandidates` 保留几何原样，故两者可精确比对。
- `findForcingNetsFrom(snapshot, cell, digit, {mode})` 可单起点调试：如 `r4c1:2` → `findings=[]`、`stopAll=false`（说明 `jX10o` 不会把 lead 的 r4c1=2 → r5c4 空型广义反证列为条目）。

---

## 8. 自测（`selftest.mjs`，42/42）

```
$ node scripts/solvers/coach/selftest.mjs
PASS  71064506 user: technique = Nishio Forcing Chain/Net
PASS  71064506 user: zh label = 西尾强制链/强制网
...（共 42 项，摘要）...
PASS  71064506 user: clean-room entries match official (start/kind/length/targets)
PASS  71064506 user: official jX1wq order = clean order (10 entries, first r4c3:7 row)
PASS  71064506 full: Hidden Pair / eliminations r4c4:7, r6c5:1
PASS  369e2254 user: Naked Single r5c8=9, pass1 basic -> pass2 skipped, autoCleaned 6×9
PASS  6a03d54b user: Finned Swordfish / eliminations r1c2:3,r1c3:3,r2c2:3
PASS  evolution 6a03d54b -> 4c8871bc ... 95afc6ec -> 71064506 (official hint == next deletion)
PASS  71064506: official next hint eliminates r4c3:7 (not yet deleted)
PASS  clean-room vs official Nishio entries on 6a03d54b / 95afc6ec / 71064506 user / 71064506 full
PASS  CLI --state <tmp minimal state> --mode user / --mode full
42/42 checks passed
```

用例覆盖：
1. `71064506` user：Nishio（起点/网/3 条链/删数/解释/两遍流/clean 对照）。
2. `71064506` full：Hidden Pair（pattern/删数/两遍流/clean nishio 列表对照）。
3. `369e2254` user：Naked Single（Pass 1 basic 直接采用、autoCleaned 拆分）。
4. `6a03d54b` user：Finned Swordfish（非 forcing 类、AIC 演化链起点）。
5. 快照演化链：4 个跳转的官方 hint 删数 == 下一快照实际删数；`71064506` 下一步 `r4c3:7`；full 的 Hidden Pair 两项已在 user 盘面被删。
6. clean-room 对照：`officialNishioEntries` vs `findForcingNets`（全条目 + 链）。
7. CLI 集成：用 `{variant, givens, values, candidates}` 最小临时 state 文件分别跑 `--mode user` / `--mode full`。

---

## 9. 局限与未验证项

| 项 | 状态 |
|---|---|
| bundle 来源/版本 | 本地镜像 `dsh/plugins/sudoku-live/public/sudoku-coach/js/` 与 live `/zh-cn/s/Mefr` 引用同文件名（`jCfXtZs/Zb/Zf/Zbs-1776367508519.js`）；本次未重新下载整包比对字节，但 live 页面 HTML 引用一致。若官方更新 hash，`loadOfficialCoach` 会按前缀 `jCfXtZs-*`/`jCfXtZb-*` 自动找新文件，`--list-techniques` 可核验；行为可能变化。 |
| 浏览器 UI | 未在真实浏览器点提示按钮；提示调用链由 Zf 源码逐行还原，运行同一 worker 引擎与同一翻译表；`--text` 的 `explanation` 与 `jX214()` 输出一致。`hintFlow` 的两遍条件来自 Zf 38530–38560 的精确分支（`!(jX156 \|\| !jX8ag)`）。 |
| 解（solution） | live 页面 `mainInitData.specificSudoku.solution` 会作为 `jX29` 传入；本工具默认不传，让 `jX10` 自行求解。实测 `71064506` 求解唯一（`jXgb=1`），解与页面 `solution` 相同；传 `--solution` 时结果一致。报告中不写完整解。 |
| 候选清理 | user 模式复现 `jX13u`/`jXv2`：无标记格按任意数字、清理与值冲突的候选。用户盘面若含「错误候选（真解数被删）」会走 `SOLVER_ERRORS_ALREADY_ERRORS` 错误路径（未在 71064506 触发；`jX1nv=[]`）。若用户删了真解数，提示会报错而非继续。 |
| 非 forcing 类结构 | `pattern` 只给 `jXa4` 格、`jXaf` 数字、`jXaq` 高亮格（启发式按 9 格分组为 `units`，AIC 等 `jXaq` 可能是多单元拼接，分组仅供参考）；没有逐技巧语义（如 fish 的 base/cover、AIC 的链）。 forcing 族（`jX10o/jX7t4/jXxs/jX1wf`）有完整 `net/chains/links`；`jXxs/jX1wf` 的 `jX52f` 分支未逐一实跑结构化（`extractForcingNet` 仅在 `jX1wq` 非空时生效）。 |
| clean-room | 仅强制网（Nishio）；不是完整 next-hint 引擎；官方引擎始终是 next-hint 权威。`propagateFrom` 的停止/去重对测试用例与官方一致；极端局面（多冲突、stopAll 提前）未穷举。 |
| “tier” 语义 | `tier=jXmi` 数值（0..7）与默认启用位是精确的；`jXmi` 在难度评分（Zf 2913 起）里按阈值映射，未展开。`jX31/jX4s` 仅为 finding 原值。 |
| 盘面范围 | 只构造 classic 9×9 的 `jX2o`（默认 3×3 宫、无变种约束）。Zs/Zb 本身支持 chaos/变种（`jX3rr`、jX2o 的 regions/constraints），但本工具拒绝 `variant!=="classic"`。 |
| 提示依赖候选（静态推断 vs 实测） | 「hint 按用户 cell candidates」既有 FAQ 文案也有代码：`jX2ep`→`jX3fe.jX288()` 清候选、`jX13u` 只补无标记格、`jXv2` 清理；71064506 user/full 的差异与 4 个快照演化是实测证据。宫候选（`jXid`）不参与 hint（`jX52c` 只读 `jX4z`；FAQ 亦说明宫候选不被考虑）。 |

---

## 10. 附：关键代码片段（去混淆等价形式）

**A. 两遍 hint（Zf `jX2em.jX4a5`，offset 635933+）**

```js
jX2ep = jX5.jX1c(); jX2ep.jX5nu();
jX3fe = jX2ep.jX1c(); jX3fe.jX288();                 // 636894 / 636911 / 636925 / 636944
jX1w  = await jX3.jX62.jXxp(jX3fe, false, false, true, jX2eo, jX29);   // 636981
if (!(jX1w.jX156 || !jX10.jX8ag(jX1w.jX5nv))) {       // 637089: 无错 且 basic
   /* 用 jX1w */
} else {
   jX1w = await jX3.jX62.jXxp(jX2ep, false, false, true, jX2eo, jX29);  // 637159
}
```

**B. 技巧表初始化（Zb 35270/35320）**

```js
_defineProperty(jX10, "jXhg", _cSolver.jX3rs(true));   // 有序 key 数组
_defineProperty(jX10, "jX56", _cSolver.jX3rs(false));  // key -> 元数据
```

**C. 说明标签（Zb 30039）**

```js
key: "jX1wg",
value: function (jX5) {
  return jX5?.jXx?.jXao || jX10.jX56[jX5?.jXx?.jX2g]?.jX1f;
}
```

**D. `jX52e` 生成 finding 的关键段（Zb 71105 / pretty 4554；已按逻辑整理）**

```js
for (w of jX1wq) {                 // 已按链长升序 (jX1wq.sort((a,b)=>a[3]-b[3]))
  [start, kind, unitBitset, len] = w;
  if (len > this.jX10t) break;
  startCell = start % 81; startDigit = Math.floor(start / 81);
  for (cid of (jXmn ∩ unitBitset)) { ... 收集链、格并集 jX36m、链长和 jX36n、数字位 jX36o ... }
  if (已经见过) continue;
  e = { jX41: [[startCell, startDigit]], jX92: [],
        jX31: floor(y3(jX36n, 3, 18, 76, 81)), jX4s: 300, ... };
  e.jXn.jXx.jXaf = bits(jX36o);            // 失败数字(集合)
  e.jXn.jXx.jXa4 = [start];                // 起点候选 id
  e.jXn.jXx.jXaq = peers(jX96(cell(start))); // 起点所在 box 的 9 格（高亮）
  e.jXn.jXx.jXao = "Nishio Forcing Chain/Net";
  e.jXn.jXx.jX67 = kind === cell ? "SOLVER_ALGO_NISHIO_CELL" : "SOLVER_ALGO_NISHIO_REGION";
  e.jXn.jXx.jX86 = [span("redHeavy", startDigit), span("orangeHeavy"), failedDigit];
  color chains (jX1ob): lime=true, orange=false; orange unit cells; red start cell/candidate
  this.jX37.push(e);
  if (!this.jX16) return;                  // 只取第一条
}
```

**E. 官方/ clean 输出字段对照**

| 输出字段 | 官方来源 | 例（71064506 user） |
|---|---|---|
| `technique` | `jXx.jXao \|\| jX56[key].jX1f`（`jX1wg`） | `Nishio Forcing Chain/Net` |
| `techniqueZh` | `TR(technique)` | `西尾强制链/强制网` |
| `techniqueKey` | `jXw.jX5nv` = `jXx.jX2g` | `jX10o` |
| `techniqueInfo.registryName` | `jX56[key].jX1f` | `Nishio Forcing Chain` |
| `tier` | `jX56[key].jXmi`（`jX10.jX28j`） | `6` |
| `start` | `jXa4[0]` 解码 `%81` / `floor/81` | `r4c3:7` |
| `eliminations` | `jX15h` 相对 `jXe1` 的候选删除（显式） | `[{r4c3,7}]` |
| `placements` / `autoCleaned` | `jX15h` 新增值 / 落子触发清理 | `[]` / `[]`（本例） |
| `net`/`chain` | `jX7y.jX1wq` + `jX7y.jXvd.jX36g`（instrumented） | row 4 / digit 5 / 3 chains / len 6 |
| `explanation` | `jX214()`（`TR(jX67, ...jX86)` + 链接 token）去 HTML | `7可以被排除，理由如下。假设为真，区域将无法包含5。` |
| `explanationHtml` | `jX214()` 原样 | 带红/橙 span |
| `net.summaryZh/En` | 本工具由链与单元自动展开（非官方） | 见 §2 |
| `hintFlow` | Zf `jX4a5` 两遍路径 | pass1 `jX1be`(非 basic) → pass2 `jX10o`；chosenPass `userCandidates` |
