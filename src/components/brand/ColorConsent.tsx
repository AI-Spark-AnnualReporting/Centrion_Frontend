import { useRef, useState } from 'react';
import { sameColors } from '@/lib/guidelines';
import type { BrandColorSource } from '@/lib/guidelines';
import type { BrandColors } from '@/types/brand';
import RerunCostDialog from '@/pages/onboarding/RerunCostDialog';

// Colours found in a design guideline or a logo replace the current brand
// colours only after the user agrees (user, 2026-12-22). Shared by the
// onboarding Brand step and the Brand Identity page so both ask the same way.

const FROM_LABEL: Record<'design' | 'logo', string> = {
  design: 'your design guidelines',
  logo: 'your logo',
};

type Offer = { colors: BrandColors; source: 'design' | 'logo' };

/**
 * Asks before new colours replace the current ones.
 * `apply` is called with the colours and where they came from once the user
 * agrees, or straight away when nothing would be lost: the colours are the
 * same, or `nothingToLose` (the onboarding starting colours, untouched).
 * Returns `ask(colors, source)` and the popup to render.
 */
export function useColorConsent(
  current: BrandColors,
  apply: (colors: BrandColors, source: 'design' | 'logo') => void,
  nothingToLose = false,
) {
  const [offer, setOffer] = useState<Offer | null>(null);
  // Read through refs: ask() is called from upload callbacks that finish after
  // later renders, and must compare against the colours on screen NOW.
  const currentRef = useRef(current);
  currentRef.current = current;
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const nothingToLoseRef = useRef(nothingToLose);
  nothingToLoseRef.current = nothingToLose;

  const ask = (colors: BrandColors, source: 'design' | 'logo') => {
    if (nothingToLoseRef.current || sameColors(colors, currentRef.current)) {
      applyRef.current(colors, source);
      return;
    }
    setOffer({ colors, source });
  };

  const confirm = () => {
    if (offer) applyRef.current(offer.colors, offer.source);
    setOffer(null);
  };

  const dialog = (
    <RerunCostDialog
      open={offer !== null}
      title={offer ? `Use the colours from ${FROM_LABEL[offer.source]}?` : ''}
      description="Your current brand colours will be replaced. You can still change any colour afterwards."
      confirmLabel="Use these colours"
      cancelLabel="Keep my colours"
      onConfirm={confirm}
      onCancel={() => setOffer(null)}
    />
  );

  return { ask, dialog };
}

/**
 * The line under the design guideline upload about its colours: in use, or
 * found but not in use, with a button to use them. Renders nothing otherwise.
 */
export function DesignColorsOffer({
  hasColors,
  source,
  onUse,
}: {
  hasColors: boolean;
  source: BrandColorSource;
  onUse: () => void;
}) {
  if (!hasColors) return null;
  return (
    <div className="gl-read-hint" role="status" style={{ marginTop: 12 }}>
      {source === 'design' ? (
        'Brand colors set from your design guidelines. Check them under Brand colors below.'
      ) : (
        <>
          The colours in your design guidelines aren’t in use.{' '}
          <UseColorsButton onClick={onUse} />
        </>
      )}
    </div>
  );
}

/** A text button: "Use these colours". */
export function UseColorsButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: 0, border: 'none', background: 'none', cursor: 'pointer',
        font: 'inherit', fontWeight: 700, color: '#4040C8',
        textDecoration: 'underline',
      }}
    >
      Use these colours
    </button>
  );
}
