import { useState } from 'react';
import { ApiError, type MessageQuestion, type ThreadMessage } from '@/lib/api';
import { EventTime } from '@/components/shared/EventTime';

/** The thread's messages, and how to add a comment. No `onAdd`: read only. */
export interface QuestionCommenting {
  messages: ThreadMessage[];
  onAdd?: (question: MessageQuestion, text: string) => Promise<void>;
}

/** The comments on one question or section of a shared page, and "Add comment". */
export function QuestionComments({
  question,
  commenting,
}: {
  question: MessageQuestion;
  commenting: QuestionCommenting;
}) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const comments = commenting.messages.filter((message) => message.question?.id === question.id);
  const { onAdd } = commenting;

  const save = async () => {
    if (!onAdd || !text.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onAdd(question, text.trim());
      setText('');
      setWriting(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't save your comment. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => {
    setText('');
    setError(null);
    setWriting(false);
  };

  return (
    <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
      {comments.map((comment) => (
        <div key={comment.id} style={{ alignSelf: 'stretch', background: '#FFF8E6', borderRadius: 10, padding: '8px 12px' }}>
          <p style={{ fontSize: 12, color: '#5A6080' }}>
            <strong style={{ color: '#1A1D2E' }}>{comment.sender.full_name}</strong> · <EventTime value={comment.created_at} />
          </p>
          <p dir="auto" style={{ marginTop: 2, wordBreak: 'break-word' }}>{comment.body}</p>
        </div>
      ))}

      {onAdd && !writing && (
        <button type="button" className="btn bs" onClick={() => setWriting(true)}>
          Add comment
        </button>
      )}

      {onAdd && writing && (
        <div style={{ alignSelf: 'stretch' }}>
          <textarea
            autoFocus
            dir="auto"
            rows={2}
            maxLength={5000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={`Comment on: ${question.text}`}
            placeholder="Write a comment. Everyone in this thread can see it."
            style={{ width: '100%', border: '1px solid #DDE0EE', borderRadius: 10, padding: '9px 12px', fontSize: 13 }}
          />
          {error && <p role="alert" style={{ fontSize: 12, color: '#B4232A' }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn bp" disabled={!text.trim() || saving} onClick={save}>
              {saving ? 'Saving…' : 'Comment'}
            </button>
            <button type="button" className="btn bs" disabled={saving} onClick={cancel}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
