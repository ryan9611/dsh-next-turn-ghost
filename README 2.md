# DSH Next-Turn Ghost

**Version 0.6.1** · MIT · DeepSeek Harness Web/Desktop plugin

Let the conversation's **own model** predict what you are likely to type next and show it as gray ghost text in the empty DeepSeek Harness composer. The prediction is appended by the same model at the end of its normal reply as a hidden Markdown link-reference definition: no second inference, auxiliary model route, local weights, API key, telemetry, or external endpoint.

> **繁體中文摘要**：由正在回答的同一個對話模型在回覆末尾順帶預測你的下一句，並在空白輸入框以灰字顯示。按 `Tab`（或改用裸 `→`）可採納成真正草稿，`Esc` 收起；啟用開關、長度上限 20–300、鍵帽與採納鍵都在專屬設定頁即時生效。外掛不發出網路請求，但預測是原始 assistant 文字的一部分，原始 session 匯出可能包含它。

## At a glance — v0.6.1

- **Same-model prediction.** One trailing Markdown reference definition in the ordinary reply; no extra model call or billed request from the plugin.
- **Dedicated settings page.** Enable/disable, prediction length with presets, keycap visibility, and the acceptance key are edited live through DSH's official ConfigForms.
- **Your choice of acceptance key.** `Tab` (default) or the bare `→` Right Arrow turns ghost text into real, editable draft text. It is never sent automatically.
- **Hard, Unicode-safe length cap.** `maxPredictionChars` is a soft target in the prompt and a hard display limit from 20 to 300 applied on every render, counted in Unicode code points.
- **Scoped by the Host.** Subagent, side, and delegated-descendant sessions do not receive the instruction. Ordinary user-facing conversations, including user-facing rewind branches, still do.
- **Prompt-level structured-output guidance.** The model is told to omit the definition for JSON/schema output, machine-readable responses, code-only answers, and tool calls. This is an instruction, not an adapter-level guarantee.
- **GitHub distribution.** A format-1 index source pinned to an immutable Git commit, plus prebuilt tarballs on GitHub Releases. No npm registry publication is involved in this install path.

## Use

- After a completed, settled assistant reply, the empty composer can show one faint suggestion. It appears only when the plugin is enabled, the latest assistant step has settled, the session is not running, the draft is truly empty, there are no attachments, and a non-empty prediction was parsed.
- Press the configured acceptance key — `Tab` by default, or the bare `→` Right Arrow if selected — or click the keycap to turn the suggestion into real editable draft text. Neither sends the message.
- Typing covers the ghost while your draft is non-empty. Delete everything back to an empty draft and the suggestion returns; typing does not permanently dismiss it.
- `Esc` dismisses the suggestion for that assistant turn. Accepting it or starting another turn also retires it; a new assistant response gets a new suggestion slot.
- Acceptance is captured only while the ghost is visible and focus is in an editable element inside the active composer. Modified combinations (`Shift`, `Ctrl`, `Alt`, `Meta`) are never captured, so `Shift+Tab` and text-selection shortcuts pass through. IME composition is never intercepted. A keycap click keeps focus in the composer.
- The overlay measures the composer's actual placeholder line box, so font size, line height, zoom, reflow, and viewport changes keep the text and keycap aligned. Geometry listeners (`ResizeObserver`, `window`/`visualViewport` resize, `fonts.ready`) run only while a suggestion is visible.
- Narrow composers (measured placeholder width below 170 CSS px) hide the keycap and give the ghost the full line. The acceptance key still works. With `showKeyHint: false`, only the keycap is hidden on wide composers; acceptance and `Esc` are unchanged.
- No page-wide `MutationObserver` or DOM text rewriting runs while streaming or typing. The placeholder's previous visibility is restored when the ghost unmounts.

## Requirements and scope

