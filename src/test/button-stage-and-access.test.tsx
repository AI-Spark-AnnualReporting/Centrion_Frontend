// Buttons must match what is really possible: the right stage of the report, and
// only what this person may open. One test for each audit issue (F.. / S..).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const h = vi.hoisted(() => ({
  user: { current: {} as Record<string, unknown> },
  reportHub: vi.fn(), meetingsList: vi.fn(), getByPollUrl: vi.fn(), listReports: vi.fn(),
  getReport: vi.fn(), getOutline: vi.fn(), getCoverage: vi.fn(), listThreads: vi.fn(),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: h.user.current, actingCompany: null, refreshPermissions: vi.fn() }),
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/ScheduleMeetingModal', () => ({ default: () => <div>schedule-form</div> }));
vi.mock('@/components/reports/QuarterlyReportForm', () => ({ default: () => null }));
vi.mock('@/components/license/useLicenseRoom', () => ({ useLicenseRoom: () => ({ blocked: false, reason: '' }) }));
vi.mock('@/hooks/use-pipeline-poll', () => ({
  usePipelinePoll: () => ({ state: { phase: 'running', run: null, nodes: [], elapsedMs: 0 }, restart: vi.fn() }),
}));
vi.mock('@/pages/annual-report/useBoardCover', () => ({
  useBoardCover: () => ({ companyName: 'Acme', templateKey: null, brand: null, openPicker: vi.fn(), picker: null }),
}));
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  // Anything a test did not set up fails here, so no test can reach a real server.
  const offline = () => Promise.reject(new Error('offline'));
  const all = (own: Record<string, unknown>) =>
    new Proxy(own, { get: (target, key: string) => target[key] ?? offline });
  return {
    ...actual,
    getSectors: offline,
    lookups: all({}),
    team: all({}),
    companies: all({}),
    sarCycles: all({}),
    communications: all({ reportHub: h.reportHub, listThreads: h.listThreads }),
    meetings: all({ list: h.meetingsList }),
    agentRuns: all({ getByPollUrl: h.getByPollUrl }),
    reports: all({ list: h.listReports, getCoverage: h.getCoverage }),
    boardReports: all({
      getReport: h.getReport,
      getOutline: h.getOutline,
      getSections: () => Promise.resolve({ sections: [] }),
      getSubheadings: () => Promise.resolve({ sections: [], counts: {} }),
      getSources: () => Promise.resolve({ slots: [] }),
    }),
  };
});

const { ApiError } = await import('@/lib/api');
const { saveActivePipeline, loadActivePipeline } = await import('@/lib/active-pipeline');
const { canOpenModulePage } = await import('@/lib/features');
const { readBoardConflict } = await import('@/pages/annual-report/board-helpers');
const { AskCopilotCard } = await import('@/components/dashboard/AskCopilotCard');
const { BoardMeetingsCard } = await import('@/components/dashboard/BoardMeetingsCard');
const { ReportStartCards } = await import('@/components/dashboard/ReportStartCards');
const { GeneratingScreen } = await import('@/components/reports/GeneratingScreen');
const { ReportHubPanel } = await import('@/components/communications/ReportHubPanel');
const { default: MeetingsPage } = await import('@/pages/MeetingsPage');
const { default: ReportsPage } = await import('@/pages/ReportsPage');
const { default: ReportDetailPage } = await import('@/pages/ReportDetailPage');
const { default: BoardReportPage } = await import('@/pages/annual-report/BoardReportPage');
const { default: BoardOutlinePage } = await import('@/pages/annual-report/BoardOutlinePage');

function Where() {
  const { pathname, state } = useLocation();
  return <div data-testid="where">{pathname} {JSON.stringify(state)}</div>;
}

