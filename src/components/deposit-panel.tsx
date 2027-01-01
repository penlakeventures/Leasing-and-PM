import { Card, Field, Input, Badge, SavedBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import {
  upsertSecurityDeposit,
  returnDeposit,
  addDeduction,
} from "@/lib/actions/deposits";
import { depositReturnDeadline, isDepositOverdue } from "@/lib/rules";

type Deposit = {
  id: string;
  amount: unknown;
  dateReceived: Date;
  interestRateYear: number | null;
  interestAccrued: unknown;
  dateReturned: Date | null;
  deductions: { id: string; description: string; amount: unknown }[];
} | null;

export function DepositPanel({
  leaseId,
  deposit,
  monthlyRent,
  tenancyEndDate,
  retainedViaRent,
  savedSection,
}: {
  leaseId: string;
  deposit: Deposit;
  monthlyRent: number;
  tenancyEndDate: Date | null;
  // Total Security deposit retained entered on the Rent tab's month-end
  // screen during this lease's own tenancy — already counted as income
  // there, so it's folded into Refundable here too instead of needing a
  // matching deduction entered a second time by hand.
  retainedViaRent: number;
  // "deposit" after Record/Update deposit saves, "return" after Mark
  // returned — undefined otherwise. Only one of this panel's forms saved
  // at a time, so the badge needs to land next to that one specifically.
  savedSection?: string;
}) {
  const upsertWithId = upsertSecurityDeposit.bind(null, leaseId);
  const returnWithId = returnDeposit.bind(null, leaseId);
  const addDeductionWithId = addDeduction.bind(null, leaseId);

  const overdue = isDepositOverdue({
    tenancyEndDate,
    dateReturned: deposit?.dateReturned ?? null,
  });

  const totalDeductions =
    deposit?.deductions.reduce((sum, d) => sum + Number(d.amount), 0) ?? 0;
  const refundable = deposit ? Number(deposit.amount) - totalDeductions - retainedViaRent : 0;

  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-900">
          Security deposit
        </h2>
        <span className="text-xs text-neutral-500">
          Capped at one month&apos;s rent (${monthlyRent.toFixed(2)}) — Alberta RTA
        </span>
      </div>

      <form action={upsertWithId} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Amount" htmlFor="amount">
          <Input
            id="amount"
            name="amount"
            type="number"
            step="0.01"
            min={0}
            max={monthlyRent}
            required
            defaultValue={deposit ? String(deposit.amount) : ""}
          />
        </Field>
        <Field label="Date received" htmlFor="dateReceived">
          <Input
            id="dateReceived"
            name="dateReceived"
            type="date"
            required
            defaultValue={
              deposit ? deposit.dateReceived.toISOString().slice(0, 10) : ""
            }
          />
        </Field>
        <Field
          label="Interest rate year"
          htmlFor="interestRateYear"
          hint="AB-regulation rate for that year — see Rates"
        >
          <Input
            id="interestRateYear"
            name="interestRateYear"
            type="number"
            defaultValue={deposit?.interestRateYear ?? new Date().getFullYear()}
          />
        </Field>
        <Field label="Interest accrued" htmlFor="interestAccrued">
          <Input
            id="interestAccrued"
            name="interestAccrued"
            type="number"
            step="0.01"
            defaultValue={deposit ? String(deposit.interestAccrued ?? "") : ""}
          />
        </Field>
        <div className="flex items-end gap-3">
          <SubmitButton>{deposit ? "Update deposit" : "Record deposit"}</SubmitButton>
          <SavedBadge show={savedSection === "deposit"} />
        </div>
      </form>

      {deposit && (
        <div className="mt-6 space-y-4 border-t border-neutral-100 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-neutral-900">Deductions</h3>
            {overdue && <Badge tone="red">10-day return deadline passed</Badge>}
            {!overdue && tenancyEndDate && !deposit.dateReturned && (
              <span className="text-xs text-neutral-500">
                Due back by {depositReturnDeadline(tenancyEndDate).toLocaleDateString()}
              </span>
            )}
          </div>

          <ul className="space-y-1 text-sm">
            {deposit.deductions.map((d) => (
              <li key={d.id} className="flex items-center justify-between">
                <span>{d.description}</span>
                <span>${Number(d.amount).toFixed(2)}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-neutral-500">
            Total deductions: ${totalDeductions.toFixed(2)}
            {retainedViaRent > 0 && (
              <>
                {" "}
                · Already retained via Rent screen: ${retainedViaRent.toFixed(2)}
              </>
            )}
            {" "}· Refundable: ${refundable.toFixed(2)}
          </p>

          {!deposit.dateReturned && (
            <form action={addDeductionWithId} className="flex items-end gap-3">
              <Field label="Description" htmlFor="description">
                <Input id="description" name="description" required />
              </Field>
              <Field label="Amount" htmlFor="deduction-amount">
                <Input
                  id="deduction-amount"
                  name="amount"
                  type="number"
                  step="0.01"
                  min={0}
                  required
                />
              </Field>
              <SubmitButton variant="secondary">Add</SubmitButton>
            </form>
          )}

          {deposit.dateReturned ? (
            // Marking a deposit returned closes out the deposit for good —
            // once it's done there's no reason to go back in and submit
            // a deduction or the return itself again, so both forms are
            // replaced with a plain record of what happened instead of
            // staying open to re-submit.
            <div className="flex items-center gap-3">
              <Badge tone="neutral">
                Returned {deposit.dateReturned.toLocaleDateString()} — ${refundable.toFixed(2)}
              </Badge>
              <SavedBadge show={savedSection === "return"} />
            </div>
          ) : (
            <form action={returnWithId} className="flex items-end gap-3">
              <Field label="Date returned" htmlFor="dateReturned">
                <Input id="dateReturned" name="dateReturned" type="date" />
              </Field>
              <SubmitButton variant="secondary">Mark returned</SubmitButton>
              <SavedBadge show={savedSection === "return"} />
            </form>
          )}
        </div>
      )}
    </Card>
  );
}
