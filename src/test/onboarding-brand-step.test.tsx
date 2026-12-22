// The Brand step's silent-failure modes are what's worth testing.
//
// 1. The logo is read to base64 in the browser and stored inline on the company
//    row. A file that fails validation must not partially overwrite a good one,
//    and the data URI handed upward must be the real thing — it goes straight
//    into the report cover with no server-side re-encoding to catch mistakes.
// 2. There are three guideline cards — design, brand and tone — and each must
//    send its file to ITS OWN endpoint and hand back what was read, so the
//    three documents never get mixed up. A document that fails extraction must
//    surface an error and leave any already-accepted document alone.
// 3. What was read is editable: the paragraphs, and the design colours, which
//    only reach the picker when the user clicks "Use as my brand colors".
// 4. Nothing on this step is required, so Continue is only blocked by a
//    paragraph the backend would refuse (over the length cap).

import { useState } from "react";
import type { BrandColorSource } from "@/lib/guidelines";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";

const getColorPalettesGlobal = vi.fn();
const extractBrandLanguage = vi.fn();
const extractBrandGuideline = vi.fn();
const extractDesignGuideline = vi.fn();
// The guideline size limit the backend reports. 1 MB here so an over-limit
// test file stays small; the cards must show whatever number comes back.
const uploadLimits = vi.fn(async () => ({ guideline_max_mb: 1 }));
const detectLogoColors = vi.fn();

// Mock the real export names. Getting this wrong is not a hypothetical: an
// earlier version stubbed a `reports` object that doesn't own the palette
// function, so the suite passed while the live step white-screened. The contract
// test in onboarding-brand-api-contract.test.tsx is the backstop for that.
vi.mock("@/lib/api", () => ({
  lookups: { uploadLimits: () => uploadLimits() },
  quarterlyReports: { getColorPalettesGlobal: () => getColorPalettesGlobal() },
  auth: {
    extractBrandLanguage: (f: File) => extractBrandLanguage(f),
    extractBrandGuideline: (f: File) => extractBrandGuideline(f),
    extractDesignGuideline: (f: File) => extractDesignGuideline(f),
    detectLogoColors: (uri: string) => detectLogoColors(uri),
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

const { default: BrandStep } = await import("@/pages/onboarding/BrandStep");
const { ApiError } = await import("@/lib/api");
const { EMPTY_GUIDELINES } = await import("@/types/brand");

const PALETTES = [
  { key: "violet_cyan", name: "Violet & Cyan", primary: "#3C0866", secondary: "#5BC9E2" },
  { key: "navy_gold", name: "Navy & Gold", primary: "#0A1F44", secondary: "#C9A227" },
];

const DEFAULT_BRAND = { primary: "#3C0866", secondary: "#5BC9E2", palette_key: "violet_cyan" };
// Colours the user picked themselves: an upload must ask before replacing them.
const PICKED = { primary: "#0A1F44", secondary: "#C9A227", palette_key: "navy_gold" };

type BrandStepProps = Parameters<typeof BrandStep>[0];

// The Brand step with real state behind it, the way OnboardingPage holds it:
// the logo, the guidelines and the colours change when the step changes them,
// and every change is also recorded on the spies the tests check. The step's
// colour rules read that state back (the logo's own colours, the design
// guideline's colours), so fixed props would not exercise them.
function Harness({ initial, spies }: { initial: BrandStepProps; spies: BrandStepProps }) {
  const [logo, setLogo] = useState(initial.logo);
  const [guidelines, setGuidelines] = useState(initial.guidelines);
  const [brandColors, setBrandColors] = useState(initial.brandColors);
  const [colorSource, setColorSource] = useState(initial.colorSource);
  return (
    <BrandStep
      {...initial}
      logo={logo}
      onLogoChange={(next) => { spies.onLogoChange(next); setLogo(next); }}
      guidelines={guidelines}
      onGuidelineChange={(kind, value) => {
        spies.onGuidelineChange(kind, value);
        setGuidelines((prev) => ({ ...prev, [kind]: value }));
      }}
      brandColors={brandColors}
      onBrandColorsChange={(next) => { spies.onBrandColorsChange(next); setBrandColors(next); }}
      colorSource={colorSource}
      onColorSourceChange={setColorSource}
    />
  );
}

// Awaits the palette fetch settling, so no test asserts against a
// half-mounted component (and React doesn't warn about an unwrapped update).
// Returns the spies. Overrides only ever replace starting values (logo,
// guidelines, colours), never a callback, so the returned spies are the live ones.
async function setup(overrides: Partial<BrandStepProps> = {}, { openPicker = true } = {}) {
  const props = {
    logo: null,
    onLogoChange: vi.fn(),
    guidelines: EMPTY_GUIDELINES,
    onGuidelineChange: vi.fn(),
    brandColors: DEFAULT_BRAND,
    onBrandColorsChange: vi.fn(),
    colorSource: null as BrandColorSource,
    onColorSourceChange: vi.fn(),
    onBack: vi.fn(),
    onContinue: vi.fn(),
  };
  render(<Harness initial={{ ...props, ...overrides }} spies={props} />);
  if (openPicker) {
    // The colour picker sits behind the brand colors row's Change button.
    fireEvent.click(screen.getByRole("button", { name: /^change$/i }));
    await screen.findByRole("button", { name: /violet & cyan/i });
  }
  return props;
}

// New colours (from a design file or the logo) replace the current ones only
// after the user agrees in a popup. These answer it.
async function agree(): Promise<void> {
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: /use these colours/i }));
}
async function keepMine(): Promise<void> {
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: /keep my colours/i }));
}

