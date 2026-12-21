// Host-side opt-in scanner over the official sessionQuery service.
// Returns numeric aggregates only; raw message text never enters the output.
const FEATURES = ['concise', 'action', 'question', 'technical'];
const ACTIONS = /^(?:请|請|幫我|帮我|先|下一步|那就|继续|繼續|開始|开始|跑|修|改|写|寫|做|测|測|查|看|读|讀|更新|安装|安裝|部署|验证|驗證|确认|確認|执行|執行|create|run|fix|write|test|check|update|build|deploy|show|read|review|try)/iu;

export function messageFeatures(text) {
  const s = String(text || '').trim();
  const n = Array.from(s).length;
  const technicalChars = (s.match(/[A-Za-z0-9_`./\\:[\]{}()<>+*=#-]/g) || []).length;
  return {
    concise: Math.max(-1, Math.min(1, (100 - n) / 100)),
    action: ACTIONS.test(s) ? 1 : 0,
    question: /[?？]\s*$/u.test(s) ? 1 : 0,
    technical: n ? Math.min(1, technicalChars / n) : 0,
  };
}

export async function scanStyleBootstrap(query, { maxSessions = 200, maxMessages = 500, sinceMs = 0, signal } = {}) {
  if (!query || typeof query.listSessions !== 'function' || typeof query.readSession !== 'function') throw new TypeError('sessionQuery service required');
  const records = await query.listSessions();
  const stats = { scanned: 0, skippedOrigin: 0, skippedError: 0, messages: 0, skippedShort: 0, skippedLong: 0, eligibleSessions: 0 };
  const sums = Object.fromEntries(FEATURES.map(k => [k, 0]));
  let used = 0;
  for (const record of Array.isArray(records) ? records.slice(0, maxSessions) : []) {
    if (signal && signal.aborted) throw signal.reason || new Error('aborted');
    const h = (record && record.header) || {};
    if (h.origin === 'subagent' || h.origin === 'side' || Number(h.delegationDepth || 0) > 0) { stats.skippedOrigin++; continue; }
    if (!h.id) continue;
    let snap;
    try { snap = await query.readSession(h.id); stats.scanned++; } catch { stats.skippedError++; continue; }
    let contributed = false;
    for (const ev of snap.events || []) {
      if (used >= maxMessages) break;
      if (!ev || ev.type !== 'user/message' || (sinceMs && Number(ev.time) < sinceMs)) continue;
      const parts = ev.data && Array.isArray(ev.data.content) ? ev.data.content : [];
      const text = parts.filter(p => p && p.type === 'text' && typeof p.text === 'string').map(p => p.text).join('\n').trim();
      if (!text) continue;
      if (text.length < 2) { stats.skippedShort++; continue; }
      if (text.length > 4000) { stats.skippedLong++; continue; }
      if (/^(?:Agent\b.*\bsent a message:|<(?:system|runtime|tool)[-_])/i.test(text)) { stats.skippedOrigin++; continue; }
      const f = messageFeatures(text);
      for (const k of FEATURES) sums[k] += f[k];
      used++; contributed = true;
    }
    if (contributed) stats.eligibleSessions++;
  }
  stats.messages = used;
  const mean = Object.fromEntries(FEATURES.map(k => [k, used ? Number((sums[k] / used).toFixed(6)) : 0]));
  return { version: 1, kind: 'dsh-next-turn-style-bootstrap', messageCount: used, createdAt: Date.now(), stats, mean };
}
