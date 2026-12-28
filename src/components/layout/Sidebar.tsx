import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useFeatureAccess } from '@/lib/features';
import type { FeatureKey } from '@/constants/features';
import { isAdminLevel, type BackendRole } from '@/constants/roles';
import { SECTIONS, SECTION_KEYS } from '@/constants/spark-sections';
import { sparkPlans } from '@/lib/api';
import { IS_ON_PREM } from '@/lib/deployment';
import { isSettingsPath } from '@/components/admin/SettingsTabs';
import { loadCompanyLicense, subscribeCompanyLicense } from '@/lib/license-cache';
import type { CompanyLicense } from '@/types/license';

// Sub-sections shown when the "Reports" item is expanded — mirrors the report
// generation flows offered on the Reports page. (ESG Validator lives under
// "Reports Validation" instead — see REPORTS_VALIDATION_CHILDREN below.)
// Spark staff are an admin for every company's ANNUAL REPORT, not general-purpose
// admins — so they get the directory, an Annual Report tab, the three
// cross-cutting workspaces below, Upload Previous Reports (to see which annual
// reports the chosen company has uploaded), and nothing else.
// Keys are NAV_ITEMS keys: AI Copilot, Communication Hub, Document Bank,
// Upload Previous Reports. The
// annual report is NOT one of them and can't be: this set is only ever consulted
// against top-level NAV_ITEMS, while `annual` is a REPORT_CHILDREN key nested
// under Reports — which spark never sees. Hence its own hand-rolled tab below,
// the same shape as the Companies button.
const SPARK_NAV_KEYS = new Set(['ai', 'comms', 'docs', 'uploadReports']);

const REPORT_CHILDREN: { key: string; label: string; path: string; featureKey: FeatureKey; end?: boolean; allowedRoles?: ('admin' | 'ir')[] }[] = [
  { key: 'quarterly', label: 'Quarterly', path: '/reports/quarterly', featureKey: 'quarterly_report' },
  { key: 'earnings', label: 'Earnings', path: '/earnings/setup', featureKey: 'earnings_report' },
  // Annual cycles are only managed in-app (admin/ir). Spark reaches the same
  // page through its own top-level tab, so it is deliberately not in this list —
  // it would be a second entry for the one route. Every other role's
  // annual_report access lives in the spark_studio workspace app, reached via
  // the app switcher — not a per-item deep link.
  { key: 'annual', label: 'Annual', path: '/annual-report', featureKey: 'annual_report', allowedRoles: ['admin', 'ir'] },
  // The board-report builder. Its own top-level path rather than a child of
  // /annual-report, so opening it doesn't also light up "Annual" (that item
  // matches on prefix, and must keep matching /annual-report/cycles/...). Its
  // own feature key (board_report) — gated independently of Annual Report,
  // no role restriction (unlike annual, it's not admin/ir-only).
  { key: 'board', label: 'Board Report', path: '/board-report', featureKey: 'board_report' },
];

// Sub-sections shown when the "Reports Validator" item is expanded — the
// three validation/compliance-checking tools, kept separate from the report
// generation flows above so "Reports" isn't overloaded with unrelated tools.
// featureKey is optional: Annual Report Validator is gated by role instead
// (adminOnly), not a visible_features flag — it has no backend feature-key
// plumbing yet, so a featureKey here would fail closed for everyone (see the
// board_report warning in constants/features.ts).
const REPORTS_VALIDATION_CHILDREN: { key: string; label: string; path: string; featureKey?: FeatureKey; adminOnly?: boolean; end?: boolean }[] = [
  // `end` → highlight only on an exact /reports match, so this isn't also
  // "active" on /reports/quarterly (which startsWith('/reports')).
  { key: 'esg', label: 'ESG Validator', path: '/reports', featureKey: 'esg_validator', end: true },
  { key: 'compliance', label: 'Compliance Validation', path: '/compliance', featureKey: 'compliance_validation' },
  // Native to Centriyon (unlike Spark's own button under Companies, which
  // hands off to the SAR app — it has no company context to reach this from).
  // This is the admin-side entry point, reached once an admin is already
  // inside their own company.
  // Also needs the company's license to include the module (see isModuleShownByLicense).
  { key: 'annual-report-validator', label: 'Annual Report Validator', path: '/annual-report-validator', adminOnly: true },
  // A Word document into Arabic. No license module: every client admin.
  { key: 'translator', label: 'Translator', path: '/translator', adminOnly: true },
];

