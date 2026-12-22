import { useEffect, useState } from 'react';
import GuidelineTabs from '@/components/brand/GuidelineTabs';
import LogoAndColors from '@/components/brand/LogoAndColors';
import {
  designGuidelineColors,
  summaryOverCap,
  voiceFromTone,
} from '@/lib/guidelines';
import type { BrandColorSource } from '@/lib/guidelines';
import { DesignColorsOffer, useColorConsent } from '@/components/brand/ColorConsent';
import { LogoColorNote, useLogoBrandColors } from '@/components/brand/LogoBrandColors';
import type { LogoColorReason } from '@/components/brand/LogoBrandColors';
import { Spinner } from '@/components/shared/Spinner';
import { useAuth } from '@/context/AuthContext';
import type { GuidelineKind } from '@/constants/guidelineTypes';
import { companies, quarterlyReports } from '@/lib/api';
import type { BrandColors, ColorPalette, ExtractedGuideline, GuidelineDrafts } from '@/types/brand';
import {
  FALLBACK_COLOR_PALETTES,
  dataUriBytes,
  formatBytes,
  readLogoFile,
  validateLogoFile,
} from '@/types/brand';
import type { BrandVoice, Company, CompanyBrandUpdate } from '@/types/company';
import { isAdminLevel } from '@/constants/roles';

// The brand values from onboarding step 3, editable after the fact —
// visible to anyone with profile access (rendered as a section of the Company
// Profile page), editable by admin only, matching PATCH /companies/me.
// Structurally a sibling of components/profile/CompanyDetailsCard.tsx: load
// once, diff against the loaded baseline, PATCH only what changed, report
// inline. Non-admin viewers get every control wrapped in a disabled
// <fieldset> — same read-only pattern CompanyDetailsCard uses.
//
// Backend:
//   GET  /companies/me       → brand colors and the three guidelines (logo stripped)
//   GET  /companies/me/logo  → logo_base64, on its own endpoint (~1.4 MB)
//   PATCH /companies/me      → all of them, validated; null clears a column
//   POST /auth/onboarding/extract-{design,brand}-guideline and
//        /extract-brand-language (tone) → what each file says, stateless
//
// The three guideline cards (design, brand, tone) are the same component the
// onboarding Brand step uses: components/brand/GuidelineCard.tsx.

// What's stored is bytes alone — no filename, no size — so a logo loaded back
// from the server has no name to show. Picking a new one gives us both again.
// colors: read from this logo in this visit, kept so they come back when a
// design guideline that took priority is removed. Never saved.
type LogoState = { dataUri: string; name: string | null; size: number; colors?: BrandColors } | null;

// The saved server state, for the dirty check. brand_colors is compared as the
// whole object because that's how it's stored and how it's written.
//
// No `design` here on purpose: report_design is still a real, live column that
// earnings / board / quarterly read at produce time, but it is no longer edited
// on this page (the report look is now owned by the annual "Create Design"
// flow). This page never reads it and never PATCHes it, so a company's saved
// design is left exactly as it is.
type Baseline = {
  colors: BrandColors;
  logoDataUri: string | null;
  guidelines: SavedGuidelines;
};

// The guideline values that are actually saved, for the dirty check and the
// PATCH diff. Suggested design colours are not here: they are never saved on
// their own, so editing them must not light up the Save button.
type SavedGuidelines = {
  design_guideline: string | null;
  brand_guideline: string | null;
  brand_summary: string | null;
  brand_identity: string | null;
  voice_summary: string | null;
};

// Stands for a file that is already saved. The server no longer sends a saved
// file's text (GET /companies/me gives only its length), so this marker is what
// the dirty check compares. It only ever equals the baseline, so it is never
// sent: a change is always a new file's text, or null to remove the file.
const SAVED_FILE = '<saved file>';

/** A tab's file for the dirty check: its new text, SAVED_FILE, or null when there is none. */
function savedFile(doc: ExtractedGuideline | null): string | null {
  if (!doc) return null;
  if (doc.text) return doc.text;
  return doc.chars > 0 ? SAVED_FILE : null;
}

