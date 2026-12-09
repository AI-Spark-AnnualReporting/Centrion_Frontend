import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import { ReportLanguageContext, SectionContent } from '@/components/quarterly/SectionContent';
import { useClientReviewState } from '@/hooks/use-client-review-state';
import {
  ArabicApiError, arabicEdition, englishReportPath,
  type ArabicReport, type ArabicReportKind, type ArabicSectionEdit,
} from '@/lib/quarterlyArabicApi';
import type { ProducedSection } from '@/types/quarterly';

/**
 * Edit Arabic: the team edits the whole Arabic report by hand, on one page
 * (annual's Edit Arabic). Text sections only; tables keep their figures.
 * Not while the client has it, nor once they approved it. After the client
 * asked for changes, their comments show beside each section, and the next
 * send is the next version.
 * Plan: Centriton/.claude/plans/create-arabic-annual-parity.md
 */

const DARK = '#1F2340';
const MUTED = '#6B7280';
const DOC_WIDTH = 820;
const ARABIC_FONT = "'Noto Naskh Arabic', 'Geeza Pro', 'Arial', serif";

interface Draft {
  text: string;
  heading: string | null;
}

/** The editable text of a section: its prose, and its heading if it has one. */
function draftFor(content: unknown): Draft | null {
  if (typeof content === 'string') return { text: content, heading: null };
  if (content && typeof content === 'object' && !Array.isArray(content)) {
    const record = content as Record<string, unknown>;
    if (typeof record.content === 'string' && !('rows' in record)) {
      return { text: record.content, heading: typeof record.heading === 'string' ? record.heading : null };
    }
  }
  return null;
}

function toProduced(section: { section_code: string; title: string; mode?: string; source_type?: string; content: unknown; display_order?: number }): ProducedSection {
  const raw = section.content;
  return {
    section_code: section.section_code,
    title: section.title,
    display_order: section.display_order ?? 0,
    source_type: section.source_type ?? '',
    mode: section.mode ?? '',
    status: 'produced',
    content: raw == null ? null : typeof raw === 'string' ? raw : JSON.stringify(raw),
    feeder_status: 'ready',
    analysis: null,
  } as ProducedSection;
}

