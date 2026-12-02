import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { Card, Field, Input, Button, PageHeader, LinkButton } from "@/components/ui";
import { requireOwnerPage } from "@/lib/require-owner";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_GROUPS,
  FIXED_EXPENSE_CATEGORIES,
  fixedExpenseAmount,
  monthStart,
  shiftMonth,
  formatMonth,
} from "@/lib/finance";
import { upsertMonthlyExpense, upsertUtilityContributions } from "@/lib/actions/finance";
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

  const project = await prisma.projectEntity.findUnique({ where: { id: projectId } });
  if (!project) notFound();

  const [editingExpense, editingProjectUnits] = await Promise.all([
    prisma.monthlyExpense.findUnique({
      where: { projectEntityId_month: { projectEntityId: projectId, month } },
    }),
    prisma.unit.findMany({
      where: { projectEntityId: projectId },
      orderBy: { unitNumber: "asc" },
      select: { id: true, unitNumber: true },
    }),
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

  const contributions = await prisma.utilityContribution.findMany({
    where: { month, unitId: { in: editingProjectUnits.map((u) => u.id) } },
  });
  const utilityByUnit = new Map(contributions.map((c) => [c.unitId, Number(c.amount)]));

  const fixedRates = await prisma.fixedExpenseRate.findMany({ where: { projectEntityId: projectId } });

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
        <p className="text-sm text-neutral-600">
          Fixed, for {formatMonth(month)} — set on the{" "}
          <Link href={`/financials?month=${monthIso}&snapshotEdit=${projectId}`} className="underline">
            Portfolio snapshot
          </Link>
          , not here:{" "}
          {FIXED_EXPENSE_CATEGORIES.map((c, i) => (
            <span key={c.key}>
              {i > 0 && ", "}
              {c.label} {money(fixedExpenseAmount(fixedRates, c.key, month))}
            </span>
          ))}
          .
        </p>
      </Card>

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
            <Button type="submit">Save</Button>
            <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
              Cancel
            </LinkButton>
          </div>
        </form>
      </Card>

      <h3 className="mb-1 mt-6 text-sm font-semibold text-neutral-900">
        Utility Contribution to Town — {project.internalName}, {formatMonth(month)}
      </h3>
      <p className="mb-3 text-sm text-neutral-500">
        Per unit, unlike every category above — only fill in a unit that actually had a
        contribution billed back this month; leave the rest blank.
      </p>
      <Card>
        <form action={upsertUtilityContributions.bind(null, projectId, monthIso)} className="space-y-4">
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
  );
}
