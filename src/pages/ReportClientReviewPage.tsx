import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError, normalizeEarningsSections, publicReportReview } from '@/lib/api';
import { ReportLanguageContext } from '@/components/quarterly/SectionContent';
import { CoverRenderer } from '@/components/quarterly/CoverRenderer';
import { EditableSectionContent } from '@/components/quarterly/EditableSectionContent';
import { byDisplayOrder, isCoverSection } from '@/components/quarterly/sectionState';
import { readCoverSelection, toProduced } from '@/pages/quarterly/AssembledReportPage';
import { EditableProse } from '@/components/earnings/EditableProse';
import { earningsSectionState, isCoverMode } from '@/pages/earnings/preview-helpers';
import type { EarningsProducedSection } from '@/types/earnings';
import type { ClientReviewComment, ClientReviewPayload, ProducedSection } from '@/types/quarterly';

// The client's private review page for a quarterly, earnings or board report —
// no login, the token in the URL is the only key. Copy of annual's
// /review/{token} page. Each type's body is drawn with that type's own
// renderer, so the client sees what the team saw.
// Plans: Centriton/.claude/plans/quarterly-client-approval-flow.md,
//        Centriton/.claude/plans/earnings-board-client-approval-flow.md

const INK = '#1A1D2E';
const MUTED = '#5A6080';
const ACCENT = '#4040C8';
const GREEN = '#10B981';
const AMBER = '#B45309';
const RED = '#DC2626';
const DOC_WIDTH = 820;
const MAX_COMMENT = 5000;
const MAX_NOTE = 5000;

type LoadState = 'loading' | 'ready' | 'gone' | 'error';

// The banner title per report type ("Review your …").
const TYPE_NAMES: Record<string, string> = {
  quarterly: 'quarterly report',
  earnings: 'earnings release',
  board_report: 'board report',
};

const noSave = async () => {};

/** Earnings sections the client page shows: its own view list, read-only. */
function earningsViewSections(report: ClientReviewPayload['report']): EarningsProducedSection[] {
  const view = (report as { view?: { sections?: unknown[] } }).view;
  const { sections } = normalizeEarningsSections({ sections: view?.sections ?? [] });
  return sections.filter((s) => earningsSectionState(s) !== 'omitted').sort(byDisplayOrder);
}
type Decision = 'approve' | 'request_changes';

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

// ── Comment box (add or edit) ───────────────────────────────────────────────

