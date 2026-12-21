/**
 * sudoku-board — Host half.
 *
 * The card is rendered and edited on the Client from the JSON inside the
 * `sudoku-board` Markdown fence. The Host half receives the edited board
 * snapshots posted when the user clicks one of the card's tag buttons
 * (记录 / 分析 / 提示) and stores them for the agent under
 * `~/.dsh/state/sudoku-board/`:
 *
 *   snapshots/<stateId>.json   one snapshot per edited board (stateId is the
 *                              content hash shown in the tag)
 *   latest.json                the most recent snapshot
 *   history.jsonl              append-only log of tag clicks
 *
 * It also registers the `sudoku_board` tool (read snapshots/live references and
 * apply vibe ops) and a system-prompt guide so a tag like `@MaEw#1a2b3c4d:analyze`
 * resolves to the right board, and a selection quote `[cells@Mefr#stateId]` resolves
 * to the exact board + selection saved by the card.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyOpsToState } from './lib/vibe-ops.mjs'

export const inject = ['tools', 'webServer']

const PREFIX = '/sudoku-board'
const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url))
const STATE_DIR = process.env.SUDOKU_BOARD_STATE_DIR || join(homedir(), '.dsh', 'state', 'sudoku-board')
const SNAPSHOT_DIR = join(STATE_DIR, 'snapshots')
const LATEST_FILE = join(STATE_DIR, 'latest.json')
const HISTORY_FILE = join(STATE_DIR, 'history.jsonl')
const CURRENT_CARD_FILE = join(STATE_DIR, 'current-card.json')
const SIDEBAR_FILE = join(STATE_DIR, 'sidebar.json')
const SEED_CARD_FILE = join(PLUGIN_DIR, 'seed', 'current-board.json')
const REFERENCE_DIR = join(PLUGIN_DIR, 'reference')
const BACKTRACK_FILE = join(STATE_DIR, 'backtrack.json')
const VIBE_REF_DIR = join(STATE_DIR, 'references')
const LIVE_FILE = join(STATE_DIR, 'live.json')
const VIBE_LOG_FILE = join(STATE_DIR, 'vibe-log.jsonl')
const REFERENCE_LIMIT = 200
const BACKTRACK_PURPOSES = ['record', 'analyze', 'hint']
const PURPOSES = ['record', 'analyze', 'hint']
const PURPOSE_LABEL = { record: '记录', analyze: '分析', hint: '提示' }
const MAX_BODY = 1_000_000

const GUIDE = `## Sudoku board card editor (sudoku-board)

\`sudoku-board\` cards in chat are editable. The user can focus/hover a card to reveal a compact toolbar (options row above function tabs; default tool is 候选; fill digits, toggle candidates; both families offer 高亮 H / 链 L / 候选色 K; chaos boards also offer 9 colours + 边界; classic boards offer 填数/候选/着色/高亮/链/候选色, no 边界), then click one of three tag buttons: 记录 / 分析 / 提示. Clicking saves the **edited** board as a snapshot on the Host and inserts a tag \`@<id>#<stateId>:<purpose>\` into the composer (\`purpose\` = \`record\` | \`analyze\` | \`hint\`). The \`stateId\` is a hash of the edited marks and the displayed tag updates as the user edits. Tool shortcuts: Q 填数 / W 候选 / E 颜色(经典: 着色) / R 边界 (chaos only) / H 高亮 / L 链 / K 候选色. A 多选 toggle (button in the toolbar info row) turns on tap-to-toggle multi-selection and drag-rectangle selection; Ctrl/Cmd+click and Shift+click rectangle also multi-select, and long-press enters 多选 on touch. Filling a digit **always auto-cleans** that digit from peer candidates (classic: row/column/3×3 box; chaos: row/column/same-colour region group) in the same action. Highlight has ONE shared state (0 / 1–9 / 'xy'): clicking a filled cell sets it to that digit exactly like clicking the matching 高亮 digit button (the 高亮 tab button shows pressed); clicking an empty cell clears digit highlight (XY stays), 清除/0 clears both; XY (11th 高亮 option / key X) highlights unfilled cells whose current candidate count is exactly 2 (tint + ring + both candidate glyphs accent).

### Two card families — inspect \`variant\` / \`givens\` / \`clues\` first

- **Chaos construction** (e.g. \`MaEw\`): irregular regions are unknown and must be discovered; 9-colour fills + canonical region borders are rule annotations; outer clue sums live in \`clues\` (including \`second\` layer); tools 填数/候选/颜色/边界/高亮/链/候选色; \`reference/MaEw.json\` (regions + clue sums, no solution) drives validation.
- **Classic Sudoku** (\`"variant":"classic"\`, e.g. \`Mefr\`): fixed 3×3 boxes are drawn automatically; \`givens\` are **locked/read-only** (bold, \`data-sb-given\`; a given's digit also appears in snapshot \`values\`, is never in \`newCells\`, and cannot be filled/cleared/candidate-toggled); tools 填数/候选/着色/高亮/链/候选色 (no 边界; shortcuts Q/W/E/H/L/K; R is ignored), and **classic 着色 colours are free annotations, ignored as rule claims**; outer clues may be absent (\`clues:null\` → compact no-clue board); \`reference/Mefr.json\` provides 3×3 regions + givens (no solution).
- A classic card can be authored as \`{"id":"Mefr","variant":"classic","title":"…","givens":{"r1c1":5,…}}\` plus optional \`values\` (user fills) / \`candidates\` / \`links\` / \`candColors\`. Snapshots, current-card and sidebar live state carry \`variant\` and \`givens\` when present.

### Annotation layers (not part of \`stateId\`)

- **高亮** (highlight): view-only, not saved in snapshots; ONE shared state (\`highlightDigit\`: 0 off / 1–9 digit / 'xy' bivalue). Clicking a filled cell = clicking that digit's 高亮 button (same state; the 高亮 button shows pressed; re-clicking filled cells switches; filling/clearing the selected cell follows); clicking an empty cell clears a digit highlight but keeps XY (a pattern view for cells with exactly 2 candidates: tint + accent ring + both candidate glyphs accent); clicking a filled cell switches XY to that digit; 清除/0 clears highlight + selection; \`XY\` button or key \`X\` toggles XY.
- **链 \`links\`**: candidate-to-candidate links drawn with 链 (L) by clicking **candidate glyphs** (the same hit targets as 候选色; no need to pre-select a digit). Endpoints are candidate cells, e.g. \`r1c4:3\`: either two different candidates in the **same cell** or the **same digit** in two peer cells. The toolbar offers explicit **强链 / 弱链 / 自动 / 清除** buttons: strong = bivalue cell (that cell has exactly 2 candidates) OR same-digit conjugate pair in a shared row/column/3×3 box (complete colour group in chaos); weak = any two candidates in the same cell OR same-digit peers. 自动 (default) picks strong if the pair is strong, else weak; explicit 强链 is rejected with an explanation when the pair is not logically strong (weak on a strong pair is allowed). Visuals: strong = solid blue thick line, weak = dashed orange; the first endpoint gets a blue source ring; clicking the source again cancels; 0/清除 clears all links; an unrelated second candidate simply moves the source there for starting a new chain. Stored in snapshots/current-card/live as \`links: [{from:{cell,digit}, to:{cell,digit}, kind:"strong"|"weak"}]\` (different digits only when from.cell === to.cell). Links are annotations, **not** rule claims, and do not change \`stateId\`; stale links whose endpoint candidate is removed/filled are pruned automatically.
- **候选色 \`candColors\`**: per-candidate colours for colouring chains, stored as \`candColors: {r1c2: {"4": "red"}}\` using the standard colour names (blue, magenta, green, orange, yellow, red, purple, grey, lime). Per-candidate colours are annotations, are ignored for rule validity, and do not change \`stateId\`; they are pruned when the candidate is removed.
- On \`:analyze\`, do not report link/candidate-colour annotations as errors; you may validate claimed links (strong = bivalue cell or conjugate pair, weak = same-cell pair or same-digit peers) and candidate colours only as annotations. Remember fill auto-clean removes only the filled digit from peers, so stale candidates can still come from a pasted card/old snapshot or manually added candidates — keep checking stale/impossible candidates. On \`:hint\`, links and candidate colours can be used to understand the user's chain work; do not reveal the solution.

## Vibe sudoku (Mefr demo): selection quote → read reference → verify → apply → new board card

**Input protocol.** When the user multi-selects 2+ cells on the latest card (or pinned view), the card automatically inserts an atomic quote into the composer and saves the **exact board + selection** on the Host: \`POST /sudoku-board/reference\` → \`~/.dsh/state/sudoku-board/references/<stateId>.json\` (not in history/backtrack). The composer then shows something like:
\`> [r3c1,r3c2,r3c3@Mefr#<stateId>]\`
followed by the user's own words, e.g. \`使用三剑鱼、组成了三数对（排除其它格子候选数）\`. The tag is **not** sent automatically; the user sends it. Treat \`[cells@<puzzle>#<stateId>]\` as a **vibe reference**: the cells are the user's selection and the stateId pins the exact board they selected on. It may arrive as a Markdown blockquote (\`> [...]\`); strip \`> \` when parsing. Existing \`@<puzzle>#<stateId>:record|analyze|hint\` snapshots keep their old meaning.

**Reading.** With a selection quote, call \`sudoku_board({action:"reference", id:"<stateId>"})\` (accepts the stateId or the whole tag) to get \`selection\` + \`state\`; **do not** substitute the right-sidebar live state or an older snapshot. If there is no quote, call \`sudoku_board({action:"current"})\` for the latest card/sidebar state (the latest card syncs one-way to \`/sudoku-board/live\`; sidebar keeps using \`sidebar\`). If a reference is missing, tell the user to re-select the cells (or re-open the card) instead of guessing the board.

**Vibe vs. proof.** \`vibe proof\` has a kernel that decides a formal step; here the user's **instruction** and a **derived deduction** are different:
- A direct instruction ("填 r5c9=5", "把所选格的候选 3 删掉", "把选出这 3 格染绿", "画一条强链…") → apply it with \`apply\`; hard validation (givens locked, values 1–9, duplicate values in row/column/3×3 box, valid cells/colours/links) still applies; stale candidates are warnings, not blockers.
- A **technique/derivation** (e.g. "使用三剑鱼、组成了三数对（排除其它格子候选数）") → first verify it against the **current** candidates (technique names are user vocabulary; never trust the name alone; e.g. check the fish/triple cells actually restrict the digit as claimed). For named sudoku.coach techniques run the local deterministic script first: \`node dsh/plugins/sudoku-board/scripts/techniques.mjs match --text "<full user message including the quote>" --json\` — it loads the quoted reference, resolves 中文/English names (三剑鱼→Swordfish, 三数对→Naked Triple, X-Wing/X翼（二阶鱼）, 剑鱼（三阶鱼）, 摩天楼结构, Y翼/XY-Wing, W翼, BUG+1 …), verifies them on the current candidates and returns \`{matched, matchedTechniques, unmatchedTechniques, unsupportedTechniques, eliminations, placements, patternCells, ops, explanation, warnings}\`. If it does not hold, explain which cell/unit/candidate breaks it and make **no** board change. If it holds and returns non-empty \`ops\`, call \`apply\` with the returned ops / eliminations (and optionally \`candColor\` to mark the pattern cells) and cite the reason briefly. **If \`matched:true\` but \`inert:true\` (or \`ops\` is empty), the selected cells do form a valid pattern but there is nothing to eliminate/place (e.g. a closed naked triple whose units have no other candidates): reply that the technique holds, state which units/other cells have no candidates to remove, and make NO board change — do not call apply and do not invent eliminations.** This is different from \`matched:false\` (the named pattern does not hold). For catalog-only names (AIC, 3D Medusa, WXYZ-Wing, Empty Rectangle, UR type 3–5, forcing chains) the script returns \`unsupportedTechniques\` → verify manually or fall back to the model. Selection is authoritative: a pattern that exists elsewhere but not on the selected cells is reported as \`matched:false\` with \`foundElsewhere\`.
- Do not silently change the board for a question ("为什么/怎么推/下一步/能不能"); hints/explanations are text only unless the user asks you to act. A hypothesis ("假设这格是 3") is P0 read-only reasoning — do not write it into the board; offer to test it if the user wants.
- Never reveal the complete solution or unfilled digits beyond the specific step/technique/eliminations asked for. Keep "下一步/提示" to one logical step.

**Applying.** Call \`sudoku_board({action:"apply", base:"<stateId from the quote or current>", ops:[...], meta:{intent, technique, selection, label}})\`.
- \`ops\` (non-empty array; every op is validated before anything is written):
  - \`{op:"fill", cell:"r5c9", digit:5}\` — fills; auto-removes that digit from peer candidates (classic row/column/3×3 box; chaos row/column/same-colour region group).
  - \`{op:"candidate", cell, digit, on:true|false}\` — add/remove one candidate (cannot add to a filled cell; clear it first).
  - \`{op:"addCandidates"|"removeCandidates", cells:[...], digits:[...]}\` — bulk; \`removeCandidates\` is what technique eliminations use.
  - \`{op:"clearCell", cells:[...]}\` — clears values + candidates of non-given cells.
  - \`{op:"autoCandidates", mode:"fill"|"replace"}\` — deterministic legal candidates from placed digits; \`replace\` overwrites manual candidates (mention it if used).
  - \`{op:"cleanCandidates"}\` — drop candidates that conflict with placed digits / sit on filled cells.
  - \`{op:"color", cells, color:"green"|""}\` — cell fill colour (classic: free annotation; chaos: rule annotation), names: blue/magenta/green/orange/yellow/red/purple/grey/lime, \`""\` clears.
  - \`{op:"candColor", cell, digit, color:"red"|""}\` — per-candidate colour; candidate must exist.
  - \`{op:"link", from:{cell,digit}, to:{cell,digit}, kind:"auto"|"strong"|"weak"}\` — candidate link (same cell two digits, or same digit in peer cells); \`auto\` picks strong iff bivalue cell / conjugate pair; explicit \`strong\` is rejected with a reason when not strong; \`clearLinks\` / \`clearCandColors\` clear.
  - \`{op:"restore"}\` — with \`base\` = the previous state's stateId, restores that board (undo); see \`undoStateId\` in the result.
- \`meta\` is for provenance (e.g. \`{intent:"eliminate", technique:"swordfish", selection:["r3c1","r3c2","r3c3"], label:"三剑鱼/三数对"}\`); it does not affect validation.
- Result: \`{ok, changed, stateId, tag, undoStateId, diff, changes, warnings, errors, card, cardFence}\`. If \`ok:false\` → nothing was written; explain the errors (e.g. duplicate digit / locked given / invalid op) and do not retry with a hand-made card. If \`warnings\` mention stale candidates or pre-existing board issues, mention them briefly. If \`changed:false\`, no card is returned; answer in text.
- **Output form** when \`changed:true\`: short reason + **\`cardFence\` verbatim** (a \`sudoku-board\` fence for the new state; it becomes the latest card; old cards stay in history; never hand-write the 81-cell JSON). The new card's stateId/tag is computed by the Client from the card, matching \`stateId\` in the result. User continues editing/selecting on the new card. The Host also mirrors the new state into \`current-card.json\`, sidebar live and \`/live\`, so the right sidebar shows it after refresh.
- **Undo**: to undo the last vibe change, call \`apply\` with \`base\` = \`undoStateId\` from the previous result and \`ops:[{"op":"restore"}]\` (or \`base\` = the old stateId from the quote); it returns the restored card. A plain "撤销/回到上一步" from the user right after an apply should use this. Existing \`backtrack\` still scans only record/analyze/hint tag snapshots (vibe states are not tag snapshots) — if the user asks to go back to a saved tag, use backtrack as before.
- **P0 fast-think boundary**: only the main model handles vibe turns; there is no automatic fast path/self-evolution yet. If a user asks to "remember/fix this as fast thinking", say it is on the roadmap (trace collection is not enabled in this demo). Do not claim a fast path handled the turn. The technique script (\`lib/techniques.mjs\` + \`scripts/techniques.mjs\`, catalog in \`lib/techniques-catalog.mjs\`) is the deterministic local layer available now and the execution layer future fast-think will call; it does not intercept turns by itself.
- Worked example: user selects r3c1,r3c2,r3c3, quote \`[r3c1,r3c2,r3c3@Mefr#<id>]\` + "使用三剑鱼、组成了三数对（排除其它格子候选数）" → \`reference\` → verify candidates → if valid \`apply\` with \`removeCandidates\` for the true eliminations + optional \`candColor\` on pattern cells → reply "三剑鱼成立：…；排除 r2c4:5、r5c5:5" + \`cardFence\`. If not valid → "不成立：…（例如列/宫还多一个候选位置）" and no card.

## Technique script for fast-think (sudoku.coach catalog)

\`lib/techniques.mjs\` (pure ESM, no deps) + CLI \`scripts/techniques.mjs\` implement the sudoku.coach tutorial techniques with official English + 简体中文 names and aliases (catalog: \`lib/techniques-catalog.mjs\`; docs: \`docs/sudoku-coach-techniques.md\`). Commands:

- \`node scripts/techniques.mjs list [--text <query>] [--json]\` / \`show <name>\` — browse 47 techniques with EN/中文 names, aliases, tier, tutorial URL, detector status.
- \`node scripts/techniques.mjs resolve "<sentence>" [--json]\` — which technique names/aliases occur in a vibe sentence (longest match; generic "排除" is not 排除法).
- \`node scripts/techniques.mjs match --text "<message>" [--ref <stateId> | --state <file|-> | --current] [--selection ...] --json\` — fast-think entry point. A quote \`[cells@Puzzle#stateId]\` in --text auto-loads \`references/<stateId>.json\` and its selection; it returns matched/unmatched/unsupported techniques, eliminations, placements, patternCells, \`ops\` (ready for \`apply\`), explanation and warnings. Selection is authoritative (best-covering patterns only; an instance elsewhere → \`matched:false\` + \`foundElsewhere\`). \`inert:true\` means the selected cells form a valid pattern with nothing to eliminate/place → \`matched:true\`, \`ops:[]\`; explain it holds but is closed and make no board change. Without a selection / in \`find\`, inert patterns are not reported (only active patterns); \`ops\` is empty when nothing matched.
- \`node scripts/techniques.mjs detect <name> --ref <stateId> --json\` — run one technique (all matches or selection-filtered).
- \`node scripts/techniques.mjs find --ref <stateId> --json\` — run every implemented detector (hints/overview; not a full solver).

Implemented detectors: last-digit, hidden/naked single (+ hidden-single box/line), hidden/naked pair/triple/quad, hidden-groups, locked candidates (pointing/claiming), X-Wing / Swordfish / Jellyfish, Finned/Sashimi X-Wing/Swordfish/Jellyfish, Skyscraper, Two-String-Kite, Crane, Simple Coloring, X-Chain, XY-Chain, Y-Wing (XY-Wing), XYZ-Wing, W-Wing, Unique Rectangle Type 1/2 (+ generic), BUG+1. Catalog-only (resolved by name, no deterministic detector yet → \`unsupportedTechniques\`, fall back to model/manual): Empty Rectangle, WXYZ-Wing, UR type 3–5, 3D Medusa, AIC, Forcing Chains/Nets, Nishio, Disjoint Groups. Classic 9×9 only; chaos boards are rejected with a clear reason. Candidate marks are preserved as-is; stale candidates are reported as warnings (\`--clean\` removes them). \`--auto missing|all|none\` controls filling missing candidate marks (default: fill missing cells with legal candidates).

Example (real card): \`match --text "> [r4c8,r5c8@Mefr#369e2254] 使用三剑鱼、组成了三数对（排除其它格子候选数）" --json\` → matched Naked Triple (\`显性三数组\`: r4c8,r5c8,r6c8 = [1,8,9]) → eliminates r1c8:8, r1c8:9, r2c8:9, r8c8:9; Swordfish (\`剑鱼（三阶鱼）\`) is reported unmatched. Only apply the matched technique's ops and say which named technique did not hold.

## Right sidebar "数独" (same interactive editor)

The right-sidebar tab (title **数独**, formerly "数独 · MaEw") is the **same interactive \`sudoku-board\` editor** — NOT the old sudoku.coach website mirror and no \`sudoku_live\` tool. It starts from the Host's current card (\`GET /sudoku-board/current-card\`: \`~/.dsh/state/sudoku-board/current-card.json\`, else newest snapshot converted, else plugin seed) and auto-syncs its live marks to \`~/.dsh/state/sudoku-board/sidebar.json\` (per-session \`sidebar-<sessionId>.json\`; heartbeat while open). Its 记录/分析/提示 buttons save snapshots and insert the same tags into the composer.

- **No card tag in the user's message, but they ask about their current board / where they are stuck / what to do next**: call \`sudoku_board({"action":"sidebar"})\` first (files fallback: \`sidebar.json\`, \`sidebar-<sessionId>.json\`). It returns the live \`state\` (\`values\`, \`valuesText\`, \`candidates\`, \`colors\`, \`fills\`, \`borders\`, \`links\`, \`candColors\`, \`summary\`, \`edited\`, \`originalTag\`, \`stateId\`; classic states also carry \`variant\`/\`givens\`). If no sidebar state exists yet, tell the user to open the right-sidebar tab "数独" (or edit a chat card). Say which state you reasoned from (sidebar live stateId). Do not ask the user to copy the board.
- The sidebar state is live/unconfirmed marks, not a tag snapshot; treat it as the user's current work. \`edited\` / \`originalTag\` show whether it differs from the base card.
- The sticky pinned board in chat is an **in-place editor view** of the **latest** chat card: tapping a cell opens the same toolbar inside the overlay, edits update that card's marks/tag (same state and snapshots), and the overlay's 记录/分析/提示 buttons save/insert tags without scrolling back; it is not a separate state. Only the latest card pins.

## When a user message contains a card tag

- The snapshot is the source of truth — **not** the original card fence and **not** the right-sidebar live state. Read it with \`sudoku_board({"action":"latest"})\` or \`sudoku_board({"action":"snapshot","id":"<stateId>"})\`; the same JSON is on disk at \`~/.dsh/state/sudoku-board/snapshots/<stateId>.json\`, latest at \`~/.dsh/state/sudoku-board/latest.json\`, history at \`~/.dsh/state/sudoku-board/history.jsonl\`. It contains \`values\`, \`valuesText\`, \`candidates\`, \`colors\`, \`borders\`, \`clues\`, optional annotation layers \`links\` / \`candColors\`, \`summary\`, \`edited\`, \`originalTag\`, and for classic cards \`variant\` / \`givens\`, etc. If the snapshot for the tag's \`stateId\` is missing, tell the user the snapshot wasn't received and ask them to click a tag button again; do not quietly reason from the unedited card.
- \`:record\` (记录): purely a history record. The Host has already appended it to \`history.jsonl\`; optionally update the workspace current-board files if it maintains them (e.g. \`.browser/user-state.json\`, \`.browser/current-board.json\`). Acknowledge the id, stateId/summary and what changed; do not start analyzing or hinting unless asked.
- \`:analyze\` (分析): check the user's marks for logical validity / invalid deductions. If the user states a deduction, check each step against the snapshot. Report what is valid and what is not; **do not reveal the puzzle's solution or unfilled digits**.
  - **Classic**: every given still matches \`givens\` (and none was erased); filled digits 1–9 never repeat in a row, column or 3×3 box; candidates never sit on a filled cell and never contain a digit already placed in the same row/column/3×3 box (stale/impossible); candidate sets aren't narrowed past what the current marks/box sums allow. Colour groups / borders are annotations only — do not treat them as region claims or report them as errors.
  - **Chaos (MaEw)**: check digit duplicates in rows, columns and regions; digits contradicting the 40 outer clue sums (including second-layer clues when fully determined); candidates that include an already-placed peer digit (row/column/region/same colour group) or other impossible candidates; borders that are not canonical region boundaries; colour groups crossing regions or exceeding 9 cells. Use \`reference/MaEw.json\` for canonical regions + clue sums.
- \`:hint\` (提示): derive the next logical step from the snapshot's current marks, using the workspace rules/solver (the \`sudoku-coach\` skill and solver files). Classic → standard Sudoku rules (rows/columns/3×3 boxes/givens); chaos → rules + clues + discovered regions. Give a short hint or one next deduction; do not read out the stored solution. Say which tag/stateId you reasoned from.

## 回溯 — return to the most recent error-free board

When the user says something like **"回到之前没错误的盘面" / "回溯" / "回到上一个正确的盘面" / "退回到没出错的时候"** (go back to a previous error-free board): call \`sudoku_board({"action":"backtrack"})\` directly. The Host picks the **current puzzle** (newly written current-card → else newest tag snapshot's puzzle → else sidebar seed) and scans only that puzzle's tag snapshots of types \`record\` / \`analyze\` / \`hint\` (from \`history.jsonl\` / \`snapshots/\`, newest first), validates each board for errors, picks the **most recent error-free** snapshot, and restores it as the live board: it rewrites \`current-card.json\` + the right-sidebar live state (\`sidebar.json\` / \`sidebar-<sessionId>.json\`) so the sidebar loads that board after a page refresh. Newer broken tags are skipped and reported with their errors; the restore does not use the API solution. Classic validation checks givens unchanged + row/column/3×3 box duplicates + stale candidates (ignores colour/border annotations); chaos validation adds clue sums, canonical region borders and colour groups. Snapshots of other puzzles are never auto-selected.

- If the user message contains a **specific tag** and asks to return to that board ("能回到这个盘面吗？ @MaEw#<stateId>:record"), call \`sudoku_board({"action":"backtrack","id":"<tag>"})\`; it validates that snapshot (of that tag's puzzle) and refuses to restore it if it has errors.
- Use \`"dryRun":"true"\` to only inspect which tag would be chosen and why others are skipped, without restoring.
- Report: the chosen tag/ref, stateId, summary (e.g. 12/81 · 28 candidates · 24 borders), which newer tags were skipped and why (short), and that the user should **refresh the page** so the open right-sidebar editor reloads the restored \`current-card\` (old open tabs keep heartbeating their previous state). Do not use the current sidebar state as the source for a backtrack if it is broken; the Host already picks the latest error-free saved tag.
- Only do this when the user asks to go back / backtrack; do not silently roll back on ordinary analysis or hint turns.`

function sendJson(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(value))
}

function sameOrigin(req) {
  const headers = req.headers || {}
  const origin = headers.origin
  if (origin) {
    try { return new URL(origin).host === headers.host } catch { return false }
  }
  const site = headers['sec-fetch-site']
  if (site) return site === 'same-origin' || site === 'same-site'
  return true
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy(); return }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function ensureDir(dir) {
  try { mkdirSync(dir, { recursive: true }); return true } catch { return false }
}

function normalizeStateId(raw) {
  const text = String(raw || '').trim()
  const m = /#([0-9a-f]{8})(?::(record|analyze|hint))?$/.exec(text)
  if (m) return m[1]
  if (/^[0-9a-f]{8}$/.test(text)) return text
  return ''
}

function readJson(file) {
  try {
    const value = JSON.parse(readFileSync(file, 'utf8'))
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

function listSnapshots() {
  try {
    return readdirSync(SNAPSHOT_DIR)
      .filter((name) => /^[0-9a-f]{8}\.json$/.test(name))
      .map((name) => name.slice(0, 8))
  } catch {
    return []
  }
}

function loadSnapshot(stateId) {
  return readJson(join(SNAPSHOT_DIR, stateId + '.json'))
}

function loadLatest() {
  const latest = readJson(LATEST_FILE)
  if (latest) return latest
  // latest.json missing: pick the most recently modified snapshot file.
  let best = null
  let bestTime = -1
  for (const id of listSnapshots()) {
    const record = loadSnapshot(id)
    if (!record) continue
    const time = Date.parse(record.receivedAt || record.savedAt || '') || 0
    if (time > bestTime) { best = record; bestTime = time }
  }
  return best
}

function loadHistory(limit) {
  let lines = []
  try { lines = readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean) } catch { return [] }
  const out = []
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i -= 1) {
    try { out.push(JSON.parse(lines[i])) } catch { /* skip broken line */ }
  }
  return out
}

