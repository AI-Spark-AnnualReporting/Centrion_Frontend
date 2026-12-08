// Translator: the document's content as editable boxes, in the order the Word
// file has it. Headings, paragraphs and list items are one text box each;
// a table is a grid of small boxes; the header, footer and notes come last
// under their own titles. Any box can be edited or removed.
//
// Each block is its own memoised component, so typing in one box re-renders
// that box only: a long report has well over a thousand of them.

import { memo, useCallback, type CSSProperties, type Dispatch, type SetStateAction } from "react";
import { X } from "lucide-react";
import type { TranslatorBlock, TranslatorPart } from "@/types/translator";
import { DARK, MUTED, PRIMARY } from "@/pages/compliance/compliance-ui";

const PART_TITLES: Record<TranslatorPart, string> = {
  body: "",
  header: "Page header",
  footer: "Page footer",
  footnote: "Footnotes",
  endnote: "Endnotes",
};
const PART_ORDER: TranslatorPart[] = ["body", "header", "footer", "footnote", "endnote"];

/** Rows a text box needs to show its text without scrolling (roughly). */
function rowsFor(text: string, charactersPerRow: number): number {
  let rows = 0;
  for (const line of text.split("\n")) {
    rows += Math.max(1, Math.ceil(line.length / charactersPerRow));
  }
  return Math.min(Math.max(rows, 1), 30);
}

/** The small grey label above a box: "Heading 2" or "Table". None for a
 *  paragraph or a list item (most of the document - a label on each is
 *  noise); a list item shows a bullet or number mark beside its box instead. */
function kindLabel(block: TranslatorBlock): string {
  if (block.kind === "heading") return `Heading ${block.level ?? 1}`;
  if (block.kind === "table") return "Table";
  return "";
}

// A line that is bold from end to end ("**About the Company**") is shown as
// bold text without the stars, and saved back with them. Bold inside a
// sentence keeps its stars: the box can't show part of its text in bold.
const WHOLE_BOLD = /^\*\*([^*]+)\*\*$/;

function shownText(text: string): { shown: string; bold: boolean } {
  const match = WHOLE_BOLD.exec(text);
  return match ? { shown: match[1], bold: true } : { shown: text, bold: false };
}

function savedText(value: string, bold: boolean): string {
  return bold && value.trim() !== "" ? `**${value}**` : value;
}

// Each box grows with its text (Chrome / Edge); `rows` is the estimate for
// browsers without field-sizing.
const GROW_WITH_TEXT = { fieldSizing: "content" } as CSSProperties;

