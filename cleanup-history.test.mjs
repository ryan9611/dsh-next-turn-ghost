import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  analyzeFrames, compressFrame, decodeDshLog, scanZstdFrames,
} from './cleanup-history.mjs';

const script = fileURLToPath(new URL('./cleanup-history.mjs', import.meta.url));
const SESSION = 'session-11111111-1111-4111-8111-111111111111';

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const eventLine = (events) => Buffer.from(events.map(event => JSON.stringify(event)).join('\n') + '\n');
const assistant = (seq, content) => ({
  type: 'assistant/message', seq, time: 1797775200000 + seq, data: { message: { role: 'assistant', content } },
});

function fixturePlains() {
  const header = {
    type: 'session', version: 4, id: SESSION, createdAt: 1797775200000,
    cwd: '/Users/example/project', isSeeded: false, delegationDepth: 0, agentPreset: 'standard',
  };
  return [
    eventLine([header]),
    eventLine([
      { type: 'permission/preset', seq: 0, time: 1797775200001, data: { preset: 'workspace-write' } },
      { type: 'user/message', seq: 1, time: 1797775200002, data: { role: 'user', content: [{ type: 'text', text: '問題' }] } },
      { type: 'turn/start', seq: 2, time: 1797775200003, data: { turn: 1 } },
    ]),
    eventLine([
      assistant(3, [{ type: 'text', text: '第一個回答。\n\n<!-- DSH_NEXT_TURN: 檢查結果 -->\n' }]),
    ]),
    eventLine([
      assistant(4, [
        { type: 'reasoning', text: '推理中的 <!-- DSH_NEXT_TURN: reasoning --> 原樣保留' },
        { type: 'text', text: '正文保留 <!-- DSH_NEXT_TURN: inline --> 原樣' },
        { type: 'text', text: '格式範例\n\n<!-- DSH_NEXT_TURN: <prediction> -->' },
      ]),
    ]),
    eventLine([
      { type: 'tool/result', seq: 5, time: 1797775200005, data: { message: { role: 'tool', content: [{ type: 'text', text: 'tool output' }] } } },
      assistant(6, [{ type: 'text', text: '保留正文\n\n<!-- DSH_NEXT_TURN: 第二個 -->  \n' }]),
      { type: 'step/end', seq: 7, time: 1797775200007, data: { turn: 1, step: 1 } },
    ]),
    eventLine([
      assistant(8, [{ type: 'text', text: '最後正文。\n<!-- DSH_NEXT_TURN: 第三個 -->\r\n' }]),
    ]),
    eventLine([{ type: 'session/end-seed', seq: 9, time: 1797775200009, data: {} }]),
  ];
}

function makeHome(t, plains) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cleanup-history-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  const dir = path.join(home, 'sessions', '--Users-example-project--', SESSION);
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, 'session.v4.jsonl.zstd');
  const original = Buffer.concat(plains.map(plain => compressFrame(plain)));
  fs.writeFileSync(log, original, { mode: 0o600 });
  return { root, home, log, original };
}

function runCli(args, home, extraEnv = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: { ...process.env, DSH_HOME: home, DSH_SESSION_ID: '', ...extraEnv },
  });
}

function parseSummary(result) {
  assert.equal(result.signal, null, result.stderr);
  const output = result.stdout.trim();
  const start = output.indexOf('{');
  assert.notEqual(start, -1, `missing summary in stdout:\n${result.stdout}\n${result.stderr}`);
  return JSON.parse(output.slice(start));
}

