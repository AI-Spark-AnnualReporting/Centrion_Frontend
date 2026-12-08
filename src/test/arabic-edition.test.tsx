import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';

const fetchWithAuth = vi.fn();
vi.mock('@/lib/api', () => ({ fetchWithAuth: (...args: unknown[]) => fetchWithAuth(...args) }));

import { arabicEdition, englishReportPath } from '@/lib/quarterlyArabicApi';
import { ArabicReportButton } from '@/components/quarterly/ArabicReportButton';

function ok(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
}

describe('Create Arabic URLs per report type', () => {
  beforeEach(() => {
    fetchWithAuth.mockReset();
    fetchWithAuth.mockImplementation(() => ok({ status: 'running', job_id: 'j', already_running: false }));
  });

  it('quarterly keeps the company in the URL', async () => {
    await arabicEdition.start({ kind: 'quarterly', companyId: 'c1', reportId: 'r1' }, true);
    expect(fetchWithAuth.mock.calls[0][0]).toBe('/api/v1/reports/c1/quarterly/r1/translate?first=true');
  });

  it('earnings and board use their own roots', async () => {
    await arabicEdition.start({ kind: 'earnings', companyId: null, reportId: 'e1' }, false);
    await arabicEdition.running({ kind: 'board', companyId: null, reportId: 'b1' });
    await arabicEdition.job({ kind: 'board', companyId: null }, 'j9');
    expect(fetchWithAuth.mock.calls.map((call) => call[0])).toEqual([
      '/api/v1/earnings/reports/e1/translate',
      '/api/v1/board/reports/b1/translate/running',
      '/api/v1/board/translation-jobs/j9',
    ]);
  });

  it('a missing Arabic edition is a 404 error with its message', async () => {
    fetchWithAuth.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ detail: 'This report has no Arabic version yet.' }), { status: 404 })));
    await expect(arabicEdition.get({ kind: 'earnings', companyId: null, reportId: 'e1' }))
      .rejects.toMatchObject({ status: 404, message: 'This report has no Arabic version yet.' });
  });

  it('English report pages per type', () => {
    expect(englishReportPath('quarterly', 'a')).toBe('/quarterly-report/a/report');
    expect(englishReportPath('earnings', 'a')).toBe('/earnings/a/report');
    expect(englishReportPath('board', 'a')).toBe('/board-report/a/report');
  });

  it('the button is hidden for a report that is already Arabic', () => {
    const { container } = render(
      <ArabicReportButton kind="board" companyId={null} reportId="b1" contentLanguage="arabic" />,
    );
    expect(container.textContent).toBe('');
  });
});
