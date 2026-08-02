import { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { irBriefing } from '@/lib/api';
import type { IrBriefingFigure } from '@/types/ir-briefing';
import { Spinner } from '@/components/shared/Spinner';
import { IrBriefingStepper } from '@/components/ir-briefing/IrBriefingStepper';
import { IrBriefingFigureRow } from '@/components/ir-briefing/IrBriefingFigureRow';
import { INK, MUTED, FAINT } from '@/components/earnings/tokens';

// Known today (Part 2's scope only) — a section absent here, or present with
// zero figures, means nothing has been extracted for it; never fabricated.
const SECTIONS: { code: string; title: string }[] = [
  { code: 'IR03', title: 'Share price & trading' },
  { code: 'IR04', title: 'Valuation & multiples' },
  { code: 'IR07', title: 'Earnings recap' },
  { code: 'IR09', title: 'Dividend & capital returns' },
  { code: 'IR14', title: 'Debt & credit profile' },
];

export default function IrBriefingFiguresPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();

  const [figures, setFigures] = useState<IrBriefingFigure[]>([]);
  const [total, setTotal] = useState(0);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [reresolving, setReresolving] = useState(false);

  // First load triggers the backend resolve; safe to call again.
  useEffect(() => {
    if (!reportId) {
      setError('Missing report id.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    irBriefing
      .getFigures(reportId)
      .then((res) => {
        if (cancelled) return;
        setFigures(res.figures);
        setTotal(res.total);
        setParseErrors(res.parse_errors);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load figures.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reportId, retryKey]);

  const handleReresolve = async () => {
    if (!reportId || reresolving) return;
    setReresolving(true);
    setError(null);
    try {
      const res = await irBriefing.reresolveFigures(reportId);
      setFigures(res.figures);
      setTotal(res.total);
      setParseErrors(res.parse_errors);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not re-check figures.');
    } finally {
      setReresolving(false);
    }
  };

  // Optimistic single-figure edit with rollback on failure.
  const handleSaveValue = useCallback(
    async (figureId: string, value: number) => {
      if (!reportId) return;
      const prev = figures.find((f) => f.id === figureId) ?? null;
      setFigures((list) => list.map((f) => (f.id === figureId ? { ...f, value, edited: true } : f)));
      try {
        const updated = await irBriefing.patchFigure(reportId, figureId, {
          value,
          unit: prev?.unit ?? undefined,
        });
        setFigures((list) => list.map((f) => (f.id === figureId ? updated : f)));
      } catch (err) {
        setFigures((list) => list.map((f) => (f.id === figureId && prev ? prev : f)));
        throw err;
      }
    },
    [reportId, figures],
  );

  const goSetup = () => navigate(reportId ? `/ir-briefing/setup?reportId=${reportId}` : '/ir-briefing/setup');

  return (
    <div>
      <IrBriefingStepper activeStep={2} reportId={reportId} />
      <div style={{ marginBottom: 14, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 15, fontWeight: 800, color: INK, margin: '0 0 4px' }}>Review the figures</h1>
          <p style={{ margin: 0, fontSize: 12, color: MUTED }}>
            Scalar figures resolved from your workbook. Correct anything that looks off, then continue.
          </p>
        </div>
        <button
          type="button"
          className="btn bs bsm"
          onClick={handleReresolve}
          disabled={loading || reresolving || !reportId}
          title="Uploaded a replacement workbook? Re-check figures to pick it up."
        >
          {reresolving ? 'Re-checking…' : 'Re-check figures'}
        </button>
      </div>

      {loading ? (
        <div className="card" style={{ padding: 0 }}>
          <Spinner pad={80} />
        </div>
      ) : error ? (
        <div
          className="card"
          role="alert"
          style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}
        >
          <span style={{ fontSize: 13, color: '#DC2626' }}>{error}</span>
          <button className="btn bs bsm" onClick={() => setRetryKey((k) => k + 1)}>
            Retry
          </button>
        </div>
      ) : (
        <>
          {parseErrors.length > 0 && (
            <div
              role="alert"
              style={{
                marginBottom: 16,
                padding: '12px 14px',
                borderRadius: 10,
                background: 'rgba(245,158,11,.08)',
                border: '1px solid rgba(245,158,11,.3)',
                color: '#B4730B',
                fontSize: 12.5,
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                {parseErrors.length} row{parseErrors.length === 1 ? '' : 's'} couldn't be read from your workbook
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
                {parseErrors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          {total === 0 ? (
            <div className="card" style={{ padding: '40px 20px', textAlign: 'center', color: MUTED, fontSize: 13 }}>
              No figures resolved yet for this report. If you just uploaded the workbook, give it a moment and retry.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {SECTIONS.map((sec) => {
                const rows = figures.filter((f) => f.section_code === sec.code);
                return (
                  <div key={sec.code} className="card" style={{ padding: '16px 18px' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: rows.length ? 4 : 0 }}>
                      <span style={{ fontFamily: 'monospace', fontSize: 10.5, fontWeight: 700, color: '#2A9EBC' }}>{sec.code}</span>
                      <span style={{ fontSize: 13.5, fontWeight: 800, color: INK }}>{sec.title}</span>
                    </div>
                    {rows.length === 0 ? (
                      <div style={{ fontSize: 12, color: FAINT, marginTop: 8 }}>Nothing extracted for this section yet.</div>
                    ) : (
                      <div>
                        {rows.map((f) => (
                          <IrBriefingFigureRow key={f.id} figure={f} onSaveValue={handleSaveValue} />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginTop: 18 }}>
        <button className="btn bs" onClick={goSetup}>
          ← Back
        </button>
        <button
          type="button"
          className="btn bp"
          disabled
          title="Comparative isn't available yet — coming soon"
          style={{ opacity: 0.55, cursor: 'not-allowed' }}
        >
          Continue →
        </button>
      </div>
    </div>
  );
}