/** The saved values of the three guideline tabs. */
function savedGuidelines(g: GuidelineDrafts): SavedGuidelines {
  return {
    design_guideline: savedFile(g.design),
    brand_guideline: savedFile(g.brand),
    brand_summary: (g.brand?.summary ?? '').trim() || null,
    brand_identity: savedFile(g.tone),
    voice_summary: (g.tone?.summary ?? '').trim() || null,
  };
}

/**
 * The "How you write" paragraph for a stored voice. A voice saved before
 * 2026-12-22 has separate fields and no paragraph, so those are joined into
 * one, so the user still sees their rules. The word lists are not shown; they
 * stay in the voice for the Annual Report Validator.
 */
function voiceParagraph(voice: BrandVoice | null | undefined): string {
  if (!voice) return '';
  if (voice.summary) return voice.summary;
  const parts: string[] = [];
  if (voice.register) parts.push(`Register: ${voice.register}.`);
  if (voice.person) parts.push(`Write in the ${voice.person}.`);
  if (voice.tone_adjectives?.length) parts.push(`Tone: ${voice.tone_adjectives.join(', ')}.`);
  if (voice.sentence_style) parts.push(`Sentences: ${voice.sentence_style}.`);
  if (voice.do?.length) parts.push(`Do: ${voice.do.join('; ')}.`);
  if (voice.dont?.length) parts.push(`Don’t: ${voice.dont.join('; ')}.`);
  return parts.join(' ');
}

/**
 * A saved document, shown as "Saved document". The server keeps no file name
 * and sends only the text's length, so the text stays empty here.
 */
function storedDoc(chars: number | null | undefined): ExtractedGuideline {
  return { name: '', text: '', chars: chars ?? 0 };
}

/** The three guideline tabs, filled from the company row. */
function guidelinesFromCompany(company: Company): GuidelineDrafts {
  const voice = company.brand_voice ?? null;
  const designChars = company.design_guideline_chars ?? 0;
  const brandChars = company.brand_guideline_chars ?? 0;
  const toneChars = company.brand_identity_chars ?? 0;
  const hasBrand = brandChars > 0 || Boolean(company.brand_summary);
  const hasTone = toneChars > 0 || Boolean(voiceParagraph(voice));
  return {
    design: designChars > 0 ? storedDoc(designChars) : null,
    brand: hasBrand ? { ...storedDoc(brandChars), summary: company.brand_summary ?? '' } : null,
    tone: hasTone ? { ...storedDoc(toneChars), summary: voiceParagraph(voice), voice } : null,
  };
}

const FALLBACK_BRAND: BrandColors = {
  primary: FALLBACK_COLOR_PALETTES[0].primary,
  secondary: FALLBACK_COLOR_PALETTES[0].secondary,
  palette_key: FALLBACK_COLOR_PALETTES[0].key,
};

