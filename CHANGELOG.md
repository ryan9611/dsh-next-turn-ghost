# Changelog

Notable changes to DSH Next-Turn Ghost, from the first local prototype through the current public release. Versions follow Semantic Versioning.

Public releases begin at **v0.2.0**. The `0.1.x` entries were local prototype iterations; they have no tag or GitHub Release in the public repository. Each public version below is a Git tag and GitHub Release at [ryan9611/dsh-next-turn-ghost](https://github.com/ryan9611/dsh-next-turn-ghost/releases), with notes and a prebuilt package tarball such as `dsh-next-turn-ghost-0.6.1.tgz`. The repository's format-1 index pins each version to an immutable Git commit. No npm registry publication is claimed.

## v0.1.0 — local prototype

- Initial same-model prototype: the Host injected an instruction and the conversation model appended its prediction for the operator's next message as an HTML comment, `<!-- DSH_NEXT_TURN: … -->`.
- DSH rendered the raw HTML comment as visible text.
- The Client side of the prototype showed the prediction as ghost text in the composer, using fixed overlay offsets and a page-wide `MutationObserver`, `TreeWalker`, and direct React text-node scrubbing to deal with markers.

## v0.1.1 — prototype cleanup

- Replaced the visible HTML comment with a Markdown link-reference definition, `[dsh-next-turn]: # "DSH_NEXT_TURN: …"`. DSH's mdast renderer returns nothing for a definition, so the prediction stays in raw assistant text without appearing as prose or raw HTML.
- The Client kept reading the legacy HTML comment format and kept a defensive DOM scrubber for histories written by `0.1.0`.
- Added the offline `cleanup-history.mjs` maintenance tool for removing `0.1.0` comments from finalized assistant text.

## v0.2.0 — first public beta

- Public package `dsh-next-turn-ghost` with a format-1 market index pinned to an installable Git commit.
- Host section becomes a provider evaluated on each `AssembleContext`: ordinary conversations and user-facing `rewind` branches receive the instruction; sessions with `origin` `subagent` or `side`, and sessions with `delegationDepth > 0`, do not receive it at all.
- Added prompt-level guidance to omit the prediction for structured JSON/schema and machine-readable output, pure tool calls, subagent or background work, and non-conversational jobs. The instruction never overrides the task, schema, or tool protocol; hard structured-output enforcement remains with the model and adapter.
- Configurable `enabled` (default `true`) and `maxPredictionChars` (default `140`, clamped to `20–300`). Disabling clears the section text and leaves a retirement notice telling the model not to append old-format predictions.
- Client: `Esc` dismisses the suggestion for the turn; Traditional Chinese and English accessible labels; a hard safety ceiling of `300`; typing still covers rather than retires a suggestion, and deleting the draft restores it.
- Declared `engines.dsh` `>=0.3.0-rc.4 <0.4.0` and Node `>=22`; added GitHub Actions CI on Node 22 and 24 for the unit and multi-frame cleanup tests. No network requests or telemetry were added.

## v0.2.1 — parser fix

- Long-running V4.1 Max conversations could treat `DSH_NEXT_TURN:` as a template placeholder and emit only `[dsh-next-turn]: # "下一句"`. The Client now accepts valid reference definitions with or without the optional literal prefix.
- The parser scans only lines outside fenced code blocks, so documentation examples are not mistaken for predictions.
- Already-generated predictions in affected conversations become usable after reload without starting a new conversation.

## v0.2.2 — audit fixes

- Accept one-character predictions such as 「好」, 「是」, and 「？」; the earlier `length < 2` check discarded valid short replies.
- Defensive DOM cleanup narrowed to remove only complete, closed legacy HTML comments outside `<code>` and `<pre>`; ordinary prose or code examples mentioning `DSH_NEXT_TURN:` or `[dsh-next-turn]` are no longer deleted.
- Reference definitions accept only CommonMark's 0–3 leading spaces. Four-space indented code is not treated as a suggestion.
- Added regression tests for these cases.

## v0.3.0 — measured layout and no page-wide DOM work

- Removed the `document.body`-wide `MutationObserver`, `TreeWalker` scanning, and direct React text-node rewriting. Normal streaming and typing no longer trigger plugin DOM work across the page.
- The overlay now measures the actual `[data-composer-placeholder]` line box and derives its `top`, `left`, `width`, and `height` plus keycap position from it. Large font sizes, different line heights, RTL/reflow, and viewport zoom update together.
- Added geometry tests for desktop layout, 32px large text, a 140px mobile composer, the 170px keycap threshold, and the zero-width/unmeasured fallback.

## v0.3.1 — release engineering

- CI moved to `actions/checkout@v5` and `actions/setup-node@v5` on Node 22 and 24, with cancel-in-progress concurrency per ref, a job timeout, and an icon asset check.
- Added `assets/icon-180.png`, a 180×180 RGBA PNG with transparent rounded corners rendered from the vector icon, for directories that require a GitHub-hosted raster image.
- The build copies the SVG, PNG, and CI workflow to the public repository. The published package file whitelist still excludes development assets. Runtime behavior is unchanged from v0.3.0.

## v0.4.0 — dedicated graphical settings page

- Host exports an official schemastery `Config` with `enabled` (boolean, default `true`), `maxPredictionChars` (natural number `20–300`, default `140`), and `showKeyHint` (boolean, default `true`). Fields are `.volatile()` and read at every prompt assembly, so changes apply live without reloading the plugin.
- Host calls `settings.configure({ auto: false })` so DSH does not also render a duplicate schema-only form.
- Client injects `configForms` and registers an official `settings.section` (`id: dsh-next-turn-ghost`, label `Next-Turn Ghost`). It is reachable from DSH Settings and from the plugin's entry under Plugins.
- The settings page provides an enable switch, length presets `80` / `140` / `220`, a `20–300` numeric field, a keycap visibility switch, and **Restore defaults**. Writes go through `ConfigForm.set` / `unset`; loading, read-only, Host-rejected, and transport-failure states show in the page. Traditional Chinese and English strings are included.
- Turning predictions off also hides existing ghost text in the Client immediately. Hiding the keycap affects only the wide-composer badge; `Tab` and `Esc` continue to work.
- Coverage for the page used a fake ConfigForms host to test both slot registrations, injected hooks, `set`/`unset`, locale strings, and range clamping. Interactive click-through in a live DSH window was not part of that release's verification.

## v0.4.1 — directory compatibility

- Moved the official `@deepseek-ai/schemastery` package from `dependencies` to `peerDependencies` (`^3.18.3`), as expected for `@deepseek-ai/*` framework packages in plugin directory submissions. This avoids installing a duplicate framework runtime into a profile; DSH already supplies the package.
- No runtime behavior change from v0.4.0.

## v0.5.0 — configurable acceptance key

- Host Config adds `acceptKey`: `"Tab"` by default or `"Right"`. Invalid stored values normalize back to `Tab`; the field is still volatile and read live.
- The Client can accept ghost text with the bare right arrow key `→` instead of `Tab`. Hint text, keycap, and `aria-label` follow the selected key.
- Modified keys (`Shift`, `Ctrl`, `Alt`, `Meta`) and IME composition remain uncaptured; `Esc` dismissal is unchanged.
- The settings page adds an **Acceptance key** selector, and **Restore defaults** now also unsets `acceptKey`.

## v0.6.0 — Unicode-safe hard length cap

- `maxPredictionChars` is enforced as a hard Client display cap in addition to its role as a soft target in the model instruction. The overlay re-applies the current Config value on every render: lowering it immediately shortens an existing suggestion, and raising it again can reveal more of the original prediction up to the 300-character safety ceiling.
- Truncation counts Unicode code points through `Array.from`, so emoji and surrogate pairs are never split into lone surrogates. The ellipsis is included within the configured limit.
- Settings text now describes the value as both a soft model target and a hard on-screen cap.

## v0.6.1 — current release

- Settings page resilience: when a length preset or numeric length edit is rejected by the Host or fails in transport, the visible input draft rolls back to the last accepted Config value while the error feedback remains on screen.
- This is the latest GitHub Release and the version pinned by the repository's format-1 index. It includes the same runtime behavior as v0.6.0 apart from the settings-page rollback fix.

## v0.7.0
 多代理契約硬化

- 新增大規模 adversarial runtime contract（246 條），覆蓋 fence/info-string、tab 與四空格縮排、跨行 inline code、definition 解析、snapshot iterator/throw/Symbol 與 Unicode 安全。
- Parser：tab 不冒充 fence indent；四空格縮進行不開啟 inline-code span；backtick info string 禁止 backtick；跨行 inline code 不被當 definition；大小寫 label 均可；只剝一組相配外層引號；「無／无」保留為合法單字元。
- Snapshot selector：非 iterable／getter throw／iterator throw／Symbol score／malformed turn-step 都安全返回空字串或略過該 node，不再讓壞資料遮蔽較新有效預測。
- Keyboard：Esc 只在 editable composer 有焦點時攔截；Tab／→ 插入成功才 consume 並停止 propagation；IME compositionstart/end、data-composer-composing、Safari 80ms closing guard、Process key 均不攔截。
- 公開文件新增 CHANGELOG、SECURITY；送出 PR 的 worker 狀態改存私有 Application Support、永久結果與 lock、disable 防重啟重複、查詢 all-state PR、upstream entry 已存在即停、clone 失敗明確重試。

## v0.7.1
 剩餘稽核建議（UX／可存取性／效能）
- 預測 selector 以 snapshot.nodes 為 key 的 WeakMap 快取，串流期間不再每個快照重掃全部 nodes。
- 設定寫入改同步 inFlight ref 防重入；拒絕／失敗時 rollback 讀最新 currentLength ref。數字欄 step=1、焦點外框可見、aria-invalid 回饋。
- ConfigForms 尚未 ready 時不閃現既有灰字／鍵帽／錯誤字數；hook 無條件呼叫，lastKeyRef 不再 render 期間寫入。
- 灰字改用實際量測 layout 才顯示；未量測只掛隱藏 sentinel，不顯示猜測座標、也不攔鍵盤。
- aria-live polite 狀態提供完整 suggestion＋目前採納鍵／Esc 指示；移除多餘 data prediction 屬性。鍵帽說明改成依所選鍵的通用文案。

## v0.7.3 快取 key 修正

- DSH ChatSnapshot.nodes 是 identity-stable live store，不能作 WeakMap key；改以每次 publication 更換的頂層 snapshot 為 key。修正首次串流空結果被永久快取導致 settled 後仍不顯示的 regression。
- 還原 optional ConfigForms 不阻塞顯示、fallback 無量測版位，保留 v0.7.1 其餘 parser/keyboard/a11y/cache 修正。

## v0.7.4 React/jsdom 整合測試

- 新增 react-integration.test.mjs：真實 React 19 createRoot + jsdom 掛載 NextTurnGhost／NextTurnSettings，覆蓋穩定 nodes store 更新、灰字出現／打字覆蓋／刪除恢復、Tab/→ 採納、插入失敗不吞鍵、焦點外 Esc 不攔截、設定頁 mount 與寫入。
- devDependencies 僅供 CI／本地測試，不進 runtime bundle。


## v0.8.0 多候選預測與上下鍵切換

- 同一個對話模型每輪可在隱藏 definition 內輸出 2–3 個 ranked 不同下一步，以 U+27C2 `⟂` 分隔；舊單一 candidate 仍向後兼容。
- Overlay 初始選最高排名；`↑/↓` 在候選間循環，`Tab` 或設定之 `→` 只把目前選中的候選插入真正草稿，不自動送出。無量測／未顯示時不攔鍵。
- 多候選時鍵帽顯示 `1/3` 等位置；`aria-live` 播報第幾個及上下鍵切換提示。去重、個別 Unicode 安全截斷並保留 300 安全硬上限。
- 真 React/jsdom integration 新增 ranked 三個候選：Down 1→2→3→1、Up wrap 到3、只接受選中第三個。


## v0.8.1 候選多樣性強化
- Host 指示要求每個候選代表不同 speech act／下一步，明確禁止同義詞、語氣、禮貌、標點或 emoji 變體；可少給（2 或 1），不得硬湊。
- Client cleanCandidates 以 NFKC、去空白標點、包含度（短句≥2字且占長句65%）與字元 bigram Jaccard≥0.75 過濾近似重複；保留合法的單字元／emoji／標點回覆。
- 注意：這是提示詞＋字面近似防護，不是 embedding／LLM 語意分類器；不同措辭但相同意圖仍可能通過，需靠模型遵守及實測評分。


## v0.8.2 有用性加權排序
- Host 指示改以 usefulness-weighted likelihood 排名：第一名必須推進工作／決定的具體訊息，禁止用反問鸚鵡學舌、空泛「好／是嗎／謝謝」或已知答案的假澄清霸佔第一；不要自己在結尾釣魚式反問再預測使用者重述。
- Client 仍保留 ranked 順序，但把純 acknowledgement filler（支援中英 blank/thanks/ok 常見變體）降最後；不直接刪除，↓ 仍可選。實質行動候選排在前面。
- 限制：這是提示詞＋明確字面 filler 啟發式，不能判斷所有深層語意；真正的 paraphrase 垃圾仍靠模型遵守，跨模型品質需評分資料集。


## v0.9.0 只顯示可行動候選（實驗性設定）
- Config 新增 `actionableOnly`（volatile boolean，預設 false）；設定頁新增第四個開關「只顯示可行動候選」。
- 開啟時 Host 指示只輸出可執行下一步／決定／必要阻擋問題，省略純確認、回音問題、模糊觀察；Client 以實驗性字面前綴動詞 regex 二次過濾，全部不合格就不顯示灰字。
- 設定頁恢復預設同時 unset actionableOnly。限制：字面啟發式不是語意分類器，可能濾掉合理但未以動作詞開頭的候選；預設關閉。
- 修正 v0.7.0 inline-code 防護過寬：同一行定義 title 內合法的成對反引號（例如 `.eimg`）不再讓整個 definition 被忽略；只有行首已在跨行 inline span 才略過。新增實際三候選案例回歸。


## v0.9.1 Tab 被 IME composition 舊狀態卡住
- 修正 composingUntilRef 在打字使 ghost 隱藏、effect cleanup 移除 compositionend listener 後仍殘留 Infinity，導致清空草稿後灰字重現但 Tab 被忽略並移到＋按鈕。
- composition guard 只在可見 lifetime 生效，effect setup/cleanup 均重置；IME 進行中仍由 isComposing/keyCode229/data-composer-composing 及短暫 post-end window 保護。
- React/jsdom 新增完整回歸：compositionstart → draft 非空隱藏 → compositionend（listener 已卸載）→ draft 清空 → Tab 必須插入並移除 ghost。


## v0.9.2 多語言公開 README
- 更新公開 README 至現行功能：排序多候選、Up/Down、Tab/Right、actionableOnly、穩定快取、IME guard、測試與 0.9.x 限制；清除仍寫 v0.6.1 的舊文案。
- 新增語言切換：English、繁體中文、简体中文、日本語、한국어、Español；全部附於 npm/GitHub Release 檔案白名單，不影響 runtime。


## v0.9.3 README 排版與翻譯校對
- 六語系語言列全部改成一致的可點連結（English 也可回首頁）。
- 繁中／簡中安裝步驟與自架 index 說明補成當地語言，不再混雜英文段落。
- 驗證每份表格欄數、圍欄、相對連結、六語互鏈、GitHub 與 npm tarball 清單；runtime 不變。


## v0.10.0 本機偏好回饋與學習
- 新 Config `personalization` 預設 true，可在設定頁關閉；Restore defaults 同時 unset。
- Client localStorage `dsh-next-turn-ghost.personalization.v1` 只存 version、4 個數值特徵（concise/action/question/technical）的權重、samples/selections/authored/dismissed、updatedAt；不含任何 prediction、使用者原文、session id 或網路傳送。
- 有效訊號：使用者主動選排名第 2 名以後候選並 Tab/→/點擊採納（pairwise，rate 0.4）；親手修改/輸入並實際送出新 turn（rate 0.18）。直接接受原第一名不更新權重，避免系統自己教自己；接受後原樣送出也不算 authored。
- 每次更新輕微 decay 0.995、weights 夾在 ±2；少於 3 signals 不合個人化重排，3+ 才以 confidence=s/(s+5)、原排名小 prior 和個人特徵分數混合排序。純函式可測、可關、可清。
- 設定頁第六開關「在本機從我的選擇學習」，顯示 learned summary 與 signals 計數，提供「清除學習資料」只刪本地統計不改 Config。Esc 只記 dismissed count；單純打字覆蓋/刪除恢復不算拒絕。
- React/jsdom 真實整合覆蓋：Down+Tab 寫入 selections=1、typed submit 寫入 authored=1、localStorage 無原文、3 signals 後重排、關閉恢復 host 排名且不刪 weights、clear 立即刪除。


## v0.11.0 從所有親手送出的訊息學習
- 擴大 authored 訊號：使用者每次親手輸入／改寫並實際送出的訊息都學習，不論當時有無灰字、有沒有候選（以前無 prediction 會跳過）。仍只存在本機 numeric aggregate，不存原文。
- 有候選時用使用者實際特徵與候選 pairwise；無候選時與固定 neutral midpoint (concise0/action.5/question.5/technical.25) 比較，rate 0.18、decay0.995、±2 bound。累計3有效訊號才可重排。
- 原封不動送出已接受 prediction 仍排除；使用者改寫後送出　視為 authored（代表修正後真正風格）。
- React/jsdom 新增：完全無 prediction/ghost 時輸入「為什麼？」並送出 → samples/authored=1、weights朝向 concise/question、localStorage不含原文；純函式驗證4次 authored-only 可把「為什麼？」排在長命令前。

## v0.12.0-preview.1
- Adds quick style onboarding (short/long, action/discussion, technical/plain) with bounded 3-signal prior and numeric historical bootstrap import with sqrt/max-8 bounded prior. Aggregate JSON importer is opt-in; official sessionQuery automatic scanner is NOT yet wired. Preview only; submission remains on stable v0.11.0.

## v0.12.0-preview.2
- Adds Host export `scanStyleBootstrap(sessionQuery)` over official listSessions/readSession; excludes subagent/side/delegation, malformed reads, non-user events, relayed system prompts, <2 and >4000 char messages; numeric mean/stats only. Fake official-corpus tests verify no raw text appears.
- Still preview: scanner is an importable Host service helper, not yet wired to a one-click Client button or automatic JSON file transfer.

## v0.12.0-preview.3
- Fix accepted ghost lifecycle: Tab/Right/badge insertion no longer retires the prediction; non-empty inserted draft hides it naturally and deleting the draft restores the same suggestion. Esc/new assistant turn still retire. Regression tests cover acceptance then delete/restore.
- Still preview; one-click Host-to-Client history bridge remains pending.

## v0.12.0
- Completes opt-in history bootstrap bridge: authenticated Host POST route `/api/dsh-next-turn-ghost.history-bootstrap` uses official connection.fetch.register + sessionQuery scanner; Client settings button invokes same-origin POST, validates aggregate-only response, persists numeric profile. No raw history crosses route or is stored. Scanner caps 200 newest sessions/500 messages/10 years; aborts with request signal. UI test still requires authenticated live roundtrip.

## v0.12.1
- Fix real session formatting drift: accept multi-candidate definitions where each candidate has separate quotes around it, e.g. `# "A" ⟂ "B" ⟂ "C"`, returning the ranked texts for the normal parser/UI.
- Strengthen Host guidance: exactly one outer pair of double quotes around the ENTIRE list; never quote candidates separately; delimiter stays inside quote. Actual Hermes raw turn regression added. No change to pending market PR pinned v0.12.0.

## v0.12.2
- Diagnosed Hermes turns 156/157 missing ghost: valid system section still assembled, but model omitted all [dsh-next-turn] bytes from raw replies. Client cannot infer omitted prediction; no parser change needed.
- Strengthen Host instruction with mandatory first line, tool-heavy final emission requirement and final self-check. Regression documents omitted raw returns empty.

## v0.12.3
- Compatibility fix for DSH NEXT 2.0.29-next, whose embedded plugin runtime is 0.3.0-rc.3: widen engines.dsh to >=0.3.0-rc.3 <0.4.0. Verified rc3 vs rc4 official ConfigForms source identical and systemPrompt source identical; InputActions signatures unchanged. rc2 and below remain excluded.
