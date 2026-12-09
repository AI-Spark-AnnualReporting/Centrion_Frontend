import type { BrandColors } from "@/types/brand";

// ─────────────────────────── Confirm Context ───────────────────────────
// The confirm-context Q/A answers, collected on the quarterly setup form and
// persisted (before processing) via PATCH .../context. company_type is
// pre-selected from a detected value (derived from the company's sector) and can
// be overridden; reporting_basis + voices are chosen manually.
export type CompanyType = "bank" | "non_bank";
export type Voice = "ceo" | "chairman" | "cfo";
// The "What should this quarter be compared against?" question — single choice.
// yoy = same quarter last year; qoq = the immediately prior quarter; both = both.
export type Comparison = "yoy" | "qoq" | "both";
// Prose style of the narrative — the "Report tone" question. Default:
// formal_corporate.
export type ReportTone =
  | "formal_corporate"
  | "investor_focused"
  | "data_driven"
  | "executive_summary"
  | "compliance_focused"
  | "strategic_visionary"
  | "simple_direct";

// GET .../{companyId}/quarterly/detect-company-type — company-scoped detection
// (no reportId; runs at form time). The backend derives the company type from
// the company's sector so the setup form can pre-select the pill + show a
// DETECTED badge. NOT part of the creation flow — purely a UI hint.
// Where a quarterly report's figures come from, and who decides what each one is
// called. Absent on reports created before the custom lane — those read as 'system'.
//   system → mapped onto the standard metric catalogue, printed into our sections
//   custom → the user's own lines, into a section they picked per upload
//   user   → the user's own lines, into sections taken from their files' own tables
export type MetricsMode = 'system' | 'custom' | 'user';

export interface DetectCompanyTypeResponse {
  detected_company_type: CompanyType | null;
}

// PATCH body — kept for a later edit-context screen. At creation the same fields
// ride in the single generate call instead (see GenerateQuarterlyBody). ceo is
// always included even though its pill is locked on.
export interface QuarterlyContextPatch {
  company_type: CompanyType;
  voices: Voice[];
  report_tone: ReportTone;
}

// PATCH response.
export interface QuarterlyContextSaveResponse {
  report_id: string;
  generation_config: Record<string, unknown>;
}

// ─────────────────────────────── Coverage ──────────────────────────────
export interface CoverageDriver {
  text: string;
  quote: string | null;
  page: number | null;
  source: "extracted" | "user_provided";
}

// One provenance entry for a value — where the figure was read from. Both
// fields can be null for figures read from a plain table (no captured snippet).
export interface CoverageSource {
  page: number | null;
  quote: string | null;
}

// A single extracted figure (one period) under a metric. Each value carries its
// own driver status: when "found", render `drivers`; when "missing", render the
// "Reason not found" panel with `sources`.
export interface CoverageValue {
  figure_id: string;
  display: string;
  driver_status: "missing" | "found";
  sources: CoverageSource[];
  drivers: CoverageDriver[];
}

// Figures grouped by metric. One row per metric, with `values` nested beneath.
export interface CoverageMetric {
  metric: string;
  label: string;
  statement: string;
  code: string;
  values: CoverageValue[];
}

export interface CoverageSummary {
  figures_extracted: number;
  // Optional — not always present in the coverage payload.
  documents_count?: number;
  reason_linked: number;
  reason_missing: number;
  driver_coverage_pct: number;
}

export interface QuarterlyCoverageResponse {
  report_id: string;
  company_id: string;
  period_label?: string;
  summary: CoverageSummary;
  metrics: CoverageMetric[];
}

export interface GapItem {
  figure_id: string;
  code: string;
  metric: string;
  label: string;
  statement: string;
  current_value: number;
  current_display: string;
  prior_value: number | null;
  prior_display: string | null;
  change_pct: number | null;
  change_direction: "up" | "down" | null;
  change_display?: string | null;
  question: string;
  placeholder: string;
  answered: boolean;
  current_answer: string | null;
}

export interface GapsResponse {
  report_id: string;
  company_id: string;
  content_language?: 'english' | 'arabic';
  period_label: string;
  prior_period_label: string;
  total_gaps: number;
  answered_count: number;
  gaps: GapItem[];
}

// ─── Extraction review (step 2) ─────────────────────────────────────────────
// Extraction reports what a document SAYS; a separate mapping pass decides which
// of our metrics each line IS, with a 0-100 confidence. Exact matches and anything
// at 95+ are already stored. The uncertain middle band (50-94) is listed in
// `pending` — nothing there reaches the report until the user answers.
export interface ExtractionReviewFigure {
  id: string;
  metric_key: string | null;
  // What WE call it.
  metric_label: string | null;
  // What the DOCUMENT called it. The pair is the whole question being asked.
  source_label: string | null;
  statement: string | null;
  period: string | null;
  value: number | null;
  value_display: string | null;
  unit: string | null;
  // 0-100 mapping confidence. Always 100 for a confirmed row (it is already in
  // the report). NOT the same as extraction confidence — this is "is this the
  // right metric", not "did we read the number correctly".
  confidence: number | null;
  source: string | null;
  // Where the line sat: which file, which sheet, and its position in the file.
  // The review screen groups on the first two and orders on the third — and
  // (document_id, source_page) is the row's identity, so "Total" on two sheets
  // stays two rows instead of collapsing into one.
  source_page: number | null;
  document_id?: string | null;
  source_table?: string | null;
}

