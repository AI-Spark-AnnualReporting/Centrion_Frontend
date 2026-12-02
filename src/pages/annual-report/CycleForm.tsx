import { useEffect, useRef, useState } from 'react';
import { sarCycles, adminConsole, companies } from '@/lib/api';
import { useLicenseRoom } from '@/components/license/useLicenseRoom';
import { LimitHint } from '@/components/license/LimitHint';
import { useAuth } from '@/context/AuthContext';
import { toast } from '@/hooks/use-toast';
import { YearPicker } from '@/components/shared/YearPicker';
import { validateCycleForm, type CycleField, type CycleFormErrors } from '@/lib/cycleFormValidation';
import { formatFiscalPeriod, getFiscalPeriod } from '@/lib/fiscalPeriod';
import type { ContentLanguage, CreateCyclePayload, Cycle } from '@/types/cycles';
import type { AdminUserRow } from '@/types/admin';

const PRIMARY = '#4040C8';

const WORKFLOW_STEPS = [
  'Admin creates the cycle — sets the name, fiscal year, deadline, and assigns a Project Manager',
  'PM configures the cycle — writes the kickoff brief, adds department timelines, activates it',
  'Department lead curates & reviews — refines the AI-generated questions for their department and reviews each answer',
  'Departments answer AI-generated questions — each department submits their narrative',
  'PM reviews & generates the final report',
];

const FIELD_ORDER: CycleField[] = ['name', 'fiscalYear', 'projectManager', 'deadline'];

/** Label shown in the summary list, and the id of the input it jumps to. */
const FIELD_INFO: Record<CycleField, { label: string; inputId: string }> = {
  name: { label: 'Cycle Name', inputId: 'cycle-name' },
  fiscalYear: { label: 'Fiscal Year', inputId: 'cycle-fiscal-year' },
  projectManager: { label: 'Project Manager', inputId: 'cycle-project-manager' },
  deadline: { label: 'Submission Deadline', inputId: 'cycle-deadline' },
};

/** id of the message under a field, used by aria-describedby. */
function errorIdFor(field: CycleField): string {
  return `${FIELD_INFO[field].inputId}-error`;
}

/** Small red message with an icon, shown right under a wrong field. */
function FieldError({ field, message }: { field: CycleField; message?: string }) {
  if (!message) return null;
  return (
    <div id={errorIdFor(field)} className="cf-field-err">
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <circle cx="6" cy="6" r="5.25" stroke="currentColor" strokeWidth="1.3" />
        <path d="M6 3.4v3.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="6" cy="8.6" r=".8" fill="currentColor" />
      </svg>
      <span>{message}</span>
    </div>
  );
}

/** Puts the cursor in a field and scrolls it into view. */
function focusField(field: CycleField) {
  const el = document.getElementById(FIELD_INFO[field].inputId);
  if (!el) return;
  el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  el.focus({ preventScroll: true });
}

/** The fields that are wrong right now, in on-screen order. */
function getWrongFields(errors: CycleFormErrors): CycleField[] {
  return FIELD_ORDER.filter((f) => errors[f]);
}

