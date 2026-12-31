import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { Card, Field, Input, Table, Th, Td, PageHeader, LinkButton } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { requireOwnerPage } from "@/lib/require-owner";
import { isLeaseActiveOn } from "@/lib/rent-reminders";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_GROUPS,
  FIXED_EXPENSE_CATEGORIES,
  UNIT_EXPENSE_CATEGORIES,
  VARIABLE_EXPENSE_CATEGORIES,
  fixedExpenseAmount,
  monthStart,
  shiftMonth,
  formatMonth,
} from "@/lib/finance";
import { upsertMonthlyExpense, upsertUnitVariableExpenses } from "@/lib/actions/finance";
import Link from "next/link";

const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

// One project, one month — reached by clicking an Expenses amount on the
// main Financials page's "By project" table. Same pattern as the Annual
// report: its own page with a "Back to Financials" button, not an inline
// panel on the summary page.
export default async function EditFinancialsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  await requireOwnerPage();

  const { projectId } = await params;
  const { month: monthParam } = await searchParams;
  const month = monthParam ? monthStart(new Date(monthParam)) : monthStart();
  const monthIso = month.toISOString();
  // Same reference moment ensureCurrentPeriodPayments and the Rent tab use
  // for "active as of this month" — noon UTC on the 1st, safely inside the
  // target calendar month in every timezone.
  const asOf = new Date(month.getTime() + 12 * 60 * 60 * 1000);

  const project = await prisma.projectEntity.findUnique({ where: { id: projectId } });
  if (!project) notFound();

  const [editingExpense, units, leases, fixedRates] = await Promise.all([
    prisma.monthlyExpense.findUnique({
      where: { projectEntityId_month: { projectEntityId: projectId, month } },
    }),
    prisma.unit.findMany({
      where: { projectEntityId: projectId },
      orderBy: { unitNumber: "asc" },
    }),
    prisma.lease.findMany({
      where: { unit: { projectEntityId: projectId } },
      orderBy: { startDate: "desc" },
      include: { tenants: { include: { tenant: true } } },
    }),
    prisma.fixedExpenseRate.findMany({ where: { projectEntityId: projectId } }),
  ]);

  // A starting number for Maintenance, pulled from this project's own
  // resolved ticket costs for the month — still just a suggestion the
  // default value, not a locked field; the real total might include work
  // that never became a ticket.
  let suggestedMaintenance: number | null = null;
  if (!editingExpense) {
    const tickets = await prisma.maintenanceTicket.findMany({
      where: {
        unit: { projectEntityId: projectId },
        resolvedAt: { gte: month, lt: shiftMonth(month, 1) },
      },
    });
    suggestedMaintenance = tickets.reduce((s, t) => s + Number(t.cost ?? 0), 0);
  }

  const leasesByUnit = new Map<string, typeof leases>();
  for (const l of leases) {
    const list = leasesByUnit.get(l.unitId) ?? [];
    list.push(l);
    leasesByUnit.set(l.unitId, list);
  }

  const [contributions, unitExpenses, projectExpenses] = await Promise.all([
    prisma.utilityContribution.findMany({
      where: { month, unitId: { in: units.map((u) => u.id) } },
    }),
    prisma.unitExpense.findMany({
      where: { month, unitId: { in: units.map((u) => u.id) } },
    }),
    prisma.projectVariableExpense.findMany({
      where: { month, projectEntityId: projectId },
    }),
  ]);
  const utilityByUnit = new Map(contributions.map((c) => [c.unitId, Number(c.amount)]));
  const unitExpenseByUnitAndCategory = new Map<string, number>();
  for (const e of unitExpenses) {
    unitExpenseByUnitAndCategory.set(`${e.unitId}:${e.category}`, Number(e.amount));
  }
  const projectExpenseByCategory = new Map(projectExpenses.map((e) => [e.category, Number(e.amount)]));

  const rows = units.map((unit) => {
    const unitLeases = leasesByUnit.get(unit.id) ?? [];
    const activeLease = unitLeases.find((l) => isLeaseActiveOn(l, asOf));
    const lease = activeLease ?? unitLeases[0];
    return { unit, lease, leaseExpired: !activeLease && Boolean(lease) };
  });

  return (
    <div className="space-y-6">
      <PageHeader title={`Edit income & expenses — ${project.internalName}`} />
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            href={`/financials/${projectId}/edit?month=${shiftMonth(month, -1).toISOString()}`}
            className="text-sm underline"
          >
            &larr; Previous
          </Link>
          <p className="text-sm font-medium text-neutral-900">{formatMonth(month)}</p>
          <Link
            href={`/financials/${projectId}/edit?month=${shiftMonth(month, 1).toISOString()}`}
            className="text-sm underline"
          >
            Next &rarr;
          </Link>
        </div>
        <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
          Back to Financials
        </LinkButton>
      </div>

      <Card className="bg-neutral-50">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Fixed expenses — {formatMonth(month)}
          </h3>
          <Link
            href={`/financials?month=${monthIso}&snapshotEdit=${projectId}`}
            className="text-xs text-neutral-500 underline"
          >
            Manage on Portfolio snapshot
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {FIXED_EXPENSE_CATEGORIES.map((c) => (
            <div key={c.key}>
              <p className="text-lg font-semibold text-neutral-900">
                {money(fixedExpenseAmount(fixedRates, c.key, month))}
              </p>
              <p className="text-xs text-neutral-500">{c.label}</p>
            </div>
          ))}
        </div>
      </Card>

      <div>
        <h3 className="mb-1 text-sm font-semibold text-neutral-900">
          Variable expenses, by unit — {project.internalName}, {formatMonth(month)}
        </h3>
        <p className="mb-3 text-sm text-neutral-500">
          Only fill in a unit that actually had a charge this month; leave the rest blank.
        </p>
        <Card className="overflow-x-auto">
          <form action={upsertUnitVariableExpenses.bind(null, projectId, monthIso)}>
            <Table>
              <thead>
                <tr>
                  <Th>Unit</Th>
                  <Th>Tenant(s)</Th>
                  <Th>Utility Contribution to Town</Th>
                  {UNIT_EXPENSE_CATEGORIES.map((c) => (
                    <Th key={c.key}>{c.label}</Th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                <tr className="bg-neutral-50">
                  <Td colSpan={2} className="font-medium text-neutral-900">
                    Whole project
                    <span className="ml-1 font-normal text-neutral-400">(not billed to any one unit)</span>
                  </Td>
                  {VARIABLE_EXPENSE_CATEGORIES.map((c) => (
                    <Td key={c.key}>
                      <Input
                        name={`project-${c.key}`}
                        type="number"
                        step="0.01"
                        min={0}
                        defaultValue={
                          projectExpenseByCategory.get(c.key)
                            ? String(projectExpenseByCategory.get(c.key))
                            : ""
                        }
                      />
                    </Td>
                  ))}
                </tr>
                {rows.map((r) => (
                  <tr key={r.unit.id}>
                    <Td>
                      {r.lease ? (
                        <Link href={`/leases/${r.lease.id}`} className="underline">
                          {r.unit.unitNumber}
                        </Link>
                      ) : (
                        <Link href={`/units/${r.unit.id}`} className="underline">
                          {r.unit.unitNumber}
                        </Link>
                      )}
                    </Td>
                    <Td>
                      {r.lease?.tenants.map((t) => t.tenant.name).join(", ") || "—"}
                      {r.leaseExpired && <span className="text-neutral-400"> (lease expired)</span>}
                    </Td>
                    <Td>
                      <Input
                        name={`utility-${r.unit.id}`}
                        type="number"
                        step="0.01"
                        min={0}
                        defaultValue={
                          utilityByUnit.get(r.unit.id) ? String(utilityByUnit.get(r.unit.id)) : ""
                        }
                      />
                    </Td>
                    {UNIT_EXPENSE_CATEGORIES.map((c) => (
                      <Td key={c.key}>
                        <Input
                          name={`${c.key}-${r.unit.id}`}
                          type="number"
                          step="0.01"
                          min={0}
                          defaultValue={
                            unitExpenseByUnitAndCategory.get(`${r.unit.id}:${c.key}`)
                              ? String(unitExpenseByUnitAndCategory.get(`${r.unit.id}:${c.key}`))
                              : ""
                          }
                        />
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="mt-4 flex gap-2 p-4 pt-0">
              <SubmitButton>Save</SubmitButton>
              <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
                Cancel
              </LinkButton>
            </div>
          </form>
        </Card>
      </div>

      <div>
        <h3 className="mb-1 text-sm font-semibold text-neutral-900">
          Other income &amp; general portfolio expense — {project.internalName}, {formatMonth(month)}
        </h3>
        <p className="mb-3 text-sm text-neutral-500">
          Same categories as the old spreadsheet, one project and month at a time.
        </p>
        <Card>
          <form action={upsertMonthlyExpense.bind(null, projectId, monthIso)} className="space-y-6">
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
              <SubmitButton>Save</SubmitButton>
              <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
                Cancel
              </LinkButton>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
