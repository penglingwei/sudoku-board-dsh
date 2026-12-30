    /* ===== src/76-logic-tools.js — 逻辑工具（续十八→续十九）：工具键定义 + 结果卡片 ===== */
    // 2026-12-28 晚（续十八→续十九）用户：
    //   「工具现在下面分了很多栏，是因为工具太多了…就数链、ALS、数对这仨吧…『鱼』这个工具，不管带不带
    //     鱼鳍，都包含在这个按键里」（19:06–19:09）
    //   「都不用『更多』，你就是这几个键。之前其他工具是放数字啊、颜色啊，咱们就放这几个子工具」（19:10）
    //   「怎么爽怎么来…手工标注那些都是无聊的东西」（19:11）
    // ⇒ 网页的工具页签只剩 5 个主键：数对 / 数链 / 翼 / 鱼 / ALS（+ 清空所选），排在原来数字键的 3 列
    //   网格里（75-render-ui.js 的 options 区）；不再有下面的 9 组 18 按钮面板、也没有「更多」。
    //   点一下 = 跑该家族的全部检测器（lib/logic-tools.mjs 的 LOGIC_FAMILY_TOOLS：数对/数链/翼/鱼，
    //   自动判断命中哪一种并一起应用）；ALS = 进入 ALS 构建 / 查看清除（ALS 是工具页签里的第 5 个键）。
    //   运行后只在工具条下方显示一张结果卡片（LogicResultView：命中/未命中 + 具体技巧 + 说明 + 可撤销）。
    // 续二十 (2026-12-28 20:14 user): 「测试页里 "ALS" 去掉，然后 "工具"放到 "ALS"的位置，快捷键还是F」
    //   ⇒ 工具页签排到最后（原 ALS 的位置），快捷键 F；ALS 不再是独立页签（仍在工具页签里点开）。
    const LOGIC_TOOL_DEF = ['tools', '逻辑', 'F']

    /** Compact result card under the toolbar — only rendered after a tool run. */
    function LogicResultView(props) {
      const result = props && props.result && typeof props.result === 'object' ? props.result : null
      if (!result) return null
      const status = String(result.status || '')
      const hit = status === 'hit'
      const preview = status === 'preview'
      const bad = status === 'miss' || status === 'elsewhere' || status === 'error'
      const whys = Array.isArray(result.whys) ? result.whys : []
      const names = Array.isArray(result.matchedNames) ? result.matchedNames : []
      // 续二十 (20:55 user): the aggregated button recognises the fine-grained technique(s)
      // (显性/隐性数对, X链, 摩天楼, XY-Wing, 三剑鱼, 带鳍 X翼 …) — show THAT as the primary
      // title of the result card; the family/button name (数对/数链/翼/鱼) becomes a small tag.
      const strategy = names.join('、')
      const family = String(result.label || '')
      const accent = hit ? '#177a4c' : preview ? '#8a5a00' : bad ? 'var(--sb-feedback-err)' : 'var(--sb-muted)'
      const tint = hit ? 'rgba(23,122,76,.07)' : preview ? 'rgba(202,138,4,.09)' : bad ? 'rgba(178,58,48,.07)' : 'var(--sb-toolbar-bg)'
      const border = hit ? 'rgba(23,122,76,.30)' : preview ? 'rgba(202,138,4,.42)' : bad ? 'rgba(178,58,48,.28)' : 'var(--sb-toolbar-border)'
      const pill = hit ? (result.executed ? '已执行' : '命中') : preview ? '待执行' : status === 'inert' ? '成立' : status === 'need-selection' ? '先选候选' : status === 'elsewhere' ? '不在所选' : status === 'error' ? '出错' : '未命中'
      // 续四十五（15:37 用户「『数环』和『翼』也实现成类似『数链』和『ALS』一样的模式，先显示笔记和执行按钮」）：
      // 预览态结果卡提示按家族区分（链 / 环 / 翼），其余不变。
      const previewHint = family === '翼' ? '模式格已框出，红框/红线 = 待删候选' : family === '数环' ? '环/链已画在盘面，红框/红线 = 待删候选' : '链已画在盘面，红框/红线 = 待删候选'
      return h('div', {
        key: 'logic-result', className: 'sb-logic-result-card', 'data-sb-logic-result': '', 'data-sb-tool-result': '', 'data-sb-tool-status': status,
        'data-sb-tool-label': String(result.label || ''), 'data-sb-tool-matched': names.join('、'),
        'data-sb-tool-elim': (result.eliminations || []).map((e) => e.cell + ':' + e.digit).join(' '),
        'data-sb-tool-place': (result.placements || []).map((p) => p.cell + '=' + p.digit).join(' '),
        'data-sb-tool-pattern': (result.patternCells || []).join(' '),
        'data-sb-tool-executed': result.executed ? 'true' : undefined,
        'data-sb-tool-ghost': (result.ghostE || []).map((e) => e.cell + ':' + e.digit).join(' '),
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
          strategy
            ? h('span', { key: 'strategy', 'data-sb-tool-strategy': '', 'data-sb-tool-names': '', style: { fontSize: '12.5px', fontWeight: 800, letterSpacing: '.01em', color: hit ? '#0f5d38' : accent } }, strategy)
            : null,
          family && family !== strategy
            ? h('span', {
              key: 'family', 'data-sb-tool-family': '', title: '按钮：' + family,
              style: { fontSize: '10px', fontWeight: 700, color: 'var(--sb-muted)', border: '1px solid var(--sb-toolbar-border)', borderRadius: '999px', padding: '0 6px', lineHeight: '1.65', flex: '0 0 auto' },
            }, family)
            : (!strategy ? h('span', { key: 'label', style: { fontSize: '11.5px', fontWeight: 800, letterSpacing: '.02em' } }, family) : null),
          preview
            ? h('span', { key: 'undoHint', style: { marginLeft: 'auto', fontSize: '9.5px', color: 'var(--sb-muted)', whiteSpace: 'nowrap' } }, '预览 · 未写入时间轴')
            : (hit ? h('span', { key: 'undoHint', style: { marginLeft: 'auto', fontSize: '9.5px', color: 'var(--sb-muted)', whiteSpace: 'nowrap' } }, result.executed ? '已执行 · 已记入时间轴' : '已记入时间轴 · 可撤销') : null),
        ),
        h('div', { key: 'tx', 'data-sb-tool-text': '', style: { fontSize: '11px', lineHeight: 1.55, fontWeight: hit || preview ? 650 : 600, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, result.text || ''),
        preview ? h('div', { key: 'actions', 'data-sb-tool-actions': '', style: { display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px', flexWrap: 'wrap' } },
          h('button', {
            key: 'exec', type: 'button', 'data-sb-tool-execute': '',
            onClick: () => { if (typeof props.onExecute === 'function') props.onExecute() },
            title: '按当前预览执行删数/填数（记入时间轴，可撤销）',
            style: { padding: '4px 12px', borderRadius: '999px', border: '1px solid #8a5a00', background: '#a86b00', color: '#fff', fontFamily: 'inherit', fontSize: '11px', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' },
          }, '执行'),
          h('button', {
            key: 'cancel', type: 'button', 'data-sb-tool-cancel': '',
            onClick: () => { if (typeof props.onCancel === 'function') props.onCancel() },
            title: '取消本次预览（盘面不变）',
            style: { padding: '4px 10px', borderRadius: '999px', border: '1px solid var(--sb-toolbar-border)', background: 'transparent', color: 'var(--sb-muted)', fontFamily: 'inherit', fontSize: '11px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' },
          }, '取消'),
          h('span', { key: 'hint', 'data-sb-preview-hint': '', style: { fontSize: '9.5px', color: 'var(--sb-muted)' } }, previewHint),
        ) : null,
        whys.length ? h('div', { key: 'whys', style: { marginTop: '1px', color: 'var(--sb-muted)', fontSize: '10px', lineHeight: 1.5 } },
          whys.map((w, i) => h('div', { key: 'w:' + i, 'data-sb-tool-why': '' }, '· ' + w.name + '：' + w.explanation))) : null
      )
    }
