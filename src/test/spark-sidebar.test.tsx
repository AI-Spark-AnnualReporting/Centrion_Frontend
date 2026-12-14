// Spark staff run each client's ANNUAL REPORT as that client's admin. The sidebar
// has to say that: the directory, the Annual Report tab, the three cross-cutting
// workspaces, and the Admin Console — and nothing else.
//
// Three ways this regresses silently:
//   1. Any new NAV_ITEMS entry is visible to every role by default, so it would
//      appear here too unless the allowlist stays the FIRST filter in the chain.
//   2. The Admin Console is company-scoped (_require_company 400s without one),
//      so it must stay hidden until a company is picked — same rule as the rest
//      of the nav, and the reason `sparkAwaitingCompany` exists.
//   3. The two hand-rolled tabs (Companies, Annual Report) sit outside NAV_ITEMS,
//      so they are outside the allowlist AND outside the `!sparkAwaitingCompany`
//      gate on the nav loop. Their company gating is written by hand and can
//      drift — which is why the company-less test names them one by one.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

let mockAuth: Record<string, unknown> = {};
const leaveCompany = vi.fn();

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => mockAuth,
}));

// Spark holds every feature, so the feature gate never hides anything for them —
// which is exactly why the allowlist has to do the work. Key-aware all the same:
// the Annual Report tab carries its own isVisible('annual_report') gate, and a
// blanket `() => true` would make that gate untestable.
let hiddenFeatures = new Set<string>();
vi.mock("@/lib/features", () => ({
  useFeatureAccess: () => ({
    isVisible: (k: string) => !hiddenFeatures.has(k),
    visibleFeatures: [],
  }),
  isFeatureVisible: () => true,
}));

// The handoff link is built from a fresh SAR session (async) and the app URL;
// here it only has to say which page it was asked for.
const sparkStudioUrl = vi.fn(async (path: string) => `http://sar.test/auth/token?next=${path}`);
vi.mock("@/lib/appRouting", () => ({
  sparkStudioUrl: (path: string) => sparkStudioUrl(path),
}));

// The admin's Annual Report Validator item follows the company's license.
let licensedModules: string[] = ["annual_report_validator"];
let licenseStatus = "active";
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  license: { get: () => Promise.resolve({ status: licenseStatus, modules: licensedModules }) },
}));

const { Sidebar } = await import("@/components/layout/Sidebar");

// Each test sets its own license; the shared cache (lib/license-cache.ts) must
// not carry one over.
const { clearCompanyLicense } = await import("@/lib/license-cache");
beforeEach(() => clearCompanyLicense());

const SPARK = { user_id: "usr_s", full_name: "Spark", email: "spark@wearespark.me", role: "spark_internal" };
const ADMIN = { ...SPARK, role: "admin" };

const ALLOWED = [
  "Companies",
  "Annual Report",
  "AI Copilot",
  "Communication Hub",
  "Document Bank",
  // So Spark can see which annual reports the chosen company has uploaded.
  "Upload Previous Reports",
];
// What renders unguarded: the section header and the expandable parent. Its
// children sit behind `adminOpen`, collapsed by default for every role — see the
// expand test below. Spark gets only one of them: Departments is part of running
// a client's report, its user accounts are not.
const ADMIN_ITEMS = ["Admin", "Admin Console"];
const HIDDEN = [
  "Command Center",
  "Reports",
  "Reports Validator",
  "KPI Normalizer",
  "Board & Meetings",
  "Leadership",
  "Questions Bank",
  "Profile",
];

// Where a nav click actually landed. The router here is real, so this reads the
// result rather than a spy on useNavigate.
const Path = () => <span data-testid="path">{useLocation().pathname}</span>;

const renderSidebar = () =>
  render(
    <MemoryRouter>
      <Sidebar />
      <Path />
    </MemoryRouter>,
  );

