import { useState } from 'react';
import type { EarningsExportFormat } from '@/types/earnings';
import { ReportStatusCard } from '@/components/shared/ReportStatusCard';
import { INK, MUTED, FAINT, DANGER } from './tokens';

function SectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 10.5,
        fontWeight: 800,
        letterSpacing: '.6px',
        textTransform: 'uppercase',
        color: FAINT,
        marginBottom: 10,
      }}
    >
      {children}
    </div>
  );
}

// Right-hand publish panel: status, optional report details, cover picker and
// export (PDF/Word, once approved). Approve & lock was removed (2026-12-08): the
// client approves through the Client review card, or a Hub reviewer does.
export function PublishBar({
  details,
  locked,
  approvedAt,
  onExport,
  onOpenCoverPicker,
}: {
  details?: { label: string; value: string }[];
  locked: boolean;
  // When present, the status line reads "Approved <date>" instead of the
  // generic "final & locked" — omit (or pass null) when the backend hasn't
  // supplied a real approval timestamp, never fabricate one.
  approvedAt?: string | null;
  onExport: (format: EarningsExportFormat) => Promise<void>;
  // Opens the cover-design + brand-color picker. Omitted → the card is hidden.
  onOpenCoverPicker?: () => void;
}) {
  const [exporting, setExporting] = useState<EarningsExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const runExport = async (format: EarningsExportFormat) => {
    setExporting(format);
    setExportError(null);
    try {
      await onExport(format);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Status */}
      <ReportStatusCard approved={locked} approvedAt={approvedAt} />

      {/* Optional report details (rendered only when the page supplies them) */}
      {details && details.length > 0 && (
        <div className="card" style={{ padding: '14px 16px' }}>
          <SectionHeader>Report details</SectionHeader>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {details.map((d) => (
              <div key={d.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ fontSize: 12, color: MUTED }}>{d.label}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: INK, textAlign: 'right' }}>{d.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cover design & brand colors — editable until the report is locked. */}
      {onOpenCoverPicker && !locked && (
        <div className="card" style={{ padding: '14px 16px' }}>
          <SectionHeader>Cover &amp; colors</SectionHeader>
          <p style={{ margin: '0 0 10px', fontSize: 11.5, color: MUTED, lineHeight: 1.5 }}>
            Choose a cover design and brand colors for the exported report.
          </p>
          <button className="btn bs" style={{ width: '100%' }} onClick={onOpenCoverPicker}>
            Choose cover &amp; colors
          </button>
        </div>
      )}

      {/* Export — only once the report is approved & locked; exporting a draft
          would hand out a document that can still change under it. */}
      {locked && (
        <div className="card" style={{ padding: '14px 16px' }}>
          <SectionHeader>Export</SectionHeader>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn bp" style={{ flex: 1 }} onClick={() => void runExport('pdf')} disabled={exporting !== null}>
              {exporting === 'pdf' ? 'Preparing…' : '⬇ PDF'}
            </button>
            <button className="btn bp" style={{ flex: 1 }} onClick={() => void runExport('docx')} disabled={exporting !== null}>
              {exporting === 'docx' ? 'Preparing…' : '⬇ Word'}
            </button>
          </div>
          {exportError && <div style={{ fontSize: 11.5, color: DANGER, marginTop: 8 }}>{exportError}</div>}
        </div>
      )}

    </div>
  );
}