const pngFile = (name = "logo.png", size = 1024) =>
  new File([new Uint8Array(size)], name, { type: "image/png" });

const docFile = (name = "guideline.pdf") =>
  new File([new Uint8Array(512)], name, { type: "application/pdf" });

const pickedLogo = (name = "acme-mark.png") => ({
  name,
  size: 2048,
  dataUri: "data:image/png;base64,iVBORw0KGgo=",
});

const pickedTone = (name = "tone.pdf") => ({
  name,
  text: "Voice: confident, plain-spoken.",
  chars: 31,
  summary: "Write plainly.",
  voice: { summary: "Write plainly.", banned_words: ["synergy"], preferred_words: [] },
});

// The upload boxes share one component, so target them by their file input:
// the logo takes images; the three guideline inputs take PDF/DOCX, in tab
// order design, brand, tone. By type, not page order, so a layout change
// (the logo moved into the Design tab) doesn't silently swap them.
const fileInputs = (accept: string) =>
  Array.from(document.querySelectorAll(`input[type="file"][accept="${accept}"]`)) as HTMLInputElement[];
const logoInput = () => fileInputs(".png,.jpg,.jpeg,image/png,image/jpeg")[0];
const designInput = () => fileInputs(".pdf,.docx")[0];
const brandInput = () => fileInputs(".pdf,.docx")[1];
const toneInput = () => fileInputs(".pdf,.docx")[2];

beforeEach(() => {
  vi.clearAllMocks();
  getColorPalettesGlobal.mockResolvedValue({ color_palettes: PALETTES });
  extractBrandLanguage.mockResolvedValue({
    text: "Voice: plain-spoken.", chars: 20,
    voice: { summary: "Write plainly.", banned_words: ["synergy"], preferred_words: ["customers"] },
  });
  extractBrandGuideline.mockResolvedValue({ text: "We exist to...", chars: 14, summary: "We put customers first." });
  extractDesignGuideline.mockResolvedValue({
    text: "Navy #1F3A68", chars: 12,
    colors: { primary: "#1F3A68", secondary: "#C8A24A", palette_key: "custom" },
    candidates: ["#1F3A68", "#C8A24A"],
  });
  detectLogoColors.mockResolvedValue({
    primary: "#0A5F55", secondary: "#E4A11B",
    palette_key: "custom", source: "vision",
    candidates: ["#0A5F55", "#E4A11B"],
  });
});

describe("nothing on this step is required", () => {
  it("continues with everything empty", async () => {
    const props = await setup();
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(props.onContinue).toHaveBeenCalledOnce();
  });

  it("continues after a failed guideline extraction", async () => {
    extractBrandLanguage.mockRejectedValue(new Error("nope"));
    const props = await setup();
    fireEvent.change(toneInput(), { target: { files: [docFile()] } });
    await screen.findByText(/couldn’t read that document/i);
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(props.onContinue).toHaveBeenCalledOnce();
  });

  it("goes back without validating anything", async () => {
    const props = await setup();
    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(props.onBack).toHaveBeenCalledOnce();
  });
});

// The guidelines sit in one box with a tab each; only the open tab is visible.
const openTab = (name: RegExp) => fireEvent.click(screen.getByRole("tab", { name }));

