import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useAuth } from '@/context/AuthContext';
import { X } from 'lucide-react';
import type {
  AnnualReportExtraction as Extraction,
  ExtractedDepartments,
  ExtractedFinancials,
  ExtractedReport,
  ExtractedSection,
  LeadershipMessage,
  LeadershipMessages,
  ReportOutlineDetail,
  ReportOutlineEntry,
} from '@/types/company';
import { RunBanner } from './ExtractionLiveTable';
import {
  isRunInProgress,
  isRunStalled,
  runPercent,
  type SummaryKey,
} from './extractionLive';
import { useLiveExtraction, type LoadProblem } from './useLiveExtraction';

// The "Last report we read" strip on Upload Previous Reports (with live progress while
// a report is being read), plus the detail blocks the chip popups reuse. What was
// extracted is shown as chips on the file's row (DocumentExtractionChips); this
// component loads and polls that data and hands it up through `onData`.

const OUTLINE_FOLD_AT = 15;

const PROBLEM_TEXT: Record<LoadProblem, string> = {
  old_backend: 'This needs the latest backend version. Please try again after the next deploy.',
  failed: 'Could not load what was extracted. Refresh to try again.',
};
const GAVE_UP_TEXT =
  'This is taking longer than usual. Your report is still being read in the background. '
  + 'Refresh this page in a few minutes to see the result.';

const STALLED_TEXT =
  'This run stopped before it finished, so some steps have no result. '
  + 'If nothing changes in a few minutes, upload the report again.';

const labelStyle: CSSProperties = {
  fontSize: 10.5,
  fontWeight: 700,
  letterSpacing: '.6px',
  textTransform: 'uppercase',
  color: '#9BA3C4',
};
const bodyStyle: CSSProperties = { fontSize: 12, color: '#3A3F58', lineHeight: 1.55 };
const emptyStyle: CSSProperties = {
  fontSize: 11.5,
  color: '#9BA3C4',
  border: '1px dashed #D8DCEF',
  background: '#FAFBFE',
  borderRadius: 10,
  padding: '10px 12px',
};
const pillStyle: CSSProperties = {
  display: 'inline-block',
  fontSize: 10.5,
  fontWeight: 700,
  borderRadius: 999,
  padding: '3px 10px',
};

interface AnnualReportExtractionProps {
  /** Bumped by the page when it starts a run, so the panel reloads and starts polling. */
  refreshKey?: number;
  /** Told true when a run is seen in progress and false when the panel stops watching. */
  onRunningChange?: (running: boolean) => void;
  /** Told every result the panel loads, so the page can share it with the uploaded
   *  list without a second request. */
  onData?: (data: Extraction) => void;
}

/** Loads and shows, live, everything extracted from the company's annual report(s). */
export default function AnnualReportExtraction({ refreshKey = 0, onRunningChange, onData }: AnnualReportExtractionProps) {
  const { user } = useAuth();
  const companyId = user?.company_id ?? null;
  const { data, problem, gaveUp } = useLiveExtraction(companyId, refreshKey, onRunningChange);

  // A ref, so a parent re-render (new callback) does not send the same data again.
  const onDataRef = useRef(onData);
  onDataRef.current = onData;
  useEffect(() => {
    if (data) onDataRef.current?.(data);
  }, [data]);

  if (!companyId) return null;

  // Only the "Last report we read" strip is drawn here. What was extracted is shown as
  // chips on that file's row in the uploaded list, which this component feeds via onData.
  return (
    <section style={{ marginTop: 18 }} aria-label="Last report we read">
      {problem && <p style={emptyStyle}>{PROBLEM_TEXT[problem]}</p>}
      {data && <ExtractionBody data={data} gaveUp={gaveUp} />}
    </section>
  );
}

/** The "Last report we read" strip (progress while a run is going) and any warnings. */
function ExtractionBody({ data, gaveUp }: { data: Extraction; gaveUp: boolean }) {
  const running = isRunInProgress(data) && !gaveUp;
  const run = data.live?.run ?? null;
  const stalled = isRunStalled(data);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {(run || running) && (
        <RunBanner
          run={run}
          running={running}
          percent={runPercent(data)}
          detail={data.status.onboarding_progress?.detail ?? null}
        />
      )}
      {gaveUp && <p style={emptyStyle}>{GAVE_UP_TEXT}</p>}
      {stalled && <p role="status" style={emptyStyle}>{STALLED_TEXT}</p>}
      {data.errors.length > 0 && <PartialErrors errors={data.errors} />}
    </div>
  );
}

