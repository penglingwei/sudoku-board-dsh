# 数独网页版 · sudoku-board web

> 在线地址：<https://penglingwei.github.io/sudoku-board-dsh/>  
> 源码：本目录 `web/`（静态页，无后端、无运行时外链资源）；页面核心就是 DSH 插件  
> `dsh/plugins/sudoku-board/client.js` 里的 `BoardCard`（`sidebarMode` 常显工具条）加一层网页外壳。

## 功能

- 完整标注编辑器：**填数 / 候选 / 着色 / 高亮 / 链（含分组超X链）/ 候选色 / 双色（强关系网）/ ALS / 自动1 / 双值 / 多选 / 统一时间轴与撤销 / 重做**，与聊天卡片同一套客户端逻辑。
- **自带 10 道高难题**（题库中难度最高的 10 道）：宗师练习③–⑤、地狱练习①–⑤、炼狱练习①–②；只带题面与元信息，**不含答案/技巧路径**。
- **载入题目（导入）**：
  - **sudoku.coach 压缩文本**：盘面上 `Ctrl+C`（Copy Sudoku / Copy as sudoku.coach text，`SCv7_32_…`）或 `Copy Puzzle` 的当前状态文本；页面本地解压 base32 + zlib 后取 `givenDigits`（只加载题面，不带你的试填/候选）。
  - **sudoku.coach 81 位题面**：`Ctrl+X`（Copy Sudoku (81 digits)）或任意 81 位串，`1–9` 为给定，`0` / `.` / `-` / `_` 为空格。
  - **9 行网格**：每行 9 格，可带空格、`|`、`+` 分隔，可带 `第1行`/`Row 1` 标签。
  - 支持直接 `Ctrl+V` 粘贴（不在输入框内时）：识别成功自动载入为「自定义题目」；也可点右上角「导入题目」在弹窗里粘贴。
  - 校验：81 格、至少 1 个给定、行列宫无重复给定；拒绝格式错误并给出原因。给定少于 17 个时警告但仍可载入。
  - **不支持**：sudoku.coach 的 `/s/<short>` 分享短链（需要访问其服务器解析；静态页无后端）。请改用盘面上的 `Ctrl+C` / `Ctrl+X` 复制题面；错误提示里也会说明。
  - sudoku.coach 文本的 `16_`（hex）编码可解；`64_` / `62_` 等旧编码暂不支持（当前默认 `32_`）。`SCv2–SCv7` 壳都按 `SCv<ver>_<encoding>_<payload>` 解析。
- **本地持久化**：当前内置/自定义题面、编辑进度与时间轴、选区/多选、编辑器偏好都存在浏览器 `localStorage`；刷新/关页再开可继续（换题不丢草稿）；无后端、不上传盘面。
- 响应式深浅色：跟随系统 `prefers-color-scheme`；桌面 1000px 与手机 390px 均无横向滚动，手机下工具条按侧栏紧凑布局自动两行排列。

## 内置 10 题

| # | 编号 | 级别 | 题名 | 给定 |
|---|---|---|---|---|
| 1 | Nx25 | 宗师 | 经典 9×9 · 宗师练习 ③ | 24 |
| 2 | Nx26 | 宗师 | 经典 9×9 · 宗师练习 ④ | 24 |
| 3 | Nx27 | 宗师 | 经典 9×9 · 宗师练习 ⑤ | 23 |
| 4 | Nx28 | 地狱 | 经典 9×9 · 地狱练习 ① | 23 |
| 5 | Nx29 | 地狱 | 经典 9×9 · 地狱练习 ② | 24 |
| 6 | Nx30 | 地狱 | 经典 9×9 · 地狱练习 ③ | 24 |
| 7 | Nx33 | 地狱 | 经典 9×9 · 地狱练习 ④ | 23 |
| 8 | Nx34 | 地狱 | 经典 9×9 · 地狱练习 ⑤ | 23 |
| 9 | Nx31 | 炼狱 | 经典 9×9 · 炼狱练习 ① | 23 |
| 10 | Nx32 | 炼狱 | 经典 9×9 · 炼狱练习 ② | 23 |

题面来源：`puzzles/classic-bank.json`；`web/src/puzzles.js` 由 `node web/scripts/gen-puzzles.mjs`（或 `npm run gen:puzzles`）生成，**不包含** `solution` / `path` / `focus` / `tags`。  
注意：仓库已按用户要求于 2026-12-24 改为公开仓库，`puzzles/classic-bank.json` 仍含答案/路径；网页包不读取它，仅构建时生成题面。若后续不想公开答案，可再把题库加密/移出主分支。

## 开发 / 构建

```bash
cd web
npm install
npm test                    # 导入解析器单测（81 位 / 9 行网格 / SCv7_32_ 压缩文本 / 错误路径）
npm run build               # 生成 web/dist/{index.html,app.js,styles.css,.nojekyll}
python3 -m http.server 8877 -d web/dist   # 本地预览 http://127.0.0.1:8877/
```

- **改编辑器行为**：改 `dsh/plugins/sudoku-board/src/*.js` 后先在其目录 `npm run build:client`（`node scripts/build-client.mjs`）生成 `client.js`，再 `cd web && npm run build`；`web/build.mjs` 直接打包 `../../dsh/plugins/sudoku-board/client.js`。
- 页面外壳在 `web/src/app.js`（选题、导入弹窗、全局粘贴、草稿 scope）；导入解析在 `web/src/import.js`；样式在 `web/styles.css`；`web/src/puzzles.js` 由 `web/scripts/gen-puzzles.mjs` 生成。
- `web/build.mjs` 产出三件静态文件 + `.nojekyll`；产物不提交到 `main`（`.gitignore` 忽略 `web/dist/`、`web/node_modules/`）。
- 需要 `DecompressionStream` 解码 sudoku.coach 压缩文本：Chrome 80+ / Edge 80+ / Safari 16.4+ / Firefox 113+；旧浏览器仍可用 81 位题面或 9 行网格导入。`npm test` 在 Node 22/24 下也验证压缩文本路径。

## 发布（GitHub Pages）

- Pages 源：`gh-pages` 分支的根目录（项目页 URL：`https://penglingwei.github.io/sudoku-board-dsh/`）。
- 自动部署：`.github/workflows/deploy-web.yml` 在 `main` 上改动 `web/**`、`puzzles/classic-bank.json`、`client.js`/`src/**` 时构建并 force-push 到 `gh-pages`；也可手动 `workflow_dispatch`。
- 手动部署：
  ```bash
  cd web && npm ci && npm test && npm run build
  # 把 web/dist/* 推到 gh-pages 分支根目录（含 .nojekyll）
  ```
- 首次手动发布脚本（本地）：在临时目录 `git init -b gh-pages`、复制 `web/dist`、commit、`git push --force <origin> gh-pages`。

## 已知边界

- 只支持经典 9×9（固定 3×3 宫）；不支持混沌/变体/拼图/杀手等 sudoku.coach 其他模式（错误提示会说明）。
- 导入只取 `givenDigits`（题面）；不会载入 sudoku.coach 里的用户进度、候选、着色。
- 内置 10 题答案/逐步提示不显示在网页里；本页没有 `分析/提示` tag 按钮（那是 DSH 聊天侧的能力）。
- 未做 SVG 导出/分享链接/自定义题目命名；如需要可另加。