describe("three separate guideline cards", () => {
  it("shows design, brand and tone guidelines, each with its purpose", async () => {
    await setup();
    // One tab each, design first and open.
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["🎨 Design", "🏷️ Brand", "💬 Glossary & tone"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    // The open tab's purpose sentence is what tells users which file goes where.
    expect(screen.getByText(/upload your design guidelines and your logo/i)).toBeVisible();
    expect(screen.getByText(/we pick your report colours from them/i)).toBeVisible();
    // The Design tab holds, in order: the design upload, the logo, the colours.
    const design = screen.getByRole("tabpanel", { name: /design/i });
    const order = Array.from(design.querySelectorAll('input[type="file"], .gl-row-title'))
      .map((el) => (el.tagName === "INPUT" ? (el as HTMLInputElement).accept : el.textContent));
    expect(order).toEqual([".pdf,.docx", ".png,.jpg,.jpeg,image/png,image/jpeg", "Brand colors"]);
    // Switching tabs shows that tab's purpose instead, and hides the logo.
    openTab(/glossary & tone/i);
    expect(screen.getByText(/words to use and avoid/i)).toBeVisible();
    expect(screen.getByText(/upload your design guidelines and your logo/i)).not.toBeVisible();
    expect(screen.getByText(/drag your logo here/i)).not.toBeVisible();
    expect(screen.queryByText("How your reports look")).not.toBeInTheDocument();
    expect(screen.getByText("Guidelines")).toBeInTheDocument();
  });

  it("sends each file to its own endpoint", async () => {
    const props = await setup();
    fireEvent.change(designInput(), { target: { files: [docFile("design.pdf")] } });
    fireEvent.change(brandInput(), { target: { files: [docFile("brand.pdf")] } });
    fireEvent.change(toneInput(), { target: { files: [docFile("tone.pdf")] } });
    await waitFor(() => expect(props.onGuidelineChange).toHaveBeenCalledTimes(3));

    expect(extractDesignGuideline).toHaveBeenCalledOnce();
    expect(extractBrandGuideline).toHaveBeenCalledOnce();
    expect(extractBrandLanguage).toHaveBeenCalledOnce();
    expect(props.onGuidelineChange).toHaveBeenCalledWith("design", {
      name: "design.pdf", text: "Navy #1F3A68", chars: 12,
      colors: { primary: "#1F3A68", secondary: "#C8A24A", palette_key: "custom" },
    });
    expect(props.onGuidelineChange).toHaveBeenCalledWith("brand", {
      name: "brand.pdf", text: "We exist to...", chars: 14, summary: "We put customers first.",
    });
    // The tone keeps the whole voice, so its hidden word lists are saved too.
    expect(props.onGuidelineChange).toHaveBeenCalledWith("tone", {
      name: "tone.pdf", text: "Voice: plain-spoken.", chars: 20, summary: "Write plainly.",
      voice: { summary: "Write plainly.", banned_words: ["synergy"], preferred_words: ["customers"] },
    });
  });

  it("accepts a DOCX", async () => {
    const props = await setup();
    const docx = new File([new Uint8Array(64)], "voice.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(toneInput(), { target: { files: [docx] } });
    await waitFor(() => expect(props.onGuidelineChange).toHaveBeenCalled());
  });

  it("rejects a non PDF/DOCX before calling the backend", async () => {
    const props = await setup();
    fireEvent.change(brandInput(), { target: { files: [pngFile("chart.png")] } });
    expect(extractBrandGuideline).not.toHaveBeenCalled();
    expect(props.onGuidelineChange).not.toHaveBeenCalled();
    expect(screen.getByText(/use a pdf or docx/i)).toBeInTheDocument();
  });

  it("surfaces the backend's message for an unreadable document", async () => {
    // A scanned PDF: the server explains why, and that reason must reach the user.
    const err = new ApiError(
      422,
      "Unprocessable Entity",
      { detail: "We couldn't read any text from that document." },
      "/x",
    );
    extractDesignGuideline.mockRejectedValue(err);
    const props = await setup();
    fireEvent.change(designInput(), { target: { files: [docFile("scan.pdf")] } });
    expect(await screen.findByText(/couldn't read any text/i)).toBeInTheDocument();
    expect(props.onGuidelineChange).not.toHaveBeenCalled();
  });

  it("a failed extraction leaves an already-accepted document alone", async () => {
    extractBrandLanguage.mockRejectedValue(new Error("nope"));
    const props = await setup({ guidelines: { ...EMPTY_GUIDELINES, tone: pickedTone("good.pdf") } });
    fireEvent.change(toneInput(), { target: { files: [docFile("bad.pdf")] } });
    await screen.findByText(/couldn’t read that document/i);
    expect(props.onGuidelineChange).not.toHaveBeenCalled();
    expect(screen.getByText("good.pdf")).toBeInTheDocument();
  });

  it("shows the character count once read", async () => {
    await setup({ guidelines: { ...EMPTY_GUIDELINES, tone: { ...pickedTone(), chars: 12403 } } });
    expect(screen.getByText(/12,403 characters read/i)).toBeInTheDocument();
  });

  it("can be removed", async () => {
    const props = await setup({ guidelines: { ...EMPTY_GUIDELINES, tone: pickedTone() } });
    openTab(/glossary & tone/i);
    fireEvent.click(screen.getByRole("button", { name: /remove glossary & tone guidelines/i }));
    expect(props.onGuidelineChange).toHaveBeenCalledWith("tone", null);
  });

  it("shows it is reading while a file replaces the saved one", async () => {
    // Before: the old file sat in the row unchanged for the whole read.
    let finish: (v: unknown) => void = () => {};
    extractBrandLanguage.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const props = await setup({ guidelines: { ...EMPTY_GUIDELINES, tone: pickedTone() } });
    openTab(/glossary & tone/i);
    fireEvent.change(toneInput(), { target: { files: [docFile("new-tone.pdf")] } });

    expect(await screen.findByText("Reading your document…")).toBeVisible();
    // ✕ during the read used to be undone when the read came back.
    expect(screen.getByRole("button", { name: /remove glossary & tone guidelines/i })).toBeDisabled();
    // Only the open tone tab has a file, so its Replace is the one visible.
    expect(screen.getByRole("button", { name: "Replace" })).toBeDisabled();

    finish({ text: "Write plainly.", chars: 14, voice: { summary: "Write plainly.", banned_words: [], preferred_words: [] } });
    await waitFor(() => expect(props.onGuidelineChange).toHaveBeenCalledWith(
      "tone", expect.objectContaining({ name: "new-tone.pdf" }),
    ));
    expect(screen.queryByText("Reading your document…")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /remove glossary & tone guidelines/i })).toBeEnabled();
  });

  it("ticks the tab of each uploaded guideline", async () => {
    await setup({ guidelines: { ...EMPTY_GUIDELINES, tone: pickedTone() } });
    expect(screen.getByRole("tab", { name: /glossary & tone/i })).toHaveTextContent("✓");
    expect(screen.getByRole("tab", { name: /design/i })).not.toHaveTextContent("✓");
    expect(screen.getByRole("tab", { name: /brand/i })).not.toHaveTextContent("✓");
  });
});

describe("guideline upload size limit", () => {
  it("shows the limit the backend reports on all three cards", async () => {
    await setup();
    expect(await screen.findAllByText("PDF or DOCX · up to 1 MB")).toHaveLength(3);
  });

  it("refuses a file over the limit without uploading it", async () => {
    const props = await setup();
    await screen.findAllByText("PDF or DOCX · up to 1 MB");
    const big = new File([new Uint8Array(1024 * 1024 + 1)], "big.pdf", { type: "application/pdf" });
    fireEvent.change(brandInput(), { target: { files: [big] } });
    expect(screen.getByText("That file is 1.0 MB — the limit is 1 MB.")).toBeInTheDocument();
    expect(extractBrandGuideline).not.toHaveBeenCalled();
    expect(props.onGuidelineChange).not.toHaveBeenCalled();
  });

  it("still sends a file at the limit", async () => {
    const props = await setup();
    await screen.findAllByText("PDF or DOCX · up to 1 MB");
    const exact = new File([new Uint8Array(1024 * 1024)], "brand.pdf", { type: "application/pdf" });
    fireEvent.change(brandInput(), { target: { files: [exact] } });
    await waitFor(() => expect(props.onGuidelineChange).toHaveBeenCalled());
    expect(extractBrandGuideline).toHaveBeenCalledOnce();
  });
});

describe("what we read from a guideline is editable", () => {
  it("the How you write paragraph can be corrected", async () => {
    const tone = pickedTone();
    const props = await setup({ guidelines: { ...EMPTY_GUIDELINES, tone } });
    const box = screen.getByLabelText(/how you write/i);
    expect(box).toHaveValue("Write plainly.");
    fireEvent.change(box, { target: { value: "Write formally." } });
    expect(props.onGuidelineChange).toHaveBeenCalledWith("tone", { ...tone, summary: "Write formally." });
  });

  it("the Who you are paragraph can be corrected", async () => {
    const brand = { name: "brand.pdf", text: "x", chars: 1, summary: "We put customers first." };
    const props = await setup({ guidelines: { ...EMPTY_GUIDELINES, brand } });
    fireEvent.change(screen.getByLabelText(/who you are/i), { target: { value: "We build." } });
    expect(props.onGuidelineChange).toHaveBeenCalledWith("brand", { ...brand, summary: "We build." });
  });

  it("an empty result still offers the box to write in", async () => {
    const brand = { name: "brand.pdf", text: "x", chars: 1, summary: "" };
    await setup({ guidelines: { ...EMPTY_GUIDELINES, brand } });
    expect(screen.getByLabelText(/who you are/i)).toHaveAttribute("placeholder", expect.stringMatching(/couldn’t find/i));
  });

  it("a paragraph over the cap blocks Continue", async () => {
    const brand = { name: "brand.pdf", text: "x", chars: 1, summary: "x".repeat(2001) };
    const props = await setup({ guidelines: { ...EMPTY_GUIDELINES, brand } });
    expect(screen.getByText(/over the limit/i)).toBeInTheDocument();
    const next = screen.getByRole("button", { name: /continue/i });
    expect(next).toBeDisabled();
    fireEvent.click(next);
    expect(props.onContinue).not.toHaveBeenCalled();
  });
});

describe("design guideline colours", () => {
  const design = (colors: unknown) => ({
    ...EMPTY_GUIDELINES,
    design: { name: "design.pdf", text: "x", chars: 1, colors } as never,
  });

  const TEAL = { primary: "#02778B", secondary: "#36DFC5", palette_key: "custom" };
  const LOGO_COLORS = { primary: "#0A5F55", secondary: "#E4A11B", palette_key: "custom" };
  const readDesignFile = () => {
    extractDesignGuideline.mockResolvedValue({
      text: "Teal #02778B", chars: 12, candidates: ["#02778B", "#36DFC5"],
      colors: { ...TEAL, accent: "" },
    });
    fireEvent.change(designInput(), { target: { files: [docFile("design.pdf")] } });
  };

  it("on a first upload become the brand colors without asking, with the presets hidden", async () => {
    // The starting colours are untouched, so there is nothing to lose.
    const props = await setup();
    readDesignFile();

    // Normalized, custom, and an empty optional role left out.
    await waitFor(() => expect(props.onBrandColorsChange).toHaveBeenCalledWith({
      primary: "#02778b", secondary: "#36dfc5", palette_key: "custom",
    }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(/brand colors set from your design guidelines/i)).toBeInTheDocument();
    // Only these colours show: no preset pills, no Custom button, but each
    // colour can still be corrected, and the report preview stays.
    expect(screen.getByText(/from your design guidelines · headings/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /violet & cyan/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^custom$/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Primary hex value")).toHaveValue("#02778b");
    expect(screen.getByText("Your colours")).toBeInTheDocument();
  });

  it("ask before replacing colours the user picked", async () => {
    const props = await setup({ brandColors: PICKED });
    readDesignFile();

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/use the colours from your design guidelines\?/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/your current brand colours will be replaced/i)).toBeInTheDocument();
    expect(props.onBrandColorsChange).not.toHaveBeenCalled();

    await agree();
    expect(props.onBrandColorsChange).toHaveBeenCalledWith({
      primary: "#02778b", secondary: "#36dfc5", palette_key: "custom",
    });
  });

  it("are kept out on 'Keep my colours', and can still be used later", async () => {
    const props = await setup({ brandColors: PICKED });
    readDesignFile();
    await keepMine();

    expect(props.onBrandColorsChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /navy & gold/i })).toBeInTheDocument();
    expect(screen.getByText(/the colours in your design guidelines aren.t in use/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /use these colours/i }));
    await agree();
    expect(props.onBrandColorsChange).toHaveBeenLastCalledWith({
      primary: "#02778b", secondary: "#36dfc5", palette_key: "custom",
    });
  });

  it("are used without asking when they are already the brand colors", async () => {
    const props = await setup({ brandColors: { primary: "#02778b", secondary: "#36dfc5", palette_key: "custom" } });
    readDesignFile();
    await waitFor(() => expect(props.onBrandColorsChange).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(/from your design guidelines · headings/i)).toBeInTheDocument();
  });

  it("are not used when the primary is not a colour", async () => {
    extractDesignGuideline.mockResolvedValue({
      text: "x", chars: 1, candidates: [],
      colors: { primary: "navy", secondary: "#C8A24A", palette_key: "custom" },
    });
    const props = await setup();
    fireEvent.change(designInput(), { target: { files: [docFile("design.pdf")] } });
    await waitFor(() => expect(props.onGuidelineChange).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(props.onBrandColorsChange).not.toHaveBeenCalled();
    // The presets stay: the user still has to pick.
    expect(screen.getByRole("button", { name: /violet & cyan/i })).toBeInTheDocument();
  });

  it("says so when the file names no colour", async () => {
    await setup({ guidelines: design(null) });
    expect(screen.getByText(/didn’t find a colour palette/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /violet & cyan/i })).toBeInTheDocument();
  });

  it("replace the logo's colours when the user agrees, and stay when the file is removed", async () => {
    // The logo's colours are in use.
    const props = await setup(
      { logo: { ...pickedLogo(), colors: LOGO_COLORS }, brandColors: LOGO_COLORS, colorSource: "logo" },
      { openPicker: false },
    );
    expect(screen.getByText(/from your logo · headings/i)).toBeInTheDocument();

    readDesignFile();
    await agree();
    expect(props.onBrandColorsChange).toHaveBeenLastCalledWith({
      primary: "#02778b", secondary: "#36dfc5", palette_key: "custom",
    });
    expect(screen.getByText(/from your design guidelines · headings/i)).toBeInTheDocument();

    // Removing the file changes no colour; the presets come back.
    const calls = props.onBrandColorsChange.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /remove design guidelines/i }));
    expect(props.onBrandColorsChange.mock.calls.length).toBe(calls);
    expect(screen.getByLabelText("Primary hex value")).toHaveValue("#02778b");
    expect(screen.queryByText(/from your design guidelines · headings/i)).not.toBeInTheDocument();
  });

  it("can be replaced by a logo read afterwards, after asking", async () => {
    const props = await setup(
      { guidelines: design(TEAL), brandColors: TEAL, colorSource: "design" },
      { openPicker: false },
    );
    fireEvent.change(logoInput(), { target: { files: [pngFile()] } });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/use the colours from your logo\?/i)).toBeInTheDocument();
    expect(props.onBrandColorsChange).not.toHaveBeenCalled();
    await agree();
    expect(props.onBrandColorsChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ primary: "#0A5F55", secondary: "#E4A11B" }),
    );
    expect(screen.getByText(/from your logo · headings/i)).toBeInTheDocument();
    // The design file's colours are now offered instead.
    expect(screen.getByText(/the colours in your design guidelines aren.t in use/i)).toBeInTheDocument();
  });
});