// One (file, sheet) that carries lines the user has to file. `guessed_section` is
// derived from the metrics that DID match on that sheet, and is null when the
// sheet matched nothing — an empty picker that blocks Continue beats a confident
// wrong guess filed silently.
export interface ExtractionReviewSource {
  document_id: string | null;
  source_table: string | null;
  filename: string;
  guessed_section: string | null;
}

export interface ExtractionReviewResponse {
  report_id: string;
  company_id: string;
  run_id: string | null;
  awaiting_review: boolean;
  confirmed: ExtractionReviewFigure[];
  pending: ExtractionReviewFigure[];
  summary: {
    confirmed_count: number;
    pending_count: number;
    // Lines we read but could not place. Shown so "we read 120 and used 40" is
    // visible rather than silent.
    discarded_count: number;
  };
  // Where a figure can be placed when the user says "no, that's our own line".
  // Sent with the figures so the screen needs no second request.
  metric_sections?: MetricSectionGroup[];
  // One entry per (file, sheet) with pending lines: the filename to head the
  // group, and the section guess to pre-fill its rows.
  sources?: ExtractionReviewSource[];
  // Present (and 'custom') on a Custom-metrics report, where this screen is a
  // different thing entirely: nothing to confirm, because the user already chose
  // each figure's section by choosing which file to upload to it. `sections` holds
  // the lines to tidy; `confirmed`/`pending` are always empty.
  metrics_mode?: MetricsMode;
  editable?: boolean;
  sections?: CustomExtractionSection[];
  // User mode only: one record per table found, extracted or not, plus the quarter
  // we were looking for. `summary` carries the extra counts alongside its own.
  tables?: UserExtractionTable[];
  period?: string | null;
  // A pipeline is writing figures right now — the screen picks a re-upload back up
  // after a reload rather than showing a half-ingested report as finished.
  ingest_running?: boolean;
  ingest_run_id?: string | null;
  // What the report already uses, to pre-fill the "upload more files" dialog. The
  // dialog's own pickers describe the NEW FILE and never write these back:
  // financial_scale is the scale the whole report is printed in.
  financial_currency?: string | null;
  financial_scale?: string | null;
}

// ─── Custom-mode extraction (rename / delete, no yes-no) ────────────────────
export interface CustomExtractionRow {
  id: string;
  label: string | null;
  value: number | null;
  value_display: string | null;
  unit: string | null;
  // The tab of the workbook this line came from, when there was more than one.
  sheet: string | null;
  // Where the line sat in its own table: the heading above it, the column it was read
  // from, and which table when the sheet held several. Null for every flat, ungrouped
  // line and for everything the other lanes write.
  group?: string | null;
  column?: string | null;
  table?: string | null;
  // User lane: the stored unit parts, and the question to ask when the unit was a
  // guess (null when the backend is sure).
  currency?: string | null;
  scale?: string | null;
  unit_raw?: string | null;
  question?: UnitQuestion | null;
}

// ─── Confirming a unit the backend guessed (user lane) ──────────────────────
export type UnitKind = 'money' | 'per_share' | 'percent' | 'ratio' | 'count' | 'other';

// One answer, in the shape POST .../figure-units takes. `ids` lists every figure
// the answer applies to — one row, or all of a table's questioned rows.
export interface UnitAnswer {
  ids: string[];
  kind: UnitKind;
  currency?: string;
  scale?: string;
  text?: string;
}

export interface UnitQuestion {
  reason_code: 'label' | 'odd_name' | 'small_value' | 'scale_conflict' | string;
  reason: string;
  guess: Omit<UnitAnswer, 'ids'>;
}

export interface CustomExtractionSection {
  section_code: string;
  title: string;
  is_custom: boolean;
  rows: CustomExtractionRow[];
}

