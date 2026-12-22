// Onboarding: the steps bar at the top can be clicked (user, 2026-12-22).
//
// What must hold:
//   - A step already reached can be clicked; a step not reached yet, the
//     current step and Dashboard cannot.
//   - Jumping back and forth keeps what was entered (the page holds every
//     step's data).
//   - Jumping forward runs the same check the step's Continue button runs, so
//     the bar is never a way round a required field.
//
// BrandStep is stubbed: it is only a door to the next step here.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const navigate = vi.fn();
const completeOnboarding = vi.fn();
const departmentOptions = vi.fn();
const getMyCompany = vi.fn();
const validateReport = vi.fn();
const extractCompanyProfile = vi.fn();

const authUser = { role: "admin", company_id: "cmp_1", company_name: "Acme" };

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => navigate };
});

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: authUser, completeOnboarding, refresh: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  auth: { onboardingDepartmentOptions: () => departmentOptions() },
  sparkInternal: { leadEmails: vi.fn(), createLeads: vi.fn() },
  companies: {
    getMyCompany: () => getMyCompany(),
    validateReport: (...args: unknown[]) => validateReport(...args),
    ingestOnboarding: vi.fn().mockResolvedValue({}),
  },
  extractCompanyProfile: (...args: unknown[]) => extractCompanyProfile(...args),
  getSectors: () => Promise.resolve([{ id: "sec_fin", code: "financial_services", name: "Financial Services" }]),
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message?: string) {
      super(message ?? `ApiError ${status}`);
      this.status = status;
    }
  },
}));

vi.mock("@/pages/onboarding/BrandStep", () => ({
  default: ({ onContinue }: { onContinue: () => void }) => (
    <button type="button" onClick={onContinue}>Brand continue</button>
  ),
}));

const { default: OnboardingPage } = await import("@/pages/OnboardingPage");

const OPTIONS = [
  { code: "FIN", name: "Finance", description: "Money", category: "core" },
  { code: "HR", name: "Human Resources", description: "People", category: "support" },
  { code: "IR", name: "Investor Relations", description: "Investors", category: "commercial" },
  { code: "ESG", name: "Sustainability", description: "Planet", category: "core" },
];

const COMPANY = {
  id: "cmp_1",
  name: "Acme",
  description: "Acme is a Saudi investment bank with a long enough description.",
  sector_id: "sec_fin",
  employee_count: 50,
  company_profile: "listed",
  reporting_sector: "banking",
  profile_extraction_status: "done",
  report_extraction_status: "done",
};

const VALID_ANNUAL = {
  valid: true,
  detected_type: "annual",
  fiscal_year: 2024,
  period: "FY-2024",
  document_id: "doc_1",
  message: "Looks like an annual report for FY-2024.",
};

beforeEach(() => {
  sessionStorage.clear();
  navigate.mockReset();
  completeOnboarding.mockReset().mockResolvedValue(undefined);
  departmentOptions.mockReset().mockResolvedValue({ departments: OPTIONS });
  getMyCompany.mockReset().mockResolvedValue({ ...COMPANY });
  validateReport.mockReset().mockResolvedValue(VALID_ANNUAL);
  extractCompanyProfile.mockReset();
});

afterEach(() => vi.restoreAllMocks());

/** Render the wizard; it opens on Review Details (the company profile is done). */
async function openReview(): Promise<void> {
  render(
    <MemoryRouter>
      <OnboardingPage />
    </MemoryRouter>,
  );
  await screen.findByText(/Review Company Details/i);
  fireEvent.change(screen.getByDisplayValue("Select the month it ends"), { target: { value: "12" } });
}

/** From Review Details, continue through Brand to Departments. */
async function continueToDepartments(): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: /Looks good, Continue/i }));
  fireEvent.click(await screen.findByRole("button", { name: "Brand continue" }));
  await screen.findByText(/4 \/ 4 selected/);
}

const stepButton = (label: string) => screen.queryByRole("button", { name: `Go to ${label}` });

describe("onboarding steps bar", () => {
  it("lets the user click only the steps already reached", async () => {
    await openReview();
    expect(stepButton("Company Intel")).toBeInTheDocument();
    expect(stepButton("Review Details")).not.toBeInTheDocument();   // the current step
    expect(stepButton("Brand")).not.toBeInTheDocument();            // not reached yet
    expect(stepButton("Dashboard")).not.toBeInTheDocument();
  });

  it("jumps back and forward, keeping what was entered", async () => {
    await openReview();
    await continueToDepartments();
    toggleDepartment("Human Resources");
    await screen.findByText(/3 \/ 4 selected/);

    fireEvent.click(stepButton("Review Details")!);
    await screen.findByText(/Review Company Details/i);
    expect(screen.getByDisplayValue(COMPANY.description)).toBeInTheDocument();

    // Every step up to Departments was reached, so it is one click away.
    fireEvent.click(stepButton("Departments")!);
    expect(await screen.findByText(/3 \/ 4 selected/)).toBeInTheDocument();
    expect(stepButton("Brand")).toBeInTheDocument();
    expect(stepButton("Company Intel")).toBeInTheDocument();
    expect(stepButton("Dashboard")).not.toBeInTheDocument();
  });

  it("does not jump forward past a Review Details field that is now missing", async () => {
    await openReview();
    await continueToDepartments();
    fireEvent.click(stepButton("Review Details")!);
    await screen.findByText(/Review Company Details/i);
    fireEvent.change(screen.getByDisplayValue(COMPANY.description), { target: { value: "Too short" } });

    fireEvent.click(stepButton("Departments")!);
    // Still on Review, with the same error its Continue button shows.
    expect(screen.getByText(/Review Company Details/i)).toBeInTheDocument();
    expect(screen.getByText(/at least 20 characters/i)).toBeInTheDocument();
    expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
  });

  it("does not jump to Upload Reports with too few departments", async () => {
    await openReview();
    await continueToDepartments();
    fireEvent.click(screen.getByRole("button", { name: /Continue →/ }));
    await screen.findByRole("heading", { name: "Upload Your Reports" });
    fireEvent.click(stepButton("Departments")!);
    await screen.findByText(/4 \/ 4 selected/);
    toggleDepartment("Human Resources");
    toggleDepartment("Finance");
    await screen.findByText(/2 \/ 4 selected/);

    fireEvent.click(stepButton("Upload Reports")!);
    expect(screen.getByText(/2 \/ 4 selected/)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Upload Your Reports", hidden: true })).not.toBeVisible();
  });

  it("is a sticky bar", async () => {
    await openReview();
    expect(screen.getByRole("navigation", { name: "Onboarding steps" })).toHaveClass("ob-stepper");
  });
});

/** Click a department card on/off by its name. */
function toggleDepartment(name: string): void {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(name) }));
}
