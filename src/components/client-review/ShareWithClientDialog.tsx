import { useEffect, useRef, useState } from 'react';
import type { ClientShareResult } from '@/types/quarterly';

const DARK = '#1A1D2E';
const MUTED = '#6B7280';
const RED = '#DC2626';
const MAX_MESSAGE = 2000;

// Loose on purpose (same rule as the backend): the mail server is the real
// check; this only catches obvious typos before a round trip.
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function emailProblem(email: string): string | null {
  const cleaned = email.trim();
  if (!cleaned) return 'Enter the client’s email address.';
  if (cleaned.length > 320 || !EMAIL_PATTERN.test(cleaned)) return 'Enter a valid email address.';
  return null;
}

/**
 * "Send to client" dialog. Two phases: the form, then "Sent to the client"
 * with the link to copy (shown once — Resend makes a new one).
 * Same modal shell as ApproveConfirmDialog.
 */
export function ShareWithClientDialog({
  versionNo,
  initialEmail,
  onSend,
  onClose,
}: {
  versionNo: number;
  initialEmail: string | null;
  onSend: (email: string, message: string) => Promise<ClientShareResult>;
  onClose: () => void;
}) {
  const [email, setEmail] = useState(initialEmail ?? '');
  const [message, setMessage] = useState('');
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ClientShareResult | null>(null);
  const [copied, setCopied] = useState(false);
  const sendingRef = useRef(false);

  const problem = emailProblem(email);
  const tooLong = message.length > MAX_MESSAGE;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, sending]);

  const handleSend = async () => {
    setTouched(true);
    // A ref, not the state: two clicks in the same tick both see sending=false.
    if (problem || tooLong || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      setResult(await onSend(email.trim(), message.trim()));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send the report. Try again.');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const copyLink = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const label = `Version ${versionNo}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Send to client"
      onClick={sending ? undefined : onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1400,
        background: 'rgba(20,22,40,.45)', backdropFilter: 'blur(2px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(480px, 100%)', background: '#fff', borderRadius: 16, boxShadow: '0 24px 60px rgba(20,22,40,.28)', overflow: 'hidden' }}
      >
        {result ? (
          <div style={{ padding: '20px 22px' }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: DARK }}>
              {result.email_status === 'sent' ? 'Sent to the client' : 'The link is ready'}
            </div>
            {result.email_status === 'sent' ? (
              <p style={{ margin: '10px 0 0', fontSize: 13, color: MUTED, lineHeight: 1.6 }}>
                {label} was emailed to <strong>{result.client_email}</strong>.
              </p>
            ) : (
              <p role="alert" style={{ margin: '10px 0 0', fontSize: 13, color: RED, lineHeight: 1.6 }}>
                The link was made but the email didn’t send. Copy the link and send it to {result.client_email} yourself.
              </p>
            )}
            <div style={{ marginTop: 14, display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                readOnly
                value={result.link}
                aria-label="Review link"
                onFocus={(e) => e.currentTarget.select()}
                style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '8px 10px', border: '1px solid #E4E6F1', borderRadius: 8, color: DARK }}
              />
              <button type="button" className="btn bs" onClick={copyLink} style={{ fontSize: 12.5, padding: '8px 14px', flexShrink: 0 }}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 12, color: MUTED, lineHeight: 1.5 }}>
              Copy the link now if you want to send it yourself. It can’t be shown again here; Resend makes a new one.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
              <button type="button" className="btn bp" onClick={onClose} style={{ fontSize: 13, padding: '10px 22px' }}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ padding: '20px 22px 4px' }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: DARK }}>
                {versionNo > 1 ? `Send version ${versionNo} to client` : 'Send to client'}
              </div>
              <p style={{ margin: '10px 0 0', fontSize: 13, color: MUTED, lineHeight: 1.6 }}>
                {label} goes to one person by private link, no login needed. While they have it, nobody can edit the report.
              </p>

              <label htmlFor="client-email" style={{ display: 'block', marginTop: 16, fontSize: 12.5, fontWeight: 700, color: DARK }}>
                Client email
              </label>
              <input
                id="client-email"
                type="email"
                autoComplete="email"
                value={email}
                disabled={sending}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched(true)}
                aria-invalid={touched && !!problem}
                aria-describedby={touched && problem ? 'client-email-error' : undefined}
                style={{ width: '100%', marginTop: 6, fontSize: 13, padding: '9px 11px', borderRadius: 8, border: `1px solid ${touched && problem ? RED : '#D1D5DB'}` }}
              />
              {touched && problem && (
                <div id="client-email-error" style={{ marginTop: 5, fontSize: 12, color: RED }}>{problem}</div>
              )}

              <label htmlFor="client-message" style={{ display: 'block', marginTop: 14, fontSize: 12.5, fontWeight: 700, color: DARK }}>
                Message <span style={{ fontWeight: 400, color: MUTED }}>(optional)</span>
              </label>
              <textarea
                id="client-message"
                value={message}
                disabled={sending}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                dir="auto"
                style={{ width: '100%', marginTop: 6, fontSize: 13, padding: '9px 11px', borderRadius: 8, border: `1px solid ${tooLong ? RED : '#D1D5DB'}`, resize: 'vertical', fontFamily: 'inherit' }}
              />
              <div style={{ marginTop: 4, fontSize: 11.5, color: tooLong ? RED : MUTED, textAlign: 'right' }}>
                {tooLong ? `Too long — keep it under ${MAX_MESSAGE} characters. ` : ''}{message.length}/{MAX_MESSAGE}
              </div>

              {error && <div role="alert" style={{ marginTop: 8, fontSize: 12.5, color: RED }}>{error}</div>}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, padding: '14px 22px 20px' }}>
              <button type="button" className="btn bs" onClick={onClose} disabled={sending} style={{ fontSize: 13, padding: '9px 18px' }}>
                Cancel
              </button>
              <button
                type="button"
                className="btn bp"
                onClick={handleSend}
                disabled={sending || (touched && (!!problem || tooLong))}
                style={{ fontSize: 13, padding: '10px 22px', opacity: sending ? 0.6 : 1 }}
              >
                {sending ? 'Sending…' : 'Send'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
