// Standalone runtime-contract checks for @local/dsh-next-turn-ghost v0.6.1.
// No external dependencies; only Node built-ins and the local plugin files.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const packageJson = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
const clientSource = fs.readFileSync(path.join(here, 'client.js'), 'utf8');

// ---------------------------------------------------------------------------
// Tiny dependency-free test harness: runs every test, reports every failure.
// ---------------------------------------------------------------------------
let passed = 0;
let failed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failed += 1;
    failures.push({ name, error });
  }
}

// ---------------------------------------------------------------------------
// Load the UMD-like client in a vm sandbox with a fake window.
// ---------------------------------------------------------------------------
let moduleRecord = null;
const loads = [];
const sandbox = {
  window: {
    __ModuleLoader__: {
      load(record) {
        loads.push(record);
        moduleRecord = record;
      },
    },
  },
  console,
};
vm.runInNewContext(clientSource, sandbox, { filename: path.join(here, 'client.js') });

assert.equal(loads.length, 1, 'client.js must call window.__ModuleLoader__.load exactly once');
assert.equal(typeof moduleRecord.factory, 'function', 'UMD record must expose a factory');

const requiredModules = [];
const fakeReact = {
  createElement() { return null; },
  useState(initial) { return [initial, () => {}]; },
  useEffect() {},
  useLayoutEffect() {},
  useRef(initial) { return { current: initial }; },
};
const plugin = moduleRecord.factory((name) => {
  requiredModules.push(name);
  if (name === 'react') return fakeReact;
  throw new Error(`unexpected require: ${name}`);
});
const api = plugin.__nextTurnTest;
assert.ok(api && typeof api === 'object', 'client must expose __nextTurnTest');

const {
  encodeLatestPrediction,
  cleanPrediction,
  ghostVisibility,
  composerLabels,
  settingsLabels,
  clampLength,
  normalizeAcceptKey,
  extractPrediction,
  layoutFromRects,
} = api;

const host = await import('./index.js');

// ---------------------------------------------------------------------------
// Fixtures and helpers.
// ---------------------------------------------------------------------------
const NUL = '\u0000';
const DEFAULT_KEY = 'assistant:turn7:step2';

function assistant(text, options = {}) {
  const status = options.status ?? 'settled';
  const turn = 'turn' in options ? options.turn : 7;
  const step = 'step' in options ? options.step : 2;
  const key = 'key' in options ? options.key : DEFAULT_KEY;
  const anchorSeq = 'anchorSeq' in options ? options.anchorSeq : 42;
  const data = { status, turn, step };
  if ('blocks' in options) data.blocks = options.blocks;
  if ('finalNode' in options) data.finalNode = options.finalNode;
  if (!('blocks' in options) && !('finalNode' in options)) data.blocks = [{ kind: 'text', text }];
  return { key, kind: options.kind ?? 'assistant-step', anchorSeq, data };
}

function snapshotOf(...nodes) {
  return { nodes: { values: () => nodes } };
}

function encodeText(text, options) {
  return encodeLatestPrediction(snapshotOf(assistant(text, options)));
}

function decoded(encoded) {
  assert.equal(typeof encoded, 'string', 'selector must return a primitive string');
  const cut = encoded.indexOf(NUL);
  if (cut === -1) {
    assert.equal(encoded, '', 'empty result must be the empty string');
    return null;
  }
  return { key: encoded.slice(0, cut), prediction: encoded.slice(cut + 1) };
}

function predictionOf(text, options) {
  const result = decoded(encodeText(text, options));
  return result ? result.prediction : null;
}

function expectPrediction(text, expected, options) {
  const result = decoded(encodeText(text, options));
  if (expected === null) {
    assert.equal(result, null, `expected no prediction, got ${JSON.stringify(result)}`);
  } else {
    assert.ok(result, `expected prediction ${JSON.stringify(expected)}, got none`);
    assert.equal(result.prediction, expected);
  }
  return result;
}

// A Markdown document consisting of a normal answer followed by one line.
function doc(line, before = 'Normal visible answer.') {
  return `${before}\n\n${line}`;
}

const REF = '[dsh-next-turn]: # ';
const legacy = (value) => `<!-- DSH_NEXT_TURN: ${value} -->`;

// ---------------------------------------------------------------------------
// Module loading and exported surface.
// ---------------------------------------------------------------------------
test('module: the UMD record id matches the package name', () => {
  assert.equal(moduleRecord.id, packageJson.name);
});

test('module: the factory only asks for react', () => {
  assert.deepEqual(requiredModules, ['react']);
});

test('module: __nextTurnTest exports the nine pure helpers', () => {
  for (const [name, value] of Object.entries({
    encodeLatestPrediction, cleanPrediction, ghostVisibility, composerLabels, settingsLabels,
    clampLength, normalizeAcceptKey, extractPrediction, layoutFromRects,
  })) {
    assert.equal(typeof value, 'function', `${name} must be exported as a function`);
  }
});

// ---------------------------------------------------------------------------
// Quoted, single-quoted, and parenthesised titles.
// ---------------------------------------------------------------------------
const titleCases = [
  ['double-quoted title with prefix', doc(`${REF}"DSH_NEXT_TURN: hello"`), 'hello'],
  ['single-quoted title with prefix', doc(`${REF}'DSH_NEXT_TURN: hello'`), 'hello'],
  ['parenthesised title with prefix', doc(`${REF}(DSH_NEXT_TURN: hello)`), 'hello'],
  ['double-quoted title without prefix', doc(`${REF}"hello"`), 'hello'],
  ['single-quoted title without prefix', doc(`${REF}'hello'`), 'hello'],
  ['parenthesised title without prefix', doc(`${REF}(hello)`), 'hello'],
  ['spaces around the optional prefix and colon', doc(`${REF}"  DSH_NEXT_TURN  :   hello world   "`), 'hello world'],
  ['tabs around the optional prefix and colon', doc(`${REF}"\tDSH_NEXT_TURN\t:\thello\tworld\t"`), 'hello world'],
  ['fullwidth colon in the optional prefix', doc(`${REF}"DSH_NEXT_TURN：你好"`), '你好'],
  ['lowercase optional prefix is still a prefix', doc(`${REF}"dsh_next_turn: hello"`), 'hello'],
  ['double-quoted title may contain an apostrophe', doc(`${REF}"DSH_NEXT_TURN: it's ready"`), "it's ready"],
  ['double-quoted title may contain parentheses', doc(`${REF}"DSH_NEXT_TURN: call (now) please"`), 'call (now) please'],
  ['single-quoted title may contain internal double quotes', doc(`${REF}'DSH_NEXT_TURN: say "yes" now'`), 'say "yes" now'],
  ['parenthesised title may contain an apostrophe', doc(`${REF}(DSH_NEXT_TURN: it's ready)`), "it's ready"],
  ['parenthesised title may contain internal double quotes', doc(`${REF}(DSH_NEXT_TURN: say "yes" now)`), 'say "yes" now'],
  ['title may contain hash and colon punctuation', doc(`${REF}"DSH_NEXT_TURN: # not a heading: yes"`), '# not a heading: yes'],
  ['trailing spaces after the title are ignored', doc(`${REF}"DSH_NEXT_TURN: hello"    `), 'hello'],
  ['trailing tab after the title is ignored', doc(`${REF}"DSH_NEXT_TURN: hello"\t`), 'hello'],
  ['no space between colon, hash, and title', doc(`${REF.trimEnd()}"DSH_NEXT_TURN: hello"`), 'hello'],
  ['tabs separate colon, hash, and title', doc(`${REF.trimEnd()}\t"DSH_NEXT_TURN:\thello"`), 'hello'],
  ['a title alone at end of input is read', `${REF}"DSH_NEXT_TURN: hello"`, 'hello'],
  ['a title alone at end of input without prefix is read', `${REF}"hello"`, 'hello'],
  ['corner-bracket quotation is preserved', doc(`${REF}"DSH_NEXT_TURN: 「開始吧」"`), '「開始吧」'],
  ['double-quoted title may contain an internal double quote pair', doc(`${REF}"DSH_NEXT_TURN: he said “go” softly"`), 'he said “go” softly'],
];
for (const [name, source, expected] of titleCases) {
  test(`titles: ${name}`, () => {
    expectPrediction(source, expected);
  });
}

