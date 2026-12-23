import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as host from './index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const selfPkg = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));

assert.equal(host.name, 'dsh-next-turn-ghost');
assert.deepEqual(host.inject, ['systemPrompt']);
let section = null;
host.apply({ systemPrompt: { section(s) { section = s; } } });
assert.equal(section.name, 'local:next-turn-ghost');
assert.equal(section.order, 9950);
assert.equal(section.interpolate, false);
assert.equal(typeof section.text, 'function');
assert.match(section.retirement, /Do not append/);
const ordinaryContext = { session: { header: { origin: undefined, delegationDepth: undefined } } };
const ordinaryInstruction = section.text(ordinaryContext);
assert.match(ordinaryInstruction, /\[dsh-next-turn\]: # "DSH_NEXT_TURN: <candidate 1> ⟂ <candidate 2> ⟂ <candidate 3>"/);
assert.match(ordinaryInstruction, /Up\/Down arrows/);
assert.match(ordinaryInstruction, /same conversation model/);
assert.match(ordinaryInstruction, /Do not mention the hint or prediction in visible text/);
assert.match(ordinaryInstruction, /structured-output schema/);
assert.match(ordinaryInstruction, /never over 140 characters/);
assert.equal(section.text({}), ordinaryInstruction, 'registry-only assembly gets the normal instruction');
assert.equal(section.text({ session: { header: { origin: 'subagent', delegationDepth: 1 } } }), '', 'subagents are excluded');
assert.equal(section.text({ session: { header: { origin: 'side' } } }), '', 'side/internal conversations are excluded');
assert.equal(section.text({ session: { header: { origin: undefined, delegationDepth: 2 } } }), '', 'delegated descendants are excluded');
assert.match(section.text({ session: { header: { origin: 'rewind' } } }), /Next-Turn Prompt Prediction/, 'user-facing rewind branches retain predictions');

let tuned = null;
host.apply({ systemPrompt: { section(s) { tuned = s; } } }, { enabled: true, maxPredictionChars: 999 });
assert.match(tuned.text(ordinaryContext), /never over 300 characters/, 'length setting is bounded');
assert.deepEqual(host.normalizeConfig({ enabled: false, maxPredictionChars: 12 }), { enabled: false, maxPredictionChars: 20, showKeyHint: true, acceptKey: 'Tab', actionableOnly: false, personalization: true });
assert.deepEqual(host.normalizeConfig({ maxPredictionChars: 'wat', showKeyHint: false, acceptKey: 'Right', actionableOnly: true }), { enabled: true, maxPredictionChars: 140, showKeyHint: false, acceptKey: 'Right', actionableOnly: true, personalization: true });
assert.equal(host.normalizeConfig({ acceptKey: 'F13' }).acceptKey, 'Tab');
let off = null;
host.apply({ systemPrompt: { section(s) { off = s; } } }, { enabled: false });
assert.equal(off.text(ordinaryContext), '', 'disabled removes the instruction from new assemblies');
// Config-derived volatile references are read at every assembly, so the
// Settings page can hot-update behavior without reloading the plugin.
let liveEnabled = true;
let liveLength = 180;
const volatile = getter => ({ get: getter });
let liveSection = null;
host.apply({ systemPrompt: { section(s) { liveSection = s; } } }, {
  enabled: volatile(() => liveEnabled), maxPredictionChars: volatile(() => liveLength), showKeyHint: volatile(() => true),
});
assert.match(liveSection.text(ordinaryContext), /never over 180 characters/);
liveEnabled = false;
assert.equal(liveSection.text(ordinaryContext), '', 'settings toggle takes effect on the next model assembly');
const parsedConfig = host.Config({ maxPredictionChars: 222, showKeyHint: false });
assert.equal(parsedConfig.enabled.get(), true);
assert.equal(parsedConfig.maxPredictionChars.get(), 222);
assert.equal(parsedConfig.showKeyHint.get(), false);
assert.throws(() => host.Config({ maxPredictionChars: 2 }), /expected number >= 20/, 'schema rejects below the supported range');
assert.throws(() => host.Config({ maxPredictionChars: 999 }), /expected number <= 300/, 'schema rejects above the supported range');

let moduleRecord = null;
const sandbox = {
  window: { __ModuleLoader__: { load(record) { moduleRecord = record; } } },
  console,
};
vm.runInNewContext(fs.readFileSync(path.join(here, 'client.js'), 'utf8'), sandbox);
assert.equal(moduleRecord.id, selfPkg.name, 'client module id must match the manifest name');
const fakeReact = { createElement() {}, useState() {}, useEffect() {}, useRef() {} };
const plugin = moduleRecord.factory((name) => {
  assert.equal(name, 'react');
  return fakeReact;
});
const { encodeLatestPrediction, cleanPrediction, cleanCandidates, isActionableCandidate, ghostVisibility, composerLabels, settingsLabels, clampLength, normalizeAcceptKey, ghostAnnouncement, extractPrediction, layoutFromRects, candidateFeatures, updatePreferenceProfile, normalizePersonalization, rerankPredictions, describePersonalization, readPersonalization, clearPersonalization, PERSONALIZATION_KEY, applyOnboardingPreferences, applyHistoricalBootstrap } = plugin.__nextTurnTest;

const registrations = [];
const formEffects = [];
const fakeForm = {
  getSnapshot: () => ({ status: 'ready', value: { enabled: true, maxPredictionChars: 140, showKeyHint: true, acceptKey: 'Tab' }, writable: true, revision: 1 }),
  subscribe: () => () => {},
  set: async (field, value) => { formEffects.push(['set', field, value]); return true; },
  unset: async (field) => { formEffects.push(['unset', field]); return true; },
};
plugin.apply({
  slots: {
    inject(name, callback) { return callback(); },
    register(options, component) { registrations.push({ options, component }); },
  },
  configForms: {
    get(namespace) { assert.equal(namespace, 'dsh-next-turn-ghost'); return fakeForm; },
    whileServed(namespaces, callback) { assert.deepEqual([...namespaces], ['dsh-next-turn-ghost']); return callback(new Set(namespaces)); },
  },
  effect(fn) { const dispose = fn(); return typeof dispose === 'function' ? dispose : () => {}; },
});
const overlayRegistration = registrations.find(entry => entry.options.name === 'conversation.input.overlay');
assert.equal(overlayRegistration.options.id, 'next-turn-ghost');
assert.equal(overlayRegistration.options.order, 80);
assert.equal(typeof overlayRegistration.component, 'function');
assert.equal(overlayRegistration.options.inject().hooks.ghostSettings, fakeForm);
const settingsRegistration = registrations.find(entry => entry.options.name === 'settings.section');
assert.equal(settingsRegistration.options.id, 'dsh-next-turn-ghost');
assert.equal(settingsRegistration.options.label(), 'Next-Turn Ghost');
assert.equal(typeof settingsRegistration.component, 'function');
const settingsInjected = settingsRegistration.options.inject();
assert.equal(settingsInjected.hooks.ghostSettings, fakeForm);
assert.equal(await settingsInjected.setGhostField('enabled', false), true);
assert.equal(await settingsInjected.resetGhostSettings(), true);
assert.deepEqual(formEffects, [
  ['set', 'enabled', false],
  ['unset', 'enabled'], ['unset', 'maxPredictionChars'], ['unset', 'showKeyHint'], ['unset', 'acceptKey'], ['unset', 'actionableOnly'], ['unset', 'personalization'],
]);

const settled = {
  key: 'assistant:turn7:step2',
  kind: 'assistant-step',
  anchorSeq: 42,
  data: {
    status: 'settled',
    turn: 7,
    step: 2,
    blocks: [
      { kind: 'reasoning', text: 'private reasoning that is not a prediction' },
      { kind: 'text', text: 'Normal visible answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 幫我把更新 watcher 測過一次"' },
    ],
  },
};
const snap = (...nodes) => ({ nodes: { values: () => nodes } });
assert.equal(encodeLatestPrediction(snap(settled)), 'assistant:turn7:step2\u0000幫我把更新 watcher 測過一次');
assert.deepEqual(Array.from(cleanCandidates('先跑測試 ⟂ 先補文件 ⟂ 先跑測試 ⟂ ')), ['先跑測試', '先補文件']);
assert.deepEqual(Array.from(cleanCandidates('先跑測試 ⟂ 先跑測試！ ⟂ 先跑測試吧 ⟂ 先推進下一步')),
  ['先跑測試', '先推進下一步'], 'punctuation and near-identical filler candidates are filtered');
assert.deepEqual(Array.from(cleanCandidates('好的，謝謝！ ⟂ 先跑整合測試 ⟂ OK。 ⟂ 先補 CI')),
  ['先跑整合測試', '先補 CI', '好的，謝謝！', 'OK。'], 'low-information acknowledgements are demoted behind actionable choices');
assert.equal(isActionableCandidate('先跑整合測試'), true);
assert.equal(isActionableCandidate('下一步解 `.eimg` variant'), true);
assert.equal(isActionableCandidate('幫我重新開啟 DSH'), true);
assert.equal(isActionableCandidate('Run the integration suite'), true);
assert.equal(isActionableCandidate('好的，謝謝！'), false);
assert.equal(isActionableCandidate('所以多候選其實不會多太多錢？'), false, 'echo-style confirmation question is not actionable');
assert.equal(isActionableCandidate('這個看起來很酷'), false);
assert.match(host.buildInstruction(140, true), /ACTIONABLE-ONLY SETTING IS ON/);
assert.doesNotMatch(host.NEXT_TURN_INSTRUCTION, /ACTIONABLE-ONLY SETTING IS ON/);
{
  let learned = normalizePersonalization(null);
  const conciseAction = candidateFeatures('先跑整合測試');
  const wordyQuestion = candidateFeatures('所以我們現在是不是應該要先討論一下下一步要怎麼做比較好？');
  for (let i = 0; i < 3; i++) learned = updatePreferenceProfile(learned, conciseAction, [wordyQuestion], 'selection');
  assert.equal(learned.samples, 3);
  assert.equal(learned.selections, 3);
  assert.ok(learned.weights.action > 0.5);
  assert.ok(learned.weights.question < 0);
  assert.deepEqual(Array.from(rerankPredictions(['所以我們現在是不是應該要先討論一下下一步要怎麼做比較好？', '先跑整合測試'], learned)),
    ['先跑整合測試', '所以我們現在是不是應該要先討論一下下一步要怎麼做比較好？']);
  assert.equal(rerankPredictions(['a', 'b'], normalizePersonalization(null))[0], 'a', 'fewer than three signals never rerank');
  assert.match(describePersonalization(learned, 'zh-TW'), /偏好可執行指令/);
  assert.match(describePersonalization(learned, 'en-US'), /actionable commands/);
  const authored = updatePreferenceProfile(learned, candidateFeatures('好'), [conciseAction], 'authored');
  assert.equal(authored.authored, 1);
  assert.equal(authored.selections, 3);
  let authoredOnly = normalizePersonalization(null);
  for (let i = 0; i < 4; i++) authoredOnly = updatePreferenceProfile(authoredOnly, candidateFeatures('為什麼？'), [], 'authored');
  assert.equal(authoredOnly.samples, 4);
  assert.equal(authoredOnly.authored, 4);
  assert.ok(authoredOnly.weights.concise > 0.5 && authoredOnly.weights.question > 0);
  assert.deepEqual(Array.from(rerankPredictions(['請先幫我跑完整的整合測試並回報結果。', '為什麼？'], authoredOnly)), ['為什麼？', '請先幫我跑完整的整合測試並回報結果。']);
  assert.match(describePersonalization(authoredOnly, 'zh-TW'), /偏好精簡/);
  let onboarded = applyOnboardingPreferences(normalizePersonalization(null), { length: 'short', stance: 'discussion', technical: 'keep' });
  assert.equal(onboarded.onboarded, true); assert.equal(onboarded.samples, 3); assert.ok(onboarded.weights.question > 0 && onboarded.weights.action < 0);
  let boot = applyHistoricalBootstrap(onboarded, { version: 1, kind: 'dsh-next-turn-style-bootstrap', messageCount: 10000, mean: { concise: -1, action: 1, question: 0, technical: 1 } });
  assert.equal(boot.historicalSamples, 10000); assert.ok(boot.historicalWeight <= 1); assert.ok(boot.samples < 32, 'large histories stay a bounded prior');
}
{
  const ranked = { ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: 'Answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 先跑測試 ⟂ 先補文件 ⟂ 先發版"' }] } };
  assert.equal(encodeLatestPrediction(snap(ranked)), 'assistant:turn7:step2\u0000先跑測試\u001f先補文件\u001f先發版');
}
{
  const malformed = { ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: 'Answer.\n\n[dsh-next-turn]: # "先做一鍵腳本，順手補完驗收。" ⟂ "幫我安裝 Ollama 和 Whisper，升級摘要與逐字稿。" ⟂ "現在這樣就好，先告訴我怎麼開來用。"' }] } };
  assert.equal(encodeLatestPrediction(snap(malformed)), 'assistant:turn7:step2\u0000先做一鍵腳本，順手補完驗收。\u001f幫我安裝 Ollama 和 Whisper，升級摘要與逐字稿。\u001f現在這樣就好，先告訴我怎麼開來用。', 'separately quoted ranked candidates are accepted');
  assert.match(host.buildInstruction(140), /ONE pair of straight double quotes that wraps the ENTIRE list/);
  assert.match(host.buildInstruction(140), /MANDATORY FINAL STEP/);
  assert.match(host.buildInstruction(140), /tool-heavy work/);
  assert.match(host.buildInstruction(140), /FINAL SELF-CHECK before stopping/);
  // Actual Hermes turn-157 omission: no definition bytes means no client can
  // display a suggestion; verify that diagnosis remains empty rather than stale.
  const omitted = { ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: '完成工具工作並回報結果。' }] } };
  assert.equal(encodeLatestPrediction(snap(omitted)), '', 'an omitted definition cannot be recovered client-side');
}
{
  const withCode = { ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: 'Answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 下一步解 `.eimg` 格式 ⟂ 先建立媒體索引 ⟂ 先寫報告"' }] } };
  assert.equal(encodeLatestPrediction(snap(withCode)), 'assistant:turn7:step2\u0000下一步解 `.eimg` 格式\u001f先建立媒體索引\u001f先寫報告',
    'a valid definition may contain balanced inline-code backticks inside its title');
}
// Regression: DSH's nodes store is identity-stable across publications while
// the top-level snapshot changes. Cache must never pin an early empty read.
{
  let liveNodes = [];
  const stableStore = { nodes: { values: () => liveNodes } };
  assert.equal(encodeLatestPrediction(stableStore), '');
  liveNodes = [settled];
  assert.equal(encodeLatestPrediction({ nodes: stableStore.nodes }), 'assistant:turn7:step2\u0000幫我把更新 watcher 測過一次',
    'a new top-level snapshot with the same stable nodes object must be re-evaluated');
  liveNodes = [];
  assert.equal(encodeLatestPrediction({ nodes: stableStore.nodes }), '', 'a later publication can clear the prediction');
}
assert.equal(encodeLatestPrediction(snap()), '');
assert.equal(encodeLatestPrediction(snap({ ...settled, data: { ...settled.data, status: 'running' } })), '');
assert.equal(encodeLatestPrediction(snap({ ...settled, key: 'legacy-html', data: { ...settled.data, blocks: [
  { kind: 'text', text: 'Legacy answer.\n\n<!-- DSH_NEXT_TURN: 舊格式清理 -->' },
] } })), 'legacy-html\u0000舊格式清理', 'legacy markers remain readable while history is scrubbed');
assert.equal(encodeLatestPrediction(snap(settled, {
  ...settled,
  key: 'assistant:turn8:step1',
  anchorSeq: 50,
  data: { status: 'settled', turn: 8, step: 1, blocks: [{ kind: 'text', text: 'New answer without a hint.' }] },
})), '', 'an older marker never leaks past a newer unmarked reply');
assert.equal(encodeLatestPrediction(snap({ ...settled, data: { ...settled.data, blocks: [{ kind: 'tool-call', text: '<!-- DSH_NEXT_TURN: fake -->' }] } })), '');
assert.equal(encodeLatestPrediction(snap({ ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: "[dsh-next-turn]: # 'DSH_NEXT_TURN: single quoted'" }] } })), 'assistant:turn7:step2\u0000single quoted');
assert.equal(encodeLatestPrediction(snap({ ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: 'Answer.\n\n[dsh-next-turn]: # "DSH_NEXT_TURN: 「那開始吧」"' }] } })), 'assistant:turn7:step2\u0000「那開始吧」');
// Observed in a long V4.1 Max conversation: the model copied the unique label
// and prediction but treated the DSH_NEXT_TURN token as a placeholder.
assert.equal(encodeLatestPrediction(snap({ ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: 'Chrome 裡的對話已保留；四張原圖已移入專案。\n\n[dsh-next-turn]: # "好，幫我開網站看看實際效果。"' }] } })), 'assistant:turn7:step2\u0000好，幫我開網站看看實際效果。');
assert.equal(encodeLatestPrediction(snap({ ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: 'Normal answer.\n\n```markdown\n[dsh-next-turn]: # "DSH_NEXT_TURN: a documentation example"\n```' }] } })), '', 'examples inside fenced code are not predictions');
assert.equal(encodeLatestPrediction(snap({ ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: "Normal answer.\n\n```markdown\n[dsh-next-turn]: # 'not closed until EOF'" }] } })), '', 'an unclosed example fence is not a prediction');
assert.equal(cleanPrediction('  “好，請幫我重新啟動測試。”  '), '好，請幫我重新啟動測試。');
assert.equal(cleanPrediction('N/A'), '');
assert.equal(cleanPrediction('好'), '好', 'single-character replies are valid predictions');
assert.equal(cleanPrediction('？'), '？');
assert.equal(cleanPrediction(' \n\t '), '');
assert.equal(cleanPrediction('x'.repeat(500)).length, 300);
assert.equal(cleanPrediction('x'.repeat(500), 80).length, 80, 'configured display cap is enforced');
const emojiCut = cleanPrediction('😀'.repeat(10), 5);
assert.equal(Array.from(emojiCut).length, 5, 'truncation counts Unicode code points');
assert.equal(/[\uD800-\uDFFF]/.test(emojiCut.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')), false, 'never leaves a lone UTF-16 surrogate');
assert.equal(emojiCut, '😀😀😀😀…');
assert.equal(encodeLatestPrediction(snap({ ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: 'Four-space indented code is not a prediction.\n\n    [dsh-next-turn]: # "DSH_NEXT_TURN: indented fake"' }] } })), '');
assert.equal(extractPrediction('Inline prose: [dsh-next-turn]: # "DSH_NEXT_TURN: not on its own line"'), '');
// Layout follows the measured editor line; no fixed top/left/right constants.
const hostRect = { top: 100, left: 80, width: 1120, height: 820 };
const placeholderRect = { top: 112, left: 94, width: 1000, height: 24 };
const plainLayout = (...args) => JSON.parse(JSON.stringify(layoutFromRects(...args)));
assert.deepEqual(plainLayout(hostRect, placeholderRect), {
  top: 12, left: 14, width: 922, height: 24, badgeTop: 14, showBadge: true,
});
assert.deepEqual(plainLayout(hostRect, { top: 120, left: 102, width: 900, height: 32 }), {
  top: 20, left: 22, width: 822, height: 32, badgeTop: 26, showBadge: true,
}, 'larger font metrics move text and keycap together');
assert.deepEqual(plainLayout(hostRect, { top: 112, left: 94, width: 140, height: 24 }), {
  top: 12, left: 14, width: 140, height: 24, badgeTop: 14, showBadge: false,
}, 'narrow/mobile composer uses full width and hides keycap instead of overlapping');
assert.equal(layoutFromRects(hostRect, { top: 112, left: 94, width: 170, height: 24 }).width, 92);
assert.equal(layoutFromRects(hostRect, { top: 112, left: 94, width: 170, height: 24 }).showBadge, true);
assert.equal(layoutFromRects(hostRect, { top: 0, left: 0, width: 0, height: 24 }), null, 'unmeasured/hidden editor keeps previous layout');
assert.equal(layoutFromRects(null, placeholderRect), null);

