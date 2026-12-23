// The client admin's License card (Admin Console → Overview).
//
// Shows the license, users used / max, and reports used / limit per type.
// Cloud: the license is the subscription — its plan name and a "Change plan"
// button to the Subscription page.
// On-premises: the Client ID to send to Spark, and boxes to paste the license
// key and unlock codes Spark sends back. The admin can never make a key.
//
// Plan: Centriton/.claude/plans/company-licensing.md

import { plainDate } from '@/lib/time';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CopyBox } from '@/components/spark/CopyBox';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { license } from '@/lib/api';
import { loadCompanyLicense, setCompanyLicense, subscribeCompanyLicense } from '@/lib/license-cache';
import { LICENSE_CARD_ID, LICENSE_KEY_BOX_ID, LICENSE_UNLOCK_BOX_ID, REQUEST_RENEWAL_HASH, REQUEST_UPGRADE_HASH, SUBSCRIPTION_PAGE, TONE_STYLE, pickBanner } from '@/components/license/LicenseBanner';
import type { CompanyLicense, LicenseStatus } from '@/types/license';

const STATUS_TEXT: Record<LicenseStatus, { label: string; cls: string }> = {
  none: { label: 'Not active yet', cls: 'b-gy' },
  active: { label: 'Active', cls: 'b-gn' },
  expired: { label: 'Expired — read only', cls: 'b-rd' },
  not_started: { label: 'Not started yet', cls: 'b-am' },
  invalid: { label: 'Key not valid here — read only', cls: 'b-rd' },
  locked: { label: 'Locked — read only', cls: 'b-rd' },
};

function moduleLabel(data: CompanyLicense, key: string): string {
  return data.modules_catalogue.find((m) => m.key === key)?.label ?? key;
}

function reportLabel(data: CompanyLicense, reportType: string): string {
  return data.modules_catalogue.find((m) => m.report_type === reportType)?.label ?? reportType;
}

// A paste box with one button: the license key or an unlock code.
function PasteBox({
  id,
  label,
  button,
  onSubmit,
}: {
  id: string;
  label: string;
  button: string;
  onSubmit: (value: string) => Promise<void>;
}) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSubmit(value.trim());
      setValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ marginTop: 12 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: '#5A6080', marginBottom: 4 }}>{label}</div>
      <textarea id={id} className="inp" rows={3} required value={value} onChange={(e) => setValue(e.target.value)} style={{ width: '100%', fontFamily: "'DM Mono', monospace", fontSize: 11 }} />
      {error && <div style={{ fontSize: 12, color: '#DC2626', marginTop: 4 }}>{error}</div>}
      <div style={{ textAlign: 'right', marginTop: 6 }}>
        <button type="submit" className="btn bp bsm" disabled={saving || !value.trim()}>{saving ? 'Checking…' : button}</button>
      </div>
    </form>
  );
}