// Annual Report Validator is a licensed module with no feature key, so the
// sidebar asks the license itself (client admins only — Spark staff are never
// limited). Shown when the license has the module, even if expired or locked,
// so old validations can still be opened; also shown for a key that doesn't
// match (read-only, like every other module). Hidden with no license yet or
// when the module isn't in it. The backend refuses new runs either way.
const VALIDATOR_MODULE = 'annual_report_validator';

function isModuleShownByLicense(data: CompanyLicense | null, moduleKey: string): boolean {
  if (!data || data.status === 'none') return false;
  if (data.status === 'invalid') return true;
  return data.modules.includes(moduleKey);
}

// Sub-sections shown when the "Profile" item is expanded — User Profile
// (personal info) and Company Profile (company details + brand identity,
// merged in — see CompanyProfilePage). Both share the parent's "profile"
// featureKey, so no per-child filtering is needed here.
const PROFILE_CHILDREN: { key: string; label: string; path: string; end?: boolean }[] = [
  { key: 'user', label: 'User Profile', path: '/profile', end: true },
  { key: 'company', label: 'Company Profile', path: '/profile/company' },
];

// Admin Console sub-sections — mirror the pages under /admin-console. Shown only
// to admins as an expandable nav item (same pattern as Reports). `end` marks the
// index route so it's only "active" on an exact match.
// Overview isn't listed — clicking the "Admin Console" parent lands on it.
//
// allowedRoles is BackendRole[], not REPORT_CHILDREN's ('admin' | 'ir')[] — that
// narrower type forces a cast at the filter, which would exclude spark_internal
// by accident rather than by intent. Here it is the intent, so it should be
// stated in the type.
const ADMIN_CHILDREN: {
  key: string;
  label: string;
  path: string;
  end?: boolean;
  allowedRoles?: BackendRole[];
  activeWhen?: (pathname: string) => boolean;   // when one item covers several pages (Settings)
}[] = [
  // Spark staff see it too (boss's ask, 2026-11-10): they hand out the logins
  // Spark makes for a client, so they need every user's email and the Show
  // button for a waiting user's temporary password. The backend already lets
  // them in for the company they are acting as.
  {
    key: 'users',
    label: 'Users & Roles',
    path: '/admin-console/users',
    allowedRoles: ['admin', 'spark_internal'],
  },
  { key: 'departments', label: 'Departments', path: '/admin-console/departments' },
  // Cloud only: on-premises installs use license keys (the License card).
  ...(IS_ON_PREM ? [] : [
    // One item for the Subscription | Usage | Billing tabs (SettingsTabs).
    { key: 'settings', label: 'Settings', path: '/admin-console/subscription', allowedRoles: ['admin'] as BackendRole[],
      activeWhen: isSettingsPath },
  ]),
];

// Explicitly typed (like REPORT_CHILDREN / ADMIN_CHILDREN above) because only
// some items carry `adminOnly` — inferred, the array element would be a union
// and reading .adminOnly off it wouldn't compile.
const NAV_ITEMS: {
  section: string;
  items: {
    key: string;
    label: string;
    path: string;
    icon: string;
    badge: { cls: string; text: string } | null;
    adminOnly?: boolean;
    // Gated against visible_features (see useFeatureAccess). Items without
    // one (Profile, Upload Reports, Brand Identity) stay purely role-gated.
    featureKey?: FeatureKey;
  }[];
}[] = [
  {
    section: 'IR System',
    items: [
      { key: 'dashboard', label: 'Command Center', path: '/dashboard', icon: 'grid', badge: null, featureKey: 'command_center' },
      { key: 'reports', label: 'Reports', path: '/reports/quarterly', icon: 'doc', badge: null },
      { key: 'reportsValidation', label: 'Reports Validator', path: '/reports', icon: 'shield', badge: null },
      { key: 'kpi', label: 'KPI Normalizer', path: '/kpi', icon: 'chart', badge: null, featureKey: 'kpi_normalizer' },
      { key: 'ai', label: 'AI Copilot', path: '/ai', icon: 'chat', badge: null, featureKey: 'ai_copilot' },
    ],
  },
  {
    section: 'Stakeholders',
    items: [
      // The one calendar: board/investor meetings plus the derived disclosure
      // deadlines the separate "IR Calendar" item used to carry.
      { key: 'meetings', label: 'Board & Meetings', path: '/meetings', icon: 'calchk', badge: null, featureKey: 'board_meetings' },
      { key: 'stakeholders', label: 'Leadership', path: '/stakeholders', icon: 'people', badge: null, featureKey: 'leadership' },
      { key: 'comms', label: 'Communication Hub', path: '/comms', icon: 'mail', badge: null, featureKey: 'communication_hub' },
    ],
  },
  {
    section: 'Workspace',
    items: [
      { key: 'docs', label: 'Document Bank', path: '/docs', icon: 'file', badge: null, featureKey: 'document_bank' },
      { key: 'questions', label: 'Questions Bank', path: '/questions', icon: 'question', badge: null, featureKey: 'questions_bank' },
      // Expandable — see PROFILE_CHILDREN (User Profile / Company Profile,
      // the latter now including what used to be the standalone Brand
      // Identity page).
      { key: 'profile', label: 'Profile', path: '/profile', icon: 'user', badge: null, featureKey: 'profile' },
      // The onboarding upload step, reachable after the fact. Admin-only —
      // not part of the 16-feature catalogue, stays purely role-gated.
      { key: 'uploadReports', label: 'Upload Previous Reports', path: '/upload-reports', icon: 'file', badge: null, adminOnly: true },
    ],
  },
];

