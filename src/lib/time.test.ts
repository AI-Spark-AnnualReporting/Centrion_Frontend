// The shared date rules: time ago under 24 hours, then the date.

import { afterEach, describe, it, expect } from "vitest";
import { eventDateTime, eventTime, exactDateTime, fullDateTime, onEvent, plainDate, riyadhDate } from "./time";

// A fixed "now" so the tests never depend on the real clock.
const NOW = new Date("2026-12-23T12:00:00Z").getTime();
const FIRST_ZONE = process.env.TZ;

/** An ISO timestamp this many minutes before NOW. */
function minutesBefore(minutes: number): string {
  return new Date(NOW - minutes * 60_000).toISOString();
}

afterEach(() => {
  if (FIRST_ZONE === undefined) delete process.env.TZ;
  else process.env.TZ = FIRST_ZONE;
});

describe("eventTime", () => {
  it.each([
    [0, "Just now"],
    [0.5, "Just now"],
    [1, "1 minute ago"],
    [59, "59 minutes ago"],
    [60, "1 hour ago"],
    [179, "2 hours ago"],
    [23 * 60 + 59, "23 hours ago"],
  ])("%s minutes before now reads %s", (minutes, text) => {
    expect(eventTime(minutesBefore(minutes), NOW)).toBe(text);
  });

  it("shows the date from 24 hours on", () => {
    process.env.TZ = "UTC";
    expect(eventTime(minutesBefore(24 * 60), NOW)).toBe("22 Dec 2026");
    expect(eventTime("2026-09-05T10:00:00Z", NOW)).toBe("5 Sep 2026");
  });

  it("forgives a clock a few minutes out, but not a real future time", () => {
    process.env.TZ = "UTC";
    expect(eventTime(minutesBefore(-3), NOW)).toBe("Just now");
    expect(eventTime("2026-12-25T12:00:00Z", NOW)).toBe("25 Dec 2026");
  });

  it("takes an epoch-millisecond stamp", () => {
    expect(eventTime(NOW - 5 * 60_000, NOW)).toBe("5 minutes ago");
  });

  it("never turns a bare date into time ago", () => {
    expect(eventTime("2026-12-23", NOW)).toBe("23 Dec 2026");
  });

  it("shows a dash for nothing or nonsense", () => {
    for (const value of [null, undefined, "", "not a time"]) {
      expect(eventTime(value, NOW)).toBe("—");
      expect(eventDateTime(value, NOW)).toBe("—");
    }
  });
});

describe("time zones", () => {
  // 1:00 AM on 21 Dec in Riyadh, still 20 Dec in London.
  const LATE = "2026-12-20T22:00:00Z";

  it("follows the viewer for events", () => {
    process.env.TZ = "Asia/Riyadh";
    expect(eventTime(LATE, NOW)).toBe("21 Dec 2026");
    expect(eventDateTime(LATE, NOW)).toBe("21 Dec 2026, 01:00");
    expect(fullDateTime(LATE)).toBe("21 Dec 2026, 01:00 (GMT+3)");
    process.env.TZ = "Europe/London";
    expect(eventTime(LATE, NOW)).toBe("20 Dec 2026");
    expect(fullDateTime(LATE)).toBe("20 Dec 2026, 22:00 (GMT)");
    process.env.TZ = "Asia/Kolkata";
    expect(fullDateTime(LATE)).toBe("21 Dec 2026, 03:30 (GMT+5:30)");
  });

  it("keeps deadlines and certificate dates the same for everyone", () => {
    for (const zone of ["Asia/Riyadh", "Europe/London", "America/New_York"]) {
      process.env.TZ = zone;
      expect(plainDate("2027-03-31")).toBe("31 Mar 2027");
      expect(plainDate("2027-03-31T00:00:00+00:00")).toBe("31 Mar 2027");
      expect(riyadhDate(LATE)).toBe("21 Dec 2026");
    }
  });
});

describe("onEvent", () => {
  it("drops 'on' before time ago", () => {
    process.env.TZ = "UTC";
    expect(onEvent(minutesBefore(0), NOW)).toBe("just now");
    expect(onEvent(minutesBefore(5), NOW)).toBe("5 minutes ago");
    expect(onEvent("2026-12-20T14:32:00Z", NOW)).toBe("on 20 Dec 2026");
    expect(onEvent("2026-12-20T14:32:00Z", NOW, true)).toBe("on 20 Dec 2026, 14:32");
    expect(onEvent(null, NOW)).toBe("");
  });
});

describe("exactDateTime and fullDateTime", () => {
  it("never read as time ago", () => {
    process.env.TZ = "UTC";
    expect(exactDateTime(minutesBefore(5))).toBe("23 Dec 2026, 11:55");
  });
  it("have no hover for empty values and bare dates", () => {
    expect(fullDateTime(null)).toBeUndefined();
    expect(fullDateTime("2026-12-23")).toBeUndefined();
  });
});