function countMarks(snapshot) {
  const count = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value).length : 0)
  return {
    filled: count(snapshot.values),
    candidateCells: count(snapshot.candidates),
    colorCells: count(snapshot.colors),
    borders: Array.isArray(snapshot.borders) ? snapshot.borders.length : 0,
  }
}

function safeSession(raw) {
  const text = String(raw || '').trim()
  if (text === '') return ''
  return text.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)
}

function sidebarFileFor(session) {
  const safe = safeSession(session)
  return safe ? join(STATE_DIR, 'sidebar-' + safe + '.json') : ''
}

function cellKeyOfIndex(index) {
  return 'r' + String(Math.floor(index / 9) + 1) + 'c' + String((index % 9) + 1)
}

/** Convert a saved tag snapshot back into a card spec for the sidebar seed/fallback. */
function snapshotToCard(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null
  const puzzle = typeof snapshot.puzzle === 'string' && snapshot.puzzle !== '' ? snapshot.puzzle : 'MaEw'
  const card = {
    id: puzzle,
    title: typeof snapshot.title === 'string' && snapshot.title !== '' ? snapshot.title : puzzle + ' · 当前盘面',
    subtitle: typeof snapshot.subtitle === 'string' ? snapshot.subtitle : '',
  }
  if (typeof snapshot.variant === 'string' && snapshot.variant !== '') card.variant = snapshot.variant
  const givenObj = isPlainObject(snapshot.givens) ? snapshot.givens : null
  if (givenObj && Object.keys(givenObj).length > 0) card.givens = givenObj
  if (isPlainObject(snapshot.values)) {
    if (givenObj) {
      const userValues = {}
      for (const [cell, digit] of Object.entries(snapshot.values)) if (!(cell in givenObj)) userValues[cell] = digit
      if (Object.keys(userValues).length > 0) card.values = userValues
    } else {
      card.values = snapshot.values
    }
  }
  if (Array.isArray(snapshot.newCells) && snapshot.newCells.length > 0) {
    const sourceValues = isPlainObject(snapshot.values) ? snapshot.values : {}
    const fresh = {}
    for (const cell of snapshot.newCells) {
      if (cell && !(givenObj && cell in givenObj) && sourceValues[cell] !== undefined) fresh[cell] = sourceValues[cell]
    }
    if (Object.keys(fresh).length > 0) {
      if (!card.values) card.values = {}
      for (const [cell, digit] of Object.entries(fresh)) if (!(cell in card.values)) card.values[cell] = digit
      card.new = fresh
    }
  }
  if (isPlainObject(snapshot.candidates)) card.candidates = snapshot.candidates
  if (typeof snapshot.fills === 'string' && snapshot.fills !== '') {
    const labels = snapshot.fills.replace(/[\/\n]/g, '')
    const colors = snapshot.colors && typeof snapshot.colors === 'object' ? snapshot.colors : {}
    const palette = {}
    for (let index = 0; index < Math.min(81, labels.length); index += 1) {
      const label = labels[index]
      if (!label || label === '.') continue
      const name = colors[cellKeyOfIndex(index)]
      if (!palette[label] && typeof name === 'string' && name !== '') palette[label] = name
    }
    if (labels.replace(/\./g, '') !== '') {
      card.fills = snapshot.fills
      if (Object.keys(palette).length > 0) card.palette = palette
    }
  }
  if (Array.isArray(snapshot.borders) && snapshot.borders.length > 0) card.borders = snapshot.borders.join(' ')
  if (Array.isArray(snapshot.links) && snapshot.links.length > 0) card.links = snapshot.links
  if (snapshot.candColors && typeof snapshot.candColors === 'object' && Object.keys(snapshot.candColors).length > 0) card.candColors = snapshot.candColors
  if (Array.isArray(snapshot.frames) && snapshot.frames.length > 0) {
    // Snapshot frames only keep their bounding box; restore the rectangle.
    const frames = []
    for (const frame of snapshot.frames) {
      if (!frame || !Array.isArray(frame.rows) || !Array.isArray(frame.cols)) continue
      const cells = []
      for (let r = Number(frame.rows[0]); r <= Number(frame.rows[1]); r += 1) {
        for (let c = Number(frame.cols[0]); c <= Number(frame.cols[1]); c += 1) cells.push('r' + String(r) + 'c' + String(c))
      }
      if (cells.length === 0) continue
      const entry = { cells: cells.join(','), color: frame.color || '#1055c2' }
      if (frame.inset !== undefined) entry.inset = frame.inset
      frames.push(entry)
    }
    if (frames.length > 0) card.frames = frames
  }
  if (snapshot.clues && typeof snapshot.clues === 'object') card.clues = snapshot.clues
  return card
}