const emptyTitleCases = [
  ['double-quoted title', `${REF}""`],
  ['single-quoted title', `${REF}''`],
  ['parenthesised title', `${REF}()`],
  ['double-quoted prefix only', `${REF}"DSH_NEXT_TURN:"`],
  ['single-quoted prefix only', `${REF}'DSH_NEXT_TURN:'`],
  ['parenthesised prefix only', `${REF}(DSH_NEXT_TURN:)`],
  ['double-quoted whitespace only', `${REF}"   "`],
  ['single-quoted whitespace only', `${REF}' \t '`],
  ['parenthesised whitespace only', `${REF}( \t )`],
  ['double-quoted prefix and whitespace only', `${REF}"DSH_NEXT_TURN:   "`],
];
for (const [name, line] of emptyTitleCases) {
  test(`titles: empty prediction (${name}) is rejected`, () => {
    expectPrediction(doc(line), null);
  });
}

test('titles: double-quoted title may carry a final apostrophe-bearing word', () => {
  expectPrediction(doc(`${REF}"DSH_NEXT_TURN: that is the users' choice"`), "that is the users' choice");
});

// ---------------------------------------------------------------------------
// CRLF handling.
// ---------------------------------------------------------------------------
test('CRLF: double-quoted prefixed definition at end of CRLF document', () => {
  expectPrediction('Normal answer.\r\n\r\n[dsh-next-turn]: # "DSH_NEXT_TURN: hello"\r\n', 'hello');
});
test('CRLF: unprefixed definition in the middle of a CRLF document', () => {
  expectPrediction('First line.\r\nSecond line.\r\n\r\n[dsh-next-turn]: # "next step"\r\n\r\nAfterword.\r\n', 'next step');
});
test('CRLF: single-quoted title', () => {
  expectPrediction("Answer.\r\n\r\n[dsh-next-turn]: # 'DSH_NEXT_TURN: single'\r\n", 'single');
});
test('CRLF: parenthesised title', () => {
  expectPrediction('Answer.\r\n\r\n[dsh-next-turn]: # (DSH_NEXT_TURN: parenthesised)\r\n', 'parenthesised');
});
test('CRLF: legacy HTML comment', () => {
  expectPrediction('Answer.\r\n\r\n<!-- DSH_NEXT_TURN: legacy value -->\r\n', 'legacy value');
});
test('CRLF: three leading spaces are still allowed', () => {
  expectPrediction('Answer.\r\n\r\n   [dsh-next-turn]: # "DSH_NEXT_TURN: indented"\r\n', 'indented');
});
test('CRLF: four leading spaces are still indented code', () => {
  expectPrediction('Answer.\r\n\r\n    [dsh-next-turn]: # "DSH_NEXT_TURN: indented"\r\n', null);
});
test('CRLF: closed code fence followed by a real definition', () => {
  const source = 'Answer.\r\n\r\n```md\r\n[dsh-next-turn]: # "DSH_NEXT_TURN: fake"\r\n```\r\n\r\n[dsh-next-turn]: # "next step"\r\n';
  expectPrediction(source, 'next step');
});
test('CRLF: unclosed code fence still hides the definition', () => {
  const source = 'Answer.\r\n\r\n```md\r\n[dsh-next-turn]: # "DSH_NEXT_TURN: fake"\r\n';
  expectPrediction(source, null);
});
test('CRLF: multiline CRLF prose before definition does not leak a marker', () => {
  expectPrediction('Line one.\r\nLine two.\r\n\r\n[dsh-next-turn]: # "DSH_NEXT_TURN: done"\r\n\r\nMore.\r\n', 'done');
});

// ---------------------------------------------------------------------------
// Leading indentation: 0-3 spaces valid, 4 spaces / tabs are code.
// ---------------------------------------------------------------------------
for (const count of [0, 1, 2, 3]) {
  test(`indent: ${count} leading space(s) before a definition are accepted`, () => {
    const indent = ' '.repeat(count);
    expectPrediction(doc(`${indent}[dsh-next-turn]: # "DSH_NEXT_TURN: value"`), 'value');
    expectPrediction(doc(`${indent}[dsh-next-turn]: # 'unprefixed single'`), 'unprefixed single');
    expectPrediction(doc(`${indent}[dsh-next-turn]: # (unprefixed paren)`), 'unprefixed paren');
  });
}
test('indent: four leading spaces before a double-quoted definition are rejected', () => {
  expectPrediction(doc(`    ${REF}"DSH_NEXT_TURN: value"`), null);
});
test('indent: four leading spaces before a single-quoted definition are rejected', () => {
  expectPrediction(doc(`    ${REF}'DSH_NEXT_TURN: value'`), null);
});
test('indent: four leading spaces before a parenthesised definition are rejected', () => {
  expectPrediction(doc(`    ${REF}(DSH_NEXT_TURN: value)`), null);
});
test('indent: four leading spaces at start of input are rejected without preceding prose', () => {
  expectPrediction(`    ${REF}"DSH_NEXT_TURN: value"`, null);
});
test('indent: one leading tab before a definition is rejected', () => {
  expectPrediction(doc(`\t${REF}"DSH_NEXT_TURN: value"`), null);
});
test('indent: mixed spaces and tab are rejected', () => {
  for (const indent of [' \t', '  \t', '\t ', '    ']) {
    expectPrediction(doc(`${indent}${REF}"DSH_NEXT_TURN: value"`), null);
  }
});
test('indent: five leading spaces are rejected', () => {
  expectPrediction(doc(`     ${REF}"DSH_NEXT_TURN: value"`), null);
});
test('indent: leading spaces before a legacy comment follow the same limit', () => {
  expectPrediction(doc(`   ${legacy('three spaces')}`), 'three spaces');
  expectPrediction(doc(`    ${legacy('four spaces')}`), null);
  expectPrediction(doc(`\t${legacy('tab')}`), null);
});

// ---------------------------------------------------------------------------
// Fenced code: unclosed, closed, nested, and same-line variants.
// ---------------------------------------------------------------------------
const FAKE = '[dsh-next-turn]: # "DSH_NEXT_TURN: fake"';
const REAL = '[dsh-next-turn]: # "DSH_NEXT_TURN: real"';
const lines = (...parts) => parts.join('\n');

