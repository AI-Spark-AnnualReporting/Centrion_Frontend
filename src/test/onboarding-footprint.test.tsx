// Onboarding Review step: the "Where you operate" box (operational footprint).
// It is filled from the company row (the signup AI may have found it), carries
// the AI chip only then, is optional, and is sent with the onboarding payload.
// Plan: Centrion_Frontend/.claude/plans/operational-footprint.md

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { OnboardingPayload } from "@/types/auth";

const getMyCompany = vi.fn();
const operatingCountries = vi.fn();
const setupPayloads: OnboardingPayload[] = [];

vi.mock("@/lib/api", () => ({
  companies: { getMyCompany: () => getMyCompany(), ingestOnboarding: vi.fn() },
  lookups: { operatingCountries: () => operatingCountries() },
  extractCompanyProfile: vi.fn(),
  getSectors: () => Promise.resolve([{ id: "sec_fin", code: "financial_services", name: "Financial Services" }]),
  sparkInternal: {},
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message?: string) {
      super(message ?? `ApiError ${status}`);
      this.status = status;
    }
  },
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { role: "admin", company_id: "cmp_1", company_name: "Acme" }, refresh: vi.fn() }),
}));

// The later steps are stand-ins: this test is about what the Review step sends.
vi.mock("@/pages/onboarding/BrandStep", () => ({
  default: ({ onContinue }: { onContinue: () => void }) => (
    <button type="button" onClick={onContinue}>Brand continue</button>
  ),
}));
vi.mock("@/pages/onboarding/DepartmentSelectionStep", () => ({
  default: ({ onSubmit }: { onSubmit: () => void }) => (
    <button type="button" onClick={onSubmit}>Departments continue</button>
  ),
}));
vi.mock("@/pages/onboarding/UploadReportsStep", () => ({
  default: ({ onSkip }: { onSkip?: () => void }) => (
    <button type="button" onClick={onSkip}>Skip uploads</button>
  ),
}));
vi.mock("@/pages/onboarding/SetupInProgressAnimation", () => ({
  default: ({ payload }: { payload: OnboardingPayload }) => {
    setupPayloads.push(payload);
    return <div>Setting up</div>;
  },
}));

const { default: OnboardingPage } = await import("@/pages/OnboardingPage");

// Every required field filled except the fiscal year, which is never seeded.
const COMPANY = {
  id: "cmp_1",
  name: "Acme",
  description: "Acme is a Saudi industrial group with a long enough description.",
  sector_id: "sec_fin",
  employee_count: 50,
  company_profile: "listed",
  reporting_sector: "general",
  headquarter_city: "Riyadh",
  profile_extraction_status: "done",
  created_by: null,
};

beforeEach(() => {
  setupPayloads.length = 0;
  getMyCompany.mockReset().mockResolvedValue({ ...COMPANY, operational_footprint: [] });
  operatingCountries.mockReset().mockResolvedValue({
    countries: [
      { code: "EGY", name: "Egypt" },
      { code: "SAU", name: "Saudi Arabia" },
    ],
    total: 2,
  });
});

afterEach(() => vi.restoreAllMocks());

async function openReview() {
  render(
    <MemoryRouter>
      <OnboardingPage />
    </MemoryRouter>,
  );
  await screen.findByText(/Review Company Details/i);
  return screen.getByRole("region", { name: "Where you operate" });
}

/** From Review, go through every later step until setup starts. */
async function finishOnboarding() {
  fireEvent.change(screen.getByDisplayValue("Select the month it ends"), { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: /Looks good, Continue/i }));
  fireEvent.click(await screen.findByRole("button", { name: "Brand continue" }));
  fireEvent.click(await screen.findByRole("button", { name: "Departments continue" }));
  fireEvent.click(await screen.findByRole("button", { name: "Skip uploads" }));
  await screen.findByText("Setting up");
  return setupPayloads[setupPayloads.length - 1];
}

describe("Where you operate on the Review step", () => {
  it("starts empty, without an AI chip, and is optional", async () => {
    const box = await openReview();
    expect(within(box).getByText(/No countries yet/)).toBeInTheDocument();
    expect(box.querySelector(".ai-chip")).toBeNull();
    const payload = await finishOnboarding();
    expect(payload.operational_footprint).toEqual([]);
  });

  it("is filled from the company row with the AI chip and the HQ mark", async () => {
    getMyCompany.mockResolvedValue({
      ...COMPANY,
      operational_footprint: [{ country_code: "SAU", cities: ["Riyadh", "Jubail"] }],
    });
    const box = await openReview();
    expect(await within(box).findByText("Saudi Arabia")).toBeInTheDocument();
    expect(box.querySelector(".ai-chip")).not.toBeNull();
    const riyadh = within(box).getByText("Riyadh").closest(".fp-chip") as HTMLElement;
    expect(within(riyadh).getByText("HQ")).toBeInTheDocument();
    // The "AI extracted" badge counts the footprint too.
    expect(screen.getByText("AI extracted")).toBeInTheDocument();
  });

  it("sends what the admin built with the onboarding payload", async () => {
    const box = await openReview();
    fireEvent.click(within(box).getByRole("button", { name: /Add country/ }));
    fireEvent.click(await screen.findByRole("option", { name: /Egypt/ }));
    const city = await within(box).findByLabelText("Add a city in Egypt");
    fireEvent.change(city, { target: { value: "Cairo" } });
    fireEvent.keyDown(city, { key: "Enter" });

    const payload = await finishOnboarding();
    expect(payload.operational_footprint).toEqual([{ country_code: "EGY", cities: ["Cairo"] }]);
  });

  it("has an info button that explains the field", async () => {
    const box = await openReview();
    expect(within(box).getByRole("button", { name: "About Where you operate" })).toBeInTheDocument();
  });
});
