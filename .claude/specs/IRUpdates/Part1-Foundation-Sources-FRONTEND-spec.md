# IR Briefing — Part 1 (Foundation & Sources) — Frontend Integration Spec

**Covers:** Screen 1 (Inputs) only. Screens 2-4 (Sections/Comparative/Output) have no API yet — see "Not built yet" at the bottom. Give this doc to whoever builds the frontend, alongside the mockup ("Centriyon · IR Update Builder"). The mockup is the UX reference; this doc is the contract for what the real API actually returns. Where they disagree, this doc wins — the reconciliation notes below explain why.

**Base URL:** `{API_PREFIX}/ir-briefing` (same host/prefix as every other route, e.g. `/api/v1/ir-briefing`). **Auth:** same Bearer JWT as the rest of the app (`Authorization: Bearer <token>`), via `get_current_user` — nothing IR-Briefing-specific.

**report_type:** the DB value is `'ir_briefing'`, not `'ir_update'` — an internal naming detail, doesn't need to leak into UI copy (label maps already render it as "IR Briefing" wherever it appears).

---

## Reconciling the mockup with the real API — read this first

The mockup shows **6 separate upload cards** (Market data, Filings, Broker research, Shareholder register, Rating actions, IR calendar), each independently uploadable, and a `Live` provenance chip on several sections.

The real backend does **not** work that way, on purpose:

