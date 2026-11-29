# Create Reporting Cycle: swap the big error panel for a toast

## Context
The first fix for QA's ticket added a large red "Fix 3 things" panel above the Create button.
The user found it too heavy and wants a toast instead, shown for longer than normal.
Uncommitted work on `pre-staging` (Centrion_Frontend) is being revised — nothing pushed.

## What the user will see
- Click **Create Cycle** with problems → a red toast in the app's usual toast spot (same style as
  every other error toast, `variant: 'destructive'` from `@/hooks/use-toast`):
  - Title: **"Fix 3 things to create this cycle"** (1 → "Fix 1 thing…")
  - Body: a short list — **Cycle Name** – Use at least 3 characters (you have 1). / **Fiscal Year** – …
  - Stays **10 seconds** (normal toasts are 5 s) with the countdown bar the app already draws; X closes it.
- The wrong fields **keep** their red border + small message underneath (that part stays — it's
  what tells the user *where* to fix). Cursor jumps to the first wrong field.
- Fix everything → the toast closes by itself.
- Clicking Create again → the old toast is replaced (the app allows one toast at a time), no pile-up.
- Server failure → the same kind of toast: "Couldn't create the cycle" + the server's message, 10 s.

## Changes
1. `src/pages/annual-report/CycleForm.tsx`
   - Remove `ErrorSummary`, `ServerErrorPanel`, `summaryRef`, `focusField`, and the `serverError` state.
   - On a failed click: `toast({ variant: 'destructive', duration: 10000, title, description: <ul>…</ul> })`,
     keep the returned `dismiss`, and focus the first wrong field.
   - When all field errors are gone, call that `dismiss` (small `useEffect`).
   - On create failure: same toast with the server message.
2. `src/index.css` — delete the `cf-summary*` classes; keep `cf-field-err` and the red focus ring.
3. `src/test/cycle-form-errors.test.tsx` — mock `@/hooks/use-toast`; replace panel checks with:
   toast called once with the right title + every field listed, `variant: 'destructive'`,
   `duration: 10000`; first wrong field focused; toast dismissed when all fixed; server error toast.
   Keep the `validateCycleForm` + red-field tests.
4. Run cycle-form tests + full vitest + tsc + eslint; screenshot the toast at 1440 and look at it.
5. Update plan copy `Centrion_Frontend/.claude/plans/cycle-form-error-summary.md` and the note
   `notes/Features/Cycle Form Errors.md`.

## Ripple effect
- Only this form. The shared toast system is used as-is (no change to `use-toast` or `toaster.tsx`),
  so every other toast in the app is untouched.
- One-toast-at-a-time limit: if another toast was showing, this one replaces it — same as everywhere else.
- `YearPicker`'s `invalid` prop and `cycleFormValidation.ts` stay as they are.

## Not handled
- Edit Cycle popup unchanged.
