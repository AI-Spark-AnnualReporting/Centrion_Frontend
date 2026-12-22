import type { BrandColors } from "@/types/brand";

export interface Sector {
  id: string;
  code: string;
  name: string;
}

// One country in the company's operational footprint: where it operates today.
// country_code is ISO 3166-1 alpha-3 (e.g. "SAU"); the name comes from
// GET /lookups/operating-countries. cities may be empty.
export interface FootprintCountry {
  country_code: string;
  cities: string[];
}

export interface SectorsResponse {
  sectors: Sector[];
  total: number;
}

export interface CreateCompanyRequest {
  name: string;
  // Sector is captured on a separate onboarding step, not at signup, so it is
  // optional here and omitted from the request when not provided.
  sector_id?: string;
  jurisdiction?: string;
}

export interface CompanyRecord {
  id: string;
  name: string;
  jurisdiction: string | null;
  operating_mode: string;
  fiscal_year_end_month: number;
  logo_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  sector_id: string;
}

export interface CreateCompanyResponse {
  company: CompanyRecord;
}

// One line of the company's own report contents page. `title` is English;
// `title_verbatim` is the title exactly as printed, in the document's own language —
// the two differ on an Arabic report. `page` is routinely null: many contents pages
// print numbers only against sub-entries, and some print none at all.
export interface ReportOutlineEntry {
  /** The title in English (translated when the report is Arabic). */
  title: string;
  /** The title in Arabic (translated when the report is English). */
  title_ar?: string | null;
  /** The title exactly as printed in the report. */
  title_verbatim?: string;
  page?: number | null;
  level?: number;
  // Set on a section (level 2) from GET /companies/{id}/latest-outline: the code it
  // was stored as, so the Outline card can put the cycle's section under its chapter.
  section_code?: string;
}

// Provenance alongside the outline, written by report_outline_extractor.py and stored
// on reports.source_outline. A null outline means none was ever read for that report;
// `found: false` means we read the report and there was no contents page in it.
// Different things to tell a user, so keep them distinguishable.
export interface ReportOutlineDetail {
  found?: boolean;
  source?: 'bookmarks' | 'vision' | 'none' | 'user_upload' | 'docx_contents' | 'docx_headings' | 'docx_ai';
  confidence?: 'high' | 'medium' | 'low' | null;
  reason?: string | null;
  failed_checks?: string[];
  pages?: number[];
  page_count?: number;
  bookmarks_level1?: string[];
  extracted_at?: string;
  entries?: ReportOutlineEntry[];
  leadership_messages?: LeadershipMessages;
}

// The chairman's, CEO's and company-profile sections read from the uploaded report
// (stored on reports.source_outline). The panel only says whether each was found, so
// the backend leaves the text out of this response.
export interface LeadershipMessage {
  // 'leader': another leader's message the AI found by its title, e.g. CFO's Review.
  role: 'chairman' | 'ceo' | 'about' | 'leader';
  section_code: string;
  title: string | null;
  found: boolean;
  word_count: number;
  pages: number[];
  reason: string | null;
}

export interface LeadershipMessages {
  extracted_at: string;
  items: LeadershipMessage[];
}

