// "Send to client for approval" (quarterly, earnings, board) — the staff card +
// send dialog, and the client's public review page. Plans:
// Centriton/.claude/plans/quarterly-client-approval-flow.md,
// Centriton/.claude/plans/earnings-board-client-approval-flow.md

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { ShareWithClientDialog, emailProblem } from '@/components/client-review/ShareWithClientDialog';
import { ClientReviewCard } from '@/components/client-review/ClientReviewCard';
import ReportClientReviewPage from '@/pages/ReportClientReviewPage';
import type { ClientReviewPayload, ClientReviewState } from '@/types/quarterly';

const pub = {
  get: vi.fn(),
  addComment: vi.fn(),
  editComment: vi.fn(),
  deleteComment: vi.fn(),
  submit: vi.fn(),
  pdfUrl: (t: string) => `http://api/pdf/${t}`,
};

vi.mock('@/lib/api', () => {
  class ApiError extends Error {
    status: number;
    constructor(status: number, message = 'err') {
      super(message);
      this.status = status;
    }
  }
  return {
    ApiError,
    publicReportReview: new Proxy({}, { get: (_t, k: string) => (pub as Record<string, unknown>)[k] }),
    quarterlyReports: {},
    normalizeEarningsSections: (raw: { sections?: unknown[] }) => ({ sections: raw.sections ?? [] }),
  };
});

// ── helpers ─────────────────────────────────────────────────────────────────

function state(over: Partial<ClientReviewState> = {}): ClientReviewState {
  return {
    report_id: 'r1', report_status: 'draft', sent: false, with_client: false,
    can_edit: true, can_send: true, send_blocker: null, next_version_no: 1,
    last_email: null, current: null, history: [], ...over,
  };
}

const pendingCurrent = {
  version_no: 1, status: 'pending' as const, client_email: 'client@acme.test',
  shared_at: '2026-12-08T10:00:00Z', viewed_at: null, decided_at: null,
  email_status: 'sent', client_note: null, comments: [], message: null,
  resend_count: 0, resends_left: 3, next_resend_at: '2026-12-10T10:00:00Z',
  resend_blocker: 'You can resend after 10 Dec 2026, 10:00 UTC.',
  link: 'http://app/report-review/tok',
};

function cardProps(s: ClientReviewState, isSpark = true) {
  return {
    state: s, isSpark, sectionTitles: { exec: 'Executive Summary' },
    resending: false, resendError: null,
    onSend: vi.fn(), onResend: vi.fn(), onJumpToSection: vi.fn(),
  };
}

function payload(over: Partial<ClientReviewPayload> = {}): ClientReviewPayload {
  return {
    status: 'pending', version_no: 2, company_name: 'Acme', client_email: 'client@acme.test',
    contact: { name: 'Sara', email: 'sara@spark.test' }, message: 'Please review',
    report: {
      cover: { values: { title: 'Q3 Report' } },
      brand: null,
      sections: [{ section_code: 'exec', title: 'Executive Summary', display_order: 1, mode: 'generate', source_type: 'AI-written', content: 'Good quarter.' }],
      period: 'Q3-2026',
    } as unknown as ClientReviewPayload['report'],
    comments: [], previous_comments: [], client_note: null, decided_at: null, ...over,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/report-review/tok']}>
      <Routes><Route path="/report-review/:token" element={<ReportClientReviewPage />} /></Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  Object.values(pub).forEach((f) => typeof f === 'function' && 'mockReset' in f && (f as ReturnType<typeof vi.fn>).mockReset());
});

// ── email check ─────────────────────────────────────────────────────────────

describe('emailProblem', () => {
  it.each(['', '   ', 'nope', 'a@b', 'a b@c.com'])('rejects %j', (e) => {
    expect(emailProblem(e)).not.toBeNull();
  });
  it('accepts a normal address with spaces around it', () => {
    expect(emailProblem('  client@acme.com ')).toBeNull();
  });
});

// ── send dialog ─────────────────────────────────────────────────────────────

