import { useEffect, useState } from 'react';
import BrandColorPicker from '@/components/brand/BrandColorPicker';
import type { BrandColorSource } from '@/lib/guidelines';
import type { BrandColors, ColorPalette } from '@/types/brand';

// What the row says under "Brand colors", by where the colours came from.
const SOURCE_NOTE: Record<'design' | 'logo', string> = {
  design: 'From your design guidelines · headings, tables and cover pages of every report',
  logo: 'From your logo · headings, tables and cover pages of every report',
};

// Brand colors as one compact row: the chosen colours and a Change button.
// The full picker opens below only when the user wants to change them, so the
// Brand step and the Brand Identity page stay short. The colours still update
// here live when they come from the logo or the design guidelines.
//
// When the colours came from the design guidelines or the logo (`source`), the
// row says so and the picker hides its preset palettes: only those colours
// show, still editable, with the preview (user, 2026-12-22).

export default function BrandColorsRow({
  palettes,
  value,
  onChange,
  companyName,
  source = null,
}: {
  palettes: ColorPalette[];
  value: BrandColors;
  onChange: (next: BrandColors) => void;
  // Named on the picker's sample cover (Brand Identity page only).
  companyName?: string;
  source?: BrandColorSource;
}) {
  const [open, setOpen] = useState(source !== null);
  // Colours that just arrived from a file or the logo open the row, so the
  // user sees them in the report preview straight away.
  useEffect(() => {
    if (source) setOpen(true);
  }, [source]);
  // Only the roles actually set: accent/text/light are optional.
  const chips = [value.primary, value.secondary, value.accent, value.text, value.light].filter(Boolean);

  return (
    <>
      <div className="gl-row">
        <div className="ob-logo-thumb" aria-hidden style={{ fontSize: 20 }}>🎨</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="gl-row-title">Brand colors</div>
          <div className="gl-row-sub">
            {source ? SOURCE_NOTE[source] : 'Headings, tables and cover pages of every report'}
          </div>
        </div>
        <span className="gl-chips" aria-hidden>
          {chips.map((c, i) => (
            <span key={i} className="gl-chip" style={{ background: c }} />
          ))}
        </span>
        <button
          type="button"
          className="ob-upload-btn"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Done' : 'Change'}
        </button>
      </div>
      {open && (
        <div style={{ marginTop: 12 }}>
          <BrandColorPicker
            palettes={palettes}
            value={value}
            onChange={onChange}
            companyName={companyName}
            presets={!source}
          />
        </div>
      )}
    </>
  );
}
