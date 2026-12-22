// What's worth testing on the Brand Identity page is the SAVE PAYLOAD, because
// every way it can be wrong is silent:
//
// 1. brand_colors is a jsonb column that PATCH overwrites wholesale — there is
//    no server-side merge — and the backend discards the entire company value
//    when `primary` is missing. A partial payload therefore looks like a
//    successful save and quietly resets the company's brand.
// 2. Clearing a field means sending null, not "". An empty string passes the
//    backend validator and stores a value that reads as "set" forever after.
// 3. Only changed fields may be sent. Sending the logo on every save means a
//    ~1.4 MB request body for a two-character text edit.
// 4. A re-uploaded document must land on the page UNSAVED, so the user can
//    review it — the extract endpoints persist nothing themselves.
// 5. The tone's word lists (banned/preferred words) are never shown, but they
//    must survive every edit of the "How you write" paragraph: the Annual
//    Report Validator searches reports for them.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const getMyCompany = vi.fn();
const getMyCompanyLogo = vi.fn();
const updateMyCompany = vi.fn();
const extractBrandLanguage = vi.fn();
const extractBrandGuideline = vi.fn();
const extractDesignGuideline = vi.fn();
// The guideline size limit the backend reports. 1 MB here so an over-limit
// test file stays small; the cards must show whatever number comes back.
const uploadLimits = vi.fn(async () => ({ guideline_max_mb: 1 }));
const detectLogoColors = vi.fn();
const getCoverTemplatesGlobal = vi.fn(async () => ({ cover_templates: [] }));
const getColorPalettesGlobal = vi.fn();

// The page now disables every field for non-admins (it's reachable by anyone
// with profile access, not just admins, since it's folded into Company
// Profile) — mock an admin so this file's existing save-payload assertions
// keep exercising the editable path.
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { role: "admin" } }),
}));

// Mock the real export names — see onboarding-brand-step.test.tsx for why that
// matters. brand-identity-api-contract.test.tsx is the backstop.
vi.mock("@/lib/api", () => ({
  lookups: { uploadLimits: () => uploadLimits() },
  companies: {
    getMyCompany: () => getMyCompany(),
    getMyCompanyLogo: () => getMyCompanyLogo(),
    updateMyCompany: (body: unknown) => updateMyCompany(body),
  },
  auth: {
    extractBrandLanguage: (f: File) => extractBrandLanguage(f),
    extractBrandGuideline: (f: File) => extractBrandGuideline(f),
    extractDesignGuideline: (f: File) => extractDesignGuideline(f),
    detectLogoColors: (uri: string) => detectLogoColors(uri),
  },
  quarterlyReports: {
    getColorPalettesGlobal: () => getColorPalettesGlobal(),
    // The page no longer reads the cover catalogue (the report-design UI moved
    // to the annual "Create Design" flow). Kept in the mock only so this file
    // stays a faithful stand-in for the module if the page ever calls it again.
    getCoverTemplatesGlobal: () => getCoverTemplatesGlobal(),
  },
  ApiError: class ApiError extends Error {
    status: number;
    body: unknown;
    url: string;
    constructor(status: number, statusText: string, body: unknown, url: string) {
      const detail = (body as { detail?: unknown } | null)?.detail;
      super(typeof detail === "string" && detail ? detail : `API ${status} ${statusText} — ${url}`);
      this.status = status;
      this.body = body;
      this.url = url;
      this.name = "ApiError";
    }
  },
}));

const { default: BrandIdentityPage } = await import("@/pages/BrandIdentityPage");

const PALETTES = [
  { key: "violet_cyan", name: "Violet & Cyan", primary: "#3C0866", secondary: "#5BC9E2" },
  { key: "navy_gold", name: "Navy & Gold", primary: "#0A1F44", secondary: "#C9A227" },
];

const LOGO_URI = "data:image/png;base64,iVBORw0KGgo=";

const SAVED_COLORS = { primary: "#0A1F44", secondary: "#C9A227", palette_key: "navy_gold" };

// The saved tone voice: a paragraph plus the hidden word lists.
const SAVED_VOICE = { summary: "Write plainly.", banned_words: ["synergy"], preferred_words: [] };

const pdf = (name: string) => new File([new Uint8Array(32)], name, { type: "application/pdf" });

