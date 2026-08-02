import { useRef, useState } from 'react';
import { INK, MUTED, FAINT, ACCENT, DANGER } from '@/components/earnings/tokens';
import type { IrBriefingFilingType } from '@/types/ir-briefing';

export type TileStatus = 'idle' | 'uploading' | 'completed' | 'failed';

function hasAcceptedExt(name: string, exts: readonly string[]): boolean {
  const lower = name.toLowerCase();
  return exts.some((ext) => lower.endsWith(ext));
}

// One domain covered by the workbook — shown as a read-only checklist row
// under the workbook tile, never an independent upload target (see the
// hybrid layout note on IrBriefingSourceTile below).
export const WORKBOOK_DOMAINS = [
  'Market data',
  'Ownership',
  'Analyst coverage',
  'Rating actions',
  'Corporate actions',
  'Dividend & capital returns',
  'IR calendar',
];

// A single upload tile — click/drag to pick a file, which the parent
// immediately uploads and polls (see IrBriefingSetupPage). Unlike earnings'
// DocumentUploader, this never stages a batch: one file, uploaded the moment
// it's picked, with its own idle/uploading/completed/failed status. For the
// workbook tile (filingType='ir_data_workbook'), a static 7-row checklist
// renders beneath the drop zone — every row mirrors the SAME tile status,
// since one workbook upload covers all 7 domains as sheets (not 7 separate
// upload targets, per the backend spec's reconciliation notes).
export function IrBriefingSourceTile({
  label,
  description,
  filingType,
  accept,
  status,
  filename,
  errorMessage,
  disabled,
  disabledReason,
  isComparison,
  onPick,
}: {
  label: string;
  description: string;
  filingType: IrBriefingFilingType;
  accept: readonly string[];
  status: TileStatus;
  filename: string | null;
  errorMessage: string | null;
  disabled?: boolean;
  disabledReason?: string;
  isComparison?: boolean;
  onPick: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const busy = status === 'uploading';
  const isDisabled = Boolean(disabled) || busy;

  const openPicker = () => {
    if (!isDisabled) inputRef.current?.click();
  };

  const handleFile = (file: File) => {
    if (!hasAcceptedExt(file.name, accept)) {
      setLocalError(`Unsupported file type. Allowed: ${accept.join(', ')}.`);
      return;
    }
    setLocalError(null);
    onPick(file);
  };

  const borderColor =
    status === 'completed' ? '#0F9D6B' : status === 'failed' ? DANGER : isDragging ? ACCENT : '#E2E4F0';
  const bg =
    status === 'completed' ? 'rgba(15,157,107,.05)' : isDragging ? 'rgba(64,64,200,.06)' : '#fff';

  return (
    <div style={{ marginBottom: 12 }}>
      <input
        ref={inputRef}
        type="file"
        accept={accept.join(',')}
        disabled={isDisabled}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) handleFile(e.target.files[0]);
          e.target.value = '';
        }}
        style={{ display: 'none' }}
      />
      <div
        role="button"
        tabIndex={0}
        title={disabled ? disabledReason : undefined}
        onClick={openPicker}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !isDisabled) {
            e.preventDefault();
            openPicker();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDisabled && !isDragging) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!isDisabled && e.dataTransfer.files.length > 0) handleFile(e.dataTransfer.files[0]);
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          textAlign: 'left',
          padding: '14px 16px',
          borderRadius: 12,
          border: `1.5px ${status === 'idle' ? 'dashed' : 'solid'} ${borderColor}`,
          background: bg,
          cursor: isDisabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.55 : 1,
          transition: 'border-color .15s, background .15s',
        }}
      >
        <span
          aria-hidden
          style={{
            width: 34,
            height: 34,
            borderRadius: 9,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: status === 'completed' ? '#fff' : '#EEEEFF',
            color: status === 'completed' ? '#0F9D6B' : ACCENT,
          }}
        >
          {busy ? (
            <span className="spinner" style={{ width: 16, height: 16 }} />
          ) : status === 'completed' ? (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M3 8.5l3.2 3.2L13 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M9 3v9M5.5 6.5L9 3l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M3 12.5v1.5A1.5 1.5 0 0 0 4.5 15.5h9a1.5 1.5 0 0 0 1.5-1.5v-1.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          )}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: INK }}>
            {label}
            {isComparison && (
              <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 700, color: '#B4730B', background: 'rgba(245,158,11,.12)', padding: '2px 7px', borderRadius: 999 }}>
                COMPARISON
              </span>
            )}
          </div>
          {status === 'completed' && filename ? (
            <div style={{ fontSize: 11.5, color: '#0F9D6B', fontWeight: 600, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={filename}>
              ✓ {filename}
            </div>
          ) : busy ? (
            <div style={{ fontSize: 11.5, color: MUTED, marginTop: 2 }}>Uploading and reading your document…</div>
          ) : (
            <div style={{ fontSize: 11.5, color: FAINT, marginTop: 2 }}>{description}</div>
          )}
          {(localError || (status === 'failed' && errorMessage)) && (
            <div role="alert" style={{ fontSize: 11, color: DANGER, marginTop: 3 }}>
              {localError || errorMessage}
              {status === 'failed' && <span style={{ fontWeight: 700 }}> — click to retry</span>}
            </div>
          )}
        </div>
        <span style={{ fontFamily: 'monospace', fontSize: 10, fontWeight: 700, color: ACCENT, background: '#EEEEFF', padding: '3px 7px', borderRadius: 5, flexShrink: 0 }}>
          {filingType === 'ir_data_workbook' ? 'XLSX/CSV' : 'PDF'}
        </span>
      </div>

      {filingType === 'ir_data_workbook' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
            gap: 6,
            marginTop: 8,
            marginLeft: 4,
          }}
        >
          {WORKBOOK_DOMAINS.map((d) => (
            <div key={d} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: status === 'completed' ? '#0F9D6B' : FAINT }}>
              <span
                aria-hidden
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  flexShrink: 0,
                  background: status === 'completed' ? '#0F9D6B' : '#D5D8E8',
                }}
              />
              {d}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