/**
 * The popup shell, same as the app's other modals (e.g. ApproveConfirmDialog).
 * The shared ui/dialog sits at z-index 50, under the app shell, so it never showed.
 */
export function SummaryPopup({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1400,
        background: 'rgba(20,22,40,.45)', backdropFilter: 'blur(2px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
      }}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        style={{
          width: 'min(720px, 100%)', maxHeight: '80vh', overflowY: 'auto',
          background: '#fff', borderRadius: 16, padding: '20px 22px',
          boxShadow: '0 24px 60px rgba(20,22,40,.28)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#1A1D2E' }}>{title}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#5A6080' }}
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** The popup body: the same blocks the section draws below, for one column. */
export function SummaryDetails({ summaryKey, data }: { summaryKey: SummaryKey; data: Extraction }) {
  const company = data.company;
  if (summaryKey === 'tone') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <PopupPart title="Writing tone"><ToneDirective tone={company.tone} /></PopupPart>
        <PopupPart title="Tone profile"><ToneDimensions dimensions={company.tone_dimensions} /></PopupPart>
        <PopupPart title="Example sentences quoted from the report">
          <Exemplars exemplars={company.tone_exemplars} />
        </PopupPart>
      </div>
    );
  }
  if (summaryKey === 'dashboard') {
    return <PopupPart title="Revenue and profit"><FinancialsPerReport reports={data.reports} /></PopupPart>;
  }
  if (summaryKey === 'outline') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <PopupPart title="Sections (what the Previous option shows)">
          <Sections sections={data.sections} />
        </PopupPart>
        <PopupPart title="Contents page"><ContentsPagesPerReport reports={data.reports} /></PopupPart>
        <PopupPart title="Report outline (company-wide)">
          <FlatOutline outline={company.outline} />
        </PopupPart>
      </div>
    );
  }
  return <PopupPart title="Suggested departments"><Departments departments={company.departments} /></PopupPart>;
}

export function PopupPart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div style={{ ...labelStyle, marginBottom: 8 }}>{title}</div>
      {children}
    </div>
  );
}

/** The grey dashed line shown when a block has nothing in it. */
function Empty({ text = 'Nothing was extracted.' }: { text?: string }) {
  return <div style={emptyStyle}>{text}</div>;
}

/** A label on the left and its value on the right; empty values say "Not found". */
function FactRow({ label, value }: { label: string; value: ReactNode }) {
  const isEmpty = value === null || value === undefined || value === '';
  return (
    <div style={{ display: 'flex', gap: 12, padding: '5px 0', borderBottom: '1px solid #ECEEF8' }}>
      <div style={{ ...bodyStyle, width: 200, flexShrink: 0, color: '#5A6080' }}>{label}</div>
      <div dir="auto" style={{ ...bodyStyle, color: isEmpty ? '#9BA3C4' : '#1A1D2E', fontWeight: 600 }}>
        {isEmpty ? 'Not found' : value}
      </div>
    </div>
  );
}

/** Parts the server could not read; the rest of the panel still shows. */
function PartialErrors({ errors }: { errors: string[] }) {
  return (
    <div style={{ ...bodyStyle, color: '#B45309', background: '#FDF3E2', borderRadius: 10, padding: '10px 12px' }}>
      {errors.map((message) => (
        <div key={message}>{message}</div>
      ))}
    </div>
  );
}

function ToneDirective({ tone }: { tone: string | null }) {
  if (!tone) return <Empty />;
  return <p dir="auto" style={bodyStyle}>{tone}</p>;
}

function ToneDimensions({ dimensions }: { dimensions: Record<string, string> }) {
  const keys = Object.keys(dimensions);
  if (keys.length === 0) return <Empty />;
  return (
    <div>
      {keys.map((key) => (
        <FactRow key={key} label={humanize(key)} value={dimensions[key]} />
      ))}
    </div>
  );
}