export function LicenseCard() {
  const { refreshPermissions } = useAuth();
  const [data, setData] = useState<CompanyLicense | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    // Shared with the sidebar and banner: one request per page, not three (QA audit AC-04).
    loadCompanyLicense().then(setData).catch((e) => setError(e instanceof Error ? e.message : 'Failed to load the license.'));
  }, []);

  useEffect(load, [load]);
  // A newer license fetched elsewhere (e.g. the banner noticing activation) shows here too.
  useEffect(() => subscribeCompanyLicense(setData), []);

  // Opened from the license banner (/admin-console#license-key-box): once the
  // card is drawn, scroll to the part it asked for and put the cursor there.
  const { hash } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!data || !hash) return;
    // Old "Request upgrade / renewal" links: on the cloud that's the Subscription page now.
    if (hash === `#${REQUEST_UPGRADE_HASH}` || hash === `#${REQUEST_RENEWAL_HASH}`) {
      if (data.deployment === 'cloud') navigate(SUBSCRIPTION_PAGE, { replace: true });
      return;
    }
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (target instanceof HTMLTextAreaElement) target.focus({ preventScroll: true });
  }, [data, hash, navigate]);

  // After a key or unlock code is accepted: show it, and refresh the login so
  // the licensed modules appear without logging out.
  const afterChange = async (next: CompanyLicense) => {
    // Store the server's new answer for the sidebar and banner too, not just this card.
    setCompanyLicense(next);
    setData(next);
    try {
      await refreshPermissions();
    } catch {
      // The card is already up to date; the sidebar catches up on next login.
    }
  };

  if (error) return <div className="card" style={{ padding: 18, fontSize: 12, color: '#DC2626' }}>{error}</div>;
  if (!data) return <LicenseCardSkeleton />;

  const status = STATUS_TEXT[data.status] ?? STATUS_TEXT.none;
  const onPrem = data.deployment === 'on_prem';

  return (
    <div id={LICENSE_CARD_ID} className="card" style={{ padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: '#1A1D2E' }}>
            {onPrem ? 'License' : data.plan_name ? `Subscription · ${data.plan_name}` : 'Subscription'}
          </span>
          <span className={`badge ${status.cls}`}>{status.label}</span>
          {data.lock_id && <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11 }}>Lock ID {data.lock_id}</span>}
        </div>
        {!onPrem && (
          <button type="button" className="btn bs bsm" onClick={() => navigate(SUBSCRIPTION_PAGE)}>
            {data.status === 'none' ? 'Choose a plan' : data.status === 'expired' ? 'Renew subscription' : 'Change plan'}
          </button>
        )}
      </div>

      <CardNotice data={data} />

      {data.status !== 'none' && data.starts_at && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10, marginTop: 14 }}>
          <Usage label="Users" used={data.seats_used} limit={data.max_seats} />
          {Object.entries(data.reports_used).map(([type, used]) => (
            <Usage key={type} label={reportLabel(data, type)} used={used} limit={data.report_limits[type] ?? null} />
          ))}
          <div>
            <div style={{ fontSize: 11, color: '#9BA3C4' }}>Period</div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#1A1D2E' }}>{plainDate(data.starts_at)} → {plainDate(data.expires_at)}</div>
          </div>
        </div>
      )}

      {data.modules.length > 0 && (
        <div style={{ marginTop: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {data.modules.map((m) => <span key={m} className="badge b-or">{moduleLabel(data, m)}</span>)}
        </div>
      )}

      {onPrem && (
        <>
          {data.server_id && <CopyBox label="Client ID — send this to Centriyon" value={data.server_id} />}
          {/* Locked: only an unlock code helps (a new key keeps the lock), so
              show only that box; the key box comes back once unlocked. */}
          {data.status === 'locked' ? (
            <PasteBox id={LICENSE_UNLOCK_BOX_ID} label="Unlock code from Centriyon" button="Unlock" onSubmit={async (code) => afterChange(await license.unlock(code))} />
          ) : (
            <PasteBox id={LICENSE_KEY_BOX_ID} label="License key from Centriyon" button="Activate license" onSubmit={async (key) => afterChange(await license.activate(key))} />
          )}
        </>
      )}
      {!onPrem && data.status === 'locked' && (
        <PasteBox id={LICENSE_UNLOCK_BOX_ID} label="Unlock code from Centriyon" button="Unlock" onSubmit={async (code) => afterChange(await license.unlock(code))} />
      )}
    </div>
  );
}

function Usage({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const full = limit != null && used >= limit;
  return (
    <div>
      <div style={{ fontSize: 11, color: '#9BA3C4' }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 800, fontFamily: "'DM Mono', monospace", color: full ? '#DC2626' : '#1A1D2E' }}>
        {used} / {limit ?? '∞'}
      </div>
    </div>
  );
}

// Same shape as the loaded card (title + badge, button, usage numbers,
// module tags), so nothing jumps when the license arrives.
function LicenseCardSkeleton() {
  return (
    <div className="card" style={{ padding: 18 }} aria-busy="true" aria-label="Loading license">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Skeleton style={{ width: 56, height: 14 }} />
          <Skeleton style={{ width: 52, height: 18, borderRadius: 999 }} />
        </div>
        <Skeleton style={{ width: 118, height: 30, borderRadius: 8 }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10, marginTop: 14 }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <Skeleton style={{ width: 70, height: 10 }} />
            <Skeleton style={{ width: 64, height: 18, marginTop: 6 }} />
          </div>
        ))}
      </div>
      <div style={{ marginTop: 12, display: 'flex', gap: 6 }}>
        <Skeleton style={{ width: 92, height: 20, borderRadius: 999 }} />
        <Skeleton style={{ width: 108, height: 20, borderRadius: 999 }} />
      </div>
    </div>
  );
}

// The banner's message, always shown on the card (no ✕): closing the banner
// never hides that the license is ending, expired, locked, ... Same wording as
// the banner (pickBanner), with nothing treated as closed.
function CardNotice({ data }: { data: CompanyLicense }) {
  const banner = pickBanner(data, new Set());
  if (!banner) return null;
  return (
    <div
      role="note"
      style={{ marginTop: 10, padding: '9px 12px', borderRadius: 10, fontSize: 12, lineHeight: 1.5, display: 'flex', gap: 8, ...TONE_STYLE[banner.tone] }}
    >
      <span style={{ fontWeight: 800 }}>{banner.icon}</span>
      <span>
        <b>{banner.title}</b> {banner.text}
      </span>
    </div>
  );
}
