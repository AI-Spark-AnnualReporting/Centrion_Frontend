// QA: the Create Reporting Cycle form showed ONE error at a time as a plain red
// line, and never marked which field was wrong. Now one click lists every problem
// in a 10-second toast, marks each field red with its own message, and both clear
// live as each field is fixed.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { user_id: "usr_admin", full_name: "Acme Admin", role: "admin" } }),
}));

const create = vi.fn();

vi.mock("@/lib/api", () => ({
  adminConsole: {
    listUsers: vi.fn().mockResolvedValue({
      users: [{ user_id: "usr_pm1", full_name: "testpm", role: "project_manager" }],
    }),
  },
  sarCycles: { create: (...a: unknown[]) => create(...a) },
  companies: { getMyCompany: vi.fn().mockResolvedValue({ fiscal_year_end_month: 12 }) },
  license: { usage: vi.fn().mockRejectedValue(new Error("offline")), requestUpgrade: vi.fn() },
}));

const { default: CycleForm } = await import("@/pages/annual-report/CycleForm");
const { Toaster } = await import("@/components/ui/toaster");
const { validateCycleForm } = await import("@/lib/cycleFormValidation");

const LAST_YEAR = new Date().getFullYear() - 1;
const TODAY = new Date().toLocaleDateString("en-CA");

/** A deadline safely in the future, as YYYY-MM-DD. */
function futureDate(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toLocaleDateString("en-CA");
}

/** Renders the form (with the app's real toast area) and opens the collapsed card. */
function renderOpenForm() {
  render(
    <>
      <CycleForm onCreated={vi.fn()} />
      <Toaster />
    </>,
  );
  fireEvent.click(screen.getByText("Create Reporting Cycle"));
}

const nameInput = () => document.getElementById("cycle-name") as HTMLInputElement;
const yearButton = () => document.getElementById("cycle-fiscal-year") as HTMLButtonElement;
const pmSelect = () => document.getElementById("cycle-project-manager") as HTMLSelectElement;
const deadlineInput = () => document.getElementById("cycle-deadline") as HTMLInputElement;
const clickCreate = () => fireEvent.click(screen.getByRole("button", { name: "Create Cycle" }));
const toastList = () => screen.queryByTestId("cycle-error-toast-list");

/** Picks last year from the year grid. */
function pickLastYear() {
  fireEvent.click(yearButton());
  fireEvent.click(screen.getByRole("button", { name: `Last year (${LAST_YEAR})` }));
}

/** Chooses the test PM once the list has loaded. */
async function pickPm() {
  await waitFor(() => expect(screen.getByRole("option", { name: "testpm" })).toBeInTheDocument());
  fireEvent.change(pmSelect(), { target: { value: "usr_pm1" } });
}

describe("validateCycleForm", () => {
  const good = { name: "FY Annual", fiscalYear: LAST_YEAR, projectManagerId: "usr_pm1", submissionDeadline: futureDate() };

  it("returns no errors for a complete form", () => {
    expect(validateCycleForm(good, TODAY)).toEqual({});
  });

  it("returns every problem at once, not just the first", () => {
    const errors = validateCycleForm({ name: "", fiscalYear: null, projectManagerId: "", submissionDeadline: "" }, TODAY);
    expect(Object.keys(errors).sort()).toEqual(["deadline", "fiscalYear", "name", "projectManager"]);
  });

  it("treats spaces only as an empty name", () => {
    expect(validateCycleForm({ ...good, name: "     " }, TODAY).name).toMatch(/Give the cycle a name/);
  });

  it("says how many characters a short name has", () => {
    expect(validateCycleForm({ ...good, name: "qq" }, TODAY).name).toBe("Use at least 3 characters (you have 2).");
    expect(validateCycleForm({ ...good, name: "  q  " }, TODAY).name).toBe("Use at least 3 characters (you have 1).");
  });

  it("accepts an Arabic name of 3+ letters", () => {
    expect(validateCycleForm({ ...good, name: "تقرير" }, TODAY).name).toBeUndefined();
  });

  it("rejects a year outside the picker window", () => {
    expect(validateCycleForm({ ...good, fiscalYear: 1990 }, TODAY).fiscalYear).toMatch(/Pick a year between/);
  });

  it("rejects a past deadline and accepts today", () => {
    expect(validateCycleForm({ ...good, submissionDeadline: "2000-01-01" }, TODAY).deadline).toBe("Pick today or a later date.");
    expect(validateCycleForm({ ...good, submissionDeadline: TODAY }, TODAY).deadline).toBeUndefined();
  });
});

