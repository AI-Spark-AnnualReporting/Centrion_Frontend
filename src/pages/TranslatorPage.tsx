// Translator (Validators -> Translator): translate a Word document, English ->
// Arabic or Arabic -> English. The user picks the direction by hand (radio
// cards); nothing is chosen for them. For client admins and Spark internal.
// Served by the SAR backend.
//
// One page, five states:
//   upload    pick the direction and a .docx; it is read on the server (no AI)
//   review    every part of the document as an editable box, the direction
//             again, a consent tick box, and "Translate to Arabic / English"
//             (greyed until ticked)
//   running   the full-screen Centriyon loader, driven by the real job
//             (polled every 3 s); the job id is kept for this browser tab, so
//             a refresh comes back to it
//   done      download the translated Word file, and see it as a page
//   failed    the server's plain message; "Try again" re-sends the same
//             edited content when the page still has it
//
// Spark internal is never charged, but every translation costs Spark money:
// each Translate (and Try again) first asks, with the same popup onboarding
// uses (RerunCostDialog). Client admins never see it.
// Plan: Centriton/.claude/plans/document-translator.md

import { useCallback, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { AlertTriangle, Check, Download, FileText, Loader2 } from "lucide-react";
import { ApiError, sarTranslator } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import RerunCostDialog from "@/pages/onboarding/RerunCostDialog";
import AiLoadingScreen from "@/pages/onboarding/AiLoadingScreen";
import { TranslatorContentEditor } from "@/components/translator/TranslatorContentEditor";
import { TranslatorDirectionPicker } from "@/components/translator/TranslatorDirectionPicker";
import { TranslatorResultPreview } from "@/components/translator/TranslatorResultPreview";
import { languageName } from "@/components/translator/translatorLanguage";
import "./translator.css";
import { DARK, MUTED, PRIMARY, RED } from "@/pages/compliance/compliance-ui";
import type { TranslatorBlock, TranslatorJob, TranslatorLanguage } from "@/types/translator";

const POLL_MS = 3000;
// A few failed polls in a row (a network blip) are retried before giving up.
const MAX_POLL_ERRORS = 5;
// Kept per browser tab, so a refresh while translating comes back to the job.
const JOB_STORAGE_KEY = "translator.job";
const NOT_DOCX_MESSAGE = "Only Word files (.docx) can be translated.";
const CONSENT_TEXT = "I have read the content above and it is exactly what I want translated.";

// The full-screen loader's tips: true facts about this translator.
const LOADER_TIPS = [
  "Every figure is hidden from the AI and put back exactly as written, so no number can change.",
  "Names and job titles are fixed once at the start, so they read the same on every page.",
  "Long documents are split into parts, and up to six parts are translated at the same time.",
  "Headings, lists, tables, the header and the footer keep their order in the Word file.",
  "You can leave this page and come back to it in this tab: the translation keeps going.",
];

type State =
  | { stage: "upload" }
  | { stage: "reading"; fileName: string }
  | { stage: "review"; fileName: string }
  | { stage: "running"; fileName: string; jobId: string }
  | { stage: "done"; fileName: string; jobId: string; outputName: string }
  | { stage: "failed"; fileName: string; message: string };

/** The language a document is mostly written in, from its letters; null when
 *  it has too few letters to tell, or is evenly mixed. */
function mostlyWrittenIn(blocks: TranslatorBlock[]): TranslatorLanguage | null {
  let arabic = 0;
  let latin = 0;
  for (const block of blocks) {
    const texts = block.kind === "table" ? (block.rows ?? []).flat() : [block.text];
    for (const text of texts) {
      arabic += (text.match(/[\u0600-\u06FF\u0750-\u077F]/g) ?? []).length;
      latin += (text.match(/[A-Za-z]/g) ?? []).length;
    }
  }
  const letters = arabic + latin;
  if (letters < 20) return null;
  if (arabic / letters >= 0.7) return "ar";
  if (latin / letters >= 0.7) return "en";
  return null;
}

/** The other direction: Arabic -> English when the target is Arabic, and back. */
function otherLanguage(language: TranslatorLanguage): TranslatorLanguage {
  return language === "ar" ? "en" : "ar";
}

/** "English → Arabic" for a translation into Arabic, "Arabic → English" into English. */
function directionLabel(target: TranslatorLanguage): string {
  return target === "ar" ? "English → Arabic" : "Arabic → English";
}

/** The plain message for an error from the server or the network. */
function messageOf(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return fallback;
}

/** True when the document has any words left to translate. */
function hasText(blocks: TranslatorBlock[]): boolean {
  return blocks.some((block) =>
    block.kind === "table"
      ? (block.rows ?? []).some((row) => row.some((cell) => cell.trim() !== ""))
      : block.text.trim() !== "",
  );
}

function rememberJob(jobId: string, fileName: string, targetLanguage: TranslatorLanguage) {
  try {
    sessionStorage.setItem(JOB_STORAGE_KEY, JSON.stringify({ jobId, fileName, targetLanguage }));
  } catch {
    /* private mode: a refresh simply won't come back to the job */
  }
}

function forgetJob() {
  try {
    sessionStorage.removeItem(JOB_STORAGE_KEY);
  } catch {
    /* nothing to forget */
  }
}

function rememberedJob(): { jobId: string; fileName: string; targetLanguage: TranslatorLanguage } | null {
  try {
    const raw = sessionStorage.getItem(JOB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.jobId === "string" && typeof parsed?.fileName === "string") {
      // A job remembered before Arabic -> English existed has no language: Arabic.
      const targetLanguage: TranslatorLanguage = parsed.targetLanguage === "en" ? "en" : "ar";
      return { jobId: parsed.jobId, fileName: parsed.fileName, targetLanguage };
    }
  } catch {
    /* a broken entry: start fresh */
  }
  return null;
}

export default function TranslatorPage() {
  const { user } = useAuth();
  const isSpark = user?.role === "spark_internal";

  const [state, setState] = useState<State>(() => {
    const job = rememberedJob();
    return job ? { stage: "running", fileName: job.fileName, jobId: job.jobId } : { stage: "upload" };
  });
  const [blocks, setBlocks] = useState<TranslatorBlock[]>([]);
  const [edited, setEdited] = useState(false);
  const [consent, setConsent] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [askingCost, setAskingCost] = useState(false);
  // The language to translate INTO. English -> Arabic until the user picks.
  const [targetLanguage, setTargetLanguage] = useState<TranslatorLanguage>(
    () => rememberedJob()?.targetLanguage ?? "ar",
  );

  // Any change to the content after it was read: needed for the "leave the
  // page?" warning, and it un-ticks consent (what was agreed to changed).
  const setBlocksFromEditor = useCallback((change: SetStateAction<TranslatorBlock[]>) => {
    setBlocks(change);
    setEdited(true);
    setConsent(false);
  }, []);

  // Leaving with unsaved edits asks first (the edits live only on this page).
  useEffect(() => {
    if (state.stage !== "review" || !edited) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [state.stage, edited]);

  async function pickFile(file: File | null) {
    setUploadError(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".docx")) {
      setUploadError(
        file.name.toLowerCase().endsWith(".doc")
          ? "This is an old Word file (.doc). Open it in Word, save it as .docx, and upload it again."
          : NOT_DOCX_MESSAGE,
      );
      return;
    }
    setState({ stage: "reading", fileName: file.name });
    try {
      const result = await sarTranslator.read(file);
      setBlocks(result.blocks);
      setEdited(false);
      setConsent(false);
      setStartError(null);
      setState({ stage: "review", fileName: result.file_name });
    } catch (error) {
      setUploadError(messageOf(error, "The file could not be read. Check your connection and try again."));
      setState({ stage: "upload" });
    }
  }

  function startOver() {
    forgetJob();
    setBlocks([]);
    setEdited(false);
    setConsent(false);
    setStartError(null);
    setUploadError(null);
    setState({ stage: "upload" });
  }

  // Spark: ask about the cost first. Client admins: go straight on.
  function askToTranslate() {
    if (starting) return;
    if (isSpark) {
      setAskingCost(true);
      return;
    }
    void translate();
  }

  async function translate() {
    setAskingCost(false);
    if (starting || !consent || !hasText(blocks)) return;
    const fileName = state.stage === "upload" ? "" : state.fileName;
    setStarting(true);
    setStartError(null);
    try {
      const { job_id } = await sarTranslator.start(fileName, blocks, true, targetLanguage);
      rememberJob(job_id, fileName, targetLanguage);
      setEdited(false);
      setState({ stage: "running", fileName, jobId: job_id });
    } catch (error) {
      const message = messageOf(error, "The translation could not start. Check your connection and try again.");
      if (state.stage === "failed") {
        setState({ stage: "failed", fileName, message });
      } else {
        setStartError(message);
      }
    } finally {
      setStarting(false);
    }
  }

  const onJobFinished = useCallback((job: TranslatorJob | null, fileName: string, error?: string) => {
    if (job && job.status === "completed") {
      if (job.target_language) setTargetLanguage(job.target_language);
      setState({ stage: "done", fileName, jobId: job.job_id, outputName: job.file_name });
      return;
    }
    forgetJob();
    setState({ stage: "failed", fileName, message: job?.error || error || "The translation did not finish. Please try again." });
  }, []);

  const costDialog = (
    <RerunCostDialog
      open={askingCost}
      title="Translate this document?"
      description="Each translation is a separate AI run and is charged to Spark every time. The client's credits are not used."
      confirmLabel="Translate"
      onConfirm={() => void translate()}
      onCancel={() => setAskingCost(false)}
    />
  );

  return (
    <div className="tr-page w-full">
      <h1 className="tr-title">Translator</h1>
      <p className="tr-lede">
        Translate a Word document from English to Arabic, or from Arabic to English. You check every part before it is translated.
      </p>
      <StepRail stage={state.stage} targetLanguage={targetLanguage} />

      {(state.stage === "upload" || state.stage === "reading") && (
        <UploadCard
          reading={state.stage === "reading" ? state.fileName : null}
          error={uploadError}
          onPick={(file) => void pickFile(file)}
          targetLanguage={targetLanguage}
          onTargetLanguage={setTargetLanguage}
        />
      )}

      {state.stage === "review" && (
        <ReviewCard
          fileName={state.fileName}
          blocks={blocks}
          onChange={setBlocksFromEditor}
          consent={consent}
          onConsent={setConsent}
          starting={starting}
          error={startError}
          onTranslate={askToTranslate}
          onStartOver={startOver}
          targetLanguage={targetLanguage}
          onTargetLanguage={setTargetLanguage}
        />
      )}

      {state.stage === "running" && (
        <RunningScreen
          jobId={state.jobId}
          fileName={state.fileName}
          targetLanguage={targetLanguage}
          onFinished={onJobFinished}
        />
      )}

      {state.stage === "done" && (
        <DoneCard
          jobId={state.jobId}
          outputName={state.outputName}
          targetLanguage={targetLanguage}
          onStartOver={startOver}
        />
      )}

      {state.stage === "failed" && (
        <FailedCard
          message={state.message}
          // Try again needs the edited content, which a refresh loses.
          canRetry={blocks.length > 0 && consent}
          retrying={starting}
          onRetry={askToTranslate}
          onStartOver={startOver}
        />
      )}

      {costDialog}
    </div>
  );
}

// ----- the cards -------------------------------------------------------------

function Card({ children }: { children: ReactNode }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #E9EBF5", borderRadius: 14, padding: 20 }}>
      {children}
    </div>
  );
}