- DeepSeek Harness Web/Desktop `>=0.3.0-rc.4 <0.4.0`. Node.js `>=22` is required for development tests and the offline cleanup CLI.
- The plugin targets DSH's Web/Desktop Markdown chat renderer. The Host adds one system-prompt section, `local:next-turn-ghost` (order `9950`), which is evaluated on every prompt assembly.
- **Eligibility.** The Host skips the section when `session.header.origin` is `subagent` or `side`, or when `session.header.delegationDepth` is greater than zero. Ordinary user-facing conversations and user-facing `rewind` branches retain it. The instruction also tells the model to omit the definition for subagent, side, background-worker, title/summary, and delegated work.
- **Structured and machine-readable output.** The instruction directs the model to append the definition only to a conventional user-facing Markdown reply whose final answer is normal prose for a human. It tells the model to omit it for a final answer that must be JSON or match a structured-output schema or function-calling protocol, and never to wrap structured output, JSON, XML, code-only answers, or machine-consumed text in extra prose to carry a prediction. It also tells the model not to put the definition in intermediate tool-call messages or tool arguments, or inside fenced code. This is output guidance only: the plugin does not inspect or enforce your schema, and hard structured-output guarantees remain with the model and adapter. If the model omits or truncates the definition, that turn simply has no ghost text; the normal answer is unaffected.
- Predictions add a few output tokens to the main reply. The plugin makes no separate inference request.
- The prediction is not a secret. Raw session logs and non-Markdown API consumers can still see the trailing reference definition; see [Privacy and session data](#privacy-and-session-data).

## Install from GitHub

DSH Next-Turn Ghost is distributed from [github.com/ryan9611/dsh-next-turn-ghost](https://github.com/ryan9611/dsh-next-turn-ghost). This is a self-published index source: the repository does not claim a default listing in dshmarket or any curated directory, and the install flow below does not depend on an npm publication. You add the index source yourself.

1. In DeepSeek Harness, open **Plugins → Discover → Add index source**.
2. Paste the repository URL:

   ```text
   https://github.com/ryan9611/dsh-next-turn-ghost
   ```

3. DSH reads the validated format-1 `index.json` at the repository root, pins the listed version to its recorded Git source, and mounts the Host and Client halves.
4. Open **Settings → Next-Turn Ghost** (also linked from the plugin's row under **Plugins → Installed**) to configure it.

The root `index.json` currently lists `dsh-next-turn-ghost` `0.6.1` with `source.type: "git"` pointing at an immutable full commit SHA in this repository — not a branch or tag. Its icon is embedded as an inline data URL, so the Git index source is self-contained. A static-host copy is kept under `site/` for HTTPS hosting; only the Git route is described here as an install path.

Every public tag has a GitHub Release with notes and a prebuilt package tarball produced from the published file whitelist — for example [`dsh-next-turn-ghost-0.6.1.tgz`](https://github.com/ryan9611/dsh-next-turn-ghost/releases/download/v0.6.1/dsh-next-turn-ghost-0.6.1.tgz) on the [v0.6.1 release](https://github.com/ryan9611/dsh-next-turn-ghost/releases/tag/v0.6.1). Release pages also provide GitHub's generated source archives. The tarballs are GitHub-hosted release assets for manual or offline distribution; installing through Discover uses the Git commit pinned by the index. The repository also carries a directory-friendly 180×180 RGBA raster tile at [`assets/icon-180.png`](assets/icon-180.png).

## Configure

Open **Settings → Next-Turn Ghost**, or follow the settings entry on the plugin's row under **Plugins → Installed**. The plugin registers its own `settings.section` backed by DSH's official ConfigForms and a schemastery `Config`, so all four options are editable without editing files or reloading the plugin.

| Option | Config key | Default | Behavior |
| --- | --- | --- | --- |
| Enable next-turn predictions | `enabled` | `true` | When off, the Host withdraws the instruction and leaves a retirement notice so later replies are not asked for a prediction; the Client hides existing ghost text immediately. |
| Prediction length limit | `maxPredictionChars` | `140` | Whole number from `20` to `300`, with quick presets `80`, `140`, and `220`. Acts as the soft target in the model instruction and as the hard display cap on each render. |
| Show the acceptance keycap | `showKeyHint` | `true` | Shows the `Tab ↹` or `→` keycap on wide composers. Hiding it does not disable the acceptance key or `Esc`. |
| Acceptance key | `acceptKey` | `Tab` | `Tab` or `Right` (the bare `→` Right Arrow key). Any other stored value is normalized back to `Tab`. Hint text, keycap, and accessible label follow the selection. |

The Host reads these fields at every prompt assembly through schemastery `.volatile()` references, so edits apply live to subsequent assemblies and to the current Client render without restarting or reloading DSH. The profile can still set the same values directly, for example:

```yaml
- id: dsh-next-turn-ghost
  config:
    enabled: true
    maxPredictionChars: 140
    showKeyHint: true
    acceptKey: Tab
```

- **Length is enforced twice.** The model is asked to keep the prediction short, ideally under 80 characters and never over the configured value, up to `300`. Independently, the Client re-applies the current `maxPredictionChars` to the parsed raw prediction on every render. Lowering the setting immediately shortens an existing suggestion. Raising it again can reveal more of the original prediction, up to a hard safety ceiling of 300. Truncation counts Unicode code points, so emoji and surrogate pairs are never split, and the added `…` stays within the limit. Stored values outside 20–300 are clamped by the Host; the settings page accepts only integers in range and reports invalid input.
- **Settings feedback.** The page shows loading, unavailable, read-only, saving, Host-rejected, and transport-failure states. **Restore defaults** clears all four overrides (`enabled`, `maxPredictionChars`, `showKeyHint`, `acceptKey`) so the plugin inherits its defaults again. As of v0.6.1, if a length preset or numeric length edit is rejected by the Host or fails in transport, the visible length draft rolls back to the last accepted Config value while the error message stays on screen.
- The plugin can also be disabled as a whole under **Plugins → Installed**.
- Built-in interface strings are English or Traditional Chinese, following the DSH document language.

## Privacy and session data

The ghost is a view of text that is already part of the assistant's raw reply. Current releases emit a CommonMark link-reference definition, which DSH's Markdown renderer does not display as prose, but the bytes remain in the raw assistant `text` block. Raw session logs, history files, exports, backups, transcripts, other clients, and non-Markdown API consumers can therefore contain the prediction. It is not encrypted, not redacted, and not a separate private channel; treat it as part of the reply. Accepted text becomes an ordinary composer draft and is sent only when you send it. The plugin itself makes no network requests. See [SECURITY.md](SECURITY.md) for the full threat model and reporting guidance.

## Upgrading, removing, and legacy cleanup

Install the newer release from the same index source. Disabling or uninstalling the plugin under **Plugins → Installed** removes the system-prompt section and the Client overlay; it does not rewrite existing session logs. Version history from the first prototype through v0.6.1 is in [CHANGELOG.md](CHANGELOG.md).

Pre-public prototype `0.1.0` used an HTML comment that DSH rendered as raw text. Since `0.1.1`, the plugin emits an unrendered Markdown reference definition instead. The current Client still recognizes the legacy HTML comment as a prediction for compatibility, but the page-wide DOM scrubber of early releases was removed in v0.3.0. To rewrite old visible comments permanently, fully quit DSH and run the bundled offline [cleanup-history.mjs](cleanup-history.mjs) with Node 22+ and a local `zstd` executable:

```bash
node cleanup-history.mjs
node cleanup-history.mjs --apply
node cleanup-history.mjs --apply --include-active
node cleanup-history.mjs --apply --restore <backup-dir>
```

- Without `--apply`, the tool is a read-only preview. The session named by `DSH_SESSION_ID` is skipped in preview and apply unless `--include-active` is given.
- With `--apply`, quit DeepSeek Harness completely first. Every original is backed up with a manifest; on macOS the tool checks for a running app and exits with an error before writing. `--apply --restore <backup-dir>` verifies and restores a previous backup.
- The cleaner only rewrites finalized `assistant/message` `text` blocks that end in a standalone `0.1.0` HTML comment. It leaves system instructions, reasoning, tool calls and results, user messages, ordinary prose examples, and current Markdown reference definitions untouched. It is not a general redaction tool.
- DSH session logs are concatenated independent Zstandard frames: one header frame followed by event batches. The tool preserves every original frame boundary, recompresses only frames whose text changed, and copies untouched frames bit-for-bit. Before the atomic replace it decompresses the candidate, checks framing, checksums, event counts, the header frame, unchanged frames, and residual markers. Logs already collapsed to a single frame by older tooling are declined.

## Development

```bash
npm test
npm pack --dry-run
```

- `npm test` runs the pure-function unit suite and the multi-frame cleanup regression suite; the cleanup tests use `zstd`.
- The public package declares `@deepseek-ai/schemastery` `^3.18.3` as a `peerDependencies` entry. The Host supplies that official package in a DSH installation; it is not bundled into this plugin.
- GitHub Actions CI (`.github/workflows/ci.yml`) runs on Node 22 and 24, installs `zstd`, runs `npm ci --ignore-scripts`, executes the tests, verifies `assets/icon-180.png`, and checks `npm pack --dry-run`. Superseded runs on the same ref are canceled, and each job has a 10-minute timeout.
- Tests cover Host section registration and live Config evaluation, enable/retirement behavior, subagent/side/delegated exclusion, length clamping and Unicode-safe truncation, the settings registration/write paths, parser acceptance with or without the literal marker prefix, fenced and indented code exclusions, one-character predictions, overlay visibility, `Tab`/`Right` key normalization and labels, measured layout across desktop, large-text, mobile, and threshold cases, and session-log cleanup with restore.

License: [MIT](LICENSE). This repository is the source of truth for releases; security reports are handled as described in [SECURITY.md](SECURITY.md).