describe("Create Reporting Cycle — error display", () => {
  beforeEach(() => {
    create.mockReset().mockResolvedValue({ id: "cyc_new" });
  });

  it("shows nothing red and no toast before the first Create click", () => {
    renderOpenForm();
    fireEvent.change(nameInput(), { target: { value: "q" } });
    expect(toastList()).toBeNull();
    expect(nameInput().className).not.toContain("inp-error");
    expect(nameInput()).not.toHaveAttribute("aria-invalid");
  });

  it("an empty form: one toast lists all 4 problems, every field is marked", async () => {
    renderOpenForm();
    clickCreate();
    expect(await screen.findByText("Fix 4 things to create this cycle")).toBeInTheDocument();
    const list = toastList()!;
    for (const label of ["Cycle Name:", "Fiscal Year:", "Project Manager:", "Submission Deadline:"]) {
      expect(within(list).getByText(label)).toBeInTheDocument();
    }
    for (const el of [nameInput(), yearButton(), pmSelect(), deadlineInput()]) {
      expect(el.className).toContain("inp-error");
      expect(el).toHaveAttribute("aria-invalid", "true");
      const messageId = el.getAttribute("aria-describedby")!;
      expect(document.getElementById(messageId)?.textContent).toBeTruthy();
    }
    expect(create).not.toHaveBeenCalled();
  });

  it("the cursor jumps to the first wrong field", async () => {
    renderOpenForm();
    await pickPm();
    fireEvent.change(nameInput(), { target: { value: "FY Annual" } });
    clickCreate();
    expect(document.activeElement).toBe(yearButton());
  });

  it("QA case: 'qq', no year, no deadline → 3 problems on the first click", async () => {
    renderOpenForm();
    await pickPm();
    fireEvent.change(nameInput(), { target: { value: "qq" } });
    clickCreate();
    expect(await screen.findByText("Fix 3 things to create this cycle")).toBeInTheDocument();
    expect(within(toastList()!).getByText(/Use at least 3 characters \(you have 2\)\./)).toBeInTheDocument();
    expect(pmSelect().className).not.toContain("inp-error");
  });

  it("the toast shrinks as fields are fixed and closes when all are fixed", async () => {
    renderOpenForm();
    clickCreate();
    expect(await screen.findByText("Fix 4 things to create this cycle")).toBeInTheDocument();

    fireEvent.change(nameInput(), { target: { value: "FY Annual Report" } });
    expect(await screen.findByText("Fix 3 things to create this cycle")).toBeInTheDocument();
    expect(nameInput().className).not.toContain("inp-error");

    pickLastYear();
    await pickPm();
    expect(await screen.findByText("Fix 1 thing to create this cycle")).toBeInTheDocument();

    fireEvent.change(deadlineInput(), { target: { value: futureDate() } });
    await waitFor(() => expect(screen.queryByText(/to create this cycle$/)).toBeNull());

    clickCreate();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  });

  it("clicking Create twice shows one toast, not two", async () => {
    renderOpenForm();
    clickCreate();
    clickCreate();
    await screen.findByText("Fix 4 things to create this cycle");
    expect(screen.getAllByText("Fix 4 things to create this cycle")).toHaveLength(1);
  });

  it("a server failure shows a 'Couldn't create the cycle' toast with the reason", async () => {
    create.mockReset().mockRejectedValue(new Error("A cycle for this year already exists."));
    renderOpenForm();
    fireEvent.change(nameInput(), { target: { value: "FY Annual Report" } });
    pickLastYear();
    await pickPm();
    fireEvent.change(deadlineInput(), { target: { value: futureDate() } });
    clickCreate();
    expect(await screen.findByText("Couldn't create the cycle")).toBeInTheDocument();
    expect(screen.getByText("A cycle for this year already exists.")).toBeInTheDocument();
  });
});
