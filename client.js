/* DSH Next-Turn Ghost — official client slot implementation. */
window.__ModuleLoader__.load({
  id: "dsh-next-turn-ghost",
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef } = React;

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

    /** Pure scalar transform used only on React-rendered legacy HTML comments. */
    function scrubLegacyComment(value) {
      return String(value || '').replace(/\s*<!--\s*DSH_NEXT_TURN\s*[:：][\s\S]*?-->/gi, '');
    }

    /**
     * Defensive only for pre-0.1.1 visible HTML comments. New reference
     * definitions are omitted by DSH's renderer and must not be scrubbed from
     * prose; ordinary explanations/code examples mentioning the marker or
     * DSH_NEXT_TURN are user-visible content and stay untouched.
     */
    function scrubRenderedMarker() {
      if (typeof document === 'undefined') return;
      const roots = document.querySelectorAll('[data-chat-flow], [data-chat-flow-kind="assistant-step"], [data-chat-node-key]');
      for (const root of roots) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node;
        const updates = [];
        while ((node = walker.nextNode())) {
          if (!node.nodeValue || !node.nodeValue.includes('DSH_NEXT_TURN')) continue;
          if (node.parentElement && node.parentElement.closest('code, pre')) continue;
          const next = scrubLegacyComment(node.nodeValue);
          if (next !== node.nodeValue) updates.push([node, next]);
        }
        for (const [textNode, next] of updates) {
          try { textNode.nodeValue = next; } catch {}
        }
      }
    }

    function NextTurnGhost(props) {
      const { useChat, useInput, useSession, inputActions } = props;
      const encoded = useChat(encodeLatestPrediction);
      const draft = useInput((s) => s.draft);
      const phase = useInput((s) => s.phase);
      const attachmentIds = useInput((s) => s.attachmentIds);
      const running = useSession((s) => s.running);
      const [retiredKey, setRetiredKey] = useState(null);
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

      // Defensively scrub a rendered hint if a Markdown renderer chose to show
      // the HTML comment as literal text. Raw node data stays untouched.
      useEffect(() => {
        scrubRenderedMarker();
        if (typeof MutationObserver !== 'function' || !document.body) return undefined;
        let scheduled = false;
        const observer = new MutationObserver(() => {
          if (scheduled) return;
          scheduled = true;
          queueMicrotask(() => { scheduled = false; scrubRenderedMarker(); });
        });
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        return () => observer.disconnect();
      }, []);

      // Hide the native placeholder only while ghost text covers the same line.
      useEffect(() => {
        if (!visible) return undefined;
        const anchor = anchorRef.current;
        const card = anchor && anchor.closest && anchor.closest('[data-composer-card]');
        if (!card) return undefined;
        const placeholder = card.querySelector('[data-composer-placeholder]');
        if (!placeholder) return undefined;
        const previous = placeholder.style.visibility;
        placeholder.style.visibility = 'hidden';
        card.setAttribute('data-dsh-next-turn-active', 'true');
        return () => {
          placeholder.style.visibility = previous;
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
      return h(React.Fragment, null,
        h('span', {
          ref: anchorRef,
          'data-dsh-next-turn-ghost': 'true',
          'data-dsh-next-turn-text': prediction,
          'aria-hidden': 'true',
          style: {
            position: 'absolute', top: '12px', left: '14px', right: '86px',
            height: '24px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            fontFamily: 'inherit', fontSize: 'inherit', lineHeight: 'inherit', fontWeight: 'inherit',
            color: 'var(--dsw-alias-label-caption, #81858c)', opacity: 'var(--dsh-next-turn-opacity, 0.78)',
            pointerEvents: 'none', userSelect: 'none', zIndex: 5,
          },
        }, prediction),
        h('button', {
          type: 'button',
          tabIndex: -1,
          'data-dsh-next-turn-badge': 'true',
          'aria-label': labels.accept,
          title: labels.title,
          onMouseDown: (event) => event.preventDefault(),
          onClick: (event) => { event.preventDefault(); event.stopPropagation(); accept(); },
          style: {
            position: 'absolute', top: '10px', right: '12px', zIndex: 6,
            display: 'inline-flex', alignItems: 'center', height: '20px', padding: '0 5px',
            border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35))', borderRadius: '5px',
            background: 'transparent', color: 'var(--dsw-alias-label-caption, #81858c)',
            fontFamily: 'inherit', fontSize: '11px', lineHeight: '16px', cursor: 'pointer', opacity: 0.82,
          },
        }, labels.badge)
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
      __nextTurnTest: { encodeLatestPrediction, cleanPrediction, ghostVisibility, composerLabels, extractPrediction, scrubLegacyComment },
    };
  },
});