const icons: Record<string, JSX.Element> = {
  grid: <svg viewBox="0 0 13 13" fill="none"><rect x=".5" y=".5" width="5" height="5" rx=".7" stroke="currentColor" strokeWidth="1.2"/><rect x="7.5" y=".5" width="5" height="5" rx=".7" stroke="currentColor" strokeWidth="1.2"/><rect x=".5" y="7.5" width="5" height="5" rx=".7" stroke="currentColor" strokeWidth="1.2"/><rect x="7.5" y="7.5" width="5" height="5" rx=".7" stroke="currentColor" strokeWidth="1.2"/></svg>,
  doc: <svg viewBox="0 0 13 13" fill="none"><rect x="1" y="1" width="11" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2"/><path d="M3.5 5h6M3.5 7.5h6M3.5 10h4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round"/></svg>,
  chart: <svg viewBox="0 0 13 13" fill="none"><path d="M1.5 9.5l3-3.5 2 2.5L9 5l3 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/><rect x="1" y="1" width="11" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.2"/></svg>,
  shield: <svg viewBox="0 0 13 13" fill="none"><path d="M6.5 1.5L2 3.5v3.2c0 2.8 2 5 4.5 5.8 2.5-.8 4.5-3 4.5-5.8V3.5z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/></svg>,
  chat: <svg viewBox="0 0 13 13" fill="none"><path d="M6.5 1C3.5 1 1 3.2 1 5.9c0 1.4.6 2.6 1.6 3.5L2 11l2.8-1.3c.6.2 1.1.3 1.7.3 3 0 5.5-2.2 5.5-4.9S9.5 1 6.5 1z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/></svg>,
  mail: <svg viewBox="0 0 13 13" fill="none"><path d="M2 2h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4L2 11.5V3a1 1 0 0 1 0-.9z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/></svg>,
  people: <svg viewBox="0 0 13 13" fill="none"><circle cx="4" cy="4" r="2" stroke="currentColor" strokeWidth="1.2"/><circle cx="9" cy="4" r="2" stroke="currentColor" strokeWidth="1.2"/><path d="M1 11c0-1.7 1.3-3 3-3s3 1.3 3 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/><path d="M7.5 8.2c.4-.1.9-.2 1.5-.2 1.7 0 3 1.3 3 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>,
  file: <svg viewBox="0 0 13 13" fill="none"><path d="M2 1.5h6l3 3V12a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V2.5a1 1 0 0 1 1-1z" stroke="currentColor" strokeWidth="1.2"/><path d="M8 1.5v3h3" stroke="currentColor" strokeWidth="1.2"/></svg>,
  question: <svg viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.2"/><path d="M5 5.5C5 4.7 5.7 4 6.5 4S8 4.7 8 5.5c0 .6-.3 1.1-.8 1.4L7 7.5M7 9.5v.3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>,
  user: <svg viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="4.5" r="2.5" stroke="currentColor" strokeWidth="1.2"/><path d="M1.5 12c0-2.8 2.2-5 5-5s5 2.2 5 5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>,
  calchk: <svg viewBox="0 0 13 13" fill="none"><rect x="1" y="2" width="11" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.2"/><path d="M4 1v2M9 1v2M1 5.5h11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/><path d="M4.6 8.6l1.3 1.3 2.5-2.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>,
  building: <svg viewBox="0 0 13 13" fill="none"><path d="M2 12V2h5.5v10M7.5 5h3.5v7" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/><path d="M3.8 4h1.9M3.8 6.3h1.9M3.8 8.6h1.9M9.2 7.5h.01M9.2 9.5h.01M1 12h11" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>,
  server: <svg viewBox="0 0 13 13" fill="none"><rect x="1" y="1.5" width="11" height="4" rx="1" stroke="currentColor" strokeWidth="1.2"/><rect x="1" y="7.5" width="11" height="4" rx="1" stroke="currentColor" strokeWidth="1.2"/><path d="M3.5 3.5h.01M3.5 9.5h.01M6.5 3.5h3M6.5 9.5h3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>,
  plans: <svg viewBox="0 0 13 13" fill="none"><rect x="1" y="3" width="8" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2"/><path d="M4 1h7a1 1 0 0 1 1 1v8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/><path d="M3 6h4M3 8.3h2.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>,
  brand: <svg viewBox="0 0 13 13" fill="none"><path d="M2.5 11.5V3a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 10.5 3v8.5l-4-2.2-4 2.2z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/><circle cx="6.5" cy="5" r="1.4" stroke="currentColor" strokeWidth="1.2"/></svg>,
};

