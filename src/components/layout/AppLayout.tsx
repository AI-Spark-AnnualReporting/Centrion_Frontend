import { LicenseBanner, PageLimitBanner } from '@/components/license/LicenseBanner';
import { AiCreditsBanner } from '@/components/ai-credits/AiCreditsBanner';
import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { FloatingChatbot } from '../shared/FloatingChatbot';
import { ComplianceRunsDock } from '../shared/ComplianceRunsDock';
import { ComplianceRunsProvider } from '@/context/ComplianceRunsContext';
import { useAuth } from '@/context/AuthContext';
import { BackToOrigin } from '../shared/BackToOrigin';

const PAGE_NAMES: Record<string, string> = {
  '/companies': 'Companies',
  '/dashboard': 'Command Center',
  // The ESG Validator list (the sidebar's "ESG Validator" item lives here).
  '/reports': 'ESG Validator',
  '/reports/quarterly': 'Quarterly Reports',
  // Full-screen progress page shared by ESG and Quarterly runs, so a neutral
  // title. Pinned here so the '/reports/' prefix below can't claim it.
  '/reports/processing': 'Reports',
  '/kpi': 'KPI Normalizer',
  '/compliance': 'Compliance Validation',
  '/ai': 'AI Copilot',
  '/meetings': 'Board & Meetings',
  '/comms': 'Communication Hub',
  '/stakeholders': 'Leadership',
  '/docs': 'Document Bank',
  '/questions': 'Questions Bank',
  // Matches the sidebar item; used to fall through to "Command Center" (QA audit UR-02b).
  '/upload-reports': 'Upload Previous Reports',
  '/profile': 'User Profile',
  '/profile/company': 'Company Profile',
  '/admin-console': 'Admin Console',
  '/admin-console/users': 'Users & Roles',
  '/admin-console/departments': 'Departments',
  '/annual-report': 'Annual Report',
  // Exact entry: the '/annual-report' prefix below would otherwise claim it.
  '/annual-report-validator': 'Annual Report Validator',
  '/translator': 'Translator',
  '/board-report': 'Board Report',
  '/annual-report/cycles/new': 'New Cycle',
  '/earnings/setup': 'Earnings Report',
  '/spark': 'Spark Admin',
  '/spark/companies': 'Companies',
  '/spark/reports': 'Reports',
  '/spark/users': 'Users',
  '/spark/licenses': 'Licenses',
};

// Centered spinner shown while a lazily-loaded page's chunk downloads.
function PageLoader() {
  return (
    <div
      style={{
        minHeight: 360,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
      }}
    >
      <div className="proc-ring" style={{ width: 40, height: 40, borderWidth: 3 }} />
      <div style={{ fontSize: 12, color: '#9BA3C4', fontWeight: 600 }}>Loading…</div>
    </div>
  );
}

// Routes with ids or sub-paths in them can't be matched exactly, so they fall
// back to a prefix. Longest first: nothing here currently overlaps, but a
// shorter prefix added later would otherwise silently shadow a longer one.
const PAGE_NAME_PREFIXES: [string, string][] = [
  ['/quarterly-report', 'Quarterly Report'],
  // The builder steps carry a report id (/board-report/<id>/sources …), so the
  // exact '/board-report' entry above never matched them (QA audit BR-03).
  ['/board-report', 'Board Report'],
  // The client's plan page and its checkout step; matches the sidebar item.
  // Both used to fall through to "Command Center" (QA audit SB-05).
  ['/admin-console/subscription', 'Subscription'],
  // An ESG result is /reports/<id>. The exact entries above (/reports/quarterly,
  // /reports/processing) are checked first, so only result pages reach this
  // (QA audit ES-03).
  ['/reports/', 'ESG Validator'],
  ['/spark/licenses', 'Licenses'],
  ['/annual-report', 'Annual Report'],
  ['/earnings', 'Earnings Report'],
  ['/communications', 'Communication Hub'],
  ['/compliance', 'Compliance Validation'],
];

// The quarterly report-building flow. These screens are full-height layouts that
// end in their own footer bar — exactly where the floating launcher sits — and
// /reports/processing is a full-screen progress overlay the launcher floats on
// top of. Hiding it here also un-raises the compliance dock and lets .content
// reclaim the clearance it reserves (see .content--flush in index.css).
//
// /reports/processing is shared with the ESG run, not quarterly-only. That's
// intentional: a full-screen progress page is the last place the launcher
// belongs, and route state would be lost on refresh anyway.
const REPORT_FLOW_EXACT = ['/reports/processing'];
// Earnings joins quarterly here: both are full-height report flows with their own
// pinned footer, so they need the flush padding and must not have a floating
// chatbot parked over the Continue button.
const REPORT_FLOW_PREFIXES = ['/quarterly-report', '/earnings'];

