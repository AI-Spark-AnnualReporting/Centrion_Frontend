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

import { SectionContent } from '@/components/quarterly/SectionContent';

describe('earnings segment grid (rows with cells only)', () => {
  it('prints labels and figures, never the internal row code', () => {
    const content = {
      title: 'أداء القطاعات',
      tables: [{
        title: 'القطاعات التشغيلية',
        matrix_columns: [{ key: 'Corporate', label: 'القطاع المؤسسي' }, { key: 'Upstream', label: 'قطاع المنبع' }],
        rows: [{
          code: 's07_segment_performance::custom__n4_external_revenue::8cba4584',
          label: 'الإيرادات الخارجية',
          cells: [{ key: 'Corporate', display: 'SAR 458M' }, { key: 'Upstream', display: 'SAR 268,626M' }],
          citation: { source_ref: 'p.2' },
        }],
      }],
    };
    const { container } = render(
      <SectionContent
        section={{
          section_code: 's07_segment_performance', title: 'أداء القطاعات', display_order: 4, source_type: 'Hybrid',
          mode: 'table', status: 'produced', content: JSON.stringify(content), feeder_status: 'ready', analysis: null,
        }}
      />,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('الإيرادات الخارجية');
    expect(text).toContain('قطاع المنبع');
    expect(text).toContain('268,626');
    expect(text).not.toContain('custom__n4');
  });
});

import { ReportLanguageContext } from '@/components/quarterly/SectionContent';
import type { ProducedSection } from '@/types/quarterly';

describe('the Metric header', () => {
  const section = {
    section_code: 's1', title: 'x', display_order: 1, source_type: 'Extraction', mode: 'table', status: 'produced',
    content: JSON.stringify({ rows: [{ label: 'Revenue', current_display: 'SAR 1M' }] }), feeder_status: 'ready', analysis: null,
  } as ProducedSection;
  it('reads البند on the Arabic page', () => {
    const { container } = render(
      <ReportLanguageContext.Provider value="arabic"><SectionContent section={section} /></ReportLanguageContext.Provider>,
    );
    expect(container.querySelector('th')?.textContent).toBe('البند');
  });
  it('stays Metric everywhere else', () => {
    const { container } = render(<SectionContent section={section} />);
    expect(container.querySelector('th')?.textContent).toBe('Metric');
  });
});

describe('annual parity: the Create Arabic button', () => {
  beforeEach(() => fetchWithAuth.mockReset());

  it('shows greyed out with annual’s reason before approval, and asks nothing', () => {
    const { getByRole } = render(<ArabicReportButton kind="earnings" companyId="c" reportId="e1" approved={false} />);
    const button = getByRole('button');
    expect(button).toBeDisabled();
    expect(button.textContent).toContain('Create Arabic');
    expect(button.getAttribute('title')).toBe('The client approves the report first, then the Arabic version can be created.');
    expect(fetchWithAuth).not.toHaveBeenCalled();
  });

  it('reads Open Arabic → once the Arabic exists', async () => {
    fetchWithAuth.mockImplementation(() => ok({ sections: [] }));
    const { findByText } = render(<ArabicReportButton kind="board" companyId="c" reportId="b1" />);
    expect(await findByText('Open Arabic')).toBeTruthy();
    expect(await findByText('→')).toBeTruthy();
  });

  it('Edit Arabic saves with PUT to each type’s URL', async () => {
    fetchWithAuth.mockImplementation(() => ok({ sections: [] }));
    await arabicEdition.save({ kind: 'board', companyId: null, reportId: 'b1' }, [{ section_code: 'BR02', text: 'نص' }]);
    const [url, init] = fetchWithAuth.mock.calls[0];
    expect(url).toBe('/api/v1/board/reports/b1/arabic');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ sections: [{ section_code: 'BR02', text: 'نص' }] });
  });
});