// The sample on the upload card: one page folded down the middle, the source
// language on the left and the same lines translated on the right (it flips
// with the direction). The figures are tinted and sit at the same place on
// both sides: the numbers come through unchanged.
function MirrorSample({ targetLanguage }: { targetLanguage: TranslatorLanguage }) {
  const englishHalf = <EnglishSampleHalf key="en" />;
  const arabicHalf = <ArabicSampleHalf key="ar" />;
  return (
    <div className="tr-sheet" aria-hidden="true">
      {targetLanguage === "ar" ? [englishHalf, arabicHalf] : [arabicHalf, englishHalf]}
    </div>
  );
}

function EnglishSampleHalf() {
  return (
      <div className="tr-half en">
        <div className="tr-lang">English</div>
        <div className="tr-sample-title">Annual Report 2025</div>
        <p className="tr-sample-text">
          Revenue grew by <span className="tr-fig">12%</span> to <span className="tr-fig">SAR 1,234</span> million,
          led by retail banking.
        </p>
        <div className="tr-lines"><i style={{ width: "92%" }} /><i style={{ width: "78%" }} /></div>
        <div className="tr-mini">
          <span><b>Metric</b></span><span><b>2025</b></span><span><b>2024</b></span>
          <span>Total assets</span><span>157,300</span><span>141,920</span>
        </div>
      </div>
  );
}