// ─── User-mode extraction (read-only: one record per TABLE found) ───────────
// The rows are the same CustomExtractionSection shape; this is the part the custom
// payload cannot carry, because a table that produced NOTHING leaves no figure row
// to infer it from — and in this lane that is a missing section.
export interface UserExtractionTable {
  file: string;
  table: string;
  status: 'extracted' | 'skipped';
  // A sentence, not a code — it is read by a person.
  reason: string | null;
  rows: number;
  section_code: string | null;
  section_title: string | null;
  currency: string | null;
  scale: string | null;
  header_row: number | null;
  label_col: number | null;
  value_col: number | null;
  value_col_header: string | null;
  // How we knew this was the report's quarter: a column named it, a heading above
  // the table named it, or nothing did and we assumed.
  period_source: 'column' | 'declared' | 'assumed' | null;
  // Other tables merged into the same section as this one.
  grouped_with: string[];
  // 'matrix' = the source printed it as a grid (line items down, categories across),
  // so `rows` counts CELLS rather than lines.
  shape?: 'flat' | 'matrix';
  column_count?: number;
  // The headings found inside the table ("Cost", "Accumulated depreciation").
  groups?: string[];
  // Which upload this came from. (file, table) alone is not unique — "keep both"
  // legitimately reads one file twice into different sections — so these are what
  // make a stable key, and what lets the screen say which tables just arrived.
  run_id?: string;
  uploaded_at?: string;
  upload_index?: number;
}

export interface UserExtractionSummary {
  file_count: number;
  table_count: number;
  extracted_count: number;
  skipped_count: number;
  section_count: number;
  assumed_count: number;
  confirmed_count: number;
  // Figures whose unit still needs the user's confirmation; the outline cannot be
  // locked until this is 0.
  unconfirmed_count?: number;
  // How many separate uploads fed this report.
  upload_count: number;
}

// One edit per row: a new label, or gone. Renaming is not cosmetic — the
// cross-quarter comparison matches custom rows by (section, label).
export interface CustomFigureEdit {
  id: string;
  label?: string;
  deleted?: boolean;
}

export interface MetricSectionGroup {
  group: string;
  sections: { section_code: string; title: string }[];
}

export type MetricUnitType = 'currency' | 'percent' | 'count';

// keep    — file this line: add it to the company's catalogue under `label` and put
//           the figure in this report's `section_code`.
// exclude — leave it out, and stop asking about this wording in future quarters.
//
// `accept`, `create` and `ignore` were the previous vocabulary, from when the
// server proposed a metric and the user agreed or not. The server still honours
// them so a browser holding the old bundle can answer a report parked before this
// shipped; nothing here emits them.
export type ExtractionReviewAction = 'keep' | 'exclude';

export interface ExtractionReviewDecision {
  id: string;
  action: ExtractionReviewAction;
  // Required for `keep` only. `label` is what the user chose to call the line —
  // the document's own wording is kept server-side as a synonym, so renaming it
  // does not opt the line out of matching next quarter.
  label?: string;
  section_code?: string;
  unit_type?: MetricUnitType;
}

// A wording the company told us to stop asking about. One entry per distinct
// label however many quarters it was excluded in — it is one thing to undo.
export interface ExclusionEntry {
  source_label: string;
  excluded_at: string | null;
}

export interface ExclusionsResponse {
  company_id: string;
  exclusions: ExclusionEntry[];
}

export interface ExtractionReviewResult {
  report_id: string;
  accepted: number;
  created: number;
  ignored: number;
  rejected: number;
  next: string;
}

// ─── Financial Data (Custom mode only, the step before Extraction) ──────────
// Custom mode takes one statement per section, so the section a figure belongs to
// is decided by which upload field it went into — not by a model reading the label.

export interface FinancialSectionUpload {
  document_id: string | null;
  filename: string;
  row_count: number;
  currency: string;
  // Parser token: 'actual' | 'thousand' | 'million' | 'billion' (singular).
  scale: string;
  // How the scale was decided — 'user_section' (the user said so), 'units_llm' /
  // 'units_text' (the file said so), 'prior', 'llm_fallback', or 'default' (a
  // guess). Surfaced so a guess is visible rather than silent.
  scale_source: string;
  uploaded_at: string;
}

export interface FinancialSection {
  section_code: string;
  title: string;
  section_group: string;
  // A section this company created, rather than one of ours.
  is_custom: boolean;
  included: boolean;
  file: FinancialSectionUpload | null;
}

export interface FinancialsResponse {
  report_id: string;
  company_id: string;
  period: string | null;
  currency: string;
  // UI vocabulary ('millions'), not the parser token — this is what every figure
  // in the report is printed in.
  scale: string;
  sections: FinancialSection[];
  can_continue: boolean;
  // Titles of sections still ticked with no file. Named, not counted, so the user
  // doesn't have to hunt for them.
  blocking: string[];
}

// ─── "Is this how we should read your file?" ────────────────────────────────
// A confident read is stored straight away. When it isn't obvious which table or
// which columns to use, NOTHING is written and this comes back instead — the user
// answers, and the same file is re-sent with their answer attached.

export interface SheetColumn {
  index: number;
  name: string;
}

export interface SheetTable {
  // "<sheet index>:<table index>" — opaque, sent back as-is.
  key: string;
  sheet: string;
  columns: SheetColumn[];
  header_row: number;
  label_col: number;
  value_col: number;
  row_count: number;
  preview: { label: string; value: number }[];
  // Rows the header could plausibly be, for the picker — a merged banner often
  // sits above the real header.
  header_options: number[];
}

