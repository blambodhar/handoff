# Handoff

**A catch-up brief the moment a Jira issue changes hands.**

When an issue is reassigned (vacation, on-call rotation, re-prioritization), the new owner usually spends an hour
reading comments, history and Confluence pages to find out what was decided and what is still open.
Handoff does that the moment the assignment happens and puts a brief, with source links, in the issue panel.

Built on Atlassian Forge for Codegeist 2026.

**Demo video:** https://youtu.be/63ZHYT01E60

## What it does

- **Assignment trigger** (`avi:jira:assigned:issue`): prepares the brief as soon as the issue changes hands.
- **Collects context without AI**: description, comments, status and owner changes, linked issues, and Confluence
  pages that are linked from, or mention, the issue key.
- **Forge LLM brief**: TL;DR, where it stands, decisions made, open questions, who to ask, next steps. Every point
  cites its source (comment, linked issue or page).
- **Fallback**: if the LLM is unavailable, a rule-based brief is built from the same context, so the panel never breaks.
- **Issue panel** (UI Kit): the brief with clickable sources, plus a "Catch me up" or "Refresh" button.
- **Rovo agent "Handoff"**: ask "Catch me up on PAY-42" or "Who should I ask about this?" anywhere in Rovo.
- **MCP tool** (`rovo:mcp`): the same `get-handoff-brief` action is exposed through the Atlassian MCP server, so
  Claude Code, Cursor or any MCP client can pull a sourced brief without leaving the editor.

## Architecture

```
assigned event ─┐
panel button ───┼─> collectContext (Jira + Confluence REST, asApp)
Rovo / MCP ─────┘        │
                         ├─> Forge LLM (Claude) ──> JSON brief with source ids
                         └─> fallback rules (if the LLM fails)
                                   │
                          Forge KVS (brief:<issueKey>)
                                   │
          Issue panel (UI Kit)  ·  Rovo agent  ·  MCP tool (markdown)
```

Data stays on the Forge platform: no external servers, no egress.

## Setup

```bash
npm install
forge login                 # Atlassian email + API token
forge register              # replaces the app id in manifest.yml
forge deploy
forge install --site <your-site>.atlassian.net --product jira
forge install --site <your-site>.atlassian.net --product confluence   # so the app can read pages
```

Run the unit tests (pure logic: JSON validation, fallback brief, Markdown and comment rendering):

```bash
npm test
```

### Permissions and limits

- Briefs are built as the app, so they can include anything on the issue. They are shown only in the issue's own
  panel (which Jira displays only to people who can view the issue) and in the @mention comment on that issue.
- The Rovo / MCP action takes an issue key from the user, so it first checks that the person asking can browse that
  issue (as the app, by account id; for MCP callers without an account id, as the user).
- Confluence pages with their own read restrictions are skipped. A page that inherits a restriction from a parent page,
  or sits in a space the issue's viewers can't see, is not detected yet; keep sensitive pages out of issue links.
- Comment text is untrusted input to the model. The model can only shape the brief's text; it cannot call tools or
  change data.

Seed demo data (optional):

```bash
SITE=https://<your-site>.atlassian.net EMAIL=<you> TOKEN=<api token> PROJECT=PAY SPACE=ENG node scripts/seed.mjs
```

## Testing instructions for judges

1. Install with the [installation link](https://developer.atlassian.com/console/install/44233bac-ac7d-4e6c-8965-a1e5c4b71ab2?signature=AYABeOU39R4l385hDJFjgmlguNUAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnE6NFW3OKv%2FMjcMs9lP0EAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOCPavY1rxt3KqbShwIBEIA7YfOFpCfr3jC3AAWsk3vcGISRJppzjFqibp4IeMiS4nNa7YECYrzTCQSFK2P0RGC%2BtpdrewCCNOEeXM4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHLwl2ASsMgrSy%2FBGywKDxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMg25rwSUzSn34ZLHKAgEQgDtI%2BWdJDv5brei4ci8zApQ6ThRD0dMHsbvLsdAy1LAVjhDDCYpbWYDcVV9F5mRX5Zzhd2aLRPxTg9pRwQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAeEansp1eS%2F70EHTZyoCQjgAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy1ab07XG4lPLEg2zUCARCAOx7bE4wpEmdMbKxLEPnSPm4emhbCz9URHFcjYgemxVSiZNbVrug%2BxAD1mZ5sAdxLTFlB42DLyePqBKEwAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFrQsGu2IpgT0etpVld59E7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJQbB%2BTjxAW6i5cdDfOFP9PzQPdODza2qT43LjkA%2BeYj3f4d6Fa5CDBBEIs7%2F%2B%2FBSCerTAL4jvADj1Ua%2BccvJ%2FXQuE%3D&product=jira&product=confluence&product=ecosystem&product=compass), into Jira and Confluence on your test site.
2. Open any issue with some discussion and find the **Handoff brief** panel. Click **Catch me up**.
3. Reassign the issue to someone else and reload after a few seconds: the brief shows "prepared on reassignment".
4. In Rovo chat, choose the **Handoff** agent and ask "Catch me up on <ISSUE-KEY>".
5. MCP, optional: see below.

**MCP (any MCP client, e.g. Claude Code, Cursor, VS Code):**
1. In admin.atlassian.com go to **Site settings → Connected apps → handoff**, scroll to **Tools**, and click
   **Enable tools** ("Expose tools to MCP-compatible apps"). Do this for **both** the Jira and the Confluence install
   (switch with `?product=jira` / `?product=confluence` in the URL); each install has its own switch.
2. Add the server: `claude mcp add --transport http handoff https://mcp.atlassian.com/forge/44233bac-ac7d-4e6c-8965-a1e5c4b71ab2`
   (other clients: add an HTTP MCP server with the same URL).
3. Authenticate (`/mcp` in Claude Code), pick your site, then ask "Use the handoff tool to catch me up on <ISSUE-KEY>".
   The client sees one read-only tool, `get-handoff-brief`.
