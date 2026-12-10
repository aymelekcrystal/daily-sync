# daily-sync

Private personal automation. The engine (`engine/`, generic) and the profile (`profile/`, personal) are kept apart,
so the engine can later run for someone else with their own profile.

## How it works

1. **Find**: twice a day (`run.yml`, 03:17 and 15:17 New York) new postings come from job-radar's feed. Already
   applied companies (ledger) and the daily cap are respected.
2. **Tailor**: one resume per job (`engine/tailor`, her rules in `profile/rules.md`), through the official Claude
   Code CLI with her subscription, `tailor.parallel` resumes at once, at most `limits.tailorPerRun` per run. When
   her bullet bank covers 80% of the posting, it is done in code only. A job waiting for a free slot keeps its
   posting analysis, so it is read by Claude only once.
3. **Prepare**: the application form is opened and read (`engine/forms`), every question answered from her
   profile, fixed answers and learned answers (`profile/answers.yaml`). Written questions and required cover
   letters are drafted by Claude. The form is filled (never sent) and screenshotted.
4. **Review in Slack** (#applications): one message per job with Gönder / Düzelt / Atla. Gönder and Düzelt open
   the page in her Chrome; the extension fills it (Gönder also presses Submit when every required box is filled).
   Atla goes through job-radar's Slack watcher to `quick.yml`.
5. **Learn and record**: the extension writes what she typed and what she sent into `profile/state/inbox/`. A
   send starts `quick.yml` at once: the job is marked sent, added to the ledger, and moved to #applied with its
   resume and cover letter. Typed answers are learned at the next run; her rewrites of drafts become style
   examples for future drafts (`profile/essay_examples.json`).
6. **Mail**: the application Gmail is read (IMAP, read only). Interview invites and recruiter next steps go to
   #interviews with a link that opens the mail in Gmail.

## Layout

| Path | What |
| --- | --- |
| `engine/run.ts` | entry point, one step per workflow input |
| `engine/steps/` | pick, tailor, prepare, review (Slack), submit, queue (extension inbox/outbox), mail, applied, tidy |
| `engine/forms/` | form reader/filler (`dom.ts`), answers (`answers.ts`), drafts, ATS adapters, account flow (not wired yet) |
| `engine/tailor/` | resume tailoring, PDF, cover letter |
| `extension/` | Chrome extension. `read.js` is generated from `dom.ts`, `answers.ts` and `draftable.ts`: run `npx tsx scripts/build-extension.ts` after changing them. `read.js` and `content.js` reach her Chrome by themselves (pushed to main); `background.js` / `manifest.json` changes need a manual update. |
| `profile/` | her data: profile, answers, resume, bullet bank, rules, ledger; `state/` holds one JSON per job |
| `scripts/` | dev tools: `page-probe` (read a live form), `form-dry-run`, `account-recon` |

## Workflows

- `run.yml`: scheduled run; manual steps `check`, `repost`, `poll`, `redraft`, `mailcheck`, `mailback`.
- `quick.yml`: a send from her Chrome or a Slack button (no Claude, about a minute).
- `draft.yml`: written questions her Chrome found on a page.
- `test.yml`: typecheck, lint and tests on code changes (state commits do not run it, to save minutes).

Free Actions minutes are limited (2,000 a month): the run checks this month's real usage and starts no new work
past `limits.minutesStop`. GitHub's own schedule has been unreliable: job-radar's Slack watcher starts `run.yml`
when a slot passes without a run. Claude usage per run (calls, tokens, API-equivalent cost, refusals) is kept in
`profile/state/usage.json`, since her plan's meter is shared with other projects.

## Develop

    npm ci --ignore-scripts
    npm run check          # typecheck + lint + tests
    npx tsx engine/run.ts pick --dry-run
