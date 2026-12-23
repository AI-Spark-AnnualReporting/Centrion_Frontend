import { useState } from 'react';
import { INK, DANGER, BORDER } from './tokens';

// Shown in place of a needs_input section's body: a textarea for the missing
// text. Nothing is saved until Save.
export function SectionInputForm({
  message,
  onSave,
}: {
  message: string;
  onSave: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    if (!text.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <p style={{ margin: '0 0 10px', fontSize: 12.5, color: '#B4730B', fontWeight: 600 }}>{message}</p>
      <textarea
        value={text}
        disabled={saving}
        onChange={(e) => setText(e.target.value)}
        placeholder="Type the missing information…"
        style={{
          width: '100%',
          minHeight: 100,
          padding: '12px 14px',
          borderRadius: 8,
          border: `1px solid ${error ? '#FECACA' : BORDER}`,
          fontSize: 13.5,
          lineHeight: 1.6,
          color: INK,
          outline: 'none',
          resize: 'vertical',
          fontFamily: 'inherit',
        }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn bp bsm"
          onClick={() => void handleSave()}
          disabled={saving || !text.trim()}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        {error && <span style={{ fontSize: 11.5, color: DANGER }}>{error}</span>}
      </div>
    </div>
  );
}
