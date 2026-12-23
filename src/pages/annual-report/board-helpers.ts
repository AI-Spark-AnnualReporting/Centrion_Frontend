// Pure helpers for the Board of Directors' Report builder. No UI, no fetching —
// everything here is a transformation between an API payload and what a screen
// needs, kept out of the page so it can be tested directly.
//
// The section registry and the profile→section resolution used to live on the
// client. They are the server's now (`GET /outline`), so what's left is the
// small set of places where the client can silently corrupt or discard server
// data: seeding a profile, choosing a step, and serialising the outline.

import { ApiError } from '@/lib/api';
import { asStringArray } from '@/components/quarterly/sectionState';
import type { AgentRun } from '@/types/report';
import type {
  BoardAssembledSection,
  BoardCitation,
  BoardSectionFeeder,
  BoardCompletion,
  BoardIssuerProfile,
  BoardOutlineSection,
  BoardOutlineSavePayload,
  BoardProduceSummary,
  BoardRequirement,
  BoardSection,
  BoardSourceSlot,
  BoardSubheadingReason,
  BoardSubheadingSection,
  BoardSubheadingsSavePayload,
} from '@/types/board';
import type { ProducedSection } from '@/types/quarterly';

/** The two issuer pills. `insurer` is a valid API value but never offered. */
export const ISSUER_TYPES: { value: BoardIssuerProfile['issuer_type']; label: string }[] = [
  { value: 'bank', label: 'Bank (SAMA-regulated)' },
  { value: 'corporate', label: 'Non-financial (corporate)' },
];

// Full-word requirement label — same convention as the quarterly report's
// REQUIRED/OPTIONAL section pills. No raw "M"/"O"/"C" codes. Shared by the
// Sections list and the Review panel's section header so they can't drift.
export const REQ_TEXT: Record<BoardRequirement, string> = { M: 'Required', O: 'Optional', C: 'Conditional' };

/** Field-by-field equality, so an unchanged profile skips the PATCH. */
export const sameProfile = (a: BoardIssuerProfile | null, b: BoardIssuerProfile | null): boolean =>
  !!a && !!b && (Object.keys(a) as (keyof BoardIssuerProfile)[]).every((k) => a[k] === b[k]);

// ─── seeding a profile from the company record ────────────────────────────────

/**
 * The issuer profile implied by the company's onboarding answers. `POST /reports`
 * takes an optional `issuer_profile`, and seeding it is why the operator doesn't
 * re-answer sector / Shariah / sukuk on every report.
 *
 * Two fields are deliberately never guessed:
 *   - `sector` — it decides the fines regulator, so an unknown one stays null and
 *     the operator picks from the sectors lookup.
 *   - `externally_rated` — onboarding doesn't capture credit ratings, and guessing
 *     would silently add or drop the Credit ratings section.
 *
 * `insurer` is never emitted: the builder offers two issuer pills, so an insurance
 * company is sent as `corporate`. See the plan's backend questions.
 *
 * `sectorName` is the company's resolved sector — the `sector_name` join, or the
 * name looked up from `sector_id`. Sent to the API verbatim.
 */
export function profileFromCompany(
  c: {
    reporting_sector?: string | null;
    sector_name?: string | null;
    is_shariah?: boolean | null;
    has_sukuk?: boolean | null;
  },
  sectorName?: string | null,
): BoardIssuerProfile {
  const name = sectorName ?? c.sector_name ?? '';
  // reporting_sector is the authority on bank-vs-not; fall back to the sector
  // name only when onboarding never set it.
  const isBank = c.reporting_sector === 'bank' || (!c.reporting_sector && /\bbank/i.test(name));
  return {
    issuer_type: isBank ? 'bank' : 'corporate',
    sector: name || null,
    sharia_compliant: c.is_shariah ?? false,
    externally_rated: false,
    has_capital_instruments: c.has_sukuk ?? false,
  };
}

/**
 * Whether a slot's requirement is met. A meetings slot is met by its saved
 * selection: the server sets `status: received` for that too, but the row shows
 * the count, and a row reading "11 selected" over a counter reading 0/12 is the
 * screen contradicting itself.
 */
export const slotReceived = (s: Pick<BoardSourceSlot, 'status' | 'selected_count' | 'selected_ids'>) =>
  s.status === 'received' || (s.selected_count ?? s.selected_ids?.length ?? 0) > 0;

