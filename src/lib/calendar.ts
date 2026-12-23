// Shared calendar/date helpers + constants. The single source of truth for the
// Disclosure Timeline card (dashboard) and the Board & Meetings page, so both
// format and place dates identically.

import { plainDate } from '@/lib/time';

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

// "YYYY-MM-DD" (+ optional "HH:mm:ss") → local Date. Both fields are treated as
// wall-clock values so calendar placement matches what was entered, regardless of TZ.
export function toLocalDate(dateStr: string, timeStr = '00:00:00'): Date {
  const [y, m, d] = dateStr.split('-').map((x) => parseInt(x, 10));
  const [hh = 0, mm = 0, ss = 0] = (timeStr ?? '00:00:00').split(':').map((x) => parseInt(x, 10));
  return new Date(y, (m || 1) - 1, d || 1, hh, mm, ss);
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function formatTime(timeStr: string): string {
  const [h, m] = timeStr.split(':').map((x) => parseInt(x, 10));
  if (Number.isNaN(h)) return timeStr;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = ((h + 11) % 12) + 1;
  return `${hour12}:${(m || 0).toString().padStart(2, '0')} ${period}`;
}

// Meetings are saved with no time zone and mean Riyadh time, as the invite
// emails say: "2:00 PM (Riyadh)".
export function meetingTime(timeStr: string): string {
  return `${formatTime(timeStr)} (Riyadh)`;
}

// Whole-day difference (target − from), ignoring time-of-day.
export function diffDays(target: Date, from: Date): number {
  const a = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  const b = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// "12 Dec 2025"
export function formatDayMonth(d: Date): string {
  return plainDate(toIsoDate(d));
}

// Friendly countdown that scales the unit to the distance — days near-term, then
// months, then years — so a disclosure ~1 year out doesn't read as "in 341 days".
export function formatCountdown(target: Date, from: Date): string {
  const days = diffDays(target, from);
  if (days === 0) return 'Today';
  if (days < 0) {
    const past = Math.abs(days);
    if (past < 45) return `${past} days ago`;
    const months = Math.round(past / 30);
    return months < 12 ? `${months} mo ago` : `${Math.round(past / 365)} yr ago`;
  }
  if (days < 45) return `in ${days} days`;
  const months = Math.round(days / 30);
  if (months < 12) return `in ${months} months`;
  const years = Math.floor(days / 365);
  const remMonths = Math.round((days - years * 365) / 30);
  return remMonths > 0 ? `in ${years}y ${remMonths}mo` : `in ${years} year${years === 1 ? '' : 's'}`;
}

// Countdown for a DEADLINE rather than an appointment. Forward it reads exactly like
// formatCountdown; backward it reads as a debt ("overdue by 3 months") instead of a
// memory ("3 mo ago"), which is the only sensible way to word a filing that is late.
export function formatDue(target: Date, from: Date): string {
  const days = diffDays(target, from);
  if (days >= 0) return formatCountdown(target, from);
  const past = Math.abs(days);
  if (past < 45) return `overdue by ${past} day${past === 1 ? '' : 's'}`;
  const months = Math.round(past / 30);
  if (months < 12) return `overdue by ${months} month${months === 1 ? '' : 's'}`;
  const years = Math.round(past / 365);
  return `overdue by ${years} year${years === 1 ? '' : 's'}`;
}
