# 首页右上角 GitHub 仓库链接 — Before / After 证据（2026-12-27 晚（续五））

用户 17:48 UTC：「加一个 GitHub 的仓库链接，就是标准的，比如说右上角啊什么的有一个 GitHub 的 icon，对不对？就是标准的 GitHub Pages」。

- **Before** = 线上旧构建 `33d9bf3dd095`：顶栏最右是「导入题目」，无 GitHub 入口（`document.querySelector('[data-web-github-link]') === null`）；手机顶栏第二行 随机/记录/状态/导入。
- **After** = 本 PR 构建 `667efe7f0810-dirty`：顶栏最右新增标准 **GitHub octocat 图标**按钮：
  - `<a class="gh-link" data-web-github-link href="https://github.com/penglingwei/sudoku-board-dsh" target="_blank" rel="noopener noreferrer" aria-label="GitHub 仓库：penglingwei/sudoku-board-dsh">` + 内联 octocat SVG（currentColor，20px）；
  - 桌面：38×38 圆角 11，位于顶栏右端（`right=1260, vw=1280` → 右缘 20px；`top=11`；始终第一行右上角）；手机 390：44×44，第二行最右（`right=378, top=60`；顶栏仍 94px 两行，无横向溢出 `scrollWidth=390`）；hover accent、`:focus-visible` 2px accent 环、深色主题、`aria-label`/`title` 含仓库名；
  - 测试开发页 `/test/` 顶栏同样有该图标（`[data-dev-github]`，← 返回数独 旁，点击新标签打开仓库）。
- 证据：`github-link-before-after.png`（桌面顶栏右端局部 x820–1280 + 手机顶栏 0–112，红框标出 After 新增图标）；原图 `before/main-desktop-before.png`、`before/main-mobile-before.png`、`after/main-desktop-after.png`、`after/main-mobile-after.png`；`before/results.json`、`after/results.json`（真实 Chrome CDP 截图 + DOM 几何）。
- 数据：Before `gh=null`（桌面/手机）；After 桌面 `{href, right:1260, top:11, w:38, h:38, vw:1280}`、手机 `{right:378, top:60, w:44, h:44, vw:390}`。
- 验证：闭环 `testdev` 断言首页图标存在/右上角（右缘 60px 内、`top<40`、≥36×36）/href/target=_blank/rel=noopener/aria-label 含仓库名；`ui-check` classic 83/83 重跑通过（顶栏布局不回归）。

## 线上验证（2026-12-27 晚，PR #34）

- 合并 PR #34 → deploy run `52093710786` 成功 → gh-pages `d72d537e`；线上 `0af7b2d01aad`。
- 线上实测：桌面 GitHub 图标 `right=1260, top=11, 38×38, vw=1280`；手机 `right=378, top=60, 44×44, vw=390`；`href=https://github.com/penglingwei/sudoku-board-dsh`；截图 `live-after/main-desktop-live-after.png`、`live-after/main-mobile-live-after.png`、`live-after/results.json`。