/** Current base card for the right-sidebar editor: state file → newest snapshot → seed. */
function loadCurrentCard() {
  const stored = readJson(CURRENT_CARD_FILE)
  let card = null
  let source = ''
  let updatedAt = ''
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    if (stored.card && typeof stored.card === 'object') {
      card = stored.card
      updatedAt = typeof stored.updatedAt === 'string' ? stored.updatedAt : ''
    } else {
      card = stored
    }
    source = 'state'
  }
  const latest = loadLatest()
  const latestAt = latest ? Date.parse(latest.receivedAt || latest.savedAt || '') || 0 : 0
  const cardAt = updatedAt ? Date.parse(updatedAt) || 0 : 0
  if (latest && (!card || latestAt > cardAt + 1000)) {
    const converted = snapshotToCard(latest)
    if (converted) { card = converted; source = 'snapshot'; updatedAt = latest.receivedAt || latest.savedAt || '' }
  }
  if (card) return { card, source, updatedAt }
  const seed = readJson(SEED_CARD_FILE)
  if (seed && typeof seed === 'object' && !Array.isArray(seed)) return { card: seed, source: 'seed', updatedAt: '' }
  return { card: { id: 'MaEw', title: 'MaEw · 当前盘面' }, source: 'empty', updatedAt: '' }
}

function validLiveState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return 'missing state'
  if (!/^[0-9a-f]{8}$/.test(String(state.stateId || ''))) return 'state.stateId must be 8 hex chars'
  if (state.purpose !== 'live') return 'state.purpose must be "live"'
  if (!state.values || typeof state.values !== 'object' || Array.isArray(state.values)) return 'state.values missing'
  if (typeof state.valuesText !== 'string' || state.valuesText.length !== 81) return 'state.valuesText must be 81 chars'
  return ''
}

function loadSidebar(session) {
  const perSession = sidebarFileFor(session)
  if (perSession) {
    const found = readJson(perSession)
    if (found && found.state) return found
  }
  const latest = readJson(SIDEBAR_FILE)
  return latest && latest.state ? latest : null
}

function sidebarStatus() {
  const latest = readJson(SIDEBAR_FILE)
  if (!latest || !latest.state) return { present: false }
  const atMs = Date.parse(latest.at || '') || 0
  return {
    present: true,
    sessionId: typeof latest.sessionId === 'string' ? latest.sessionId : '',
    at: typeof latest.at === 'string' ? latest.at : '',
    ageMs: atMs ? Math.max(0, Date.now() - atMs) : null,
    stateId: String(latest.state.stateId || ''),
    summary: String(latest.state.summary || ''),
    edited: latest.state.edited === true,
  }
}

