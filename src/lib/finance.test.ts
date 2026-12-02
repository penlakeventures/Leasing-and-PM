import { describe, it, expect } from "vitest";
import {
  monthStart,
  shiftMonth,
  formatMonth,
  totalExpense,
  EXPENSE_CATEGORIES,
  fixedExpenseAmount,
  totalFixedExpense,
  fiscalYearEndFor,
  fiscalYearMonths,
} from "./finance";

describe("monthStart", () => {
  it("normalizes to UTC midnight of the 1st of the given date's month", () => {
    const d = new Date(Date.UTC(2026, 10, 17, 23, 59, 59));
    expect(monthStart(d).toISOString()).toBe("2026-11-01T00:00:00.000Z");
  });
});

describe("shiftMonth", () => {
  const base = new Date(Date.UTC(2026, 10, 1));

  it("moves forward across a year boundary", () => {
    expect(shiftMonth(base, 2).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("moves backward across a year boundary", () => {
    expect(shiftMonth(base, -11).toISOString()).toBe("2025-12-01T00:00:00.000Z");
  });

  it("delta 0 returns the same month", () => {
    expect(shiftMonth(base, 0).toISOString()).toBe(base.toISOString());
  });
});

describe("formatMonth", () => {
  it("formats using UTC so the stored month marker never shifts", () => {
    // 11pm UTC on the 30th would read as the next month in most negative
    // timezones if formatted without timeZone: "UTC" — this is exactly
    // the bug class the comment in finance.ts warns about.
    const d = new Date(Date.UTC(2026, 10, 1, 0, 0, 0));
    expect(formatMonth(d)).toBe("November 2026");
  });
});

describe("totalExpense", () => {
  it("sums every category", () => {
    const expense = Object.fromEntries(EXPENSE_CATEGORIES.map((c, i) => [c.key, i + 1]));
    const expectedSum = EXPENSE_CATEGORIES.reduce((sum, _c, i) => sum + (i + 1), 0);
    expect(totalExpense(expense as never)).toBe(expectedSum);
  });

  it("treats a missing category as zero", () => {
    expect(totalExpense({ maintenance: 500 } as never)).toBe(500);
  });

  it("returns 0 for null or undefined", () => {
    expect(totalExpense(null)).toBe(0);
    expect(totalExpense(undefined)).toBe(0);
  });

  it("coerces Prisma Decimal-like string values to numbers", () => {
    // In real use these fields come back as Prisma Decimal objects that
    // stringify to a plain numeric string, not a JS number.
    expect(totalExpense({ maintenance: "500.50", legal: "100.25" } as never)).toBeCloseTo(600.75);
  });
});

describe("fixedExpenseAmount / totalFixedExpense", () => {
  const rate = (category: string, amount: number, effectiveFrom: Date) => ({
    category,
    amount,
    effectiveFrom,
  });

  it("returns 0 when no rates are on file for the category", () => {
    expect(fixedExpenseAmount([], "mortgage", monthStart())).toBe(0);
  });

  it("uses the earliest rate for a month before every rate on file", () => {
    const rates = [rate("mortgage", 6458, new Date(Date.UTC(2026, 4, 1)))];
    expect(fixedExpenseAmount(rates, "mortgage", new Date(Date.UTC(2025, 0, 1)))).toBe(6458);
  });

  it("picks the most recent rate at or before the given month — e.g. a refinance", () => {
    const rates = [
      rate("mortgage", 6458, new Date(Date.UTC(2020, 0, 1))),
      rate("mortgage", 8636.55, new Date(Date.UTC(2026, 4, 1))),
    ];
    expect(fixedExpenseAmount(rates, "mortgage", new Date(Date.UTC(2026, 2, 1)))).toBe(6458);
    expect(fixedExpenseAmount(rates, "mortgage", new Date(Date.UTC(2026, 4, 1)))).toBe(8636.55);
    expect(fixedExpenseAmount(rates, "mortgage", new Date(Date.UTC(2026, 9, 1)))).toBe(8636.55);
  });

  it("sums all three fixed categories for totalFixedExpense", () => {
    const month = new Date(Date.UTC(2026, 4, 1));
    const rates = [
      rate("mortgage", 1000, month),
      rate("propertyTax", 200, month),
      rate("insurance", 50, month),
    ];
    expect(totalFixedExpense(rates, month)).toBe(1250);
  });
});

describe("fiscalYearEndFor", () => {
  it("a date in or after September belongs to next calendar year's FY", () => {
    expect(fiscalYearEndFor(new Date(Date.UTC(2026, 8, 1)))).toBe(2027); // September
    expect(fiscalYearEndFor(new Date(Date.UTC(2026, 11, 15)))).toBe(2027); // December
  });

  it("a date before September belongs to this calendar year's FY", () => {
    expect(fiscalYearEndFor(new Date(Date.UTC(2027, 0, 1)))).toBe(2027); // January
    expect(fiscalYearEndFor(new Date(Date.UTC(2027, 7, 31)))).toBe(2027); // August
  });
});

describe("fiscalYearMonths", () => {
  it("runs September through August, 12 months, for the given FY end year", () => {
    const months = fiscalYearMonths(2027);
    expect(months).toHaveLength(12);
    expect(months[0].toISOString()).toBe("2026-09-01T00:00:00.000Z");
    expect(months[11].toISOString()).toBe("2027-08-01T00:00:00.000Z");
  });
});
