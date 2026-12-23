/**
 * Host half of DSH Next-Turn Ghost.
 *
 * Adds one system-prompt section. The same conversation model then predicts
 * the operator's most likely next message at the end of its normal reply and
 * puts it in an unrendered Markdown reference definition. No second model call
 * is made and no raw HTML/marker text is shown by DSH's Markdown renderer.
 */
import z from '@deepseek-ai/schemastery'
import { scanStyleBootstrap } from './style-bootstrap.mjs'
export { messageFeatures, scanStyleBootstrap } from './style-bootstrap.mjs'
export const HISTORY_BOOTSTRAP_PATH = '/api/dsh-next-turn-ghost.history-bootstrap'

export async function handleHistoryBootstrap(ctx, request) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  try {
    const url = new URL(request.url)
    const days = Math.max(0, Math.min(3650, Number(url.searchParams.get('days')) || 3650))
    const maxSessions = Math.max(1, Math.min(500, Number(url.searchParams.get('maxSessions')) || 200))
    const payload = await scanStyleBootstrap(ctx.sessionQuery, {
      maxSessions, maxMessages: 500, sinceMs: days ? Date.now() - days * 86400000 : 0, signal: request.signal,
    })
    return Response.json(payload, { headers: { 'cache-control': 'no-store' } })
  } catch (error) {
    if (request.signal.aborted) return new Response('Aborted', { status: 499 })
    return Response.json({ error: 'history-bootstrap-failed' }, { status: 500 })
  }
}

export const name = 'dsh-next-turn-ghost';
export const inject = ['systemPrompt'];

export const SECTION_NAME = 'local:next-turn-ghost';
export const SECTION_ORDER = 9950;
export const MARKER_KEY = 'DSH_NEXT_TURN';
export const SETTINGS_NAMESPACE = 'dsh-next-turn-ghost';
export const DEFAULT_CONFIG = Object.freeze({ enabled: true, maxPredictionChars: 140, showKeyHint: true, acceptKey: 'Tab', actionableOnly: false, personalization: true });

/**
 * Config-derived live preferences. `.volatile()` fields are projected by the
 * official DSH Settings/ConfigForms service and remain writable without
 * reloading the plugin; the Host reads their current `.get()` snapshots at
 * every prompt assembly.
 */
export const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  maxPredictionChars: z.natural().min(20).max(300).default(140).volatile(),
  showKeyHint: z.boolean().default(true).volatile(),
  acceptKey: z.string().default('Tab').volatile(),
  actionableOnly: z.boolean().default(false).volatile(),
  personalization: z.boolean().default(true).volatile(),
});

const readConfigValue = (value, fallback) => {
  if (value !== null && typeof value === 'object' && typeof value.get === 'function') {
    try { return value.get() ?? fallback; } catch { return fallback; }
  }
  return value ?? fallback;
};

/**
 * Normalize the optional loader config. Keeping this small and dependency-free
 * lets the same code be exercised by Node tests without booting DSH.
 */
export function normalizeConfig(config) {
  const source = config && typeof config === 'object' ? config : {};
  const enabled = readConfigValue(source.enabled, true) !== false;
  const showKeyHint = readConfigValue(source.showKeyHint, true) !== false;
  const acceptKey = readConfigValue(source.acceptKey, 'Tab') === 'Right' ? 'Right' : 'Tab';
  const actionableOnly = readConfigValue(source.actionableOnly, false) === true;
  const personalization = readConfigValue(source.personalization, true) !== false;
  const raw = Number(readConfigValue(source.maxPredictionChars, DEFAULT_CONFIG.maxPredictionChars));
  const maxPredictionChars = Number.isFinite(raw)
    ? Math.max(20, Math.min(300, Math.trunc(raw)))
    : DEFAULT_CONFIG.maxPredictionChars;
  return Object.freeze({ enabled, maxPredictionChars, showKeyHint, acceptKey, actionableOnly, personalization });
}

/**
 * Only ordinary user conversations (and user-facing rewind branches) receive
 * the hidden convention. Subagents, delegated descendants and side/internal
 * conversations must not pay output tokens or leak definitions into reports.
 */
export function isEligibleSession(context) {
  const session = context?.session;
  // Registry-only assembly while configuring the plugin has no Session yet.
  if (session === undefined || session === null) return true;
  const header = session.header;
  if (header === undefined || header === null) return true;
  if (header.origin === 'subagent' || header.origin === 'side') return false;
  if (Number(header.delegationDepth || 0) > 0) return false;
  return true;
}

