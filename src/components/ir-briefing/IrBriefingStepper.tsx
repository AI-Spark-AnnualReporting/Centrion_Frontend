import { useNavigate } from 'react-router-dom';
import { INK, ACCENT, ACCENT_TINT, BORDER, FAINT } from '@/components/earnings/tokens';

const STEP_LABELS = ['Inputs', 'Sections', 'Comparative', 'Output'];

// Rendered only from Screen 2 onward — never on IrBriefingSetupPage itself,
// mirroring EarningsStepper's absence from EarningsSetupPage. Step 1
// ("Inputs") has a real path back to Setup; step 2 ("Sections") is this
// Figures page (KPI scalars only today — the full list-shaped/narrative
// content is Part 4). Steps 3-4 have no backend yet and stay permanently
// disabled/"upcoming" regardless of activeStep.
export function IrBriefingStepper({
  activeStep,
  reportId,
}: {
  activeStep: number;
  reportId?: string | null;
}) {
  const navigate = useNavigate();
  const activeIndex = activeStep - 1;

  return (
    <div style={{ borderBottom: `1px solid ${BORDER}`, paddingBottom: 16, marginBottom: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        {STEP_LABELS.map((label, i) => {
          const isReal = i === 0 || i === 1; // Inputs + Sections exist today
          const state: 'done' | 'active' | 'upcoming' =
            i < activeIndex && isReal ? 'done' : i === activeIndex && isReal ? 'active' : 'upcoming';
          const circleBg = state === 'active' ? ACCENT : state === 'done' ? ACCENT_TINT : '#F1F2F6';
          const circleColor = state === 'active' ? '#fff' : state === 'done' ? ACCENT : FAINT;
          const stepLabelColor = state === 'active' ? ACCENT : state === 'done' ? FAINT : '#B7BCD6';
          const titleColor = state === 'upcoming' ? FAINT : INK;
          const clickable = state !== 'upcoming' && state !== 'active';

          return (
            <div key={label} style={{ display: 'flex', alignItems: 'center', flex: i < STEP_LABELS.length - 1 ? 1 : 'none' }}>
              <button
                type="button"
                disabled={!clickable}
                title={state === 'upcoming' ? 'Not available yet — coming in a future update' : undefined}
                onClick={() => {
                  if (!clickable) return;
                  if (i === 0) navigate(reportId ? `/ir-briefing/setup?reportId=${reportId}` : '/ir-briefing/setup');
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  background: 'none',
                  border: 'none',
                  padding: 4,
                  margin: -4,
                  borderRadius: 8,
                  cursor: clickable ? 'pointer' : 'default',
                  opacity: state === 'upcoming' ? 0.6 : 1,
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
                  <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: '0.05em', color: stepLabelColor, marginRight: 5 }}>
                    STEP {i + 1}
                  </span>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: titleColor }}>{label}</span>
                </span>
              </button>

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