// Full company profile shown/edited on the Profile page (GET/PATCH
// /api/v1/companies/me). Superset of CompanyRecord; most fields are nullable.
export interface Company {
  id: string;
  name: string;
  sector_id: string | null;
  sector_name?: string; // populated by a backend join when available
  jurisdiction: string | null;
  description: string | null;
  employee_count: number | null;
  founded_year: number | null;
  website_url: string | null;
  headquarter_city: string | null;
  listed_exchange: string | null;
  reporting_currency: string | null;
  primary_language: string | null;
  fiscal_year_end_month: number | null;
  // Company-profile attributes (also editable on the Profile page). The
  // annual-report cycle inherits these from the company.
  company_profile: string | null;
  is_shariah: boolean | null;
  has_subsidiaries: boolean | null;
  has_sukuk: boolean | null;
  // SAR reporting sector (bank/insurance/general/reit/finance_co) — inherited by the cycle.
  reporting_sector: string | null;
  // Status of the signup-time background profile extraction (processing | done).
  profile_extraction_status?: string | null;
  // Countries + cities the company operates in today. [] when nothing is set.
  operational_footprint?: FootprintCountry[];
  // The Spark user who created this company, or null for a self-signup company.
  // Only Spark-created companies can get Spark-made lead logins.
  created_by?: string | null;
  // Report style extracted (background) from the docs uploaded at onboarding.
  // report_tone = the prose style "directive"; report_tone_profile = the
  // structured dimensions + verbatim exemplar sentences; theme = prose.
  report_tone?: string | null;
  report_tone_profile?: { dimensions?: Record<string, string>; exemplars?: string[] } | null;
  // Key themes: name (shown on the dashboard) + a 2-3 sentence explanation (kept for later use).
  report_theme?: { name: string; explanation?: string }[] | null;
  // The COMPLETE table of contents — every title at every level, flattened in document
  // order — of the annual report uploaded at ONBOARDING. Written once and never
  // overwritten: a record of where this company started, not a mirror of their latest
  // report. The per-report outline, with its nesting, is reports.source_outline —
  // fetch it with companies.getLatestOutline().
  report_outline?: string[] | null;
  // AI-extracted key highlights from the uploaded reports ({category, text}); shown on the workspace dashboard.
  report_highlights?: { category: string; text: string }[] | null;
  // Reporting/regulatory frameworks referenced by the uploaded ESG report (names).
  esg_frameworks?: string[] | null;
  // Branding captured on the onboarding Brand step. brand_colors is the company
  // default for report headings/covers — a report's own picker choice wins over it.
  // The logo is NOT here: GET /companies/me strips logo_base64 to keep the
  // payload small. Use companies.getMyCompanyLogo() when you need to render it.
  // GET /companies/me does not send the three guideline files' text (a brand
  // book can be 140,000+ characters), only each text's length; 0 = no file.
  // brand_identity holds the TONE document (named before the brand and design
  // guidelines were split out). Design colours are only suggested, never stored.
  brand_identity_chars?: number;
  brand_guideline_chars?: number;
  design_guideline_chars?: number;
  // The "Who you are" paragraph read from the brand guideline.
  brand_summary?: string | null;
  // brand_identity distilled into the writing rules the report narrative prompts
  // actually carry (agents/narrative/brand_voice.py renders it). Written in the
  // background after a guideline is saved; brand_voice_status tracks that run.
  brand_voice?: BrandVoice | null;
  brand_voice_status?: string | null;   // 'processing' | 'done' | 'failed'
  brand_colors?: BrandColors | null;
  // The company's default cover layout + typography, set on the Brand Identity
  // page. Same rule as brand_colors: seeds a report, a report's own pick wins.
  report_design?: CompanyReportDesign | null;
  // Onboarding deep-ingest state — drives the dashboard card (fetch) + the setup screen.
  report_extraction_status?: string | null; // 'processing' | 'done' | 'failed'
  onboarding_progress?: { stage?: string; detail?: string; percent?: number } | null;
  plan_name: string | null;
  plan_renewal_date: string | null;
  max_seats: number | null;
  created_at: string;
  updated_at: string;
}

// The subset of fields an admin can change via PATCH /companies/me.
export type CompanyEditableFields = Pick<
  Company,
  | "name"
  | "sector_id"
  | "jurisdiction"
  | "employee_count"
  | "founded_year"
  | "website_url"
  | "headquarter_city"
  | "listed_exchange"
  | "reporting_currency"
  | "primary_language"
  | "fiscal_year_end_month"
  | "company_profile"
  | "is_shariah"
  | "has_subsidiaries"
  | "has_sukuk"
  | "reporting_sector"
  | "operational_footprint"
>;

// The branding an admin can change via PATCH /companies/me, from the Brand
// Identity page. Separate from Company because logo_base64 is WRITE-ONLY here:
// PATCH accepts it, GET /companies/me strips it (read it back from
// companies.getMyCompanyLogo()), so putting it on Company would misdescribe
// every GET response. Passing null for any of the three clears that column.
// The condensed writing voice, as stored in companies.brand_voice. Fixed keys —
// the backend drops anything else and caps every list, so a hand-edit here can
// never grow the block appended to each narrative prompt.
export type BrandVoice = {
  // The current shape: one "How you write" paragraph the user can edit, plus
  // banned_words / preferred_words kept behind it (not shown) for the Annual
  // Report Validator's word checks. Voices saved before 2026-12-22 have no
  // summary and use the separate fields below instead.
  summary?: string | null;
  register?: string | null;
  person?: string | null;
  sentence_style?: string | null;
  tone_adjectives?: string[];
  preferred_words?: string[];
  banned_words?: string[];
  do?: string[];
  dont?: string[];
};

export type CompanyBrandUpdate = {
  brand_identity?: string | null;
  brand_guideline?: string | null;
  brand_summary?: string | null;
  design_guideline?: string | null;
  brand_voice?: BrandVoice | null;
  brand_colors?: BrandColors | null;
  logo_base64?: string | null;
  // The company's default report look — cover layout + type. Colours are NOT
  // here; they stay in brand_colors, which already seeds a report's brand.
  report_design?: CompanyReportDesign | null;
};

// Mirrors companies.report_design. Both halves nullable: null means "no company
// default", and a report then falls through to the picked layout's blueprint.
export type CompanyReportDesign = {
  cover_template_key?: string | null;
  typography?: import('@/types/quarterly').Typography | null;
};

// One department the LLM says must have contributed to the company's annual report.
// `rank` is the model's own importance ordering (1 = biggest contributor).
export type DepartmentSuggestion = {
  name: string;
  rank: number | null;
  reason?: string | null;
  evidence?: string | null;
};