/** Sentences copied word for word, in the report's own language. */
function Exemplars({ exemplars }: { exemplars: string[] }) {
  if (exemplars.length === 0) return <Empty />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {exemplars.map((sentence, index) => (
        <blockquote
          key={index}
          dir="auto"
          style={{ ...bodyStyle, margin: 0, padding: '8px 12px', background: '#F8F9FE', borderRadius: 8, borderInlineStart: '3px solid #4040C8' }}
        >
          {sentence}
        </blockquote>
      ))}
    </div>
  );
}

/** Revenue and profit are read per report, so each file gets its own figures. */
function FinancialsPerReport({ reports }: { reports: ExtractedReport[] }) {
  if (reports.length === 0) return <Empty />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {reports.map((report) => (
        <div key={report.document.id}>
          {reports.length > 1 && <FileCaption filename={report.document.filename} />}
          <Financials financials={report.financials} />
        </div>
      ))}
    </div>
  );
}

function Financials({ financials }: { financials: ExtractedFinancials | null }) {
  if (!financials || !financials.data) return <Empty />;
  const data = financials.data;
  const firstPeriod = data.periods?.[0];
  const items = firstPeriod?.line_items ?? {};
  const deltas = data.yoy_deltas ?? {};
  return (
    <div>
      <FactRow label="Stored under fiscal year" value={financials.period} />
      <FactRow label="Period printed in the figures" value={firstPeriod?.period_label} />
      {Object.keys(items).map((key) => (
        <FactRow key={key} label={humanize(key)} value={formatNumber(items[key])} />
      ))}
      {Object.keys(deltas).map((key) => (
        <FactRow
          key={key}
          label={humanize(key).replace(' pct', ' (year on year)')}
          value={deltas[key] != null ? `${deltas[key]}%` : null}
        />
      ))}
      <FactRow label="Currency" value={data.currency} />
      <FactRow label="Unit" value={data.denomination} />
      <FactRow label="Version" value={financials.version} />
    </div>
  );
}

/** The contents page belongs to one report, so each file gets its own. */
function ContentsPagesPerReport({ reports }: { reports: ExtractedReport[] }) {
  if (reports.length === 0) return <Empty />;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {reports.map((report) => (
        <div key={report.document.id}>
          {reports.length > 1 && <FileCaption filename={report.document.filename} />}
          <ContentsPage detail={report.contents_page} />
        </div>
      ))}
    </div>
  );
}

// Where the contents page was read from, in plain words.
const CONTENTS_SOURCE_WORDS: Record<string, string> = {
  vision: "the report's contents page",
  bookmarks: "the PDF's bookmarks",
  user_upload: 'your upload',
  docx_contents: "the Word file's contents page",
  docx_headings: "the Word file's headings",
  docx_ai: 'the Word file (read by AI)',
};

/** "the report's contents page" for a known source; the raw value otherwise; null for none. */
function contentsSourceWords(source: string | undefined): string | null {
  if (!source || source === 'none') return null;
  return CONTENTS_SOURCE_WORDS[source] ?? source;
}

export function ContentsPage({ detail }: { detail: ReportOutlineDetail | null }) {
  if (!detail) return <Empty text="No contents page was stored for this report." />;
  return (
    <div>
      <FactRow label="Found" value={detail.found ? 'Yes' : 'No'} />
      <FactRow label="Read from" value={contentsSourceWords(detail.source)} />
      <FactRow label="Confidence" value={detail.confidence} />
      <FactRow label="Contents page number(s)" value={detail.pages?.join(', ')} />
      <FactRow label="Pages in the report" value={detail.page_count} />
      <FactRow label="Why it was not found" value={detail.reason} />
      <FactRow label="Checks that failed" value={detail.failed_checks?.join(', ')} />
      <FactRow label="Read on" value={formatDate(detail.extracted_at ?? null)} />
      {detail.entries && detail.entries.length > 0 && <ContentsEntries entries={detail.entries} />}
    </div>
  );
}

// What a message is called when the report has no section for it.
const MESSAGE_ROLE_NAMES: Record<LeadershipMessage['role'], string> = {
  chairman: "Chairman's message",
  ceo: "CEO's message",
  about: 'About the company',
  leader: "Leader's message",
};

/** Whether each leadership message was read from this report. Informs only: no text. */
export function LeadershipMessagesFound({ messages }: { messages: LeadershipMessages }) {
  return (
    <div>
      {messages.items.map((item, index) => (
        <FactRow
          key={`${item.role}-${index}`}
          label={item.title || MESSAGE_ROLE_NAMES[item.role]}
          value={item.found ? 'Found' : 'Not found'}
        />
      ))}
    </div>
  );
}

