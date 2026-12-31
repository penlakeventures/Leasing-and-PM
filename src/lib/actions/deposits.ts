"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { checkSecurityDepositAmount } from "@/lib/rules";
import { withSaved } from "@/lib/saved-redirect";

export async function upsertSecurityDeposit(
  leaseId: string,
  formData: FormData,
) {
  const lease = await prisma.lease.findUnique({
    where: { id: leaseId },
    include: { securityDeposit: true },
  });
  if (!lease) redirect("/leases");

  const amount = Number(formData.get("amount"));
  const dateReceived = new Date(formData.get("dateReceived") as string);
  const interestRateYearRaw = formData.get("interestRateYear") as string;
  const interestRateYear = interestRateYearRaw
    ? Number(interestRateYearRaw)
    : null;
  const interestAccruedRaw = formData.get("interestAccrued") as string;
  const interestAccrued = interestAccruedRaw
    ? Number(interestAccruedRaw)
    : null;

  const check = checkSecurityDepositAmount({
    depositAmount: amount,
    monthlyRent: Number(lease!.rentAmount),
    existingAmount: lease!.securityDeposit
      ? Number(lease!.securityDeposit.amount)
      : null,
  });
  if (!check.allowed) {
    redirect(`/leases/${leaseId}?error=${encodeURIComponent(check.reason!)}`);
  }

  await prisma.securityDeposit.upsert({
    where: { leaseId },
    create: {
      leaseId,
      amount,
      dateReceived,
      interestRateYear,
      interestAccrued,
    },
    update: {
      amount,
      dateReceived,
      interestRateYear,
      interestAccrued,
    },
  });

  revalidatePath(`/leases/${leaseId}`);
  // savedSection, not just saved=1 — this lease page has several
  // independent forms (lease details, deposit, deductions, return), so
  // the badge needs to land next to the one that actually saved.
  redirect(`${withSaved(`/leases/${leaseId}`)}&savedSection=deposit`);
}

export async function returnDeposit(leaseId: string, formData: FormData) {
  const dateReturned = formData.get("dateReturned") as string;
  const deposit = await prisma.securityDeposit.findUnique({
    where: { leaseId },
  });
  if (!deposit) redirect(`/leases/${leaseId}`);
  // One-way: marking a deposit returned closes it out for good, same as
  // the form itself no longer being there to resubmit once that's
  // happened — this is the server-side half of that, in case the request
  // ever reaches here some other way.
  if (deposit.dateReturned) redirect(`/leases/${leaseId}`);

  await prisma.securityDeposit.update({
    where: { leaseId },
    data: { dateReturned: dateReturned ? new Date(dateReturned) : null },
  });

  revalidatePath(`/leases/${leaseId}`);
  redirect(`${withSaved(`/leases/${leaseId}`)}&savedSection=return`);
}

export async function addDeduction(leaseId: string, formData: FormData) {
  const deposit = await prisma.securityDeposit.findUnique({
    where: { leaseId },
  });
  if (!deposit) redirect(`/leases/${leaseId}`);
  // Same one-way rule as returnDeposit: once a deposit's been returned
  // there's nothing left to deduct from, so this is the server-side half
  // of the form no longer being there to submit.
  if (deposit!.dateReturned) redirect(`/leases/${leaseId}`);

  const description = (formData.get("description") as string).trim();
  const amount = Number(formData.get("amount"));

  await prisma.securityDepositDeduction.create({
    data: { securityDepositId: deposit!.id, description, amount },
  });

  revalidatePath(`/leases/${leaseId}`);
  redirect(`/leases/${leaseId}`);
}
