import type { CSSProperties } from 'react';
import type { EmailDeliveryStatus } from '@/lib/api';
import type { Company } from '@/types/company';

/* Shared helpers for the communication thread components. Extracted from
   CommunicationHubPage so the earnings (IR) report can mount the same flow. */

// Sentinel for the "All" report-type pill in NewThreadModal.
export const ALL_FILTER = '__all__';

// "Aizaz Zulfiqar" → "Aizaz Z."; single name → unchanged.
export function abbreviateName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] ?? '';
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

// "department_user" → "Department User"
export function roleLabel(role: string): string {
  return role
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function initials(fullName: string): string {
  return fullName
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export const SECTION_LABEL: CSSProperties = {
  fontSize: 10,
  fontWeight: 800,
  color: '#9BA3C4',
  letterSpacing: '.7px',
  marginBottom: 10,
};

// Client-side mirror of the backend's own attachment validation (see
// communications.uploadAttachment in api.ts) — just avoids a round-trip for
// an obvious reject. Shared by the thread-row quick-attach button and the
// in-thread composer's paperclip.
export const ATTACHMENT_ACCEPT = ['.pdf', '.xlsx', '.csv', '.docx', '.txt'] as const;
export const ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;

export function validateAttachmentFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  if (!ATTACHMENT_ACCEPT.some((ext) => lower.endsWith(ext))) {
    return `Unsupported file type. Allowed: ${ATTACHMENT_ACCEPT.join(', ')}.`;
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    return 'File is too large. Maximum size is 50MB.';
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// The company's website host, or a slugified fallback ("shell.com") — used to
// build the "investor.relations@…" sender address shown in email previews.
// Shared by ExternalEmailModal (report threads) and SendExternalModal
// (any thread) so both previews build the sender address the same way.
export function companyDomain(company: Company | null, fallbackName: string): string {
  const raw = company?.website_url?.trim();
  if (raw) {
    try {
      const host = new URL(raw.startsWith('http') ? raw : `https://${raw}`).hostname.replace(/^www\./, '');
      if (host) return host;
    } catch {
      /* fall through to the slug */
    }
  }
  const slug = fallbackName.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return `${slug || 'company'}.com`;
}

/** Why an email did not go out, in words for the user. Returns null when it was sent. */
export function emailNotSentMessage(status: EmailDeliveryStatus): string | null {
  if (status === 'sent') return null;
  if (status === 'failed') {
    return 'Email could not be delivered to everyone. Some recipients may have received it.';
  }
  return "Email was not sent. Email may be turned off, or the addresses can't receive mail.";
}

/** Threads about a shared page. With no client open, these are the only ones
 *  Spark sees: they belong to the person, not to the open company. */
export function onlySharedPages<T extends { link_path?: string | null }>(threads: T[]): T[] {
  return threads.filter((thread) => !!thread.link_path);
}

/** Where a thread opens. A shared page's thread names its company, because
 *  Spark can be in a thread of a client they don't have open. */
export function threadPath(thread: { thread_id: string; company_id?: string; link_path?: string | null }): string {
  const path = `/communications/threads/${encodeURIComponent(thread.thread_id)}`;
  return thread.link_path && thread.company_id ? `${path}?company=${thread.company_id}` : path;
}

/** The messages on screen plus any new ones, in time order. Returns the same
 *  list when nothing is new. Messages match by id, so one never shows twice, and
 *  an older answer can't remove a message that was just sent. */
export function mergeMessages<T extends { id: string; created_at: string }>(shown: T[], latest: T[]): T[] {
  const shownIds = new Set(shown.map((m) => m.id));
  const added = latest.filter((m) => !shownIds.has(m.id));
  if (added.length === 0) return shown;
  const all = [...shown, ...added];
  return all.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

/** Where a shared page comes from: "Najd Foods · Test v1 · ". Empty on other
 *  threads. Only Spark gets a company name; everyone else is in their own. */
export function sharedFrom(thread: { link_path?: string | null; company_name?: string | null; cycle_name?: string | null }): string {
  if (!thread.link_path) return '';
  const parts = [thread.company_name, thread.cycle_name].filter(Boolean);
  return parts.map((part) => `${part} · `).join('');
}

/** A thread's name in the bell: "Kickoff Questionnaire · Test v1". */
export function withCycle(name: string, thread: { cycle_name?: string | null }): string {
  return thread.cycle_name ? `${name} · ${thread.cycle_name}` : name;
}
