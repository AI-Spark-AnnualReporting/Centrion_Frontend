# F27: say when an investor email was not sent
**Date:** 2026-12-23
**Status:** Approved and built 2026-12-23. Not committed. Not checked in a browser.
**Repo:** Centrion_Frontend and AIAnnualReporting-Frontend, branch `fix/button-labels`

## Problem
The backend replies to "Send email" with `delivery_status`: `sent`, `failed` or `skipped` (email turned off, or no usable address). The Email investors pop-up ignored it and always said "Email sent". Two other Centriyon pop-ups handled `failed` but showed `skipped` as sent.

## Steps
1. Add `delivery_status` to the create and update email response types (both apps). In AnnualReporting, `useSaveSend` passes it on.
2. Email investors (both apps): "Email sent" only for `sent`. Otherwise keep the window open with the text, and show why.
3. Forget the saved id after a send that did not go out. The backend locks an email after a send attempt, so a retry must be a new email.
4. Centriyon `SendExternalModal` and `NewThreadModal`: handle `skipped`.
5. Tests, type check, lint, build. Update the notes.

## Results
- New tests `src/test/email-send-outcome.test.tsx`: 12 of 12 pass. They cover Centriyon only; the AnnualReporting pop-up has no screen tests.
- Centriyon full suite: 2,031 pass, 2 fail (`upload-reports` over 50 MB, `spark-license-key-page` Client ID). Both are older failures, not from this change.
- Centriyon: build passes, 45 type errors (same as before), no new lint problems.
- AnnualReporting: no type errors, build passes (webpack, in a temporary copy), 28 of 28 lib test files pass, no new lint problems.

## Known limits
- `SendExternalModal` still closes after a send that did not go out, and the backend still writes "sent this via email" in the conversation.
- The backend does not say which addresses failed, so a retry goes to everyone still listed.
- History still shows a failed email as "Tracked". That needs a backend change.
