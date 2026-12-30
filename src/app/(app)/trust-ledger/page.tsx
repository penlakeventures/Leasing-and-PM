import { prisma } from "@/lib/prisma";
import { Card, Table, Th, Td, Badge, EmptyState } from "@/components/ui";
import { isDepositOverdue, depositReturnDeadline, isDepositInterestStale } from "@/lib/rules";
import Link from "next/link";

const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });

export default async function TrustLedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string }>;
}) {
  const { all } = await searchParams;
  const showAll = all === "1";

  const allDeposits = await prisma.securityDeposit.findMany({
    include: {
      lease: {
        include: {
          tenants: { include: { tenant: true } },
        },
      },
    },
    // Same project order as the Projects/Units/Leases pages, then unit
    // number within a project, then most-recent-first for a unit's own
    // deposit history.
    orderBy: [
      { lease: { unit: { projectEntity: { displayOrder: "asc" } } } },
      { lease: { unit: { unitNumber: "asc" } } },
      { dateReceived: "desc" },
    ],
  });

  // Deposits don't pile up nearly as fast as rent charges (one per lease,
  // not one per month), but "All deposits" is still a growing record of
  // every deposit ever received — default to held-only, same pattern as
  // the other lists, with a link back to the full audit history.
  const held = allDeposits.filter((d) => !d.dateReturned);
  const deposits = showAll ? allDeposits : held;
  const totalHeld = held.reduce((sum, d) => sum + Number(d.amount), 0);
  const totalInterestAccrued = held.reduce(
    (sum, d) => sum + Number(d.interestAccrued ?? 0),
    0,
  );
  // A periodic lease has no real end date to count 10 days from, even if
  // one's still sitting on the record (e.g. left over from before it was
  // marked periodic) — same rule isLeaseActiveOn and the lease detail
  // page's own DepositPanel use.
  const tenancyEndDateOf = (lease: { periodic: boolean; endDate: Date | null }) =>
    lease.periodic ? null : lease.endDate;

  const overdue = held.filter((d) =>
    isDepositOverdue({
      tenancyEndDate: tenancyEndDateOf(d.lease),
      dateReturned: d.dateReturned,
    }),
  );
  const staleInterest = held.filter((d) =>
    isDepositInterestStale({ interestRateYear: d.interestRateYear }),
  );

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <p className="text-2xl font-semibold text-neutral-900">
            {money(totalHeld)}
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            Held across {held.length} deposit{held.length === 1 ? "" : "s"}
          </p>
        </Card>
        <Card>
          <p className="text-2xl font-semibold text-neutral-900">
            {money(totalInterestAccrued)}
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            Interest accrued, held deposits
          </p>
        </Card>
        <Card>
          <p className="text-2xl font-semibold text-neutral-900">
            {overdue.length}
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            Overdue for return (10-day deadline passed)
          </p>
        </Card>
        <Card>
          <p className="text-2xl font-semibold text-neutral-900">
            {staleInterest.length}
          </p>
          <p className="mt-1 text-sm text-neutral-500">
            Interest needs updating (prior year or never recorded)
          </p>
        </Card>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-900">
            All deposits
          </h2>
          <Link
            href={showAll ? "/trust-ledger" : "/trust-ledger?all=1"}
            className="text-sm text-neutral-600 underline"
          >
            {showAll ? "Show held only" : "Show all (including returned)"}
          </Link>
        </div>
        <Table>
          <thead>
            <tr>
              <Th>Tenant(s)</Th>
              <Th>Date received</Th>
              <Th>Security deposit</Th>
              <Th>First month rent collected</Th>
              <Th>Last month rent collected</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {deposits.map((d) => {
              const tenantNames =
                d.lease.tenants.map((t) => t.tenant.name).join(", ") || "—";
              const tenancyEndDate = tenancyEndDateOf(d.lease);
              const isOverdue = isDepositOverdue({
                tenancyEndDate,
                dateReturned: d.dateReturned,
              });
              return (
                <tr key={d.id} className="hover:bg-neutral-50">
                  <Td>
                    <Link href={`/leases/${d.leaseId}`} className="underline">
                      {tenantNames}
                    </Link>
                  </Td>
                  <Td>{d.dateReceived.toLocaleDateString()}</Td>
                  <Td>{money(Number(d.amount))}</Td>
                  <Td>
                    {d.lease.firstMonthRentPrepaid
                      ? money(Number(d.lease.firstMonthRentPrepaid))
                      : "—"}
                  </Td>
                  <Td>
                    {d.lease.lastMonthRentPrepaid
                      ? money(Number(d.lease.lastMonthRentPrepaid))
                      : "—"}
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {d.dateReturned ? (
                        <Badge tone="neutral">
                          Returned {d.dateReturned.toLocaleDateString()}
                        </Badge>
                      ) : isOverdue ? (
                        <Badge tone="red">
                          Overdue — due{" "}
                          {tenancyEndDate
                            ? depositReturnDeadline(tenancyEndDate).toLocaleDateString()
                            : ""}
                        </Badge>
                      ) : (
                        <Badge tone="green">Held</Badge>
                      )}
                      {!d.dateReturned &&
                        isDepositInterestStale({ interestRateYear: d.interestRateYear }) && (
                          <Badge tone="amber">Interest needs updating</Badge>
                        )}
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        {deposits.length === 0 && (
          <EmptyState>
            {showAll ? "No security deposits on file yet." : "No deposits currently held."}
          </EmptyState>
        )}
      </div>
    </div>
  );
}
