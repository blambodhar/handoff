import api, { route } from '@forge/api';
import { mentionCommentAdf } from './shape';

/** Posts a short comment that @mentions the new owner, so the brief reaches them by notification. */
export async function notifyNewOwner(rec) {
  if (!rec.assigneeId) return;
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${rec.issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: mentionCommentAdf(rec) }),
  });
  if (!res.ok) console.error(`Handoff comment failed ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