// /earnings/setup is the exception: it is an ordinary form, not one of the
// full-height screens with a pinned footer, and it behaved like any other page
// long before the rest of the flow existed. The prefix above is about the screens
// that build the report, which all carry a report id.
const REPORT_FLOW_EXCEPT = ['/earnings/setup'];

// Exact-or-segment match, NOT a bare startsWith, so a future sibling route like
// /quarterly-reports-archive can't accidentally match.
function isReportFlowRoute(pathname: string): boolean {
  if (REPORT_FLOW_EXCEPT.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return false;
  }
  return (
    REPORT_FLOW_EXACT.includes(pathname) ||
    REPORT_FLOW_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  );
}

export function AppLayout() {
  const location = useLocation();
  const { user, actingCompany } = useAuth();
  const pageName =
    PAGE_NAMES[location.pathname] ??
    PAGE_NAME_PREFIXES.find(([prefix]) => location.pathname.startsWith(prefix))?.[1] ??
    'Command Center';

  // The board report builder fills the viewport and scrolls inside itself, so a
  // launcher floating over its footer controls is in the way, not to hand.
  const boardBuilder = location.pathname.startsWith('/board-report');
  const reportFlow = isReportFlowRoute(location.pathname);
  // The AI Copilot page IS the chat the launcher opens — showing it there would
  // just relaunch the page you're already on. The page also runs full-height,
  // same as the report flow, so it needs the launcher's clearance freed up too.
  const aiPage = location.pathname === '/ai';
  // The subscription pages are one screen that never scrolls: spark_admin's
  // plan cards and editor, and the client's Subscription page. The launcher
  // (client side) floats over the cards' band instead of getting clearance.
  const fitPage = /^\/spark\/subscriptions(\/new|\/[^/]+\/edit)?$/.test(location.pathname)
    || /^\/spark\/licenses\/[^/]+\/key$/.test(location.pathname)
    || location.pathname === '/admin-console/subscription'
    || location.pathname === '/admin-console/billing';
  // The directory is company-less, and the chatbot answers questions about a
  // company's data — on this page it would be a dead button (it routes to /ai,
  // which the spark gate bounces straight back here). Only Spark reaches
  // /companies, so this is scoped to that role by the path alone.
  const companyDirectory = location.pathname === '/companies';
  // The copilot answers questions about the caller's company, so it also has
  // nothing to work with for a Spark session that hasn't picked one yet.
  const chatbotShown =
    location.pathname !== '/dashboard' &&
    !boardBuilder &&
    !reportFlow &&
    !aiPage &&
    !companyDirectory &&
    !!user?.company_id;

  return (
    // Wraps the whole authenticated shell so a compliance run stays watched
    // wherever the user goes next — and unmounts with it on logout, taking its
    // timers and its knowledge of another company's runs with it.
    //
    // Keyed on the acting company for the same reason: a Spark user switching
    // from company A to company B must not carry A's polled run ids across.
    // Because this wraps Sidebar, Topbar and the <Outlet/>, the key remounts the
    // whole shell, which also clears every page still holding A's data.
    <ComplianceRunsProvider key={actingCompany?.id ?? 'own'}>
      <div className="app-shell">
        <Sidebar />
        <div className="main">
          <Topbar pageName={pageName} />
          {/* `no-fab` drops the bottom padding that exists only to clear the
              launcher — dead space on a page that doesn't scroll. */}
          <div
            className={
              fitPage
                ? 'content no-fab content--fit'
                : boardBuilder || aiPage
                ? 'content no-fab'
                : reportFlow
                  ? 'content content--flush'
                  : 'content'
            }
          >
            {/* Renders only when the reader was sent here from somewhere with
                its own way back — a thread's report card. One bar above every
                page beats teaching each module page about threads. */}
            <BackToOrigin />
            {/* Client admins only: shown when the license isn't active. */}
            <LicenseBanner />
            <PageLimitBanner />
            {/* Company admins only (cloud): AI credits running low, or AI paused. */}
            <AiCreditsBanner />
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </div>
        </div>
        {/* Home has its own Ask Copilot card, and the report-building flow needs
            the corner for its own footer — hide the floating chat on both. */}
        {chatbotShown && <FloatingChatbot />}
        {/* Shown everywhere, including the dashboard: the point of the dock is
            that it survives going off to do something else. */}
        <ComplianceRunsDock raised={chatbotShown} />
      </div>
    </ComplianceRunsProvider>
  );
}
