// Onboarding: Back on the Upload Reports step, and moving back and forth for free.
//
// What must hold:
//   - Step 5 has a Back button in onboarding; the standalone Upload Reports page
//     (no onBack) keeps its old buttons and gets no Back.
//   - Going Back and returning keeps the picked file and its check. Each pick
//     costs an AI check + a Document Bank upload, so the check must run ONCE.
//   - A check still running when Back is clicked finishes, and shows on return.
//   - Changing the department picks across visits sends nothing until the end,
//     and the end sends the FINAL list exactly once.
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
const { default: UploadReportsStep } = await import("@/pages/onboarding/UploadReportsStep");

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

/** Render the wizard and click through Review and Brand to the Departments step. */
async function openDepartmentsStep(): Promise<void> {
  render(
    <MemoryRouter>
      <OnboardingPage />
    </MemoryRouter>,
  );
  await screen.findByText(/Review Company Details/i);
  fireEvent.change(screen.getByDisplayValue("Select the month it ends"), { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: /Looks good, Continue/i }));
  fireEvent.click(await screen.findByRole("button", { name: "Brand continue" }));
  await screen.findByText(/4 \/ 4 selected/);
}

/** From the Departments step, continue to Upload Reports. */
async function continueToUpload(): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: /Continue →/ }));
  await screen.findByRole("heading", { name: "Upload Your Reports" });
}

/** Go Back from Upload Reports to Departments. */
async function backToDepartments(): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: "← Back" }));
  await screen.findByText(/selected$/);
}

/** Pick a file in the Annual Report row (the first row). */
function pickAnnualReport(): void {
  const input = document.querySelectorAll<HTMLInputElement>('input[type="file"]')[0];
  const file = new File(["%PDF"], "annual-2024.pdf", { type: "application/pdf" });
  fireEvent.change(input, { target: { files: [file] } });
}

/** Click a department card on/off by its name. */
function toggleDepartment(name: string): void {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(name) }));
}

describe("Upload Reports Back button", () => {
  it("is offered in onboarding, next to Skip and the main action", async () => {
    await openDepartmentsStep();
    await continueToUpload();
    expect(screen.getByRole("button", { name: "← Back" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Process Reports & Build Dashboard →" })).toBeInTheDocument();
  });

  it("is not on the standalone Upload Reports page, which keeps its old buttons", () => {
    render(<UploadReportsStep onProcess={vi.fn()} docTypes={["annual", "esg"]} submitLabel="Process Reports" />);
    expect(screen.queryByRole("button", { name: /Back/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Process Reports" })).toHaveClass("btn-auth");
  });

  it("takes you to Departments with your picks intact", async () => {
    await openDepartmentsStep();
    toggleDepartment("Finance");
    await continueToUpload();
    await backToDepartments();
    expect(screen.getByText("3 / 4 selected")).toBeInTheDocument();
  });
});

describe("Going back and forth costs nothing extra", () => {
  it("keeps a picked file and its check, so the AI check runs once", async () => {
    await openDepartmentsStep();
    await continueToUpload();
    pickAnnualReport();
    await screen.findByText(/Annual report · FY-2024/);

    await backToDepartments();
    await continueToUpload();

    expect(screen.getByText("annual-2024.pdf")).toBeInTheDocument();
    expect(screen.getByText(/Annual report · FY-2024/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace" })).toBeInTheDocument();
    expect(validateReport).toHaveBeenCalledTimes(1);
  });

  it("finishes a check that was still running when Back was clicked", async () => {
    let finish: (value: typeof VALID_ANNUAL) => void = () => {};
    validateReport.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await openDepartmentsStep();
    await continueToUpload();
    pickAnnualReport();
    expect(screen.getByText("Checking your document…")).toBeInTheDocument();

    await backToDepartments();
    finish(VALID_ANNUAL);
    await continueToUpload();

    expect(await screen.findByText(/Annual report · FY-2024/)).toBeInTheDocument();
    expect(validateReport).toHaveBeenCalledTimes(1);
  });

  it("sends the final department list once, only at the end, with no AI calls on the way", async () => {
    await openDepartmentsStep();
    toggleDepartment("Finance");               // 3 picked
    await continueToUpload();
    await backToDepartments();
    toggleDepartment("Finance");               // 4 picked
    toggleDepartment("Human Resources");       // 3 picked
    await continueToUpload();
    await backToDepartments();
    await continueToUpload();

    // Nothing has been sent while moving around.
    expect(completeOnboarding).not.toHaveBeenCalled();
    expect(extractCompanyProfile).not.toHaveBeenCalled();
    expect(validateReport).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(completeOnboarding).toHaveBeenCalledTimes(1));
    const payload = completeOnboarding.mock.calls[0][0] as { selected_department_codes: string[] };
    expect([...payload.selected_department_codes].sort()).toEqual(["ESG", "FIN", "IR"]);
  });
});