export const isBoardLocked = (status: string | null | undefined): boolean =>
  !!status && status !== 'draft';

// ─── outline ──────────────────────────────────────────────────────────────────

/**
 * The outline as `PUT /outline` wants it. Array order IS display order.
 *
 * Every section is sent, including `dropped`/`na` ones at `included: false` —
 * that's a no-op server-side (no state change, so no 422) and avoids relying on
 * undocumented semantics for sections omitted from the payload.
 */
export function outlinePayload(sections: BoardOutlineSection[]): BoardOutlineSavePayload {
  return { sections: sections.map((s) => ({ section_code: s.section_code, included: s.included })) };
}

export const isBoardExcluded = (s: Pick<BoardOutlineSection, 'resolution'>): boolean =>
  s.resolution === 'dropped' || s.resolution === 'na';

// ─── subheadings ──────────────────────────────────────────────────────────────

/**
 * The subheadings as `PUT /subheadings` wants them. Array order IS the new
 * order, and an id omitted here is deleted server-side.
 *
 * Only the sections named in `changed` are sent — the endpoint replaces just
 * those, so a one-section edit leaves the other 45 untouched.
 *
 * The `id` is carried through deliberately: it is the only thing that tells the
 * server a rename from an addition, and additions are rejected outright.
 */
export function subheadingsPayload(
  sections: BoardSubheadingSection[],
  changed: Iterable<string>,
): BoardSubheadingsSavePayload {
  const only = new Set(changed);
  return {
    sections: sections
      .filter((s) => only.has(s.section_code))
      .map((s) => ({
        section_code: s.section_code,
        subheadings: s.subheadings.map(({ id, heading }) => ({ id, heading })),
      })),
  };
}

/**
 * Move one heading within its own section. A cross-section move is refused
 * rather than fudged: the API has no way to express it, so a heading dragged
 * into another section would be silently dropped from both.
 */
export function reorderSubheadings(
  sections: BoardSubheadingSection[],
  from: { sectionCode: string; index: number },
  to: { sectionCode: string; index: number },
): BoardSubheadingSection[] {
  if (from.sectionCode !== to.sectionCode) return sections;
  return sections.map((s) => {
    if (s.section_code !== from.sectionCode) return s;
    const n = s.subheadings.length;
    if (from.index === to.index || from.index < 0 || to.index < 0 || from.index >= n || to.index >= n) {
      return s;
    }
    const next = s.subheadings.slice();
    const [moved] = next.splice(from.index, 1);
    next.splice(to.index, 0, moved);
    return { ...s, subheadings: next };
  });
}

/** Rows this issuer cannot have are hidden, matching the Sections screen. */
export const isSubheadingSectionHidden = (s: Pick<BoardSubheadingSection, 'reason_code'>): boolean =>
  s.reason_code === 'not_applicable';

/** The small uppercase chip on a read-only row. Null when there is nothing to say. */
export function subheadingReasonBadge(code: BoardSubheadingReason | null): string | null {
  switch (code) {
    case 'governance_table':
    case 'statement_table':
    case 'metric_table':
      return 'TABLE';
    case 'generated':
      return 'TEMPLATE';
    case 'no_producer':
      return 'NOT AUTOMATED';
    case 'excluded':
      return 'EXCLUDED';
    default:
      // not_applicable rows are hidden, and an editable row has no reason.
      return null;
  }
}

// ─── rendering ────────────────────────────────────────────────────────────────

/**
 * The cover is rendered by CoverRenderer, not the generic section renderer.
 *
 * `isCoverSection` from the quarterly helpers can't be used here — it tests
 * /cover/i against the section_code, and the board cover's code is BR01. Detect
 * it by its payload instead: a cover's content is `{template_key, values}`,
 * which would otherwise fall through to the key/value table branch.
 */
export function isBoardCoverSection(s: { section_code: string; content?: string | null }): boolean {
  if (s.section_code === 'BR01') return true;
  if (!s.content) return false;
  try {
    const parsed = JSON.parse(s.content) as Record<string, unknown>;
    return typeof parsed?.template_key === 'string';
  } catch {
    return false;
  }
}