// Spark admin console (`spark_admin`), as the approved mockup
// (spark-sidebar-mockup.html, version A): every item has an icon in a soft
// tile; the overview and its three lists, then the money-and-access pages in
// their own "Licensing & billing" group — on-premises keys first, then the
// cloud plans, then the Enterprise requests. List labels come from SECTIONS so
// the sidebar can't disagree with the page it opens.
type SparkMenuItem = { key: string; label: string; hint?: string; path: string; icon: string };

const SECTION_ICONS: Record<string, string> = { companies: 'building', reports: 'doc', users: 'people' };

const SPARK_MAIN_ITEMS: SparkMenuItem[] = [
  { key: 'overview', label: 'Overview', path: '/spark', icon: 'grid' },
  ...SECTION_KEYS.map((key) => ({ key, label: SECTIONS[key].title, path: `/spark/${key}`, icon: SECTION_ICONS[key] ?? 'doc' })),
];

const SPARK_LICENSING_ITEMS: SparkMenuItem[] = [
  { key: 'licenses', label: 'Licenses', hint: 'On-premises keys', path: '/spark/licenses', icon: 'server' },
  { key: 'subscriptions', label: 'Subscriptions', hint: 'Cloud plans', path: '/spark/subscriptions', icon: 'plans' },
  { key: 'quotes', label: 'Quotes', hint: 'Enterprise requests', path: '/spark/quotes', icon: 'chat' },
  { key: 'ai-credits', label: 'AI credits', hint: 'Prices, packs and minimums', path: '/spark/ai-credits', icon: 'plans' },
  { key: 'ai-usage', label: 'AI usage', hint: 'vs OpenAI bill', path: '/spark/ai-credits/usage', icon: 'chart' },
];

/** Overview only on its own page; a list or page also on its sub-pages (e.g. the plan editor).
 *  AI credits too, or it would light up on AI usage (/spark/ai-credits/usage) as well. */
function isSparkItemActive(item: SparkMenuItem, pathname: string): boolean {
  if (item.key === 'overview' || item.key === 'ai-credits') return pathname === item.path;
  return pathname === item.path || pathname.startsWith(`${item.path}/`);
}

/** One Spark menu item: the icon in a soft tile, the name (and a short hint
 *  under it), and for Quotes the number of open requests. */
function SparkMenuButton({ item, active, onClick, count = 0 }: {
  item: SparkMenuItem; active: boolean; onClick: () => void; count?: number;
}) {
  return (
    <button type="button" className={`sb-item sb-spark-item ${active ? 'act' : ''}`} aria-current={active ? 'page' : undefined} onClick={onClick}>
      <span className="sb-spark-ic">{icons[item.icon]}</span>
      <span className="sb-spark-label">
        {item.label}
        {item.hint && <small>{item.hint}</small>}
      </span>
      {count > 0 && <span className="sb-spark-count" aria-label={`${count} open`}>{count}</span>}
    </button>
  );
}

