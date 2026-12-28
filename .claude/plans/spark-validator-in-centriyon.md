# Plan: Spark's Annual Report Validator inside Centriyon, and shared threads in Centriyon's Hub

**Date:** 2026-12-28
**Status:** Built 2026-12-28, tests pass, checked in the browser as Spark. Not committed.
**Repo:** Centrion_Frontend, plus one small change in AIAnnualReporting-Frontend (Part C). No backend, database, endpoint or Postman change.
**Branch:** `feat/spark-validator-in-centriyon`, from `feat/spark-departments-workspace` (the branch checked out now)
**Replaces:** the 2026-10-11 decision "Two validator pages, made to look the same", for Spark's menu link

## Why
Spark's "Annual Report Validator" menu item opens the Annual Reporting app, so the user leaves Centriyon. Centriyon already has the same page for company admins.

## What was checked
1. **Does it work for Spark with no company selected?** The server: yes. Both start and retry skip the license for Spark and need no company, and all 7 past Spark runs were made by accounts with no company. The Centriyon page: not yet. `ProtectedRoute` sends Spark without a company to Companies, except on the Translator.
2. **Do past validations show?** Only if they are recent. The list is by user, but the server takes the newest 20 runs first and then drops the ones made inside a report cycle (`list_uploaded_validations` in AIAnnualReporting). The "spark" account's newest external run is number 21, so its list is empty, on the old page too. Not fixed: needs approval (backend).
3. **Found: client records.** With a company selected, Centriyon sends that company with every call, and the run's AI usage would be recorded under that client (recorded, not charged). Today's link sends no company. The validator calls must keep doing that.
4. **Found: a bug from the sharing work (2026-12-28).** Spark's thread list now includes their private threads from every company. Centriyon's Hub shows them but opens them as the selected company, so one from another company fails with "That conversation is no longer available".

## Part A: the validator stays in Centriyon
1. `App.tsx`: allow `spark_internal` as well as `admin` on `/annual-report-validator`.
2. `ProtectedRoute.tsx`: Spark may open it before picking a company, like the Translator.
3. `Sidebar.tsx`: Spark's item goes to `/annual-report-validator` and highlights when open.
4. `api.ts`: the four `sarValidator` calls use the existing `noActingCompany` option.
5. Remove `sparkStudioUrl` if nothing else uses it, and correct the comments that describe the old link.

The page in Annual Reporting stays, so old links and bookmarks still work.

## Part B: shared threads in Centriyon's Hub
1. `api.ts`: add `link_path`, `company_id` and `company_name` to the thread types. Thread calls (open, reply, attach, mark read, add and remove people, members) can take the thread's own company.
2. `CommunicationHubPage.tsx`: on a shared thread, show the company name and "PAGE" instead of "PDF". "External" and "Publish" stay as they are (user's choice, 2026-12-28).
3. `ThreadViewModal.tsx`: open the thread as its own company, hide "View report" (a shared page has no report), keep "Send externally", and list the Spark team when Spark adds people (`for_share=true`).
4. Add "Open page". It opens the page in Annual Reporting in a new tab, with the thread's company, using the existing `openSarInNewTab`. For Spark that switches the active company in Annual Reporting, so it warns first. A company user gets no button for the department pages only Spark can open.

## Part C: put "External" back in Annual Reporting's Hub
The sharing work hid "External" and "Publish" on shared threads there (`CommunicationHub.tsx`, not committed). Show both again, so the two Hubs match. Check that External opens and works on a shared thread, without sending an email.

## Tests
- Sidebar: the existing test for Spark's link changes, because the link itself changes. It will check that the click stays in Centriyon.
- Route: Spark opens the page with and without a company. A company PM still can't.
- Validator calls send no company, even with one selected.
- Hub: a shared thread shows the "PAGE" label and still has External; a normal thread is unchanged; a thread from another company opens and takes a reply.
- Full frontend suite, type check and lint, compared with the code before the change.
- Browser, as Spark: open the validator with and without a company and see past validations; open the two `testing_qa` test threads while another company is selected. No new validation run, because each one costs AI usage.

## Risks
- Company admins use the same validator page. Their menu, license limit and access don't change.
- Part B needs the sharing backend (`feat/share-internal-members`) and its migration. Part A needs neither and can go live alone.

## Last steps
- Update this plan, the Obsidian notes (`Current Status`, `Decisions`, `Share with Internal Members`) and the older `annual-report-validator-link.md`.
