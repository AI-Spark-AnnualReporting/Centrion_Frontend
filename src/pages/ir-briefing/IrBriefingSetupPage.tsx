import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { irBriefing, agentRuns, ApiError } from '@/lib/api';
import { toIsoDate } from '@/lib/calendar';
import type {
  IrBriefingCadence,
  IrBriefingAudience,
  IrBriefingFilingType,
  IrBriefingSource,
  IrBriefingComparisonNeeds,
  IrBriefingReportSummary,
} from '@/types/ir-briefing';
import { DEFAULT_IR_BRIEFING_AUDIENCE, AUDIENCE_TONE_LABEL } from '@/types/ir-briefing';
import { IrBriefingScopeCards } from '@/components/ir-briefing/IrBriefingScopeCards';
import { IrBriefingSourceTile, type TileStatus } from '@/components/ir-briefing/IrBriefingSourceTile';
import { IrBriefingReportCard } from '@/components/ir-briefing/IrBriefingReportCard';
import { Spinner } from '@/components/shared/Spinner';
import { INK, MUTED, ACCENT } from '@/components/earnings/tokens';

const POLL_INTERVAL_MS = 2000; // spec: "poll every ~2s"

// One numbered block in the setup form — copied from EarningsSetupPage, which
// doesn't export its own version either (each report family's Setup page owns
// this locally, matching the existing convention).
function Block({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <span
          style={{
            width: 24,
            height: 24,
            borderRadius: 8,
            flexShrink: 0,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 12,
            fontWeight: 800,
            color: ACCENT,
            background: '#EEEEFF',
          }}
        >
          {n}
        </span>
        <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: INK }}>{title}</h2>
      </div>
      <div style={{ marginLeft: 34 }}>{children}</div>
    </section>
  );
}

// Read a report id out of a FastAPI 409 body (shape unknown → read defensively).
// Copied from EarningsSetupPage's readConflict — same 409 shape, different
// default message.
function readConflict(err: ApiError): { message: string; reportId: string | null } {
  const body = (err.body ?? {}) as Record<string, unknown>;
  const detail = body.detail;
  const detailObj = detail && typeof detail === 'object' ? (detail as Record<string, unknown>) : {};
  const pick = (o: Record<string, unknown>, ...keys: string[]): string | null => {
    for (const k of keys) if (typeof o[k] === 'string' && o[k]) return o[k] as string;
    return null;
  };
  const reportId = pick(detailObj, 'report_id', 'existing_report_id', 'id') ?? pick(body, 'report_id', 'existing_report_id', 'id');
  const message =
    (typeof detail === 'string' ? detail : pick(detailObj, 'message')) ??
    'An IR Update for this period is already being processed.';
  return { message, reportId };
}

const CADENCE_OPTIONS: { value: IrBriefingCadence; title: string; sub: string }[] = [
  { value: 'monthly', title: 'Monthly', sub: 'vs last month' },
  { value: 'quarterly', title: 'Quarterly', sub: 'vs last quarter' },
];

const AUDIENCE_OPTIONS: { value: IrBriefingAudience; title: string }[] = [
  { value: 'board', title: 'Board' },
  { value: 'shareholder', title: 'Shareholder' },
  { value: 'internal', title: 'Internal' },
];

function tileKey(filingType: IrBriefingFilingType, isComparison: boolean): string {
  return `${filingType}:${isComparison ? 'cmp' : 'cur'}`;
}

// Domains whose comparison data comes from a workbook re-upload (system
// financials' comparison is sourced from existing quarterly/earnings reports,
// never an upload — so it's excluded from this list and never shown as a
// prompt here).
function needsWorkbookComparison(n: IrBriefingComparisonNeeds | null): boolean {
  if (!n) return false;
  return n.market_data || n.ownership || n.analyst_coverage || n.rating_actions || n.corporate_actions || n.calendar_events;
}