test('fences: a backtick-fenced example is ignored', () => {
  expectPrediction(lines('Answer.', '', '```markdown', FAKE, '```'), null);
});
test('fences: a tilde-fenced example is ignored', () => {
  expectPrediction(lines('Answer.', '', '~~~markdown', FAKE, '~~~'), null);
});
test('fences: an unclosed backtick fence hides the rest of the message', () => {
  expectPrediction(lines('Answer.', '', '```markdown', FAKE), null);
});
test('fences: an unclosed tilde fence hides the rest of the message', () => {
  expectPrediction(lines('Answer.', '', '~~~markdown', FAKE), null);
});
test('fences: an unclosed four-backtick fence hides earlier-looking closers and later definitions', () => {
  expectPrediction(lines('Answer.', '', '````markdown', FAKE, '```', '', REAL), null);
});
test('fences: a definition after a properly closed backtick fence is accepted', () => {
  expectPrediction(lines('Answer.', '', '```md', FAKE, '```', '', REAL), 'real');
});
test('fences: a definition after a properly closed tilde fence is accepted', () => {
  expectPrediction(lines('Answer.', '', '~~~md', FAKE, '~~~', '', REAL), 'real');
});
test('fences: an earlier fenced example does not win over a later real definition', () => {
  expectPrediction(lines('```', FAKE, '```', '', 'Answer.', '', REAL), 'real');
});
test('fences: a later closed fenced example does not replace an earlier real definition', () => {
  expectPrediction(lines(REAL, '', '```', FAKE, '```'), 'real');
});
test('fences: a later unclosed fenced example does not replace an earlier real definition', () => {
  expectPrediction(lines(REAL, '', '```', FAKE), 'real');
});
test('fences: a longer closing run closes a shorter opening fence', () => {
  expectPrediction(lines('Answer.', '', '```md', FAKE, '````', '', REAL), 'real');
});
test('fences: a shorter closing run does not close a longer opening fence', () => {
  expectPrediction(lines('Answer.', '', '````md', FAKE, '```', '', REAL), null);
});
test('fences: nested four-backtick outer / triple-backtick inner example is ignored', () => {
  expectPrediction(lines('Answer.', '', '````md', '```', FAKE, '```', '````', '', REAL), 'real');
});
test('fences: a different fence character inside a backtick fence does not close it', () => {
  expectPrediction(lines('Answer.', '', '```md', '~~~', FAKE, '~~~', '```', '', REAL), 'real');
});
test('fences: a different fence character inside a tilde fence does not close it', () => {
  expectPrediction(lines('Answer.', '', '~~~md', '```', FAKE, '```', '~~~', '', REAL), 'real');
});
test('fences: a backtick line inside an unclosed tilde fence cannot rescue the definition', () => {
  expectPrediction(lines('Answer.', '', '~~~md', '```', FAKE, '```', '', REAL), null);
});
test('fences: a tilde line inside an unclosed backtick fence cannot rescue the definition', () => {
  expectPrediction(lines('Answer.', '', '```md', '~~~', FAKE, '~~~', '', REAL), null);
});
test('fences: a closing backtick fence may not carry an info string', () => {
  expectPrediction(lines('Answer.', '', '```md', FAKE, '```js', '', REAL), null);
});
test('fences: a closing backtick fence may not be followed by prose', () => {
  expectPrediction(lines('Answer.', '', '```md', FAKE, '``` trailing', '', REAL), null);
});
test('fences: a closing fence may not carry mixed different characters', () => {
  expectPrediction(lines('Answer.', '', '```md', FAKE, '```~', '', REAL), null);
});
for (const count of [1, 2, 3]) {
  test(`fences: opening and closing fences indented by ${count} space(s) are recognized`, () => {
    const indent = ' '.repeat(count);
    expectPrediction(lines('Answer.', '', `${indent}\`\`\`md`, FAKE, `${indent}\`\`\``, '', REAL), 'real');
    expectPrediction(lines('Answer.', '', `${indent}~~~md`, FAKE, `${indent}~~~`, '', REAL), 'real');
  });
}
test('fences: four-space indented backticks are not an opening fence', () => {
  expectPrediction(lines('Answer.', '', '    ```', '', REAL), 'real');
});
test('fences: four-space indented tildes are not an opening fence', () => {
  expectPrediction(lines('Answer.', '', '    ~~~', '', REAL), 'real');
});
test('fences: four-space indented fence line inside a real fence does not close it', () => {
  expectPrediction(lines('Answer.', '', '```md', FAKE, '    ```', '', REAL), null);
});
test('fences: valid backtick info string without backticks opens a fence', () => {
  expectPrediction(lines('Answer.', '', '```js title="x"', FAKE, '```', '', REAL), 'real');
});
test('fences: tilde info strings may contain tildes and backticks', () => {
  expectPrediction(lines('~~~inline ~~~ ``` here', '', REAL), null);
});
test('fences: single and double backticks in prose are not fences', () => {
  expectPrediction(lines('Answer with `inline code` here.', '', REAL), 'real');
  expectPrediction(lines('Answer with ``double ` ticks`` here.', '', REAL), 'real');
});

// ---------------------------------------------------------------------------
// Inline prose versus standalone definitions.
// ---------------------------------------------------------------------------
const inlineRejections = [
  ['preceded by prose', `Prose ${REF}"DSH_NEXT_TURN: inline"`],
  ['followed by prose', `${REF}"DSH_NEXT_TURN: inline" trailing prose`],
  ['surrounded by prose', `Prose ${REF}"DSH_NEXT_TURN: inline" trailing`],
  ['a bullet list item', `- ${REF}"DSH_NEXT_TURN: inline"`],
  ['an asterisk bullet list item', `* ${REF}"DSH_NEXT_TURN: inline"`],
  ['a plus bullet list item', `+ ${REF}"DSH_NEXT_TURN: inline"`],
  ['a numbered list item', `1. ${REF}"DSH_NEXT_TURN: inline"`],
  ['a block quote', `> ${REF}"DSH_NEXT_TURN: inline"`],
  ['a nested block quote', `>> ${REF}"DSH_NEXT_TURN: inline"`],
  ['emphasis wrapping the label', `*[dsh-next-turn]: # "DSH_NEXT_TURN: inline"*`],
  ['two definitions sharing one line', `${REF}"one" ${REF}"two"`],
  ['an inline code span on the same line', `\`${REF}"DSH_NEXT_TURN: inline"\``],
];
for (const [name, line] of inlineRejections) {
  test(`inline prose: rejected when ${name}`, () => {
    expectPrediction(doc(line), null);
  });
}
test('inline prose: a bare marker in ordinary prose is not a definition', () => {
  expectPrediction(doc('DSH_NEXT_TURN: this is just prose'), null);
});
test('inline prose: a standalone definition surrounded by blank lines is accepted', () => {
  expectPrediction(`Intro.\n\n${REF}"DSH_NEXT_TURN: next"\n\nOutro.`, 'next');
});
test('inline prose: a standalone definition immediately after prose is accepted as its own line', () => {
  expectPrediction(`Intro.\n${REF}"DSH_NEXT_TURN: next"`, 'next');
});
test('inline prose: a standalone definition immediately before prose keeps its line boundary', () => {
  expectPrediction(`${REF}"DSH_NEXT_TURN: next"\nOutro.`, 'next');
});

