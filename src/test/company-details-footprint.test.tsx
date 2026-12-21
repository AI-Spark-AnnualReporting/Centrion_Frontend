// Company Details card: the "Where you operate" section. Admins edit it and
// Save sends only the footprint when only it changed; others see a read-only list.
// Plan: Centrion_Frontend/.claude/plans/operational-footprint.md

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const getMyCompany = vi.fn();
const updateMyCompany = vi.fn();
let role = "admin";

vi.mock("@/lib/api", () => ({
  companies: {
    getMyCompany: () => getMyCompany(),
    updateMyCompany: (body: unknown) => updateMyCompany(body),
  },
  getSectors: () => Promise.resolve([{ id: "sec_ind", code: "industrial", name: "Industrial" }]),
  lookups: {
    operatingCountries: () =>
      Promise.resolve({
        countries: [
          { code: "EGY", name: "Egypt" },
          { code: "SAU", name: "Saudi Arabia" },
        ],
        total: 2,
      }),
  },
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { role, company_id: "cmp_1" } }),
}));

const { CompanyDetailsCard } = await import("@/components/profile/CompanyDetailsCard");

const COMPANY = {
  id: "cmp_1",
  name: "Acme",
  sector_id: "sec_ind",
  headquarter_city: "Riyadh",
  employee_count: 120,
  operational_footprint: [{ country_code: "SAU", cities: ["Riyadh"] }],
};

beforeEach(() => {
  role = "admin";
  getMyCompany.mockReset().mockResolvedValue({ ...COMPANY });
  updateMyCompany.mockReset().mockImplementation(async (body: object) => ({ ...COMPANY, ...body }));
});

async function renderCard() {
  render(<CompanyDetailsCard />);
  const box = await screen.findByRole("region", { name: "Where you operate" });
  await within(box).findByText("Saudi Arabia");
  return box;
}

describe("Where you operate on Company Details", () => {
  it("lets an admin add a city and saves only the footprint", async () => {
    const box = await renderCard();
    const save = screen.getByRole("button", { name: "Save Changes" });
    expect(save).toBeDisabled();

    const city = within(box).getByLabelText("Add a city in Saudi Arabia");
    fireEvent.change(city, { target: { value: "Jubail" } });
    fireEvent.keyDown(city, { key: "Enter" });
    expect(save).toBeEnabled();

    fireEvent.click(save);
    await waitFor(() => expect(updateMyCompany).toHaveBeenCalledTimes(1));
    expect(updateMyCompany).toHaveBeenCalledWith({
      operational_footprint: [{ country_code: "SAU", cities: ["Riyadh", "Jubail"] }],
    });
  });

  it("shows a read-only list to a non-admin", async () => {
    role = "user";
    const box = await renderCard();
    expect(within(box).getByText("Riyadh")).toBeInTheDocument();
    expect(within(box).queryByRole("button", { name: /Add country/ })).toBeNull();
    expect(within(box).queryByRole("textbox")).toBeNull();
  });

  it("treats a company with no footprint as empty", async () => {
    getMyCompany.mockResolvedValue({ ...COMPANY, operational_footprint: undefined });
    render(<CompanyDetailsCard />);
    const box = await screen.findByRole("region", { name: "Where you operate" });
    expect(within(box).getByText(/No countries yet/)).toBeInTheDocument();
  });
});
