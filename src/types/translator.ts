// Translator (Validators -> Translator): a Word document into Arabic.
// Served by the SAR backend, /api/v1/translator/*.
// Plan: Centriton/.claude/plans/document-translator.md

/** Where in the Word file a block sits. */
export type TranslatorPart = "body" | "header" | "footer" | "footnote" | "endnote";

/** What kind of text a block is. */
export type TranslatorBlockKind = "heading" | "paragraph" | "list_item" | "table";

/** One editable piece of the document, as the server read it. */
export interface TranslatorBlock {
  id: string;
  part: TranslatorPart;
  kind: TranslatorBlockKind;
  /** Heading level (1 = biggest) or list depth (0 = top level). */
  level: number | null;
  list_kind: "bullet" | "number" | null;
  /** The words; bold is kept as **...**. Empty for a table. */
  text: string;
  /** A table's cell texts, row by row. */
  rows: string[][] | null;
  /** How many columns each cell covers (merged cells). */
  spans: number[][] | null;
}

/** POST /translator/read */
export interface TranslatorReadResult {
  file_name: string;
  blocks: TranslatorBlock[];
  characters: number;
}

/** GET /translator/jobs/{id} */
export interface TranslatorJob {
  job_id: string;
  status: "running" | "completed" | "failed";
  /** preparing | translating | writing, while running. */
  stage: string | null;
  done: number;
  total: number;
  error: string | null;
  /** The Arabic file's name, e.g. "Report - Arabic.docx". */
  file_name: string;
}
