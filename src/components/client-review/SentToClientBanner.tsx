import { useAuth } from '@/context/AuthContext';
import { useClientReviewState } from '@/hooks/use-client-review-state';

/**
 * Shown on the steps before the Report page (quarterly, earnings and board)
 * once the report has been sent to the client. From then on
 * the report is frozen there (the backend refuses those edits with 409); the
 * only edits left are the section pencils on the Report page, after the client
 * asks for changes. Renders nothing for a report that was never sent.
 */
export function SentToClientBanner({
  reportId,
  margin = '0 28px 12px',
}: {
  reportId: string | undefined;
  margin?: string;
}) {
  const { user } = useAuth();
  const { state } = useClientReviewState(user?.company_id ?? null, reportId);
  if (!state?.sent) return null;
  return (
    <div
      role="status"
      style={{ margin, padding: '10px 14px', borderRadius: 10, background: '#EEF0FF', border: '1px solid #D9DCFB', fontSize: 13, color: '#1F2340', lineHeight: 1.5 }}
    >
      This report was sent to the client. Make changes on the Report page after the client asks for changes.
    </div>
  );
}