function saveSidebarState(body) {
  const sessionId = typeof (body && body.sessionId) === 'string' && body.sessionId !== '' ? body.sessionId.slice(0, 120) : 'sidebar'
  const state = body && body.state
  const invalid = validLiveState(state)
  if (invalid) return { status: 400, error: invalid }
  if (!ensureDir(STATE_DIR)) return { status: 500, error: 'cannot create state directory' }
  const now = new Date().toISOString()
  const record = { sessionId, at: now, state }
  const text = JSON.stringify(record, null, 2) + '\n'
  try {
    const perSession = sidebarFileFor(sessionId)
    if (perSession) writeFileSync(perSession, text)
    writeFileSync(SIDEBAR_FILE, text)
  } catch (error) {
    return { status: 500, error: 'cannot write sidebar state: ' + String(error && error.message ? error.message : error) }
  }
  return { status: 200, record }
}


/* ------------------------------------------------------------------ vibe sudoku: selection references, current live, apply */

function vibeRefFile(stateId) {
  return join(VIBE_REF_DIR, String(stateId) + '.json')
}

function normalizeSelection(raw) {
  const list = Array.isArray(raw) ? raw : []
  const cells = []
  for (const cell of list) {
    if (typeof cell === 'string' && /^r[1-9]c[1-9]$/.test(cell) && cells.indexOf(cell) === -1) cells.push(cell)
  }
  return cells.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
}

/** Accept 8 hex, a legacy @id#hex:record tag, or a vibe reference [cells@id#hex]. */
function extractStateId(raw) {
  const text = String(raw === undefined || raw === null ? '' : raw).trim()
  if (text === '') return ''
  const exact = /^[0-9a-f]{8}$/.exec(text)
  if (exact) return exact[0]
  const legacy = /#([0-9a-f]{8})(?::(?:record|analyze|hint))?$/.exec(text)
  if (legacy) return legacy[1]
  const anywhere = /#([0-9a-f]{8})(?![0-9a-f])/.exec(text)
  return anywhere ? anywhere[1] : ''
}

function saveReference(body) {
  const stateId = extractStateId(body && body.stateId)
  if (!stateId) return { status: 400, error: 'reference.stateId must be 8 lowercase hex chars' }
  const state = body && body.state
  if (!isPlainObject(state)) return { status: 400, error: 'reference.state missing' }
  if (String(state.stateId || '') !== stateId) return { status: 400, error: 'reference.state.stateId does not match' }
  const puzzle = String(body && body.puzzle || state.puzzle || '').trim()
  if (!puzzle) return { status: 400, error: 'reference.puzzle missing' }
  if (!isPlainObject(state.values)) return { status: 400, error: 'reference.state.values missing' }
  if (!ensureDir(VIBE_REF_DIR)) return { status: 500, error: 'cannot create reference directory' }
  const now = typeof (body && body.at) === 'string' && body.at ? body.at : new Date().toISOString()
  const record = {
    stateId,
    puzzle,
    selection: normalizeSelection(body && body.selection),
    sessionId: safeSession(body && body.sessionId),
    state,
    at: now,
    source: typeof (body && body.source) === 'string' && body.source ? body.source : 'selection',
  }
  try {
    writeFileSync(vibeRefFile(stateId), JSON.stringify(record, null, 2) + '\n')
  } catch (error) {
    return { status: 500, error: 'cannot write reference: ' + String(error && error.message ? error.message : error) }
  }
  pruneReferences()
  return { status: 200, record }
}

function loadReference(stateId) {
  const id = extractStateId(stateId)
  if (!id) return null
  return readJson(vibeRefFile(id))
}

function pruneReferences() {
  try {
    const names = readdirSync(VIBE_REF_DIR).filter((name) => /^[0-9a-f]{8}\.json$/.test(name))
    if (names.length <= REFERENCE_LIMIT) return
    const rows = names.map((name) => {
      const record = readJson(join(VIBE_REF_DIR, name))
      return { name, at: Date.parse(record && record.at ? record.at : '') || 0 }
    }).sort((a, b) => b.at - a.at)
    for (const row of rows.slice(REFERENCE_LIMIT)) {
      try { unlinkSync(join(VIBE_REF_DIR, row.name)) } catch { /* best effort */ }
    }
  } catch { /* best effort */ }
}

function latestReferenceForSession(session) {
  try {
    const names = readdirSync(VIBE_REF_DIR).filter((name) => /^[0-9a-f]{8}\.json$/.test(name))
    const want = safeSession(session)
    let best = null
    let bestAt = -1
    for (const name of names) {
      const record = readJson(join(VIBE_REF_DIR, name))
      if (!record || !record.state) continue
      if (want && record.sessionId && record.sessionId !== want) continue
      const at = Date.parse(record.at || '') || 0
      if (at > bestAt) { best = record; bestAt = at }
    }
    return best
  } catch {
    return null
  }
}

function liveFileFor(session) {
  const safe = safeSession(session)
  return safe ? join(STATE_DIR, 'live-' + safe + '.json') : ''
}

function loadLiveState(session) {
  const per = liveFileFor(session)
  if (per) {
    const found = readJson(per)
    if (found && found.state) return found
  }
  const latest = readJson(LIVE_FILE)
  return latest && latest.state ? latest : null
}

function saveLiveState(body) {
  const sessionId = typeof (body && body.sessionId) === 'string' && body.sessionId !== '' ? body.sessionId.slice(0, 120) : 'card'
  const state = body && body.state
  const invalid = validLiveState(state)
  if (invalid) return { status: 400, error: invalid }
  if (!ensureDir(STATE_DIR)) return { status: 500, error: 'cannot create state directory' }
  const now = new Date().toISOString()
  const record = { sessionId, at: now, source: 'card', state }
  const text = JSON.stringify(record, null, 2) + '\n'
  try {
    const per = liveFileFor(sessionId)
    if (per) writeFileSync(per, text)
    writeFileSync(LIVE_FILE, text)
  } catch (error) {
    return { status: 500, error: 'cannot write live state: ' + String(error && error.message ? error.message : error) }
  }
  return { status: 200, record }
}

/** Newest current state among: latest card live, newest selection reference, sidebar live. */
function resolveApplyBase(args, session) {
  const rawBase = args && args.base !== undefined && args.base !== null ? String(args.base).trim() : ''
  const explicit = rawBase !== '' && rawBase !== 'latest' && rawBase !== 'live' && rawBase !== 'current' ? extractStateId(rawBase) : ''
  if (explicit) {
    const ref = loadReference(explicit)
    if (ref && ref.state) return { state: ref.state, stateId: explicit, source: 'reference', selection: ref.selection || [], at: ref.at || '' }
    const snap = loadSnapshot(explicit)
    if (snap) return { state: snap, stateId: explicit, source: 'snapshot', selection: [], at: snap.receivedAt || snap.savedAt || '' }
    const live = loadLiveState(session)
    if (live && live.state && String(live.state.stateId || '') === explicit) return { state: live.state, stateId: explicit, source: 'live', selection: [], at: live.at || '' }
    const sb = loadSidebar(session)
    if (sb && sb.state && String(sb.state.stateId || '') === explicit) return { state: sb.state, stateId: explicit, source: 'sidebar', selection: [], at: sb.at || '' }
    return { error: 'no reference or snapshot for stateId ' + explicit + '; ask the user to select the cells again (or use base="current" / omit base)' }
  }
  const rows = []
  const live = loadLiveState(session)
  if (live && live.state) rows.push({ state: live.state, stateId: String(live.state.stateId || ''), source: 'live', selection: [], at: live.at || '' })
  const ref = latestReferenceForSession(session)
  if (ref && ref.state) rows.push({ state: ref.state, stateId: String(ref.stateId || ref.state.stateId || ''), source: 'reference', selection: ref.selection || [], at: ref.at || '' })
  const sb = loadSidebar(session)
  if (sb && sb.state) rows.push({ state: sb.state, stateId: String(sb.state.stateId || ''), source: 'sidebar', selection: [], at: sb.at || '' })
  if (!rows.length) return { error: 'no current board state; select cells on the latest card first (or click a tag), or pass base=<stateId>' }
  rows.sort((a, b) => (Date.parse(b.at || '') || 0) - (Date.parse(a.at || '') || 0))
  return rows[0]
}

function splitApplyErrors(baseErrors, postErrors) {
  const baseSet = new Set(Array.isArray(baseErrors) ? baseErrors : [])
  const hard = []
  const soft = []
  const preExisting = []
  for (const message of Array.isArray(postErrors) ? postErrors : []) {
    if (baseSet.has(message)) { preExisting.push(message); continue }
    if (/^(失效候选 |已填格上仍有候选 )/.test(message)) soft.push(message)
    else hard.push(message)
  }
  return { hard, soft, preExisting }
}

function writeCurrentStateMirror(state, card, session, now) {
  const liveState = buildLiveStateFromSnapshot(state, card, now)
  const safe = safeSession(session) || 'sidebar'
  const text = JSON.stringify({ sessionId: safe, at: now, state: liveState }, null, 2) + '\n'
  const liveText = JSON.stringify({ sessionId: safe, at: now, source: 'vibe', state: liveState }, null, 2) + '\n'
  const sidebarPerSession = sidebarFileFor(safe)
  const livePerSession = liveFileFor(safe)
  if (sidebarPerSession) writeFileSync(sidebarPerSession, text)
  writeFileSync(SIDEBAR_FILE, text)
  if (livePerSession) writeFileSync(livePerSession, liveText)
  writeFileSync(LIVE_FILE, liveText)
  writeFileSync(CURRENT_CARD_FILE, JSON.stringify({ updatedAt: now, card }, null, 2) + '\n')
}

