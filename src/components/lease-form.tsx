import Link from "next/link";
import { Card, Field, Input, Select, Textarea, LinkButton, SavedBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { NewTenantFields } from "@/components/new-tenant-fields";

export function LeaseForm({
  action,
  units,
  existingTenants,
  defaultValues,
  defaultUnitId,
  renewalOf,
  error,
  saved,
}: {
  action: (formData: FormData) => void;
  units: { id: string; unitNumber: string; projectEntity: { internalName: string } }[];
  // The lease's already-fixed tenant(s) — an existing lease being edited,
  // or a renewal carrying the same tenant(s) forward. Shown read-only,
  // never re-entered here. Omitted entirely for a genuinely new lease,
  // which instead gets NewTenantFields below to enter a brand-new
  // tenant's info directly (there's no separate CRM step anymore that
  // would already have created a Tenant record to pick from).
  existingTenants?: { id: string; name: string }[];
  defaultValues?: {
    unitId: string;
    startDate: Date;
    endDate: Date | null;
    periodic: boolean;
    rentAmount: unknown;
    lastRentIncreaseDate: Date | null;
    firstMonthRentPrepaid: unknown;
    lastMonthRentPrepaid: unknown;
    pets: string | null;
    signedDate: Date | null;
    notes: string | null;
  };
  defaultUnitId?: string;
  // Present only when this form was opened via the Renewals page's
  // "Create renewal" shortcut — carried through as a hidden field so
  // createLease() can tell this is the same tenant continuing, not a new
  // one, and reuse their existing Dropbox folder instead of archiving it.
  renewalOf?: { leaseId: string; unitLabel: string };
  error?: string;
  // Only passed true when editing an already-existing lease (never for a
  // brand-new one, which lands on its own new detail page as confirmation
  // instead) — this page looks the same before and after an edit, so it
  // needs its own explicit signal that the save actually happened.
  saved?: boolean;
}) {
  const fmt = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

  const increaseAnchor =
    defaultValues?.lastRentIncreaseDate ?? defaultValues?.startDate ?? null;
  const nextEligibleDate = increaseAnchor
    ? new Date(increaseAnchor.getTime() + 365 * 24 * 60 * 60 * 1000)
    : null;

  return (
    <Card>
      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {renewalOf && (
        <p className="mb-4 rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-700">
          Renewing the current lease for {renewalOf.unitLabel} — the existing Dropbox folder
          carries over automatically, and rent already prepaid carries forward unchanged.
          Sending this renewal emails it to the tenant(s) for signature right away.
        </p>
      )}
      <form action={action} className="space-y-4">
        {renewalOf && (
          <input type="hidden" name="renewedFromLeaseId" value={renewalOf.leaseId} />
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Unit" htmlFor="unitId">
            <Select
              id="unitId"
              name="unitId"
              required
              defaultValue={defaultValues?.unitId ?? defaultUnitId}
            >
              <option value="">Select a unit…</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.projectEntity.internalName} — Unit {u.unitNumber}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Rent amount"
            htmlFor="rentAmount"
            hint={
              defaultValues && nextEligibleDate
                ? `Periodic-lease increases: next eligible ${nextEligibleDate.toLocaleDateString()} (Alberta RTA, once per 365 days)`
                : undefined
            }
          >
            <Input
              id="rentAmount"
              name="rentAmount"
              type="number"
              step="0.01"
              min={0}
              required
              defaultValue={
                defaultValues?.rentAmount ? String(defaultValues.rentAmount) : ""
              }
            />
          </Field>
          <Field label={renewalOf ? "Renewal start date" : "Start date"} htmlFor="startDate">
            <Input
              id="startDate"
              name="startDate"
              type="date"
              required
              defaultValue={fmt(defaultValues?.startDate ?? null)}
            />
          </Field>
          <Field
            label={renewalOf ? "Renewal end date" : "End date"}
            htmlFor="endDate"
            hint="Leave blank if periodic"
          >
            <Input
              id="endDate"
              name="endDate"
              type="date"
              defaultValue={fmt(defaultValues?.endDate ?? null)}
            />
          </Field>
          {!renewalOf && (
            <>
              <Field label="Signed date" htmlFor="signedDate">
                <Input
                  id="signedDate"
                  name="signedDate"
                  type="date"
                  defaultValue={fmt(defaultValues?.signedDate ?? null)}
                />
              </Field>
              {/* Not asked for on a brand-new lease: it's created ahead of
                  move-in, before any rent is normally paid. Still shown when
                  editing an existing lease, where it can be filled in once
                  collected (it feeds the trust ledger). */}
              {existingTenants && (
                <>
                  {/* Empty on purpose — keeps First month's rent collected from
                      sliding up next to Signed date, so it still starts its own
                      row below. */}
                  <div aria-hidden="true" className="hidden sm:block" />
                  <Field
                    label="First month's rent collected"
                    htmlFor="firstMonthRentPrepaid"
                    hint="Optional"
                  >
                    <Input
                      id="firstMonthRentPrepaid"
                      name="firstMonthRentPrepaid"
                      type="number"
                      step="0.01"
                      min={0}
                      defaultValue={
                        defaultValues?.firstMonthRentPrepaid
                          ? String(defaultValues.firstMonthRentPrepaid)
                          : ""
                      }
                    />
                  </Field>
                </>
              )}
              <Field
                label="Last month's rent prepaid"
                htmlFor="lastMonthRentPrepaid"
                hint="Optional"
              >
                <Input
                  id="lastMonthRentPrepaid"
                  name="lastMonthRentPrepaid"
                  type="number"
                  step="0.01"
                  min={0}
                  defaultValue={
                    defaultValues?.lastMonthRentPrepaid
                      ? String(defaultValues.lastMonthRentPrepaid)
                      : ""
                  }
                />
              </Field>
            </>
          )}
          <div className="sm:col-span-2">
            <Field
              label={renewalOf ? "Any new pets?" : "Pets"}
              htmlFor="pets"
              hint='Optional, e.g. "dog, cat"'
            >
              <Input
                id="pets"
                name="pets"
                defaultValue={defaultValues?.pets ?? ""}
              />
            </Field>
          </div>
        </div>

        <Field
          label={renewalOf ? "New lease terms under renewal" : "Additional lease terms"}
          htmlFor="notes"
          hint={
            renewalOf
              ? undefined
              : "Also editable inline from the Leases list. Feeds the Additional Lease Terms addendum sent for signature — left blank, that addendum goes out reading \"None.\""
          }
        >
          <Textarea
            id="notes"
            name="notes"
            defaultValue={defaultValues?.notes ?? ""}
          />
        </Field>

        <label className="flex items-center gap-2 text-sm text-neutral-700">
          <input
            type="checkbox"
            name="periodic"
            defaultChecked={defaultValues?.periodic}
            className="rounded border-neutral-300"
          />
          Periodic (month-to-month, no fixed end date)
        </label>

        {!renewalOf && !defaultValues && (
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" name="skipDropboxFolder" className="rounded border-neutral-300" />
            Don&apos;t create or move Dropbox folders — check this when entering a tenancy that
            already exists (e.g. catching up a lease that expired without ever being renewed in
            the app), so the real folder already in use for this tenant isn&apos;t archived or
            replaced.
          </label>
        )}

        {existingTenants ? (
          <Field label="Tenant(s)" htmlFor="_existing-tenants">
            <div
              id="_existing-tenants"
              className="rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-700"
            >
              {existingTenants.length > 0
                ? existingTenants.map((t, i) => (
                    <span key={t.id}>
                      {i > 0 && ", "}
                      <Link href={`/tenants/${t.id}`} className="underline">
                        {t.name}
                      </Link>
                    </span>
                  ))
                : "—"}
            </div>
            {existingTenants.map((t) => (
              <input key={t.id} type="hidden" name="tenantIds" value={t.id} />
            ))}
          </Field>
        ) : (
          <div>
            <p className="mb-1 block text-sm font-medium text-neutral-700">
              Tenant(s)
            </p>
            <NewTenantFields />
          </div>
        )}

        {renewalOf && (
          <label className="flex items-center gap-2 text-sm text-neutral-700">
            <input type="checkbox" name="test_mode" className="rounded border-neutral-300" />
            Send as a test — doesn&apos;t count against your Dropbox Sign plan and isn&apos;t
            legally binding. Use this to confirm everything works before sending a real renewal.
          </label>
        )}

        <div className="flex gap-2 pt-2">
          {renewalOf ? (
            <SubmitButton pendingText="Sending…">Send renewal for signature</SubmitButton>
          ) : (
            <>
              <SubmitButton>Save</SubmitButton>
              <LinkButton href="/leases" variant="secondary">
                Cancel
              </LinkButton>
              <SavedBadge show={saved} />
            </>
          )}
        </div>
      </form>
    </Card>
  );
}