export interface FinancialsConfirmation {
  needs_confirmation: true;
  section_code: string;
  section_title: string;
  filename: string;
  // Plain sentences explaining why we stopped, shown at the top of the dialog.
  reasons: string[];
  tables: SheetTable[];
  currency: string;
  scale: string;
}

// What the user chose in the dialog, sent back with the same file.
export interface SheetStructureChoice {
  table_key: string;
  header_row: number;
  label_col: number;
  value_col: number;
}

export function needsConfirmation(
  res: FinancialsResponse | FinancialsConfirmation,
): res is FinancialsConfirmation {
  return (res as FinancialsConfirmation).needs_confirmation === true;
}

export interface FinancialsCompleteResult {
  report_id: string;
  sections: FinancialSection[];
  next: string;
}

// ─── Outline (step 6) ───────────────────────────────────────────────────────
// The report's section catalogue: mandatory sections locked at the top, optional
// ones the user ticks + drag-reorders. Each section carries a "feeder" telling
// the user where its content comes from. The outline reflects the confirm-context
// Q/A (company_type + voices). See PUT/lock endpoints in `quarterlyReports`.
export type FeederStatus = 'ready' | 'template' | 'external' | 'needs_input';

// Where a section's content comes from — the key per-section signal.
export interface OutlineFeeder {
  status: FeederStatus;
  document_id: string | null;
  document_name?: string;
  message: string;
}

export interface OutlineSection {
  section_code: string;
  // The name shown everywhere — the user's rename for this report when they made
  // one, otherwise the blueprint's own title.
  title: string;
  // The blueprint title, so the row can offer "Reset" back to it. Equal to `title`
  // when the section has not been renamed; null for a catalogue-drift row.
  title_original?: string | null;
  part_label: string;
  requirement: 'required' | 'optional';
  included: boolean;
  // System's data-driven suggestion: true when we have source data for the section
  // (feeder ready) or it's a chosen voice. Drives the "Recommended" quick-select.
  recommended: boolean;
  // Per-section lock: a required section can't be unticked. Distinct from the
  // whole-outline freeze on OutlineResponse.locked.
  locked: boolean;
  source_type: string;
  mode: string;
  display_order?: number;
  feeder: OutlineFeeder;
  // True when this section's produced data duplicates an earlier section's — the
  // Preview hides these (keep the first, hide the rest). Computed server-side.
  hidden_duplicate?: boolean;
  // User-metrics mode: a blueprint TABLE section, which in this lane is a slot
  // nothing will ever fill — the sections come from the user's own workbook. Folded
  // behind "Show N hidden" rather than removed: it keeps its place in the list and
  // in the save payload, and one click brings it back.
  hidden_default?: boolean;
  // Custom mode only: a financial section the user unticked on the Financial Data
  // step. Shown here but not re-tickable — that decision has one home, and the
  // section has no figures to render anyway. The backend rejects re-including it.
  financials_excluded?: boolean;
}

export interface OutlineResponse {
  report_id: string;
  company_id: string;
  total_catalogue?: number;
  // Which lane built this report. Drives the step indicator (Custom has an extra
  // Financial Data step) and the greyed-out financial sections.
  metrics_mode?: MetricsMode;
  // Whole-outline freeze — true once the outline is locked (read-only).
  locked?: boolean;
  // True while the ingest worker is still writing figures. Until it flips false a
  // section's feeder is a snapshot of a moving target: "needs_input" may just mean
  // "not extracted yet". The page polls on this and freezes edits while it's true.
  ingest_running?: boolean;
  ingest_run_id?: string | null;
  // User lane: figures whose unit still needs confirming on the Extraction step.
  // The backend refuses the lock (412) until this is 0.
  unconfirmed_units?: number;
  sections: OutlineSection[];
}

// PUT body — only the mutable fields per section.
export interface OutlineSavePayload {
  sections: Array<{
    section_code: string;
    included: boolean;
    display_order: number;
  }>;
}

// POST /outline/lock response.
export interface OutlineLockResponse {
  report_id: string;
  locked: boolean;
}

// ─── Produced sections (step 7 — Part 5 Preview) ────────────────────────────
// The section-by-section produced content shown on the Preview screen. Derived
// from the locked OutlineSection (section_code/title/order/source_type/mode/
// feeder) plus a production lifecycle (status + rendered content).
//
// `content` is keyed by `mode`:
//   - mode 'table' | 'kpi'  → a JSON string; parse and render a real table/block.
//   - mode 'generate'       → analytical prose text.
//   - mode 'template'       → filled boilerplate text.
//   - mode 'attach'         → a PDF embedded verbatim (e.g. auditor_report) —
//                             saved one-step via /attach, never /extract or /upload.
//   - null                  → not produced yet.
// quarterly_report_sections.status, as the DB's own CHECK constraint defines it.
// This used to read "pending" | "drafting" | "done", and "done" is a value the
// backend has never sent — which is why sectionState() had to cast to string to
// compare against "needs_input". A type that lies about the values it holds hides
// exactly the comparison you most want checked.
export type SectionStatus =
  | "pending"      // in the outline, not produced yet
  | "drafting"     // being produced right now
  | "locked"
  | "produced"
  | "needs_input"  // produced, and it needs something from the user
  | "empty";       // produced, and there was nothing to put in it

