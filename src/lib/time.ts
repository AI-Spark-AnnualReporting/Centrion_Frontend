// Lightweight relative-time formatting for activity feeds / "last active".
// Returns a "—" placeholder for empty/invalid input rather than throwing.

export function relativeTime(input?: string | null): string {
  if (!input) return "—";
  const then = new Date(input).getTime();
  if (Number.isNaN(then)) return "—";

  const diffMs = Date.now() - then;
  const sec = Math.round(diffMs / 1000);
  if (sec < 0) return "just now";
  if (sec < 45) return "Active now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.round(hr / 24);
  if (day === 1) return "Yesterday";
  if (day < 7) return `${day} days ago`;
  const wk = Math.round(day / 7);
  if (wk < 5) return `${wk} week${wk === 1 ? "" : "s"} ago`;
  const mo = Math.round(day / 30);
  if (mo < 12) return `${mo} month${mo === 1 ? "" : "s"} ago`;
  const yr = Math.round(day / 365);
  return `${yr} year${yr === 1 ? "" : "s"} ago`;
}

// Same idea as relativeTime, but for an epoch-millisecond stamp — locally
// stored records carry numbers, not API date strings. Phrased for "when did
// this happen", so it says "just now" rather than relativeTime's "Active now".
export function relativeSince(timestampMs: number): string {
  const sec = Math.max(0, Math.round((Date.now() - timestampMs) / 1000));
  if (sec < 60) return "just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.round(hr / 24);
  if (day === 1) return "yesterday";
  return `${day} days ago`;
}

// Compact "09 Jun 2026 · 14:32" timestamp used in the activity feed.
export function shortDateTime(input?: string | null): string {
  if (!input) return "";
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  const date = d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const time = d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${date} · ${time}`;
}

// For a "when was this made" column that only needs to stand out while it is
// recent: under 24 hours it reads "Just now", "5 minutes ago", "3 hours ago";
// after that it is the plain local date (YYYY-MM-DD), so older rows read the
// way they always did. `nowMs` is passed in so a page can refresh the labels
// on a timer, and so tests can fix the clock.
export function recentOrDate(input: string | null | undefined, nowMs: number): string {
  if (!input) return "—";
  // A bare date has no time to measure from (an older backend sends these).
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) return input;

  const then = new Date(input);
  if (Number.isNaN(then.getTime())) return "—";

  const minutes = Math.floor((nowMs - then.getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return localDate(then);
}

// A Date as YYYY-MM-DD in the viewer's own time zone.
function localDate(d: Date): string {
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}
