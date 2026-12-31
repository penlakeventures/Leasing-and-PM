import { Fragment } from "react";
import { prisma } from "@/lib/prisma";
import {
  Card,
  Table,
  Th,
  Td,
  Input,
  Badge,
  PageHeader,
  LinkButton,
  SavedBadge,
} from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { requireOwnerPage } from "@/lib/require-owner";
import { isLeaseActiveOn } from "@/lib/rent-reminders";
import { logFilterReplacements, deleteFilterReplacement } from "@/lib/actions/filter-replacements";
import Link from "next/link";

const money = (n: number) =>
  n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });

const DEFAULT_FEE = 50;

// Tracks who still owes the $50-ish furnace-filter contribution — the
// handyman replaces filters portfolio-wide in one batch, the owner
// prepays for all of them, and tenants pay the fee back with rent as
// they're able to, often over more than one rent cycle. What's owed is
// a running balance per unit (every replacement logged here, minus
// every FilterFee collected on the Rent tab's month-end screen) rather
// than anything tied to a single month. Owner-only, same reasoning as
// the rest of Rent/Financials.
export default async function FilterReplacementsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireOwnerPage();
  const { saved } = await searchParams;

  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);

  const [units, leases, replacements, fees] = await Promise.all([
    prisma.unit.findMany({
      include: { projectEntity: true },
      orderBy: [{ projectEntity: { displayOrder: "asc" } }, { unitNumber: "asc" }],
    }),
    prisma.lease.findMany({
      include: { tenants: { include: { tenant: true } } },
      orderBy: { startDate: "desc" },
    }),
    prisma.filterReplacement.findMany({ orderBy: { date: "asc" } }),
    prisma.filterFee.findMany(),
  ]);

  const leasesByUnit = new Map<string, typeof leases>();
  for (const l of leases) {
    const list = leasesByUnit.get(l.unitId) ?? [];
    list.push(l);
    leasesByUnit.set(l.unitId, list);
  }

  const replacementsByUnit = new Map<string, typeof replacements>();
  for (const r of replacements) {
    const list = replacementsByUnit.get(r.unitId) ?? [];
    list.push(r);
    replacementsByUnit.set(r.unitId, list);
  }

  const collectedByUnit = new Map<string, number>();
  for (const f of fees) {
    collectedByUnit.set(f.unitId, (collectedByUnit.get(f.unitId) ?? 0) + Number(f.amount));
  }

  const rows = units.map((unit) => {
    const unitLeases = leasesByUnit.get(unit.id) ?? [];
    const activeLease = unitLeases.find((l) => isLeaseActiveOn(l, now));
    const unitReplacements = replacementsByUnit.get(unit.id) ?? []; // already date-ascending
    const totalOwed = unitReplacements.reduce((s, r) => s + Number(r.amount), 0);
    const totalCollected = collectedByUnit.get(unit.id) ?? 0;
    const balance = totalOwed - totalCollected;

    // Allocate what's been collected against replacements oldest-first,
    // so "owing since" names the earliest round that isn't fully covered
    // yet rather than just the most recent one.
    let remaining = totalCollected;
    let owingSince: Date | null = null;
    for (const r of unitReplacements) {
      const cost = Number(r.amount);
      if (remaining >= cost) {
        remaining -= cost;
      } else {
        owingSince = r.date;
        break;
      }
    }

    return {
      unit,
      activeLease,
      replacementCount: unitReplacements.length,
      totalCollected,
      balance,
      owingSince,
    };
  });

  const groups: { project: (typeof units)[number]["projectEntity"]; rows: typeof rows }[] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.project.id === r.unit.projectEntityId) last.rows.push(r);
    else groups.push({ project: r.unit.projectEntity, rows: [r] });
  }

  const recentReplacements = replacements
    .slice()
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, 20);
  const unitById = new Map(units.map((u) => [u.id, u]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Furnace filters"
        description="Who's paid back the $50 filter-replacement contribution, and who still owes it — a running balance, not tied to any one month."
      />

      <div className="flex justify-end">
        <LinkButton href="/rent" variant="secondary">
          Back to Rent
        </LinkButton>
      </div>

      <div>
        <h3 className="mb-1 text-sm font-semibold text-neutral-900">Log a filter-replacement round</h3>
        <p className="mb-3 text-sm text-neutral-500">
          Check every unit the handyman did this round — each gets its own dated entry at the fee
          below.
        </p>
        <Card className="overflow-x-auto">
          <form action={logFilterReplacements}>
            <div className="mb-4 flex items-end gap-4">
              <label className="block text-sm">
                <span className="font-medium text-neutral-700">Date replaced</span>
                <div className="mt-1">
                  <Input name="date" type="date" defaultValue={todayIso} required />
                </div>
              </label>
              <label className="block text-sm">
                <span className="font-medium text-neutral-700">Fee per unit</span>
                <div className="mt-1">
                  <Input name="amount" type="number" step="0.01" min={0} defaultValue={DEFAULT_FEE} className="w-28" />
                </div>
              </label>
            </div>
            <Table>
              <thead>
                <tr>
                  <Th></Th>
                  <Th>Unit</Th>
                  <Th>Tenant(s)</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {groups.map((g) => (
                  <Fragment key={g.project.id}>
                    <tr className="bg-neutral-50">
                      <Td colSpan={3} className="font-semibold text-neutral-900">
                        {g.project.internalName}
                      </Td>
                    </tr>
                    {g.rows.map((r) => (
                      <tr key={r.unit.id}>
                        <Td>
                          <input type="checkbox" name="unitId" value={r.unit.id} className="rounded border-neutral-300" />
                        </Td>
                        <Td>{r.unit.unitNumber}</Td>
                        <Td>{r.activeLease?.tenants.map((t) => t.tenant.name).join(", ") || "—"}</Td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </Table>
            <div className="mt-4 flex items-center gap-3 p-4 pt-0">
              <SubmitButton>Log replacements</SubmitButton>
              <SavedBadge show={saved === "1"} />
            </div>
          </form>
        </Card>
      </div>

      <div>
        <h3 className="mb-1 text-sm font-semibold text-neutral-900">Balance by unit</h3>
        <Card className="overflow-x-auto">
          <Table>
            <thead>
              <tr>
                <Th>Unit</Th>
                <Th>Tenant(s)</Th>
                <Th>Replacements logged</Th>
                <Th>Collected to date</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {groups.map((g) => (
                <Fragment key={g.project.id}>
                  <tr className="bg-neutral-50">
                    <Td colSpan={5} className="font-semibold text-neutral-900">
                      {g.project.internalName}
                    </Td>
                  </tr>
                  {g.rows.map((r) => (
                    <tr key={r.unit.id}>
                      <Td>
                        <Link href={`/units/${r.unit.id}`} className="underline">
                          {r.unit.unitNumber}
                        </Link>
                      </Td>
                      <Td>{r.activeLease?.tenants.map((t) => t.tenant.name).join(", ") || "—"}</Td>
                      <Td>{r.replacementCount}</Td>
                      <Td>{money(r.totalCollected)}</Td>
                      <Td>
                        {r.replacementCount === 0 ? (
                          <span className="text-neutral-400">—</span>
                        ) : r.balance > 0 ? (
                          <Badge tone="red">
                            Owes {money(r.balance)}
                            {r.owingSince && ` since ${r.owingSince.toLocaleDateString()}`}
                          </Badge>
                        ) : (
                          <Badge tone="green">Paid up</Badge>
                        )}
                      </Td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>

      {recentReplacements.length > 0 && (
        <div>
          <h3 className="mb-1 text-sm font-semibold text-neutral-900">Recent replacements</h3>
          <p className="mb-3 text-sm text-neutral-500">
            Most recent 20 — remove one here if it was logged against the wrong unit or by mistake.
          </p>
          <Card className="overflow-x-auto">
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Project</Th>
                  <Th>Unit</Th>
                  <Th>Amount</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {recentReplacements.map((r) => {
                  const unit = unitById.get(r.unitId);
                  return (
                    <tr key={r.id}>
                      <Td>{r.date.toLocaleDateString()}</Td>
                      <Td>{unit?.projectEntity.internalName ?? "—"}</Td>
                      <Td>{unit?.unitNumber ?? "—"}</Td>
                      <Td>{money(Number(r.amount))}</Td>
                      <Td>
                        <form action={deleteFilterReplacement.bind(null, r.id)}>
                          <button type="submit" className="text-sm text-neutral-600 underline">
                            Remove
                          </button>
                        </form>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </Card>
        </div>
      )}
    </div>
  );
}
