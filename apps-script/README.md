# Gmail mail sorter (Google Apps Script)

`Code.js` runs inside the application Gmail account as a Google Apps Script project (free, no GitHub Actions
minutes, no app password). Every 10 minutes it sorts new mail with the same rules as `engine/mail/sort.ts`:

| Mail | What happens |
| --- | --- |
| Interview invitation / next step (test, pick a time, follow-up of an invitation) | posted to Slack #interviews, starred, label `Daily Sync/Mülakat`; moved out of Spam if it was there |
| A person wrote about an application and the rules cannot tell | posted to #interviews marked "maybe", label `Daily Sync/Bak` |
| Rejection | label `Daily Sync/Ret`, archived (never deleted) |
| "We received your application" | label `Daily Sync/Alındı`, archived |
| Everything else (verification codes, newsletters, job alerts) | left as it is |

A conversation that held an invitation always stays in the inbox. With `mailSorter: gmail` in
`profile/profile.yaml` the GitHub runs no longer read mail for #interviews (the cloud still reads verification
codes over IMAP), and job-radar no longer starts the three daily "mail check" runs.

Build after changing `engine/mail/sort.ts` or `sorter.js`: `npx tsx scripts/build-mail-sorter.ts`.

Setup (once): new project at script.google.com, paste `Code.js`, add the script property `SLACK_BOT_TOKEN` (the
Daily Sync bot token), run `setup` and allow access. `stop` removes the timer. Quotas for a free Google account
(90 trigger minutes a day, 20,000 URL fetches a day) are far above what one run every 10 minutes uses.