export interface ProducedSection {
  section_code: string;
  title: string;
  display_order: number;
  source_type: string;
  mode: string;
  status: SectionStatus;
  content: string | null;
  feeder_status: FeederStatus;
  // Carried through so needs_input sections can show what they require.
  message?: string;
  // Producer's explanation when status is needs_input/empty (e.g. "No relevant
  // information found in the uploaded documents …"). The Preview surfaces this so
  // the user knows why a Save left the section still empty.
  error?: string;
  // False when re-producing yields nothing fresh (Template/External, or content
  // the user supplied verbatim) — the Preview hides Regenerate. Undefined = show.
  regeneratable?: boolean;
  // The Analyse button's last result, replayed by GET .../sections/{code} so it
  // survives a reload. Null/absent for a section never analysed.
  analysis?: SectionAnalysis | null;
}

// POST .../sections/{code}/analyse — the commentary printed under a section's
// table(s). Part of the report: stored on quarterly_report_sections.analysis and
// rendered by both exporters.
export interface SectionAnalysis {
  section_code?: string;
  text: string;
  generated_at: string;
  model: string | null;
  // Covers the table, the model, the prompt text, the tone and the language — so a
  // stored analysis whose fingerprint no longer matches was written about
  // different numbers, or in a different voice.
  fingerprint: string | null;
  warnings?: string[];
  line_count?: number;
  cached?: boolean;
  // True once a human has rewritten the prose, so it is never attributed to the
  // model afterwards and a later Analyse click cannot overwrite it from cache.
  edited?: boolean;
  edited_at?: string | null;
}

// GET/POST .../sections/{code}, .../sections/{code}/produce, .../sections/{code}/refine.
// The backend returns the section object either at the top level or wrapped as
// { section }. The api layer normalises both via unwrapProducedSection. Note the
// producer response omits feeder_status/title/display_order — those are carried
// from the locked outline seed and preserved on merge.
export type ProducedSectionResponse = ProducedSection | { section: ProducedSection };

// POST .../produce — async 202 handle, driven by usePipelinePoll.
export interface ProduceAllHandle {
  run_id: string;
  poll_url: string;
}

// ─── Preview (step 6) ─────────────────────────────────────────────────────────
// The AI-composed quarterly report. The backend generates it synchronously and
// persists it; the page reads it back and supports per-sentence inline edits.
// See "Frontend Brief — Quarterly Report Preview Step".

export type ChangeDirection = "up" | "down" | "flat" | null;

export interface PreviewHeader {
  company_name: string;
  title: string; // page H1, e.g. "aramco — Q3 2025 Quarterly Report"
  period_label: string;
  prior_period_label: string | null;
  subtitle: string; // grey line under the H1
  prepared_on: string;
}

// Left-sidebar driver tallies.
export interface PreviewDriverSummary {
  from_docs: number;
  user_added: number;
  flagged_no_reason: number;
}

// One editable sentence in a narrative section. `id`/`section_id` are opaque,
// stable keys — pass them straight back to the PATCH endpoint, never build them.
export interface PreviewSentence {
  id: string;
  text: string;
  figure_codes: string[]; // metric codes this sentence draws from
  source_label: string | null; // the chip under the sentence
  edited: boolean;
}

export interface PreviewTableRow {
  code: string;
  label: string;
  current_display: string; // pre-formatted by the backend — print verbatim
  prior_display: string | null;
  change_pct: number | null;
  change_direction: ChangeDirection;
}

export interface PreviewTable {
  statement: string;
  title: string;
  rows: PreviewTableRow[];
}

interface PreviewSectionBase {
  id: string; // stable; PATCH section_id
  number: number; // sidebar badge (zero-pad to 2 digits for display)
  title: string;
}

// Editable prose section.
export interface PreviewNarrativeSection extends PreviewSectionBase {
  type: "narrative";
  // "bullets" → render sentences as list items; "prose" (default) → paragraphs.
  display?: "bullets" | "prose";
  sentences: PreviewSentence[];
}

// Read-only tables section (always-present financial_tables).
export interface PreviewTablesSection extends PreviewSectionBase {
  type: "tables";
  tables: PreviewTable[];
}

export type PreviewSection = PreviewNarrativeSection | PreviewTablesSection;

// A generated report (returned by POST generate, and by GET once generated).
export interface QuarterlyPreviewReport {
  report_id: string;
  company_id: string;
  generated: true;
  word_count: number;
  header: PreviewHeader;
  driver_summary: PreviewDriverSummary;
  sections: PreviewSection[];
}

