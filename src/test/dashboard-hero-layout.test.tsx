/**
 * Command Center hero card must adjust to the window width.
 *
 * jsdom cannot measure real layout, so these tests check the CSS rules that make
 * the card responsive (wrapping columns, shrinkable fact rows, stacking top row).
 * The visual check is done with real screenshots.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Company } from '@/types/company';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'viewer', company_id: null } }),
}));

vi.mock('@/lib/api', () => ({
  adminConsole: { listDepartments: vi.fn().mockResolvedValue([]) },
  companies: { getMyCompany: vi.fn().mockResolvedValue(null), refreshReportStyle: vi.fn() },
  documents: { list: vi.fn().mockResolvedValue({ documents: [] }) },
}));

// The other dashboard cards fetch their own data; they are not part of this test.
vi.mock('@/components/dashboard/DisclosureTimeline', () => ({ DisclosureTimeline: () => <div>timeline</div> }));
vi.mock('@/components/dashboard/KpiCards', () => ({ KpiCards: () => null }));
vi.mock('@/components/dashboard/ActiveReportsCard', () => ({ ActiveReportsCard: () => null }));
vi.mock('@/components/dashboard/BoardMeetingsCard', () => ({ BoardMeetingsCard: () => null }));
vi.mock('@/components/dashboard/ShareholderCommsCard', () => ({ ShareholderCommsCard: () => null }));
vi.mock('@/components/dashboard/ReportingFrameworksCard', () => ({ ReportingFrameworksCard: () => null }));
vi.mock('@/components/dashboard/EsgComparisonsCard', () => ({ EsgComparisonsCard: () => null }));
vi.mock('@/components/dashboard/AskCopilotCard', () => ({ AskCopilotCard: () => null }));

import { DashboardWorkspace } from '@/components/dashboard/DashboardWorkspace';

/** A company with every hero fact and flag filled in. */
function makeFullCompany(): Company {
  return {
    id: 'c1',
    name: 'Aramco PVT',
    company_profile: 'private',
    jurisdiction: 'KSA',
    headquarter_city: 'dhahran',
    founded_year: 1988,
    employee_count: 76000,
    sector_name: 'Energy',
    reporting_currency: 'SAR',
    primary_language: 'en',
    fiscal_year_end_month: 10,
    listed_exchange: 'Tadawul (2222) — a deliberately very long exchange name to force wrapping',
    reporting_sector: 'general',
    website_url: 'https://www.aramco.com',
    is_shariah: true,
    has_sukuk: true,
    has_subsidiaries: true,
  } as unknown as Company;
}

/** Renders the dashboard inside a router (it uses useNavigate). */
function renderDashboard(company: Company | null, companyName = 'Fallback Co') {
  return render(
    <MemoryRouter>
      <DashboardWorkspace company={company} companyName={companyName} />
    </MemoryRouter>,
  );
}

describe('Command Center hero — responsive layout', () => {
  it('top row stacks to one column below xl and splits 1.5 : 1 at xl', () => {
    renderDashboard(makeFullCompany());
    const row = screen.getByTestId('dashboard-top-row');
    expect(row.className).toContain('grid-cols-1');
    expect(row.className).toContain('xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]');
    expect(row.getAttribute('style')).toBeNull(); // no fixed inline grid left behind
  });

  it('hero columns wrap instead of overlapping', () => {
    renderDashboard(makeFullCompany());
    const split = screen.getByTestId('hero-split');
    expect(split.style.flexWrap).toBe('wrap');
    const columns = Array.from(split.children) as HTMLElement[];
    expect(columns).toHaveLength(2);
    expect(columns[0].style.flex).toContain('240px');
    expect(columns[1].style.flex).toContain('260px');
  });

  it('fact values can wrap (no nowrap) and long values are still shown in full', () => {
    renderDashboard(makeFullCompany());
    const values = screen.getAllByTestId('hero-fact-value');
    expect(values.length).toBe(11);
    for (const v of values) {
      expect(v.style.whiteSpace).not.toBe('nowrap');
      expect(v.style.overflowWrap).toBe('anywhere');
    }
    expect(screen.getByText(/deliberately very long exchange name/)).toBeInTheDocument();
  });

  it('company name scales down on smaller screens', () => {
    renderDashboard(makeFullCompany());
    const name = screen.getByRole('heading', { level: 1, name: 'Aramco PVT' });
    // jsdom's CSS parser drops clamp(), so the style attribute is empty in tests;
    // assert the old fixed 32px size is gone instead (real check = screenshots).
    expect(name.style.fontSize).not.toBe('32px');
  });

  it('a sparse company (name only) renders without facts or crashing', () => {
    renderDashboard({ id: 'c2', name: 'Tiny Co' } as unknown as Company);
    expect(screen.getByRole('heading', { level: 1, name: 'Tiny Co' })).toBeInTheDocument();
    expect(screen.queryAllByTestId('hero-fact-value')).toHaveLength(0);
    // Only the left identity column is rendered.
    expect(screen.getByTestId('hero-split').children).toHaveLength(1);
  });

  it('an Arabic company name renders as-is', () => {
    renderDashboard({ id: 'c3', name: 'أرامكو السعودية' } as unknown as Company);
    expect(screen.getByRole('heading', { level: 1, name: 'أرامكو السعودية' })).toBeInTheDocument();
  });
});