1. **No live external feeds, ever.** Every section is sourced from either our system (internal DB) or a document uploaded for that report run. There is no `Live` provenance value anywhere in the API. Don't render that chip — it doesn't exist. (The real provenance taxonomy lands with Part 4's outline/content API — not needed for Screen 1.)
2. **Figures are Excel-only, deterministically parsed — never guessed out of a PDF.** Every domain that's fundamentally tabular (market data, ownership, analyst coverage, rating actions, corporate actions, calendar) is **one multi-sheet XLSX workbook**, not 5 separate PDF cards. Only the Filings PDF remains as a real upload, and it's narrative-only (regulatory disclosure text) — it never contributes a number.
3. **So Screen 1 has 2 upload slots, not 6**, even though the mockup shows 6 tiles. You can still render 6 tiles visually if you want to keep the mockup's layout (one tile per domain, all pointing at the same workbook upload, all flipping to "done" together once that one upload completes) — that's a presentation choice, not an API constraint. The API only knows about 2 `filing_type` values.

| Mockup card | Real `filing_type` | Sheet name (if in the workbook) |
|---|---|---|
| Market data | `ir_data_workbook` | `Market Data` |
| Ownership / Shareholder register | `ir_data_workbook` | `Ownership` |
| Broker research / Analyst coverage | `ir_data_workbook` | `Analyst Coverage` |
| Rating actions | `ir_data_workbook` | `Rating Actions` |
| Corporate actions | `ir_data_workbook` | `Corporate Actions` |
| Dividend & capital returns | `ir_data_workbook` | `Dividend & Capital Returns` |
| IR calendar | `ir_data_workbook` | `IR Calendar` |
| Filings (Tadawul/CMA) | `ir_filings_tadawul` | — (PDF, narrative only) |

The exact workbook column schema per sheet ships with Part 2 (the parser) — not needed to build Screen 1's upload UI, which only needs to accept a file and a `type`.

---

## The Screen 1 flow, end to end

```
1. User fills the scope form (company, cadence, as-of date, audience, tone)
       │
       ▼
2. POST /ir-briefing/reports
       │  returns: report_id, period, prior_period, needs_comparison_upload
       ▼
3. Render upload tiles. needs_comparison_upload tells you which domains
   ALSO need a second ("comparison") upload for the prior period — most
   companies' FIRST IR Briefing will need it for every IR-only domain
   (market data, ownership, etc.), since those tables start empty. Later
   reports increasingly won't.
       │
       ▼
4. For each file the user picks:
   POST /ir-briefing/reports/{report_id}/sources/upload
       │  multipart: files[], type, period (omit for current, pass
       │  prior_period for a comparison upload)
       │  returns 202: run_id, poll_url, is_comparison_upload
       ▼
5. Poll GET /agent_runs/{run_id} every ~2s until status != 'running'.
   status='completed' → show the tile as done.
   status='failed' → show error_message, let them retry the upload.
       │
       ▼
6. Once required sources are uploaded, "Continue" moves to Screen 2.
   (No server-side gate on this yet in Part 1 — see note below.)
```

---

## `POST /ir-briefing/reports` — create the draft

**Body (JSON):**

| Field | Type | Required | Notes |
|---|---|---|---|
| `company_id` | string (UUID) | yes | |
| `cadence` | `"monthly"` \| `"quarterly"` | yes | Drives period math below. |
| `as_of_date` | string, ISO date (`"2026-07-31"`) | yes | The report's as-of date. |
| `audience` | `"board"` \| `"internal"` \| `"shareholder"` | no, default `"board"` | Gates which sections show later (Part 4) — not used by Screen 1 itself, but collect it here since it's a scope input. |
| `tone` | one of `REPORT_TONES` (`formal_corporate`, `investor_focused`, `data_driven`, `executive_summary`, `compliance_focused`, `strategic_visionary`, `simple_direct`) | no, default `"formal_corporate"` | Same tone vocabulary used everywhere else in the app — reuse whatever picker component already exists for earnings/quarterly. |

**201 response:**

```json
{
  "report_id": "b3f1...",
  "period": "Q2-2026",
  "prior_period": "Q1-2026",
  "needs_comparison_upload": {
    "system_financials": false,
    "market_data": true,
    "ownership": true,
    "analyst_coverage": true,
    "rating_actions": true,
    "corporate_actions": true,
    "calendar_events": true
  },
  "cadence": "quarterly",
  "audience": "board",
  "tone": "formal_corporate",
  "status": "draft"
}
```

- `period` — computed from `cadence` + `as_of_date`. Monthly → `"M-2026-07"`. Quarterly → `"Q3-2026"`. Display-format however you like; treat the raw string as opaque otherwise (pass it back verbatim wherever the API wants a period).
- `needs_comparison_upload` — **`true` means that domain's prior-period data was NOT found in our data and a comparison upload is needed to show a diff for it on Screen 3.** `false` means we already have it (either from an existing quarterly/earnings report for `system_financials`, or from an earlier IR Briefing/comparison upload for everything else) — no extra upload needed for that domain. If **every** value is `false`, skip the comparison-upload prompt entirely; the diff on Screen 3 will just work.

**Errors:**
- `422` — bad `cadence`/`audience`/`tone`/`as_of_date` (body: `{"detail": "..."}`, plain string message).
- `404` — `company_id` doesn't exist.
- `409` — an active (non-published/locked) IR Briefing draft already exists for this company+period:
  ```json
  {"detail": {"error": "An IR Briefing report for this period is already being processed.", "existing_report_id": "..."}}
  ```
  On 409, offer "resume that draft" using `existing_report_id` rather than creating a second one.

---

## `GET /ir-briefing/reports` — dashboard list

`?company_id=` (optional, defaults to caller's own company) `&status=` (optional) `&limit=` (default 50, max 200).

```json
{
  "reports": [
    {
      "report_id": "b3f1...",
      "report_type": "ir_briefing",
      "title": "IR Briefing",
      "cadence": "quarterly",
      "audience": "board",
      "tone": "formal_corporate",
      "period": "Q2-2026",
      "status": "draft",
      "action": "Continue",
      "version": "v1.0",
      "generated_at": "2026-08-02T09:00:00Z",
      "updated_at": "2026-08-02T09:00:00Z",
      "approved_at": null,
      "locked_at": null
    }
  ]
}
```

`action` is a pre-computed button label (`"Continue"` for draft/pending_approval, `"View"` for approved/published/locked) — just render it, don't re-derive the logic client-side.

---

## `POST /ir-briefing/reports/{report_id}/sources/upload` — upload a file

**Multipart form:**

| Field | Type | Required | Notes |
|---|---|---|---|
| `files` | file[] | yes | One or more files in one call. |
| `type` | `"ir_data_workbook"` \| `"ir_filings_tadawul"` | **yes** | No auto-detect — the caller always knows which tile the user dropped a file into. |
| `period` | string | no | Omit for a **current-period** upload (defaults to the report's own `period`). Pass the report's `prior_period` (from the create-draft response, or from `GET .../sources`) for a **comparison** upload. |

File extension is validated server-side: `ir_data_workbook` must be `.xlsx`/`.csv`; `ir_filings_tadawul` must be `.pdf`. Enforce the same client-side so the user gets instant feedback instead of a round-trip.

**202 response:**

```json
{
  "run_id": "8a2c...",
  "report_id": "b3f1...",
  "status": "running",
  "started_at": "2026-08-02T09:05:00Z",
  "poll_url": "/api/v1/agent_runs/8a2c...",
  "file_count": 1,
  "filing_type": "ir_data_workbook",
  "period": "Q1-2026",
  "is_comparison_upload": true,
  "estimated_duration_seconds": 60
}
```

Use `poll_url` verbatim as the polling URL — don't hand-build it.

**Errors:**
- `404` — report not found / not yours.
- `409` — report is locked (`status` in `locked`/`published`) — shouldn't happen from Screen 1 normally, but handle it (redirect to a read-only view).
- `422` — bad `type`, or a file's extension doesn't match its `type`, or no files attached.

---

## Polling: `GET /agent_runs/{run_id}`

Same generic poll endpoint every async upload/pipeline in the app uses — if the frontend already has a poller for earnings/quarterly uploads, reuse it verbatim.

```json
{
  "run_id": "8a2c...",
  "agent_name": "pipeline_run",
  "agent_class": "worker",
  "company_id": "...",
  "period": "Q1-2026",
  "status": "running",
  "elapsed_seconds": 4.2,
  "input_summary": {
    "report_id": "b3f1...",
    "report_type": "ir_briefing",
    "filing_type": "ir_data_workbook",
    "period": "Q1-2026",
    "file_count": 1,
    "file_names": ["market_data_q1.xlsx"],
    "trigger": "ir_briefing_source_upload"
  },
  "output_summary": null,
  "error_message": null,
  "triggered_by": "user_123",
  "created_at": "2026-08-02T09:05:00Z",
  "poll_url": "/api/v1/agent_runs/8a2c..."
}
```

Poll until `status` is `"completed"` or `"failed"`. On completion, `output_summary` looks like:

```json
{
  "results": [
    {"filename": "market_data_q1.xlsx", "status": "success", "document_id": "d4e5...", "word_count": 0, "chunk_count": 0, "table_count": 0}
  ],
  "total_uploaded": 1,
  "succeeded": 1,
  "failed": 0,
  "skipped": 0
}
```

`word_count`/`chunk_count`/`table_count` will be `0` for `ir_data_workbook` uploads (the workbook fast-path deliberately skips heavy text/table extraction — Part 2 re-reads the file directly) and non-zero for `ir_filings_tadawul` PDFs. Don't build any UI depending on those counts for the workbook case.

On `status: "failed"`, show `error_message`. A per-file failure inside a multi-file batch shows up as `status: "failed"` on that entry in `results` even if the overall run is `"completed"` — check both levels.

---

## `GET /ir-briefing/reports/{report_id}/sources` — what's been uploaded so far

Useful for resuming a draft (user navigates away and comes back to Screen 1).

```json
{
  "period": "Q2-2026",
  "prior_period": "Q1-2026",
  "sources": [
    {
      "document_id": "d4e5...",
      "filename": "market_data_q2.xlsx",
      "filing_type": "ir_data_workbook",
      "period": "Q2-2026",
      "is_comparison": false,
      "extraction_status": "completed",
      "uploaded_at": "2026-08-02T09:05:30Z"
    },
    {
      "document_id": "d4e6...",
      "filename": "market_data_q1.xlsx",
      "filing_type": "ir_data_workbook",
      "period": "Q1-2026",
      "is_comparison": true,
      "extraction_status": "completed",
      "uploaded_at": "2026-08-02T09:07:10Z"
    }
  ]
}
```

Use `is_comparison` to sort uploads back into the "current" vs "comparison" slot on re-entry — don't infer it from filename or order.

---

## What decides when "Continue" is enabled

**Not enforced server-side in Part 1** — there's no endpoint yet that says "this draft has enough sources to proceed." Recommended client-side rule until Part 4 (outline) exists to actually validate it: enable Continue once at least the current-period `ir_data_workbook` has `extraction_status: "completed"` in `GET .../sources`. `ir_filings_tadawul` and comparison uploads are nice-to-have, not blocking, at this stage — sections with genuinely no source will just render empty later (never fabricated), which is expected behavior per the platform's design, not a bug to prevent here.

---

## Not built yet — don't wire these

- Screen 2 (Sections) — no outline/content API. Coming in Part 4.
- Screen 3 (Comparative) — no diff endpoint. Coming in Part 3.
- Screen 4 (Output) — no assembly/export/approve API. Coming in Parts 5-6.
- Figure values themselves (share price, ownership %, etc.) — nothing reads the uploaded workbook yet. Part 2 does the actual parsing into the `ir_market_data`/`ir_ownership`/etc. tables; until then, an uploaded workbook sits in storage with `extraction_status: "completed"` but its numbers aren't queryable anywhere.

If the frontend build gets ahead of the backend on any of these, treat it as a mock/storybook state, not a real integration — the request/response shapes for Parts 2-6 aren't finalized and will get their own spec doc here as each part ships.
