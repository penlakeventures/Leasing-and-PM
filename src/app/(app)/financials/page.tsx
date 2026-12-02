import { prisma } from "@/lib/prisma";
import { Card, Field, Input, Button, Table, Th, Td, Badge, LinkButton } from "@/components/ui";
import { requireOwnerPage } from "@/lib/require-owner";
import { EXPENSE_CATEGORIES, EXPENSE_GROUPS, monthStart, shiftMonth, formatMonth, totalExpense } from "@/lib/finance";
import { upsertMonthlyExpense, upsertUtilityContributions, upsertFinancialSettings } from "@/lib/actions/finance";
import Link from "next/link";

const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

export default async function FinancialsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; edit?: string; snapshotEdit?: string; depositsView?: string }>;
}) {
  await requireOwnerPage();

  const { month: monthParam, edit, snapshotEdit, depositsView } = await searchParams;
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
  ]);

  const settingsByProject = new Map(allSettings.map((s) => [s.projectEntityId, s]));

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
    const expenses = totalExpense(expenseRow) + (utilityByProject.get(project.id) ?? 0);
    const deposits = depositsByProject.get(project.id) ?? { received: 0, returned: 0, entries: [] };
    return { project, income, expenses, net: income - expenses, deposits };
  });

  const totalIncome = rows.reduce((s, r) => s + r.income, 0);
  const totalExpenses = rows.reduce((s, r) => s + r.expenses, 0);
  const totalNet = totalIncome - totalExpenses;

  const trailingIncome =
    trailingPayments.reduce((s, p) => s + Number(p.amountPaid ?? p.amountDue), 0) +
    trailingExpenses.reduce((s, e) => s + Number(e.otherIncome), 0) +
    trailingFilterFees.reduce((s, f) => s + Number(f.amount), 0);
  const trailingExpensesTotal =
    trailingExpenses.reduce((s, e) => s + totalExpense(e), 0) +
    trailingUtility.reduce((s, u) => s + Number(u.amount), 0);
  const trailingNet = trailingIncome - trailingExpensesTotal;

  const depositsViewProject = depositsView ? projects.find((p) => p.id === depositsView) : undefined;
  const depositsViewRow = depositsViewProject
    ? (depositsByProject.get(depositsViewProject.id) ?? { received: 0, returned: 0, entries: [] })
    : undefined;

  const editingProject = edit ? projects.find((p) => p.id === edit) : undefined;
  const editingExpense = editingProject ? expenseByProject.get(editingProject.id) : undefined;

  const editingSnapshotProject = snapshotEdit ? projects.find((p) => p.id === snapshotEdit) : undefined;
  const editingSettings = editingSnapshotProject
    ? settingsByProject.get(editingSnapshotProject.id)
    : undefined;

  // A starting number for Maintenance, pulled from this project's own
  // resolved ticket costs for the month — still just a suggestion the
  // default value, not a locked field; the real total might include work
  // that never became a ticket.
  let suggestedMaintenance: number | null = null;
  if (editingProject && !editingExpense) {
    const tickets = await prisma.maintenanceTicket.findMany({
      where: {
        unit: { projectEntityId: editingProject.id },
        resolvedAt: { gte: month, lt: shiftMonth(month, 1) },
      },
    });
    suggestedMaintenance = tickets.reduce((s, t) => s + Number(t.cost ?? 0), 0);
  }

  // Every unit in the project being edited, each with whatever utility
  // contribution is already on file for this month (if any) — the
  // per-unit sub-form below this project's expense categories.
  let editingProjectUnits: { id: string; unitNumber: string }[] = [];
  let utilityByUnit = new Map<string, number>();
  if (editingProject) {
    editingProjectUnits = await prisma.unit.findMany({
      where: { projectEntityId: editingProject.id },
      orderBy: { unitNumber: "asc" },
      select: { id: true, unitNumber: true },
    });
    const contributions = await prisma.utilityContribution.findMany({
      where: { month, unitId: { in: editingProjectUnits.map((u) => u.id) } },
    });
    utilityByUnit = new Map(contributions.map((c) => [c.unitId, Number(c.amount)]));
  }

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
            Income = Rent + Filter fees (auto-filled) + Other income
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
                  <Link href={`/financials?month=${monthIso}&edit=${r.project.id}`} className="underline">
                    {money(r.expenses)}
                  </Link>
                </Td>
                <Td>
                  <span className="font-medium">{money(r.net)}</span>
                </Td>
                <Td>
                  <Link
                    href={`/financials?month=${monthIso}&depositsView=${r.project.id}`}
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

      {depositsViewProject && depositsViewRow && (
        <div>
          <div className="mb-1 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-neutral-900">
              Security deposits — {depositsViewProject.internalName}, {formatMonth(month)}
            </h2>
            <span className="text-xs text-green-700">Auto-filled from the Trust ledger</span>
          </div>
          <p className="mb-3 text-sm text-neutral-500">
            Read-only — a cash-flow line, same as the old spreadsheet, kept separate from Net
            income above. Deposits themselves are only ever edited from each lease&apos;s own page.
          </p>
          <Card>
            <p className="mb-3 text-sm">
              Received this month: <span className="font-medium">{money(depositsViewRow.received)}</span>
              {" · "}
              Returned this month: <span className="font-medium">{money(depositsViewRow.returned)}</span>
            </p>
            {depositsViewRow.entries.length > 0 ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Tenant(s)</Th>
                    <Th>Unit</Th>
                    <Th>Amount</Th>
                    <Th>Received</Th>
                    <Th>Returned</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {depositsViewRow.entries.map((d) => (
                    <tr key={d.id}>
                      <Td>
                        <Link href={`/leases/${d.leaseId}`} className="underline">
                          {d.lease.tenants.map((t) => t.tenant.name).join(", ") || "—"}
                        </Link>
                      </Td>
                      <Td>{d.lease.unit.unitNumber}</Td>
                      <Td>{money(Number(d.amount))}</Td>
                      <Td>
                        {d.dateReceived >= month && d.dateReceived < nextMonthStart
                          ? d.dateReceived.toLocaleDateString()
                          : "—"}
                      </Td>
                      <Td>
                        {d.dateReturned && d.dateReturned >= month && d.dateReturned < nextMonthStart
                          ? d.dateReturned.toLocaleDateString()
                          : "—"}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="text-sm text-neutral-500">No deposit activity this month.</p>
            )}
            <div className="mt-4">
              <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
                Close
              </LinkButton>
            </div>
          </Card>
        </div>
      )}

      {editingProject && (
        <div>
          <h2 className="mb-1 text-sm font-semibold text-neutral-900">
            Edit income &amp; expenses — {editingProject.internalName}, {formatMonth(month)}
          </h2>
          <p className="mb-3 text-sm text-neutral-500">
            Same categories as the old spreadsheet, one project and month at a time.
          </p>
          <Card>
            <form action={upsertMonthlyExpense.bind(null, editingProject.id, monthIso)} className="space-y-6">
              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  Other income
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <Field
                    label="Other income"
                    htmlFor="otherIncome"
                    hint="Anything that isn't rent or a filter fee — those are entered on the Rent tab, not here."
                  >
                    <Input
                      id="otherIncome"
                      name="otherIncome"
                      type="number"
                      step="0.01"
                      defaultValue={editingExpense ? String(editingExpense.otherIncome) : ""}
                    />
                  </Field>
                </div>
              </div>
              {EXPENSE_GROUPS.map((group) => (
                <div key={group}>
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                    {group}
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {EXPENSE_CATEGORIES.filter((c) => c.group === group).map((c) => (
                      <Field
                        key={c.key}
                        label={c.label}
                        htmlFor={c.key}
                        hint={
                          c.key === "maintenance" && suggestedMaintenance
                            ? `Suggested from resolved tickets: ${money(suggestedMaintenance)}`
                            : undefined
                        }
                      >
                        <Input
                          id={c.key}
                          name={c.key}
                          type="number"
                          step="0.01"
                          defaultValue={
                            editingExpense
                              ? String(editingExpense[c.key])
                              : c.key === "maintenance" && suggestedMaintenance
                                ? String(suggestedMaintenance)
                                : ""
                          }
                        />
                      </Field>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex gap-2 pt-2">
                <Button type="submit">Save</Button>
                <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
                  Cancel
                </LinkButton>
              </div>
            </form>
          </Card>

          <h3 className="mb-1 mt-6 text-sm font-semibold text-neutral-900">
            Utility Contribution to Town — {editingProject.internalName}, {formatMonth(month)}
          </h3>
          <p className="mb-3 text-sm text-neutral-500">
            Per unit, unlike every category above — only fill in a unit that actually had a
            contribution billed back this month; leave the rest blank.
          </p>
          <Card>
            <form
              action={upsertUtilityContributions.bind(null, editingProject.id, monthIso)}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {editingProjectUnits.map((u) => (
                  <Field key={u.id} label={u.unitNumber} htmlFor={`unit-${u.id}`}>
                    <Input
                      id={`unit-${u.id}`}
                      name={`unit-${u.id}`}
                      type="number"
                      step="0.01"
                      min={0}
                      defaultValue={utilityByUnit.get(u.id) ? String(utilityByUnit.get(u.id)) : ""}
                    />
                  </Field>
                ))}
              </div>
              <div className="flex gap-2 pt-2">
                <Button type="submit">Save</Button>
                <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
                  Cancel
                </LinkButton>
              </div>
            </form>
          </Card>
        </div>
      )}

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
        </div>
      )}
    </div>
  );
}