export default function ArabicEditPage({ kind = 'quarterly' }: { kind?: ArabicReportKind }) {
  const { reportId } = useParams<{ reportId: string }>();
  const { user } = useAuth();
  const companyId = user?.company_id ?? null;
  const navigate = useNavigate();
  const ready = !!reportId && (kind !== 'quarterly' || !!companyId);

  const [report, setReport] = useState<ArabicReport | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const review = useClientReviewState(companyId, reportId, undefined, 'arabic').state;

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    arabicEdition.get({ kind, companyId, reportId: reportId ?? '' }, controller.signal)
      .then((next) => {
        setReport(next);
        const first: Record<string, Draft> = {};
        for (const section of next.sections ?? []) {
          const draft = draftFor(section.content as unknown);
          if (draft) first[section.section_code] = draft;
        }
        setDrafts(first);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ArabicApiError && error.status === 404) setMissing(true);
        else setLoadError(error instanceof Error ? error.message : 'Couldn’t load the Arabic report.');
      });
    return () => controller.abort();
  }, [ready, kind, companyId, reportId]);

  // The client's comments from the latest round that asked for changes.
  const comments = useMemo(() => {
    const current = review?.current;
    return current?.status === 'changes_requested' ? current.comments ?? [] : [];
  }, [review]);

  if (!ready || !reportId) return null;
  const arabicPage = `${englishReportPath(kind, reportId)}/arabic`;
  const back = (
    <Link to={arabicPage} style={{ fontSize: 13, color: '#4040C8', fontWeight: 700, textDecoration: 'none' }}>
      ← Back to the Arabic report
    </Link>
  );

  const blocked = missing
    ? 'There is no Arabic report to edit yet. Create it first.'
    : review?.with_client
      ? 'The Arabic report is with the client for review. You can edit it once they answer.'
      : review && !review.can_edit
        ? 'The client approved this Arabic report, so it can’t be changed.'
        : null;
  if (blocked || loadError) {
    return (
      <div style={{ maxWidth: 520, margin: '60px auto', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p role="alert" style={{ fontSize: 14, color: DARK, margin: 0 }}>{blocked ?? loadError}</p>
        {back}
      </div>
    );
  }
  if (!report) {
    return (
      <div role="status" aria-label="Loading the Arabic report" style={{ maxWidth: DOC_WIDTH, margin: '24px auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Skeleton className="w-full" style={{ height: 120, borderRadius: 12 }} />
        <Skeleton className="w-full" style={{ height: 220, borderRadius: 12 }} />
      </div>
    );
  }

  const sections = report.sections ?? [];
  const original = (code: string) => draftFor(sections.find((s) => s.section_code === code)?.content as unknown);
  const changed: ArabicSectionEdit[] = Object.entries(drafts)
    .filter(([code, draft]) => {
      const before = original(code);
      return before && (before.text !== draft.text || before.heading !== draft.heading);
    })
    .map(([code, draft]) => ({ section_code: code, text: draft.text, ...(draft.heading !== null ? { heading: draft.heading } : {}) }));
  const emptyOne = changed.find((edit) => !edit.text.trim());

  const save = async () => {
    if (!changed.length || emptyOne) return;
    setSaving(true);
    setSaveError(null);
    try {
      await arabicEdition.save({ kind, companyId, reportId }, changed);
      navigate(arabicPage);
    } catch (error: unknown) {
      setSaveError(error instanceof Error ? error.message : 'Couldn’t save the Arabic report.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '16px 28px 14px', flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: DARK, margin: 0 }}>Edit Arabic</h1>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: MUTED }}>
            Change the text of any section, then save. Tables keep their figures.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {back}
          <button type="button" className="bp" onClick={() => void save()} disabled={saving || !changed.length || !!emptyOne}
            title={emptyOne ? 'A section’s text can’t be empty.' : !changed.length ? 'Nothing changed yet.' : undefined}
            style={{ fontSize: 13, padding: '9px 18px', opacity: saving || !changed.length || emptyOne ? 0.6 : 1 }}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
      {saveError && (
        <div role="alert" style={{ margin: '0 28px 12px', padding: '10px 14px', borderRadius: 10, background: '#FEF2F2', border: '1px solid #FECACA', fontSize: 13, color: '#B91C1C' }}>
          {saveError}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', background: '#F4F5FB', padding: '20px 28px 40px' }}>
        <div dir="rtl" lang="ar" className="card qr-arabic-edit" style={{ maxWidth: DOC_WIDTH, margin: '0 auto', padding: '28px 32px' }}>
          <style>{`.qr-arabic-edit, .qr-arabic-edit * { font-family: ${ARABIC_FONT} !important; }`}</style>
          {sections.map((section) => {
            const draft = drafts[section.section_code];
            const sectionComments = comments.filter((c) => c.section_code === section.section_code);
            return (
              <section key={section.section_code} style={{ marginBottom: 30 }}>
                <h2 style={{ margin: '0 0 10px', fontSize: 18, fontWeight: 800, color: '#4040C8' }}>{section.title}</h2>
                {sectionComments.length > 0 && (
                  <ul dir="auto" style={{ margin: '0 0 10px', padding: '8px 12px', listStyle: 'none', background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: 8, fontSize: 13 }}>
                    {sectionComments.map((c) => <li key={c.id}>Client: {c.text}</li>)}
                  </ul>
                )}
                {draft ? (
                  <>
                    {draft.heading !== null && (
                      <input
                        aria-label={`Heading of ${section.title}`}
                        value={draft.heading}
                        onChange={(e) => setDrafts((all) => ({ ...all, [section.section_code]: { ...draft, heading: e.target.value } }))}
                        style={{ width: '100%', marginBottom: 8, padding: '8px 10px', fontSize: 15, fontWeight: 700, border: '1px solid #D1D5DB', borderRadius: 8 }}
                      />
                    )}
                    <textarea
                      aria-label={`Text of ${section.title}`}
                      value={draft.text}
                      onChange={(e) => setDrafts((all) => ({ ...all, [section.section_code]: { ...draft, text: e.target.value } }))}
                      rows={Math.min(24, Math.max(6, Math.ceil(draft.text.length / 90)))}
                      style={{ width: '100%', padding: '10px 12px', fontSize: 14, lineHeight: 1.8, border: `1px solid ${draft.text.trim() ? '#D1D5DB' : '#DC2626'}`, borderRadius: 8, resize: 'vertical' }}
                    />
                    {!draft.text.trim() && (
                      <p dir="ltr" style={{ margin: '4px 0 0', fontSize: 12, color: '#DC2626' }}>This section’s text can’t be empty.</p>
                    )}
                  </>
                ) : (
                  <ReportLanguageContext.Provider value="arabic">
                    <SectionContent section={toProduced(section as never)} companyId={companyId} />
                  </ReportLanguageContext.Provider>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
