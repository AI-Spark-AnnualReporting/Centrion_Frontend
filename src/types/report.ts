export interface GenerateReportResponse {
  report_id: string;
  period: string;
  scope_type: string;
  persisted_frameworks: string[];
  ingested_frameworks: string[];
  documents: Array<{
    filename: string;
    status: string;
    document_id: string;
    reason?: string;
  }>;
  total_uploaded: number;
  succeeded: number;
  failed: number;
}

export type CoverageStatus = "FOUND" | "PARTIAL" | "NOT_DISCLOSED";
export type CoveragePillar = "E" | "S" | "G" | "ESG" | (string & {});

export interface CoveragePillarSummary {
  total: number;
  found: number;
  partial: number;
  not_disclosed: number;
}

export interface CoverageSectorMateriality {
  critical_total: number;
  critical_disclosed: number;
  critical_missing: number;
  high_total: number;
  high_disclosed: number;
  high_missing: number;
}

export interface CoverageSummary {
  total_indicators: number;
  found_count: number;
  partial_count: number;
  not_disclosed_count: number;
  disclosure_rate: number;
  by_pillar: Record<string, CoveragePillarSummary>;
  sector_materiality?: CoverageSectorMateriality;
}

// Provenance + raw-evidence fields the backend attaches to every FOUND row.
// Optional so PARTIAL / NOT_DISCLOSED rows still parse without these blocks.
export interface CoverageProvenance {
  verbatim_quote: string | null;
  narrative_summary: string | null;
  context_snippet: string | null;
  raw_value: string | number | null;
  raw_unit: string | null;
  raw_confidence: number | null;
  raw_source_page: number | null;
}

export interface CoverageNormalizationWarning {
  note: string;
  type: string;
  value: string | number | boolean | null;
}

export interface CoverageIndicator {
  framework_indicator_id: string;
  framework: string;
  source_code: string;
  indicator_label: string;
  pillar: CoveragePillar;
  esg_category: string;
  data_type: string;
  status: CoverageStatus;
  value: number | null;
  unit: string | null;
  text_value: string | null;
  bool_value: boolean | null;
  confidence: number | null;
  source_page: number | null;
  document_id: string | null;
  evidence_id: string | null;
  // Present on FOUND rows; backend may also attach to PARTIAL.
  document_filename?: string | null;
  sector_threshold?: 'critical' | 'high' | string | null;
  is_mandatory?: boolean;
  provenance?: CoverageProvenance | null;
  raw_evidence?: Record<string, unknown> | null;
  normalization_warnings?: CoverageNormalizationWarning[];
}

export interface CoverageDocument {
  id: string;
  filename: string;
  file_type: string;
  file_size_bytes: number;
  extraction_status: string;
  uploaded_at: string;
}

// GET /api/v1/documents/{company_id}/by-report — Document Bank shape. Each
// document carries a time-limited signed `download_url` (null when the upload
// failed) plus its expiry. Reports with zero documents are still returned.
export interface DocumentBankDocument {
  id: string;
  filename: string;
  file_type: string;
  file_size_bytes: number;
  extraction_status: string;
  uploaded_at: string;
  download_url: string | null;
  download_expires_at: string | null;
}

// GET /api/v1/documents/{company_id}/company-document-bank — Company Document
// Bank as a 3-level hierarchy: Category (report type) → Report (a specific
// report or reporting cycle) → Documents. Cycle-uploaded docs surface as named
// report nodes under the "annual" category; anything tied to neither a report
// nor a cycle falls into a trailing "Unassigned" category. Each document carries
// a time-limited signed `download_url` (null when the storage object is missing).
export interface BankDocument {
  id: string;
  filename: string;
  file_type: string;            // ".pdf" / "pdf" — strip leading dot for the badge
  file_size_bytes: number | null;
  extraction_status: string;
  // Page numbers the extractor could not read; null/absent when nothing was recorded.
  unread_pages?: number[] | null;
  created_at: string;
  download_url: string | null;
  download_expires_at: string | null;
}

export interface ReportGroup {
  report_id: string | null;     // null for cycle nodes and the Unassigned node
  cycle_id: string | null;      // set when this node is a reporting cycle
  // Set only for a "communication" category node — a Communication Hub thread
  // whose paperclip attachments are grouped here. null for report/cycle/
  // Unassigned nodes. `report_name` is the thread's subject (ad-hoc) or
  // "Review: {report title}" (a review thread, which has no subject of its own).
  thread_id: string | null;
  report_name: string;
  report_type: string | null;
  period: string | number | null; // report period string, or cycle fiscal_year
  status: string | null;
  document_count: number;
  documents: BankDocument[];
}

export interface ReportCategory {
  category: string | null;      // report type key; null => "Unassigned" (last)
  category_name: string;
  report_count: number;
  document_count: number;
  reports: ReportGroup[];
}

export interface CompanyDocumentBankResponse {
  company_id: string;
  company_name: string;
  categories: ReportCategory[];
  total: number;
}

export interface DocumentBankReport {
  report_id: string;
  title: string;
  period: string;
  status: string;
  report_type?: string | null;
  created_at: string;
  documents: DocumentBankDocument[];
}

export interface DocumentBankResponse {
  company_id: string;
  company_name: string;
  reports: DocumentBankReport[];
}

export interface CoverageCriticalGap {
  framework_indicator_id: string;
  source_code: string;
  indicator_label: string;
  pillar: CoveragePillar;
  sector_threshold: string | null;
  is_mandatory: boolean;
  status: CoverageStatus;
}

