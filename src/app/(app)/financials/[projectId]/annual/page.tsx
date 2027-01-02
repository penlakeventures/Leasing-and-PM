import { Fragment } from "react";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { Card, Table, Th, Td, Badge, PageHeader, LinkButton } from "@/components/ui";
import { requireOwnerPage } from "@/lib/require-owner";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_GROUPS,
  FIXED_EXPENSE_CATEGORIES,
  UNIT_EXPENSE_CATEGORIES,
  VARIABLE_EXPENSE_CATEGORIES,
  SUPPLEMENTAL_RENT_CATEGORIES,
  fixedExpenseAmount,
  fiscalYearEndFor,
  fiscalYearMonths,
} from "@/lib/finance";
import Link from "next/link";

const money = (n: number) =>
  n === 0 ? "$ -" : n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });

// A read-only fiscal-year report — one project, Sept-through-Aug columns,
// laid out the same way as the owner's old "Statement of Cash Flows"
// spreadsheet, compiled entirely from data already entered a month at a
// time on the Rent and Financials pages. Nothing is typed in here.
export default async function AnnualReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ fy?: string }>;
}) {
  await requireOwnerPage();

  const { projectId } = await params;
  const { fy } = await searchParams;
  const fyEnd = fy ? Number(fy) : fiscalYearEndFor();
  const months = fiscalYearMonths(fyEnd);
  const fyStart = months[0];
  const fyEndExclusive = new Date(Date.UTC(months[11].getUTCFullYear(), months[11].getUTCMonth() + 1, 1));

  const project = await prisma.projectEntity.findUnique({ where: { id: projectId } });
  if (!project) notFound();

  const [
    units,
    payments,
    expenses,
    utilityContributions,
    unitExpenses,
    projectExpenses,
    filterFees,
    wasteFees,
    supplementalRents,
    depositRetentions,
    deposits,
    fixedRates,
  ] = await Promise.all([
    prisma.unit.findMany({ where: { projectEntityId: projectId }, orderBy: { unitNumber: "asc" } }),
    prisma.rentPayment.findMany({
      where: {
        period: { gte: fyStart, lt: fyEndExclusive },
        paidDate: { not: null },
        lease: { unit: { projectEntityId: projectId } },
      },
      include: { lease: { include: { unit: true } } },
    }),
    prisma.monthlyExpense.findMany({
      where: { projectEntityId: projectId, month: { gte: fyStart, lt: fyEndExclusive } },
    }),
    prisma.utilityContribution.findMany({
      where: { unit: { projectEntityId: projectId }, month: { gte: fyStart, lt: fyEndExclusive } },
      include: { unit: true },
    }),
    prisma.unitExpense.findMany({
      where: { unit: { projectEntityId: projectId }, month: { gte: fyStart, lt: fyEndExclusive } },
      include: { unit: true },
    }),
    prisma.projectVariableExpense.findMany({
      where: { projectEntityId: projectId, month: { gte: fyStart, lt: fyEndExclusive } },
    }),
    prisma.filterFee.findMany({
      where: { unit: { projectEntityId: projectId }, month: { gte: fyStart, lt: fyEndExclusive } },
      include: { unit: true },
    }),
    prisma.wasteRecyclingFee.findMany({
      where: { unit: { projectEntityId: projectId }, month: { gte: fyStart, lt: fyEndExclusive } },
      include: { unit: true },
    }),
    prisma.unitSupplementalRent.findMany({
      where: { unit: { projectEntityId: projectId }, month: { gte: fyStart, lt: fyEndExclusive } },
      include: { unit: true },
    }),
    prisma.depositRetention.findMany({
      where: { unit: { projectEntityId: projectId }, month: { gte: fyStart, lt: fyEndExclusive } },
      include: { unit: true },
    }),
    prisma.securityDeposit.findMany({
      where: {
        lease: { unit: { projectEntityId: projectId } },
        OR: [
          { dateReceived: { gte: fyStart, lt: fyEndExclusive } },
          { dateReturned: { gte: fyStart, lt: fyEndExclusive } },
        ],
      },
    }),
    prisma.fixedExpenseRate.findMany({ where: { projectEntityId: projectId } }),
  ]);

  const monthKey = (d: Date) => d.toISOString();
  const monthKeys = months.map(monthKey);

  // income[unitId][monthKey] = amount actually collected
  const income = new Map<string, Map<string, number>>();
  for (const p of payments) {
    const unitId = p.lease.unit.id;
    const key = monthKey(p.period);
    const byMonth = income.get(unitId) ?? new Map<string, number>();
    byMonth.set(key, (byMonth.get(key) ?? 0) + Number(p.amountPaid ?? p.amountDue));
    income.set(unitId, byMonth);
  }

  // expense[categoryKey][monthKey] = amount
  const expense = new Map<string, Map<string, number>>();
  // otherIncome[monthKey] = amount — a single project-wide number, same
  // as an expense category, not broken out per unit.
  const otherIncome = new Map<string, number>();
  for (const e of expenses) {
    const key = monthKey(e.month);
    for (const c of EXPENSE_CATEGORIES) {
      const byMonth = expense.get(c.key) ?? new Map<string, number>();
      byMonth.set(key, Number(e[c.key]));
      expense.set(c.key, byMonth);
    }
    otherIncome.set(key, Number(e.otherIncome));
  }

  // utility[unitId][monthKey] = amount — only units with at least one
  // non-zero contribution in this fiscal year get a row at all, same as
  // the old spreadsheet (most units never have one).
  const utility = new Map<string, Map<string, number>>();
  const utilityUnitLabel = new Map<string, string>();
  for (const u of utilityContributions) {
    const key = monthKey(u.month);
    const byMonth = utility.get(u.unitId) ?? new Map<string, number>();
    byMonth.set(key, Number(u.amount));
    utility.set(u.unitId, byMonth);
    utilityUnitLabel.set(u.unitId, u.unit.unitNumber);
  }

  // unitExpense[categoryKey][unitId][monthKey] = amount — same sparse-rows
  // idea as utility above, one sub-map per UNIT_EXPENSE_CATEGORIES entry.
  const unitExpenseByCategory = new Map<string, Map<string, Map<string, number>>>();
  const unitExpenseUnitLabel = new Map<string, string>();
  for (const e of unitExpenses) {
    const key = monthKey(e.month);
    const byUnit = unitExpenseByCategory.get(e.category) ?? new Map<string, Map<string, number>>();
    const byMonth = byUnit.get(e.unitId) ?? new Map<string, number>();
    byMonth.set(key, Number(e.amount));
    byUnit.set(e.unitId, byMonth);
    unitExpenseByCategory.set(e.category, byUnit);
    unitExpenseUnitLabel.set(e.unitId, e.unit.unitNumber);
  }

  // projectExpense[categoryKey][monthKey] = amount — a charge for the
  // whole project, not any one unit (the "Whole project" row on the
  // Expenses detail page), one of VARIABLE_EXPENSE_CATEGORIES (which
  // includes "utility" alongside UNIT_EXPENSE_CATEGORIES).
  const projectExpenseByCategory = new Map<string, Map<string, number>>();
  for (const e of projectExpenses) {
    const key = monthKey(e.month);
    const byMonth = projectExpenseByCategory.get(e.category) ?? new Map<string, number>();
    byMonth.set(key, Number(e.amount));
    projectExpenseByCategory.set(e.category, byMonth);
  }

  // filterFee[unitId][monthKey] = amount — same sparse-rows idea as
  // utility above, but this one's an income stream, not an expense.
  const filterFee = new Map<string, Map<string, number>>();
  const filterFeeUnitLabel = new Map<string, string>();
  for (const f of filterFees) {
    const key = monthKey(f.month);
    const byMonth = filterFee.get(f.unitId) ?? new Map<string, number>();
    byMonth.set(key, Number(f.amount));
    filterFee.set(f.unitId, byMonth);
    filterFeeUnitLabel.set(f.unitId, f.unit.unitNumber);
  }

  // wasteFee[unitId][monthKey] = amount — same sparse-rows idea as
  // filterFee above, for Shaganappi31's waste/recycling contribution
  // (see WASTE_RECYCLING_FEE_PROJECTS); naturally empty for every other
  // project, so no project-name check is needed here.
  const wasteFee = new Map<string, Map<string, number>>();
  const wasteFeeUnitLabel = new Map<string, string>();
  for (const f of wasteFees) {
    const key = monthKey(f.month);
    const byMonth = wasteFee.get(f.unitId) ?? new Map<string, number>();
    byMonth.set(key, Number(f.amount));
    wasteFee.set(f.unitId, byMonth);
    wasteFeeUnitLabel.set(f.unitId, f.unit.unitNumber);
  }

  // supplementalRent[categoryKey][unitId][monthKey] = amount — same
  // sparse-rows idea as unitExpenseByCategory above, for Inglewood14's
  // Storage/Garage rent (see SUPPLEMENTAL_RENT_PROJECTS); naturally
  // empty for every other project, so no project-name check is needed
  // here. An income stream, not an expense, unlike UnitExpense.
  const supplementalRentByCategory = new Map<string, Map<string, Map<string, number>>>();
  const supplementalRentUnitLabel = new Map<string, string>();
  for (const r of supplementalRents) {
    const key = monthKey(r.month);
    const byUnit = supplementalRentByCategory.get(r.category) ?? new Map<string, Map<string, number>>();
    const byMonth = byUnit.get(r.unitId) ?? new Map<string, number>();
    byMonth.set(key, Number(r.amount));
    byUnit.set(r.unitId, byMonth);
    supplementalRentByCategory.set(r.category, byUnit);
    supplementalRentUnitLabel.set(r.unitId, r.unit.unitNumber);
  }

  // depositRetention[unitId][monthKey] = amount — same sparse-rows idea as
  // filterFee above; also an income stream, for the same reason (the net
  // amount transferred to the operating account, not the tenant's cash).
  const depositRetention = new Map<string, Map<string, number>>();
  const depositRetentionUnitLabel = new Map<string, string>();
  for (const d of depositRetentions) {
    const key = monthKey(d.month);
    const byMonth = depositRetention.get(d.unitId) ?? new Map<string, number>();
    byMonth.set(key, Number(d.amount));
    depositRetention.set(d.unitId, byMonth);
    depositRetentionUnitLabel.set(d.unitId, d.unit.unitNumber);
  }

  // deposits["received" | "returned"][monthKey] = amount
  const deposited = new Map<string, Map<string, number>>([
    ["received", new Map()],
    ["returned", new Map()],
  ]);
  for (const d of deposits) {
    if (d.dateReceived >= fyStart && d.dateReceived < fyEndExclusive) {
      const m = deposited.get("received")!;
      const key = monthKey(d.dateReceived);
      m.set(key, (m.get(key) ?? 0) + Number(d.amount));
    }
    if (d.dateReturned && d.dateReturned >= fyStart && d.dateReturned < fyEndExclusive) {
      const m = deposited.get("returned")!;
      const key = monthKey(d.dateReturned);
      m.set(key, (m.get(key) ?? 0) + Number(d.amount));
    }
  }

  const totalIncomeByMonth = monthKeys.map((key) => {
    const rentTotal = units.reduce((s, u) => s + (income.get(u.id)?.get(key) ?? 0), 0);
    const filterFeeTotal = units.reduce((s, u) => s + (filterFee.get(u.id)?.get(key) ?? 0), 0);
    const wasteFeeTotal = units.reduce((s, u) => s + (wasteFee.get(u.id)?.get(key) ?? 0), 0);
    const supplementalRentTotal = SUPPLEMENTAL_RENT_CATEGORIES.reduce((sum, c) => {
      const byUnit = supplementalRentByCategory.get(c.key);
      if (!byUnit) return sum;
      return sum + units.reduce((s, u) => s + (byUnit.get(u.id)?.get(key) ?? 0), 0);
    }, 0);
    const depositRetentionTotal = units.reduce(
      (s, u) => s + (depositRetention.get(u.id)?.get(key) ?? 0),
      0,
    );
    return (
      rentTotal +
      filterFeeTotal +
      wasteFeeTotal +
      supplementalRentTotal +
      depositRetentionTotal +
      (otherIncome.get(key) ?? 0)
    );
  });
  const totalExpenseByMonth = months.map((m, i) => {
    const key = monthKeys[i];
    const categoryTotal = EXPENSE_CATEGORIES.reduce((s, c) => s + (expense.get(c.key)?.get(key) ?? 0), 0);
    const utilityTotal = units.reduce((s, u) => s + (utility.get(u.id)?.get(key) ?? 0), 0);
    const unitExpenseTotal = UNIT_EXPENSE_CATEGORIES.reduce((sum, c) => {
      const byUnit = unitExpenseByCategory.get(c.key);
      if (!byUnit) return sum;
      return sum + units.reduce((s, u) => s + (byUnit.get(u.id)?.get(key) ?? 0), 0);
    }, 0);
    const projectExpenseTotal = VARIABLE_EXPENSE_CATEGORIES.reduce(
      (s, c) => s + (projectExpenseByCategory.get(c.key)?.get(key) ?? 0),
      0,
    );
    const fixedTotal = FIXED_EXPENSE_CATEGORIES.reduce(
      (s, c) => s + fixedExpenseAmount(fixedRates, c.key, m),
      0,
    );
    return categoryTotal + utilityTotal + unitExpenseTotal + projectExpenseTotal + fixedTotal;
  });
  const netByMonth = monthKeys.map((_, i) => totalIncomeByMonth[i] - totalExpenseByMonth[i]);

  const monthHeader = (d: Date) =>
    d.toLocaleDateString("en-CA", { timeZone: "UTC", month: "long" });

  const utilityUnitIds = [...utility.keys()];
  const filterFeeUnitIds = [...filterFee.keys()];
  const wasteFeeUnitIds = [...wasteFee.keys()];
  const depositRetentionUnitIds = [...depositRetention.keys()];

  return (
    <div className="space-y-6">
      <PageHeader title={`${project.internalName} — Statement of Cash Flows`} />
      <div className="flex items-center justify-between">
        <p className="text-sm text-neutral-500">
          FY ending August 31, {fyEnd} — compiled from Rent and Financials, nothing entered here.
        </p>
        <div className="flex items-center gap-4">
          <Link href={`/financials/${projectId}/annual?fy=${fyEnd - 1}`} className="text-sm underline">
            &larr; FY{fyEnd - 1}
          </Link>
          <Link href={`/financials/${projectId}/annual?fy=${fyEnd + 1}`} className="text-sm underline">
            FY{fyEnd + 1} &rarr;
          </Link>
          <LinkButton href="/financials" variant="secondary">
            Back to Financials
          </LinkButton>
        </div>
      </div>

      <Card className="overflow-x-auto">
        <Table>
          <thead>
            <tr>
              <Th>Unit</Th>
              {months.map((m) => (
                <Th key={monthKey(m)}>{monthHeader(m)}</Th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            <tr>
              <Td className="font-medium">Rental income</Td>
              {months.map((m) => (
                <Td key={monthKey(m) + "income-header"} />
              ))}
            </tr>
            {units.map((u) => (
              <tr key={u.id}>
                <Td className="pl-6">{u.unitNumber}</Td>
                {monthKeys.map((key) => (
                  <Td key={key}>{money(income.get(u.id)?.get(key) ?? 0)}</Td>
                ))}
              </tr>
            ))}
            {filterFeeUnitIds.length > 0 && (
              <>
                <tr>
                  <Td className="pl-6 font-medium">Filter fees</Td>
                  {months.map((m) => (
                    <Td key={monthKey(m) + "filterfee"} />
                  ))}
                </tr>
                {filterFeeUnitIds.map((unitId) => (
                  <tr key={unitId}>
                    <Td className="pl-12">{filterFeeUnitLabel.get(unitId)}</Td>
                    {monthKeys.map((key) => (
                      <Td key={key}>{money(filterFee.get(unitId)?.get(key) ?? 0)}</Td>
                    ))}
                  </tr>
                ))}
              </>
            )}
            {wasteFeeUnitIds.length > 0 && (
              <>
                <tr>
                  <Td className="pl-6 font-medium">Waste/recycling contributions</Td>
                  {months.map((m) => (
                    <Td key={monthKey(m) + "wastefee"} />
                  ))}
                </tr>
                {wasteFeeUnitIds.map((unitId) => (
                  <tr key={unitId}>
                    <Td className="pl-12">{wasteFeeUnitLabel.get(unitId)}</Td>
                    {monthKeys.map((key) => (
                      <Td key={key}>{money(wasteFee.get(unitId)?.get(key) ?? 0)}</Td>
                    ))}
                  </tr>
                ))}
              </>
            )}
            {SUPPLEMENTAL_RENT_CATEGORIES.map((c) => {
              const byUnit = supplementalRentByCategory.get(c.key);
              const unitIds = byUnit ? [...byUnit.keys()] : [];
              if (unitIds.length === 0) return null;
              return (
                <Fragment key={c.key}>
                  <tr>
                    <Td className="pl-6 font-medium">{c.label}</Td>
                    {months.map((m) => (
                      <Td key={monthKey(m) + c.key} />
                    ))}
                  </tr>
                  {unitIds.map((unitId) => (
                    <tr key={unitId}>
                      <Td className="pl-12">{supplementalRentUnitLabel.get(unitId)}</Td>
                      {monthKeys.map((key) => (
                        <Td key={key}>{money(byUnit!.get(unitId)?.get(key) ?? 0)}</Td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
            {depositRetentionUnitIds.length > 0 && (
              <>
                <tr>
                  <Td className="pl-6 font-medium">Security deposit retained</Td>
                  {months.map((m) => (
                    <Td key={monthKey(m) + "depositretention"} />
                  ))}
                </tr>
                {depositRetentionUnitIds.map((unitId) => (
                  <tr key={unitId}>
                    <Td className="pl-12">{depositRetentionUnitLabel.get(unitId)}</Td>
                    {monthKeys.map((key) => (
                      <Td key={key}>{money(depositRetention.get(unitId)?.get(key) ?? 0)}</Td>
                    ))}
                  </tr>
                ))}
              </>
            )}
            <tr>
              <Td className="pl-6">Other income</Td>
              {monthKeys.map((key) => (
                <Td key={key}>{money(otherIncome.get(key) ?? 0)}</Td>
              ))}
            </tr>
            <tr className="border-t border-neutral-200 font-medium">
              <Td>Total income</Td>
              {totalIncomeByMonth.map((v, i) => (
                <Td key={monthKeys[i]}>{money(v)}</Td>
              ))}
            </tr>

            {EXPENSE_GROUPS.map((group) => (
              <Fragment key={group}>
                <tr>
                  <Td className="pt-4 font-medium">{group}</Td>
                  {months.map((m) => (
                    <Td key={monthKey(m) + group} />
                  ))}
                </tr>
                {group === "Operating" &&
                  FIXED_EXPENSE_CATEGORIES.map((c) => (
                    <tr key={c.key}>
                      <Td className="pl-6">{c.label}</Td>
                      {months.map((m) => (
                        <Td key={monthKey(m) + c.key}>{money(fixedExpenseAmount(fixedRates, c.key, m))}</Td>
                      ))}
                    </tr>
                  ))}
                {EXPENSE_CATEGORIES.filter((c) => c.group === group).map((c) => (
                  <tr key={c.key}>
                    <Td className="pl-6">{c.label}</Td>
                    {monthKeys.map((key) => (
                      <Td key={key}>{money(expense.get(c.key)?.get(key) ?? 0)}</Td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}

            {(utilityUnitIds.length > 0 || projectExpenseByCategory.has("utility")) && (
              <>
                <tr>
                  <Td className="pt-4 font-medium">Utility Contribution to Town</Td>
                  {months.map((m) => (
                    <Td key={monthKey(m) + "util"} />
                  ))}
                </tr>
                {projectExpenseByCategory.has("utility") && (
                  <tr>
                    <Td className="pl-6 text-neutral-500">Whole project</Td>
                    {monthKeys.map((key) => (
                      <Td key={key}>{money(projectExpenseByCategory.get("utility")?.get(key) ?? 0)}</Td>
                    ))}
                  </tr>
                )}
                {utilityUnitIds.map((unitId) => (
                  <tr key={unitId}>
                    <Td className="pl-6">{utilityUnitLabel.get(unitId)}</Td>
                    {monthKeys.map((key) => (
                      <Td key={key}>{money(utility.get(unitId)?.get(key) ?? 0)}</Td>
                    ))}
                  </tr>
                ))}
              </>
            )}

            {UNIT_EXPENSE_CATEGORIES.map((c) => {
              const byUnit = unitExpenseByCategory.get(c.key);
              const unitIds = byUnit ? [...byUnit.keys()] : [];
              const hasProjectRow = projectExpenseByCategory.has(c.key);
              if (unitIds.length === 0 && !hasProjectRow) return null;
              return (
                <Fragment key={c.key}>
                  <tr>
                    <Td className="pt-4 font-medium">{c.label}</Td>
                    {months.map((m) => (
                      <Td key={monthKey(m) + c.key} />
                    ))}
                  </tr>
                  {hasProjectRow && (
                    <tr>
                      <Td className="pl-6 text-neutral-500">Whole project</Td>
                      {monthKeys.map((key) => (
                        <Td key={key}>{money(projectExpenseByCategory.get(c.key)?.get(key) ?? 0)}</Td>
                      ))}
                    </tr>
                  )}
                  {unitIds.map((unitId) => (
                    <tr key={unitId}>
                      <Td className="pl-6">{unitExpenseUnitLabel.get(unitId)}</Td>
                      {monthKeys.map((key) => (
                        <Td key={key}>{money(byUnit!.get(unitId)?.get(key) ?? 0)}</Td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              );
            })}

            <tr className="border-t border-neutral-200 font-medium">
              <Td>Total expenses</Td>
              {totalExpenseByMonth.map((v, i) => (
                <Td key={monthKeys[i]}>{money(v)}</Td>
              ))}
            </tr>
            <tr className="border-t-2 border-neutral-300 font-semibold">
              <Td>Net income (loss)</Td>
              {netByMonth.map((v, i) => (
                <Td key={monthKeys[i]}>{money(v)}</Td>
              ))}
            </tr>

            <tr>
              <Td className="pt-4 font-medium">Receipt (Return) of Security Deposits</Td>
              {months.map((m) => (
                <Td key={monthKey(m) + "dep"} />
              ))}
            </tr>
            <tr>
              <Td className="pl-6">Received</Td>
              {monthKeys.map((key) => (
                <Td key={key}>{money(deposited.get("received")?.get(key) ?? 0)}</Td>
              ))}
            </tr>
            <tr>
              <Td className="pl-6">Returned</Td>
              {monthKeys.map((key) => (
                <Td key={key}>{money(deposited.get("returned")?.get(key) ?? 0)}</Td>
              ))}
            </tr>
          </tbody>
        </Table>
      </Card>
      <p className="text-xs text-neutral-500">
        <Badge tone="neutral">Note</Badge> Rental income is shown by unit, not by tenant — a unit
        that changed tenants mid-year shows one combined row for the whole fiscal year.
      </p>
    </div>
  );
}