describe("logo", () => {
  it("reads a valid PNG into a base64 data URI", async () => {
    const props = await setup();
    const input = logoInput();
    fireEvent.change(input, { target: { files: [pngFile()] } });
    // FileReader is async — the data URI is what gets stored, so wait for it.
    await waitFor(() => expect(props.onLogoChange).toHaveBeenCalled());
    const picked = props.onLogoChange.mock.calls[0][0];
    expect(picked.name).toBe("logo.png");
    expect(picked.dataUri).toMatch(/^data:image\/png;base64,/);
  });

  it("accepts a JPEG", async () => {
    const props = await setup();
    const input = logoInput();
    const jpeg = new File([new Uint8Array(512)], "mark.jpg", { type: "image/jpeg" });
    fireEvent.change(input, { target: { files: [jpeg] } });
    await waitFor(() => expect(props.onLogoChange).toHaveBeenCalled());
    expect(props.onLogoChange.mock.calls[0][0].dataUri).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("rejects a non-image without calling up", async () => {
    const props = await setup();
    const input = logoInput();
    const txt = new File(["hi"], "notes.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [txt] } });
    expect(props.onLogoChange).not.toHaveBeenCalled();
    expect(screen.getByText(/isn’t supported/i)).toBeInTheDocument();
  });

  it("rejects SVG — the backend only stores PNG and JPEG", async () => {
    const props = await setup();
    const input = logoInput();
    const svg = new File(["<svg/>"], "mark.svg", { type: "image/svg+xml" });
    fireEvent.change(input, { target: { files: [svg] } });
    expect(props.onLogoChange).not.toHaveBeenCalled();
  });

  it("rejects an image over 1 MB", async () => {
    const props = await setup();
    const input = logoInput();
    fireEvent.change(input, { target: { files: [pngFile("big.png", 2 * 1024 * 1024)] } });
    expect(props.onLogoChange).not.toHaveBeenCalled();
    expect(screen.getByText(/the limit is 1 MB/i)).toBeInTheDocument();
  });

  it("shows the filename and a remove control once picked", async () => {
    const props = await setup({ logo: pickedLogo() });
    expect(screen.getByText("acme-mark.png")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /remove logo/i }));
    expect(props.onLogoChange).toHaveBeenCalledWith(null);
  });

  it("previews the stored data URI, not a blob URL", async () => {
    await setup({ logo: pickedLogo() });
    const img = screen.getByAltText(/acme-mark\.png preview/i) as HTMLImageElement;
    expect(img.src).toMatch(/^data:image\/png;base64,/);
  });

  it("a rejected file does not clear an already-picked logo", async () => {
    const props = await setup({ logo: pickedLogo("good.png") });
    const input = logoInput();
    fireEvent.change(input, { target: { files: [pngFile("big.png", 2 * 1024 * 1024)] } });
    expect(props.onLogoChange).not.toHaveBeenCalled();
    expect(screen.getByText("good.png")).toBeInTheDocument();
  });

  it("does not block Continue — the logo is optional", async () => {
    const props = await setup();
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(props.onContinue).toHaveBeenCalledOnce();
  });
});

describe("brand colors", () => {
  it("loads the same presets the report builder uses", async () => {
    await setup();
    expect(await screen.findByRole("button", { name: /navy & gold/i })).toBeInTheDocument();
  });

  it("falls back to local presets when the palette call fails", async () => {
    getColorPalettesGlobal.mockRejectedValue(new Error("offline"));
    await setup();
    // Never blocks onboarding: the built-in three are still offered.
    expect(await screen.findByRole("button", { name: /violet & cyan/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /green & slate/i })).toBeInTheDocument();
  });

  it("picking a preset reports the full palette upward", async () => {
    const props = await setup();
    fireEvent.click(await screen.findByRole("button", { name: /navy & gold/i }));
    expect(props.onBrandColorsChange).toHaveBeenCalledWith({
      primary: "#0A1F44",
      secondary: "#C9A227",
      palette_key: "navy_gold",
    });
  });

  it("custom hex marks the palette as custom", async () => {
    const props = await setup();
    fireEvent.click(screen.getByRole("button", { name: /^custom$/i }));
    const hex = await screen.findByLabelText(/primary hex value/i);
    fireEvent.change(hex, { target: { value: "#123456" } });
    expect(props.onBrandColorsChange).toHaveBeenCalledWith(
      expect.objectContaining({ primary: "#123456", palette_key: "custom" }),
    );
  });

  // The company palette is five roles. Only primary/secondary are guaranteed:
  // every company created before it widened has just those two, and so does
  // every preset the server serves — hence the three optional roles.
  it("offers all five role fields in custom mode", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: /^custom$/i }));
    for (const role of ["primary", "secondary", "accent", "text", "light"]) {
      expect(await screen.findByLabelText(new RegExp(`${role} hex value`, "i")))
        .toBeInTheDocument();
    }
  });

  it("leaves the three new roles EMPTY for a 2-colour company", async () => {
    await setup({ brandColors: DEFAULT_BRAND });   // primary + secondary only
    fireEvent.click(screen.getByRole("button", { name: /^custom$/i }));

    expect((await screen.findByLabelText(/primary hex value/i) as HTMLInputElement).value)
      .toBe("#3C0866");
    for (const role of ["accent", "text", "light"]) {
      const field = screen.getByLabelText(new RegExp(`${role} hex value`, "i")) as HTMLInputElement;
      expect(field.value).toBe("");
    }
  });

  it("setting a new role keeps the two the company already had", async () => {
    const props = await setup({ brandColors: DEFAULT_BRAND });
    fireEvent.click(screen.getByRole("button", { name: /^custom$/i }));
    fireEvent.change(await screen.findByLabelText(/accent hex value/i), {
      target: { value: "#8B5CF6" },
    });
    expect(props.onBrandColorsChange).toHaveBeenCalledWith({
      primary: "#3C0866",
      secondary: "#5BC9E2",
      accent: "#8b5cf6",   // normalizeHex lowercases what the user typed
      palette_key: "custom",
    });
  });

  it("picking a preset does not clear the roles the preset omits", async () => {
    // Server presets name primary/secondary only. Choosing one must not throw
    // away an accent the user picked by hand.
    const props = await setup({
      brandColors: { ...DEFAULT_BRAND, accent: "#8B5CF6", palette_key: "custom" },
    });
    fireEvent.click(await screen.findByRole("button", { name: /navy & gold/i }));
    expect(props.onBrandColorsChange).toHaveBeenCalledWith({
      primary: "#0A1F44",
      secondary: "#C9A227",
      accent: "#8B5CF6",
      palette_key: "navy_gold",
    });
  });

  it("warns when the primary is too pale to read, and names the role", async () => {
    await setup({ brandColors: { primary: "#FAFAFA", secondary: "#C9A227", palette_key: "custom" } });
    await waitFor(() =>
      // Gold secondary is 2.4:1 on white too, so the warning names both roles.
      expect(screen.getByText(/Primary and Secondary are pale against white, so we darken them for headings/i)).toBeInTheDocument(),
    );
  });

  it("explains one colour role at a time, on one line", async () => {
    await setup();
    // Nothing tapped: one hint, and no role sentences on screen.
    expect(screen.getByText(/tap a colour to see where it.s used/i)).toBeInTheDocument();
    expect(screen.queryByText(/KPI numbers, dividers/i)).not.toBeInTheDocument();
    // Tapping Secondary shows only its sentence.
    fireEvent.click(screen.getByRole("button", { name: /show where secondary is used/i }));
    expect(screen.getByText(/KPI numbers, dividers/i)).toBeInTheDocument();
    expect(screen.queryByText(/main headings, section titles/i)).not.toBeInTheDocument();
    // Tapping it again goes back to the hint.
    fireEvent.click(screen.getByRole("button", { name: /show where secondary is used/i }));
    expect(screen.getByText(/tap a colour to see where it.s used/i)).toBeInTheDocument();
  });

  it("does not explain a role that has no colour yet", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: /accent is not set/i }));
    expect(screen.getByText(/tap a colour to see where it.s used/i)).toBeInTheDocument();
  });

  it("does not warn on a palette that reads fine on white", async () => {
    await setup({ brandColors: { primary: "#0B5D3B", secondary: "#334155", palette_key: "custom" } });
    await waitFor(() => expect(screen.getByText(/Financial highlights/i)).toBeInTheDocument());
    expect(screen.queryByText(/pale against white/i)).not.toBeInTheDocument();
  });

  it("tells the user where these colors get used", async () => {
    await setup();
    expect(screen.getByText(/headings, tables and cover pages/i)).toBeInTheDocument();
  });

  it("keeps the picker closed until Change is clicked", async () => {
    render(
      <BrandStep
        logo={null} onLogoChange={vi.fn()} guidelines={EMPTY_GUIDELINES}
        onGuidelineChange={vi.fn()} brandColors={DEFAULT_BRAND}
        onBrandColorsChange={vi.fn()} colorSource={null} onColorSourceChange={vi.fn()}
        onBack={vi.fn()} onContinue={vi.fn()}
      />,
    );
    const change = screen.getByRole("button", { name: /^change$/i });
    expect(change).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("button", { name: /violet & cyan/i })).not.toBeInTheDocument();
    fireEvent.click(change);
    expect(await screen.findByRole("button", { name: /violet & cyan/i })).toBeInTheDocument();
  });
});

