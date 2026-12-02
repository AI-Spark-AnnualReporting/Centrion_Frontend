// Remembers which step of a draft board report the user last had open, so
// reopening the report lands there instead of always on Sources.
//
// The server only says "draft" or not — it cannot tell Sources from Review —
// so this lives in the browser. It is a hint: when it is missing (another
// browser, cleared storage, a teammate's report) the report opens on Sources,
// which is what always happened before this existed.
//
// Same idea as src/pages/earnings/earnings-resume.ts.

import { useEffect } from 'react';

export type BoardStep = 'sources' | 'sections' | 'outline' | 'preview' | 'report';

const BOARD_STEPS: BoardStep[] = ['sources', 'sections', 'outline', 'preview', 'report'];
const STORAGE_KEY = 'centriton_board_steps';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_REPORTS = 50;

interface SavedStep {
  step: BoardStep;
  savedAt: number;
}

/** Read every saved step from local storage. Returns {} if storage is empty, broken or blocked. */
function readSavedSteps(): Record<string, SavedStep> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, SavedStep>;
  } catch {
    return {};
  }
}

/** Save that `reportId` was last open on `step`. Keeps only the newest 50 reports. */
export function rememberBoardStep(reportId: string, step: BoardStep): void {
  if (!reportId) return;
  const saved = readSavedSteps();
  saved[reportId] = { step, savedAt: Date.now() };

  const newestFirst = Object.entries(saved).sort((a, b) => b[1].savedAt - a[1].savedAt);
  const kept = Object.fromEntries(newestFirst.slice(0, MAX_REPORTS));
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
  } catch {
    // Storage full or disabled — this is only a hint, never a blocker.
  }
}

/** The step `reportId` was last open on, or undefined if none was saved in the last 7 days. */
export function lastBoardStep(reportId: string): BoardStep | undefined {
  const saved = readSavedSteps()[reportId];
  if (!saved || !BOARD_STEPS.includes(saved.step)) return undefined;
  if (typeof saved.savedAt !== 'number') return undefined;
  if (Date.now() - saved.savedAt > MAX_AGE_MS) return undefined;
  return saved.step;
}

/** Where to open a draft board report: its last step, or Sources if none is saved. */
export function boardResumeHref(reportId: string): string {
  const step = lastBoardStep(reportId) ?? 'sources';
  return `/board-report/${reportId}/${step}`;
}

/** Save `step` as this report's last step while the page is open. */
export function useRememberBoardStep(reportId: string | undefined, step: BoardStep): void {
  useEffect(() => {
    if (reportId) rememberBoardStep(reportId, step);
  }, [reportId, step]);
}
