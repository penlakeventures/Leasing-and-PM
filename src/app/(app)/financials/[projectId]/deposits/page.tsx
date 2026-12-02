import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { Card, Table, Th, Td, PageHeader, LinkButton, EmptyState } from "@/components/ui";
import { requireOwnerPage } from "@/lib/require-owner";
import { monthStart, shiftMonth, formatMonth } from "@/lib/finance";
import Link from "next/link";

const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

// Read-only — reached by clicking a Security deposits amount on the main
// Financials page's "By project" table. Same pattern as the Annual
// report: its own page with a "Back to Financials" button, not an inline
// panel on the summary page. Deposits themselves are only ever edited
// from each lease's own page, never here.
export default async function DepositsViewPage({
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
  const nextMonthStart = shiftMonth(month, 1);

  const project = await prisma.projectEntity.findUnique({ where: { id: projectId } });
  if (!project) notFound();

  const deposits = await prisma.securityDeposit.findMany({
    where: {
      lease: { unit: { projectEntityId: projectId } },
      OR: [
        { dateReceived: { gte: month, lt: nextMonthStart } },
        { dateReturned: { gte: month, lt: nextMonthStart } },
      ],
    },
    include: { lease: { include: { unit: true, tenants: { include: { tenant: true } } } } },
  });

  const received = deposits
    .filter((d) => d.dateReceived >= month && d.dateReceived < nextMonthStart)
    .reduce((s, d) => s + Number(d.amount), 0);
  const returned = deposits
    .filter((d) => d.dateReturned && d.dateReturned >= month && d.dateReturned < nextMonthStart)
    .reduce((s, d) => s + Number(d.amount), 0);

  return (
    <div className="space-y-6">
      <PageHeader title={`Security deposits — ${project.internalName}`} />
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            href={`/financials/${projectId}/deposits?month=${shiftMonth(month, -1).toISOString()}`}
            className="text-sm underline"
          >
            &larr; Previous
          </Link>
          <p className="text-sm font-medium text-neutral-900">{formatMonth(month)}</p>
          <Link
            href={`/financials/${projectId}/deposits?month=${shiftMonth(month, 1).toISOString()}`}
            className="text-sm underline"
          >
            Next &rarr;
          </Link>
        </div>
        <LinkButton href={`/financials?month=${monthIso}`} variant="secondary">
          Back to Financials
        </LinkButton>
      </div>
      <p className="text-sm text-neutral-500">
        Read-only — a cash-flow line, same as the old spreadsheet, kept separate from Net income.
        Deposits themselves are only ever edited from each lease&apos;s own page.
      </p>

      <Card>
        <p className="mb-3 text-sm">
          Received this month: <span className="font-medium">{money(received)}</span>
          {" · "}
          Returned this month: <span className="font-medium">{money(returned)}</span>
        </p>
        {deposits.length > 0 ? (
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
              {deposits.map((d) => (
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
          <EmptyState>No deposit activity this month.</EmptyState>
        )}
      </Card>
    </div>
  );
}