describe('ShareWithClientDialog', () => {
  it('shows the email error next to the field and does not send', () => {
    const onSend = vi.fn();
    render(<ShareWithClientDialog versionNo={1} initialEmail={null} onSend={onSend} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Client email'), { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('sends once on a double click and shows the link', async () => {
    let resolve: (v: unknown) => void = () => {};
    const onSend = vi.fn(() => new Promise((r) => { resolve = r; }));
    render(<ShareWithClientDialog versionNo={2} initialEmail="client@acme.test" onSend={onSend as never} onClose={vi.fn()} />);
    expect(screen.getByText('Send version 2 to client')).toBeInTheDocument();
    const send = screen.getByRole('button', { name: 'Send' });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledTimes(1);
    resolve({ version_no: 2, client_email: 'client@acme.test', link: 'http://app/report-review/x', email_status: 'sent' });
    expect(await screen.findByText('Sent to the client')).toBeInTheDocument();
    expect(screen.getByDisplayValue('http://app/report-review/x')).toBeInTheDocument();
  });

  it('says so plainly when the email failed', async () => {
    const onSend = vi.fn().mockResolvedValue({ version_no: 1, client_email: 'c@a.co', link: 'L', email_status: 'failed' });
    render(<ShareWithClientDialog versionNo={1} initialEmail="c@a.co" onSend={onSend} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText(/the email didn’t send/i)).toBeInTheDocument();
  });

  it('caps the message at 2000 characters', () => {
    render(<ShareWithClientDialog versionNo={1} initialEmail="c@a.co" onSend={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Message/), { target: { value: 'x'.repeat(2001) } });
    expect(screen.getByText(/Too long/)).toBeInTheDocument();
  });
});

// ── staff card ──────────────────────────────────────────────────────────────

describe('ClientReviewCard', () => {
  it('shows nothing to non-Spark staff before the first send', () => {
    const { container } = render(<ClientReviewCard {...cardProps(state(), false)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('gives Spark a Send button, disabled with the reason when not ready', () => {
    render(<ClientReviewCard {...cardProps(state({ can_send: false, send_blocker: 'Produce the cover before sending.' }))} />);
    expect(screen.getByRole('button', { name: 'Send to client' })).toBeDisabled();
    expect(screen.getByText('Produce the cover before sending.')).toBeInTheDocument();
  });

  it('shows the resend wait on the button instead of failing later', () => {
    render(<ClientReviewCard {...cardProps(state({ sent: true, with_client: true, can_send: false, current: pendingCurrent }))} />);
    expect(screen.getByRole('button', { name: 'Resend link' })).toBeDisabled();
    expect(screen.getByText(/You can resend after/)).toBeInTheDocument();
    expect(screen.getByText('Not opened yet')).toBeInTheDocument();
  });

  it('hides the link from admin and PM', () => {
    render(<ClientReviewCard {...cardProps(state({ sent: true, with_client: true, current: { ...pendingCurrent, link: null } }), false)} />);
    expect(screen.queryByLabelText('Client review link')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Resend link' })).toBeNull();
  });

  it('lists the client’s comments and jumps to the section', () => {
    const props = cardProps(state({
      sent: true, next_version_no: 2,
      current: { ...pendingCurrent, status: 'changes_requested', client_note: 'Fix page 2',
        comments: [{ id: 'c1', section_code: 'exec', text: 'Tighten this', created_at: 'x' }] },
    }));
    render(<ClientReviewCard {...props} />);
    expect(screen.getByText('Tighten this')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Executive Summary' }));
    expect(props.onJumpToSection).toHaveBeenCalledWith('exec');
    expect(screen.getByRole('button', { name: 'Send version 2 to client' })).toBeEnabled();
  });
});

// ── client page ─────────────────────────────────────────────────────────────

describe('ReportClientReviewPage', () => {
  it('explains a dead link', async () => {
    const { ApiError } = await import('@/lib/api');
    pub.get.mockRejectedValue(new (ApiError as unknown as new (s: number) => Error)(404));
    renderPage();
    expect(await screen.findByText('This link is no longer valid.')).toBeInTheDocument();
  });

  it('offers Try again on a server error', async () => {
    pub.get.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(payload());
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Review your quarterly report')).toBeInTheDocument();
  });

  it('adds a comment, including Arabic text', async () => {
    pub.get.mockResolvedValue(payload());
    pub.addComment.mockResolvedValue({ comment: {}, comments: [{ id: 'c1', section_code: 'exec', text: 'نص عربي', created_at: 'x' }] });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Add comment' }));
    fireEvent.change(screen.getByLabelText('Your comment'), { target: { value: 'نص عربي' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save comment' }));
    await waitFor(() => expect(pub.addComment).toHaveBeenCalledWith('tok', 'نص عربي', 'exec'));
    expect((await screen.findAllByText('نص عربي')).length).toBeGreaterThan(0);
  });

  it('will not save an empty comment', async () => {
    pub.get.mockResolvedValue(payload());
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Add comment' }));
    fireEvent.change(screen.getByLabelText('Your comment'), { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Save comment' })).toBeDisabled();
  });

  it('warns that approving drops the comments', async () => {
    pub.get.mockResolvedValue(payload({ comments: [{ id: 'c1', section_code: null, text: 'nit', created_at: 'x' }] }));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Approve the report' }));
    expect(screen.getByText(/They will not be sent if you approve/)).toBeInTheDocument();
  });

  it('needs a comment or a note before requesting changes', async () => {
    pub.get.mockResolvedValue(payload());
    pub.submit.mockResolvedValue(payload({ status: 'changes_requested', client_note: 'Redo' }));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Request changes' }));
    const send = screen.getByRole('button', { name: 'Send changes' });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Note to the team/), { target: { value: 'Redo' } });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    expect(await screen.findByText('Thank you, your changes were sent')).toBeInTheDocument();
    expect(pub.submit).toHaveBeenCalledWith('tok', 'request_changes', 'Redo');
  });

  it('shows the thank-you state after approving, with no buttons left', async () => {
    pub.get.mockResolvedValue(payload({ status: 'approved' }));
    renderPage();
    expect(await screen.findByText('Thank you, you approved this report')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve the report' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', 'http://api/pdf/tok');
  });
});

describe('ReportClientReviewPage per report type', () => {
  it('names a board report in the banner', async () => {
    const p = payload();
    (p.report as unknown as Record<string, unknown>).report_type = 'board_report';
    pub.get.mockResolvedValue(p);
    renderPage();
    expect(await screen.findByText('Review your board report')).toBeInTheDocument();
  });

  it('draws an earnings release from its own section list', async () => {
    const p = payload();
    Object.assign(p.report as unknown as Record<string, unknown>, {
      report_type: 'earnings',
      view: { sections: [{ section_code: 's05', title: 'Highlights', status: 'produced', included: true, mode: 'generate', content: 'Revenue grew.', display_order: 5 }] },
    });
    pub.get.mockResolvedValue(p);
    renderPage();
    expect(await screen.findByText('Review your earnings release')).toBeInTheDocument();
    expect(screen.getByText('Highlights')).toBeInTheDocument();
  });
});