function renderAt(path: string, route: string, page: React.ReactNode, state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path={route} element={page} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

const ADMIN = {
  user_id: 'usr_1', role: 'admin', company_id: 'co-1', company_name: 'Acme',
  visible_features: ['quarterly_report', 'esg_validator', 'annual_report', 'board_meetings'],
  permissions: {
    board_meetings: { read: true, create: true },
    quarterly_report: { read: true, create: true },
  },
};
const VIEWER = { ...ADMIN, role: 'department_user', visible_features: ['quarterly_report'],
  permissions: { board_meetings: { read: true, create: false } } };

beforeEach(() => {
  for (const [name, mock] of Object.entries(h)) {
    if (name !== 'user') (mock as ReturnType<typeof vi.fn>).mockReset();
  }
  h.user.current = ADMIN;
  h.meetingsList.mockResolvedValue({ meetings: [] });
  h.listReports.mockResolvedValue({ reports: [] });
  localStorage.clear();
});

describe('module access (F28)', () => {
  it('checks the page the button opens, and the role where the route has one', () => {
    const user = (role: string, ...features: string[]) =>
      ({ role, visible_features: features }) as unknown as Parameters<typeof canOpenModulePage>[0];
    expect(canOpenModulePage(user('ir', 'quarterly_report'), '/reports/quarterly')).toBe(true);
    expect(canOpenModulePage(user('ir', 'quarterly_report'), '/reports')).toBe(false);
    expect(canOpenModulePage(user('ir', 'annual_report'), '/annual-report/cycles/1')).toBe(true);
    expect(canOpenModulePage(user('department_user', 'annual_report'), '/annual-report')).toBe(false);
  });

  it('locks the start cards this person cannot open', () => {
    h.user.current = VIEWER;
    render(<MemoryRouter><ReportStartCards /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Open Quarterly →' })).toBeEnabled();
    const locked = screen.getAllByRole('button', { name: '🔒 No access' });
    expect(locked).toHaveLength(2);
    locked.forEach((button) => expect(button).toBeDisabled());
  });
});

describe('meetings (F23, F24)', () => {
  const later = { id: 'm1', title: 'Board sync', meeting_date: '2099-01-10', meeting_time: '10:00:00',
    meeting_type: 'board_meeting', platform: 'zoom', participants: [], status: 'scheduled' };

  it('"Schedule one" opens the form, not just the list', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<BoardMeetingsCard />} />
          <Route path="/meetings" element={<MeetingsPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Schedule one →' }));
    expect(await screen.findByText('schedule-form')).toBeInTheDocument();
  });

  it('someone who cannot schedule sees no link, and no form', async () => {
    h.user.current = VIEWER;
    render(<MemoryRouter><BoardMeetingsCard /></MemoryRouter>);
    await screen.findByText(/No upcoming meetings/);
    expect(screen.queryByRole('button', { name: 'Schedule one →' })).not.toBeInTheDocument();
    renderAt('/meetings', '/meetings', <MeetingsPage />, { schedule: true });
    await waitFor(() => expect(h.meetingsList).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('schedule-form')).not.toBeInTheDocument();
  });

  for (const [who, user, canEdit] of [['an editor', ADMIN, true], ['a reader', VIEWER, false]] as const) {
    it(`shows Edit on a meeting to ${who}: ${canEdit}`, async () => {
      h.user.current = user;
      h.meetingsList.mockResolvedValue({ meetings: [later] });
      renderAt('/meetings', '/meetings', <MeetingsPage />);
      fireEvent.click(await screen.findByText('Board sync'));
      await screen.findAllByRole('button', { name: 'Close' });
      expect(screen.queryByRole('button', { name: 'Edit' }) !== null).toBe(canEdit);
    });
  }
});

describe('Ask Copilot (F30)', () => {
  it('cannot be pressed while the box is empty', () => {
    render(<MemoryRouter><AskCopilotCard /></MemoryRouter>);
    const ask = screen.getByRole('button', { name: 'Ask Copilot' });
    expect(ask).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'What changed?' } });
    expect(ask).toBeEnabled();
  });
});

describe('review panel (F26)', () => {
  const hub = (over: object) => ({
    report: { id: 'r1', status: 'draft', status_label: 'Draft' }, statuses: [], can_set_status: true,
    owner: null, thread_id: null, assignment: null, can_review: false, unread_count: 0, ...over,
  });
  const reviewer = { full_name: 'Noura A', label: 'Chair', is_you: false };
  const cases: [string, object, string][] = [
    ['never shared', {}, 'Share for review'],
    ['with a reviewer', { thread_id: 't1', assignment: reviewer }, 'Change reviewer'],
    ['sent back', { thread_id: 't1' }, 'Send for review again'],
  ];
  for (const [stage, over, label] of cases) {
    it(`${stage}: "${label}"`, async () => {
      h.reportHub.mockResolvedValue(hub(over));
      render(<MemoryRouter><ReportHubPanel reportId="r1" showStatus={false} /></MemoryRouter>);
      expect(await screen.findByRole('button', { name: label })).toBeInTheDocument();
      expect(screen.queryByText('Sent back for changes.') !== null).toBe(stage === 'sent back');
    });
  }
});

