import { useEffect, useState } from 'react';
import AiLoadingScreen from '@/pages/onboarding/AiLoadingScreen';
import { arabicEdition, type ArabicReportKind, type TranslationJob } from '@/lib/quarterlyArabicApi';

const DARK = '#1F2340';
const MUTED = '#6B7280';

const TIPS = [
  'Every figure stays exactly as in the English report: only the words are translated.',
  'Names and line items are translated one way across every section.',
  'You can export the Arabic report as PDF or Word once it is ready.',
  'Create again makes a fresh translation from the approved English report.',
];

const STEPS = [
  'Preparing the translation brief',
  'Translating the sections',
  'Putting the Arabic report together',
];

/**
 * Follows one translation: the standard full-screen AI loader (Centriyon
 * logo, milestones, tips) driven by the job's real progress, then onDone, or
 * a failure card with Retry. jobId null = the start request is still on its way;
 * the view shows at once at its first step.
 */
export function TranslationProgress({
  kind,
  companyId,
  jobId,
  onDone,
  onRetry,
  onClose,
}: {
  kind: ArabicReportKind;
  companyId: string | null;
  jobId: string | null;
  onDone: () => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const [job, setJob] = useState<TranslationJob | null>(null);

  // Re-read the job every 3 s until it ends.
  useEffect(() => {
    if (!jobId) return;
    setJob(null);
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await arabicEdition.job({ kind, companyId }, jobId);
        if (stopped) return;
        setJob(next);
        if (next.status !== 'running') return;
      } catch {
        /* a failed poll is tried again */
      }
      if (!stopped) timer = setTimeout(poll, 3000);
    };
    poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [kind, companyId, jobId]);

  if (job?.status === 'failed' || job?.status === 'timeout') {
    return (
      <div role="alertdialog" aria-labelledby="qr-translate-failed" style={overlay}>
        <div style={card}>
          <div style={{ fontSize: 28 }} aria-hidden="true">⚠️</div>
          <h2 id="qr-translate-failed" style={{ margin: '10px 0 6px', fontSize: 19, fontWeight: 800, color: DARK }}>
            We couldn&apos;t translate the report
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: '#374151', overflowWrap: 'anywhere' }}>
            {job.error || 'The translation did not finish. Please try again.'}
          </p>
          <p style={{ margin: '6px 0 0', fontSize: 12, color: MUTED }}>
            Nothing was saved. Any earlier Arabic version is unchanged.
          </p>
          <div style={{ marginTop: 22, display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button type="button" className="bs" onClick={onClose} style={{ fontSize: 13, padding: '9px 16px' }}>Back to report</button>
            <button type="button" className="bp" onClick={onRetry} style={{ fontSize: 13, padding: '9px 18px' }}>Retry</button>
          </div>
        </div>
      </div>
    );
  }

  const translating = job?.stage === 'translate' && (job.total ?? 0) > 0;
  const done = job?.done ?? 0;
  const total = job?.total ?? 0;
  // The brief is a small first step; the sections are the rest of the bar.
  const progress = translating ? 5 + Math.round((done / total) * 90) : 3;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1400, overflowY: 'auto' }}>
      <AiLoadingScreen
        title="Creating your Arabic report"
        subtitle={translating
          ? 'Each section is translated with the same terms and style.'
          : 'Reading the whole report to fix names, terms and style first.'}
        milestones={STEPS}
        tips={TIPS}
        controlledProgress={progress}
        progressCaption={translating ? `${done} of ${total} sections` : 'Preparing the translation brief'}
        activeMilestone={translating ? 1 : 0}
        done={job?.status === 'completed'}
        doneTitle="Your Arabic report is ready"
        doneSubtitle="Opening it now."
        onDone={onDone}
      />
    </div>
  );
}

const overlay: React.CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 1400, display: 'flex', alignItems: 'center',
  justifyContent: 'center', padding: 20, overflowY: 'auto',
  background: 'radial-gradient(120% 80% at 50% -10%, #EEEFFE 0%, #F4F5FB 45%, #F4F5FB 100%)',
};

const card: React.CSSProperties = {
  width: '100%', maxWidth: 520, background: '#fff', border: '1px solid #E2E4F0',
  borderRadius: 16, padding: '32px 32px 28px', textAlign: 'center',
  boxShadow: '0 30px 70px rgba(20,22,40,.14)',
};
