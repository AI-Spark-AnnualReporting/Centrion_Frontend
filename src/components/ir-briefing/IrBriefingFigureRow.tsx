import { useEffect, useRef, useState } from 'react';
import { formatFigureValue } from '@/pages/earnings/helpers';
import { INK, MUTED, FAINT, ACCENT, DANGER } from '@/components/earnings/tokens';
import { IrBriefingSourceTypeBadge } from './IrBriefingSourceTypeBadge';
import type { IrBriefingFigure } from '@/types/ir-briefing';

const MONO = "'DM Mono', 'Courier New', monospace";

// A lean fork of earnings' EditableValueCell — same click-to-edit interaction
// (click → input, Enter/Esc, save-on-blur, spinner while saving, inline
// error), but typed to just the value/unit it actually needs rather than a
// whole EarningsFigure, since IR figures carry a different shape (no
// confidence/prior/derivation).
function EditableValue({
  value,
  unit,
  onSave,
}: {
  value: number | null;
  unit: string | null;
  onSave: (value: number) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelledRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const open = () => {
    cancelledRef.current = false;
    setError(null);
    setDraft(value == null ? '' : String(value));
    setEditing(true);
  };

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commit = async () => {
    if (cancelledRef.current || saving) return;
    const parsed = Number(draft.replace(/,/g, '').trim());
    if (draft.trim() === '' || Number.isNaN(parsed)) {
      setError('Enter a number');
      return;
    }
    if (parsed === value) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(parsed);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    cancelledRef.current = true;
    setError(null);
    setEditing(false);
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={open}
        title="Click to edit"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          background: 'transparent',
          border: 0,
          padding: 0,
          cursor: 'pointer',
          fontFamily: MONO,
          fontWeight: 700,
          fontSize: 13,
          color: INK,
        }}
      >
        {formatFigureValue(value, unit)}
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden style={{ color: FAINT }}>
          <path d="M11 2.5l2.5 2.5L6 12.5 3 13l.5-3L11 2.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      </button>
    );
  }

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 3 }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <input
          ref={inputRef}
          value={draft}
          disabled={saving}
          inputMode="decimal"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void commit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancel();
            }
          }}
          style={{
            width: 110,
            padding: '6px 8px',
            borderRadius: 6,
            border: `1px solid ${error ? '#FECACA' : ACCENT}`,
            fontSize: 12.5,
            fontFamily: MONO,
            color: INK,
            outline: 'none',
          }}
        />
        {unit && <span style={{ fontSize: 11, color: FAINT }}>{unit}</span>}
        {saving && <span className="spinner" style={{ width: 13, height: 13 }} />}
      </span>
      {error && <span style={{ fontSize: 10.5, color: DANGER }}>{error}</span>}
    </span>
  );
}

// One figure row inside a section card: label + metric_key, editable value,
// source-type provenance badge.
export function IrBriefingFigureRow({
  figure,
  onSaveValue,
}: {
  figure: IrBriefingFigure;
  onSaveValue: (figureId: string, value: number) => Promise<void>;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '10px 0',
        borderBottom: '1px solid #F1F2F6',
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: INK }}>{figure.label}</div>
        <div style={{ fontSize: 10.5, color: FAINT, marginTop: 1 }}>{figure.metric_key}</div>
      </div>
      <div style={{ flexShrink: 0 }}>
        <EditableValue
          value={figure.value}
          unit={figure.unit}
          onSave={(v) => onSaveValue(figure.id, v)}
        />
      </div>
      <div style={{ flexShrink: 0, minWidth: 12, fontSize: 11, color: MUTED }}>{figure.period ?? ''}</div>
      <div style={{ flexShrink: 0 }}>
        <IrBriefingSourceTypeBadge sourceType={figure.source_type} edited={figure.edited} />
      </div>
    </div>
  );
}
