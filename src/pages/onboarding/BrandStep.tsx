import { useEffect, useState } from 'react';
import GuidelineTabs from '@/components/brand/GuidelineTabs';
import LogoAndColors from '@/components/brand/LogoAndColors';
import { designGuidelineColors, sameColors, summaryOverCap } from '@/lib/guidelines';
import type { BrandColorSource } from '@/lib/guidelines';
import { DesignColorsOffer, useColorConsent } from '@/components/brand/ColorConsent';
import type { GuidelineKind } from '@/constants/guidelineTypes';
import RerunCostDialog from '@/pages/onboarding/RerunCostDialog';
import { LogoColorNote, useLogoBrandColors } from '@/components/brand/LogoBrandColors';
import type { LogoColorReason } from '@/components/brand/LogoBrandColors';
import { quarterlyReports } from '@/lib/api';
import type {
  BrandColors,
  ColorPalette,
  ExtractedGuideline,
  GuidelineDrafts,
  PickedLogo,
} from '@/types/brand';
import {
  DEFAULT_BRAND_COLORS,
  FALLBACK_COLOR_PALETTES,
  formatBytes,
  readLogoFile,
  validateLogoFile,
} from '@/types/brand';

// Step 3 — the company's branding, all in one Guidelines box with a tab each
// (components/brand/GuidelineTabs.tsx):
//   Design: the design guideline upload first, then the logo, then the brand
//     colors that become the default for every report (see _resolve_brand in
//     Centriton/routes/report_routes.py).
//   Brand, Glossary & tone: their upload and the paragraph read from it.
//
// Colours found in the design guideline or the logo replace the brand colors
// straight away on a first upload (the starting colours, untouched, have
// nothing to lose); after that only once the user agrees in a popup, and
// whichever they agree to last wins (user, 2026-12-22). While the colours come from a file or the logo, the
// preset palettes are hidden and only those colours show, editable, with the
// report preview. Removing that file leaves the colours as they are and brings
// the presets back.
//
// Nothing is required. The logo is read to a base64 data URI in the browser and
// stored inline on the companies row. Each guideline file is sent to the
// backend, which returns its text and what it read from it; the user can edit
// that result. Nothing is persisted until onboarding is submitted.
//
// The same three fields are editable after onboarding on the Brand Identity page
// (pages/BrandIdentityPage.tsx), which is why the limits, the file readers and
// the upload control itself live in types/brand.ts and components/brand/ rather
// than here.

