    /* ===== src/76-logic-tools.js — 逻辑工具面板（v2 网页专用）：9 组 18 个聚合工具 + 结果说明 ===== */
    // 2026-12-28 晚（续十八）用户：「测试页应该和正式页基本一样，然后多了数对之类的工具，路径应该是
    // 版本号」。v2 网页（/v2/）复用正式页 App/BoardCard，只额外传入 logicTools = { groups, runTool }；
    // 工具页签（快捷键 G）里点盘面候选数字多选（不选 = 整盘查找），点面板工具即由 lib/logic-tools.mjs
    // 的 runLogicTool 判定；命中即在同一条统一历史节点里补全缺失候选 + 删候选/填数，并显示命中说明。
    const LOGIC_TOOL_DEF = ['tools', '工具', 'G']

    /** Compact panel under the toolbar (webRight) — 9 group rows × 18 tool buttons + last result. */
    function LogicToolsPanel(props) {
      const groups = Array.isArray(props.groups) ? props.groups : []
      const selCount = Number(props.selectedCount) || 0
      const result = props.result && typeof props.result === 'object' ? props.result : null
      const busy = Boolean(props.busy)
      const onRun = typeof props.onRun === 'function' ? props.onRun : () => {}
      const muted = 'var(--sb-muted)'
      const btnBase = {
        appearance: 'none', WebkitAppearance: 'none', border: '1px solid var(--sb-control-border)', background: 'var(--sb-control-bg)', color: 'var(--sb-control-text)',
        borderRadius: '8px', padding: '4px 5px', fontSize: '11px', fontWeight: 650, lineHeight: 1.2, cursor: 'pointer', fontFamily: 'inherit',
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: '1 1 0', minWidth: 0, textAlign: 'center',
      }
      const status = result ? String(result.status || '') : ''
      const resultStyle = status === 'hit'
        ? { background: 'var(--sb-chip-bg)', border: '1px solid var(--sb-chip-border)', color: 'var(--sb-control-text)' }
        : status === 'miss' || status === 'elsewhere' || status === 'error'
          ? { background: 'rgba(178,58,48,.08)', border: '1px solid rgba(178,58,48,.28)', color: 'var(--sb-feedback-err)' }
          : { background: 'var(--sb-toolbar-bg)', border: '1px solid var(--sb-toolbar-border)', color: 'var(--sb-control-text)' }
      const whys = result && Array.isArray(result.whys) ? result.whys : []
      return h('div', {
        key: 'logic-tools', className: 'sb-logic-panel', 'data-sb-logic-tools': '', 'data-sb-logic-sel-count': String(selCount),
        style: { marginTop: '8px', padding: '10px 10px 9px', borderRadius: '14px', border: '1px solid var(--sb-toolbar-border)', background: 'var(--sb-control-bg)', color: 'var(--sb-control-text)', display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '11px', lineHeight: 1.35, flex: '0 0 auto', minWidth: 0 },
      },
        h('div', { key: 'head', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' } },
          h('span', { key: 't', style: { fontWeight: 800, fontSize: '12px', letterSpacing: '.02em' } }, '逻辑工具'),
          h('span', {
            key: 's', 'data-sb-tool-sel-count': '',
            style: { fontSize: '10px', fontWeight: 700, padding: '1px 7px', borderRadius: '999px', whiteSpace: 'nowrap', color: selCount ? 'var(--sb-chip-text)' : muted, background: selCount ? 'var(--sb-chip-bg)' : 'transparent', border: '1px solid ' + (selCount ? 'var(--sb-chip-border)' : 'transparent') },
          }, selCount ? '已选 ' + String(selCount) + ' 个候选' : '整盘查找（未选候选）')
        ),
        h('div', { key: 'hint', style: { fontSize: '10px', color: muted, lineHeight: 1.45 } }, '先在盘面点候选数字多选（不选 = 整盘查找）→ 点工具即应用；每次应用记入时间轴，可撤销。'),
        h('div', { key: 'groups', style: { display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '2px' } },
          groups.map((group) => h('div', { key: 'g:' + group.id, 'data-sb-logic-group': group.id, style: { display: 'flex', alignItems: 'center', gap: '5px', minWidth: 0 } },
            h('span', { key: 'gl', title: group.hint || group.label, style: { flex: '0 0 38px', fontSize: '10px', fontWeight: 750, color: muted, letterSpacing: '.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, group.label),
            h('div', { key: 'gt', style: { flex: '1 1 auto', display: 'flex', flexWrap: 'wrap', gap: '4px', minWidth: 0 } },
              (group.tools || []).map((tool) => h('button', {
                key: 't:' + tool.id, type: 'button', className: 'sb-logic-tool', 'data-sb-logic-tool': tool.id, 'data-sb-logic-tool-group': group.id, 'data-sb-logic-tool-label': tool.label,
                title: tool.hint || tool.label, 'aria-label': (tool.hint || tool.label), disabled: busy, onClick: () => onRun(tool.id), style: btnBase,
              }, String(tool.label || '').replace(/（[^）]*）/g, '')))
            )
          ))
        ),
        result ? h('div', {
          key: 'result', className: 'sb-logic-result', 'data-sb-tool-result': '', 'data-sb-tool-status': status,
          'data-sb-tool-label': String(result.label || ''), 'data-sb-tool-matched': (result.matchedNames || []).join('、'),
          'data-sb-tool-elim': (result.eliminations || []).map((e) => e.cell + ':' + e.digit).join(' '), 'data-sb-tool-place': (result.placements || []).map((p) => p.cell + '=' + p.digit).join(' '),
          'data-sb-tool-pattern': (result.patternCells || []).join(' '),
          style: Object.assign({ marginTop: '2px', padding: '6px 8px', borderRadius: '9px', fontSize: '10.5px', lineHeight: 1.5, wordBreak: 'break-word', whiteSpace: 'pre-wrap' }, resultStyle),
        },
          h('div', { key: 'tx', style: { fontWeight: status === 'hit' ? 750 : 650 } }, result.text || ''),
          whys.length ? h('div', { key: 'whys', style: { marginTop: '3px', color: muted, fontSize: '10px', lineHeight: 1.45 } },
            whys.map((w, i) => h('div', { key: 'w:' + i }, '· ' + w.name + '：' + w.explanation))) : null
        ) : null
      )
    }
