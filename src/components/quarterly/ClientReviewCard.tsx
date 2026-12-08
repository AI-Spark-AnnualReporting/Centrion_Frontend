import { useState } from 'react';
import type { ClientReviewComment, ClientReviewState, ClientReviewVersion } from '@/types/quarterly';
import { formatApprovedDate } from '@/components/shared/ReportStatusCard';

const INK = '#1A1D2E';
const MUTED = '#5A6080';
const FAINT = '#9BA3C4';
const ACCENT = '#4040C8';
const GREEN = '#10B981';
const AMBER = '#B45309';
const RED = '#DC2626';

const STATUS_TEXT: Record<string, string> = {
  pending: 'With the client',
  approved: 'Approved by client',
  changes_requested: 'Changes requested',
};

function dateText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function statusColor(status: string): string {
  if (status === 'approved') return GREEN;
  if (status === 'changes_requested') return AMBER;
  return ACCENT;
}

function CommentList({
  comments,
  sectionTitles,
  onJump,
}: {
  comments: ClientReviewComment[];
  sectionTitles: Record<string, string>;
  onJump?: (code: string) => void;
}) {
  return (
    <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {comments.map((c) => {
        const where = c.section_code ? sectionTitles[c.section_code] ?? c.section_code : 'Whole report';
        return (
          <li key={c.id} style={{ fontSize: 12.5, color: INK, background: '#F7F8FC', borderRadius: 8, padding: '8px 10px' }}>
            {c.section_code && onJump ? (
              <button
                type="button"
                onClick={() => onJump(c.section_code as string)}
                style={{ all: 'unset', cursor: 'pointer', fontSize: 11.5, fontWeight: 700, color: ACCENT }}
              >
                {where}
              </button>
            ) : (
              <div style={{ fontSize: 11.5, fontWeight: 700, color: MUTED }}>{where}</div>
            )}
            <div dir="auto" style={{ marginTop: 3, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.5 }}>{c.text}</div>
          </li>
        );
      })}
    </ul>
  );
}

