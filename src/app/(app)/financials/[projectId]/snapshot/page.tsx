import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { Card, Field, Input, PageHeader, LinkButton, SavedBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { SubmitLink } from "@/components/submit-link";
import { requireOwnerPage } from "@/lib/require-owner";
import { FIXED_EXPENSE_CATEGORIES, monthStart, formatMonth } from "@/lib/finance";
import {
  upsertFinancialSettings,
  addFixedExpenseRate,
  deleteFixedExpenseRate,
} from "@/lib/actions/finance";

const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

// One project — reached by clicking "Edit snapshot" on the Portfolio
// snapshot table. Same pattern as the Annual report and the other
// Financials sub-pages: its own page with a "Back to Financials"
// button, not an inline panel on the summary page.
export default async function SnapshotPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ month?: string; saved?: string; savedCategory?: string }>;
}) {
  await requireOwnerPage();

  const { projectId } = await params;
  const { month: monthParam, saved, savedCategory } = await searchParams;
  const month = monthParam ? monthStart(new Date(monthParam)) : monthStart();
  const monthIso = month.toISOString();

  const project = await prisma.projectEntity.findUnique({ where: { id: projectId } });
  if (!project) notFound();

  const [settings, fixedRates] = await Promise.all([
    prisma.financialSettings.findUnique({ where: { projectEntityId: projectId } }),
    prisma.fixedExpenseRate.findMany({ where: { projectEntityId: projectId } }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title={`Portfolio snapshot — ${project.internalName}`} />
      <div className="flex items-center justify-between">
        <p className="text-sm text-neutral-500">
          Changes rarely — update by hand when a value changes, not part of the monthly routine.
        </p>
        <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
          Back to Financials
        </LinkButton>
      </div>

      <Card>
        <form
          action={upsertFinancialSettings.bind(null, projectId, monthIso)}
          className="grid grid-cols-1 gap-4 sm:grid-cols-3"
        >
          <Field label="Total city assessment" htmlFor="totalCityAssessment">
            <Input
              id="totalCityAssessment"
              name="totalCityAssessment"
              type="number"
              step="0.01"
              defaultValue={settings?.totalCityAssessment ? String(settings.totalCityAssessment) : ""}
            />
          </Field>
          <Field label="Estimated market value" htmlFor="estimatedMarketValue">
            <Input
              id="estimatedMarketValue"
              name="estimatedMarketValue"
              type="number"
              step="0.01"
              defaultValue={settings?.estimatedMarketValue ? String(settings.estimatedMarketValue) : ""}
            />
          </Field>
          <Field label="Loan value" htmlFor="loanBalance" hint="Current loan balance">
            <Input
              id="loanBalance"
              name="loanBalance"
              type="number"
              step="0.01"
              defaultValue={settings?.loanBalance ? String(settings.loanBalance) : ""}
            />
          </Field>
          <Field label="Avg. loan interest rate (%)" htmlFor="avgLoanInterestRate">
            <Input
              id="avgLoanInterestRate"
              name="avgLoanInterestRate"
              type="number"
              step="0.0001"
              defaultValue={settings?.avgLoanInterestRate ? String(settings.avgLoanInterestRate) : ""}
            />
          </Field>
          <div className="flex gap-2 pt-2 sm:col-span-3">
            <SubmitButton>Save</SubmitButton>
            <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
              Cancel
            </LinkButton>
          </div>
        </form>
      </Card>

      <h3 className="mb-1 mt-6 text-sm font-semibold text-neutral-900">
        Fixed monthly expenses — {project.internalName}
      </h3>
      <p className="mb-3 text-sm text-neutral-500">
        Mortgage, property tax, and insurance, set here instead of re-entered every rent cycle —
        every month automatically uses the most recent amount below at or before it. Add a new
        amount (with the month it starts applying) when one of these actually changes — e.g. a
        refinance or a tax reassessment — rather than editing the old one, so past months keep
        using the old amount.
      </p>
      <Card>
        <div className="space-y-6">
          {FIXED_EXPENSE_CATEGORIES.map((c) => {
            const rates = fixedRates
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
                        <form action={deleteFixedExpenseRate.bind(null, projectId, monthIso, r.id)}>
                          <SubmitLink pendingText="Removing…" className="text-xs text-neutral-500 underline">
                            Remove
                          </SubmitLink>
                        </form>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mb-3 text-sm text-neutral-500">Not set yet — add one below.</p>
                )}
                <form
                  action={addFixedExpenseRate.bind(null, projectId, monthIso)}
                  className="flex flex-wrap items-end gap-3"
                >
                  <input type="hidden" name="category" value={c.key} />
                  <Field label="Amount" htmlFor={`amount-${c.key}`}>
                    <Input id={`amount-${c.key}`} name="amount" type="number" step="0.01" min={0} required />
                  </Field>
                  <Field label="Starting month" htmlFor={`effectiveFrom-${c.key}`}>
                    <Input id={`effectiveFrom-${c.key}`} name="effectiveFrom" type="month" required />
                  </Field>
                  <SubmitButton variant="secondary">Add</SubmitButton>
                  <SavedBadge show={saved === "1" && savedCategory === c.key} />
                </form>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