function applyAction(args, session) {
  const baseInfo = resolveApplyBase(args, session)
  if (!baseInfo || baseInfo.error) return { ok: false, errors: [baseInfo && baseInfo.error ? baseInfo.error : 'no base state'], warnings: [] }
  const ops = args && args.ops
  if (!Array.isArray(ops) || ops.length === 0) return { ok: false, errors: ['ops must be a non-empty array; to undo pass base=<previous stateId> and ops:[{"op":"restore"}]'], warnings: [] }
  const now = new Date().toISOString()
  const baseState = baseInfo.state
  const baseStateId = String(baseState.stateId || baseInfo.stateId || '')
  const restore = ops.some((op) => op && typeof op === 'object' && op.op === 'restore')
  const meta = isPlainObject(args.meta) ? args.meta : {}
  const selection = normalizeSelection(Array.isArray(args.selection) ? args.selection : (Array.isArray(meta.selection) ? meta.selection : baseInfo.selection))
  const applied = applyOpsToState(baseState, ops, { now })
  if (!applied.ok) return { ok: false, errors: applied.errors || ['ops rejected'], warnings: applied.warnings || [], baseStateId, baseSource: baseInfo.source }
  const state = applied.state
  let baseValidation
  let postValidation
  try { baseValidation = validateSnapshot(baseState) } catch (error) { baseValidation = { ok: false, errors: [String(error && error.message ? error.message : error)] } }
  try { postValidation = validateSnapshot(state) } catch (error) { postValidation = { ok: false, errors: [String(error && error.message ? error.message : error)] } }
  const split = splitApplyErrors(baseValidation.errors, postValidation.errors)
  if (split.hard.length) {
    return {
      ok: false, errors: split.hard, warnings: split.soft.concat(split.preExisting.map((e) => '盘面原有问题（未由本次操作引入）: ' + e)),
      baseStateId, baseSource: baseInfo.source, changes: [],
    }
  }
  const warnings = split.soft.concat(split.preExisting.map((e) => '盘面原有问题（未由本次操作引入）: ' + e))
  const card = snapshotToCard(state)
  if (!card) return { ok: false, errors: ['cannot convert the new state to a card (title/id missing?)'], warnings }
  const wantCard = Boolean(applied.changed) || restore
  let previousStateId = baseStateId
  let previousSource = baseInfo.source
  let written = false
  if (wantCard) {
    // Keep the pre-change state addressable so an undo can restore it.
    if (!loadReference(baseStateId)) {
      saveReference({ stateId: baseStateId || state.stateId, puzzle: baseState.puzzle || state.puzzle, selection, state: baseState, sessionId: session || '', at: now, source: 'pre-vibe' })
    }
    const beforeLive = loadLiveState(session)
    if (restore && beforeLive && beforeLive.state && beforeLive.state.stateId) {
      previousStateId = String(beforeLive.state.stateId)
      previousSource = 'live'
    }
    try {
      saveReference({ stateId: state.stateId, puzzle: state.puzzle, selection, state, sessionId: session || '', at: now, source: 'vibe' })
      writeCurrentStateMirror(state, card, session, now)
      written = true
    } catch (error) {
      return { ok: false, errors: ['cannot persist new state: ' + String(error && error.message ? error.message : error)], warnings, baseStateId }
    }
  }
  try {
    appendFileSync(VIBE_LOG_FILE, JSON.stringify({
      at: now, sessionId: session || '', baseStateId, baseSource: baseInfo.source,
      stateId: state.stateId, restore, ops, meta, selection, changes: applied.changes || [], warnings,
    }) + '\n')
  } catch { /* best effort */ }
  const fence = wantCard ? '```sudoku-board\n' + JSON.stringify(card) + '\n```' : null
  return {
    ok: true,
    changed: wantCard,
    restored: restore,
    baseStateId,
    baseSource: baseInfo.source,
    stateId: state.stateId,
    tag: state.tag,
    puzzle: state.puzzle,
    summary: state.summary,
    undoStateId: previousStateId,
    undoSource: previousSource,
    card: wantCard ? card : null,
    cardFence: fence,
    diff: applied.diff,
    changes: applied.changes || [],
    warnings,
    errors: [],
    persisted: written,
    note: wantCard
      ? 'A new board card is in cardFence. Reply with a short explanation + cardFence VERBATIM (do not hand-edit it); it becomes the latest card. The old card stays in history. To undo, call apply with base=undoStateId and ops:[{"op":"restore"}].'
      : 'No board change; reply with text only. To undo a previous apply, pass base=<its baseStateId or undoStateId> and ops:[{"op":"restore"}].',
  }
}

/* ------------------------------------------------------------------ backtrack / validation */

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function validCell(cell) {
  return typeof cell === 'string' && /^r[1-9]c[1-9]$/.test(cell)
}
function cellRowCol(cell) {
  return [Number(cell[1]), Number(cell[3])]
}
function adjacentCells(a, b) {
  const [ar, ac] = cellRowCol(a)
  const [br, bc] = cellRowCol(b)
  return Math.abs(ar - br) + Math.abs(ac - bc) === 1
}

/** Puzzle reference (regions + clues) for validation; absent/unknown -> generic checks only. */
const REFERENCE_CACHE = new Map()
function referenceFor(puzzle) {
  const key = typeof puzzle === 'string' ? puzzle.trim() : ''
  if (!key || !/^[A-Za-z0-9_-]+$/.test(key)) return null
  if (REFERENCE_CACHE.has(key)) return REFERENCE_CACHE.get(key)
  let ref = null
  try {
    const raw = JSON.parse(readFileSync(join(REFERENCE_DIR, key + '.json'), 'utf8'))
    if (raw && raw.id === key && isPlainObject(raw.regions)) {
      const regionOf = new Map()
      for (const [letter, cells] of Object.entries(raw.regions)) {
        if (!Array.isArray(cells)) continue
        for (const cell of cells) if (validCell(cell)) regionOf.set(cell, letter)
      }
      ref = {
        id: key,
        variant: typeof raw.variant === 'string' ? raw.variant : '',
        clues: isPlainObject(raw.clues) ? raw.clues : null,
        givens: isPlainObject(raw.givens) ? raw.givens : null,
        regionOf,
      }
    }
  } catch { /* generic validation only */ }
  REFERENCE_CACHE.set(key, ref)
  return ref
}

function clueLine(side, index) {
  const cells = []
  if (side === 'top') for (let r = 1; r <= 9; r += 1) cells.push('r' + r + 'c' + index)
  else if (side === 'bottom') for (let r = 9; r >= 1; r -= 1) cells.push('r' + r + 'c' + index)
  else if (side === 'left') for (let c = 1; c <= 9; c += 1) cells.push('r' + index + 'c' + c)
  else for (let c = 9; c >= 1; c -= 1) cells.push('r' + index + 'c' + c)
  return cells
}

/** Split a side line into region segments following the reference region map. */
function clueSegments(ref, side, index) {
  const cells = clueLine(side, index)
  const segments = []
  let current = []
  for (let k = 0; k < cells.length; k += 1) {
    current.push(cells[k])
    const next = cells[k + 1]
    if (!next || ref.regionOf.get(cells[k]) !== ref.regionOf.get(next)) {
      segments.push(current)
      current = []
    }
  }
  return segments
}

function addDuplicate(map, key, digit, cell) {
  if (!map.has(key)) map.set(key, new Map())
  const digits = map.get(key)
  if (!digits.has(digit)) digits.set(digit, [])
  digits.get(digit).push(cell)
}

function pushDuplicateErrors(add, label, groups) {
  for (const [key, digits] of groups) {
    for (const [digit, cells] of digits) {
      if (cells.length > 1) add(label + ' ' + key + ' 重复数字 ' + digit + ': ' + cells.join(', '))
    }
  }
}

/** Canonical 3×3 box map (A–I), used for classic cards even without a reference file. */
const STANDARD_BOXES = (() => {
  const map = new Map()
  const letters = 'ABCDEFGHI'
  for (let r = 1; r <= 9; r += 1) {
    for (let c = 1; c <= 9; c += 1) {
      map.set('r' + r + 'c' + c, letters[(Math.floor((r - 1) / 3) * 3) + Math.floor((c - 1) / 3)])
    }
  }
  return map
})()

/**
 * Validate one saved board snapshot for logical/structural errors.
 * Checks are necessary conditions only (never uses the stored solution):
 *  - filled digits 1-9, no duplicate in row / column / reference region;
 *  - colour groups: <= 9 cells, inside one reference region, no duplicate filled digit;
 *  - borders: adjacent cells, canonical region boundaries, not inside one colour group;
 *  - candidates: only on empty cells, valid unique digits, not conflicting with a placed
 *    peer in row / column / region / same colour group (stale candidates);
 *  - clue sums: fully filled segments must match; partial segments must still be able
 *    to reach the clue with the digits available on that line.
 */
function validateSnapshot(snapshot) {
  const errors = []
  const add = (message) => { if (errors.length < 80) errors.push(message) }
  if (!isPlainObject(snapshot)) return { ok: false, errors: ['snapshot missing'] }
  const ref = referenceFor(snapshot.puzzle)
  const values = isPlainObject(snapshot.values) ? snapshot.values : {}
  const candidates = isPlainObject(snapshot.candidates) ? snapshot.candidates : {}
  const colors = isPlainObject(snapshot.colors) ? snapshot.colors : {}
  const borders = Array.isArray(snapshot.borders) ? snapshot.borders : []
  // Classic variant: fixed 3×3 boxes + locked givens; region colours/borders are
  // free-form annotations there and are ignored. Unknown puzzle -> generic checks.
  const classic = Boolean((ref && ref.variant === 'classic') || snapshot.variant === 'classic')
  const regionOf = ref ? ref.regionOf : (classic ? STANDARD_BOXES : null)
  const givenMap = ref && isPlainObject(ref.givens)
    ? ref.givens
    : (isPlainObject(snapshot.givens) ? snapshot.givens : null)

  const valueCells = []
  for (const [cell, digit] of Object.entries(values)) {
    if (!validCell(cell)) { add('填入值坐标无效: ' + String(cell)); continue }
    if (!Number.isInteger(digit) || digit < 1 || digit > 9) { add('填入值不是 1–9: ' + cell + '=' + String(digit)); continue }
    valueCells.push([cell, digit])
  }
  if (givenMap) {
    for (const [cell, digit] of Object.entries(givenMap)) {
      if (!validCell(cell) || !Number.isInteger(digit) || digit < 1 || digit > 9) continue
      if (values[cell] === undefined) add('缺少给定数字: ' + cell + '=' + String(digit))
      else if (values[cell] !== digit) add('给定数字被改动: ' + cell + ' 应为 ' + String(digit) + '，当前 ' + String(values[cell]))
    }
  }
  const rowGroups = new Map()
  const colGroups = new Map()
  const regionGroups = new Map()
  const colorValueGroups = new Map()
  for (const [cell, digit] of valueCells) {
    const [r, c] = cellRowCol(cell)
    addDuplicate(rowGroups, r, digit, cell)
    addDuplicate(colGroups, c, digit, cell)
    const region = regionOf ? regionOf.get(cell) : ''
    if (region) addDuplicate(regionGroups, region, digit, cell)
    const color = !classic && typeof colors[cell] === 'string' && colors[cell] !== '' ? colors[cell] : ''
    if (color) addDuplicate(colorValueGroups, color, digit, cell)
  }
  pushDuplicateErrors(add, '行', rowGroups)
  pushDuplicateErrors(add, '列', colGroups)
  pushDuplicateErrors(add, '区域', regionGroups)
  if (!classic) pushDuplicateErrors(add, '颜色组', colorValueGroups)

  if (!classic) {
  const colorGroups = new Map()
  for (const [cell, color] of Object.entries(colors)) {
    if (!validCell(cell)) { add('颜色坐标无效: ' + String(cell)); continue }
    if (typeof color !== 'string' || color.trim() === '') { add('颜色名无效: ' + String(cell)); continue }
    if (!colorGroups.has(color)) colorGroups.set(color, [])
    colorGroups.get(color).push(cell)
  }
  for (const [color, cells] of colorGroups) {
    if (cells.length > 9) add('颜色组 ' + color + ' 超过 9 格（' + cells.length + ' 格）')
    if (ref) {
      const regions = new Map()
      for (const cell of cells) {
        const region = ref.regionOf.get(cell) || '?'
        if (!regions.has(region)) regions.set(region, [])
        regions.get(region).push(cell)
      }
      if (regions.size > 1) {
        add('颜色组 ' + color + ' 跨区域（' + [...regions.keys()].join('、') + '）: ' + cells.slice(0, 9).join(', ') + (cells.length > 9 ? ' …' : ''))
      }
    }
  }
  }

  if (!classic) {
  const seenEdges = new Set()
  for (const edge of borders) {
    if (typeof edge !== 'string') { add('边界格式无效: ' + String(edge)); continue }
    const parts = edge.split('|')
    if (parts.length !== 2 || !validCell(parts[0]) || !validCell(parts[1]) || !adjacentCells(parts[0], parts[1])) {
      add('边界不是相邻格: ' + edge)
      continue
    }
    const [a, b] = parts
    const normalized = a < b ? a + '|' + b : b + '|' + a
    if (seenEdges.has(normalized)) continue
    seenEdges.add(normalized)
    if (ref) {
      const ra = ref.regionOf.get(a)
      const rb = ref.regionOf.get(b)
      if (ra && ra === rb) add('非规范边界 ' + edge + '：两格同属区域 ' + ra)
    } else if (typeof colors[a] === 'string' && colors[a] !== '' && colors[a] === colors[b]) {
      add('边界位于同一颜色组 ' + colors[a] + ' 内: ' + edge)
    }
  }
  }

  for (const [cell, rawList] of Object.entries(candidates)) {
    if (!validCell(cell)) { add('候选坐标无效: ' + String(cell)); continue }
    if (values[cell] !== undefined) add('已填格上仍有候选: ' + cell)
    if (!Array.isArray(rawList) || rawList.length === 0) { add('候选列表为空或格式无效: ' + cell); continue }
    const list = []
    for (const digit of rawList) {
      if (!Number.isInteger(digit) || digit < 1 || digit > 9) add('候选数字不是 1–9: ' + cell + '=' + String(digit))
      else list.push(digit)
    }
    if (new Set(list).size !== list.length) add('候选数字重复: ' + cell)
    const [r, c] = cellRowCol(cell)
    const peerDigits = new Map()
    for (const [other, digit] of valueCells) {
      if (other === cell) continue
      const [or, oc] = cellRowCol(other)
      const sameColor = !classic && typeof colors[other] === 'string' && colors[other] !== '' && colors[other] === colors[cell]
      const sameRegion = regionOf ? regionOf.get(other) === regionOf.get(cell) : false
      if (or === r || oc === c || sameColor || sameRegion) {
        if (!peerDigits.has(digit)) peerDigits.set(digit, other)
      }
    }
    for (const digit of new Set(list)) {
      if (peerDigits.has(digit)) add('失效候选 ' + cell + ': ' + digit + ' 与已填 ' + peerDigits.get(digit) + '=' + digit + ' 冲突')
    }
  }

  if (ref && isPlainObject(ref.clues)) {
    const sides = ['top', 'right', 'bottom', 'left']
    for (const side of sides) {
      const mainClues = Array.isArray(ref.clues[side]) ? ref.clues[side] : []
      for (let idx = 1; idx <= 9; idx += 1) {
        const segments = clueSegments(ref, side, idx)
        if (segments.length === 0) continue
        const line = clueLine(side, idx)
        const used = new Set()
        for (const [cell, digit] of valueCells) if (line.indexOf(cell) >= 0) used.add(digit)
        const available = []
        for (let digit = 1; digit <= 9; digit += 1) if (!used.has(digit)) available.push(digit)
        const checkClue = (label, cells, target) => {
          if (typeof target !== 'number' || !Number.isFinite(target)) return
          let filled = 0
          const missing = []
          for (const cell of cells) {
            const value = values[cell]
            if (value === undefined) missing.push(cell)
            else if (Number.isInteger(value)) filled += value
          }
          if (missing.length === 0) {
            if (filled !== target) add(label + '不符: ' + side + ' ' + idx + ' 提示 ' + target + '，已填段和 ' + filled)
            return
          }
          if (available.length < missing.length) {
            add(label + '无法满足: ' + side + ' ' + idx + ' 提示 ' + target + '，可用数字不足')
            return
          }
          const m = missing.length
          let min = 0
          let max = 0
          for (let k = 0; k < m; k += 1) {
            min += available[k]
            max += available[available.length - 1 - k]
          }
          if (filled + min > target || filled + max < target) {
            add(label + '范围矛盾: ' + side + ' ' + idx + ' 提示 ' + target + '，当前 ' + filled + ' + 未填 ' + m + ' 格只能 ' + (filled + min) + '–' + (filled + max))
          }
        }
        checkClue('主提示', segments[0], mainClues[idx - 1])
        const second = isPlainObject(ref.clues.second) && ref.clues.second[side] ? ref.clues.second[side][idx] : undefined
        if (second !== undefined) {
          const cumulative = segments.length >= 2 ? segments[0].concat(segments[1]) : segments[0]
          checkClue('第二提示', cumulative, second)
        }
      }
    }
  }
  return { ok: errors.length === 0, errors }
}

