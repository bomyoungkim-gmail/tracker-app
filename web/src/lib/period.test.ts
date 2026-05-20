import { describe, it, expect } from "vitest";
import { getDayRange, getWeekRange, getMonthRange, formatIso } from "./period.js";

describe("getDayRange", () => {
  it("returns start and end of the given day (UTC)", () => {
    const { from, to } = getDayRange(new Date("2026-01-15T14:30:00Z"));
    expect(formatIso(from)).toBe("2026-01-15");
    expect(formatIso(to)).toBe("2026-01-15");
    expect(from.getUTCHours()).toBe(0);
    expect(to.getUTCHours()).toBe(23);
    expect(to.getUTCMinutes()).toBe(59);
  });
});

describe("getWeekRange", () => {
  it("returns Monday–Sunday of the week containing the given date", () => {
    // 2026-01-15 is a Thursday
    const { from, to } = getWeekRange(new Date("2026-01-15T00:00:00Z"));
    expect(formatIso(from)).toBe("2026-01-12"); // Monday
    expect(formatIso(to)).toBe("2026-01-18");   // Sunday
  });

  it("handles a Monday correctly (it is the start of the week)", () => {
    const { from } = getWeekRange(new Date("2026-01-12T00:00:00Z"));
    expect(formatIso(from)).toBe("2026-01-12");
  });
});

describe("getMonthRange", () => {
  it("returns the first and last day of the month", () => {
    const { from, to } = getMonthRange(new Date("2026-02-15T00:00:00Z"));
    expect(formatIso(from)).toBe("2026-02-01");
    expect(formatIso(to)).toBe("2026-02-28");
  });

  it("handles leap years correctly", () => {
    const { to } = getMonthRange(new Date("2028-02-10T00:00:00Z"));
    expect(formatIso(to)).toBe("2028-02-29");
  });
});

describe("formatIso", () => {
  it("formats a Date as YYYY-MM-DD (UTC)", () => {
    expect(formatIso(new Date("2026-03-07T00:00:00Z"))).toBe("2026-03-07");
  });
});
