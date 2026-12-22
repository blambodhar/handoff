import { chat, list } from '@forge/llm';
import { kvs } from '@forge/kvs';
import { collectContext, sourceIndex } from './context';

const DECISION_WORDS = /\b(decided|decision|agreed|we will|we'll|going with|won't|will not|approved|chose|settled on|final call)\b/i;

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
Reply with JSON only, no prose, matching exactly:
{"tldr": string (max 2 sentences),
 "currentState": string (1 sentence: where things stand right now),
 "decisions": [{"text": string, "sources": [string]}],
 "openQuestions": [{"text": string, "sources": [string]}],
 "whoToAsk": [{"name": string, "why": string (max 20 words), "sources": [string]}],
 "nextSteps": [string]}
Use empty arrays when there is nothing to report. Max 5 items per list.`;

function parseJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < 0) throw new Error('No JSON in LLM reply');
  return JSON.parse(text.slice(start, end + 1));
}

function replyText(res) {
  const content = res?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  return (content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
}

const ID_REFS = /\s*\((?:\s*(?:see\s+)?[CLP]\d+\s*,?\s*)+\)|\s*\[(?:\s*[CLP]\d+\s*,?\s*)+\]/g;

/** Removes stray source ids like "(C8)" or "(C4, L2)" from text fields. */
export function cleanIds(v) {
  if (typeof v === 'string') return v.replace(ID_REFS, '').trim();
  if (Array.isArray(v)) return v.map(cleanIds);
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'sources' ? x : cleanIds(x)]));
  return v;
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
  return cleanIds(parseJson(replyText(res)));
}

/** Rule-based brief: always works, used when the LLM is unavailable. */
export function fallbackBrief(ctx) {
  const decisions = ctx.comments
    .filter((c) => DECISION_WORDS.test(c.body))
    .slice(-5)
    .map((c) => ({ text: `${c.author}: ${c.body.split('\n')[0].slice(0, 200)}`, sources: [c.id] }));
  const openQuestions = ctx.comments
    .slice(-10)
    .filter((c) => c.body.includes('?'))
    .slice(-5)
    .map((c) => ({ text: `${c.author}: ${c.body.split('\n').find((l) => l.includes('?')).slice(0, 200)}`, sources: [c.id] }));
  const counts = {};
  ctx.comments.forEach((c) => (counts[c.author] = (counts[c.author] || 0) + 1));
  const whoToAsk = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, n]) => ({ name, why: `${n} comment${n > 1 ? 's' : ''} on this issue` }));
  const last = ctx.comments[ctx.comments.length - 1];
  return {
    tldr: `${ctx.issue.summary} (${ctx.issue.status}).`,
    currentState: last ? `Last update from ${last.author} on ${last.created.slice(0, 10)}.` : 'No discussion yet.',
    decisions,
    openQuestions,
    whoToAsk,
    nextSteps: [],
  };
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
  const record = {
    issueKey,
    brief,
    mode,
    error,
    trigger,
    newOwner: newOwner || ctx.issue.assignee,
    assigneeId: ctx.issue.assigneeId,
    generatedAt: new Date().toISOString(),
    sources: sourceIndex(ctx),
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

/** Markdown rendering for Rovo and for plain-text consumers. */
export function briefToMarkdown(rec) {
  const b = rec.brief;
  const cite = (ids = []) =>
    ids
      .map((id) => rec.sources[id])
      .filter(Boolean)
      .map((s) => `[${s.label}](${s.url})`)
      .join(', ');
  const list = (items, fn) => (items?.length ? items.map(fn).join('\n') : '- None found');
  return [
    `**${rec.issueKey} handoff brief** (${rec.mode === 'ai' ? 'AI' : 'basic'}, ${rec.generatedAt.slice(0, 16).replace('T', ' ')} UTC)`,
    '',
    `**TL;DR:** ${b.tldr}`,
    `**Where it stands:** ${b.currentState}`,
    '',
    '**Decisions made**',
    list(b.decisions, (d) => `- ${d.text}${d.sources?.length ? ` (${cite(d.sources)})` : ''}`),
    '',
    '**Open questions**',
    list(b.openQuestions, (q) => `- ${q.text}${q.sources?.length ? ` (${cite(q.sources)})` : ''}`),
    '',
    '**Who to ask**',
    list(b.whoToAsk, (p) => `- ${p.name}: ${p.why}`),
    '',
    '**Suggested next steps**',
    list(b.nextSteps, (s) => `- ${s}`),
  ].join('\n');
}
