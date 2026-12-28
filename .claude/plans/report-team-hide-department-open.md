# Report team card: hide the department Open button

**Date:** 2026-12-28
**Repo:** Centrion_Frontend
**Branch:** `feat/spark-departments-workspace` (from `fix/date-time-display`)
**Status:** built and committed 2026-12-28, not pushed, not checked in a browser

## Why
Spark's PM now does the department work from "View Departments" on the PM's cycle
page (AIAnnualReporting-Frontend). The card still sent Spark to the old
department head page (`/hod/sessions/{id}`).

## Change
- `ReportTeamCard.tsx`: new prop `showDepartmentHead`, off by default. When off,
  department rows do not unfold: no arrow, no "Department head" line, no Open.
- The Project Manager's Open stays. The subtitle mentions only that workspace.
- Hidden, not removed (user's choice). To bring it back, pass
  `showDepartmentHead` in `CycleDetailPage.tsx`.

## Tests
`src/test/report-team-card.test.tsx`: one new test for the hidden state; the tests
that unfold a row switch the prop on.

## Pending migration
None.
