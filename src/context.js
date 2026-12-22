import api, { route } from '@forge/api';
import { speakerFromTag } from './shape';

const MAX_COMMENTS = 60;
const MAX_PAGES = 4;
const PAGE_CHARS = 3000;

async function jira(path) {
  const res = await api.asApp().requestJira(path, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Jira ${res.status} on ${path}`);
  return res.json();
}

async function confluence(path) {
  const res = await api.asApp().requestConfluence(path, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Confluence ${res.status}: ${(await res.text()).slice(0, 160)}`);
  return res.json();
}

export function stripHtml(html = '') {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|li|h\d|tr|div)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function pageIdsFrom(text = '') {
  const ids = new Set();
  for (const m of text.matchAll(/\/pages\/(?:viewpage\.action\?pageId=)?(\d{3,})/g)) ids.add(m[1]);
  return ids;
}

async function siteBaseUrl() {
  try {
    const info = await jira(route`/rest/api/2/serverInfo`);
    return info.baseUrl;
  } catch {
    return '';
  }
}

/**
 * Briefs are readable by anyone who can view the issue, so pages with their own read restrictions are left out.
 * Fails closed: if the restrictions can't be read, the page is skipped.
 */
async function isRestricted(id) {
  const r = await confluence(route`/wiki/rest/api/content/${id}/restriction/byOperation/read`);
  return (r.restrictions?.user?.size || r.restrictions?.user?.results?.length || 0) > 0 ||
    (r.restrictions?.group?.size || r.restrictions?.group?.results?.length || 0) > 0;
}

async function loadPage(id, baseUrl) {
  if (await isRestricted(id)) throw new Error(`page ${id} has read restrictions`);
  const p = await confluence(route`/wiki/api/v2/pages/${id}?body-format=storage`);
  return {
    id: String(p.id),
    title: p.title,
    url: `${baseUrl}/wiki${p._links?.webui || `/pages/${p.id}`}`,
    text: stripHtml(p.body?.storage?.value).slice(0, PAGE_CHARS),
  };
}

/**
 * Collects everything a new owner needs to know about an issue.
 * Deterministic: no LLM involved, so the fallback brief can always be built from it.
 */
export async function collectContext(issueKey) {
  const baseUrl = await siteBaseUrl();
  const issue = await jira(
    route`/rest/api/2/issue/${issueKey}?fields=summary,description,status,assignee,reporter,priority,issuelinks,created,updated,labels&expand=changelog`
  );
  const f = issue.fields;

  // Newest comments matter most for a handoff: take the latest MAX_COMMENTS, then read them oldest first.
  const commentsRes = await jira(route`/rest/api/2/issue/${issueKey}/comment?maxResults=${MAX_COMMENTS}&orderBy=-created`);
  const comments = (commentsRes.comments || [])
    .reverse()
    .filter((c) => c.author?.accountType !== 'app') // skip Handoff's own notes
    .map((c, i) => ({
    id: `C${i + 1}`,
    author: speakerFromTag(c.body) || c.author?.displayName || 'Unknown',
    created: c.created,
    body: (c.body || '').slice(0, 1500),
    url: `${baseUrl}/browse/${issueKey}?focusedCommentId=${c.id}`,
  }));

  const history = (issue.changelog?.histories || [])
    .flatMap((h) =>
      h.items
        .filter((it) => ['status', 'assignee', 'priority', 'resolution', 'Fix Version'].includes(it.field))
        .map((it) => ({
          at: h.created,
          who: h.author?.displayName || 'Unknown',
          field: it.field,
          from: it.fromString,
          to: it.toString,
        }))
    )
    .sort((a, b) => a.at.localeCompare(b.at));

  const links = (f.issuelinks || []).map((l, i) => {
    const other = l.outwardIssue || l.inwardIssue;
    const rel = l.outwardIssue ? l.type.outward : l.type.inward;
    return {
      id: `L${i + 1}`,
      key: other.key,
      relation: rel,
      summary: other.fields?.summary,
      status: other.fields?.status?.name,
      url: `${baseUrl}/browse/${other.key}`,
    };
  });

  // Confluence pages: linked from the issue, mentioned in text, or mentioning the issue key.
  const pageIds = new Set();
  try {
    const remote = await jira(route`/rest/api/2/issue/${issueKey}/remotelink`);
    for (const r of remote) pageIdsFrom(r.object?.url).forEach((id) => pageIds.add(id));
  } catch {
    /* remote links are optional */
  }
  pageIdsFrom(f.description).forEach((id) => pageIds.add(id));
  comments.forEach((c) => pageIdsFrom(c.body).forEach((id) => pageIds.add(id)));
  try {
    const cql = `type=page AND text ~ "\\"${issueKey}\\""`;
    const found = await confluence(route`/wiki/rest/api/search?cql=${cql}&limit=${MAX_PAGES}`);
    for (const r of found.results || []) if (r.content?.id) pageIds.add(String(r.content.id));
  } catch {
    /* Confluence may not be installed on the site */
  }

  const pages = [];
  for (const id of [...pageIds].slice(0, MAX_PAGES)) {
    try {
      const p = await loadPage(id, baseUrl);
      pages.push({ ...p, id: `P${pages.length + 1}`, pageId: p.id });
    } catch (e) {
      console.warn(`Skipped Confluence page ${id}: ${e.message}`);
    }
  }

  return {
    baseUrl,
    issue: {
      key: issueKey,
      url: `${baseUrl}/browse/${issueKey}`,
      summary: f.summary,
      description: (f.description || '').slice(0, 3000),
      status: f.status?.name,
      priority: f.priority?.name,
      assignee: f.assignee?.displayName || 'Unassigned',
      assigneeId: f.assignee?.accountId,
      reporter: f.reporter?.displayName,
      created: f.created,
      updated: f.updated,
      labels: f.labels || [],
    },
    comments,
    history,
    links,
    pages,
  };
}

/** Map of source id (C1, L2, P1) to a clickable link for the UI. */
export function sourceIndex(ctx) {
  const idx = {};
  for (const c of ctx.comments) idx[c.id] = { label: `Comment by ${c.author}`, url: c.url };
  for (const l of ctx.links) idx[l.id] = { label: `${l.key}: ${l.summary || ''}`.trim(), url: l.url };
  for (const p of ctx.pages) idx[p.id] = { label: p.title, url: p.url };
  return idx;
}
