import { prisma } from "@/lib/prisma";
import { Card, Field, Input, Button, Table, Th, Td, Badge, LinkButton } from "@/components/ui";
import { requireOwnerPage } from "@/lib/require-owner";
import {
  monthStart,
  shiftMonth,
  formatMonth,
  totalExpense,
  totalFixedExpense,
  FIXED_EXPENSE_CATEGORIES,
} from "@/lib/finance";
import { upsertFinancialSettings, addFixedExpenseRate, deleteFixedExpenseRate } from "@/lib/actions/finance";
import Link from "next/link";

const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

export default async function FinancialsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; snapshotEdit?: string }>;
}) {
  await requireOwnerPage();

  const { month: monthParam, snapshotEdit } = await searchParams;
  const month = monthParam ? monthStart(new Date(monthParam)) : monthStart();
  const monthIso = month.toISOString();
  const prevMonthIso = shiftMonth(month, -1).toISOString();
  const nextMonthIso = shiftMonth(month, 1).toISOString();

  const trailingStart = shiftMonth(month, -11);
  const nextMonthStart = shiftMonth(month, 1);

  const [
    projects,
    paymentsThisMonth,
    expensesThisMonth,
    utilityThisMonth,
    filterFeesThisMonth,
    depositsThisMonth,
    trailingPayments,
    trailingExpenses,
    trailingUtility,
    trailingFilterFees,
    allSettings,
    allFixedExpenseRates,
  ] = await Promise.all([
    prisma.projectEntity.findMany({ orderBy: { displayOrder: "asc" } }),
    prisma.rentPayment.findMany({
      where: { period: month, paidDate: { not: null } },
      include: { lease: { include: { unit: true } } },
    }),
    prisma.monthlyExpense.findMany({ where: { month } }),
    prisma.utilityContribution.findMany({ where: { month }, include: { unit: true } }),
    prisma.filterFee.findMany({ where: { month }, include: { unit: true } }),
    // "Receipt (Return) of Security Deposits" — a cash-flow line the old
    // spreadsheet tracks separately from Net income, not folded into
    // Expenses above; auto-filled the same way Income is, straight from
    // the Trust ledger's own deposit records rather than typed in again.
    prisma.securityDeposit.findMany({
      where: {
        OR: [
          { dateReceived: { gte: month, lt: nextMonthStart } },
          { dateReturned: { gte: month, lt: nextMonthStart } },
        ],
      },
      include: { lease: { include: { unit: true, tenants: { include: { tenant: true } } } } },
    }),
    prisma.rentPayment.findMany({
      where: { period: { gte: trailingStart, lte: month }, paidDate: { not: null } },
    }),
    prisma.monthlyExpense.findMany({ where: { month: { gte: trailingStart, lte: month } } }),
    prisma.utilityContribution.findMany({ where: { month: { gte: trailingStart, lte: month } } }),
    prisma.filterFee.findMany({ where: { month: { gte: trailingStart, lte: month } } }),
    prisma.financialSettings.findMany(),
    // Fetched in full, not just this month/trailing window — the most
    // recent rate *at or before* a given month is what applies, so
    // computing that for any month needs every rate on file, not just
    // ones dated within the window being displayed.
    prisma.fixedExpenseRate.findMany(),
  ]);

  const settingsByProject = new Map(allSettings.map((s) => [s.projectEntityId, s]));

  const fixedRatesByProject = new Map<string, typeof allFixedExpenseRates>();
  for (const r of allFixedExpenseRates) {
    const list = fixedRatesByProject.get(r.projectEntityId) ?? [];
    list.push(r);
    fixedRatesByProject.set(r.projectEntityId, list);
  }

  const incomeByProject = new Map<string, number>();
  for (const p of paymentsThisMonth) {
    const key = p.lease.unit.projectEntityId;
    incomeByProject.set(key, (incomeByProject.get(key) ?? 0) + Number(p.amountPaid ?? p.amountDue));
  }

  const expenseByProject = new Map<string, (typeof expensesThisMonth)[number]>();
  for (const e of expensesThisMonth) expenseByProject.set(e.projectEntityId, e);

  const utilityByProject = new Map<string, number>();
  for (const u of utilityThisMonth) {
    const key = u.unit.projectEntityId;
    utilityByProject.set(key, (utilityByProject.get(key) ?? 0) + Number(u.amount));
  }

  const filterFeeByProject = new Map<string, number>();
  for (const f of filterFeesThisMonth) {
    const key = f.unit.projectEntityId;
    filterFeeByProject.set(key, (filterFeeByProject.get(key) ?? 0) + Number(f.amount));
  }

  const depositsByProject = new Map<
    string,
    { received: number; returned: number; entries: typeof depositsThisMonth }
  >();
  for (const d of depositsThisMonth) {
    const key = d.lease.unit.projectEntityId;
    const entry = depositsByProject.get(key) ?? { received: 0, returned: 0, entries: [] };
    if (d.dateReceived >= month && d.dateReceived < nextMonthStart) entry.received += Number(d.amount);
    if (d.dateReturned && d.dateReturned >= month && d.dateReturned < nextMonthStart) {
      entry.returned += Number(d.amount);
    }
    entry.entries.push(d);
    depositsByProject.set(key, entry);
  }

  const rows = projects.map((project) => {
    const expenseRow = expenseByProject.get(project.id);
    const income =
      (incomeByProject.get(project.id) ?? 0) +
      (filterFeeByProject.get(project.id) ?? 0) +
      Number(expenseRow?.otherIncome ?? 0);
    const fixedExpense = totalFixedExpense(fixedRatesByProject.get(project.id) ?? [], month);
    const expenses = totalExpense(expenseRow) + (utilityByProject.get(project.id) ?? 0) + fixedExpense;
    const deposits = depositsByProject.get(project.id) ?? { received: 0, returned: 0, entries: [] };
    return { project, income, expenses, net: income - expenses, deposits };
  });

  const totalIncome = rows.reduce((s, r) => s + r.income, 0);
  const totalExpenses = rows.reduce((s, r) => s + r.expenses, 0);
  const totalNet = totalIncome - totalExpenses;

  const trailingMonths = Array.from({ length: 12 }, (_, i) => shiftMonth(trailingStart, i));
  const trailingFixedExpenseTotal = projects.reduce((sum, project) => {
    const rates = fixedRatesByProject.get(project.id) ?? [];
    return sum + trailingMonths.reduce((s, m) => s + totalFixedExpense(rates, m), 0);
  }, 0);

  const trailingIncome =
    trailingPayments.reduce((s, p) => s + Number(p.amountPaid ?? p.amountDue), 0) +
    trailingExpenses.reduce((s, e) => s + Number(e.otherIncome), 0) +
    trailingFilterFees.reduce((s, f) => s + Number(f.amount), 0);
  const trailingExpensesTotal =
    trailingExpenses.reduce((s, e) => s + totalExpense(e), 0) +
    trailingUtility.reduce((s, u) => s + Number(u.amount), 0) +
    trailingFixedExpenseTotal;
  const trailingNet = trailingIncome - trailingExpensesTotal;

  const editingSnapshotProject = snapshotEdit ? projects.find((p) => p.id === snapshotEdit) : undefined;
  const editingSettings = editingSnapshotProject
    ? settingsByProject.get(editingSnapshotProject.id)
    : undefined;

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold text-neutral-900">Financials</h1>
          <Badge tone="amber">Owner only</Badge>
        </div>
        <p className="mt-1 max-w-2xl text-sm text-neutral-500">
          Rental income and Filter fees below are pulled straight from Rent — nothing to type in
          there. Other income (anything else that isn&apos;t rent), expenses, and Utility
          Contribution to Town are entered once a month, per project, and Net income is computed
          for you.
        </p>
      </div>

      <div className="flex items-center justify-center gap-4">
        <Link href={`/financials?month=${prevMonthIso}`} className="text-sm text-neutral-600 underline">
          &larr; Previous
        </Link>
        <p className="text-sm font-medium text-neutral-900">{formatMonth(month)}</p>
        <Link href={`/financials?month=${nextMonthIso}`} className="text-sm text-neutral-600 underline">
          Next &rarr;
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-t-4 border-t-brand">
          <p className="text-2xl font-semibold text-neutral-900">{money(totalIncome)}</p>
          <p className="mt-1 text-sm text-neutral-500">Income — {formatMonth(month)}</p>
        </Card>
        <Card className="border-t-4 border-t-brand">
          <p className="text-2xl font-semibold text-neutral-900">{money(totalExpenses)}</p>
          <p className="mt-1 text-sm text-neutral-500">Expenses — {formatMonth(month)}</p>
        </Card>
        <Card className="border-t-4 border-t-brand">
          <p className="text-2xl font-semibold text-neutral-900">{money(totalNet)}</p>
          <p className="mt-1 text-sm text-neutral-500">Net income — {formatMonth(month)}</p>
        </Card>
        <Card className="border-t-4 border-t-brand">
          <p className="text-2xl font-semibold text-neutral-900">{money(trailingNet)}</p>
          <p className="mt-1 text-sm text-neutral-500">
            Net income — trailing 12 mo. ending {formatMonth(month)}
          </p>
        </Card>
      </div>

      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-neutral-900">By project — {formatMonth(month)}</h2>
          <span className="text-xs text-green-700">
            Income = Rent + Filter fees (auto-filled) + Other income. Expenses include Mortgage,
            Property tax, and Insurance (fixed, auto-filled — set on the Portfolio snapshot).
          </span>
        </div>
        <p className="mb-3 text-sm text-neutral-500">
          Click a project name for its Annual report, or an Income/Expenses/Security deposits
          amount to see or change the detail behind it.
        </p>
        <Table>
          <thead>
            <tr>
              <Th>Project</Th>
              <Th>Income</Th>
              <Th>Expenses</Th>
              <Th>Net income</Th>
              <Th>Security deposits</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((r) => (
              <tr key={r.project.id} className="hover:bg-neutral-50">
                <Td>
                  <Link href={`/financials/${r.project.id}/annual`} className="underline">
                    {r.project.internalName}
                  </Link>
                </Td>
                <Td>
                  <Link href={`/rent/${r.project.id}?month=${monthIso}`} className="underline">
                    {money(r.income)}
                  </Link>
                </Td>
                <Td>
                  <Link href={`/financials/${r.project.id}/edit?month=${monthIso}`} className="underline">
                    {money(r.expenses)}
                  </Link>
                </Td>
                <Td>
                  <span className="font-medium">{money(r.net)}</span>
                </Td>
                <Td>
                  <Link
                    href={`/financials/${r.project.id}/deposits?month=${monthIso}`}
                    className="underline"
                  >
                    {money(r.deposits.received - r.deposits.returned)}
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-neutral-200 bg-neutral-50 font-medium">
              <Td>Total</Td>
              <Td>{money(totalIncome)}</Td>
              <Td>{money(totalExpenses)}</Td>
              <Td>{money(totalNet)}</Td>
              <Td>
                {money(
                  rows.reduce((s, r) => s + r.deposits.received - r.deposits.returned, 0),
                )}
              </Td>
            </tr>
          </tfoot>
        </Table>
      </div>

      <div>
        <h2 className="mb-1 text-sm font-semibold text-neutral-900">Portfolio snapshot</h2>
        <p className="mb-3 text-sm text-neutral-500">
          Changes rarely — update by hand when a value changes, not part of the monthly routine.
          One snapshot per project, not one combined portfolio-wide figure. Assumed equity isn&apos;t
          entered directly — it&apos;s Market value minus Loan value, calculated automatically.
        </p>
        <Table>
          <thead>
            <tr>
              <Th>Project</Th>
              <Th>City assessment</Th>
              <Th>Market value</Th>
              <Th>Loan value</Th>
              <Th>Assumed equity</Th>
              <Th>Loan rate</Th>
              <Th></Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {projects.map((project) => {
              const s = settingsByProject.get(project.id);
              const assumedEquity =
                s?.estimatedMarketValue != null && s?.loanBalance != null
                  ? Number(s.estimatedMarketValue) - Number(s.loanBalance)
                  : null;
              return (
                <tr key={project.id} className="hover:bg-neutral-50">
                  <Td>{project.internalName}</Td>
                  <Td>{s?.totalCityAssessment ? money(Number(s.totalCityAssessment)) : "—"}</Td>
                  <Td>{s?.estimatedMarketValue ? money(Number(s.estimatedMarketValue)) : "—"}</Td>
                  <Td>{s?.loanBalance ? money(Number(s.loanBalance)) : "—"}</Td>
                  <Td>{assumedEquity != null ? money(assumedEquity) : "—"}</Td>
                  <Td>{s?.avgLoanInterestRate ? `${s.avgLoanInterestRate}%` : "—"}</Td>
                  <Td>
                    <Link
                      href={`/financials?month=${monthIso}&snapshotEdit=${project.id}`}
                      className="text-sm text-neutral-600 underline"
                    >
                      Edit snapshot
                    </Link>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </div>

      {editingSnapshotProject && (
        <div>
          <h2 className="mb-1 text-sm font-semibold text-neutral-900">
            Edit portfolio snapshot — {editingSnapshotProject.internalName}
          </h2>
          <Card>
            <form
              action={upsertFinancialSettings.bind(null, editingSnapshotProject.id)}
              className="grid grid-cols-1 gap-4 sm:grid-cols-3"
            >
              <Field label="Total city assessment" htmlFor="totalCityAssessment">
                <Input
                  id="totalCityAssessment"
                  name="totalCityAssessment"
                  type="number"
                  step="0.01"
                  defaultValue={
                    editingSettings?.totalCityAssessment ? String(editingSettings.totalCityAssessment) : ""
                  }
                />
              </Field>
              <Field label="Estimated market value" htmlFor="estimatedMarketValue">
                <Input
                  id="estimatedMarketValue"
                  name="estimatedMarketValue"
                  type="number"
                  step="0.01"
                  defaultValue={
                    editingSettings?.estimatedMarketValue ? String(editingSettings.estimatedMarketValue) : ""
                  }
                />
              </Field>
              <Field label="Loan value" htmlFor="loanBalance" hint="Current loan balance">
                <Input
                  id="loanBalance"
                  name="loanBalance"
                  type="number"
                  step="0.01"
                  defaultValue={
                    editingSettings?.loanBalance ? String(editingSettings.loanBalance) : ""
                  }
                />
              </Field>
              <Field label="Avg. loan interest rate (%)" htmlFor="avgLoanInterestRate">
                <Input
                  id="avgLoanInterestRate"
                  name="avgLoanInterestRate"
                  type="number"
                  step="0.0001"
                  defaultValue={
                    editingSettings?.avgLoanInterestRate ? String(editingSettings.avgLoanInterestRate) : ""
                  }
                />
              </Field>
              <div className="flex gap-2 pt-2 sm:col-span-3">
                <Button type="submit">Save</Button>
                <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
                  Cancel
                </LinkButton>
              </div>
            </form>
          </Card>

          <h3 className="mb-1 mt-6 text-sm font-semibold text-neutral-900">
            Fixed monthly expenses — {editingSnapshotProject.internalName}
          </h3>
          <p className="mb-3 text-sm text-neutral-500">
            Mortgage, property tax, and insurance, set here instead of re-entered every rent cycle
            — every month automatically uses the most recent amount below at or before it. Add a
            new amount (with the month it starts applying) when one of these actually changes —
            e.g. a refinance or a tax reassessment — rather than editing the old one, so past
            months keep using the old amount.
          </p>
          <Card>
            <div className="space-y-6">
              {FIXED_EXPENSE_CATEGORIES.map((c) => {
                const rates = (fixedRatesByProject.get(editingSnapshotProject.id) ?? [])
                  .filter((r) => r.category === c.key)
                  .sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime());
                return (
                  <div key={c.key}>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                      {c.label}
                    </h4>
                    {rates.length > 0 ? (
                      <ul className="mb-3 space-y-1 text-sm text-neutral-700">
                        {rates.map((r) => (
                          <li key={r.id} className="flex items-center gap-3">
                            <span>
                              {money(Number(r.amount))} starting {formatMonth(r.effectiveFrom)}
                            </span>
                            <form
                              action={deleteFixedExpenseRate.bind(
                                null,
                                editingSnapshotProject.id,
                                monthIso,
                                r.id,
                              )}
                            >
                              <button type="submit" className="text-xs text-neutral-500 underline">
                                Remove
                              </button>
                            </form>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mb-3 text-sm text-neutral-500">Not set yet — add one below.</p>
                    )}
                    <form
                      action={addFixedExpenseRate.bind(null, editingSnapshotProject.id, monthIso)}
                      className="flex flex-wrap items-end gap-3"
                    >
                      <input type="hidden" name="category" value={c.key} />
                      <Field label="Amount" htmlFor={`amount-${c.key}`}>
                        <Input
                          id={`amount-${c.key}`}
                          name="amount"
                          type="number"
                          step="0.01"
                          min={0}
                          required
                        />
                      </Field>
                      <Field label="Starting month" htmlFor={`effectiveFrom-${c.key}`}>
                        <Input
                          id={`effectiveFrom-${c.key}`}
                          name="effectiveFrom"
                          type="month"
                          required
                        />
                      </Field>
                      <Button type="submit" variant="secondary">
                        Add
                      </Button>
                    </form>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
