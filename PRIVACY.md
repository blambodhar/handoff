# Handoff privacy policy

_Last updated: December 22, 2026_

Handoff is an Atlassian Forge app built for Codegeist 2026 by Bhupal Lambodhar.

## What Handoff reads
When a Jira issue is reassigned, or when someone clicks **Catch me up** or asks the Handoff Rovo agent, Handoff reads:
- the issue's summary, description, comments, change history and linked issues;
- Confluence pages that are linked from the issue or that mention the issue key. Pages with their own read
  restrictions are skipped, because a brief is visible to everyone who can view the issue.

The Rovo agent only answers about issues the person asking is allowed to browse.

## What Handoff stores
Handoff stores the latest brief for each issue in **Forge storage** (Atlassian's hosted key-value store). A brief contains
generated text, links to its sources, display names of people involved in the issue, and the Atlassian account ID of
the current assignee. Briefs are replaced each time a new brief is generated.

## Where data goes
- All processing runs on the Atlassian Forge platform. Briefs are generated with **Forge LLM**, Atlassian's hosted
  model service.
- Handoff has **no external servers** and makes **no calls outside Atlassian**. No data is sold or shared with third parties.

## Comments
On reassignment, Handoff posts one comment on the issue that mentions the new assignee and summarizes the brief.

## Deleting data
Uninstalling Handoff removes its Forge storage, including all stored briefs. Comments posted by Handoff can be deleted
by a Jira administrator.

## Contact
Questions: open an issue at https://github.com/blambodhar/handoff/issues