// GET /companies/{id}/department-suggestions.
// `suggested` is everything the report implied; `missing` is the subset the company has
// not set up, recomputed on every read (never stored) so a department created after the
// extraction stops being suggested. Empty `suggested` = no annual report analysed yet.
export type DepartmentSuggestionsResponse = {
  suggested: DepartmentSuggestion[];
  missing: DepartmentSuggestion[];
  dismissed: boolean;
  source_report_id: string | null;
  extracted_at: string | null;
};


// GET /api/v1/companies/{id}/latest-outline — the contents page of the most recent
// report this company uploaded. `outline` is null when there is none, in which case
// the report fields are absent too.
export interface LatestOutlineResponse {
  report_id?: string;
  report_type?: string | null;
  period?: string | null;
  created_at?: string | null;
  outline: ReportOutlineDetail | null;
}

// GET /api/v1/companies/{id}/annual-report-extraction — everything the onboarding
// upload read out of the company's annual report(s), for the panel on Upload
// Previous Reports. Most of it is stored once per company; only `reports[]` holds
// what belongs to one uploaded file.
export interface ExtractionProfile {
  description: string | null;
  sector_id: string | null;
  sector_name: string | null;
  employee_count: number | null;
  founded_year: number | null;
  headquarter_city: string | null;
  listed_exchange: string | null;
  reporting_currency: string | null;
  primary_language: string | null;
  fiscal_year_end_month: number | null;
  website_url: string | null;
  operational_footprint?: FootprintCountry[];
}

export interface ExtractedDepartment {
  name: string;
  rank?: number;
  reason?: string;
  evidence?: string;
}

export interface MappedDepartment {
  name: string;
  department_id: string | null;
  confidence?: number;
}

export interface ExtractedDepartments {
  raw?: ExtractedDepartment[];
  mapped?: MappedDepartment[];
  source_report_id?: string;
  source_document_id?: string;
  extracted_at?: string;
  dismissed?: boolean;
}

export interface ExtractedSection {
  section_code: string;
  title: string | null;
  section_number: number | null;
  mode: string | null;
  mode_confirmed: boolean | null;
}

export interface ExtractedFinancials {
  period: string | null;
  version: number | null;
  created_at: string | null;
  data: {
    periods?: { period_label?: string; line_items?: Record<string, number | null> }[];
    yoy_deltas?: Record<string, number | null>;
    currency?: string | null;
    denomination?: string | null;
  } | null;
}

export interface ExtractedReport {
  document: {
    id: string;
    filename: string;
    file_size_bytes: number | null;
    created_at: string | null;
    report_id: string | null;
  };
  period: string | null;
  contents_page: ReportOutlineDetail | null;
  chunks: { count: number; tokens: number } | null;
  financials: ExtractedFinancials | null;
}

// The live table on Upload Previous Reports: one step per thing the ingest reads.
// `key` is one of read, tone, themes, highlights, profile, outline, revenue,
// net_profit, departments, index, frameworks. It is typed as a plain string so a
// step added by a newer backend still renders as a row.
export type LiveStepState = 'pending' | 'running' | 'done' | 'failed' | 'skipped';

export interface LiveStep {
  key: string;
  label: string;
  state: LiveStepState;
  reason: string | null;   // machine code, e.g. "older_year"
  message: string | null;  // the same reason as one plain sentence
  value: string | null;    // short result text, e.g. "168 pages"
}

export interface LiveRunFile {
  document_id: string;
  filename: string;
  doc_type: string;
  period: string | null;
}

export type OverruleReason =
  | 'first_report'
  | 'newest_year'
  | 'same_year_reupload'
  | 'older_year'
  | 'unknown_year';

// What the last (or current) upload run was reading, and whether it replaces the
// company-wide results under the "latest year wins" rule.
export interface LiveRun {
  files: LiveRunFile[];
  lead_period: string | null;
  latest_period_before: string | null;
  overrules: boolean;
  overrule_reason: OverruleReason | null;
}

export interface ExtractionLive {
  running: boolean;
  run: LiveRun | null;   // null when no run was ever recorded (older companies)
  steps: LiveStep[];     // always the full ordered list
}

export interface AnnualReportExtraction {
  status: {
    report_extraction_status: string | null;
    onboarding_progress: {
      stage?: string;
      detail?: string;
      percent?: number;
      started_at?: string;
    } | null;
  };
  // Missing on a backend that predates the live table; the panel then falls back
  // to ticks and crosses worked out from the stored data below.
  live?: ExtractionLive | null;
  company: {
    profile: ExtractionProfile;
    tone: string | null;
    tone_dimensions: Record<string, string>;
    tone_exemplars: string[];
    themes: { name: string; explanation?: string }[];
    highlights: { category: string; text: string }[];
    outline: string[];
    departments: ExtractedDepartments | null;
  };
  sections: ExtractedSection[];
  reports: ExtractedReport[];
  errors: string[];
}
