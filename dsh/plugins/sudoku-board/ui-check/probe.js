// Snapshot probe evaluated inside the page with Runtime.evaluate. Returns a
// plain JSON measurement of the rendered card; checks.mjs does the analysis.
(() => {
  const num = (v) => {
    if (v === null || v === undefined || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  const round = (n) => Math.round(n * 1000) / 1000
  const rectOf = (el) => {
    const r = el.getBoundingClientRect()
    return {
      x: round(r.x), y: round(r.y), left: round(r.left), top: round(r.top),
      right: round(r.right), bottom: round(r.bottom),
      width: round(r.width), height: round(r.height),
    }
  }
  const styleOf = (el) => {
    const s = getComputedStyle(el)
    return {
      display: s.display, visibility: s.visibility, opacity: s.opacity,
      color: s.color, backgroundColor: s.backgroundColor, cursor: s.cursor,
      whiteSpace: s.whiteSpace, overflowX: s.overflowX, position: s.position,
    }
  }
  const elInfo = (el, btn) => {
    if (!el) return null
    return {
      tagName: el.tagName,
      text: el.textContent,
      rect: rectOf(el),
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      style: styleOf(el),
      insideButton: Boolean(btn && (el === btn || btn.contains(el))),
    }
  }

  const chat = document.querySelector('.chat')
  const figure = chat ? chat.querySelector('figure') : null
  const svgs = figure ? Array.from(figure.querySelectorAll('svg')) : []
  const svg = svgs[0] || null

  let viewBox = null
  if (svg) {
    try {
      const vb = svg.viewBox && svg.viewBox.baseVal
      if (vb) viewBox = { x: vb.x, y: vb.y, width: vb.width, height: vb.height }
    } catch {}
  }

  const rects = svg ? Array.from(svg.querySelectorAll('rect')).map((el) => {
    const cs = getComputedStyle(el)
    return {
      x: num(el.getAttribute('x')), y: num(el.getAttribute('y')),
      width: num(el.getAttribute('width')), height: num(el.getAttribute('height')),
      rx: num(el.getAttribute('rx')),
      fillAttr: el.getAttribute('fill'), strokeAttr: el.getAttribute('stroke'),
      fill: cs.fill, stroke: cs.stroke,
      strokeWidth: num(parseFloat(cs.strokeWidth)),
    }
  }) : []

  const lines = svg ? Array.from(svg.querySelectorAll('line')).map((el) => {
    const cs = getComputedStyle(el)
    return {
      x1: num(el.getAttribute('x1')), y1: num(el.getAttribute('y1')),
      x2: num(el.getAttribute('x2')), y2: num(el.getAttribute('y2')),
      stroke: cs.stroke,
      strokeWidth: num(parseFloat(cs.strokeWidth)),
      strokeLinecap: cs.strokeLinecap,
    }
  }) : []

  const texts = svg ? Array.from(svg.querySelectorAll('text')).map((el) => {
    const cs = getComputedStyle(el)
    let bbox = null
    try {
      const b = el.getBBox()
      bbox = { x: round(b.x), y: round(b.y), width: round(b.width), height: round(b.height) }
    } catch {}
    return {
      content: el.textContent,
      x: num(el.getAttribute('x')), y: num(el.getAttribute('y')),
      fill: cs.fill, stroke: cs.stroke,
      strokeWidth: num(parseFloat(cs.strokeWidth)),
      paintOrder: cs.paintOrder,
      fontSize: num(parseFloat(cs.fontSize)),
      fontWeight: String(cs.fontWeight),
      textAnchor: cs.textAnchor,
      dominantBaseline: cs.dominantBaseline,
      bbox,
      screen: rectOf(el),
    }
  }) : []

  const metaEl = figure ? figure.querySelector('[data-sb-meta]') : null
  const idEl = figure ? figure.querySelector('[data-sb-id]') : null
  const stateEl = figure ? figure.querySelector('[data-sb-state]') : null
  const tagEl = figure ? figure.querySelector('[data-sb-tag-value]') : null
  const fbEl = figure ? figure.querySelector('[data-sb-tag-feedback]') : null
  const editedEl = figure ? figure.querySelector('[data-sb-edited]') : null
  const toolbarEl = figure ? figure.querySelector('[data-sb-toolbar]') : null
  const actionEls = figure ? Array.from(figure.querySelectorAll('[data-sb-tag-action]')) : []
  const toolbarInfo = toolbarEl ? {
    ...elInfo(toolbarEl, null),
    tabs: Array.from(toolbarEl.querySelectorAll('[data-sb-tool]')).map((el) => ({
      key: el.getAttribute('data-sb-tool'), tagName: el.tagName, text: el.textContent,
      pressed: el.getAttribute('aria-pressed'), rect: rectOf(el),
    })),
    options: Array.from(toolbarEl.querySelectorAll('[data-sb-option]')).map((el) => ({
      key: el.getAttribute('data-sb-option'), tagName: el.tagName, text: el.textContent,
      pressed: el.getAttribute('aria-pressed'), disabled: el.disabled === true, rect: rectOf(el),
    })),
    selected: (() => {
      const el = toolbarEl.querySelector('[data-sb-selected]')
      return el ? { text: el.textContent, cell: el.getAttribute('data-sb-selected'), rect: rectOf(el) } : null
    })(),
    reset: (() => {
      const el = toolbarEl.querySelector('[data-sb-reset]')
      return el ? { text: el.textContent, disabled: el.disabled === true, rect: rectOf(el) } : null
    })(),
  } : null

  const meta = {
    metaCount: document.querySelectorAll('[data-sb-meta]').length,
    idCount: document.querySelectorAll('[data-sb-id]').length,
    stateCount: document.querySelectorAll('[data-sb-state]').length,
    tagValueCount: document.querySelectorAll('[data-sb-tag-value]').length,
    feedbackCount: document.querySelectorAll('[data-sb-tag-feedback]').length,
    tagActionCount: document.querySelectorAll('[data-sb-tag-action]').length,
    toolbarCount: document.querySelectorAll('[data-sb-toolbar]').length,
    cellCount: figure ? figure.querySelectorAll('[data-cell]').length : 0,
    selectionCount: figure ? figure.querySelectorAll('[data-sb-selection]').length : 0,
    meta: elInfo(metaEl, null),
    id: elInfo(idEl, null),
    state: elInfo(stateEl, null),
    tagValue: elInfo(tagEl, null),
    edited: editedEl ? elInfo(editedEl, null) : null,
    actions: actionEls.map((el) => ({
      key: el.getAttribute('data-sb-tag-action'),
      tagName: el.tagName,
      type: el.getAttribute('type'),
      text: el.textContent,
      title: el.getAttribute('title'),
      ariaLabel: el.getAttribute('aria-label'),
      disabled: el.disabled === true,
      rect: rectOf(el),
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      style: styleOf(el),
      insideFigure: Boolean(figure && figure.contains(el)),
    })),
    feedback: fbEl ? {
      ...elInfo(fbEl, null),
      role: fbEl.getAttribute('role'),
      ariaLive: fbEl.getAttribute('aria-live'),
    } : null,
    toolbar: toolbarInfo,
    insertedTags: Array.isArray(window.__insertedTags) ? window.__insertedTags.map((x) => ({ ...x })) : null,
    snapshots: Array.isArray(window.__snapshots) ? window.__snapshots.map((x) => JSON.parse(JSON.stringify(x))) : null,
    tagMode: window.__tagMode,
    snapshotMode: window.__snapshotMode,
  }

  const descendants = figure ? Array.from(figure.querySelectorAll('*')).map((el) => {
    const r = rectOf(el)
    const cls = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '')
    const cs = getComputedStyle(el)
    return { tag: el.tagName.toLowerCase(), cls, rect: r, display: cs.display, visibility: cs.visibility }
  }).filter((d) => d.rect.width > 0 && d.rect.height > 0) : []

  return {
    url: location.href,
    title: document.title,
    viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
    page: {
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      clientWidth: document.documentElement.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
      bodyScrollHeight: document.body.scrollHeight,
    },
    chat: chat ? {
      rect: rectOf(chat),
      clientWidth: chat.clientWidth,
      clientHeight: chat.clientHeight,
      scrollWidth: chat.scrollWidth,
      scrollHeight: chat.scrollHeight,
      style: styleOf(chat),
    } : null,
    figure: figure ? {
      rect: rectOf(figure),
      clientWidth: figure.clientWidth,
      clientHeight: figure.clientHeight,
      scrollWidth: figure.scrollWidth,
      scrollHeight: figure.scrollHeight,
      text: figure.innerText,
      descendants,
    } : null,
    svg: svg ? {
      count: svgs.length,
      rect: rectOf(svg),
      viewBox,
      viewBoxAttr: svg.getAttribute('viewBox'),
      role: svg.getAttribute('role'),
      ariaLabel: svg.getAttribute('aria-label'),
    } : { count: 0, rect: null, viewBox: null },
    rects,
    lines,
    texts,
    meta,
    errors: Array.isArray(window.__errors) ? window.__errors.slice() : [],
  }
})()
