import { useEffect, useRef, useState } from 'react';
import { quarterlyArabic, type TranslationJob } from '@/lib/quarterlyArabicApi';

const ACCENT = '#4040C8';
const DARK = '#1F2340';
const MUTED = '#6B7280';

const STEPS = [
  'Preparing the translation brief',
  'Translating the sections',
  'Putting the Arabic report together',
];

/**
 * Follows one translation: a full-screen progress view, then onDone, or a
 * failure card with Retry. jobId null = the start request is still on its way;
 * the view shows at once at its first step.
 */
export function TranslationProgress({
  companyId,
  jobId,
  onDone,
  onRetry,
  onClose,
}: {
  companyId: string;
  jobId: string | null;
  onDone: () => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const [job, setJob] = useState<TranslationJob | null>(null);
  const finished = useRef(false);

  // Re-read the job every 3 s until it ends.
  useEffect(() => {
    if (!jobId) return;
    finished.current = false;
    setJob(null);
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await quarterlyArabic.job(companyId, jobId);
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
  }, [companyId, jobId]);

  useEffect(() => {
    if (job?.status === 'completed' && !finished.current) {
      finished.current = true;
      onDone();
    }
  }, [job, onDone]);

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
  const isComplete = job?.status === 'completed';
  const percent = isComplete ? 100 : translating ? 5 + Math.round((done / total) * 90) : 3;
  const activeStep = isComplete ? 2 : translating ? 1 : 0;

  return (
    <div role="status" aria-live="polite" style={overlay}>
      <div style={card}>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: DARK }}>
          {isComplete ? 'Your Arabic report is ready' : 'Creating your Arabic report'}
        </h2>
        <p style={{ margin: '6px 0 18px', fontSize: 13, color: MUTED }}>
          {isComplete
            ? 'Opening it now.'
            : translating
              ? 'Each section is translated with the same terms and style.'
              : 'Reading the whole report to fix names, terms and style first.'}
        </p>
        <div style={{ height: 8, borderRadius: 99, background: '#E6E8F5', overflow: 'hidden' }}>
          <div style={{ width: `${percent}%`, height: '100%', background: ACCENT, transition: 'width .4s ease' }} />
        </div>
        <p style={{ margin: '8px 0 16px', fontSize: 12, color: MUTED }}>
          {translating ? `${done} of ${total} sections` : 'Preparing the translation brief'}
        </p>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {STEPS.map((step, index) => (
            <li key={step} style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', color: index <= activeStep ? DARK : MUTED, fontWeight: index === activeStep ? 700 : 500 }}>
              <span aria-hidden="true" style={{ width: 18, textAlign: 'center', color: index < activeStep || isComplete ? '#16A34A' : ACCENT }}>
                {index < activeStep || isComplete ? '✓' : index === activeStep ? '●' : '○'}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>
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