/** Body of the error toast: one line per wrong field, field name in bold. */
function ToastErrorList({ errors }: { errors: CycleFormErrors }) {
  return (
    <ul className="mt-1.5 flex flex-col gap-1.5" data-testid="cycle-error-toast-list">
      {getWrongFields(errors).map((f) => (
        <li key={f} className="flex gap-2 text-[12px] leading-snug text-[#4B5068]">
          <span aria-hidden="true" className="mt-[6px] h-[5px] w-[5px] shrink-0 rounded-full bg-[#E5484D]" />
          <span>
            <span className="font-semibold text-[#1A1D2E]">{FIELD_INFO[f].label}:</span> {errors[f]}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** How long the error toasts stay up: twice the app's normal 5 s, time to read a list. */
const ERROR_TOAST_MS = 10000;

/** One fixed id, so a second click replaces the toast instead of stacking another. */
const ERROR_TOAST_ID = 'cycle-form-errors';

/** Title, list and style of the "Fix N things" toast. */
function buildFieldErrorToast(errors: CycleFormErrors) {
  const count = getWrongFields(errors).length;
  return {
    variant: 'destructive' as const,
    duration: ERROR_TOAST_MS,
    title: `Fix ${count} ${count === 1 ? 'thing' : 'things'} to create this cycle`,
    description: <ToastErrorList errors={errors} />,
  };
}

function GroupHeading({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 11,
        fontWeight: 800,
        color: '#1A1D2E',
        textTransform: 'uppercase',
        letterSpacing: '.4px',
        margin: '4px 0 12px',
      }}
    >
      {children}
    </div>
  );
}

// Collapsible "Create Reporting Cycle" card — mirrors the ESG Validator form on
// the Reports page. Sits above the cycles list; calls onCreated after a
// successful create so the parent can refresh the list.
export default function CycleForm({ onCreated }: { onCreated: (cycle: Cycle) => void }) {
  // Collapsed on arrival: creating a cycle is the rare action, reading the
  // list below is the common one, and expanded this card pushes the list off
  // the first screen.
  const [open, setOpen] = useState(false);

  const [name, setName] = useState('');
  const [fiscalYear, setFiscalYear] = useState<number | null>(null);
  const [contentLanguage, setContentLanguage] = useState<ContentLanguage>('english');
  // Spark staff run the cycles they create for a client, so they are the PM by
  // default. Client PMs stay in the list below — this is a starting point, not a
  // lock. Every other role opens on the placeholder exactly as before.
  const { user } = useAuth();
  const isSpark = user?.role === 'spark_internal';
  const [projectManagerId, setProjectManagerId] = useState(
    isSpark ? (user?.user_id ?? '') : '',
  );
  const [submissionDeadline, setSubmissionDeadline] = useState('');
  // The company's fiscal year-end month (from onboarding). The cycle's start/end
  // dates are no longer asked for — they are filled with the fiscal period of the
  // picked year (the DB still requires them; nothing downstream reads them).
  // undefined = still loading, null = unknown (falls back to December).
  const [yearEndMonth, setYearEndMonth] = useState<number | null | undefined>(undefined);
  const companyRequested = useRef(false);

  const [pms, setPms] = useState<AdminUserRow[]>([]);
  const [busy, setBusy] = useState(false);
  // License: every new cycle counts as one annual report.
  const annualRoom = useLicenseRoom('annual', 'Annual Reports');
  // Field errors stay hidden until the first Create click, then update live as
  // each field is fixed.
  const [showErrors, setShowErrors] = useState(false);
  // The open "Fix N things" toast, so it can be updated or closed as fields are
  // fixed. null once it is closed (timed out, X clicked, or everything fixed).
  const errorToast = useRef<ReturnType<typeof toast> | null>(null);

  // YYYY-MM-DD in local time — used as the deadline input's `min` so past dates can't be picked
  const today = new Date().toLocaleDateString('en-CA');

  useEffect(() => {
    // Company-scoped PMs via the Centriyon admin endpoint (the SAR endpoint
    // returned PMs across every company). These user IDs are shared with SAR,
    // so they're valid as the cycle's project_manager_id.
    adminConsole
      .listUsers({ role: 'project_manager' })
      .then((res: unknown) => {
        const list = Array.isArray(res)
          ? res
          : Array.isArray((res as { users?: AdminUserRow[] })?.users)
            ? (res as { users: AdminUserRow[] }).users
            : [];
        // Filter to PMs client-side too — the backend doesn't reliably honour
        // the ?role=project_manager query param (it returned admins as well).
        setPms(list.filter((u) => u.role === 'project_manager'));
      })
      .catch(() => setPms([]));
  }, []);

  // Load the fiscal year-end month once, the first time the card is opened —
  // not on page load, so the cycles list doesn't pay for it.
  useEffect(() => {
    if (!open || companyRequested.current) return;
    companyRequested.current = true;
    companies
      .getMyCompany()
      .then((company) => setYearEndMonth(company?.fiscal_year_end_month ?? null))
      .catch(() => setYearEndMonth(null));
  }, [open]);

  // The fiscal period of the picked year, e.g. 1 Jul 2024 – 30 Jun 2025.
  const fiscalPeriod = fiscalYear !== null ? getFiscalPeriod(fiscalYear, yearEndMonth) : null;

  // Every problem at once (not just the first), so one click shows the full list.
  const allErrors = validateCycleForm({ name, fiscalYear, projectManagerId, submissionDeadline }, today);
  const errors: CycleFormErrors = showErrors ? allErrors : {};
  // A string version of the errors, so the effect below runs only when they change.
  const errorsKey = JSON.stringify(allErrors);

  // Keep the open error toast in step with the form: fewer lines as fields are
  // fixed, and gone once nothing is wrong. Does nothing if the toast is closed.
  useEffect(() => {
    const open = errorToast.current;
    if (!open) return;
    const current: CycleFormErrors = JSON.parse(errorsKey);
    if (getWrongFields(current).length === 0) {
      open.dismiss();
      errorToast.current = null;
      return;
    }
    open.update({ id: open.id, ...buildFieldErrorToast(current) });
  }, [errorsKey]);

  /** Shows (or replaces) the "Fix N things" toast for the given errors. */
  const showFieldErrorToast = (current: CycleFormErrors) => {
    errorToast.current = toast({
      id: ERROR_TOAST_ID,
      ...buildFieldErrorToast(current),
      onOpenChange: (isOpen) => {
        if (!isOpen) errorToast.current = null;
      },
    });
  };

  const reset = () => {
    setName('');
    setFiscalYear(null);
    setContentLanguage('english');
    setProjectManagerId('');
    setSubmissionDeadline('');
    setShowErrors(false);
  };

  const submit = async () => {
    if (busy) return;
    const wrongFields = getWrongFields(allErrors);
    if (wrongFields.length > 0 || fiscalYear === null) {
      setShowErrors(true);
      showFieldErrorToast(allErrors);
      if (wrongFields.length > 0) focusField(wrongFields[0]);
      return;
    }
    setBusy(true);
    try {
      // Falls back to a December year-end if the company couldn't be loaded.
      const period = getFiscalPeriod(fiscalYear, yearEndMonth);
      const payload: CreateCyclePayload = {
        cycle_name: name.trim(),
        fiscal_year: fiscalYear,
        project_manager_id: projectManagerId,
        start_date: period.startDate,
        end_date: period.endDate,
        submission_deadline: submissionDeadline,
        content_language: contentLanguage,
      };
      const cycle = await sarCycles.create(payload);
      reset();
      onCreated(cycle);
    } catch (e) {
      toast({
        id: ERROR_TOAST_ID,
        variant: 'destructive',
        duration: ERROR_TOAST_MS,
        title: "Couldn't create the cycle",
        description: e instanceof Error && e.message ? e.message : 'Something went wrong on our side. Please try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ marginBottom: 16, overflow: 'hidden' }}>
      {/* Header — collapsible, mirrors the ESG Validator card */}
      <div
        style={{
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          cursor: 'pointer',
          borderBottom: open ? '1px solid #ECEEF8' : 'none',
        }}
        onClick={() => setOpen(!open)}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        // Now that the card starts closed this header is the ONLY way into the
        // form, so it has to work without a mouse. Enter and Space both toggle,
        // and Space has its page-scroll default suppressed.
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 28, height: 28, borderRadius: '50%', background: PRIMARY, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
              <rect x="2" y="1.5" width="10" height="11" rx="1.5" stroke="white" strokeWidth="1.3" />
              <path d="M4.5 5h5M4.5 7.5h5M4.5 10h3" stroke="white" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#1A1D2E' }}>Create Reporting Cycle</div>
            <div style={{ fontSize: 11, color: '#5A6080' }}>Define the cycle, assign a Project Manager, and set the deadline</div>
          </div>
        </div>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" style={{ transform: open ? 'rotate(180deg)' : 'rotate(0)', transition: '.2s', marginTop: 4 }}>
          <path d="M3 5l4 4 4-4" stroke="#5A6080" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>

      {open && (
        <div className="cf-form" style={{ padding: '18px 20px' }}>
          {/* Workflow explainer */}
          <div
            style={{
              background: 'rgba(64,64,200,.05)',
              border: '1px solid rgba(64,64,200,.18)',
              borderRadius: 12,
              padding: '12px 16px',
              marginBottom: 18,
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 800, color: PRIMARY, marginBottom: 6 }}>How the cycle workflow works</div>
            <ol style={{ margin: 0, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {WORKFLOW_STEPS.map((s, i) => (
                <li key={i} style={{ fontSize: 11, color: '#3A3F5C', lineHeight: 1.5 }}>{s}</li>
              ))}
            </ol>
          </div>

          {/* Cycle Information */}
          <GroupHeading>Cycle Information</GroupHeading>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1.2fr', gap: 12, marginBottom: 18 }}>
            <div className="fl" style={{ marginBottom: 0 }}>
              <label className="fl-label" htmlFor="cycle-name">Cycle Name *</label>
              <input
                id="cycle-name"
                className={errors.name ? 'inp inp-error' : 'inp'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. FY2025 Annual Report"
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? errorIdFor('name') : undefined}
              />
              <FieldError field="name" message={errors.name} />
            </div>
            <div className="fl" style={{ marginBottom: 0 }}>
              <label className="fl-label" htmlFor="cycle-fiscal-year">Fiscal Year *</label>
              <YearPicker
                id="cycle-fiscal-year"
                value={fiscalYear}
                onChange={setFiscalYear}
                invalid={Boolean(errors.fiscalYear)}
                describedBy={errors.fiscalYear ? errorIdFor('fiscalYear') : undefined}
              />
              <FieldError field="fiscalYear" message={errors.fiscalYear} />
              {/* Shows what the picked year means for THIS company's fiscal calendar.
                  Waits for the company so it never flashes a wrong (December) period. */}
              {!errors.fiscalYear && fiscalPeriod && yearEndMonth !== undefined && (
                <div style={{ fontSize: 11, color: '#5A6080', marginTop: 6 }}>
                  Covers {formatFiscalPeriod(fiscalPeriod)}
                </div>
              )}
            </div>
            <div className="fl" style={{ marginBottom: 0 }}>
              <label className="fl-label">Content Language *</label>
              <div className="tabs" style={{ marginBottom: 0 }}>
                <button type="button" className={`tab ${contentLanguage === 'english' ? 'act' : ''}`} onClick={() => setContentLanguage('english')}>English</button>
                <button type="button" className={`tab ${contentLanguage === 'arabic' ? 'act' : ''}`} onClick={() => setContentLanguage('arabic')}>العربية</button>
              </div>
            </div>
          </div>

          {/* Project Manager + Submission Deadline share one row. The cycle start/end
              dates are no longer asked for (filled from the fiscal period on submit). */}
          <GroupHeading>Project Manager &amp; Deadline</GroupHeading>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginBottom: 18 }}>
            <div className="fl" style={{ marginBottom: 0 }}>
              <label className="fl-label" htmlFor="cycle-project-manager">Project Manager *</label>
              <select
                id="cycle-project-manager"
                className={errors.projectManager ? 'inp sel inp-error' : 'inp sel'}
                value={projectManagerId}
                onChange={(e) => setProjectManagerId(e.target.value)}
                aria-invalid={errors.projectManager ? true : undefined}
                aria-describedby={errors.projectManager ? errorIdFor('projectManager') : undefined}
              >
                <option value="">Select a Project Manager</option>
                {isSpark && user?.user_id && (
                  <option value={user.user_id}>{user.full_name} (you)</option>
                )}
                {pms.map((pm) => {
                  const id = pm.user_id || pm.id;
                  return (
                    <option key={id} value={id}>{pm.full_name}</option>
                  );
                })}
              </select>
              <FieldError field="projectManager" message={errors.projectManager} />
            </div>
            <div className="fl" style={{ marginBottom: 0 }}>
              <label className="fl-label" htmlFor="cycle-deadline">Submission Deadline *</label>
              <input
                id="cycle-deadline"
                className={errors.deadline ? 'inp inp-error' : 'inp'}
                aria-invalid={errors.deadline ? true : undefined}
                aria-describedby={errors.deadline ? errorIdFor('deadline') : undefined}
                type="date"
                min={today}
                value={submissionDeadline}
                onChange={(e) => {
                  const v = e.target.value;
                  // Native date inputs fire onChange with an empty string on every
                  // keystroke while a segment (day/month/year) is still incomplete —
                  // committing that would reset the whole field mid-type. Only commit
                  // once the date is fully valid; a real clear is caught on blur.
                  if (!v) return;
                  if (v < today) return;
                  setSubmissionDeadline(v);
                }}
                onBlur={(e) => {
                  if (!e.target.value) setSubmissionDeadline('');
                }}
              />
              <FieldError field="deadline" message={errors.deadline} />
            </div>
          </div>

          {/* Reporting sector + company profile (listed/private, Shariah,
              subsidiaries, sukuk) are set once at onboarding and the cycle
              inherits them from the company — no longer collected here. */}


          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginTop: 18 }}>
            <LimitHint room={annualRoom} />
            {annualRoom.blocked && (
              <span style={{ fontSize: 11.5, color: '#9BA3C4', maxWidth: 320 }}>{annualRoom.reason}</span>
            )}
            {/* Stays enabled for missing fields; submit() reports the first one
                so the click is never a silent no-op. Greyed out only when the
                license has no room (the reason is shown next to it). */}
            <button className="btn bp" type="button" onClick={submit} disabled={busy || annualRoom.blocked}>
              {busy ? 'Creating…' : 'Create Cycle'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
