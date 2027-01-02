import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import {
  Card,
  Input,
  Table,
  Th,
  Td,
  Badge,
  PageHeader,
  EmptyState,
  LinkButton,
  SavedBadge,
} from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { ensureCurrentPeriodPayments, isLeaseActiveOn, defaultRentPeriod } from "@/lib/rent-reminders";
import { recordMonthlyRent } from "@/lib/actions/rent-payments";
import {
  monthStart,
  shiftMonth,
  formatMonth,
  WASTE_RECYCLING_FEE_PROJECTS,
  SUPPLEMENTAL_RENT_PROJECTS,
  SUPPLEMENTAL_RENT_CATEGORIES,
} from "@/lib/finance";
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
  const month = monthParam ? monthStart(new Date(monthParam)) : defaultRentPeriod();
  const monthIso = month.toISOString();

  const project = await prisma.projectEntity.findUnique({ where: { id: projectId } });
  if (!project) notFound();

  const showWasteFee = WASTE_RECYCLING_FEE_PROJECTS.includes(project.internalName);
  const showSupplementalRent = SUPPLEMENTAL_RENT_PROJECTS.includes(project.internalName);

  // Noon UTC on the 1st is safely inside the target calendar month in
  // every timezone, unlike the period marker itself (midnight UTC of the
  // 1st reads as the last day of the *previous* month in Mountain time).
  const asOf = new Date(month.getTime() + 12 * 60 * 60 * 1000);

  // A month that hasn't started yet can still be recorded on — a tenant
  // paying early is a normal thing that happens — it's just rarer, so the
  // banner below calls it out. No charge is auto-created for a future
  // month the way the current one is (see ensureCurrentPeriodPayments);
  // one is only created for a unit actually saved with something entered.
  // Compared against defaultRentPeriod (which itself rolls over to next
  // month from the 15th on), not the real calendar month, so once this
  // screen's own default has moved on to next month, that's treated as
  // the normal month to be working in rather than flagged "early."
  const isFutureMonth = month.getTime() > defaultRentPeriod().getTime();

  // Guarantees this period's charges exist for every lease in this
  // project active that month, even if nobody's opened the main Rent page
  // yet this month. Does nothing for a future month (see above).
  await ensureCurrentPeriodPayments(asOf, projectId);

  const units = await prisma.unit.findMany({
    where: { projectEntityId: projectId },
    orderBy: { unitNumber: "asc" },
  });

  // Every lease this project's units have ever had, most recent first —
  // not just the ones active this period. A unit whose only lease has
  // expired (and hasn't been renewed in the app) still needs its own row
  // below, labeled "Lease expired" rather than disappearing the way it
  // would if this only looked at active leases.
  const leases = await prisma.lease.findMany({
    where: { unit: { projectEntityId: projectId } },
    orderBy: { startDate: "desc" },
    include: { tenants: { include: { tenant: true } } },
  });
  const leasesByUnit = new Map<string, typeof leases>();
  for (const l of leases) {
    const list = leasesByUnit.get(l.unitId) ?? [];
    list.push(l);
    leasesByUnit.set(l.unitId, list);
  }

  const activeLeaseIds = leases.filter((l) => isLeaseActiveOn(l, asOf)).map((l) => l.id);
  const payments = await prisma.rentPayment.findMany({
    where: { period: month, leaseId: { in: activeLeaseIds } },
  });
  const paymentByLeaseId = new Map(payments.map((p) => [p.leaseId, p]));

  const filterFees = await prisma.filterFee.findMany({
    where: { month, unitId: { in: units.map((u) => u.id) } },
  });
  const filterFeeByUnit = new Map(filterFees.map((f) => [f.unitId, Number(f.amount)]));

  const wasteFees = showWasteFee
    ? await prisma.wasteRecyclingFee.findMany({
        where: { month, unitId: { in: units.map((u) => u.id) } },
      })
    : [];
  const wasteFeeByUnit = new Map(wasteFees.map((f) => [f.unitId, Number(f.amount)]));

  const supplementalRents = showSupplementalRent
    ? await prisma.unitSupplementalRent.findMany({
        where: { month, unitId: { in: units.map((u) => u.id) } },
      })
    : [];
  // supplementalRentByUnit["unitId:category"] = amount
  const supplementalRentByUnit = new Map(
    supplementalRents.map((r) => [`${r.unitId}:${r.category}`, Number(r.amount)]),
  );

  // Keyed by lease (sourceMonth = this month) — see RentPrepayment's own
  // comment in schema.prisma for why lease, not unit.
  const prepayments = await prisma.rentPrepayment.findMany({
    where: { sourceMonth: month, leaseId: { in: activeLeaseIds } },
  });
  const prepaymentByLeaseId = new Map(prepayments.map((p) => [p.leaseId, p]));

  // One row per unit, always — an active lease (with this period's
  // charge), a past lease that's lapsed without a renewal on file, or
  // (rare, since this app's unit mix never changes) a unit that's never
  // had a lease at all.
  const rows = units.map((unit) => {
    const unitLeases = leasesByUnit.get(unit.id) ?? [];
    const activeLease = unitLeases.find((l) => isLeaseActiveOn(l, asOf));
    const mostRecentLease = unitLeases[0];
    const payment = activeLease ? paymentByLeaseId.get(activeLease.id) : undefined;
    return { unit, activeLease, mostRecentLease, payment };
  });

  const recordWithId = recordMonthlyRent.bind(null, projectId, monthIso);

  return (
    <div className="space-y-6">
      <PageHeader title={`Record rent — ${project.internalName}`} />
      <p className="text-sm text-neutral-500">
        Type in what was actually collected for each unit this period, then save once. A
        recurring furnace-filter fee goes in its own Filter fee box, not folded into Amount
        collected.{showWasteFee && " Same for the waste/recycling contribution, shown only for this project."}
        {showSupplementalRent &&
          " Same for Storage rent and Garage rent, shown only for this project."} Leaving a box
        blank or at $0 marks that charge unpaid (or clears that unit&apos;s filter fee), even if it
        was recorded some other way before. Every unit in this project is listed, even one with no
        active lease this period — shown with $0 due and a Vacant or Lease expired status instead
        of disappearing from the list. Rent prepayment credits a different month automatically,
        for a payment that doesn&apos;t belong to this period at all (most often a tenant&apos;s
        last month, paid ahead of time) — to record a specific future month&apos;s rent paid early
        instead, go to that month&apos;s own screen here (use Next, below) and enter it directly,
        same as any other month.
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

      {isFutureMonth && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {formatMonth(month)} hasn&apos;t started yet. Most units won&apos;t have anything to enter
          here before then — only fill one in if that unit&apos;s rent for {formatMonth(month)} was
          genuinely collected early.
        </p>
      )}

      {units.length === 0 ? (
        <EmptyState>No units on file for {project.internalName}.</EmptyState>
      ) : (
        <Card className="overflow-x-auto">
          <NoEnterSubmit>
            {/* key={monthIso} forces a full remount on Previous/Next — these are
                uncontrolled inputs (defaultValue), and the Next/Previous links
                are client-side navigations that otherwise reuse the same
                <input> DOM nodes (same row key, same unit, each one's key is
                keyed by unit/lease, not by month) across different months.
                Without this, whatever was last showing in a field carries
                over into the next month's view instead of resetting. */}
            <form action={recordWithId} key={monthIso}>
              <div className="min-w-0">
              {/* Same submit button as the one below the table, just also up
                  here — a plain second type="submit" button inside the same
                  form, so either one saves the whole thing with no JS of its
                  own needed. Saves a scroll back up/down on a long project's
                  list when the unit you're entering is near the top. */}
              <div className="mb-4 flex items-center gap-3">
                <SubmitButton>Save rents</SubmitButton>
                <SavedBadge show={saved === "1"} />
              </div>
              <Table>
                <thead>
                  <tr>
                    <Th>Unit</Th>
                    <Th>Tenant(s)</Th>
                    <Th>Amount due</Th>
                    <Th>Amount collected</Th>
                    <Th>Filter fee</Th>
                    {showWasteFee && <Th>Waste/recycling</Th>}
                    {showSupplementalRent &&
                      SUPPLEMENTAL_RENT_CATEGORIES.map((c) => <Th key={c.key}>{c.label}</Th>)}
                    <Th>Rent prepayment</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {rows.map((r) => {
                    const lease = r.activeLease ?? r.mostRecentLease;
                    const tenantNames = lease?.tenants.map((t) => t.tenant.name).join(", ") || "—";
                    return (
                      <tr key={r.unit.id}>
                        <Td>
                          {lease ? (
                            <Link href={`/leases/${lease.id}`} className="underline">
                              {r.unit.unitNumber}
                            </Link>
                          ) : (
                            <Link href={`/units/${r.unit.id}`} className="underline">
                              {r.unit.unitNumber}
                            </Link>
                          )}
                        </Td>
                        <Td>
                          {tenantNames}
                          {!r.activeLease && r.mostRecentLease && (
                            <span className="text-neutral-400"> (lease expired)</span>
                          )}
                        </Td>
                        <Td>
                          {r.payment
                            ? `$${r.payment.amountDue.toString()}`
                            : r.activeLease
                              ? `$${r.activeLease.rentAmount.toString()}`
                              : "$0"}
                        </Td>
                        <Td>
                          {r.activeLease ? (
                            <Input
                              name={`amount-${r.activeLease.id}`}
                              type="number"
                              step="0.01"
                              min={0}
                              autoComplete="off"
                              placeholder={`$${r.payment?.amountDue ?? r.activeLease.rentAmount}`}
                              defaultValue={r.payment?.amountPaid ? String(r.payment.amountPaid) : ""}
                            />
                          ) : (
                            "—"
                          )}
                        </Td>
                        <Td>
                          {r.activeLease ? (
                            <Input
                              name={`filterFee-${r.activeLease.id}`}
                              type="number"
                              step="0.01"
                              min={0}
                              autoComplete="off"
                              placeholder="$50"
                              defaultValue={
                                filterFeeByUnit.get(r.unit.id)
                                  ? String(filterFeeByUnit.get(r.unit.id))
                                  : ""
                              }
                            />
                          ) : (
                            "—"
                          )}
                        </Td>
                        {showWasteFee && (
                          <Td>
                            {r.activeLease ? (
                              <Input
                                name={`wasteFee-${r.activeLease.id}`}
                                type="number"
                                step="0.01"
                                min={0}
                                autoComplete="off"
                                placeholder="$0"
                                defaultValue={
                                  wasteFeeByUnit.get(r.unit.id)
                                    ? String(wasteFeeByUnit.get(r.unit.id))
                                    : ""
                                }
                              />
                            ) : (
                              "—"
                            )}
                          </Td>
                        )}
                        {showSupplementalRent &&
                          SUPPLEMENTAL_RENT_CATEGORIES.map((c) => (
                            <Td key={c.key}>
                              {r.activeLease ? (
                                <Input
                                  name={`supplementalRent-${c.key}-${r.activeLease.id}`}
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  autoComplete="off"
                                  placeholder="$0"
                                  defaultValue={
                                    supplementalRentByUnit.get(`${r.unit.id}:${c.key}`)
                                      ? String(supplementalRentByUnit.get(`${r.unit.id}:${c.key}`))
                                      : ""
                                  }
                                />
                              ) : (
                                "—"
                              )}
                            </Td>
                          ))}
                        <Td>
                          {r.activeLease ? (
                            <div className="flex flex-col gap-1">
                              <Input
                                name={`prepayAmount-${r.activeLease.id}`}
                                type="number"
                                step="0.01"
                                min={0}
                                autoComplete="off"
                                placeholder="$0"
                                defaultValue={
                                  prepaymentByLeaseId.get(r.activeLease.id)
                                    ? String(prepaymentByLeaseId.get(r.activeLease.id)!.amount)
                                    : ""
                                }
                              />
                              <Input
                                name={`prepayMonth-${r.activeLease.id}`}
                                type="month"
                                autoComplete="off"
                                defaultValue={
                                  prepaymentByLeaseId.get(r.activeLease.id)
                                    ? prepaymentByLeaseId
                                        .get(r.activeLease.id)!
                                        .targetPeriod.toISOString()
                                        .slice(0, 7)
                                    : ""
                                }
                              />
                            </div>
                          ) : (
                            "—"
                          )}
                        </Td>
                        <Td>
                          {r.payment ? (
                            r.payment.paidDate ? (
                              <Badge tone="green">Paid {r.payment.paidDate.toLocaleDateString()}</Badge>
                            ) : (
                              <Badge tone="amber">Unpaid</Badge>
                            )
                          ) : r.activeLease ? (
                            <Badge tone="neutral">Not due yet</Badge>
                          ) : r.mostRecentLease ? (
                            <Badge tone="red">Lease expired</Badge>
                          ) : (
                            <Badge tone="neutral">Vacant</Badge>
                          )}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <SubmitButton>Save rents</SubmitButton>
                <SavedBadge show={saved === "1"} />
              </div>
            </form>
          </NoEnterSubmit>
        </Card>
      )}
    </div>
  );
}
