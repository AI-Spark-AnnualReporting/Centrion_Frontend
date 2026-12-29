import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, sharedPages, type SharedPage, type SharedPageSection } from '@/lib/api';
import { Check } from 'lucide-react';
import { QuestionComments, type QuestionCommenting } from './QuestionComments';
import { MarkdownProse } from '@/components/quarterly/SectionContent';

/** A shared page over its thread: the latest content, to read and comment on. */
export function SharedPageWindow({
  threadId,
  companyId,
  companyName,
  title,
  commenting,
  onClose,
}: {
  threadId: string;
  companyId?: string;
  companyName?: string | null;
  title: string;
  commenting: QuestionCommenting;
  onClose: () => void;
}) {
  const [page, setPage] = useState<SharedPage | null>(null);
  const [failed, setFailed] = useState(false);
  // Removed from the thread, or the page is gone: trying again can't help.
  const [noAccess, setNoAccess] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    sharedPages.get(threadId, companyId).then(setPage).catch((e) => {
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) setNoAccess(true);
      else setFailed(true);
    });
  }, [threadId, companyId]);

  useEffect(load, [load]);

  // Escape closes this window only, not the thread under it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      // Never throw away a comment someone is typing.
      if (event.target instanceof HTMLTextAreaElement) return;
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const dir = page?.language === 'arabic' ? 'rtl' : 'auto';

  // Above the thread window it opens from (10001).
  return createPortal(
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 10002, background: 'rgba(16,18,40,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 900, maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 22px', borderBottom: '1px solid #F0F1F8' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ fontSize: 16, fontWeight: 800, color: '#1A1D2E' }}>{title}</h2>
            <div style={{ fontSize: 12, color: '#5A6080', marginTop: 2 }}>
              {companyName ? `${companyName} · ` : ''}View only · latest version
            </div>
          </div>
          <button type="button" className="btn bs" autoFocus onClick={onClose}>
            Close
          </button>
        </div>

        <div style={{ overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 22 }}>
          {noAccess ? (
            <p style={{ textAlign: 'center', padding: '40px 0', fontSize: 13, color: '#5A6080' }}>
              You no longer have access to this page.
            </p>
          ) : failed ? (
            <div style={{ textAlign: 'center', padding: '40px 0', fontSize: 13, color: '#B4232A' }}>
              <p style={{ marginBottom: 12 }}>This page couldn't be opened.</p>
              <button type="button" className="btn bs" onClick={load}>
                Try again
              </button>
            </div>
          ) : !page ? (
            <p style={{ textAlign: 'center', padding: '40px 0', fontSize: 13, color: '#5A6080' }}>Loading…</p>
          ) : page.sections.length === 0 ? (
            <p style={{ textAlign: 'center', padding: '40px 0', fontSize: 13, color: '#5A6080' }}>
              There is nothing on this page yet.
            </p>
          ) : (
            page.sections.map((section, index) => (
              <PageSection key={index} section={section} pageTitle={title} dir={dir} commenting={commenting} />
            ))
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

const PILL = { background: '#EDEAFB', color: '#4040C8', borderRadius: 20, padding: '2px 9px', fontSize: 11, fontWeight: 700 };

/** One block: its heading, its text and its questions, whichever it has. */
function PageSection({
  section,
  pageTitle,
  dir,
  commenting,
}: {
  section: SharedPageSection;
  /** Names a section without a heading, like the brief. */
  pageTitle: string;
  dir: 'rtl' | 'auto';
  commenting: QuestionCommenting;
}) {
  return (
    <section dir={dir} style={{ fontSize: 13.5, color: '#3A4066' }}>
      {section.title && (
        <h3 style={{ fontSize: 15, fontWeight: 800, color: '#1A1D2E', marginBottom: 8 }}>
          {section.title} {section.tag && <span style={PILL}>{section.tag}</span>}
        </h3>
      )}
      {section.text && <MarkdownProse text={section.text} />}
      {section.id && (
        <QuestionComments question={{ id: section.id, text: section.title || pageTitle }} commenting={commenting} />
      )}
      {section.items.length > 0 && (
        <ol style={{ border: '1px solid #E5E7EF', borderRadius: 12 }}>
          {section.items.map((item, index) => (
            <li key={index} style={{ display: 'flex', gap: 12, padding: '12px 16px', borderTop: index ? '1px solid #F0F1F8' : 'none' }}>
              <span style={{ width: 20, flexShrink: 0, fontSize: 12, fontWeight: 700, color: '#5A6080' }}>{index + 1}</span>
              <div style={{ minWidth: 0, flex: 1, whiteSpace: 'pre-line' }}>
                {item.topic && <span style={{ ...PILL, display: 'inline-block', marginBottom: 4 }}>{item.topic}</span>}
                <p style={{ fontWeight: 600, color: '#1A1D2E' }}>{item.question}</p>
                <ItemAnswer item={item} />
                {item.id && <QuestionComments question={{ id: item.id, text: item.question }} commenting={commenting} />}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const CHIP = { display: 'inline-flex', alignItems: 'center', gap: 6, border: '1px solid #DDE0EE', borderRadius: 16, padding: '7px 13px', fontSize: 13, fontWeight: 500 };
const CHIP_PICKED = { ...CHIP, borderColor: '#8080E0', background: '#EDEAFB', color: '#4040C8' };

/** The choices as on the real page, picked ones marked, or the typed answer. */
function ItemAnswer({ item }: { item: SharedPageSection['items'][number] }) {
  const answered = !!item.answer || item.options.some((option) => option.picked);
  return (
    <>
      {item.options.length > 0 ? (
        <ul style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {item.options.map((option, index) => (
            <li key={index} style={option.picked ? CHIP_PICKED : CHIP}>
              {option.picked && <Check size={14} aria-label="Picked" />}
              {option.text}
            </li>
          ))}
          {item.answer && (
            <li style={CHIP_PICKED}>
              <Check size={14} aria-label="Written in" />
              {item.answer}
            </li>
          )}
        </ul>
      ) : (
        item.answer && <p style={{ marginTop: 4 }}>{item.answer}</p>
      )}
      {!answered && <p style={{ marginTop: 6, fontSize: 12, fontStyle: 'italic', color: '#5A6080' }}>No answer yet</p>}
    </>
  );
}