// GET before the report has ever been generated.
export interface PreviewNotGenerated {
  generated: false;
  sections: null;
}

// GET returns either shape; discriminate on `generated`.
export type QuarterlyPreviewResponse = QuarterlyPreviewReport | PreviewNotGenerated;

// PATCH /preview/sentence response.
export interface PreviewSentenceUpdateResponse {
  sentence: PreviewSentence;
  word_count: number;
}

// ─── Chat agent (Preview step 6) ─────────────────────────────────────────────

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface ChatHistoryResponse {
  conversation_id: string;
  report_id: string;
  messages: ChatMessage[];
}

export type ChatEventType = 'token' | 'tool_start' | 'tool_end' | 'error' | 'done';

export interface ChatStreamEvent {
  type: ChatEventType;
  content?: string;
  name?: string;
  args?: Record<string, unknown>;
  message?: string;
  /** "exhausted" on an error frame when the OpenAI account is out of credit. */
  ai_credits?: string;
}

// ─── Cover template picker (Part 6) ──────────────────────────────────────────
// The cover section's design + brand color. Colors apply to accents/headings
// only; body text stays dark. Persisted via PATCH .../cover-template.
export interface CoverTemplate {
  id?: string;
  key: string;
  name: string;
  description?: string;
  preview_image_url?: string | null; // when absent, CoverRenderer draws a mini-preview
  layout?: Record<string, unknown>;
  is_default?: boolean;
}

// ColorPalette + BrandColors moved to types/brand.ts — the onboarding Brand step
// collects the same shape and shouldn't have to import from quarterly. Re-exported
// so existing `from '@/types/quarterly'` imports keep working.
export type { ColorPalette, BrandColors } from "@/types/brand";

// PATCH body.
export interface CoverSelectionPayload {
  cover_template_key: string;
  brand: BrandColors;
  // Optional per-report typography override. Absent = the picked
  // layout's blueprint defaults apply at render time. When present,
  // the backend validates against report_typography.FAMILIES /
  // WEIGHTS / BODY_LINE_HEIGHTS — every value here must be inside
  // TYPOGRAPHY_ALLOWLISTS below.
  typography?: Typography;
}

// GET .../cover-templates — the catalogue. `selected` is optional (if the
// backend echoes the saved selection); otherwise the `is_default` template seeds
// the initial design.
export interface CoverTemplatesResponse {
  cover_templates: CoverTemplate[];
  total?: number;
  selected?: CoverSelectionPayload | null;
  // What the company saved on the Brand Identity page. Seeds the modal on a
  // report that has never been styled, and is what its Reset link goes back to.
  // Every field can be null — a company that has set nothing.
  company_default?: CompanyDesignDefault | null;
}

export interface CompanyDesignDefault {
  cover_template_key: string | null;
  // Always resolved to real hex by the backend, so a swatch always has
  // something to render even when the company never picked colours.
  brand: BrandColors;
  typography: Typography | null;
}

// GET .../color-palettes
export interface ColorPalettesResponse {
  color_palettes: ColorPalette[];
  total?: number;
}

// PATCH .../cover-template response (echoes the saved selection).
export interface CoverSelectionResponse {
  cover_template_key: string;
  brand: BrandColors;
  typography?: Typography;
  // The company's saved default from the Brand Identity page — returned by the
  // earnings and board reads so their pickers can seed from it and point Reset
  // at it, exactly as quarterly does off GET .../cover-templates.
  company_default?: CompanyDesignDefault | null;
}

// ─── Typography ──────────────────────────────────────────────────────────────
// Per-role choice for the Report Design modal. Values match the backend
// allowlists in report_typography.py verbatim — the modal enforces them
// client-side so a valid submission always passes the API's 422 check.

export type TypographyFamily =
  | "DejaVu Sans"
  | "Inter"
  | "IBM Plex Sans"
  | "Lato"
  | "Source Serif 4"
  | "Merriweather"
  | "Libre Baskerville";

export type TypographyWeight = 400 | 700;

// Subheading-only options. These style the headings the engine writes
// INSIDE a section's body (h3/h4) — not the section title, which is the
// `heading` role. All four are optional: a role object saved before they
// existed reads as the defaults below, which reproduce exactly how those
// headings render today.
export type SubheadingNumbering = "numbered" | "plain";
export type SubheadingCase = "normal" | "upper";
export type SubheadingSpacing = "tight" | "normal" | "loose";
export type SubheadingColor = "body" | "brand";

export interface TypographyRole {
  family: TypographyFamily;
  size: number;   // px, step 0.5, clamped to the per-role range
  weight: TypographyWeight;
  // Subheading role only — ignored on heading/body.
  numbering?: SubheadingNumbering;  // "plain" drops the "N.M " prefix
  case?: SubheadingCase;            // "upper" → text-transform: uppercase
  spacing?: SubheadingSpacing;      // margin above/below, see SUBHEADING_SPACING_PX
  color?: SubheadingColor;          // "brand" → the report's primary
}

