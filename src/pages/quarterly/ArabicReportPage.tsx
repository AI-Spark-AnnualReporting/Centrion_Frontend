import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import { CoverRenderer } from '@/components/quarterly/CoverRenderer';
import { DownloadMenu } from '@/components/quarterly/DownloadMenu';
import { ReportLanguageContext, SectionContent } from '@/components/quarterly/SectionContent';
import { TranslationProgress } from '@/components/quarterly/TranslationProgress';
import { ClientReviewRail } from '@/components/client-review/ClientReviewRail';
import { formatApprovedDate } from '@/components/shared/ReportStatusCard';
import { useClientReviewState } from '@/hooks/use-client-review-state';
import type { ClientReviewState } from '@/types/quarterly';
import {
  ArabicApiError, arabicEdition, englishReportPath, type ArabicReport, type ArabicReportKind, type ArabicTarget,
} from '@/lib/quarterlyArabicApi';
import type { AssembledSection, BrandColors, ProducedSection } from '@/types/quarterly';

/**
 * A report's Arabic edition (quarterly, earnings or board), on its own page
 * (opened in a new tab from the Report page). Read-only, right to left, with Create again and
 * Export Arabic. Opened with ?create=1 it starts the first translation itself.
 * Plans: Centriton/.claude/plans/quarterly-create-arabic.md,
 *        Centriton/.claude/plans/earnings-board-create-arabic.md
 */

const DARK = '#1F2340';
const MUTED = '#6B7280';
const BRAND = 'var(--brand-primary, #4040C8)';
const MONO = "'DM Mono', 'Courier New', monospace";
const DOC_WIDTH = 820;
const ARABIC_FONT = "'Noto Naskh Arabic', 'Geeza Pro', 'Arial', serif";

/** The cover's values from the Arabic report, defensively. */
function coverValues(report: ArabicReport | null): Record<string, string> {
  const cover = report?.cover as unknown as { values?: Record<string, unknown> } | null | undefined;
  const values = cover?.values ?? {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === 'string') out[key] = value;
  }
  return out;
}

/** The cover template key, from the cover payload. */
function coverTemplateKey(report: ArabicReport | null): string | null {
  const cover = report?.cover as unknown as { template_key?: unknown; key?: unknown } | null | undefined;
  if (typeof cover?.template_key === 'string') return cover.template_key;
  if (typeof cover?.key === 'string') return cover.key;
  return null;
}

/** Brand colours from the top level, or the cover. */
function brandOf(report: ArabicReport | null): BrandColors | null {
  const raw = (report?.brand ?? (report?.cover as unknown as { brand?: unknown })?.brand) as
    | Record<string, unknown> | null | undefined;
  if (raw && typeof raw.primary === 'string' && typeof raw.secondary === 'string') {
    return { primary: raw.primary, secondary: raw.secondary, palette_key: typeof raw.palette_key === 'string' ? raw.palette_key : '' };
  }
  return null;
}

/** An assembled section in the shape the shared renderer reads. */
function toProducedSection(section: AssembledSection): ProducedSection {
  const raw = section.content as unknown;
  const content = raw == null ? null : typeof raw === 'string' ? raw : JSON.stringify(raw);
  return {
    section_code: section.section_code,
    title: section.title,
    display_order: section.display_order ?? 0,
    source_type: section.source_type ?? '',
    mode: section.mode,
    status: 'produced',
    content,
    feeder_status: 'ready',
    analysis: section.analysis ?? null,
  };
}

