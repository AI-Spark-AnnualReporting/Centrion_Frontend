// Spark staff are asked before an onboarding AI step runs AGAIN.
//
// What must hold:
//   - Step 1: once the AI has read a profile for this company (at signup or an
//     earlier Analyse), "Analyse Document" asks first. Cancel = no AI call.
//     Confirm = exactly one call. The very first Analyse is never asked.
//   - Brand: picking a NEW logo while one is set asks first; the colour
//     detection (the AI part) only runs after "Replace logo". The first logo,
//     an invalid file and removing the logo are never asked.
//   - Nobody but spark_internal ever sees either popup.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const navigate = vi.fn();
const getMyCompany = vi.fn();
const extractCompanyProfile = vi.fn();
const detectLogoColors = vi.fn();
const getColorPalettesGlobal = vi.fn();

let authUser = { role: "spark_internal", company_id: "cmp_1", company_name: "Acme" };

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => navigate };
});

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: authUser, completeOnboarding: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/lib/api", () => ({
  auth: {
    onboardingDepartmentOptions: () => Promise.resolve({ departments: [] }),
    extractBrandLanguage: vi.fn(),
    detectLogoColors: (uri: string) => detectLogoColors(uri),
  },
  quarterlyReports: { getColorPalettesGlobal: () => getColorPalettesGlobal() },
  sparkInternal: { leadEmails: vi.fn(), createLeads: vi.fn() },
  companies: { getMyCompany: () => getMyCompany(), validateReport: vi.fn(), ingestOnboarding: vi.fn() },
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

const { default: OnboardingPage } = await import("@/pages/OnboardingPage");
const { default: BrandStep } = await import("@/pages/onboarding/BrandStep");

// A company the AI already read at signup: the wizard opens on Review.
const READ_COMPANY = {
  id: "cmp_1",
  name: "Acme",
  description: "Acme is a Saudi investment bank with a long enough description.",
  sector_id: "sec_fin",
  employee_count: 50,
  profile_extraction_status: "done",
};

// A company the AI got nothing for: the wizard opens on step 1.
const EMPTY_COMPANY = { id: "cmp_1", name: "Altec2", description: "", profile_extraction_status: "done" };

const EXTRACTED = {
  description: "Acme is a Saudi investment bank.", sector_id: null, sector_name: null,
  employee_count: 120, founded_year: null, headquarter_city: null, fiscal_year_end_month: null,
  reporting_currency: null, primary_language: null, listed_exchange: null, website_url: null,
};

const ASK_PROFILE = "Analyse another document?";
const ASK_LOGO = "Replace the logo?";

beforeEach(() => {
  authUser = { role: "spark_internal", company_id: "cmp_1", company_name: "Acme" };
  navigate.mockReset();
  getMyCompany.mockReset().mockResolvedValue({ ...READ_COMPANY });
  extractCompanyProfile.mockReset().mockResolvedValue(EXTRACTED);
  detectLogoColors.mockReset().mockResolvedValue({
    primary: "#0A5F55", secondary: "#E4A11B", palette_key: "custom", source: "vision", candidates: [],
  });
  getColorPalettesGlobal.mockReset().mockResolvedValue({ color_palettes: [] });
});

afterEach(() => vi.restoreAllMocks());

/** Render the wizard and wait until it settles on its first screen. */
async function openWizard(): Promise<void> {
  render(
    <MemoryRouter>
      <OnboardingPage />
    </MemoryRouter>,
  );
  await waitFor(() => expect(getMyCompany).toHaveBeenCalled());
}

/** On step 1: pick a profile document and press Analyse. */
async function analyse(name = "profile.pdf"): Promise<void> {
  await screen.findByRole("button", { name: /Analyse Document/ });
  const input = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["%PDF"], name, { type: "application/pdf" })] } });
  fireEvent.click(screen.getByRole("button", { name: /Analyse Document/ }));
}

/** From Review, go back to step 1. */
async function backToStepOne(): Promise<void> {
  await screen.findByText(/Review Company Details/i);
  fireEvent.click(screen.getByRole("button", { name: "← Back" }));
}

