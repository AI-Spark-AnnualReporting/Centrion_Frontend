# F31: warn before an uploaded document replaces edits
**Date:** 2026-12-23
**Status:** Approved and built 2026-12-23. Not committed. Not checked in a browser.
**Repo:** Centrion_Frontend, branch `fix/button-labels` (no separate branch)

## Problem
Board report, Preview page. "Replace the supporting document" uploads the file and then rewrites the whole section with AI (`produceSection(reportId, code, true)`). `true` skips the backend's protection for sections a person changed, so their text is lost with no warning.

## New behaviour
| Section | After choosing a file |
|---|---|
| Not changed by a person | Uploads and rewrites, same as today |
| Edited by hand, or refined with AI | Asks first |

Dialog: "Replace your changes?" / "You changed this section. Uploading <file name> will rewrite it, and your changes will be lost."
- **Keep my text**: nothing is uploaded, nothing changes.
- **Upload & rewrite**: same as today.

New button label: "Upload a document & rewrite this section".

## Steps
1. `board-helpers.ts`: add `isHumanAuthored(section)`: true when `feeder.edited` or `feeder.refined` is set. Same rule as `_is_human_authored` in the backend.
2. `BoardPreviewPage.tsx`: when a file is chosen for such a section, keep the file and show the dialog. Upload only after the user agrees.
3. Reuse `ApproveConfirmDialog`. Its main text is fixed ("By approving, you confirm the report content is final…"), so add optional `description` and `cancelLabel`. The defaults stay, so the approve dialogs do not change.
   - Same fix for the Outline page: its "Regenerate every section?" dialog wrongly shows that approval text today. Give it "This rewrites the sections and takes a few minutes."
4. Change the button label.
5. Tests: untouched section uploads straight away; edited and refined sections ask first; "Keep my text" uploads nothing; "Upload & rewrite" uploads once; the Regenerate dialog no longer shows the approval text.
6. Run lint, type check, build and all tests. Update `Features/Board Report.md` and `Current Status.md`.

## Results
- New tests `src/test/board-upload-confirm.test.tsx`: 7 of 7 pass.
- Full suite: 2,019 pass, 2 fail (`upload-reports` over 50 MB, `spark-license-key-page` Client ID). Both also fail on clean `pre-staging`.
- Build passes. Type errors 45 and lint problems 5, same as before.

## Not affected
- Empty sections ("Attach a supporting document"): there is no text to lose.
- Board member profiles (BR32): the backend adds people from a new CV to the saved table, so table edits stay.
- No backend, endpoint or database change.

## Known limits
- The old document stays on the report. Removing it would be separate work.
- There is no undo after the user agrees.