// ---------------------------------------------------------------------------
// Oversized predictions and Unicode.
// ---------------------------------------------------------------------------
test('length: exactly 300 ASCII characters are not truncated', () => {
  const input = 'a'.repeat(300);
  assert.equal(cleanPrediction(input), input);
});
test('length: 301 ASCII characters become 299 characters plus an ellipsis', () => {
  const output = cleanPrediction('a'.repeat(301));
  assert.equal(output, `${'a'.repeat(299)}…`);
  assert.equal(Array.from(output).length, 300);
});
test('length: 500 ASCII characters honor the default 300 cap', () => {
  const output = cleanPrediction('x'.repeat(500));
  assert.equal(Array.from(output).length, 300);
  assert.equal(output, `${'x'.repeat(299)}…`);
});
test('length: configured caps 20 and 80 are enforced as hard output lengths', () => {
  for (const limit of [20, 80]) {
    const output = cleanPrediction('x'.repeat(500), limit);
    assert.equal(Array.from(output).length, limit);
    assert.equal(output, `${'x'.repeat(limit - 1)}…`);
  }
});
test('length: a configured cap above 300 is clamped to 300', () => {
  const output = cleanPrediction('x'.repeat(500), 999);
  assert.equal(Array.from(output).length, 300);
  assert.equal(output, `${'x'.repeat(299)}…`);
});
test('length: the cap is read through encode as well as cleanPrediction', () => {
  expectPrediction(doc(`${REF}"DSH_NEXT_TURN: ${'z'.repeat(400)}"`), `${'z'.repeat(299)}…`);
});
test('length: truncation counts astral emoji as one code point each', () => {
  const output = cleanPrediction('😀'.repeat(400));
  assert.equal(Array.from(output).length, 300);
  assert.equal(output, `${'😀'.repeat(299)}…`);
  assert.equal(output.length, 599, '299 surrogate pairs plus the single-unit ellipsis');
  assert.equal(/[\uD800-\uDFFF]/.test(output.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')), false);
});
test('length: a small configured cap never splits a surrogate pair', () => {
  for (const limit of [1, 2, 3, 5, 10]) {
    const output = cleanPrediction('😀'.repeat(40), limit);
    assert.equal(Array.from(output).length, limit);
    assert.equal(/[\uD800-\uDFFF]/.test(output.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')), false, `limit ${limit}`);
  }
});
test('length: mixed BMP and astral characters are truncated on a code-point boundary', () => {
  const input = '字😀𠮷'.repeat(150);
  const output = cleanPrediction(input);
  const points = Array.from(output);
  assert.equal(points.length, 300);
  assert.equal(points.at(-1), '…');
  assert.equal(points.slice(0, 299).join(''), Array.from(input).slice(0, 299).join(''));
  assert.equal(/[\uD800-\uDFFF]/.test(output.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')), false);
});
test('length: ZWJ emoji sequences stay valid UTF-16 and respect the code-point cap', () => {
  const output = cleanPrediction('👨‍👩‍👧‍👦'.repeat(80));
  assert.equal(Array.from(output).length, 300);
  assert.equal(pointsSafe(output), true);
  function pointsSafe(value) {
    return !/[\uD800-\uDFFF]/.test(value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ''));
  }
});
test('length: a short limit truncates oversized astral input to limit code points', () => {
  assert.equal(cleanPrediction('😀'.repeat(10), 5), '😀😀😀😀…');
});
test('length: astral input exactly at the limit is preserved', () => {
  const input = '😀'.repeat(300);
  const output = cleanPrediction(input);
  assert.equal(output, input);
  assert.equal(Array.from(output).length, 300);
});
test('length: Unicode content below the limit is preserved intact', () => {
  const sample = '哈囉 😀 e\u0301 مرحبا 繁體';
  assert.equal(cleanPrediction(sample), sample);
});
test('length: surrounding whitespace is trimmed before counting', () => {
  const output = cleanPrediction(`  ${'😀'.repeat(400)}\n\t `);
  assert.equal(output, `${'😀'.repeat(299)}…`);
});

// ---------------------------------------------------------------------------
// One-character predictions.
// ---------------------------------------------------------------------------
for (const character of ['好', '是', '？', 'a', '0', '😀', '…', '。', 'é', '中', '🀄']) {
  test(`one character: ${JSON.stringify(character)} survives cleanPrediction and encoding`, () => {
    assert.equal(cleanPrediction(character), character);
    expectPrediction(doc(`${REF}"DSH_NEXT_TURN: ${character}"`), character);
  });
}
test('one character: a one-grapheme flag emoji is preserved', () => {
  assert.equal(cleanPrediction('🇹🇼'), '🇹🇼');
  expectPrediction(doc(`${REF}"DSH_NEXT_TURN: 🇹🇼"`), '🇹🇼');
});
test('one character: a single-character prediction wrapped in straight quotes survives', () => {
  assert.equal(cleanPrediction('"好"'), '好');
  expectPrediction(doc(`${REF}'DSH_NEXT_TURN: "好"'`), '好');
});
test('one character: empty and whitespace-only outputs are rejected', () => {
  for (const empty of ['', ' ', '\n', '\t', '\r\n', ' \n\t ']) {
    assert.equal(cleanPrediction(empty), '');
  }
});
test('one character: a cap of one yields a single character intact or a lone ellipsis', () => {
  assert.equal(cleanPrediction('好', 1), '好');
  assert.equal(cleanPrediction('好的', 1), '…');
});

// ---------------------------------------------------------------------------
// Malformed markers, comments, and wrappers.
// ---------------------------------------------------------------------------
const malformedLines = [
  ['prefix without colon', `${REF}"DSH_NEXT_TURN hello"`],
  ['prefix with semicolon instead of colon', `${REF}"DSH_NEXT_TURN; hello"`],
  ['marker mentioned inside the prediction body', `${REF}"DSH_NEXT_TURN: say DSH_NEXT_TURN now"`],
  ['missing opening double quote', `${REF}DSH_NEXT_TURN: hello"`],
  ['missing closing double quote', `${REF}"DSH_NEXT_TURN: hello`],
  ['missing closing single quote', `${REF}'DSH_NEXT_TURN: hello`],
  ['missing closing parenthesis', `${REF}(DSH_NEXT_TURN: hello`],
  ['mismatched double/single delimiters', `${REF}"DSH_NEXT_TURN: hello'`],
  ['mismatched single/double delimiters', `${REF}'DSH_NEXT_TURN: hello"`],
  ['mismatched parenthesis/double delimiters', `${REF}(DSH_NEXT_TURN: hello"`],
  ['trailing junk after the title', `${REF}"DSH_NEXT_TURN: hello" junk`],
  ['missing hash before the title', '[dsh-next-turn]: "DSH_NEXT_TURN: hello"'],
  ['missing colon after the label', '[dsh-next-turn] # "DSH_NEXT_TURN: hello"'],
  ['misspelled label suffix', '[dsh-next-turn-x]: # "DSH_NEXT_TURN: hello"'],
  ['underscores instead of hyphens in label', '[dsh_next_turn]: # "DSH_NEXT_TURN: hello"'],
  ['leading text before the label', `Note: [dsh-next-turn]: # "DSH_NEXT_TURN: hello"`],
  ['unclosed legacy HTML comment', '<!-- DSH_NEXT_TURN: hello'],
  ['legacy comment with trailing prose', '<!-- DSH_NEXT_TURN: hello --> trailing'],
  ['legacy comment preceded by prose', 'Prose <!-- DSH_NEXT_TURN: hello -->'],
  ['legacy comment without prefix', '<!-- hello -->'],
  ['legacy comment with lowercase marker', '<!-- dsh_next_turn: hello -->'],
  ['legacy comment with missing colon', '<!-- DSH_NEXT_TURN hello -->'],
  ['legacy comment with an extra leading dash', '<!--- DSH_NEXT_TURN: hello --->'],
  ['legacy comment with extra leading dash after opener', '<!-- - DSH_NEXT_TURN: hello -->'],
  ['bare legacy marker text', '<!-- DSH_NEXT_TURN: hello ->'],
];
for (const [name, line] of malformedLines) {
  test(`malformed markers: ${name} is rejected`, () => {
    expectPrediction(doc(line), null);
  });
}
test('malformed markers: an empty legacy comment is rejected', () => {
  expectPrediction(doc('<!-- DSH_NEXT_TURN: -->'), null);
});
test('malformed markers: a legacy comment with whitespace only is rejected', () => {
  expectPrediction(doc('<!-- DSH_NEXT_TURN:    -->'), null);
});
test('malformed markers: a valid tightly-spaced legacy comment is accepted', () => {
  expectPrediction(doc('  <!--DSH_NEXT_TURN:legacy tight-->  '), 'legacy tight');
});
test('malformed markers: a fullwidth colon in a legacy comment is accepted', () => {
  expectPrediction(doc('<!-- DSH_NEXT_TURN： 舊註解 -->'), '舊註解');
});
test('malformed markers: a legacy comment on a line of its own without preceding prose is accepted', () => {
  expectPrediction(legacy('alone'), 'alone');
});
test('malformed markers: a prefix-only prediction cleans to empty', () => {
  expectPrediction(doc(`${REF}"DSH_NEXT_TURN:"`), null);
  expectPrediction(doc(`${REF}"DSH_NEXT_TURN: \t "`), null);
});
test('malformed markers: a stray prefix without a colon cannot be cleaned into a prediction', () => {
  assert.equal(cleanPrediction('DSH_NEXT_TURN hello'), '');
  assert.equal(cleanPrediction('DSH_NEXT_TURN:'), '');
  assert.equal(cleanPrediction('DSH_NEXT_TURN: hello'), '');
});
test('malformed markers: sentinel answers are rejected', () => {
  for (const sentinel of ['none', 'None', 'N/A', 'n/a', 'null', 'NULL', 'empty', '沒有', '没有', '無法預測', '无法预测']) {
    assert.equal(cleanPrediction(sentinel), '', sentinel);
  }
});
test('malformed markers: assistant-style refusals are rejected', () => {
  for (const refusal of ['As an AI', 'As an AI model I cannot', "I'm sorry", 'I am unable to do that', 'I cannot', "I can't"]) {
    assert.equal(cleanPrediction(refusal), '', refusal);
  }
});
test('malformed markers: ordinary nearby words are not mistaken for sentinels or refusals', () => {
  for (const value of ['none of the above', 'I can do that', 'I cannot believe it worked, great']) {
    if (value.startsWith('I cannot')) assert.equal(cleanPrediction(value), '', 'refusal guard is prefix-based');
    else assert.equal(cleanPrediction(value), value);
  }
});
test('malformed markers: internal newlines and tabs are folded into single spaces', () => {
  assert.equal(cleanPrediction('first\nsecond\tthird'), 'first second third');
  assert.equal(cleanPrediction('first  \n\t second'), 'first second');
});

// ---------------------------------------------------------------------------
// Multiple definitions: the last valid definition outside fences wins.
// ---------------------------------------------------------------------------
test('multiple definitions: the later link definition wins', () => {
  const source = lines('Answer.', '', `${REF}"DSH_NEXT_TURN: older"`, '', `${REF}"DSH_NEXT_TURN: newer"`);
  expectPrediction(source, 'newer');
});
test('multiple definitions: textual order, not any other property, decides between adjacent links', () => {
  const source = lines(`${REF}"DSH_NEXT_TURN: first"`, `${REF}'DSH_NEXT_TURN: second'`, `${REF}(DSH_NEXT_TURN: third)`);
  expectPrediction(source, 'third');
});
test('multiple definitions: a later unprefixed definition wins over an earlier prefixed one', () => {
  const source = lines(`${REF}"DSH_NEXT_TURN: prefixed"`, '', `${REF}"unprefixed wins"`);
  expectPrediction(source, 'unprefixed wins');
});
test('multiple definitions: a later legacy comment wins over an earlier link definition', () => {
  const source = lines(`${REF}"DSH_NEXT_TURN: link earlier"`, '', legacy('comment later'));
  expectPrediction(source, 'comment later');
});
test('multiple definitions: a later link definition wins over an earlier legacy comment', () => {
  const source = lines(legacy('comment earlier'), '', `${REF}"DSH_NEXT_TURN: link later"`);
  expectPrediction(source, 'link later');
});
test('multiple definitions: several legacy comments resolve to the last one', () => {
  const source = lines(legacy('one'), legacy('two'), legacy('three'));
  expectPrediction(source, 'three');
});
test('multiple definitions: a fenced last candidate is ignored in favor of an earlier real definition', () => {
  const source = lines(`${REF}"DSH_NEXT_TURN: real earlier"`, '', '```md', `${REF}"DSH_NEXT_TURN: fenced later"`, '```');
  expectPrediction(source, 'real earlier');
});
test('multiple definitions: a malformed trailing candidate is not a definition and leaves the earlier one', () => {
  const source = lines(`${REF}"DSH_NEXT_TURN: real earlier"`, '', `${REF}"DSH_NEXT_TURN: unclosed later`);
  expectPrediction(source, 'real earlier');
});
test('multiple definitions: an indented-code trailing candidate does not replace an earlier real definition', () => {
  const source = lines(`${REF}"DSH_NEXT_TURN: real earlier"`, '', `    ${REF}"DSH_NEXT_TURN: indented later"`);
  expectPrediction(source, 'real earlier');
});
test('multiple definitions: a valid later definition whose prediction is rejected still masks the earlier one', () => {
  const source = lines(`${REF}"DSH_NEXT_TURN: earlier"`, '', `${REF}"DSH_NEXT_TURN: none"`);
  expectPrediction(source, null);
});
test('multiple definitions: a valid later empty title masks the earlier prediction', () => {
  const source = lines(`${REF}"DSH_NEXT_TURN: earlier"`, '', `${REF}""`);
  expectPrediction(source, null);
});
test('multiple definitions: extractPrediction itself reports the last candidate', () => {
  const source = lines(`${REF}"DSH_NEXT_TURN: old"`, `${REF}"DSH_NEXT_TURN: new"`);
  assert.equal(extractPrediction(source), 'new');
});

// ---------------------------------------------------------------------------
// Snapshot selection: settled vs running, ordering, structure.
// ---------------------------------------------------------------------------
const pred = (name) => `${REF}"DSH_NEXT_TURN: ${name}"`;

test('snapshot: a settled marked assistant node encodes key and prediction separated by NUL', () => {
  const result = decoded(encodeText(doc(pred('hello')), { key: 'assistant:turn7:step2' }));
  assert.deepEqual(result, { key: 'assistant:turn7:step2', prediction: 'hello' });
});
test('snapshot: empty node list yields the empty string', () => {
  assert.equal(encodeLatestPrediction(snapshotOf()), '');
});
test('snapshot: a newer running assistant node masks an older settled prediction', () => {
  const old = assistant(doc(pred('old')), { key: 'old', anchorSeq: 10, status: 'settled' });
  const running = assistant(doc(pred('running')), { key: 'running', anchorSeq: 50, status: 'running' });
  assert.equal(encodeLatestPrediction(snapshotOf(old, running)), '');
});
test('snapshot: a newer running unmarked assistant node also masks an older settled prediction', () => {
  const old = assistant(doc(pred('old')), { key: 'old', anchorSeq: 10 });
  const running = assistant('Still thinking.', { key: 'running', anchorSeq: 50, status: 'running' });
  assert.equal(encodeLatestPrediction(snapshotOf(old, running)), '');
});
test('snapshot: a newer pending assistant node masks an older settled prediction', () => {
  const old = assistant(doc(pred('old')), { key: 'old', anchorSeq: 10 });
  const pending = assistant(doc(pred('pending')), { key: 'pending', anchorSeq: 50, status: 'pending' });
  assert.equal(encodeLatestPrediction(snapshotOf(old, pending)), '');
});
test('snapshot: a newer errored assistant node masks an older settled prediction', () => {
  const old = assistant(doc(pred('old')), { key: 'old', anchorSeq: 10 });
  const errored = assistant(doc(pred('errored')), { key: 'errored', anchorSeq: 50, status: 'error' });
  assert.equal(encodeLatestPrediction(snapshotOf(old, errored)), '');
});
test('snapshot: a newer settled prediction wins while an older node is still running', () => {
  const running = assistant(doc(pred('running old')), { key: 'running', anchorSeq: 10, status: 'running' });
  const settled = assistant(doc(pred('settled new')), { key: 'settled', anchorSeq: 50, status: 'settled' });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(running, settled))), { key: 'settled', prediction: 'settled new' });
});
test('snapshot: a late node appearing first in iteration still beats an older node appearing later', () => {
  const old = assistant(doc(pred('old')), { key: 'old', anchorSeq: 10 });
  const late = assistant(doc(pred('late')), { key: 'late', anchorSeq: 50 });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(late, old))), { key: 'late', prediction: 'late' });
});
test('snapshot: a late node appearing last in iteration also wins', () => {
  const old = assistant(doc(pred('old')), { key: 'old', anchorSeq: 10 });
  const late = assistant(doc(pred('late')), { key: 'late', anchorSeq: 50 });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(old, late))), { key: 'late', prediction: 'late' });
});
test('snapshot: a newer settled unmarked reply masks an older marked reply', () => {
  const old = assistant(doc(pred('old')), { key: 'old', anchorSeq: 42 });
  const newer = assistant('New answer without a hint.', { key: 'new', anchorSeq: 50 });
  assert.equal(encodeLatestPrediction(snapshotOf(old, newer)), '');
});
test('snapshot: non-assistant nodes with a higher anchor are ignored', () => {
  const old = assistant(doc(pred('assistant')), { key: 'assistant', anchorSeq: 10 });
  const user = assistant(doc(pred('user')), { key: 'user', anchorSeq: 99, kind: 'user-message' });
  const runningUser = assistant(doc(pred('running user')), { key: 'running-user', anchorSeq: 200, kind: 'user-message', status: 'running' });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(old, user, runningUser))), { key: 'assistant', prediction: 'assistant' });
});
test('snapshot: assistant-step nodes without data are ignored', () => {
  const old = assistant(doc(pred('valid')), { key: 'valid', anchorSeq: 10 });
  const broken = { key: 'broken', kind: 'assistant-step', anchorSeq: 99, data: null };
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(old, broken))), { key: 'valid', prediction: 'valid' });
});
test('snapshot: null, undefined, string, and number entries are ignored', () => {
  const valid = assistant(doc(pred('valid')), { key: 'valid', anchorSeq: 10 });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(null, undefined, 'junk', 42, valid))), { key: 'valid', prediction: 'valid' });
});
test('snapshot: only text blocks are joined; reasoning and tool-call blocks are ignored', () => {
  const withReasoning = assistant(null, {
    key: 'filtered',
    blocks: [
      { kind: 'reasoning', text: doc(pred('from reasoning')) },
      { kind: 'tool-call', text: doc(pred('from tool call')) },
      { kind: 'text', text: 'Visible answer.' },
      { kind: 'reasoning', text: doc(pred('later reasoning')) },
    ],
  });
  assert.equal(encodeLatestPrediction(snapshotOf(withReasoning)), '');
});
test('snapshot: multiple text blocks are scanned and the last definition in them wins', () => {
  const multi = assistant(null, {
    key: 'multi',
    blocks: [
      { kind: 'text', text: `First block.\n\n${pred('first')}` },
      { kind: 'reasoning', text: pred('ignored') },
      { kind: 'text', text: `Second block.\n\n${pred('second')}` },
    ],
  });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(multi))), { key: 'multi', prediction: 'second' });
});
test('snapshot: blocks fall back to finalNode.blocks when blocks is absent', () => {
  const finalOnly = assistant(null, {
    key: 'final',
    finalNode: { blocks: [{ kind: 'text', text: doc(pred('from finalNode')) }] },
  });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(finalOnly))), { key: 'final', prediction: 'from finalNode' });
});
test('snapshot: blocks fall back to finalNode.blocks when blocks is a non-array object', () => {
  const finalOnly = assistant(null, {
    key: 'final-object',
    blocks: { 0: { kind: 'text', text: doc(pred('ignored')) } },
    finalNode: { blocks: [{ kind: 'text', text: doc(pred('from finalNode')) }] },
  });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(finalOnly))), { key: 'final-object', prediction: 'from finalNode' });
});
test('snapshot: non-text finalNode blocks are ignored', () => {
  const finalOnly = assistant(null, {
    key: 'final-tool',
    finalNode: { blocks: [{ kind: 'tool-call', text: doc(pred('tool')) }] },
  });
  assert.equal(encodeLatestPrediction(snapshotOf(finalOnly)), '');
});
test('snapshot: missing anchorSeq falls back to turn and step ordering', () => {
  const earlier = assistant(doc(pred('turn1 step9')), { key: 't1s9', anchorSeq: undefined, turn: 1, step: 9 });
  const later = assistant(doc(pred('turn2 step0')), { key: 't2s0', anchorSeq: undefined, turn: 2, step: 0 });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(earlier, later))), { key: 't2s0', prediction: 'turn2 step0' });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(later, earlier))), { key: 't2s0', prediction: 'turn2 step0' });
});
test('snapshot: missing anchorSeq fallback respects a newer running node', () => {
  const earlier = assistant(doc(pred('turn1 step9')), { key: 't1s9', anchorSeq: undefined, turn: 1, step: 9 });
  const later = assistant(doc(pred('turn2 step0')), { key: 't2s0', anchorSeq: undefined, turn: 2, step: 0, status: 'running' });
  assert.equal(encodeLatestPrediction(snapshotOf(earlier, later)), '');
});
test('snapshot: non-numeric anchorSeq falls back to turn and step', () => {
  const node = assistant(doc(pred('fallback')), { key: 'fallback', anchorSeq: 'not-a-number', turn: 5, step: 1 });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(node))), { key: 'fallback', prediction: 'fallback' });
});
test('snapshot: numeric-string anchorSeq is compared numerically', () => {
  const lower = assistant(doc(pred('lower')), { key: 'lower', anchorSeq: '9' });
  const higher = assistant(doc(pred('higher')), { key: 'higher', anchorSeq: '50' });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(higher, lower))), { key: 'higher', prediction: 'higher' });
});
test('snapshot: key falls back to node.id and then turn:step', () => {
  const withId = assistant(doc(pred('by id')), { key: '', anchorSeq: 1, turn: 3, step: 4 });
  withId.id = 'node-id';
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(withId))), { key: 'node-id', prediction: 'by id' });
  const withNeither = assistant(doc(pred('by coordinates')), { key: '', anchorSeq: 1, turn: 3, step: 4 });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(withNeither))), { key: '3:4', prediction: 'by coordinates' });
});
test('snapshot: a real Map is accepted as snapshot.nodes', () => {
  const map = new Map([['a', assistant(doc(pred('from map')), { key: 'map-key', anchorSeq: 1 })]]);
  assert.deepEqual(decoded(encodeLatestPrediction({ nodes: map })), { key: 'map-key', prediction: 'from map' });
});
test('snapshot: a generator returned by nodes.values() is consumed correctly', () => {
  const nodes = {
    *values() {
      yield assistant(doc(pred('first')), { key: 'first', anchorSeq: 1 });
      yield assistant(doc(pred('second')), { key: 'second', anchorSeq: 2 });
    },
  };
  assert.deepEqual(decoded(encodeLatestPrediction({ nodes })), { key: 'second', prediction: 'second' });
});
test('snapshot: result is referentially primitive (string) for repeated calls', () => {
  const snap = snapshotOf(assistant(doc(pred('stable')), { key: 'stable', anchorSeq: 42 }));
  const first = encodeLatestPrediction(snap);
  const second = encodeLatestPrediction(snap);
  assert.equal(typeof first, 'string');
  assert.equal(first, second);
  assert.equal(first, 'stable' + NUL + 'stable');
});

