import { INK, ACCENT, ACCENT_TINT, BORDER, FAINT } from '@/components/earnings/tokens';

const STEP_LABELS = ['Inputs', 'Sections', 'Comparative', 'Output'];

// Mirrors EarningsStepper's shape, but only step 1 ("Inputs") has a real
// page — Screens 2-4 have no backend yet (Parts 3-6, unbuilt), so they
// render permanently disabled/"upcoming" regardless of activeStep, with no
// path to navigate to. Once those parts ship, this component gains a real
// STEPS[i].path(reportId) the same way EarningsStepper has one.
export function IrBriefingStepper({ activeStep = 1 }: { activeStep?: number }) {
  const activeIndex = activeStep - 1;

  return (
    <div style={{ borderBottom: `1px solid ${BORDER}`, paddingBottom: 16, marginBottom: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        {STEP_LABELS.map((label, i) => {
          const isReal = i === 0; // only "Inputs" exists today
          const state: 'active' | 'upcoming' = i === activeIndex && isReal ? 'active' : 'upcoming';
          const circleBg = state === 'active' ? ACCENT : '#F1F2F6';
          const circleColor = state === 'active' ? '#fff' : FAINT;
          const titleColor = state === 'active' ? INK : FAINT;

          return (
            <div key={label} style={{ display: 'flex', alignItems: 'center', flex: i < STEP_LABELS.length - 1 ? 1 : 'none' }}>
              <div
                title={isReal ? undefined : 'Not available yet — coming in a future update'}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: 4,
                  margin: -4,
                  borderRadius: 8,
                  opacity: state === 'upcoming' ? 0.55 : 1,
                  cursor: isReal ? 'default' : 'not-allowed',
                }}
              >
                <span
                  aria-hidden
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11.5,
                    fontWeight: 700,
                    background: circleBg,
                    color: circleColor,
                  }}
                >
                  {i + 1}
                </span>
                <span style={{ whiteSpace: 'nowrap' }}>
                  <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: '0.05em', color: state === 'active' ? ACCENT : '#B7BCD6', marginRight: 5 }}>
                    STEP {i + 1}
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: titleColor }}>{label}</span>
                </span>
              </div>

              {i < STEP_LABELS.length - 1 && (
                <div
                  style={{
                    flex: 1,
                    height: 1.5,
                    margin: '0 14px',
                    borderRadius: 1,
                    background: i < activeIndex ? ACCENT_TINT : BORDER,
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