/**
 * Adapt an assembled or produced board section to the shape the shared
 * renderers (`SectionContent` / `EditableSectionContent`) read. Content arrives
 * as a string, but normalise defensively — /assemble may hand back table content
 * already parsed.
 */
export function toBoardProduced(
  s: BoardAssembledSection | BoardSection,
  mode?: string,
): ProducedSection {
  const raw = s.content as unknown;
  const content = raw == null ? null : typeof raw === 'string' ? raw : JSON.stringify(raw);
  return {
    section_code: s.section_code,
    title: s.title,
    display_order: s.display_order ?? 0,
    source_type: 'source_type' in s ? (s.source_type ?? '') : '',
    // /assemble sends `mode`; /sections sends `content_type`, which is
    // authoritative — narrative/generated is prose, everything else is JSON.
    mode:
      mode ??
      ('mode' in s ? s.mode : undefined) ??
      boardContentMode('content_type' in s ? s.content_type : undefined, content),
    status: 'done',
    content,
    feeder_status: 'ready',
  };
}

/**
 * A muted silhouette, as a data URI so the generic table renderer draws it with
 * no change: `isDataImage` already routes a `data:image/…` cell to an <img>.
 */
const AVATAR_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">' +
      '<rect width="44" height="44" rx="6" fill="#FAFBFE" stroke="#E8EAF3"/>' +
      '<circle cx="22" cy="17" r="6" fill="none" stroke="#C7CBF0" stroke-width="2"/>' +
      '<path d="M10 35c0-6 5.5-9.5 12-9.5S34 29 34 35" fill="none" stroke="#C7CBF0" ' +
      'stroke-width="2" stroke-linecap="round"/>' +
      '</svg>',
  );

/**
 * BR32's produced table with an avatar in every director's Photo cell.
 *
 * ON SCREEN ONLY. The server drops a Photo column nobody filled, which is right
 * for the download — a signed-off report should not print a column of grey
 * silhouettes — but wrong for the review screen, where a missing photograph is
 * the thing the author still has to act on and an absent column says nothing.
 *
 * Only rows read out of an uploaded CV get one: those are the people the profile
 * editor owns, so the placeholder points at a fix the author can actually make.
 * A director ticked off the team page gets their photo from the team page.
 *
 * Returns the section untouched on anything unexpected — this is decoration, and
 * it must never be the reason a section fails to render.
 */
export function withPhotoPlaceholders(section: ProducedSection): ProducedSection {
  if (section.section_code !== 'BR32' || typeof section.content !== 'string') return section;

  try {
    const payload = JSON.parse(section.content) as Record<string, unknown>;
    const rows = payload.rows;
    const columns = payload.columns;
    if (!Array.isArray(rows) || !Array.isArray(columns)) return section;

    // The row that OPENS a person carries `jobs`; the rest are that person's
    // remaining jobs and share their photo cell, which stays empty.
    const opensAPerson = (r: Record<string, unknown>) =>
      Array.isArray(r.jobs) && r.source === 'upload';
    if (!rows.some((r) => opensAPerson(r as Record<string, unknown>))) return section;

    const nextRows = rows.map((r) => {
      const row = r as Record<string, unknown>;
      if (!opensAPerson(row) || typeof row.Photo === 'string' && row.Photo.startsWith('data:')) {
        return row;
      }
      return { ...row, Photo: AVATAR_PLACEHOLDER };
    });

    const nextColumns = columns.includes('Photo') ? columns : ['Photo', ...columns];
    return { ...section, content: JSON.stringify({ ...payload, columns: nextColumns, rows: nextRows }) };
  } catch {
    return section;
  }
}

/**
 * How to render a section's content. `content_type` is authoritative — narrative
 * and generated sections hold a plain string; everything else holds JSON as a
 * string. Falls back to sniffing the payload when the field is absent.
 *
 * Returns the `mode` the shared renderers read: 'table' takes the table path,
 * anything else is prose.
 */
export function boardContentMode(contentType?: string | null, content?: string | null): 'table' | 'generate' {
  const t = (contentType ?? '').toLowerCase();
  if (t === 'narrative' || t === 'generated') return 'generate';
  if (t) return 'table';
  // No content_type — fall back to the shape.
  if (!content) return 'generate';
  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object' && (Array.isArray(parsed.rows) || Array.isArray(parsed.tables))) {
      return 'table';
    }
  } catch {
    /* plain prose */
  }
  return 'generate';
}