describe("sidebar for spark_internal", () => {
  beforeEach(() => {
    leaveCompany.mockClear();
    hiddenFeatures = new Set();
    mockAuth = {
      user: SPARK,
      logout: vi.fn(),
      leaveCompany,
      actingCompany: { id: "cmp_1", name: "Acme" },
    };
  });

  it.each(ALLOWED)("shows %s", (label) => {
    renderSidebar();
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it.each(HIDDEN)("hides %s", (label) => {
    renderSidebar();
    expect(screen.queryByText(label)).not.toBeInTheDocument();
  });

  it.each(ADMIN_ITEMS)("shows %s — Spark acts as the client's admin", (label) => {
    renderSidebar();
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("leaves the company when Companies is clicked", () => {
    // The directory is a company-less state. Clearing here rather than on the
    // page's mount means it mounts already company-less, so the AppLayout key
    // never flips and the directory isn't fetched twice.
    renderSidebar();
    fireEvent.click(screen.getByText("Companies"));
    expect(leaveCompany).toHaveBeenCalled();
  });

  it("goes to the annual report WITHOUT dropping the client", () => {
    // The whole reason this tab exists. Companies — the only other way back —
    // clears the acting company, so returning meant re-picking the same client.
    renderSidebar();
    fireEvent.click(screen.getByText("Annual Report"));
    expect(leaveCompany).not.toHaveBeenCalled();
    expect(screen.getByTestId("path")).toHaveTextContent("/annual-report");
  });

  it("opens Upload Previous Reports WITHOUT dropping the client", () => {
    // The page lists the chosen company's uploaded reports, so the client
    // has to stay selected.
    renderSidebar();
    fireEvent.click(screen.getByText("Upload Previous Reports"));
    expect(leaveCompany).not.toHaveBeenCalled();
    expect(screen.getByTestId("path")).toHaveTextContent("/upload-reports");
  });

  it("stays lit on a cycle deep link, not just the index", () => {
    // Plain nav items match the path exactly, which would unlight the tab the
    // moment you opened a cycle.
    render(
      <MemoryRouter initialEntries={["/annual-report/cycles/c1"]}>
        <Sidebar />
      </MemoryRouter>,
    );
    expect(screen.getByText("Annual Report").closest("button")!.className).toContain("act");
  });

  it("drops the tab when the client has no annual_report feature", () => {
    // The route is gated on the same feature, and a failed feature check lands
    // on /dashboard — which is feature-gated too. Better no link than a loop.
    hiddenFeatures = new Set(["annual_report"]);
    renderSidebar();
    expect(screen.queryByText("Annual Report")).not.toBeInTheDocument();
    expect(screen.getByText("AI Copilot")).toBeInTheDocument();
  });

  it("reveals Departments and Users & Roles when the console is expanded", () => {
    // Spark hands out the logins it makes, so it needs every user's email and
    // their waiting temporary password (boss's ask, 2026-11-10).
    renderSidebar();
    fireEvent.click(screen.getByText("Admin Console"));
    expect(screen.getByText("Departments")).toBeInTheDocument();
    expect(screen.getByText("Users & Roles")).toBeInTheDocument();
  });

  it("shows only the directory before a company is chosen", () => {
    mockAuth = { user: SPARK, logout: vi.fn(), leaveCompany, actingCompany: null };
    renderSidebar();
    expect(screen.getByText("Companies")).toBeInTheDocument();
    // Advertising links that all bounce back to the directory is worse than
    // showing none of them. The Admin Console especially: it is company-scoped
    // and would 400 rather than merely look empty.
    for (const label of [
      // First because it is the riskiest: hand-rolled, so nothing hides it for
      // free — and a company-less click bounces straight back here.
      "Annual Report",
      "AI Copilot",
      "Communication Hub",
      "Document Bank",
      "Upload Previous Reports",
      "Admin Console",
    ]) {
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    }
  });
});

describe("sidebar for everyone else", () => {
  beforeEach(() => {
    mockAuth = { user: ADMIN, logout: vi.fn(), leaveCompany, actingCompany: null };
    licensedModules = ["annual_report_validator"];
    licenseStatus = "active";
  });

  it("hides the Annual Report Validator when the license doesn't include it", async () => {
    licensedModules = ["board_report"];
    renderSidebar();
    fireEvent.click(screen.getByText("Reports Validator"));
    await screen.findByText("ESG Validator");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText("Annual Report Validator")).not.toBeInTheDocument();
  });

  it("hides the Annual Report Validator when there's no license yet", async () => {
    licenseStatus = "none";
    renderSidebar();
    fireEvent.click(screen.getByText("Reports Validator"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText("Annual Report Validator")).not.toBeInTheDocument();
  });

  it("keeps it for an expired license that has it, so old validations open", async () => {
    licenseStatus = "expired";
    renderSidebar();
    fireEvent.click(screen.getByText("Reports Validator"));
    expect(await screen.findByText("Annual Report Validator")).toBeInTheDocument();
  });

  it("still shows the full nav for an admin", () => {
    renderSidebar();
    for (const label of ["Command Center", "AI Copilot", "Document Bank", "Leadership"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("keeps the Admin section for an admin", () => {
    renderSidebar();
    expect(screen.getByText("Admin")).toBeInTheDocument();
  });

  it("does not show an admin the Spark directory", () => {
    renderSidebar();
    expect(screen.queryByText("Companies")).not.toBeInTheDocument();
  });

  it("does not give an admin the Spark tab — theirs lives under Reports", () => {
    renderSidebar();
    expect(screen.queryByText("Annual Report")).not.toBeInTheDocument();
  });

  it("still gives an admin Users & Roles", () => {
    renderSidebar();
    fireEvent.click(screen.getByText("Admin Console"));
    expect(screen.getByText("Users & Roles")).toBeInTheDocument();
    expect(screen.getByText("Departments")).toBeInTheDocument();
  });

  it("gives an admin one Settings item instead of Subscription and Usage", () => {
    renderSidebar();
    fireEvent.click(screen.getByText("Admin Console"));
    expect(screen.getByText("Settings")).toBeInTheDocument();
    expect(screen.queryByText("Subscription")).not.toBeInTheDocument();
    expect(screen.queryByText("Usage")).not.toBeInTheDocument();
  });

  it("gives an admin the Annual Report Validator, under Reports Validator", async () => {
    renderSidebar();
    // Collapsed behind the accordion by default, same as ESG Validator and
    // Compliance Validation sitting next to it.
    expect(screen.queryByText("Annual Report Validator")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Reports Validator"));
    expect(await screen.findByText("Annual Report Validator")).toBeInTheDocument();
  });

  it("opens the validator page in-app for an admin, not a hand-off", async () => {
    renderSidebar();
    fireEvent.click(screen.getByText("Reports Validator"));
    fireEvent.click(await screen.findByText("Annual Report Validator"));

    // Unlike Spark's link, this one stays inside Centriyon.
    expect(sparkStudioUrl).not.toHaveBeenCalled();
    expect(screen.getByTestId("path")).toHaveTextContent("/annual-report-validator");
  });
});

// It checks an EXTERNAL report, which belongs to no client - so unlike every
// other Spark link it is offered before a client is picked too.
describe("Annual Report Validator link for spark_internal", () => {
  it.each([
    ["with a client picked", { id: "cmp_1", name: "Acme" }],
    ["on the Companies page, before a client is picked", null],
  ])("shows %s", (_label, actingCompany) => {
    mockAuth = { user: SPARK, logout: vi.fn(), leaveCompany, actingCompany };
    renderSidebar();
    expect(screen.getByText("Annual Report Validator")).toBeInTheDocument();
  });

  it("opens the validator page in the annual reporting app", async () => {
    mockAuth = { user: SPARK, logout: vi.fn(), leaveCompany, actingCompany: null };
    const original = window.location;
    const visited: string[] = [];
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...original, set href(value: string) { visited.push(value); } },
    });
    try {
      renderSidebar();
      fireEvent.click(screen.getByText("Annual Report Validator"));
      await waitFor(() =>
        expect(visited).toEqual(["http://sar.test/auth/token?next=/pm/annual-report-validator"]),
      );
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    }

    expect(sparkStudioUrl).toHaveBeenCalledWith("/pm/annual-report-validator");
    // Leaving for the other app must not drop the client Spark was working in.
    expect(leaveCompany).not.toHaveBeenCalled();
  });
});

// Translator (Validators -> Translator): client admin under Reports Validator,
// no license needed; Spark gets its own entry, with or without a client picked.
// Plan: Centriton/.claude/plans/document-translator.md
describe("Translator link", () => {
  beforeEach(() => {
    licensedModules = [];
    licenseStatus = "none";
  });

  it("gives an admin the Translator under Reports Validator, with no license needed", async () => {
    mockAuth = { user: ADMIN, logout: vi.fn(), leaveCompany, actingCompany: null };
    renderSidebar();
    fireEvent.click(screen.getByText("Reports Validator"));
    fireEvent.click(await screen.findByText("Translator"));
    expect(screen.getByTestId("path")).toHaveTextContent("/translator");
  });

  it.each(["ir", "project_manager", "hod"])("does not give %s the Translator", async (otherRole) => {
    mockAuth = { user: { ...ADMIN, role: otherRole }, logout: vi.fn(), leaveCompany, actingCompany: null };
    renderSidebar();
    const validators = screen.queryByText("Reports Validator");
    if (validators) fireEvent.click(validators);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText("Translator")).not.toBeInTheDocument();
  });

  it.each([
    ["with a client picked", { id: "cmp_1", name: "Acme" }],
    ["before a client is picked", null],
  ])("gives Spark the Translator %s, opening in-app", (_label, actingCompany) => {
    mockAuth = { user: SPARK, logout: vi.fn(), leaveCompany, actingCompany };
    renderSidebar();
    fireEvent.click(screen.getByText("Translator"));
    expect(screen.getByTestId("path")).toHaveTextContent("/translator");
    expect(sparkStudioUrl).not.toHaveBeenCalledWith("/translator");
  });
});
