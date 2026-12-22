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
      'panel.over': 'Over the context window by {value} tokens.',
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
      'panel.over': 'Контекст превышает окно на {value}.',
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
      const contextWindow = pressure?.contextWindow;
      if (!Number.isFinite(usedTokens) || usedTokens < 0) return null;
      if (!Number.isFinite(contextWindow) || contextWindow <= 0) return null;
      return {
        percent: Math.min(100, Math.round((usedTokens / contextWindow) * 100)),
        usedTokens,
        contextWindow,
        projected: pressure?.projectedTokens !== undefined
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
      if ((block.type === 'text' || block.type === 'reasoning'
        || block.kind === 'text' || block.kind === 'reasoning') && typeof block.text === 'string') return block.text;
      if (typeof block.text === 'string') return block.text;
      return '';
    }

    /** One tool-call block, either the current AssistantBlock kind or the older node kind. */
    function isToolCallBlock(block) {
      return block !== null && typeof block === 'object'
        && (block.kind === 'tool-call' || block.type === 'tool-call');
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
     * Character weight of one call's arguments, counted once per callId. Current
     * DSH AssistantBlocks and their paired ToolResultNodes carry the same call
     * arguments, so both must share the same seen set.
     */
    function countCallArgs(callId, raw, seenCalls) {
      if (callId !== undefined && callId !== null && callId !== '') {
        if (seenCalls.has(callId)) return 0;
        seenCalls.add(callId);
      }
      return argumentsChars(raw);
    }

    /** Character weight of one tool node and its nested subcalls. */
    function toolNodeChars(node, seenCalls) {
      const content = nodeField(node, 'content');
      let tools = Array.isArray(content)
        ? content.reduce((sum, block) => sum + blockText(block).length + argumentsChars(block?.arguments), 0)
        : 0;
      if (node.kind === 'tool-result') {
        const call = nodeField(node, 'call');
        if (call !== null && call !== undefined) {
          tools += countCallArgs(nodeField(node, 'callId'), call.argsRaw, seenCalls);
        }
      } else {
        tools += countCallArgs(
          nodeField(node, 'callId') ?? nodeField(node, 'id'),
          nodeField(node, 'argsRaw') ?? nodeField(node, 'arguments'),
          seenCalls
        );
      }
      const children = nodeField(node, 'subCalls');
      if (Array.isArray(children)) {
        for (const child of children) tools += nodeChars(child, seenCalls).tools;
      }
      return tools;
    }

    /**
     * Character weight of one Chat node, grouped by the row it feeds.
     * @param {object} node - Chat view node from `useChat((s) => s.legacy.nodes)`.
     * @param {Set<*>} seenCalls - call ids whose arguments were already counted.
     * @returns {{user:number, assistant:number, tools:number}}
     */
    function nodeChars(node, seenCalls = new Set()) {
      const zero = { user: 0, assistant: 0, tools: 0 };
      if (node === null || typeof node !== 'object') return zero;
      if (node.kind === 'user' || node.kind === 'steering' || node.kind === 'context') {
        const content = nodeField(node, 'content');
        return { ...zero, user: Array.isArray(content) ? content.reduce((sum, block) => sum + blockText(block).length, 0) : 0 };
      }
      if (node.kind === 'assistant') {
        const blocks = nodeField(node, 'blocks');
        if (!Array.isArray(blocks)) return zero;
        let assistant = 0;
        let tools = 0;
        for (const block of blocks) {
          if (isToolCallBlock(block)) {
            tools += countCallArgs(block.callId ?? block.id, block.argsRaw ?? block.arguments, seenCalls);
          } else {
            assistant += blockText(block).length;
          }
        }
        return { ...zero, assistant, tools };
      }
      if (node.kind === 'tool-result' || node.kind === 'tool-call'
        || node.phase === 'preparing' || node.phase === 'start') {
        return { ...zero, tools: toolNodeChars(node, seenCalls) };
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
      const seenCalls = new Set();
      for (const node of nodes) {
        const weight = nodeChars(node, seenCalls);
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
      const { percent, usedTokens, contextWindow, projected } = occupancy;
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
      // The token-meter breakdown is heuristic and does not sum to the
      // provider-anchored used count. Re-base every part onto that count, and
      // onto the bounded percent, so the token numbers and the percentages
      // describe the same total (the old code mixed both bases).
      const visibleUsed = Math.min(usedTokens, contextWindow);
      const rows = parts.map((part) => {
        const share = partsTotal > 0 ? part.tokens / partsTotal : 0;
        return {
          key: part.key,
          tokens: visibleUsed * share,
          percent: percent * share,
          color: part.color
        };
      });
      const segments = rows
        .filter((row) => row.percent > 0)
        .map((row) => ({ key: row.key, color: row.color, width: row.percent }));
      rows.push({ key: 'row.free', tokens: freeTokens, percent: 100 - percent, color: 'tp-system' });

      return {
        percent,
        usedTokens,
        contextWindow,
        projected,
        overTokens: Math.max(0, usedTokens - contextWindow),
        rows,
        segments
      };
    }
    //#endregion

    //#region components
    /** Keep one fixed popover inside the viewport, above its trigger or below when it fits better. */
    function useAnchorPosition(open, anchorRef) {
      const [position, setPosition] = React.useState(null);
      React.useLayoutEffect(() => {
        if (!open) {
          setPosition(null);
          return undefined;
        }
        const place = () => {
          const anchor = anchorRef.current;
          if (anchor === null) {
            setPosition(null);
            return;
          }
          const rect = anchor.getBoundingClientRect();
          const margin = 12;
          const gap = 8;
          const width = Math.min(364, Math.max(0, window.innerWidth - margin * 2));
          const left = Math.min(
            Math.max(margin, rect.left + rect.width / 2 - width / 2),
            Math.max(margin, window.innerWidth - margin - width)
          );
          const spaceAbove = rect.top - gap - margin;
          const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
          if (spaceBelow > spaceAbove) {
            setPosition({
              left,
              top: rect.bottom + gap,
              maxHeight: Math.max(0, spaceBelow),
              width
            });
          } else {
            setPosition({
              left,
              bottom: window.innerHeight - rect.top + gap,
              maxHeight: Math.max(0, spaceAbove),
              width
            });
          }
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

    /** Dismiss on Escape or a pointer outside trigger and panel, and keep focus in the dialog. */
    function useDismiss(open, setOpen, rootRef, panelRef, triggerRef) {
      React.useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') {
            setOpen(false);
            const trigger = triggerRef.current;
            if (trigger !== null && typeof trigger.focus === 'function') trigger.focus();
            return;
          }
          if (event.key !== 'Tab') return;
          const panel = panelRef.current;
          if (panel === null || panel.contains(document.activeElement) !== true) return;
          const focusables = panel.querySelectorAll(
            'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
          );
          if (focusables.length === 0) {
            event.preventDefault();
            panel.focus();
            return;
          }
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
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
      }, [open, setOpen, rootRef, panelRef, triggerRef]);
    }

    /**
     * Remember which route produced the current provider pressure sample.
     * `modelSelection.lastUsed` advances on request/header, before the matching
     * usage sample arrives, so pairing it directly with contextPressure can
     * attribute the previous window to the model the request just switched to.
     */
    function usePressureSelection(pressure, selection) {
      const sample = pressure?.pressureTokens;
      const lastUsed = selection?.lastUsed ?? null;
      const held = React.useRef({ sample: undefined, selection: null });
      if (held.current.sample !== sample) {
        held.current = { sample, selection: lastUsed };
      } else if (held.current.selection === null && lastUsed !== null) {
        held.current = { sample, selection: lastUsed };
      }
      return held.current.selection;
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
      const panelId = React.useId();
      const rootRef = React.useRef(null);
      const panelRef = React.useRef(null);
      const triggerRef = React.useRef(null);
      const focusOnOpen = React.useRef(false);
      const position = useAnchorPosition(open, rootRef);
      useDismiss(open, setOpen, rootRef, panelRef, triggerRef);
      const sampleSelection = usePressureSelection(pressure, selection);

      const localeId = activeLocaleId(localeFace);
      const format = React.useMemo(() => {
        let formatter;
        try {
          formatter = new Intl.NumberFormat(localeId, { maximumFractionDigits: 1 });
        } catch {
          formatter = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
        }
        return (value) => formatter.format(value);
      }, [localeId]);

      const model = React.useMemo(
        () => buildModel({ pressure, breakdown, nodes }),
        [pressure, breakdown, nodes]
      );
      const available = model !== null;

      // A model switch can temporarily remove capacity while this component
      // stays mounted. Close the now-unavailable panel instead of revealing
      // it again when the next route reports its window.
      React.useEffect(() => {
        if (!available && open) setOpen(false);
      }, [available, open]);

      // Suppress the shipped ring only while this replacement is actually rendered.
      React.useEffect(() => {
        if (!available) return undefined;
        const root = document.documentElement;
        root.dataset.dshContextMeter = 'on';
        return () => {
          delete root.dataset.dshContextMeter;
        };
      }, [available]);

      // Moving focus into the dialog makes its name readable to screen readers
      // and puts Escape/Tab on the dialog rather than on the page behind it.
      // Wait for the anchor position: the first open commit is still hidden
      // until useLayoutEffect has measured it, and a hidden node cannot focus.
      React.useEffect(() => {
        if (!open) {
          focusOnOpen.current = false;
          return;
        }
        if (position === null || focusOnOpen.current) return;
        focusOnOpen.current = true;
        panelRef.current?.focus({ preventScroll: true });
      }, [open, position]);

      if (!available) return null;

      // The metered window belongs to the route that produced the pressure
      // sample; a newly selected route gets its own window after its first reply.
      const nextSelection = selection?.next ?? null;
      const selectionChanged = sampleSelection !== null && nextSelection !== null
        && (nextSelection.provider !== sampleSelection.provider || nextSelection.model !== sampleSelection.model);
      const modelName = sampleSelection?.model ?? nextSelection?.model ?? null;
      const staleNote = selectionChanged
        ? t('panel.stale', { last: sampleSelection.model, next: nextSelection.model })
        : null;

      const compact = (tokens) => {
        if (tokens < 999.5) return String(Math.round(tokens));
        if (tokens < 999950) return t('kilo', { value: format(tokens / 1000) });
        return t('mega', { value: format(tokens / 1000000) });
      };
      const overNote = model.overTokens > 0
        ? t('panel.over', { value: compact(model.overTokens) })
        : null;
      const percentText = (value) => {
        if (value <= 0) return '0%';
        if (value < 0.1) return t('lessThan', { value: format(0.1) });
        return `${format(value)}%`;
      };
      const percentNumber = format(model.percent);
      const reading = `${percentNumber}%`;

      const trigger = React.createElement(
        'span',
        { ref: rootRef, className: 'tp-root' },
        React.createElement(
          'button',
          {
            type: 'button',
            ref: triggerRef,
            className: 'tp-meter',
            title: modelName === null ? t('meter.title') : `${t('meter.title')} — ${modelName}`,
            'aria-label': t('meter.aria', { percent: percentNumber }),
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': open ? panelId : undefined,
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
                id: panelId,
                className: 'tp-panel',
                role: 'dialog',
                tabIndex: -1,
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
                React.createElement('span', { className: 'tp-figures' }, `${model.projected ? '~' : ''}${compact(model.usedTokens)} / ${compact(model.contextWindow)}`)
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
              overNote !== null ? React.createElement('div', { className: 'tp-stale' }, overNote) : null,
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
