// ─── IR Briefing report — Part 1 (Foundation & Sources) types ────────────────
// Contracts from the backend spec (.claude/specs/IRUpdates/Part1-Foundation-Sources-FRONTEND-spec.md):
//   POST /api/v1/ir-briefing/reports                                  → 201
//   GET  /api/v1/ir-briefing/reports?company_id&status&limit          → { reports: [...] }
//   POST /api/v1/ir-briefing/reports/{id}/sources/upload  (multipart) → 202
//   GET  /api/v1/ir-briefing/reports/{id}/sources                     → sources so far
// Unlike earnings, every shape here is given as a concrete example in the spec
// (not "untyped, read defensively"), so these are typed directly against
// request<T>() with no defensive normalizer layer.
// The report tone reuses the same vocabulary as earnings/quarterly.
import type { ReportTone } from '@/types/quarterly';

export type { ReportTone };

export type IrBriefingCadence = 'monthly' | 'quarterly';
export type IrBriefingAudience = 'board' | 'internal' | 'shareholder' | (string & {});

export const DEFAULT_IR_BRIEFING_AUDIENCE: IrBriefingAudience = 'board';

// Tone is no longer a Screen 1 input — the backend derives it server-side
// from `audience` alone (board → formal_corporate, shareholder →
// investor_focused, internal → executive_summary) and returns the derived
// value on the response for display only. POST /ir-briefing/reports no
// longer accepts a `tone` field at all (a sent value is simply ignored), so
// it's dropped from the create payload entirely below — kept only on the
// response types further down. This local label map mirrors the backend's
// mapping so the UI can preview the derived tone before a draft even exists.
export const AUDIENCE_TONE_LABEL: Record<string, string> = {
  board: 'Formal corporate',
  shareholder: 'Investor-focused',
  internal: 'Executive summary',
};

// POST /api/v1/ir-briefing/reports request body (JSON, not multipart).
export interface CreateIrBriefingReportPayload {
  company_id: string;
  cadence: IrBriefingCadence;
  as_of_date: string; // ISO date, e.g. "2026-07-31"
  audience?: IrBriefingAudience;
}

// true → that domain's prior-period data wasn't found; a comparison upload is
// needed to show a diff for it on Screen 3. false → already have it, no extra
// upload needed. If every value is false, skip the comparison-upload prompt.
export interface IrBriefingComparisonNeeds {
  system_financials: boolean;
  market_data: boolean;
  ownership: boolean;
  analyst_coverage: boolean;
  rating_actions: boolean;
  corporate_actions: boolean;
  calendar_events: boolean;
}

export interface CreateIrBriefingReportResponse {
  report_id: string;
  period: string; // opaque — pass back verbatim wherever the API wants a period
  prior_period: string;
  needs_comparison_upload: IrBriefingComparisonNeeds;
  cadence: IrBriefingCadence;
  audience: IrBriefingAudience;
  tone: ReportTone;
  status: string; // 'draft'
}

// The two upload targets the pipeline actually understands — no auto-detect,
// the caller always knows which tile the user dropped a file into.
export type IrBriefingFilingType = 'ir_data_workbook' | 'ir_filings_tadawul' | (string & {});

// 202 response from POST .../sources/upload.
export interface UploadIrBriefingSourceResponse {
  run_id: string;
  report_id: string;
  status: string; // 'running'
  started_at: string;
  poll_url: string; // use verbatim with agentRuns.getByPollUrl — don't hand-build it
  file_count: number;
  filing_type: IrBriefingFilingType;
  period: string;
  is_comparison_upload: boolean;
  estimated_duration_seconds: number;
}

export type IrBriefingExtractionStatus = 'running' | 'completed' | 'failed' | (string & {});

export interface IrBriefingSource {
  document_id: string;
  filename: string;
  filing_type: IrBriefingFilingType;
  period: string;
  // Authoritative — sort uploads into current vs comparison slot from this,
  // never infer it from filename or order.
  is_comparison: boolean;
  extraction_status: IrBriefingExtractionStatus;
  uploaded_at: string;
}

export interface IrBriefingSourcesResponse {
  period: string;
  prior_period: string;
  sources: IrBriefingSource[];
}

// ─── IR Briefing dashboard — report list ──────────────────────────────────────
//   GET /api/v1/ir-briefing/reports?company_id&status&limit → { reports: [...] }
export interface IrBriefingReportSummary {
  report_id: string;
  report_type: string; // 'ir_briefing'
  title: string;
  cadence: IrBriefingCadence;
  audience: IrBriefingAudience;
  tone: ReportTone;
  period: string;
  status: string; // 'draft' | 'pending_approval' | 'approved' | 'published' | 'locked'
  action: string; // pre-computed button label — 'Continue' | 'View', render verbatim
  version: string | null;
  generated_at: string | null;
  updated_at: string | null;
  approved_at: string | null;
  locked_at: string | null;
}

export interface IrBriefingReportsListResponse {
  reports: IrBriefingReportSummary[];
}
