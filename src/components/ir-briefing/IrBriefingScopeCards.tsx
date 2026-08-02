import { INK, MUTED, ACCENT, ACCENT_TINT, BORDER, FAINT } from '@/components/earnings/tokens';

// Single-select card grid — same visual as earnings' ReportTypeToggle, made
// generic so IR Briefing's Cadence and Audience groups don't each hand-roll
// a near-identical ~50-line renderer inside the same new family.
export function IrBriefingScopeCards<T extends string>({
  value,
  onChange,
  options,
  columns,
}: {
  value: T | null;
  onChange: (v: T) => void;
  options: { value: T; title: string; sub?: string; disabled?: boolean; disabledReason?: string }[];
  columns?: number;
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns ?? options.length}, 1fr)`, gap: 12 }}>
      {options.map((o) => {
        const selected = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected}
            disabled={o.disabled}
            title={o.disabled ? o.disabledReason : undefined}
            onClick={() => !o.disabled && onChange(o.value)}
            style={{
              textAlign: 'left',
              padding: '14px 16px',
              borderRadius: 14,
              cursor: o.disabled ? 'not-allowed' : 'pointer',
              opacity: o.disabled ? 0.55 : 1,
              background: selected ? ACCENT_TINT : '#fff',
              border: `1.5px solid ${selected ? ACCENT : BORDER}`,
              transition: 'border-color .15s, background .15s',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: o.sub ? 4 : 0 }}>
              <span
                aria-hidden
                style={{
                  width: 15,
                  height: 15,
                  borderRadius: '50%',
                  flexShrink: 0,
                  border: `2px solid ${selected ? ACCENT : '#C9CDE4'}`,
                  background: selected ? ACCENT : '#fff',
                  boxShadow: selected ? `inset 0 0 0 3px #fff` : 'none',
                }}
              />
              <span style={{ fontSize: 13.5, fontWeight: 800, color: selected ? '#2B2B8F' : INK }}>
                {o.title}
              </span>
            </div>
            {o.sub && (
              <div style={{ fontSize: 11.5, color: o.disabled ? FAINT : MUTED, lineHeight: 1.4, marginLeft: 23 }}>
                {o.sub}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
