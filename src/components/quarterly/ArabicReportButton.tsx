import { useEffect, useState } from 'react';
import { quarterlyArabic } from '@/lib/quarterlyArabicApi';

/**
 * Create Arabic / Open Arabic on the quarterly Report page. Mounted only for an
 * approved report. Both open the Arabic page in a NEW tab, on the click (a tab
 * opened later is blocked by the browser); Create Arabic adds ?create=1 and the
 * translation starts there. Hidden for a report that is itself in Arabic.
 */
export function ArabicReportButton({
  companyId,
  reportId,
  contentLanguage,
}: {
  companyId: string | null;
  reportId: string | null;
  contentLanguage?: string | null;
}) {
  // null = still checking, so the label never flips from Create to Open in view.
  const [exists, setExists] = useState<boolean | null>(null);

  useEffect(() => {
    if (!companyId || !reportId) return;
    const controller = new AbortController();
    quarterlyArabic
      .get(companyId, reportId, controller.signal)
      .then(() => setExists(true))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        // 404 = not created yet. Any other failure: offer Create; the server
        // answers 409 "ready" if it does exist and the Arabic page just shows it.
        setExists(false);
        void error;
      });
    return () => controller.abort();
  }, [companyId, reportId]);

  if (!companyId || !reportId || contentLanguage === 'arabic') return null;

  const page = `/quarterly-report/${encodeURIComponent(reportId)}/report/arabic`;
  const open = () => {
    window.open(exists ? page : `${page}?create=1`, '_blank', 'noopener');
  };

  return (
    <button
      type="button"
      onClick={open}
      disabled={exists === null}
      style={{
        fontSize: 12.5, fontWeight: 700, padding: '9px 16px', borderRadius: 8,
        color: '#1F2340', background: '#fff', border: '1px solid #D1D5DB',
        cursor: exists === null ? 'default' : 'pointer', opacity: exists === null ? 0.6 : 1,
        display: 'inline-flex', alignItems: 'center', gap: 6,
      }}
    >
      <span lang="ar" aria-hidden="true">ع</span>
      {exists ? 'Open Arabic' : 'Create Arabic'}
    </button>
  );
}
