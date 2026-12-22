import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanIds,
  nameIds,
  normalizeBrief,
  parseJson,
  speakerFromTag,
  fallbackBrief,
  briefToMarkdown,
  mentionCommentAdf,
} from '../src/shape.js';

const ctx = {
  issue: { key: 'PAY-1', summary: 'Retry failed card payments', status: 'In Progress' },
  comments: [
    { id: 'C1', author: 'Priya', created: '2026-12-01T10:00', body: 'We agreed to use exponential backoff.' },
    { id: 'C2', author: 'Sam', created: '2026-12-02T10:00', body: 'Should retries apply to 3DS?' },
    { id: 'C3', author: 'Priya', created: '2026-12-03T10:00', body: 'Waiting on fraud review.' },
  ],
};

test('cleanIds strips stray source ids from text but keeps sources arrays', () => {
  const out = cleanIds({ tldr: 'Out for 3 weeks (C8).', decisions: [{ text: 'Use k6 [P1]', sources: ['P1'] }] });
  assert.equal(out.tldr, 'Out for 3 weeks.');
  assert.equal(out.decisions[0].text, 'Use k6');
  assert.deepEqual(out.decisions[0].sources, ['P1']);
});

test('normalizeBrief survives malformed model output', () => {
  const b = normalizeBrief({
    tldr: 42,
    decisions: 'not a list',
    openQuestions: ['plain string question?', { text: '' }, { text: 'Real one', sources: ['C2', 'bogus', 7] }],
    whoToAsk: [{ name: 'Marcus', why: 'owns PR' }, { why: 'no name' }],
    nextSteps: ['a', '', null, 'b', 'c', 'd', 'e', 'f'],
  });
  assert.equal(b.tldr, '');
  assert.deepEqual(b.decisions, []);
  assert.deepEqual(b.openQuestions, [
    { text: 'plain string question?', sources: [] },
    { text: 'Real one', sources: ['C2'] },
  ]);
  assert.deepEqual(b.whoToAsk, [{ name: 'Marcus', why: 'owns PR', sources: [] }]);
  assert.deepEqual(b.nextSteps, ['a', 'b', 'c']);
  assert.deepEqual(normalizeBrief(null).decisions, []);
});

test('parseJson extracts the object from surrounding prose and rejects missing JSON', () => {
  assert.deepEqual(parseJson('Here you go:\n{"tldr":"x"}\nThanks'), { tldr: 'x' });
  assert.throws(() => parseJson('no json here'));
});

test('speakerFromTag only accepts the "[Name, role]" form', () => {
  assert.equal(speakerFromTag('[Priya Natarajan, Payments lead] Proposal: ...'), 'Priya Natarajan');
  assert.equal(speakerFromTag('[WIP] fix tests'), undefined);
  assert.equal(speakerFromTag('[x, y]'), undefined);
  assert.equal(speakerFromTag('No tag here'), undefined);
});

test('fallbackBrief finds decisions, questions and people with sources', () => {
  const b = fallbackBrief(ctx);
  assert.equal(b.decisions.length, 1);
  assert.deepEqual(b.decisions[0].sources, ['C1']);
  assert.match(b.openQuestions[0].text, /3DS\?/);
  assert.equal(b.whoToAsk[0].name, 'Priya');
  assert.deepEqual(b.whoToAsk[0].sources, ['C1', 'C3']);
});

test('briefToMarkdown cites each source once, including for who to ask', () => {
  const rec = {
    issueKey: 'PAY-1',
    mode: 'ai',
    generatedAt: '2026-12-22T07:00:00.000Z',
    sources: { C1: { label: 'Comment by Priya', url: 'https://x/c1' } },
    brief: normalizeBrief({
      tldr: 'T',
      decisions: [{ text: 'D', sources: ['C1', 'C1'] }],
      whoToAsk: [{ name: 'Priya', why: 'lead', sources: ['C1'] }],
    }),
  };
  const md = briefToMarkdown(rec);
  assert.match(md, /- D \(\[Comment by Priya\]\(https:\/\/x\/c1\)\)\n/);
  assert.match(md, /- Priya: lead \(\[Comment by Priya\]/);
  assert.match(md, /\*\*Open questions\*\*\n- None found/);
});

test('mentionCommentAdf never emits empty text nodes', () => {
  const adf = mentionCommentAdf({ assigneeId: 'abc', brief: normalizeBrief({ tldr: '', openQuestions: [] }) });
  const walk = (n) => [n, ...(n.content || []).flatMap(walk)];
  const texts = walk(adf).filter((n) => n.type === 'text');
  assert.ok(texts.length > 0);
  for (const t of texts) assert.ok(t.text.length > 0, 'empty text node');
  assert.equal(walk(adf).find((n) => n.type === 'mention').attrs.id, 'abc');
});

test('nameIds turns bare source ids in prose into readable names', () => {
  const sources = {
    P1: { label: 'Payment retries: design and decisions (PAY-1)', url: 'u' },
    C3: { label: 'Comment by Marcus Lee', url: 'u' },
    L2: { label: 'PAY-2: Load test payment retries', url: 'u' },
  };
  const out = nameIds(
    { nextSteps: ['Document the rollout in P1.', 'See C3 and the result from L2.', 'Triage the P1 incident first.', 'Check in P9.'], decisions: [{ text: 'x', sources: ['P1'] }] },
    sources,
  );
  assert.deepEqual(out.nextSteps, [
    'Document the rollout in the "Payment retries: design and decisions (PAY-1)" page.',
    "See Marcus Lee's comment and the result from PAY-2.",
    'Triage the P1 incident first.',
    'Check in P9.',
  ]);
  assert.deepEqual(out.decisions[0].sources, ['P1']);
});
