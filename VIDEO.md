# Handoff — demo video script (target 3:00–3:30, hard limit 5:00)

Record at 1920×1080, browser zoom 110%, close the Quickstart bubble and bookmarks bar.
Prep: open PAY-1 with the Handoff panel expanded; delete old Handoff comments so only one appears after the reassign.

| Time | Screen | Voiceover |
|---|---|---|
| 0:00–0:20 | PAY-1, scroll the long comment thread | "Priya leads payments. She's out for three weeks from Monday, so this issue is going to Jordan. Eight comments, two linked tickets, a design page in Confluence. Where does Jordan even start?" |
| 0:20–0:35 | Point at Jira's built-in Comments summary | "Jira can summarize comments. But Jordan needs to know what was *decided*, what's *still open*, and who to ask. And some of the answers aren't in this issue at all." |
| 0:35–1:05 | Change Assignee → wait → reload. Handoff comment appears with the @mention | "Watch what happens when the issue changes hands. Handoff sees the reassignment, reads everything, and within seconds the new owner gets a note: here's where it stands, and here's what's still open." |
| 1:05–1:55 | Open the Handoff brief panel and walk down it | "The full brief: decisions made, each linked to where it was made. Here the decision not to retry 3DS declines came from Dev in risk, and this one is from the Confluence decisions log, not the issue. Open questions, who to ask and why, and next steps." Click one source link to show it opens the comment or page. |
| 1:55–2:25 | Rovo chat → Handoff agent → "Catch me up on PAY-1", then "Who should I ask about the alert threshold?" | "The same knowledge is in Rovo. Ask the Handoff agent to catch you up, or ask a narrow question." |
| 2:25–2:50 | Architecture slide (README diagram) | "Under the hood: a Forge trigger on reassignment collects Jira and Confluence context without AI, Forge LLM writes a structured brief with a source for every claim, and if the model is unavailable a rule-based brief still appears. It all runs on Atlassian: no external servers, no egress." |
| 2:50–3:15 | Back to the panel | "Handoffs happen every day: vacations, on-call rotations, reprioritization. Handoff makes sure the right knowledge reaches the right person at exactly that moment. That's Handoff." |

Upload to YouTube as **Public** (not Unlisted unless the rules allow it), title "Handoff — Codegeist 2026".
