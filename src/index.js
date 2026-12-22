import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { buildBrief, getBrief, briefToMarkdown } from './brief';
import { notifyNewOwner } from './notify';

const FRESH_MS = 10 * 60 * 1000;

/**
 * Briefs are built with the app's permissions. The Rovo action takes an issue key from the user, so it first
 * checks, as the app, that the calling user can browse that issue. An app-side check needs no per-user consent.
 * Fails closed: no account id, an unknown issue or any error means "no access".
 */
async function userCanView(accountId, issueKey) {
  if (!accountId) return false;
  try {
    const res = await api
      .asApp()
      .requestJira(route`/rest/api/3/user/permission/search?permissions=BROWSE_PROJECTS&issueKey=${issueKey}&accountId=${accountId}`);
    if (!res.ok) return false;
    const users = await res.json();
    // The endpoint ignores an unknown accountId and lists other users, so match the exact id.
    return Array.isArray(users) && users.some((u) => u.accountId === accountId);
  } catch (e) {
    console.warn(`Permission check failed for ${issueKey}: ${e.message}`);
    return false;
  }
}

/**
 * External MCP clients may not pass an account id, so fall back to asking Jira as the calling user.
 * Fails closed, like userCanView.
 */
async function callerCanView(accountId, issueKey) {
  if (accountId) return userCanView(accountId, issueKey);
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`);
    return res.ok;
  } catch (e) {
    console.warn(`User permission check failed for ${issueKey}: ${e.message}`);
    return false;
  }
}

/** Trigger: avi:jira:assigned:issue. Prepare the brief the moment an issue changes hands. */
export async function onAssign(event) {
  const issueKey = event?.issue?.key;
  if (!issueKey) return;
  try {
    const res = await api.asApp().requestJira(route`/rest/api/2/issue/${issueKey}?fields=assignee`);
    const assignee = res.ok ? (await res.json()).fields?.assignee : null;
    if (!assignee) return; // issue was unassigned: nobody to brief, keep the last brief
    const rec = await buildBrief(issueKey, { trigger: 'assigned', newOwner: assignee.displayName });
    await notifyNewOwner(rec);
  } catch (e) {
    console.error(`Handoff brief failed for ${issueKey}`, e);
  }
}

const panel = new Resolver();

panel.define('getBrief', async ({ context }) => {
  // The issue key comes from the platform (the issue the user is viewing), not from user input.
  const issueKey = context.extension.issue.key;
  return getBrief(issueKey);
});

panel.define('regenerate', async ({ context }) => {
  const issueKey = context.extension.issue.key;
  return buildBrief(issueKey, { trigger: 'manual' });
});

export const resolver = panel.getDefinitions();

/** Action get-handoff-brief: used by the Rovo agent and exposed to MCP clients via rovo:mcp. */
export async function actionBrief(payload, context) {
  const issueKey = (payload?.issueKey || payload?.context?.jira?.issueKey || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(issueKey)) {
    return 'I need a Jira issue key such as PROJ-123 to build a handoff brief.';
  }
  const accountId = context?.principal?.accountId || payload?.context?.accountId;
  console.log(`action call: ${issueKey} module=${payload?.context?.moduleKey || '-'} account=${accountId ? 'yes' : 'no'}`);
  if (!(await callerCanView(accountId, issueKey))) {
    return `I can't find ${issueKey}, or you don't have permission to view it.`;
  }
  let rec = await getBrief(issueKey);
  if (!rec || Date.now() - Date.parse(rec.generatedAt) > FRESH_MS) {
    rec = await buildBrief(issueKey, { trigger: 'rovo' });
  }
  return briefToMarkdown(rec);
}
