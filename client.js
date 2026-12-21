/* DSH Next-Turn Ghost — official client slot implementation. */
window.__ModuleLoader__.load({
  id: "dsh-next-turn-ghost",
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef } = React;
    const useIsoLayoutEffect = React.useLayoutEffect || useEffect;

    const MARKER = 'DSH_NEXT_TURN';
    // Client safety bound; the host asks for <=140 by default and allows up to 300.
    const MAX_CHARS = 300;
    const COMMENT_RE = /^ {0,3}<!--\s*DSH_NEXT_TURN\s*[:：]\s*([\s\S]*?)\s*-->[ \t]*$/;
    // Models reliably copy the unique [dsh-next-turn] label but sometimes
    // treat the literal DSH_NEXT_TURN token as a placeholder and omit it.
    // Both forms are safe: DSH renders every link-reference definition as
    // nothing, and matching both prevents valid predictions from vanishing.
    const KEY_PREFIX_RE = /^[ \t]*DSH_NEXT_TURN[ \t]*[:：][ \t]*/;
    // CommonMark allows at most three leading spaces for a top-level
    // definition. Four spaces is an indented code block, never a prediction.
    const LINK_RE = /^ {0,3}\[dsh-next-turn\]:[ \t]*#[ \t]*(?:"[ \t]*(?:DSH_NEXT_TURN[ \t]*[:：][ \t]*)?([^\r\n"]*?)[ \t]*"|'[ \t]*(?:DSH_NEXT_TURN[ \t]*[:：][ \t]*)?([^\r\n']*?)[ \t]*'|\([ \t]*(?:DSH_NEXT_TURN[ \t]*[:：][ \t]*)?([^\r\n)]*?)[ \t]*\))[ \t]*$/i;

    function cleanPrediction(raw) {
      let s = String(raw || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
      s = s.replace(/^[“"'`]+/, '').replace(/[”"'`]+$/, '').trim();
      // A one-character reply such as 「好」 or 「是」 is a legitimate next
      // message; only empty/whitespace output is rejected here.
      if (!s) return '';
      if (/^(?:none|n\/a|null|empty|無|无|沒有|没有|無法預測|无法预测)$/i.test(s)) return '';
      if (s.includes(MARKER)) return '';
      if (/^(?:as an ai|i(?:'m| am) (?:sorry|unable)|i cannot|i can't)/i.test(s)) return '';
      if (s.length > MAX_CHARS) s = s.slice(0, MAX_CHARS - 1) + '…';
      return s;
    }

    /**
     * Draft text only covers the suggestion while it is non-empty. It must not
     * permanently retire the suggestion: deleting the draft restores it.
     * A key is retired only by explicit acceptance or by its owning turn
     * entering the running state.
     */
    function ghostVisibility(input) {
      return Boolean(
        input.prediction && input.activeKey
        && input.activeKey !== input.retiredKey
        && input.running === false
        && input.phase === 'plain'
        && input.draft === ''
        && (!input.attachmentIds || input.attachmentIds.length === 0)
      );
    }

    function composerLabels(locale) {
      const zh = /^zh(?:-|_|$)/i.test(String(locale || ''));
      return zh
        ? { accept: '採納下一句預測', title: 'Tab 採納預測；Esc 收起', badge: 'Tab ↹' }
        : { accept: 'Accept next-turn prediction', title: 'Tab to accept · Esc to dismiss', badge: 'Tab ↹' };
    }

    function uiLocale() {
      try {
        return (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang)
          || (typeof navigator !== 'undefined' && navigator.language)
          || 'en';
      } catch { return 'en'; }
    }

    const FALLBACK_LAYOUT = Object.freeze({
      top: 12, left: 14, width: null, height: 24, badgeTop: 10, showBadge: true,
    });

    /**
     * Convert the live placeholder rectangle to coordinates local to the
     * overlay anchor. Reserving room for the keycap only when the composer is
     * wide enough avoids overlap on narrow/mobile layouts; larger font sizes
     * naturally move the ghost and badge with the measured line box.
     */
    function layoutFromRects(host, placeholder) {
      if (!host || !placeholder) return null;
      const hostWidth = Number(host.width);
      const width = Number(placeholder.width);
      const height = Number(placeholder.height);
      const hostTop = Number(host.top);
      const hostLeft = Number(host.left);
      const top = Number(placeholder.top);
      const left = Number(placeholder.left);
      if (![hostWidth, width, height, hostTop, hostLeft, top, left].every(Number.isFinite)) return null;
      if (hostWidth <= 0 || width <= 0 || height <= 0) return null;
      const showBadge = width >= 170;
      const textWidth = Math.max(1, Math.floor(width - (showBadge ? 78 : 0)));
      return {
        top: Math.round(top - hostTop),
        left: Math.round(left - hostLeft),
        width: textWidth,
        height: Math.ceil(height),
        badgeTop: Math.round(top - hostTop + Math.max(0, (height - 20) / 2)),
        showBadge,
      };
    }

    /** Return only prose lines outside fenced code, with fences blanked. */
    function unfencedLines(raw) {
      const lines = [];
      let fenceChar = '';
      let fenceLen = 0;
      for (const line of String(raw || '').split(/\r?\n/)) {
        const marker = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
        if (marker) {
          const char = marker[1][0];
          const len = marker[1].length;
          if (!fenceChar) {
            fenceChar = char; fenceLen = len; lines.push(''); continue;
          }
          if (char === fenceChar && len >= fenceLen && /^[ \t]*$/.test(line.slice(marker[0].length))) {
            fenceChar = ''; fenceLen = 0; lines.push(''); continue;
          }
        }
        if (!fenceChar) lines.push(line);
      }
      return lines;
    }

    function extractPrediction(raw) {
      const lines = unfencedLines(raw);
      for (let i = lines.length - 1; i >= 0; i--) {
        const link = lines[i].match(LINK_RE);
        if (link) {
          const candidate = link[1] ?? link[2] ?? link[3] ?? '';
          return candidate.replace(KEY_PREFIX_RE, '').trim();
        }
        const comment = lines[i].match(COMMENT_RE);
        if (comment) return comment[1].trim();
      }
      return '';
    }

    /**
     * Pure selector over ChatSnapshot. Returns a primitive encoding
     * "<assistant-node-key>\0<prediction>" for the latest settled assistant
     * step, or '' when there is none. Primitive output keeps useSyncExternalStore
     * snapshots referentially stable.
     */
    function encodeLatestPrediction(snapshot) {
      if (!snapshot || !snapshot.nodes || typeof snapshot.nodes.values !== 'function') return '';
      let best = null;
      let values;
      try { values = snapshot.nodes.values(); } catch { return ''; }
      for (const node of values || []) {
        if (!node || node.kind !== 'assistant-step' || !node.data) continue;
        const data = node.data;
        let score = Number(node.anchorSeq);
        if (!Number.isFinite(score)) score = Number(data.turn || 0) * 10000 + Number(data.step || 0);
        if (!best || score > best.score) best = { node, data, score };
      }
      if (!best || best.data.status !== 'settled') return '';
      const blocks = Array.isArray(best.data.blocks) ? best.data.blocks
        : (best.data.finalNode && Array.isArray(best.data.finalNode.blocks) ? best.data.finalNode.blocks : []);
      const raw = blocks.filter((b) => b && b.kind === 'text').map((b) => String(b.text || '')).join('\n');
      if (!raw || (!raw.includes('[dsh-next-turn]') && !raw.includes(MARKER))) return '';
      const candidate = extractPrediction(raw);
      const text = cleanPrediction(candidate);
      if (!text) return '';
      const key = String(best.node.key || best.node.id || `${best.data.turn}:${best.data.step}`);
      return key + '\u0000' + text;
    }

    function NextTurnGhost(props) {
      const { useChat, useInput, useSession, inputActions } = props;
      const encoded = useChat(encodeLatestPrediction);
      const draft = useInput((s) => s.draft);
      const phase = useInput((s) => s.phase);
      const attachmentIds = useInput((s) => s.attachmentIds);
      const running = useSession((s) => s.running);
      const [retiredKey, setRetiredKey] = useState(null);
      const [layout, setLayout] = useState(null);
      const anchorRef = useRef(null);
      const lastKeyRef = useRef(null);

      let activeKey = '';
      let prediction = '';
      if (typeof encoded === 'string' && encoded) {
        const cut = encoded.indexOf('\u0000');
        if (cut > 0) { activeKey = encoded.slice(0, cut); prediction = encoded.slice(cut + 1); }
      }
      if (activeKey) lastKeyRef.current = activeKey;

      const visible = ghostVisibility({
        prediction,
        activeKey,
        retiredKey,
        running,
        phase,
        draft,
        attachmentIds,
      });

      // Measure the actual editor line instead of assuming fixed CSS padding.
      // ResizeObserver/listeners replace a body-wide MutationObserver: no work
      // happens while streaming or typing, only when the composer geometry or
      // window can change. useLayoutEffect avoids a visible fallback jump.
      useIsoLayoutEffect(() => {
        if (!visible) {
          setLayout(previous => previous === null ? previous : null);
          return undefined;
        }
        const anchor = anchorRef.current;
        // Coordinates are local to the positioned overlay anchor that defines
        // our absolute containing block, not a possible slot wrapper in between.
        const host = anchor && (anchor.offsetParent || anchor.parentElement);
        const card = anchor && anchor.closest && anchor.closest('[data-composer-card]');
        if (!host || !card) return undefined;
        const placeholder = card.querySelector('[data-composer-placeholder]');
        if (!placeholder) return undefined;
        const editor = card.querySelector('[data-composer-input]') || card.querySelector('[contenteditable="true"]');
        let disposed = false;
        let frame = 0;
        const measure = () => {
          if (disposed) return;
          const next = layoutFromRects(host.getBoundingClientRect(), placeholder.getBoundingClientRect());
          if (!next) return;
          setLayout(previous => previous && Object.keys(next).every(key => previous[key] === next[key]) ? previous : next);
        };
        const schedule = () => {
          if (disposed || frame) return;
          frame = (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : setTimeout)(() => {
            frame = 0;
            measure();
          }, 16);
        };
        const previousVisibility = placeholder.style.visibility;
        placeholder.style.visibility = 'hidden';
        card.setAttribute('data-dsh-next-turn-active', 'true');
        measure();
        let observer = null;
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(schedule);
          observer.observe(card);
          observer.observe(host);
          observer.observe(placeholder);
          if (editor) observer.observe(editor);
        }
        window.addEventListener('resize', schedule, { passive: true });
        if (window.visualViewport) window.visualViewport.addEventListener('resize', schedule, { passive: true });
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule, () => {});
        return () => {
          disposed = true;
          if (frame) {
            if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
            else clearTimeout(frame);
          }
          if (observer) observer.disconnect();
          window.removeEventListener('resize', schedule);
          if (window.visualViewport) window.visualViewport.removeEventListener('resize', schedule);
          placeholder.style.visibility = previousVisibility;
          card.removeAttribute('data-dsh-next-turn-active');
        };
      }, [visible, prediction]);

      // Entering a new turn retires the previous suggestion. Starting to type
      // does not: the draft merely covers it, and deleting the draft restores
      // the same suggestion until the turn is accepted or superseded.
      useEffect(() => {
        if (running && lastKeyRef.current && retiredKey !== lastKeyRef.current) setRetiredKey(lastKeyRef.current);
      }, [running, retiredKey]);

      const accept = () => {
        if (!visible || !inputActions) return false;
        try {
          const span = inputActions.captureInsertion();
          const ok = inputActions.insertText(prediction, span);
          if (ok) setRetiredKey(activeKey);
          return ok;
        } catch (error) {
          console.warn('[dsh-next-turn-ghost] composer insertion failed', error);
          return false;
        }
      };

      useEffect(() => {
        if (!visible || !inputActions) return undefined;
        const onKeyDown = (event) => {
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
            setRetiredKey(activeKey);
            return;
          }
          if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
          const anchor = anchorRef.current;
          const card = anchor && anchor.closest && anchor.closest('[data-composer-card]');
          if (!card) return;
          const active = document.activeElement;
          if (!active || !(active === card || card.contains(active))) return;
          const editable = active.closest && active.closest('[contenteditable="true"]');
          if (!editable && active.getAttribute('contenteditable') !== 'true') return;
          event.preventDefault();
          event.stopPropagation();
          if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
          try {
            const span = inputActions.captureInsertion();
            const ok = inputActions.insertText(prediction, span);
            if (ok) setRetiredKey(activeKey);
          } catch (error) {
            console.warn('[dsh-next-turn-ghost] composer insertion failed', error);
          }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
      }, [visible, prediction, activeKey, inputActions]);

      if (!visible) return null;
      const labels = composerLabels(uiLocale());
      const box = layout || FALLBACK_LAYOUT;
      return h(React.Fragment, null,
        h('span', {
          ref: anchorRef,
          'data-dsh-next-turn-ghost': 'true',
          'data-dsh-next-turn-text': prediction,
          'aria-hidden': 'true',
          style: {
            position: 'absolute', top: box.top, left: box.left,
            width: box.width === null ? undefined : box.width,
            right: box.width === null ? 86 : undefined,
            height: box.height, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            fontFamily: 'inherit', fontSize: 'inherit', lineHeight: 'inherit', fontWeight: 'inherit',
            color: 'var(--dsw-alias-label-caption, #81858c)', opacity: 'var(--dsh-next-turn-opacity, 0.78)',
            pointerEvents: 'none', userSelect: 'none', zIndex: 5,
          },
        }, prediction),
        box.showBadge ? h('button', {
          type: 'button',
          tabIndex: -1,
          'data-dsh-next-turn-badge': 'true',
          'aria-label': labels.accept,
          title: labels.title,
          onMouseDown: (event) => event.preventDefault(),
          onClick: (event) => { event.preventDefault(); event.stopPropagation(); accept(); },
          style: {
            position: 'absolute', top: box.badgeTop, right: '12px', zIndex: 6,
            display: 'inline-flex', alignItems: 'center', height: '20px', padding: '0 5px',
            border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35))', borderRadius: '5px',
            background: 'transparent', color: 'var(--dsw-alias-label-caption, #81858c)',
            fontFamily: 'inherit', fontSize: '11px', lineHeight: '16px', cursor: 'pointer', opacity: 0.82,
          },
        }, labels.badge) : null
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
          name: 'conversation.input.overlay',
          id: 'next-turn-ghost',
          order: 80,
        }, NextTurnGhost));
      },
      // Pure helpers exposed for offline tests; not used by the slot runtime.
      __nextTurnTest: { encodeLatestPrediction, cleanPrediction, ghostVisibility, composerLabels, extractPrediction, layoutFromRects },
    };
  },
});
