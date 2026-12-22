# Handoff

**A catch-up brief the moment a Jira issue changes hands.**

When an issue is reassigned (vacation, on-call rotation, re-prioritization), the new owner usually spends an hour
reading comments, history and Confluence pages to find out what was decided and what is still open.
Handoff does that the moment the assignment happens and puts a brief, with source links, in the issue panel.

Built on Atlassian Forge for Codegeist 2026.

## What it does

- **Assignment trigger** (`avi:jira:assigned:issue`): prepares the brief as soon as the issue changes hands.
- **Collects context without AI**: description, comments, status and owner changes, linked issues, and Confluence
  pages that are linked from, or mention, the issue key.
- **Forge LLM brief**: TL;DR, where it stands, decisions made, open questions, who to ask, next steps. Every point
  cites its source (comment, linked issue or page).
- **Fallback**: if the LLM is unavailable, a rule-based brief is built from the same context, so the panel never breaks.
- **Issue panel** (UI Kit): the brief with clickable sources, plus a "Catch me up" or "Refresh" button.
- **Rovo agent "Handoff"**: ask "Catch me up on PAY-42" or "Who should I ask about this?" anywhere in Rovo.

## Architecture

```
assigned event ─┐
panel button ───┼─> collectContext (Jira + Confluence REST, asApp)
Rovo action ────┘        │
                         ├─> Forge LLM (Claude) ──> JSON brief with source ids
                         └─> fallback rules (if the LLM fails)
                                   │
                          Forge KVS (brief:<issueKey>)
                                   │
                    Issue panel (UI Kit)  ·  Rovo agent (markdown)
```

Data stays on the Forge platform: no external servers, no egress (eligible for Runs on Atlassian).

## Setup

```bash
npm install
forge login                 # Atlassian email + API token
forge register              # replaces the app id in manifest.yml
forge deploy
forge install --site <your-site>.atlassian.net --product jira
forge install --site <your-site>.atlassian.net --product confluence   # so the app can read pages
```

Seed demo data (optional):

```bash
SITE=https://<your-site>.atlassian.net EMAIL=<you> TOKEN=<api token> PROJECT=PAY SPACE=ENG node scripts/seed.mjs
```

## Testing instructions for judges

1. Install with the install link, into Jira and Confluence on your test site.
2. Open any issue with some discussion and find the **Handoff brief** panel. Click **Catch me up**.
3. Reassign the issue to someone else and reload after a few seconds: the brief shows "prepared on reassignment".
4. In Rovo chat, choose the **Handoff** agent and ask "Catch me up on <ISSUE-KEY>".
