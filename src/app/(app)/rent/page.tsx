import { prisma } from "@/lib/prisma";
import { Card, Table, Th, Td, Badge, EmptyState, LinkButton } from "@/components/ui";
import { SubmitLink } from "@/components/submit-link";
import { markRentPaid, markRentUnpaid, markAllRentPaidForPeriod } from "@/lib/actions/rent-payments";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import {
  ensureCurrentPeriodPayments,
  removeEmptyFutureCharges,
  removeStaleChargesForEndedLeases,
  defaultRentPeriod,
} from "@/lib/rent-reminders";
import { isRentOverdue } from "@/lib/rules";
import { formatMonth } from "@/lib/finance";
import { requireOwnerPage } from "@/lib/require-owner";
import Link from "next/link";

// Owner-only, same reasoning and pattern as Financials — the owner
// manages rent collection directly rather than staff, so this doesn't
// belong in front of a staff account any more than loan/tax figures do.
export default async function RentPage({
  searchParams,
}: {
  searchParams: Promise<{ all?: string }>;
}) {
  await requireOwnerPage();

  const { all } = await searchParams;
  const showAll = all === "1";

  // Guarantees the current month's charges exist even if the daily cron
  // hasn't run yet today — cheap and idempotent, safe to do on every load.
  await ensureCurrentPeriodPayments();
  await removeEmptyFutureCharges();
  // Sweeps out any unpaid charge left behind for a lease that's since
  // been marked ended (end date set, deposit returned, etc.) after that
  // charge was already created — see its own comment in rent-reminders.ts.
  await removeStaleChargesForEndedLeases();

  const projects = await prisma.projectEntity.findMany({ orderBy: { displayOrder: "asc" } });
  const currentPeriodIso = defaultRentPeriod().toISOString();

  const allPayments = await prisma.rentPayment.findMany({
    orderBy: [
      { lease: { unit: { projectEntity: { displayOrder: "asc" } } } },
      { lease: { unit: { unitNumber: "asc" } } },
      { period: "desc" },
    ],
    include: {
      lease: {
        include: {
          unit: { include: { projectEntity: true } },
          tenants: { include: { tenant: true } },
        },
      },
    },
  });

  // Rent charges accumulate one per lease per month forever — the fastest-
  // growing list in the app. Default to just what's outstanding, same
  // pattern as Leases/Tenants/Tickets; the summary cards and bulk
  // catch-up below still look at the full history regardless of this.
  const unpaid = allPayments.filter((p) => !p.paidDate);
  const overdue = allPayments.filter((p) => isRentOverdue({ period: p.period, paidDate: p.paidDate }));
  const payments = showAll ? allPayments : unpaid;

  // Grouped so a whole period already collected outside the app (e.g. this
  // feature going live mid-month) can be cleared in one confirmed action,
  // instead of clicking "Mark paid" once per lease.
  const unpaidByPeriod = new Map<string, { label: string; count: number }>();
  for (const p of unpaid) {
    const key = p.period.toISOString();
    const label = p.period.toLocaleDateString("en-CA", { timeZone: "UTC", month: "long", year: "numeric" });
    const existing = unpaidByPeriod.get(key);
    if (existing) existing.count++;
    else unpaidByPeriod.set(key, { label, count: 1 });
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold text-neutral-900">Rent</h1>
          <Badge tone="amber">Owner only</Badge>
        </div>
        <div className="flex gap-2">
          <LinkButton href="/rent/filters" variant="secondary">
            Furnace filters
          </LinkButton>
          <LinkButton href="/rent/increases" variant="secondary">
            Rent increase history
          </LinkButton>
        </div>
      </div>

      <div>
        <p className="mb-3 text-sm font-medium text-neutral-700">
          Record this month&apos;s rent, by project — {formatMonth(defaultRentPeriod())}
        </p>
        <Table>
          <thead>
            <tr>
              <Th>Project</Th>
              <Th>Neighbourhood</Th>
              <Th>Project address</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {projects.map((p) => (
              <tr key={p.id} className="hover:bg-neutral-50">
                <Td>
                  <Link
                    href={`/rent/${p.id}?month=${currentPeriodIso}`}
                    className="font-medium text-neutral-900 underline"
                  >
                    {p.internalName}
                  </Link>
                </Td>
                <Td>{p.neighbourhood}</Td>
                <Td>{p.address}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-2xl font-semibold text-neutral-900">{unpaid.length}</p>
          <p className="mt-1 text-sm text-neutral-500">Unpaid rent charges</p>
        </Card>
        <Card>
          <p className="text-2xl font-semibold text-neutral-900">{overdue.length}</p>
          <p className="mt-1 text-sm text-neutral-500">Overdue (past the due date)</p>
        </Card>
      </div>

      {unpaidByPeriod.size > 0 && (
        <Card>
          <p className="mb-3 text-sm font-medium text-neutral-700">Catch up a whole period at once</p>
          <div className="space-y-2">
            {[...unpaidByPeriod.entries()].map(([periodIso, group]) => (
              <div key={periodIso} className="flex items-center justify-between gap-4">
                <p className="text-sm text-neutral-600">
                  {group.count} unpaid for {group.label}
                </p>
                <form action={markAllRentPaidForPeriod.bind(null, periodIso)}>
                  <ConfirmSubmitButton
                    confirmMessage={`Mark all ${group.count} unpaid charges for ${group.label} as paid? Only confirm if every one of them was actually collected — this can't tell real payments from unrecorded ones.`}
                  >
                    Mark all {group.count} as paid
                  </ConfirmSubmitButton>
                </form>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="flex justify-end">
        <Link href={showAll ? "/rent" : "/rent?all=1"} className="text-sm text-neutral-600 underline">
          {showAll ? "Show unpaid only" : "Show all (including paid history)"}
        </Link>
      </div>

      <Table>
        <thead>
          <tr>
            <Th>Project</Th>
            <Th>Unit</Th>
            <Th>Tenant(s)</Th>
            <Th>Period</Th>
            <Th>Amount due</Th>
            <Th>Status</Th>
            <Th></Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {payments.map((p) => {
            const isOverdue = isRentOverdue({ period: p.period, paidDate: p.paidDate });
            const markPaidWithId = markRentPaid.bind(null, p.id);
            const markUnpaidWithId = markRentUnpaid.bind(null, p.id);
            return (
              <tr key={p.id} className="hover:bg-neutral-50">
                <Td>{p.lease.unit.projectEntity.internalName}</Td>
                <Td>
                  <Link href={`/leases/${p.leaseId}`} className="underline">
                    Unit {p.lease.unit.unitNumber}
                  </Link>
                </Td>
                <Td>{p.lease.tenants.map((t) => t.tenant.name).join(", ") || "—"}</Td>
                <Td>
                  {/* period is a calendar-month marker stored as UTC
                      midnight of the 1st (see rent-reminders.ts) — format
                      with timeZone: "UTC", not Mountain time, or a
                      6-7 hour shift crosses the month boundary and shows
                      the wrong month entirely. */}
                  {p.period.toLocaleDateString("en-CA", {
                    timeZone: "UTC",
                    month: "long",
                    year: "numeric",
                  })}
                </Td>
                <Td>
                  ${p.amountDue.toString()}
                  {p.amountPaid != null && Number(p.amountPaid) !== Number(p.amountDue) && (
                    <span className="text-neutral-400"> (collected: ${p.amountPaid.toString()})</span>
                  )}
                </Td>
                <Td>
                  {p.paidDate ? (
                    <Badge tone="green">Paid {p.paidDate.toLocaleDateString()}</Badge>
                  ) : isOverdue ? (
                    <Badge tone="red">Overdue</Badge>
                  ) : (
                    <Badge tone="amber">Unpaid</Badge>
                  )}
                </Td>
                <Td>
                  <form action={p.paidDate ? markUnpaidWithId : markPaidWithId}>
                    <SubmitLink>{p.paidDate ? "Undo" : "Mark paid"}</SubmitLink>
                  </form>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      {payments.length === 0 && (
        <EmptyState>{showAll ? "No rent charges yet." : "Nothing unpaid right now."}</EmptyState>
      )}
    </div>
  );
}
