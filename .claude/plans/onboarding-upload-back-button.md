# Onboarding: Back button on "Upload Reports" (step 5)

**Date:** 2026-12-07
**Status:** BUILT 2026-12-07, committed on `pre-staging` (39115e1), NOT pushed. Narrow-width rule dropped after screenshots: the row fits on one line down to 1024px and wraps naturally below that.
**Repo:** Centrion_Frontend only (`pre-staging`). No backend, no DB.

## Tasks
1. Add a Back button on step 5 (Upload Reports), styled like the other steps.
2. Make sure going back and forth costs nothing.

## What I found

### Step 5 has no way back
`UploadReportsStep` gets only `onProcess` and `onSkip` (`src/pages/OnboardingPage.tsx` ~line 1000). Steps 2–4 all have "← Back".

### Cost of moving between steps (checked in code)
| Step | Runs on its own when you return? | Costs only when you click |
|---|---|---|
| 1 Company Intel | nothing | "Analyse Document" = 1 AI call + saves the profile |
| 2 Review | nothing (form state lives in the page) | — |
| 3 Brand | a free DB read (colour palettes) | picking a logo = AI colour detection; guideline doc = text read, no AI |
| 4 Departments | a free static list | **nothing** — ticks only change the screen. The final list is sent once at the end, and departments + their AI prompts are created once, then (`provision_company_departments` in `POST /auth/onboarding`). The Spark lead-email preview has no AI and saves nothing. |
| 5 Upload | — | each file picked = AI check (annual/ESG) + saved to the Document Bank |

Heavy work (ingest, embeddings, dashboard data, departments, prompts, lead logins) all runs only after "Process Reports" / "Skip".

### The one trap a plain Back would create
Step 5 keeps the picked files and their check results in its OWN memory. A simple Back unmounts it, so on return the files are gone. The user re-picks, which means a **second AI check and a duplicate file in the Document Bank**.

## The change

### File 1: `src/pages/onboarding/UploadReportsStep.tsx`
- New optional prop `onBack?: () => void`.
- When `onBack` is given (onboarding only), the bottom becomes the same footer row every other step uses:
  `[← Back]` on the left, then on the right `Skip for now` (quiet text button) and `Process Reports & Build Dashboard →` (primary).
  - It replaces the two stacked full-width buttons on this step only, so step 5 finally looks like steps 2–4.
  - Narrow window: the row wraps, with Back staying on the left and the primary button taking the full row.
- Without `onBack` (the standalone in-app Upload Reports page): **unchanged**, byte-for-byte.
- Back works even while a file is still "Checking…". The check keeps running and its result is still there when you come back (see File 2).

### File 2: `src/pages/OnboardingPage.tsx`
- Pass `onBack={() => setStep('departments')}`.
- **Keep step 5 mounted once it has been visited**, just hidden while you're on another step. That keeps picked files, check results, "Use it anyway" choices and any in-flight check, so nothing is re-uploaded or paid twice.
  - It's a small wrapper: render it when `step === 'upload' || uploadVisited`, and hide it when `step !== 'upload'`.

### File 3: `src/index.css`
- One small footer class for the step-5 row (reusing the `.ob-review-foot` grid pattern), plus the narrow-width rule.

### Tests: `src/test/onboarding-upload-back.test.tsx` (new)
- Back shows on onboarding and is gone on the standalone page.
- Back → Departments → Continue returns to step 5 with the picked file and its "✓ Annual report · FY-2024" line still there, and `validateReport` was called **once**.
- Back while a check is still running: the result lands, and is shown on return.
- Skip and Process still work and hand over the same files as before.
- Department ticks across back/forth: `POST /auth/onboarding` is sent once, with the final list only.

### Notes (last step)
- `notes/Features/Onboarding Upload Back Button.md`, `notes/Current Status.md`.

## What could break
- The standalone Upload Reports page: guarded by "only when `onBack` is passed" plus a test.
- Hidden step 5 still holds its file inputs. They're hidden, so they can't be clicked or tabbed to.
- Out of scope (already like this): "Replace" on a slot leaves the old file in the Document Bank.

## Checks before done
Run only my test files, tsc, eslint, and screenshots of step 5 at normal and narrow widths (headless loop). One commit on `pre-staging`, not pushed.
