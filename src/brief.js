import { chat, list } from '@forge/llm';
import { kvs } from '@forge/kvs';
import { collectContext, sourceIndex } from './context';
import { cleanIds, nameIds, normalizeBrief, parseJson, fallbackBrief } from './shape';

export { briefToMarkdown } from './shape';

let cachedModel;
async function pickModel() {
  if (cachedModel) return cachedModel;
  const { models = [] } = await list();
  const active = models.filter((m) => m.status === 'active').map((m) => m.model);
  cachedModel = active.find((m) => /sonnet/i.test(m)) || active.find((m) => /claude/i.test(m)) || active[0];
  if (!cachedModel) throw new Error('No active Forge LLM model');
  return cachedModel;
}

function contextForPrompt(ctx, newOwner) {
  const i = ctx.issue;
  const lines = [
    `ISSUE ${i.key}: ${i.summary}`,
    `Status: ${i.status} | Priority: ${i.priority} | Reporter: ${i.reporter} | New owner: ${newOwner || i.assignee}`,
    `Labels: ${i.labels.join(', ') || 'none'}`,
    `Description:\n${i.description || '(none)'}`,
    '',
    'HISTORY (oldest first):',
    ...ctx.history.map((h) => `- ${h.at.slice(0, 10)} ${h.who}: ${h.field} "${h.from || '-'}" -> "${h.to || '-'}"`),
    '',
    'COMMENTS (oldest first):',
    ...ctx.comments.map((c) => `[${c.id}] ${c.created.slice(0, 10)} ${c.author}: ${c.body}`),
    '',
    'LINKED ISSUES:',
    ...ctx.links.map((l) => `[${l.id}] ${l.relation} ${l.key} (${l.status}): ${l.summary}`),
    '',
    'CONFLUENCE PAGES:',
    ...ctx.pages.map((p) => `[${p.id}] "${p.title}"\n${p.text}`),
  ];
  return lines.join('\n');
}

const SYSTEM = `You write handoff briefs for engineers who just inherited a Jira issue.
Use ONLY the provided context. Never invent facts, people or decisions.
Put source ids (C1, L2, P1) ONLY in the "sources" arrays, never inside any text field.
Be concise and concrete. Use people's names, not ids.
Refer to people by name only; never guess their pronouns (no he/she/his/her).
Reply with JSON only, no prose, matching exactly:
{"tldr": string (max 2 sentences),
 "currentState": string (1 sentence: where things stand right now),
 "decisions": [{"text": string, "sources": [string]}],
 "openQuestions": [{"text": string, "sources": [string]}],
 "whoToAsk": [{"name": string, "why": string (max 20 words), "sources": [string]}],
 "nextSteps": [string]}
Use empty arrays when there is nothing to report. Max 5 items per list.`;

function replyText(res) {
  const content = res?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  return (content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
}

async function llmBrief(ctx, newOwner) {
  const res = await chat({
    model: await pickModel(),
    messages: [
      { role: 'system', content: [{ type: 'text', text: SYSTEM }] },
      { role: 'user', content: [{ type: 'text', text: contextForPrompt(ctx, newOwner) }] },
    ],
    temperature: 0.2,
    max_completion_tokens: 1200,
  });
  return normalizeBrief(cleanIds(parseJson(replyText(res))));
}

/**
 * Builds a brief for an issue, stores it, and returns it.
 * mode: 'ai' when Forge LLM produced it, 'basic' when the rule-based fallback did.
 */
export async function buildBrief(issueKey, { newOwner, trigger = 'manual' } = {}) {
  const t0 = Date.now();
  const ctx = await collectContext(issueKey);
  const tCtx = Date.now() - t0;
  let brief;
  let mode = 'ai';
  let error;
  try {
    brief = await llmBrief(ctx, newOwner);
  } catch (e) {
    console.error('LLM brief failed, using fallback', e);
    brief = fallbackBrief(ctx);
    mode = 'basic';
    error = String(e.message || e).slice(0, 200);
  }
  const sources = sourceIndex(ctx);
  const record = {
    issueKey,
    brief: nameIds(brief, sources),
    mode,
    error,
    trigger,
    newOwner: newOwner || ctx.issue.assignee,
    assigneeId: ctx.issue.assigneeId,
    generatedAt: new Date().toISOString(),
    sources,
    stats: {
      comments: ctx.comments.length,
      pages: ctx.pages.length,
      links: ctx.links.length,
      changes: ctx.history.length,
    },
  };
  await kvs.set(`brief:${issueKey}`, record);
  console.log(`brief ${issueKey} trigger=${trigger} mode=${mode} context=${tCtx}ms total=${Date.now() - t0}ms stats=${JSON.stringify(record.stats)}${error ? ` error=${error}` : ''}`);
  return record;
}

export async function getBrief(issueKey) {
  return (await kvs.get(`brief:${issueKey}`)) || null;
}
