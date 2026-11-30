# Board Report — reopen at the step you left off

**Date:** 2026-11-30
**Repo:** frontend only (`Centrion_Frontend`)
**Status:** Done (2026-11-30) — not committed. Tests pass (5 new, 91 board total); checked in the browser.

## The problem

The Board Report flow is: Setup → 1 Sources → 2 Sections → 3 Outline → 4 Review (Preview) → 5 Report.

When you reopen a **draft** board report, it always opens on **step 1, Sources**, no
matter how far you got. Two places do this:

1. The report cards under "Your board reports" on the Board Report page
   (`src/pages/annual-report/BoardSetupPage.tsx`, around line 300).
2. The "Continue existing report" button in the yellow banner that shows when you try
   to create a second report for a year that already has one
   (`BoardSetupPage.tsx`, around line 240).

**Checked in the browser (2026-11-30):** company "Aramco Danial", FY 2024 draft, with 28
sections already written. Clicking its "Continue →" card opened Sources, which even says
"This report has been generated, so its source documents are read-only". The user then has
to click Continue three or four times to get back to where they were.

Approved and in-review reports are not affected. They already open on step 5, Report.

## Why it happens

The server only tells us whether a board report is `draft` or not. It doesn't say which
step the user reached. So the page has nothing to go on and always picks Sources.

## The fix — same as Earnings already does

Earnings had the same problem and solved it in `src/pages/earnings/earnings-resume.ts`.
Each step page writes "this report was last on step X" into the browser's local storage.
Reopening the report reads that and goes to step X. We do the same for board reports.

### Step 1 — New file `src/pages/annual-report/board-resume.ts`

A small file with four plain functions:

- `rememberBoardStep(reportId, step)`: saves "report `reportId` was last on `step`" in
  local storage, with the time it was saved.
- `lastBoardStep(reportId)`: reads it back. Returns nothing if there is no saved step, the
  saved step is older than 7 days, or local storage is blocked.
- `boardResumeHref(reportId)`: the link to open a draft report at. It's the saved step if
  there is one, otherwise Sources (exactly what happens today).
- `useRememberBoardStep(reportId, step)`: a one-line hook each step page calls so the step
  is saved whenever the page is open.

Like Earnings, it keeps at most 50 reports, so the storage doesn't grow forever. Errors from
local storage are ignored, because this is only a hint and must never block the page.

**Why a new file instead of reusing the Earnings one:** the Earnings file also mixes in
earnings-only rules (which step a report is allowed to reach, based on `generated_at` and
`approved_at`). Board reports don't have those fields. Making one shared version would mean
reworking the Earnings code too, which is riskier than about 40 new lines.

### Step 2 — Save the step on each step page (one line each)

Add `useRememberBoardStep(reportId, '<step>')` near the top of each page:

| File | Step saved |
|---|---|
| `src/pages/annual-report/BoardSourcesPage.tsx` | `sources` |
| `src/pages/annual-report/BoardSectionsPage.tsx` | `sections` |
| `src/pages/annual-report/BoardOutlinePage.tsx` | `outline` |
| `src/pages/annual-report/BoardPreviewPage.tsx` | `preview` |
| `src/pages/annual-report/BoardReportPage.tsx` | `report` |

### Step 3 — Use it where a report is reopened (`BoardSetupPage.tsx`)

- **Report card:** a draft report opens at `boardResumeHref(report_id)` instead of
  `/sources`. A non-draft report still opens at `/report`, unchanged.
- **"Continue existing report" banner button:** opens at `boardResumeHref(conflict.reportId)`
  instead of `/sources`.

### Step 4 — A small test `src/test/board-resume.test.ts`

The same style as `src/test/earnings-resume.test.ts`. It checks:

- No saved step → Sources.
- Saved step → that step.
- A saved step older than 7 days → Sources.
- Broken data in storage → Sources, with no crash.

### Step 5 — Check in the browser

On "Aramco Danial" FY 2024: open the report, go to Review (step 4), go back to the Board
Report page, and click the card. It should open on Review. Then try a report that has never
been opened in this browser. It should still open on Sources.

### Step 6 — Notes

- Update `../Centriyon Notes/Features/Board Report.md` with a short "Reopen at last step" entry.
- Update `../Centriyon Notes/Current Status.md`.

## What changes for the user

- You close a draft board report on Outline. The next day you click its card, and it opens
  on **Outline**. Today it would open on Sources.
- A report you never opened in this browser (new computer, other browser, cleared data, or
  opened by a teammate) still opens on Sources, same as today.
- Approved and in-review reports: no change. They open on Report.

## What could go wrong (impact check)

- **The saved step is in this browser only.** Two people working on the same report each
  get their own last step. That's the same limit Earnings has, and in the worst case you
  land on Sources, which is what happens today.
- **A saved step that no longer fits.** Example: you were on Review, then someone
  regenerated the report. Every step page already shows its own state, with a way to go back
  (for example the Review page's empty state links to Sources), so you never land on a
  broken page. A step is also only ever saved while you were actually on it.
- **The stepper at the top:** no change. It already works out which steps are clickable
  from the page you are on.
- **No backend, database, endpoint or Postman changes.**

## Files touched

- New: `src/pages/annual-report/board-resume.ts`
- New: `src/test/board-resume.test.ts`
- Edited: `BoardSetupPage.tsx`, `BoardSourcesPage.tsx`, `BoardSectionsPage.tsx`,
  `BoardOutlinePage.tsx`, `BoardPreviewPage.tsx`, `BoardReportPage.tsx`
  (all in `src/pages/annual-report/`)
- Notes: `Features/Board Report.md`, `Current Status.md`

## Later, if needed

If the step has to follow the user across devices or teammates, the backend would save it
on the report row (one new column) and send it in the report list. Not needed for now.
