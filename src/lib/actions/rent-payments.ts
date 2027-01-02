"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerAction } from "@/lib/require-owner";
import { withSaved } from "@/lib/saved-redirect";
import { monthStart, SUPPLEMENTAL_RENT_CATEGORIES } from "@/lib/finance";
import { isLeaseActiveOn } from "@/lib/rent-reminders";

export async function markRentPaid(paymentId: string) {
  await requireOwnerAction();
  const payment = await prisma.rentPayment.findUnique({ where: { id: paymentId } });
  if (!payment) redirect("/rent");
  await prisma.rentPayment.update({
    where: { id: paymentId },
    data: { paidDate: new Date(), amountPaid: payment!.amountDue },
  });
  revalidatePath("/rent");
  redirect("/rent");
}

export async function markRentUnpaid(paymentId: string) {
  await requireOwnerAction();
  await prisma.rentPayment.update({
    where: { id: paymentId },
    data: { paidDate: null, amountPaid: null },
  });
  revalidatePath("/rent");
  redirect("/rent");
}

// One-time catch-up for a period collected before anyone recorded it in the
// app (e.g. this feature going live mid-month) — scoped to a single period
// so it can never reach back and silently forgive a different month's real
// arrears.
export async function markAllRentPaidForPeriod(periodIso: string) {
  await requireOwnerAction();
  const period = new Date(periodIso);
  const unpaid = await prisma.rentPayment.findMany({ where: { period, paidDate: null } });
  const paidDate = new Date();
  await Promise.all(
    unpaid.map((p) =>
      prisma.rentPayment.update({
        where: { id: p.id },
        data: { paidDate, amountPaid: p.amountDue },
      }),
    ),
  );
  revalidatePath("/rent");
  redirect("/rent");
}

// Moves `delta` into or out of a lease's charge for some other period
// (currently only ever a future one, via Rent prepayment below) —
// creating that period's RentPayment row first if it doesn't exist yet,
// same as ensureCurrentPeriodPayments does for the current period. Clamped
// at 0 rather than ever going negative, in case that period's own amount
// was independently changed (e.g. on its own Rent screen) since the
// prepayment crediting it was first entered.
async function adjustFuturePeriodPaid(leaseId: string, period: Date, delta: number) {
  if (delta === 0) return;
  const lease = await prisma.lease.findUnique({ where: { id: leaseId } });
  if (!lease) return;
  const target = await prisma.rentPayment.upsert({
    where: { leaseId_period: { leaseId, period } },
    create: { leaseId, period, amountDue: lease.rentAmount },
    update: {},
  });
  const newAmountPaid = Math.max(0, Number(target.amountPaid ?? 0) + delta);
  await prisma.rentPayment.update({
    where: { id: target.id },
    data: {
      amountPaid: newAmountPaid > 0 ? newAmountPaid : null,
      paidDate: newAmountPaid > 0 ? (target.paidDate ?? new Date()) : null,
    },
  });
}

