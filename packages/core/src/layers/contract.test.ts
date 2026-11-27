import { afterEach, describe, expect, it } from "vitest";
import { formatDate, isStale, STALE_AFTER_DAYS, type Refresh } from "./contract";

const DAY = 86_400_000;

describe("isStale", () => {
  const asOf = "2026-11-20";
  const start = Date.parse("2026-11-20T00:00:00Z");

  it.each(Object.entries(STALE_AFTER_DAYS) as [Refresh, number][])("%s: fresh at %i days, stale just after", (refresh, days) => {
    expect(isStale(asOf, refresh, new Date(start))).toBe(false);
    expect(isStale(asOf, refresh, new Date(start + days * DAY))).toBe(false);
    expect(isStale(asOf, refresh, new Date(start + days * DAY + 3_600_000))).toBe(true);
  });

  it("uses the expected grace periods", () => {
    expect(STALE_AFTER_DAYS).toEqual({ daily: 2, weekly: 10, monthly: 40, quarterly: 100, annual: 400 });
  });

  it("treats a weekly layer one week old as fresh", () => {
    expect(isStale("2026-11-20", "weekly", new Date("2026-11-27T18:00:00Z"))).toBe(false);
    expect(isStale("2026-11-20", "daily", new Date("2026-11-27T18:00:00Z"))).toBe(true);
  });

  it("treats an unreadable date as stale", () => {
    expect(isStale("not-a-date", "annual", new Date(start))).toBe(true);
    expect(isStale("", "annual", new Date(start))).toBe(true);
  });

  it("is not stale for a future asOf", () => {
    expect(isStale("2027-01-01", "daily", new Date(start))).toBe(false);
  });
});

describe("formatDate", () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  // Far west and far east of UTC: a local-time Date would shift these by a day.
  it.each(["UTC", "America/Los_Angeles", "Pacific/Honolulu", "Pacific/Kiritimati", "Asia/Tokyo"])("never drifts in %s", (tz) => {
    process.env.TZ = tz;
    expect(formatDate("2026")).toBe("2026");
    expect(formatDate("2026-03")).toBe("Mar 2026");
    expect(formatDate("2026-01")).toBe("Jan 2026");
    expect(formatDate("2026-11-27")).toBe("Nov 27, 2026");
    expect(formatDate("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatDate("2025-12-31")).toBe("Dec 31, 2025");
    expect(formatDate("2024-02-29")).toBe("Feb 29, 2024");
  });
});