// ---------------------------------------------------------------------------
// Unsupported and hostile snapshot shapes.
// ---------------------------------------------------------------------------
test('unsupported snapshot: undefined, null, and primitive snapshots yield empty string', () => {
  for (const shape of [undefined, null, '', 0, false, 1, 'text', Symbol('snapshot')]) {
    assert.equal(encodeLatestPrediction(shape), '');
  }
});
test('unsupported snapshot: missing or non-object nodes yield empty string', () => {
  for (const nodes of [undefined, null, 0, 42, 'nodes', true, {}]) {
    assert.equal(encodeLatestPrediction({ nodes }), '');
  }
});
test('unsupported snapshot: nodes.values that is not a function yields empty string', () => {
  for (const values of [undefined, null, 42, 'values', {}, []]) {
    const shape = values === undefined ? {} : { nodes: { values } };
    assert.equal(encodeLatestPrediction(shape), '');
  }
});
test('unsupported snapshot: a nodes.values() call that throws yields empty string', () => {
  assert.equal(encodeLatestPrediction({ nodes: { values() { throw new Error('snapshot unavailable'); } } }), '');
});
test('unsupported snapshot: falsy values() results yield empty string', () => {
  for (const result of [null, undefined, 0, false, '']) {
    assert.equal(encodeLatestPrediction({ nodes: { values: () => result } }), '');
  }
});
test('DEFECT selector: values() returning a non-iterable number yields empty string instead of throwing', () => {
  assert.equal(encodeLatestPrediction({ nodes: { values: () => 42 } }), '');
});
test('DEFECT selector: values() returning a non-iterable plain object yields empty string instead of throwing', () => {
  assert.equal(encodeLatestPrediction({ nodes: { values: () => ({}) } }), '');
});
test('DEFECT selector: values() returning a Promise yields empty string instead of throwing', () => {
  assert.equal(encodeLatestPrediction({ nodes: { values: () => Promise.resolve([]) } }), '');
});
test('DEFECT selector: a throwing nodes.values getter yields empty string instead of throwing', () => {
  const snapshot = { nodes: { get values() { throw new Error('getter exploded'); } } };
  assert.equal(encodeLatestPrediction(snapshot), '');
});
test('DEFECT selector: an iterator that throws mid-enumeration yields empty string', () => {
  const nodes = {
    values() {
      let index = 0;
      return {
        next() {
          if (index === 0) {
            index += 1;
            return { done: false, value: assistant(doc(pred('partial')), { key: 'partial', anchorSeq: 1 }) };
          }
          throw new Error('iterator failed');
        },
        [Symbol.iterator]() { return this; },
      };
    },
  };
  assert.equal(encodeLatestPrediction({ nodes }), '');
});
test('unsupported snapshot: values() returning a string does not invent nodes', () => {
  assert.equal(encodeLatestPrediction({ nodes: { values: () => pred('string chars') } }), '');
});
test('DEFECT selector: a symbol anchorSeq on one node does not throw out of the selector', () => {
  const node = assistant(doc(pred('symbol anchor')), { key: 'symbolic', anchorSeq: Symbol('seq') });
  assert.equal(encodeLatestPrediction(snapshotOf(node)), '');
});
test('DEFECT selector: a malformed older node with a NaN score must not mask a later valid node', () => {
  const malformed = assistant(doc(pred('malformed')), { key: 'malformed', anchorSeq: undefined, turn: 'unknown', step: 'unknown' });
  const valid = assistant(doc(pred('valid')), { key: 'valid', anchorSeq: 50, turn: 8, step: 1 });
  assert.deepEqual(decoded(encodeLatestPrediction(snapshotOf(malformed, valid))), { key: 'valid', prediction: 'valid' });
});

