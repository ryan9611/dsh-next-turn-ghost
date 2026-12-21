// Real React + jsdom integration for the composer overlay and settings page.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const dom = new JSDOM('<!doctype html><html lang="zh-TW"><body><div id="app"></div></body></html>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.localStorage = dom.window.localStorage;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });

let record;
dom.window.__ModuleLoader__ = { load(value) { record = value; } };
const sandbox = { window: dom.window, document: dom.window.document, navigator: dom.window.navigator, console, setTimeout, clearTimeout };
vm.runInNewContext(fs.readFileSync(new URL('./client.js', import.meta.url), 'utf8'), sandbox);
const plugin = record.factory(name => { assert.equal(name, 'react'); return React; });
const { NextTurnGhost, NextTurnSettings, readPersonalization, clearPersonalization, updatePreferenceProfile, candidateFeatures, PERSONALIZATION_KEY } = plugin.__nextTurnTest;

const settled = {
  key: 'assistant:turn7:step2', kind: 'assistant-step', anchorSeq: 42,
  data: { status: 'settled', turn: 7, step: 2, blocks: [
    { kind: 'reasoning', text: 'private reasoning' },
    { kind: 'text', text: 'Visible answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 幫我測下一步"' },
  ] },
};
let liveNodes = [];
const stableStore = { values: () => liveNodes };

function mountGhost(overrides = {}) {
  const card = document.createElement('div');
  card.setAttribute('data-composer-card', '');
  const anchor = document.createElement('div');
  const placeholder = document.createElement('div');
  placeholder.setAttribute('data-composer-placeholder', '');
  const editable = document.createElement('div');
  editable.setAttribute('contenteditable', 'true');
  card.append(anchor, placeholder, editable);
  document.body.append(card);
  const root = createRoot(anchor);
  const calls = [];
  let inserted = true;
  const state = {
    chat: { nodes: stableStore },
    input: { draft: '', phase: 'plain', attachmentIds: [] },
    session: { running: false },
    settings: { status: 'loading', value: undefined, writable: false },
    ...overrides,
  };
  const actions = {
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 1 }),
    insertText: (text, span) => { calls.push({ text, span }); return inserted; },
  };
  const props = () => ({
    useChat: selector => selector(state.chat),
    useInput: selector => selector(state.input),
    useSession: selector => selector(state.session),
    useGhostSettings: selector => selector(state.settings),
    inputActions: actions,
  });
  const update = async patch => {
    Object.assign(state, patch);
    await act(async () => { root.render(React.createElement(NextTurnGhost, props())); });
  };
  return {
    root, card, editable, calls, update,
    setInsertResult(value) { inserted = value; },
    ghost: () => anchor.querySelector('[data-dsh-next-turn-ghost]'),
    cleanup: async () => { await act(async () => root.unmount()); card.remove(); },
  };
}

// 1. Stable nodes object changes contents across top-level snapshots.
{
  const t = mountGhost();
  await act(async () => { t.root.render(React.createElement(NextTurnGhost, {
    useChat: s => s({ nodes: stableStore }), useInput: s => s({ draft: '', phase: 'plain', attachmentIds: [] }),
    useSession: s => s({ running: false }), useGhostSettings: s => s({ status: 'loading' }),
    inputActions: { captureInsertion() {}, insertText() { return true; } },
  })); });
  assert.equal(t.ghost(), null);
  liveNodes = [settled];
  await t.update({ chat: { nodes: stableStore } });
  assert.equal(t.ghost().textContent, '幫我測下一步');
  assert.match(t.card.querySelector('[data-dsh-next-turn-live]').textContent, /按 Tab 採納/);
  // Typing covers; deleting restores without reload.
  await t.update({ input: { draft: '半句', phase: 'plain', attachmentIds: [] } });
  assert.equal(t.ghost(), null);
  await t.update({ input: { draft: '', phase: 'plain', attachmentIds: [] } });
  assert.equal(t.ghost().textContent, '幫我測下一步');
  // Failed insertion must not consume the key or retire the suggestion.
  t.setInsertResult(false);
  Object.defineProperty(document, 'activeElement', { value: t.editable, configurable: true });
  await act(async () => {
    t.editable.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  });
  assert.equal(t.calls.length, 1);
  assert.ok(t.ghost());
  t.setInsertResult(true);
  let tabEvent;
  await act(async () => {
    tabEvent = new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    t.editable.dispatchEvent(tabEvent);
  });
  assert.ok(tabEvent.defaultPrevented);
  assert.equal(t.calls.at(-1).text, '幫我測下一步');
  await t.update({ input: { draft: '幫我測下一步', phase: 'plain', attachmentIds: [] } });
  assert.equal(t.ghost(), null, 'real inserted draft covers the ghost');
  await t.update({ input: { draft: '', phase: 'plain', attachmentIds: [] } });
  assert.equal(t.ghost().textContent, '幫我測下一步', 'deleting accepted text restores the same suggestion');
  await t.cleanup();
}