// Auto-filling the colors from the logo. The rule that matters: detection is a
// convenience bolted onto a picker that already works, so it must never damage
// the upload or a choice the user made themselves.
describe("brand colors detected from the logo", () => {
  const pickLogo = () =>
    fireEvent.change(logoInput(), {
      target: { files: [pngFile()] },
    });

  it("applies the detected colors of a first logo without asking", async () => {
    const props = await setup();
    pickLogo();

    await waitFor(() =>
      expect(props.onBrandColorsChange).toHaveBeenCalledWith({
        primary: "#0A5F55", secondary: "#E4A11B", palette_key: "custom",
      }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Sent the base64 data URI, which is what the endpoint validates and what
    // ends up in companies.logo_base64 — not the File.
    expect(detectLogoColors).toHaveBeenCalledTimes(1);
    expect(detectLogoColors.mock.calls[0][0]).toMatch(/^data:image\/png;base64,/);
  });

  it("shows progress, then the undo affordance", async () => {
    await setup();
    pickLogo();

    expect(await screen.findByText(/reading your logo.s colors/i)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /undo/i })).toBeInTheDocument();
  });

  it("restores the previous colors on undo", async () => {
    const props = await setup();
    pickLogo();

    fireEvent.click(await screen.findByRole("button", { name: /undo/i }));
    expect(props.onBrandColorsChange).toHaveBeenLastCalledWith(DEFAULT_BRAND);
    expect(screen.queryByRole("button", { name: /undo/i })).not.toBeInTheDocument();
  });

  it("changes nothing when the logo carries no color", async () => {
    detectLogoColors.mockResolvedValue({
      primary: null, secondary: null, palette_key: "custom",
      source: "none", candidates: [],
    });
    const props = await setup();
    pickLogo();

    await waitFor(() => expect(detectLogoColors).toHaveBeenCalled());
    expect(props.onBrandColorsChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /undo/i })).not.toBeInTheDocument();
  });

  it("a failed detection never becomes a logo error", async () => {
    // The logo itself was read fine. Reporting a detection failure as an image
    // problem would be a lie, and it's what happens if the call isn't isolated.
    detectLogoColors.mockRejectedValue(new Error("model exploded"));
    const props = await setup();
    pickLogo();

    // Both waits are POSITIVE conditions. Waiting for the progress line to be
    // ABSENT would pass instantly — before the logo was even read — and leave
    // pending work to settle inside the next test.
    await waitFor(() => expect(props.onLogoChange).toHaveBeenCalled());
    await waitFor(() => expect(detectLogoColors).toHaveBeenCalled());

    expect(screen.queryByText(/couldn.t read that image/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/model exploded/i)).not.toBeInTheDocument();
    expect(props.onBrandColorsChange).not.toHaveBeenCalled();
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
    pickLogo();
    await screen.findByRole("button", { name: /undo/i });

    // The logo's colours hide the presets, so the hand pick is a typed hex.
    fireEvent.change(screen.getByLabelText("Primary hex value"), { target: { value: "#112233" } });
    expect(screen.queryByRole("button", { name: /undo/i })).not.toBeInTheDocument();
  });

  it("hides the presets while the logo's colours are in use, and Undo brings them back", async () => {
    await setup();
    pickLogo();
    await screen.findByRole("button", { name: /undo/i });
    expect(screen.getByText(/from your logo · headings/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /violet & cyan/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /undo/i }));
    expect(await screen.findByRole("button", { name: /violet & cyan/i })).toBeInTheDocument();
  });

  it("asks before replacing picked colours; 'Keep my colours' changes nothing and offers them under the logo", async () => {
    const props = await setup({ brandColors: PICKED });
    pickLogo();
    await keepMine();

    expect(props.onBrandColorsChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /navy & gold/i })).toBeInTheDocument();
    expect(screen.getByText(/your logo.s colours aren.t in use/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /use these colours/i }));
    await agree();
    expect(props.onBrandColorsChange).toHaveBeenLastCalledWith({
      primary: "#0A5F55", secondary: "#E4A11B", palette_key: "custom",
    });
  });

  it("asks before a second logo replaces the first logo's colours", async () => {
    const props = await setup();
    pickLogo();
    await screen.findByRole("button", { name: /undo/i });   // first logo: applied, no popup
    detectLogoColors.mockResolvedValue({
      primary: "#112233", secondary: "#445566", palette_key: "custom",
      source: "vision", candidates: [],
    });
    fireEvent.change(logoInput(), { target: { files: [pngFile("second.png")] } });

    expect(within(await screen.findByRole("dialog")).getByText(/use the colours from your logo\?/i))
      .toBeInTheDocument();
    expect(props.onBrandColorsChange).not.toHaveBeenCalledWith(
      expect.objectContaining({ primary: "#112233" }),
    );
  });

  it("a slow detection cannot overwrite a color the user just chose", async () => {
    // Detection resolves only after the manual pick, and must be discarded.
    let release: (v: unknown) => void = () => {};
    detectLogoColors.mockReturnValue(new Promise((r) => { release = r; }));

    const props = await setup();
    pickLogo();
    // Reading the logo to base64 is itself async, so wait until detection is
    // genuinely in flight — otherwise the click lands before it even starts and
    // the test proves nothing.
    await screen.findByText(/reading your logo.s colors/i);

    fireEvent.click(screen.getByRole("button", { name: /navy & gold/i }));
    const callsBefore = props.onBrandColorsChange.mock.calls.length;

    release({ primary: "#0A5F55", secondary: "#E4A11B", palette_key: "custom",
              source: "vision", candidates: [] });
    await waitFor(() =>
      expect(screen.queryByText(/reading your logo.s colors/i)).not.toBeInTheDocument(),
    );
    expect(props.onBrandColorsChange.mock.calls.length).toBe(callsBefore);
  });
});
