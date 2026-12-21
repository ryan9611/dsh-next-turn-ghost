# DSH Next-Turn Ghost

Let the conversation's **own model** predict what you are likely to type next and show it as gray ghost text in the empty DeepSeek Harness composer. It is produced in the same model response: no second inference, auxiliary model route, local weights, API key, telemetry, or external endpoint.

## Use

- After a completed, settled assistant reply, the empty composer can show one faint suggestion.
- Press `Tab`, `Shift+Tab` is untouched, or click `Tab ↹` to turn the suggestion into real editable draft text. It is never sent automatically.
- Typing covers the ghost while your draft is non-empty. Delete everything back to an empty draft and the suggestion returns; it is not permanently dismissed by typing.
- `Esc` dismisses the suggestion for that assistant turn. Accepting it or starting another turn also retires it; a new assistant response gets a new suggestion slot.
- IME composition is never intercepted. Only editable focus inside the active composer accepts keys.
- The overlay measures the composer's real line box, so font-size and viewport changes keep text and keycap aligned. Narrow/mobile composers hide the keycap rather than overlapping the suggestion; `Tab` still works.
- No page-wide MutationObserver or DOM text rewriting runs while streaming. Geometry updates use ResizeObserver/window resize only while a suggestion is actually visible.

## Requirements and scope

- DeepSeek Harness Web/Desktop `>=0.3.0-rc.4 <0.4.0`; Node 22+ for development tests.
- The convention is emitted only for ordinary user-facing conversations (including user-facing rewind branches). Subagents, delegated descendants, and side conversations are excluded by the Host.
- The model is instructed to omit the hidden hint for structured JSON/schema output, machine-only responses, pure tool calls, and non-conversational jobs. If a model omits or truncates it, that turn simply has no ghost text; normal output is unaffected.
- The plugin targets DSH's Markdown chat renderer. Raw session logs and non-Markdown API consumers can still see the trailing reference definition; do not treat the prediction as secret.
- Predictions add a few output tokens to a main reply. No extra billed request is made by the plugin.

## Install from Discover

Add the publisher's index source under **Plugins → Discover → Add index source**, then install **Next-Turn Ghost**. DSH reads the validated format-1 index, pins the listed version, and mounts the Host and Client halves.

For this repository, paste:

```text
https://github.com/ryan9611/dsh-next-turn-ghost
```

The root `index.json` is a format-1 market index pinned to an immutable package commit, so installation does not require an npm publication. Prebuilt tarballs are attached to the [GitHub Releases](https://github.com/ryan9611/dsh-next-turn-ghost/releases). The directory-friendly raster tile is [`assets/icon-180.png`](assets/icon-180.png) (180×180 RGBA PNG).

## Configure

Open **Settings → Next-Turn Ghost** (also linked from the plugin's row under **Plugins → Installed**) for a dedicated graphical settings page:

- Enable or disable next-turn predictions. Disabling withdraws the Host instruction for future assemblies and immediately hides existing ghost text in this client.
- Set the prediction length limit from 20 to 300 Unicode characters, with quick presets 80 / 140 / 220. The value is both a soft target in the model instruction and a hard client-side display cap, updated live and truncated without splitting emoji/surrogate pairs.
- Show or hide the acceptance keycap on wide composers; `Tab` and `Esc` continue to work when the keycap is hidden.
- Choose `Tab` (default) or the bare `→` Right Arrow as the acceptance key; the keycap and accessible label follow the selected key. Modified keys and IME composition are never captured.
- Restore defaults clears all profile overrides.

Settings use DSH's official ConfigForms-backed Config schema and are written live; loading, read-only, rejected, and failed-save states are shown in the page. The same fields can still be set in profile YAML:

```yaml
- id: dsh-next-turn-ghost
  config:
    enabled: true
    maxPredictionChars: 140
    showKeyHint: true
    acceptKey: Tab
```

`enabled: false` removes the instruction from subsequent assemblies and sends a retirement notice. `maxPredictionChars` accepts whole numbers 20–300 and `showKeyHint` is boolean. The plugin can also be disabled as a whole under **Plugins → Installed**.

## Remove and cleanup

Uninstall or disable the plugin in **Plugins → Installed**. This removes the system-prompt section and client overlay.

Historical HTML comments from pre-release `0.1.0` are hidden by the current client. To rewrite them permanently, fully quit DSH and run `node cleanup-history.mjs --apply --include-active`; the tool preserves multi-frame zstd session logs, creates backups, and refuses to rewrite while the live DSH app is running. Current releases emit an unrendered CommonMark reference definition, not visible HTML.

## Development

```bash
npm test
npm pack --dry-run
```

CI runs the tests on Node 22 and 24. The source snapshot also contains the build/publish tool and history-cleanup tests. License: MIT.
