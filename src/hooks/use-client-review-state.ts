import { useCallback, useEffect, useRef, useState } from 'react';
import { clientReview, type ReviewLanguage } from '@/lib/api';
import type { ClientReviewState } from '@/types/quarterly';

// How often the card re-reads while the page is open, so the client's answer
// shows up without a refresh — the same 60 s annual uses.
const POLL_MS = 60_000;

/**
 * The quarterly report's client review state ("sent to client", "changes
 * requested", …), kept fresh: re-read every 60 s while the tab is visible and
 * whenever the window gets focus.
 *
 * `onStatusChange` fires when the review status changes between two reads
 * (e.g. the client just approved) so the page can reload the report itself.
 */
export function useClientReviewState(
  companyId: string | null,
  reportId: string | undefined,
  onStatusChange?: () => void,
  // "arabic" = the Arabic edition's own review (Create Arabic).
  language: ReviewLanguage = 'english',
) {
  const [state, setState] = useState<ClientReviewState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastKey = useRef<string | null>(null);
  const onChangeRef = useRef(onStatusChange);
  onChangeRef.current = onStatusChange;

  const reload = useCallback(async () => {
    if (!companyId || !reportId) return;
    try {
      const next = await clientReview.get(companyId, reportId, undefined, language);
      const key = `${next.report_status}|${next.current?.version_no ?? 0}|${next.current?.status ?? 'none'}`;
      if (lastKey.current !== null && lastKey.current !== key) onChangeRef.current?.();
      lastKey.current = key;
      setState(next);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load the client review.');
    }
  }, [companyId, reportId, language]);

  useEffect(() => {
    lastKey.current = null;
    void reload();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, POLL_MS);
    const onFocus = () => void reload();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [reload]);

  return { state, error, reload };
}