// ---------------------------------------------------------------------------
// Real defects found by the adversarial contract probes.
// These assertions state the required behavior; they intentionally fail
// against v0.6.1 until the client is fixed.
// ---------------------------------------------------------------------------
test('DEFECT fences: backticks in a backtick info string are invalid, so inline code prose must not open a fence', () => {
  const source = lines('```inline``` is ordinary prose with inline code, not a fence.', '', REAL);
  expectPrediction(source, 'real');
});
test('DEFECT fences: a tab-indented fence line is indented code, not an opening fence', () => {
  const source = lines('Answer.', '', '\t```', '', REAL);
  expectPrediction(source, 'real');
});
test('DEFECT fences: a tab-indented line inside a real fence must not close it and leak a fake prediction', () => {
  const source = lines('Answer.', '', '```md', FAKE, '\t```', FAKE, '```', '', REAL);
  expectPrediction(source, 'real');
});
test('DEFECT fences: a definition inside a multi-line inline code span is not a standalone definition', () => {
  const source = lines('Answer.', '', 'Use `inline code', FAKE, '` in this paragraph.');
  expectPrediction(source, null);
});
test('DEFECT markers: a case-insensitive CommonMark link label is recognized even without the optional prefix', () => {
  expectPrediction(doc('[DSH-NEXT-TURN]: # "hello"'), 'hello');
  expectPrediction(doc('[Dsh-Next-Turn]: # "hello"'), 'hello');
});
test('DEFECT sanitizing: a natural closing curly quote at the end of a prediction is content, not wrapping punctuation', () => {
  assert.equal(cleanPrediction('他說“好”'), '他說“好”');
  expectPrediction(doc(`${REF}"DSH_NEXT_TURN: 他說“好”"`), '他說“好”');
});
test('DEFECT sanitizing: a single-quoted title can carry a prediction ending in straight double quotes without losing the closer', () => {
  expectPrediction(doc(`${REF}'DSH_NEXT_TURN: say "yes"'`), 'say "yes"');
});
test('DEFECT one-character: 無 and 无 are legitimate one-character replies, not empty markers', () => {
  assert.equal(cleanPrediction('無'), '無');
  assert.equal(cleanPrediction('无'), '无');
  expectPrediction(doc(`${REF}"DSH_NEXT_TURN: 無"`), '無');
  expectPrediction(doc(`${REF}"DSH_NEXT_TURN: 无"`), '无');
});

