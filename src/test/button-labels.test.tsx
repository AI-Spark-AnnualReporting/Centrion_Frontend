// Buttons whose words depend on state must say what the click really does.
// Plan: .claude/plans/f10-button-labels.md

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { NewThreadModal } from "@/components/communications/NewThreadModal";
import * as api from "@/lib/api";
import CertificatePage from "@/pages/compliance/CertificatePage";
import ReportsPage from "@/pages/ReportsPage";

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      user_id: "user-1",
      company_id: "company-1",
      permissions: { esg_validator: { read: true, create: true } },
    },
  }),
}));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Certificate download", () => {
  /** Opens the certificate page for a finished run. */
  function openCertificate(certified: boolean, gate: "open" | "blocked") {
    const run = {
      run_id: "run-1", status: "done", report_type: "annual", certified,
      publication_gate: gate, overall_readiness: 90, frameworks: [], results: [], gaps: [],
    };
    vi.spyOn(api.complianceValidation, "getRun").mockResolvedValue(run as never);
    vi.spyOn(api.complianceValidation, "listRuns").mockResolvedValue([]);
    render(
      <MemoryRouter initialEntries={["/runs/run-1"]}>
        <Routes><Route path="/runs/:runId" element={<CertificatePage />} /></Routes>
      </MemoryRouter>,
    );
  }

  it("says certificate only when the run is cleared", async () => {
    openCertificate(true, "open");
    expect(await screen.findByRole("button", { name: "↓ Download certificate (PDF)" })).toBeInTheDocument();
  });

  it.each([[false, "open"], [true, "blocked"]] as const)(
    "says validation results when certified=%s and the gate is %s",
    async (certified, gate) => {
      openCertificate(certified, gate);
      expect(await screen.findByRole("button", { name: "↓ Download validation results (PDF)" })).toBeInTheDocument();
    },
  );
});

describe("ESG validator button", () => {
  it("follows the report and the source that are picked", async () => {
    vi.spyOn(api.reports, "list").mockResolvedValue({
      reports: [{ id: "r-1", period: "FY-2025", report_type: "esg", title: "ESG", generation_config: {} }],
    } as never);
    render(<MemoryRouter initialEntries={["/reports"]}><ReportsPage /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: "Run Validator" })).toBeInTheDocument();

    const option = await screen.findByRole("option", { name: /2025/ });
    fireEvent.change(option.closest("select")!, { target: { value: "r-1" } });
    expect(screen.getByRole("button", { name: "Open report" })).toBeInTheDocument();

    const source = screen.getByRole("option", { name: "Use saved results" }).closest("select")!;
    fireEvent.change(source, { target: { value: "upload" } });
    expect(screen.getByRole("button", { name: "Add documents & re-run" })).toBeInTheDocument();
  });
});

describe("New conversation button", () => {
  it("mentions the email only when the announcement also goes outside", async () => {
    vi.spyOn(api.communications, "threadlessReports").mockResolvedValue({ types: [], reports: [] } as never);
    vi.spyOn(api.communications, "members").mockResolvedValue({ members: [] } as never);
    vi.spyOn(api.communications, "generateAdHocDraft").mockResolvedValue({ subject: "Update", draft: "Hello" } as never);
    render(<NewThreadModal onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Announcement" }));
    expect(screen.getByRole("button", { name: "Start thread" })).toBeInTheDocument();

    // The sharing choice only appears once there is a draft.
    fireEvent.change(screen.getByPlaceholderText(/^e\.g\. Summarize/), { target: { value: "Summarise it" } });
    fireEvent.change(screen.getByPlaceholderText("Paste source text here…"), { target: { value: "Source" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Internally and externally" }));
    expect(screen.getByRole("button", { name: "Start thread & send email" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Internally only" }));
    expect(screen.getByRole("button", { name: "Start thread" })).toBeInTheDocument();
  });
});