function ArabicSampleHalf() {
  return (
      <div className="tr-half ar tr-arabic" dir="rtl" lang="ar">
        <div className="tr-lang">العربية</div>
        <div className="tr-sample-title">التقرير السنوي 2025</div>
        <p className="tr-sample-text">
          نمت الإيرادات بنسبة <span className="tr-fig">12%</span> لتصل إلى <span className="tr-fig">1,234</span> مليون
          ريال سعودي، بقيادة الخدمات المصرفية للأفراد.
        </p>
        <div className="tr-lines"><i style={{ width: "88%" }} /><i style={{ width: "74%" }} /></div>
        <div className="tr-mini">
          <span><b>البند</b></span><span><b>2025</b></span><span><b>2024</b></span>
          <span>إجمالي الموجودات</span><span>157,300</span><span>141,920</span>
        </div>
      </div>
  );
}

function UploadCard({
  reading,
  error,
  onPick,
  targetLanguage,
  onTargetLanguage,
}: {
  reading: string | null;
  error: string | null;
  onPick: (file: File | null) => void;
  targetLanguage: TranslatorLanguage;
  onTargetLanguage: (target: TranslatorLanguage) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const busy = !!reading;
  const classes = ["tr-drop", dragging && "is-dragging", error && "has-error", busy && "is-busy"]
    .filter(Boolean)
    .join(" ");

  const into = languageName(targetLanguage);
  return (
    <div>
      <TranslatorDirectionPicker
        name="translator-direction-upload"
        value={targetLanguage}
        onChange={onTargetLanguage}
        disabled={busy}
      />
      {/* The whole card takes a click or a dropped file; the button is the
          keyboard way in (the file input itself is hidden). */}
      <div
        className={classes}
        onClick={() => { if (!busy) input.current?.click(); }}
        onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!busy) onPick(event.dataTransfer.files?.[0] ?? null);
        }}
      >
        <input
          ref={input}
          type="file"
          accept=".docx"
          disabled={busy}
          aria-label="Word file to translate"
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => {
            onPick(event.target.files?.[0] ?? null);
            event.target.value = "";
          }}
          style={{ display: "none" }}
        />
        <MirrorSample targetLanguage={targetLanguage} />
        <div className="tr-fold" aria-hidden="true">
          {targetLanguage === "ar" ? <>EN <span style={{ color: MUTED }}>→</span> <span className="tr-arabic">ع</span></>
            : <><span className="tr-arabic">ع</span> <span style={{ color: MUTED }}>→</span> EN</>}
        </div>
        <div className="tr-strip">
          <div className="tr-strip-icon">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileText className="h-5 w-5" />}
          </div>
          <div className="tr-strip-text">
            {busy ? (
              <>
                <b style={{ overflowWrap: "anywhere" }}>Reading {reading}…</b>
                <span>This takes a few seconds for a long report.</span>
              </>
            ) : (
              <>
                <b>Drop your Word file here</b>
                <span>.docx files only</span>
              </>
            )}
          </div>
          {!busy && (
            <button
              type="button"
              className="btn bp"
              style={{ padding: "10px 18px", fontSize: 12.5 }}
              onClick={(event) => { event.stopPropagation(); input.current?.click(); }}
            >
              Choose a file
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="tr-error">{error}</p>}
      <p className="tr-note">Only the text is translated. Pictures and charts are left out.</p>
      <div className="tr-keeps">
        <div className="tr-keep">
          <div className="tr-keep-mark" aria-hidden="true">#</div>
          <div><b>Numbers stay exact</b><span>Every figure is checked against the original before the file is made.</span></div>
        </div>
        <div className="tr-keep">
          <div className="tr-keep-mark" aria-hidden="true">¶</div>
          <div><b>Your structure comes across</b><span>Headings, lists, tables, header and footer stay in order.</span></div>
        </div>
        <div className="tr-keep">
          {targetLanguage === "ar"
            ? <div className="tr-keep-mark tr-arabic" aria-hidden="true">ع</div>
            : <div className="tr-keep-mark" aria-hidden="true">Aa</div>}
          <div>
            <b>Ready for Word</b>
            <span>
              {targetLanguage === "ar" ? "A right-to-left" : "A left-to-right"} {into} .docx you can open and edit.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The three steps; the last one names the language the file comes out in. */
function stepLabels(targetLanguage: TranslatorLanguage): string[] {
  return ["Upload", "Check the text", `Download ${languageName(targetLanguage)}`];
}

/** Which step a page state belongs to (0-based). */
function stepOf(stage: State["stage"]): number {
  if (stage === "upload" || stage === "reading") return 0;
  if (stage === "review") return 1;
  return 2;
}

// The flow is a real sequence, so it is numbered; done steps get a tick.
function StepRail({ stage, targetLanguage }: { stage: State["stage"]; targetLanguage: TranslatorLanguage }) {
  const now = stepOf(stage);
  const finished = stage === "done";
  return (
    <ol className="tr-rail" aria-label="Steps">
      {stepLabels(targetLanguage).map((label, index) => {
        const done = index < now || (finished && index === now);
        const state = done ? "is-done" : index === now ? "is-now" : "";
        return (
          <li key={index} style={{ display: "flex", alignItems: "center" }} aria-current={index === now && !finished ? "step" : undefined}>
            {index > 0 && <span className={`tr-bar${index <= now ? " is-done" : ""}`} aria-hidden="true" />}
            <span className={`tr-step ${state}`}>
              <span className="tr-dot" aria-hidden="true">{done ? <Check size={13} strokeWidth={3} /> : index + 1}</span>
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ReviewCard({
  fileName,
  blocks,
  onChange,
  consent,
  onConsent,
  starting,
  error,
  onTranslate,
  onStartOver,
  targetLanguage,
  onTargetLanguage,
}: {
  fileName: string;
  blocks: TranslatorBlock[];
  onChange: Dispatch<SetStateAction<TranslatorBlock[]>>;
  consent: boolean;
  onConsent: (value: boolean) => void;
  starting: boolean;
  error: string | null;
  onTranslate: () => void;
  onStartOver: () => void;
  targetLanguage: TranslatorLanguage;
  onTargetLanguage: (target: TranslatorLanguage) => void;
}) {
  const canTranslate = consent && hasText(blocks) && !starting;
  // A guard, not a choice: if the text is mostly in the language it would be
  // translated INTO, the direction is probably the wrong way round.
  const writtenIn = mostlyWrittenIn(blocks);
  const looksBackwards = writtenIn !== null && writtenIn === targetLanguage;
  return (
    <Card>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: DARK, overflowWrap: "anywhere" }}>{fileName}</div>
          <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>
            This is everything in the file. Change or remove anything before it is translated.
          </div>
        </div>
        <button type="button" className="btn bs bsm" onClick={onStartOver} disabled={starting}>
          Upload another file
        </button>
      </div>

      <TranslatorContentEditor blocks={blocks} onChange={onChange} />

      <div style={{ borderTop: "1px solid #EEF0F6", marginTop: 20, paddingTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <TranslatorDirectionPicker
          name="translator-direction-review"
          value={targetLanguage}
          onChange={onTargetLanguage}
          disabled={starting}
        />
        {looksBackwards && (
          <div className="tr-mismatch" role="status">
            <span>
              Most of this text is already in <b>{languageName(targetLanguage)}</b>. Did you mean{" "}
              <b>{directionLabel(otherLanguage(targetLanguage))}</b>?
            </span>
            <button
              type="button"
              className="btn bs bsm"
              onClick={() => onTargetLanguage(otherLanguage(targetLanguage))}
              disabled={starting}
            >
              Switch to {directionLabel(otherLanguage(targetLanguage))}
            </button>
          </div>
        )}
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 12.5, color: DARK, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => onConsent(event.target.checked)}
            style={{ marginTop: 2, width: 15, height: 15, accentColor: PRIMARY }}
          />
          <span>{CONSENT_TEXT}</span>
        </label>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn bp"
            onClick={onTranslate}
            disabled={!canTranslate}
            title={!consent ? "Tick the box above first" : undefined}
            style={{ fontSize: 13, padding: "10px 20px", opacity: canTranslate ? 1 : 0.5, cursor: canTranslate ? "pointer" : "not-allowed" }}
          >
            {starting ? "Starting…" : `Translate to ${languageName(targetLanguage)}`}
          </button>
          {!hasText(blocks) && (
            <span style={{ fontSize: 11.5, color: MUTED }}>There is no text left to translate.</span>
          )}
          {error && (
            <span role="alert" style={{ fontSize: 12, color: RED }}>
              {error}
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Where the loader's bar stands for a job: the glossary is the first few
 *  percent, the parts fill most of the bar, writing the file is the end. */
function jobProgress(job: TranslatorJob | null): number {
  if (!job || !job.stage || job.stage === "preparing") return 4;
  if (job.stage === "writing") return 95;
  if (job.total <= 0) return 8;
  return 8 + Math.round((Math.min(job.done, job.total) / job.total) * 86);
}

/** Which of the loader's three steps is running (0-based). */
function jobStep(job: TranslatorJob | null): number {
  if (!job || !job.stage || job.stage === "preparing") return 0;
  if (job.stage === "writing") return 2;
  return 1;
}

/** The line under the loader's bar: something true about this moment. */
function jobCaption(job: TranslatorJob | null): string {
  if (!job || !job.stage || job.stage === "preparing") return "Reading the whole document first…";
  if (job.stage === "writing") return "Almost there…";
  if (job.total <= 0) return "Translating…";
  return `Part ${Math.min(job.done + 1, job.total)} of ${job.total}`;
}

// The full-screen Centriyon loader (the brand tile in the spinning ring) while
// the job runs, the same one the Annual Report Validator and Earnings use. It
// is driven by the real job, polled every 3 s. Success lets the bar finish its
// fill before the ready screen; a failure goes straight to the failure card.
function RunningScreen({
  jobId,
  fileName,
  targetLanguage,
  onFinished,
}: {
  jobId: string;
  fileName: string;
  targetLanguage: TranslatorLanguage;
  onFinished: (job: TranslatorJob | null, fileName: string, error?: string) => void;
}) {
  const [job, setJob] = useState<TranslatorJob | null>(null);
  // The finished job, held until the loader has filled its bar.
  const [completed, setCompleted] = useState<TranslatorJob | null>(null);
  const finished = useRef(onFinished);
  finished.current = onFinished;

  useEffect(() => {
    let cancelled = false;
    let errors = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      try {
        const next = await sarTranslator.poll(jobId);
        if (cancelled) return;
        errors = 0;
        // Progress lines can land out of order; never let the bar go back.
        setJob((previous) => (previous && previous.status === "running" && next.status === "running" && next.done < previous.done
          ? { ...next, done: previous.done }
          : next));
        if (next.status === "completed") {
          setCompleted(next);
          return;
        }
        if (next.status !== "running") {
          finished.current(next, fileName);
          return;
        }
      } catch (error) {
        if (cancelled) return;
        errors += 1;
        if (errors >= MAX_POLL_ERRORS || (error instanceof ApiError && error.status === 404)) {
          finished.current(null, fileName, messageOf(error, "We lost track of this translation. Please try again."));
          return;
        }
      }
      timer = setTimeout(poll, POLL_MS);
    }

    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, fileName]);

  // A refresh mid-job knows the language only from the job itself.
  const language = job?.target_language ?? targetLanguage;
  const into = languageName(language);
  const showDone = useCallback(() => {
    if (completed) finished.current(completed, fileName);
  }, [completed, fileName]);

  return (
    // Fixed to the viewport, like the other full-screen loaders: in normal page
    // flow it would sit inside the sidebar layout and scroll with the page.
    <div style={{ position: "fixed", inset: 0, zIndex: 1400, overflowY: "auto" }}>
      <AiLoadingScreen
        title={`Translating into ${into}`}
        subtitle={fileName}
        doneTitle={`Your ${into} file is ready`}
        doneSubtitle="Opening it…"
        milestones={[
          "Fixing the names and terms for the whole document",
          `Translating into ${into}, part by part`,
          `Writing the ${into} Word file`,
        ]}
        controlledProgress={jobProgress(job)}
        activeMilestone={jobStep(job)}
        progressCaption={jobCaption(job)}
        tips={LOADER_TIPS}
        done={completed !== null}
        onDone={showDone}
        footer={
          <p style={{ fontSize: 11.5, color: MUTED, margin: 0 }}>
            Long documents take a few minutes. You can leave this page and come back to it in this tab.
          </p>
        }
      />
    </div>
  );
}

function DoneCard({
  jobId,
  outputName,
  targetLanguage,
  onStartOver,
}: {
  jobId: string;
  outputName: string;
  targetLanguage: TranslatorLanguage;
  onStartOver: () => void;
}) {
  const into = languageName(targetLanguage);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    if (downloading) return;
    setDownloading(true);
    setError(null);
    try {
      const blob = await sarTranslator.download(jobId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = outputName || `${into} translation.docx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(messageOf(downloadError, "The file could not be downloaded. Check your connection and try again."));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div>
      <div className="tr-ready">
        <div className="tr-ready-mark" aria-hidden="true"><Check size={18} strokeWidth={3} /></div>
        <div className="tr-ready-text">
          <b>The {into} version is ready</b>
          <div>{outputName}</div>
        </div>
        <button type="button" className="btn bp" onClick={() => void download()} disabled={downloading} style={{ padding: "10px 18px", fontSize: 12.5 }}>
          <Download className="h-4 w-4" /> {downloading ? "Downloading…" : `Download ${into} Word file`}
        </button>
        <button type="button" className="btn bs" onClick={onStartOver} style={{ padding: "10px 18px", fontSize: 12.5 }}>
          Translate another file
        </button>
      </div>
      {error && <p role="alert" className="tr-error">{error}</p>}
      <TranslatorResultPreview jobId={jobId} language={targetLanguage} />
    </div>
  );
}

function FailedCard({
  message,
  canRetry,
  retrying,
  onRetry,
  onStartOver,
}: {
  message: string;
  canRetry: boolean;
  retrying: boolean;
  onRetry: () => void;
  onStartOver: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
        <div>
          <p className="text-sm font-bold text-rose-900">The translation did not finish</p>
          <p className="mt-0.5 text-sm text-rose-800">{message}</p>
        </div>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        {canRetry && (
          <button type="button" className="btn bp" onClick={onRetry} disabled={retrying}>
            {retrying ? "Starting…" : "Try again"}
          </button>
        )}
        <button type="button" className={canRetry ? "btn bs" : "btn bp"} onClick={onStartOver}>
          Start over
        </button>
      </div>
    </div>
  );
}