export default function BrandStep({
  logo,
  onLogoChange,
  guidelines,
  onGuidelineChange,
  brandColors,
  onBrandColorsChange,
  colorSource,
  onColorSourceChange,
  onBack,
  onContinue,
  askBeforeReplacingLogo = false,
}: {
  logo: PickedLogo | null;
  onLogoChange: (logo: PickedLogo | null) => void;
  guidelines: GuidelineDrafts;
  // One slot at a time, so two uploads finishing together never overwrite each other.
  onGuidelineChange: (kind: GuidelineKind, value: ExtractedGuideline | null) => void;
  brandColors: BrandColors;
  onBrandColorsChange: (v: BrandColors) => void;
  // Held by the page with the colours, so it survives moving between steps.
  colorSource: BrandColorSource;
  onColorSourceChange: (v: BrandColorSource) => void;
  onBack: () => void;
  onContinue: () => void;
  // Spark staff only: a replacement logo is read by AI for its colours, which
  // is charged each time, so they are asked before it runs again.
  askBeforeReplacingLogo?: boolean;
}) {
  const [palettes, setPalettes] = useState<ColorPalette[]>(FALLBACK_COLOR_PALETTES);
  const [logoError, setLogoError] = useState('');
  const designColors = designGuidelineColors(guidelines.design);

  // Used once the user agrees (or when nothing would change).
  const applyColors = (next: BrandColors, source: 'design' | 'logo') => {
    onBrandColorsChange(next);
    onColorSourceChange(source);
  };
  // A first upload replaces the untouched starting colours without asking;
  // after that (colours from a file, the logo or the user's own pick) it asks.
  const nothingToLose = colorSource === null && sameColors(brandColors, DEFAULT_BRAND_COLORS);
  const consent = useColorConsent(brandColors, applyColors, nothingToLose);

  // Colours read from the logo are kept WITH the logo, so they can still be
  // used after "Keep my colours". Undo puts the earlier colours back and
  // drops the logo's.
  const handleLogoColors = (next: BrandColors, reason: LogoColorReason) => {
    if (reason === 'undo') {
      onBrandColorsChange(next);
      onColorSourceChange(null);
      if (logo) onLogoChange({ ...logo, colors: undefined });
      return;
    }
    if (logo) onLogoChange({ ...logo, colors: next });
    consent.ask(next, 'logo');
  };
  const logoColors = useLogoBrandColors(handleLogoColors);
  // Spark only: a valid replacement logo waiting on the "this costs again" answer.
  const [pendingLogo, setPendingLogo] = useState<File | null>(null);

  // Same presets the report builder's cover picker offers, so a company that
  // picks "Navy & Gold" here sees the identical pill there.
  useEffect(() => {
    let cancelled = false;
    quarterlyReports
      .getColorPalettesGlobal()
      .then((res) => {
        if (!cancelled && res.color_palettes?.length) setPalettes(res.color_palettes);
      })
      .catch(() => {
        /* keep FALLBACK_COLOR_PALETTES — never block onboarding on this call */
      });
    return () => { cancelled = true; };
  }, []);

  // Validate, then read to a base64 data URI — the exact shape stored in
  // companies.logo_base64 and rendered straight into the report cover.
  const acceptLogo = (f: File | null) => {
    setLogoError('');
    if (!f) {
      onLogoChange(null);
      logoColors.forget();   // the note would be stale, and any detection moot
      if (colorSource === 'logo') onColorSourceChange(null);
      return;
    }
    const invalid = validateLogoFile(f);
    if (invalid) { setLogoError(invalid); return; }
    // Asked only after the file passed its checks: a file that would be
    // refused anyway costs nothing, and a popup before its error is noise.
    if (askBeforeReplacingLogo && logo) {
      setPendingLogo(f);
      return;
    }
    takeLogo(f);
  };

  // Read the logo, show it, and fill the colours from it (the AI step).
  const takeLogo = (f: File) => {
    readLogoFile(f)
      .then((picked) => {
        onLogoChange(picked);
        // The colours in use came from the old logo, not this one.
        if (colorSource === 'logo') onColorSourceChange(null);
        // Fill the colors from the logo. Fire-and-forget — the step is usable
        // the instant the preview appears, whatever this does.
        logoColors.detectFrom(picked.dataUri, brandColors);
      })
      .catch((err: Error) => setLogoError(err.message));
  };

  // A new design guideline with colours asks to use them. Removing or
  // replacing the file leaves the colours as they are; they are just no
  // longer "from your design guidelines".
  const changeGuideline = (kind: GuidelineKind, value: ExtractedGuideline | null) => {
    onGuidelineChange(kind, value);
    if (kind !== 'design') return;
    if (colorSource === 'design') onColorSourceChange(null);
    const fromFile = designGuidelineColors(value);
    if (fromFile) consent.ask(fromFile, 'design');
  };

  const logoPreview = logo && (
    <>
      <div className="ob-logo-thumb">
        <img src={logo.dataUri} alt={`${logo.name} preview`} />
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="ob-logo-name">{logo.name}</div>
        <div className="ob-logo-meta">{formatBytes(logo.size)}</div>
      </div>
    </>
  );

  return (
    <>
      <h2>Your Brand</h2>
      <p>This is how your reports will look and sound. You can change any of it later.</p>

      <div className="gl-group">
        Guidelines{' '}
        <span className="gl-group-note">· optional · one brand book can go in all three</span>
      </div>
      <GuidelineTabs
        guidelines={guidelines}
        onGuidelineChange={changeGuideline}
        designExtra={
          <>
          <DesignColorsOffer
            hasColors={designColors !== null}
            source={colorSource}
            onUse={() => { if (designColors) consent.ask(designColors, 'design'); }}
          />
          <LogoAndColors
            logoPreview={logoPreview}
            logoError={logoError}
            onPickLogo={acceptLogo}
            logoNote={
              <LogoColorNote
                detecting={logoColors.detecting}
                // "Set from your logo" is only true while the logo's colours are the ones in use.
                applied={logoColors.applied && colorSource === 'logo'}
                onUndo={logoColors.undo}
                onUse={logo?.colors && colorSource !== 'logo'
                  ? () => { if (logo.colors) consent.ask(logo.colors, 'logo'); }
                  : undefined}
              />
            }
            palettes={palettes}
            colors={brandColors}
            // forget() first: a colour the user picked by hand must not be
            // relabelled as "set from your logo", nor overwritten by a
            // detection that is still in flight.
            onColorsChange={(next) => { logoColors.forget(); onBrandColorsChange(next); }}
            source={colorSource}
          />
          </>
        }
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 18 }}>
        <button type="button" className="btn bs" onClick={onBack}>← Back</button>
        {/* The backend rejects a paragraph over the cap, so stop here, where
            the red count is visible, not at the final submit. */}
        <button
          type="button"
          className="btn bp"
          onClick={onContinue}
          disabled={summaryOverCap(guidelines.brand) || summaryOverCap(guidelines.tone)}
        >
          Continue →
        </button>
      </div>

      {consent.dialog}

      <RerunCostDialog
        open={pendingLogo !== null}
        title="Replace the logo?"
        description="A logo is already set. Each new logo is read by AI to pick your brand colours, and that is charged every time."
        confirmLabel="Replace logo"
        onCancel={() => setPendingLogo(null)}
        onConfirm={() => {
          const f = pendingLogo;
          setPendingLogo(null);
          if (f) takeLogo(f);
        }}
      />
    </>
  );
}
