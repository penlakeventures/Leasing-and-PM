import { describe, it, expect } from "vitest";
import { currentRentPeriod, defaultRentPeriod } from "./rent-reminders";

// Noon UTC lands safely in the same Mountain-time calendar day regardless
// of MST (UTC-7) vs MDT (UTC-6) — the same trick used throughout the Rent
// screens themselves (see e.g. ProjectRentPage's own `asOf`).
const mountainNoon = (y: number, m: number, day: number) => new Date(Date.UTC(y, m - 1, day, 12));

describe("currentRentPeriod", () => {
  it("returns the 1st of the current calendar month", () => {
    expect(currentRentPeriod(mountainNoon(2026, 12, 20))).toEqual(new Date(Date.UTC(2026, 11, 1)));
  });

  it("doesn't roll over early in the month", () => {
    expect(currentRentPeriod(mountainNoon(2026, 12, 1))).toEqual(new Date(Date.UTC(2026, 11, 1)));
  });
});

describe("defaultRentPeriod", () => {
  it("stays on the current month before the 15th", () => {
    expect(defaultRentPeriod(mountainNoon(2026, 12, 14))).toEqual(new Date(Date.UTC(2026, 11, 1)));
  });

  it("rolls over to next month on the 15th itself", () => {
    expect(defaultRentPeriod(mountainNoon(2026, 12, 15))).toEqual(new Date(Date.UTC(2027, 0, 1)));
  });

  it("stays rolled over to next month for the rest of the month", () => {
    expect(defaultRentPeriod(mountainNoon(2026, 12, 31))).toEqual(new Date(Date.UTC(2027, 0, 1)));
  });

  it("doesn't roll over again right at the start of the new month", () => {
    expect(defaultRentPeriod(mountainNoon(2027, 1, 1))).toEqual(new Date(Date.UTC(2027, 0, 1)));
  });

  it("rolls over across a year boundary the same as any other month", () => {
    expect(defaultRentPeriod(mountainNoon(2026, 12, 20))).toEqual(new Date(Date.UTC(2027, 0, 1)));
  });
});