export default function IrBriefingSetupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const resumeReportId = searchParams.get('reportId');
  const { user } = useAuth();
  const companyId = user?.company_id ?? null;

  const [cadence, setCadence] = useState<IrBriefingCadence | null>(null);
  const [asOfDate, setAsOfDate] = useState(() => toIsoDate(new Date()));
  const [audience, setAudience] = useState<IrBriefingAudience>(DEFAULT_IR_BRIEFING_AUDIENCE);

  const [formOpen, setFormOpen] = useState(true);
  const [sessionReportId, setSessionReportId] = useState<string | null>(resumeReportId);
  const [period, setPeriod] = useState<string | null>(null);
  const [priorPeriod, setPriorPeriod] = useState<string | null>(null);
  const [needsComparison, setNeedsComparison] = useState<IrBriefingComparisonNeeds | null>(null);
  const [sources, setSources] = useState<IrBriefingSource[]>([]);
  const [resuming, setResuming] = useState(Boolean(resumeReportId));
  const [conflict, setConflict] = useState<{ message: string; reportId: string | null } | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  // Per-tile in-flight upload/poll state, keyed by tileKey. Cleared once a
  // tile's run resolves (completed → drop the key, sources[] takes over as
  // the source of truth; failed → keep the key with an error message).
  const [tileRuns, setTileRuns] = useState<Record<string, { pollUrl: string; error?: string }>>({});

  const createInFlightRef = useRef<Promise<{ report_id: string; period: string; prior_period: string; needs_comparison_upload: IrBriefingComparisonNeeds }> | null>(null);

  const ensureDraft = useCallback(async (): Promise<string> => {
    if (sessionReportId) return sessionReportId;
    if (createInFlightRef.current) return (await createInFlightRef.current).report_id;
    if (!companyId || !cadence || !asOfDate) {
      throw new Error('Choose the reporting frequency and as-of date first.');
    }
    const p = irBriefing
      .createReport({ company_id: companyId, cadence, as_of_date: asOfDate, audience })
      .then((res) => {
        setSessionReportId(res.report_id);
        setPeriod(res.period);
        setPriorPeriod(res.prior_period);
        setNeedsComparison(res.needs_comparison_upload);
        createInFlightRef.current = null;
        return res;
      })
      .catch((err) => {
        createInFlightRef.current = null;
        throw err;
      });
    createInFlightRef.current = p;
    return (await p).report_id;
  }, [sessionReportId, companyId, cadence, asOfDate, audience]);

  // Resume an existing draft from ?reportId= — rehydrate period + sources,
  // skip the scope form entirely (no single-draft GET exists to re-fetch
  // cadence/audience in Part 1).
  useEffect(() => {
    if (!resumeReportId) return;
    let cancelled = false;
    setResuming(true);
    irBriefing
      .getSources(resumeReportId)
      .then((res) => {
        if (cancelled) return;
        setPeriod(res.period);
        setPriorPeriod(res.prior_period);
        setSources(res.sources);
      })
      .catch((err: unknown) => {
        if (!cancelled) setCreateError(err instanceof Error ? err.message : 'Failed to load this draft.');
      })
      .finally(() => {
        if (!cancelled) setResuming(false);
      });
    return () => {
      cancelled = true;
    };
  }, [resumeReportId]);

  const handleTilePick = async (filingType: IrBriefingFilingType, file: File, isComparison: boolean) => {
    const key = tileKey(filingType, isComparison);
    setConflict(null);
    setCreateError(null);
    setTileRuns((r) => ({ ...r, [key]: { pollUrl: '' } }));
    try {
      const id = await ensureDraft();
      const uploadPeriod = isComparison ? priorPeriod ?? undefined : undefined;
      const res = await irBriefing.uploadSource(id, [file], filingType, uploadPeriod);
      setTileRuns((r) => ({ ...r, [key]: { pollUrl: res.poll_url } }));
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        setConflict(readConflict(err));
        setTileRuns((r) => {
          const next = { ...r };
          delete next[key];
          return next;
        });
      } else {
        const message = err instanceof Error ? err.message : 'Upload failed.';
        setTileRuns((r) => ({ ...r, [key]: { pollUrl: '', error: message } }));
      }
    }
  };

  // Poll every tile with an active run; on each tick, also refresh sources[]
  // from the authoritative GET — simpler and more correct than hand-merging
  // the 202 response with poll results.
  useEffect(() => {
    const activeKeys = Object.entries(tileRuns).filter(([, r]) => r.pollUrl && !r.error);
    if (activeKeys.length === 0 || !sessionReportId) return;
    let cancelled = false;
    const tick = async () => {
      for (const [key, run] of activeKeys) {
        const result = await agentRuns.getByPollUrl(run.pollUrl).catch(() => null);
        if (cancelled || !result) continue;
        if (result.status === 'completed') {
          setTileRuns((r) => {
            const next = { ...r };
            delete next[key];
            return next;
          });
        } else if (result.status === 'failed') {
          setTileRuns((r) => ({ ...r, [key]: { pollUrl: '', error: result.error_message ?? 'Upload failed.' } }));
        }
      }
      const srcRes = await irBriefing.getSources(sessionReportId).catch(() => null);
      if (!cancelled && srcRes) setSources(srcRes.sources);
    };
    const id = setInterval(tick, POLL_INTERVAL_MS);
    void tick();
    return () => {
      cancelled = true;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileRuns, sessionReportId]);

  function tileState(filingType: IrBriefingFilingType, isComparison: boolean): { status: TileStatus; filename: string | null; errorMessage: string | null } {
    const run = tileRuns[tileKey(filingType, isComparison)];
    if (run?.error) return { status: 'failed', filename: null, errorMessage: run.error };
    if (run) return { status: 'uploading', filename: null, errorMessage: null };
    const src = sources.find((s) => s.filing_type === filingType && s.is_comparison === isComparison);
    if (!src) return { status: 'idle', filename: null, errorMessage: null };
    if (src.extraction_status === 'completed') return { status: 'completed', filename: src.filename, errorMessage: null };
    if (src.extraction_status === 'failed') return { status: 'failed', filename: src.filename, errorMessage: 'Extraction failed.' };
    return { status: 'uploading', filename: src.filename, errorMessage: null };
  }

  const currentWorkbookReady = sources.some(
    (s) => s.filing_type === 'ir_data_workbook' && !s.is_comparison && s.extraction_status === 'completed',
  );

  const tilesDisabled = !sessionReportId && (!cadence || !asOfDate);
  const tilesDisabledReason = 'Set the reporting frequency and as-of date first.';

  // Dashboard: this company's existing IR Briefing reports (newest first).
  const [reports, setReports] = useState<IrBriefingReportSummary[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState<string | null>(null);

  useEffect(() => {
    if (!companyId) {
      setReports([]);
      setReportsLoading(false);
      return;
    }
    let cancelled = false;
    setReportsLoading(true);
    setReportsError(null);
    irBriefing
      .listReports(companyId)
      .then((res) => {
        if (!cancelled) setReports(res.reports);
      })
      .catch((err: unknown) => {
        if (!cancelled) setReportsError(err instanceof Error ? err.message : 'Failed to load your reports.');
      })
      .finally(() => {
        if (!cancelled) setReportsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  const workbookState = tileState('ir_data_workbook', false);
  const filingsState = tileState('ir_filings_tadawul', false);
  const workbookComparisonState = tileState('ir_data_workbook', true);
  // Once a draft exists, offer the comparison upload for the domains that
  // need it. On a fresh create, `needsComparison` (from the create-draft
  // response) says exactly which domains are missing prior-period data. On a
  // RESUMED draft we never re-receive that response — Part 1 has no GET to
  // re-fetch it — so default to offering it: comparison uploads are
  // "nice-to-have, not blocking" per the spec, so over-offering is the safe
  // default rather than silently hiding it because we lost track of the flag.
  const showComparisonPrompt =
    Boolean(sessionReportId) && (needsComparison ? needsWorkbookComparison(needsComparison) : true);

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <h1 style={{ fontSize: 15, fontWeight: 800, color: INK, margin: '0 0 4px' }}>Set up your IR Update</h1>
        <p style={{ margin: 0, fontSize: 12, color: MUTED }}>
          Bind the update to a window and an as-of date, then attach the source documents it draws from.
        </p>
      </div>

      {resuming ? (
        <Spinner pad={40} />
      ) : (
        <>
          {resumeReportId ? (
            <div className="card" style={{ marginBottom: 16, padding: '16px 20px' }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: INK }}>Resuming draft</div>
              <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>
                Period {period ?? '—'}
                {priorPeriod ? ` · comparing against ${priorPeriod}` : ''}
              </div>
            </div>
          ) : (
            <div className="card" style={{ marginBottom: 16, overflow: 'hidden' }}>
              <div
                style={{
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  borderBottom: formOpen ? '1px solid #ECEEF8' : 'none',
                }}
                onClick={() => setFormOpen(!formOpen)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      background: ACCENT,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M6 1l1.1 3.3H11L8.5 6.4l1.1 3.3L6 7.8l-3.6 2 1.1-3.3L1 4.3h3.9z" fill="white" />
                    </svg>
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: INK }}>Set the scope</div>
                    <div style={{ fontSize: 11, color: MUTED }}>Reporting frequency, as-of date &amp; audience</div>
                  </div>
                </div>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  style={{ transform: formOpen ? 'rotate(180deg)' : 'rotate(0)', transition: '.2s' }}
                >
                  <path d="M3 5l4 4 4-4" stroke="#5A6080" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </div>

              {formOpen && (
                <div style={{ padding: '18px 20px' }}>
                  <Block n={1} title="Reporting frequency">
                    <IrBriefingScopeCards value={cadence} onChange={(v) => setCadence(v)} options={CADENCE_OPTIONS} />
                  </Block>

                  <Block n={2} title="Data as-of">
                    <input
                      className="inp"
                      type="date"
                      value={asOfDate}
                      onChange={(e) => setAsOfDate(e.target.value)}
                      style={{ maxWidth: 220 }}
                    />
                  </Block>

                  <Block n={3} title="Audience variant">
                    <IrBriefingScopeCards value={audience} onChange={(v) => setAudience(v)} options={AUDIENCE_OPTIONS} />
                    <div style={{ fontSize: 11, color: MUTED, marginTop: 8 }}>
                      Tone: <strong style={{ color: INK }}>{AUDIENCE_TONE_LABEL[audience] ?? '—'}</strong> — set automatically from the audience above.
                    </div>
                  </Block>
                </div>
              )}
            </div>
          )}

          <div className="card" style={{ marginBottom: 16, padding: '18px 20px' }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: INK, marginBottom: 2 }}>Add the source documents</div>
            <div style={{ fontSize: 11, color: MUTED, marginBottom: 14 }}>
              Click or drag a file onto each tile to attach it. The tag on the right is the file type the pipeline expects.
            </div>

            <IrBriefingSourceTile
              label="IR data workbook"
              description="One .xlsx or .csv covering market data, ownership, analyst coverage, rating actions, corporate actions, dividends & the IR calendar."
              filingType="ir_data_workbook"
              accept={['.xlsx', '.csv']}
              status={workbookState.status}
              filename={workbookState.filename}
              errorMessage={workbookState.errorMessage}
              disabled={tilesDisabled}
              disabledReason={tilesDisabledReason}
              onPick={(file) => handleTilePick('ir_data_workbook', file, false)}
            />

            <IrBriefingSourceTile
              label="Filings bundle (Tadawul/CMA)"
              description="Corporate actions & regulatory disclosures — narrative only, never a source of figures."
              filingType="ir_filings_tadawul"
              accept={['.pdf']}
              status={filingsState.status}
              filename={filingsState.filename}
              errorMessage={filingsState.errorMessage}
              disabled={tilesDisabled}
              disabledReason={tilesDisabledReason}
              onPick={(file) => handleTilePick('ir_filings_tadawul', file, false)}
            />

            {showComparisonPrompt && (
              <div style={{ marginTop: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '16px 0 10px' }}>
                  <div style={{ flex: 1, height: 1, background: '#ECEEF8' }} />
                  <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.5px', textTransform: 'uppercase', color: MUTED, whiteSpace: 'nowrap' }}>
                    Comparison period{priorPeriod ? ` · ${priorPeriod}` : ''}
                  </span>
                  <div style={{ flex: 1, height: 1, background: '#ECEEF8' }} />
                </div>
                <div style={{ fontSize: 11, color: MUTED, marginBottom: 10, lineHeight: 1.5 }}>
                  We don't have prior-period data yet for one or more sections. Upload the same workbook for{' '}
                  {priorPeriod ?? 'the prior period'} to unlock period-over-period comparisons on Screen 3 — optional,
                  you can continue without it.
                </div>
                <IrBriefingSourceTile
                  label="Prior-period workbook (comparison)"
                  description={`For ${priorPeriod ?? 'the prior period'} — needed to show period-over-period changes on Screen 3.`}
                  filingType="ir_data_workbook"
                  accept={['.xlsx', '.csv']}
                  status={workbookComparisonState.status}
                  filename={workbookComparisonState.filename}
                  errorMessage={workbookComparisonState.errorMessage}
                  disabled={tilesDisabled || !priorPeriod}
                  disabledReason={tilesDisabledReason}
                  isComparison
                  onPick={(file) => handleTilePick('ir_data_workbook', file, true)}
                />
              </div>
            )}
          </div>

          {conflict && (
            <div
              role="alert"
              style={{
                marginBottom: 14,
                padding: '12px 14px',
                borderRadius: 10,
                background: 'rgba(245,158,11,.08)',
                border: '1px solid rgba(245,158,11,.3)',
                color: '#B4730B',
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <span>{conflict.message}</span>
              {conflict.reportId && (
                <button
                  type="button"
                  className="btn bs bsm"
                  onClick={() => navigate(`/ir-briefing/setup?reportId=${conflict.reportId}`)}
                >
                  Open existing draft
                </button>
              )}
            </div>
          )}

          {createError && (
            <div
              role="alert"
              style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'rgba(229,72,77,.08)',
                border: '1px solid rgba(229,72,77,.25)',
                color: '#B33A3E',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {createError}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, marginTop: 6 }}>
            {currentWorkbookReady && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#0F9D6B' }}>
                <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                  <path d="M2.5 6.7l2.6 2.6L10.5 3" stroke="#0F9D6B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Ready to continue
              </span>
            )}
            <button
              type="button"
              className="btn bp"
              disabled={!currentWorkbookReady || !sessionReportId}
              title={currentWorkbookReady ? undefined : 'Upload the current-period workbook first'}
              onClick={() => sessionReportId && navigate(`/ir-briefing/${sessionReportId}/figures`)}
              style={{
                padding: '11px 24px',
                fontSize: 13,
                fontWeight: 700,
                opacity: !currentWorkbookReady || !sessionReportId ? 0.55 : 1,
                cursor: !currentWorkbookReady || !sessionReportId ? 'not-allowed' : 'pointer',
              }}
            >
              Continue to sections →
            </button>
          </div>
        </>
      )}

      {/* Hidden entirely once we know there's nothing to show — no dead
          heading/empty-card when this company has no IR Updates yet. */}
      {(reportsLoading || reportsError || reports.length > 0) && (
        <div style={{ marginTop: 28 }}>
          <div style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: 15, fontWeight: 800, color: INK, margin: 0 }}>Your IR Updates</h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: MUTED }}>Open an existing draft to resume it.</p>
          </div>

          {reportsLoading ? (
            <Spinner pad={40} />
          ) : reportsError ? (
            <div className="card" role="alert" style={{ padding: '14px 18px', fontSize: 12.5, color: '#DC2626' }}>
              {reportsError}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
              {reports.map((r) => (
                <IrBriefingReportCard
                  key={r.report_id}
                  report={r}
                  onOpen={(rep) => navigate(`/ir-briefing/setup?reportId=${rep.report_id}`)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
