// Translator page (Validators -> Translator): upload a .docx, check and edit
// its content, agree, translate, download. Pinned here:
// - only .docx is taken (old .doc and anything else get a plain message)
// - every kind of block is shown and can be edited or removed
// - "Translate to Arabic" stays greyed until the consent box is ticked, and
//   editing after ticking un-ticks it
// - client admin: no cost popup; Spark internal: the popup before EVERY
//   translation, and Cancel sends nothing
// - progress, download with the Arabic file name, failure + Try again
// - a refresh while translating comes back to the same job
// - one click on Translate starts one job, however fast the clicks

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { TranslatorBlock, TranslatorJob, TranslatorLanguage } from "@/types/translator";

const read = vi.fn();
const start = vi.fn();
const poll = vi.fn();
const download = vi.fn();
const content = vi.fn();

class MockApiError extends Error {
  constructor(public status: number, public statusText: string, public body: unknown, public url: string) {
    super(typeof body === "object" && body && "detail" in (body as Record<string, unknown>)
      ? String((body as Record<string, unknown>).detail) : statusText);
  }
}

vi.mock("@/lib/api", () => ({
  ApiError: MockApiError,
  sarTranslator: {
    read: (file: File) => read(file),
    start: (name: string, blocks: TranslatorBlock[], consent: boolean, target: TranslatorLanguage) =>
      start(name, blocks, consent, target),
    poll: (jobId: string) => poll(jobId),
    download: (jobId: string) => download(jobId),
    content: (jobId: string) => content(jobId),
  },
}));

let role = "admin";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({ user: { user_id: "u1", role } }),
}));

const { default: TranslatorPage } = await import("@/pages/TranslatorPage");

const BLOCKS: TranslatorBlock[] = [
  { id: "b1", part: "body", kind: "heading", level: 1, list_kind: null, text: "Annual Review", rows: null, spans: null },
  { id: "b2", part: "body", kind: "paragraph", level: null, list_kind: null, text: "Revenue grew **12%**.", rows: null, spans: null },
  { id: "b3", part: "body", kind: "list_item", level: 0, list_kind: "bullet", text: "New markets", rows: null, spans: null },
  { id: "b4", part: "body", kind: "table", level: null, list_kind: null, text: "", rows: [["Metric", "2025"], ["Revenue", "1,234"]], spans: [[1, 1], [1, 1]] },
  { id: "b5", part: "footer", kind: "paragraph", level: null, list_kind: null, text: "Page {PAGE}", rows: null, spans: null },
];

function job(overrides: Partial<TranslatorJob> = {}): TranslatorJob {
  return { job_id: "job-1", status: "running", stage: "translating", done: 1, total: 4, error: null,
    file_name: "Report - Arabic.docx", ...overrides };
}

