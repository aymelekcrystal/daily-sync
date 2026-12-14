# daily-sync

Private personal automation. The engine (`engine/`, generic) and the profile (`profile/`, personal) are kept apart,
so the engine can later run for someone else with their own profile.

## How it works

1. **Find**: twice a day (`run.yml`, 9:17 AM and 9:17 PM New York; twelve hours apart so each run has its own 5-hour window of the Claude plan and the free Actions minutes last the month) new postings come from job-radar's feed. Already
   applied companies (ledger), the daily cap, `limits.perCompany` (postings of one company in 30 days) and
   `feed.titleExclude` (other professions that slipped into the feed) are respected. The same posting reached
   through two addresses is taken once.
2. **Tailor**: one resume per job (`engine/tailor`, her rules in `profile/rules.md`), through the official Claude
   Code CLI with her subscription, `tailor.parallel` resumes at once, at most `limits.tailorPerRun` per run. When
   her bullet bank covers 80% of the posting, it is done in code only. A job waiting for a free slot keeps its
   posting analysis, so it is read by Claude only once.
3. **Prepare**: the application form is opened and read (`engine/forms`), every question answered from her
   profile, fixed answers and learned answers (`profile/answers.yaml`). Written questions and required cover
   letters are drafted by Claude. The form is filled (never sent), read again, and whatever the page still
   shows empty is filled once more; a required box that stays empty is listed for her, so "ready" always means
   what the page itself shows. Every career system goes through the same generic path (`adapterFor`); only
   systems that want an account or a special address have an entry in `adapters.ts`. Closed postings are
   dropped here, and waiting reviews are re-checked a few per run (`recheck`).
4. **Review in Slack** (#applications): one message per job with Gönder / Düzelt / Atla. Gönder and Düzelt open
   the page in her Chrome; the extension fills it (Gönder also presses Submit when every required box is filled).
   Atla goes through job-radar's Slack watcher to `quick.yml`.
5. **Learn and record**: the extension writes what she typed and what she sent into `profile/state/inbox/`. A
   send starts `quick.yml` at once: the job is marked sent, added to the ledger, and moved to #applied with its
   resume and cover letter. Typed answers are learned at the next run; her rewrites of drafts become style
   examples for future drafts (`profile/essay_examples.json`).
   **Automatic sending** (extension option, off by default): while her Chrome is open the extension opens one
   application at a time that `queue.json` marks `auto` (complete form, no drafted text, resume within
   `limits.autoMaxProblems` check notes) in a background tab and sends it. Robot checks are never solved. These
   sends are written to `inbox/answers/`, so they are recorded at the next run and start no run of their own.
6. **Mail**: the application Gmail is read (IMAP, read only), Spam folder included. Sorting leans toward showing
   her a mail: an invitation, a test, a chaser or an offer is posted to #interviews even inside a "we received
   your application" mail; later mail in the same conversation follows; personal-looking mail the rules cannot
   place gets a second look by the quick model. Rejections, confirmations, newsletters and staffing pitches are
   only counted. Checked in every scheduled run, and within minutes when job-radar's optional mail watch sees
   new mail that looks like an invitation (`quick.yml` with `act=mail`).

## Layout

| Path | What |
| --- | --- |
| `engine/run.ts` | entry point, one step per workflow input |
| `engine/steps/` | pick, tailor, prepare, review (Slack), submit, queue (extension inbox/outbox), mail, applied, tidy |
| `engine/forms/` | form reader/filler (`dom.ts`), answers (`answers.ts`), drafts, ATS adapters, account flow (not wired yet) |
| `engine/tailor/` | resume tailoring, PDF, cover letter |
| `extension/` | Chrome extension. `read.js` is generated from `dom.ts`, `answers.ts` and `draftable.ts`: run `npx tsx scripts/build-extension.ts` after changing them. `read.js` and `content.js` reach her Chrome by themselves (pushed to main); `background.js` / `manifest.json` changes need a manual update. |
| `profile/` | her data: profile, answers, resume, bullet bank, rules, ledger; `state/` holds one JSON per job |
| `scripts/` | dev tools: `page-probe` (read live pages), `form-survey` (rehearse the prepare step on the waiting jobs: nothing saved, sent or posted), `form-dry-run`, `account-recon` |

## Workflows

- `run.yml`: scheduled run; manual steps `check`, `recheck` (read every unfinished review's form again with
  today's code, update its Slack message in place, close closed/duplicate ones), `repost`, `poll`, `redraft`,
  `mailcheck`, `mailback`.
- `page-probe.yml`: read-only look at live pages (job sites cannot be reached from a dev sandbox); url `survey`
  runs `form-survey`.
- `quick.yml`: a send from her Chrome or a Slack button (no Claude, about a minute).
- `draft.yml`: written questions her Chrome found on a page.
- `test.yml`: typecheck, lint and tests on code changes (state commits do not run it, to save minutes).

Free Actions minutes are limited (2,000 a month): the run checks this month's real usage and starts no new work
past `limits.minutesStop`. GitHub's own schedule has been unreliable: job-radar's Slack watcher starts `run.yml`
when a slot passes without a run, and `profile/state/slot.json` keeps a late scheduled run from doing the same
slot twice. Claude usage per run (calls, tokens, API-equivalent cost, refusals) is kept in
`profile/state/usage.json`, since her plan's meter is shared with other projects.

## Develop

    npm ci --ignore-scripts
    npm run check          # typecheck + lint + tests
    npx tsx engine/run.ts pick --dry-run
