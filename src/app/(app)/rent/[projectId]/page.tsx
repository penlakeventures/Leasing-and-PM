import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import {
  Card,
  Input,
  Button,
  Table,
  Th,
  Td,
  Badge,
  PageHeader,
  EmptyState,
  LinkButton,
  SavedBadge,
} from "@/components/ui";
import { ensureCurrentPeriodPayments } from "@/lib/rent-reminders";
import { recordMonthlyRent } from "@/lib/actions/rent-payments";
import { monthStart, shiftMonth, formatMonth } from "@/lib/finance";
import { requireOwnerPage } from "@/lib/require-owner";
import { NoEnterSubmit } from "@/components/no-enter-submit";
import Link from "next/link";

// The month-end, one-project-at-a-time entry screen — matches the owner's
// actual routine with the old spreadsheet: once a month, go down every
// unit in a project and type in what was actually collected, in one
// sitting, rather than clicking "Mark paid" lease by lease throughout the
// month on the main Rent page. Owner-only, same as that page.
export default async function ProjectRentPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ month?: string; saved?: string }>;
}) {
  await requireOwnerPage();

  const { projectId } = await params;
  const { month: monthParam, saved } = await searchParams;
  const month = monthParam ? monthStart(new Date(monthParam)) : monthStart();
  const monthIso = month.toISOString();

  const project = await prisma.projectEntity.findUnique({ where: { id: projectId } });
  if (!project) notFound();

  // Guarantees this period's charges exist for every lease active that
  // month, even if nobody's opened the main Rent page yet this month —
  // noon UTC on the 1st is safely inside the target calendar month in
  // every timezone, unlike the period marker itself (midnight UTC of the
  // 1st reads as the last day of the *previous* month in Mountain time).
  await ensureCurrentPeriodPayments(new Date(month.getTime() + 12 * 60 * 60 * 1000));

  const payments = await prisma.rentPayment.findMany({
    where: { period: month, lease: { unit: { projectEntityId: projectId } } },
    orderBy: { lease: { unit: { unitNumber: "asc" } } },
    include: {
      lease: { include: { unit: true, tenants: { include: { tenant: true } } } },
    },
  });

  const filterFees = await prisma.filterFee.findMany({
    where: { month, unitId: { in: payments.map((p) => p.lease.unitId) } },
  });
  const filterFeeByUnit = new Map(filterFees.map((f) => [f.unitId, Number(f.amount)]));

  const recordWithId = recordMonthlyRent.bind(null, projectId, monthIso);

  return (
    <div className="space-y-6">
      <PageHeader title={`Record rent — ${project.internalName}`} />
      <p className="text-sm text-neutral-500">
        Type in what was actually collected for each unit this period, then save once. A
        recurring furnace-filter fee goes in its own Filter fee box, not folded into Amount
        collected. Leaving a box blank or at $0 marks that charge unpaid (or clears that unit&apos;s
        filter fee), even if it was recorded some other way before.
      </p>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            href={`/rent/${projectId}?month=${shiftMonth(month, -1).toISOString()}`}
            className="text-sm text-neutral-600 underline"
          >
            &larr; Previous
          </Link>
          <p className="text-sm font-medium text-neutral-900">{formatMonth(month)}</p>
          <Link
            href={`/rent/${projectId}?month=${shiftMonth(month, 1).toISOString()}`}
            className="text-sm text-neutral-600 underline"
          >
            Next &rarr;
          </Link>
        </div>
        <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
          Back to Financials
        </LinkButton>
      </div>

      {payments.length === 0 ? (
        <EmptyState>No active leases for {project.internalName} in {formatMonth(month)}.</EmptyState>
      ) : (
        <Card>
          <NoEnterSubmit>
            <form action={recordWithId}>
              <Table>
                <thead>
                  <tr>
                    <Th>Unit</Th>
                    <Th>Tenant(s)</Th>
                    <Th>Amount due</Th>
                    <Th>Amount collected</Th>
                    <Th>Filter fee</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <Td>
                        <Link href={`/leases/${p.leaseId}`} className="underline">
                          {p.lease.unit.unitNumber}
                        </Link>
                      </Td>
                      <Td>{p.lease.tenants.map((t) => t.tenant.name).join(", ") || "—"}</Td>
                      <Td>${p.amountDue.toString()}</Td>
                      <Td>
                        <Input
                          name={`amount-${p.id}`}
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder={`$${p.amountDue}`}
                          defaultValue={p.amountPaid ? String(p.amountPaid) : ""}
                        />
                      </Td>
                      <Td>
                        <Input
                          name={`filterFee-${p.id}`}
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder="$50"
                          defaultValue={
                            filterFeeByUnit.get(p.lease.unitId)
                              ? String(filterFeeByUnit.get(p.lease.unitId))
                              : ""
                          }
                        />
                      </Td>
                      <Td>
                        {p.paidDate ? (
                          <Badge tone="green">Paid {p.paidDate.toLocaleDateString()}</Badge>
                        ) : (
                          <Badge tone="amber">Unpaid</Badge>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <div className="mt-4 flex items-center gap-3">
                <Button type="submit">Save rents</Button>
                <SavedBadge show={saved === "1"} />
              </div>
            </form>
          </NoEnterSubmit>
        </Card>
      )}
    </div>
  );
}