// ---------------------------------------------------------------------------
// Pure exported host helpers (dynamic import of index.js).
// ---------------------------------------------------------------------------
test('host: default config is complete and frozen', () => {
  const result = host.normalizeConfig();
  assert.deepEqual({ ...result }, { enabled: true, maxPredictionChars: 140, showKeyHint: true, acceptKey: 'Tab', actionableOnly: false, personalization: true });
  assert.equal(Object.isFrozen(result), true);
  assert.deepEqual({ ...host.DEFAULT_CONFIG }, { enabled: true, maxPredictionChars: 140, showKeyHint: true, acceptKey: 'Tab', actionableOnly: false, personalization: true });
});
test('host: null, primitive, and empty configs inherit defaults', () => {
  for (const value of [null, undefined, 'text', 12, true, {}, []]) {
    assert.deepEqual({ ...host.normalizeConfig(value) }, { enabled: true, maxPredictionChars: 140, showKeyHint: true, acceptKey: 'Tab', actionableOnly: false, personalization: true });
  }
});
test('host: only strict false disables enabled and showKeyHint', () => {
  assert.equal(host.normalizeConfig({ enabled: false }).enabled, false);
  assert.equal(host.normalizeConfig({ showKeyHint: false }).showKeyHint, false);
  for (const value of [0, 'false', '', null, undefined, NaN]) {
    assert.equal(host.normalizeConfig({ enabled: value }).enabled, true, `enabled ${String(value)}`);
    assert.equal(host.normalizeConfig({ showKeyHint: value }).showKeyHint, true, `showKeyHint ${String(value)}`);
  }
});
test('host: acceptKey only accepts the exact value Right', () => {
  assert.equal(host.normalizeConfig({ acceptKey: 'Right' }).acceptKey, 'Right');
  for (const value of ['Tab', 'right', 'RIGHT', ' Right', 'Right ', 'ArrowRight', 'F13', '', null, undefined, 1]) {
    assert.equal(host.normalizeConfig({ acceptKey: value }).acceptKey, 'Tab', `acceptKey ${String(value)}`);
  }
});
test('host: maxPredictionChars clamps to [20, 300]', () => {
  const max = (value) => host.normalizeConfig({ maxPredictionChars: value }).maxPredictionChars;
  assert.equal(max(20), 20);
  assert.equal(max(300), 300);
  assert.equal(max(0), 20);
  assert.equal(max(-100), 20);
  assert.equal(max(19.9), 20);
  assert.equal(max(20.9), 20);
  assert.equal(max(299.9), 299);
  assert.equal(max(300.9), 300);
  assert.equal(max(999), 300);
  assert.equal(max('222'), 222);
  assert.equal(max(' 180 '), 180);
});
test('host: non-finite or non-numeric maxPredictionChars falls back to 140', () => {
  const max = (value) => host.normalizeConfig({ maxPredictionChars: value }).maxPredictionChars;
  for (const value of [undefined, null, NaN, Infinity, -Infinity, 'wat', {}]) {
    assert.equal(max(value), 140, String(value));
  }
});
test('host: volatile config references are read on every normalizeConfig call', () => {
  let enabled = true;
  let max = 180;
  let hint = true;
  let accept = 'Right';
  const config = {
    enabled: { get: () => enabled },
    maxPredictionChars: { get: () => max },
    showKeyHint: { get: () => hint },
    acceptKey: { get: () => accept },
  };
  assert.deepEqual({ ...host.normalizeConfig(config) }, { enabled: true, maxPredictionChars: 180, showKeyHint: true, acceptKey: 'Right', actionableOnly: false, personalization: true });
  enabled = false; max = 250; hint = false; accept = 'Tab';
  assert.deepEqual({ ...host.normalizeConfig(config) }, { enabled: false, maxPredictionChars: 250, showKeyHint: false, acceptKey: 'Tab', actionableOnly: false, personalization: true });
  max = 1;
  assert.equal(host.normalizeConfig(config).maxPredictionChars, 20);
});
test('host: throwing or nullish volatile getters fall back per field', () => {
  const config = {
    enabled: { get() { throw new Error('gone'); } },
    maxPredictionChars: { get() { throw new Error('gone'); } },
    showKeyHint: { get: () => null },
    acceptKey: { get: () => undefined },
  };
  assert.deepEqual({ ...host.normalizeConfig(config) }, { enabled: true, maxPredictionChars: 140, showKeyHint: true, acceptKey: 'Tab', actionableOnly: false, personalization: true });
});
test('host: normalized config is a fresh frozen object', () => {
  const config = { enabled: false };
  const first = host.normalizeConfig(config);
  const second = host.normalizeConfig(config);
  assert.notEqual(first, second);
  assert.throws(() => { first.enabled = true; }, TypeError);
});

