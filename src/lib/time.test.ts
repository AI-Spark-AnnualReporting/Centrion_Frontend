// recentOrDate: the Companies page "Latest cycle" column (2026-12-21).
// Under 24 hours it reads as time ago; after that, the plain local date.

import { describe, it, expect } from "vitest";
import { recentOrDate } from "./time";

// A fixed "now" so the tests never depend on the real clock.
const NOW = new Date("2026-12-21T12:00:00Z").getTime();

/** An ISO timestamp this many minutes before NOW. */
function minutesBefore(minutes: number): string {
  return new Date(NOW - minutes * 60_000).toISOString();
}

describe("recentOrDate", () => {
  it("says Just now under a minute", () => {
    expect(recentOrDate(minutesBefore(0), NOW)).toBe("Just now");
    expect(recentOrDate(new Date(NOW - 59_000).toISOString(), NOW)).toBe("Just now");
  });

  it("says Just now for a time slightly in the future (clock drift)", () => {
    expect(recentOrDate(new Date(NOW + 30_000).toISOString(), NOW)).toBe("Just now");
  });

  it("counts minutes under an hour", () => {
    expect(recentOrDate(minutesBefore(1), NOW)).toBe("1 minute ago");
    expect(recentOrDate(minutesBefore(5), NOW)).toBe("5 minutes ago");
    expect(recentOrDate(minutesBefore(59), NOW)).toBe("59 minutes ago");
  });

  it("counts whole hours under a day", () => {
    expect(recentOrDate(minutesBefore(60), NOW)).toBe("1 hour ago");
    expect(recentOrDate(minutesBefore(179), NOW)).toBe("2 hours ago");
    expect(recentOrDate(minutesBefore(23 * 60 + 59), NOW)).toBe("23 hours ago");
  });

  it("shows the local date from 24 hours on", () => {
    const dayAgo = minutesBefore(24 * 60);
    const d = new Date(dayAgo);
    const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    expect(recentOrDate(dayAgo, NOW)).toBe(expected);
  });

  it("shows a plain date (older backend) as it is", () => {
    expect(recentOrDate("2026-12-21", NOW)).toBe("2026-12-21");
  });

  it("shows a dash for nothing or nonsense", () => {
    expect(recentOrDate(null, NOW)).toBe("—");
    expect(recentOrDate(undefined, NOW)).toBe("—");
    expect(recentOrDate("", NOW)).toBe("—");
    expect(recentOrDate("not a time", NOW)).toBe("—");
  });
});
