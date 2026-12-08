// Create Arabic for quarterly reports. Kept in its own file (not api.ts) so it
// never collides with the parallel approval-flow edits there.
// Plan: Centriton/.claude/plans/quarterly-create-arabic.md
import { fetchWithAuth } from "@/lib/api";
import type { AssembledReportResponse } from "@/types/quarterly";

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
}

/** An error that keeps the HTTP status, so callers can tell 404/409 apart. */
export class ArabicApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function base(companyId: string): string {
  return `/api/v1/reports/${encodeURIComponent(companyId)}/quarterly`;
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

export const quarterlyArabic = {
  /** Start the translation. first = the first Create Arabic (409 if it exists). */
  start: (companyId: string, reportId: string, first: boolean) =>
    getJson<TranslationStart>(
      `${base(companyId)}/${encodeURIComponent(reportId)}/translate${first ? "?first=true" : ""}`,
      "Couldn't start the Arabic report",
      { method: "POST" },
    ),

  /** The translation running for this report (job_id null when none). */
  running: (companyId: string, reportId: string) =>
    getJson<{ job_id: string | null }>(
      `${base(companyId)}/${encodeURIComponent(reportId)}/translate/running`,
      "Couldn't check the translation",
    ),

  job: (companyId: string, jobId: string) =>
    getJson<TranslationJob>(
      `${base(companyId)}/translation-jobs/${encodeURIComponent(jobId)}`,
      "Couldn't check the translation",
    ),

  /** The Arabic edition. Throws ArabicApiError status 404 when not created yet. */
  get: (companyId: string, reportId: string, signal?: AbortSignal) =>
    getJson<ArabicReport>(
      `${base(companyId)}/${encodeURIComponent(reportId)}/arabic`,
      "Couldn't load the Arabic report",
      { signal },
    ),

  /** Download the Arabic PDF or Word file. */
  download: async (companyId: string, reportId: string, format: "pdf" | "docx"): Promise<void> => {
    const res = await fetchWithAuth(
      `${base(companyId)}/${encodeURIComponent(reportId)}/export/arabic?format=${format}`,
    );
    if (!res.ok) throw await readError(res, "Export failed");
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="([^"]+)"/);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = match ? match[1] : `Quarterly Report Arabic.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};