const shown = {
  prediction: '幫我把更新 watcher 測過一次',
  activeKey: 'assistant:turn7:step2',
  retiredKey: null,
  running: false,
  phase: 'plain',
  draft: '',
  attachmentIds: [],
};
assert.equal(ghostVisibility(shown), true);
// Typing covers the suggestion only while the draft is non-empty. It must
// become visible again after the operator deletes everything they typed.
assert.equal(ghostVisibility({ ...shown, draft: '幫我' }), false, 'a non-empty draft covers the ghost');
assert.equal(ghostVisibility({ ...shown, draft: '幫我', retiredKey: undefined }), false);
assert.equal(ghostVisibility({ ...shown, draft: '' }), true, 'deleting the draft restores the unretired ghost');
assert.equal(ghostVisibility({ ...shown, draft: '   ' }), false, 'whitespace still occupies the composer');
// Explicit acceptance or starting the owning turn retires this suggestion.
assert.equal(ghostVisibility({ ...shown, retiredKey: shown.activeKey }), false, 'accepted suggestion stays retired after clearing');
assert.equal(ghostVisibility({ ...shown, running: true }), false);
assert.equal(ghostVisibility({ ...shown, running: undefined }), false);
assert.equal(ghostVisibility({ ...shown, phase: 'claimed' }), false);
assert.equal(ghostVisibility({ ...shown, attachmentIds: ['a'] }), false);
assert.equal(ghostVisibility({ ...shown, prediction: '' }), false);
assert.equal(ghostVisibility({ ...shown, enabled: false }), false, 'settings switch immediately hides existing ghost');
assert.equal(ghostVisibility({ ...shown, enabled: true }), true);
// A genuinely new assistant node gets a fresh key and can show again.
assert.equal(ghostVisibility({ ...shown, activeKey: 'assistant:turn8:step1', retiredKey: shown.activeKey }), true);
assert.equal(composerLabels('zh-TW').badge, 'Tab ↹');
assert.match(composerLabels('zh-TW').title, /Esc 收起/);
assert.match(composerLabels('en-US').accept, /Accept next-turn prediction/);
assert.match(composerLabels(undefined).title, /Esc to dismiss/);
assert.match(composerLabels('zh-TW', 'Right').title, /→ 採納預測/);
assert.equal(composerLabels('en-US', 'Right').badge, '→');
assert.equal(normalizeAcceptKey('Right'), 'Right');
assert.equal(normalizeAcceptKey('anything'), 'Tab');
assert.match(ghostAnnouncement('zh-TW', '下一句', 'Right'), /下一句預測：下一句。按 → 採納/);
assert.match(ghostAnnouncement('en-US', 'next', 'Tab'), /Press Tab to accept or Escape/);
assert.equal(clampLength(2), 20);
assert.equal(clampLength(999), 300);
assert.equal(clampLength('oops'), 140);
assert.match(settingsLabels('zh-TW').enabledTitle, /啟用下一句預測/);
assert.match(settingsLabels('en-US').enabledTitle, /Enable next-turn predictions/);
assert.match(settingsLabels('zh-TW').reset, /恢復預設值/);
console.log('dsh-next-turn-ghost tests passed');
{
  const calls = [];
  const query = {
    async listSessions() {
      return [
        { header: { id: 'ok' } }, { header: { id: 'sub', origin: 'subagent' } },
        { header: { id: 'side', origin: 'side' } }, { header: { id: 'deep', delegationDepth: 2 } },
        { header: { id: 'broken' } }, { header: { id: 'empty' } },
      ];
    },
    async readSession(id) {
      calls.push(id);
      if (id === 'broken') throw new Error('corrupt');
      if (id === 'ok') return { header: { id }, events: [
        { type: 'user/message', time: Date.now() - 1000, data: { content: [{ type: 'text', text: '幫我跑 SECRET_VALUE 測試？' }] } },
        { type: 'assistant/message', time: 11, data: { content: [{ type: 'text', text: 'PRIVATE_ASSISTANT' }] } },
        { type: 'user/message', time: Date.now() - 900, data: { content: [{ type: 'text', text: '先更新文件' }] } },
        { type: 'user/message', time: 13, data: { content: [{ type: 'text', text: 'Agent lead sent a message: relayed instructions' }] } },
        { type: 'user/message', time: 14, data: { content: [{ type: 'text', text: 'x' }] } },
        { type: 'user/message', time: 15, data: { content: [{ type: 'text', text: 'A'.repeat(4001) }] } },
        { type: 'tool/result', time: 16, data: { content: [{ type: 'text', text: 'PRIVATE_TOOL_RESULT' }] } },
      ] };
      return { header: { id }, events: [] };
    },
  };
  const result = await host.scanStyleBootstrap(query, { maxSessions: 20 });
  assert.deepEqual(calls, ['ok', 'broken', 'empty'], 'subagent/side/delegated sessions are never read');
  assert.equal(result.messageCount, 2);
  assert.equal(result.stats.skippedOrigin, 4, 'three excluded sessions plus one relayed message');
  assert.equal(result.stats.skippedShort, 1);
  assert.equal(result.stats.skippedLong, 1);
  assert.equal(result.stats.skippedError, 1);
  assert.deepEqual(Object.keys(result.mean), ['concise', 'action', 'question', 'technical']);
  const serialized = JSON.stringify(result);
  assert.ok(!serialized.includes('SECRET_VALUE') && !serialized.includes('PRIVATE') && !serialized.includes('先更新'));
  const none = await host.scanStyleBootstrap(query, { maxMessages: 0 });
  assert.equal(none.messageCount, 0);
  await assert.rejects(() => host.scanStyleBootstrap({}), /sessionQuery service required/);
  const response = await host.handleHistoryBootstrap({ sessionQuery: query }, new Request('http://localhost/api/dsh-next-turn-ghost.history-bootstrap?days=3650&maxSessions=20', { method: 'POST' }));
  assert.equal(response.status, 200);
  const wire = await response.text();
  assert.ok(!wire.includes('SECRET_VALUE') && !wire.includes('先更新'));
  assert.equal(JSON.parse(wire).messageCount, 2);
  assert.equal((await host.handleHistoryBootstrap({ sessionQuery: query }, new Request('http://localhost/api/dsh-next-turn-ghost.history-bootstrap'))).status, 405);
}
console.log('sessionQuery style-bootstrap scanner tests passed');