/** All record/analyze/hint tag snapshots, newest first (history clicks first, then unlogged snapshots). */
function backtrackEntries() {
  const entries = []
  const seen = new Set()
  for (const item of loadHistory(1000)) {
    const stateId = normalizeStateId(item && (item.ref || item.stateId || item.tag))
    if (!stateId || seen.has(stateId)) continue
    const purpose = String((item && item.purpose) || '')
    if (BACKTRACK_PURPOSES.indexOf(purpose) === -1) continue
    const snapshot = loadSnapshot(stateId)
    if (!snapshot) continue
    const at = (item && item.at) || snapshot.receivedAt || snapshot.savedAt || ''
    const parsed = Date.parse(at) || 0
    seen.add(stateId)
    entries.push({
      stateId,
      purpose,
      ref: (item && item.ref) || snapshot.ref || ('@' + (snapshot.puzzle || 'MaEw') + '#' + stateId + ':' + purpose),
      at,
      time: parsed,
      snapshot,
      source: 'history',
    })
  }
  for (const stateId of listSnapshots()) {
    if (seen.has(stateId)) continue
    const snapshot = loadSnapshot(stateId)
    if (!snapshot) continue
    const purposes = Array.isArray(snapshot.purposes)
      ? snapshot.purposes.filter((purpose) => BACKTRACK_PURPOSES.indexOf(purpose) >= 0)
      : (BACKTRACK_PURPOSES.indexOf(snapshot.purpose) >= 0 ? [snapshot.purpose] : [])
    if (purposes.length === 0) continue
    const purpose = BACKTRACK_PURPOSES.indexOf(snapshot.purpose) >= 0 ? snapshot.purpose : purposes[purposes.length - 1]
    const at = snapshot.receivedAt || snapshot.savedAt || ''
    entries.push({
      stateId,
      purpose,
      ref: snapshot.ref || ('@' + (snapshot.puzzle || 'MaEw') + '#' + stateId + ':' + purpose),
      at,
      time: Date.parse(at) || 0,
      snapshot,
      source: 'snapshot',
    })
  }
  entries.sort((a, b) => b.time - a.time)
  return entries
}

function backtrackSummary(entry) {
  const snapshot = entry.snapshot
  const counts = countMarks(snapshot)
  const candidates = isPlainObject(snapshot.candidates) ? snapshot.candidates : {}
  let candidateDigits = 0
  for (const list of Object.values(candidates)) if (Array.isArray(list)) candidateDigits += list.length
  return {
    stateId: entry.stateId,
    ref: entry.ref,
    tag: snapshot.tag || ('@' + (snapshot.puzzle || 'MaEw') + '#' + entry.stateId),
    purpose: entry.purpose,
    at: entry.at,
    summary: snapshot.summary || '',
    filled: counts.filled,
    candidateCells: counts.candidateCells,
    candidateDigits,
    colorCells: counts.colorCells,
    borders: counts.borders,
  }
}

function valuesTextOf(values) {
  let text = ''
  for (let r = 1; r <= 9; r += 1) {
    for (let c = 1; c <= 9; c += 1) {
      const value = values && values['r' + r + 'c' + c]
      text += Number.isInteger(value) && value >= 1 && value <= 9 ? String(value) : '0'
    }
  }
  return text
}

function colorGroupsOf(colors) {
  const groups = {}
  for (const [cell, color] of Object.entries(colors || {})) {
    if (typeof color !== 'string' || color === '') continue
    if (!groups[color]) groups[color] = []
    groups[color].push(cell)
  }
  return groups
}

function buildLiveStateFromSnapshot(snapshot, card, now) {
  const values = isPlainObject(snapshot.values) ? snapshot.values : {}
  const candidates = isPlainObject(snapshot.candidates) ? snapshot.candidates : {}
  const colors = isPlainObject(snapshot.colors) ? snapshot.colors : {}
  const tag = typeof snapshot.tag === 'string' && snapshot.tag !== ''
    ? snapshot.tag
    : '@' + (snapshot.puzzle || card.id || 'MaEw') + '#' + snapshot.stateId
  const valuesText = typeof snapshot.valuesText === 'string' && snapshot.valuesText.length === 81
    ? snapshot.valuesText
    : valuesTextOf(values)
  const colorGroups = isPlainObject(snapshot.colorGroups) ? snapshot.colorGroups : colorGroupsOf(colors)
  const live = {
    schema: 'sudoku-board/snapshot@1',
    puzzle: snapshot.puzzle || card.id || 'MaEw',
    stateId: snapshot.stateId,
    tag,
    ref: tag + ':live',
    purpose: 'live',
    summary: snapshot.summary || '',
    originalTag: tag,
    edited: false,
    newCells: Array.isArray(snapshot.newCells) ? snapshot.newCells : [],
    values,
    valuesText,
    candidates,
    colors,
    colorGroups,
    fills: typeof snapshot.fills === 'string' ? snapshot.fills : '',
    borders: Array.isArray(snapshot.borders) ? snapshot.borders : [],
    frames: Array.isArray(snapshot.frames) ? snapshot.frames : [],
    clues: snapshot.clues || card.clues || null,
    borderColor: snapshot.borderColor || card.borderColor || '',
    title: card.title || snapshot.title || 'MaEw · 当前盘面',
    subtitle: card.subtitle || snapshot.subtitle || '',
    savedAt: now,
  }
  if (typeof snapshot.variant === 'string' && snapshot.variant !== '') live.variant = snapshot.variant
  if (isPlainObject(snapshot.givens) && Object.keys(snapshot.givens).length > 0) live.givens = snapshot.givens
  if (Array.isArray(snapshot.links) && snapshot.links.length > 0) live.links = snapshot.links
  if (isPlainObject(snapshot.candColors) && Object.keys(snapshot.candColors).length > 0) live.candColors = snapshot.candColors
  return live
}

function restoreBacktrackEntry(entry, opts) {
  const snapshot = entry.snapshot
  const card = snapshotToCard(snapshot)
  if (!card) return { error: 'cannot convert snapshot to a card' }
  if (!ensureDir(STATE_DIR)) return { error: 'cannot create state directory' }
  const now = new Date().toISOString()
  const previousSidebar = readJson(SIDEBAR_FILE)
  const previous = previousSidebar && previousSidebar.state
    ? {
        stateId: String(previousSidebar.state.stateId || ''),
        at: typeof previousSidebar.at === 'string' ? previousSidebar.at : '',
        summary: String(previousSidebar.state.summary || ''),
      }
    : null
  const liveState = buildLiveStateFromSnapshot(snapshot, card, now)
  const sessionIds = []
  if (opts && opts.session) sessionIds.push(String(opts.session))
  if (previousSidebar && typeof previousSidebar.sessionId === 'string' && previousSidebar.sessionId !== '') sessionIds.push(previousSidebar.sessionId)
  const uniqueSessions = [...new Set(sessionIds.filter(Boolean))]
  const primarySession = uniqueSessions[0] || 'sidebar'
  try {
    for (const sessionId of uniqueSessions) {
      const file = sidebarFileFor(sessionId)
      if (file) writeFileSync(file, JSON.stringify({ sessionId, at: now, state: liveState }, null, 2) + '\n')
    }
    writeFileSync(SIDEBAR_FILE, JSON.stringify({ sessionId: primarySession, at: now, state: liveState }, null, 2) + '\n')
    writeFileSync(CURRENT_CARD_FILE, JSON.stringify({ updatedAt: now, card }, null, 2) + '\n')
    writeFileSync(BACKTRACK_FILE, JSON.stringify({
      at: now,
      ref: entry.ref,
      stateId: entry.stateId,
      purpose: entry.purpose,
      previous,
      summary: snapshot.summary || '',
    }, null, 2) + '\n')
  } catch (error) {
    return { error: 'cannot restore snapshot: ' + String(error && error.message ? error.message : error) }
  }
  return { at: now, previous, sessionIds: uniqueSessions, cardUpdated: true, sidebarUpdated: true }
}

/**
 * Puzzle that automatic backtracking should stay within: the current-card puzzle
 * when it was just (re)written, else the newest tag snapshot's puzzle, else the
 * sidebar seed. Prevents restoring another puzzle's snapshot in a mixed history.
 */