/**
 * The three sections written in the company's own voice. They are never
 * AI-refined: the chairman's statement is the chairman's, not the model's. The
 * server resolves them uploaded document → last year's report → needs_input.
 */
export const BOARD_COMPANY_VOICE = ['BR02', 'BR03', 'BR04'];

/**
 * The sections built from meetings ticked on the Sources step rather than from
 * an uploaded document — BR35 board & committee, BR36 general assembly. They
 * are `needs_input` until a meeting is selected, and no upload will fix that.
 */
export const BOARD_MEETING_SECTIONS = ['BR35', 'BR36'];

/**
 * The sections built from the director profiles already on the platform — CVs
 * and headshots come from the team records, not from a document.
 */
export const BOARD_PROFILE_SECTIONS = ['BR32'];

/**
 * True when a person changed this section, by hand or with Refine. Rewriting it
 * would lose their work. Mirrors _is_human_authored in Centriton's board.py.
 */
export function isHumanAuthored(section: BoardSection): boolean {
  return !!(section.feeder?.edited || section.feeder?.refined);
}

/** Every type the platform ingests. Mirrors config.ALLOWED_EXTENSIONS. */
export const BOARD_UPLOAD_ACCEPT = '.pdf,.docx,.xlsx,.csv,.txt';

/**
 * The same, without the spreadsheet the CV slot refuses. Mirrors
 * _DIRECTOR_SLOT_REJECTS in routes/board.py — that check is the one that
 * enforces it, because `accept` is a hint a user can step past in the OS
 * dialog. This only stops them picking the wrong file by accident.
 */
export const BOARD_CV_UPLOAD_ACCEPT = '.pdf,.docx,.csv,.txt';

/**
 * What a slot's file picker should offer, given the sections it feeds.
 *
 * Keyed on section CODES, not the slot's name: the name is display text and
 * gets reworded, the codes are the registry's. Same reasoning as
 * slotSystemKind.
 */
export function boardUploadAccept(sectionCodes: readonly (string | null | undefined)[]): string {
  return sectionCodes.some((code) => code && BOARD_PROFILE_SECTIONS.includes(code))
    ? BOARD_CV_UPLOAD_ACCEPT
    : BOARD_UPLOAD_ACCEPT;
}

/**
 * Whether BR32's card should open the profile TABLE rather than the generic
 * cell editor.
 *
 * True when the section was built from people read out of an uploaded CV: the
 * server stamps `source: "upload"` on every such row (`"team"` on a ticked board
 * member), which is not in `columns` and so never prints.
 *
 * Why the distinction matters. `PATCH .../sections/{code}/content` edits the
 * RENDERED grid, which the next produce rebuilds from scratch — an edit made
 * there would not survive, could not add or delete a person, and has nowhere to
 * put a headshot. The profile table edits the people the grid is built FROM.
 * A ticked board member is edited on the Team screen, not here, so that case
 * keeps the ordinary editor.
 *
 * Read off the content rather than fetching: the answer is already on screen,
 * and a wrong guess here only picks the wrong editor, never throws.
 */
export function boardUsesProfileEditor(s: Pick<BoardSection, 'section_code' | 'content'>): boolean {
  if (!BOARD_PROFILE_SECTIONS.includes(s.section_code) || !s.content) return false;
  try {
    const parsed = JSON.parse(s.content) as { rows?: unknown };
    return (
      Array.isArray(parsed?.rows) &&
      parsed.rows.some((r) => isRec(r) && r.source === 'upload')
    );
  } catch {
    return false;
  }
}

/** The three profile-card layouts BR32 can print in. */
export type BoardCardVariant = 'grid' | 'band' | 'row';

/**
 * The card layout this section prints in, or null for the table.
 *
 * Section code as well as layout: only the profile sections have cards to
 * render, so a stray `cards_*` on any other section stays a table rather than
 * being fed to a renderer that expects director rows.
 */
export function boardCardVariant(s: Pick<BoardSection, 'section_code' | 'layout'>): BoardCardVariant | null {
  if (!BOARD_PROFILE_SECTIONS.includes(s.section_code)) return null;
  const v = s.layout?.startsWith('cards_') ? s.layout.slice(6) : null;
  return v === 'grid' || v === 'band' || v === 'row' ? v : null;
}

