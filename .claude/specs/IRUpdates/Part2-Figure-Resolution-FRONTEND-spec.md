# IR Briefing — Part 2 (Figure & Data Resolution) — Frontend Integration Spec

**Covers:** figure resolution only. This is what powers the KPI numbers Screen 2 will eventually show (share price, P/E, dividend yield, leverage, etc.) — not the screen itself, and not yet the list-shaped data (ownership register, analyst coverage, rating actions, corporate actions, IR calendar). Read the "What this does NOT give you yet" section before wiring anything — it's the part most likely to trip up an integration here.

Builds directly on Part 1 — read `Part1-Foundation-Sources-FRONTEND-spec.md` first if you haven't. Same base URL, same auth.

---

## The one thing to understand before anything else

**`GET /ir-briefing/reports/{report_id}/figures` only returns SCALAR figures** — single numbers like closing price, P/E ratio, dividend yield, leverage. It does **not** return ownership holders, analyst coverage rows, rating actions, corporate action events, or IR calendar events, even though uploading the workbook already parses and stores all of that data.

Why: those 5 domains are inherently **lists** (multiple holders, multiple analysts, multiple events) — they don't fit a "one row per metric" shape at all, so they were never going to come back from a figures endpoint. The data exists now (in `ir_ownership`, `ir_analyst_coverage`, `ir_rating_actions`, `ir_corporate_actions`, `ir_calendar_events`), but there is **no read endpoint for them yet** — that ships with Part 4 (Outline & Section Producer), alongside the actual section content that renders them. If you build a "here's the ownership table" UI now, there is nothing to call for it — hold that part of Screen 2 until Part 4's spec lands.

What Part 2 gives you today is exactly: IR03 (share price/trading), IR04 (valuation/multiples), IR07 (revenue/net income), IR09 (dividend scalars — DPS, payout ratio, buyback amount), IR14 (debt/equity/leverage). That's it.

---

## When to call this

Right after Screen 1's uploads finish (per Part 1's flow) — call `GET .../figures` as the transition into Screen 2. It's lazy: the first call triggers resolution (parses whatever workbook is attached, computes everything, persists it); every call after that just reads back what's already there. Safe to call more than once — it won't re-parse or duplicate anything.

```
Screen 1 "Continue" clicked
       │
       ▼
GET /ir-briefing/reports/{report_id}/figures
       │  first call: resolves (parse + compute), then returns
       │  later calls: just returns what's stored
       ▼
Render Screen 2's KPI figures from `figures`.
If `parse_errors` is non-empty, show it — don't silently proceed as if
every workbook row was read cleanly.
```

---

## `GET /ir-briefing/reports/{report_id}/figures`

No parameters beyond the URL.

```json
{
  "report_id": "b3f1...",
  "total": 14,
  "parse_errors": [],
  "figures": [
    {
      "id": "f001...",
      "report_id": "b3f1...",
      "section_code": "IR03",
      "metric_key": "ir03_close_price",
      "label": "Close Price",
      "value": 40.0,
      "unit": "SAR",
      "period": "Q2-2026",
      "source_type": "uploaded",
      "selected_reason": "workbook: Market Data sheet, document d4e5...",
      "source_document_id": "d4e5...",
      "edited": false,
      "original_value": null,
      "edited_by": null,
      "edited_at": null,
      "created_at": "2026-08-02T09:10:00Z",
      "updated_at": "2026-08-02T09:10:00Z"
    },
    {
      "section_code": "IR04",
      "metric_key": "ir04_pe_ratio",
      "label": "P/E Ratio",
      "value": 10.0,
      "unit": "x",
      "source_type": "computed",
      "selected_reason": "derived: close_price / eps",
      "...": "..."
    }
  ]
}
```

**`parse_errors`** — a flat list of strings, e.g. `["document d4e5..., row 3: missing required 'pct_held'"]`. Non-empty means some workbook rows couldn't be read (missing required column/value, bad `rating_type`, etc.) — those specific rows were skipped, not fabricated. Surface this to the user; don't treat it as a hard failure (the figures that DID parse are still valid and returned).

