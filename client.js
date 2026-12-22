/* DSH Next-Turn Ghost — official client slot implementation. */
window.__ModuleLoader__.load({
  id: "dsh-next-turn-ghost",
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef } = React;
    const useIsoLayoutEffect = React.useLayoutEffect || useEffect;

    const MARKER = 'DSH_NEXT_TURN';
    const CANDIDATE_SEP = '\u27c2';
    const CANDIDATE_UNIT = '\u001f';
    const SETTINGS_NAMESPACE = 'dsh-next-turn-ghost';
    // Client safety bound; the host asks for <=140 by default and allows up to 300.
    const MAX_CHARS = 300;
    const predictionCache = new WeakMap();
    const COMMENT_RE = /^ {0,3}<!--\s*DSH_NEXT_TURN\s*[:：]\s*([\s\S]*?)\s*-->[ \t]*$/;
    // Models reliably copy the unique [dsh-next-turn] label but sometimes
    // treat the literal DSH_NEXT_TURN token as a placeholder and omit it.
    // Both forms are safe: DSH renders every link-reference definition as
    // nothing, and matching both prevents valid predictions from vanishing.
    const KEY_PREFIX_RE = /^[ \t]*DSH_NEXT_TURN[ \t]*[:：][ \t]*/i;
    // CommonMark allows at most three leading spaces for a top-level
    // definition. Four spaces is an indented code block, never a prediction.
    const LINK_RE = /^ {0,3}\[dsh-next-turn\]:[ \t]*#[ \t]*(?:"[ \t]*(?:DSH_NEXT_TURN[ \t]*[:：][ \t]*)?([^\r\n"]*?)[ \t]*"|'[ \t]*(?:DSH_NEXT_TURN[ \t]*[:：][ \t]*)?([^\r\n']*?)[ \t]*'|\([ \t]*(?:DSH_NEXT_TURN[ \t]*[:：][ \t]*)?([^\r\n)]*?)[ \t]*\))[ \t]*$/i;
    // Models sometimes quote every candidate separately, which is not valid
    // CommonMark but is unambiguous. Accept it so a formatting drift does not
    // silently suppress the entire ranked list.
    const QUOTED_LIST_RE = /^ {0,3}\[dsh-next-turn\]:[ \t]*#[ \t]*"([^"\r\n]+)"(?:[ \t]*\u27c2[ \t]*"([^"\r\n]+)")+[ \t]*$/iu;

    function cleanPrediction(raw, maxChars = MAX_CHARS) {
      let s = String(raw || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
      // Strip one matched outer quote pair only; a trailing curly/straight
      // quote that is part of the sentence must survive.
      const quotePairs = { '"': '"', "'": "'", '`': '`', '“': '”' };
      if (s.length >= 2 && quotePairs[s[0]] === s[s.length - 1]) s = s.slice(1, -1).trim();
      // A one-character reply such as 「好」 or 「是」 is a legitimate next
      // message; only empty/whitespace output is rejected here.
      if (!s) return '';
      if (/^(?:none|n\/a|null|empty|沒有|没有|無法預測|无法预测)$/i.test(s)) return '';
      if (s.includes(MARKER)) return '';
      if (/^(?:as an ai|i(?:'m| am) (?:sorry|unable)|i cannot|i can't)/i.test(s)) return '';
      const limit = Math.max(1, Math.min(MAX_CHARS, Math.trunc(Number(maxChars)) || MAX_CHARS));
      const codePoints = Array.from(s);
      if (codePoints.length > limit) s = codePoints.slice(0, limit - 1).join('') + '…';
      return s;
    }

    /** Split a ranked title by ⟂, clean each candidate and remove duplicates. */
    function cleanCandidates(raw, maxChars = MAX_CHARS) {
      const seen = new Set();
      const out = [];
      for (const part of String(raw || '').split(/\s*\u27c2\s*/u)) {
        const text = cleanPrediction(part, maxChars);
        if (!text) continue;
        const normalized = text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\p{Z}\s]/gu, '') || text.trim();
        if (seen.has(normalized) || out.some(other => candidatesTooSimilar(text, other))) continue;
        seen.add(normalized);
        out.push(text);
        if (out.length === 5) break;
      }
      // Keep host ranking for substantive candidates, but demote pure
      // acknowledgement fillers so a helpful action can never sit behind 好／謝謝.
      return [...out.filter(text => !isLowInformationCandidate(text)), ...out.filter(text => isLowInformationCandidate(text))];
    }

    function isLowInformationCandidate(text) {
      const s = String(text || '').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\p{Z}\s]/gu, '');
      return /^(?:(?:好的?|好啊|好吧|嗯哼?|是的?|對的?|可以|行|收到?|謝謝|感谢|感謝|多謝|多谢|沒問題|没问题|了解|知道了|明白了|okay|ok|thanks|thankyou))+$/u.test(s);
    }

    function isActionableCandidate(text) {
      const raw = String(text || '').normalize('NFKC').trim();
      if (!raw || isLowInformationCandidate(raw)) return false;
      const compact = raw.toLowerCase();
      const zh = /^(?:请|請|请帮|請幫|幫我|帮我|帮忙|幫忙|麻烦|麻煩|你先|先|那就先|那就|直接|继续|繼續|开始|開始|把|将|將|立即|马上|馬上|现在|現在|下一步|可以帮|可以幫|可以请|可以請|能不能|可不可以|要不要|再|重开|重開|重启|重啟|重新|解|跑|修|改|写|寫|做|测|測|查|看|读|讀|开|開|关|關|装|裝|删|刪|加|补|補|移|建|发|發|推|拉|更新|安装|安裝|部署|验证|驗證|确认|確認|回报|回報|处理|處理|检查|檢查|完成|重建|下载|下載|上传|上傳|备份|備份|还原|還原|停用|启用|啟用|执行|執行|产生|產生|输出|輸出|整理|分析|比对|比對|轉|转)/u.test(raw);
      const en = /^(?:please\b|let'?s\b|can you\b|could you\b|would you\b|go ahead\b|proceed\b|continue\b|start\b|run\b|fix\b|add\b|remove\b|update\b|check\b|test\b|write\b|build\b|deploy\b|push\b|publish\b|show\b|open\b|make\b|create\b|implement\b|try\b|use\b|get\b|set\b|review\b|read\b|change\b|enable\b|disable\b|move\b|delete\b|refactor\b|investigate\b|confirm\b|explain\b|investigate\b|next\b)/i.test(compact);
      return zh || en;
    }

    // Local personalization stores ONLY aggregate numeric feature weights and
    // counters. Candidate/typed text never leaves this browser and is never
    // written to localStorage.
    const PERSONALIZATION_KEY = 'dsh-next-turn-ghost.personalization.v1';
    const FEATURE_KEYS = ['concise', 'action', 'question', 'technical'];
    const emptyPersonalization = () => ({
      version: 1, samples: 0, selections: 0, authored: 0, dismissed: 0, updatedAt: 0,
      onboarded: false, onboardingSignals: 0, historicalSamples: 0, historicalWeight: 0,
      weights: { concise: 0, action: 0, question: 0, technical: 0 },
    });
    const personalizationListeners = new Set();

    function candidateFeatures(text) {
      const s = String(text || '').trim();
      const points = Array.from(s);
      const compact = s.normalize('NFKC');
      const latinOrCode = (compact.match(/[A-Za-z0-9_`./\\:[\]{}()<>+*=#-]/g) || []).length;
      const technical = compact ? Math.min(1, latinOrCode / Math.max(1, Array.from(compact).length)) : 0;
      return {
        concise: Math.max(-1, Math.min(1, (100 - points.length) / 100)),
        action: isActionableCandidate(s) ? 1 : 0,
        question: /[?？]\s*$/u.test(s) ? 1 : 0,
        technical,
      };
    }

    function normalizePersonalization(raw) {
      const base = emptyPersonalization();
      if (!raw || typeof raw !== 'object' || raw.version !== 1) return base;
      for (const key of ['samples', 'selections', 'authored', 'dismissed']) {
        const n = Number(raw[key]);
        base[key] = Number.isFinite(n) ? Math.max(0, Math.min(1e9, Math.trunc(n))) : 0;
      }
      base.updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0;
      base.onboarded = raw.onboarded === true;
      for (const key of ['onboardingSignals', 'historicalSamples', 'historicalWeight']) {
        const n = Number(raw[key]); base[key] = Number.isFinite(n) ? Math.max(0, Math.min(1e9, n)) : 0;
      }
      for (const key of FEATURE_KEYS) {
        const n = Number(raw.weights && raw.weights[key]);
        base.weights[key] = Number.isFinite(n) ? Math.max(-2, Math.min(2, n)) : 0;
      }
      return base;
    }

    function readPersonalization() {
      try {
        return normalizePersonalization(JSON.parse(window.localStorage.getItem(PERSONALIZATION_KEY) || 'null'));
      } catch { return emptyPersonalization(); }
    }

    function notifyPersonalization(profile) {
      for (const listener of personalizationListeners) { try { listener(profile); } catch {} }
    }

    function writePersonalization(profile) {
      const clean = normalizePersonalization(profile);
      try { window.localStorage.setItem(PERSONALIZATION_KEY, JSON.stringify(clean)); } catch {}
      notifyPersonalization(clean);
      return clean;
    }

    function subscribePersonalization(listener) {
      personalizationListeners.add(listener);
      return () => personalizationListeners.delete(listener);
    }

    function clearPersonalization() {
      try { window.localStorage.removeItem(PERSONALIZATION_KEY); } catch {}
      const empty = emptyPersonalization();
      notifyPersonalization(empty);
      return empty;
    }

    function updatePreferenceProfile(sourceProfile, chosenFeatures, rejectedFeatures, source = 'selection') {
      const next = normalizePersonalization(sourceProfile);
      if (!chosenFeatures) return next;
      // Real user-authored messages teach even when there was no ghost at all.
      // Compare their normalized features with a fixed neutral midpoint.
      const references = rejectedFeatures && rejectedFeatures.length
        ? rejectedFeatures
        : (source === 'authored' ? [{ concise: 0, action: 0.5, question: 0.5, technical: 0.25 }] : []);
      if (!references.length) return next;
      for (const key of FEATURE_KEYS) next.weights[key] *= 0.995;
      const rate = source === 'authored' ? 0.18 : 0.4;
      for (const other of references) {
        if (!other) continue;
        for (const key of FEATURE_KEYS) {
          next.weights[key] = Math.max(-2, Math.min(2, next.weights[key] + rate * (chosenFeatures[key] - other[key])));
        }
      }
      next.samples++;
      if (source === 'authored') next.authored++; else next.selections++;
      next.updatedAt = Date.now();
      return next;
    }

    function personalizationScore(text, profile) {
      const f = candidateFeatures(text);
      return FEATURE_KEYS.reduce((sum, key) => sum + f[key] * profile.weights[key], 0);
    }

    function rerankPredictions(predictions, profile) {
      const p = normalizePersonalization(profile);
      if (p.samples < 3 || predictions.length < 2) return predictions.slice();
      const confidence = p.samples / (p.samples + 5);
      const prior = [0.22, 0.12, 0.05];
      return predictions.map((text, index) => ({ text, index, score: (prior[index] || 0) + confidence * personalizationScore(text, p) }))
        .sort((a, b) => b.score - a.score || a.index - b.index).map(item => item.text);
    }

    function describePersonalization(profile, locale) {
      const p = normalizePersonalization(profile);
      const zh = /^zh(?:-|_|$)/i.test(String(locale || ''));
      if (p.samples < 3) return zh ? `仍在累積訊號（${p.samples}／3）` : `Still learning (${p.samples}/3 signals)`;
      const tags = [];
      const add = (weight, en, tw) => { if (Math.abs(weight) >= 0.55) tags.push(zh ? tw(weight > 0) : en(weight > 0)); };
      add(p.weights.concise, yes => yes ? 'shorter wording' : 'richer detail', yes => yes ? '偏好精簡' : '偏好較完整');
      add(p.weights.action, yes => yes ? 'actionable commands' : 'discussion prompts', yes => yes ? '偏好可執行指令' : '偏好討論式問句');
      add(p.weights.question, yes => yes ? 'questions' : 'statements', yes => yes ? '偏好提問' : '偏好直述句');
      add(p.weights.technical, yes => yes ? 'technical terms/symbols' : 'plain language', yes => yes ? '保留技術詞' : '偏好白話');
      return tags.length ? tags.join(zh ? '、' : ', ') : (zh ? '尚未形成明顯偏好' : 'No strong preference yet');
    }

    function rememberAcceptance(index, predictions, enabled) {
      if (!enabled || index <= 0 || !predictions[index]) return;
      const chosen = candidateFeatures(predictions[index]);
      const rejected = predictions.filter((_, i) => i !== index).map(candidateFeatures);
      writePersonalization(updatePreferenceProfile(readPersonalization(), chosen, rejected, 'selection'));
    }

    function rememberAuthored(text, predictions, enabled) {
      if (!enabled || !String(text || '').trim()) return;
      writePersonalization(updatePreferenceProfile(readPersonalization(), candidateFeatures(text), (predictions || []).map(candidateFeatures), 'authored'));
    }

    function rememberDismissal(enabled) {
      if (!enabled) return;
      const p = readPersonalization();
      p.dismissed++;
      p.updatedAt = Date.now();
      writePersonalization(p);
    }

    function applyOnboardingPreferences(sourceProfile, answers) {
      const next = normalizePersonalization(sourceProfile);
      const a = answers || {};
      for (const key of FEATURE_KEYS) next.weights[key] *= 0.9;
      const add = (key, amount) => { next.weights[key] = Math.max(-2, Math.min(2, next.weights[key] + amount)); };
      if (a.length === 'short') add('concise', 1); else if (a.length === 'long') add('concise', -1);
      if (a.stance === 'action') { add('action', 1); add('question', -0.25); }
      else if (a.stance === 'discussion') { add('action', -0.5); add('question', 0.8); }
      if (a.technical === 'keep') add('technical', 0.8); else if (a.technical === 'plain') add('technical', -0.8);
      next.onboarded = true;
      next.onboardingSignals = 3;
      next.samples = Math.max(next.samples, 3);
      next.updatedAt = Date.now();
      return next;
    }

    function applyHistoricalBootstrap(sourceProfile, payload) {
      const next = normalizePersonalization(sourceProfile);
      if (!payload || payload.version !== 1 || !payload.mean) return next;
      const count = Math.max(0, Math.min(1e9, Math.trunc(Number(payload.messageCount) || 0)));
      if (!count) return next;
      const effective = Math.max(1, Math.min(8, Math.round(Math.sqrt(count))));
      const neutral = { concise: 0, action: 0.5, question: 0.5, technical: 0.25 };
      for (const key of FEATURE_KEYS) {
        const mean = Number(payload.mean[key]);
        if (!Number.isFinite(mean)) continue;
        const clamped = key === 'concise' ? Math.max(-1, Math.min(1, mean)) : Math.max(0, Math.min(1, mean));
        // Historical values are a bounded prior, not N full-strength updates.
        const target = (clamped - neutral[key]) * 1.25;
        next.weights[key] = Math.max(-2, Math.min(2, next.weights[key] * 0.9 + target * (effective / 8)));
      }
      next.samples += effective;
      next.authored += effective;
      next.historicalSamples += count;
      next.historicalWeight = Math.min(1, next.historicalWeight + effective / 8);
      next.updatedAt = Date.now();
      return next;
    }

    function importHistoricalBootstrap(text) {
      let payload;
      try { payload = JSON.parse(String(text || '')); } catch { return false; }
      if (!payload || payload.version !== 1 || payload.kind !== 'dsh-next-turn-style-bootstrap' || !payload.mean || !Number(payload.messageCount)) return false;
      if (Object.keys(payload).some(k => !['version','kind','messageCount','mean','createdAt','stats'].includes(k))) return false;
      writePersonalization(applyHistoricalBootstrap(readPersonalization(), payload));
      return true;
    }

    function candidatesTooSimilar(a, b) {
      const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\p{Z}\s]/gu, '') || s.trim();
      const na = norm(a);
      const nb = norm(b);
      if (!na || !nb) return true;
      if (na === nb) return true;
      const shorter = na.length <= nb.length ? na : nb;
      const longer = na.length <= nb.length ? nb : na;
      // Near-identical extension/politeness fillers around the same core.
      if (shorter.length >= 2 && longer.includes(shorter) && shorter.length / longer.length >= 0.65) return true;
      if (na.length < 3 || nb.length < 3) return false;
      const grams = s => {
        const points = Array.from(s);
        const set = new Set();
        for (let i = 0; i < points.length - 1; i++) set.add(points[i] + points[i + 1]);
        return set;
      };
      const ga = grams(na);
      const gb = grams(nb);
      let shared = 0;
      for (const g of ga) if (gb.has(g)) shared++;
      const union = ga.size + gb.size - shared;
      return union > 0 && shared / union >= 0.75;
    }

    /**
     * Draft text only covers the suggestion while it is non-empty. It must not
     * permanently retire the suggestion: deleting the draft restores it.
     * A key is retired only by explicit acceptance or by its owning turn
     * entering the running state.
     */
    function ghostVisibility(input) {
      return Boolean(
        input.prediction && input.activeKey
        && input.enabled !== false
        && input.activeKey !== input.retiredKey
        && input.running === false
        && input.phase === 'plain'
        && input.draft === ''
        && (!input.attachmentIds || input.attachmentIds.length === 0)
      );
    }

    function normalizeAcceptKey(value) {
      return value === 'Right' ? 'Right' : 'Tab';
    }

    function ghostAnnouncement(locale, prediction, acceptKey = 'Tab', candidateIndex = 0, candidateCount = 1) {
      const zh = /^zh(?:-|_|$)/i.test(String(locale || ''));
      const key = normalizeAcceptKey(acceptKey) === 'Right' ? '→' : 'Tab';
      const rankedZh = candidateCount > 1 ? `（第 ${candidateIndex + 1}／${candidateCount} 個，上下方向鍵切換）` : '';
      const rankedEn = candidateCount > 1 ? ` (choice ${candidateIndex + 1} of ${candidateCount}; Up/Down switches)` : '';
      return zh
        ? `下一句預測${rankedZh}：${prediction}。按 ${key} 採納，按 Escape 收起。`
        : `Next-turn prediction${rankedEn}: ${prediction}. Press ${key} to accept or Escape to dismiss.`;
    }

    function composerLabels(locale, acceptKey = 'Tab') {
      const zh = /^zh(?:-|_|$)/i.test(String(locale || ''));
      const key = normalizeAcceptKey(acceptKey);
      if (key === 'Right') return zh
        ? { accept: '按 → 採納下一句預測', title: '→ 採納預測；Esc 收起', badge: '→' }
        : { accept: 'Accept next-turn prediction with →', title: '→ to accept · Esc to dismiss', badge: '→' };
      return zh
        ? { accept: '採納下一句預測', title: 'Tab 採納預測；Esc 收起', badge: 'Tab ↹' }
        : { accept: 'Accept next-turn prediction', title: 'Tab to accept · Esc to dismiss', badge: 'Tab ↹' };
    }

    function settingsLabels(locale) {
      const zh = /^zh(?:-|_|$)/i.test(String(locale || ''));
      if (!zh) return {
        title: 'Next-Turn Ghost', subtitle: 'Same-model next-turn prediction for the DSH composer.',
        enabledTitle: 'Enable next-turn predictions', enabledDesc: 'When off, new replies are not asked for a prediction and existing ghost text hides immediately.',
        lengthTitle: 'Prediction length limit', lengthDesc: 'Sent to the conversation model as a soft target and enforced as the hard display cap. Output is never longer than 300 Unicode characters.',
        characters: 'characters', keyHintTitle: 'Show the acceptance keycap', keyHintDesc: 'Show the selected acceptance keycap beside a ghost suggestion on wide composers. That key still works when the keycap is hidden.',
        actionableTitle: 'Only show actionable candidates', actionableDesc: 'Experimental lexical filter: hide acknowledgements, echo questions and observations without an executable next action. If none remain, no ghost is shown. May hide valid discussion prompts.',
        personalizationTitle: 'Learn locally from my choices', personalizationDesc: 'Personalizes candidate ranking on this device using aggregate numeric features only. Selecting a lower-ranked candidate or sending any message you typed yourself supplies learning signals, even when no ghost was shown; raw text is never stored by personalization.',
        learnedLabel: 'What has been learned', clearLearned: 'Clear learned data', clearLearnedDesc: 'Delete local preference weights and counters. Settings are unchanged.',
        onboardingTitle: 'Quick style setup', onboardingDesc: 'Choose a few style preferences for an immediate low-weight starting prior; real use will adjust it.', onboardingApply: 'Apply style setup', onboardLength: 'Response style', onboardShort: 'Short and concise', onboardLong: 'Fuller detail', onboardStance: 'Next-step style', onboardAction: 'Direct actionable commands', onboardDiscussion: 'Questions and discussion', onboardTechnical: 'Technical wording', onboardKeep: 'Keep technical terms', onboardPlain: 'Plain language', importTitle: 'Import aggregate history bootstrap', importDesc: 'Import a JSON file containing only message counts and averaged numeric features (no message text).', importFile: 'Choose bootstrap JSON',
        scanHistory: 'Scan my DSH history (opt-in)', scanning: 'Scanning locally…', scanDone: 'History scanned; aggregate preferences applied', scanFailed: 'History scan failed. Nothing was changed.',
        acceptTitle: 'Acceptance key', acceptDesc: 'Key that turns the ghost suggestion into editable draft text without sending.', acceptTab: 'Tab (recommended)', acceptRight: '→ Right arrow',
        reset: 'Restore defaults', resetDesc: 'Clear all overrides for this plugin and inherit its defaults.',
        loading: 'Loading settings…', unavailable: 'This profile does not expose the plugin settings form.', readonly: 'Settings are read-only in this window.',
        rejected: 'The Host refused the change. Check the value and try again.', failed: 'Could not save the setting. Check the Host connection.',
        range: 'Enter a whole number from 20 to 300.', saving: 'Saving…',
      };
      return {
        title: 'Next-Turn Ghost', subtitle: '由同一個對話模型預測你的下一句，顯示在 DSH 空白輸入框。',
        enabledTitle: '啟用下一句預測', enabledDesc: '關閉後，新回覆不再收到預測指示，目前既有的灰字也會立即隱藏。',
        lengthTitle: '預測長度上限', lengthDesc: '同時作為模型指示的軟目標與畫面的硬上限；實際輸出永不超過這個 Unicode 字元數，最高 300。',
        characters: '字元', keyHintTitle: '顯示採納鍵帽', keyHintDesc: '寬版輸入框建議旁顯示目前採納鍵帽。鍵帽收起時所選按鍵仍有效。',
        actionableTitle: '只顯示可行動候選', actionableDesc: '實驗性字面過濾：隱藏確認詞、回音反問與沒有可執行下一步的觀察句；全部被過濾時不顯示灰字。可能藏掉有價值的討論提問。',
        personalizationTitle: '在本機從我的選擇學習', personalizationDesc: '只以彙總的數值特徵在本機調整候選排序。主動選較後候選、或親手輸入並送出任何訊息（即使當下沒有灰字）都會提供訊號；個人化不保存原始句子。',
        learnedLabel: '目前學到的偏好', clearLearned: '清除學習資料', clearLearnedDesc: '刪除本機偏好權重與計數，不改動外掛設定。',
        onboardingTitle: '快速風格設定', onboardingDesc: '選幾個明確偏好，立即形成低權重起始先驗；實際使用後仍會持續調整。', onboardingApply: '套用風格設定', onboardLength: '回覆風格', onboardShort: '精簡短句', onboardLong: '較完整詳細', onboardStance: '下一步語氣', onboardAction: '直接可執行的指令', onboardDiscussion: '提問與討論', onboardTechnical: '技術用語', onboardKeep: '保留技術詞彙', onboardPlain: '盡量白話', importTitle: '匯入聚合歷史 bootstrap', importDesc: '匯入只含訊息計數與平均數值特徵的 JSON（不含任何訊息原文）。', importFile: '選擇 bootstrap JSON',
        scanHistory: '掃描我的 DSH 歷史（自願啟用）', scanning: '正在本機掃描…', scanDone: '歷史掃描完成，已套用聚合偏好', scanFailed: '歷史掃描失敗，未改動任何資料。',
        acceptTitle: '採納按鍵', acceptDesc: '把灰字建議插入成可編輯草稿、不直接送出的按鍵。', acceptTab: 'Tab（推薦）', acceptRight: '→ 右方向鍵',
        reset: '恢復預設值', resetDesc: '清除這個外掛在本 profile 的全部覆寫值。',
        loading: '正在讀取設定…', unavailable: '目前 profile 沒有提供此外掛的設定表單。', readonly: '這個視窗的設定為唯讀。',
        rejected: 'Host 拒絕了這次修改，請確認數值後再試。', failed: '儲存設定失敗，請檢查 Host 連線。',
        range: '請輸入 20–300 的整數。', saving: '儲存中…',
      };
    }

    function clampLength(value) {
      const n = Number(value);
      if (!Number.isFinite(n)) return 140;
      return Math.max(20, Math.min(300, Math.round(n)));
    }

    const SETTINGS_STYLE = {
      page: {
        boxSizing: 'border-box', width: '100%', maxWidth: '760px', margin: '0 auto', padding: '24px clamp(14px, 4vw, 36px) 48px',
        color: 'var(--dsw-alias-label-primary, inherit)', fontFamily: 'inherit', fontSize: '14px', lineHeight: 1.55,
      },
      header: { display: 'flex', alignItems: 'center', gap: '14px', margin: '0 0 18px' },
      logo: { width: '44px', height: '44px', borderRadius: '11px', objectFit: 'contain', flex: '0 0 auto' },
      h2: { margin: 0, fontSize: '20px', lineHeight: 1.3, fontWeight: 650 },
      subtitle: { margin: '4px 0 0', color: 'var(--dsw-alias-label-secondary, #777)', fontSize: '13px' },
      card: {
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28))', borderRadius: '12px',
        padding: '16px 18px', marginTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: '20px', background: 'var(--dsw-alias-bg-layer-1, transparent)',
      },
      copy: { minWidth: 0 },
      label: { fontWeight: 600, fontSize: '14px' },
      desc: { color: 'var(--dsw-alias-label-secondary, #777)', fontSize: '12px', marginTop: '3px' },
      switch: (on, disabled) => ({
        position: 'relative', flex: '0 0 auto', width: '38px', height: '22px', padding: 0, borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l3, rgba(128,128,128,.45))', cursor: disabled ? 'default' : 'pointer',
        background: on ? 'var(--dsw-alias-state-business-primary, #4d6bfe)' : 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.28))',
        opacity: disabled ? 0.55 : 1, transition: 'background 120ms ease',
      }),
      knob: (on) => ({
        position: 'absolute', display: 'block', top: '2px', left: '2px', width: '16px', height: '16px', borderRadius: '50%',
        background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.28)', transform: on ? 'translateX(16px)' : 'translateX(0)',
        transition: 'transform 120ms ease',
      }),
      lengthRow: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' },
      input: {
        boxSizing: 'border-box', width: '78px', height: '34px', padding: '0 9px', borderRadius: '8px', textAlign: 'center',
        color: 'inherit', background: 'transparent', border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.32))',
        font: 'inherit', outline: '2px solid transparent', outlineOffset: '2px',
      },
      preset: (active, disabled) => ({
        height: '30px', padding: '0 10px', borderRadius: '8px', cursor: disabled ? 'default' : 'pointer',
        color: active ? 'var(--dsw-alias-state-business-primary, #4d6bfe)' : 'inherit',
        background: active ? 'color-mix(in srgb, var(--dsw-alias-state-business-primary, #4d6bfe) 10%, transparent)' : 'transparent',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.28))', fontSize: '12px', opacity: disabled ? 0.55 : 1,
      }),
      note: { margin: '18px 2px 0', color: 'var(--dsw-alias-label-secondary, #777)', fontSize: '12px' },
      error: {
        margin: '12px 0 0', padding: '10px 12px', borderRadius: '9px', fontSize: '13px',
        color: 'var(--dsw-alias-state-error-primary, #c33)', border: '1px solid var(--dsw-alias-state-error-primary, rgba(200,50,50,.4))',
        background: 'color-mix(in srgb, var(--dsw-alias-state-error-primary, #c33) 7%, transparent)',
      },
      footer: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', marginTop: '18px' },
      reset: (disabled) => ({
        height: '32px', padding: '0 12px', borderRadius: '8px', font: 'inherit', fontSize: '12px', whiteSpace: 'nowrap',
        cursor: disabled ? 'default' : 'pointer', color: 'inherit', background: 'transparent',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.3))', opacity: disabled ? 0.5 : 1,
      }),
    };

    function uiLocale() {
      try {
        return (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang)
          || (typeof navigator !== 'undefined' && navigator.language)
          || 'en';
      } catch { return 'en'; }
    }

    const FALLBACK_LAYOUT = Object.freeze({
      top: 12, left: 14, width: null, height: 24, badgeTop: 10, showBadge: true,
    });

    /**
     * Convert the live placeholder rectangle to coordinates local to the
     * overlay anchor. Reserving room for the keycap only when the composer is
     * wide enough avoids overlap on narrow/mobile layouts; larger font sizes
     * naturally move the ghost and badge with the measured line box.
     */
    function layoutFromRects(host, placeholder) {
      if (!host || !placeholder) return null;
      const hostWidth = Number(host.width);
      const width = Number(placeholder.width);
      const height = Number(placeholder.height);
      const hostTop = Number(host.top);
      const hostLeft = Number(host.left);
      const top = Number(placeholder.top);
      const left = Number(placeholder.left);
      if (![hostWidth, width, height, hostTop, hostLeft, top, left].every(Number.isFinite)) return null;
      if (hostWidth <= 0 || width <= 0 || height <= 0) return null;
      const showBadge = width >= 170;
      const textWidth = Math.max(1, Math.floor(width - (showBadge ? 78 : 0)));
      return {
        top: Math.round(top - hostTop),
        left: Math.round(left - hostLeft),
        width: textWidth,
        height: Math.ceil(height),
        badgeTop: Math.round(top - hostTop + Math.max(0, (height - 20) / 2)),
        showBadge,
      };
    }

    /**
     * Dedicated Settings page. Values come from the Host Config schema via
     * ConfigForms; the form serializes writes and reports Host acceptance.
     */
    function NextTurnSettings(props) {
      const { useGhostSettings, setGhostField, resetGhostSettings } = props;
      const snapshot = useGhostSettings(value => value);
      const labels = settingsLabels(uiLocale());
      const ready = snapshot && snapshot.status === 'ready';
      const writable = Boolean(ready && snapshot.writable);
      const value = snapshot && snapshot.value ? snapshot.value : {};
      const currentLength = clampLength(value.maxPredictionChars ?? 140);
      const enabled = value.enabled !== false;
      const showKeyHint = value.showKeyHint !== false;
      const acceptKey = normalizeAcceptKey(value.acceptKey);
      const actionableOnly = value.actionableOnly === true;
      const personalization = value.personalization !== false;
      const [lengthDraft, setLengthDraft] = useState(String(currentLength));
      const [busy, setBusy] = useState('');
      const [error, setError] = useState('');
      const inFlight = useRef(false);
      const currentLengthRef = useRef(currentLength);
      const [learnedProfile, setLearnedProfile] = useState(() => readPersonalization());
      const [onboarding, setOnboarding] = useState({ length: 'short', stance: 'action', technical: 'keep' });
      const [scanStatus, setScanStatus] = useState('');
      const scanHistory = async () => {
        setScanStatus(labels.scanning);
        try {
          const response = await fetch('api/dsh-next-turn-ghost.history-bootstrap?days=3650&maxSessions=200', { method: 'POST' });
          if (!response.ok) throw new Error('scan failed');
          const text = await response.text();
          if (!importHistoricalBootstrap(text)) throw new Error('invalid aggregate');
          setLearnedProfile(readPersonalization());
          setScanStatus(labels.scanDone);
        } catch { setScanStatus(labels.scanFailed); }
      };
      useEffect(() => subscribePersonalization(setLearnedProfile), []);

      useEffect(() => { setLengthDraft(String(currentLength)); }, [currentLength]);
      useEffect(() => { currentLengthRef.current = currentLength; }, [currentLength]);

      const commit = async (field, nextValue) => {
        if (!writable || inFlight.current) return null;
        inFlight.current = true;
        setBusy(field);
        setError('');
        try {
          const ok = await setGhostField(field, nextValue);
          if (!ok) setError(labels.rejected);
          return ok;
        } catch {
          setError(labels.failed);
          return false;
        } finally { inFlight.current = false; setBusy(''); }
      };

      const commitLength = () => {
        const parsed = Number(lengthDraft);
        if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 20 || parsed > 300) {
          setError(labels.range);
          setLengthDraft(String(currentLength));
          return;
        }
        setError('');
        if (parsed === currentLength) return;
        void commit('maxPredictionChars', parsed).then(ok => {
          if (ok === false) setLengthDraft(String(currentLengthRef.current));
        });
      };

      const reset = async () => {
        if (!writable || inFlight.current) return;
        inFlight.current = true;
        setBusy('reset');
        setError('');
        try {
          const ok = await resetGhostSettings();
          if (!ok) setError(labels.rejected);
        } catch { setError(labels.failed); }
        finally { inFlight.current = false; setBusy(''); }
      };

      const disabled = !writable || Boolean(busy);
      const toggle = (field, checked) => h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': checked,
        'aria-label': labels[field === 'enabled' ? 'enabledTitle' : 'keyHintTitle'],
        'data-dsh-next-turn-setting': field,
        disabled,
        onClick: () => { void commit(field, !checked); },
        style: SETTINGS_STYLE.switch(checked, disabled),
      }, h('span', { 'aria-hidden': 'true', style: SETTINGS_STYLE.knob(checked) }));

      const status = !snapshot || snapshot.status === 'loading'
        ? labels.loading
        : snapshot.status === 'unavailable'
          ? labels.unavailable
          : !ready || !snapshot.writable ? labels.readonly : '';

      return h('section', { 'data-dsh-next-turn-settings': 'true', style: SETTINGS_STYLE.page },
        h('header', { style: SETTINGS_STYLE.header },
          h('div', null,
            h('h2', { style: SETTINGS_STYLE.h2 }, labels.title),
            h('p', { style: SETTINGS_STYLE.subtitle }, labels.subtitle)
          )
        ),
        error ? h('div', { role: 'alert', style: SETTINGS_STYLE.error }, error) : null,
        status ? h('div', { role: 'status', style: SETTINGS_STYLE.note }, status) : null,
        h('div', { style: SETTINGS_STYLE.card },
          h('div', { style: SETTINGS_STYLE.copy },
            h('div', { style: SETTINGS_STYLE.label }, labels.enabledTitle),
            h('div', { style: SETTINGS_STYLE.desc }, labels.enabledDesc)
          ),
          toggle('enabled', enabled)
        ),
        h('div', { style: SETTINGS_STYLE.card },
          h('div', { style: SETTINGS_STYLE.copy },
            h('div', { style: SETTINGS_STYLE.label }, labels.lengthTitle),
            h('div', { style: SETTINGS_STYLE.desc }, labels.lengthDesc)
          ),
          h('div', { style: SETTINGS_STYLE.lengthRow },
            [80, 140, 220].map(limit => h('button', {
              key: limit, type: 'button', disabled, 'aria-label': `${limit} ${labels.characters}`,
              'aria-pressed': currentLength === limit,
              onClick: () => {
                if (inFlight.current) return;
                setLengthDraft(String(limit));
                setError('');
                if (limit !== currentLength) {
                  void commit('maxPredictionChars', limit).then(ok => {
                    if (ok === false) setLengthDraft(String(currentLengthRef.current));
                  });
                }
              },
              style: SETTINGS_STYLE.preset(currentLength === limit, disabled),
            }, String(limit))),
            h('input', {
              type: 'number', inputMode: 'numeric', min: 20, max: 300, step: 1,
              'aria-label': labels.lengthTitle, 'data-dsh-next-turn-setting': 'maxPredictionChars',
              'aria-invalid': error === labels.range ? 'true' : undefined,
              value: lengthDraft, disabled,
              onChange: event => setLengthDraft(event.target.value),
              onFocus: event => { event.currentTarget.style.outline = '2px solid var(--dsw-alias-state-business-primary, #4d6bfe)'; },
              onBlur: event => { event.currentTarget.style.outline = '2px solid transparent'; commitLength(); },
              onKeyDown: event => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } },
              style: SETTINGS_STYLE.input,
            }),
            h('span', { style: SETTINGS_STYLE.desc }, labels.characters)
          )
        ),
        h('div', { style: SETTINGS_STYLE.card },
          h('div', { style: SETTINGS_STYLE.copy },
            h('div', { style: SETTINGS_STYLE.label }, labels.keyHintTitle),
            h('div', { style: SETTINGS_STYLE.desc }, labels.keyHintDesc)
          ),
          toggle('showKeyHint', showKeyHint)
        ),
        h('div', { style: SETTINGS_STYLE.card },
          h('div', { style: SETTINGS_STYLE.copy },
            h('div', { style: SETTINGS_STYLE.label }, labels.acceptTitle),
            h('div', { style: SETTINGS_STYLE.desc }, labels.acceptDesc)
          ),
          h('select', {
            value: acceptKey, disabled, 'aria-label': labels.acceptTitle,
            'data-dsh-next-turn-setting': 'acceptKey',
            onFocus: event => { event.currentTarget.style.outline = '2px solid var(--dsw-alias-state-business-primary, #4d6bfe)'; },
            onBlur: event => { event.currentTarget.style.outline = '2px solid transparent'; },
            onChange: event => { void commit('acceptKey', event.target.value); },
            style: { ...SETTINGS_STYLE.input, width: 'auto', padding: '0 8px', textAlign: 'left' },
          },
            h('option', { value: 'Tab' }, labels.acceptTab),
            h('option', { value: 'Right' }, labels.acceptRight)
          )
        ),
        h('div', { style: SETTINGS_STYLE.card },
          h('div', { style: SETTINGS_STYLE.copy },
            h('div', { style: SETTINGS_STYLE.label }, labels.actionableTitle),
            h('div', { style: SETTINGS_STYLE.desc }, labels.actionableDesc)
          ),
          toggle('actionableOnly', actionableOnly)
        ),
        h('div', { style: SETTINGS_STYLE.card },
          h('div', { style: SETTINGS_STYLE.copy },
            h('div', { style: SETTINGS_STYLE.label }, labels.personalizationTitle),
            h('div', { style: SETTINGS_STYLE.desc }, labels.personalizationDesc),
            h('div', { style: SETTINGS_STYLE.desc, 'data-dsh-next-turn-learned': 'summary' },
              `${labels.learnedLabel}: ${describePersonalization(learnedProfile, uiLocale())} · ${learnedProfile.samples} signals (${learnedProfile.selections} selection, ${learnedProfile.authored} typed, ${learnedProfile.dismissed} dismissed, ${learnedProfile.historicalSamples} historical)`)
          ),
          toggle('personalization', personalization)
        ),
        h('div', { style: SETTINGS_STYLE.card, 'data-dsh-next-turn-onboarding': 'true' },
          h('div', { style: SETTINGS_STYLE.copy },
            h('div', { style: SETTINGS_STYLE.label }, labels.onboardingTitle),
            h('div', { style: SETTINGS_STYLE.desc }, labels.onboardingDesc),
            h('div', { style: SETTINGS_STYLE.lengthRow },
              [['length', [['short', labels.onboardShort], ['long', labels.onboardLong]]], ['stance', [['action', labels.onboardAction], ['discussion', labels.onboardDiscussion]]], ['technical', [['keep', labels.onboardKeep], ['plain', labels.onboardPlain]]]].map(([field, choices]) =>
                h('select', { key: field, value: onboarding[field], 'aria-label': labels[field === 'length' ? 'onboardLength' : field === 'stance' ? 'onboardStance' : 'onboardTechnical'], onChange: event => setOnboarding({ ...onboarding, [field]: event.target.value }), style: SETTINGS_STYLE.input },
                  choices.map(([value, text]) => h('option', { key: value, value }, text))))
            )
          ),
          h('button', { type: 'button', disabled: !personalization, 'data-dsh-next-turn-setting': 'applyOnboarding', style: SETTINGS_STYLE.reset(!personalization), onClick: () => setLearnedProfile(writePersonalization(applyOnboardingPreferences(learnedProfile, onboarding))) }, labels.onboardingApply)
        ),
        h('div', { style: SETTINGS_STYLE.card },
          h('div', { style: SETTINGS_STYLE.copy },
            h('div', { style: SETTINGS_STYLE.label }, labels.importTitle),
            h('div', { style: SETTINGS_STYLE.desc }, labels.importDesc),
            h('button', { type: 'button', disabled: !personalization || scanStatus === labels.scanning, 'data-dsh-next-turn-setting': 'scanHistory', style: SETTINGS_STYLE.reset(!personalization), onClick: () => { void scanHistory(); } }, scanStatus === labels.scanning ? labels.scanning : labels.scanHistory),
            scanStatus && scanStatus !== labels.scanning ? h('div', { role: 'status', style: SETTINGS_STYLE.desc }, scanStatus) : null
          ),
          h('input', { type: 'file', accept: '.json,application/json', disabled: !personalization, 'aria-label': labels.importFile, 'data-dsh-next-turn-setting': 'importBootstrap', onChange: event => { const file = event.target.files && event.target.files[0]; if (file) void file.text().then(text => { if (importHistoricalBootstrap(text)) setLearnedProfile(readPersonalization()); }); } })
        ),
        h('div', { style: SETTINGS_STYLE.footer },
          h('div', { style: SETTINGS_STYLE.desc }, busy ? labels.saving : labels.clearLearnedDesc),
          h('button', {
            type: 'button', disabled: learnedProfile.samples === 0 && learnedProfile.dismissed === 0,
            onClick: () => setLearnedProfile(clearPersonalization()),
            'data-dsh-next-turn-setting': 'clearLearned', style: SETTINGS_STYLE.reset(false),
          }, labels.clearLearned),
          h('button', {
            type: 'button', disabled, onClick: () => { void reset(); },
            'data-dsh-next-turn-setting': 'reset', style: SETTINGS_STYLE.reset(disabled),
          }, labels.reset)
        )
      );
    }

    /** Return only prose lines outside fenced and inline code, with code lines blanked. */
    function unfencedLines(raw) {
      const lines = [];
      let fenceChar = '';
      let fenceLen = 0;
      let inlineTicks = 0;
      for (const line of String(raw || '').split(/\r?\n/)) {
        if (!fenceChar && /^(?: {4}|\t)/.test(line)) { lines.push(''); continue; }
        const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
        if (marker) {
          const char = marker[1][0];
          const len = marker[1].length;
          const rest = line.slice(marker[0].length);
          if (!fenceChar) {
            // Backticks are forbidden in a backtick fence info string.
            if (!(char === '`' && rest.includes('`'))) {
              fenceChar = char; fenceLen = len; lines.push(''); continue;
            }
          }
          if (char === fenceChar && len >= fenceLen && /^[ \t]*$/.test(rest)) {
            fenceChar = ''; fenceLen = 0; lines.push(''); continue;
          }
        }
        if (fenceChar) { lines.push(''); continue; }
        const startedInsideInlineCode = inlineTicks > 0;
        for (let i = 0; i < line.length;) {
          if (line[i] !== '`') { i++; continue; }
          let run = 1;
          while (line[i + run] === '`') run++;
          if (inlineTicks === 0) { inlineTicks = run; }
          else if (run === inlineTicks) inlineTicks = 0;
          i += run;
        }
        // Balanced backticks later in a normal definition are content (for
        // example `.eimg` in a prediction), not an inline-code wrapper around
        // the whole line. Only a line that STARTED inside an unclosed
        // multi-line inline span is code.
        lines.push(startedInsideInlineCode ? '' : line);
      }
      return lines;
    }

    function extractPrediction(raw) {
      const lines = unfencedLines(raw);
      for (let i = lines.length - 1; i >= 0; i--) {
        const quotedList = lines[i].match(QUOTED_LIST_RE);
        if (quotedList) {
          return lines[i].replace(/^ {0,3}\[dsh-next-turn\]:[ \t]*#[ \t]*/i, '')
            .split(/\s*\u27c2\s*/u).map(part => part.trim().replace(/^"|"$/g, '').replace(KEY_PREFIX_RE, '').trim()).join(' \u27c2 ');
        }
        const link = lines[i].match(LINK_RE);
        if (link) {
          const candidate = link[1] ?? link[2] ?? link[3] ?? '';
          return candidate.replace(KEY_PREFIX_RE, '').trim();
        }
        const comment = lines[i].match(COMMENT_RE);
        if (comment) return comment[1].trim();
      }
      return '';
    }

    /**
     * Pure selector over ChatSnapshot. Returns a primitive encoding
     * "<assistant-node-key>\0<prediction>" for the latest settled assistant
     * step, or '' when there is none. Primitive output keeps useSyncExternalStore
     * snapshots referentially stable.
     */
    function encodeLatestPrediction(snapshot) {
      if (!snapshot || typeof snapshot !== 'object') return '';
      // Top-level snapshot is replaced per publication; snapshot.nodes is an
      // identity-stable live store and must NEVER be used as a cache key.
      if (predictionCache.has(snapshot)) return predictionCache.get(snapshot);
      const value = encodeLatestPredictionUncached(snapshot);
      predictionCache.set(snapshot, value);
      return value;
    }

    function encodeLatestPredictionUncached(snapshot) {
      if (!snapshot || !snapshot.nodes) return '';
      let best = null;
      let values;
      try {
        if (typeof snapshot.nodes.values !== 'function') return '';
        values = snapshot.nodes.values();
      } catch { return ''; }
      let iterable;
      try {
        if (!values || typeof values[Symbol.iterator] !== 'function') return '';
        iterable = values[Symbol.iterator]();
        for (;;) {
          const step = iterable.next();
          if (step.done) break;
          const node = step.value;
          if (!node || node.kind !== 'assistant-step' || !node.data) continue;
          const data = node.data;
          const numeric = value => { try { const n = Number(value); return Number.isFinite(n) ? n : null; } catch { return null; } };
          let score;
          if (node.anchorSeq !== undefined) {
            score = numeric(node.anchorSeq);
            if (score === null && typeof node.anchorSeq === 'symbol') continue;
          } else {
            score = null;
          }
          if (score === null) {
            const turn = numeric(data.turn);
            const step = numeric(data.step);
            if (turn === null || step === null) continue;
            score = turn * 10000 + step;
          }
          if (!best || score > best.score) best = { node, data, score };
        }
      } catch {
        return '';
      }
      if (!best || best.data.status !== 'settled') return '';
      const blocks = Array.isArray(best.data.blocks) ? best.data.blocks
        : (best.data.finalNode && Array.isArray(best.data.finalNode.blocks) ? best.data.finalNode.blocks : []);
      const raw = blocks.filter((b) => b && b.kind === 'text').map((b) => String(b.text || '')).join('\n');
      if (!raw || (!/\[dsh-next-turn\]/i.test(raw) && !raw.includes(MARKER))) return '';
      const candidates = cleanCandidates(extractPrediction(raw));
      if (!candidates.length) return '';
      const key = String(best.node.key || best.node.id || `${best.data.turn}:${best.data.step}`);
      return key + '\u0000' + candidates.join(CANDIDATE_UNIT);
    }

    function NextTurnGhost(props) {
      const { useChat, useInput, useSession, inputActions, useGhostSettings } = props;
      const encoded = useChat(encodeLatestPrediction);
      const draft = useInput((s) => s.draft);
      const phase = useInput((s) => s.phase);
      const attachmentIds = useInput((s) => s.attachmentIds);
      const running = useSession((s) => s.running);
      const ghostSettings = typeof useGhostSettings === 'function' ? useGhostSettings(value => value) : null;
      const preferences = ghostSettings && ghostSettings.value ? ghostSettings.value : {};
      const enabled = preferences.enabled !== false;
      const showKeyHint = preferences.showKeyHint !== false;
      const acceptKey = normalizeAcceptKey(preferences.acceptKey);
      const personalizationEnabled = preferences.personalization !== false;
      const [retiredKey, setRetiredKey] = useState(null);
      const [layout, setLayout] = useState(null);
      const [candidateIndex, setCandidateIndex] = useState(0);
      const anchorRef = useRef(null);
      const lastKeyRef = useRef(null);
      const composingUntilRef = useRef(0);
      const lastTypedRef = useRef('');
      const acceptedDraftRef = useRef('');

      let activeKey = '';
      let predictions = [];
      if (typeof encoded === 'string' && encoded) {
        const cut = encoded.indexOf('\u0000');
        if (cut > 0) {
          activeKey = encoded.slice(0, cut);
          const limit = clampLength(preferences.maxPredictionChars ?? 140);
          predictions = encoded.slice(cut + 1).split(CANDIDATE_UNIT)
            .map(text => cleanPrediction(text, limit)).filter(Boolean);
          if (preferences.actionableOnly === true) predictions = predictions.filter(isActionableCandidate);
          if (personalizationEnabled) predictions = rerankPredictions(predictions, readPersonalization());
        }
      }
      const candidateCount = predictions.length;
      const selectedIndex = candidateCount ? candidateIndex % candidateCount : 0;
      const prediction = predictions[selectedIndex] || '';

      const visible = ghostVisibility({
        prediction,
        enabled,
        activeKey,
        retiredKey,
        running,
        phase,
        draft,
        attachmentIds,
      });
      useEffect(() => { setCandidateIndex(0); }, [activeKey]);
      useEffect(() => {
        if (draft.trim()) {
          lastTypedRef.current = draft;
          if (acceptedDraftRef.current && draft.trim() !== acceptedDraftRef.current) acceptedDraftRef.current = '';
        } else if (!running) {
          lastTypedRef.current = '';
        }
      }, [draft, running]);
      useEffect(() => {
        if (!running || !lastTypedRef.current) return;
        const typed = lastTypedRef.current;
        lastTypedRef.current = '';
        if (acceptedDraftRef.current && typed.trim() === acceptedDraftRef.current) {
          acceptedDraftRef.current = '';
          return;
        }
        acceptedDraftRef.current = '';
        rememberAuthored(typed, predictions, personalizationEnabled);
      }, [running]);

      // Measure the actual editor line instead of assuming fixed CSS padding.
      // ResizeObserver/listeners replace a body-wide MutationObserver: no work
      // happens while streaming or typing, only when the composer geometry or
      // window can change. useLayoutEffect avoids a visible fallback jump.
      useIsoLayoutEffect(() => {
        if (!visible) {
          setLayout(previous => previous === null ? previous : null);
          return undefined;
        }
        const anchor = anchorRef.current;
        // Coordinates are local to the positioned overlay anchor that defines
        // our absolute containing block, not a possible slot wrapper in between.
        const host = anchor && (anchor.offsetParent || anchor.parentElement);
        const card = anchor && anchor.closest && anchor.closest('[data-composer-card]');
        if (!host || !card) return undefined;
        const placeholder = card.querySelector('[data-composer-placeholder]');
        if (!placeholder) return undefined;
        const editor = card.querySelector('[data-composer-input]') || card.querySelector('[contenteditable="true"]');
        let disposed = false;
        let frame = 0;
        const measure = () => {
          if (disposed) return;
          const next = layoutFromRects(host.getBoundingClientRect(), placeholder.getBoundingClientRect());
          if (!next) return;
          setLayout(previous => previous && Object.keys(next).every(key => previous[key] === next[key]) ? previous : next);
        };
        const schedule = () => {
          if (disposed || frame) return;
          frame = (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : setTimeout)(() => {
            frame = 0;
            measure();
          }, 16);
        };
        const previousVisibility = placeholder.style.visibility;
        placeholder.style.visibility = 'hidden';
        card.setAttribute('data-dsh-next-turn-active', 'true');
        measure();
        let observer = null;
        if (typeof ResizeObserver === 'function') {
          observer = new ResizeObserver(schedule);
          observer.observe(card);
          observer.observe(host);
          observer.observe(placeholder);
          if (editor) observer.observe(editor);
        }
        window.addEventListener('resize', schedule, { passive: true });
        if (window.visualViewport) window.visualViewport.addEventListener('resize', schedule, { passive: true });
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule, () => {});
        return () => {
          disposed = true;
          if (frame) {
            if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
            else clearTimeout(frame);
          }
          if (observer) observer.disconnect();
          window.removeEventListener('resize', schedule);
          if (window.visualViewport) window.visualViewport.removeEventListener('resize', schedule);
          placeholder.style.visibility = previousVisibility;
          card.removeAttribute('data-dsh-next-turn-active');
        };
      }, [visible, prediction]);

      // Entering a new turn retires the previous suggestion. Starting to type
      // does not: the draft merely covers it, and deleting the draft restores
      // the same suggestion until the turn is accepted or superseded.
      useEffect(() => {
        if (running && lastKeyRef.current && retiredKey !== lastKeyRef.current) setRetiredKey(lastKeyRef.current);
      }, [running, retiredKey]);

      const accept = () => {
        if (!visible || !inputActions) return false;
        try {
          const span = inputActions.captureInsertion();
          const ok = inputActions.insertText(prediction, span);
          if (ok) {
            acceptedDraftRef.current = prediction;
            rememberAcceptance(selectedIndex, predictions, personalizationEnabled);
          }
          return ok;
        } catch (error) {
          console.warn('[dsh-next-turn-ghost] composer insertion failed', error);
          return false;
        }
      };

      useEffect(() => {
        // Guard state belongs to this visible lifetime only. A composition can
        // end after typing made the ghost invisible and removed these listeners;
        // never let an old compositionstart poison a later empty-draft turn.
        composingUntilRef.current = 0;
        if (!visible || !inputActions) return undefined;
        const onCompositionStart = () => { composingUntilRef.current = Infinity; };
        const onCompositionEnd = () => { composingUntilRef.current = Date.now() + 80; };
        window.addEventListener('compositionstart', onCompositionStart, true);
        window.addEventListener('compositionend', onCompositionEnd, true);
        const onKeyDown = (event) => {
          if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.key === 'Process') return;
          if (Date.now() < composingUntilRef.current) return;
          const acceptEventKey = acceptKey === 'Right' ? 'ArrowRight' : 'Tab';
          const anchor = anchorRef.current;
          const card = anchor && anchor.closest && anchor.closest('[data-composer-card]');
          if (!card) return;
          const active = document.activeElement;
          if (!active || !(active === card || card.contains(active))) return;
          const editable = active.closest && active.closest('[contenteditable="true"]');
          if (!editable && active.getAttribute('contenteditable') !== 'true') return;
          if (editable && editable.hasAttribute('data-composer-composing')) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            rememberDismissal(personalizationEnabled);
            setRetiredKey(activeKey);
            return;
          }
          if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && candidateCount > 1
            && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
            event.preventDefault();
            event.stopPropagation();
            setCandidateIndex(index => (index + (event.key === 'ArrowDown' ? 1 : candidateCount - 1)) % candidateCount);
            return;
          }
          if (event.key !== acceptEventKey || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
          try {
            const span = inputActions.captureInsertion();
            const ok = inputActions.insertText(prediction, span);
            if (!ok) return;
            event.preventDefault();
            event.stopPropagation();
            acceptedDraftRef.current = prediction;
            rememberAcceptance(selectedIndex, predictions, personalizationEnabled);
          } catch (error) {
            console.warn('[dsh-next-turn-ghost] composer insertion failed', error);
          }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => {
          composingUntilRef.current = 0;
          window.removeEventListener('compositionstart', onCompositionStart, true);
          window.removeEventListener('compositionend', onCompositionEnd, true);
          window.removeEventListener('keydown', onKeyDown, true);
        };
      }, [visible, prediction, activeKey, acceptKey, candidateCount, inputActions, selectedIndex, personalizationEnabled]);

      if (!visible) return null;
      const locale = uiLocale();
      const labels = composerLabels(locale, acceptKey);
      const box = layout || FALLBACK_LAYOUT;
      return h(React.Fragment, null,
        h('span', {
          ref: anchorRef,
          'data-dsh-next-turn-ghost': 'true',
          'aria-hidden': 'true',
          style: {
            position: 'absolute', top: box.top, left: box.left,
            width: box.width === null ? undefined : box.width,
            right: box.width === null ? 86 : undefined,
            height: box.height, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            fontFamily: 'inherit', fontSize: 'inherit', lineHeight: 'inherit', fontWeight: 'inherit',
            color: 'var(--dsw-alias-label-caption, #81858c)', opacity: 'var(--dsh-next-turn-opacity, 0.78)',
            pointerEvents: 'none', userSelect: 'none', zIndex: 5,
          },
        }, prediction),
        h('span', {
          role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true', 'data-dsh-next-turn-live': 'true',
          style: { position: 'absolute', width: '1px', height: '1px', padding: 0, margin: '-1px', overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0 },
        }, ghostAnnouncement(locale, prediction, acceptKey, selectedIndex, candidateCount)),
        box.showBadge && showKeyHint ? h('button', {
          type: 'button',
          tabIndex: -1,
          'data-dsh-next-turn-badge': 'true',
          'aria-label': labels.accept,
          title: labels.title,
          onMouseDown: (event) => event.preventDefault(),
          onClick: (event) => { event.preventDefault(); event.stopPropagation(); accept(); },
          style: {
            position: 'absolute', top: box.badgeTop, right: '12px', zIndex: 6,
            display: 'inline-flex', alignItems: 'center', height: '20px', padding: '0 5px',
            border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.35))', borderRadius: '5px',
            background: 'transparent', color: 'var(--dsw-alias-label-caption, #81858c)',
            fontFamily: 'inherit', fontSize: '11px', lineHeight: '16px', cursor: 'pointer', opacity: 0.82,
          },
        }, candidateCount > 1 ? `${selectedIndex + 1}/${candidateCount} ${labels.badge}` : labels.badge) : null
      );
    }

    return {
      inject: ['slots', 'configForms'],
      apply(ctx) {
        const form = ctx.configForms.get(SETTINGS_NAMESPACE);
        ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
          name: 'conversation.input.overlay',
          id: 'next-turn-ghost',
          order: 80,
          inject: () => ({ hooks: { ghostSettings: form } }),
        }, NextTurnGhost));
        ctx.effect(() => ctx.configForms.whileServed([SETTINGS_NAMESPACE], () => ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: SETTINGS_NAMESPACE,
          order: 120,
          label: () => 'Next-Turn Ghost',
          inject: () => ({
            hooks: { ghostSettings: form },
            setGhostField: (field, value) => form.set(field, value),
            resetGhostSettings: () => Promise.all([
              form.unset('enabled'),
              form.unset('maxPredictionChars'),
              form.unset('showKeyHint'),
              form.unset('acceptKey'),
              form.unset('actionableOnly'),
              form.unset('personalization'),
            ]).then(results => results.every(Boolean)),
          }),
        }, NextTurnSettings))));
      },
      // Pure helpers exposed for offline tests; not used by the slot runtime.
      __nextTurnTest: { encodeLatestPrediction, cleanPrediction, cleanCandidates, isLowInformationCandidate, isActionableCandidate, ghostVisibility, composerLabels, settingsLabels, clampLength, normalizeAcceptKey, ghostAnnouncement, extractPrediction, layoutFromRects, NextTurnGhost, NextTurnSettings, PERSONALIZATION_KEY, candidateFeatures, updatePreferenceProfile, normalizePersonalization, rerankPredictions, describePersonalization, readPersonalization, clearPersonalization, applyOnboardingPreferences, applyHistoricalBootstrap, importHistoricalBootstrap },
    };
  },
});
