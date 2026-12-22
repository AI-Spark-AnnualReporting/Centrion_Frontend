import type { ReactNode } from 'react';
import BrandColorsRow from '@/components/brand/BrandColorsRow';
import BrandUploadBox from '@/components/brand/BrandUploadBox';
import type { BrandColorSource } from '@/lib/guidelines';
import type { BrandColors, ColorPalette } from '@/types/brand';
import { LOGO_ACCEPT } from '@/types/brand';

// The second half of the Design tab, under the design guideline upload: the
// logo, then the brand colours. Shared by the onboarding Brand step and the
// Brand Identity page; each page keeps its own logo and colour logic and only
// hands the pieces in.

export default function LogoAndColors({
  logoPreview,
  logoError,
  onPickLogo,
  logoNote,
  palettes,
  colors,
  onColorsChange,
  source,
  companyName,
}: {
  // The filled row's content when a logo is set, else null.
  logoPreview: ReactNode;
  logoError: string;
  onPickLogo: (f: File | null) => void;
  // The one-line "colours set from your logo" status.
  logoNote: ReactNode;
  palettes: ColorPalette[];
  colors: BrandColors;
  onColorsChange: (next: BrandColors) => void;
  source: BrandColorSource;
  companyName?: string;
}) {
  return (
    <div style={{ marginTop: 14 }}>
      <BrandUploadBox
        icon="🖼️"
        prompt="Drag your logo here"
        hint="PNG or JPG · up to 1 MB · we pick your colours from it"
        accept={LOGO_ACCEPT}
        error={logoError}
        onPick={onPickLogo}
        filled={logoPreview}
        removeLabel="Remove logo"
      />
      {logoNote}

      <div style={{ marginTop: 10 }}>
        <BrandColorsRow
          palettes={palettes}
          value={colors}
          onChange={onColorsChange}
          source={source}
          companyName={companyName}
        />
      </div>
    </div>
  );
}