/** The contents page lines, indented by level and folded when long. */
function ContentsEntries({ entries }: { entries: ReportOutlineEntry[] }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? entries : entries.slice(0, OUTLINE_FOLD_AT);
  return (
    <div style={{ marginTop: 10 }}>
      {visible.map((entry, index) => (
        <div
          key={index}
          dir="auto"
          style={{
            ...bodyStyle,
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            paddingInlineStart: ((entry.level ?? 1) - 1) * 18,
            fontWeight: entry.level === 1 ? 700 : 400,
          }}
        >
          <span>{entry.title_verbatim || entry.title}</span>
          <span style={{ color: '#9BA3C4' }}>{entry.page ?? ''}</span>
        </div>
      ))}
      {entries.length > OUTLINE_FOLD_AT && (
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          style={{ marginTop: 6, fontSize: 11.5, fontWeight: 700, color: '#4040C8', background: 'none', border: 0, cursor: 'pointer', padding: 0 }}
        >
          {showAll ? 'Show less' : `Show all ${entries.length}`}
        </button>
      )}
    </div>
  );
}

function FlatOutline({ outline }: { outline: string[] }) {
  if (outline.length === 0) return <Empty />;
  return (
    <ol style={{ ...bodyStyle, margin: 0, paddingInlineStart: 20 }}>
      {outline.map((title, index) => (
        <li key={index} dir="auto">{title}</li>
      ))}
    </ol>
  );
}

export function Sections({ sections }: { sections: ExtractedSection[] }) {
  if (sections.length === 0) return <Empty text="No sections were created from this report." />;
  return (
    <div>
      {sections.map((section) => (
        <FactRow
          key={section.section_code}
          label={section.title ?? section.section_code}
          value={
            section.mode
              ? `${section.mode}${section.mode_confirmed ? ' (confirmed)' : ' (not confirmed)'}`
              : 'No mode chosen'
          }
        />
      ))}
    </div>
  );
}

export function Departments({ departments }: { departments: ExtractedDepartments | null }) {
  const raw = departments?.raw ?? [];
  if (raw.length === 0) return <Empty text="No departments were suggested from this report." />;
  const mapped = departments?.mapped ?? [];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {departments?.dismissed && (
        <div style={{ ...bodyStyle, color: '#9BA3C4' }}>These suggestions were dismissed.</div>
      )}
      {raw.map((department) => (
        <DepartmentCard
          key={department.name}
          department={department}
          matched={mapped.find((item) => item.name === department.name) ?? null}
        />
      ))}
    </div>
  );
}

function DepartmentCard({
  department,
  matched,
}: {
  department: NonNullable<ExtractedDepartments['raw']>[number];
  matched: NonNullable<ExtractedDepartments['mapped']>[number] | null;
}) {
  const matchText = !matched
    ? 'Not matched yet'
    : matched.department_id
      ? 'Matches an existing department'
      : 'No matching department';
  return (
    <div style={{ border: '1px solid #ECEEF8', borderRadius: 10, padding: '10px 12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
        <span dir="auto" style={{ fontSize: 12.5, fontWeight: 800, color: '#1A1D2E' }}>
          {department.rank != null ? `${department.rank}. ` : ''}
          {department.name}
        </span>
        <span style={{ ...pillStyle, background: '#F1F2F8', color: '#5A6080' }}>{matchText}</span>
      </div>
      {department.reason && <p dir="auto" style={{ ...bodyStyle, marginTop: 4 }}>{department.reason}</p>}
      {department.evidence && (
        <p dir="auto" style={{ ...bodyStyle, marginTop: 4, color: '#5A6080', fontStyle: 'italic' }}>
          “{department.evidence}”
        </p>
      )}
    </div>
  );
}

function FileCaption({ filename }: { filename: string }) {
  return (
    <div dir="auto" style={{ fontSize: 11.5, fontWeight: 700, color: '#5A6080', marginBottom: 4 }}>
      {filename}
    </div>
  );
}

/** "net_profit_change_pct" → "Net profit change pct". */
function humanize(key: string): string {
  const words = key.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatNumber(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value.toLocaleString();
}

function formatDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