const pngFile = (name = "logo.png", size = 1024) =>
  new File([new Uint8Array(size)], name, { type: "image/png" });

async function setup(
  company: Record<string, unknown> = {},
  logo: string | null = LOGO_URI,
) {
  getMyCompany.mockResolvedValue({
    brand_identity_chars: 31,
    brand_voice: SAVED_VOICE,
    brand_voice_status: "done",
    brand_colors: SAVED_COLORS,
    ...company,
  });
  getMyCompanyLogo.mockResolvedValue({ logo_base64: logo });
  getColorPalettesGlobal.mockResolvedValue({ color_palettes: PALETTES });
  updateMyCompany.mockResolvedValue({});

  render(<BrandIdentityPage />);
  // Wait past the loading spinner, open the colour picker (it sits behind the
  // brand colors row's Change button), then wait for the palette fetch, so
  // nothing asserts against a half-mounted page.
  fireEvent.click(await screen.findByRole("button", { name: /^change$/i }));
  await screen.findByRole("button", { name: /navy & gold/i });
}

// The tone card's "How you write" paragraph.
const textarea = () => screen.getByLabelText(/how you write/i) as HTMLTextAreaElement;
const saveButton = () => screen.getByRole("button", { name: /save changes/i });
// In page order: logo, design guidelines, brand guidelines, tone guidelines.
// By type, not page order: the logo takes images, the guidelines PDF/DOCX
// (design, brand, tone, in tab order).
const logoInput = () =>
  document.querySelector('input[type="file"][accept=".png,.jpg,.jpeg,image/png,image/jpeg"]') as HTMLInputElement;
// New colours replace the saved ones only after the user agrees in a popup.
async function agree(): Promise<void> {
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: /use these colours/i }));
}
async function keepMine(): Promise<void> {
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: /keep my colours/i }));
}
const docInputs = () => document.querySelectorAll('input[type="file"][accept=".pdf,.docx"]');

beforeEach(() => {
  vi.clearAllMocks();
  // Here rather than in setup() so a test can override it BEFORE rendering —
  // setup() would otherwise reset it and quietly ignore the override.
  detectLogoColors.mockResolvedValue({
    primary: "#0A5F55", secondary: "#E4A11B",
    palette_key: "custom", source: "vision",
    candidates: ["#0A5F55", "#E4A11B"],
  });
});

