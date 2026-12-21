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
assert.match(ordinaryInstruction, /\[dsh-next-turn\]: # "DSH_NEXT_TURN: <prediction>"/);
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
assert.deepEqual(host.normalizeConfig({ enabled: false, maxPredictionChars: 12 }), { enabled: false, maxPredictionChars: 20 });
assert.deepEqual(host.normalizeConfig({ maxPredictionChars: 'wat' }), { enabled: true, maxPredictionChars: 140 });
let off = null;
host.apply({ systemPrompt: { section(s) { off = s; } } }, { enabled: false });
assert.equal(off.text(ordinaryContext), '', 'disabled removes the instruction from new assemblies');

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
const { encodeLatestPrediction, cleanPrediction, ghostVisibility, composerLabels, scrubLegacyComment, extractPrediction } = plugin.__nextTurnTest;

let slotName = '';
let slotOptions = null;
let slotComponent = null;
plugin.apply({
  slots: {
    inject(name, callback) { slotName = name; return callback(); },
    register(options, component) { slotOptions = options; slotComponent = component; },
  },
});
assert.equal(slotName, 'conversation.input.overlay');
assert.equal(slotOptions.id, 'next-turn-ghost');
assert.equal(slotOptions.order, 80);
assert.equal(typeof slotComponent, 'function');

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
assert.equal(encodeLatestPrediction(snap({ ...settled, data: { ...settled.data, blocks: [{ kind: 'text', text: 'Four-space indented code is not a prediction.\n\n    [dsh-next-turn]: # "DSH_NEXT_TURN: indented fake"' }] } })), '');
assert.equal(extractPrediction('Inline prose: [dsh-next-turn]: # "DSH_NEXT_TURN: not on its own line"'), '');
// DOM scrub is only for actual legacy HTML comments, never general prose/code.
assert.equal(scrubLegacyComment('Answer.\n\n<!-- DSH_NEXT_TURN: old hint -->'), 'Answer.');
assert.equal(scrubLegacyComment('Discuss `DSH_NEXT_TURN: marker` and `[dsh-next-turn]: # "example"`.'), 'Discuss `DSH_NEXT_TURN: marker` and `[dsh-next-turn]: # "example"`.');
assert.equal(scrubLegacyComment('Unclosed <!-- DSH_NEXT_TURN: malformed'), 'Unclosed <!-- DSH_NEXT_TURN: malformed');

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
// A genuinely new assistant node gets a fresh key and can show again.
assert.equal(ghostVisibility({ ...shown, activeKey: 'assistant:turn8:step1', retiredKey: shown.activeKey }), true);
assert.equal(composerLabels('zh-TW').badge, 'Tab ↹');
assert.match(composerLabels('zh-TW').title, /Esc 收起/);
assert.match(composerLabels('en-US').accept, /Accept next-turn prediction/);
assert.match(composerLabels(undefined).title, /Esc to dismiss/);

console.log('dsh-next-turn-ghost tests passed');
