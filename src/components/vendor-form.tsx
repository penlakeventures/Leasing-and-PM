import { Card, Field, Input, Textarea, LinkButton } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export function VendorForm({
  action,
  defaultValues,
  error,
}: {
  action: (formData: FormData) => void;
  defaultValues?: {
    name: string;
    type: string;
    contactPhone: string | null;
    contactEmail: string | null;
    notes: string | null;
  };
  error?: string;
}) {
  return (
    <Card>
      {error && (
        <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <form action={action} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Trade / purpose"
            htmlFor="type"
            hint={'Be specific about what they handle, e.g. "Plumbing — general" vs. "Plumbing — drain/sewer", not just "plumber"'}
          >
            <Input id="type" name="type" required defaultValue={defaultValues?.type} />
          </Field>
          <Field label="Preferred contact" htmlFor="name">
            <Input id="name" name="name" required defaultValue={defaultValues?.name} />
          </Field>
          <Field label="Phone" htmlFor="contactPhone">
            <Input id="contactPhone" name="contactPhone" defaultValue={defaultValues?.contactPhone ?? ""} />
          </Field>
          <Field label="Email" htmlFor="contactEmail">
            <Input id="contactEmail" name="contactEmail" type="email" defaultValue={defaultValues?.contactEmail ?? ""} />
          </Field>
          <div className="sm:col-span-2">
            <Field
              label="Notes"
              htmlFor="notes"
              hint='Optional — escalation order, building restrictions, approval requirements, etc., e.g. "Killarney 26 only" or "Owner approval required"'
            >
              <Textarea id="notes" name="notes" defaultValue={defaultValues?.notes ?? ""} />
            </Field>
          </div>
        </div>
        <div className="flex gap-2 pt-2">
          <SubmitButton>Save</SubmitButton>
          <LinkButton href="/vendors" variant="secondary">
            Cancel
          </LinkButton>
        </div>
      </form>
    </Card>
  );
}