function formatWhen(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function ArabicReportPage({ kind = 'quarterly' }: { kind?: ArabicReportKind }) {
  const { reportId } = useParams<{ reportId: string }>();
  const { user } = useAuth();
  const companyId = user?.company_id ?? null;
  // Quarterly's API URLs carry the company; earnings and board read it from the login.
  const ready = !!reportId && (kind !== 'quarterly' || !!companyId);
  const target: ArabicTarget = { kind, companyId, reportId: reportId ?? '' };
  // The Arabic edition's own client review (its own link and versions).
  const reviewState = useClientReviewState(companyId, reportId, undefined, 'arabic');
  const review = reviewState.state;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const askedToCreate = searchParams.get('create') === '1';

  const [report, setReport] = useState<ArabicReport | null>(null);
  const [missing, setMissing] = useState(false);
  const [notApproved, setNotApproved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // The translation being followed: running = the progress view is up.
  const [running, setRunning] = useState(askedToCreate);
  const [jobId, setJobId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [confirmAgain, setConfirmAgain] = useState(false);
  const createStarted = useRef(false);

  // ── load the Arabic edition (404 = not created yet) ──
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    arabicEdition
      .get({ kind, companyId, reportId: reportId ?? '' }, controller.signal)
      .then((next) => { setReport(next); setMissing(false); setLoading(false); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ArabicApiError && error.status === 404) {
          setReport(null);
          setMissing(true);
        } else {
          setLoadError(error instanceof Error ? error.message : "Couldn't load the Arabic report.");
        }
        setLoading(false);
      });
    return () => controller.abort();
  }, [ready, kind, companyId, reportId, reloadKey]);

  const startRun = useCallback((first: boolean) => {
    if (!ready) return;
    setStartError(null);
    setNotApproved(false);
    setJobId(null);
    setRunning(true);
    arabicEdition.start({ kind, companyId, reportId: reportId ?? '' }, first)
      .then((started) => setJobId(started.job_id))
      .catch((error: unknown) => {
        setRunning(false);
        const status = error instanceof ArabicApiError ? error.status : 0;
        const message = error instanceof Error ? error.message : "Couldn't start the Arabic report.";
        // First Create Arabic, but it was made meanwhile: just show it.
        if (first && status === 409 && message === 'The Arabic report is ready.') {
          setReloadKey((k) => k + 1);
          return;
        }
        if (status === 409) setNotApproved(true);
        setStartError(message);
      });
  }, [ready, kind, companyId, reportId]);

  // ── ?create=1: start the first translation once, and drop the flag so a
  // refresh doesn't start a second one ──
  useEffect(() => {
    if (!askedToCreate || createStarted.current || !ready || !reportId) return;
    createStarted.current = true;
    navigate(`${englishReportPath(kind, reportId)}/arabic`, { replace: true });
    startRun(true);
  }, [askedToCreate, ready, kind, reportId, navigate, startRun]);

  // ── a translation already running (a reload mid-way): show its progress ──
  useEffect(() => {
    if (askedToCreate || !ready) return;
    let cancelled = false;
    arabicEdition.running({ kind, companyId, reportId: reportId ?? '' })
      .then((answer) => {
        if (!cancelled && answer.job_id) { setJobId(answer.job_id); setRunning(true); }
      })
      .catch(() => { /* nothing running we can see: the page shows as usual */ });
    return () => { cancelled = true; };
    // Once per open: askedToCreate is read from the first address only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, kind, companyId, reportId]);

  const reloadReview = reviewState.reload;
  const finished = useCallback(() => {
    setRunning(false);
    setJobId(null);
    setReloadKey((k) => k + 1);
    void reloadReview();
  }, [reloadReview]);

  if (!ready || !reportId) return null;

  const values = coverValues(report);
  const brand = brandOf(report);
  const sections = (report?.sections ?? []).map(toProducedSection);
  const createdAt = formatWhen(report?.arabic_created_at);
  const englishPage = englishReportPath(kind, reportId);
  const sectionTitles = Object.fromEntries(sections.map((s) => [s.section_code, s.title]));
  // Annual's rules: Create again is off for good once the Arabic was sent to
  // the client; Edit Arabic is off while they have it and after they approve.
  const sentToClient = !!review?.sent;
  const editBlocked = review
    ? review.with_client
      ? 'The Arabic report is with the client. You can edit it once they answer.'
      : !review.can_edit
        ? 'The client approved this Arabic report, so it can’t be changed.'
        : null
    : null;
  const againBlocked = sentToClient
    ? 'The Arabic was already sent to the client. Use Edit Arabic to make changes.'
    : null;
  const wordCount = (report as { word_count?: number } | null)?.word_count;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '16px 28px 14px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <Link to={englishPage} aria-label="Back to the English report" title="Back to the English report"
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 8, border: '1px solid #E4E6F1', background: '#fff', color: DARK, textDecoration: 'none' }}>
            ←
          </Link>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 20, fontWeight: 800, color: DARK, margin: 0, lineHeight: 1.2, display: 'flex', alignItems: 'center', gap: 8 }}>
              Arabic Report{values.title ? ` — ${values.title}` : ''}
              <span lang="ar" style={{ fontSize: 12, fontWeight: 700, padding: '2px 9px', borderRadius: 99, background: '#EEF0FF', color: '#3730A3' }}>العربية</span>
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: 12, color: MUTED }}>
              {report
                ? `${createdAt ? `Created ${createdAt} · ` : ''}from the approved English report${typeof wordCount === 'number' ? ` · ${wordCount.toLocaleString()} words` : ''}`
                : 'Made from the approved English report.'}
            </p>
          </div>
        </div>
        {report && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {editBlocked || running ? (
              <button type="button" disabled title={editBlocked ?? undefined}
                style={{ fontSize: 12.5, fontWeight: 700, padding: '9px 16px', borderRadius: 8, color: DARK, background: '#fff', border: '1px solid #D1D5DB', opacity: 0.6 }}>
                Edit Arabic
              </button>
            ) : (
              <Link to={`${englishPage}/arabic/edit`}
                style={{ fontSize: 12.5, fontWeight: 700, padding: '9px 16px', borderRadius: 8, color: DARK, background: '#fff', border: '1px solid #D1D5DB', textDecoration: 'none' }}>
                Edit Arabic
              </Link>
            )}
            <button type="button" onClick={() => setConfirmAgain(true)} disabled={running || !!againBlocked}
              title={againBlocked ?? undefined}
              style={{ fontSize: 12.5, fontWeight: 700, padding: '9px 16px', borderRadius: 8, color: DARK, background: '#fff', border: '1px solid #D1D5DB', cursor: running || againBlocked ? 'default' : 'pointer', opacity: running || againBlocked ? 0.6 : 1 }}>
              Create again
            </button>
            <DownloadMenu companyId={companyId} reportId={reportId} label="Export Arabic"
              onDownload={(format) => arabicEdition.download(target, format)} />
          </div>
        )}
      </div>

      {startError && !running && (
        <div role="alert" style={{ margin: '0 28px 12px', padding: '10px 14px', borderRadius: 10, background: '#FEF2F2', border: '1px solid #FECACA', fontSize: 13, color: '#B91C1C', overflowWrap: 'anywhere' }}>
          {startError}
        </div>
      )}

      {/* Document */}
      <div style={{
        flex: 1, minHeight: 0, overflowY: 'auto', background: '#F4F5FB', padding: '20px 28px 40px',
        ['--brand-primary' as string]: brand?.primary ?? '#4040C8',
        ['--brand-secondary' as string]: brand?.secondary ?? '#4040C8',
      }}>
        {loading && !running ? (
          <div role="status" aria-label="Loading the Arabic report" style={{ maxWidth: DOC_WIDTH, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Skeleton className="w-full" style={{ height: 300, borderRadius: 12 }} />
            <Skeleton className="w-full" style={{ height: 160, borderRadius: 12 }} />
          </div>
        ) : loadError ? (
          <div style={{ maxWidth: 760, margin: '0 auto', padding: '16px 20px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <span style={{ fontSize: 13, color: '#DC2626' }}>{loadError}</span>
            <button className="bs" style={{ fontSize: 12, padding: '6px 14px' }} onClick={() => setReloadKey((k) => k + 1)}>Retry</button>
          </div>
        ) : missing || !report ? (
          <div style={{ maxWidth: 440, margin: '60px auto', textAlign: 'center' }}>
            <div lang="ar" aria-hidden="true" style={{ fontSize: 30, color: '#4040C8', fontFamily: ARABIC_FONT }}>ع</div>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: DARK, margin: '8px 0 6px' }}>No Arabic version yet</h2>
            <p style={{ fontSize: 13, color: MUTED, margin: '0 0 18px' }}>
              {notApproved
                ? 'Approve the report first, then create the Arabic version.'
                : 'Create the Arabic report from the approved English report.'}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button type="button" className="bp" onClick={() => startRun(true)} disabled={running || notApproved}
                style={{ fontSize: 13, padding: '10px 18px', opacity: running || notApproved ? 0.6 : 1 }}>
                Create Arabic
              </button>
              <Link to={englishPage} className="bs" style={{ fontSize: 13, padding: '10px 18px', textDecoration: 'none' }}>English report</Link>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center', gap: 18 }}>
          <div dir="rtl" lang="ar" className="qr-arabic-edition" style={{ flex: `0 1 ${DOC_WIDTH}px`, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
            <style>{`.qr-arabic-edition, .qr-arabic-edition * { font-family: ${ARABIC_FONT} !important; }`}</style>
            <CoverRenderer
              companyName={values.company_name ?? null}
              period={values.period_label ?? null}
              title={values.title ?? null}
              preparedOn={values.prepared_on ?? null}
              brand={brand}
              templateKey={coverTemplateKey(report)}
              maxWidth={DOC_WIDTH}
            />
            <div className="card" style={{ padding: '32px 40px', maxWidth: DOC_WIDTH }}>
              {sections.map((section, index) => (
                <section key={section.section_code} id={`ar-section-${section.section_code}`} style={{ marginBottom: 34, scrollMarginTop: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                    <span style={{ fontFamily: MONO, fontSize: 12, fontWeight: 700, color: BRAND }}>{String(index + 1).padStart(2, '0')}</span>
                    <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: BRAND, lineHeight: 1.4 }}>{section.title}</h2>
                  </div>
                  <ReportLanguageContext.Provider value="arabic">
                    <SectionContent section={section} showAnalysis companyId={companyId} />
                  </ReportLanguageContext.Provider>
                </section>
              ))}
            </div>
          </div>
          {/* Rail: the Arabic's status and its own client review, as annual. */}
          <aside style={{ flex: '0 0 300px', position: 'sticky', top: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <ArabicStatusCard review={review} />
            {review && (
              <ClientReviewRail
                companyId={companyId}
                reportId={reportId}
                review={review}
                reload={reviewState.reload}
                sectionTitles={sectionTitles}
                onJumpToSection={(code) => document.getElementById(`ar-section-${code}`)?.scrollIntoView({ behavior: 'smooth' })}
                language="arabic"
              />
            )}
          </aside>
          </div>
        )}
      </div>

      {confirmAgain && (
        <div role="dialog" aria-modal="true" aria-labelledby="qr-ar-again" style={{ position: 'fixed', inset: 0, zIndex: 1300, background: 'rgba(15,17,35,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ background: '#fff', borderRadius: 14, padding: '24px 26px', maxWidth: 440, width: '100%' }}>
            <h2 id="qr-ar-again" style={{ margin: 0, fontSize: 17, fontWeight: 800, color: DARK }}>Create the Arabic report again?</h2>
            <p style={{ margin: '8px 0 20px', fontSize: 13, color: '#374151' }}>
              This translates the English again and replaces the Arabic report, including any changes made by hand.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="bs" style={{ fontSize: 13, padding: '8px 16px' }} onClick={() => setConfirmAgain(false)}>Cancel</button>
              <button type="button" className="bp" style={{ fontSize: 13, padding: '8px 16px' }}
                onClick={() => { setConfirmAgain(false); startRun(false); }}>
                Create again
              </button>
            </div>
          </div>
        </div>
      )}

      {running && (
        <TranslationProgress
          kind={kind}
          companyId={companyId}
          jobId={jobId}
          onDone={finished}
          onRetry={() => startRun(false)}
          onClose={() => { setRunning(false); setJobId(null); }}
        />
      )}
    </div>
  );
}

/**
 * The Arabic edition's status, from its own client review (annual's card):
 * Approved once the client approved it, otherwise Draft, with what changes it.
 */
function ArabicStatusCard({ review }: { review: ClientReviewState | null }) {
  const latest = review?.current ?? null;
  const approved = latest?.status === 'approved';
  const on = approved ? formatApprovedDate(latest?.decided_at ?? null) : null;
  return (
    <div className="card" style={{ padding: '14px 16px' }}>
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: '#9BA3C4', marginBottom: 6 }}>Report status</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 9, height: 9, borderRadius: 99, background: approved ? '#16A34A' : '#D97706', flexShrink: 0 }} />
        <span style={{ fontSize: 13.5, fontWeight: 800, color: '#0F172A' }}>{approved ? 'Approved' : 'Draft'}</span>
      </div>
      <p style={{ margin: '4px 0 0', paddingLeft: approved ? 17 : 0, fontSize: 12, color: '#475569' }}>
        {approved
          ? (on ? `Approved by client ${on}` : 'Approved by client')
          : review?.sent
            ? 'Changes are made with Edit Arabic.'
            : 'Made from the approved English report. Create again makes it again from the English.'}
      </p>
    </div>
  );
}