describe('Reports page (F35, F39)', () => {
  const saveRun = () => saveActivePipeline({ runId: 'run1', pollUrl: '/run1', reportId: 'r1', companyId: 'co-1',
    fileName: 'q1.pdf', estimatedDurationSeconds: null });
  const open = () => renderAt('/reports/quarterly', '/reports/quarterly', <ReportsPage />);

  it('says Watch progress only while the run is still going', async () => {
    saveRun();
    h.getByPollUrl.mockResolvedValue({ status: 'running' });
    open();
    expect(await screen.findByRole('button', { name: 'Watch progress' })).toBeInTheDocument();
  });

  it('offers the report once the run is done', async () => {
    saveRun();
    h.getByPollUrl.mockResolvedValue({ status: 'completed' });
    open();
    expect(await screen.findByText('Your report is ready')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open report' })).toBeInTheDocument();
  });

  it('drops a run that failed', async () => {
    saveRun();
    h.getByPollUrl.mockResolvedValue({ status: 'failed' });
    open();
    await waitFor(() => expect(loadActivePipeline()).toBeNull());
    expect(screen.queryByRole('button', { name: /Watch progress|Open report/ })).not.toBeInTheDocument();
  });

  it('an approved quarterly report says View, a draft says Continue', async () => {
    h.listReports.mockResolvedValue({ reports: [
      { id: 'a', period: 'Q1-2025', report_type: 'quarterly', status: 'approved' },
      { id: 'b', period: 'Q2-2025', report_type: 'quarterly', status: 'draft' },
    ] });
    open();
    expect(await screen.findByText('View →')).toBeInTheDocument();
    expect(screen.getByText('Continue →')).toBeInTheDocument();
  });
});

describe('opening and failing reports (F33, F38)', () => {
  it('opening a saved report says it is loading, not generating', async () => {
    h.getCoverage.mockReturnValue(new Promise(() => {}));
    renderAt('/reports/r1', '/reports/:reportId', <ReportDetailPage />);
    expect(screen.getByText('Loading report…')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to reports' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/reports');
  });

  it('a failed run with no real retry shows one button', () => {
    render(<GeneratingScreen phase="failed" onCancel={vi.fn()} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Back to Reports']);
  });
});

describe('board report (F32, S5, S6, S7)', () => {
  const openReport = () => renderAt('/board-report/r1/report', '/board-report/:reportId/report', <BoardReportPage />);
  const openOutline = () => renderAt('/board-report/r1/outline', '/board-report/:reportId/outline', <BoardOutlinePage />);

  it('does not offer Approve while the status is unknown; Retry finds out', async () => {
    h.getOutline.mockResolvedValue({ sections: [] });
    h.getReport.mockRejectedValueOnce(new Error('offline'));
    openReport();
    const retry = await screen.findByRole('button', { name: /Couldn't check status/ });
    expect(screen.queryByRole('button', { name: 'Approve & Lock' })).not.toBeInTheDocument();
    h.getReport.mockResolvedValue({ period: 'FY-2025', status: 'draft', locked: false });
    fireEvent.click(retry);
    expect(await screen.findByRole('button', { name: 'Approve & Lock' })).toBeInTheDocument();
  });

  it('goes back to the running job after a refresh', async () => {
    h.getReport.mockResolvedValue({ period: 'FY-2025', status: 'draft', locked: false });
    h.getOutline.mockResolvedValue({ sections: [], active_run: { run_id: 'run1', poll_url: '/run1' } });
    openOutline();
    expect(await screen.findByText('Writing your board report')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generate report' })).not.toBeInTheDocument();
  });

  it('says it updates the changed sections, not every section', async () => {
    h.getReport.mockResolvedValue({ period: 'FY-2025', status: 'draft', locked: false });
    h.getOutline.mockResolvedValue({ sections: [{ section_code: 'BR01', status: 'produced' }], active_run: null });
    openOutline();
    fireEvent.click(await screen.findByRole('button', { name: 'Update changed sections' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('so are sections where nothing changed');
  });

  it('knows when the report that already exists is approved', () => {
    const conflict = (status: string) =>
      readBoardConflict(new ApiError(409, 'Conflict', { detail: { existing_report_id: 'r9', existing_report_status: status } }, '/x'));
    expect(conflict('approved')).toMatchObject({ reportId: 'r9', approved: true });
    expect(conflict('draft')).toMatchObject({ reportId: 'r9', approved: false });
  });
});
