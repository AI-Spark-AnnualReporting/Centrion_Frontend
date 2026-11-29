# Fix: Command Center hero card doesn't adjust when the window shrinks

## Context
On `/dashboard` (Home tab) the blue company hero card breaks at narrower window widths:
the facts list (Ownership, Jurisdiction…) slides on top of the company name and
subline, "Aramco" breaks mid-word ("Aramc / o"), and left/right fact rows overlap.

**Why it happens** (all in `Centrion_Frontend/src/components/dashboard/DashboardWorkspace.tsx`, lines ~299–380):
1. Left column is fixed at 40% (`flex: 0 0 40%`) — too thin, so the name breaks mid-word.
2. Every fact label has a fixed `minWidth: 130` and every value has `whiteSpace: nowrap`, so a fact row can never shrink. When the card is narrow, the right list is wider than its space and spills left over the name.
3. The two columns never wrap — they stay side-by-side at any width.
4. The top row (hero + Disclosure Timeline) is a fixed 1.5 : 1 grid at every width.

Frontend only. No backend, no DB, no endpoints.

## Tasks
1. **Let the hero's two columns wrap** — inner split gets `flexWrap: 'wrap'`; left = `flex: '1 1 240px'`, right = `flex: '1 1 260px'`. Wide card → side by side (same look as now). Narrow card → facts drop *below* the name instead of on top of it.
2. **Let fact rows shrink** — label `minWidth: 130` → `minWidth: 110` with `flexShrink: 1`; value loses `nowrap` and gets `overflowWrap: 'anywhere'` so long values ("Tadawul (2222)") wrap inside their own row. Same change in both fact lists (left + right).
3. **Right column alignment** — keep right-aligned when side by side; the `marginTop: 18` stays. (When wrapped below, it simply starts at the left — no overlap.)
4. **Company name** — keep `overflowWrap: 'break-word'` (only needed for one giant word), but with task 1 the column is wide enough that "Aramco PVT" breaks between words, not inside them. Font size `32` → `clamp(24px, 2.2vw, 32px)` so it scales a bit on smaller screens.
5. **Top row stacks on small screens** — hero + Disclosure Timeline: switch the inline grid to Tailwind classes `grid grid-cols-1 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-5 items-stretch`. Below 1280px window width the timeline moves under the hero (full width each). At 1280+ it's exactly like today.
6. **Test** — new `src/test/dashboard-hero-layout.test.tsx`: renders the hero with a full company (all 11 facts + 3 flags) and a sparse one (name only); checks the split container wraps, no fact value has `nowrap`, and the top row has the stacking classes. (jsdom can't measure layout, so the real check is task 7.)
7. **Look at it with real eyes** — headless Chromium screenshots (per the screenshot loop note) at window widths 1920, 1440, 1280, 1100, 900; plus long name, Arabic name, sparse company. Confirm nothing overlaps or clips.
8. **Run** `npx vitest run` + `npx tsc --noEmit -p tsconfig.app.json` + eslint; compare with the known baseline (1 red earnings-setup test, 11 old tsc errors).
9. **Notes** — save plan to `Centrion_Frontend/.claude/plans/command-center-hero-responsive.md`; add a short `notes/Features/Command Center Hero Responsive.md` + a line in `notes/Current Status.md`.

## Files touched
- `src/components/dashboard/DashboardWorkspace.tsx` — only the hero block + the top-row grid (lines ~297–384). No logic/data changes; the facts list, order, colours and the left/right split stay the same.
- `src/test/dashboard-hero-layout.test.tsx` — new.
- Plan + notes files (above).

## Ripple effect (what else could change)
- `DashboardWorkspace` is the admin Home tab only; ESG/Board tabs and other roles' dashboards don't use this block → untouched.
- `DisclosureTimeline` component itself is not edited; it just gets more width when stacked (it's a vertical list, so that's fine).
- KPI row and rows below are separate grids → untouched.
- Example: at a 1440px window today the card looks like now; at 1100px the timeline drops under the hero and the hero's facts sit beside the name with room to spare; at ~900px the facts drop under the name.

## Git
Working on the current branch `pre-staging` (Centrion_Frontend), uncommitted until you say so. No branch switch.

## Not handled
- Phone widths (<768px) — app is desktop-only; it won't overlap there but isn't polished.
