// 续十九（2026-12-28 晚 18:56）：「复制部署 Prompt」纯函数单测（web/src/deploy-prompt.js）。
import assert from 'node:assert/strict'
import { buildDeployPrompt, DEPLOY_REPO, DEPLOY_SITE, DEPLOY_PROMPT_VERSION } from '../src/deploy-prompt.js'

assert.equal(DEPLOY_REPO, 'penglingwei/sudoku-board-dsh')
assert.equal(DEPLOY_SITE, 'https://penglingwei.github.io/sudoku-board-dsh/')
assert.equal(DEPLOY_PROMPT_VERSION, 1)

const p = buildDeployPrompt()
const must = [
  'AI 编程 Agent',
  'https://github.com/penglingwei/sudoku-board-dsh',
  'https://<我的GitHub用户名>.github.io/sudoku-board-dsh/',
  'gh auth status',
  'gh auth login',
  'OWNER=$(gh api user --jq .login)',
  'gh repo fork penglingwei/sudoku-board-dsh --clone --default-branch-only',
  'actions/permissions -F enabled=true',
  'default_workflow_permissions=write',
  'gh workflow run deploy-web.yml',
  'gh-pages',
  'source[branch]=gh-pages',
  'gh api repos/$OWNER/sudoku-board-dsh/pages --jq .status',
  'https://$OWNER.github.io/sudoku-board-dsh/',
  'https://$OWNER.github.io/sudoku-board-dsh/v2/',
  'npm ci && npm run build',
  'python3 -m http.server -d dist 8080',
  'http://localhost:8080/',
  '不要直接改原仓库',
  '不要修改原仓库',
  '不要提交任何密钥',
  '私有仓库不能开 Pages',
  '还差哪一步',
]
for (const s of must) assert.ok(p.includes(s), 'prompt missing: ' + s)
assert.ok(p.includes('目标页面'), 'prompt names the target page')
assert.ok(p.includes('如果我只想先在本地玩'), 'prompt has the local-only fallback')
// ordering: fork → actions perms → workflow → pages → verify (agent can follow top to bottom)
const order = ['gh repo fork', 'default_workflow_permissions=write', 'gh workflow run deploy-web.yml', 'source[branch]=gh-pages', '变成 built']
for (let i = 1; i < order.length; i += 1) assert.ok(p.indexOf(order[i - 1]) < p.indexOf(order[i]), order[i - 1] + ' should precede ' + order[i])
assert.equal(buildDeployPrompt(), p, 'deterministic')
assert.ok(!/undefined|\[object |NaN/.test(p), 'no JS artefacts in prompt')
assert.ok(p.length > 900 && p.length < 3000, 'prompt length reasonable: ' + p.length)
assert.equal(p.split('\n').length, 27, '27 lines (preview fits the textarea)')

// optional overrides (fork under another repo name / site) keep the same structure
const alt = buildDeployPrompt({ repo: 'alice/my-sudoku' })
assert.ok(alt.includes('https://github.com/alice/my-sudoku'))
assert.ok(alt.includes('gh repo fork alice/my-sudoku --clone --default-branch-only'))
assert.ok(alt.includes('https://<我的GitHub用户名>.github.io/my-sudoku/'))
assert.ok(!alt.includes('penglingwei/sudoku-board-dsh'), 'override drops the original repo')
assert.ok(alt.includes('gh-pages') && alt.includes('npm ci && npm run build'))

console.log('web deploy-prompt: prompt content / order / overrides OK (v' + DEPLOY_PROMPT_VERSION + ', ' + p.length + ' chars, ' + p.split('\n').length + ' lines)')