describe("Brand Identity page — what it shows", () => {
  it("renders the stored logo, tone paragraph and colors", async () => {
    await setup();

    expect((screen.getByAltText(/company logo/i) as HTMLImageElement).src).toBe(LOGO_URI);
    // The paragraph, not the raw file text: there is no raw-text box any more.
    expect(textarea().value).toBe("Write plainly.");
    expect(screen.queryByText("Voice: confident, plain-spoken.")).not.toBeInTheDocument();
    expect(screen.getByText("Saved document")).toBeInTheDocument();
    // The saved palette is the selected pill, not a default.
    expect(screen.getByRole("button", { name: /navy & gold/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("renders an empty state without crashing when nothing is set", async () => {
    await setup({ brand_identity_chars: 0, brand_voice: null, brand_colors: null }, null);

    // No document, so nothing was read and there is no box to edit.
    expect(screen.queryByLabelText(/how you write/i)).not.toBeInTheDocument();
    expect(screen.getByText(/drag your design guidelines here/i)).toBeInTheDocument();
    expect(screen.getByText(/drag your brand guidelines here/i)).toBeInTheDocument();
    expect(screen.getByText(/drag your glossary & tone guidelines here/i)).toBeInTheDocument();
    expect(screen.queryByAltText(/company logo/i)).not.toBeInTheDocument();
    // The empty state is the drop target, and Save has nothing to do.
    expect(screen.getAllByText(/drag your logo here/i).length).toBeGreaterThan(0);
    expect(saveButton()).toBeDisabled();
  });

  it("offers colors only — no cover picker, typography or sample page", async () => {
    // Designing a report belongs to the annual "Create Design" flow; this page
    // holds the brand values, so the stale report-design UI is gone.
    await setup();
    expect(screen.queryByText(/cover design/i)).toBeNull();
    expect(screen.queryByText(/^report design$/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /^cover$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^page$/i })).toBeNull();
    expect(screen.getByText(/^brand colors$/i)).toBeTruthy();
  });

  it("shows the paragraph's character count only near the cap", async () => {
    await setup();
    // A short paragraph: the counter would only be noise.
    expect(document.querySelector(".ob-char-count")).toBeNull();
    // Over 90% of the cap: it shows. Queried by class because `{n} / {max}`
    // renders as separate text nodes.
    fireEvent.change(textarea(), { target: { value: "x".repeat(1900) } });
    const count = document.querySelector(".ob-char-count");
    expect(count?.textContent).toBe("1,900 / 2,000");
    expect(count?.className).not.toContain("over");
  });

  it("shows a saved file by its length, never asking for its text", async () => {
    await setup();
    expect(screen.getByText(/31 characters · upload a new file to replace it/i)).toBeInTheDocument();
  });

  it("shows the brand guideline's Who you are paragraph", async () => {
    await setup({ brand_guideline_chars: 11, brand_summary: "We put customers first." });
    expect(screen.getByLabelText(/who you are/i)).toHaveValue("We put customers first.");
  });

  it("shows a voice saved in the old separate-fields shape as one paragraph", async () => {
    await setup({
      brand_voice: { register: "formal", person: "first person plural", banned_words: ["synergy"] },
    });
    expect(textarea().value).toBe("Register: formal. Write in the first person plural.");
    // The word list stays hidden.
    expect(textarea().value).not.toContain("synergy");
  });
});

describe("Brand Identity page — the save payload", () => {
  it("keeps Save disabled until something actually changes", async () => {
    await setup();
    expect(saveButton()).toBeDisabled();

    fireEvent.change(textarea(), { target: { value: "Write warmly." } });
    expect(saveButton()).toBeEnabled();
  });

  it("sends ONLY the changed field, keeping the hidden word lists", async () => {
    await setup();
    fireEvent.change(textarea(), { target: { value: "Write warmly." } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    // No logo, no colors, not even the unchanged tone file — a text edit must
    // not ship 1.4 MB of base64. The word lists ride along with the paragraph.
    expect(updateMyCompany).toHaveBeenCalledWith({
      brand_voice: { summary: "Write warmly.", banned_words: ["synergy"], preferred_words: [] },
    });
  });

  it("editing an old-shape voice keeps its word lists", async () => {
    await setup({ brand_voice: { register: "formal", banned_words: ["synergy"], preferred_words: ["the Bank"] } });
    fireEvent.change(textarea(), { target: { value: "Write formally." } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    expect(updateMyCompany).toHaveBeenCalledWith({
      brand_voice: { summary: "Write formally.", banned_words: ["synergy"], preferred_words: ["the Bank"] },
    });
  });

  it("sends the edited Who you are paragraph, and null when it is cleared", async () => {
    await setup({ brand_guideline_chars: 11, brand_summary: "We put customers first." });
    fireEvent.change(screen.getByLabelText(/who you are/i), { target: { value: "   " } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    expect(updateMyCompany).toHaveBeenCalledWith({ brand_summary: null });
  });

  it("sends the COMPLETE brand_colors object, never a partial", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: /violet & cyan/i }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    // PATCH overwrites the whole jsonb column with no merge, and the backend
    // throws the value away entirely if primary is missing.
    expect(updateMyCompany).toHaveBeenCalledWith({
      brand_colors: { primary: "#3C0866", secondary: "#5BC9E2", palette_key: "violet_cyan" },
    });
  });

  // ── the five-role palette ──────────────────────────────────────────────
  // primary/secondary are the only guaranteed roles: accent/text/light arrived
  // later, so a company saved before then has neither the keys nor a default.

  it("renders the three new roles EMPTY for a 2-colour company", async () => {
    await setup();   // SAVED_COLORS is primary + secondary only
    fireEvent.click(screen.getByRole("button", { name: /^custom$/i }));

    expect((screen.getByLabelText(/primary hex value/i) as HTMLInputElement).value)
      .toBe("#0A1F44");
    for (const role of ["accent", "text", "light"]) {
      const field = screen.getByLabelText(new RegExp(`${role} hex value`, "i")) as HTMLInputElement;
      expect(field.value).toBe("");
    }
    // Nothing was touched, so there is still nothing to save.
    expect(saveButton()).toBeDisabled();
  });

  it("a 2-colour company saves unchanged — no empty new keys sneak in", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: /^custom$/i }));
    fireEvent.change(textarea(), { target: { value: "Write warmly." } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    // Merely LOOKING at the five fields must not dirty the colours, and must
    // not write accent/text/light as empty strings into the jsonb.
    expect(updateMyCompany).toHaveBeenCalledWith({
      brand_voice: { summary: "Write warmly.", banned_words: ["synergy"], preferred_words: [] },
    });
  });

  it("sends all five roles as ONE complete object", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: /^custom$/i }));
    for (const [role, hex] of [
      ["accent", "#8B5CF6"], ["text", "#1A1D2E"], ["light", "#EDE9F5"],
    ] as const) {
      fireEvent.change(screen.getByLabelText(new RegExp(`${role} hex value`, "i")), {
        target: { value: hex },
      });
    }
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    // Complete, primary included: PATCH overwrites the whole jsonb with no
    // merge, and the backend drops the value entirely without primary.
    expect(updateMyCompany).toHaveBeenCalledWith({
      brand_colors: {
        primary: "#0A1F44",
        secondary: "#C9A227",
        accent: "#8b5cf6",
        text: "#1a1d2e",
        light: "#ede9f5",
        palette_key: "custom",
      },
    });
  });

  it("logo detection fills primary/secondary only, keeping the other roles", async () => {
    // Auto-deriving accent/text/light from a logo was explicitly deferred, so
    // a logo upload must not blank the three the user chose by hand.
    await setup({
      brand_colors: { ...SAVED_COLORS, accent: "#8b5cf6", light: "#ede9f5" },
    });
    fireEvent.change(logoInput(), { target: { files: [pngFile("new-mark.png")] } });
    await agree();
    await screen.findByRole("button", { name: /undo/i });

    fireEvent.click(saveButton());
    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    expect(updateMyCompany).toHaveBeenCalledWith(expect.objectContaining({
      brand_colors: {
        primary: "#0A5F55", secondary: "#E4A11B", palette_key: "custom",
        accent: "#8b5cf6", light: "#ede9f5",
      },
    }));
  });

  it("NEVER sends report_design, even for a company that has one saved", async () => {
    // The report look is designed in the annual "Create Design" flow now, not
    // here. report_design is still a live column that earnings, board and
    // quarterly read at produce time, and PATCH overwrites that jsonb with no
    // merge — so a stray (or emptied) key in this payload would silently wipe
    // a company's saved design.
    await setup({
      report_design: {
        cover_template_key: "bold",
        typography: { heading_font: "Inter", body_font: "Inter" },
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /violet & cyan/i }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    expect(updateMyCompany.mock.calls[0][0]).not.toHaveProperty("report_design");
  });

  it("sends null — not an empty string — when the tone document is removed", async () => {
    await setup();
    fireEvent.click(screen.getByRole("tab", { name: /glossary & tone/i }));
    fireEvent.click(screen.getByRole("button", { name: /remove glossary & tone guidelines/i }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    // The file and its voice go together, so no stale voice outlives its file.
    expect(updateMyCompany).toHaveBeenCalledWith({ brand_identity: null, brand_voice: null });
  });

  it("sends null when the logo is removed", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: /remove logo/i }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    expect(updateMyCompany).toHaveBeenCalledWith({ logo_base64: null });
  });

  it("re-baselines after a save, so Save goes back to disabled", async () => {
    await setup();
    fireEvent.change(textarea(), { target: { value: "Write warmly." } });
    fireEvent.click(saveButton());

    await screen.findByText(/updated successfully/i);
    expect(saveButton()).toBeDisabled();
  });

  it("surfaces a failed save and leaves the edit in place", async () => {
    await setup();
    updateMyCompany.mockRejectedValue(new Error("Nope."));

    fireEvent.change(textarea(), { target: { value: "Write warmly." } });
    fireEvent.click(saveButton());

    expect(await screen.findByRole("alert")).toHaveTextContent("Nope.");
    expect(textarea().value).toBe("Write warmly.");
    expect(saveButton()).toBeEnabled();   // still dirty — the user can retry
  });
});

describe("Brand Identity page — uploads", () => {
  it("puts a re-uploaded tone document's paragraph on the page WITHOUT saving it", async () => {
    await setup();
    extractBrandLanguage.mockResolvedValue({
      text: "Tone: direct.", chars: 13,
      voice: { summary: "Write directly.", banned_words: ["leverage"], preferred_words: [] },
    });

    fireEvent.change(docInputs()[2], { target: { files: [pdf("voice.pdf")] } });

    await waitFor(() => expect(textarea().value).toBe("Write directly."));
    // Reviewable, not committed — walking away must cost nothing.
    expect(updateMyCompany).not.toHaveBeenCalled();

    // Saved: the new file goes with the new voice, so the server does not read
    // the file again and overwrite what the user checked.
    fireEvent.click(saveButton());
    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    expect(updateMyCompany).toHaveBeenCalledWith({
      brand_identity: "Tone: direct.",
      brand_voice: { summary: "Write directly.", banned_words: ["leverage"], preferred_words: [] },
    });
  });

  it("saves a brand guideline with its Who you are paragraph", async () => {
    await setup();
    extractBrandGuideline.mockResolvedValue({ text: "Brand book.", chars: 11, summary: "We build trust." });

    fireEvent.change(docInputs()[1], { target: { files: [pdf("brand.pdf")] } });
    await waitFor(() => expect(screen.getByLabelText(/who you are/i)).toHaveValue("We build trust."));

    fireEvent.click(saveButton());
    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    expect(updateMyCompany).toHaveBeenCalledWith({
      brand_guideline: "Brand book.", brand_summary: "We build trust.",
    });
  });

  it("design colours replace the saved colours once the user agrees", async () => {
    await setup();
    extractDesignGuideline.mockResolvedValue({
      text: "Navy #1F3A68", chars: 12,
      colors: { primary: "#1F3A68", secondary: "#C8A24A", palette_key: "custom" },
      candidates: ["#1F3A68", "#C8A24A"],
    });

    fireEvent.change(docInputs()[0], { target: { files: [pdf("design.pdf")] } });
    // The saved colours exist, so the page asks first.
    expect(within(await screen.findByRole("dialog")).getByText(/use the colours from your design guidelines\?/i))
      .toBeInTheDocument();
    await agree();
    await screen.findByText(/brand colors set from your design guidelines/i);
    // Only the file's colours show: the presets are hidden.
    expect(screen.getByText(/from your design guidelines · headings/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /violet & cyan/i })).not.toBeInTheDocument();

    fireEvent.click(saveButton());
    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    expect(updateMyCompany).toHaveBeenCalledWith({
      design_guideline: "Navy #1F3A68",
      brand_colors: { primary: "#1f3a68", secondary: "#c8a24a", palette_key: "custom" },
    });
  });

  it("keeps the saved colours when the user says 'Keep my colours'", async () => {
    await setup();
    extractDesignGuideline.mockResolvedValue({
      text: "Navy #1F3A68", chars: 12,
      colors: { primary: "#1F3A68", secondary: "#C8A24A", palette_key: "custom" },
      candidates: ["#1F3A68", "#C8A24A"],
    });

    fireEvent.change(docInputs()[0], { target: { files: [pdf("design.pdf")] } });
    await keepMine();
    expect(screen.getByText(/the colours in your design guidelines aren.t in use/i)).toBeInTheDocument();

    fireEvent.click(saveButton());
    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    expect(updateMyCompany).toHaveBeenCalledWith({ design_guideline: "Navy #1F3A68" });
  });

  it("shows the guideline size limit the backend reports", async () => {
    // No saved documents, so all three cards show their drop box and hint.
    await setup({ brand_identity_chars: 0, brand_voice: null });
    expect(await screen.findAllByText("PDF or DOCX · up to 1 MB")).toHaveLength(3);
  });

  it("rejects a non-PDF/DOCX guideline without calling the extractor", async () => {
    await setup();

    fireEvent.change(docInputs()[2], { target: { files: [pngFile("brand.png")] } });

    expect(screen.getByText(/isn.t supported. Use a PDF or DOCX/i)).toBeInTheDocument();
    expect(extractBrandLanguage).not.toHaveBeenCalled();
    expect(textarea().value).toBe("Write plainly.");
  });

  it("leaves the existing logo alone when a rejected file is picked", async () => {
    await setup();

    // 2 MB — over the 1 MB cap the backend enforces on the decoded bytes.
    fireEvent.change(logoInput(), {
      target: { files: [pngFile("big.png", 2 * 1024 * 1024)] },
    });

    expect(screen.getByText(/the limit is 1 MB/i)).toBeInTheDocument();
    expect((screen.getByAltText(/company logo/i) as HTMLImageElement).src).toBe(LOGO_URI);
    expect(saveButton()).toBeDisabled();   // nothing changed, so nothing to save
  });

  it("blocks Save while the paragraph is over the character cap", async () => {
    await setup();

    fireEvent.change(textarea(), { target: { value: "x".repeat(2001) } });

    expect(saveButton()).toBeDisabled();
    expect(screen.getByText(/1 characters over the limit/i)).toBeInTheDocument();
  });
});

// Auto-filling the colors from a re-uploaded logo. On this page the stakes are
// higher than in onboarding: there is already a SAVED brand, so an unwanted
// detection has something real to clobber. Nothing persists without Save.
describe("Brand Identity page — colors detected from the logo", () => {
  const replaceLogo = () =>
    fireEvent.change(logoInput(), { target: { files: [pngFile("new-mark.png")] } });

  it("applies the detected colors and offers undo", async () => {
    await setup();
    replaceLogo();

    await agree();
    expect(await screen.findByRole("button", { name: /undo/i })).toBeInTheDocument();
    expect(textarea()).toBeInTheDocument();   // page intact
    expect(detectLogoColors.mock.calls[0][0]).toMatch(/^data:image\/png;base64,/);
  });

  it("makes the page dirty so the detected colors can be saved", async () => {
    await setup();
    replaceLogo();
    await agree();
    await screen.findByRole("button", { name: /undo/i });

    fireEvent.click(saveButton());
    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    // Both the new logo AND the colors it produced go up together.
    expect(updateMyCompany).toHaveBeenCalledWith(expect.objectContaining({
      brand_colors: { primary: "#0A5F55", secondary: "#E4A11B", palette_key: "custom" },
      logo_base64: expect.stringMatching(/^data:image\/png;base64,/),
    }));
  });

  it("undo restores the saved colors, leaving only the logo changed", async () => {
    await setup();
    replaceLogo();
    await agree();
    fireEvent.click(await screen.findByRole("button", { name: /undo/i }));

    fireEvent.click(saveButton());
    await waitFor(() => expect(updateMyCompany).toHaveBeenCalled());
    const payload = updateMyCompany.mock.calls[0][0];
    expect(payload).toHaveProperty("logo_base64");
    expect(payload).not.toHaveProperty("brand_colors");
  });

  it("leaves the saved colors alone when the logo carries no color", async () => {
    detectLogoColors.mockResolvedValue({
      primary: null, secondary: null, palette_key: "custom",
      source: "none", candidates: [],
    });
    await setup();
    replaceLogo();

    await waitFor(() => expect(detectLogoColors).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /undo/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /navy & gold/i }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("a failed detection never becomes a logo error", async () => {
    detectLogoColors.mockRejectedValue(new Error("model exploded"));
    await setup();
    replaceLogo();

    // Wait on a POSITIVE condition. Reading the logo is async, so waiting for
    // the progress line to be ABSENT would pass instantly — before the upload
    // even landed — proving nothing and leaving pending work to leak into the
    // next test. Save becoming enabled is proof the logo actually replaced.
    await waitFor(() => expect(saveButton()).toBeEnabled());
    await waitFor(() => expect(detectLogoColors).toHaveBeenCalled());

    expect(screen.queryByText(/reading your logo.s colors/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/couldn.t read that image/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/model exploded/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /undo/i })).not.toBeInTheDocument();
  });

  it("is not attempted for a logo that failed validation", async () => {
    await setup();
    fireEvent.change(logoInput(), {
      target: { files: [pngFile("big.png", 2 * 1024 * 1024)] },
    });
    expect(detectLogoColors).not.toHaveBeenCalled();
  });

  it("stops crediting the logo once the user picks a color by hand", async () => {
    await setup();
    replaceLogo();
    await agree();
    await screen.findByRole("button", { name: /undo/i });

    // The logo's colours hide the presets, so the hand pick is a typed hex.
    fireEvent.change(screen.getByLabelText("Primary hex value"), { target: { value: "#112233" } });
    expect(screen.queryByRole("button", { name: /undo/i })).not.toBeInTheDocument();
  });
});
