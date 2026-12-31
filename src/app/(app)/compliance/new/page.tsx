import { prisma } from "@/lib/prisma";
import { PageHeader, Card, Field, Input, Select, LinkButton } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { createComplianceRecord } from "@/lib/actions/compliance";

export default async function NewComplianceRecordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  // Only projects with at least one AFFORDABLE unit have anything to
  // report here — offering the rest just invites a pointless "0 units"
  // snapshot that then sits on the Compliance list looking unsubmitted.
  const projects = await prisma.projectEntity.findMany({
    where: { units: { some: { cmhcDesignation: "AFFORDABLE" } } },
    orderBy: { displayOrder: "asc" },
  });

  return (
    <div>
      <PageHeader
        title="New compliance record"
        description="Snapshots current affordable-unit rents for the project — the CMHC annual reporting requirement."
      />
      <Card>
        {error && (
          <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <form action={createComplianceRecord} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Project" htmlFor="projectEntityId">
              <Select id="projectEntityId" name="projectEntityId" required>
                <option value="">Select a project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.internalName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Year" htmlFor="year">
              <Input
                id="year"
                name="year"
                type="number"
                required
                defaultValue={new Date().getFullYear()}
              />
            </Field>
            <Field label="Submitted date" htmlFor="submittedDate" hint="Optional — set once filed">
              <Input id="submittedDate" name="submittedDate" type="date" />
            </Field>
            <Field
              label="Reporting deadline"
              htmlFor="reportingDeadline"
              hint="Optional — set by the lender, if you know it yet"
            >
              <Input id="reportingDeadline" name="reportingDeadline" type="date" />
            </Field>
          </div>
          <div className="flex gap-2 pt-2">
            <SubmitButton>Create snapshot</SubmitButton>
            <LinkButton href="/compliance" variant="secondary">
              Cancel
            </LinkButton>
          </div>
        </form>
      </Card>
    </div>
  );
}
