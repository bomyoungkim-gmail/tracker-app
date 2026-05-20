import { describe, it, expect } from "vitest";
import { formatDuration, formatHours, secondsToHm } from "./time-format.js";

describe("formatDuration", () => {
  it("formats zero as 0h 0min", () => {
    expect(formatDuration(0)).toBe("0h 0min");
  });

  it("formats 3600 seconds as 1h 0min", () => {
    expect(formatDuration(3600)).toBe("1h 0min");
  });

  it("formats 5400 seconds as 1h 30min", () => {
    expect(formatDuration(5400)).toBe("1h 30min");
  });

  it("formats 90 seconds as 0h 1min", () => {
    expect(formatDuration(90)).toBe("0h 1min");
  });

  it("formats 7384 seconds as 2h 3min", () => {
    expect(formatDuration(7384)).toBe("2h 3min");
  });
});

describe("formatHours", () => {
  it("formats 3600 as '1.0h'", () => {
    expect(formatHours(3600)).toBe("1.0h");
  });

  it("formats 5400 as '1.5h'", () => {
    expect(formatHours(5400)).toBe("1.5h");
  });

  it("formats 0 as '0.0h'", () => {
    expect(formatHours(0)).toBe("0.0h");
  });
});

describe("secondsToHm", () => {
  it("returns { hours, minutes } tuple", () => {
    expect(secondsToHm(7384)).toEqual({ hours: 2, minutes: 3 });
    expect(secondsToHm(3600)).toEqual({ hours: 1, minutes: 0 });
    expect(secondsToHm(0)).toEqual({ hours: 0, minutes: 0 });
  });
});
