// Pure helpers (no Forge imports) so they can be unit-tested with `node --test`.

const ID_REFS = /\s*\((?:\s*(?:see\s+)?[CLP]\d+\s*,?\s*)+\)|\s*\[(?:\s*[CLP]\d+\s*,?\s*)+\]/g;
const DECISION_WORDS = /\b(decided|decision|agreed|we will|we'll|going with|won't|will not|approved|chose|settled on|final call)\b/i;
const MAX_ITEMS = 5;

/** Removes stray source ids like "(C8)" or "(C4, L2)" from text fields. */
export function cleanIds(v) {
  if (typeof v === 'string') return v.replace(ID_REFS, '').trim();
  if (Array.isArray(v)) return v.map(cleanIds);
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'sources' ? x : cleanIds(x)]));
  return v;
}

// A bare id after a preposition, e.g. "document it in P1" or "see C3".
const BARE_REF = /\b(in|see|per|from|on|to|into|under|at|by)\s+([CLP]\d+)\b/gi;

function readableRef(id, src) {
  if (id.startsWith('C')) return src.label.replace(/^Comment by (.+)$/, "$1's comment");
  if (id.startsWith('L')) return src.label.split(':')[0];
  return `the "${src.label}" page`;
}

/** Replaces bare source ids the model left in prose with readable names. Unknown ids are left alone. */
export function nameIds(v, sources = {}) {
  if (typeof v === 'string') return v.replace(BARE_REF, (m, word, id) => (sources[id] ? `${word} ${readableRef(id, sources[id])}` : m));
  if (Array.isArray(v)) return v.map((x) => nameIds(x, sources));
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'sources' ? x : nameIds(x, sources)]));
  return v;
}

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const ids = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && /^[CLP]\d+$/.test(x)) : []);
const items = (v) => (Array.isArray(v) ? v : []).slice(0, MAX_ITEMS);

/**
 * Coerces an LLM reply into the exact brief shape the UI expects, dropping anything malformed,
 * so a surprising model output can never crash the panel or the Rovo answer.
 */
export function normalizeBrief(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const entries = (list) =>
    items(list)
      .map((d) => (typeof d === 'string' ? { text: d, sources: [] } : { text: str(d?.text), sources: ids(d?.sources) }))
      .filter((d) => d.text);
  return {
    tldr: str(b.tldr),
    currentState: str(b.currentState),
    decisions: entries(b.decisions),
    openQuestions: entries(b.openQuestions),
    whoToAsk: items(b.whoToAsk)
      .map((p) => ({ name: str(p?.name), why: str(p?.why), sources: ids(p?.sources) }))
      .filter((p) => p.name),
    nextSteps: items(b.nextSteps).map(str).filter(Boolean),
  };
}

/** Extracts the first JSON object from a model reply. */
export function parseJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('No JSON in LLM reply');
  return JSON.parse(text.slice(start, end + 1));
}

/**
 * A comment may start with a speaker tag such as "[Priya Natarajan, Payments lead]" (notes pasted from a meeting).
 * Only the "[Name, role]" form counts, so "[WIP] fix tests" is not mistaken for an author.
 */
export function speakerFromTag(body = '') {
  const m = body.match(/^\[([A-Z][\w.'-]*(?: [A-Z][\w.'-]*){0,3}), [^\]\n]{1,60}\]/);
  return m ? m[1] : undefined;
}

/** Rule-based brief: always works, used when the LLM is unavailable. */
export function fallbackBrief(ctx) {
  const firstLine = (s) => s.split('\n')[0].slice(0, 200);
  const decisions = ctx.comments
    .filter((c) => DECISION_WORDS.test(c.body))
    .slice(-MAX_ITEMS)
    .map((c) => ({ text: `${c.author}: ${firstLine(c.body)}`, sources: [c.id] }));
  const openQuestions = ctx.comments
    .slice(-10)
    .filter((c) => c.body.includes('?'))
    .slice(-MAX_ITEMS)
    .map((c) => ({ text: `${c.author}: ${c.body.split('\n').find((l) => l.includes('?')).slice(0, 200)}`, sources: [c.id] }));
  const counts = {};
  ctx.comments.forEach((c) => (counts[c.author] = (counts[c.author] || 0) + 1));
  const whoToAsk = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, n]) => ({
      name,
      why: `${n} comment${n > 1 ? 's' : ''} on this issue`,
      sources: ctx.comments.filter((c) => c.author === name).map((c) => c.id).slice(-3),
    }));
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

/** Markdown rendering for Rovo and for plain-text consumers. */
export function briefToMarkdown(rec) {
  const b = rec.brief;
  const cite = (sourceIds = []) => {
    const links = [...new Map(sourceIds.map((id) => rec.sources[id]).filter(Boolean).map((s) => [s.url, s])).values()];
    return links.length ? ` (${links.map((s) => `[${s.label}](${s.url})`).join(', ')})` : '';
  };
  const list = (xs, fn) => (xs?.length ? xs.map(fn).join('\n') : '- None found');
  return [
    `**${rec.issueKey} handoff brief** (${rec.mode === 'ai' ? 'AI' : 'basic'}, ${rec.generatedAt.slice(0, 16).replace('T', ' ')} UTC)`,
    '',
    `**TL;DR:** ${b.tldr || '-'}`,
    `**Where it stands:** ${b.currentState || '-'}`,
    '',
    '**Decisions made**',
    list(b.decisions, (d) => `- ${d.text}${cite(d.sources)}`),
    '',
    '**Open questions**',
    list(b.openQuestions, (q) => `- ${q.text}${cite(q.sources)}`),
    '',
    '**Who to ask**',
    list(b.whoToAsk, (p) => `- ${p.name}: ${p.why}${cite(p.sources)}`),
    '',
    '**Suggested next steps**',
    list(b.nextSteps, (s) => `- ${s}`),
  ].join('\n');
}

const text = (t, marks) => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });

/** ADF body for the @mention comment. Never emits empty text nodes, which Jira rejects. */
export function mentionCommentAdf(rec) {
  const b = rec.brief;
  const counts = [
    `${b.decisions.length} decisions`,
    `${b.openQuestions.length} open questions`,
    `${b.whoToAsk.length} people to ask`,
  ].join(' · ');
  const open = b.openQuestions.slice(0, 3).filter((q) => q.text);
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'mention', attrs: { id: rec.assigneeId } }, text(' you just picked up this issue. Here is where it stands:')],
      },
      ...(b.tldr ? [{ type: 'paragraph', content: [text(b.tldr, [{ type: 'strong' }])] }] : []),
      ...(open.length
        ? [
            { type: 'paragraph', content: [text('Still open:')] },
            {
              type: 'bulletList',
              content: open.map((q) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [text(q.text)] }] })),
            },
          ]
        : []),
      { type: 'paragraph', content: [text(`${counts}, with sources: open the Handoff brief panel on this issue.`, [{ type: 'em' }])] },
    ],
  };
}