// What a missing subheading option means. Read every one of these four
// through this map rather than through `undefined` — comparing a stored
// role against a blueprint that DOES carry them is what decides the
// modal's "Customised" pill.
export const SUBHEADING_DEFAULTS = {
  numbering: "numbered",
  case: "normal",
  spacing: "normal",
  color: "body",
} as const satisfies Required<Pick<TypographyRole, "numbering" | "case" | "spacing" | "color">>;

// Margin above/below an h3, in px, per spacing option. `normal` is the
// 14/6 the templates have always used; the other two step either side.
export const SUBHEADING_SPACING_PX: Record<SubheadingSpacing, { above: number; below: number }> = {
  tight:  { above: 8,  below: 4 },
  normal: { above: 14, below: 6 },
  loose:  { above: 22, below: 10 },
};

// Body deliberately keeps the same shape as heading/subheading — line
// height is NOT user-controlled (always renders at 1.5). Any older
// report payload that includes body.line_height is ignored at render
// time; the field is accepted for backwards compat by the backend
// validator but no longer part of the type or the modal.
export interface Typography {
  heading: TypographyRole;
  subheading: TypographyRole;
  body: TypographyRole;
}

// Client-side allowlists — mirror report_typography.FAMILIES /
// _SIZE_RANGES / WEIGHTS. Any change here must be mirrored server-side
// (and, for the family list, in the container's installed fonts and in
// report-fonts.css @font-face names).
export const TYPOGRAPHY_ALLOWLISTS = {
  families: [
    "DejaVu Sans",
    "Inter",
    "IBM Plex Sans",
    "Lato",
    "Source Serif 4",
    "Merriweather",
    "Libre Baskerville",
  ] as const satisfies readonly TypographyFamily[],
  sizeRanges: {
    heading:    { min: 14, max: 22, step: 0.5 },
    subheading: { min: 11, max: 14, step: 0.5 },
    body:       { min: 10, max: 12, step: 0.5 },
  },
  weights: [400, 700] as const satisfies readonly TypographyWeight[],
  // Subheading-only option lists — mirror report_typography's
  // _SUBHEADING_NUMBERING / _CASE / _SPACING / _COLOR.
  subheadingNumbering: ["numbered", "plain"] as const satisfies readonly SubheadingNumbering[],
  subheadingCase: ["normal", "upper"] as const satisfies readonly SubheadingCase[],
  subheadingSpacing: ["tight", "normal", "loose"] as const satisfies readonly SubheadingSpacing[],
  subheadingColor: ["body", "brand"] as const satisfies readonly SubheadingColor[],
};

// Per-layout recommended defaults — the modal reads these to seed the
// typography section when the user hasn't customised, to power the
// "Reset" link, and to detect "Customised" (any field differs from the
// picked layout's defaults). The picked layout's blueprint on the
// backend (quarterly_cover_templates.layout.typography) is authoritative
// once available on the CoverTemplate; these values match the migration
// that seeds it. Kept as a constant so a modal that opens BEFORE the
// catalogue arrives can still render sensible defaults.
export const LAYOUT_TYPOGRAPHY_DEFAULTS: Record<string, Typography> = {
  // All defaults are inside the tightened size ranges above; body sizes
  // stay whole numbers so the stepper's default position looks clean.
  classic: {
    heading:    { family: "Libre Baskerville", size: 16, weight: 700 },
    subheading: {
      family: "Libre Baskerville", size: 12, weight: 700,
      numbering: "numbered", case: "normal", spacing: "normal", color: "body",
    },
    body:       { family: "Source Serif 4",    size: 11, weight: 400 },
  },
  minimal: {
    heading:    { family: "Inter", size: 16, weight: 400 },
    subheading: {
      family: "Inter", size: 11, weight: 700,
      numbering: "numbered", case: "normal", spacing: "normal", color: "body",
    },
    body:       { family: "Lato",  size: 11, weight: 400 },
  },
  bold: {
    heading:    { family: "Inter", size: 18, weight: 700 },
    subheading: {
      family: "Inter", size: 12, weight: 700,
      numbering: "numbered", case: "normal", spacing: "normal", color: "body",
    },
    body:       { family: "Inter", size: 11, weight: 400 },
  },
  branded: {
    heading:    { family: "Inter", size: 18, weight: 700 },
    subheading: {
      family: "Inter", size: 12, weight: 700,
      numbering: "numbered", case: "normal", spacing: "normal", color: "body",
    },
    body:       { family: "Inter", size: 11, weight: 400 },
  },
};

// The layout the modal falls back to when a template key is unknown or
// no layout has been picked yet — matches the existing MiniCover.variantFor
// collapse rule (classic/bold/minimal + hidden branded).
export const DEFAULT_LAYOUT_KEY = "classic";

