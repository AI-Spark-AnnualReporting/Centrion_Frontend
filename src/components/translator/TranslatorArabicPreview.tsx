// Translator: the finished Arabic, shown as a page on the "ready" screen.
// Read-only. The content is read back from the saved Word file by the server
// (GET /translator/jobs/{id}/content), so it is exactly what the download holds.
//
// Everything is rendered as React text, never as HTML: "**bold**" becomes a
// <strong>, nothing in the document can inject markup.

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { ApiError, sarTranslator } from "@/lib/api";
import type { TranslatorBlock } from "@/types/translator";

const NOTES_HEADING = "الحواشي";

/** "a **b** c" -> ["a ", <strong>b</strong>, " c"]; {PAGE} / {NUMPAGES} -> "#". */
function inline(text: string): ReactNode[] {
  const shown = text.replace(/\{PAGE\}|\{NUMPAGES\}/g, "#");
  const parts: ReactNode[] = [];
  const bold = /\*\*([\s\S]+?)\*\*/g;
  let position = 0;
  let match: RegExpExecArray | null;
  while ((match = bold.exec(shown)) !== null) {
    if (match.index > position) parts.push(...withBreaks(shown.slice(position, match.index), parts.length));
    parts.push(<strong key={`b${parts.length}`}>{withBreaks(match[1], 0)}</strong>);
    position = match.index + match[0].length;
  }
  if (position < shown.length) parts.push(...withBreaks(shown.slice(position), parts.length));
  return parts;
}

/** Text with its line breaks kept. */
function withBreaks(text: string, keyStart: number): ReactNode[] {
  const out: ReactNode[] = [];
  text.split("\n").forEach((line, index) => {
    if (index > 0) out.push(<br key={`br${keyStart}-${index}`} />);
    if (line) out.push(line);
  });
  return out;
}

/** Consecutive list items of one kind become one list. */
type Group =
  | { type: "block"; block: TranslatorBlock }
  | { type: "list"; kind: "bullet" | "number"; items: TranslatorBlock[] };

function groupBody(blocks: TranslatorBlock[]): Group[] {
  const groups: Group[] = [];
  for (const block of blocks) {
    if (block.kind === "list_item") {
      const kind = block.list_kind === "number" ? "number" : "bullet";
      const last = groups[groups.length - 1];
      if (last && last.type === "list" && last.kind === kind) {
        last.items.push(block);
      } else {
        groups.push({ type: "list", kind, items: [block] });
      }
    } else {
      groups.push({ type: "block", block });
    }
  }
  return groups;
}

function BodyBlock({ block }: { block: TranslatorBlock }) {
  if (block.kind === "heading") {
    const level = block.level ?? 1;
    if (level <= 1) return <h2>{inline(block.text)}</h2>;
    if (level === 2) return <h3>{inline(block.text)}</h3>;
    return <h4>{inline(block.text)}</h4>;
  }
  if (block.kind === "table") {
    return (
      <div className="tr-a4-table">
        <table>
          <tbody>
            {(block.rows ?? []).map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} colSpan={block.spans?.[r]?.[c] ?? 1}>{inline(cell)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return <p>{inline(block.text)}</p>;
}

/** The lines of a header, footer or note (tables flattened to one line per row). */
function plainLines(block: TranslatorBlock): string[] {
  if (block.kind === "table") return (block.rows ?? []).map((row) => row.join(" | "));
  return [block.text];
}

export function ArabicPage({ blocks }: { blocks: TranslatorBlock[] }) {
  const body = blocks.filter((b) => b.part === "body");
  const header = blocks.filter((b) => b.part === "header");
  const footer = blocks.filter((b) => b.part === "footer");
  const notes = blocks.filter((b) => b.part === "footnote" || b.part === "endnote");

  return (
    <article className="tr-a4 tr-arabic" dir="rtl" lang="ar" aria-label="Arabic translation">
      {header.length > 0 && (
        <header className="tr-a4-head">
          {header.flatMap(plainLines).map((line, i) => <p key={i}>{inline(line)}</p>)}
        </header>
      )}
      {groupBody(body).map((group, i) =>
        group.type === "list" ? (
          group.kind === "number" ? (
            <ol key={i}>{group.items.map((item) => <li key={item.id} className={(item.level ?? 0) > 0 ? "is-nested" : undefined}>{inline(item.text)}</li>)}</ol>
          ) : (
            <ul key={i}>{group.items.map((item) => <li key={item.id} className={(item.level ?? 0) > 0 ? "is-nested" : undefined}>{inline(item.text)}</li>)}</ul>
          )
        ) : (
          <BodyBlock key={group.block.id || i} block={group.block} />
        ),
      )}
      {notes.length > 0 && (
        <section className="tr-a4-notes">
          <h4>{NOTES_HEADING}</h4>
          {notes.map((note, i) => <p key={note.id || i}>{i + 1}. {inline(plainLines(note).join("\n"))}</p>)}
        </section>
      )}
      {footer.length > 0 && (
        <footer className="tr-a4-foot">
          {footer.flatMap(plainLines).map((line, i) => <p key={i}>{inline(line)}</p>)}
        </footer>
      )}
    </article>
  );
}

/** Loads the Arabic for a finished job and shows it as a page. */
export function TranslatorArabicPreview({ jobId }: { jobId: string }) {
  const [blocks, setBlocks] = useState<TranslatorBlock[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setError(null);
    setBlocks(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    sarTranslator
      .content(jobId)
      .then((result) => { if (!cancelled) setBlocks(result); })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError && err.status < 500
          ? err.message
          : "The Arabic text could not be shown. You can still download the file.");
      });
    return () => { cancelled = true; };
  }, [jobId, attempt]);

  return (
    <div className="tr-desk">
      {error ? (
        <div className="tr-preview-status" role="alert">
          <span>{error}</span>
          <button type="button" className="btn bs bsm" onClick={retry}>Try again</button>
        </div>
      ) : blocks === null ? (
        <div className="tr-preview-status">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading the Arabic text…
        </div>
      ) : (
        <ArabicPage blocks={blocks} />
      )}
    </div>
  );
}
