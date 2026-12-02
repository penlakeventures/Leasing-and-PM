"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerAction } from "@/lib/require-owner";
import { EXPENSE_CATEGORIES } from "@/lib/finance";

// One row per project per month — see MonthlyExpense's own comment in
// schema.prisma for why this is the one thing here that's hand-entered
// (income is summed live from RentPayment, never stored).
export async function upsertMonthlyExpense(
  projectEntityId: string,
  monthIso: string,
  formData: FormData,
) {
  await requireOwnerAction();

  const month = new Date(monthIso);
  const data = {
    otherIncome: Number(formData.get("otherIncome")) || 0,
    ...Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c.key, Number(formData.get(c.key)) || 0])),
  };

  await prisma.monthlyExpense.upsert({
    where: { projectEntityId_month: { projectEntityId, month } },
    create: { projectEntityId, month, ...data },
    update: data,
  });

  revalidatePath("/financials");
  redirect(`/financials?month=${monthIso}`);
}

// "Utility Contribution to Town" — unlike every other expense category,
// this one varies per unit (only some tenants' utility costs get billed
// back), so it's one row per unit per month rather than one number per
// project. The edit form submits one input per unit in the project
// (name="unit-<unitId>"); a blank or zero input clears any existing row
// for that unit/month instead of storing a 0, so a unit that never has a
// contribution doesn't accumulate empty rows forever.
export async function upsertUtilityContributions(
  projectEntityId: string,
  monthIso: string,
  formData: FormData,
) {
  await requireOwnerAction();

  const month = new Date(monthIso);
  const units = await prisma.unit.findMany({ where: { projectEntityId }, select: { id: true } });

  await Promise.all(
    units.map(async ({ id: unitId }) => {
      const raw = formData.get(`unit-${unitId}`) as string | null;
      const amount = raw?.trim() ? Number(raw) : 0;
      if (amount > 0) {
        await prisma.utilityContribution.upsert({
          where: { unitId_month: { unitId, month } },
          create: { unitId, month, amount },
          update: { amount },
        });
      } else {
        await prisma.utilityContribution.deleteMany({ where: { unitId, month } });
      }
    }),
  );

  revalidatePath("/financials");
  redirect(`/financials?month=${monthIso}`);
}

export async function upsertFinancialSettings(projectEntityId: string, formData: FormData) {
  await requireOwnerAction();

  const numberOrNull = (name: string) => {
    const raw = formData.get(name) as string;
    return raw?.trim() ? Number(raw) : null;
  };

  // iror is deliberately left out here — it's not on this form anymore
  // (no agreed formula yet; see schema.prisma), and leaving it out of this
  // payload entirely means an existing value on file is never silently
  // cleared just because a save didn't include it.
  const data = {
    totalCityAssessment: numberOrNull("totalCityAssessment"),
    estimatedMarketValue: numberOrNull("estimatedMarketValue"),
    loanBalance: numberOrNull("loanBalance"),
    avgLoanInterestRate: numberOrNull("avgLoanInterestRate"),
  };

  await prisma.financialSettings.upsert({
    where: { projectEntityId },
    create: { projectEntityId, ...data },
    update: data,
  });

  revalidatePath("/financials");
  redirect("/financials");
}
