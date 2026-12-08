import { useCallback, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { clientReview } from '@/lib/api';
import type { ClientReviewState } from '@/types/quarterly';
import { ClientReviewCard } from './ClientReviewCard';
import { ShareWithClientDialog } from './ShareWithClientDialog';

/**
 * The "Client review" card plus its Send dialog and the Send / Resend calls —
 * the one piece the quarterly, earnings and board Report pages all mount in
 * their right rail. The page owns the review state (it also needs it to decide
 * what's editable) and passes it in with its `reload`.
 */
export function ClientReviewRail({
  companyId,
  reportId,
  review,
  reload,
  sectionTitles,
  onJumpToSection,
  onSent,
}: {
  companyId: string | null;
  reportId: string;
  review: ClientReviewState;
  reload: () => Promise<void>;
  sectionTitles: Record<string, string>;
  onJumpToSection: (code: string) => void;
  /** Called after a successful send (e.g. to close an open section editor). */
  onSent?: () => void;
}) {
  const { user } = useAuth();
  // Only Spark staff send to the client (the backend allows spark_internal only).
  const isSpark = user?.role === 'spark_internal';
  const [shareOpen, setShareOpen] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);

  const handleShare = useCallback(
    async (email: string, message: string) => {
      if (!companyId) throw new Error('This report can’t be sent right now.');
      const res = await clientReview.share(companyId, reportId, {
        email,
        ...(message ? { message } : {}),
      });
      onSent?.();
      void reload();
      return res;
    },
    [companyId, reportId, reload, onSent],
  );

  const handleResend = useCallback(async () => {
    if (!companyId) return;
    setResending(true);
    setResendError(null);
    try {
      await clientReview.resend(companyId, reportId);
      await reload();
    } catch (err: unknown) {
      setResendError(err instanceof Error ? err.message : 'Could not resend the link.');
    } finally {
      setResending(false);
    }
  }, [companyId, reportId, reload]);

  return (
    <>
      <ClientReviewCard
        state={review}
        isSpark={isSpark}
        sectionTitles={sectionTitles}
        resending={resending}
        resendError={resendError}
        onSend={() => setShareOpen(true)}
        onResend={handleResend}
        onJumpToSection={onJumpToSection}
      />
      {shareOpen && (
        <ShareWithClientDialog
          versionNo={review.next_version_no}
          initialEmail={review.last_email}
          onSend={handleShare}
          onClose={() => setShareOpen(false)}
        />
      )}
    </>
  );
}

/** The "with the client" banner a Report page shows above the document. */
export function WithClientBanner({ review }: { review: ClientReviewState | null }) {
  if (!review?.with_client || !review.current) return null;
  return (
    <div
      role="status"
      style={{ margin: '0 0 12px', padding: '10px 14px', borderRadius: 10, background: '#EEF0FF', border: '1px solid #D9DCFB', fontSize: 13, color: '#1F2340', overflowWrap: 'anywhere' }}
    >
      The report is with <strong>{review.current.client_email}</strong> for review. It can’t be edited until they answer.
    </div>
  );
}
