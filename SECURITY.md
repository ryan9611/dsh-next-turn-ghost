# Security Policy

This policy covers the DSH Next-Turn Ghost plugin published from [ryan9611/dsh-next-turn-ghost](https://github.com/ryan9611/dsh-next-turn-ghost): the Host module `index.js`, the Client module `client.js`, the market metadata `index.json`, the release tarballs and tags, and the offline `cleanup-history.mjs` tool.

## Supported versions

| Version | Security support |
| --- | --- |
| `0.6.1` (latest public release) | Supported |
| `0.6.0` and earlier public releases | Not backported; upgrade to the latest release |
| `0.1.x` | Pre-public local prototypes; not supported |

Security fixes land in the latest published release line. The plugin targets DeepSeek Harness `>=0.3.0-rc.4 <0.4.0` on Web/Desktop and needs Node.js 22 or newer for tests and the cleanup CLI.

## Reporting a vulnerability

**Preferred channel: GitHub private vulnerability reporting.** Open the repository's **Security** tab and choose **Report a vulnerability**. That opens a private advisory thread visible to you and the maintainer.

If that option is not shown for this repository, contact the maintainer [@ryan9611](https://github.com/ryan9611) through GitHub to arrange a private channel before sending technical details. A minimal public issue asking for a private disclosure route is fine, but it should contain no vulnerability details, proof-of-concept payloads, logs, or credentials.

Never post any of the following in public issues, pull requests, discussions, release comments, or prediction screenshots:

- API keys, tokens, cookies, passwords, private keys, or `.env` contents;
- raw `session.v4.jsonl.zstd` files, session exports, or unreviewed prediction text, which can contain conversation content;
- step-by-step exploit details before a fix is available.

If a credential has already appeared publicly, revoke or rotate it immediately; public GitHub content can be cached or copied even after deletion.

Helpful report contents: affected version, tag, commit, or release tarball; the component involved; DSH version and operating system; relevant config values; a minimal reproduction or clear description; the security impact; and whether the issue shows up in raw session exports. Use synthetic conversation data and redact secrets. Reports are acknowledged on a best-effort basis through the private thread; timelines depend on severity and maintainer availability. Credit can be included in the release notes if you want it.

## Threat model

### Components and trust boundary

- **Host — `index.js`.** Runs inside the DSH Host process. It registers one `systemPrompt.section` and one schemastery `Config`, and reads live settings through the official Settings/ConfigForms service.
- **Client — `client.js`.** Runs in the DSH Web/Desktop renderer through the official module loader. It registers an overlay in `conversation.input.overlay`, a page in `settings.section` while ConfigForms is served, and uses official composer input actions and ConfigForms writes.
- **Offline tool — `cleanup-history.mjs`.** A Node.js CLI that reads and, only with `--apply`, rewrites DSH session logs on the local filesystem. It has no network code.
- **Distribution.** The plugin is a third-party DSH plugin distributed from GitHub: a format-1 `index.json` pins a Git commit, and GitHub Releases carry tarballs. DSH's format validation checks the index shape and install target; it does not vouch for the author. GitHub, TLS, and normal Git commit integrity are the distribution trust anchors.

The plugin runs with the same privileges as the DSH Host and renderer that load it. It has no sandbox separating it from DSH, and any installed DSH plugin should be treated as trusted local code.

### Data flow

1. When `enabled` is true and the session is eligible, the Host adds the section `local:next-turn-ghost` (order `9950`) to the system prompt at each assembly. The section asks the same conversation model to append one final Markdown link-reference definition, `[dsh-next-turn]: # "DSH_NEXT_TURN: <prediction>"`, after its normal visible answer.
2. The conversation model produces that text as part of its ordinary assistant reply. It travels through the same model-provider traffic and DSH session storage as the rest of the reply. The plugin opens no inference connection of its own.
3. After the latest assistant step settles, the Client reads the raw `text` blocks from DSH's ChatSnapshot, ignores reasoning and tool blocks, and parses the trailing definition outside fenced code. It also recognizes the legacy `0.1.0` HTML comment format. It cleans and truncates the candidate, then shows it only while the plugin is enabled, the session is not running, the composer is in its normal editing state, the draft is empty, and there are no attachments.
4. The overlay renders the prediction as inert text in React-managed DOM. Accepting it through the selected key or the keycap calls the official composer `captureInsertion` / `insertText` actions to place text in the real draft. Nothing is sent until the operator sends the message. `Esc` only retires the suggestion in local component state. The Client never edits session logs.
5. Setting changes go through official ConfigForms / schemastery into the DSH profile. No separate plugin account, storage service, or sync endpoint exists.

### Network use and data collection

`index.js`, `client.js`, and `cleanup-history.mjs` contain no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, or `sendBeacon` calls. The plugin makes no network requests, runs no analytics or crash reporting, performs no update checks, and loads no remote code. Network traffic happens only when you or DSH retrieve the GitHub index, a GitHub Release, or DSH dependencies, or when DSH itself talks to your configured model provider or syncs its own data. The added section is sent to the provider as part of the normal prompt and adds a few output tokens.

### Session retention and privacy

The prediction lives inside the raw assistant `text` of a normal reply and is only visually hidden by the Markdown renderer. DSH session logs, raw `assistant/message` events, transcript exports, backups, and any sync or backup of the DSH profile can retain it. Non-Markdown API consumers and other clients can read it. Predictions may quote or summarize earlier conversation content, so treat them as ordinary conversation data: they are not encrypted, redacted, access-controlled beyond the session itself, or a private side channel.

- Turning the plugin off stops future instructions from being added (a retirement notice tells the model not to continue the convention), but it does not erase definitions already generated.
- Uninstalling or disabling the plugin does not rewrite history. Raw exports need review and redaction according to your own data-handling rules.
- `cleanup-history.mjs` removes only finalized `0.1.0` HTML comments from visible assistant text. It is not a general redaction or log-erasure tool, and it does not strip current Markdown reference definitions.
- The model can be influenced by untrusted content in the conversation or tools. A prediction is model output and may be inaccurate, inappropriate, or attacker-influenced. It is shown as text and never executed or sent automatically; review the draft before sending it.

### Prompt-level guidance is not enforcement

The instruction tells the model to omit the definition for machine-readable output: JSON or structured-output schemas, function-calling protocols, XML, code-only answers, and pure tool calls. That is a soft prompt convention, not a parser, adapter, or schema guarantee. A model may omit the definition (no ghost; normal answer intact), truncate or misformat it (no ghost), or disobey the guidance and append it where a strict consumer did not expect extra text. If you need strict structured output, disable or uninstall the plugin for that workflow and rely on your adapter's schema enforcement.

The plugin does not sanitize the model's visible answer and does not act as a content filter. It only extracts and displays a hidden definition. A visible `0.1.0`-style HTML comment in old history is a legacy data issue handled by the offline cleaner, not something current clients rewrite in the page.

### Dependencies and supply chain

- The published package has no bundled runtime dependencies. `@deepseek-ai/schemastery` `^3.18.3` is declared under `peerDependencies` and supplied by the DSH installation; DSH's official conversation, chat, settings, and Cordis packages are likewise host-provided. A duplicate or tampered copy of those packages in a profile is outside this plugin's control.
- `cleanup-history.mjs` invokes a local `zstd` executable. It checks common absolute paths first and then falls back to `zstd` from `PATH`, so the integrity of that binary and your `PATH` matters for the CLI's operation.
- CI runs on GitHub Actions with `actions/checkout@v5` and `actions/setup-node@v5` on Node 22 and 24, uses a committed lockfile, and publishes no secrets to the plugin.

### Design properties that are not vulnerabilities

- The hidden definition appearing in raw session logs, exports, or non-Markdown clients is documented behavior.
- A missing or inaccurate prediction, or a newline/format variation that yields no ghost text, is a model-behavior or parsing bug rather than a security boundary bypass, unless it demonstrates a concrete impact such as marker injection into visible prose or another session's data being read.
- Vulnerabilities in DeepSeek Harness itself, model providers, GitHub, `@deepseek-ai/schemastery`, or `zstd` belong with those projects. Reports about this plugin's use of them are welcome and will be routed or answered with context.
- Threats that assume an attacker already controls your OS account, DSH process, renderer, profile files, or installed plugins are outside this plugin's isolation boundary.

## 繁體中文摘要

請透過 GitHub 的私密漏洞回報（Security → Report a vulnerability）回報資安問題；若此選項尚未啟用，請先透過 GitHub 聯絡維護者安排私密管道。請勿在公開 issue、PR 或截圖中張貼金鑰、token、原始 session 日誌或未審查的預測內容。預測是以隱藏的 Markdown reference definition 寫在 assistant 原始文字內，因此原始日誌、匯出與備份可能保留它；外掛本身不連網、不收集遙測，執行期唯一的套件宣告是 DSH 提供的 peer dependency `@deepseek-ai/schemastery`。
