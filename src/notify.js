import api, { route } from '@forge/api';

const text = (t, marks) => ({ type: 'text', text: t, ...(marks ? { marks } : {}) });

/** Posts a short comment that @mentions the new owner, so the brief reaches them by notification. */
export async function notifyNewOwner(rec) {
  if (!rec.assigneeId) return;
  const b = rec.brief;
  const counts = [
    `${b.decisions?.length || 0} decisions`,
    `${b.openQuestions?.length || 0} open questions`,
    `${b.whoToAsk?.length || 0} people to ask`,
  ].join(' · ');
  const body = {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'mention', attrs: { id: rec.assigneeId } },
          text(' you just picked up this issue. Here is where it stands:'),
        ],
      },
      { type: 'paragraph', content: [text(b.tldr || '', [{ type: 'strong' }])] },
      ...(b.openQuestions?.length
        ? [
            { type: 'paragraph', content: [text('Still open:')] },
            {
              type: 'bulletList',
              content: b.openQuestions.slice(0, 3).map((q) => ({
                type: 'listItem',
                content: [{ type: 'paragraph', content: [text(q.text)] }],
              })),
            },
          ]
        : []),
      {
        type: 'paragraph',
        content: [text(`${counts}, with sources: open the Handoff brief panel on this issue.`, [{ type: 'em' }])],
      },
    ],
  };
  const res = await api
    .asApp()
    .requestJira(route`/rest/api/3/issue/${rec.issueKey}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
  if (!res.ok) console.error(`Handoff comment failed ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
