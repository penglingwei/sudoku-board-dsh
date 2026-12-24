/**
 * 从粘贴文本解析经典 9×9 题面。
 *
 * 支持：
 *  - 81 位题面串：1–9 为给定，0 / . / - / _ 为空格（sudoku.coach 的 Ctrl+X
 *    “Copy Sudoku (81 digits)” 产出 81 位数字、0 表示空格）；
 *  - 9 行网格：每行 9 个 1–9 / 0 / . / - / _，允许空格、|、+ 分隔，允许 9 行前后有其它文字；
 *  - sudoku.coach 的压缩题面文本：`SCv7_32_<base32>`（sudoku.coach 盘面 Ctrl+C / Copy
 *    Sudoku / Copy as sudoku.coach text）或裸 `32_<base32>`；解压 JSON 后取 givenDigits；
 *  - 以上内容混在普通文字/代码块里（自动提取 81 位串或 9 行）。
 * 同步 parsePuzzleText 处理题面串/网格；parsePuzzleTextAsync 额外处理 sudoku.coach 压缩文本
 * （需要浏览器/Node 的 DecompressionStream('deflate')，现代浏览器均支持）。
 * 返回 { ok, givens, givensCount, digits, errors, warnings }；只校验格式 + 行列宫无重复给定，
 * 不校验唯一解（多解/无解由题目来源负责；给定少于 17 个会给 warning）。
 */
const BLANK = new Set(['0', '.', '-', '_'])

function cellDigit(ch) {
  if (ch === undefined || ch === null) return null
  if (BLANK.has(ch)) return 0
  if (ch >= '1' && ch <= '9') return Number(ch)
  return null
}

function parse81(cells) {
  if (cells.length !== 81) return null
  const digits = new Array(81)
  for (let i = 0; i < 81; i += 1) {
    const d = cellDigit(cells[i])
    if (d === null) return null
    digits[i] = d
  }
  return digits
}

function gridFromLines(text) {
  const rawLines = String(text).replace(/\r/g, '').split('\n')
  const rows = []
  for (const raw of rawLines) {
    let line = raw.trim()
    if (line === '') continue
    // 允许行首标签：第1行 / 行1 / Row 1 / r1 / R1: 等
    line = line.replace(/^(?:第\s*[1-9]\s*行|行\s*[1-9]|row\s*[1-9]|r\s*[1-9])\s*[:：\-]?\s*/i, '')
    // 跳过明显不是盘面行的文字（字母/汉字/网址）；只接受由数字、空标记、空格和 | + 组成的行。
    if (/[A-Za-z\u3400-\u9fff]/.test(line)) { rows.push(null); continue }
    const cleaned = line.replace(/[|+\s]/g, '').replace(/[-_]/g, '.')
    if (/^[1-9.0]{9}$/.test(cleaned)) rows.push(cleaned)
    else rows.push(null)
  }
  // 连续 9 个有效行（允许前后出现别的行/标题）
  let run = []
  for (const row of rows) {
    if (row) {
      run.push(row)
      if (run.length === 9) return parse81(run.join('').split(''))
    } else {
      run = []
    }
  }
  return null
}

function compact81(text) {
  const variants = [
    String(text).replace(/[\s`]/g, ''),
    String(text).replace(/[\s`|+]/g, ''),
  ]
  for (const v of variants) {
    if (/^[1-9.0\-_]{81}$/.test(v)) {
      const parsed = parse81(v.split(''))
      if (parsed) return parsed
    }
  }
  return null
}

