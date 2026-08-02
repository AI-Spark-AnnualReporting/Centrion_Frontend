import { ACCENT, ACCENT_TINT, MUTED } from '@/components/earnings/tokens';
import type { IrBriefingFigureSourceType } from '@/types/ir-briefing';

const TONES: Record<string, { color: string; bg: string; label: string }> = {
  uploaded: { color: '#2563EB', bg: 'rgba(59,130,246,.12)', label: 'Uploaded' },
  system: { color: '#16A34A', bg: 'rgba(34,197,94,.12)', label: 'System' },
  computed: { color: ACCENT, bg: ACCENT_TINT, label: 'Computed' },
  edited: { color: MUTED, bg: '#E8EAF5', label: 'Edited' },
};

// A figure's provenance — the real taxonomy replacing the mockup's `Live`
// chip for this data (Part 2 spec). `edited` (a client-side concept, not a
// `source_type` value) takes priority when true: once a user corrects a
// figure it's their value now, regardless of where it originally came from.
export function IrBriefingSourceTypeBadge({
  sourceType,
  edited,
}: {
  sourceType: IrBriefingFigureSourceType;
  edited?: boolean;
}) {
  const tone = edited ? TONES.edited : TONES[sourceType] ?? TONES.uploaded;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 9px',
        borderRadius: 20,
        fontSize: 10,
        fontWeight: 700,
        color: tone.color,
        background: tone.bg,
        whiteSpace: 'nowrap',
      }}
    >
      {edited ? 'Edited' : tone.label}
    </span>
  );
}