test('host eligibility: missing session or header is eligible for registry-only assembly', () => {
  for (const context of [undefined, null, {}, { session: null }, { session: {} }, { session: { header: null } }]) {
    assert.equal(host.isEligibleSession(context), true);
  }
});
test('host eligibility: ordinary user conversations and user-facing rewind branches are eligible', () => {
  assert.equal(host.isEligibleSession({ session: { header: { origin: 'user' } } }), true);
  assert.equal(host.isEligibleSession({ session: { header: { origin: 'rewind' } } }), true);
  assert.equal(host.isEligibleSession({ session: { header: { origin: undefined, delegationDepth: undefined } } }), true);
  assert.equal(host.isEligibleSession({ session: { header: { origin: 'rewind', delegationDepth: 0 } } }), true);
});
test('host eligibility: subagent and side origins are excluded', () => {
  assert.equal(host.isEligibleSession({ session: { header: { origin: 'subagent' } } }), false);
  assert.equal(host.isEligibleSession({ session: { header: { origin: 'subagent', delegationDepth: 0 } } }), false);
  assert.equal(host.isEligibleSession({ session: { header: { origin: 'side' } } }), false);
});
test('host eligibility: positive delegation depth excludes descendants', () => {
  assert.equal(host.isEligibleSession({ session: { header: { delegationDepth: 1 } } }), false);
  assert.equal(host.isEligibleSession({ session: { header: { origin: 'rewind', delegationDepth: 1 } } }), false);
  assert.equal(host.isEligibleSession({ session: { header: { delegationDepth: 2 } } }), false);
  assert.equal(host.isEligibleSession({ session: { header: { delegationDepth: '1' } } }), false);
  assert.equal(host.isEligibleSession({ session: { header: { delegationDepth: Infinity } } }), false);
});
test('host eligibility: zero and non-positive or missing depth do not exclude', () => {
  assert.equal(host.isEligibleSession({ session: { header: { delegationDepth: 0 } } }), true);
  assert.equal(host.isEligibleSession({ session: { header: { delegationDepth: -1 } } }), true);
  assert.equal(host.isEligibleSession({ session: { header: { delegationDepth: undefined } } }), true);
  assert.equal(host.isEligibleSession({ session: { header: { delegationDepth: NaN } } }), true);
});

test('host instruction: default instruction documents the exact reference-definition convention', () => {
  const text = host.buildInstruction();
  assert.equal(text, host.NEXT_TURN_INSTRUCTION);
  assert.ok(text.includes('[dsh-next-turn]: # "DSH_NEXT_TURN: <candidate 1> ⟂ <candidate 2> ⟂ <candidate 3>"'));
  assert.match(text, /2–3 DISTINCT plausible messages/);
  assert.match(text, /Rank them most-likely first/);
  assert.match(text, /SAME definition line/i);
  assert.match(text, /never over 140 characters/);
  assert.match(text, /never inside a fenced code block/);
  assert.match(text, /do not put line breaks, backticks, straight double quotes/i);
});
test('host instruction: a custom character target appears in the guidance', () => {
  assert.match(host.buildInstruction(20), /never over 20 characters/);
  assert.match(host.buildInstruction(300), /never over 300 characters/);
  assert.match(host.buildInstruction('180'), /never over 180 characters/);
});
test('host instruction: default and custom guidance are deterministic', () => {
  assert.equal(host.buildInstruction(140), host.buildInstruction());
  assert.equal(host.buildInstruction(), host.buildInstruction(undefined));
  assert.notEqual(host.buildInstruction(20), host.buildInstruction(300));
});

// ---------------------------------------------------------------------------
// Report.
// ---------------------------------------------------------------------------
for (const { name, error } of failures) {
  console.log(`FAIL ${name}`);
  const message = error && error.message ? error.message : String(error);
  for (const line of message.split('\n')) console.log(`  ${line}`);
}
console.log(`runtime-contract: ${passed} passed, ${failed} failed, ${passed + failed} total`);
if (failed > 0) process.exitCode = 1;
