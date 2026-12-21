# Operational footprint — frontend

**Date:** 2026-12-21
**Status:** Done — approved and built 2026-12-21, on branch `feat/operational-footprint` (not merged)
**Backend plan (done, pushed):** `Centriton/.claude/plans/operational-footprint.md` (commit `902d9fb`, branch `feat/operational-footprint`)
**UI mockup (approved):** https://claude.ai/artifact/1HjbhwkJ41po4GRKX55TLX

## Goal

Show the "Where you operate" box from the mockup:
- onboarding Review step (between the field grid and the Shariah / subsidiaries / sukuk boxes),
- Company Profile → Company Details card (admins edit, everyone else sees a read-only list).
Country rows with city tags; "Add country" opens a searchable list (same picker on both pages);
AI chip when the AI filled it; small "HQ" tag on the city that matches HQ city.

## Backend contract it uses

- `GET /api/v1/lookups/operating-countries` → `{countries: [{code, name}], total}`
- `GET /api/v1/companies/me` → `operational_footprint: [{country_code, cities}]` (`[]` when empty)
- `POST /api/v1/auth/onboarding` and `PATCH /api/v1/companies/me` accept `operational_footprint`;
  422 `operational_footprint: …` on bad input.
- `POST /auth/onboarding/extract-profile` returns `operational_footprint` (or null) in `fields`.

## Steps

1. Branch `feat/operational-footprint` from `pre-staging` (leave the uncommitted `.gitignore` change alone).
2. **Types:** `FootprintCountry {country_code, cities}`; `operational_footprint` on `Company`,
   `CompanyEditableFields`, `OnboardingPayload` (optional), `ExtractedCompanyProfile`,
   `ExtractionProfile`; `OperatingCountry` + response in `types/lookups.ts`.
3. **API:** `lookups.operatingCountries()` in `lib/api.ts`.
4. **New component** `components/profile/OperationalFootprintField.tsx` (one component, both pages):
   - props: `value`, `onChange`, `hqCity`, `readOnly`, `aiFilled`
   - loads the country list itself (fails soft: shows "Couldn't load the country list" and the rest
     of the form keeps working)
   - add a city with Enter (or comma); trims; ignores repeats in any case; × removes it
   - "Add country" = shadcn `Popover` + `Command` search (already in `components/ui`);
     countries already added are disabled and marked "Added"
   - bin icon removes a country; summary pill "3 countries · 4 cities"; empty state text
   - `readOnly`: plain list "Saudi Arabia — Riyadh, Jubail"
   - styles as small `.fp-*` classes in `index.css`, reusing the existing tokens
5. **Onboarding (`OnboardingPage.tsx`):** `footprint` state; filled from the company row
   (`applyCompany`) and from Analyse (`applyExtracted`) when not empty; new AI field `'footprint'`
   in `AiField`, `aiFieldsFromCompanyRow`, `aiFieldsFromExtraction`, `anyAiChipShown`; sent in
   `buildPayload` as `operational_footprint`; a help "i" text (`HelpFor`). Optional — never blocks
   Continue.
6. **Profile (`CompanyDetailsCard.tsx`):** add to `EDITABLE_FIELDS`; new section "Operational
   Footprint" above the Description block; `readOnly` when `!canEdit`. Save sends it only when it
   changed (existing diff); a 422 shows in the existing error box.
7. **Tests (vitest):** component (add/remove city and country, repeat ignored, Enter adds, already
   added disabled, read-only list, list load failure); onboarding sends `operational_footprint`
   and shows the AI chip after Analyse; profile PATCH carries it; non-admin sees read-only; existing
   onboarding/profile tests still pass (update their `@/lib/api` mocks where the new lookup is missing).
8. `npm run lint`, `npx tsc --noEmit`, `npx vitest run`; check the page in the browser against dev.
9. Commit + push the branch (when asked). Obsidian notes: `Features/Operational Footprint.md`,
   `Current Status.md`.

## Ripple effects

- One extra small GET (≈249 rows) when the Review step or the profile card opens.
- **Needs the backend deployed first.** Without it the lookup is 404 (the box shows the soft
  error), and a save that sends the field fails on a database without the column.
  Deploy order: migration → backend → frontend.
- Existing tests that mock `@/lib/api` without `lookups.operatingCountries` would break → handled
  by the soft-fail load and by adding the mock.
- Nothing else in the app reads `operational_footprint`.

## Progress (2026-12-21)

Built:
- Types: `FootprintCountry` (`types/company.ts`), the field on `Company`, `CompanyEditableFields`, `ExtractionProfile`, `OnboardingPayload`, `ExtractedCompanyProfile`; `OperatingCountry` + `OperatingCountriesResponse` (`types/lookups.ts`).
- `lookups.operatingCountries()` in `lib/api.ts`.
- `lib/operationalFootprint.ts`: small pure helpers (add/remove country and city, summary). Same limits as the backend (50 cities, 100 characters).
- `components/profile/OperationalFootprintField.tsx`: the box (rows, city tags, HQ mark, searchable "Add country", read-only list). If the country list fails to load, it shows an error line and still lets you edit cities.
- `.fp-*` styles in `index.css`.
- OnboardingPage: `'footprint'` AI field, prefill from the company row and from the AI extraction, AI chip, "i" help, sent in the onboarding payload (`[]` when empty).
- CompanyDetailsCard: `operational_footprint` in `EDITABLE_FIELDS`, the box above Description, read-only for non-admins.

Checks:
- New tests: `operational-footprint-field.test.tsx` (13), `onboarding-footprint.test.tsx` (4), `company-details-footprint.test.tsx` (3) — all pass.
- Full `npx vitest run`: 2015 passed, 2 failed. The 2 failures (`upload-reports` 50 MB test, `spark-license-key-page`) fail the same way on clean `pre-staging`.
- `tsc`: no new errors (45 old ones, same as `pre-staging`). `eslint`: no errors in changed files (3 old errors elsewhere).
- Browser check on local (`/profile/company`, testing_qa): search, add Saudi Arabia, add Riyadh (HQ mark) and Jubail; no console errors. Not saved.

Not done yet: onboarding not clicked through in the browser (covered by tests); PR not opened.