// hideHeading — when rendered as a tab of Company Profile, that page's own
// header already says "Brand Identity"; repeating it here would be redundant.
export default function BrandIdentityPage({ hideHeading }: { hideHeading?: boolean } = {}) {
  const { user } = useAuth();
  const canEdit = isAdminLevel(user?.role);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  const [colors, setColors] = useState<BrandColors>(FALLBACK_BRAND);
  const [logo, setLogo] = useState<LogoState>(null);
  const [guidelines, setGuidelines] = useState<GuidelineDrafts>({ design: null, brand: null, tone: null });
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  const [palettes, setPalettes] = useState<ColorPalette[]>(FALLBACK_COLOR_PALETTES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [logoError, setLogoError] = useState('');
  // Same rules as the onboarding Brand step: colours from a new design
  // guideline or logo replace the saved ones only after the user agrees. A
  // logo or file loaded back from the server has no colours here, so the full
  // picker shows until a new upload gives some and the user uses them.
  const designColors = designGuidelineColors(guidelines.design);
  const [colorSource, setColorSource] = useState<BrandColorSource>(null);

  const applyColors = (next: BrandColors, source: 'design' | 'logo') => {
    setColors(next);
    setColorSource(source);
  };
  const consent = useColorConsent(colors, applyColors);

  const handleLogoColors = (next: BrandColors, reason: LogoColorReason) => {
    if (reason === 'undo') {
      setColors(next);
      setColorSource(null);
      setLogo((prev) => (prev ? { ...prev, colors: undefined } : prev));
      return;
    }
    setLogo((prev) => (prev ? { ...prev, colors: next } : prev));
    consent.ask(next, 'logo');
  };
  const logoColors = useLogoBrandColors(handleLogoColors);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([companies.getMyCompany(), companies.getMyCompanyLogo()])
      .then(([company, logoRes]) => {
        if (cancelled) return;
        // Hydrated the same way onboarding does, so a company that picked a
        // custom hex sees "Custom" selected rather than a stray preset.
        // Spread the stored object so accent/text/light survive the round trip.
        // They are optional: a company saved before the palette widened has
        // primary/secondary alone and must hydrate exactly as it always did.
        const savedColors: BrandColors =
          company.brand_colors?.primary && company.brand_colors?.secondary
            ? {
                ...company.brand_colors,
                primary: company.brand_colors.primary,
                secondary: company.brand_colors.secondary,
                palette_key: company.brand_colors.palette_key || 'custom',
              }
            : FALLBACK_BRAND;
        const savedLogo = logoRes.logo_base64 ?? null;
        const savedDrafts = guidelinesFromCompany(company);

        setColors(savedColors);
        setGuidelines(savedDrafts);
        setVoiceStatus(company.brand_voice_status ?? null);
        setLogo(savedLogo ? { dataUri: savedLogo, name: null, size: dataUriBytes(savedLogo) } : null);
        setBaseline({ colors: savedColors, logoDataUri: savedLogo, guidelines: savedGuidelines(savedDrafts) });
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load brand identity');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  // Same presets the onboarding step and the report cover picker offer. Never
  // block the page on this call — FALLBACK_COLOR_PALETTES is already seeded.
  useEffect(() => {
    let cancelled = false;
    quarterlyReports
      .getColorPalettesGlobal()
      .then((res) => {
        if (!cancelled && res.color_palettes?.length) setPalettes(res.color_palettes);
      })
      .catch(() => { /* keep FALLBACK_COLOR_PALETTES */ });
    return () => { cancelled = true; };
  }, []);

  // A voice can still be read in the background (a company saved by the older
  // flow, or the backend's lazy backfill). Poll only while that is running, and
  // stop on the first non-processing answer. New uploads on this page never
  // start it: they send the checked voice with the file.
  useEffect(() => {
    if (voiceStatus !== 'processing') return;
    let cancelled = false;
    const id = setInterval(() => {
      companies
        .getMyCompany()
        .then((company) => {
          if (cancelled) return;
          const status = company.brand_voice_status ?? null;
          if (status === 'processing') return;
          const next = company.brand_voice ?? null;
          const paragraph = voiceParagraph(next);
          setVoiceStatus(status);
          setGuidelines((g) => (g.tone ? { ...g, tone: { ...g.tone, summary: paragraph, voice: next } } : g));
          // Re-baseline too: this value came FROM the server, so it must not
          // count as an unsaved local edit and light up the Save bar.
          setBaseline((b) =>
            b ? { ...b, guidelines: { ...b.guidelines, voice_summary: paragraph.trim() || null } } : b,
          );
        })
        .catch(() => { /* keep polling; a blip shouldn't strand the card */ });
    }, 2500);
    return () => { cancelled = true; clearInterval(id); };
  }, [voiceStatus]);

  const acceptLogo = (f: File | null) => {
    setLogoError('');
    if (!f) {
      setLogo(null);
      logoColors.forget();   // the note would be stale, and any detection moot
      if (colorSource === 'logo') setColorSource(null);
      return;
    }
    const invalid = validateLogoFile(f);
    if (invalid) { setLogoError(invalid); return; }
    readLogoFile(f)
      .then((picked) => {
        setLogo({ dataUri: picked.dataUri, name: picked.name, size: picked.size });
        // The colours in use came from the old logo, not this one.
        if (colorSource === 'logo') setColorSource(null);
        // Read the new logo's colours; the user is asked before they are used.
        logoColors.detectFrom(picked.dataUri, colors);
      })
      .catch((err: Error) => setLogoError(err.message));
  };

  // One card at a time, with a functional update: two uploads can finish in
  // the same tick. An upload lands UNSAVED, so it can be reviewed and edited.
  // A new design guideline with colours asks to use them. Removing or
  // replacing it leaves the colours as they are.
  const setGuideline = (kind: GuidelineKind, value: ExtractedGuideline | null) => {
    setGuidelines((prev) => ({ ...prev, [kind]: value }));
    if (kind !== 'design') return;
    if (colorSource === 'design') setColorSource(null);
    const fromFile = designGuidelineColors(value);
    if (fromFile) consent.ask(fromFile, 'design');
  };

  const current = savedGuidelines(guidelines);
  const overCap = summaryOverCap(guidelines.brand) || summaryOverCap(guidelines.tone);
  const isDirty =
    baseline !== null &&
    (JSON.stringify(current) !== JSON.stringify(baseline.guidelines) ||
      JSON.stringify(colors) !== JSON.stringify(baseline.colors) ||
      (logo?.dataUri ?? null) !== baseline.logoDataUri);

  const handleSave = async () => {
    if (!baseline) return;
    const payload: CompanyBrandUpdate = {};
    // null clears a column; '' would store an empty string that reads as set.
    const before = baseline.guidelines;
    if (current.design_guideline !== before.design_guideline) {
      payload.design_guideline = current.design_guideline;
    }
    if (current.brand_guideline !== before.brand_guideline) {
      payload.brand_guideline = current.brand_guideline;
    }
    if (current.brand_summary !== before.brand_summary) {
      payload.brand_summary = current.brand_summary;
    }
    // A new tone file is always sent with its voice. Sending brand_voice tells
    // the server the user checked it, so it does not read the file again in the
    // background and overwrite what the user sees here.
    const toneFileChanged = current.brand_identity !== before.brand_identity;
    const toneChanged = toneFileChanged || current.voice_summary !== before.voice_summary;
    if (toneFileChanged) payload.brand_identity = current.brand_identity;
    if (toneChanged) payload.brand_voice = guidelines.tone ? voiceFromTone(guidelines.tone) : null;
    if (JSON.stringify(colors) !== JSON.stringify(baseline.colors)) {
      // Always the COMPLETE object: PATCH overwrites the whole brand_colors
      // jsonb with no server-side merge, and the backend discards the entire
      // company value if primary is missing.
      payload.brand_colors = { ...colors };
    }
    // report_design is deliberately NEVER in this payload. The PATCH overwrites
    // that jsonb without merging, so sending an emptied object here would wipe a
    // company's saved report design; omitting the key leaves it untouched.
    const nextLogo = logo?.dataUri ?? null;
    if (nextLogo !== baseline.logoDataUri) payload.logo_base64 = nextLogo;

    if (Object.keys(payload).length === 0) {
      setSuccess('No changes to save');
      setTimeout(() => setSuccess(null), 2000);
      return;
    }

    try {
      setSaving(true);
      setError(null);
      await companies.updateMyCompany(payload);
      // Re-baseline from the local values, not the response: PATCH returns the
      // full row including logo_base64, which GET deliberately strips.
      setBaseline({ colors: { ...colors }, logoDataUri: nextLogo, guidelines: current });
      // The saved voice is final: stop showing any older background read.
      if (toneChanged) setVoiceStatus('done');
      setSuccess('Brand identity updated successfully');
      setTimeout(() => setSuccess(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update brand identity');
    } finally {
      setSaving(false);
    }
  };

  return (
    // Bottom padding clears the fixed "Ask Centriyon" chatbot button so the
    // Save bar doesn't sit under it — same as ProfilePage. Skipped when
    // embedded as a Company Profile tab, which already provides it.
    <div style={hideHeading ? undefined : { paddingBottom: 96 }}>
      {!hideHeading && (
      <div style={{ marginBottom: 14 }}>
        <h2 style={{ fontSize: 15, fontWeight: 800, color: '#1A1D2E' }}>Brand Identity</h2>
        <p style={{ fontSize: 11, color: '#5A6080', marginTop: 2 }}>
          Your logo, guidelines and colors — used across the reports you generate
        </p>
      </div>
      )}

      {loading ? (
        <div className="card"><div className="cb"><Spinner pad={32} /></div></div>
      ) : error && !baseline ? (
        <Banner tone="error">{error}</Banner>
      ) : (
        <>
          <div className="card" style={{ marginTop: 10 }}>
            <div className="cb">
              <fieldset disabled={!canEdit} style={{ border: 0, margin: 0, padding: 0 }}>
              {voiceStatus === 'processing' && (
                <div className="gl-read-hint" role="status" style={{ marginBottom: 8 }}>
                  Reading your glossary & tone guidelines…
                </div>
              )}
              <div className="gl-group" style={{ marginTop: 0 }}>
                Guidelines{' '}
                <span className="gl-group-note">· optional · one brand book can go in all three</span>
              </div>
              <GuidelineTabs
                guidelines={guidelines}
                onGuidelineChange={setGuideline}
                designExtra={
                  <>
                  <DesignColorsOffer
                    hasColors={designColors !== null}
                    source={colorSource}
                    onUse={() => { if (designColors) consent.ask(designColors, 'design'); }}
                  />
                  <LogoAndColors
                    logoPreview={
                      logo && (
                        <>
                          <div className="ob-logo-thumb">
                            <img src={logo.dataUri} alt={logo.name ? `${logo.name} preview` : 'Company logo'} />
                          </div>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="ob-logo-name">{logo.name ?? 'Current logo'}</div>
                            <div className="ob-logo-meta">{formatBytes(logo.size)}</div>
                          </div>
                        </>
                      )
                    }
                    logoError={logoError}
                    onPickLogo={acceptLogo}
                    logoNote={
                      <LogoColorNote
                        detecting={logoColors.detecting}
                        applied={logoColors.applied && colorSource === 'logo'}
                        onUndo={logoColors.undo}
                        onUse={logo?.colors && colorSource !== 'logo'
                          ? () => { if (logo.colors) consent.ask(logo.colors, 'logo'); }
                          : undefined}
                      />
                    }
                    palettes={palettes}
                    colors={colors}
                    companyName={user?.company_name ?? undefined}
                    // forget() first: a colour picked by hand must not be
                    // relabelled as "set from your logo", nor overwritten by a
                    // detection still in flight.
                    onColorsChange={(next) => { logoColors.forget(); setColors(next); }}
                    source={colorSource}
                  />
                  </>
                }
              />
              {consent.dialog}
              </fieldset>
            </div>
          </div>

          {error && <Banner tone="error" spaced>{error}</Banner>}
          {success && <Banner tone="success" spaced>{success}</Banner>}

          {canEdit && (
          <div style={{ marginTop: 22, display: 'flex', justifyContent: 'flex-end' }}>
            <button
              className="btn bp"
              type="button"
              onClick={handleSave}
              disabled={saving || !isDirty || overCap}
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
          )}
        </>
      )}
    </div>
  );
}

/** One guideline card inside the page's .card frame, read-only for non-admins. */
function Banner({
  tone, children, spaced,
}: { tone: 'error' | 'success'; children: React.ReactNode; spaced?: boolean }) {
  const isError = tone === 'error';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      style={{
        marginTop: spaced ? 16 : 0,
        background: isError ? 'rgba(239,68,68,.04)' : 'rgba(34,197,94,.08)',
        border: `1px solid ${isError ? 'rgba(239,68,68,.25)' : 'rgba(34,197,94,.25)'}`,
        borderRadius: 10,
        padding: '10px 14px',
        color: isError ? '#DC2626' : '#16A34A',
        fontSize: 12,
        fontWeight: 600,
      }}
    >
      {children}
    </div>
  );
}
