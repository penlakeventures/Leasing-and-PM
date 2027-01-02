import { prisma } from "@/lib/prisma";

// This business operates in exactly one timezone — Calgary/Mountain — same
// reasoning as tour scheduling's own timezone handling.
const RENT_TIMEZONE = "America/Edmonton";

// A "period" is always the 1st of a calendar month, stored as UTC midnight
// of that date — a calendar-month key more than a precise instant, so the
// few hours' difference between that and true Mountain midnight doesn't
// matter for a reminder window measured in days.
export function currentRentPeriod(asOf: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: RENT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(asOf);
  const year = Number(parts.find((p) => p.type === "year")!.value);
  const month = Number(parts.find((p) => p.type === "month")!.value);
  return new Date(Date.UTC(year, month - 1, 1));
}

// Starting the 15th of each month, staff are normally already done
// collecting that month's rent (most of it is in within the first few
// days) and have moved on to next month's — so the Rent screens should
// default to showing next month from then on, instead of landing on a
// month that's basically finished and making "click Next" a routine
// extra step. Purely a display default: which month a page lands on
// with no explicit ?month=, and where the "hasn't started yet" banner's
// boundary sits. Charge creation (ensureCurrentPeriodPayments) and the
// future-charge cleanup intentionally keep using currentRentPeriod's
// real calendar month instead — rolling that over too would start
// auto-creating next month's charge for every lease in the portfolio
// two weeks early, which is exactly the bug that function's own
// comment already warns about.
const ROLLOVER_DAY = 15;

export function defaultRentPeriod(asOf: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: RENT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(asOf);
  const year = Number(parts.find((p) => p.type === "year")!.value);
  const month = Number(parts.find((p) => p.type === "month")!.value);
  const day = Number(parts.find((p) => p.type === "day")!.value);
  return day >= ROLLOVER_DAY ? new Date(Date.UTC(year, month, 1)) : new Date(Date.UTC(year, month - 1, 1));
}

// Exported for the Rent entry screen, which needs the same definition to
// tell an active lease apart from one that's expired or hasn't started.
export function isLeaseActiveOn(
  lease: { startDate: Date; endDate: Date | null; periodic: boolean },
  asOf: Date,
): boolean {
  return lease.startDate <= asOf && (lease.periodic || !lease.endDate || lease.endDate >= asOf);
}

// Creates this month's rent charge for every currently-active lease that
// doesn't already have one — safe to call repeatedly (a lease that
// already has this period's row is left untouched, amountDue included,
// so a later rent change doesn't silently rewrite an already-created
// charge). Never creates a charge for a month that hasn't started yet:
// paging ahead on a project's Rent screen used to create next month's
// charges for every lease in the portfolio, which then showed up as
// unpaid rent. Pass projectEntityId to limit it to one project's leases
// (the per-project Rent screen); the main Rent page and the daily cron
// leave it off to cover everything.
export async function ensureCurrentPeriodPayments(
  asOf: Date = new Date(),
  projectEntityId?: string,
): Promise<number> {
  const period = currentRentPeriod(asOf);
  if (period.getTime() > currentRentPeriod().getTime()) return 0;
  const leases = await prisma.lease.findMany({
    where: {
      startDate: { lte: asOf },
      ...(projectEntityId ? { unit: { projectEntityId } } : {}),
    },
  });
  const active = leases.filter((l) => isLeaseActiveOn(l, asOf));

  let created = 0;
  for (const lease of active) {
    const existing = await prisma.rentPayment.findUnique({
      where: { leaseId_period: { leaseId: lease.id, period } },
    });
    if (existing) continue;
    await prisma.rentPayment.create({
      data: { leaseId: lease.id, period, amountDue: lease.rentAmount },
    });
    created++;
  }
  return created;
}

// Clears out charges for months that haven't started yet and have nothing
// recorded against them — left behind by the old behaviour above (paging
// ahead created them), or by a prepayment later reduced back to zero.
// A future month's charge that carries a prepayment (amountPaid set) is
// real and kept. Safe to run on every load.
export async function removeEmptyFutureCharges(): Promise<number> {
  const result = await prisma.rentPayment.deleteMany({
    where: {
      period: { gt: currentRentPeriod() },
      paidDate: null,
      amountPaid: null,
    },
  });
  return result.count;
}

// Clears out unpaid charges left behind for a lease that's since been
// marked ended — e.g. a charge created automatically while a tenant was
// still considered active, where the lease record is only updated
// afterward (end date set, periodic turned off) to reflect that they'd
// actually already moved out. Checked against isLeaseActiveOn using each
// charge's own period, not today's date, so a charge for a month the
// lease genuinely was active for (even if it's since ended) is never
// touched. Only ever removes a charge with nothing real recorded against
// it, same safety as removeEmptyFutureCharges above — a charge that was
// actually paid is a real historical record and stays no matter what the
// lease looks like today. Safe to run on every load.
export async function removeStaleChargesForEndedLeases(): Promise<number> {
  const unpaid = await prisma.rentPayment.findMany({
    where: { paidDate: null, amountPaid: null },
    include: { lease: true },
  });
  const staleIds = unpaid
    .filter((p) => {
      const asOf = new Date(p.period.getTime() + 12 * 60 * 60 * 1000);
      return !isLeaseActiveOn(p.lease, asOf);
    })
    .map((p) => p.id);
  if (staleIds.length === 0) return 0;
  const result = await prisma.rentPayment.deleteMany({ where: { id: { in: staleIds } } });
  return result.count;
}