function CommentBox({
  initial,
  saving,
  error,
  onSave,
  onCancel,
}: {
  initial: string;
  saving: boolean;
  error: string | null;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const tooLong = text.length > MAX_COMMENT;
  const empty = text.trim().length === 0;
  return (
    <div style={{ marginTop: 10 }}>
      <textarea
        autoFocus
        dir="auto"
        value={text}
        disabled={saving}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        aria-label="Your comment"
        style={{ width: '100%', fontSize: 13, padding: '9px 11px', borderRadius: 8, border: `1px solid ${tooLong ? RED : '#D1D5DB'}`, resize: 'vertical', fontFamily: 'inherit' }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
        <button type="button" className="btn bp" disabled={saving || empty || tooLong} onClick={() => onSave(text)} style={{ fontSize: 12.5, padding: '7px 14px', opacity: saving || empty || tooLong ? 0.55 : 1 }}>
          {saving ? 'Saving…' : 'Save comment'}
        </button>
        <button type="button" className="btn bs" disabled={saving} onClick={onCancel} style={{ fontSize: 12.5, padding: '7px 14px' }}>
          Cancel
        </button>
        <span style={{ marginLeft: 'auto', fontSize: 11.5, color: tooLong ? RED : MUTED }}>
          {tooLong ? `Too long — keep it under ${MAX_COMMENT} characters. ` : ''}{text.length}/{MAX_COMMENT}
        </span>
      </div>
      {error && <div role="alert" style={{ marginTop: 6, fontSize: 12, color: RED }}>{error}</div>}
    </div>
  );
}

// ── One comment, with edit/delete while the review is open ─────────────────

function CommentItem({
  comment,
  open,
  where,
  onEdit,
  onDelete,
}: {
  comment: ClientReviewComment;
  open: boolean;
  where?: string;
  onEdit: (id: string, text: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (text: string) => {
    setBusy(true);
    setError(null);
    try {
      await onEdit(comment.id, text);
      setEditing(false);
    } catch (err) {
      setError(errorText(err, 'Could not save the comment. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete(comment.id);
    } catch (err) {
      setError(errorText(err, 'Could not delete the comment. Try again.'));
      setBusy(false);
    }
  };

  return (
    <li style={{ fontSize: 13, color: INK, background: '#F7F8FC', borderRadius: 8, padding: '9px 11px' }}>
      {where && <div style={{ fontSize: 11.5, fontWeight: 700, color: MUTED, marginBottom: 3 }}>{where}</div>}
      {editing ? (
        <CommentBox initial={comment.text} saving={busy} error={error} onSave={save} onCancel={() => setEditing(false)} />
      ) : (
        <>
          <div dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.55 }}>{comment.text}</div>
          {open && (
            <div style={{ display: 'flex', gap: 12, marginTop: 6 }}>
              <button type="button" disabled={busy} onClick={() => setEditing(true)} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: ACCENT }}>Edit</button>
              <button type="button" disabled={busy} onClick={remove} style={{ all: 'unset', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: RED }}>
                {busy ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          )}
          {error && <div role="alert" style={{ marginTop: 6, fontSize: 12, color: RED }}>{error}</div>}
        </>
      )}
    </li>
  );
}

// ── Approve / request changes dialog ────────────────────────────────────────

function DecisionDialog({
  decision,
  versionNo,
  commentCount,
  sending,
  error,
  onConfirm,
  onClose,
}: {
  decision: Decision;
  versionNo: number;
  commentCount: number;
  sending: boolean;
  error: string | null;
  onConfirm: (note: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const isApprove = decision === 'approve';
  const noteTooLong = note.length > MAX_NOTE;
  const canSend = isApprove || commentCount > 0 || note.trim().length > 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, sending]);

  const title = isApprove ? 'Approve the report?' : 'Request changes?';
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={sending ? undefined : onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1400, background: 'rgba(20,22,40,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
    >
      <div onClick={(e) => e.stopPropagation()} style={{ width: 'min(480px, 100%)', background: '#fff', borderRadius: 16, boxShadow: '0 24px 60px rgba(20,22,40,.28)', padding: '20px 22px' }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: INK }}>{title}</div>
        <p style={{ margin: '10px 0 0', fontSize: 13, color: MUTED, lineHeight: 1.6 }}>
          {isApprove
            ? `Approving makes version ${versionNo} final. It can't be changed after this.`
            : "Your comments go to the team, and they'll send you a new version."}
        </p>
        {isApprove && commentCount > 0 && (
          <div role="alert" style={{ marginTop: 10, fontSize: 12.5, color: AMBER, background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: 8, padding: '8px 10px', lineHeight: 1.5 }}>
            You have {commentCount} comment(s). They will not be sent if you approve. Use Request changes to send them.
          </div>
        )}
        {!isApprove && (
          <>
            <label htmlFor="client-note" style={{ display: 'block', marginTop: 14, fontSize: 12.5, fontWeight: 700, color: INK }}>
              Note to the team <span style={{ fontWeight: 400, color: MUTED }}>{commentCount > 0 ? '(optional)' : '(needed if you have no comments)'}</span>
            </label>
            <textarea
              id="client-note"
              dir="auto"
              rows={3}
              value={note}
              disabled={sending}
              onChange={(e) => setNote(e.target.value)}
              style={{ width: '100%', marginTop: 6, fontSize: 13, padding: '9px 11px', borderRadius: 8, border: `1px solid ${noteTooLong ? RED : '#D1D5DB'}`, resize: 'vertical', fontFamily: 'inherit' }}
            />
            {noteTooLong && <div style={{ marginTop: 4, fontSize: 12, color: RED }}>Too long — keep it under {MAX_NOTE} characters.</div>}
            {!canSend && <div style={{ marginTop: 6, fontSize: 12, color: MUTED }}>Add a comment on the report, or write a note saying what should change.</div>}
          </>
        )}
        {error && <div role="alert" style={{ marginTop: 10, fontSize: 12.5, color: RED }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          <button type="button" className="btn bs" onClick={onClose} disabled={sending} style={{ fontSize: 13, padding: '9px 18px' }}>Cancel</button>
          <button
            type="button"
            className="btn bp"
            disabled={sending || !canSend || noteTooLong}
            onClick={() => onConfirm(note.trim())}
            style={{ fontSize: 13, padding: '10px 22px', opacity: sending || !canSend || noteTooLong ? 0.55 : 1 }}
          >
            {sending ? 'Sending…' : isApprove ? 'Approve' : 'Send changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── The page ────────────────────────────────────────────────────────────────

export default function ReportClientReviewPage() {
  const { token = '' } = useParams<{ token: string }>();
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [data, setData] = useState<ClientReviewPayload | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const [addingFor, setAddingFor] = useState<string | null>(null); // section code, or '__whole__'
  const [addSaving, setAddSaving] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [decision, setDecision] = useState<Decision | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const sendingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');
    publicReportReview.get(token)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLoadState('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadState(err instanceof ApiError && err.status === 404 ? 'gone' : 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [token, retryKey]);

  const setComments = useCallback((comments: ClientReviewComment[]) => {
    setData((prev) => (prev ? { ...prev, comments } : prev));
  }, []);

  const addComment = async (text: string) => {
    const sectionCode = addingFor === '__whole__' ? null : addingFor;
    setAddSaving(true);
    setAddError(null);
    try {
      const res = await publicReportReview.addComment(token, text.trim(), sectionCode);
      setComments(res.comments);
      setAddingFor(null);
    } catch (err) {
      setAddError(errorText(err, 'Could not save the comment. Try again.'));
    } finally {
      setAddSaving(false);
    }
  };

  const editComment = async (id: string, text: string) => {
    const res = await publicReportReview.editComment(token, id, text.trim());
    setComments(res.comments);
  };

  const deleteComment = async (id: string) => {
    const res = await publicReportReview.deleteComment(token, id);
    setComments(res.comments);
  };

  const submit = async (note: string) => {
    if (!decision || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setSendError(null);
    try {
      const res = await publicReportReview.submit(token, decision, note || undefined);
      setData(res);
      setDecision(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSendError(errorText(err, 'We couldn’t send your review. Try again.'));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  if (loadState === 'loading') {
    return <CenteredMessage title="Loading the report…" />;
  }
  if (loadState === 'gone') {
    return (
      <CenteredMessage
        title="This link is no longer valid."
        body="It may have been replaced by a newer one. Check your inbox for a more recent message, or contact your Centriyon contact."
      />
    );
  }
  if (loadState === 'error' || !data) {
    return (
      <CenteredMessage
        title="We couldn't load this right now."
        body="Your link is fine. Something went wrong at our end. Try again in a moment."
        action={<button type="button" className="btn bp" onClick={() => setRetryKey((k) => k + 1)} style={{ fontSize: 13, padding: '9px 18px' }}>Try again</button>}
      />
    );
  }

  const open = data.status === 'pending';
  const report = data.report;
  const reportType = (report as { report_type?: string }).report_type ?? 'quarterly';
  // The Arabic edition (Create Arabic): drawn with the shared renderer, right
  // to left, in the Arabic font, whatever the report type.
  const isArabic = data.language === 'arabic' || (report as { language?: string }).language === 'arabic';
  const typeName = `${isArabic ? 'Arabic ' : ''}${TYPE_NAMES[reportType] ?? 'report'}`;
  const isEarnings = reportType === 'earnings' && !isArabic;
  const earningsSections = isEarnings ? earningsViewSections(report) : [];
  const earningsCover = earningsSections.find(isCoverMode) ?? null;
  const earningsCoverKey = (report as { view?: { cover_template_key?: string | null } }).view?.cover_template_key ?? null;
  const { key: templateKey, brand } = readCoverSelection(report);
  const coverValues = (report.cover && typeof report.cover === 'object' && 'values' in report.cover
    ? (report.cover as { values?: Record<string, unknown> }).values
    : null) ?? {};
  const coverTitle = typeof coverValues.title === 'string' ? coverValues.title : null;
  const sections: { section_code: string; title: string; mode?: string | null }[] = isEarnings
    ? earningsSections.filter((s) => !isCoverMode(s))
    : (report.sections ?? []).slice().sort(byDisplayOrder).map(toProduced).filter((s) => !isCoverSection(s));
  const titleFor = (code: string | null) => (code ? sections.find((s) => s.section_code === code)?.title ?? code : 'Whole report');
  const commentsFor = (code: string | null) => data.comments.filter((c) => c.section_code === code);
  const pdfUrl = publicReportReview.pdfUrl(token);

  return (
    <div style={{ minHeight: '100vh', background: '#F4F5FB' }}>
      {/* Banner */}
      <div style={{ background: '#fff', borderBottom: '1px solid #E5E7EF', padding: '18px 24px' }}>
        <div style={{ maxWidth: DOC_WIDTH + 340, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            {open ? (
              <>
                <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: INK }}>Review your {typeName}</h1>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: MUTED, lineHeight: 1.5 }}>
                  Read the report, comment on any section, then approve it or ask for changes. You can only send your review once.
                </p>
              </>
            ) : data.status === 'approved' ? (
              <>
                <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: GREEN }}>Thank you, you approved this report</h1>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: MUTED }}>This version is now final.</p>
              </>
            ) : (
              <>
                <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: AMBER }}>Thank you, your changes were sent</h1>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: MUTED }}>The team will make the changes and send you a new version.</p>
              </>
            )}
            <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12.5, color: MUTED }}>
              <span>{[data.company_name, report.period].filter(Boolean).join(' · ')}</span>
              {open && <span className="badge" style={{ fontSize: 11.5, fontWeight: 700, background: '#EEF0FF', color: ACCENT, padding: '2px 8px', borderRadius: 999 }}>Version {data.version_no}</span>}
            </div>
          </div>
          {(data.contact.name || data.contact.email) && (
            <div style={{ fontSize: 12.5, color: INK, background: '#F4F5FB', borderRadius: 999, padding: '6px 12px', overflowWrap: 'anywhere' }}>
              Questions? {[data.contact.name, data.contact.email].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
      </div>

      <div style={{ maxWidth: DOC_WIDTH + 340, margin: '0 auto', padding: '20px 16px 40px', display: 'flex', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap', justifyContent: 'center' }}>
        {/* Document */}
        <div
          dir={isArabic ? 'rtl' : undefined}
          lang={isArabic ? 'ar' : undefined}
          className={isArabic ? 'client-arabic-edition' : undefined}
          style={{ flex: `1 1 ${Math.min(DOC_WIDTH, 560)}px`, maxWidth: DOC_WIDTH, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20, ['--brand-primary' as string]: brand?.primary ?? ACCENT, ['--brand-secondary' as string]: brand?.secondary ?? ACCENT }}>
          {isArabic && (
            <style>{`.client-arabic-edition, .client-arabic-edition *:not(button) { font-family: 'Noto Naskh Arabic', 'Geeza Pro', 'Arial', serif !important; }`}</style>
          )}
          {isEarnings ? (
            earningsCover && (
              <EditableProse section={earningsCover} deliverable coverTemplateKey={earningsCoverKey} locked onSave={noSave} />
            )
          ) : (
            <CoverRenderer
              companyName={isArabic && typeof coverValues.company_name === 'string' ? coverValues.company_name : data.company_name}
              period={isArabic && typeof coverValues.period_label === 'string' ? coverValues.period_label : report.period ?? null}
              title={coverTitle} brand={brand} templateKey={templateKey} maxWidth={DOC_WIDTH} />
          )}
          <div className="card" style={{ padding: '28px 32px' }}>
            {sections.map((s, i) => (
              <section key={s.section_code} id={`section-${s.section_code}`} style={{ marginBottom: 34 }}>
                <h2 style={{ margin: '0 0 14px', fontSize: 19, fontWeight: 800, color: 'var(--brand-primary)', lineHeight: 1.25 }}>
                  <span style={{ fontSize: 12, marginRight: 10 }}>{String(i + 1).padStart(2, '0')}</span>{s.title}
                </h2>
                {s.mode === 'attach' ? (
                  <p style={{ fontSize: 13, color: MUTED }}>This section is an attached document. You’ll find it in the PDF.</p>
                ) : isEarnings ? (
                  <EditableProse section={s as EarningsProducedSection} deliverable showAnalysis locked onSave={noSave} />
                ) : (
                  <ReportLanguageContext.Provider value={isArabic ? 'arabic' : 'english'}>
                    <EditableSectionContent section={s as ProducedSection} editing={false} saving={false} error={null} onSave={() => {}} onCancel={() => {}} showAnalysis />
                  </ReportLanguageContext.Provider>
                )}
                {commentsFor(s.section_code).length > 0 && (
                  <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {commentsFor(s.section_code).map((c) => (
                      <CommentItem key={c.id} comment={c} open={open} onEdit={editComment} onDelete={deleteComment} />
                    ))}
                  </ul>
                )}
                {open && (addingFor === s.section_code ? (
                  <CommentBox initial="" saving={addSaving} error={addError} onSave={addComment} onCancel={() => setAddingFor(null)} />
                ) : (
                  <button type="button" className="btn bs" onClick={() => { setAddError(null); setAddingFor(s.section_code); }} style={{ marginTop: 10, fontSize: 12.5, padding: '6px 12px' }}>
                    Add comment
                  </button>
                ))}
              </section>
            ))}
          </div>
        </div>

        {/* Rail */}
        <aside style={{ flex: '0 1 300px', minWidth: 260, position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {open && data.message && (
            <div className="card" style={{ padding: '14px 16px' }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: MUTED, marginBottom: 6 }}>A note from your contact</div>
              <div dir="auto" style={{ fontSize: 13, color: INK, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.55 }}>{data.message}</div>
            </div>
          )}

          {data.previous_comments.length > 0 && (
            <div className="card" style={{ padding: '14px 16px' }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: MUTED, marginBottom: 6 }}>Your comments on version {data.version_no - 1}</div>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.previous_comments.map((c) => (
                  <li key={c.id} style={{ fontSize: 12.5, color: INK }}>
                    <strong style={{ color: MUTED }}>{titleFor(c.section_code)}:</strong>{' '}
                    <span dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="card" style={{ padding: '14px 16px' }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: MUTED, marginBottom: 6 }}>
              Your comments{data.comments.length ? ` (${data.comments.length})` : ''}
            </div>
            {data.comments.length === 0 ? (
              <div style={{ fontSize: 12.5, color: MUTED }}>{open ? 'No comments yet.' : 'No comments.'}</div>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.comments.map((c) => (
                  <CommentItem key={c.id} comment={c} open={open} where={titleFor(c.section_code)} onEdit={editComment} onDelete={deleteComment} />
                ))}
              </ul>
            )}
            {open && (addingFor === '__whole__' ? (
              <CommentBox initial="" saving={addSaving} error={addError} onSave={addComment} onCancel={() => setAddingFor(null)} />
            ) : (
              <button type="button" onClick={() => { setAddError(null); setAddingFor('__whole__'); }} style={{ all: 'unset', cursor: 'pointer', marginTop: 10, fontSize: 12.5, fontWeight: 700, color: ACCENT }}>
                Comment on the whole report
              </button>
            ))}
            {!open && data.client_note && (
              <div style={{ marginTop: 10, fontSize: 12.5, color: INK }}>
                <strong style={{ color: MUTED }}>Your note:</strong> <span dir="auto" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{data.client_note}</span>
              </div>
            )}
          </div>

          {open && (
            <div className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="btn bp" onClick={() => { setSendError(null); setDecision('approve'); }} style={{ fontSize: 13, fontWeight: 700, padding: '10px 14px' }}>
                Approve the report
              </button>
              <button type="button" className="btn bs" onClick={() => { setSendError(null); setDecision('request_changes'); }} style={{ fontSize: 13, fontWeight: 700, padding: '10px 14px' }}>
                Request changes
              </button>
            </div>
          )}

          <a className="btn bs" href={pdfUrl} style={{ fontSize: 13, padding: '10px 14px', textAlign: 'center', textDecoration: 'none' }}>
            Download PDF
          </a>
        </aside>
      </div>

      {decision && (
        <DecisionDialog
          decision={decision}
          versionNo={data.version_no}
          commentCount={data.comments.length}
          sending={sending}
          error={sendError}
          onConfirm={submit}
          onClose={() => setDecision(null)}
        />
      )}
    </div>
  );
}

function CenteredMessage({ title, body, action }: { title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F4F5FB', padding: 20 }}>
      <div className="card" role="status" style={{ maxWidth: 460, padding: '24px 26px', textAlign: 'center' }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: INK }}>{title}</div>
        {body && <p style={{ margin: '10px 0 0', fontSize: 13, color: MUTED, lineHeight: 1.6 }}>{body}</p>}
        {action && <div style={{ marginTop: 16 }}>{action}</div>}
      </div>
    </div>
  );
}
