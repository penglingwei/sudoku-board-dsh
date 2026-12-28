/**
 * 「复制部署 Prompt」——一键把项目交给别人的 AI Agent，部署到他们自己的 GitHub Pages / 本地（续十九）。
 *
 * 2026-12-28 晚 18:56 用户：「看看有没有地方加一个按钮啊，就是一键 prompt 复制，然后让他们能把这个项目
 * 直接拉到他们用的 Agent 部署到本地，其实就是他们也能有自己的 GitHub Pages，然后用在自己的那个页面上
 * 玩数独嘛，就是这样子」。
 *
 * 纯函数、无 DOM/网络依赖：web/src/app.js 的复制按钮、帮助里的预览、单测与探针共用同一份文本。
 * 仓库 / 地址改了只改这里。
 */
export const DEPLOY_REPO = 'penglingwei/sudoku-board-dsh'
export const DEPLOY_SITE = 'https://penglingwei.github.io/sudoku-board-dsh/'
export const DEPLOY_PROMPT_VERSION = 1

/**
 * 给 AI 编程 Agent（Claude Code / Codex / DeepSeek Harness / Cursor…）的部署提示词。
 * 目标：把公开仓库 fork 到用户自己账号 → Actions 构建并发布 gh-pages → 开 Pages → 验证；
 * 或者只在本机跑。Agent 可以直接照着执行 gh 命令；不修改原仓库、不需要密钥。
 */
export function buildDeployPrompt(opts = {}) {
  const repo = String(opts.repo || DEPLOY_REPO).replace(/^\/+|\/+$/g, '')
  const site = String(opts.site || (repo === DEPLOY_REPO ? DEPLOY_SITE : 'https://<我的GitHub用户名>.github.io/<仓库名>/')).replace(/\/+$/, '/')
  const name = repo.split('/').pop()
  return [
    '你是一个 AI 编程 Agent。请帮我把开源项目「数独看板」部署到我自己的 GitHub Pages（或先在本机跑起来），让我能在自己的页面上玩数独。不要修改原仓库，也不要提交任何密钥。',
    '',
    `项目：https://github.com/${repo}（公开仓库；纯静态页，构建只需要 Node 22+，没有后端/数据库/环境变量）`,
    `目标页面：https://<我的GitHub用户名>.github.io/${name}/ （仓库改名后，地址里的仓库名跟着变）`,
    '',
    '先运行 `gh auth status` 确认已登录；没登录就停下来告诉我先执行 `gh auth login`。然后按顺序做（能自动就自动）：',
    `1. 记下我的用户名：OWNER=$(gh api user --jq .login)`,
    `2. Fork 到我的账号并克隆到本地（默认分支 main）：gh repo fork ${repo} --clone --default-branch-only`,
    `3. 在我 fork 的 ${name} 仓库里启用 Actions 并允许工作流写权限（部署脚本要用 GITHUB_TOKEN 推 gh-pages 分支）：`,
    `   gh api -X PUT repos/$OWNER/${name}/actions/permissions -F enabled=true`,
    `   gh api -X PUT repos/$OWNER/${name}/actions/permissions/workflow -F default_workflow_permissions=write`,
    '4. 手动触发部署工作流并等它成功（它会把 web/dist 发布到 gh-pages 分支）：',
    `   gh workflow run deploy-web.yml --repo $OWNER/${name} --ref main`,
    `   gh run list --repo $OWNER/${name} --workflow deploy-web.yml --limit 1`,
    '   如果提示工作流被禁用，先运行 `gh workflow enable deploy-web.yml --repo $OWNER/' + name + '` 再重试；也可以用 `gh run watch` 等它跑完。',
    '5. 启用 GitHub Pages，源选 gh-pages 分支的 / 目录：',
    `   gh api -X POST repos/$OWNER/${name}/pages -f 'source[branch]=gh-pages' -f 'source[path]=/'`,
    '   若提示 Pages 已存在，改用 `gh api -X PATCH` 带同样的字段。',
    `6. 等 Pages 构建完成（\`gh api repos/$OWNER/${name}/pages --jq .status\` 变成 built），打开并验证 https://$OWNER.github.io/${name}/ 和 https://$OWNER.github.io/${name}/v2/ 都能进、能下数独，然后把最终地址发给我。`,
    '',
    '如果我只想先在本地玩（不部署 GitHub Pages）：',
    `   git clone https://github.com/${repo}.git && cd ${name}/web`,
    '   npm ci && npm run build',
    '   python3 -m http.server -d dist 8080',
    '   然后打开 http://localhost:8080/ （/v2/ 也有）并告诉我本地地址。',
    '',
    '注意：只在「我自己的 fork」里操作，不要直接改原仓库；遇到登录/权限/Pages 套餐限制（比如私有仓库不能开 Pages，或账号没开 Pages）就停下来告诉我需要做什么；完成后把「我的 GitHub Pages 地址（或本地地址）」和「还差哪一步」讲清楚。',
  ].join('\n')
}
