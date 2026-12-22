import { useEffect, useState } from 'react';
import BrandUploadBox from '@/components/brand/BrandUploadBox';
import { GUIDELINE_TYPES, MAX_GUIDELINE_SUMMARY } from '@/constants/guidelineTypes';
import type { GuidelineKind } from '@/constants/guidelineTypes';
import { ApiError } from '@/lib/api';
import {
  designGuidelineColors,
  getGuidelineMaxMb,
  guidelineTooLargeMessage,
  readGuideline,
  summaryOverCap,
} from '@/lib/guidelines';
import type { ExtractedGuideline } from '@/types/brand';
import { DOC_ACCEPT, DOC_EXTS, hasExt } from '@/types/brand';

// What one guideline tab shows (design, brand or tone). GuidelineTabs puts the
// three in one box, on the onboarding Brand step and on the Brand Identity page.
//
// A tab shows:
//   1. one sentence: what to upload, and (in bold) what we do with it,
//   2. the upload control (PDF or DOCX, with the size limit),
//   3. what we read from the file, which the user can edit:
//        design → a note only when no palette was found; found colours are
//                 offered under the upload by the page (ColorConsent.tsx)
//        brand  → the "Who you are" paragraph
//        tone   → the "How you write" paragraph
//
// Nothing is saved here. Every change goes to the parent through onChange, and
// the parent saves on submit (onboarding) or on Save (profile).

/** The guideline size limit in MB from the backend, or null until (or unless) it is known. */
function useGuidelineMaxMb(): number | null {
  const [maxMb, setMaxMb] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    getGuidelineMaxMb().then((mb) => {
      if (!cancelled) setMaxMb(mb);
    });
    return () => { cancelled = true; };
  }, []);
  return maxMb;
}

/** The user-facing message for a failed upload. */
function uploadErrorMessage(err: unknown): string {
  // ApiError.message already carries the backend's `detail` (or a generic
  // message for 429/5xx), so it is safe to show as-is.
  if (err instanceof ApiError && err.message) return err.message;
  return 'We couldn’t read that document. Try another file.';
}

export default function GuidelineCard({
  kind,
  value,
  onChange,
}: {
  kind: GuidelineKind;
  value: ExtractedGuideline | null;
  onChange: (next: ExtractedGuideline | null) => void;
}) {
  const type = GUIDELINE_TYPES[kind];
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const maxMb = useGuidelineMaxMb();

  const acceptFile = (f: File | null) => {
    setError('');
    if (!f) {
      onChange(null);
      return;
    }
    if (!hasExt(f.name, DOC_EXTS)) {
      setError('That file type isn’t supported. Use a PDF or DOCX.');
      return;
    }
    // Refused here so a big file is never uploaded just to be refused.
    const tooLarge = guidelineTooLargeMessage(f, maxMb);
    if (tooLarge) {
      setError(tooLarge);
      return;
    }
    setReading(true);
    // A failed read leaves any document already accepted alone.
    readGuideline(kind, f)
      .then((next) => onChange(next))
      .catch((err) => setError(uploadErrorMessage(err)))
      .finally(() => setReading(false));
  };

  return (
    <>
      <p className="gl-purpose-line">
        {type.uploadWhat} <strong>{type.useFor}</strong>
      </p>

      <BrandUploadBox
        icon="📄"
        prompt={`Drag your ${type.title.toLowerCase()} here`}
        hint={maxMb ? `PDF or DOCX · up to ${maxMb} MB` : 'PDF or DOCX'}
        accept={DOC_ACCEPT}
        error={error}
        busy={reading}
        busyLabel="Reading your document…"
        onPick={acceptFile}
        filled={value && <FileRow value={value} />}
        removeLabel={`Remove ${type.title.toLowerCase()}`}
      />

      {value && kind === 'design' && <DesignColorsNote value={value} />}
      {value && kind !== 'design' && (
        <SummaryResult kind={kind} value={value} onChange={onChange} />
      )}
    </>
  );
}

/** The picked-file row: file name and how much text was read. */
function FileRow({ value }: { value: ExtractedGuideline }) {
  // A document loaded back from the server has no file name, only its length.
  const name = value.name || 'Saved document';
  const meta = value.name
    ? `${value.chars.toLocaleString()} characters read`
    : value.chars > 0
      ? `${value.chars.toLocaleString()} characters · upload a new file to replace it`
      : 'Upload a new file to replace it';
  return (
    <>
      <div className="ob-logo-thumb" aria-hidden style={{ fontSize: 22 }}>📄</div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="ob-logo-name">{name}</div>
        <div className="ob-logo-meta">{meta}</div>
      </div>
    </>
  );
}

/** Brand and tone: one editable paragraph. */
function SummaryResult({
  kind,
  value,
  onChange,
}: {
  kind: GuidelineKind;
  value: ExtractedGuideline;
  onChange: (next: ExtractedGuideline) => void;
}) {
  const type = GUIDELINE_TYPES[kind];
  const summary = value.summary ?? '';
  const length = summary.trim().length;
  const overCap = summaryOverCap(value);
  // The counter is noise until the limit is close, so it shows only then.
  const nearCap = length > MAX_GUIDELINE_SUMMARY * 0.9;
  const inputId = `guideline-${kind}-summary`;

  return (
    <div className="fl" style={{ marginTop: 14, marginBottom: 0 }}>
      {/* display:flex lets .ob-char-count push itself to the right. */}
      <label className="fl-label" htmlFor={inputId} style={{ display: 'flex', alignItems: 'center' }}>
        {type.resultLabel}
        <span className="gl-label-hint">· read from your file, fix anything that’s wrong</span>
        {nearCap && (
          <span className={`ob-char-count${overCap ? ' over' : ''}`}>
            {length.toLocaleString()} / {MAX_GUIDELINE_SUMMARY.toLocaleString()}
          </span>
        )}
      </label>
        <textarea
          id={inputId}
          className="inp"
          rows={5}
          value={summary}
          onChange={(e) => onChange({ ...value, summary: e.target.value })}
          placeholder="We couldn’t find this in your file. Write a short paragraph here."
          style={{ resize: 'vertical', lineHeight: 1.6 }}
        />
        {overCap && (
          <div className="fl-err">
            That’s {(length - MAX_GUIDELINE_SUMMARY).toLocaleString()} characters
            over the limit — shorten it before saving.
          </div>
        )}
    </div>
  );
}

/** Design: says so when the file had no colour palette. */
function DesignColorsNote({ value }: { value: ExtractedGuideline }) {
  // undefined = loaded back from the server; the colours are not stored.
  // When colours were found, the page says whether they are in use
  // (DesignColorsOffer in components/brand/ColorConsent.tsx).
  if (value.colors === undefined) return null;
  if (designGuidelineColors(value) !== null) return null;
  return (
    <div className="gl-read-hint" role="status" style={{ marginTop: 12 }}>
      We didn’t find a colour palette in this file. Pick your colours under Brand colors below.
    </div>
  );
}
