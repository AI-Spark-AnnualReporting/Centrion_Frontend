import { useRef, useState, type CSSProperties } from 'react';
import { FileUp, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ApiError, companies as companiesApi } from '@/lib/api';
import { MAX_IMAGES, MAX_MB, contentsFilesProblem } from './contentsUploadRules';

// The upload box in the Contents popup. Offered whether or not the automatic read
// found a contents page: the user uploads just the contents page — one PDF, or 1-5
// screenshots — and one AI call reads it. A new upload replaces the stored one. On
// success the page reloads its data and the chip turns green.

const boxStyle: CSSProperties = {
  border: '1.5px dashed #C7CBF0',
  borderRadius: 12,
  background: '#FAFBFF',
  padding: '14px 16px',
};

export default function ContentsPageUpload({ reportId, onUploaded, replacing = false, onCancel }: {
  reportId: string;
  /** Called after a successful read, so the page reloads what it shows. */
  onUploaded: () => void;
  /** A contents page is already stored, and this upload will replace it. */
  replacing?: boolean;
  /** Closes the box (offered only when replacing: with nothing stored it stays open). */
  onCancel?: () => void;
}) {
  const { user } = useAuth();
  const companyId = user?.company_id ?? null;
  const isSpark = user?.role === 'spark_internal';
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  // Spark only: an AI read was already paid for, so the next one asks. Replacing a
  // stored contents page counts: the automatic read that found it was the first.
  const [readsSoFar, setReadsSoFar] = useState(replacing ? 1 : 0);
  const [confirming, setConfirming] = useState(false);

  /** Add picked files to the list. A mix the server would refuse shows its error at once. */
  function addFiles(picked: FileList | null) {
    if (!picked || picked.length === 0) return;
    const next = [...files, ...Array.from(picked)];
    setFiles(next);
    setError(contentsFilesProblem(next));
    setConfirming(false);
  }

  function removeFile(index: number) {
    const next = files.filter((_, i) => i !== index);
    setFiles(next);
    setError(next.length ? contentsFilesProblem(next) : null);
    setConfirming(false);
  }

  /** "Read contents page": Spark is asked first when this would be a second paid read. */
  function onReadClick() {
    const problem = contentsFilesProblem(files);
    if (problem) {
      setError(problem);
      return;
    }
    if (isSpark && readsSoFar > 0 && !confirming) {
      setConfirming(true);
      return;
    }
    void read();
  }

  async function read() {
    if (!companyId) return;
    setConfirming(false);
    setError(null);
    setReading(true);
    try {
      await companiesApi.uploadContentsPage(companyId, reportId, files);
      onUploaded();
    } catch (err) {
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : "We couldn't read that file. Try again in a minute.",
      );
    } finally {
      setReadsSoFar((count) => count + 1);
      setReading(false);
    }
  }

  return (
    <div style={boxStyle}>
      <div style={{ fontSize: 13, fontWeight: 800, color: '#1A1D2E' }}>
        {replacing ? 'Upload a different contents page' : 'Upload your contents page'}
      </div>
      <div style={{ fontSize: 12, color: '#5A6080', marginTop: 3, lineHeight: 1.5 }}>
        Upload a screenshot or PDF that shows only the report&rsquo;s contents page, in English or
        Arabic. Page numbers aren&rsquo;t needed. One PDF, or up to {MAX_IMAGES} images (PNG, JPG or
        WebP), {MAX_MB} MB each.
      </div>
      {replacing && (
        <div style={{ fontSize: 12, color: '#7A4A06', marginTop: 6, lineHeight: 1.5 }}>
          This replaces the contents page shown below. For your latest report, its sections are
          updated too.
        </div>
      )}

      {files.length > 0 && (
        <ul aria-label="Files to read" style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%',
                padding: '4px 6px 4px 10px', borderRadius: 999, background: '#fff',
                border: '1px solid #E2E4F0', fontSize: 12, fontWeight: 600, color: '#1A1D2E',
              }}
            >
              <span dir="auto" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }}>
                {file.name}
              </span>
              <button
                type="button"
                onClick={() => removeFile(index)}
                disabled={reading}
                aria-label={`Remove ${file.name}`}
                style={{ display: 'flex', background: 'none', border: 'none', cursor: 'pointer', color: '#9BA3C4', padding: 2 }}
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <div role="alert" style={{ fontSize: 12, fontWeight: 600, color: '#DC2626', marginTop: 10 }}>
          {error}
        </div>
      )}

      {confirming && (
        <div
          role="alertdialog"
          aria-label="Read the file again?"
          style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: '#FFF7E6', border: '1px solid #F6DDB0', fontSize: 12, color: '#7A4A06', lineHeight: 1.5 }}
        >
          Reading a file again is a new AI run and is charged every time.
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
            <button type="button" className="btn bs bsm" onClick={() => setConfirming(false)}>Cancel</button>
            <button type="button" className="btn bp bsm" onClick={() => void read()}>Read again</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn bs"
          disabled={reading}
          onClick={() => inputRef.current?.click()}
        >
          <FileUp size={14} aria-hidden="true" />
          {files.length ? 'Add files' : 'Choose file'}
        </button>
        <button
          type="button"
          className="btn bp"
          disabled={reading || files.length === 0 || confirming}
          onClick={onReadClick}
          style={reading || files.length === 0 ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
        >
          {reading ? 'Reading your contents page…' : 'Read contents page'}
        </button>
        {onCancel && !reading && !confirming && (
          <button type="button" className="btn bs" onClick={onCancel}>
            Cancel
          </button>
        )}
        {reading && (
          <span style={{ fontSize: 11.5, color: '#5A6080' }}>This can take up to a minute.</span>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
        style={{ display: 'none' }}
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = ''; // picking the same file again must still fire
        }}
      />
    </div>
  );
}
