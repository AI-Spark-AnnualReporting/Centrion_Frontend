import { useState, useEffect, useCallback } from 'react';
import { useLocation, useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { quarterlyReports } from '@/lib/api';
import { Skeleton } from '@/components/ui/skeleton';
import { QuarterlyReportStepper } from '@/components/quarterly/QuarterlyReportStepper';
import { CoverRenderer } from '@/components/quarterly/CoverRenderer';
import { CoverTemplatePicker } from '@/components/quarterly/CoverTemplatePicker';
import { ClientReviewCard } from '@/components/quarterly/ClientReviewCard';
import { ShareWithClientDialog } from '@/components/quarterly/ShareWithClientDialog';
import { useClientReviewState } from '@/hooks/use-client-review-state';
import { DownloadMenu } from '@/components/quarterly/DownloadMenu';
import { ArabicReportButton } from '@/components/quarterly/ArabicReportButton';
import { EditableSectionContent } from '@/components/quarterly/EditableSectionContent';
import { ReportHubPanel } from '@/components/communications/ReportHubPanel';
import { ReportStatusCard, formatApprovedDate } from '@/components/shared/ReportStatusCard';
import { isCoverSection, byDisplayOrder } from '@/components/quarterly/sectionState';
import type {
  CompanyDesignDefault, ProducedSection, AssembledSection, CoverTemplate, ColorPalette, BrandColors, CoverSelectionPayload, MetricsMode, Typography } from '@/types/quarterly';
import type { ProducedSection, AssembledSection, CoverTemplate, ColorPalette, BrandColors, CoverSelectionPayload, MetricsMode } from '@/types/quarterly';

const ACCENT = '#4040C8';
const GREEN = '#10B981';
const MUTED = '#6B7280';
const DARK = '#1F2340';
const MONO = "'DM Mono', 'Courier New', monospace";
const BRAND = 'var(--brand-primary, #4040C8)';
const pad2 = (n: number) => String(n).padStart(2, '0');
// One shared document width so the cover page and section pages line up.
const DOC_WIDTH = 820;

// The exact cover/brand nesting in the /assemble response isn't fixed, so read it
// defensively across the likely shapes (cover.* / selected.* / top-level).
function pick(o: unknown, key: string): unknown {
  return o && typeof o === 'object' ? (o as Record<string, unknown>)[key] : undefined;
}
function asStr(v: unknown): string | null {
  return typeof v === 'string' && v ? v : null;
}
function asBrand(v: unknown): BrandColors | null {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  if (o && typeof o.primary === 'string' && typeof o.secondary === 'string') {
    return { primary: o.primary, secondary: o.secondary, palette_key: typeof o.palette_key === 'string' ? o.palette_key : '' };
  }
  return null;
}
export function readCoverSelection(res: unknown): { key: string | null; brand: BrandColors | null; typography: Typography | null } {
  const cover = pick(res, 'cover') ?? pick(res, 'selected') ?? pick(res, 'cover_template');
  const key =
    asStr(pick(res, 'cover_template_key')) ??
    asStr(pick(cover, 'cover_template_key')) ??
    asStr(pick(cover, 'key')) ??
    asStr(pick(cover, 'template_key'));
  const brand = asBrand(pick(res, 'brand')) ?? asBrand(pick(cover, 'brand'));
  // Typography lives on the assembled root (report_routes._assemble_
  // quarterly_report attaches it), else on the cover for older shapes.
  const rawTypography = pick(res, 'typography') ?? pick(cover, 'typography');
  const typography = (rawTypography && typeof rawTypography === 'object')
    ? (rawTypography as Typography)
    : null;
  return { key, brand, typography };
}

// The exact approval/lock field name isn't fixed either — read defensively
// across the likely shapes until confirmed live.
function readApprovalStatus(res: unknown): { approved: boolean; approvedAt: string | null } {
  const status = asStr(pick(res, 'status'));
  const approved =
    status === 'approved' ||
    pick(res, 'approved') === true ||
    pick(res, 'is_approved') === true ||
    pick(res, 'is_locked') === true ||
    pick(res, 'locked') === true;
  const approvedAt =
    asStr(pick(res, 'approved_at')) ??
    asStr(pick(res, 'approvedAt')) ??
    asStr(pick(res, 'locked_at'));
  return { approved: !!approved, approvedAt };
}

// The assemble endpoint returns produced sections only. Map to a ProducedSection
// shape so the shared renderers/editor work unchanged.
// Exported for its own test: it builds the object field-by-field, so a field added
// anywhere upstream is silently dropped here unless someone remembers to list it.
export function toProduced(s: AssembledSection): ProducedSection {
  // /assemble may return table content as a parsed object; normalise to a string
  // so the renderers/editor (which expect a JSON string or prose) work.
  const raw = s.content as unknown;
  const content = raw == null ? null : typeof raw === 'string' ? raw : JSON.stringify(raw);
  return {
    section_code: s.section_code,
    title: s.title,
    display_order: s.display_order ?? 0,
    source_type: s.source_type ?? '',
    mode: s.mode,
    // /assemble only ever returns sections that were produced, and this shape is
    // synthesised rather than read — "done" was a value the backend has never sent.
    status: 'produced',
    content,
    feeder_status: 'ready',
    // Built field-by-field, so anything new has to be listed here or it is silently
    // dropped — which is exactly what happened to the analysis: the backend sent it,
    // showAnalysis asked for it, and this mapper threw it away.
    analysis: s.analysis ?? null,
  };
}

/** A placeholder shaped like the report (cover + a few sections) while it
 *  loads, instead of a lone spinner (QA audit QR-05). */
function ReportLoadingSkeleton() {
  return (
    <div role="status" aria-label="Assembling report" style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ fontSize: 12, color: '#6B7280', textAlign: 'center' }}>Assembling report…</div>
      <Skeleton className="w-full" style={{ height: 300, borderRadius: 12 }} />
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ background: '#fff', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Skeleton style={{ height: 18, width: '40%' }} />
          <Skeleton style={{ height: 12, width: '100%' }} />
          <Skeleton style={{ height: 12, width: '92%' }} />
          <Skeleton style={{ height: 12, width: '76%' }} />
        </div>
      ))}
    </div>
  );
}

