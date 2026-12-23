# F10: correct button labels

**Date:** 2026-12-22
**Status:** Approved and built 2026-12-22 on `fix/button-labels` in both repos. Committed and pushed, not merged.
**Repos:** Centrion_Frontend and AIAnnualReporting-Frontend (both from `pre-staging`)
**Branch:** `fix/button-labels` in each repo
**Mockup:** https://claude.ai/artifact/5xYriuJpPXatFkVu9sLdBo (IDs below match it)

Only the words change. No click behaviour, colour, endpoint or DB change.
F10 does not name its button. W1 is the best guess and still needs confirming with the task's author.

## Centriyon
| ID | File (under src/) | Now | New |
|---|---|---|---|
| W1 | pages/CommunicationHubPage.tsx:2634, 2682 | New report | New conversation |
| W2 | pages/annual-report/BoardSectionsPage.tsx:350 | Review sections → | Continue to outline → (always) |
| W3 | pages/compliance/CertificatePage.tsx:502, 488, 284 | Download certified report (PDF) | Download certificate (PDF), or Download validation results (PDF) when not certified; fix both nearby texts |
| W4 | pages/ReportsPage.tsx:1327, 1573 | Run validator from DB / Run Validator | Use saved results / Open report; Add documents & re-run for uploads; Run Validator stays for new reports |
| W5 | components/reports/QuarterlyReportForm.tsx:3050 | Correct & re-upload | Got it |
| W21 | components/communications/NewThreadModal.tsx:1118 | Start thread | Start thread & send email, only in AI mode with external sharing on |
| W22 | pages/quarterly/OutlinePage.tsx:1254 | View report | Review sections (locked outline) |
| W23 | BoardSourcesPage:261, BoardSectionsPage:171, BoardPreviewPage:~437, BoardReportPage:~390 | Sections step | Outline step |
| W24 | pages/annual-report/BoardSetupPage.tsx:270 | Add source documents → | Create report & add documents → |
| W25 | pages/earnings/EarningsOutlinePage.tsx:~488 | Continue → | Build report → |
| W26 | pages/spark/SparkLicensesPage.tsx:385 | New key | Renew key (expired) / Upgrade key (active) |
| W27 | components/license/LicenseCard.tsx:142 | Change plan | Renew subscription (expired only) |
| W28 | components/dashboard/ActiveReportsCard.tsx:134 | All → | Open ESG Validator → |
| W29 | components/dashboard/DashboardBoard.tsx:344 | View Meeting → | View meetings → |

## AnnualReporting
| ID | File | Now | New |
|---|---|---|---|
| W1 | components/communication/CommunicationHub.tsx:3087, 3146 | New report | New conversation |
| W6 | app/(protected)/department/sessions/[id]/page.tsx:1264 | Reject | Not applicable |
| W7 | app/(protected)/department/page.tsx:537 | Skip | Start without documents |
| W8 | components/pm/kickoff-direction-screen.tsx:2117 | Approve & use | Approve & kickoff |
| W9 | components/pm/ShareWithClientButton.tsx:573 | Approve & continue | Approve response |
| W11 | app/(protected)/pm/cycles/[id]/page.tsx:787 | Awaiting Resubmit | View Submission |
| W12 | same file: 815, 1463, 1529, 2167, ~2213 | Nudge | Remind |
| W13 | app/(protected)/pm/cycles/[id]/report/page.tsx:267, 595, 597 | Re-assemble | Assemble again |
| W14 | app/(protected)/pm/cycles/[id]/claims/page.tsx:82, 100, 183 | Extract claims / Read the facts again | Read facts / Read facts again |
| W15 | create-design/CreateDesignShell.tsx:739, 952, 1103-1105; PageRenderPanel.tsx:461; TemplateCardGrid.tsx:63; lib/createDesignLoss.ts:136 | Re-extract / Re-render | Rebuild pages / Refresh preview; drop the AI model name |
| W16 | app/(protected)/department/sessions/[id]/page.tsx:~979 | Open | View files |
| W17 | app/share/[token]/page.tsx:1326 | Close this tab | Done, plus "You can close this tab" |
| W18 | app/review/[token]/page.tsx:346-348, 385 | Send | Send change request; batch text says "next batch" |
| W19 | app/(protected)/admin/cycles/[id]/page.tsx:815 | Re-resolve from current profile | Add missing sections |
| W20 | batch-1/page.tsx:316, components/report/BatchScreen.tsx:407 | Use Regenerate on each… | Open each one in the Report Builder and generate it there. |

## Left as they are
- "New report" in ESGModal.tsx:475 and QuarterlyReportForm.tsx:1620: these really create a report.
- "Review sections →" in BoardOutlinePage.tsx:513: it really opens the sections.
- "Reject" in QuestionnaireForm.tsx:478: it really rejects.
- "Approve & continue" in kickoff/page.tsx:920: it really continues.

## Not in F10
- W10: the label depends on whether a draft will be written, so it needs logic. Built separately on 2026-12-23, see `w10-continue-button-label.md` in the AnnualReporting frontend.
- Hiding View JSON (W15), a confirm before reminding all Leads (W12), files viewable after submission (W16), disabling Add missing sections when locked (W19).
- All F, S and K items in the mockup.

## Risk
`fix/stage-labels` is unmerged and edits some of the same AnnualReporting files. Whichever merges second may need small conflict fixes.

## Steps
1. Create `fix/button-labels` from `pre-staging` in both repos.
2. Change the Centriyon labels. Add or update tests for the labels that depend on state (W3, W4, W21, W26, W27).
3. Change the AnnualReporting labels.
4. Centriyon: run vitest, lint and build. AnnualReporting: run type check, lint, build and the existing lib tests. Compare any failure with `pre-staging`.
5. Search both repos for leftover old labels.
6. Update this plan, `Features/Button Labels.md` and `Current Status.md` in the Obsidian notes.
7. Show the diff. Commit and push only when asked.

## Result (2026-12-22)
- All 28 items changed. New tests: `src/test/button-labels.test.tsx`, plus cases in `licensing.test.tsx` and `spark-licenses-popup.test.tsx`. `earnings-outline.test.tsx` now looks for "Build report →".
- W3 uses the page's own "cleared for publication" rule (certified and gate open).
- W15 also covers `CreateDesignRail.tsx` and a notice in `PageRenderPanel.tsx`, which used the same old words.
- W26: "New key" stays for states other than expired and active.
- Centriyon: 2,012 tests pass, 2 fail (`upload-reports`, `spark-license-key-page`). Both also fail on clean `pre-staging`.
- AnnualReporting: type check, build and all 26 lib tests pass.
- Open: W17 "Done" still only tries to close the tab, so the dialog stays open if the browser blocks it.

## Same label elsewhere (2026-12-23)
A second search across both apps and the email buttons found two buttons with the old wording:
- Centriyon `CycleDetailPage.tsx`: "Re-resolve from current profile" is now "Add missing sections".
- AnnualReporting `validation/page.tsx`: "Re-assemble & validate" is now "Assemble again & validate". Messages and tooltips that said "re-assemble" match it.
- The email buttons in both backends were correct.