function currentPuzzleForBacktrack() {
  const stored = readJson(CURRENT_CARD_FILE)
  const latest = loadLatest()
  const storedAt = stored && typeof stored.updatedAt === 'string' ? Date.parse(stored.updatedAt) || 0 : 0
  const latestAt = latest ? Date.parse(latest.receivedAt || latest.savedAt || '') || 0 : 0
  if (stored && stored.card && typeof stored.card.id === 'string' && stored.card.id !== '' && (!latest || storedAt >= latestAt)) {
    return stored.card.id
  }
  if (latest && typeof latest.puzzle === 'string' && latest.puzzle !== '') return latest.puzzle
  if (stored && stored.card && typeof stored.card.id === 'string' && stored.card.id !== '') return stored.card.id
  const sb = readJson(SIDEBAR_FILE)
  if (sb && sb.state && typeof sb.state.puzzle === 'string' && sb.state.puzzle !== '') return sb.state.puzzle
  try {
    const current = loadCurrentCard()
    if (current && current.card && typeof current.card.id === 'string' && current.card.id !== '') return current.card.id
  } catch { /* ignore */ }
  return ''
}

function backtrackAction(args, session) {
  const dryRun = !!(args && (args.dryRun === true || args.dryRun === 'true' || args.dryRun === '1' || args.dryRun === 1))
  const wantedId = args && args.id !== undefined && args.id !== null ? String(args.id).trim() : ''
  let chosen = null
  const skipped = []
  let scanned = 0
  if (wantedId !== '') {
    const stateId = normalizeStateId(wantedId)
    if (!stateId) return { ok: false, error: 'pass id = 8-hex stateId or a tag such as @MaEw#1a2b3c4d:record / @Mefr#1a2b3c4d:record' }
    const snapshot = loadSnapshot(stateId)
    if (!snapshot) return { ok: false, error: 'snapshot ' + stateId + ' not found; cannot restore' }
    const entries = backtrackEntries()
    chosen = entries.find((entry) => entry.stateId === stateId) || null
    if (!chosen) {
      const purpose = BACKTRACK_PURPOSES.indexOf(snapshot.purpose) >= 0
        ? snapshot.purpose
        : (Array.isArray(snapshot.purposes) ? (snapshot.purposes.find((p) => BACKTRACK_PURPOSES.indexOf(p) >= 0) || 'record') : 'record')
      const at = snapshot.receivedAt || snapshot.savedAt || ''
      chosen = {
        stateId,
        purpose,
        ref: snapshot.ref || ('@' + (snapshot.puzzle || 'MaEw') + '#' + stateId + ':' + purpose),
        at,
        time: Date.parse(at) || 0,
        snapshot,
        source: 'snapshot',
      }
    }
    scanned = 1
    const verdict = validateSnapshot(chosen.snapshot)
    if (!verdict.ok) {
      return {
        ok: false,
        error: 'snapshot ' + chosen.ref + ' has errors; not restored',
        stateId: chosen.stateId,
        ref: chosen.ref,
        errors: verdict.errors,
      }
    }
  } else {
    const allEntries = backtrackEntries()
    const targetPuzzle = currentPuzzleForBacktrack()
    const entries = targetPuzzle
      ? allEntries.filter((entry) => String(entry.snapshot.puzzle || 'MaEw') === targetPuzzle)
      : allEntries
    for (const entry of entries) {
      scanned += 1
      const verdict = validateSnapshot(entry.snapshot)
      if (verdict.ok) { chosen = entry; break }
      skipped.push({
        stateId: entry.stateId,
        ref: entry.ref,
        purpose: entry.purpose,
        at: entry.at,
        errors: verdict.errors.slice(0, 16),
      })
    }
    if (!chosen) {
      if (entries.length === 0) {
        if (allEntries.length === 0) return { ok: false, error: 'no record/analyze/hint snapshots found' }
        return {
          ok: false,
          error: 'no record/analyze/hint snapshots found for puzzle ' + targetPuzzle,
          puzzle: targetPuzzle || undefined,
          scanned: 0,
          skipped: [],
        }
      }
      return {
        ok: false,
        error: 'no error-free snapshot found among ' + entries.length + ' tag snapshot(s)',
        puzzle: targetPuzzle || undefined,
        scanned,
        skipped,
      }
    }
  }
  const summary = backtrackSummary(chosen)
  if (dryRun) return { ok: true, dryRun: true, restored: summary, skipped, scanned }
  const result = restoreBacktrackEntry(chosen, { session })
  if (result.error) return { ok: false, error: result.error, skipped, scanned }
  return {
    ok: true,
    dryRun: false,
    restored: Object.assign({}, summary, { restoredAt: result.at }),
    skipped,
    scanned,
    previous: result.previous,
    note: '已写回 current-card.json 与右侧栏 live state（sidebar.json / 按会话）；请刷新页面让右侧栏重新载入；已打开的旧页面可能继续心跳旧状态，刷新后即以恢复的盘面为准。',
  }
}

function validSnapshot(raw, stateId, purpose) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'missing snapshot'
  if (String(raw.stateId || '') !== stateId) return 'snapshot.stateId does not match'
  if (!raw.puzzle || typeof raw.puzzle !== 'string') return 'snapshot.puzzle missing'
  const ref = '@' + raw.puzzle + '#' + stateId + ':' + purpose
  if (raw.ref !== ref) return 'snapshot.ref mismatch (expected ' + ref + ')'
  if (!raw.values || typeof raw.values !== 'object' || Array.isArray(raw.values)) return 'snapshot.values missing'
  return ''
}