**A section with no rows at all** (e.g. no `IR07` entries because the company has no quarterly/earnings report for this period, or no `IR04` entries because the workbook had no Market Data sheet) means that domain has nothing to show — never fill in a placeholder number. Render it as empty/pending on Screen 2.

### `source_type` — what it means for display

| Value | Meaning | Suggested treatment |
|---|---|---|
| `uploaded` | Straight from the workbook, unmodified | Show as-is |
| `system` | Pulled from an existing quarterly/earnings report (`qr_figures`) | Show as-is, maybe a small "from system" indicator |
| `computed` | Derived from other figures (e.g. P/E = price ÷ EPS) | Fine to show a "computed" badge — this is the real provenance taxonomy replacing the mockup's `Live` chip for this data |
| `edited` | Not a `source_type` value — see `edited: true` below | User-corrected — see PATCH |

### The full `metric_key` catalog (Part 2's scope only)

| metric_key | Section | Meaning |
|---|---|---|
| `ir03_close_price`, `ir03_day_low`, `ir03_day_high`, `ir03_wk52_low`, `ir03_wk52_high`, `ir03_volume`, `ir03_market_cap` | IR03 | Straight from the workbook's Market Data sheet |
| `ir04_pe_ratio` | IR04 | Computed: close_price ÷ EPS |
| `ir04_dividend_yield` | IR04 | Computed: DPS ÷ close_price |
| `ir07_revenue`, `ir07_net_income` | IR07 | From the existing quarterly/earnings pipeline |
| `ir09_dps`, `ir09_payout_ratio`, `ir09_buyback_amount` | IR09 | From the workbook's Dividend & Capital Returns sheet. `payout_ratio` may be `source_type: "uploaded"` (given directly) OR `"computed"` (DPS ÷ EPS) depending on whether the workbook supplied it — don't assume one or the other. |
| `ir14_total_debt`, `ir14_total_equity` | IR14 | From the existing quarterly/earnings pipeline |
| `ir14_leverage` | IR14 | Either `"system"` (an existing debt-to-equity figure) or `"computed"` (total_debt ÷ total_equity) — same either/or as payout_ratio above |

Don't hardcode "IR04 always has exactly 2 rows" anywhere — any of these can simply be absent if an input was missing. Render whatever's present; render nothing (not a zero, not a dash you invented) for what's absent.

---

## `POST /ir-briefing/reports/{report_id}/figures/reresolve`

Same response shape as the `GET`. Call this explicitly after the user uploads a **replacement** workbook (e.g. they realized the first one had an error and re-uploaded) — the `GET` only auto-resolves when the figures table is empty, so a second workbook won't be picked up without calling this.

`409` if the report is locked.

---

## `PATCH /ir-briefing/reports/{report_id}/figures/{figure_id}` — manual correction

**Body:** `{"value": 41.5, "unit": "SAR"}` (`unit` optional).

Returns the updated figure row, now with `edited: true`, `original_value` set to whatever the value was before this edit, `edited_by`/`edited_at` populated.

**Important:** an edited figure is sticky — calling `reresolve` afterward will NOT overwrite it, even if the underlying workbook data changes. If the user wants to discard their edit and go back to the parsed value, there's no "undo" endpoint yet — that's a gap, not a design decision; flag it if you need it before Part 4.

---

## What this does NOT give you yet

- **Ownership, analyst coverage, rating actions, corporate actions, IR calendar** — data exists in the DB, no read endpoint. Part 4.
- **The Filings PDF's narrative content** (IR13 disclosure text, IR10 descriptions) — not touched by Part 2 at all. Part 4.
- **Sections/outline, content, Screen 2's actual layout** — Part 4.
- **Comparative diff (Screen 3)** — Part 3. Note this reads the raw domain tables directly for both periods, not this figures endpoint.
- **Export/approve (Screen 4)** — Parts 5-6.

If Screen 2 needs to show *something* today beyond the KPI numbers above, treat it as a placeholder — the real data/endpoint for it hasn't shipped.
