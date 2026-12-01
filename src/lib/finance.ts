// Owner-only financials — pure helpers, no DB access here (that's the
// page/actions' job), same split as rules.ts.

// Same convention as RentPayment.period (see rent-reminders.ts): a
// calendar-month marker stored as UTC midnight of the 1st, not a real
// instant — comparisons and formatting must use timeZone "UTC" or a
// few hours' shift crosses the month boundary.
export function monthStart(d: Date = new Date()): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

export function shiftMonth(month: Date, delta: number): Date {
  return new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + delta, 1));
}

export function formatMonth(month: Date): string {
  return month.toLocaleDateString("en-CA", { timeZone: "UTC", month: "long", year: "numeric" });
}

// The categories on the spreadsheet this replaces, in the same order —
// one row per project per month (MonthlyExpense), entered by hand since
// nothing else in the app tracks mortgage/tax/insurance/etc. yet. Grouped
// the same way the old spreadsheet visually grouped them, so the edit
// form can render the same sections instead of one long flat list.
export const EXPENSE_CATEGORIES = [
  { key: "mortgage", label: "Mortgage / loan payment", group: "Operating" },
  { key: "propertyTax", label: "Property tax", group: "Operating" },
  { key: "insurance", label: "Property insurance", group: "Operating" },
  { key: "propertyManagementFee", label: "Property management fee", group: "Operating" },
  { key: "leasingFee", label: "Leasing fee", group: "Operating" },
  { key: "maintenance", label: "Maintenance", group: "Operating" },
  { key: "legal", label: "Legal", group: "Operating" },
  { key: "advertising", label: "Advertising", group: "General portfolio expense" },
  { key: "creditBackgroundChecks", label: "Credit / background checks", group: "General portfolio expense" },
  { key: "cityFees", label: "City fees", group: "General portfolio expense" },
  { key: "taxAppealFees", label: "Tax appeal fees", group: "General portfolio expense" },
  { key: "bankFees", label: "Bank / cheque / ATM fees", group: "General portfolio expense" },
  { key: "reserveDepositToPM", label: "Reserve deposit to PM", group: "General portfolio expense" },
  { key: "accounting", label: "Accounting", group: "General portfolio expense" },
  { key: "annualReturnsIncExpense", label: "Annual returns / incorporation expense", group: "General portfolio expense" },
  { key: "generalExpense", label: "Other (not listed above)", group: "General portfolio expense" },
  { key: "federalTax", label: "Federal tax", group: "Taxes" },
  { key: "gst", label: "GST", group: "Taxes" },
  { key: "provincialTax", label: "Provincial tax", group: "Taxes" },
] as const;

export const EXPENSE_GROUPS = ["Operating", "General portfolio expense", "Taxes"] as const;

// Fiscal year: September 1 through August 31, same as the old spreadsheet
// ("FY Ending Aug 31, 2027" runs September 2026 through August 2027) — a
// fiscal year is named by the calendar year its August falls in.
export function fiscalYearEndFor(asOf: Date = new Date()): number {
  const m = monthStart(asOf);
  const year = m.getUTCFullYear();
  const month = m.getUTCMonth(); // 0-indexed; 8 = September
  return month >= 8 ? year + 1 : year;
}

export function fiscalYearMonths(fyEndYear: number): Date[] {
  const start = new Date(Date.UTC(fyEndYear - 1, 8, 1)); // September of the prior calendar year
  return Array.from({ length: 12 }, (_, i) => shiftMonth(start, i));
}

export type ExpenseCategoryKey = (typeof EXPENSE_CATEGORIES)[number]["key"];

export function totalExpense(expense: Record<ExpenseCategoryKey, unknown> | null | undefined): number {
  if (!expense) return 0;
  return EXPENSE_CATEGORIES.reduce((sum, c) => sum + Number(expense[c.key] ?? 0), 0);
}