// The month-end, one-project-at-a-time entry screen (src/app/(app)/rent/
// [projectId]/page.tsx) — matches how the owner actually works through the
// old spreadsheet: once a month, per project, typing in what came in for
// every unit in one sitting, rather than clicking "Mark paid" lease by
// lease as the month goes along. Every row on that screen submits through
// here at once, keyed by lease id (amount-<leaseId>, same for every other
// field below) rather than the RentPayment's own id — a future period
// (rent paid early, e.g. a tenant's January rent collected in December)
// has no RentPayment row yet to key off of, so this looks up each active
// lease directly and creates that row on demand, only once something is
// actually entered for it; visiting a future month's screen without
// typing anything still creates nothing, same as before. A blank or zero
// Amount collected box means "nothing collected" and reverts that charge
// to unpaid, even if it had been marked paid some other way before — this
// screen is meant to be the record of what was actually collected, so a
// correction here should stick. Filter fee, Waste/recycling fee, and
// Storage/Garage rent are keyed by the lease's unit + this period rather
// than the payment — none of them is "rent" in the Amount collected
// sense on this screen, even though all still count as income the same
// as rent does. Rent prepayment is keyed by the lease too — see
// RentPrepayment's own comment in schema.prisma. (Security deposit
// retained used to work the same way here — removed portfolio-wide;
// DepositRetention's historical rows are kept and still counted in
// Financials/Annual reports, there's just no entry point for a new one
// anywhere on the Rent tab any more.)
export async function recordMonthlyRent(
  projectEntityId: string,
  monthIso: string,
  formData: FormData,
) {
  await requireOwnerAction();
  const month = new Date(monthIso);
  const asOf = new Date(month.getTime() + 12 * 60 * 60 * 1000);
  const leases = await prisma.lease.findMany({
    where: { unit: { projectEntityId } },
  });
  const activeLeases = leases.filter((l) => isLeaseActiveOn(l, asOf));

  await Promise.all(
    activeLeases.map(async (lease) => {
      const leaseId = lease.id;
      const unitId = lease.unitId;
      const existingPayment = await prisma.rentPayment.findUnique({
        where: { leaseId_period: { leaseId, period: month } },
      });

      const raw = formData.get(`amount-${leaseId}`) as string | null;
      const amount = raw?.trim() ? Number(raw) : 0;
      if (amount > 0) {
        if (existingPayment) {
          await prisma.rentPayment.update({
            where: { id: existingPayment.id },
            data: { amountPaid: amount, paidDate: existingPayment.paidDate ?? new Date() },
          });
        } else {
          await prisma.rentPayment.create({
            data: { leaseId, period: month, amountDue: lease.rentAmount, amountPaid: amount, paidDate: new Date() },
          });
        }
      } else if (existingPayment) {
        await prisma.rentPayment.update({
          where: { id: existingPayment.id },
          data: { amountPaid: null, paidDate: null },
        });
      }
      // else: nothing collected and no row yet — leave it uncreated,
      // same as ensureCurrentPeriodPayments never touching a future month
      // nobody's actually recorded anything for.

      const feeRaw = formData.get(`filterFee-${leaseId}`) as string | null;
      const fee = feeRaw?.trim() ? Number(feeRaw) : 0;
      if (fee > 0) {
        await prisma.filterFee.upsert({
          where: { unitId_month: { unitId, month } },
          create: { unitId, month, amount: fee },
          update: { amount: fee },
        });
      } else {
        await prisma.filterFee.deleteMany({ where: { unitId, month } });
      }

      // Only ever present in the form for a unit in a
      // WASTE_RECYCLING_FEE_PROJECTS project (see the page) — absent
      // everywhere else, so this is a no-op for every other project
      // without needing its own check here.
      const wasteRaw = formData.get(`wasteFee-${leaseId}`) as string | null;
      const waste = wasteRaw?.trim() ? Number(wasteRaw) : 0;
      if (waste > 0) {
        await prisma.wasteRecyclingFee.upsert({
          where: { unitId_month: { unitId, month } },
          create: { unitId, month, amount: waste },
          update: { amount: waste },
        });
      } else {
        await prisma.wasteRecyclingFee.deleteMany({ where: { unitId, month } });
      }

      // Only ever present in the form for a unit in a
      // SUPPLEMENTAL_RENT_PROJECTS project (see the page) — absent
      // everywhere else, so each is a no-op for every other project
      // without needing its own check here.
      for (const c of SUPPLEMENTAL_RENT_CATEGORIES) {
        const rentRaw = formData.get(`supplementalRent-${c.key}-${leaseId}`) as string | null;
        const rent = rentRaw?.trim() ? Number(rentRaw) : 0;
        if (rent > 0) {
          await prisma.unitSupplementalRent.upsert({
            where: { unitId_month_category: { unitId, month, category: c.key } },
            create: { unitId, month, category: c.key, amount: rent },
            update: { amount: rent },
          });
        } else {
          await prisma.unitSupplementalRent.deleteMany({ where: { unitId, month, category: c.key } });
        }
      }

      const existingPrepayment = await prisma.rentPrepayment.findUnique({
        where: { leaseId_sourceMonth: { leaseId, sourceMonth: month } },
      });
      // Reverse any existing effect first — whether this entry is being
      // cleared, re-amounted, or re-targeted at a different month — so
      // what gets applied below always starts from a clean slate instead
      // of stacking on top of an earlier save of this same row.
      if (existingPrepayment) {
        await adjustFuturePeriodPaid(
          leaseId,
          existingPrepayment.targetPeriod,
          -Number(existingPrepayment.amount),
        );
      }

      const prepayAmountRaw = formData.get(`prepayAmount-${leaseId}`) as string | null;
      const prepayAmount = prepayAmountRaw?.trim() ? Number(prepayAmountRaw) : 0;
      const prepayMonthRaw = formData.get(`prepayMonth-${leaseId}`) as string | null;
      const targetPeriod = prepayMonthRaw?.trim()
        ? monthStart(new Date(`${prepayMonthRaw}-01T00:00:00Z`))
        : null;

      if (prepayAmount > 0 && targetPeriod && targetPeriod.getTime() > month.getTime()) {
        await adjustFuturePeriodPaid(leaseId, targetPeriod, prepayAmount);
        await prisma.rentPrepayment.upsert({
          where: { leaseId_sourceMonth: { leaseId, sourceMonth: month } },
          create: { leaseId, sourceMonth: month, targetPeriod, amount: prepayAmount },
          update: { targetPeriod, amount: prepayAmount },
        });
      } else if (existingPrepayment) {
        await prisma.rentPrepayment.delete({ where: { id: existingPrepayment.id } });
      }
    }),
  );

  revalidatePath("/rent");
  revalidatePath(`/rent/${projectEntityId}`);
  revalidatePath("/financials");
  redirect(withSaved(`/rent/${projectEntityId}?month=${monthIso}`));
}
