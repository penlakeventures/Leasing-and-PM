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

// Mortgage, property tax, and insurance — fixed per project, set once on
// the Portfolio snapshot instead of retyped every month on the Edit
// income & expenses page. See the FixedExpenseRate model for why this
// is a list of effective-dated rates rather than one number.
export const FIXED_EXPENSE_CATEGORIES = [
  { key: "mortgage", label: "Mortgage / loan payment" },
  { key: "propertyTax", label: "Property tax" },
  { key: "insurance", label: "Property insurance" },
] as const;

export type FixedExpenseCategoryKey = (typeof FIXED_EXPENSE_CATEGORIES)[number]["key"];

type FixedRateLike = { category: string; amount: unknown; effectiveFrom: Date };

// The amount in effect for `month`: the most recent rate at or before
// it, or — for a month earlier than every rate on file — the earliest
// rate, so setting a single rate once still covers a project's whole
// history instead of reading as $0 before it was entered.
export function fixedExpenseAmount(
  rates: FixedRateLike[],
  category: FixedExpenseCategoryKey,
  month: Date,
): number {
  const sorted = rates
    .filter((r) => r.category === category)
    .sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime());
  if (sorted.length === 0) return 0;
  const atOrBefore = [...sorted].reverse().find((r) => r.effectiveFrom.getTime() <= month.getTime());
  return Number((atOrBefore ?? sorted[0]).amount);
}

export function totalFixedExpense(rates: FixedRateLike[], month: Date): number {
  return FIXED_EXPENSE_CATEGORIES.reduce((sum, c) => sum + fixedExpenseAmount(rates, c.key, month), 0);
}

// Variable expenses entered per unit per month on the Financials
// "Expenses" detail page, alongside Utility Contribution to Town — see
// UnitExpense's own comment in schema.prisma for why these share one
// category-keyed model instead of a dedicated table each.
export const UNIT_EXPENSE_CATEGORIES = [
  { key: "landscapeSnowRemoval", label: "Landscape maintenance / Snow removal" },
  { key: "wasteRemoval", label: "Waste removal" },
  { key: "commonAreaUtilities", label: "Common area utilities" },
] as const;

export type UnitExpenseCategoryKey = (typeof UNIT_EXPENSE_CATEGORIES)[number]["key"];

// The same 4 columns as the "Variable expenses, by unit" table — Utility
// Contribution to Town plus UNIT_EXPENSE_CATEGORIES — for that table's own
// top "Whole project" row (ProjectVariableExpense), where "utility" is
// just another category key rather than writing into the per-unit
// UtilityContribution table.
export const VARIABLE_EXPENSE_CATEGORIES: { key: string; label: string }[] = [
  { key: "utility", label: "Utility Contribution to Town" },
  ...UNIT_EXPENSE_CATEGORIES,
];

// Killarney23 and Glenbrook30 were financed under a different CMHC program
// with no rent-increase/CPI affordability requirement — excluded from the
// Rent tab's "Rent increase history" report entirely, regardless of any
// unit's own Market/Affordable flag.
export const RENT_INCREASE_EXEMPT_PROJECTS = ["Killarney23", "Glenbrook30"];

// Only Shaganappi31's tenants are billed a monthly contribution toward
// the project's waste/recycling charges — the Rent tab's per-project
// screen only shows that column for a project in this list, rather than
// portfolio-wide like the furnace-filter fee.
export const WASTE_RECYCLING_FEE_PROJECTS = ["Shaganappi31"];

// Only Inglewood14 has extra storage and garage space to rent out on top
// of a unit's own rent — the Rent tab's per-project screen only shows
// these columns for a project in this list. One table (UnitSupplemental
// Rent) keyed by category, same pattern as UNIT_EXPENSE_CATEGORIES, so
// adding another supplemental-rent type later doesn't need a migration.
export const SUPPLEMENTAL_RENT_PROJECTS = ["Inglewood14"];

export const SUPPLEMENTAL_RENT_CATEGORIES = [
  { key: "storage", label: "Storage rent" },
  { key: "garage", label: "Garage rent" },
] as const;