function docx(name = "Report.docx") {
  return new File(["x"], name, { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

function fileInput(): HTMLInputElement {
  return document.querySelector('input[type="file"]') as HTMLInputElement;
}

async function uploadAndReview(name = "Report.docx") {
  read.mockResolvedValue({ file_name: name, blocks: BLOCKS, characters: 100 });
  render(<TranslatorPage />);
  fireEvent.change(fileInput(), { target: { files: [docx(name)] } });
  await screen.findByText(/This is everything in the file/);
}

function translateButton() {
  return screen.getByRole("button", { name: /translate to arabic/i });
}

function tickConsent() {
  fireEvent.click(screen.getByRole("checkbox"));
}

describe("Translator page", () => {
  beforeEach(() => {
    role = "admin";
    read.mockReset();
    start.mockReset();
    poll.mockReset();
    download.mockReset();
    content.mockReset();
    content.mockResolvedValue({ blocks: [], target_language: "ar" });
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("takes only .docx files", () => {
    render(<TranslatorPage />);
    expect(fileInput().getAttribute("accept")).toBe(".docx");
    expect(screen.getByText("Only the text is translated. Pictures and charts are left out.")).toBeInTheDocument();
  });

  it.each([
    ["report.pdf", "Only Word files (.docx) can be translated."],
    ["report.doc", "This is an old Word file (.doc). Open it in Word, save it as .docx, and upload it again."],
    ["report", "Only Word files (.docx) can be translated."],
  ])("refuses %s in plain words without calling the server", (name, message) => {
    render(<TranslatorPage />);
    fireEvent.change(fileInput(), { target: { files: [new File(["x"], name)] } });
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(read).not.toHaveBeenCalled();
  });

  it("shows the server's message when the file can't be read, next to the upload box", async () => {
    read.mockRejectedValue(new MockApiError(400, "Bad", { detail: "This file has no text to translate." }, ""));
    render(<TranslatorPage />);
    fireEvent.change(fileInput(), { target: { files: [docx()] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("This file has no text to translate.");
  });

  it("accepts an upper-case .DOCX name", async () => {
    await uploadAndReview("REPORT.DOCX");
    expect(read).toHaveBeenCalled();
  });

  it("shows every part of the document as editable boxes, footer included", async () => {
    await uploadAndReview();
    expect(screen.getByDisplayValue("Annual Review")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Revenue grew **12%**.")).toBeInTheDocument();
    expect(screen.getByDisplayValue("New markets")).toBeInTheDocument();
    expect(screen.getByDisplayValue("1,234")).toBeInTheDocument();
    expect(screen.getByText("Page footer")).toBeInTheDocument();
    expect(screen.getByText("Heading 1")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "List item" })).toHaveValue("New markets");
  });

  it("keeps Translate greyed until consent is ticked", async () => {
    await uploadAndReview();
    expect(translateButton()).toBeDisabled();
    tickConsent();
    expect(translateButton()).toBeEnabled();
  });

  it("un-ticks consent when the content is edited after ticking", async () => {
    await uploadAndReview();
    tickConsent();
    fireEvent.change(screen.getByDisplayValue("New markets"), { target: { value: "New regions" } });
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(translateButton()).toBeDisabled();
  });

  it("sends the edited content, minus removed parts, with consent", async () => {
    start.mockResolvedValue({ job_id: "job-1" });
    poll.mockResolvedValue(job());
    await uploadAndReview();
    fireEvent.change(screen.getByDisplayValue("Revenue"), { target: { value: "Total revenue" } });
    const removeButtons = screen.getAllByRole("button", { name: /remove this part/i });
    fireEvent.click(removeButtons[2]); // the bullet
    tickConsent();
    fireEvent.click(translateButton());

    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    const [name, sent, consent] = start.mock.calls[0];
    expect(name).toBe("Report.docx");
    expect(consent).toBe(true);
    expect(sent.map((b: TranslatorBlock) => b.id)).toEqual(["b1", "b2", "b4", "b5"]);
    expect(sent[2].rows[1][0]).toBe("Total revenue");
  });

  it("can't translate when every part was removed", async () => {
    await uploadAndReview();
    for (const button of screen.getAllByRole("button", { name: /remove this part/i })) {
      fireEvent.click(button);
    }
    tickConsent();
    expect(translateButton()).toBeDisabled();
    expect(screen.getByText(/Every part has been removed/)).toBeInTheDocument();
  });

  it("client admin: no cost popup", async () => {
    start.mockResolvedValue({ job_id: "job-1" });
    poll.mockResolvedValue(job());
    await uploadAndReview();
    tickConsent();
    fireEvent.click(translateButton());
    await waitFor(() => expect(start).toHaveBeenCalled());
    expect(screen.queryByText("Translate this document?")).not.toBeInTheDocument();
  });

  it("Spark: the cost popup comes first, and Cancel sends nothing", async () => {
    role = "spark_internal";
    await uploadAndReview();
    tickConsent();
    fireEvent.click(translateButton());
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Translate this document?")).toBeInTheDocument();
    expect(within(dialog).getByText(/charged to Spark every time/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(start).not.toHaveBeenCalled();
  });

  it("Spark: confirming the popup starts the translation", async () => {
    role = "spark_internal";
    start.mockResolvedValue({ job_id: "job-1" });
    poll.mockResolvedValue(job());
    await uploadAndReview();
    tickConsent();
    fireEvent.click(translateButton());
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Translate" }));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  });

  it("a double click starts only one translation", async () => {
    let resolveStart: (value: { job_id: string }) => void = () => {};
    start.mockImplementation(() => new Promise((resolve) => { resolveStart = resolve; }));
    poll.mockResolvedValue(job());
    await uploadAndReview();
    tickConsent();
    fireEvent.click(translateButton());
    fireEvent.click(screen.getByRole("button", { name: /starting/i }));
    await act(async () => resolveStart({ job_id: "job-1" }));
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("shows a refused start next to the button (e.g. no AI credits)", async () => {
    start.mockRejectedValue(new MockApiError(403, "Forbidden", { detail: "Not enough AI credits." }, ""));
    await uploadAndReview();
    tickConsent();
    fireEvent.click(translateButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Not enough AI credits.");
  });

  it("shows progress, then downloads the file with its Arabic name", async () => {
    start.mockResolvedValue({ job_id: "job-1" });
    poll.mockResolvedValueOnce(job({ done: 1, total: 4 }))
      .mockResolvedValue(job({ status: "completed", stage: null, done: 4, total: 4 }));
    download.mockResolvedValue(new Blob(["docx"]));
    const createUrl = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
    const clicked: string[] = [];
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { clicked.push(this.download); };

    await uploadAndReview();
    tickConsent();
    fireEvent.click(translateButton());
    expect(await screen.findByText("Part 2 of 4")).toBeInTheDocument();
    expect(await screen.findByText("The Arabic version is ready", {}, { timeout: 5000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /download arabic word file/i }));
    await waitFor(() => expect(download).toHaveBeenCalledWith("job-1"));
    await waitFor(() => expect(clicked).toEqual(["Report - Arabic.docx"]));
    HTMLAnchorElement.prototype.click = originalClick;
  });

  it("a failed translation says why and offers Try again with the same content", async () => {
    start.mockResolvedValueOnce({ job_id: "job-1" }).mockResolvedValueOnce({ job_id: "job-2" });
    poll.mockResolvedValueOnce(job({ status: "failed", error: "Part of this document could not be translated. Please try again." }))
      .mockResolvedValue(job({ job_id: "job-2" }));
    await uploadAndReview();
    tickConsent();
    fireEvent.click(translateButton());
    expect(await screen.findByText("Part of this document could not be translated. Please try again.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
    expect(start.mock.calls[1][1]).toEqual(start.mock.calls[0][1]);
  });

  it("comes back to a running translation after a refresh", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "job-7", fileName: "Plan.docx" }));
    poll.mockResolvedValue(job({ job_id: "job-7", done: 2, total: 5 }));
    render(<TranslatorPage />);
    expect(await screen.findByText("Translating into Arabic")).toBeInTheDocument();
    expect(screen.getByText("Plan.docx")).toBeInTheDocument();
    expect(poll).toHaveBeenCalledWith("job-7");
  });

  it("after a refresh a failed job offers Start over only (the edits are gone)", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "job-7", fileName: "Plan.docx" }));
    poll.mockResolvedValue(job({ job_id: "job-7", status: "failed", error: "Out of AI credits." }));
    render(<TranslatorPage />);
    expect(await screen.findByText("Out of AI credits.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start over" })).toBeInTheDocument();
  });

  it("someone else's or a deleted job id stops polling with a message", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "nope", fileName: "x.docx" }));
    poll.mockRejectedValue(new MockApiError(404, "Not Found", { detail: "Translation job not found" }, ""));
    render(<TranslatorPage />);
    expect(await screen.findByText("Translation job not found")).toBeInTheDocument();
    expect(sessionStorage.getItem("translator.job")).toBeNull();
  });

  it("a broken saved job entry is ignored", () => {
    sessionStorage.setItem("translator.job", "{not json");
    render(<TranslatorPage />);
    expect(fileInput()).toBeInTheDocument();
  });

  it("shows a fully bold line without stars and sends it back bold", async () => {
    read.mockResolvedValue({ file_name: "a.docx", characters: 20, blocks: [
      { ...BLOCKS[1], text: "**About the Company**" },
      { ...BLOCKS[3], rows: [["**Item**", "Detail"]], spans: [[1, 1]] },
    ] });
    start.mockResolvedValue({ job_id: "job-1" });
    poll.mockResolvedValue(job());
    render(<TranslatorPage />);
    fireEvent.change(fileInput(), { target: { files: [docx()] } });
    const box = await screen.findByDisplayValue("About the Company");
    expect(screen.queryByDisplayValue("**About the Company**")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Item")).toBeInTheDocument();
    fireEvent.change(box, { target: { value: "About Us" } });
    tickConsent();
    fireEvent.click(translateButton());
    await waitFor(() => expect(start).toHaveBeenCalled());
    const sent = start.mock.calls[0][1];
    expect(sent[0].text).toBe("**About Us**");
    expect(sent[1].rows[0][0]).toBe("**Item**");
  });

  it("clearing a bold line leaves it empty, not as stray stars", async () => {
    read.mockResolvedValue({ file_name: "a.docx", characters: 20, blocks: [
      { ...BLOCKS[1], text: "**Title**" }, BLOCKS[2],
    ] });
    start.mockResolvedValue({ job_id: "job-1" });
    poll.mockResolvedValue(job());
    render(<TranslatorPage />);
    fireEvent.change(fileInput(), { target: { files: [docx()] } });
    fireEvent.change(await screen.findByDisplayValue("Title"), { target: { value: "" } });
    tickConsent();
    fireEvent.click(translateButton());
    await waitFor(() => expect(start).toHaveBeenCalled());
    expect(start.mock.calls[0][1][0].text).toBe("");
  });

  it("shows the step rail on every screen, with the current step marked", async () => {
    render(<TranslatorPage />);
    const steps = screen.getByRole("list", { name: "Steps" });
    expect(within(steps).getByText("Upload").closest("li")).toHaveAttribute("aria-current", "step");
    read.mockResolvedValue({ file_name: "Report.docx", blocks: BLOCKS, characters: 100 });
    fireEvent.change(fileInput(), { target: { files: [docx()] } });
    await screen.findByText(/This is everything in the file/);
    expect(within(steps).getByText("Check the text").closest("li")).toHaveAttribute("aria-current", "step");
  });

  it("the Choose a file button opens the file picker", () => {
    render(<TranslatorPage />);
    const click = vi.spyOn(fileInput(), "click");
    fireEvent.click(screen.getByRole("button", { name: "Choose a file" }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("a dropped file is read like a picked one", async () => {
    read.mockResolvedValue({ file_name: "Report.docx", blocks: BLOCKS, characters: 100 });
    render(<TranslatorPage />);
    fireEvent.drop(screen.getByText("Drop your Word file here"), { dataTransfer: { files: [docx()] } });
    await screen.findByText(/This is everything in the file/);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("shows the finished Arabic on the ready screen, right-to-left, bold kept, page numbers as #", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "job-1", fileName: "Report.docx" }));
    poll.mockResolvedValue(job({ status: "completed", stage: null, done: 4, total: 4 }));
    content.mockResolvedValue({ target_language: "ar", blocks: [
      { ...BLOCKS[0], text: "التقرير السنوي" },
      { ...BLOCKS[1], text: "نما الدخل **12%**." },
      { ...BLOCKS[2], text: "أسواق جديدة" },
      { ...BLOCKS[3], rows: [["البند", "2025"], ["الإيرادات", "1,234"]] },
      { ...BLOCKS[4], text: "الصفحة {PAGE} من {NUMPAGES}" },
      { ...BLOCKS[1], id: "n1", part: "footnote", text: "المصدر: الحسابات" },
    ] });
    render(<TranslatorPage />);
    const page = await screen.findByRole("article", { name: "Arabic translation" }, { timeout: 5000 });
    expect(page).toHaveAttribute("dir", "rtl");
    expect(within(page).getByRole("heading", { name: "التقرير السنوي" })).toBeInTheDocument();
    expect(within(page).getByText("12%").tagName).toBe("STRONG");
    expect(within(page).getByRole("listitem")).toHaveTextContent("أسواق جديدة");
    expect(within(page).getByRole("cell", { name: "1,234" })).toBeInTheDocument();
    expect(within(page).getByText("الصفحة # من #")).toBeInTheDocument();
    expect(within(page).getByText("الحواشي")).toBeInTheDocument();
    expect(content).toHaveBeenCalledWith("job-1");
  });

  it("never turns document text into HTML on the ready screen", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "job-1", fileName: "Report.docx" }));
    poll.mockResolvedValue(job({ status: "completed", stage: null, done: 4, total: 4 }));
    content.mockResolvedValue({ target_language: "ar", blocks: [{ ...BLOCKS[1], text: "<img src=x onerror=alert(1)> نص" }] });
    render(<TranslatorPage />);
    const page = await screen.findByRole("article", { name: "Arabic translation" }, { timeout: 5000 });
    expect(page.querySelector("img")).toBeNull();
    expect(page).toHaveTextContent("<img src=x onerror=alert(1)> نص");
  });

  it("if the Arabic text can't load, says so plainly, offers Try again, and Download still works", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "job-1", fileName: "Report.docx" }));
    poll.mockResolvedValue(job({ status: "completed", stage: null, done: 4, total: 4 }));
    content.mockRejectedValueOnce(new MockApiError(500, "Server Error", null, ""))
      .mockResolvedValueOnce({ target_language: "ar", blocks: [{ ...BLOCKS[1], text: "نص عربي" }] });
    render(<TranslatorPage />);
    expect(await screen.findByText(/could not be shown. You can still download the file/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download arabic word file/i })).toBeEnabled();
    expect(screen.getByText("The Arabic text could not be shown. You can still download the file.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("نص عربي")).toBeInTheDocument();
  });

  it("Arabic text in a box is shown right-to-left by the browser", async () => {
    read.mockResolvedValue({ file_name: "a.docx", characters: 5, blocks: [
      { ...BLOCKS[1], text: "مرحبا بالعالم" },
    ] });
    render(<TranslatorPage />);
    fireEvent.change(fileInput(), { target: { files: [docx()] } });
    const box = await screen.findByDisplayValue("مرحبا بالعالم");
    expect(box.getAttribute("dir")).toBe("auto");
  });

  // ----- Arabic -> English ---------------------------------------------------

  const ARABIC_BLOCKS: TranslatorBlock[] = [
    { ...BLOCKS[0], text: "التقرير السنوي للشركة" },
    { ...BLOCKS[1], text: "نمت الإيرادات بنسبة **12%** خلال العام الماضي." },
  ];

  async function uploadArabicAndReview() {
    read.mockResolvedValue({ file_name: "التقرير.docx", blocks: ARABIC_BLOCKS, characters: 80 });
    render(<TranslatorPage />);
    fireEvent.click(screen.getByRole("radio", { name: /Arabic → English/ }));
    fireEvent.change(fileInput(), { target: { files: [docx("التقرير.docx")] } });
    await screen.findByText(/This is everything in the file/);
  }

  it("offers both directions as one radio group, English → Arabic picked to start with", () => {
    render(<TranslatorPage />);
    const toArabic = screen.getByRole("radio", { name: /English → Arabic/ });
    const toEnglish = screen.getByRole("radio", { name: /Arabic → English/ });
    expect(toArabic).toBeChecked();
    expect(toEnglish).not.toBeChecked();
    expect(toArabic.getAttribute("name")).toBe(toEnglish.getAttribute("name"));
    expect(screen.getByRole("group", { name: "Translate" })).toBeInTheDocument();
  });

  it("picking Arabic → English changes the steps and the promise on the upload screen", () => {
    render(<TranslatorPage />);
    expect(screen.getByText("Download Arabic")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Arabic → English/ }));
    expect(screen.getByRole("radio", { name: /Arabic → English/ })).toBeChecked();
    expect(screen.getByText("Download English")).toBeInTheDocument();
    expect(screen.getByText("A left-to-right English .docx you can open and edit.")).toBeInTheDocument();
  });

  it("the direction can't be changed while the file is being read", async () => {
    let finishRead: (value: unknown) => void = () => {};
    read.mockReturnValue(new Promise((resolve) => { finishRead = resolve; }));
    render(<TranslatorPage />);
    fireEvent.change(fileInput(), { target: { files: [docx()] } });
    expect(await screen.findByText(/Reading Report.docx/)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Arabic → English/ })).toBeDisabled();
    await act(async () => { finishRead({ file_name: "Report.docx", blocks: BLOCKS, characters: 10 }); });
  });

  it("sends the chosen direction with Translate, and the button says English", async () => {
    start.mockResolvedValue({ job_id: "job-1" });
    poll.mockReturnValue(new Promise(() => {}));
    await uploadArabicAndReview();
    tickConsent();
    fireEvent.click(screen.getByRole("button", { name: "Translate to English" }));
    await waitFor(() => expect(start).toHaveBeenCalled());
    expect(start.mock.calls[0][3]).toBe("en");
    expect(JSON.parse(sessionStorage.getItem("translator.job") ?? "{}").targetLanguage).toBe("en");
  });

  it("English → Arabic still sends Arabic", async () => {
    start.mockResolvedValue({ job_id: "job-1" });
    poll.mockReturnValue(new Promise(() => {}));
    await uploadAndReview();
    tickConsent();
    fireEvent.click(translateButton());
    await waitFor(() => expect(start).toHaveBeenCalled());
    expect(start.mock.calls[0][3]).toBe("ar");
  });

  it("the direction can also be changed on the check screen", async () => {
    await uploadArabicAndReview();
    const reviewPicker = screen.getAllByRole("radio", { name: /English → Arabic/ });
    expect(reviewPicker).toHaveLength(1);
    fireEvent.click(reviewPicker[0]);
    expect(screen.getByRole("button", { name: "Translate to Arabic" })).toBeInTheDocument();
  });

  it("warns when the text is already in the chosen language, and Switch fixes it", async () => {
    read.mockResolvedValue({ file_name: "Report.docx", blocks: BLOCKS, characters: 100 });
    render(<TranslatorPage />);
    fireEvent.click(screen.getByRole("radio", { name: /Arabic → English/ }));
    fireEvent.change(fileInput(), { target: { files: [docx()] } });
    await screen.findByText(/This is everything in the file/);
    const hint = screen.getByRole("status");
    expect(hint).toHaveTextContent("Most of this text is already in English. Did you mean English → Arabic?");
    fireEvent.click(within(hint).getByRole("button", { name: "Switch to English → Arabic" }));
    expect(screen.queryByText(/Most of this text is already in/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Translate to Arabic" })).toBeInTheDocument();
  });

  it("does not warn when the direction fits the text", async () => {
    await uploadArabicAndReview();
    expect(screen.queryByText(/Most of this text is already in/)).not.toBeInTheDocument();
  });

  it("does not warn for a document with too few letters to tell", async () => {
    read.mockResolvedValue({ file_name: "a.docx", characters: 10, blocks: [
      { ...BLOCKS[1], text: "Q3 2025" },
      { ...BLOCKS[3], rows: [["1,234", "5,678"]] },
    ] });
    render(<TranslatorPage />);
    fireEvent.click(screen.getByRole("radio", { name: /Arabic → English/ }));
    fireEvent.change(fileInput(), { target: { files: [docx()] } });
    await screen.findByText(/This is everything in the file/);
    expect(screen.queryByText(/Most of this text is already in/)).not.toBeInTheDocument();
  });

  it("shows the Centriyon loader while translating, with the real part count", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "job-7", fileName: "التقرير.docx", targetLanguage: "en" }));
    poll.mockResolvedValue(job({ job_id: "job-7", done: 2, total: 5, target_language: "en" }));
    render(<TranslatorPage />);
    expect(await screen.findByText("Translating into English")).toBeInTheDocument();
    expect(screen.getByText("Centriyon")).toBeInTheDocument();
    expect(screen.getByText("Part 3 of 5")).toBeInTheDocument();
    expect(screen.getByText("Translating into English, part by part")).toBeInTheDocument();
    expect(screen.getByText("Writing the English Word file")).toBeInTheDocument();
  });

  it("an older remembered job with no direction comes back as Arabic", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "job-7", fileName: "Plan.docx" }));
    poll.mockResolvedValue(job({ job_id: "job-7", stage: "preparing", done: 0, total: 5 }));
    render(<TranslatorPage />);
    expect(await screen.findByText("Translating into Arabic")).toBeInTheDocument();
    expect(screen.getByText("Reading the whole document first…")).toBeInTheDocument();
  });

  it("finishes into the English ready screen, left-to-right, with an English file name", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "job-1", fileName: "التقرير.docx", targetLanguage: "en" }));
    poll.mockResolvedValue(job({ status: "completed", stage: null, done: 4, total: 4,
      file_name: "التقرير - English.docx", target_language: "en" }));
    content.mockResolvedValue({ target_language: "en", blocks: [
      { ...BLOCKS[0], text: "Annual Report" },
      { ...BLOCKS[1], id: "n1", part: "footnote", text: "Source: accounts" },
    ] });
    render(<TranslatorPage />);
    const page = await screen.findByRole("article", { name: "English translation" }, { timeout: 5000 });
    expect(page).toHaveAttribute("dir", "ltr");
    expect(page).toHaveAttribute("lang", "en");
    expect(page).not.toHaveClass("tr-arabic");
    expect(within(page).getByText("Notes")).toBeInTheDocument();
    expect(screen.getByText("The English version is ready")).toBeInTheDocument();
    expect(screen.getByText("التقرير - English.docx")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download english word file/i })).toBeInTheDocument();
    expect(screen.getByText("Download English")).toBeInTheDocument();
  });

  it("a failure while translating leaves the loader for the failure card", async () => {
    sessionStorage.setItem("translator.job", JSON.stringify({ jobId: "job-7", fileName: "x.docx", targetLanguage: "en" }));
    poll.mockResolvedValue(job({ job_id: "job-7", status: "failed", error: "Out of AI credits.", target_language: "en" }));
    render(<TranslatorPage />);
    expect(await screen.findByText("Out of AI credits.")).toBeInTheDocument();
    expect(screen.queryByText("Translating into English")).not.toBeInTheDocument();
  });
});
