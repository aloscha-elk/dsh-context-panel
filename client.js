/**
 * Client half of the context meter bundle.
 *
 * The shipped composer renders its context-occupancy ring (the "25%" button and
 * its small System/Tools/Messages popover) as hardcoded composer chrome, not as
 * a plugin slot. This bundle therefore:
 *   1. renders its own ring + percentage in the composer dock, in the same spot;
 *   2. suppresses the shipped ring while it is mounted, so there is exactly one;
 *   3. opens a detailed context-composition panel instead of the small popover.
 *
 * Figures come from the token-meter client projections (`contextPressure`,
 * `contextBreakdown`). The split of the message share into your messages / model
 * replies / tool work is estimated from loaded text length, then scaled to the
 * metered message total.
 */
window.__ModuleLoader__.load({
  id: 'dsh-context-panel',
  factory(require) {
    const React = require('react');
    const { createPortal } = require('react-dom');

    const NS = 'dsh-context-panel';
    const RADIUS = 5.5;
    const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

    //#region styles
    const CSS = [
      '.tp-root{flex:none;display:inline-flex}',
      '.tp-meter{box-sizing:border-box;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-tertiary);font-family:inherit;font-size:var(--dsh-content-font-size-secondary,13px);font-variant-numeric:tabular-nums;line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));white-space:nowrap;cursor:pointer;background:0 0;border:none;flex:none;align-items:center;gap:6px;padding:1px 8px;display:inline-flex}',
      '.tp-meter[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}',
      '@media (hover:hover){.tp-meter:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}}',
      '.tp-track{fill:none;stroke:var(--dsw-alias-border-l3);stroke-width:2px}',
      '.tp-fill{fill:none;stroke:var(--dsw-alias-label-tertiary);stroke-width:2px;stroke-linecap:round}',
      '.tp-panel{position:fixed;z-index:1100;box-sizing:border-box;width:min(364px,calc(100vw - 24px));border:0;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);backdrop-filter:var(--dsw-menu-backdrop-filter);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);cursor:default;padding:14px 16px 13px;font-size:12px;line-height:18px;overflow:hidden auto}',
      '.tp-head-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:6px}',
      '.tp-heading{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;line-height:20px;flex:none}',
      '.tp-summary{display:flex;align-items:baseline;justify-content:space-between;gap:12px}',
      '.tp-filled{color:var(--dsw-alias-label-primary);font-size:14px;font-weight:600;line-height:22px;font-variant-numeric:tabular-nums}',
      '.tp-figures{color:var(--dsw-alias-label-tertiary);font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.tp-bar{display:flex;gap:1px;height:8px;margin:10px 0 12px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);overflow:hidden}',
      '.tp-segment{flex:none;min-width:2px;height:100%;border-radius:1px;background:var(--tp-tint,var(--dsw-alias-label-tertiary))}',
      '.tp-free{flex:1;min-width:2px;height:100%;background:var(--dsw-alias-interactive-bg-hover)}',
      '.tp-rows{margin:0;padding:0}',
      '.tp-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:baseline;gap:12px;padding:2px 0}',
      '.tp-row dt{display:flex;align-items:center;min-width:0;margin:0;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.tp-row dd{margin:0;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);text-align:right}',
      '.tp-row dd.tp-pct{color:var(--dsw-alias-label-tertiary);min-width:56px}',
      '.tp-dot{flex:none;width:8px;height:8px;border-radius:2px;margin-right:8px;background:var(--tp-tint,var(--dsw-alias-label-tertiary))}',
      '.tp-note{margin-top:8px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}',
      '.tp-model{margin:0;min-width:0;max-width:62%;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.tp-stale{margin-top:8px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-module-platform,#00000014);color:var(--dsw-alias-state-warn-label,var(--dsw-alias-label-secondary));padding:6px 8px;font-size:11px;line-height:16px}',
      '.tp-system{--tp-tint:var(--dsw-static-neutral-bluish-400,#98a1ad)}',
      '.tp-toolsDefs{--tp-tint:var(--dsw-static-purple-400,#a78bfa)}',
      '.tp-user{--tp-tint:var(--dsw-static-blue-450,#4f8cff)}',
      '.tp-assistant{--tp-tint:#3fbfae}',
      '.tp-toolWork{--tp-tint:var(--dsw-static-orange-400,#f0a742)}',
      // The shipped meter is composer chrome rather than a slot; hide the copy this
      // plugin replaces while its own meter is mounted.
      'html[data-dsh-context-meter="on"] [data-composer-dock] > span:last-child:not(.tp-root){display:none!important}'
    ].join('\n');
    //#endregion

    //#region dictionaries
    const en = {
      'meter.aria': 'Context used: {percent}%',
      'meter.title': 'Context usage',
      'panel.title': 'Context',
      'panel.filled': 'Filled {percent}%',
      'panel.aria': 'Context usage breakdown',
      'row.system': 'System prompt',
      'row.toolsDefs': 'Tool definitions',
      'row.user': 'Your messages',
      'row.assistant': 'Model replies',
      'row.toolWork': 'Tool work',
      'row.messages': 'Messages',
      'row.free': 'Free',
      'panel.stale': 'The window is measured for {last}; it updates after the first reply with {next}.',
      'note': 'Shares by type are estimated from text length.',
      'lessThan': '<{value}%',
      'kilo': '{value}K',
      'mega': '{value}M'
    };
    const ru = {
      'meter.aria': 'Контекст: использовано {percent}%',
      'meter.title': 'Заполнение контекста',
      'panel.title': 'Контекст',
      'panel.filled': 'Заполнено {percent}%',
      'panel.aria': 'Состав контекста',
      'row.system': 'Системный промпт',
      'row.toolsDefs': 'Определения инструментов',
      'row.user': 'Ваши сообщения',
      'row.assistant': 'Ответы модели',
      'row.toolWork': 'Работа инструментов',
      'row.messages': 'Сообщения',
      'row.free': 'Свободно',
      'panel.stale': 'Окно измерено для {last}; обновится после первого ответа с {next}.',
      'note': 'Доли по типам — оценка по длине текста.',
      'lessThan': '<{value}%',
      'kilo': '{value} тыс.',
      'mega': '{value} млн'
    };
    //#endregion

    //#region helpers
    /**
     * Resolve bounded display occupancy from the token-meter pressure projection.
     * @param {object|undefined} pressure - `contextPressure` projection value.
     * @returns {{percent:number, usedTokens:number, contextWindow:number}|null}
     */
    function contextOccupancy(pressure) {
      const usedTokens = pressure?.projectedTokens ?? pressure?.pressureTokens;
      if (usedTokens === undefined || pressure?.contextWindow === undefined) return null;
      return {
        percent: Math.min(100, Math.round((usedTokens / pressure.contextWindow) * 100)),
        usedTokens,
        contextWindow: pressure.contextWindow
      };
    }

    /**
     * Read the localizable decimal formatting of the active host locale.
     * @param {object|undefined} localeFace - client locale service, when injected.
     * @returns {string} best-effort active locale id.
     */
    function activeLocaleId(localeFace) {
      try {
        return localeFace?.getSnapshot?.().active ?? 'en';
      } catch {
        return 'en';
      }
    }

    /** Visible text of one user/assistant content block; unknown blocks contribute nothing. */
    function blockText(block) {
      if (block === null || typeof block !== 'object') return '';
      if ((block.type === 'text' || block.type === 'reasoning') && typeof block.text === 'string') return block.text;
      if (typeof block.text === 'string') return block.text;
      // Assistant tool-call blocks carry the requested arguments as model output text.
      if ((block.kind === 'tool-call' || block.type === 'tool-call') && typeof block.argsRaw === 'string') return block.argsRaw;
      return '';
    }

    /**
     * Read one payload field from a Chat view node. The `legacy.nodes` slice stores
     * flattened data nodes (`node.content`, `node.blocks`), while registered entries
     * may hand over `{ kind, data }` wrappers; accept both.
     */
    function nodeField(node, name) {
      if (node !== null && typeof node === 'object' && node[name] !== undefined) return node[name];
      const data = node?.data;
      return data !== null && typeof data === 'object' ? data[name] : undefined;
    }

    /** Character weight of a raw argument payload, whatever shape it arrived in. */
    function argumentsChars(value) {
      if (typeof value === 'string') return value.length;
      if (value === null || value === undefined) return 0;
      try {
        return JSON.stringify(value).length;
      } catch {
        return 0;
      }
    }

    /**
     * Character weight of one Chat node, grouped by the row it feeds.
     * @param {object} node - Chat view node from `useChat((s) => s.legacy.nodes)`.
     * @returns {{user:number, assistant:number, tools:number}}
     */
    function nodeChars(node) {
      const zero = { user: 0, assistant: 0, tools: 0 };
      if (node === null || typeof node !== 'object') return zero;
      if (node.kind === 'user' || node.kind === 'steering' || node.kind === 'context') {
        const content = nodeField(node, 'content');
        return { ...zero, user: Array.isArray(content) ? content.reduce((sum, block) => sum + blockText(block).length, 0) : 0 };
      }
      if (node.kind === 'assistant') {
        const blocks = nodeField(node, 'blocks');
        return { ...zero, assistant: Array.isArray(blocks) ? blocks.reduce((sum, block) => sum + blockText(block).length, 0) : 0 };
      }
      if (node.kind === 'tool-result') {
        const content = nodeField(node, 'content');
        const call = argumentsChars(nodeField(node, 'call')?.argsRaw);
        return {
          ...zero,
          tools: call + (Array.isArray(content) ? content.reduce((sum, block) => sum + blockText(block).length + argumentsChars(block?.arguments), 0) : 0)
        };
      }
      if (node.kind === 'tool-call') {
        const own = argumentsChars(nodeField(node, 'argsRaw') ?? nodeField(node, 'args'));
        const children = nodeField(node, 'subCalls');
        return {
          ...zero,
          tools: own + (Array.isArray(children) ? children.reduce((sum, child) => sum + nodeChars(child).tools, 0) : 0)
        };
      }
      return zero;
    }

    /**
     * Fold loaded Chat nodes into the relative weight of the three message rows.
     * @param {object[]|undefined} nodes - loaded Chat view nodes.
     * @returns {{user:number, assistant:number, tools:number}|null} weights, or null when nothing is loaded.
     */
    function messageWeights(nodes) {
      if (!Array.isArray(nodes) || nodes.length === 0) return null;
      const total = { user: 0, assistant: 0, tools: 0 };
      for (const node of nodes) {
        const weight = nodeChars(node);
        total.user += weight.user;
        total.assistant += weight.assistant;
        total.tools += weight.tools;
      }
      return total.user + total.assistant + total.tools > 0 ? total : null;
    }

    /**
     * Compose every display figure from the projections and the loaded window.
     * @param {object} input - pressure/breakdown projections and loaded chat nodes.
     * @returns {object|null} view model, or null when no capacity is known.
     */
    function buildModel({ pressure, breakdown, nodes }) {
      const occupancy = contextOccupancy(pressure);
      if (occupancy === null) return null;
      const { percent, usedTokens, contextWindow } = occupancy;
      const freeTokens = Math.max(0, contextWindow - usedTokens);
      const parts = [];

      const systemTokens = Math.max(0, breakdown?.systemTokens ?? 0);
      const toolsTokens = Math.max(0, breakdown?.toolsTokens ?? 0);
      const messageTokens = Math.max(0, breakdown?.messageTokens ?? 0);
      const weights = messageTokens > 0 ? messageWeights(nodes) : null;

      if (systemTokens > 0) parts.push({ key: 'row.system', tokens: systemTokens, color: 'tp-system' });
      if (toolsTokens > 0) parts.push({ key: 'row.toolsDefs', tokens: toolsTokens, color: 'tp-toolsDefs' });
      if (messageTokens > 0) {
        if (weights !== null) {
          const sum = weights.user + weights.assistant + weights.tools;
          if (weights.user > 0) parts.push({ key: 'row.user', tokens: (messageTokens * weights.user) / sum, color: 'tp-user' });
          if (weights.assistant > 0) parts.push({ key: 'row.assistant', tokens: (messageTokens * weights.assistant) / sum, color: 'tp-assistant' });
          if (weights.tools > 0) parts.push({ key: 'row.toolWork', tokens: (messageTokens * weights.tools) / sum, color: 'tp-toolWork' });
        } else {
          parts.push({ key: 'row.messages', tokens: messageTokens, color: 'tp-user' });
        }
      }
      // Without a composition projection the filled share is the only known part.
      if (parts.length === 0 && usedTokens > 0) {
        parts.push({ key: 'row.messages', tokens: usedTokens, color: 'tp-user' });
      }

      const partsTotal = parts.reduce((sum, part) => sum + part.tokens, 0);
      const rows = parts.map((part) => ({
        key: part.key,
        tokens: part.tokens,
        percent: partsTotal > 0 ? (usedTokens * (part.tokens / partsTotal) / contextWindow) * 100 : 0,
        color: part.color
      }));
      const segments = parts.map((part) => ({
        key: part.key,
        color: part.color,
        width: partsTotal > 0 ? (percent * part.tokens) / partsTotal : 0
      }));
      rows.push({ key: 'row.free', tokens: freeTokens, percent: 100 - percent, color: 'tp-system' });

      return { percent, usedTokens, contextWindow, rows, segments };
    }
    //#endregion

    //#region components
    /** Keep one fixed popover inside the viewport, anchored above its trigger. */
    function useAnchorPosition(open, anchorRef) {
      const [position, setPosition] = React.useState(null);
      React.useLayoutEffect(() => {
        if (!open) {
          setPosition(null);
          return undefined;
        }
        const place = () => {
          const anchor = anchorRef.current;
          if (anchor === null) return;
          const rect = anchor.getBoundingClientRect();
          const margin = 12;
          const width = Math.min(364, window.innerWidth - margin * 2);
          const left = Math.min(Math.max(margin, rect.left + rect.width / 2 - width / 2), window.innerWidth - margin - width);
          const bottom = window.innerHeight - rect.top + 8;
          const maxHeight = Math.max(180, window.innerHeight - margin - bottom - 8);
          setPosition({ left, bottom, maxHeight, width });
        };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
          window.removeEventListener('resize', place);
          window.removeEventListener('scroll', place, true);
        };
      }, [open, anchorRef]);
      return position;
    }

    /** Dismiss on Escape or a pointer outside trigger and panel. */
    function useDismiss(open, setOpen, rootRef, panelRef) {
      React.useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setOpen(false);
        };
        const onPointerDown = (event) => {
          const target = event.target;
          if (rootRef.current?.contains(target) === true || panelRef.current?.contains(target) === true) return;
          setOpen(false);
        };
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => {
          document.removeEventListener('keydown', onKeyDown);
          document.removeEventListener('pointerdown', onPointerDown, true);
        };
      }, [open, setOpen, rootRef, panelRef]);
    }

    /** Occupancy ring: 14px viewBox, 2px stroke, matching the shipped geometry. */
    function MeterRing({ percent }) {
      return React.createElement(
        'svg',
        { viewBox: '0 0 14 14', width: 14, height: 14, 'aria-hidden': true },
        React.createElement('circle', { className: 'tp-track', cx: 7, cy: 7, r: RADIUS }),
        React.createElement('circle', {
          className: 'tp-fill',
          cx: 7,
          cy: 7,
          r: RADIUS,
          strokeDasharray: `${(CIRCUMFERENCE * percent) / 100} ${CIRCUMFERENCE}`,
          transform: 'rotate(-90 7 7)'
        })
      );
    }

    /**
     * Composer context meter: ring and percentage plus a detailed composition popover.
     * @param props - standard slot props plus the injected translate/locale face.
     */
    function ContextMeterPanel({ useProjection, useChat, t, localeFace }) {
      const pressure = useProjection('contextPressure');
      const breakdown = useProjection('contextBreakdown');
      const nodes = useChat((snapshot) => snapshot.legacy.nodes);
      const selection = useProjection('modelSelection');
      const [open, setOpen] = React.useState(false);
      const rootRef = React.useRef(null);
      const panelRef = React.useRef(null);
      const position = useAnchorPosition(open, rootRef);
      useDismiss(open, setOpen, rootRef, panelRef);

      const localeId = activeLocaleId(localeFace);
      const format = React.useMemo(() => {
        const formatter = new Intl.NumberFormat(localeId, { maximumFractionDigits: 1 });
        return (value) => formatter.format(value);
      }, [localeId]);

      const model = React.useMemo(
        () => buildModel({ pressure, breakdown, nodes }),
        [pressure, breakdown, nodes]
      );
      const available = model !== null;

      // Suppress the shipped ring only while this replacement is actually rendered.
      React.useEffect(() => {
        if (!available) return undefined;
        const root = document.documentElement;
        root.dataset.dshContextMeter = 'on';
        return () => {
          delete root.dataset.dshContextMeter;
        };
      }, [available]);

      if (!available) return null;

      // The metered window belongs to the model of the last request; a freshly
      // selected model only gets its own window after its first request.
      const nextSelection = selection?.next ?? null;
      const lastSelection = selection?.lastUsed ?? null;
      const selectionChanged = nextSelection !== null && lastSelection !== null
        && (nextSelection.provider !== lastSelection.provider || nextSelection.model !== lastSelection.model);
      const modelName = lastSelection !== null
        ? lastSelection.model
        : nextSelection !== null ? nextSelection.model : null;
      const staleNote = selectionChanged
        ? t('panel.stale', { last: lastSelection.model, next: nextSelection.model })
        : null;

      const compact = (tokens) => {
        if (tokens < 1000) return String(Math.round(tokens));
        if (tokens < 1000000) return t('kilo', { value: format(tokens / 1000) });
        return t('mega', { value: format(tokens / 1000000) });
      };
      const percentText = (value) => {
        if (value <= 0) return '0%';
        if (value < 0.1) return t('lessThan', { value: format(0.1) });
        return `${format(value)}%`;
      };
      const reading = `${format(model.percent)}%`;

      const trigger = React.createElement(
        'span',
        { ref: rootRef, className: 'tp-root' },
        React.createElement(
          'button',
          {
            type: 'button',
            className: 'tp-meter',
            title: lastSelection === null ? t('meter.title') : `${t('meter.title')} — ${lastSelection.model}`,
            'aria-label': t('meter.aria', { percent: reading }),
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            onClick: () => setOpen(!open)
          },
          React.createElement(MeterRing, { percent: model.percent }),
          React.createElement('span', null, reading)
        )
      );

      const panel = open
        ? createPortal(
            React.createElement(
              'div',
              {
                ref: panelRef,
                className: 'tp-panel',
                role: 'dialog',
                'aria-label': t('panel.aria'),
                style: position ?? { visibility: 'hidden', left: 0, top: 0 }
              },
              React.createElement(
                'div',
                { className: 'tp-head-row' },
                React.createElement('div', { className: 'tp-heading' }, t('panel.title')),
                modelName !== null
                  ? React.createElement('div', { className: 'tp-model', title: modelName }, modelName)
                  : null
              ),
              React.createElement(
                'div',
                { className: 'tp-summary' },
                React.createElement('span', { className: 'tp-filled' }, t('panel.filled', { percent: format(model.percent) })),
                React.createElement('span', { className: 'tp-figures' }, `${compact(model.usedTokens)} / ${compact(model.contextWindow)}`)
              ),
              React.createElement(
                'div',
                { className: 'tp-bar', 'aria-hidden': true },
                model.segments.map((segment) =>
                  React.createElement('div', {
                    key: segment.key,
                    className: `tp-segment ${segment.color}`,
                    style: { width: `${segment.width}%` }
                  })
                ),
                model.percent < 100 ? React.createElement('div', { className: 'tp-free' }) : null
              ),
              React.createElement(
                'dl',
                { className: 'tp-rows' },
                model.rows.map((row) =>
                  React.createElement(
                    'div',
                    { className: 'tp-row', key: row.key },
                    React.createElement(
                      'dt',
                      null,
                      React.createElement('span', {
                        className: row.key === 'row.free' ? 'tp-dot tp-system' : `tp-dot ${row.color}`,
                        'aria-hidden': true
                      }),
                      t(row.key)
                    ),
                    React.createElement('dd', null, compact(row.tokens)),
                    React.createElement('dd', { className: 'tp-pct' }, percentText(row.percent))
                  )
                )
              ),
              React.createElement('div', { className: 'tp-note' }, t('note')),
              staleNote !== null ? React.createElement('div', { className: 'tp-stale' }, staleNote) : null
            ),
            document.body
          )
        : null;

      return React.createElement(React.Fragment, null, trigger, panel);
    }
    //#endregion

    return {
      name: NS,
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, ru }), `${NS}: dictionaries`);
        const style = document.createElement('style');
        style.dataset.plugin = 'dsh-context-panel';
        style.dataset.pluginCss = `${NS}/meter.css`;
        style.textContent = CSS;
        document.head.appendChild(style);
        ctx.effect(() => () => style.remove(), `${NS}: styles`);
        const t = ctx.locale.bind(NS);
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.composer.dock',
              id: 'context-meter',
              order: 2,
              locale: NS,
              inject: () => ({ localeFace: ctx.locale })
            },
            ContextMeterPanel
          )
        );
      }
    };
  }
});