export function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, actingCompany, leaveCompany } = useAuth();
  const { isVisible } = useFeatureAccess();

  // Spark staff work inside a company they choose. Until they have, every
  // tenant-scoped page below would render empty or 403, so the directory is the
  // only thing worth offering — ProtectedRoute bounces them there anyway.
  const isSpark = user?.role === 'spark_internal';
  const sparkAwaitingCompany = isSpark && !actingCompany;
  // Spark's platform owner belongs to no company: the whole tenant nav is
  // replaced by the Spark admin console.
  const isSparkAdmin = user?.role === 'spark_admin';

  // Excludes the bare '/reports' path — that's ESG Validator's route, now
  // under "Reports Validator" below — but still covers /reports/quarterly.
  const reportsActive =
    location.pathname.startsWith('/reports/') || location.pathname.startsWith('/earnings');
  // Only the client admin's sidebar depends on the license (see isModuleShownByLicense).
  const [companyLicense, setCompanyLicense] = useState<CompanyLicense | null>(null);
  useEffect(() => {
    if (user?.role !== 'admin') return;
    let cancelled = false;
    // Shared with the license banner and card: one request per page, not three.
    loadCompanyLicense()
      .then((data) => { if (!cancelled) setCompanyLicense(data); })
      .catch(() => { if (!cancelled) setCompanyLicense(null); });
    // A license activated / unlocked on the License card shows here at once.
    const unsubscribe = subscribeCompanyLicense((next) => { if (!cancelled) setCompanyLicense(next); });
    return () => { cancelled = true; unsubscribe(); };
  }, [user]); // user changes on refreshPermissions, e.g. right after a license is activated
  // spark_admin: how many Enterprise requests still need a plan (Quotes badge).
  // Rechecked on every page change, like the license banner.
  const [openQuotes, setOpenQuotes] = useState(0);
  useEffect(() => {
    if (!isSparkAdmin) return;
    let cancelled = false;
    sparkPlans
      .list({ quotes_only: true, offer_state: 'received', limit: 1 })   // new quotes only
      .then((page) => { if (!cancelled) setOpenQuotes(page.total); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [isSparkAdmin, location.pathname]);
  const [reportsOpen, setReportsOpen] = useState(reportsActive);

  const validationActive =
    location.pathname === '/reports' || location.pathname.startsWith('/compliance');
  const [validationOpen, setValidationOpen] = useState(validationActive);

  const adminActive = location.pathname.startsWith('/admin-console');
  const [adminOpen, setAdminOpen] = useState(adminActive);

  const profileActive = location.pathname.startsWith('/profile');
  const [profileOpen, setProfileOpen] = useState(profileActive);

  const handleNav = (path: string) => {
    navigate(path);
  };

  const visibleReportChildren = REPORT_CHILDREN.filter(
    (child) =>
      isVisible(child.featureKey) &&
      (!child.allowedRoles || (user && child.allowedRoles.includes(user.role as 'admin' | 'ir'))),
  );
  const visibleValidationChildren = REPORTS_VALIDATION_CHILDREN.filter(
    (child) =>
      (!child.featureKey || isVisible(child.featureKey)) &&
      (!child.adminOnly || isAdminLevel(user?.role)) &&
      (child.key !== 'annual-report-validator' || user?.role !== 'admin' ||
        isModuleShownByLicense(companyLicense, VALIDATOR_MODULE)),
  );
  const visibleAdminChildren = ADMIN_CHILDREN.filter(
    (child) => !child.allowedRoles || (!!user && child.allowedRoles.includes(user.role)),
  );

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const displayName = user?.full_name ?? 'Ahmad Al-Rashid';
  // Backend-resolved label, falling back to the raw role so a session stored
  // before the backend sent `display_role` still shows something.
  const displayRole = user?.display_role || user?.role || 'ESG Manager';
  const initials = (user?.full_name ?? 'AR')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <nav className="sb">
      <div className="sb-header">
        <div className="sb-logo">
          <div className="sb-lmark">
            <svg viewBox="0 0 14 14" fill="none" width="14" height="14">
              <rect x=".5" y=".5" width="5.5" height="5.5" rx="1" fill="white" />
              <rect x="8" y=".5" width="5.5" height="5.5" rx="1" fill="white" opacity=".4" />
              <rect x=".5" y="8" width="5.5" height="5.5" rx="1" fill="white" opacity=".4" />
              <rect x="8" y="8" width="5.5" height="5.5" rx="1" fill="white" />
            </svg>
          </div>
          <div>
            <div className="sb-lname">Centriyon</div>
          </div>
        </div>
      </div>
      {/* Sidebar search hidden until it's wired up. */}
      <div style={{ height: 10 }} />
      {isSpark && (
        <div>
          <div className="sb-sec">Spark</div>
          <button
            className={`sb-item ${location.pathname === '/companies' ? 'act' : ''}`}
            onClick={() => {
              // The directory is a company-less state: you are either inside a
              // client or choosing one. Clearing BEFORE navigating means the page
              // mounts already company-less, so the AppLayout key never flips and
              // the directory isn't fetched twice.
              leaveCompany();
              handleNav('/companies');
            }}
          >
            <span className="sb-ico">
              <svg viewBox="0 0 16 16" width="15" height="15" fill="none">
                <rect x="2" y="5" width="5" height="9" rx="1" stroke="currentColor" strokeWidth="1.2" />
                <rect x="9" y="2" width="5" height="12" rx="1" stroke="currentColor" strokeWidth="1.2" />
              </svg>
            </span>
            Companies
          </button>
          {/* The Annual Report Validator checks an EXTERNAL report against the
              brief, concept messages and tone uploaded with it - it belongs to
              no client, so it is offered with or without one picked. */}
          <button
            className={`sb-item ${location.pathname === '/annual-report-validator' ? 'act' : ''}`}
            onClick={() => handleNav('/annual-report-validator')}
          >
            {icons.doc}
            Annual Report Validator
          </button>
          {/* Spark's sidebar has no Validators group, so the Translator gets
              its own entry here. Like the validator it belongs to no client,
              so it is offered with or without one picked. Free for Spark;
              the page asks about the cost before each translation. */}
          <button
            className={`sb-item ${location.pathname === '/translator' ? 'act' : ''}`}
            onClick={() => handleNav('/translator')}
          >
            {icons.doc}
            Translator
          </button>
          {/* With no client open, the Hub lists only the pages shared with this
              person. Once one is open, the usual Hub item below takes over. */}
          {sparkAwaitingCompany && isVisible('communication_hub') && (
            <button
              className={`sb-item ${/^\/(comms|communications)(\/|$)/.test(location.pathname) ? 'act' : ''}`}
              onClick={() => handleNav('/comms')}
            >
              {icons.mail}
              Communication Hub
            </button>
          )}
          <div className="sb-div" />
        </div>
      )}
      {/* The only way back to a client's annual report that KEEPS the client.
          Companies (above) and the "Acting as" chip both clear it first, so
          without this, returning meant picking the same company again.

          A sibling of the Spark block rather than part of it: that block is
          gated on isSpark alone and so also renders on /companies, where this
          link would bounce straight back (ProtectedRoute's spark company gate).
          Repeating !sparkAwaitingCompany per top-level block is what the Admin
          section does too. The feature gate mirrors the route's own
          requiredFeature — a missing one redirects to /dashboard, which is
          itself feature-gated, so an ungated link here can loop.

          Prefix match, not ===, to stay lit on /annual-report/cycles/:id. The
          label must not contain "Companies" — a sidebar test matches that
          button by an unanchored name regex. */}
      {isSpark && !sparkAwaitingCompany && isVisible('annual_report') && (
        <div>
          <button
            className={`sb-item ${/^\/annual-report(\/|$)/.test(location.pathname) ? 'act' : ''}`}
            onClick={() => handleNav('/annual-report')}
          >
            {icons.doc}
            Annual Report
          </button>
        </div>
      )}
      {isSparkAdmin && (
        <div>
          <div className="sb-sec">Spark</div>
          {SPARK_MAIN_ITEMS.map((item) => (
            <SparkMenuButton key={item.key} item={item} active={isSparkItemActive(item, location.pathname)} onClick={() => handleNav(item.path)} />
          ))}
          <div className="sb-sec">Licensing &amp; billing</div>
          <div className="sb-spark-group">
            {SPARK_LICENSING_ITEMS.map((item) => (
              <SparkMenuButton key={item.key} item={item} active={isSparkItemActive(item, location.pathname)} onClick={() => handleNav(item.path)}
                count={item.key === 'quotes' ? openQuotes : 0} />
            ))}
          </div>
        </div>
      )}
      {!sparkAwaitingCompany && !isSparkAdmin && NAV_ITEMS.map((section) => (
        <div key={section.section}>
          {/* The spark allowlist leaves a single item in each of three sections;
              headers and dividers there would read as three empty groups. */}
          {!isSpark && <div className="sb-sec">{section.section}</div>}
          {section.items
            .filter((i) => !isSpark || SPARK_NAV_KEYS.has(i.key))
            .filter((i) => !i.adminOnly || isAdminLevel(user?.role))
            .filter((i) => !i.featureKey || isVisible(i.featureKey))
            .filter((i) => i.key !== 'reports' || visibleReportChildren.length > 0)
            .filter((i) => i.key !== 'reportsValidation' || visibleValidationChildren.length > 0)
            .map((item) =>
            item.key === 'reports' ? (
              <div key={item.key}>
                <button
                  className={`sb-item ${reportsActive && !reportsOpen ? 'act' : ''}`}
                  onClick={() => setReportsOpen((o) => !o)}
                  aria-expanded={reportsOpen}
                >
                  {icons[item.icon]}
                  {item.label}
                  <svg
                    viewBox="0 0 12 12"
                    width="11"
                    height="11"
                    fill="none"
                    style={{
                      marginLeft: 'auto',
                      flexShrink: 0,
                      opacity: 0.6,
                      transition: '.15s',
                      transform: reportsOpen ? 'rotate(180deg)' : 'none',
                    }}
                  >
                    <path d="M3 4.5L6 7.5l3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                {reportsOpen && (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {visibleReportChildren.map((child) => {
                      const childActive = child.end
                        ? location.pathname === child.path
                        : location.pathname.startsWith(child.path);
                      return (
                      <button
                        key={child.key}
                        className={`sb-item ${childActive ? 'act' : ''}`}
                        style={{ paddingLeft: 34, fontSize: 11 }}
                        onClick={() => handleNav(child.path)}
                      >
                        <span
                          style={{
                            width: 5,
                            height: 5,
                            borderRadius: '50%',
                            background: 'currentColor',
                            opacity: 0.45,
                            flexShrink: 0,
                          }}
                        />
                        {child.label}
                      </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : item.key === 'reportsValidation' ? (
              <div key={item.key}>
                <button
                  className={`sb-item ${validationActive && !validationOpen ? 'act' : ''}`}
                  onClick={() => setValidationOpen((o) => !o)}
                  aria-expanded={validationOpen}
                >
                  {icons[item.icon]}
                  {item.label}
                  <svg
                    viewBox="0 0 12 12"
                    width="11"
                    height="11"
                    fill="none"
                    style={{
                      marginLeft: 'auto',
                      flexShrink: 0,
                      opacity: 0.6,
                      transition: '.15s',
                      transform: validationOpen ? 'rotate(180deg)' : 'none',
                    }}
                  >
                    <path d="M3 4.5L6 7.5l3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                {validationOpen && (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {visibleValidationChildren.map((child) => {
                      const childActive = child.end
                        ? location.pathname === child.path
                        : location.pathname.startsWith(child.path);
                      return (
                        <button
                          key={child.key}
                          className={`sb-item ${childActive ? 'act' : ''}`}
                          style={{ paddingLeft: 34, fontSize: 11 }}
                          onClick={() => handleNav(child.path)}
                        >
                          <span
                            style={{
                              width: 5,
                              height: 5,
                              borderRadius: '50%',
                              background: 'currentColor',
                              opacity: 0.45,
                              flexShrink: 0,
                            }}
                          />
                          {child.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : item.key === 'profile' ? (
              <div key={item.key}>
                <button
                  className={`sb-item ${profileActive && !profileOpen ? 'act' : ''}`}
                  onClick={() => setProfileOpen((o) => !o)}
                  aria-expanded={profileOpen}
                >
                  {icons[item.icon]}
                  {item.label}
                  <svg
                    viewBox="0 0 12 12"
                    width="11"
                    height="11"
                    fill="none"
                    style={{
                      marginLeft: 'auto',
                      flexShrink: 0,
                      opacity: 0.6,
                      transition: '.15s',
                      transform: profileOpen ? 'rotate(180deg)' : 'none',
                    }}
                  >
                    <path d="M3 4.5L6 7.5l3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                {profileOpen && (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {PROFILE_CHILDREN.map((child) => {
                      const childActive = child.end
                        ? location.pathname === child.path
                        : location.pathname.startsWith(child.path);
                      return (
                        <button
                          key={child.key}
                          className={`sb-item ${childActive ? 'act' : ''}`}
                          style={{ paddingLeft: 34, fontSize: 11 }}
                          onClick={() => handleNav(child.path)}
                        >
                          <span
                            style={{
                              width: 5,
                              height: 5,
                              borderRadius: '50%',
                              background: 'currentColor',
                              opacity: 0.45,
                              flexShrink: 0,
                            }}
                          />
                          {child.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <button
                key={item.key}
                className={`sb-item ${location.pathname === item.path ? 'act' : ''}`}
                onClick={() => handleNav(item.path)}
              >
                {icons[item.icon]}
                {item.label}
                {item.badge && <span className={`sb-badge ${item.badge.cls}`}>{item.badge.text}</span>}
              </button>
            ),
          )}
          {!isSpark && section.section !== 'Workspace' && <div className="sb-div" />}
        </div>
      ))}
      {/* Spark staff get this too: they run each client's annual report AS that
          client's admin, and Departments and Users & Roles are part of that job.
          Still gated on having picked a company: the console is company-scoped
          and would 400 without one. */}
      {isAdminLevel(user?.role) && !sparkAwaitingCompany && (
        <div>
          <div className="sb-div" />
          <div className="sb-sec">Admin</div>
          <button
            className={`sb-item ${
              location.pathname === '/admin-console' || (adminActive && !adminOpen)
                ? 'act'
                : ''
            }`}
            onClick={() => {
              handleNav('/admin-console');
              setAdminOpen(true);
            }}
            aria-expanded={adminOpen}
          >
            <svg viewBox="0 0 13 13" fill="none">
              <circle cx="6.5" cy="6.5" r="2" stroke="currentColor" strokeWidth="1.2" />
              <path
                d="M6.5 1v1.5M6.5 10.5V12M1 6.5h1.5M10.5 6.5H12M2.6 2.6l1.05 1.05M9.35 9.35l1.05 1.05M10.4 2.6L9.35 3.65M3.65 9.35L2.6 10.4"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
            </svg>
            Admin Console
            <svg
              viewBox="0 0 12 12"
              width="11"
              height="11"
              fill="none"
              onClick={(e) => {
                e.stopPropagation();
                setAdminOpen((o) => !o);
              }}
              style={{
                marginLeft: 'auto',
                flexShrink: 0,
                opacity: 0.6,
                transition: '.15s',
                transform: adminOpen ? 'rotate(180deg)' : 'none',
              }}
            >
              <path d="M3 4.5L6 7.5l3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {adminOpen && (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {visibleAdminChildren.map((child) => {
                let childActive = child.end
                  ? location.pathname === child.path
                  : location.pathname.startsWith(child.path);
                if (child.activeWhen) childActive = child.activeWhen(location.pathname);
                return (
                  <button
                    key={child.key}
                    className={`sb-item ${childActive ? 'act' : ''}`}
                    style={{ paddingLeft: 34, fontSize: 11 }}
                    onClick={() => handleNav(child.path)}
                  >
                    <span
                      style={{
                        width: 5,
                        height: 5,
                        borderRadius: '50%',
                        background: 'currentColor',
                        opacity: 0.45,
                        flexShrink: 0,
                      }}
                    />
                    {child.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      <div style={{ flex: 1 }} />
      <div className="sb-div" />
      <div className="sb-user">
        <div className="sb-uav">{initials}</div>
        <div>
          <div className="sb-uname">{displayName}</div>
          <div className="sb-urole">{displayRole}</div>
        </div>
        <button className="sb-logout" onClick={handleLogout} type="button" aria-label="Log out" title="Log out">
          <svg viewBox="0 0 13 13" fill="none"><path d="M5 11H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h2M8.5 8.5l3-2.5-3-2.5M11.5 6H5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </div>
    </nav>
  );
}