describe("Step 1: analysing another company profile", () => {
  it("asks Spark first when the AI already read a profile, and Cancel spends nothing", async () => {
    await openWizard();
    await backToStepOne();
    await analyse();

    expect(await screen.findByText(ASK_PROFILE)).toBeInTheDocument();
    expect(extractCompanyProfile).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText(ASK_PROFILE)).toBeNull());
    expect(extractCompanyProfile).not.toHaveBeenCalled();
    // Still on step 1 with the file picked.
    expect(screen.getByText("profile.pdf")).toBeInTheDocument();
  });

  it("runs exactly one analysis after Spark agrees", async () => {
    await openWizard();
    await backToStepOne();
    await analyse();
    fireEvent.click(await screen.findByRole("button", { name: "Analyse again" }));

    await screen.findByText(/Review Company Details/i);
    expect(extractCompanyProfile).toHaveBeenCalledTimes(1);
  });

  it("never asks on the first analysis, then asks on the next one", async () => {
    getMyCompany.mockResolvedValue({ ...EMPTY_COMPANY });
    await openWizard();
    await analyse();
    await screen.findByText(/Review Company Details/i);
    expect(extractCompanyProfile).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "← Back" }));
    await analyse("profile-2.pdf");
    expect(await screen.findByText(ASK_PROFILE)).toBeInTheDocument();
    expect(extractCompanyProfile).toHaveBeenCalledTimes(1);
  });

  it("never asks a client admin", async () => {
    authUser = { role: "admin", company_id: "cmp_1", company_name: "Acme" };
    await openWizard();
    await backToStepOne();
    await analyse();

    await screen.findByText(/Review Company Details/i);
    expect(screen.queryByText(ASK_PROFILE)).toBeNull();
    expect(extractCompanyProfile).toHaveBeenCalledTimes(1);
  });
});

describe("Brand: replacing the logo", () => {
  const EXISTING = { name: "old.png", size: 2048, dataUri: "data:image/png;base64,iVBORw0KGgo=" };
  const png = (name = "new.png", size = 1024) => new File([new Uint8Array(size)], name, { type: "image/png" });

  async function renderBrand(props: { logo: typeof EXISTING | null; ask: boolean }) {
    const onLogoChange = vi.fn();
    render(
      <BrandStep
        logo={props.logo}
        onLogoChange={onLogoChange}
        guidelines={{ design: null, brand: null, tone: null }}
        onGuidelineChange={vi.fn()}
        brandColors={{ primary: "#3C0866", secondary: "#5BC9E2", palette_key: "violet_cyan" }}
        onBrandColorsChange={vi.fn()}
        colorSource={null}
        onColorSourceChange={vi.fn()}
        onBack={vi.fn()}
        onContinue={vi.fn()}
        askBeforeReplacingLogo={props.ask}
      />,
    );
    await waitFor(() => expect(getColorPalettesGlobal).toHaveBeenCalled());
    return onLogoChange;
  }

  /** The logo box: the step's only image input (it sits in the Design tab). */
  function pickLogo(file: File): void {
    const input = document.querySelector<HTMLInputElement>(
      'input[type="file"][accept=".png,.jpg,.jpeg,image/png,image/jpeg"]',
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
  }

  it("asks Spark before a replacement logo is read, and Cancel keeps the old one", async () => {
    const onLogoChange = await renderBrand({ logo: EXISTING, ask: true });
    pickLogo(png());

    expect(await screen.findByText(ASK_LOGO)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText(ASK_LOGO)).toBeNull());
    expect(onLogoChange).not.toHaveBeenCalled();
    expect(detectLogoColors).not.toHaveBeenCalled();
  });

  it("reads the new logo once after Spark agrees", async () => {
    const onLogoChange = await renderBrand({ logo: EXISTING, ask: true });
    pickLogo(png());
    fireEvent.click(await screen.findByRole("button", { name: "Replace logo" }));

    await waitFor(() => expect(detectLogoColors).toHaveBeenCalledTimes(1));
    expect(onLogoChange).toHaveBeenCalledWith(expect.objectContaining({ name: "new.png" }));
  });

  it("never asks on the first logo", async () => {
    await renderBrand({ logo: null, ask: true });
    pickLogo(png());
    await waitFor(() => expect(detectLogoColors).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(ASK_LOGO)).toBeNull();
  });

  it("shows the file error, not the popup, for a file that would be refused anyway", async () => {
    await renderBrand({ logo: EXISTING, ask: true });
    pickLogo(png("huge.png", 2 * 1024 * 1024));
    expect(await screen.findByText(/the limit is 1 MB/)).toBeInTheDocument();
    expect(screen.queryByText(ASK_LOGO)).toBeNull();
    expect(detectLogoColors).not.toHaveBeenCalled();
  });

  it("never asks anyone but Spark", async () => {
    await renderBrand({ logo: EXISTING, ask: false });
    pickLogo(png());
    await waitFor(() => expect(detectLogoColors).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(ASK_LOGO)).toBeNull();
  });
});
