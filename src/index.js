import Resolver from '@forge/resolver';
import { buildBrief, getBrief, briefToMarkdown } from './brief';

const FRESH_MS = 10 * 60 * 1000;

/** Trigger: avi:jira:assigned:issue. Prepare the brief the moment an issue changes hands. */
export async function onAssign(event) {
  const issueKey = event?.issue?.key;
  if (!issueKey) return;
  const newOwner = event?.issue?.fields?.assignee?.displayName;
  try {
    await buildBrief(issueKey, { newOwner, trigger: 'assigned' });
  } catch (e) {
    console.error(`Handoff brief failed for ${issueKey}`, e);
  }
}

const panel = new Resolver();

panel.define('getBrief', async ({ context }) => {
  const issueKey = context.extension.issue.key;
  return getBrief(issueKey);
});

panel.define('regenerate', async ({ context }) => {
  const issueKey = context.extension.issue.key;
  return buildBrief(issueKey, { trigger: 'manual' });
});

export const resolver = panel.getDefinitions();

/** Rovo action: get-handoff-brief. */
export async function actionBrief(payload) {
  const issueKey = (payload?.issueKey || payload?.context?.jira?.issueKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(issueKey)) {
    return 'I need a Jira issue key such as PROJ-123 to build a handoff brief.';
  }
  let rec = await getBrief(issueKey);
  if (!rec || Date.now() - Date.parse(rec.generatedAt) > FRESH_MS) {
    rec = await buildBrief(issueKey, { trigger: 'rovo' });
  }
  return briefToMarkdown(rec);
}
