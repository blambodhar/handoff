# Handoff — Devpost submission draft

**Tagline (max ~200 chars):** When a Jira issue changes hands, Handoff briefs the new owner instantly: what was decided, what's still open, and who to ask — with links to every source.

**Category:** Apps for Software Teams
**Bonus prize (one allowed):** Best Agents - Rovo/Assignable agents (the app also exposes an MCP tool, described in the story)

---

## Inspiration

Work changes hands all the time: someone goes on leave, on-call rotates, priorities shift. The new owner inherits
an issue with 40 comments, three linked tickets and a Confluence design page, and spends the first hour
reconstructing what everyone else already knows. Decisions get re-litigated, and questions that were already
answered get asked again.

The knowledge exists. It just isn't in front of the right person at the moment they need it, which is the
moment the issue lands on their plate.

## What it does

Handoff watches for one moment: **reassignment**. When an issue changes hands, it:

1. **Collects the full context**: description, every comment, status and owner history, linked issues, and the
   Confluence pages that are linked from or mention the issue.
2. **Writes a structured brief** with Forge LLM: a TL;DR, where things stand, **decisions made**, **open
   questions**, **who to ask** (and why), and suggested next steps. **Every point links to its source**: the
   exact comment, linked issue or Confluence page.
3. **Tells the new owner**: it posts a comment that @mentions them with the TL;DR and the open questions, so the
   brief arrives through their normal Jira notifications.
4. **Shows the full brief in an issue panel**, with a Refresh button.
5. **Answers in Rovo**: pick the Handoff agent in Rovo chat and ask "Catch me up on PAY-1" or "Who should I ask about this?" to get the same sourced brief in the chat.
6. **Works in your editor through MCP**: the same action is exposed as a tool on the Atlassian MCP server
   (`rovo:mcp`), so a developer can ask Claude Code, Cursor or VS Code "catch me up on PAY-1" and get the sourced
   brief without opening Jira.

Unlike a summary of comments, Handoff separates *decided* from *still open*, reads across Jira and
Confluence, cites sources, and acts at the moment of handoff instead of waiting to be asked.

## How we built it

- **Forge** app, UI Kit frontend, Node.js 22 runtime. **No external servers and no egress**: the app is
  eligible for **Runs on Atlassian**.
- **Trigger**: `avi:jira:assigned:issue`. Unassignment is ignored, so a good brief is never overwritten.
- **Context collection** (deterministic, no AI): Jira REST for the issue, comments, changelog, issue links and
  remote links; Confluence CQL search for pages that mention the issue key, plus page IDs found in links and
  comments; Confluence v2 API for page bodies.
- **Forge LLM** (Claude) turns the context into strict JSON with source ids, which the UI maps to clickable links.
  A sanitizer strips any stray ids from the prose.
- **Fallback**: if the LLM is unavailable, a rule-based brief (decision keywords, recent questions, most active
  people) is built from the same context, so the panel never breaks.
- **Forge KVS** stores the latest brief per issue, so the panel loads instantly and Rovo reuses fresh briefs.
- **Rovo agent** with a `GET` action that returns the brief as markdown with source links.
- **`rovo:mcp` module** exposing that same action as a read-only MCP tool, `get-handoff-brief`, with `app.rovo`
  metadata for discovery. Tested end to end from Claude Code.
- **Unit tests** (`node --test`) for the pure logic: JSON validation, the fallback brief, and Markdown and comment
  rendering.

## Challenges we ran into

- **Making the AI trustworthy**: a summary isn't useful if you can't check it. We made the model return
  structured JSON where every claim carries source ids, and render those as links.
- **Staying inside Forge limits**: trigger and resolver functions have a 25-second limit, so context collection
  is capped (comments, pages and characters per page) and the whole brief completes in about 10 seconds.
- **MCP admin settings**: tools are exposed per product install, so enabling them on the Jira install alone wasn't
  enough; the MCP endpoint only listed the tool once the Confluence install was enabled too.
- **Not reading our own notes**: Handoff's comments are excluded from later briefs, so it doesn't summarize itself.
- **Respecting permissions**: the app reads as itself, so the Rovo agent first checks that the person asking can
  browse the issue, and Confluence pages with read restrictions are left out of briefs. The model's JSON is
  validated before it is stored, so a malformed reply can't break the panel.

## Accomplishments that we're proud of

- A brief lands **about 10 seconds** after reassignment, with no action from anyone.
- It finds decisions that live **outside the issue**, for example in a Confluence decisions log.
- It degrades gracefully: there is always a brief, with or without AI.

## What we learned

The most valuable AI feature here wasn't summarizing: it was **timing** and **structure**. A brief delivered at
the moment of handoff, split into decided / open / who-to-ask with sources, is far more useful than a summary
someone has to remember to request.

