// Where reopening a draft board report should land.
//
// It used to always open on Sources, even for a report that was already on
// Review — the user had to click Continue three times to get back.

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  boardResumeHref,
  lastBoardStep,
  rememberBoardStep,
} from '@/pages/annual-report/board-resume';

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe('reopening a draft board report', () => {
  it('opens on Sources when no step was saved', () => {
    expect(boardResumeHref('rep-1')).toBe('/board-report/rep-1/sources');
  });

  it('opens on the step it was last open on', () => {
    rememberBoardStep('rep-1', 'preview');
    expect(boardResumeHref('rep-1')).toBe('/board-report/rep-1/preview');
  });

  it('keeps each report separate', () => {
    rememberBoardStep('rep-1', 'outline');
    rememberBoardStep('rep-2', 'report');
    expect(lastBoardStep('rep-1')).toBe('outline');
    expect(lastBoardStep('rep-2')).toBe('report');
  });

  it('forgets a step saved more than 7 days ago', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-01T00:00:00Z'));
    rememberBoardStep('rep-1', 'preview');
    vi.setSystemTime(new Date('2026-11-09T00:00:00Z'));
    expect(boardResumeHref('rep-1')).toBe('/board-report/rep-1/sources');
  });

  it('falls back to Sources when the saved data is broken', () => {
    localStorage.setItem('centriton_board_steps', 'not json');
    expect(boardResumeHref('rep-1')).toBe('/board-report/rep-1/sources');
    localStorage.setItem('centriton_board_steps', JSON.stringify({ 'rep-1': { step: 'nonsense', savedAt: Date.now() } }));
    expect(boardResumeHref('rep-1')).toBe('/board-report/rep-1/sources');
  });
});