export function TranslatorContentEditor({
  blocks,
  onChange,
}: {
  blocks: TranslatorBlock[];
  /** The page's state setter: updates use the latest list, so the callbacks
   *  below never change and the memoised rows don't re-render needlessly. */
  onChange: Dispatch<SetStateAction<TranslatorBlock[]>>;
}) {
  const updateBlock = useCallback(
    (id: string, change: Partial<TranslatorBlock>) => {
      onChange((current) => current.map((block) => (block.id === id ? { ...block, ...change } : block)));
    },
    [onChange],
  );
  const removeBlock = useCallback(
    (id: string) => onChange((current) => current.filter((block) => block.id !== id)),
    [onChange],
  );

  if (blocks.length === 0) {
    return (
      <p style={{ fontSize: 12.5, color: MUTED, padding: "18px 0" }}>
        Every part has been removed. Upload the file again to start over.
      </p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {PART_ORDER.map((part) => {
        const partBlocks = blocks.filter((block) => block.part === part);
        if (partBlocks.length === 0) return null;
        return (
          <div key={part} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {PART_TITLES[part] && (
              <div style={{ fontSize: 12, fontWeight: 800, color: DARK, marginTop: 6, borderTop: "1px solid #EEF0F6", paddingTop: 14 }}>
                {PART_TITLES[part]}
              </div>
            )}
            {partBlocks.map((block) => (
              <BlockRow key={block.id} block={block} onUpdate={updateBlock} onRemove={removeBlock} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

const BlockRow = memo(function BlockRow({
  block,
  onUpdate,
  onRemove,
}: {
  block: TranslatorBlock;
  onUpdate: (id: string, change: Partial<TranslatorBlock>) => void;
  onRemove: (id: string) => void;
}) {
  const isHeading = block.kind === "heading";
  const indent = block.kind === "list_item" ? Math.min(block.level ?? 0, 4) * 18 : 0;
  const label = kindLabel(block);
  const { shown, bold } = shownText(block.text);

  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-start", paddingLeft: indent }}>
      {block.kind === "list_item" && (
        <span aria-hidden="true" style={{ width: 14, flexShrink: 0, marginTop: 9, fontSize: 12.5, fontWeight: 700, color: MUTED, textAlign: "right" }}>
          {block.list_kind === "number" ? "#" : "•"}
        </span>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        {label && (
          <div style={{ fontSize: 10, fontWeight: 700, color: MUTED, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 3 }}>
            {label}
          </div>
        )}
        {block.kind === "table" && block.rows ? (
          <TableGrid block={block} onUpdate={onUpdate} />
        ) : (
          <textarea
            aria-label={label || (block.kind === "list_item" ? "List item" : "Paragraph")}
            className="inp"
            dir="auto"
            value={shown}
            rows={rowsFor(shown, isHeading ? 70 : 95)}
            onChange={(event) => onUpdate(block.id, { text: savedText(event.target.value, bold) })}
            style={{
              ...GROW_WITH_TEXT,
              width: "100%",
              resize: "vertical",
              fontSize: isHeading ? 14 : 12.5,
              fontWeight: isHeading || bold ? 800 : 400,
              lineHeight: 1.5,
              color: DARK,
            }}
          />
        )}
      </div>
      <button
        type="button"
        aria-label="Remove this part"
        title="Remove this part"
        onClick={() => onRemove(block.id)}
        style={{
          marginTop: label ? 18 : 4,
          flexShrink: 0,
          width: 26,
          height: 26,
          borderRadius: 6,
          border: "1px solid #E2E4F0",
          background: "#fff",
          color: MUTED,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          cursor: "pointer",
        }}
      >
        <X size={14} />
      </button>
    </div>
  );
});

function TableGrid({
  block,
  onUpdate,
}: {
  block: TranslatorBlock;
  onUpdate: (id: string, change: Partial<TranslatorBlock>) => void;
}) {
  const rows = block.rows ?? [];
  const columnCount = Math.max(1, ...rows.map((row) => row.length));

  function updateCell(rowIndex: number, columnIndex: number, value: string) {
    const next = rows.map((row, r) =>
      r === rowIndex ? row.map((cell, c) => (c === columnIndex ? value : cell)) : row,
    );
    onUpdate(block.id, { rows: next });
  }

  return (
    // Wide tables scroll sideways inside their own box instead of pushing the
    // page wider than the screen.
    <div style={{ overflowX: "auto", border: "1px solid #E2E4F0", borderRadius: 8 }}>
      <table style={{ borderCollapse: "collapse", width: "100%", minWidth: Math.min(columnCount * 140, 1400) }}>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, columnIndex) => {
                const { shown, bold } = shownText(cell);
                return (
                <td
                  key={columnIndex}
                  colSpan={block.spans?.[rowIndex]?.[columnIndex] ?? 1}
                  style={{ border: "1px solid #EEF0F6", padding: 0, verticalAlign: "top" }}
                >
                  <textarea
                    aria-label={`Row ${rowIndex + 1}, column ${columnIndex + 1}`}
                    dir="auto"
                    value={shown}
                    rows={rowsFor(shown, 40)}
                    onChange={(event) => updateCell(rowIndex, columnIndex, savedText(event.target.value, bold))}
                    style={{
                      ...GROW_WITH_TEXT,
                      width: "100%",
                      minWidth: 90,
                      border: "none",
                      outline: "none",
                      resize: "none",
                      padding: "6px 8px",
                      fontSize: 12,
                      lineHeight: 1.45,
                      color: DARK,
                      background: rowIndex === 0 ? "#FAFAFF" : "#fff",
                      fontWeight: rowIndex === 0 || bold ? 700 : 400,
                      caretColor: PRIMARY,
                    }}
                  />
                </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
