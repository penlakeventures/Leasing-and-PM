import { Fragment } from "react";
import { prisma } from "@/lib/prisma";
import { Card, Table, Th, Td, Input, Badge, PageHeader, LinkButton, SavedBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { requireOwnerPage } from "@/lib/require-owner";
import { checkRentEscalation } from "@/lib/rules";
import { RENT_INCREASE_EXEMPT_PROJECTS } from "@/lib/finance";
import { upsertUnitAnnualRents } from "@/lib/actions/rent-increases";
import Link from "next/link";

// How many year-columns are shown (and editable) at once. Navigated with
// Previous/Next, one year at a time — see `end` below.
const WINDOW_SIZE = 4;

const STATSCAN_CPI_URL = "https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810000404";

// Every unit's rent, entered by hand for every calendar year — the
// lender-required year-over-year rent-increase report, flagging any
// affordable unit whose increase outran that year's CPI cap. Deliberately
// not derived from RentPayment: that history is only as complete as the
// months someone actually used the Rent tab, so a single manually-entered
// number per unit per year is the more reliable source here. Owner-only,
// same reasoning as the rest of Financials/Rent.
export default async function RentIncreasesPage({
  searchParams,
}: {
  searchParams: Promise<{ end?: string; saved?: string }>;
}) {
  await requireOwnerPage();

  const { end: endParam, saved } = await searchParams;
  const endYear = endParam ? Number(endParam) : new Date().getFullYear();
  const years = Array.from({ length: WINDOW_SIZE }, (_, i) => endYear - WINDOW_SIZE + 1 + i);
  const extraPriorYear = years[0] - 1;
  const fetchYears = [extraPriorYear, ...years];

  const [units, rentRows, cpiRates] = await Promise.all([
    prisma.unit.findMany({
      where: { projectEntity: { internalName: { notIn: RENT_INCREASE_EXEMPT_PROJECTS } } },
      include: { projectEntity: true },
      orderBy: [{ projectEntity: { displayOrder: "asc" } }, { unitNumber: "asc" }],
    }),
    prisma.unitAnnualRent.findMany({ where: { year: { in: fetchYears } } }),
    prisma.cpiRate.findMany({ orderBy: { year: "asc" } }),
  ]);

  const rentByUnitYear = new Map<string, number>();
  for (const r of rentRows) rentByUnitYear.set(`${r.unitId}:${r.year}`, Number(r.amount));
  const cpiByYear = new Map(cpiRates.map((r) => [r.year, Number(r.ratePercent)]));

  const groups: { project: (typeof units)[number]["projectEntity"]; units: typeof units }[] = [];
  for (const u of units) {
    const last = groups[groups.length - 1];
    if (last && last.project.id === u.projectEntityId) last.units.push(u);
    else groups.push({ project: u.projectEntity, units: [u] });
  }

  const redirectTo = `/rent/increases?end=${endYear}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rent increase history"
        description="Every unit's rent by calendar year, entered by hand — for the year-over-year increase lenders require, with affordable-unit increases checked against each year's CPI cap."
      />

      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Statistics Canada CPI — rent-escalation caps
          </h3>
          <a href={STATSCAN_CPI_URL} target="_blank" rel="noopener noreferrer" className="text-xs text-neutral-500 underline">
            StatsCan source table
          </a>
        </div>
        <Card>
          {cpiRates.length === 0 ? (
            <p className="text-sm text-neutral-500">
              No CPI rates on file yet. Add them under{" "}
              <Link href="/settings/rates" className="underline">
                Settings → Rates
              </Link>
              .
            </p>
          ) : (
            <Table>
              <thead>
                <tr>
                  {cpiRates.map((r) => (
                    <Th key={r.year}>
                      Oct {r.year - 1} to Oct {r.year}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                <tr>
                  {cpiRates.map((r) => (
                    <Td key={r.year}>{r.ratePercent.toString()}%</Td>
                  ))}
                </tr>
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link href={`/rent/increases?end=${endYear - 1}`} className="text-sm underline">
            &larr; Earlier
          </Link>
          <p className="text-sm font-medium text-neutral-900">
            {years[0]} &ndash; {years[years.length - 1]}
          </p>
          <Link href={`/rent/increases?end=${endYear + 1}`} className="text-sm underline">
            Later &rarr;
          </Link>
        </div>
        <LinkButton href="/rent" variant="secondary">
          Back to Rent
        </LinkButton>
      </div>

      <Card className="overflow-x-auto">
        <form action={upsertUnitAnnualRents.bind(null, years, redirectTo)}>
          <Table>
            <thead>
              <tr>
                <Th>Unit</Th>
                <Th>Designation</Th>
                {years.map((y) => (
                  <Th key={y}>{y}</Th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {groups.map((g) => (
                <Fragment key={g.project.id}>
                  <tr className="bg-neutral-50">
                    <Td colSpan={2 + years.length} className="font-semibold text-neutral-900">
                      {g.project.internalName}
                    </Td>
                  </tr>
                  {g.units.map((unit) => (
                    <tr key={unit.id}>
                      <Td>
                        <Link href={`/units/${unit.id}`} className="underline">
                          {unit.unitNumber}
                        </Link>
                      </Td>
                      <Td>
                        <Badge tone={unit.cmhcDesignation === "AFFORDABLE" ? "blue" : "neutral"}>
                          {unit.cmhcDesignation === "AFFORDABLE" ? "Affordable" : "Market"}
                        </Badge>
                      </Td>
                      {years.map((y, i) => {
                        const priorYear = i === 0 ? extraPriorYear : years[i - 1];
                        const current = rentByUnitYear.get(`${unit.id}:${y}`);
                        const prior = rentByUnitYear.get(`${unit.id}:${priorYear}`);
                        let changeLabel: string | null = null;
                        let exceedsCap = false;
                        if (current != null && prior != null && prior > 0) {
                          const pct = ((current - prior) / prior) * 100;
                          changeLabel = `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;
                          if (unit.cmhcDesignation === "AFFORDABLE") {
                            const check = checkRentEscalation({
                              cmhcDesignation: unit.cmhcDesignation,
                              currentRent: prior,
                              proposedRent: current,
                              cpiRatePercent: cpiByYear.get(y) ?? null,
                            });
                            exceedsCap = !check.allowed;
                          }
                        }
                        return (
                          <Td key={y}>
                            <Input
                              name={`rent-${unit.id}-${y}`}
                              type="number"
                              step="0.01"
                              min={0}
                              defaultValue={current != null ? String(current) : ""}
                            />
                            {changeLabel && (
                              <p className={`mt-1 text-xs ${exceedsCap ? "font-medium text-red-600" : "text-neutral-400"}`}>
                                {changeLabel}
                                {exceedsCap && ` — exceeds ${cpiByYear.get(y)}% CPI cap`}
                              </p>
                            )}
                          </Td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </Table>
          <div className="mt-4 flex items-center gap-3 p-4 pt-0">
            <SubmitButton>Save</SubmitButton>
            <SavedBadge show={saved === "1"} />
          </div>
        </form>
      </Card>
    </div>
  );
}