export interface CoverageSector {
  id: string;
  code: string;
  name: string;
}

// Regulators returned alongside the coverage payload when scope_type is
// "regional" — these carry the body-specific code (e.g. "QFMA") that should
// be surfaced in place of generic framework codes for regional reports.
export interface CoverageRegulator {
  id?: string;
  code: string;
  full_name?: string;
  country_id?: string;
}

export interface CoverageResponse {
  report_id: string;
  company_id?: string;
  company_name?: string;
  period: string;
  sector?: CoverageSector | null;
  scope_type: string;
  frameworks: string[];
  regulators?: CoverageRegulator[];
  documents?: CoverageDocument[];
  summary: CoverageSummary;
  indicators: CoverageIndicator[];
  critical_gaps?: CoverageCriticalGap[];
}

// Question Bank — GET /api/v1/companies/{company_id}/questions
// Each question is enriched with indicator + report metadata so the page can
// group by report and display indicator labels without an extra fetch.
export interface QuestionIndicatorMeta {
  id: string;
  framework: string;
  source_code: string;
  indicator_label: string;
  esg_pillar: string;
  esg_category: string;
  data_type: string;
  tier: string | null;
}

export interface QuestionReportMeta {
  id: string;
  report_type: string;
  period: string;
  status: string;
  created_at: string;
}

export interface CompanyQuestion {
  id: string;
  company_id: string;
  report_id: string;
  framework_indicator_id: string;
  question_text: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  indicator: QuestionIndicatorMeta;
  report: QuestionReportMeta;
}

export interface CompanyQuestionsResponse {
  company_id: string;
  questions: CompanyQuestion[];
  total: number;
}

// Async pipeline — 202 Accepted envelope returned by generate / addDocuments /
// upload endpoints.
export interface AsyncPipelineResponse {
  run_id: string;
  report_id: string;
  period: string;
  scope_type: string;
  persisted_frameworks: string[];
  ingested_frameworks: string[];
  status: "running" | string;
  started_at: string;
  poll_url: string;
  file_count: number;
  estimated_duration_seconds: number;
}

// 409 from the same endpoints — "a run already exists for this report."
// FastAPI wraps HTTPException responses under `detail`; shape is accepted both
// flat and nested by the API client.
export interface PipelineConflictBody {
  error: "pipeline_already_running" | string;
  message: string;
  existing_run_id: string;
  started_at: string;
  poll_url: string;
}

// Normalised shape returned by async API methods regardless of 202 vs 409.
// `isExisting` is true when we reconnected to an already-running pipeline.
export interface PipelineHandle {
  runId: string;
  pollUrl: string;
  reportId: string | null;
  startedAt: string;
  estimatedDurationSeconds: number | null;
  fileCount: number | null;
  isExisting: boolean;
  message?: string;
  // Set when a re-upload re-opened a locked outline, because the report's figures
  // changed under it. The user has to walk the outline and lock it again, so the
  // screen has to say so — otherwise a produced report silently reverts to pending.
  outlineUnlocked?: boolean;
}

export type AgentRunStatus =
  | "running"
  | "completed"
  | "failed"
  | (string & {});

export interface PipelineResultItem {
  file_name: string;
  status: "success" | "failed" | "skipped" | (string & {});
  document_id: string | null;
  error: string | null;
}

export interface PipelineOutputSummary {
  results: PipelineResultItem[];
  total_uploaded: number;
  succeeded: number;
  failed: number;
  skipped: number;
}

export interface PipelineInputSummary {
  report_id: string;
  file_count: number;
  file_names: string[];
  trigger: string;
}

// Terminal payload the quarterly pipeline emits on `status: "failed"` when the
// requested reporting period isn't present in the uploaded document(s). This is
// a RECOVERABLE user-input error, not a crash: the backend has already wiped the
// half-built report and its uploads server-side (`cleaned_up: true`), so the
// frontend must NOT call any cleanup/delete endpoint — it only routes the user
// back to the first screen to correct the quarter/year and re-upload. Detect by
// `error_code`, never by matching the message text.
export interface PeriodNotFoundSummary {
  error_code: "period_not_found";
  requested_period: string;
  available_periods: string[];
  user_action: "correct_input" | (string & {});
  cleaned_up: boolean;
  message: string;
}

// Narrow an AgentRun's output_summary to the period_not_found payload. Keys off
// `error_code` so it's independent of the human-readable message.
export function isPeriodNotFound(
  summary: PipelineOutputSummary | PeriodNotFoundSummary | null | undefined,
): summary is PeriodNotFoundSummary {
  return (
    !!summary &&
    (summary as PeriodNotFoundSummary).error_code === "period_not_found"
  );
}

export interface AgentRun {
  run_id: string;
  agent_name: string;
  status: AgentRunStatus;
  company_id?: string;
  started_at: string;
  elapsed_seconds: number;
  completed_at: string | null;
  input_summary: PipelineInputSummary | null;
  output_summary: PipelineOutputSummary | PeriodNotFoundSummary | null;
  error_message: string | null;
}

// Per-agent node rows from GET /api/v1/agent_runs/{run_id}/nodes — one row per
// step in the pipeline, ordered by created_at ASC. Drives the live timeline on
// the Processing page.
export type AgentNodeStatus =
  | "running"
  | "completed"
  | "failed"
  | (string & {});

export interface AgentNode {
  agent_name: string;
  status: AgentNodeStatus;
  elapsed_seconds: number;
  created_at: string;
  error_message: string | null;
}

export interface AgentNodesResponse {
  run_id: string;
  nodes: AgentNode[];
}