function HistoryRow({ version }: { version: ClientReviewVersion }) {
  return (
    <li style={{ fontSize: 12, color: INK, padding: '8px 0', borderTop: '1px solid #EEF0F6' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <strong>v{version.version_no}</strong>
        <span style={{ color: statusColor(version.status), fontWeight: 700 }}>{STATUS_TEXT[version.status] ?? version.status}</span>
      </div>
      <div style={{ color: MUTED, marginTop: 2, overflowWrap: 'anywhere' }}>
        {version.client_email}
        {version.shared_at ? ` · sent ${dateText(version.shared_at)}` : ''}
        {version.decided_at ? ` · answered ${dateText(version.decided_at)}` : ''}
      </div>
      {version.client_note && (
        <div dir="auto" style={{ marginTop: 4, color: INK, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>“{version.client_note}”</div>
      )}
      {version.comments.length > 0 && (
        <div style={{ color: MUTED, marginTop: 2 }}>{version.comments.length} comment(s)</div>
      )}
    </li>
  );
}

/**
 * The "Client review" rail card on the quarterly Report page.
 *
 * Spark staff can send, resend and copy the link. Everyone else sees it
 * read-only, and only once the report has been sent (before that there is
 * nothing for them to see — the card isn't rendered).
 */
export function ClientReviewCard({
  state,
  isSpark,
  sectionTitles,
  resending,
  resendError,
  onSend,
  onResend,
  onJumpToSection,
}: {
  state: ClientReviewState;
  isSpark: boolean;
  sectionTitles: Record<string, string>;
  resending: boolean;
  resendError: string | null;
  onSend: () => void;
  onResend: () => void;
  onJumpToSection: (code: string) => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const current = state.current;
  const reportApproved = state.report_status === 'approved' || state.report_status === 'locked' || state.report_status === 'published';

  if (!isSpark && !state.sent) return null;

  const copyLink = async () => {
    if (!current?.link) return;
    try {
      await navigator.clipboard.writeText(current.link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const olderVersions = state.history.slice(1);

  return (
    <div className="card" style={{ padding: '14px 16px' }} aria-label="Client review">
      <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.6px', textTransform: 'uppercase', color: FAINT, marginBottom: 10 }}>
        Client review
      </div>

      {!current ? (
        <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.5 }}>
          {reportApproved ? 'Approved without a client review.' : 'Not sent to the client yet.'}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: statusColor(current.status), flexShrink: 0 }} />
            <span style={{ fontSize: 13.5, fontWeight: 700, color: INK }}>{STATUS_TEXT[current.status] ?? current.status}</span>
            <span style={{ fontSize: 12, color: MUTED }}>· v{current.version_no}</span>
          </div>
          <div style={{ marginTop: 8, fontSize: 12, color: MUTED, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
            <div>Sent to {current.client_email}</div>
            {current.shared_at && <div>Sent {dateText(current.shared_at)}</div>}
            {current.status === 'pending' && <div>{current.viewed_at ? `Opened ${dateText(current.viewed_at)}` : 'Not opened yet'}</div>}
            {current.status === 'approved' && current.decided_at && <div>Approved {formatApprovedDate(current.decided_at)}</div>}
          </div>

          {current.status === 'pending' && current.email_status === 'failed' && (
            <div role="alert" style={{ marginTop: 8, fontSize: 12, color: RED, lineHeight: 1.5 }}>
              The email didn’t send. Copy the link and send it yourself, or use Resend for a new link.
            </div>
          )}

          {isSpark && current.status === 'pending' && current.link && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: MUTED }}>Their link</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <input
                  readOnly
                  value={current.link}
                  aria-label="Client review link"
                  onFocus={(e) => e.currentTarget.select()}
                  style={{ flex: 1, minWidth: 0, fontSize: 11.5, padding: '6px 8px', border: '1px solid #E4E6F1', borderRadius: 7, color: INK }}
                />
                <button type="button" className="btn bs" onClick={copyLink} style={{ fontSize: 12, padding: '6px 10px', flexShrink: 0 }}>
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <button
                type="button"
                className="btn bs"
                onClick={onResend}
                disabled={resending || !!current.resend_blocker}
                title={current.resend_blocker ?? undefined}
                style={{ marginTop: 8, width: '100%', fontSize: 12.5, padding: '8px 12px', opacity: resending || current.resend_blocker ? 0.55 : 1 }}
              >
                {resending ? 'Resending…' : 'Resend link'}
              </button>
              <div style={{ marginTop: 5, fontSize: 11.5, color: MUTED, lineHeight: 1.5 }}>
                {current.resend_blocker ?? `${current.resends_left} resend(s) left. A resend makes a new link; the old one stops working.`}
              </div>
              {resendError && <div role="alert" style={{ marginTop: 5, fontSize: 12, color: RED }}>{resendError}</div>}
            </div>
          )}

          {current.status === 'changes_requested' && (
            <div style={{ marginTop: 10 }}>
              {current.client_note && (
                <div dir="auto" style={{ fontSize: 12.5, color: INK, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.5 }}>
                  “{current.client_note}”
                </div>
              )}
              {current.comments.length > 0 && (
                <CommentList comments={current.comments} sectionTitles={sectionTitles} onJump={onJumpToSection} />
              )}
              {!reportApproved && (
                <div style={{ marginTop: 8, fontSize: 12, color: MUTED, lineHeight: 1.5 }}>
                  Edit the sections with the pencil, then send version {state.next_version_no}.
                </div>
              )}
            </div>
          )}
        </>
      )}

      {isSpark && !reportApproved && (!current || current.status === 'changes_requested') && (
        <>
          <button
            type="button"
            className="btn bp"
            onClick={onSend}
            disabled={!state.can_send}
            style={{ marginTop: 12, width: '100%', fontSize: 12.5, fontWeight: 700, padding: '9px 12px', opacity: state.can_send ? 1 : 0.55 }}
          >
            {state.next_version_no > 1 ? `Send version ${state.next_version_no} to client` : 'Send to client'}
          </button>
          {!state.can_send && state.send_blocker && (
            <div style={{ marginTop: 6, fontSize: 11.5, color: MUTED, lineHeight: 1.5 }}>{state.send_blocker}</div>
          )}
        </>
      )}

      {olderVersions.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            aria-expanded={historyOpen}
            style={{ all: 'unset', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: ACCENT }}
          >
            {historyOpen ? 'Hide history' : `History (${olderVersions.length} earlier)`}
          </button>
          {historyOpen && (
            <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>
              {olderVersions.map((v) => <HistoryRow key={v.version_no} version={v} />)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
