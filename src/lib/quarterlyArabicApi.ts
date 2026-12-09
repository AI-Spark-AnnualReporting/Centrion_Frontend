// Create Arabic for quarterly, earnings and board reports: the same five
// calls, at each report type's own URLs. Kept out of api.ts so it never
// collides with parallel edits there.
// Plans: Centriton/.claude/plans/quarterly-create-arabic.md,
//        Centriton/.claude/plans/earnings-board-create-arabic.md
import { fetchWithAuth } from "@/lib/api";
import type { AssembledReportResponse } from "@/types/quarterly";

export type ArabicReportKind = "quarterly" | "earnings" | "board";

/** Which report: its type, id, and (quarterly only) the company in the URL. */
export interface ArabicTarget {
  kind: ArabicReportKind;
  reportId: string;
  companyId: string | null;
}

export interface TranslationStart {
  status: "running";
  job_id: string;
  already_running: boolean;
}

export interface TranslationJob {
  job_id: string;
  status: "running" | "completed" | "failed" | "timeout";
  // "brief" while the translation sheet is written, then "translate".
  stage: "brief" | "translate" | null;
  done: number | null;
  total: number | null;
  error: string | null;
}

export interface ArabicReport extends AssembledReportResponse {
  arabic_created_at?: string | null;
  word_count?: number;
}

/** One section's hand edit (Edit Arabic): its new text, and its heading if it has one. */
export interface ArabicSectionEdit {
  section_code: string;
  text: string;
  heading?: string;
}

/** An error that keeps the HTTP status, so callers can tell 404/409 apart. */
export class ArabicApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** The English report page of each type; the Arabic page is "<this>/arabic". */
export function englishReportPath(kind: ArabicReportKind, reportId: string): string {
  const id = encodeURIComponent(reportId);
  if (kind === "earnings") return `/earnings/${id}/report`;
  if (kind === "board") return `/board-report/${id}/report`;
  return `/quarterly-report/${id}/report`;
}

/** The type's API root: where its report and translation-job URLs start. */
function apiRoot(target: Pick<ArabicTarget, "kind" | "companyId">): string {
  if (target.kind === "earnings") return "/api/v1/earnings";
  if (target.kind === "board") return "/api/v1/board";
  return `/api/v1/reports/${encodeURIComponent(target.companyId ?? "")}/quarterly`;
}

function reportUrl(target: ArabicTarget, rest: string): string {
  const id = encodeURIComponent(target.reportId);
  // Quarterly's report URLs have no "/reports" segment after the root.
  const reports = target.kind === "quarterly" ? "" : "/reports";
  return `${apiRoot(target)}${reports}/${id}/${rest}`;
}

/** The server's `detail` message, or a plain one with the status. */
async function readError(res: Response, fallback: string): Promise<ArabicApiError> {
  let message = `${fallback} (${res.status})`;
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") message = body.detail;
  } catch {
    /* not JSON: keep the status message */
  }
  return new ArabicApiError(message, res.status);
}

async function getJson<T>(path: string, fallback: string, init?: RequestInit): Promise<T> {
  const res = await fetchWithAuth(path, init);
  if (!res.ok) throw await readError(res, fallback);
  return (await res.json()) as T;
}

export const arabicEdition = {
  /** Start the translation. first = the first Create Arabic (409 if it exists). */
  start: (target: ArabicTarget, first: boolean) =>
    getJson<TranslationStart>(
      reportUrl(target, `translate${first ? "?first=true" : ""}`),
      "Couldn't start the Arabic report",
      { method: "POST" },
    ),

  /** The translation running for this report (job_id null when none). */
  running: (target: ArabicTarget) =>
    getJson<{ job_id: string | null }>(reportUrl(target, "translate/running"), "Couldn't check the translation"),

  job: (target: Pick<ArabicTarget, "kind" | "companyId">, jobId: string) =>
    getJson<TranslationJob>(
      `${apiRoot(target)}/translation-jobs/${encodeURIComponent(jobId)}`,
      "Couldn't check the translation",
    ),

  /** The Arabic edition. Throws ArabicApiError status 404 when not created yet. */
  get: (target: ArabicTarget, signal?: AbortSignal) =>
    getJson<ArabicReport>(reportUrl(target, "arabic"), "Couldn't load the Arabic report", { signal }),

  /** Edit Arabic: save the hand edits to text sections. 409 while with the client / approved. */
  save: (target: ArabicTarget, sections: ArabicSectionEdit[]) =>
    getJson<ArabicReport>(reportUrl(target, "arabic"), "Couldn't save the Arabic report", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sections }),
    }),

  /** Download the Arabic PDF or Word file. */
  download: async (target: ArabicTarget, format: "pdf" | "docx"): Promise<void> => {
    const res = await fetchWithAuth(reportUrl(target, `export/arabic?format=${format}`));
    if (!res.ok) throw await readError(res, "Export failed");
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="([^"]+)"/);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = match ? match[1] : `Report Arabic.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};
