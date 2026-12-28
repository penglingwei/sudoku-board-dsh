    /* ===== src/76-logic-tools.js — 逻辑工具（续十八→续十九）：工具键定义 + 结果卡片 ===== */
    // 2026-12-28 晚（续十八→续十九）用户：
    //   「工具现在下面分了很多栏，是因为工具太多了…就数链、ALS、数对这仨吧…『鱼』这个工具，不管带不带
    //     鱼鳍，都包含在这个按键里」（19:06–19:09）
    //   「都不用『更多』，你就是这几个键。之前其他工具是放数字啊、颜色啊，咱们就放这几个子工具」（19:10）
    //   「怎么爽怎么来…手工标注那些都是无聊的东西」（19:11）
    // ⇒ 网页的工具页签只剩 5 个主键：数对 / 数链 / 翼 / 鱼 / ALS（+ 清空所选），排在原来数字键的 3 列
    //   网格里（75-render-ui.js 的 options 区）；不再有下面的 9 组 18 按钮面板、也没有「更多」。
    //   点一下 = 跑该家族的全部检测器（lib/logic-tools.mjs 的 LOGIC_FAMILY_TOOLS：数对/数链/翼/鱼，
    //   自动判断命中哪一种并一起应用）；ALS = 切到 ALS 页签（构建器 / 查看清除）。
    //   运行后只在工具条下方显示一张结果卡片（LogicResultView：命中/未命中 + 具体技巧 + 说明 + 可撤销）。
    const LOGIC_TOOL_DEF = ['tools', '工具', 'G']

    /** Compact result card under the toolbar — only rendered after a tool run. */
    function LogicResultView(props) {
      const result = props && props.result && typeof props.result === 'object' ? props.result : null
      if (!result) return null
      const status = String(result.status || '')
      const hit = status === 'hit'
      const bad = status === 'miss' || status === 'elsewhere' || status === 'error'
      const whys = Array.isArray(result.whys) ? result.whys : []
      const names = Array.isArray(result.matchedNames) ? result.matchedNames : []
      const accent = hit ? '#177a4c' : bad ? 'var(--sb-feedback-err)' : 'var(--sb-muted)'
      const tint = hit ? 'rgba(23,122,76,.07)' : bad ? 'rgba(178,58,48,.07)' : 'var(--sb-toolbar-bg)'
      const border = hit ? 'rgba(23,122,76,.30)' : bad ? 'rgba(178,58,48,.28)' : 'var(--sb-toolbar-border)'
      const pill = hit ? '命中' : status === 'inert' ? '成立' : status === 'elsewhere' ? '不在所选' : status === 'error' ? '出错' : '未命中'
      return h('div', {
        key: 'logic-result', className: 'sb-logic-result-card', 'data-sb-logic-result': '', 'data-sb-tool-result': '', 'data-sb-tool-status': status,
        'data-sb-tool-label': String(result.label || ''), 'data-sb-tool-matched': names.join('、'),
        'data-sb-tool-elim': (result.eliminations || []).map((e) => e.cell + ':' + e.digit).join(' '),
        'data-sb-tool-place': (result.placements || []).map((p) => p.cell + '=' + p.digit).join(' '),
        'data-sb-tool-pattern': (result.patternCells || []).join(' '),
        role: 'status', 'aria-live': 'polite',
        style: {
          marginTop: '8px', padding: '9px 10px 8px', borderRadius: '14px', border: '1px solid ' + border, borderLeft: '3px solid ' + accent,
          background: tint, color: 'var(--sb-control-text)', display: 'flex', flexDirection: 'column', gap: '4px',
          boxShadow: '0 6px 16px -12px rgba(15,23,42,.5)',
        },
      },
        h('div', { key: 'head', style: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
          h('span', {
            key: 'pill', 'data-sb-tool-status-pill': '',
            style: { fontSize: '9.5px', fontWeight: 800, letterSpacing: '.05em', padding: '1px 6px', borderRadius: '999px', color: '#fff', background: accent, flex: '0 0 auto' },
          }, pill),
          h('span', { key: 'label', style: { fontSize: '11.5px', fontWeight: 800, letterSpacing: '.02em' } }, String(result.label || '')),
          names.length && names.join('、') !== result.label
            ? h('span', { key: 'names', 'data-sb-tool-names': '', style: { fontSize: '10.5px', fontWeight: 700, color: accent } }, names.join('、'))
            : null,
          hit ? h('span', { key: 'undoHint', style: { marginLeft: 'auto', fontSize: '9.5px', color: 'var(--sb-muted)', whiteSpace: 'nowrap' } }, '已记入时间轴 · 可撤销') : null,
        ),
        h('div', { key: 'tx', 'data-sb-tool-text': '', style: { fontSize: '11px', lineHeight: 1.55, fontWeight: hit ? 650 : 600, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, result.text || ''),
        whys.length ? h('div', { key: 'whys', style: { marginTop: '1px', color: 'var(--sb-muted)', fontSize: '10px', lineHeight: 1.5 } },
          whys.map((w, i) => h('div', { key: 'w:' + i, 'data-sb-tool-why': '' }, '· ' + w.name + '：' + w.explanation))) : null
      )
    }