function saveSnapshot(body) {
  const purpose = String((body && body.purpose) || '')
  if (PURPOSES.indexOf(purpose) === -1) return { status: 400, error: 'purpose must be record | analyze | hint' }
  const stateId = normalizeStateId(body && body.stateId)
  if (!stateId) return { status: 400, error: 'stateId must be 8 lowercase hex chars' }
  const snapshot = body && body.snapshot
  const invalid = validSnapshot(snapshot, stateId, purpose)
  if (invalid) return { status: 400, error: invalid }
  if (!ensureDir(SNAPSHOT_DIR)) return { status: 500, error: 'cannot create state directory' }

  const now = new Date().toISOString()
  const previous = loadSnapshot(stateId) || {}
  const purposes = Array.isArray(previous.purposes) ? previous.purposes.slice() : []
  if (purposes.indexOf(purpose) === -1) purposes.push(purpose)
  const record = Object.assign({}, snapshot, {
    purpose,
    purposes,
    receivedAt: now,
  })
  if (!record.savedAt) record.savedAt = now
  const text = JSON.stringify(record, null, 2) + '\n'
  try {
    writeFileSync(join(SNAPSHOT_DIR, stateId + '.json'), text)
    writeFileSync(LATEST_FILE, text)
    appendFileSync(HISTORY_FILE, JSON.stringify({
      at: now,
      stateId,
      purpose,
      ref: record.ref,
      tag: record.tag,
      puzzle: record.puzzle,
      summary: record.summary || '',
      edited: record.edited === true,
      ...countMarks(record),
    }) + '\n')
  } catch (error) {
    return { status: 500, error: 'cannot write snapshot: ' + String(error && error.message ? error.message : error) }
  }
  return { status: 200, record }
}

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    handler: async (req, res) => {
      const url = new URL(req.url || '/', 'http://localhost')
      const pathname = url.pathname
      if (pathname === PREFIX + '/snapshot' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveSnapshot(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          const record = result.record
          sendJson(res, 200, {
            ok: true,
            stateId: record.stateId,
            purpose: record.purpose,
            tag: record.tag,
            ref: record.ref,
            stored: true,
          })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/current-card' && req.method === 'GET') {
        const current = loadCurrentCard()
        sendJson(res, 200, { ok: true, card: current.card, source: current.source, updatedAt: current.updatedAt || '' })
        return
      }
      if (pathname === PREFIX + '/current-card' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const card = body && body.card
          if (!card || typeof card !== 'object' || Array.isArray(card)) {
            sendJson(res, 400, { ok: false, error: 'body.card must be a card spec object' })
            return
          }
          if (!ensureDir(STATE_DIR)) { sendJson(res, 500, { ok: false, error: 'cannot create state directory' }); return }
          const updatedAt = new Date().toISOString()
          writeFileSync(CURRENT_CARD_FILE, JSON.stringify({ updatedAt, card }, null, 2) + '\n')
          sendJson(res, 200, { ok: true, updatedAt })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/sidebar' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveSidebarState(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          sendJson(res, 200, {
            ok: true,
            sessionId: result.record.sessionId,
            stateId: String(result.record.state.stateId || ''),
            summary: String(result.record.state.summary || ''),
            at: result.record.at,
          })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/backtrack' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = backtrackAction(body, typeof body.sessionId === 'string' ? body.sessionId : undefined)
          sendJson(res, result.ok ? 200 : 400, result)
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/reference' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveReference(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          sendJson(res, 200, { ok: true, stateId: result.record.stateId, selection: result.record.selection, at: result.record.at })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/reference' && req.method === 'GET') {
        const stateId = extractStateId(url.searchParams.get('id'))
        const record = stateId ? loadReference(stateId) : null
        if (!record) { sendJson(res, 404, { ok: false, error: 'reference not found' }); return }
        sendJson(res, 200, { ok: true, reference: record })
        return
      }
      if (pathname === PREFIX + '/live' && req.method === 'POST') {
        if (!sameOrigin(req)) { sendJson(res, 403, { ok: false, error: 'cross-origin' }); return }
        try {
          const body = JSON.parse(await readBody(req) || '{}')
          const result = saveLiveState(body)
          if (result.error) { sendJson(res, result.status, { ok: false, error: result.error }); return }
          sendJson(res, 200, { ok: true, sessionId: result.record.sessionId, stateId: String(result.record.state.stateId || ''), at: result.record.at })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: String(error && error.message ? error.message : error) })
        }
        return
      }
      if (pathname === PREFIX + '/live' && req.method === 'GET') {
        const session = url.searchParams.get('sessionId') || ''
        const record = loadLiveState(session)
        if (!record) { sendJson(res, 404, { ok: false, error: 'live state not found' }); return }
        const atMs = Date.parse(record.at || '') || 0
        sendJson(res, 200, {
          ok: true, source: 'card', sessionId: record.sessionId || '', at: record.at || '',
          ageMs: atMs ? Math.max(0, Date.now() - atMs) : null, state: record.state,
        })
        return
      }
      if (pathname === PREFIX + '/health' && req.method === 'GET') {
        const latest = loadLatest()
        const current = loadCurrentCard()
        sendJson(res, 200, {
          ok: true,
          snapshots: listSnapshots().length,
          latestStateId: latest ? String(latest.stateId || '') : null,
          latestPurpose: latest ? String(latest.purpose || '') : null,
          historyLines: (() => { try { return readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean).length } catch { return 0 } })(),
          currentCardSource: current.source,
          sidebar: sidebarStatus(),
        })
        return
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found')
    },
  }), 'sudoku-board: snapshot routes')

  ctx.inject(['systemPrompt'], (scope) => {
    scope.effect(() => scope.systemPrompt.section({
      name: 'sudoku-board:guide',
      order: 2440,
      text: () => GUIDE,
    }), 'sudoku-board: prompt guide')
  })

  ctx.tools.register({
    name: 'sudoku_board',
    description: 'Read snapshots of edited Sudoku boards saved by interactive `sudoku-board` cards AND the live state of the same interactive editor in the right sidebar ("数独", formerly "数独 · MaEw"; the old sudoku.coach mirror / sudoku_live tool is retired). '
      + 'Boards are either chaos-construction (e.g. MaEw: unknown regions, 9-colour fills, region borders, outer clue sums) or classic Sudoku (`variant:"classic"`, e.g. Mefr: locked `givens`, fixed 3×3 boxes, optional no outer clues; snapshots carry `variant`/`givens`). '
      + 'With a card tag like `@MaEw#1a2b3c4d:record|analyze|hint` or `@Mefr#1a2b3c4d:record|analyze|hint` in the user message, read the snapshot: it is the source of truth for the edited marks, not the original fence and not the sidebar live state. '
      + 'With NO card tag (e.g. the user asks about their current board / where stuck), call action "sidebar" first for the live marks auto-synced from the right-sidebar editor; if absent ask them to open the right-sidebar tab "数独". '
      + 'Snapshots/sidebar states include values, candidates, colours, borders, clues, summary, edited/originalTag. '
      + 'VIBE SUDOKU (Mefr demo): a selection quote `[cells@Mefr#<stateId>]` (e.g. `[r3c1,r3c2,r3c3@Mefr#1a2b3c4d]`, possibly inside a Markdown blockquote) arrives after the user multi-selected cells and typed a vibe. Read the exact saved reference with action "reference" (NEVER substitute the sidebar/live board when a quote is present). Action "current" gives the latest card/sidebar state when there is no quote. '
      + 'Then verify any claimed technique on the current candidates; if it does not hold, explain and do NOT change the board. To change the board call action "apply" with base=<stateId from the quote or "current">, ops=[...] and optional meta={intent,technique,selection,label}. Ops: fill{cell,digit} (auto-cleans peer candidates), candidate{cell,digit,on}, addCandidates/removeCandidates{cells,digits}, clearCell{cells}, autoCandidates{mode:"fill"|"replace"}, cleanCandidates{}, color{cells,color}, candColor{cell,digit,color}, link{from:{cell,digit},to:{cell,digit},kind:"auto"|"strong"|"weak"}, clearLinks, clearCandColors, restore (with base=previous stateId to undo). Colours: blue/magenta/green/orange/yellow/red/purple/grey/lime or "". Apply hard-validates (givens locked, 1–9, row/column/3×3 duplicates, valid cells/links); stale candidates are warnings. On ok:true + changed:true, reply with a short reason + the returned `cardFence` VERBATIM (new `sudoku-board` card; it becomes the latest card; do not hand-edit it). On ok:false nothing was written — explain and stop. For pure questions/hints reply text only. Never reveal the complete solution; hints give at most one logical step. Hints/explanations are read-only by default; only act when the user asks for an operation. Undo: apply base=<undoStateId> with ops:[{op:"restore"}]. '
      + 'Actions: latest (default; most recent tag snapshot), snapshot (pass id: stateId such as 1a2b3c4d, or the whole tag), sidebar (live right-sidebar state; alias live), current (newest of latest-card live + sidebar + selection reference), reference (pass id: stateId or the whole selection tag; reads the exact selection-time board saved by the card), apply (apply ops to a base state and return a new card fence), history (last N clicks), status, '
      + 'backtrack (alias rollback/restore; when the user asks to go back to a previous error-free board: scans the record/analyze/hint tag snapshots of the current puzzle newest-first, validates each for errors (classic: givens unchanged + row/column/3×3 box duplicates + stale candidates; chaos: clues/borders/colour groups too), restores the most recent error-free one to the live board by rewriting current-card.json + sidebar live state; pass id to target a specific tag, dryRun:"true" to inspect only). '
      + 'Files fallback: ~/.dsh/state/sudoku-board/snapshots/<stateId>.json, latest.json, history.jsonl, sidebar.json, sidebar-<sessionId>.json, references/<stateId>.json, live.json, vibe-log.jsonl, current-card.json, backtrack.json.',
    parameters: {
      action: { type: 'string', description: 'latest (default) | snapshot | sidebar (alias live) | current | reference | apply | history | status | backtrack (alias rollback/restore; restores the most recent error-free tag board)' },
      id: { type: 'string', description: 'For action=snapshot: the 8-hex stateId or a full tag @<puzzle>#<stateId>:<purpose> (e.g. @MaEw#1a2b3c4d:record, @Mefr#1a2b3c4d:analyze). For action=reference: the 8-hex stateId or the whole selection quote [cells@<puzzle>#<stateId>]. For action=backtrack: optional specific tag/stateId to restore instead of the automatic newest error-free pick for the current puzzle' },
      base: { type: 'string', description: 'For action=apply: stateId from the selection quote (or the tag), or "current"/"latest" to use the newest live/reference state. Required when the quote pins a specific board; omit only for plain commands.' },
      ops: { type: 'array', description: 'For action=apply: non-empty ops array, e.g. [{"op":"removeCandidates","cells":["r2c4"],"digits":[5]}, {"op":"candColor","cell":"r3c1","digit":5,"color":"red"}]. Supported: fill, candidate, addCandidates, removeCandidates, clearCell, autoCandidates, cleanCandidates, color, candColor, link, clearLinks, clearCandColors, restore.' },
      meta: { type: 'object', description: 'For action=apply: optional provenance, e.g. {"intent":"eliminate","technique":"swordfish","selection":["r3c1","r3c2","r3c3"],"label":"三剑鱼/三数对"} (does not affect validation).' },
      selection: { type: 'array', description: 'For action=apply: optional selected cells (rNcM) for the reference/trace; usually parsed from the quote.' },
      limit: { type: 'string', description: 'For action=history: how many recent clicks to return (default 20, max 100)' },
      dryRun: { type: 'string', description: 'For action=backtrack: set "true" to only report which snapshot would be restored and which newer tags were skipped (no writes)' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args, exec) {
      try {
        const action = String((args && args.action) || 'latest')
        const session = exec && exec.agent && exec.agent.session ? exec.agent.session.id : undefined
        if (action === 'status') {
          const latest = loadLatest()
          const current = loadCurrentCard()
          return JSON.stringify({
            ok: true,
            stateDir: STATE_DIR,
            snapshots: listSnapshots().length,
            latestStateId: latest ? String(latest.stateId || '') : null,
            latestPurpose: latest ? String(latest.purpose || '') : null,
            purposes: latest && Array.isArray(latest.purposes) ? latest.purposes : [],
            historyCount: (() => { try { return readFileSync(HISTORY_FILE, 'utf8').split('\n').filter(Boolean).length } catch { return 0 } })(),
            currentCardSource: current.source,
            currentCardUpdatedAt: current.updatedAt || '',
            sidebar: sidebarStatus(),
            lastBacktrack: (() => {
              const record = readJson(BACKTRACK_FILE)
              return record ? { at: String(record.at || ''), stateId: String(record.stateId || ''), ref: String(record.ref || '') } : null
            })(),
          })
        }
        if (action === 'backtrack' || action === 'rollback' || action === 'restore') {
          return JSON.stringify(backtrackAction(args, session))
        }
        if (action === 'reference') {
          const stateId = extractStateId(args && (args.id || args.stateId))
          if (!stateId) return JSON.stringify({ ok: false, error: 'pass id = 8-hex stateId or the whole selection quote [cells@Mefr#stateId]' })
          const ref = loadReference(stateId)
          if (ref && ref.state) {
            return JSON.stringify({
              ok: true, source: 'reference', stateId, puzzle: ref.puzzle || ref.state.puzzle || '',
              selection: Array.isArray(ref.selection) ? ref.selection : [], at: ref.at || '',
              state: ref.state,
              note: 'Exact board + selection saved when the user selected cells (not live/sidebar). Use selection for "这些格".',
            })
          }
          const snap = loadSnapshot(stateId)
          if (snap) {
            return JSON.stringify({ ok: true, source: 'snapshot', stateId, puzzle: snap.puzzle || '', selection: [], state: snap, note: 'Tag snapshot fallback (no selection reference saved).' })
          }
          const live = loadLiveState(session)
          if (live && live.state && String(live.state.stateId || '') === stateId) {
            return JSON.stringify({ ok: true, source: 'live', stateId, puzzle: live.state.puzzle || '', selection: [], state: live.state, note: 'Live state fallback by matching stateId.' })
          }
          const sb = loadSidebar(session)
          if (sb && sb.state && String(sb.state.stateId || '') === stateId) {
            return JSON.stringify({ ok: true, source: 'sidebar', stateId, puzzle: sb.state.puzzle || '', selection: [], state: sb.state, note: 'Sidebar fallback by matching stateId.' })
          }
          return JSON.stringify({ ok: false, error: 'reference ' + stateId + ' not found; ask the user to re-select the cells (or re-open the card) so the selection reference is saved again' })
        }
        if (action === 'current' || action === 'board') {
          const rows = []
          const live = loadLiveState(session)
          if (live && live.state) rows.push({ source: 'card', at: live.at || '', record: live })
          const sb = loadSidebar(session)
          if (sb && sb.state) rows.push({ source: 'sidebar', at: sb.at || '', record: sb })
          if (!rows.length) {
            return JSON.stringify({ ok: false, error: 'no current board state yet; ask the user to select cells on the latest card or open the right-sidebar "数独" editor' })
          }
          rows.sort((a, b) => (Date.parse(b.at || '') || 0) - (Date.parse(a.at || '') || 0))
          const chosen = rows[0]
          const atMs = Date.parse(chosen.record.at || '') || 0
          return JSON.stringify({
            ok: true, source: chosen.source, sessionId: chosen.record.sessionId || '', at: chosen.record.at || '',
            ageMs: atMs ? Math.max(0, Date.now() - atMs) : null, state: chosen.record.state,
            note: 'Newest current board state (one-way live sync from the latest card, or the right-sidebar editor).',
          })
        }
        if (action === 'apply' || action === 'restore') {
          const result = applyAction(args || {}, session)
          if (action === 'restore' && result && result.ok === false && args && !args.base && args.id) {
            return JSON.stringify(applyAction(Object.assign({}, args, { base: args.id, ops: [{ op: 'restore' }] }), session))
          }
          return JSON.stringify(result)
        }
        if (action === 'sidebar' || action === 'live') {
          const record = loadSidebar(session)
          if (!record) {
            return JSON.stringify({ ok: false, error: 'no right-sidebar live state yet; ask the user to open the right-sidebar tab "数独" (the interactive board editor), or use a card tag if their message contains one' })
          }
          const atMs = Date.parse(record.at || '') || 0
          return JSON.stringify({
            ok: true,
            source: 'sidebar',
            sessionId: typeof record.sessionId === 'string' ? record.sessionId : '',
            at: typeof record.at === 'string' ? record.at : '',
            ageMs: atMs ? Math.max(0, Date.now() - atMs) : null,
            state: record.state,
            note: 'live marks auto-synced from the interactive right-sidebar board editor (not a tag snapshot)',
          })
        }
        if (action === 'latest' || action === 'state') {
          const latest = loadLatest()
          if (!latest) return JSON.stringify({ ok: false, error: 'no card snapshot has been saved yet; ask the user to click a tag button (记录/分析/提示) on the sudoku-board card' })
          return JSON.stringify({ ok: true, snapshot: latest })
        }
        if (action === 'snapshot') {
          const stateId = normalizeStateId(args && args.id)
          if (!stateId) return JSON.stringify({ ok: false, error: 'pass id = 8-hex stateId or a tag such as @MaEw#1a2b3c4d:analyze / @Mefr#1a2b3c4d:analyze' })
          const record = loadSnapshot(stateId)
          if (!record) return JSON.stringify({ ok: false, error: 'snapshot ' + stateId + ' not found yet; ask the user to click the tag button again' })
          return JSON.stringify({ ok: true, snapshot: record })
        }
        if (action === 'history') {
          const raw = Number(args && args.limit)
          const limit = Number.isFinite(raw) && raw > 0 ? Math.min(100, Math.floor(raw)) : 20
          return JSON.stringify({ ok: true, history: loadHistory(limit) })
        }
        return JSON.stringify({ ok: false, error: 'unknown action "' + action + '" (use latest | snapshot | sidebar | current | reference | apply | history | status | backtrack)' })
      } catch (error) {
        return JSON.stringify({ ok: false, error: String(error && error.message ? error.message : error) })
      }
    },
  })
}