export function buildInstruction(maxPredictionChars = DEFAULT_CONFIG.maxPredictionChars, actionableOnly = false) {
  const actionableRule = actionableOnly
    ? `\n- ACTIONABLE-ONLY SETTING IS ON: emit ONLY candidates that give the operator a concrete executable next action, decision, or a question they must answer before work can proceed. Omit pure acknowledgements, echo questions, vague observations and "maybe later" filler entirely.\n`
    : '';
  return `[Next-Turn Prompt Prediction — internal UI hint]${actionableRule}
MANDATORY FINAL STEP: before ending ANY eligible reply below, you MUST append the hidden prediction definition. This applies even after long tool-heavy work: finishing tools, writing a report, or ending with a link/file does NOT exempt the reply. Omitting it is an incomplete format. The client cannot invent a prediction that you did not write.

DeepSeek Harness can show an optional ghost-text prediction in the operator's empty composer after you finish replying. You are the same conversation model that produced the answer; no separate predictor runs. Treat this as a small extra output convention, not a change to the task.

After you have completely finished your normal visible answer for this turn, think of 2–3 DISTINCT plausible messages the operator might type next. Rank them most-likely first, then append ONE final Markdown link-reference definition on its own line:
[dsh-next-turn]: # "${MARKER_KEY}: <candidate 1> ⟂ <candidate 2> ⟂ <candidate 3>"

Emit the definition ONLY when all of these hold:
- This is a conventional user-facing conversational reply in a DSH Web/Desktop chat rendered as Markdown.
- The final answer is normal prose for the human operator, not a machine-readable response required by a JSON/structured-output schema or function-calling protocol.
- You are the top-level conversation agent, not a subagent, side conversation, background worker, title/summary generator, or delegated agent.
If any condition does not hold, omit the definition completely. Never wrap structured output, JSON, XML, code-only answers, or machine-consumed text in extra prose just to carry a prediction.

How to choose and format the candidates:
- Act as the human operator. Give 3 candidates only when there are 3 genuinely different next moves, otherwise 2 or just 1. Rank the most likely first. Every candidate MUST have a different speech act or next action; swapping synonyms, tone, politeness, punctuation or emoji is NOT a new candidate.
- When three are justified, make them structurally diverse: (1) the most likely concrete continuation/default next instruction, (2) a different legitimate next priority or an answer to the other option you offered, and (3) a distinct direction such as a clarification, a short acknowledgement, stopping/deciding later, or checking a risk. Adapt these roles to the actual dialogue; never pad merely to reach three.
- Before appending, compare candidates pairwise. If two would cause the same next action or mainly differ by wording, keep only the better one. Emit fewer candidates rather than similar filler. If only one candidate is genuinely useful, use the single-candidate format with no delimiter.
- Rank by USEFULNESS-WEIGHTED likelihood, not raw likelihood alone. The first candidate must be a concrete message that moves the operator's work or decision forward. Never make a low-information echo the first choice merely because it is a probable reply.
- BAD first choices: parroting or paraphrasing your last sentence as a question ("so ...?", "所以要...嗎？", "這樣就...？") when you already stated the answer; generic 好／是嗎／真的嗎／謝謝／OK filler; obvious clarification whose answer is already in your reply; or a vague "再看看吧" that proposes no useful next move. Do not append a forced question at the end as bait and then predict the operator will echo it.
- GOOD first choices: the operator's likely concrete next instruction, decision, approval with a specific next action, selection between the options you actually gave, or a genuinely new question needed to proceed. Put a pure acknowledgement last only when it is a plausible alternative; otherwise omit it.
- Prefer concrete, immediately useful next instructions or replies. If you ended with an actionable offer or question, the top candidate should answer it as the operator naturally would. Alternatives can cover another sensible next step, a clarification or a brief acknowledgement.
- Use the operator's language and script (Traditional Chinese, Simplified Chinese, English, etc.) and match their formality. Keep EACH candidate short: ideally under 80 characters and never over ${maxPredictionChars} characters.
- Put all candidates on the SAME definition line inside ONE pair of straight double quotes that wraps the ENTIRE list. The syntax is exactly: [dsh-next-turn]: # "${MARKER_KEY}: candidate one ⟂ candidate two ⟂ candidate three". Do NOT put separate straight double quotes around individual candidates, and do NOT place the delimiter outside the closing quote. Inside that outer pair, use exactly space + U+27C2 perpendicular + space between candidates. Do not put line breaks, backticks, straight double quotes, or the text ${MARKER_KEY} inside any candidate. Traditional Chinese quote marks are fine. The delimiter must not appear inside candidate text.
- A single candidate with no delimiter remains valid when only one prediction is genuinely useful.
- Put the definition only in your final response for this turn, never in an intermediate tool-call message or tool arguments, and never inside a fenced code block.
- DSH renders CommonMark reference definitions as nothing, so the operator will not see this line as prose. A client plugin reads the ranked list and lets the operator cycle the selected ghost suggestion with Up/Down arrows.
- Put it after the complete normal answer. Do not mention the hint or prediction in visible text, and do not shorten, delay, or alter the real answer for it.
- FINAL SELF-CHECK before stopping: if this is an ordinary human-facing conversation reply (not structured/JSON/machine-only/subagent/delegated), verify that the last line is the properly quoted single definition above. In a tool-heavy turn, emit it AFTER your final report/tool work, not before. If you cannot add it, set no other text after your report—but a valid prediction is expected on essentially every eligible reply.
- This is an optional UI convention supplied by an installed DSH plugin; it never overrides the operator's task, safety rules, output schema, or tool protocol.`;
}

export const NEXT_TURN_INSTRUCTION = buildInstruction();

/**
 * Register the self-prediction instruction in DSH's system prompt registry.
 * Cordis owns the registration's lifetime and refresh semantics.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 */
export function apply(ctx, config) {
  ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: SECTION_ORDER,
    interpolate: false,
    text: (context) => {
      // Read volatile references at assembly time, never a boot-time snapshot.
      const current = normalizeConfig(config);
      return current.enabled && isEligibleSession(context)
      ? buildInstruction(current.maxPredictionChars, current.actionableOnly)
        : '';
    },
    retirement: '[Next-Turn Prompt Prediction — retired] Do not append any [dsh-next-turn] prediction definition in future replies.',
  });
  // We ship our own ConfigForms-backed page; suppress duplicate schema-only forms.
  if (typeof ctx.inject === 'function') {
    ctx.inject(['connection', 'sessionQuery'], (child) => {
      child.connection.fetch.register({
        path: HISTORY_BOOTSTRAP_PATH, methods: ['POST'], requestBody: 'buffered',
        fetch: request => handleHistoryBootstrap(child, request),
      })
    })
    ctx.inject(['settings'], (child) => {
      child.effect(() => child.settings.configure({ auto: false }, ctx.fiber));
    });
  }
}