/** The "approved" flag the Reports page passes in the navigation, if any. */
function readApprovedHint(state: unknown): boolean | undefined {
  if (state && typeof state === 'object' && 'approved' in state) {
    const value = (state as { approved?: unknown }).approved;
    if (typeof value === 'boolean') return value;
  }
  return undefined;
}

export default function AssembledReportPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const companyId = user?.company_id ?? null;
  // Only Spark staff send the report to the client (backend: spark_internal
  // only). Approve & Lock was removed — the client or a Hub reviewer approves.
  const isSpark = user?.role === 'spark_internal';

  const [sections, setSections] = useState<ProducedSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  // cover + brand + typography
  const [brand, setBrand] = useState<BrandColors | null>(null);
  const [coverTemplateKey, setCoverTemplateKey] = useState<string | null>(null);
  const [typography, setTypography] = useState<Typography | null>(null);
  const [coverMeta, setCoverMeta] = useState<{ company: string | null; period: string | null; title: string | null; preparedOn: string | null }>({
    company: null, period: null, title: null, preparedOn: null,
  });

  // picker catalogue
  const [coverTemplates, setCoverTemplates] = useState<CoverTemplate[]>([]);
  const [companyDefault, setCompanyDefault] = useState<CompanyDesignDefault | null>(null);
  const [palettes, setPalettes] = useState<ColorPalette[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [coverApplying, setCoverApplying] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);

  // inline edit
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [savedCode, setSavedCode] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  // approval
  // The Reports page passes whether this report is approved, so the locked
  // header shows at once. Without it (a direct link or a refresh) the status is
  // unknown until the report loads, and the edit actions stay hidden until
  // then — an approved report used to show its edit actions for the whole
  // load (QA audit QR-05).
  const approvedHint = readApprovedHint(useLocation().state);
  const [approved, setApproved] = useState(approvedHint === true);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  // Only for the step indicator — Custom reports have an extra Financial Data step.
  const [metricsMode, setMetricsMode] = useState<MetricsMode | null>(null);

  // client review ("send to client for approval")
  // A status change between two reads (the client answered, or a Hub reviewer
  // approved) reloads the whole report, so the edit controls follow it.
  const { state: review, error: reviewError, reload: reloadReview } = useClientReviewState(
    companyId, reportId, () => setRetryKey((k) => k + 1),
  );
  const [shareOpen, setShareOpen] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  const companyName = coverMeta.company ?? user?.company_name ?? null;
  // Whether we know if the report is approved: from the Reports page, or once loaded.
  const statusKnown = approvedHint !== undefined || !loading;

  // ── load: assembled report + picker catalogue ──
  useEffect(() => {
    if (!companyId || !reportId) return;
    let cancelled = false;
    setLoading(true);
    setFetchError(null);

    quarterlyReports
      .getAssembled(companyId, reportId)
      .then((res) => {
        if (cancelled) return;
        const list = (res.sections ?? [])
          .slice()
          .sort(byDisplayOrder)
          .map(toProduced);
        setSections(list);
        setMetricsMode(res.metrics_mode ?? null);
        const { key, brand: coverBrand, typography: coverTypo } = readCoverSelection(res);
        if (coverBrand) setBrand(coverBrand);
        if (key) setCoverTemplateKey(key);
        if (coverTypo) setTypography(coverTypo);
        const { approved: isApproved, approvedAt: at } = readApprovalStatus(res);
        setApproved(isApproved);
        setApprovedAt(at);
        if (skippedPicker && !isApproved) loadPickerCatalogue();
        setCoverMeta({
          company: res.header?.company_name ?? null,
          period: res.header?.period_label ?? null,
          title: res.header?.title ?? null,
          preparedOn: res.header?.prepared_on ?? null,
        });
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setFetchError(err instanceof Error ? err.message : 'Failed to assemble the report.');
          setLoading(false);
        }
      });

    // The cover picker's catalogue is only needed while the report can still be
    // edited. Known-approved: skip it (two fewer requests); if the report turns
    // out NOT approved after all, it's loaded once the report arrives (below).
    const loadPickerCatalogue = () => {
      quarterlyReports.getCoverTemplates(companyId, reportId).then((res) => {
        setCompanyDefault(res.company_default ?? null);
        if (cancelled) return;
        const t = res.cover_templates ?? [];
        setCoverTemplates(t);
        setCoverTemplateKey((prev) => prev ?? (t.find((x) => x.is_default) ?? t[0])?.key ?? null);
      }).catch(() => {});
      quarterlyReports.getColorPalettes(companyId).then((res) => {
        if (!cancelled) setPalettes(res.color_palettes ?? []);
      }).catch(() => {});
    };
    const skippedPicker = approvedHint === true;
    if (!skippedPicker) loadPickerCatalogue();

    return () => {
      cancelled = true;
    };
    // approvedHint comes from the navigation and never changes while mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, reportId, retryKey]);

  // "Saved ✓" flash auto-clears.
  useEffect(() => {
    if (!savedCode) return;
    const t = setTimeout(() => setSavedCode(null), 2000);
    return () => clearTimeout(t);
  }, [savedCode]);

  const patchContent = useCallback((code: string, content: string | null) => {
    setSections((prev) => prev.map((s) => (s.section_code === code ? { ...s, content } : s)));
  }, []);

  const handleSave = useCallback(
    async (code: string, content: string) => {
      if (!companyId || !reportId) return;
      const prev = sections.find((s) => s.section_code === code)?.content ?? null;
      setSavingCode(code);
      setEditError(null);
      patchContent(code, content); // optimistic
      try {
        const res = await quarterlyReports.saveSectionContent(companyId, reportId, code, { content });
        patchContent(code, res.section?.content ?? content); // authoritative
        setEditingCode(null);
        setSavedCode(code);
      } catch (err: unknown) {
        patchContent(code, prev); // revert
        setEditError(err instanceof Error ? err.message : 'Could not save. Please try again.');
      } finally {
        setSavingCode(null);
      }
    },
    [companyId, reportId, sections, patchContent],
  );

  const handleCoverApply = useCallback(
    async (payload: CoverSelectionPayload) => {
      if (!companyId || !reportId) return;
      setCoverApplying(true);
      setCoverError(null);
      try {
        const res = await quarterlyReports.selectCoverTemplate(companyId, reportId, payload);
        // Prefer the payload the user picked — the PATCH response may not echo
        // cover_template_key/brand/typography, which would reset to defaults.
        setCoverTemplateKey(res?.cover_template_key ?? payload.cover_template_key);
        setBrand(res?.brand ?? payload.brand);
        if (payload.typography) setTypography(res?.typography ?? payload.typography);
        setPickerOpen(false);
      } catch (err: unknown) {
        setCoverError(err instanceof Error ? err.message : 'Could not save the cover selection.');
      } finally {
        setCoverApplying(false);
      }
    },
    [companyId, reportId],
  );

  const handleShare = useCallback(
    async (email: string, message: string) => {
      if (!companyId || !reportId) throw new Error('This report can’t be sent right now.');
      const res = await quarterlyReports.shareWithClient(companyId, reportId, {
        email,
        ...(message ? { message } : {}),
      });
      setEditingCode(null);
      void reloadReview();
      return res;
    },
    [companyId, reportId, reloadReview],
  );

  const handleResend = useCallback(async () => {
    if (!companyId || !reportId) return;
    setResending(true);
    setResendError(null);
    try {
      await quarterlyReports.resendToClient(companyId, reportId);
      await reloadReview();
    } catch (err: unknown) {
      setResendError(err instanceof Error ? err.message : 'Could not resend the link.');
    } finally {
      setResending(false);
    }
  }, [companyId, reportId, reloadReview]);

  const jumpToSection = useCallback((code: string) => {
    document.getElementById(`section-${code}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  // Editable: not approved, and either never sent or the client asked for
  // changes. Until the review state loads, nothing is editable (no flash of
  // pencils on a report that's with the client); if it can't load, fall back
  // to the old rule — the backend refuses a frozen edit with 409 anyway.
  const withClient = review?.with_client ?? false;
  const sentToClient = review?.sent ?? false;
  const canEdit = !approved && (review ? review.can_edit : reviewError !== null);
  const changesRequested = review?.current?.status === 'changes_requested' && !approved;

  const bodySections = sections.filter((s) => !isCoverSection(s));

  return (
    // height 100%: see OutlinePage — the 48px double-counted the inner stepper.
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff', borderRadius: 12, overflow: 'hidden' }}>
      {reportId && (
        <QuarterlyReportStepper
          step="report"
          reportId={reportId}
          metricsMode={metricsMode}
          locked={approved || sentToClient}
        />
      )}

      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '16px 28px 14px', flexShrink: 0, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: DARK, margin: 0, lineHeight: 1.2 }}>Assembled report</h1>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: MUTED }}>
            {!statusKnown
              ? 'Loading the report…'
              : approved
                ? 'This report is approved and locked — read-only.'
                : withClient
                  ? 'The report is with the client — read-only until they answer.'
                  : changesRequested
                    ? 'The client asked for changes. Edit the sections with the pencil, then send the next version.'
                    : sentToClient
                      ? 'This report was sent to the client — read-only.'
                      : 'Cover first, then every section. Click the pencil to edit any section; changes save automatically.'}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {!statusKnown ? null : approved ? (
            <>
              <span className="badge b-gn" style={{ fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 6.2L5 8.7l4.5-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                Approved &amp; Locked{approvedAt ? ` · ${formatApprovedDate(approvedAt) ?? ''}` : ''}
              </span>
              <ArabicReportButton companyId={companyId} reportId={reportId ?? null} />
              <DownloadMenu companyId={companyId} reportId={reportId ?? null} title={coverMeta.title ?? undefined} label="Export" />
            </>
          ) : (
            <>
              {canEdit && !sentToClient && (
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  style={{ fontSize: 12.5, fontWeight: 700, padding: '9px 16px', borderRadius: 8, color: DARK, background: '#fff', border: '1px solid #D1D5DB', cursor: 'pointer' }}
                >
                  Choose cover design & colors
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {withClient && review?.current && (
        <div
          role="status"
          style={{ margin: '0 28px 12px', padding: '10px 14px', borderRadius: 10, background: '#EEF0FF', border: '1px solid #D9DCFB', fontSize: 13, color: DARK, overflowWrap: 'anywhere' }}
        >
          The report is with <strong>{review.current.client_email}</strong> for review. It can’t be edited until they answer.
        </div>
      )}

      {/* Document body — brand vars drive accents; body stays dark. */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          background: '#F4F5FB',
          padding: '20px 28px 40px',
          ['--brand-primary' as string]: brand?.primary ?? '#4040C8',
          ['--brand-secondary' as string]: brand?.secondary ?? '#4040C8',
        }}
      >
        {loading ? (
          <ReportLoadingSkeleton />
        ) : fetchError ? (
          <div style={{ maxWidth: 760, margin: '0 auto', padding: '16px 20px', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
            <span style={{ fontSize: 13, color: '#DC2626' }}>{fetchError}</span>
            <button className="bs" style={{ fontSize: 12, padding: '6px 14px' }} onClick={() => setRetryKey((k) => k + 1)}>Retry</button>
          </div>
        ) : (
          // Document centred, with the Communication Hub rail alongside it — the
          // same review & approval panel the earnings preview mounts.
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center', gap: 18 }}>
            <div style={{ flex: `0 1 ${DOC_WIDTH}px`, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Cover — page 1 */}
            <CoverRenderer
              companyName={companyName}
              period={coverMeta.period}
              title={coverMeta.title}
              preparedOn={coverMeta.preparedOn}
              brand={brand}
              templateKey={coverTemplateKey}
              maxWidth={DOC_WIDTH}
            />

            {/* Sections */}
            <div className="card" style={{ padding: '32px 40px', maxWidth: DOC_WIDTH }}>
              {bodySections.map((s, i) => {
                const isEditing = editingCode === s.section_code;
                return (
                  <section key={s.section_code} id={`section-${s.section_code}`} style={{ marginBottom: 34, scrollMarginTop: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                      <span style={{ fontFamily: MONO, fontSize: 12, fontWeight: 700, color: BRAND }}>{pad2(i + 1)}</span>
                      <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: BRAND, flex: 1, minWidth: 0, lineHeight: 1.25 }}>{s.title}</h2>
                      {savedCode === s.section_code && (
                        <span style={{ fontSize: 12, fontWeight: 700, color: GREEN, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 6.2L5 8.7l4.5-5" stroke={GREEN} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                          Saved
                        </span>
                      )}
                      {canEdit && !isEditing && s.mode !== 'attach' && (
                        <button
                          type="button"
                          onClick={() => { setEditError(null); setEditingCode(s.section_code); }}
                          aria-label={`Edit ${s.title}`}
                          title="Edit section"
                          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, borderRadius: 7, border: '1px solid #E4E6F1', background: '#fff', color: MUTED, cursor: 'pointer', flexShrink: 0 }}
                        >
                          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                            <path d="M11 2.5l2.5 2.5L6 12.5 3 13l.5-3L11 2.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                          </svg>
                        </button>
                      )}
                    </div>

                    <EditableSectionContent
                      section={s}
                      editing={isEditing}
                      saving={savingCode === s.section_code}
                      error={isEditing ? editError : null}
                      onSave={(content) => handleSave(s.section_code, content)}
                      onCancel={() => { setEditError(null); setEditingCode(null); }}
                      showAnalysis
                      companyId={companyId}
                    />
                  </section>
                );
              })}
            </div>
          </div>

            {/* Rail — status card then review & approval, the same order and
                cards the earnings preview stacks. The panel's Draft/In-review
                radios stay hidden: this status card owns that. */}
            {reportId && (
              <div style={{ width: 290, flexShrink: 0, position: 'sticky', top: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <ReportStatusCard approved={approved} approvedAt={approvedAt} />
                {review && (
                  <ClientReviewCard
                    state={review}
                    isSpark={isSpark}
                    sectionTitles={Object.fromEntries(bodySections.map((b) => [b.section_code, b.title]))}
                    resending={resending}
                    resendError={resendError}
                    onSend={() => setShareOpen(true)}
                    onResend={handleResend}
                    onJumpToSection={jumpToSection}
                  />
                )}
                {/* Hidden for Spark staff, like annual: they drive the client
                    review, the company's own people run the internal one. */}
                {!isSpark && (
                  <ReportHubPanel
                    reportId={reportId}
                    showStatus={false}
                    readOnly={approved || withClient}
                    onChanged={() => setRetryKey((k) => k + 1)}
                  />
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div style={{ flexShrink: 0, background: '#fff', borderTop: '1px solid #E5E7EF', padding: '12px 28px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        {statusKnown && !approved && (
          <button className="btn bs" style={{ fontSize: 13, padding: '10px 18px' }} onClick={() => navigate(`/quarterly-report/${reportId}/preview`)}>
            ← Back
          </button>
        )}
        <span style={{ fontSize: 12, color: MUTED }}>Cover + {bodySections.length} sections</span>
        {approved && (
          <DownloadMenu companyId={companyId} reportId={reportId ?? null} title={coverMeta.title ?? undefined} label="Export" />
        )}
      </div>

      {canEdit && pickerOpen && (
        <CoverTemplatePicker
          templates={coverTemplates}
          palettes={palettes}
          initialTemplateKey={coverTemplateKey}
          initialBrand={brand}
          initialTypography={typography}
          companyDefault={companyDefault}
          applying={coverApplying}
          error={coverError}
          onApply={handleCoverApply}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {shareOpen && review && (
        <ShareWithClientDialog
          versionNo={review.next_version_no}
          initialEmail={review.last_email}
          onSend={handleShare}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}
