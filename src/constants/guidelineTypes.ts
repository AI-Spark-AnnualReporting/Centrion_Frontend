// The three guideline documents a company can upload, and what each one is for.
//
// The client asked that design, brand and tone guidelines be clearly different,
// so users pick the right file. They sit in one "Guidelines" box with a tab
// each (components/brand/GuidelineTabs.tsx), on both the onboarding Brand step
// and the Brand Identity page, and every tab reads its wording from here.

export type GuidelineKind = 'design' | 'brand' | 'tone';

export interface GuidelineType {
  kind: GuidelineKind;
  // The full name, used in the drop prompt and the remove button's label.
  title: string;
  // The short name on the tab.
  tabLabel: string;
  icon: string;
  // One sentence at the top of the tab: what to upload, then (in bold) what
  // we do with it.
  uploadWhat: string;
  useFor: string;
  // The label of the result box (brand and tone only).
  resultLabel: string;
}

export const GUIDELINE_TYPES: Record<GuidelineKind, GuidelineType> = {
  design: {
    kind: 'design',
    title: 'Design guidelines',
    tabLabel: 'Design',
    icon: '🎨',
    // Colours only: fonts and layout are not read from the file.
    uploadWhat: 'Upload your design guidelines and your logo.',
    useFor: 'We pick your report colours from them.',
    resultLabel: '',
  },
  brand: {
    kind: 'brand',
    title: 'Brand guidelines',
    tabLabel: 'Brand',
    icon: '🏷️',
    uploadWhat: 'Upload your brand guidelines — purpose, mission, vision, values and key messages.',
    useFor: 'Your reports are framed around who you are.',
    resultLabel: 'Who you are',
  },
  tone: {
    kind: 'tone',
    // "Glossary & tone" (user, 2026-12-22): a glossary (words to use and avoid)
    // and a tone of voice guide are read the same way, into one voice.
    title: 'Glossary & tone guidelines',
    tabLabel: 'Glossary & tone',
    icon: '💬',
    uploadWhat: 'Upload your tone of voice guide or glossary — words to use and avoid, do’s and don’ts.',
    useFor: 'Every report is written in this voice.',
    resultLabel: 'How you write',
  },
};

// The tabs, in the order they are shown.
export const GUIDELINE_KINDS: GuidelineKind[] = ['design', 'brand', 'tone'];

// Mirrors MAX_SUMMARY_CHARS in Centriton/brand_constants.py: the cap on the
// "Who you are" and "How you write" paragraphs.
export const MAX_GUIDELINE_SUMMARY = 2000;