// 2. Configured Right Arrow accepts; Escape outside composer is never stolen.
{
  const t = mountGhost({ settings: { status: 'ready', value: { enabled: true, acceptKey: 'Right', showKeyHint: true }, writable: true } });
  liveNodes = [settled];
  await t.update({});
  assert.equal(t.ghost().textContent, '幫我測下一步');
  assert.match(t.card.querySelector('[data-dsh-next-turn-badge]').textContent, /→/);
  Object.defineProperty(document, 'activeElement', { value: document.body, configurable: true });
  const outside = new dom.window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
  window.dispatchEvent(outside);
  assert.equal(outside.defaultPrevented, false);
  assert.ok(t.ghost());
  Object.defineProperty(document, 'activeElement', { value: t.editable, configurable: true });
  await act(async () => {
    t.editable.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  });
  assert.equal(t.calls.length, 1);
  assert.ok(t.ghost(), 'acceptance no longer permanently retires the key');
  await t.cleanup();
}

// 3. Ranked predictions cycle with Up/Down and only the selected one is accepted.
{
  const ranked = {
    ...settled,
    data: { ...settled.data, blocks: [{ kind: 'text', text: 'Answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 先跑測試 ⟂ 先補文件 ⟂ 先發版"' }] },
  };
  liveNodes = [ranked];
  const t = mountGhost({ settings: { status: 'ready', value: { enabled: true, acceptKey: 'Tab', showKeyHint: true }, writable: true } });
  await t.update({});
  assert.equal(t.ghost().textContent, '先跑測試');
  assert.match(t.card.querySelector('[data-dsh-next-turn-badge]').textContent, /^1\/3 Tab ↹$/);
  Object.defineProperty(document, 'activeElement', { value: t.editable, configurable: true });
  const press = async key => act(async () => {
    t.editable.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
  await press('ArrowDown');
  assert.equal(t.ghost().textContent, '先補文件');
  assert.match(t.ghost().parentElement.querySelector('[data-dsh-next-turn-live]').textContent, /第 2／3 個/);
  await press('ArrowDown'); assert.equal(t.ghost().textContent, '先發版');
  await press('ArrowDown'); assert.equal(t.ghost().textContent, '先跑測試');
  await press('ArrowUp'); assert.equal(t.ghost().textContent, '先發版');
  await press('Tab');
  assert.equal(t.calls.at(-1).text, '先發版');
  assert.ok(t.ghost(), 'accepted candidate remains until draft covers it');
  await t.update({ input: { draft: '先發版', phase: 'plain', attachmentIds: [] } });
  assert.equal(t.ghost(), null);
  await t.update({ input: { draft: '', phase: 'plain', attachmentIds: [] } });
  assert.ok(t.ghost());
  await t.cleanup();
}

// 4. Actionable-only filters mixed/echo/filler candidates and hides when none remain.
{
  const mixed = {
    ...settled,
    data: { ...settled.data, blocks: [{ kind: 'text', text: 'Answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 所以多候選其實不會多太多錢？ ⟂ 好的，謝謝！ ⟂ 先跑整合測試"' }] },
  };
  liveNodes = [mixed];
  const t = mountGhost({ settings: { status: 'ready', value: { enabled: true, actionableOnly: false }, writable: true } });
  await t.update({});
  assert.equal(t.ghost().textContent, '所以多候選其實不會多太多錢？');
  assert.match(t.card.querySelector('[data-dsh-next-turn-badge]').textContent, /^1\/3 Tab ↹$/);
  await t.update({ settings: { status: 'ready', value: { enabled: true, actionableOnly: true }, writable: true } });
  assert.equal(t.ghost().textContent, '先跑整合測試');
  assert.doesNotMatch(t.card.querySelector('[data-dsh-next-turn-badge]').textContent, /\/3/);
  const allFiller = {
    ...settled,
    data: { ...settled.data, blocks: [{ kind: 'text', text: 'Answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 好的，謝謝！ ⟂ 所以這樣就可以了嗎？ ⟂ OK"' }] },
  };
  liveNodes = [allFiller];
  await t.update({ chat: { nodes: stableStore } });
  assert.equal(t.ghost(), null, 'actionable-only must hide the green ghost when no candidate survives');
  await t.update({ settings: { status: 'ready', value: { enabled: true, actionableOnly: false }, writable: true } });
  assert.ok(t.ghost(), 'turning actionable-only off restores candidates immediately');
  await t.cleanup();
}

// 5. An IME composition that ends after typing hid the ghost must not poison Tab.
{
  liveNodes = [settled];
  const t = mountGhost();
  await t.update({});
  assert.ok(t.ghost());
  await act(async () => { window.dispatchEvent(new dom.window.CompositionEvent('compositionstart')); });
  await t.update({ input: { draft: '正在輸入', phase: 'plain', attachmentIds: [] } });
  assert.equal(t.ghost(), null);
  // compositionend arrives while ghost is hidden, so its listener is absent.
  Window_CompositionEnd: {
    const ev = new dom.window.CompositionEvent('compositionend');
    window.dispatchEvent(ev);
  }
  await t.update({ input: { draft: '', phase: 'plain', attachmentIds: [] } });
  assert.ok(t.ghost());
  Object.defineProperty(document, 'activeElement', { value: t.editable, configurable: true });
  await act(async () => {
    t.editable.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  });
  assert.equal(t.calls.at(-1)?.text, '幫我測下一步', 'Tab must insert after a stale composition was cleaned up');
  assert.ok(t.ghost());
  await t.cleanup();
}

// 6. Local personalization persists aggregate weights only and can rerank/revert.
{
  clearPersonalization();
  const mixed = {
    ...settled,
    data: { ...settled.data, blocks: [{ kind: 'text', text: 'Answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 所以我們現在是不是應該要先討論一下下一步要怎麼做比較好？ ⟂ 先跑整合測試"' }] },
  };
  liveNodes = [mixed];
  let learned = normalizeEmpty();
  function normalizeEmpty() { return readPersonalization(); }
  for (let i = 0; i < 3; i++) {
    learned = updatePreferenceProfile(learned, candidateFeatures('先跑整合測試'), [candidateFeatures('所以我們現在是不是應該要先討論一下下一步要怎麼做比較好？')], 'selection');
  }
  localStorage.setItem(PERSONALIZATION_KEY, JSON.stringify(learned));
  const raw = localStorage.getItem(PERSONALIZATION_KEY);
  assert.ok(!raw.includes('先跑整合測試') && !raw.includes('討論'), 'persisted learning stores no candidate text');
  const t = mountGhost({ settings: { status: 'ready', value: { enabled: true, personalization: true }, writable: true } });
  await t.update({});
  assert.equal(t.ghost().textContent, '先跑整合測試', 'learned preference reranks a later candidate to the front');
  await t.update({ settings: { status: 'ready', value: { enabled: true, personalization: false }, writable: true } });
  assert.match(t.ghost().textContent, /^所以我們現在/, 'turning personalization off restores host ranking without erasing weights');
  assert.equal(readPersonalization().samples, 3);
  clearPersonalization();
  assert.equal(localStorage.getItem(PERSONALIZATION_KEY), null);
  assert.equal(readPersonalization().samples, 0);
  await t.cleanup();
}

// 7. Real choices and authored submission produce local aggregate feedback.
{
  clearPersonalization();
  const ranked = {
    ...settled,
    data: { ...settled.data, blocks: [{ kind: 'text', text: 'Answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 先跑測試 ⟂ 先補文件 ⟂ 先發版"' }] },
  };
  liveNodes = [ranked];
  let t = mountGhost({ settings: { status: 'ready', value: { enabled: true, personalization: true }, writable: true } });
  await t.update({});
  Object.defineProperty(document, 'activeElement', { value: t.editable, configurable: true });
  await act(async () => {
    t.editable.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
  });
  assert.equal(t.ghost().textContent, '先補文件');
  await act(async () => {
    t.editable.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  });
  let profile = readPersonalization();
  assert.equal(profile.samples, 1);
  assert.equal(profile.selections, 1);
  assert.ok(Object.values(profile.weights).some(v => v !== 0));
  assert.ok(!localStorage.getItem(PERSONALIZATION_KEY).includes('先補文件'), 'choice feedback never persists candidate text');
  await t.cleanup();
  clearPersonalization();
  t = mountGhost({ settings: { status: 'ready', value: { enabled: true, personalization: true }, writable: true } });
  await t.update({});
  await t.update({ input: { draft: '先補文件', phase: 'plain', attachmentIds: [] } });
  await t.update({ input: { draft: '', phase: 'plain', attachmentIds: [] }, session: { running: true } });
  profile = readPersonalization();
  assert.equal(profile.samples, 1);
  assert.equal(profile.authored, 1);
  assert.ok(!localStorage.getItem(PERSONALIZATION_KEY).includes('先補文件'), 'authored feedback stores features only');
  await t.cleanup();
  clearPersonalization();
  liveNodes = [];
  t = mountGhost({ settings: { status: 'ready', value: { enabled: true, personalization: true }, writable: true } });
  await t.update({});
  assert.equal(t.ghost(), null);
  await t.update({ input: { draft: '為什麼？', phase: 'plain', attachmentIds: [] } });
  await t.update({ input: { draft: '', phase: 'plain', attachmentIds: [] }, session: { running: true } });
  profile = readPersonalization();
  assert.equal(profile.samples, 1, 'a real sent user message is learned even with no prediction/ghost');
  assert.equal(profile.authored, 1);
  assert.ok(profile.weights.concise > 0 && profile.weights.question > 0);
  assert.ok(!localStorage.getItem(PERSONALIZATION_KEY).includes('為什麼'), 'actual sent text is never stored');
  await t.cleanup();
  clearPersonalization();
}

// 8. Settings page mounts with real hooks and writes defaults/controls.
{
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  let setCalls = 0; let resetCalls = 0; const writes = [];
  const snapshot = { status: 'ready', writable: true, value: { enabled: true, maxPredictionChars: 140, showKeyHint: true, acceptKey: 'Tab' } };
  await act(async () => { root.render(React.createElement(NextTurnSettings, {
    useGhostSettings: selector => selector(snapshot),
    setGhostField: async (...args) => { setCalls++; writes.push(args); return true; },
    resetGhostSettings: async () => { resetCalls++; return true; },
  })); });
  assert.ok(host.querySelector('[data-dsh-next-turn-settings]'));
  assert.equal(host.querySelectorAll('[role="switch"]').length, 4);
  assert.equal(host.querySelector('input[type="number"]').value, '140');
  assert.equal(host.querySelector('select').value, 'Tab');
  const firstSwitch = host.querySelector('[role="switch"]');
  await act(async () => { firstSwitch.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await Promise.resolve(); });
  assert.equal(setCalls, 1);
  const actionableSwitch = host.querySelectorAll('[role="switch"]')[2];
  assert.equal(actionableSwitch.getAttribute('aria-checked'), 'false');
  await act(async () => { actionableSwitch.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await Promise.resolve(); });
  assert.deepEqual(writes.at(-1), ['actionableOnly', true], 'actionable-only switch writes the intended Config field');
  const reset = host.querySelector('[data-dsh-next-turn-setting="reset"]');
  await act(async () => { reset.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await Promise.resolve(); });
  assert.equal(resetCalls, 1);
  await act(async () => root.unmount()); host.remove();
}
console.log('react integration: overlay lifecycle, stable snapshot cache, Tab/Right/Esc, settings mount passed');
