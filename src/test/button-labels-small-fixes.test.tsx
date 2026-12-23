// The last small button fixes from the audit: each button says what it does,
// and none leads to a page or an action that does not exist.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const h = vi.hoisted(() => ({ user: { current: {} as Record<string, unknown> }, listThreads: vi.fn() }));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: h.user.current, actingCompany: null, refreshPermissions: vi.fn() }),
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  // Anything a test did not set up fails here, so no test can reach a real server.
  const offline = () => Promise.reject(new Error('offline'));
  const all = (own: Record<string, unknown>) =>
    new Proxy(own, { get: (target, key: string) => target[key] ?? offline });
  return {
    ...actual,
    communications: all({ listThreads: h.listThreads }),
    documents: all({ list: () => Promise.resolve({ documents: [] }) }),
    companies: all({}), quarterlyReports: all({}), reports: all({}), team: all({}), lookups: all({}),
  };
});

const { ThreadViewModal } = await import('@/components/communications/ThreadViewModal');
const { DashboardWorkspace } = await import('@/components/dashboard/DashboardWorkspace');
const { default: QuarterlyReportForm } = await import('@/components/reports/QuarterlyReportForm');
const { default: CommunicationHubPage } = await import('@/pages/CommunicationHubPage');

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function renderWithRoutes(page: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={page} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const ADMIN = { user_id: 'usr_1', role: 'admin', company_id: 'co-1', company_name: 'Acme',
  visible_features: ['quarterly_report'], permissions: {} };

beforeEach(() => {
  h.user.current = ADMIN;
  h.listThreads.mockReset().mockResolvedValue({ threads: [] });
});

describe('Communication Hub (F1, F25)', () => {
  const thread = (status: string) => ({
    thread_id: 't1', subject: null, report: { id: 'r1', title: 'Q1 2025', report_type: 'quarterly', status,
      generation: { state: 'ready', done: 3, total: 3, target: { kind: 'quarterly_report', id: 'r1' } } },
    owner: null, members: [], participants: [], last_message: null, updated_at: '2026-12-20T09:00:00Z',
    unread_count: 0, internal_count: 1, is_private: false, removed_at: null, can_review: true,
    assignment: { user_id: 'usr_1', full_name: 'Noura A', label: 'Chair', is_you: true },
  });

  it('Publish cannot be pressed, because publishing does not exist yet', async () => {
    h.listThreads.mockResolvedValue({ threads: [thread('in_review')] });
    renderWithRoutes(<CommunicationHubPage />);
    expect(await screen.findByRole('button', { name: /Publish \(coming soon\)/ })).toBeDisabled();
  });

  for (const [status, label] of [['in_review', 'Open as reviewer'], ['approved', 'View report']] as const) {
    it(`a report that is ${status} says "${label}"`, () => {
      const payload = { thread: thread(status), messages: [] } as unknown as
        React.ComponentProps<typeof ThreadViewModal>['initialPayload'];
      renderWithRoutes(<ThreadViewModal threadId="t1" initialPayload={payload} onClose={vi.fn()} onOpenReview={vi.fn()} />);
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    });
  }
});

describe('Your Documents, when empty (F21)', () => {
  it('takes an admin to the upload page', async () => {
    renderWithRoutes(<DashboardWorkspace company={null} companyName="Acme" />);
    fireEvent.click(await screen.findByRole('button', { name: /upload/i }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/upload-reports');
  });

  it('tells anyone else to ask the admin', async () => {
    h.user.current = { ...ADMIN, role: 'department_user' };
    renderWithRoutes(<DashboardWorkspace company={null} companyName="Acme" />);
    expect(await screen.findByText(/Ask your admin to upload reports\./)).toBeInTheDocument();
  });
});

describe('Quarterly form with an existing report (S3)', () => {
  function pickReport(metricsMode: string) {
    const reports = [{ id: 'r1', period: 'Q1-2025', generation_config: { metrics_mode: metricsMode } }];
    renderWithRoutes(<QuarterlyReportForm companyId="co-1" existingReports={reports} />);
    expect(screen.getByRole('button', { name: /what financial documents to upload/i })).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue('Select a reporting year…'), { target: { value: 'r1' } });
  }

  it('says Add documents and hides the financial files it would not send', () => {
    pickReport('custom');
    expect(screen.getByRole('button', { name: /Add documents/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Generate Report/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /what financial documents to upload/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open Extraction/ })).not.toBeInTheDocument();
  });

  it('points to the Extraction screen when the report uses its own financial files', async () => {
    pickReport('user');
    fireEvent.click(screen.getByRole('button', { name: /Open Extraction/ }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/quarterly-report/r1/extraction');
  });
});