## What's next for Handoff

- Pull requests and build status from Bitbucket into the brief.
- Briefs for JSM shift handovers and incident commanders.
- "Since you were away": a brief of what changed on your issues while you were out.
- Team-level settings: which projects get automatic comments, and brief length.

## Built with

Atlassian Forge · Forge LLM · Rovo agents · Jira Cloud REST API · Confluence Cloud REST API · Forge KVS · UI Kit · Node.js · JavaScript

---

## Links

- Demo video: https://youtu.be/63ZHYT01E60
- Code: https://github.com/blambodhar/handoff
- Install link: https://developer.atlassian.com/console/install/44233bac-ac7d-4e6c-8965-a1e5c4b71ab2?signature=AYABeOU39R4l385hDJFjgmlguNUAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnE6NFW3OKv%2FMjcMs9lP0EAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOCPavY1rxt3KqbShwIBEIA7YfOFpCfr3jC3AAWsk3vcGISRJppzjFqibp4IeMiS4nNa7YECYrzTCQSFK2P0RGC%2BtpdrewCCNOEeXM4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHLwl2ASsMgrSy%2FBGywKDxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMg25rwSUzSn34ZLHKAgEQgDtI%2BWdJDv5brei4ci8zApQ6ThRD0dMHsbvLsdAy1LAVjhDDCYpbWYDcVV9F5mRX5Zzhd2aLRPxTg9pRwQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAeEansp1eS%2F70EHTZyoCQjgAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy1ab07XG4lPLEg2zUCARCAOx7bE4wpEmdMbKxLEPnSPm4emhbCz9URHFcjYgemxVSiZNbVrug%2BxAD1mZ5sAdxLTFlB42DLyePqBKEwAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFrQsGu2IpgT0etpVld59E7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJQbB%2BTjxAW6i5cdDfOFP9PzQPdODza2qT43LjkA%2BeYj3f4d6Fa5CDBBEIs7%2F%2B%2FBSCerTAL4jvADj1Ua%2BccvJ%2FXQuE%3D&product=jira&product=confluence&product=ecosystem&product=compass

## Testing instructions for judges

1. Install Handoff into **Jira and Confluence** on your test site with this link:
   https://developer.atlassian.com/console/install/44233bac-ac7d-4e6c-8965-a1e5c4b71ab2?signature=AYABeOU39R4l385hDJFjgmlguNUAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnE6NFW3OKv%2FMjcMs9lP0EAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOCPavY1rxt3KqbShwIBEIA7YfOFpCfr3jC3AAWsk3vcGISRJppzjFqibp4IeMiS4nNa7YECYrzTCQSFK2P0RGC%2BtpdrewCCNOEeXM4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHLwl2ASsMgrSy%2FBGywKDxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMg25rwSUzSn34ZLHKAgEQgDtI%2BWdJDv5brei4ci8zApQ6ThRD0dMHsbvLsdAy1LAVjhDDCYpbWYDcVV9F5mRX5Zzhd2aLRPxTg9pRwQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAeEansp1eS%2F70EHTZyoCQjgAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy1ab07XG4lPLEg2zUCARCAOx7bE4wpEmdMbKxLEPnSPm4emhbCz9URHFcjYgemxVSiZNbVrug%2BxAD1mZ5sAdxLTFlB42DLyePqBKEwAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFrQsGu2IpgT0etpVld59E7%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJQbB%2BTjxAW6i5cdDfOFP9PzQPdODza2qT43LjkA%2BeYj3f4d6Fa5CDBBEIs7%2F%2B%2FBSCerTAL4jvADj1Ua%2BccvJ%2FXQuE%3D&product=jira&product=confluence&product=ecosystem&product=compass
2. Open any Jira issue with some discussion (ideally with a linked Confluence page that mentions the issue key).
3. Click the **apps icon** next to the issue title → **Handoff brief** → **Catch me up**. A brief appears in about
   10 seconds.
4. **Reassign the issue** to yourself or a colleague. Within about 15 seconds, a Handoff comment @mentioning the
   new owner appears in the activity feed, and the panel shows "prepared on reassignment".
5. Click **Ask Rovo** → agent switcher → search **Handoff** → ask: "Catch me up on <ISSUE-KEY>".
6. MCP (optional): in admin.atlassian.com → Site settings → Connected apps → handoff → **Tools** → **Enable tools**,
   for both the Jira and Confluence installs. Then in Claude Code:
   `claude mcp add --transport http handoff https://mcp.atlassian.com/forge/44233bac-ac7d-4e6c-8965-a1e5c4b71ab2`,
   run `/mcp` to sign in, and ask "Use the handoff tool to catch me up on <ISSUE-KEY>".

Optional: `scripts/seed.mjs` in the repo creates the demo project used in the video.
