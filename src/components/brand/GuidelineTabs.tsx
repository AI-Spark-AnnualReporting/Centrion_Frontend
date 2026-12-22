import { useState } from 'react';
import type { ReactNode } from 'react';
import GuidelineCard from '@/components/brand/GuidelineCard';
import { GUIDELINE_KINDS, GUIDELINE_TYPES } from '@/constants/guidelineTypes';
import type { GuidelineKind } from '@/constants/guidelineTypes';
import type { ExtractedGuideline, GuidelineDrafts } from '@/types/brand';

// The one "Guidelines" box: a tab each for the design, brand and tone
// guidelines, so only one shows at a time and the page stays short. A ✓ on a
// tab means that file is uploaded. Used on the onboarding Brand step and the
// Brand Identity page.
//
// Every tab stays mounted and the others are only hidden, so an upload still
// reading in one tab keeps its progress and error when the user switches tabs.
//
// The Design tab also holds the logo and the brand colours (`designExtra`),
// under the design guideline upload: the file comes first, the logo second,
// and both feed the colours (user, 2026-12-22).

export default function GuidelineTabs({
  guidelines,
  onGuidelineChange,
  designExtra,
}: {
  guidelines: GuidelineDrafts;
  onGuidelineChange: (kind: GuidelineKind, value: ExtractedGuideline | null) => void;
  // Shown in the Design tab under the upload: the logo and the brand colours.
  designExtra?: ReactNode;
}) {
  const [active, setActive] = useState<GuidelineKind>('design');

  return (
    <div className="gl-tabs-box">
      <div className="gl-tablist" role="tablist" aria-label="Guidelines">
        {GUIDELINE_KINDS.map((kind) => {
          const type = GUIDELINE_TYPES[kind];
          const uploaded = guidelines[kind] !== null;
          return (
            <button
              key={kind}
              type="button"
              role="tab"
              id={`guideline-tab-${kind}`}
              aria-controls={`guideline-panel-${kind}`}
              aria-selected={active === kind}
              className="gl-tab"
              onClick={() => setActive(kind)}
            >
              <span aria-hidden>{type.icon}</span> {type.tabLabel}
              {uploaded && <span className="gl-tab-done" aria-label="uploaded">✓</span>}
            </button>
          );
        })}
      </div>

      {GUIDELINE_KINDS.map((kind) => (
        <div
          key={kind}
          role="tabpanel"
          id={`guideline-panel-${kind}`}
          aria-labelledby={`guideline-tab-${kind}`}
          className="gl-tabpanel"
          hidden={active !== kind}
        >
          <GuidelineCard
            kind={kind}
            value={guidelines[kind]}
            onChange={(v) => onGuidelineChange(kind, v)}
          />
          {kind === 'design' && designExtra}
        </div>
      ))}
    </div>
  );
}
