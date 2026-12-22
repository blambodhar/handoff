// Seeds realistic demo data for the Handoff video.
// Usage:
//   SITE=https://your-site.atlassian.net EMAIL=you@example.com TOKEN=<api token> \
//   PROJECT=PAY SPACE=ENG node scripts/seed.mjs
// Comments are posted as you; author names are written into each comment so the
// thread reads like a team conversation.

const { SITE, EMAIL, TOKEN, PROJECT = 'PAY', SPACE } = process.env;
if (!SITE || !EMAIL || !TOKEN) {
  console.error('Set SITE, EMAIL and TOKEN (and optionally PROJECT, SPACE).');
  process.exit(1);
}
const auth = 'Basic ' + Buffer.from(`${EMAIL}:${TOKEN}`).toString('base64');

async function call(method, path, body) {
  const res = await fetch(SITE + path, {
    method,
    headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

const ISSUES = [
  {
    summary: 'Retry failed card payments with exponential backoff',
    description:
      'About 2.1% of card charges fail with transient gateway errors (502/504). Customers then see "payment failed" and ~40% abandon checkout. We need automatic retries without double-charging.',
    comments: [
      '[Priya Natarajan, Payments lead] Proposal: retry up to 3 times with exponential backoff (1s, 4s, 16s). Use the gateway idempotency key so a retry can never double-charge.',
      '[Marcus Lee, SRE] Concern: during the Nov 14 gateway incident retries would have tripled load. Can we add a circuit breaker?',
      '[Priya Natarajan, Payments lead] Good call. Decision: we agreed to add a circuit breaker that stops retries when the gateway error rate exceeds 20% over 1 minute.',
      '[Ana Silva, Product] Should retries also apply to 3DS authentication failures, or only gateway errors? I need to know for the checkout copy.',
      '[Priya Natarajan, Payments lead] Not decided yet. Fraud team needs to weigh in on 3DS. Tagging Dev from Risk.',
      '[Dev Kapoor, Risk] We will not retry 3DS declines automatically: that looks like card testing to issuers. Decision from today\'s risk review.',
      '[Marcus Lee, SRE] Circuit breaker PR is up behind a flag. Still open: what alert threshold should page on-call? 5% or 10% retry exhaustion?',
      '[Priya Natarajan, Payments lead] I\'m out from Monday for 3 weeks, reassigning this to Jordan. Remaining: alert threshold, load test at 2x Black Friday traffic, and rollout plan.',
    ],
  },
  {
    summary: 'Load test payment retries at 2x Black Friday peak',
    description: 'Prove the retry + circuit breaker design holds at 2x last Black Friday peak (about 1,800 charges/sec).',
    comments: [
      '[Marcus Lee, SRE] Staging gateway mock is ready. We agreed to use k6 rather than Gatling, since the team already knows it.',
      '[Marcus Lee, SRE] Open question: do we have budget for a full-size staging DB, or test on the half-size replica?',
    ],
  },
  {
    summary: 'Checkout copy for retried payments',
    description: 'Customers should see "Still processing…" while a retry is in progress instead of an error.',
    comments: ['[Ana Silva, Product] Draft copy is in Figma. Blocked until we know whether 3DS failures are retried.'],
  },
];

async function main() {
  const meta = await call('GET', `/rest/api/2/issue/createmeta/${PROJECT}/issuetypes`);
  const type = (meta.issueTypes || meta.values || []).find((t) => /task|story/i.test(t.name)) || (meta.issueTypes || meta.values)[0];
  console.log(`Project ${PROJECT}, issue type ${type.name}`);

  const keys = [];
  for (const it of ISSUES) {
    const created = await call('POST', '/rest/api/2/issue', {
      fields: { project: { key: PROJECT }, summary: it.summary, description: it.description, issuetype: { id: type.id } },
    });
    keys.push(created.key);
    for (const body of it.comments) await call('POST', `/rest/api/2/issue/${created.key}/comment`, { body });
    console.log(`Created ${created.key}: ${it.summary}`);
  }

  for (const k of keys.slice(1)) {
    await call('POST', '/rest/api/2/issueLink', {
      type: { name: 'Relates' },
      inwardIssue: { key: keys[0] },
      outwardIssue: { key: k },
    });
  }
  console.log(`Linked ${keys.slice(1).join(', ')} to ${keys[0]}`);

  if (SPACE) {
    const spaces = await call('GET', `/wiki/api/v2/spaces?keys=${SPACE}`);
    const spaceId = spaces.results?.[0]?.id;
    if (!spaceId) throw new Error(`Confluence space ${SPACE} not found`);
    const html = `<h2>Context</h2><p>Tracking issue: ${keys[0]}. Transient gateway failures cost an estimated $310k/month in abandoned checkouts.</p>
<h2>Design</h2><ul><li>Max 3 retries, exponential backoff 1s/4s/16s</li><li>Idempotency key reused on every retry</li><li>Circuit breaker opens at 20% gateway error rate over 1 min</li></ul>
<h2>Decisions log</h2><ul><li>2026-12-02: k6 chosen for load testing</li><li>2026-12-05: No automatic retry of 3DS declines (Risk review, Dev Kapoor)</li></ul>
<h2>Open</h2><ul><li>On-call alert threshold for retry exhaustion</li><li>Rollout: percentage ramp or merchant allow-list?</li></ul>`;
    const page = await call('POST', '/wiki/api/v2/pages', {
      spaceId,
      status: 'current',
      title: `Payment retries: design and decisions (${keys[0]})`,
      body: { representation: 'storage', value: html },
    });
    console.log(`Created Confluence page ${page.id}`);
  }
  console.log(`\nDemo: open ${SITE}/browse/${keys[0]} and reassign it to a teammate.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