// ─── Assembled Report (Part 7) ───────────────────────────────────────────────
// GET .../assemble — the full report: cover + produced sections in display_order
// (needs_input/empty sections are excluded server-side). PATCH .../sections/{code}
// /content saves inline edits (prose or JSON-stringified table content).
export interface AssembledSection {
  section_code: string;
  title: string;
  display_order: number;
  source_type?: string;
  mode: string; // table | kpi | generate | template | attach
  content: string | null; // same keying as ProducedSection.content
  // The Analyse button's commentary, printed under this section's table(s). Part of
  // the report — the exporters render it from the same field.
  analysis?: SectionAnalysis | null;
}

export interface AssembledReportResponse {
  report_id: string;
  company_id: string;
  // Real company + period for the cover. Reuse PreviewHeader shape.
  header?: PreviewHeader | null;
  // The chosen cover design + brand (drives CoverRenderer + the brand CSS vars).
  cover?: CoverSelectionPayload | null;
  brand?: BrandColors | null; // some backends put brand at top level
  sections: AssembledSection[];
  // Approval/lock status — exact backend field name unconfirmed (no OpenAPI
  // entry yet), so every likely shape is read defensively (see
  // readApprovalStatus in AssembledReportPage.tsx). Once approved, the report
  // is read-only and Export becomes available.
  status?: string;
  approved?: boolean;
  is_approved?: boolean;
  is_locked?: boolean;
  locked?: boolean;
  approved_at?: string | null;
  approvedAt?: string | null;
  locked_at?: string | null;
  // Which lane built this report — for the step indicator, which has an extra
  // Financial Data step in Custom mode.
  metrics_mode?: MetricsMode;
}

// POST .../quarterly/{reportId}/approve response — approve & lock the
// assembled report. Shape unconfirmed; mirrors the same defensive fields as
// AssembledReportResponse above.
export interface ApproveReportResponse {
  status?: string;
  approved?: boolean;
  is_approved?: boolean;
  is_locked?: boolean;
  locked?: boolean;
  approved_at?: string | null;
  approvedAt?: string | null;
  locked_at?: string | null;
}

// PATCH .../sections/{code}/content — inline edits.
export interface SaveSectionContentPayload {
  content: string;
}
export interface SaveSectionContentResponse {
  section: ProducedSection;
}

// POST .../sections/{code}/extract — extract-ONLY: the backend parses the uploaded
// document to plain text and returns it WITHOUT producing/saving the section, so
// the user can review/edit the text before saving it as the section content.
// The backend returns the text under `text`; `extracted_text` is kept as a
// defensive fallback for older/alternate shapes.
export interface SectionExtractResponse {
  section_code?: string;
  text?: string;
  extracted_text?: string;
}

// ── Client review ("send to client for approval") ────────────────────────────
// Backend: Centriton routes/quarterly_client_review.py
// Plan: Centriton/.claude/plans/quarterly-client-approval-flow.md

export type ClientReviewStatus = 'pending' | 'approved' | 'changes_requested';

export interface ClientReviewComment {
  id: string;
  /** null = a comment on the whole report. */
  section_code: string | null;
  text: string;
  created_at: string;
}

export interface ClientReviewVersion {
  version_no: number;
  status: ClientReviewStatus;
  client_email: string;
  shared_at: string | null;
  viewed_at: string | null;
  decided_at: string | null;
  email_status: string | null;
  client_note: string | null;
  comments: ClientReviewComment[];
}

export interface ClientReviewCurrent extends ClientReviewVersion {
  message: string | null;
  resend_count: number;
  resends_left: number;
  next_resend_at: string | null;
  resend_blocker: string | null;
  /** Spark staff only, and only while the client has it. */
  link: string | null;
}

export interface ClientReviewState {
  report_id: string;
  // "arabic" for the Arabic edition's own review (Create Arabic).
  language?: 'english' | 'arabic';
  report_status: string | null;
  sent: boolean;
  with_client: boolean;
  can_edit: boolean;
  can_send: boolean;
  send_blocker: string | null;
  next_version_no: number;
  last_email: string | null;
  current: ClientReviewCurrent | null;
  history: ClientReviewVersion[];
}

export interface ClientShareResult {
  version_no: number;
  client_email: string;
  link: string;
  email_status: 'sent' | 'failed' | 'skipped' | string;
}

export interface ClientReviewPayload {
  status: ClientReviewStatus;
  // "arabic": the client is reviewing the Arabic edition (shown right to left).
  language?: 'english' | 'arabic';
  version_no: number;
  company_name: string | null;
  client_email: string;
  contact: { name: string | null; email: string | null };
  message: string | null;
  /** The frozen copy: same shape as GET .../assemble. */
  report: AssembledReportResponse & { period?: string | null; content_language?: string | null };
  comments: ClientReviewComment[];
  previous_comments: ClientReviewComment[];
  client_note: string | null;
  decided_at: string | null;
}
