// Shown under a document when the extractor could not read some of its pages
// (image-only or scanned pages on an install where image reading is off).
// Renders nothing when the backend recorded nothing, which is every cloud document.
export function UnreadPagesNote({ pages }: { pages?: number[] | null }) {
  if (!pages || pages.length === 0) return null;
  const list = pages.length > 8 ? `${pages.slice(0, 8).join(', ')} and ${pages.length - 8} more` : pages.join(', ');
  return (
    <div
      role="alert"
      style={{ fontSize: 10.5, fontWeight: 600, color: '#B45309', background: '#FDF3E2', borderRadius: 6, padding: '4px 8px', marginTop: 6 }}
    >
      {pages.length === 1 ? 'Page' : 'Pages'} {list} could not be read (scanned or image-only). Figures on {pages.length === 1 ? 'it are' : 'them are'} not in this report.
    </div>
  );
}
