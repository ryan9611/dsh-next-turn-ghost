# DSH Next-Turn Ghost

[English](README.md) | [繁體中文](README.zh-TW.md) | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | [Español](README.es.md)

**Version 0.11.0** · MIT · DeepSeek Harness Web/Desktop plugin

Same-model next-message predictions as gray ghost text in the empty composer. The trailing hidden Markdown definition is written by the conversation model itself: no second inference, auxiliary route, API key, telemetry, or external endpoint.
- **Local personalization (v0.10).** Optional on-device learning from (a) actively selecting a lower-ranked candidate and (b) every message you type and send, even if no ghost was displayed. Only aggregate numeric feature weights/counts are stored in localStorage, never raw text; fewer than 3 signals never rerank. Settings show what was learned and can clear it. The first-ranked candidate being accepted alone is not used as self-reinforcing training data.

## Features

- **Ranked candidates (v0.8+).** The model may append 2–3 distinct next messages inside one hidden definition, separated by ` ⟂ ` (U+27C2). Up/Down cycles the selected suggestion; the keycap shows `1/3`, `2/3`, etc. Single-candidate legacy definitions still work.
- **Accept selected text only.** `Tab` by default, or bare `→` if `acceptKey: Right`. It inserts the currently selected candidate as editable draft text and never sends automatically. `Esc` dismisses the current suggestion.
- **Utility-oriented candidates.** The prompt asks for different speech acts/next actions, forbids echo questions and generic acknowledgements as top choices, and permits fewer than three rather than similar filler. Client-side diversity filters remove exact/near lexical duplicates.
- **Experimental actionable-only mode.** Optional `actionableOnly` hides pure acknowledgements, echo-style confirmation questions, and non-actionable observations with a conservative lexical verb heuristic. If nothing survives, no ghost is shown. This is not a semantic classifier and may hide useful discussion questions; default is off.
- **Settings page.** Uses DSH ConfigForms: enabled, max length 20–300, keycap visibility, acceptance key Tab/Right, actionable-only, and Restore defaults.
- **Safety bounds.** Display truncation is Unicode code-point safe, capped at 300. The Host excludes subagent/side/delegated sessions; structured-output omission is prompt-level guidance, not an adapter guarantee.
- **Privacy.** The prediction is stored in raw assistant text, logs, exports, and backups even though Markdown hides it. Do not treat it as a secret channel.

## Install from GitHub

1. In DeepSeek Harness open **Plugins → Discover → Add index source**.
2. Paste `https://github.com/ryan9611/dsh-next-turn-ghost`.
3. Open **Settings → Next-Turn Ghost** to configure the plugin.

This is currently a self-published GitHub index source, not a confirmed default dshmarket listing. Releases also provide prebuilt `.tgz` assets. No npm publication is required for this install path.

## Settings

| Setting | Key | Default | Notes |
| --- | --- | --- | --- |
| Enabled | `enabled` | `true` | Host withdraws instruction when off; Client hides ghost. |
| Max prediction length | `maxPredictionChars` | `140` | Soft model target and hard per-render display cap, 20–300 Unicode code points. |
| Show acceptance keycap | `showKeyHint` | `true` | Hides only the badge; keyboard acceptance still works. |
| Acceptance key | `acceptKey` | `Tab` | `Tab` or `Right` →. |
| Only show actionable candidates | `actionableOnly` | `false` | Experimental lexical filter; may hide non-actionable but useful questions. |

Changes are read live through volatile Config values. Restore defaults unsets all five overrides. Keyboard handling is focus-scoped to the editable composer, ignores IME composition and modified key combinations, and never steals keys outside the composer. The overlay measures the actual placeholder/composer geometry and reacts to resize/font changes only while visible.

## Known limitations

- Actionability and true semantic diversity are heuristic prompt guidance plus lexical checks, not embedding/LLM classification.
- Structured output is not hard-gated at the adapter layer.
- If a turn fails to emit a valid hidden definition, nothing is displayed and the normal answer is unaffected.
- Main process must be reopened to load a changed Host instruction; refreshing the renderer reloads only Client behavior.

## Development

```bash
npm test
npm pack --dry-run
```

Tests include Host config normalization, adversarial Markdown fences/inline code, stable-store snapshot behavior, 10k-publication stress coverage, cleanup history, and real React 19 + jsdom integration. `@deepseek-ai/schemastery` is a peer dependency; React/jsdom are test-only dev dependencies. See [CHANGELOG.md](CHANGELOG.md), [SECURITY.md](SECURITY.md), and [LICENSE](LICENSE).
