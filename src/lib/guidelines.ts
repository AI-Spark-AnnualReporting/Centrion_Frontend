// Plain helpers for the design, brand and tone guideline cards
// (components/brand/GuidelineCard.tsx): reading a file through the right
// endpoint, and turning what the user confirmed into the values we save.
// Shared by the onboarding Brand step and the Brand Identity page.

import type { GuidelineKind } from '@/constants/guidelineTypes';
import { MAX_GUIDELINE_SUMMARY } from '@/constants/guidelineTypes';
import { auth, lookups } from '@/lib/api';
import type { OnboardingPayload } from '@/types/auth';
import type { BrandColors, BrandRoleKey, ExtractedGuideline, GuidelineDrafts } from '@/types/brand';
import { formatBytes, normalizeHex } from '@/types/brand';
import type { BrandVoice } from '@/types/company';

// The guideline upload size limit, asked from the backend once per page load
// and shared by all three cards. A failed call is not kept, so it is tried
// again next time.
let guidelineMaxMb: Promise<number | null> | null = null;

/**
 * The guideline upload size limit in MB (GUIDELINE_UPLOAD_MAX_FILE_SIZE_MB on
 * the backend), or null when it could not be read. With null the cards simply
 * skip the browser check: the backend still refuses an oversized file.
 */
export function getGuidelineMaxMb(): Promise<number | null> {
  if (!guidelineMaxMb) guidelineMaxMb = loadGuidelineMaxMb();
  return guidelineMaxMb;
}

/** One call to GET /lookups/upload-limits. */
async function loadGuidelineMaxMb(): Promise<number | null> {
  try {
    const res = await lookups.uploadLimits();
    const mb = res?.guideline_max_mb;
    return typeof mb === 'number' && mb > 0 ? mb : null;
  } catch {
    guidelineMaxMb = null;
    return null;
  }
}

/** The error for a file over the limit, or null when it fits (or the limit is unknown). */
export function guidelineTooLargeMessage(file: File, maxMb: number | null): string | null {
  if (maxMb === null) return null;
  if (file.size <= maxMb * 1024 * 1024) return null;
  return `That file is ${formatBytes(file.size)} — the limit is ${maxMb} MB.`;
}

/** Send the file to the matching backend endpoint and return what it read. */
export async function readGuideline(kind: GuidelineKind, file: File): Promise<ExtractedGuideline> {
  if (kind === 'design') {
    const res = await auth.extractDesignGuideline(file);
    return { name: file.name, text: res.text, chars: res.chars, colors: res.colors };
  }
  if (kind === 'brand') {
    const res = await auth.extractBrandGuideline(file);
    return { name: file.name, text: res.text, chars: res.chars, summary: res.summary || '' };
  }
  const res = await auth.extractBrandLanguage(file);
  return {
    name: file.name,
    text: res.text,
    chars: res.chars,
    summary: res.voice?.summary || '',
    voice: res.voice ?? null,
  };
}

/**
 * The tone voice to save: the user's edited "How you write" paragraph, plus the
 * word lists read from the same file (kept for the Annual Report Validator,
 * never shown). Sending this marks the voice as checked by the user.
 */
export function voiceFromTone(tone: ExtractedGuideline): BrandVoice {
  return {
    summary: (tone.summary ?? '').trim(),
    banned_words: tone.voice?.banned_words ?? [],
    preferred_words: tone.voice?.preferred_words ?? [],
  };
}

/** True when the brand or tone paragraph is longer than the backend accepts. */
export function summaryOverCap(guideline: ExtractedGuideline | null): boolean {
  return (guideline?.summary ?? '').trim().length > MAX_GUIDELINE_SUMMARY;
}

/**
 * The colours ready for the picker, or null when primary or secondary is not
 * a valid hex. Optional roles with a bad or empty value are left out.
 */
export function confirmedColors(colors: BrandColors): BrandColors | null {
  const primary = normalizeHex(colors.primary ?? '');
  const secondary = normalizeHex(colors.secondary ?? '');
  if (!primary || !secondary) return null;

  const out: BrandColors = { primary, secondary, palette_key: 'custom' };
  const optional: BrandRoleKey[] = ['accent', 'text', 'light'];
  for (const role of optional) {
    const hex = normalizeHex(colors[role] ?? '');
    if (hex) out[role] = hex;
  }
  return out;
}

/**
 * Where the brand colours came from. A file or the logo gives them, in that
 * order of priority; null means the user picks them (preset or custom). When
 * they came from a file or the logo, the preset palettes are hidden.
 */
// Where the brand colours in use came from: set when the user agrees to use a
// design guideline's or a logo's colours, cleared when that file goes, on Undo.
export type BrandColorSource = 'design' | 'logo' | null;

/** True when two palettes have the same colour in every role. */
export function sameColors(a: BrandColors, b: BrandColors): boolean {
  const roles: BrandRoleKey[] = ['primary', 'secondary', 'accent', 'text', 'light'];
  for (const role of roles) {
    const left = normalizeHex(a[role] ?? '') ?? '';
    const right = normalizeHex(b[role] ?? '') ?? '';
    if (left !== right) return false;
  }
  return true;
}

/** The colours a design guideline upload found, ready to use, or null. */
export function designGuidelineColors(design: ExtractedGuideline | null): BrandColors | null {
  if (!design?.colors) return null;
  return confirmedColors(design.colors);
}

/**
 * The onboarding payload fields for the three guidelines. A guideline that was
 * not uploaded sends null. brand_voice is left out when there is no tone file,
 * because sending it would save an empty voice as "checked".
 */
export function onboardingGuidelineFields(g: GuidelineDrafts): Partial<OnboardingPayload> {
  const fields: Partial<OnboardingPayload> = {
    design_guideline: g.design?.text ?? null,
    brand_guideline: g.brand?.text ?? null,
    brand_summary: g.brand ? (g.brand.summary ?? '').trim() || null : null,
    brand_identity: g.tone?.text ?? null,
  };
  if (g.tone) fields.brand_voice = voiceFromTone(g.tone);
  return fields;
}
