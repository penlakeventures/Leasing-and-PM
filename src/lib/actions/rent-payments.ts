"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerAction } from "@/lib/require-owner";
import { withSaved } from "@/lib/saved-redirect";
import { monthStart } from "@/lib/finance";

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
// here at once, keyed by payment id (amount-<paymentId>); a blank or zero
// box means "nothing collected" and reverts that charge to unpaid, even
// if it had been marked paid some other way before — this screen is
// meant to be the record of what was actually collected, so a correction
// here should stick. Each row's recurring Filter fee (filterFee-
// <paymentId>) and Security deposit retained (depositRetained-<paymentId>)
// save in the same submit, keyed by the lease's unit + this period rather
// than the payment itself — neither is "rent" in the Amount collected
// sense, even though both still count as income (see DepositRetention's
// own comment in schema.prisma for why that one does). Rent prepayment
// (prepayAmount-/prepayMonth-<paymentId>) is keyed by the lease instead —
// see RentPrepayment's own comment in schema.prisma.
export async function recordMonthlyRent(
  projectEntityId: string,
  monthIso: string,
  formData: FormData,
) {
  await requireOwnerAction();
  const month = new Date(monthIso);
  const payments = await prisma.rentPayment.findMany({
    where: { period: month, lease: { unit: { projectEntityId } } },
    include: { lease: { select: { id: true, unitId: true } } },
  });

  await Promise.all(
    payments.map(async (p) => {
      const raw = formData.get(`amount-${p.id}`) as string | null;
      const amount = raw?.trim() ? Number(raw) : 0;
      if (amount > 0) {
        await prisma.rentPayment.update({
          where: { id: p.id },
          data: { amountPaid: amount, paidDate: p.paidDate ?? new Date() },
        });
      } else {
        await prisma.rentPayment.update({
          where: { id: p.id },
          data: { amountPaid: null, paidDate: null },
        });
      }

      const unitId = p.lease.unitId;
      const feeRaw = formData.get(`filterFee-${p.id}`) as string | null;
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

      const retainedRaw = formData.get(`depositRetained-${p.id}`) as string | null;
      const retained = retainedRaw?.trim() ? Number(retainedRaw) : 0;
      if (retained > 0) {
        await prisma.depositRetention.upsert({
          where: { unitId_month: { unitId, month } },
          create: { unitId, month, amount: retained },
          update: { amount: retained },
        });
      } else {
        await prisma.depositRetention.deleteMany({ where: { unitId, month } });
      }

      const leaseId = p.lease.id;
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

      const prepayAmountRaw = formData.get(`prepayAmount-${p.id}`) as string | null;
      const prepayAmount = prepayAmountRaw?.trim() ? Number(prepayAmountRaw) : 0;
      const prepayMonthRaw = formData.get(`prepayMonth-${p.id}`) as string | null;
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