test('cleanup keeps the DSH frame container valid and restores byte-for-byte from backup', (t) => {
  const plains = fixturePlains();
  const f = makeHome(t, plains);
  const oldScan = scanZstdFrames(f.original);
  assert.equal(oldScan.frames.length, plains.length);
  const backup = path.join(f.root, 'backup');

  const applied = runCli(['--apply', '--include-active', '--allow-live-dsh', '--backup-dir', backup], f.home);
  assert.equal(applied.status, 0, applied.stderr + applied.stdout);
  const summary = parseSummary(applied);
  assert.deepEqual(summary, {
    scanned: 1, matchedSessions: 1, removedComments: 3, rewrittenFrames: 3,
    appliedSessions: 1, skippedActive: [], errors: [], apply: true, includeActive: true, backup,
  });

  const updated = fs.readFileSync(f.log);
  const decoded = decodeDshLog(updated, 'test candidate');
  const newScan = scanZstdFrames(updated);
  assert.equal(newScan.tornStart, undefined);
  assert.equal(newScan.frames.length, plains.length, 'every original append frame must remain a frame');
  assert.equal(newScan.frames[0].end, oldScan.frames[0].end, 'header frame size must not change');
  assert.ok(updated.subarray(0, newScan.frames[0].end).equals(f.original.subarray(0, oldScan.frames[0].end)));
  assert.equal(decoded.plains[0].toString('utf8').split('\n').length, 2);
  assert.equal(decoded.plains[0].at(-1), 0x0a);
  assert.equal(analyzeFrames(decoded.plains).trailingMarkers, 0);
  assert.equal(analyzeFrames(decoded.plains).totalEvents, analyzeFrames(plains).totalEvents);

  const changed = new Set([2, 4, 5]);
  for (let i = 0; i < plains.length; i++) {
    const before = plains[i];
    const oldBytes = f.original.subarray(oldScan.frames[i].start, oldScan.frames[i].end);
    const newBytes = updated.subarray(newScan.frames[i].start, newScan.frames[i].end);
    if (!changed.has(i)) {
      assert.ok(newBytes.equals(oldBytes), `untouched frame ${i} must remain byte-identical`);
      assert.ok(decoded.plains[i].equals(before));
    } else {
      assert.ok(!newBytes.equals(oldBytes), `changed frame ${i} was not recompressed`);
    }
  }

  const textAt = (frame, block = 0) => decoded.plains[frame].toString('utf8').trim().split('\n')
    .map(line => JSON.parse(line)).find(event => event.type === 'assistant/message')
    .data.message.content[block].text;
  assert.equal(textAt(2), '第一個回答。');
  assert.equal(textAt(4), '保留正文');
  assert.equal(textAt(5), '最後正文。');
  assert.match(JSON.parse(decoded.plains[3].toString('utf8').trim()).data.message.content[0].text, /reasoning/);
  assert.match(JSON.parse(decoded.plains[3].toString('utf8').trim()).data.message.content[1].text, /inline/);
  assert.match(textAt(3, 2), /<prediction>/);
  assert.equal(JSON.parse(decoded.plains[3].toString('utf8').trim()).data.message.content[0].text,
    '推理中的 <!-- DSH_NEXT_TURN: reasoning --> 原樣保留');

  const manifest = JSON.parse(fs.readFileSync(path.join(backup, 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, 2);
  assert.equal(manifest.files.length, 1);
  assert.equal(manifest.files[0].frames, plains.length);
  assert.equal(manifest.files[0].rewrittenFrames, 3);
  assert.equal(manifest.files[0].removedComments, 3);
  assert.equal(manifest.files[0].sha256, sha256(f.original));
  assert.ok(fs.readFileSync(path.join(backup, manifest.files[0].backup)).equals(f.original));

  const restored = runCli(['--apply', '--restore', backup, '--allow-live-dsh'], f.home);
  assert.equal(restored.status, 0, restored.stderr + restored.stdout);
  assert.match(restored.stdout, /restored 1 session log/);
  assert.ok(fs.readFileSync(f.log).equals(f.original));
});

test('the previous single-frame rewrite is refused without touching the file', (t) => {
  const plains = fixturePlains();
  const f = makeHome(t, plains);
  const broken = compressFrame(Buffer.concat(plains));
  fs.writeFileSync(f.log, broken);
  const backup = path.join(f.root, 'backup');

  const result = runCli(['--apply', '--include-active', '--allow-live-dsh', '--backup-dir', backup], f.home);
  assert.equal(result.status, 1);
  const summary = parseSummary(result);
  assert.equal(summary.appliedSessions, 0);
  assert.equal(summary.rewrittenFrames, 0);
  assert.match(summary.errors[0], /first frame is not exactly one header line/);
  assert.ok(fs.readFileSync(f.log).equals(broken));
  assert.equal(fs.existsSync(backup), false);
});

test('dry-run previews the active session without writing it', (t) => {
  const plains = fixturePlains();
  const f = makeHome(t, plains);
  const result = runCli([], f.home, { DSH_SESSION_ID: SESSION });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  const summary = parseSummary(result);
  assert.equal(summary.apply, false);
  assert.equal(summary.appliedSessions, 0);
  assert.equal(summary.removedComments, 3);
  assert.deepEqual(summary.skippedActive, [{ id: SESSION, wouldRemove: 3 }]);
  assert.ok(fs.readFileSync(f.log).equals(f.original));
  assert.equal(scanZstdFrames(f.original).frames.length, plains.length);
  assert.ok(analyzeFrames(decodeDshLog(f.original).plains).trailingMarkers === 3);
});
