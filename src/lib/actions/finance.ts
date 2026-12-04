"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerAction } from "@/lib/require-owner";
import {
  EXPENSE_CATEGORIES,
  FIXED_EXPENSE_CATEGORIES,
  UNIT_EXPENSE_CATEGORIES,
  VARIABLE_EXPENSE_CATEGORIES,
  monthStart,
} from "@/lib/finance";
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

// Every variable expense on the Financials "Expenses" detail page's unit
// table — the top "Whole project" row (name="project-<categoryKey>", one
// of VARIABLE_EXPENSE_CATEGORIES, for a charge that isn't billed to any
// one unit) plus, per unit, Utility Contribution to Town (name="utility-
// <unitId>") and each of UNIT_EXPENSE_CATEGORIES (name="<key>-<unitId>")
// — saved together in one submit, same one-button pattern as the Rent
// tab. A blank or zero input clears any existing row for that
// month/category instead of storing a 0, so one that's never used
// doesn't accumulate empty rows forever.
export async function upsertUnitVariableExpenses(
  projectEntityId: string,
  monthIso: string,
  formData: FormData,
) {
  await requireOwnerAction();

  const month = new Date(monthIso);

  await Promise.all(
    VARIABLE_EXPENSE_CATEGORIES.map(async (c) => {
      const raw = formData.get(`project-${c.key}`) as string | null;
      const amount = raw?.trim() ? Number(raw) : 0;
      if (amount > 0) {
        await prisma.projectVariableExpense.upsert({
          where: { projectEntityId_month_category: { projectEntityId, month, category: c.key } },
          create: { projectEntityId, month, category: c.key, amount },
          update: { amount },
        });
      } else {
        await prisma.projectVariableExpense.deleteMany({
          where: { projectEntityId, month, category: c.key },
        });
      }
    }),
  );

  const units = await prisma.unit.findMany({ where: { projectEntityId }, select: { id: true } });

  await Promise.all(
    units.map(async ({ id: unitId }) => {
      const raw = formData.get(`utility-${unitId}`) as string | null;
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

      await Promise.all(
        UNIT_EXPENSE_CATEGORIES.map(async (c) => {
          const catRaw = formData.get(`${c.key}-${unitId}`) as string | null;
          const catAmount = catRaw?.trim() ? Number(catRaw) : 0;
          if (catAmount > 0) {
            await prisma.unitExpense.upsert({
              where: { unitId_month_category: { unitId, month, category: c.key } },
              create: { unitId, month, category: c.key, amount: catAmount },
              update: { amount: catAmount },
            });
          } else {
            await prisma.unitExpense.deleteMany({ where: { unitId, month, category: c.key } });
          }
        }),
      );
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