/**
 * Sections filled by a picker on the Sources step rather than by an upload.
 * Each is `needs_input` until a selection is saved, and no document will fix it.
 */
export const BOARD_PLATFORM_SECTIONS = [...BOARD_MEETING_SECTIONS, ...BOARD_PROFILE_SECTIONS];

/** Which platform data a slot can be filled from instead of a file, if any. */
export type SlotSystemKind = 'meetings' | 'profiles' | null;

/**
 * Whether this slot offers a "From system" alternative to uploading.
 *
 * Read off the feeds' section codes rather than the slot's name: the name is
 * display text and gets reworded, the codes are the registry's.
 */
export function slotSystemKind(slot: BoardSourceSlot): SlotSystemKind {
  if (slot.kind === 'meetings') return 'meetings';
  if (slot.feeds.some((f) => BOARD_PROFILE_SECTIONS.includes(f.section_code))) return 'profiles';
  return null;
}

/**
 * Whether the Refine control applies. Narrative content is now lifted verbatim
 * from the source document, so refining is how a reviewer turns extracted text
 * into prose — but only where there is text to rewrite, and never in the
 * company's own voice.
 */
export function canRefineSection(s: Pick<BoardSection, 'section_code' | 'content_type' | 'status' | 'content'>): boolean {
  return (
    s.content_type === 'narrative' &&
    !BOARD_COMPANY_VOICE.includes(s.section_code) &&
    s.status === 'produced' &&
    (s.content ?? '').trim().length > 0
  );
}

/**
 * The documents a section was read from, whatever shape the server sent.
 *
 * `citations` comes back keyed by slot — `{ "Governance register": {...} }` —
 * but a plain list is tolerated too. This is read on every rendered section, so
 * a wrong assumption here takes the whole report down with it; treat anything
 * unrecognised as "no citations" rather than throwing.
 */
export function boardCitations(feeder: BoardSectionFeeder | null | undefined): BoardCitation[] {
  const raw = feeder?.citations;
  if (!raw) return [];

  const one = (slot: string | null, v: unknown): BoardCitation | null => {
    if (typeof v === 'string') return { slot, source_ref: v };
    if (!isRec(v)) return slot ? { slot, source_ref: null } : null;
    const ref =
      typeof v.source_ref === 'string'
        ? v.source_ref
        : typeof v.file_name === 'string'
          ? v.file_name
          : null;
    const s = typeof v.slot === 'string' ? v.slot : slot;
    return ref || s ? { slot: s, source_ref: ref } : null;
  };

  const list = Array.isArray(raw)
    ? raw.map((v) => one(null, v))
    : Object.entries(raw).map(([slot, v]) => one(slot, v));
  return list.filter((c): c is BoardCitation => c !== null);
}

/**
 * Number the headings inside a section's Markdown — `3.1`, `3.2`, `3.3` — from
 * the section's own number in the document.
 *
 * The numbers are not in the stored content, and must not be: this runs on the
 * way to the screen only, never on the way to `PATCH .../content`. Saving a
 * numbered copy back would double the numbers on the next render and freeze
 * them against a later reorder.
 *
 * Counts every heading level in one sequence, matching the exporter.
 */
export function numberBoardHeadings(content: string | null, sectionNumber?: number | null): string {
  if (!content || sectionNumber == null) return content ?? '';
  let n = 0;
  return content
    .split('\n')
    .map((line) => {
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (!heading) return line;
      n += 1;
      return `${heading[1]} ${sectionNumber}.${n} ${heading[2]}`;
    })
    .join('\n');
}

// ─── async runs ───────────────────────────────────────────────────────────────

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * The batch-produce counters out of an agent run's `output_summary`, which is
 * untyped and unversioned. Read once here so a shape change degrades to "no
 * counter" in one place rather than throwing at each use.
 */
export function boardProduceSummary(run: AgentRun | null): BoardProduceSummary | null {
  const s = run?.output_summary as unknown;
  if (!isRec(s)) return null;
  const total = num(s.total);
  const produced = num(s.produced);
  if (total == null || produced == null) return null;
  return { produced, total, skipped: num(s.skipped) ?? 0, failed: num(s.failed) ?? 0 };
}

