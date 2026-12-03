"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerAction } from "@/lib/require-owner";
import { withSaved } from "@/lib/saved-redirect";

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
// <paymentId>) saves in the same submit, keyed by the lease's unit + this
// period rather than the payment itself, since it's unrelated to rent.
export async function recordMonthlyRent(
  projectEntityId: string,
  monthIso: string,
  formData: FormData,
) {
  await requireOwnerAction();
  const month = new Date(monthIso);
  const payments = await prisma.rentPayment.findMany({
    where: { period: month, lease: { unit: { projectEntityId } } },
    include: { lease: { select: { unitId: true } } },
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
    }),
  );

  revalidatePath("/rent");
  revalidatePath(`/rent/${projectEntityId}`);
  revalidatePath("/financials");
  redirect(withSaved(`/rent/${projectEntityId}?month=${monthIso}`));
}
