"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerAction } from "@/lib/require-owner";
import { EXPENSE_CATEGORIES, FIXED_EXPENSE_CATEGORIES, monthStart } from "@/lib/finance";
import { withSaved } from "@/lib/saved-redirect";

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
  redirect(withSaved(`/financials?month=${monthIso}`));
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
  redirect(withSaved(`/financials?month=${monthIso}`));
}

export async function upsertFinancialSettings(
  projectEntityId: string,
  monthIso: string,
  formData: FormData,
) {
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
  redirect(withSaved(`/financials?month=${monthIso}`));
}

// Mortgage, property tax, and insurance — see FixedExpenseRate's own
// comment in schema.prisma. "Starting month" input is type="month"
// (e.g. "2026-05"), so it's parsed as UTC rather than the server's local
// time, matching every other month marker in this app.
export async function addFixedExpenseRate(
  projectEntityId: string,
  monthIso: string,
  formData: FormData,
) {
  await requireOwnerAction();

  const category = formData.get("category") as string;
  const amountRaw = formData.get("amount") as string;
  const effectiveFromRaw = formData.get("effectiveFrom") as string;
  if (!FIXED_EXPENSE_CATEGORIES.some((c) => c.key === category) || !amountRaw || !effectiveFromRaw) {
    redirect(`/financials/${projectEntityId}/snapshot?month=${monthIso}`);
  }

  const amount = Number(amountRaw);
  const effectiveFrom = monthStart(new Date(`${effectiveFromRaw}-01T00:00:00Z`));

  await prisma.fixedExpenseRate.upsert({
    where: { projectEntityId_category_effectiveFrom: { projectEntityId, category, effectiveFrom } },
    create: { projectEntityId, category, amount, effectiveFrom },
    update: { amount },
  });

  revalidatePath("/financials");
  // savedCategory, not just saved=1 — three separate Add forms share this
  // page, so the badge needs to land next to the one that was actually
  // submitted, not all three.
  redirect(`/financials/${projectEntityId}/snapshot?month=${monthIso}&saved=1&savedCategory=${category}`);
}

export async function deleteFixedExpenseRate(
  projectEntityId: string,
  monthIso: string,
  rateId: string,
) {
  await requireOwnerAction();

  await prisma.fixedExpenseRate.delete({ where: { id: rateId } });

  revalidatePath("/financials");
  redirect(`/financials/${projectEntityId}/snapshot?month=${monthIso}`);
}
