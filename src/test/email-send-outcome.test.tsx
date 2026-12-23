// The backend says whether an investor email was sent, failed or skipped.
// The pop-ups must not say "sent" when it was not (F27).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({
  createEmailSend: vi.fn(),
  updateEmailSend: vi.fn(),
  getEmailSend: vi.fn(),
  sendExternal: vi.fn(),
  startThread: vi.fn(),
  generateAdHocDraft: vi.fn(),
  getThread: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { user_id: 'usr_1', company_name: 'Acme' } }),
}));
vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return {
    ...actual,
    companies: { ...actual.companies, getMyCompany: () => Promise.reject(new Error('not needed')) },
    communications: {
      ...actual.communications,
      ...api,
      threadlessReports: () => Promise.resolve({ types: [], reports: [] }),
      members: () => Promise.resolve({ members: [] }),
    },
  };
});

const { ExternalEmailModal } = await import('@/pages/CommunicationHubPage');
const { SendExternalModal } = await import('@/components/communications/SendExternalModal');
const { NewThreadModal } = await import('@/components/communications/NewThreadModal');

const FAILED = 'Email could not be delivered to everyone. Some recipients may have received it.';
const SKIPPED = "Email was not sent. Email may be turned off, or the addresses can't receive mail.";
const REPORT = { id: 'r1', title: 'Q1 2025' } as React.ComponentProps<typeof ExternalEmailModal>['report'];

function addRecipient() {
  fireEvent.click(screen.getByRole('button', { name: '+ Add recipients' }));
  const input = screen.getByPlaceholderText('name@investor.com');
  fireEvent.change(input, { target: { value: 'one@example.test' } });
  fireEvent.keyDown(input, { key: 'Enter' });
}

function clickSend() {
  fireEvent.click(screen.getByRole('button', { name: 'Send email' }));
}

beforeEach(() => {
  toast.mockReset();
  Object.values(api).forEach((mock) => mock.mockReset());
});

describe('Email investors', () => {
  function open(draftId?: string) {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <ExternalEmailModal report={REPORT} draftId={draftId} onClose={onClose} />
      </MemoryRouter>,
    );
    return onClose;
  }

  it('says "Email sent" and closes when it was sent', async () => {
    api.createEmailSend.mockResolvedValue({ send: { id: 's1' }, recipient_count: 1, delivery_status: 'sent' });
    const onClose = open();
    addRecipient();
    clickSend();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(toast).toHaveBeenCalledWith({ title: 'Email sent' });
  });

  for (const [status, message] of [['failed', FAILED], ['skipped', SKIPPED]] as const) {
    it(`keeps the window open and says why when it was ${status}`, async () => {
      api.createEmailSend.mockResolvedValue({ send: { id: 's1' }, recipient_count: 1, delivery_status: status });
      const onClose = open();
      addRecipient();
      clickSend();
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      expect(toast).not.toHaveBeenCalled();
    });
  }

  it('sends a new email when the user tries again', async () => {
    api.createEmailSend
      .mockResolvedValueOnce({ send: { id: 's1' }, recipient_count: 1, delivery_status: 'failed' })
      .mockResolvedValueOnce({ send: { id: 's2' }, recipient_count: 1, delivery_status: 'sent' });
    const onClose = open();
    addRecipient();
    clickSend();
    await screen.findByText(FAILED);
    clickSend();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(api.createEmailSend).toHaveBeenCalledTimes(2);
    expect(api.updateEmailSend).not.toHaveBeenCalled();
  });

  it('does the same for a reopened draft that could not be sent', async () => {
    api.getEmailSend.mockResolvedValue({
      id: 'd1', subject: 'Results', body: '<p>Hi</p>', status: 'draft', scheduled_at: null, report: null,
      recipients: [{ name: 'One', org: null, contact: null, email: 'one@example.test' }],
    });
    api.updateEmailSend.mockResolvedValue({ send: { id: 'd1' }, delivery_status: 'skipped' });
    api.createEmailSend.mockResolvedValue({ send: { id: 's2' }, recipient_count: 1, delivery_status: 'sent' });
    const onClose = open('d1');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send email' })).toBeEnabled());
    clickSend();
    await screen.findByText(SKIPPED);
    clickSend();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(api.updateEmailSend).toHaveBeenCalledTimes(1);
    expect(api.createEmailSend).toHaveBeenCalledTimes(1);
  });

  it('still saves a draft, and saves the same draft again', async () => {
    api.createEmailSend.mockResolvedValue({ send: { id: 'd1' }, recipient_count: 0, delivery_status: null });
    api.updateEmailSend.mockResolvedValue({ send: { id: 'd1' }, delivery_status: null });
    const onClose = open();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'Draft saved' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save draft' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(api.updateEmailSend).toHaveBeenCalledWith('d1', expect.anything()));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Send externally', () => {
  async function send(status: string) {
    api.getThread.mockResolvedValue({ thread: { subject: 'Results', report: null }, messages: [{ body: 'Hello' }] });
    api.sendExternal.mockResolvedValue({ send: { id: 's1' }, recipient_count: 1, delivery_status: status });
    render(<SendExternalModal threadId="t1" defaultSubject="Results" onClose={vi.fn()} onSent={vi.fn()} />);
    await waitFor(() => expect(api.getThread).toHaveBeenCalled());
    addRecipient();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send email' })).toBeEnabled());
    clickSend();
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(1));
  }

  it('says it was sent when it was', async () => {
    await send('sent');
    expect(toast).toHaveBeenCalledWith({ title: 'Sent externally', description: '1 recipient' });
  });

  for (const [status, message] of [['failed', FAILED], ['skipped', SKIPPED]] as const) {
    it(`says why when it was ${status}`, async () => {
      await send(status);
      expect(toast).toHaveBeenCalledWith({ title: message, variant: 'destructive' });
    });
  }
});

describe('New conversation with external sharing', () => {
  const cases = [
    ['sent', 'Your team has been briefed and 1 external recipient emailed.'],
    ['failed', 'Your team has been briefed, but the external email could not be delivered to everyone.'],
    ['skipped', 'Your team has been briefed, but the external email was not sent.'],
  ];
  for (const [status, description] of cases) {
    it(`tells the truth when the email was ${status}`, async () => {
      api.generateAdHocDraft.mockResolvedValue({ draft: 'Big news' });
      api.startThread.mockResolvedValue({ thread: { id: 't1' } });
      api.sendExternal.mockResolvedValue({ send: { id: 's1' }, recipient_count: 1, delivery_status: status });
      render(<NewThreadModal onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: /announcement/i }));
      fireEvent.change(await screen.findByPlaceholderText("What's this about?"), { target: { value: 'News' } });
      fireEvent.change(screen.getByPlaceholderText(/Summarize the attached/), { target: { value: 'Announce it' } });
      fireEvent.change(screen.getByPlaceholderText('Paste source text here…'), { target: { value: 'Facts' } });
      fireEvent.click(screen.getByRole('button', { name: 'Generate draft' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Internally and externally' }));
      addRecipient();
      fireEvent.click(screen.getByRole('button', { name: 'Start thread & send email' }));
      await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'Thread started', description }));
    });
  }
});