function run81(text) {
  const compact = String(text).replace(/[\s`]/g, '')
  const matches = compact.match(/[1-9.0]{81}/g)
  if (!matches) return null
  for (const m of matches) {
    const parsed = parse81(m.split(''))
    if (parsed) return parsed
  }
  return null
}

/** 从任意粘贴文本提取并校验 81 格题面；失败时给出可读错误。 */
export function parsePuzzleText(raw) {
  const text = String(raw === undefined || raw === null ? '' : raw)
  const errors = []
  const warnings = []
  if (text.trim() === '') return { ok: false, errors: ['请粘贴题面文本（81 位题面串或 9 行网格）。'], warnings }

  let digits = gridFromLines(text)
  if (!digits) digits = compact81(text)
  if (!digits) digits = run81(text)
  if (!digits) {
    const compact = text.replace(/\s+/g, '')
    let hint = '没有识别到 81 格题面。'
    if (compact.includes('sudoku.coach') || /https?:\/\//.test(text)) {
      hint += ' 如果是 sudoku.coach 的分享链接/短链（/s/…），请改用盘面上的「Copy Sudoku」（Ctrl+C，压缩文本）或「Copy Sudoku (81 digits)」（Ctrl+X），或直接粘贴 81 位题面串 / 9 行网格。'
    } else if (/SCv\d+_|32_[0-9a-v]{8,}/.test(compact)) {
      hint += ' 识别到 sudoku.coach 压缩文本，但解码失败或内容不完整；请重新复制完整文本再试。'
    } else if (compact.length > 0 && compact.length !== 81) {
      hint += ' 当前去掉空白后是 ' + String(compact.length) + ' 个字符；需要正好 81 格（1–9 为给定，0/. 为空格）。'
    }
    return { ok: false, errors: [hint], warnings }
  }

  const givens = {}
  const cells = []
  let givensCount = 0
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const d = digits[r * 9 + c]
      const cell = 'r' + String(r + 1) + 'c' + String(c + 1)
      cells.push(cell)
      if (d >= 1 && d <= 9) { givens[cell] = d; givensCount += 1 }
    }
  }
  if (givensCount === 0) {
    return { ok: false, errors: ['题面里没有给定数字（1–9）；0/. 都被当作空格。'], warnings }
  }

  // 行列宫重复给定检查
  const groups = []
  for (let r = 0; r < 9; r += 1) groups.push({ name: '第 ' + String(r + 1) + ' 行', cells: Array.from({ length: 9 }, (_, c) => 'r' + String(r + 1) + 'c' + String(c + 1)) })
  for (let c = 0; c < 9; c += 1) groups.push({ name: '第 ' + String(c + 1) + ' 列', cells: Array.from({ length: 9 }, (_, r) => 'r' + String(r + 1) + 'c' + String(c + 1)) })
  for (let b = 0; b < 9; b += 1) {
    const br = Math.floor(b / 3) * 3
    const bc = (b % 3) * 3
    const list = []
    for (let r = 0; r < 3; r += 1) for (let c = 0; c < 3; c += 1) list.push('r' + String(br + r + 1) + 'c' + String(bc + c + 1))
    groups.push({ name: '第 ' + String(b + 1) + ' 宫', cells: list })
  }
  for (const group of groups) {
    const seen = {}
    for (const cell of group.cells) {
      const d = givens[cell]
      if (d === undefined) continue
      if (seen[d]) errors.push(group.name + '重复给定数字 ' + String(d) + '（' + seen[d] + ' 与 ' + cell + '）')
      else seen[d] = cell
    }
  }
  if (errors.length > 0) return { ok: false, errors, warnings }

  if (givensCount < 17) warnings.push('给定数字只有 ' + String(givensCount) + ' 个（少于 17 个），题目可能有多解；仍可载入。')
  if (givensCount === 81) warnings.push('题面 81 格全部已填（没有空格），将按已完成盘面载入。')

  return { ok: true, givens, givensCount, digits: digits.map((d) => (d >= 1 && d <= 9 ? String(d) : '0')).join(''), errors: [], warnings }
}

/** 从 81 位题面（0/. 为空）生成 sudoku.coach 风格的 81 位数字串；测试/导出用。 */
export function puzzleToDigits81(givens) {
  let out = ''
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    const d = givens && givens['r' + String(r + 1) + 'c' + String(c + 1)]
    out += d ? String(d) : '0'
  }
  return out
}

/* ---- sudoku.coach 压缩状态文本（SCv7_32_…） --------------------------------
 * Format reference (2026-12, sudoku.coach client):
 *   jX52() -> "SCv<version>_" + jX2qc(JSON.stringify(state))
 *   jX2qc(s) -> "32_" + base32(zlib.deflate(s))      // alphabet below, MSB-first 5-bit groups
 *   state.givenDigits -> 81 digits, '0' = empty (same as their Copy Sudoku (81 digits))
 *   legacy/alternate encodings: 16_ = hex bytes, 64_ = base64 variant; 32_ is the current default.
 * We only need puzzle givens, not user progress/candidates, so extract `givenDigits` and feed it
 * through the same 81-cell validator as the plain string / grid importers.
 */
const SC_BASE32 = '0123456789abcdefghijklmnopqrstuv'
const SC_BASE32_REVERSE = new Map(Array.from(SC_BASE32).map((ch, i) => [ch, i]))

/** Encode bytes with sudoku.coach's base32 alphabet/packing (exported for tests and round-trips). */
export function encodeScBase32(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes)
  let out = ''
  for (let i = 0; i < input.length; i += 5) {
    const b0 = input[i] || 0
    const b1 = input[i + 1] || 0
    const b2 = input[i + 2] || 0
    const b3 = input[i + 3] || 0
    const b4 = input[i + 4] || 0
    out += SC_BASE32[b0 >> 3]
    out += SC_BASE32[((b0 & 7) << 2) | (b1 >> 6)]
    out += SC_BASE32[(b1 & 63) >> 1]
    out += SC_BASE32[((b1 & 1) << 4) | (b2 >> 4)]
    out += SC_BASE32[((b2 & 15) << 1) | (b3 >> 7)]
    out += SC_BASE32[(b3 & 127) >> 2]
    out += SC_BASE32[((b3 & 3) << 3) | (b4 >> 5)]
    out += SC_BASE32[b4 & 31]
  }
  const rem = input.length % 5
  if (rem === 1) out = out.slice(0, -6)
  else if (rem === 2) out = out.slice(0, -4)
  else if (rem === 3) out = out.slice(0, -3)
  else if (rem === 4) out = out.slice(0, -1)
  return out
}

/** Decode sudoku.coach base32 payload to bytes (mirrors their decoder, tolerant of trailing pad bits). */
export function decodeScBase32(text) {
  const clean = String(text || '').trim()
  if (/[^0-9a-v]/.test(clean)) throw new Error('base32 含非法字符')
  const out = []
  let buffer = 0
  let bits = 0
  for (const ch of clean) {
    const value = SC_BASE32_REVERSE.get(ch)
    if (value === undefined) throw new Error('base32 含非法字符')
    buffer = (buffer << 5) | value
    bits += 5
    while (bits >= 8) {
      bits -= 8
      out.push((buffer >> bits) & 255)
      buffer &= (1 << bits) - 1
    }
  }
  return Uint8Array.from(out)
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function inflateZlibBytes(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持 DecompressionStream，无法解压 sudoku.coach 文本；请改用 81 位题面或 9 行网格')
  }
  const stream = new DecompressionStream('deflate')
  const writer = stream.writable.getWriter()
  // Input errors surface from reader.read(); swallow the matching writer rejection here so a bad
  // or truncated paste never produces an unhandled rejection in the page.
  const feedDone = writer.write(bytes).then(() => writer.close()).catch(() => {})
  const reader = stream.readable.getReader()
  const chunks = []
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value && value.length) chunks.push(value)
    }
  } catch (err) {
    await feedDone
    try { await reader.cancel() } catch { /* ignore */ }
    throw new Error('zlib 解压失败（' + String(err && err.message ? err.message : err) + '）')
  }
  await feedDone
  let size = 0
  for (const chunk of chunks) size += chunk.length
  const merged = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.length }
  return new TextDecoder().decode(merged)
}

function extractCoachToken(text) {
  // SCv<version>_<encoding>_<payload> (current: SCv7_32_...); or bare 32_...; payload alphabets vary.
  const sc = text.match(/SCv\d+_\d+_[A-Za-z0-9+_=-]+/)
  if (sc) return sc[0]
  const bare32 = text.match(/(?:^|[^0-9a-v])(32_[0-9a-v]{16,})/)
  if (bare32) return bare32[1]
  return null
}

/** 从 sudoku.coach 状态文本解出题面；返回 { ok, givenDigits, version, encoding } 或 { ok:false, errors }。 */
export async function decodeSudokuCoachText(raw) {
  const text = String(raw === undefined || raw === null ? '' : raw)
  const token = extractCoachToken(text)
  if (!token) return { ok: false, errors: ['没有识别到 sudoku.coach 压缩文本（SCv7_32_…）。'] }
  let version = 7
  let encoding = '32'
  let payload = token
  if (token.startsWith('SCv')) {
    const m = /^SCv(\d+)_(\d+)_(.+)$/.exec(token)
    if (!m) return { ok: false, errors: ['sudoku.coach 文本格式无法识别。'] }
    version = Number(m[1])
    encoding = m[2]
    payload = m[3]
    if (!Number.isFinite(version)) return { ok: false, errors: ['sudoku.coach 文本版本号无效。'] }
  } else if (token.startsWith('32_')) {
    encoding = '32'
    payload = token.slice(3)
  }
  let compressed
  try {
    if (encoding === '32') compressed = decodeScBase32(payload)
    else if (encoding === '16') {
      if (!/^(?:[0-9a-fA-F]{2})+$/.test(payload)) throw new Error('16_ 编码不是合法 hex')
      compressed = Uint8Array.from(payload.match(/../g).map((hex) => parseInt(hex, 16)))
    } else {
      return { ok: false, errors: ['暂不支持 sudoku.coach 文本的 ' + encoding + '_ 编码；请改用盘面 Copy Sudoku（Ctrl+C）或 Copy Sudoku (81 digits)（Ctrl+X）。'] }
    }
  } catch (err) {
    return { ok: false, errors: ['sudoku.coach 文本解码失败：' + String(err && err.message ? err.message : err)] }
  }
  let jsonText
  try {
    jsonText = await inflateZlibBytes(compressed)
  } catch (err) {
    return { ok: false, errors: ['sudoku.coach 文本解压失败：' + String(err && err.message ? err.message : err)] }
  }
  let state
  try { state = JSON.parse(jsonText) } catch (err) {
    return { ok: false, errors: ['sudoku.coach 文本解压后不是合法 JSON：' + String(err && err.message ? err.message : err)] }
  }
  if (!state || typeof state !== 'object') return { ok: false, errors: ['sudoku.coach 文本内容为空。'] }
  if (state.gridSize !== undefined && Number(state.gridSize) !== 9) {
    return { ok: false, errors: ['这是 ' + String(state.gridSize) + '×' + String(state.gridSize) + ' 的 sudoku.coach 题面，本页只支持经典 9×9。'] }
  }
  // 仅支持经典 3×3 宫：拼图/混沌用非标准 regions；杀手/对角线等变体带 givenConstraints。
  if (state.regions !== undefined && !isClassicRegions(state.regions)) {
    return { ok: false, errors: ['这是非经典 3×3 宫题面（拼图/混沌/变体区域），本页只支持经典 9×9。'] }
  }
  if (Array.isArray(state.givenConstraints) && state.givenConstraints.length > 0) {
    return { ok: false, errors: ['这是带额外约束的 sudoku.coach 变体题面（如杀手/对角线等），本页只支持经典 9×9。'] }
  }
  const given = state.givenDigits
  if (typeof given !== 'string' || !/^[0-9]{81}$/.test(given)) {
    return { ok: false, errors: ['sudoku.coach 文本里没有可用的 givenDigits（81 位题面）；请复制包含题面的盘面文本（Copy Sudoku / Ctrl+C）或 81 位题面（Ctrl+X）。'] }
  }
  return { ok: true, givenDigits: given, version, encoding }
}

function isClassicRegions(regions) {
  if (!Array.isArray(regions) || regions.length !== 81) return false
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 9; c += 1) {
    if (Number(regions[r * 9 + c]) !== Math.floor(r / 3) * 3 + Math.floor(c / 3) + 1) return false
  }
  return true
}

/**
 * 异步导入：先按 81 位/9 行解析；不行再尝试 sudoku.coach 压缩文本（SCv…_32_… / 32_…）。
 * 返回结构与 parsePuzzleText 相同，额外带 format: 'sudoku.coach' 时表示解压成功。
 */
export async function parsePuzzleTextAsync(raw) {
  const direct = parsePuzzleText(raw)
  if (direct.ok) return direct
  const text = String(raw === undefined || raw === null ? '' : raw)
  if (!extractCoachToken(text)) return direct
  const decoded = await decodeSudokuCoachText(text)
  if (!decoded.ok) return { ok: false, errors: decoded.errors, warnings: [] }
  const parsed = parsePuzzleText(decoded.givenDigits)
  if (!parsed.ok) {
    return { ok: false, errors: ['sudoku.coach 文本中的题面无效：' + parsed.errors.join('；')], warnings: parsed.warnings || [] }
  }
  return { ...parsed, format: 'sudoku.coach', coachVersion: decoded.version, coachEncoding: decoded.encoding }
}

/** 测试/调试：把 81 位题面（0=空）包装成 sudoku.coach SCv7_32_ 文本（用 zlib deflate 后的 base32）。 */
export async function encodeSudokuCoachText(givenDigits, extra = {}) {
  const state = { gridSize: 9, givenDigits: String(givenDigits), ...extra }
  if (typeof CompressionStream === 'undefined') throw new Error('CompressionStream unavailable')
  const cs = new CompressionStream('deflate')
  const writer = cs.writable.getWriter()
  const done = writer.write(new TextEncoder().encode(JSON.stringify(state))).then(() => writer.close())
  const reader = cs.readable.getReader()
  const chunks = []
  for (;;) { const { done: d, value } = await reader.read(); if (d) break; chunks.push(value) }
  await done
  let size = 0; for (const c of chunks) size += c.length
  const merged = new Uint8Array(size); let off = 0
  for (const c of chunks) { merged.set(c, off); off += c.length }
  return 'SCv7_32_' + encodeScBase32(merged)
}