/**
 * The "this spreadsheet sheet produced no table" warning off a produce run.
 *
 * Worth surfacing because it is the one failure a reviewer cannot spot by
 * reading: the section is populated, so it looks fine — the sheet just landed as
 * raw text instead of a table. The server sends a ready-made `warning`; the
 * sheet list is the fallback if that ever stops being sent.
 */
export function boardSheetWarning(run: AgentRun | null): string | null {
  const s = run?.output_summary as unknown;
  if (!isRec(s)) return null;
  if (typeof s.warning === 'string' && s.warning.trim()) return s.warning.trim();
  const sheets = asStringArray(s.unrendered_sheets) ?? [];
  if (!sheets.length) return null;
  return `${sheets.length} spreadsheet sheet${sheets.length === 1 ? '' : 's'} produced no table and appear as raw text: ${sheets.join(', ')}.`;
}

// ─── error bodies ─────────────────────────────────────────────────────────────

function pick(o: Record<string, unknown>, ...keys: string[]): string | null {
  for (const k of keys) if (typeof o[k] === 'string' && o[k]) return o[k] as string;
  return null;
}

export interface BoardConflict {
  message: string;
  reportId: string | null;
  /** The existing report is approved, so it can only be viewed. */
  approved: boolean;
}

/**
 * A 409 from `POST /reports` — an unfinished report already exists for this
 * company and year. The body shape isn't fixed, so read it defensively.
 */
export function readBoardConflict(err: ApiError): BoardConflict {
  const body = (err.body ?? {}) as Record<string, unknown>;
  const detail = body.detail;
  const detailObj = isRec(detail) ? detail : {};
  const reportId =
    pick(detailObj, 'existing_report_id', 'report_id', 'id') ??
    pick(body, 'existing_report_id', 'report_id', 'id');
  const message =
    (typeof detail === 'string' ? detail : pick(detailObj, 'message')) ??
    'A board report already exists for this financial year.';
  const approved = isBoardLocked(pick(detailObj, 'existing_report_status'));
  return { message, reportId, approved };
}

/**
 * A 422 from the upload endpoint: the same document content was filed under
 * more than one slot. Returns the message to show and the slot names to
 * highlight, so the operator can see which rows to fix rather than re-reading
 * every one of them.
 */
export function readDuplicateSlots(err: unknown): { message: string; slots: string[] } | null {
  if (!(err instanceof ApiError) || err.status !== 422) return null;
  const body = (err.body ?? {}) as Record<string, unknown>;
  const detail = isRec(body.detail) ? body.detail : body;
  const dupes = Array.isArray(detail.duplicates) ? detail.duplicates : null;
  if (!dupes) return null;
  const slots = Array.from(
    new Set(
      dupes.flatMap((d) =>
        isRec(d) && Array.isArray(d.slots) ? d.slots.filter((x): x is string => typeof x === 'string') : [],
      ),
    ),
  );
  const message =
    pick(detail, 'error', 'message') ??
    'The same document was attached to more than one slot.';
  return { message, slots };
}

/** The run id out of a 409 from the upload endpoint, so the UI can adopt it. */
export function readExistingRunId(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const body = (err.body ?? {}) as Record<string, unknown>;
  const detail = body.detail;
  const detailObj = isRec(detail) ? detail : {};
  return pick(detailObj, 'existing_run_id', 'run_id') ?? pick(body, 'existing_run_id', 'run_id');
}

/**
 * `POST /approve` 409s while the report isn't ready, and the error body IS the
 * completion payload — so the dialog can list exactly what's missing without a
 * second request.
 */
export function readCompletionFromError(err: unknown): BoardCompletion | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const body = (err.body ?? {}) as Record<string, unknown>;
  const candidate = isRec(body.detail) ? body.detail : body;
  if (num(candidate.total) == null || num(candidate.ready) == null) return null;
  const codes = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  return {
    total: num(candidate.total) as number,
    ready: num(candidate.ready) as number,
    awaiting_data: codes(candidate.awaiting_data),
    pending_confirmation: codes(candidate.pending_confirmation),
    not_produced: codes(candidate.not_produced),
    can_approve: candidate.can_approve === true,
  };
}

/** Best-effort message out of any thrown error. */
export const errorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback;
